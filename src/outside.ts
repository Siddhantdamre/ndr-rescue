import { HOURS } from '../public/handy.js';
import { istDate } from './dates.ts';
import { locate } from './geo.ts';
import { log } from './privacy.ts';
import type { Address, Booking, Lang } from './types.ts';

/**
 * What is going on outside: the weather for each delivery slot (Open-Meteo, or MET Norway while that one refuses us; both CC BY 4.0) and official disaster alerts (NDMA Sachet).
 * It is read all the time in the background and only ever informs: no booking is changed, and with both services down everything else works the same.
 * The weather services get the corner of an 11 km square, never an address, a pincode or a person. NDMA gets nothing at all.
 */
export type Danger = 'storm' | 'rain' | 'fog' | 'wind' | 'heat';
export interface Hour { rain: number; code: number; gust: number; temp: number; sight: number }
export interface Alert { id: string; city: string; event: string; severity: string; text: string; by: string; until: string; url: string }

const WEATHER = 'https://api.open-meteo.com/v1/forecast', SECOND = 'https://api.met.no/weatherapi/locationforecast/2.0/compact', ALERTS = 'https://sachet.ndma.gov.in/cap_public_website/';
const MINUTE = 60_000, FRESH = 20 * MINUTE, USABLE = 6 * 60 * MINUTE, FORGET = 2 * 60 * MINUTE;
const HOURLY = 60 * MINUTE, AT_ONCE = 10; // the second service answers one area at a time
const MOST_AREAS = 80, WAIT_MS = 12_000; // 80 areas every 20 minutes stay under the 10,000 free readings a day
const LOCAL: Record<string, string[]> = { Delhi: ['दिल्ली'], Gurugram: ['Gurgaon', 'गुरुग्राम'], Mumbai: ['मुंबई'], Bengaluru: ['Bangalore', 'ಬೆಂಗಳೂರು'], Hyderabad: ['హైదరాబాద్'], Chennai: ['சென்னை'], Pune: ['पुणे'], Jaipur: ['जयपुर'], Lucknow: ['लखनऊ'], Patna: ['पटना'], Coimbatore: ['கோயம்புத்தூர்', 'கோவை'], Kolkata: ['কলকাতা'], Ahmedabad: ['Ahmadabad', 'અમદાવાદ'] };
const letters = '\\p{L}\\p{M}', escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Whole words only, so an alert for "Punekar" is not one for Pune. */
export const names = (city: string, text: string) => [city, ...(LOCAL[city] ?? [])].some((n) => new RegExp(`(?<![${letters}])${escape(n)}(?![${letters}])`, 'iu').test(text));

const corner = (a: Pick<Address, 'city' | 'pincode'>) => { const at = locate(a); return at && `${at.lat.toFixed(1)},${at.lon.toFixed(1)}`; };
/** The worst thing expected in these hours, or null. The limits follow the India Meteorological Department's classes where it has them. */
export function danger(hours: Hour[]): Danger | null {
  const top = (f: (h: Hour) => number) => Math.max(...hours.map(f)), sum = hours.reduce((n, h) => n + h.rain, 0);
  if (!hours.length) return null;
  if (top((h) => h.code) >= 95) return 'storm';
  if (top((h) => h.rain) >= 7.5 || sum >= 15) return 'rain';
  if (hours.filter((h) => h.sight < 200).length >= 2) return 'fog';
  if (top((h) => h.gust) >= 62) return 'wind';
  return top((h) => h.temp) >= 42 ? 'heat' : null;
}
/** One answer of Open-Meteo, by hour. An hour with a hole in it is left out rather than guessed. */
export function readWeather(one: unknown): Map<string, Hour> {
  const h = (one as { hourly?: Record<string, unknown[]> })?.hourly, out = new Map<string, Hour>();
  if (!Array.isArray(h?.time)) throw new Error('unexpected answer');
  h.time.forEach((t, i) => {
    const n = (k: string) => { const v = h[k]?.[i]; return typeof v === 'number' && Number.isFinite(v) ? v : NaN; };
    const x = { rain: n('precipitation'), code: n('weather_code'), gust: n('wind_gusts_10m'), temp: n('temperature_2m'), sight: h.visibility?.[i] == null ? Infinity : n('visibility') };
    if (typeof t === 'string' && !Object.values(x).some(Number.isNaN)) out.set(t.slice(0, 13), x);
  });
  return out;
}
/**
 * One answer of MET Norway, in the same hours. It is hourly for about two days, then by six hours, whose rain is spread evenly.
 * For India it gives no gusts and no visibility: steady wind stands in for gusts, and it never warns of fog.
 */
export function readSecond(one: unknown): Map<string, Hour> {
  const series = (one as { properties?: { timeseries?: unknown[] } })?.properties?.timeseries, out = new Map<string, Hour>();
  if (!Array.isArray(series)) throw new Error('unexpected answer');
  type Block = { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number } };
  for (const x of series as { time?: string; data?: { instant?: { details?: { air_temperature?: number; wind_speed?: number } }; next_1_hours?: Block; next_6_hours?: Block } }[]) {
    const start = Date.parse(x?.time ?? ''), at = x?.data?.instant?.details, n = x?.data?.next_1_hours ? 1 : 6, block = x?.data?.next_1_hours ?? x?.data?.next_6_hours, mm = block?.details?.precipitation_amount;
    if (Number.isNaN(start) || !Number.isFinite(mm) || !Number.isFinite(at?.air_temperature) || !Number.isFinite(at?.wind_speed)) continue;
    const hour: Hour = { rain: mm! / n, code: block!.summary?.symbol_code?.includes('thunder') ? 95 : 0, gust: at!.wind_speed! * 3.6, temp: at!.air_temperature!, sight: Infinity };
    for (let i = 0; i < n; i++) { const k = new Date(start + (i * 60 + 330) * MINUTE).toISOString().slice(0, 13); if (n === 1 || !out.has(k)) out.set(k, hour); }
  }
  if (!out.size) throw new Error('unexpected answer'); return out;
}
const plain = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const between = (s: string, from: string, to: string) => { const a = s.indexOf(from), b = a < 0 ? -1 : s.indexOf(to, a); return b < 0 ? null : s.slice(a + from.length, b); };
/** Reads at most this much. A service that sends without end must not fill our memory. */
async function body(r: Response, most: number): Promise<string> {
  const parts: Uint8Array[] = []; let size = 0;
  if (r.body) for await (const x of r.body as unknown as AsyncIterable<Uint8Array>) { parts.push(x); if ((size += x.length) >= most) break; } // leaving the loop ends the download
  return Buffer.concat(parts).toString('utf8').slice(0, most);
}
/** The list of alerts. NDMA serves it as a page or as RSS, depending on who asks, so both are read. */
export function readAlertList(text: string): { id: string; text: string }[] {
  const out = new Map<string, string>();
  // Cut at the tags, not searched with one long pattern: on a broken page that would take minutes and nobody else would be answered.
  for (const part of text.split('<a ').slice(1)) { const open = part.indexOf('>'), end = part.indexOf('</a>'), id = open >= 0 && end > open ? /identifier=(\d{6,30})/.exec(part.slice(0, Math.min(open, 1000)))?.[1] : null; if (id) out.set(id, plain(part.slice(open + 1, end))); }
  for (const part of text.split('<item>').slice(1)) { const item = part.slice(0, 20_000), id = /identifier=(\d{6,30})/.exec(item)?.[1], title = between(item, '<title>', '</title>'); if (id && title && part.includes('</item>')) out.set(id, plain(title)); }
  return [...out].map(([id, t]) => ({ id, text: t }));
}
/** One alert in the Common Alerting Protocol. Tests, drills and cancelled alerts count as none. */
export function readAlert(id: string, city: string, xml: string): Alert | null {
  const tag = (n: string) => plain((between(xml, `<${n}>`, `</${n}>`) ?? between(xml, `<cap:${n}>`, `</cap:${n}>`) ?? '').slice(0, 5000)).slice(0, 600);
  const until = Date.parse(tag('expires')); if (Number.isNaN(until) || tag('status') !== 'Actual' || tag('msgType') === 'Cancel') return null;
  return { id, city, event: tag('event') || 'Alert', severity: tag('severity'), text: tag('headline'), by: tag('sender'), until: new Date(until).toISOString(), url: `${ALERTS}FetchXMLFile?identifier=${id}` };
}

const SAY: Record<Danger, Record<Lang, string>> = {
  storm: { en: '⛈️ A thunderstorm is likely at that time.', hinglish: '⛈️ Us time aandhi-toofan aur baarish ho sakti hai.', hi: '⛈️ उस समय आँधी-तूफ़ान और बारिश हो सकती है।', ta: '⛈️ அந்த நேரத்தில் இடியுடன் மழை பெய்யலாம்.' },
  rain: { en: '🌧️ Heavy rain is likely at that time.', hinglish: '🌧️ Us time tez baarish ho sakti hai.', hi: '🌧️ उस समय तेज़ बारिश हो सकती है।', ta: '🌧️ அந்த நேரத்தில் கனமழை பெய்யலாம்.' },
  fog: { en: '🌫️ Thick fog is likely at that time.', hinglish: '🌫️ Us time ghana kohra ho sakta hai.', hi: '🌫️ उस समय घना कोहरा हो सकता है।', ta: '🌫️ அந்த நேரத்தில் அடர்ந்த மூடுபனி இருக்கலாம்.' },
  wind: { en: '💨 Very strong wind is likely at that time.', hinglish: '💨 Us time bahut tez hawa chal sakti hai.', hi: '💨 उस समय बहुत तेज़ हवा चल सकती है।', ta: '💨 அந்த நேரத்தில் பலத்த காற்று வீசலாம்.' },
  heat: { en: '🌡️ It will be very hot at that time.', hinglish: '🌡️ Us time bahut garmi hogi.', hi: '🌡️ उस समय बहुत गर्मी होगी।', ta: '🌡️ அந்த நேரத்தில் கடும் வெயில் இருக்கும்.' },
};
const THEN: Record<Lang, string> = { en: 'The courier may be late. You can choose another time in this chat.', hinglish: 'Courier ko der ho sakti hai. Aap isi chat mein doosra time chun sakte hain.', hi: 'कूरियर को देर हो सकती है। आप इसी चैट में दूसरा समय चुन सकते हैं।', ta: 'கூரியர் தாமதமாகலாம். இந்த சாட்டிலேயே வேறு நேரத்தைத் தேர்வு செய்யலாம்.' };
export const warn = (d: Danger, lang: Lang) => `${SAY[d][lang]} ${THEN[lang]}`;

interface Source { at: string | null; error: string | null }
export class Outside {
  private areas = new Map<string, { asked: number; at: number; next: number; hours: Map<string, Hour> }>();
  private seen = new Map<string, Alert | null>();
  alerts: Alert[] = []; readonly weather: Source & { by: string | null } = { at: null, error: null, by: null }; readonly official: Source & { read: number } = { at: null, error: null, read: 0 };
  onNews: () => void = () => {};
  private readonly ask: typeof fetch; private readonly now: () => number;
  constructor(ask: typeof fetch = fetch, now = () => Date.now()) { this.ask = ask; this.now = now; }
  get watching() { return this.areas.size; }

  /** Keeps the weather of this area up to date from now on. */
  watch(a: Pick<Address, 'city' | 'pincode'>) {
    const k = corner(a); if (!k) return null;
    const area = this.areas.get(k); if (area) { area.asked = this.now(); return area; }
    if (this.areas.size >= MOST_AREAS) return null;
    const fresh = { asked: this.now(), at: 0, next: 0, hours: new Map<string, Hour>() }; this.areas.set(k, fresh); return fresh;
  }
  /** What to expect outside during a slot. Null means nothing special, or not known: an old forecast is not used. */
  danger(a: Pick<Address, 'city' | 'pincode'>, b: Booking): Danger | null {
    const area = this.watch(a), now = this.now(); if (!area || now - area.at > USABLE) return null;
    const [from, to] = HOURS[b.slot], today = istDate(new Date(now)), hour = new Date(now + 5.5 * 60 * MINUTE).getUTCHours(), out: Hour[] = [];
    if (b.date < today) return null;
    for (let h = from; h < to; h++) { const x = area.hours.get(`${b.date}T${String(h).padStart(2, '0')}`); if (x && (b.date > today || h >= hour)) out.push(x); }
    return danger(out);
  }

  private rest = { first: { until: 0, times: 0 }, second: { until: 0, times: 0 } };
  /** One try, unless this service is resting. After a failure it rests a minute, then two, up to a quarter of an hour: asking a busy service every 30 seconds keeps it busy. */
  private async attempt(which: 'first' | 'second', by: string, read: () => Promise<void>): Promise<boolean> {
    const now = this.now(), rest = this.rest[which]; if (now < rest.until) return false;
    try { await read(); this.rest[which] = { until: 0, times: 0 }; Object.assign(this.weather, { at: new Date(now).toISOString(), error: null, by }); this.onNews(); return true; }
    catch (e) { this.rest[which] = { until: now + Math.min(15, 2 ** rest.times) * MINUTE, times: rest.times + 1 }; this.weather.error = `${by}: ${(e as Error).message}`; log('outside.failed', { what: by, message: (e as Error).message }); return false; }
  }
  /** Reads the weather of areas that are new or due: from the first service, and from the second while the first refuses. */
  async readWeather() {
    const now = this.now(); for (const [k, a] of this.areas) if (now - a.asked > FORGET) this.areas.delete(k);
    const due = [...this.areas].filter(([, a]) => now >= a.next).slice(0, 40); if (!due.length) return;
    if (await this.attempt('first', 'Open-Meteo', async () => {
      const q = new URLSearchParams({ latitude: due.map(([k]) => k.split(',')[0]).join(','), longitude: due.map(([k]) => k.split(',')[1]).join(','), hourly: 'precipitation,weather_code,wind_gusts_10m,temperature_2m,visibility', timezone: 'Asia/Kolkata', forecast_days: '5' });
      const answer = JSON.parse(await body(await this.get(`${WEATHER}?${q}`), 5_000_000)) as unknown, list = Array.isArray(answer) ? answer : [answer];
      if (list.length !== due.length) throw new Error('unexpected answer');
      const read = list.map(readWeather); due.forEach(([, a], i) => { a.hours = read[i]; a.at = now; a.next = now + FRESH; });
    })) return;
    await this.attempt('second', 'MET Norway', async () => {
      for (const [k, a] of due.slice(0, AT_ONCE)) { const [lat, lon] = k.split(','); a.hours = readSecond(JSON.parse(await body(await this.get(`${SECOND}?lat=${lat}&lon=${lon}`), 1_000_000))); a.at = now; a.next = now + HOURLY; }
    });
  }
  /** Reads the official alerts and keeps those that name one of these cities and are still in force. */
  async readAlerts(cities: string[]) {
    try {
      const list = readAlertList(await body(await this.get(ALERTS + 'rss/rss_india.xml'), 3_000_000)).sort((a, b) => b.id.localeCompare(a.id)), now = this.now(), found: Alert[] = [];
      let asked = 0;
      for (const item of list) {
        const city = cities.filter((c) => names(c, item.text)).join(', '); if (!city) continue;
        if (!this.seen.has(item.id)) {
          if (asked++ >= 10) continue; // the rest comes with the next reading
          try { this.seen.set(item.id, readAlert(item.id, city, await body(await this.get(`${ALERTS}FetchXMLFile?identifier=${item.id}`), 500_000))); } catch { continue; }
        }
        const a = this.seen.get(item.id); if (a && Date.parse(a.until) > now) found.push({ ...a, city });
      }
      const listed = new Set(list.map((x) => x.id)); for (const id of this.seen.keys()) if (!listed.has(id)) this.seen.delete(id);
      this.alerts = found.slice(0, 12); this.official.read = list.length; this.official.at = new Date(now).toISOString(); this.official.error = null; this.onNews();
    } catch (e) { this.official.error = (e as Error).message; throw e; }
  }
  /** Alerts end by the clock, not only when the list is read again. */
  current() { const now = this.now(); return this.alerts.filter((a) => Date.parse(a.until) > now); }
  private async get(url: string) { const r = await this.ask(url, { headers: { 'user-agent': 'delivery-weather/1.0' }, signal: AbortSignal.timeout(WAIT_MS) }); if (!r.ok) { await r.body?.cancel(); throw new Error(`HTTP ${r.status}`); } return r; }
}
export const outsideFailed = (what: string, e: unknown) => log('outside.failed', { what, message: (e as Error).message });
