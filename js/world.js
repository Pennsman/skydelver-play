// Skydelver world: procedural dungeon generation, merged-geometry meshes, collision, fights, loot, exploration.
// Coordinates: ground plane XZ, Y up. See SPEC.md (world.js contract).
import { patchLevelMat } from './levelfx.js';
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
  let boss = null, exit = null, vault = null;
  const forced = new Set();
  if (defId === 'station') {
    const maxD = Math.max(...rooms.map((r) => r.depth));
    boss = rng.pick(rooms.filter((r) => r.depth === maxD)); boss.type = 'boss';
    const mid = Math.round(maxD * 0.5);
    const ex = rooms.filter((r) => r.type === null && r.depth >= 2 && deg(r) >= 2).sort((a, b) => Math.abs(a.depth - mid) - Math.abs(b.depth - mid) + (rng() - 0.5));
    exit = ex[0]; if (!exit) return false; exit.type = 'exit';
  }
  if (defId === 'bunker') {
    const leaves = rooms.filter((r) => r.type === null && deg(r) === 1 && r.depth >= 2 && rooms[r.nbrs[0]].type !== 'start').sort((a, b) => b.depth - a.depth);
    if (!leaves.length) return false;
    vault = leaves[0]; vault.type = 'loot'; vault.vault = true;
    forced.add(vault.nbrs[0]);
  }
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
  const lootN = shuf.length - emptyN;
  for (let i = 0; i < lootN && shuf.length; i++) takeFrom((r) => deg(r) === 1).type = 'loot';
  for (const r of shuf) r.type = 'empty';
  // exactly def.fights combat-ish rooms?
  const cnt = rooms.filter((r) => r.type === 'combat' || r.type === 'boss').length;
  return cnt === def.fights;
}

// ---------------------------------------------------------------------------------------------
export function createDungeon(scene, defId, seed) {
  const def0 = DUNGEONS[defId] || DUNGEONS.outpost;
  defId = def0.id;
  const spec = SPECS[defId];
  const baseSeed = (seed === undefined || seed === null ? def0.seed : seed) | 0;
  // size per run: small 8 +/-1 rooms, medium 15 +/-2, large 27 +/-3 (fights scale with the room count)
  const SIZE = def0.size || [def0.rooms, 0];
  const szRng = makeRng((baseSeed ^ 0x5bd1e995) >>> 0);
  const nRooms = SIZE[0] - SIZE[1] + Math.floor(szRng() * (SIZE[1] * 2 + 1));
  const def = Object.assign({}, def0, { rooms: nRooms, fights: Math.max(2, Math.round(def0.fights / def0.rooms * nRooms)) });
  const theme = def.theme;
  const pal = PAL[defId];

  // ----- generate graph with retry -----
  let g = null, rng = null;
  for (let attempt = 0; attempt < 200 && !g; attempt++) {
    rng = makeRng(baseSeed * 1000003 + attempt * 7919 + 13);
    const cand = genGraph(spec, def.rooms, rng);
    if (!cand) continue;
    if (defId === 'station' && cand.loops < 2) continue;
    if (!assignTypes(defId, def, cand, rng)) continue;
    g = cand;
  }
  if (!g) throw new Error('Skydelver: dungeon generation failed');
  const rooms = g.rooms;

  // ----- sizes & centers (rooms packed into variable-width grid columns / rows; connected rooms are stretched to abut or overlap) -----
  const sizeFor = (t) => {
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
    const [w, d] = sizeFor(r.type);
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
  const narrowCs = (a, b, vertical) => {
    const [ovLo, ovHi] = perpOv(a, b, vertical);
    const w = CORR_W, lo = ovLo + w / 2 + 4, hi = ovHi - w / 2 - 4;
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
      const need = e.kind === 'narrow' ? 18 : e.kind === 'ov' ? 27 : 30;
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
      if (narrowCs(a, b, vertical).length) continue;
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
      w = CORR_W;
      const cs = narrowCs(a, b, vertical);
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
  const litMat = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(litMat);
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
    // base glow trim on inner face
    if (len > 3) put(B.glow, a0 + 0.6, a1 - 0.6, faceP0, faceP0 + faceSign * 0.18, 0.25, 0.45, cTrimDim);
    if (h < 3) { if (len > 3) put(B.glow, a0 + 0.6, a1 - 0.6, faceP0, faceP0 + faceSign * 0.14, h - 0.35, h - 0.15, cTrimDim); return; }
    // theme details
    if (defId === 'bunker') {
      const rc = [wc[0] * 0.7, wc[1] * 0.62, wc[2] * 0.55];
      for (let u = a0 + 3; u < a1 - 2; u += 6.5) put(B.lit, u - 0.3, u + 0.3, faceP0, faceP0 + faceSign * 0.45, 0.3, h - 0.2, rc);
      put(B.glow, a0 + 1, a1 - 1, faceP0, faceP0 + faceSign * 0.12, h - 1.0, h - 0.85, cTrimDim);
    } else if (defId === 'outpost') {
      put(B.lit, a0 + 0.5, a1 - 0.5, faceP0, faceP0 + faceSign * 0.12, 1.2, 2.6, [wc[0] * 0.7, wc[1] * 0.7, wc[2] * 0.7]);
      put(B.glow, a0 + 0.5, a1 - 0.5, faceP0, faceP0 + faceSign * 0.16, 2.6, 2.75, cTrim);
    } else {
      for (let u = a0 + 2; u < a1 - 1; u += 4) put(B.lit, u - 0.08, u + 0.08, faceP0, faceP0 + faceSign * 0.07, 0.4, h - 0.3, [wc[0] * 0.55, wc[1] * 0.55, wc[2] * 0.6]);
    }
    // wall pipe / flickering light panel
    if (defId !== 'outpost' && wallRng() < 0.4 && len > 8) put(B.lit, a0 + 1, a1 - 1, faceP0, faceP0 + faceSign * 0.5, 4.3, 4.8, [wc[0] * 0.8, wc[1] * 0.75, wc[2] * 0.7]);
    if (wallRng() < 0.5 && len > 10) { const u = a0 + 3 + wallRng() * (len - 9); put(flick, u, u + 3, faceP0, faceP0 + faceSign * 0.2, 3.2, 3.5, cTrim); }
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
    for (let x = r.minX + 6; x < r.maxX - 2; x += 6) B.lit.box(x, 0.015, r.cz, 0.18, 0.03, r.d - 0.4, lc);
    for (let z = r.minZ + 6; z < r.maxZ - 2; z += 6) B.lit.box(r.cx, 0.015, z, r.w - 0.4, 0.03, 0.18, lc);
    // accent plates
    const pc = [fc[0] * 1.35, fc[1] * 1.35, fc[2] * 1.35];
    const np = 2 + Math.floor(rng() * 3);
    for (let i = 0; i < np; i++) B.lit.box(r.cx + rng.range(-r.w / 3, r.w / 3), 0.02, r.cz + rng.range(-r.d / 3, r.d / 3), rng.range(3, 6), 0.04, rng.range(3, 6), pc);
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
        wallVis(B, x0, x1, z0, z1, sd.h, sd.ax, sd.sg, defId === 'station' && whole);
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
      // base glow trim, slightly proud of the wall face
      const o = 0.1, y0 = 0.25, y1 = 0.45;
      B.glow.tri([p[0] + nx * o, y0, p[1] + nz * o], [q[0] + nx * o, y0, q[1] + nz * o], [q[0] + nx * o, y1, q[1] + nz * o], nn, cTrimDim);
      B.glow.tri([p[0] + nx * o, y0, p[1] + nz * o], [q[0] + nx * o, y1, q[1] + nz * o], [p[0] + nx * o, y1, p[1] + nz * o], nn, cTrimDim);
      if (h > 4) {
        const y2 = h - 1.0, y3 = h - 0.85;
        B.glow.tri([p[0] + nx * o, y2, p[1] + nz * o], [q[0] + nx * o, y2, q[1] + nz * o], [q[0] + nx * o, y3, q[1] + nz * o], nn, cTrimDim);
        B.glow.tri([p[0] + nx * o, y2, p[1] + nz * o], [q[0] + nx * o, y3, q[1] + nz * o], [p[0] + nx * o, y3, p[1] + nz * o], nn, cTrimDim);
      }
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
    if (r.setpiece || r.w < 30 || r.d < 30) return;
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
  const propRng = makeRng(baseSeed + 4242);
  function addDestr(r, kind, x0, x1, z0, z1, cls, size, y, emit) {
    const s = addSolid(x0, x1, z0, z1, cls, true);
    s.destructible = true; s.hp = s.maxHp = HP[kind]; s.kind = kind; s.roomIdx = r.id; s.size = size; s.y = y; s.emit = emit;
    dB[r.id].list.push(s);
    return s;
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
      L.box(x, 3.5, z, 2.2, 7, 2.2, C(pal.prop, 1));
      L.box(x, 0.4, z, 3, 0.8, 3, C(pal.prop, 1.3));
      G.box(x, 1.6, z, 2.3, 0.2, 2.3, cTrim); G.box(x, 5.8, z, 2.3, 0.2, 2.3, cTrim);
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
      L.box(x, 2.6, z, 2.8, 5.2, 2.8, C(pal.prop, 0.85 + propRng() * 0.2));
      G.box(x, 3.4, z, 2.9, 0.22, 2.9, cTrim); G.box(x, 1.2, z, 2.9, 0.22, 2.9, cTrimDim);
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
  function setPiece(r) {
    if (r.type !== 'combat' && r.type !== 'empty' && r.type !== 'loot') return;
    if (r.w < 32 || r.d < 26) return;
    const B = rb[r.id], L = B.lit, G = B.glow;
    const pool = defId === 'outpost' ? ['hangar', 'colonnade', 'barracks', 'trench'] : defId === 'bunker' ? ['colonnade', 'cavein', 'barracks', 'trench', 'hangar'] : ['reactor', 'breach', 'hangar', 'trench', 'colonnade'];
    const kind = pool[Math.floor(decRng() * pool.length)];
    r.setpiece = kind;
    const R2 = decRng, cx = r.cx, cz = r.cz;
    if (kind === 'reactor') {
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
        L.box(x + Math.cos(a) * rr, h / 2, z + Math.sin(a) * rr, w, h, w * (0.8 + R2() * 0.5), C(0x6a5a48, v), R2() * 3);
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
      if (!tall) { if (k < 0.5) { bx(0.3, 1.3, 0, 0.5, 0.7, 0.4, cMetalHi); flick.box(px + inX * 0.5, 1.3, pz + inZ * 0.5, 0.3, 0.3, 0.3, C(0xffb050)); } return; }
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
  for (const r of rooms) {
    setPiece(r);
    buildFeatures(r);
    let kinds = [['crate', 3], ['console', 1.4], ['husk', 1]];
    if (defId !== 'outpost') kinds.push(['tank', 1]);
    if (r.type === 'combat') { kinds.push(['pillar', 1.8], ['barrier', 2.0], ['bulkhead', 1.7], ['glass', 1.1], ['grate', 1.3]); scatterProps(r, 5 + Math.floor(r.w * r.d / 260), kinds); }
    else if (r.type === 'boss') {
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
  const cSand = C(defId === 'outpost' ? 0xb89a68 : defId === 'bunker' ? 0x8a6a46 : 0x7a6a52), cScorch = [0.03, 0.025, 0.02], cCrack = [0.04, 0.03, 0.025];
  const BANNER = defId === 'outpost' ? [0x9a3a1c, 0xc89a40] : defId === 'bunker' ? [0x7a2a14, 0x3a2a1c] : [0x8a6a2a, 0x5a2a1a];
  function dressGrit(r) {
    const B = rb[r.id], L = B.lit, R2 = gritRng, big = r.w >= 28;
    const clear = (x, z, m) => !inOther(r, x, z, m);
    // sand drifts piled against walls, thicker toward corners and wind-side (west/north)
    for (const side of ['N', 'W', 'E', 'S']) {
      const ax = side === 'N' || side === 'S', len = ax ? r.w : r.d, fixed = side === 'N' ? r.minZ : side === 'S' ? r.maxZ : side === 'W' ? r.minX : r.maxX;
      const inX = side === 'W' ? 1 : side === 'E' ? -1 : 0, inZ = side === 'N' ? 1 : side === 'S' ? -1 : 0, n = Math.floor(len / 9);
      for (let i = 0; i < n; i++) {
        const u = (ax ? r.minX : r.minZ) + 4 + R2() * (len - 8), px = ax ? u : fixed + inX * 1.2, pz = ax ? fixed + inZ * 1.2 : u;
        if (!clear(px, pz, 3) || nearDoor(r, side, u, 4)) continue;
        const w = 3 + R2() * 6, h = 0.25 + R2() * 0.55, v = 0.85 + R2() * 0.3, d = 1.4 + R2() * 1.6;
        L.box(px + inX * d * 0.2, h / 2, pz + inZ * d * 0.2, ax ? w : d, h, ax ? d : w, C(0xffffff, 1).map((c, k) => cSand[k] * v), 0);
        L.box(px + inX * (d * 0.5 + 0.6), h * 0.3, pz + inZ * (d * 0.5 + 0.6), ax ? w * 0.6 : d * 0.7, h * 0.6, ax ? d * 0.7 : w * 0.6, cSand.map((c) => c * v * 1.08), 0);
      }
    }
    // sand ripples across the open floor (wind lines) and loose rubble
    const nR = Math.floor(r.w * r.d / 190);
    for (let i = 0; i < nR; i++) {
      const x = r.minX + 5 + R2() * (r.w - 10), z = r.minZ + 5 + R2() * (r.d - 10); if (!clear(x, z, 3)) continue;
      const a = -0.35 + R2() * 0.2, v = 0.9 + R2() * 0.25;
      L.box(x, 0.026, z, 4 + R2() * 7, 0.03, 0.9 + R2() * 1.2, C(theme.floor, 0.82 + R2() * 0.3), a);
      if (R2() < 0.4) for (let k = 0; k < 3; k++) L.box(x + (R2() - 0.5) * 2.6, 0.2 + R2() * 0.2, z + (R2() - 0.5) * 2.6, 0.4 + R2() * 0.7, 0.35 + R2() * 0.5, 0.4 + R2() * 0.7, C(theme.wall, 0.55 + R2() * 0.3), R2() * 3);
    }
    // blast scorch + cracks on the floor
    const nS = big ? 3 : 1;
    for (let i = 0; i < nS; i++) {
      const x = r.minX + 6 + R2() * (r.w - 12), z = r.minZ + 6 + R2() * (r.d - 12); if (!clear(x, z, 4)) continue;
      const s = 2.5 + R2() * 3.5; L.box(x, 0.028, z, s, 0.04, s * (0.7 + R2() * 0.5), cScorch, R2() * 3);
      L.box(x, 0.032, z, s * 0.5, 0.04, s * 0.4, [0.015, 0.012, 0.01], R2() * 3);
      for (let k = 0; k < 4; k++) { const a = R2() * 6.28; L.box(x + Math.cos(a) * s * 0.9, 0.034, z + Math.sin(a) * s * 0.9, 1.2 + R2() * 2.2, 0.03, 0.1, cCrack, a + 1.57); }
    }
    // tattered banners on the north wall, scorch streaks above them, and broken parapet chunks along the wall tops
    for (let u = r.minX + 8 + R2() * 6; u < r.maxX - 8; u += 14 + R2() * 12) {
      if (!clear(u, r.minZ, 2.5) || nearDoor(r, 'N', u, 4) || R2() < 0.4) continue;
      const bc = C(BANNER[R2() < 0.6 ? 0 : 1], 0.85), h = 3 + R2() * 2.2;
      L.box(u, 5.9, r.minZ + 0.45, 2.2, 0.2, 0.3, cMetal); L.box(u, 5.9 - h / 2, r.minZ + 0.42, 1.7, h, 0.08, bc, 0);
      L.box(u + (R2() - 0.5) * 0.8, 5.9 - h, r.minZ + 0.42, 0.7, 0.9 + R2(), 0.08, bc.map((c) => c * 0.8), 0);
      L.box(u, 3.4, r.minZ + 0.2, 3.2 + R2() * 2, 4.5, 0.05, [0.05, 0.04, 0.03], 0);
    }
    for (const side of ['N', 'W', 'E']) {
      const ax = side === 'N', len = ax ? r.w : r.d, fixed = side === 'N' ? r.minZ : side === 'W' ? r.minX : r.maxX;
      for (let u = (ax ? r.minX : r.minZ) + 3; u < (ax ? r.maxX : r.maxZ) - 3; u += 5 + R2() * 7) {
        if (R2() < 0.55 || nearDoor(r, side, u, 4)) continue;
        const px = ax ? u : fixed, pz = ax ? fixed : u; if (!clear(px, pz, 2)) continue;
        const h = 0.6 + R2() * 1.1, w = 1 + R2() * 2.4;
        L.box(px, WALL_H + h / 2 - 0.1, pz, ax ? w : 1.1, h, ax ? 1.1 : w, C(theme.wall, 0.8 + R2() * 0.3), R2() * 0.4);
      }
    }
  }
  for (const r of rooms) { dressWalls(r); dressDoors(r); dressGrit(r); }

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
  addMesh(flick, flickMat);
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
  const tierFor = (depth, kind) => def.lootTierBase + Math.floor(depth / 3) + (kind === 'cache' ? 1 : kind === 'vault' ? 2 : 0);

  const spawn = { x: s0.cx, z: s0.cz + 2 };
  s0.occupied.push({ x: s0.cx, z: s0.cz, r: 6, reserve: true });
  const exitPads = [{ x: s0.cx, z: s0.cz - 8, r: 3.2, roomId: s0.id }];
  s0.occupied.push({ x: exitPads[0].x, z: exitPads[0].z, r: 5, reserve: true });
  const lootNodes = [];
  const repairNodes = [];
  const lootRooms = rooms.filter((r) => r.type === 'loot');

  // entry door (toward lowest depth neighbour)
  for (const r of rooms) {
    let best = null;
    for (const d of r.doors) if (!best || rooms[d.nb].depth < rooms[best.nb].depth) best = d;
    r.entry = best ? { x: best.x, z: best.z } : { x: r.cx, z: r.cz };
  }

  // waves
  function genWaves(r) {
    const eff = r.depth + spec.effOff;
    const pool = Object.keys(ENEMY_KINDS).filter((k) => k !== 'boss' && (ENEMY_KINDS[k].cost <= spec.maxCost || (ENEMY_KINDS[k].big && spec.maxCost >= 7)) && ENEMY_KINDS[k].minDepth <= eff);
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
    const used = [];
    const farD = Math.max(r.w, r.d) * 0.42;
    const posFor = (kind, wv) => {
      const m = kind === 'turret' ? 3.5 : 5;
      // garrison (first wave): wait on the far side of the room, tucked behind pillars / crates / barriers
      if (wv === 0 && kind !== 'turret' && r.occupied && r.occupied.length && fightRng() < 0.75) {
        for (let i = 0; i < 36; i++) {
          const o = r.occupied[Math.floor(fightRng() * r.occupied.length)];
          const ex = o.x - r.entry.x, ez = o.z - r.entry.z, el = Math.hypot(ex, ez) || 1; if (el < farD) continue;
          const off = o.r + 2.4 + fightRng() * 1.5, x = o.x + ex / el * off + (fightRng() - 0.5) * 3, z = o.z + ez / el * off + (fightRng() - 0.5) * 3;
          if (x < r.minX + m || x > r.maxX - m || z < r.minZ + m || z > r.maxZ - m || inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5)) continue;
          let ok = true; for (const u of used) if ((u.x - x) ** 2 + (u.z - z) ** 2 < 9) { ok = false; break; }
          if (ok) { used.push({ x, z }); return { x, z }; }
        }
      }
      for (let i = 0; i < 40; i++) {
        const x = fightRng.range(r.minX + m, r.maxX - m), z = fightRng.range(r.minZ + m, r.maxZ - m);
        if (Math.hypot(x - r.entry.x, z - r.entry.z) < (wv === 0 ? Math.max(16, farD) : 16) + (i > 30 ? -8 : 0)) continue;
        if (inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5)) continue;
        let ok = true; for (const u of used) if ((u.x - x) ** 2 + (u.z - z) ** 2 < 6) { ok = false; break; }
        if (ok) { used.push({ x, z }); return { x, z }; }
      }
      let x = r.cx, z = r.cz;
      for (let i = 0; i < 80; i++) { const tx = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), tz = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); x = tx; z = tz; if (!inOther(r, tx, tz, 1) && freeAt(r, tx, tz, 2.2, 0.5)) break; }
      used.push({ x, z }); return { x, z };
    };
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
        if (Math.hypot(x - away.x, z - away.z) < 10 || Math.hypot(x - r.entry.x, z - r.entry.z) < 14 || inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5)) continue;
        p = { x, z };
      }
      for (let i = 0; i < 80 && !p; i++) { const x = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), z = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); if (!inOther(r, x, z, 1) && freeAt(r, x, z, 2.2, 0.5)) p = { x, z }; }
      if (!p) p = { x: r.cx, z: r.cz };
      wave.push({ kind, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
    }
    return [wave];
  }
  const used0 = [];
  for (const r of rooms) {
    if (r.type === 'combat') r.fight = { waves: genWaves(r), wave: 0 };
    else if (r.type === 'boss') r.fight = { waves: genBossWave(r), wave: 0 };
  }

  // ----- dynamic objects -----
  const dyn = new THREE.Group(); dyn.name = 'dungeon-dyn'; scene.add(dyn);
  const mats = [litMat, glowMat, flickMat, glassMat];
  const geoms = disposables;
  const unitBox = new THREE.BoxGeometry(1, 1, 1); geoms.push(unitBox);
  // loot / repair meshes
  const kindCol = { crate: 0x3ad0ff, cache: 0xc070ff, vault: 0xffa830 };
  const beaconMats = {};
  for (const k in kindCol) { beaconMats[k] = new THREE.MeshBasicMaterial({ color: kindCol[k], transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(beaconMats[k]); }
  const bodyMat = { crate: new THREE.MeshLambertMaterial({ color: 0x4b5666 }), cache: new THREE.MeshLambertMaterial({ color: 0x57406e }), vault: new THREE.MeshLambertMaterial({ color: 0x6e5a36 }) };
  const accMat = {}; for (const k in kindCol) { accMat[k] = new THREE.MeshBasicMaterial({ color: kindCol[k] }); mats.push(accMat[k]); mats.push(bodyMat[k]); }
  const dimMat = new THREE.MeshBasicMaterial({ color: 0x2a2f38 }); mats.push(dimMat);
  const beaconGeo = new THREE.BoxGeometry(0.35, 16, 0.35); beaconGeo.translate(0, 8, 0); geoms.push(beaconGeo);
  const animNodes = [];
  function makeLoot(node) {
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
  function addLoot(r, kind, x, z) {
    { // nudge out of any prop the spot search could not avoid in a crowded room
      const q = { x, z };
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (let ix = bx(q.x - 1.5); ix <= bx(q.x + 1.5); ix++) for (let iz = bz(q.z - 1.5); iz <= bz(q.z + 1.5); iz++) { const b = buckets[iz * nbx + ix]; for (let k = 0; k < b.length; k++) if (push(q, 1.5, b[k])) moved = true; }
        if (!moved) break;
      }
      x = q.x; z = q.z;
    }
    const node = { id: nextId++, x, z, kind, tier: tierFor(r.depth, kind), taken: false, roomId: r.id };
    r.occupied.push({ x, z, r: 2 });
    lootNodes.push(node); makeLoot(node); return node;
  }
  const repGeo = new THREE.CylinderGeometry(2.2, 2.4, 0.3, 8); geoms.push(repGeo);
  const repCol = new THREE.MeshBasicMaterial({ color: 0x40ff90 }); const repOff = new THREE.MeshBasicMaterial({ color: 0x2a3a32 }); mats.push(repCol, repOff);
  const repBeaconMat = new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.2, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(repBeaconMat);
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
  const padBeaconMat = new THREE.MeshBasicMaterial({ color: 0x50c8ff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }); mats.push(padBeaconMat);
  const padMeshes = [];
  function addExitPad(p) {
    const grp = new THREE.Group();
    const ring = new THREE.Mesh(ringGeo, padRingMat); ring.position.y = 0.06; grp.add(ring);
    const disc = new THREE.Mesh(discGeo, padDiscMat); disc.position.y = 0.05; grp.add(disc);
    for (let i = 0; i < 4; i++) { const a = new THREE.Mesh(unitBox, padRingMat); const ang = i * Math.PI / 2; a.scale.set(0.3, 0.1, 1.0); a.position.set(Math.cos(ang) * 3.6, 0.08, Math.sin(ang) * 3.6); a.rotation.y = -ang; grp.add(a); }
    const beam = new THREE.Mesh(padBeaconGeo, padBeaconMat); grp.add(beam);
    grp.position.set(p.x, 0, p.z); dyn.add(grp); padMeshes.push(grp);
  }
  addExitPad(exitPads[0]);

  // place initial nodes
  const placeRng = makeRng(baseSeed + 555);
  let repairTarget = Math.max(1, Math.round(def.rooms / 4.5));
  let repairCount = 0;
  for (const r of rooms) {
    if (r.type === 'rest' || r.type === 'exit') {
      const sp = findSpot(r, 2.6, 5, placeRng, 2, { x: r.cx, z: r.cz }, 6); addRepair(r, sp.x, sp.z); repairCount++;
    }
    if (r.type === 'exit') {
      const sp = findSpot(r, 3.5, 6, placeRng, 2, { x: r.cx, z: r.cz + 6 }, 4);
      exitPads.push({ x: sp.x, z: sp.z, r: 3.2, roomId: r.id }); r.occupied.push({ x: sp.x, z: sp.z, r: 4 }); addExitPad(exitPads[exitPads.length - 1]);
    }
  }
  // loot lives only in loot rooms (and in a vault when a boss falls), always well away from the room's entrance door
  const lootSpot = (r, rad, wm, pad) => {
    let best = null, bd = -1;
    for (let i = 0; i < 60; i++) {
      const sp = findSpot(r, rad, wm, placeRng, pad);
      let d = Math.hypot(sp.x - r.entry.x, sp.z - r.entry.z);
      for (const dd of r.doors) d = Math.min(d, Math.hypot(sp.x - dd.x, sp.z - dd.z) * 1.6);
      if (d >= 14) return sp;
      if (d > bd) { bd = d; best = sp; }
    }
    return best;
  };
  for (const r of rooms) {
    if (r.type === 'loot') {
      if (r.vault) {
        const sp = lootSpot(r, 2.6, 5, 2); addLoot(r, 'vault', sp.x, sp.z);
        const sp2 = lootSpot(r, 2.1, 5, 1.5); addLoot(r, 'cache', sp2.x, sp2.z);
      } else {
        const n = 1 + Math.floor(placeRng() * 2);
        for (let i = 0; i < n; i++) {
          const kind = i === 0 && placeRng() < 0.35 ? 'cache' : 'crate';
          const sp = lootSpot(r, 2, 4.5, 1.5); addLoot(r, kind, sp.x, sp.z);
        }
      }
    }
  }
  // extra exit pads in far / deep rooms (outpost >= 2, bunker >= 2, station >= 3 including the start pad)
  {
    const want = defId === 'station' ? 3 : 2;
    const score = (r) => r.depth - (r.type === 'combat' ? 1.5 : 0) + Math.hypot(r.cx - s0.cx, r.cz - s0.cz) * 0.02;
    for (let relax = 0; relax < 3 && exitPads.length < want; relax++) {
      const cand = rooms.filter((r) => r !== s0 && r.type !== 'boss' && !exitPads.some((p) => p.roomId === r.id) && (relax >= 1 || !r.vault) && (relax >= 2 || (r.depth >= 1 && Math.hypot(r.cx - s0.cx, r.cz - s0.cz) > 45)))
        .sort((a, b) => score(b) - score(a));
      for (const r of cand) {
        if (exitPads.length >= want) break;
        const sp = findSpot(r, 3.5, 6, placeRng, 2, { x: r.cx, z: r.cz - 4 }, 6);
        exitPads.push({ x: sp.x, z: sp.z, r: 3.2, roomId: r.id }); r.occupied.push({ x: sp.x, z: sp.z, r: 4 }); addExitPad(exitPads[exitPads.length - 1]);
      }
    }
  }
  // extra repair stations in loot rooms to reach ~1 per 4.5 rooms
  for (const r of rooms.filter((x) => x.type === 'loot' && !x.vault)) {
    if (repairCount >= repairTarget) break;
    const sp = findSpot(r, 2.6, 5, placeRng, 2); addRepair(r, sp.x, sp.z); repairCount++;
  }

  // ----- scene atmosphere -----
  const prevFog = scene.fog, prevBg = scene.background;
  scene.background = new THREE.Color(theme.fog);
  scene.fog = new THREE.Fog(theme.fog, 70, 210);
  const lights = [];
  const hemi = new THREE.HemisphereLight(new THREE.Color(theme.light).lerp(new THREE.Color(0xffffff), 0.5), new THREE.Color(theme.fog).lerp(new THREE.Color(theme.wall), 0.4), 1.25); scene.add(hemi); lights.push(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 0.55); sun.position.set(-0.4, 1, 0.6); scene.add(sun); lights.push(sun);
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

  // drifting dust: a wind-blown haze that follows the player
  const DN = 170, dustPos = new Float32Array(DN * 3);
  for (let i = 0; i < DN; i++) { dustPos[i * 3] = (lootRng() - 0.5) * 130; dustPos[i * 3 + 1] = 0.5 + lootRng() * 12; dustPos[i * 3 + 2] = (lootRng() - 0.5) * 100; }
  const dustG = new THREE.BufferGeometry(); dustG.setAttribute('position', new THREE.BufferAttribute(dustPos, 3)); geoms.push(dustG);
  const dustM = new THREE.PointsMaterial({ color: 0xe0c090, size: 2.6, sizeAttenuation: false, transparent: true, opacity: 0.32, depthWrite: false, fog: false }); mats.push(dustM);
  const dust = new THREE.Points(dustG, dustM); dust.frustumCulled = false; dyn.add(dust);

  // ----- runtime state -----
  const events = [];
  let time = 0;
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
    def, rooms, floors, spawn, exitPads, lootNodes, repairNodes,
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
        if (!fr.started && !fr.cleared && inRoomMargin(fr, px, pz, 4)) { fr.started = true; fr.fight.wave = 0; events.push({ type: 'fightStart', room: fr }); }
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
      { const a = dustG.attributes.position.array; for (let i = 0; i < DN; i++) { const k = i * 3; a[k] += dt * (3.2 + (i % 5) * 0.5); a[k + 1] += Math.sin(time * 0.8 + i) * dt * 0.4; if (a[k] > px + 65) a[k] -= 130; else if (a[k] < px - 65) a[k] += 130; if (a[k + 2] > pz + 50) a[k + 2] -= 100; else if (a[k + 2] < pz - 50) a[k + 2] += 100; } dustG.attributes.position.needsUpdate = true; }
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
      for (const m of padMeshes) m.children[1].material.opacity = padDiscMat.opacity;
      padDiscMat.opacity = 0.2 + 0.1 * Math.sin(time * 3);
      // station extras
      if (stars) stars.position.set(px, 0, pz);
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
      const sp = findSpot(room, 2.2, 5, placeRng, 1.5, { x: room.cx, z: room.cz }, 5);
      addLoot(room, 'vault', sp.x, sp.z);
    },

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

  // spawn: ensure it is free of props (reserved zone guarantees this)
  dungeon.seed = baseSeed;
  return dungeon;
}
