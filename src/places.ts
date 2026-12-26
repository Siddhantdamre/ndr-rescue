/**
 * Place search for the world map: any town, street or landmark on OpenStreetMap, through the open Photon service.
 * The server asks on the visitor's behalf, so Photon never sees who is searching, and answers are kept to spare a free service.
 * Only the visitor's own typing goes there. Customer addresses are never sent.
 * When Photon is down, OpenStreetMap's own search (Nominatim) stands in, but only once somebody presses Go: its rules forbid asking while they type,
 * and allow one question a second.
 */
export interface Place { name: string; detail: string; lat: number; lon: number; zoom: number }
const URL_ = 'https://photon.komoot.io/api/', BACKUP = 'https://nominatim.openstreetmap.org/search', KEEP = 500, WAIT_MS = 4000, REST_MS = 60_000, GAP_MS = 1100, MAX_WAITING = 5;
const ZOOM: Record<string, number> = { country: 5, state: 6.5, county: 9.5, city: 13.5, town: 13.5, village: 14.5, suburb: 14.5, district: 14.5, locality: 15, street: 16.3, road: 16.3, house: 16.6, other: 15.5 };
const answers = new Map<string, Place[]>(), asking = new Map<string, Promise<Place[]>>();
let restUntil = 0, turn: Promise<unknown> = Promise.resolve(), waiting = 0;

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

export function readBackup(body: unknown): Place[] {
  if (!Array.isArray(body)) throw new Error('unexpected answer');
  return readPlaces({ features: (body as Record<string, unknown>[]).map((x) => ({ properties: { ...(x?.address as object), name: x?.name, street: (x?.address as Record<string, unknown>)?.road, type: x?.addresstype }, geometry: { coordinates: [Number(x?.lon ?? NaN), Number(x?.lat ?? NaN)] } })) });
}
const HEADERS = { 'user-agent': 'map-search/1.0', accept: 'application/json', 'accept-language': 'en' };
async function backup(q: string, ask: typeof fetch): Promise<Place[]> {
  if (waiting >= MAX_WAITING) throw new Error('too many waiting');
  waiting++; const before = turn; let next!: () => void; turn = new Promise<void>((ok) => { next = ok; });
  try {
    await before; setTimeout(next, GAP_MS).unref?.();
    const res = await ask(`${BACKUP}?${new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '8' })}`, { headers: HEADERS, signal: AbortSignal.timeout(WAIT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`); return readBackup(await res.json());
  } finally { waiting--; }
}

/** `pressed`: the visitor asked for this, and is not still typing. */
export async function findPlaces(query: string, ask: typeof fetch = fetch, pressed = false): Promise<Place[]> {
  const q = query.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase(), key = pressed ? q + '\n' : q, known = answers.get(q); if (known) return known;
  const running = asking.get(key); if (running) return running;
  const job = (async () => {
    let found: Place[];
    try {
      // After a failure Photon is left alone for a minute, so nobody waits for it again and again.
      if (pressed && Date.now() < restUntil) throw new Error('resting');
      const res = await ask(`${URL_}?${new URLSearchParams({ q, limit: '8', lang: 'en' })}`, { headers: HEADERS, signal: AbortSignal.timeout(WAIT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      found = readPlaces(await res.json()); restUntil = 0;
    } catch (e) { if ((e as Error).message !== 'resting') restUntil = Date.now() + REST_MS; if (!pressed) throw e; found = await backup(q, ask); }
    found = found.slice(0, 6); if (answers.size >= KEEP) answers.delete(answers.keys().next().value!); answers.set(q, found); return found;
  })().finally(() => asking.delete(key));
  asking.set(key, job); return job;
}
