import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from './config.ts';
import { log } from './privacy.ts';
import type { Service } from './service.ts';
import type { Conversation } from './types.ts';

/**
 * One door for every other messaging service. Whoever runs WhatsApp, Telegram, SMS, email or a shop's own app sends the
 * customer's words here and gets the answers back; messages the agent or the desk starts go out to CHANNEL_WEBHOOK_URL.
 * The same agent decides everywhere, so no channel can do more, or less, than the chat page. Both directions are signed.
 */
export const sign = (secret: string, at: string, body: string) => 'sha256=' + createHmac('sha256', secret).update(`${at}.${body}`).digest('hex');
/** Five minutes of leeway: a copied request is useless soon after. */
export function signed(secret: string, at: string, body: string, given: string, now = Date.now()): boolean {
  if (!secret || !/^\d{10}$/.test(at) || Math.abs(now / 1000 - Number(at)) > 300) return false;
  const a = Buffer.from(sign(secret, at, body)), b = Buffer.from(given); return a.length === b.length && timingSafeEqual(a, b);
}
const KEEP_SEEN = 50;

export class Channels {
  private readonly svc: Service; private readonly ask: typeof fetch; private answering = new Map<string, number>(); private reading = new Map<string, Promise<unknown>>();
  constructor(svc: Service, ask: typeof fetch = fetch) { this.svc = svc; this.ask = ask; }

  /** Everything written to the customer that this channel has not been given yet. */
  private unsent(c: Conversation, from = c.channel?.sent ?? 0) { return c.messages.slice(from).filter((m) => m.from !== 'customer').map((m) => ({ id: m.id, from: m.from, text: m.text })); }
  private view(c: Conversation, again = false) {
    // A repeated message means that our answer was lost, so it is given again, with the same ids.
    const from = again ? c.messages.findLastIndex((m) => m.from === 'customer') + 1 : (c.channel?.sent ?? 0), messages = this.unsent(c, from); c.channel!.sent = c.messages.length; this.svc.store.save('conversation', c.id, c);
    return { conversation_id: c.id, chat_url: `${config.publicUrl}/c/${c.token}`, status: c.status, messages, choices: this.svc.agent.choices(c) };
  }
  private find(awb: string): Conversation | null {
    const s = this.svc.store.get('shipment', `${this.svc.liveTenant}:${awb}`); if (!s) return null;
    return (s.conversationId && this.svc.store.get('conversation', s.conversationId)) || (s.open ? this.svc.contact(s) : null);
  }
  /** Opens the chat of a failed delivery, or takes in one message. Null when we know no such delivery. */
  async take(name: string, awb: string, text?: string, messageId?: string) {
    const c = this.find(awb); if (!c) return null;
    c.channel = { name, sent: c.channel?.sent ?? 0, seen: c.channel?.seen ?? [] };
    // Messaging services send the same message again when an answer is slow. It must not be answered, or book, twice.
    const again = !!messageId && c.channel.seen.includes(messageId), key = `${c.id} ${messageId}`;
    // The repeat can arrive while the first is still being answered. It waits, so that it carries the answer and not an empty list.
    if (again) await this.reading.get(key)?.catch(() => {});
    if (text !== undefined && !again) {
      if (messageId) c.channel.seen = [...c.channel.seen, messageId].slice(-KEEP_SEEN);
      this.answering.set(c.id, (this.answering.get(c.id) ?? 0) + 1); // the replies go back in this answer, not through the webhook as well
      const work = this.svc.agent.receive(c.id, text); if (messageId) this.reading.set(key, work);
      try { await work; }
      catch (e) { if (messageId) c.channel.seen = c.channel.seen.filter((x) => x !== messageId); throw e; }
      finally { this.reading.delete(key); const n = this.answering.get(c.id)! - 1; if (n) this.answering.set(c.id, n); else this.answering.delete(c.id); }
    }
    const out = this.view(c, again); await this.svc.store.flush(); return out;
  }
  /** Sends out reminders, calls and what the desk wrote. A failed one is tried again; each message has an id, so the other side can drop a repeat. */
  async deliver(url = config.channelWebhook, secret = config.channelSecret) {
    for (const c of this.svc.store.all('conversation')) {
      if (!c.channel || c.channel.sent >= c.messages.length || this.answering.has(c.id)) continue;
      const upTo = c.messages.length, messages = this.unsent(c);
      if (messages.length) try {
        const body = JSON.stringify({ channel: c.channel.name, awb: this.svc.agent.shipmentOf(c).awb, conversation_id: c.id, messages }), at = String(Math.floor(Date.now() / 1000));
        const r = await this.ask(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-timestamp': at, 'x-signature': sign(secret, at, body) }, body, signal: AbortSignal.timeout(10_000), redirect: 'error' });
        await r.body?.cancel(); if (!r.ok) throw new Error(`HTTP ${r.status}`);
      } catch (e) { log('channel.not_delivered', { channel: c.channel.name, message: (e as Error).message }); continue; }
      c.channel.sent = Math.max(c.channel.sent, upTo); this.svc.store.save('conversation', c.id, c);
    }
  }
}
