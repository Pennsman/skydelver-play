// Ascendants: giant magic robots. Nothing is plated. Each is an open skeleton of curved struts, rings and floating shards, and the energy that moves it runs in plain
// sight from the core through every limb. One frame mesh + one energy mesh per body, both on the bones of rig.js.
import * as THREE from 'three';
import { Baker, tube, lathe, ring, plate, gem, ball, loft } from './meshkit.js';
import { addBody, hasBody, bodyInfo, Rig } from './rig.js';
import { patchArmorMat } from './levelfx.js';
import { getTex } from './tex.js';

const { sin, cos, abs, min, max, hypot, PI } = Math, TAU = PI * 2, Q = PI / 2;
const lerp = (a, b, k) => a + (b - a) * k, mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], addv = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const nrm = (a) => { const l = hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const spline = (pts, n) => { const c = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], q[2]))), L = pts.length - 1, o = []; for (let i = 0; i <= n; i++) { const u = i / n, v = c.getPoint(u), k = u * L, j = min(L - 1, k | 0); o.push([v.x, v.y, v.z, lerp(pts[j][3], pts[j + 1][3], k - j)]); } return o; };
const slab = (secs) => loft(secs.map(q => { const o = q.slice(); o[4] = q[4] === undefined ? 0.35 : q[4]; return o; }), 18);

// ---- energy shader. aE = (distance along the flow, side -1..1, kind, seed). Kinds: 0 conduit, 1 core, 2 veil, 3 rune ring, 4 lightning, 5 flame
const EV = `attribute vec4 aE; varying vec4 vE; varying vec3 vN, vV; uniform float uT, uPow;
#include <common>
#include <skinning_pars_vertex>
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){ vE = aE; vec3 transformed = position, objectNormal = normal;
  if (aE.z > 3.5 && aE.z < 4.5) { float f = floor(uT * 16.0 + aE.w * 7.0), a = 0.16 + 0.12 * uPow, e = smoothstep(0.0, 0.2, aE.x) * smoothstep(1.0, 0.8, aE.x); transformed += (vec3(h1(aE.x * 91.0 + f), h1(aE.x * 53.0 + f * 1.7), h1(aE.x * 17.0 + f * 2.3)) - 0.5) * a * e * 2.0; }
  if (aE.z > 4.5) { float k = aE.x * aE.x; transformed += vec3(sin(uT * 7.0 + aE.w * 9.0 + aE.x * 4.0), sin(uT * 11.0 + aE.w * 5.0) * 0.6 + uPow, cos(uT * 6.0 + aE.w * 7.0 + aE.x * 3.0)) * 0.13 * k; }
  if (aE.z > 0.5 && aE.z < 1.5) transformed += normal * (0.02 * sin(uT * 5.0 + aE.w) + 0.05 * uPow);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vN = normalize(normalMatrix * objectNormal); vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); vV = normalize(-mvPosition.xyz); gl_Position = projectionMatrix * mvPosition; }`;
const EF = `varying vec4 vE; varying vec3 vN, vV; uniform vec3 uA, uB; uniform float uT, uPow, uOp;
void main(){ float nv = abs(dot(normalize(vN), normalize(vV))), u = vE.x, s = vE.w, sp = 1.0 + uPow; vec3 c;
  if (vE.z < 0.5) { float p = fract(u * 0.32 - uT * 0.85 * sp + s), q = exp(-p * 7.0) * smoothstep(0.0, 0.05, p), n = 0.5 + 0.5 * sin(u * 8.0 - uT * 9.0 + sin(u * 3.1 + uT * 3.0) * 2.0); c = uA * (0.22 + 0.28 * n + 0.5 * uPow) * nv + uB * (q * 0.8 + 0.02) * nv * nv; }
  else if (vE.z < 1.5) { float w = 0.85 + 0.15 * sin(uT * 4.0 + s); c = uA * (0.08 + 0.42 * nv) * w + uB * pow(nv, 5.0) * (0.28 + 0.8 * uPow) * w; }
  else if (vE.z < 2.5) { float st = sin(vE.y * 8.0 + sin(u * 7.0 - uT * 2.6 + s) * 1.3 + s * 3.0), ed = smoothstep(0.75, 1.0, abs(vE.y)), f = (1.0 - u) * smoothstep(0.0, 0.08, u + 0.03); c = uA * (0.10 + 0.34 * smoothstep(0.1, 1.0, st) + ed * 0.4) * f * (1.0 + uPow) + uB * smoothstep(0.75, 1.0, st) * f * f * 0.4; }
  else if (vE.z < 3.5) { float d = step(0.3, fract(u * 6.0 + uT * 0.15)) * step(0.12, fract(u * 24.0)); c = uA * (0.15 + 0.6 * d) + uB * d * (0.12 + 0.5 * uPow) * (0.6 + 0.4 * sin(u * 40.0 - uT * 5.0)); }
  else if (vE.z < 4.5) { float on = step(0.35 - uPow * 0.3, fract(sin(floor(uT * 9.0 + s * 13.0)) * 917.3)); c = (uA * 0.6 + uB * 0.7) * on; }
  else { float f = 1.0 - u, w = 0.7 + 0.3 * sin(u * 9.0 - uT * 10.0 + s * 6.0); c = mix(uA * 0.7, uB * 0.7, f * f * f) * f * (0.25 + 0.75 * nv) * w * (1.0 + uPow); }
  gl_FragColor = vec4(c * uOp, 1.0); }`;
export function energyMat(a, b) {
  return new THREE.ShaderMaterial({ vertexShader: EV, fragmentShader: EF, uniforms: { uA: { value: new THREE.Color(a) }, uB: { value: new THREE.Color(b) }, uT: { value: 0 }, uPow: { value: 0 }, uOp: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
}
export const frameMat = () => patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex('steel'), emissive: 0x000000 }));

// ---- builder: everything is written in body space and tagged with the bone that carries it
class Forge {
  constructor(name) { this.name = name; this.bk = new Baker(); this.bones = []; this.at = {}; this.run = []; this.e = { p: [], n: [], q: [], i: [], w: [], x: [] }; this.sfx = ''; this.sd = 1; this.seed = 0; this.meta = { legs: [], hip: 'hip' }; }
  bone(n, p, q) { this.at[n] = this.bones.length; this.bones.push({ n, p: p === null ? -1 : this.at[p], q }); return this; }
  id(n) { const k = this.at[n + this.sfx]; return k === undefined ? this.at[n] : k; }
  on(b) { this.cur = b; return this; }
  a(prim, pal, ...t) { const i0 = this.bk.b.armor.p.length / 3; this.bk.side = this.sd; this.bk.a(prim, pal, ...t); this.run.push([i0, this.bk.b.armor.p.length / 3, this.id(this.cur)]); return this; }
  both(fn) { for (const s of [1, -1]) { this.sd = s; this.sfx = s > 0 ? 'R' : 'L'; fn(s); } this.sd = 1; this.sfx = ''; return this; }
  // energy
  _v(p, n, u, v, kind, w) { const e = this.e; e.p.push(p[0] * this.sd, p[1], p[2]); e.n.push(n[0] * this.sd, n[1], n[2]); e.q.push(u, v, kind, this.seed); e.i.push(w[0], w[1], 0, 0); e.w.push(1 - w[2], w[2], 0, 0); return e.p.length / 3 - 1; }
  _w(bones, u) { const L = bones.length - 1; if (!L) { const b = this.id(bones[0]); return [b, b, 0]; } const k = u * L, j = min(L - 1, k | 0), f = k - j; return [this.id(bones[j]), this.id(bones[j + 1]), f]; }
  flow(bones, pts, o = {}) {   // a strand of energy that bends with the joints it crosses
    const n = o.n || pts.length * 4, seg = o.seg || 5, P = spline(pts, n), kind = o.kind || 0; this.seed = o.seed === undefined ? (this.seed * 1.37 + 0.21) % 1 : o.seed; let len = o.u0 || 0, prev = null; const tan = (i) => nrm(sub(P[min(n, i + 1)], P[max(0, i - 1)]));
    let up = [0.3, 0.2, 1]; for (let i = 0; i <= n; i++) { const t = tan(i), a = nrm(crs(t, up)), b = crs(a, t); up = b; if (i) len += hypot(...sub(P[i], P[i - 1])); const w = this._w(bones, o.map ? o.map(i / n) : i / n), row = []; let c = P[i]; if (o.helix) { const h = i / n * TAU * o.turns + (o.ph || 0), r = o.helix * sin(i / n * PI); c = addv(addv(c, a, cos(h) * r), b, sin(h) * r); }
      for (let j = 0; j < seg; j++) { const g = j / seg * TAU, d = [a[0] * cos(g) + b[0] * sin(g), a[1] * cos(g) + b[1] * sin(g), a[2] * cos(g) + b[2] * sin(g)]; row.push(this._v(addv(c, d, P[i][3]), d, kind === 4 || kind === 5 ? i / n : len, 0, kind, w)); }
      if (prev) for (let j = 0; j < seg; j++) { const q = (j + 1) % seg; this.e.x.push(prev[j], prev[q], row[q], prev[j], row[q], row[j]); } prev = row; } return this;
  }
  glow(prim, kind, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {   // solid of light on the current bone
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(...(Array.isArray(s) ? s : [s, s, s]))), nm = new THREE.Matrix3().getNormalMatrix(m), v = new THREE.Vector3(), w = this._w([this.cur], 0), key = new Map(); this.seed = (this.seed * 1.37 + 0.31) % 1;
    let lo = 1e9, hi = -1e9; for (const p of prim.p) { lo = min(lo, p[1]); hi = max(hi, p[1]); }
    prim.p.forEach((p, i) => { const N = prim.n[i], k = p.map(q => Math.round(q * 999)).join() + '|' + N.map(q => Math.round(q * 20)).join(); let id = key.get(k); if (id === undefined) { v.set(...p).applyMatrix4(m); const P = [v.x, v.y, v.z]; v.set(...N).applyMatrix3(nm).normalize(); id = this._v(P, [v.x, v.y, v.z], kind === 3 ? Math.atan2(p[1], p[0]) / TAU + 0.5 : (p[1] - lo) / (hi - lo || 1), 0, kind, w); key.set(k, id); } this.e.x.push(id); }); return this;
  }
  veil(bones, pts, o = {}) {   // a sheet of light: pts = [x, y, z, halfWidth], hung across dir
    const n = o.n || 10, P = spline(pts, n), d = nrm(o.dir || [1, 0, 0]), m = 4; this.seed = (this.seed * 1.37 + 0.17) % 1; let prev = null;
    for (let i = 0; i <= n; i++) { const w = this._w(bones, i / n), row = [], cv = o.curl || 0; for (let j = 0; j <= m; j++) { const v = j / m * 2 - 1; row.push(this._v(addv([P[i][0], P[i][1], P[i][2] + cv * (1 - v * v) * P[i][3]], d, v * P[i][3]), [0, 0, 1], i / n, v, 2, w)); } if (prev) for (let j = 0; j < m; j++) this.e.x.push(prev[j], prev[j + 1], row[j + 1], prev[j], row[j + 1], row[j]); prev = row; } return this;
  }
  done() {
    const raw = this.bk.finish().armor, n = raw.attributes.position.count, bi = new Uint8Array(n); for (const [a, b, k] of this.run) bi.fill(k, a, b);
    const names = ['position', 'normal', 'uv', 'color', 'aMet'], A = names.map(q => raw.attributes[q]), at = new Map(), idx = new Uint32Array(n), src = [];
    for (let i = 0; i < n; i++) { let k = bi[i] + ':'; for (const a of A) for (let j = 0; j < a.itemSize; j++) k += Math.round(a.array[i * a.itemSize + j] * 200) + ','; let v = at.get(k); if (v === undefined) { at.set(k, v = src.length); src.push(i); } idx[i] = v; }
    const g = new THREE.BufferGeometry(); names.forEach((nm, q) => { const z = A[q].itemSize, f = new Float32Array(src.length * z); src.forEach((i, v) => { for (let j = 0; j < z; j++) f[v * z + j] = A[q].array[i * z + j]; }); g.setAttribute(nm, new THREE.BufferAttribute(f, z)); });
    g.setIndex(new THREE.BufferAttribute(src.length > 65000 ? idx : new Uint16Array(idx), 1)); const si = new Uint8Array(src.length * 4), sw = new Uint8Array(src.length * 4); src.forEach((i, v) => { si[v * 4] = bi[i]; sw[v * 4] = 255; }); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true));
    const e = this.e, f = new THREE.BufferGeometry(), F = (nm, a, z) => f.setAttribute(nm, new THREE.BufferAttribute(new Float32Array(a), z)); F('position', e.p, 3); F('normal', e.n, 3); F('aE', e.q, 4); f.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(e.i), 4)); F('skinWeight', e.w, 4); f.setIndex(e.x);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const a of [g.attributes.position.array, f.attributes.position.array]) for (let i = 0; i < a.length; i += 3) for (let j = 0; j < 3; j++) { lo[j] = min(lo[j], a[i + j]); hi[j] = max(hi[j], a[i + j]); }
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (lo[1] + hi[1]) / 2, 0), hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 * 1.2); f.boundingSphere = g.boundingSphere;
    return addBody(this.name, { geo: g, fx: f, bones: this.bones, meta: this.meta, lo, hi });
  }
}
export const forge = (n) => new Forge(n);

// ---- palettes: [face, worn edge, inside] with metal amounts. M dark frame, T precious trim, S pale bone-ceramic, N cloth
const wear = (h, k, to = 0xc8bca4) => new THREE.Color(h).lerp(new THREE.Color(to), k).getHex();
const tone = (h, met, k = 0.35) => [[h, met], [wear(h, k), min(1, met + 0.25)], [wear(h, 0.6, 0x0a0806), 0.1]];
const dim = (h, k) => new THREE.Color(h).multiplyScalar(k).getHex();
const pal = (m, t, s, n, a, b) => ({ M: tone(m, 0.75), T: tone(dim(t, 0.62), 0.8, 0.22), S: tone(dim(s, 0.8), 0.35, 0.25), N: [[n, 0], [n, 0], [n, 0]], a, b });
export const PALS = {
  tempest: pal(0x3c4a60, 0xb08a48, 0xa8b0b8, 0x243a5c, 0x2a9cff, 0xd8f6ff), veil: pal(0x322a44, 0x8c7ca8, 0x6a6480, 0x281d46, 0x8a3cff, 0xf0d8ff), nova: pal(0x5c2c24, 0xc08a38, 0xb09a7c, 0x521a24, 0xff6a18, 0xfff0b0),
  wisp: pal(0x5c7a74, 0xb8b090, 0xc8ccc0, 0x1c4040, 0x20e0b8, 0xe8fff4), cinder: pal(0x2c2624, 0x8c5a34, 0x5a4c44, 0x4a1410, 0xff3c08, 0xffd070), oracle: pal(0x4a5a4c, 0xc09a48, 0xc0b494, 0x203a34, 0xffb030, 0xfffbe0),
};

// ---- parts
// open limb: slim struts bowed out around an empty middle, tied by rings
function limb(f, bone, a, b, w, P, o = {}) {
  f.on(bone); const d = nrm(sub(b, a)), L = hypot(...sub(b, a)), x = nrm(crs(d, [0.02, 0.05, 1])), y = crs(d, x), n = o.n || 3, t0 = o.t0 || 0.1, t1 = o.t1 || 0.92;
  for (let i = 0; i < n; i++) { const g = i / n * TAU + (o.ph === undefined ? Q : o.ph), front = max(0, -(sin(g) * y[2] + cos(g) * x[2])), pts = []; for (let k = 0; k <= 7; k++) { const u = lerp(t0, t1, k / 7), q = w * (0.42 + 0.72 * Math.pow(sin(PI * Math.pow(k / 7, 0.72)), 0.9)) * (1 - 0.3 * k / 7), c = addv(a, d, L * u); pts.push([...addv(addv(c, x, cos(g) * q), y, sin(g) * q), w * (0.12 + 0.12 * sin(PI * k / 7)) * (o.r || 1)]); } f.a(tube(pts, 5, o.flat || 1), i && o.duo ? P.S : P.M); }
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...d))), R = (t, r, k, p) => { const c = addv(a, d, L * t); f.a(ring(w * r, w * k, 14, 5), p, c[0], c[1], c[2], e.x, e.y, e.z); };
  R(t0 + 0.02, 0.62, 0.13, P.T); R(0.5, 0.98, 0.07, P.T); R(t1 - 0.02, 0.5, 0.12, P.T);
}
const joint = (f, bone, p, r, P, k = 1) => { f.on(bone); f.glow(ball(r * 0.62, 8), 1, ...p); f.a(ring(r, r * 0.2, 14, 5), P.T, p[0], p[1], p[2], 0, Q, 0); if (k > 1) f.a(ring(r * 1.25, r * 0.12, 14, 4), P.M, p[0], p[1], p[2], 0, 0.5, 0); };
const horn = (pts, r, seg = 6) => { const n = 8; return tube(spline(pts.map(p => [...p, 0]), n).map((p, i) => [p[0], p[1], p[2], max(0.012, r * (1 - Math.pow(i / n, 1.6)))]), seg); };

// shared anatomy; o holds the proportions
function body(f, P, o) {
  const hy = o.hy, cy = o.cy, sy = o.sy, sw = o.sw, hw = o.hw, w = o.w, M = f.meta;
  f.bone('hip', null, [0, hy, 0]).bone('spine', 'hip', [0, hy + 0.4, -0.05]).bone('chest', 'spine', [0, cy, 0]).bone('neck', 'chest', [0, sy + 0.12, 0.05]).bone('head', 'neck', [0, sy + (o.nk || 0.5), 0.12]); f.bone('g1', 'chest', [0, cy, o.cz || 0.05]).bone('g2', 'chest', [0, cy, o.cz || 0.05]);
  M.twist = [['spine', 0.45], ['chest', 0.55]]; M.neck = ['neck', 'head']; M.breath = ['chest']; M.spin = [['g1', 'x', 1.1], ['g2', 'y', -1.5]]; M.drift = []; M.wave = []; M.drape = []; const C = [0, cy, o.cz || 0.05];
  // spine: loose vertebrae threaded on light
  f.on('spine'); const nv = 4, y0 = hy + 0.12, y1 = cy - o.rh * 0.35; for (let i = 0; i < nv; i++) { const y = lerp(y0, y1, (i + 0.5) / nv), k = 1 + abs(i - 1.5) * 0.12; f.a(slab([[-0.09, 0.1 * k, 0.09], [0, 0.17 * k, 0.13, -0.02], [0.08, 0.12 * k, 0.1]]), P.S, 0, y, -0.12); f.a(horn([[0, 0, -0.1], [0, -0.02, -0.26], [0, -0.12, -0.4]], 0.05, 5), P.T, 0, y, -0.12); }
  f.flow(['hip', 'spine', 'chest'], [[0, hy - 0.05, 0, w * 0.34], [0, lerp(hy, cy, 0.5), -0.1, w * 0.3], [...C, w * 0.3]], { seg: 6 });
  // pelvis yoke
  f.on('hip'); f.a(ring(hw * 0.86, w * 0.17, 18, 5), P.T, 0, hy, 0, Q); f.glow(gem(w * 0.45, w * 0.8, 6), 1, 0, hy, 0.02); f.both(() => { f.on('hip'); f.a(tube(spline([[0.08, hy + 0.2, -0.16, 0.05], [hw * 0.8, hy + 0.26, -0.12, 0.09], [hw * 1.15, hy + 0.02, 0.04, 0.08], [hw * 0.7, hy - 0.32, 0.2, 0.05], [0.05, hy - 0.42, 0.26, 0.03]], 9), 5), P.M); });
  // ribs: open cage around the core
  f.on('chest'); const n = o.ribs, W = o.rw, D = o.rd; f.both(() => { f.on('chest'); for (let i = 0; i < n; i++) { const u = i / (n - 1 || 1), y = cy + o.rh * (0.55 - u), k = 1 - 0.42 * u * u - 0.08 * (1 - u), gap = o.gap * (1 + u * 0.5); f.a(tube(spline([[0.05, y + 0.12, -D * 0.92, 0.05], [W * k * 0.8, y + 0.1, -D * 0.72, 0.07 * o.rt], [W * k, y - 0.03, 0, 0.075 * o.rt], [W * k * 0.78, y - 0.17, D * 0.8, 0.06 * o.rt], [gap, y - 0.27, D * 1.06, 0.03]], 12), 5, 1), i % 2 ? P.S : P.M); }
    f.a(tube(spline([[0.1, sy + 0.12, -D * 0.8, 0.07], [sw * 0.6, sy + 0.22, -0.1, 0.1], [sw * 0.92, sy + 0.06, 0, 0.12]], 8), 6), P.M); f.a(tube(spline([[0.12, sy - 0.02, D * 0.72, 0.045], [sw * 0.5, sy + 0.1, D * 0.62, 0.06], [sw * 0.88, sy + 0.04, 0.1, 0.07]], 8), 5), P.T); });
  // core and its gyroscope
  const cr = o.core; f.on('chest').glow(ball(cr, 12), 1, ...C); f.on('g1').a(ring(cr * 1.42, cr * 0.09, 22, 5), P.T, ...C); f.on('g2').a(ring(cr * 1.68, cr * 0.07, 24, 4), P.T, ...C, 0.5); f.on('g2').glow(ring(cr * 1.55, cr * 0.03, 24, 3), 3, ...C, 0.5);
  // legs
  if (o.legs !== 0) f.both((s) => {
    const S = f.sfx, K = o.digi, kx = hw * 1.08 + 0.02, hp = [hw, hy - 0.06, 0], kn = [kx + 0.06, hy * (K ? 0.6 : 0.52), K ? 0.42 : 0.26], hk = [kx + 0.04, hy * 0.27, K ? -0.42 : 0], ft = [kx + 0.06, K ? 0.1 : 0.2, K ? 0.12 : 0.02], X = (p) => [p[0] * s, p[1], p[2]];
    f.bone('thigh' + S, 'hip', X(hp)).bone('shin' + S, 'thigh' + S, X(kn)); if (K) f.bone('hock' + S, 'shin' + S, X(hk)).bone('foot' + S, 'hock' + S, X(ft)); else f.bone('foot' + S, 'shin' + S, X(ft)); M.legs.push({ b: K ? ['thigh' + S, 'shin' + S, 'hock' + S, 'foot' + S] : ['thigh' + S, 'shin' + S, 'foot' + S] });
    const lw = o.lw || w; limb(f, 'thigh', hp, kn, lw * 1.15, P, { duo: 1 }); joint(f, 'shin', kn, lw * 0.62, P, 2); f.on('shin').a(horn([[kn[0], kn[1] - 0.1, kn[2] + lw * 0.7], [kn[0], kn[1] + 0.12, kn[2] + lw * 0.95], [kn[0], kn[1] + 0.45, kn[2] + lw * 0.8]], lw * 0.26, 5), P.T);
    if (K) { limb(f, 'shin', kn, hk, lw * 0.82, P, { duo: 1 }); joint(f, 'hock', hk, lw * 0.42, P); f.on('hock').a(tube(spline([[...hk, lw * 0.26], [...mix(hk, ft, 0.5), lw * 0.2], [...ft, lw * 0.22]], 5), 6), P.M); f.a(horn([[hk[0], hk[1], hk[2] - 0.05], [hk[0], hk[1] + 0.25, hk[2] - 0.35], [hk[0], hk[1] + 0.7, hk[2] - 0.45]], lw * 0.25, 5), P.S); } else limb(f, 'shin', kn, ft, lw * 0.95, P, { duo: 1, t1: 0.95 });
    f.on('foot'); const fy = ft[1]; joint(f, 'foot', [ft[0], fy + 0.06, ft[2]], lw * 0.38, P); for (const a of o.toes || [-0.45, 0, 0.45]) f.a(horn([[ft[0], fy + 0.04, ft[2]], [ft[0] + sin(a) * lw * 1.3, fy + 0.02, ft[2] + cos(a) * lw * 1.3], [ft[0] + sin(a) * lw * 2.5, 0.02, ft[2] + cos(a) * lw * 2.5]], lw * 0.36, 6), P.M); f.a(horn([[ft[0], fy + 0.05, ft[2]], [ft[0], fy, ft[2] - lw * 0.9], [ft[0], 0.02, ft[2] - lw * 1.5]], lw * 0.28, 5), P.T);
    const path = K ? [[0, hy, 0, w * 0.2], [...hp, w * 0.24], [...kn, w * 0.24], [...hk, w * 0.18], [...ft, w * 0.12]] : [[0, hy, 0, w * 0.2], [...hp, w * 0.26], [...kn, w * 0.26], [...ft, w * 0.14]], bs = K ? ['hip', 'thigh', 'shin', 'hock', 'foot'] : ['hip', 'thigh', 'shin', 'foot']; f.flow(bs, path, { n: 20 }); f.flow(bs, path.map(q => [q[0], q[1], q[2], w * 0.07]), { n: 34, seg: 3, helix: w * 0.55, turns: 4, ph: s });
  });
  // arms: a caster's stance, elbows back and palms forward
  f.both((s) => {
    const S = f.sfx, sh = [sw, sy, 0], el = o.el || [sw + 0.34, sy - 1.02 * o.al, -0.28], hd = o.hd || [sw + 0.14, sy - 1.22 * o.al, 0.78 * o.al], X = (p) => [p[0] * s, p[1], p[2]], aw = o.aw || w * 0.85;
    f.bone('uarm' + S, 'chest', X(sh)).bone('farm' + S, 'uarm' + S, X(el)).bone('hand' + S, 'farm' + S, X(hd)).bone('pad' + S, 'chest', X([sw * 1.06, sy + 0.2, 0])); (M.arms = M.arms || []).push(S); M.drift.push(['pad' + S, s * 0.8, 0.7, 0, 1.6]);
    joint(f, 'uarm', sh, aw * 0.62, P, 2); limb(f, 'uarm', sh, el, aw * 0.95, P); joint(f, 'farm', el, aw * 0.48, P); limb(f, 'farm', el, hd, aw * 0.9, P, { duo: 1 }); f.on('farm').a(horn([[el[0], el[1], el[2]], [el[0] + 0.08, el[1] + 0.1, el[2] - 0.35], [el[0] + 0.05, el[1] + 0.35, el[2] - 0.75]], aw * 0.3, 5), P.T);
    f.on('hand'); f.glow(ball(aw * 0.3, 7), 1, ...hd); f.a(ring(aw * 0.55, aw * 0.12, 14, 5), P.T, ...hd); for (const a of [-1.9, -0.7, 0.5, 1.7, 3.3]) { const dx = cos(a), dy = sin(a); f.a(horn([[hd[0] + dx * aw * 0.42, hd[1] + dy * aw * 0.42, hd[2]], [hd[0] + dx * aw * 1.0, hd[1] + dy * aw * 1.0, hd[2] + aw * 0.75], [hd[0] + dx * aw * 0.72, hd[1] + dy * aw * 0.72, hd[2] + aw * 1.7]], aw * 0.17, 5), P.S); }
    const path = [[...C, w * 0.2], [...sh, w * 0.22], [...el, w * 0.2], [...hd, w * 0.14]], bs = ['chest', 'uarm', 'farm', 'hand']; f.flow(bs, path, { n: 18 }); f.flow(bs, path.map(q => [q[0], q[1], q[2], w * 0.06]), { n: 30, seg: 3, helix: aw * 0.5, turns: 3.5, ph: s });
  });
  f.flow(['chest', 'neck', 'head'], [[...C, w * 0.2], [0, sy + 0.1, 0, w * 0.16], [0, sy + (o.nk || 0.5) + 0.1, 0.08, w * 0.14]], { n: 8 }); f.on('neck').a(ring(0.2, 0.035, 14, 5), P.T, 0, sy + (o.nk || 0.5) * 0.5, 0.04, Q); f.a(ring(0.15, 0.03, 14, 5), P.S, 0, sy + (o.nk || 0.5) * 0.78, 0.06, Q);
  const hd = f.bones[f.at.handR].q; M.mount = [['handL', -hd[0], hd[1], hd[2] + (o.mz || 0.55)], ['handR', hd[0], hd[1], hd[2] + (o.mz || 0.55)], ['chest', -(sw + 0.55), sy + 0.75, -0.25]]; f.head = [0, sy + (o.nk || 0.5), 0.12];
}
// narrow mask: brow, cheeks, chin; light behind the eyes
function mask(f, P, o = {}) { const [x, y, z] = f.head, k = o.k || 1; f.on('head'); f.a(slab([[-0.3 * k, 0.03, 0.04, 0.14, 0.3], [-0.12 * k, 0.12 * k, 0.1, 0.1, 0.3, 0.05], [0.08 * k, 0.17 * k, 0.14, 0.05, 0.3, 0.07], [0.28 * k, 0.16 * k, 0.15, 0, 0.3, 0.04], [0.42 * k, 0.05 * k, 0.06, -0.06, 0.3]]), P.S, x, y + 0.18, z); f.a(slab([[-0.04, 0.02, 0.03, 0.06], [0.1, 0.05, 0.05, 0.07], [0.5 * k, 0.02, 0.03, -0.02]]), P.T, x, y + 0.22, z + 0.17 * k); f.both(() => { f.on('head'); f.glow(slab([[-0.02, 0.055 * k, 0.03], [0.025, 0.04 * k, 0.03]]), 1, 0.085 * k, y + 0.24, z + 0.18 * k, 0, 0.35, 0.35); f.a(tube(spline([[0.05, y + 0.36 * k + 0.1, z + 0.17 * k, 0.025], [0.17 * k, y + 0.32 * k + 0.05, z + 0.1, 0.035], [0.2 * k, y + 0.1, z - 0.02, 0.02]], 6), 5), P.T); }); }
const flame = (f, bones, x, y, z, h, r, n = 5) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + i, q = r * (i ? 0.55 : 0), k = i ? 0.6 + 0.25 * sin(i * 5) : 1; f.flow(bones, [[x + cos(a) * q, y, z + sin(a) * q, r * 0.45], [x + cos(a) * q * 1.3, y + h * 0.3 * k, z + sin(a) * q * 1.3, r * 0.5], [x + cos(a + 1) * q * 0.7, y + h * 0.65 * k, z + sin(a + 1) * q * 0.7, r * 0.26], [x, y + h * k, z, 0.01]], { kind: 5, n: 8, seg: 6 }); } };

const MAKE = {
  // storm rider: tall conductor horns, coils, raw lightning jumping the gap
  tempest(f, P) {
    body(f, P, { hy: 2.75, cy: 3.98, sy: 4.55, sw: 0.98, hw: 0.4, w: 0.27, ribs: 5, rw: 0.66, rd: 0.42, rh: 1.0, rt: 1, gap: 0.16, core: 0.25, al: 1, digi: 1, nk: 0.5, m3: 1.35 }); mask(f, P);
    f.both((s) => { f.on('chest'); const pts = [[0.42, 4.5, -0.35], [1.0, 5.1, -0.75], [1.12, 6.0, -0.75], [0.78, 6.85, -0.4]]; f.a(horn(pts, 0.15, 7), P.M); f.a(horn([[0.42, 4.2, -0.36], [1.16, 4.7, -0.95], [1.5, 5.6, -1.0]], 0.1, 6), P.S); const c = spline(pts.map(p => [...p, 0]), 10); for (let i = 3; i < 9; i++) f.a(ring(0.24 - i * 0.014, 0.032, 12, 5), P.T, c[i][0], c[i][1], c[i][2], Q - 0.25, 0, -0.35 + i * 0.1); f.glow(ball(0.13, 8), 1, 0.76, 6.9, -0.38); f.flow(['chest'], pts.map((p, i) => [p[0], p[1], p[2], 0.17 - i * 0.03]), { n: 14 });
      f.on('head').a(horn([[0.1, 5.4, 0.1], [0.3, 5.75, 0], [0.26, 6.25, -0.12]], 0.06, 5), P.T); f.on('pad'); for (let i = 0; i < 3; i++) f.a(horn([[0.95 + i * 0.12, 4.82 - i * 0.16, 0.25], [1.3 + i * 0.12, 5.0 - i * 0.2, 0], [1.75 - i * 0.05, 5.25 - i * 0.3, -0.45]], 0.09, 5), i === 1 ? P.T : P.M); });
    for (let i = 0; i < 3; i++) f.flow(['chest'], [[-0.76, 6.88, -0.38, 0.02], [-0.25, 6.7 + i * 0.12, -0.36, 0.028], [0.25, 6.95 - i * 0.12, -0.36, 0.028], [0.76, 6.88, -0.38, 0.02]], { kind: 4, n: 14, seg: 3, seed: i * 0.31 }); for (const s of [1, -1]) f.flow(['chest', 'chest'], [[s * 0.76, 6.88, -0.38, 0.018], [s * 0.4, 6.2, -0.1, 0.022], [s * 0.06, 5.6, 0.1, 0.012]], { kind: 4, n: 12, seg: 3, seed: 0.5 + s * 0.2 });
  },
  // hooded assassin: blade wings adrift behind it, ribbons of violet light
  veil(f, P) {
    body(f, P, { hy: 2.85, cy: 4.0, sy: 4.52, sw: 0.78, hw: 0.32, w: 0.22, ribs: 6, rw: 0.5, rd: 0.36, rh: 1.05, rt: 0.85, gap: 0.1, core: 0.18, al: 1.05, digi: 1, toes: [0], nk: 0.45, m3: 1.2 }); mask(f, P, { k: 0.85 });
    f.on('head'); f.a(lathe([[0.34, -0.1], [0.38, 0.12, 1], [0.35, 0.4], [0.24, 0.66], [0.1, 0.86], [0, 0.98]], 11, 50), P.N, 0, 5.02, -0.02, -0.28, 0, 0, [1, 1, 1.15]); f.both(() => { f.on('head'); f.a(tube(spline([[0.02, 5.98, 0.16, 0.035], [0.3, 5.7, 0.3, 0.045], [0.38, 5.25, 0.3, 0.045], [0.26, 4.86, 0.26, 0.02]], 9), 5), P.T); });
    f.both((s) => { for (let i = 0; i < 4; i++) { const S = f.sfx, a = 0.95 - i * 0.52, bx = 0.5 + i * 0.05, by = 4.55 - i * 0.2, n = 'w' + i; f.bone(n + S, 'chest', [bx * s, by, -0.5]); const L = 2.5 - i * 0.36, d = [cos(a) * 0.86, sin(a), -0.42]; f.on(n); const q = (u, v) => [bx + d[0] * (0.25 + u * L), by + d[1] * (0.25 + u * L) + v, -0.5 + d[2] * (0.25 + u * L)]; f.a(tube([[...q(0, 0), 0.03], [...q(0.18, 0.03), 0.17], [...q(0.5, 0.06), 0.13], [...q(0.8, 0.03), 0.07], [...q(1, -0.02), 0.008]], 6, 0.3), i % 2 ? P.S : P.M); f.a(tube([[...q(0.05, 0.12), 0.02], [...q(0.45, 0.18), 0.03], [...q(0.95, 0.03), 0.01]], 4), P.T); f.flow(['chest', n], [[0.08, 4.4, -0.35, 0.04], [...q(-0.06, 0), 0.05], [...q(0.45, 0.02), 0.03], [...q(0.95, 0), 0.01]], { n: 10, seg: 4 }); f.meta.drift.push([n + S, s * d[0], d[1], d[2] * 0.5, 1.1 + i * 0.2]); }
      const S = f.sfx; f.bone('r1' + S, 'chest', [0.22 * s, 4.4, -0.45]).bone('r2' + S, 'r1' + S, [0.3 * s, 3.5, -0.75]).bone('r3' + S, 'r2' + S, [0.38 * s, 2.6, -1.0]); f.meta.drape.push(['r1' + S, 1], ['r2' + S, 0.8], ['r3' + S, 0.7]); f.veil(['r1', 'r2', 'r3', 'r3'], [[0.22, 4.45, -0.45, 0.12], [0.3, 3.5, -0.8, 0.26], [0.38, 2.6, -1.05, 0.34], [0.46, 1.5, -1.3, 0.22]], { n: 12, curl: 0.3 }); });
    f.bone('t1', 'hip', [0, 2.6, 0.2]).bone('t2', 't1', [0, 1.9, 0.26]); f.meta.drape.push(['t1', 0.8], ['t2', 0.8]); f.veil(['t1', 't2', 't2'], [[0, 2.62, 0.24, 0.12], [0, 1.9, 0.3, 0.2], [0, 1.1, 0.26, 0.1]], { n: 8 });
  },
  // walking star: the sun sits in an open cage, rays standing off its back
  nova(f, P) {
    body(f, P, { hy: 2.7, cy: 3.98, sy: 4.72, sw: 1.36, hw: 0.56, w: 0.36, lw: 0.4, aw: 0.38, ribs: 5, rw: 0.98, rd: 0.68, rh: 1.45, rt: 1.35, gap: 0.42, core: 0.5, cz: 0.12, al: 1.08, nk: 0.42, m3: 1.6, mz: 0.7 }); mask(f, P, { k: 0.95 });
    f.on('chest'); f.glow(ball(0.3, 8), 1, 0, 3.98, 0.12); f.bone('hal', 'chest', [0, 4.75, -0.75]).bone('hal2', 'chest', [0, 4.75, -0.8]); f.meta.spin.push(['hal', 'z', 0.25], ['hal2', 'z', -0.18]); f.on('hal'); f.a(ring(1.35, 0.07, 36, 6), P.T, 0, 4.75, -0.75); f.a(ring(1.12, 0.035, 32, 4), P.M, 0, 4.75, -0.75); f.glow(ring(1.24, 0.045, 40, 4), 3, 0, 4.75, -0.75);
    for (let i = 0; i < 12; i++) { const a = i / 12 * TAU, L = i % 2 ? 0.55 : 0.95; f.on('hal2'); f.a(tube([[0, 0, 0, 0.02], [0, L * 0.25, 0, 0.1], [0, L, 0, 0.008]], 5, 0.5), i % 2 ? P.S : P.T, cos(a) * 1.52, 4.75 + sin(a) * 1.52, -0.8, 0, 0, a - Q); if (i % 2 === 0) f.glow(gem(0.05, 0.16, 5), 1, cos(a) * 1.35, 4.75 + sin(a) * 1.35, -0.72); }
    f.on('head'); for (let i = -2; i <= 2; i++) f.a(horn([[i * 0.06, 5.55, 0.08], [i * 0.15, 5.85 - abs(i) * 0.05, 0], [i * 0.24, 6.35 - abs(i) * 0.2, -0.06]], 0.06, 5), i % 2 ? P.S : P.T);
    f.both((s) => { f.on('pad'); for (let i = 0; i < 3; i++) f.a(ring(0.62 - i * 0.1, 0.06, 20, 5, 0.55), i === 1 ? P.T : P.M, 1.42 + i * 0.07, 4.78 + i * 0.13, 0, 0, Q + 0.25, 0); f.a(horn([[1.6, 5.1, 0.1], [1.95, 5.5, 0], [2.1, 6.05, -0.15]], 0.13, 6), P.T); f.on('farm'); const e = f.bones[f.at['farmR']].q, h = f.bones[f.at['handR']].q; for (let i = 0; i < 2; i++) { const c = mix(e, h, 0.3 + i * 0.35); f.a(ring(0.44 - i * 0.05, 0.04, 18, 5), P.T, c[0], c[1], c[2], -0.2); } });
  },
  // lantern dancer: one great hoop turning round a slender body
  wisp(f, P) {
    body(f, P, { hy: 2.95, cy: 4.0, sy: 4.45, sw: 0.68, hw: 0.28, w: 0.19, ribs: 5, rw: 0.42, rd: 0.32, rh: 0.9, rt: 0.8, gap: 0.12, core: 0.2, al: 1.08, digi: 1, toes: [0], nk: 0.42, m3: 1.3 });
    const y = 5.12; f.on('head'); f.glow(ball(0.17, 10), 1, 0, y, 0.12); f.a(ring(0.27, 0.03, 18, 5), P.T, 0, y, 0.12, Q); f.both(() => { f.on('head'); f.a(tube(spline([[0.02, y - 0.34, 0.16, 0.03], [0.25, y - 0.12, 0.18, 0.04], [0.29, y + 0.18, 0.06, 0.04], [0.1, y + 0.45, 0, 0.04], [0.06, y + 0.95, -0.2, 0.012]], 12), 5), P.S); f.a(horn([[0.24, y + 0.1, 0], [0.62, y + 0.5, -0.25], [0.7, y + 1.3, -0.65]], 0.045, 5), P.T); f.glow(ball(0.055, 6), 1, 0.7, y + 1.34, -0.67); }); flame(f, ['head'], 0, y + 0.08, 0.08, 0.75, 0.2, 4);
    f.bone('hp', 'chest', [0, 3.8, 0]).bone('hoop', 'hp', [0, 3.8, 0]); f.meta.spin.push(['hoop', 'z', 0.7]); f.meta.wave.push(['hp', 0.16, 0.6]); f.on('hoop'); f.a(ring(1.72, 0.055, 48, 6, 0.44), P.T, 0, 3.8, 0); f.a(ring(1.72, 0.055, 48, 6, 0.44), P.M, 0, 3.8, 0, 0, 0, PI); f.glow(ring(1.72, 0.028, 56, 4), 3, 0, 3.8, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; f.a(gem(0.09, 0.24, 5), P.S, cos(a) * 1.72, 3.8 + sin(a) * 1.72, 0, 0, 0, a - Q); f.glow(ball(0.05, 6), 1, cos(a) * 1.94, 3.8 + sin(a) * 1.94, 0); }
    f.both((s) => { const S = f.sfx; f.bone('r1' + S, 'hip', [0.2 * s, 2.9, -0.15]).bone('r2' + S, 'r1' + S, [0.32 * s, 2.1, -0.4]); f.meta.drape.push(['r1' + S, 1.1], ['r2' + S, 0.9]); f.veil(['r1', 'r2', 'r2'], [[0.18, 2.95, -0.12, 0.08], [0.36, 2.1, -0.45, 0.24], [0.55, 1.2, -0.75, 0.12]], { n: 9, curl: 0.3 }); f.on('pad').a(horn([[0.7, 4.6, 0], [1.05, 4.85, -0.1], [1.4, 5.4, -0.3]], 0.07, 5), P.S); });
  },
  // living furnace: black iron ribs round a fire that never goes out
  cinder(f, P) {
    body(f, P, { hy: 2.6, cy: 3.85, sy: 4.5, sw: 1.12, hw: 0.48, w: 0.31, lw: 0.34, aw: 0.32, ribs: 6, rw: 0.82, rd: 0.58, rh: 1.3, rt: 1.25, gap: 0.2, core: 0.34, al: 1.05, nk: 0.38, m3: 1.7, mz: 0.65 });
    flame(f, ['chest'], 0, 3.5, 0.05, 1.15, 0.42, 6); const y = 5.0; f.on('head'); f.glow(ball(0.16, 8), 1, 0, y + 0.05, 0.1); f.both(() => { f.on('head'); f.a(tube(spline([[0.02, y - 0.32, 0.3, 0.05], [0.24, y - 0.18, 0.24, 0.06], [0.3, y + 0.16, 0.06, 0.06], [0.24, y + 0.5, -0.02, 0.045], [0.36, y + 0.9, -0.05, 0.012]], 10), 5), P.M); f.a(tube(spline([[0.02, y - 0.2, 0.36, 0.04], [0.1, y + 0.06, 0.33, 0.05], [0.12, y + 0.36, 0.2, 0.04], [0.14, y + 0.72, 0.16, 0.01]], 8), 5), P.T); }); f.a(ring(0.3, 0.045, 16, 5), P.T, 0, y + 0.2, 0.06, Q); flame(f, ['head'], 0, y + 0.05, 0.06, 1.25, 0.3, 6);
    f.both((s) => { f.on('pad'); const X = 1.3, Y = 4.78; f.a(lathe([[0.05, -0.2], [0.2, -0.12, 1], [0.36, 0.12], [0.4, 0.2, 1], [0.32, 0.2, 2], [0.12, -0.02, 2], [0, -0.02, 2]], 12, 30), P.M, X, Y, 0); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; f.a(horn([[X + cos(a) * 0.36, Y + 0.12, sin(a) * 0.36], [X + cos(a) * 0.5, Y + 0.36, sin(a) * 0.5], [X + cos(a) * 0.4, Y + 0.68, sin(a) * 0.4]], 0.05, 5), i % 2 ? P.T : P.M); } flame(f, ['pad'], X, Y + 0.05, 0, 0.95, 0.3, 5); f.on('chest').a(horn([[0.5, 4.5, -0.5], [0.85, 5.0, -0.95], [0.75, 5.7, -1.15]], 0.12, 6), P.M); });
    f.on('hip'); f.both(() => { f.on('hip'); for (let i = 0; i < 6; i++) f.a(ring(0.075, 0.022, 8, 4), P.T, 0.4, 2.42 - i * 0.12, 0.3, 0, i % 2 ? Q : 0); f.glow(gem(0.07, 0.14, 5), 1, 0.4, 1.62, 0.3); });
  },
  // floating seer: no legs at all, a bell of rings and light under a turning astrolabe
  oracle(f, P) {
    body(f, P, { legs: 0, hy: 2.7, cy: 3.95, sy: 4.5, sw: 0.9, hw: 0.42, w: 0.25, ribs: 5, rw: 0.58, rd: 0.42, rh: 1.0, rt: 0.95, gap: 0.14, core: 0.27, al: 1.12, nk: 0.55, m3: 1.5 }); mask(f, P, { k: 1.1 });
    let par = 'hip'; for (let i = 0; i < 4; i++) { const y = 2.35 - i * 0.44, R = 0.6 + i * 0.2 - (i === 3 ? 0.12 : 0), n = 'b' + i; f.bone(n, par, [0, y, 0]); f.meta.drape.push([n, 0.4]); f.on(n); f.a(ring(R, 0.05, 30, 5), i % 2 ? P.S : P.T, 0, y, 0, Q); f.glow(ring(R * 0.9, 0.022, 30, 3), 3, 0, y, 0, Q); for (let j = 0; j < 8; j++) { const a = (j + i * 0.5) / 8 * TAU; f.a(tube([[cos(a) * R, y + 0.02, sin(a) * R, 0.02], [cos(a) * R * 1.03, y - 0.16, sin(a) * R * 1.03, 0.075], [cos(a) * R * 1.06, y - 0.42, sin(a) * R * 1.06, 0.008]], 5, 0.7), j % 2 ? P.M : P.S); } par = n; }
    for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; f.veil(['hip', 'b0', 'b1', 'b2', 'b3'], [[cos(a) * 0.3, 2.6, sin(a) * 0.3, 0.12], [cos(a) * 0.56, 2.1, sin(a) * 0.56, 0.26], [cos(a) * 0.76, 1.5, sin(a) * 0.76, 0.34], [cos(a) * 0.8, 0.7, sin(a) * 0.8, 0.3]], { n: 10, dir: [-sin(a), 0, cos(a)] }); } f.flow(['hip', 'b1', 'b3'], [[0, 2.7, 0, 0.1], [0, 1.8, 0, 0.07], [0, 0.7, 0, 0.015]], { n: 10 });
    f.bone('as0', 'chest', [0, 5.0, -0.62]).bone('as1', 'as0', [0, 5.0, -0.62]).bone('as2', 'as0', [0, 5.0, -0.62]); f.meta.spin.push(['as0', 'z', 0.2], ['as1', 'x', 0.55], ['as2', 'y', 0.42]); f.on('as0'); f.a(ring(1.45, 0.06, 40, 6), P.T, 0, 5.0, -0.62); f.glow(ring(1.33, 0.035, 40, 4), 3, 0, 5.0, -0.62); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; f.a(gem(0.09, i % 2 ? 0.2 : 0.36, 5), P.T, cos(a) * 1.6, 5.0 + sin(a) * 1.6, -0.62, 0, 0, a - Q); } f.on('as1').a(ring(1.18, 0.035, 34, 5), P.S, 0, 5.0, -0.62); f.glow(ball(0.1, 7), 1, 1.18, 5.0, -0.62); f.on('as2').a(ring(0.96, 0.03, 30, 5), P.M, 0, 5.0, -0.62); f.glow(ball(0.08, 7), 1, 0, 5.96, -0.62);
    f.on('head'); for (let i = -1; i <= 1; i++) f.a(horn([[i * 0.1, 5.55, 0.08], [i * 0.24, 5.95, 0], [i * 0.2, 6.5 - abs(i) * 0.25, -0.08]], 0.05, 5), P.T); f.both((s) => { const S = f.sfx; f.bone('sl' + S, 'farm' + S, [1.2 * s, 3.4, -0.2]); f.meta.drape.push(['sl' + S, 0.7]); f.veil(['farm', 'sl', 'sl'], [[1.18, 3.3, 0.1, 0.32], [1.25, 2.7, 0, 0.36], [1.3, 1.9, -0.15, 0.2]], { n: 8, dir: [0, 0.2, 1] }); });
  },
};
export const asBody = (id) => { const n = 'asc_' + id; if (!hasBody(n)) { const f = new Forge(n); MAKE[id](f, PALS[id]); f.done(); } return n; };
export const formOf = (id) => MAKE[id];
export const addForm = (id, p, fn) => { PALS[id] = p; MAKE[id] = fn; };
export { pal as ascPal, body as ascFrame, mask as ascMask, limb as ascLimb, joint as ascJoint, horn as ascHorn, flame as ascFlame, spline as ascSpline, slab as ascSlab };

// ---- weapons: foci held in the air in front of the palms, not guns
const FOCI = {
  arc(f, P) { f.both(() => { f.on('r'); f.a(horn([[0.1, 0, -0.35], [0.34, 0.05, 0.4], [0.16, 0.02, 1.35]], 0.09, 6), P.M); f.a(ring(0.13, 0.025, 10, 4), P.T, 0.3, 0.05, 0.4); f.a(ring(0.11, 0.022, 10, 4), P.T, 0.27, 0.05, 0.75); }); f.a(ring(0.26, 0.045, 16, 5), P.T, 0, 0, -0.2); f.glow(ball(0.17, 9), 1, 0, 0, 0.35); for (let i = 0; i < 3; i++) f.flow(['r'], [[-0.18, 0, 1.25 - i * 0.4, 0.014], [0, 0.05, 1.3 - i * 0.4, 0.02], [0.18, 0, 1.25 - i * 0.4, 0.014]], { kind: 4, n: 8, seg: 3, seed: i * 0.3 }); },
  stormbolt(f, P) { f.on('r'); f.a(slab([[-0.6, 0.02, 0.02], [-0.2, 0.13, 0.13], [0.3, 0.15, 0.15], [1.7, 0.01, 0.01]]), P.S, 0, 0, 0, Q); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + Q; f.a(horn([[cos(a) * 0.12, sin(a) * 0.12, -0.3], [cos(a) * 0.4, sin(a) * 0.4, 0.2], [cos(a) * 0.24, sin(a) * 0.24, 1.0]], 0.07, 5), P.M); } for (let i = 0; i < 4; i++) f.a(ring(0.3 - i * 0.035, 0.026, 16, 4), P.T, 0, 0, 0.1 + i * 0.28); f.flow(['r'], [[0, 0.1, -0.3, 0.05], [0, 0.17, 0.4, 0.045], [0, 0.05, 1.5, 0.01]], { n: 9 }); f.glow(ball(0.1, 7), 1, 0, 0, 1.62); },
  needle(f, P) { f.on('r'); f.a(ring(0.3, 0.04, 18, 5), P.T, 0, 0, 0); f.glow(ring(0.22, 0.02, 18, 3), 3, 0, 0, 0.02); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU, x = cos(a) * 0.3, y = sin(a) * 0.3, z = i % 2 ? 0.15 : 0; f.a(tube([[x * 1.2, y * 1.2, z - 0.35, 0.01], [x * 1.1, y * 1.1, z, 0.06], [x * 0.7, y * 0.7, z + 0.95, 0.005]], 5), i % 2 ? P.S : P.M); } f.glow(tube([[0, 0, -0.2, 0.02], [0, 0, 0.1, 0.07], [0, 0, 1.15, 0.005]], 6), 1); },
  voidlash(f, P) { f.on('r'); f.a(ball(0.21, 10), [[0x08040c, 0.9], [0x08040c, 0.9]], 0, 0, 0.35); f.a(ring(0.36, 0.035, 20, 5), P.T, 0, 0, 0.35, 0.5); f.a(ring(0.46, 0.028, 22, 4), P.M, 0, 0, 0.35, -0.4, 0.5); f.glow(ring(0.27, 0.035, 22, 5), 3, 0, 0, 0.35); f.both(() => { f.on('r'); f.a(horn([[0.06, 0, -0.35], [0.5, 0.05, 0.2], [0.14, 0, 1.05]], 0.08, 6), P.S); }); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; f.flow(['r'], [[cos(a) * 0.32, sin(a) * 0.32, 0.35, 0.03], [cos(a + 1) * 0.24, sin(a + 1) * 0.24, 0.75, 0.025], [0, 0, 1.3, 0.008]], { n: 9, seg: 4 }); } },
  starfire(f, P) { f.on('r'); f.glow(ball(0.27, 10), 1, 0, 0, 0.35); f.a(ring(0.44, 0.045, 22, 5), P.T, 0, 0, 0.35); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; f.a(tube([[cos(a) * 0.46, sin(a) * 0.46, 0.3, 0.05], [cos(a) * (i % 2 ? 0.62 : 0.78), sin(a) * (i % 2 ? 0.62 : 0.78), 0.55, 0.008]], 5), i % 2 ? P.S : P.T); } for (let i = 0; i < 3; i++) { const a = i / 3 * TAU; f.a(horn([[0, 0, -0.35], [cos(a) * 0.4, sin(a) * 0.4, 0], [cos(a) * 0.42, sin(a) * 0.42, 0.4]], 0.06, 5), P.M); } },
  cinderlance(f, P) { f.on('r'); f.a(slab([[-0.5, 0.05, 0.05], [-0.1, 0.12, 0.09], [0.2, 0.09, 0.06], [1.75, 0.01, 0.01]]), P.M, 0, 0, 0, Q); f.both(() => { f.on('r'); f.a(horn([[0.08, 0, 0], [0.42, 0, 0.12], [0.36, 0, 0.62]], 0.07, 5), P.T); }); f.a(ring(0.2, 0.035, 14, 5), P.T, 0, 0, 0.05); for (let i = 0; i < 4; i++) { const z = 0.3 + i * 0.3; f.flow(['r'], [[0, 0.02, z, 0.1], [0, 0.16, z + 0.12, 0.08], [0.02 * (i - 1.5), 0.42 - i * 0.05, z + 0.02, 0.008]], { kind: 5, n: 6, seg: 5 }); } f.flow(['r'], [[0, 0, -0.2, 0.05], [0, 0.07, 0.6, 0.09], [0, 0, 1.75, 0.01]], { n: 9 }); },
};
export function focus(wid, id) { const n = 'fo_' + wid + '_' + id; if (!hasBody(n)) { const f = new Forge(n); f.bone('r', null, [0, 0, 0]); FOCI[wid](f, PALS[id]); f.done(); } return bodyInfo(n); }

const RCOL = [null, [0x40d860, 0xd8ffe0], [0x2a90ff, 0xe0f2ff], [0xa050ff, 0xf4e4ff], [0xffa020, 0xfff2c8]], quiet = () => new THREE.MeshLambertMaterial();
// playable Ascendant: same interface as a mech suit (mechs.js)
export function buildAscended(id, ch, isAlly, wl, weaponModel, materials) {
  if (!MAKE[id]) id = 'tempest'; const P = PALS[id], rar = max(0, min(4, ch.rarity | 0)), scale = ch.scale * (isAlly === true ? 0.82 : 1), mat = frameMat(), en = energyMat(P.a, P.b); if (rar) { mat.color.lerp(new THREE.Color(RCOL[rar][1]), 0.12 + rar * 0.05); en.uniforms.uB.value.lerp(new THREE.Color(RCOL[rar][1]), 0.5); }
  const rig = new Rig(asBody(id), { mat, fx: en, scale, local: true }), root = new THREE.Group(); root.add(rig.root); const info = rig.L, hv = !info.meta.legs.length, H = 2.6;
  let ringM = null; if (isAlly) { ringM = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 20).rotateX(-Q), new THREE.MeshBasicMaterial({ color: ch.accent, transparent: true, opacity: 0.7, depthWrite: false })); ringM.position.y = 0.08; ringM.scale.setScalar(scale); root.add(ringM); }
  let M = null; const other = () => M || (M = materials(ch)), mats = { body: mat, accent: quiet(), lit: quiet(), glow: quiet() }, mounts = [...info.meta.mount]; { const c = mounts[2]; mounts.push([c[0], -c[1], c[2], c[3]], [c[0], 0, c[2] + 1.35, c[3] - 0.75]); }   // 4: other shoulder, 5: high behind the head
  const wmodels = (wl || ch.weapons).map((w, i) => { if (!w) return null; const at = mounts[i % mounts.length], group = new THREE.Group(), barrel = new THREE.Group(); group.add(barrel); if (FOCI[w]) { const q = focus(w, id), a = new THREE.Mesh(q.geo, mat), b = new THREE.Mesh(q.fx, en); b.renderOrder = 3; a.userData.dyn = b.userData.dyn = true; barrel.add(a, b); } else { const wm = weaponModel(w, 'tempest', other()); group.add(wm.group); barrel.userData.arcs = wm.barrel.userData.arcs; } rig.attach(at[0], at[1], at[2], at[3], group); return { group, barrel, y: at[2] }; });
  const md = { root, rig, ring: ringM, scale, H, P: { L2: 1 }, tw: 2, th: 2, td: 1.4, lean: 0, legsG: new THREE.Group(), torso: new THREE.Group(), legs: [], wmodels, mats, creature: true, energy: en };
  md.mounts = mounts.map(a => ({ x: a[1], y: a[2] - H - 0.45, z: a[3] })); md.vents = [-1, 1].map(s => ({ x: s * 0.4, y: 1.9, z: -0.6 })); md.matList = [mat]; if (M) md.matList.push(M.body, M.accent, M.lit, M.glow);
  const S = { x: 0, z: 0, y: 0, aim: 0, strike: [0, 0], power: 0, crouch: 0, dead: 0, pitch: 0, lunge: 0, tuck: false }; let pw = 0;
  md.pose = (dt, o) => {
    S.x = o.x || 0; S.z = o.z || 0; S.aim = o.aim || 0; S.dead = o.dead || 0; S.crouch = o.crouch || 0; S.tuck = !!o.leap; S.pitch = o.boost ? 0.25 : 0; const fire = o.fire || 0, want = max(fire * 0.55, o.heat > 0.75 ? (o.heat - 0.75) * 3 : 0, o.boost ? 0.6 : 0, o.super ? 1 : 0); pw += (want - pw) * min(1, dt * (want > pw ? 14 : 4)); S.power = pw; S.strike[0] = S.strike[1] = 0;
    S.y = hv ? 0.25 + sin(rig.t * 1.5) * 0.12 : 0; rig.update(dt, S); const lamp = o.lamp === undefined ? 1 : o.lamp, U = en.uniforms; U.uT.value = rig.t; U.uPow.value = pw; U.uOp.value = lamp * (o.op === undefined ? 1 : o.op); wmodels.forEach((w, i) => { if (w) { w.group.position.y += sin(rig.t * 2 + i * 2) * 0.05; w.barrel.rotation.z = i < 2 ? 0 : sin(rig.t) * 0.2; } });
  };
  for (let i = 0; i < 4; i++) md.pose(0.02, {}); return md;
}
export function buildAscendedWreck(id, scale) { const mat = frameMat(), r = new Rig(asBody(MAKE[id] ? id : 'tempest'), { mat, scale, local: true }), g = new THREE.Group(); mat.color.setHex(0x5a5450); g.add(r.root); for (let i = 0; i < 50; i++) r.update(0.04, { x: 0, z: 0, aim: 0, dead: 1 }); g.visible = false; return g; }
