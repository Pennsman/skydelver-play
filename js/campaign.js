// Campaign: the roguelite star map. Three acts; each act is one place (planet, station, asteroid belt, twin moons...) crossed node by node.
// Pure logic + data (no three.js, no DOM). State lives in profile.camp and is saved with the roguelite profile.
import { makeRng, CHASSIS, MECH_BASE_RARITY, RARITY } from './data.js';

export const FUEL_NEED = 3;          // fuel cells to jump to the next act
export const EJECT_CHANCE = 0.10;    // chance to escape a destroyed mech (only with another mech waiting)
export const ACT_DIFF = [[0, 50], [30, 70], [60, 100]];
const ACT_COLS = [5, 6, 7];
const ACT_LEN = [[5, 8], [7, 11], [10, 16]];   // areas (rooms) per map: first column .. boss

// env: look of an act. `fac` = enemy faction weights. `sites` = node names. world.js holds the matching geometry theme under the same id.
export const ENVS = {
  dune:     { id: 'dune', name: 'KHAR SEDH', kind: 'Dune Planet', color: '#d8954a', fac: { machine: 0.6, beast: 0.28, ascendant: 0.12 }, sites: ['Sunken Caravan', 'Bonewind Canyon', 'Rusted Relay', 'Glass Flats', 'Spice Works', 'Buried Temple', 'Sandskiff Yard', 'Old Aqueduct', 'Scorpion Gate', 'Dry Citadel'] },
  station:  { id: 'station', name: 'STATION KHARON', kind: 'Derelict Space Station', color: '#8fb0c8', fac: { machine: 0.75, beast: 0.1, ascendant: 0.15 }, sites: ['Cargo Ring', 'Dead Hangar', 'Reactor Spine', 'Crew Warrens', 'Coolant Vaults', 'Docking Arm', 'Silent Foundry', 'Observation Deck', 'Med Block', 'Core Shaft'] },
  asteroid: { id: 'asteroid', name: 'THE SHATTERBELT', kind: 'Asteroid Field', color: '#a08a78', fac: { machine: 0.55, beast: 0.3, ascendant: 0.15 }, sites: ['Drill Head Nine', 'Ore Cathedral', 'Hollow Rock', 'Tether Yard', 'Smuggler Cut', 'Crystal Seam', 'Broken Hauler', 'Slag Pits', 'Gravity Well', 'Claim 77'] },
  moons:    { id: 'moons', name: 'SELKET & SERQET', kind: 'Twin Moons', color: '#b9a7e0', fac: { machine: 0.4, beast: 0.15, ascendant: 0.45 }, sites: ['Tidal Shrine', 'Mirror Crater', 'Moonbridge', 'Pale Observatory', 'Singing Halls', 'Eclipse Court', 'Ash Mare', 'Choir Vault', 'Twinrise Keep', 'Hollow Moon'] },
  ice:      { id: 'ice', name: 'VETRHEIM', kind: 'Frozen World', color: '#9fd4e6', fac: { machine: 0.6, beast: 0.3, ascendant: 0.1 }, sites: ['Frostlock Gate', 'Icebound Fleet', 'Glacier Bore', 'Whiteout Pass', 'Cryo Tombs', 'Blue Cathedral', 'Thaw Station', 'Rime Bastion', 'Frozen Dry Dock', 'Aurora Mast'] },
  hive:     { id: 'hive', name: 'MOTHER ROT', kind: 'Living World', color: '#9fc25a', fac: { machine: 0.2, beast: 0.7, ascendant: 0.1 }, sites: ['Marrow Tunnels', 'Spore Basin', 'Ribcage Hall', 'Overgrown Bunker', 'Bile Locks', 'Brood Nursery', 'Fungal Spire', 'Tooth Garden', 'Amber Pits', 'Swallowed Fort'] },
};
// features a location can have (icons/labels in the UI use these ids)
export const FEATURES = {
  depot:    { id: 'depot', name: 'Depot', desc: 'Sealed cache: Rare or better loot, guaranteed.' },
  fuel:     { id: 'fuel', name: 'Fuel', desc: `Holds one fuel cell. ${FUEL_NEED} cells let you jump to the next world.` },
  boss:     { id: 'boss', name: 'Boss', desc: 'A powerful machine guards several Rare or better drops.' },
  mechport: { id: 'mechport', name: 'Mech port', desc: 'A dormant mech you can claim and bring home.' },
  store:    { id: 'store', name: 'Store', desc: 'Buy and sell gear once the site is cleared.' },
  garage:   { id: 'garage', name: 'Garage', desc: 'Upgrade mechs and gear once the site is cleared.' },
};
// act bosses: one of each per run, in random order. enemy kinds of the same id live in bosses.js
export const ACT_BOSSES = {
  colossus: { id: 'colossus', name: 'COLOSSUS MATRYON', desc: 'A walking fortress. Something smaller is alive inside it.' },
  hivelord: { id: 'hivelord', name: 'THE CARRION CARRIER', desc: 'Launches fliers without end.' },
  phantom:  { id: 'phantom', name: 'MIRAJ THE UNSEEN', desc: 'Teleports, splits into illusions, and flees twice before its last stand.' },
};
export const SITE_BOSSES = ['boss', 'titan'];   // optional bosses (Warden Prime, Mutant Titan)

const lerp = (a, b, k) => a + (b - a) * k;
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function genAct(ai, envId, bossKind, r) {
  const env = ENVS[envId], cols = ACT_COLS[ai], LANES = 4, [dLo, dHi] = ACT_DIFF[ai], [lLo, lHi] = ACT_LEN[ai];
  const grid = new Map(), key = (c, l) => c + ':' + l, edges = new Set();
  const node = (c, l) => { let n = grid.get(key(c, l)); if (!n) grid.set(key(c, l), n = { id: `a${ai}c${c}l${l}`, col: c, lane: l, next: [], features: [] }); return n; };
  const starts = shuffle([0, 1, 2, 3], r);
  for (let p = 0; p < 5; p++) {
    let l = starts[p % 4];
    for (let c = 0; c < cols; c++) {
      const a = node(c, l); if (c === cols - 1) break;
      let opts = [l - 1, l, l + 1].filter(x => x >= 0 && x < LANES && !(x > l && edges.has(`${c}:${x}>${l}`)) && !(x < l && edges.has(`${c}:${x}>${l}`)));   // never cross an existing link
      const nl = opts[Math.floor(r() * opts.length)]; edges.add(`${c}:${l}>${nl}`);
      const b = node(c + 1, nl); if (!a.next.includes(b.id)) a.next.push(b.id); l = nl;
    }
  }
  const nodes = [...grid.values()].sort((a, b) => a.col - b.col || a.lane - b.lane), names = shuffle(env.sites.slice(), r);
  nodes.forEach((n, i) => {
    const k = n.col / cols;
    n.x = (n.col + 0.5) / (cols + 1) + (r() - 0.5) * 0.035; n.y = (n.lane + 0.5) / LANES + (r() - 0.5) * 0.09;
    n.name = names[i % names.length] + (i >= names.length ? ' II' : '');
    n.difficulty = Math.round(Math.max(dLo, Math.min(dHi - 4, lerp(dLo, dHi - 8, k) + (r() - 0.35) * 10)));
    n.length = Math.round(Math.max(lLo, Math.min(lHi, lerp(lLo, lHi - 1, k) + (r() - 0.5) * 3)));
  });
  // features: at most 2 per node, never store+garage-only clutter on the first column's danger
  const give = (f, count, ok = () => true) => { for (const n of shuffle(nodes.slice(), r)) { if (count <= 0) break; if (n.features.length < 2 && !n.features.includes(f) && ok(n)) { n.features.push(f); count--; } } };
  if (ai < 2) give('fuel', 4 + ai);
  give('mechport', ai === 0 ? 2 : 2, n => n.col >= 1);
  give('boss', 1 + ai, n => n.col >= 2);
  give('depot', 2 + ai, n => n.col >= 1);
  give('store', 2 + (ai > 0 ? 1 : 0)); give('garage', 2 + (ai > 0 ? 1 : 0), n => !n.features.includes('store'));
  if (ai < 2) {   // at least one route to the boss passes 3 fuel cells
    for (let guard = 0; guard < 8; guard++) {
      const best = new Map(), by = new Map(nodes.map(n => [n.id, n]));
      for (const n of nodes.slice().reverse()) { let b = 0, to = null; for (const id of n.next) { const q = best.get(id); if (!to || q.v > b) { b = q.v; to = id; } } best.set(n.id, { v: b + (n.features.includes('fuel') ? 1 : 0), to }); }
      const s = nodes.filter(n => n.col === 0).sort((a, b) => best.get(b.id).v - best.get(a.id).v)[0];
      if (best.get(s.id).v >= FUEL_NEED) break;
      const path = []; for (let id = s.id; id; id = best.get(id).to) path.push(by.get(id));
      const free = path.filter(n => !n.features.includes('fuel')), n = free.find(x => x.features.length < 2) || free[0];
      if (n.features.length >= 2) n.features.pop(); n.features.push('fuel');
    }
  }
  for (const n of nodes) if (n.features.includes('boss')) { n.boss = SITE_BOSSES[Math.floor(r() * SITE_BOSSES.length)]; n.difficulty = Math.min(dHi, n.difficulty + 8); }
  const boss = { id: `a${ai}boss`, col: cols, lane: 1.5, x: (cols + 0.5) / (cols + 1), y: 0.5, next: [], features: ai < 2 ? ['boss', 'fuel'] : ['boss'], boss: bossKind, actBoss: true, name: ACT_BOSSES[bossKind].name, difficulty: dHi, length: Math.max(7, lHi) };
  for (const n of nodes) if (n.col === cols - 1) n.next = [boss.id];
  nodes.push(boss);
  for (const n of nodes) {
    n.seed = Math.floor(r() * 1e9); n.done = false;
    const fights = Math.max(2, Math.round(n.length * 0.55));
    n.mechs = Math.max(6, Math.round(fights * (3 + n.difficulty * 0.07) * (0.8 + r() * 0.45) * (n.features.includes('depot') ? 1.2 : 1)));
  }
  return { env: envId, name: env.name, kind: env.kind, nodes };
}

export function newCampaign(seed = Math.floor(Math.random() * 1e9)) {
  const r = makeRng(seed), envs = shuffle(Object.keys(ENVS), r), bosses = shuffle(Object.keys(ACT_BOSSES), r);
  return { v: 1, seed, act: 0, fuel: 0, pos: null, acts: [0, 1, 2].map(i => genAct(i, envs[i], bosses[i], r)), stock: {}, lost: 0, won: false };
}
export const curAct = (c) => c.acts[c.act];
export const nodeById = (c, id) => curAct(c).nodes.find(n => n.id === id) || null;
// nodes the player may travel to now
export function reachable(c) {
  const A = curAct(c); if (c.won) return [];
  if (!c.pos) return A.nodes.filter(n => n.col === 0);
  const p = nodeById(c, c.pos); return p ? p.next.map(id => nodeById(c, id)) : [];
}
export const canJump = (c) => !c.won && c.act < 2 && c.fuel >= FUEL_NEED;
export function jump(c) { if (!canJump(c)) return false; c.fuel -= FUEL_NEED; c.act++; c.pos = null; return true; }
// services where the ship is docked: the landing port of every act has both; later sites only what the node lists
export function services(c) { const n = c.pos && nodeById(c, c.pos); return n ? { store: n.features.includes('store'), garage: n.features.includes('garage') } : { store: true, garage: true }; }
export const dockKey = (c) => c.act + ':' + (c.pos || 'port');
// a finished map: move the ship there and bank fuel
export function completeNode(c, id, fuel) {
  const n = nodeById(c, id); if (!n) return; n.done = true; c.pos = id;
  c.fuel += n.actBoss ? (c.act < 2 ? 3 : 0) : (fuel | 0);
  if (n.actBoss && c.act === 2) c.won = true;
}
export const lootTierOf = (n) => 1 + Math.round(n.difficulty / 16);
// what world.js / main.js need to build the map of a node
export function missionFor(c, id) {
  const n = nodeById(c, id), A = curAct(c), env = ENVS[A.env]; if (!n) return null;
  return { mission: true, id: n.id, name: n.name, kind: env.kind, env: env.id, fac: env.fac, act: c.act, length: n.length, mechs: n.mechs, difficulty: n.difficulty, features: n.features.slice(), boss: n.boss || null, actBoss: !!n.actBoss, seed: n.seed, lootTierBase: lootTierOf(n) };
}

// ---- mechs as loot
const PORT_ODDS = [[60, 30, 9, 1, 0], [32, 38, 22, 7, 1], [12, 32, 34, 17, 5]];
// a mech the player does not own yet, or a better version of one they do. null if nothing is left to offer
export function rollMech(profile, act, r = Math.random) {
  const own = profile.owned || [], odds = PORT_ODDS[Math.min(2, act)], opts = [];
  for (const cid of Object.keys(CHASSIS)) {
    const min = Math.max(MECH_BASE_RARITY[cid] || 0, own.includes(cid) ? (((profile.mechs || {})[cid] || {}).rarity | 0) + 1 : 0);
    for (let q = min; q < RARITY.length; q++) if (odds[q]) opts.push([cid, q, odds[q] * (own.includes(cid) ? 0.4 : 1)]);
  }
  let t = opts.reduce((a, o) => a + o[2], 0) * r(); if (!opts.length) return null;
  for (const o of opts) if ((t -= o[2]) <= 0) return { cid: o[0], rarity: o[1] };
  return { cid: opts[0][0], rarity: opts[0][1] };
}
// ---- economy
export const STORE_SIZE = 6;
export const buyPrice = (it) => Math.round((it.value || 10) * 6 / 5) * 5;
// stock is rolled once per dock and kept; roll(tier, rng, {minRarity}) = rollLoot
export function storeStock(c, roll) {
  const k = dockKey(c); if (c.stock[k]) return c.stock[k];
  const n = c.pos && nodeById(c, c.pos), tier = n ? lootTierOf(n) : 1 + Math.round(ACT_DIFF[c.act][0] / 16), r = makeRng((c.seed ^ (c.act * 7717 + (n ? n.seed : 3))) >>> 0), out = [];
  for (let i = 0; i < STORE_SIZE; i++) out.push(roll(tier + 1, r, { minRarity: i === 0 ? 2 : i < 3 ? 1 : 0 }));
  return (c.stock[k] = out);
}
