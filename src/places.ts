/**
 * Place search for the world map: any town, street or landmark on OpenStreetMap, through the open Photon service.
 * The server asks on the visitor's behalf, so Photon never sees who is searching, and answers are kept to spare a free service.
 * Only the visitor's own typing goes there. Customer addresses are never sent.
 */
export interface Place { name: string; detail: string; lat: number; lon: number; zoom: number }
const URL_ = 'https://photon.komoot.io/api/', KEEP = 500, WAIT_MS = 6000;
const ZOOM: Record<string, number> = { country: 5, state: 6.5, county: 9.5, city: 13.5, district: 14.5, locality: 15, street: 16.3, house: 16.6, other: 15.5 };
const answers = new Map<string, Place[]>(), asking = new Map<string, Promise<Place[]>>();

export function readPlaces(body: unknown): Place[] {
  const list = (body as { features?: unknown[] })?.features; if (!Array.isArray(list)) throw new Error('unexpected answer');
  const out: Place[] = [];
  for (const f of list as { properties?: Record<string, unknown>; geometry?: { coordinates?: unknown[] } }[]) {
    const p = f?.properties ?? {}, [lon, lat] = (f?.geometry?.coordinates ?? []) as number[], text = (k: string) => (typeof p[k] === 'string' ? (p[k] as string).slice(0, 120) : '');
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85 || Math.abs(lon) > 180) continue;
    const name = text('name') || [text('housenumber'), text('street')].filter(Boolean).join(' '); if (!name) continue;
    const detail = [...new Set([text('street'), text('district'), text('city'), text('state'), text('country')])].filter((x) => x && x !== name).slice(-3).join(', ');
    if (!out.some((o) => o.name === name && o.detail === detail)) out.push({ name, detail, lat, lon, zoom: ZOOM[text('type')] ?? 15.5 });
  }
  return out;
}

export async function findPlaces(query: string, ask: typeof fetch = fetch): Promise<Place[]> {
  const q = query.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase(), known = answers.get(q); if (known) return known;
  const running = asking.get(q); if (running) return running;
  const job = (async () => {
    const res = await ask(`${URL_}?${new URLSearchParams({ q, limit: '8', lang: 'en' })}`, { headers: { 'user-agent': 'map-search/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const found = readPlaces(await res.json()).slice(0, 6); if (answers.size >= KEEP) answers.delete(answers.keys().next().value!); answers.set(q, found); return found;
  })().finally(() => asking.delete(q));
  asking.set(q, job); return job;
}
