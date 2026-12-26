// The day the client's system refused every save. The desk must still be able to finish deliveries, and say plainly which ones it cannot.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { AddressInfo } from 'node:net';
import { config } from '../src/config.ts';
import { bookableSlots } from '../src/dates.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false;
async function world() {
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 1 }, llm: null }); await svc.store.init(); svc.loaded = true; svc.liveTenant = svc.addTenant('live');
  const server = createApp(svc).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; let cookie = '';
  const call = async (path: string, body?: unknown) => { const r = await fetch(base + path, body ? { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body) } : { headers: { cookie } }); cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie; return { status: r.status, body: await r.json() }; };
  await call('/api/login', { user: config.opsUser, password: config.opsPassword });
  return { tms, svc, call, close: async () => { server.closeAllConnections(); server.close(); await tms.stop(); } };
}
test('the address question stays the address question, whatever short answer comes', async () => {
  const w = await world();
  for (const [lang, slot, yes, house] of [['en', 'tuesday evening', 'yes', /house|flat/i], ['hinglish', 'mangalvaar shaam', 'haan', /ghar|flat|house/i], ['hi', 'मंगलवार शाम', 'हाँ', /घर|फ्लैट|मकान/], ['ta', 'செவ்வாய் மாலை', 'ஆம்', /வீட்டு|எண்/]] as const) {
    const c = await w.svc.startDemo('ADDRESS_ISSUE', lang, 'A'); await w.svc.agent.receive(c.id, slot); if (!c.draft.date) c.draft = { ...bookableSlots(new Date()).at(-1)! }; await w.svc.agent.receive(c.id, yes); assert.match(c.messages.at(-1)!.text, house, `${lang}: ${c.messages.at(-1)!.text}`);
  }
  await w.close();
});
test('while nothing can be saved: the desk is told, gets deliveries it can finish, and finishes each kind; afterwards all is as before', async () => {
  const w = await world(); for (let i = 0; i < 3; i++) w.tms.add('CUSTOMER_NOT_REACHABLE'); await w.svc.poll(true);
  assert.equal((await w.call('/api/ops/metrics')).body.outage, null, 'healthy'); await w.svc.probe(); assert.equal((await w.call('/api/ops/metrics')).body.outage, null);
  w.tms.chaos.noNew = w.tms.chaos.noWrites = true; await w.svc.startDemo('COD_NOT_READY', 'en', 'First to notice'); await w.svc.probe(); const m = (await w.call('/api/ops/metrics?source=practice')).body; assert.ok(!Number.isNaN(Date.parse(m.outage.since))); assert.ok(m.urgent >= 4, `${m.urgent} waiting`); assert.ok(m.contacted >= 4);
  assert.equal((await w.call('/api/ops/metrics')).body.contacted, 0, 'practice is never a result');
  const rows = (await w.call('/api/ops/conversations?source=practice&view=urgent')).body.rows; assert.ok(rows.length >= 4); assert.ok(rows.every((r: { practice: boolean }) => r.practice)); const b = bookableSlots(new Date()).at(-1)!;
  const jobs = [{ type: 'reattempt', ...b }, { type: 'address', line1: '12 New Road', pincode: '122001' }, { type: 'prepaid' }, { type: 'rto' }];
  for (const [i, job] of jobs.entries()) { const id = rows[i].id, at = `/api/ops/conversations/${id}/`; assert.equal((await w.call(at + 'take', {})).status, 200); const r = await w.call(at + 'outcome', job); assert.equal(r.status, 200, JSON.stringify(r.body)); const c = (await w.call(at.slice(0, -1))).body; assert.notEqual(c.status, 'syncing', job.type); assert.equal(c.pendingWrites, 0); }
  await w.svc.probe(); const now = w.svc.store.all('conversation').length; await w.svc.probe(); assert.equal(w.svc.store.all('conversation').length, now, 'it does not pile up');
  // A visitor pays nothing for the outage: the demo does not even try.
  const before = w.tms.requests; await w.svc.startDemo('COD_NOT_READY', 'en', 'A'); assert.equal(w.tms.requests, before);
  w.tms.chaos = {}; await w.svc.probe(); assert.equal((await w.call('/api/ops/metrics')).body.outage, null); const c = await w.svc.startDemo('COD_NOT_READY', 'en', 'A'); assert.ok(!c.shipmentKey.startsWith('practice'), 'back to the real system by itself'); await w.close();
});
test('new deliveries work but bookings do not: that is an outage too', async () => {
  const w = await world(); w.tms.chaos.noWrites = true; await w.svc.probe(); assert.ok((await w.call('/api/ops/metrics')).body.outage); const n = w.tms.ships.size; await w.svc.probe(); await w.svc.probe(); assert.equal(w.tms.ships.size, n, 'one test delivery is enough'); await w.close();
});
test('"no landmark" while confirming an address removes the landmark; it does not reject the plan', async () => {
  const w = await world();
  for (const [lang, none, yes] of [['en', 'no landmark', 'yes'], ['hinglish', 'koi landmark nahi', 'haan'], ['hi', 'कोई लैंडमार्क नहीं', 'हाँ']] as const) {
    const c = await w.svc.startDemo('ADDRESS_ISSUE', lang, 'A'), say = async (x: string) => { await w.svc.agent.receive(c.id, x); return c.messages.at(-1)!.text; };
    await say('Flat 12, Hill Road, near City Mall, 400050'); if (c.status !== 'confirming') { c.draft.date = bookableSlots(new Date()).at(-1)!.date; c.draft.slot = bookableSlots(new Date()).at(-1)!.slot; await say('Flat 12, Hill Road, near City Mall, 400050'); }
    assert.equal(c.status, 'confirming', c.messages.at(-1)!.text); const had = c.pending!.booking; const again = await say(none); assert.equal(c.status, 'confirming', `${lang}: ${again}`); assert.equal(c.pending!.address!.landmark, undefined); assert.deepEqual(c.pending!.booking, had); assert.doesNotMatch(again, /City Mall/); assert.match(await say(yes), /✅/, lang);
  }
  await w.close();
});
