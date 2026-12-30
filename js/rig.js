// Living bodies: skinned creatures sculpted offline (tools/sculpt -> bodies.bin) and moved by rules instead of clips. Feet are planted in the
// world and step when the body leaves them behind, the spine twists toward the aim, tails lag, chests breathe. One draw call per creature.
import * as THREE from 'three';
import { getTex } from './tex.js';
import { MECH_U, FX_GLSL } from './levelfx.js';

const { sin, cos, abs, min, max, hypot, atan2, sqrt, PI } = Math, TAU = PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), wrap = (a) => { a %= TAU; return a > PI ? a - TAU : a < -PI ? a + TAU : a; }, sm = (t) => t * t * (3 - 2 * t);

// ---- library
const LIB = new Map();
function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n;
  for (const m of head) {
    const V = m.n, o = m.o.map(v => v + base), P16 = new Uint16Array(buf, o[0], V * 3), P = new Float32Array(V * 3); for (let i = 0; i < V * 3; i++) P[i] = m.lo[i % 3] + P16[i] / 65535 * (m.hi[i % 3] - m.lo[i % 3]);
    const C8 = new Uint8Array(buf, o[2], V * 4), C = new Float32Array(V * 3); for (let i = 0; i < V; i++) for (let j = 0; j < 3; j++) { const c = C8[i * 4 + j] / 255; C[i * 3 + j] = c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    const M8 = new Uint8Array(buf, o[3], V * 4), F = new Uint8Array(V * 4); for (let i = 0; i < V; i++) { F[i * 4] = M8[i * 4]; F[i * 4 + 1] = M8[i * 4 + 1]; F[i * 4 + 2] = M8[i * 4 + 2]; F[i * 4 + 3] = C8[i * 4 + 3]; }
    const g = new THREE.BufferGeometry(), A = (n, a, s, nm) => g.setAttribute(n, new THREE.BufferAttribute(a, s, nm));
    A('position', P, 3); A('normal', new Int8Array(buf, o[1], V * 4), 4, true); A('color', C, 3); A('aFx', F, 4, true); A('skinIndex', new Uint8Array(buf, o[4], V * 4), 4); A('skinWeight', new Uint8Array(buf, o[5], V * 4), 4, true);
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o[6], m.t), 1)); { const c = [0, 1, 2].map(i => (m.lo[i] + m.hi[i]) / 2), rr = hypot(m.hi[0] - m.lo[0], m.hi[1] - m.lo[1], m.hi[2] - m.lo[2]) / 2; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, c[1], 0), rr * 1.15 + abs(c[2])); }
    const idx = {}; m.bones.forEach((b, i) => { idx[b[0]] = i; }); LIB.set(m.name, { geo: g, bones: m.bones.map(b => ({ n: b[0], p: b[1], q: [b[2], b[3], b[4]] })), idx, meta: m.meta, lo: m.lo, hi: m.hi });
  }
}
{ const get = () => fetch(new URL('./bodies.bin', import.meta.url)).then(r => { if (!r.ok) throw new Error('bodies.bin ' + r.status); return r.arrayBuffer(); }), later = (ms) => new Promise(f => setTimeout(f, ms)); await get().catch(() => later(500).then(get)).catch(() => later(1500).then(get)).then(unpack).catch(e => { if (window.bootFail) window.bootFail(); throw e; }); }
export const hasBody = (n) => LIB.has(n);
export const bodyInfo = (n) => LIB.get(n);
// bodies built in code (ascend.js): { geo, fx (second geometry on the same bones), bones:[{n,p,q}], meta, lo, hi }
export function addBody(name, b) { b.idx = {}; b.bones.forEach((x, i) => { b.idx[x.n] = i; }); LIB.set(name, b); return b; }

// ---- skin: wrapped light with blood under it, pebbled bump from one texture, wet highlights, and glowing tissue that swells and dims
export function fleshMat(glow, mark) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), u = { uGlow: { value: new THREE.Color(glow) }, uMark: { value: new THREE.Color(mark === undefined ? glow : mark) }, uSkin: { value: getTex('skin') }, uPulse: { value: 1 }, uWet: { value: 1 }, uBone: { value: new THREE.Color(0xffffff) } };
  m.userData.u = u; m.userData.glow = u.uGlow.value;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, MECH_U, u);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFx; varying vec4 vFx; varying vec3 vWP, vBP, vBN;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vBP = position; vBN = normal; vFx = aFx;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFx; varying vec3 vWP, vBP, vBN; uniform vec3 uPlayer, uGlow, uMark, uBone; uniform sampler2D uSkin; uniform float uPulse, uWet; vec2 skH;\n#define vFx clamp(vFx, 0.0, 1.0)\nvec3 nrm(vec3 v, vec3 d){ float l = dot(v, v); return l > 1e-10 ? v * inversesqrt(l) : d; }\n' + FX_GLSL)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = nrm(normal, vec3(0.0, 0.0, 1.0)); if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 0.0, 1.0);   // edge pixels (MSAA) can carry a zero normal: one bad pixel becomes a black block after bloom
        { vec3 w = pow(abs(nrm(vBN, vec3(0.0, 1.0, 0.0))), vec3(4.0)); w /= w.x + w.y + w.z; vec3 q = vBP * mix(vec3(0.62), vec3(1.15, 0.2, 0.8), vFx.y);
          skH = texture2D(uSkin, q.zy).rg * w.x + texture2D(uSkin, q.xz).rg * w.y + texture2D(uSkin, q.xy).rg * w.z;
          vec3 fw = fwidth(q); float amt = mix(0.05, 0.03, vFx.x) * (1.0 - vFx.w) / (1.0 + dot(fw, fw) * 1400.0); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float dt = dot(sx, r1);
          vec3 gr = sign(dt) * (dFdx(skH.r) * r1 + dFdy(skH.r) * r2) * amt; normal = nrm(abs(dt) * normal - gr, normal); }`)
      .replace('#include <opaque_fragment>', `
        { vec3 N = normalize(normal), V = normalize(vViewPosition), Ns = nrm(mix(N, nrm(vNormal, N), 0.6), N), wn = normalize((vec4(N, 0.0) * viewMatrix).xyz), R = (vec4(reflect(-V, Ns), 0.0) * viewMatrix).xyz; float nv = clamp(dot(N, V), 0.0, 1.0);
          float cav = smoothstep(0.12, 0.6, skH.r), tone = (0.55 + 0.6 * skH.g) * mix(0.62, 1.12, cav); vec3 bt = mix(vec3(1.0), uBone, vFx.x); outgoingLight *= bt; vec3 alb = diffuseColor.rgb * bt; float soft = 1.0 - vFx.x;
          outgoingLight *= tone;
          outgoingLight += alb * tone * vec3(0.3, 0.1, 0.06) * soft * (0.12 + 0.3 * pow(1.0 - nv, 1.5));                                     // blood under the skin
          outgoingLight += alb * tone * vec3(1.0, 0.84, 0.62) * pow(max(wn.y, 0.0), 1.5) * 0.42;
          float sp = pow(max(dot(R, vec3(0.37, 0.60, 0.71)), 0.0), mix(26.0, 12.0, vFx.x)), sp2 = pow(max(dot(R, normalize(vec3(-0.5, 0.5, -0.7))), 0.0), 9.0);
          outgoingLight += (vec3(1.0, 0.88, 0.72) * sp * 0.3 + vec3(0.35, 0.5, 0.8) * sp2 * 0.16) * uWet * mix(cav, 0.35, vFx.x) * (0.6 + vFx.y * 0.8);
          outgoingLight += (alb * 0.9 + 0.035) * pow(1.0 - nv, 3.0) * mix(vec3(0.35, 0.55, 0.95), vec3(1.0, 0.6, 0.34), clamp(wn.z * 0.5 + 0.5, 0.0, 1.0)) * 0.85;
          outgoingLight += (alb * 1.3 + 0.015) * fxLit(vWP, wn) * 0.8;
          outgoingLight *= mix(0.6, 1.0, smoothstep(0.0, 2.6, vWP.y));
          float vn = smoothstep(0.30, 0.52, texture2D(uSkin, vBP.xy * 0.42 + vBP.z * 0.3).r); vec3 gl = uGlow * uGlow * (0.10 + 0.95 * pow(nv, 2.6)) * mix(0.35, 1.1, vn) * uPulse + uGlow * 0.55 * pow(nv, 7.0) * uPulse + vec3(1.0, 0.95, 0.85) * sp * 0.55 + uGlow * 0.10; outgoingLight = mix(outgoingLight, gl + totalEmissiveRadiance, vFx.w);
          outgoingLight += uMark * vFx.z * (0.35 + 0.65 * uPulse) * 0.8; outgoingLight = max(outgoingLight, vec3(0.0)); }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'flesh2'; return m;
}

// ---- small quaternion helpers on flat arrays (no garbage)
const qm = (o, oi, a, ai, b, bi) => { const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3]; o[oi] = ax * bw + aw * bx + ay * bz - az * by; o[oi + 1] = ay * bw + aw * by + az * bx - ax * bz; o[oi + 2] = az * bw + aw * bz + ax * by - ay * bx; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz; };
const _r = [0, 0, 0]; const qv = (q, i, x, y, z) => { const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); _r[0] = x + w * tx + b * tz - c * ty; _r[1] = y + w * ty + c * tx - a * tz; _r[2] = z + w * tz + a * ty - b * tx; return _r; };
const qe = (o, i, x, y, z) => { const cx = cos(x / 2), sx = sin(x / 2), cy = cos(y / 2), sy = sin(y / 2), cz = cos(z / 2), sz = sin(z / 2); o[i] = sx * cy * cz + cx * sy * sz; o[i + 1] = cx * sy * cz - sx * cy * sz; o[i + 2] = cx * cy * sz - sx * sy * cz; o[i + 3] = cx * cy * cz + sx * sy * sz; };   // YXZ order
// rotation that carries the frame (d0, p0) onto (d, p): d = bone direction, p = which way the joint bends
const _m1 = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _q = new THREE.Quaternion();
function frame(m, dx, dy, dz, px, py, pz) { _a.set(dx, dy, dz).normalize(); _b.set(px, py, pz); _b.addScaledVector(_a, -_a.dot(_b)); if (_b.lengthSq() < 1e-8) _b.set(0, 0, 1).addScaledVector(_a, -_a.z); _b.normalize(); _c.crossVectors(_a, _b); m.makeBasis(_a, _b, _c); return m; }

let STAMP = 1;
export class Rig {
  // o: scale, glow, mark (rarity lights), mat (shared material)
  constructor(name, o = {}) {
    const L = this.L = LIB.get(name); this.name = name; this.meta = L.meta; const n = this.n = L.bones.length; this.scale = o.scale || 1;
    this.mat = o.mat || fleshMat(o.glow || 0xffa040, o.mark); this.root = new THREE.Group(); this.root.userData.dyn = true;
    const sk = this.skeleton = new THREE.Skeleton(Array.from({ length: n }, () => new THREE.Bone())); sk.update = () => { if (sk.boneTexture) sk.boneTexture.needsUpdate = this.dirty; this.dirty = false; };   // matrices are written below, straight in body space
    const m = this.mesh = new THREE.SkinnedMesh(L.geo, this.mat); m.bindMode = 'detached'; m.bind(sk, new THREE.Matrix4()); m.frustumCulled = o.cull !== false; m.userData.dyn = true; m.boundingSphere = L.geo.boundingSphere; m.boundingBox = new THREE.Box3(new THREE.Vector3(...L.lo), new THREE.Vector3(...L.hi)); this.root.add(m); if (L.fx && o.fx) { const f = this.fx = new THREE.SkinnedMesh(L.fx, o.fx); f.bindMode = 'detached'; f.bind(sk, new THREE.Matrix4()); f.boundingSphere = m.boundingSphere; f.boundingBox = m.boundingBox; f.frustumCulled = m.frustumCulled; f.userData.dyn = true; f.renderOrder = 3; this.root.add(f); } this.root.scale.setScalar(this.scale);
    this.q = new Float32Array(n * 4); this.p = new Float32Array(n * 3); this.lq = new Float32Array(n * 4); this.s = new Float32Array(n).fill(1); for (let i = 0; i < n; i++) this.lq[i * 4 + 3] = 1;
    const B = L.bones, I = L.idx, M = L.meta, rp = (nm) => B[I[nm]].q; this.B = B; this.I = I;
    this.off = B.map(b => (b.p < 0 ? b.q : [b.q[0] - B[b.p].q[0], b.q[1] - B[b.p].q[1], b.q[2] - B[b.p].q[2]]));
    this.legs = M.legs.map((l, i) => { const b = l.b.map(x => I[x]), J = l.b.map(rp), k = b.length, ft = J[k - 1], hipP = J[0], a = hypot(...sub(J[1], J[0])), c = hypot(...sub(J[2], J[1])), u = sub(J[2], J[0]), t = dot(sub(J[1], J[0]), u) / dot(u, u), pole = [J[1][0] - J[0][0] - u[0] * t, J[1][1] - J[0][1] - u[1] * t, J[1][2] - J[0][2] - u[2] * t];
      const L = { b, J, k, par: B[b[0]].p, foot: ft, a, c, m: k === 4 ? sub(J[2], J[3]) : null, pole, side: ft[0] < 0 ? -1 : 1, len: a + c + (k === 4 ? hypot(...sub(J[3], J[2])) : 0), wx: 0, wz: 0, sx: 0, sz: 0, sw: -1, d: 0.3, lift: 0, front: ft[2], skip: b.slice() };
      const fr = (x, y) => frame(new THREE.Matrix4(), ...sub(y, x), ...pole).invert(); L.f0 = fr(J[0], J[1]); L.f1 = fr(J[1], J[2]); if (k === 4) L.f2 = frame(new THREE.Matrix4(), ...sub(J[3], J[2]), 0, 0, 1).invert(); return L; });
    const legB = new Set(this.legs.flatMap(l => l.b)); this.fk = B.map((_, i) => !legB.has(i)); this.hip = I[M.hip]; this.nl = this.legs.length;
    this.twist = (M.twist || []).map(([n, k]) => [I[n], k]); this.neck = (M.neck || []).map(n => I[n]); this.tail = (M.tail || []).map(n => I[n]); this.ty = this.tail.map(() => 0); this.tp = this.tail.map(() => 0); this.breath = (M.breath || []).map(n => I[n]); this.jig = (M.jiggle || []).map(n => I[n]); this.jaw = I[M.jaw];
    this.arms = (M.arms || []).map(s => ({ s: s === 'L' ? -1 : 1, u: I['uarm' + s], f: I['farm' + s], h: I['hand' + s], sc: I['scy' + s] }));
    const nm = (a) => (a || []).map(n => I[n]); this.petals = nm(M.petals); this.wings = nm(M.wings); this.worm = nm(M.worm); this.dp = new Float32Array(n * 3); this.spin = (M.spin || []).map(w => [I[w[0]], w[1], w[2], 0]); this.drift = (M.drift || []).map(w => [I[w[0]], w[1], w[2], w[3], w[4]]); this.drape = (M.drape || []).map(w => [I[w[0]], w[1]]); this.wave = (M.wave || []).map(w => [I[w[0]], w[1], w[2]]);
    this.legLen = this.nl ? this.legs.reduce((a, l) => a + l.len, 0) / this.nl : 2; this.local = !!o.local; this.bodyYaw = 0; this.vx = 0; this.vz = 0; this.px = 0; this.pz = 0; this.init = false; this.t = Math.random() * 50; this.seed = Math.random() * 100; this.bob = 0; this.bv = 0; this.roll = 0; this.pit = 0; this.yv = 0; this.walk = 0; this.landed = 0; this.landSide = 1; this.dirty = true; this.att = []; this.lk = 0;
    { const f = this.legs.slice().sort((a, b) => b.front - a.front).slice(0, 2); if (this.nl > 2) for (const l of f) l.arm = l.side < 0 ? 0 : 1; }
    // who may not be in the air together: the leg across, and the next leg on the same side
    for (const l of this.legs) l.nb = this.legs.filter(o => o !== l && ((o.side !== l.side && abs(o.front - l.front) < 0.5) || (this.nl > 2 && o.side === l.side && abs(o.front - l.front) < 2.6)));
  }
  attach(bone, x, y, z, obj) { const i = this.I[bone]; this.att.push({ i, o: [x - this.B[i].q[0], y - this.B[i].q[1], z - this.B[i].q[2]], obj }); this.root.add(obj); }
  // s: x, z, aim (world yaw), y (jump height), strike [L, R] 0..1, crouch 0..1, open (jaw) 0..1, dead 0..1, move (allowed to step), pitch
  update(dt, s) {
    dt = min(dt, 0.05); this.t += dt; const t = this.t, sc = this.scale, W = this.legLen * sc;
    if (!this.init || hypot(s.x - this.px, s.z - this.pz) > 6) { this.init = true; this.px = s.x; this.pz = s.z; this.bodyYaw = s.aim; this.vx = this.vz = 0; for (const l of this.legs) { this._home(l, s.x, s.z); l.wx = _h[0]; l.wz = _h[1]; l.sw = -1; } this.ty.fill(s.aim); }
    const k = min(1, dt * 14); if (dt > 0) { this.vx += ((s.x - this.px) / dt - this.vx) * k; this.vz += ((s.z - this.pz) / dt - this.vz) * k; } this.px = s.x; this.pz = s.z;
    const v = hypot(this.vx, this.vz), run = clamp(v / (W * 2.6), 0, 1), mv = clamp(v / 1.2, 0, 1);
    // body turns part way into the direction of travel; the front of the spine keeps the aim
    let want = s.aim; if (v > 0.8 && this.nl) { const d = wrap(atan2(this.vx, this.vz) - s.aim); want += abs(d) < 1.9 ? clamp(d, -0.9, 0.9) * 0.62 * mv : clamp(wrap(d + PI), -0.9, 0.9) * 0.5 * mv; }
    const dy = wrap(want - this.bodyYaw), ny = clamp(dy, -9 * dt, 9 * dt) * min(1, dt * 60 * 0.22 + 0.05); this.bodyYaw = wrap(this.bodyYaw + (abs(wrap(s.aim - this.bodyYaw)) > 1.15 ? dy * min(1, dt * 12) : ny)); this.yv += (dy * 4 - this.yv) * min(1, dt * 6);
    const by = this.bodyYaw, cy = cos(by), sy = sin(by); this.root.position.set(this.local ? 0 : s.x, s.y || 0, this.local ? 0 : s.z); this.root.rotation.y = by;
    this._steps(dt, s, v, run, W);
    // ---- pelvis
    const dead = sm(clamp(s.dead || 0, 0, 1)), cr = (s.crouch || 0), H = this.B[this.hip].q[1]; let lf = 0, rl = 0; for (const l of this.legs) { lf += l.lift; rl += l.lift * l.side; } lf /= this.nl || 1;
    const tb = (lf * 0.5 - 0.035 * run - 0.02 * mv) * (this.nl > 2 ? 0.55 : 1) - cr * 0.22 * H - (this.nl ? dead * H * 0.62 : 0), ab = this.bob; this.bv += ((tb - this.bob) * 190 - this.bv * 21) * dt; this.bob += this.bv * dt;
    const fa = (this.vx * sy + this.vz * cy) / max(1, v), idle = 1 - mv; this.roll += ((rl * 0.14 / (this.nl || 1) * 2 + clamp(this.yv, -2, 2) * 0.05 * mv + dead * 1.15 * (this.seed > 50 ? 1 : -1)) - this.roll) * min(1, dt * 10); this.pit += (run * fa * (this.nl > 2 ? 0.05 : 0.16) + (s.pitch || 0) + cr * 0.1 - this.pit) * min(1, dt * 9);
    const lq = this.lq; for (let i = 0; i < this.n; i++) { lq[i * 4] = lq[i * 4 + 1] = lq[i * 4 + 2] = 0; lq[i * 4 + 3] = 1; this.s[i] = 1; }
    const sway = sin(t * 0.8 + this.seed) * idle; this.hx = rl * -0.1 + sway * 0.03; this.hy = this.bob + sin(t * 1.7 + this.seed) * 0.015 * idle; qe(lq, this.hip * 4, this.pit, 0, this.roll);
    // ---- spine carries the aim; ripples a little with the gait
    const tw = clamp(wrap(s.aim - by), -1.25, 1.25), gait = this.walk; for (const [i, w] of this.twist) qe(lq, i * 4, -this.pit * w * 0.7 + sin(t * 1.7 + this.seed) * 0.012 + (s.rear || 0) * -0.5 * w - (s.lunge || 0) * -0.35 * w, tw * w, -this.roll * w * 0.6 + sin(gait) * 0.03 * mv * w);
    const nk = this.neck.length, look = sin(t * 0.55 + this.seed) * 0.16 * idle * (1 - cr) + (s.look || 0); for (let j = 0; j < nk; j++) { const w = 1 / nk; qe(lq, this.neck[j] * 4, (-this.pit * 0.3 + sin(t * 1.1 + j * 0.7 + this.seed) * 0.05 - lf * 0.12 + (s.lunge || 0) * 0.3 - (s.rear || 0) * 0.25) * w, look * w, sin(t * 0.7 + j) * 0.03); }
    if (this.jaw !== undefined) qe(lq, this.jaw * 4, 0.04 + max(0, sin(t * 0.9 + this.seed) - 0.6) * 0.12 + (s.open || 0) * 0.6, 0, 0);
    // tail: each link chases the one before it
    const tK = this.meta.tailK || 1; let prev = by; for (let j = 0; j < this.tail.length; j++) { const wv = (sin(t * (1.6 + run * 5) - j * 0.75) * (0.07 + 0.05 * run)) * tK; this.ty[j] = wrap(this.ty[j] + wrap(prev - this.ty[j]) * min(1, dt * (15 - j * 1.3))); this.tp[j] += (-this.bv * 0.05 - this.tp[j]) * min(1, dt * (9 - j)); const d = clamp(wrap(this.ty[j] - prev), -0.5, 0.5) * tK; qe(lq, this.tail[j] * 4, this.tp[j] * tK + sin(t * 1.3 - j * 0.6) * 0.03 - run * 0.03 * tK - this.pit * (j ? 0 : 0.8) + dead * 0.08, d + wv, 0); prev = this.ty[j]; }
    // arms: counter-swing, idle flex, strikes thrown from the shoulder
    for (let j = 0; j < this.arms.length; j++) {
      const a = this.arms[j], o = a.s, st = s.strike ? s.strike[o < 0 ? 0 : 1] || 0 : 0, up = (s.wind || 0), hit = sin(st * PI), sw = sin(gait + (o < 0 ? PI : 0)) * 0.22 * mv, id = sin(t * 1.4 + o + this.seed) * 0.05;
      if (a.u !== undefined) { qe(lq, a.u * 4, sw + id - hit * 1.0 - up * 0.5 - cr * 0.3 + dead * 0.4, (-hit * 0.75 + up * 0.35) * o, (id * 0.6 + up * 0.25 - hit * 0.15) * o); qe(lq, a.f * 4, -abs(sw) * 0.4 - id + hit * 0.75 - up * 0.6 + cr * 0.4, -hit * 0.25 * o, 0); if (a.h !== undefined) qe(lq, a.h * 4, id * 1.5 + hit * 0.25 - up * 0.3, 0, 0); }
      if (a.sc !== undefined) qe(lq, a.sc * 4, sin(t * 1.2 + o) * 0.05 + hit * 0.9 - up * 0.5 - run * 0.15, -hit * 0.4 * o, (0.05 * sin(t * 0.9) + up * 0.3) * o);
    }
    for (const [i, a, f] of this.wave) qe(lq, i * 4, sin(t * f + i) * a, 0, cos(t * f * 0.8 + i * 1.7) * a);
    // loose parts of a frame held together by energy: spinning rings, drifting shards (pushed outward by power), hanging veils
    const pw = s.power || 0; for (const w of this.spin) { w[3] += dt * w[2] * (1 + pw * 3) * (1 - dead); qe(lq, w[0] * 4, w[1] === 'x' ? w[3] : 0, w[1] === 'y' ? w[3] : 0, w[1] === 'z' ? w[3] : 0); }
    for (const [i, x, y, z, f] of this.drift) { const a = sin(t * f + i * 1.7) * 0.09 + pw * 0.35 + dead * 1.6; this.dp[i * 3] = x * a; this.dp[i * 3 + 1] = y * a + sin(t * f * 0.7 + i) * 0.04; this.dp[i * 3 + 2] = z * a; }
    for (const [i, g] of this.drape) qe(lq, i * 4, clamp(run * 0.55 * fa, -0.5, 0.7) * g + sin(t * 1.9 - i * 0.8) * 0.07, sin(t * 1.1 + i) * 0.05, sin(t * 1.4 + i * 1.3) * 0.06 - clamp(this.yv, -2, 2) * 0.05);
    for (let j = 0; j < this.wings.length; j++) { const f = sin(t * (s.flap || 38)) * 0.75; qe(lq, this.wings[j] * 4, 0, 0, (j ? -1 : 1) * (0.25 + f)); }
    for (let j = 0; j < this.petals.length; j++) { const i = this.petals[j], q = this.B[i].q, pq = this.B[this.B[i].p].q, op = (s.open || 0) * 0.95 + sin(t * 1.3 + j) * 0.05; if (this.meta.petalAxis === 'y') qe(lq, i * 4, 0, (q[0] > pq[0] ? 1 : -1) * op * 0.8, 0); else { const dx = q[0] - pq[0], dy = q[1] - pq[1], l = hypot(dx, dy) || 1; qe(lq, i * 4, -dy / l * op, dx / l * op, 0); } }
    for (let j = 1; j < this.worm.length; j++) qe(lq, this.worm[j] * 4, sin(t * 1.5 - j * 0.6 + this.seed) * 0.05 + (s.bend || 0) + dead * 0.16, tw * (j < 6 ? 0.2 : 0) + (s.curl || 0), cos(t * 1.1 - j * 0.7) * 0.05);
    for (const i of this.breath) this.s[i] = 1 + 0.022 * sin(t * (2 + run * 3) + this.seed) * (1 - dead); for (let j = 0; j < this.jig.length; j++) this.s[this.jig[j]] = 1 + 0.035 * sin(t * 2.3 + j) - this.bv * 0.02 + (s.swell || 0) * 0.25;
    if (s.post) s.post(this, lq);
    // ---- forward pass, then legs reach for their feet
    for (let i = 0; i < this.n; i++) if (this.fk[i]) this._fk(i);
    for (const l of this.legs) this._leg(l, s, cy, sy, sc, dead);
    for (let i = 0; i < this.n; i++) if (!this.fk[i] && !this.set[i]) this._fk(i);
    this._write(); this.dirty = true;
    for (const a of this.att) { const r = qv(this.q, a.i * 4, a.o[0], a.o[1], a.o[2]), j = a.i * 3; a.obj.position.set(this.p[j] + r[0], this.p[j + 1] + r[1], this.p[j + 2] + r[2]); if (a.obj.userData.free) a.obj.quaternion.set(this.q[a.i * 4], this.q[a.i * 4 + 1], this.q[a.i * 4 + 2], this.q[a.i * 4 + 3]); else a.obj.rotation.set(0, tw, 0); }
  }
  _home(l, x, z) { const c = cos(this.bodyYaw), s = sin(this.bodyYaw), k = this.scale; _h[0] = x + (l.foot[0] * c + l.foot[2] * s) * k; _h[1] = z + (-l.foot[0] * s + l.foot[2] * c) * k; }
  _steps(dt, s, v, run, W) {
    if (!this.nl) { this.landed = 0; return; }
    const S = W * (0.3 + 0.24 * run), d0 = clamp(S * 1.5 / max(v, 0.1), 0.13, 0.36), air = (s.y || 0) > 0.3 || s.tuck, thr = v > 0.7 ? S * 0.9 : W * 0.13; let best = null, be = 0; this.landed = 0; this.walk += dt * v / max(0.4, S) * 1.55;
    for (const l of this.legs) {
      this._home(l, s.x, s.z); l.hx = _h[0]; l.hz = _h[1];
      if (air) { l.sw = 0.5; l.wx = l.hx - this.vx * 0.05; l.wz = l.hz - this.vz * 0.05; l.sx = l.wx; l.sz = l.wz; l.lift += (0.3 * W / this.scale - l.lift) * min(1, dt * 12); continue; }
      if (l.sw >= 0) {   // in the air: keep correcting toward where the body will be
        l.sw += dt / l.d; const u = min(1, l.sw), rem = (1 - u) * l.d, tx = l.hx + this.vx * rem + (v > 0.7 ? this.vx / v * S * 0.8 : 0), tz = l.hz + this.vz * rem + (v > 0.7 ? this.vz / v * S * 0.8 : 0), e = sm(u); l.wx = l.sx + (tx - l.sx) * e; l.wz = l.sz + (tz - l.sz) * e; l.lift = sin(PI * Math.pow(u, 0.85)) * (0.1 + 0.13 * run + (v < 0.7 ? 0.02 : 0)) * W / this.scale;
        if (l.sw >= 1) { l.sw = -1; l.lift = 0; this.landed++; this.landSide = l.side; this.landX = l.wx; this.landZ = l.wz; }
      } else { l.lift = 0; const e = hypot(l.wx - l.hx, l.wz - l.hz); if (e > S * 3.4) { l.wx = l.hx; l.wz = l.hz; } const q = e / thr; if (q > 1 && q > be) { let busy = false; for (const o of l.nb) if (o.sw >= 0 && o.sw < (run > 0.45 ? 0.55 : 0.92)) busy = true; if (!busy || q > 2.4) { best = l; be = q; } } }
    }
    if (best) { best.sw = 0; best.d = d0; best.sx = best.wx; best.sz = best.wz; if (this.nl > 2) for (const l of this.legs) if (l !== best && l.sw < 0 && !best.nb.includes(l) && !l.nb.some(o => o.sw >= 0 && o !== best) && hypot(l.wx - l.hx, l.wz - l.hz) > thr * 0.45) { l.sw = 0; l.d = d0 * 1.06; l.sx = l.wx; l.sz = l.wz; } }
  }
  _fk(i) {
    const b = this.B[i], q = this.q, p = this.p, o = _o; { const f = this.off[i], j = i * 3; o[0] = f[0] + this.dp[j]; o[1] = f[1] + this.dp[j + 1]; o[2] = f[2] + this.dp[j + 2]; }
    if (b.p < 0) { for (let j = 0; j < 4; j++) q[i * 4 + j] = this.lq[i * 4 + j]; p[i * 3] = o[0] + (this.hx || 0); p[i * 3 + 1] = o[1] + (this.hy || 0); p[i * 3 + 2] = o[2]; return; }
    qm(q, i * 4, q, b.p * 4, this.lq, i * 4); const r = qv(q, b.p * 4, o[0], o[1], o[2]), a = b.p * 3, k = this.s[b.p]; p[i * 3] = p[a] + r[0] * k; p[i * 3 + 1] = p[a + 1] + r[1] * k; p[i * 3 + 2] = p[a + 2] + r[2] * k;
  }
  _setQ(i, m, inv, x, y, z) { m.multiply(inv); _q.setFromRotationMatrix(m); const q = this.q; q[i * 4] = _q.x; q[i * 4 + 1] = _q.y; q[i * 4 + 2] = _q.z; q[i * 4 + 3] = _q.w; const p = this.p; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; this.set[i] = 1; }
  _leg(l, s, cy, sy, sc, dead) {
    if (!this.set) this.set = new Uint8Array(this.n); const { J, b, k } = l, P = this.p, Q = this.q, o = this.off[b[0]], par = l.par, r = qv(Q, par * 4, o[0], o[1], o[2]), hx = P[par * 3] + r[0], hy = P[par * 3 + 1] + r[1], hz = P[par * 3 + 2] + r[2];
    // foot in body space
    const wx = (l.wx - s.x) / sc, wz = (l.wz - s.z) / sc; let fx = wx * cy - wz * sy, fz = wx * sy + wz * cy, fy = l.foot[1] + l.lift; if (s.strike && !this.arms.length && l.arm !== undefined) { const h = s.strike[l.arm]; if (h > 0) { const e = sin(h * PI), up = sin(min(1, h * 2.2) * PI); fy += up * this.legLen * 0.75; fz += e * this.legLen * 0.7; fx *= 1 - e * 0.35; } } if (dead > 0) { fx += (l.foot[0] * 1.15 - fx) * dead; fz += ((l.foot[2] + 0.5) - fz) * dead; fy += (0.25 - fy) * dead * (l.side > 0 ? 0 : 1); }
    let ax = fx, ay = fy, az = fz, roll = 0;
    if (k === 4) {   // heel rises as the foot trails behind
      const tr = clamp((l.foot[2] - fz) / this.legLen, -0.5, 0.6), m = l.m, a = (tr > 0 ? tr * 1.1 : tr * 0.5) + l.lift * 1.3, c = cos(a), n = sin(a), ml = hypot(...m); let mx = m[0], my = m[1] * c - m[2] * n, mz = m[1] * n + m[2] * c; const R = (l.a + l.c) * 0.985;
      for (let it = 0; it < 5; it++) { const d = hypot(fx + mx - hx, fy + my - hy, fz + mz - hz); if (d < R) break; const ux = hx - fx, uy = hy - fy, uz = hz - fz, ul = hypot(ux, uy, uz) || 1; mx += (ux / ul * ml - mx) * 0.4; my += (uy / ul * ml - my) * 0.4; mz += (uz / ul * ml - mz) * 0.4; const q = ml / hypot(mx, my, mz); mx *= q; my *= q; mz *= q; }
      ax = fx + mx; ay = fy + my; az = fz + mz; roll = a;
    }
    let dx = ax - hx, dy = ay - hy, dz = az - hz, D = hypot(dx, dy, dz) || 1e-4; const mxD = (l.a + l.c) * 0.997, mnD = abs(l.a - l.c) * 1.02 + 0.02; if (D > mxD) { const q = mxD / D; dx *= q; dy *= q; dz *= q; D = mxD; } else if (D < mnD) { const q = mnD / D; dx *= q; dy *= q; dz *= q; D = mnD; }
    const pr = l.pole, pd = (pr[0] * dx + pr[1] * dy + pr[2] * dz) / (D * D); let px = pr[0] - dx * pd, py = pr[1] - dy * pd, pz = pr[2] - dz * pd; const pl = hypot(px, py, pz) || 1; px /= pl; py /= pl; pz /= pl;
    const x = (l.a * l.a - l.c * l.c + D * D) / (2 * D), y = sqrt(max(0, l.a * l.a - x * x)), kx = hx + dx / D * x + px * y, ky = hy + dy / D * x + py * y, kz = hz + dz / D * x + pz * y, ex = hx + dx, ey = hy + dy, ez = hz + dz;
    this._setQ(b[0], frame(_m1, kx - hx, ky - hy, kz - hz, px, py, pz), l.f0, hx, hy, hz); this._setQ(b[1], frame(_m1, ex - kx, ey - ky, ez - kz, px, py, pz), l.f1, kx, ky, kz);
    if (k === 4) { this._setQ(b[2], frame(_m1, fx - ex, fy - ey, fz - ez, 0, 0, 1), l.f2, ex, ey, ez); qe(Q, b[3] * 4, l.lift * 1.6 * (l.sw < 0.6 ? 1 : 0.3), 0, 0); P[b[3] * 3] = fx; P[b[3] * 3 + 1] = fy; P[b[3] * 3 + 2] = fz; }
    else { qe(Q, b[2] * 4, l.lift * 0.8, 0, 0); P[b[2] * 3] = ex; P[b[2] * 3 + 1] = ey; P[b[2] * 3 + 2] = ez; }
    this.set[b[k - 1]] = 1;
  }
  _write() {
    const M = this.skeleton.boneMatrices, q = this.q, p = this.p;
    for (let i = 0; i < this.n; i++) {
      const x = q[i * 4], y = q[i * 4 + 1], z = q[i * 4 + 2], w = q[i * 4 + 3], s = this.s[i], o = i * 16, r = this.B[i].q, a = (1 - 2 * (y * y + z * z)) * s, b = 2 * (x * y + z * w) * s, c = 2 * (x * z - y * w) * s, d = 2 * (x * y - z * w) * s, e = (1 - 2 * (x * x + z * z)) * s, f = 2 * (y * z + x * w) * s, g = 2 * (x * z + y * w) * s, h = 2 * (y * z - x * w) * s, k = (1 - 2 * (x * x + y * y)) * s;
      M[o] = a; M[o + 1] = b; M[o + 2] = c; M[o + 3] = 0; M[o + 4] = d; M[o + 5] = e; M[o + 6] = f; M[o + 7] = 0; M[o + 8] = g; M[o + 9] = h; M[o + 10] = k; M[o + 11] = 0;
      M[o + 12] = p[i * 3] - (a * r[0] + d * r[1] + g * r[2]); M[o + 13] = p[i * 3 + 1] - (b * r[0] + e * r[1] + h * r[2]); M[o + 14] = p[i * 3 + 2] - (c * r[0] + f * r[1] + k * r[2]); M[o + 15] = 1;
    }
  }
  dispose() { this.skeleton.dispose(); }
}
const _o = [0, 0, 0], _h = [0, 0], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
