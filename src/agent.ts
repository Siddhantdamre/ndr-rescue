import { randomBytes } from 'node:crypto';
import { choices } from './choices.ts';
import { arrival, newNumber, type Arrival } from './arrival.ts';
import { courierNote } from './couriernote.ts';
import { cash, changeFor, mayNeedChange, tender, withoutMoney } from './change.ts';
import { canCheck, checkDue, checked, noCashYet, nobodyHome } from './check.ts';
import { brandConfig } from './config.ts';
import { bookableSlots, checkDate, earliest, istDate, offsetOf, showBooking, weekday } from './dates.ts';
import { answerTo, courierNotes, MAX_NOTES, noteLines, pinFits, pinLink, takeNotes, takePin, whichQuestion } from './doorstep.ts';
import { aboutWord, doorWord, showWord, spokenWord } from './doorword.ts';
import { assist, type LlmClient } from './llm.ts';
import { cityFor, read, type Reading, mergeLine } from './nlu.ts';
import { needsPerson } from './phone.ts';
import { addEvent, type Outbox, type WriteResult } from './outbox.ts';
import { askWhen, dateProblem, opening, readBack, say, showAddress, vars, type Key } from './replies.ts';
import { HOURS, slotStart } from '../public/handy.js';
import { anything, COURIER_NOTE, situation, type Situation } from './situations.ts';
import type { Store } from './store.ts';
import type { TmsClient } from './tms.ts';
import { Learner } from './learn.ts';
import { recordAccount, saysNobodyCame, statement, visitAnswer } from './witness.ts';
import type { Address, Booking, Conversation, Lang, Message, Outcome, Pending, Shipment, Via } from './types.ts';

const id = (n = 9) => randomBytes(n).toString('base64url');
/** A question the rules cannot place deserves "I cannot answer that", not "I did not understand". */
const QUESTION = /\?\s*$|^\W*(?:can|could|will|would|do|does|did|is|are|what|when|why|how|which|who|kya|kyu\w*|kaise|kab|kaun\w*|क्या|क्यों|कैसे|कब|कौन|என்ன|எப்படி|ஏன்|எப்போ\S*)(?![\p{L}\p{M}])/iu;
/** On the desk's list because the customer went quiet, not because a person was promised: when they write, the agent carries on. */
const SILENT = ['Saved, but no delivery slot chosen', 'No reply after one reminder'];
/** A returned cash order: nothing was paid, so "when is my refund" has a plain answer. */
const owedNothing = (s: Shipment) => !!s.applied.rto && s.codAmount > 0 && !s.applied.prepaid;
const MAX_CONFUSED = 3, MAX_RESCHEDULES = 2, MAX_PIN_REJECTS = 3;

export interface AgentDeps { store: Store; outbox: Outbox; client: (tenant: string) => TmsClient | null; llm: LlmClient | null; now?: () => Date }

/** "A day later", said about the day we just offered. */
const ADAY_LATER = /\b(?:a|one|1) day (?:later|after(?! tom))\b|\b(?:the )?next day\b|\bek din (?:baad|aage)\b|एक दिन (?:बाद|आगे)|அடுத்த நாள்|ஒரு நாள் (?:கழித்து|தள்ளி)/i;

/**
 * Flow for each customer message: read it (rules, then the model if the rules are lost), decide, read the outcome back,
 * and write to the TMS only after a yes. Messages for one conversation run one at a time.
 */
export class Agent {
  private d: AgentDeps;
  private locks = new Map<string, Promise<unknown>>();
  readonly learn: Learner;
  constructor(deps: AgentDeps) { this.d = deps; this.learn = new Learner(deps.store, () => this.now()); }
  now() { return this.d.now?.() ?? new Date(); }

  /** Serialises work per conversation, so two quick "yes" messages cannot both commit. */
  exclusive<R>(conversationId: string, job: () => Promise<R>): Promise<R> {
    const run = (this.locks.get(conversationId) ?? Promise.resolve()).then(job, job);
    const tail = run.catch(() => {});
    this.locks.set(conversationId, tail);
    void tail.then(() => { if (this.locks.get(conversationId) === tail) this.locks.delete(conversationId); });
    return run;
  }

  shipmentOf(c: Conversation): Shipment { return this.d.store.get('shipment', c.shipmentKey)!; }
  private save(c: Conversation) {
    if (c.status === 'resolved' && c.check?.answer && c.check.answer !== 'ready') delete c.check; // "cash not ready" is old news once they pay online or the visit stands again
    this.d.store.save('conversation', c.id, c);
  }

  start(s: Shipment, source: Conversation['source']): Conversation {
    const brand = brandConfig(s.brand);
    const lang: Lang = s.customer.lang && brand.languages.includes(s.customer.lang) ? s.customer.lang : 'en';
    const at = this.now().toISOString();
    const c: Conversation = {
      id: 'c_' + id(), token: id(18), source, shipmentKey: s.key, brand: s.brand, reason: s.reason, lang, status: 'waiting', outcome: null,
      draft: {}, pending: null, confused: 0, reschedules: 0, pinRejects: 0, messages: [], reminderSent: false, voice: 'none', createdAt: at, lastAgentAt: at,
      lastCustomerAt: null, resolvedAt: null, handoffReason: null, takenBy: null, cost: { outbound: 0, llmCalls: 0, llmUsd: 0 },
    };
    s.conversationId = c.id;
    if (s.applied.optOut) { c.status = 'opted_out'; c.outcome = 'opt_out'; addEvent(this.d.store, s, 'CONTACT_BLOCKED', 'Customer has opted out', 'system'); }
    else {
      c.hint = this.learn.suggest(c, s);
      this.post(c, 'agent', opening(s, lang, brand.tone, !!s.customer.lang, this.now()));
      // Nothing is being asked of them, so silence is fine: no reminder, and no place in the desk's queue.
      if (s.applied.rto) c.status = 'closed'; else if (s.applied.booking && s.applied.booking.date >= istDate(this.now())) c.status = 'resolved';
      addEvent(this.d.store, s, 'CONVERSATION_STARTED', `${s.reason} (${lang})`, 'agent');
    }
    this.save(c);
    return c;
  }

  private post(c: Conversation, from: Message['from'], text: string, via?: Via): Message {
    const m: Message = { id: 'm_' + id(6), at: this.now().toISOString(), from, text, ...(via ? { via } : {}) };
    c.messages.push(m);
    if (from === 'customer') c.lastCustomerAt = m.at;
    else { c.lastAgentAt = m.at; if (via !== 'voice' && via !== 'call') c.cost.outbound++; }
    return m;
  }

  receive(conversationId: string, text: string, via?: Via): Promise<Message[]> {
    return this.exclusive(conversationId, async () => {
      const c = this.d.store.get('conversation', conversationId)!;
      const s = this.shipmentOf(c);
      this.post(c, 'customer', text.slice(0, 2000), via);
      addEvent(this.d.store, s, 'CUSTOMER_REPLIED', via ? { voice: 'By voice', sms: 'By SMS', call: 'By phone keys' }[via] : 'By chat', 'customer');
      const before = c.confused, told = () => JSON.stringify([c.draft, c.notes, c.pin, c.tender]), was = told(); const byPhone = via === 'sms' || via === 'call', narrow = () => byPhone && needsPerson(c.pending) && c.status !== 'human';
      const doubt = () => { c.pending = null; return this.handoff(c, s, 'Asked by phone for a return or a new address. Call back to be sure it is the customer'); };
      let replies = c.status === 'opted_out' ? [] : narrow() && !read(text, { now: this.now(), lang: c.lang, addressMode: false }).optOut ? doubt() : await this.decide(c, s, text); if (narrow()) replies = doubt();
      // An old visit that is over does not settle a chat in which something new is being arranged.
      if (c.status === 'resolved' && Object.keys(c.draft).length && s.applied.booking && checkDate(s.applied.booking.date, s.applied.booking.slot, this.now())) c.status = 'active';
      // The same question a third time in a row, with nothing new said, helps nobody. A person takes over instead.
      const asked = c.messages.filter((m) => m.from !== 'customer').slice(-2);
      if (replies.length && was === told() && ['active', 'awaiting_slot'].includes(c.status) && asked.length === 2 && asked.every((m) => m.from === 'agent' && m.text === replies.join('\n\n'))) replies = this.handoff(c, s, 'Going round in circles: the same question was asked twice');
      if (c.confused > before) this.learn.puzzled(c, text);
      const sent = replies.length ? [this.post(c, 'agent', replies.join('\n\n'), via)] : [];
      this.save(c);
      await this.d.store.flush();
      return sent;
    });
  }

  // ------------------------------------------------------------ deciding
  private async decide(c: Conversation, s: Shipment, text: string): Promise<string[]> {
    const now = this.now();
    const expecting = this.expecting(c);
    let r = read(text, { now, lang: c.lang, addressMode: this.wantsAddress(c, s), expecting });
    if (c.status === 'human') { // the desk is talking; only a legal STOP is still acted on
      return r.optOut ? this.optOut(c, s) : [];
    }
    const onTable = c.pending?.booking ?? s.applied.booking;
    if (!r.date && onTable && ADAY_LATER.test(text)) { const o = offsetOf(onTable.date, now) + 1, next = [o, o + 1].map((n) => istDate(now, n)).find((d) => weekday(d) !== 0)!; r.date = next; r.slot ??= onTable.slot; r.affirm = r.agrees = false; r.understood = true; }
    if (r.optOut) { if (brandConfig(s.brand).languages.includes(r.lang)) c.lang = r.lang; return this.optOut(c, s); }
    // Wishes for the courier, a pin and our own questions are taken out first; everything below reads only what is left.
    const spot = takePin(text, s), wish = takeNotes(spot.rest, this.wantsAddress(c, s) || !!r.address?.pincode), q = wish.ids.length || spot.pin ? null : whichQuestion(text), took = !!(wish.ids.length || spot.pin || spot.far || q?.exact);
    if (took) { const lang = q?.lang ?? wish.lang ?? r.lang; // our own words say which language they are in
      text = q?.exact ? '' : wish.rest; r = read(text, { now, lang, addressMode: !!text && this.wantsAddress(c, s), expecting: text ? expecting : undefined }); r.lang = lang; r.understood = true; r.offTopic = false; }
    // Mid-confirmation "that's wrong" is about our summary, so the visit is only discussed while nothing is pending.
    const said = c.pending ? { claims: [], admits: false } : statement(text, s.reason);
    if (said.claims.length) r.understood = true;
    const x = situation(text);
    if (x.noCalls) said.claims = said.claims.filter((k) => k !== 'no_call'); // "no calls please" is a wish, not a report
    // "Not now" is only a delay when they name no day; a day, or a denial that they asked for a delay, says more.
    if (r.date || r.slot || said.claims.length) x.later = false;
    // "Did not like it, take it back" is a decision. "If I do not like it, can I return it?" is a question.
    if (x.ask === 'return_later' && r.cancel && !/\?|\b(?:if|agar|to|after|baad|later|kya|can|ho sak\w*)\b|अगर|बाद|क्या|तो /i.test(text)) x.ask = null;
    if (x.ask === 'map' && r.address?.line1 && !/https?:/.test(text)) x.ask = null;
    if (anything(x)) {
      r.understood = true;
      if (x.ask === 'trust') r.abuse = false;
      if (x.ask === 'return_later' || x.later || (x.noCalls && !/cancel|return|रद्द|वापस|ரத்து|திருப்பி/i.test(text))) r.cancel = false;
      if (x.ask) r.question = r.discount ? r.question : null;
      if (x.ask === 'map' && /https?:/.test(text)) r.address = null;
      if (x.request || x.noCalls) r.human = false;
      if (x.oops) { r.cancel = r.notOrdered = false; r.keep = r.wants = true; }
      if (x.serious === 'courier') { r.abuse = false; r.discount = false; }
    }
    // Why they send it back is part of the return, never a "no" to it.
    if (x.why && c.pending?.rto && !/^\W*(?:no|nahi|nahin|नहीं|இல்லை)(?=\W|$)/u.test(text.toLowerCase())) { r.understood = true; r.negate = false; }
    else if (x.why === 'mistake' && !c.pending && !s.applied.rto && !s.applied.booking && !r.understood) { r.understood = r.cancel = true; }
    if (x.why && r.discount && /\b(?:found|got|bought|getting)\b/i.test(text) && !/\?/.test(text)) r.discount = false; // "found it cheaper" is a reason, not a request
    // Some of our own questions share words with an instruction. "Is it prepaid?" must not switch the payment.
    if (q?.id === 'paid_how' && x.serious === 'paid') { x.serious = null; r.already = false; }
    const plainly = !!q && ['paid_how', 'otp_rule', 'desk_reply', 'partial'].includes(q.id) && !x.serious; if (plainly) { r.prepaid = false; r.question = null; x.ask = null; }
    const asked = q && (q.exact || plainly || !(x.ask || x.serious || x.request || r.question || r.date || r.slot || r.address || r.prepaid || r.cancel || r.notOrdered || r.human || r.discount || said.claims.length)) ? q.id : null;
    if (asked) { r.understood = true; r.offTopic = false; r.negate = r.affirm = r.agrees = false; }
    if (spot.pin && x.ask === 'map') x.ask = null;
    const pays = cash(s, c) && !r.discount ? tender(text, s.codAmount) : null;
    // Read the rest without the money words: the "change" in "yes, I have exact change" is coins, not a change of plan.
    if (pays) { const rest = read(withoutMoney(text), { now, lang: c.lang, addressMode: false }); r.affirm = rest.affirm; r.agrees = rest.agrees; r.negate = rest.negate; r.doubt = rest.doubt; r.understood = true; r.noCash = false; if (r.question === 'amount') r.question = null; if (r.address && !r.address.pincode) r.address = null; }
    // Words that customers or the desk have explained before. They are read as the plain word and confirmed like it.
    const learned = r.understood ? null : this.learn.meaning(c, text);
    if (learned) { r = read(learned, { now, lang: c.lang, addressMode: false }); r.lang = c.lang; } else this.learn.explained(c, r);
    if (!r.understood && this.d.llm) r = await assist(this.d.llm, text, r, c, s, now, x);
    if (brandConfig(s.brand).languages.includes(r.lang)) c.lang = r.lang;
    const l = c.lang, v = vars(s);

    if (r.optOut) return this.optOut(c, s);
    const missed = !!s.applied.booking && !!checkDate(s.applied.booking.date, s.applied.booking.slot, now); // the booked slot is over, so "nobody came" needs a new one
    const door = s.applied.booking && !c.pending && !r.date && !r.address && doorWord(s) ? spokenWord(text, doorWord(s)!) ?? aboutWord(text) : null;
    if (door === 'lost') return [this.doorLine(c, s)];
    if (door === 'right') { addEvent(this.d.store, s, 'DOOR_WORD_HEARD', 'Customer heard the right door word', 'customer'); return [say('door_right', l)]; }
    if (door === 'failed') {
      c.atDoor = true; addEvent(this.d.store, s, 'DOOR_WORD_FAILED', 'Customer says the visitor did not know the door word', 'customer');
      return [say('door_failed', l), ...this.handoff(c, s, 'At the door now: the visitor did not know the door word')];
    }
    // Two taps on YES, or a message sent twice, is one answer. The second must not count as "yes, the courier came".
    const prior = c.messages.at(-3), mine = c.messages.at(-1);
    if (c.visit?.asked && c.visit.answer === null && prior?.from === 'customer' && mine && prior.text.trim().toLowerCase() === text.trim().toLowerCase() && Date.parse(mine.at) - Date.parse(prior.at) < 4000 && s.applied.booking) return [say('already_done', l, { what: this.summary(s, l) }), say('ask_visit', l)];
    if (newNumber(text) && !c.pending && !r.date) return this.handoff(c, s, 'Gave another phone number. The TMS cannot take it, so tell the hub');
    const seen = s.applied.booking && !c.pending && !r.date ? arrival(text) : null, atGate = seen && this.arrived(c, s, seen, now);
    if (atGate) return atGate;
    const ready = this.readiness(c, s, text, r, now); if (ready) return ready;
    if (c.visit?.asked && c.visit.answer === null && !c.pending && ['resolved', 'closed'].includes(c.status)) {
      const answer = visitAnswer(text, c.messages.at(-2)?.from === 'agent' && (['en', 'hinglish', 'hi', 'ta'] as Lang[]).some((x) => c.messages.at(-2)!.text.includes(say('ask_visit', x))));
      if (answer) {
        c.visit.answer = answer;
        addEvent(this.d.store, s, 'VISIT_ANSWERED', { yes: 'Customer says the courier called or came', no: 'Customer says nobody called or came', unsure: 'Customer is not sure' }[answer], 'customer');
        if (answer === 'no' && missed) { c.status = 'active'; return [say('noted_dispute', l), say('sorry_trouble', l) + ' ' + askWhen(now, l)]; }
        return [say(answer === 'no' ? 'noted_dispute' : 'visit_thanks', l)];
      }
    }
    if (x.serious === 'door') {
      const due = s.applied.booking?.date === istDate(now);
      c.pending = null; c.atDoor = true; addEvent(this.d.store, s, 'STRANGER_AT_DOOR', 'Customer says someone at the door wants a code, or asks if the visitor is ours', 'customer');
      return [say('door_failed', l) + (due ? '' : ' ' + say('door_unbooked', l)), ...(due ? [this.doorLine(c, s)].filter(Boolean) : []), ...this.handoff(c, s, 'At the door now: someone the customer is not sure about')];
    }
    // Once a person has been promised, only a real decision brings the agent back. Anything else is answered briefly and stays on the desk's list.
    if (c.status === 'needs_human' && c.handoffReason && !SILENT.includes(c.handoffReason)) {
      const decides = r.date || r.slot || r.address || (r.prepaid && !r.discount) || r.cancel || r.notOrdered || r.wrongPerson || r.already || (x.serious && x.serious !== 'loss') || x.foreign || x.anytime || x.oops || x.moved || r.addressOk;
      if (!decides && !(c.pending && (r.agrees || r.negate))) return this.held(c, s, r, x, asked, now);
    }
    if (c.status === 'waiting' || c.status === 'needs_human' || (c.status === 'closed' && !s.applied.rto)) c.status = c.pending ? 'confirming' : 'active';
    // Someone who also says what they want (a day, or "send it back") gets that done; the complaint is kept for the desk.
    const decided = !!(r.date || r.cancel || r.notOrdered);
    if (x.serious === 'courier' && decided) { c.complaint = true; addEvent(this.d.store, s, 'COMPLAINT', 'About the courier', 'customer'); }
    if (x.serious && !decided) {
      c.account = recordAccount(c.account, said);
      if (x.serious === 'courier') c.complaint = true;
      const lead = { loss: say('sorry_loss', l), courier: say('sorry_courier', l), parcel: say('sorry_parcel', l) + (x.ask === 'replace' ? ' ' + say('answer_replace', l, v) : ''), paid: '' }[x.serious];
      const handed = this.handoff(c, s, { loss: 'A death in the family. Please be gentle', courier: 'Complaint about the courier', parcel: 'Problem with the parcel', paid: 'Customer says it is already paid or delivered' }[x.serious]);
      return x.serious === 'loss' ? [lead] : [lead, ...handed].filter(Boolean);
    }
    if (x.foreign) return [say('other_language', l), ...this.handoff(c, s, `Writes in ${x.foreign}`)];
    if (r.human || r.wrongPerson || r.already) return this.handoff(c, s, r.human ? 'Customer asked for a person' : r.wrongPerson ? 'Wrong number' : 'Customer says it is already paid or delivered');

    const gives = !!(r.date || r.slot || r.address || (r.prepaid && !r.discount) || r.cancel || r.notOrdered);
    if (r.abuse && !gives) {
      c.pending = null; c.draft = {}; c.status = 'closed'; c.outcome ??= 'close_politely';
      addEvent(this.d.store, s, 'CLOSED_POLITELY', 'Customer was upset; no write to TMS', 'agent');
      return [say('close_polite', l)];
    }
    const notes: string[] = [];
    const before = c.account?.verdict;
    c.account = recordAccount(c.account, said);
    if (said.claims.length) {
      r.wants = !r.cancel && !r.notOrdered; // a disputed failure is a parcel still wanted, unless they say otherwise
      if (before === undefined || before === 'agrees') notes.push(say('noted_dispute', l));
      addEvent(this.d.store, s, 'COURIER_REPORT_DISPUTED', `${s.reason}: customer says ${said.claims.join(', ').replaceAll('_', ' ')}`, 'customer');
    }
    if (r.discount) { notes.push(owedNothing(s) ? say('owed_cod', l, v) : say('no_promise', l)); addEvent(this.d.store, s, 'PROMISE_DECLINED', 'Asked for a discount, refund or free delivery', 'agent'); }

    if (x.serious === 'courier') notes.push(say('sorry_courier', l));
    if (x.noCalls) { c.noCalls = true; if (c.voice === 'ringing') c.voice = 'none'; notes.push(say('no_calls', l)); }
    if (x.ask === 'trust' && s.applied.booking && doorWord(s)) notes.push(this.doorLine(c, s));
    if (x.ask) notes.push(x.ask === 'map' ? say('ask_typed', l) : say(`answer_${x.ask}`, l, v));
    else if (x.ill) { notes.push(say('sorry_ill', l)); if (!r.date && !r.slot && !c.pending && !gives && !c.laterOffered) { c.laterOffered = true; return [...notes, askWhen(now, l) + ' ' + say('or_later', l)]; } }
    else if (x.excuse && !said.claims.length && !c.pending) notes.push(say('no_worries', l));
    else if (x.upset && !said.claims.length && !notes.length) notes.push(say('sorry_trouble', l));
    if (x.ask === 'replace' && !decided && !s.applied.rto) return [...notes, ...this.handoff(c, s, 'Wants a replacement')];
    const paysNew = !!pays && pays !== c.tender && !(pays === s.codAmount && !c.tender); if (pays) c.tender = pays;
    const fresh = wish.ids.filter((k) => !c.notes?.includes(k)), pinNew = !!spot.pin && spot.pin.code !== c.pin?.code;
    if (fresh.length) { const all = [...(c.notes ?? []), ...fresh]; c.notes = all.slice(0, MAX_NOTES); if (all.length > MAX_NOTES) notes.push(say('notes_full', l, { n: String(MAX_NOTES) })); }
    if (fresh.includes('hearing')) { c.noCalls = true; if (c.voice === 'ringing') c.voice = 'none'; }
    if (spot.pin) c.pin = spot.pin;
    if (spot.far) notes.push(say('pin_far', l, { km: String(spot.far) }));
    if (asked) notes.push(answerTo(asked, s, c, now));
    const asks = (!!x.request && x.request !== c.request) || paysNew || fresh.length > 0 || pinNew;
    if (x.request) c.request = x.request;
    if (x.moved && !r.address?.line1 && !s.applied.address) c.draft.newAddress = true;

    if (s.applied.rto && !c.pending) {
      if (owedNothing(s) && !r.date && /refund|money|pais[ae]|रिफ|पैस|பண|ரீஃப/iu.test(text)) { c.status = 'closed'; return [say('owed_cod', l, v)]; }
      if (gives || r.wants) return this.handoff(c, s, 'Customer changed their mind after the return was confirmed');
      c.status = 'closed';
      const lead = this.answer(r, s, l); if (lead && r.question !== 'where') notes.push(lead);
      return notes.length ? notes : [say(r.thanks ? 'welcome' : r.affirm ? 'all_done' : r.understood ? 'done_rto' : 'answer_unknown', l, v)];
    }

    // --- a yes or no to the summary we read back
    if (c.pending) {
      const p = c.pending;
      const changes = !!(r.address || (r.date && r.date !== p.booking?.date) || (r.slot && r.slot !== p.booking?.slot) || (r.prepaid && !p.prepaid) || r.noOnline || (asks && p.booking && (x.request || !r.agrees || r.negate)) || (x.moved && !p.address));
      if (p.address?.landmark && r.noLandmark && !changes) { p.address.landmark = undefined; return [...notes, readBack(p, s, l, c.request, this.money(c, s), noteLines(c))]; }
      if (p.rto) {
        if (r.date || r.slot || r.prepaid || r.keep) { c.pending = null; }
        else if (x.why && !r.agrees) { notes.push(say('reason_noted', l)); addEvent(this.d.store, s, 'RETURN_REASON', x.why === 'mistake' ? 'Ordered by mistake' : 'Bought elsewhere, too late or too costly', 'customer'); return [...notes, readBack(p, s, l)]; }
        else if (((r.cancel || r.notOrdered) && !r.doubt) || (r.agrees && !r.negate)) return [...notes, ...(await this.commit(c, s, p, 'agent'))];
        else if (r.negate || r.wants) { c.pending = null; c.status = 'active'; return [...notes, askWhen(now, l)]; }
      } else if (r.cancel || r.notOrdered) { c.pending = null; c.draft = {}; }
      else if (!changes && r.agrees && !r.negate) return [...notes, ...(await this.commit(c, s, p, 'agent'))];
      else if (!changes && r.negate) {
        this.learn.settled(c, false);
        c.pending = null; c.status = 'active';
        // Forget what was rejected, keep nothing half-true. The customer states the change next.
        c.draft = p.address ? { line1: p.address.line1, landmark: p.address.landmark, pincode: p.address.pincode, landmarkAsked: true } : { prepaid: p.prepaid };
        return [...notes, say('what_change', l) + (p.booking && !p.address ? ' ' + askWhen(now, l) : '')];
      } else if (changes) {
        // Start from the summary and overwrite only what changed.
        c.draft = { ...(p.address ? { line1: p.address.line1, landmark: p.address.landmark, pincode: p.address.pincode } : {}), landmarkAsked: true, prepaid: p.prepaid, ...(p.booking ?? {}), newAddress: c.draft.newAddress };
        c.pending = null;
      } else if (x.later) c.pending = null;
      else {
        const lead = this.answer(r, s, l) ?? (notes.length || asks || (r.thanks && !r.negate) ? null : r.offTopic ? say('redirect', l, v) : say('not_understood', l));
        if (!r.question && !r.offTopic && !r.thanks && !notes.length && !asks && ++c.confused >= MAX_CONFUSED) return this.handoff(c, s, 'Could not understand the customer');
        return [...notes, ...(lead ? [lead] : []), readBack(p, s, l, c.request, this.money(c, s), noteLines(c))];
      }
      if (!c.pending) c.status = 'active';
    }

    // --- new decisions
    const allowed = brandConfig(s.brand).allowedActions;
    if ((r.cancel || r.notOrdered) && !(r.date && r.slot && !r.notOrdered)) {
      if (!allowed.includes('rto')) return this.handoff(c, s, 'Customer wants a return; brand handles returns itself');
      return this.propose(c, s, { rto: { reason: r.notOrdered ? 'not_ordered' : 'customer_refused' } }, notes);
    }
    if (r.address && !allowed.includes('address_update')) return this.handoff(c, s, 'Address change needs the brand');
    if (r.prepaid && !allowed.includes('prepaid')) return this.handoff(c, s, 'Online payment needs the brand');
    if (x.later && !r.cancel && !r.notOrdered && !r.prepaid && !r.address) {
      if (c.laterOffered || s.applied.booking) return [...notes, ...this.handoff(c, s, `Wants a later day${c.wanted ? `: ${c.wanted}` : ''}`)];
      c.laterOffered = true;
      return [...notes, askWhen(now, l) + ' ' + say('or_later', l)];
    }
    // The slot is already in the TMS, so a request that comes afterwards can only reach the courier through the desk.
    const saving = c.status === 'syncing' && this.d.store.all('outbox').some((o) => o.shipmentKey === s.key && o.state === 'pending' && ['reattempt', 'rto'].includes(o.action));
    if (asks && (s.applied.booking || saving) && !r.date && !r.slot && !Object.keys(c.draft).length) return [...notes, ...this.handoff(c, s, `After booking, asks the courier to: ${[x.request && COURIER_NOTE[x.request], paysNew && `bring ₹${changeFor(s, c)?.back ?? 0} change for ₹${c.tender}`, ...courierNotes({ ...c, notes: fresh }), pinNew && `find the door at ${pinLink(c.pin!)}`].filter(Boolean).join('; ')}`)];
    if (r.addressOk) { c.draft.addressOk = true; c.draft.newAddress = false; }
    if (r.prepaid && !s.applied.prepaid) c.draft.prepaid = true;
    if (r.noOnline) c.draft.prepaid = false;
    if (r.date) c.draft.date = r.date;
    if (r.slot) c.draft.slot = r.slot;
    // "Any time tomorrow" needs no second question: read back the first open slot of that day.
    else if (x.anytime && c.draft.date && !c.draft.slot) c.draft.slot = bookableSlots(now).find((b) => b.date === c.draft.date)?.slot;
    // "Anytime" with no day at all: offer the first open slot. It is only booked after the yes.
    else if (x.anytime && !x.noCalls && !r.negate && text.trim().split(/\s+/).length <= 6 && !r.date && !c.draft.date && !c.draft.slot && !s.applied.booking && !x.later && !r.prepaid && !this.wantsAddress(c, s)) Object.assign(c.draft, earliest(now));
    // "Make it evening" after a booking changes the time and keeps the day, and the other way round.
    if (s.applied.booking && (r.date || r.slot)) c.draft = { ...s.applied.booking, ...c.draft };
    // The landmark helps the courier but must never trap the customer: we ask, ask its name once, then go on without it.
    if (expecting === 'landmark' && !r.address && !r.noLandmark && !r.date && !r.slot && !x.ask) {
      if (r.affirm && !r.negate && !c.draft.landmarkNamed) { c.draft.landmarkNamed = true; return [...notes, say('ask_landmark_name', l)]; }
      r.noLandmark = true;
    }

    if (r.address || r.noLandmark) {
      const problem = await this.takeAddress(c, s, r);
      if (problem) return [...notes, ...problem];
    }
    const next = this.advance(c, s, now);
    const progressed = gives || r.noLandmark || r.addressOk || asks || x.moved || (x.anytime && !!c.draft.slot);
    if (progressed && next) return [...notes, ...next];
    if (progressed && r.prepaid && s.applied.prepaid) return [...notes, say('already_done', l, { what: this.summary(s, l) })];

    // --- nothing new to act on: answer, steer back, or ask again
    if (s.applied.booking && !Object.keys(c.draft).length) {
      // Hours or days after the booked visit, "it is scheduled for Monday" is no answer.
      const b = s.applied.booking; if (now.getTime() >= slotStart(b.date, b.slot).getTime() + (HOURS[b.slot][1] - HOURS[b.slot][0]) * 3_600_000 && !c.pending && !said.claims.length && !/^\W*(?:thanks?(?: you)?|ty|bye|dhanyawaa?d|shukriya|nandri|धन्यवाद|शुक्रिया|நன்றி)\W*$/iu.test(text) && !r.negate) {
        c.status = 'active'; return [...notes, say('visit_over', l, { when: showBooking(b, l) }) + ' ' + askWhen(now, l)];
      }
      if (r.question === 'where') return [say('answer_where_booked', l, { when: showBooking(s.applied.booking, l) })];
      if (said.claims.length) { if (!missed) return [...notes, say('already_done', l, { what: this.summary(s, l) })]; c.status = 'active'; return [...notes, say('sorry_trouble', l) + ' ' + askWhen(now, l)]; }
      if (r.negate && !r.affirm) { c.status = 'active'; return [...notes, say('what_change', l)]; }
      const lead = this.answer(r, s, l) ?? (r.thanks ? say('welcome', l) : r.offTopic ? say('redirect', l, v) : null);
      return [...notes, ...(lead ? [lead] : []), say('already_done', l, { what: this.summary(s, l) })];
    }
    const answered = this.answer(r, s, l);
    // They agreed and the save is on its way. Asking for a day again would undo "you do not need to repeat it".
    if (saving && !r.negate && !Object.keys(c.draft).length) return [...notes, ...(answered ? [answered] : r.thanks ? [say('welcome', l)] : []), say('saving', l)];
    if (answered || r.thanks || r.affirm || r.wants || r.noCash || r.keep || notes.length || r.noOnline || asks) {
      const greeting = notes.length || answered || r.negate ? '' : /^\W*(?:hi+|hello|hey|(?:is )?any ?(?:one|body) (?:there|here)|are you there|koi hai|namaste|vanakkam|नमस्ते|வணக்கம்)/iu.test(text) ? say('hello', l) : r.thanks && !r.affirm ? say('welcome', l) : asks ? say(x.request || fresh.length ? 'noted_wish' : 'ack', l) : r.affirm ? say('ack', l) : '';
      return [...notes, ...(answered ? [answered] : []), [greeting, this.prompt(c, s, now, r)].filter(Boolean).join(' ')];
    }
    if (x.why) return [...notes, say('ask_redeliver_or_return', l)]; // "too expensive", "got it elsewhere": ask, never assume
    if (r.negate) return [this.prompt(c, s, now, r)];
    if (++c.confused >= MAX_CONFUSED) return this.handoff(c, s, r.offTopic ? 'Customer stays off topic' : 'Could not understand the customer');
    return [say(r.offTopic ? 'redirect' : QUESTION.test(text) ? 'answer_unknown' : 'not_understood', l, v) + ' ' + this.prompt(c, s, now, r)];
  }

  /** The money line of the read-back: the change we will ask for, or how to ask for it. */
  private money(c: Conversation, s: Shipment) {
    const back = changeFor(s, c);
    return back ? say('change_plan', c.lang, { amount: String(s.codAmount), pay: String(back.pay), back: String(back.back) }) : mayNeedChange(s, c) ? say('change_hint', c.lang, vars(s)) : '';
  }
  choices(c: Conversation) { const s = this.shipmentOf(c); return choices(c, s, this.now(), this.wantsAddress(c, s)); }
  private wantsAddress(c: Conversation, s: Shipment) {
    return (s.reason === 'ADDRESS_ISSUE' && !s.applied.address && !c.draft.addressOk) || !!c.draft.newAddress || !!(c.draft.line1 || c.draft.landmark || c.draft.pincode || c.pending?.address);
  }
  private expecting(c: Conversation): 'line1' | 'landmark' | 'pincode' | undefined {
    if (c.pending || !this.wantsAddress(c, this.shipmentOf(c)) || !c.lastCustomerAt || c.messages.filter((m) => m.from === 'customer').length < 2) return undefined;
    const d = c.draft;
    if (!d.line1) return d.houseAsked ? 'line1' : undefined;
    if (!d.pincode) return 'pincode';
    return !d.landmark && d.landmarkAsked ? 'landmark' : undefined;
  }

  /** Merges address parts and checks the pincode with the TMS before anything is read back. Returns a reply if there is a problem. */
  private async takeAddress(c: Conversation, s: Shipment, r: Reading): Promise<string[] | null> {
    const a = r.address ?? {}, d = c.draft, l = c.lang;
    if (a.line1) d.line1 = mergeLine(d.line1, a.line1, !d.pincode && !r.negate);
    if (a.landmark) d.landmark = a.landmark;
    if (r.noLandmark) d.landmarkAsked = true;
    if (a.badPin) { d.pincode = undefined; return this.rejectPin(c, s, 'bad_pincode', a.badPin); }
    if (a.pincode && a.pincode !== d.pincode) {
      try {
        const check = await this.d.client(s.tenant)!.pincode(a.pincode);
        if (!check.valid || !check.serviceable) { d.pincode = undefined; return this.rejectPin(c, s, check.valid ? 'unserviceable' : 'bad_pincode', a.pincode); }
      } catch { addEvent(this.d.store, s, 'PINCODE_CHECK_SKIPPED', 'TMS did not answer; the write will validate it', 'system'); }
      d.pincode = a.pincode;
    }
    return d.line1 && !/\d/.test(d.line1) && !d.houseAsked ? ((d.houseAsked = true), [say('ask_line1', l)]) : null;
  }
  private rejectPin(c: Conversation, s: Shipment, key: Key, pin: string): string[] {
    addEvent(this.d.store, s, 'PINCODE_REJECTED', `${pin}: ${key === 'unserviceable' ? 'not serviceable' : 'not valid'}`, 'agent');
    if (++c.pinRejects >= MAX_PIN_REJECTS) return this.handoff(c, s, 'No serviceable pincode after several tries');
    return [say(key, c.lang, { pin })];
  }

  /** Turns the draft into either the next question or a summary to confirm. Null when the draft holds nothing. */
  private advance(c: Conversation, s: Shipment, now: Date): string[] | null {
    const d = c.draft, l = c.lang;
    const hasAddress = !!(d.line1 || d.landmark || d.pincode);
    if (d.date) {
      const problem = checkDate(d.date, d.slot, now);
      if (problem === 'too_far') c.wanted = d.date;
      if (problem) { d.date = undefined; if (problem === 'slot_passed') d.slot = undefined; 
        if (problem !== 'too_far') return [dateProblem(problem, now, l, d.slot)];
        c.laterOffered = true;
        return [dateProblem(problem, now, l, d.slot) + ' ' + say('or_later', l)];
      }
    }
    const needAddress = hasAddress || !!d.newAddress || (s.reason === 'ADDRESS_ISSUE' && !s.applied.address && !d.addressOk);
    if (needAddress && (hasAddress || d.newAddress || d.date || d.slot)) {
      if (!d.line1) { d.houseAsked = true; return [say('ask_line1', l)]; }
      if (!d.pincode) return [say('ask_pincode', l)];
      if (!d.landmark && !d.landmarkAsked) { d.landmarkAsked = true; return [say('ask_landmark', l)]; }
    }
    const pending: Pending = {};
    if (hasAddress) pending.address = { line1: d.line1!, landmark: d.landmark, city: cityFor(d.pincode!, s.address.city), pincode: d.pincode! };
    if (d.prepaid) pending.prepaid = true;
    if (d.date && d.slot) pending.booking = { date: d.date, slot: d.slot };
    else if ((d.date || d.slot) && !hasAddress && !d.prepaid) return [askWhen(now, l, d.date, d.slot)];
    if (!pending.address && !pending.prepaid && !pending.booking) return null;
    if (pending.booking && !pending.address && !pending.prepaid && s.applied.booking) {
      if (pending.booking.date === s.applied.booking.date && pending.booking.slot === s.applied.booking.slot) { c.draft = {}; if (c.status === 'active') c.status = 'resolved'; return [say('already_done', l, { what: this.summary(s, l) })]; }
      if (c.reschedules >= MAX_RESCHEDULES) return this.handoff(c, s, 'Rescheduled too often; the desk decides');
    }
    return this.propose(c, s, pending, []);
  }

  private propose(c: Conversation, s: Shipment, p: Pending, notes: string[]): string[] {
    if (p.address && c.pin && !pinFits(c.pin, p.address)) c.pin = undefined; // the parcel moved, so the old pin would mislead
    c.pending = p; c.status = 'confirming';
    addEvent(this.d.store, s, 'READ_BACK', p.rto ? 'Return to origin' : [p.address && 'address', p.prepaid && 'online payment', p.booking && `${p.booking.date} ${p.booking.slot}`].filter(Boolean).join(', '), 'agent');
    return [...notes, readBack(p, s, c.lang, c.request, this.money(c, s), noteLines(c))];
  }

  // ------------------------------------------------------------ writing
  /** Address first, so a booked run never leaves with the old one; then payment; then the slot. */
  async commit(c: Conversation, s: Shipment, p: Pending, actor: 'agent' | 'ops'): Promise<string[]> {
    const l = c.lang, v = vars(s), out: string[] = [];
    const draftSlot = { date: c.draft.date, slot: c.draft.slot };
    const over = actor === 'agent' && p.booking ? this.slotOver(c, p) : null;
    if (over) return [over];
    c.pending = null; c.draft = {}; c.confused = 0;
    if (actor === 'agent') addEvent(this.d.store, s, 'CUSTOMER_CONFIRMED', 'Yes to the summary', 'customer');
    const write = (action: 'rto' | 'address' | 'payment-mode' | 'reattempt', body: Record<string, unknown>) => this.d.outbox.write(s, c.id, action, body, actor);
    const steps: { run: () => Promise<WriteResult>; outcome: Outcome; done: () => string; retry: Partial<Pending> }[] = [];
    if (p.rto) steps.push({ run: () => write('rto', { reason: p.rto!.reason }), outcome: 'rto', done: () => say('done_rto', l, v), retry: {} });
    if (p.address) { const { line1, landmark, city, pincode } = p.address; steps.push({ run: () => write('address', { line1, landmark: landmark ?? '', city, pincode }), outcome: 'address_update', done: () => say('done_address', l), retry: { address: p.address } }); }
    if (p.prepaid) steps.push({ run: () => write('payment-mode', { mode: 'prepaid' }), outcome: 'prepaid', done: () => say('done_prepaid', l, { ...v, link: s.applied.prepaid ?? '' }), retry: {} });
    const word = p.booking ? doorWord(s, p.booking) : null, back = p.prepaid ? null : changeFor(s, c);
    if (p.booking) steps.push({ run: () => write('reattempt', { ...p.booking!, note: courierNote(c, s, { actor, word, back, cash: !p.prepaid && cash(s, c) }) }), outcome: 'reattempt', done: () => [say('done_booking', l, { when: showBooking(p.booking!, l) }), back ? say('change_done', l, { pay: String(back.pay), back: String(back.back) }) : '', this.doorLine(c, s)].filter(Boolean).join('\n\n'), retry: { booking: p.booking } });

    const hadBooking = !!s.applied.booking, sent = hadBooking && !p.booking ? this.sentNote(s) : '';
    let delayed = false;
    for (const step of steps) {
      const res = await step.run();
      if (res.state === 'done') {
        if (actor === 'agent') { if (step.outcome === 'reattempt') this.learn.booked(c, s, p.booking!); this.learn.settled(c, true); }
        c.outcome = step.outcome; c.resolvedAt ??= this.now().toISOString();
        if (step.outcome === 'reattempt' && hadBooking) c.reschedules++;
        out.push(step.done());
      } else if (res.state === 'pending') delayed = true;
      else if (res.code === 'OPTED_OUT') { c.status = 'opted_out'; c.outcome = 'opt_out'; return []; }
      else if (actor === 'ops') throw new Error(`The TMS refused this (${res.code}). Nothing was changed and the customer was not told.`);
      else if (res.code === 'NOT_SERVICEABLE' || res.code === 'BAD_PINCODE') {
        c.status = 'active'; c.draft = { line1: p.address!.line1, landmark: p.address!.landmark, landmarkAsked: true, prepaid: p.prepaid, ...(p.booking ?? {}) };
        return [...out, ...this.rejectPin(c, s, res.code === 'BAD_PINCODE' ? 'bad_pincode' : 'unserviceable', p.address!.pincode)];
      } else if (res.code === 'BAD_DATE' || res.code === 'BAD_SLOT') { c.status = 'active'; return [...out, askWhen(this.now(), l)]; }
      else return [...out, ...this.handoff(c, s, `TMS rejected the update: ${res.code}`)];
    }
    if (p.booking) c.hub = undefined;
    const stale = [p.address && /Door pin/.test(sent) && 'ignore the map pin, the address has changed', p.prepaid && /Bring Rs/.test(sent) && 'no change needed, the customer is paying online'].filter(Boolean);
    if (stale.length) { c.hub = `Call the hub, the courier\u2019s note is out of date: ${stale.join('; ')}`; if (p.address) c.pin = undefined; }
    if (delayed) { c.status = 'syncing'; return [...out, say('saving', l)]; }
    if (p.rto) { c.status = 'closed'; return [...out, ...this.askVisit(c, actor)]; }
    if (s.applied.booking) { c.status = 'resolved'; return [...out, ...this.askVisit(c, actor)]; }
    c.status = 'awaiting_slot';
    if (draftSlot.date || draftSlot.slot) c.draft = draftSlot;
    return [...out, askWhen(this.now(), l, draftSlot.date, draftSlot.slot)];
  }

  /** The note the TMS holds for the courier. */
  sentNote(s: Shipment): string { return String(this.d.store.all('outbox').filter((o) => o.shipmentKey === s.key && o.action === 'reattempt' && o.state === 'done').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).at(-1)?.payload.note ?? ''); }

  /** The yes came after the slot they agreed to had passed. Keep the rest of the plan and ask only for a new time. */
  private slotOver(c: Conversation, p: Pending): string | null {
    const problem = p.booking && checkDate(p.booking.date, p.booking.slot, this.now()); if (!problem) return null;
    c.pending = null; c.status = 'active';
    c.draft = { ...(p.address ? { line1: p.address.line1, landmark: p.address.landmark, pincode: p.address.pincode, landmarkAsked: true } : {}), prepaid: p.prepaid };
    return dateProblem(problem, this.now(), c.lang);
  }

  /** Sent with the booking, never as a message of its own, so it costs nothing extra. */
  private doorLine(c: Conversation, s: Shipment): string {
    const w = doorWord(s); if (!w) return '';
    return say('door_word', c.lang, { word: showWord(w, c.lang) }) + (c.request && c.request !== 'call_first' ? '\n' + say('door_share', c.lang) : '');
  }

  /** Only after the outcome is saved, only once, and in the same message, so it can neither delay a rescue nor add a charge. */
  private askVisit(c: Conversation, actor: 'agent' | 'ops'): string[] {
    if (c.visit || actor === 'ops') return [];
    if (!saysNobodyCame(c.account) && !this.learn.mayAsk(c, this.shipmentOf(c))) return [];
    c.visit = saysNobodyCame(c.account) ? { answer: 'no', asked: false } : { answer: null, asked: true };
    return c.visit.asked ? [say('ask_visit', c.lang)] : [];
  }

  private async optOut(c: Conversation, s: Shipment): Promise<string[]> {
    this.learn.forget(s); c.pending = null; c.draft = {}; c.status = 'opted_out'; c.outcome = 'opt_out'; c.takenBy = null; c.voice = 'none';
    s.applied.optOut = false;
    // Local block first: it holds even if the TMS is down. Eval and demo tenants reuse one phone number, so only live opt-outs apply across shipments.
    if (c.source === 'live') this.d.store.save('optout', s.customer.phoneHash, { id: s.customer.phoneHash, at: this.now().toISOString() });
    await this.d.outbox.write(s, c.id, 'opt-out', {}, 'agent');
    s.applied.optOut = true;
    this.d.store.save('shipment', s.key, s);
    return [say('done_opt_out', c.lang)];
  }

  /** Waiting for a person: say so, answer what can be answered, and leave the conversation where the desk can see it. */
  private held(c: Conversation, s: Shipment, r: Reading, x: Situation, asked: string | null, now: Date): string[] {
    const l = c.lang, v = vars(s), out: string[] = [];
    if (c.atDoor) return [say('door_failed', l), say('held', l)];
    if (x.noCalls) { c.noCalls = true; if (c.voice === 'ringing') c.voice = 'none'; out.push(say('no_calls', l)); }
    if (!out.length && !asked && !x.ask && !r.question && !r.discount && (r.thanks || r.affirm)) return [say('held_ok', l)];
    if (r.abuse || x.upset) out.push(say('sorry_trouble', l));
    if (asked) out.push(answerTo(asked, s, c, now));
    else if (x.ask && x.ask !== 'options') out.push(x.ask === 'map' ? say('ask_typed', l) : say(`answer_${x.ask}`, l, v));
    else if (r.discount) out.push(owedNothing(s) ? say('owed_cod', l, v) : say('no_promise', l));
    else { const a = r.question === 'where' && (s.applied.booking || s.applied.rto) ? null : this.answer(r, s, l); if (a) out.push(a); }
    const simple = ['Customer asked for a person', 'Could not understand the customer', 'Customer stays off topic'].includes(c.handoffReason!) && !s.applied.booking && !s.applied.rto;
    return [...out, say('held', l) + (simple ? ' ' + say('held_day', l) : '')];
  }

  /** The visit is happening now, or has just gone wrong. "It is already saved" would help nobody. */
  private arrived(c: Conversation, s: Shipment, seen: Arrival, now: Date): string[] | null {
    const l = c.lang;
    if (seen === 'outside') return doorWord(s) ? [this.doorLine(c, s)] : null;
    if (seen === 'left') {
      if (c.visit?.asked && c.visit.answer === null) return null; // they are answering our question about the earlier visit
      addEvent(this.d.store, s, 'COURIER_LEFT', 'Customer says the courier left without delivering', 'customer'); c.status = 'active';
      return [say('sorry_trouble', l), askWhen(now, l)];
    }
    if (seen === 'received') { addEvent(this.d.store, s, 'CUSTOMER_RECEIVED', 'Customer says the parcel has arrived', 'customer'); c.status = 'resolved'; return [say('received', l)]; }
    if (seen === 'gate') return this.handoff(c, s, 'After booking, gives a gate code for the courier. Tell the hub');
    if (seen === 'lost') return [say('courier_lost', l), ...this.handoff(c, s, 'The courier cannot find the house. Guide them now')];
    if (seen === 'missing') { c.complaint = true; return [say('sorry_missing', l), ...this.handoff(c, s, 'Marked delivered, but the customer does not have it')]; }
    c.atDoor = true; return [say('pay_personal', l), ...this.handoff(c, s, 'At the door now: asked to pay a personal account')];
  }

  handoff(c: Conversation, s: Shipment, reason: string): string[] {
    c.status = 'needs_human'; c.handoffReason = reason; c.confused = 0;
    addEvent(this.d.store, s, 'HANDED_TO_OPS', reason, 'agent');
    return [say('handoff', c.lang)];
  }

  // ------------------------------------------------------------ wording helpers
  private answer(r: Reading, s: Shipment, l: Lang): string | null {
    if (!r.question) return null;
    return say(({ amount: 'answer_amount', item: 'answer_item', who: 'answer_who', where: 'answer_where' } as const)[r.question], l, vars(s));
  }
  private summary(s: Shipment, l: Lang) {
    return [s.applied.booking && showBooking(s.applied.booking, l), s.applied.address && showAddress(s.applied.address as Address), s.applied.prepaid].filter(Boolean).join(' | ');
  }
  private prompt(c: Conversation, s: Shipment, now: Date, r?: Reading): string {
    const l = c.lang, d = c.draft;
    const lacks = this.wantsAddress(c, s) && !(d.line1 && d.pincode); // with a day and a time already given, the address is what is missing
    if ((d.date || d.slot) && !lacks) return askWhen(now, l, d.date, d.slot);
    if (this.wantsAddress(c, s)) {
      if (!d.line1) { d.houseAsked = true; return say('ask_line1', l) + ' ' + say('ask_pincode', l); }
      return say(!d.pincode ? 'ask_pincode' : d.landmark || d.landmarkAsked ? 'what_change' : 'ask_landmark', l);
    }
    if (r && (r.negate || r.discount || (r.affirm && s.reason === 'CUSTOMER_REFUSED')) && !r.wants && !r.noCash) return say('ask_redeliver_or_return', l);
    if (s.reason === 'COD_NOT_READY' && !s.applied.prepaid && d.prepaid !== false) return say('ask_pay_or_when', l);
    if (s.reason === 'CUSTOMER_REFUSED' && !r?.wants) return say('ask_redeliver_or_return', l);
    return askWhen(now, l);
  }

  // ------------------------------------------------------------ silence, voice and the desk
  /** One reminder per conversation, ever. */
  /** Asks once before a booked visit whether it will work. `due` is false only when the demo skips ahead to it. */
  checkVisit(c: Conversation, due = true): Promise<boolean> {
    return this.exclusive(c.id, async () => {
      const s = this.shipmentOf(c), now = this.now(); if (due ? !checkDue(c, s, now) : !canCheck(c, s)) return false;
      const b = s.applied.booking!, l = c.lang; c.check = { ...b, at: now.toISOString(), answer: null };
      this.post(c, 'agent', [say('visit_check', l, { ...vars(s), when: showBooking(b, l) }), cash(s, c) ? say('visit_cash', l, { amount: String(s.codAmount) }) : '', say('visit_home', l)].filter(Boolean).join('\n'));
      addEvent(this.d.store, s, 'VISIT_CHECK_SENT', `${b.date} ${b.slot}`, 'agent'); this.save(c); await this.d.store.flush(); return true;
    });
  }
  /** Their answer to that question. A new day, or anything else they say, is handled like at any other time. */
  private readiness(c: Conversation, s: Shipment, text: string, r: Reading, now: Date): string[] | null {
    const k = checked(c, s), l = c.lang, before = c.messages.at(-2)?.text ?? '', asked = before.includes(say('visit_home', l)) || (['en', 'hinglish', 'hi', 'ta'] as Lang[]).some((x) => before.includes(say('visit_home', x)));
    if (!k || k.answer || !asked || c.status !== 'resolved' || c.pending || r.date || r.slot || r.address || r.cancel || r.notOrdered || r.human || r.prepaid || r.question) return null;
    const answer = (r.noCash || noCashYet(text)) && cash(s, c) ? 'no_cash' : r.negate || nobodyHome(text) ? 'change' : r.agrees ? 'ready' : null; if (!answer) return null;
    k.answer = answer; addEvent(this.d.store, s, 'VISIT_CHECK_ANSWERED', { ready: 'Someone is home and ready', change: 'The time no longer works', no_cash: 'The cash is not ready' }[answer], 'customer');
    if (answer === 'ready') return [say('visit_ready', l, { when: showBooking(s.applied.booking!, l) }), this.doorLine(c, s)].filter(Boolean);
    c.status = 'active'; return [answer === 'no_cash' ? say('ask_pay_or_when', l) : askWhen(now, l)];
  }
  remind(c: Conversation) {
    return this.exclusive(c.id, async () => {
      if (c.reminderSent || !['waiting', 'active', 'confirming', 'awaiting_slot'].includes(c.status)) return;
      const s = this.shipmentOf(c);
      c.reminderSent = true;
      const ask = (c.pending && this.slotOver(c, c.pending)) || (c.pending ? readBack(c.pending, s, c.lang, c.request, this.money(c, s)) : this.prompt(c, s, this.now()));
      this.post(c, 'agent', `${say('reminder', c.lang, vars(s))} ${ask}\n\n${say('stop_hint', c.lang)}`);
      addEvent(this.d.store, s, 'REMINDER_SENT', 'The only reminder', 'agent');
      this.save(c);
    });
  }
  ring(c: Conversation) {
    return this.exclusive(c.id, async () => {
      if (c.noCalls || ['opted_out', 'closed', 'resolved', 'human'].includes(c.status)) return;
      c.voice = 'ringing'; c.lastAgentAt = this.now().toISOString();
      addEvent(this.d.store, this.shipmentOf(c), 'VOICE_CALL_PLACED', 'Web voice call to the customer page', 'agent');
      this.save(c);
    });
  }
  voiceStatus(c: Conversation, status: 'answered' | 'missed') {
    return this.exclusive(c.id, async () => {
      if (c.voice !== 'ringing') return;
      c.voice = status;
      addEvent(this.d.store, this.shipmentOf(c), status === 'answered' ? 'VOICE_CALL_ANSWERED' : 'VOICE_CALL_MISSED', '', 'customer');
      this.save(c);
    });
  }
  noReply(c: Conversation) {
    return this.exclusive(c.id, async () => {
      if (!['waiting', 'active', 'confirming', 'awaiting_slot'].includes(c.status)) return;
      if (c.voice === 'ringing') c.voice = 'missed';
      if (c.status === 'waiting') c.outcome = 'no_reply';
      c.handoffReason = SILENT[c.status === 'awaiting_slot' ? 0 : 1];
      c.status = 'needs_human';
      addEvent(this.d.store, this.shipmentOf(c), 'HANDED_TO_OPS', c.handoffReason, 'system');
      this.save(c);
    });
  }

  take(c: Conversation, user: string) {
    return this.exclusive(c.id, async () => {
      if (c.status === 'opted_out') throw new Error('Customer has opted out');
      c.status = 'human'; c.takenBy = user; c.pending = null; c.voice = 'none';
      addEvent(this.d.store, this.shipmentOf(c), 'HUMAN_TOOK_OVER', user, 'ops');
      this.save(c);
    });
  }
  release(c: Conversation) {
    return this.exclusive(c.id, async () => {
      if (c.status !== 'human') return;
      const s = this.shipmentOf(c);
      c.status = s.applied.rto ? 'closed' : s.applied.booking ? 'resolved' : s.applied.address || s.applied.prepaid ? 'awaiting_slot' : 'active'; c.takenBy = null; c.handoffReason = null; c.atDoor = false; c.hub = undefined;
      addEvent(this.d.store, s, 'RETURNED_TO_AGENT', '', 'ops');
      // What the customer wrote while the desk had the chat, and nobody answered, is answered now. Otherwise both sides would wait for ever.
      const open = c.messages.slice(c.messages.findLastIndex((m) => m.from !== 'customer') + 1).map((m) => m.text).join('\n');
      const replies = open ? await this.decide(c, s, open) : [];
      if (replies.length) this.post(c, 'agent', replies.join('\n\n'));
      this.save(c);
      return this.d.store.flush();
    });
  }
  /** Settled outside the chat, for example by phone. Nothing is written to the TMS, and a new message from the customer opens it again. */
  close(c: Conversation) {
    return this.exclusive(c.id, async () => {
      if (c.status !== 'human') throw new Error('Take over the conversation first');
      c.status = this.shipmentOf(c).applied.booking ? 'resolved' : 'closed'; c.takenBy = null; c.handoffReason = null; c.atDoor = false; c.hub = undefined;
      if (!c.outcome || c.outcome === 'no_reply') c.outcome = 'close_politely';
      addEvent(this.d.store, this.shipmentOf(c), 'CLOSED_BY_DESK', 'No change in the TMS', 'ops');
      this.save(c);
      return this.d.store.flush();
    });
  }
  humanSay(c: Conversation, text: string) {
    return this.exclusive(c.id, async () => {
      if (c.status !== 'human') throw new Error('Take over the conversation first');
      this.post(c, 'human', text.slice(0, 2000));
      addEvent(this.d.store, this.shipmentOf(c), 'DESK_REPLIED', '', 'ops');
      this.save(c);
    });
  }
  /** Desk outcomes go through the same outbox as the agent's, so they get the same double-booking protection. */
  humanCommit(c: Conversation, p: Pending) {
    return this.exclusive(c.id, async () => {
      const s = this.shipmentOf(c);
      if (c.status !== 'human') throw new Error('Take over the conversation first');
      if (p.booking && checkDate(p.booking.date, p.booking.slot, this.now())) throw new Error('Pick a day within 3 days, not a Sunday, and a time that has not passed');
      if (p.booking && s.applied.booking?.date === p.booking.date && s.applied.booking.slot === p.booking.slot) throw new Error('This slot is already booked, and its note cannot be changed. Call the hub, or choose another slot to send a new note.');
      const texts = await this.commit(c, s, p, 'ops');
      if (texts.length) this.post(c, 'human', texts.join('\n\n'));
      // A new address or payment still needs a day. The person who is talking keeps the chat until they book it or give it back.
      if ((c.status as Conversation['status']) === 'awaiting_slot') c.status = 'human'; else { c.atDoor = false; c.hub = undefined; c.handoffReason = null; }
      this.save(c);
      return this.d.store.flush();
    });
  }
  /** Called when a delayed write finally lands or is refused, by a caller that already holds this conversation's queue. */
  async settle(c: Conversation, action: string, result: WriteResult) {
      if (result.state === 'pending' || c.status === 'opted_out') return;
      const s = this.shipmentOf(c), waiting = c.status === 'syncing';
      if (result.state === 'rejected' && result.code === 'SLOT_PASSED' && waiting) {
        c.status = 'active'; this.post(c, 'agent', dateProblem('slot_passed', this.now(), c.lang)); this.save(c); return;
      }
      if (result.state === 'rejected' && !waiting) { addEvent(this.d.store, s, 'DELAYED_UPDATE_REFUSED', result.code, 'system'); return; }
      if (result.state === 'rejected') { this.post(c, 'agent', this.handoff(c, s, `TMS rejected the delayed update: ${result.code}`)[0]); this.save(c); return; }
      const outcome = ({ reattempt: 'reattempt', address: 'address_update', 'payment-mode': 'prepaid', rto: 'rto' } as Record<string, Outcome>)[action];
      if (outcome) c.outcome = outcome;
      const more = this.d.store.all('outbox').some((o) => o.shipmentKey === s.key && o.state === 'pending');
      if (more) { this.save(c); return; }
      c.resolvedAt ??= this.now().toISOString();
      // Someone who asked for a person meanwhile still hears that it is done, and keeps their place with the desk.
      const settled = s.applied.rto ? 'closed' : s.applied.booking ? 'resolved' : 'awaiting_slot';
      if (waiting) c.status = settled;
      const text = s.applied.rto ? say('done_rto', c.lang, vars(s)) : say('already_done', c.lang, { what: this.summary(s, c.lang) }) + (settled === 'awaiting_slot' ? ' ' + askWhen(this.now(), c.lang) : '');
      this.post(c, 'agent', [text, action === 'reattempt' && this.doorLine(c, s)].filter(Boolean).join('\n\n'));
      this.save(c);
  }
}
export type { Booking };
