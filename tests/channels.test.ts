// One customer, every door at once: the page, SMS, a call with keys and a person at the desk, in random order and at the same moment,
// while the client's system fails now and then. SEED=5 node --test tests/channels.test.ts plays one run again.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { bookableSlots } from '../src/dates.ts';
import { doorWord } from '../src/doorword.ts';
import { signature } from '../src/phone.ts';
import { phoneHash } from '../src/privacy.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Conversation, Lang } from '../src/types.ts';
import { MockTms } from './mock-tms.ts';
const print = console.log; console.log = () => {}; config.worker = false; config.publicUrl = 'https://ndr.example';
const dice = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const SAYS: Record<Lang, string[]> = {
  en: ['yes', 'yes', 'no', 'monday evening', 'tomorrow morning', 'cancel it', 'I will pay online', 'Flat 9, Hill Road, near City Mall, 400050', 'I want to talk to a person', 'where is my parcel?', 'call me before coming', '500 note', 'wrong number', '🙂', 'nobody came'],
  hinglish: ['haan', 'haan', 'nahi', 'somvaar shaam', 'kal subah', 'cancel karo', 'online pay karunga', 'Flat 9, Hill Road, City Mall ke paas, 400050', 'kisi insaan se baat karni hai', 'parcel kahan hai', 'koi nahi aaya'],
  hi: ['हाँ', 'हाँ', 'नहीं', 'सोमवार शाम', 'कल सुबह', 'रद्द करो', 'ऑनलाइन भुगतान करूँगा', 'मुझे किसी व्यक्ति से बात करनी है', 'कोई नहीं आया'],
  ta: ['ஆம்', 'ஆம்', 'இல்லை', 'திங்கட்கிழமை மாலை', 'நாளை காலை', 'ரத்து செய்', 'ஆன்லைனில் செலுத்துகிறேன்', 'ஒருவரிடம் பேச வேண்டும்', 'யாரும் வரவில்லை'],
};
const REASONS = ['CUSTOMER_NOT_REACHABLE', 'ADDRESS_ISSUE', 'FUTURE_DELIVERY_REQUESTED', 'CUSTOMER_REFUSED', 'COD_NOT_READY'], TOKEN = 'provider-token-for-tests';

async function run(seed: number) {
  const r = dice(seed), of = <T>(xs: readonly T[]): T => xs[Math.floor(r() * xs.length)], trail: string[] = [];
  const rule = (ok: unknown, what: string) => { if (!ok) throw new assert.AssertionError({ message: `seed ${seed}: ${what}\n${trail.slice(-16).join('\n')}` }); };
  const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, maxAttempts: 2, backoffMs: 1, timeoutMs: 1000 }, llm: null }); await svc.init(); svc.liveTenant = svc.addTenant('live');
  const server = createApp(svc).listen(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; let sid = 0;
  const lang = of(['en', 'hinglish', 'hi', 'ta'] as const), awb = tms.add(of(REASONS), lang), phone = '9' + String(Math.floor(r() * 1e9)).padStart(9, '0');
  await svc.poll(true); const s = svc.store.get('shipment', `${svc.liveTenant}:${awb}`)!; s.customer.phoneHash = phoneHash(phone); await svc.greet(s); const c = svc.store.get('conversation', s.conversationId!)! as Conversation, name = s.customer.name.split(' ')[0];
  /** Makes every save old enough to be sent again, and remembers when it was really made. */
  const made = new Map<string, string>(), age = () => { for (const o of svc.store.all('outbox')) { if (!made.has(o.id)) made.set(o.id, o.createdAt); o.createdAt = new Date(Date.now() - 60_000).toISOString(); } };
  const form = async (path: string, more: Record<string, string>) => { const f = { From: '+91' + phone, ...more }, a = await fetch(base + path, { method: 'POST', headers: { 'x-twilio-signature': signature(TOKEN, config.publicUrl + path, f) }, body: new URLSearchParams(f) }), text = await a.text(); rule(a.status === 200, `${path} answered ${a.status}: ${text.slice(0, 120)}`); rule(/^<\?xml[^>]*><Response>.*<\/Response>$/s.test(text) && !/undefined|NaN|\{\w+\}/.test(text), 'broken answer: ' + text.slice(0, 200)); return text; };
  let next = '/api/phone/call';
  const call = async () => {
    const key = next === '/api/phone/call' ? '' : of(['1', '1', '1', '2', '3', '0', '9', '7', '*', '']), was = next, text = await form(next, { CallSid: 'CA1', ...(key ? { Digits: key } : {}) }); trail.push(`key ${key || '-'} → ${c.status}`);
    next = /action="([^"]+)"/.exec(text)?.[1] ?? '/api/phone/call'; const w = doorWord(s); for (const x of [name, s.address.line1, ...(w ? Object.values(w.say) : [])]) rule(!text.includes(x), `${was} read out ${x}`);
  };
  const page = async () => { const a = await fetch(`${base}/api/chat/${c.token}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: of(SAYS[c.lang]) }) }); trail.push(`page → ${a.status} ${c.status}`); rule(a.status === 200, 'the page got ' + a.status); };
  const sms = async () => { const Body = r() < 0.03 ? 'STOP' : of(SAYS[c.lang]), id = r() < 0.2 ? 'SM' + sid : 'SM' + ++sid; await form('/api/phone/sms', { Body, MessageSid: id }); trail.push(`sms "${Body}" → ${c.status}`); };
  const desk = async () => { const act = of(['take', 'release', 'say', 'book', 'close'] as const); try { if (act === 'take') await svc.agent.take(c, 'ops'); else if (act === 'release') await svc.agent.release(c); else if (act === 'say') await svc.agent.humanSay(c, 'This is the desk.'); else if (act === 'book') await svc.agent.humanCommit(c, { booking: of(bookableSlots(new Date())) }); else await svc.agent.close(c); } catch (e) { rule((e as Error).constructor === Error, `the desk met a fault: ${(e as Error).stack}`); } trail.push(`desk ${act} → ${c.status}`); };
  try {
    for (let i = 0; i < 22; i++) {
      if (r() < 0.15) { tms.chaos = of([{}, {}, { error500: 0.4 }, { loseResponse: 0.5 }, { noWrites: true }, { down: true }]); trail.push('network ' + JSON.stringify(tms.chaos)); }
      if (r() < 0.2) { age(); void svc.drainOutbox(); }
      await Promise.all(Array.from({ length: r() < 0.5 ? 1 : 2 + Math.floor(r() * 3) }, () => { const x = r(); return x < 0.35 ? page() : x < 0.6 ? sms() : x < 0.88 ? call() : desk(); }));
      if (c.pending) rule(['confirming', 'needs_human'].includes(c.status), `a summary waits while the chat is ${c.status}`);
    }
    tms.chaos = {}; for (let i = 0; i < 4; i++) { age(); await svc.drainOutbox(); }
    const ship = tms.ships.get(awb)!, w = tms.writes; trail.push(`end ${c.status} ${JSON.stringify(s.applied)} TMS ${ship.status} ${JSON.stringify(ship.next)}`);
    rule(!svc.store.all('outbox').some((o) => o.state === 'pending'), 'a save is still waiting'); rule(c.status !== 'syncing', 'still "saving"'); rule(new Set(w.map((x) => x.key)).size === w.length, 'a key was used twice');
    const stop = w.findIndex((x) => x.action === 'opt-out'); rule(stop < 0 || stop === w.length - 1, 'a save after STOP'); rule(!!s.applied.optOut === ship.optedOut, 'the two sides disagree on STOP');
    rule(JSON.stringify(s.applied.booking ?? null) === JSON.stringify(ship.next), 'the two sides disagree on the booking'); rule(!!s.applied.rto === (ship.status === 'RTO_CONFIRMED'), 'the two sides disagree on the return');
    // A return or an address saved by the agent was confirmed on the page, never by a phone number alone.
    for (const o of svc.store.all('outbox')) if (o.actor === 'agent' && !o.repair && ['rto', 'address'].includes(o.action)) { const said = c.messages.filter((m) => m.from === 'customer' && m.at <= (made.get(o.id) ?? o.createdAt)).at(-1); rule(said && said.via === undefined, `${o.action} was confirmed by ${said?.via}`); }
  } finally { server.closeAllConnections(); server.close(); await svc.store.flush().catch(() => {}); await tms.stop(); }
}
test('page, SMS, phone keys and the desk at the same moment: one truth, nothing twice, nothing private read out', { timeout: 110_000 }, async () => {
  config.phoneAuthToken = TOKEN; const runs = Number(process.env.RUNS ?? 40), first = Number(process.env.SEED ?? 1), bad: string[] = []; let next = first;
  await Promise.all(Array.from({ length: 6 }, async () => { while (next < first + runs) { const seed = next++; try { await run(seed); } catch (e) { bad.push(e instanceof assert.AssertionError ? e.message : String((e as Error).stack)); } } }));
  config.phoneAuthToken = ''; if (process.env.SHOW) print(`${runs} runs, ${bad.length} failed`); if (bad.length) print(bad.slice(0, 4).join('\n\n')); assert.equal(bad.length, 0, `${bad.length} of ${runs} runs broke a rule`);
});
