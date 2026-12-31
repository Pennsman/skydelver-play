// Skydelver world: procedural dungeon generation, merged-geometry meshes, collision, fights, loot, exploration.
// Coordinates: ground plane XZ, Y up. See SPEC.md (world.js contract).
import { patchLevelMat, patchBeam, patchSway } from './levelfx.js';
import * as THREE from 'three';
import { makeRng, DUNGEONS, ENEMY_KINDS, MECH_WT, isGun } from './data.js';
import { draftUnits, diffAt, effOf, missionPlaced, mechRoster } from './campaign.js';
import { Sight, patchSeen } from './sight.js';
import { Schematic } from './schematic.js';
import { LEVEL_FX } from './levelfx.js';
import { crown } from './champions.js';
import { Batch, SwayBatch } from './batch.js';
import { carve } from './carve.js';
import { genFort, parseWave } from './fortress.js';
import { makeDecor, ACCENT } from './decor.js';
import { BayRig } from './powerfx.js';

const HP = { glass: 30, grate: 60, console: 70, crate: 90, barrier: 140, vat: 60, barrel: 30, fueltank: 60, ammo: 50, charge: 45, sac: 35, gasbulb: 35, pod: 80, bone: 90, rock: 170 }; // destructible prop hit points
const BUCKET = 20;     // collision bucket size
// obstruction classes
const OPQ = 0, GLS = 1, GRT = 2, LOW = 3, VEIL = 4;   // VEIL: an open contraption, every shot through it has an even chance to be stopped
// low things a mech can walk through and break: 1 = any mech, 2 = medium and heavy
const SMASH = { charge: 1, sac: 1, gasbulb: 1, barrel: 1, console: 1, pod: 2, crate: 2, rock: 2 };
const ATTEN = [0, 0, 0.65, 0.4, 1]; // remaining damage multiplier after crossing one obstruction of each class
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
LOOKS.bunker = Object.assign({}, LOOKS.dune, { theme: { floor: 0x3a322c, wall: 0x6a5648, trim: 0xe07028, fog: 0x120c08, light: 0xffc494 }, pal: { crate: 0x6a3e26, crate2: 0x4a4a3e, husk: 0x40342a, prop: 0x7a6048 }, tex: { warm: 0xffc490 }, sky: 'ground', out: undefined, ground: 0x241a14, drift: 0x5e4a38, fog: [70, 200], hemi: 1.15, dust: { color: 0xd0a070, op: 0.28, wind: 1, size: 2.4 } });
// who holds the site decides how it was built; the tiles underfoot follow
export const FACTIONS = ['machine', 'ascendant', 'bioid', 'beast'];
const BUILT = { machine: ['fort', 'fort', 'fort', 'cave'], ascendant: ['temple', 'temple', 'temple', 'fort'], bioid: ['hive', 'hive', 'hive', 'fort'], beast: ['cave', 'cave', 'cave', 'hive'] };
const FREE = { outpost: ['machine', 'machine', 'beast'], bunker: ['bioid', 'machine', 'beast', 'ascendant'], station: ['machine', 'ascendant', 'bioid'] };
const ARCHTEX = { fort: {}, temple: { floor: 'slabF', wall: 'slabW' }, hive: { floor: 'hiveF', wall: 'hiveW' }, cave: { floor: 'rockF', wall: 'rockW' } };
const MOOD = { combat: 0xff8a50, boss: 0xff2a80, loot: 0xffc040, rest: 0x40ffa0, exit: 0x50a0ff, start: 0x60b0ff };
const SITE = { machine: 'fabricator', ascendant: 'obelisk', bioid: 'bio_nest', beast: 'den' }, GUNS = { machine: ['turret', 'gatling', 'battery', 'flamer', 'lancer', 'mortar'], ascendant: ['prism'], bioid: ['bio_spiner'], beast: ['gorger'] }, FREE_BOSS = { machine: ['boss', 'martyr'], ascendant: ['archon'], bioid: ['broodmaw'], beast: ['titan', 'sandmaw'] };
const PATH_BOSS = new Set(['colossus', 'hivelord', 'phantom']);   // act bosses: fought on the main path
const PAD_CLEAR = 50;    // no loot within this distance of a take-off pad

const C = (hex, m = 1) => { const c = new THREE.Color(hex); return [Math.min(1, c.r * m), Math.min(1, c.g * m), Math.min(1, c.b * m)]; };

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
function genMission(m, rng, comb) {
  if (m.fort) return genFort(m.fort, rng, comb);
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
  if (quiet) { main[M - 2].type = 'empty'; main[M - 2].quiet = true; }
  // side rooms, most important first
  const S = L - M, want = [], specs = [];
  if (bk && !onPath) want.push('boss');
  for (const f of ['depot', 'mechport', 'fuel']) if (feats.includes(f) && !(f === 'fuel' && m.actBoss)) { if (want.length < S) want.push(f); else specs.push(f); }
  if (want.length < S) want.push('loot');
  while (want.length < S) want.push(rng() < 0.28 ? 'rest' : 'loot');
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
  const skin = mission ? (LOOKS[mission.env] ? mission.env : 'dune') : def0.id === 'outpost' ? 'dune' : def0.id, look = LOOKS[skin];
  defId = mission ? 'mission' : def0.id;
  const spec = SPECS[defId] || SPECS.bunker;
  const baseSeed = ((seed === undefined || seed === null ? (mission ? mission.seed || 1 : def0.seed) : seed) + tryNo * 104729) | 0;
  // size per run: small 8 +/-1 rooms, medium 15 +/-2, large 27 +/-3 (fights scale with the room count)
  const SIZE = def0.size || [def0.rooms, 0];
  const szRng = makeRng((baseSeed ^ 0x5bd1e995) >>> 0);
  const nRooms = SIZE[0] - SIZE[1] + Math.floor(szRng() * (SIZE[1] * 2 + 1));
  const def = mission ? { id: mission.id, name: mission.name, kind: mission.kind, mission, theme: look.theme, lootTierBase: mission.lootTierBase || 1, rooms: missionLength(mission), fights: 0 }
    : Object.assign({}, def0, { rooms: nRooms, fights: Math.max(2, Math.round(def0.fights / def0.rooms * nRooms)) });
  const theme = look.theme, pal = look.pal; def.theme = theme;
  const pkRng = makeRng((baseSeed ^ 0x2f6e2b1) >>> 0), fac = (mission && mission.faction) || pkRng.pick(mission ? FACTIONS : FREE[defId] || FACTIONS), archId = (mission && mission.arch) || pkRng.pick(BUILT[fac]);

  // ----- generate graph with retry -----
  let g = null, rng = null, field = null; const sizeK = mission ? (def.rooms <= 7 ? 0.8 : def.rooms <= 12 ? 0.86 : 0.92) : defId === 'outpost' ? 0.8 : 0.88;
  for (let attempt = 0; attempt < 400 && !field; attempt++) {
    rng = makeRng(baseSeed * 1000003 + attempt * 7919 + 13);
    if (mission) g = genMission(mission, rng, comb || attempt > 60);
    else { g = genGraph(spec, def.rooms, rng); if (g && defId === 'station' && g.loops < 2) g = null; if (g && !assignTypes(defId, def, g, rng)) g = null; }
    if (!g) continue;
    for (const r of g.rooms) { r.spec = r.spec || []; if (r.type === 'boss' && !r.bossKind) { r.bossKind = pkRng.pick(FREE_BOSS[fac]); r.bossStage = 0; } }
    field = carve({ rooms: g.rooms, edges: g.edges, archId, rng, seed: baseSeed + attempt, sizeK });
  }
  if (!field) throw new Error('Skydelver: dungeon generation failed');
  const rooms = g.rooms, links = field.links, sdf = field.sd, pdf = field.pd, clearAt = (x, z) => Math.min(sdf(x, z), pdf(x, z));
  if (mission) def.fights = rooms.filter((r) => r.type === 'combat' || r.type === 'boss' || (r.fort && r.fort.w)).length;
  for (const r of rooms) { r.locked = false; r.cleared = false; r.explored = false; r.doors = []; r.occupied = []; }
  // ----- doorways (two per link), bounds, floor rects (rooms first so floors[roomId] is the room) -----
  const corridors = [], doors = [];
  for (const l of links) for (const [room, nb, p] of [[l.a, l.b, l.pa], [l.b, l.a, l.pb]]) { const d = { room, side: p.nx > 0 ? 'W' : p.nx < 0 ? 'E' : p.nz > 0 ? 'N' : 'S', x: p.x, z: p.z, nx: p.nx, nz: p.nz, nb: nb.id, w: p.w, wide: l.kind === 'wide', along: p.nx ? 'z' : 'x' }; room.doors.push(d); doors.push(d); if (room === l.a) corridors.push({ a: l.a, b: l.b, kind: l.kind, w: l.w }); }
  const bounds = field.bounds;
  const floors = rooms.map((r) => ({ minX: r.minX, maxX: r.maxX, minZ: r.minZ, maxZ: r.maxZ, roomId: r.id, explored: false }));
  for (const l of links) floors.push({ minX: l.box[0], maxX: l.box[2], minZ: l.box[1], maxZ: l.box[3], roomId: -1, explored: false });

  // ----- collision store -----
  const solids = []; // {id,x0,x1,z0,z1,cls,prop,stamp,destructible,hp,dead}  cls: OPQ/GLS/GRT/LOW
  const addSolid = (x0, x1, z0, z1, cls = OPQ, prop = false) => { const s = { id: solids.length, x0, x1, z0, z1, cls, prop, stamp: 0, destructible: false, hp: 0, dead: false }; solids.push(s); return s; };

  // ----- visual batches -----
  const litMat = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(litMat, Object.assign({}, look.tex, ARCHTEX[archId], archId === 'cave' && skin === 'ice' ? { floor: 'iceF', wall: 'iceW' } : archId === 'cave' && skin === 'dune' ? { floor: 'sand' } : null));
  let outMat = litMat; if (look && look.out) { outMat = new THREE.MeshLambertMaterial({ vertexColors: true }); patchLevelMat(outMat, Object.assign({}, look.tex, { floor: look.out, wall: look.out })); }
  const outB = new Batch();   // the land outside plus sand drifts
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const flickMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const root = new THREE.Group(); root.name = 'dungeon';
  scene.add(root);
  const flick = new Batch();
  const glassB = new Batch();
  const glassMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
  const rb = rooms.concat(links).map(() => ({ lit: new Batch(), glow: new Batch(), pool: new Batch(), sway: new SwayBatch() }));
  // destructible props live in their own per-room batches so a room's destructible mesh can be rebuilt when one breaks
  const dB = rooms.map(() => ({ list: [], meshes: {} }));

  // ----- occupancy helpers -----
  const inVoid = (r, x, z, m) => clearAt(x, z) < m;   // rock, wall or pit within m
  const inRoomMargin = (r, x, z, m) => x > r.minX + m && x < r.maxX - m && z > r.minZ + m && z < r.maxZ - m && clearAt(x, z) > m;
  for (const r of rooms) for (const d of r.doors) { const n = Math.max(1, Math.round(d.w / 7)); for (let i = 0; i < n; i++) { const u = n === 1 ? 0 : -d.w / 2 + 4 + (d.w - 8) * i / (n - 1); r.occupied.push({ x: d.x + d.nx * 6 + d.nz * u, z: d.z + d.nz * 6 + d.nx * u, r: 6.5, door: true }); } }
  const freeAt = (r, x, z, rad, pad) => {
    if (clearAt(x, z) < rad) return false;
    for (const o of r.occupied) { const dx = x - o.x, dz = z - o.z, rr = rad + o.r + (o.door ? Math.min(pad, 1) : pad); if (dx * dx + dz * dz < rr * rr) return false; }
    return true;
  };
  // for big props: walk a ring round the spot. If what is already there cuts the ring into separate pieces, the prop would plug the gap between them.
  const freeRound = (r, x, z, rad, pad) => {
    if (!freeAt(r, x, z, rad, pad)) return false; if (rad < 1.2) return true;
    const N = 20, q = rad + 2.6; let was = null, first = null, cuts = 0;
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q; let ok = clearAt(px, pz) > 2.1; if (ok) for (const o of r.occupied) if (!o.door && o.r > 0.8 && Math.hypot(px - o.x, pz - o.z) < o.r + 2.1) { ok = false; break; } if (was === null) first = ok; else if (ok !== was) cuts++; was = ok; }
    if (was !== first) cuts++; return cuts <= 2;
  };
  const inOther = (r, x, z, m) => clearAt(x, z) < m + 1.6;
  function findSpot(r, rad, wallMargin, rr, pad = 1, near = null, nearR = 0) {
    for (let i = 0; i < 160; i++) {
      let x, z;
      if (near && i < 40) { x = near.x + rr.range(-nearR, nearR); z = near.z + rr.range(-nearR, nearR); }
      else { x = rr.range(r.minX + wallMargin, r.maxX - wallMargin); z = rr.range(r.minZ + wallMargin, r.maxZ - wallMargin); }
      if (!inRoomMargin(r, x, z, wallMargin)) continue;
      if (freeAt(r, x, z, rad, pad)) return { x, z };
    }
    for (const cl of [Math.max(rad, 3), rad, 1.6]) for (let i = 0; i < 260; i++) { const x = rr.range(r.minX + 3, r.maxX - 3), z = rr.range(r.minZ + 3, r.maxZ - 3); if (clearAt(x, z) > cl && freeAt(r, x, z, Math.min(rad, cl), 0)) return { x, z }; }
    let b = { x: r.cx, z: r.cz }, bd = -99; for (let i = 0; i < 200; i++) { const x = rr.range(r.minX, r.maxX), z = rr.range(r.minZ, r.maxZ), d = clearAt(x, z); if (d > bd) { bd = d; b = { x, z }; } } return b;
  }

  // ===== v8 curved spaces: rounded / oval / cave outlines (corner fillets + wall bumps as solid wall mass) and curved interior walls =====
  // Collision: every curve is a chain of short oriented slab solids (s.ob) tested in their local frame; the bounding rect, floors, doors stay untouched.
  function addOb(x0, z0, x1, z1, th, cls, prop) {
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz) || 1e-6;
    const ax = dx / len, az = dz / len, hl = len / 2, hw = th / 2, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const ex = Math.abs(ax) * hl + Math.abs(az) * hw, ez = Math.abs(az) * hl + Math.abs(ax) * hw;
    const s = addSolid(cx - ex, cx + ex, cz - ez, cz + ez, cls, prop);
    s.ob = { cx, cz, ax, az, hl, hw };
    return s;
  }
  const scale3 = (c, k) => [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)];
  const cSand = C(look.drift), cRock = C(pal.prop, 0.95), cBone = [0.34, 0.29, 0.2];
  function addDestr(r, kind, x0, x1, z0, z1, cls, size, y, emit, blast) {
    const s = addSolid(x0, x1, z0, z1, cls, true);
    s.destructible = true; s.hp = s.maxHp = HP[kind] || 60; s.kind = kind; s.roomIdx = r.id; s.size = size; s.y = y; s.emit = emit; s.blast = blast || null;
    dB[r.id].list.push(s);
    return s;
  }
  // knee-high things: no collision, they burst when something walks into them
  const softs = [];
  function addSoft(r, kind, x, z, size, emit) { const s = { id: -1, soft: true, x0: x - size * 0.4, x1: x + size * 0.4, z0: z - size * 0.4, z1: z + size * 0.4, x, z, cls: LOW, kind, roomIdx: r.id, size, y: size * 0.5, emit, dead: false }; softs.push(s); dB[r.id].list.push(s); return s; }

  const decor = makeDecor({ danger: mission && mission.fort ? 0 : mission ? (mission.difficulty < 8 ? 0 : Math.min(0.55, 0.22 + mission.difficulty * 0.005)) : defId === 'outpost' ? 0.2 : 0.4, field, rooms, links, look, theme, pal, skin, archId, fac, seed: baseSeed, chunks: rb, flick, glassB, addSolid, addDestr, addSoft, addOb, freeAt: freeRound });
  decor.floors(); decor.walls();
  links.forEach((l) => { decor.gate(l.pa, l.a.id, l.kind); decor.gate(l.pb, l.b.id, l.kind); });
  // take-off pads sit in the middle of their rooms. Everything valuable keeps PAD_CLEAR metres and one full room away from them
  const s0 = rooms[0]; let spawn = null;
  { let bd = -1e9; for (let i = 0; i < 300; i++) { const k = Math.sqrt(i / 300), a = i * 2.39996, x = s0.cx + Math.cos(a) * k * s0.w / 2, z = s0.cz + Math.sin(a) * k * s0.d / 2, d = Math.min(clearAt(x, z), 9) - k * 4; if (d > bd && freeAt(s0, x, z, 2.5, 0)) { bd = d; spawn = { x, z }; } } if (!spawn) spawn = { x: s0.cx, z: s0.cz }; }
  s0.occupied.push({ x: spawn.x, z: spawn.z, r: 6, reserve: true });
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
  for (const r of rooms) { decor.wallDress(r, r.id); decor.room(r); }
  links.forEach((l, i) => decor.link(l, i));

  // ----- the land around the rooms (planets): one ground plane plus dunes / ice hills / growths, all in one mesh -----
  if (look && look.sky === 'ground') {
    const oR = makeRng(baseSeed + 909), g = C(look.ground), W = bounds.maxX - bounds.minX + 320, D = bounds.maxZ - bounds.minZ + 320, mx = (bounds.minX + bounds.maxX) / 2, mz = (bounds.minZ + bounds.maxZ) / 2;
    const gapAt = (x, z) => -sdf(x, z) - 3 + Math.hypot(Math.max(bounds.minX - x, 0, x - bounds.maxX), Math.max(bounds.minZ - z, 0, z - bounds.maxZ));
    outB.box(mx, field.pits.length ? -7.9 : -0.9, mz, W, 0.5, D, scale3(g, field.pits.length ? 0.35 : 0.8)); if (field.pits.length) for (let x = bounds.minX - 150; x < bounds.maxX + 150; x += 6) for (let z = bounds.minZ - 150; z < bounds.maxZ + 150; z += 6) { const d = gapAt(x + 3, z + 3); if (d > -1) outB.quad([x, -0.65, z], [x, -0.65, z + 6], [x + 6, -0.65, z + 6], [x + 6, -0.65, z], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0], scale3(g, 0.8), scale3(g, 0.8), scale3(g, 0.8), scale3(g, 0.8)); }
    for (let i = 0, n = 0; i < 1400 && n < 230; i++) {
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
  const softB = new Map(), softKey = (x, z) => Math.floor(x / 6) * 100003 + Math.floor(z / 6);
  for (const s of softs) { const k = softKey(s.x, s.z); if (!softB.has(k)) softB.set(k, []); softB.get(k).push(s); }
  function breakSoft(x, z, r) { let n = 0; for (let i = Math.floor((x - r) / 6); i <= Math.floor((x + r) / 6); i++) for (let j = Math.floor((z - r) / 6); j <= Math.floor((z + r) / 6); j++) { const L = softB.get(i * 100003 + j); if (L) for (let k = L.length - 1; k >= 0; k--) { const s = L[k], q = r + s.size * 0.4; if ((s.x - x) ** 2 + (s.z - z) ** 2 < q * q) { L.splice(k, 1); destroySolid(s); n++; } } } return n; }
  let stampCounter = 0;

  // ----- build static meshes -----
  const disposables = [];
  const addMesh = (b, mat) => { const m = b.mesh(mat); if (m) { root.add(m); disposables.push(m.geometry); } return m; };
  const poolMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const swayMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); patchSway(swayMat);
  for (const B of rb) { addMesh(B.lit, litMat); addMesh(B.glow, glowMat); const pm = addMesh(B.pool, poolMat); if (pm) pm.renderOrder = 1; addMesh(B.sway, swayMat); }
  addMesh(flick, flickMat); addMesh(outB, outMat);
  { const gm = addMesh(glassB, glassMat); if (gm) gm.renderOrder = 2; }
  // per-room destructible meshes: each prop remembers its slice of the index buffer, so breaking one just blanks that slice
  const dMats = { lit: litMat, glow: glowMat, flick: flickMat, glass: glassMat };
  rooms.forEach((r) => {
    const D = dB[r.id], nb = { lit: new Batch(), glow: new Batch(), glass: new Batch(), flick: new Batch() }; if (!D.list.length) return;
    for (const s of D.list) { const a = {}; for (const k in nb) a[k] = nb[k].i.length; s.emit(nb.lit, nb.glow, nb.glass, nb.flick); s.span = {}; for (const k in nb) if (nb[k].i.length > a[k]) s.span[k] = [a[k], nb[k].i.length]; s.emit = null; }
    for (const k in dMats) { const m = nb[k].mesh(dMats[k]); if (m) { if (k === 'glass') m.renderOrder = 2; root.add(m); disposables.push(m.geometry); D.meshes[k] = m; } }
  });
  function wipe(s) { const M = dB[s.roomIdx].meshes; for (const k in s.span) { const ix = M[k].geometry.index; ix.array.fill(0, s.span[k][0], s.span[k][1]); ix.needsUpdate = true; } }

  // ----- fights & loot -----
  const fightRng = makeRng(baseSeed + 777);
  const lootRng = makeRng(baseSeed + 31337);
  let nextId = 1;
  const tierFor = (depth, kind) => def.lootTierBase + Math.floor(depth / 3) + (kind === 'cache' ? 1 : kind === 'vault' || kind === 'depot' ? 2 : 0);


  // what waits at the take-off pad: a repair bay, a crate, a small guard, or nothing
  const endRng = makeRng(baseSeed + 991);
  for (const r of rooms) if (r.type === 'exit' && !(mission && mission.fort)) { const q = endRng(); r.end = q < 0.2 ? 'bay' : q < 0.45 ? 'loot' : q < 0.85 && !(mission && mission.actBoss) ? 'guard' : 'none'; }
  // side rooms are often held: 'wait' = in plain sight inside, 'corner' = pressed against the wall on both sides of the way in
  const guardRooms = (max) => {
    const L = rooms.filter((r) => r.end === 'guard' || ((r.type === 'loot' || r.type === 'rest') && !r.vault && r.depth >= 1 && endRng() < (r.type === 'loot' ? 0.6 : 0.4)));
    for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(endRng() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
    return L.slice(0, max);
  };
  function cornerSpots(r, n) {
    const d = r.doors.find((q) => q.x === r.entry.x && q.z === r.entry.z); if (!d) return null; const ox = d.x - d.nx * 9, oz = d.z - d.nz * 9, side = [[], []];
    const hidden = (x, z) => { for (let i = 1; i < 24; i++) if (clearAt(ox + (x - ox) * i / 24, oz + (z - oz) * i / 24) < 0.2) return true; return false; };
    for (const k of [0, 1]) for (let u = d.w / 2 + 1.5; u < d.w / 2 + 20 && side[k].length < 2; u += 1.5) for (let v = 2.5; v < 13; v += 1.5) {
      const s = k ? u : -u, x = d.x + d.nx * v + d.nz * s, z = d.z + d.nz * v + d.nx * s;
      if (x < r.minX + 2 || x > r.maxX - 2 || z < r.minZ + 2 || z > r.maxZ - 2 || side[k].some((q) => Math.hypot(q.x - x, q.z - z) < 4.5) || clearAt(x, z) < 1.9 || r.occupied.some((o) => !o.door && Math.hypot(o.x - x, o.z - z) < o.r + 1.7) || !canReach(x, z) || !hidden(x, z)) continue;
      side[k].push({ x, z }); break;
    }
    if (!side[0].length || !side[1].length) return null;
    return [side[0][0], side[1][0], side[0][1], side[1][1]].filter(Boolean).slice(0, n);
  }
  function setGuard(r, kinds, eff) {
    const spots = r.type !== 'exit' && endRng() < 0.7 ? cornerSpots(r, kinds.length) : null, used = [], wave = [];
    const lurk = !!spots; if (!lurk && r.type !== 'exit' && endRng() < 0.4) kinds[0] = endRng.pick(GUNS[fac]);
    kinds.forEach((k, i) => { if (lurk && ENEMY_KINDS[k].fixed) k = walker(k, eff); const p = lurk && spots[i] ? spots[i] : placeUnit(r, k, 0, used); wave.push({ kind: k, x: r1(p.x), z: r1(p.z), guard: true }); });
    r.fight = { waves: [wave], wave: 0, guns: 'up', lurk };
  }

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
      const m = ENEMY_KINDS[kind].fixed ? 3.5 : 5;
      // garrison (first wave): wait on the far side of the room, tucked behind pillars / crates / barriers
      if (wv === 0 && !ENEMY_KINDS[kind].fixed && r.occupied && r.occupied.length && fightRng() < 0.75) {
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
      for (let i = 0; i < 80; i++) { const tx = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), tz = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); x = tx; z = tz; if (!inOther(r, tx, tz, 1) && freeAt(r, tx, tz, 2.2, i < 50 ? 0.5 : 0) && canReach(tx, tz)) break; }
      used.push({ x, z }); return { x, z };
  }
  function genWaves(r) {
    const eff = r.depth + spec.effOff;
    const pool = Object.keys(ENEMY_KINDS).filter((k) => k !== 'boss' && ENEMY_KINDS[k].minDepth < 90 && (ENEMY_KINDS[k].cost <= spec.maxCost || (ENEMY_KINDS[k].big && spec.maxCost >= 7)) && ENEMY_KINDS[k].minDepth <= eff);
    const caps = { gatling: 2, battery: 1, flamer: 2, lancer: 1, mortar: 1, aegis: 1, siegetank: 2, carrier: 2, furnace: 2, prism: 3, seer: 1, sentinel: 2, bio_spiner: 3, bio_burrower: 2, turret: 3, heavy: 2, sniper: 2, artillery: 2, spitter: 3, charger: 4, ravager: 4, gorger: 3, bonecaster: 2, brute: 2, bio_stalker: 4, bio_hulk: 2, titan: 1, asc_tempest: 3, asc_veil: 2, asc_nova: 2 };
    // faction mix: each room has a dominant faction and sometimes a minor second one
    const FAC = (k) => ENEMY_KINDS[k].faction || 'machine';
    const facW = { machine: 0.03, beast: 0.03, bioid: 0.03, ascendant: 0.03 }; facW[fac] = 0.91;
    for (const f in facW) if (!pool.some((k) => FAC(k) === f)) facW[f] = 0;
    const pickFac = (excl) => {
      let t = 0; for (const f in facW) if (f !== excl) t += facW[f];
      if (t <= 0) return 'machine';
      let q = fightRng() * t; for (const f in facW) { if (f === excl) continue; if ((q -= facW[f]) <= 0 && facW[f] > 0) return f; }
      return 'machine';
    };
    const dom = pickFac(null);
    const sec = fightRng() < 0.1 ? pickFac(dom) : null;
    let nWaves;
    if (defId === 'outpost') nWaves = r.depth <= 1 ? 1 : 2;
    else if (defId === 'bunker') nWaves = r.depth >= 3 && fightRng() < 0.5 ? 3 : 2;
    else nWaves = r.depth >= 4 || fightRng() < 0.4 ? 3 : 2;
    const waves = [];
    const used = [], posFor = (kind, w) => placeUnit(r, kind, w, used);
    for (let w = 0; w < nWaves; w++) {
      used.length = 0;
      let budget = (spec.base + r.depth * spec.perDepth) * (1 + w * 0.15) * (nWaves === 1 ? 1.15 : 1) * (0.6 + r.w * r.d / 9000) * (defId === 'outpost' ? 0.72 : 0.85) * (r.depth <= 1 ? 0.5 : r.depth === 2 ? 0.75 : 1);   // gentle start: half in the first area, 3/4 in the second
      const wave = []; const counts = {};
      let guard = 0;
      if (pool.includes('titan') && w >= 1 && !r._titan && budget >= 12 && fightRng() < (dom === 'beast' ? 0.22 : sec === 'beast' ? 0.08 : 0.01)) { // rare mini-boss, never in the opening wave
        r._titan = true; counts.titan = 1; budget -= ENEMY_KINDS.titan.cost; const p = posFor('titan', w); wave.push({ kind: 'titan', x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
      }
      if (w === 0 && defId !== 'outpost' && r.depth >= 2 && fightRng() < 0.4) { const k = SITE[fac], p = posFor(k, w); budget -= ENEMY_KINDS[k].cost * 0.7; wave.push({ kind: k, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }); }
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
    const wave = [{ kind: r.bossKind, x: away.x, z: away.z }];
    const adds = { machine: ['trooper', 'scout', 'drone', 'drone', 'drone', 'gatling'], ascendant: ['acolyte', 'acolyte', 'acolyte', 'asc_tempest', 'prism', 'prism'], bioid: ['bio_crawler', 'bio_crawler', 'bio_crawler', 'bio_wasp', 'bio_stalker', 'bio_spiner'], beast: ['ravager', 'ravager', 'ravager', 'gorger', 'bio_crawler'] }[fac];
    for (const kind of adds) {
      let p = null;
      for (let i = 0; i < 40 && !p; i++) {
        const x = fightRng.range(r.minX + 5, r.maxX - 5), z = fightRng.range(r.minZ + 5, r.maxZ - 5);
        if (Math.hypot(x - away.x, z - away.z) < 10 || Math.hypot(x - r.entry.x, z - r.entry.z) < 14 || inOther(r, x, z, 1) || !freeAt(r, x, z, 1.8, 0.5) || !canReach(x, z)) continue;
        p = { x, z };
      }
      for (let i = 0; i < 80 && !p; i++) { const x = r.cx + fightRng.range(-r.w / 2 + 3, r.w / 2 - 3), z = r.cz + fightRng.range(-r.d / 2 + 3, r.d / 2 - 3); if (!inOther(r, x, z, 1) && freeAt(r, x, z, 2.2, 0.5) && canReach(x, z)) p = { x, z }; }
      if (!p) p = { x: r.cx, z: r.cz };
      wave.push({ kind, x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 });
    }
    return [wave];
  }
  const used0 = [];
  // ----- campaign fights: exact head counts, composition from the difficulty (0..100) and the world's faction weights -----
  const roomDiff = (r) => diffAt(mission, r.prog), pickUnits = (n, d, small) => draftUnits(fightRng, mission, n, d, small);
  const r1 = (v) => Math.round(v * 10) / 10; let sites = 0;
  function missionWaves(r, n) {
    const d = roomDiff(r), per = 3.6 + d * 0.018, nw = Math.max(Math.ceil(n / 13), Math.min(d < 18 ? 2 : d < 60 ? 3 : 4, Math.max(1, Math.round(n / per)))), waves = [];
    for (let w = 0, left = n; w < nw; w++) { const c = w === nw - 1 ? left : Math.max(1, Math.floor(left / (nw - w))), used = []; left -= c; const site = w === 0 && c >= 4 && d >= 14 && (!sites || fightRng() < 0.4) ? SITE[fac] : null; if (site) sites++; waves.push(pickUnits(c, d).map((kind, i) => { if (site && !i) kind = site; const p = placeUnit(r, kind, w, used); return { kind, x: r1(p.x), z: r1(p.z) }; })); }
    if (d >= 55 && nw > 1 && fac === 'beast' && mission.boss !== 'titan' && fightRng() < 0.2) waves[nw - 1][0].kind = 'titan';   // rare brute, never in the opening wave
    return waves.filter((w) => w.length);
  }
  function missionBossWave(r, adds) {
    const big = (PATH_BOSS.has(r.bossKind) || ENEMY_KINDS[r.bossKind].siteBoss) && r.bossKind !== 'phantom', rad = big ? 7 : 4.5, used = [], out = [];
    let p = null; for (let i = 0; i < 200 && !p; i++) { const k = Math.sqrt(i / 200) * 0.36, a = i * 2.4, x = r.cx - (r.entry.x - r.cx) * 0.3 + Math.cos(a) * k * r.w, z = r.cz - (r.entry.z - r.cz) * 0.3 + Math.sin(a) * k * r.d; if (inRoomMargin(r, x, z, rad + 2) && freeAt(r, x, z, i < 120 ? rad : rad * 0.6, 0.5)) p = { x, z }; }
    if (!p) p = { x: r.cx, z: r.cz };
    out.push({ kind: r.bossKind, x: r1(p.x), z: r1(p.z), opts: { stage: r.bossStage } }); used.push(p);
    const turrets = Math.min(3, r.bossKind === 'phantom' ? Math.ceil(adds * 0.4) : Math.floor(adds * 0.25)), kinds = pickUnits(adds - turrets, roomDiff(r), true).map((k) => (ENEMY_KINDS[k].fixed ? { machine: 'trooper', ascendant: 'acolyte', bioid: 'bio_crawler', beast: 'ravager' }[fac] : k));
    for (let i = 0; i < turrets; i++) kinds.unshift(fightRng.pick(GUNS[fac]));
    for (const kind of kinds) { const q = placeUnit(r, kind, 1, used); out.push({ kind, x: r1(q.x), z: r1(q.z) }); }
    return [out];
  }
  // foes that walk: the nearest thing in cost to stand in for a gun or a mech that is not wanted
  const WALKERS = { machine: [['drone', 0], ['scout', 1], ['charger', 1], ['furnace', 2], ['siegetank', 2]], ascendant: [['acolyte', 0], ['seer', 2]], bioid: [['bio_crawler', 0], ['bio_bloater', 1], ['bio_wasp', 1], ['bio_burrower', 2]], beast: [['ravager', 0]] };
  function walker(kind, eff) { const c = ENEMY_KINDS[kind].cost, L = WALKERS[ENEMY_KINDS[kind].faction || 'machine'].filter((x) => x[1] <= eff && x[0] !== 'seer'); let b = L[0][0], bd = 1e9; for (const [k] of L) { const q = Math.abs(ENEMY_KINDS[k].cost - c) + fightRng() * 0.8; if (q < bd) { bd = q; b = k; } } return b; }
  // guns belong to the room, not to a wave: every one it will ever have comes in a single set. up = standing there already, rise = when you enter, trap = a while into the fight
  function settleGuns(r, eff) {
    const W = r.fight.waves, line = !!(mission && mission.force && mission.force.w.includes('turret')); let room = Math.max(2, Math.min(5, 1 + Math.round(r.w * r.d / 1500))) + (line ? 1 : 0);
    W.forEach((wave, i) => { for (let j = wave.length - 1; j >= 0; j--) { const u = wave[j]; if (!isGun(u.kind)) continue; if (room <= 0) { u.kind = walker(u.kind, eff); continue; } room--; if (!i) continue;
      const s = W[0].find((q) => !ENEMY_KINDS[q.kind].fixed && !q.opts); if (s) { const k = s.kind, x = s.x, z = s.z; s.kind = u.kind; s.x = u.x; s.z = u.z; u.kind = k; u.x = x; u.z = z; } else { wave.splice(j, 1); W[0].push(u); } } });
    r.fight.waves = W.filter((w) => w.length); const q = fightRng(); r.fight.guns = q < 0.36 ? 'up' : q < 0.7 ? 'rise' : 'trap';
  }
  // put exactly the mechs on the map that the star map promised. Each takes the place of an ordinary foe, and its escort gets lighter to make up for it
  const mechPool = (c) => { const f = fac === 'beast' ? 'bioid' : fac; return Object.keys(MECH_WT).filter((k) => MECH_WT[k] === c && ENEMY_KINDS[k].faction === f); };
  function putMech(W, u, c, eff) { u.kind = fightRng.pick(mechPool(c)); const o = W.filter((q) => q !== u && !q.opts && !MECH_WT[q.kind] && !ENEMY_KINDS[q.kind].fixed && !ENEMY_KINDS[q.kind].site && ENEMY_KINDS[q.kind].cost > 2).sort((a, b) => ENEMY_KINDS[b.kind].cost - ENEMY_KINDS[a.kind].cost); for (const q of o.slice(0, c)) { q.kind = WALKERS[fac][0][0]; q.lite = true; } }
  function matchRoster(want) {
    const eff = effOf(mission.difficulty), used = new Map(), all = [], first = Math.min(...rooms.filter((r) => r.type === 'combat').map((r) => r.prog)); for (const r of rooms) if (r.fight) r.fight.waves.forEach((W, i) => { for (const u of W) if (!u.opts && !u.guard && !ENEMY_KINDS[u.kind].site && u.kind !== r.bossKind) all.push({ u, r, W, at: r.prog + i * 0.08 + fightRng() * 0.7 - (r.prog <= first ? 1 : 0) - (r.type === 'boss' ? 0.6 : 0) - (ENEMY_KINDS[u.kind].fixed ? 50 : 0) }); });   // a gun only gives up its place when there is nobody else
    for (const c of [3, 2, 1]) for (let n = want[c - 1]; n > 0; n--) {   // usually one to a room; on harder sites two sometimes stand together
      const pair = mission.difficulty >= 30 && fightRng() < 0.3, free = all.filter((q) => !MECH_WT[q.u.kind]), mark = (q) => q.at + (q.u.lite ? -0.3 : 0) + (used.get(q.r) ? (pair && used.get(q.r) < 2 ? 2 : -3 * used.get(q.r)) : 0) + (c === 3 ? q.r.prog * 0.5 : 0); if (!free.length) break;
      let b = free[0], bm = -1e9; for (const q of free) { const v = mark(q); if (v > bm) { bm = v; b = q; } } used.set(b.r, (used.get(b.r) || 0) + 1); putMech(b.W, b.u, c, eff);
    }
  }
  // fortress rooms: the waves are written down (fortress.js); only the exact spots are found here
  function fortWaves(r) {
    const X = r.w >= r.d, L = X ? r.w : r.d, D = X ? r.d : r.w, far = (X ? r.entry.x > r.cx : r.entry.z > r.cz) ? -1 : 1, lines = [];
    const inLine = (k, n) => {   // a gun line faces the way in from the far end, evenly spread
      const v = (k - (n - 1) / 2) * (D - 12) / Math.max(1, n), u = far * (L / 2 - 7 - (k % 2) * 7); for (let i = 0; i < 60; i++) { const q = Math.sqrt(i / 60) * 11, a = i * 2.4, uu = u + Math.cos(a) * q, vv = v + Math.sin(a) * q, x = r.cx + (X ? uu : vv), z = r.cz + (X ? vv : uu); if (inRoomMargin(r, x, z, 3) && freeAt(r, x, z, 1.8, 0.5) && canReach(x, z) && !lines.some((p) => Math.hypot(p.x - x, p.z - z) < 5)) { const p = { x, z }; lines.push(p); return p; } } return null;
    };
    const waves = r.fort.w.map((s, w) => { const used = lines.slice(), U = parseWave(s), guns = U.filter((u) => isGun(u.kind)); if (r.type === 'boss') return U;
      return U.map((u) => { const p = (r.fort.line && isGun(u.kind) && inLine(guns.indexOf(u), guns.length)) || placeUnit(r, u.kind, w, used); used.push(p); const o = { kind: u.kind, x: r1(p.x), z: r1(p.z) }; if (u.champ) o.opts = { champ: u.champ, hpMul: 2.8, dmgMul: 1.2, name: u.name }; return o; }); });
    if (r.type !== 'boss') return waves; const out = missionBossWave(r, 0)[0], used = [{ x: out[0].x, z: out[0].z }]; for (const u of waves[0].slice(1)) { const p = placeUnit(r, u.kind, 1, used); out.push({ kind: u.kind, x: r1(p.x), z: r1(p.z) }); } return [out];
  }
  if (mission && mission.fort) { for (const r of rooms) if (r.fort.w) r.fight = { waves: fortWaves(r), wave: 0, guns: r.fort.g || 'up' }; }
  else if (mission) {
    const bs = rooms.filter((r) => r.type === 'boss'), cs = rooms.filter((r) => r.type === 'combat'), P = missionPlaced(mission);
    let left = P - bs.length;
    const each = bs.length ? (cs.length ? Math.min(mission.actBoss ? 8 : 5, Math.max(1, Math.round(P * (bs.length > 1 ? 0.13 : 0.17))), Math.max(0, Math.floor((left - cs.length * 2) / bs.length))) : 0) : 0;
    const share = bs.map(() => each); left -= each * bs.length; if (!cs.length) for (let i = 0; left > 0; i++, left--) share[i % share.length]++;
    bs.forEach((r, i) => { r.fight = { waves: missionBossWave(r, share[i]), wave: 0 }; });
    // small guards come out of the same head count, so the star map stays right. Every fight room keeps at least three
    if (cs.length) { const L = guardRooms(Math.max(0, Math.min(Math.ceil(rooms.length * 0.35), Math.floor((left - cs.length * 3) / 2)))); let spare = left - cs.length * 3; for (const r of L) { const n = Math.min(spare, 2 + Math.floor(endRng() * 3)); if (n < 2) break; spare -= n; left -= n; setGuard(r, pickUnits(n, Math.min(45, roomDiff(r) * 0.7), true), effOf(roomDiff(r) * 0.7)); } }
    // the rest by room size, a little heavier toward the end
    const w = cs.map((r) => (0.7 + 0.6 * r.prog) * Math.sqrt(r.w * r.d) * (0.88 + fightRng() * 0.24)), tot = w.reduce((a, b) => a + b, 0), n = w.map((v) => Math.max(1, Math.floor(v / tot * left)));
    let rest = left - n.reduce((a, b) => a + b, 0); for (let i = cs.length - 1; rest && cs.length; i = (i + cs.length - 1) % cs.length) { if (rest > 0) { n[i]++; rest--; } else if (n[i] > 1) { n[i]--; rest++; } else if (n.every((v) => v <= 1)) break; }
    cs.forEach((r, i) => { r.fight = { waves: missionWaves(r, n[i]), wave: 0 }; });
    for (const r of cs) settleGuns(r, effOf(roomDiff(r))); matchRoster(mission.roster || mechRoster(mission));
    // champions: one in the last wave of a few rooms, never the first
    if (mission.difficulty >= 9) { const D = mission.difficulty, want = D < 30 ? 1 : D < 62 ? 2 : 3, late = cs.slice(1).sort((a, b) => b.prog - a.prog); let left = want; for (let i = 0; i < late.length && left; i++) if (late.length - i <= left || fightRng() < 0.5) { const W = late[i].fight.waves; if (crown(W[W.length - 1], fightRng)) left--; } }
  } else for (const r of rooms) {
    if (r.type === 'combat') { r.fight = { waves: genWaves(r), wave: 0 }; settleGuns(r, r.depth + spec.effOff); }
    else if (r.type === 'boss') r.fight = { waves: genBossWave(r), wave: 0 };
  }
  if (!mission) for (const r of guardRooms(Math.ceil(rooms.length * 0.3))) {
    const eff = Math.max(0, r.depth + spec.effOff), K = Object.keys(ENEMY_KINDS).filter((k) => { const e = ENEMY_KINDS[k]; return e.faction === fac && !e.fixed && !e.site && e.cost <= 3 && e.minDepth <= eff && !(MECH_WT[k] > 1); });
    if (K.length) setGuard(r, Array.from({ length: 2 + Math.floor(endRng() * 3) }, () => endRng.pick(K)), eff);
  }
  if (!mission) for (const r of rooms) if (r.type === 'combat' && r.depth >= 2 && fightRng() < 0.3) { const W = r.fight.waves[r.fight.waves.length - 1], u = W.find((q) => !q.opts && !ENEMY_KINDS[q.kind].fixed && !ENEMY_KINDS[q.kind].site); if (u) putMech(W, u, Math.min(3, 1 + Math.floor(fightRng() * Math.min(3, r.depth / 2 + spec.effOff * 0.3))), 0); }   // now and then a room outside the campaign holds one too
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
    node.rig = new BayRig(node, grp, litMat, { mats, geoms });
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
    const ring = new THREE.Mesh(ringGeo, padRing2); ring.position.y = 0.175; grp.add(ring);
    const disc = new THREE.Mesh(discGeo, padDiscMat); disc.position.y = 0.16; grp.add(disc);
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
    if (r.type === 'rest' || r.end === 'bay') {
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
  // the one crate that may stand by a pad
  for (const r of rooms) if (r.end === 'loot') { let sp = null; for (let i = 0; i < 60 && !sp; i++) { const q = findSpot(r, 2, 4, placeRng, 1); if (canReach(q.x, q.z) && freeAt(r, q.x, q.z, 2, 0)) sp = q; } if (sp) addLoot(r, 'crate', sp.x, sp.z); }
  // extra repair stations in loot rooms to reach ~1 per 4.5 rooms
  for (const r of rooms.filter((x) => x.type === 'loot' && !x.vault && !mission)) {
    if (repairCount >= repairTarget) break;
    const sp = findSpot(r, 2.6, 5, placeRng, 2); addRepair(r, sp.x, sp.z); repairCount++;
  }

  // campaign maps: quiet rooms first, then fight rooms late on the path (so there is a bay before a boss)
  if (mission && !mission.fort) {
    const order = rooms.filter((r) => (r.type === 'empty' && !r.quiet) || r.type === 'combat').sort((a, b) => (a.type === 'empty' ? 0 : 1) - (b.type === 'empty' ? 0 : 1) || b.prog - a.prog);
    for (const r of order) { if (repairCount >= repairTarget) break; const sp = findSpot(r, 2.6, 5, placeRng, 2); if (!freeAt(r, sp.x, sp.z, 2.4, 0)) continue; addRepair(r, sp.x, sp.z); repairCount++; }
  }
  if (strict) {   // rules the player relies on: reroll the map if one is broken
    if (!exitPads.length || (!lootNodes.length && !(mission && mission.boss)) || lootNodes.some((n) => !rooms[n.roomId].end && !lootOk(rooms[n.roomId], n.x, n.z))) return null;
    if (Math.hypot(exitPads[0].x - spawn.x, exitPads[0].z - spawn.z) < 70) return null;
    if (mission && !mission.fort && placed !== missionPlaced(mission)) return null;
    if (!allReachable()) return null;
  }
  // can a wide mech walk from the start to every pad and every important find? (coarse flood fill; breakable cover counts as blocked)
  function floodMap() {
    const S = 2, W = Math.ceil((bounds.maxX - bounds.minX) / S) + 1, H = Math.ceil((bounds.maxZ - bounds.minZ) / S) + 1, seen = new Uint8Array(W * H), ix = (x) => Math.round((x - bounds.minX) / S), iz = (z) => Math.round((z - bounds.minZ) / S);
    const open = (x, z) => clearAt(x, z) > 1.8 && pointFree(x, z, 1.8);
    const q = [iz(spawn.z) * W + ix(spawn.x)]; seen[q[0]] = 1;
    while (q.length) { const c = q.pop(), x = c % W, z = (c / W) | 0; for (let k = 0; k < 4; k++) { const nx = x + (k === 0 ? 1 : k === 1 ? -1 : 0), nz = z + (k === 2 ? 1 : k === 3 ? -1 : 0), j = nz * W + nx; if (nx < 0 || nz < 0 || nx >= W || nz >= H || seen[j]) continue; if (open(bounds.minX + nx * S, bounds.minZ + nz * S)) { seen[j] = 1; q.push(j); } else seen[j] = 2; } }
    reachNear = (n, rad) => { const k = Math.ceil(rad / S), cx = ix(n.x), cz = iz(n.z); for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) { const x = cx + i, z = cz + j; if (x < 0 || z < 0 || x >= W || z >= H || seen[z * W + x] !== 1) continue; if (Math.hypot(bounds.minX + x * S - n.x, bounds.minZ + z * S - n.z) <= rad) return true; } return false; };
  }
  function allReachable() {
    if (!reachNear) floodMap(); const near = reachNear;
    return exitPads.every((p) => near(p, 2)) && lootNodes.every((n) => near(n, 3.3)) && fuelNodes.every((n) => near(n, 3.3)) && (!mechPort || near(mechPort, 3)) && repairNodes.every((n) => near(n, 2)) && rooms.every((r) => near({ x: r.cx, z: r.cz }, Math.max(r.w, r.d) * 0.45) && r.doors.every((d) => near({ x: d.x + d.nx * 4, z: d.z + d.nz * 4 }, 3.5)));
  }

  // ----- scene atmosphere -----
  const prevFog = scene.fog, prevBg = scene.background;
  scene.background = new THREE.Color(0);   // unknown ground is plain darkness
  scene.fog = new THREE.Fog(theme.fog, look ? look.fog[0] : 70, look ? look.fog[1] : 210);
  const lights = [];
  const dark = mission && mission.cond && mission.cond.id === 'blackout' ? 0.3 : 1;
  const hemi = new THREE.HemisphereLight(new THREE.Color(theme.light).lerp(new THREE.Color(0xffffff), 0.5), new THREE.Color(theme.fog).lerp(new THREE.Color(theme.wall), 0.4), (look ? look.hemi : 1.25) * dark); scene.add(hemi); lights.push(hemi);
  const sun = new THREE.DirectionalLight(look ? look.sun : 0xffffff, (look ? 0.7 : 0.55) * (dark < 1 ? 0.12 : 1)); sun.position.set(-0.4, 1, 0.6); scene.add(sun); lights.push(sun);
  const pl0 = new THREE.PointLight(theme.light, 1.8, 60, 1.5); pl0.position.set(0, 9, 0); scene.add(pl0); lights.push(pl0);
  const pl1 = new THREE.PointLight(theme.trim, 1.1, 110, 1.2); pl1.position.set(0, 12, 0); scene.add(pl1); lights.push(pl1);

  // station: void star field + floating debris
  const gapOf = (x, z) => -sdf(x, z) + Math.hypot(Math.max(bounds.minX - x, 0, x - bounds.maxX), Math.max(bounds.minZ - z, 0, z - bounds.maxZ));
  let stars = null; const debris = [];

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
      const x = lootRng.range(bounds.minX - 60, bounds.maxX + 60), z = lootRng.range(bounds.minZ - 60, bounds.maxZ + 60), q = lootRng(), sz = 1 + q * q * (skin === 'asteroid' ? 11 : 5); const d = gapOf(x, z); if (d < sz * 1.3 + 4) continue;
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
    if (!s.soft) { bucketOf(s, (b) => { const i = b.indexOf(s); if (i >= 0) b.splice(i, 1); }); navDirty(s); }
    if (s.cls === OPQ && !s.soft) sight.gone(s); pending.push({ x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2, cls: s.cls, kind: s.kind, size: s.size, y: s.y, soft: !!s.soft, blast: s.blast });
    wipe(s);
  }

  const sight = new Sight(bounds, sdf, solids.filter((s) => s.cls === OPQ), nearS), plan = new Schematic(rooms, links, baseSeed, { uSeen: sight.u.uSeen, uSeenO: sight.u.uSeenO, uTime: LEVEL_FX.uTime, uPlayer: LEVEL_FX.uPlayer });
  for (const o of root.children) if (!o.material.transparent) o.renderOrder = -2;   // level, then the plan, then everything that moves
  for (const g of [root, dyn]) g.traverse((o) => { if (o.material) patchSeen(o.material, sight.u, o === stars || o === moon || o === rocks); }); for (const m of mats) if (!m.isTexture) patchSeen(m, sight.u, false);
  root.add(plan.mesh);
  const dungeon = {
    sight, plan, seen: (x, z) => sight.seen(x, z), revealAll() { sight.revealAll(); plan.hide(); for (const r of rooms) r.explored = true; for (const f of floors) f.explored = true; },
    def, rooms, floors, spawn, exitPads, lootNodes, repairNodes, fuelNodes, mechPort, placed, env: mission ? skin : null,
    fightsTotal: def.fights, fightsCleared: 0, bounds, doors, corridors,
    roomFor, walkable(x, z, m) { return clearAt(x, z) > (m || 0) && pointFree(x, z, m || 0); },   // on open ground, clear of walls, pits and props by m
    hazards: decor.hazards, cond: mission && mission.cond ? mission.cond.id : null, arch: archId, faction: fac, loops: field.loops, pits: field.pits, clearance: clearAt, trample: breakSoft,
    // a point on this room's wall facing inward (things that burst through it)
    wallPoint(r, rnd = Math.random) { const W = r.wallPts; for (let i = 0; i < 12 && W && W.length; i++) { const p = W[Math.floor(rnd() * W.length)]; if (!p.inner && clearAt(p.x + p.nx * 9, p.z + p.nz * 9) > 3) return { x: p.x + p.nx * 5, z: p.z + p.nz * 5, yaw: Math.atan2(p.nx, p.nz) }; } return null; },
    getRoomAt: roomAt, solids, CLS: { OPQ, GLS, GRT, LOW, VEIL },

    update(dt, playerPos, view = playerPos, eye) {
      time += dt; events.length = 0; sight.update(dt, playerPos.x, playerPos.z, view.x, view.z, eye);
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
        if (!fr.started && !fr.cleared && inRoomMargin(fr, px, pz, 4)) { fr.started = true; events.push({ type: 'fightStart', room: fr }); }
      }
      // exploration
      for (let i = 0; i < floors.length; i++) {
        const f = floors[i]; if (f.explored) { continue; }
        const dx = Math.max(f.minX - px, 0, px - f.maxX), dz = Math.max(f.minZ - pz, 0, pz - f.maxZ);
        if (dx * dx + dz * dz <= 196) { f.explored = true; if (f.roomId >= 0) rooms[f.roomId].explored = true; }
      }
      dungeon.trample(px, pz, 1.9); plan.update(dt, curRoom);
      // lights
      pl0.position.set(px, 9, pz);
      { const a = dustG.attributes.position.array; for (let i = 0; i < DN; i++) { const k = i * 3; a[k] += dt * (wind + (i % 5) * 0.5); a[k + 1] += Math.sin(time * 0.8 + i) * dt * 0.4 - sink * dt; if (a[k + 1] < 0.2) a[k + 1] += 12; if (a[k] > px + 65) a[k] -= 130; else if (a[k] < px - 65) a[k] += 130; if (a[k + 2] > pz + 50) a[k + 2] -= 100; else if (a[k + 2] < pz - 50) a[k + 2] += 100; } dustG.attributes.position.needsUpdate = true; }
      if (r) {
        pl1.position.set(r.cx, 12, r.cz); pl1.intensity = (1.1 + 0.15 * Math.sin(time * 1.7)) * (r.type === 'combat' && !r.cleared ? 1.15 + 0.25 * Math.sin(time * 3.1) : 1);
        _mood.setHex(r.type === 'combat' && r.cleared ? 0x40d080 : r.type === 'combat' || r.type === 'empty' ? ACCENT[fac] : (MOOD[r.type] || theme.trim));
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
        let sp = null; for (let t = 0; t < 80 && !(sp && lootOk(home, sp.x, sp.z) && (t > 60 || pointFree(sp.x, sp.z, 2.4)) && canReach(sp.x, sp.z)); t++) sp = findSpot(home, 2.2, 5, placeRng, 1.5, home.lootAt || { x: home.cx, z: home.cz }, 5 + t * 0.2);   // beside the wreck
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

    // the first low thing a body is pushing into that feet can break, and breaking it (nothing goes off: it is ground into the floor)
    bump(x, z, r) {
      for (let ix = bx(x - r); ix <= bx(x + r); ix++) for (let iz = bz(z - r); iz <= bz(z + r); iz++) for (const s of buckets[iz * nbx + ix]) if (s.destructible && !s.dead && s.cls === LOW && SMASH[s.kind] && nearS(s, x, z, r)) return s;
      return null;
    },
    touch(x, z, r) { for (let ix = bx(x - r); ix <= bx(x + r); ix++) for (let iz = bz(z - r); iz <= bz(z + r); iz++) for (const s of buckets[iz * nbx + ix]) if (!s.dead && !s.soft && nearS(s, x, z, r)) return s; return null; },   // what is being leaned on; null = the wall itself
    padBeam(k) { padBeaconMat.opacity = 0.35 * k; },
    hardness: (s) => SMASH[s.kind], crush(s) { s.blast = null; destroySolid(s); },
    // Keep a whole hull off walls and props where there is room for it; in a tight gap it may squeeze down to its hard radius. Eased by `step` metres a frame. Returns the size it has here
    hull(pos, radius, body, step) {
      const R = Math.max(radius, Math.min(body, roomFor(pos.x, pos.z))); if (R <= radius + 0.02) return radius;
      hp.x = pos.x; hp.z = pos.z; this.collide(hp, R, Math.max(radius, R - 0.45), radius); const dx = hp.x - pos.x, dz = hp.z - pos.z, l = Math.hypot(dx, dz); if (l > 1e-5) { const k = Math.min(1, step / l); pos.x += dx * k; pos.z += dz * k; }
      return R;
    },
    // is (nx, nz), the way something was just pushed, away from a pit? A rim only stops feet: there is nothing there to crash into
    pitEdge(x, z, r, nx, nz) { const d = pdf(x, z); if (d > r + 0.25 || d > sdf(x, z)) return false; const e = 0.6, gx = pdf(x + e, z) - pdf(x - e, z), gz = pdf(x, z + e) - pdf(x, z - e), l = Math.hypot(gx, gz) || 1; return (gx * nx + gz * nz) / l > 0.5; },
    collide(pos, radius, propR = radius, pitR = radius) {   // pitR: how near a pit the middle may come; a hull can lean out over one
      for (let pass = 0; pass < 3; pass++) {
        for (let k = 0; k < 3; k++) {   // walls and pit edges: slide back along the slope of the distance field
          const dw = sdf(pos.x, pos.z) - radius, dp = pdf(pos.x, pos.z) - pitR, d = Math.min(dw, dp); if (d >= 0) break; const e = 0.6, F = dp < dw ? pdf : sdf;
          let gx = F(pos.x + e, pos.z) - F(pos.x - e, pos.z), gz = F(pos.x, pos.z + e) - F(pos.x, pos.z - e); const l = Math.hypot(gx, gz); if (l < 1e-5) { gx = 1; gz = 0; } else { gx /= l; gz /= l; }
          const p = Math.min(-d, 3); pos.x += gx * p; pos.z += gz * p;
        }
        const x = pos.x, z = pos.z;
        const ix0 = bx(x - propR), ix1 = bx(x + propR), iz0 = bz(z - propR), iz1 = bz(z + propR);
        let moved = false;
        for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
          const b = buckets[iz * nbx + ix];
          for (let k = 0; k < b.length; k++) { if (push(pos, propR, b[k])) moved = true; }
        }
        if (!moved) break;
      }
    },

    los(x1, z1, x2, z2) { // enemy sight test: only OPAQUE obstructions block
      if (traceWall(x1, z1, x2, z2) < 1) return false;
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
    shotBlock(x1, z1, x2, z2, out, strict) {
      const stamp = ++stampCounter;
      const tw = traceWall(x1, z1, x2, z2, strict); let tStop = tw < 1 ? tw : 2, np = 0, stopS = tw < 1 ? WALLHIT : null;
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
      let mult = 1, pid = -1, pt = 2, fs = stopS, ft = stopS ? tStop : 2; out.veil = null;
      if (stopS) { out.mult = 0; out.x = x1 + (x2 - x1) * tStop; out.z = z1 + (z2 - z1) * tStop; } else { out.x = x2; out.z = z2; }
      for (let k = 0; k < np; k++) {
        if (partT[k] >= tStop) continue;
        if (partS[k].cls === VEIL) { if (!out.veil) { out.veil = partS[k]; out.vx = x1 + (x2 - x1) * partT[k]; out.vz = z1 + (z2 - z1) * partT[k]; } continue; }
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
      breakSoft(x, z, r * 0.8); const stamp = ++stampCounter; cand.length = 0;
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

    // Next point to steer toward when travelling (x,z) -> (tx,tz). Writes/returns out {x,z}.
    nextWaypoint(x, z, tx, tz, out) { return navStep(x, z, tx, tz, out); },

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
      scene.remove(root); scene.remove(dyn); sight.dispose(); plan.dispose();
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const g of geoms) g.dispose();
      for (const m of mats) m.dispose(); swayMat.dispose(); poolMat.dispose();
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
  function distS(s, x, z) { const o = s.ob; if (!o) return Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.z0 - z, 0, z - s.z1)); const dx = x - o.cx, dz = z - o.cz; return Math.hypot(Math.max(0, Math.abs(dx * o.ax + dz * o.az) - o.hl), Math.max(0, Math.abs(-dx * o.az + dz * o.ax) - o.hw)); }
  const WALLHIT = { id: -1, destructible: false, cls: OPQ };
  // how far (0..1) a straight line gets before it meets a wall; 2 = all the way. Pits do not stop shots.
  // A line may start grazing a wall (first half metre is forgiven), except for a shot in flight (strict): it is traced a frame at a time, often in steps shorter than that
  function traceWall(x1, z1, x2, z2, strict) {
    const L = Math.hypot(x2 - x1, z2 - z1); if (L < 1e-6) return 2; const ux = (x2 - x1) / L, uz = (z2 - z1) / L; let t = 0;
    for (let i = 0; i < 260 && t < L; i++) { const d = sdf(x1 + ux * t, z1 + uz * t); if (d < 0.06) { if (t < 0.5 && !strict) { t += 0.3; continue; } return t / L; } t += Math.max(0.22, d * 0.8); }
    return strict && sdf(x2, z2) < 0.06 ? 0.999 : 2;
  }
  const partT = new Float64Array(PARTIAL_MAX), partS = new Array(PARTIAL_MAX).fill(null);

  // ---- routing: distance maps on a 2 m grid, grown outward from the target only as far as somebody needs, shared by everyone who wants the same spot
  const NS = 2, NW = Math.ceil((bounds.maxX - bounds.minX) / NS) + 2, NH = Math.ceil((bounds.maxZ - bounds.minZ) / NS) + 2, navCost = new Uint8Array(NW * NH);   // 0 closed, else 10 = clear .. 30 = tight
  const navXZ = (i) => [bounds.minX + (i % NW) * NS, bounds.minZ + ((i / NW) | 0) * NS], navAt = (x, z) => Math.max(0, Math.min(NW - 1, Math.round((x - bounds.minX) / NS))) + NW * Math.max(0, Math.min(NH - 1, Math.round((z - bounds.minZ) / NS)));
  const navCell = (i) => { const [x, z] = navXZ(i), c = clearAt(x, z); navCost[i] = c < 1.55 || !pointFree(x, z, 1.45) ? 0 : c < 2.1 || !pointFree(x, z, 2.1) ? 220 : c < 3 || !pointFree(x, z, 2.7) ? 26 : c < 4.4 ? 14 : 10; };
  let navOn = false; const navMaps = []; let navTick = 0;
  // only cells that connect to the landing count as places to go: a pocket behind a crate is not a destination
  let navMain = null; function navReach() { navMain = new Uint8Array(NW * NH); let c = navAt(spawn.x, spawn.z); if (!navCost[c]) { let bd = 1e9; for (let i = 0; i < navCost.length; i++) if (navCost[i]) { const p = navXZ(i), q = (p[0] - spawn.x) ** 2 + (p[1] - spawn.z) ** 2; if (q < bd) { bd = q; c = i; } } } const Q = [c]; navMain[c] = 1; for (let h = 0; h < Q.length; h++) { const i = Q[h], x = i % NW; for (const e of [x ? i - 1 : -1, x < NW - 1 ? i + 1 : -1, i - NW, i + NW]) if (e >= 0 && e < navCost.length && navCost[e] && !navMain[e]) { navMain[e] = 1; Q.push(e); } } }
  function navInit() { navOn = true; for (let i = 0; i < navCost.length; i++) navCell(i); navReach(); }
  function navDirty(s) { if (!navOn) return; for (let x = s.x0 - 4; x <= s.x1 + 4; x += NS) for (let z = s.z0 - 4; z <= s.z1 + 4; z += NS) navCell(navAt(x, z)); navMaps.length = 0; navMain = null; }
  const navNear = (x, z) => { if (!navMain) navReach(); const c = navAt(x, z); if (navMain[c]) return c; let b = -1, bd = 1e9; const cx = c % NW, cz = (c / NW) | 0; for (let R = 3; R <= 21 && b < 0; R += 9) for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const u = cx + i, v = cz + j; if (u < 0 || v < 0 || u >= NW || v >= NH || !navMain[v * NW + u]) continue; const d = i * i + j * j; if (d < bd) { bd = d; b = v * NW + u; } } return b; };
  // ---- tight spots: how wide a body may be at each point (1 m grid). Every pinch between two walls, or a wall and a prop, lowers it around itself; a plain wall or an inside corner does not
  const TW = Math.ceil(bounds.maxX - bounds.minX) + 1, TH = Math.ceil(bounds.maxZ - bounds.minZ) + 1, TMAX = 5, hp = { x: 0, z: 0 }; let tight = null;
  function tightInit() {
    const C = new Float32Array(TW * TH); for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const x = bounds.minX + i, z = bounds.minZ + j, c = clearAt(x, z); C[j * TW + i] = c <= 0.5 ? c : propDist(x, z, Math.min(c, TMAX + 2)); }
    tight = new Float32Array(TW * TH).fill(TMAX * TMAX);
    for (let j = 2; j < TH - 2; j++) for (let i = 2; i < TW - 2; i++) {
      const o = j * TW + i, c = C[o]; if (c < 1 || c >= TMAX) continue; let pinch = false;
      for (const [u, v, l] of [[2, 0, 4], [0, 2, 4], [2, 2, 5.657], [2, -2, 5.657]]) { const n = v * TW + u, t = u * TW - v; if (C[o + n] < c - 0.45 * l / 4 && C[o - n] < c - 0.45 * l / 4 && Math.abs(C[o + t] - C[o - t]) / l < 0.62) { pinch = true; break; } }
      if (!pinch) continue; const w = 0.88 * c * c;
      for (let b = -7; b <= 7; b++) for (let a = -7; a <= 7; a++) { const x = i + a, z = j + b; if (x < 0 || z < 0 || x >= TW || z >= TH) continue; const q = w + 0.34 * (a * a + b * b), e = z * TW + x; if (q < tight[e]) tight[e] = q; }
    }
  }
  function roomFor(x, z) { if (!tight) tightInit(); const u = Math.max(0, Math.min(TW - 1.001, x - bounds.minX)), v = Math.max(0, Math.min(TH - 1.001, z - bounds.minZ)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * TW + i; return Math.sqrt((tight[o] * (1 - a) + tight[o + 1] * a) * (1 - b) + (tight[o + TW] * (1 - a) + tight[o + TW + 1] * a) * b); }
  const NB = [[1, 0, 10], [-1, 0, 10], [0, 1, 10], [0, -1, 10], [1, 1, 14], [1, -1, 14], [-1, 1, 14], [-1, -1, 14]];
  function navMap(goal) {
    let m = navMaps.find((q) => q.goal === goal); if (m) { m.used = ++navTick; return m; }
    if (navMaps.length >= 8) { m = navMaps.reduce((a, b) => (a.used < b.used ? a : b)); m.d.fill(0); } else { m = { d: new Uint32Array(NW * NH) }; navMaps.push(m); }
    m.goal = goal; m.used = ++navTick; m.q = [[goal]]; m.lv = 0; m.n = 1; m.d[goal] = 1; return m;   // buckets of 8
  }
  function navGrow(m, want) { let guard = 0; while (m.n > 0) { const b = m.q[m.lv]; if (!b || !b.length) { m.lv++; continue; } if (m.d[want] && (m.d[want] >> 3) < m.lv) return; if (++guard > 60000) return; const c = b.pop(); m.n--; const dc = m.d[c]; if ((dc >> 3) < m.lv) continue; const x = c % NW, z = (c / NW) | 0;
    for (const [i, j, k] of NB) { const u = x + i, v = z + j; if (u < 0 || v < 0 || u >= NW || v >= NH) continue; const e = v * NW + u, q = navCost[e]; if (!q || (i && j && (!navCost[z * NW + u] || !navCost[v * NW + x]))) continue; const d = dc + (k * q / 10 | 0); if (!m.d[e] || d < m.d[e]) { m.d[e] = d; const l = d >> 3; (m.q[l] || (m.q[l] = [])).push(e); m.n++; } } } }
  // can a walker go straight there? walls, pits and props, with elbow room
  function walkClear(x1, z1, x2, z2, m) { const L = Math.hypot(x2 - x1, z2 - z1); if (L < 0.01) return true; const ux = (x2 - x1) / L, uz = (z2 - z1) / L, ends = Math.min(m, clearAt(x1, z1), clearAt(x2, z2)) - 0.12; for (let t = 0; t < L;) { const d = clearAt(x1 + ux * t, z1 + uz * t); if (d < (t > 1.5 && L - t > 1.5 ? m : ends)) return false; t += Math.max(0.6, (d - m) * 0.9); } return !firstProp(x1, z1, x2, z2, m); }
  // wedged between two props: only a heading that never gets closer to any of them really leads out
  function propDist(x, z, m) { let b = m; for (let ix = bx(x - m); ix <= bx(x + m); ix++) for (let iz = bz(z - m); iz <= bz(z + m); iz++) for (const s of buckets[iz * nbx + ix]) { const d = distS(s, x, z); if (d < b) b = d; } return b; }
  function leaveOk(x1, z1, x2, z2) { const L = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(L / 0.6); let was = propDist(x1, z1, 2); for (let i = 1; i <= n; i++) { const d = propDist(x1 + (x2 - x1) * i / n, z1 + (z2 - z1) * i / n, 2); if (d < was - 0.12) return false; if (d > was) was = d; if (was >= 1.95) return true; } return true; }
  function navStep(x, z, tx, tz, out) {
    if (propDist(x, z, 2) > 1.92) return navWalk(x, z, tx, tz, out);
    navWalk(x, z, tx, tz, out); if (leaveOk(x, z, out.x, out.z)) return out;
    let bd = 1e9, bp = null; const g = navNear(tx, tz), m = g < 0 ? null : navMap(g); for (let r = 2; r <= 8 && !bp; r += 2) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r; if (clearAt(px, pz) < 1.9 || propDist(px, pz, 2) < 1.92 || !leaveOk(x, z, px, pz)) continue; const q = navAt(px, pz), d = m && m.d[q] ? m.d[q] : 1e8 + Math.hypot(px - tx, pz - tz); if (d < bd) { bd = d; bp = [px, pz]; } }
    if (bp) { out.x = bp[0]; out.z = bp[1]; out.wc = undefined; } return out;
  }
  function navWalk(x, z, tx, tz, out) {
    out.x = tx; out.z = tz; if (walkClear(x, z, tx, tz, 1.9)) return out; if (!navOn) navInit();
    const s = navNear(x, z), g = navNear(tx, tz); if (s < 0 || g < 0) return out; const m = navMap(g); navGrow(m, s);
    // keep heading for the last corner until it is reached: two near-equal ways round a crate must not make anyone dither
    if (out.wc !== undefined && m.d[out.wc] && m.d[s] && m.d[out.wc] < m.d[s] && Math.hypot(out.wx - x, out.wz - z) > 1.6 && Math.hypot(out.wx - x, out.wz - z) < 16 && walkClear(x, z, out.wx, out.wz, 2.05)) { out.x = out.wx; out.z = out.wz; return out; }
    let c = s; if (!m.d[c]) { let bd = 1e9; const cx = s % NW, cz = (s / NW) | 0; for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) { const u = cx + i, v = cz + j, e = v * NW + u, q = i * i + j * j; if (u >= 0 && v >= 0 && u < NW && v < NH && m.d[e] && q < bd) { bd = q; c = e; } } if (!m.d[c]) return out; const p = navXZ(c); out.x = p[0]; out.z = p[1]; return out; }
    let best = null; for (let k = 0; k < 16; k++) { const cx = c % NW, cz = (c / NW) | 0; let b = -1, bd = m.d[c]; for (const [i, j] of NB) { const u = cx + i, v = cz + j; if (u < 0 || v < 0 || u >= NW || v >= NH || (i && j && (!navCost[cz * NW + u] || !navCost[v * NW + cx]))) continue; const e = v * NW + u, d = m.d[e]; if (d && d < bd) { bd = d; b = e; } } if (b < 0) break; c = b; if (k % 2 === 1 || k < 2) { const p = navXZ(c); if (k > 1 && !walkClear(x, z, p[0], p[1], 2.05)) break; best = p; } if (c === g) break; }
    if (best) { out.x = out.wx = best[0]; out.z = out.wz = best[1]; out.wc = navAt(best[0], best[1]); } return out;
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
        { const d = Math.min(distS(s, x1, z1), distS(s, x2, z2)); if (d < m) mm = Math.max(0.3, d - 0.08); }
        const t = segS(s, x1, z1, x2, z2, mm);
        if (t >= 0 && t < bt) { bt = t; best = s; }
      }
    }
    return best;
  }
  // is the point at least m clear of every solid?
  function pointFree(x, z, m) {
    if (clearAt(x, z) < m) return false;
    for (let ix = bx(x - m); ix <= bx(x + m); ix++) for (let iz = bz(z - m); iz <= bz(z + m); iz++) {
      const b = buckets[iz * nbx + ix];
      for (let k = 0; k < b.length; k++) { const s = b[k]; if (nearS(s, x, z, m)) return false; }
    }
    return true;
  }

  if (rocks) { const od = dungeon.dispose; dungeon.dispose = () => { rocks.dispose(); od(); }; }
  // spawn: ensure it is free of props (reserved zone guarantees this)
  dungeon.seed = baseSeed;
  return dungeon;
}
