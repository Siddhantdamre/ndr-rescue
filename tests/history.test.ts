// What happened to a parcel before we met it: another tool, or the call centre, may have booked it, or heard STOP.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { PRACTICE } from '../src/practice.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { TmsError } from '../src/tms.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false; config.evalHooks = true;

const world = async () => {
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 1, maxAttempts: 2 }, llm: null });
  await svc.store.init(); svc.loaded = true; svc.liveTenant = svc.addTenant('tms_live');
  return { tms, svc, at: (awb: string) => svc.store.get('shipment', `${svc.liveTenant}:${awb}`)! };
};
const day = (() => { let d = new Date(Date.now() + 5.5 * 3_600_000 + 86_400_000); if (d.getUTCDay() === 0) d = new Date(d.getTime() + 86_400_000); return d.toISOString().slice(0, 10); })();

test('a customer who said STOP somewhere else is never written to, though the feed still calls the parcel open', async () => {
  const { tms, svc, at } = await world(), stopped = tms.add('CUSTOMER_NOT_REACHABLE'), fine = tms.add('CUSTOMER_NOT_REACHABLE'), judged = tms.add('CUSTOMER_NOT_REACHABLE');
  tms.ships.get(stopped)!.optedOut = tms.ships.get(judged)!.optedOut = true;
  const c = (await svc.startEval(judged, 'judge'))!; assert.equal(c.messages.length, 0); assert.equal(c.status, 'opted_out');
  await svc.poll(true); await svc.outreach();
  const said = (awb: string) => svc.store.get('conversation', at(awb).conversationId!)!.messages.length;
  assert.equal(said(stopped), 0); assert.equal(said(fine), 1); await tms.stop();
});
test('outreach waits when the history cannot be read, and the test hook waits a few seconds at most', async () => {
  const { tms, svc, at } = await world(), awb = tms.add('CUSTOMER_NOT_REACHABLE'), other = tms.add('CUSTOMER_NOT_REACHABLE'); await svc.poll(true);
  tms.chaos.noHistory = true; await svc.outreach(); assert.equal(at(awb).conversationId, undefined);
  const t = Date.now(), c = (await svc.startEval(other, 'judge'))!; assert.equal(c.messages.length, 1); assert.ok(Date.now() - t < 4000);
  tms.chaos = {}; await svc.outreach(); assert.ok(at(awb).conversationId); await tms.stop();
});
test('a start that failed while reading a settled parcel reads it again on the retry', async () => {
  const { tms, svc } = await world(), awb = tms.add('CUSTOMER_NOT_REACHABLE'), ship = tms.ships.get(awb)!;
  ship.open = false; ship.status = 'REATTEMPT_SCHEDULED'; ship.next = { date: day, slot: 'evening' };
  tms.chaos.noHistory = true; await assert.rejects(svc.startEval(awb, 'judge'), TmsError);
  tms.chaos = {}; const c = (await svc.startEval(awb, 'judge'))!; assert.match(c.messages[0].text, /already booked/); assert.equal(tms.writes.length, 0); await tms.stop();
});
test('two clicks on one waiting parcel open one chat', async () => {
  const { tms, svc, at } = await world(), awb = tms.add('CUSTOMER_NOT_REACHABLE'); await svc.poll(true);
  const server = createApp(svc).listen(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`, post = (path: string, body: unknown, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
  const cookie = (await post('/api/login', { user: config.opsUser, password: config.opsPassword })).headers.get('set-cookie')!.split(';')[0];
  const ids = await Promise.all([1, 2, 3].map(async () => (await (await post('/api/ops/queue/start', { key: at(awb).key }, cookie)).json()).id));
  assert.equal(new Set(ids).size, 1); assert.equal(svc.store.all('conversation').length, 1); server.closeAllConnections(); server.close(); await tms.stop();
});
test('made-up customers never answer for real parcels', async () => {
  const { tms, svc } = await world(); for (let i = 0; i < 4; i++) tms.add('CUSTOMER_NOT_REACHABLE'); await svc.poll(true);
  const was = config.tmsKey; config.tmsKey = 'a-key-the-client-gave-us';
  try { await svc.simulate(1); } finally { config.tmsKey = was; }
  assert.equal(tms.writes.length, 0); assert.ok(svc.store.all('conversation').every((c) => c.shipmentKey.startsWith(PRACTICE + ':'))); await tms.stop();
});
