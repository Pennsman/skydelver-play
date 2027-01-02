// The three fortresses a run is building up to. Every room is laid out by hand: where it hangs on the map, its floor plan, who waits in it and in which order they come,
// where the guns stand and how the traps are timed. world.js builds them (genFort), main.js runs them with the whole squad. Pure data and logic.
import { ENEMY_KINDS, MECH_WT } from './data.js';

// room: [name, grid x, grid z, index of the room it hangs off, type, extras]
//   p floor plan (carve.js) · s size [w, d] · w waves, one string each: 'kind*count', a '!trait:Name' makes it a champion · g guns: up = manned, trap = sprung a while into the fight
//   line guns drawn up along the far wall · t trap field { gap between rows, lane between traps, step = seconds from one row to the next }
export const FORTS = [
  { id: 'gallows', name: 'GALLOWS GATE', kind: 'Machine fortress', env: 'dune', faction: 'machine', arch: 'fort', boss: 'martyr', difficulty: 64, desc: 'Gun lines, flame halls and a mech garrison.',
    rooms: [
      ['LANDING GROUND', 0, 0, -1, 'start', { p: 'cell' }],
      ['OUTER YARD', 1, 0, 0, 'combat', { p: 'yard', w: ['trooper*4 scout*3 turret*2', 'charger*4 drone*5', 'heavy*1 spitter*2 trooper*3'] }],
      ['THE KILLZONE', 2, 0, 1, 'combat', { p: 'ramparts', s: [98, 56], line: 1, w: ['gatling*3 battery*1 lancer*1 turret*2 trooper*3', 'scout*5 drone*4'] }],
      ['FIELD BAY', 2, 1, 2, 'rest', { p: 'cell' }],
      ['FURNACE HALL', 3, 0, 2, 'combat', { p: 'hall', s: [84, 46], t: { gap: 12, lane: 8, step: 1.1 }, w: ['flamer*3 furnace*2 drone*4', 'furnace*2 drone*6'] }],
      ['MECH PENS', 4, 0, 4, 'combat', { p: 'bastion', w: ['mech_jackal*1 mech_hornet*1 trooper*3', 'mech_brand*1 mech_talon*1 charger*3'] }],
      ['ARMORY', 4, -1, 5, 'loot', { spec: 'depot', w: ['gatling*1 aegis*1 trooper*4'] }],
      ['MORTAR COURT', 5, 0, 5, 'combat', { p: 'keep', w: ['mortar*3 siegetank*2 trooper*4', 'carrier*2 artillery*2 scout*3', 'siegetank*1 heavy!warlord:Commandant Rusk scout*4'] }],
      ['REARM BAY', 5, 1, 7, 'rest', { p: 'cell' }],
      ['THE WARDEN', 6, 0, 7, 'boss', { w: ['boss*1 trooper*3 gatling*2 drone*4'] }],
      ['DEATH ROW', 7, 0, 9, 'combat', { p: 'gallery', s: [104, 50], line: 1, t: { gap: 14, lane: 9, step: 0.8 }, w: ['lancer*2 gatling*3 battery*1 sniper*2', 'drone*8 scout*3'] }],
      ['SUPPLY VAULT', 7, 1, 10, 'loot', { p: 'cell' }],
      ['IRON GARRISON', 8, 0, 10, 'combat', { p: 'yard', s: [100, 84], w: ['mech_mender*1 mech_anvil*1 trooper*4', 'mech_bulwark*1 mech_kestrel*1 charger*3', 'mech_bastion*1 mech_wraith*1'] }],
      ['LAST BAY', 8, -1, 12, 'rest', { p: 'cell' }],
      ['THE KEEP', 9, 0, 12, 'boss', { w: ['martyr*1 mech_talon*1 battery*1 mortar*1 trooper*4'] }],
      ['SIGNAL ROOF', 10, 0, 14, 'exit', {}],
    ] },
  { id: 'choir', name: 'THE PALE CHOIR', kind: 'Ascendant citadel', env: 'moons', faction: 'ascendant', arch: 'temple', boss: 'archon', difficulty: 86, desc: 'Storm glyphs, prism crossfire and three witnesses.',
    rooms: [
      ['MOONFALL STEPS', 0, 0, -1, 'start', { p: 'cell' }],
      ['PILGRIM COURT', 1, 0, 0, 'combat', { p: 'cross', w: ['acolyte*8 prism*2', 'asc_tempest*2 acolyte*6', 'sentinel*2 seer*1 acolyte*3'] }],
      ['HALL OF STORMS', 2, 0, 1, 'combat', { p: 'hall', s: [90, 52], t: { gap: 13, lane: 11, step: 0.9 }, w: ['prism*3 acolyte*5', 'asc_tempest*3 acolyte*4'] }],
      ['QUIET CELL', 2, -1, 2, 'rest', { p: 'cell' }],
      ['PRISM GAUNTLET', 3, 0, 2, 'combat', { p: 'hall', s: [96, 54], line: 1, w: ['prism*5 seer*1 sentinel*2', 'asc_veil*2 acolyte*8'] }],
      ['FIRST WITNESS', 4, 0, 4, 'combat', { p: 'rotunda', w: ['acolyte*5 asc_veil*1', 'asc_nova!storm:Ysolde mech_wisp*1 mech_cinder*1'] }],
      ['RELIQUARY', 4, 1, 5, 'loot', { spec: 'depot', w: ['sentinel*2 prism*2 acolyte*3'] }],
      ['THE DROWNED WELL', 5, 0, 5, 'combat', { p: 'well', s: [78, 74], w: ['asc_nova*2 acolyte*6 obelisk*1', 'asc_tempest*3 sentinel*1', 'asc_veil*3 seer*1 acolyte*5'] }],
      ['SECOND WITNESS', 6, 0, 7, 'combat', { p: 'cloister', w: ['sentinel*2 acolyte*6', 'sentinel!warded:Orsolo mech_veil*1 mech_tempest*1'] }],
      ['QUIET CELL', 6, -1, 8, 'rest', { p: 'cell' }],
      ['MECH SANCTUM', 7, 0, 8, 'combat', { p: 'cross', w: ['mech_cinder*1 mech_oracle*1 acolyte*4', 'mech_nova*1 mech_wisp*2 prism*1', 'mech_tempest*1 mech_veil*1 mech_nova*1'] }],
      ['OFFERING VAULT', 7, 1, 10, 'loot', { p: 'cell' }],
      ['WALK OF GLYPHS', 8, 0, 10, 'combat', { p: 'hall', s: [104, 50], line: 1, t: { gap: 12, lane: 10, step: 0.7 }, w: ['prism*4 asc_tempest*2 seer*1', 'asc_veil*3 acolyte*8'] }],
      ['LAST WITNESS', 9, 0, 12, 'combat', { p: 'rotunda', w: ['asc_nova*2 sentinel*2 acolyte*4', 'asc_tempest!swift:Mirelle mech_oracle*1 mech_nova*1'] }],
      ['QUIET CELL', 9, -1, 13, 'rest', { p: 'cell' }],
      ['THRONE OF THE CHOIR', 10, 0, 13, 'boss', { w: ['archon*1 mech_nova*1 sentinel*2 prism*2 acolyte*5'] }],
      ['MOON BRIDGE', 11, 0, 15, 'exit', {}],
    ] },
  { id: 'rot', name: 'THE ROT THRONE', kind: 'Living fortress', env: 'hive', faction: 'bioid', arch: 'hive', boss: 'broodmaw', difficulty: 100, desc: 'Acid lungs, endless broods and two mothers.',
    rooms: [
      ['TORN SKIN', 0, 0, -1, 'start', { p: 'cell' }],
      ['THE GULLET', 1, 0, 0, 'combat', { p: 'warren', w: ['bio_crawler*9 bio_spiner*2', 'bio_bloater*4 bio_crawler*6', 'bio_stalker*3 bio_wasp*3'] }],
      ['ACID LUNG', 2, 0, 1, 'combat', { p: 'ring', t: { gap: 12, lane: 9, step: 0.9 }, w: ['bio_spiner*3 bio_wasp*4', 'bio_wasp*4 bio_bloater*4'] }],
      ['SCAR POCKET', 2, 1, 2, 'rest', { p: 'cell' }],
      ['SPINE GARDEN', 3, 0, 2, 'combat', { p: 'cave', s: [92, 74], line: 1, w: ['bio_spiner*5 bio_burrower*2 bio_crawler*4', 'bio_stalker*4 bio_crawler*8'] }],
      ['BROOD CELLS', 4, 0, 4, 'combat', { p: 'comb', w: ['bio_nest*1 bio_crawler*8 mech_skitter*1', 'bio_hulk*2 mech_skitter*1 bio_wasp*3', 'bio_burrower*3 bio_crawler*8'] }],
      ['CYST', 4, -1, 5, 'loot', { spec: 'depot', w: ['bio_hulk*1 bio_spiner*2 bio_crawler*5'] }],
      ['RED PASTURE', 5, 0, 5, 'combat', { p: 'cave', w: ['ravager*7 gorger*2', 'brute*2 bonecaster*2 ravager*4', 'brute!burning:Old Gash gorger*2 ravager*4'] }],
      ['SCAR POCKET', 5, 1, 7, 'rest', { p: 'cell' }],
      ['THE FIRST MOTHER', 6, 0, 7, 'boss', { w: ['sandmaw*1 bio_crawler*6 bio_spiner*2'] }],
      ['MARROW MARCH', 7, 0, 9, 'combat', { p: 'canyon', t: { gap: 12, lane: 8, step: 0.7 }, w: ['bio_spiner*4 bio_stalker*3 bio_burrower*2', 'bio_bloater*6 bio_wasp*5'] }],
      ['SWOLLEN VAULT', 7, -1, 10, 'loot', { p: 'cell' }],
      ['HERD OF HORNS', 8, 0, 10, 'combat', { p: 'yard', s: [98, 84], w: ['mech_harrow*1 mech_vitriol*1 bio_crawler*6', 'mech_gorehorn*1 mech_skitter*2', 'mech_behemoth*1 mech_harrow*1 bio_hulk*1'] }],
      ['HEART VALVE', 9, 0, 12, 'combat', { p: 'ring', w: ['bio_nest*1 bio_hulk*2 bio_spiner*3', 'bio_hulk!brood:Nine-Mouths bio_burrower*3 bio_stalker*3', 'mech_vitriol*1 bio_wasp*6 bio_crawler*8'] }],
      ['SCAR POCKET', 9, 1, 13, 'rest', { p: 'cell' }],
      ['THE ROT THRONE', 10, 0, 13, 'boss', { w: ['broodmaw*1 mech_matriarch*1 bio_hulk*1 bio_spiner*2 bio_crawler*6'] }],
      ['OPEN WOUND', 11, 0, 15, 'exit', {}],
    ] },
];
export const fortFor = (diff) => FORTS[Math.max(0, Math.min(FORTS.length - 1, (diff | 0) - 1))];
// 'trooper*4 heavy!warlord:Commandant Rusk scout*3' -> [{ kind, champ?, name? } ...]
export function parseWave(s) {
  const out = []; for (const t of s.match(/[a-z_]+(?:\*\d+|![a-z]+:[A-Z][^ ]*(?: [A-Z][^ ]*)*)/g) || []) { const [kind, rest] = t.split(/[*!]/); if (!ENEMY_KINDS[kind]) throw new Error('fortress: ' + kind); if (t.includes('!')) { const [champ, name] = rest.split(':'); out.push({ kind, champ, name }); } else for (let i = +rest; i > 0; i--) out.push({ kind }); } return out;
}
export function fortRoster(F) { const n = [0, 0, 0]; for (const r of F.rooms) for (const w of r[5].w || []) for (const u of parseWave(w)) if (MECH_WT[u.kind]) n[MECH_WT[u.kind] - 1]++; return n; }
export const fortMechs = (F) => F.rooms.flatMap((r) => (r[5].w || []).flatMap(parseWave)).map((u) => u.kind).filter((k) => MECH_WT[k]).sort((a, b) => MECH_WT[b] - MECH_WT[a]);
// the rooms as a graph for the level builder. dice only choose which way the map is turned
export function genFort(F, rng, comb) {
  const N = F.rooms.length, rooms = F.rooms.map(([title, gx, gz, from, type, x], i) => ({ id: i, title, gx, gz, nbrs: [], main: gz ? -1 : gx, spec: x.spec ? [x.spec] : [], type, depth: 0, prog: Math.max(0, i) / (N - 1), plan0: x.p || null, size0: x.s || null, fort: x })), edges = [];
  F.rooms.forEach(([, , , from], i) => { if (from < 0) return; const r = rooms[i], p = rooms[from]; r.parent = from; r.depth = p.depth + 1; r.nbrs.push(from); p.nbrs.push(i); edges.push([from, i, false]); if (r.type === 'boss') { r.bossKind = parseWave(r.fort.w[0])[0].kind; r.bossStage = 0; } });
  const t = comb ? 0 : rng.int(0, 3); for (const r of rooms) { const x = r.gx, z = r.gz; if (t === 1) r.gx = -x; else if (t === 2) { r.gx = z; r.gz = x; } else if (t === 3) { r.gx = z; r.gz = -x; } }
  return { rooms, edges, loops: 0, pad: rooms[N - 1] };
}
export function fortMission(diff, seed) {
  const F = fortFor(diff); return { mission: true, fort: F, id: 'fort', name: F.name, kind: F.kind, env: F.env, faction: F.faction, arch: F.arch, fac: { machine: 0.02, beast: 0.02, bioid: 0.02, ascendant: 0.02, [F.faction]: 0.94 }, act: 3, length: F.rooms.length, mechs: 0, force: null, cond: null, difficulty: F.difficulty, features: [], boss: F.boss, actBoss: true, seed: (seed ^ (0x5f0a7 * diff)) >>> 0, lootTierBase: 4 + diff, roster: fortRoster(F) };
}
