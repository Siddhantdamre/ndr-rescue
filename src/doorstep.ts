import { plusCode, fromPlusCode, metresApart } from '../public/pluscode.js';
import { bookableDates, SLOT_NAMES, SLOTS, checkDate, showBooking } from './dates.ts';
import { locate } from './geo.ts';
import { norm, rx } from './nlu.ts';
import { dayName, say, showAddress, vars } from './replies.ts';
import type { Conversation, Lang, Shipment } from './types.ts';
import { COURIER_LINES } from './words/courier.ts';
import { QUESTION_LINES } from './words/questions.ts';

/**
 * Three things a customer can add to any message, all read before the rest of it:
 * a wish for the courier ("don't ring the bell"), a question about this order, and the exact spot of the door.
 * The words that were understood are taken out, so "yes, don't ring the bell" still reads as a yes,
 * and "don't" never reads as a no.
 */
export interface Note { id: string; group: string; courier: string; label: Record<Lang, string>; also: RegExp | null }
export interface Question { id: string; group: string; ask: Record<Lang, string>; answer: Record<Lang, string>; also: RegExp | null }
export interface Group { id: string; name: Record<Lang, string> }
export const LANGS: Lang[] = ['en', 'hinglish', 'hi', 'ta'];
const four = (list: string[]) => Object.fromEntries(LANGS.map((l, i) => [l, list[i]])) as Record<Lang, string>;
const heading = (line: string): Group => { const [id, ...names] = line.slice(1).split('|').map((x) => x.trim()); return { id, name: four(names) }; };

export const NOTE_GROUPS: Group[] = [], NOTES: Note[] = [], QUESTION_GROUPS: Group[] = [], QUESTIONS: Question[] = [];
for (const line of COURIER_LINES.trim().split('\n')) {
  if (line.startsWith('#')) { NOTE_GROUPS.push(heading(line)); continue; }
  const [id, courier, en, hinglish, hi, ta, ...also] = line.split('|');
  NOTES.push({ id, group: NOTE_GROUPS.at(-1)!.id, courier, label: { en, hinglish, hi, ta }, also: also.join('|') ? rx(also.join('|')) : null });
}
const rows = QUESTION_LINES.trim().split('\n');
for (let i = 0; i < rows.length;) {
  if (rows[i].startsWith('#')) { QUESTION_GROUPS.push(heading(rows[i++])); continue; }
  const cut = rows[i].indexOf(' | '), id = rows[i].slice(0, cut), also = rows[i].slice(cut + 3), pairs = rows.slice(i + 1, i + 5).map((x) => { const k = x.indexOf(' = '); return [x.slice(0, k), x.slice(k + 3)]; });
  QUESTIONS.push({ id, group: QUESTION_GROUPS.at(-1)!.id, ask: four(pairs.map((p) => p[0])), answer: four(pairs.map((p) => p[1])), also: rx(also) }); i += 5;
}

const plain = (t: string) => norm(t).replace(/[^\p{L}\p{M}\p{N}₹']+/gu, ' ').trim();
const NOTE_LABELS = NOTES.flatMap((n) => LANGS.map((l) => ({ id: n.id, lang: l, text: plain(n.label[l]) }))).sort((a, b) => b.text.length - a.text.length);
const QUESTION_LABELS = new Map(QUESTIONS.flatMap((q) => LANGS.map((l) => [plain(q.ask[l]), { id: q.id, lang: l }] as const)));
export const MAX_NOTES = 6;

/** Wishes in a message, and what is left of it. `exactOnly` while an address is being typed, where "above the shop" is part of the address. */
export function takeNotes(text: string, exactOnly = false): { ids: string[]; rest: string; lang?: Lang } {
  const ids: string[] = [], whole = NOTE_LABELS.find((n) => n.text === plain(text)); if (whole) return { ids: [whole.id], rest: '', lang: whole.lang };
  let flat = ` ${plain(text)} `, hit = false;
  for (const n of NOTE_LABELS) if (flat.includes(` ${n.text} `)) { flat = flat.replace(` ${n.text} `, ' , '); if (!ids.includes(n.id)) ids.push(n.id); hit = true; }
  if (!exactOnly && !/\?/.test(text)) for (const n of NOTES) { const m = n.also?.exec(flat); if (m && m[0].trim()) { flat = flat.replace(m[0], ' , '); if (!ids.includes(n.id)) ids.push(n.id); hit = true; } }
  return hit ? { ids, rest: flat.replace(/\s*,(?:\s*,)*\s*/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '') } : { ids, rest: text };
}
/** `exact` when it is one of our own questions word for word, which a tap always is. */
export function whichQuestion(text: string): { id: string; exact: boolean; lang?: Lang } | null {
  const exact = QUESTION_LABELS.get(plain(text)); if (exact) return { ...exact, exact: true };
  const t = norm(text).replace(/\s+/g, ' ').trim(), q = QUESTIONS.find((x) => x.also?.test(t)); return q ? { id: q.id, exact: false } : null;
}

export function answerTo(id: string, s: Shipment, c: Conversation, now: Date): string {
  const q = QUESTIONS.find((x) => x.id === id)!, l = c.lang, paid = s.paymentMode !== 'COD', days = bookableDates(now), today = days[0] && dayName(days[0], now, 'en') === 'today', attempted = Date.parse(s.attemptedAt);
  const v: Record<string, string> = {
    ...vars(s), address: showAddress((s.applied.address as Shipment['address']) ?? s.address), phone4: s.customer.phoneLast4, attempts: String(s.attemptNo), moves: '2',
    days: days.map((d) => dayName(d, now, l)).join(', '), lastday: dayName(days.at(-1)!, now, l),
    last: Number.isNaN(attempted) ? s.attemptedAt : new Date(attempted).toLocaleString({ en: 'en-IN', hinglish: 'en-IN', hi: 'hi-IN', ta: 'ta-IN' }[l], { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }),
    why: say(`why_${s.reason}`, l),
    payment: paid ? say('is_paid', l) : s.applied.prepaid ? say('is_online', l, vars(s)) : say('is_cod', l, vars(s)),
    fee: say(paid || s.applied.prepaid ? 'fee_paid' : 'fee_cod', l, vars(s)), back: say(paid ? 'back_paid' : 'back_cod', l, vars(s)),
    booked: s.applied.booking ? say('is_booked', l, { when: showBooking(s.applied.booking, l) }) : say('is_not_booked', l),
    today: today ? say('today_yes', l, { slots: SLOTS.filter((x) => !checkDate(days[0], x, now)).map((x) => SLOT_NAMES[l][x]).join(' / ') }) : say('today_no', l, { day: dayName(days[0], now, l) }),
  };
  return q.answer[l].replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
}

// ---------------------------------------------------------------- the exact spot of the door
export interface Pin { lat: number; lon: number; code: string }
const FAR = { exact: 25_000, city: 60_000 };
/** Coordinates, a Plus Code, or a Google Maps link that carries them. Short links are never opened: we do not follow links that strangers send. */
export function takePin(text: string, s: Shipment): { pin: Pin | null; far: number | null; rest: string; closed: boolean } {
  const home = locate((s.applied.address as Shipment['address']) ?? s.address); let at: { lat: number; lon: number } | null = null, rest = text;
  const link = /https?:\/\/\S+/i.exec(text)?.[0] ?? '', google = /^https?:\/\/(?:(?:www\.|maps\.)?google\.(?:com|co\.in)\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i.test(link);
  let from = link; try { from = decodeURIComponent(link); } catch { /* a broken link is read as it is */ }
  const inLink = google && (/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/.exec(from) ?? /(?:[?&](?:q|query|ll|destination)=(?:loc:)?|@)(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/.exec(from));
  const typed = !link && /(?<![\d.])(-?\d{1,2}\.\d{4,}),?\s*(-?\d{2,3}\.\d{4,})(?!\d)/.exec(text), code = !link && /(?<![\p{L}\p{N}])((?:[2-9CFGHJMPQRVWX]{4}){1,2}\+[2-9CFGHJMPQRVWX]{2,3})(?![\p{L}\p{N}])/u.exec(text.toUpperCase());
  if (inLink) { at = { lat: Number(inLink[1]), lon: Number(inLink[2]) }; rest = text.replace(link, ' '); }
  else if (typed) { at = { lat: Number(typed[1]), lon: Number(typed[2]) }; rest = text.replace(typed[0], ' '); }
  else if (code) { at = fromPlusCode(code[1], home ?? undefined); if (at) rest = text.slice(0, code.index) + ' ' + text.slice(code.index + code[0].length); }
  if (!at || Math.abs(at.lat) > 85 || Math.abs(at.lon) > 180) return { pin: null, far: null, rest: text, closed: google };
  rest = rest.replace(/\b(?:my |the |mera |here is )*(?:door|darwaza|house|home|ghar|location|pin|plus code)?(?: (?:is|hai))?(?: (?:at|here|yahan|par))?\s*[:.]?\s*$/i, '').trim();
  const away = home ? metresApart(at, home) : 0;
  return home && away > (home.exact ? FAR.exact : FAR.city) ? { pin: null, far: Math.round(away / 1000), rest, closed: false } : { pin: { ...at, code: plusCode(at.lat, at.lon) }, far: null, rest, closed: false };
}
/** False when a new address has moved the parcel away from the pin. */
export function pinFits(p: Pin, a: Shipment['address']) { const home = locate(a); return !home || metresApart(p, home) <= (home.exact ? FAR.exact : FAR.city); }
export const pinLink = (p: Pin) => `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;

/** What the courier reads, in English, for the TMS note and the desk. */
export const courierNotes = (c: Conversation) => (c.notes ?? []).map((id) => NOTES.find((n) => n.id === id)?.courier).filter(Boolean) as string[];
/** The same wishes as lines of the read-back, in the customer's language. */
/** What people need most, shown before the full lists. */
export const TOP_NOTES = ['call_no_answer', 'gate_main', 'ask_guard', 'no_bell', 'baby', 'elderly', 'cash_family', 'owner_name'], TOP_QUESTIONS = ['booked', 'why_failed', 'change_later', 'someone_else', 'upi_door', 'redelivery_fee', 'door_word_what', 'otp_rule'];
export const noteLines = (c: Conversation) => [...(c.pin ? [say('pin_line', c.lang, { code: c.pin.code })] : []), ...(c.notes ?? []).map((id) => `📝 ${NOTES.find((n) => n.id === id)?.label[c.lang] ?? id}`)].join('\n');
