// The question before a booked visit: is somebody at home, and is the cash ready?
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import type { AddressInfo } from 'node:net';
import { checkAt } from '../src/check.ts';
import { config } from '../src/config.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false;
const SAY = { en: ['wednesday evening', 'yes', 'Yes', 'Change', 'Pay online'], hinglish: ['budhvaar shaam', 'haan', 'Haan', 'Badalna hai', 'Online pay karunga'], hi: ['बुधवार शाम', 'हाँ', 'हाँ', 'बदलना है', 'ऑनलाइन भुगतान'], ta: ['புதன் மாலை', 'ஆம்', 'ஆம்', 'மாற்ற வேண்டும்', 'ஆன்லைனில் செலுத்துகிறேன்'] } as const;
async function booked(t: TestContext, lang: Lang = 'en', reason = 'CUSTOMER_NOT_REACHABLE') {
  let now = new Date('2026-12-28T05:00:00Z'); const tms = await new MockTms().start(); tms.now = () => now; t.after(() => tms.stop());
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 1 }, now: () => now, llm: null }); await svc.store.init(); svc.loaded = true; svc.liveTenant = svc.addTenant('live');
  const c = await svc.startDemo(reason, lang, 'Asha Rao'), say = async (x: string) => { await svc.agent.receive(c.id, x); return c.messages.at(-1)!.text; };
  await say(SAY[lang][0]); await say(SAY[lang][1]); assert.equal(c.status, 'resolved', c.messages.at(-1)!.text); assert.deepEqual(svc.agent.shipmentOf(c).applied.booking, { date: '2026-12-30', slot: 'evening' });
  return { svc, tms, c, say, at: (x: string) => { now = new Date(x); }, n: () => c.messages.length };
}
test('the check comes at 6 pm the evening before a morning visit, and three hours before the others', () => {
  assert.equal(checkAt({ date: '2026-12-30', slot: 'morning' }).toISOString(), '2026-12-29T12:30:00.000Z'); assert.equal(checkAt({ date: '2027-01-01', slot: 'morning' }).toISOString(), '2026-12-31T12:30:00.000Z');
  assert.equal(checkAt({ date: '2026-12-30', slot: 'afternoon' }).toISOString(), '2026-12-30T03:30:00.000Z'); assert.equal(checkAt({ date: '2026-12-30', slot: 'evening' }).toISOString(), '2026-12-30T07:30:00.000Z');
});
for (const lang of ['en', 'hinglish', 'hi', 'ta'] as Lang[]) test(`${lang}: asked once when it is due; yes keeps the visit, and nothing is written`, async (t) => {
  const w = await booked(t, lang), writes = w.tms.writes.length, before = w.n(); w.at('2026-12-30T07:29:00Z'); await w.svc.checkVisits(); assert.equal(w.n(), before, 'too early');
  w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); await w.svc.checkVisits(); assert.equal(w.n(), before + 1, 'once'); assert.match(w.c.messages.at(-1)!.text, /₹399|₹\d+/);
  assert.deepEqual(w.svc.agent.choices(w.c).map((x) => x.text), [SAY[lang][2], SAY[lang][3], SAY[lang][4]]);
  const answer = await w.say(SAY[lang][2]); assert.match(answer, /👍/); assert.match(answer, /🔑/); assert.equal(w.c.check!.answer, 'ready'); assert.equal(w.c.status, 'resolved'); await w.svc.checkVisits(); assert.equal(w.tms.writes.length, writes);
});
for (const lang of ['en', 'hinglish', 'hi', 'ta'] as Lang[]) test(`${lang}: "change" leads to a new time, and the new visit gets its own check`, async (t) => {
  const w = await booked(t, lang); w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); await w.say(SAY[lang][3]); assert.equal(w.c.check!.answer, 'change'); assert.equal(w.c.status, 'active'); assert.equal(w.svc.agent.shipmentOf(w.c).applied.booking!.date, '2026-12-30', 'the old visit stays until they choose');
  const tap = w.svc.agent.choices(w.c).at(-1)!; await w.say(tap.text); if ((w.c.status as string) !== 'confirming') await w.say(w.svc.agent.choices(w.c)[0].text); assert.equal(w.c.status, 'confirming'); await w.say(SAY[lang][1]); assert.equal(w.c.status, 'resolved');
  const b = w.svc.agent.shipmentOf(w.c).applied.booking!; assert.notEqual(b.date, '2026-12-30'); assert.deepEqual(w.tms.ships.get(w.svc.agent.shipmentOf(w.c).awb)!.next, b); const n = w.n(); w.at(checkAt(b).toISOString()); await w.svc.checkVisits(); assert.equal(w.n(), n + 1);
});
for (const lang of ['en', 'hinglish', 'hi', 'ta'] as Lang[]) test(`${lang}: no cash offers online payment, keeps the visit and tells the TMS after a yes`, async (t) => {
  const w = await booked(t, lang); w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); await w.say({ en: 'cash is not ready', hinglish: 'cash nahi hai', hi: 'नकद नहीं है', ta: 'பணம் இல்லை' }[lang]); assert.equal(w.c.check!.answer, 'no_cash');
  assert.equal(w.svc.agent.choices(w.c)[0].text, SAY[lang][4]); await w.say(SAY[lang][4]); assert.equal(w.c.status, 'confirming', w.c.messages.at(-1)!.text); await w.say(SAY[lang][1]);
  const ship = w.tms.ships.get(w.svc.agent.shipmentOf(w.c).awb)!; assert.equal(ship.pay, 'PREPAID_PENDING'); assert.deepEqual(ship.next, { date: '2026-12-30', slot: 'evening' }); assert.equal(w.c.status, 'resolved');
});
test('other words for the same answers', async (t) => {
  for (const [text, answer] of [['nobody will be home', 'change'], ['i am not at home', 'change'], ["won't be there", 'change'], ['not today', 'change'], ['I only have card', 'no_cash'], ['ok sure', 'ready'], ['yes someone will be home', 'ready'], ['yes, cash is ready', 'ready']] as const) {
    const w = await booked(t); w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); const said = await w.say(text); assert.equal(w.c.check!.answer, answer, `${text} → ${said}`);
  }
});
test('nobody is asked who should not be: after STOP, a return, a talk with the desk, a visit that began, or a message just now', async (t) => {
  const cases: [string, (w: Awaited<ReturnType<typeof booked>>) => Promise<unknown>, string?][] = [['STOP', (w) => w.say('STOP')], ['desk', (w) => w.svc.agent.take(w.c, 'ops')], ['begun', async () => {}, '2026-12-30T10:30:00Z'], ['just wrote', async (w) => { w.at('2026-12-30T07:31:00Z'); await w.say('thanks'); }, '2026-12-30T08:00:00Z'], ['return', async (w) => { await w.say('cancel it, return it'); await w.say('yes'); }]];
  for (const [name, first, when] of cases) { const w = await booked(t); await first(w); const n = w.n(); w.at(when ?? '2026-12-30T07:30:00Z'); await w.svc.checkVisits(); assert.equal(w.n(), n, name); }
  const w = await booked(t); w.c.source = 'eval'; const n = w.n(); w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); assert.equal(w.n(), n, 'the test hooks stay as published');
  const q = await booked(t), m = q.n(); config.quietHours = '12-14'; try { q.at('2026-12-30T07:30:00Z'); await q.svc.checkVisits(); assert.equal(q.n(), m, 'quiet hours'); } finally { config.quietHours = ''; } q.at('2026-12-30T08:40:00Z'); await q.svc.checkVisits(); assert.equal(q.n(), m + 1, 'after them');
});
test('the open question about the failed visit is not mistaken for this one', async (t) => {
  const w = await booked(t); assert.ok(w.c.visit?.asked); w.at('2026-12-30T07:30:00Z'); await w.svc.checkVisits(); await w.say('yes'); assert.equal(w.c.check!.answer, 'ready'); assert.equal(w.c.visit!.answer, null);
});
test('a demo may ask now, once; a real chat may not; the page is told when it will come', async (t) => {
  const w = await booked(t), server = createApp(w.svc).listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r)); t.after(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/chat/${w.c.token}`, get = async () => (await fetch(base)).json(), ask = async () => (await fetch(base + '/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status;
  const two = await Promise.all([ask(), ask()]); assert.deepEqual(two.sort(), [200, 409]); assert.equal((await get()).skip, false); assert.equal((await get()).check.answer, null); await w.say('yes'); assert.equal((await get()).check.answer, 'ready');
  const r = await booked(t); r.c.source = 'live'; const other = createApp(r.svc).listen(0, '127.0.0.1'); await new Promise((x) => other.once('listening', x)); t.after(() => { other.closeAllConnections(); other.close(); });
  assert.equal((await fetch(`http://127.0.0.1:${(other.address() as AddressInfo).port}/api/chat/${r.c.token}/check`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 404); assert.equal(r.c.check, undefined);
});
test('an answer that was a problem is forgotten once the problem is solved', async (t) => {
  const a = await booked(t); a.at('2026-12-30T07:30:00Z'); await a.svc.checkVisits(); await a.say('cash is not ready'); await a.say('Pay online'); await a.say('yes'); assert.equal(a.c.status, 'resolved'); assert.equal(a.c.check, undefined, 'they paid online');
  const b = await booked(t); b.at('2026-12-30T07:30:00Z'); await b.svc.checkVisits(); await b.say('Change'); await b.say('today evening'); if ((b.c.status as string) === 'confirming') await b.say('yes'); assert.equal(b.c.status, 'resolved', b.c.messages.at(-1)!.text); assert.equal(b.c.check, undefined, 'the same time suits them after all');
  const d = await booked(t); d.at('2026-12-30T07:30:00Z'); await d.svc.checkVisits(); await d.say('Change'); await d.svc.agent.take(d.c, 'ops'); await d.svc.agent.humanCommit(d.c, { booking: { date: '2026-12-31', slot: 'morning' } }); assert.equal(d.c.status, 'resolved'); assert.equal(d.c.check, undefined, 'the desk settled it by phone');
  for (const w of [a, b]) { const n = w.n(); w.at('2026-12-30T08:00:00Z'); await w.svc.checkVisits(); assert.equal(w.n(), n, 'and they are not asked again, they were just here'); }
});
test('a restart does not ask twice', async (t) => {
  const now = new Date('2026-12-30T07:30:00Z'), path = `data/test-check-${process.pid}.db`, { rmSync } = await import('node:fs'), w = await booked(t); t.after(() => { for (const x of ['', '-wal', '-shm']) rmSync(path + x, { force: true }); });
  const s = w.svc.agent.shipmentOf(w.c), boot = async () => { const v = new Service({ store: new Store({ sqlitePath: path }), tms: { base: w.tms.base, limit: 1e9 }, now: () => now, llm: null }); await v.store.init(); return v; };
  const one = await boot(); one.store.save('shipment', s.key, s); one.store.save('conversation', w.c.id, w.c); const before = w.n(); await one.checkVisits(); const n = one.store.get('conversation', w.c.id)!.messages.length; assert.equal(n, before + 1); await one.store.flush(); await one.store.close();
  const two = await boot(); await two.checkVisits(); const c = two.store.get('conversation', w.c.id)!; assert.equal(c.messages.length, n); assert.equal(c.check!.answer, null); await two.store.close();
});
