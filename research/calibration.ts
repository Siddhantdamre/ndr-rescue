/**
 * EXPLORATORY, written after P7 failed (not pre-registered). Scenario B (true l = 0.12, assumed Beta(3, 47)):
 * how many proven-real attempts does it take to bring the false-discovery rate back under q = 10%,
 * and does a weak prior on l (Beta(1, 1) once calibration data exist) help?
 * Run: node research/calibration.ts [reps] → docs/research/calibration-results.json
 */
import { writeFileSync } from 'node:fs';
import { beta, estimate, rng } from '../src/audit.ts';

const REPS = Number(process.argv[2] ?? 100), GROUPS = 200, TAU = 0.1, S = 0.85, L = 0.12;
const poisson = (r: () => number, m: number) => { const e = Math.exp(-m); let k = 0, p = 1; do { k++; p *= r(); } while (p > e); return k - 1; };

function run(m: number, calN: number, weak: boolean, seed: number) {
  const r = rng(seed); const truth: number[] = []; const counts = [];
  for (let g = 0; g < GROUPS; g++) {
    const f = r() < 0.15 ? beta(r, 6, 9) : beta(r, 1, 30); let n = 0, no = 0;
    const a = poisson(r, m); for (let i = 0; i < a; i++) { n++; if (r() < (r() < f ? S : L)) no++; }
    truth.push(f); counts.push({ group: 'g' + g, n, no });
  }
  let cno = 0; for (let i = 0; i < calN; i++) if (r() < L) cno++;
  const res = estimate(counts, { seed: seed + 1, calibration: calN ? { n: calN, no: cno } : undefined, ...(weak ? { l: [1, 1] as [number, number] } : {}) });
  const idx = new Map(counts.map((c, i) => [c.group, i]));
  const flagged = res.groups.filter((g) => g.flagged), bad = truth.filter((f) => f > TAU).length;
  const falseF = flagged.filter((g) => truth[idx.get(g.group)!] <= TAU).length;
  return { fdp: flagged.length ? falseF / flagged.length : 0, power: bad ? (flagged.length - falseF) / bad : 0 };
}

const rows = [];
for (const m of [20, 40]) for (const weak of [false, true]) for (const calN of [200, 500, 1000, 2000]) {
  const xs = Array.from({ length: REPS }, (_, i) => run(m, calN, weak, 7_000_000 + 10_000 * calN + 1000 * m + (weak ? 500 : 0) + i));
  const row = { m, prior: weak ? 'Beta(1,1)' : 'Beta(3,47)', calibration: calN, fdr: xs.reduce((t, x) => t + x.fdp, 0) / REPS, power: xs.reduce((t, x) => t + x.power, 0) / REPS };
  rows.push(row); console.log(`m=${m} prior ${row.prior.padEnd(10)} cal ${String(calN).padStart(4)}: FDR ${(row.fdr * 100).toFixed(1)}% power ${(row.power * 100).toFixed(0)}%`);
}
writeFileSync(new URL('../docs/research/calibration-results.json', import.meta.url), JSON.stringify({ exploratory: true, reps: REPS, trueL: L, rows }, null, 1) + '\n');
