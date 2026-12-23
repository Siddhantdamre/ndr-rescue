// What a real deployment meets: two servers during a deploy, a database that stops answering, night-time, and a crowd.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { inHours } from '../src/dates.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store, StoreError, Superseded, type Backend } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {};
const url = process.env.TEST_DATABASE_URL, meta = (value: string) => ({ id: 'x', value });
const backend = (put: Backend['put']): Backend => ({ load: async () => [], put, close: async () => {} });

test('a server that has been replaced refuses to save, answer or call the TMS', async () => {
  let replaced = false; const tms = await new MockTms().start();
  const svc = new Service({ store: new Store({ backend: backend(async () => { if (replaced) throw new Superseded(); }) }), tms: { base: tms.base, limit: 1e9 }, llm: null });
  const server = createApp(svc).listen(0); await new Promise((r) => server.once('listening', r));
  const at = (p: string) => fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${p}`);
  const c = (await svc.startEval(tms.add('CUSTOMER_NOT_REACHABLE'), 'k'))!; await svc.agent.receive(c.id, 'tomorrow evening');
  assert.equal((await at('/healthz')).status, 200);
  replaced = true;
  await assert.rejects(svc.agent.receive(c.id, 'yes'), StoreError);
  assert.equal(tms.writes.length, 0); assert.equal((await at('/healthz')).status, 503);
  const r = await at('/api/chat/' + c.token); assert.equal(r.status, 503); assert.equal(r.headers.get('retry-after'), '5');
  server.closeAllConnections(); server.close(); await tms.stop();
});
test('a database outage fails the request, keeps the change, and saves it once the database is back', async () => {
  let down = true; const seen: string[] = [];
  const s = new Store({ backend: backend(async (rows) => { if (down) throw new Error('down'); seen.push(...rows.map((r) => r.doc)); }) });
  s.save('meta', 'x', meta('kept')); await assert.rejects(s.flush(50), StoreError); assert.ok(s.failingSince);
  down = false; await s.flush(); assert.equal(s.failingSince, null); assert.match(seen.join(), /kept/);
});
test('quiet hours wrap past midnight in Indian time', () => {
  const at = (utc: string) => inHours('21-9', new Date(`2026-12-24T${utc}:00Z`));
  assert.ok(at('15:30')); assert.ok(at('20:00')); assert.ok(at('03:29')); assert.ok(!at('03:30')); assert.ok(!at('15:29')); assert.ok(!inHours('', new Date()));
});

test('Postgres: data survives a restart, and the newest server owns it', { skip: !url && 'set TEST_DATABASE_URL to a throwaway Postgres' }, async () => {
  const tms = await new MockTms().start(), make = async () => { const svc = new Service({ store: new Store({ databaseUrl: url }), tms: { base: tms.base, limit: 1e9 }, llm: null }); await svc.store.init(); return svc; };
  const awb = tms.add('CUSTOMER_NOT_REACHABLE', 'hi'), old = await make(), c = (await old.startEval(awb, 'k'))!;
  await old.agent.receive(c.id, 'कल शाम को भेज दीजिए');
  const next = await make(); // the deploy: both are running now
  assert.equal(next.store.get('conversation', c.id)!.messages.length, old.store.get('conversation', c.id)!.messages.length);
  await assert.rejects(old.agent.receive(c.id, 'हाँ'), Superseded); assert.equal(tms.writes.length, 0);
  await next.agent.receive(c.id, 'हाँ'); assert.equal(tms.writes.length, 1); assert.equal(tms.ships.get(awb)!.next!.slot, 'evening');
  await next.stop(); await old.stop();
  const again = await make(); assert.equal(again.store.get('conversation', c.id)!.status, 'resolved');
  // Two hundred saves racing with a takeover: whatever the old server was told is saved must be there for the new one.
  const told: string[] = [], racing = Array.from({ length: 200 }, (_, i) => (async () => { await new Promise((r) => setTimeout(r, i)); again.store.save('meta', `race${i}`, { id: `race${i}`, value: 'y' }); await again.store.flush(); told.push(`race${i}`); })().catch(() => {}));
  await new Promise((r) => setTimeout(r, 25)); const last = await make(); await Promise.all(racing);
  const missing = told.filter((id) => !last.store.get('meta', id)); assert.deepEqual(missing, []); assert.ok(told.length < 200 && again.store.superseded);
  await again.stop(); await last.stop(); await tms.stop();
});
