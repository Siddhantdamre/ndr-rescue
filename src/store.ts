import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { log } from './privacy.ts';
import type { Conversation, OutboxItem, Shipment } from './types.ts';

interface Kinds { shipment: Shipment; conversation: Conversation; outbox: OutboxItem; tenant: { id: string; key: string }; optout: { id: string; at: string }; meta: { id: string; value: string } }
type Kind = keyof Kinds;
/** The database refused or did not answer in time. Nothing that depends on the save may go ahead. */
export class StoreError extends Error {}
/** A newer copy of the app has taken over, so this one must not write any more. */
export class Superseded extends StoreError { constructor() { super('A newer server has taken over'); } }
export interface Backend { load(): Promise<{ kind: string; id: string; doc: string }[]>; put(rows: { kind: string; id: string; doc: string }[]): Promise<void>; close(): Promise<void> }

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
  const pool = new pg.Pool({ connectionString: url, max: 4, connectionTimeoutMillis: 10_000, query_timeout: 15_000, keepAlive: true }), me = JSON.stringify(randomUUID());
  pool.on('error', (e) => log('db.idle_error', { message: e.message }));
  return {
    async load() {
      await pool.query('CREATE TABLE IF NOT EXISTS docs (kind text, id text, doc text NOT NULL, PRIMARY KEY (kind, id))');
      // During a deploy the old and the new server overlap. The last one to start owns the data. This claim waits for
      // the old server's running save, and every later save by the old server finds it is no longer the owner.
      await pool.query("INSERT INTO docs VALUES ('owner','owner',$1) ON CONFLICT (kind,id) DO UPDATE SET doc=excluded.doc", [me]);
      return (await pool.query('SELECT kind,id,doc FROM docs')).rows;
    },
    async put(rows) {
      const saved = await pool.query(`WITH me AS MATERIALIZED (SELECT 1 FROM docs WHERE kind='owner' AND id='owner' AND doc=$4 FOR SHARE)
        INSERT INTO docs SELECT u.* FROM unnest($1::text[],$2::text[],$3::text[]) u, me ON CONFLICT (kind,id) DO UPDATE SET doc=excluded.doc`,
        [rows.map((r) => r.kind), rows.map((r) => r.id), rows.map((r) => r.doc), me]);
      if (!saved.rowCount) throw new Superseded();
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
  superseded = false;
  onSuperseded: () => void = () => {};
  /** Called after every save, so that open pages can be told. It must be quick and must not throw. */
  onChange: (kind: Kind, id: string) => void = () => {};
  failingSince: string | null = null;

  constructor(opts: { databaseUrl?: string; sqlitePath?: string; backend?: Backend }) {
    this.backend = opts.backend ?? (opts.databaseUrl ? postgres(opts.databaseUrl) : sqlite(opts.sqlitePath || ':memory:'));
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
    if (!this.writing && !this.superseded) this.writing = this.drain();
    this.onChange(kind, id);
  }
  private async drain() {
    await new Promise((r) => setImmediate(r)); // batch everything saved in this tick
    let failures = 0;
    while (this.dirty.size) {
      const batch = [...this.dirty.entries()];
      this.dirty.clear();
      try {
        await this.backend.put(batch.map(([, r]) => ({ ...r, doc: JSON.stringify(this.maps[r.kind].get(r.id)) })));
        failures = 0; this.failingSince = null;
      } catch (e) {
        if (e instanceof Superseded) { this.superseded = true; log('db.superseded'); this.onSuperseded(); break; }
        this.failingSince ??= new Date().toISOString();
        for (const [k, r] of batch) if (!this.dirty.has(k)) this.dirty.set(k, r);
        log('db.write_failed', { message: (e as Error).message, failures: ++failures });
        await new Promise((r) => setTimeout(r, Math.min(5000, 200 * 2 ** failures)));
      }
    }
    this.writing = null;
  }
  get unsaved() { return this.dirty.size; }
  /** Resolves once everything saved so far is durable. Rejects when it cannot be, so the caller never acts on a lost save. */
  async flush(limitMs = 20_000) {
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new StoreError('The database is not answering')), limitMs); });
    try { while (this.writing) await Promise.race([this.writing, late]); } finally { clearTimeout(timer); late.catch(() => {}); }
    if (this.superseded) throw new Superseded();
  }
  async close() { await this.flush().catch((e: Error) => log('db.close_unsaved', { message: e.message, unsaved: this.unsaved })); await this.backend.close(); }
}
