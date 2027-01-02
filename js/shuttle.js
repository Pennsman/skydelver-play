// The shuttle: what stays with you from run to run. Schematics unlock its own web of upgrades (the shuttle is the core);
// each fortress you take opens the next difficulty. Pure logic, no DOM. Saved on its own (META_KEY), so losing a run never costs any of it.
import { CHASSIS, RARITY } from './data.js';

export const META_KEY = 'skydelver.meta.v1';
export const SIZES = ['light', 'medium', 'heavy'];
// hold: tonnes it lifts (mech frames, everything mounted on them and all loose gear) and the biggest mech that fits through the door
export const HOLD = [{ cap: 56, size: 0 }, { cap: 76, size: 1 }, { cap: 100, size: 1 }, { cap: 130, size: 2 }, { cap: 165, size: 2 }, { cap: 200, size: 2 }];
// clearance: the best rarity that can turn up at all, on the ground, in stores and in mech ports
export const CLEAR = [{ rar: 1 }, { rar: 2 }, { rar: 3 }, { rar: 4 }];

const size = (n) => ['Light', 'Light, medium', 'All sizes'][n], tint = (r) => `<i style="color:${RARITY[r].color}">${RARITY[r].name}</i>`;
export const SCANS = ['Shown on the map now', 'Number of foes, name of the boss', 'Which foes you will mostly meet', 'Which mech waits in a mech port', 'What a store has on its shelves', 'Exactly which mechs you will fight'];
const CASH = [0, 100, 200, 350, 500], FIRST = ['Common', 'Uncommon', 'Rare'];
// every upgrade line: costs of its levels, and what it is worth at level n (0 = nothing bought)
export const TRACKS = {
  hold:    { name: 'Hold', ic: 'hold', cost: [8, 16, 28, 42, 60], fx: (n) => `${HOLD[n].cap} t \u00b7 ${size(HOLD[n].size)}`, what: 'How much the shuttle can lift' },
  eject:   { name: 'Escape Pods', ic: 'eject', cost: [6, 12, 20], fx: (n) => `${10 + n * 10}%`, what: 'Chance to get out of a destroyed mech while another waits' },
  shelf:   { name: 'More Shelves', ic: 'store', cost: [4, 8, 14, 22], fx: (n) => `${6 + n} items`, what: 'Items for sale in every store' },
  price:   { name: 'Better Prices', ic: 'tag', cost: [5, 10, 16, 24], fx: (n) => (n ? `\u2212${n * 5}%` : 'Full price'), what: 'What stores ask for their gear' },
  buyer:   { name: 'Good Contacts', ic: 'crown', cost: [10, 22], fx: (n) => `${1 + n} ${FIRST[2]}`, what: 'Items in every store that are Rare or better, as far as your clearance goes' },
  fresh:   { name: 'New Delivery', ic: 'depot', cost: [14], fx: (n) => (n ? 'Once per store' : 'None'), what: 'Swap a store\u2019s whole stock for new items' },
  cash:    { name: 'Starting Scrap', ic: 'scrap', cost: [3, 6, 10, 16], fx: (n) => `${CASH[n]}`, what: 'Scrap you begin every run with' },
  salv:    { name: 'Breaker\u2019s Yard', ic: 'recycle', cost: [5, 10, 18], fx: (n) => `${50 + n * 10}%`, what: 'Share of its value an item returns when scrapped' },
  field:   { name: 'Scrap Magnet', ic: 'magnet', cost: [5, 10, 16], fx: (n) => `+${n * 10}%`, what: 'Scrap found on missions' },
  sell:    { name: 'Haggling', ic: 'coins', cost: [8, 16], fx: (n) => `${100 + n * 10}%`, what: 'Share of its value an item sells for at a store' },
  scan:    { name: 'Scan Grade', ic: 'scan', cost: [4, 8, 14, 22, 34], fx: (n) => SCANS[n], what: 'What the star map tells you about a site' },
  clear:   { name: 'Clearance', ic: 'loot', cost: [15, 36, 70], fx: (n) => tint(CLEAR[n].rar), what: 'The best rarity you can find' },
  pick:    { name: 'Recruits', ic: 'mechs', cost: [5, 10], fx: (n) => `${3 + n} mechs`, what: 'Mechs to choose from when a run begins' },
  skill:   { name: 'Trained Crew', ic: 'targeting', cost: [6, 12, 20], fx: (n) => `${n} free`, what: 'Free skill unlocks for your first mech' },
  shop:    { name: 'Own Tools', ic: 'wrench', cost: [6, 12, 20], fx: (n) => (n ? `\u2212${n * 5}%` : 'Full price'), what: 'What garages ask for skills and gear upgrades' },
  kit:     { name: 'Spare Parts', ic: 'plating', cost: [6, 14], fx: (n) => `${n} part${n === 1 ? '' : 's'}`, what: 'Uncommon or better parts in the hold when a run begins' },
};
// arms of the web: the first level of the first line joins the core; everything else on the arm grows from it
const ARMS = [['hold', 'eject'], ['shelf', 'price', 'buyer>fresh'], ['cash', 'salv', 'field', 'sell'], ['scan'], ['clear'], ['pick', 'skill', 'shop', 'kit']];
export const WEB = (() => {
  const nodes = [{ id: 'core', k: 'c', x: 0, y: 0, to: [] }], by = { core: nodes[0] }, join = (a, b) => { by[a].to.push(b); by[b].to.push(a); };
  const add = (t, n, a, r, from) => { const T = TRACKS[t], o = { id: t + n, t, n, k: n === T.cost.length ? 'x' : 'n', cost: T.cost[n - 1], x: Math.round(Math.cos(a) * r), y: Math.round(Math.sin(a) * r), to: [], from }; nodes.push(o); by[o.id] = o; join(from, o.id); return o.id; };
  const wide = ARMS.map(L => (L.length > 1 ? L.length : 1.7)), step = Math.PI * 2 / wide.reduce((a, b) => a + b, 0); let a = -Math.PI / 2 - step;
  ARMS.forEach((L, i) => {
    const mid = a + wide[i] * step / 2, hub = L[0] + 1, R = 118; add(L[0], 1, mid, R, 'core');
    L.forEach((line, j) => { const th = L.length > 1 ? a + (j + 0.5) * step : mid; let from = hub, r = R + 88; for (const t of line.split('>')) for (let n = t === L[0] ? 2 : 1; n <= TRACKS[t].cost.length; n++) { from = add(t, n, th, r, from); r += 72; } }); a += wide[i] * step;
  });
  return { nodes, by, r: Math.max(...nodes.map(n => Math.hypot(n.x, n.y))), size: nodes.length - 1 };
})();

// how far a line has been unlocked
export const level = (m, t) => { let n = 0; while (m.web.includes(t + (n + 1))) n++; return n; };
const sync = (m) => { m.hold = level(m, 'hold'); m.clear = level(m, 'clear'); return m; };
export function loadMeta() {
  let m = null; try { m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) {}
  m = Object.assign({ v: 1, sch: 0, total: 0, hold: 0, clear: 0, best: 0 }, m || {});
  if (!Array.isArray(m.web)) m.web = []; for (const t of ['hold', 'clear']) for (let i = 1; i <= Math.min(TRACKS[t].cost.length, m[t] | 0); i++) m.web.push(t + i);   // the two old upgrade bars are now lines of the web
  m.web = [...new Set(m.web)].filter(id => WEB.by[id] && id !== 'core'); return sync(m);
}
export const saveMeta = (m) => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) {} };
// the nodes still missing on the way to one, nearest to the core first (the web has no loops: there is only one way)
export function wayTo(m, id) { const out = []; for (let n = WEB.by[id]; n && n.k !== 'c' && !m.web.includes(n.id); n = WEB.by[n.from]) out.unshift(n.id); return out; }
export const wayCost = (way) => way.reduce((a, id) => a + WEB.by[id].cost, 0);
export function buyUp(m, id) { const way = wayTo(m, id), c = wayCost(way); if (!way.length || m.sch < c) return false; m.sch -= c; m.web.push(...way); sync(m); saveMeta(m); return true; }

// what the lines do
const five = (v) => Math.round(v / 5) * 5;
export const perks = (m) => ({
  slots: 6 + level(m, 'shelf'), good: level(m, 'buyer'), fresh: level(m, 'fresh') > 0, scan: level(m, 'scan'), cash: CASH[level(m, 'cash')], eject: level(m, 'eject') * 0.1, picks: 3 + level(m, 'pick'), skills: level(m, 'skill'), kit: level(m, 'kit'), field: 1 + level(m, 'field') * 0.1,
  buy: (c) => five(c * (1 - level(m, 'price') * 0.05)), garage: (c) => five(c * (1 - level(m, 'shop') * 0.05)), sell: (v) => Math.round(v * (1 + level(m, 'sell') * 0.1)), scrap: (v) => Math.max(1, Math.floor(v * (5 + level(m, 'salv')) / 10)),
});

export const rarCap = (m) => CLEAR[m.clear].rar, sizeCap = (m) => HOLD[m.hold].size;
export const fits = (m, cid) => SIZES.indexOf(CHASSIS[cid].size) <= sizeCap(m);

const r1 = (v) => Math.round(v * 10) / 10;
// what the run is carrying. camp.extra = allowance for runs that began before the hold had a limit
export function cargo(m, p) {
  let mechs = 0, gear = 0; for (const c of p.owned || []) mechs += (CHASSIS[c] || {}).weight || 0; for (const it of p.stash || []) gear += it.weight || 0;
  const cap = HOLD[m.hold].cap + ((p.camp && p.camp.extra) || 0), load = r1(mechs + gear); return { load, cap, mechs: r1(mechs), gear: r1(gear), over: Math.max(0, r1(load - cap)) };
}
// schematics carried by a fallen foe. mech = 1..3 (light..heavy), rnd = 0..1
export function schemOf(diff, { mech = 0, champ = false, boss = '' }, rnd) {
  const k = 1 + (diff - 1) * 0.5, n = boss === 'fort' ? 20 : boss === 'act' ? 10 : boss ? 5 : champ ? 2 : mech && rnd < 0.45 + mech * 0.15 ? mech : 0; return n ? Math.max(1, Math.round(n * k)) : 0;
}
export const RAR_NAME = (r) => RARITY[r].name;
