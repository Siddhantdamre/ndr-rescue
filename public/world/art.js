// Pictures and models made in Blender by scripts/blender. Everything the street needs is loaded once, before the first frame.
import * as THREE from '/vendor/three.module.js';

const COLOUR = ['asphalt', 'paver', 'plaster', 'soil', 'grass', 'roof', 'front', 'twig'], DATA = ['asphalt-relief', 'paver-relief', 'plaster-relief', 'front-relief', 'front-parts'];
export const art = { pictures: {}, models: {} };

async function get(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url} answered ${r.status}`); return r; }
/** One lost request should not cost the visitor the whole street, so everything is asked for twice before giving up. */
const twice = (fn) => fn().catch(() => new Promise((ok) => setTimeout(ok, 600)).then(fn));

export async function loadArt() {
  const loader = new THREE.TextureLoader(), picture = (name) => twice(() => loader.loadAsync(`/world/art/${name}.webp`)).then((t) => {
    t.colorSpace = COLOUR.includes(name) ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 16; if (name !== 'twig') t.wrapS = t.wrapT = THREE.RepeatWrapping; art.pictures[name] = t;
  });
  const [index, bin] = await Promise.all([twice(() => get('/world/art/models.json').then((r) => r.json())), twice(() => get('/world/art/models.bin').then((r) => r.arrayBuffer())), ...[...COLOUR, ...DATA].map(picture)]);
  for (const [name, parts] of Object.entries(index)) art.models[name] = parts.map((p) => unpack(bin, p));
}

/** A corner takes 16 bytes: place in millimetres (3 x int16), direction (3 x int8), colour (3 x uint8, square root of light), picture position (2 x uint16). */
function unpack(bin, [mat, at, corners, triAt, count, wide]) {
  const v = new DataView(bin, at, corners * 16), tri = new (wide === 4 ? Uint32Array : Uint16Array)(bin, triAt, count);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const o = tri[i] * 16;
    for (let k = 0; k < 3; k++) { pos[i * 3 + k] = v.getInt16(o + k * 2, true) / 1000; nor[i * 3 + k] = v.getInt8(o + 6 + k) / 126; col[i * 3 + k] = (v.getUint8(o + 9 + k) / 255) ** 2; }
    uv[i * 2] = v.getUint16(o + 12, true) / 65535; uv[i * 2 + 1] = v.getUint16(o + 14, true) / 65535;
  }
  const g = new THREE.BufferGeometry();
  for (const [key, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(key, new THREE.BufferAttribute(a, n));
  return { mat, g };
}
