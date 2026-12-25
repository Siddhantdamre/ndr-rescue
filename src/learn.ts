import { bookableSlots, offsetOf, SLOTS } from './dates.ts';
import { maskPii as mask } from './privacy.ts';
import type { Reading } from './nlu.ts';
import type { Store } from './store.ts';
import type { Booking, Conversation, Shipment, Slot } from './types.ts';

/**
 * The part that gets better with use. It learns from what people choose, not from asking them.
 *
 * 1. Times: a small contextual bandit decides which one-tap time a customer sees first. The context is why the delivery failed;
 *    the reward is a booking. Thompson sampling was tried first and did worse, because every booking shows the right answer anyway.
 * 2. Habits: a customer who comes back is offered the time and the courier wishes they chose before.
 * 3. Phrases: words the reader did not know, and what the customer turned out to mean.
 *
 * What it can never do: write to the TMS, skip the read-back, cancel, opt out, or count as a yes. A wrong lesson costs one tap.
 * Conversations from the test hooks and from scripted customers neither teach it nor use it.
 */
const DAY = 86_400_000, MONTH = 30 * DAY, KEEP_HABIT = 180 * DAY;
/** Every new booking fades the old ones a little, so a habit that changes is relearned. About the last 200 bookings count. */
const FADE = 0.995;
/** So many different real customers must mean the same thing before a phrase is used without a person approving it. */
const AGREE = 3;
/** One offer in 20 is drawn by chance, so the app does not only confirm what it already offers. */
const EXPLORE = 0.05;
export interface Phrase { means: Meaning; from: string[]; hits: number; misses: number; on: boolean; by: 'customers' | 'desk' | null }
export type Meaning = `slot:${Slot}` | 'day:0' | 'day:1' | 'day:2' | 'pay:online';
export const MEANS: Record<Meaning, string> = { 'slot:morning': 'morning', 'slot:afternoon': 'afternoon', 'slot:evening': 'evening', 'day:0': 'today', 'day:1': 'tomorrow', 'day:2': 'day after tomorrow', 'pay:online': 'pay online' };
interface Memory { on: boolean; times: Record<string, number>; shown: number; taken: number; weeks: Record<string, { shown: number; taken: number }>; phrases: Record<string, Phrase>; feedback: { at: string; good: boolean; text: string }[]; deskSince: string | null; deskAsked: string | null }
const EMPTY = (): Memory => ({ on: true, times: {}, shown: 0, taken: 0, weeks: {}, phrases: {}, feedback: [], deskSince: null, deskAsked: null });

const phraseOf = (text: string) => text.normalize('NFC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s']/gu, ' ').replace(/\s+/g, ' ').trim();

export class Learner {
  private store: Store; private now: () => Date; private random: () => number; private memory: Memory | null = null;
  constructor(store: Store, now: () => Date, random: () => number = Math.random) { this.store = store; this.now = now; this.random = random; }
  private get m(): Memory { if (!this.memory) { const d = this.store.get('meta', 'learn'); this.memory = { ...EMPTY(), ...(d?.value ? JSON.parse(d.value) as Memory : {}) }; } return this.memory; }
  private save() { this.store.save('meta', 'learn', { id: 'learn', value: JSON.stringify(this.m) }); }
  private counts(c: Conversation) { return this.m.on && (c.source === 'live' || c.source === 'demo'); }

  // ------------------------------------------------------------ times
  /** How likely one answer is. This failure reason counts fully; all reasons together are a gentle starting point. */
  private share(context: string, arm: string, arms: string[]) {
    const n = (a: string) => (this.m.times[`${context}|${a}`] ?? 0) + 0.1 * (this.m.times[`all|${a}`] ?? 0) + 0.3; return n(arm) / arms.reduce((sum, a) => sum + n(a), 0);
  }
  /** The time to offer first, or null while nothing has been learned. */
  suggest(c: Conversation, s: Shipment): Conversation['hint'] {
    if (!this.counts(c)) return undefined;
    const open = bookableSlots(this.now()), habit = this.habit(c, s), known = Object.keys(this.m.times).some((k) => k.startsWith('all|'));
    if (!habit && !known) return undefined;
    const score = (b: Booking) => this.share(s.reason, b.slot, SLOTS) * this.share(s.reason, 'd' + offsetOf(b.date, this.now()), ['d0', 'd1', 'd2', 'd3']) + (habit?.slot === b.slot ? 1 : 0);
    let best = open.reduce((a, b) => (score(b) > score(a) ? b : a));
    if (!habit && this.random() < EXPLORE) { let r = this.random() * open.reduce((sum, b) => sum + score(b), 0); best = open.find((b) => (r -= score(b)) < 0) ?? best; }
    return { ...best, notes: habit?.notes ?? [], habit: !!habit };
  }
  /** A booking was saved. The chosen time is rewarded, whether or not it was the one offered. */
  booked(c: Conversation, s: Shipment, b: Booking) {
    if (!this.counts(c)) return; const m = this.m, offer = c.hint, off = (x: Booking) => 'd' + offsetOf(x.date, new Date(c.createdAt));
    for (const k of Object.keys(m.times)) m.times[k] *= FADE;
    for (const ctx of [s.reason, 'all']) for (const arm of [b.slot, off(b)]) m.times[`${ctx}|${arm}`] = (m.times[`${ctx}|${arm}`] ?? 0) + 1;
    if (offer) {
      const week = new Date(Math.floor(this.now().getTime() / (7 * DAY)) * 7 * DAY).toISOString().slice(0, 10), w = (m.weeks[week] ??= { shown: 0, taken: 0 }), took = offer.slot === b.slot && offer.date === b.date;
      m.shown++; w.shown++; if (took) { m.taken++; w.taken++; } for (const old of Object.keys(m.weeks).sort().slice(0, -12)) delete m.weeks[old];
      c.hint = undefined;
    }
    // Only for real customers: test and demo parcels all share the sandbox's one phone number.
    if (c.source === 'live') this.store.save('meta', 'habit:' + s.customer.phoneHash, { id: 'habit:' + s.customer.phoneHash, value: JSON.stringify({ slot: b.slot, notes: (c.notes ?? []).slice(0, 2), at: this.now().toISOString() }) });
    this.save();
  }

  // ------------------------------------------------------------ habits
  private habit(c: Conversation, s: Shipment): { slot: Slot; notes: string[] } | null {
    if (c.source !== 'live') return null; const d = this.store.get('meta', 'habit:' + s.customer.phoneHash); if (!d?.value) return null;
    const h = JSON.parse(d.value) as { slot: Slot; notes: string[]; at: string }; return this.now().getTime() - Date.parse(h.at) < KEEP_HABIT ? h : null;
  }
  /** STOP means stop remembering too. */
  forget(s: Shipment) { const id = 'habit:' + s.customer.phoneHash; if (this.store.get('meta', id)) this.store.save('meta', id, { id, value: '' }); }

  // ------------------------------------------------------------ phrases
  /** A message the reader did not know. Kept only if it is short and holds nothing personal. */
  puzzled(c: Conversation, text: string) { const p = phraseOf(text); c.puzzle = this.counts(c) && p.length > 1 && !/\d/.test(p) && p.split(' ').length <= 6 && mask(text) === text ? { phrase: p } : undefined; }
  /** The next message made it clear. It only counts as an explanation if it said exactly one simple thing. */
  explained(c: Conversation, r: Reading) {
    if (!c.puzzle || c.puzzle.means || !r.understood) return;
    const d = r.date ? offsetOf(r.date, this.now()) : -1, all: (Meaning | false)[] = [!!r.slot && `slot:${r.slot}`, d >= 0 && d <= 2 && `day:${d as 0 | 1 | 2}`, r.prepaid && 'pay:online'], found = all.filter(Boolean) as Meaning[];
    if (found.length === 1 && !r.cancel && !r.notOrdered && !r.optOut && !r.address) c.puzzle.means = found[0]; else c.puzzle = undefined;
  }
  meaning(c: Conversation, text: string): string | null { const k = phraseOf(text), p = Object.hasOwn(this.m.phrases, k) ? this.m.phrases[k] : null; if (!this.counts(c) || !p?.on) return null; c.puzzle = { phrase: k, means: p.means, used: true }; return MEANS[p.means]; }
  /** The customer said yes to a plan, or no to it. That is the only teacher. */
  settled(c: Conversation, yes: boolean) {
    const z = c.puzzle; c.puzzle = undefined; if (!z?.means || !this.counts(c)) return; const all = this.m.phrases;
    if (z.used) { const p = Object.hasOwn(all, z.phrase) ? all[z.phrase] : null; if (!p) return; if (yes) p.hits++; else if (++p.misses >= 2 && p.misses * 3 >= p.hits) p.on = false; this.save(); return; }
    if (!yes) return; let p = Object.hasOwn(all, z.phrase) ? all[z.phrase] : null;
    if (p && p.by === 'desk') return;
    if (!p || p.means !== z.means) p = all[z.phrase] = { means: z.means, from: [], hits: 0, misses: 0, on: false, by: null }; // people disagree about it, so start counting again
    // Anyone can open a demo chat, so only real customers can switch a phrase on by themselves. The desk decides about the rest.
    const who = (c.source === 'live' ? '' : 'demo:') + c.id; if (!p.from.includes(who)) p.from.push(who);
    if (p.from.filter((x) => !x.startsWith('demo:')).length >= AGREE && !p.misses) { p.on = true; p.by = 'customers'; }
    const names = Object.keys(all); if (names.length > 300) delete all[names.find((k) => !all[k].on) ?? names[0]];
    this.save();
  }

  // ------------------------------------------------------------ asking, at most once a month
  /** True once in 30 days for one customer. Test and demo parcels share one number, so there it is once per chat, as before. */
  mayAsk(c: Conversation, s: Shipment) {
    if (c.source !== 'live') return true; const id = 'asked:' + s.customer.phoneHash, last = this.store.get('meta', id)?.value, now = this.now();
    if (last && now.getTime() - Date.parse(last) < MONTH) return false; this.store.save('meta', id, { id, value: now.toISOString() }); return true;
  }
  /** The desk is asked how it is going a month after its first day, then at most once a month. */
  deskDue() { const m = this.m, t = this.now(); if (!m.deskSince) { m.deskSince = t.toISOString(); this.save(); } return t.getTime() - Date.parse(m.deskAsked ?? m.deskSince) >= MONTH; }
  deskSays(good: boolean | null, text: string) { this.m.deskAsked = this.now().toISOString(); if (good !== null) this.m.feedback = [...this.m.feedback, { at: this.m.deskAsked, good, text: mask(text).slice(0, 500) }].slice(-50); this.save(); }

  // ------------------------------------------------------------ for the desk: see it, correct it, switch it off
  view() {
    const m = this.m, reasons = [...new Set(Object.keys(m.times).map((k) => k.split('|')[0]))].filter((x) => x !== 'all');
    return { on: m.on, shown: m.shown, taken: m.taken, weeks: Object.entries(m.weeks).sort().map(([week, w]) => ({ week, ...w })), feedback: m.feedback.slice(-10), agree: AGREE,
      times: reasons.map((reason) => { const n = SLOTS.map((x) => m.times[`${reason}|${x}`] ?? 0), all = n.reduce((a, b) => a + b, 0); return { reason, bookings: Math.round(all), share: Object.fromEntries(SLOTS.map((x, i) => [x, all ? n[i] / all : 0])) }; }).sort((a, b) => b.bookings - a.bookings),
      phrases: Object.entries(m.phrases).map(([phrase, p]) => ({ phrase, means: MEANS[p.means], customers: p.from.length, on: p.on, by: p.by, hits: p.hits, misses: p.misses })).sort((a, b) => Number(a.on) - Number(b.on) || b.customers - a.customers).slice(0, 100) };
  }
  change(what: string, phrase = '') {
    const m = this.m, p = Object.hasOwn(m.phrases, phrase) ? m.phrases[phrase] : null;
    if (what === 'on' || what === 'off') m.on = what === 'on'; else if (what === 'forget_times') { m.times = {}; m.weeks = {}; m.shown = m.taken = 0; }
    else if (p && what === 'use') { p.on = true; p.by = 'desk'; p.misses = 0; } else if (p && what === 'ignore') { p.on = false; p.by = 'desk'; } else return false;
    this.save(); return true;
  }
}
