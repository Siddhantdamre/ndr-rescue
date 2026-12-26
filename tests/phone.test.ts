// Customers without WhatsApp, a smartphone or internet. Every request here is signed the way the provider signs it; no real phone number has been used.
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { config } from '../src/config.ts';
import { doorWord } from '../src/doorword.ts';
import { signature, signed } from '../src/phone.ts';
import { phoneHash } from '../src/privacy.ts';
import { createApp } from '../src/server.ts';
import { Service } from '../src/service.ts';
import { Store } from '../src/store.ts';
import type { Conversation, Lang } from '../src/types.ts';
import { evening, MockTms } from './mock-tms.ts';
console.log = () => {}; config.worker = false; config.publicUrl = 'https://ndr.example'; const TOKEN = 'provider-token-for-tests';
const world = async () => {
  config.phoneAuthToken = TOKEN; const tms = await new MockTms().start(), svc = new Service({ store: new Store({}), tms: { base: tms.base, limit: 1e9, maxAttempts: 1, backoffMs: 1 }, llm: null }); await svc.init(); let n = 0;
  const server = createApp(svc).listen(0), base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const post = async (path: string, form: Record<string, string>, key = TOKEN, sign = signature(key, config.publicUrl + path, form)) => { const r = await fetch(base + path, { method: 'POST', headers: { 'x-twilio-signature': sign }, body: new URLSearchParams(form) }); return { status: r.status, text: await r.text() }; };
  const live = async (reason: string, lang: Lang, phone = `9${String(100000000 + ++n)}`) => { const awb = tms.add(reason, lang === 'hinglish' ? null : lang), c = (await svc.startEval(awb, 'k'))!, s = svc.agent.shipmentOf(c); c.source = 'live'; s.customer.phoneHash = phoneHash(phone); if (lang === 'hinglish') c.lang = lang; return { awb, c, from: '+91' + phone }; };
  const sms = (from: string, Body: string, MessageSid = 'SM' + ++n) => post('/api/phone/sms', { From: from, Body, MessageSid });
  /** A person on a basic phone: hears the list, presses a key, hears the next one. */
  const dial = (from: string) => { let path = '/api/phone/call', heard = ''; const step = async (Digits?: string) => { const r = await post(path, { From: from, CallSid: 'CA1', ...(Digits ? { Digits } : {}) }); assert.equal(r.status, 200); path = /action="([^"]+)"/.exec(r.text)?.[1] ?? path; return (heard = r.text); }; return { step, press: (rx: RegExp) => { const said = [...heard.matchAll(/<Say[^>]*>([^<]*)<\/Say>/g)].map((m) => m[1]), line = said.find((x) => rx.test(x)); assert.ok(line, `${rx} not offered: ${said.join(' | ')}`); return step(/(\d)(?=\D*$)/.exec(line)![1]); }, over: () => heard.includes('<Hangup/>') && !heard.includes('<Gather') }; };
  return { tms, svc, post, live, sms, dial, close: async () => { server.closeAllConnections(); server.close(); await tms.stop(); config.phoneAuthToken = ''; } };
};
const booked = (c: Conversation) => c.status === 'resolved' && c.outcome === 'reattempt';

test('by SMS, in every language: a day, a yes, one booking', async () => {
  const w = await world();
  for (const [lang, yes] of [['en', 'yes'], ['hinglish', 'haan'], ['hi', 'हाँ'], ['ta', 'ஆம்']] as const) {
    const { c, awb, from } = await w.live('CUSTOMER_NOT_REACHABLE', lang); const a = await w.sms(from, evening[lang]); assert.match(a.text, /<Message>/, lang); assert.equal(c.status, 'confirming', lang);
    assert.match((await w.sms(from, yes)).text, /✅/, lang); assert.ok(booked(c), lang); assert.equal(w.tms.writes.filter((x) => x.awb === awb).length, 1, lang); assert.equal(c.messages.at(-1)!.via, 'sms');
  }
  await w.close();
});
test('on a basic phone, in every language: press for a day, a time and yes, and nothing private is read out', async () => {
  const w = await world(), YES = { en: /Yes,/, hinglish: /^Haan ke/, hi: /^हाँ के/, ta: /^ஆம் என்றால்/ };
  for (const lang of ['en', 'hinglish', 'hi', 'ta'] as const) {
    const { c, awb, from } = await w.live('CUSTOMER_NOT_REACHABLE', lang), s = w.svc.agent.shipmentOf(c), call = w.dial(from); let all = await call.step(); assert.match(all, new RegExp(`language="${{ en: 'en', hinglish: 'en', hi: 'hi', ta: 'ta' }[lang]}-IN"`));
    for (let i = 0; i < 4 && c.status !== 'confirming'; i++) all += await call.step('1'); assert.equal(c.status, 'confirming', lang);
    all += await call.press(YES[lang]); assert.ok(booked(c) && call.over(), `${lang}: ${c.status}`); assert.equal(w.tms.writes.filter((x) => x.awb === awb).length, 1);
    for (const secret of [s.customer.name.split(' ')[0], s.address.line1, s.address.pincode, doorWord(s)!.say[lang], doorWord(s)!.say.en]) assert.doesNotMatch(all, new RegExp(`(?<![\\d])${secret}(?![\\d])`), `${lang} said ${secret}`);
  }
  await w.close();
});
test('0 brings a person and 9 stops everything, by phone as on the page', async () => {
  const w = await world(), a = await w.live('COD_NOT_READY', 'hi'), b = await w.live('COD_NOT_READY', 'ta'), x = w.dial(a.from), y = w.dial(b.from);
  await x.step(); await x.step('0'); assert.equal(a.c.status, 'needs_human'); assert.ok(x.over()); assert.equal(a.c.lang, 'hi');
  await y.step(); await y.step('9'); assert.equal(b.c.status, 'opted_out'); assert.deepEqual(w.tms.writes.map((q) => q.action), ['opt-out']); assert.equal((await w.sms(b.from, 'hello')).text.includes('<Message>'), false, 'nothing after STOP');
  const c = await w.live('ADDRESS_ISSUE', 'en'); await w.sms(c.from, 'Flat 9, Hill Road, near City Mall, 400050'); await w.sms(c.from, 'STOP'); assert.equal(c.c.status, 'opted_out', 'STOP wins over a check by a person'); await w.close();
});
test('a number can be faked, so a return or a new address goes to a person and saves nothing', async () => {
  const w = await world();
  for (const [reason, ...says] of [['CUSTOMER_REFUSED', 'return it', 'yes'], ['ADDRESS_ISSUE', 'Flat 9, Hill Road, near City Mall, 400050', 'monday evening', 'yes', 'yes'], ['CUSTOMER_NOT_REACHABLE', 'cancel my order', 'yes', 'yes']]) {
    const { c, from } = await w.live(reason, 'en'); for (const t of says) await w.sms(from, t); assert.equal(c.status, 'needs_human', reason); assert.match(c.handoffReason!, /phone|return|cancel/i);
  }
  const d = await w.live('CUSTOMER_REFUSED', 'en'); await w.svc.agent.receive(d.c.id, 'return it'); assert.ok(d.c.pending?.rto); await w.sms(d.from, 'yes'); assert.equal(d.c.status, 'needs_human', 'a yes by SMS does not finish a return begun on the page');
  const e = await w.live('CUSTOMER_REFUSED', 'en'), call = w.dial(e.from); await call.step(); await call.press(/Return it/); assert.equal(e.c.status, 'needs_human');
  assert.deepEqual(w.tms.writes, []); await w.close();
});
test('an unsigned, altered or foreign request is refused before anything is read', async () => {
  const w = await world(), { c, from } = await w.live('COD_NOT_READY', 'en'), n = c.messages.length, form = { From: from, Body: 'yes', MessageSid: 'SM1' }, good = signature(TOKEN, config.publicUrl + '/api/phone/sms', form);
  assert.equal((await w.post('/api/phone/sms', form, 'wrong')).status, 403); assert.equal((await w.post('/api/phone/sms', { ...form, Body: 'STOP' }, TOKEN, good)).status, 403); assert.equal((await w.post('/api/phone/call', form, TOKEN, good)).status, 403); assert.equal((await w.post('/api/phone/sms', form, TOKEN, '')).status, 403);
  for (const From of ['+1' + from.slice(3), from.slice(3), '', 'anonymous']) assert.equal((await w.sms(From, 'yes')).text.includes('<Message>'), false, From);
  assert.match(await w.dial('+919999999999').step(), /cannot find/); assert.equal(c.messages.length, n); await w.close();
});
test('sent twice, pressed late or mistyped: nothing happens twice and nothing wrong is chosen', async () => {
  const w = await world(), { c, awb, from } = await w.live('CUSTOMER_NOT_REACHABLE', 'en');
  await Promise.all([w.sms(from, evening.en, 'SMa'), w.sms(from, evening.en, 'SMa')]); assert.equal(c.messages.filter((m) => m.from === 'customer').length, 1);
  await Promise.all([1, 2, 3].map(() => w.sms(from, 'yes', 'SMb'))); assert.equal(w.tms.writes.filter((x) => x.awb === awb).length, 1);
  const d = await w.live('CUSTOMER_NOT_REACHABLE', 'en'), call = w.dial(d.from); await call.step(); await w.svc.agent.receive(d.c.id, 'cancel it'); const n = d.c.messages.length; await call.step('1'); assert.equal(d.c.messages.length, n, 'the list changed on the page, so the old key is not used');
  const e = await w.live('CUSTOMER_NOT_REACHABLE', 'en'), again = w.dial(e.from); await again.step(); assert.match(await again.step('8'), /not in the list/); assert.equal(e.c.status, 'waiting'); await w.close();
});
test('when the TMS saves nothing, the caller hears that it is kept, and it is sent later, once', async () => {
  const w = await world(), { c, awb, from } = await w.live('CUSTOMER_NOT_REACHABLE', 'en'), call = w.dial(from); await call.step(); for (let i = 0; i < 4 && c.status !== 'confirming'; i++) await call.step('1');
  w.tms.chaos.down = true; assert.match(await call.press(/Yes,/), /saving it now/); assert.equal(c.status, 'syncing'); w.tms.chaos.down = false; for (const o of w.svc.store.all('outbox')) o.createdAt = '2026-01-01T00:00:00Z'; await w.svc.drainOutbox(); assert.ok(booked(c)); assert.equal(w.tms.writes.filter((x) => x.awb === awb).length, 1); await w.close();
});
test('too many messages in a minute: STOP still works, and the provider always gets an answer it can read', async () => {
  const w = await world();
  for (const [lang, word] of [['en', 'STOP'], ['hinglish', 'message band karo'], ['hi', 'मैसेज बंद करो'], ['ta', 'செய்தி அனுப்ப வேண்டாம்']] as const) {
    const { c, awb, from } = await w.live('CUSTOMER_NOT_REACHABLE', lang); for (let i = 0; i < 30; i++) assert.equal((await w.sms(from, '🙂')).status, 200);
    const n = c.messages.length, a = await w.sms(from, 'hello'), b = await w.sms(from, 'hello'); assert.deepEqual([a.status, b.status], [200, 200]); assert.match(a.text, /<Message>/); assert.ok(!b.text.includes('<Message>'), 'said once, not every time'); assert.equal(c.messages.length, n);
    assert.equal((await w.sms(from, word)).status, 200); assert.equal(c.status, 'opted_out', lang); assert.equal(w.tms.ships.get(awb)!.optedOut, true, lang);
  }
  const { c, from } = await w.live('CUSTOMER_NOT_REACHABLE', 'en'), call = w.dial(from), other = w.dial(from); await call.step(); for (let i = 0; i < 31; i++) await w.sms(from, '🙂'); await other.step(); assert.ok(other.over()); await call.step('9'); assert.equal(c.status, 'opted_out', 'the list is old and the minute is full, but 9 is STOP'); await w.close();
});
test('without the provider’s token both doors do not exist', async () => {
  config.phoneAuthToken = ''; const svc = new Service({ store: new Store({}), llm: null }), server = createApp(svc).listen(0); for (const p of ['sms', 'call']) assert.equal((await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/phone/${p}`, { method: 'POST' })).status, 404); server.closeAllConnections(); server.close();
});
test('our signature is the one Twilio\'s own libraries expect, and one changed key breaks it', () => {
  // The values of twilio-python's tests/unit/test_request_validator.py and twilio-node's spec/validation.spec.js.
  const url = 'https://mycompany.com/myapp.php?foo=1&bar=2', form = { CallSid: 'CA1234567890ABCDE', Caller: '+14158675309', Digits: '1234', From: '+14158675309', To: '+18005551212' }, theirs = 'RSOYDt4T1cUTdK1PDd93/VVr8B8=';
  assert.equal(signature('12345', url, form), theirs); assert.equal(signed('12345', url, form, theirs), true);
  assert.equal(signed('12345', url, { ...form, Digits: '1235' }, theirs), false); assert.equal(signed('', url, form, theirs), false);
});
