// Geometry batches: many small shapes merged into one mesh with vertex colours.
import * as THREE from 'three';

// ---------------------------------------------------------------------------------------------
// Merged geometry batch (indexed boxes with vertex colours, no bottom face)
const FACES = [
  { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];
export class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; this.e = []; }   // e: [vertex, distance below the top edge] on upright faces, for wear along edges
  box(cx, cy, cz, sx, sy, sz, col, rot = 0) {
    if (sx <= 0 || sy <= 0 || sz <= 0) return;
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const cs = Math.cos(rot), sn = Math.sin(rot);
    for (const f of FACES) {
      const nx = f.n[0] * cs + f.n[2] * sn, nz = -f.n[0] * sn + f.n[2] * cs;
      for (const q of f.v) {
        const lx = q[0] * hx, lz = q[2] * hz;
        this.p.push(cx + lx * cs + lz * sn, cy + q[1] * hy, cz - lx * sn + lz * cs);
        this.n.push(nx, f.n[1], nz);
        this.c.push(col[0], col[1], col[2]);
        if (!f.n[1] && sy > 0.6) this.e.push(this.p.length / 3 - 1, hy - q[1] * hy);
      }
      const b = this.v;
      this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
      this.v += 4;
    }
  }
  tri(a, b, c, n, col) { // single triangle, winding fixed to agree with normal n
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) { const t = b; b = c; c = t; }
    for (const q of [a, b, c]) { this.p.push(q[0], q[1], q[2]); this.n.push(n[0], n[1], n[2]); this.c.push(col[0], col[1], col[2]); }
    this.i.push(this.v, this.v + 1, this.v + 2); this.v += 3;
  }
  // tapered prism (rock, spire, crystal, icicle): n sides, base radius r, top radius r*top, leaning by (lx,lz); jag roughens the outline; facet shading baked so it also works in the glow batch
  cone(x, y, z, r, h, n, col, top = 0, lx = 0, lz = 0, jag = 0, shade = 0) {
    const ph = (x * 12.9898 + z * 78.233) % 6.283, B = [], T = [], up = [0, 1, 0];
    for (let i = 0; i < n; i++) {
      const a = ph + i / n * 6.2832, k = 1 + jag * Math.sin(i * 2.4 + ph * 7), k2 = 1 + jag * Math.sin(i * 3.7 + ph * 5), c = Math.cos(a), q = Math.sin(a);
      B.push([x + c * r * k, y, z + q * r * k]); T.push([x + lx + c * r * top * k2, y + h * (1 + jag * 0.3 * Math.sin(i * 1.9 + ph)), z + lz + q * r * top * k2]);
    }
    const tip = [x + lx, y + h * (top > 0.02 ? 1.04 : 1), z + lz], sl = r * (1 - top) / h;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = ph + (i + 0.5) / n * 6.2832, L = Math.hypot(1, sl), nn = [Math.cos(a) / L, sl / L, Math.sin(a) / L];
      const v = 1 + shade * (0.55 * nn[2] - 0.35 * nn[0] + 0.5 * nn[1]) + jag * 0.3 * Math.sin(i * 5.1 + ph), c = [Math.min(1, col[0] * v), Math.min(1, col[1] * v), Math.min(1, col[2] * v)];
      if (top > 0.02) { this.tri(B[i], B[j], T[j], nn, c); this.tri(B[i], T[j], T[i], nn, c); this.tri(T[i], T[j], tip, up, shade ? [Math.min(1, col[0] * (1 + shade)), Math.min(1, col[1] * (1 + shade)), Math.min(1, col[2] * (1 + shade))] : c); }
      else this.tri(B[i], B[j], tip, nn, c);
    }
  }
  // rounded half-ellipsoid (dunes, growths, egg sacs): smooth normals; colour runs from col at the foot to col2 at the crown
  dome(x, y, z, rx, ry, rz, col, col2 = col, seg = 8, rings = 3, up = 0) { // up: 0..1 bends the normals skyward so low mounds blend into the ground
    const b0 = this.v;
    for (let j = 0; j <= rings; j++) { const e = j / rings * Math.PI / 2, ce = Math.cos(e), se = Math.sin(e), m = j === rings ? 1 : seg;
      for (let i = 0; i < m; i++) {
        const a = (i + j * 0.5) / seg * 6.2832; let nx = Math.cos(a) * ce / rx, ny = se / ry, nz = Math.sin(a) * ce / rz, l = Math.hypot(nx, ny, nz) || 1; nx = nx / l * (1 - up); nz = nz / l * (1 - up); ny = ny / l * (1 - up) + up; l = Math.hypot(nx, ny, nz) || 1;
        this.p.push(x + Math.cos(a) * ce * rx, y + se * ry, z + Math.sin(a) * ce * rz); this.n.push(nx / l, ny / l, nz / l);
        this.c.push(col[0] + (col2[0] - col[0]) * se, col[1] + (col2[1] - col[1]) * se, col[2] + (col2[2] - col[2]) * se); this.v++;
      } }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const a = b0 + j * seg + i, b = b0 + j * seg + (i + 1) % seg;
      if (j === rings - 1) this.i.push(a, b0 + rings * seg, b); else { const c = a + seg, d = b + seg; this.i.push(a, c, b, b, c, d); }
    }
  }
  // chain of square struts through pts [[x,y,z,r]...] (ribs, roots, girders at any angle)
  tube(pts, col, col2 = col) {
    const n = pts.length; let prev = null;
    let fat = 0; for (const p of pts) fat = Math.max(fat, p[3]);
    if (fat > 0.26) { // thick ones are round: six sides, shared vertices, smooth normals
      const M = 6; for (let i = 0; i < n; i++) {
        const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
        let sx = -tz, sz = tx; const sl = Math.hypot(sx, sz); if (sl < 0.05) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; } const ux = -sz * ty, uy = sz * tx - sx * tz, uz = sx * ty, k = i / (n - 1), c0 = col[0] + (col2[0] - col[0]) * k, c1 = col[1] + (col2[1] - col[1]) * k, c2 = col[2] + (col2[2] - col[2]) * k;
        for (let m = 0; m < M; m++) { const g = m / M * 6.2832, c = Math.cos(g), q = Math.sin(g), nx = sx * c + ux * q, ny = uy * q, nz = sz * c + uz * q, s = 0.82 + 0.26 * Math.abs(ny > 0 ? ny : 0); this.p.push(p[0] + nx * p[3], p[1] + ny * p[3], p[2] + nz * p[3]); this.n.push(nx, ny, nz); this.c.push(c0 * s, c1 * s, c2 * s); }
        if (i) for (let m = 0; m < M; m++) { const o = this.v + (i - 1) * M, d = (m + 1) % M; this.i.push(o + m, o + M + m, o + d, o + d, o + M + m, o + M + d); }
      }
      this.v += n * M; return;
    }
    for (let i = 0; i < n; i++) {
      const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)]; let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let sx = -tz, sy = 0, sz = tx, sl = Math.hypot(sx, sz); if (sl < 0.05) { sx = 1; sz = 0; sl = 1; } sx /= sl; sz /= sl;
      const ux = sy * tz - sz * ty, uy = sz * tx - sx * tz, uz = sx * ty - sy * tx, r = p[3];
      const q = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([e, f]) => [p[0] + (sx * e + ux * f) * r, p[1] + (sy * e + uy * f) * r, p[2] + (sz * e + uz * f) * r]);
      const N = [[ux, uy, uz], [-sx, -sy, -sz], [-ux, -uy, -uz], [sx, sy, sz]];
      if (prev) { const k = i / (n - 1), c = [col[0] + (col2[0] - col[0]) * k, col[1] + (col2[1] - col[1]) * k, col[2] + (col2[2] - col[2]) * k]; for (let e = 0; e < 4; e++) { const f = (e + 1) % 4; this.tri(prev[e], prev[f], q[f], N[e], c); this.tri(prev[e], q[f], q[e], N[e], c); } }
      prev = q;
    }
  }
  // quad a-b-c-d with a normal and colour per corner, winding fixed to agree with na
  quad(a, b, c, d, na, nb, nc, nd, ca, cb, cc, cd) {
    const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2], fl = (uy * vz - uz * vy) * na[0] + (uz * vx - ux * vz) * na[1] + (ux * vy - uy * vx) * na[2] < 0;
    this.p.push(...a, ...b, ...c, ...d); this.n.push(...na, ...nb, ...nc, ...nd); this.c.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2], cd[0], cd[1], cd[2]);
    const v = this.v, top = Math.max(a[1], b[1], c[1], d[1]); if (Math.abs(na[1]) < 0.5 && top - Math.min(a[1], b[1], c[1], d[1]) > 0.6) this.e.push(v, top - a[1], v + 1, top - b[1], v + 2, top - c[1], v + 3, top - d[1]);
    if (fl) this.i.push(v, v + 2, v + 1, v, v + 3, v + 2); else this.i.push(v, v + 1, v + 2, v, v + 2, v + 3); this.v += 4;
  }
  // upright drum with smooth sides and a flat lid
  drum(x, y, z, r, h, col, lid = col, seg = 10, r2 = r) {
    const v = this.v; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); this.p.push(x + c * r, y, z + s * r, x + c * r2, y + h, z + s * r2); this.n.push(c, 0, s, c, 0, s); this.c.push(col[0] * 0.8, col[1] * 0.8, col[2] * 0.8, col[0], col[1], col[2]); }
    for (let i = 0; i < seg; i++) { const q = v + i * 2; this.i.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); } this.v += (seg + 1) * 2;
    const t = this.v; this.p.push(x, y + h, z); this.n.push(0, 1, 0); this.c.push(lid[0], lid[1], lid[2]); for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832; this.p.push(x + Math.cos(a) * r2, y + h, z + Math.sin(a) * r2); this.n.push(0, 1, 0); this.c.push(lid[0], lid[1], lid[2]); }
    for (let i = 0; i < seg; i++) this.i.push(t, t + i + 2, t + i + 1); this.v += seg + 2;
  }
  // flat ring or disc on the ground
  disc(x, y, z, r0, r1, col, col2 = col, seg = 20, sx = 1, sz = 1) {
    const v = this.v; for (let i = 0; i <= seg; i++) { const a = i / seg * 6.2832, c = Math.cos(a), s = Math.sin(a); this.p.push(x + c * r0 * sx, y, z + s * r0 * sz, x + c * r1 * sx, y, z + s * r1 * sz); this.n.push(0, 1, 0, 0, 1, 0); this.c.push(col[0], col[1], col[2], col2[0], col2[1], col2[2]); }
    for (let i = 0; i < seg; i++) { const q = v + i * 2; this.i.push(q, q + 2, q + 1, q + 2, q + 3, q + 1); } this.v += (seg + 1) * 2;
  }
  mesh(mat) {
    if (!this.v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    if (this.e.length) { const t = new Float32Array(this.v), e = this.e; for (let i = 0; i < e.length; i += 2) t[e[i]] = 6 - e[i + 1]; g.setAttribute('aT', new THREE.BufferAttribute(t, 1)); }   // 0 (or no attribute) = nowhere near an edge
    g.setIndex(new THREE.BufferAttribute(this.v > 65000 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}
// Things that give way: grass, reeds, cloth, chains, tendrils. aB = how far a vertex may swing (0 = rooted)
export class SwayBatch {
  constructor() { this.p = []; this.c = []; this.b = []; this.n = []; }
  tri(a, b, c, ba, bb, bc, ca, cb, cc, up) { this.p.push(...a, ...b, ...c); this.b.push(ba, bb, bc); this.c.push(...ca, ...cb, ...cc); let n = [0, 1, 0]; if (!up) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n) || 1; n = n.map(q => q / l); } for (let i = 0; i < 3; i++) this.n.push(...n); }
  blade(x, z, h, w, a, lean, c0, c1, y = 0) { const cx = Math.cos(a) * w, cz = Math.sin(a) * w, lx = Math.cos(a + 1.3) * lean, lz = Math.sin(a + 1.3) * lean; this.tri([x - cx, y, z - cz], [x + cx, y, z + cz], [x + lx, y + h, z + lz], 0, 0, h * 0.32, c0, c0, c1, true); }
  // hanging strip from (x,y,z): rot = facing, segs rows, swing at the foot
  strip(x, y, z, rot, w, len, c0, c1, segs = 3, taper = 1, sw = 1) { const tx = Math.cos(rot), tz = -Math.sin(rot); let pv = null; for (let i = 0; i <= segs; i++) { const k = i / segs, hw = w / 2 * (1 + (taper - 1) * k), c = c0.map((v, j) => v + (c1[j] - v) * k), L = [x - tx * hw, y - len * k, z - tz * hw], R = [x + tx * hw, y - len * k, z + tz * hw], b = k * sw; if (pv) { this.tri(pv.L, L, pv.R, pv.b, b, pv.b, pv.c, c, pv.c); this.tri(pv.R, L, R, pv.b, b, b, pv.c, c, c); } pv = { L, R, b, c }; } }
  mesh(mat) { if (!this.p.length) return null; const g = new THREE.BufferGeometry(), f = (a, s) => new THREE.BufferAttribute(new Float32Array(a), s); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('aB', f(this.b, 1)); g.computeBoundingSphere(); g.boundingSphere.radius += 3; return new THREE.Mesh(g, mat); }
}
