import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beta, estimate, pooledRate, rng } from '../src/audit.ts';

test('a group whose customers keep contradicting the courier is flagged; quiet groups are not', () => {
  const counts = [
    ...Array.from({ length: 40 }, (_, i) => ({ group: 'clean' + i, n: 20, no: i % 4 === 0 ? 2 : 1 })),
    { group: 'bad', n: 20, no: 11 },
  ];
  const r = estimate(counts);
  const bad = r.groups.find((g) => g.group === 'bad')!;
  assert.ok(bad.flagged && bad.pBad > 0.95, `bad pBad ${bad.pBad}`);
  assert.ok(bad.lo > 0.1 && bad.hi < 0.9, `${bad.lo}-${bad.hi}`);
  assert.equal(r.groups.filter((g) => g.flagged).length, 1);
});

test('a few "no" answers in a tiny group are not enough to accuse it', () => {
  const counts = [...Array.from({ length: 30 }, (_, i) => ({ group: 'g' + i, n: 15, no: 1 })), { group: 'tiny', n: 2, no: 1 }];
  const tiny = estimate(counts).groups.find((g) => g.group === 'tiny')!;
  assert.equal(tiny.flagged, false);
  assert.ok(tiny.naive === 0.5 && tiny.mean < 0.25, `shrunk to ${tiny.mean}`);
});

test('the pooled rate removes customers who say "no" after a real attempt', () => {
  // 10% fake, s = 0.85, l = 0.06: about 14% say no, but only 10% were fake
  const r = rng(3); let no = 0; const n = 20000;
  for (let i = 0; i < n; i++) { const fake = r() < 0.1; if (r() < (fake ? 0.85 : 0.06)) no++; }
  const p = pooledRate([{ group: 'all', n, no }]);
  assert.ok(p.naive > 0.13, `naive ${p.naive}`);
  assert.ok(Math.abs(p.corrected - 0.1) < 0.015, `corrected ${p.corrected}`);
  assert.ok(p.lo < 0.1 && p.hi > 0.1);
});

test('a calibration set of proven-real attempts moves the false-dispute rate', () => {
  const counts = [{ group: 'a', n: 400, no: 60 }];
  const plain = pooledRate(counts), calibrated = pooledRate(counts, { calibration: { n: 500, no: 60 } });
  assert.ok(calibrated.corrected < plain.corrected, `${calibrated.corrected} < ${plain.corrected}`);
});

test('beta sampler has the right mean', () => {
  const r = rng(9); let t = 0; for (let i = 0; i < 20000; i++) t += beta(r, 3, 47);
  assert.ok(Math.abs(t / 20000 - 0.06) < 0.003);
});

test('groups with no answers are left out, and an empty input is safe', () => {
  assert.equal(estimate([{ group: 'x', n: 0, no: 0 }]).groups.length, 0);
  assert.equal(pooledRate([]).answers, 0);
});

test('the two-population prior (exploratory) finds the same bad group and reports the bad share it fitted', () => {
  const counts = [...Array.from({ length: 40 }, (_, i) => ({ group: 'c' + i, n: 20, no: i % 4 === 0 ? 2 : 1 })), ...Array.from({ length: 6 }, (_, i) => ({ group: 'b' + i, n: 20, no: 9 + i }))];
  const r = estimate(counts, { shape: 'mixture' });
  assert.deepEqual(r.groups.filter((g) => g.flagged).map((g) => g.group).sort(), ['b0', 'b1', 'b2', 'b3', 'b4', 'b5']);
  assert.ok(r.prior.badShare! >= 0.05 && r.prior.badShare! <= 0.3, `bad share ${r.prior.badShare}`);
});
