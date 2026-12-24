import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { area, calendar, circle, cover, csv, gpx, heading, notesFor, slotStart, sun, table, tally } from '../public/handy.js';
import { features, SAME, text } from '../scripts/list-features.ts';

test('the feature list matches the code, and every tool is there once with its own name', async () => {
  const { pages, total } = await features(), ids = new Set(pages.flatMap(([p, , l]) => l.map((x) => `${p}:${x.id}`))); assert.ok(total >= 300, String(total));
  for (const [p, , l] of pages) { assert.equal(new Set(l.map((x) => x.id)).size, l.length, p); assert.equal(new Set(l.map((x) => x.name)).size, l.length, p); const keys = l.map((x) => x.key.toLowerCase()).filter(Boolean); assert.equal(new Set(keys).size, keys.length, `${p}: a key is used twice`); }
  for (const id of Object.values(SAME).flat()) assert.ok(ids.has(id), id); assert.equal(readFileSync(new URL('../docs/features.md', import.meta.url), 'utf8').replaceAll('\r', ''), await text(), 'Run npm run features');
});
test('the phone tools and the desk replies exist in all four languages and promise no money', async () => {
  const chat = (await import(new URL('../public/chat-tools.js', import.meta.url).href)), { SAY } = await import(new URL('../public/desk-tools.js', import.meta.url).href), script = { hi: /\p{Script=Devanagari}/u, ta: /\p{Script=Tamil}/u };
  for (const x of chat.ITEMS) for (const l of ['en', 'hinglish', 'hi', 'ta']) assert.ok(x.name[l]?.length > 2, `${x.id} ${l}`); for (const x of chat.ITEMS) { assert.match(x.name.hi, script.hi); assert.match(x.name.ta, script.ta); }
  for (const [id, t] of [...Object.entries(chat.SAID), ...Object.entries(SAY)] as [string, string[]][]) { assert.equal(t.length, 4, id); assert.match(t[2], script.hi, id); assert.match(t[3], script.ta, id); }
  for (const t of Object.values(SAY).flat() as string[]) assert.doesNotMatch(t, /refund|discount|free|cashback|रिफंड|छूट|மீட்டெடு|தள்ளுபடி/i);
});
test('a spreadsheet cannot run a formula hidden in a customer’s name', () => { const t = csv([['Name', 'Note'], ['=HYPERLINK("x")', 'a, b'], ['+91', 5]]); assert.match(t, /^\ufeffName,Note\r\n"'=HYPERLINK\(""x""\)","a, b"\r\n'\+91,5\r\n$/); });
test('a calendar entry has the right hour in India, safe text and short lines', () => {
  const t = calendar({ id: 'A1', title: 'डिलीवरी: Kurta', note: 'Word: Parrot, 48\nPay; ₹399 ' + 'x'.repeat(200), date: '2026-12-25', slot: 'evening', now: new Date('2026-12-24T00:00:00Z') }); assert.match(t, /DTSTART:20261225T103000Z/); assert.match(t, /DTEND:20261225T143000Z/); assert.match(t, /Parrot\\, 48\\nPay\\; /);
  for (const l of t.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, l); assert.match(t.replaceAll('\r\n ', ''), /SUMMARY:डिलीवरी: Kurta\r\n/); assert.equal(slotStart('2026-12-25', 'morning').toISOString(), '2026-12-25T03:30:00.000Z');
});
test('notes, counting, names and lists', () => {
  assert.deepEqual(notesFor(1399), [[500, 2], [200, 1], [100, 1], [50, 1], [20, 2], [5, 1], [2, 2]]); for (let n = 1; n < 3000; n += 7) assert.equal(notesFor(n).reduce((a, [v, k]) => a + v * k, 0), n);
  assert.deepEqual(tally(['a', 'b', 'a', ''], (x) => x), [['a', 2], ['b', 1]]); assert.equal(cover('Asha Rao'), 'A••• R••'); assert.equal(cover('आशा'), 'आ••'); assert.deepEqual(table('# G\na | Name | Note | K\n\nb | Other'), [{ id: 'a', group: 'G', name: 'Name', note: 'Note', key: 'K' }, { id: 'b', group: 'G', name: 'Other', note: '', key: '' }]);
});
test('sun, directions, circles and areas agree with known values', () => {
  const noon = sun(28.61, 77.21, new Date('2026-12-21T06:50:00Z')); assert.ok(Math.abs(noon.height - 38) < 1, String(noon.height)); assert.ok(Math.abs(noon.from - 180) < 3); assert.ok(sun(28.61, 77.21, new Date('2026-12-21T18:30:00Z')).height < -50); assert.ok(sun(28.61, 77.21, new Date('2026-12-21T02:30:00Z')).from < 130);
  assert.ok(Math.abs(sun(-33.92, 18.42, new Date('2026-12-21T10:45:00Z')).height - 79.5) < 1.2); assert.ok(sun(69.65, 18.96, new Date('2026-12-21T10:45:00Z')).height < 0);
  const a = { lat: 26, lon: 85 }; assert.equal(heading(a, { lat: 26.1, lon: 85 }), 'north'); assert.equal(heading(a, { lat: 25.9, lon: 84.89 }), 'south-west'); assert.equal(heading(a, { lat: 26, lon: 85.1 }), 'east');
  const c = circle(a, 400); assert.deepEqual(c[0], c.at(-1)); assert.ok(Math.abs(area(c.slice(0, -1)) / (Math.PI * 400 ** 2) - 1) < 0.01); assert.equal(area([[1, 1], [2, 2]]), 0);
  assert.match(gpx('A & <B>', [[85, 26]]), /<name>A &amp; &lt;B&gt;<\/name><trkseg><trkpt lat="26" lon="85"\/>/);
});
