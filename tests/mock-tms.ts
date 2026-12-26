import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { istDate, weekday } from '../src/dates.ts';

export interface Chaos { error500?: number; loseResponse?: number; hang?: number; noNew?: boolean; noWrites?: boolean; noHistory?: boolean; refuse?: string; limit?: number; down?: boolean; loseNext?: number }
interface Ship { awb: string; ndr: Record<string, unknown>; status: string; open: boolean; next: { date: string; slot: string } | null; pay: string; optedOut: boolean; address: Record<string, unknown>; timeline: string[] }

/** Behaves like the sandbox as probed on 23 Dec 2026, plus the failures the brief warns about: errors, 429s and lost responses to writes that succeeded. */
export class MockTms {
  ships = new Map<string, Ship>(); idem = new Set<string>(); writes: { awb: string; action: string; key: string | null; body: Record<string, string> }[] = [];
  requests = 0; chaos: Chaos; base = ''; now: () => Date = () => new Date();
  private server!: Server; private windowStart = 0; private inWindow = 0;
  constructor(chaos: Chaos = {}) { this.chaos = chaos; }
  async start() {
    this.server = createServer(async (req, res) => {
      const chunks: Buffer[] = []; for await (const c of req) chunks.push(c as Buffer);
      const send = (code: number, body: unknown, headers = {}) => { res.writeHead(code, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
      const fail = (code: number, c: string) => send(code, { error: { code: c, message: c } });
      this.requests++;
      if (this.chaos.down) return void req.socket.destroy();
      if (this.chaos.limit) { const now = Date.now(); if (now - this.windowStart > 1000) { this.windowStart = now; this.inWindow = 0; } if (++this.inWindow > this.chaos.limit) return send(429, { error: { code: 'RATE_LIMITED', message: 'x' } }, { 'retry-after': '1' }); }
      if (Math.random() < (this.chaos.error500 ?? 0)) return fail(500, 'INTERNAL');
      const url = new URL(req.url!, 'http://x'), parts = url.pathname.split('/').filter(Boolean);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {};
      if (parts[1] === 'pincodes') return send(200, { pincode: parts[2], valid: /^\d{6}$/.test(parts[2]), serviceable: /^\d{6}$/.test(parts[2]) && !['999999', '560001', '799001'].includes(parts[2]) });
      if (parts[1] === 'sandbox' && parts[2] === 'ndr') { if (this.chaos.noNew) return fail(500, 'INTERNAL'); const awb = this.add(body.reason_code, body.language); return send(201, { ...this.ships.get(awb)!.ndr, status: 'open' }); }
      if (parts[1] === 'ndr') {
        const awb = url.searchParams.get('awb'), page = Number(url.searchParams.get('page') ?? 1);
        const all = [...this.ships.values()].filter((s) => (awb ? s.awb === awb : s.open)).map((s) => ({ ...s.ndr, status: s.open ? 'open' : 'closed' }));
        return send(200, { data: all.slice((page - 1) * 50, page * 50), page, per_page: 50, total: all.length, next_page: page * 50 < all.length ? page + 1 : null });
      }
      const s = this.ships.get(parts[2]);
      if (!s) return fail(404, 'NOT_FOUND');
      const state = () => ({ awb: s.awb, status: s.status, next_attempt: s.next, payment_mode: s.pay, payment_link: s.pay === 'COD' ? null : `https://pay.dellivery.example/${s.awb}`, opted_out: s.optedOut, address: s.address, timeline: s.timeline });
      if (req.method === 'GET' && this.chaos.noHistory) return fail(500, 'INTERNAL');
      if (req.method === 'GET') return send(200, state());
      if (this.chaos.noWrites || this.chaos.refuse === s.awb) return fail(500, 'INTERNAL');
      const action = parts[3], key = (req.headers['idempotency-key'] as string) ?? null;
      if (!(key && this.idem.has(key))) {
        if (s.optedOut) return fail(409, 'OPTED_OUT');
        if (action === 'reattempt') {
          const today = istDate(this.now()), max = istDate(this.now(), 3);
          if (body.date < today || body.date > max || weekday(body.date) === 0) return fail(422, 'BAD_DATE');
          if (!['morning', 'afternoon', 'evening'].includes(body.slot)) return fail(422, 'BAD_SLOT');
          s.next = { date: body.date, slot: body.slot }; s.status = 'REATTEMPT_SCHEDULED'; s.open = false;
        } else if (action === 'address') {
          if (!/^\d{6}$/.test(body.pincode)) return fail(422, 'BAD_PINCODE');
          if (['999999', '560001', '799001'].includes(body.pincode)) return fail(422, 'NOT_SERVICEABLE');
          s.address = body;
        } else if (action === 'payment-mode') s.pay = 'PREPAID_PENDING';
        else if (action === 'rto') { s.status = 'RTO_CONFIRMED'; s.open = false; s.next = null; }
        else if (action === 'opt-out') s.optedOut = true;
        s.timeline.push(action); this.writes.push({ awb: s.awb, action, key, body });
        if (key) this.idem.add(key);
        // The write has happened; the caller never hears about it.
        if ((this.chaos.loseNext ?? 0) > 0) { this.chaos.loseNext!--; return void req.socket.destroy(); }
        if (Math.random() < (this.chaos.loseResponse ?? 0)) return void req.socket.destroy();
        if (Math.random() < (this.chaos.hang ?? 0)) return void setTimeout(() => req.socket.destroy(), 1500);
      }
      return send(200, state());
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
    return this;
  }
  stop() { this.server.closeAllConnections(); return new Promise<void>((r) => this.server.close(() => r())); }
  add(reason_code: string, language: string | null = 'en', extra: Record<string, unknown> = {}) {
    const awb = 'DLVT' + randomUUID().slice(0, 8).toUpperCase();
    const address = { line1: '108, Civil Lines', city: 'Mumbai', pincode: '400013' };
    const ndr = { ndr_id: 'N' + awb, awb, brand: 'Wakefit', reason_code, courier_remark: 'x', attempt_no: 1, attempted_at: new Date().toISOString(), payment_mode: 'COD', cod_amount: 399, customer: { name: 'Kavya Sharma', phone: '9167021521', preferred_language: language }, address, items: [{ name: 'Kurta', qty: 1 }], ...extra };
    this.ships.set(awb, { awb, ndr, status: 'NDR', open: true, next: null, pay: 'COD', optedOut: false, address, timeline: [] });
    return awb;
  }
}

/** An evening that can be booked, in the customer's words. Nothing is delivered on a Sunday, so on a Saturday they ask for Monday. */
export const evening = new Date(Date.now() + 5.5 * 3_600_000).getUTCDay() === 6
  ? { en: 'Monday evening', hinglish: 'somvaar shaam', hi: 'सोमवार शाम', ta: 'திங்கட்கிழமை மாலை' }
  : { en: 'tomorrow evening', hinglish: 'kal shaam', hi: 'कल शाम', ta: 'நாளை மாலை' };
