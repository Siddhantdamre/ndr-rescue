import { HOURS } from '../public/handy.js';
import { istDate } from './dates.ts';
import type { Booking, Conversation, Shipment } from './types.ts';

/**
 * The check before the visit: "someone at home? cash ready?", asked once for each booked slot, early enough to still change it.
 * A morning visit is checked at 6 pm the evening before, the others three hours before they start. It never writes to the TMS by itself.
 */
export function checkAt(b: Booking): Date {
  const at = (date: string, hour: number) => new Date(Date.parse(date + 'T00:00:00Z') + (hour - 5.5) * 3_600_000);
  return b.slot === 'morning' ? at(istDate(at(b.date, 12), -1), 18) : at(b.date, HOURS[b.slot][0] - 3);
}
/** The check of the slot that is booked now. One for an earlier slot does not count. */
export const checked = (c: Conversation, s: Shipment) => { const b = s.applied.booking; return b && c.check?.date === b.date && c.check.slot === b.slot ? c.check : null; };
const open = (c: Conversation, s: Shipment) => c.source !== 'eval' && c.status === 'resolved' && !!s.applied.booking && !s.applied.rto && !s.applied.optOut && !c.atDoor && !checked(c, s);
/** May this chat be asked at all, whatever the clock says? */
export const canCheck = open;
/** Is it time? Not when the visit has begun, and not for somebody who wrote since it was due: they were just here. */
export function checkDue(c: Conversation, s: Shipment, now: Date): boolean {
  if (!open(c, s)) return false; const b = s.applied.booking!, due = checkAt(b), start = Date.parse(b.date + 'T00:00:00Z') + (HOURS[b.slot][0] - 5.5) * 3_600_000;
  return now >= due && now.getTime() < start && !(c.lastCustomerAt && c.lastCustomerAt >= due.toISOString());
}
/** When we will ask, while that is still to come. */
export function checkPlanned(c: Conversation, s: Shipment, now: Date): string | null { if (!open(c, s)) return null; const at = checkAt(s.applied.booking!); return at > now ? at.toISOString() : null; }
/** Two answers to "someone at home, cash ready?" that the general reader has no reason to know. */
export const nobodyHome = (text: string) => /\b(?:nobody|no ?one|none of us)\b.*\b(?:home|house|there|here)\b|\b(?:will not|won'?t|not going to) be (?:at )?(?:home|there|in)\b|\bout of (?:town|station)\b/i.test(text);
export const noCashYet = (text: string) => /\b(?:cash|money|change|paise|paisa)\b.*\b(?:not|no|isn'?t|nahi|nahin)\b|\b(?:no|not|don'?t have|only (?:have )?(?:card|upi|online))\b.*\b(?:cash|money)\b|\bonly (?:have )?(?:a )?(?:card|upi)\b/i.test(text);
