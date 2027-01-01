// Places the menu mech can stand in. One is picked at random each visit. Each set is two merged meshes (lit stone / things that glow) plus a painted sky.
import * as THREE from 'three';
import { Batch } from './batch.js';
import { patchLevelMat } from './levelfx.js';

const C = (h, k = 1) => { const c = new THREE.Color(h); return [c.r * k, c.g * k, c.b * k]; }, TAU = Math.PI * 2;
// sky: colours from the horizon up. light: [colour, strength] for key and rim. mote: what drifts through the air [colour, vx, vy, per second, size]
export const SETS = {
  hangar: { floor: 'floor', wall: 'wall', warm: 0xffa050, bg: 0x0b0a0c, fog: [0x0e0c0e, 17, 46], hemi: [0xd8dcea, 0x2a1a12, 0.7], key: [0xffe6c8, 1.75], rim: [0x7fb0ff, 2.4], ring: 0xffa24a, pad: 0x4c4c50, mote: [0xffc080, 0.25, 0.12, 14, 0.07], ground: 0x4c4c50,
    build(L, G, R) {
      const m = C(0x4c4c50), d = C(0x35363c), y = C(0xffa24a, 1.5); L.box(0, 12, -17, 90, 26, 2, m);
      for (let i = -4; i <= 4; i++) { L.box(i * 8.5, 10, -15, 1.8, 22, 2.6, m); if (i % 2) G.box(i * 8.5, 7, -13.6, 0.16, 7, 0.2, y); }
      for (const x of [-9.5, 9.5]) { L.box(x, 7, -5, 1.3, 15, 1.3, m); L.box(x * 0.86, 9.5, -4.2, 1.7, 0.9, 5, d); L.box(x, 0.2, -5, 2.4, 1.4, 2.4, d); } L.box(0, 14, -6, 26, 1.1, 1.6, m);
      for (const [x, z, h] of [[-4.2, -6, 6.5], [3.4, -6, 8.2], [6.6, -6, 5]]) { for (const q of [-0.13, 0.13]) L.box(x + q, h + (14 - h) / 2, z, 0.07, 14 - h, 0.07, C(0x8a8f98)); L.box(x, h, z, 0.55, 0.45, 0.35, C(0x9a6a24)); L.tube([[x, h - 0.2, z, 0.07], [x + 0.05, h - 0.5, z, 0.08], [x + 0.28, h - 0.72, z, 0.08], [x + 0.46, h - 0.5, z, 0.04]], C(0x9aa0a8)); }
      crates(L, R, [[-8, -7], [8.6, -8], [-12, -3]], [0x6a5230, 0x4a5058, 0x7a4a2a]);
    } },
  dunes: { floor: 'sand', wall: 'rockW', warm: 0xff9a50, bg: 0x2a1620, sky: [0xffa24c, 0xc65a34, 0x6a2c3c, 0x1c1226], fog: [0xa2542e, 24, 92], hemi: [0xffb890, 0x4a2818, 0.75], key: [0xffc890, 1.7], rim: [0xff8a40, 2.6], ring: 0xffb050, pad: 0x6a5840, mote: [0xffc890, 2.6, 0.1, 30, 0.05], ground: 0x8a6a44,
    build(L, G, R) {
      const s = C(0x9a7448), s2 = C(0xc89a60), k = C(0x6a4630); G.disc2(13, 9.5, -84, 7.5, C(0xffe0a0, 2.2));
      for (let i = 0; i < 16; i++) { const z = -12 - i * 4, w = 9 + R() * 12; L.dome((R() - 0.5) * (40 - z), -1.4, z, w, 1.6 + R() * 2.4, w * 0.5, s, s2, 16, 4, 0.4); }
      for (const [x, z, h, r] of [[-30, -62, 19, 9], [-18, -70, 12, 7], [34, -66, 15, 11], [22, -76, 10, 6]]) { L.cone(x, -1, z, r, h, 9, k, 0.72, 0, 0, 0.16, 0.25); L.cone(x + r, -1, z + 2, r * 0.6, h * 0.6, 7, k, 0.8, 0, 0, 0.16, 0.25); }
      for (let i = 0; i < 5; i++) { const x = -15 + i * 2.1, h = 5.2 - Math.abs(i - 1.6) * 0.9; L.tube([[x, -0.6, -13, 0.3], [x - 0.4, h * 0.7, -12.6, 0.27], [x + 0.5, h, -11.3, 0.2], [x + 1.4, h * 0.85, -9.8, 0.09]], C(0x8a6a50), C(0xc8a888)); }   // ribs of something big
      tent(L, G, 11, -9, 0x9a3a1c); tent(L, G, 15.5, -13, 0xa8803c); crates(L, R, [[8, -6], [-9, -7]], [0x7a5630, 0x5a4a38]);
    } },
  ice: { floor: 'iceF', wall: 'iceW', warm: 0x90c0e0, bg: 0x06121c, sky: [0x3a6a80, 0x1c4258, 0x0c2236, 0x050c18], fog: [0x1e4050, 20, 74], hemi: [0xbfe4ff, 0x1a3040, 0.95], key: [0xe8f4ff, 1.35], rim: [0x60e0ff, 2.6], ring: 0x70d8ff, pad: 0x607078, mote: [0xffffff, 0.9, -1.3, 42, 0.06], ground: 0x8ea4b0,
    build(L, G, R) {
      const a = C(0x7f9cac), b = C(0xa8c4d2), g = C(0x58d0ff, 0.9);
      for (let i = 0; i < 26; i++) { const x = (R() - 0.5) * 64, z = -10 - R() * 34; if (Math.abs(x) < 6 && z > -16) continue; const h = 3 + R() * 9; L.cone(x, -0.8, z, 0.9 + R() * 1.9, h, 6, R() < 0.5 ? a : b, 0.12, (R() - 0.5) * 2.4, 0, 0.16, 0.35); }
      for (let i = 0; i < 14; i++) L.dome((R() - 0.5) * 60, -1, -9 - R() * 30, 4 + R() * 6, 0.9 + R(), 3 + R() * 3, C(0xb8ccd8), C(0xe0eef4), 12, 3, 0.5);
      for (const [x, z] of [[-10, -9], [9.5, -11], [-16, -14], [16, -9]]) for (let i = 0; i < 4; i++) G.cone(x + (R() - 0.5) * 2, -0.4, z + (R() - 0.5), 0.3 + R() * 0.25, 1 + R() * 2.2, 5, g, 0, (R() - 0.5), 0, 0, 0.5);
      const n = [0, 0, 1], sky = C(0x0b1e30), at = (i, q) => [-78 + i * 1.5, 19 + q * 6 + Math.sin(i * 0.21 + q * 2) * 2.6 + Math.sin(i * 0.53) * 0.7], au = (i, q) => C(q ? 0x3c7ec8 : 0x2fae8c, 0.16 + 0.17 * (0.5 + 0.5 * Math.sin(i * 0.37 + q)) + 0.06 * Math.sin(i * 1.9));
      for (const q of [1, 0]) for (let i = 0; i < 104; i++) { const [x, y] = at(i, q), [u, w] = at(i + 1, q), c0 = au(i, q), c1 = au(i + 1, q), z = -82 + q; G.quad([x, y - 1, z], [u, w - 1, z], [u, w, z], [x, y, z], n, n, n, n, sky, sky, c1, c0); G.quad([x, y, z], [u, w, z], [u, w + 8, z], [x, y + 8, z], n, n, n, n, c0, c1, sky, sky); }   // aurora
      crates(L, R, [[8.4, -6.4], [-8.5, -6]], [0x5a6670, 0x7a5a3c]);
    } },
  temple: { floor: 'slabF', wall: 'slabW', warm: 0xc0a0ff, bg: 0x04030a, sky: [0x1a1030, 0x0c0820, 0x060414, 0x030208], stars: 1, fog: [0x0e0a1c, 26, 96], hemi: [0xd8ccff, 0x1a1230, 0.7], key: [0xf0e6ff, 1.6], rim: [0xa070ff, 2.8], ring: 0xb090ff, pad: 0x6a6674, mote: [0xc0a0ff, 0.1, 0.3, 14, 0.06], ground: 0x77747e,
    build(L, G, R) {
      const w = C(0x9a94a6), d = C(0x6c6678), au = C(0xc89a40), v = C(0x9a68ff, 1.4); G.disc2(-15, 15, -86, 11, C(0xb8a0d8, 0.75), C(0x3a2860, 0.5)); G.disc2(21, 21, -88, 3.4, C(0xe8c898, 0.9));
      for (const [x, z, h] of [[-13, -9, 11], [-7.5, -13, 12], [7.5, -13, 7], [13, -9, 11.5], [-19, -5, 5], [19, -5, 12], [0, -19, 12]]) { L.box(x, 0, z, 2.6, 1, 2.6, d); L.drum(x, 0.4, z, 0.95, h, w, C(0xb8b2c4), 12, 0.82); if (h > 9) { L.box(x, h + 0.7, z, 2.5, 0.8, 2.5, w); L.drum(x, h - 0.5, z, 1.02, 0.35, au, au, 12); } G.box(x, 1.6, z + 0.97, 0.12, 1.6, 0.06, v); }
      L.box(-10.2, 12.9, -11, 9, 1.1, 2.4, w, -0.63); for (const [x, z, r] of [[9.5, -9.5, 0.3], [11, -7.6, 1.2]]) L.tube([[x - 1.5, 0.35, z, 0.85], [x + 1.6, 0.35, z + r, 0.8]], w);
      for (const [x, z] of [[-9.8, -6.6], [15.5, -8]]) for (let i = 0; i < 5; i++) G.cone(x + (R() - 0.5) * 1.8, -0.4, z + (R() - 0.5), 0.26, 0.9 + R() * 1.9, 5, v, 0, (R() - 0.5), 0, 0, 0.5);
      crates(L, R, [[8.2, -5.6]], [0x5e586c]);
    } },
  hive: { floor: 'hiveF', wall: 'hiveW', warm: 0xd0c060, bg: 0x0a0c05, sky: [0x3a3a14, 0x24200e, 0x14100a, 0x0a0806], fog: [0x1a1c0a, 17, 58], hemi: [0xe8e0a0, 0x2a1810, 0.7], key: [0xfff0c0, 1.5], rim: [0xa8ff40, 2.2], ring: 0xb0e040, pad: 0x54443a, mote: [0xb8f040, 0.15, 0.3, 22, 0.08], ground: 0x6a4c3c,
    build(L, G, R) {
      const f = C(0x7a4a3a), b = C(0xa8907a), g = C(0xa8f030, 1.1);
      for (let i = 0; i < 6; i++) { const z = -6 - i * 5, w = 11 + i * 1.6, h = 10 + i; const p = []; for (let k = 0; k <= 10; k++) { const a = Math.PI * k / 10; p.push([Math.cos(a) * w + Math.sin(k * 2.1 + i) * 0.5, Math.sin(a) * h - 0.8, z + Math.sin(k * 1.7 + i) * 0.7, 0.85 - 0.3 * Math.sin(a)]); } L.tube(p, f, b); }
      for (let i = 0; i < 24; i++) { const x = (R() < 0.5 ? -1 : 1) * (6.5 + R() * 11), z = -5 - R() * 20, s = 0.5 + R() * 1.1; L.dome(x, -0.5, z, s * 1.5, s * 0.7, s * 1.5, f, b, 9, 3); G.dome(x, -0.2 + s * 0.3, z, s * 0.75, s * 1.5, s * 0.75, C(0x4a7010), g, 9, 4); }
      for (let i = 0; i < 9; i++) { const x = -14 + i * 3.5 + R(), y = 9 - R() * 2, z = -10 - R() * 6; L.tube([[x, y + 5, z, 0.3], [x + 0.3, y, z, 0.12]], f); G.dome(x + 0.3, y - 0.3, z, 0.28, 0.4, 0.28, g, g, 7, 2); }
      L.box(0, 8, -40, 90, 24, 2, C(0x4a3026)); crates(L, R, [[8, -5.5]], [0x6a5a38]);
    } },
  foundry: { floor: 'floor', wall: 'wall', warm: 0xff7a30, bg: 0x0c0604, fog: [0x2a100a, 16, 54], hemi: [0xffc0a0, 0x3a1408, 0.6], key: [0xffd8b0, 1.5], rim: [0xff6a28, 3.2], ring: 0xff7a2a, pad: 0x48423e, mote: [0xff8030, 0.3, 1.1, 30, 0.06], ground: 0x4a423c,
    build(L, G, R) {
      const m = C(0x4a4038), d = C(0x2e2824), r = C(0x7a4628), h = C(0xff7a20, 2.2); L.box(0, 12, -22, 90, 28, 2, m);
      for (const x of [-15, 0, 15]) { L.drum(x, -0.4, -17, 4.2, 12, d, d, 14, 3.2); L.drum(x, 11, -17, 1.7, 14, r, r, 10); for (const y of [2, 6, 10]) L.drum(x, y, -17, 4.15 - y * 0.05, 0.4, r, r, 14); L.box(x, 2.2, -13.2, 3.4, 3.8, 1.2, d); G.box(x, 1.9, -12.56, 2.4, 2.4, 0.1, h); for (let i = -1; i <= 1; i++) L.box(x + i * 0.7, 1.9, -12.45, 0.14, 2.5, 0.1, d); G.box(x, -0.36, -9.3, 0.9, 0.06, 6.6, C(0xff6a18, 1.8)); }
      G.box(0, -0.36, -6.2, 44, 0.06, 0.8, C(0xff6a18, 1.8)); for (const s of [-1, 1]) L.box(0, -0.25, -6.2 + s * 0.6, 44, 0.3, 0.3, d);
      for (const y of [8.6, 10]) L.tube([[-34, y, -12, 0.42], [-8, y, -12, 0.42], [-7, y + 2, -12, 0.42], [34, y + 2, -12, 0.42]], r); L.box(10, 11, -7, 0.1, 8, 0.1, d); L.drum(10, 5.2, -7, 0.7, 1.8, d, C(0xff8a30), 10, 1);
      crates(L, R, [[-9.5, -4.6], [8.8, -4.4]], [0x5a3a24, 0x3e3a38]);
    } },
};
function crates(L, R, at, cols) { for (const [x, z] of at) { const n = 2 + Math.floor(R() * 3); for (let i = 0; i < n; i++) { const s = 0.8 + R() * 0.6, c = C(cols[Math.floor(R() * cols.length)]), px = x + (i % 2) * 1.5 - 0.6, pz = z + R() * 0.7, y = i === 2 ? 1.15 : 0, a = (R() - 0.5) * 0.5; L.box(px, -0.4 + y + s / 2, pz, s, s, s, c, a); L.box(px, -0.4 + y + s * 0.85, pz, s * 1.06, s * 0.1, s * 1.06, [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5], a); } } }
function tent(L, G, x, z, col) { const c = C(col), d = C(0x4a3626), n = [0, 0.6, 0.8]; for (const s of [-1, 1]) { const q = [[x - 2.4, 3, z], [x + 2.4, 3, z], [x + 2.6, -0.3, z + s * 2], [x - 2.6, -0.3, z + s * 2]]; const k = s > 0 ? 0.55 : 0.3; G.quad(...q, n, n, n, n, c.map(v => v * k), c.map(v => v * k), d.map(v => v * k), d.map(v => v * k)); } for (const s of [-1, 1]) L.tube([[x + s * 2.4, -0.4, z, 0.07], [x + s * 2.4, 3.3, z, 0.07]], d); G.dome(x, 1.9, z + 1.1, 0.16, 0.24, 0.16, C(0xffb050, 2), C(0xffd080, 2), 6, 2); }

export function buildSet(id) {
  const S = SETS[id], g = new THREE.Group(), own = [], L = new Batch(), G = new Batch(); let seed = id.length * 7919 + 13; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  G.disc2 = (x, y, z, r, c, c2 = c) => { const v = G.v; G.p.push(x, y, z); G.n.push(0, 0, 1); G.c.push(...c); for (let i = 0; i <= 40; i++) { const a = i / 40 * TAU, k = 0.5 + 0.5 * Math.cos(a - 0.9), e = c.map((q, j) => q * k + c2[j] * (1 - k)); G.p.push(x + Math.cos(a) * r, y + Math.sin(a) * r, z); G.n.push(0, 0, 1); G.c.push(...e); } for (let i = 0; i < 40; i++) G.i.push(v, v + i + 1, v + i + 2); G.v += 42; };
  const add = (m) => { if (m) { g.add(m); own.push(m.geometry, m.material); } return m; };
  L.box(0, -0.9, -36, 190, 1, 110, C(S.ground)); L.drum(0, -0.4, 0, 5.9, 0.4, C(S.pad), C(S.pad), 10, 5.4); S.build(L, G, R);
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(lit, { floor: S.floor, wall: S.wall, warm: S.warm }); add(L.mesh(lit));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(5.05, 0.045, 4, 60).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(S.ring).multiplyScalar(1.5) })); ring.position.y = 0.03; add(ring);
  const gm = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }); add(G.mesh(gm));
  if (S.sky) { const p = [], c = [], ix = [], ys = [-3, 7, 20, 46]; S.sky.forEach((h, i) => { const q = C(h); for (const x of [-110, 110]) { p.push(x, ys[i], -90); c.push(...q); } if (i) { const a = i * 2 - 2; ix.push(a, a + 1, a + 3, a, a + 3, a + 2); } }); const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); s.setIndex(ix); add(new THREE.Mesh(s, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))).frustumCulled = false; }
  if (S.stars) { const p = [], c = []; for (let i = 0; i < 420; i++) { p.push((R() - 0.5) * 130, R() * 42, -89); const b = 0.2 + R() * R(); c.push(b, b * 0.92, b * 1.1); } const s = new THREE.BufferGeometry(); s.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); s.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); add(new THREE.Points(s, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false }))); }
  return { S, group: g, dispose() { g.removeFromParent(); for (const o of own) o.dispose(); } };
}
