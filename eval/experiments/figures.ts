import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

/** Draws the paper's figures from docs/results, so that a figure cannot drift from its numbers. */
const load = (n: string) => JSON.parse(readFileSync(new URL(`../../docs/results/${n}.json`, import.meta.url), 'utf8'));
interface Series { name: string; color: string; dots: [number, number][]; line: [number, number][]; dy?: number }
const W = 720, H = 380, M = { l: 56, r: 178, t: 58, b: 52 };
function chart(file: string, title: string, note: string, xs: number[], x: string, yMax: number, step: number, y: (v: number) => string, series: Series[]) {
  const x1 = xs.at(-1)!, px = (v: number) => M.l + 8 + (v / x1) * (W - M.l - M.r - 8), py = (v: number) => H - M.b - (v / yMax) * (H - M.t - M.b);
  const t = (tx: number, ty: number, s: string, a = 'start', c = '#666', size = 13, w = 400) => `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${a}" fill="${c}" font-size="${size}" font-weight="${w}">${s}</text>`;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="system-ui, 'Segoe UI', sans-serif" role="img"><title>${title}</title><rect width="${W}" height="${H}" fill="#fff"/>`, t(16, 24, title, 'start', '#191919', 16, 600), t(16, 43, note)];
  for (let v = 0; v <= yMax + 1e-9; v += step) out.push(`<line x1="${M.l}" x2="${W - M.r}" y1="${py(v).toFixed(1)}" y2="${py(v).toFixed(1)}" stroke="${v ? '#ececec' : '#b5b5b5'}"/>`, t(M.l - 8, py(v) + 4, y(v), 'end'));
  for (const v of xs) out.push(t(px(v), H - M.b + 20, `${Math.round(v * 100)}%`, 'middle'));
  out.push(t((M.l + W - M.r) / 2, H - 10, x, 'middle'));
  for (const s of series) {
    out.push(`<polyline fill="none" stroke="${s.color}" stroke-width="2" points="${s.line.map(([a, b]) => `${px(a).toFixed(1)},${py(b).toFixed(1)}`).join(' ')}"/>`);
    for (const [a, b] of s.dots) out.push(`<circle cx="${px(a).toFixed(1)}" cy="${py(b).toFixed(1)}" r="5" fill="${s.color}" stroke="#fff" stroke-width="2"/>`);
    const [a, b] = s.line.at(-1)!; out.push(t(px(a) + 12, py(b) + 4 + (s.dy ?? 0), s.name, 'start', '#191919'));
  }
  mkdirSync(new URL('../../docs/figures/', import.meta.url), { recursive: true });
  writeFileSync(new URL(`../../docs/figures/${file}.svg`, import.meta.url), out.join('\n') + '\n</svg>\n');
}
const span = (hi: number) => Array.from({ length: 41 }, (_, i) => (hi * i) / 40);
interface W1 { variant: string; q: number; extraPerWrite: number }
const w = load('writes') as { errors: number; maxAttempts: number; rows: W1[] }, E = w.errors, K = w.maxAttempts;
const extra = (q: number) => { const h = (1 - E) * (1 - q); return (1 - E) * ((1 - (1 - h) ** K) / h) - (1 - E ** K); };
const dots = (v: string) => w.rows.filter((r) => r.variant === v).map((r) => [r.q, r.extraPerWrite] as [number, number]);
chart('writes', 'Retrying without an idempotency key books the same visit again', 'Extra bookings per confirmed customer. Dots: measured, 1,000 customers each. Lines: predicted.', [0, 0.1, 0.2, 0.3, 0.4, 0.5], 'Replies lost after the TMS has saved the booking', 1, 0.25, (v) => v.toFixed(2), [
  { name: 'Retry, no key', color: '#f47230', dots: dots('no-key'), line: span(0.5).map((q) => [q, extra(q)]) },
  { name: 'As shipped: 0', color: '#257de0', dots: dots('full'), line: [[0, 0], [0.5, 0]] },
]);
interface R1 { misread: number; attention: number | null; wrong: number; n: number }
const r = load('readback').rows as R1[];
const pts = (a: number | null) => r.filter((x) => x.attention === a).map((x) => [x.misread, (100 * x.wrong) / x.n] as [number, number]);
const line = (a: number) => span(0.3).map((e) => [e, (100 * e * (1 - a)) / (1 - e * a)] as [number, number]);
chart('readback', 'Reading back helps only as much as the customer pays attention', 'Wrong bookings, % of customers. Dots: simulated, 970 customers each. Lines: predicted.', [0, 0.05, 0.1, 0.2, 0.3], 'Messages the agent misreads', 40, 10, (v) => `${v}%`, [
  { name: 'No read-back', color: '#257de0', dots: pts(null), line: line(0) },
  { name: 'Half notice an error', color: '#f47230', dots: pts(0.5), line: line(0.5) },
  { name: '9 in 10 notice', color: '#00b894', dots: pts(0.9), line: line(0.9) },
]);
