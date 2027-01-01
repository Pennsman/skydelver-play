// The mechanic: one tiny figure in a boom lift who works his way round the mech, there to show how big it is. Four jobs: welding, sawing, hammering, wrenching.
import * as THREE from 'three';
import { Baker, loft, tube, lathe, plate, ball, bar } from './meshkit.js';
import { getTex } from './tex.js';
import { LEVEL_FX, patchArmorMat } from './levelfx.js';

const JOBS = ['weld', 'saw', 'hammer', 'wrench'], K = 0.264, SH = 0.76, REACH = 0.64, STOW = [0.62, 0.95], PIV = [0.52, -0.28];   // K: world size of one unit (he stands one unit tall). STOW / PIV: height and depth of the folded platform and of the boom's pivot
const ease = (k) => k * k * (3 - 2 * k), rnd = (a, b) => a + Math.random() * (b - a), lerp = (a, b, k) => a + (b - a) * k, part01 = (k, a, b) => ease(Math.min(1, Math.max(0, (k - a) / (b - a))));
// [colour, metal] for face, trim, inside
const COAT = [[0x8a5c34, 0], [0x54361f, 0], [0x3a2618, 0]], HOOD = [[0xa8875a, 0], [0x6e5434, 0], [0x3a2c1c, 0]], HIDE = [[0x3c2a1e, 0.1], [0x2a1d15, 0.1]], TROU = [[0x4c4436, 0], [0x332d24, 0]], IRON = [[0x6c6a68, 0.8], [0xa09c94, 0.9]], DARK = [[0x2c2b2c, 0.6], [0x4a4846, 0.7]], PAINT = [[0xb87a24, 0.35], [0x6a5a48, 0.8]], BRASS = [[0xb08a44, 0.9], [0xd8b468, 1]], RUST = [[0x7a3a20, 0.3], [0x503022, 0.4]];
const U = 4;   // sculpted four times up, so the baked shading has room for the small shapes

export class Mechanic {
  constructor(parts) {
    this.fx = parts; this.mat = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex('steel') })); this.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mk = (f, p) => { const b = new Baker(), g = new THREE.Group(), at = (q) => [(q[0] || 0) * U, (q[1] || 0) * U, (q[2] || 0) * U, q[3] || 0, q[4] || 0, q[5] || 0, U]; f({ a: (m, c, ...q) => b.a(m, c, ...at(q)), g: (m, c, ...q) => b.g(m, c, ...at(q)), both: (fn) => b.both(fn) }); const r = b.finish(); for (const [k, m] of [['armor', this.mat], ['lit', this.glow]]) if (r[k]) { r[k].scale(1 / U, 1 / U, 1 / U); g.add(new THREE.Mesh(r[k], m)); } if (p) p.add(g); return g; };
    const rod = (a, b, r, n = 6) => tube([[...a, r], [...b, r]], n), R = this.root = new THREE.Group(); R.visible = false; R.scale.setScalar(K);
    // crawler: two tracks, a deck, a turntable with its counterweight
    mk((b) => {
      b.both(() => { b.a(loft([[0, 0.1, 0.5, 0, 0.3], [0.06, 0.12, 0.66, 0, 0.3], [0.2, 0.12, 0.7, 0, 0.3], [0.27, 0.1, 0.56, 0, 0.3]]), DARK, 0.4, 0, 0); for (let i = 0; i < 4; i++) b.a(lathe([[0, 0], [0.07, 0], [0.085, 0.03, 1], [0.03, 0.045], [0, 0.05]], 9), IRON, 0.51, 0.12, -0.42 + i * 0.28, 0, 0, -Math.PI / 2); b.a(bar(0.28, 0.04, 1.2), PAINT, 0.4, 0.3, 0); });
      b.a(bar(0.56, 0.17, 1.02), PAINT, 0, 0.27, 0); b.a(lathe([[0, 0], [0.27, 0], [0.27, 0.05, 1], [0.22, 0.09], [0, 0.09]], 12), IRON, 0, 0.35, -0.16); b.a(bar(0.52, 0.3, 0.26), RUST, 0, 0.56, -0.52); b.a(bar(0.34, 0.2, 0.2), DARK, 0, 0.5, 0.06);
      b.both(() => { b.a(plate([[-0.16, -0.12], [0.16, -0.12], [0.08, 0.16], [-0.08, 0.16]], 0.05, 0.015), PAINT, 0.13, 0.52, PIV[1], 0, Math.PI / 2, 0); b.a(rod([0.2, 0.68, -0.6], [0.2, 0.86, -0.6], 0.018), IRON); }); b.g(ball(0.045, 7), 0xff9a30, 0.2, 0.89, -0.6);
    }, R);
    // telescoping boom: three nested lengths, stretched to fit every frame
    this.boom = new THREE.Group(); this.boom.position.set(0, PIV[0], PIV[1]); R.add(this.boom); this.segs = [[0.115, PAINT], [0.085, IRON], [0.06, PAINT]].map(([w, c]) => mk((b) => { b.a(bar(w * 2, w * 2, 1, 0.06), c, 0, 0, 0.5, 0, 0, 0); b.a(bar(w * 2.5, w * 2.5, 0.035), DARK, 0, 0, 0.96); b.both(() => b.a(bar(0.02, w * 0.9, 0.9), RUST, w, 0, 0.47)); }, this.boom));
    // platform: open steel cage with a toolbox, a gas bottle and a lamp
    const D = this.deck = new THREE.Group(); R.add(D);
    mk((b) => {
      b.a(bar(1.02, 0.05, 0.66), DARK, 0, -0.03, 0); for (const z of [-0.33, 0.33]) b.a(bar(1.06, 0.08, 0.03), PAINT, 0, -0.02, z);
      b.both(() => { b.a(rod([0.5, 0, -0.32], [0.5, 0.48, -0.32], 0.016), PAINT); b.a(rod([0.5, 0, 0.3], [0.5, 0.38, 0.3], 0.016), PAINT); b.a(rod([0.5, 0.48, -0.32], [0.5, 0.38, 0.3], 0.016), PAINT); b.a(rod([0.5, 0.25, -0.32], [0.5, 0.2, 0.3], 0.01), IRON); });
      for (const y of [0.25, 0.48]) b.a(rod([-0.5, y, -0.32], [0.5, y, -0.32], y > 0.3 ? 0.016 : 0.01), PAINT); b.a(bar(0.24, 0.13, 0.15), RUST, 0.3, 0.07, 0.12); b.a(rod([0.22, 0.15, 0.12], [0.38, 0.15, 0.12], 0.012), IRON);
      b.a(lathe([[0, 0], [0.06, 0], [0.065, 0.28], [0.03, 0.34, 1], [0.03, 0.39, 1], [0, 0.39]], 9), BRASS, 0.4, 0, -0.2); b.a(bar(0.09, 0.07, 0.06), DARK, 0.5, 0.52, -0.3); b.g(ball(0.032, 6), 0xffd9a0, 0.5, 0.52, -0.26);
    }, D);
    // the man: hooded leather coat, goggles and respirator, one steel shoulder, tool belt and pack
    const P = this.man = new THREE.Group(); D.add(P); const B = this.up = new THREE.Group(); B.position.y = 0.48; P.add(B);
    mk((b) => b.both((s) => { const z = s > 0 ? 0.05 : -0.06; b.a(tube([[0.055, 0.5, 0, 0.066], [0.085, 0.28, z * 0.5 + 0.035, 0.052], [0.095, 0.07, z, 0.038]], 7), TROU); b.a(loft([[0, 0.04, 0.085, 0.025, 0.5], [0.035, 0.042, 0.09, 0.025, 0.5], [0.07, 0.036, 0.05, 0, 0.5], [0.17, 0.045, 0.048, 0, 0.5]]), HIDE, 0.096, 0, z); b.a(ball(0.045, 6), IRON, 0.086, 0.28, z * 0.5 + 0.06, 0, 0, 0); }), P);
    mk((b) => {
      b.a(loft([[-0.2, 0.15, 0.115, -0.015, 0.5], [-0.06, 0.122, 0.09, 0, 0.5], [0.02, 0.112, 0.08, 0, 0.5], [0.16, 0.142, 0.095, 0.005, 0.5], [0.28, 0.155, 0.09, 0, 0.5], [0.345, 0.085, 0.065, 0, 0.6]]), COAT);
      b.a(loft([[0, 0.122, 0.09, 0, 0.5], [0.045, 0.122, 0.09, 0, 0.5]]), HIDE, 0, -0.015, 0); b.a(bar(0.04, 0.045, 0.02), BRASS, 0, 0.008, 0.092); b.both(() => b.a(bar(0.06, 0.08, 0.045), HIDE, 0.115, -0.04, 0.03));
      b.a(tube([[-0.13, 0.3, 0.06, 0.016], [0, 0.17, 0.108, 0.016], [0.115, 0.03, 0.085, 0.016]], 5), HIDE); b.a(bar(0.17, 0.2, 0.08), HIDE, 0, 0.2, -0.125); b.a(tube([[-0.11, 0.315, -0.13, 0.034], [0.11, 0.315, -0.13, 0.034]], 7), HOOD); b.a(tube([[0, 0.34, 0.01, 0.095], [0, 0.375, 0.01, 0.075]], 9), HOOD);
      b.a(lathe([[0.1, -0.035, 1], [0.1, 0], [0.075, 0.05], [0.03, 0.075], [0, 0.08]], 10), IRON, 0.16, 0.285, 0, 0, 0, -0.45);
    }, B);
    const H = this.head = new THREE.Group(); H.position.y = 0.39; B.add(H);
    mk((b) => { b.a(ball(0.07, 9), HIDE, 0, 0.055, 0.008); b.a(loft([[-0.03, 0.072, 0.07, -0.02, 0.6], [0.05, 0.084, 0.082, -0.012, 0.6], [0.105, 0.072, 0.075, -0.014, 0.6], [0.14, 0.03, 0.036, -0.03, 0.6]]), HOOD); b.a(tube([[0, 0.02, 0.055, 0.032], [0, 0.005, 0.1, 0.026]], 8), DARK); b.both(() => { b.a(lathe([[0, 0], [0.024, 0], [0.024, 0.03, 1], [0, 0.03]], 8), BRASS, 0.032, 0.066, 0.066, Math.PI / 2, 0, 0); b.g(ball(0.017, 6), 0xffb050, 0.032, 0.066, 0.092); }); }, H);
    this.mask = mk((b) => { b.a(loft([[-0.05, 0.05, 0.02, 0, 0.5, 0.02], [0.05, 0.078, 0.022, 0, 0.5, 0.025], [0.13, 0.07, 0.02, -0.012, 0.5, 0.02]]), DARK, 0, 0, 0.115); b.g(bar(0.085, 0.032, 0.01), 0x7ad4ff, 0, 0.066, 0.155); }, H);
    const arm = (s) => { const a = new THREE.Group(); a.position.set(s * 0.165, 0.28, 0); a.rotation.order = 'YXZ'; mk((b) => { b.a(tube([[0, 0, 0, 0.052], [s * 0.035, -0.045, 0.14, 0.045], [s * 0.012, -0.012, 0.26, 0.034]], 7), COAT); b.a(tube([[s * 0.022, -0.026, 0.205, 0.046], [s * 0.01, -0.01, 0.275, 0.04]], 7), HIDE); b.a(ball(0.037, 7), HIDE, 0, 0, 0.3); }, a); B.add(a); return a; }; this.L = arm(-1); this.R = arm(1);
    const T = this.tools = {}, hold = this.hand = new THREE.Group(); hold.position.z = 0.3; this.R.add(hold);
    T.weld = mk((b) => { b.a(bar(0.045, 0.05, 0.16), RUST, 0, 0, 0.05); b.a(tube([[0, 0, 0.12, 0.02], [0, -0.01, 0.24, 0.017], [0, -0.05, 0.32, 0.012]], 6), BRASS); }, hold);
    T.saw = mk((b) => { b.a(bar(0.1, 0.12, 0.19), RUST, 0, 0.02, 0.05); b.a(rod([0, 0.11, -0.05], [0, 0.11, 0.1], 0.016), DARK); b.a(bar(0.025, 0.1, 0.16), IRON, 0.035, 0.05, 0.2); }, hold);
    this.blade = mk((b) => { b.a(lathe([[0, -0.01], [0.145, -0.006], [0.145, 0.006], [0, 0.01]], 14), IRON, 0, 0, 0, 0, 0, Math.PI / 2); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; b.a(bar(0.016, 0.04, 0.03), DARK, 0, Math.sin(a) * 0.13, Math.cos(a) * 0.13, -a, 0, 0); } }, T.saw); this.blade.position.set(-0.01, 0, 0.22);
    T.hammer = mk((b) => { b.a(rod([0, -0.08, 0.02], [0, 0.33, 0.02], 0.018), HIDE); b.a(bar(0.1, 0.1, 0.23), IRON, 0, 0.33, 0.04); }, hold);
    T.wrench = mk((b) => { b.a(bar(0.045, 0.032, 0.4), IRON, 0, 0, 0.13); b.both(() => b.a(bar(0.042, 0.038, 0.1), IRON, 0.045, 0, 0.35)); }, hold);
    this.queue = []; this.pt = null; this.w = new THREE.Vector3(); this.v = new THREE.Vector3(); this.nx = new THREE.Vector3(); this.th = 0; this.rad = 6; this.py = STOW[0]; this.pz = STOW[1]; this.phase = 'off'; this.t = 0; this.pulse = 0; this.beat = 0; this.prof = new Float32Array(160);
  }
  clear() { this.pt = null; this.phase = 'off'; this.root.visible = false; this.root.removeFromParent(); this.light(0); }
  light(k, r = 0.5, g = 0.75, b = 1) { const w = this.w; LEVEL_FX.uFxP.value[0].set(w.x, w.y, w.z, 1.15); LEVEL_FX.uFxC.value[0].set(r * k * 0.4, g * k * 0.4, b * k * 0.4); }
  // remember the mech's surface once, as points: cheap to ask "how far out is it at this height, from this side?"
  attach(holder, m) {
    this.holder = holder; const out = [], src = [], ref = [], v = this.v; this.parts = []; holder.updateMatrixWorld(true);
    m.root.traverseVisible((o) => { if (!o.isMesh || !o.geometry.attributes.position || (o.material && o.material.transparent)) return; const me = this.parts.push(o) - 1, n = o.geometry.attributes.position.count, st = Math.max(1, Math.floor(n / 9000)); for (let i = 0; i < n; i += st) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); holder.worldToLocal(v); out.push(v.x, v.y, v.z); src.push(me, i); ref.push(v.x, v.y, v.z); }
      const ix = o.geometry.index, N = ix ? ix.count : n, q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];   // big flat plates have points only at their corners: fill them in
      for (let i = 0; i + 2 < N; i += 3) { for (let j = 0; j < 3; j++) { o.getVertexPosition(ix ? ix.getX(i + j) : i + j, v); v.applyMatrix4(o.matrixWorld); holder.worldToLocal(v); q[j][0] = v.x; q[j][1] = v.y; q[j][2] = v.z; }
        const [A, B, C] = q, e = (S, T) => Math.hypot(S[0] - T[0], S[1] - T[1], S[2] - T[2]), L = Math.max(e(A, B), e(B, C), e(C, A)); if (L < 0.22) continue; const m = Math.min(14, Math.ceil(L / 0.14));
        for (let a = 0; a <= m; a++) for (let b = 0; b <= m - a; b++) { const c = m - a - b; if (a === m || b === m || c === m) continue; out.push((A[0] * a + B[0] * b + C[0] * c) / m, (A[1] * a + B[1] * b + C[1] * c) / m, (A[2] * a + B[2] * b + C[2] * c) / m); src.push(me, ix ? ix.getX(i) : i); ref.push(A[0], A[1], A[2]); } } });
    this.pt = new Float32Array(out); this.src = new Int32Array(src); this.ref = new Float32Array(ref); this.top = 0; this.wide = 0; for (let i = 1; i < out.length; i += 3) { this.top = Math.max(this.top, out[i]); this.wide = Math.max(this.wide, Math.hypot(out[i - 1], out[i + 1])); } holder.add(this.root); this.root.visible = true; this.next(true);
  }
  out(th, y0, y1, w) { const P = this.pt, s = Math.sin(th), c = Math.cos(th); let d = -1; this.hit = -1; for (let i = 0; i < P.length; i += 3) { if (P[i + 1] < y0 || P[i + 1] > y1) continue; const l = P[i] * c - P[i + 2] * s; if (l > w || l < -w) continue; const q = P[i] * s + P[i + 2] * c; if (q > d) { d = q; this.hit = i; } } return d; }
  // the mech breathes and sways: where is the spot he works on right now? (holder space)
  spot(g) { const o = this.parts[g.src[0]], v = this.v; o.getVertexPosition(g.src[1], v); v.applyMatrix4(o.matrixWorld); this.holder.worldToLocal(v); if (!g.at0) g.at0 = g.at.slice();
    g.at[0] = g.at0[0] + v.x - g.v0.x; g.at[1] = g.at0[1] + v.y - g.v0.y; g.at[2] = g.at0[2] + v.z - g.v0.z; const th = Math.atan2(g.at[0], g.at[2]); g.dth = Math.atan2(Math.sin(th - g.th), Math.cos(th - g.th)); g.r = Math.hypot(g.at[0], g.at[2]) + REACH * K; g.py = Math.max(STOW[0], g.at[1] / K - SH); g.pz = (g.base - g.r) / K; }
  // how far the surface reaches at each height (20 steps per unit) inside a strip w to either side
  profile(th, w) { const P = this.pt, s = Math.sin(th), c = Math.cos(th), o = this.prof.fill(0); for (let i = 0; i < P.length; i += 3) { const l = P[i] * c - P[i + 2] * s; if (l > w || l < -w) continue; const j = Math.floor(P[i + 1] * 20), q = P[i] * s + P[i + 2] * c; if (j >= 0 && j < 160 && q > o[j]) o[j] = q; } return o; }
  next(first) {
    if (!this.queue.length) this.queue = JOBS.slice().sort(() => Math.random() - 0.5); this.job = this.queue.pop(); const yaw = this.holder.rotation.y; let best = null; const P0 = this.pt;
    for (let i = 0; i < 20; i++) {   // somewhere on the side facing us that stays in view while the stand turns
      const a = (this.front ? rnd(-0.7, 0.3) : rnd(-1.5, -0.7)) - yaw, h0 = rnd(this.top * 0.2, this.top * 0.74), d0 = this.out(a, h0 - 0.2, h0 + 0.2, 0.24); if (d0 < 0.3) continue;
      const id = this.hit / 3 * 2, src = [this.src[id], this.src[id + 1]], v0 = new THREE.Vector3().fromArray(this.ref, this.hit), at = [P0[this.hit], P0[this.hit + 1], P0[this.hit + 2]], th = Math.atan2(at[0], at[2]), d = Math.hypot(at[0], at[2]), h = at[1], r = d + REACH * K, pr = this.profile(th, 0.16), up = (y0, y1) => { let m = 0; for (let j = Math.max(0, Math.floor(y0 * 20)); j <= Math.min(159, Math.floor(y1 * 20)); j++) m = Math.max(m, pr[j]); return m; };
      const base = Math.max(up(0, 0.35) + 0.3, r + 0.25 + h * 0.34); let bad = Math.max(0, up(h - 0.24, h + 0.14) - d - 0.07) * 4;   // room for the platform, then for the boom under it
      for (let j = 1; j < 8; j++) { const k = j / 8, y = k * (h - 0.25); bad += Math.max(0, up(y - 0.06, y + 0.06) + 0.05 - lerp(base, r + 0.1, k)) * 2; }
      const score = bad + Math.random() * 0.03; if (!best || score < best.score) best = { th, h, d, r, base, score, at, src, v0 }; if (bad < 0.02) break;
    }
    if (!best) { const a = -yaw - 1, s = Math.sin(a), c = Math.cos(a); best = { th: a, h: 1.6, d: 1.2, r: 1.2 + REACH * K, base: 2.2, at: [s * 1.2, 1.6, c * 1.2] }; } const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    this.to = best; best.py = Math.max(STOW[0], best.h / K - SH); best.pz = (best.base - best.r) / K; this.from = first ? { th: best.th - 0.5, r: best.base + 0.6, py: STOW[0], pz: STOW[1] } : { th: this.th, r: this.rad, py: this.py, pz: this.pz }; this.dth = turn(best.th - this.from.th); this.phase = 'go'; this.t = 0; this.goT = (first ? 3 : 4.5 + Math.abs(this.dth) * 1.8) + best.h * 0.9; this.far = first ? this.from.r : Math.max(best.base, this.from.r, Math.min(4.6, this.wide + 0.3));
    for (const k of JOBS) this.tools[k].visible = k === this.job; this.mask.visible = this.job === 'weld' || this.job === 'saw';
  }
  update(dt, t) {
    if (!this.pt || this.phase === 'off') return; this.t += dt; const g = this.to, f = this.from; if (g.src) this.spot(g); let work = 0;
    if (this.phase === 'go') {
      const k = Math.min(1, this.t / this.goT), a = part01(k, 0.06, 0.2), b = part01(k, 0.16, 0.66), c = part01(k, 0.56, 0.7);   // fold down, back off, drive round, close in, rise, reach out
      this.th = f.th + (this.dth + (g.dth || 0)) * b; this.rad = lerp(lerp(f.r, this.far, a), g.base, c); this.py = lerp(lerp(f.py, STOW[0], part01(k, 0.03, 0.18)), g.py, part01(k, 0.66, 0.93)); this.pz = lerp(lerp(f.pz, STOW[1], part01(k, 0, 0.1)), g.pz, part01(k, 0.86, 1)); if (k >= 1) { this.phase = 'work'; this.t = 0; this.len = rnd(8, 11); this.beat = 0; }
    } else { work = Math.min(1, this.t * 2.5, (this.len - this.t) * 2.5); if (this.t > this.len) { this.next(); return; } }
    if (this.phase === 'work') { this.th = g.th + (g.dth || 0); this.rad = g.base; this.py = g.py; this.pz = g.pz; }
    const R = this.root, s = Math.sin(this.th), c = Math.cos(this.th); R.position.set(s * this.rad, 0, c * this.rad); R.rotation.y = this.th + Math.PI; this.deck.position.set(0, this.py, this.pz);
    { const y = this.py - 0.1 - PIV[0], z = this.pz - 0.2 - PIV[1], n = Math.hypot(y, z), q = Math.min(1, 0.45 + 0.5 / n); this.boom.rotation.x = -Math.atan2(y, z); this.segs.forEach((o, i) => { const f0 = n * (1 - q) * i / 2; o.position.z = f0; o.scale.z = n * q; }); }
    // he stands a little to one side, so the work can be seen past him
    const M = this.man, sx = -0.3, gap = REACH, a = Math.atan2(-sx, gap); M.position.set(sx, 0, -0.06); M.rotation.y = a * work; M.position.z = (gap - REACH * 0.92) * work * 0.8 - 0.06 * (1 - work); M.position.z = Math.min(0.14, Math.max(-0.16, M.position.z));
    this.w.fromArray(g.at); this.holder.localToWorld(this.w); this.nx.set(s, 0, c).transformDirection(this.holder.matrixWorld);
    const L = this.L.rotation, A = this.R.rotation, U = this.up.rotation, H = this.head.rotation, idle = 1 - work, br = Math.sin(t * 2.2) * 0.02; U.set(br, 0, 0); H.set(0.05 + br, Math.sin(t * 0.8) * 0.5 * idle, 0); M.position.y = 0; this.hand.rotation.set(0, 0, 0);
    A.set(1.15 * idle, 0, 0); L.set(1.1 * idle, 0, 0); let lit = 0;
    if (this.job === 'weld') {
      const on = work > 0.9 && (t * 0.62) % 1 < 0.74; A.y = -0.2 * work; A.x += Math.sin(t * 1.3) * 0.05 * work; L.y = 0.55 * work; L.x += 0.18 * work; U.x += 0.12 * work; H.x += 0.12 * work;
      if (on) { lit = 2.2 + Math.random() * 3.4; this.light(lit, 0.5, 0.78, 1.15); this.p(0, 0, 0, 0.06, 0.16 + Math.random() * 0.16, 0.09, 0xc8ecff, 1); if (Math.random() < dt * 46) this.spark(2.4, 0xffe0a0, 1.5); if (Math.random() < dt * 5) this.p(0, 0.08, 0, 1.2, 0.04, 0.16, 0x6a7888, 0.12, -0.3); }
    } else if (this.job === 'saw') {
      const push = Math.sin(t * 1.5), on = work > 0.9 && push > -0.55; this.blade.rotation.x += dt * (20 + 30 * work); A.y = -0.22 * work; A.x += (push * 0.07 + Math.random() * 0.02) * work; L.y = 0.62 * work; L.x += 0.1 * work; U.x += (0.16 + push * 0.07 + Math.random() * 0.012) * work;
      if (on) { lit = 0.9 + Math.random() * 0.6; this.light(lit, 1.2, 0.6, 0.2); for (let i = 0; i < dt * 110; i++) this.fan(); }
    } else if (this.job === 'hammer') {
      const k = (t * 1.15) % 1, sw = k < 0.62 ? ease(k / 0.62) : 1 - Math.pow((k - 0.62) / 0.12, 2); const q = Math.max(0, Math.min(1, sw)); A.x = 1.15 * idle + (0.3 - q * 1.75) * work; A.y = -0.18 * work; this.hand.rotation.x = (1.25 - q * 0.9) * work; L.y = 0.5 * work; L.x += 0.3 * work; U.x += (0.16 - q * 0.3) * work; U.y = -q * 0.3 * work;
      const b = Math.floor(t * 1.15 + 0.26); if (b !== this.beat) { if (this.beat && work > 0.9) { this.pulse = 1; for (let i = 0; i < 13; i++) this.spark(3.2, i & 1 ? 0xffd080 : 0xffa040, 1.4); this.p(0, 0, 0, 0.08, 0.22, 0.07, 0xfff0c0, 0.9); } this.beat = b; }
      this.pulse = Math.max(0, this.pulse - dt * 7); if (this.pulse) this.light(lit = this.pulse * 2.6, 1.2, 0.7, 0.3);
    } else {
      const k = (t * 0.55) % 1, q = k < 0.6 ? ease(k / 0.6) : 1 - ease((k - 0.6) / 0.4), pull = k < 0.6; A.y = (-0.2 - 0.25 + q * 0.6) * work; A.x += (-0.5 + q * 0.85) * work; L.y = (0.35 + 0.15 * q) * work; L.x += (-0.42 + q * 0.85) * work; this.hand.rotation.x = (0.5 - q * 0.85) * work; U.x += (-0.06 + q * 0.3) * work; M.position.y = -0.03 * q * work;
      if (pull && work > 0.9 && k > 0.5 && Math.random() < dt * 14) this.spark(1.3, 0xffc070, 0.8);
    }
    if (!lit) this.light(0);
  }
  p(ox, oy, oz, life, s0, s1, col, al, gr = 0) { const w = this.w; this.fx.emit(w.x + this.nx.x * 0.03 + ox, w.y + oy, w.z + this.nx.z * 0.03 + oz, 0, oy ? 0.25 : 0, 0, life, s0, s1, col, al, gr); }
  spark(v, col, up) { const w = this.w, n = this.nx, a = rnd(-1, 1); v *= 0.5; this.fx.emit(w.x + n.x * 0.05, w.y, w.z + n.z * 0.05, (n.x * rnd(0.2, 1) + n.z * a) * v, rnd(0, 1) * up * v * 0.5, (n.z * rnd(0.2, 1) - n.x * a) * v, rnd(0.25, 0.6), 0.045, 0.018, col, 1, 6, 0.6); }
  fan() { const w = this.w, n = this.nx, v = rnd(1.4, 2.7), a = rnd(-0.16, 0.16) + 0.75; this.fx.emit(w.x + n.x * 0.05, w.y, w.z + n.z * 0.05, (n.x * 0.35 + n.z * a) * v, rnd(0.1, 0.45) * v, (n.z * 0.35 - n.x * a) * v, rnd(0.25, 0.5), 0.042, 0.016, Math.random() < 0.3 ? 0xfff0c0 : 0xffa040, 1, 6, 0.5); }
}
