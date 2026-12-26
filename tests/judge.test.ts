import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeLine, parseAddress, read } from '../src/nlu.ts';
import { situation } from '../src/situations.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import { MockTms } from './mock-tms.ts';

/** Found by testing this as a judge would: chats nobody had tried, and a parcel opened a second time. */
const HOME = 'Flat 501, Shanti Heights, Baner Road, Pune 411045';
test('the words around an address do not end up in it', () => {
  for (const p of ['The correct one is', 'Right address is', 'It should be', 'ok note down,', 'Kindly deliver to', 'Sahi wala hai', 'mera naya pata hai', 'naya pata', 'we have moved to', "I've shifted to", 'The new address is', "here's my address:", 'My new address is', 'new address -', 'Sorry, it must be'])
    assert.equal(parseAddress(`${p} ${HOME}`).line1, 'Flat 501, Shanti Heights, Baner Road, Pune', p);
  assert.equal(parseAddress('नया पता है मकान नंबर 12, गांधी नगर, जयपुर 302015').line1, 'मकान नंबर 12, गांधी नगर, जयपुर');
});
test('what was wrong with the old address is not part of the new one', () => {
  const HI = 'मकान 12, गांधी रोड', TA = '12, காந்தி சாலை';
  for (const p of ['flat number galat likha tha, sahi hai', 'the flat number was wrong, it is', 'my address is wrong, please use', 'address galat hai bhai, sahi address:', 'ghar badal liya hai, naya address', 'We moved. New address:', 'Sorry, wrong address. Correct one is', 'house number is incorrect - it should be'])
    assert.deepEqual(parseAddress(`${p} B-204 Sunrise Apartments, Andheri West, near DN Nagar metro, 400053`), { pincode: '400053', landmark: 'DN Nagar metro', line1: 'B-204 Sunrise Apartments, Andheri West' }, p);
  for (const p of ['पता गलत है, सही पता है', 'मकान नंबर गलत था, सही है', 'घर बदल लिया है, नया पता है']) assert.equal(parseAddress(`${p} ${HI}, शिव मंदिर के पास, 400050`).line1, HI, p);
  for (const p of ['முகவரி தவறு, சரியான முகவரி', 'வீட்டு எண் தவறு, சரியானது']) assert.equal(parseAddress(`${p} ${TA}, சிவன் கோவில் அருகில், 600001`).line1, TA, p);
  for (const a of ['House 3, Wrongway Lane', 'Rose Villa, Correct Street 4', '12, Sahi Bagh, Shahibaug', 'Shop 4, New Address Building', 'Moved Heights, Flat 3, Hill Road']) assert.equal(parseAddress(a + ', near Shiv Mandir, 400050').line1, a);
});
test('places that start with "New" keep their name', () => {
  for (const a of ['New Friends Colony, Block C 12, Delhi', 'New Town, Action Area 1, Kolkata', 'New Market Road 14, Mumbai']) assert.equal(parseAddress(a + ' 400013').line1, a);
  assert.match(parseAddress('नया बाजार, मकान 4, अजमेर 305001').line1!, /^नया बाजार/);
});
test('"maine order kiya hi nahi" is an order nobody placed, and "order kiya, nahi mila" is not', () => {
  const says = (t: string) => read(t, { now: new Date('2026-12-21T05:00:00Z'), lang: 'hinglish', addressMode: false });
  for (const t of ['maine ye order kiya hi nahi', 'order kiya to nahi', 'maine order kiya nahi']) assert.equal(says(t).notOrdered, true, t);
  for (const t of ['order kiya tha, nahi mila', 'maine order kiya nahi mila abhi tak']) assert.equal(says(t).notOrdered, false, t);
});
test('a parcel that is already settled opens by saying so, and can still be changed', async () => {
  const NOW = new Date('2026-12-21T05:00:00Z'), tms = await new MockTms().start(); tms.now = () => NOW;
  const make = async () => { const s = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await s.store.init(); return s; };
  const svc = await make(), a = tms.add('CUSTOMER_NOT_REACHABLE', 'en'), b = tms.add('CUSTOMER_REFUSED', 'hi');
  const one = (await svc.startEval(a, 'k'))!; for (const t of ['tomorrow evening', 'yes']) await svc.agent.receive(one.id, t);
  const two = (await svc.startEval(b, 'k'))!; for (const t of ['वापस ले जाओ', 'हाँ']) await svc.agent.receive(two.id, t);
  for (const s of [svc, await make()]) { // the same server, and one that has never seen these parcels
    const again = (await s.startEval(a, 'k'))!; assert.match(again.messages[0].text, /already booked for Tuesday, 22 December, evening/); assert.match(again.messages[0].text, /STOP/);
    assert.match((await s.startEval(b, 'k'))!.messages[0].text, /पहले|रद्द हो चुका/);
  }
  const c = (await svc.startEval(a, 'k'))!; for (const t of ['wednesday morning', 'yes']) await svc.agent.receive(c.id, t);
  assert.deepEqual(tms.ships.get(a)!.next, { date: '2026-12-23', slot: 'morning' }); await tms.stop();
});
test('another place needs its own address, and "I am in the office" does not', () => {
  for (const t of ['Deliver it to my office tomorrow', "send it to my brother's house", 'office pe bhej do kal', 'ऑफिस में भेज दीजिए', 'ஆபீஸுக்கு அனுப்புங்கள்', 'please bring the parcel to the shop']) assert.equal(situation(t).moved, true, t);
  for (const t of ['I am in office till 6, come after that', 'office me hu, shaam ko bhejo', "don't deliver to my office", 'come after office hours', 'ऑफिस में हूँ, शाम को आइए', 'come to my home']) assert.equal(situation(t).moved, false, t);
});
test('a corrected house number keeps the street, and a street sent later joins the flat', () => {
  assert.equal(mergeLine('12 Lake Road, Mumbai', '21 Lake Road', false), '21 Lake Road, Mumbai');
  assert.equal(mergeLine('Flat 201, Rose Villa, Pune', 'Flat 301', false), 'Flat 301, Rose Villa, Pune');
  assert.equal(mergeLine('Flat 3C, Rose Villa', 'MG Road, Pune', true), 'Flat 3C, Rose Villa, MG Road, Pune');
  assert.equal(mergeLine('12 Lake Road, Mumbai', '7 Hill View, Kothrud, Pune', true), '7 Hill View, Kothrud, Pune');
});
test('"address is right" is told apart from "make the address right"', () => {
  const ok = (t: string) => read(t, { now: new Date('2026-12-21T05:00:00Z'), lang: 'en', addressMode: true }).addressOk;
  for (const t of ['pata to sahi hai, courier aaya hi nahi', 'address is correct', 'पता तो सही है']) assert.equal(ok(t), true, t);
  for (const t of ['address sahi karo', 'address is not correct', 'pata sahi nahi hai', 'address correct karna hai', 'address sahi hai kya?']) assert.equal(ok(t), false, t);
});
test('"did not like it, take it back" is a return, and "if I do not like it?" is a question', async () => {
  const NOW = new Date('2026-12-21T05:00:00Z'), tms = await new MockTms().start(); tms.now = () => NOW;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await svc.store.init();
  for (const [lang, text, want] of [['hinglish', 'pasand nahi aaya, wapas kar do', true], ['hi', 'पसंद नहीं आया, वापस ले जाओ', true], ['hinglish', 'pasand nahi aaya to wapas kar sakte hain?', false], ['hi', 'पसंद नहीं आया तो वापस कर सकते हैं क्या', false], ['en', 'if I do not like it can I return it', false]] as const) {
    const c = (await svc.startEval(tms.add('CUSTOMER_REFUSED', lang === 'hinglish' ? null : lang), 'k'))!; await svc.agent.receive(c.id, text); assert.equal(!!c.pending?.rto, want, text);
  }
  await tms.stop();
});
/** A false STOP loses the parcel, and a missed one breaks a promise, so both are checked. */
test('STOP is heard, and a bus stop is not a STOP', () => {
  const stop = (t: string, expecting?: 'landmark') => read(t, { now: new Date('2026-12-21T05:00:00Z'), lang: 'en', addressMode: !!expecting, expecting }).optOut;
  for (const t of ['बस स्टॉप के सामने','पुणे 411038, बस स्टॉप के पास','near BUS STOP, Andheri','opposite the bus stop','Metro stop ke paas','பஸ் ஸ்டாப் அருகில்','பேருந்து ஸ்டாப்','bas stop ke paas',"don't update my address","don't update the address, same one","please stop by tomorrow and text me","don't stop at the gate, message me when here",'phone band tha, update kar na','my chat app was down, tomorrow','tell him to stop at the second gate and message me','no more delays please','remove this from the box before delivery','stop at the shop and send msg','message mat karna guard ko, seedha aa jao','stop the delivery for today, come tomorrow','full stop','one stop after dadar station','no updates since monday, where is it',"I didn't get any message from the courier",'no contact number is needed','संदेश मिला, कल भेजो','last stop of bus 21']) assert.equal(stop(t), false, t);
  for (const t of ['STOP','stop','Stop.','please stop','बस स्टॉप','स्टॉप','स्टॉप करो','stop messaging me','stop sending messages','ஸ்டாப்','bas stop karo','Stop it','unsubscribe','मैसेज बंद करो','no more messages','remove my number',"don't message me",'I said STOP','near bus stop, now stop messaging me',"don't send any more updates",'stop all updates','message mat karo','मुझे मैसेज मत करो','stpo','take my number off your list']) assert.equal(stop(t), true, t);
  for (const t of ['बस स्टॉप', 'bas stop', 'bus stop']) assert.equal(stop(t, 'landmark'), false, t);
});
test('a doubled yes is one answer, and a reopened booking asks for nothing', async () => {
  let at = Date.parse('2026-12-21T05:00:00Z'); const NOW = () => new Date(at), tms = await new MockTms().start(); tms.now = NOW;
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: NOW, llm: null }); await svc.store.init();
  const awb = tms.add('CUSTOMER_NOT_REACHABLE', 'en'), c = (await svc.startEval(awb, 'k'))!; await svc.agent.receive(c.id, 'tomorrow evening');
  await Promise.all([svc.agent.receive(c.id, 'yes'), svc.agent.receive(c.id, 'Yes')]); assert.equal(c.visit!.answer, null); assert.equal(tms.writes.length, 1);
  at += 60_000; await svc.agent.receive(c.id, 'yes'); assert.equal(c.visit!.answer, 'yes');
  const again = (await svc.startEval(awb, 'k'))!; assert.equal(again.status, 'resolved'); at += 90 * 3600_000; await svc.silence(); assert.equal(again.messages.length, 1); assert.equal(again.status, 'resolved');
  await tms.stop();
});
test('"a day later" moves the day on the table and skips Sunday', async () => {
  const NOW = new Date('2026-12-25T05:00:00Z'), tms = await new MockTms().start(); tms.now = () => NOW; // Friday
  const svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, backoffMs: 5 }, now: () => NOW, llm: null }); await svc.store.init();
  const awb = tms.add('CUSTOMER_NOT_REACHABLE', 'en'), c = (await svc.startEval(awb, 'k'))!; for (const t of ['tomorrow morning', 'no, a day later', 'yes']) await svc.agent.receive(c.id, t);
  assert.deepEqual(tms.ships.get(awb)!.next, { date: '2026-12-28', slot: 'morning' }); await tms.stop();
});
test('"if it is not tomorrow, I do not want it" asks for tomorrow', () => {
  const says = (t: string) => read(t, { now: new Date('2026-12-21T05:00:00Z'), lang: 'en', addressMode: false });
  for (const t of ["If it's not tomorrow morning, I don't want it", "if you can't come tomorrow morning then I don't want it", 'agar kal subah nahi aaya to nahi chahiye', 'अगर कल सुबह नहीं आया तो नहीं चाहिए']) { const r = says(t); assert.deepEqual([r.cancel, r.date, r.slot], [false, '2026-12-22', 'morning'], t); }
  for (const t of ["I don't want it", 'if it is broken I do not want it, cancel', 'nahi chahiye']) assert.equal(says(t).cancel, true, t);
});
