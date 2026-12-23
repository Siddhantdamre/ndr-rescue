import { heldout } from './heldout.ts';
import { witness } from './witness.ts';

/** Everything that can be scored without the client's pilot conversations. */
const log = console.log; console.log = () => {};
const h = await heldout(), w = witness();
log(`Held-out conversations: ${h.total - h.failures.length}/${h.total}`);
for (const f of h.failures) log('- ' + f);
log(`Disputes of the courier's report: precision ${w.tp}/${w.tp + w.fp}, recall ${w.tp}/${w.tp + w.fn}; all labels right ${w.right}/${w.total}`);
process.exit(h.failures.length || w.right !== w.total ? 1 : 0);
