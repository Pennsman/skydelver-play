// Campaign: the roguelite star map. Three acts; each act is one place (planet, station, asteroid belt, twin moons...) crossed node by node.
// Pure logic + data (no three.js, no DOM). State lives in profile.camp and is saved with the roguelite profile.
import { makeRng, CHASSIS, MECH_BASE_RARITY, RARITY, ENEMY_KINDS, MECH_WT } from './data.js';
import { fortMission } from './fortress.js';

export const FUEL_NEED = 3;          // fuel cells to jump to the next act
export const EJECT_CHANCE = 0.10;    // chance to escape a destroyed mech (only with another mech waiting)
export const ACT_DIFFS = [[[0, 36], [20, 54], [38, 70]], [[0, 50], [30, 70], [60, 100]], [[14, 62], [46, 84], [74, 100]]];   // per difficulty: lowest and highest site of each act
export const actDiff = (c) => ACT_DIFFS[Math.max(0, Math.min(2, (c.diff || 1) - 1))];
const ACT_COLS = [5, 6, 7];
const ACT_LEN = [[6, 9], [11, 16], [16, 23]];   // areas (rooms) per map: first column .. boss

// env: look of an act. `fac` = enemy faction weights. `sites` = node names. world.js holds the matching geometry theme under the same id.
export const ENVS = {
  dune:     { id: 'dune', name: 'KHAR SEDH', kind: 'Dune Planet', color: '#d8954a', fac: { machine: 0.56, beast: 0.24, bioid: 0.08, ascendant: 0.12 }, sites: ['Sunken Caravan', 'Bonewind Canyon', 'Rusted Relay', 'Glass Flats', 'Spice Works', 'Buried Temple', 'Sandskiff Yard', 'Old Aqueduct', 'Scorpion Gate', 'Dry Citadel'] },
  station:  { id: 'station', name: 'STATION KHARON', kind: 'Derelict Space Station', color: '#8fb0c8', fac: { machine: 0.68, beast: 0.08, bioid: 0.1, ascendant: 0.14 }, sites: ['Cargo Ring', 'Dead Hangar', 'Reactor Spine', 'Crew Warrens', 'Coolant Vaults', 'Docking Arm', 'Silent Foundry', 'Observation Deck', 'Med Block', 'Core Shaft'] },
  asteroid: { id: 'asteroid', name: 'THE SHATTERBELT', kind: 'Asteroid Field', color: '#a08a78', fac: { machine: 0.5, beast: 0.24, bioid: 0.12, ascendant: 0.14 }, sites: ['Drill Head Nine', 'Ore Cathedral', 'Hollow Rock', 'Tether Yard', 'Smuggler Cut', 'Crystal Seam', 'Broken Hauler', 'Slag Pits', 'Gravity Well', 'Claim 77'] },
  moons:    { id: 'moons', name: 'SELKET & SERQET', kind: 'Twin Moons', color: '#b9a7e0', fac: { machine: 0.37, beast: 0.11, bioid: 0.1, ascendant: 0.42 }, sites: ['Tidal Shrine', 'Mirror Crater', 'Moonbridge', 'Pale Observatory', 'Singing Halls', 'Eclipse Court', 'Ash Mare', 'Choir Vault', 'Twinrise Keep', 'Hollow Moon'] },
  ice:      { id: 'ice', name: 'VETRHEIM', kind: 'Frozen World', color: '#9fd4e6', fac: { machine: 0.55, beast: 0.22, bioid: 0.13, ascendant: 0.1 }, sites: ['Frostlock Gate', 'Icebound Fleet', 'Glacier Bore', 'Whiteout Pass', 'Cryo Tombs', 'Blue Cathedral', 'Thaw Station', 'Rime Bastion', 'Frozen Dry Dock', 'Aurora Mast'] },
  hive:     { id: 'hive', name: 'MOTHER ROT', kind: 'Living World', color: '#9fc25a', fac: { machine: 0.15, beast: 0.47, bioid: 0.3, ascendant: 0.08 }, sites: ['Marrow Tunnels', 'Spore Basin', 'Ribcage Hall', 'Overgrown Bunker', 'Bile Locks', 'Brood Nursery', 'Fungal Spire', 'Tooth Garden', 'Amber Pits', 'Swallowed Fort'] },
};
// features a location can have (icons/labels in the UI use these ids)
export const FEATURES = {
  depot:    { id: 'depot', name: 'Depot', desc: 'Sealed cache: three parts, well above the usual rarity.' },
  fuel:     { id: 'fuel', name: 'Fuel', desc: `Holds one fuel cell. ${FUEL_NEED} cells let you jump to the next world.` },
  boss:     { id: 'boss', name: 'Boss', desc: 'Guards the best parts on the site, and carries schematics.' },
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
export const SITE_BOSSES = { machine: ['boss', 'martyr'], ascendant: ['archon'], bioid: ['broodmaw'], beast: ['titan', 'sandmaw'] };   // optional bosses, by who holds the site
// each site is held by one faction; the world only decides how likely each one is
export const FAC_NAME = { machine: ['Machines', '#e8a050'], ascendant: ['Ascendants', '#c89cff'], bioid: ['Bioids', '#ff9a78'], beast: ['Mutants', '#9fd47a'] };
// deal owners across a whole act: neighbours on a route differ, and no faction holds much more than its share
function dealFacs(env, nodes, r) {
  const W = ENVS[env].fac, F = Object.keys(W), got = {}, from = {}; for (const f of F) got[f] = 0; for (const n of nodes) for (const id of n.next) (from[id] = from[id] || []).push(n);
  const tot = F.reduce((a, f) => a + W[f] + 0.16, 0), N = nodes.length;
  for (const n of nodes) {
    const near = (from[n.id] || []).map(p => p.faction).concat(nodes.filter(m => m.faction && m.col === n.col).map(m => m.faction)); let t = 0;
    const w = F.map(f => { const share = (W[f] + 0.16) / tot * N, v = Math.max(0.02, share - got[f]) * Math.pow(0.35, near.filter(x => x === f).length); t += v; return v; });
    let q = r() * t; n.faction = F[0]; for (let i = 0; i < F.length; i++) if ((q -= w[i]) <= 0) { n.faction = F[i]; break; } got[n.faction]++;
  }
}
function drawFac(env, r, not) { const W = ENVS[env].fac, k = Object.keys(W).filter(f => f !== not); let t = k.reduce((a, f) => a + W[f] + 0.12, 0) * r(); for (const f of k) if ((t -= W[f] + 0.12) <= 0) return f; return 'machine'; }

const lerp = (a, b, k) => a + (b - a) * k;
const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

function genAct(ai, envId, bossKind, r, ACT_DIFF) {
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
  dealFacs(envId, nodes, r);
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
  for (const n of nodes) if (n.features.includes('boss')) { { const L = SITE_BOSSES[n.faction]; n.boss = L[Math.floor(r() * L.length)]; } n.difficulty = Math.min(dHi, n.difficulty + 8); }
  const boss = { id: `a${ai}boss`, col: cols, lane: 1.5, x: (cols + 0.5) / (cols + 1), y: 0.5, next: [], features: ai < 2 ? ['boss', 'fuel'] : ['boss'], boss: bossKind, actBoss: true, name: ACT_BOSSES[bossKind].name, difficulty: ai ? dHi : Math.min(42, dHi), length: Math.max(7, lHi), faction: bossKind === 'phantom' ? 'ascendant' : 'machine' };
  for (const n of nodes) if (n.col === cols - 1) n.next = [boss.id];
  nodes.push(boss);
  for (const n of nodes) {
    n.seed = Math.floor(r() * 1e9); n.done = false;
    const fights = Math.max(2, Math.round(n.length * 0.55));
    n.mechs = Math.max(6, Math.round(fights * (3 + n.difficulty * 0.058) * (0.8 + r() * 0.45) * (n.features.includes('depot') ? 1.2 : 1)));
  }
  return { env: envId, name: env.name, kind: env.kind, nodes };
}

// what kind of force holds a site: w = favoured units, md = difficulty it needs, n = head count factor. Worked out from the node's seed, so old saves have them too
export const FORCES = {
  machine: [{ name: 'Swarm', md: 0, n: 1.3, w: ['drone', 'scout', 'charger'] }, { name: 'Assault company', md: 0, w: ['trooper', 'heavy', 'spitter', 'aegis'] }, { name: 'Gun line', md: 14, w: ['turret', 'gatling', 'battery', 'lancer', 'mortar', 'sniper', 'artillery'] }, { name: 'Armor column', md: 18, w: ['siegetank', 'carrier', 'scout', 'flamer', 'furnace'] }],
  ascendant: [{ name: 'Acolyte choir', md: 0, n: 1.25, w: ['acolyte', 'asc_tempest', 'seer'] }, { name: 'Stone guard', md: 20, w: ['sentinel', 'prism'] }, { name: 'Veiled hunters', md: 16, w: ['asc_veil', 'asc_nova'] }],
  bioid: [{ name: 'Crawler tide', md: 0, n: 1.35, w: ['bio_crawler', 'bio_bloater'] }, { name: 'Ambush brood', md: 16, w: ['bio_burrower', 'bio_stalker'] }, { name: 'War brood', md: 24, w: ['bio_hulk', 'bio_wasp', 'bio_spiner'] }],
  beast: [{ name: 'Hunting pack', md: 0, n: 1.2, w: ['ravager'] }, { name: 'Bone cult', md: 14, w: ['bonecaster', 'gorger'] }, { name: 'Stampede', md: 24, w: ['brute', 'ravager'] }],
};
export function forceOf(n) { if (!n.faction || n.actBoss) return null; const L = FORCES[n.faction].filter(f => f.md <= n.difficulty); return L[((n.seed >>> 4) % (L.length * 4 + 1)) >> 2] || null; }
export const mechsOf = (n) => { const f = forceOf(n); return Math.round(n.mechs * (f ? f.n || 0.88 : 1)); };

// ---- who is at a site: n kinds whose total threat follows the difficulty
const CAPS = { gatling: 3, battery: 2, flamer: 2, lancer: 2, mortar: 2, aegis: 1, siegetank: 3, carrier: 2, furnace: 3, prism: 3, seer: 2, sentinel: 3, bio_spiner: 3, bio_burrower: 2, turret: 3, heavy: 2, sniper: 2, artillery: 2, spitter: 3, charger: 4, ravager: 5, gorger: 3, bonecaster: 2, brute: 2, bio_stalker: 4, bio_hulk: 2, asc_tempest: 3, asc_veil: 2, asc_nova: 2 };
export const diffAt = (m, prog) => Math.max(0, Math.min(100, m.difficulty + (prog - 0.45) * 14));
// difficulty -> depth of the free-play dungeons (0 = first rooms, 50 = middle of the bunker, 100 = far end of the station)
export const effOf = (d) => (d < 50 ? d / 50 * 3.2 : 3.2 + (d - 50) / 50 * 5.8), maxCostOf = (d) => (d < 12 ? 3 : d < 34 ? 4 : d < 58 ? 5 : d < 72 ? 6 : 7), meanCostOf = (d) => 1.5 + d * 0.021;
export function draftUnits(fightRng, mission, n, d, small) { const FW = mission.force ? mission.force.w : null;   // n kinds whose total threat follows the difficulty
  const eff = effOf(d), mc = small ? Math.min(4, maxCostOf(d)) : maxCostOf(d), pool = Object.keys(ENEMY_KINDS).filter((k) => { const K = ENEMY_KINDS[k]; return K.cost <= mc && K.minDepth <= eff && !K.big && !K.boss; });
  const FAC = (k) => ENEMY_KINDS[k].faction || 'machine', W = mission.fac || { machine: 0.55, beast: 0.2, bioid: 0.1, ascendant: 0.15 };
  const pickFac = (not) => { let t = 0; for (const f in W) if (f !== not && pool.some((k) => FAC(k) === f)) t += W[f]; let q = fightRng() * t; for (const f in W) if (f !== not && pool.some((k) => FAC(k) === f) && (q -= W[f]) <= 0) return f; return 'machine'; };
  const dom = pickFac(null), sec = fightRng() < 0.2 + d * 0.004 ? pickFac(dom) : null, counts = {}, out = [];
  let budget = n * meanCostOf(d) * (dom === 'machine' ? 1 : 1.2) * (small ? 0.8 : 1) * (FW && !(mission.force.n > 1) ? 1.35 : 1);
  for (let i = 0; i < n; i++) {
    const left = n - i, room = budget - (left - 1), avg = Math.max(1, budget / left), want = sec && fightRng() < 0.28 ? sec : dom;
    let opts = pool.filter((k) => ENEMY_KINDS[k].cost <= Math.max(1, room) && (counts[k] || 0) < (CAPS[k] || 99) + (FW && FW.includes(k) && k !== 'seer' && k !== 'aegis' ? 1 : 0)); if (!opts.length) opts = ['drone'];
    const sub = opts.filter((k) => FAC(k) === want); if (sub.length) opts = sub;
    let tw = 0; const ws = opts.map((k) => { const x = (ENEMY_KINDS[k].cost - avg) / (FW ? 2.6 : 1.7), fav = FW && FW.includes(k), w = (0.12 + Math.exp(-x * x)) * (counts[k] ? (fav ? 1 : 0.75) : 1.25) * (ENEMY_KINDS[k].fixed ? (fav ? 0.8 : 0.45) : 1) * (FW ? (fav ? 5 : 0.4) : 1); tw += w; return w; });
    let q = fightRng() * tw, kind = opts[0]; for (let j = 0; j < opts.length; j++) if ((q -= ws[j]) <= 0) { kind = opts[j]; break; }
    counts[kind] = (counts[kind] || 0) + 1; budget -= ENEMY_KINDS[kind].cost; out.push(kind);
  }
  return out;
}
// a quarter of a site's force roams and hunts; the rest stands in its rooms
export const missionPlaced = (m) => Math.max(1, Math.round((m.mechs || 6) * 0.75));
// how many light, medium and heavy mechs are on a map. Real mechs only, like the player's: one is a duel, a few is a hard site. Fixed by the site's seed; world.js builds the level to match, and roaming parties never bring more
export function mechRoster(m) {
  const r = makeRng(((m.seed || 1) ^ 0x3c6ef35) >>> 0), d = m.difficulty, out = [0, 0, 0], n = Math.min(d < 8 ? 1 : 5, Math.max(1, Math.floor(missionPlaced(m) / 5)), Math.floor(0.55 + d * 0.034 + r() * 1.35));
  const W = [1, Math.max(0, Math.min(1.1, (d - 8) / 26)), Math.max(0, Math.min(1.1, (d - 26) / 40))], t = W[0] + W[1] + W[2];
  for (let i = 0; i < n; i++) { let q = r() * t, c = 0; while (c < 2 && (q -= W[c]) > 0) c++; out[c]++; }
  return out;
}

// which mechs those are, heaviest first. Fixed by the seed too: world.js places exactly these, and the best scan grade lists them
export function mechKinds(m) {
  const r = makeRng(((m.seed || 1) ^ 0x51c0d3) >>> 0), f = m.faction === 'beast' ? 'bioid' : m.faction, R = m.roster || mechRoster(m), out = [];
  for (const c of [3, 2, 1]) { const L = Object.keys(MECH_WT).filter((k) => MECH_WT[k] === c && ENEMY_KINDS[k].faction === f); for (let i = 0; i < R[c - 1]; i++) out.push(L[Math.floor(r() * L.length)]); } return out;
}
// the foes a site is mostly made of: a few trial drafts with the site's own rules
export function likelyFoes(m, n = 4) {
  const r = makeRng(((m.seed || 1) ^ 0x2b7e1) >>> 0), c = {}; for (let i = 0; i < 8; i++) for (const k of draftUnits(r, m, 14, diffAt(m, i / 7))) if (ENEMY_KINDS[k].faction === m.faction || (m.faction === 'machine' && !ENEMY_KINDS[k].faction)) c[k] = (c[k] || 0) + 1;
  return Object.keys(c).sort((a, b) => c[b] - c[a]).slice(0, n);
}

// conditions: something extra going on at about a third of the sites. Also worked out from the seed
export const CONDITIONS = {
  meteors:  { id: 'meteors', name: 'Meteor shower', desc: 'Rocks fall near you. They hit foes too', ic: 'meteor' },
  ionstorm: { id: 'ionstorm', name: 'Ion storm', desc: 'Lightning strikes around you', ic: 'stormbolt' },
  spores:   { id: 'spores', name: 'Spore bloom', desc: 'Acid bursts from the ground', ic: 'sporepod' },
  blackout: { id: 'blackout', name: 'Blackout', desc: 'The lights are out', ic: 'power' },
};
const COND_AT = { dune: ['ionstorm', 'blackout'], station: ['blackout', 'blackout', 'ionstorm'], asteroid: ['meteors'], moons: ['meteors', 'ionstorm'], ice: ['ionstorm', 'blackout'], hive: ['spores'] };
export function condOf(n, env) { if (n.actBoss || n.difficulty < 10) return null; const q = (n.seed >>> 9) % 100, L = COND_AT[env]; return q < 34 && L ? CONDITIONS[L[q % L.length]] : null; }

// diff 1..3: how hard the three worlds are, and which fortress waits behind them
export function newCampaign(diff = 1, seed = Math.floor(Math.random() * 1e9)) {
  const r = makeRng(seed), envs = shuffle(Object.keys(ENVS), r), bosses = shuffle(Object.keys(ACT_BOSSES), r);
  return { v: 2, hv: 1, diff, siege: false, seed, act: 0, fuel: 0, pos: null, acts: [0, 1, 2].map(i => genAct(i, envs[i], bosses[i], r, ACT_DIFFS[diff - 1] || ACT_DIFFS[0])), stock: {}, lost: 0, won: false };
}
export const curAct = (c) => { if ((c.v | 0) < 2) modernize(c); return c.acts[c.act]; };
// runs started before sites had owners: give every unfinished site one, and its new size
function modernize(c) {
  c.v = 2; const r = makeRng(c.seed + 77);
  c.acts.forEach((A, ai) => { let last = null; for (const n of A.nodes) { if (n.actBoss) { n.faction = n.boss === 'phantom' ? 'ascendant' : 'machine'; } else { n.faction = drawFac(A.env, r, last); last = n.faction; if (n.boss) { const L = SITE_BOSSES[n.faction]; n.boss = L[Math.floor(r() * L.length)]; } } if (!n.done) { const l = n.length; n.length += [1, 4, 6][ai]; n.mechs = Math.round(n.mechs * n.length / l); } } });
}
export const nodeById = (c, id) => curAct(c).nodes.find(n => n.id === id) || null;
// nodes the player may travel to now
export function reachable(c) {
  const A = curAct(c); if (c.won || c.siege) return [];
  if (!c.pos) return A.nodes.filter(n => n.col === 0);
  const p = nodeById(c, c.pos); return p ? p.next.map(id => nodeById(c, id)) : [];
}
export const canJump = (c) => !c.won && c.act < 2 && c.fuel >= FUEL_NEED;
// the act boss is down and the ship still there: it may leave at any weight, the next port has a store and a garage
export const actBossDown = (c) => { const n = c.pos && nodeById(c, c.pos); return !!(n && n.actBoss && n.done); };
export function jump(c) { if (!canJump(c)) return false; c.fuel -= FUEL_NEED; c.act++; c.pos = null; return true; }
// services where the ship is docked: the landing port of every act has both; later sites only what the node lists
export function services(c) { if (c.siege) return { store: true, garage: true }; const n = c.pos && nodeById(c, c.pos); return n ? { store: n.features.includes('store'), garage: n.features.includes('garage') } : { store: true, garage: true }; }
export const dockKey = (c) => c.act + ':' + (c.pos || 'port');
// a finished map: move the ship there and bank fuel
export function completeNode(c, id, fuel) {
  const n = nodeById(c, id); if (!n) return; n.done = true; c.pos = id;
  c.fuel += n.actBoss ? (c.act < 2 ? 3 : 0) : (fuel | 0);
  if (n.actBoss && c.act === 2) c.siege = true;   // the last world is open: the fortress is next
}
// the last chance to fill the hold: a fortress can be tried again while mechs are left
export const siegeMission = (c) => fortMission(c.diff || 1, c.seed);
export const lootTierOf = (n) => 1 + Math.round(n.difficulty / 16);
// what world.js / main.js need to build the map of a node
export function missionFor(c, id) {
  const n = nodeById(c, id), A = curAct(c), env = ENVS[A.env]; if (!n) return null;
  const m = { mission: true, id: n.id, name: n.name, kind: env.kind, env: env.id, faction: n.faction || 'machine', fac: facMix(n.faction || 'machine', env.fac), act: c.act, length: n.length, mechs: mechsOf(n), force: forceOf(n), cond: condOf(n, A.env), difficulty: n.difficulty, features: n.features.slice(), boss: n.boss || null, actBoss: !!n.actBoss, seed: n.seed, lootTierBase: lootTierOf(n) };
  m.roster = mechRoster(m); m.mechKinds = mechKinds(m); return m;
}

// mostly one faction per site, with the odd stray from whoever else lives on this world
function facMix(f, W) { const out = { machine: 0, beast: 0, bioid: 0, ascendant: 0 }; let t = 0; for (const k in W) if (k !== f) t += W[k]; for (const k in W) out[k] = k === f ? 0.9 : 0.1 * W[k] / t; return out; }

// ---- mechs as loot
const PORT_ODDS = [[60, 30, 9, 1, 0], [32, 38, 22, 7, 1], [12, 32, 34, 17, 5]];
// a mech the player does not own yet, or a better version of one they do. null if nothing is left to offer
export function rollMech(profile, act, r = Math.random, ok = () => true, maxRarity = 4) {
  const own = profile.owned || [], odds = PORT_ODDS[Math.min(2, act)], opts = [];
  for (const cid of Object.keys(CHASSIS)) {
    if (!ok(cid)) continue;   // too big for the hold
    const min = Math.max(MECH_BASE_RARITY[cid] || 0, own.includes(cid) ? (((profile.mechs || {})[cid] || {}).rarity | 0) + 1 : 0);
    for (let q = min; q <= Math.min(RARITY.length - 1, maxRarity); q++) if (odds[q]) opts.push([cid, q, odds[q] * (own.includes(cid) ? 0.4 : 1)]);
  }
  let t = opts.reduce((a, o) => a + o[2], 0) * r(); if (!opts.length) return null;
  for (const o of opts) if ((t -= o[2]) <= 0) return { cid: o[0], rarity: o[1] };
  return { cid: opts[0][0], rarity: opts[0][1] };
}
// ---- economy
export const buyPrice = (it) => Math.round((it.value || 10) * 6 / 5) * 5;
// stock is rolled once per dock and kept; roll(tier, rng, {minRarity}) = rollLoot. o = the shuttle's perks: slots, good (extra good items). look = a site the ship has not reached: only a glimpse, nothing is kept
export function storeStock(c, roll, o = { slots: 6, good: 0 }, look) {
  const k = look ? c.act + ':' + look : dockKey(c), old = c.stock[k]; if (old && old.length >= o.slots) return old;
  const at = look || c.pos, n = at && nodeById(c, at), salt = c.fresh && c.fresh[k] ? 0x3d1f : 0, tier = n ? lootTierOf(n) : 1 + Math.round(actDiff(c)[c.act][0] / 16), r = makeRng((c.seed ^ (c.act * 7717 + (n ? n.seed : 3)) ^ salt) >>> 0), out = [];
  for (let i = 0; i < o.slots; i++) out.push(roll(tier + 1, r, { minRarity: i <= o.good ? 2 : i < 3 + o.good ? 1 : 0 }));
  if (old) out.splice(0, old.length, ...old);   // shelves bought since: what was there stays
  return look ? out : (c.stock[k] = out);
}
// a new delivery: every shelf filled again, once per store
export const canRestock = (c) => !(c.fresh && c.fresh[dockKey(c)]);
export function restock(c) { if (!canRestock(c)) return false; const k = dockKey(c); (c.fresh = c.fresh || {})[k] = 1; delete c.stock[k]; return true; }
