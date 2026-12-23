/** Scores the pre-registered predictions P1–P8 against docs/research/sim-results.json. Prints a Markdown table. */
import { readFileSync } from 'node:fs';

interface Row { scenario: string; m: number; pooledTruth: number; pooledNaive: number; pooledCorrected: number; pooledBias: number; rmse: number; rmseNaive: number; coverage: number; fdr: number; power: number; naiveFdr: number }
const { rows } = JSON.parse(readFileSync(new URL('../docs/research/sim-results.json', import.meta.url), 'utf8')) as { rows: Row[] };
const at = (s: string, m: number) => rows.find((r) => r.scenario === s && r.m === m)!;
const pct = (x: number) => (100 * x).toFixed(1) + '%', pts = (x: number) => (100 * x >= 0 ? '+' : '') + (100 * x).toFixed(1) + ' pts';

const A20 = at('A', 20), A10 = at('A', 10);
const overstate = A20.pooledNaive / A20.pooledTruth - 1;
const fdrA = [5, 10, 20, 40].map((m) => at('A', m).fdr);
const checks: [string, string, boolean][] = [
  ['P1', `naive overstates by ${pct(overstate)}; corrected bias ${pts(A20.pooledBias)} (m = 20)`, overstate > 0.3 && Math.abs(A20.pooledBias) <= 0.015],
  ['P2', `RMSE ratio ${(A10.rmse / A10.rmseNaive).toFixed(2)} (m = 10)`, A10.rmse / A10.rmseNaive <= 0.8],
  ['P3', `FDR by m: ${fdrA.map(pct).join(', ')}; naive FDR ${pct(at('A', 5).naiveFdr)} at m = 5`, fdrA.every((f) => f <= 0.12) && at('A', 5).naiveFdr > 0.2],
  ['P4', `coverage ${pct(A20.coverage)} (m = 20)`, A20.coverage >= 0.85 && A20.coverage <= 0.95],
  ['P5', `power ${pct(A20.power)} (m = 20)`, A20.power >= 0.6],
  ['P6', `FDR ${pct(at('B', 40).fdr)} (B, m = 40)`, at('B', 40).fdr > 0.2],
  ['P7', `FDR ${pct(at('B+cal', 40).fdr)} (B+cal, m = 40)`, at('B+cal', 40).fdr <= 0.12],
  ['P8', `pooled bias ${pts(at('C', 20).pooledBias)} (C, m = 20)`, at('C', 20).pooledBias > 0.02],
];
console.log('| # | Result | Verdict |\n|---|---|---|');
for (const [id, what, ok] of checks) console.log(`| ${id} | ${what} | ${ok ? 'held' : '**failed**'} |`);
console.log(`\n${checks.filter((c) => c[2]).length} of ${checks.length} predictions held.`);
