// Skydelver world: procedural dungeon generation, merged-geometry meshes, collision, fights, loot, exploration.
// Coordinates: ground plane XZ, Y up. See SPEC.md (world.js contract).
import { patchLevelMat, patchBeam } from './levelfx.js';
import * as THREE from 'three';
import { makeRng, DUNGEONS, ENEMY_KINDS } from './data.js';

const GAP = 4;         // gap between grid cells (just a wall slab pair; connected rooms abut or overlap)
const WALL_T = 1.5;    // wall thickness (outside room rect)
const CORR_W = 8;      // narrow side-hallway width
const HP = { glass: 30, grate: 60, console: 70, crate: 90, barrier: 140 }; // destructible prop hit points
const WALL_H = 7;      // tall wall height
const LOW_H = 2.6;     // south-facing walls are kept low so the tilted chase camera is never occluded
const BUCKET = 20;     // collision bucket size
// obstruction classes
const OPQ = 0, GLS = 1, GRT = 2, LOW = 3;
const ATTEN = [0, 0, 0.65, 0.4]; // remaining damage multiplier after crossing one obstruction of each class
const PARTIAL_MAX = 32;

const SPECS = {
  outpost: { gw: 4, gh: 3, loops: 0, linear: 0.8, maxCost: 4, base: 4.0, perDepth: 1.5, effOff: 0 },
  bunker:  { gw: 5, gh: 4, loops: 2, linear: 0.35, maxCost: 5, base: 6.0, perDepth: 1.8, effOff: 1 },
  station: { gw: 7, gh: 6, loops: 4, linear: 0.3, maxCost: 7, base: 8.0, perDepth: 1.6, effOff: 1 },
};

const PAL = {
  outpost: { crate: 0x6a5a3a, crate2: 0x7e5a38, husk: 0x4a4034, prop: 0x84705a },
  bunker:  { crate: 0x6a3e26, crate2: 0x4a3a2e, husk: 0x3a2a20, prop: 0x6a4a38 },
  station: { crate: 0x5a4c38, crate2: 0x3e362c, husk: 0x34302a, prop: 0x5a5448 },
};

// Campaign environments. ids match ENVS in campaign.js.
// organic: broken outlines (no neon strips, rubble / ice / growths along walls). sky: 'stars' = void around the rooms, 'ground' = open terrain around them.
const LOOKS = {
  dune: { theme: { floor: 0x4e4232, wall: 0x826a4c, trim: 0xe8892c, fog: 0x2e2317, light: 0xffd8b0 }, pal: { crate: 0x6a5a3a, crate2: 0x7e5a38, husk: 0x4a4034, prop: 0x8c7658 },
    tex: { warm: 0xffd4a8 }, sky: 'ground', out: 'sand', ground: 0x75644a, drift: 0x7e6c50, banner: [0x9a3a1c, 0xc89a40], fog: [70, 200], sun: 0xffe2b8, hemi: 1.25, dust: { color: 0xe8c48c, op: 0.36, wind: 4, size: 2.6 },
    pieces: ['hangar', 'colonnade', 'barracks', 'trench', 'cavein', 'heart'] },
  station: { theme: { floor: 0x2c3238, wall: 0x566270, trim: 0xe0a840, fog: 0x05070b, light: 0xd4e4ff }, pal: { crate: 0x5c6670, crate2: 0x7a5a30, husk: 0x3a4048, prop: 0x66727e },
    tex: { warm: 0xb4c4e0 }, sky: 'stars', debris: 0x46505e, drift: 0x3a3d40, banner: null, fog: [80, 230], sun: 0xe8f0ff, hemi: 1.3, dust: { color: 0xb8c8e0, op: 0.2, wind: 0.8, size: 2 },
    pieces: ['reactor', 'breach', 'hangar', 'trench', 'barracks', 'heart'] },
  asteroid: { theme: { floor: 0x463c34, wall: 0x6e5c4e, trim: 0x2fc4ae, fog: 0x090708, light: 0xffe0c4 }, pal: { crate: 0x6a4a2c, crate2: 0x4e4a46, husk: 0x40362e, prop: 0x6e5e50 },
    tex: { floor: 'rockF', wall: 'rockW', warm: 0xffc896 }, organic: true, sky: 'stars', debris: 0x5a4a3e, drift: 0x5a4c40, banner: null, fog: [80, 230], sun: 0xfff0dc, hemi: 1.15, dust: { color: 0xcbb49a, op: 0.24, wind: 0.6, size: 2.4 },
    pieces: ['heart', 'cavein', 'heart', 'hangar', 'trench'] },
  moons: { theme: { floor: 0x5e5c66, wall: 0x9c98a4, trim: 0x8f62ff, fog: 0x0b0816, light: 0xece6fa }, pal: { crate: 0x5e586c, crate2: 0x6e6450, husk: 0x4a4458, prop: 0x9e9aa8 },
    tex: { floor: 'slabF', wall: 'slabW', warm: 0xd6ccf0 }, sky: 'stars', moon: true, debris: 0x6e6680, drift: 0x7c7884, banner: [0x4a2a8a, 0x8a7ab0], fog: [80, 230], sun: 0xf4eeff, hemi: 1.2, dust: { color: 0xc4b0ff, op: 0.3, wind: 0.7, size: 2.4 },
    pieces: ['colonnade', 'heart', 'colonnade', 'heart', 'cavein'] },
  ice: { theme: { floor: 0x55656e, wall: 0x93a6b0, trim: 0x58c8f0, fog: 0x2a3e4a, light: 0xe2f4ff }, pal: { crate: 0x5a6670, crate2: 0x7a5a3c, husk: 0x44525c, prop: 0x8799a2 },
    tex: { floor: 'iceF', wall: 'iceW', warm: 0xc4dcec }, organic: true, sky: 'ground', ground: 0x8496a0, drift: 0xa8b6be, banner: null, fog: [62, 170], sun: 0xf0faff, hemi: 1.15, dust: { color: 0xffffff, op: 0.6, wind: 7, size: 3 },
    pieces: ['heart', 'hangar', 'heart', 'cavein', 'trench'] },
  hive: { theme: { floor: 0x40302a, wall: 0x6e5042, trim: 0x9cc42c, fog: 0x14150a, light: 0xeae8a8 }, pal: { crate: 0x6a5a38, crate2: 0x5e4a34, husk: 0x3e3628, prop: 0x755c4a },
    tex: { floor: 'hiveF', wall: 'hiveW', warm: 0xd8c474 }, organic: true, sky: 'ground', ground: 0x3a2a22, drift: 0x503c32, banner: null, fog: [60, 165], sun: 0xf6f0c0, hemi: 1.15, dust: { color: 0xc8e060, op: 0.42, wind: 0.9, size: 3 },
    pieces: ['heart', 'cavein', 'heart', 'heart'] },
};
const PATH_BOSS = new Set(['colossus', 'hivelord', 'phantom']);   // act bosses: fought on the main path
const PAD_CLEAR = 50;    // no loot within this distance of a take-off pad

const C = (hex, m = 1) => { const c = new THREE.Color(hex); return [Math.min(1, c.r * m), Math.min(1, c.g * m), Math.min(1, c.b * m)]; };

// ---------------------------------------------------------------------------------------------
// Merged geometry batch (indexed boxes with vertex colours, no bottom face)
const FACES = [
  { n: [0, 1, 0], v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [1, 0, 0], v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 0, 1], v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];
class Batch {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; this.v = 0; }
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
  mesh(mat) {
    if (!this.v) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setIndex(new THREE.BufferAttribute(this.v > 65000 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}

// ---------------------------------------------------------------------------------------------
// Layout generation (graph on a coarse grid)
function genGraph(spec, n, rng) {
  const { gw, gh } = spec;
  const cellOf = new Map();
  const rooms = [];
  const key = (x, z) => x + ',' + z;
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const add = (gx, gz) => { const r = { id: rooms.length, gx, gz, nbrs: [] }; rooms.push(r); cellOf.set(key(gx, gz), r); return r; };
  add(rng.int(0, gw - 1), rng.int(0, gh - 1));
  const edges = [];
  const link = (a, b, loop) => { a.nbrs.push(b.id); b.nbrs.push(a.id); edges.push([a.id, b.id, !!loop]); };
  while (rooms.length < n) {
    const cands = [];
    for (const r of rooms) for (const [dx, dz] of DIRS) {
      const x = r.gx + dx, z = r.gz + dz;
      if (x < 0 || z < 0 || x >= gw || z >= gh || cellOf.has(key(x, z))) continue;
      cands.push([r, x, z]);
    }
    if (!cands.length) return null;
    let pool = cands;
    if (rng() < spec.linear) { const last = rooms[rooms.length - 1]; const l = cands.filter((c) => c[0] === last); if (l.length) pool = l; }
    const [p, x, z] = rng.pick(pool);
    const r = add(x, z); r.parent = p.id; link(p, r, false);
  }
  // loops
  const extra = [];
  for (const r of rooms) for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const o = cellOf.get(key(r.gx + dx, r.gz + dz));
    if (o && !r.nbrs.includes(o.id)) extra.push([r, o]);
  }
  for (let i = extra.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [extra[i], extra[j]] = [extra[j], extra[i]]; }
  let loops = 0;
  for (const [a, b] of extra) { if (loops >= spec.loops) break; link(a, b, true); loops++; }
  // depth via BFS
  rooms[0].depth = 0;
  const q = [rooms[0]]; const seen = new Set([0]);
  while (q.length) { const r = q.shift(); for (const id of r.nbrs) if (!seen.has(id)) { seen.add(id); rooms[id].depth = r.depth + 1; q.push(rooms[id]); } }
  return { rooms, edges, loops };
}

function assignTypes(defId, def, g, rng) {
  const rooms = g.rooms, n = rooms.length;
  const deg = (r) => r.nbrs.length;
  rooms.forEach((r) => { r.type = null; });
  rooms[0].type = 'start';
  let boss = null, vault = null;
  const forced = new Set();
  const maxD = Math.max(...rooms.map((r) => r.depth)), pads = [];
  // take-off pads: deep rooms, away from the start, the boss and the vault. Nothing valuable may be linked to or lie beside one
  const cell = (a, b) => Math.abs(a.gx - b.gx) + Math.abs(a.gz - b.gz), near = (a, b) => a === b || a.nbrs.includes(b.id) || cell(a, b) < 2;
  const pickPads = (want, avoid) => {
    const c = rooms.filter((r) => r.type === null && r.depth >= Math.max(3, Math.ceil(maxD * 0.55)) && cell(r, rooms[0]) >= 3 && !avoid.some((q) => near(r, q))).map((r) => [r, r.depth + cell(r, rooms[0]) * 0.5 - (deg(r) - 1) * 0.6 + rng() * 1.5]).sort((a, b) => b[1] - a[1]);
    for (const [r] of c) { if (pads.length < want && !pads.some((q) => cell(r, q) < 4 || near(r, q))) { r.type = 'exit'; pads.push(r); } }
    return pads.length === want;
  };
  if (defId === 'station') {
    boss = rng.pick(rooms.filter((r) => r.depth === maxD)); boss.type = 'boss';
    if (!pickPads(2, [boss])) return false;
  }
  if (defId === 'bunker') {
    const leaves = rooms.filter((r) => r.type === null && deg(r) === 1 && r.depth >= 2 && rooms[r.nbrs[0]].type !== 'start').sort((a, b) => b.depth - a.depth);
    if (!leaves.length) return false;
    vault = leaves[0]; vault.type = 'loot'; vault.vault = true;
    if (!pickPads(1, [vault])) return false;
    if (rooms[vault.nbrs[0]].type === null) forced.add(vault.nbrs[0]);
  }
  if (defId === 'outpost' && !pickPads(1, [])) return false;
  let need = def.fights - (boss ? 1 : 0);
  for (const id of forced) { rooms[id].type = 'combat'; need--; }
  const pool = rooms.filter((r) => r.type === null);
  pool.sort((a, b) => (rng() + (deg(a) === 1 ? 0.6 : 0) + (a.depth === 1 ? 0.25 : 0)) - (rng() + (deg(b) === 1 ? 0.6 : 0) + (b.depth === 1 ? 0.25 : 0)));
  if (need < 0 || pool.length < need) return false;
  for (let i = 0; i < need; i++) pool[i].type = 'combat';
  const left = rooms.filter((r) => r.type === null);
  const restN = Math.max(1, Math.floor(left.length * 0.3));
  const emptyN = defId === 'outpost' ? 0 : Math.floor(left.length * 0.15);
  const shuf = left.slice().sort(() => rng() - 0.5);
  const takeFrom = (pred) => { const i = shuf.findIndex(pred); return i >= 0 ? shuf.splice(i, 1)[0] : shuf.shift(); };
  for (let i = 0; i < restN && shuf.length; i++) takeFrom((r) => deg(r) > 1).type = 'rest';
  const safe = shuf.filter((r) => !pads.some((p) => near(p, r))).sort((a, b) => deg(a) - deg(b)), lootN = Math.min(safe.length, shuf.length - emptyN);
  if (!vault && lootN < (defId === 'station' ? 3 : 1)) return false;
  for (let i = 0; i < lootN; i++) safe[i].type = 'loot';
  for (let i = shuf.length - 1; i >= 0; i--) if (shuf[i].type) shuf.splice(i, 1);
  for (const r of shuf) r.type = 'empty';
  // exactly def.fights combat-ish rooms?
  const cnt = rooms.filter((r) => r.type === 'combat' || r.type === 'boss').length;
  return cnt === def.fights;
}

// ---------------------------------------------------------------------------------------------
// Campaign map: a main path from the landing room to the take-off pad, with side rooms hanging off it.
// `comb` = the simple fallback layout (a straight path), which always fits.
export const missionLength = (m) => Math.max(5, Math.min(40, Math.round(m.length || 8)));
export const missionPlaced = (m) => Math.max(1, Math.round((m.mechs || 6) * 0.75));
function genMission(m, rng, comb) {
  const L = missionLength(m), feats = m.features || [], bk = m.boss || (m.actBoss ? 'colossus' : null), onPath = !!bk && (m.actBoss || PATH_BOSS.has(bk)), nb = !bk ? 0 : onPath ? (bk === 'phantom' ? 3 : 1) : 1, pb = onPath ? nb : 0;
  let M = Math.round(L * 0.68);
  if (onPath) { M = Math.max(M, nb + 4); while (L - M > 2 * (M - nb - 3)) M++; } else M = Math.max(4, M);
  M = Math.min(M, bk && !onPath ? L - 1 : L);
  const quiet = onPath && M >= nb + 3, b0 = onPath ? M - 1 - (quiet ? 1 : 0) - nb : -1;
  // walk the main path; the last three rooms lie in a line so nothing before them is close to the pad
  const rooms = [], edges = [], cells = new Map(), key = (x, z) => x + ',' + z;
  const add = (gx, gz, parent, main) => {
    const r = { id: rooms.length, gx, gz, nbrs: [], main, spec: [], type: null, depth: parent ? parent.depth + 1 : 0, prog: main >= 0 ? main / (M - 1) : parent.prog };
    rooms.push(r); cells.set(key(gx, gz), r); if (parent) { r.parent = parent.id; r.nbrs.push(parent.id); parent.nbrs.push(r.id); edges.push([parent.id, r.id, false]); }
    return r;
  };
  let gx = 0, gz = 0, lat = 0, step = [1, 0], cur = add(0, 0, null, 0);
  for (let i = 1; i < M; i++) {
    if (i < M - 1 || M < 4) {
      if (comb || rng() < 0.6) { step = [1, 0]; lat = 0; }
      else { let d = lat || (rng() < 0.5 ? 1 : -1); if (Math.abs(gz + d * (i === M - 2 ? 2 : 1)) > 2) d = lat ? 0 : -d; step = d ? [0, d] : [1, 0]; lat = d; }
    }
    gx += step[0]; gz += step[1]; cur = add(gx, gz, cur, i);
  }
  const main = rooms.slice(), pad = main[M - 1];
  main[0].type = 'start'; pad.type = 'exit';
  for (let i = 0; i < pb; i++) { const r = main[b0 + i]; r.type = 'boss'; r.bossKind = bk; r.bossStage = i; }
  if (quiet) main[M - 2].type = 'empty';
  // side rooms, most important first
  const S = L - M, want = [], specs = [];
  if (bk && !onPath) want.push('boss');
  for (const f of ['depot', 'mechport', 'fuel']) if (feats.includes(f) && !(f === 'fuel' && m.actBoss)) { if (want.length < S) want.push(f); else specs.push(f); }
  for (const k of ['loot', 'rest', 'loot', 'loot', 'rest', 'loot', 'loot', 'rest', 'loot', 'loot', 'rest', 'loot', 'loot', 'rest']) if (want.length < S) want.push(k);
  while (want.length < S) want.push('loot');
  const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]];
  for (const k of want) {
    const calm = k === 'rest', cands = [];
    for (const p of rooms) {
      if (p === main[0] || p === pad || p.type === 'boss' || (p.main < 0 && (comb || L < 10)) || (p.main >= 0 ? p.main > M - (calm ? 2 : 3) : false)) continue;
      for (const [dx, dz] of DIRS) {
        const x = p.gx + dx, z = p.gz + dz; if (cells.has(key(x, z)) || Math.abs(z) > 4) continue;
        if (!calm && Math.max(Math.abs(x - pad.gx), Math.abs(z - pad.gz)) < 2) continue;
        cands.push([p, x, z, rng() + p.nbrs.length * 0.5 + (p.main < 0 ? 0.6 : 0) + (k === 'boss' ? (1 - p.prog) : 0)]);
      }
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a[3] - b[3]); const [p, x, z] = cands[0], r = add(x, z, p, -1);
    if (k === 'boss') { r.type = 'boss'; r.bossKind = bk; r.bossStage = 0; r.side = true; }
    else if (k === 'loot' || k === 'rest') r.type = k; else { r.type = 'loot'; r.spec.push(k); }
  }
  // features that found no side room of their own go into early rooms of the main path
  const open = main.filter((r) => r.main >= 1 && r.main <= M - 3 && r.type === null), alt = open.length ? open : main.filter((r) => r.main >= 1 && r.main <= M - 3);
  specs.forEach((f, i) => alt[i % alt.length].spec.push(f));
  // fights: every enemy the map screen promised, split over the fight rooms
  const P = missionPlaced(m), fightsMax = Math.max(0, Math.floor((P - nb) / 2)), cand = main.filter((r) => r.type === null);
  let nf = Math.min(fightsMax, Math.max(1, Math.round(L * 0.55) - nb)); if (!nf && P > nb) nf = 1;
  const depotRoom = rooms.find((r) => r.main < 0 && r.spec.includes('depot'));
  if (depotRoom && nf > 1 && fightsMax >= 3) { depotRoom.type = 'combat'; nf--; }   // a depot is guarded
  const nm = Math.min(nf, cand.length), skip = cand.length - nm, off = rng() * 0.5;
  for (let i = 0; i < skip; i++) cand[Math.min(cand.length - 1, Math.floor((i + 0.4 + off) * cand.length / skip))].type = i % 2 ? 'rest' : 'empty';
  for (const r of cand) if (r.type === null) r.type = 'combat';
  // a couple of loops on long maps: only between neighbours before the boss, never into the pad
  let loops = 0; const lim = b0 >= 0 ? b0 : M - 2, wantL = comb ? 0 : Math.floor(L / 9);
  for (const r of rooms) for (const [dx, dz] of [[1, 0], [0, 1]]) {
    const o = cells.get(key(r.gx + dx, r.gz + dz)); if (!o || loops >= wantL || r.nbrs.includes(o.id) || r.type === 'boss' || o.type === 'boss' || r === main[0] || o === main[0]) continue;
    const a = r.prog * (M - 1), b = o.prog * (M - 1); if (Math.max(a, b) >= lim || Math.abs(a - b) > 4 || rng() < 0.3) continue;
    r.nbrs.push(o.id); o.nbrs.push(r.id); edges.push([r.id, o.id, true]); loops++;
  }
  // turn the whole map one of four ways
  const t = comb ? 0 : rng.int(0, 3); for (const r of rooms) { const x = r.gx, z = r.gz; if (t === 1) r.gx = -x; else if (t === 2) { r.gx = z; r.gz = x; } else if (t === 3) { r.gx = z; r.gz = -x; } }
  return { rooms, edges, loops, pad };
}

// the second moon: a cratered disc lit from one side with a violet rim
let _moonC = null;
function moonCanvas() {
  if (_moonC) return _moonC; const S = 256, c = _moonC = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = makeRng(90125), R = 104;
  let g = x.createRadialGradient(128, 128, R - 4, 128, 128, 127); g.addColorStop(0, 'rgba(120,96,190,.3)'); g.addColorStop(1, 'rgba(90,70,170,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S);
  x.save(); x.beginPath(); x.arc(128, 128, R, 0, 7); x.clip(); x.fillStyle = '#635f70'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) { x.fillStyle = r() < 0.5 ? 'rgba(60,54,84,.22)' : 'rgba(150,142,176,.16)'; x.beginPath(); x.ellipse(r() * S, r() * S, 14 + r() * 40, 8 + r() * 26, r() * 3, 0, 7); x.fill(); }
  for (let i = 0; i < 70; i++) { const a = r() * S, b = r() * S, q = 2 + r() * r() * 17; x.fillStyle = 'rgba(48,42,68,.5)'; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); x.strokeStyle = 'rgba(196,188,222,.45)'; x.lineWidth = 1 + q * 0.09; x.beginPath(); x.arc(a, b, q, 0.6, 3.4); x.stroke(); }
  g = x.createRadialGradient(78, 74, 20, 128, 128, 170); g.addColorStop(0, 'rgba(10,6,24,0)'); g.addColorStop(0.55, 'rgba(10,6,24,.35)'); g.addColorStop(1, 'rgba(8,5,20,.97)'); x.fillStyle = g; x.fillRect(0, 0, S, S); x.restore(); return c;
}

// ---------------------------------------------------------------------------------------------
// Never throws: a layout that breaks a rule is thrown away and rolled again; the last tries use the simple straight layout.
export function createDungeon(scene, idOrMission, seed) {
  const TRIES = 14;
  for (let a = 0; a < TRIES; a++) {
    const kids = scene.children.length, fog = scene.fog, bg = scene.background;
    try { const d = buildDungeon(scene, idOrMission, seed, a, a < TRIES - 1); if (d) return d; } catch (e) { if (a === TRIES - 1) throw e; if (typeof console !== 'undefined') console.warn('Skydelver: map rerolled', e); }
    while (scene.children.length > kids) scene.remove(scene.children[scene.children.length - 1]);
    scene.fog = fog; scene.background = bg;
  }
}
function buildDungeon(scene, defId, seed, tryNo, strict) {
  const mission = defId && typeof defId === 'object' ? defId : null, comb = tryNo >= 9;
  const def0 = mission ? DUNGEONS.bunker : DUNGEONS[defId] || DUNGEONS.outpost;
  const look = mission ? LOOKS[mission.env] || LOOKS.dune : null;
  defId = mission ? 'mission' : def0.id;
  const skin = mission ? (LOOKS[mission.env] ? mission.env : 'dune') : defId, organic = !!(look && look.organic);
  const spec = SPECS[defId] || SPECS.bunker;
  const baseSeed = ((seed === undefined || seed === null ? (mission ? mission.seed || 1 : def0.seed) : seed) + tryNo * 104729) | 0;
  // size per run: small 8 +/-1 rooms, medium 15 +/-2, large 27 +/-3 (fights scale with the room count)
  const SIZE = def0.size || [def0.rooms, 0];
  const szRng = makeRng((baseSeed ^ 0x5bd1e995) >>> 0);
  const nRooms = SIZE[0] - SIZE[1] + Math.floor(szRng() * (SIZE[1] * 2 + 1));
  const def = mission ? { id: mission.id, name: mission.name, kind: mission.kind, mission, theme: look.theme, lootTierBase: mission.lootTierBase || 1, rooms: missionLength(mission), fights: 0 }
    : Object.assign({}, def0, { rooms: nRooms, fights: Math.max(2, Math.round(def0.fights / def0.rooms * nRooms)) });
  const theme = def.theme;
  const pal = look ? look.pal : PAL[defId];

  // ----- generate graph with retry -----
  let g = null, rng = null;
  for (let attempt = 0; attempt < 800 && !g; attempt++) {
    rng = makeRng(baseSeed * 1000003 + attempt * 7919 + 13);
    if (mission) { g = genMission(mission, rng, comb || attempt > 700); continue; }
    const cand = genGraph(spec, def.rooms, rng);
    if (!cand) continue;
    if (defId === 'station' && cand.loops < 2) continue;
    if (!assignTypes(defId, def, cand, rng)) continue;
    g = cand;
  }
  if (!g) throw new Error('Skydelver: dungeon generation failed');
  const rooms = g.rooms;
  if (mission) def.fights = rooms.filter((r) => r.type === 'combat' || r.type === 'boss').length;
  for (const r of rooms) { r.spec = r.spec || []; if (r.type === 'boss' && !r.bossKind) { r.bossKind = 'boss'; r.bossStage = 0; } }

  // ----- sizes & centers (rooms packed into variable-width grid columns / rows; connected rooms are stretched to abut or overlap) -----
  const small = mission && def.rooms <= 8;
  const sizeFor = (t, r) => {
    if (r.spec.length) { const k = 40 + (r.spec.length - 1) * 8; return [rng.range(k, k + 8), rng.range(k, k + 6)]; }
    if (t === 'boss' && r.bossKind === 'phantom') return [rng.range(66, 74), rng.range(62, 70)];
    if (t === 'boss' && PATH_BOSS.has(r.bossKind)) return [rng.range(76, 84), rng.range(70, 78)];
    if (small && t === 'combat') return [rng.range(38, 48), rng.range(36, 46)];
    switch (t) {
      case 'start': return [rng.range(40, 46), rng.range(38, 44)];
      case 'boss': return [rng.range(62, 68), rng.range(60, 66)];
      case 'combat': return [rng.range(38, 58), rng.range(36, 56)];
      case 'loot': return [rng.range(30, 38), rng.range(30, 36)];
      case 'rest': return [rng.range(30, 36), rng.range(30, 36)];
      case 'exit': return [rng.range(38, 46), rng.range(38, 46)];
      default: return [rng.range(34, 46), rng.range(34, 46)];
    }
  };
  const s0 = rooms[0];
  const colW = {}, rowH = {};
  for (const r of rooms) {
    const [w, d] = sizeFor(r.type, r);
    r.w = w; r.d = d;
    colW[r.gx] = Math.max(colW[r.gx] || 0, w); rowH[r.gz] = Math.max(rowH[r.gz] || 0, d);
  }
  const growable = (r) => r.type === 'combat' || r.type === 'empty' || r.type === 'exit';
  for (const r of rooms) {
    if (growable(r)) { r.w = Math.max(r.w, Math.min(colW[r.gx] - rng.range(0, 6), 60)); r.d = Math.max(r.d, Math.min(rowH[r.gz] - rng.range(0, 6), 58)); }
    r.w = Math.round(r.w * 2) / 2; r.d = Math.round(r.d * 2) / 2;
  }
  for (const k in colW) colW[k] = 0; for (const k in rowH) rowH[k] = 0;
  for (const r of rooms) { colW[r.gx] = Math.max(colW[r.gx], r.w); rowH[r.gz] = Math.max(rowH[r.gz], r.d); }
  const colX = {}, rowZ = {};
  { let a = 0; for (const k of Object.keys(colW).map(Number).sort((p, q) => p - q)) { colX[k] = a; a += colW[k] + GAP; } }
  { let a = 0; for (const k of Object.keys(rowH).map(Number).sort((p, q) => p - q)) { rowZ[k] = a; a += rowH[k] + GAP; } }
  const cMinX = (gx) => colX[gx], cMaxX = (gx) => colX[gx] + colW[gx], cMinZ = (gz) => rowZ[gz], cMaxZ = (gz) => rowZ[gz] + rowH[gz];
  for (const r of rooms) {
    r.cleared = !(r.type === 'combat' || r.type === 'boss');
    r.locked = false; r.explored = false; r.fight = null; r.doors = []; r.occupied = []; r.started = false; r.ovWith = []; r.floorOff = 0;
    // bias each side room toward its parent so connectors stay short
    r.sx = 0; r.sz = 0;
    if (r.parent !== undefined && r.type !== 'boss') {
      const p = rooms[r.parent];
      if (p.gx !== r.gx) r.sx = Math.sign(p.gx - r.gx) * (colW[r.gx] - r.w) / 2 * 0.9;
      else r.sz = Math.sign(p.gz - r.gz) * (rowH[r.gz] - r.d) / 2 * 0.9;
    }
  }
  for (const r of rooms) { r.w0 = r.w; r.d0 = r.d; }
  const place = (r) => {
    r.cx = colX[r.gx] + colW[r.gx] / 2 + r.sx; r.cz = rowZ[r.gz] + rowH[r.gz] / 2 + r.sz;
    r.minX = r.cx - r.w0 / 2; r.maxX = r.cx + r.w0 / 2; r.minZ = r.cz - r.d0 / 2; r.maxZ = r.cz + r.d0 / 2;
  };
  // edge kinds: 'ov' = the two rooms overlap (open L/Z arena, no divider), 'wide' = shared side opened (pillars stand in it),
  // 'narrow' = 8-wide side connector (loops and dead-end side rooms)
  const isFightR = (r) => r.type === 'combat' || r.type === 'boss';
  const edgeWide = (e) => {
    if (e[2]) return false;
    if (mission && (rooms[e[0]].type === 'boss' || rooms[e[1]].type === 'boss')) { e.cw = 12; return false; }   // boss rooms are entered through one gate
    const ch = rooms[e[1]];
    return !(ch.nbrs.length === 1 && (ch.type === 'loot' || ch.type === 'rest' || ch.type === 'empty'));
  };
  for (const e of g.edges) {
    e.kind = edgeWide(e) ? 'wide' : 'narrow';
    if (e.kind === 'wide' && !(isFightR(rooms[e[0]]) && isFightR(rooms[e[1]])) && rng() < 0.55) e.kind = 'ov';
    e.h = rng.range(14, 20) / 2; e.offLow = rng() < 0.5;
  }
  const ordered = (e) => {
    let a = rooms[e[0]], b = rooms[e[1]];
    const vertical = a.gx === b.gx;
    if (vertical) { if (a.gz > b.gz) [a, b] = [b, a]; } else if (a.gx > b.gx) [a, b] = [b, a];
    return [a, b, vertical];
  };
  const perpOv = (a, b, vertical) => (vertical ? [Math.max(a.minX, b.minX), Math.min(a.maxX, b.maxX)] : [Math.max(a.minZ, b.minZ), Math.min(a.maxZ, b.maxZ)]);
  // valid centre-line positions for a narrow connector between a and b (its walled footprint must not cut through any other room)
  const narrowCs = (a, b, vertical, cw) => {
    const [ovLo, ovHi] = perpOv(a, b, vertical);
    const w = cw || CORR_W, lo = ovLo + w / 2 + 4, hi = ovHi - w / 2 - 4;
    const from = vertical ? a.maxZ : a.maxX, to = vertical ? b.minZ : b.minX;
    const cands = [];
    if (hi >= lo) for (let c = lo; c <= hi + 0.01; c += 1) cands.push(Math.round(c * 2) / 2); else cands.push(Math.round((lo + hi) / 2 * 2) / 2);
    const hw = w / 2 + WALL_T;
    return cands.filter((c) => {
      for (const o of rooms) {
        if (o === a || o === b) continue;
        if (vertical ? (o.maxX > c - hw && o.minX < c + hw && o.maxZ > from && o.minZ < to) : (o.maxZ > c - hw && o.minZ < c + hw && o.maxX > from && o.minX < to)) return false;
      }
      return true;
    });
  };
  const layout = () => {
    rooms.forEach(place);
    // offset pass: slide the smaller room of an overlapping pair to a cell edge so the union is an L / Z shape
    for (const e of g.edges) {
      if (e.kind !== 'ov') continue;
      const [a, b, vertical] = ordered(e);
      if (vertical) {
        const sm = a.w0 <= b.w0 ? a : b;
        if (sm.nbrs.some((id) => rooms[id].gz === sm.gz)) continue;
        if (colW[sm.gx] - sm.w0 < 3) continue;
        const o = { minX: sm.minX, maxX: sm.maxX };
        const nm = e.offLow ? cMinX(sm.gx) : cMaxX(sm.gx) - sm.w0; sm.minX = nm; sm.maxX = nm + sm.w0;
        const [lo, hi] = perpOv(a, b, true); if (hi - lo < 27) { sm.minX = o.minX; sm.maxX = o.maxX; }
      } else {
        const sm = a.d0 <= b.d0 ? a : b;
        if (sm.nbrs.some((id) => rooms[id].gx === sm.gx)) continue;
        if (rowH[sm.gz] - sm.d0 < 3) continue;
        const o = { minZ: sm.minZ, maxZ: sm.maxZ };
        const nm = e.offLow ? cMinZ(sm.gz) : cMaxZ(sm.gz) - sm.d0; sm.minZ = nm; sm.maxZ = nm + sm.d0;
        const [lo, hi] = perpOv(a, b, false); if (hi - lo < 27) { sm.minZ = o.minZ; sm.maxZ = o.maxZ; }
      }
    }
    // extension pass: rooms joined by a wide/overlap edge grow to the cell border (abut with a wall slab) or past it (overlap)
    for (const e of g.edges) {
      if (e.kind === 'narrow') continue;
      const [a, b, vertical] = ordered(e);
      const h = e.kind === 'ov' ? e.h : 0;
      if (vertical) { a.maxZ = Math.max(a.maxZ, cMaxZ(a.gz) + h); b.minZ = Math.min(b.minZ, cMinZ(b.gz) - h); } else { a.maxX = Math.max(a.maxX, cMaxX(a.gx) + h); b.minX = Math.min(b.minX, cMinX(b.gx) - h); }
    }
    // perpendicular stretch (grow only) where the shared side would be too short
    for (const e of g.edges) {
      const [a, b, vertical] = ordered(e);
      const need = e.kind === 'narrow' ? 18 + (e.cw ? 4 : 0) : e.kind === 'ov' ? 27 : 30;
      const [lo, hi] = perpOv(a, b, vertical);
      if (hi - lo < need) {
        for (const r of [a, b]) { if (vertical) { r.minX = Math.min(r.minX, cMinX(r.gx)); r.maxX = Math.max(r.maxX, cMaxX(r.gx)); } else { r.minZ = Math.min(r.minZ, cMinZ(r.gz)); r.maxZ = Math.max(r.maxZ, cMaxZ(r.gz)); } }
      }
    }
    // any pair that is not an overlap edge must keep at least GAP of clearance: otherwise demote one of the offending overlap edges
    const ovPair = new Set(); for (const e of g.edges) if (e.kind === 'ov') ovPair.add(Math.min(e[0], e[1]) + ',' + Math.max(e[0], e[1]));
    for (let i = 0; i < rooms.length; i++) for (let j = i + 1; j < rooms.length; j++) {
      if (ovPair.has(i + ',' + j)) continue;
      const A = rooms[i], B = rooms[j];
      if (Math.min(A.maxX, B.maxX) - Math.max(A.minX, B.minX) > -(GAP - 0.01) && Math.min(A.maxZ, B.maxZ) - Math.max(A.minZ, B.minZ) > -(GAP - 0.01)) {
        const bad = g.edges.find((e) => e.kind === 'ov' && (e[0] === i || e[1] === i || e[0] === j || e[1] === j));
        if (bad) { bad.kind = 'wide'; return false; }
      }
    }
    for (const e of g.edges) {
      if (e.kind !== 'narrow') continue;
      const [a, b, vertical] = ordered(e);
      if (narrowCs(a, b, vertical, e.cw).length) continue;
      const bad = g.edges.find((q) => q.kind === 'ov');
      if (bad) { bad.kind = 'wide'; return false; }
    }
    return true;
  };
  for (let it = 0; it < 60 && !layout(); it++);
  for (const r of rooms) { r.w = r.maxX - r.minX; r.d = r.maxZ - r.minZ; r.cx = (r.minX + r.maxX) / 2; r.cz = (r.minZ + r.maxZ) / 2; }
  { const ox = s0.cx, oz = s0.cz; for (const r of rooms) { r.cx -= ox; r.cz -= oz; r.minX -= ox; r.maxX -= ox; r.minZ -= oz; r.maxZ -= oz; } }
  // overlap bookkeeping: partners (for prop spacing) + floor height ordering so coplanar floors never z-fight
  for (const e of g.edges) if (e.kind === 'ov') { rooms[e[0]].ovWith.push(rooms[e[1]]); rooms[e[1]].ovWith.push(rooms[e[0]]); }
  for (const r of rooms) { let off = 0; for (const o of r.ovWith) if (o.id < r.id) off = Math.max(off, o.floorOff + 0.02); r.floorOff = off; }

  // ----- connectors & doors -----
  const corridors = [];
  const doors = [];
  const mkDoor = (room, side, x, z, nb, w, wide, along) => {
    const d = { room, side, x, z, nb, w, wide, along: along || (side === 'N' || side === 'S' ? 'x' : 'z'), t: 0, mesh: null };
    room.doors.push(d); doors.push(d); return d;
  };
  for (const e of g.edges) {
    const [a, b, vertical] = ordered(e);
    const [ovLo, ovHi] = perpOv(a, b, vertical);
    const ovl = ovHi - ovLo;
    if (e.kind === 'ov') {
      const rect = vertical ? { minX: ovLo, maxX: ovHi, minZ: b.minZ, maxZ: a.maxZ } : { minX: b.minX, maxX: a.maxX, minZ: ovLo, maxZ: ovHi };
      const px = (rect.minX + rect.maxX) / 2, pz = (rect.minZ + rect.maxZ) / 2;
      corridors.push({ a, b, axis: vertical ? 'z' : 'x', c: vertical ? px : pz, from: vertical ? a.maxZ : a.maxX, to: vertical ? b.minZ : b.minX, w: ovl, wide: true, kind: 'ov', virtual: true, rect });
      const al = vertical ? 'x' : 'z';
      mkDoor(a, 'O', px, pz, b.id, ovl, true, al); mkDoor(b, 'O', px, pz, a.id, ovl, true, al);
      continue;
    }
    const wide = e.kind === 'wide';
    let w, c;
    if (wide) {
      w = ovl <= 46 ? ovl : rng.range(36, Math.min(ovl, 56));
      const slack = ovl - w;
      c = (ovLo + ovHi) / 2 + (slack > 0.5 ? Math.round(rng.range(-slack / 2, slack / 2) * 2) / 2 : 0);
    } else {
      w = e.cw || CORR_W;
      const cs = narrowCs(a, b, vertical, e.cw); if (!cs.length && strict) return null;
      c = cs.length ? cs[Math.floor(rng() * cs.length)] : Math.round((ovLo + ovHi) / 2 * 2) / 2;
    }
    if (vertical) {
      corridors.push({ a, b, axis: 'z', c, from: a.maxZ, to: b.minZ, w, wide, kind: e.kind });
      mkDoor(a, 'S', c, a.maxZ, b.id, w, wide); mkDoor(b, 'N', c, b.minZ, a.id, w, wide);
    } else {
      corridors.push({ a, b, axis: 'x', c, from: a.maxX, to: b.minX, w, wide, kind: e.kind });
      mkDoor(a, 'E', a.maxX, c, b.id, w, wide); mkDoor(b, 'W', b.minX, c, a.id, w, wide);
    }
  }

  // ----- bounds -----
  const bounds = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
  for (const r of rooms) { bounds.minX = Math.min(bounds.minX, r.minX - WALL_T); bounds.maxX = Math.max(bounds.maxX, r.maxX + WALL_T); bounds.minZ = Math.min(bounds.minZ, r.minZ - WALL_T); bounds.maxZ = Math.max(bounds.maxZ, r.maxZ + WALL_T); }

  // ----- floors list (rooms first so floors[roomId] is the room) -----
  const floors = rooms.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, roomId: r.id, explored: false }));
  for (const c of corridors) {
    if (c.virtual) floors.push({ minX: c.rect.minX, maxX: c.rect.maxX, minZ: c.rect.minZ, maxZ: c.rect.maxZ, roomId: c.a.id, explored: false });
    else if (c.axis === 'x') floors.push({ minX: c.from, maxX: c.to, minZ: c.c - c.w / 2, maxZ: c.c + c.w / 2, roomId: -1, explored: false });
    else floors.push({ minX: c.c - c.w / 2, maxX: c.c + c.w / 2, minZ: c.from, maxZ: c.to, roomId: -1, explored: false });
  }

  // ----- collision store -----
  const solids = []; // {id,x0,x1,z0,z1,cls,prop,stamp,destructible,hp,dead}  cls: OPQ/GLS/GRT/LOW
  const addSolid = (x0, x1, z0, z1, cls = OPQ, prop = false) => { const s = { id: solids.length, x0, x1, z0, z1, cls, prop, stamp: 0, destructible: false, hp: 0, dead: false }; solids.push(s); return s; };

  // ----- visual batches -----
  const litMat = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(litMat, look ? look.tex : undefined);
  let outMat = litMat; if (look && look.out) { outMat = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(outMat, Object.assign({}, look.tex, { floor: look.out, wall: look.out })); }
  const outB = new Batch();   // the land outside plus sand drifts
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const flickMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const root = new THREE.Group(); root.name = 'dungeon';
  scene.add(root);
  const flick = new Batch();
  const glassB = new Batch();
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const rb = rooms.map(() => ({ lit: new Batch(), glow: new Batch() }));
  // destructible props live in their own per-room batches so a room's destructible mesh can be rebuilt when one breaks
  const dB = rooms.map(() => ({ list: [], meshes: {} }));

  const cFloor = C(theme.floor), cWall = C(theme.wall), cTrim = C(theme.trim);
  const cTrimDim = C(theme.trim, 0.55);
  const wallRng = makeRng(baseSeed + 99);

  // wall visual: AABB with inner face described by faceAxis/faceSign
  function wallVis(B, x0, x1, z0, z1, h, faceAxis, faceSign, allowWin) {
    const longX = faceAxis === 'z';
    const a0 = longX ? x0 : z0, a1 = longX ? x1 : z1;
    const fc = faceSign > 0 ? (faceAxis === 'z' ? z1 : x1) : (faceAxis === 'z' ? z0 : x0);
    const pc = ((faceAxis === 'z' ? z0 : x0) + (faceAxis === 'z' ? z1 : x1)) / 2;
    const th = (faceAxis === 'z' ? z1 - z0 : x1 - x0);
    const len = a1 - a0;
    const put = (b, u0, u1, p0, p1, y0, y1, col) => {
      const su = u1 - u0, sp = Math.abs(p1 - p0), um = (u0 + u1) / 2, pm = (p0 + p1) / 2;
      if (longX) b.box(um, (y0 + y1) / 2, pm, su, y1 - y0, sp, col); else b.box(pm, (y0 + y1) / 2, um, sp, y1 - y0, su, col);
    };
    const jit = 0.9 + wallRng() * 0.2;
    const wc = [cWall[0] * jit, cWall[1] * jit, cWall[2] * jit];
    // body (optionally with window openings for station)
    const faceP0 = fc, faceP1 = fc - faceSign * th; // from inner face outward
    if (allowWin && h > 6 && len >= 14 && wallRng() < 0.55) {
      put(B.lit, a0, a1, faceP0, faceP1, 0, 2.3, wc);
      put(B.lit, a0, a1, faceP0, faceP1, 5.2, h, wc);
      let u = a0 + 3.5;
      while (u + 5 < a1 - 3) {
        // window of width 5 from u to u+5; pillar to next
        put(B.glow, u, u + 5, faceP0 - faceSign * 0.1, faceP0 - faceSign * 0.25, 2.3, 2.45, cTrimDim);
        put(B.glow, u, u + 5, faceP0 - faceSign * 0.1, faceP0 - faceSign * 0.25, 5.05, 5.2, cTrimDim);
        const nu = u + 5 + 4.5;
        if (nu + 5 < a1 - 3) put(B.lit, u + 5, nu, faceP0, faceP1, 2.3, 5.2, wc);
        else put(B.lit, u + 5, a1, faceP0, faceP1, 2.3, 5.2, wc);
        u = nu;
      }
      put(B.lit, a0, a0 + 3.5, faceP0, faceP1, 2.3, 5.2, wc);
    } else {
      put(B.lit, a0, a1, faceP0, faceP1, 0, h, wc);
    }
    // cap
    put(B.lit, a0 - 0.1, a1 + 0.1, faceP0 + faceSign * 0.12, faceP1 - faceSign * 0.12, h, h + 0.3, [wc[0] * 1.5, wc[1] * 1.5, wc[2] * 1.5]);
    if (organic) { organicWall(B, put, a0, a1, fc, faceSign, h, wc); return; }
    // base glow trim on inner face
    if (len > 3) put(B.glow, a0 + 0.6, a1 - 0.6, faceP0, faceP0 + faceSign * 0.18, 0.25, 0.45, cTrimDim);
    if (h < 3) { if (len > 3) put(B.glow, a0 + 0.6, a1 - 0.6, faceP0, faceP0 + faceSign * 0.14, h - 0.35, h - 0.15, cTrimDim); return; }
    // theme details
    if (skin === 'bunker') {
      const rc = [wc[0] * 0.7, wc[1] * 0.62, wc[2] * 0.55];
      for (let u = a0 + 3; u < a1 - 2; u += 6.5) put(B.lit, u - 0.3, u + 0.3, faceP0, faceP0 + faceSign * 0.45, 0.3, h - 0.2, rc);
      put(B.glow, a0 + 1, a1 - 1, faceP0, faceP0 + faceSign * 0.12, h - 1.0, h - 0.85, cTrimDim);
    } else if (skin === 'moons') { // carved pilasters and an inlaid violet line
      for (let u = a0 + 3; u < a1 - 2; u += 8) { put(B.lit, u - 0.7, u + 0.7, faceP0, faceP0 + faceSign * 0.55, 0, h - 0.4, [wc[0] * 1.12, wc[1] * 1.12, wc[2] * 1.12]); put(B.glow, u - 0.12, u + 0.12, faceP0 + faceSign * 0.55, faceP0 + faceSign * 0.62, 2, 5, cTrimDim); }
      put(B.lit, a0 + 0.3, a1 - 0.3, faceP0, faceP0 + faceSign * 0.35, h - 1.3, h - 0.6, [wc[0] * 1.2, wc[1] * 1.2, wc[2] * 1.2]);
    } else if (skin === 'outpost' || skin === 'dune') {
      put(B.lit, a0 + 0.5, a1 - 0.5, faceP0, faceP0 + faceSign * 0.12, 1.2, 2.6, [wc[0] * 0.7, wc[1] * 0.7, wc[2] * 0.7]);
      put(B.glow, a0 + 0.5, a1 - 0.5, faceP0, faceP0 + faceSign * 0.16, 2.6, 2.75, cTrim);
    } else {
      for (let u = a0 + 2; u < a1 - 1; u += 4) put(B.lit, u - 0.08, u + 0.08, faceP0, faceP0 + faceSign * 0.07, 0.4, h - 0.3, [wc[0] * 0.55, wc[1] * 0.55, wc[2] * 0.6]);
    }
    // wall pipe / flickering light panel
    if (skin !== 'outpost' && skin !== 'dune' && skin !== 'moons' && wallRng() < 0.4 && len > 8) put(B.lit, a0 + 1, a1 - 1, faceP0, faceP0 + faceSign * 0.5, 4.3, 4.8, [wc[0] * 0.8, wc[1] * 0.75, wc[2] * 0.7]);
    if (wallRng() < 0.5 && len > 10) { const u = a0 + 3 + wallRng() * (len - 9); put(flick, u, u + 3, faceP0, faceP0 + faceSign * 0.2, 3.2, 3.5, cTrim); }
  }

  // broken outline for natural places: boulders, icicles or flesh folds along the wall (they stick out less than a metre, so no colliders)
  function organicWall(B, put, a0, a1, fc, sg, h, wc) {
    const len = a1 - a0, R = wallRng, low = h < 3;
    const at = (u, p) => { let q; put({ box: (x, y, z) => { q = [x, z]; } }, u, u, p, p, 0, 0, wc); return q; };
    for (let u = a0 + 0.6 + R() * 1.5; u < a1 - 0.5; u += (low ? 3.6 : 2.7) + R() * 3) {
      const v = 0.75 + R() * 0.4, c = [Math.min(1, wc[0] * v), Math.min(1, wc[1] * v), Math.min(1, wc[2] * v)], k = R(), q = at(u, fc - sg * 0.35), t = at(u, fc - sg * 0.75);
      if (skin === 'hive') {
        if (!low && k < 0.4) { // rib: rises along the wall and curls over the room
          const a = at(u, fc + sg * 0.5), b = at(u, fc + sg * 0.95), e = at(u, fc + sg * 2.4), bone = [0.5 * v, 0.44 * v, 0.31 * v];
          B.lit.tube([[a[0], 0, a[1], 0.42], [b[0], 3, b[1], 0.36], [b[0], 5.6, b[1], 0.3], [e[0], 7.6, e[1], 0.1]], bone, [0.72 * v, 0.66 * v, 0.5 * v]);
        } else B.lit.dome(q[0], 0, q[1], 1 + R() * 0.9, (low ? 1 : 2) + R() * (low ? 1.2 : 3), 1 + R() * 0.9, [c[0] * 0.7, c[1] * 0.7, c[2] * 0.7], c, 7, 3);
        if (k > 0.8) { const g = at(u + 0.8, fc + sg * 0.3); B.glow.dome(g[0], 0.2, g[1], 0.45, 0.7, 0.45, [0.3, 0.2, 0.02], k > 0.9 ? [0.85, 0.5, 0.06] : [0.5, 0.66, 0.1], 6, 2); }
        B.lit.dome(t[0], h - 0.1, t[1], 1.1 + R(), 0.6 + R() * 1.3, 1.1 + R(), c, [Math.min(1, c[0] * 1.3), Math.min(1, c[1] * 1.3), Math.min(1, c[2] * 1.3)], 6, 2);
      } else {
        const ice = skin === 'ice', w = 0.9 + R() * 1.1, hh = low ? 0.8 + R() * 1.8 : 1.6 + R() * 5;
        B.lit.cone(q[0], 0, q[1], w, hh, ice ? 5 : 6, c, ice ? 0.35 + R() * 0.4 : 0.3 + R() * 0.35, (R() - 0.5) * 0.7, (R() - 0.5) * 0.7, ice ? 0.12 : 0.26);
        if (k < 0.75) B.lit.cone(t[0], h - 0.2, t[1], 0.8 + R() * 0.9, 0.5 + R() * (low ? 0.9 : 2.2), 5, [Math.min(1, c[0] * 1.35), Math.min(1, c[1] * 1.35), Math.min(1, c[2] * 1.35)], 0.25, (R() - 0.5) * 0.6, (R() - 0.5) * 0.6, 0.25);
        if (!low && k > 0.86) crystals(B, at(u, fc + sg * 0.4), 0.8, 3, R);
      }
    }
  }
  // glowing shard bunch (teal in the belt, pale blue in the ice)
  function crystals(B, p, s, n, R) {
    for (let i = 0; i < n; i++) {
      const a = R() * 6.28, d = i ? s * (0.5 + R() * 0.8) : 0, h = s * (i ? 1.4 + R() * 1.6 : 3.2), k = 0.5 + R() * 0.3;
      B.glow.cone(p[0] + Math.cos(a) * d, 0, p[1] + Math.sin(a) * d, s * (i ? 0.3 : 0.42), h, 5, [cTrim[0] * k, cTrim[1] * k, cTrim[2] * k], 0.62, Math.cos(a) * d * 0.7, Math.sin(a) * d * 0.7, 0, 0.55);
    }
  }

  // ----- rooms: floors & walls (walls follow the outline of the UNION of all floor rects, so overlapping rooms have no divider) -----
  const floorCols = {};
  const solidFloors = floors.map((f, i) => (i >= rooms.length && corridors[i - rooms.length].virtual ? null : f));
  // open intervals along a room side: the side line is open wherever another floor rect lies just outside it
  function sideSegs(r, s, ext0, ext1) {
    let segs = [[ext0, ext1]];
    const sub = (u0, u1) => {
      const nx = [];
      for (const sg of segs) {
        if (u1 <= sg[0] || u0 >= sg[1]) { nx.push(sg); continue; }
        if (u0 > sg[0]) nx.push([sg[0], u0]);
        if (u1 < sg[1]) nx.push([u1, sg[1]]);
      }
      segs = nx;
    };
    for (let i = 0; i < solidFloors.length; i++) {
      const F = solidFloors[i]; if (!F || i === r.id) continue;
      const isRoom = i < rooms.length;
      if (s === 'N') {
        if (F.minZ < r.minZ - 0.05 && F.maxZ > r.minZ - 0.05) sub(F.minX, F.maxX);
        else if (isRoom && i < r.id && Math.abs(F.minZ - r.minZ) < 0.05 && F.maxX > r.minX && F.minX < r.maxX) sub(F.minX - WALL_T, F.maxX + WALL_T);
      } else if (s === 'S') {
        if (F.maxZ > r.maxZ + 0.05 && F.minZ < r.maxZ + 0.05) sub(F.minX, F.maxX);
        else if (isRoom && i < r.id && Math.abs(F.maxZ - r.maxZ) < 0.05 && F.maxX > r.minX && F.minX < r.maxX) sub(F.minX - WALL_T, F.maxX + WALL_T);
      } else if (s === 'W') {
        if (F.minX < r.minX - 0.05 && F.maxX > r.minX - 0.05) sub(F.minZ, F.maxZ);
        else if (isRoom && i < r.id && Math.abs(F.minX - r.minX) < 0.05 && F.maxZ > r.minZ && F.minZ < r.maxZ) sub(F.minZ, F.maxZ);
      } else {
        if (F.maxX > r.maxX + 0.05 && F.minX < r.maxX + 0.05) sub(F.minZ, F.maxZ);
        else if (isRoom && i < r.id && Math.abs(F.maxX - r.maxX) < 0.05 && F.maxZ > r.minZ && F.minZ < r.maxZ) sub(F.minZ, F.maxZ);
      }
    }
    return segs;
  }
  rooms.forEach((r) => {
    const B = rb[r.id];
    const fj = 0.85 + rng() * 0.3;
    const fc = [cFloor[0] * fj, cFloor[1] * fj, cFloor[2] * fj];
    B.lit.box(r.cx, -0.2 - r.floorOff, r.cz, r.w, 0.4, r.d, fc);
    floorCols[r.id] = fc;
    // panel lines
    const lc = [fc[0] * 0.55, fc[1] * 0.55, fc[2] * 0.55];
    if (look && look.sky === 'stars') B.lit.box(r.cx, -3.6, r.cz, r.w - 1, 6.4, r.d - 1, [fc[0] * 0.6, fc[1] * 0.6, fc[2] * 0.6]);   // floating rooms have a visible underside
    if (!organic && skin !== 'moons') for (let x = r.minX + 6; x < r.maxX - 2; x += 6) B.lit.box(x, 0.015, r.cz, 0.18, 0.03, r.d - 0.4, lc);
    if (!organic && skin !== 'moons') for (let z = r.minZ + 6; z < r.maxZ - 2; z += 6) B.lit.box(r.cx, 0.015, z, r.w - 0.4, 0.03, 0.18, lc);
    // accent plates
    const pc = [fc[0] * 1.35, fc[1] * 1.35, fc[2] * 1.35];
    const np = 2 + Math.floor(rng() * 3);
    if (!organic) for (let i = 0; i < np; i++) B.lit.box(r.cx + rng.range(-r.w / 3, r.w / 3), 0.02, r.cz + rng.range(-r.d / 3, r.d / 3), rng.range(3, 6), 0.04, rng.range(3, 6), pc);
    const t = WALL_T;
    const sides = [
      { s: 'N', h: WALL_H, ax: 'z', sg: 1, ext: [r.minX - t, r.maxX + t], fixed: [r.minZ - t, r.minZ] },
      { s: 'S', h: LOW_H, ax: 'z', sg: -1, ext: [r.minX - t, r.maxX + t], fixed: [r.maxZ, r.maxZ + t] },
      { s: 'W', h: WALL_H, ax: 'x', sg: 1, ext: [r.minZ, r.maxZ], fixed: [r.minX - t, r.minX] },
      { s: 'E', h: WALL_H, ax: 'x', sg: -1, ext: [r.minZ, r.maxZ], fixed: [r.maxX, r.maxX + t] },
    ];
    for (const sd of sides) {
      const segs = sideSegs(r, sd.s, sd.ext[0], sd.ext[1]);
      const whole = segs.length === 1 && segs[0][0] === sd.ext[0] && segs[0][1] === sd.ext[1];
      for (const [u0, u1] of segs) {
        if (u1 - u0 < 0.05) continue;
        let x0, x1, z0, z1;
        if (sd.ax === 'z') { x0 = u0; x1 = u1; z0 = sd.fixed[0]; z1 = sd.fixed[1]; } else { z0 = u0; z1 = u1; x0 = sd.fixed[0]; x1 = sd.fixed[1]; }
        addSolid(x0, x1, z0, z1, OPQ);
        wallVis(B, x0, x1, z0, z1, sd.h, sd.ax, sd.sg, skin === 'station' && whole);
      }
    }
    // narrow side connectors get door posts + a threshold strip
    for (const d of r.doors) {
      if (d.wide) continue;
      const sd = sides.find((q) => q.s === d.side);
      const c = d.along === 'x' ? d.x : d.z;
      const post = (u) => {
        if (d.along === 'x') B.glow.box(u, sd.h / 2, (sd.fixed[0] + sd.fixed[1]) / 2, 0.5, sd.h, WALL_T + 0.2, cTrim);
        else B.glow.box((sd.fixed[0] + sd.fixed[1]) / 2, sd.h / 2, u, WALL_T + 0.2, sd.h, 0.5, cTrim);
      };
      post(c - d.w / 2 + 0.25); post(c + d.w / 2 - 0.25);
      if (d.along === 'x') B.glow.box(c, 0.04, (sd.fixed[0] + sd.fixed[1]) / 2, d.w - 1, 0.06, 0.4, cTrimDim);
      else B.glow.box((sd.fixed[0] + sd.fixed[1]) / 2, 0.04, c, 0.4, 0.06, d.w - 1, cTrimDim);
    }
  });

  // corridors (overlap edges are virtual: the overlapped floor already exists)
  for (const c of corridors) {
    if (c.virtual) continue;
    const B = rb[c.a.id];
    const t = WALL_T, hw = c.w / 2, CW = c.w;
    const fc = c.wide ? [cFloor[0] * 1.05, cFloor[1] * 1.05, cFloor[2] * 1.05] : [cFloor[0] * 0.9, cFloor[1] * 0.9, cFloor[2] * 0.9];
    const len = c.to - c.from;
    if (c.axis === 'x') {
      B.lit.box((c.from + c.to) / 2, -0.2, c.c, len, 0.4, CW, fc);
      addSolid(c.from, c.to, c.c - hw - t, c.c - hw, OPQ); addSolid(c.from, c.to, c.c + hw, c.c + hw + t, OPQ);
      wallVis(B, c.from, c.to, c.c - hw - t, c.c - hw, WALL_H, 'z', 1, false);
      wallVis(B, c.from, c.to, c.c + hw, c.c + hw + t, LOW_H, 'z', -1, false);
      if (!c.wide) for (let x = c.from + 3; x < c.to - 1; x += 5) { B.glow.box(x, 0.03, c.c - hw + 1.6, 1.2, 0.06, 0.3, cTrimDim); B.glow.box(x, 0.03, c.c + hw - 1.6, 1.2, 0.06, 0.3, cTrimDim); }
    } else {
      B.lit.box(c.c, -0.2, (c.from + c.to) / 2, CW, 0.4, len, fc);
      addSolid(c.c - hw - t, c.c - hw, c.from, c.to, OPQ); addSolid(c.c + hw, c.c + hw + t, c.from, c.to, OPQ);
      wallVis(B, c.c - hw - t, c.c - hw, c.from, c.to, WALL_H, 'x', 1, false);
      wallVis(B, c.c + hw, c.c + hw + t, c.from, c.to, WALL_H, 'x', -1, false);
      if (!c.wide) for (let z = c.from + 3; z < c.to - 1; z += 5) { B.glow.box(c.c - hw + 1.6, 0.03, z, 0.3, 0.06, 1.2, cTrimDim); B.glow.box(c.c + hw - 1.6, 0.03, z, 0.3, 0.06, 1.2, cTrimDim); }
    }
  }

  // ----- occupancy helpers -----
  // curved rooms: corner fillets / wall bumps are 'voids' (solid wall mass) inside the bounding rect
  function inVoid(r, x, z, m) { const fs = r.fills; if (fs) for (let i = 0; i < fs.length; i++) if (fs[i].test(x, z, m)) return true; return false; }
  const inRoomMargin = (r, x, z, m) => x > r.minX + m && x < r.maxX - m && z > r.minZ + m && z < r.maxZ - m && !inVoid(r, x, z, m);
  for (const r of rooms) {
    for (const d of r.doors) {
      if (d.side === 'O') { // overlap portal: keep the shared zone clear of props
        const n = Math.max(1, Math.round(d.w / 8));
        for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : -d.w / 2 + 4 + (d.w - 8) * i / (n - 1); r.occupied.push({ x: d.along === 'x' ? d.x + u : d.x, z: d.along === 'z' ? d.z + u : d.z, r: 7, door: true }); }
        continue;
      }
      const ux = d.side === 'E' ? -1 : d.side === 'W' ? 1 : 0, uz = d.side === 'S' ? -1 : d.side === 'N' ? 1 : 0;
      const n = Math.max(1, Math.round(d.w / 6));
      for (let i = 0; i < n; i++) {
        const u = n === 1 ? 0 : -d.w / 2 + 3.5 + (d.w - 7) * i / (n - 1);
        r.occupied.push({ x: d.x + ux * 6 + (ux ? 0 : u), z: d.z + uz * 6 + (uz ? 0 : u), r: 7, door: true });
      }
    }
  }
  const freeAt = (r, x, z, rad, pad) => {
    if (r.fills && inVoid(r, x, z, rad)) return false;
    for (const o of r.occupied) { const dx = x - o.x, dz = z - o.z, rr = rad + o.r + (o.door ? Math.min(pad, 1) : pad); if (dx * dx + dz * dz < rr * rr) return false; }
    for (const q of r.ovWith) for (const o of q.occupied) { const dx = x - o.x, dz = z - o.z, rr = rad + o.r + (o.door ? Math.min(pad, 1) : pad); if (dx * dx + dz * dz < rr * rr) return false; }
    return true;
  };
  const inOther = (r, x, z, m) => { if (r.fills && inVoid(r, x, z, m + 1)) return true; for (const o of r.ovWith) if (x > o.minX - m && x < o.maxX + m && z > o.minZ - m && z < o.maxZ + m) return true; return false; };
  function findSpot(r, rad, wallMargin, rr, pad = 1, near = null, nearR = 0) {
    for (let i = 0; i < 160; i++) {
      let x, z;
      if (near && i < 40) { x = near.x + rr.range(-nearR, nearR); z = near.z + rr.range(-nearR, nearR); }
      else { x = rr.range(r.minX + wallMargin, r.maxX - wallMargin); z = rr.range(r.minZ + wallMargin, r.maxZ - wallMargin); }
      if (!inRoomMargin(r, x, z, wallMargin)) continue;
      if (freeAt(r, x, z, rad, pad)) return { x, z };
    }
    for (let i = 0; i < 200; i++) { const x = rr.range(r.minX + 3, r.maxX - 3), z = rr.range(r.minZ + 3, r.maxZ - 3); if (freeAt(r, x, z, rad, 0)) return { x, z }; }
    return { x: r.cx + rr.range(-3, 3), z: r.cz + rr.range(-3, 3) };
  }

  // ===== v8 curved spaces: rounded / oval / cave outlines (corner fillets + wall bumps as solid wall mass) and curved interior walls =====
  // Collision: every curve is a chain of short oriented slab solids (s.ob) tested in their local frame; the bounding rect, floors, doors stay untouched.
  const shRng = makeRng(baseSeed + 8128);
  function addOb(x0, z0, x1, z1, th, cls, prop) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1e-6;
    const ax = dx / len, az = dz / len, hl = len / 2, hw = th / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ex = Math.abs(ax) * hl + Math.abs(az) * hw, ez = Math.abs(az) * hl + Math.abs(ax) * hw;
    const s = addSolid(cx - ex, cx + ex, cz - ez, cz + ez, cls, prop);
    s.ob = { cx, cz, ax, az, hl, hw };
    return s;
  }
  const scale3 = (c, k) => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
  // wall mass: polygon fan from `ref` over the arc points `pts`; slab colliders along the arc, pushed outward away from (inx,inz)
  function wallMass(r, ref, pts, h, inx, inz) {
    const B = rb[r.id], cw = scale3(cWall, 0.92 + shRng() * 0.16), cap = scale3(cw, 1.5);
    const top = [0, 1, 0];
    for (let i = 0; i + 1 < pts.length; i++) {
      const p = pts[i], q = pts[i + 1];
      B.lit.tri([ref[0], h, ref[1]], [p[0], h, p[1]], [q[0], h, q[1]], top, cap);
      const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz) || 1;
      let nx = dz / len, nz = -dx / len;
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
      if (nx * (inx - mx) + nz * (inz - mz) < 0) { nx = -nx; nz = -nz; }
      const k = 0.94 + 0.08 * (i & 1), cc = scale3(cw, k), nn = [nx, 0, nz];
      B.lit.tri([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], h, q[1]], nn, cc);
      B.lit.tri([p[0], 0, p[1]], [q[0], h, q[1]], [p[0], h, p[1]], nn, cc);
      if (organic) {
        const v = 0.8 + shRng() * 0.4, c = scale3(cw, v), px = mx - nx * 0.5, pz = mz - nz * 0.5;
        if (skin === 'hive') B.lit.dome(px, 0, pz, 1.4, h * (0.35 + shRng() * 0.4), 1.4, scale3(c, 0.7), c, 7, 3); else B.lit.cone(px, 0, pz, 1.4, h * (0.3 + shRng() * 0.6), 5, c, 0.4, 0, 0, 0.2);
        if (i & 1) { if (skin === 'hive') B.lit.dome(px - nx, h - 0.1, pz - nz, 1.4, 1.1, 1.4, c, cap, 6, 2); else B.lit.cone(px - nx, h - 0.1, pz - nz, 1.3, 0.8 + shRng() * 1.4, 5, cap, 0.3, 0, 0, 0.25); }
      } else {
      // base glow trim, slightly proud of the wall face
      const o = 0.1, y0 = 0.25, y1 = 0.45;
      B.glow.tri([p[0] + nx * o, y0, p[1] + nz * o], [q[0] + nx * o, y0, q[1] + nz * o], [q[0] + nx * o, y1, q[1] + nz * o], nn, cTrimDim);
      B.glow.tri([p[0] + nx * o, y0, p[1] + nz * o], [q[0] + nx * o, y1, q[1] + nz * o], [p[0] + nx * o, y1, p[1] + nz * o], nn, cTrimDim);
      if (h > 4) {
        const y2 = h - 1.0, y3 = h - 0.85;
        B.glow.tri([p[0] + nx * o, y2, p[1] + nz * o], [q[0] + nx * o, y2, q[1] + nz * o], [q[0] + nx * o, y3, q[1] + nz * o], nn, cTrimDim);
        B.glow.tri([p[0] + nx * o, y2, p[1] + nz * o], [q[0] + nx * o, y3, q[1] + nz * o], [p[0] + nx * o, y3, p[1] + nz * o], nn, cTrimDim);
      } }
      // collider slab: inner face on the chord, extending away from the room
      const T = 2.2;
      addOb(p[0] - nx * T / 2, p[1] - nz * T / 2, q[0] - nx * T / 2, q[1] - nz * T / 2, T, OPQ, false);
    }
  }
  function cornerOK(r, sx, sz, rx, rz) {
    const cx = sx > 0 ? r.maxX : r.minX, cz = sz > 0 ? r.maxZ : r.minZ;
    const x0 = Math.min(cx, cx - sx * (rx + 1.5)), x1 = Math.max(cx, cx - sx * (rx + 1.5));
    const z0 = Math.min(cz, cz - sz * (rz + 1.5)), z1 = Math.max(cz, cz - sz * (rz + 1.5));
    for (let i = 0; i < floors.length; i++) {
      if (i === r.id) continue; const F = floors[i];
      if (F.minX < x1 - 0.05 && F.maxX > x0 + 0.05 && F.minZ < z1 - 0.05 && F.maxZ > z0 + 0.05) return false;
    }
    const sg = r._sg || (r._sg = { N: sideSegs(r, 'N', r.minX - WALL_T, r.maxX + WALL_T), S: sideSegs(r, 'S', r.minX - WALL_T, r.maxX + WALL_T), W: sideSegs(r, 'W', r.minZ, r.maxZ), E: sideSegs(r, 'E', r.minZ, r.maxZ) });
    const cov = (side, a, b) => { for (const q of sg[side]) if (q[0] <= a + 0.01 && q[1] >= b - 0.01) return true; return false; };
    const hs = sz > 0 ? 'S' : 'N', vs = sx > 0 ? 'E' : 'W';
    return cov(hs, Math.min(cx, cx - sx * (rx + 1.5)), Math.max(cx, cx - sx * (rx + 1.5))) && cov(vs, Math.min(cz, cz - sz * (rz + 1.5)), Math.max(cz, cz - sz * (rz + 1.5)));
  }
  function addCorner(r, sx, sz, rx, rz) {
    const cx = sx > 0 ? r.maxX : r.minX, cz = sz > 0 ? r.maxZ : r.minZ;
    const acx = cx - sx * rx, acz = cz - sz * rz;
    const n = Math.max(5, Math.ceil(Math.max(rx, rz) / 2.0)), pts = [];
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2; pts.push([acx + sx * rx * Math.cos(a), acz + sz * rz * Math.sin(a)]); }
    const mr = Math.min(rx, rz);
    const test = (x, z, m) => {
      let qx = (x - acx) * sx, qz = (z - acz) * sz;
      if (qx < -m || qz < -m) return false;
      if (qx < 0) qx = 0; if (qz < 0) qz = 0;
      return Math.hypot(qx / rx, qz / rz) * mr > mr - m;
    };
    (r.fills || (r.fills = [])).push({ test, poly: [[cx, cz]].concat(pts), arc: pts });
    wallMass(r, [cx, cz], pts, sz > 0 ? LOW_H : WALL_H, r.cx, r.cz);
  }
  // circular-segment bump into the room from a closed wall stretch: side, chord centre u, half chord a, height hh
  function addBump(r, side, u, a, hh) {
    const hz = side === 'N' || side === 'S';
    const wallC = side === 'N' ? r.minZ : side === 'S' ? r.maxZ : side === 'W' ? r.minX : r.maxX;
    const nrm = side === 'N' || side === 'W' ? 1 : -1; // room-ward
    const R = (a * a + hh * hh) / (2 * hh), back = R - hh;
    const W = (uu, vv) => (hz ? [uu, wallC + nrm * vv] : [wallC + nrm * vv, uu]); // u along the wall, v room-ward distance
    const cu = u, cv = -back, al = Math.atan2(a, back), n = Math.max(6, Math.ceil(R * al * 2 / 2.2)), pts = [];
    for (let i = 0; i <= n; i++) { const ps = -al + 2 * al * i / n; pts.push(W(cu + R * Math.sin(ps), cv + R * Math.cos(ps))); }
    const test = (x, z, m) => {
      const uu = hz ? x : z, vv = (hz ? z - wallC : x - wallC) * nrm;
      if (vv < -m || Math.abs(uu - u) > a + m) return false;
      return Math.hypot(uu - cu, vv - cv) < R + m;
    };
    (r.fills || (r.fills = [])).push({ test, poly: pts.slice(), arc: pts });
    const mid = W(u, 0);
    wallMass(r, mid, pts, side === 'S' ? LOW_H : WALL_H, r.cx, r.cz);
  }
  function buildOutline(r) {
    if (r.w < 26 || r.d < 26) return;
    const roll = shRng();
    const kind = roll < 0.4 ? 'rect' : roll < 0.65 ? 'round' : roll < 0.8 ? 'oval' : 'cave';
    r.shape = kind;
    const used = { N: [], S: [], W: [], E: [] };
    if (kind !== 'rect') {
      const base = shRng.range(6, 13);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        if (kind === 'cave' && shRng() < 0.35) continue;
        const cands = kind === 'oval' ? [0.96, 0.7, 0.5, 0.36] : [1, 0.7, 0.5];
        for (const f of cands) {
          let rx, rz;
          if (kind === 'oval') { rx = r.w / 2 * f; rz = r.d / 2 * f; } else { const m = kind === 'cave' ? shRng.range(5, 10) : base; rx = m * f; rz = m * f * shRng.range(0.9, 1.15); }
          if (rx < 4.5 || rz < 4.5) continue;
          if (cornerOK(r, sx, sz, rx, rz)) {
            addCorner(r, sx, sz, rx, rz);
            used[sz > 0 ? 'S' : 'N'].push(sx > 0 ? [r.maxX - rx - 3, r.maxX + 3] : [r.minX - 3, r.minX + rx + 3]);
            used[sx > 0 ? 'E' : 'W'].push(sz > 0 ? [r.maxZ - rz - 3, r.maxZ + 3] : [r.minZ - 3, r.minZ + rz + 3]);
            break;
          }
        }
      }
    }
    if (kind === 'cave' || (kind === 'rect' && shRng() < 0.25)) {
      const nb = 1 + Math.floor(shRng() * 3);
      for (let k = 0; k < nb; k++) {
        const side = 'NSWE'[Math.floor(shRng() * 4)];
        const hz = side === 'N' || side === 'S';
        const sg = (r._sg = r._sg || { N: sideSegs(r, 'N', r.minX - WALL_T, r.maxX + WALL_T), S: sideSegs(r, 'S', r.minX - WALL_T, r.maxX + WALL_T), W: sideSegs(r, 'W', r.minZ, r.maxZ), E: sideSegs(r, 'E', r.minZ, r.maxZ) })[side];
        if (!sg.length) continue;
        const q = sg[Math.floor(shRng() * sg.length)];
        const L = shRng.range(9, 16), hh = shRng.range(2.6, 4.6), a = L / 2;
        const lo = Math.max(q[0], hz ? r.minX : r.minZ) + 5 + a, hi = Math.min(q[1], hz ? r.maxX : r.maxZ) - 5 - a;
        if (hi < lo) continue;
        const u = shRng.range(lo, hi);
        if (used[side].some((v) => u + a + 2 > v[0] && u - a - 2 < v[1])) continue;
        const wallC = side === 'N' ? r.minZ : side === 'S' ? r.maxZ : side === 'W' ? r.minX : r.maxX, nrm = side === 'N' || side === 'W' ? 1 : -1;
        const x0 = hz ? u - a : Math.min(wallC, wallC + nrm * (hh + 1)), x1 = hz ? u + a : Math.max(wallC, wallC + nrm * (hh + 1));
        const z0 = hz ? Math.min(wallC, wallC + nrm * (hh + 1)) : u - a, z1 = hz ? Math.max(wallC, wallC + nrm * (hh + 1)) : u + a;
        let bad = false;
        for (let i = 0; i < floors.length; i++) { if (i === r.id) continue; const F = floors[i]; if (F.minX < x1 + 1 && F.maxX > x0 - 1 && F.minZ < z1 + 1 && F.maxZ > z0 - 1) { bad = true; break; } }
        for (const d of r.doors) if (d.side === side && Math.abs((d.along === 'x' ? d.x : d.z) - u) < d.w / 2 + a + 6) bad = true;
        if (bad) continue;
        used[side].push([u - a, u + a]);
        addBump(r, side, u, a, hh);
        r.shape = 'cave';
      }
    }
  }
  // curved interior wall: chain of slabs along an arc (centre cx,cz radius R from angle a0 to a1)
  function arcChain(r, cx, cz, R, a0, a1, th, h, cls, style) {
    const B = rb[r.id], n = Math.max(3, Math.ceil(R * Math.abs(a1 - a0) / 3.4)), pts = [];
    for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; pts.push([cx + R * Math.cos(a), cz + R * Math.sin(a)]); }
    const col = style === 'cover' ? C(pal.prop, 0.85 + shRng() * 0.2) : scale3(cWall, 0.95 + shRng() * 0.15), capc = scale3(col, 1.45);
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[i + 1];
      const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2, len = Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.45, rot = Math.atan2(-(q[1] - p[1]), q[0] - p[0]);
      B.lit.box(mx, h / 2, mz, len, h, th, scale3(col, 0.94 + 0.08 * (i & 1)), rot);
      B.lit.box(mx, h + 0.15, mz, len, 0.3, th + 0.25, capc, rot);
      if (style === 'cover') B.glow.box(mx, h - 0.5, mz, len * 0.9, 0.35, th + 0.1, i & 1 ? [0.95, 0.72, 0.1] : [0.12, 0.12, 0.13], rot);
      else if (organic) { const v = 0.8 + shRng() * 0.4; if (skin === 'hive') B.lit.dome(mx, h - 0.4, mz, len * 0.55, 1.5, 1.1, scale3(col, v), scale3(col, v * 1.3), 7, 2); else B.lit.cone(mx, h - 0.2, mz, 1.2, 0.8 + shRng() * 1.6, 5, scale3(capc, v), 0.3, 0, 0, 0.25); }
      else { B.glow.box(mx, 0.35, mz, len - 0.2, 0.2, th + 0.12, cTrimDim, rot); B.glow.box(mx, h - 0.9, mz, len - 0.3, 0.14, th + 0.1, cTrimDim, rot); }
      addOb(p[0], p[1], q[0], q[1], th + 0.25, cls, true);
      r.occupied.push({ x: mx, z: mz, r: 2.6 });
    }
    // ends: cap posts + path nodes just beyond the ends
    for (const [e, f] of [[pts[0], pts[1]], [pts[n], pts[n - 1]]]) {
      B.lit.box(e[0], h / 2 + 0.1, e[1], th + 0.5, h + 0.2, th + 0.5, capc);
      const dx = e[0] - f[0], dz = e[1] - f[1], l = Math.hypot(dx, dz) || 1;
      (r.curveNodes || (r.curveNodes = [])).push({ x: e[0] + dx / l * 3.6, z: e[1] + dz / l * 3.6 });
    }
    (r.curves || (r.curves = [])).push(pts.map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]));
    return pts;
  }
  function arcClear(r, cx, cz, R, a0, a1, pad) {
    const n = Math.max(4, Math.ceil(R * Math.abs(a1 - a0) / 2.2));
    for (let i = 0; i <= n; i++) {
      const a = a0 + (a1 - a0) * i / n, x = cx + R * Math.cos(a), z = cz + R * Math.sin(a);
      if (!inRoomMargin(r, x, z, pad) || inOther(r, x, z, pad) || !freeAt(r, x, z, 1.6, 1.2) || (r.type === 'start' && Math.hypot(x - r.cx, z - r.cz) < 15)) return false;
    }
    return true;
  }
  function buildFeatures(r) {
    if (r.setpiece || r.w < 30 || r.d < 30 || (mission && r.type === 'boss')) return;
    const pr = r.type === 'combat' || r.type === 'boss' || r.type === 'empty' ? 0.55 : r.type === 'start' ? 0.2 : 0.3;
    if (shRng() >= pr) return;
    const nf = r.w * r.d > 2200 && shRng() < 0.4 ? 2 : 1;
    for (let f = 0; f < nf; f++) {
      const kind = ['arc', 'crescent', 'ring', 'pillars', 'crescent'][Math.floor(shRng() * 5)];
      for (let t = 0; t < 18; t++) {
        const cx = shRng.range(r.minX + 12, r.maxX - 12), cz = shRng.range(r.minZ + 12, r.maxZ - 12), ph = shRng.range(0, Math.PI * 2);
        if (kind === 'arc') {
          const R = shRng.range(9, 15), span = shRng.range(1.7, 2.6), th = 1.6;
          if (!arcClear(r, cx, cz, R, ph, ph + span, 7)) continue;
          arcChain(r, cx, cz, R, ph, ph + span, th, 4.6, OPQ, 'wall'); break;
        } else if (kind === 'crescent') {
          const R = shRng.range(7, 11), span = shRng.range(1.4, 2.1);
          if (!arcClear(r, cx, cz, R, ph, ph + span, 6)) continue;
          arcChain(r, cx, cz, R, ph, ph + span, 1.3, 2.0, LOW, 'cover'); break;
        } else if (kind === 'ring') {
          const R = shRng.range(8, 10.5), g = 9.5 / R;
          if (r.w < 2 * R + 20 || r.d < 2 * R + 20) continue;
          if (!arcClear(r, cx, cz, R, ph + g / 2, ph + Math.PI - g / 2, 7) || !arcClear(r, cx, cz, R, ph + Math.PI + g / 2, ph + 2 * Math.PI - g / 2, 7)) continue;
          arcChain(r, cx, cz, R, ph + g / 2, ph + Math.PI - g / 2, 1.6, 4.2, OPQ, 'wall');
          arcChain(r, cx, cz, R, ph + Math.PI + g / 2, ph + 2 * Math.PI - g / 2, 1.6, 4.2, OPQ, 'wall'); break;
        } else {
          const R = shRng.range(7.5, 11), N = 6 + Math.floor(shRng() * 4);
          let ok = true; const ps = [];
          for (let i = 0; i < N; i++) { const a = ph + i * Math.PI * 2 / N, x = cx + R * Math.cos(a), z = cz + R * Math.sin(a); if (!inRoomMargin(r, x, z, 7) || inOther(r, x, z, 6) || !freeAt(r, x, z, 1.6, 1.2) || (r.type === 'start' && Math.hypot(x - r.cx, z - r.cz) < 15)) { ok = false; break; } ps.push([x, z]); }
          if (!ok) continue;
          for (const p of ps) addProp(r, 'pillar', p[0], p[1]);
          (r.curves || (r.curves = [])).push(ps.concat([ps[0]]).map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10])); break;
        }
      }
    }
  }

  // ----- props -----
  const cSand = look ? C(look.drift) : C(defId === 'outpost' ? 0x7e6442 : defId === 'bunker' ? 0x6a4f34 : 0x5c4f3e);
  const propRng = makeRng(baseSeed + 4242);
  function addDestr(r, kind, x0, x1, z0, z1, cls, size, y, emit) {
    const s = addSolid(x0, x1, z0, z1, cls, true);
    s.destructible = true; s.hp = s.maxHp = HP[kind]; s.kind = kind; s.roomIdx = r.id; s.size = size; s.y = y; s.emit = emit;
    dB[r.id].list.push(s);
    return s;
  }
  const cRock = C(pal.prop, 0.95), cBone = [0.34, 0.29, 0.2], cAmber = [0.8, 0.4, 0.05];
  // a pillar / wall slab / tank rebuilt from the world's own material. Returns false where the stock metal version is right
  function skinProp(B, kind, x, z, len, alongX) {
    const L = B.lit, G = B.glow, R = propRng, v = 0.88 + R() * 0.24, c = scale3(cRock, v), hi = scale3(cRock, 1.4);
    if (kind === 'pillar') {
      if (skin === 'moons') { L.cone(x, 0, z, 1.75, 0.8, 8, hi, 0.9); L.cone(x, 0.8, z, 1.25, 5.6, 8, c, 0.86); L.cone(x, 6.3, z, 1.3, 0.8, 8, hi, 1.2); G.cone(x, 4.6, z, 1.22, 0.3, 8, cTrimDim, 0.98); return true; }
      if (skin === 'hive') { L.cone(x, 0, z, 1.6, 1.2, 7, scale3(c, 0.7), 0.65); L.cone(x, 1, z, 1, 4.4, 7, c, 0.75, 0, 0, 0.1); L.dome(x, 5.2, z, 2.1, 1.7, 2.1, scale3(c, 0.8), scale3(cBone, 0.9), 9, 3); G.cone(x, 4.9, z, 1.9, 0.3, 9, [0.42, 0.55, 0.08], 1.05); return true; }
      if (!organic) return false;
      L.cone(x, 0, z, 1.9, 1.2, 7, scale3(c, 0.85), 0.7, 0, 0, 0.2); L.cone(x, 0.6, z, 1.45, 5.6 + R() * 1.8, 7, c, 0.5, (R() - 0.5) * 0.9, (R() - 0.5) * 0.9, 0.16);
      if (R() < 0.35) crystals(B, [x + 1.1, z + 1.2], 0.7, 3, R); return true;
    }
    if (kind === 'bulkhead') {
      if (!organic) return false;
      const n = Math.round(len / 1.5); L.box(x, 1.5, z, alongX ? len - 0.6 : 1.3, 3, alongX ? 1.3 : len - 0.6, scale3(c, 0.7));
      for (let i = 0; i <= n; i++) {
        const u = -len / 2 + 0.7 + (len - 1.4) * i / n, px = alongX ? x + u : x, pz = alongX ? z : z + u, k = 0.85 + R() * 0.35, h = 3.8 + R() * 2.6;
        if (skin === 'hive') { L.dome(px, 0, pz, 1.05, h, 1.05, scale3(c, 0.6 * k), scale3(c, 1.15 * k), 7, 3); if (i % 3 === 1) G.dome(px + (alongX ? 0 : 0.85), 1.6, pz + (alongX ? 0.85 : 0), 0.4, 0.5, 0.4, [0.3, 0.16, 0.01], scale3(cAmber, 0.8), 6, 2); }
        else L.cone(px, 0, pz, 1.15, h, skin === 'ice' ? 5 : 6, scale3(c, k), 0.45, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5, 0.18);
      }
      return true;
    }
    // tank
    if (skin === 'moons') { L.box(x, 0.35, z, 3.4, 0.7, 3.4, hi); L.cone(x, 0.7, z, 1.5, 5.6, 4, c, 0.6); G.box(x, 0.75, z, 2.7, 0.12, 2.7, cTrimDim); return true; }
    if (skin === 'asteroid') { L.cone(x, 0, z, 2, 1.2, 7, c, 0.6, 0, 0, 0.2); crystals(B, [x, z], 1.35, 6, R); return true; }
    if (skin === 'ice') { L.cone(x, 0, z, 1.9, 4.4, 5, scale3(c, 1.25), 0.55, 0.3, 0.2, 0.15); L.cone(x + 1, 0, z + 0.8, 1, 2.2, 5, c, 0.4, 0.4, 0.3, 0.15); return true; }
    if (skin === 'hive') { L.dome(x, 0, z, 1.8, 3.6, 1.8, scale3(c, 0.6), scale3(c, 1.3), 9, 4); for (let i = 0; i < 5; i++) { const a = i * 1.26 + R(), y = 0.8 + R() * 1.6; G.dome(x + Math.cos(a) * 1.55, y, z + Math.sin(a) * 1.55, 0.42, 0.5, 0.42, [0.32, 0.2, 0.02], cAmber, 6, 2); } return true; }
    return false;
  }
  function addProp(r, kind, x, z) {
    const B = rb[r.id];
    const L = B.lit, G = B.glow;
    const rot = propRng.range(0, Math.PI);
    let rad = 2;
    const cr = C(propRng() < 0.5 ? pal.crate : pal.crate2, 0.85 + propRng() * 0.3);
    const linearOcc = (len, alongX) => {
      const n = Math.ceil(len / 2.4) + 1;
      for (let i = 0; i < n; i++) { const u = -len / 2 + len * i / (n - 1); r.occupied.push({ x: x + (alongX ? u : 0), z: z + (alongX ? 0 : u), r: 1.5 }); }
    };
    if (kind === 'crate') {
      const s = propRng.range(2, 3.2); rad = s * 0.75;
      const tall = propRng() < 0.45; // stacked/tall crates are opaque; single crates are low cover
      const topper = !tall && propRng() < 0.3;
      addDestr(r, 'crate', x - rad, x + rad, z - rad, z + rad, tall ? OPQ : LOW, s * 2, tall ? s * 1.1 : s * 0.5, (L, G) => {
        if (skin === 'hive') { // egg pod: the breakable cover of the living world
          L.dome(x, 0, z, s * 0.72, s * (tall ? 1.9 : 1.05), s * 0.72, scale3(cr, 0.7), scale3(cr, 1.5), 9, 4); G.dome(x, s * 0.1, z, s * 0.6, s * (tall ? 1.96 : 1.12), s * 0.22, [0.24, 0.14, 0.02], cAmber, 8, 3); return;
        }
        if (skin === 'ice') L.dome(x, s * (tall ? 2 : 1) - 0.05, z, s * 0.62, 0.5, s * 0.62, cSand, cSand, 7, 2);
        L.box(x, s / 2, z, s, s, s, cr, rot);
        G.box(x, s * 0.55, z, s * 1.04, 0.18, s * 1.04, cTrimDim, rot);
        // destructible hazard stripe on the lid so breakable cover reads differently from walls
        G.box(x, s + 0.02, z, s * 0.9, 0.05, s * 0.18, [0.95, 0.72, 0.1], rot);
        if (tall) {
          L.box(x + 0.1, s * 1.5, z, s * 0.9, s, s * 0.9, [cr[0] * 1.1, cr[1] * 1.1, cr[2] * 1.1], rot + 0.3);
          L.box(x, s * 2.15, z, s * 0.6, s * 0.3, s * 0.6, [cr[0] * 1.2, cr[1] * 1.2, cr[2] * 1.2], rot + 0.5);
          G.box(x + 0.1, s * 1.6, z, s * 0.94, 0.14, s * 0.94, cTrimDim, rot + 0.3);
        } else if (topper) L.box(x + 0.2, s + s * 0.15, z, s * 0.6, s * 0.3, s * 0.6, [cr[0] * 1.15, cr[1] * 1.15, cr[2] * 1.15], rot + 0.5);
      });
    } else if (kind === 'pillar') {
      rad = 1.2;
      if (!skinProp(B, kind, x, z)) {
        L.box(x, 3.5, z, 2.2, 7, 2.2, C(pal.prop, 1));
        L.box(x, 0.4, z, 3, 0.8, 3, C(pal.prop, 1.3));
        G.box(x, 1.6, z, 2.3, 0.2, 2.3, cTrim); G.box(x, 5.8, z, 2.3, 0.2, 2.3, cTrim);
      }
      addSolid(x - 1.4, x + 1.4, z - 1.4, z + 1.4, OPQ, true);
    } else if (kind === 'husk') {
      rad = 2.6;
      const hc = C(pal.husk, 0.9 + propRng() * 0.3);
      const cs = Math.cos(rot), sn = Math.sin(rot);
      const rp = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
      let p = rp(0, 0); L.box(p[0], 1.3, p[1], 2.8, 1.9, 2.4, hc, rot);
      p = rp(0, 0); L.box(p[0], 2.9, p[1], 2.2, 1.4, 1.9, [hc[0] * 0.9, hc[1] * 0.9, hc[2] * 0.9], rot + 0.1);
      p = rp(1.8, 1.4); L.box(p[0], 0.5, p[1], 1.0, 0.9, 3.6, [hc[0] * 0.8, hc[1] * 0.8, hc[2] * 0.8], rot + 0.2);
      p = rp(-1.6, -2.0); L.box(p[0], 0.45, p[1], 1.0, 0.9, 3.4, [hc[0] * 0.8, hc[1] * 0.8, hc[2] * 0.8], rot - 0.3);
      p = rp(-1.9, 1.6); L.box(p[0], 0.9, p[1], 1.4, 1.8, 0.8, [hc[0] * 1.2, hc[1] * 1.1, hc[2] * 1.0], rot);
      p = rp(0.4, 1.3); G.box(p[0], 3.7, p[1], 0.35, 0.3, 0.35, C(0xff6a20, 0.9), rot);
      if (propRng() < 0.5) { p = rp(0.5, 0.2); flick.box(p[0], 3.8, p[1], 0.3, 0.3, 0.3, C(0xff4020), rot); }
      addSolid(x - 2.3, x + 2.3, z - 2.3, z + 2.3, OPQ, true);
    } else if (kind === 'console') {
      rad = 1.5;
      addDestr(r, 'console', x - 1.6, x + 1.6, z - 1.6, z + 1.6, LOW, 2.6, 1, (L, G, GL, F) => {
        L.box(x, 0.65, z, 2.6, 1.3, 1.3, C(pal.prop, 0.9), rot);
        L.box(x, 1.5, z, 2.4, 0.15, 1.1, C(pal.prop, 0.6), rot);
        F.box(x, 1.9, z, 2.0, 0.6, 0.12, cTrim, rot);
      });
    } else if (kind === 'barrier') { // low striped cover wall: blocks movement, soaks most of a shot, sight passes
      const len = propRng.range(8, 13), th = 1.7, alongX = propRng() < 0.5;
      const sx = alongX ? len : th, sz = alongX ? th : len;
      const bcol = C(pal.prop, 0.8 + propRng() * 0.2);
      addDestr(r, 'barrier', x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, LOW, len, 1.1, (L, G) => {
        L.box(x, 1.1, z, sx, 2.2, sz, bcol);
        L.box(x, 2.3, z, sx + 0.3, 0.2, sz + 0.3, C(pal.prop, 1.35));
        const ns = Math.max(3, Math.round(len / 1.6));
        for (let i = 0; i < ns; i++) {
          const u0 = -len / 2 + len * i / ns, uw = len / ns, um = u0 + uw / 2;
          const col = i % 2 ? [0.95, 0.72, 0.1] : [0.12, 0.12, 0.13];
          if (alongX) G.box(x + um, 1.35, z, uw, 0.7, th + 0.08, col); else G.box(x, 1.35, z + um, th + 0.08, 0.7, uw, col);
        }
      });
      linearOcc(len, alongX);
      return;
    } else if (kind === 'bulkhead') { // tall opaque wall slab: breaks line of sight
      const len = propRng.range(8, 13), th = 1.6, alongX = propRng() < 0.5;
      const sx = alongX ? len : th, sz = alongX ? th : len;
      if (skinProp(B, kind, x, z, len, alongX)) { addSolid(x - sx / 2 - 0.1, x + sx / 2 + 0.1, z - sz / 2 - 0.1, z + sz / 2 + 0.1, OPQ, true); linearOcc(len, alongX); return; }
      const pc = C(pal.prop, 0.95);
      L.box(x, 2.75, z, sx, 5.5, sz, pc);
      L.box(x, 5.65, z, sx + 0.3, 0.3, sz + 0.3, C(pal.prop, 1.45));
      const ns = Math.max(2, Math.floor(len / 3.2));
      for (let i = 0; i < ns; i++) {
        const um = -len / 2 + len * (i + 0.5) / ns;
        if (alongX) { G.box(x + um, 2.9, z, 0.3, 4.0, th + 0.12, cTrimDim); } else { G.box(x, 2.9, z + um, th + 0.12, 4.0, 0.3, cTrimDim); }
      }
      if (alongX) G.box(x, 0.45, z, sx + 0.1, 0.2, sz + 0.1, cTrim); else G.box(x, 0.45, z, sx + 0.1, 0.2, sz + 0.1, cTrim);
      addSolid(x - sx / 2 - 0.1, x + sx / 2 + 0.1, z - sz / 2 - 0.1, z + sz / 2 + 0.1, OPQ, true);
      linearOcc(len, alongX);
      return;
    } else if (kind === 'glass') { // observation pane: blocks movement + shots, sight passes
      const len = propRng.range(8, 13), th = 0.5, alongX = propRng() < 0.5;
      const sx = alongX ? len : th, sz = alongX ? th : len;
      const fc = C(pal.prop, 1.15);
      const teal = [0.25, 0.85, 0.9];
      addDestr(r, 'glass', x - sx / 2 - 0.35, x + sx / 2 + 0.35, z - sz / 2 - 0.35, z + sz / 2 + 0.35, GLS, len, 2.2, (L, G, GL) => {
        GL.box(x, 2.2, z, sx - 0.2, 3.6, sz - 0.2, teal);
        L.box(x, 0.2, z, sx + 0.2, 0.4, sz + 0.2, fc);
        G.box(x, 4.1, z, sx + 0.2, 0.22, sz + 0.2, cTrim);
        const np = Math.max(2, Math.round(len / 3.6)) + 1;
        for (let i = 0; i < np; i++) {
          const um = -len / 2 + len * i / (np - 1);
          if (alongX) L.box(x + um, 2.1, z, 0.5, 4.2, th + 0.4, fc); else L.box(x, 2.1, z + um, th + 0.4, 4.2, 0.5, fc);
        }
      });
      linearOcc(len, alongX);
      return;
    } else if (kind === 'grate') { // chain-link / grating: sight passes, shots pass but lose some damage
      const len = propRng.range(8, 13), th = 0.5, alongX = propRng() < 0.5;
      const sx = alongX ? len : th, sz = alongX ? th : len;
      const mc = C(pal.prop, 0.6);
      addDestr(r, 'grate', x - sx / 2 - 0.4, x + sx / 2 + 0.4, z - sz / 2 - 0.4, z + sz / 2 + 0.4, GRT, len, 1.7, (L, G) => {
        const bars = Math.floor(len / 0.8);
        for (let i = 0; i <= bars; i++) {
          const um = -len / 2 + len * i / bars;
          if (alongX) L.box(x + um, 1.6, z, 0.12, 3.2, 0.12, mc); else L.box(x, 1.6, z + um, 0.12, 3.2, 0.12, mc);
        }
        for (const y of [0.1, 1.6, 3.2]) L.box(x, y, z, sx, 0.24, sz, C(pal.prop, 1.0));
        const np = Math.max(2, Math.round(len / 4)) + 1;
        for (let i = 0; i < np; i++) {
          const um = -len / 2 + len * i / (np - 1);
          if (alongX) L.box(x + um, 1.7, z, 0.4, 3.4, 0.4, C(pal.prop, 1.2)); else L.box(x, 1.7, z + um, 0.4, 3.4, 0.4, C(pal.prop, 1.2));
        }
        G.box(x, 3.4, z, sx + 0.1, 0.1, sz + 0.1, cTrimDim);
      });
      linearOcc(len, alongX);
      return;
    } else { // tank
      rad = 1.8;
      if (!skinProp(B, kind, x, z)) {
        L.box(x, 2.6, z, 2.8, 5.2, 2.8, C(pal.prop, 0.85 + propRng() * 0.2));
        G.box(x, 3.4, z, 2.9, 0.22, 2.9, cTrim); G.box(x, 1.2, z, 2.9, 0.22, 2.9, cTrimDim);
      }
      addSolid(x - 1.5, x + 1.5, z - 1.5, z + 1.5, OPQ, true);
    }
    r.occupied.push({ x, z, r: rad });
  }
  function scatterProps(r, count, kinds) {
    const PADV = r.type === 'combat' || r.type === 'boss' ? 6 : 4;
    if (r.type !== 'combat' && r.type !== 'boss') count = Math.min(count, Math.floor(r.w * r.d / 450));
    const tot = kinds.reduce((s, k) => s + k[1], 0);
    for (let i = 0; i < count; i++) {
      let w = propRng() * tot, kind = kinds[0][0];
      for (const k of kinds) { if ((w -= k[1]) <= 0) { kind = k[0]; break; } }
      const rad = (kind === 'barrier' || kind === 'bulkhead' || kind === 'glass' || kind === 'grate') ? 6.5 : kind === 'husk' ? 2.8 : kind === 'pillar' ? 1.6 : 2.2;
      let spot = null;
      for (let tries = 0; tries < 40; tries++) {
        const hug = !(kind === 'barrier' || kind === 'bulkhead' || kind === 'glass' || kind === 'grate') && propRng() < 0.4;
        let x, z;
        if (hug) { // against a wall
          const side = Math.floor(propRng() * 4);
          if (side === 0) { x = propRng.range(r.minX + 3, r.maxX - 3); z = r.minZ + rad + 0.3; }
          else if (side === 1) { x = propRng.range(r.minX + 3, r.maxX - 3); z = r.maxZ - rad - 0.3; }
          else if (side === 2) { z = propRng.range(r.minZ + 3, r.maxZ - 3); x = r.minX + rad + 0.3; }
          else { z = propRng.range(r.minZ + 3, r.maxZ - 3); x = r.maxX - rad - 0.3; }
        } else { x = propRng.range(r.minX + rad + 6, r.maxX - rad - 6); z = propRng.range(r.minZ + rad + 6, r.maxZ - rad - 6); }
        if (!inRoomMargin(r, x, z, 1)) continue;
        if (r.type === 'start' && Math.hypot(x - r.cx, z - r.cz) < 15) continue;
        if (freeAt(r, x, z, rad, PADV)) { spot = { x, z }; break; }
      }
      if (spot) addProp(r, kind, spot.x, spot.z);
    }
  }

  // ----- dungeon dressing: set pieces give rooms an identity; wall furniture, door signage and lighting mood sell the place -----
  const decRng = makeRng(baseSeed + 6006);
  const cMetal = C(pal.prop, 0.85), cMetalHi = C(pal.prop, 1.25), cDarkM = C(pal.husk, 0.75), cHaz = [0.95, 0.72, 0.1];
  const solidAt = (r, x, z, sx, sz, cls, rr) => { addSolid(x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2, cls === undefined ? OPQ : cls, true); r.occupied.push({ x, z, r: rr || Math.max(sx, sz) * 0.6 }); };
  const nearDoor = (r, side, u, m) => { for (const d of r.doors) if (d.side === side && Math.abs((d.along === 'x' ? d.x : d.z) - u) < d.w / 2 + m) return true; return false; };
  // the one thing you remember about a room: fossil, drive core, crystal mother lode, moon shrine, frozen giant, brood nest
  function heartPiece(r, B, x, z, R) {
    const L = B.lit, G = B.glow; if (inOther(r, x, z, 8) || !freeAt(r, x, z, 7, 0)) return;
    if (skin === 'dune') {
      outB.dome(x, -0.1, z, 9, 0.9, 5.5, cSand, cSand, 14, 3, 0.75); L.tube([[x - 8, 0.4, z, 0.5], [x - 4, 1.7, z, 0.6], [x + 2, 1.9, z, 0.6], [x + 6, 1.1, z, 0.5], [x + 9, 0.2, z + 1, 0.25]], cBone, scale3(cBone, 1.15));
      for (let i = 0; i < 6; i++) { const u = x - 5.5 + i * 2.1, h = 4.6 - Math.abs(i - 2.2) * 0.55; for (const q of [-1, 1]) { if (i === 4 && q > 0) continue; L.tube([[u, 1.5, z, 0.32], [u, h, z + q * 2.1, 0.3], [u + 0.3, h * 0.6, z + q * 3.7, 0.24], [u + 0.5, 0, z + q * 3.4, 0.12]], cBone, scale3(cBone, 0.8)); } }
      L.dome(x - 9.6, 0, z, 2, 1.9, 1.5, scale3(cBone, 0.8), scale3(cBone, 1.2), 7, 3); solidAt(r, x, z, 14, 6.4, LOW, 7);
    } else if (skin === 'asteroid') {
      L.cone(x, 0, z, 5.4, 1.5, 9, cRock, 0.7, 0, 0, 0.16); for (let i = 0; i < 9; i++) { const a = R() * 6.28, d = 4 + R() * 3; L.cone(x + Math.cos(a) * d, 0, z + Math.sin(a) * d, 0.7 + R(), 0.6 + R() * 1.2, 5, scale3(cRock, 0.7 + R() * 0.4), 0.4, 0, 0, 0.25); }
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.4, d = i ? 1.5 + R() * 1.2 : 0, h = i ? 3.5 + R() * 3 : 8, k = 0.5 + R() * 0.25; G.cone(x + Math.cos(a) * d, 0.8, z + Math.sin(a) * d, i ? 0.75 : 1.25, h, 6, scale3(cTrim, k), 0.66, Math.cos(a) * d * 0.9, Math.sin(a) * d * 0.9, 0, 0.55); }
      solidAt(r, x, z, 7, 7, OPQ, 5.6);
    } else if (skin === 'moons') {
      L.cone(x, 0, z, 6.4, 0.5, 8, scale3(cRock, 0.85), 0.96); L.cone(x, 0.5, z, 4.6, 0.5, 8, cRock, 0.95); L.cone(x, 1, z, 1.7, 7, 4, scale3(cRock, 1.15), 0.55);
      for (const [rad, k] of [[9, 0.5], [5.4, 0.8]]) { const n = Math.round(rad * 2.4); for (let i = 0; i < n; i++) { if (rad > 6 && i % 6 === 5) continue; const a = i / n * 6.2832; G.box(x + Math.cos(a) * rad, rad > 6 ? 0.04 : 0.53, z + Math.sin(a) * rad, 6.2832 * rad / n * 0.86, 0.05, 0.3, scale3(cTrim, k * 0.7), -a + Math.PI / 2); } }
      for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785; G.cone(x + Math.cos(a) * 3.4, 2.6 + (i & 1) * 0.6, z + Math.sin(a) * 3.4, 0.5, 1.3, 4, scale3(cTrim, 0.8), 0, 0, 0, 0, 0.4); }
      solidAt(r, x, z, 6.6, 6.6, OPQ, 7);
    } else if (skin === 'ice') { // a mech caught in a block of clear ice
      L.box(x, 0.3, z, 8.4, 0.6, 7, cSand, 0.1); for (const q of [-1, 1]) L.box(x + q * 1.1, 1.9, z, 1.2, 3.2, 1.6, cDarkM, 0.1); L.box(x, 4.6, z, 3.6, 2.5, 2.5, cDarkM, 0.1); L.box(x, 6.2, z + 0.1, 1.3, 0.9, 1.3, cDarkM, 0.1); for (const q of [-1, 1]) L.box(x + q * 2.5, 4.3, z + 0.3, 1, 2.8, 1.3, scale3(cDarkM, 0.8), 0.1); G.box(x, 6.25, z + 0.8, 0.9, 0.16, 0.1, C(0xffa040, 0.7), 0.1);
      glassB.cone(x, 0.4, z, 5.2, 7.4, 6, [0.1, 0.27, 0.36], 0.72, 0.4, 0.2, 0.08, 0.4); for (let i = 0; i < 9; i++) { const a = i * 0.7 + R() * 0.4; L.cone(x + Math.cos(a) * 5, 0, z + Math.sin(a) * 4.6, 0.9 + R() * 0.7, 1.2 + R() * 2.2, 5, scale3(cRock, 1.1 + R() * 0.3), 0.35, Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0.15); }
      solidAt(r, x, z, 9, 8.4, OPQ, 6.6);
    } else if (skin === 'hive') {
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + R() * 0.3, e = a + 0.5 + R() * 0.4, d = 8 + R() * 3; L.tube([[x + Math.cos(a) * 2, 1.2, z + Math.sin(a) * 2, 0.6], [x + Math.cos(a) * 5, 0.5, z + Math.sin(a) * 5, 0.42], [x + Math.cos(e) * d, 0, z + Math.sin(e) * d, 0.12]], scale3(cRock, 0.55), scale3(cRock, 0.4)); }
      L.dome(x, 0, z, 4.6, 3.2, 4.4, scale3(cRock, 0.55), scale3(cRock, 1.1), 12, 4); L.dome(x + 0.6, 1.8, z - 0.6, 2.6, 4.2, 2.5, scale3(cRock, 0.7), scale3(cBone, 1.05), 10, 4);
      for (let i = 0; i < 11; i++) { const a = i * 0.571 + R() * 0.3, d = 3.2 + (i % 3) * 0.7, q = 0.5 + R() * 0.45; G.dome(x + Math.cos(a) * d, (4.6 - d) * 0.9, z + Math.sin(a) * d, q, q * 1.3, q, [0.3, 0.17, 0.02], i % 4 ? cAmber : [0.55, 0.75, 0.12], 7, 2); }
      solidAt(r, x, z, 7.4, 7.4, OPQ, 6);
    } else { // station: drive core behind a guard ring
      L.cone(x, 0, z, 5.2, 0.7, 10, cMetal, 0.94); L.cone(x, 0.7, z, 3.1, 1.4, 10, cMetalHi, 0.8); flick.cone(x, 2.1, z, 1.7, 3.6, 10, C(0x9fd8ff, 0.7), 1); L.cone(x, 5.6, z, 2.4, 1, 10, cMetalHi, 0.7);
      for (let i = 0; i < 5; i++) { const a = i * 1.2566; L.tube([[x + Math.cos(a) * 4.4, 0.4, z + Math.sin(a) * 4.4, 0.35], [x + Math.cos(a) * 3.9, 4, z + Math.sin(a) * 3.9, 0.3], [x + Math.cos(a) * 1.8, 6.2, z + Math.sin(a) * 1.8, 0.26]], cMetal); G.box(x + Math.cos(a) * 6.4, 0.04, z + Math.sin(a) * 6.4, 3.4, 0.05, 0.5, cHaz, -a + Math.PI / 2); }
      solidAt(r, x, z, 7.6, 7.6, OPQ, 5.8);
    }
  }
  function setPiece(r) {
    if ((r.type !== 'combat' && r.type !== 'empty' && r.type !== 'loot') || r.special) return;
    if (r.w < 32 || r.d < 26) return;
    const B = rb[r.id], L = B.lit, G = B.glow;
    const pool = look ? look.pieces : defId === 'outpost' ? ['hangar', 'colonnade', 'barracks', 'trench'] : defId === 'bunker' ? ['colonnade', 'cavein', 'barracks', 'trench', 'hangar'] : ['reactor', 'breach', 'hangar', 'trench', 'colonnade'];
    const kind = pool[Math.floor(decRng() * pool.length)];
    r.setpiece = kind;
    const R2 = decRng, cx = r.cx, cz = r.cz;
    if (kind === 'heart') heartPiece(r, B, cx, cz, R2);
    else if (kind === 'reactor') {
      if (inOther(r, cx, cz, 8)) return;
      L.box(cx, 0.35, cz, 9, 0.7, 9, cMetal); L.box(cx, 1.2, cz, 6, 1.0, 6, cMetalHi);
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.box(cx + sx * 2.7, 2.6, cz + sz * 2.7, 0.9, 4.4, 0.9, cMetal);
      flick.box(cx, 2.5, cz, 3, 4.6, 3, C(theme.trim, 1.15));
      G.box(cx, 4.9, cz, 3.8, 0.25, 3.8, cTrim); G.box(cx, 1.8, cz, 6.3, 0.2, 6.3, cTrimDim);
      G.box(cx, 0.04, cz, 14, 0.05, 0.4, cTrimDim); G.box(cx, 0.04, cz, 0.4, 0.05, 14, cTrimDim);
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const len = (dx ? r.w : r.d) / 2 - 11; if (len < 3) continue;
        G.box(cx + dx * (7 + len / 2), 0.04, cz + dz * (7 + len / 2), dx ? len : 0.7, 0.05, dz ? len : 0.7, cTrimDim);
        L.box(cx + dx * (7 + len), 0.6, cz + dz * (7 + len), 1.6, 1.2, 1.6, cMetal);
      }
      solidAt(r, cx, cz, 6.6, 6.6, OPQ, 4.8);
    } else if (kind === 'colonnade') {
      const alongX = r.w >= r.d, off = (alongX ? r.d : r.w) * 0.27, span = (alongX ? r.w : r.d) / 2 - 10;
      for (const sgn of [-1, 1]) {
        if (alongX) G.box(cx, 0.03, cz + sgn * off, span * 2, 0.05, 0.3, cTrimDim); else G.box(cx + sgn * off, 0.03, cz, 0.3, 0.05, span * 2, cTrimDim);
        for (let u = -span; u <= span + 0.1; u += 10) {
          const x = alongX ? cx + u : cx + sgn * off, z = alongX ? cz + sgn * off : cz + u;
          if (freeAt(r, x, z, 1.6, 1) && !inOther(r, x, z, 3)) addProp(r, 'pillar', x, z);
        }
      }
    } else if (kind === 'hangar') {
      const n = Math.min(4, Math.floor((r.w - 16) / 11)); if (n < 2) return;
      const z = r.minZ + 5.2, x0 = cx - (n - 1) * 5.5;
      L.box(cx, 6.5, r.minZ + 1.4, r.w - 4, 0.5, 0.7, cMetal); G.box(cx, 6.2, r.minZ + 1.4, r.w - 4, 0.12, 0.8, cTrimDim);
      for (let i = 0; i < n; i++) {
        const x = x0 + i * 11; if (inOther(r, x, z, 5) || nearDoor(r, 'N', x, 4)) continue;
        L.box(x, 0.3, z, 5.4, 0.6, 5.4, cMetal);
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) L.box(x + sx * 2.5, 3.2, z + sz * 2.5, 0.35, 6, 0.35, cMetalHi);
        for (const sx of [-1, 1]) L.box(x + sx * 0.95, 1.9, z, 1.1, 2.9, 1.4, cDarkM);
        L.box(x, 4.2, z, 3.2, 2.1, 2.3, cDarkM); L.box(x, 5.6, z + 0.1, 1.2, 0.8, 1.2, cDarkM);
        for (const sx of [-1, 1]) L.box(x + sx * 2.2, 4.0, z, 0.9, 2.4, 1.2, [cDarkM[0] * 0.85, cDarkM[1] * 0.85, cDarkM[2] * 0.85]);
        G.box(x, 5.65, z + 0.7, 0.8, 0.14, 0.1, C(0xff3020)); G.box(x, 0.04, z + 4.3, 5.6, 0.05, 0.5, cHaz);
        solidAt(r, x, z, 5.4, 5.4, OPQ, 3.4);
      }
    } else if (kind === 'barracks') {
      for (let u = r.minX + 6; u < r.maxX - 6; u += 1.75) {
        if (inOther(r, u, r.minZ + 1, 3) || nearDoor(r, 'N', u, 3)) continue;
        const v = 0.85 + R2() * 0.3; L.box(u, 1.6, r.minZ + 1.1, 1.4, 3.2, 1.5, [cMetal[0] * v, cMetal[1] * v, cMetal[2] * v]);
        if (R2() < 0.3) G.box(u, 2.6, r.minZ + 1.9, 0.5, 0.12, 0.05, R2() < 0.5 ? C(0x30ff80) : C(0xffa030));
      }
      for (const [ox, oz] of [[-9, -4], [9, 4]]) {
        const x = cx + ox, z = cz + oz; if (!freeAt(r, x, z, 5, 2) || inOther(r, x, z, 6)) continue;
        L.box(x, 0.9, z, 10, 1.8, 2, cMetalHi); G.box(x, 1.85, z, 9.4, 0.1, 0.35, cTrim); for (const s of [-1, 1]) L.box(x + s * 3, 0.45, z + 2.4, 2.2, 0.9, 1.2, cMetal);
        solidAt(r, x, z, 10, 2.2, LOW, 5.4);
      }
    } else if (kind === 'cavein') {
      const sx = R2() < 0.5 ? -1 : 1, sz = R2() < 0.5 ? -1 : 1, x = cx + sx * (r.w / 2 - 9), z = cz + sz * (r.d / 2 - 8);
      if (inOther(r, x, z, 9) || !freeAt(r, x, z, 5, 1)) return;
      for (let i = 0; i < 13; i++) {
        const a = R2() * 6.28, rr = Math.sqrt(R2()) * 3.6, h = 1.4 + (1 - rr / 3.6) * 3, w = 1.6 + R2() * 2.4, v = 0.7 + R2() * 0.5;
        L.box(x + Math.cos(a) * rr, h / 2, z + Math.sin(a) * rr, w, h, w * (0.8 + R2() * 0.5), look ? scale3(cRock, v * 0.9) : C(0x6a5a48, v), R2() * 3);
      }
      for (let i = 0; i < 2; i++) L.box(x + (i ? 1.5 : -1.8), 1.8 + i * 0.7, z + (i ? -1 : 1.4), 9, 0.5, 0.6, C(0x2c2016, 1), 0.5 + i * 1.2);
      G.box(x + 2.6, 2.2, z - 3.2, 0.5, 0.35, 0.5, C(0xffa030)); flick.box(x - 3, 1.2, z + 3, 0.35, 0.35, 0.35, C(0xff7a20));
      solidAt(r, x, z, 7.4, 6.6, LOW, 4.6);
    } else if (kind === 'breach') {
      const side = R2() < 0.5 ? -1 : 1, x = cx + (R2() - 0.5) * r.w * 0.4, z = side < 0 ? r.minZ + 9 : r.maxZ - 9;
      if (inOther(r, x, z, 8) || !freeAt(r, x, z, 5, 1)) return;
      glassB.box(x, 3.6, z, 3.4, 7.2, 3.4, [0.55, 0.78, 1.0]); G.box(x, 0.04, z, 5.2, 0.05, 5.2, [0.45, 0.75, 1.0]); G.box(x, 0.05, z, 2.4, 0.06, 2.4, [0.8, 0.95, 1.0]);
      for (let i = 0; i < 8; i++) { const a = i * 0.785 + R2() * 0.4, rr = 3.4 + R2() * 1.2, h = 0.8 + R2() * 2.2; L.box(x + Math.cos(a) * rr, h / 2, z + Math.sin(a) * rr, 0.4 + R2() * 0.5, h, 1.6 + R2() * 1.6, cMetalHi, a); }
      for (let i = 0; i < 4; i++) G.box(x + (i - 1.5) * 2.4, 0.04, z + 5.4, 1.3, 0.05, 0.4, cHaz);
      r.occupied.push({ x, z, r: 5 });
    } else if (kind === 'trench') {
      const alongX = r.w >= r.d, len = (alongX ? r.w : r.d) - 12;
      for (const o of [-1.3, 1.3]) { if (alongX) G.box(cx, 0.03, cz + o, len, 0.05, 0.35, cTrim); else G.box(cx + o, 0.03, cz, 0.35, 0.05, len, cTrim); }
      for (let u = -len / 2 + 7; u < len / 2 - 3; u += 14 + R2() * 4) {
        const x = alongX ? cx + u : cx + 4.5, z = alongX ? cz + 4.5 : cz + u; if (inOther(r, x, z, 3) || !freeAt(r, x, z, 1.4, 1)) continue;
        L.box(x, 0.9, z, 2, 1.8, 2, cMetalHi); G.box(x, 1.85, z, 1.7, 0.08, 1.7, cTrim); flick.box(x, 1.3, z, 0.25, 0.25, 0.25, C(theme.trim)); solidAt(r, x, z, 2, 2, LOW, 1.6);
      }
    }
  }
  function dressWalls(r) {
    if (r.type === 'start' && false) return;
    const B = rb[r.id], L = B.lit, G = B.glow, R2 = decRng;
    const place = (side, u, fixed) => {
      const k = R2(), tall = side !== 'S', y0 = tall ? 1 : 0;
      const ax = side === 'N' || side === 'S'; // wall runs along x
      const px = ax ? u : fixed, pz = ax ? fixed : u, inX = side === 'W' ? 1 : side === 'E' ? -1 : 0, inZ = side === 'N' ? 1 : side === 'S' ? -1 : 0;
      const bx = (cx, cy, cz, sx, sy, sz, col, g) => (g ? G : L).box(px + inX * cx, cy, pz + inZ * cx, ax ? sx : sz, sy, ax ? sz : sx, col);
      if (!tall) { if (k < (organic ? 0.2 : 0.5)) { bx(0.3, 1.3, 0, 0.5, 0.7, 0.4, cMetalHi); flick.box(px + inX * 0.5, 1.3, pz + inZ * 0.5, 0.3, 0.3, 0.3, C(0xffb050)); } return; }
      if (organic && k >= 0.3) return;
      if (k < 0.3) { bx(0.35, 3.2, 0, 0.35, 0.7, 0.6, cMetalHi); flick.box(px + inX * 0.65, 3.4, pz + inZ * 0.65, 0.35, 0.5, 0.35, C(theme.light, 1.2)); }
      else if (k < 0.55) { for (let i = 0; i < 3; i++) bx(0.35, 4.0 + i * 0.7, 0, 8, 0.38, 0.42, i === 1 ? cTrimDim : cMetal, i === 1); }
      else if (k < 0.78) { bx(0.3, 3.0, 0, 2.6, 2, 0.45, cDarkM); for (let i = 0; i < 4; i++) bx(0.56, 2.5 + i * 0.35, 0, 2.1, 0.06, 0.05, cTrimDim, true); }
      else { bx(0.3, 5.7, 0, 10, 0.3, 0.9, cMetal); bx(0.3, 5.5, 0, 10, 0.08, 0.5, cTrimDim, true); }
    };
    for (const side of ['N', 'W', 'E', 'S']) {
      const lo = (side === 'N' || side === 'S' ? r.minX : r.minZ) + 7, hi = (side === 'N' || side === 'S' ? r.maxX : r.maxZ) - 7;
      const fixed = side === 'N' ? r.minZ : side === 'S' ? r.maxZ : side === 'W' ? r.minX : r.maxX;
      for (let u = lo + R2() * 5; u < hi; u += 11 + R2() * 7) {
        const px = side === 'N' || side === 'S' ? u : fixed, pz = side === 'N' || side === 'S' ? fixed : u;
        if (inOther(r, px, pz, 2.5) || nearDoor(r, side, u, 3)) continue;
        place(side, u, fixed);
      }
    }
  }
  const SIGN = { combat: [1, 0.3, 0.25], boss: [1, 0.2, 0.6], loot: [1, 0.8, 0.25], rest: [0.3, 1, 0.6], exit: [0.35, 0.65, 1], start: [0.35, 0.65, 1], empty: [0.55, 0.65, 0.75] };
  const MOOD = { combat: 0xff5a40, boss: 0xff2a80, loot: 0xffc040, rest: 0x40ffa0, exit: 0x50a0ff, start: 0x60b0ff };
  function dressDoors(r) {
    for (const d of r.doors) {
      if (d.wide || d.side === 'O') continue;
      const col = SIGN[rooms[d.nb].type] || SIGN.empty, y = (d.side === 'S' ? LOW_H : WALL_H) - 0.9;
      const fx = d.side === 'W' ? r.minX + 0.3 : d.side === 'E' ? r.maxX - 0.3 : d.x, fz = d.side === 'N' ? r.minZ + 0.3 : d.side === 'S' ? r.maxZ - 0.3 : d.z;
      if (d.along === 'x') rb[r.id].glow.box(fx, y, fz, d.w - 1.2, 0.35, 0.4, col); else rb[r.id].glow.box(fx, y, fz, 0.4, 0.35, d.w - 1.2, col);
      // chevrons on the floor pointing through
      const ux = d.side === 'E' ? 1 : d.side === 'W' ? -1 : 0, uz = d.side === 'S' ? 1 : d.side === 'N' ? -1 : 0;
      for (let i = 0; i < 2; i++) rb[r.id].glow.box(d.x - ux * (3 + i * 1.8), 0.035, d.z - uz * (3 + i * 1.8), d.along === 'x' ? 2.6 : 0.5, 0.05, d.along === 'x' ? 0.5 : 2.6, col.map((v) => v * 0.8));
    }
  }
  for (const r of rooms) buildOutline(r);
  // take-off pads sit in the middle of their rooms. Everything valuable keeps PAD_CLEAR metres and one full room away from them
  const spawn = { x: s0.cx, z: s0.cz + 2 };
  s0.occupied.push({ x: s0.cx, z: s0.cz, r: 6, reserve: true });
  const exitPads = [], fuelNodes = [], lootNodes = [], repairNodes = []; let mechPort = null, depotAt = null;
  for (const r of rooms) if (r.type === 'exit') {
    const q = roomSpot(r, 7, 2, () => true); if (!q) { if (strict) return null; continue; }
    exitPads.push({ x: q.x, z: q.z, r: 3.6, roomId: r.id, locked: !!(mission && mission.actBoss) }); r.occupied.push({ x: q.x, z: q.z, r: 7.5, reserve: true }); r.special = true;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) addSolid(q.x + sx * 6 - 0.45, q.x + sx * 6 + 0.45, q.z + sz * 6 - 0.45, q.z + sz * 6 + 0.45, LOW, true);
  }
  const lootRoomOk = (r) => !exitPads.some((p) => p.roomId === r.id || r.nbrs.includes(p.roomId));
  const lootOk = (r, x, z) => { for (const p of exitPads) if ((p.x - x) ** 2 + (p.z - z) ** 2 < PAD_CLEAR * PAD_CLEAR) return false; return lootRoomOk(r); };
  // a clear circle as close to the room's middle as possible
  function roomSpot(r, rad, wall, ok) {
    for (let i = 0; i < 240; i++) {
      const k = Math.sqrt(i / 240), a = i * 2.39996, x = r.cx + Math.cos(a) * k * (r.w / 2 - wall), z = r.cz + Math.sin(a) * k * (r.d / 2 - wall);
      if (inRoomMargin(r, x, z, rad + wall) && !inOther(r, x, z, rad) && freeAt(r, x, z, rad, 0) && ok(x, z)) return { x, z };
    }
    return null;
  }
  for (const r of rooms) for (const f of r.spec) {
    const rad = f === 'fuel' ? 4 : 8, q = roomSpot(r, rad, 1, (x, z) => lootOk(r, x, z)) || roomSpot(r, rad - 2, 0.5, (x, z) => lootOk(r, x, z)); if (!q) { if (strict) return null; continue; }
    r.special = true; r.occupied.push({ x: q.x, z: q.z, r: rad, reserve: true });
    if (f === 'fuel') { fuelNodes.push({ x: q.x, z: q.z, roomId: r.id, taken: false }); addSolid(q.x - 0.75, q.x + 0.75, q.z - 0.75, q.z + 0.75, LOW, true); }
    else if (f === 'mechport') { mechPort = { x: q.x, z: q.z + 0.5, roomId: r.id, taken: false, yaw: 0 }; for (const sx of [-1, 1]) addSolid(q.x + sx * 4.6 - 0.9, q.x + sx * 4.6 + 0.9, q.z - 4.6, q.z - 1.6, OPQ, true); addSolid(q.x - 4, q.x + 4, q.z - 5.4, q.z - 3.6, OPQ, true); }
    else { depotAt = { x: q.x, z: q.z + 3, room: r }; addSolid(q.x - 5.4, q.x + 5.4, q.z - 4.4, q.z + 1.1, OPQ, true); }
  }
  for (const r of rooms) {
    setPiece(r);
    buildFeatures(r);
    let kinds = [['crate', 3], ['console', 1.4], ['husk', 1]];
    if (defId !== 'outpost') kinds.push(['tank', organic || skin === 'moons' ? 2 : 1]);
    if (r.type === 'combat') { kinds.push(['pillar', 1.8], ['barrier', 2.0], ['bulkhead', 1.7], ['glass', 1.1], ['grate', 1.3]); scatterProps(r, 5 + Math.floor(r.w * r.d / 260), kinds); }
    else if (r.type === 'boss') {
      if (r.bossKind === 'phantom') { // a maze of sight breakers: long slabs staggered on a loose grid, columns between them
        for (let gx = -1.5; gx <= 1.5; gx++) for (let gz = -1; gz <= 1; gz++) {
          const x = r.cx + gx * r.w * 0.22 + propRng.range(-3, 3), z = r.cz + gz * r.d * 0.27 + propRng.range(-3, 3); if (!inRoomMargin(r, x, z, 8)) continue;
          if (freeAt(r, x, z, 6, 0.5)) addProp(r, 'bulkhead', x, z); else if (freeAt(r, x, z, 1.6, 2)) addProp(r, 'pillar', x, z);
        }
        for (let i = 0; i < 60; i++) { const x = propRng.range(r.minX + 8, r.maxX - 8), z = propRng.range(r.minZ + 8, r.maxZ - 8); if (inRoomMargin(r, x, z, 6) && freeAt(r, x, z, 1.6, 4)) addProp(r, 'pillar', x, z); }
        scatterProps(r, 4, [['crate', 2], ['barrier', 2]]); continue;
      }
      if (PATH_BOSS.has(r.bossKind)) { // open middle for a giant; cover around the rim
        for (let i = 0; i < 10; i++) { const a = i * 0.6283 + 0.3, x = r.cx + Math.cos(a) * r.w * 0.36, z = r.cz + Math.sin(a) * r.d * 0.36, k = i % 2 ? 'pillar' : 'barrier'; if (inRoomMargin(r, x, z, 5) && freeAt(r, x, z, k === 'pillar' ? 1.6 : 6, 1.5)) addProp(r, k, x, z); }
        continue;
      }
      for (const [ox, oz] of [[-17, -17], [17, -17], [-17, 17], [17, 17], [0, -22], [0, 22]]) { const x = r.cx + ox, z = r.cz + oz; if (freeAt(r, x, z, 1.6, 2)) addProp(r, 'pillar', x, z); }
      kinds.push(['barrier', 2.0], ['bulkhead', 1.5], ['glass', 1.0], ['grate', 1.2]); scatterProps(r, 8, kinds);
    }
    else if (r.type === 'start') scatterProps(r, 3 + Math.floor(propRng() * 2), [['crate', 3], ['console', 1.5], ['barrier', 1]]);
    else if (r.type === 'loot') scatterProps(r, 3 + Math.floor(propRng() * 2), kinds);
    else if (r.type === 'empty') scatterProps(r, 4 + Math.floor(propRng() * 3), kinds.concat([['barrier', 1.5], ['glass', 0.8], ['grate', 0.8], ['bulkhead', 0.6]]));
    else if (r.type === 'rest' || r.type === 'exit') scatterProps(r, 2, [['crate', 2], ['console', 2]]);
    else scatterProps(r, 2 + Math.floor(propRng() * 2), kinds);
  }

  // pillars standing in the wide openings between abutting rooms (a few pieces of cover, never in the centre lane)
  for (const c of corridors) {
    if (c.kind !== 'wide' || c.w < 24) continue;
    const n = c.w >= 44 ? 4 : 2;
    for (let i = 0; i < n; i++) {
      const u = c.c - c.w / 2 + c.w * (i + 0.5) / n, m = (c.from + c.to) / 2;
      if (c.axis === 'x') addProp(c.a, 'pillar', m, u); else addProp(c.a, 'pillar', u, m);
    }
  }

  // ----- grit pass: sand drifts, rubble, scorch, cracks, tattered banners, broken parapets: the place has been abandoned and weathered -----
  const gritRng = makeRng(baseSeed + 7117);
  const cScorch = [0.03, 0.025, 0.02], cCrack = [0.04, 0.03, 0.025];
  const BANNER = look ? look.banner : defId === 'outpost' ? [0x9a3a1c, 0xc89a40] : defId === 'bunker' ? [0x7a2a14, 0x3a2a1c] : [0x8a6a2a, 0x5a2a1a];
  function dressGrit(r) {
    const B = rb[r.id], L = B.lit, R2 = gritRng, big = r.w >= 28;
    const clear = (x, z, m) => { if (r.special) for (const o of r.occupied) if (o.reserve && Math.hypot(o.x - x, o.z - z) < o.r + 2) return false; return !inOther(r, x, z, m); };
    // sand drifts piled against walls, thicker toward corners and wind-side (west/north)
    for (const side of ['N', 'W', 'E', 'S']) {
      const ax = side === 'N' || side === 'S', len = ax ? r.w : r.d, fixed = side === 'N' ? r.minZ : side === 'S' ? r.maxZ : side === 'W' ? r.minX : r.maxX;
      const inX = side === 'W' ? 1 : side === 'E' ? -1 : 0, inZ = side === 'N' ? 1 : side === 'S' ? -1 : 0, n = Math.floor(len / 9);
      for (let i = 0; i < n; i++) {
        const u = (ax ? r.minX : r.minZ) + 4 + R2() * (len - 8), px = ax ? u : fixed + inX * 1.2, pz = ax ? fixed + inZ * 1.2 : u;
        if (!clear(px, pz, 3) || nearDoor(r, side, u, 4)) continue;
        const w = 3 + R2() * 6, h = 0.25 + R2() * 0.55, v = 0.85 + R2() * 0.3, d = 1.4 + R2() * 1.6;
        if (look) { (skin === 'dune' ? outB : L).dome(px - inX * 0.9, -0.05, pz - inZ * 0.9, ax ? w * 0.7 : d * 1.25, h * 1.6 + 0.2, ax ? d * 1.25 : w * 0.7, cSand.map((c) => c * v), cSand.map((c) => Math.min(1, c * v * 1.12)), 10, 3, 0.65); continue; }
        L.box(px + inX * d * 0.2, h / 2, pz + inZ * d * 0.2, ax ? w : d, h, ax ? d : w, C(0xffffff, 1).map((c, k) => cSand[k] * v), 0);
        L.box(px + inX * (d * 0.5 + 0.6), h * 0.3, pz + inZ * (d * 0.5 + 0.6), ax ? w * 0.6 : d * 0.7, h * 0.6, ax ? d * 0.7 : w * 0.6, cSand.map((c) => c * v * 1.08), 0);
      }
    }
    // sand ripples across the open floor (wind lines) and loose rubble
    const nR = Math.floor(r.w * r.d / 190);
    for (let i = 0; i < nR; i++) {
      const x = r.minX + 5 + R2() * (r.w - 10), z = r.minZ + 5 + R2() * (r.d - 10); if (!clear(x, z, 3)) continue;
      const a = -0.35 + R2() * 0.2, v = 0.9 + R2() * 0.25;
      if (!organic && skin !== 'moons') L.box(x, 0.026, z, 4 + R2() * 7, 0.03, 0.9 + R2() * 1.2, C(theme.floor, 0.82 + R2() * 0.3), a);
      if (R2() < 0.4) for (let k = 0; k < 3; k++) L.box(x + (R2() - 0.5) * 2.6, 0.2 + R2() * 0.2, z + (R2() - 0.5) * 2.6, 0.4 + R2() * 0.7, 0.35 + R2() * 0.5, 0.4 + R2() * 0.7, C(theme.wall, 0.55 + R2() * 0.3), R2() * 3);
    }
    // blast scorch + cracks on the floor
    const nS = big ? 3 : 1;
    for (let i = 0; i < nS; i++) {
      const x = r.minX + 6 + R2() * (r.w - 12), z = r.minZ + 6 + R2() * (r.d - 12); if (!clear(x, z, 4)) continue;
      const s = 2.5 + R2() * 3.5; if (look) { const fc = floorCols[r.id]; L.dome(x, -0.02, z, s * 0.75, 0.07, s * (0.5 + R2() * 0.25), scale3(fc, 0.9), scale3(fc, 0.36), 14, 3, 1); } else L.box(x, 0.028, z, s, 0.04, s * (0.7 + R2() * 0.5), cScorch, R2() * 3);
      if (!look) L.box(x, 0.032, z, s * 0.5, 0.04, s * 0.4, [0.015, 0.012, 0.01], R2() * 3);
      for (let k = 0; k < 4; k++) { const a = R2() * 6.28; L.box(x + Math.cos(a) * s * 0.9, 0.034, z + Math.sin(a) * s * 0.9, 1.2 + R2() * 2.2, 0.03, 0.1, cCrack, a + 1.57); }
    }
    // tattered banners on the north wall, scorch streaks above them, and broken parapet chunks along the wall tops
    for (let u = r.minX + 8 + R2() * 6; u < r.maxX - 8; u += 14 + R2() * 12) {
      if (!BANNER || !clear(u, r.minZ, 2.5) || nearDoor(r, 'N', u, 4) || R2() < 0.4) continue;
      const bc = C(BANNER[R2() < 0.6 ? 0 : 1], 0.85), h = 3 + R2() * 2.2;
      L.box(u, 5.9, r.minZ + 0.45, 2.2, 0.2, 0.3, cMetal); L.box(u, 5.9 - h / 2, r.minZ + 0.42, 1.7, h, 0.08, bc, 0);
      L.box(u + (R2() - 0.5) * 0.8, 5.9 - h, r.minZ + 0.42, 0.7, 0.9 + R2(), 0.08, bc.map((c) => c * 0.8), 0);
      L.box(u, 3.4, r.minZ + 0.2, 3.2 + R2() * 2, 4.5, 0.05, [0.05, 0.04, 0.03], 0);
    }
    for (const side of ['N', 'W', 'E']) {
      const ax = side === 'N', len = ax ? r.w : r.d, fixed = side === 'N' ? r.minZ : side === 'W' ? r.minX : r.maxX;
      for (let u = (ax ? r.minX : r.minZ) + 3; u < (ax ? r.maxX : r.maxZ) - 3; u += 5 + R2() * 7) {
        if (organic || R2() < 0.55 || nearDoor(r, side, u, 4)) continue;
        const px = ax ? u : fixed, pz = ax ? fixed : u; if (!clear(px, pz, 2)) continue;
        const h = 0.6 + R2() * 1.1, w = 1 + R2() * 2.4;
        L.box(px, WALL_H + h / 2 - 0.1, pz, ax ? w : 1.1, h, ax ? 1.1 : w, C(theme.wall, 0.8 + R2() * 0.3), R2() * 0.4);
      }
    }
  }
  // floors of the campaign worlds: flat dressing only (never taller than a boot), so the ground reads as rock, ice, tissue or inlaid stone without hiding warnings
  function dressFloor(r) {
    const B = rb[r.id], L = B.lit, G = B.glow, R = gritRng, fc = floorCols[r.id], area = r.w * r.d;
    const spot = (m) => { const x = r.minX + m + R() * (r.w - 2 * m), z = r.minZ + m + R() * (r.d - 2 * m); if (r.special) for (const o of r.occupied) if (o.reserve && Math.hypot(o.x - x, o.z - z) < o.r + 2) return null; return inOther(r, x, z, 2) || inVoid(r, x, z, 1) ? null : [x, z]; };
    const crack = (n, w, y, col, bat, len = 3) => { const p = spot(6); if (!p) return; let [x, z] = p, a = R() * 6.28; for (let i = 0; i < n; i++) { a += (R() - 0.5) * 1.3; const l = len * (0.6 + R()), nx = x + Math.cos(a) * l, nz = z + Math.sin(a) * l; if (!inRoomMargin(r, nx, nz, 1.5) || inOther(r, nx, nz, 1)) break; bat.box((x + nx) / 2, y, (z + nz) / 2, l + w * 0.5, 0.02, w * (1 - i / n * 0.6), col, -a); x = nx; z = nz; } };
    if (organic) for (let i = 0; i < area / 210; i++) { const p = spot(6); if (!p) continue; const w = 2.4 + R() * 4.5, v = skin === 'ice' ? 1.1 + R() * 0.4 : 0.72 + R() * 0.5; L.dome(p[0], -0.02, p[1], w, 0.08 + R() * 0.12, w * (0.5 + R() * 0.5), fc, skin === 'ice' && R() < 0.5 ? [(cSand[0] + fc[0]) * 0.5, (cSand[1] + fc[1]) * 0.5, (cSand[2] + fc[2]) * 0.5] : scale3(fc, v), 12, 2, 1); }
    if (skin === 'ice') for (let i = 0; i < area / 420; i++) crack(5, 0.22, 0.05, [0.3, 0.42, 0.48], L);
    if (skin === 'hive') { for (let i = 0; i < area / 260; i++) crack(6, 0.7, 0.1, [0.085, 0.04, 0.028], L, 2.6); for (let i = 0; i < area / 330; i++) { const p = spot(5); if (p) { const q = 0.35 + R() * 0.4; L.dome(p[0], 0, p[1], q * 2, 0.25, q * 2, scale3(cRock, 0.5), scale3(cRock, 0.6), 8, 2, 0.8); G.dome(p[0], 0.12, p[1], q, 0.25, q, [0.2, 0.12, 0.01], scale3(cAmber, 0.6), 6, 2); } } }
    if (skin === 'asteroid') for (let i = 0; i < area / 120; i++) { const p = spot(3); if (p) L.cone(p[0], 0, p[1], 0.25 + R() * 0.6, 0.2 + R() * 0.5, 5, scale3(cRock, 0.5 + R() * 0.4), 0.4, 0, 0, 0.25); }
    if (skin === 'moons' && r.w > 34 && !r.setpiece && R() < 0.7) { const rad = Math.min(r.w, r.d) * 0.3, n = Math.round(rad * 2); for (let i = 0; i < n; i++) { if (i % 5 === 4) continue; const a = i / n * 6.2832, x = r.cx + Math.cos(a) * rad, z = r.cz + Math.sin(a) * rad; if (!inOther(r, x, z, 1) && inRoomMargin(r, x, z, 1)) G.box(x, 0.03, z, 6.2832 * rad / n * 0.8, 0.03, 0.22, scale3(cTrim, 0.3), -a + Math.PI / 2); } }
  }
  for (const r of rooms) { dressWalls(r); dressDoors(r); dressGrit(r); if (look) dressFloor(r); }

  // ----- the land around the rooms (planets): one ground plane plus dunes / ice hills / growths, all in one mesh -----
  if (look && look.sky === 'ground') {
    const oR = makeRng(baseSeed + 909), g = C(look.ground), W = bounds.maxX - bounds.minX + 320, D = bounds.maxZ - bounds.minZ + 320, mx = (bounds.minX + bounds.maxX) / 2, mz = (bounds.minZ + bounds.maxZ) / 2;
    outB.box(mx, -0.7, mz, W, 0.5, D, scale3(g, 0.8));
    const gapAt = (x, z) => { let d = 1e9; for (const f of floors) d = Math.min(d, Math.hypot(Math.max(f.minX - x, 0, x - f.maxX), Math.max(f.minZ - z, 0, z - f.maxZ))); return d; };
    for (let i = 0, n = 0; i < 900 && n < 150; i++) {
      const x = oR.range(bounds.minX - 70, bounds.maxX + 70), z = oR.range(bounds.minZ - 70, bounds.maxZ + 70), d = gapAt(x, z) - 3; if (d < 3) continue; n++;
      const v = 0.8 + oR() * 0.4, c = scale3(g, v), k = oR(), w = Math.min(d, 5 + oR() * 20);
      if (skin === 'dune') outB.dome(x, -0.6, z, w, Math.min(w * 0.3, 1 + oR() * 5), w * (0.5 + oR() * 0.4), scale3(c, 0.85), scale3(c, 1.15), 16, 4, 0.55);
      else if (skin === 'ice') { if (k < 0.55) outB.dome(x, -0.6, z, w, Math.min(w * 0.3, 1 + oR() * 4), w * (0.6 + oR() * 0.4), c, scale3(c, 1.15), 14, 3, 0.6); else for (let q = 0; q < 4; q++) { const b = Math.min(w * 0.4, 3.4) * (1 - q * 0.17); outB.cone(x + (oR() - 0.5) * w, -0.5, z + (oR() - 0.5) * w, b, b * (1.3 + oR() * 1.8), 5, scale3(c, 0.7 + oR() * 0.3), 0.3, (oR() - 0.5) * b, (oR() - 0.5) * b, 0.15); } }
      else if (k < 0.6) outB.dome(x, -0.6, z, w * 0.8, Math.min(w * 0.4, 1.5 + oR() * 5), w * (0.5 + oR() * 0.3), scale3(c, 0.8), scale3(c, 1.25), 12, 3, 0.5);
      else { const h = 5 + oR() * 7, b = Math.min(w * 0.6, 2 + oR() * 3); outB.cone(x, -0.5, z, 1.3, h, 6, scale3(cRock, 0.6), 0.6, 0, 0, 0.1); outB.dome(x, h - 1.2, z, b, 1.6 + oR(), b, scale3(cRock, 0.55), scale3(cBone, 0.7), 9, 3); }
    }
  }

  // ----- bucket the solids -----
  const nbx = Math.ceil((bounds.maxX - bounds.minX) / BUCKET) + 1, nbz = Math.ceil((bounds.maxZ - bounds.minZ) / BUCKET) + 1;
  const buckets = Array.from({ length: nbx * nbz }, () => []);
  const bx = (x) => Math.max(0, Math.min(nbx - 1, Math.floor((x - bounds.minX) / BUCKET)));
  const bz = (z) => Math.max(0, Math.min(nbz - 1, Math.floor((z - bounds.minZ) / BUCKET)));
  const bucketOf = (s, fn) => { for (let ix = bx(s.x0); ix <= bx(s.x1); ix++) for (let iz = bz(s.z0); iz <= bz(s.z1); iz++) fn(buckets[iz * nbx + ix]); };
  for (const s of solids) {
    for (let ix = bx(s.x0); ix <= bx(s.x1); ix++) for (let iz = bz(s.z0); iz <= bz(s.z1); iz++) buckets[iz * nbx + ix].push(s);
  }
  let stampCounter = 0;

  // ----- build static meshes -----
  const disposables = [];
  const addMesh = (b, mat) => { const m = b.mesh(mat); if (m) { root.add(m); disposables.push(m.geometry); } return m; };
  for (const B of rb) { addMesh(B.lit, litMat); addMesh(B.glow, glowMat); }
  addMesh(flick, flickMat); addMesh(outB, outMat);
  { const gm = addMesh(glassB, glassMat); if (gm) gm.renderOrder = 2; }
  // per-room destructible meshes (rebuilt from the surviving props whenever one is destroyed)
  const dMats = { lit: litMat, glow: glowMat, flick: flickMat, glass: glassMat };
  const dirtyRooms = new Set();
  function refreshD(rid) {
    const D = dB[rid];
    const nb = { lit: new Batch(), glow: new Batch(), glass: new Batch(), flick: new Batch() };
    for (const s of D.list) if (!s.dead) s.emit(nb.lit, nb.glow, nb.glass, nb.flick);
    for (const k in dMats) {
      const old = D.meshes[k];
      if (old) { root.remove(old); old.geometry.dispose(); D.meshes[k] = null; }
      const m = nb[k].mesh(dMats[k]);
      if (m) { if (k === 'glass') m.renderOrder = 2; root.add(m); D.meshes[k] = m; }
    }
  }
  for (const r of rooms) if (dB[r.id].list.length) refreshD(r.id);

  // ----- fights & loot -----
  const fightRng = makeRng(baseSeed + 777);
  const lootRng = makeRng(baseSeed + 31337);
  let nextId = 1;
  const tierFor = (depth, kind) => def.lootTierBase + Math.floor(depth / 3) + (kind === 'cache' ? 1 : kind === 'vault' || kind === 'depot' ? 2 : 0);


  // entry door (toward lowest depth neighbour)
  for (const r of rooms) {
    let best = null;
    for (const d of r.doors) if (!best || rooms[d.nb].depth < rooms[best.nb].depth) best = d;
    r.entry = best ? { x: best.x, z: best.z } : { x: r.cx, z: r.cz };
  }

  let reachNear = null; const canReach = (x, z) => { if (!reachNear) floodMap(); return reachNear({ x, z }, 1.7); };
  // waves
  function placeUnit(r, kind, wv, used) {
      const farD = Math.max(r.w, r.d) * 0.42;
      const m = kind === 'turret' ? 3.5 : 5;
      // garrison (first wave): wait on the far side of the room, tucked behind pillars / crates / barriers
      if (wv === 0 && kind !== 'turret' && r.occupied && r.occupied.length && fightRng() < 0.75) {
        for (let i = 0; i < 36; i++) {
          const o = r.occupied[Math.floor(fightRng() * r.occupied.length)];
          const ex = o.x - r.entry.x, ez = o.z - r.entry.z, el = Math.hypot(ex, ez) || 1; if (el < farD) continue;
          const off = o.r + 2.4 + fightRng() * 1.5, x = o.x + ex / el * off + (fightRng() - 0.5) * 3, z = o.z + ez / el * off + (fightRng() - 0.5) * 3;
          if (x < r.minX + m || x > r.maxX - m || z < r.minZ + m || z > r.maxZ - m || inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5) || !canReach(x, z)) continue;
          let ok = true; for (const u of used) if ((u.x - x) ** 2 + (u.z - z) ** 2 < 9) { ok = false; break; }
          if (ok) { used.push({ x, z }); return { x, z }; }
        }
      }
      for (let i = 0; i < 40; i++) {
        const x = fightRng.range(r.minX + m, r.maxX - m), z = fightRng.range(r.minZ + m, r.maxZ - m);
        if (Math.hypot(x - r.entry.x, z - r.entry.z) < (wv === 0 ? Math.max(16, farD) : 16) + (i > 30 ? -8 : 0)) continue;
        if (inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5) || !canReach(x, z)) continue;
        let ok = true; for (const u of used) if ((u.x - x) ** 2 + (u.z - z) ** 2 < 6) { ok = false; break; }
        if (ok) { used.push({ x, z }); return { x, z }; }
      }
      let x = r.cx, z = r.cz;
      for (let i = 0; i < 80; i++) { const tx = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), tz = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); x = tx; z = tz; if (!inOther(r, tx, tz, 1) && freeAt(r, tx, tz, 2.2, 0.5)) break; }
      used.push({ x, z }); return { x, z };
  }
  function genWaves(r) {
    const eff = r.depth + spec.effOff;
    const pool = Object.keys(ENEMY_KINDS).filter((k) => k !== 'boss' && ENEMY_KINDS[k].minDepth < 90 && (ENEMY_KINDS[k].cost <= spec.maxCost || (ENEMY_KINDS[k].big && spec.maxCost >= 7)) && ENEMY_KINDS[k].minDepth <= eff);
    const caps = { turret: 3, heavy: 2, sniper: 2, artillery: 2, spitter: 3, charger: 4, ravager: 4, gorger: 3, bonecaster: 2, brute: 2, titan: 1, asc_tempest: 3, asc_veil: 2, asc_nova: 2 };
    // faction mix: each room has a dominant faction and sometimes a minor second one
    const FAC = (k) => ENEMY_KINDS[k].faction || 'machine';
    const facW = eff <= 0 ? { machine: 0.86, beast: 0.14, ascendant: 0 } : { machine: 0.55, beast: 0.25, ascendant: 0.2 };
    for (const f in facW) if (!pool.some((k) => FAC(k) === f)) facW[f] = 0;
    const pickFac = (excl) => {
      let t = 0; for (const f in facW) if (f !== excl) t += facW[f];
      if (t <= 0) return 'machine';
      let q = fightRng() * t; for (const f in facW) { if (f === excl) continue; if ((q -= facW[f]) <= 0 && facW[f] > 0) return f; }
      return 'machine';
    };
    const dom = pickFac(null);
    const sec = fightRng() < (eff <= 0 ? 0.15 : 0.4) ? pickFac(dom) : null;
    let nWaves;
    if (defId === 'outpost') nWaves = r.depth <= 1 ? 1 : 2;
    else if (defId === 'bunker') nWaves = r.depth >= 3 && fightRng() < 0.5 ? 3 : 2;
    else nWaves = r.depth >= 4 || fightRng() < 0.4 ? 3 : 2;
    const waves = [];
    const used = [], posFor = (kind, w) => placeUnit(r, kind, w, used);
    for (let w = 0; w < nWaves; w++) {
      used.length = 0;
      let budget = (spec.base + r.depth * spec.perDepth) * (1 + w * 0.15) * (nWaves === 1 ? 1.15 : 1) * (0.8 + r.w * r.d / 6000) * (r.depth <= 1 ? 0.5 : r.depth === 2 ? 0.75 : 1);   // gentle start: half in the first area, 3/4 in the second
      const wave = []; const counts = {};
      let guard = 0;
      if (pool.includes('titan') && w >= 1 && !r._titan && budget >= 12 && fightRng() < (dom === 'beast' ? 0.22 : sec === 'beast' ? 0.08 : 0.01)) { // rare mini-boss, never in the opening wave
        r._titan = true; counts.titan = 1; budget -= ENEMY_KINDS.titan.cost; const p = posFor('titan', w); wave.push({ kind: 'titan', x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
      }
      while (budget >= 1 && wave.length < 15 && guard++ < 60) {
        let opts = pool.filter((k) => k !== 'titan' && ENEMY_KINDS[k].cost <= budget && (counts[k] || 0) < (caps[k] || 99));
        if (!opts.length) break;
        { const want = sec && fightRng() < 0.25 ? sec : dom; let sub = opts.filter((k) => FAC(k) === want); if (!sub.length) sub = opts.filter((k) => FAC(k) === dom); if (sub.length) opts = sub; }
        let tw = 0; const ws = opts.map((k) => { const wt = 1 / Math.pow(ENEMY_KINDS[k].cost, 0.6) * (counts[k] ? 0.8 : 1.2); tw += wt; return wt; });
        let pick = fightRng() * tw, kind = opts[0];
        for (let i = 0; i < opts.length; i++) { if ((pick -= ws[i]) <= 0) { kind = opts[i]; break; } }
        counts[kind] = (counts[kind] || 0) + 1; budget -= ENEMY_KINDS[kind].cost;
        const p = posFor(kind, w); wave.push({ kind, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
      }
      if (!wave.length) { const p = posFor('drone', w); wave.push({ kind: 'drone', x: p.x, z: p.z }); }
      waves.push(wave);
    }
    return waves;
  }
  function genBossWave(r) {
    used0.length = 0;
    const away = { x: r.cx - (r.entry.x - r.cx) * 0.3, z: r.cz - (r.entry.z - r.cz) * 0.3 };
    for (let i = 0; i < 60 && !freeAt(r, away.x, away.z, 4.5, 1); i++) { away.x = r.cx + fightRng.range(-10, 10); away.z = r.cz + fightRng.range(-10, 10); }
    const wave = [{ kind: 'boss', x: away.x, z: away.z }];
    const adds = ['trooper', 'trooper', 'drone', 'drone', 'drone', 'turret'];
    for (const kind of adds) {
      let p = null;
      for (let i = 0; i < 40 && !p; i++) {
        const x = fightRng.range(r.minX + 5, r.maxX - 5), z = fightRng.range(r.minZ + 5, r.maxZ - 5);
        if (Math.hypot(x - away.x, z - away.z) < 10 || Math.hypot(x - r.entry.x, z - r.entry.z) < 14 || inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5) || !canReach(x, z)) continue;
        p = { x, z };
      }
      for (let i = 0; i < 80 && !p; i++) { const x = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), z = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); if (!inOther(r, x, z, 1) && freeAt(r, x, z, 2.2, 0.5)) p = { x, z }; }
      if (!p) p = { x: r.cx, z: r.cz };
      wave.push({ kind, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
    }
    return [wave];
  }
  const used0 = [];
  // ----- campaign fights: exact head counts, composition from the difficulty (0..100) and the world's faction weights -----
  const CAPS = { turret: 3, heavy: 2, sniper: 2, artillery: 2, spitter: 3, charger: 4, ravager: 5, gorger: 3, bonecaster: 2, brute: 2, asc_tempest: 3, asc_veil: 2, asc_nova: 2 };
  const roomDiff = (r) => Math.max(0, Math.min(100, mission.difficulty + (r.prog - 0.45) * 14));
  // difficulty -> depth of the free-play dungeons (0 = first rooms, 50 = middle of the bunker, 100 = far end of the station)
  const effOf = (d) => (d < 50 ? d / 50 * 3.2 : 3.2 + (d - 50) / 50 * 5.8), maxCostOf = (d) => (d < 12 ? 3 : d < 34 ? 4 : d < 58 ? 5 : d < 72 ? 6 : 7), meanCostOf = (d) => 1.5 + d * 0.021;
  function pickUnits(n, d, small) { // n kinds whose total threat follows the difficulty
    const eff = effOf(d), mc = small ? Math.min(4, maxCostOf(d)) : maxCostOf(d), pool = Object.keys(ENEMY_KINDS).filter((k) => { const K = ENEMY_KINDS[k]; return K.cost <= mc && K.minDepth <= eff && !K.big && !K.boss; });
    const FAC = (k) => ENEMY_KINDS[k].faction || 'machine', W = mission.fac || { machine: 0.6, beast: 0.25, ascendant: 0.15 };
    const pickFac = (not) => { let t = 0; for (const f in W) if (f !== not && pool.some((k) => FAC(k) === f)) t += W[f]; let q = fightRng() * t; for (const f in W) if (f !== not && pool.some((k) => FAC(k) === f) && (q -= W[f]) <= 0) return f; return 'machine'; };
    const dom = pickFac(null), sec = fightRng() < 0.2 + d * 0.004 ? pickFac(dom) : null, counts = {}, out = [];
    let budget = n * meanCostOf(d) * (dom === 'machine' ? 1 : 1.2) * (small ? 0.8 : 1);
    for (let i = 0; i < n; i++) {
      const left = n - i, room = budget - (left - 1), avg = Math.max(1, budget / left), want = sec && fightRng() < 0.28 ? sec : dom;
      let opts = pool.filter((k) => ENEMY_KINDS[k].cost <= Math.max(1, room) && (counts[k] || 0) < (CAPS[k] || 99)); if (!opts.length) opts = ['drone'];
      const sub = opts.filter((k) => FAC(k) === want); if (sub.length) opts = sub;
      let tw = 0; const ws = opts.map((k) => { const x = (ENEMY_KINDS[k].cost - avg) / 1.7, w = (0.12 + Math.exp(-x * x)) * (counts[k] ? 0.75 : 1.25) * (k === 'turret' ? 0.6 : 1); tw += w; return w; });
      let q = fightRng() * tw, kind = opts[0]; for (let j = 0; j < opts.length; j++) if ((q -= ws[j]) <= 0) { kind = opts[j]; break; }
      counts[kind] = (counts[kind] || 0) + 1; budget -= ENEMY_KINDS[kind].cost; out.push(kind);
    }
    return out;
  }
  const r1 = (v) => Math.round(v * 10) / 10;
  function missionWaves(r, n) {
    const d = roomDiff(r), per = 3.6 + d * 0.018, nw = Math.max(Math.ceil(n / 13), Math.min(d < 18 ? 2 : d < 60 ? 3 : 4, Math.max(1, Math.round(n / per)))), waves = [];
    for (let w = 0, left = n; w < nw; w++) { const c = w === nw - 1 ? left : Math.max(1, Math.floor(left / (nw - w))), used = []; left -= c; waves.push(pickUnits(c, d).map((kind) => { const p = placeUnit(r, kind, w, used); return { kind, x: r1(p.x), z: r1(p.z) }; })); }
    if (d >= 65 && nw > 1 && mission.boss !== 'titan' && fightRng() < 0.05 + (mission.fac ? mission.fac.beast * 0.2 : 0)) waves[nw - 1][0].kind = 'titan';   // rare brute, never in the opening wave
    return waves.filter((w) => w.length);
  }
  function missionBossWave(r, adds) {
    const big = PATH_BOSS.has(r.bossKind) && r.bossKind !== 'phantom', rad = big ? 7 : 4.5, used = [], out = [];
    let p = null; for (let i = 0; i < 200 && !p; i++) { const k = Math.sqrt(i / 200) * 0.36, a = i * 2.4, x = r.cx - (r.entry.x - r.cx) * 0.3 + Math.cos(a) * k * r.w, z = r.cz - (r.entry.z - r.cz) * 0.3 + Math.sin(a) * k * r.d; if (inRoomMargin(r, x, z, rad + 2) && freeAt(r, x, z, i < 120 ? rad : rad * 0.6, 0.5)) p = { x, z }; }
    if (!p) p = { x: r.cx, z: r.cz };
    out.push({ kind: r.bossKind, x: r1(p.x), z: r1(p.z), opts: { stage: r.bossStage } }); used.push(p);
    const turrets = Math.min(3, r.bossKind === 'phantom' ? Math.ceil(adds * 0.4) : Math.floor(adds * 0.25)), kinds = pickUnits(adds - turrets, roomDiff(r), true).map((k) => (k === 'turret' ? 'trooper' : k));
    for (let i = 0; i < turrets; i++) kinds.unshift('turret');
    for (const kind of kinds) { const q = placeUnit(r, kind, 1, used); out.push({ kind, x: r1(q.x), z: r1(q.z) }); }
    return [out];
  }
  if (mission) {
    const bs = rooms.filter((r) => r.type === 'boss'), cs = rooms.filter((r) => r.type === 'combat'), P = missionPlaced(mission);
    let left = P - bs.length;
    const each = bs.length ? (cs.length ? Math.min(mission.actBoss ? 8 : 5, Math.max(1, Math.round(P * (bs.length > 1 ? 0.13 : 0.17))), Math.max(0, Math.floor((left - cs.length * 2) / bs.length))) : 0) : 0;
    const share = bs.map(() => each); left -= each * bs.length; if (!cs.length) for (let i = 0; left > 0; i++, left--) share[i % share.length]++;
    bs.forEach((r, i) => { r.fight = { waves: missionBossWave(r, share[i]), wave: 0 }; });
    // the rest by room size, a little heavier toward the end
    const w = cs.map((r) => (0.7 + 0.6 * r.prog) * Math.sqrt(r.w * r.d) * (0.88 + fightRng() * 0.24)), tot = w.reduce((a, b) => a + b, 0), n = w.map((v) => Math.max(1, Math.floor(v / tot * left)));
    let rest = left - n.reduce((a, b) => a + b, 0); for (let i = cs.length - 1; rest && cs.length; i = (i + cs.length - 1) % cs.length) { if (rest > 0) { n[i]++; rest--; } else if (n[i] > 1) { n[i]--; rest++; } else if (n.every((v) => v <= 1)) break; }
    cs.forEach((r, i) => { r.fight = { waves: missionWaves(r, n[i]), wave: 0 }; });
  } else for (const r of rooms) {
    if (r.type === 'combat') r.fight = { waves: genWaves(r), wave: 0 };
    else if (r.type === 'boss') r.fight = { waves: genBossWave(r), wave: 0 };
  }
  let placed = 0; for (const r of rooms) if (r.fight) for (const w of r.fight.waves) placed += w.length;

  // ----- dynamic objects -----
  const dyn = new THREE.Group(); dyn.name = 'dungeon-dyn'; scene.add(dyn);
  const mats = [litMat, glowMat, flickMat, glassMat, outMat];
  const geoms = disposables;
  const unitBox = new THREE.BoxGeometry(1, 1, 1); geoms.push(unitBox);
  // loot / repair meshes
  const kindCol = { crate: 0x3ad0ff, cache: 0xc070ff, vault: 0xffa830, depot: 0xffd880 };
  const beaconMats = {};
  for (const k in kindCol) { beaconMats[k] = new THREE.MeshBasicMaterial({ color: kindCol[k], transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(beaconMats[k]); }
  const bodyMat = { crate: new THREE.MeshLambertMaterial({ color: 0x4b5666 }), cache: new THREE.MeshLambertMaterial({ color: 0x57406e }), vault: new THREE.MeshLambertMaterial({ color: 0x6e5a36 }), depot: new THREE.MeshLambertMaterial({ color: 0x7a6844 }) };
  for (const k in beaconMats) patchBeam(beaconMats[k], 16);
  const accMat = {}; for (const k in kindCol) { accMat[k] = new THREE.MeshBasicMaterial({ color: kindCol[k] }); mats.push(accMat[k]); mats.push(bodyMat[k]); }
  const dimMat = new THREE.MeshBasicMaterial({ color: 0x2a2f38 }); mats.push(dimMat);
  const beaconGeo = new THREE.BoxGeometry(0.35, 16, 0.35); beaconGeo.translate(0, 8, 0); geoms.push(beaconGeo);
  const animNodes = [];
  const BRASS = [0.19, 0.115, 0.042], BRASS2 = [0.32, 0.2, 0.08], IRON = [0.05, 0.047, 0.045], HAZ = [0.6, 0.42, 0.05];
  const partMesh = (b, mat, parent) => { const m = b.mesh(mat); if (m) { geoms.push(m.geometry); parent.add(m); } return m; };
  const tintMat = (hex, k = 1) => { const m = new THREE.MeshBasicMaterial({ vertexColors: true }); m.color.setHex(hex).multiplyScalar(k); mats.push(m); return m; };
  // wide soft column of light over the important finds
  function bigBeam(hex, op, parent, w = 1.3) {
    const g = new THREE.BoxGeometry(w, 26, w); g.translate(0, 13, 0); geoms.push(g);
    const m = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }); patchBeam(m, 26); mats.push(m);
    const b = new THREE.Mesh(g, m); parent.add(b); return b;
  }
  // depot: a sealed armoury container. The player opens it from the lit plate in front; two blast doors slide apart
  function makeDepot(node) {
    const grp = new THREE.Group(), L = new Batch(), G = new Batch(), body = [0.11, 0.1, 0.075], z0 = -4.65;
    L.box(0, 0.35, z0, 11.4, 0.7, 6, IRON); L.box(0, 2.9, z0, 10.6, 4.4, 5, body); L.box(0, 5.35, z0, 11, 0.5, 5.4, BRASS); L.box(0, 5.8, z0, 7, 0.5, 2.6, scale3(body, 0.8));
    for (const x of [-5.2, -2.9, 2.9, 5.2]) L.box(x, 2.9, z0, 0.5, 4.8, 5.7, BRASS); for (const x of [-4.05, 4.05]) { L.box(x, 3, -2.1, 1.7, 2.6, 0.3, scale3(body, 1.4)); for (let i = 0; i < 3; i++) G.box(x, 2.3 + i * 0.7, -1.92, 1.2, 0.16, 0.06, [0.55, 0.36, 0.12]); }
    for (const x of [-4, 4]) { L.cone(x, 5.6, z0, 0.6, 0.9, 6, BRASS2, 0.7); G.cone(x, 6.4, z0, 0.42, 0.5, 6, [0.9, 0.55, 0.18], 0.6); }
    L.box(0, 2.6, -2.35, 5.2, 4, 0.2, [0.03, 0.02, 0.01]); G.box(0, 2.4, -2.2, 4.8, 3.4, 0.1, [0.9, 0.5, 0.14]);
    for (let i = 0; i < 9; i++) G.box(-4.6 + i * 1.15, 5.36, -1.9, 0.56, 0.4, 0.06, i & 1 ? HAZ : [0.08, 0.08, 0.08]);
    L.box(0, 0.04, 0, 5.6, 0.08, 3.4, IRON); for (const [x, z, w, d] of [[0, 1.6, 5.6, 0.22], [0, -1.6, 5.6, 0.22], [-2.7, 0, 0.22, 3.4], [2.7, 0, 0.22, 3.4]]) G.box(x, 0.1, z, w, 0.05, d, [0.7, 0.44, 0.14]);
    partMesh(L, litMat, grp); const gm = tintMat(0xffffff); partMesh(G, gm, grp);
    node._doors = [-1, 1].map((q) => { const d = new THREE.Group(), l = new Batch(), g = new Batch(); l.box(0, 2.5, 0, 2.5, 3.9, 0.4, [0.14, 0.12, 0.085]); l.box(-q * 1.05, 2.5, 0.12, 0.35, 3.9, 0.4, BRASS2); for (let i = 0; i < 3; i++) l.box(0, 1.3 + i * 1.2, 0.2, 2, 0.28, 0.25, BRASS); g.box(-q * 1.14, 2.5, 0.36, 0.1, 1.5, 0.06, [0.9, 0.5, 0.16]); partMesh(l, litMat, d); partMesh(g, gm, d); d.position.set(q * 1.26, 0, -1.95); grp.add(d); return d; });
    node._beacon = bigBeam(kindCol.depot, 0.3, grp); node._gm = gm; node._anim = 0; node.mesh = grp; grp.position.set(node.x, 0, node.z); dyn.add(grp); return node;
  }
  const FUEL_COL = 0xff58c0;
  function makeFuel(node) {
    const grp = new THREE.Group(), L = new Batch(), G = new Batch(), can = new THREE.Group(), cl = new Batch(), cg = new Batch(), gm = tintMat(0xffffff);
    L.cone(0, 0, 0, 2.3, 0.35, 8, IRON, 0.92); L.cone(0, 0.35, 0, 1.6, 0.5, 8, BRASS, 0.85); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.785, c = Math.cos(a), q = Math.sin(a); L.tube([[c * 1.7, 0.2, q * 1.7, 0.2], [c * 1.75, 1.6, q * 1.75, 0.17], [c * 1.1, 2.4, q * 1.1, 0.12]], BRASS, BRASS2); G.box(c * 2.9, 0.06, q * 2.9, 1.6, 0.05, 0.28, [0.8, 0.16, 0.48], -a + Math.PI / 2); }
    cl.cone(0, 0, 0, 0.95, 0.5, 8, BRASS2, 0.95); cl.cone(0, 2.7, 0, 0.9, 0.55, 8, BRASS2, 0.7); cl.box(0, 3.4, 0, 0.9, 0.18, 0.2, BRASS2); for (let i = 0; i < 4; i++) { const a = i * 1.5708; cl.box(Math.cos(a) * 0.86, 1.6, Math.sin(a) * 0.86, 0.16, 2.4, 0.16, BRASS); }
    cg.cone(0, 0.5, 0, 0.74, 2.2, 8, [0.85, 0.16, 0.5], 1, 0, 0, 0, 0.35); cg.cone(0, 1.45, 0, 0.8, 0.22, 8, [1, 0.6, 0.82], 1);
    partMesh(L, litMat, grp); partMesh(G, gm, grp); partMesh(cl, litMat, can); partMesh(cg, gm, can); can.position.y = 0.9; can.scale.setScalar(1.15); grp.add(can);
    node._can = can; node._gm = gm; node._beacon = bigBeam(FUEL_COL, 0.34, grp); node._anim = 0; node.mesh = grp; grp.position.set(node.x, 0, node.z); dyn.add(grp);
  }
  // mech port: a cradle that holds a dormant mech; its arms swing away when the mech is claimed
  function makePort(p) {
    const grp = new THREE.Group(), L = new Batch(), G = new Batch(), gm = tintMat(0x8fe8ff), st = [0.085, 0.083, 0.08];
    L.cone(0, 0, 0, 4.4, 0.12, 10, IRON, 0.98); for (let i = 0; i < 10; i++) { const a = i * 0.6283; if (Math.sin(a) > -0.75) G.box(Math.cos(a) * 3.9, 0.15, Math.sin(a) * 3.9, 1.5, 0.05, 0.22, [0.45, 0.48, 0.5], -a + Math.PI / 2); }
    L.box(0, 3.4, -4.9, 7.6, 6.8, 1.2, scale3(st, 0.8)); for (let i = 0; i < 4; i++) L.box(0, 1 + i * 1.7, -4.2, 5.4, 0.3, 0.3, BRASS);
    for (const q of [-1, 1]) { L.box(q * 4.6, 4.2, -3.6, 1.7, 8.4, 2.8, st); L.box(q * 4.6, 0.4, -3.6, 2.2, 0.8, 3.3, BRASS); L.box(q * 4.6, 8.5, -3.6, 2, 0.4, 3.1, BRASS2); G.box(q * 4.6, 5, -2.16, 0.3, 4.6, 0.06, [0.6, 0.66, 0.7]); L.tube([[q * 4.4, 8, -3.4, 0.3], [q * 2.4, 9.3, -3.2, 0.28], [0, 9.6, -3.2, 0.28]], BRASS2); }
    L.box(0, 9.3, -3.4, 2.4, 0.8, 1.4, st); G.box(0, 8.85, -3.1, 1.8, 0.12, 0.8, [1, 1, 1]);
    partMesh(L, litMat, grp); partMesh(G, gm, grp);
    p._arms = [-1, 1].map((q) => { const a = new THREE.Group(), l = new Batch(); l.box(-q * 1.1, 0, 0.9, 0.5, 0.6, 2.6, BRASS2); l.box(-q * 1.5, 0, 2.1, 1.1, 0.9, 0.5, IRON); partMesh(l, litMat, a); a.position.set(q * 4.5, 4.4, -2.4); grp.add(a); return a; });
    p._gm = gm; p._beacon = bigBeam(0x8fe8ff, 0.22, grp); p._beacon.position.z = -4.9; p._anim = 0; p.mesh = grp; grp.position.set(p.x, 0, p.z); dyn.add(grp);
  }
  for (const n of fuelNodes) makeFuel(n);
  if (mechPort) makePort(mechPort);
  function makeLoot(node) {
    if (node.kind === 'depot') return makeDepot(node);
    const k = node.kind; const s = k === 'vault' ? 2.6 : k === 'cache' ? 2.1 : 1.7;
    const grp = new THREE.Group();
    const body = new THREE.Mesh(unitBox, bodyMat[k]); body.scale.set(s * 1.3, s * 0.7, s); body.position.y = s * 0.35; grp.add(body);
    const stripe = new THREE.Mesh(unitBox, accMat[k]); stripe.scale.set(s * 1.36, s * 0.14, s * 1.06); stripe.position.y = s * 0.45; grp.add(stripe);
    const pivot = new THREE.Group(); pivot.position.set(0, s * 0.7, -s * 0.5);
    const lid = new THREE.Mesh(unitBox, bodyMat[k]); lid.scale.set(s * 1.3, s * 0.2, s); lid.position.set(0, s * 0.1, s * 0.5); pivot.add(lid);
    const gem = new THREE.Mesh(unitBox, accMat[k]); gem.scale.set(s * 0.3, s * 0.12, s * 0.3); gem.position.set(0, s * 0.24, s * 0.5); pivot.add(gem);
    grp.add(pivot);
    const beacon = new THREE.Mesh(beaconGeo, beaconMats[k]); grp.add(beacon);
    grp.position.set(node.x, 0, node.z); grp.rotation.y = lootRng.range(0, Math.PI * 2);
    dyn.add(grp);
    node.mesh = grp; node._pivot = pivot; node._beacon = beacon; node._stripe = stripe; node._anim = 0;
    return node;
  }
  function addLoot(r, kind, x, z, minRarity = kind === 'depot' ? 2 : 0) {
    if (kind !== 'depot') { // nudge out of any prop the spot search could not avoid in a crowded room
      const q = { x, z };
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let ix = bx(q.x - 1.5); ix <= bx(q.x + 1.5); ix++) for (let iz = bz(q.z - 1.5); iz <= bz(q.z + 1.5); iz++) { const b = buckets[iz * nbx + ix]; for (let k = 0; k < b.length; k++) if (push(q, 1.5, b[k])) moved = true; }
        if (!moved) break;
      }
      x = q.x; z = q.z;
    }
    const node = { id: nextId++, x, z, kind, tier: tierFor(r.depth, kind), taken: false, roomId: r.id, minRarity };
    r.occupied.push({ x, z, r: 2 });
    lootNodes.push(node); makeLoot(node); return node;
  }
  const repGeo = new THREE.CylinderGeometry(2.2, 2.4, 0.3, 8); geoms.push(repGeo);
  const repCol = new THREE.MeshBasicMaterial({ color: 0x40ff90 }); const repOff = new THREE.MeshBasicMaterial({ color: 0x2a3a32 }); mats.push(repCol, repOff);
  const repBeaconMat = new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }); patchBeam(repBeaconMat, 16); mats.push(repBeaconMat);
  const repBase = new THREE.MeshLambertMaterial({ color: 0x35403c }); mats.push(repBase);
  function addRepair(r, x, z) {
    const node = { id: nextId++, x, z, used: false, roomId: r.id, pool: 0.75, poolMax: 0.75, phase: 0, prog: 0, armed: true, idleT: 0 };
    r.occupied.push({ x, z, r: 2.6 });
    const grp = new THREE.Group();
    const pad = new THREE.Mesh(repGeo, repBase); pad.position.y = 0.15; grp.add(pad);
    const glow = new THREE.Mesh(unitBox, repCol); glow.scale.set(0.6, 0.12, 2.2); glow.position.y = 0.36; grp.add(glow);
    const glow2 = new THREE.Mesh(unitBox, repCol); glow2.scale.set(2.2, 0.12, 0.6); glow2.position.y = 0.36; grp.add(glow2);
    const post = new THREE.Mesh(unitBox, repBase); post.scale.set(0.8, 3.2, 0.8); post.position.set(0, 1.6, -1.6); grp.add(post);
    const lamp = new THREE.Mesh(unitBox, repCol); lamp.scale.set(1.0, 0.4, 1.0); lamp.position.set(0, 3.3, -1.6); grp.add(lamp);
    const beacon = new THREE.Mesh(beaconGeo, repBeaconMat); beacon.scale.y = 0.6; grp.add(beacon);
    // vertical charge gauge beside the bay: drains as it heals
    const gaugeBg = new THREE.Mesh(unitBox, repBase); gaugeBg.scale.set(0.9, 6.4, 0.9); gaugeBg.position.set(3.6, 3.2, 0); grp.add(gaugeBg);
    const gaugeFillMat = new THREE.MeshBasicMaterial({ color: 0x40ff90 }); mats.push(gaugeFillMat);
    const gaugeFill = new THREE.Mesh(unitBox, gaugeFillMat); gaugeFill.scale.set(0.55, 5.8, 0.55); gaugeFill.position.set(3.6, 3.2, 0.05); grp.add(gaugeFill);
    const bayRingGeo = new THREE.RingGeometry(1.5, 2.1, 28); bayRingGeo.rotateX(-Math.PI / 2); geoms.push(bayRingGeo);
    const bayRingMat = new THREE.MeshBasicMaterial({ color: 0x80ffb0, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }); mats.push(bayRingMat);
    const bayRing = new THREE.Mesh(bayRingGeo, bayRingMat); bayRing.position.y = 0.4; bayRing.visible = false; grp.add(bayRing);
    grp.position.set(x, 0, z); dyn.add(grp);
    node.mesh = grp; node._parts = [glow, glow2, lamp]; node._beacon = beacon; node._gauge = gaugeFill; node._gaugeMat = gaugeFillMat; node._bayRing = bayRing; node._bayRingMat = bayRingMat;
    repairNodes.push(node); return node;
  }

  // exit pads
  const ringGeo = new THREE.RingGeometry(2.6, 3.2, 28); ringGeo.rotateX(-Math.PI / 2); geoms.push(ringGeo);
  const discGeo = new THREE.CircleGeometry(2.6, 28); discGeo.rotateX(-Math.PI / 2); geoms.push(discGeo);
  const padRingMat = new THREE.MeshBasicMaterial({ color: 0x40b0ff, transparent: true, opacity: 0.95, depthWrite: false }); const padDiscMat = new THREE.MeshBasicMaterial({ color: 0x2070ff, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(padRingMat, padDiscMat);
  const padBeaconGeo = new THREE.BoxGeometry(0.7, 30, 0.7); padBeaconGeo.translate(0, 15, 0); geoms.push(padBeaconGeo);
  const padBeaconMat = new THREE.MeshBasicMaterial({ color: 0x50c8ff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }); patchBeam(padBeaconMat, 30); mats.push(padBeaconMat);
  const padMeshes = [], padRing2 = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false }); padRing2.color = padRingMat.color; mats.push(padRing2);
  const PAD_ON = 0x40b0ff, PAD_OFF = 0xff2a18; let padFlash = 0;
  const lockBars = [];
  function paintPads(locked) { const c = locked ? PAD_OFF : PAD_ON; padRingMat.color.setHex(c).multiplyScalar(locked ? 0.55 : 1); padDiscMat.color.setHex(locked ? 0x7a1008 : 0x2070ff); padBeaconMat.color.setHex(locked ? 0xff3020 : 0x50c8ff); for (const m of lockBars) m.visible = locked; }
  function addExitPad(p) {
    const grp = new THREE.Group();
    { // the landing pad itself: iron deck, brass rim, four lamp masts, approach marks
      const L = new Batch(), G = new Batch(), X = new Batch();
      L.cone(0, 0, 0, 7.2, 0.05, 12, [0.05, 0.048, 0.046], 0.995); L.cone(0, 0.02, 0, 4.4, 0.05, 12, [0.085, 0.08, 0.074], 0.99);
      for (let i = 0; i < 12; i++) { const a = i * 0.5236; L.box(Math.cos(a) * 6.8, 0.08, Math.sin(a) * 6.8, 3.6, 0.14, 0.5, i & 1 ? BRASS2 : BRASS, -a + Math.PI / 2); }
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { L.box(x * 6, 0.3, z * 6, 1.3, 0.6, 1.3, BRASS); L.box(x * 6, 1.6, z * 6, 0.4, 2.8, 0.4, IRON); G.box(x * 6, 3.2, z * 6, 0.8, 0.6, 0.8, [1, 1, 1]); const a = Math.atan2(z, x); for (let i = 0; i < 2; i++) G.box(Math.cos(a) * (4.9 + i * 0.7), 0.12, Math.sin(a) * (4.9 + i * 0.7), 0.24, 0.04, 1.1 - i * 0.3, [0.8, 0.8, 0.8], -a); }
      for (const q of [-1, 1]) { G.box(q * 1, 0.12, 0, 0.36, 0.04, 2.6, [0.7, 0.7, 0.7]); } G.box(0, 0.12, 0, 2, 0.04, 0.36, [0.7, 0.7, 0.7]);
      for (const q of [-1, 1]) X.box(0, 0.5, 0, 8.4, 0.35, 0.5, [1, 1, 1], q * 0.785);
      partMesh(L, litMat, grp); padRingMat.vertexColors = true; partMesh(G, padRingMat, grp); const x = partMesh(X, padRingMat, grp); x.visible = false; lockBars.push(x);
    }
    const ring = new THREE.Mesh(ringGeo, padRing2); ring.position.y = 0.14; grp.add(ring);
    const disc = new THREE.Mesh(discGeo, padDiscMat); disc.position.y = 0.13; grp.add(disc);
    for (let i = 0; i < 4; i++) { const a = new THREE.Mesh(unitBox, padRing2); const ang = i * Math.PI / 2; a.scale.set(0.3, 0.1, 1.0); a.position.set(Math.cos(ang) * 3.6, 0.08, Math.sin(ang) * 3.6); a.rotation.y = -ang; grp.add(a); }
    const beam = new THREE.Mesh(padBeaconGeo, padBeaconMat); grp.add(beam);
    grp.position.set(p.x, 0, p.z); dyn.add(grp); padMeshes.push(grp);
  }
  for (const p of exitPads) addExitPad(p);
  paintPads(!!(exitPads[0] && exitPads[0].locked));

  // place initial nodes
  const placeRng = makeRng(baseSeed + 555);
  let repairTarget = Math.max(1, Math.round(def.rooms / 4.5));
  let repairCount = 0;
  for (const r of rooms) {
    if (r.type === 'rest' || r.type === 'exit') {
      const sp = findSpot(r, 2.6, 5, placeRng, 2, { x: r.cx, z: r.cz }, 6); addRepair(r, sp.x, sp.z); repairCount++;
    }
  }
  // loot lives only in loot rooms (and in a vault when a boss falls), always well away from the room's entrance door
  const lootSpot = (r, rad, wm, pad) => {
    let best = null, bd = -1;
    for (let i = 0; i < 60; i++) {
      const sp = findSpot(r, rad, wm, placeRng, pad); if (!lootOk(r, sp.x, sp.z) || !canReach(sp.x, sp.z)) continue;
      let d = Math.hypot(sp.x - r.entry.x, sp.z - r.entry.z);
      for (const dd of r.doors) d = Math.min(d, Math.hypot(sp.x - dd.x, sp.z - dd.z) * 1.6);
      if (d >= 14) return sp;
      if (d > bd) { bd = d; best = sp; }
    }
    return best;
  };
  const dropLoot = (r, kind, rad, wm, pad) => { const sp = lootSpot(r, rad, wm, pad); if (sp) addLoot(r, kind, sp.x, sp.z); };
  if (depotAt) addLoot(depotAt.room, 'depot', depotAt.x, depotAt.z);
  const plain = rooms.some((r) => r.type === 'loot' && !r.spec.length);
  for (const r of rooms) {
    if (r.type !== 'loot' && !(r.spec.length && r.type === 'combat' && !plain)) continue;
    if (r.vault) { dropLoot(r, 'vault', 2.6, 5, 2); dropLoot(r, 'cache', 2.1, 5, 1.5); continue; }
    const n = r.spec.length ? 1 : 1 + Math.floor(placeRng() * 2);
    for (let i = 0; i < n; i++) dropLoot(r, i === 0 && placeRng() < 0.35 ? 'cache' : 'crate', 2, 4.5, 1.5);
  }
  // extra repair stations in loot rooms to reach ~1 per 4.5 rooms
  for (const r of rooms.filter((x) => x.type === 'loot' && !x.vault && !mission)) {
    if (repairCount >= repairTarget) break;
    const sp = findSpot(r, 2.6, 5, placeRng, 2); addRepair(r, sp.x, sp.z); repairCount++;
  }

  // campaign maps: quiet rooms first, then fight rooms late on the path (so there is a bay before a boss)
  if (mission) {
    const order = rooms.filter((r) => r.type === 'empty' || r.type === 'combat' || r.type === 'exit').sort((a, b) => (a.type === 'empty' ? 0 : a.type === 'combat' ? 1 : 2) - (b.type === 'empty' ? 0 : b.type === 'combat' ? 1 : 2) || b.prog - a.prog);
    for (const r of order) { if (repairCount >= repairTarget) break; const sp = findSpot(r, 2.6, 5, placeRng, 2); if (!freeAt(r, sp.x, sp.z, 2.4, 0)) continue; addRepair(r, sp.x, sp.z); repairCount++; }
  }
  if (strict) {   // rules the player relies on: reroll the map if one is broken
    if (!exitPads.length || (!lootNodes.length && !(mission && mission.boss)) || lootNodes.some((n) => !lootOk(rooms[n.roomId], n.x, n.z))) return null;
    if (Math.hypot(exitPads[0].x - spawn.x, exitPads[0].z - spawn.z) < 70) return null;
    if (mission && placed !== missionPlaced(mission)) return null;
    if (!allReachable()) return null;
  }
  // can a wide mech walk from the start to every pad and every important find? (coarse flood fill; breakable cover counts as blocked)
  function floodMap() {
    const S = 1.6, W = Math.ceil((bounds.maxX - bounds.minX) / S) + 1, H = Math.ceil((bounds.maxZ - bounds.minZ) / S) + 1, seen = new Uint8Array(W * H), ix = (x) => Math.round((x - bounds.minX) / S), iz = (z) => Math.round((z - bounds.minZ) / S);
    const open = (x, z) => { let on = false; for (const f of floors) if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) { on = true; break; } if (!on || !pointFree(x, z, 1.8)) return false; for (const r of rooms) if (r.fills && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ && inVoid(r, x, z, 1.8)) return false; return true; };
    const q = [iz(spawn.z) * W + ix(spawn.x)]; seen[q[0]] = 1;
    while (q.length) { const c = q.pop(), x = c % W, z = (c / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0), j = nz * W + nx; if (nx < 0 || nz < 0 || nx >= W || nz >= H || seen[j]) continue; if (open(bounds.minX + nx * S, bounds.minZ + nz * S)) { seen[j] = 1; q.push(j); } else seen[j] = 2; } }
    reachNear = (n, rad) => { const k = Math.ceil(rad / S), cx = ix(n.x), cz = iz(n.z); for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) { const x = cx + i, z = cz + j; if (x < 0 || z < 0 || x >= W || z >= H || seen[z * W + x] !== 1) continue; if (Math.hypot(bounds.minX + x * S - n.x, bounds.minZ + z * S - n.z) <= rad) return true; } return false; };
  }
  function allReachable() {
    if (!reachNear) floodMap(); const near = reachNear;
    return exitPads.every((p) => near(p, 2)) && lootNodes.every((n) => near(n, 3.3)) && fuelNodes.every((n) => near(n, 3.3)) && (!mechPort || near(mechPort, 3)) && repairNodes.every((n) => near(n, 2)) && rooms.every((r) => near({ x: r.cx, z: r.cz }, 11));
  }

  // ----- scene atmosphere -----
  const prevFog = scene.fog, prevBg = scene.background;
  scene.background = new THREE.Color(theme.fog);
  scene.fog = new THREE.Fog(theme.fog, look ? look.fog[0] : 70, look ? look.fog[1] : 210);
  const lights = [];
  const hemi = new THREE.HemisphereLight(new THREE.Color(theme.light).lerp(new THREE.Color(0xffffff), 0.5), new THREE.Color(theme.fog).lerp(new THREE.Color(theme.wall), 0.4), look ? look.hemi : 1.25); scene.add(hemi); lights.push(hemi);
  const sun = new THREE.DirectionalLight(look ? look.sun : 0xffffff, look ? 0.7 : 0.55); sun.position.set(-0.4, 1, 0.6); scene.add(sun); lights.push(sun);
  const pl0 = new THREE.PointLight(theme.light, 1.8, 60, 1.5); pl0.position.set(0, 9, 0); scene.add(pl0); lights.push(pl0);
  const pl1 = new THREE.PointLight(theme.trim, 1.1, 110, 1.2); pl1.position.set(0, 12, 0); scene.add(pl1); lights.push(pl1);

  // station: void star field + floating debris
  let stars = null; const debris = [];
  if (defId === 'station') {
    const N = 900; const pos = new Float32Array(N * 3); const col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = lootRng() * Math.PI * 2, rr = Math.sqrt(lootRng()) * 280;
      pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = -8 - lootRng() * 30; pos[i * 3 + 2] = Math.sin(a) * rr;
      const b = 0.5 + lootRng() * 0.5; col[i * 3] = b; col[i * 3 + 1] = b; col[i * 3 + 2] = Math.min(1, b * 1.2);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sm = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false }); mats.push(sm); geoms.push(sg);
    stars = new THREE.Points(sg, sm); stars.frustumCulled = false; dyn.add(stars);
    const dg = new THREE.IcosahedronGeometry(1, 0); geoms.push(dg);
    const dm = new THREE.MeshLambertMaterial({ color: 0x3a4258 }); mats.push(dm);
    let tries = 0;
    while (debris.length < 30 && tries++ < 600) {
      const x = lootRng.range(bounds.minX - 40, bounds.maxX + 40), z = lootRng.range(bounds.minZ - 40, bounds.maxZ + 40);
      let ok = true; for (const f of floors) if (x > f.minX - 8 && x < f.maxX + 8 && z > f.minZ - 8 && z < f.maxZ + 8) { ok = false; break; }
      if (!ok) continue;
      const m = new THREE.Mesh(dg, dm); const s = lootRng.range(1.5, 6);
      m.scale.set(s, s * lootRng.range(0.4, 1), s * lootRng.range(0.6, 1.2)); m.position.set(x, lootRng.range(-6, 2), z);
      m.userData = { by: m.position.y, ph: lootRng() * 6.28, rs: lootRng.range(-0.6, 0.6) };
      dyn.add(m); debris.push(m);
    }
  }

  let time = 0;
  // campaign skies: a deep star field, tumbling rocks (one instanced mesh) and, over the twin moons, the other moon
  let moon = null, rocks = null; const rockD = [], rockO = new THREE.Object3D();
  if (look && look.sky === 'stars') {
    const N = 1100, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (lootRng() - 0.5) * 520; pos[i * 3 + 1] = -135 - lootRng() * 30; pos[i * 3 + 2] = -85 + (lootRng() - 0.5) * 380;
      const b = 0.25 + lootRng() * lootRng() * 0.9, w = lootRng(); col[i * 3] = b * (w < 0.3 ? 1 : 0.8); col[i * 3 + 1] = b * 0.85; col[i * 3 + 2] = b * (w < 0.3 ? 0.7 : 1.1);
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const sm = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, fog: false }); mats.push(sm); geoms.push(sg);
    stars = new THREE.Points(sg, sm); stars.frustumCulled = false; dyn.add(stars);
    const rg = new THREE.IcosahedronGeometry(1, skin === 'station' ? 0 : 1), a = rg.attributes.position; if (skin !== 'station') for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 0.86 + 0.24 * Math.sin(x * 5.1 + y * 3.7) * Math.cos(z * 4.3 + y * 2.1); a.setXYZ(i, x * k, y * k, z * k); }
    const rm = new THREE.MeshLambertMaterial({ color: look.debris, flatShading: true }); mats.push(rm); geoms.push(rg);
    const want = skin === 'asteroid' ? 90 : 46;
    for (let t = 0; t < 1500 && rockD.length < want; t++) {
      const x = lootRng.range(bounds.minX - 60, bounds.maxX + 60), z = lootRng.range(bounds.minZ - 60, bounds.maxZ + 60), q = lootRng(), sz = 1 + q * q * (skin === 'asteroid' ? 11 : 5); let d = 1e9;
      for (const f of floors) d = Math.min(d, Math.hypot(Math.max(f.minX - x, 0, x - f.maxX), Math.max(f.minZ - z, 0, z - f.maxZ))); if (d < sz * 1.3 + 3) continue;
      rockD.push({ x, z, y: lootRng.range(-16, 0) - sz * 0.6, sx: sz, sy: sz * lootRng.range(0.45, 0.9), sz: sz * lootRng.range(0.6, 1.1), ph: lootRng() * 6.28, rs: lootRng.range(-0.3, 0.3) / Math.sqrt(sz) });
    }
    if (rockD.length) { rocks = new THREE.InstancedMesh(rg, rm, rockD.length); rocks.frustumCulled = false; dyn.add(rocks); rockD.forEach(poseRock); }
    if (look.moon && typeof document !== 'undefined' && document.createElement) {
      const tx = new THREE.CanvasTexture(moonCanvas()); tx.colorSpace = THREE.SRGBColorSpace; const g = new THREE.PlaneGeometry(190, 190), m = new THREE.MeshBasicMaterial({ map: tx, transparent: true, fog: false, depthWrite: false }); geoms.push(g); mats.push(m); mats.push(tx);
      moon = new THREE.Mesh(g, m); moon.rotation.x = -1.0085; moon.renderOrder = -1; moon.frustumCulled = false; dyn.add(moon);
    }
  }
  function poseRock(d, i) { rockO.position.set(d.x, d.y + Math.sin(time * 0.5 + d.ph) * 0.8, d.z); rockO.rotation.set(d.ph + time * d.rs, d.ph * 2 + time * d.rs * 0.7, 0); rockO.scale.set(d.sx, d.sy, d.sz); rockO.updateMatrix(); rocks.setMatrixAt(i, rockO.matrix); }

  // drifting dust: a wind-blown haze that follows the player
  const DN = 170, dustPos = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { dustPos[i * 3] = (lootRng() - 0.5) * 130; dustPos[i * 3 + 1] = 0.5 + lootRng() * 12; dustPos[i * 3 + 2] = (lootRng() - 0.5) * 100; }
  const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(dustPos, 3)); geoms.push(dustG);
  const dustM = new THREE.PointsMaterial({ color: look ? look.dust.color : 0xe0c090, size: look ? look.dust.size : 2.6, sizeAttenuation: false, transparent: true, opacity: look ? look.dust.op : 0.32, depthWrite: false, fog: false }); mats.push(dustM);
  const wind = look ? look.dust.wind : 3.2, sink = skin === 'ice' ? 2.6 : 0;
  const dust = new THREE.Points(dustG, dustM); dust.frustumCulled = false; dyn.add(dust);

  // ----- runtime state -----
  const events = [];
  let curRoom = -1;
  let flickV = 1; const _mood = new THREE.Color();

  // deepest-inside room wins where rooms overlap (so the room under the player changes exactly once when crossing the shared zone)
  function roomAt(x, z) {
    let best = null, bd = -Infinity;
    for (const r of rooms) {
      if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
      const d = Math.min(x - r.minX, r.maxX - x, z - r.minZ, r.maxZ - z);
      if (d > bd) { bd = d; best = r; }
    }
    return best;
  }
  const fightRooms = rooms.filter((r) => r.fight);
  const pending = [], drained = [];
  const cand = [];
  function destroySolid(s) {
    s.dead = true; s.hp = 0;
    bucketOf(s, (b) => { const i = b.indexOf(s); if (i >= 0) b.splice(i, 1); });
    pending.push({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, cls: s.cls, kind: s.kind, size: s.size, y: s.y });
    dirtyRooms.add(s.roomIdx);
  }

  const dungeon = {
    def, rooms, floors, spawn, exitPads, lootNodes, repairNodes, fuelNodes, mechPort, placed, env: mission ? skin : null,
    fightsTotal: def.fights, fightsCleared: 0, bounds, doors, corridors,
    walkable(x, z, m) { // on a floor, not inside curved wall mass, clear of solids by m
      m = m || 0; let on = false;
      for (let i = 0; i < floors.length; i++) { const f = floors[i]; if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) { on = true; break; } }
      if (!on) return false;
      for (const r of rooms) if (r.fills && x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ && inVoid(r, x, z, m)) return false;
      return pointFree(x, z, m);
    },
    getRoomAt: roomAt, solids, CLS: { OPQ, GLS, GRT, LOW },

    update(dt, playerPos) {
      time += dt; events.length = 0;
      const px = playerPos.x, pz = playerPos.z;
      // room tracking
      const r = roomAt(px, pz);
      const rid = r ? r.id : -1;
      if (rid !== curRoom) {
        curRoom = rid;
        if (r) { r.explored = true; floors[r.id].explored = true; events.push({ type: 'enterRoom', room: r }); }
      }
      for (let i = 0; i < fightRooms.length; i++) {
        const fr = fightRooms[i]; // each room triggers off its OWN rect, once
        if (!fr.started && !fr.cleared && inRoomMargin(fr, px, pz, 4)) { fr.started = true; if (!def.mission) fr.fight.wave = 0; events.push({ type: 'fightStart', room: fr }); }
      }
      // exploration
      for (let i = 0; i < floors.length; i++) {
        const f = floors[i]; if (f.explored) { continue; }
        const dx = Math.max(f.minX - px, 0, px - f.maxX), dz = Math.max(f.minZ - pz, 0, pz - f.maxZ);
        if (dx * dx + dz * dz <= 196) { f.explored = true; if (f.roomId >= 0) rooms[f.roomId].explored = true; }
      }
      if (dirtyRooms.size) { for (const rid of dirtyRooms) refreshD(rid); dirtyRooms.clear(); }
      // lights
      pl0.position.set(px, 9, pz);
      { const a = dustG.attributes.position.array; for (let i = 0; i < DN; i++) { const k = i * 3; a[k] += dt * (wind + (i % 5) * 0.5); a[k + 1] += Math.sin(time * 0.8 + i) * dt * 0.4 - sink * dt; if (a[k + 1] < 0.2) a[k + 1] += 12; if (a[k] > px + 65) a[k] -= 130; else if (a[k] < px - 65) a[k] += 130; if (a[k + 2] > pz + 50) a[k + 2] -= 100; else if (a[k + 2] < pz - 50) a[k + 2] += 100; } dustG.attributes.position.needsUpdate = true; }
      if (r) {
        pl1.position.set(r.cx, 12, r.cz); pl1.intensity = (1.1 + 0.15 * Math.sin(time * 1.7)) * (r.type === 'combat' && !r.cleared ? 1.15 + 0.25 * Math.sin(time * 3.1) : 1);
        _mood.setHex(r.type === 'combat' && r.cleared ? 0x40d080 : (MOOD[r.type] || theme.trim));
      } else { pl1.position.set(px, 12, pz); _mood.setHex(theme.trim); }
      pl1.color.lerp(_mood, Math.min(1, dt * 2.2));
      // flicker
      let v = 0.8 + 0.2 * Math.sin(time * 13) * Math.sin(time * 7.3);
      if (Math.sin(time * 3.1) * Math.sin(time * 17.7) > (defId === 'station' ? 0.9 : 0.96)) v = 0.12;
      flickV = v; flickMat.color.setScalar(v);
      // loot & repair anim
      const bp = 0.28 + 0.1 * Math.sin(time * 3);
      for (const k in beaconMats) beaconMats[k].opacity = bp;
      repBeaconMat.opacity = bp * 0.7;
      for (const n of lootNodes) {
        if (n.kind === 'depot') { if (n.taken && n._anim < 1) { n._anim = Math.min(1, n._anim + dt * 1.6); const e = n._anim * n._anim * (3 - 2 * n._anim); n._doors[0].position.x = -1.26 - e * 2.2; n._doors[1].position.x = 1.26 + e * 2.2; n._beacon.scale.y = Math.max(0.001, 1 - e); n._gm.color.setScalar(1 + Math.sin(n._anim * Math.PI) * 1.2 - n._anim * 0.45); if (n._anim >= 1) n._beacon.visible = false; } continue; }
        if (n.taken) {
          if (n._anim < 1) {
            n._anim = Math.min(1, n._anim + dt * 2.5);
            n._pivot.rotation.x = -n._anim * 1.9;
            n._beacon.scale.y = Math.max(0.001, 1 - n._anim);
            if (n._anim >= 1) { n._beacon.visible = false; n._stripe.material = dimMat; }
          }
        } else { n.mesh.rotation.y += dt * 0.0; n._beacon.scale.y = 1; }
      }
      for (const n of repairNodes) { if (!n.used) n.mesh.children[1].rotation.y += dt * 0.0; }
      if (padFlash > 0) { padFlash = Math.max(0, padFlash - dt * 0.7); padBeaconMat.opacity = 0.35 + padFlash * 0.65; }
      padDiscMat.opacity = 0.2 + 0.1 * Math.sin(time * 3) + padFlash * 0.6;
      for (let i = 0; i < fuelNodes.length; i++) {
        const n = fuelNodes[i]; if (n._anim >= 1) continue; n._can.rotation.y += dt * (n.taken ? 9 : 0.9);
        if (!n.taken) { n._can.position.y = 1.05 + Math.sin(time * 2) * 0.16; n._gm.color.setScalar(0.92 + 0.16 * Math.sin(time * 4)); continue; }
        n._anim = Math.min(1, n._anim + dt * 1.5); const e = n._anim; n._can.position.y = 1.05 + e * e * 9; n._can.scale.setScalar(Math.max(0.001, 1.15 * (1 - e * e))); n._beacon.scale.set(1 + e, Math.max(0.001, 1 - e), 1 + e); n._gm.color.setScalar(1 - e * 0.8);
        if (e >= 1) { n._can.visible = false; n._beacon.visible = false; }
      }
      if (mechPort && mechPort._anim < 1) {
        if (!mechPort.taken) mechPort._gm.color.setHex(0x8fe8ff).multiplyScalar(0.8 + 0.2 * Math.sin(time * 2.4));
        else { const e = mechPort._anim = Math.min(1, mechPort._anim + dt * 1.2); mechPort._arms[0].rotation.y = -e * 1.5; mechPort._arms[1].rotation.y = e * 1.5; mechPort._gm.color.setHex(0x8fe8ff).multiplyScalar(1 - e * 0.75); mechPort._beacon.scale.y = Math.max(0.001, 1 - e); if (e >= 1) mechPort._beacon.visible = false; }
      }
      // station extras
      if (stars) stars.position.set(px, 0, pz);
      if (moon) moon.position.set(px * 0.86 + 62, -128, pz * 0.86 - 112);
      if (rocks) { let any = false; for (let i = 0; i < rockD.length; i++) { const d = rockD[i], dx = d.x - px, dz = d.z - pz; if (dx * dx + dz * dz < 16900) { poseRock(d, i); any = true; } } if (any) rocks.instanceMatrix.needsUpdate = true; }
      for (const m of debris) {
        const dx = m.position.x - px, dz = m.position.z - pz;
        if (dx * dx + dz * dz > 19600) continue;
        m.rotation.x += dt * m.userData.rs; m.rotation.y += dt * m.userData.rs * 0.7;
        m.position.y = m.userData.by + Math.sin(time * 0.6 + m.userData.ph) * 0.8;
      }
      return events;
    },

    nextWave(room) {
      if (!room.fight || room.fight.wave >= room.fight.waves.length) return null;
      return room.fight.waves[room.fight.wave++];
    },

    fightCleared(room) {
      if (room.cleared) return;
      room.locked = false; room.cleared = true; dungeon.fightsCleared++;
      if (room.type !== 'boss') return;   // only a fallen boss leaves loot behind
      if (room.bossKind === 'phantom' && room.bossStage < 2) return;   // it fled: the prize waits in the last room
      const home = lootRoomOk(room) ? room : rooms.filter((q) => q.type === 'boss' && lootRoomOk(q)).pop() || room;
      for (let i = mission && mission.actBoss ? 2 : 1; i > 0; i--) {
        let sp = null; for (let t = 0; t < 80 && !(sp && lootOk(home, sp.x, sp.z) && (t > 60 || pointFree(sp.x, sp.z, 2.4)) && canReach(sp.x, sp.z)); t++) sp = findSpot(home, 2.2, 5, placeRng, 1.5, { x: home.cx, z: home.cz }, 5 + t * 0.2);
        addLoot(home, 'vault', sp.x, sp.z, 2);
      }
    },

    // ---- campaign objects
    unlockExits() { let any = false; for (const p of exitPads) if (p.locked) { p.locked = false; any = true; } if (any) { paintPads(false); padFlash = 1; } },
    takeFuel(node) { if (!node || node.taken) return false; node.taken = true; return true; },
    takePort() { if (!mechPort || mechPort.taken) return false; mechPort.taken = true; return true; },

    openLoot(node) {
      if (node.taken) return node.tier;
      node.taken = true; node._anim = 0;
      return node.tier;
    },

    // phase: 0 idle, 1 powering up (prog 0..1), 2 repairing, 3 powering down (prog 1..0)
    setRepairState(node, phase, prog) {
      node.phase = phase; node.prog = prog;
      const f = Math.max(0, Math.min(1, node.pool / node.poolMax));
      const h = Math.max(0.01, 5.8 * f);
      node._gauge.scale.y = h; node._gauge.position.y = 0.3 + h / 2;
      node._gaugeMat.color.setHex(f < 0.25 ? 0xffb040 : 0x40ff90);
      const ring = node._bayRing, m = node._bayRingMat;
      if (phase === 0) { ring.visible = false; return; }
      ring.visible = true;
      const pulse = 0.5 + 0.5 * Math.sin(time * (phase === 2 ? 6 : 14));
      const s2 = phase === 2 ? 1.05 + 0.08 * pulse : 0.4 + 0.65 * prog;
      ring.scale.set(s2, 1, s2); m.opacity = (phase === 2 ? 0.55 : 0.25 + 0.5 * prog) * (0.7 + 0.3 * pulse);
      m.color.setHex(phase === 3 ? 0xffb040 : 0x80ffb0);
    },

    useRepair(node) {
      if (node.used) return;
      node.used = true; node._bayRing.visible = false; node.pool = 0; node._gauge.scale.y = 0.01;
      for (const p of node._parts) p.material = repOff;
      node._beacon.visible = false;
    },

    collide(pos, radius) {
      for (let pass = 0; pass < 2; pass++) {
        const x = pos.x, z = pos.z;
        const ix0 = bx(x - radius), ix1 = bx(x + radius), iz0 = bz(z - radius), iz1 = bz(z + radius);
        let moved = false;
        for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
          const b = buckets[iz * nbx + ix];
          for (let k = 0; k < b.length; k++) { if (push(pos, radius, b[k])) moved = true; }
        }
        if (!moved) break;
      }
    },

    los(x1, z1, x2, z2) { // enemy sight test: only OPAQUE obstructions block
      const stamp = ++stampCounter;
      const ix0 = bx(Math.min(x1, x2)), ix1 = bx(Math.max(x1, x2)), iz0 = bz(Math.min(z1, z2)), iz1 = bz(Math.max(z1, z2));
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const b = buckets[iz * nbx + ix];
        for (let k = 0; k < b.length; k++) {
          const s = b[k]; if (s.cls !== OPQ || s.stamp === stamp) continue; s.stamp = stamp;
          if (segS(s, x1, z1, x2, z2, 0) >= 0) return false;
        }
      }
      return true;
    },

    // Projectile / hitscan test. out = {mult, x, z, partialId, propId, propDestructible}; mult 0 => stopped at (x,z). Glass and opaque stop shots;
    // grates (x0.65) and low cover (x0.4) attenuate once each. propId = first obstruction crossed (wall or prop), -1 none. No allocation.
    shotBlock(x1, z1, x2, z2, out) {
      const stamp = ++stampCounter;
      let tStop = 2, np = 0, stopS = null;
      const ix0 = bx(Math.min(x1, x2)), ix1 = bx(Math.max(x1, x2)), iz0 = bz(Math.min(z1, z2)), iz1 = bz(Math.max(z1, z2));
      for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
        const b = buckets[iz * nbx + ix];
        for (let k = 0; k < b.length; k++) {
          const s = b[k]; if (s.stamp === stamp) continue; s.stamp = stamp;
          const t = segS(s, x1, z1, x2, z2, 0); if (t < 0) continue;
          if (s.cls === OPQ || s.cls === GLS) { if (t < tStop) { tStop = t; stopS = s; } }
          else if (np < PARTIAL_MAX) { partT[np] = t; partS[np] = s; np++; }
        }
      }
      let mult = 1, pid = -1, pt = 2, fs = stopS, ft = stopS ? tStop : 2;
      if (stopS) { out.mult = 0; out.x = x1 + (x2 - x1) * tStop; out.z = z1 + (z2 - z1) * tStop; } else { out.x = x2; out.z = z2; }
      for (let k = 0; k < np; k++) {
        if (partT[k] >= tStop) continue;
        mult *= ATTEN[partS[k].cls];
        if (partT[k] < pt) { pt = partT[k]; pid = partS[k].id; }
        if (partT[k] < ft) { ft = partT[k]; fs = partS[k]; }
      }
      out.mult = stopS ? 0 : mult; out.partialId = pid;
      out.propId = fs ? fs.id : -1; out.propDestructible = fs ? fs.destructible : false;
      return out;
    },

    // ---- destructible terrain ----
    damageProp(id, dmg) {
      const s = solids[id];
      if (!s || !s.destructible || s.dead || !(dmg > 0)) return false;
      s.hp -= dmg;
      if (s.hp > 0) return false;
      destroySolid(s); return true;
    },
    // explosion damage with linear falloff (100% at the edge of the prop's box, ~40% at radius r). Returns number destroyed.
    damageArea(x, z, r, dmg) {
      const stamp = ++stampCounter; cand.length = 0;
      for (let ix = bx(x - r); ix <= bx(x + r); ix++) for (let iz = bz(z - r); iz <= bz(z + r); iz++) {
        const b = buckets[iz * nbx + ix];
        for (let k = 0; k < b.length; k++) { const s = b[k]; if (s.destructible && s.stamp !== stamp) { s.stamp = stamp; cand.push(s); } }
      }
      let n = 0;
      for (let i = 0; i < cand.length; i++) {
        const s = cand[i];
        const dx = Math.max(s.x0 - x, 0, x - s.x1), dz = Math.max(s.z0 - z, 0, z - s.z1), d = Math.hypot(dx, dz);
        if (d >= r) continue;
        if (dungeon.damageProp(s.id, dmg * (1 - 0.6 * d / r))) n++;
      }
      return n;
    },
    // destroyed-prop events since the last call: {x,z,cls,kind,size,y}. The returned array is reused.
    drainDestroyed() {
      drained.length = 0;
      for (let i = 0; i < pending.length; i++) drained.push(pending[i]);
      pending.length = 0;
      return drained;
    },

    // Next point to steer toward when travelling (x,z) -> (tx,tz): through doorway centres, around props. Writes/returns out {x,z}.
    nextWaypoint(x, z, tx, tz, out) {
      const rs = regionOf(x, z), rt = regionOf(tx, tz);
      if (rs === rt || rs < 0 || rt < 0 || ND === 0) return steer(x, z, tx, tz, out);
      const sN = regNodes[rs], tN = regNodes[rt];
      let best = Infinity, bs = -1, bt = -1;
      for (let i = 0; i < sN.length; i++) {
        const sd = doors[sN[i]]; const d1 = Math.hypot(x - sd.x, z - sd.z);
        for (let j = 0; j < tN.length; j++) {
          const td = doors[tN[j]];
          const tot = d1 + rdist[sN[i] * ND + tN[j]] + Math.hypot(td.x - tx, td.z - tz);
          if (tot < best) { best = tot; bs = sN[i]; bt = tN[j]; }
        }
      }
      if (bs < 0 || best >= INF) return steer(x, z, tx, tz, out);
      const sd = doors[bs]; let wx, wz;
      const nbR = sd.side === 'O' ? rooms[sd.nb] : null; // overlap portal: being inside the neighbour room counts as having arrived
      if (Math.hypot(x - sd.x, z - sd.z) > 3 && !(nbR && x >= nbR.minX && x <= nbR.maxX && z >= nbR.minZ && z <= nbR.maxZ)) { wx = sd.x; wz = sd.z; }
      else {
        // at the entry portal: hop along the door graph; coincident portal pairs (overlapping rooms) are skipped
        let cur = bs; wx = tx; wz = tz;
        for (let hop = 0; hop < 4 && cur !== bt; hop++) {
          const nd = doors[rnext[cur * ND + bt]];
          if (Math.hypot(nd.x - doors[cur].x, nd.z - doors[cur].z) < 0.5) { cur = nd.idx; continue; }
          wx = nd.x; wz = nd.z; break;
        }
      }
      return steer(x, z, wx, wz, out);
    },

    // Candidate ambush spawn points around the player: free floor, not in a locked room, preferring out of sight.
    ambushPoints(px, pz, minD, maxD, count, rng) {
      const rnd = rng || Math.random;
      const res = [];
      const rs = rooms.filter((r) => !r.locked);
      if (!rs.length) return res;
      let tw = 0; const ws = rs.map((r) => { const w = r.w * r.d; tw += w; return w; });
      const tries = Math.max(60, count * 70);
      for (let i = 0; i < tries && res.length < count; i++) {
        let pick = rnd() * tw, r = rs[0];
        for (let k = 0; k < rs.length; k++) { if ((pick -= ws[k]) <= 0) { r = rs[k]; break; } }
        const m = 4;
        const x = r.minX + m + rnd() * (r.w - 2 * m), z = r.minZ + m + rnd() * (r.d - 2 * m);
        if (r.fills && inVoid(r, x, z, 3)) continue;
        const d = Math.hypot(x - px, z - pz);
        const lo = i < tries * 0.6 ? minD : minD * 0.75, hi = i < tries * 0.8 ? maxD : maxD * 1.4;
        if (d < lo || d > hi) continue;
        if (!pointFree(x, z, 3)) continue;
        if (i < tries * 0.5 && dungeon.los(px, pz, x, z) && rnd() < 0.7) continue; // prefer out of sight
        let dup = false; for (let k = 0; k < res.length; k++) if ((res[k].x - x) ** 2 + (res[k].z - z) ** 2 < 36) { dup = true; break; }
        if (!dup) res.push({ x, z });
      }
      return res;
    },

    dispose() {
      scene.remove(root); scene.remove(dyn);
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose();
      for (const l of lights) scene.remove(l);
      scene.fog = prevFog; scene.background = prevBg;
    },
  };

  function pushOb(pos, rad, s) {
    const o = s.ob, dx0 = pos.x - o.cx, dz0 = pos.z - o.cz;
    const lu = dx0 * o.ax + dz0 * o.az, lv = -dx0 * o.az + dz0 * o.ax;
    const cu = lu < -o.hl ? -o.hl : lu > o.hl ? o.hl : lu, cv = lv < -o.hw ? -o.hw : lv > o.hw ? o.hw : lv;
    const du = lu - cu, dv = lv - cv, d2 = du * du + dv * dv;
    if (d2 >= rad * rad) return false;
    let nu, nv;
    if (d2 > 1e-8) { const k = (rad - Math.sqrt(d2)) / Math.sqrt(d2); nu = lu + du * k; nv = lv + dv * k; }
    else {
      const a = lu + o.hl, b = o.hl - lu, c = lv + o.hw, d = o.hw - lv, m = Math.min(a, b, c, d);
      nu = lu; nv = lv;
      if (m === a) nu = -o.hl - rad; else if (m === b) nu = o.hl + rad; else if (m === c) nv = -o.hw - rad; else nv = o.hw + rad;
    }
    pos.x = o.cx + nu * o.ax - nv * o.az; pos.z = o.cz + nu * o.az + nv * o.ax;
    return true;
  }
  function push(pos, rad, s) {
    if (s.ob) return pushOb(pos, rad, s);
    const x = pos.x, z = pos.z;
    const cx = x < s.x0 ? s.x0 : x > s.x1 ? s.x1 : x;
    const cz = z < s.z0 ? s.z0 : z > s.z1 ? s.z1 : z;
    const dx = x - cx, dz = z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= rad * rad) return false;
    if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (rad - d) / d; pos.x += dx * k; pos.z += dz * k; return true; }
    // centre inside box: push out along smallest penetration
    const l = x - s.x0, rr = s.x1 - x, t = z - s.z0, b = s.z1 - z;
    const m = Math.min(l, rr, t, b);
    if (m === l) pos.x = s.x0 - rad; else if (m === rr) pos.x = s.x1 + rad; else if (m === t) pos.z = s.z0 - rad; else pos.z = s.z1 + rad;
    return true;
  }
  // segment vs AABB: returns entry parameter t in [0,1] (0 if the segment starts inside), or -1 when no hit
  function segT(x1, z1, x2, z2, ax0, ax1, az0, az1) {
    let t0 = 0, t1 = 1;
    const dx = x2 - x1, dz = z2 - z1;
    if (Math.abs(dx) < 1e-9) { if (x1 < ax0 || x1 > ax1) return -1; }
    else { let a = (ax0 - x1) / dx, b = (ax1 - x1) / dx; if (a > b) { const tmp = a; a = b; b = tmp; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
    if (Math.abs(dz) < 1e-9) { if (z1 < az0 || z1 > az1) return -1; }
    else { let a = (az0 - z1) / dz, b = (az1 - z1) / dz; if (a > b) { const tmp = a; a = b; b = tmp; } if (a > t0) t0 = a; if (b < t1) t1 = b; if (t0 > t1) return -1; }
    return t0;
  }
  // segment vs solid (AABB or oriented segment slab) inflated by m
  function segS(s, x1, z1, x2, z2, m) {
    const o = s.ob;
    if (!o) return segT(x1, z1, x2, z2, s.x0 - m, s.x1 + m, s.z0 - m, s.z1 + m);
    const ax = x1 - o.cx, az = z1 - o.cz, bx = x2 - o.cx, bz = z2 - o.cz;
    return segT(ax * o.ax + az * o.az, -ax * o.az + az * o.ax, bx * o.ax + bz * o.az, -bx * o.az + bz * o.ax, -o.hl - m, o.hl + m, -o.hw - m, o.hw + m);
  }
  function nearS(s, x, z, m) {
    const o = s.ob;
    if (!o) return x > s.x0 - m && x < s.x1 + m && z > s.z0 - m && z < s.z1 + m;
    const dx = x - o.cx, dz = z - o.cz, u = dx * o.ax + dz * o.az, v = -dx * o.az + dz * o.ax;
    return u > -o.hl - m && u < o.hl + m && v > -o.hw - m && v < o.hw + m;
  }
  const partT = new Float64Array(PARTIAL_MAX), partS = new Array(PARTIAL_MAX).fill(null);

  // ---- routing: all-pairs shortest paths over doorway nodes (doors[2k], doors[2k+1] are the two ends of corridors[k])
  const ND = doors.length, INF = 1e9;
  const rdist = new Float64Array(ND * ND).fill(INF), rnext = new Int16Array(ND * ND).fill(-1);
  doors.forEach((d, i) => { d.idx = i; rdist[i * ND + i] = 0; rnext[i * ND + i] = i; });
  const rlink = (i, j, f) => {
    const d = Math.hypot(doors[i].x - doors[j].x, doors[i].z - doors[j].z) * f;
    if (d < rdist[i * ND + j]) { rdist[i * ND + j] = d; rdist[j * ND + i] = d; rnext[i * ND + j] = j; rnext[j * ND + i] = i; }
  };
  for (let k = 0; k < corridors.length; k++) rlink(2 * k, 2 * k + 1, 1);
  for (const r of rooms) for (let a = 0; a < r.doors.length; a++) for (let b = a + 1; b < r.doors.length; b++) rlink(r.doors[a].idx, r.doors[b].idx, 1.1);
  for (let k = 0; k < ND; k++) for (let i = 0; i < ND; i++) {
    const dik = rdist[i * ND + k]; if (dik >= INF) continue;
    for (let j = 0; j < ND; j++) { const v = dik + rdist[k * ND + j]; if (v < rdist[i * ND + j]) { rdist[i * ND + j] = v; rnext[i * ND + j] = rnext[i * ND + k]; } }
  }
  const regNodes = floors.map((f, i) => (i < rooms.length ? rooms[i].doors.map((d) => d.idx) : [2 * (i - rooms.length), 2 * (i - rooms.length) + 1]));
  function regionOf(x, z) {
    for (let i = 0; i < floors.length; i++) { const f = floors[i]; if (x >= f.minX && x <= f.maxX && z >= f.minZ && z <= f.maxZ) return i; }
    let bi = -1, bd = Infinity;
    for (let i = 0; i < floors.length; i++) { const f = floors[i]; const dx = Math.max(f.minX - x, 0, x - f.maxX), dz = Math.max(f.minZ - z, 0, z - f.maxZ); const d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  // first PROP solid (smallest t) the segment hits when each prop is inflated by m (a prop whose margin already contains the start or end point uses a slim margin)
  function firstProp(x1, z1, x2, z2, m) {
    const stamp = ++stampCounter;
    let best = null, bt = 2;
    const ix0 = bx(Math.min(x1, x2) - m), ix1 = bx(Math.max(x1, x2) + m), iz0 = bz(Math.min(z1, z2) - m), iz1 = bz(Math.max(z1, z2) + m);
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      const b = buckets[iz * nbx + ix];
      for (let k = 0; k < b.length; k++) {
        const s = b[k]; if (!s.prop || s.stamp === stamp) continue; s.stamp = stamp;
        let mm = m;
        if (nearS(s, x1, z1, m) || nearS(s, x2, z2, m)) mm = 0.3;
        const t = segS(s, x1, z1, x2, z2, mm);
        if (t >= 0 && t < bt) { bt = t; best = s; }
      }
    }
    return best;
  }
  // is the point at least m clear of every solid?
  function pointFree(x, z, m) {
    for (let ix = bx(x - m); ix <= bx(x + m); ix++) for (let iz = bz(z - m); iz <= bz(z + m); iz++) {
      const b = buckets[iz * nbx + ix];
      for (let k = 0; k < b.length; k++) { const s = b[k]; if (nearS(s, x, z, m)) return false; }
    }
    return true;
  }

  // per-room visibility graph (prop corners + doorways) so enemies route around cover without ping-ponging
  const MAXN = 200;
  const visA = new Int16Array(MAXN), visB = new Int16Array(MAXN);
  const roomGraphs = rooms.map((r) => {
    const nx = [], nz = [];
    for (const d of r.doors) { nx.push(d.x); nz.push(d.z); }
    for (const q of r.curveNodes || []) if (nx.length < MAXN && pointFree(q.x, q.z, 2.2)) { nx.push(q.x); nz.push(q.z); }
    for (const s of solids) {
      if (!s.prop || s.ob) continue;
      const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2;
      if (mx < r.minX || mx > r.maxX || mz < r.minZ || mz > r.maxZ) continue;
      for (let c = 0; c < 4 && nx.length < MAXN; c++) {
        const cx = c & 1 ? s.x1 + 3 : s.x0 - 3, cz = c & 2 ? s.z1 + 3 : s.z0 - 3;
        if (cx < r.minX + 2.5 || cx > r.maxX - 2.5 || cz < r.minZ + 2.5 || cz > r.maxZ - 2.5 || !pointFree(cx, cz, 2.2)) continue;
        nx.push(cx); nz.push(cz);
      }
    }
    const n = nx.length, D = new Float32Array(n * n).fill(INF), N = new Int16Array(n * n).fill(-1);
    for (let i = 0; i < n; i++) {
      D[i * n + i] = 0; N[i * n + i] = i;
      for (let j = i + 1; j < n; j++) {
        if (firstProp(nx[i], nz[i], nx[j], nz[j], 2.2)) continue;
        const d = Math.hypot(nx[i] - nx[j], nz[i] - nz[j]); D[i * n + j] = D[j * n + i] = d; N[i * n + j] = j; N[j * n + i] = i;
      }
    }
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
      const dik = D[i * n + k]; if (dik >= INF) continue;
      for (let j = 0; j < n; j++) { const v = dik + D[k * n + j]; if (v < D[i * n + j]) { D[i * n + j] = v; N[i * n + j] = N[i * n + k]; } }
    }
    return { n, nx, nz, D, N };
  });
  function steer(x, z, wx, wz, out) {
    out.x = wx; out.z = wz;
    if (!firstProp(x, z, wx, wz, 2.2)) return out;
    let rs = -1; // a room containing both ends (overlapping rooms: either may be the one that holds the whole leg)
    for (let i = 0; i < rooms.length; i++) { const rr = rooms[i]; if (x >= rr.minX && x <= rr.maxX && z >= rr.minZ && z <= rr.maxZ && wx >= rr.minX && wx <= rr.maxX && wz >= rr.minZ && wz <= rr.maxZ) { rs = i; break; } }
    if (rs < 0) return out;
    const g = roomGraphs[rs], n = g.n;
    let na = 0, nb = 0;
    for (let i = 0; i < n; i++) {
      if (!firstProp(x, z, g.nx[i], g.nz[i], 2.2)) visA[na++] = i;
      if (!firstProp(wx, wz, g.nx[i], g.nz[i], 2.2)) visB[nb++] = i;
    }
    let best = Infinity, bi = -1, bj = -1;
    for (let a = 0; a < na; a++) {
      const i = visA[a], d1 = Math.hypot(g.nx[i] - x, g.nz[i] - z);
      for (let b = 0; b < nb; b++) {
        const j = visB[b], dd = g.D[i * n + j]; if (dd >= INF) continue;
        const tot = d1 + dd + Math.hypot(g.nx[j] - wx, g.nz[j] - wz);
        if (tot < best) { best = tot; bi = i; bj = j; }
      }
    }
    if (bi < 0) return out;
    if (Math.hypot(g.nx[bi] - x, g.nz[bi] - z) < 2) { // already at the node: take the next hop
      if (bi === bj) return out;
      const k = g.N[bi * n + bj]; out.x = g.nx[k]; out.z = g.nz[k]; return out;
    }
    out.x = g.nx[bi]; out.z = g.nz[bi];
    return out;
  }

  if (rocks) { const od = dungeon.dispose; dungeon.dispose = () => { rocks.dispose(); od(); }; }
  // spawn: ensure it is free of props (reserved zone guarantees this)
  dungeon.seed = baseSeed;
  return dungeon;
}
