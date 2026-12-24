// Plus Codes: Google's open way of giving every 3 metre square on Earth a short address. Worked out here, with no service involved.
// Both the server and the pages use this file.
const A = '23456789CFGHJMPQRVWX', FULL = /^[2-9CFGHJMPQRVWX]{8}\+[2-9CFGHJMPQRVWX]{2,3}$/, SHORT = /^[2-9CFGHJMPQRVWX]{4}\+[2-9CFGHJMPQRVWX]{2,3}$/;
/** Ten digits name a 14 m square, the eleventh a 3 m one inside it. Whole numbers throughout, so nothing is lost to rounding. */
export function plusCode(lat, lon) {
  let y = Math.floor(Math.round((Math.min(89.9999, Math.max(-90, lat)) + 90) * 1e9) / 25000), x = Math.floor(Math.round(((((lon + 180) % 360) + 360) % 360) * 1e9) / 31250);
  const last = A[(y % 5) * 4 + (x % 4)]; y = Math.floor(y / 5); x = Math.floor(x / 4); let code = '';
  for (let i = 0; i < 5; i++) { code = A[y % 20] + A[x % 20] + code; y = Math.floor(y / 20); x = Math.floor(x / 20); }
  return `${code.slice(0, 8)}+${code.slice(8)}${last}`;
}
/** The middle of the square. A short code such as J44Q+FH only means something near a known place. */
export function fromPlusCode(text, near) {
  let code = text.toUpperCase(); const short = SHORT.test(code);
  if (short) { if (!near) return null; code = plusCode(near.lat, near.lon).slice(0, 4) + code; } else if (!FULL.test(code)) return null;
  const d = [...code.replace('+', '')].map((c) => A.indexOf(c)); let lat = -90, lon = -180, size = 20;
  for (let i = 0; i < 10; i += 2) { lat += d[i] * size; lon += d[i + 1] * size; size /= 20; }
  size *= 20; if (d.length > 10) { lat += Math.floor(d[10] / 4) * (size / 5) + size / 10; lon += (d[10] % 4) * (size / 4) + size / 8; } else { lat += size / 2; lon += size / 2; }
  if (short) { if (lat - near.lat > 0.5) lat -= 1; else if (near.lat - lat > 0.5) lat += 1; if (lon - near.lon > 0.5) lon -= 1; else if (near.lon - lon > 0.5) lon += 1; }
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}
export function metresApart(a, b) {
  const r = Math.PI / 180, h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
