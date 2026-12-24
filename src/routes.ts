/**
 * Road routes for the world map, from the open OSRM service run by the German OpenStreetMap association.
 * Only places a visitor picks on the public map go there. A customer's address or door pin never does.
 * That service asks for at most one request a second, so ours wait in line and answers are kept.
 */
export interface Route { metres: number; seconds: number; line: [number, number][]; steps: { text: string; metres: number }[]; walk: number }
interface Point { lat: number; lon: number }
const URL_ = 'https://routing.openstreetmap.de/routed-car/route/v1/driving/', KEEP = 200, WAIT_MS = 9000, GAP_MS = 1100, MAX_WAITING = 8;
const answers = new Map<string, Route | null>(), asking = new Map<string, Promise<Route | null>>(); let turn: Promise<unknown> = Promise.resolve(), waiting = 0;

export function readPoint(text: string): Point | null {
  const m = /^(-?\d{1,2}(?:\.\d{1,8})?),(-?\d{1,3}(?:\.\d{1,8})?)$/.exec(text); if (!m) return null;
  const lat = Number(m[1]), lon = Number(m[2]); return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
interface Raw { code?: string; routes?: { distance: number; duration: number; geometry: { coordinates: [number, number][] }; legs: { steps: { distance: number; name?: string; ref?: string; maneuver: { type: string; modifier?: string; exit?: number } }[] }[] }[]; waypoints?: { distance: number }[] }
const words = (s: NonNullable<Raw['routes']>[0]['legs'][0]['steps'][0]) => {
  const road = (s.name || s.ref || '').slice(0, 80), onto = road ? ` onto ${road}` : '', way = s.maneuver.modifier ?? '', m = s.maneuver;
  if (m.type === 'depart') return road ? `Start on ${road}` : 'Start';
  if (m.type === 'arrive') return 'Stop near the door';
  if (/roundabout|rotary/.test(m.type)) return m.exit ? `At the roundabout, take exit ${m.exit}${onto}` : `Leave the roundabout${onto}`;
  if (way === 'uturn') return `Make a U-turn${onto}`;
  if (way === 'straight' || !way) return `Go straight${road ? ` on ${road}` : ''}`;
  return `${/slight/.test(way) ? 'Keep' : /sharp/.test(way) ? 'Turn sharp' : 'Turn'} ${way.replace(/slight |sharp /, '')}${onto}`;
};
export function readRoute(body: Raw): Route | null {
  if (body?.code === 'NoRoute' || body?.code === 'NoSegment') return null;
  const r = body?.routes?.[0]; if (body?.code !== 'Ok' || !r || !(r.geometry?.coordinates?.length > 1)) throw new Error('unexpected answer');
  return { metres: Math.round(r.distance), seconds: Math.round(r.duration), line: r.geometry.coordinates.map(([x, y]) => [x, y]), steps: r.legs.flatMap((l) => l.steps).slice(0, 80).map((s) => ({ text: words(s), metres: Math.round(s.distance) })), walk: Math.round(body.waypoints?.at(-1)?.distance ?? 0) };
}
/** Null means no road joins the two places. A service that does not answer is an error, never "no road". */
export async function findRoute(from: Point, to: Point, ask: typeof fetch = fetch, gap = GAP_MS): Promise<Route | null> {
  const at = (p: Point) => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`, key = `${at(from)};${at(to)}`;
  if (answers.has(key)) return answers.get(key)!; const running = asking.get(key); if (running) return running;
  if (waiting >= MAX_WAITING) throw new Error('too many waiting');
  waiting++; const before = turn; let next!: () => void; turn = new Promise<void>((ok) => { next = ok; });
  const job = (async () => {
    await before; setTimeout(next, gap);
    const res = await ask(`${URL_}${key}?overview=full&geometries=geojson&steps=true`, { headers: { 'user-agent': 'map-search/1.0', accept: 'application/json' }, signal: AbortSignal.timeout(WAIT_MS) });
    const found = readRoute(await res.json() as Raw); if (answers.size >= KEEP) answers.delete(answers.keys().next().value!); answers.set(key, found); return found;
  })().finally(() => { waiting--; asking.delete(key); });
  asking.set(key, job); return job;
}
