import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Agent } from './agent.ts';
import type { Choice } from './choices.ts';
import { config } from './config.ts';
import { showBooking } from './dates.ts';
import { saysStop } from './nlu.ts';
import { log, phoneHash } from './privacy.ts';
import type { Conversation, Lang, Pending } from './types.ts';

/**
 * For customers without WhatsApp, a smartphone or internet: they send an SMS, or call and press keys. The same agent decides.
 * The format is Twilio's (signed form posts in, TwiML out). A caller's number can be faked, so this door is narrower than the
 * secret link: no name, address or door word is read out, and a return or a new address always goes to a person.
 */
export type Form = Record<string, string>;
export const signature = (secret: string, url: string, form: Form) => createHmac('sha1', secret).update(url + Object.keys(form).sort().map((k) => k + form[k]).join('')).digest('base64');
export function signed(secret: string, url: string, form: Form, given: string): boolean {
  const a = Buffer.from(signature(secret, url, form)), b = Buffer.from(given);
  return !!secret && a.length === b.length && timingSafeEqual(a, b);
}
/** What only a person may finish for somebody who is known by nothing but a phone number. */
export const needsPerson = (p: Pending | null) => !!(p?.rto || p?.address);

const T: Record<'hello' | 'press' | 'person' | 'stop' | 'chosen' | 'booked' | 'handed' | 'saving' | 'noted' | 'stopped' | 'none' | 'wrong' | 'slow' | 'bye', Record<Lang, string>> = {
  hello: { en: 'Hello, this is Dellivery, about your {brand} parcel.', hinglish: 'Namaste, yeh Dellivery hai, aapke {brand} parcel ke baare mein.', hi: 'नमस्ते, यह Dellivery है, आपके {brand} पार्सल के बारे में।', ta: 'வணக்கம், Dellivery பேசுகிறோம், உங்கள் {brand} பார்சல் பற்றி.' },
  press: { en: 'For {what}, press {n}.', hinglish: '{what} ke liye {n} dabaiye.', hi: '{what} के लिए {n} दबाइए।', ta: '{what} என்றால் {n} அழுத்தவும்.' },
  person: { en: 'To talk to a person, press 0.', hinglish: 'Kisi se baat karne ke liye 0 dabaiye.', hi: 'किसी व्यक्ति से बात करने के लिए 0 दबाइए।', ta: 'ஒருவரிடம் பேச 0 அழுத்தவும்.' },
  stop: { en: 'To stop all messages, press 9.', hinglish: 'Saare message band karne ke liye 9 dabaiye.', hi: 'सभी मैसेज बंद करने के लिए 9 दबाइए।', ta: 'எல்லா செய்திகளையும் நிறுத்த 9 அழுத்தவும்.' },
  chosen: { en: 'You chose {what}. Is that correct?', hinglish: 'Aapne chuna: {what}. Kya yeh sahi hai?', hi: 'आपने चुना: {what}। क्या यह सही है?', ta: 'நீங்கள் தேர்ந்தெடுத்தது: {what}. இது சரியா?' },
  booked: { en: 'Your delivery is booked for {what}.', hinglish: 'Aapki delivery book hai: {what}.', hi: 'आपकी डिलीवरी बुक है: {what}।', ta: 'உங்கள் டெலிவரி பதிவு செய்யப்பட்டது: {what}.' },
  handed: { en: 'A person from our team will call you back.', hinglish: 'Hamari team se koi aapko call karega.', hi: 'हमारी टीम से कोई आपको कॉल करेगा।', ta: 'எங்கள் குழுவில் ஒருவர் உங்களை அழைப்பார்.' },
  saving: { en: 'We have your choice and are saving it now. You do not need to do anything.', hinglish: 'Aapki choice mil gayi hai, hum use save kar rahe hain. Aapko kuch nahi karna hai.', hi: 'आपकी पसंद मिल गई है, हम उसे सेव कर रहे हैं। आपको कुछ नहीं करना है।', ta: 'உங்கள் தேர்வு கிடைத்தது, சேமித்துக்கொண்டிருக்கிறோம். நீங்கள் எதுவும் செய்ய வேண்டாம்.' },
  noted: { en: 'Nothing more is needed for this parcel.', hinglish: 'Is parcel ke liye ab kuch nahi karna hai.', hi: 'इस पार्सल के लिए अब कुछ नहीं करना है।', ta: 'இந்த பார்சலுக்கு இனி எதுவும் தேவையில்லை.' },
  stopped: { en: 'We will not message you again.', hinglish: 'Ab hum aapko message nahi karenge.', hi: 'अब हम आपको मैसेज नहीं करेंगे।', ta: 'இனி நாங்கள் செய்தி அனுப்ப மாட்டோம்.' },
  none: { en: 'We cannot find a delivery waiting for this number.', hinglish: 'Is number ke liye koi delivery nahi mili.', hi: 'इस नंबर के लिए कोई डिलीवरी नहीं मिली।', ta: 'இந்த எண்ணுக்கு டெலிவரி எதுவும் இல்லை.' },
  wrong: { en: 'Sorry, that key is not in the list.', hinglish: 'Maaf kijiye, yeh number list mein nahi hai.', hi: 'माफ़ कीजिए, यह नंबर सूची में नहीं है।', ta: 'மன்னிக்கவும், அந்த எண் பட்டியலில் இல்லை.' },
  slow: { en: 'We are getting many messages from you. Please wait a minute and try again.', hinglish: 'Aapke bahut saare message aa rahe hain. Ek minute baad phir koshish kijiye.', hi: 'आपके बहुत सारे मैसेज आ रहे हैं। एक मिनट बाद फिर कोशिश कीजिए।', ta: 'உங்களிடமிருந்து நிறைய செய்திகள் வருகின்றன. ஒரு நிமிடம் கழித்து மீண்டும் முயற்சிக்கவும்.' },
  bye: { en: 'Thank you.', hinglish: 'Dhanyavaad.', hi: 'धन्यवाद।', ta: 'நன்றி.' },
};
const tell = (k: keyof typeof T, l: Lang, v: Record<string, string> = {}) => T[k][l].replace(/\{(\w+)\}/g, (_, x: string) => v[x] ?? '');
const VOICE: Record<Lang, string> = { en: 'en-IN', hinglish: 'en-IN', hi: 'hi-IN', ta: 'ta-IN' };
const xml = (s: string) => s.replace(/[<>&"']/g, (x) => `&#${x.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const twiml = (inside: string) => `<?xml version="1.0" encoding="UTF-8"?><Response>${inside}</Response>`;
const speak = (l: Lang, lines: string[]) => lines.filter(Boolean).map((x) => `<Say language="${VOICE[l]}">${xml(x)}</Say>`).join('');

export class Phone {
  private agent: Agent; private chats: () => Conversation[];
  constructor(agent: Agent, chats: () => Conversation[]) { this.agent = agent; this.chats = chats; }

  /** The chat of the parcel that still needs an answer, else the newest one. Only real outreach: test and demo parcels share made-up numbers. */
  find(from: string): Conversation | null {
    if (!/^\+91[6-9]\d{9}$/.test(from)) return null;
    const hash = phoneHash(from), done = (c: Conversation) => +['resolved', 'closed', 'opted_out'].includes(c.status);
    return this.chats().filter((c) => c.source === 'live' && this.agent.shipmentOf(c).customer.phoneHash === hash).sort((a, b) => done(a) - done(b) || b.createdAt.localeCompare(a.createdAt))[0] ?? null;
  }
  /** Providers send a message again when our answer is slow. The second copy must not count as a second yes. */
  private again(c: Conversation, id: string): boolean {
    if (!id || c.heard?.includes(id)) return true;
    c.heard = [...(c.heard ?? []), id].slice(-30); return false;
  }

  /** STOP by SMS or the key 9: never refused, however many messages came before it. */
  stops(form: Form): boolean { const c = this.find(form.From ?? ''); return !!c && c.status !== 'opted_out' && (form.Digits === '9' || saysStop((form.Body ?? '').slice(0, 1000), c.lang)); }
  /** Too many messages from one number. The provider must still get an answer it can read; an SMS says it once, because every SMS costs money. */
  slow(form: Form, first: boolean): string {
    const c = this.find(form.From ?? ''), l = c?.lang ?? 'en', quiet = !c || c.status === 'opted_out'; if (form.MessageSid) return twiml(first && !quiet ? `<Message>${xml(tell('slow', l))}</Message>` : '');
    return twiml((quiet ? '' : speak(l, [tell('slow', l)])) + '<Hangup/>');
  }

  async sms(form: Form): Promise<string> {
    const c = this.find(form.From ?? ''), text = (form.Body ?? '').trim(); if (!c || !text || this.again(c, form.MessageSid ?? '')) return twiml('');
    const replies = await this.agent.receive(c.id, text.slice(0, 1000), 'sms'); log('phone.sms', { conversation: c.id, answered: replies.length > 0 });
    return twiml(replies.map((m) => `<Message>${xml(m.text)}</Message>`).join(''));
  }

  /** One step of a call. `at` is how long the chat was when the list was read out: if it has grown since, the keys may mean something else now. */
  async call(form: Form, at: string | undefined): Promise<string> {
    const c = this.find(form.From ?? ''); if (!c) return twiml(speak('en', [tell('none', 'en')]) + speak('hi', [tell('none', 'hi')]) + '<Hangup/>');
    const key = form.Digits ?? '', first = at === undefined, before: string[] = first ? [tell('hello', c.lang, { brand: c.brand })] : [];
    if (!first && key && (key === '9' || at === String(c.messages.length))) { // 9 is STOP in every list, so it counts even when the list has changed
      const text = key === '0' ? 'I want to talk to a person' : key === '9' ? 'STOP' : this.menu(c)[Number(key) - 1]?.text;
      if (!text) before.push(tell('wrong', c.lang)); else { const l = c.lang; await this.agent.receive(c.id, text, 'call'); if (key === '0' || key === '9') c.lang = l; log('phone.key', { conversation: c.id }); }
    }
    const l = c.lang, s = this.agent.shipmentOf(c), b = s.applied.booking, end = (k: keyof typeof T, v?: Record<string, string>) => twiml(speak(l, [...before, tell(k, l, v), tell('bye', l)]) + '<Hangup/>');
    if (c.status === 'opted_out') return end('stopped');
    if (['needs_human', 'human'].includes(c.status)) return end('handed');
    if (c.status === 'syncing') return end('saving');
    const menu = this.menu(c); if (!menu.length && ['resolved', 'closed'].includes(c.status)) return b && !s.applied.rto ? end('booked', { what: showBooking(b, l) }) : end('noted');
    if (c.pending?.booking) before.push(tell('chosen', l, { what: showBooking(c.pending.booking, l) }));
    const lines = [...before, ...menu.map((x, i) => tell('press', l, { what: x.label, n: String(i + 1) })), tell('person', l), tell('stop', l)];
    return twiml(`<Gather input="dtmf" numDigits="1" timeout="8" method="POST" action="/api/phone/call?at=${c.messages.length}">${speak(l, lines)}</Gather>${speak(l, [tell('bye', l)])}<Hangup/>`);
  }
  /** The same buttons as on the chat page, so a key can never do what the chat could not. Never while asking who came: that is for the page. */
  private menu(c: Conversation): Choice[] { return c.visit?.asked && c.visit.answer === null && ['resolved', 'closed'].includes(c.status) ? [] : this.agent.choices(c).slice(0, 8); }
}
