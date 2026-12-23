/**
 * Attempt audit: turns customers' answers to "did our delivery partner call you or come to your door?"
 * into each courier group's share of fake attempts, with uncertainty, and flags groups while
 * controlling how many flags are wrong. Method fixed in docs/research/PREREGISTRATION.md.
 *
 * Model: a customer says "no" with probability p = l + f (s - l), where f is the group's fake share,
 * s = P(no | fake) and l = P(no | real attempt). s and l are uncertain (Beta priors, l optionally
 * calibrated on attempts proven real). f has a Beta prior shared by all groups, fitted by marginal
 * maximum likelihood (empirical Bayes). Posteriors are computed on a grid.
 */

export interface GroupCount { group: string; n: number; no: number }
export interface AuditOptions {
  tau?: number; q?: number; draws?: number; seed?: number;
  /** Beta priors as [alpha, beta]. */
  s?: [number, number]; l?: [number, number];
  /** Attempts proven real (call log, GPS at the door), and how many of those customers still said no. */
  calibration?: { n: number; no: number };
  /**
   * Shape of the prior shared by all groups. 'beta' (pre-registered) is one population;
   * 'mixture' (exploratory, added after P7) is a clean and a bad population, each a Beta, mixed.
   */
  shape?: 'beta' | 'mixture';
}
export interface GroupResult extends GroupCount { naive: number; mean: number; lo: number; hi: number; pBad: number; flagged: boolean }
export interface AuditResult {
  groups: GroupResult[]; pooled: { naive: number; corrected: number; lo: number; hi: number; answers: number };
  prior: { mean: number; concentration: number; badShare?: number; badMean?: number }; tau: number; q: number; expectedFalseFlags: number;
}

export const DEFAULTS = { tau: 0.1, q: 0.1, draws: 64, seed: 1, s: [17, 3] as [number, number], l: [3, 47] as [number, number] };
const G = 201;
export const GRID = Float64Array.from({ length: G }, (_, i) => (i + 0.5) / G);

// ---- small deterministic RNG and Beta sampler
export function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function normal(r: () => number) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
function gamma(r: () => number, k: number): number {
  if (k < 1) return gamma(r, k + 1) * Math.pow(r() || 1e-12, 1 / k);
  const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x: number, v: number;
    do { x = normal(r); v = 1 + c * x; } while (v <= 0);
    v = v * v * v; const u = r();
    if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}
export function beta(r: () => number, a: number, b: number) { const x = gamma(r, a); return x / (x + gamma(r, b)); }

const logBetaPdf = (f: number, a: number, b: number) => (a - 1) * Math.log(f) + (b - 1) * Math.log(1 - f);
function lse(xs: ArrayLike<number>) { let m = -Infinity; for (let i = 0; i < xs.length; i++) if (xs[i] > m) m = xs[i]; let s = 0; for (let i = 0; i < xs.length; i++) s += Math.exp(xs[i] - m); return m + Math.log(s); }

/** Per-group log-likelihood on the grid, averaged over draws of (s, l). */
function likelihoods(counts: GroupCount[], o: Required<Pick<AuditOptions, 'draws' | 'seed' | 's' | 'l'>> & { calibration?: AuditOptions['calibration'] }) {
  const r = rng(o.seed);
  const la = o.l[0] + (o.calibration?.no ?? 0), lb = o.l[1] + (o.calibration ? o.calibration.n - o.calibration.no : 0);
  const logp: Float64Array[] = [], logq: Float64Array[] = [];
  for (let d = 0; d < o.draws; d++) {
    let s = beta(r, o.s[0], o.s[1]), l = beta(r, la, lb);
    if (s <= l) [s, l] = [Math.max(s, l), Math.min(s, l)]; // a "no" must be likelier after a fake attempt
    const lp = new Float64Array(G), lq = new Float64Array(G);
    for (let i = 0; i < G; i++) { const p = l + GRID[i] * (s - l); lp[i] = Math.log(p); lq[i] = Math.log(1 - p); }
    logp.push(lp); logq.push(lq);
  }
  const tmp = new Float64Array(o.draws), logD = Math.log(o.draws);
  return counts.map(({ n, no }) => {
    const out = new Float64Array(G);
    for (let i = 0; i < G; i++) { for (let d = 0; d < o.draws; d++) tmp[d] = no * logp[d][i] + (n - no) * logq[d][i]; out[i] = lse(tmp) - logD; }
    return out;
  });
}

function logPrior(mean: number, kappa: number) {
  const a = mean * kappa, b = (1 - mean) * kappa, lp = new Float64Array(G);
  for (let i = 0; i < G; i++) lp[i] = logBetaPdf(GRID[i], a, b);
  const z = lse(lp); for (let i = 0; i < G; i++) lp[i] -= z;
  return lp;
}

/** Candidate shared priors searched by marginal maximum likelihood. */
function candidates(shape: 'beta' | 'mixture') {
  const out: { mean: number; kappa: number; lp: Float64Array; badShare?: number; badMean?: number }[] = [];
  if (shape === 'beta') {
    for (const mean of [0.01, 0.02, 0.03, 0.05, 0.075, 0.1, 0.15, 0.2, 0.3, 0.4, 0.5]) for (const kappa of [0.5, 1, 2, 4, 8, 16, 32, 64, 128]) {
      if (mean * kappa >= 0.05) out.push({ mean, kappa, lp: logPrior(mean, kappa) });
    }
    return out;
  }
  const clean = [0.01, 0.02, 0.03, 0.05].flatMap((m) => [10, 30, 100].map((k) => ({ m, k, lp: logPrior(m, k) })));
  const bad = [0.2, 0.3, 0.4, 0.5].flatMap((m) => [5, 15].map((k) => ({ m, k, lp: logPrior(m, k) })));
  for (const c of clean) for (const b of bad) for (const pi of [0.02, 0.05, 0.1, 0.15, 0.2, 0.3]) {
    const lp = new Float64Array(G), a = Math.log(1 - pi), bb = Math.log(pi);
    for (let i = 0; i < G; i++) { const x = a + c.lp[i], y = bb + b.lp[i], mx = Math.max(x, y); lp[i] = mx + Math.log(Math.exp(x - mx) + Math.exp(y - mx)); }
    out.push({ mean: (1 - pi) * c.m + pi * b.m, kappa: c.k, lp, badShare: pi, badMean: b.m });
  }
  return out;
}

export function estimate(counts: GroupCount[], opts: AuditOptions = {}): AuditResult {
  const o = { ...DEFAULTS, ...opts };
  const rows = counts.filter((c) => c.n > 0);
  const L = likelihoods(rows, o);
  // Empirical Bayes: the shared prior that makes the observed answers most likely.
  const tmp = new Float64Array(G);
  let best = { ll: -Infinity, mean: 0.1, kappa: 10, lp: logPrior(0.1, 10), badShare: undefined as number | undefined, badMean: undefined as number | undefined };
  for (const cand of candidates(o.shape ?? 'beta')) {
    let ll = 0;
    for (const lg of L) { for (let i = 0; i < G; i++) tmp[i] = cand.lp[i] + lg[i]; ll += lse(tmp); }
    if (ll > best.ll) best = { ll, mean: cand.mean, kappa: cand.kappa, lp: cand.lp as Float64Array<ArrayBuffer>, badShare: cand.badShare, badMean: cand.badMean };
  }
  const groups: GroupResult[] = rows.map((c, gi) => {
    const lg = L[gi]; for (let i = 0; i < G; i++) tmp[i] = best.lp[i] + lg[i];
    const z = lse(tmp); let mean = 0, pBad = 0, cum = 0, lo = 0, hi = 1, loSet = false, hiSet = false;
    for (let i = 0; i < G; i++) {
      const w = Math.exp(tmp[i] - z); mean += w * GRID[i]; if (GRID[i] > o.tau) pBad += w;
      cum += w; if (!loSet && cum >= 0.05) { lo = GRID[i]; loSet = true; } if (!hiSet && cum >= 0.95) { hi = GRID[i]; hiSet = true; }
    }
    return { ...c, naive: c.no / c.n, mean, lo, hi, pBad: Math.min(1, pBad), flagged: false };
  });
  // Bayesian false-discovery control: the largest set, by P(bad), whose expected share of clean groups is at most q.
  const order = [...groups].sort((a, b) => b.pBad - a.pBad);
  let k = 0, miss = 0;
  for (let j = 0; j < order.length; j++) { miss += 1 - order[j].pBad; if (miss / (j + 1) <= o.q) k = j + 1; }
  let expectedFalseFlags = 0;
  for (let j = 0; j < k; j++) { order[j].flagged = true; expectedFalseFlags += 1 - order[j].pBad; }
  return { groups, tau: o.tau, q: o.q, expectedFalseFlags, prior: { mean: best.mean, concentration: best.kappa, ...(best.badShare !== undefined ? { badShare: best.badShare, badMean: best.badMean } : {}) }, pooled: pooledRate(groups, o) };
}

/**
 * Pooled share of fake attempts over all answers: the Rogan-Gladen correction f = (p - l) / (s - l),
 * with s, l and the sampling noise in p all drawn, so the interval carries every source of doubt.
 */
export function pooledRate(counts: GroupCount[], opts: AuditOptions = {}) {
  const o = { ...DEFAULTS, ...opts }, r = rng(o.seed + 7);
  const answers = counts.reduce((t, g) => t + g.n, 0), no = counts.reduce((t, g) => t + g.no, 0);
  if (!answers) return { naive: 0, corrected: 0, lo: 0, hi: 0, answers };
  const la = o.l[0] + (o.calibration?.no ?? 0), lb = o.l[1] + (o.calibration ? o.calibration.n - o.calibration.no : 0);
  const fs: number[] = [];
  for (let d = 0; d < 2000; d++) {
    let s = beta(r, o.s[0], o.s[1]), l = beta(r, la, lb); if (s <= l) [s, l] = [l, s];
    const p = beta(r, no + 0.5, answers - no + 0.5); // Jeffreys posterior for the "no" share
    fs.push(Math.min(1, Math.max(0, (p - l) / (s - l))));
  }
  fs.sort((a, b) => a - b);
  const sMean = o.s[0] / (o.s[0] + o.s[1]), lMean = la / (la + lb);
  return { naive: no / answers, corrected: Math.min(1, Math.max(0, (no / answers - lMean) / (sMean - lMean))), lo: fs[100], hi: fs[1899], answers };
}
