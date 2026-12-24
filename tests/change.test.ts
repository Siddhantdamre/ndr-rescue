import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { tender } from '../src/change.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';

const NOW = new Date('2026-12-21T05:00:00Z'), tms = new MockTms({ loseResponse: 0.3, error500: 0.2 }); let svc: Service;
before(async () => { console.log = () => {}; await tms.start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 2, maxAttempts: 12 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
const chat = async (lang: string, ...turns: string[]) => {
  const awb = tms.add('CUSTOMER_NOT_REACHABLE', lang as never), c = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(c); s.codAmount = 399;
  for (const t of turns) await svc.agent.receive(c.id, t);
  return { c, s, last: () => c.messages.at(-1)!.text, writes: () => tms.writes.filter((w) => w.awb === awb), say: (t: string) => svc.agent.receive(c.id, t) };
};

test('the note a customer will pay with is understood in four languages', () => {
  for (const [t, want] of [['yes, 500 note', 500], ['I only have a ₹500 note', 500], ['200 rupee notes', 400], ['note of 500', 500], ['bring change for 1000', 1000], ['change for ₹2,000 please', 2000], ['500 ka note hai', 500], ['500 ka chutta le aana', 500], ['chutta nahi hai', 500],
    ['I have no change', 500], ['500 का नोट है', 500], ['५०० का नोट', 500], ['मेरे पास छुट्टा नहीं है', 500], ['500 ரூபாய் நோட்டு இருக்கு', 500], ['சில்லறை இல்லை', 500], ['I have exact change', 399], ['100 ke note', 400]] as const) assert.equal(tender(t, 399), want, t);
  for (const t of ['change the address', 'change it to 500 MG road', 'please note flat 500', 'no change in address', 'yes', 'flat 302, 400013', 'make it 300 and I will take it', '500', 'dont change the time', 'kal shaam', 'note: call before coming', 'nothing to change']) assert.equal(tender(t, 399), null, t);
  assert.equal(tender('500 note', 1299), 1500);
});
test('one tap confirms the slot and asks for the change, with no extra message', async () => {
  for (const [lang, ask] of [['en', 'tomorrow evening'], ['hinglish', 'kal shaam'], ['hi', 'कल शाम'], ['ta', 'நாளை மாலை']]) {
    const a = await chat(lang, ask), before = a.c.messages.length, tap = svc.agent.choices(a.c)[1]; assert.match(a.last(), /💵/);
    await a.say(tap.text);
    assert.equal(a.c.status, 'resolved', `${lang}: ${a.last()}`); assert.equal(a.c.lang, lang); assert.equal(a.c.messages.length, before + 2); assert.equal(a.writes().length, 1);
    assert.match(String(a.writes()[0].body.note), /Bring Rs 101 change: customer pays Rs 399 with Rs 500/); assert.match(a.last(), /₹101/);
  }
});
test('the note alone is not a yes: it is read back first', async () => {
  const a = await chat('en', 'tomorrow evening', '500 note'); assert.equal(a.writes().length, 0); assert.match(a.last(), /₹101 change/); assert.equal(a.c.status, 'confirming');
  await a.say('yes'); assert.equal(a.writes().length, 1); assert.match(String(a.writes()[0].body.note), /Rs 101/);
});
test('said early, it is kept; exact money or online payment needs no change', async () => {
  const a = await chat('en', 'I only have a 500 note', 'tomorrow evening', 'yes'); assert.match(String(a.writes()[0].body.note), /Rs 101/);
  const b = await chat('en', 'tomorrow evening', 'yes, I have exact change'); assert.equal(b.writes().length, 1, b.last()); assert.doesNotMatch(String(b.writes()[0].body.note), /change/);
  const p = await chat('en', 'tomorrow evening, I will pay online', 'yes'); assert.ok(p.writes().every((w) => !/Bring/.test(String(w.body.note))));
});
test('after the booking it goes to the desk, never a second booking', async () => {
  const a = await chat('en', 'tomorrow evening', 'yes', 'I only have a 500 note'); assert.equal(a.writes().length, 1); assert.equal(a.c.status, 'needs_human'); assert.match(a.c.handoffReason!, /₹101 change for ₹500/);
});
test('a no, a doubt or a new day next to the note is never taken for a yes', async () => {
  for (const t of ['no, 500 note', 'will I pay with a 500 note?', 'not sure, 500 note maybe', '500 ka note hai par kal nahi', 'I have no change', 'yes but wednesday, 500 note', 'if I have a 500 note then yes', 'cancel it, I have no change']) {
    const a = await chat('en', 'tomorrow evening', t); assert.equal(a.writes().length, 0, `${t}: ${a.last()}`);
  }
  for (const t of ['yes, I have exact change', 'yes 500 note', 'ok, I will give a 500 note', 'haan 500 ka note hai', 'yes, no change with me', 'yes please bring change for 500']) {
    const a = await chat('en', 'tomorrow evening', t); assert.equal(a.writes().length, 1, `${t}: ${a.last()}`);
  }
});
