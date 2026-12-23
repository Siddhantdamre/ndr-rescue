import { istDate, checkDate } from '../src/dates.ts';
import { createSandboxTenant, TmsClient } from '../src/tms.ts';

/** Black-box check of a running deployment: plays customers through the public test hooks, then reads the real TMS sandbox. */
const log = console.log; console.log = (...a) => { if (!String(a[0]).startsWith('{"at"')) log(...a); };
const base = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '');
const now = new Date();
const day = [1, 2, 3].find((o) => !checkDate(istDate(now, o), undefined, now))!;
const words = { en: ['', 'tomorrow', 'day after tomorrow'], hinglish: ['', 'kal', 'parso'], hi: ['', 'कल', 'परसों'], ta: ['', 'நாளை', 'நாளை மறுநாள்'] };
type Lang = keyof typeof words;
const S = [
  ['en', 'CUSTOMER_NOT_REACHABLE', [`Please come ${words.en[day]} evening`, 'Yes, correct'], { slot: 'evening' }],
  ['hinglish', 'FUTURE_DELIVERY_REQUESTED', [`${words.hinglish[day]} subah bhej do`, 'Haan sahi hai'], { slot: 'morning' }],
  ['hi', 'CUSTOMER_NOT_REACHABLE', [`${words.hi[day]} दोपहर को आ जाइए`, 'हाँ, सही है'], { slot: 'afternoon' }],
  ['ta', 'CUSTOMER_NOT_REACHABLE', [`${words.ta[day]} மாலை வாருங்கள்`, 'ஆம், சரி'], { slot: 'evening' }],
  ['en', 'ADDRESS_ISSUE', ['Flat 302, Shanti Apartments, near SBI ATM, 40002', 'Sorry, 400021', 'Yes'], { pincode: '400021' }],
  ['ta', 'COD_NOT_READY', ['ஆன்லைனில் செலுத்தலாமா?', 'ஆம்'], { pay: 'PREPAID_PENDING' }],
  ['hinglish', 'CUSTOMER_REFUSED', ['Maine order hi nahi kiya', 'Haan'], { status: 'RTO_CONFIRMED' }],
  ['en', 'CUSTOMER_NOT_REACHABLE', ['STOP', 'hello?'], { optedOut: true }],
  ['hi', 'COD_NOT_READY', ['छूट दो तो ले लूँगा।'], { status: 'NDR' }],
] as [Lang, string, string[], { slot?: string; pincode?: string; pay?: string; status?: string; optedOut?: boolean }][];
const post = async (path: string, body: unknown) => { const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${path} ${r.status} ${await r.text()}`); return r.json(); };

let failed = 0;
// Three keys side by side: each has its own 30-a-minute limit, so the check finishes quickly without crowding one tenant.
await Promise.all([0, 1, 2].map(async (lane) => {
  const key = await createSandboxTenant('ndr-rescue-check'), tms = new TmsClient(key);
  for (const [lang, reason, turns, want] of S.filter((_, i) => i % 3 === lane)) {
    const t = Date.now();
    try {
      const { awb } = await tms.sandboxNdr({ reason_code: reason, language: lang, customer_name: 'Test Customer' });
      const c = await post('/api/eval/conversations', { awb, tms_api_key: key });
      let last: { messages: { text: string }[] } = { messages: [] };
      for (const text of turns) last = await post(`/api/eval/conversations/${c.conversation_id}/messages`, { text });
      const s = await tms.shipment(awb), events = (s.timeline ?? []).map((e) => e.event), bad: string[] = [];
      if (want.slot && (s.next_attempt?.date !== istDate(now, day) || s.next_attempt?.slot !== want.slot)) bad.push('booking ' + JSON.stringify(s.next_attempt));
      if (want.slot && events.filter((e) => e === 'REATTEMPT_SCHEDULED').length !== 1) bad.push('double booking');
      if (want.pincode && s.address.pincode !== want.pincode) bad.push('address ' + s.address.pincode);
      if (want.pay && s.payment_mode !== want.pay) bad.push(s.payment_mode);
      if (want.status && s.status !== want.status) bad.push(s.status);
      if (want.optedOut && (!s.opted_out || last.messages.length)) bad.push('opt-out');
      if (bad.length) failed++;
      log(bad.length ? 'FAIL' : 'ok  ', lang.padEnd(8), reason.padEnd(26), `${((Date.now() - t) / 1000).toFixed(1)}s`, events.slice(1).join(','), bad.join('; '));
    } catch (e) { failed++; log('FAIL', lang, reason, (e as Error).message); }
  }
}));
log(failed ? `${failed} failed` : 'All sandbox checks passed');
process.exit(failed ? 1 : 0);
