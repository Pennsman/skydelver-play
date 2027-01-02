// The mechanic: one tiny figure in a boom lift who works his way round the mech, there to show how big it is. He works only at the mech's hardpoints: steel service fittings bolted to its hull (or clamped into a Bioid's hide).
// Four jobs: welding, sawing, hammering, wrenching.
import * as THREE from 'three';
import { Baker, loft, tube, lathe, plate, ball, bar } from './meshkit.js';
import { getTex } from './tex.js';
import { LEVEL_FX, patchArmorMat } from './levelfx.js';

const Q = Math.PI / 2, JOBS = ['weld', 'saw', 'hammer', 'wrench'], K = 0.264, SH = 0.76, REACH = 0.64, STOW = [0.62, 0.95], PIV = [0.52, -0.28];   // K: world size of one unit (he stands one unit tall). STOW / PIV: height and depth of the folded platform and of the boom's pivot
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (k) => k * k * (3 - 2 * k), rnd = (a, b) => a + Math.random() * (b - a), lerp = (a, b, k) => a + (b - a) * k, part01 = (k, a, b) => ease(Math.min(1, Math.max(0, (k - a) / (b - a))));
// [colour, metal] for face, trim, inside
const COAT = [[0x8a5c34, 0], [0x54361f, 0], [0x3a2618, 0]], HOOD = [[0xa8875a, 0], [0x6e5434, 0], [0x3a2c1c, 0]], HIDE = [[0x3c2a1e, 0.1], [0x2a1d15, 0.1]], TROU = [[0x4c4436, 0], [0x332d24, 0]], IRON = [[0x6c6a68, 0.8], [0xa09c94, 0.9]], DARK = [[0x2c2b2c, 0.6], [0x4a4846, 0.7]], PAINT = [[0xb87a24, 0.35], [0x6a5a48, 0.8]], BRASS = [[0xb08a44, 0.9], [0xd8b468, 1]], RUST = [[0x7a3a20, 0.3], [0x503022, 0.4]], HIDEPL = [[0x4e3c32, 0.55], [0x8a7460, 0.8]];
const LIFT = 0.5, DRIVE = 0.6, SLEW = 0.9, TIP = 0.085, ROOM = 0.4, SPOTS = new Map();   // speeds (units, radians per second), how far a fitting stands out, the lift's clearance on the ground, chosen hardpoints per mech [angle, height]
const U = 4;   // sculpted four times up, so the baked shading has room for the small shapes

export class Mechanic {
  constructor(parts) {
    this.fx = parts; this.mat = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex('steel') })); this.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    const mk = (f, p) => { const b = new Baker(), g = new THREE.Group(), at = (q) => [(q[0] || 0) * U, (q[1] || 0) * U, (q[2] || 0) * U, q[3] || 0, q[4] || 0, q[5] || 0, U]; f({ a: (m, c, ...q) => b.a(m, c, ...at(q)), g: (m, c, ...q) => b.g(m, c, ...at(q)), both: (fn) => b.both(fn) }); const r = b.finish(); for (const [k, m] of [['armor', this.mat], ['lit', this.glow]]) if (r[k]) { r[k].scale(1 / U, 1 / U, 1 / U); g.add(new THREE.Mesh(r[k], m)); } if (p) p.add(g); return g; };
    const rod = (a, b, r, n = 6) => tube([[...a, r], [...b, r]], n), root = this.root = new THREE.Group(), R = this.turret = new THREE.Group(); root.visible = false; root.scale.setScalar(K); root.add(R);
    // crawler: two tracks and a deck that point where it drives; on top a turntable with the counterweight and the boom, free to face the mech
    this.crawler = mk((b) => {
      b.both(() => { b.a(loft([[0, 0.1, 0.5, 0, 0.3], [0.06, 0.12, 0.66, 0, 0.3], [0.2, 0.12, 0.7, 0, 0.3], [0.27, 0.1, 0.56, 0, 0.3]]), DARK, 0.4, 0, 0); for (let i = 0; i < 4; i++) b.a(lathe([[0, 0], [0.07, 0], [0.085, 0.03, 1], [0.03, 0.045], [0, 0.05]], 9), IRON, 0.51, 0.12, -0.42 + i * 0.28, 0, 0, -Math.PI / 2); b.a(bar(0.28, 0.04, 1.2), PAINT, 0.4, 0.3, 0); });
      b.a(bar(0.56, 0.17, 1.02), PAINT, 0, 0.27, 0); b.a(bar(0.46, 0.1, 0.06), DARK, 0, 0.27, 0.53); b.both(() => b.g(ball(0.035, 6), 0xffe2a8, 0.17, 0.3, 0.56)); b.g(bar(0.3, 0.03, 0.02), 0xff4020, 0, 0.3, -0.52);
    }, root);
    mk((b) => {
      b.a(lathe([[0, 0], [0.27, 0], [0.27, 0.05, 1], [0.22, 0.09], [0, 0.09]], 12), IRON, 0, 0.35, 0); b.a(bar(0.52, 0.3, 0.26), RUST, 0, 0.56, -0.52); b.a(bar(0.34, 0.2, 0.2), DARK, 0, 0.5, 0.06);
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
    // hardpoints: a bolted flange with a brass drive nut, a pipe stub and a lamp. Hide gets a wider collar whose clamps bite into it
    const fit = (flesh) => mk((b) => { const z = (pr, pal, x, y, d, s) => b.a(pr, pal, x, y, d, Q, 0, s || 0), r = flesh ? 0.19 : 0.17;
      z(lathe([[0, -0.16], [r * 1.12, -0.16], [r * 1.12, 0.005, 1], [r, 0.03], [0, 0.03]], flesh ? 10 : 8), flesh ? HIDEPL : DARK, 0, 0, 0); z(lathe([[0, 0.02], [0.105, 0.02], [0.105, 0.055, 1], [0.08, 0.062, 1], [0.072, 0.045], [0, 0.045]], 14), IRON, 0, 0, 0); z(lathe([[0, 0.03], [0.045, 0.03], [0.045, TIP - 0.006, 1], [0.03, TIP], [0, TIP]], 6), BRASS, 0, 0, 0);
      for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * 6.283; z(lathe([[0, 0.02], [0.018, 0.02], [0.018, 0.046, 1], [0, 0.05]], 6), IRON, Math.cos(a) * r * 0.82, Math.sin(a) * r * 0.82, 0); }
      b.a(tube([[-0.07, -0.1, 0.03, 0.016], [-0.09, -0.16, 0.055, 0.016], [-0.1, -0.24, 0.01, 0.016], [-0.1, -0.28, -0.08, 0.016]], 6), flesh ? HIDE : BRASS); b.a(bar(0.06, 0.035, 0.05), DARK, 0.02, r * 0.86, 0.04); b.g(ball(0.014, 6), flesh ? 0xffa040 : 0x8affb0, 0.02, r * 0.86, 0.068);
      if (flesh) for (let i = 0; i < 4; i++) { const a = (i + 0.5) / 4 * 6.283, c = Math.cos(a), s = Math.sin(a); b.a(tube([[c * 0.14, s * 0.14, 0.03, 0.03], [c * 0.24, s * 0.24, 0.045, 0.026], [c * 0.31, s * 0.31, 0, 0.02], [c * 0.32, s * 0.32, -0.12, 0.008]], 6), IRON); }
    }); this.fitG = [fit(false), fit(true)]; this.fits = [];
    this.queue = []; this.pt = null; this.w = new THREE.Vector3(); this.v = new THREE.Vector3(); this.nx = new THREE.Vector3(); this.x = 0; this.z = 0; this.hdg = 0; this.slew = 0; this.py = STOW[0]; this.pz = STOW[1]; this.phase = 'off'; this.t = 0; this.pulse = 0; this.beat = 0; this.prof = new Float32Array(160);
  }
  clear() { for (const f of this.fits) f.o.removeFromParent(); this.fits = []; this.to = null; this.pt = null; this.phase = 'off'; this.root.visible = false; this.root.removeFromParent(); this.light(0); }
  light(k, r = 0.5, g = 0.75, b = 1) { const w = this.w; LEVEL_FX.uFxP.value[0].set(w.x, w.y, w.z, 1.15); LEVEL_FX.uFxC.value[0].set(r * k * 0.4, g * k * 0.4, b * k * 0.4); }
  // remember the mech's surface once: points (how far out is it at this height, from this side?) and triangles (where could a fitting sit?)
  attach(holder, m, key) {
    this.holder = holder; holder.updateMatrixWorld(true); const out = [], tri = [], meshes = [], inv = new THREE.Matrix4().copy(holder.matrixWorld).invert(), M = new THREE.Matrix4(), v = this.v, off = new Set(); for (const w of m.wmodels || []) if (w && w.group) w.group.traverse((o) => off.add(o)); if (m.cape) m.cape.traverse((o) => off.add(o));
    m.root.traverseVisible((o) => { if (!o.isMesh || !o.geometry.attributes.position || (o.material && o.material.transparent)) return; const n = o.geometry.attributes.position.count, V = new Float32Array(n * 3), st = Math.max(1, Math.floor(n / 9000)), me = off.has(o) ? -1 : meshes.push(o) - 1; M.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < n; i++) { o.getVertexPosition(i, v).applyMatrix4(M); V[i * 3] = v.x; V[i * 3 + 1] = v.y; V[i * 3 + 2] = v.z; if (i % st === 0) out.push(v.x, v.y, v.z); }
      const ix = o.geometry.index, N = ix ? ix.count : n; for (let i = 0; i + 2 < N; i += 3) { const a = (ix ? ix.getX(i) : i) * 3, b = (ix ? ix.getX(i + 1) : i + 1) * 3, c = (ix ? ix.getX(i + 2) : i + 2) * 3; tri.push([V[a], V[a + 1], V[a + 2], V[b], V[b + 1], V[b + 2], V[c], V[c + 1], V[c + 2], me, a / 3]);
        const e = (S, T) => Math.hypot(V[S] - V[T], V[S + 1] - V[T + 1], V[S + 2] - V[T + 2]), L = Math.max(e(a, b), e(b, c), e(c, a)); if (L < 0.22) continue; const q = Math.min(14, Math.ceil(L / 0.14));   // big flat plates have points only at their corners: fill them in
        for (let i1 = 0; i1 <= q; i1++) for (let i2 = 0; i2 <= q - i1; i2++) { const i3 = q - i1 - i2; if (i1 === q || i2 === q || i3 === q) continue; for (let k = 0; k < 3; k++) out.push((V[a + k] * i1 + V[b + k] * i2 + V[c + k] * i3) / q); } } });
    this.pt = new Float32Array(out); this.top = 0; const low = this.low = []; for (let i = 0; i < out.length; i += 3) { this.top = Math.max(this.top, out[i + 1]); if (out[i + 1] < 0.65) { const a = Math.atan2(out[i], out[i + 2]), j = Math.floor((a / 6.2832 + 0.5) * 72) % 72, r = Math.hypot(out[i], out[i + 2]); if (!low[j] || r > low[j][1]) low[j] = [a, r]; } }
    this.tri = tri; this.strips = new Map();
    this.place(m, meshes, key); this.tri = this.strips = null; holder.add(this.root); this.root.visible = true; this.next(true);
  }
  // the triangles that can be seen from angle th near its middle line, sorted by height (5 steps per unit)
  strip(th, s, c) { let b = this.strips.get(th); if (b) return b; this.strips.set(th, b = []); const w = this.pad + 0.01; for (const t of this.tri) { const u0 = t[0] * c - t[2] * s, u1 = t[3] * c - t[5] * s, u2 = t[6] * c - t[8] * s; if ((u0 > w && u1 > w && u2 > w) || (u0 < -w && u1 < -w && u2 < -w) || t[0] * s + t[2] * c < -0.3) continue; const y0 = Math.max(0, Math.floor(Math.min(t[1], t[4], t[7]) * 5)), y1 = Math.floor(Math.max(t[1], t[4], t[7]) * 5); for (let y = y0; y <= y1; y++) (b[y] || (b[y] = [])).push(t); } return b; }
  // first surface met coming in from outside at angle th, height y, l to the side -> [distance from the middle, triangle]
  ray(bins, s, c, y, l) { let d = -1, hit = null; for (const t of bins[Math.floor(y * 5)] || []) { const u0 = t[0] * c - t[2] * s - l, u1 = t[3] * c - t[5] * s - l, u2 = t[6] * c - t[8] * s - l, v0 = t[1] - y, v1 = t[4] - y, v2 = t[7] - y, a = u1 * v2 - u2 * v1, b = u2 * v0 - u0 * v2, e = u0 * v1 - u1 * v0; if (!((a >= 0 && b >= 0 && e >= 0) || (a <= 0 && b <= 0 && e <= 0))) continue; const w = a + b + e; if (Math.abs(w) < 1e-9) continue; const q = ((t[0] * s + t[2] * c) * a + (t[3] * s + t[5] * c) * b + (t[6] * s + t[8] * c) * e) / w; if (q > d) { d = q; hit = t; } } return hit ? [d, hit] : null; }
  // would a fitting sit flat here? score 0 = perfect. null = no body there, or a gun is in the way
  seat(th, h) {
    const s = Math.sin(th), c = Math.cos(th), W = this.pad, B = this.strip(th, s, c), r = []; for (const [l, y] of [[0, 0], [W, 0], [-W, 0], [0, W], [0, -W]]) { const q = this.ray(B, s, c, h + y, l); if (!q || q[1][9] < 0) return null; r.push(q); } if (r[0][0] < 0.16) return null;
    const d = r.map((q) => q[0]), sl = (d[1] - d[2]) / (2 * W), sy = (d[3] - d[4]) / (2 * W), n = new THREE.Vector3(s - sl * c, -sy, c + sl * s).normalize(), f = n.x * s + n.z * c, bump = Math.abs(d[1] + d[2] - 2 * d[0]) + Math.abs(d[3] + d[4] - 2 * d[0]), o = Math.max(0, d[0] - (d[1] + d[2] + d[3] + d[4]) / 4);
    return { th, h, d: d[0] + Math.min(0.03, o * 0.3), n, t: r[0][1], score: bump * 3 + Math.max(0, 0.9 - f) * 3, f };
  }
  // room for the platform at the top, then for the boom under it
  reach(g) { const r = g.d + this.tip + REACH * K, pr = this.profile(g.th, 0.16), up = (y0, y1) => { let m = 0; for (let j = Math.max(0, Math.floor(y0 * 20)); j <= Math.min(159, Math.floor(y1 * 20)); j++) m = Math.max(m, pr[j]); return m; }; g.base = Math.max(this.clearAt(g.th), r + 0.25 + g.h * 0.34);
    let bad = Math.max(0, up(g.h - 0.24, g.h + 0.14) - g.d - 0.1) * 4; for (let j = 1; j < 8; j++) { const k = j / 8, y = k * (g.h - 0.25); bad += Math.max(0, up(y - 0.06, y + 0.06) + 0.05 - lerp(g.base, r + 0.1, k)) * 2; } return bad; }
  // nearest the crawler may pass to the middle at this angle without touching a foot
  clearAt(a) { let m = 0.6; for (const q of this.low) if (q) { const e = a - q[0], l = Math.abs(q[1] * Math.sin(e)), c = Math.cos(e); if (c > 0 && l < ROOM) m = Math.max(m, q[1] * c + Math.sqrt(ROOM * ROOM - l * l)); } return m; }
  // bolt the fittings on: one in every eighth of a turn, then the best of the rest at other heights
  place(m, meshes, key) {
    const flesh = m.creature && !m.energy, thin = !!m.energy, T = this.top, na = thin ? 11 : 5, nh = thin ? 6 : 4; this.pad = thin ? 0.05 : 0.13; this.tip = TIP * (this.fs = thin ? 0.55 : 1);   // Ascendants are bare frames: smaller fittings, clamped to a limb
    let pick = []; const old = SPOTS.get(key);
    if (old) { for (const [a, h] of old) { const g = this.seat(a, h); if (g && this.reach(g) < 0.5) pick.push(g); } } if (pick.length < 4) { pick = []; const all = [];
      for (let q = 0; q < 8; q++) for (let b = 0; b < 3; b++) { const l = []; for (let i = 0; i < na; i++) for (let j = 0; j < nh; j++) { const g = this.seat((q + (i + 0.5) / na) / 8 * 6.2832 - Math.PI, T * (0.15 + (b + (j + 0.5) / nh) * 0.2)); if (g) l.push(g); } l.sort((x, y) => x.score - y.score); for (const g of l.slice(0, 3)) { g.bad = this.reach(g); g.score += g.bad; g.q = q; } l.length = Math.min(3, l.length); l.sort((x, y) => x.score - y.score); if (l[0]) all.push(l[0]); }
      all.sort((x, y) => x.score - y.score); const far = (g) => pick.every((o) => Math.hypot(Math.sin(g.th) * g.d - Math.sin(o.th) * o.d, g.h - o.h, Math.cos(g.th) * g.d - Math.cos(o.th) * o.d) > 0.75), had = new Set();
      for (const g of all) if (!had.has(g.q) && g.score < 1.2 && g.bad < 0.3 && far(g)) { had.add(g.q); pick.push(g); } for (const g of all) if (pick.length < 10 && !pick.includes(g) && g.score < 0.5 && far(g)) pick.push(g); if (!pick.length && all[0]) pick.push(all[0]); SPOTS.set(key, pick.map((g) => [g.th, g.h])); }
    const X = new THREE.Matrix4(), q = new THREE.Quaternion(), z = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), one = new THREE.Vector3().setScalar(this.fs);
    for (const g of pick) { const o = g.o = this.fitG[flesh ? 1 : 0].clone(), k = meshes[g.t[9]]; z.copy(g.n); x.set(z.z, 0, -z.x).normalize(); y.crossVectors(z, x); q.setFromRotationMatrix(X.makeBasis(x, y, z)); o.position.set(Math.sin(g.th) * g.d, g.h, Math.cos(g.th) * g.d); o.quaternion.copy(q); o.scale.copy(one); g.at = [0, 0, 0];
      if (k.isSkinnedMesh) { g.k = k; g.i = g.t[10]; g.p0 = o.position.clone(); g.v0 = k.getVertexPosition(g.i, new THREE.Vector3()).applyMatrix4(k.matrixWorld); this.holder.worldToLocal(g.v0); this.holder.add(o); } else { X.compose(o.position, q, one).premultiply(this.holder.matrixWorld).premultiply(new THREE.Matrix4().copy(k.matrixWorld).invert()); X.decompose(o.position, o.quaternion, o.scale); k.add(o); }
      o.updateMatrixWorld(true); this.reach(g); g.t = null; this.fits.push(g); }
  }
  // the mech breathes and sways: skinned bodies carry their fittings along here, rigid ones have them as children. Then: where is the fitting he works on? (holder space)
  follow() { const v = this.v; for (const g of this.fits) if (g.k) { g.k.getVertexPosition(g.i, v).applyMatrix4(g.k.matrixWorld); this.holder.worldToLocal(v); g.o.position.copy(g.p0).add(v).sub(g.v0); g.o.updateMatrixWorld(true); } const g = this.to; if (g && g.o) { v.set(0, 0, TIP).applyMatrix4(g.o.matrixWorld); this.holder.worldToLocal(v); v.toArray(g.at); } }
  // how far the surface reaches at each height (20 steps per unit) inside a strip w to either side
  profile(th, w) { const P = this.pt, s = Math.sin(th), c = Math.cos(th), o = this.prof.fill(0); for (let i = 0; i < P.length; i += 3) { const l = P[i] * c - P[i + 2] * s; if (l > w || l < -w) continue; const j = Math.floor(P[i + 1] * 20), q = P[i] * s + P[i + 2] * c; if (j >= 0 && j < 160 && q > o[j]) o[j] = q; } return o; }
  next(first) {
    if (!this.queue.length) this.queue = JOBS.slice().sort(() => Math.random() - 0.5); this.job = this.queue.pop(); const yaw = this.holder.rotation.y, [a0, a1] = this.front ? [-0.7, 0.3] : [-1.5, -0.7], was = this.to; let g = null, top = 1e9;
    for (const f of this.fits) { const a = wrap(f.th + yaw), s = (a < a0 ? a0 - a : a > a1 ? a - a1 : 0) * 3 + Math.random() + (f === was ? 1.5 : 0); if (s < top) { top = s; g = f; } }   // a hardpoint on the side facing us, where it stays in view while the stand turns
    if (!g) { this.phase = 'off'; this.root.visible = false; return; } this.to = g; this.follow();
    if (first) { const a = g.th - 0.55, r = Math.max(g.base, this.clearAt(a)) + 0.5; this.x = Math.sin(a) * r; this.z = Math.cos(a) * r; this.py = STOW[0]; this.pz = STOW[1]; this.slew = 0; }
    // the way round: from here to below the fitting, never closer than the feet allow
    const N = 48, t0 = Math.atan2(this.x, this.z), r0 = Math.hypot(this.x, this.z), dt = wrap(g.th - t0), ang = [], min = []; let R = []; for (let i = 0; i <= N; i++) { const u = i / N; ang.push(t0 + dt * u); min.push(this.clearAt(ang[i])); R.push(Math.max(min[i], lerp(r0, g.base, u))); } R[0] = r0; R[N] = g.base;
    for (let k = 0; k < 40; k++) R = R.map((r, i) => (i && i < N ? Math.max(min[i], (R[i - 1] + 2 * r + R[i + 1]) / 4) : r)); const P = this.path = []; let L = 0; for (let i = 0; i <= N; i++) { const x = Math.sin(ang[i]) * R[i], z = Math.cos(ang[i]) * R[i]; if (i) L += Math.hypot(x - P[i - 1][0], z - P[i - 1][1]); P.push([x, z, L]); } this.len = L;
    if (first) this.hdg = this.along(0)[2]; this.py0 = this.py; this.pz0 = this.pz; this.go('lower', first ? 0 : Math.abs(this.py - STOW[0]) * K / LIFT + 0.8);
    for (const k of JOBS) this.tools[k].visible = k === this.job; this.mask.visible = this.job === 'weld' || this.job === 'saw';
  }
  go(phase, T) { this.phase = phase; this.T = T; this.t = 0; this.h0 = this.hdg; this.s0 = this.slew; }
  // place on the way after d units, and which way it runs there
  along(d) { const at = (s) => { const P = this.path; s = Math.min(this.len, Math.max(0, s)); let i = 1; while (i < P.length - 1 && P[i][2] < s) i++; const a = P[i - 1], b = P[i], k = (s - a[2]) / (b[2] - a[2] || 1); return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)]; }, p = at(d), a = at(d - 0.1), b = at(d + 0.1); return [p[0], p[1], Math.atan2(b[0] - a[0], b[1] - a[1])]; }
  update(dt, t) {
    if (!this.pt || this.phase === 'off') return; this.t += dt; this.follow(); const g = this.to, k = this.T ? Math.min(1, this.t / this.T) : 1, done = k >= 1, dx = g.at[0] - this.x, dz = g.at[2] - this.z, aim = Math.atan2(dx, dz), far = Math.max(STOW[1] * 0.6, Math.hypot(dx, dz) / K - REACH), high = Math.max(STOW[0], g.at[1] / K - SH); let work = 0;
    // pull back and come down, turn on the spot, drive there nose first, swing the boom to the mech, go up, reach out, work
    if (this.phase === 'lower') { this.pz = lerp(this.pz0, STOW[1], part01(k, 0, 0.35)); this.py = lerp(this.py0, STOW[0], part01(k, 0.12, 1)); if (done) { const a = this.along(0)[2], move = this.len > 0.25; this.go(move ? 'turn' : 'swing', move ? Math.max(Math.abs(wrap(a - this.hdg)), Math.abs(wrap(this.slew))) / SLEW * 1.3 : 0.1); } }
    else if (this.phase === 'turn') { this.hdg = this.h0 + wrap(this.along(0)[2] - this.h0) * ease(k); this.slew = wrap(this.s0) * (1 - ease(k)); if (done) this.go('drive', this.len / DRIVE + 0.6); }
    else if (this.phase === 'drive') { const q = this.along(this.len * ease(k)); this.x = q[0]; this.z = q[1]; this.hdg = q[2]; if (done) this.go('swing', Math.abs(wrap(aim - this.hdg)) / SLEW * 1.3 + 0.2); }
    else if (this.phase === 'swing') { this.slew = this.s0 + wrap(aim - this.hdg - this.s0) * ease(k); if (done) { this.py0 = this.py; this.pz0 = this.pz; this.go('rise', Math.abs(high - this.py) * K / LIFT + 1); } }
    else { this.slew = wrap(aim - this.hdg); if (this.phase === 'rise') { this.py = lerp(this.py0, high, part01(k, 0, 0.88)); this.pz = lerp(this.pz0, far, part01(k, 0.65, 1)); if (done) { this.go('work', rnd(12, 16)); this.beat = 0; } } else { this.py = high; this.pz = far; work = Math.max(0, Math.min(1, this.t * 2.5, (this.T - this.t) * 2.5)); if (done) { this.next(); return; } } }
    const R = this.root, face = this.hdg + this.slew, s = -Math.sin(face), c = -Math.cos(face); R.position.set(this.x, 0, this.z); R.rotation.y = this.hdg; this.turret.rotation.y = this.slew; this.deck.position.set(0, this.py, this.pz);   // s, c: from the mech out toward him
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
