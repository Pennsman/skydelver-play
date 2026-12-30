// The shuttle: what stays with you from run to run. Schematics pay for a bigger hold and for the clearance to use rarer parts;
// each fortress you take opens the next difficulty. Pure logic, no DOM. Saved on its own (META_KEY), so losing a run never costs any of it.
import { CHASSIS, RARITY } from './data.js';

export const META_KEY = 'skydelver.meta.v1';
export const SIZES = ['light', 'medium', 'heavy'];
// hold: tonnes it lifts (mech frames, everything mounted on them and all loose gear) and the biggest mech that fits through the door
export const HOLD = [{ cap: 56, size: 0, cost: 0 }, { cap: 76, size: 1, cost: 8 }, { cap: 100, size: 1, cost: 16 }, { cap: 130, size: 2, cost: 28 }, { cap: 165, size: 2, cost: 42 }, { cap: 200, size: 2, cost: 60 }];
// clearance: the best rarity that can turn up at all, on the ground, in stores and in mech ports
export const CLEAR = [{ rar: 1, cost: 0 }, { rar: 2, cost: 15 }, { rar: 3, cost: 36 }, { rar: 4, cost: 70 }];
export const TRACKS = { hold: HOLD, clear: CLEAR };

export function loadMeta() {
  let m = null; try { m = JSON.parse(localStorage.getItem(META_KEY) || 'null'); } catch (e) {}
  m = Object.assign({ v: 1, sch: 0, total: 0, hold: 0, clear: 0, best: 0 }, m || {});
  m.hold = Math.max(0, Math.min(HOLD.length - 1, m.hold | 0)); m.clear = Math.max(0, Math.min(CLEAR.length - 1, m.clear | 0)); return m;
}
export const saveMeta = (m) => { try { localStorage.setItem(META_KEY, JSON.stringify(m)); } catch (e) {} };
export const rarCap = (m) => CLEAR[m.clear].rar, sizeCap = (m) => HOLD[m.hold].size;
export const nextUp = (m, id) => TRACKS[id][m[id] + 1] || null;
export function buyUp(m, id) { const n = TRACKS[id] && nextUp(m, id); if (!n || m.sch < n.cost) return false; m.sch -= n.cost; m[id]++; saveMeta(m); return true; }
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
