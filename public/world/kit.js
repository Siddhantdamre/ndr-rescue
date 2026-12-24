// Building blocks for the 3D street: painted textures, materials, and a batcher that merges
// thousands of static parts into one mesh per material so the page stays fast.
import * as THREE from '/vendor/three.module.js';

/** Small seeded generator, so the street looks the same on every visit. */
let seed = 7;
export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
export const pick = (list) => list[Math.floor(rnd(0, list.length))];

export function canvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/** Tileable cloud noise. Values are 0 to 1. */
function clouds(size, cells, octaves) {
  const out = new Float32Array(size * size); let amp = 1, total = 0;
  for (let o = 0; o < octaves; o++, cells *= 2, amp *= 0.55) {
    const grid = Array.from({ length: cells * cells }, () => rnd()); total += amp;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = (x / size) * cells, gy = (y / size) * cells, x0 = Math.floor(gx), y0 = Math.floor(gy);
      const sx = (gx - x0) ** 2 * (3 - 2 * (gx - x0)), sy = (gy - y0) ** 2 * (3 - 2 * (gy - y0));
      const at = (i, j) => grid[(j % cells) * cells + (i % cells)];
      out[y * size + x] += amp * ((at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy);
    }
  }
  return out.map((v) => v / total);
}

/** Paints a repeating surface. `shade(noise, speck)` returns brightness from 0 to 1. */
function surface(shade, { size = 256, cells = 4, octaves = 5, after } = {}) {
  const n = clouds(size, cells, octaves);
  const t = canvas(size, size, (g) => {
    const img = g.createImageData(size, size);
    for (let i = 0; i < n.length; i++) { const v = Math.max(0, Math.min(1, shade(n[i], rnd()))) * 255; img.data.set([v, v, v, 255], i * 4); }
    g.putImageData(img, 0, 0); after?.(g, size);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// Real walls and roads are never one clean colour. This adds, by position in the world: grime where a wall meets the ground,
// rain streaks, sun-bleached and damp patches, and on the road the darker tracks of wheels and old repairs.
const NOISE = `float wHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wHash(i), wHash(i + vec2(1, 0)), f.x), mix(wHash(i + vec2(0, 1)), wHash(i + vec2(1, 1)), f.x), f.y); }`;
const WEAR = {
  wall: `float up = clamp(vUp.y, 0.0, 1.0), side = 1.0 - up; vec2 w = vec2(vAt.x + vAt.z, vAt.y);
    float grime = exp(-max(vAt.y, 0.0) * 1.5) * side, streak = smoothstep(0.55, 0.95, wNoise(vec2(w.x * 2.6, w.y * 0.16))) * side, patch_ = wNoise(vAt.xz * 0.21 + vAt.y * 0.33);
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.56, 0.49, 0.41), grime * (0.55 + 0.45 * wNoise(w * 3.0))) * (1.0 - streak * 0.13) * (0.9 + patch_ * 0.17);`,
  road: `float lane = abs(vAt.z), mark = exp(-pow((lane - 1.35) * 2.6, 2.0)) + exp(-pow((lane - 2.85) * 2.6, 2.0)), old = smoothstep(0.62, 0.68, wNoise(vAt.xz * vec2(0.16, 0.34)));
    diffuseColor.rgb *= (1.0 - 0.17 * mark * step(lane, 4.3)) * (1.0 - 0.2 * old) * (0.84 + 0.28 * wNoise(vAt.xz * 0.7)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.36, 0.28), smoothstep(3.4, 4.25, lane) * step(lane, 4.3) * 0.34 * wNoise(vAt.xz * 1.7));`,
  ground: `diffuseColor.rgb *= 0.8 + 0.3 * wNoise(vAt.xz * 0.9) * wNoise(vAt.xz * 0.13 + 7.0) + 0.08;`,
};
function worn(m, kind) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt, vUp;\n${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\n{ ${WEAR[kind]} }`);
  };
  m.customProgramCacheKey = () => kind; return m;
}

export function materials() {
  const plaster = surface((n, s) => 0.86 + n * 0.17 + (s - 0.5) * 0.04, { cells: 5 });
  const asphalt = surface((n, s) => 0.72 + n * 0.26 + (s - 0.5) * 0.22, { cells: 6 });
  const paver = surface((n, s) => 0.74 + n * 0.28 + (s - 0.5) * 0.08, { after: (g, z) => {
    g.strokeStyle = 'rgba(40,36,30,.5)'; g.lineWidth = 3;
    for (let r = 0; r < 4; r++) for (let c = 0; c < 2; c++) g.strokeRect((c * z) / 2 + (r % 2 ? z / 4 : 0), (r * z) / 4, z / 2, z / 4);
  } });
  // Two bays by two floors of an ordinary wall, for buildings too far away to model. The second canvas says which windows light up.
  const facade = (night) => { const t = canvas(512, 512, (g, z) => {
    g.fillStyle = night ? '#000' : '#f4f1ea'; g.fillRect(0, 0, z, z); const c = z / 2;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = i * c, y = j * c, on = (i + j) % 2 === 0, door = i === 1 && j === 0;
      if (night) { if (on) { g.fillStyle = '#ffc46b'; g.fillRect(x + 72, y + 62, 112, 104); } continue; }
      g.fillStyle = '#dcd7cb'; g.fillRect(x, y + c - 14, c, 14); g.fillStyle = '#fff'; g.fillRect(x + 62, y + 52, 132, door ? 172 : 124);
      const s = g.createLinearGradient(0, y + 60, 0, y + 190); s.addColorStop(0, '#5d7480'); s.addColorStop(1, '#2f3d45'); g.fillStyle = s; g.fillRect(x + 72, y + 62, 112, door ? 158 : 104);
      g.fillStyle = '#57483b'; g.fillRect(x + 125, y + 62, 6, door ? 158 : 104); g.fillRect(x + 72, y + 100, 112, 5);
      g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(x + 56, y + 44, 148, 10); g.fillStyle = '#e9e4d8'; g.fillRect(x + 52, y + 34, 156, 11);
      if (door) { g.fillStyle = '#4a4f52'; for (let k = 0; k < 15; k++) g.fillRect(x + 34 + k * 13, y + 158, 3, 70); g.fillRect(x + 30, y + 154, 194, 6); }
    }
  }); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  const leaf = canvas(256, 256, (g) => {
    for (let i = 0; i < 90; i++) {
      const a = rnd(0, 6.28), r = Math.sqrt(rnd()) * 100, l = rnd(16, 30);
      g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(rnd(0, 6.28));
      g.fillStyle = `hsl(${rnd(82, 112)} ${rnd(22, 36)}% ${rnd(24, 42)}%)`;
      g.beginPath(); g.ellipse(0, 0, l, l * 0.36, 0, 0, 6.28); g.fill(); g.restore();
    }
  });
  const frond = canvas(256, 64, (g) => {
    g.strokeStyle = '#5d7a34'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.lineTo(256, 32); g.stroke();
    for (let x = 6; x < 250; x += 4) { const l = 30 * Math.sin(Math.min(1, (x + 40) / 150) * 1.57) * (1 - (x / 270) ** 4); g.strokeStyle = `hsl(${rnd(84, 100)} 42% ${rnd(26, 40)}%)`; g.lineWidth = 3; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 14, 32 + d * l); g.stroke(); } }
  });
  // Matte surfaces fill most of the screen, so they use the cheaper lighting model.
  const matte = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  return {
    plaster: worn(matte({ map: plaster, bumpMap: plaster, bumpScale: 1.6 }), 'wall'),
    asphalt: worn(matte({ map: asphalt, bumpMap: asphalt, bumpScale: 2.2 }), 'road'),
    facade: worn(matte({ map: facade(false), emissive: 0xffffff, emissiveMap: facade(true), emissiveIntensity: 0 }), 'wall'),
    paver: worn(matte({ map: paver, bumpMap: paver, bumpScale: 3 }), 'ground'),
    plain: matte({}),
    metal: std({ roughness: 0.36, metalness: 0.75 }),
    paint: std({ roughness: 0.28, metalness: 0.15 }),
    glass: std({ roughness: 0.06, metalness: 0.55, color: 0x9db2ba }),
    lit: std({ roughness: 0.15, metalness: 0.2, color: 0xaebcc0, emissive: 0xffc46b, emissiveIntensity: 0 }),
    lamp: std({ roughness: 0.4, emissive: 0xffd79a, emissiveIntensity: 0 }),
    leaf: matte({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide }),
    frond: matte({ map: frond, alphaTest: 0.4, side: THREE.DoubleSide }),
  };
}

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), EU = new THREE.Euler(), C = new THREE.Color();
const BOX_AXES = [[2, 1], [2, 1], [0, 2], [0, 2], [0, 1], [0, 1]]; // which dimensions each box face spans

/** Collects static geometry by material, then builds one mesh per material and per 36 m of street,
 *  so the graphics card can skip every block that is out of view. */
export class Batch {
  constructor(mats) { this.mats = mats; this.parts = {}; }
  add(mat, geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    (this.parts[mat] ??= []).push({ g, c: C.set(color).toArray() });
    return this;
  }
  /** A box whose texture keeps its real-world scale: one repeat every `tile` metres. y is the bottom. */
  box(mat, color, w, h, d, x, y, z, ry = 0, tile = 3) {
    const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, dims = [w, h, d];
    for (let i = 0; i < 24; i++) { const [a, b] = BOX_AXES[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * dims[a]) / tile, (uv.getY(i) * dims[b]) / tile); }
    return this.add(mat, g, color, x, y + h / 2, z, 0, ry, 0);
  }
  tube(mat, color, r1, r2, h, x, y, z, sides = 12, rx = 0, rz = 0) { return this.add(mat, new THREE.CylinderGeometry(r1, r2, h, sides), color, x, y, z, rx, 0, rz); }
  build(parent, { shadow = true, whole = false, cell } = {}) {
    const cells = new Map();
    for (const [mat, list] of Object.entries(this.parts)) for (const p of list) {
      const a = p.g.attributes.position.array, key = whole ? mat : [mat, Math.round(a[0] / (cell ?? 36)), Math.round(a[2] / (cell ?? 50))].join(); if (!cells.has(key)) cells.set(key, { mat, list: [] }); cells.get(key).list.push(p);
    }
    for (const { mat, list } of cells.values()) {
      const n = list.reduce((s, p) => s + p.g.attributes.position.count, 0), geo = new THREE.BufferGeometry(), col = new Float32Array(n * 3);
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
        const a = new Float32Array(n * size); let o = 0;
        for (const p of list) { a.set(p.g.attributes[name].array, o); o += p.g.attributes[name].array.length; }
        geo.setAttribute(name, new THREE.BufferAttribute(a, size));
      }
      let o = 0; for (const p of list) for (let i = 0; i < p.g.attributes.position.count; i++) { col.set(p.c, o); o += 3; }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(geo, this.mats[mat]); m.castShadow = shadow && mat !== 'glass'; m.receiveShadow = true; parent.add(m);
    }
    this.parts = {};
    return parent;
  }
}

const skin = new THREE.MeshLambertMaterial({ vertexColors: true });
/** Joins the parts that hang from the same joint into one mesh, so a figure costs ten draws instead of thirty. */
export function fuse(root) {
  const joints = []; root.traverse((o) => { if (o.children.filter((c) => c.isMesh).length > 1) joints.push(o); });
  for (const j of joints) {
    const b = new Batch({ skin });
    for (const m of j.children.filter((c) => c.isMesh)) { m.updateMatrix(); const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); g.applyMatrix4(m.matrix); (b.parts.skin ??= []).push({ g, c: m.material.color.toArray() }); j.remove(m); }
    b.build(j, { whole: true });
  }
  return root;
}

/** A box with rounded edges, centred on its own origin. */
export function rounded(w, h, d, r = 0.1) {
  const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.moveTo(-x, -y - r); s.lineTo(x, -y - r); s.absarc(x, -y, r, -Math.PI / 2, 0); s.lineTo(x + r, y); s.absarc(x, y, r, 0, Math.PI / 2);
  s.lineTo(-x, y + r); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.lineTo(-x - r, -y); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
  const b = Math.min(r, 0.06), g = new THREE.ExtrudeGeometry(s, { depth: d - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 5 });
  return g.translate(0, 0, -(d - b * 2) / 2);
}

/** A flat sign with painted text. */
export function sign(text, w, h, { bg = '#075c38', ink = '#fff', font = 700, sub, glow = 0 } = {}) {
  const map = canvas(1024, Math.round((1024 * h) / w), (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    let px = H * (sub ? 0.5 : 0.66); const face = () => `${font} ${px}px "Anek Latin","Anek Devanagari","Anek Tamil",sans-serif`;
    g.font = face(); const fit = (W * 0.9) / g.measureText(text).width; if (fit < 1) { px *= fit; g.font = face(); }
    g.fillText(text, W / 2, sub ? H * 0.38 : H * 0.55);
    if (sub) { g.font = `500 ${H * 0.2}px "Anek Latin","Anek Devanagari",sans-serif`; g.fillText(sub, W / 2, H * 0.78); }
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: glow }));
  return m;
}
