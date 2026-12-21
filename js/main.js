import * as THREE from 'three';
import { CHASSIS, DUNGEONS, ENEMY_KINDS, SAVE_KEY, OLD_SAVE_KEYS, computeStats, makeRng, DEFAULT_SYSTEMS, newProfile, migrateProfile, enabledItems, enabledOn, toggleItem, equipWeapon, equipItem, unequipItem, weaponItems, superItem, sanitizeWeapons, syncGroups, ensureWeapons, CLASS_LABEL, MODELS, SUPER_MODELS, makeComponent, makeSuper, COMP_ORDER, RARITY } from './data.js';
import { createDungeon } from './world.js';
import { Combat } from './combat.js';
import { rollLoot } from './enemies.js';
import { Input } from './input.js';
import { UI } from './ui.js';
import { sfx, unlockAudio, setMusic, setMasterVolume } from './audio.js';

const root = document.getElementById('game');
const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const camera = new THREE.PerspectiveCamera(44, 1, 0.5, 500);
let scene = new THREE.Scene();

function resize() {
  const w = root.clientWidth || 400, h = root.clientHeight || 700;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(root); window.addEventListener('resize', resize); resize();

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
let rogue = null;   // { dead } while a roguelite run is the active profile
const settings = Object.assign({ volume: 0.6, music: true, allies: 0 }, (() => { try { return JSON.parse(localStorage.getItem(SET_KEY)) || {}; } catch (e) { return {}; } })());
setMasterVolume(settings.volume);
const save = () => { try { localStorage.setItem(rogue ? ROGUE_KEY : SAVE_KEY, JSON.stringify(profile)); } catch (e) {} };
const saveSettings = () => { try { localStorage.setItem(SET_KEY, JSON.stringify(settings)); } catch (e) {} };
let paused = false;
const rpick = (a, r = Math.random) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];

// roguelite profile: one mech, its stock weapons, nothing else (no components, no spare loot)
function addMech(p, cid, minimal) {
  if (p.owned && !p.owned.includes(cid)) p.owned.push(cid);
  if (p.loadouts[cid]) return;
  const tmp = { stash: [], loadouts: {} }; ensureWeapons(tmp);
  const keep = (id) => id.startsWith(`st_w_${cid}_`) || id === `st_s_${cid}` || (!minimal && id.startsWith(`st_${cid}_`));
  for (const it of tmp.stash) if (keep(it.id) && !p.stash.some(x => x.id === it.id)) p.stash.push(it);
  const lo = tmp.loadouts[cid], out = (p.loadouts[cid] = { weapons: lo.weapons.slice(), super: lo.super });
  if (!minimal) for (const t of COMP_ORDER) if (lo[t]) out[t] = lo[t].slice();
}
function makeRogueProfile(cid) {
  const p = { v: 5, rogue: true, scrap: 0, stash: [], loadouts: {}, lastChassis: cid, lastDungeon: 'outpost', runs: 0, extractions: 0, owned: [], openDungeons: [Object.keys(DUNGEONS)[0]] };
  addMech(p, cid, true); return p;
}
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
  for (const cid of Object.keys(CHASSIS)) addMech(profile, cid, false);
  const add = (it) => { if (!profile.stash.some(x => x.id === it.id)) profile.stash.push(it); };
  for (let r = 0; r < RARITY.length; r++) {
    for (const t of COMP_ORDER) for (const m of MODELS[t]) add(makeComponent(t, m.id, r, 1 + r, Math.random, { id: `dbg_${t}_${m.id}_${r}` }));
    for (const m of MODELS.weapon) add(makeComponent('weapon', m.id, r, 1 + r, Math.random, { id: `dbg_w_${m.id}_${r}` }));
    for (const m of SUPER_MODELS) add(makeSuper(m.id, r, 1 + r, Math.random, { id: `dbg_s_${m.id}_${r}` }));
  }
  profile.scrap = Math.max(profile.scrap || 0, 9999);
  if (profile.openDungeons) profile.openDungeons = Object.keys(DUNGEONS);
  save(); return `Unlocked everything: ${profile.stash.length} items, all mechs, all dungeons.`;
}

// ---------- ui ----------
const input = new Input(root);
const handlers = {
  onStart: (chassisId, dungeonId) => startRun(chassisId, dungeonId),
  inRun: () => state === 'run' && !!run,
  onPause: (v) => setPaused(v),
  getSettings: () => settings,
  onSetting: (k, v) => { settings[k] = v; saveSettings(); if (k === 'volume') setMasterVolume(v); if (k === 'music' && state === 'run') setMusic(v); },
  onAbandon: () => abandonRun(),
  onModeSelect: () => { if (rogue) save(); rogue = null; profile = armory; ui.showModeSelect(); },
  onRogueInfo: () => ({ saved: !!localStorage.getItem(ROGUE_KEY) }),
  onRogueNew: () => Object.keys(CHASSIS).sort(() => Math.random() - 0.5).slice(0, 3),
  onRoguePick: (cid) => { rogue = { dead: false }; profile = makeRogueProfile(cid); save(); return profile; },
  onRogueContinue: () => { try { const p = JSON.parse(localStorage.getItem(ROGUE_KEY) || 'null'); if (p && p.rogue) { rogue = { dead: false }; profile = p; return p; } } catch (e) {} return null; },
  onArmory: () => { rogue = null; profile = armory; return profile; },
  onDebug: (what, a = {}) => {
    if (what === 'mech') { addMech(profile, a.id, !!profile.rogue); save(); return `Added ${CHASSIS[a.id].name}.`; }
    if (what === 'mechAll') { for (const cid of Object.keys(CHASSIS)) addMech(profile, cid, !!profile.rogue); save(); return 'Added every mech.'; }
    if (what === 'loot') return debugLoot(a.kind, a.rarity, a.n);
    if (what === 'unlockAll') return debugUnlockAll();
    return '';
  },
  onToggle: (chassisId, itemId) => { const r = toggleItem(profile, chassisId, itemId); save(); return r; },
  onEquipWeapon: (chassisId, idx, itemId) => { const r = equipWeapon(profile, chassisId, idx, itemId); save(); return r; },
  onEquipItem: (chassisId, itemId) => { const r = equipItem(profile, chassisId, itemId); save(); return r; },
  onUnequipItem: (chassisId, itemId) => { const r = unequipItem(profile, chassisId, itemId); save(); return r; },
  onSell: (itemId) => {
    if (enabledOn(profile, itemId)) return;
    const i = profile.stash.findIndex(x => x.id === itemId);
    if (i >= 0) { profile.scrap += profile.stash[i].value || 10; profile.stash.splice(i, 1); }
    save(); ui.showMenu(profile);
  },
  onExtractContinue: () => toMenu(),
  onSave: () => save(),
  onRetry: () => startRun(profile.lastChassis, profile.lastDungeon),
  onMenu: () => toMenu(),
};
const ui = new UI(root, handlers);

let state = 'menu';
let run = null;

function toMenu() {
  teardown();
  state = 'menu'; paused = false;
  ui.showHud(false); input.setEnabled(false);
  if (rogue && rogue.dead) { rogue = null; profile = armory; ui.showModeSelect(); return; }
  ui.showMenu(profile);
}

function setPaused(v) {
  if (state !== 'run' || !run) { paused = false; return; }
  paused = !!v; input.setEnabled(!paused); if (!paused) input.reset();
}
function abandonRun() {
  if (!run) return;
  const r = run; r.over = true; paused = false;
  if (rogue) { rogue.dead = true; try { localStorage.removeItem(ROGUE_KEY); } catch (e) {} }
  else { profile.scrap += Math.floor(r.scrap / 2); save(); }
  toMenu();
}

function teardown() {
  if (run) { run.combat.dispose(); run.dungeon.dispose(); }
  run = null;
  scene = new THREE.Scene();
}

function startRun(chassisId, dungeonId) {
  unlockAudio(); setMusic(settings.music !== false);
  teardown(); paused = false;
  profile.lastChassis = chassisId; profile.lastDungeon = dungeonId; profile.runs++; save();
  const def = DUNGEONS[dungeonId];
  const seed = (def.seed * 7919 + Math.floor(Math.random() * 100000)) >>> 0;
  const rng = makeRng(seed ^ 0x9e3779b9);
  const dungeon = createDungeon(scene, dungeonId, seed);
  const others = Object.keys(CHASSIS).filter(k => k !== chassisId);
  const allyIds = others.sort(() => rng() - 0.5).slice(0, Math.max(0, Math.min(2, settings.allies | 0)));   // no allies unless the debug setting asks for them
  const items = enabledItems(profile, chassisId);
  const unfit = sanitizeWeapons(profile, chassisId); if (unfit.length) save();   // adapter/rig disabled: those weapons return to the stash
  const wItems = weaponItems(profile, chassisId), sItem = superItem(profile, chassisId), wst = computeStats(chassisId, items, wItems, sItem);
  const loadout = { chassisId, mods: wst.mods, allyIds, systems: wst.sys, groups: syncGroups(profile, chassisId), items, weapons: wst.weapons, ultimate: wst.ultimate };   // ultimate: null = none, else {id, powerMult, chargeMult, rarity}
  if (unfit.length) setTimeout(() => run && ui.toast(unfit.map(w => w.name).join(', ') + ' unequipped: not mountable', 'warn', 3500), 3000);
  const combat = new Combat(scene, dungeon, loadout, rng);
  combat.player.pos.x = dungeon.spawn.x; combat.player.pos.z = dungeon.spawn.z;
  combat.player.mesh && combat.player.mesh.position.set(dungeon.spawn.x, 0, dungeon.spawn.z);
  allyIds.forEach((_, i) => { const a = combat.allies[i]; if (a) { a.pos.x = dungeon.spawn.x + (i ? 4 : -4); a.pos.z = dungeon.spawn.z + 3; a.mesh && a.mesh.position.set(a.pos.x, 0, a.pos.z); } });
  run = { def, dungeon, combat, rng, loot: [], scrap: 0, extract: 0, time: 0, camPos: new THREE.Vector3(dungeon.spawn.x, 0, dungeon.spawn.z), left: false, zoom: 1, over: false, kills: 0, lowHpWarn: 0, fights: new Set(), nextAmbush: 28, ambushN: 0 };
  camera.position.set(dungeon.spawn.x, 26, dungeon.spawn.z + 16);
  state = 'run';
  ui.hideMenu(); ui.showHud(true); input.reset(); input.setEnabled(true);
  ui.setMinimapExpanded(false);
  ui.toast(def.name, 'info', 2200);
  for (const it of profile.stash) if (it.isNew) delete it.isNew;   // red NEW dots clear on launch
  { const st = wst; if (st.over) setTimeout(() => run && ui.toast('OVERWEIGHT ' + Math.round((st.load - 1) * 100) + '%: speed and turn \u2212' + Math.round(st.pen * 100) + '%', 'warn', 4000), 1200); }
}

function endRun(type) {
  if (!run || run.over) return;
  run.over = true;
  const r = run;
  const half = type === 'dead';
  const scrap = half ? Math.floor(r.scrap / 2) : r.scrap;
  profile.scrap += scrap;
  let loot = [];
  if (!half) {
    loot = r.loot; for (const it of loot) it.isNew = true; profile.stash.push(...loot); profile.extractions++;
    if (rogue && profile.openDungeons) { const ids = Object.keys(DUNGEONS), nx = ids[ids.indexOf(r.def.id) + 1]; if (nx && !profile.openDungeons.includes(nx)) profile.openDungeons.push(nx); }
  }
  if (rogue && half) { rogue.dead = true; try { localStorage.removeItem(ROGUE_KEY); } catch (e) {} } else save();
  input.setEnabled(false);
  sfx(half ? 'death' : 'loot');
  const info = { type, loot, scrap, kills: r.kills | 0, dungeonName: r.def.name, rogue: !!rogue };
  setTimeout(() => { state = 'result'; ui.showHud(false); ui.showResult(info); }, half ? 1500 : 200);
}


// ---------- ambush director: escalating roaming waves, no safe place to retreat ----------
function spawnAmbush(r, P, extra) {
  const { combat, dungeon, def } = r;
  const t = r.time;
  const depth = Math.min(4, Math.floor(t / 80));
  let alive = 0; for (const e of combat.enemies) if (e.alive && e.roomId >= 900) alive++;
  const cap = 10 + Math.min(8, Math.floor(t / 90));
  if (alive >= cap) return false;
  let budget = (3 + t / 40 + (extra || 0)) * (r.ambushN < 3 ? 2 / 3 : 1);   // first hunting waves are 2/3 size
  const kinds = Object.keys(ENEMY_KINDS).filter(k => k !== 'boss' && k !== 'titan' && ENEMY_KINDS[k].minDepth <= depth + 1);
  const picks = [];
  while (budget > 0 && picks.length < cap - alive) {
    const k = r.rng.pick(kinds); const c = ENEMY_KINDS[k].cost;
    if (c > budget + 1) { if (r.rng() < 0.3) break; continue; }
    picks.push(k); budget -= c;
  }
  if (!picks.length) return false;
  const groups = Math.min(3, 1 + Math.floor(picks.length / 3));
  // prefer spawn points well off-screen (they arrive hunting); otherwise stage a visible entrance
  let pts = dungeon.ambushPoints ? dungeon.ambushPoints(P.pos.x, P.pos.z, 72, 140, groups, r.rng) : [];
  pts = pts.filter(p => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) >= 66);
  let theatrical = false;
  if (!pts.length) { pts = dungeon.ambushPoints ? dungeon.ambushPoints(P.pos.x, P.pos.z, 22, 70, groups, r.rng) : []; theatrical = true; }
  if (!pts.length) return false;
  const ENTR = ['drop', 'rise', 'burst', 'cloak', 'door'];
  const roomId = 900 + (r.ambushN++);
  const list = picks.map((kind, i) => { const p = pts[i % pts.length]; return { kind, x: p.x + (r.rng() - 0.5) * 6, z: p.z + (r.rng() - 0.5) * 6, entr: theatrical ? ENTR[Math.floor(r.rng() * ENTR.length)] : undefined }; });
  combat.spawnEnemies(list, roomId, def.lootTierBase + Math.floor(t / 120));
  for (const e of combat.enemies) if (e.roomId === roomId && e.alert) e.alert(P.pos.x, P.pos.z);
  return true;
}

// room-fight waves: ~90% of units arrive from off-screen points (hunting); turrets/boss and the odd 10% keep their placed spot
function offscreenWave(list, P, r, isBoss) {
  if (!list || isBoss) return list;
  const need = list.filter(s => s.kind !== 'turret' && r.rng() < 0.9);
  if (!need.length) return list;
  const pts = r.dungeon.ambushPoints ? r.dungeon.ambushPoints(P.pos.x, P.pos.z, 68, 150, Math.min(4, 1 + Math.floor(need.length / 3)), r.rng).filter(p => Math.hypot(p.x - P.pos.x, p.z - P.pos.z) >= 64) : [];
  if (!pts.length) return list;
  let i = 0;
  return list.map(s => { if (!need.includes(s)) return s; const p = pts[i++ % pts.length]; return { kind: s.kind, x: p.x + (r.rng() - 0.5) * 6, z: p.z + (r.rng() - 0.5) * 6 }; });
}

// garrison: wave 1 of a fight room is already standing on its far side (behind cover) when you get there; it streams in while you are still ~100m away
const SMALL = new Set(['drone', 'trooper', 'charger']);
function stageRoom(room, r) {
  if (room._staged || !room.fight) return; room._staged = true;
  const list = r.dungeon.nextWave(room); if (!list) return;
  const tier = room.depth + r.def.lootTierBase;
  room._turrets = list.filter(s => s.kind === 'turret');
  r.combat.spawnEnemies(list.filter(s => s.kind !== 'turret'), room.id, tier);
}
// small units that blow out of the room's wall to reveal a closet / hall
function wallBursts(room, P, r, small) {
  const out = [];
  for (const s of small) {
    let best = null;
    for (let t = 0; t < 10; t++) {
      const side = Math.floor(r.rng() * 4), D = 9.5; let x, z, yaw;
      if (side === 0) { x = room.minX + 8 + r.rng() * (room.w - 16); z = room.minZ + D; yaw = 0; }
      else if (side === 1) { x = room.minX + 8 + r.rng() * (room.w - 16); z = room.maxZ - D; yaw = Math.PI; }
      else if (side === 2) { z = room.minZ + 8 + r.rng() * (room.d - 16); x = room.minX + D; yaw = Math.PI / 2; }
      else { z = room.minZ + 8 + r.rng() * (room.d - 16); x = room.maxX - D; yaw = -Math.PI / 2; }
      if (r.dungeon.walkable && !r.dungeon.walkable(x, z, 3)) continue;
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
  const combat = r.combat, tier = room.depth + r.def.lootTierBase;
  let rest = list, bursts = [];
  if (room.fight.wave >= 2 && r.rng() < 0.45) {
    const small = list.filter(s => SMALL.has(s.kind)).slice(0, 3);
    if (small.length >= 2) { bursts = wallBursts(room, P, r, small); rest = list.filter(s => !small.includes(s)); }
  }
  const placed = offscreenWave(rest, P, r, false);
  combat.spawnEnemies(placed.concat(bursts), room.id, tier);
  for (const e of combat.enemies) if (e.roomId === room.id && e.alive && !e.ent && e.alert && Math.hypot(e.pos.x - P.pos.x, e.pos.z - P.pos.z) > 55) e.alert(P.pos.x, P.pos.z);
  return true;
}

// ---------- repair bays: stand in one 3 s to power up, heal from a finite pool, 2 s to release ----------
const BAY_UP = 3, BAY_DOWN = 2, BAY_RATE = 0.12, BAY_R = 2.6;
function updateRepairBays(r, P, dt, moveIntent) {
  const { dungeon, combat } = r;
  let active = null;
  for (const n of dungeon.repairNodes) {
    if (n.used) continue;
    const dx = n.x - P.pos.x, dz = n.z - P.pos.z, d = Math.hypot(dx, dz);
    if (!n.armed && d > BAY_R * 1.8) n.armed = true; // must step off before re-entering
    if (n.phase === 0) {
      const need = P.hp < P.maxHp * 0.995 || P.heat > 15;
      if (n.armed && need && P.alive && d < BAY_R && !moveIntent) {
        n.idleT += dt;
        if (n.idleT > 0.3) { n.phase = 1; n.prog = 0; n.armed = false; r.bay = n; ui.toast('Repair bay powering up…', 'good', 2200); sfx('vent', 0.5); }
      } else n.idleT = 0;
    }
    if (n.phase === 0) { dungeon.setRepairState(n, 0, 0); continue; }
    active = n; r.bay = n;
    // hold the mech on the pad
    P.pos.x += dx * Math.min(1, dt * 5); P.pos.z += dz * Math.min(1, dt * 5);
    const wantsOut = moveIntent;
    if (n.phase === 1) {
      n.prog = Math.min(1, n.prog + dt / BAY_UP);
      if (wantsOut && n.prog < 1) { n.phase = 3; n.prog = n.prog; }
      else if (n.prog >= 1) { n.phase = 2; sfx('heal', 0.6); }
    } else if (n.phase === 2) {
      const amt = Math.min(BAY_RATE * dt, n.pool);
      P.hp = Math.min(P.maxHp, P.hp + amt * P.maxHp); n.pool -= amt;
      combat.coolPlayer(0); P.heat = Math.max(0, P.heat - 40 * dt);
      n.fxT = (n.fxT || 0) - dt; if (n.fxT <= 0) { n.fxT = 0.35; combat.spawnFx('heal', P.pos.x, P.pos.z, { count: 3 }); }
      if (wantsOut || n.pool <= 0.0001 || (P.hp >= P.maxHp * 0.999 && P.heat < 2)) { n.phase = 3; n.prog = 1; ui.toast(n.pool <= 0.0001 ? 'Repair bay depleted' : 'Powering down…', 'warn', 1500); }
    }
    if (n.phase === 3) {
      n.prog = Math.max(0, n.prog - dt / BAY_DOWN);
      if (n.prog <= 0) { n.phase = 0; n.idleT = 0; r.bay = null; if (n.pool <= 0.0001) dungeon.useRepair(n); dungeon.setRepairState(n, 0, 0); continue; }
    }
    dungeon.setRepairState(n, n.phase, n.prog);
  }
  if (!active) r.bay = null;
}

// ---------- run update ----------
function updateRun(dt) {
  const r = run, { combat, dungeon } = r;
  r.time += dt;
  const frame = input.getFrame();
  const moveIntent = Math.hypot(frame.mx || 0, frame.mz || 0) > 0.2;
  if (r.bay && !combat.player.alive) r.bay = null;
  combat.player.poweredDown = !!r.bay;
  if (r.bay) { frame.mx = 0; frame.mz = 0; } // the bay holds the mech while it powers up / down
  const events = r.over ? combat.update(dt, { mx: 0, mz: 0, ax: 0, az: 0, pressed: {} }) : combat.update(dt, frame);
  const P = combat.player;

  for (const ev of events) {
    if (ev.type === 'enemyKilled') {
      r.kills++;
      { // rare salvage: small enemies are the likeliest to carry a part
        const cost = (ENEMY_KINDS[ev.enemy && ev.enemy.kind] || {}).cost || 3;
        if (!(ev.enemy && ev.enemy.boss) && r.rng() < (cost <= 2 ? 0.035 : cost <= 4 ? 0.02 : 0.01)) {
          const item = rollLoot(r.def.lootTierBase, r.rng); r.loot.push(item);
          ui.toast('Salvaged: ' + item.name, 'loot', 2200); sfx('loot', 0.5);
        }
      }
    } else if (ev.type === 'pickup') {
      if (ev.kind === 'scrap') r.scrap += ev.amount;
    } else if (ev.type === 'playerDied') {
      ui.toast('MECH DESTROYED', 'bad', 2000);
      endRun('dead');
    } else if (ev.type === 'ultReady') {
      ui.toast('ULTIMATE READY', 'good', 1500);
    } else if (ev.type === 'allyDown') {
      ui.toast('Ally mech down!', 'warn', 1500);
    } else if (ev.type === 'overheat') {
      ui.toast('OVERHEAT!', 'bad', 1500);
    }
  }

  // dungeon events
  for (const ev of dungeon.update(dt, P.pos)) {
    if (ev.type === 'fightStart') {
      sfx('door');
      r.fights.add(ev.room);
      const w = ev.room.fight;
      const tier = ev.room.depth + r.def.lootTierBase;
      if (ev.room.type === 'boss') { const list = dungeon.nextWave(ev.room); if (list) combat.spawnEnemies(list, ev.room.id, tier); }
      else {
        stageRoom(ev.room, r); ev.room._wt = 0;
        if (ev.room._turrets && ev.room._turrets.length) { combat.spawnEnemies(ev.room._turrets.map(t => ({ kind: t.kind, x: t.x, z: t.z, entr: 'rise' })), ev.room.id, tier); ev.room._turrets = null; }
      }
      if (ev.room.type === 'boss') ui.toast('WARDEN PRIME', 'warn', 1500);
      ev.room._waveToast = w ? w.waves.length : 1;
    }
  }
  for (const rm of dungeon.rooms) if (rm.type === 'combat' && !rm._staged && Math.hypot(P.pos.x - rm.cx, P.pos.z - rm.cz) < 105) stageRoom(rm, r);
  for (const room of r.fights) {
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
      combat.spawnEnemies(wave, room.id, room.depth + r.def.lootTierBase);
    } else {
      r.fights.delete(room);
      dungeon.fightCleared(room);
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
        r.nextAmbush = Math.max(11, 36 - r.time / 18) * (0.8 + r.rng() * 0.4);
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
        const n_items = n.kind === 'vault' ? 3 : n.kind === 'cache' ? 2 : 1;
        for (let i = 0; i < n_items; i++) {
          const item = rollLoot(tier, r.rng);
          r.loot.push(item);
          ui.toast(item.type === 'weapon' ? `${item.name} [${item.slotKind === 'super' ? 'SUPER \u00B7 ' : ''}${CLASS_LABEL[item.wclass] || 'WEAPON'}]` : item.name, 'loot', 2200);
        }
        const sc = 15 + tier * 10 + Math.floor(r.rng() * 20);
        r.scrap += sc;
        sfx('loot');
        if (r.rng() < 0.4 && r.fights.size === 0 && spawnAmbush(r, P, 2 + tier)) ui.toast('Loot beacon! Hostiles inbound', 'warn', 2000);
      }
    }
    updateRepairBays(r, P, dt, moveIntent);
  }

  // extraction
  let onPad = false;
  const inRoom = null;
  for (const pad of dungeon.exitPads) {
    const dx = pad.x - P.pos.x, dz = pad.z - P.pos.z;
    if (dx * dx + dz * dz < pad.r * pad.r) onPad = true;
  }
  if (onPad && !inRoom && !r.over) {
    r.extract += dt;
    if (r.extract >= 2.2) { ui.toast('EXTRACTED', 'good', 1500); endRun('extracted'); }
  } else r.extract = Math.max(0, r.extract - dt * 2);

  // hud
  let boss = null;
  for (const e of combat.enemies) if (e.boss && e.alive) boss = { hp: e.hp, max: e.maxHp, name: 'WARDEN PRIME' };
  const hud = combat.getHud();
  ui.updateHud(hud, { dungeonName: r.def.name, 
    scrap: r.scrap, lootCount: r.loot.length, extractFrac: Math.min(1, r.extract / 2.2), boss });
  ui.updateMinimap(dungeon, { x: P.pos.x, z: P.pos.z, yaw: P.yaw }, combat.getMinimapEntities());
  if (hud.hp / hud.maxHp < 0.25 && r.time - r.lowHpWarn > 4 && !r.over) { r.lowHpWarn = r.time; sfx('lowhp'); }
  if (P._lastHp !== undefined && P.hp < P._lastHp) ui.flashDamage(Math.min(1, (P._lastHp - P.hp) / (P.maxHp * 0.25)));
  P._lastHp = P.hp;

  // camera: close in the start room, zooms out after leaving; leads toward facing direction
  const shake = combat.shakeAmt || 0;
  if (!r.left) {
    const sr = dungeon.rooms.find(x => x.type === 'start');
    if (sr && (Math.abs(P.pos.x - sr.cx) > sr.w / 2 + 1 || Math.abs(P.pos.z - sr.cz) > sr.d / 2 + 1)) r.left = true;
  }
  r.zoom = (r.zoom || 0) + (1 - (r.zoom || 0)) * Math.min(1, dt * 1.6);
  const H = 26 + (r.zoom) * 28, back = H * 0.63;
  // visible ground footprint (approx) -> mech sits ~30% from the edge opposite facing => centre is 20% of view ahead
  const visH = 2 * H * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 1.25;
  const visW = visH * camera.aspect;
  const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw);
  const lead = Math.min(1, r.zoom * 0.35 + 0.65);
  const wantX = P.pos.x + fx * visW * 0.2 * lead, wantZ = P.pos.z + fz * visH * 0.2 * lead;
  const k = Math.min(1, dt * 0.75);
  r.camPos.x += (wantX - r.camPos.x) * k;
  r.camPos.z += (wantZ - r.camPos.z) * k;
  camera.position.set(r.camPos.x + (Math.random() - 0.5) * shake, H + (Math.random() - 0.5) * shake * 0.5, r.camPos.z + back + (Math.random() - 0.5) * shake);
  camera.lookAt(r.camPos.x, 0, r.camPos.z);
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
let last = performance.now();
import { LEVEL_FX } from './levelfx.js';
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'run' && run && !paused) updateRun(dt * (run.combat && run.combat.timeScale || 1));
  LEVEL_FX.uTime.value = now / 1000; { const pp = state === 'run' && run && run.combat && run.combat.player ? run.combat.player.pos : null; LEVEL_FX.uPlayer.value.set(pp ? pp.x : 1e5, 0, pp ? pp.z : 1e5); }
  { const f = document.getElementById('deathflash'); if (f) f.style.opacity = state === 'run' && run && run.combat ? Math.min(1, run.combat.deathFlash || 0) : 0; }
  if (state === 'run' || state === 'result') renderer.render(scene, camera);
  else renderer.clear();
}
requestAnimationFrame(frame);
window.addEventListener('pointerdown', () => unlockAudio(), { once: true });
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') ui.togglePause(); });
window.__game = { camera, get run() { return run; }, get profile() { return profile; }, startRun, ui, THREE };

toMenu();
