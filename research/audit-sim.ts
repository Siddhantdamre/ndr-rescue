/**
 * Simulation study for the attempt audit, as fixed in docs/research/PREREGISTRATION.md.
 * Run: node research/audit-sim.ts [reps]   → docs/research/sim-results.json
 */
import { writeFileSync } from 'node:fs';
import { beta, estimate, rng, type AuditOptions, type GroupCount } from '../src/audit.ts';

const REPS = Number(process.argv[2] ?? 200), GROUPS = 200, TAU = 0.1;
const MS = [5, 10, 20, 40];

interface Scenario { name: string; l: number; answerIfFake: number; answerIfReal: number; calibrate?: number }
const SCENARIOS: Scenario[] = [
  { name: 'A', l: 0.06, answerIfFake: 1, answerIfReal: 1 },
  { name: 'B', l: 0.12, answerIfFake: 1, answerIfReal: 1 },
  { name: 'B+cal', l: 0.12, answerIfFake: 1, answerIfReal: 1, calibrate: 200 },
  { name: 'C', l: 0.06, answerIfFake: 0.8, answerIfReal: 0.5 },
];
const S = 0.85;

function poisson(r: () => number, m: number) { const L = Math.exp(-m); let k = 0, p = 1; do { k++; p *= r(); } while (p > L); return k - 1; }

function replicate(sc: Scenario, m: number, seed: number) {
  const r = rng(seed);
  const truth: number[] = [], counts: GroupCount[] = [];
  let fakeAnswered = 0, answered = 0, allAttempts = 0, allFake = 0;
  for (let g = 0; g < GROUPS; g++) {
    const f = r() < 0.15 ? beta(r, 6, 9) : beta(r, 1, 30);
    // m is the expected number of answers; under scenario C fewer attempts get an answer, so more attempts are needed
    const meanAnswer = f * sc.answerIfFake + (1 - f) * sc.answerIfReal;
    const attempts = poisson(r, m / meanAnswer); allAttempts += attempts; allFake += attempts * f;
    let n = 0, no = 0;
    for (let a = 0; a < attempts; a++) {
      const fake = r() < f;
      if (r() >= (fake ? sc.answerIfFake : sc.answerIfReal)) continue;
      n++; if (fake) fakeAnswered++;
      if (r() < (fake ? S : sc.l)) no++;
    }
    truth.push(f); counts.push({ group: 'g' + g, n, no });
    answered += n;
  }
  let calibration: AuditOptions['calibration'];
  if (sc.calibrate) { let no = 0; for (let i = 0; i < sc.calibrate; i++) if (r() < sc.l) no++; calibration = { n: sc.calibrate, no }; }
  const res = estimate(counts, { seed: seed + 1, calibration });
  const byGroup = new Map(res.groups.map((g) => [g.group, g]));
  // Truth for the pooled rate: the share of fake attempts among all attempts, weighted like the answers would be if everyone answered.
  const attemptsTruth = counts.reduce((t, c, i) => t + truth[i] * Math.max(c.n, 0), 0) / Math.max(1, answered);
  const allTruth = allFake / Math.max(1, allAttempts);
  let se = 0, seNaive = 0, cover = 0, used = 0, flagged = 0, falseFlags = 0, bad = 0, found = 0, nFlag = 0, nFalse = 0;
  counts.forEach((c, i) => {
    const f = truth[i], isBad = f > TAU; if (isBad) bad++;
    const g = byGroup.get(c.group);
    const naiveFlag = c.n >= 3 && c.no / c.n > 0.2;
    if (naiveFlag) { nFlag++; if (!isBad) nFalse++; }
    if (!g) return;
    used++; se += (g.mean - f) ** 2; seNaive += (g.naive - f) ** 2; if (f >= g.lo && f <= g.hi) cover++;
    if (g.flagged) { flagged++; if (!isBad) falseFlags++; else found++; }
  });
  return {
    pooledTruth: sc.answerIfFake === sc.answerIfReal ? attemptsTruth : allTruth, pooledNaive: res.pooled.naive, pooledCorrected: res.pooled.corrected,
    pooledCovered: (sc.answerIfFake === sc.answerIfReal ? attemptsTruth : allTruth) >= res.pooled.lo && (sc.answerIfFake === sc.answerIfReal ? attemptsTruth : allTruth) <= res.pooled.hi,
    rmse: Math.sqrt(se / used), rmseNaive: Math.sqrt(seNaive / used), coverage: cover / used,
    fdp: flagged ? falseFlags / flagged : 0, power: bad ? found / bad : 0, flagged,
    naiveFdp: nFlag ? nFalse / nFlag : 0, naivePower: bad ? counts.filter((c, i) => truth[i] > TAU && c.n >= 3 && c.no / c.n > 0.2).length / bad : 0,
  };
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const out: Record<string, unknown>[] = [];
const t0 = Date.now();
for (const sc of SCENARIOS) for (const m of MS) {
  const runs = Array.from({ length: REPS }, (_, i) => replicate(sc, m, 1000 * (MS.indexOf(m) + 1) + 100000 * SCENARIOS.indexOf(sc) + i));
  const row = {
    scenario: sc.name, m, reps: REPS,
    pooledTruth: mean(runs.map((x) => x.pooledTruth)), pooledNaive: mean(runs.map((x) => x.pooledNaive)), pooledCorrected: mean(runs.map((x) => x.pooledCorrected)),
    pooledBias: mean(runs.map((x) => x.pooledCorrected - x.pooledTruth)), pooledNaiveBias: mean(runs.map((x) => x.pooledNaive - x.pooledTruth)),
    pooledCoverage: mean(runs.map((x) => (x.pooledCovered ? 1 : 0))),
    rmse: mean(runs.map((x) => x.rmse)), rmseNaive: mean(runs.map((x) => x.rmseNaive)), coverage: mean(runs.map((x) => x.coverage)),
    fdr: mean(runs.map((x) => x.fdp)), power: mean(runs.map((x) => x.power)), flagged: mean(runs.map((x) => x.flagged)),
    naiveFdr: mean(runs.map((x) => x.naiveFdp)), naivePower: mean(runs.map((x) => x.naivePower)),
  };
  out.push(row);
  console.log(`${sc.name.padEnd(5)} m=${String(m).padEnd(2)} pooled truth ${(row.pooledTruth * 100).toFixed(1)} naive ${(row.pooledNaive * 100).toFixed(1)} corrected ${(row.pooledCorrected * 100).toFixed(1)} | rmse ${row.rmse.toFixed(3)} vs ${row.rmseNaive.toFixed(3)} | cover ${(row.coverage * 100).toFixed(0)}% | FDR ${(row.fdr * 100).toFixed(1)}% power ${(row.power * 100).toFixed(0)}% | naive FDR ${(row.naiveFdr * 100).toFixed(1)}% power ${(row.naivePower * 100).toFixed(0)}%  (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
writeFileSync(new URL('../docs/research/sim-results.json', import.meta.url), JSON.stringify({ reps: REPS, groups: GROUPS, tau: TAU, rows: out }, null, 1) + '\n');
