// Small sums and file formats the tools need. Nothing here touches the page, so tests/tools.test.ts can check it directly.

/** Reads a list of tools: "# Group" lines, then "id | name | what it does | key". */
export function table(text) {
  let group = ''; const out = [];
  for (const line of text.split('\n').map((x) => x.trim()).filter(Boolean)) { if (line.startsWith('# ')) { group = line.slice(2); continue; } const [id, name, note = '', key = ''] = line.split('|').map((x) => x.trim()); out.push({ id, group, name, note, key }); }
  return out;
}
/** A spreadsheet file. A cell that starts like a formula gets a quote in front, because customers choose their own names. */
export const csv = (rows) => '\ufeff' + rows.map((r) => r.map((v) => { const t = String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'"); return /[",\r\n]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t; }).join(',')).join('\r\n') + '\r\n';
/** The hours of each slot, India time. */
export const HOURS = { morning: [9, 12], afternoon: [12, 16], evening: [16, 20] };
const IST = 5.5 * 3600e3;
export const slotStart = (date, slot) => new Date(Date.parse(date + 'T00:00:00Z') + HOURS[slot][0] * 3600e3 - IST);
/** One calendar entry with a reminder an hour before. Lines are folded at 75 bytes, as the format asks. */
export function calendar({ id, title, note, date, slot, now = new Date() }) {
  const at = (d) => d.toISOString().replace(/[-:]|\.\d+/g, ''), start = slotStart(date, slot), end = new Date(+start + (HOURS[slot][1] - HOURS[slot][0]) * 3600e3), safe = (t) => t.replace(/\\/g, '\\\\').replace(/([,;])/g, '\\$1').replace(/\n/g, '\\n');
  const fold = (line) => { let out = '', n = 0; for (const c of line) { const b = new TextEncoder().encode(c).length; if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NDR Rescue//EN', 'BEGIN:VEVENT', `UID:${id}@ndr-rescue`, `DTSTAMP:${at(now)}`, `DTSTART:${at(start)}`, `DTEND:${at(end)}`, 'SUMMARY:' + safe(title), 'DESCRIPTION:' + safe(note), 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + safe(title), 'TRIGGER:-PT1H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
}
/** The fewest notes and coins that make an amount. */
export function notesFor(amount) { const out = []; let left = Math.round(amount); for (const n of [500, 200, 100, 50, 20, 10, 5, 2, 1]) { const k = Math.floor(left / n); if (k) out.push([n, k]); left -= n * k; } return out; }
/** How often each value turns up, most common first. */
export function tally(list, of) { const m = new Map(); for (const x of list) { const k = of(x); if (k) m.set(k, (m.get(k) ?? 0) + 1); } return [...m].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))); }
const RAD = Math.PI / 180;
/** Where the sun stands, in degrees. Good to about a degree, which is plenty for light on a map. */
export function sun(lat, lon, when = new Date()) {
  const d = +when / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d, l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = 23.439 * RAD, dec = Math.asin(Math.sin(e) * Math.sin(l)), ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), h = (280.46061837 + 360.98564736629 * d + lon) * RAD - ra;
  return { height: Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD, from: (Math.atan2(-Math.sin(h), Math.tan(dec) * Math.cos(lat * RAD) - Math.sin(lat * RAD) * Math.cos(h)) / RAD + 360) % 360 };
}
export const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** Which way one point lies from another. */
export function heading(a, b) { const y = Math.sin((b.lon - a.lon) * RAD) * Math.cos(b.lat * RAD), x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos((b.lon - a.lon) * RAD); return COMPASS[Math.round((((Math.atan2(y, x) / RAD + 360) % 360) / 45)) % 8]; }
/** A circle on the ground, as a ring of [lon, lat]. */
export const circle = (at, metres, n = 72) => Array.from({ length: n + 1 }, (_, i) => { const a = ((i % n) / n) * 2 * Math.PI; return [at.lon + (Math.sin(a) * metres) / (111320 * Math.cos(at.lat * RAD)), at.lat + (Math.cos(a) * metres) / 111320]; });
/** Ground area inside a ring of [lon, lat], in square metres. */
export function area(ring) { if (ring.length < 3) return 0; const k = 111320 * Math.cos(ring[0][1] * RAD); let s = 0; ring.forEach(([x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; s += (x - ring[0][0]) * k * (v - ring[0][1]) * 111320 - (u - ring[0][0]) * k * (y - ring[0][1]) * 111320; }); return Math.abs(s) / 2; }
/** A route as a file that satnavs and phone map apps can open. */
export function gpx(name, line) { const x = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="NDR Rescue" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${x(name)}</name><trkseg>${line.map(([lon, lat]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join('')}</trkseg></trk></gpx>\n`; }
/** Names and numbers covered, for a shared screen: "Asha Rao" becomes "A••• R••". */
export const cover = (name) => String(name).replace(/(\S)(\S*)/g, (_, a, b) => a + '•'.repeat(Math.min(3, b.length)));
