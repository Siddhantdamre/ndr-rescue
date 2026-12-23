import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { log } from './privacy.ts';
import type { Conversation, OutboxItem, Shipment } from './types.ts';

interface Kinds { shipment: Shipment; conversation: Conversation; outbox: OutboxItem; tenant: { id: string; key: string }; optout: { id: string; at: string }; meta: { id: string; value: string } }
type Kind = keyof Kinds;
interface Backend { load(): Promise<{ kind: string; id: string; doc: string }[]>; put(rows: { kind: string; id: string; doc: string }[]): Promise<void>; close(): Promise<void> }

function sqlite(path: string): Backend {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS docs (kind TEXT, id TEXT, doc TEXT NOT NULL, PRIMARY KEY (kind, id))');
  const put = db.prepare('INSERT INTO docs VALUES (?,?,?) ON CONFLICT (kind,id) DO UPDATE SET doc=excluded.doc');
  return {
    async load() { return db.prepare('SELECT kind,id,doc FROM docs').all() as { kind: string; id: string; doc: string }[]; },
    async put(rows) { db.exec('BEGIN'); try { for (const r of rows) put.run(r.kind, r.id, r.doc); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
    async close() { db.close(); },
  };
}

function postgres(url: string): Backend {
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  pool.on('error', (e) => log('db.idle_error', { message: e.message }));
  return {
    async load() {
      await pool.query('CREATE TABLE IF NOT EXISTS docs (kind text, id text, doc text NOT NULL, PRIMARY KEY (kind, id))');
      return (await pool.query('SELECT kind,id,doc FROM docs')).rows;
    },
    async put(rows) {
      await pool.query('INSERT INTO docs SELECT * FROM unnest($1::text[],$2::text[],$3::text[]) ON CONFLICT (kind,id) DO UPDATE SET doc=excluded.doc',
        [rows.map((r) => r.kind), rows.map((r) => r.id), rows.map((r) => r.doc)]);
    },
    async close() { await pool.end(); },
  };
}

/**
 * Working set in memory, every change written through to SQLite or Postgres.
 * save() queues a write; flush() waits until it is durable. The outbox flushes before calling the TMS,
 * so a crash can never forget a write we may already have sent.
 */
export class Store {
  private maps: { [K in Kind]: Map<string, Kinds[K]> } = { shipment: new Map(), conversation: new Map(), outbox: new Map(), tenant: new Map(), optout: new Map(), meta: new Map() };
  private dirty = new Map<string, { kind: Kind; id: string }>();
  private writing: Promise<void> | null = null;
  private backend: Backend;
  readonly durable: string;

  constructor(opts: { databaseUrl?: string; sqlitePath?: string }) {
    this.backend = opts.databaseUrl ? postgres(opts.databaseUrl) : sqlite(opts.sqlitePath || ':memory:');
    this.durable = opts.databaseUrl ? 'postgres' : 'sqlite';
  }
  async init() {
    for (const row of await this.backend.load()) (this.maps[row.kind as Kind] as Map<string, unknown> | undefined)?.set(row.id, JSON.parse(row.doc));
  }
  get<K extends Kind>(kind: K, id: string): Kinds[K] | undefined { return this.maps[kind].get(id); }
  all<K extends Kind>(kind: K): Kinds[K][] { return [...this.maps[kind].values()]; }
  save<K extends Kind>(kind: K, id: string, doc: Kinds[K]) {
    this.maps[kind].set(id, doc);
    this.dirty.set(kind + '\0' + id, { kind, id });
    if (!this.writing) this.writing = this.drain();
  }
  private async drain() {
    await new Promise((r) => setImmediate(r)); // batch everything saved in this tick
    let failures = 0;
    while (this.dirty.size) {
      const batch = [...this.dirty.entries()];
      this.dirty.clear();
      try {
        await this.backend.put(batch.map(([, r]) => ({ ...r, doc: JSON.stringify(this.maps[r.kind].get(r.id)) })));
        failures = 0;
      } catch (e) {
        for (const [k, r] of batch) if (!this.dirty.has(k)) this.dirty.set(k, r);
        log('db.write_failed', { message: (e as Error).message, failures: ++failures });
        await new Promise((r) => setTimeout(r, Math.min(5000, 200 * 2 ** failures)));
      }
    }
    this.writing = null;
  }
  async flush() { while (this.writing) await this.writing; }
  async close() { await this.flush(); await this.backend.close(); }
}
