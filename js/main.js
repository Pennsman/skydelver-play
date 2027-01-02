import * as THREE from 'three';
import { CHASSIS, DUNGEONS, ENEMY_KINDS, MECH_WT, isGun, SAVE_KEY, OLD_SAVE_KEYS, fixPlates, computeStats, makeRng, DEFAULT_SYSTEMS, newProfile, migrateProfile, enabledItems, enabledOn, weaponLoc, toggleItem, equipWeapon, equipItem, unequipItem, weaponItems, superItem, sanitizeWeapons, syncGroups, ensureWeapons, CLASS_LABEL, MODELS, SUPER_MODELS, makeComponent, makeSuper, COMP_ORDER, RARITY, enabledIds, chassisFor, mechOf, mechRarity, MECH_BASE_RARITY, GEAR_UP_MAX, gearUpCost, upgradeGear } from './data.js';
import { fixMech, growTree, headStart, taken, pathTo, pathCost, takeNode, treeOf } from './skilltree.js';
import { newCampaign, curAct, nodeById, reachable, jump, actBossDown, services, completeNode, missionFor, siegeMission, rollMech, storeStock, restock, canRestock, buyPrice, EJECT_CHANCE } from './campaign.js';
import { createDungeon } from './world.js';
import { loadMeta, saveMeta, rarCap, fits, buyUp, perks, cargo, schemOf, SIZES, HOLD } from './shuttle.js';
import { Combat } from './combat.js';
import { rollLoot, prewarmEnemy, prewarmFoes } from './enemies.js';
import { Input } from './input.js';
import { Pad } from './gamepad.js';
import { UI } from './ui.js';
import { LEVEL_FX } from './levelfx.js';
import { AMB } from './ambient.js';
import { PostFX, AutoQuality, LADDER, FIXED, topLevel } from './postfx.js';
import { Hangar } from './hangar.js';
import { TitleScene } from './titlescene.js';
import * as Mechs from './mechs.js';
import { PowerHud, DropIn, EjectPod } from './powerfx.js';
import { Lifter } from './lifter.js';
import { sfx, unlockAudio, setMusic, setMasterVolume, setListener, musicState, audioDebug } from './audio.js';

const root = document.getElementById('game');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const post = new PostFX(renderer);
const camera = new THREE.PerspectiveCamera(44, 1, 2, 500);
let scene = new THREE.Scene();

// quality: 'auto' walks down LADDER when frames run long; low / medium / high are fixed
let autoQ = null;
function resize() {
  const w = root.clientWidth || 400, h = root.clientHeight || 700, [q, cap] = FIXED[settings.gfx] || LADDER[autoQ.level];
  const pr = Math.min(window.devicePixelRatio || 1, cap);
  if (renderer.getPixelRatio() !== pr) renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false); post.setup(q, w * pr, h * pr); root.classList.toggle('post', post.on);
  camera.aspect = w / h; camera.updateProjectionMatrix(); viewH = h * pr; AMB.scale.value = viewH * 0.98; AMB.n = [500, 1100, 2000][q]; LEVEL_FX.uRelief.value = q ? 1 : 0;
  if (run) run.combat.setViewportHeight(viewH);
}
let viewH = 700;

// ---------- profile ----------
let profile = newProfile();
try {
  const s = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
  if (s && (s.v === 4 || s.v === 5)) { profile = migrateProfile(s); }   // v4 -> v5 in place (adds starter weapon items; keeps the stash)
  else { for (const k of OLD_SAVE_KEYS) { const o = JSON.parse(localStorage.getItem(k) || 'null'); if (o) { profile = migrateProfile(o); break; } } }
  if (!Array.isArray(profile.stash)) profile.stash = [];
  if (!profile.loadouts) profile.loadouts = {};
  ensureWeapons(profile);
} catch (e) { console.warn('profile load failed', e); profile = newProfile(); }
// modes: the armory (permanent collection, SAVE_KEY) and the roguelite run (own profile + save, lost with the mech)
const armory = profile, ROGUE_KEY = 'skydelver.rogue.v1', SET_KEY = 'skydelver.settings.v1';
const meta = loadMeta();   // the shuttle: schematics, hold, clearance, fortresses taken (never lost)
const roll = (tier, rng, o = {}) => rollLoot(tier, rng, rogue ? Object.assign({}, o, { maxRarity: rarCap(meta) }) : o);   // a run only finds what the shuttle is cleared for
let rogue = null;   // { dead } while a roguelite run is the active profile
const settings = Object.assign({ volume: 0.6, music: true, allies: 0, gfx: 'auto', shake: 1, buzz: true, autoQ: LADDER.length - 1 }, (() => { try { return JSON.parse(localStorage.getItem(SET_KEY)) || {}; } catch (e) { return {}; } })());
setMasterVolume(settings.volume); setMusic(settings.music !== false);
const save = () => { try { localStorage.setItem(rogue ? ROGUE_KEY : SAVE_KEY, JSON.stringify(profile)); } catch (e) {} };
const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) {} };
let paused = false, pad = null; const SHAKE = 0.33;   // overall strength of every camera shake
const buzz = (p) => { if (pad && pad.on) { const ms = Array.isArray(p) ? p.reduce((a, b) => a + b, 0) : p; pad.rumble(Math.min(1, ms / 90), Math.min(1, 0.2 + ms / 120), Math.max(60, ms * 1.6)); return; } if (settings.buzz && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) navigator.vibrate(p); };
const rpick = (a, r = Math.random) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];

// roguelite profile: one mech, its stock weapons, nothing else (no components, no spare loot)
function addMech(p, cid, minimal) {
  if (p.owned && !p.owned.includes(cid)) p.owned.push(cid);
  if (p.loadouts[cid]) return;
  const tmp = { stash: [], loadouts: {} }; ensureWeapons(tmp);
  const keep = (id) => id.startsWith(`st_w_${cid}_`) || id === `st_s_${cid}` || (!minimal && id.startsWith(`st_${cid}_`));
  for (const it of tmp.stash) if (!p.rogue && keep(it.id) && !p.stash.some(x => x.id === it.id)) p.stash.push(it);
  const lo = tmp.loadouts[cid], out = (p.loadouts[cid] = { weapons: lo.weapons.slice(), super: lo.super });
  if (p.rogue) {   // fresh ids: a mech can be lost and found again while its old starter guns live on elsewhere
    const tag = '_' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36), own = new Set([...lo.weapons, lo.super]);
    for (const it of tmp.stash) if (own.has(it.id)) { it.id += tag; p.stash.push(it); }
    out.weapons = lo.weapons.map(id => id && id + tag); out.super = lo.super ? lo.super + tag : null;
  }
  if (!minimal) for (const t of COMP_ORDER) if (lo[t]) out[t] = lo[t].slice();
}
function makeRogueProfile(cid, diff = 1) {
  const K = perks(meta), p = { v: 5, rogue: true, scrap: K.cash, stash: [], loadouts: {}, lastChassis: cid, lastDungeon: 'outpost', runs: 0, extractions: 0, owned: [], mechs: {}, camp: newCampaign(diff) };
  grantMech(p, cid, MECH_BASE_RARITY[cid] || 0); p.mechs[cid].pts = K.skills;
  for (let i = 0; i < K.kit; i++) for (let k = 0; k < 40; k++) { const it = rollLoot(2, Math.random, { minRarity: 1, maxRarity: rarCap(meta) }); if (k < 39 && it.weight > 6) continue; if (cargo(meta, { owned: p.owned, stash: [...p.stash, it], camp: p.camp }).over > 0) continue; it.isNew = true; p.stash.push(it); break; }   // spare parts, never too heavy to lift off
  return p;
}
// a claimed mech joins the roster; a better version of an owned one replaces its frame (loadout and skills stay, the found one's skills are added)
function grantMech(p, cid, rarity, sk = []) {
  if (!p.mechs) p.mechs = {};
  if (!p.owned.includes(cid)) { addMech(p, cid, true); p.mechs[cid] = { rarity, sk: sk.slice(), bought: 0, pts: 0 }; }
  else { const m = fixMech(p.mechs[cid] || (p.mechs[cid] = {})); m.rarity = Math.max(rarity, mechRarity(cid, m)); m.sk = [...new Set([...m.sk, ...sk])]; }
}
// the mech and everything mounted on it are gone
function loseMech(p, cid) {
  const gone = new Set(enabledIds(p, cid)), lost = { cid, rarity: mechRarity(cid, mechOf(p, cid)) };
  p.stash = p.stash.filter(x => !gone.has(x.id)); delete p.loadouts[cid]; delete p.mechs[cid]; if (p.groups) delete p.groups[cid];
  p.owned = p.owned.filter(x => x !== cid); if (p.owned.length) p.lastChassis = p.owned[0];
  p.camp.lost++; return lost;
}
// gear is sold at a store for its full value; anywhere else it is scrapped for half. The shuttle's upgrades improve both, in the campaign only
const atStore = () => !!(profile.camp && services(profile.camp).store), worth = (it) => { const v = it.value || 10; return !profile.camp ? Math.max(1, Math.floor(v / 2)) : atStore() ? perks(meta).sell(v) : perks(meta).scrap(v); };
const priceOf = (it) => perks(meta).buy(buyPrice(it)), garCost = (c) => (profile.camp ? perks(meta).garage(c) : c), stockNow = (look) => storeStock(profile.camp, roll, perks(meta), look);
const portOffer = (mission) => rollMech(profile, mission.act, makeRng((mission.seed ^ 0x51ed) >>> 0), c => fits(meta, c), rarCap(meta));   // the mech in a site's port
function partWith(id) { if (enabledOn(profile, id) || weaponLoc(profile, id)) return false; const i = profile.stash.findIndex(x => x.id === id); if (i < 0) return false; profile.scrap += worth(profile.stash[i]); profile.stash.splice(i, 1); save(); return true; }
const gearWorth = (cid) => { const on = new Set(enabledIds(profile, cid)); return profile.stash.reduce((a, it) => a + (on.has(it.id) ? worth(it) : 0), 0); };
const othersWaiting = () => !!(rogue && profile.owned.some(c => !(run ? run.team : [profile.lastChassis]).includes(c)));
const overHold = () => !!(profile.camp && cargo(meta, profile).over > 0);
const pay = (n) => { if ((profile.scrap | 0) < n) return false; profile.scrap -= n; return true; };
const NO_SCRAP = { ok: false, reason: 'Not enough scrap' };
function debugLoot(kind, ri, n) {
  let made = 0;
  for (let i = 0; i < n; i++) {
    const r = ri >= 0 ? ri : Math.floor(Math.random() * RARITY.length), tier = 1 + r;
    let k = kind; if (k === 'any') k = rpick(COMP_ORDER.concat('weapon:machine', 'weapon:ascendant', 'weapon:mutant', 'super:machine', 'super:ascendant', 'super:mutant'));
    let it;
    if (k.startsWith('super:')) it = makeSuper(rpick(SUPER_MODELS.filter(m => m.wclass === k.slice(6))).id, r, tier, Math.random);
    else if (k.startsWith('weapon:')) it = makeComponent('weapon', rpick(MODELS.weapon.filter(m => m.wclass === k.slice(7))).id, r, tier, Math.random);
    else it = makeComponent(k, rpick(MODELS[k]).id, r, tier, Math.random);
    profile.stash.push(it); made++;
  }
  save(); return `Added ${made} item${made === 1 ? '' : 's'} to the stash.`;
}
function debugUnlockAll() {
  for (const cid of Object.keys(CHASSIS)) if (profile.rogue) grantMech(profile, cid, MECH_BASE_RARITY[cid] || 0); else addMech(profile, cid, false);
  const add = (it) => { if (!profile.stash.some(x => x.id === it.id)) profile.stash.push(it); };
  for (let r = 0; r < RARITY.length; r++) {
    for (const t of COMP_ORDER) for (const m of MODELS[t]) add(makeComponent(t, m.id, r, 1 + r, Math.random, { id: `dbg_${t}_${m.id}_${r}` }));
    for (const m of MODELS.weapon) add(makeComponent('weapon', m.id, r, 1 + r, Math.random, { id: `dbg_w_${m.id}_${r}` }));
    for (const m of SUPER_MODELS) add(makeSuper(m.id, r, 1 + r, Math.random, { id: `dbg_s_${m.id}_${r}` }));
  }
  profile.scrap = Math.max(profile.scrap || 0, 9999);
  save(); return `Unlocked everything: ${profile.stash.length} items, all mechs, all dungeons.`;
}

// ---------- ui ----------
const input = new Input(root);
const handlers = {
  onStart: (chassisId, dungeonId) => startRun(chassisId, dungeonId),
  inRun: () => state === 'run' && !!run,
  onPause: (v) => setPaused(v),
  getSettings: () => settings,
  onSetting: (k, v) => { settings[k] = v; saveSettings(); if (k === 'volume') setMasterVolume(v); if (k === 'music') setMusic(v); if (k === 'gfx') { autoQ.reset(topLevel()); settings.autoQ = autoQ.level; saveSettings(); resize(); } if (k === 'buzz' && v) buzz(30); },
  onPreview: (cid, weapons, offset) => hangar.show(cid, weapons, offset, chassisFor(cid, mechOf(profile, cid))),
  onLibPreview: (it) => { if (it.foe) return hangar.showFoe(it.foe, -0.08); if (it.mech) hangar.show(it.mech[0], it.mech[1], -0.08); return null; },
  onAbandon: () => abandonRun(),
  onAbort: () => { if (!run) return; setPaused(false); endRun('aborted'); },
  canAbort: () => othersWaiting(),
  team: () => run && run.team,
  onDeployNode: (nodeId, cid) => { const c = profile.camp; if (!c || overHold() || !profile.owned.includes(cid) || !reachable(c).some(n => n.id === nodeId)) return false; startRun(cid, null, missionFor(c, nodeId)); return true; },
  onSiege: (cid, squad) => { const c = profile.camp; if (!c || !c.siege || overHold() || !profile.owned.includes(cid)) return false; startRun(cid, null, siegeMission(c), squad.filter(x => x !== cid && profile.owned.includes(x)).slice(0, 4)); return true; },
  meta: () => meta,
  onCargo: () => cargo(meta, profile),
  onBuyUp: (id) => buyUp(meta, id),
  perks: () => perks(meta), onPrice: priceOf, garCost,
  onScout: (id) => { const c = profile.camp, n = c && nodeById(c, id), m = n && missionFor(c, id); return n ? { m, port: n.features.includes('mechport') ? portOffer(m) : null, stock: n.features.includes('store') ? stockNow(id) : null } : null; },
  canRestock: () => !!profile.camp && services(profile.camp).store && perks(meta).fresh && canRestock(profile.camp),
  onRestock: () => { if (!handlers.canRestock()) return false; restock(profile.camp); stockNow(); save(); return true; },
  onWorth: (it) => ({ shop: atStore(), val: worth(it) }), gearWorth,
  onJettison: partWith,
  onLeaveMech: (cid) => { if (!profile.camp || profile.owned.length < 2 || !profile.owned.includes(cid)) return false; profile.scrap += gearWorth(cid); loseMech(profile, cid); profile.camp.lost--; save(); return true; },
  onJump: () => { const ok = !!profile.camp && (!overHold() || actBossDown(profile.camp)) && jump(profile.camp); if (ok) save(); return ok; },
  onStore: () => { if (!profile.camp || !services(profile.camp).store) return []; const st = stockNow(); save(); return st; },
  onBuy: (itemId) => {
    const it = profile.camp && services(profile.camp).store && stockNow().find(x => x.id === itemId);
    if (!it || it.sold) return { ok: false, reason: 'Sold' }; if (!pay(priceOf(it))) return NO_SCRAP;
    const own = JSON.parse(JSON.stringify(it)); own.isNew = true; it.sold = true; profile.stash.push(own); save(); return { ok: true };
  },
  onUpgradeMech: (cid, id) => {
    if (!profile.camp || !services(profile.camp).garage || !profile.owned.includes(cid) || !treeOf(cid, mechRarity(cid, mechOf(profile, cid))).by[id]) return { ok: false, reason: 'No garage here' };
    const m = profile.mechs[cid] || (profile.mechs[cid] = { rarity: mechRarity(cid) }), way = pathTo(cid, fixMech(m, cid), id);
    if (!way.length) return { ok: false, reason: 'Unlocked already' }; if (!pay(garCost(pathCost(cid, m, way)))) return NO_SCRAP;
    for (const n of way) takeNode(cid, m, n); save(); return { ok: true };
  },
  onUpgradeGear: (itemId) => {
    const it = profile.stash.find(x => x.id === itemId); if (!it || !profile.camp || !services(profile.camp).garage) return { ok: false, reason: 'No garage here' };
    if ((it.lvl | 0) >= GEAR_UP_MAX) return { ok: false, reason: 'Fully upgraded' }; if (!pay(garCost(gearUpCost(it)))) return NO_SCRAP;
    upgradeGear(it); save(); return { ok: true };
  },
  onModeSelect: () => { if (rogue) save(); rogue = null; profile = armory; ui.showModeSelect(); },
  onRogueInfo: () => ({ saved: !!localStorage.getItem(ROGUE_KEY) }),
  onRogueNew: () => { const L = Object.keys(CHASSIS).filter(c => !MECH_BASE_RARITY[c] && fits(meta, c)).sort(() => Math.random() - 0.5), n = perks(meta).picks, out = L.slice(0, n); if (!out.some(c => CHASSIS[c].size === 'light')) out[out.length - 1] = L.find(c => CHASSIS[c].size === 'light'); return out; },
  onRoguePick: (cid, diff = 1) => { rogue = { dead: false }; profile = makeRogueProfile(cid, Math.max(1, Math.min(3, meta.best + 1, diff | 0))); save(); return profile; },
  onRogueContinue: () => { try { const p = JSON.parse(localStorage.getItem(ROGUE_KEY) || 'null'); if (p && p.rogue) {
    if (!p.camp || !(p.camp.v >= 1)) p.camp = newCampaign();   // runs saved before the star map keep their mechs and gear
    if (!p.camp.hv) { p.camp.hv = 1; p.camp.diff = p.camp.diff || 1; const L = cargo(meta, p); p.camp.extra = Math.max(0, Math.ceil(L.over + 15)); }   // begun before the hold had a limit: it keeps what it has, with room to spare
    if (!p.mechs) p.mechs = {}; for (const c of p.owned) if (!p.mechs[c]) p.mechs[c] = { rarity: MECH_BASE_RARITY[c] || 0 }; for (const c in p.mechs) fixMech(p.mechs[c], c);   // four plain garage tracks became free picks in the skill web
    fixPlates(p.stash); for (const k in p.camp.stock || {}) fixPlates(p.camp.stock[k]);
    delete p.openDungeons; rogue = { dead: false }; profile = p; save(); return p; } } catch (e) {} return null; },
  onArmory: () => { rogue = null; profile = armory; return profile; },
  onDebug: (what, a = {}) => {
    if (what === 'mech') { if (profile.rogue) grantMech(profile, a.id, MECH_BASE_RARITY[a.id] || 0); else addMech(profile, a.id, false); save(); return `Added ${CHASSIS[a.id].name}.`; }
    if (what === 'mechAll') { for (const cid of Object.keys(CHASSIS)) if (profile.rogue) grantMech(profile, cid, MECH_BASE_RARITY[cid] || 0); else addMech(profile, cid, false); save(); return 'Added every mech.'; }
    if (what === 'loot') return debugLoot(a.kind, a.rarity, a.n);
    if (what === 'unlockAll') return debugUnlockAll();
    return '';
  },
  onToggle: (chassisId, itemId) => { const r = toggleItem(profile, chassisId, itemId); save(); return r; },
  onEquipWeapon: (chassisId, idx, itemId) => { const r = equipWeapon(profile, chassisId, idx, itemId); save(); return r; },
  onEquipItem: (chassisId, itemId) => { const r = equipItem(profile, chassisId, itemId); save(); return r; },
  onUnequipItem: (chassisId, itemId) => { const r = unequipItem(profile, chassisId, itemId); save(); return r; },
  onSell: (itemId) => { partWith(itemId); ui.showMenu(profile); },
  onExtractContinue: () => toMenu(),
  onSave: () => save(),
  onRetry: () => startRun(profile.lastChassis, profile.lastDungeon),
  onMenu: () => toMenu(),
};
const power = new PowerHud(root), ui = new UI(root, handlers), hangar = new Hangar();
pad = ui.pad = new Pad(root, input, ui, { inRun: () => state === 'run' && !!run && !run.over, drive: () => { const p = run && run.combat.player, d = p && p.chassis.drive; return d ? { steps: d, idx: p.driveIdx === undefined ? d.length - 1 : p.driveIdx } : null; }, unlock: unlockAudio, rumbleOn: () => !!settings.buzz });

let state = 'menu';
let run = null;
autoQ = new AutoQuality(Math.max(0, settings.autoQ | 0), topLevel(), (l) => { settings.autoQ = l; saveSettings(); resize(); });
let title = new TitleScene(renderer);
hangar.bind(ui.el.menu, () => state === 'menu' || ui.libOpen);
new ResizeObserver(resize).observe(root); window.addEventListener('resize', resize); resize();

function toMenu() {
  if (run) hangar.shuffle();   // back from the field: somewhere new
  teardown();
  state = 'menu'; paused = false;
  ui.showHud(false); input.setEnabled(false); ui.state.open = {}; ui.state.winfo = {}; ui.state.sel = null; ui.el.menu._tab = '';   // back from battle: loadout drawers shut
  if (rogue && rogue.dead) { rogue = null; profile = armory; ui.showModeSelect(); return; }
  ui.showMenu(profile);
}

function setPaused(v) {
  if (state !== 'run' || !run) { paused = false; return; }
  paused = !!v; input.setEnabled(!paused); if (!paused) input.reset();
}
function abandonRun() {
  if (!run) return; if (rogue) { setPaused(false); endRun('aborted'); return; }
  const r = run; r.over = true; paused = false;
  profile.scrap += Math.floor(r.scrap / 2); save();
  toMenu();
}

function teardown() {
  power.reset(); if (run) { if (run.lifter) run.lifter.dispose(); if (run.pod) run.pod.dispose(); if (run.dropIn) run.dropIn.dispose(); }
  if (run) { if (run.port && run.port.model) run.port.model.dispose(); run.combat.dispose(); run.dungeon.dispose(); }
  run = null;
  scene = new THREE.Scene();
}

// mission: a star-map location (campaign.missionFor); without one, dungeonId picks a free-play dungeon
// everything combat needs to build one of your mechs as it is fitted now
function loadoutFor(chassisId) {
  const mech = mechOf(profile, chassisId), items = enabledItems(profile, chassisId), unfit = sanitizeWeapons(profile, chassisId); if (unfit.length) save();   // adapter/rig disabled: those weapons return to the stash
  const wItems = weaponItems(profile, chassisId), wst = computeStats(chassisId, items, wItems, superItem(profile, chassisId), mech);
  return { L: { chassisId, mech, mods: wst.mods, systems: wst.sys, groups: syncGroups(profile, chassisId), items, weapons: wst.weapons, ultimate: wst.ultimate }, wst, unfit };   // ultimate: null = none, else {id, powerMult, chargeMult, rarity}
}
function startRun(chassisId, dungeonId, mission, squad = []) {
  unlockAudio(); setMusic(settings.music !== false);
  teardown(); paused = false;
  profile.lastChassis = chassisId; if (!mission) profile.lastDungeon = dungeonId; profile.runs++; save();
  const def = mission || DUNGEONS[dungeonId];
  const seed = mission ? mission.seed : (def.seed * 7919 + Math.floor(Math.random() * 100000)) >>> 0;
  const rng = makeRng(seed ^ 0x9e3779b9);
  const dungeon = createDungeon(scene, mission || dungeonId, seed);
  prewarmFoes(true); if (mission && mission.boss) prewarmEnemy(mission.boss); for (const x of dungeon.rooms) if (x.fight) for (const W of x.fight.waves) for (const u of W) if (MECH_WT[u.kind]) prewarmEnemy(u.kind);   // build the boss now, not mid-fight
  const others = Object.keys(CHASSIS).filter(k => k !== chassisId);
  const allyIds = others.sort(() => rng() - 0.5).slice(0, Math.max(0, Math.min(2, settings.allies | 0)));   // no allies unless the debug setting asks for them
  const { L, wst, unfit } = loadoutFor(chassisId), loadout = Object.assign(L, { allyIds, squad: squad.map(c => loadoutFor(c).L) });
  if (unfit.length) setTimeout(() => run && ui.toast(unfit.map(w => w.name).join(', ') + ' unequipped: not mountable', 'warn', 3500), 3000);
  const combat = new Combat(scene, dungeon, loadout, rng); combat.scrapK = mission ? perks(meta).field : 1;
  combat.player.pos.x = dungeon.spawn.x; combat.player.pos.z = dungeon.spawn.z;
  combat.player.mesh && combat.player.mesh.position.set(dungeon.spawn.x, 0, dungeon.spawn.z);
  if (!squad.length) allyIds.forEach((_, i) => { const a = combat.allies[i]; if (a) { a.pos.x = dungeon.spawn.x + (i ? 4 : -4); a.pos.z = dungeon.spawn.z + 3; a.mesh && a.mesh.position.set(a.pos.x, 0, a.pos.z); } });
  run = { def, dungeon, combat, rng, loot: [], scrap: 0, extract: 0, time: 0, camPos: new THREE.Vector3(dungeon.spawn.x, 0, dungeon.spawn.z), left: false, zoom: -0.12, drop: { st: 0, t: 0 }, dropIn: null, over: false, kills: 0, lowHpWarn: 0, fights: new Set(), nextAmbush: 28, ambushN: 0,
    cid: chassisId, team: [chassisId, ...squad], fallen: [], schem: 0, mission: mission || null, pool: mission ? Math.max(0, mission.mechs - (dungeon.placed | 0)) : Infinity, down: 0, mechsLeft: mission && mission.roster ? mission.roster.reduce((a, b) => a + b, 0) : 0, fuel: 0, mech: null, port: null, padT: 0 };
  if (mission && dungeon.mechPort) {   // the dormant mech waiting in the port
    const offer = portOffer(mission), mp = dungeon.mechPort;
    if (offer) { offer.sk = growTree(offer.cid, headStart(mission.act, offer.rarity, Math.max(0, ...profile.owned.map(c => taken(c, mechOf(profile, c)).length))), makeRng((mission.seed ^ 0x7a11) >>> 0), offer.rarity); run.port = { offer, model: null }; try { const m = run.port.model = Mechs.buildPortMech(offer.cid, chassisFor(offer.cid, { rarity: offer.rarity })); m.root.position.set(mp.x, m.root.position.y, mp.z); m.root.rotation.y = mp.yaw || 0; scene.add(m.root); } catch (e) { console.warn('port mech', e); } }
  }
  camera.position.set(dungeon.spawn.x, 26, dungeon.spawn.z + 16);
  state = 'run'; combat.setViewportHeight(viewH); post.hurt = 0; post.heat = 0; ui.wipe();
  ui.hideMenu(); ui.showHud(true); input.reset(); input.setEnabled(true);
  ui.setMinimapExpanded(false);
  ui.toast(def.name, 'info', 2200);
  if (mission && mission.cond) setTimeout(() => run && ui.toast(mission.cond.name, 'warn', 2600), 2300);
  for (const it of profile.stash) if (it.isNew) delete it.isNew;   // red NEW dots clear on launch
  { const st = wst; if (st.over) setTimeout(() => run && ui.toast('OVERWEIGHT ' + Math.round((st.load - 1) * 100) + '%: speed and turn \u2212' + Math.round(st.pen * 100) + '%', 'warn', 4000), 1200); }
}

const bank = (n) => { meta.sch += n; meta.total += n; saveMeta(meta); };
const clearRogueSave = () => { try { localStorage.removeItem(ROGUE_KEY); } catch (e) {} };
// type: extracted | dead | aborted. In the campaign a lost mech ends the run only when no other mech is waiting; a destroyed one still has a small chance to get out
function endRun(type) {
  if (!run || run.over) return;
  run.over = true;
  const r = run, won = type === 'extracted', camp = rogue && profile.camp, m = r.mission;
  const info = { type, loot: [], scrap: 0, kills: r.kills | 0, dungeonName: r.def.name, rogue: !!rogue, fuel: 0, mech: null, lostMechs: [], schem: 0, fort: m && m.fort ? m : null, ejectRoll: false, runOver: false, camp };
  if (won) {
    for (const k of r.combat.pickups) if (k.type === 'schem' && !k.got) { r.schem += k.amount; bank(k.amount); } else if (k.item && !k.got) r.loot.push(k.item);   // parts still on the ground are picked up on the way out
    info.scrap = r.scrap; info.loot = r.loot; for (const it of r.loot) it.isNew = true; profile.stash.push(...r.loot); profile.extractions++;
    if (camp && m) {
      const before = camp.fuel; if (m.fort) { camp.won = true; info.unlocked = meta.best < camp.diff && camp.diff < 3 ? camp.diff + 1 : 0; meta.best = Math.max(meta.best, camp.diff); saveMeta(meta); } else completeNode(camp, m.id, r.fuel); info.fuel = camp.fuel - before;
      if (r.mech) { grantMech(profile, r.mech.cid, r.mech.rarity, r.mech.sk); info.mech = r.mech; }
      if (camp.won) { info.type = 'victory'; info.runOver = true; }
    }
  } else if (camp) {
    const spare = othersWaiting(), seat = r.combat.sys.has('ejector'); let saved = type === 'aborted' && spare;
    if (type === 'dead' && spare && m && m.fort) saved = true;   // whoever stayed on the shuttle fights on
    else if (type === 'dead' && spare) { info.ejectRoll = true; info.ejector = seat; saved = seat || Math.random() < EJECT_CHANCE + perks(meta).eject; if (saved) { info.type = 'escaped'; bailOut(r); } }
    info.lostMechs = r.team.filter(c => profile.owned.includes(c)).map(c => loseMech(profile, c)); info.runOver = !saved;
  } else { info.scrap = Math.floor(r.scrap / 2); if (type === 'dead' && r.combat.sys.has('ejector')) { info.type = 'escaped'; info.ejector = true; info.scrap = r.scrap; bailOut(r); } }
  info.schem = r.schem; info.scrap = Math.round(info.scrap); profile.scrap += info.scrap;
  if (info.runOver) { rogue.dead = true; clearRogueSave(); } else save();
  input.setEnabled(false);
  sfx(won ? 'loot' : 'death');
  setTimeout(() => { if (run !== r) return; state = 'result'; power.reset(); ui.showHud(false); ui.showResult(info); }, type === 'dead' ? (r.pod ? 2100 : 1500) : won && r.lifter ? 1500 : 200);
}
// the cockpit leaves the wreck
function bailOut(r) { const p = r.combat.player; r.pod = new EjectPod(scene, p.pos.x, p.pos.z, p.model.H * p.model.scale); ui.toast('EJECTED', 'good', 1800); }

// enemy level for a room: free play climbs with depth; missions follow the location's difficulty (bosses use its base tier)
const tierFor = (r, room) => (!r.mission ? room.depth + r.def.lootTierBase : room.type === 'boss' ? r.def.lootTierBase : Math.round(1 + r.mission.difficulty * 0.09 + room.depth * 0.15));

// ---------- ambush director: escalating roaming waves, no safe place to retreat ----------
function spawnAmbush(r, P, extra) {
  const { combat, dungeon, def } = r;
  const t = r.time;
  // every wave outdoes the last one, without end: more of them, tougher kinds, then sheer strength once the map is as full as it may get
  const ms = r.mission, n = r.ambushN, depth = Math.min(20, ms ? Math.floor(ms.difficulty / 26 + t / 300 + n / 5) : Math.floor(t / 80 + n / 6)), might = 1 + 0.045 * n + 0.0015 * n * n;
  let alive = 0; for (const e of combat.enemies) if (e.alive && e.roomId >= 900) alive++;
  const cap = Math.min(20, ms ? 5 + Math.round(ms.difficulty * 0.1) + Math.floor(n * 0.5) : 10 + Math.floor(n * 0.6));
  if (alive >= cap) return false;
  let budget = ((ms ? 3 + ms.difficulty * 0.13 : 4) * (1 + 0.13 * n) + (extra || 0)) * (n < 3 ? 2 / 3 : 1);   // first hunting waves are 2/3 size
  const kinds = Object.keys(ENEMY_KINDS).filter(k => k !== 'boss' && k !== 'titan' && k !== 'seer' && !ENEMY_KINDS[k].fixed && ENEMY_KINDS[k].minDepth <= depth + (ms ? 0 : 1) && (ENEMY_KINDS[k].faction === dungeon.faction || r.rng() < 0.05));   // enemy mechs (minDepth 99) never roam: the star map counts them
  if (!kinds.length) kinds.push(dungeon.faction === 'beast' ? 'ravager' : ms ? 'drone' : 'trooper');
  const picks = [], total = budget;
  for (let tries = 0; tries < 80 && budget > 0 && picks.length < cap - alive; tries++) {
    const k = r.rng.pick(kinds); const c = ENEMY_KINDS[k].cost;
    if (c > budget + 1) continue;
    picks.push(k); budget -= c;
  }
  if (!picks.length) picks.push('drone');
  const fit = might * Math.max(0.9, Math.min(1.8, total / (total - budget || 1)));   // what the numbers cannot carry goes into the machines themselves
  const groups = Math.min(3, 1 + Math.floor(picks.length / 3));
  // prefer spawn points well off-screen (they arrive hunting); otherwise stage a visible entrance
  let pts = dungeon.ambushPoints ? dungeon.ambushPoints(P.pos.x, P.pos.z, 72, 140, groups, r.rng) : [];
  pts = pts.filter(p => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) >= 66);
  let theatrical = false;
  if (!pts.length) { pts = dungeon.ambushPoints ? dungeon.ambushPoints(P.pos.x, P.pos.z, 22, 70, groups, r.rng) : []; theatrical = true; }
  if (!pts.length) return false;
  const ENTR = ['drop', 'rise', 'burst', 'cloak', 'door'];
  const roomId = 900 + (r.ambushN++);
  const list = picks.map((kind, i) => { const p = pts[i % pts.length]; return { kind, x: p.x + (r.rng() - 0.5) * 6, z: p.z + (r.rng() - 0.5) * 6, entr: theatrical ? ENTR[Math.floor(r.rng() * ENTR.length)] : undefined, opts: { hpMul: fit, dmgMul: 1 + (might - 1) * 0.6, summoned: i >= r.pool } }; });   // past the mission's own numbers they drop nothing and count for nothing
  r.pool = Math.max(0, r.pool - list.length);
  combat.spawnEnemies(list, roomId, (ms ? tierFor(r, { depth: 2 }) : def.lootTierBase + Math.floor(t / 120)) + Math.floor(n / 6));
  for (const e of combat.enemies) if (e.roomId === roomId && e.alert) e.alert(P.pos.x, P.pos.z);
  return true;
}

// room-fight waves: ~90% of units arrive from off-screen points (hunting); turrets/boss and the odd 10% keep their placed spot
function offscreenWave(list, P, r, isBoss) {
  if (!list || isBoss) return list;
  const need = list.filter(s => !ENEMY_KINDS[s.kind].fixed && r.rng() < 0.9);
  if (!need.length) return list;
  const pts = r.dungeon.ambushPoints ? r.dungeon.ambushPoints(P.pos.x, P.pos.z, 68, 150, Math.min(4, 1 + Math.floor(need.length / 3)), r.rng).filter(p => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) >= 64) : [];
  if (!pts.length) return list;
  let i = 0;
  return list.map(s => { if (!need.includes(s)) return s; const p = pts[i++ % pts.length]; return { kind: s.kind, opts: s.opts, x: p.x + (r.rng() - 0.5) * 6, z: p.z + (r.rng() - 0.5) * 6 }; });
}

// garrison: wave 1 of a fight room is already standing on its far side (behind cover) when you get there; it streams in while you are still ~100m away
const SMALL = new Set(['drone', 'trooper', 'charger', 'scout', 'acolyte', 'bio_crawler', 'bio_bloater', 'ravager']);
function stageRoom(room, r) {
  if (room._staged || !room.fight) return; room._staged = true;
  const list = r.dungeon.nextWave(room); if (!list) return;
  const tier = tierFor(r, room);
  const held = (s) => isGun(s.kind) && room.fight.guns !== 'up';   // a room's guns come once: standing there, rising as you enter, or sprung on you mid-fight
  room._guns = list.filter(held); room._gunT = room.fight.guns === 'trap' ? 5 + r.rng() * 6 : 0;
  r.combat.spawnEnemies(list.filter(s => !held(s)), room.id, tier);
  if (room.fight.lurk) for (const e of r.combat.enemies) if (e.roomId === room.id) { e.lurk = true; e.yaw = Math.atan2(room.entry.x - e.pos.x, room.entry.z - e.pos.z); }
}
// small units that blow out of the room's wall to reveal a closet / hall
function wallBursts(room, P, r, small) {
  const out = [];
  for (const s of small) {
    let best = null;
    for (let t = 0; t < 10; t++) {
      const w = r.dungeon.wallPoint(room, r.rng); if (!w) continue; const { x, z, yaw } = w;
      if (!r.dungeon.walkable(x, z, 2.4)) continue;
      const d = Math.hypot(x - P.pos.x, z - P.pos.z);
      if (d > 16 && (!best || Math.abs(d - 34) < Math.abs(best.d - 34))) best = { x, z, yaw, d };
    }
    if (best) out.push({ kind: s.kind, x: best.x, z: best.z, entr: 'wall', eyaw: best.yaw });
    else out.push(s);
  }
  return out;
}
function reinforce(room, P, r) {
  const list = r.dungeon.nextWave(room); if (!list) return false;
  const combat = r.combat, tier = tierFor(r, room);
  let rest = list, bursts = [];
  if (room.fight.wave >= 2 && r.rng() < 0.45) {
    const small = list.filter(s => SMALL.has(s.kind) && !s.opts).slice(0, 3);
    if (small.length >= 2) { bursts = wallBursts(room, P, r, small); rest = list.filter(s => !small.includes(s)); }
  }
  const placed = offscreenWave(rest, P, r, false);
  combat.spawnEnemies(placed.concat(bursts), room.id, tier);
  for (const e of combat.enemies) if (e.roomId === room.id && e.alive && !e.ent && e.alert && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) > 55) e.alert(P.pos.x, P.pos.z);
  return true;
}

// ---------- shutdown: a repair bay or the take-off pad switches the mech off. Shields go with it unless they run on their own circuit ----------
function shutDown(r, dur) { const c = r.combat, own = c.sys.has('shieldcircuit') && c.player.ab.utility.def.id === 'shield'; r.shT = dur * 0.55; power.down(dur, c.sys.has('bypass'), own); buzz([20, 30, 20]); }
function startUp(r, dur, full) { r.shT = 0; r.upFull = full; power.up(dur); buzz([10, 30, 40]); }
// killed (or handed over) while held: let go of everything at once
function dropHold(r) { for (const n of r.dungeon.repairNodes) if (n.phase) { n.phase = 0; n.idleT = 0; r.dungeon.setRepairState(n, 0, 0); } r.bay = null; r.lift = null; r.shT = 0; if (r.lifter) r.lifter.leave(); r.combat.player.lift = r.combat.player.liftZ = 0; r.combat.shieldPower(true); power.reset(); }

// ---------- repair bays: stand still in one and it shuts the mech down (3 s), mends it from a finite pool and starts it again. Emergency Restart is the way out before it is done ----------
const BAY_UP = 3, BAY_DOWN = 2, BAY_QUICK = 1, BAY_RATE = 0.12, BAY_R = 2.6;
function updateRepairBays(r, P, dt, moveIntent, wantUp) {
  const { dungeon, combat } = r, byp = combat.sys.has('bypass');
  let active = null;
  if (r.shT > 0 && (r.shT -= dt) <= 0) combat.shieldPower(false);
  for (const n of dungeon.repairNodes) {
    if (n.used) continue;
    const dx = n.x - P.pos.x, dz = n.z - P.pos.z, d = Math.hypot(dx, dz), near = (a) => a.squad && a.alive && Math.hypot(a.pos.x - n.x, a.pos.z - n.z) < 18;
    if (!n.armed && d > BAY_R * 1.8) n.armed = true; // must step off before re-entering
    if (n.phase === 0) {
      const need = combat.allies.some(a => near(a) && a.hp < a.maxHp * 0.9) || P.hp < P.maxHp * 0.995 || P.heat > P.shieldClaim + 15 || P.armorWorn || P.missilesSpent;
      if (n.armed && need && P.alive && d < BAY_R && !moveIntent && !r.lift) {
        n.idleT += dt;
        if (n.idleT > 0.3) { n.phase = 1; n.prog = 0; n.armed = false; r.bay = n; shutDown(r, BAY_UP * 0.82); }
      } else n.idleT = 0;
    }
    if (n.phase === 0) { if (n.phase !== n._shown) dungeon.setRepairState(n, 0, 0); if (n.rig && d < 60) n.rig.update(dt, 0, null, combat); continue; }
    active = n; r.bay = n;
    // hold the mech on the pad
    P.pos.x += dx * Math.min(1, dt * 5); P.pos.z += dz * Math.min(1, dt * 5);
    let work = true;
    if (n.phase === 1) {
      n.prog = Math.min(1, n.prog + dt / BAY_UP); power.label('SHUTTING DOWN', n.prog);
      if ((n.fxT = (n.fxT || 0) - dt) <= 0) { n.fxT = 0.18; combat._ventSmoke(P, true); }
      if (wantUp) { n.phase = 3; n.quick = true; startUp(r, BAY_QUICK, false); }
      else if (n.prog >= 1) { n.phase = 2; sfx('clamp', 0.8); }
    } else if (n.phase === 2) {
      const hurt = P.hp < P.maxHp * 0.999 || P.armorWorn, amt = hurt || P.heat >= P.shieldClaim + 2 ? Math.min(BAY_RATE * dt, n.pool) : 0;   // only missiles left to load: no hull charge spent
      P.hp = Math.min(P.maxHp, P.hp + amt * P.maxHp); n.pool -= amt; P.mendArmor(amt * 2.5);
      for (const a of combat.allies) if (near(a)) { a.hp = Math.min(a.maxHp, a.hp + BAY_RATE * dt * a.maxHp); a.mendArmor(BAY_RATE * dt * 2.5); combat.restock(a, dt); a.heat = Math.max(0, a.heat - 40 * dt); }   // the squad patches up around you
      if (n.pool > 0) n.pool = Math.max(0, n.pool - 0.12 * combat.restock(P, dt));   // missiles come out of the same charge
      P.heat = Math.max(Math.min(P.heat, P.shieldClaim), P.heat - 40 * dt); const loading = P.missilesSpent || (!byp && P.gunsSpent);
      if ((n.fxT = (n.fxT || 0) - dt) <= 0) { n.fxT = 0.5; if (P.heat > P.shieldClaim + 5) combat._ventSmoke(P, true); combat.spawnFx('heal', P.pos.x, P.pos.z, { count: 1 }); }
      work = hurt; power.label(hurt ? 'HULL ' + Math.round(P.hp / P.maxHp * 100) + '%' : loading ? 'LOADING' : 'COOLING', P.hp / P.maxHp);
      const done = n.pool <= 0.0001 || (!hurt && P.heat < P.shieldClaim + 2 && !loading && !combat.allies.some(a => near(a) && a.hp < a.maxHp * 0.995));
      if (done || wantUp) { n.phase = 3; n.prog = 1; n.quick = !done; startUp(r, done ? BAY_DOWN : BAY_QUICK, true); if (n.pool <= 0.0001) ui.toast('Repair bay depleted', 'warn', 1500); }
    }
    if (n.phase === 3) {
      n.prog = Math.max(0, n.prog - dt / (n.quick ? BAY_QUICK : BAY_DOWN)); power.label('RESTARTING', 1 - n.prog);
      if (n.prog <= 0 || !power.on) { n.phase = 0; n.idleT = 0; r.bay = null; active = null; combat.shieldPower(true, r.upFull); if (n.pool <= 0.0001) dungeon.useRepair(n); dungeon.setRepairState(n, 0, 0); continue; }
    }
    if (n.rig) n.rig.update(dt, n.phase, P, combat, work);
    dungeon.setRepairState(n, n.phase, n.prog);
  }
  if (!active) r.bay = null;
}

// ---------- extraction: stand still on the pad, the mech shuts down, and a lifter takes it away 3 s later ----------
const LIFT_OFF = 3, LIFT_DOWN = 1.5;
function updateLift(r, P, dt, moveIntent, wantUp) {
  const { dungeon, combat } = r; let on = null; r.padT = Math.max(0, r.padT - dt);
  for (const pad of dungeon.exitPads) {
    if ((pad.x - P.pos.x) ** 2 + (pad.z - P.pos.z) ** 2 >= pad.r * pad.r) continue;
    if (!pad.locked) on = pad; else if (r.padT <= 0) { r.padT = 5; ui.toast('Pad locked: defeat the boss', 'warn', 2200); }
  }
  if (r.lifter) dungeon.padBeam(Math.max(0, 1 - r.lifter.t * 0.8)); else if (r.beamOff) { dungeon.padBeam(1); } r.beamOff = !!r.lifter;
  if (r.lifter && !r.lifter.update(dt, r.over ? 1 : r.lift && r.lift.st === 2 ? r.lift.t / LIFT_OFF : 0, r.over || r.lift ? P : null, combat, P.model.H * P.model.scale + 1)) { if (!r.over) { r.lifter.dispose(); r.lifter = null; } }
  if (r.over) { if (r.lifter) P.invuln = 1; return; }
  const L = r.lift;
  if (!L) {
    if (!on) { r.padOff = false; r.extract = 0; } else if (!r.padOff && !moveIntent && !r.bay && !r.lifter && P.alive) { if ((r.extract += dt) > 0.35) { r.extract = 0; r.lift = { st: 1, t: 0, pad: on }; shutDown(r, LIFT_DOWN * 0.85); r.lifter = new Lifter(scene, on.x, on.z); } } else r.extract = 0;
    return;
  }
  P.pos.x += (L.pad.x - P.pos.x) * Math.min(1, dt * 4); P.pos.z += (L.pad.z - P.pos.z) * Math.min(1, dt * 4); L.t += dt;
  if (L.st < 3 && wantUp) { L.st = 3; L.t = 0; startUp(r, BAY_QUICK, false); r.lifter.leave(); return; }
  if (L.st === 1) { power.label('SHUTTING DOWN', L.t / LIFT_DOWN); if (L.t >= LIFT_DOWN) { L.st = 2; L.t = 0; sfx('liftoff'); } }
  else if (L.st === 2) { power.label('LIFT-OFF IN ' + Math.max(1, Math.ceil(LIFT_OFF - L.t)), L.t / LIFT_OFF); if (L.t >= LIFT_OFF) { P.invuln = 1; power.btn.classList.add('hidden'); ui.toast('LIFT-OFF', 'good', 1400); endRun('extracted'); } }
  else { power.label('RESTARTING', L.t / BAY_QUICK); if (L.t >= BAY_QUICK) { r.lift = null; r.padOff = true; P.lift = P.liftZ = 0; combat.shieldPower(true); } }
}

const bossName = (k) => (ENEMY_KINDS[k] ? ENEMY_KINDS[k].label : 'Boss').toUpperCase();
const spot = (n) => (!n ? 'none' : n.taken ? 'taken' : 'here');

// missions: boss toughness follows the location's difficulty (early bosses must be beatable with early gear)
const lerpD = (d, pts) => { for (let i = 1; i < pts.length; i++) if (d <= pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i]; return x + (y - x) * Math.max(0, (d - a) / (b - a)); } return pts[pts.length - 1][1]; };
function scaleBoss(r, list) {
  if (!r.mission) return list; const d = r.mission.difficulty, hpMul = r.mission.actBoss ? lerpD(d, [[50, 1], [70, 1.15], [100, 1.4]]) : lerpD(d, [[10, 0.3], [50, 0.5], [70, 0.7], [100, 1]]), dmgMul = lerpD(d, [[10, 0.55], [50, 0.75], [70, 0.9], [100, 1.1]]);
  return list.map(s => (ENEMY_KINDS[s.kind].cost < 10 ? s : Object.assign({}, s, { opts: Object.assign({ hpMul, dmgMul }, s.opts) })));
}

// a fallen or fleeing boss takes its remaining guards with it, so no hidden straggler keeps the room (and the pad) locked
function bossDown(r, b) {
  { const q = b && b.roomId < 900 && r.dungeon.rooms[b.roomId]; if (q && q.type === 'boss' && (b.boss || b.kind === q.bossKind)) q.lootAt = { x: b.pos.x, z: b.pos.z }; }   // its vault appears where it fell
  if (!r.mission || !b || b.roomId >= 900) return; const rm = r.dungeon.rooms[b.roomId]; if (!rm || rm.type !== 'boss' || b.kind !== rm.bossKind) return;
  for (const e of r.combat.enemies) if (e !== b && e.alive && e.roomId === b.roomId) { e.shield = 0; e.takeDamage(e.maxHp * 10, null); }
}

// ---------- run update ----------
// ---------- arrival: the mechs punch through the ceiling cold, take the landing in the knees, then power up. Any input after the landing skips the start-up
const WAKE = 1.5;
function updateDrop(r, dt, skip) {
  const c = r.combat, P = c.player, D = r.drop;
  if (D) {
    if (D.st === 0) { D.st = 1; power.boot(); if (!c.sys.has('shieldcircuit')) P.shDown = true; r.dropIn = new DropIn(scene, c, [P, ...c.allies], () => { buzz([60, 30, 90]); pad.rumble(1, 0.6, 320); }); }
    for (const m of [P, ...c.allies]) m.invuln = Math.max(m.invuln, 0.2);
  }
  if (!r.dropIn.update(dt)) { r.dropIn.dispose(); r.dropIn = null; if (!D) return; }
  if (!D) return;
  if (D.st === 1 && r.dropIn.downT > 0.6) { D.st = 2; D.t = 0; P.waking = true; power.up(WAKE); }
  if (D.st === 2) D.t += dt;
  if ((D.st === 2 && D.t >= WAKE) || (skip && r.dropIn.downT > 0)) { r.drop = null; power.reset(); P.waking = false; P.poweredDown = false; for (const m of [P, ...c.allies]) { m.drop = false; m.lift = 0; } c.shieldPower(true, true); }
}
// how hard the fight is right now, for the score: hostiles that are after you, weighted by size and closeness
let scoreT = 0;
function feedScore(now) {
  if (now - scoreT < 120) return; scoreT = now; const r = run, fight = state === 'run' && r && !r.over;
  if (!fight) { musicState({ mode: 'menu', heat: 0, boss: false, low: false, paused: false, song: rogue && profile.camp ? Math.min(2, profile.camp.act | 0) : 0 }); return; }
  const c = r.combat, P = c.player; setListener(r.camPos.x, r.camPos.z); let x = 0, boss = false;
  for (const e of c.enemies) { if (!e.alive || !e.alerted || (e.ent && !e.ent.done)) continue; const d = Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z); if (d > 65) continue; if (e.boss || e.kind === 'titan') boss = true; x += (0.6 + e.radius) * (e.def.static && d > 40 ? 0.2 : d < 38 ? 1 : 0.45); }
  musicState({ mode: 'run', heat: 1 - Math.exp(-x / 9), boss, low: P.hp < P.maxHp * 0.25 && P.alive, paused: paused || power.dark, env: (r.mission && r.mission.env) || (r.def.id === 'station' ? 'station' : 'dune') });
}
function updateRun(dt) {
  const r = run, { combat, dungeon } = r;
  r.time += dt;
  const frame = input.getFrame();
  const moveIntent = Math.hypot(frame.mx || 0, frame.mz || 0) > 0.2;
  const wantUp = frame.pressed.restart; combat.player.poweredDown = !!(r.bay || r.lift || r.drop);
  if (r.dropIn || r.drop) updateDrop(r, dt, moveIntent || Object.values(frame.pressed).some(Boolean));
  if (combat.player.poweredDown) {   // the mech is held in place; with a Systems Bypass its guns and its aim stay live
    frame.mx = frame.mz = 0; const p = frame.pressed; p.utility = p.ultimate = p.d1 = p.d2 = p.d3 = false;
    if (r.drop || !combat.sys.has('bypass')) { frame.ax = frame.az = 0; for (const k in p) p[k] = false; }
  }
  const events = r.over ? combat.update(dt, { mx: 0, mz: 0, ax: 0, az: 0, pressed: {} }) : combat.update(dt, frame);
  let P = combat.player;

  for (const ev of events) {
    if (ev.type === 'enemyKilled' || ev.type === 'enemyEscaped') bossDown(r, ev.enemy);
    if (ev.type === 'enemyKilled') {
      if (ev.enemy && ev.enemy.champ) { const it = roll(r.def.lootTierBase + 1, r.rng, { minRarity: r.mission && r.mission.difficulty >= 45 ? 2 : 1 }); combat.addPickup('part', 1, ev.enemy.pos.x, ev.enemy.pos.z, it); ui.toast('CHAMPION SLAIN', 'good', 1600); }
      if (rogue && ev.enemy && !ev.enemy.summoned) {   // schematics: enemy mechs, named enemies and bosses
        const e = ev.enemy, rm = e.roomId < 900 && dungeon.rooms[e.roomId], main = rm && rm.type === 'boss' && e.kind === rm.bossKind, m = r.mission || {};
        const n = schemOf((profile.camp && profile.camp.diff) || 1, { mech: MECH_WT[e.kind] | 0, champ: !!e.champ, boss: !main ? '' : m.fort && e.kind === m.boss ? 'fort' : m.actBoss && !m.fort ? 'act' : 'site' }, r.rng()); if (n) combat.addPickup('schem', n, e.pos.x, e.pos.z);
      }
      r.kills++; if (!(ev.enemy && ev.enemy.summoned)) { r.down++; if (ev.enemy && MECH_WT[ev.enemy.kind] && !(r.mission && r.mission.boss === ev.enemy.kind)) r.mechsLeft--; } if (ev.enemy && (ev.enemy.boss || ev.enemy.radius > 2.2)) buzz([20, 30, 45]); else buzz(9);
      { // rare salvage: small enemies are the likeliest to carry a part
        const cost = (ENEMY_KINDS[ev.enemy && ev.enemy.kind] || {}).cost || 3;
        if (!(ev.enemy && (ev.enemy.boss || ev.enemy.summoned)) && r.rng() < (ev.enemy && ev.enemy.mech ? 0.5 : cost <= 2 ? 0.035 : cost <= 4 ? 0.02 : 0.01)) {
          combat.addPickup('part', 1, ev.enemy.pos.x, ev.enemy.pos.z, roll(r.def.lootTierBase, r.rng));
        }
      }
    } else if (ev.type === 'enemyEscaped') {
      r.down++; ui.toast('It escaped. Follow it!', 'warn', 2400); sfx('door'); buzz([30, 40, 30]);
    } else if (ev.type === 'pickup') {
      if (ev.kind === 'scrap') r.scrap += ev.amount;
      else if (ev.kind === 'schem') { r.schem += ev.amount; bank(ev.amount); ui.toast('SCHEMATIC +' + ev.amount, 'good', 1800); sfx('loot', 0.8); buzz([12, 40, 24]); }
      else if (ev.item) { r.loot.push(ev.item); ui.lootToast(ev.item); sfx('loot', 0.7); buzz([12, 40, 24]); }
    } else if (ev.type === 'playerDied') {
      const nx = combat.allies.filter(a => a.squad && a.alive).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; r.fallen.push(r.cid);
      if (nx) { const c = nx.chassisId; dropHold(r); P = combat.takeLead(nx); r.cid = c; input.reset(); ui.toast('YOU LEAD ' + CHASSIS[c].name, 'warn', 2600); sfx('ultimate', 0.6); buzz([30, 40, 30]); }
      else { dropHold(r); ui.toast('MECH DESTROYED', 'bad', 2000); endRun('dead'); }
    } else if (ev.type === 'noLaunch') {
      sfx('ui', 0.6); ui.toast(ev.why === 'empty' ? 'No missiles left. Refill at a repair bay' : ev.why === 'reload' ? 'Missiles reloading' : 'No target for the missiles', 'warn', 1300);
    } else if (ev.type === 'smash') { pad.rumble(0.25 + ev.k * 0.4, 0.2, 110 + ev.k * 120); buzz(12 + ev.k * 30);
    } else if (ev.type === 'ultReady') {
      ui.toast('ULTIMATE READY', 'good', 1500);
    } else if (ev.type === 'allyDown') {
      if (ev.ally.squad) r.fallen.push(ev.ally.chassisId); ui.toast((ev.ally.squad ? CHASSIS[ev.ally.chassisId].name : 'Ally') + ' DOWN', 'bad', 1900);
    } else if (ev.type === 'heatwarn') {
      ui.toast('HEAT 80%', 'warn', 1200); buzz(30);
    } else if (ev.type === 'burning') {
      ui.toast('BURNING UP!', 'bad', 1500); buzz([40, 40, 40]);
    } else if (ev.type === 'overheat') {
      ui.toast('OVERHEAT!', 'bad', 1500); buzz([40, 40, 40]);
    }
  }

  // dungeon events
  for (const ev of dungeon.update(dt, P.pos, r.camPos, P.alive && !(r.dropIn && r.dropIn.t < 4) ? { yaw: P.yaw, view: P.chassis.view, front: P.chassis.viewFront } : null)) {
    if (ev.type === 'fightStart') {
      sfx('door');
      r.fights.add(ev.room);
      const w = ev.room.fight;
      const tier = tierFor(r, ev.room);
      if (ev.room.type === 'boss') { const list = dungeon.nextWave(ev.room); if (list) combat.spawnEnemies(scaleBoss(r, list), ev.room.id, tier); }
      else {
        stageRoom(ev.room, r); ev.room._wt = 0;
        if (w.lurk) for (const e of combat.enemies) if (e.roomId === ev.room.id && e.alive) { e.lurk = false; e.alert(P.pos.x, P.pos.z); }   // the trap closes
      }
      if (ev.room.type === 'boss') ui.toast(bossName(ev.room.bossKind || 'boss'), 'warn', 1800);
      else if (ev.room.title) ui.toast(ev.room.title, 'warn', 1600);
      ev.room._waveToast = w ? w.waves.length : 1;
    }
  }
  for (const rm of dungeon.rooms) if (rm.fight && rm.type !== 'boss' && !rm._staged && Math.hypot(P.pos.x - rm.cx, P.pos.z - rm.cz) < 105) stageRoom(rm, r);
  // a fight that has gone quiet: whoever is left comes looking for you, and after a while turns up close by. Nothing can hide and hold a level up
  combat.quiet += dt;
  if (combat.quiet > 25 && r.fights.size && !r.bay) {
    r.quietN = (r.quietN | 0) + 1; combat.quiet = 13; const left = combat.enemies.filter(e => e.alive && dungeon.rooms[e.roomId] && r.fights.has(dungeon.rooms[e.roomId]) && !e.boss);
    for (const e of left) { if (e.alert) e.alert(P.pos.x, P.pos.z);
      if (r.quietN < 2 || (e.def && (e.def.static || e.def.structure)) || dungeon.los(P.pos.x, P.pos.z, e.pos.x, e.pos.z)) continue;
      const p = dungeon.ambushPoints(P.pos.x, P.pos.z, 20, 34, 1, r.rng)[0]; if (p) { e.pos.x = p.x; e.pos.z = p.z; e.home = { x: p.x, z: p.z }; e._px = undefined; } }
  } else if (combat.quiet < 1) r.quietN = 0;
  for (const room of r.fights) {
    if (room._guns && room._guns.length && ((room._gunT -= dt) <= 0 || combat.aliveInRoom(room.id) === 0)) { combat.spawnEnemies(room._guns.map(t => ({ kind: t.kind, x: t.x, z: t.z, opts: t.opts, entr: 'rise' })), room.id, tierFor(r, room)); room._guns = null; }
    const alive = combat.aliveInRoom(room.id);
    room._wt = (room._wt || 0) + dt;
    const more = room.fight.wave < room.fight.waves.length;
    // hardening reinforcements arrive from off-screen: when the floor is clear, or on a timer that tightens each wave
    if (more && room.type !== 'boss' && (alive === 0 || (room._wt > Math.max(12, 24 - room.fight.wave * 3) && alive < 12))) {
      if (reinforce(room, P, r)) room._wt = 0;
      continue;
    }
    if (alive > 0) continue;
    const wave = room.type === 'boss' ? dungeon.nextWave(room) : null;
    if (wave) {
      combat.spawnEnemies(wave, room.id, tierFor(r, room));
    } else {
      r.fights.delete(room);
      dungeon.fightCleared(room);
      if (room.type === 'boss' && r.mission && r.mission.actBoss && !dungeon.rooms.some(x => x.type === 'boss' && !x.cleared)) { dungeon.unlockExits && dungeon.unlockExits(); sfx('ultimate', 0.7); }
      combat.reviveAllies && combat.reviveAllies();
      combat.coolPlayer(30);
      sfx('door');
    }
  }

  // ambush director
  if (!r.over) {
    r.nextAmbush -= dt;
    if (r.nextAmbush <= 0) {
      if (r.fights.size > 0) r.nextAmbush = 6;
      else if (spawnAmbush(r, P, 0)) {
        r.nextAmbush = (28 + 18 * (1 - Math.exp(-r.ambushN / 9))) * (0.85 + r.rng() * 0.3);   // the gaps widen a little as the waves grow
        ui.toast('Hostile signals closing in!', 'warn', 1800); sfx('lowhp', 0.5);
      } else r.nextAmbush = 5;
    }
  }

  // loot / repair nodes
  if (!r.over) {
    for (const n of dungeon.lootNodes) {
      if (n.taken) continue;
      const dx = n.x - P.pos.x, dz = n.z - P.pos.z;
      if (dx * dx + dz * dz < 3.6 * 3.6) {
        const tier = dungeon.openLoot(n);
        const n_items = n.kind === 'vault' || n.kind === 'depot' ? 3 : n.kind === 'cache' ? 2 : 1;
        for (let i = 0; i < n_items; i++) {
          const item = roll(tier, r.rng, { minRarity: n.minRarity | 0 });
          r.loot.push(item);
          ui.lootToast(item);
        }
        const sc = (15 + tier * 10 + Math.floor(r.rng() * 20)) * (combat.scrapK || 1);
        r.scrap += sc; buzz([12, 40, 24]); combat.lootFx(n.x, n.z);
        sfx('loot');
        if (r.rng() < 0.4 && r.fights.size === 0 && spawnAmbush(r, P, 2 + tier)) ui.toast('Loot beacon! Hostiles inbound', 'warn', 2000);
      }
    }
    updateRepairBays(r, P, dt, moveIntent, wantUp);
    for (const n of dungeon.fuelNodes || []) if (!n.taken && Math.hypot(n.x - P.pos.x, n.z - P.pos.z) < 3.6) {
      dungeon.takeFuel(n); r.fuel++; ui.toast('Fuel cell secured', 'good', 2400); combat.lootFx(n.x, n.z); sfx('loot'); buzz([20, 40, 30]);
    }
    const mp = dungeon.mechPort;
    if (mp && !mp.taken && Math.hypot(mp.x - P.pos.x, mp.z - P.pos.z) < 6) {
      dungeon.takePort(); combat.lootFx(mp.x, mp.z); sfx('ultimate', 0.7); buzz([20, 40, 30]);
      if (r.port) { r.mech = r.port.offer; if (r.port.model) r.port.model.setActive(true); const q = RARITY[r.mech.rarity]; ui.toast('', 'loot r' + r.mech.rarity, 3600, `<span><small>${q.name} mech claimed</small>${CHASSIS[r.mech.cid].name}${r.mech.sk ? ` <em class="skn">+${r.mech.sk.length}<i> skills</i></em>` : ''}</span>`, q.color); }
      else { const it = roll(r.def.lootTierBase + 2, r.rng, { minRarity: 3 }); r.loot.push(it); ui.lootToast(it); }
    }
    if (r.port && r.port.model) { r.port.model.update(dt); r.port.model.root.visible = dungeon.seen(mp.x, mp.z); }
  }

  updateLift(r, P, dt, moveIntent, wantUp);
  if (r.pod && !r.pod.update(dt / (combat.timeScale || 1), combat)) { r.pod.dispose(); r.pod = null; }

  // hud
  let boss = null;
  for (const e of combat.enemies) {
    if (!e.alive || !(e.boss || (dungeon.rooms[e.roomId] && dungeon.rooms[e.roomId].bossKind === e.kind))) continue;
    if (!boss || e.maxHp > boss.max) boss = { hp: e.hp, max: e.maxHp, name: e.barName || bossName(e.kind) };
  }
  if (!boss) { let bd = 40; for (const e of combat.enemies) if ((e.champ || e.mech) && e.alive && e.alerted) { const d = Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z); if (d < bd) { bd = d; boss = { hp: e.hp, max: e.maxHp, name: e.barName }; } } }
  const hud = combat.getHud();
  ui.updateHud(hud, { dungeonName: r.def.name, 
    scrap: r.scrap, lootCount: r.loot.length, boss,
    camp: !!r.mission, squad: r.team.length > 1 ? combat.allies.filter(a => a.squad) : null, remaining: r.mission ? Math.max(0, r.mechsLeft) : null, fuelHere: spot(dungeon.fuelNodes && dungeon.fuelNodes[0]), portHere: spot(dungeon.mechPort), padLocked: !!(dungeon.exitPads[0] && dungeon.exitPads[0].locked) });
  power.update(dt, hud.groups);
  ui.updateMinimap(dungeon, { x: P.pos.x, z: P.pos.z, yaw: P.yaw }, combat.getMinimapEntities());
  if (hud.hp / hud.maxHp < 0.25 && r.time - r.lowHpWarn > 4 && !r.over) { r.lowHpWarn = r.time; sfx('lowhp'); }
  if (P._lastHp !== undefined && P.hp < P._lastHp) { const hit = Math.min(1, (P._lastHp - P.hp) / (P.maxHp * 0.25)); ui.flashDamage(hit); post.hurt = Math.max(post.hurt, 0.25 + hit * 0.75); buzz(15 + hit * 45); }
  P._lastHp = P.hp;

  // camera: close in the start room, zooms out after leaving; leads toward facing direction
  post.hurt *= Math.exp(-dt * 5); { const hr = P.overheated ? 1 : Math.max(0, (hud.heat / hud.maxHeat - 0.7) / 0.3); post.heat += (Math.min(1, hr) - post.heat) * Math.min(1, dt * 4); }
  const shake = (combat.shakeAmt || 0) * settings.shake * SHAKE;
  if (!r.left) {
    const sr = dungeon.rooms.find(x => x.type === 'start');
    if (sr && (Math.abs(P.pos.x - sr.cx) > sr.w / 2 + 1 || Math.abs(P.pos.z - sr.cz) > sr.d / 2 + 1)) r.left = true;
  }
  const held = r.bay || r.lift || r.drop || (r.over && r.lifter), wide = !held ? 1 : r.drop ? -0.2 : combat.sys.has('bypass') ? 0.8 : r.bay ? 0.22 : 0.36;   // closer while the mech is being worked on
  r.zoom += (wide - r.zoom) * Math.min(1, dt * 1.6);
  const H = 26 + (r.zoom) * 28, back = H * 0.63;
  // visible ground footprint (approx) -> mech sits ~30% from the edge opposite facing => centre is 20% of view ahead
  const visH = 2 * H * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.25;
  const visW = visH * camera.aspect;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  const lead = held ? 0.15 : Math.min(1, r.zoom * 0.35 + 0.65);
  const wantX = P.pos.x + fx * visW * 0.2 * lead, wantZ = P.pos.z + fz * visH * 0.2 * lead;
  const k = Math.min(1, dt * (held ? 1.5 : 0.75));
  r.camPos.x += (wantX - r.camPos.x) * k;
  r.camPos.z += (wantZ - r.camPos.z) * k;
  // footfall: the whole view drops on impact and springs back, tilting towards the foot that landed; scaled with height so it looks the same at any zoom
  if (combat.stepAt !== r.stepSeen) { r.stepSeen = combat.stepAt; if (combat.stepAt >= 0) pad.rumble(0.05 + combat.stepKick * 0.05, 0, 45 + combat.stepKick * 14); }
  const st = combat.time - combat.stepAt, jolt = st < 0.4 ? combat.stepKick * settings.shake * SHAKE * Math.exp(-st * 13) * Math.cos(st * 30) : 0, jz = jolt * H * 0.0085;
  camera.position.set(r.camPos.x + (Math.random() - 0.5) * shake, H + (Math.random() - 0.5) * shake * 0.5, r.camPos.z + back + jz + (Math.random() - 0.5) * shake);
  camera.lookAt(r.camPos.x, 0, r.camPos.z + jz); if (jolt) camera.rotateZ(jolt * 0.0024 * combat.stepSide);
  camera.updateMatrixWorld();
  r.mechPos = P.pos;
}

// mouse aim: cast the pointer onto the ground plane and aim from the mech's actual position (the camera leads, so the mech is not screen-centre)
const _aimRay = new THREE.Raycaster(), _aimV = new THREE.Vector2(), _aimHit = new THREE.Vector3(), _aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
input.aimFn = (cx, cy) => {
  if (!run || !run.mechPos) return null;
  const rect = canvas.getBoundingClientRect(); if (!rect.width) return null;
  _aimV.set(((cx - rect.left) / rect.width) * 2 - 1, -(((cy - rect.top) / rect.height) * 2 - 1));
  _aimRay.setFromCamera(_aimV, camera);
  if (!_aimRay.ray.intersectPlane(_aimPlane, _aimHit)) return null;
  const dx = _aimHit.x - run.mechPos.x, dz = _aimHit.z - run.mechPos.z, m = Math.hypot(dx, dz);
  return m > 1.2 ? { ax: dx / m, az: dz / m } : null;
};

// ---------- loop ----------
let last = performance.now(), due = 0;
function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden) { last = now; return; }
  pad.poll(now);
  const menu = state === 'menu' || ui.libOpen;   // the library can also open over a paused run
  if (menu && now - last < 30) return;   // the hangar runs at ~30 fps: cool phone, long battery
  if (!menu) {   // 60 a second is enough on any screen (a 120 Hz phone would draw everything twice); a paused picture barely needs drawing at all
    if (state === 'run' && paused ? now - last < 95 : now < due - 1.5) return; due = Math.max(due + 1000 / 61.5, now);
  }
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; feedScore(now);
  if (state === 'run' && !paused && !FIXED[settings.gfx]) autoQ.frame(raw);
  if (state === 'run' && run && !paused) updateRun(dt * (run.combat && run.combat.timeScale || 1));
  LEVEL_FX.uTime.value = now / 1000; if (!menu) { const pp = state === 'run' && run && run.combat && run.combat.player ? run.combat.player.pos : null; LEVEL_FX.uPlayer.value.set(pp ? pp.x : 1e5, 0, pp ? pp.z : 1e5); }
  { const f = document.getElementById('deathflash'); if (f) f.style.opacity = state === 'run' && run && run.combat ? Math.min(1, run.combat.deathFlash || 0) : 0; }
  if (menu) { post.hurt = post.heat = 0; if (ui.el.menu.dataset.tab === 'map') return;   /* the star map covers the hangar */ hangar.update(dt, camera.aspect, viewH); if (title && !title.done) { title.resize(renderer.domElement.width, renderer.domElement.height); title.update(Math.min(0.3, raw)); if (!title.opening && !title.done) { if (ui.wantsStage()) title.start(hangar.scene); else { post.render(title.scene, title.cam, now / 1000); return; } } } if (ui.wantsStage()) post.render(hangar.scene, hangar.camera, now / 1000); }
  else post.render(scene, camera, now / 1000);
}
requestAnimationFrame(frame);
window.addEventListener('pointerdown', () => unlockAudio(), { once: true });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') ui.togglePause(); });
window.__game = { title, audio: audioDebug, camera, post, renderer, hangar, settings, resize, get run() { return run; }, input, step: (dt) => updateRun(dt), handlers, endRun, grantMech, missionFor, render: () => post.render(scene, camera, performance.now() / 1000), get rogue() { return rogue; }, get profile() { return profile; }, startRun, ui, pad, THREE };

toMenu(); setTimeout(prewarmFoes, 900);
