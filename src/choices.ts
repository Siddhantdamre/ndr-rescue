import { cash, mayNeedChange } from './change.ts';
import { bookableDates, bookableSlots, SLOT_NAMES } from './dates.ts';
import { NOTES } from './doorstep.ts';
import { dayName, say } from './replies.ts';
import type { Conversation, Lang, Shipment } from './types.ts';

/**
 * One-tap replies for the question that is open right now. A tap sends plain text, read exactly like typed text, so a
 * button can never do something the conversation could not. tests/situations.test.ts taps through all of them.
 */
export interface Choice { label: string; text: string }
const W: Record<'yes' | 'change' | 'online' | 'again' | 'back' | 'keep' | 'later' | 'came' | 'none' | 'unsure' | 'same' | 'person' | 'noLandmark' | 'note', Record<Lang, string>> = {
  yes: { en: 'Yes', hinglish: 'Haan', hi: 'हाँ', ta: 'ஆம்' },
  note: { en: 'Yes, 500 note', hinglish: 'Haan, 500 ka note', hi: 'हाँ, 500 का नोट', ta: 'ஆம், 500 ரூபாய் நோட்டு' },
  change: { en: 'Change', hinglish: 'Badalna hai', hi: 'बदलना है', ta: 'மாற்ற வேண்டும்' },
  keep: { en: 'No, deliver it', hinglish: 'Nahi, deliver karo', hi: 'नहीं, डिलीवर करो', ta: 'இல்லை, கொண்டு வாங்க' },
  online: { en: 'Pay online', hinglish: 'Online pay karunga', hi: 'ऑनलाइन भुगतान', ta: 'ஆன்லைனில் செலுத்துகிறேன்' },
  again: { en: 'Deliver again', hinglish: 'Dobara bhejo', hi: 'दोबारा भेजिए', ta: 'மீண்டும் அனுப்புங்கள்' },
  back: { en: 'Return it', hinglish: 'Return karo', hi: 'वापस ले जाइए', ta: 'திருப்பி அனுப்புங்கள்' },
  later: { en: 'Later', hinglish: 'Baad mein', hi: 'बाद में', ta: 'பிறகு' },
  came: { en: 'Yes', hinglish: 'Haan', hi: 'हाँ', ta: 'ஆம்' }, none: { en: 'No', hinglish: 'Nahi', hi: 'नहीं', ta: 'இல்லை' }, unsure: { en: 'Not sure', hinglish: 'Pata nahi', hi: 'पता नहीं', ta: 'தெரியவில்லை' },
  person: { en: 'Talk to a person', hinglish: 'Kisi se baat karni hai', hi: 'किसी से बात करनी है', ta: 'ஒருவரிடம் பேச வேண்டும்' },
  same: { en: 'Address is correct', hinglish: 'Address sahi hai', hi: 'पता सही है', ta: 'முகவரி சரி' },
  noLandmark: { en: 'No landmark', hinglish: 'Koi landmark nahi', hi: 'कोई लैंडमार्क नहीं', ta: 'இல்லை' },
};

/** After any misunderstanding there is always a way to a person, whatever the customer meant. */
export function choices(c: Conversation, s: Shipment, now: Date, needsAddress: boolean): Choice[] {
  const list = open(c, s, now, needsAddress);
  return c.confused && ['active', 'confirming', 'awaiting_slot'].includes(c.status) ? [...list, { label: W.person[c.lang], text: W.person[c.lang] }] : list;
}
function open(c: Conversation, s: Shipment, now: Date, needsAddress: boolean): Choice[] {
  const l = c.lang, w = (k: keyof typeof W, text = W[k][l]): Choice => ({ label: W[k][l], text });
  if (['opted_out', 'human', 'needs_human', 'syncing'].includes(c.status) || c.messages.at(-1)?.from === 'customer') return [];
  if (c.pending) return c.pending.rto ? [w('yes'), w('keep')] : [w('yes'), ...(c.pending.booking && mayNeedChange(s, c) ? [w('note')] : []), w('change')];
  if (c.visit?.asked && c.visit.answer === null && ['resolved', 'closed'].includes(c.status) && c.messages.at(-1)?.text.includes(say('ask_visit', l))) return [w('came', '1'), w('none', '2'), w('unsure', '3')];
  if (c.check?.answer === null && c.status === 'resolved' && c.messages.at(-1)?.text.includes(say('visit_home', l))) return [w('yes'), w('change'), ...(cash(s, c) ? [w('online')] : [])];
  if (c.check?.answer === 'no_cash' && c.status === 'active' && !c.draft.date && cash(s, c)) return [w('online'), ...bookableDates(now).map((x) => ({ label: dayName(x, now, l), text: dayName(x, now, l) }))];
  if (['resolved', 'closed'].includes(c.status)) return [];
  const d = c.draft;
  if (needsAddress) {
    if (d.line1 && d.pincode && d.landmarkAsked && !d.landmark) return [w('noLandmark')];
    return s.reason === 'ADDRESS_ISSUE' && !d.line1 && !d.landmark && !d.pincode && !d.newAddress ? [w('same')] : [];
  }
  if (d.date) return bookableSlots(now).filter((b) => b.date === d.date).map((b) => ({ label: SLOT_NAMES[l][b.slot], text: SLOT_NAMES[l][b.slot] }));
  const last = c.messages.at(-1)?.text ?? '';
  if (s.reason === 'CUSTOMER_REFUSED' && !d.slot && (c.status === 'waiting' || last.includes(say('ask_redeliver_or_return', l)))) return [w('again'), w('back')];
  const days = (d.slot ? bookableSlots(now).filter((b) => b.slot === d.slot).map((b) => b.date) : bookableDates(now)).map((x) => ({ label: dayName(x, now, l), text: dayName(x, now, l) }));
  // What learn.ts would offer first: a whole answer in one tap, so most people need no second question.
  const h = !d.slot && c.hint && bookableSlots(now).some((b) => b.date === c.hint!.date && b.slot === c.hint!.slot) ? c.hint : null, time = h && `${dayName(h.date, now, l)}, ${SLOT_NAMES[l][h.slot]}`;
  const again = h ? h.notes.map((id) => NOTES.find((n) => n.id === id)?.label[l]).filter(Boolean) : [], first = h ? [{ label: [time, ...again].join(' · '), text: [time, ...again].join('. ') }] : [];
  return [...first, ...(s.reason === 'COD_NOT_READY' && !s.applied.prepaid && d.prepaid !== false ? [w('online')] : []), ...days, ...(c.laterOffered ? [w('later')] : [])];
}
