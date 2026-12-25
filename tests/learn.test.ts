import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { learning } from '../eval/learn.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Conversation, Lang } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

console.log = () => {};
const START = Date.parse('2026-12-21T05:00:00Z'), DAY = 86_400_000; let time = START, tms: MockTms;
before(async () => { tms = await new MockTms().start(); tms.now = () => new Date(time); }); after(() => tms.stop());
const service = async (store = new Store({})) => { time = START; const svc = new Service({ store, tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => new Date(time), llm: null }); await svc.store.init(); return svc; };
/** A chat as if from the live feed. `phone` decides which customer it is. */
async function open(svc: Service, phone: string, source: Conversation['source'] = 'live', lang: Lang = 'en', reason = 'CUSTOMER_NOT_REACHABLE') {
  const awb = tms.add(reason, lang), first = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(first); s.customer.phoneHash = phone; const c = svc.agent.start(s, source);
  return { c, s, say: async (...t: string[]) => { let out = ''; for (const x of t) out = (await svc.agent.receive(c.id, x)).map((m) => m.text).join('\n'); return out; }, writes: () => tms.writes.filter((w) => w.awb === awb) };
}
const top = (svc: Service, c: Conversation) => svc.agent.choices(c)[0];

test('a returning customer is offered the time and wishes they chose before, in one tap that still needs a yes', async () => {
  for (const lang of ['en', 'hinglish', 'hi', 'ta'] as Lang[]) {
    const svc = await service(), a = await open(svc, 'p1', 'live', lang); assert.equal(a.c.hint, undefined, 'nothing is suggested before anything was learned');
    await a.say('tomorrow evening', "Don't ring the bell", 'yes'); assert.equal(a.writes().at(-1)!.body.slot, 'evening'); time += 3 * DAY;
    const b = await open(svc, 'p1', 'live', lang), tap = top(svc, b.c); assert.equal(b.c.hint?.slot, 'evening'); assert.equal(b.c.hint?.notes.length, 1, lang);
    await b.say(tap.text); assert.equal(b.c.status, 'confirming', `${lang}: ${tap.text}`); assert.equal(b.writes().length, 0); assert.equal(b.c.notes?.length, 1, lang);
    await b.say('yes'); assert.equal(b.writes().length, 1); assert.equal(b.writes()[0].body.slot, 'evening');
  }
});
test('STOP also forgets the habit, and test or scripted chats neither teach nor use anything', async () => {
  const svc = await service(), a = await open(svc, 'p2'); await a.say('tomorrow evening', 'yes'); const b = await open(svc, 'p2'); assert.ok(b.c.hint?.habit); await b.say('STOP'); assert.equal(svc.store.get('meta', 'habit:p2')!.value, '');
  const fresh = await service(); for (const source of ['eval', 'simulated'] as const) { const x = await open(fresh, 'p3', source); await x.say('tomorrow evening', 'yes'); assert.equal(x.writes().length, 1); } assert.deepEqual(fresh.agent.learn.view().times, []);
});
test('one customer is asked about the visit at most once in 30 days', async () => {
  const svc = await service(), asks = async (phone: string) => { const x = await open(svc, phone); return /delivery partner call you or come/.test(await x.say('tomorrow evening', 'yes')); };
  assert.equal(await asks('p4'), true); assert.equal(await asks('p5'), true); time += 2 * DAY; assert.equal(await asks('p4'), false); time += 27 * DAY; assert.equal(await asks('p4'), false); time += 2 * DAY; assert.equal(await asks('p4'), true);
});
test('the desk is asked a month after its first day and then once a month, and personal data is masked', async () => {
  const { learn } = (await service()).agent; assert.equal(learn.deskDue(), false); time += 29 * DAY; assert.equal(learn.deskDue(), false); time += DAY; assert.equal(learn.deskDue(), true);
  learn.deskSays(false, 'call 9876543210'); assert.equal(learn.deskDue(), false); assert.doesNotMatch(learn.view().feedback[0].text, /9876543210/); time += 30 * DAY; assert.equal(learn.deskDue(), true); learn.deskSays(null, ''); assert.equal(learn.deskDue(), false); assert.equal(learn.view().feedback.length, 1);
});
const teach = async (svc: Service, phone: string, words: string, meant = 'evening', source: Conversation['source'] = 'live') => { const x = await open(svc, phone, source); await x.say(words, 'tomorrow', meant, 'yes'); return x; };
test('unknown words are used only after three real customers meant the same, are still read back, and are dropped when wrong', async () => {
  const svc = await service(), W = 'zurp time', phrase = () => svc.agent.learn.view().phrases.find((p) => p.phrase === W);
  for (let i = 0; i < 5; i++) { const x = await open(svc, 'd' + i, 'demo'); await x.say(W, 'evening', 'tomorrow', 'yes'); } assert.equal(phrase()?.on, false, 'demo visitors cannot switch a phrase on');
  for (let i = 0; i < 3; i++) { assert.equal(!!phrase()?.on, false); const x = await open(svc, 'q' + i); await x.say(W, 'evening', 'tomorrow', 'yes'); assert.equal(x.writes().length, 1); } assert.equal(phrase()?.on, true); assert.equal(phrase()?.means, 'evening');
  const y = await open(svc, 'q9'); await y.say(W); assert.equal(y.c.draft.slot, 'evening'); assert.equal(y.writes().length, 0); await y.say('tomorrow'); assert.equal(y.c.status, 'confirming'); await y.say('yes'); assert.equal(y.writes()[0].body.slot, 'evening'); assert.equal(phrase()?.hits, 1);
  for (const p of ['r1', 'r2']) { const z = await open(svc, p); await z.say(W, 'tomorrow', 'no'); assert.equal(z.writes().length, 0); } assert.equal(phrase()?.on, false, 'two rejections switch it off');
});
test('nobody can teach it a yes, a cancellation, a STOP, a number or a name of an object property', async () => {
  const svc = await service(); for (const [words, next] of [['zurp zurp', 'yes'], ['blorp it', 'cancel the order'], ['flat 9 zurp', 'evening'], ['constructor', 'evening']]) for (let i = 0; i < 4; i++) { const x = await open(svc, words + i); await x.say(words, next, 'tomorrow', 'evening', 'yes'); }
  for (const p of svc.agent.learn.view().phrases) assert.ok(['morning', 'afternoon', 'evening', 'today', 'tomorrow', 'pay online'].includes(p.means)); assert.ok(!svc.agent.learn.view().phrases.some((p) => /\d|zurp zurp|blorp/.test(p.phrase)));
  const x = await open(svc, 'zz'); await x.say('__proto__'); assert.equal(x.writes().length, 0);
});
test('the desk can switch learning off, approve or ignore a phrase, and it survives a restart', async () => {
  const store = new Store({}), svc = await service(store), { learn } = svc.agent; const x = await open(svc, 'a1'); await x.say('zurp time', 'evening', 'tomorrow', 'yes');
  assert.ok(learn.change('use', 'zurp time')); assert.equal(learn.change('use', 'nothing'), false); assert.equal(learn.change('nonsense'), false); assert.ok((await open(svc, 'a2')).c.hint);
  const again = new Service({ store, tms: { base: tms.base, limit: 1e9 }, now: () => new Date(time), llm: null }); assert.equal(again.agent.learn.view().phrases[0].on, true);
  learn.change('off'); const y = await open(svc, 'a3'); assert.equal(y.c.hint, undefined); await y.say('zurp time'); assert.equal(y.c.draft.slot, undefined); learn.change('on'); learn.change('forget_times'); assert.deepEqual(learn.view().times, []);
});
test('it gets better with use, and relearns when people change', async () => { const r = await learning(400); assert.ok(r.before.last > r.fixed + 0.25, JSON.stringify(r)); assert.ok(r.after.last > r.after.first + 0.1, JSON.stringify(r)); assert.equal(r.wrong, 0); });
