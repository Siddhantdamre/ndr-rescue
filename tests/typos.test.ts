import { test } from 'node:test';
import assert from 'node:assert/strict';
import { read } from '../src/nlu.ts';

const see = (text: string) => read(text, { now: new Date('2026-12-21T05:00:00Z'), lang: 'en', addressMode: false });

test('a mistyped STOP is still STOP', () => {
  for (const t of ['STP', 'SSTOP', 'TSOP', 'stpo', 'Stoo', 'stop!']) assert.equal(see(t).optOut, true, t);
  for (const t of ['shop', 'step', 'ok', 'so', 'the top floor', 'near the bus stop']) assert.equal(see(t).optOut, false, t);
});
test('a typo in "day after tomorrow" never turns it into tomorrow', () => {
  for (const t of ['day afer tomorrow evening', 'dya after tomorrow evening', 'day aftr tomorow evening', 'jay aftre tomorrow evening']) assert.equal(see(t).date, '2026-12-23', t);
  for (const t of ['tomorrow evening', 'any time tomorrow evening', 'come by tomorrow evening', 'not today but tomorrow evening']) assert.equal(see(t).date, '2026-12-22', t);
});
