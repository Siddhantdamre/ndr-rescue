import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { config } from './config.ts';

export const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const hmac = (s: string) => createHmac('sha256', config.appSecret).update(s).digest('hex');

/** Phone numbers are never stored: a keyed hash for opt-out matching, last four digits for the desk. */
export const phoneHash = (phone: string) => hmac('phone:' + phone.replace(/\D/g, '').slice(-10)).slice(0, 24);

const ADDRESS_WORD = /\b(flat|house|h\.?\s?no|plot|door|apartments?|apt|nagar|road|rd|street|colony|sector|lane|cross|block|floor|building|bldg|society|layout|marg|gali|extension|phase|tower|villa|near|opposite|opp|behind|landmark)\b|के पास|के सामने|ke paas|ke pass|ke samne|அருகில்|எதிரில்|தெரு|நகர்|गली|मकान|नगर|सड़क/i;

/** Text that looks like it carries an address. */
export const looksLikeAddress = (text: string) => ADDRESS_WORD.test(text) || /\d{5,}/.test(text) || /\b[a-z]?-?\d+\s*[,/]/i.test(text);

const PHONE = /(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;
/** Text that looks like it carries an address once phone numbers are set aside. */
export const mayHoldAddress = (text: string) => looksLikeAddress(text.replace(PHONE, ' '));

/** Masks contact details before text reaches a model or a log line. */
export function maskPii(text: string, known: string[] = []): string {
  // Handles first: masking a name inside one would leave the rest of it readable.
  let out = text.normalize('NFC').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[EMAIL]').replace(/\b[\w.-]{2,}@[a-z]{2,}\b/gi, '[UPI_ID]');
  for (const k of known.flatMap((v) => [v, ...v.split(/\s+/)]).filter((v) => v.length > 2).sort((a, b) => b.length - a.length)) {
    out = out.replace(new RegExp(k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[NAME]');
  }
  return out
    .replace(PHONE, '[PHONE]')
    .replace(/[\d०-९௦-௯][\d०-९௦-௯\s-]{3,}[\d०-९௦-௯]/g, '[NUMBER]');
}

const SECRET = /\b(tms_|sk-ant-|Bearer\s+)[\w-]+/g;
type Fields = Record<string, string | number | boolean | null | undefined>;
/** The only logger in the project. Message text and addresses are never passed to it; masking is a second fence. */
export function log(event: string, fields: Fields = {}) {
  const line = JSON.stringify({ at: new Date().toISOString(), event, ...fields });
  console.log(line.replace(SECRET, '$1***').replace(/(?<![\w.:-])(?:\+?91)?[6-9]\d{9}\b/g, '[PHONE]'));
}

// Tenant keys must survive a restart (retries need them), so they are encrypted at rest.
const key = () => createHash('sha256').update('enc:' + config.appSecret).digest();
export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(), iv);
  const body = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
export function open(sealed: string): string {
  const raw = Buffer.from(sealed, 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}
