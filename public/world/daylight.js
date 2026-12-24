// Sun, sky and lamps for any hour of the day. The booked slot decides the hour, so light carries meaning.
import * as THREE from '/vendor/three.module.js';

// By sun height (sine of elevation): sky top, horizon, sunlight colour, sun strength, ambient strength.
const KEYS = [
  [-0.3, 0x0a1226, 0x1c2742, 0x8fa8e0, 0.3, 0.3],
  [-0.05, 0x2a3a63, 0xc58a78, 0xffb48a, 0.45, 0.42],
  [0.1, 0x4f78ad, 0xf4b988, 0xffb878, 3.1, 0.8],
  [0.35, 0x3f82c8, 0xeed4b0, 0xffd9a8, 4.5, 0.9],
  [0.8, 0x3a80cc, 0xc9deea, 0xffeed2, 4.9, 0.95],
].map(([h, ...c]) => ({ h, top: new THREE.Color(c[0]), low: new THREE.Color(c[1]), sun: new THREE.Color(c[2]), power: c[3], fill: c[4] }));

export function daylight(scene, renderer, mats, mapSize) {
  const uniforms = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, glow: { value: new THREE.Color() }, dir: { value: new THREE.Vector3() }, clock: { value: 0 }, grey: { value: 0 } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2400, 32, 20), new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 v; void main(){ v = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, low, glow, dir; uniform float clock, grey; varying vec3 v;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.1 + 3.7; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(v); float h = max(d.y, 0.0), near = max(dot(d, dir), 0.0);
        vec3 c = mix(low, top, pow(smoothstep(0.0, 0.34, h), 0.7));
        c += glow * (pow(near, 6.0) * 0.16 + pow(near, 60.0) * 0.4 + smoothstep(0.9994, 0.9998, near) * 6.0);
        if (d.y > 0.02) { float m = smoothstep(0.5, 0.74, fbm(d.xz / (d.y + 0.16) * 1.3 + clock * 0.004)); c = mix(c, mix(low, vec3(1.0), 0.62) + glow * near * 0.3, m * 0.72 * smoothstep(0.02, 0.25, d.y)); }
        gl_FragColor = vec4(mix(c, vec3(dot(c, vec3(0.3, 0.5, 0.2))) * vec3(1.04, 1.0, 0.95), grey), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` }));
  dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);

  const sun = new THREE.DirectionalLight(0xffffff, 3), fill = new THREE.HemisphereLight(0xffffff, 0x8d7358, 0.5);
  sun.castShadow = true; sun.shadow.mapSize.set(mapSize, mapSize); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.camera.far = 260; scene.add(sun, sun.target, fill);
  scene.fog = new THREE.Fog(0xffffff, 70, 330);

  // Reflections come from the sky itself, refreshed when the hour has moved enough to notice.
  const pmrem = new THREE.PMREMGenerator(renderer), skyOnly = new THREE.Scene(); let env = null, envHour = -99;
  const api = {
    hour: 0, night: 0, cloud: 0, clock: uniforms.clock,
    set(hour) {
      api.hour = hour;
      const a = ((hour - 6) / 12) * Math.PI, e = Math.sin(a), up = e > 0 ? e * 0.92 : e, flat = Math.sqrt(Math.max(0.05, 1 - up * up));
      uniforms.dir.value.set(Math.cos(a) * flat, up, flat * (0.35 + 0.65 * Math.max(0, Math.sin(a)))).normalize();
      let i = 1; while (i < KEYS.length - 1 && KEYS[i].h < up) i++;
      const p = KEYS[i - 1], q = KEYS[i], t = Math.max(0, Math.min(1, (up - p.h) / (q.h - p.h))), mix = (k) => p[k] + (q[k] - p[k]) * t;
      uniforms.top.value.lerpColors(p.top, q.top, t); uniforms.low.value.lerpColors(p.low, q.low, t); sun.color.lerpColors(p.sun, q.sun, t); uniforms.glow.value.copy(sun.color);
      sun.intensity = mix('power'); fill.intensity = mix('fill') * 1.55; fill.color.copy(uniforms.low.value).lerp(new THREE.Color(0xffffff), 0.45); scene.fog.color.copy(uniforms.low.value);
      api.night = 1 - THREE.MathUtils.smoothstep(up, 0.02, 0.24);
      mats.lit.emissiveIntensity = api.night * 1.3; mats.facade.emissiveIntensity = api.night * 1.1; mats.lamp.emissiveIntensity = 0.5 + api.night * 3;
      if (Math.abs(hour - envHour) > 0.35) { envHour = hour; skyOnly.add(dome); uniforms.grey.value = 0.72; const next = pmrem.fromScene(skyOnly, 0, 1, 4000); uniforms.grey.value = api.cloud * 0.9; scene.add(dome); env?.dispose(); env = next; scene.environment = env.texture; }
      scene.environmentIntensity = 0.55 + 0.15 * (1 - api.night);
      // Under cloud the sun loses its power, the light comes from everywhere, and the distance turns grey.
      uniforms.grey.value = api.cloud * 0.9; sun.intensity *= 1 - api.cloud * 0.82; fill.intensity *= 1 + api.cloud * 0.35; const g = scene.fog.color, dull = (g.r + g.g + g.b) / 3; g.lerp(new THREE.Color(dull * 0.92, dull * 0.97, dull), api.cloud * 0.9);
    },
    /** How far you can see. From the air the whole neighbourhood should show. */
    haze(near, far, eye) { scene.fog.near = near; scene.fog.far = far; dome.position.copy(eye); },
    /** Shadows are drawn only around what the camera is looking at. */
    follow(at, reach) {
      const s = sun.shadow.camera; if (s.right !== reach) { s.left = s.bottom = -reach; s.right = s.top = reach; s.far = 260 + reach * 2; s.updateProjectionMatrix(); }
      const snap = (reach * 2) / mapSize * 8; sun.target.position.set(Math.round(at.x / snap) * snap, 0, Math.round(at.z / snap) * snap);
      sun.position.copy(sun.target.position).addScaledVector(uniforms.dir.value.y > 0.06 ? uniforms.dir.value : new THREE.Vector3(uniforms.dir.value.x, 0.12, uniforms.dir.value.z).normalize(), 120 + (reach > 90 ? reach : 0));
    },
  };
  return api;
}
