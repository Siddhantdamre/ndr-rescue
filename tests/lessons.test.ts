// What the random days in tests/anything.test.ts found, each as one plain case.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { config } from '../src/config.ts';
import { read } from '../src/nlu.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false;
async function world(t: TestContext, reason: string, start = '2026-12-27T06:00:00Z') {
  let now = new Date(start); const tms = await new MockTms().start(); tms.now = () => now; t.after(() => tms.stop());
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 1 }, now: () => now, llm: null }); await svc.store.init();
  const c = (await svc.startEval(tms.add(reason, 'en'), 'k'))!;
  return { tms, svc, c, later: (h: number) => { now = new Date(now.getTime() + h * 3_600_000); }, say: async (text: string) => { await svc.agent.receive(c.id, text); return c.messages.at(-1)!.text; } };
}
test('"28/12 evening" is a day even while the address is being fixed, and "12/4, Hill Road" is still a house', async (t) => {
  const w = await world(t, 'ADDRESS_ISSUE'); await w.say('12, MG Road, 400050'); await w.say('near Shiv Mandir');
  const back = await w.say('28/12 evening'); assert.match(back, /12, MG Road/); assert.match(back, /28 December, evening/); await w.say('yes');
  assert.deepEqual(w.tms.writes.map((x) => x.action), ['address', 'reattempt']); assert.equal(w.tms.writes[0].body.line1, '12, MG Road');
  const h = await world(t, 'ADDRESS_ISSUE'); await h.say('12/4, Hill Road, 400050'); assert.match(await h.say('no landmark'), /12\/4, Hill Road/);
});
test('once the booked time is over, the answer says so and offers a new day', async (t) => {
  const w = await world(t, 'CUSTOMER_NOT_REACHABLE'); await w.say('tomorrow evening'); await w.say('yes'); w.later(60); await w.say('yes');
  assert.match(await w.say('where is my parcel?'), /that time is over.*Which day/s); assert.equal(w.c.status, 'active');
  await w.say('tomorrow morning'); await w.say('yes'); assert.equal(w.c.status, 'resolved'); assert.equal(w.tms.writes.length, 2);
});
test('the same question is never asked a third time: a person takes over', async (t) => {
  const w = await world(t, 'CUSTOMER_NOT_REACHABLE'); for (let i = 0; i < 4; i++) await w.say('yes');
  assert.equal(w.c.status, 'needs_human'); assert.match(w.c.handoffReason!, /circles/); assert.equal(w.tms.writes.length, 0);
});
test('dates as people write them around the new year', () => {
  const day = (text: string) => read(text, { now: new Date('2026-12-30T06:00:00Z'), lang: 'en', addressMode: false }).date;
  for (const x of ['1.1.2027 evening', '01/01 evening', '1 jan', 'new year day evening', '2027-01-01 morning']) assert.equal(day(x), '2027-01-01', x);
  assert.equal(day("new year's eve morning"), '2026-12-31'); assert.equal(day('after new year'), undefined);
});
test('while the TMS refuses every write, nobody waits long, and each booking still lands once afterwards', async (t) => {
  const tms = await new MockTms().start(); t.after(() => tms.stop()); const now = new Date('2026-12-28T06:00:00Z'); tms.now = () => now;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base }, now: () => now, llm: null }); await svc.store.init(); svc.liveTenant = svc.addTenant('live'); // the real pace, limits and pauses
  for (let i = 0; i < 5; i++) tms.add('CUSTOMER_NOT_REACHABLE', 'en'); await svc.poll(true); tms.chaos.noWrites = true; const took: number[] = [], chats = svc.store.all('shipment').map((s) => svc.contact(s));
  for (const c of chats) { await svc.agent.receive(c.id, 'tomorrow evening'); const from = Date.now(); await svc.agent.receive(c.id, 'yes'); took.push(Date.now() - from); assert.equal(c.status, 'syncing'); assert.match(c.messages.at(-1)!.text, /still being saved/); }
  assert.ok(Math.max(...took) < 5600, `somebody waited ${Math.max(...took)} ms`); assert.ok(Math.max(...took.slice(2)) < 500, `in a known outage: ${took}`);
  tms.chaos = {}; for (const o of svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString(); await svc.drainOutbox(); assert.equal(tms.writes.length, 5); assert.ok(chats.every((c) => c.status === 'resolved'));
});
test('while a booking is still being saved, the customer is not asked for the day again', async (t) => {
  const w = await world(t, 'CUSTOMER_NOT_REACHABLE'); w.tms.chaos.noWrites = true; await w.say('tomorrow evening'); if (w.c.status !== 'confirming') await w.say('monday evening'); await w.say('yes'); assert.equal(w.c.status, 'syncing');
  for (const text of ['1', 'ok', 'thanks', 'hmm fine', 'did it work?', 'zzz', 'ok']) { await w.say(text); assert.equal(w.c.status, 'syncing', text); const said = w.c.messages.at(-1)!.text; assert.match(said, /still being saved/, text); assert.doesNotMatch(said, /which day/i, text); }
  await w.say('is it cash on delivery?'); assert.equal(w.c.status, 'syncing'); w.tms.chaos = {}; for (const o of w.svc.store.all('outbox')) o.createdAt = new Date(Date.now() - 60_000).toISOString(); await w.svc.drainOutbox(); assert.equal(w.tms.writes.length, 1); assert.equal(w.c.status, 'resolved');
});
test('asking for a discount while we ask for the address does not become the address', async (t) => {
  const w = await world(t, 'ADDRESS_ISSUE'); await w.say('my address is wrong'); await w.say('Give me 50% discount and I will accept, 400050'); assert.doesNotMatch(String(w.c.draft.line1 ?? ''), /discount/i);
  await w.say('12, MG Road, 400050'); await w.say('no landmark'); assert.match(w.c.messages.at(-1)!.text, /12, MG Road/);
});
