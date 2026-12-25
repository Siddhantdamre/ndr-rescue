import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { arrival, newNumber } from '../src/arrival.ts';
import { doorWord, spokenWord } from '../src/doorword.ts';
import { viewOf } from '../src/metrics.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Lang, Reason } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';

/** Found by riding along with the courier: what the note says at the gate, and what the customer writes while they stand there. */
const NOW = new Date('2026-12-25T03:30:00Z'); // Friday, 9 in the morning in India
let tms: MockTms, svc: Service;
before(async () => { tms = await new MockTms().start(); tms.now = () => NOW; svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await svc.store.init(); });
after(() => tms.stop());
async function chat(reason: Reason, lang: Lang, ...turns: string[]) {
  const awb = tms.add(reason, lang === 'hinglish' ? null : lang), c = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(c);
  const say = async (t: string) => (await svc.agent.receive(c.id, t)).map((m) => m.text).join('\n');
  for (const t of turns) await say(t);
  return { c, s, say, awb, writes: () => tms.writes.filter((w) => w.awb === awb), note: () => String(tms.writes.filter((w) => w.awb === awb && w.action === 'reattempt').at(-1)?.body.note) };
}
const BOOKED: Record<Lang, [string, string]> = { en: ['tomorrow evening', 'yes'], hinglish: ['kal shaam', 'haan'], hi: ['कल शाम', 'हाँ'], ta: ['நாளை மாலை', 'ஆம்'] };

test('the note starts with what the courier needs first', async () => {
  const { s, note } = await chat('CUSTOMER_NOT_REACHABLE', 'en', "don't ring the bell", '19.0100, 72.8300', 'tomorrow evening', 'I have a 500 note', 'yes');
  assert.match(note(), new RegExp(`^Say this first at the door: ${doorWord(s)!.say.en.toUpperCase()}\\. Bring Rs 101 change.*Customer asks: do not ring the bell.*Door pin: https`));
});
test('the note never tells the courier what the customer said about them', async () => {
  const { c, note } = await chat('CUSTOMER_REFUSED', 'en', 'nobody came, he lied', 'tomorrow evening', 'yes');
  assert.equal(c.account!.verdict, 'disputes'); assert.doesNotMatch(note(), /disput|no visit|lied|refused/i);
});
test('a guard is said to hold the cash, and "do not call me" reaches the courier', async () => {
  assert.match((await chat('CUSTOMER_NOT_REACHABLE', 'en', 'leave it with the security guard tomorrow evening', 'yes')).note(), /security guard; the cash is kept with them/);
  assert.match((await chat('CUSTOMER_NOT_REACHABLE', 'en', "please don't call me, message only", 'tomorrow evening', 'yes')).note(), /Do not phone the customer/);
});
test('the customer can check what the visitor said: right, wrong or half, in every language', async () => {
  for (const l of ['en', 'hinglish', 'hi', 'ta'] as Lang[]) {
    const { c, s, say } = await chat('CUSTOMER_NOT_REACHABLE', l, ...BOOKED[l]), w = doorWord(s)!, told = { en: 'he said', hinglish: 'usne bola', hi: 'उसने बोला', ta: 'அவர் சொன்னார்' }[l];
    assert.equal(spokenWord(`${told} ${w.say[l]}`, w), 'right', l); assert.equal(spokenWord(w.say.en, w), 'right', l);
    assert.equal(spokenWord(`${told} ${w.say[l].replace(/ \d+/, '')}`, w), 'lost', l);
    await say(`${told} ${w.say[l]}`); assert.equal(c.atDoor, undefined, l); assert.equal(c.status, 'resolved', l);
    await say(`${told} ${w.say[l].replace(/\d+/, String(w.number === 99 ? 10 : w.number + 1))}`); assert.equal(c.atDoor, true, l); assert.equal(c.status, 'needs_human', l);
  }
});
test('everyday words are not taken for a door word', async () => {
  const { s } = await chat('CUSTOMER_NOT_REACHABLE', 'en', ...BOOKED.en), w = doorWord(s)!;
  for (const t of ['please book monday', 'book 28 december evening', 'the key is with the guard', 'near star bakery', 'my flat is above apple store 12', 'i will be on the train 10 am']) assert.equal(spokenWord(t, w), null, t);
});
test('doorstep moments are recognised in every language', () => {
  const T: [ReturnType<typeof arrival>, string[]][] = [
    ['missing', ['he marked it delivered but I got nothing', 'app shows delivered but not received', 'delivered dikha raha hai par nahi mila', 'डिलीवर्ड दिखा रहा है पर नहीं मिला']],
    ['personal', ['courier wants payment to his personal UPI', 'he is asking me to pay on his gpay', 'apne number pe paise maang raha hai', 'அவருடைய ஜிபே கேட்கிறார்']],
    ['received', ['I received the parcel, thanks', 'got my order', 'parcel mil gaya', 'पार्सल मिल गया', 'பார்சல் கிடைத்துவிட்டது']],
    ['lost', ['courier cannot find my house', 'the delivery boy is asking for my location', 'courier ko ghar nahi mil raha', 'कूरियर को घर नहीं मिल रहा', 'கூரியர் வீடு தெரியவில்லை என்கிறார்']],
    ['outside', ['courier is asking me to come down', 'courier bahar khada hai paise maang raha hai', 'कूरियर नीचे खड़ा है', 'கூரியர் கீழே நிற்கிறார்']],
    ['left', ['courier left without giving the parcel', 'courier chala gaya', 'कूरियर चला गया']], ['gate', ['gate code is 4521', 'gate ka code 4521 hai'.replace('ka ', '')]],
    [null, ['I have not received the parcel', 'has my parcel arrived?', 'I got a message about the parcel', 'tomorrow evening', 'when will I receive my order', 'I received the wrong parcel']],
  ];
  assert.deepEqual(T.flatMap(([want, texts]) => texts.filter((t) => arrival(t) !== want).map((t) => `${t}: ${arrival(t)}, not ${want}`)), []);
  for (const t of ['my new number is 9876543210', 'call me on 98765 43210', 'mera naya number 9876543210 hai', 'मेरा नया नंबर 9876543210 है']) assert.ok(newNumber(t), t);
  assert.ok(!newNumber('my order number is 9876543210')); assert.ok(!newNumber('flat 302, 400021'));
});
test('trouble at the door reaches a person, and good news does not', async () => {
  for (const [t, reason] of [['courier wants payment to his personal UPI', /personal account/], ['courier cannot find my house', /cannot find/], ['he marked it delivered but I got nothing', /Marked delivered/], ['my new number is 9876543210', /phone number/], ['he delivered the wrong item', /Problem with the parcel/]] as const) {
    const { c, say, writes } = await chat('CUSTOMER_NOT_REACHABLE', 'en', ...BOOKED.en); await say(t); assert.equal(viewOf(c), 'urgent', t); assert.match(c.handoffReason!, reason, t); assert.equal(writes().length, 1, t);
  }
  const { c, say } = await chat('CUSTOMER_NOT_REACHABLE', 'en', ...BOOKED.en); assert.match(await say('I received the parcel, thanks'), /reached you/); assert.equal(viewOf(c), 'done');
});
test('when the plan changes after the booking, the desk is told that the note is out of date', async () => {
  const a = await chat('COD_NOT_READY', 'en', 'tomorrow evening', 'I have a 500 note', 'yes', 'I want to pay online', 'yes'); assert.equal(a.writes().length, 2); assert.match(a.c.hub!, /no change needed/); assert.equal(viewOf(a.c), 'urgent');
  await svc.agent.take(a.c, 'desk'); await assert.rejects(svc.agent.humanCommit(a.c, { booking: { date: '2026-12-26', slot: 'evening' } }), /already booked/); await svc.agent.close(a.c); assert.equal(viewOf(a.c), 'done');
  const b = await chat('CUSTOMER_NOT_REACHABLE', 'en', '19.0100, 72.8300', 'tomorrow evening', 'yes', 'my address changed: 44 Hill Road, Bandra, near St Peters church, 400050', 'yes'); assert.match(b.c.hub!, /ignore the map pin/); assert.equal(b.c.pin, undefined);
  await b.say('make it monday morning'); await b.say('yes'); assert.equal(b.c.hub, undefined); assert.doesNotMatch(b.note(), /pin/); assert.equal(viewOf(b.c), 'done');
});
test('a second failed visit opens a new conversation, and a repeated feed line does not', async () => {
  svc.liveTenant = svc.addTenant('live'); const awb = tms.add('CUSTOMER_NOT_REACHABLE', 'en'), ship = tms.ships.get(awb)!; await svc.poll(true);
  const s = svc.store.get('shipment', `${svc.liveTenant}:${awb}`)!, first = svc.contact(s); await svc.agent.receive(first.id, 'tomorrow evening'); await svc.agent.receive(first.id, 'yes');
  await svc.poll(true); assert.equal(s.conversationId, first.id);
  ship.open = true; await svc.poll(true); assert.equal(s.conversationId, first.id); // the same attempt, listed again
  ship.ndr = { ...ship.ndr, attempt_no: 2, reason_code: 'ADDRESS_ISSUE' }; await svc.poll(true); assert.equal(s.conversationId, undefined); assert.equal(s.reason, 'ADDRESS_ISSUE'); assert.equal(s.applied.booking, undefined);
  const second = svc.contact(s); assert.notEqual(second.id, first.id); await svc.agent.receive(second.id, 'address is correct, come monday morning'); await svc.agent.receive(second.id, 'yes');
  assert.deepEqual(ship.next, { date: '2026-12-28', slot: 'morning' }); assert.equal(tms.writes.filter((w) => w.awb === awb && w.action === 'reattempt').length, 2);
});
