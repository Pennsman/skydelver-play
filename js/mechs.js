// The playable mechs, Ascendants and Bioids as war machines: braced legs with real pistons, slab armour over a dark frame, guns built into the forearms.
// Fantasy lives in the silhouette (helms, horns, heraldry), not in costume. Every moving part is baked once and shared.
import * as THREE from 'three';
import { loft, tube, lathe, ring, plate, shell, ball, Baker } from './meshkit.js';
import { patchArmorMat } from './levelfx.js';
import { getTex } from './tex.js';

import { buildAscended, buildAscendedWreck } from './ascend.js';
import { buildCreature, buildCreatureWreck, buildCreaturePort } from './bioids.js';
const TAU = Math.PI * 2, Q = Math.PI / 2, { sin, cos, abs, min, max } = Math;
// main paint, second paint, heraldic metal (used sparingly), cloth, glow, eye
const PAL = {
  bulwark: { main: 0x35485f, alt: 0x77726a, trim: 0x8f6c38, cloth: 0x5a1f1a, glow: 0xff8a30, eye: 0xffb648 },
  wraith:  { main: 0x35323f, alt: 0x565064, trim: 0x6c6878, cloth: 0x1c1922, glow: 0xa070ff, eye: 0xd0a8ff },
  jackal:  { main: 0x6f4630, alt: 0x4a443e, trim: 0xb9aa88, cloth: 0x5a2418, glow: 0xff8a28, eye: 0xffc83a },
  mender:  { main: 0x44564a, alt: 0x8d8877, trim: 0xc9c2ac, cloth: 0x7a7058, glow: 0x5fe8a0, eye: 0xb8ffd8 },
  hornet:  { main: 0x8a6f20, alt: 0x2f2c2a, trim: 0xb9aa88, cloth: 0x2a2418, glow: 0xffb030, eye: 0xffe890 },
  kestrel: { main: 0x5c6e76, alt: 0xa09078, trim: 0xb0b4b4, cloth: 0x26343a, glow: 0x60d0ff, eye: 0xc8f4ff },
  brand:   { main: 0x6e2c1e, alt: 0x3c3633, trim: 0x9a6a34, cloth: 0x2a1812, glow: 0xff6a20, eye: 0xffc860 },
  anvil:   { main: 0x3a5a5c, alt: 0xa86e24, trim: 0x8d8877, cloth: 0x20302f, glow: 0xffb050, eye: 0xffe0a0 },
  tempest: { main: 0x405468, alt: 0x7f8a96, trim: 0x9c8550, cloth: 0x243a5c, glow: 0x6fdcff, eye: 0xdffcff },
  veil:    { main: 0x332b4c, alt: 0x4d4468, trim: 0x9a90ac, cloth: 0x281d46, glow: 0xa860ff, eye: 0xe6c8ff },
  nova:    { main: 0x5a2a25, alt: 0x37302f, trim: 0x94692f, cloth: 0x521a24, glow: 0xff8a2c, eye: 0xffe090 },
  skitter: { flesh: 1, main: 0x7d4c3e, alt: 0x9a5a50, trim: 0xb9a888, cloth: 0x3a1a18, glow: 0xff9a50, eye: 0xffd070 },
  talon:   { main: 0x5a5a3c, alt: 0x3c3c36, trim: 0xb0a070, cloth: 0x4a2a18, glow: 0xffc040, eye: 0xfff0a0 },
  bastion: { main: 0x7a5a28, alt: 0x4a4640, trim: 0x9a8a6a, cloth: 0x3a2a18, glow: 0xff9030, eye: 0xffc860 },
  wisp:    { main: 0x3a6a68, alt: 0x9aa8a4, trim: 0xb0b4a8, cloth: 0x1c4040, glow: 0x90ffe8, eye: 0xe8fffa },
  cinder:  { main: 0x6a2a1c, alt: 0x26211f, trim: 0x9a7040, cloth: 0x4a1410, glow: 0xff6a24, eye: 0xffd080 },
  oracle:  { main: 0x2f4a42, alt: 0x8a8068, trim: 0xa88a48, cloth: 0x203a34, glow: 0xffdc88, eye: 0xfff6d8 },
  harrow:  { flesh: 1, main: 0x7a684c, alt: 0x8a5046, trim: 0xb9a888, cloth: 0x2e2018, glow: 0xffb060, eye: 0xffe080 },
  vitriol: { flesh: 1, main: 0x59633c, alt: 0x7a6a48, trim: 0xb9a888, cloth: 0x20280f, glow: 0xb8f040, eye: 0xe8ff90 },
  gorehorn:{ flesh: 1, main: 0x73382a, alt: 0x964a3c, trim: 0xb9a888, cloth: 0x2a100c, glow: 0xff7a40, eye: 0xffb060 },
  matriarch:{ flesh: 1, main: 0x6e4c5c, alt: 0x94606a, trim: 0xb9a888, cloth: 0x2a1822, glow: 0xff80b0, eye: 0xffc0dc },
  behemoth:{ flesh: 1, main: 0x64523e, alt: 0x8c5a4c, trim: 0xb9a888, cloth: 0x2e2018, glow: 0xffa858, eye: 0xffc860 },
};
const BONE = [0xb9aa88, 0.15], DARK = [0x17161a, 0.15], STEEL = [0x757880, 0.85], IRON = [0x33343a, 0.6];
const wear = (h, k = 0.42, to = 0xa39c90) => new THREE.Color(h).lerp(new THREE.Color(to), k).getHex();   // chipped edges: the paint rubbed toward bare metal
// rarity finish: better edge metal, a painted unit colour and a status-lamp colour. Index = RARITY; 0 is the stock mech.
const RAR = [null, { p: 0x3f7d48, l: 0x6fe07c }, { p: 0x2f6a9e, l: 0x5ab4ff }, { p: 0x71449c, l: 0xbe80ff }, { p: 0xb47a24, l: 0xffb63c }];
const EDGE = [[0.42, 0xa39c90, 0.75], [0.46, 0xaaa498, 0.82], [0.5, 0xb4b0a6, 0.88], [0.55, 0xc0bdb6, 0.94], [0.58, 0xcbbf9f, 1]];
// Bioids: hide, raw muscle, bone and sinew instead of paint and steel
const fleshOf = (c, r) => { const q = (h, h2, d) => [[h, 0.05], [h2, 0.05], [d, 0]], bone = [[0xc2b390, 0.1], [0xddd0ae, 0.1], [0x3a3026, 0]];
  return { r, flesh: 1, R: r ? [[RAR[r].p, 0.1], [wear(RAR[r].p, 0.3), 0.1], DARK] : null, l: r ? RAR[r].l : 0, M: q(c.main, wear(c.main, 0.25, 0xd0a890), 0x2a1714), A: q(c.alt, wear(c.alt, 0.25, 0xe0b0a0), 0x2a1714), T: bone, S: bone, B: bone, I: q(0x4a2a28, 0x6a3c36, 0x1c0e0c), D: q(0x1c0e0c, 0x2a1714, 0x120808), N: [[c.cloth, 0], [c.cloth, 0], [c.cloth, 0]], g: c.glow, e: c.eye }; };
const palOf = (c, r = 0, [k, to, met] = EDGE[r]) => (c.flesh ? fleshOf(c, r) : {
  r, R: r ? [[RAR[r].p, 0.35], [wear(RAR[r].p, k, to), met], DARK] : null, l: r ? RAR[r].l : 0,
  M: [[c.main, 0.4], [wear(c.main, k, to), met], DARK], A: [[c.alt, 0.4], [wear(c.alt, k, to), met], DARK], T: [[c.trim, 0.85], [wear(c.trim), 0.9], DARK],
  S: [STEEL, r > 2 ? [0xb4b6bc, 0.95] : [0x9a9ca2, 0.9], DARK], I: [IRON, [0x55565c, 0.8], DARK], D: [DARK, IRON, DARK], B: [BONE, [0xcfc3a4, 0.2], DARK], N: [[c.cloth, 0], [c.cloth, 0], [c.cloth, 0]], g: c.glow, e: c.eye,
});
const X = {}; for (const k in PAL) X[k] = palOf(PAL[k]);
const rarOf = (r) => Math.max(0, Math.min(4, r | 0)), vid = (id, r) => (r ? id + '#' + r : id);   // vid: palette + geometry-cache name of one rarity of a mech
const palFor = (id, r) => X[vid(id, r)] || (X[vid(id, r)] = palOf(PAL[id], r));

const GEO = new Map();
function part(key, group, M, fn) {
  let r = GEO.get(key); if (!r) { const b = new Baker(); fn(b); GEO.set(key, r = b.finish()); }
  for (const [k, m] of [['armor', M.body], ['lit', M.lit], ['rune', M.accent]]) if (r[k]) group.add(new THREE.Mesh(r[k], m));
}
function materials(ch) {
  const body = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex(ch.regen ? 'hide' : 'steel'), emissive: 0x000000 }));
  const accent = new THREE.MeshLambertMaterial({ color: ch.accent, emissive: ch.accent, emissiveIntensity: 0.35 });
  const lit = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }); lit.color.multiplyScalar(1.35);
  const glow = new THREE.MeshBasicMaterial({ color: ch.accent });
  return { body, accent, lit, glow };
}

// ---- hard-surface kit ---------------------------------------------------------------------------
const hull = (secs) => loft(secs.map(q => { const o = q.slice(); o[4] = (q[4] === undefined ? 0.3 : q[4]) * 0.62; return o; }), 16);                                       // faceted armour block, stacked along Y
const box = (w, h, d, c = 0.2) => { const k = min(w, h, d) * 0.16; return hull([[-h / 2, w / 2 - k, d / 2 - k, 0, c], [-h / 2 + k, w / 2, d / 2, 0, c], [h / 2 - k, w / 2, d / 2, 0, c], [h / 2, w / 2 - k, d / 2 - k, 0, c]]); };
const pan = (w0, w1, h, cut = 0.12, d = 0.1) => { cut *= 0.62; const a = w0 / 2, e = w1 / 2, t = h / 2; return plate([[-a + cut, t], [a - cut, t], [a, t - cut], [e, -t + cut], [e - cut, -t], [-e + cut, -t], [-e, -t + cut], [-a, t - cut]], d, 0.03); };   // bolted-on armour panel (w0 top, w1 bottom)
const drum = (r, l) => lathe([[0, -l / 2, 0], [r * 0.82, -l / 2, 1], [r, -l / 2 + r * 0.14, 0], [r, l / 2 - r * 0.14, 1], [r * 0.82, l / 2, 0], [0, l / 2, 0]], 12, 25);
const rod = (a, b, r, seg = 7) => tube([[...a, r], [...b, r]], seg);
const horn = (pts, r, seg = 6) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n = 6; return tube(c.getPoints(n).map((p, i) => [p.x, p.y, p.z, max(0.012, r * (1 - Math.pow(i / n, 1.7)))]), seg); };
// flesh: a splined tube with its own thickness at every point, and a lopsided lump
const meat = (pts, seg = 9, n = 8) => { const c = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q[0], q[1], q[2]))), L = pts.length - 1, out = []; for (let i = 0; i <= n; i++) { const u = i / n, v = c.getPoint(u), k = u * L, j = min(L - 1, k | 0), f = k - j, s = f * f * (3 - 2 * f); out.push([v.x, v.y, v.z, pts[j][3] + (pts[j + 1][3] - pts[j][3]) * s]); } return tube(out, seg); };
const blob = (rx, ry, rz, k = 0.07, seg = 10) => { const o = ball(1, seg); o.p = o.p.map(q => { const x = q[0] * rx, y = q[1] * ry, z = q[2] * rz, l = Math.hypot(x, y, z) || 1, d = 1 + k * (sin(x * 3.9 + 1) + sin(y * 4.8 + 2) + sin(z * 4.4)) / l; return [x * d, y * d, z * d]; }); return o.crease(66); };
const along = (secs) => hull(secs);                                          // same as hull, meant to be turned with rx = Q so it runs along +z
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
function piston(b, p, a, c, r) { b.a(rod(a, mix3(a, c, 0.58), r), p.I); b.a(rod(mix3(a, c, 0.5), c, r * 0.58), p.S); }
function louver(b, p, w, h, n, x, y, z, rx = 0, ry = 0, hot) {                // recessed vent with slats; hot = glow behind them
  const q = new THREE.Euler(rx, ry, 0), at = (u, v, k) => { const o = new THREE.Vector3(u, v, k).applyEuler(q); return [x + o.x, y + o.y, z + o.z]; };
  b.a(box(w + 0.1, h + 0.1, 0.1), p.I, x, y, z, rx, ry); if (hot) b.g(box(w * 0.92, h * 0.9, 0.04), hot, ...at(0, 0, 0.045), rx, ry); else b.a(box(w * 0.94, h * 0.92, 0.04), p.D, ...at(0, 0, 0.045), rx, ry);
  for (let i = 0; i < n; i++) b.a(box(w, h / n * 0.5, 0.09), p.S, ...at(0, h * ((i + 0.5) / n - 0.5), 0.07), rx + 0.5, ry);
}
function nozzle(b, p, x, y, z, r, rx = 0.5) {
  b.a(lathe([[0, 0.5, 0], [r * 0.75, 0.46, 0], [r, 0.2, 0], [r * 0.8, -0.1, 1], [r * 1.12, -0.5, 1], [r, -0.5, 2], [r * 0.6, -0.15, 2], [0, -0.12, 2]], 10, 25), p.I, x, y, z, rx); b.g(lathe([[0, -0.2], [r * 0.55, -0.2], [r * 0.3, -0.26], [0, -0.28]], 8), p.g, x, y, z, rx);
}

// ---- legs: built straight down, bent into a braced stance by poseLegs -------------------------------
function legs(id, o, M, legsG, H) {
  const p = X[id], W = o.w, L1 = o.L1, L2 = o.L2, A = o.A, out = [];
  for (const s of [-1, 1]) {
    const hip = new THREE.Group(), knee = new THREE.Group(), foot = new THREE.Group(); hip.rotation.order = 'ZXY'; hip.position.set(s * o.hip, H, 0); knee.position.y = -L1; foot.position.y = -L2; hip.add(knee); knee.add(foot); legsG.add(hip);
    part(id + 'hip' + s, hip, M, (b) => { b.side = s;
      b.a(drum(W * 0.58, W * 1.25), p.I, 0, 0, 0, 0, 0, Q); b.a(drum(W * 0.34, W * 0.2), p.S, W * 0.68, 0, 0, 0, 0, Q);
      b.a(hull([[-L1, W * 0.3, W * 0.32], [-L1 * 0.5, W * 0.4, W * 0.42], [0, W * 0.34, W * 0.4]]), p.I);
      b.a(hull([[-L1 * 0.84, W * 0.48, W * 0.46, W * 0.1, 0.3, 0.05], [-L1 * 0.7, W * 0.6, W * 0.58, W * 0.1, 0.3, 0.08], [-L1 * 0.26, W * 0.72, W * 0.7, W * 0.08, 0.3, 0.08], [-L1 * 0.08, W * 0.58, W * 0.56, W * 0.06, 0.3, 0.04]]), p.M);
      b.a(pan(W * 1.0, W * 0.76, L1 * 0.5, W * 0.16), o.alt ? p.M : p.A, W * 0.7, -L1 * 0.44, W * 0.08, 0, Q, 0);
      b.a(pan(W * 0.74, W * 0.6, L1 * 0.36, W * 0.14), p.M, 0, -L1 * 0.44, W * 0.8, 0.06);
      piston(b, p, [W * 0.2, -L1 * 0.2, -W * 0.72], [W * 0.2, -L1 * 0.96, -W * 0.42], W * 0.13); piston(b, p, [-W * 0.2, -L1 * 0.2, -W * 0.72], [-W * 0.2, -L1 * 0.96, -W * 0.42], W * 0.13);
    });
    part(id + 'knee' + s, knee, M, (b) => { b.side = s;
      b.a(drum(W * 0.44, W * 1.12), p.I, 0, 0, 0, 0, 0, Q); b.both(() => b.a(drum(W * 0.3, W * 0.16), p.S, W * 0.6, 0, 0, 0, 0, Q));
      // knee guard: a wedge that rides over the joint
      b.a(hull([[-W * 0.62, W * 0.3, W * 0.12, W * 0.5, 0.3, 0.05], [-W * 0.2, W * 0.48, W * 0.26, W * 0.5, 0.3, 0.12], [W * 0.3, W * 0.46, W * 0.24, W * 0.52, 0.3, 0.12], [W * 0.72, W * 0.26, W * 0.1, W * 0.56, 0.3, 0.05]]), o.alt ? p.A : p.M);
      if (o.dig) {   // reverse hock: shank sweeps back, a long metatarsal drives down to the claw
        const hy = -L2 * 0.5, hz = -W * 1.15, a1 = Math.atan2(-hz, -hy), a2 = Math.atan2(-hz, L2 + hy), l1 = Math.hypot(hy, hz), l2 = Math.hypot(L2 + hy, hz);
        b.a(hull([[-l1, W * 0.26, W * 0.26], [-l1 * 0.5, W * 0.34, W * 0.36], [0, W * 0.3, W * 0.32]]), p.I, 0, 0, 0, a1); b.a(hull([[-l1 * 0.92, W * 0.4, W * 0.36, W * 0.06, 0.3, 0.05], [-l1 * 0.45, W * 0.6, W * 0.52, W * 0.06, 0.3, 0.1], [-l1 * 0.12, W * 0.44, W * 0.4, 0, 0.3]]), p.M, 0, 0, 0, a1);
        b.a(drum(W * 0.36, W * 0.95), p.S, 0, hy, hz, 0, 0, Q); b.a(hull([[-l2, W * 0.24, W * 0.24], [0, W * 0.28, W * 0.3]]), p.I, 0, hy, hz, -a2); b.a(hull([[-l2 * 0.86, W * 0.4, W * 0.38, W * 0.08, 0.3, 0.05], [-l2 * 0.4, W * 0.46, W * 0.44, W * 0.08, 0.3, 0.08], [-l2 * 0.1, W * 0.34, W * 0.32, W * 0.06, 0.3]]), p.A, 0, hy, hz, -a2);
        b.a(horn([[0, hy + W * 0.1, hz - W * 0.2], [0, hy + W * 0.4, hz - W * 0.55], [0, hy + W * 0.95, hz - W * 0.62]], W * 0.2), p.B); piston(b, p, [0, -L2 * 0.12, -W * 0.52], [0, hy + W * 0.1, hz - W * 0.05], W * 0.12);
      } else {
        b.a(hull([[-L2, W * 0.28, W * 0.3], [-L2 * 0.1, W * 0.34, W * 0.36]]), p.I);
        // greave: slim under the knee, heavy calf, flared cuff over the ankle
        const c = o.calf || 1;
        b.a(hull([[-L2 * 0.95, W * 0.6 * c, W * 0.64 * c, -W * 0.02, 0.28, 0.04], [-L2 * 0.8, W * 0.7 * c, W * 0.72 * c, -W * 0.04, 0.28, 0.08], [-L2 * 0.42, W * 0.7 * c, W * 0.74 * c, -W * 0.1, 0.28, 0.1], [-L2 * 0.2, W * 0.52, W * 0.52, -W * 0.04, 0.28, 0.06]]), p.M);
        b.a(plate([[-W * 0.26, L2 * 0.3], [W * 0.26, L2 * 0.3], [W * 0.38, L2 * 0.12], [W * 0.3, -L2 * 0.28], [0, -L2 * 0.36], [-W * 0.3, -L2 * 0.28], [-W * 0.38, L2 * 0.12]], 0.12, 0.035), o.alt ? p.M : p.A, 0, -L2 * 0.56, W * 0.76 * c, 0.05);
        b.a(pan(W * 0.72, W * 0.84, L2 * 0.42, W * 0.14), p.M, W * 0.72 * c, -L2 * 0.6, -W * 0.08, 0, Q, 0.02);
        louver(b, p, W * 0.62, L2 * 0.26, 3, 0, -L2 * 0.52, -W * 0.84 * c, 0, Math.PI); piston(b, p, [W * 0.3, -L2 * 0.72, -W * 0.6], [W * 0.26, -L2 * 1.02, -W * 0.5], W * 0.11);
      }
    });
    part(id + 'foot' + s, foot, M, (b) => { b.side = s; const g = -A;
      b.a(drum(W * 0.34, W * 0.86), p.S, 0, 0, 0, 0, 0, Q);
      if (o.dig) {
        b.a(hull([[g + 0.04, W * 0.42, W * 0.5], [g + A * 0.7, W * 0.4, W * 0.46], [W * 0.16, W * 0.26, W * 0.26]]), p.I);
        for (const k of [-1, 0, 1]) { const r = k * 0.38; b.a(hull([[0, W * 0.21, W * 0.62, W * 0.62, 0.25], [A * 0.42, W * 0.2, W * 0.56, W * 0.56, 0.25], [A * 0.86, W * 0.13, W * 0.32, W * 0.3, 0.25]]), p.M, k * W * 0.24, g, W * 0.1, 0, r); b.a(horn([[0, A * 0.34, W * 1.05], [0, A * 0.4, W * 1.45], [0, 0.02, W * 1.78]], W * 0.2, 5), p.B, k * W * 0.24, g, W * 0.1, 0, r); }
        b.a(hull([[0, W * 0.2, W * 0.36, -W * 0.4], [A * 0.5, W * 0.16, W * 0.26, -W * 0.3]]), p.M, 0, g, -W * 0.1);
      } else {
        b.a(hull([[g, W * 0.72, W * 1.12, W * 0.28, 0.24], [g + A * 0.2, W * 0.74, W * 1.14, W * 0.28, 0.24], [g + A * 0.28, W * 0.62, W * 1.0, W * 0.24, 0.24]]), p.I);   // tread plate
        b.a(hull([[g + A * 0.26, W * 0.62, W * 0.62, -W * 0.06, 0.25], [g + A * 0.75, W * 0.54, W * 0.56, -W * 0.04, 0.25], [g + A * 1.2, W * 0.32, W * 0.36, 0, 0.25]]), p.M);
        b.both(() => b.a(hull([[g + A * 0.1, W * 0.31, W * 0.5, W * 1.08, 0.2], [g + A * 0.5, W * 0.29, W * 0.42, W * 0.98, 0.2], [g + A * 0.88, W * 0.22, W * 0.2, W * 0.72, 0.2]]), p.M, W * 0.35)); b.both(() => b.a(hull([[g + A * 0.06, W * 0.27, W * 0.14, W * 1.5, 0.2], [g + A * 0.44, W * 0.25, W * 0.1, W * 1.42, 0.2]]), p.S, W * 0.35));   // split toes, steel caps
        b.a(hull([[g, W * 0.3, W * 0.28, -W * 0.92, 0.25], [g + A * 0.6, W * 0.24, W * 0.16, -W * 0.74, 0.25]]), p.S);
      }
    });
    out.push({ hip, knee, foot, side: s });
  }
  return out;
}
// Two-bone leg solve: feet stay planted on the ground while the hips move over them. ph = walk phase, amt = 0 standing .. 1 full stride, bob = hip height change.
// g = the stride in progress (stride() below): { A half the length of a step, duty share of the cycle a foot is down, x, z direction of travel seen from the hips }.
// A foot on the ground moves back at exactly the speed the body moves forward, so it stays where it was put.
const BACK = 0.15;   // a foot lands this much closer than it leaves (share of A): the trailing leg pushes off the toes, which reaches further
export function stride(md, v, top) {   // v = ground speed, top = full speed. -> the g above plus `rate`: phase per second
  const R = md.P.L1 + md.P.L2, run = min(1, v / max(1, top)), k = min(1, v / 2), A = R * (0.17 + 0.37 * run) * (0.35 + 0.65 * k), duty = 0.6 - 0.24 * run;
  return { A, duty, run, x: 0, z: 1, rate: TAU * duty * v / (2 * A * md.scale), sink: max(0, md.H - md.P.A - Math.sqrt((R * 0.985) ** 2 - (A * (1 - BACK)) ** 2)) };
}
const turnTo = (a, b, r) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return [d, a + max(-r, min(r, d))]; };
// hips swing toward the way it is going. Going the way it is not looking, they stay under the torso and it steps backward
export function turnHips(w, yaw, vx, vz, rate, dt) { if (vx * vx + vz * vz < 0.36) return; let a = Math.atan2(vx, vz); w.legBack = abs(turnTo(yaw, a, 0)[0]) > (w.legBack ? 1.75 : 2.15); if (w.legBack) a += Math.PI; w.legYaw = turnTo(w.legYaw, a, rate * dt)[1]; }
// one frame of walking for a suit at x, z. The stride follows the ground really covered since the last frame, whatever moved the mech, so planted feet do not slide.
// w keeps the walk between frames { walk, legYaw }. -> { planted: side of the foot that just landed or 0, bob }
export function walkSuit(md, w, x, z, dt, top, sag = 0) {
  let gx = x - (w._gx === undefined ? x : w._gx), gz = z - (w._gz === undefined ? z : w._gz); w._gx = x; w._gz = z; if (gx * gx + gz * gz > 25) for (const L of md.legs) L.gx = undefined; if (gx * gx + gz * gz > 25 || !(dt > 0)) gx = gz = 0;
  const v = dt > 0 ? Math.hypot(gx, gz) / dt : 0, on = v > 0.4; w._ga = (w._ga || 0) + ((on ? 1 : 0) - (w._ga || 0)) * min(1, dt * 12); if (w._ga < 0.01) w._ga = 0;
  if (on) { w._gv = v; w._sa = Math.atan2(gx, gz); }
  const g = stride(md, on ? v : w._gv || 0, top), amt = w._ga, ph = w.walk += on ? g.rate * dt : 0, k = Math.floor(ph / Math.PI); g.A *= amt; g.wx = x; g.wz = z;
  { const a0 = w._sa === undefined ? 0 : w._sa - w.legYaw; g.yaw = w.legYaw - cos(ph) * 0.17 * amt * (0.4 + 0.6 * g.run) * cos(a0); const a = w._sa === undefined ? 0 : w._sa - g.yaw; g.x = sin(a); g.z = cos(a); }   // the pelvis swings the hip along with its leg
  g.planted = 0; if (k !== w._stepK) { if (w._stepK !== undefined && v > 0.6) g.planted = k & 1 ? -1 : 1; w._stepK = k; }
  g.bob = -(g.sink + (0.5 + 0.5 * cos(ph * 2 - g.duty * TAU + 0.9)) * (0.035 + 0.02 * g.run) * md.H) * amt - sag; poseLegs(md, ph, amt, g.bob, g);   // the weight drops onto each foot as it lands
  md.legsG.rotation.y = g.yaw; md.torso.position.y = md.H + 0.45 + g.bob; md.legsG.position.y = g.bob; return g;
}
export function poseLegs(md, ph, amt, bob = 0, g = null) {
  const { L1, L2, A, splay, lead } = md.P, R = L1 + L2;
  for (const L of md.legs) {
    let c = 0, s = 0, ox = 0, z = -L.side * lead * (1 - amt), pt = 0;
    if (g) { let u = ph / TAU + (L.side > 0 ? 0 : 0.5); u -= Math.floor(u); const dn = u < g.duty, w = (u - g.duty) / (1 - g.duty); const f = dn ? 1 - 2 * u / g.duty : 1; s = (f - BACK) * g.A; c = dn ? 0 : sin(w * Math.PI) * amt;
      pt = (dn ? 0.62 * max(0, (-0.25 - f) / 0.75) ** 1.5 - 0.26 * max(0, (f - 0.5) * 2) : 0.62 * max(0, 1 - w * 2.2) - 0.26 * max(0, w * 2 - 1)) * amt * (0.3 + 0.7 * g.run) * g.z;   // rolls off the toes, lands on the heel
      const cy = cos(g.yaw), sy = sin(g.yaw), k = md.scale, hx = L.side * md.P.hip; let tx = s * g.x, tz = z + s * g.z, fx, fz;   // where the foot belongs, seen from its hip; L.gx, L.gz = the spot on the ground it stands on
      if (L.gx !== undefined) { const ax = (L.gx - g.wx) / k, az = (L.gz - g.wz) / k; fx = ax * cy - az * sy - hx; fz = ax * sy + az * cy; const d = Math.hypot(fx - tx, fz - tz), m = R * 0.4; if (d > m && dn) { fx = tx + (fx - tx) * m / d; fz = tz + (fz - tz) * m / d; } } else { fx = tx; fz = tz; }
      if (dn) { if (!L.dn) { fx = tx; fz = tz; } const e = 1 - amt; fx += (tx - fx) * e; fz += (tz - fz) * e; L.gx = g.wx + ((fx + hx) * cy + fz * sy) * k; L.gz = g.wz + (-(fx + hx) * sy + fz * cy) * k; ox = fx; z = fz; }
      else { const e = max(w * w * (3 - 2 * w), 1 - amt); ox = fx + (tx - fx) * e; z = fz + (tz - fz) * e; }
      L.dn = dn; s = max(-1, min(1, z / (R * 0.45))); }
    const hy = md.H + bob - A - c * R * (g ? 0.15 + 0.07 * g.run : 0.17) - max(0, sin(pt)) * md.P.w * 1.05, tl = Math.tan(L.side * splay) + ox / hy, fi = Math.atan(tl), y = hy / cos(fi), D = min(Math.hypot(y, z), R * 0.998);
    const kA = Math.acos(max(-1, min(1, (D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2)))), hA = Math.acos(max(-1, min(1, (L1 * L1 + D * D - L2 * L2) / (2 * L1 * D)))), q = Math.atan2(z, y);
    L.hip.rotation.set(-(q + hA), 0, fi); L.knee.rotation.x = kA; L.foot.rotation.set(q + hA - kA - s * c * 0.3 + pt, L.side * 0.16, -fi);
  }
}

// ---- upper body --------------------------------------------------------------------------------
// arm: hangs from the shoulder, elbow tucked behind, armoured forearm driving the weapon forward at hip height
function arm(b, p, P, o = {}) {
  const r = P.arm, sx = P.tw / 2 + r * 1.1, sy = P.th * 0.78, m = P.mount, el = [m.x + r * 0.1, m.y + r * 0.1, -r * 1.5];
  b.a(drum(r * 0.95, r * 1.6), p.I, sx - r * 0.5, sy, 0, 0, 0, Q);
  b.a(tube([[sx, sy, 0, r * 0.62], [...el, r * 0.55]], 7), p.I); { const d = mix3([sx, sy, 0], el, 0.52); b.a(hull([[-r * 1.05, r * 0.66, r * 0.7], [r * 0.2, r * 0.82, r * 0.86], [r * 0.9, r * 0.66, r * 0.7]]), p.M, ...d, 0.32); }
  b.a(drum(r * 0.72, r * 1.7), p.S, ...el, 0, 0, Q); b.a(hull([[-r * 0.5, r * 0.5, r * 0.2], [r * 0.3, r * 0.6, r * 0.4], [r * 0.9, r * 0.36, r * 0.16]]), p.A, el[0], el[1], el[2] - r * 0.72);
  const z0 = el[2] + r * 0.2, z1 = m.z - 0.12, l = z1 - z0;
  b.a(along([[0, r * 0.66, r * 0.66], [l, r * 0.76, r * 0.74]]), p.I, m.x, m.y, z0, Q);
  b.a(along([[l * 0.06, r * 0.78, r * 0.8, 0, 0.25], [l * 0.32, r * 1.08, r * 1.08, -r * 0.05, 0.25], [l * 0.84, r * 1.06, r * 1.04, -r * 0.05, 0.25], [l * 0.95, r * 0.86, r * 0.86, 0, 0.25]]), p.M, m.x, m.y, z0, Q);
  b.a(pan(l * 0.7, l * 0.56, r * 1.36, r * 0.24), o.pal || p.A, m.x + r * 1.1, m.y + r * 0.05, z0 + l * 0.52, 0, Q, 0);
  piston(b, p, [sx + r * 0.1, sy - r * 1.0, r * 0.7], [m.x, m.y + r * 0.7, z0 + l * 0.3], r * 0.17);
  if (o.blade) b.a(plate([[-0.2, 0], [0.5, 0], [0.35, 0.26], [-0.95 * o.blade, 0.5 * o.blade], [-0.5, 0.16]], 0.08, 0.03), p.S, m.x + r * 0.9, m.y + r * 0.7, z0 + l * 0.35, 0, -Q, 0);
}
// slab pauldron, built from the inside edge out. w/h/d = size, slope = how far the outer edge drops
function pauldron(b, p, x, y, w, h, d, o = {}) {
  const k = o.slope === undefined ? 0.16 : o.slope; if (p.r) insignia(b, p, x, y, w, h, d, k);
  b.a(hull([[-h * 0.95, w * 0.3, d * 0.36, 0, 0.22, 0, 0, w * 0.16], [-h * 0.75, w * 0.42, d * 0.46, 0, 0.22, 0, 0, w * 0.1], [-h * 0.1, w * 0.44, d * 0.47, 0, 0.22, 0, 0, w * 0.04]]), o.under || p.A, x, y, 0, 0, 0, -k);
  b.a(hull([[-h * 0.5, w * 0.44, d * 0.5, 0, 0.22, 0, 0, w * 0.09], [-h * 0.34, w * 0.5, d * 0.54, 0, 0.22, 0, 0, w * 0.06], [h * 0.22, w * 0.5, d * 0.52, 0, 0.22, 0, 0, 0], [h * 0.5, w * 0.36, d * 0.38, 0, 0.25, 0, 0, -w * 0.06]]), p.M, x, y, 0, 0, 0, -k);
  b.a(pan(d * 0.74, d * 0.84, h * 0.5, 0.1, 0.12), o.face || p.M, x + w * 0.52 * cos(k) + 0.02, y - h * 0.08 - w * 0.5 * sin(k), 0, 0, Q, -0.12 - k); b.a(pan(w * 0.6, w * 0.7, h * 0.46, 0.08), o.face || p.M, x + w * 0.02, y - h * 0.08, d * 0.53, -0.06, 0, -k);
}
// rarity marks on a shoulder: painted tally bars (one per rarity step) on the top plate and a status lamp on the front edge
function insignia(b, p, x, y, w, h, d, k) {
  const at = (u, v, z) => [x + u * cos(k) + v * sin(k), y - u * sin(k) + v * cos(k), z], n = p.r, bw = w * 0.44, bd = d * 0.082, top = h * 0.5 + 0.012;
  for (let i = 0; i < n; i++) b.a(box(bw, 0.05, bd, 0.05), p.R, ...at(-w * 0.05, top, d * (0.24 - i * 0.135)), 0, 0, -k);
  b.a(box(w * 0.34, 0.11, 0.1), p.I, ...at(w * 0.02, h * 0.3, d * 0.53)); b.g(box(w * 0.26, 0.055, 0.05, 0.05), p.l, ...at(w * 0.02, h * 0.3, d * 0.53 + 0.05));
}
// epic: one swept command fin (sensor mast) on the powerplant. legendary: the fin plus a reinforced gorget rail guarding the helm
function command(b, p, P) {
  const { tw, th, td } = P, z = -td / 2 - 0.18, s = 0.75 + tw * 0.13;
  b.a(box(0.2, 0.34, 0.42), p.I, 0, th * 1.02, z); b.a(plate([[-0.2, 0], [0.24, 0], [0.12, 0.5], [-0.34, 1.12], [-0.56, 1.16], [-0.34, 0.52]].map(q => [q[0] * s, q[1] * s]), 0.1, 0.035), p.M, 0, th * 1.08, z, 0, -Q);
  b.a(plate([[-0.2, 0.5], [0.07, 0.5], [-0.02, 0.68], [-0.27, 0.68]].map(q => [q[0] * s, q[1] * s]), 0.13, 0.02), p.R, 0, th * 1.08, z, 0, -Q); b.g(box(0.06, 0.06, 0.1), p.l, 0, th * 1.08 + 1.13 * s, z - 0.46 * s);
  if (p.r > 3) b.both(() => { const w = P.hw + 0.34; b.a(plate([[-0.5, 0], [0.42, 0], [0.56, 0.14], [0.3, 0.3], [-0.5, 0.4]].map(q => [q[0] * td * 0.46, q[1]]), 0.12, 0.045), p.T, w, th * 1.06, 0.04, 0, -Q, 0.2); });
}
// waist turntable, ribbed abdomen, wedge chest, raised collar that shields the head
function body(b, p, P, o = {}) {
  const { tw, th, td } = P, w = tw / 2, d = td / 2;
  b.a(lathe([[0, -0.42, 0], [w * 0.5, -0.42, 1], [w * 0.56, -0.34, 0], [w * 0.56, -0.18, 1], [w * 0.46, -0.12, 0], [w * 0.4, 0.1, 0], [0, 0.1, 0]], 14, 25), p.I);
  b.a(hull([[-0.12, w * 0.42, d * 0.5], [th * 0.36, w * 0.56, d * 0.6]]), p.I);
  b.a(hull([[-0.14, w * 0.3, d * 0.2, d * 0.44, 0.3, 0.05], [th * 0.02, w * 0.4, d * 0.24, d * 0.48, 0.3, 0.09], [th * 0.14, w * 0.44, d * 0.22, d * 0.52, 0.3, 0.09]]), p.A); b.both(() => piston(b, p, [w * 0.42, -0.2, d * 0.3], [w * 0.62, th * 0.4, d * 0.34], 0.075));
  b.a(hull([[th * 0.18, w * 0.5, d * 0.58, 0.02, 0.26, 0.06], [th * 0.46, w * 0.84, d * 0.92, 0.1, 0.26, 0.16], [th * 0.58, w * 0.92, d * 0.95, 0.1, 0.26, 0.16], [th * 0.86, w * 0.94, d * 0.8, 0, 0.28, 0.1], [th * 1.0, w * 0.74, d * 0.6, -0.08, 0.3, 0.02]]), p.M);
  b.both(() => {
    b.a(pan(w * 0.74, w * 0.6, th * 0.34, 0.1, 0.12), o.pec || p.M, w * 0.46, th * 0.75, d * 0.92 + 0.16, -0.36, 0.14);
    b.a(pan(w * 0.5, w * 0.3, th * 0.24, 0.08, 0.1), o.low || p.A, w * 0.42, th * 0.36, d * 0.8 + 0.12, 0.42, 0.14);
    if (o.vents !== 0) louver(b, p, w * 0.42, th * 0.13, 3, w * 0.5, th * 0.76, d * 0.93 + 0.22, -0.36, 0.14);
    // collar walls either side of the helm
    b.a(hull([[0, 0.1, d * 0.5, 0, 0.2], [0.22, 0.12, d * 0.52, 0, 0.2], [0.36, 0.06, d * 0.4, -0.04, 0.2]]), p.A, P.hw + 0.26, th * 0.95, 0.05, 0, 0, -0.18);
    b.a(pan(th * 0.44, th * 0.36, th * 0.4, 0.1), p.M, w * 0.95, th * 0.62, 0, 0, Q, 0);
  });
  b.a(hull([[0, P.hw + 0.3, 0.1, 0, 0.2], [0.42, P.hw + 0.24, 0.1, -0.06, 0.2], [0.55, P.hw + 0.12, 0.06, -0.08, 0.2]]), p.M, 0, th * 0.95, -d * 0.5);
}
// powerplant on the back: heat-sink spine, side intakes, exhausts
function pack(b, p, P, o = {}) {
  const { tw, th, td } = P, d = td / 2, W = (o.w || 0.62) * tw / 2, D = o.d || 0.42;
  b.a(hull([[th * 0.22, W * 0.7, D * 0.7, 0, 0.25], [th * 0.42, W, D, 0, 0.25], [th * 0.92, W, D, 0, 0.25], [th * 1.06, W * 0.75, D * 0.7, 0.04, 0.25]]), p.A, 0, 0, -d * 0.72 - D * 0.6);
  louver(b, p, W * 1.1, th * 0.36, 4, 0, th * 0.68, -d * 0.72 - D * 1.62, 0, Math.PI, o.hot && p.g);
  b.both(() => { if (o.noz) nozzle(b, p, W * 0.62, th * 0.3, -d * 0.72 - D * 1.1, o.noz, 0.6); b.a(pan(D * 1.5, D * 1.2, th * 0.4, 0.08), p.M, W + 0.02, th * 0.68, -d * 0.72 - D * 0.6, 0, Q); });
}
// helm: skull, brow visor over a lit slit, jaw guard. Each mech changes the outline on top of this.
function helm(b, p, P, o = {}) {
  const w = P.hw, y = P.th + (o.y || 0.34) + 0.1, z = o.z === undefined ? 0.14 : o.z, t = o.top || 0.36;
  b.a(tube([[0, P.th * 0.8, 0, w * 0.6], [0, y, z, w * 0.62]], 8), p.I);
  b.a(hull([[-0.24, w * 0.62, w * 0.8, 0, 0.3], [-0.04, w * 0.94, w * 1.02, 0, 0.3], [t * 0.62, w * 0.92, w * 1.0, -0.02, 0.32], [t, w * 0.56, w * 0.7, -0.06, 0.35]]), o.pal || p.M, 0, y, z);
  b.a(hull([[-0.05, w * 0.84, 0.05, w * 1.0, 0.2, 0.05], [0.07, w * 0.86, 0.05, w * 1.0, 0.2, 0.05]]), p.D, 0, y, z);
  if (!o.noEye) b.both(() => b.g(box(w * 0.56, o.eh || 0.045, 0.05, 0.1), p.e, w * 0.42, y + 0.02, z + w * 1.07 + 0.02, 0, 0.16, 0.12));
  b.a(hull([[0, w * 0.96, 0.1, w * 0.92, 0.25, 0.1], [0.08, w * 0.98, 0.1, w * 0.92, 0.25, 0.1], [0.2, w * 0.78, 0.06, w * 0.78, 0.3, 0.05]]), o.brow || p.A, 0, y + 0.075, z);
  b.a(hull([[-0.4, w * 0.3, 0.07, w * 0.98, 0.3, 0.08], [-0.24, w * 0.56, 0.1, w * 0.96, 0.3, 0.12], [-0.06, w * 0.62, 0.08, w * 0.94, 0.3, 0.08]]), o.jaw || p.S, 0, y, z);
  b.both(() => b.a(plate([[-w * 0.7, 0.1], [w * 0.5, 0.12], [w * 0.72, -0.08], [w * 0.42, -0.36], [-w * 0.2, -0.3]], 0.09, 0.03), o.cheek || p.M, w * 0.94, y - 0.02, z + w * 0.24, 0, -Q + 0.12));
  return { y, z, w, t };
}
const crossPts = (r, k) => [[-k, r], [k, r], [k, k], [r, k], [r, -k], [k, -k], [k, -r], [-k, -r], [-k, -k], [-r, -k], [-r, k], [-k, k]];
// hips: turntable seat, groin plate, armoured skirt hinged off the belt
function hips(b, p, P, H, o = {}) {
  const w = P.hip, d = P.td * 0.3;
  if (P.flesh) { b.a(blob(w * 0.95 + P.w * 0.2, P.w * 0.62, d * 1.35, 0.05), p.M, 0, H + P.w * 0.1, 0); b.a(meat([[0, H, d * 0.2, w * 0.5], [0, H + 0.4, 0, w * 0.55]]), p.I); b.a(pan(w * 0.9, w * 0.3, P.w * 1.3, 0.12, 0.1), p.B, 0, H - P.w * 0.25, d * 1.3, 0.14); b.both(() => b.a(horn([[w * 0.7, H + P.w * 0.4, d], [w * 1.25, H + P.w * 0.7, d * 1.1], [w * 1.5, H + P.w * 1.2, d * 0.7]], P.w * 0.24), p.B)); return; }
  b.a(hull([[H - P.w * 0.4, w * 0.4, d * 0.7], [H - 0.02, w * 0.72, d * 0.95], [H + 0.3, w * 0.8, d], [H + 0.38, w * 0.6, d * 0.8]]), p.I); b.a(drum(P.w * 0.36, w * 2), p.I, 0, H, 0, 0, 0, Q);
  b.a(hull([[H - P.w * 0.95, w * 0.14, 0.08, d * 1.0, 0.3, 0.04], [H - P.w * 0.2, w * 0.36, 0.13, d * 1.1, 0.3, 0.08], [H + 0.3, w * 0.42, 0.12, d * 1.02, 0.3, 0.08]]), p.M);
  b.a(hull([[H - P.w * 0.7, w * 0.26, 0.09, -d, 0.3], [H + 0.32, w * 0.46, 0.12, -d * 1.05, 0.3]]), p.A);
  b.both(() => {
    b.a(pan(P.w * 0.98, P.w * 0.8, P.w * 1.0, P.w * 0.18, 0.13), o.pal || p.A, w * 1.06, H - P.w * 0.08, d * 1.0 + P.w * 0.34, -0.42, 0.26);
    b.a(pan(P.w * 1.1, P.w * 0.92, P.w * 1.05, P.w * 0.18, 0.13), p.M, w + P.w * 0.92, H - P.w * 0.05, 0, 0, Q, 0.26);
    b.a(pan(P.w * 0.9, P.w * 0.74, P.w * 0.9, P.w * 0.18, 0.12), p.M, w * 1.0, H - P.w * 0.05, -d - P.w * 0.36, 0.36, -0.24);
  });
}

// ---- the frames -----------------------------------------------------------------------------------
const SUITS = {
  // Assault knight: the widest frame, great helm sunk behind the collar, tower-shield shoulders, coal stacks.
  bulwark: { L1: 1.14, L2: 1.32, hip: 0.98, w: 0.84, splay: 0.15, lead: 0.3, lean: 0.05, tw: 2.8, th: 1.7, td: 1.95, hw: 0.42, arm: 0.42, ws: 1.35,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { vents: 0 }); pack(b, p, P, { d: 0.5, noz: 0.24 });
      louver(b, p, 0.78, 0.42, 4, 0, th * 0.4, d * 0.86 + 0.24, 0.3, 0, p.g);
      const h = helm(b, p, P, { y: 0.4, top: 0.46, brow: p.A, jaw: p.M, cheek: p.A, eh: 0.055 });
      b.a(plate([[-0.62, -0.1], [0.42, -0.1], [0.5, 0.06], [0.22, 0.26], [-0.3, 0.36], [-0.74, 0.22]], 0.09, 0.035), p.S, 0, h.y + 0.42, h.z, 0, -Q); b.a(box(0.075, 0.62, 0.09), p.S, 0, h.y - 0.08, h.z + h.w + 0.15); b.both(() => { for (let i = 0; i < 3; i++) b.a(box(0.12, 0.028, 0.04), p.D, 0.14, h.y - 0.13 - i * 0.065, h.z + h.w + 0.145 - i * 0.004, 0, 0.3); });   // great helm: crest, nasal bar, breaths
      b.both(() => {
        arm(b, p, P); const sx = tw / 2 + 0.52, sy = th * 0.96; pauldron(b, p, sx, sy, 1.2, 0.98, 1.62, { slope: 0.2, face: p.A });
        b.a(plate([[-0.42, 0.42], [0.42, 0.42], [0.42, -0.06], [0, -0.52], [-0.42, -0.06]], 0.1, 0.04), p.M, sx + 0.7, sy - 0.24, 0, 0, Q, -0.26); b.a(plate(crossPts(0.26, 0.06), 0.05, 0.015), p.T, sx + 0.77, sy - 0.18, 0, 0, Q, -0.26);
        b.a(lathe([[0.17, 0, 0], [0.17, 0.62, 0], [0.24, 0.68, 1], [0.24, 0.9, 1], [0.17, 0.9, 2], [0.15, 0.5, 2], [0, 0.5, 2]], 8, 25), p.I, 0.55, th * 0.92, -d - 0.32, -0.16); b.g(lathe([[0, 0.56], [0.13, 0.56]], 8), p.g, 0.55, th * 0.92, -d - 0.32, -0.16);
      });
    } },
  // Stealth marksman: low hunched wedge, armoured cowl over one lens, swept radar-shedding shoulders.
  wraith: { L1: 1.38, L2: 1.58, hip: 0.62, w: 0.52, splay: 0.12, lead: 0.34, lean: 0.15, calf: 0.92, alt: 1, tw: 1.75, th: 1.35, td: 1.45, hw: 0.29, arm: 0.27, ws: 1.15,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { pec: p.A }); pack(b, p, P, { w: 0.5, d: 0.3, noz: 0.15 });
      const h = helm(b, p, P, { y: 0.32, z: 0.24, noEye: 1, brow: p.M, jaw: p.I });
      b.g(lathe([[0, 0.03], [0.075, 0.02], [0.08, -0.03]], 8), p.e, 0.09, h.y + 0.01, h.z + 0.34, Q); b.a(ring(0.1, 0.028, 10, 4), p.S, 0.09, h.y + 0.01, h.z + 0.34); b.g(box(0.1, 0.035, 0.04), p.e, -0.12, h.y + 0.02, h.z + 0.32);
      // cowl: three folded plates that overhang the lens
      b.a(plate([[-0.3, 0], [0.3, 0], [0.2, 0.62], [0, 0.78], [-0.2, 0.62]], 0.08, 0.03), p.M, 0, h.y + 0.22, h.z + 0.42, -1.25); b.both(() => b.a(plate([[-0.5, -0.36], [0.4, -0.1], [0.44, 0.16], [0, 0.36], [-0.66, 0.3]], 0.07, 0.03), p.M, 0.32, h.y + 0.1, h.z, 0, -Q + 0.14, 0));
      b.both(() => {
        arm(b, p, P, { blade: 0.7 }); const sx = tw / 2 + 0.34, sy = th * 0.95; pauldron(b, p, sx, sy, 0.8, 0.62, 1.0, { slope: 0.24 });
        for (let i = 0; i < 2; i++) b.a(plate([[-0.42, -0.12], [0.45, -0.06], [0.5, 0.06], [-0.3, 0.24], [-1.25 + i * 0.3, 0.52 - i * 0.12]], 0.08, 0.03), i ? p.A : p.M, sx + 0.08 + i * 0.22, sy + 0.24 - i * 0.22, -0.12, 0, -Q - 0.16, 0);
        b.a(plate([[-0.14, 0], [0.14, 0], [0.1, 0.72], [-0.02, 0.86]], 0.06, 0.02), p.A, 0.3, th * 1.0, -d - 0.32, -0.5, 0.5, -0.2);
      });
      b.a(rod([0.5, th * 0.9, -d * 0.7], [0.52, th + 0.95, -d * 0.9], 0.03, 5), p.S); b.a(box(0.12, 0.22, 0.16), p.I, 0.52, th + 0.98, -d * 0.9);
    },
    cape: { w0: 0.5, w1: 0.72, h: 1.7, folds: 4, torn: 0.34, y: 0.84, z: -0.86 } },
  // Raider: reverse-hock legs, wolf-jawed helm, tusked ram shoulders, oversized boosters.
  jackal: { L1: 1.16, L2: 1.62, hip: 0.78, w: 0.62, dig: 1, splay: 0.17, lead: 0.36, lean: 0.17, tw: 2.05, th: 1.3, td: 1.75, hw: 0.33, arm: 0.33, ws: 1.25,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { low: p.A }); pack(b, p, P, { w: 0.6, d: 0.4 });
      const h = helm(b, p, P, { y: 0.26, z: 0.42, top: 0.3, brow: p.M, jaw: p.I });
      b.a(along([[0, 0.2, 0.13, 0, 0.3], [0.3, 0.15, 0.1, 0.02, 0.3], [0.46, 0.1, 0.06, 0.04, 0.3]]), p.M, 0, h.y - 0.04, h.z + 0.24, Q); b.a(along([[0, 0.16, 0.06], [0.36, 0.1, 0.05]]), p.I, 0, h.y - 0.24, h.z + 0.24, Q);
      b.both(() => { for (let i = 0; i < 2; i++) b.a(horn([[0, 0, 0], [0, -0.07, 0.01], [0, -0.17, 0.05]], 0.035, 4), p.B, 0.1, h.y - 0.13, h.z + 0.4 + i * 0.17);
        b.a(plate([[-0.16, 0], [0.18, 0], [0.08, 0.34], [-0.32, 0.74]], 0.07, 0.025), p.M, h.w * 0.8, h.y + 0.2, h.z - 0.08, 0, -Q - 0.2, 0);   // ears, laid back like blades
        arm(b, p, P, { blade: 0.8 }); const sx = tw / 2 + 0.38, sy = th * 0.98; pauldron(b, p, sx, sy, 0.94, 0.72, 1.22, { slope: 0.24 });
        for (const z of [-0.3, 0.3]) b.a(horn([[0, 0, 0], [0.3, 0.06, 0.04], [0.52, 0.3, 0.1]], 0.14), p.B, sx + 0.46, sy - 0.1, z);
        for (let i = 0; i < 3; i++) b.a(plate([[-0.035, 0.22], [0.035, 0.22], [0.05, -0.22], [-0.02, -0.26]], 0.03, 0.01), p.B, sx - 0.2 + i * 0.17, sy - 0.06 - i * 0.03, 0.75, -0.06, 0, -0.3);   // claw-mark kill stripes
        nozzle(b, p, 0.5, th * 0.72, -d - 0.42, 0.34, 0.85); b.a(box(0.62, 0.5, 0.42), p.M, 0.5, th * 0.92, -d - 0.12, 0.3); });
    } },
  // Field chaplain: sallet helm, reactor canisters and a folded repair crane, plain white cross on the shoulder.
  mender: { L1: 1.14, L2: 1.3, hip: 0.86, w: 0.72, splay: 0.14, lead: 0.28, lean: 0.06, tw: 2.35, th: 1.55, td: 1.7, hw: 0.37, arm: 0.35, ws: 1.2,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { pec: p.A }); pack(b, p, P, { d: 0.42 });
      b.a(plate([[-0.3, 0.3], [0.3, 0.3], [0.34, 0], [0, -0.4], [-0.34, 0]], 0.12, 0.04), p.M, 0, th * 0.52, d + 0.24, 0.02); b.g(plate(crossPts(0.17, 0.045), 0.05, 0.01), p.g, 0, th * 0.54, d + 0.32, 0.02);
      const h = helm(b, p, P, { y: 0.36, pal: p.A, brow: p.A, cheek: p.A, jaw: p.M });
      b.a(hull([[0, 0.34, 0.14, -0.3, 0.3], [0.1, 0.3, 0.16, -0.2, 0.3], [0.3, 0.2, 0.1, -0.04, 0.3]]), p.A, 0, h.y - 0.06, h.z - 0.12); b.a(plate([[-0.36, 0], [0.4, 0], [0.34, 0.1], [-0.4, 0.16]], 0.07, 0.025), p.M, 0, h.y + 0.34, h.z, 0, -Q);
      b.both(() => {
        arm(b, p, P, { pal: p.M }); const sx = tw / 2 + 0.42, sy = th * 0.96; pauldron(b, p, sx, sy, 1.0, 0.82, 1.3, { slope: 0.2, under: p.M, face: p.A }); b.a(plate(crossPts(0.24, 0.075), 0.05, 0.012), p.T, sx + 0.6, sy - 0.18, 0, 0, Q, -0.32);
        const cx = 0.62, cz = -d - 0.5; b.a(lathe([[0, th * 0.24, 0], [0.2, th * 0.26, 1], [0.27, th * 0.34, 0], [0.27, th * 0.54, 1], [0.21, th * 0.56, 0], [0.21, th * 0.94, 0], [0.27, th * 0.96, 1], [0.27, th * 1.16, 0], [0.14, th * 1.26, 0], [0, th * 1.26, 0]], 10, 25), p.S, cx, 0, cz); b.g(lathe([[0.225, th * 0.58], [0.225, th * 0.92]], 10), p.g, cx, 0, cz); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4; b.a(box(0.07, th * 0.42, 0.07), p.I, cx + cos(a) * 0.24, th * 0.75, cz + sin(a) * 0.24); }
      });
      b.a(drum(0.17, 0.3), p.S, 0.9, th * 1.12, -d - 0.1, 0, 0, Q); b.a(box(0.16, 0.95, 0.2), p.M, 0.9, th * 1.12 + 0.42, -d + 0.02, 0.25); b.a(drum(0.13, 0.26), p.S, 0.9, th * 1.12 + 0.86, -d + 0.14, 0, 0, Q); b.a(box(0.12, 0.7, 0.14), p.A, 0.9, th * 1.12 + 0.62, -d + 0.34, -0.5); b.a(horn([[0, 0, 0], [0.03, -0.15, 0.1], [0, -0.32, 0.05]], 0.07, 5), p.S, 0.9, th * 1.12 + 0.34, -d + 0.5);
    } },
  // Jump harrier: a short-winged body slung under four big jump nozzles, spring-hock legs, beaked helm.
  hornet: { L1: 1.2, L2: 1.6, hip: 0.68, w: 0.56, dig: 1, splay: 0.14, lead: 0.34, lean: 0.12, tw: 1.8, th: 1.25, td: 1.5, hw: 0.3, arm: 0.28, ws: 1.1,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { pec: p.A }); pack(b, p, P, { w: 0.44, d: 0.3 });
      const h = helm(b, p, P, { y: 0.3, z: 0.3, top: 0.3, brow: p.A, jaw: p.I }); b.a(along([[0, 0.2, 0.12, 0, 0.3], [0.34, 0.12, 0.09, -0.04, 0.3], [0.62, 0.03, 0.03, -0.12, 0.3]]), p.M, 0, h.y + 0.04, h.z + 0.2, Q);   // beak
      for (let i = 0; i < 3; i++) b.a(box(tw * (0.66 - i * 0.12), 0.09, 0.08), i & 1 ? p.M : p.D, 0, th * (0.52 - i * 0.13), d * 0.95 + 0.22 - i * 0.05, 0.2);   // abdomen stripes
      b.both(() => {
        arm(b, p, P); const sx = tw / 2 + 0.34, sy = th * 0.96; pauldron(b, p, sx, sy, 0.78, 0.6, 1.0, { slope: 0.3 });
        for (const [x, y, r] of [[0.52, th * 0.86, 0.36], [1.12, th * 0.62, 0.3]]) { b.a(lathe([[0, 0.72], [r * 0.6, 0.66], [r, 0.42, 1], [r * 1.05, -0.1], [r * 0.82, -0.36, 1]], 10, 28), x > 1 ? p.A : p.M, x, y, -d - 0.42, 0.42); nozzle(b, p, x, y - 0.42, -d - 0.62, r * 0.95, 0.42); b.a(ring(r * 1.04, 0.05, 12, 4), p.T, x, y + 0.12, -d - 0.36, 0.42 + Q); }
        b.a(rod([0.5, th * 0.8, -d - 0.3], [1.15, th * 0.62, -d - 0.4], 0.12), p.I);
        for (let i = 0; i < 2; i++) b.a(plate([[-0.5, 0], [0.42, 0.04], [0.2, 0.3], [-1.35 + i * 0.35, 0.92 - i * 0.24], [-1.1 + i * 0.3, 0.4]], 0.06, 0.025), i ? p.A : p.M, 0.86 + i * 0.42, th * 1.0 - i * 0.24, -d - 0.3, 0, -Q - 0.42, -0.3 - i * 0.2);   // folded wings
      });
    } },
  // Scout: a small pod on very long legs. A dish on one shoulder, a mast on the other, four eyes and no neck.
  kestrel: { L1: 1.42, L2: 1.95, hip: 0.56, w: 0.46, dig: 1, splay: 0.13, lead: 0.4, lean: 0.08, tw: 1.5, th: 1.12, td: 1.5, hw: 0.32, arm: 0.23, ws: 1.05,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { vents: 0, pec: p.A }); pack(b, p, P, { w: 0.6, d: 0.3, noz: 0.13 });
      b.a(along([[0, 0.5, 0.36, 0, 0.35], [0.5, 0.52, 0.4, 0, 0.35], [0.95, 0.4, 0.3, -0.04, 0.35], [1.15, 0.22, 0.16, -0.08, 0.35]]), p.M, 0, th * 1.08, -0.12, Q);   // sensor pod
      b.g(ball(0.17, 9), p.e, 0, th * 1.1, 1.0); b.a(ring(0.2, 0.045, 14, 5), p.S, 0, th * 1.1, 1.0); b.both(() => { b.g(ball(0.075, 6), p.e, 0.3, th * 1.2, 0.84); b.a(ring(0.09, 0.025, 9, 4), p.S, 0.3, th * 1.2, 0.86, 0, 0.35); b.a(plate([[-0.5, 0], [0.5, 0.02], [0.3, 0.16], [-0.62, 0.24]], 0.06, 0.02), p.A, 0.42, th * 1.2, 0.2, 0, -Q, 0.3); });
      b.both(() => { arm(b, p, P); pauldron(b, p, tw / 2 + 0.26, th * 0.9, 0.62, 0.46, 0.86, { slope: 0.3, face: p.A }); });
      const X0 = -0.72, Y0 = th * 1.5; b.a(rod([X0, th * 0.9, -d * 0.5], [X0, Y0 + 0.1, -d * 0.6], 0.09), p.I); b.a(drum(0.15, 0.3), p.S, X0, Y0 + 0.1, -d * 0.6, 0, 0, Q);
      b.a(lathe([[0.02, 0.02], [0.3, 0.07], [0.56, 0.24], [0.72, 0.46], [0.76, 0.46, 1], [0.6, 0.18], [0.32, 0], [0.02, -0.06]], 16, 30), p.A, X0, Y0 + 0.34, -d * 0.5, 0.95); b.a(rod([X0, Y0 + 0.4, -d * 0.42], [X0, Y0 + 0.72, -d * 0.42 + 0.46], 0.03, 5), p.S); b.g(ball(0.075, 6), p.e, X0, Y0 + 0.74, -d * 0.42 + 0.48);   // dish
      b.a(rod([0.66, th * 0.9, -d * 0.7], [0.72, th + 1.7, -d * 1.0], 0.04, 5), p.S); for (let i = 0; i < 3; i++) b.a(box(0.5 - i * 0.12, 0.04, 0.05), p.S, 0.71, th + 0.9 + i * 0.28, -d * 0.9); b.g(ball(0.05, 5), p.e, 0.72, th + 1.72, -d * 1.0);   // mast
    } },
  // Firestarter: a furnace on legs. Barrel chest with a glowing grate, welder's mask, two fuel bottles on the back and a scorched apron.
  brand: { L1: 1.06, L2: 1.24, hip: 0.8, w: 0.7, splay: 0.17, lead: 0.3, lean: 0.1, calf: 1.1, tw: 2.1, th: 1.4, td: 1.75, hw: 0.36, arm: 0.36, ws: 1.2,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { vents: 0, low: p.M }); pack(b, p, P, { w: 0.4, d: 0.26 });
      b.g(box(0.86, 0.5, 0.06), p.g, 0, th * 0.62, d * 0.95 + 0.14, -0.12); for (let i = 0; i < 5; i++) b.a(box(0.09, 0.62, 0.12), p.I, -0.36 + i * 0.18, th * 0.62, d * 0.95 + 0.2, -0.12); b.a(ring(0.56, 0.08, 18, 5), p.S, 0, th * 0.62, d * 0.95 + 0.16, -0.12);   // furnace grate
      const h = helm(b, p, P, { y: 0.32, z: 0.2, top: 0.34, noEye: 1, brow: p.A, jaw: p.M, cheek: p.M }); b.a(plate([[-0.3, 0.24], [0.3, 0.24], [0.34, -0.1], [0.2, -0.46], [-0.2, -0.46], [-0.34, -0.1]], 0.08, 0.03), p.S, 0, h.y, h.z + h.w + 0.1, 0.06); b.g(box(0.42, 0.1, 0.05), p.e, 0, h.y + 0.04, h.z + h.w + 0.16, 0.06);   // welding mask
      b.both(() => {
        arm(b, p, P, { pal: p.S }); const sx = tw / 2 + 0.4, sy = th * 0.95; pauldron(b, p, sx, sy, 0.96, 0.8, 1.24, { slope: 0.2, face: p.S });
        const cx = 0.56, cz = -d - 0.62; b.a(lathe([[0, th * 0.1], [0.3, th * 0.14, 1], [0.42, th * 0.3], [0.42, th * 0.98, 1], [0.3, th * 1.18], [0.12, th * 1.24, 1], [0.12, th * 1.36], [0, th * 1.36]], 12, 28), p.T, cx, 0, cz); for (const y of [0.36, 0.9]) b.a(ring(0.43, 0.05, 14, 4), p.I, cx, th * y, cz, Q); b.g(box(0.05, 0.34, 0.05), p.g, cx + 0.26, th * 0.64, cz - 0.34);
        b.a(tube([[cx, th * 1.32, cz, 0.08], [cx + 0.5, th * 1.42, cz + 0.4, 0.08], [sx, sy + 0.3, 0.1, 0.08], [P.mount.x, P.mount.y + 0.5, 0.2, 0.07]], 7), p.I);   // hoses to the hands
        b.a(lathe([[0.13, 0], [0.14, 0.5], [0.2, 0.56, 1], [0.2, 0.72, 1], [0.13, 0.72, 2], [0, 0.4, 2]], 8, 25), p.I, 0.98, th * 0.98, -d * 0.6, -0.3); b.g(lathe([[0, 0.46], [0.11, 0.46]], 8), p.g, 0.98, th * 0.98, -d * 0.6, -0.3);
      });
    } },
  // Field engineer: hard-hat brow, a dozer blade across the waist, a jib crane over one shoulder and crates of parts on the back.
  anvil: { L1: 1.1, L2: 1.28, hip: 0.9, w: 0.76, splay: 0.15, lead: 0.28, lean: 0.06, tw: 2.45, th: 1.5, td: 1.8, hw: 0.36, arm: 0.38, ws: 1.25,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { low: p.A }); pack(b, p, P, { w: 0.5, d: 0.4 });
      const h = helm(b, p, P, { y: 0.34, top: 0.32, pal: p.A, brow: p.A, jaw: p.I }); b.a(hull([[0, h.w * 1.3, 0.1, h.w * 0.5, 0.3, 0.06], [0.08, h.w * 1.24, 0.1, h.w * 0.46, 0.3, 0.06]]), p.A, 0, h.y + 0.16, h.z + 0.2); b.g(box(0.18, 0.12, 0.1), p.g, 0, h.y + 0.36, h.z + h.w * 0.9);   // hard hat with a lamp
      b.a(hull([[-0.78, 1.36, 0.1, 0.34, 0.2, 0.1], [-0.5, 1.42, 0.12, 0.16, 0.2, 0.1], [-0.08, 1.38, 0.12, 0.2, 0.2, 0.1]]), p.S, 0, 0.14, d + 0.42); for (let i = 0; i < 6; i++) b.a(plate([[-0.12, 0.13], [0.06, 0.13], [0.16, -0.13], [-0.02, -0.13]], 0.04, 0.01), i & 1 ? p.D : p.A, -1.0 + i * 0.4, 0.0, d + 0.74, 0.05); b.both(() => piston(b, p, [0.7, th * 0.4, d * 0.7], [0.9, -0.1, d + 0.4], 0.11));   // dozer blade
      b.both(() => { arm(b, p, P, { pal: p.A }); pauldron(b, p, tw / 2 + 0.44, th * 0.95, 1.02, 0.78, 1.32, { slope: 0.18, face: p.A }); });
      b.a(box(0.86, 0.66, 0.6), p.A, -0.52, th * 0.62, -d - 1.0); b.a(box(0.9, 0.1, 0.64), p.I, -0.52, th * 0.62 + 0.36, -d - 1.0); b.a(box(0.66, 0.5, 0.54), p.T, -0.46, th * 0.62 + 0.7, -d - 0.98); b.a(box(0.5, 0.94, 0.5), p.M, 0.56, th * 0.6, -d - 0.9);   // crates
      const bx = 0.86, by = th * 1.0, bz = -d - 0.35; b.a(drum(0.3, 0.36), p.I, bx, by, bz); b.a(box(0.26, 1.35, 0.3), p.A, bx, by + 0.72, bz + 0.1, 0.16); b.a(drum(0.19, 0.4), p.S, bx, by + 1.4, bz + 0.2, 0, 0, Q); b.a(along([[0, 0.12, 0.15], [1.7, 0.07, 0.09]]), p.A, bx, by + 1.4, bz + 0.1, Q - 0.35); piston(b, p, [bx, by + 0.5, bz + 0.3], [bx, by + 1.7, bz + 0.95], 0.09); b.a(rod([bx, by + 1.96, bz + 1.72], [bx, by + 1.36, bz + 1.72], 0.022, 4), p.I); b.a(horn([[0, 0, 0], [0.02, -0.18, 0.1], [0, -0.36, 0.02], [0, -0.3, -0.12]], 0.075, 5), p.S, bx, by + 1.38, bz + 1.72);   // jib crane
    } },
  // Hunter-killer: a prowling gun platform. Long armoured prow with a slit canopy instead of a helm, reverse-hock legs, flared stub wings.
  talon: { L1: 1.14, L2: 1.6, hip: 0.84, w: 0.68, dig: 1, splay: 0.15, lead: 0.32, lean: 0.1, tw: 2.15, th: 1.3, td: 1.9, hw: 0.34, arm: 0.34, ws: 1.2,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2, y = th * 0.98; body(b, p, P, { pec: p.A }); pack(b, p, P, { w: 0.7, d: 0.46, noz: 0.2 });
      b.a(along([[0, 0.5, 0.34, 0, 0.3], [0.7, 0.46, 0.34, 0, 0.3], [1.35, 0.32, 0.22, 0.08, 0.3], [1.75, 0.12, 0.08, 0.14, 0.3]]), p.M, 0, y + 0.1, -0.1, Q);   // prow
      b.a(along([[0, 0.3, 0.12, 0, 0.3], [0.9, 0.2, 0.1, 0.04, 0.3], [1.2, 0.08, 0.05, 0.06, 0.3]]), p.A, 0, y - 0.24, 0.35, Q);
      b.both(() => { b.g(plate([[-0.42, -0.05], [0.36, -0.02], [0.3, 0.07], [-0.36, 0.11]], 0.05, 0.015), p.e, 0.41, y + 0.2, 0.78, 0, -Q + 0.2, 0); b.a(pan(0.2, 0.12, 0.8, 0.06), p.M, 0.2, y + 0.42, 0.72, -Q + 0.16, 0, 0.12); });
      b.a(plate([[-0.55, 0], [0.4, 0], [-0.2, 0.55], [-0.7, 0.62]], 0.09, 0.03), p.M, 0, y + 0.42, -0.1, 0, -Q);   // dorsal fin
      b.both(() => {
        arm(b, p, P, { blade: 0.6 }); const sx = tw / 2 + 0.4, sy = th * 0.98; pauldron(b, p, sx, sy, 0.92, 0.7, 1.4, { slope: 0.1, face: p.A });
        b.a(plate([[-0.5, 0], [0.55, 0], [0.3, 0.75], [-0.7, 1.15], [-0.85, 1.0]], 0.09, 0.035), p.M, sx + 0.1, sy + 0.28, -0.3, 0.1, -Q, -0.55); b.a(plate([[-0.3, 0.3], [0.32, 0.3], [0.24, 0.46], [-0.4, 0.5]], 0.12, 0.02), p.T, sx + 0.1, sy + 0.28, -0.3, 0.1, -Q, -0.55);   // stub wings
        louver(b, p, 0.4, 0.24, 3, sx + 0.02, sy - 0.05, 0.82, -0.06, 0, p.g); b.a(rod([0.72, th * 0.9, -d * 0.7], [0.78, th + 1.0, -d * 1.1], 0.028, 5), p.S);
      });
    } },
  // Walking gun battery: no neck at all, a bunker cupola behind a sloped glacis, recoil spades and shell drums on the back.
  bastion: { L1: 1.04, L2: 1.2, hip: 1.06, w: 0.94, splay: 0.2, lead: 0.24, lean: 0.02, tw: 3.0, th: 1.55, td: 2.2, hw: 0.46, arm: 0.46, ws: 1.4,
    torso(b, p, P) {
      const { tw, th, td } = P, d = td / 2; body(b, p, P, { vents: 0, low: p.M }); pack(b, p, P, { d: 0.56, w: 0.72, hot: 1 });
      b.a(pan(1.9, 1.4, 1.15, 0.24, 0.2), p.M, 0, th * 0.66, d + 0.36, -0.5); b.a(pan(1.3, 0.9, 0.62, 0.18, 0.14), p.A, 0, th * 0.62, d + 0.5, -0.5);   // glacis
      b.a(hull([[0, 0.72, 0.62, 0, 0.3], [0.3, 0.68, 0.6, 0, 0.3], [0.52, 0.46, 0.4, -0.06, 0.3]]), p.M, 0, th * 0.98, 0.05); b.a(box(1.06, 0.13, 0.1), p.D, 0, th * 1.14, 0.66); b.g(box(0.86, 0.05, 0.06), p.e, 0, th * 1.14, 0.7); b.a(box(1.24, 0.08, 0.34), p.S, 0, th * 1.24, 0.62, 0.12);   // cupola + slit
      b.a(drum(0.2, 0.12), p.I, 0.16, th * 0.98 + 0.56, -0.1, Q * 0); b.a(rod([-0.3, th + 0.4, -0.3], [-0.34, th + 1.35, -0.5], 0.03, 5), p.S);
      b.both(() => {
        arm(b, p, P); const sx = tw / 2 + 0.58, sy = th * 1.02; pauldron(b, p, sx, sy, 1.36, 1.02, 1.9, { slope: 0.08, face: p.A, under: p.M });
        for (const z of [-0.5, 0, 0.5]) b.a(box(0.14, 0.7, 0.2), p.S, sx + 0.8, sy - 0.12, z, 0, 0, -0.1);   // buttresses
        b.a(drum(0.4, 0.62), p.I, 0.78, th * 0.88, -d - 0.86, 0, 0, Q); b.a(ring(0.34, 0.05, 12, 5), p.T, 1.1, th * 0.88, -d - 0.86, 0, Q);   // shell drums
        piston(b, p, [0.9, th * 0.3, -d - 0.2], [1.15, -0.5, -d - 0.95], 0.13); b.a(pan(0.62, 0.8, 0.7, 0.14, 0.14), p.S, 1.18, -0.72, -d - 1.05, -0.35);   // recoil spades
        b.a(lathe([[0.2, 0, 0], [0.2, 0.5, 0], [0.27, 0.56, 1], [0.27, 0.78, 1], [0.2, 0.78, 2], [0.17, 0.4, 2], [0, 0.4, 2]], 8, 25), p.I, 0.36, th * 0.98, -d - 0.3, -0.12); b.g(lathe([[0, 0.46], [0.15, 0.46]], 8), p.g, 0.36, th * 0.98, -d - 0.3, -0.12);
      });
    } },
};
for (const k in SUITS) { const P = SUITS[k]; P.A = P.w * 0.6; P.H = P.A + (P.L1 + P.L2) * 0.925 * cos(P.splay); P.mount = { x: P.tw / 2 + P.arm * 1.45, y: P.th * 0.12, z: P.arm * 1.9 + 0.15 }; }
const cloth = (w0, w1, h, folds, torn) => shell((u, v) => { const s = u * 2 - 1, j = abs(sin(u * 23.1) * 0.6 + sin(u * 51.7) * 0.4); return [s * (w0 + (w1 - w0) * v), -v * h * (1 - torn * j), -0.25 * v * v + sin(u * Math.PI * folds) * 0.09 * (0.3 + v)]; }, 14, 5, 0.03, 0, { sides: 'b', c: [0, -h / 2, 4], deg: 50 });

const ASC = new Set(['tempest', 'veil', 'nova', 'wisp', 'cinder', 'oracle']);
export function buildSuit(id, ch, isAlly, wl) {
  if (ch.faction === 'mutant') return buildCreature(id, ch, isAlly, wl, weaponModel, materials);
  if (ch.noPlating) return buildAscended(id, ch, isAlly, wl, weaponModel, materials);
  if (!SUITS[id]) id = 'bulwark'; const base = id, rar = rarOf(ch.rarity), P = SUITS[id], p = palFor(id, rar); id = vid(id, rar); const M = materials(ch), { tw, th, td, H } = P;
  const root = new THREE.Group(), legsG = new THREE.Group(), torso = new THREE.Group(); torso.position.y = H + 0.5; torso.rotation.order = 'YXZ'; root.add(legsG, torso);
  let ringM = null; if (isAlly) { ringM = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 20).rotateX(-Q), new THREE.MeshBasicMaterial({ color: ch.accent, transparent: true, opacity: 0.7, depthWrite: false })); ringM.position.y = 0.08; root.add(ringM); }
  const scale = ch.scale * (isAlly === true ? 0.82 : 1); root.scale.setScalar(scale); const m = { root, legsG, torso, ring: ringM, scale, H, P, tw, th, td, lean: P.lean };
  m.legs = legs(id, P, M, legsG, H); poseLegs(m, 0, 0);
  part(id + 'hips', legsG, M, (b) => hips(b, p, P, H));
  const at3 = ch.weapons.length > 2, t = { x: -(tw / 2 + 0.16), y: th + 0.6, z: -0.5 };   // third gun: cradled on the shoulder, beside the helm
  part(id + 'torso', torso, M, (b) => {
    P.torso(b, p, P); if (P.flesh) { if (at3) b.a(meat([[t.x * 0.5, th * 0.9, -td * 0.3, 0.26], [t.x, th + 0.25, -0.6, 0.2], [t.x, t.y - 0.1, t.z, 0.2]], 8), p.M); return; }
    if (p.r > 2) command(b, p, P); const n = (ch.crew || []).length; for (let i = 0; i < n; i++) b.g(box(0.07, 0.07, 0.05), 0xffd890, (i - (n - 1) / 2) * 0.14, th * 0.9, td / 2 * 0.76 + 0.14, -0.4);   // crew lamps
    b.a(tube([[t.x * 0.7, th * 0.75, -td / 2 - 0.1, 0.17], [t.x, th + 0.2, -0.55, 0.15], [t.x, t.y - 0.2, t.z, 0.13]], 7), p.I); b.a(drum(0.19, 0.5), p.S, t.x, t.y - 0.16, t.z, 0, 0, Q); b.a(box(0.46, 0.13, 0.7), p.A, t.x, t.y - 0.28, t.z);
  });
  if (P.cape) { const c = P.cape, g = m.cape = new THREE.Group(); g.position.set(0, th * c.y, td * c.z - 0.06); torso.add(g); part(id + 'cape', g, M, (b) => b.a(cloth(c.w0, c.w1, c.h, c.folds, c.torn), p.N)); }
  // hardpoints: arms, top of the shoulders, then outboard of the shoulders. Slots past the third bolt on their own cradle, only when used
  const sx = tw / 2 + P.arm * 2.6 + 0.42, sy = th * 0.86, at = [{ ...P.mount, x: -P.mount.x, s: P.ws }, { ...P.mount, s: P.ws }, { ...t, s: 1.05 }, { ...t, x: -t.x, s: 1.05 }, { x: -sx, y: sy, z: 0.1, s: 0.95 }, { x: sx, y: sy, z: 0.1, s: 0.95 }];
  (wl || ch.weapons).forEach((w, i) => { if (!w || i < 3) return; const a = at[i], s = a.x < 0 ? -1 : 1; part(id + 'cradle' + i, torso, M, (b) => {
    if (i === 3) { b.a(tube([[a.x * 0.7, th * 0.75, -td / 2 - 0.1, 0.17], [a.x, th + 0.2, -0.55, 0.15], [a.x, a.y - 0.2, a.z, 0.13]], 7), p.I); b.a(drum(0.19, 0.5), p.S, a.x, a.y - 0.16, a.z, 0, 0, Q); b.a(box(0.46, 0.13, 0.7), p.A, a.x, a.y - 0.28, a.z); return; }
    b.a(tube([[s * tw * 0.42, th * 0.7, -0.35, 0.2], [a.x - s * 0.55, a.y - 0.1, -0.35, 0.17], [a.x - s * 0.1, a.y - 0.3, -0.1, 0.15]], 7), p.I); b.a(drum(0.2, 0.46), p.S, a.x, a.y - 0.24, a.z - 0.1, 0, 0, Q); b.a(box(0.52, 0.14, 0.8), p.A, a.x, a.y - 0.36, a.z);   // outrigger
    b.a(box(0.1, 0.62, 0.62), p.M, a.x + s * 0.46, a.y - 0.02, a.z - 0.1, 0, 0, s * -0.08);   // blast shield
  }); });
  m.wmodels = (wl || ch.weapons).map((w, i) => { if (!w) return null; const a = at[i], wm = weaponModel(w, base, M); wm.group.position.set(a.x, a.y, a.z); wm.group.scale.setScalar(a.s); torso.add(wm.group); return wm; });
  m.mounts = at.map(a => ({ x: a.x, y: a.y, z: a.z + (a.s - 1) * 1.5 }));   // firing point follows the scaled barrel
  m.vents = [-1, 1].map(s => ({ x: s * 0.55, y: th, z: -td / 2 - 0.7 }));
  m.mats = M; m.matList = [M.body, M.accent, M.lit, M.glow]; return m;
}
// a fallen suit: the real torso toppled and charred, one leg standing
export function buildSuitWreck(id, scale, rarity) {
  if (PAL[id] && PAL[id].flesh) return buildCreatureWreck(id, scale);
  if (ASC.has(id)) return buildAscendedWreck(id, scale);
  const g = new THREE.Group(), mat = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0x3a3532, vertexColors: true, map: getTex((SUITS[id] || SUITS.bulwark).flesh ? 'hide' : 'steel') })), P = SUITS[id] || SUITS.bulwark;
  const put = (k, x, y, z, rx, ry, rz) => { const r = GEO.get(vid(id, rarOf(rarity)) + k) || GEO.get(id + k); if (r && r.armor) { const m = new THREE.Mesh(r.armor, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); } };
  put('torso', 0, 0.55, 0.3, 1.05, 0.2, 0.35); put('knee1', 1.1, P.L2 + 0.2, -0.7, 0.1, 0.4, -0.12); put('hip-1', -1.2, 0.5, -0.5, 1.3, 0.8, 0); put('foot-1', -1.7, 0.3, 0.8, 0.3, 1.2, 0.5);
  g.scale.setScalar(scale); g.visible = false; return g;
}

// ---- mech port: a dormant mech standing in its cradle, dark under a coat of dust; the lamps come on and it straightens up when claimed
const uniformDust = (mat, u) => {
  const inner = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    inner(sh, r); sh.uniforms.uDust = u;
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDust;').replace('#include <opaque_fragment>', `
      { vec3 dn = normalize((vec4(normalize(normal), 0.0) * viewMatrix).xyz); float sc = sampledDiffuseColor.g;   // dust lies on whatever faces up
        float du = uDust * clamp(smoothstep(0.1, 0.85, dn.y) * 0.75 + (1.0 - sc) * 0.5 + 0.12, 0.0, 0.85); float li = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, vec3(0.333)) / max(dot(diffuseColor.rgb, vec3(0.333)), 0.04);
        outgoingLight = mix(outgoingLight * (1.0 - 0.6 * uDust), vec3(0.20, 0.165, 0.125) * li * 0.5, du); }
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'armorfx2dust'; return mat;
};
// -> { root, model, active, setActive(on), update(dt), dispose() }. Origin on the floor; turn root.rotation.y to face it. Parts are the baked ones the real mech uses.
export function buildPortMech(cid, ch) {
  if (ch.faction === 'mutant' || ch.noPlating) return buildCreaturePort(buildSuit(cid, ch, false));
  const m = buildSuit(cid, ch, false), { root, H } = m, u = { value: 1 }, G0 = m.mats.glow.color.clone(), L0 = m.mats.lit.color.clone(); uniformDust(m.mats.body, u);
  if (m.P.core) { let g = GEO.get('portcore'); if (!g) GEO.set('portcore', g = new THREE.SphereGeometry(0.21, 10, 8)); const c = new THREE.Mesh(g, m.mats.glow); c.position.set(0, m.th * 0.52, m.td / 2 + 0.2); m.torso.add(c); }
  let k = 0, t = 0, dirty = true;   // k: 0 dormant .. 1 awake
  const port = { root, model: m, active: false, setActive(on) { port.active = !!on; }, update(dt) {
    t += dt; const to = port.active ? 1 : 0; if (k !== to) { k = to ? min(1, k + dt / 1.6) : max(0, k - dt / 1.2); dirty = true; } if (!dirty && !k) return; dirty = false;
    const rise = k * k * (3 - 2 * k), lamp = k >= 1 ? 1 : k < 0.12 ? 0 : min(1, k * 1.3) * (sin(t * 47) + sin(t * 31) > -0.5 + (1 - k) ? 1 : 0.15), br = sin(t * 1.5) * 0.02 * rise, bob = -H * 0.075 * (1 - rise) + br;
    m.legsG.position.y = bob; poseLegs(m, 0, 0, bob); m.torso.position.y = H + 0.45 + bob; m.torso.rotation.x = m.lean + 0.2 * (1 - rise); m.torso.rotation.y = 0.1 * (1 - rise);
    u.value = 1 - rise * 0.9; m.mats.lit.color.copy(L0).multiplyScalar(0.03 + 0.97 * lamp); m.mats.glow.color.copy(G0).multiplyScalar(0.03 + 0.97 * lamp); m.mats.accent.emissiveIntensity = 0.35 * lamp;
  }, dispose() { root.removeFromParent(); for (const x of m.matList) x.dispose(); } };
  port.update(0); return port;
}

// ---- weapons: arsenal pieces, not jewellery (barrel points +z, x = width) -------------------------------
const zb = (b, pal, w, h, z0, z1, x = 0, y = 0, tp = 0.82) => { const l = z1 - z0, k = min(0.12, l * 0.2); b.a(along([[0, w / 2 * tp, h / 2 * tp, 0, 0.25], [k, w / 2, h / 2, 0, 0.25], [l - k, w / 2, h / 2, 0, 0.25], [l, w / 2 * tp, h / 2 * tp, 0, 0.25]]), pal, x, y, z0, Q); };
const tz = (r, z0, z1, x = 0, y = 0, seg = 8, r2) => tube([[x, y, z0, r], [x, y, z1, r2 === undefined ? r : r2]], seg);
const muz = (b, p, r, z, x = 0, y = 0, hot) => { b.a(lathe([[r, -0.14, 1], [r * 1.35, -0.1, 0], [r * 1.35, 0.1, 1], [r * 0.8, 0.12, 2], [r * 0.7, -0.05, 2], [0, -0.05, 2]], 10, 25), p.S, x, y, z, Q); if (hot) b.g(lathe([[0, 0], [r * 0.6, 0]], 8), hot, x, y, z, Q); };
const W = {
  autocannon(b, p) { zb(b, p.M, 0.62, 0.6, -0.35, 0.55); zb(b, p.A, 0.4, 0.14, -0.2, 0.4, 0, 0.34); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.a(tz(0.07, 0.4, 1.95, cos(a) * 0.16, sin(a) * 0.16, 6), p.I); } for (const z of [0.72, 1.3, 1.86]) b.a(drum(0.28, 0.13), p.S, 0, 0, z, Q); b.a(drum(0.3, 0.42), p.I, 0.42, -0.14, 0.08, 0, 0, Q); },
  missiles(b, p) { zb(b, p.M, 1.1, 0.86, -0.4, 0.66, 0, 0, 0.88); zb(b, p.D, 0.98, 0.74, 0.5, 0.7, 0, 0, 0.98); for (let i = 0; i < 6; i++) { const x = (i % 3 - 1) * 0.31, y = i > 2 ? 0.18 : -0.18; b.a(lathe([[0.1, -0.12, 0], [0.15, 0.03, 1], [0.12, 0.04, 2], [0.11, -0.1, 2]], 8), p.S, x, y, 0.7, Q); b.g(lathe([[0.085, -0.04], [0.05, 0.03], [0, 0.08]], 6), 0xd8602a, x, y, 0.64, Q); } b.both(() => b.a(pan(0.9, 0.8, 0.66, 0.12), p.A, 0.57, 0, 0.12, 0, Q)); zb(b, p.A, 0.8, 0.12, -0.3, 0.5, 0, 0.45); },
  railgun(b, p) { zb(b, p.M, 0.46, 0.54, -0.5, 0.55); zb(b, p.A, 0.3, 0.2, -0.3, 0.35, 0, -0.34); b.both(() => { zb(b, p.S, 0.11, 0.3, 0.4, 2.85, 0.15); for (let i = 0; i < 4; i++) zb(b, p.M, 0.12, 0.38, 0.62 + i * 0.5, 0.9 + i * 0.5, 0.22); }); b.g(tz(0.03, 0.5, 2.7, 0, 0, 4), 0x9fe8ff); b.a(tz(0.09, -0.25, 0.55, 0, 0.36, 8), p.I); b.g(tz(0.045, 0.55, 0.57, 0, 0.36, 6), 0x9fe8ff); },
  pulse(b, p) { zb(b, p.M, 0.5, 0.5, -0.35, 0.5); zb(b, p.A, 0.3, 0.13, -0.2, 0.75, 0, 0.29); zb(b, p.I, 0.32, 0.32, 0.4, 1.1); for (let i = 0; i < 3; i++) zb(b, p.S, 0.42, 0.42, 0.58 + i * 0.18, 0.68 + i * 0.18); b.a(tz(0.12, 1.0, 1.4), p.I); muz(b, p, 0.14, 1.42, 0, 0, p.g); b.both(() => b.g(box(0.03, 0.07, 0.42), p.g, 0.255, 0.05, 0.08)); },
  scatter(b, p) { zb(b, p.M, 0.72, 0.5, -0.35, 0.55); b.both(() => { b.a(tz(0.15, 0.4, 1.3, 0.19, 0.03, 9), p.I); muz(b, p, 0.17, 1.36, 0.19, 0.03); }); zb(b, p.A, 0.78, 0.4, 0.72, 0.95); b.a(plate([[-0.5, 0], [0.62, 0], [0.86, -0.12], [0.5, -0.36], [-0.1, -0.3]], 0.09, 0.05), p.S, 0, -0.2, 0.85, 0, -Q); },
  laser(b, p) { zb(b, p.M, 0.42, 0.46, -0.35, 0.45); b.a(tz(0.11, 0.3, 1.6, 0, 0, 8), p.I); for (let i = 0; i < 5; i++) b.a(drum(0.19, 0.06), p.S, 0, 0, 0.56 + i * 0.13, Q); zb(b, p.A, 0.2, 0.12, -0.2, 1.3, 0, 0.23); muz(b, p, 0.13, 1.64, 0, 0, 0xff4a68); },
  beamlaser(b, p) { zb(b, p.M, 0.6, 0.62, -0.45, 0.6); zb(b, p.A, 0.34, 0.16, -0.3, 0.5, 0, 0.36); b.a(tz(0.17, 0.5, 1.7, 0, 0, 10), p.I); for (let i = 0; i < 4; i++) { b.a(drum(0.3 - i * 0.015, 0.07), p.S, 0, 0, 0.72 + i * 0.2, Q); b.g(drum(0.2, 0.05), 0xff6a28, 0, 0, 0.82 + i * 0.2, Q); } b.both(() => { b.a(tz(0.06, -0.2, 1.1, 0.3, -0.16, 6), p.I); zb(b, p.M, 0.09, 0.34, 1.2, 1.85, 0.24); }); muz(b, p, 0.2, 1.76, 0, 0, 0xff6a28); },
  machinegun(b, p) { zb(b, p.M, 0.4, 0.42, -0.35, 0.4); zb(b, p.A, 0.26, 0.12, -0.2, 0.7, 0, 0.24); b.both(() => { b.a(tz(0.055, 0.3, 1.5, 0.1, 0, 7), p.I); b.a(tz(0.085, 0.45, 1.05, 0.1, 0, 7), p.S); }); b.a(box(0.34, 0.4, 0.44), p.A, 0.32, -0.16, 0); zb(b, p.S, 0.3, 0.12, 1.3, 1.4); },
  heavyac(b, p) { zb(b, p.M, 0.84, 0.86, -0.5, 0.65); zb(b, p.A, 0.56, 0.2, -0.35, 0.5, 0, 0.5); b.a(tz(0.27, 0.5, 1.7, 0, 0, 12), p.I); b.a(drum(0.36, 0.3), p.S, 0, 0, 0.8, Q); zb(b, p.M, 0.66, 0.66, 1.5, 1.95, 0, 0, 0.94); b.both(() => { for (const z of [1.62, 1.8]) zb(b, p.D, 0.06, 0.34, z - 0.05, z + 0.05, 0.32); }); b.a(lathe([[0.2, 0], [0.24, 0.05, 1], [0.17, 0.05, 2], [0.15, -0.3, 2], [0, -0.3, 2]], 12), p.S, 0, 0, 1.96, Q); b.a(drum(0.42, 0.5), p.I, 0.55, -0.16, 0, 0, 0, Q); },
  lbx(b, p) { zb(b, p.M, 0.62, 0.62, -0.42, 0.55); b.a(tz(0.2, 0.45, 1.6, 0, 0, 10), p.I); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; zb(b, p.A, 0.09, 0.09, 0.6, 1.7, cos(a) * 0.25, sin(a) * 0.25); } b.a(lathe([[0.22, 0], [0.4, 0.34, 1], [0.32, 0.34, 2], [0.16, 0.02, 2], [0, 0.02, 2]], 12, 25), p.S, 0, 0, 1.6, Q); b.a(drum(0.3, 0.4), p.I, 0.44, -0.12, 0.05, 0, 0, Q); },
  heavylaser(b, p) { zb(b, p.M, 0.62, 0.66, -0.5, 0.6); zb(b, p.A, 0.38, 0.18, -0.3, 1.4, 0, 0.38); b.a(tz(0.2, 0.5, 2, 0, 0, 10), p.I); for (let i = 0; i < 6; i++) b.a(drum(0.29, 0.07), p.S, 0, 0, 0.72 + i * 0.16, Q); b.a(lathe([[0.2, -0.2], [0.33, 0, 1], [0.33, 0.22, 1], [0.24, 0.24, 2], [0.2, 0.1, 2]], 12, 25), p.S, 0, 0, 1.95, Q); b.g(ball(0.2, 9), 0xff4050, 0, 0, 2.02); b.both(() => b.g(box(0.03, 0.1, 0.6), 0xff4050, 0.32, 0.02, 0.05)); },
  ppc(b, p) { zb(b, p.M, 0.7, 0.72, -0.5, 0.6); zb(b, p.A, 0.44, 0.2, -0.35, 0.45, 0, 0.42); b.a(tz(0.15, 0.5, 2.3, 0, 0, 10), p.I); for (let i = 0; i < 3; i++) { b.a(ring(0.3 - i * 0.03, 0.07, 14, 6), p.S, 0, 0, 0.85 + i * 0.42); b.g(ring(0.22, 0.03, 14, 5), 0x70b0ff, 0, 0, 1.0 + i * 0.42); } for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + 0.5; b.a(plate([[-0.2, 0], [0.9, 0], [1.2, -0.12], [0.7, 0.12], [-0.2, 0.1]], 0.1, 0.03), p.M, cos(a) * 0.3, sin(a) * 0.3, 1.5, 0, -Q, 0); } muz(b, p, 0.2, 2.35, 0, 0, 0x9ccaff); },
  flamer(b, p) { zb(b, p.M, 0.44, 0.46, -0.35, 0.45); b.a(tz(0.1, 0.4, 1.35, 0, 0, 8), p.I); b.a(lathe([[0.11, 0], [0.24, 0.3, 1], [0.18, 0.3, 2], [0.09, 0.06, 2], [0, 0.06, 2]], 10, 25), p.S, 0, 0, 1.25, Q); b.g(ball(0.07, 6), 0xff8a30, 0, -0.18, 1.42); b.a(tz(0.035, 0.3, 1.4, 0, -0.18, 5), p.S); b.both(() => b.a(lathe([[0, -0.4], [0.14, -0.32], [0.17, 0, 1], [0.17, 0.2], [0.14, 0.34], [0, 0.4]], 10), p.A, 0.3, -0.1, 0, Q)); },
  mortar(b, p) { zb(b, p.M, 0.8, 0.6, -0.4, 0.5); b.a(lathe([[0.3, -0.3, 1], [0.32, 0, 0], [0.27, 0.1], [0.27, 0.95], [0.34, 1.0, 1], [0.34, 1.16, 1], [0.24, 1.16, 2], [0.22, 0.6, 2], [0, 0.6, 2]], 12, 25), p.I, 0, 0.12, 0.1, 1.0); b.both(() => { zb(b, p.A, 0.12, 0.7, -0.2, 0.55, 0.42, 0.1); piston(b, p, [0.3, -0.2, 0.5], [0.24, 0.42, 0.72], 0.06); }); for (let i = 0; i < 3; i++) b.a(lathe([[0.11, -0.2], [0.12, 0.08, 1], [0, 0.28]], 8), p.S, -0.24 + i * 0.24, 0.36, -0.32); },
  srm(b, p) { zb(b, p.M, 0.86, 1.1, -0.4, 0.6, 0, 0.05, 0.9); zb(b, p.D, 0.74, 0.98, 0.45, 0.64, 0, 0.05, 0.98); for (let i = 0; i < 6; i++) { const x = (i % 2 - 0.5) * 0.36, y = ((i / 2 | 0) - 1) * 0.32 + 0.05; b.a(lathe([[0.12, -0.12], [0.17, 0.05, 1], [0.13, 0.05, 2], [0.12, -0.1, 2]], 8), p.S, x, y, 0.64, Q); b.g(lathe([[0.1, -0.02], [0.06, 0.06], [0, 0.12]], 6), 0xe89030, x, y, 0.58, Q); } b.both(() => b.a(pan(0.8, 0.66, 0.8, 0.12), p.A, 0.46, 0.05, 0.1, 0, Q)); },
  lrm(b, p) { zb(b, p.M, 1.5, 0.92, -0.5, 0.6, 0, 0.1, 0.9); zb(b, p.D, 1.36, 0.8, 0.46, 0.64, 0, 0.1, 0.98); for (let i = 0; i < 15; i++) { const x = (i % 5 - 2) * 0.26, y = ((i / 5 | 0) - 1) * 0.25 + 0.1; b.a(lathe([[0.08, -0.08], [0.115, 0.03, 1], [0.09, 0.03, 2], [0.08, -0.08, 2]], 6), p.S, x, y, 0.64, Q); b.g(lathe([[0.07, 0], [0, 0.07]], 5), 0xffb050, x, y, 0.59, Q); } zb(b, p.A, 1.1, 0.14, -0.4, 0.5, 0, 0.62); b.both(() => b.a(pan(0.95, 0.8, 0.7, 0.12), p.A, 0.78, 0.1, 0.05, 0, Q)); },
  thunderbolt(b, p) { zb(b, p.M, 0.8, 0.74, -0.6, 0.7, 0, 0, 0.92); zb(b, p.A, 0.5, 0.16, -0.5, 0.5, 0, 0.42); b.a(lathe([[0.36, -0.2, 1], [0.4, 0, 1], [0.32, 0, 2], [0.3, -0.3, 2]], 12, 25), p.S, 0, 0, 0.92, Q); b.a(lathe([[0.27, -0.5], [0.27, 0.05, 1], [0.24, 0.12], [0.14, 0.38], [0, 0.48]], 12, 30), p.T, 0, 0, 0.85, Q); b.g(ring(0.27, 0.03, 14, 5), 0xff6030, 0, 0, 0.94); b.both(() => zb(b, p.I, 0.12, 0.2, -0.5, 0.8, 0.44)); },
  siege(b, p) { zb(b, p.I, 0.7, 0.3, -0.9, 0.9, 0, -0.36); b.a(lathe([[0, -1.3], [0.24, -1.3, 2], [0.32, -1.1, 1], [0.36, -0.9], [0.36, 0.6], [0.36, 0.7, 1], [0.34, 0.8], [0.22, 1.25], [0.08, 1.5], [0, 1.54]], 14, 30), p.M, 0, 0.06, 0, Q); for (const z of [-0.6, 0.35]) b.a(ring(0.38, 0.05, 16, 5), p.S, 0, 0.06, z); b.g(ring(0.35, 0.035, 16, 5), 0xffb040, 0, 0.06, 0.82); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.785; b.a(plate([[-0.3, 0], [0.4, 0], [0, 0.42], [-0.3, 0.42]], 0.07, 0.02), p.A, cos(a) * 0.32, 0.06 + sin(a) * 0.32, -0.95, a - Q, -Q, 0); } },
  arc(b, p) { zb(b, p.M, 0.52, 0.54, -0.35, 0.55); zb(b, p.A, 0.3, 0.14, -0.2, 0.8, 0, 0.3); b.a(tz(0.1, 0.4, 1.35), p.I); for (let i = 0; i < 4; i++) b.a(drum(0.23, 0.08), p.S, 0, 0, 0.66 + i * 0.17, Q); b.both(() => b.a(plate([[-0.75, -0.1], [0.45, -0.1], [0.95, 0.02], [0.4, 0.1], [-0.75, 0.1]], 0.09, 0.03), p.M, 0.25, 0, 1.2, 0, -Q)); },
  stormbolt(b, p) { zb(b, p.M, 0.56, 0.56, -0.4, 0.55); for (const s of [1, -1]) { b.a(plate([[-0.3, 0], [0.9, 0], [1.25, -0.12], [1.1, 0.14], [0.6, 0.24], [-0.3, 0.2]], 0.26, 0.05), p.M, 0, s * 0.24, 0.8, 0, -Q, 0, [1, s, 1]); } b.a(tz(0.13, 0.4, 1.2), p.I); for (let i = 0; i < 3; i++) b.a(drum(0.2, 0.07), p.S, 0, 0, 0.66 + i * 0.18, Q); },
  needle(b, p) { zb(b, p.M, 0.28, 0.34, -0.35, 0.6); b.a(tz(0.055, 0.5, 2.05, 0, 0.04, 6), p.I); zb(b, p.A, 0.18, 0.2, 0.55, 1.15, 0, 0.04); muz(b, p, 0.065, 2.05, 0, 0.04, p.g); b.a(plate([[-0.2, 0.05], [0.9, 0.05], [1.35, 0.02], [0.8, -0.13], [-0.2, -0.1]], 0.06, 0.025), p.S, 0, -0.13, 0.75, 0, -Q); },
  voidlash(b, p) { zb(b, p.M, 0.5, 0.52, -0.4, 0.5); b.a(tz(0.14, 0.4, 1.5), p.I); for (let i = 0; i < 3; i++) { zb(b, i % 2 ? p.A : p.M, 0.46, 0.46, 0.6 + i * 0.3, 0.8 + i * 0.3); if (i < 2) b.g(drum(0.17, 0.06), p.g, 0, 0, 0.85 + i * 0.3, Q); } muz(b, p, 0.18, 1.54, 0, 0, p.g); },
  starfire(b, p) { zb(b, p.M, 0.62, 0.62, -0.35, 0.5); b.a(lathe([[0, -0.4, 0], [0.26, -0.36, 0], [0.32, 0, 0], [0.38, 0.3, 1], [0.38, 0.5, 1], [0.28, 0.5, 2], [0.22, 0.1, 2], [0, 0.1, 2]], 8, 25), p.I, 0, 0, 0.82, Q); b.g(lathe([[0, 0.2], [0.24, 0.2]], 8), p.g, 0, 0, 0.82, Q); for (const i of [-1, 0, 1]) b.a(box(0.6 - abs(i) * 0.08, 0.06, 0.08), p.I, 0, i * 0.15, 1.2); for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; b.a(box(0.16, 0.1, 0.7), p.S, cos(a) * 0.36, sin(a) * 0.36, 0.86, 0, 0, a - Q); } },
  cinderlance(b, p) { zb(b, p.M, 0.42, 0.46, -0.45, 0.6); b.a(tz(0.1, 0.5, 1.5), p.I); zb(b, p.A, 0.4, 0.4, 0.75, 1.15); for (const s of [1, -1]) b.a(plate([[0, 0.03], [1.5, 0.03], [1.9, 0.09], [1.4, 0.2], [0, 0.17]], 0.12, 0.04), p.S, 0, 0, 1.1, 0, -Q, 0, [1, s, 1]); b.g(tz(0.03, 1.1, 2.95, 0, 0, 5), p.g); },
};
const FL = [[[0x5a3e4a, 0.12], [0x8a5a62, 0.1], [0x2a1820, 0]]], BN = [[BONE, BONE, BONE]];
Object.assign(W, {
  claws(b) { b.a(tube([[0, 0, -0.3, 0.16], [0, 0, 0.1, 0.26], [0, 0, 0.42, 0.22]], 8), FL[0]); for (let i = -1; i < 3; i++) { const x = (i - 0.5) * 0.16; b.a(tube([[x * 0.8, 0.02, 0.3, 0.1], [x * 1.3, 0.08, 0.62, 0.085]], 6), FL[0]); b.a(horn([[x * 1.3, 0.08, 0.58], [x * 1.7, 0.16, 1.15], [x * 1.3, -0.14, 1.75]], 0.095, 6), BN[0]); } b.a(horn([[-0.2, -0.06, 0.2], [-0.42, -0.22, 0.6], [-0.2, -0.36, 1.0]], 0.09, 6), BN[0]); },
  maul(b) { b.a(tube([[0, 0, -0.35, 0.2], [0, 0, 0.2, 0.3], [0, 0, 0.7, 0.18]], 8), FL[0]); b.a(tube([[0, 0, 0.5, 0.15], [0, 0.02, 1.2, 0.18], [0, 0, 1.5, 0.3]], 8), BN[0]); b.a(ball(0.46, 10), BN[0], 0, 0, 1.75, 0, 0, 0, [1, 1, 1.15]); for (let i = 0; i < 9; i++) { const a = i * 2.4, u = -0.55 + i * 0.17, c = Math.sqrt(1 - u * u); b.a(horn([[cos(a) * c * 0.36, sin(a) * c * 0.36, u * 0.4], [cos(a) * c * 0.56, sin(a) * c * 0.56, u * 0.56], [cos(a) * c * 0.8, sin(a) * c * 0.8, u * 0.8]], 0.1, 5), BN[0], 0, 0, 1.78); } b.a(ring(0.22, 0.06, 12, 5), FL[0], 0, 0, 0.75); },
  sporepod(b) { b.a(tube([[0, 0, -0.35, 0.18], [0, 0.03, 0.1, 0.36], [0, 0, 0.6, 0.3]], 8), FL[0]); b.g(ball(0.4, 9), 0x9acd32, 0, 0, 0.9); b.a(ring(0.4, 0.07, 12, 5), FL[0], 0, 0, 0.9); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; b.a(horn([[cos(a) * 0.3, sin(a) * 0.3, 0.5], [cos(a) * 0.52, sin(a) * 0.52, 0.95], [cos(a) * 0.3, sin(a) * 0.3, 1.45]], 0.09, 5), FL[0]); } for (const [x, y] of [[0.3, 0.3], [-0.35, 0.1], [0.05, -0.36]]) b.g(ball(0.12, 6), 0xa850d0, x, y, 0.62); },
  bonespur(b) { b.a(tube([[0, 0, -0.35, 0.16], [0, 0, 0.15, 0.33], [0, 0, 0.65, 0.22]], 8), FL[0]); b.a(tube([[0, 0, 0.5, 0.16], [0, 0.03, 1.4, 0.12], [0, 0, 2.3, 0.01]], 7), BN[0]); for (let i = 0; i < 6; i++) { const a = i * 2.2; b.a(horn([[cos(a) * 0.1, sin(a) * 0.1, 0.5 + i * 0.22], [cos(a) * 0.32, sin(a) * 0.32, 0.72 + i * 0.22], [cos(a) * 0.34, sin(a) * 0.34, 1.05 + i * 0.22]], 0.07, 5), BN[0]); } b.g(ring(0.24, 0.035, 10, 4), 0x9a4fc4, 0, 0, 0.62); },
  acidspitter(b) { b.a(tube([[0, 0, -0.35, 0.16], [0, 0, 0.1, 0.3], [0, 0, 0.8, 0.17], [0, 0, 1.3, 0.12]], 8), FL[0]); b.g(ball(0.26, 8), 0xb4ff3c, 0, -0.32, 0.25); b.both(() => b.a(horn([[0.2, 0, 0.5], [0.42, 0.04, 1.0], [0.16, 0, 1.75]], 0.11, 6), BN[0])); b.g(ball(0.11, 7), 0xb4ff3c, 0, 0, 1.42); },
});
const ARC_AT = { arc: 0.1, stormbolt: 0.17 }, arcG = new THREE.BoxGeometry(0.035, 0.035, 0.42);
function weaponModel(wid, id, M) {
  const group = new THREE.Group(), barrel = new THREE.Group(); group.add(barrel); const p = X[id] || X.bulwark;
  part('w:' + wid + ':' + id, barrel, M, (b) => (W[wid] || W.pulse)(b, p));
  if (ARC_AT[wid]) { const k = 'orb' + ARC_AT[wid]; let g = GEO.get(k); if (!g) GEO.set(k, g = new THREE.SphereGeometry(ARC_AT[wid], 9, 7)); const o = new THREE.Mesh(g, M.glow); o.position.z = 1.55; barrel.add(o); barrel.userData.arcs = [0, 1, 2].map(() => { const a = new THREE.Mesh(arcG, M.glow); a.visible = false; barrel.add(a); return a; }); }
  return { group, barrel };
}
