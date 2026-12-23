/**
 * EXPLORATORY (not pre-registered), testing the hypothesis left open in docs/research/attempt-audit.md:
 * is the wrong-flag excess that calibration cannot remove caused by the single-Beta prior on f?
 * Each replication scores the same simulated data twice, with shape 'beta' and shape 'mixture'.
 * Run: node research/mixture.ts [reps] → docs/research/mixture-results.json
 */
import { writeFileSync } from 'node:fs';
import { beta, estimate, rng, type AuditOptions } from '../src/audit.ts';

const REPS = Number(process.argv[2] ?? 100), GROUPS = 200, TAU = 0.1, S = 0.85;
const poisson = (r: () => number, m: number) => { const e = Math.exp(-m); let k = 0, p = 1; do { k++; p *= r(); } while (p > e); return k - 1; };

interface Cell { name: string; l: number; m: number; opts: (cal: { n: number; no: number }) => AuditOptions; calN: number }
const CELLS: Cell[] = [
  ...[10, 20, 40].map((m) => ({ name: 'A', l: 0.06, m, calN: 0, opts: () => ({}) })),
  ...[20, 40].map((m) => ({ name: 'B+cal 2000, flat prior on l', l: 0.12, m, calN: 2000, opts: (cal: { n: number; no: number }) => ({ calibration: cal, l: [1, 1] as [number, number] }) })),
];

function run(c: Cell, seed: number) {
  const r = rng(seed); const truth: number[] = []; const counts = [];
  for (let g = 0; g < GROUPS; g++) {
    const f = r() < 0.15 ? beta(r, 6, 9) : beta(r, 1, 30); let n = 0, no = 0;
    const a = poisson(r, c.m); for (let i = 0; i < a; i++) { n++; if (r() < (r() < f ? S : c.l)) no++; }
    truth.push(f); counts.push({ group: 'g' + g, n, no });
  }
  let cno = 0; for (let i = 0; i < c.calN; i++) if (r() < c.l) cno++;
  const idx = new Map(counts.map((x, i) => [x.group, i])), bad = truth.filter((f) => f > TAU).length;
  const score = (shape: 'beta' | 'mixture') => {
    const res = estimate(counts, { seed: seed + 1, shape, ...c.opts({ n: c.calN, no: cno }) });
    const flagged = res.groups.filter((g) => g.flagged), falseF = flagged.filter((g) => truth[idx.get(g.group)!] <= TAU).length;
    const sq = res.groups.reduce((t, g) => t + (g.mean - truth[idx.get(g.group)!]) ** 2, 0) / res.groups.length;
    return { fdp: flagged.length ? falseF / flagged.length : 0, power: bad ? (flagged.length - falseF) / bad : 0, rmse: Math.sqrt(sq) };
  };
  return { beta: score('beta'), mixture: score('mixture') };
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const rows = [];
for (const c of CELLS) {
  const xs = Array.from({ length: REPS }, (_, i) => run(c, 9_000_000 + 100_000 * CELLS.indexOf(c) + i));
  const row = { cell: c.name, m: c.m, reps: REPS, ...Object.fromEntries((['beta', 'mixture'] as const).flatMap((k) => [[k + 'Fdr', avg(xs.map((x) => x[k].fdp))], [k + 'Power', avg(xs.map((x) => x[k].power))], [k + 'Rmse', avg(xs.map((x) => x[k].rmse))]])) };
  rows.push(row);
  const p = (x: number) => (100 * x).toFixed(1) + '%';
  console.log(`${c.name.padEnd(28)} m=${c.m}: beta FDR ${p(row.betaFdr)} power ${p(row.betaPower)} rmse ${row.betaRmse.toFixed(3)} | mixture FDR ${p(row.mixtureFdr)} power ${p(row.mixturePower)} rmse ${row.mixtureRmse.toFixed(3)}`);
}
writeFileSync(new URL('../docs/research/mixture-results.json', import.meta.url), JSON.stringify({ exploratory: true, reps: REPS, rows }, null, 1) + '\n');
