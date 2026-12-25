import { courierNotes, pinLink } from './doorstep.ts';
import type { DoorWord } from './doorword.ts';
import { COURIER_NOTE } from './situations.ts';
import type { Conversation, Shipment } from './types.ts';

/**
 * All the courier ever sees of us: one line of text on a small screen, read at a gate. What they need first comes first,
 * so a cut-off note loses the least. What the customer said about the last courier is not here: this one may be the same
 * person, and is about to stand at that customer's door. The desk sees it instead.
 */
export function courierNote(c: Conversation, s: Shipment, o: { actor: 'agent' | 'ops'; word: DoorWord | null; back: { pay: number; back: number } | null; cash: boolean }): string {
  const kept = o.cash && c.request && c.request !== 'call_first' ? '; the cash is kept with them' : '';
  return [
    o.word && `Say this first at the door: ${o.word.say.en.toUpperCase()}`,
    o.back && `Bring Rs ${o.back.back} change: customer pays Rs ${s.codAmount} with Rs ${o.back.pay}`,
    c.request && `Request: ${COURIER_NOTE[c.request]}${kept}`,
    c.noCalls && c.request !== 'call_first' && 'Do not phone the customer',
    c.notes?.length && `Customer asks: ${courierNotes(c).join('; ')}`,
    c.pin && `Door pin: ${pinLink(c.pin)} (Plus Code ${c.pin.code})`,
    o.actor === 'ops' ? 'Booked by the NDR desk' : 'Customer confirmed on chat',
  ].filter(Boolean).join('. ');
}
