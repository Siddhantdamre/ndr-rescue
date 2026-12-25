import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { aboutWord, doorWord } from '../src/doorword.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang, Shipment } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

const NOW = new Date('2026-12-21T05:00:00Z'); // Monday 10:30 IST
const tms = new MockTms({ loseResponse: 0.4, error500: 0.2 }); let svc: Service;
before(async () => { console.log = () => {}; await tms.start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 2, maxAttempts: 12 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
const chat = async (lang: Lang, ...turns: string[]) => { const awb = tms.add('CUSTOMER_NOT_REACHABLE', lang as never), c = (await svc.startEval(awb, 'k'))!; for (const t of turns) await svc.agent.receive(c.id, t); return { c, s: svc.agent.shipmentOf(c), last: () => c.messages.at(-1)!.text, writes: tms.writes.filter((w) => w.awb === awb) }; };

test('the customer and the courier get the same word, in every language, even when the TMS loses responses', async () => {
  for (const [lang, ask, yes] of [['en', 'tomorrow evening', 'yes'], ['hinglish', 'kal shaam', 'haan'], ['hi', 'कल शाम', 'हाँ'], ['ta', 'நாளை மாலை', 'ஆம்']] as const) {
    const { s, last, writes } = await chat(lang, ask, yes), w = doorWord(s)!;
    assert.equal(writes.length, 1, lang); assert.ok(last().includes(w.say[lang]) && last().includes(w.picture), `${lang}: ${last()}`);
    assert.ok(String(writes[0].body.note).startsWith(`Say this first at the door: ${w.say.en.toUpperCase()}`), String(writes[0].body.note));
  }
});
test('nobody gets a word before the TMS holds the booking, and a new booking gets a new word', async () => {
  const a = await chat('en', 'tomorrow evening'); assert.doesNotMatch(a.last(), /door word/i); assert.equal(doorWord(a.s), null);
  await svc.agent.receive(a.c.id, 'yes'); const first = doorWord(a.s)!;
  await svc.agent.receive(a.c.id, 'make it wednesday morning'); await svc.agent.receive(a.c.id, 'yes');
  const second = doorWord(a.s)!; assert.notEqual(second.say.en, first.say.en); assert.ok(a.last().includes(second.say.en));
});
test('a visitor who does not know the word goes to a person at once, and the word is not repeated', async () => {
  const { c, s, last, writes } = await chat('en', 'tomorrow evening', 'yes', 'someone is here but he does not know the word');
  assert.equal(c.status, 'needs_human'); assert.equal(c.atDoor, true); assert.match(last(), /do not pay/); assert.ok(!last().includes(doorWord(s)!.say.en)); assert.equal(writes.length, 1);
});
test('a lost word is told again, and whoever receives the parcel should have it', async () => {
  const { s, c, last } = await chat('en', 'leave it with the security guard tomorrow evening', 'yes'); assert.match(last(), /person who will receive the parcel/);
  await svc.agent.receive(c.id, 'what is my door word?'); assert.ok(last().includes(doorWord(s)!.say.en)); assert.equal(c.status, 'resolved');
});
test('words about the word are told apart from ordinary messages', () => {
  for (const t of ['he doesnt know the word', 'the courier said a different word', 'wrong word', 'usko word nahi pata', 'galat word bola', 'delivery boy ko code nahi pata', 'उसे शब्द नहीं पता', 'गलत शब्द बोला', 'अवर को डोर वर्ड नहीं पता', 'அவருக்கு வார்த்தை தெரியவில்லை', 'தப்பான வார்த்தை சொன்னார்']) assert.equal(aboutWord(t), 'failed', t);
  for (const t of ['what is my door word', 'i forgot the word', 'i dont know my door word', 'mera door word kya hai', 'word bhool gaya', 'डोर वर्ड क्या है', 'मैं शब्द भूल गया', 'என் வார்த்தை என்ன']) assert.equal(aboutWord(t), 'lost', t);
  for (const t of ['thank you', 'gate code is 4521', 'my pin code is wrong', 'the courier did not come', 'no', 'kal nahi aaya', 'pincode 560001', 'in a word, great', 'नहीं', 'இல்லை']) assert.equal(aboutWord(t), null, t);
});
test('words are spread out, so one is hard to guess', () => {
  const seen = new Map<string, number>(); for (let i = 0; i < 20000; i++) { const w = doorWord({ key: 'k' + i, brand: 'Plum', applied: {} } as Shipment, { date: '2026-12-22', slot: 'evening' })!.say.en; seen.set(w, (seen.get(w) ?? 0) + 1); }
  assert.equal(seen.size, 1800); assert.ok(Math.max(...seen.values()) / 20000 < 0.002);
});
