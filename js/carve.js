// Level carving. Every map is cut out of solid mass: rooms and tunnels are signed shapes stamped into one field (positive = open ground).
// From that field come the wall outlines, the distances used for collision and sight, the pits, and the routing grid. Pure logic, no three.js.
const PI = Math.PI, TAU = PI * 2, { sin, cos, abs, min, max, hypot, floor, ceil, round, sqrt } = Math;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sstep = (t) => t * t * (3 - 2 * t);

// ---- shapes: f(x, z) > 0 inside, roughly the distance to the edge. bb = [x0, z0, x1, z1]
export const S = {
  rect: (cx, cz, hw, hd, r = 0) => ({ bb: [cx - hw, cz - hd, cx + hw, cz + hd], f: (x, z) => { const a = abs(x - cx) - hw + r, b = abs(z - cz) - hd + r; return r - (hypot(max(a, 0), max(b, 0)) + min(max(a, b), 0)); } }),
  disc: (cx, cz, r) => ({ bb: [cx - r, cz - r, cx + r, cz + r], f: (x, z) => r - hypot(x - cx, z - cz) }),
  oval: (cx, cz, rx, rz) => ({ bb: [cx - rx, cz - rz, cx + rx, cz + rz], f: (x, z) => { const u = (x - cx) / rx, v = (z - cz) / rz, k = hypot(u, v); if (k < 1e-4) return min(rx, rz); const g = hypot(u / rx, v / rz) / k; return (1 - k) / max(g, 1e-4); } }),
  poly: (cx, cz, R, n, rot = 0, sx = 1, sz = 1) => { const N = []; for (let i = 0; i < n; i++) { const a = rot + (i + 0.5) / n * TAU; N.push([cos(a), sin(a)]); } const q = R * cos(PI / n), k = min(sx, sz); return { bb: [cx - R * sx, cz - R * sz, cx + R * sx, cz + R * sz], f: (x, z) => { let m = 1e9; const u = (x - cx) / sx, v = (z - cz) / sz; for (const p of N) m = min(m, q - u * p[0] - v * p[1]); return m * k; } }; },
  // thick line through pts; r = one radius or one per point
  line: (pts, r) => { const rr = (i) => (Array.isArray(r) ? r[i] : r), M = Array.isArray(r) ? max(...r) : r, X = pts.map(p => p[0]), Z = pts.map(p => p[1]);
    return { bb: [min(...X) - M, min(...Z) - M, max(...X) + M, max(...Z) + M], f: (x, z) => { let m = -1e9; for (let i = 0; i + 1 < pts.length; i++) { const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); m = max(m, rr(i) + (rr(i + 1) - rr(i)) * t - hypot(x - a[0] - dx * t, z - a[1] - dz * t)); } return m; } }; },
  // straight slab from a to b, t thick (interior walls)
  slab: (ax, az, bx, bz, t) => { const L = hypot(bx - ax, bz - az) || 1, ux = (bx - ax) / L, uz = (bz - az) / L, cx = (ax + bx) / 2, cz = (az + bz) / 2, e = t / 2; return { bb: [min(ax, bx) - e, min(az, bz) - e, max(ax, bx) + e, max(az, bz) + e], f: (x, z) => min(L / 2 - abs((x - cx) * ux + (z - cz) * uz), e - abs(-(x - cx) * uz + (z - cz) * ux)) }; },
  ring: (cx, cz, r, t) => ({ bb: [cx - r - t, cz - r - t, cx + r + t, cz + r + t], f: (x, z) => t - abs(hypot(x - cx, z - cz) - r) }),
};
// value noise, -1..1
export function noise2(seed) {
  const h = (i, j) => { let n = (i * 374761393 + j * 668265263 + seed * 1274126177) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1; };
  return (x, z) => { const i = floor(x), j = floor(z), u = sstep(x - i), v = sstep(z - j), a = h(i, j), b = h(i + 1, j), c = h(i, j + 1), d = h(i + 1, j + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
}

// ======================================================================= room plans
// (r, R, C): r has cx, cz, w, d and anchors [{x, z, nx, nz, w}] (n points into the room). C.add / C.sub / C.pit stamp shapes.
// size [w0, w1, d0, d1]; open: keeps a clear middle (pads, depots and ports fit)
const along = (r) => r.w >= r.d;
const PLANS = {
  // ---- built places
  hall: { size: [52, 74, 40, 54], open: true, f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2, C.soft ? 9 : 0)); const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w; if (L < 34) return; const off = D * 0.3, n = floor((L - 14) / 12); for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const u = (i - (n - 1) / 2) * 12, v = s * off; C.post(X ? r.cx + u : r.cx + v, X ? r.cz + v : r.cz + u, 1.5); }
    for (let u = -L / 2 + 7; u < L / 2 - 4; u += 12) for (const s of [-1, 1]) C.butt(X ? r.cx + u : r.cx + s * D / 2, X ? r.cz + s * D / 2 : r.cz + u, X); } },
  keep: { size: [70, 84, 66, 78], f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); const a = r.w / 2 - R.range(15, 18), b = r.d / 2 - R.range(14, 17), g = 6.5, T = 2.6, sh = () => R.range(-0.3, 0.3); // a walled court inside a ring road
    for (const s of [-1, 1]) { const u = sh() * a, v = sh() * b; C.wall(r.cx - a, r.cz + s * b, r.cx + u - g, r.cz + s * b, T); C.wall(r.cx + u + g, r.cz + s * b, r.cx + a, r.cz + s * b, T); C.wall(r.cx + s * a, r.cz - b, r.cx + s * a, r.cz + v - g, T); C.wall(r.cx + s * a, r.cz + v + g, r.cx + s * a, r.cz + b, T); for (const q of [-1, 1]) C.sub(C.soft ? S.disc(r.cx + s * a, r.cz + q * b, 3.4) : S.rect(r.cx + s * a, r.cz + q * b, 3, 3)); }
    if (R() < 0.6) for (const s of [-1, 1]) for (const q of [-1, 1]) C.post(r.cx + s * a * 0.45, r.cz + q * b * 0.45, 1.5); else C.pit(S.rect(r.cx, r.cz, 6, 4.5)); } },
  quarters: { size: [62, 78, 56, 70], f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); const T = 2.6, g = 6, ox = R.range(-5, 5), oz = R.range(-5, 5), x = r.cx + ox, z = r.cz + oz; // four chambers around a crossing, a gate between each pair
    const cut = (a, b) => R.range(a + g + 4, b - g - 4), x0 = r.cx - r.w / 2, x1 = r.cx + r.w / 2, z0 = r.cz - r.d / 2, z1 = r.cz + r.d / 2; let q = cut(x0, x); C.wall(x0, z, q - g, z, T); C.wall(q + g, z, x, z, T); q = cut(x, x1); C.wall(x, z, q - g, z, T); C.wall(q + g, z, x1, z, T); q = cut(z0, z); C.wall(x, z0, x, q - g, T); C.wall(x, q + g, x, z, T); q = cut(z, z1); C.wall(x, z, x, q - g, T); C.wall(x, q + g, x, z1, T); C.sub(S.rect(x, z, 2.6, 2.6)); } },
  gallery: { size: [78, 98, 48, 58], turn: true, f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w, off = D * 0.2, n = 3; for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const a = -L / 2 + 9 + i * (L - 18) / n + (s > 0 ? 6 : 0), b = a + (L - 18) / n - 12, v = s * off; if (X) C.wall(r.cx + a, r.cz + v, r.cx + b, r.cz + v, 2.6); else C.wall(r.cx + v, r.cz + a, r.cx + v, r.cz + b, 2.6); } } },
  bastion: { size: [66, 82, 62, 76], open: true, f(r, R, C) { const a = r.w / 2, b = r.d / 2, t = 11; C.add(S.rect(r.cx, r.cz, a - 9, b - 9)); for (const s of [-1, 1]) for (const q of [-1, 1]) { const x = r.cx + s * (a - t), z = r.cz + q * (b - t); C.add(C.soft ? S.disc(x, z, t) : S.poly(x, z, t, 8)); if (R() < 0.6) C.post(x, z, 1.6); } } },
  ramparts: { size: [76, 96, 48, 60], turn: true, f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w, n = 3, f0 = R() < 0.5 ? 1 : -1; for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * L / (n + 0.6), s = i % 2 ? f0 : -f0, v0 = s * D / 2, v1 = -s * (D / 2 - 15); if (X) C.wall(r.cx + u, r.cz + v0, r.cx + u, r.cz + v1, 3); else C.wall(r.cx + v0, r.cz + u, r.cx + v1, r.cz + u, 3); C.sub(X ? S.rect(r.cx + u, r.cz + v1, 2.6, 2.6) : S.rect(r.cx + v1, r.cz + u, 2.6, 2.6)); } } },
  foundry: { size: [66, 84, 54, 68], f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w; for (const s of [-1, 1]) for (const q of [-1, 1]) { const u = q * L * 0.23, v = s * D * 0.21, hu = L * 0.15, hv = 3.6; C.pit(X ? S.rect(r.cx + u, r.cz + v, hu, hv) : S.rect(r.cx + v, r.cz + u, hv, hu)); } for (const s of [-1, 1]) for (const q of [-1, 0, 1]) C.post(X ? r.cx + q * L * 0.4 : r.cx + s * D * 0.38, X ? r.cz + s * D * 0.38 : r.cz + q * L * 0.4, 1.5); } },
  // ---- temples
  cross: { size: [76, 92, 72, 86], open: true, f(r, R, C) { const a = r.w / 2, b = r.d / 2, n = R.range(13, 15); C.add(S.rect(r.cx, r.cz, a - 8, n)); C.add(S.rect(r.cx, r.cz, n, b - 8)); for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) C.add(S.disc(r.cx + x * (a - n), r.cz + z * (b - n), n)); C.add(S.poly(r.cx, r.cz, n + 9, 8)); for (const s of [-1, 1]) for (const q of [-1, 1]) { C.post(r.cx + s * (n - 3), r.cz + q * (n - 3), 1.8); C.post(r.cx + s * (n + 11), r.cz + q * (n - 5), 1.3); C.post(r.cx + s * (n - 5), r.cz + q * (n + 11), 1.3); } } },
  rotunda: { size: [62, 80, 60, 76], open: true, f(r, R, C) { const a = min(r.w, r.d) / 2 - 5; C.add(S.disc(r.cx, r.cz, a)); const n = 8; for (let i = 0; i < n; i++) { const t = (i + 0.5) / n * TAU; C.add(S.disc(r.cx + cos(t) * a, r.cz + sin(t) * a, 6)); } const m = 8; for (let i = 0; i < m; i++) { const t = i / m * TAU; C.post(r.cx + cos(t) * a * 0.68, r.cz + sin(t) * a * 0.68, 1.4); } } },
  well: { size: [62, 78, 58, 74], f(r, R, C) { C.add(S.poly(r.cx, r.cz, 1, 8, 0, r.w / 2 * 1.08, r.d / 2 * 1.08)); C.add(S.oval(r.cx, r.cz, r.w / 2, r.d / 2)); const q = min(r.w, r.d) * 0.2, W = 5.5; C.pit(S.disc(r.cx, r.cz, q)); if (R() < 0.7) C.bridge(R() < 0.5 ? S.rect(r.cx, r.cz, q + 2, W) : S.rect(r.cx, r.cz, W, q + 2)); } },   // a shaft of light, sometimes bridged
  procession: { size: [84, 104, 40, 48], turn: true, f(r, R, C) { const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w, q = D / 2; for (const i of [-1, 0, 1]) { const u = i * (L / 2 - q); C.add(i ? S.disc(r.cx + (X ? u : 0), r.cz + (X ? 0 : u), q) : S.poly(r.cx, r.cz, q + 1, 6, X ? 0 : PI / 6)); if (i) for (let k = 0; k < 6; k++) { const t = k / 6 * TAU + 0.5; C.post(r.cx + (X ? u : 0) + cos(t) * q * 0.62, r.cz + (X ? 0 : u) + sin(t) * q * 0.62, 1.3); } } C.add(X ? S.rect(r.cx, r.cz, L / 2 - q, 8) : S.rect(r.cx, r.cz, 8, L / 2 - q)); } },
  cloister: { size: [64, 78, 62, 74], f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2, 4)); const a = r.w / 2 - 13, b = r.d / 2 - 13, n = 4; for (let i = 0; i <= n; i++) for (const s of [-1, 1]) { C.post(r.cx - a + 2 * a * i / n, r.cz + s * b, 1.4); if (i && i < n) C.post(r.cx + s * a, r.cz - b + 2 * b * i / n, 1.4); } if (R() < 0.75) C.pit(S.rect(r.cx, r.cz, a * 0.42, b * 0.42, 3)); } },
  // ---- living and natural places
  cave: { size: [60, 86, 54, 74], open: true, f(r, R, C) { C.add(S.oval(r.cx, r.cz, r.w * 0.33, r.d * 0.33)); const n = 7; for (let i = 0; i < n; i++) { const a = i / n * TAU + R.range(-0.3, 0.3), q = R.range(9, 14), x = r.cx + cos(a) * (r.w / 2 - q), z = r.cz + sin(a) * (r.d / 2 - q); if (R() < 0.82) C.add(S.disc(x, z, q)); } const k = R.int(2, 4); for (let i = 0; i < k; i++) { const a = R() * TAU, d = R.range(0.42, 0.66), x = r.cx + cos(a) * r.w / 2 * d, z = r.cz + sin(a) * r.d / 2 * d; C.rock(x, z, R.range(2.4, 5)); } } },
  warren: { size: [84, 104, 62, 78], turn: true, f(r, R, C) { const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w, n = 5, P = [], W = []; const s0 = R() < 0.5 ? 1 : -1; for (let i = 0; i <= n * 4; i++) { const t = i / (n * 4), u = (t - 0.5) * (L - 20), v = s0 * sin(t * PI * 3.1) * (D / 2 - 12); P.push(X ? [r.cx + u, r.cz + v] : [r.cx + v, r.cz + u]); W.push(7.2 + 2.6 * abs(sin(t * PI * 3.1)) + R.range(-0.6, 0.6)); } C.add(S.line(P, W)); for (const i of [3, 10, 17]) C.add(S.disc(P[i][0], P[i][1], R.range(11, 13))); if (R() < 0.6) C.add(S.line([P[3], P[17]], 5.6)); } },   // one long winding burrow
  comb: { size: [78, 96, 74, 90], f(r, R, C) { const a = r.w / 2, b = r.d / 2, q = 13; C.add(S.disc(r.cx, r.cz, 15)); const n = 6, P = [], o = R() * TAU; for (let i = 0; i < n; i++) { const t = o + i / n * TAU, k = R.range(10.5, 13.5); P.push([r.cx + cos(t) * (a - q), r.cz + sin(t) * (b - q)]); C.add(S.disc(P[i][0], P[i][1], k)); if (i % 2 || R() < 0.6) C.add(S.line([[r.cx, r.cz], P[i]], [8, 5.8])); } for (let i = 0; i < n; i++) C.add(S.line([P[i], P[(i + 1) % n]], [6.6, 5.6])); if (R() < 0.5) C.pit(S.disc(r.cx, r.cz, 5)); } },   // brood cells round a heart
  ring: { size: [72, 92, 66, 84], f(r, R, C) { C.add(S.oval(r.cx, r.cz, r.w / 2, r.d / 2)); C.sub(S.oval(r.cx + R.range(-3, 3), r.cz + R.range(-3, 3), r.w * 0.22, r.d * 0.2)); if (R() < 0.6) C.reopen(R() < 0.5 ? S.rect(r.cx, r.cz, r.w * 0.3, 6) : S.rect(r.cx, r.cz, 6, r.d * 0.3)); for (let i = 0; i < 3; i++) { const t = R() * TAU; C.add(S.disc(r.cx + cos(t) * r.w * 0.42, r.cz + sin(t) * r.d * 0.42, 8)); } } },
  canyon: { size: [88, 108, 50, 64], turn: true, f(r, R, C) { const X = along(r), L = X ? r.w : r.d, D = X ? r.d : r.w, P = [], W = [], ph = R() * 6; for (let i = 0; i <= 14; i++) { const t = i / 14, u = (t - 0.5) * (L - 24), v = sin(t * 5 + ph) * (D / 2 - 15); P.push(X ? [r.cx + u, r.cz + v] : [r.cx + v, r.cz + u]); W.push(R.range(10.5, 14.5)); } C.add(S.line(P, W)); const c = []; for (let i = 3; i < 6; i++) c.push(P[i]); if (R() < 0.6) C.pit(S.line(c, 2.6)); for (const i of [9, 12]) C.rock(P[i][0], P[i][1], R.range(2.2, 3.6)); } },
  chasm: { size: [70, 88, 58, 72], f(r, R, C) { C.add(S.oval(r.cx, r.cz, r.w / 2, r.d / 2)); C.add(S.rect(r.cx, r.cz, r.w * 0.36, r.d * 0.36, 8)); const X = along(r), L = X ? r.w : r.d, P = []; for (let i = 0; i <= 8; i++) { const u = (i / 8 - 0.5) * L * 0.72, v = sin(i * 1.1 + 1) * 6; P.push(X ? [r.cx + u, r.cz + v] : [r.cx + v, r.cz + u]); } C.pit(S.line(P, [2, 3.6, 4.6, 5, 4.4, 5, 4.6, 3.6, 2])); for (const k of [-0.2, 0.2]) { const u = k * L; C.bridge(X ? S.rect(r.cx + u, r.cz, 5, 16) : S.rect(r.cx, r.cz + u, 16, 5)); } } },
  spiral: { size: [68, 80, 66, 78], f(r, R, C) { const P = [], s = R() < 0.5 ? 1 : -1, o = R() * TAU, a = r.w / 2 - 8, b = r.d / 2 - 8; for (let i = 0; i <= 44; i++) { const t = i / 44, k = 1 - t * 0.86; P.push([r.cx + cos(o + s * t * TAU * 1.55) * a * k, r.cz + sin(o + s * t * TAU * 1.55) * b * k]); } const E = []; for (let i = 0; i <= 40; i++) E.push([r.cx + cos(i / 40 * TAU) * a, r.cz + sin(i / 40 * TAU) * b]); C.add(S.line(E, 6.6)); C.add(S.line(P, 6.4)); C.add(S.disc(r.cx, r.cz, 11)); } },
  // ---- small and special
  cell: { size: [32, 42, 32, 40], open: true, f(r, R, C) { if (C.soft) { C.add(S.oval(r.cx, r.cz, r.w / 2, r.d / 2)); C.add(S.disc(r.cx + R.range(-6, 6), r.cz + R.range(-6, 6), min(r.w, r.d) * 0.36)); } else { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); for (const s of [-1, 1]) for (const q of [-1, 1]) C.sub(S.rect(r.cx + s * r.w / 2, r.cz + q * r.d / 2, 4, 4)); } } },
  yard: { size: [84, 100, 70, 84], open: true, f(r, R, C) { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2, C.soft ? 18 : 6)); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + R() * 0.8, x = r.cx + cos(a) * r.w * 0.33, z = r.cz + sin(a) * r.d * 0.33; if (C.soft) C.rock(x, z, R.range(2.4, 4.4)); else C.sub(S.rect(x, z, R.range(2, 4.5), R.range(2, 3.5))); } } },
  arena: { size: [92, 104, 82, 92], open: true, f(r, R, C) { if (C.soft || C.temple) C.add(S.oval(r.cx, r.cz, r.w / 2, r.d / 2)); else { C.add(S.rect(r.cx, r.cz, r.w / 2, r.d / 2)); for (const s of [-1, 1]) for (const q of [-1, 1]) C.sub(S.poly(r.cx + s * r.w / 2, r.cz + q * r.d / 2, 15, 4)); } const n = C.soft ? 5 : 8; for (let i = 0; i < n; i++) { const a = (i + 0.5) / n * TAU, x = r.cx + cos(a) * r.w * 0.37, z = r.cz + sin(a) * r.d * 0.37; if (C.soft) C.rock(x, z, 2.6); else C.post(x, z, 2); } } },
};
// what each architecture is made of. soft = curved outlines, rough = how broken they are, links = tunnel / hall / wide odds
export const ARCH = {
  fort:   { soft: false, rough: 0, plans: ['hall', 'keep', 'quarters', 'gallery', 'bastion', 'ramparts', 'foundry', 'yard'], links: [0, 0.65, 0.35] },
  temple: { soft: false, temple: true, rough: 0, plans: ['cross', 'rotunda', 'well', 'procession', 'cloister', 'hall', 'rotunda'], links: [0.25, 0.5, 0.25] },
  hive:   { soft: true, rough: 0.55, plans: ['comb', 'warren', 'ring', 'spiral', 'comb', 'cave', 'chasm'], links: [0.95, 0, 0.05] },
  cave:   { soft: true, rough: 1.7, plans: ['cave', 'canyon', 'warren', 'ring', 'chasm', 'cave', 'yard'], links: [0.85, 0, 0.15] },
};

// ======================================================================= placing rooms and links
const touch = (a, b, m) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;
const rectOf = (r) => [r.minX, r.minZ, r.maxX, r.maxZ];
const settle = (r) => { r.minX = r.cx - r.w / 2; r.maxX = r.cx + r.w / 2; r.minZ = r.cz - r.d / 2; r.maxZ = r.cz + r.d / 2; };
function planFor(r, arch, R, last) {
  if (r.plan0) return r.plan0; const t = r.type, need = r.spec.length || t === 'exit' || t === 'start', side = t === 'loot' || t === 'rest';
  if (t === 'boss') return r.bossKind === 'phantom' ? (R() < 0.5 && !arch.soft ? 'cloister' : 'yard') : 'arena';
  if (r.vault) return arch.soft ? 'spiral' : 'cell'; if (t === 'rest' || (t === 'start' && R() < 0.5)) return 'cell'; if (t === 'loot' && !r.spec.length) return R() < 0.5 ? 'cell' : arch.soft ? 'cave' : arch.temple ? 'rotunda' : 'hall';
  let L = arch.plans.filter(p => p !== last && (!need || PLANS[p].open)); if (!L.length) L = [arch.soft ? 'cave' : 'hall']; return R.pick(L);
}
function placeRooms(rooms, edges, arch, R, sizeK) {
  const done = [], links = []; let last = null, prev = null;
  for (const r of rooms) {
    r.plan = planFor(r, arch, R, last === prev ? last : last); prev = last; last = r.plan; const Z = PLANS[r.plan].size; let k = r.type === 'boss' || r.plan === 'cell' ? 1 : sizeK; if ((r.type === 'loot' || r.type === 'start' || r.type === 'exit') && r.plan !== 'cell') k *= 0.82; if (r.spec.length) k = max(k, 0.9);
    let w = round(R.range(Z[0], Z[1]) * k), d = round(R.range(Z[2], Z[3]) * k); if (r.size0) [w, d] = r.size0; if (PLANS[r.plan].turn && !r.size0 && R() < 0.5) [w, d] = [d, w]; r.w = w; r.d = d;
    if (r.parent === undefined) { r.cx = r.cz = 0; settle(r); done.push(r); continue; }
    const p = rooms[r.parent], d0 = [Math.sign(r.gx - p.gx), Math.sign(r.gz - p.gz)], dirs = [d0, [d0[1], d0[0]], [-d0[1], -d0[0]]], boss = r.type === 'boss' || p.type === 'boss'; let ok = false;
    for (let di = 0; di < 3 && !ok; di++) {
      const [ux, uz] = dirs[di]; if (p.used && p.used.some(q => q[0] === ux && q[1] === uz)) continue; if ((PLANS[r.plan].turn && R() < 0.75 || r.size0) && (ux !== 0) !== (r.w >= r.d)) { [r.w, r.d] = [r.d, r.w]; }
      const roll = R(), T = arch.links, kind = boss ? 'hall' : r.nbrs.length === 1 && (r.type === 'loot' || r.type === 'rest') ? (T[0] > 0.5 ? 'tunnel' : 'hall') : roll < T[0] ? 'tunnel' : roll < T[0] + T[1] ? 'hall' : 'wide';
      const g0 = kind === 'wide' ? R.range(6, 9) : kind === 'hall' ? R.range(12, 24) : R.range(20, 36), wd = kind === 'wide' ? R.range(20, 30) : kind === 'hall' ? R.range(12, 15) : R.range(11, 14);
      const pl = ux ? p.d : p.w, rl = ux ? r.d : r.w, slack = max(0, (pl + rl) / 2 - wd - 16), lat0 = R.range(-1, 1) * slack * (kind === 'tunnel' ? 0.8 : 0.5);
      for (let t = 0; t < 14 && !ok; t++) {
        const g = g0 + floor(t / 2) * 7, lat = t % 2 ? -lat0 : lat0; r.cx = round(p.cx + ux * (p.w / 2 + r.w / 2 + g) + (ux ? 0 : lat)); r.cz = round(p.cz + uz * (p.d / 2 + r.d / 2 + g) + (uz ? 0 : lat)); settle(r);
        const bb = rectOf(r); if (done.some(q => touch(bb, rectOf(q), q === p ? 4 : 9)) || links.some(l => touch(bb, l.box, 5))) continue;
        const l = linkOf(p, r, ux, uz, kind, wd, R, false); if (!l || done.some(q => q !== p && touch(l.box, rectOf(q), 5)) || links.some(q => touch(l.box, q.box, 3))) continue;
        ok = true; links.push(l); (p.used || (p.used = [])).push([ux, uz]); (r.used || (r.used = [])).push([-ux, -uz]);
      }
    }
    if (!ok) return null; done.push(r);
  }
  for (const e of edges.slice()) if (e[2]) {   // loops: only where a straight cut is free
    const a = rooms[e[0]], b = rooms[e[1]], zx = min(a.maxZ, b.maxZ) - max(a.minZ, b.minZ), xz = min(a.maxX, b.maxX) - max(a.minX, b.minX); let l = null;
    if (zx > 26) { const s = b.cx > a.cx ? 1 : -1, g = s > 0 ? b.minX - a.maxX : a.minX - b.maxX; if (g > 5 && g < 90) l = linkOf(a, b, s, 0, arch.links[0] > 0.5 ? 'tunnel' : 'hall', 12, R, true); } else if (xz > 26) { const s = b.cz > a.cz ? 1 : -1, g = s > 0 ? b.minZ - a.maxZ : a.minZ - b.maxZ; if (g > 5 && g < 90) l = linkOf(a, b, 0, s, arch.links[0] > 0.5 ? 'tunnel' : 'hall', 12, R, true); }
    if (l && !rooms.some(q => q !== a && q !== b && touch(l.box, rectOf(q), 5)) && !links.some(q => touch(l.box, q.box, 4))) { l.loop = true; links.push(l); } else { a.nbrs = a.nbrs.filter(i => i !== b.id); b.nbrs = b.nbrs.filter(i => i !== a.id); edges.splice(edges.indexOf(e), 1); }
  }
  return links;
}
function linkOf(a, b, ux, uz, kind, w, R, loop) {
  const X = ux !== 0, s = X ? ux : uz, m = w / 2 + 5, A = X ? [a.minZ + m, a.maxZ - m] : [a.minX + m, a.maxX - m], B = X ? [b.minZ + m, b.maxZ - m] : [b.minX + m, b.maxX - m], u0 = X ? (s > 0 ? a.maxX : a.minX) : (s > 0 ? a.maxZ : a.minZ), u1 = X ? (s > 0 ? b.minX : b.maxX) : (s > 0 ? b.minZ : b.maxZ), gap = abs(u1 - u0);
  const lo = max(A[0], B[0]), hi = min(A[1], B[1]); let va, vb; if (A[1] < A[0] || B[1] < B[0]) return null;
  if (kind === 'tunnel' && !loop) { va = R.range(A[0], A[1]); vb = R.range(B[0], B[1]); const c = clamp(vb - va, -gap * 1.1, gap * 1.1); vb = clamp(va + c, B[0], B[1]); if (abs(vb - va) > gap * 1.5 + 4) { if (hi < lo) return null; va = vb = (lo + hi) / 2; } } else { if (hi < lo) { if (kind === 'wide' || gap < w + 8) return null; va = clamp((lo + hi) / 2, A[0], A[1]); vb = clamp((lo + hi) / 2, B[0], B[1]); } else va = vb = R.range(lo, hi); }
  const pts = [], P = (u, v) => pts.push(X ? [u, v] : [v, u]); let rad = w / 2;
  if (kind === 'tunnel') { const n = max(6, round(gap / 4)), am = (R() < 0.5 ? 1 : -1) * min(9, gap * 0.22), wv = R() < 0.4 ? 2 : 1; rad = []; for (let i = 0; i <= n; i++) { const t = i / n; P(u0 + (u1 - u0) * t, va + (vb - va) * sstep(t) + sin(t * PI * wv) * am * sin(t * PI)); rad.push(w / 2 + sin(t * 9 + va) * 0.8); } }
  else if (abs(va - vb) < 0.1) { P(u0, va); P(u1, vb); } else { const c = (u0 + u1) / 2; P(u0, va); P(c, va); P(c, vb); P(u1, vb); }
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), e = w / 2 + 1, box = [min(...xs) - (X ? 0 : e), min(...zs) - (X ? e : 0), max(...xs) + (X ? 0 : e), max(...zs) + (X ? e : 0)];
  return { a, b, kind, w, rad, pts, box, X, s, pa: { x: X ? u0 : va, z: X ? va : u0, nx: -ux, nz: -uz, w }, pb: { x: X ? u1 : vb, z: X ? vb : u1, nx: ux, nz: uz, w } };
}

// ======================================================================= carving
export function carve({ rooms, edges, archId, rng, seed, sizeK = 1 }) {
  const arch = ARCH[archId], R = rng, links = placeRooms(rooms, edges, arch, R, sizeK); if (!links) return null;
  const s0 = rooms[0], ox = s0.cx, oz = s0.cz; if (ox || oz) return null;
  for (const r of rooms) { r.anchors = []; r.shape = r.plan; } for (const l of links) { l.a.anchors.push(l.pa); l.b.anchors.push(l.pb); }
  const adds = [], subs = [], pits = [];   // [shape, group]
  const n1 = noise2(seed & 0xffff), rough = arch.rough;
  for (const r of rooms) {
    let made = null;
    for (let t = 0; t < 7 && !made; t++) {
      if (t === 5) r.plan = r.shape = 'cell';
      const A = [], B = [], D = [], O = [], sp = [], C = { soft: arch.soft, temple: !!arch.temple, add: (s) => A.push(s), sub: (s) => B.push(s), pit: (s) => D.push(s), bridge: (s) => { O.push(s); (r.bridges || (r.bridges = [])).push(s.bb); }, reopen: (s) => sp.push(s),
        post: (x, z, q) => B.push(arch.temple || arch.soft ? S.disc(x, z, q) : S.rect(x, z, q, q)), rock: (x, z, q) => { B.push(S.disc(x, z, q)); B.push(S.disc(x + q * 0.7, z + q * 0.4, q * 0.72)); }, wall: (a, b, c, d, w) => { if (hypot(c - a, d - b) > 2) B.push(S.slab(a, b, c, d, w)); }, butt: (x, z, X) => B.push(X ? S.rect(x, z, 1.1, 1.8) : S.rect(x, z, 1.8, 1.1)) };
      r.bridges = null; PLANS[r.plan].f(r, R, C);
      const val = (x, z) => { let v = -1e9; for (const s of A) v = max(v, s.f(x, z)); for (const s of B) v = min(v, -s.f(x, z)); return v; };
      for (const a of r.anchors) { const h = a.w / 2, lim = (a.nx ? r.w : r.d) * 0.62; let L = 3; while (L < lim && val(a.x + a.nx * L, a.z + a.nz * L) < min(h - 0.5, 5)) L += 1.5; L += 2; const mx = a.x + a.nx * (L / 2 - 1), mz = a.z + a.nz * (L / 2 - 1); sp.push(arch.soft ? S.line([[a.x - a.nx * 2, a.z - a.nz * 2], [a.x + a.nx * L, a.z + a.nz * L]], h) : S.rect(mx, mz, a.nx ? L / 2 + 1 : h, a.nz ? L / 2 + 1 : h)); }
      const pv = (x, z) => { let v = -1e9; for (const s of D) v = max(v, s.f(x, z)); for (const s of O) v = min(v, -s.f(x, z)); for (const s of sp) v = min(v, -s.f(x, z) - 0.5); return v; }, full = (x, z) => { let v = val(x, z); for (const s of sp) v = max(v, s.f(x, z)); return v; };
      // local check: all doorways join up for a wide mech
      const G = 2, W = ceil(r.w / G) + 1, H = ceil(r.d / G) + 1, seen = new Uint8Array(W * H), need = 2.6 + rough * 0.6, free = (i, j) => { const x = r.minX + i * G, z = r.minZ + j * G; return full(x, z) > need && pv(x, z) < -2.4; }, at = (a) => clamp(round((a.x + a.nx * 5 - r.minX) / G), 0, W - 1) + W * clamp(round((a.z + a.nz * 5 - r.minZ) / G), 0, H - 1);
      const q = r.anchors.length ? [at(r.anchors[0])] : [round(W / 2) + W * round(H / 2)]; seen[q[0]] = 1; let n = 0; while (q.length) { const c = q.pop(), i = c % W, j = (c / W) | 0; n++; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const x = i + a, z = j + b, k = z * W + x; if (x < 0 || z < 0 || x >= W || z >= H || seen[k]) continue; if (free(x, z)) { seen[k] = 1; q.push(k); } } }
      if (r.anchors.every(a => seen[at(a)]) && n * G * G > min(r.w * r.d * 0.16, 420)) made = { A, B, D, O, sp };
    }
    if (!made) return null; for (const s of made.A) adds.push(s); for (const s of made.B) subs.push(s); for (const s of made.D) pits.push([s, made]); r.cut = made;
  }
  // ---- the field
  let X0 = 1e9, Z0 = 1e9, X1 = -1e9, Z1 = -1e9; for (const r of rooms) { X0 = min(X0, r.minX); Z0 = min(Z0, r.minZ); X1 = max(X1, r.maxX); Z1 = max(Z1, r.maxZ); } for (const l of links) { X0 = min(X0, l.box[0]); Z0 = min(Z0, l.box[1]); X1 = max(X1, l.box[2]); Z1 = max(Z1, l.box[3]); }
  X0 = floor(X0) - 16; Z0 = floor(Z0) - 16; const W = ceil(X1) + 16 - X0 + 1, H = ceil(Z1) + 16 - Z0 + 1; if (W * H > 900000) return null;
  const F = new Float32Array(W * H).fill(-9), P = new Float32Array(W * H).fill(-9);
  const stamp = (s, fn, m = 3) => { const i0 = max(0, floor(s.bb[0] - m - X0)), i1 = min(W - 1, ceil(s.bb[2] + m - X0)), j0 = max(0, floor(s.bb[1] - m - Z0)), j1 = min(H - 1, ceil(s.bb[3] + m - Z0)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * W + i; fn(k, s.f(i + X0, j + Z0)); } };
  const K = arch.soft ? 5 : 0, union = (k, v) => { const a = F[k]; if (!K) { if (v > a) F[k] = v; return; } const h = max(K - abs(a - v), 0) / K; F[k] = max(a, v) + (a > -8.5 ? h * h * K * 0.25 : 0); };
  for (const s of adds) stamp(s, union); for (const l of links) { l.shape = arch.soft || l.kind === 'tunnel' ? S.line(l.pts, l.rad) : null; if (l.shape) stamp(l.shape, union); else for (let i = 0; i + 1 < l.pts.length; i++) { const a = l.pts[i], b = l.pts[i + 1], h = l.w / 2, e = l.pts.length > 2 ? h : 1; stamp(S.rect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, abs(a[0] - b[0]) / 2 + (a[0] === b[0] ? h : e), abs(a[1] - b[1]) / 2 + (a[1] === b[1] ? h : e)), union); } }
  for (const s of subs) stamp(s, (k, v) => { if (-v < F[k]) F[k] = -v; }); for (const r of rooms) for (const s of r.cut.sp) stamp(s, union);
  if (rough) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, v = F[k]; if (v > -5 && v < 5) { const x = i + X0, z = j + Z0; F[k] = v + rough * (0.75 * n1(x * 0.13, z * 0.13) + 0.45 * n1(x * 0.31 + 9, z * 0.31)); } }
  for (let i = 0; i < W; i++) for (const j of [0, 1, H - 2, H - 1]) F[j * W + i] = -9; for (let j = 0; j < H; j++) for (const i of [0, 1, W - 2, W - 1]) F[j * W + i] = -9;
  for (const [s, m] of pits) stamp(s, (k, v) => { if (v > P[k]) P[k] = v; }); for (const r of rooms) if (r.cut.D.length) { for (const s of r.cut.O) stamp(s, (k, v) => { if (-v < P[k]) P[k] = -v; }); for (const s of r.cut.sp) stamp(s, (k, v) => { if (-v - 0.5 < P[k]) P[k] = -v - 0.5; }); }
  if (rough) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; if (P[k] > -4) P[k] += rough * 0.5 * n1(i * 0.3, j * 0.3); }
  for (let k = 0; k < P.length; k++) if (P[k] > -4 && F[k] < P[k] + 1.6) P[k] = min(P[k], F[k] - 1.6);   // a lip of floor always runs along the wall
  const D = distance(F, W, H), Q = pits.length ? distance(P, W, H) : null;
  const samp = (A, x, z) => { let u = x - X0, v = z - Z0; if (u < 0) u = 0; else if (u > W - 1.001) u = W - 1.001; if (v < 0) v = 0; else if (v > H - 1.001) v = H - 1.001; const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * W + i; return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + W] * (1 - a) + A[k + W + 1] * a) * b; };
  return { arch, archId, links, X0, Z0, W, H, F, D, Q, seed,
    sd: (x, z) => samp(D, x, z),                      // distance to the nearest wall (negative inside the mass)
    pd: Q ? (x, z) => -samp(Q, x, z) : () => 1e3,     // distance to the nearest pit edge (negative over a pit)
    loops: outline(F, W, H, X0, Z0, arch.soft), pits: Q ? outline(P, W, H, X0, Z0, arch.soft) : [],
    bounds: { minX: X0 + 8, maxX: X0 + W - 9, minZ: Z0 + 8, maxZ: Z0 + H - 9 } };
}
// signed distance from the zero line of A (two chamfer sweeps each way)
function distance(A, W, H) {
  const D = new Float32Array(W * H), B = 60, r2 = Math.SQRT2; for (let k = 0; k < D.length; k++) D[k] = B;
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i, a = A[k]; let m = B; for (const o of [1, -1, W, -W]) { const b = A[k + o]; if ((a > 0) !== (b > 0)) m = min(m, abs(a) / (abs(a) + abs(b) || 1)); } if (m < B) D[k] = m; }
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; D[k] = min(D[k], D[k - 1] + 1, D[k - W] + 1, D[k - W - 1] + r2, D[k - W + 1] + r2); }
  for (let j = H - 2; j > 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; D[k] = min(D[k], D[k + 1] + 1, D[k + W] + 1, D[k + W + 1] + r2, D[k + W - 1] + r2); }
  for (let k = 0; k < D.length; k++) if (A[k] <= 0) D[k] = -D[k]; return D;
}
// zero line as closed loops [[x, z] ...] with the open side on the left; .hole = the loop surrounds solid mass
function outline(A, W, H, X0, Z0, soft) {
  const nx = new Map(), key = (i, j, v) => (j * W + i) * 2 + v, pt = new Map(), P = (i, j, v) => { const k = key(i, j, v); if (!pt.has(k)) { const a = A[j * W + i], b = v ? A[(j + 1) * W + i] : A[j * W + i + 1], t = clamp(a / (a - b), 0.02, 0.98); pt.set(k, v ? [X0 + i, Z0 + j + t] : [X0 + i + t, Z0 + j]); } return k; };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const a = A[j * W + i] > 0, b = A[j * W + i + 1] > 0, c = A[(j + 1) * W + i + 1] > 0, d = A[(j + 1) * W + i] > 0, n = a + b * 2 + c * 4 + d * 8; if (!n || n === 15) continue;
    const T = () => P(i, j, 0), Rr = () => P(i + 1, j, 1), Bm = () => P(i, j + 1, 0), Lf = () => P(i, j, 1), go = (p, q) => nx.set(p, q);
    switch (n) { case 1: go(T(), Lf()); break; case 2: go(Rr(), T()); break; case 3: go(Rr(), Lf()); break; case 4: go(Bm(), Rr()); break; case 5: go(T(), Rr()); go(Bm(), Lf()); break; case 6: go(Bm(), T()); break; case 7: go(Bm(), Lf()); break; case 8: go(Lf(), Bm()); break; case 9: go(T(), Bm()); break; case 10: go(Rr(), Bm()); go(Lf(), T()); break; case 11: go(Rr(), Bm()); break; case 12: go(Lf(), Rr()); break; case 13: go(T(), Rr()); break; case 14: go(Lf(), T()); break; }
  }
  const out = []; while (nx.size) { const s = nx.keys().next().value; let k = s; const L = []; while (nx.has(k)) { L.push(pt.get(k)); const n = nx.get(k); nx.delete(k); k = n; } if (L.length < 6) continue; let ar = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; ar += p[0] * q[1] - q[0] * p[1]; } if (abs(ar) < 5) continue; const Q = thin(L, soft ? 0.22 : 0.07, soft ? 3.6 : 9); if (Q.length < 3) continue; Q.area = abs(ar) / 2; Q.hole = ar > 0; out.push(Q); }
  // the biggest loop bounds open ground: its winding tells which sign means that
  let big = out[0]; for (const l of out) if (l.area > big.area) big = l; if (big && big.hole) for (const l of out) l.hole = !l.hole; return out;
}
function thin(L, eps, long) {
  const n = L.length, keep = new Uint8Array(n); let far = 0, fd = 0; for (let i = 1; i < n; i++) { const d = hypot(L[i][0] - L[0][0], L[i][1] - L[0][1]); if (d > fd) { fd = d; far = i; } } keep[0] = keep[far] = 1;
  const st = [[0, far], [far, n]]; while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const p = L[a], q = L[b % n], dx = q[0] - p[0], dz = q[1] - p[1], l = hypot(dx, dz) || 1; let m = 0, mi = -1; for (let i = a + 1; i < b; i++) { const d = abs((L[i][0] - p[0]) * dz - (L[i][1] - p[1]) * dx) / l; if (d > m) { m = d; mi = i; } } if (m > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); } }
  const K = L.filter((_, i) => keep[i]), out = []; for (let i = 0; i < K.length; i++) { const a = K[i], b = K[(i + 1) % K.length], l = hypot(b[0] - a[0], b[1] - a[1]); if (l < 0.35 && K.length > 6) continue; out.push(a); const c = floor(l / long); for (let j = 1; j <= c; j++) out.push([a[0] + (b[0] - a[0]) * j / (c + 1), a[1] + (b[1] - a[1]) * j / (c + 1)]); } return out;
}
