// How fast does the agent answer when many customers write at once? One process, HTTP, a mock TMS on the same machine.
// Usage: npm run load -- [customers = 500] [arrivals a second = 50]
import type { AddressInfo } from 'node:net';
import { performance } from 'node:perf_hooks';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evening, MockTms } from '../tests/mock-tms.ts';
process.env.EVAL_HOOKS = '1';
const { createApp } = await import('../src/server.ts'), { Service } = await import('../src/service.ts'), { Store } = await import('../src/store.ts');
const n = Number(process.argv[2] ?? 500), rate = Number(process.argv[3] ?? 50), dir = mkdtempSync(join(tmpdir(), 'ndr-load-')), print = console.log; console.log = () => {};
const tms = await new MockTms().start(), svc = new Service({ store: new Store({ sqlitePath: join(dir, 'load.db') }), tms: { base: tms.base, limit: 1e9 }, llm: null });
await svc.store.init(); const server = createApp(svc).listen(0); await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/eval/conversations`, took: Record<string, number[]> = { open: [], message: [], confirm: [] };
let refused = 0;
/** A busy computer may turn a new connection away. Nothing was sent then, so it is tried again and counted; any other failure ends the run. */
const send = async (url: string, init: RequestInit): Promise<Response> => { for (let i = 0; ; i++) try { return await fetch(url, init); } catch (e) { if ((e as { cause?: { code?: string } }).cause?.code !== 'ECONNREFUSED' || i >= 5) throw e; refused++; await new Promise((r) => setTimeout(r, 100 * 2 ** i)); } };
const post = async (kind: string, path: string, body: unknown) => { const t = performance.now(), r = await send(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); const d = await r.json(); if (!r.ok) throw new Error(JSON.stringify(d)); took[kind].push(performance.now() - t); return d; };
const awbs = Array.from({ length: n }, () => tms.add('CUSTOMER_NOT_REACHABLE')), started = performance.now();
await Promise.all(awbs.map(async (awb, i) => { await new Promise((r) => setTimeout(r, (i * 1000) / rate)); const { conversation_id: id } = await post('open', '', { awb, tms_api_key: 'k' }); await post('message', `/${id}/messages`, { text: evening.en + ' please' }); await post('confirm', `/${id}/messages`, { text: 'yes' }); }));
const seconds = (performance.now() - started) / 1000, at = (xs: number[], q: number) => Math.round(xs.sort((a, b) => a - b)[Math.floor((xs.length - 1) * q)]);
print(`${n} customers, ${rate} new ones a second: ${(3 * n / seconds).toFixed(0)} requests a second, ${tms.writes.length} bookings, ${n - new Set(tms.writes.map((w) => w.awb)).size} missed, ${tms.writes.length - new Set(tms.writes.map((w) => w.awb)).size} doubled, ${refused} connections tried again`);
console.log = print; console.table(Object.fromEntries(Object.entries(took).map(([k, xs]) => [k, { 'median ms': at(xs, 0.5), 'p95 ms': at(xs, 0.95), 'max ms': at(xs, 1) }])));
server.closeAllConnections(); server.close(); await svc.stop(); await tms.stop(); rmSync(dir, { recursive: true, force: true });
