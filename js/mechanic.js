// The mechanic: a small person on a wheeled scissor lift who goes round the mech and works on it. Four jobs: welding, sawing, hammering, wrenching.
import * as THREE from 'three';
import { Batch } from './batch.js';
import { LEVEL_FX, patchMechMat } from './levelfx.js';

const C = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; }, JOBS = ['weld', 'saw', 'hammer', 'wrench'], REACH = 0.64, SH = 0.72, K = 1.32;   // K: size of lift and man
const ease = (k) => k * k * (3 - 2 * k), rnd = (a, b) => a + Math.random() * (b - a);

export class Mechanic {
  constructor(parts) {
    this.fx = parts; this.mat = patchMechMat(new THREE.MeshLambertMaterial({ vertexColors: true })); this.glow = new THREE.MeshBasicMaterial({ vertexColors: true }); this.geos = [];
    const mk = (f, p, m = this.mat) => { const b = new Batch(); f(b); const o = b.mesh(m); this.geos.push(o.geometry); if (p) p.add(o); return o; };
    const coat = C(0xd08a3c), dk = C(0x3a2c22), skin = C(0xb07850), steel = C(0x9aa0a8), yel = C(0xe8b030), boot = C(0x241a14), red = C(0xa83a20);
    const R = this.root = new THREE.Group(); R.visible = false; R.scale.setScalar(K);
    mk((b) => { b.box(0, 0.17, 0, 1.0, 0.16, 0.8, yel); b.box(0, 0.27, 0, 0.9, 0.05, 0.7, dk); for (const x of [-0.42, 0.42]) for (const z of [-0.3, 0.3]) b.tube([[x - 0.06, 0.09, z, 0.1], [x + 0.06, 0.09, z, 0.1]], boot); }, R);
    this.bars = []; const X = new THREE.Group(); X.rotation.y = Math.PI / 2; R.add(X); for (let i = 0; i < 12; i++) { const o = mk((b) => b.box(0, 0, 0, 0.72, 0.055, 0.055, i % 2 ? steel : yel), X); this.bars.push(o); }
    const D = this.deck = new THREE.Group(); R.add(D);
    mk((b) => { b.box(0, -0.04, 0, 1.0, 0.07, 0.8, dk); b.box(0, -0.03, 0.4, 1.02, 0.08, 0.04, yel); b.box(0, -0.03, -0.4, 1.02, 0.08, 0.04, yel); for (const x of [-0.47, 0.47]) { b.box(x, 0.26, -0.37, 0.04, 0.52, 0.04, yel); b.box(x, 0.22, 0.3, 0.04, 0.44, 0.04, yel); b.box(x, 0.44, -0.03, 0.04, 0.04, 0.68, yel); } b.box(0, 0.5, -0.37, 0.94, 0.04, 0.04, yel); b.box(0.33, 0.07, -0.22, 0.24, 0.15, 0.17, red); }, D);
    const P = this.man = new THREE.Group(); D.add(P); this.up = new THREE.Group(); this.up.position.y = 0.4; P.add(this.up);
    mk((b) => { for (const x of [-0.085, 0.085]) { b.box(x, 0.05, 0.03, 0.12, 0.1, 0.2, boot); b.box(x, 0.24, 0, 0.115, 0.3, 0.13, C(0x5a4630)); } }, P);
    mk((b) => { b.box(0, 0.04, 0, 0.31, 0.16, 0.19, dk); b.box(0, 0.2, 0, 0.33, 0.24, 0.2, coat); b.box(0, 0.16, 0.105, 0.2, 0.3, 0.02, dk); b.box(0, 0.22, -0.13, 0.2, 0.2, 0.08, C(0x6a5236)); for (const x of [-0.18, 0.18]) b.dome(x, 0.25, 0, 0.085, 0.1, 0.1, coat, coat, 8, 3); }, this.up);
    this.head = new THREE.Group(); this.head.position.y = 0.36; this.up.add(this.head);
    mk((b) => { b.dome(0, 0.08, 0, 0.105, 0.12, 0.11, skin, skin, 10, 3); b.box(0, 0.05, 0, 0.17, 0.1, 0.17, skin); b.dome(0, 0.12, -0.005, 0.135, 0.13, 0.14, yel, C(0xffd060), 12, 4); b.disc(0, 0.125, 0.02, 0, 0.17, yel, yel, 14); b.box(0, 0.09, 0.1, 0.17, 0.05, 0.03, dk); }, this.head);
    this.mask = mk((b) => { b.box(0, 0.06, 0.13, 0.2, 0.22, 0.03, dk); b.box(0, 0.06, 0.07, 0.22, 0.2, 0.1, dk); b.box(0, 0.09, 0.149, 0.12, 0.05, 0.01, C(0x6ad0ff, 0.9)); }, this.head);
    const arm = (s) => { const a = new THREE.Group(); a.position.set(s * 0.19, 0.28, 0); a.rotation.order = 'YXZ'; mk((b) => { b.box(0, 0, 0.11, 0.095, 0.095, 0.24, coat); b.box(0, 0, 0.27, 0.1, 0.1, 0.13, dk); }, a); this.up.add(a); return a; }; this.L = arm(-1); this.R = arm(1);
    const T = this.tools = {}, hold = this.hand = new THREE.Group(); hold.position.z = 0.3; this.R.add(hold);
    T.weld = mk((b) => { b.box(0, 0.0, 0.06, 0.05, 0.05, 0.2, red); b.tube([[0, 0, 0.14, 0.02], [0, -0.01, 0.26, 0.018], [0, -0.05, 0.33, 0.014]], steel); }, hold);
    T.saw = new THREE.Group(); hold.add(T.saw); mk((b) => { b.box(0, 0.02, 0.05, 0.11, 0.12, 0.2, red); b.box(0, 0.09, 0.02, 0.04, 0.05, 0.14, dk); b.box(0.03, 0.05, 0.2, 0.03, 0.1, 0.16, steel); }, T.saw); this.blade = new THREE.Group(); this.blade.position.set(-0.01, 0, 0.22); T.saw.add(this.blade); mk((b) => { for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, q = a + 0.63, p = (r, t) => [0, Math.sin(t) * r, Math.cos(t) * r]; for (const s of [-1, 1]) b.tri([s * 0.012, 0, 0], p(0.15, a), p(0.125, q), [s, 0, 0], i % 2 ? steel : C(0x6a7078)); } }, this.blade);
    T.hammer = mk((b) => { b.box(0, 0.12, 0.02, 0.04, 0.42, 0.04, C(0x8a5a30)); b.box(0, 0.34, 0.05, 0.11, 0.11, 0.25, steel); }, hold);
    T.wrench = mk((b) => { b.box(0, 0, 0.14, 0.05, 0.035, 0.42, steel); b.box(-0.055, 0, 0.37, 0.05, 0.04, 0.11, steel); b.box(0.055, 0, 0.37, 0.05, 0.04, 0.11, steel); }, hold);
    this.queue = []; this.pt = null; this.w = new THREE.Vector3(); this.v = new THREE.Vector3(); this.nx = new THREE.Vector3(); this.th = 0; this.rad = 6; this.y = 0.35; this.phase = 'off'; this.t = 0; this.pulse = 0; this.beat = 0;
  }
  clear() { this.pt = null; this.phase = 'off'; this.root.visible = false; this.root.removeFromParent(); this.light(0); }
  light(k, r = 0.5, g = 0.75, b = 1) { const w = this.w; LEVEL_FX.uFxP.value[0].set(w.x, w.y, w.z, 4.2); LEVEL_FX.uFxC.value[0].set(r * k, g * k, b * k); }
  // remember the mech's surface once, as points: cheap to ask "how far out is it at this height, from this side?"
  attach(holder, m) {
    this.holder = holder; const out = [], v = this.v; holder.updateMatrixWorld(true);
    m.root.traverseVisible((o) => { if (!o.isMesh || !o.geometry.attributes.position || (o.material && o.material.transparent)) return; const n = o.geometry.attributes.position.count, st = Math.max(1, Math.floor(n / 9000)); for (let i = 0; i < n; i += st) { o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); holder.worldToLocal(v); out.push(v.x, v.y, v.z); } });
    this.pt = new Float32Array(out); this.top = 0; for (let i = 1; i < out.length; i += 3) this.top = Math.max(this.top, out[i]); holder.add(this.root); this.root.visible = true; this.next(true);
  }
  out(th, y0, y1, w) { const P = this.pt, s = Math.sin(th), c = Math.cos(th); let d = -1; this.hit = -1; for (let i = 0; i < P.length; i += 3) { if (P[i + 1] < y0 || P[i + 1] > y1) continue; const l = P[i] * c - P[i + 2] * s; if (l > w || l < -w) continue; const q = P[i] * s + P[i + 2] * c; if (q > d) { d = q; this.hit = i; } } return d; }
  next(first) {
    if (!this.queue.length) this.queue = JOBS.slice().sort(() => Math.random() - 0.5); this.job = this.queue.pop(); const yaw = this.holder.rotation.y; let best = null; const P0 = this.pt;
    for (let i = 0; i < 24; i++) {   // somewhere on the side facing us that stays in view while the stand turns
      const th = (this.front ? rnd(-0.7, 0.3) : rnd(-1.75, -1.15)) - yaw, h = rnd(1.45, Math.max(1.8, Math.min(4, this.top * 0.66))), d = this.out(th, h - 0.18, h + 0.18, 0.24); if (d < 0.3) continue; const at = [P0[this.hit], P0[this.hit + 1], P0[this.hit + 2]];
      const clear = Math.max(d + REACH * 0.86 * K, this.out(th, 0, h + 0.5, 0.75) + 0.5 * K), gap = clear - d, score = gap + Math.random() * 0.25 + (h < 1.9 ? 0.2 : 0); if (!best || score < best.score) best = { th, h: at[1], d, r: clear, score, gap, at }; if (gap < 0.62 * K && i > 5) break;
    }
    if (!best) best = { th: -yaw - 1.2, h: 1.6, d: 1.2, r: 2, gap: 0.8, at: [Math.sin(-yaw - 1.2) * 1.2, 1.6, Math.cos(-yaw - 1.2) * 1.2] }; const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    this.to = best; this.from = first ? { th: best.th - 0.9, r: best.r + 1.4, y: 0.35 } : { th: this.th, r: this.rad, y: this.y }; this.dth = turn(best.th - this.from.th); this.phase = 'go'; this.t = 0; this.goT = 1.6 + Math.abs(this.dth) * 1.5; this.far = Math.min(4.8, Math.max(best.r, this.from.r, this.out(0, 0, 2, 9) + 0.8) + 0.2);
    for (const k of JOBS) this.tools[k].visible = k === this.job; this.mask.visible = this.job === 'weld' || this.job === 'saw';
  }
  update(dt, t) {
    if (!this.pt || this.phase === 'off') return; this.t += dt; const g = this.to, f = this.from, yT = Math.max(0.35, g.h / K - SH); let work = 0;
    if (this.phase === 'go') {
      const k = Math.min(1, this.t / this.goT), a = ease(Math.min(1, k / 0.25)), b = ease(Math.min(1, Math.max(0, (k - 0.12) / 0.62))), c = ease(Math.max(0, (k - 0.7) / 0.3));
      this.y = f.y + (0.35 - f.y) * a + (yT - 0.35) * c; this.th = f.th + this.dth * b; this.rad = f.r + (this.far - f.r) * a + (g.r - this.far) * c; if (k >= 1) { this.phase = 'work'; this.t = 0; this.len = rnd(8, 11); this.beat = 0; }
    } else { work = Math.min(1, this.t * 2.5, (this.len - this.t) * 2.5); if (this.t > this.len) { this.next(); return; } }
    const R = this.root, s = Math.sin(this.th), c = Math.cos(this.th); R.position.set(s * this.rad, 0, c * this.rad); R.rotation.y = this.th + Math.PI; this.deck.position.y = this.y;
    { const h = this.y - 0.3, n = this.bars.length / 2, e = Math.max(0.02, h - 0.06) / n, an = Math.asin(Math.min(0.97, e / 0.72)); for (let i = 0; i < n; i++) for (let q = 0; q < 2; q++) { const o = this.bars[i * 2 + q]; o.position.set(0, 0.3 + e * (i + 0.5), q ? 0.4 : -0.4); o.rotation.z = (i + q) % 2 ? an : -an; } }
    // he stands a little to one side, so the work can be seen past him
    const M = this.man, sx = -0.3, gap = (this.rad - g.d) / K, a = Math.atan2(-sx, gap); M.position.set(sx, 0, -0.06); M.rotation.y = a * work; M.position.z = (gap - REACH * 0.92) * work * 0.8 - 0.06 * (1 - work); M.position.z = Math.min(0.14, Math.max(-0.16, M.position.z));
    this.w.fromArray(g.at); this.holder.localToWorld(this.w); this.nx.set(s, 0, c).transformDirection(this.holder.matrixWorld);
    const L = this.L.rotation, A = this.R.rotation, U = this.up.rotation, H = this.head.rotation, idle = 1 - work, br = Math.sin(t * 2.2) * 0.02; U.set(br, 0, 0); H.set(0.05 + br, Math.sin(t * 0.8) * 0.5 * idle, 0); M.position.y = 0; this.hand.rotation.set(0, 0, 0);
    A.set(1.15 * idle, 0, 0); L.set(1.1 * idle, 0, 0); let lit = 0;
    if (this.job === 'weld') {
      const on = work > 0.9 && (t * 0.62) % 1 < 0.74; A.y = -0.2 * work; A.x += Math.sin(t * 1.3) * 0.05 * work; L.y = 0.55 * work; L.x += 0.18 * work; U.x += 0.12 * work; H.x += 0.12 * work;
      if (on) { lit = 2.2 + Math.random() * 3.4; this.light(lit, 0.5, 0.78, 1.15); this.p(0, 0, 0, 0.06, 0.34 + Math.random() * 0.34, 0.2, 0xc8ecff, 1); if (Math.random() < dt * 46) this.spark(2.4, 0xffe0a0, 1.5); if (Math.random() < dt * 5) this.p(0, 0.3, 0, 1.2, 0.1, 0.3, 0x6a7888, 0.12, -0.3); }
    } else if (this.job === 'saw') {
      const push = Math.sin(t * 1.5), on = work > 0.9 && push > -0.55; this.blade.rotation.x += dt * (20 + 30 * work); A.y = -0.22 * work; A.x += (push * 0.07 + Math.random() * 0.02) * work; L.y = 0.62 * work; L.x += 0.1 * work; U.x += (0.16 + push * 0.07 + Math.random() * 0.012) * work;
      if (on) { lit = 0.9 + Math.random() * 0.6; this.light(lit, 1.2, 0.6, 0.2); for (let i = 0; i < dt * 150; i++) this.fan(); }
    } else if (this.job === 'hammer') {
      const k = (t * 1.15) % 1, sw = k < 0.62 ? ease(k / 0.62) : 1 - Math.pow((k - 0.62) / 0.12, 2); const q = Math.max(0, Math.min(1, sw)); A.x = 1.15 * idle + (0.3 - q * 1.75) * work; A.y = -0.18 * work; this.hand.rotation.x = (1.25 - q * 0.9) * work; L.y = 0.5 * work; L.x += 0.3 * work; U.x += (0.16 - q * 0.3) * work; U.y = -q * 0.3 * work;
      const b = Math.floor(t * 1.15 + 0.26); if (b !== this.beat) { if (this.beat && work > 0.9) { this.pulse = 1; for (let i = 0; i < 13; i++) this.spark(3.2, i & 1 ? 0xffd080 : 0xffa040, 1.4); this.p(0, 0, 0, 0.08, 0.5, 0.15, 0xfff0c0, 0.9); } this.beat = b; }
      this.pulse = Math.max(0, this.pulse - dt * 7); if (this.pulse) this.light(lit = this.pulse * 2.6, 1.2, 0.7, 0.3);
    } else {
      const k = (t * 0.55) % 1, q = k < 0.6 ? ease(k / 0.6) : 1 - ease((k - 0.6) / 0.4), pull = k < 0.6; A.y = (-0.2 - 0.25 + q * 0.6) * work; A.x += (-0.5 + q * 0.85) * work; L.y = (0.35 + 0.15 * q) * work; L.x += (-0.42 + q * 0.85) * work; this.hand.rotation.x = (0.5 - q * 0.85) * work; U.x += (-0.06 + q * 0.3) * work; M.position.y = -0.03 * q * work;
      if (pull && work > 0.9 && k > 0.5 && Math.random() < dt * 14) this.spark(1.3, 0xffc070, 0.8);
    }
    if (!lit) this.light(0);
  }
  p(ox, oy, oz, life, s0, s1, col, al, gr = 0) { const w = this.w; this.fx.emit(w.x + this.nx.x * 0.06 + ox, w.y + oy, w.z + this.nx.z * 0.06 + oz, 0, oy ? 0.5 : 0, 0, life, s0, s1, col, al, gr); }
  spark(v, col, up) { const w = this.w, n = this.nx, a = rnd(-1, 1); this.fx.emit(w.x + n.x * 0.05, w.y, w.z + n.z * 0.05, (n.x * rnd(0.2, 1) + n.z * a) * v, rnd(0, 1) * up * v * 0.5, (n.z * rnd(0.2, 1) - n.x * a) * v, rnd(0.3, 0.8), 0.085, 0.03, col, 1, 9, 0.6); }
  fan() { const w = this.w, n = this.nx, v = rnd(3, 5.5), a = rnd(-0.16, 0.16) + 0.75; this.fx.emit(w.x + n.x * 0.05, w.y, w.z + n.z * 0.05, (n.x * 0.35 + n.z * a) * v, rnd(0.1, 0.45) * v, (n.z * 0.35 - n.x * a) * v, rnd(0.25, 0.6), 0.08, 0.025, Math.random() < 0.3 ? 0xfff0c0 : 0xffa040, 1, 9, 0.5); }
}
