// Building blocks for the 3D street: materials, and a batcher that merges
// thousands of static parts into one mesh per material so the page stays fast.
import * as THREE from '/vendor/three.module.js';
import { art } from './art.js';

/** Small seeded generator, so the street looks the same on every visit. */
let seed = 7;
export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
export const pick = (list) => list[Math.floor(rnd(0, list.length))];

export function canvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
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
  land: `float dry = wNoise(vAt.xz * 0.021) * 0.6 + wNoise(vAt.xz * 0.09 + 7.0) * 0.4; diffuseColor.rgb *= mix(vec3(0.62, 0.78, 0.42), vec3(1.02), smoothstep(0.3, 0.62, dry)) * (0.82 + 0.24 * wNoise(vAt.xz * 0.35));`,
};
function worn(m, kind, extra) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt, vUp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz; vUp = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt, vUp;\n${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\n{ ${WEAR[kind]} }`);
    extra?.(s);
  };
  m.customProgramCacheKey = () => kind + !!extra; return m;
}
/** Building fronts from one picture: only the walls take the building's colour, and at night some of the windows light up, each building its own. */
function front(s) {
  s.uniforms.parts = { value: art.pictures['front-parts'] };
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D parts;')
    .replace('#include <color_fragment>', 'vec3 part = texture2D(parts, vMapUv).rgb; diffuseColor.rgb *= mix(vec3(1.0), vColor.rgb, part.g);')
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= part.r * step(0.52, wHash(floor(vMapUv * 4.0) + floor(vAt.xz * 0.05))) * (0.55 + 0.45 * wHash(floor(vMapUv * 4.0) + 3.7));');
}

export function materials() {
  const P = art.pictures, relief = (name, by) => ({ map: P[name], normalMap: P[`${name}-relief`], normalScale: new THREE.Vector2(by, by) });
  const frond = canvas(256, 64, (g) => {
    g.strokeStyle = '#5d7a34'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 32); g.lineTo(256, 32); g.stroke();
    for (let x = 6; x < 250; x += 4) { const l = 30 * Math.sin(Math.min(1, (x + 40) / 150) * 1.57) * (1 - (x / 270) ** 4); g.strokeStyle = `hsl(${rnd(84, 100)} 42% ${rnd(26, 40)}%)`; g.lineWidth = 3; for (const d of [-1, 1]) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 14, 32 + d * l); g.stroke(); } }
  });
  // Matte surfaces fill most of the screen, so they use the cheaper lighting model.
  const matte = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  return {
    plaster: worn(matte(relief('plaster', 0.7)), 'wall'),
    asphalt: worn(matte(relief('asphalt', 0.9)), 'road'),
    facade: worn(matte({ ...relief('front', 1), emissive: 0xffc46b, emissiveIntensity: 0 }), 'wall', front),
    paver: worn(matte(relief('paver', 1)), 'ground'),
    soil: worn(matte({ map: P.soil }), 'land'),
    grass: worn(matte({ map: P.grass }), 'land'),
    roof: matte({ map: P.roof }),
    plain: matte({}),
    metal: std({ roughness: 0.36, metalness: 0.75 }),
    paint: std({ roughness: 0.28, metalness: 0.15 }),
    glass: std({ roughness: 0.06, metalness: 0.55, color: 0x9db2ba }),
    lit: std({ roughness: 0.15, metalness: 0.2, color: 0xaebcc0, emissive: 0xffc46b, emissiveIntensity: 0 }),
    lamp: std({ roughness: 0.4, emissive: 0xffd79a, emissiveIntensity: 0 }),
    leaf: matte({ map: P.twig, alphaTest: 0.4, side: THREE.DoubleSide }),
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
  /** A model from Blender. `tint` colours only its painted or cloth parts. A negative `sx` mirrors it. */
  model(name, x = 0, y = 0, z = 0, { ry = 0, rx = 0, rz = 0, s = 1, sx = 1, tint, as } = {}) {
    for (const { mat, g: from } of art.models[name]) {
      const g = from.clone(); g.applyMatrix4(M.compose(new THREE.Vector3(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz)), new THREE.Vector3(s * sx, s, s)));
      if (sx < 0) for (const a of Object.values(g.attributes)) for (let i = 0, n = a.itemSize; i < a.array.length; i += n * 3) for (let k = 0; k < n; k++) [a.array[i + k], a.array[i + n + k]] = [a.array[i + n + k], a.array[i + k]];
      (this.parts[as ?? (mat === 'cloth' ? 'plain' : mat)] ??= []).push({ g, c: C.set(tint !== undefined && (mat === 'paint' || mat === 'cloth') ? tint : 0xffffff).toArray() });
    }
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
      let o = 0; for (const p of list) { const own = p.g.attributes.color?.array; for (let i = 0; i < p.g.attributes.position.count * 3; i++) col[o++] = p.c[i % 3] * (own ? own[i] : 1); }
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
