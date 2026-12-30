// Physical pickups: scrap is a handful of torn bronze (plates, brackets, cog fragments, bolts, pipe) thrown out of the wreck; coolant is a dented flask.
// Purely visual: combat.js keeps one logical pickup per drop (amount, radius, events); each one owns 1..7 chunks here.
// One InstancedMesh per shape, pooled chunks, nothing allocated per frame, and resting chunks cost no CPU (the glint lives in the shader).
import * as THREE from 'three';
import { lathe, tube, plate, ring, Baker } from './meshkit.js';
import { LEVEL_FX } from './levelfx.js';
import { BlobShadows } from './fxkit.js';

const Q = Math.PI / 2, TAU = Math.PI * 2, G = 36, { sin, cos, min, max, sqrt, random } = Math;

// ---------------------------------------------------------------- shapes, authored lying on the floor (y up, about 1 unit long)
const BR = [[0x88592e, 0.8], [0xd8a058, 1], [0x3a2c1c, 0.35]], DK = [[0x4a3620, 0.5], [0x8d6636, 0.9], [0x2a2016, 0.2]], ST = [[0x7c848c, 0.8], [0xb9c0c6, 1], [0x33383e, 0.3]];
const warp = (prim, fn, deg = 24) => { prim.p = prim.p.map(fn); return prim.crease(deg); };
const rivet = (b, x, y, z) => b.a(lathe([[0.07, -0.05, 0], [0.065, 0.02, 1], [0, 0.045, 1]], 6), DK, x, y, z);
const flask = (hex) => (b) => {   // pressure flask on its side: steel caps and cage around a tinted barrel, one flank dented
  const dent = (v) => { const k = Math.exp(-((v[0] - 0.2) ** 2 + (v[1] - 0.06) ** 2) * 22); return [v[0] - k * 0.12, v[1], v[2]]; }, GL = [[hex, -1]];
  b.a(warp(lathe([[0, -0.36], [0.2, -0.36], [0.235, -0.26], [0.235, -0.08], [0.235, 0.08], [0.235, 0.26], [0.2, 0.36], [0, 0.36]], 10), dent, 50), GL, 0, 0, 0, 0, 0, Q);
  for (const s of [-1, 1]) b.a(lathe([[0, 0.24, 0], [0.27, 0.24, 1], [0.27, 0.38, 1], [0.17, 0.48, 0], [0, 0.48, 0]], 10), ST, 0, 0, 0, 0, 0, s * Q);
  b.a(lathe([[0.09, 0.46, 0], [0.09, 0.56, 1], [0.13, 0.57, 1], [0.13, 0.64, 1], [0, 0.64, 0]], 8), DK, 0, 0, 0, 0, 0, -Q);
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.5; b.a(tube([[-0.3, 0, 0, 0.032], [0.3, 0, 0, 0.032]], 4), ST, 0, sin(a) * 0.255, cos(a) * 0.255); }
};
// h: height of the centre above the floor once it lies still (per unit of size)
const SHAPES = [
  { h: 0.1, build(b) {   // torn hull plate, corner curled up
    const pts = [[-0.56, -0.16], [-0.36, -0.42], [-0.08, -0.3], [0.1, -0.46], [0.5, -0.3], [0.44, -0.04], [0.6, 0.2], [0.26, 0.42], [0.04, 0.27], [-0.24, 0.46], [-0.42, 0.14]];
    b.a(warp(plate(pts, 0.15, 0.055), (v) => [v[0], v[1], v[2] + 0.55 * max(0, v[0] - 0.05) ** 2 + 0.35 * max(0, -v[0] - 0.2) * max(0, v[1])]), BR, 0, 0, 0, -Q); rivet(b, -0.3, 0.09, 0.14); rivet(b, -0.08, 0.09, 0.14); rivet(b, -0.32, 0.09, -0.12);
  } },
  { h: 0.17, build(b) {   // bent angle bracket with a gusset
    b.a(warp(plate([[-0.5, -0.42], [0.52, -0.34], [0.54, -0.13], [-0.24, -0.19], [-0.2, 0.42], [-0.44, 0.46]], 0.36, 0.055), (v) => [v[0], v[1], v[2] + 0.3 * max(0, v[0]) * v[0]]), BR, 0, 0, 0, -Q);
    b.a(plate([[-0.3, -0.24], [0.16, -0.22], [-0.24, 0.2]], 0.1, 0.025), DK, 0, -0.02, 0, -Q); rivet(b, 0.34, 0.24, 0.24);
  } },
  { h: 0.12, build(b) {   // a third of a big gear, snapped through the web
    const pts = [], N = 5, a0 = -0.25, st = 0.5; for (let i = 0; i < N; i++) { const a = a0 + i * st; for (const [d, r] of [[0, 0.5], [0.1, 0.68], [0.26, 0.68], [0.36, 0.5]]) pts.push([cos(a + d) * r, sin(a + d) * r]); }
    pts.push([-0.42, 0.2], [-0.3, 0.24], [-0.14, 0.1], [-0.04, 0.2], [0.12, 0.14], [0.14, -0.08], [0.3, -0.02]); b.a(plate(pts.map(p => [p[0] - 0.05, p[1] - 0.3]), 0.24, 0.045), BR, 0, 0, 0, -Q);
  } },
  { h: 0.2, build(b) {   // hex bolt with a sheared shank
    b.a(lathe([[0, 0.24, 0], [0.24, 0.24, 1], [0.27, 0.28, 1], [0.27, 0.46, 1], [0.22, 0.52, 1], [0, 0.52, 0]], 6, 15), BR, 0, 0, 0, 0.3, 0, Q);
    const th = [[0, -0.5, 0]]; for (let i = 0; i < 6; i++) th.push([0.115, -0.46 + i * 0.12, 0], [0.155, -0.41 + i * 0.12, 1]); th.push([0.14, 0.26, 0]); b.a(lathe(th, 8), DK, 0, 0, 0, 0, 0, Q); b.a(lathe([[0.16, 0.18, 1], [0.34, 0.19, 1], [0.34, 0.24, 1], [0.16, 0.25, 1]], 10), BR, 0, 0, 0, 0, 0, Q);
  } },
  { h: 0.17, build(b) {   // buckled pipe elbow, one flange left
    b.a(tube([[-0.5, 0, 0.3, 0.13], [-0.22, 0.02, 0.24, 0.16], [0.06, 0.05, 0.06, 0.12], [0.24, 0.03, -0.18, 0.165], [0.32, 0, -0.44, 0.15]], 8), BR); b.a(ring(0.17, 0.06, 10, 4), DK, 0.32, 0, -0.42, 0, 0.3); b.a(lathe([[0, 0, 2], [0.1, 0.001, 2]], 8), BR, 0.33, 0, -0.505, -Q);
  } },
  { h: 0.26, build: flask(0x1f7ae0) }, { h: 0.26, build: flask(0x46d070) },
  { h: 0.3, build(b) {   // salvaged part: a strapped steel case. The rarity color comes from the chunk tint and the beam above it
    const P = [[-0.5, -0.36], [0.5, -0.36], [0.5, 0.36], [-0.5, 0.36]], CASE = [[0xd8dce0, 0.7], [0xffffff, 1], [0x70767c, 0.3]];
    b.a(plate(P, 0.52, 0.07), CASE, 0, 0, 0, -Q); for (const x of [-0.28, 0.28]) b.a(plate([[-0.06, -0.4], [0.06, -0.4], [0.06, 0.4], [-0.06, 0.4]], 0.6, 0.03), DK, x, 0, 0, -Q);
    b.a(tube([[-0.16, 0.28, 0, 0.035], [-0.12, 0.4, 0, 0.035], [0.12, 0.4, 0, 0.035], [0.16, 0.28, 0, 0.035]], 5), ST);
  } },
];
const FLASK = 5, KIT = 6, PART = 7, CAP = [150, 150, 150, 150, 150, 72, 72, 40], MAX = 560;

const NOISE = `float hh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec2 e = vec2(1.0, 0.0);
  return mix(mix(mix(hh(i), hh(i + e.xyy), f.x), mix(hh(i + e.yxy), hh(i + e.xxy), f.x), f.y), mix(mix(hh(i + e.yyx), hh(i + e.xyx), f.x), mix(hh(i + e.yxx), hh(i + e.xxx), f.x), f.y), f.z); }`;
const uT = { value: 0 };
let MAT = null, GEOS = null;
function material() {
  if (MAT) return MAT;
  MAT = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); MAT.userData.shared = true;
  MAT.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uT, uPlayer: LEVEL_FX.uPlayer, uWarm: LEVEL_FX.uWarm, uFxP: LEVEL_FX.uFxP, uFxC: LEVEL_FX.uFxC });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMet; varying float vMet, vSd; varying vec3 vWP, vLP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP = position; vMet = aMet; vSd = fract(instanceColor.r * 91.7); vWP = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vMet, vSd; varying vec3 vWP, vLP; uniform float uT; uniform vec3 uPlayer, uWarm; uniform vec4 uFxP[4]; uniform vec3 uFxC[4];\n${NOISE}`)
      .replace('#include <opaque_fragment>', `
        { vec3 N = normalize(normal), V = normalize(vViewPosition), wn = normalize((vec4(N, 0.0) * viewMatrix).xyz), R = (vec4(reflect(-V, N), 0.0) * viewMatrix).xyz;
          float glass = step(vMet, -0.02), edge = smoothstep(0.82, 0.98, vMet), n = vn3(vLP * 5.5 + vSd * 40.0), n2 = vn3(vLP * 14.0 + vSd * 9.0);
          float age = smoothstep(0.38, 0.68, n * 0.75 + n2 * 0.25) * (1.0 - 0.8 * edge) * (1.0 - glass);              // brown-black patina with a breath of verdigris
          vec3 alb = mix(diffuseColor.rgb * (0.82 + 0.36 * n2), mix(vec3(0.045, 0.03, 0.018), vec3(0.07, 0.13, 0.095), smoothstep(0.55, 0.8, n2)), age * 0.78);
          float met = clamp(vMet, 0.0, 1.0) * (1.0 - age * 0.75); vec3 L = outgoingLight / max(diffuseColor.rgb, vec3(0.004));
          float dT = distance(vWP.xz, uPlayer.xz); vec3 fl = vec3(0.0);
          for (int i = 0; i < 4; i++) { vec3 d = uFxP[i].xyz - vWP; float q = dot(d, d) / (uFxP[i].w * uFxP[i].w); if (q < 1.0) { float a = 1.0 - q; fl += uFxC[i] * a * a * (0.25 + 0.75 * max(dot(wn, normalize(d)), 0.0)); } }
          L += uWarm * smoothstep(34.0, 2.0, dT) * 0.45 * (0.45 + 0.55 * max(wn.y, 0.0)) + fl / (1.0 + 0.3 * max(fl.r, max(fl.g, fl.b))) * 1.3;
          vec3 env = mix(vec3(0.20, 0.11, 0.06), vec3(0.50, 0.55, 0.66), smoothstep(-0.2, 0.8, R.y)) + vec3(1.0, 0.72, 0.42) * exp(-pow(R.y - 0.3, 2.0) * 18.0) * 0.55;
          float sp = pow(max(dot(R, vec3(0.37, 0.60, 0.71)), 0.0), 16.0);
          vec3 c = alb * L * (1.0 - 0.35 * met) + alb * env * met * 1.2 + mix(vec3(1.0, 0.86, 0.62), alb * 2.4, 0.5) * sp * met * 0.28;
          c += pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0) * (alb + 0.03) * vec3(1.0, 0.72, 0.42) * 0.5;
          c = c * 1.02 / (1.0 + max(c.r, max(c.g, c.b)) * 0.9);   // metal in lamplight, never a light source
          c = mix(c, diffuseColor.rgb * (0.4 + 0.4 * n) + vec3(0.75, 0.9, 1.0) * (sp * 0.35 + pow(max(R.y, 0.0), 8.0) * 0.08) + alb * L * 0.15, glass);   // liquid holds a little light of its own
          // glimmer: every few seconds a narrow glint slides over the piece and catches the worn edges
          float ph = fract(uT * (0.15 + 0.07 * vSd) + vSd * 7.3), g = (vLP.x * 0.8 + vLP.z * 0.6 + vLP.y * 0.5 - mix(-0.9, 0.9, ph / 0.13)) * 6.5;
          c += vec3(1.0, 0.74, 0.38) * exp(-g * g) * step(ph, 0.13) * (0.25 + 0.9 * edge) * (1.0 - 0.7 * age) * (1.0 - 0.6 * glass);
          outgoingLight = c; }
        #include <opaque_fragment>`);
  };
  MAT.customProgramCacheKey = () => 'scrapfx1';
  return MAT;
}
const geos = () => GEOS || (GEOS = SHAPES.map(s => { const b = new Baker(); s.build(b); const g = b.finish().armor; g.deleteAttribute('uv'); return g; }));

const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), _p = { x: 0, z: 0 };
const touch = (at, n) => { at.clearUpdateRanges(); at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; };
const smooth = (k) => k * k * (3 - 2 * k), CLINK = [0.7, 0.23, 0.07];   // share of the ground distance covered by each hop

class Chunk {
  constructor() { this.on = false; this.sh = 0; this.sz = 1; this.x = this.y = this.z = 0; this.x0 = this.y0 = this.z0 = 0; this.x1 = this.z1 = 0; this.ox = this.oz = 0; this.vy = 0; this.t = 0; this.T = 1; this.hop = 0; this.st = 0; this.delay = 0; this.spin = 0; this.big = false; this.own = null; this.r = this.g = this.b = 1; this.k = 1; this.ax = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.qs = new THREE.Quaternion(); this.qr = new THREE.Quaternion(); this.m = new Float32Array(16); }
}

export class ScrapFx {
  // fx: { spark(x, y, z, n, speed), dust(x, y, z, size) }
  constructor(parent, dungeon, fx) {
    this.parent = parent; this.dungeon = dungeon; this.fx = fx; this.pool = []; this.free = []; this.live = []; this.used = CAP.map(() => 0); this.dirty = true; this.warm = 3;
    const mat = material(); uT.value = 0;
    this.meshes = geos().map((g, i) => {
      const m = new THREE.InstancedMesh(g, mat, CAP[i]); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP[i] * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false; m.count = 0; m.name = 'scrap' + i; parent.add(m); return m;
    });
    this.shadows = new BlobShadows(parent, 320);
  }
  _shape(want) { if (want >= FLASK) return want; for (let i = 0; i < FLASK; i++) { const s = (want + i) % FLASK; if (this.used[s] < CAP[s]) return s; } return -1; }
  // throw the chunks of one logical pickup out of (k.x, y, k.z); they come to rest where the pickup itself drifts to
  drop(k, y = 2) {
    const scrap = k.type === 'scrap', n = scrap ? max(2, min(7, Math.round(1.6 + k.amount / 8), this.live.length > 380 ? 2 : 7)) : 1, base = scrap ? min(1.75, 1.05 + k.amount * 0.013) : k.color ? 1.8 : 1.5, tint = k.color ? new THREE.Color(k.color) : null;
    const cx = k.x + k.vx / 3.5, cz = k.z + k.vz / 3.5, a0 = random() * TAU, s0 = (random() * FLASK) | 0;
    for (let i = 0; i < n; i++) {
      const sh = this._shape(scrap ? (s0 + i * 2) % FLASK : k.color ? PART : k.type === 'coolant' ? FLASK : KIT); if (sh < 0 || this.used[sh] >= CAP[sh]) break;
      let c = this.free.pop(); if (!c) { if (this.pool.length >= MAX) break; c = new Chunk(); this.pool.push(c); }
      c.on = true; c.own = k; c.sh = sh; this.used[sh]++; this.live.push(c); c.big = i === 0; c.k = 1; c.st = 0; c.hop = 0;
      c.sz = base * (scrap ? (i === 0 ? 1.12 : 0.72 + random() * 0.32) : 1);
      const r = scrap ? 0.62 * base * sqrt(i * 1.25) : 0, a = a0 + i * 2.4 + random() * 0.5; c.ox = cos(a) * r; c.oz = sin(a) * r;
      _p.x = cx + c.ox; _p.z = cz + c.oz; if (this.dungeon && this.dungeon.collide) this.dungeon.collide(_p, 0.7);   // never come to rest inside a wall or a prop
      const t = 0.84 + random() * 0.3; c.r = t; c.g = t * (0.94 + random() * 0.09); c.b = t * (0.86 + random() * 0.24); if (tint) { c.r = tint.r * 1.5 + 0.1; c.g = tint.g * 1.5 + 0.1; c.b = tint.b * 1.5 + 0.1; }
      _e.set((random() - 0.5) * 0.3, random() * TAU, (random() - 0.5) * 0.3, 'YXZ'); c.qr.setFromEuler(_e); _e.set(random() * TAU, random() * TAU, 0, 'YXZ'); c.q.setFromEuler(_e);
      c.ax.set(random() - 0.5, (random() - 0.5) * 0.4, random() - 0.5).normalize(); c.spin = 7 + random() * 8;
      c.x = k.x; c.y = y + random() * 0.8; c.z = k.z; c.x1 = _p.x; c.z1 = _p.z; this._hop(c, 9.5 + random() * 5.5);
    }
    this.dirty = true;
  }
  _hop(c, vy) { c.t = 0; c.vy = vy; c.x0 = c.x; c.y0 = c.y; c.z0 = c.z; const h = SHAPES[c.sh].h * c.sz, d = max(0, c.y0 - h); c.T = (vy + sqrt(vy * vy + 2 * G * d)) / G; if (c.hop) { c.qs.copy(c.q); } }
  _free(i) { const c = this.live[i], l = this.live.length - 1; c.on = false; c.own = null; this.used[c.sh]--; this.free.push(c); this.live[i] = this.live[l]; this.live.pop(); this.dirty = true; }

  // px,pz: the mech. A pickup sets own.pull while the mech is drawing it in and own.got once it has been counted.
  update(dt, time, px, pz) {
    uT.value = time; const L = this.live;
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i], k = c.own;
      if (c.st !== 2) { if (k.pull || k.got) { c.st = 2; c.t = 0; c.delay = random() * 0.09; c.vy = 5 + random() * 4; c.x0 = (random() - 0.5) * 7; c.z0 = (random() - 0.5) * 7; c.spin = 6 + random() * 9; } else if (c.st === 1) continue; }
      else if (!k.pull && !k.got) { c.st = 0; c.hop = 1; c.x1 = k.x + c.ox; c.z1 = k.z + c.oz; c.k = 1; this._hop(c, 3); }   // outran it: it drops again
      this.dirty = true; c.t += dt;
      if (c.st === 0) {
        const u = min(1, c.t / c.T), h = SHAPES[c.sh].h * c.sz, f = c.hop < 2 ? CLINK[c.hop] / (CLINK[c.hop] + (c.hop ? 0 : CLINK[1]) + CLINK[2]) : 1;
        c.x = c.x0 + (c.x1 - c.x0) * f * u; c.z = c.z0 + (c.z1 - c.z0) * f * u; c.y = max(h, c.y0 + c.vy * c.t - G * 0.5 * c.t * c.t);
        if (c.hop === 0) c.q.premultiply(_q.setFromAxisAngle(c.ax, c.spin * dt)); else if (c.hop === 1) c.q.slerpQuaternions(c.qs, c.qr, smooth(u) * 0.86); else c.q.slerpQuaternions(c.qs, c.qr, u);
        if (u >= 1) {
          c.y = h;
          if (c.hop === 0) { this.fx.dust(c.x, 0.25, c.z, 0.45 * c.sz); if (c.big) this.fx.spark(c.x, 0.3, c.z, 3, 5); }
          if (c.hop >= 2) { c.st = 1; c.q.copy(c.qr); c.x = c.x1; c.z = c.z1; } else { const v = c.vy * (c.hop ? 0.4 : 0.33); c.hop++; this._hop(c, v); }
        }
      } else {
        // drawn in: a short lift off the floor, then a hard pull that keeps gaining speed
        const t = max(0, c.t - c.delay), dx = px - c.x, dy = 2.2 - c.y, dz = pz - c.z, d = sqrt(dx * dx + dy * dy + dz * dz) || 1, lift = max(0, 1 - c.t * 5), v = (3 + 120 * t) * (1 - lift * 0.6);
        const step = min(d, v * dt), stop = 1.1; c.x += dx / d * step + c.x0 * lift * dt; c.z += dz / d * step + c.z0 * lift * dt; c.y += dy / d * step + c.vy * lift * dt;
        c.k = min(1, 0.35 + d * 0.16); c.q.premultiply(_q.setFromAxisAngle(c.ax, (c.spin + 30 * t) * dt));
        if (k.got && (d - step < stop || c.t > 0.8)) { if (c.sh < FLASK) this.fx.spark(c.x, c.y, c.z, c.big ? 5 : 2, 6); this._free(i); continue; }
      }
      const s = c.sz * c.k; _m.compose(_v.set(c.x, c.y, c.z), c.q, _s.set(s, s, s)); _m.toArray(c.m);
    }
    if (this.dirty) this._write();
    if (this.warm > 0) { this.warm--; for (const m of this.meshes) m.visible = true; }   // the shader compiles during the fade-in, not on the first kill
  }
  _write() {
    this.dirty = false; const S = this.shadows, M = this.meshes, L = this.live; S.begin();
    for (let i = 0; i < M.length; i++) M[i].count = 0;
    for (let i = 0; i < L.length; i++) {
      const c = L[i], m = M[c.sh], n = m.count++; m.instanceMatrix.array.set(c.m, n * 16); const a = m.instanceColor.array; a[n * 3] = c.r; a[n * 3 + 1] = c.g; a[n * 3 + 2] = c.b;
      S.add(c.x, c.z, 0.62 * c.sz * c.k, c.st === 1 ? 0 : c.y * 0.6);
    }
    S.end();
    for (let i = 0; i < M.length; i++) { const m = M[i]; m.visible = m.count > 0; if (!m.count) continue; touch(m.instanceMatrix, m.count); touch(m.instanceColor, m.count); }
  }
  dispose() { for (const m of this.meshes) { this.parent.remove(m); m.dispose(); } this.shadows.dispose(); this.live.length = this.free.length = this.pool.length = 0; }   // shapes and material are shared between runs
}
