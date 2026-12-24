import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fromPlusCode, metresApart, plusCode } from '../public/pluscode.js';
import { LANGS, NOTE_GROUPS, NOTES, QUESTION_GROUPS, QUESTIONS, takeNotes, takePin, whichQuestion } from '../src/doorstep.ts';
import { read } from '../src/nlu.ts';
import { situation } from '../src/situations.ts';

const now = new Date('2026-12-21T04:30:00Z');
test('the catalogues are whole: every line in four languages, no id or label twice', () => {
  for (const [list, words] of [[NOTES, (x: never) => (x as typeof NOTES[0]).label], [QUESTIONS, (x: never) => (x as typeof QUESTIONS[0]).ask]] as const) {
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    for (const l of LANGS) { const all = list.map((x) => words(x as never)[l]); for (const [i, t] of all.entries()) assert.ok(t && t.length > 3, `${list[i].id} ${l}`); assert.equal(new Set(all).size, all.length, l); }
  }
  for (const q of QUESTIONS) for (const l of LANGS) { assert.ok(q.answer[l]?.length > 4, `${q.id} ${l}`); assert.deepEqual((q.answer[l].match(/\{\w+\}/g) ?? []).sort(), (q.answer.en.match(/\{\w+\}/g) ?? []).sort(), `${q.id} ${l} uses other facts than English`); }
  for (const g of [...NOTE_GROUPS, ...QUESTION_GROUPS]) for (const l of LANGS) assert.ok(g.name[l], `${g.id} ${l}`);
  for (const n of NOTES) { assert.match(n.label.hi, /\p{Script=Devanagari}/u, n.id); assert.match(n.label.ta, /\p{Script=Tamil}/u, n.id); assert.ok(n.courier.length < 90, n.id); }
});
test('every wish is recognised in every language, alone, with a yes, and beside a day', () => {
  const wrong: string[] = [], yes = { en: 'Yes', hinglish: 'Haan', hi: 'हाँ', ta: 'ஆம்' }, day = { en: 'tomorrow evening', hinglish: 'kal shaam', hi: 'कल शाम', ta: 'நாளை மாலை' };
  for (const n of NOTES) for (const l of LANGS) {
    const alone = takeNotes(n.label[l]); if (alone.ids.join() !== n.id || alone.rest) wrong.push(`${n.id} ${l} alone: ${alone.ids} left "${alone.rest}"`);
    const a = takeNotes(`${yes[l]}, ${n.label[l]}`), r = read(a.rest, { now, lang: l, addressMode: false }); if (a.ids.join() !== n.id || !r.agrees) wrong.push(`${n.id} ${l} with yes: ${a.ids} agrees=${r.agrees}`);
    const b = takeNotes(`${day[l]}. ${n.label[l]}`), d = read(b.rest, { now, lang: l, addressMode: false }); if (b.ids.join() !== n.id || d.slot !== 'evening' || !d.date) wrong.push(`${n.id} ${l} with day: ${b.ids} ${d.date} ${d.slot}`);
    if (read(n.label[l], { now, lang: l, addressMode: false }).optOut) wrong.push(`${n.id} ${l} reads as STOP`);
  }
  assert.deepEqual(wrong, []);
});
test('every question is recognised in every language', () => {
  const wrong: string[] = []; for (const q of QUESTIONS) for (const l of LANGS) { if (whichQuestion(q.ask[l])?.id !== q.id) wrong.push(`${q.id} ${l}: ${whichQuestion(q.ask[l])?.id}`); if (takeNotes(q.ask[l]).ids.length) wrong.push(`${q.id} ${l} also a wish: ${takeNotes(q.ask[l]).ids}`); if (read(q.ask[l], { now, lang: l, addressMode: false }).optOut) wrong.push(`${q.id} ${l} reads as STOP`); }
  assert.deepEqual(wrong, []);
});
test('wishes in people\'s own words, and ordinary messages that are none', () => {
  for (const [text, id] of [["please don't ring the bell", 'no_bell'], ['bell mat bajana', 'no_bell'], ['lift is not working', 'lift_broken'], ['there is a dog at home', 'dog'], ['baby is sleeping', 'baby'], ['ask him to bring a qr code', 'qr'], ['do not leave it with the guard', 'not_guard'], ['guard ko mat dena', 'not_guard'], ['i am hard of hearing', 'hearing'], ['please carry a pen', 'pen'], ['google map is wrong', 'map_wrong'], ['call me twice', 'call_twice'], ['i will come to the gate', 'meet_gate'], ['take a photo first', 'photo']]) assert.deepEqual(takeNotes(text).ids, [id], text);
  for (const text of ['tomorrow evening', 'yes', 'no', 'cancel it', 'I never refused', 'nobody came', 'leave it with the guard', 'give it to my neighbour', 'call me before coming', 'my mother will take it', 'pay online', 'who is this?', 'I was at home all day', 'Flat 12, Shanti Nagar, near SBI bank', 'your courier asked for 50 extra', 'STOP', 'kal shaam ko bhejo', 'मुझे नहीं चाहिए', 'நாளை காலை']) assert.deepEqual(takeNotes(text).ids, [], text);
  assert.equal(situation(takeNotes('do not leave it with the guard').rest).request, null);
});
test('Plus Codes match known ones, and come back to within three metres everywhere', () => {
  assert.equal(plusCode(20.3701125, 2.782234375).slice(0, 11), '7FG49QCJ+2V'); assert.equal(plusCode(47.0000625, 8.0000625).slice(0, 11), '8FVC2222+22');
  for (let lat = -84; lat <= 84; lat += 7.31) for (let lon = -179.9; lon < 180; lon += 13.7) { const back = fromPlusCode(plusCode(lat, lon))!; assert.ok(metresApart({ lat, lon }, back) < 3, `${lat},${lon}`); }
  const at = { lat: 26.152, lon: 85.897 }; assert.ok(metresApart(at, fromPlusCode(plusCode(at.lat, at.lon).slice(4), { lat: 26.17, lon: 85.9 })!) < 3); assert.equal(fromPlusCode('hello'), null); assert.equal(fromPlusCode('5V2W+RR'), null);
});
const parcel = { address: { line1: '1', city: 'Mumbai', pincode: '400013' }, applied: {} } as never;
test('a pin is read from numbers, a code or a full map link; a far one is refused; short links are never opened', () => {
  for (const text of ['My door is at 19.004500, 72.826800', 'https://www.google.com/maps/place/x/@19.0045,72.8268,17z', 'https://maps.google.com/?q=19.0045,72.8268', `door ${plusCode(19.0045, 72.8268)}`]) { const r = takePin(text, parcel); assert.ok(r.pin && metresApart(r.pin, { lat: 19.0045, lon: 72.8268 }) < 4, text); assert.ok(!/\d/.test(r.rest), r.rest); }
  assert.equal(takePin('My door is at 28.6139, 77.2090', parcel).pin, null); assert.ok(takePin('28.6139, 77.2090', parcel).far! > 1000);
  assert.equal(takePin('https://maps.app.goo.gl/AbC123', parcel).closed, true); assert.equal(takePin('https://evil.example/maps/@19.0045,72.8268', parcel).pin, null);
  for (const t of ['yes', 'flat 12.5, 400013', '9876543210', 'pay 500', '21.12.2026']) assert.equal(takePin(t, parcel).pin, null, t);
});

// ---- through the whole agent: what a tap does must reach the courier, and nothing else may happen
import { world } from './doorstep-world.ts';
test('every wish, in every language, reaches the courier in the TMS note after a yes, and never without one', { timeout: 120_000 }, async (t) => {
  const w = await world(t); const wrong: string[] = [], yes = { en: 'Yes', hinglish: 'Haan', hi: 'हाँ', ta: 'ஆம்' }, day = { en: 'tomorrow evening', hinglish: 'kal shaam', hi: 'कल शाम', ta: 'நாளை மாலை' };
  for (const l of LANGS) for (const n of NOTES) {
    const c = await w.start(l); await c.say(n.label[l]); const plan = await c.say(day[l]);
    if (!plan.includes(n.label[l])) wrong.push(`${n.id} ${l}: not read back`); if (c.writes().length) wrong.push(`${n.id} ${l}: written before the yes`);
    await c.say(yes[l]); const [one, ...more] = c.writes(); if (more.length || !String(one?.note).includes(n.courier)) wrong.push(`${n.id} ${l}: ${JSON.stringify(one)}`);
  }
  assert.deepEqual(wrong, []);
});
test('every question, in every language, gets its answer, fills in all facts and writes nothing', { timeout: 120_000 }, async (t) => {
  const w = await world(t); const wrong: string[] = [];
  for (const l of LANGS) for (const q of QUESTIONS) {
    const c = await w.start(l), said = await c.say(q.ask[l]), fixed = q.answer[l].split(/\{\w+\}/).sort((a, b) => b.length - a.length)[0];
    if (!said.includes(fixed) || /\{|undefined|NaN/.test(said)) wrong.push(`${q.id} ${l}: ${said.slice(0, 160)}`); if (c.writes().length || !['active', 'awaiting_slot'].includes(c.status())) wrong.push(`${q.id} ${l}: ${c.status()} ${c.writes().length}`);
  }
  assert.deepEqual(wrong, []);
});
test('a wish with the yes is saved with it; a wish after the booking goes to the desk, never into a second booking', async (t) => {
  const w = await world(t), c = await w.start('en'); await c.say('tomorrow evening'); await c.say("yes, don't ring the bell, my door is at 19.0045, 72.8268");
  assert.equal(c.writes().length, 1); assert.match(String(c.writes()[0].note), /do not ring the bell.*Door pin: https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=19\.004500,72\.826800/);
  assert.match(await c.say('there is a dog at home'), /./); assert.equal(c.status(), 'needs_human'); assert.match(c.reason(), /dog/); assert.equal(c.writes().length, 1);
});
test('a pin far from the address is refused, and STOP wins over everything', async (t) => {
  const w = await world(t), c = await w.start('en'); assert.match(await c.say('my door is at 28.6139, 77.2090'), /km from the address/); await c.say('tomorrow evening'); await c.say('yes'); assert.doesNotMatch(String(c.writes()[0].note), /Door pin/);
  const d = await w.start('en'); await d.say("STOP, and don't ring the bell"); assert.equal(d.status(), 'opted_out');
});
test('at most six wishes travel, and the customer is told', async (t) => {
  const w = await world(t), c = await w.start('en'); for (const n of NOTES.slice(0, 6)) await c.say(n.label.en); assert.match(await c.say(NOTES[20].label.en), /first 6/); await c.say('tomorrow evening'); await c.say('yes'); assert.doesNotMatch(String(c.writes()[0].note), new RegExp(NOTES[20].courier));
});
