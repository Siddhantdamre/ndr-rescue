import type { Booking, Lang, Slot } from './types.ts';

const DAY = 86_400_000;
export const SLOTS: Slot[] = ['morning', 'afternoon', 'evening'];
/** Last IST hour at which a slot can still be booked for the same day. */
const CUTOFF: Record<Slot, number> = { morning: 11, afternoon: 15, evening: 20 };

/** India has one fixed offset and no DST, so shifting by 5h30 and reading UTC fields is exact. */
const ist = (now: Date) => new Date(now.getTime() + 19_800_000);
export const istDate = (now: Date, offset = 0) => new Date(ist(now).getTime() + offset * DAY).toISOString().slice(0, 10);
export const weekday = (date: string) => new Date(date + 'T00:00:00Z').getUTCDay();
export const offsetOf = (date: string, now: Date) => Math.round((Date.parse(date) - Date.parse(istDate(now))) / DAY);

export type DateProblem = 'past' | 'sunday' | 'too_far' | 'slot_passed';
export function checkDate(date: string, slot: Slot | undefined, now: Date): DateProblem | null {
  const off = offsetOf(date, now);
  if (off < 0) return 'past';
  if (weekday(date) === 0) return 'sunday';
  if (off > 3) return 'too_far';
  if (off === 0 && !SLOTS.some((s) => ist(now).getUTCHours() < CUTOFF[s] && (!slot || s === slot))) return 'slot_passed';
  return null;
}
export const bookableDates = (now: Date) => [0, 1, 2, 3].map((o) => istDate(now, o)).filter((d) => !checkDate(d, undefined, now));
export const bookableSlots = (now: Date): Booking[] => bookableDates(now).flatMap((date) => SLOTS.filter((slot) => !checkDate(date, slot, now)).map((slot) => ({ date, slot })));
export function earliest(now: Date): Booking {
  return bookableSlots(now)[0]; // never empty: four consecutive days always include a working day
}

const DAYS: Record<Lang, string[]> = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hinglish: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
  ta: ['ஞாயிறு', 'திங்கள்', 'செவ்வாய்', 'புதன்', 'வியாழன்', 'வெள்ளி', 'சனி'],
};
const MONTHS: Record<Lang, string[]> = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hinglish: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  ta: ['ஜனவரி', 'பிப்ரவரி', 'மார்ச்', 'ஏப்ரல்', 'மே', 'ஜூன்', 'ஜூலை', 'ஆகஸ்ட்', 'செப்டம்பர்', 'அக்டோபர்', 'நவம்பர்', 'டிசம்பர்'],
};
export const SLOT_NAMES: Record<Lang, Record<Slot, string>> = {
  en: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' },
  hinglish: { morning: 'subah', afternoon: 'dopahar', evening: 'shaam' },
  hi: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम' },
  ta: { morning: 'காலை', afternoon: 'மதியம்', evening: 'மாலை' },
};
export const showDate = (date: string, lang: Lang) => `${DAYS[lang][weekday(date)]}, ${Number(date.slice(8))} ${MONTHS[lang][Number(date.slice(5, 7)) - 1]}`;
export const showBooking = (b: Booking, lang: Lang) => `${showDate(b.date, lang)}, ${SLOT_NAMES[lang][b.slot]}`;

/** Is it within these Indian hours? "21-9" runs from 9 pm to 9 am. An empty or unreadable range is never. */
export function inHours(range: string, now: Date): boolean {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(range.trim()); if (!m) return false;
  const from = Number(m[1]), to = Number(m[2]), h = new Date(now.getTime() + 5.5 * 3_600_000).getUTCHours();
  return from <= to ? h >= from && h < to : h >= from || h < to;
}
