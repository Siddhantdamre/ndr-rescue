import { config } from './config.ts';
import { log } from './privacy.ts';

export class TmsError extends Error {
  status: number; code: string;
  /** transient: the write may or may not have landed; keep the same idempotency key and try again later. */
  transient: boolean;
  constructor(status: number, code: string, message: string, transient: boolean) { super(message); this.status = status; this.code = code; this.transient = transient; }
}

export interface RawNdr {
  ndr_id: string; awb: string; brand: string; reason_code: string; courier_remark: string; attempt_no: number; attempted_at: string;
  payment_mode: string; cod_amount: number; customer: { name: string; phone: string; preferred_language: string | null };
  address: { line1: string; landmark?: string; city: string; pincode: string }; items: { name: string; qty: number }[]; status?: string;
}
export interface TmsState { awb: string; status: string; next_attempt: { date: string; slot: string } | null; payment_mode: string; payment_link?: string | null; opted_out: boolean; address: { line1: string; landmark?: string; city: string; pincode: string }; timeline?: { at: string; event: string; detail: string }[] }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 30 requests a minute per key. Background polling may only use part of it, so a waiting customer always has room. */
class Limiter {
  private sent: number[] = [];
  private pausedUntil = 0;
  private limit: number; private windowMs: number;
  constructor(limit: number, windowMs: number) { this.limit = limit; this.windowMs = windowMs; }
  pause(ms: number) { this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms); }
  async take(background: boolean, deadline: number) {
    const cap = background ? Math.floor(this.limit * 0.6) : this.limit;
    for (;;) {
      const now = Date.now();
      this.sent = this.sent.filter((t) => t > now - this.windowMs);
      let wait = this.pausedUntil - now;
      if (this.sent.length >= cap) wait = Math.max(wait, this.sent[this.sent.length - cap] + this.windowMs - now);
      if (wait <= 0) { this.sent.push(now); return; }
      if (now + wait > deadline) throw new TmsError(429, 'LOCAL_RATE_LIMIT', 'No TMS capacity before the deadline', true);
      await sleep(wait + 5);
    }
  }
}

export const tmsStats = { requests: 0, retries: 0, serverErrors: 0, rateLimited: 0, networkErrors: 0 };

const HURRY_MS = 5_000;
/** Somebody pressed the demo button. After this long they get a practice delivery instead. */
const DEMO_MS = 4_000;
export interface TmsOptions { base?: string; limit?: number; windowMs?: number; timeoutMs?: number; maxAttempts?: number; backoffMs?: number; deadlineMs?: number }
interface Call { /** Give up after this many ms. */ within?: number; body?: unknown; idem?: string; background?: boolean; /** One try only, for a caller that comes back later by itself. */ once?: boolean }

export class TmsClient {
  private limiter: Limiter;
  private key: string;
  private o: Required<TmsOptions>;
  /** Somebody is looking at the screen, so a call may take this long and no longer. What is not done by then is finished in the background. */
  hurry = false;
  /** Calls that failed on every try, one after the other. In a known outage one try is enough: more would only keep people waiting. */
  private down = new Map<string, { times: number; at: number; since: number }>();
  constructor(key: string, options: TmsOptions = {}) {
    this.key = key;
    this.o = { base: config.tmsBase, limit: 29, windowMs: 60_000, timeoutMs: 8_000, maxAttempts: 6, backoffMs: 250, deadlineMs: 70_000, ...options };
    this.limiter = new Limiter(this.o.limit, this.o.windowMs);
  }

  /** Did the last call of this kind fail on every try, not long ago? */
  failing(kind: 'create' | 'write') { const bad = this.down.get(kind); return !!bad && Date.now() - bad.at < 600_000; }

  /** Since when nothing new, or nothing booked, can be saved. Null while all is well. */
  get brokenSince(): string | null { const at = (['create', 'write'] as const).filter((k) => this.failing(k)).map((k) => this.down.get(k)!.since); return at.length ? new Date(Math.min(...at)).toISOString() : null; }

  private async request<T>(method: string, path: string, call: Call = {}): Promise<T> {
    const deadline = Date.now() + (call.within ?? (call.background ? 300_000 : this.hurry ? Math.min(HURRY_MS, this.o.deadlineMs) : this.o.deadlineMs));
    let last = new TmsError(0, 'UNREACHABLE', 'TMS did not answer', true); const kind = method === 'GET' ? '' : path.startsWith('/v1/sandbox') ? 'create' : 'write', bad = this.down.get(kind);
    const most = call.once || (this.hurry && kind && bad && bad.times >= 2 && Date.now() - bad.at < 180_000) ? 1 : this.o.maxAttempts;
    for (let attempt = 1; attempt <= most; attempt++) {
      await this.limiter.take(!!call.background || !!call.once, deadline); // saves that wait for the TMS leave room for the people who are here now
      tmsStats.requests++;
      let wait = Math.min(4_000, this.o.backoffMs * 2 ** (attempt - 1)) * (0.5 + Math.random() / 2);
      try {
        const res = await fetch(this.o.base + path, {
          method, signal: AbortSignal.timeout(Math.min(this.o.timeoutMs, Math.max(1000, deadline - Date.now()))),
          headers: { authorization: `Bearer ${this.key}`, 'content-type': 'application/json', ...(call.idem ? { 'idempotency-key': call.idem } : {}) },
          body: call.body === undefined ? undefined : JSON.stringify(call.body),
        });
        const text = await res.text();
        if (res.ok) { const answer = JSON.parse(text) as T; this.down.delete(kind); return answer; } // a truncated body throws and is retried like a lost response
        let err: { code?: string; message?: string } = {};
        try { err = JSON.parse(text).error ?? {}; } catch { /* non-JSON error page */ }
        if (res.status === 429) {
          tmsStats.rateLimited++;
          wait = (Number(res.headers.get('retry-after')) || 5) * 1000 + 100;
          this.limiter.pause(wait);
        } else if (res.status >= 500 || res.status === 408) tmsStats.serverErrors++;
        else throw new TmsError(res.status, err.code || 'HTTP_' + res.status, err.message || 'Rejected by TMS', false);
        last = new TmsError(res.status, err.code || 'HTTP_' + res.status, err.message || 'TMS error', true);
      } catch (e) {
        if (e instanceof TmsError) throw e;
        tmsStats.networkErrors++;
        last = new TmsError(0, 'NO_RESPONSE', (e as Error).message, true);
      }
      if (attempt === most || Date.now() + wait > deadline) break;
      tmsStats.retries++;
      log('tms.retry', { method, path: path.split('?')[0], attempt, code: last.code, waitMs: Math.round(wait) });
      await sleep(wait);
    }
    if (kind) { const was = this.down.get(kind); this.down.set(kind, { times: (was?.times ?? 0) + 1, at: Date.now(), since: was?.since ?? Date.now() }); }
    throw last;
  }

  async ndrByAwb(awb: string, background = false): Promise<RawNdr | null> {
    const r = await this.request<{ data: RawNdr[] }>('GET', `/v1/ndr?awb=${encodeURIComponent(awb)}`, { background });
    return r.data?.find((n) => n?.awb === awb) ?? null;
  }
  /** Walks pages from `page` until next_page is null. */
  async *openNdrs(page = 1): AsyncGenerator<{ data: RawNdr[]; page: number; total: number }> {
    for (let p: number | null = page; p; ) {
      const r: { data: RawNdr[]; total: number; next_page: number | null } = await this.request('GET', `/v1/ndr?status=open&page=${p}&per_page=50`, { background: true });
      yield { data: r.data ?? [], page: p, total: r.total ?? 0 };
      p = r.next_page && r.next_page > p ? r.next_page : null; // a page that points back at itself would never end
    }
  }
  /** With `within`, it gives up after that many ms and leaves room for the people who are here now. */
  shipment(awb: string, once = false, within?: number) { return this.request<TmsState>('GET', `/v1/shipments/${encodeURIComponent(awb)}`, { once, within, background: !!within }); }
  pincode(pin: string) { return this.request<{ valid: boolean; serviceable: boolean }>('GET', `/v1/pincodes/${encodeURIComponent(pin)}`); }
  write(awb: string, action: string, body: unknown, idem: string, once = false) { return this.request<TmsState>('POST', `/v1/shipments/${encodeURIComponent(awb)}/${action}`, { body, idem, once }); }
  registerWebhook(url: string) { return this.request('POST', '/v1/webhooks', { body: { url }, background: true }); }
  sandboxNdr(body: { reason_code: string; language: string; customer_name: string }) { return this.request<RawNdr>('POST', '/v1/sandbox/ndr', { body, within: DEMO_MS }); }
}

export async function createSandboxTenant(name: string): Promise<string> {
  for (let i = 0; ; i++) {
    const res = await fetch(config.tmsBase + '/v1/sandbox/tenants', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name }), signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (res?.ok) return ((await res.json()) as { api_key: string }).api_key;
    if (i >= 5) throw new Error('Could not create a TMS sandbox key');
    await sleep(500 * 2 ** i);
  }
}
