import { norm } from './nlu.ts';
import type { Conversation, Shipment } from './types.ts';

/**
 * Change ready. "No change" at the door can fail a cash delivery that everybody wanted, and nobody asks beforehand.
 * Here the customer may say which note they will pay with, and the courier's note then says how much change to bring.
 * It rides on the read-back and on the booking, so it costs no extra message.
 */
const N = String.raw`(?<!\d)(\d{3,5})(?!\d)`, RS = String.raw`(?:\s*(?:/-|rs\.?|rupees?|rupaye|rupay|रुपये|रुपए|रुपया|रु|ரூபாய்|ரூபா|ரூ))?`, OF = String.raw`(?:\s*(?:ka|ke|ki|wala|wale|का|के|की|वाला|वाले))?`;
const NOTE = String.raw`(?:notes?(?![a-z])|नोट|நோட்ட?)`, SMALL = String.raw`(?:chh?utt?[ae]|khull?[ae]|chill?ar(?:ai)?|छुट्ट[ाे]|छुट्टा|खुल्ल[ाे]|खुले|சில்லறை|சில்லரை|மீதி)`;
const x = (s: string) => new RegExp(norm(s).replace(/\\d/g, '\\d'), 'u');
const AMOUNT = [x(`${N}${RS}${OF}\\s*${NOTE}`), x(`notes?\\s+of\\s+(?:rs\\.?\\s*)?${N}`), x(`(?:change|balance)\\s+(?:for|of)\\s+(?:a\\s+)?(?:rs\\.?\\s*)?${N}`), x(`${N}${RS}${OF}\\s*${SMALL}`), x(`${SMALL}\\s+(?:for\\s+)?${N}`)];
const NONE = x(`(?:no|not|don'?t|dont|without|haven'?t)\\s+(?:\\w+\\s+){0,2}(?:exact|small|loose)?\\s*(?:change|chutta|khulla)(?=\\s*$|[.,!]|\\s+(?:with me|at home|for|so))|${SMALL}\\s+(?:nahi|nahin|nhi|नहीं|नही|இல்லை|இல்ல)`);
const EXACT = x(`(?:have|keep|ready|give|pay)\\s+(?:the\\s+)?exact\\s+(?:change|amount|cash|money)|exact\\s+(?:change|amount|cash)\\s+(?:is\\s+)?(?:ready|hai|rakhunga|rakhungi)|${SMALL}\\s+(?:hai|ready|है|இருக்கு|இருக்கிறது)`);

const up = (amount: number, note: number) => Math.ceil(amount / note) * note;
/** What the customer will hand over, or null when the message does not say. A single note stands for as many as are needed. */
export function tender(text: string, amount: number): number | null {
  if (!(amount > 0)) return null;
  const t = norm(text).replace(/₹/g, ' ').replace(/(\d),(?=\d{3})/g, '$1').replace(/\s+/g, ' ');
  for (const r of AMOUNT) {
    const n = Number(r.exec(t)?.[1]); if (!n) continue;
    if ([100, 200, 500].includes(n)) return up(amount, n);
    if (n >= amount && n % 10 === 0 && n - amount <= 2000) return n;
  }
  return NONE.test(t) ? up(amount, 500) : EXACT.test(t) ? amount : null;
}
/** The message with the words about notes and coins taken out, so that only the answer to our question is left. */
export const withoutMoney = (text: string) => [...AMOUNT, NONE, EXACT].reduce((t, r) => t.replace(r, ' '), norm(text).replace(/₹/g, ' ')).replace(/\b(?:i|we|only)\b|\b(?:have|got)\s+(?:a\s+)?(?=\s|$)/g, ' ').replace(/\s+/g, ' ').trim() || '-';
/** Only cash orders have change, and only until they are paid online. */
export const cash = (s: Shipment, c?: Conversation) => s.paymentMode === 'COD' && s.codAmount > 0 && !s.applied.prepaid && !c?.pending?.prepaid;
export const changeFor = (s: Shipment, c: Conversation) => (cash(s, c) && c.tender && c.tender > s.codAmount ? { pay: c.tender, back: c.tender - s.codAmount } : null);
/** ₹500 is the note most people have. An amount it already divides needs no question. */
export const mayNeedChange = (s: Shipment, c: Conversation) => cash(s, c) && !c.tender && !c.request && s.codAmount % 500 !== 0;
