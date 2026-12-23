import { readFileSync } from 'node:fs';
import type { Reason } from '../src/types.ts';
import { recordAccount, statement } from '../src/witness.ts';

/** Single messages labelled by hand: does the customer dispute the courier's reason, admit it, both, or neither? */
export function witness() {
  const cases = JSON.parse(readFileSync(new URL('./data/witness.json', import.meta.url), 'utf8')) as [string, Reason, string, string | null][];
  const rows = cases.map(([lang, reason, text, want]) => ({ lang, reason, text, want, got: recordAccount(undefined, statement(text, reason))?.verdict ?? null }));
  const count = (f: (r: (typeof rows)[number]) => boolean) => rows.filter(f).length;
  const tp = count((r) => r.want === 'disputes' && r.got === 'disputes');
  return { rows, total: rows.length, right: count((r) => r.want === r.got), tp, fn: count((r) => r.want === 'disputes') - tp, fp: count((r) => r.got === 'disputes' && r.want !== 'disputes') };
}
if (process.argv[1]?.endsWith('witness.ts')) {
  const r = witness();
  console.log(`Courier-report disputes: precision ${r.tp}/${r.tp + r.fp}, recall ${r.tp}/${r.tp + r.fn}; all four labels right ${r.right}/${r.total}`);
  for (const x of r.rows.filter((y) => y.want !== y.got)) console.log(`- ${x.lang} ${x.reason} "${x.text}" want ${x.want} got ${x.got}`);
  process.exit(r.right === r.total ? 0 : 1);
}
