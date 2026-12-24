// Sculpting kit: small set of shape generators (lofts, curved shells, horns, beveled plates) baked into one vertex-coloured mesh per
// moving part. Each vertex carries colour, a metal amount and soft baked shading, so a whole mech needs only two materials.
import * as THREE from 'three';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// A prim is a triangle soup: p = positions, k = colour slot per triangle (0 face, 1 trim, 2 inside), n = creased normals
class Prim {
  constructor() { this.p = []; this.k = []; this.n = null; }
  tri(a, b, c, k = 0) { const n = cross(sub(b, a), sub(c, a)); if (dot(n, n) < 1e-14) return; this.p.push(a, b, c); this.k.push(k); }
  quad(a, b, c, d, k = 0) { this.tri(a, b, c, k); this.tri(a, c, d, k); }
  outward() { let v = 0; const p = this.p; for (let i = 0; i < p.length; i += 3) v += dot(p[i], cross(p[i + 1], p[i + 2])); if (v < 0) for (let i = 0; i < p.length; i += 3) { const t = p[i + 1]; p[i + 1] = p[i + 2]; p[i + 2] = t; } return this; }
  crease(deg = 36) {
    const p = this.p, cosA = Math.cos(deg * Math.PI / 180), fn = [], at = new Map(), key = (v) => Math.round(v[0] * 2e3) + '_' + Math.round(v[1] * 2e3) + '_' + Math.round(v[2] * 2e3);
    for (let i = 0; i < p.length; i += 3) { const c = cross(sub(p[i + 1], p[i]), sub(p[i + 2], p[i])); fn.push({ c, n: norm(c) }); for (let j = 0; j < 3; j++) { const q = key(p[i + j]); let l = at.get(q); if (!l) at.set(q, l = []); l.push(i / 3); } }
    this.n = p.map((v, i) => { const f = fn[(i / 3) | 0]; let x = 0, y = 0, z = 0; for (const o of at.get(key(v))) { const g = fn[o]; if (dot(g.n, f.n) >= cosA) { x += g.c[0]; y += g.c[1]; z += g.c[2]; } } return norm([x, y, z]); });
    return this;
  }
}

// loft: stacked sections along Y. Section = [y, halfWidth, halfDepth, zOffset, chamfer 0..1, frontKeel, slot, xOffset]
export function loft(secs, deg) {
  const P = new Prim(), rings = secs.map(([y, w, d, z = 0, c = 0.4, k = 0, , x = 0]) => { const e = 1 - c; return [[w, y, z - d * e], [w, y, z + d * e], [w * e, y, z + d], [0, y, z + d + k], [-w * e, y, z + d], [-w, y, z + d * e], [-w, y, z - d * e], [-w * e, y, z - d], [0, y, z - d], [w * e, y, z - d]].map(q => [q[0] + x, q[1], q[2]]); });
  const N = 10;
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < N; j++) { const a = rings[i], b = rings[i + 1], q = (j + 1) % N; P.quad(a[j], b[j], b[q], a[q], secs[i][6] || 0); }
  for (const [r, s] of [[rings[0], secs[0]], [rings[rings.length - 1], secs[secs.length - 1]]]) { const c = [s[7] || 0, s[0], s[3] || 0], top = r !== rings[0]; for (let j = 0; j < N; j++) { const q = (j + 1) % N; top ? P.tri(c, r[q], r[j], s[6] || 0) : P.tri(c, r[j], r[q], s[6] || 0); } }
  return P.outward().crease(deg);
}
// tube: rings along a path. Point = [x, y, z, radius]; flat squashes it sideways into a blade. slots(i) colours each segment
export function tube(path, seg = 7, flat = 1, slots) {
  const P = new Prim(), rings = [];
  for (let i = 0; i < path.length; i++) {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], t = norm(sub(b, a));
    const ref = Math.abs(t[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], v = norm(cross(t, ref)), u = cross(v, t), r = path[i][3], ring = [];
    for (let j = 0; j < seg; j++) { const w = j / seg * Math.PI * 2, c = Math.cos(w) * r * flat, s = Math.sin(w) * r; ring.push([path[i][0] + u[0] * c + v[0] * s, path[i][1] + u[1] * c + v[1] * s, path[i][2] + u[2] * c + v[2] * s]); }
    rings.push(ring);
  }
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) { const q = (j + 1) % seg; P.quad(rings[i][j], rings[i][q], rings[i + 1][q], rings[i + 1][j], slots ? slots(i) : 0); }
  const L = path.length - 1; for (let j = 0; j < seg; j++) { const q = (j + 1) % seg; P.tri(path[0].slice(0, 3), rings[0][q], rings[0][j], slots ? slots(0) : 0); P.tri(path[L].slice(0, 3), rings[L][j], rings[L][q], slots ? slots(L - 1) : 0); }
  return P.outward().crease(seg < 6 ? 30 : 62);
}
// lathe: [radius, y, slot] profile turned around Y
export function lathe(prof, seg = 12, deg = 40) {
  const P = new Prim(), at = (q, j) => { const a = j / seg * Math.PI * 2; return [Math.cos(a) * q[0], q[1], Math.sin(a) * q[0]]; };
  for (let i = 0; i + 1 < prof.length; i++) for (let j = 0; j < seg; j++) P.quad(at(prof[i], j), at(prof[i + 1], j), at(prof[i + 1], j + 1), at(prof[i], j + 1), prof[i][2] || 0);
  return P.outward().crease(deg);
}
export function ring(R, r, seg = 20, tub = 5, arc = 1, slotOf) {
  const P = new Prim(), at = (i, j) => { const a = i / seg * Math.PI * 2 * arc, b = j / tub * Math.PI * 2, q = R + Math.cos(b) * r; return [Math.cos(a) * q, Math.sin(a) * q, Math.sin(b) * r]; };
  for (let i = 0; i < seg; i++) for (let j = 0; j < tub; j++) P.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), slotOf ? slotOf(i) : 0);
  return P.outward().crease(75);
}
// plate: a flat outline [x,y] given thickness and a bevel; the bevel and sides take the trim colour
export function plate(pts, depth = 0.08, bevel = 0.04) {
  const area = pts.reduce((s, a, i) => { const b = pts[(i + 1) % pts.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0); if (area < 0) pts = pts.slice().reverse();
  const P = new Prim(), n = pts.length, inn = pts.map((p, i) => {
    const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], e1 = norm([p[0] - a[0], p[1] - a[1], 0]), e2 = norm([b[0] - p[0], b[1] - p[1], 0]), m = norm([-e1[1] - e2[1], e1[0] + e2[0], 0]), k = Math.min(2.2, 1 / Math.max(0.3, -m[0] * e1[1] + m[1] * e1[0]));
    return [p[0] + m[0] * bevel * k, p[1] + m[1] * bevel * k];
  });
  const h = depth / 2, tris = THREE.ShapeUtils.triangulateShape(inn.map(p => new THREE.Vector2(p[0], p[1])), []), v = (p, z) => [p[0], p[1], z];
  for (const [a, b, c] of tris) { P.tri(v(inn[a], h), v(inn[b], h), v(inn[c], h), 0); P.tri(v(inn[a], -h), v(inn[c], -h), v(inn[b], -h), 0); }
  const e = Math.max(0, h - bevel * 0.8);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.quad(v(pts[i], e), v(pts[j], e), v(inn[j], h), v(inn[i], h), 1); P.quad(v(pts[j], -e), v(pts[i], -e), v(inn[i], -h), v(inn[j], -h), 1); if (e > 0) P.quad(v(pts[i], -e), v(pts[j], -e), v(pts[j], e), v(pts[i], e), 1); }
  return P.crease(20);
}
// shell: curved sheet with thickness. fn(u,v) gives the outer surface; trim = border width drawn in the trim colour (raised a little)
export function shell(fn, nu, nv, th = 0.08, trim = 0.08, o = {}) {
  const P = new Prim(), c = o.c || [0, 0, 0], sides = o.sides || 'lrtb';
  const stops = (n, a, b) => { const l = [0]; if (a) l.push(trim); for (let i = 1; i < n; i++) l.push((a ? trim : 0) + (1 - (a ? trim : 0) - (b ? trim : 0)) * i / n); if (b) l.push(1 - trim); l.push(1); return l; };
  const T = trim > 0, L = T && sides.includes('l'), R = T && sides.includes('r'), tT = T && sides.includes('t'), tB = T && sides.includes('b');
  const U = stops(nu, L, R), W = stops(nv, tT, tB), E = 1e-3;
  const pt = (u, v) => fn(u, v), nor = (u, v) => { const u0 = Math.max(0, u - E), u1 = Math.min(1, u + E), v0 = Math.max(0, v - E), v1 = Math.min(1, v + E); let n = norm(cross(sub(pt(u1, v), pt(u0, v)), sub(pt(u, v1), pt(u, v0)))); if (dot(n, sub(pt(u, v), c)) < 0) n = [-n[0], -n[1], -n[2]]; return n; };
  const G = U.map(u => W.map(v => { const p = pt(u, v), n = nor(u, v), q = (k) => [p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k]; return { o: p, r: q(th * 0.45), i: q(-th), n }; }));
  const face = (a, b, d, e, k, ref) => { const n = cross(sub(b, a), sub(d, a)), m = cross(sub(d, a), sub(e, a)); if (dot([n[0] + m[0], n[1] + m[1], n[2] + m[2]], ref) < 0) P.quad(a, e, d, b, k); else P.quad(a, b, d, e, k); };
  const nU = U.length - 1, nW = W.length - 1;
  const isT = (i, j) => (L && i === 0) || (R && i === nU - 1) || (tT && j === 0) || (tB && j === nW - 1);
  for (let i = 0; i < nU; i++) for (let j = 0; j < nW; j++) {
    const a = G[i][j], b = G[i + 1][j], d = G[i + 1][j + 1], e = G[i][j + 1], t = isT(i, j), k = t ? 'r' : 'o';
    face(a[k], b[k], d[k], e[k], t ? 1 : 0, a.n); face(a.i, b.i, d.i, e.i, 2, [-a.n[0], -a.n[1], -a.n[2]]);
    if (t) for (const [x, y, p, q] of [[i + 1, j, b, d], [i - 1, j, a, e], [i, j + 1, e, d], [i, j - 1, a, b]]) {   // step down from raised trim to the face
      if (x < 0 || y < 0 || x >= nU || y >= nW || isT(x, y)) continue; const m = G[x][y], m2 = G[x + 1][y + 1], cc = [(m.o[0] + m2.o[0]) / 2, (m.o[1] + m2.o[1]) / 2, (m.o[2] + m2.o[2]) / 2]; face(p.o, q.o, q.r, p.r, 1, sub(cc, p.o));
    }
  }
  const edge = (p, q, inn, t) => { const k = t ? 'r' : 'o'; face(p[k], q[k], q.i, p.i, t ? 1 : o.edge || 0, sub(p.o, inn.o)); };
  for (let i = 0; i < nU; i++) { edge(G[i][0], G[i + 1][0], G[i][1], isT(i, 0)); edge(G[i][nW], G[i + 1][nW], G[i][nW - 1], isT(i, nW - 1)); }
  for (let j = 0; j < nW; j++) { edge(G[0][j], G[0][j + 1], G[1][j], isT(0, j)); edge(G[nU][j], G[nU][j + 1], G[nU - 1][j], isT(nU - 1, j)); }
  return P.crease(o.deg || 40);
}
export const gem = (r, h = r * 1.6, seg = 6) => lathe([[0, -h], [r, -h * 0.1], [r * 0.7, h * 0.45], [0, h]], seg, 10);
export const ball = (r, seg = 9) => lathe([0, 1, 2, 3, 4, 5, 6].map(i => { const a = -Math.PI / 2 + i / 6 * Math.PI; return [Math.max(0, Math.cos(a)) * r, Math.sin(a) * r]; }), seg, 70);
export const bar = (w, h, d, b = 0.12) => loft([[-h / 2, w / 2 * (1 - b), d / 2 * (1 - b), 0, 0.12], [-h / 2 + Math.min(w, d) * b / 2, w / 2, d / 2, 0, 0.12], [h / 2 - Math.min(w, d) * b / 2, w / 2, d / 2, 0, 0.12], [h / 2, w / 2 * (1 - b), d / 2 * (1 - b), 0, 0.12]]);

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _n = new THREE.Matrix3(), FLIP = new THREE.Matrix4().makeScale(-1, 1, 1);
const colC = new Map(); const lin = (h) => { let c = colC.get(h); if (!c) { const k = new THREE.Color(h); colC.set(h, c = [k.r, k.g, k.b]); } return c; };

// Collects prims for one moving part. Mirror: set .side = -1 and author everything for the +x side.
export class Baker {
  constructor() { this.side = 1; this.b = { armor: { p: [], n: [], c: [], m: [] }, lit: { p: [], n: [], c: [], m: [] }, rune: { p: [], n: [], c: [], m: [] } }; }
  _add(b, prim, pal, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    const flip = this.side < 0; _s.set(...(Array.isArray(s) ? s : [s, s, s]));
    _m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s); if (flip) _m.premultiply(FLIP); _n.getNormalMatrix(_m);
    const neg = _m.determinant() < 0, P = prim.p, N = prim.n;
    for (let i = 0; i < P.length; i += 3) {
      const [hex, met] = pal[prim.k[i / 3]] || pal[0], c = lin(hex);
      for (const j of neg ? [0, 2, 1] : [0, 1, 2]) { _v.set(...P[i + j]).applyMatrix4(_m); b.p.push(_v.x, _v.y, _v.z); _v.set(...N[i + j]).applyMatrix3(_n).normalize(); b.n.push(_v.x, _v.y, _v.z); b.c.push(c[0], c[1], c[2]); b.m.push(met); }
    }
    return this;
  }
  a(prim, pal, ...t) { return this._add(this.b.armor, prim, pal, ...t); }              // armour / cloth / leather
  g(prim, hex, ...t) { return this._add(this.b.lit, prim, [[hex, 0]], ...t); }          // self-lit
  r(prim, ...t) { return this._add(this.b.rune, prim, [[0xffffff, 0]], ...t); }         // accent inlay (flares with overdrive)
  both(fn) { const s = this.side; fn(1); this.side = -s; fn(-1); this.side = s; return this; }
  finish() {
    const out = {}; shade(this.b.armor);
    for (const k in this.b) {
      const b = this.b[k]; if (!b.p.length) continue; const n = b.p.length / 3, u = new Float32Array(n * 2);
      for (let i = 0; i < n; i += 3) { let ax = 0, ay = 0, az = 0; for (let j = i; j < i + 3; j++) { ax += b.n[j * 3]; ay += b.n[j * 3 + 1]; az += b.n[j * 3 + 2]; } ax = Math.abs(ax); ay = Math.abs(ay); az = Math.abs(az); for (let j = i; j < i + 3; j++) { const x = b.p[j * 3], y = b.p[j * 3 + 1], z = b.p[j * 3 + 2]; u[j * 2] = (ax > ay && ax > az ? z : x) * 0.42; u[j * 2 + 1] = (ay >= ax && ay >= az ? z : y) * 0.42; } }
      const g = new THREE.BufferGeometry(); const f = (a, s) => new THREE.BufferAttribute(new Float32Array(a), s);
      g.setAttribute('position', f(b.p, 3)); g.setAttribute('normal', f(b.n, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setAttribute('color', f(b.c, 3)); if (k === 'armor') g.setAttribute('aMet', f(b.m, 1));
      g.computeBoundingSphere(); out[k] = g;
    }
    return out;
  }
}
// soft occlusion: mark which cells hold surface, then darken vertices whose outward side is crowded (joints, under plates)
function shade(b) {
  const C = 0.16, occ = new Set(), K = (x, y, z) => (Math.floor(x / C) + 200) * 160000 + (Math.floor(y / C) + 200) * 400 + Math.floor(z / C) + 200, p = b.p, n = b.n;
  for (let i = 0; i < p.length; i += 9) {
    const L = Math.max(Math.hypot(p[i] - p[i + 3], p[i + 1] - p[i + 4], p[i + 2] - p[i + 5]), Math.hypot(p[i] - p[i + 6], p[i + 1] - p[i + 7], p[i + 2] - p[i + 8])), s = Math.min(8, Math.ceil(L / C) + 1);
    for (let a = 0; a <= s; a++) for (let c = 0; c <= s - a; c++) { const u = a / s, v = c / s, w = 1 - u - v; occ.add(K(p[i] * w + p[i + 3] * u + p[i + 6] * v, p[i + 1] * w + p[i + 4] * u + p[i + 7] * v, p[i + 2] * w + p[i + 5] * u + p[i + 8] * v)); }
  }
  const dirs = [[0, 0, 0], [0.8, 0, 0], [-0.8, 0, 0], [0, 0.8, 0], [0, -0.8, 0], [0, 0, 0.8], [0, 0, -0.8]];
  for (let i = 0; i < p.length; i += 3) {
    let h = 0; for (const d of dirs) { const v = norm([n[i] + d[0], n[i + 1] + d[1], n[i + 2] + d[2]]); for (let k = 0; k < 3; k++) { const r = C * (1.7 + k * 1.3); if (occ.has(K(p[i] + v[0] * r, p[i + 1] + v[1] * r, p[i + 2] + v[2] * r))) { h += 1 - k * 0.28; break; } } }
    const f = 1 - 0.62 * Math.min(1, h / dirs.length * 1.15); b.c[i] *= f; b.c[i + 1] *= f; b.c[i + 2] *= f;
  }
}
