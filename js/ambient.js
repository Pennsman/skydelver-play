// Level atmosphere that costs one draw call each and no CPU per particle:
// Ambient = a couple of thousand drifting motes, moved entirely in the vertex shader. LightPools = soft light on the floor under everything that glows.
import * as THREE from 'three';
import { LEVEL_FX, FX_GLSL } from './levelfx.js';

// set by main.js when the picture size or quality changes
export const AMB = { scale: { value: 700 }, n: 1100 };
const MAX = 2000;

// size in metres; rise = m/s upward; glow: share of bright motes, their colours and how they move
const KINDS = {
  dune: { size: 0.2, wind: 6, rise: -0.15, glow: 0.08, a: 0xffb060, b: 0xffe0a0, up: 0.3 },
  bunker: { size: 0.17, wind: 1, rise: 0.05, glow: 0.2, a: 0xff6a20, b: 0xffb050, up: 1.1 },
  station: { size: 0.14, wind: 0.8, rise: 0, glow: 0.12, a: 0x70b8ff, b: 0xffc070, up: 0.1 },
  asteroid: { size: 0.18, wind: 0.6, rise: 0, glow: 0.1, a: 0x40e0c8, b: 0xffc890, up: 0.15 },
  moons: { size: 0.17, wind: 0.7, rise: 0.05, glow: 0.24, a: 0x9a70ff, b: 0xe0d0ff, up: 0.5 },
  ice: { size: 0.24, wind: 5, rise: -2.6, glow: 0.05, a: 0x90e0ff, b: 0xffffff, up: -1.2 },
  hive: { size: 0.22, wind: 0.9, rise: -0.1, glow: 0.28, a: 0xa8f030, b: 0xffd840, up: 0.35 },
};
// who lives here changes the bright ones
const HOLD = { bioid: { glow: 0.28, a: 0x90f040, b: 0xe8ff70, up: 0.35 }, ascendant: { glow: 0.24, a: 0xffd070, b: 0xb890ff, up: 0.6 } };

// Every lamp burns on its own: aL (0..1) is the lamp's number. Most just waver; about one in seven is faulty and sags now and then, never to black and never in step with the others.
const FLICK = `float flick(float l, float t){ float a = l * 91.0, v = 0.93 + 0.07 * sin(t * (7.0 + 5.0 * l) + a) * sin(t * 3.7 + a * 1.7);
  return v * (1.0 - 0.5 * step(0.86, l) * smoothstep(0.55, 0.9, sin(t * (0.5 + l * 0.6) + a) * sin(t * 1.9 + a * 2.3)) * (0.7 + 0.3 * sin(t * 23.0 + a))); }`;
export function lampMesh(b, mat) { const m = b.mesh(mat); if (m) m.geometry.setAttribute('aL', new THREE.BufferAttribute(lampIds(b), 1)); return m; }
// vertices arrive lamp by lamp, so a jump of more than 4.5 m starts the next one
function lampIds(b) {
  if (b.lamps && b.lamps.length === b.v) return b.lamps; const P = b.p, a = b.lamps = new Float32Array(b.v); let x = 1e9, z = 1e9, id = 0;
  for (let i = 0; i < b.v; i++) { const px = P[i * 3], pz = P[i * 3 + 2]; if (Math.hypot(px - x, pz - z) > 4.5) { x = px; z = pz; const q = Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453; id = q - Math.floor(q); } a[i] = id; }
  return a;
}
export function patchLamp(mat) {
  mat.onBeforeCompile = (sh) => { sh.uniforms.uLampT = LAMP_T; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aL; uniform float uLampT; ' + FLICK).replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= flick(aL, uLampT);'); };
  mat.customProgramCacheKey = () => 'lamp1'; return mat;
}
const LAMP_T = { value: 0 };

const SEEN = `uniform sampler2D uSeen; uniform vec4 uSeenO;
vec2 seenAt(vec2 p){ return smoothstep(vec2(0.12, 0.2), vec2(0.8, 0.85), texture2D(uSeen, (p - uSeenO.xy) * uSeenO.z).rg); }`;

export class Ambient {
  constructor(parent, skin, fac, dust, seen) {
    const k = Object.assign({}, KINDS[skin] || KINDS.dune, HOLD[fac]), p = new Float32Array(MAX * 3), s = new Float32Array(MAX * 3);
    for (let i = 0; i < p.length; i++) { p[i] = Math.random(); s[i] = Math.random(); }
    this.g = new THREE.BufferGeometry(); this.g.setAttribute('position', new THREE.BufferAttribute(p, 3)); this.g.setAttribute('aS', new THREE.BufferAttribute(s, 3));
    const C = (h) => ({ value: new THREE.Color(h) });
    this.u = Object.assign({ uT: { value: 0 }, uC: { value: new THREE.Vector2() }, uScale: AMB.scale, uK: { value: new THREE.Vector4(k.size, k.wind, k.rise, k.up) }, uG: { value: k.glow }, uOp: { value: Math.min(0.7, (dust ? dust.op : 0.32) * 1.25) },
      uDust: C(dust ? dust.color : 0xe0c090), uA: C(k.a), uB: C(k.b), uFxP: LEVEL_FX.uFxP, uFxC: LEVEL_FX.uFxC }, seen);
    // colour is multiplied by alpha already, so dust (covers) and embers (add light) share one draw
    this.m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec3 aS; uniform float uT, uScale, uG, uOp; uniform vec2 uC; uniform vec4 uK; uniform vec3 uDust, uA, uB; varying vec4 vC; varying float vG; ${SEEN} ${FX_GLSL}
        void main(){
          float g = step(aS.x, uG), sp = 0.6 + 0.8 * aS.y; const vec3 B = vec3(130.0, 13.0, 100.0);
          vec3 w = position * B + vec3(uK.y * sp * mix(1.0, 0.45, g), mix(uK.z, uK.w, g) * sp, uK.y * 0.18 * sp) * uT;
          w += vec3(sin(uT * 0.7 * sp + aS.z * 40.0), 0.6 * sin(uT * 0.9 * sp + aS.y * 50.0), cos(uT * 0.6 * sp + aS.x * 300.0)) * mix(0.6, 1.3, g);
          vec2 o = uC - B.xz * 0.5; w.xz = mod(w.xz - o, B.xz) + o; w.y = mod(w.y, B.y);
          vec3 ray = w - cameraPosition; vec2 see = min(seenAt(w.xz), seenAt(cameraPosition.xz - ray.xz * (cameraPosition.y / min(ray.y, -0.1)))); vec4 mv = viewMatrix * vec4(w, 1.0);
          float px = uK.x * (0.5 + 1.1 * aS.z * aS.z) * mix(1.0, 0.85, g) * uScale / max(1.0, -mv.z);
          float a = smoothstep(0.0, 1.2, w.y) * smoothstep(13.0, 10.0, w.y) * see.x * mix(0.25, 1.0, see.y) * min(1.0, px / 1.6);
          float tw = 0.55 + 0.45 * sin(uT * (1.4 + 2.5 * aS.y) + aS.z * 60.0);
          vec3 hit = fxLit(w, vec3(0.0, 1.0, 0.0));
          vC = vec4(mix(uDust * (0.75 + hit * 1.6), mix(uA, uB, aS.y) * (2.2 * tw), g), a * mix(uOp, 0.85, g)); vG = g;
          gl_PointSize = clamp(px * mix(1.0, 1.9, g), 1.6, 16.0); gl_Position = a < 0.01 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; varying float vG;
        void main(){ float d = 1.0 - length(gl_PointCoord - 0.5) * 2.0; if (d <= 0.0) discard; float a = vC.a * mix(smoothstep(0.0, 0.7, d), d * d * (0.6 + 1.4 * smoothstep(0.5, 0.9, d)), vG);
          gl_FragColor = vec4(vC.rgb, 1.0);\n#include <colorspace_fragment>\ngl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vG)); }` });
    this.m.userData.seen = true;   // does its own sight test, once per mote
    this.o = new THREE.Points(this.g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 3; parent.add(this.o);
  }
  update(t, x, z) { this.u.uT.value = t; this.u.uC.value.set(x, z); this.g.setDrawRange(0, Math.min(MAX, AMB.n)); }
  dispose() { this.g.dispose(); this.m.dispose(); }
}

// Finds the lamps by looking at what was built: glowing triangles are gathered into 3.5 m cells, each of which lights the floor around it.
// src: [[batch, flickers]...]; clear(x, z) = distance to the nearest wall or pit
export function findLamps(src, clear, max = 420) {
  const S = 3.5, cells = new Map();
  for (const [b, fl] of src) { const ids = fl ? lampIds(b) : null; for (let i = 0; i < b.i.length; i += 3) {
    const q = b.i[i] * 3, r = b.i[i + 1] * 3, s = b.i[i + 2] * 3, P = b.p, C = b.c, lum = Math.max(C[q], C[q + 1], C[q + 2]); if (lum < 0.1) continue;
    const ux = P[r] - P[q], uy = P[r + 1] - P[q + 1], uz = P[r + 2] - P[q + 2], vx = P[s] - P[q], vy = P[s + 1] - P[q + 1], vz = P[s + 2] - P[q + 2], w = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) * 0.5 * lum;
    const x = (P[q] + P[r] + P[s]) / 3, y = (P[q + 1] + P[r + 1] + P[s + 1]) / 3, z = (P[q + 2] + P[r + 2] + P[s + 2]) / 3; if (y > 9 || !(w > 0)) continue;
    const k = Math.floor(x / S) + ',' + Math.floor(z / S); let c = cells.get(k); if (!c) cells.set(k, c = { w: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, f: 0, l: 0 });
    c.w += w; c.x += x * w; c.y += y * w; c.z += z * w; c.r += C[q] * w; c.g += C[q + 1] * w; c.b += C[q + 2] * w; if (fl) { c.f += w; c.l = ids[b.i[i]]; }
  } }
  const out = [];
  for (const c of cells.values()) {
    if (c.w < 0.2) continue; let x = c.x / c.w, z = c.z / c.w, d = clear(x, z); const y = c.y / c.w;
    for (let s = 0; s < 3 && d < 2.2; s++) { let bx = x, bz = z, bd = d; for (let a = 0; a < 8; a++) { const nx = x + Math.cos(a * 0.7854) * 1.1, nz = z + Math.sin(a * 0.7854) * 1.1, e = clear(nx, nz); if (e > bd) { bd = e; bx = nx; bz = nz; } } if (bd <= d) break; x = bx; z = bz; d = bd; }   // step out of the wall the lamp hangs on
    if (d < 0.4) continue;
    const m = Math.max(c.r, c.g, c.b) || 1, r = Math.min(7.5, 2.6 + Math.sqrt(c.w) * 1.5 + y * 0.25, d + 3), k = Math.min(1, 0.4 + c.w * 0.2) * Math.max(0.35, 1 - y * 0.08);
    out.push({ x, z, r, c: [c.r / m, c.g / m, c.b / m], k, f: c.f > c.w * 0.5 ? 0.001 + c.l : -1, w: c.w });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, max);
}

export class LightPools {
  constructor(parent, lamps, seen) {
    this.u = Object.assign({ uT: LAMP_T }, seen); this.g = null; if (!lamps.length) return;
    const g = this.g = new THREE.InstancedBufferGeometry(), a = new Float32Array(lamps.length * 4), c = new Float32Array(lamps.length * 4);
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 1, 1, 0, 1, 1, 0, -1, -1, 0, -1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    lamps.forEach((l, i) => { a.set([l.x, l.z, l.r, l.f], i * 4); c.set([l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k, (l.x * 1.7 + l.z) % 6.28], i * 4); });
    g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(c, 4)); g.instanceCount = lamps.length;
    // brightens what is already drawn (dst * (1 + light)), so the floor keeps its texture
    this.m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 aI, aC; uniform float uT; varying vec2 vP, vW; varying vec3 vC; ${FLICK}
        void main(){ vP = position.xz; vW = aI.xy + position.xz * aI.z; vC = aC.rgb * (aI.w < 0.0 ? 0.92 + 0.08 * sin(uT * 2.1 + aC.w) : flick(aI.w - 0.001, uT)); gl_Position = projectionMatrix * viewMatrix * vec4(vW.x, 0.07, vW.y, 1.0); }`,
      fragmentShader: `varying vec2 vP, vW; varying vec3 vC; ${SEEN}
        void main(){ float d = 1.0 - dot(vP, vP); if (d <= 0.0) discard; vec2 s = seenAt(vW); gl_FragColor = vec4(vC * (d * d * 0.95 * s.x * mix(0.12, 1.0, s.y)), 1.0); }` });
    this.m.userData.seen = true;
    this.o = new THREE.Mesh(g, this.m); this.o.frustumCulled = false; this.o.renderOrder = 0; parent.add(this.o);
  }
  update(t) { LAMP_T.value = t; }
  dispose() { if (this.g) { this.g.dispose(); this.m.dispose(); } }
}
