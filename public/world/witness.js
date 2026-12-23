// What customers say, drawn over the street: a parcel above every home whose delivery failed.
import * as THREE from '/vendor/three.module.js';
import { parcel } from './actors.js';
import { PLACES } from './street.js';

export const CAME = 0x12a066, NEVER = 0xffa51f;
/** x, roof height and what that household answered. Made up, and the page says so. One stretch agrees that nobody came. */
const HOMES = [[-88, 9.6, 1], [-33.5, 12.8, 1], [3, 9.6, 1], [18, 12.8, 0], [PLACES.home, 12.8, 0], [49.5, 9.6, 0], [73, 12.8, 0], [90, 9.6, 1], [107, 16, 1]];
const ACROSS = [[-86, 12.8, 1], [-52, 9.6, 1], [-35, 12.8, 0], [-18, 9.6, 1], [-1, 9.6, 1], [16, 12.8, 1], [33, 9.6, 0], [48, 9.6, 0], [73, 9.6, 1], [91, 12.8, 1]];

export function answers(scene, still) {
  const group = new THREE.Group(), beams = [CAME, NEVER].map((color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 })), marks = [];
  const pole = new THREE.CylinderGeometry(0.16, 0.16, 1, 10).translate(0, 0.5, 0), cap = new THREE.SphereGeometry(1.25, 24, 16), ring = new THREE.TorusGeometry(1.35, 0.32, 12, 28);
  for (const [list, z] of [[HOMES, -11], [ACROSS, 11]]) for (const [x, roof, came] of list) {
    const m = new THREE.Group(), mat = beams[came ? 0 : 1], stem = new THREE.Mesh(pole, mat), box = parcel(1.7); m.position.set(x, roof + 0.2, z); stem.scale.y = came ? 4 : 7;
    // Shape carries the answer as well as colour: a solid ball for "they came", an empty ring for "nobody came".
    const head = new THREE.Mesh(came ? cap : ring, mat); head.position.y = stem.scale.y + 1.2; box.position.y = head.position.y + 2.5; m.add(stem, head, box); group.add(m); marks.push({ m, box, delay: (x + 90) / 200 });
  }
  group.visible = false; scene.add(group); let want = 0, t = 0;
  return {
    show(on) { want = on ? 1 : 0; if (still) t = want; if (on) group.visible = true; },
    update(dt, clock) {
      t = Math.max(0, Math.min(1, t + (want ? dt / 1.8 : -dt / 0.5))); group.visible = t > 0; if (!group.visible) return;
      for (const { m, box, delay } of marks) { const k = Math.max(0.001, Math.min(1, t * 1.9 - delay * 0.9)); m.scale.setScalar(k * (2 - k)); if (!still) box.rotation.y = clock * 0.5 + delay * 9; }
    },
  };
}
