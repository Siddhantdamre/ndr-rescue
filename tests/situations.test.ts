import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { messy } from '../eval/messy.ts';
import { parseWhen, read } from '../src/nlu.ts';
import { Service } from '../src/service.ts';
import { situation } from '../src/situations.ts';
import { Store } from '../src/store.ts';
import { statement } from '../src/witness.ts';
import type { Lang, Reason } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

const NOW = new Date('2026-12-21T05:00:00Z'); // Monday 10:30 IST
const tms = new MockTms(); let svc: Service;
before(async () => { console.log = () => {}; await tms.start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
const chat = async (reason: Reason, lang: Lang | null, ...turns: string[]) => { const awb = tms.add(reason, lang as never), c = (await svc.startEval(awb, 'k'))!; for (const t of turns) await svc.agent.receive(c.id, t); return { c, writes: tms.writes.filter((w) => w.awb === awb), last: c.messages.at(-1)!.text }; };

test('messy real-world messages end in the right place', async () => { await Promise.all(['messy', 'messy2', 'messy3'].map(async (set) => assert.deepEqual((await messy(set)).failures, [], set))); });

test('ordinary messages are not mistaken for special ones', () => {
  for (const t of ['yellow building, second floor', 'my phone died yesterday', 'come at 9 tomorrow', 'is it possible tomorrow', 'any extra charge?', 'open till 9 pm', 'it was 108 civil lines', 'they did not call me']) {
    const x = situation(t); assert.equal(x.serious, null, t); assert.equal(x.noCalls, false, t);
  }
  const no = (t: string) => read(t, { now: NOW, lang: 'en', addressMode: false }).wrongPerson;
  assert.equal(no('i am not there'), false); assert.equal(no('i am not home'), false); assert.equal(no('i am not Rahul'), true);
});

test('"not now" is never read as today or as a cancellation', () => {
  for (const [t, lang] of [['अभी नहीं चाहिए, बाद में', 'hi'], ['abhi mat bhejo', 'hinglish'], ['not now please', 'en'], ['இப்போ வேண்டாம்', 'ta']] as const) {
    assert.equal(parseWhen(t, NOW).date, undefined, t); assert.equal(situation(t).later, true, `${t} ${lang}`);
  }
});

test('a request to the courier is read back and travels in the TMS note', async () => {
  const { c, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'leave it with the security guard tomorrow morning', 'yes');
  assert.match(c.messages.map((m) => m.text).join(), /Request to the courier: leave it with the security guard\. Please keep ₹399 ready/);
  assert.match(String(writes[0].body.note), /Request: leave with the security guard/);
});

test('a customer who asked not to be called is never called', async () => {
  const { c } = await chat('CUSTOMER_NOT_REACHABLE', 'en', 'please dont call me'); await svc.agent.ring(c);
  assert.equal(c.voice, 'none');
});

test('the landmark question cannot trap a customer', async () => {
  const { c, last } = await chat('ADDRESS_ISSUE', 'en', 'flat no 12 b wing sai krupa chs, kothrud, pune 411038', 'yes', 'yes');
  assert.equal(c.status, 'confirming'); assert.match(last, /411038/);
});

test('every one-tap reply is understood, in every language, for every reason', async () => {
  const seen = new Set<string>();
  const pairs = (['en', 'hinglish', 'hi', 'ta'] as Lang[]).flatMap((lang) => (['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'] as Reason[]).map((reason) => ({ lang, reason })));
  await Promise.all(pairs.map(async ({ lang, reason }) => {
    const walk = async (path: string[], depth: number): Promise<void> => {
      const { c } = await chat(reason, lang === 'hinglish' ? null : lang, ...(lang === 'hinglish' ? ['kya hai ye bhai'] : []), ...path);
      assert.equal(c.lang, lang, `${lang} ${reason} ${path.join(' > ')}`);
      assert.equal(c.confused, lang === 'hinglish' ? c.confused : 0, `${lang} ${reason} ${path.join(' > ')}: ${c.messages.at(-1)!.text}`);
      if (depth) for (const x of svc.agent.choices(c)) { seen.add(`${lang}:${x.text}`); await walk([...path, x.text], depth - 1); }
    };
    await walk([], 3);
  }));
  assert.ok(seen.size > 40, String(seen.size));
  const { c } = await chat('CUSTOMER_NOT_REACHABLE', 'ta', 'நாளை', 'காலை', 'ஆம்', '2');
  assert.equal(c.outcome, 'reattempt'); assert.equal(c.visit?.answer, 'no'); assert.deepEqual(svc.agent.choices(c), []);
});

test('after a misunderstanding there is always a way to a person', async () => {
  for (const lang of ['en', 'hi', 'ta'] as Lang[]) {
    const { c } = await chat('CUSTOMER_NOT_REACHABLE', lang, 'qwerty zxcv blorp');
    const out = svc.agent.choices(c).at(-1)!; await svc.agent.receive(c.id, out.text);
    assert.equal(c.status, 'needs_human', `${lang}: ${out.text}`);
  }
  assert.match((await chat('CUSTOMER_NOT_REACHABLE', 'en', 'does the courier accept meal vouchers?')).last, /cannot answer that here/);
});

test('the model can name a situation, which leads to a fixed answer and never to a write', async () => {
  const smart = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9 }, now: () => NOW, llm: { async label() { return { label: { intent: 'is_it_genuine', date: '2026-12-22', slot: 'morning' }, usd: 0 }; } } }); await smart.store.init();
  const awb = tms.add('CUSTOMER_NOT_REACHABLE'), c = (await smart.startEval(awb, 'k'))!;
  assert.match((await smart.agent.receive(c.id, 'zxcv qwerty blorp'))[0].text, /Never share an OTP/);
  assert.equal(c.pending, null); assert.equal(tms.writes.filter((w) => w.awb === awb).length, 0);
});

test('a hostile long message cannot stall the server', () => {
  situation('warm up'); statement('warm up', 'CUSTOMER_NOT_REACHABLE');
  for (const part of ['a ', 'pay ', 'kal nahi ', 'return if after baad ', '1 ', 'नहीं कल ', 'call before ', 'flat 1, ', 'why not ', 'x', ', ', 'guard leave extra ask ', 'நாளை வேண்டாம் ']) {
    const text = part.repeat(Math.ceil(2000 / part.length)).slice(0, 2000), at = performance.now();
    read(text, { now: NOW, lang: 'en', addressMode: true, expecting: 'line1' }); situation(text); statement(text, 'CUSTOMER_NOT_REACHABLE');
    assert.ok(performance.now() - at < 1000, `${part}: ${Math.round(performance.now() - at)} ms`);
  }
});
