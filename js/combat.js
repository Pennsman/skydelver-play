// Skydelver combat: player mech, allies, weapons/heat/autofire, abilities, projectiles, fx, pickups.
import * as THREE from 'three';
import { weaponMod, treeAbility } from './skilltree.js';
import { CHASSIS, FIRE_CONE_DEG, computeMods, computeStats, chassisFor, SYSTEMS, defaultGroups, SHIELD_LOCK, SHOCK_MULT, MELT_PASS, DMG_TYPES, dmgType, viewEdges, slotList, RARITY } from './data.js';
import { SysFx } from './sysfx.js';
import { createEnemy, rollDrops, SH_V, SH_F } from './enemies.js';
import { champUpdate, champDown } from './champions.js';
import { sfx, sfxAt } from './audio.js';
import { Flames, lookOf, makeShot, dressShot, tickShot } from './shots.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

// ---------------------------------------------------------------------------------------------
// Tables
// ---------------------------------------------------------------------------------------------
const ESFX = { bullet: 'eshot', laser: 'eshot', plasma: 'eplasma', rail: 'erail', missile: 'missile', shell: 'spore' };   // enemy guns by projectile kind
// Every number here is the real one in play for a common weapon (damage and heat per shot, shots per second, metres). Items and mods multiply it.
// uses: missiles. Each use launches `count` warheads; reloadT runs between uses; repair bays refill them. melee: swings at everything in the cone within `range` of the hull.
export const WEAPONS = {
  autocannon: { id: 'autocannon', name: 'Autocannon', dmg: 3, rate: 20, range: 60, heat: 0.4, ammo: 120, reloadT: 10, speed: 62, kind: 'bullet', color: 0xffd060, size: 1, spread: 0.03, count: 1, hitR: 0.45, sfx: 'autocannon', muzzleZ: 2.2, minChance: 0.3, accK: 1.0, burst: [0.5, 0.9] },
  machinegun: { id: 'machinegun', name: 'Machine Gun', dmg: 1.2, rate: 24, range: 26, heat: 0.1, ammo: 240, reloadT: 5, speed: 70, kind: 'bullet', color: 0xffe0a0, size: 0.7, spread: 0.05, count: 1, hitR: 0.4, sfx: 'mgun', muzzleZ: 1.7, minChance: 0.25, accK: 1.0, burst: [0.5, 0.9] },
  heavyac:    { shake: 0.4, id: 'heavyac', name: 'Heavy Autocannon', dmg: 60, rate: 0.9, range: 32, heat: 9, ammo: 8, reloadT: 8, speed: 60, kind: 'bullet', color: 0xffb040, size: 2.6, spread: 0.02, count: 1, aoe: 2, hitR: 0.7, sfx: 'hcannon', muzzleZ: 2.1, minChance: 0.4, accK: 0.6, burst: [0.4, 0.6] },
  lbx:        { shake: 0.18, id: 'lbx', name: 'LB-X Cannon', dmg: 2.6, rate: 1.5, range: 48, heat: 4, ammo: 16, reloadT: 7, speed: 66, kind: 'bullet', color: 0xffc060, size: 0.8, spread: 0.11, count: 10, hitR: 0.45, sfx: 'scatter', muzzleZ: 2.2, minChance: 0.25, accK: 0.5, burst: [0.4, 0.7] },
  railgun:    { shake: 0.45, id: 'railgun', name: 'Railgun', dmg: 60, rate: 1.4, range: 104, heat: 10, speed: 130, kind: 'rail', color: 0xa0ffff, size: 1, spread: 0, count: 1, pierce: 3, hitR: 0.7, sfx: 'rail', muzzleZ: 3.2, minChance: 0.55, accK: 0.35, burst: [0.4, 0.5] },
  pulse:      { id: 'pulse', name: 'Pulse Rifle', shock: true, dmg: 4.2, rate: 8, range: 44, heat: 1.9, speed: 46, kind: 'plasma', color: 0x80ffb0, size: 1, spread: 0.04, count: 1, hitR: 0.55, sfx: 'pulse', muzzleZ: 1.5, minChance: 0.25, accK: 1.0, burst: [0.5, 0.8] },
  scatter:    { shake: 0.14, id: 'scatter', name: 'Scatter Cannon', dmg: 2.6, rate: 3.2, range: 32, heat: 4.6, speed: 52, kind: 'bullet', color: 0xffa050, size: 0.8, spread: 0.32, count: 6, hitR: 0.45, sfx: 'scatter', muzzleZ: 1.6, minChance: 0.15, accK: 0.6, burst: [0.4, 0.7] },
  laser:      { id: 'laser', name: 'Laser Array', dmg: 2, rate: 20, range: 44, heat: 0.95, speed: 95, kind: 'laser', color: 0xff5070, size: 1, spread: 0.02, count: 1, hitR: 0.4, melt: 1, sfx: 'laser', muzzleZ: 1.7, minChance: 0.35, accK: 0.8, burst: [0.5, 0.9] },
  heavylaser: { shake: 0.15, id: 'heavylaser', name: 'Heavy Laser', dmg: 32, rate: 1.1, range: 66, heat: 16, speed: 140, kind: 'rail', color: 0xff4050, size: 1, spread: 0.01, count: 1, hitR: 0.55, melt: 1.4, sfx: 'hlaser', muzzleZ: 2.2, minChance: 0.45, accK: 0.4, burst: [0.4, 0.5] },
  // ramp: a held beam. Locked on one target it builds from 1x to ramp.dmg x damage and ramp.melt x melting over ramp.t seconds; losing the target starts it over.
  beamlaser:  { id: 'beamlaser', name: 'Beam Laser', dmg: 1.6, rate: 20, range: 50, heat: 1.5, speed: 999, kind: 'beam', color: 0xff6a28, size: 1, spread: 0, count: 1, hitR: 0.4, ramp: { t: 2.5, dmg: 2.5, melt: 2 }, melt: 1, sfx: 'beam', muzzleZ: 1.9, minChance: 0, accK: 0, burst: [0.1, 0.1] },
  ppc:        { shake: 0.3, id: 'ppc', name: 'Particle Cannon', dmg: 44, rate: 0.85, range: 72, heat: 24, speed: 80, kind: 'plasma', color: 0x70b0ff, size: 1.7, spread: 0.015, count: 1, hitR: 0.8, shock: true, sfx: 'ppc', muzzleZ: 2.6, minChance: 0.4, accK: 0.45, burst: [0.4, 0.5] },
  flamer:     { id: 'flamer', name: 'Flamer', dmg: 1.5, rate: 18, range: 17, heat: 0.8, speed: 30, kind: 'plasma', color: 0xff7a28, size: 1.1, spread: 0.14, count: 1, pierce: 1, hitR: 0.8, fire: true, melt: 0.6, linger: { r: 1.9, dps: 5, life: 2.5, color: 0xff7a28, slow: false }, sfx: 'flame', muzzleZ: 1.6, minChance: 0.2, accK: 0.6, burst: [0.5, 0.9] },
  mortar:     { shake: 0.25, id: 'mortar', name: 'Mech Mortar', dmg: 38, rate: 0.8, range: 58, heat: 7, ammo: 6, reloadT: 7, speed: 26, kind: 'shell', lob: true, color: 0xffa850, size: 0.9, spread: 0.03, count: 1, aoe: 5, hitR: 0.8, sfx: 'hcannon', muzzleZ: 1.3, minChance: 0.2, accK: 0.5, burst: [0.4, 0.6] },
  // ---- missiles
  missiles:   { shake: 0.2, id: 'missiles', name: 'Missile Pod', dmg: 55, rate: 1, range: 60, heat: 14, uses: 4, reloadT: 7, speed: 30, kind: 'missile', color: 0xff7a40, size: 1, spread: 0.35, count: 4, homing: true, aoe: 3.5, hitR: 0.7, sfx: 'missile', muzzleZ: 0.9 },
  srm:        { shake: 0.25, id: 'srm', name: 'SRM Rack', dmg: 42, rate: 1, range: 32, heat: 16, uses: 5, reloadT: 5, speed: 46, kind: 'missile', color: 0xffa040, size: 0.9, spread: 0.12, count: 6, aoe: 2.5, hitR: 0.7, sfx: 'missile', muzzleZ: 0.9 },
  lrm:        { shake: 0.2, id: 'lrm', name: 'LRM Rack', dmg: 21, rate: 1, range: 95, heat: 20, uses: 3, reloadT: 10, speed: 34, kind: 'missile', color: 0xffc070, size: 0.8, spread: 0.6, count: 14, homing: true, aoe: 3, hitR: 0.7, sfx: 'missile', muzzleZ: 0.9 },
  thunderbolt:{ shake: 0.6, id: 'thunderbolt', name: 'Thunderbolt', dmg: 480, rate: 1, range: 75, heat: 30, uses: 2, reloadT: 14, speed: 32, kind: 'missile', color: 0xff6030, size: 2.2, spread: 0.02, count: 1, homing: true, aoe: 6, hitR: 1, sfx: 'launch', muzzleZ: 1.2 },
  siege:      { shake: 1, id: 'siege', name: 'Siege Missile', dmg: 1150, rate: 1, range: 80, heat: 45, uses: 1, reloadT: 20, speed: 26, kind: 'missile', color: 0xffe0a0, size: 3, spread: 0.02, count: 1, homing: true, aoe: 11, hitR: 1.2, sfx: 'launch', muzzleZ: 1.4 },
  // ---- Ascendant magic. chain = extra enemies a hit arcs to (chainR range, -25% each jump).
  arc:        { id: 'arc', name: 'Arc Coil', dmg: 3.5, rate: 10, range: 48, heat: 1.5, speed: 120, kind: 'laser', color: 0x9ff6ff, size: 1.3, spread: 0.04, count: 1, hitR: 0.5, chain: 3, chainR: 9, shock: true, sfx: 'arc', muzzleZ: 1.5, minChance: 0.3, accK: 0.8, burst: [0.5, 0.9] },
  stormbolt:  { shake: 0.2, id: 'stormbolt', name: 'Stormbolt', dmg: 16, rate: 1.8, range: 72, heat: 11, speed: 55, kind: 'plasma', color: 0xe8ffff, size: 1.3, spread: 0.03, count: 1, pierce: 1, chain: 2, chainR: 11, hitR: 0.75, shock: true, sfx: 'storm', muzzleZ: 1.5, minChance: 0.3, accK: 0.5, burst: [0.4, 0.6] },
  needle:     { id: 'needle', name: 'Phase Needles', dmg: 2.25, rate: 18, range: 34, heat: 0.8, speed: 85, kind: 'bullet', color: 0xd0a0ff, size: 0.9, spread: 0.05, count: 1, pierce: 1, hitR: 0.45, sfx: 'needle', muzzleZ: 1.6, minChance: 0.3, accK: 0.8, burst: [0.5, 0.9] },
  voidlash:   { shake: 0.15, id: 'voidlash', name: 'Voidlash', dmg: 13, rate: 2.6, range: 30, heat: 5.2, speed: 90, kind: 'rail', color: 0x9040ff, size: 1, spread: 0.02, count: 1, pierce: 5, hitR: 0.85, sfx: 'void', muzzleZ: 1.5, minChance: 0.35, accK: 0.4, burst: [0.4, 0.6] },
  starfire:   { shake: 0.15, id: 'starfire', name: 'Starfire Orb', dmg: 20, rate: 1.8, range: 68, heat: 8.2, speed: 20, kind: 'plasma', color: 0xff9a40, size: 2.0, spread: 0.05, count: 1, aoe: 4.5, hitR: 0.9, melt: 0.8, sfx: 'starfire', muzzleZ: 1.4, minChance: 0.3, accK: 0.5, burst: [0.4, 0.6] },
  cinderlance:{ id: 'cinderlance', name: 'Cinder Lance', dmg: 14, rate: 3.4, range: 64, heat: 4.7, speed: 75, kind: 'rail', color: 0xffd060, size: 1, spread: 0.02, count: 1, pierce: 2, hitR: 0.6, melt: 0.8, sfx: 'cinder', muzzleZ: 3.7, minChance: 0.4, accK: 0.5, burst: [0.4, 0.6] },
  // ---- Bioid growths. lob = shell lands on the aimed point; linger = damaging pool left where it lands.
  claws:      { shake: 0.06, id: 'claws', name: 'Rending Claws', dmg: 20, rate: 3.2, range: 4.5, heat: 0.8, speed: 1, kind: 'melee', melee: { knock: 3, stun: 0 }, color: 0xffb090, size: 1, spread: 0, count: 1, hitR: 0.5, sfx: 'claw', muzzleZ: 1.6 },
  maul:       { shake: 0.45, id: 'maul', name: 'Bone Maul', dmg: 75, rate: 0.75, range: 5.5, heat: 5, speed: 1, kind: 'melee', melee: { knock: 12, stun: 0.3 }, color: 0xe8dcc0, size: 1.6, spread: 0, count: 1, hitR: 0.5, sfx: 'maul', muzzleZ: 1.8 },
  sporepod:   { shake: 0.1, id: 'sporepod', name: 'Spore Pod', dmg: 11, rate: 2.2, range: 52, heat: 2, speed: 18, kind: 'shell', lob: true, color: 0x9acd32, size: 1, spread: 0.05, count: 1, aoe: 3.6, hitR: 0.8, linger: { r: 3.2, dps: 5, life: 4, color: 0x9acd32, slow: true }, sfx: 'spore', muzzleZ: 1.3, minChance: 0.2, accK: 0.5, burst: [0.4, 0.7] },
  bonespur:   { shake: 0.05, id: 'bonespur', name: 'Bone Spur', dmg: 3, rate: 3.6, range: 38, heat: 2.2, ammo: 36, reloadT: 7, speed: 70, kind: 'bullet', color: 0xe8dcc0, size: 1.2, spread: 0.12, count: 4, pierce: 1, hitR: 0.45, sfx: 'bone', muzzleZ: 2.0, minChance: 0.25, accK: 0.6, burst: [0.4, 0.7] },
  acidspitter:{ id: 'acidspitter', name: 'Acid Spitter', dmg: 1.8, rate: 14, range: 42, heat: 0.5, speed: 40, kind: 'plasma', color: 0xb4ff3c, size: 0.8, spread: 0.06, count: 1, hitR: 0.5, melt: 1.5, linger: { r: 1.9, dps: 1, life: 3, color: 0xb4ff3c, slow: false }, sfx: 'acid', muzzleZ: 1.7, minChance: 0.25, accK: 0.9, burst: [0.5, 0.9] },
};
const ALLY_K = 0.5;   // allies carry stock guns at half damage, fire rate and range
// DMG_TYPES in data.js. shock: SHOCK_MULT damage to shields. melt: ignores MELT_PASS of armor and wears it down (share of its damage). Neither = raw: no bonus. Nothing is weak.

export const ABILITIES = {
  // Toggle systems. upkeep = continuous heat/s while on; pulseHeat/interval = extra heat per pulse. cd is always 0 (no cooldowns).
  none:          { id: 'none', slot: 'none', name: '', icon: '', cd: 0, upkeep: 0, drain: 0, desc: '' },
  // utility
  shield:        { id: 'shield', slot: 'utility', name: 'Shield Projector', icon: '🛡️', cd: 0, upkeep: 4, regen: 0.02, lock: 10, desc: 'Absorbs damage while on. Capacity, recharge and heat come from the installed shield unit. Recharges only while projecting and after 8s without a hit; if it breaks it is offline for 10s.' },
  cloak:         { id: 'cloak', slot: 'utility', name: 'Ghost Cloak', icon: '👻', cd: 0, upkeep: 5, reveal: 2, maxT: 3, lock: 5, desc: 'Invisible for up to 3s, then it burns out and recharges for 5s (ending early recharges proportionally). Firing weapons reveals you for 2s.' },
  dash:          { id: 'dash', slot: 'utility', name: 'Boost', icon: '💨', cd: 0, upkeep: 10, speed: 1.6, desc: 'Speed x1.6 with reduced inertia, but you cannot out-turn. Heavy heat upkeep.' },
  repair:        { id: 'repair', slot: 'utility', name: 'Repair Field', icon: '🔧', cd: 0, upkeep: 6, radius: 14, rate: 0.03, desc: 'Grants you and allies a temporary overshield (no hull repair) in radius.' },
  pounce:        { id: 'pounce', slot: 'utility', name: 'Pounce', icon: '', cd: 0, upkeep: 0, maxT: 0.5, lock: 5, range: 17, radius: 5, dmg: 70, desc: 'Leap at the enemy ahead (or the way you are moving) and tear into everything where you land. Nothing can hit you in the air. 5s to recover.' },
  regrow:        { id: 'regrow', slot: 'utility', name: 'Regrowth', icon: '', cd: 0, upkeep: 6, maxT: 5, lock: 18, heal: 0.04, desc: 'Regrow 20% of the hull over 5s, even under fire. 18s to recover.' },
  targetLock:    { id: 'targetLock', slot: 'utility', name: 'Target Lock', icon: '', cd: 0, upkeep: 4, maxT: 7, lock: 9, range: 70, dmgMult: 1.4, desc: 'Locks the enemy you are facing for 7s. All your damage to it is 40% higher. 9s to recover.' },
  jumpJets:      { id: 'jumpJets', slot: 'utility', name: 'Jump Jets', icon: '', cd: 0, upkeep: 0, maxT: 0.8, lock: 5, range: 19, radius: 4.5, dmg: 55, height: 7, free: true, heat: 12, desc: 'Fly 19m the way you are moving. Nothing can hit you in the air, and whatever you land on gets hurt. 5s to recover.' },
  scan:          { id: 'scan', slot: 'utility', name: 'Sensor Sweep', icon: '', cd: 0, upkeep: 5, maxT: 7, lock: 9, range: 48, dmgMult: 1.15, desc: 'For 7s you see every enemy within 48m, even through walls and behind you, and you and your allies deal 15% more damage to them. 9s to recover.' },
  smoke:         { id: 'smoke', slot: 'utility', name: 'Smoke Screen', icon: '', cd: 0, upkeep: 2, maxT: 6, lock: 10, radius: 12.6, miss: 0.75, reveal: 0.5, desc: 'Throws smoke over the ground, most of it ahead of you, for 6s. Inside it 75% of shots miss, and enemies lose you except for half a second after each shot. 10s to recover.' },
  sentry:        { id: 'sentry', slot: 'utility', name: 'Sentry Gun', icon: '', cd: 0, upkeep: 0, maxT: 14, lock: 12, range: 30, dmg: 3.2, rate: 9, desc: 'Sets down a gun that shoots the nearest enemy for 14s. 12s to build the next one.' },
  brace:         { id: 'brace', slot: 'utility', name: 'Siege Stance', icon: '', cd: 0, upkeep: 2, speed: 0.2, rateMult: 1.35, guard: 0.35, desc: 'Dig in: 35% faster fire and 35% less damage taken, but you move at a crawl.' },
  charge:        { id: 'charge', slot: 'utility', name: 'Gore Charge', icon: '', cd: 0, upkeep: 0, maxT: 1.1, lock: 8, speed: 23, radius: 1.6, dmg: 110, desc: 'Run straight ahead for 1.1s, goring and throwing everything in the way. Half damage taken during it. 8s to recover.' },
  // ultimate (toggle, drains charge meter)
  orbitalStrike: { id: 'orbitalStrike', slot: 'ultimate', name: 'Orbital Strike', icon: '☄️', cd: 0, upkeep: 0, drain: 0.12, strikes: 5, radius: 7, dmg: 170, desc: 'Orbital salvo, then repeat strikes on the densest cluster while the meter drains.' },
  overdrive:     { id: 'overdrive', slot: 'ultimate', name: 'Overdrive', icon: '🔥', cd: 0, upkeep: 0, drain: 0.12, desc: '2.5x fire rate, half heat generation, +30% speed.' },
  sanctuary:     { id: 'sanctuary', slot: 'ultimate', name: 'Sanctuary', icon: '✨', cd: 0, upkeep: 0, drain: 0.12, radius: 10, desc: 'Protective zone: damage reduction, temporary shields, slows enemies inside.' },
  // ---- Ascendant abilities
  blink:         { id: 'blink', slot: 'utility', name: 'Blink', icon: '', cd: 0, upkeep: 0, maxT: 0.15, lock: 4, range: 13, radius: 6, dmg: 45, heat: 8, shock: true, desc: 'Jump 13m the way you are moving in an instant. Lightning bursts where you stood. 4s to recover.' },
  emberTrail:    { id: 'emberTrail', slot: 'utility', name: 'Ember Trail', icon: '', cd: 0, upkeep: 9, speed: 1.4, linger: { r: 2.2, dps: 16, life: 3.5, color: 0xff7a28, slow: false, fire: true, melt: 0.5 }, desc: '40% faster, and the floor burns behind you. Heavy heat upkeep.' },
  staticVeil:    { id: 'staticVeil', slot: 'utility', name: 'Static Veil', icon: '\u26A1', cd: 0, upkeep: 3, radius: 12, dmg: 14, interval: 0.9, regenMul: 2.2, desc: 'Shield settles and recharges 2.2x faster and discharges lightning at up to 2 nearby enemies while the shield holds.' },
  phaseShift:    { id: 'phaseShift', slot: 'utility', name: 'Phase Shift', icon: '\u{1F300}', cd: 0, upkeep: 12, maxT: 5, lock: 15, desc: 'Intangible and unseen for up to 5s: shots pass through you and enemies lose you, +25% speed, but you cannot fire. Heavy heat, and it always needs 15s to recharge afterwards.' },
  gravityWell:   { id: 'gravityWell', slot: 'utility', name: 'Gravity Well', icon: '\u{1F573}\uFE0F', cd: 0, upkeep: 5, radius: 12, pull: 11, dps: 10, desc: 'Anchors a singularity on the densest enemy cluster: drags, slows and grinds everything inside.' },
  tempest:       { id: 'tempest', slot: 'ultimate', name: 'Tempest', icon: '\u{1F300}', cd: 0, upkeep: 0, drain: 0.1, interval: 0.2, radius: 20, strikeR: 3.5, dmg: 45, desc: 'A raging storm: lightning strikes rain across the field while the meter drains.' },
  eclipse:       { id: 'eclipse', slot: 'ultimate', name: 'Eclipse', icon: '\u{1F311}', cd: 0, upkeep: 0, drain: 0.1, radius: 30, dmgMult: 1.6, rateMult: 1.3, desc: 'Darkness falls: enemies and their shots nearby crawl, while you deal +60% damage and fire 30% faster.' },
  supernova:     { id: 'supernova', slot: 'ultimate', name: 'Supernova', icon: '\u{1F31F}', cd: 0, upkeep: 0, drain: 0, delay: 1.7, radius: 20, dmg0: 140, dmg1: 360, desc: 'Gather starlight for 1.7s, then detonate: huge radial blast. The fuller the meter, the bigger the damage; spends the whole meter.' },
  // ---- Bioid super
  rampage:       { id: 'rampage', slot: 'ultimate', name: 'Feral Rampage', icon: '\u{1F98D}', cd: 0, upkeep: 0, drain: 1 / 7, speedMult: 1.35, rateMult: 1.5, dmgMult: 1.25, heatMult: 0.7, killExt: 0.5, extMax: 4, interval: 1.5, radius: 6, dmg: 30, desc: 'Go berserk for ~7s: +35% speed, +50% fire rate, +25% damage and 30% less heat. Kills extend it (+0.5s each, up to 4s) and your stomps send shockwaves that knock enemies back.' },
};

import { Particles, RING_GEO, ringMat, coneMat, BlobShadows, Scorch, Marks } from './fxkit.js';
import { fxLight, fxShock, fxTick, fxReset } from './levelfx.js';
import { ScrapFx } from './scrapfx.js';
import { Hazards } from './hazards.js';
import { buildSuit, buildSuitWreck, poseLegs, turnHips, walkSuit } from './mechs.js';
const CHM = new THREE.Matrix4(), CHV = new THREE.Vector3(), CHC = new THREE.Color();
const lump = () => { const g = new THREE.IcosahedronGeometry(0.62, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 0.86 + 0.2 * Math.sin(x * 7 + y * 3) * Math.cos(z * 6 - y * 4) + 0.12 * Math.sin(y * 9 + 1); p.setXYZ(i, x * k, y * k, z * k); } g.attributes.normal.array.set(p.array); g.normalizeNormals(); return g; };
const plate = () => { const g = new THREE.BoxGeometry(1, 1, 1, 2, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) * (1 - Math.abs(x) * 0.7) + x * x * 0.9); p.setX(i, x * (1 + z * 0.5)); } g.computeVertexNormals(); return g; };
const CHUNK = {
  hard: { k: 1, pal: [0x4a443e, 0x6a6058, 0x8a7a68], trail: 0x222222, geo: plate, mat: () => new THREE.MeshLambertMaterial({ flatShading: true }) },
  stone: { k: 0.85, pal: [], vary: true, trail: 0, geo: () => new THREE.DodecahedronGeometry(0.62, 0), mat: () => new THREE.MeshLambertMaterial({ flatShading: true }) },
  flesh: { k: 1.15, wet: true, pal: [0x6a1f1a, 0x8a3026, 0x5a2430, 0xcbb890], trail: 0x5a1512, geo: lump, mat: () => new THREE.MeshPhongMaterial({ shininess: 60, specular: 0x554440 }) },
  shard: { k: 1.1, long: true, pal: [0xb9a98c, 0x8a7a5c, 0xffffff], trail: 0, geo: () => new THREE.OctahedronGeometry(0.6, 0), mat: () => new THREE.MeshLambertMaterial({ flatShading: true, emissive: 0x333333 }) },
};
const ACCENT_GORE = { bioid: 0x7cb020, mutant: 0x7cb020 };
const chunkOf = (d) => (d.type === 'mutant' || d.faction === 'mutant' || d.faction === 'bioid' ? 'flesh' : d.type === 'ascendant' || d.faction === 'ascendant' ? 'shard' : 'hard');

// ---------------------------------------------------------------------------------------------
// Shared geometry / material caches (module level; tiny)
// ---------------------------------------------------------------------------------------------
const geoCache = new Map();
function boxGeo(w, h, d) { const k = 'b' + w + ',' + h + ',' + d; let g = geoCache.get(k); if (!g) { g = new THREE.BoxGeometry(w, h, d); geoCache.set(k, g); } return g; }
function cylGeo(rt, rb, h, s = 8) { const k = 'c' + rt + ',' + rb + ',' + h + ',' + s; let g = geoCache.get(k); if (!g) { g = new THREE.CylinderGeometry(rt, rb, h, s); geoCache.set(k, g); } return g; }
function sphGeo(r, w = 8, h = 6) { const k = 's' + r + ',' + w + ',' + h; let g = geoCache.get(k); if (!g) { g = new THREE.SphereGeometry(r, w, h); geoCache.set(k, g); } return g; }
function octGeo(r) { const k = 'o' + r; let g = geoCache.get(k); if (!g) { g = new THREE.OctahedronGeometry(r, 0); geoCache.set(k, g); } return g; }
function torusGeo(R, r, tub = 5, rad = 20) { const k = 't' + R + ',' + r + ',' + tub + ',' + rad; let g = geoCache.get(k); if (!g) { g = new THREE.TorusGeometry(R, r, tub, rad); geoCache.set(k, g); } return g; }function addBox(parent, w, h, d, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(boxGeo(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
const basicMats = new Map();
function basicMat(color) { let m = basicMats.get(color); if (!m) { m = new THREE.MeshBasicMaterial({ color }); m.color.multiplyScalar(1.7); m.userData.shared = true; basicMats.set(color, m); /* >1: tracers and pickups bloom */ } return m; }

// ---------------------------------------------------------------------------------------------
// Mech models
// ---------------------------------------------------------------------------------------------
// ---- organic-energy helpers (visual only): cheap smooth 1D noise, and ragged ring/disc meshes whose radius wanders by angle
const nz1 = (x) => (Math.sin(x) + Math.sin(x * 2.17 + 1.3) * 0.6 + Math.sin(x * 4.31 + 2.1) * 0.35) / 1.95;
const ARC_COL = new Set([0xe8ffff, 0xd0a0ff, 0x9040ff, 0xff9a40, 0xffd060]);
function raggedMesh(inner, outer, K, arc, mat) {
  const pos = new Float32Array((K + 1) * 2 * 3), idx = [];
  for (let i = 0; i < K; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.rg = { inner, outer, K, arc }; return m;
}
function raggedUpdate(m, t, amp, ph) {
  const { inner, outer, K, arc } = m.userData.rg, p = m.geometry.attributes.position.array;
  for (let i = 0; i <= K; i++) {
    const a = i / K * arc, n = nz1(a * 2.3 + t * 1.1 + ph) * amp + nz1(a * 5.1 - t * 1.9 + ph * 2) * amp * 0.6, c = Math.cos(a), s = Math.sin(a);
    const ro = outer * (1 + n + (nz1(a * 9 + t * 7 + ph) > 0.55 ? amp * 0.8 : 0)), ri = inner * (1 + n * 0.7), j = i * 6;
    p[j] = c * ri; p[j + 1] = 0; p[j + 2] = s * ri; p[j + 3] = c * ro; p[j + 4] = 0; p[j + 5] = s * ro;
  }
  m.geometry.attributes.position.needsUpdate = true;
}

export function buildMech(chId, ch, isAlly, wl) { return buildSuit(chId, ch, isAlly, wl); }

// ---------------------------------------------------------------------------------------------
// Particle system (single draw call per blend mode)
// ---------------------------------------------------------------------------------------------
// particles live in fxkit.js

// ---------------------------------------------------------------------------------------------
// Fan (cone indicator) geometry
// ---------------------------------------------------------------------------------------------
function makeFan(deg, color) {
  const segs = Math.ceil(deg / 5), half = (deg * Math.PI / 180) / 2;
  const pos = [0, 0, 0], col = [0.5 * color[0], 0.5 * color[1], 0.5 * color[2]], idx = [];
  const radii = [0.5, 1];
  for (let ri = 0; ri < radii.length; ri++) {
    const k = ri === 0 ? 0.2 : 0.02;
    for (let s = 0; s <= segs; s++) {
      const a = -half + (2 * half) * s / segs;
      pos.push(Math.sin(a) * radii[ri], 0, Math.cos(a) * radii[ri]);
      col.push(color[0] * k, color[1] * k, color[2] * k);
    }
  }
  const row = segs + 1;
  for (let s = 0; s < segs; s++) idx.push(0, 1 + s + 1, 1 + s);                       // wrong winding fixed by DoubleSide
  for (let s = 0; s < segs; s++) { const a = 1 + s, b = 1 + s + 1, c = 1 + row + s, d = 1 + row + s + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, Math.sin(-half), 0, Math.cos(-half), 0, 0, 0, Math.sin(half), 0, Math.cos(half)], 3));
  return { g, lg };
}

// how often a missile rack can fire before it needs a repair bay: its own uses, plus the mech's racks and missile magazines (full value on a 4-use rack, less on the giants,
// always at least one), plus half again with a Deep Magazine
export const missileUses = (uses, ch, mods, sp) => {
  const add = (ch.missileAdd || 0) + ((mods && mods.missileAdd) || 0);
  return uses + (add > 0 ? Math.max(1, Math.round(add * uses / 4)) : 0) + (sp === 'magazine' ? Math.max(1, Math.round(uses / 2)) : 0);
};
// ---------------------------------------------------------------------------------------------
// Mech actor
// ---------------------------------------------------------------------------------------------
let MECH_ID = 0;
class Mech {
  constructor(combat, chassisId, opts) {
    this.combat = combat; this.uid = MECH_ID++;
    this.chassisId = chassisId; const ch = this.chassis = chassisFor(chassisId, opts.mech);
    this.isAlly = !!opts.ally; this.index = opts.index || 0;
    this.team = 'player';
    this.mods = opts.mods;
    this.pos = { x: 0, z: 0 }; this.vel = { x: 0, z: 0 };
    this.yaw = 0; this.legYaw = 0;
    this.squad = !!opts.squad; const lite = this.isAlly && !this.squad;   // squad = your own mechs under the computer's control, at full size with their real loadout; other allies are lighter copies
    this.radius = ch.radius * (lite ? 0.82 : 1); this.body = (ch.body || ch.radius) * (lite ? 0.82 : 1); this.hullR = this.radius;
    this.maxHp = Math.round(ch.hp * (lite ? 0.7 : this.mods.hpMult));
    this.hp = this.maxHp;
    this.maxHeat = ch.heatCap * (lite ? 1 : this.mods.heatCapMult);
    this.heat = 0; this.overheated = false; this.overheatT = 0; this.burns = ch.faction === 'mutant'; this.burning = false; this.burnT = 0; this.burnAcc = 0;
    this.invisible = false; this.cloakT = 0; this.cloakShotAt = 0;
    this.st = computeStats(chassisId, opts.items, undefined, undefined, opts.mech); this.hurtAt = -99; this.leap = null; this.armor = Object.assign({}, this.st.armor); this.shieldMax = this.st.sh.max; this.shieldHp = this.shieldMax; this.shieldClaim = 0; this.shLock = 0; this.shWait = 0; this.passiveShield = ch.utility !== 'shield' && this.shieldMax > 0; this.shieldOn = this.passiveShield; this.revealT = 0; this.boosting = false;
    this.yawVel = 0; this.accelAmt = 0; this.flinch = 0; this.flinchT = 0; this.heatGenMult = 1;
    this.invuln = 0; this.alive = true; this.flash = 0; this.shieldFlash = 0;
    this.dashT = 0; this.ax = 0; this.az = 0; this.odActive = false; this.deActive = false;
    this.healT = 0; this.healRate = 0; this.fieldT = 0; this.tmpShield = 0;
    this.inZone = false; this.walk = 0; this.moveAmt = 0; this.stepSfx = 0; this.phased = false; this.eclActive = false; this.vT = 0; this.wx = 0; this.wz = 0; this.wellMesh = null;
    this.losCache = new Map();
    const lws = slotList(ch).map((id, i) => { const lw = opts.weapons ? opts.weapons[i] : { id }; return lw && WEAPONS[lw.id] ? lw : null; });
    const b = this.model = buildMech(chassisId, ch, this.squad ? 2 : this.isAlly, lws.map(l => l && l.id));
    this.mesh = b.root; this.wreck = null; this.bubble = null;
    const dg = defaultGroups(slotList(ch)), og = opts.groups, T = this.tree = this.st.tree || {};
    this.weapons = [];
    lws.forEach((lw, i) => {
      if (!lw) return;
      const base = WEAPONS[lw.id], f = (v) => (v === undefined ? 1 : +v || 0), sp = lw.special || null, k = lite ? ALLY_K : 1;   // item multipliers: 1.12 = +12%
      const def = Object.assign({}, base, { dmg: base.dmg * f(lw.dmgMult) * k * (base.melee ? ch.meleeMult || 1 : 1), rate: base.rate * f(lw.rateMult) * k, heat: base.heat * f(lw.heatMult), range: base.range * f(lw.rangeMult) * (base.melee ? 1 : k) });
      const tm = (s) => weaponMod(T, lw.id, s), ta = tm('a'); if (def.ammo) def.ammo = Math.round(def.ammo * (1 + tm('m'))); if (def.reloadT) def.reloadT /= 1 + tm('l'); if (def.aoe) def.aoe *= 1 + ta; if (ta && def.linger) def.linger = Object.assign({}, def.linger, { r: def.linger.r * (1 + ta) });   // skill web
      if (tm('p')) def.pierce = (def.pierce || 0) + tm('p'); if (tm('c')) def.chain = (def.chain || 0) + tm('c'); if (T.wh && def.uses && def.count > 1) def.count = Math.max(def.count + 1, Math.round(def.count * (1 + T.wh)));
      const uses = def.uses ? missileUses(def.uses, ch, this.mods, sp) : 0; if (def.uses) { def.reloadT /= f(lw.rateMult) * (this.mods.missileRate || 1); def.dmg *= this.mods.missileDmg || 1; }
      if (sp === 'volley') { if (def.ramp || def.melee) def.dmg *= 1.3; else if (def.count > 1) def.count = Math.ceil(def.count * 1.5); else { def.count = 2; def.dmg *= 0.65; } }
      this.weapons.push({ def, hp: i, sp, shots: 0, brT: 0, cd: 0.12 * i, mount: i, recoil: 0, burst: 0, group: Math.max(1, Math.min(4, (og && og[i]) || dg[i])), ammo: def.ammo || 0, uses, usesMax: uses, rip: 0, reload: 0, lastShot: -9 });
    });
    { const nw = ch.slots; this.itemGroup = { ultimate: Math.max(1, Math.min(4, (og && og[nw + 1]) || dg[nw + 1])) }; }
    this.poweredDown = false;
    this.maxRange = 10; for (const w of this.weapons) this.maxRange = Math.max(this.maxRange, w.def.range);
    this.aiT = Math.random() * 0.5; this.smokeT = 0; this.steamT = 0; this.dmgT = 0; this.stuckT = 0; this.sideT = 0; this.sideDir = 1; this._lx = 0; this._lz = 0; this._stage = 1;
    // abilities. opts.ultimate: undefined = chassis default; null = none; {id, powerMult, chargeMult, rarity} = swapped super
    let ulId = ch.ultimate, upow = 1, uchg = 1, ulRar = null; const ou = opts.ultimate;
    if (ou === null) ulId = null;
    else if (ou && typeof ou === 'object') {
      if (ou.id && ABILITIES[ou.id] && ABILITIES[ou.id].slot === 'ultimate') ulId = ou.id; else if (ou.id) ulId = ch.ultimate;
      const f = (v) => (Number.isFinite(+v) && +v > 0 ? Math.min(4, +v) : 1);
      upow = f(ou.powerMult); uchg = f(ou.chargeMult); ulRar = ou.rarity || null;
    }
    this.ab = {
      utility: this._mkAb(ch.utility, 0), ultimate: this._mkAb(ulId, 0),
    };
    this.upow = upow; this.uchg = uchg; this.ferActive = false; this.ultRarity = ulRar;
    if (ch.utility === 'shield') this.ab.utility.def = Object.assign({}, ABILITIES.shield, { upkeep: this.st.sh.heat, regen: this.st.sh.max ? this.st.sh.regen / this.st.sh.max : 0, lock: SHIELD_LOCK });
    { const U = this.ab.utility; U.def = treeAbility(U.def, this.st.tree); U.max = U.have = U.def.charges || 1; } this.uchg *= 1 + (T.ul || 0);
  }
  get gunsSpent() { for (const w of this.weapons) if (!w.usesMax && w.def.ammo && w.ammo < w.def.ammo) return true; return false; }
  get missilesSpent() { for (const w of this.weapons) if (w.uses < w.usesMax) return true; return false; }
  // a group that holds nothing but missiles launches on a tap instead of switching on and off
  launchGroup(g) { let any = false; for (const w of this.weapons) if (w.group === g) { if (!w.usesMax) return false; any = true; } return any; }
  _mkAb(id, extra) {
    return { def: ABILITIES[id || 'none'] || ABILITIES.none, on: false, lockT: 0, t: 0, charge: 0, ready: false, full: false };
  }
  // which side a hit lands on: shots by where they came from, blasts by their centre (hx, hz), the rest by the attacker's position
  hitSide(src, hx, hz) {
    const p = src && src.proj; let dx = 0, dz = 0;
    if (hx !== undefined) { dx = hx - this.pos.x; dz = hz - this.pos.z; }
    else if (p) { dx = -p.dx; dz = -p.dz; }
    if (dx * dx + dz * dz < 0.01 && src && src.pos) { dx = src.pos.x - this.pos.x; dz = src.pos.z - this.pos.z; }
    const l = Math.hypot(dx, dz); if (l < 0.01) return 'front';
    const c = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / l;
    return c > 0.7071 ? 'front' : c < -0.7071 ? 'rear' : 'side';
  }
  // armor plates wear down under melting hits; repair bays restore them
  armorFrac(side) { const a = this.st.armor[side]; return a > 0 ? this.armor[side] / a : 1; }
  get armorWorn() { return this.armorFrac('front') < 0.999 || this.armorFrac('side') < 0.999 || this.armorFrac('rear') < 0.999; }
  mendArmor(f) { for (const k in this.armor) this.armor[k] = Math.min(this.st.armor[k], this.armor[k] + this.st.armor[k] * f); }
  takeDamage(amount, src, hx, hz, el) {
    if (!this.alive || this.invuln > 0 || amount <= 0) return 0;
    if (!el && src && src.proj) el = src.proj.el;
    if (hx === undefined && src && src.pos && !src.proj && !src.aoe && Math.hypot(src.pos.x - this.pos.x, src.pos.z - this.pos.z) > (src.radius || 1) + this.radius + 3 && this.combat._smokeMiss(this)) return 0;   // beams miss in smoke as well; blasts and blows do not
    const shk = el && el.shock ? SHOCK_MULT : 1;
    this.hurtAt = this.combat.time; this.shWait = this.st.sh.wait;   // every hit, however small, holds the shield's recharge back
    { const u = this.ab.utility; if (u.on && u.def.guard) amount *= 1 - Math.min(0.85, u.def.guard); else if (this.leap && this.leap.ram) amount *= 1 - (this.leap.ram.ramGuard || 0.5); if (this.tree.last && this.hp < this.maxHp * 0.35) amount *= 1 - this.tree.last; if (amount <= 0) return 0; }
    if (hx !== undefined && !(el && el.melt)) { const k = amount / this.maxHp; if (k > 0.03) { const dx = this.pos.x - hx, dz = this.pos.z - hz, d = Math.hypot(dx, dz) || 1; this.combat._jolt(this, dx / d, dz / d, Math.min(14, k * 75)); } }   // blasts and slams throw it back, heavy shots rock it
    else if (src && src.proj && amount > this.maxHp * 0.06) this.combat._jolt(this, src.proj.dx, src.proj.dz, Math.min(9, amount / this.maxHp * 55));
    if (this.inZone) amount *= Math.max(0.3, 1 - 0.3 * (this.combat.zone ? this.combat.zone.pow : 1));
    const shielded = this.tmpShield > 0 || (this.shieldOn && this.shieldHp > 0);   // armor only works with no shield up, even for what spills through a breaking one
    if (this.tmpShield > 0) { const a = Math.min(this.tmpShield, amount * shk); this.tmpShield -= a; amount -= a / shk; this.shieldFlash = 0.12; }
    if (this.shieldOn && this.shieldHp > 0) { const a = Math.min(this.shieldHp, amount * shk); this.shieldHp -= a; amount -= a / shk; this.shieldFlash = 0.18; if (this === this.combat.player) sfx('hitshield', 1.2); if (this.shieldHp <= 0) { this.shieldHp = 0; this.combat._shieldBreak(this); } }
    if (amount <= 1e-6) return 0;
    if (!shielded) {
      const side = this.hitSide(src, hx, hz), ar = this.armor[side];
      if (el && el.melt && ar > 0) { this.armor[side] = Math.max(0, ar - amount * el.melt * MELT_PTS); this.combat.sparks(this.pos.x, 2.6, this.pos.z, 0xff8a30, 2, 4, 0.3, 0.35); }
      if (ar > 0) {   // armor never stops a hit completely
        const cut = amount - (Math.random() + Math.random()) * ar * (el && el.melt ? 1 - MELT_PASS : 1), min = amount * ARMOR_MIN;
        if (cut < min) { amount = min; this.combat._deflect(this); } else amount = cut;
      }
    }
    { const sp = this.st.sp; if (sp.phase && amount > this.maxHp * 0.06 && this.combat.time - (this.phaseAt || -99) > 10) { this.phaseAt = this.combat.time; this.invuln = sp.phase; this.combat.ring(this.pos.x, this.pos.z, 1, 7, 0.5, 0xb8e0ff); return 0; }
      if (sp.reactive && this.combat._reactive) this.combat._reactive(this, amount * sp.reactive); }
    this.flinch = Math.max(this.flinch * (this.flinchT / 0.6), Math.min(1, 0.25 + amount / this.maxHp * 6)); this.flinchT = 0.6;
    this.hp -= amount; this.flash = 0.1;
    { const big = amount / this.maxHp, chg = src && src.kind === 'charger' && src.state === 2; if (src && src.pos && (big > 0.08 || chg)) { const dx = src.pos.x - this.pos.x, dz = src.pos.z - this.pos.z; const side = Math.sign((Math.sin(this.yaw) * dz - Math.cos(this.yaw) * dx) || 1); this.spin = (this.spin || 0) + side * Math.min(7, (chg ? 3 : 0) + big * 18) / Math.sqrt(this.chassis.mass || 2); } }
    this.combat._onMechHit(this, amount);
    if (this.hp <= 0) { this.hp = 0; this.combat._onMechDown(this); }
    return amount;
  }
}

// ---------------------------------------------------------------------------------------------
// Combat
// ---------------------------------------------------------------------------------------------
  // missiles leave the tube slowly, coast for a moment, then the motor lights and they build up speed. v0 = speed out of the tube, top = full speed (x the listed speed)
const MSL = { v0: 0.22, top: 1.75, topE: 1.4, coast: 0.32, acc: 1.5 };   // acc: x listed speed gained per second
export const missileTime = (d, s) => { const v0 = s * MSL.v0, v1 = s * MSL.top, a = s * MSL.acc, d0 = v0 * MSL.coast; if (d <= d0) return d / v0; const tr = (v1 - v0) / a, dr = v0 * tr + a * tr * tr / 2, r = d - d0; return MSL.coast + (r < dr ? (Math.sqrt(v0 * v0 + 2 * a * r) - v0) / a : tr + (r - dr) / v1); };
const PROJ_GEO = {};
function projGeo(kind) {
  if (PROJ_GEO[kind]) return PROJ_GEO[kind];
  let g;
  switch (kind) {
    case 'missile': g = new THREE.CylinderGeometry(0.06, 0.17, 1.3, 6).rotateX(Math.PI / 2); break;
    case 'laser': g = new THREE.CylinderGeometry(0.08, 0.02, 2.8, 5).rotateX(Math.PI / 2); break;
    case 'rail': g = new THREE.CylinderGeometry(0.17, 0.02, 8, 6).rotateX(Math.PI / 2); break;
    case 'plasma': g = new THREE.IcosahedronGeometry(0.5, 0); break;
    case 'shell': g = new THREE.IcosahedronGeometry(0.7, 0); break;
    default: g = new THREE.CylinderGeometry(0.13, 0.015, 2.1, 5).rotateX(Math.PI / 2);   // tapered tracer
  }
  PROJ_GEO[kind] = g; return g;
}
const HALO_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
let PART_BEAM = null;   // shared by every dropped part
const PICK_COL = { coolant: 0x40b8ff, repair: 0x50ff70, scrap: 0xe09a4a };
const MAX_PICKUPS = 140;

function sharedMat(m) { return m === HALO_MAT || !!m.userData.shared; }

for (const id of ['staticVeil', 'tempest']) ABILITIES[id].shock = true;
ABILITIES.supernova.melt = 0.8;
const ARMOR_MIN = 0.2;  // share of a hit that always gets through armor
const TIMED = new Set(['phaseShift', 'pounce', 'regrow', 'charge', 'blink', 'targetLock', 'jumpJets', 'scan', 'smoke', 'sentry']);   // run for a set time, then recharge in full
const MELT_PTS = 0.05;   // armor points a mech loses per point of damage from a melting hit (x melt)

export class Combat {
  constructor(scene, dungeon, loadout, rng) {
    this.scene = scene; this.dungeon = dungeon;
    this.rng = rng || Math.random;
    this.mods = loadout.mods || computeMods([]);
    this.root = new THREE.Group(); this.root.name = 'combat'; scene.add(this.root);
    this.time = 0; this.shakeAmt = 0; this.stepAt = -9; this.stepSide = 1; this.stepKick = 0; this.damageTaken = 0; this.scrap = 0;
    this.enemies = []; this.allies = []; this.projs = []; this.pickups = [];
    this.events = []; this.curRoomId = -1; this.curTier = 1;
    this.uniforms = { uScale: { value: 700 } };
    this._tmp = { x: 0, z: 0 };
    this._cE = []; this._cD = []; this._cn = 0;
    this._lowHpT = 0; this._wasUltReady = false; this._errCount = 0; this._losClear = 0;
    this._knock = [];
    this.pFree = {};                 // kind -> [mesh]
    this.chunks = {}; this.timeScale = 1; this.slowT = 0; this.slowS = 1; this.deathSeq = null; this.deathFlash = 0;
    this.orbital = []; this.strikes = []; this.nova = null; this.eclMesh = null; this.zone = null; this.accCue = 0.5; this._sb = { mult: 1, x: 0, z: 0, partialId: -1, propId: -1, propDestructible: false }; this._sb2 = { mult: 1, x: 0, z: 0, partialId: -1, propId: -1, propDestructible: false };
    this._visT = 0; this._cB = []; this._cF = []; this._cGen = 0;

    // fx pools
    fxReset(); this.shadows = new BlobShadows(this.root); this.scorch = new Scorch(this.root); this.marks = new Marks(this.root, dungeon.sight.u); this.soft = /^(station|bunker)$/.test(dungeon.env || (dungeon.def && dungeon.def.id)) ? 0.45 : 0.75;
    this.addParts = new Particles(this.root, 1100, true, this.uniforms);
    this.smokeParts = new Particles(this.root, 420, false, this.uniforms);
    this._initFxPools();
    this.hazards = new Hazards(this, dungeon); this.quiet = 0;
    this.scrapfx = new ScrapFx(this.root, dungeon, {
      spark: (x, y, z, n, s) => this.sparks(x, y, z, 0xffb060, n, s, 0.28, 0.26),
      dust: (x, y, z, s) => this.smokeParts.emit(x, y, z, (this.rng() - 0.5) * 1.5, 0.8, (this.rng() - 0.5) * 1.5, 0.45, s, s * 2.8, 0x9a8468, 0.4, -0.2, 1.2),
    });

    // player + allies
    
    const p = this.player = this._crew(loadout);
    p.pos.x = dungeon.spawn.x; p.pos.z = dungeon.spawn.z; p.yaw = Math.PI;
    this.root.add(p.mesh);
    const allyIds = loadout.allyIds || [];
    (loadout.squad || []).slice(0, 4).forEach((L, i) => {
      const a = new Mech(this, L.chassisId, { ally: true, squad: true, index: i, mods: L.mods, mech: L.mech, items: L.items, weapons: L.weapons, ultimate: L.ultimate, groups: L.groups }); a.load = L;
      a.pos.x = dungeon.spawn.x + (i % 2 ? 5 : -5) * (1 + (i >> 1) * 0.3); a.pos.z = dungeon.spawn.z - 3 - (i >> 1) * 6; a.yaw = Math.PI; if (dungeon.collide) dungeon.collide(a.pos, a.radius);
      this.root.add(a.mesh); this.allies.push(a);
    });
    allyIds.slice(0, 2).forEach((id, i) => {
      if (!(id in CHASSIS)) return;
      if (loadout.squad && loadout.squad.length) return; const a = new Mech(this, id, { ally: true, index: i, mods: this.mods });
      a.pos.x = dungeon.spawn.x + (i ? 4 : -4); a.pos.z = dungeon.spawn.z - 3; a.yaw = Math.PI;
      this.root.add(a.mesh); this.allies.push(a);
    });
    // cone indicator
    const R = Math.min(30, p.maxRange * this.mods.rangeMult);
    this.coneR = R;
    this.fans = [];
    for (const [deg, on] of [[FIRE_CONE_DEG, 0xffb861], [120, 0xffd050]]) {
      const { g } = makeFan(deg, [1, 1, 1]); g.userData.own = true;   // own: freed with this run
      const grp = new THREE.Group();
      const fm = new THREE.Mesh(g, coneMat(deg, on, 0xff3a1c, p.chassis.viewFront)); fm.material.uniforms.uR.value = R; fm.renderOrder = 2;
      grp.userData.fm = fm; grp.add(fm); grp.scale.set(R, 1, R); grp.position.y = 0.12; grp.renderOrder = 2; grp.visible = false;
      this.root.add(grp); this.fans.push(grp);
    }
    this.fans[0].visible = true;
    // target rings
    this.tRings = []; this.tMarks = [];
    const rg = new THREE.RingGeometry(0.78, 1, 24).rotateX(-Math.PI / 2); rg.userData.own = true;
    const tm = new THREE.MeshBasicMaterial({ color: 0xff5040, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(rg, tm); m.visible = false; m.position.y = 0.15; m.renderOrder = 3; this.root.add(m); this.tRings.push(m); this.tMarks.push({ e: null, t: -9 }); }
    // rail aim line

    // context for enemies
    this.ctx = {
      player: p, allies: this.allies, targets: [], dungeon, time: 0, rng: this.rng,
      fireProjectile: (o) => this.fireProjectile(o),
      spawnFx: (k, x, z, o) => this.spawnFx(k, x, z, o),
      aoe: (x, z, r, d, team) => this.aoe(x, z, r, d, team),
      sfx: sfxAt,
      shake: (a) => { this.shakeAmt = Math.max(this.shakeAmt, a); },
      slowMo: (s, t) => this.slowMo(s, t),
      knock: (a, e, v) => this._struck(a, e, v),
      damageArea: (x, z, r, d) => { if (this.dungeon.damageArea) this.dungeon.damageArea(x, z, r, d); },
      spawnEnemy: (k, x, z, o) => this._spawnOne(k, x, z, o && o.roomId !== undefined ? o.roomId : this.curRoomId, (o && o.tier) || this.curTier, o && o.entr, o && o.yaw, Object.assign({ summoned: true }, o)),
    };
    this.hud = {
      hp: 0, maxHp: 0, heat: 0, maxHeat: 0, overheated: false, shield: 0, scrap: 0,
      utility: { id: '', name: '', icon: '', desc: '', active: false, upkeep: 0, ready: true, locked: false, lockT: 0, charge: 1, cd: 0, cdMax: 0 },
      ultimate: { id: '', name: '', icon: '', desc: '', active: false, upkeep: 0, ready: false, locked: false, lockT: 0, charge: 0, cd: 0, cdMax: 0 },
    };
    this.mm = { enemies: [], allies: [], pickups: [] }; this._mmPool = [];
  }

  // the mech you drive: its devices, weapon groups and sensors come with it
  _crew(loadout) {
    const _sl = (loadout.systems || []).map(x => (typeof x === 'string' ? { id: x, power: 0, heatMul: 1 } : x)).filter(x => x && SYSTEMS[x.id]);
    this.mods = loadout.mods || this.mods; this.sysIds = _sl.map(x => x.id); this.sys = new Set(this.sysIds); this.sysPow = {}; this.sysHeatMul = {}; for (const x of _sl) { this.sysPow[x.id] = x.power || 0; this.sysHeatMul[x.id] = x.heatMul == null ? 1 : x.heatMul; } this.groupOn = [true, true, true, true]; this.launchT = [0, 0, 0, 0];
    const p = new Mech(this, loadout.chassisId in CHASSIS ? loadout.chassisId : 'bulwark', { mods: this.mods, groups: loadout.groups, items: loadout.items, weapons: loadout.weapons, ultimate: loadout.ultimate, mech: loadout.mech });
    if (this.sysfx) this.sysfx.dispose(); this.sysfx = new SysFx(this, this.sysIds);
    { const sc = _sl.find(x => x.id === 'scrambler');   // scrambler: rarity picks how far enemy sensors reach / how fast hunters give up
      if (sc) { const r = sc.rarity | 0; p.scrRange = [28, 15, 7, 7, 7][Math.min(4, r)]; if (r >= 3) p.scrShed = r >= 4 ? 0.5 : 3; if (r >= 4) p.scrNoise = true; } }
    for (let g = 1; g <= 4; g++) this.groupOn[g - 1] = p.weapons.some(w => w.group === g); return p;
  }
  // your mech is gone: step into one of the squad, where it stands and as damaged as it is
  takeLead(a) {
    const old = this.player, i = this.allies.indexOf(a); if (i < 0 || !a.load) return null; for (const w of old.weapons.concat(a.weapons)) if (w.beam) this.root.remove(w.beam); for (const m of [old, a]) { if (m.bubble) m.bubble.visible = false; if (m.wellMesh) m.wellMesh.visible = false; if (m.sentry) m.sentry.t = 0; }
    this.allies.splice(i, 1); this.allies.forEach((q, k) => { q.index = k; }); this.root.remove(a.mesh); a.alive = false;
    const p = this.player = this._crew(a.load); p.pos.x = a.pos.x; p.pos.z = a.pos.z; p.vel.x = a.vel.x; p.vel.z = a.vel.z; p.yaw = a.yaw; p.legYaw = a.legYaw; p.hp = Math.max(p.maxHp * 0.3, p.maxHp * a.hp / a.maxHp); p.shieldHp = p.shieldMax * (a.shieldMax ? a.shieldHp / a.shieldMax : 1); p.invuln = 2.5; Object.assign(p.armor, a.armor);
    for (const w of p.weapons) { const o = a.weapons.find(q => q.hp === w.hp); if (o && w.usesMax) w.uses = o.uses; } this.root.add(p.mesh); this.ctx.player = p; this.deathSeq = null; this.deathFlash = 0; this.slowT = 0; this.slowS = 1; this.ctx.targets.length = 0; this.ctx.targets.push(p);
    this.coneR = Math.min(30, p.maxRange * this.mods.rangeMult); for (const f of this.fans) { f.userData.fm.material.uniforms.uR.value = this.coneR; f.userData.fm.scale.setScalar(1); f.scale.set(this.coneR, 1, this.coneR); } this.ring(p.pos.x, p.pos.z, 12, p.radius + 1, 0.6, 0xffd890, 1); this.column(p.pos.x, p.pos.z, 1.2, 0.7, 0xffd890); return p;
  }

  setViewportHeight(px) { this.uniforms.uScale.value = px * 0.98; }   // drawing-buffer pixels
  lootFx(x, z) { fxLight(x, 4, z, 16, 0xffc060, 2.6, 0.7); this.ring(x, z, 0.5, 6, 0.5, 0xffc060, 0.8); this.column(x, z, 0.9, 0.6, 0xffb050); this.motes(x, z, 1.6, 14, 0xffd890, 7); }

  // ------------------------------------------------------------------ fx pools
  _initFxPools() {
    this.rings = []; this.beams = []; this.cols = [];
    for (let i = 0; i < 20; i++) { const m = new THREE.Mesh(RING_GEO, ringMat()); m.visible = false; m.renderOrder = 3; this.root.add(m); this.rings.push({ m, t: 0, life: 0, r0: 1, r1: 1, a: 1, on: false }); }
    for (let i = 0; i < 128; i++) { const m = new THREE.Mesh(boxGeo(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); m.visible = false; this.root.add(m); this.beams.push({ m, t: 0, life: 0, w: 1, on: false }); }
    const cg = new THREE.CylinderGeometry(1, 1, 60, 12, 1, true); cg.userData.own = true;
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.position.y = 30; this.root.add(m); this.cols.push({ m, t: 0, life: 0, r: 1, on: false }); }
  }
  ring(x, z, r0, r1, life, color, a = 0.9) {
    for (const o of this.rings) if (!o.on) { o.on = true; o.rag = 0; o.m.rotation.y = 0; o.t = 0; o.life = life; o.r0 = r0; o.r1 = r1; o.a = a; o.m.material.color.setHex(color); o.m.position.set(x, 0.2, z); o.m.visible = true; o.m.scale.set(r0, 1, r0); o.m.material.opacity = a; return o; }
    return null;
  }
  ragRing(x, z, r0, r1, life, color, a) { const o = this.ring(x, z, r0, r1, life, color, a); if (o) o.rag = 1 + this.rng() * 50; return o; }
  // drifting energy motes scattered irregularly over an area (visual only)
  motes(x, z, R, n, color, up = 2.5) { for (let i = 0; i < n; i++) { const a = this.rng() * TAU, r = R * Math.sqrt(this.rng()); this.addParts.emit(x + Math.cos(a) * r, 0.3 + this.rng() * 2, z + Math.sin(a) * r, (this.rng() - 0.5) * 3, up * (0.3 + this.rng()), (this.rng() - 0.5) * 3, 0.4 + this.rng() * 0.9, 0.3 + this.rng() * 0.5, 0.1, color, 0.5 + this.rng() * 0.5); } }
  beam(x1, y1, z1, x2, y2, z2, w, life, color, a = 0.9) {
    for (const o of this.beams) if (!o.on) {
      o.on = true; o.t = 0; o.life = life; o.w = w; o.a = a;
      const dx = x2 - x1, dy = y2 - y1, dz = z2 - z1, len = Math.hypot(dx, dy, dz) || 1e-3;
      o.m.material.color.setHex(color); o.m.material.opacity = a;
      o.m.position.set((x1 + x2) / 2, (y1 + y2) / 2, (z1 + z2) / 2);
      o.m.scale.set(w, w, len); o.m.lookAt(x2, y2, z2); o.m.visible = true; return o;
    }
    return null;
  }
  column(x, z, r, life, color) {
    for (const o of this.cols) if (!o.on) { o.on = true; o.t = 0; o.life = life; o.r = r; o.m.material.color.setHex(color); o.m.position.set(x, 30, z); o.m.visible = true; o.m.scale.set(r, 1, r); return o; }
    return null;
  }
  _updateFxPools(dt) {
    for (const o of this.rings) if (o.on) {
      o.t += dt; const k = o.t / o.life; if (k >= 1) { o.on = false; o.m.visible = false; continue; }
      const r = o.r0 + (o.r1 - o.r0) * (1 - (1 - k) * (1 - k)); o.m.scale.set(r, 1, r); o.m.material.opacity = o.a * (1 - k);
      if (o.rag) { const q = o.rag; o.m.scale.set(r * (1 + nz1(o.t * 9 + q) * 0.16), 1, r * (1 + nz1(o.t * 7 + q * 3) * 0.16)); o.m.rotation.y = nz1(o.t * 5 + q) * 0.6; o.m.material.opacity *= 0.65 + 0.35 * (0.5 + 0.5 * nz1(o.t * 40 + q)); }
    }
    for (const o of this.beams) if (o.on) {
      o.t += dt; const k = o.t / o.life; if (k >= 1) { o.on = false; o.m.visible = false; continue; }
      o.m.material.opacity = o.a * (1 - k); const w = o.w * (1 - k * 0.7); o.m.scale.x = w; o.m.scale.y = w;
    }
    for (const o of this.cols) if (o.on) {
      o.t += dt; const k = o.t / o.life; if (k >= 1) { o.on = false; o.m.visible = false; continue; }
      const r = o.r * (k < 0.2 ? 0.5 + k * 2.5 : 1 - (k - 0.2) * 0.6); o.m.scale.set(r, 1, r); o.m.material.opacity = 0.85 * (1 - k * k);
    }
  }

  // ------------------------------------------------------------------ particle helpers
  sparks(x, y, z, color, n, speed, life = 0.35, size = 0.35) {
    for (let i = 0; i < n; i++) {
      const a = this.rng() * TAU, u = this.rng(), s = speed * (0.4 + u);
      this.addParts.emit(x, y, z, Math.cos(a) * s, (this.rng() * 0.8 + 0.1) * speed * 0.6, Math.sin(a) * s, life * (0.6 + this.rng() * 0.6), size, size * 0.2, color, 1, 20, 1.5);
    }
  }
  smoke(x, y, z, n, size = 1.2, life = 0.9, color = 0x555a60, up = 2, alpha = 0.5) {
    for (let i = 0; i < n; i++) this.smokeParts.emit(x + (this.rng() - 0.5) * 0.6, y, z + (this.rng() - 0.5) * 0.6, (this.rng() - 0.5) * 1.5, up * (0.6 + this.rng() * 0.8), (this.rng() - 0.5) * 1.5, life * (0.7 + this.rng() * 0.6), size * 0.5, size * 1.8, color, alpha, -0.2, 0.8);
  }
  explosionFx(x, z, r, color = 0xffa040) {
    const ap = this.addParts;
    ap.emit(x, 1.5, z, 0, 0, 0, 0.18, r * 1.6, r * 2.6, 0xffffff, 0.9);
    ap.emit(x, 1.2, z, 0, 0.5, 0, 0.4, r * 1.4, r * 2.0, color, 0.8);
    fxLight(x, 2 + r * 0.5, z, 8 + r * 4.5, color, Math.min(5, 1.6 + r * 0.45), 0.22 + r * 0.05);
    if (r >= 2.4) { fxShock(x, z, r * 2.6, Math.min(0.05, 0.009 + r * 0.0032), 0.3 + r * 0.022); this.scorch.add(x, z, r * 0.85, this.time); }
    const n = Math.min(26, 6 + Math.floor(r * 3));
    for (let i = 0; i < n; i++) { const a = this.rng() * TAU, sp = (3 + this.rng() * 7) * (0.5 + r * 0.25); ap.emit(x, 0.8, z, Math.cos(a) * sp, 2 + this.rng() * 6, Math.sin(a) * sp, 0.35 + this.rng() * 0.4, 0.5, 0.1, this.rng() < 0.5 ? color : 0xffe080, 1, 14, 1.2); }
    this.smoke(x, 1, z, Math.min(10, 3 + Math.floor(r)), r * 0.7, 1.1, 0x44484e, 3, 0.55);
    this.ring(x, z, r * 0.3, r, 0.35, color, 0.8);
    if (r >= 2.5) { // big: secondary fireballs + lingering smoke + embers
      for (let i = 0; i < 4; i++) { const a = this.rng() * TAU, d = this.rng() * r * 0.6; ap.emit(x + Math.cos(a) * d, 1 + this.rng() * 1.5, z + Math.sin(a) * d, 0, 2, 0, 0.35 + this.rng() * 0.3, r * 0.7, r * 1.3, i & 1 ? 0xff6020 : 0xffb040, 0.8); }
      this.smoke(x, 2, z, 4, r * 1.1, 1.8, 0x2a2c30, 4, 0.6);
      this.sparks(x, 1.5, z, 0xffe9a0, Math.min(14, 6 + Math.floor(r)), 10 + r, 0.6, 0.4);
    }
  }
  // Impact feedback: tinted spark burst + short flash; dust for walls/props; larger for aoe.
  _impact(x, y, z, color, type, big) {
    const ap = this.addParts, n = big ? 7 : 3;
    this.sparks(x, y, z, color, n, big ? 9 : 7, 0.25, big ? 0.4 : 0.3);
    ap.emit(x, y, z, 0, 0, 0, 0.07, big ? 2.2 : 1.2, 0.3, 0xffffff, 0.9);
    if (type === 'wall') this._scar(x, y, z, color, big);
    if (type === 'wall' || type === 'prop') this.smokeParts.emit(x, y, z, (this.rng() - 0.5) * 1.5, 1 + this.rng(), (this.rng() - 0.5) * 1.5, 0.5, 0.4, big ? 2.2 : 1.3, 0x8a8478, 0.45, -0.2, 1);
  }
  // a shot that ended on a real wall leaves a hole in it (cover that can be shot away keeps none)
  _scar(x, y, z, color, big) {
    const f = this.dungeon.clearance; if (!f) return; const d = f(x, z); if (d > 0.9 || d < -1.5) return;
    const nx = f(x + 0.4, z) - f(x - 0.4, z), nz = f(x, z + 0.4) - f(x, z - 0.4), l = Math.hypot(nx, nz); if (l < 0.2 || nz < -0.3 * l) return;   // the far side of a wall is never in view
    this.marks.scar(x - nx / l * d, y, z - nz / l * d, nx / l, nz / l, big ? 1.5 : 0.6 + this.rng() * 0.3, color, this.time);
  }
  _ricochet(x, y, z, dx, dz) {
    for (let i = 0; i < 4; i++) { const a = Math.atan2(-dx, -dz) + (this.rng() - 0.5) * 2.2, s = 6 + this.rng() * 7; this.addParts.emit(x, y, z, Math.sin(a) * s, 1 + this.rng() * 3, Math.cos(a) * s, 0.25 + this.rng() * 0.2, 0.28, 0.06, i & 1 ? 0xffffff : 0xffe08a, 1, 18, 1); }
  }
  // the orrery caught a shot: it flares where it was struck and in its heart
  _veilHit(s, x, y, z) {
    this.sparks(x, y, z, 0xc8b0ff, 4, 8, 0.3, 0.35); if (this.time - (s.hitAt || -9) < 0.12) return; s.hitAt = this.time; const cx = (s.x0 + s.x1) / 2, cz = (s.z0 + s.z1) / 2;
    this.addParts.emit(cx, 4.4, cz, 0, 0, 0, 0.2, 5, 7, 0xa890ff, 0.5); this.beam(cx, 4.4, cz, x, y, z, 0.16, 0.16, 0xd8c8ff, 0.9); sfxAt('hitshield', 0.8, x, z);
  }
  // Walking into something low and breakable. It gives way, the mech stumbles: the lighter the mech and the harder the thing, the worse
  _shoulder(m, free) {
    const D = this.dungeon, v = Math.hypot(m.vel.x, m.vel.z); if (!D.bump || v < 2.5 || m.phased || (m.leap && !free)) return;
    const s = D.bump(m.pos.x, m.pos.z, Math.max(m.radius, m.hullR - 0.45) + 0.12); if (!s) return; const x = (s.x0 + s.x1) / 2, z = (s.z0 + s.z1) / 2, ex = x - m.pos.x, ez = z - m.pos.z; if (ex * m.vel.x + ez * m.vel.z <= 0) return;
    const over = { light: 1, medium: 2, heavy: 3 }[m.chassis.size] - D.hardness(s); if (over < 0 && !free) return;
    const isP = m === this.player, hex = s.blast ? s.blast.hex : s.kind === 'console' ? 0x80d0ff : 0xffd080, near = clamp(1.4 - Math.hypot(this.player.pos.x - x, this.player.pos.z - z) / 30, 0, 1); D.crush(s);
    for (let i = 0; i < 9; i++) { const a = Math.atan2(m.vel.x, m.vel.z) + (this.rng() - 0.5) * 2, q = v * (0.6 + this.rng()); this.smokeParts.emit(x, 0.5, z, Math.sin(a) * q, 1 + this.rng() * 2, Math.cos(a) * q, 0.7 + this.rng() * 0.4, 1, 3.2, 0x9a8a74, 0.5, 0, 2); }
    this.sparks(x, 1.2, z, hex, 12, 11, 0.5, 0.45); if (s.kind === 'charge') sfxAt('shieldbreak', 0.7, x, z);
    { const mt = this._hard(s), C = this._grit(); this.debris(x, 1.2, z, isP ? 12 : 6, mt ? 0x6a6058 : C.stone, 0.9, mt ? 'hard' : 'stone', m.vel.x * 1.1, m.vel.z * 1.1); this.smoke(x, 0.8, z, 5, 2, 1.1, C.dust, 1.2, 0.5); } if (free) return;
    const g = Math.min(2, over + (m.boosting ? 1 : 0)), keep = [0.15, 0.5, 0.82][g]; m.vel.x *= keep; m.vel.z *= keep; m.stK = [0.65, 0.4, 0.2][g]; m.stD = m.stT = [1.15, 0.7, 0.35][g];
    m.spin = (m.spin || 0) + (Math.sign(ex * m.vel.z - ez * m.vel.x) || 1) * [0.95, 0.5, 0.2][g]; this.shakeAmt = Math.max(this.shakeAmt, [0.6, 0.45, 0.35][g] * near); sfxAt(this._hard(s) ? 'crash' : 'slam', 1.2, x, z); if (isP) { sfx('stompL', 1.2); this.events.push({ type: 'smash', k: 1 - g * 0.4 }); }
  }
  // Debris for a destroyed prop {x,z,cls,size,y}
  // something volatile went up: hurts everyone near it and sets off its neighbours a beat later
  _boom(d) {
    const b = d.blast, P = this.player; this.explosionFx(d.x, d.z, b.r * 0.8, b.hex); this.shakeAmt = Math.max(this.shakeAmt, Math.min(1.1, b.r * 0.11) * clamp(1.4 - Math.hypot(P.pos.x - d.x, P.pos.z - d.z) / 34, 0, 1));
    sfxAt(b.r > 9 ? 'boomL' : 'boomM', 1, d.x, d.z); const el = b.el ? { [b.el]: 1 } : undefined;
    if (b.kind === 'shock') for (let i = 0; i < 5; i++) { const a = this.rng() * TAU; this._bolt(d.x, 2, d.z, d.x + Math.cos(a) * b.r, 0.5, d.z + Math.sin(a) * b.r, b.hex); }
    else if (b.kind === 'acid') { for (let i = 0; i < 16; i++) { const a = this.rng() * TAU, s = 4 + this.rng() * 8; this.addParts.emit(d.x, 1.6, d.z, Math.cos(a) * s, 4 + this.rng() * 6, Math.sin(a) * s, 0.6 + this.rng() * 0.5, 0.7, 0.3, b.hex, 0.9, 20, 0.6); } this.smoke(d.x, 1, d.z, 6, b.r * 0.45, 1.6, 0x5a7a20, 2, 0.5); }
    for (const e of this.enemies) { if (!e.alive) continue; const q = Math.hypot(e.pos.x - d.x, e.pos.z - d.z), rr = b.r + e.radius; if (q < rr) this._hitEnemy(e, b.dmg * (70 + Math.min(e.maxHp, 900) * (e.boss ? 0.04 : 0.32)) * (1 - 0.5 * q / rr), { el }); }
    for (const a of this.ctx.targets) { if (!a.alive) continue; const q = Math.hypot(a.pos.x - d.x, a.pos.z - d.z), rr = b.r * 0.8; if (q < rr) a.takeDamage(b.dmg * a.maxHp * 0.075 * (1 - 0.5 * q / rr), { team: 'enemy', aoe: true }, d.x, d.z, el); }
    if (this.dungeon.damageArea) this.dungeon.damageArea(d.x, d.z, b.r * 0.85, 130 * b.dmg);
  }
  _debris(d) {
    if (d.soft) { const col = { egg: 0xc8b070, shard: 0x9fb4ff, urn: 0xb0a898, bones: 0xc8b890, shroom: 0x9ac060 }[d.kind] || 0x9a7a48, wet = d.kind === 'egg'; for (let i = 0; i < 6; i++) { const a = this.rng() * TAU, s = 2 + this.rng() * 4; this.addParts.emit(d.x, d.y + 0.2, d.z, Math.cos(a) * s, 2 + this.rng() * 4, Math.sin(a) * s, 0.4 + this.rng() * 0.4, 0.3, 0.15, col, 0.9, 20, 0.6); } sfxAt(wet ? 'hitflesh' : 'crumble', 0.35, d.x, d.z); return; }
    if (d.blast) (this.booms || (this.booms = [])).push({ d, t: 0.06 + this.rng() * 0.14 });
    const sz = d.size || 2, y = (d.y != null ? d.y : 1), cls = d.cls || 'crate', ap = this.addParts, sp = this.smokeParts;
    const glass = cls === 'glass';
    const col = glass ? 0xbff4ff : cls === 'crate' ? 0x9a7a48 : cls === 'console' ? 0x56667c : 0x8a8e94;
    const n = glass ? 18 : 10;
    for (let i = 0; i < n; i++) {
      const a = this.rng() * TAU, s = (3 + this.rng() * 7) * (0.5 + sz * 0.15);
      ap.emit(d.x + (this.rng() - 0.5) * sz * 0.5, y + this.rng() * sz * 0.4, d.z + (this.rng() - 0.5) * sz * 0.5, Math.cos(a) * s, 3 + this.rng() * 7, Math.sin(a) * s, 0.6 + this.rng() * 0.6, glass ? 0.3 : 0.55, glass ? 0.1 : 0.4, glass && this.rng() < 0.5 ? 0xffffff : col, 1, 22, 0.6);
    }
    if (!glass) { const mt = this._hard(d); this.debris(d.x, y, d.z, Math.min(9, 3 + Math.round(sz * 1.2)), mt || cls === 'console' ? 0x6a6058 : this._grit().stone, 0.45 + sz * 0.1, mt || cls === 'console' ? 'hard' : 'stone'); }
    for (let i = 0; i < 3; i++) sp.emit(d.x + (this.rng() - 0.5) * sz * 0.6, y, d.z + (this.rng() - 0.5) * sz * 0.6, (this.rng() - 0.5) * 3, 1.5 + this.rng() * 1.5, (this.rng() - 0.5) * 3, 1.0 + this.rng() * 0.5, sz * 0.4, sz * 1.1, glass ? 0xb0c8d0 : 0x8a8478, 0.5, -0.2, 0.8);
    if (!glass) this.sparks(d.x, y, d.z, cls === 'console' ? 0x80d0ff : 0xffd080, cls === 'console' ? 10 : 4, 9, 0.4, 0.3);
    this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.3, 0.1 + sz * 0.03) * clamp(1.4 - Math.hypot(this.player.pos.x - d.x, this.player.pos.z - d.z) / 30, 0, 1));
    sfxAt(glass ? 'shieldbreak' : 'crumble', glass ? 0.5 : 0.8, d.x, d.z);
  }
  _drainDestroyed() {
    const dun = this.dungeon; if (!dun.drainDestroyed) return;
    const list = dun.drainDestroyed(); if (!list) return;
    for (let i = 0; i < list.length; i++) this._debris(list[i]);
    if (list.length) list.length = 0;
  }
  // damage-stage fx for player/allies: 2 light smoke, 3 sparks, 4 heavy smoke, 5 fire (6 = explosion on death)
  _stageFx(m, dt) {
    const f = m.hp / m.maxHp; if (f > 0.83) return;
    const stage = f > 0.66 ? 2 : f > 0.5 ? 3 : f > 0.33 ? 4 : 5;
    m.dmgT -= dt; if (m.dmgT > 0) return;
    const sc = m.model.scale, y = (m.model.H + 1.2) * sc;
    const x = m.pos.x + (this.rng() - 0.5) * m.radius, z = m.pos.z + (this.rng() - 0.5) * m.radius;
    if (stage === 2) { m.dmgT = 0.45; this.spawnFx('smoke', x, z, { y, scale: 1 }); }
    else if (stage === 3) { m.dmgT = 0.4; if (this.rng() < 0.5) this.spawnFx('spark', x, z, { y }); else this.spawnFx('smoke', x, z, { y, scale: 1 }); }
    else if (stage === 4) { m.dmgT = 0.22; this.spawnFx('smoke', x, z, { y, scale: 2 }); if (this.rng() < 0.2) this.spawnFx('spark', x, z, { y }); }
    else { m.dmgT = 0.14; this.spawnFx('fire', x, z, { y: y - 0.3, scale: 1.2 }); if (this.rng() < 0.5) this.spawnFx('smoke', x, z, { y: y + 0.5, scale: 2 }); if (this.rng() < 0.15) this.spawnFx('spark', x, z, { y }); }
    m._stage = stage;
  }

  spawnFx(kind, x, z, o) {
    o = o || {}; const col = o.color != null ? o.color : 0xffb050, r = o.radius || o.scale || 2, y = o.y != null ? o.y : 1.2;
    switch (kind) {
      case 'explosion': case 'death': {
        this.explosionFx(x, z, r, col);
        if (r >= 2) this.shakeAmt = Math.max(this.shakeAmt, Math.min(1.2, r * 0.12) * clamp(1.4 - Math.hypot(this.player.pos.x - x, this.player.pos.z - z) / 30, 0, 1));
        break;
      }
      case 'debris': this.debris(x, y, z, o.count || 8, col, o.scale || 1, o.kind); break;
      case 'ring': case 'shockwave': case 'telegraph': this.ring(x, z, o.r0 != null ? o.r0 : r * 0.2, r, o.life || 0.4, col, 0.8); break;
      case 'smoke': {
        const sc = o.scale || 1, dark = sc >= 1.5;
        this.smokeParts.emit(x + (this.rng() - 0.5) * 0.4, y, z + (this.rng() - 0.5) * 0.4, (this.rng() - 0.5) * 1.2, (dark ? 3.2 : 2.2) + this.rng(), (this.rng() - 0.5) * 1.2,
          (dark ? 1.4 : 1.0) + this.rng() * 0.4, 0.5 * sc, (dark ? 2.6 : 1.7) * sc, o.color != null ? o.color : (dark ? 0x2a2c30 : 0x777c82), dark ? 0.65 : 0.45, -0.3, 0.6);
        break;
      }
      case 'spark': {
        const sc = o.scale || 1, c = o.color != null ? o.color : 0xffe080, n = Math.round(5 * sc);
        for (let i = 0; i < n; i++) { const a = this.rng() * TAU, s = 4 + this.rng() * 7; this.addParts.emit(x, y, z, Math.cos(a) * s, 2 + this.rng() * 5, Math.sin(a) * s, 0.2 + this.rng() * 0.3, 0.28, 0.06, this.rng() < 0.4 ? 0xffffff : c, 1, 20, 1); }
        this.addParts.emit(x, y, z, 0, 0, 0, 0.06, 1.0, 0.2, 0xffffff, 0.8);
        break;
      }
      case 'fire': {
        const sc = o.scale || 1;
        this.addParts.emit(x + (this.rng() - 0.5) * 0.5, y, z + (this.rng() - 0.5) * 0.5, (this.rng() - 0.5), 3.5 + this.rng() * 2, (this.rng() - 0.5), 0.45 + this.rng() * 0.2, 1.1 * sc, 0.2, this.rng() < 0.5 ? 0xff7020 : 0xff3a10, 0.85, -1, 0.5);
        this.addParts.emit(x, y + 0.3, z, 0, 3, 0, 0.3, 0.6 * sc, 0.1, 0xffd070, 0.8);
        break;
      }
      case 'steam': this.smoke(x, y, z, o.count || 4, r * 0.5, 0.8, 0xbfd8e8, 3, 0.4); break;
      case 'flash': case 'muzzle': this.addParts.emit(x, y, z, 0, 0, 0, 0.08, r * 0.8, r * 0.2, col, 1); break;
      case 'spawn': this.ring(x, z, 0.5, 3, 0.45, col, 0.9); this.sparks(x, 1, z, col, 8, 6, 0.5); this.addParts.emit(x, 2, z, 0, 0, 0, 0.25, 4, 1, col, 0.7); break;
      case 'heal': for (let i = 0; i < (o.count || 6); i++) this.addParts.emit(x + (this.rng() - 0.5) * 2, 0.5, z + (this.rng() - 0.5) * 2, 0, 3 + this.rng() * 2, 0, 0.7, 0.5, 0.1, 0x60ff90, 0.9); break;
      default: this.sparks(x, y, z, col, o.count || 6, 8);
    }
  }

  // ------------------------------------------------------------------ enemies / pickups API
  _spawnOne(kind, x, z, roomId, tier, entr, eyaw, extra) {   // extra: more createEnemy opts (boss stage, starting hp...)
    const e = createEnemy(kind, x, z, Object.assign({ tier, roomId, entr, eyaw }, extra));
    if (!e) return null;
    if (e.roomId === undefined) e.roomId = roomId;
    this.enemies.push(e); this.scene.add(e.mesh);
    if (!entr) this.spawnFx('spawn', x, z, { color: 0xff6040 });
    return e;
  }
  spawnEnemies(list, roomId, tier) {
    this.curRoomId = roomId; this.curTier = tier || 1;
    for (const s of list) this._spawnOne(s.kind, s.x, s.z, roomId, this.curTier, s.entr, s.eyaw, s.opts);
  }
  aliveInRoom(roomId) { let n = 0; for (const e of this.enemies) if (e.alive && e.roomId === roomId) n++; return n; }

  // item: a found part (type 'part'); it lies there under a beam in its rarity color until somebody walks over
  addPickup(type, amount, x, z, item) {
    if (!item && type !== 'schem' && this.pickups.length >= MAX_PICKUPS) { let b = null, bd = 1e9; for (const p of this.pickups) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (p.type === type && d < bd) { bd = d; b = p; } } if (b) { b.amount += amount; return; } }
    const a = this.rng() * TAU, s = (3 + this.rng() * 4) / 3.5, q = this._pq || (this._pq = { x: 0, z: 0 }); q.x = x + Math.cos(a) * s; q.z = z + Math.sin(a) * s;
    if (this.dungeon.collide) this.dungeon.collide(q, 1);   // beside the wreck, and never inside a wall
    const k = { type, amount, x, z, vx: (q.x - x) * 3.5, vz: (q.z - z) * 3.5, age: 0, pull: false, got: false, item: item || null, color: item ? RARITY[item.rarity].color : type === 'schem' ? '#6fd8ff' : null };   // the visible chunks (scrapfx.js) follow this record
    this.pickups.push(k); this.scrapfx.drop(k, 1.8);
    if (k.color) { k.beam = new THREE.Mesh(PART_BEAM || (PART_BEAM = new THREE.CylinderGeometry(0.16, 0.42, 9, 8, 1, true).translate(0, 4.5, 0)), new THREE.MeshBasicMaterial({ color: k.color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); this.root.add(k.beam); }
  }
  healPlayer(amount) { const p = this.player; if (!p.alive) return; p.hp = Math.min(p.maxHp, p.hp + amount); this.spawnFx('heal', p.pos.x, p.pos.z, { count: 4 }); sfx('heal', 0.6); }
  coolPlayer(amount) { const p = this.player; p.heat = Math.max(0, p.heat - amount); this.spawnFx('steam', p.pos.x, p.pos.z, { count: 3 }); sfx('vent', 0.5); }
  reviveAllies() {
    for (const a of this.allies) if (!a.alive && !a.squad) {   // your own mechs stay down
      a.alive = true; a.hp = Math.round(a.maxHp * 0.3); a.mesh.visible = true; if (a.wreck) a.wreck.visible = false;
      a.invuln = 1; this.spawnFx('heal', a.pos.x, a.pos.z, { count: 10 }); this.ring(a.pos.x, a.pos.z, 1, 5, 0.6, 0x60ff90);
    }
  }

  // ------------------------------------------------------------------ projectile system
  fireProjectile(o) {
    const kind = o.kind || 'bullet', col = o.color != null ? o.color : 0xffffff, look = lookOf(kind, col), pool = look || kind;   // look: green shots have their own model (shots.js)
    let mesh; const free = this.pFree[pool] || (this.pFree[pool] = []);
    if (free.length) mesh = free.pop();
    else {
      if (this.projs.length > 360) return null;
      mesh = look ? makeShot(look) : new THREE.Mesh(projGeo(kind), basicMat(0xffffff));
      if (!look && (kind === 'plasma' || kind === 'shell')) { const h = new THREE.Mesh(sphGeo(1, 8, 6), HALO_MAT.clone()); h.scale.setScalar(kind === 'plasma' ? 0.8 : 1.6); mesh.add(h); mesh.userData.halo = h; }
      this.root.add(mesh);
    }
    if (look) dressShot(mesh, col); else mesh.material = basicMat(col);
    if (mesh.userData.halo) mesh.userData.halo.material.color.setHex(col);
    const size = o.size || 1;
    mesh.scale.setScalar(kind === 'bullet' || kind === 'laser' || kind === 'rail' || kind === 'missile' ? 1 : size);
    if (kind === 'bullet' || kind === 'missile' || kind === 'laser') mesh.scale.set(size, size, 1);
    const dx = o.dx, dz = o.dz; const l = Math.hypot(dx, dz) || 1;
    const p = {
      kind, mesh, team: o.team || 'enemy', x: o.x, z: o.z, y: o.y != null ? o.y : 2.2, y0: o.y != null ? o.y : 2.2,
      dx: dx / l, dz: dz / l, speed: o.speed || 30, damage: o.damage || 5, radius: o.radius || 0.5, life: o.life || 2, life0: o.life || 2,
      homing: o.homing || null, aoe: o.aoe || 0, pierce: o.pierce || 0, hit: [], color: col, src: o.src || null, size, trail: 0, look, pool,
      status: o.status || null, lob: kind === 'shell', lastPartial: -1, chain: o.chain || 0, chainR: o.chainR || 9, sp: o.sp || null, w: o.w || null, linger: o.linger || null, el: o.el || null,
    };
    if (kind === 'missile') { const s = p.speed; p.mT = MSL.coast * (0.85 + this.rng() * 0.3); p.mA = s * MSL.acc; p.mV = s * (p.team === 'player' ? MSL.top : MSL.topE); p.speed = s * MSL.v0; if (p.team !== 'player') p.life += 0.7; }
    // a barrel can poke through a wall or crate: the shot then starts on the shooter's side of it
    const from = o.src && o.src.pos ? o.src.pos : o.from;
    if (from && !p.lob && this.dungeon.shotBlock) { const sb = this._sb; sb.mult = 1; this.dungeon.shotBlock(from.x, from.z, p.x, p.z, sb); if (sb.mult <= 0) { p.x = from.x + (sb.x - from.x) * 0.92; p.z = from.z + (sb.z - from.z) * 0.92; } }
    // something is closer than the end of the barrel: the shot starts inside it, so point blank always connects
    if (p.team === 'player' && !p.lob) { const P = p.src && p.src.pos ? p.src : this.player; let bd = 1e9, be = null; for (const e of this.enemies) { if (!e.alive) continue; const ex = e.pos.x - P.pos.x, ez = e.pos.z - P.pos.z, d = Math.hypot(ex, ez), f = ex * p.dx + ez * p.dz; if (d < bd && d < (P.radius || 2) + e.radius + 2.2 && f > -0.6 && Math.abs(ex * p.dz - ez * p.dx) < e.radius + p.radius + 0.7) { bd = d; be = e; } } if (be) { p.x = be.pos.x; p.z = be.pos.z; p.pb = true; } }
    if (p.team !== 'player') { let bd = 36, be = null; for (const e of this.enemies) { if (!e.alive) continue; const dx = e.pos.x - p.x, dz = e.pos.z - p.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; be = e; } } if (be) be._firedAt = this.time; }
    if (p.team !== 'player') sfxAt(ESFX[kind] || 'eshot', Math.min(1.25, 0.75 + size * 0.2), p.x, p.z);
    mesh.position.set(p.x, p.y, p.z); mesh.rotation.set(0, Math.atan2(p.dx, p.dz), 0); mesh.visible = true;
    this.projs.push(p);
    return p;
  }
  // the smoke screen covering a mech, whoever laid it
  _inSmoke(a) {
    const on = (m) => { const U = m.ab && m.ab.utility; return U && U.on && U.def.id === 'smoke' && (a.pos.x - m.smX) ** 2 + (a.pos.z - m.smZ) ** 2 < U.def.radius ** 2 ? U.def : null; };
    let s = on(this.player); if (!s || !s.chaff) for (const m of this.allies) { const q = on(m); if (q && (!s || q.chaff)) s = q; } return s;
  }
  _smokeMiss(a) { const s = this._inSmoke(a); return !!s && this.rng() < s.miss; }
  _releaseProj(i) {
    const p = this.projs[i]; p.mesh.visible = false; (this.pFree[p.pool] || (this.pFree[p.pool] = [])).push(p.mesh);
    const l = this.projs.length - 1; this.projs[i] = this.projs[l]; this.projs.pop();
  }
  _updateProjectiles(dt) {
    const dun = this.dungeon, tmp = this._tmp, player = this.player, ecl = player.eclActive, epx = player.pos.x, epz = player.pos.z;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.life -= dt;
      if (p.mT !== undefined) {
        if (p.mT > 0) { p.mT -= dt; p.y -= dt * 1.2; if (p.mT <= 0) { this.addParts.emit(p.x - p.dx * 0.8, p.y, p.z - p.dz * 0.8, 0, 0, 0, 0.18, 1.8 * Math.min(1.6, p.size), 0.3, 0xffd080, 1); if (p.size > 1.5) sfxAt('missile', 0.9, p.x, p.z); } }
        else if (p.speed < p.mV) p.speed = Math.min(p.mV, p.speed + p.mA * dt);
      }
      if (p.homing && p.team !== 'player') { const s = this._inSmoke(p.homing); if (s && s.chaff) p.homing = null; }   // chaff: nothing to lock on to
      if (p.homing && !(p.mT > 0)) {
        let t = p.homing;
        if (!t.alive) { t = p.homing = (p.team === 'player') ? this._nearestEnemy(p.x, p.z, 26) : null; }
        if (t) {
          const tx = t.pos.x - p.x, tz = t.pos.z - p.z, want = Math.atan2(tx, tz), cur = Math.atan2(p.dx, p.dz);
          const na = cur + clamp(angDiff(cur, want), -5.5 * dt, 5.5 * dt); p.dx = Math.sin(na); p.dz = Math.cos(na);
        }
      }
      const step = p.pb ? (p.pb = false, 0) : p.speed * dt * (ecl && p.team === 'enemy' && (p.x - epx) * (p.x - epx) + (p.z - epz) * (p.z - epz) < 900 ? 0.4 : 1), nx = p.x + p.dx * step, nz = p.z + p.dz * step;
      let dead = false, impact = false;
      if (p.lob) {
        const k = 1 - p.life / p.life0; p.y = p.y0 + Math.sin(clamp(k, 0, 1) * Math.PI) * 9;
        p.x = nx; p.z = nz; p.mesh.rotation.y += dt * 6;
        if (p.life <= 0) { dead = true; impact = true; }
      } else {
        // walls
        if (dun && dun.shotBlock) {
          const sb = this._sb; sb.mult = 1; sb.partialId = -1; sb.propId = -1; sb.propDestructible = false;
          dun.shotBlock(p.x, p.z, nx, nz, sb, true);
          if (sb.mult <= 0) {
            dead = true; impact = p.aoe > 0; p.x = sb.x; p.z = sb.z;
            if (sb.propDestructible && sb.propId >= 0 && dun.damageProp) dun.damageProp(sb.propId, p.damage);
            if (!impact) this._impact(sb.x, p.y, sb.z, p.color, sb.propDestructible ? 'prop' : 'wall', false);
            if (p.speed > 20) this._ricochet(sb.x, p.y, sb.z, p.dx, p.dz);
          }
          else if (sb.veil && p.lastVeil !== sb.veil.id && (p.lastVeil = sb.veil.id, this.rng() < 0.5)) { dead = true; impact = p.aoe > 0; p.x = sb.vx; p.z = sb.vz; this._veilHit(sb.veil, sb.vx, p.y, sb.vz); }
          else if (sb.partialId >= 0 && p.lastPartial !== sb.partialId) {
            p.lastPartial = sb.partialId;
            if (sb.propDestructible && sb.propId >= 0 && dun.damageProp) dun.damageProp(sb.propId, p.damage * 0.8);
            p.damage *= sb.mult; this._ricochet(nx, p.y, nz, p.dx, p.dz); this._impact(nx, p.y, nz, 0xcccccc, 'prop', false);
          }
        } else if (dun && dun.collide) { tmp.x = nx; tmp.z = nz; dun.collide(tmp, 0.2); if (Math.abs(tmp.x - nx) + Math.abs(tmp.z - nz) > 0.02) { dead = true; impact = true; p.x = nx; p.z = nz; this._impact(nx, p.y, nz, p.color, 'wall', false); } }
        if (!dead) {
          p.x = nx; p.z = nz;
          if (p.team === 'player') {
            for (let j = 0; j < this.enemies.length; j++) {
              const e = this.enemies[j]; if (!e.alive) continue;
              const rr = p.radius + e.radius, ex = e.pos.x - p.x, ez = e.pos.z - p.z;
              if (ex * ex + ez * ez < rr * rr && p.hit.indexOf(e) < 0) {
                this._hitEnemy(e, p.damage, p); if (p.chain) this._chain(e, p);
                if (p.aoe) { p.direct = e; impact = true; dead = true; break; }
                this._impact(p.x, p.y, p.z, p.color, 'mech', false);
                if (p.linger && p.linger.one) { const a = this.rng() * TAU, r = 0.9 * Math.sqrt(this.rng()), k = e.radius * 0.5; this._pool(e.pos.x - p.dx * k + Math.sin(a) * r, e.pos.z - p.dz * k + Math.cos(a) * r, p.linger); p.linger = null; }   // the fire drops on whatever it hit first
                if (p.pierce > 0) { p.pierce--; p.hit.push(e); } else { dead = true; break; }
              }
            }
          } else {
            const tg = this.ctx.targets;
            for (let j = 0; j < tg.length; j++) {
              const a = tg[j]; if (!a.alive) continue;
              const rr = p.radius + a.radius * 0.85, ex = a.pos.x - p.x, ez = a.pos.z - p.z;
              if (ex * ex + ez * ez < rr * rr && p.hit.indexOf(a) < 0) {
                if (a.invuln > 0) { p.hit.push(a); continue; }
                if (this._smokeMiss(a)) { p.hit.push(a); p.homing = null; this.smoke(p.x, p.y, p.z, 1, 1.6, 0.6, 0xa89c8c, 0.6, 0.4); continue; }
                a.takeDamage(p.damage, { team: 'enemy', proj: p });
                if (p.status && a.applyStatus) a.applyStatus(p.status.name, p.status.dur);
                this._impact(p.x, p.y, p.z, p.color, 'mech', false);
                if (p.aoe) { p.direct = a; impact = true; dead = true; break; }
                if (p.pierce > 0) { p.pierce--; p.hit.push(a); } else { dead = true; break; }
              }
            }
          }
        }
        if (!dead && p.life <= 0) { dead = true; impact = p.aoe > 0; }
      }
      if (dead) {
        if (impact) {
          if (p.aoe) { this.aoe(p.x, p.z, p.aoe, p.damage * (p.direct ? 0.6 : 1), p.team, p.src, p.direct, p.el); this.explosionFx(p.x, p.z, p.aoe, p.team === 'player' ? 0xffa040 : 0xff5030); if (p.aoe >= 2) this._impact(p.x, p.y, p.z, p.color, 'wall', true); sfxAt(p.aoe >= 4 ? 'boomM' : 'boomS', p.team === 'player' ? 0.95 : 0.75, p.x, p.z); }
          else this._impact(p.x, p.y, p.z, p.color, 'wall', false);
        }
        if (p.linger && p.team === 'player') this._pool(p.x, p.z, p.linger);
        this._releaseProj(i); continue;
      }
      const m = p.mesh; m.position.set(p.x, p.y, p.z);
      if (p.homing || p.kind === 'missile') m.rotation.y = Math.atan2(p.dx, p.dz);
      if (p.look) tickShot(p, dt, this, i);
      else if (p.kind === 'missile' && !(p.mT > 0)) { p.trail -= dt; if (p.trail <= 0) { p.trail = 0.04; this.smokeParts.emit(p.x - p.dx * 0.8, p.y, p.z - p.dz * 0.8, 0, 0.5, 0, 0.5, 0.5, 1.4, 0xaaaaaa, 0.4, 0, 1); this.addParts.emit(p.x - p.dx * 0.7, p.y, p.z - p.dz * 0.7, 0, 0, 0, 0.15, 0.9, 0.2, 0xffb060, 0.9); } }
      else if (p.kind === 'plasma' || p.kind === 'shell') { m.scale.setScalar(p.size * (1 + Math.sin(this.time * 20 + i) * 0.08)); if (p.kind === 'plasma' && this.rng() < dt * 28) this.addParts.emit(p.x + (this.rng() - 0.5) * 1.1, p.y + (this.rng() - 0.5) * 0.8, p.z + (this.rng() - 0.5) * 1.1, (this.rng() - 0.5) * 6, 2, (this.rng() - 0.5) * 6, 0.11, 0.35, 0.1, 0xd8fff0, 1); if (p.kind === 'plasma' && ARC_COL.has(p.color)) { m.scale.set(p.size * (0.85 + this.rng() * 0.35), p.size * (0.85 + this.rng() * 0.35), p.size * (0.8 + this.rng() * 0.6)); p.trail -= dt; if (p.trail <= 0) { p.trail = 0.02 + this.rng() * 0.04; this.addParts.emit(p.x - p.dx * this.rng() * 1.4 + (this.rng() - 0.5) * 0.9, p.y + (this.rng() - 0.5) * 0.9, p.z - p.dz * this.rng() * 1.4 + (this.rng() - 0.5) * 0.9, (this.rng() - 0.5) * 5, (this.rng() - 0.3) * 4, (this.rng() - 0.5) * 5, 0.15 + this.rng() * 0.3, 0.3 + this.rng() * 0.4, 0.1, this.rng() < 0.3 ? 0xffffff : p.color, 1); } }
      { const hh = m.userData.halo; if (hh && p.kind === 'plasma') { hh.scale.setScalar(0.62 + this.rng() * 0.34); hh.rotation.set(this.rng() * 3, this.rng() * 3, 0); } } }
      else if ((p.kind === 'rail' || p.kind === 'bullet') && ARC_COL.has(p.color)) { p.trail -= dt; if (p.trail <= 0) { p.trail = 0.015 + this.rng() * 0.05; this.addParts.emit(p.x - p.dx * this.rng() * 3 + (this.rng() - 0.5) * 0.5, p.y + (this.rng() - 0.5) * 0.5, p.z - p.dz * this.rng() * 3 + (this.rng() - 0.5) * 0.5, (this.rng() - 0.5) * 4, (this.rng() - 0.5) * 3, (this.rng() - 0.5) * 4, 0.12 + this.rng() * 0.25, 0.25 + this.rng() * 0.35, 0.1, p.color, 0.9); } }
    }
  }
  _pool(x, z, L) {
    if (!L.fire && (!this._spT || this.time - this._spT > 0.12)) { this._spT = this.time; this.marks.splat(x, z, L.r * 1.05, L.color, this.time); }
    const ps = this.pools || (this.pools = []);
    for (const q of ps) if (Math.abs(q.x - x) < 1.3 && Math.abs(q.z - z) < 1.3 && q.L.color === L.color) { q.t = L.life; return; }
    if (ps.length >= 14) { const o = ps.shift(); this.root.remove(o.mesh); }
    const mat = this._poolMat || (this._poolMat = {}); const mm = mat[L.color] || (mat[L.color] = new THREE.MeshBasicMaterial({ color: L.color, transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(this._poolGeo || (this._poolGeo = new THREE.CircleGeometry(1, 16).rotateX(-Math.PI / 2)), mm); mesh.position.set(x, 0.1, z); mesh.scale.setScalar(L.r); this.root.add(mesh);
    ps.push({ x, z, L, t: L.life, tick: 0.25, mesh });
  }
  _updatePools(dt) {
    const ps = this.pools; if (!ps || !ps.length) return;
    for (let i = ps.length - 1; i >= 0; i--) {
      const q = ps[i], L = q.L; q.t -= dt; q.tick -= dt;
      if (q.t <= 0) { this.root.remove(q.mesh); ps.splice(i, 1); continue; }
      q.mesh.scale.setScalar(L.r * (0.92 + 0.08 * Math.sin(this.time * 6 + i)) * Math.min(1, q.t * 3));
      if (this.rng() < dt * 8) this.addParts.emit(q.x + (this.rng() - 0.5) * L.r * 1.6, 0.4, q.z + (this.rng() - 0.5) * L.r * 1.6, 0, 1.6, 0, 0.5, 0.7, 0.2, L.color, 0.8);
      if (q.tick > 0) continue; q.tick = 0.5;
      for (const e of this.enemies) { if (!e.alive) continue; const dx = e.pos.x - q.x, dz = e.pos.z - q.z, rr = L.r + e.radius * 0.8; if (dx * dx + dz * dz < rr * rr) { if (L.one) { if (this.time - (e._fireAt || -9) < 0.45) continue; e._fireAt = this.time; } this._hitEnemy(e, L.dps * 0.5, { src: this.player, el: L }); if (L.slow && e.applyStatus) e.applyStatus('slow', 0.8); } }
    }
  }
  _hitEnemy(e, dmg, p) { this.quiet = 0;
    const hp0 = e.hp; e._hitAt = this.time; if (e === this.player.mark && p && p.src === this.player) dmg *= this.player.ab.utility.def.dmgMult || 1; if (e._scan > this.time) dmg *= e._scanK || ABILITIES.scan.dmgMult;
    e.takeDamage(dmg, { team: 'player', src: p ? p.src : null, proj: p || null });
    if (p && p.sp && p.w) { const s = p.sp; if (s === 'siphon') { const m = p.src; if (m && m.heat !== undefined) m.heat = Math.max(0, m.heat - p.w.def.heat * 0.25 / (p.w.def.uses ? p.w.def.count : 1)); } else if (s === 'bloodrush' && hp0 > 0 && !e.alive) p.w.brT = 3; if (s === 'ember') { if (e.applyStatus) e.applyStatus('burn', 2.5); } }
    if (p && p.el && p.el.fire && e.applyStatus) e.applyStatus('fire', 2.5);
    const dealt = Math.min(dmg, Math.max(0, hp0));
    const mult = (p && p.src && p.src.isAlly) ? 0.4 : 1;
    this._addCharge(dealt * 0.0007 * mult);
    if (e.strong) {   // the right weapon for the job: a burst in its colour and its own sound
      const c = DMG_TYPES[e.strong].color; e.strong = ''; if (this.time > (e._stT || 0)) { e._stT = this.time + 0.14; this.sparks(e.pos.x, (e.hgt || 3) * 0.55, e.pos.z, c, 5, 9, 0.35, 0.55); this.ring(e.pos.x, e.pos.z, e.radius * 0.6, e.radius * 1.5, 0.2, c, 0.5); sfxAt('hitstrong', 0.9, e.pos.x, e.pos.z); }
    }
    sfxAt(e.shield > 0 ? 'hitshield' : e.def.spore ? 'hitflesh' : 'hit', 0.95, e.pos.x, e.pos.z);
  }
  _addCharge(v) { const p = this.player, u = p.ab.ultimate; if (u.def.id === 'none' || u.on || this.orbital.length) return; u.charge = Math.min(1, u.charge + v * p.uchg * (this.mods.cdrMult || 1)); }
  // ultimate power helpers: effect strength scales with powerMult, duration with 0.6+0.4*powerMult, radius with 0.8+0.2*powerMult
  _uDur(m) { return 0.6 + 0.4 * (m || this.player).upow; }
  _uRad(m) { return 0.8 + 0.2 * (m || this.player).upow; }
  _uBonus(m, base) { return 1 + (base - 1) * (m || this.player).upow; }
  _nearestEnemy(x, z, maxD) {
    let best = null, bd = maxD * maxD;
    for (const e of this.enemies) { if (!e.alive) continue; const dx = e.pos.x - x, dz = e.pos.z - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // team = attacker's team; damages the opposing team
  aoe(x, z, r, dmg, team, src, skip, el) {
    const r2 = r * r;
    if (this.dungeon.damageArea) this.dungeon.damageArea(x, z, r, dmg);
    if (team === 'player') {
      for (const e of this.enemies) {
        if (!e.alive || e === skip) continue;
        const dx = e.pos.x - x, dz = e.pos.z - z, d2 = dx * dx + dz * dz, rr = (r + e.radius);
        if (d2 < rr * rr) { const d = Math.sqrt(d2); this._hitEnemy(e, dmg * (1 - 0.5 * Math.min(1, d / rr)), { src, el }); }
      }
    } else {
      for (const a of this.ctx.targets) {
        if (!a.alive || a === skip) continue;
        const dx = a.pos.x - x, dz = a.pos.z - z, d2 = dx * dx + dz * dz, rr = (r + a.radius * 0.7);
        if (d2 < rr * rr) { const d = Math.sqrt(d2); a.takeDamage(dmg * (1 - 0.5 * Math.min(1, d / rr)), { team: 'enemy', aoe: true }, x, z, el); }
      }
    }
    const pp = this.player.pos, pd = Math.hypot(pp.x - x, pp.z - z);
    this.shakeAmt = Math.max(this.shakeAmt, Math.min(1.2, r * 0.12) * clamp(1.4 - pd / 30, 0, 1));
  }

  // ------------------------------------------------------------------ ascendant magic
  _bolt(x1, y1, z1, x2, y2, z2, color) {
    // jagged: random-length segments with irregular sideways kicks, plus 0-2 short forked branches
    const dx = x2 - x1, dz = z2 - z1, dl = Math.hypot(dx, dz) || 1, nx = -dz / dl, nz = dx / dl, R = () => this.rng() - 0.5;
    const segs = 4 + ((this.rng() * 3) | 0), amp = Math.min(2.2, 0.35 + dl * 0.14);
    let px = x1, py = y1, pz = z1, tt = 0;
    for (let i = 0; i < segs; i++) {
      tt = i === segs - 1 ? 1 : Math.min(0.97, tt + (1 / segs) * (0.45 + this.rng() * 1.1));
      const last = tt >= 1, o = last ? 0 : R() * amp * 2, qx = x1 + dx * tt + nx * o, qz = z1 + dz * tt + nz * o, qy = last ? y2 : y1 + (y2 - y1) * tt + R() * 1.1;
      const w = 0.16 + this.rng() * 0.22;
      this.beam(px, py, pz, qx, qy, qz, w, 0.12 + this.rng() * 0.1, color, 0.85); this.beam(px, py, pz, qx, qy, qz, w * 0.35, 0.16 + this.rng() * 0.08, 0xffffff, 1);
      if (!last && this.rng() < 0.4) { const bl = 1 + this.rng() * 2.6, ba = Math.atan2(dz, dx) + R() * 2.4; this.beam(qx, qy, qz, qx + Math.cos(ba) * bl, qy + R() * 1.2, qz + Math.sin(ba) * bl, w * 0.5, 0.1 + this.rng() * 0.08, color, 0.7); }
      px = qx; py = qy; pz = qz; if (last) break;
    }
    this.addParts.emit(x2, y2, z2, 0, 0, 0, 0.12, 1.4, 0.2, color, 0.9);
    for (let i = 0; i < 3; i++) this.addParts.emit(x2 + R() * 0.8, y2 + R() * 0.8, z2 + R() * 0.8, R() * 9, this.rng() * 5, R() * 9, 0.1 + this.rng() * 0.2, 0.35, 0.1, color, 1);
  }
  // chain lightning: jump from `from` to up to p.chain nearby visible enemies (-25% per jump)
  _chain(from, p) {
    const hit = this._chainHit || (this._chainHit = []); hit.length = 0; hit.push(from);
    let cur = from, dmg = p.damage; const R2 = p.chainR * p.chainR;
    for (let k = 0; k < p.chain; k++) {
      let best = null, bd = R2;
      for (const e of this.enemies) { if (!e.alive || e._clr === false || hit.indexOf(e) >= 0) continue; const dx = e.pos.x - cur.pos.x, dz = e.pos.z - cur.pos.z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = e; } }
      if (!best) break;
      dmg *= 0.75;
      this._bolt(cur.pos.x, 2.4, cur.pos.z, best.pos.x, 2.4, best.pos.z, p.color);
      this._hitEnemy(best, dmg, p); hit.push(best); cur = best;
    }
  }
  // enemy at the centre of the densest nearby cluster (visible enemies within maxD of m)
  _cluster(m, maxD) {
    let best = null, bn = 0; const md2 = maxD * maxD;
    for (const e of this.enemies) {
      if (!e.alive || e._clr === false) continue; const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z; if (dx * dx + dz * dz > md2) continue;
      let n = 1 + (e.boss ? 3 : 0);
      for (const o of this.enemies) if (o !== e && o.alive && Math.abs(o.pos.x - e.pos.x) < 8 && Math.abs(o.pos.z - e.pos.z) < 8) n += 1 + (o.maxHp > 300 ? 1 : 0);
      if (n > bn) { bn = n; best = e; }
    }
    return best;
  }
  _staticVeil(m, U, dt, isP) {
    m.vT += dt; if (m.vT < U.def.interval) return; m.vT = 0;
    if (m.shieldHp <= 0) return;
    const R = U.def.radius, sc = m.model.scale; let n = 0;
    for (const e of this.enemies) {
      if (!e.alive || e._clr === false) continue; const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z, rr = R + e.radius;
      if (dx * dx + dz * dz < rr * rr) { this._bolt(m.pos.x, 3 * sc, m.pos.z, e.pos.x, 2.2, e.pos.z, 0x9ff6ff); this._hitEnemy(e, U.def.dmg * (isP ? this.mods.dmgMult : 0.6), { src: m, el: U.def }); if (U.def.stun && e.applyStatus) e.applyStatus('stun', U.def.stun); if (++n >= (U.def.targets || 2)) break; }
    }
    if (n) sfxAt('arc', 0.6, m.pos.x, m.pos.z);
  }
  _makeWellMesh() {
    const g = new THREE.Group();
    const mk = (c, o, add) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, depthWrite: false, side: THREE.DoubleSide });
    g.add(raggedMesh(0, 0.97, 48, TAU, mk(0x0a0414, 0.5, false)));
    g.add(raggedMesh(0.86, 1, 56, 4.4, mk(0xc060ff, 0.85, true)));
    g.add(raggedMesh(0.62, 0.7, 40, 3.2, mk(0xa040ff, 0.6, true)));
    g.add(raggedMesh(0.36, 0.46, 36, 3.6, mk(0xff50c0, 0.85, true)));
    g.visible = false; g.renderOrder = 2; this.root.add(g); return g;
  }
  _gravityWell(m, U, dt, isP) {
    const d = U.def, R = d.radius, dm = isP ? this.mods.dmgMult : 0.6; m.vT += dt; const tick = m.vT >= 0.5; if (tick) m.vT = 0;
    for (const e of this.enemies) {
      if (!e.alive) continue; const dx = m.wx - e.pos.x, dz = m.wz - e.pos.z, dd = Math.hypot(dx, dz);
      if (dd > R + e.radius) continue;
      const resist = (e.boss || (e.kind === 'heavy' || e.mech) || e.def.static) ? 0.25 : 1;
      if (dd > 1.2) { const sp = d.pull * (0.35 + 0.65 * dd / R) * resist * dt; e.pos.x += dx / dd * sp; e.pos.z += dz / dd * sp; if (!e.flying && this.dungeon.collide) this.dungeon.collide(e.pos, e.radius); if (e.mesh) { e.mesh.position.x = e.pos.x; e.mesh.position.z = e.pos.z; } }
      if (tick) { if (e.applyStatus) e.applyStatus('slow', 0.8); this._hitEnemy(e, d.dps * 0.5 * dm, { src: m }); }
    }
    const w = m.wellMesh;
    if (w) {
      w.visible = true; w.position.set(m.wx, 0.18, m.wz); const tm = this.time; w.scale.set(R * (1 + nz1(tm * 3.1) * 0.05), 1, R * (1 + nz1(tm * 2.6 + 4) * 0.05));
      w.children[1].rotation.y += dt * (1.2 + nz1(tm * 1.3) * 1.2); w.children[2].rotation.y -= dt * (2 + nz1(tm * 1.7 + 2) * 1.5); w.children[3].rotation.y += dt * (3 + nz1(tm * 2.3) * 2.5);
      for (let i = 0; i < 4; i++) raggedUpdate(w.children[i], tm, i ? 0.07 : 0.1, i * 3.7);
      w.children[1].material.opacity = 0.6 + 0.3 * (0.5 + 0.5 * nz1(tm * 14)); w.children[3].material.opacity = 0.5 + 0.4 * (0.5 + 0.5 * nz1(tm * 11 + 3));
      if (this.rng() < dt * 12) { const a = this.rng() * TAU, r = R * (0.5 + this.rng() * 0.5); this._bolt(m.wx + Math.cos(a) * r, 0.8 + this.rng() * 1.5, m.wz + Math.sin(a) * r, m.wx + (this.rng() - 0.5) * 2, 1.2, m.wz + (this.rng() - 0.5) * 2, 0xc060ff); }
      if (this.rng() < dt * 30) { const a = this.rng() * TAU, c = Math.cos(a), sn = Math.sin(a); this.addParts.emit(m.wx + c * R * 0.9, 0.5, m.wz + sn * R * 0.9, -c * 9, 1.5, -sn * 9, 0.8, 0.9, 0.1, 0xc060ff, 0.9); }
    }
  }
  // per-frame upkeep of ascendant ultimates and strikes
  _updateStrikes(dt) {
    const p = this.player, L = p.ab.ultimate, id = L.def.id;
    if (L.on && id === 'tempest') {
      L.t -= dt;
      { const TR0 = L.def.radius * this._uRad(p); if (this.rng() < dt * 40) this.motes(p.pos.x, p.pos.z, TR0 * 0.9, 2, this.rng() < 0.3 ? 0xffffff : 0x9ff6ff, 4);
        if (this.rng() < dt * 6) { const a = this.rng() * TAU, r = TR0 * (0.3 + this.rng() * 0.7), sx = p.pos.x + Math.cos(a) * r, sz = p.pos.z + Math.sin(a) * r; this._bolt(sx + (this.rng() - 0.5) * 9, 0.8, sz + (this.rng() - 0.5) * 9, sx, 0.8, sz, 0x9ff6ff); } }
      if (L.t <= 0) {
        L.t = L.def.interval; let pick = null, n = 0;
        const TR = L.def.radius * this._uRad(p);
        for (const e of this.enemies) if (e.alive && e._clr !== false && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < TR + 8 && this.rng() * ++n < 1) pick = e;
        let x, z;
        if (pick) { x = pick.pos.x + (this.rng() - 0.5) * 2; z = pick.pos.z + (this.rng() - 0.5) * 2; } else { const a = this.rng() * TAU, r = Math.sqrt(this.rng()) * TR; x = p.pos.x + Math.cos(a) * r; z = p.pos.z + Math.sin(a) * r; }
        this.strikes.push({ x, z, t: 0.3, dmg: L.def.dmg * p.upow * this.mods.dmgMult, r: L.def.strikeR, c1: 0x9ff6ff, c2: 0xffffff, warned: false, el: L.def });
      }
    }
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i]; s.t -= dt;
      if (!s.warned) { s.warned = true; this.ragRing(s.x, s.z, s.r * 1.2, s.r * 0.35, Math.max(0.2, s.t), s.c1, 0.8); }
      if (s.t > 0 && this.rng() < dt * 30) { const a = this.rng() * TAU, r = s.r * (0.2 + this.rng() * 0.9) * (0.5 + s.t * 0.6); this.addParts.emit(s.x + Math.cos(a) * r, 0.2, s.z + Math.sin(a) * r, (this.rng() - 0.5) * 2, 3 + this.rng() * 4, (this.rng() - 0.5) * 2, 0.5 + this.rng() * 0.5, 0.35, 0.1, this.rng() < 0.3 ? s.c2 : s.c1, 0.9); }
      if (s.t <= 0) {
        this.column(s.x + (this.rng() - 0.5) * s.r * 0.3, s.z + (this.rng() - 0.5) * s.r * 0.3, s.r * (0.45 + this.rng() * 0.3), 0.45, s.c1); this.column(s.x, s.z, s.r * (0.15 + this.rng() * 0.2), 0.35, s.c2); this.explosionFx(s.x, s.z, s.r, s.c1);
        this.motes(s.x, s.z, s.r * 1.3, 12, s.c1, 6); for (let b = 0; b < 3; b++) { const ba = this.rng() * TAU, bl = s.r * (0.7 + this.rng() * 0.8); this._bolt(s.x + Math.cos(ba) * bl, 0.8, s.z + Math.sin(ba) * bl, s.x, 1, s.z, s.c1); }
        this.aoe(s.x, s.z, s.r, s.dmg, 'player', p, null, s.el); this.shakeAmt = Math.max(this.shakeAmt, 0.25 + s.r * 0.08); if (s.el && s.el.id === 'tempest') sfxAt('storm', 0.9, s.x, s.z); else sfx('explode', 0.5); this.strikes.splice(i, 1);
      }
    }
    if (this.nova) {
      const n = this.nova, def = ABILITIES.supernova; n.t -= dt; n.tick -= dt;
      if (!p.alive) this.nova = null;
      else {
        const k = 1 - Math.max(0, n.t) / def.delay, R = def.radius * this._uRad(p);
        if (n.tick <= 0) { n.tick = 0.32 - 0.18 * k; this.ragRing(p.pos.x, p.pos.z, R * 0.95, 1.5, 0.5, 0xffc060, 0.55); }
        if (this.rng() < dt * (4 + 14 * k)) { const a = this.rng() * TAU, r = R * (0.25 + 0.5 * this.rng()); this._bolt(p.pos.x + Math.cos(a) * r, 0.6 + this.rng() * 3, p.pos.z + Math.sin(a) * r, p.pos.x, 3, p.pos.z, this.rng() < 0.5 ? 0xffc060 : 0xff50a0); }
        if (this.rng() < 0.8) { const a = this.rng() * TAU, r = R * (0.4 + 0.6 * this.rng()), c = Math.cos(a), sn = Math.sin(a); this.addParts.emit(p.pos.x + c * r, 0.5 + this.rng() * 4, p.pos.z + sn * r, -c * r * 1.5, 2, -sn * r * 1.5, 0.6, 1.4, 0.1, this.rng() < 0.5 ? 0xffb040 : 0xff50a0, 0.9); }
        this.shakeAmt = Math.max(this.shakeAmt, 0.1 + 0.3 * k);
        if (n.t <= 0) {
          this.nova = null; const x = p.pos.x, z = p.pos.z;
          this.ragRing(x, z, 1, R, 0.7, 0xffd080, 1); this.ragRing(x, z, 1, R * 0.7, 0.5, 0xff50a0, 0.9); this.ragRing(x, z, 0.5, R * 1.1, 0.9, 0xffffff, 0.6);
          this.column(x, z, 6, 0.9, 0xffd080); this.column(x, z, 2.5, 0.7, 0xffffff); this.explosionFx(x, z, R * 0.8, 0xffa040);
          this.aoe(x, z, R, n.dmg, 'player', p, null, def);
          for (let i = this.projs.length - 1; i >= 0; i--) { const q = this.projs[i]; if (q.team === 'enemy' && Math.hypot(q.x - x, q.z - z) < R) this._releaseProj(i); }
          this.shakeAmt = Math.max(this.shakeAmt, 1.8); this.slowMo(0.5, 0.5); sfx('explode', 1); L.charge = 0;
        }
      }
    }
    // eclipse: darkness disc follows the player, enemies inside crawl
    if (L.on && id === 'eclipse') {
      const R = L.def.radius * this._uRad(p);
      if (!this.eclMesh) {
        const g = new THREE.Group();
        g.add(raggedMesh(0, 0.98, 56, TAU, new THREE.MeshBasicMaterial({ color: 0x07020f, transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide })));
        g.add(raggedMesh(0.93, 1, 72, TAU, new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
        g.renderOrder = 2; this.root.add(g); this.eclMesh = g;
      }
      this.eclMesh.visible = true; this.eclMesh.position.set(p.pos.x, 0.14, p.pos.z); const k = R * 0.97; this.eclMesh.scale.set(k, 1, k);
      raggedUpdate(this.eclMesh.children[0], this.time, 0.05, 0); raggedUpdate(this.eclMesh.children[1], this.time, 0.05, 0); this.eclMesh.children[1].material.opacity = 0.45 + 0.35 * (0.5 + 0.5 * nz1(this.time * 9));
      this._eclT = (this._eclT || 0) - dt;
      if (this._eclT <= 0) { this._eclT = 0.5; for (const e of this.enemies) if (e.alive && e.applyStatus && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < R + e.radius) e.applyStatus('slow', 0.8); }
      if (this.rng() < 0.5) { const a = this.rng() * TAU, r = this.rng() * R; this.addParts.emit(p.pos.x + Math.cos(a) * r, 0.3, p.pos.z + Math.sin(a) * r, 0, 2.5, 0, 1.0, 0.6, 0.1, 0xb070ff, 0.7); }
    } else if (this.eclMesh && this.eclMesh.visible) this.eclMesh.visible = false;
  }

  // ------------------------------------------------------------------ mech callbacks
  _deflect(m) {   // armor took most of the hit: a spark and a dull clang
    if (this.time - (m.deflAt || -9) < 0.06) return; m.deflAt = this.time;
    this.sparks(m.pos.x, 3, m.pos.z, 0xd8c8a8, 3, 6, 0.2, 0.3); sfxAt('hit', 0.5, m.pos.x, m.pos.z);
  }
  _onMechHit(m, amount) {
    if (m === this.player) { this.damageTaken += amount; this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.8, amount / m.maxHp * 4 + 0.15)); sfx('hurt', Math.min(1.1, 0.4 + amount / m.maxHp * 6)); }
    this.sparks(m.pos.x, 3, m.pos.z, 0xffc060, 3, 7, 0.25, 0.4);
  }
  _onMechDown(m) {
    m.alive = false; m.invisible = false; if (m !== this.player) m.mesh.visible = false; if (m.bubble) m.bubble.visible = false;
    m.shieldOn = false; m.boosting = false;
    for (const k of ['utility', 'ultimate']) { const a = m.ab[k]; if (a.on) { a.on = false; if (a.def.id === 'sanctuary' && this.zone) this.zone.t = Math.min(this.zone.t, 1); } }
    if (m.wellMesh) m.wellMesh.visible = false; m.phased = false; m.eclActive = false;
    if (m === this.player) { this.nova = null; }
    if (m === this.player) { this._beginDeath(m); return; }
    this.debris(m.pos.x, 2, m.pos.z, 16, m.chassis.color, m.model.scale, chunkOf(m.chassis)); this.ring(m.pos.x, m.pos.z, 1, 14, 0.7, 0xffa050, 0.9); this.slowMo(0.4, 0.7);
    this.explosionFx(m.pos.x, m.pos.z, 4.5 * m.model.scale, 0xff7030); this.spawnFx('fire', m.pos.x, m.pos.z, { y: 1.5, scale: 2 }); this.shakeAmt = Math.max(this.shakeAmt, 1.2); sfx('death', 1);
    {
      if (!m.wreck) { m.wreck = buildSuitWreck(m.chassisId, m.model.scale, m.chassis.rarity); this.root.add(m.wreck); }
      m.wreck.position.set(m.pos.x, 0, m.pos.z); m.wreck.rotation.y = m.yaw; m.wreck.visible = true;
      this.events.push({ type: 'allyDown', ally: m });
    }
  }

  // ------------------------------------------------------------------ drama: slow-mo, debris, player death
  slowMo(scale, secs) { if (secs > this.slowT || scale < this.slowS) { this.slowS = Math.min(this.slowT > 0 ? this.slowS : 1, scale); this.slowT = Math.max(this.slowT, secs); } }
  _tickTime(dt) {
    const rdt = dt / (this.timeScale || 1); let tgt = 1;
    if (this.deathSeq && !this.deathSeq.done) tgt = 0.18; else if (this.slowT > 0) { this.slowT -= rdt; tgt = this.slowS; if (this.slowT <= 0) this.slowS = 1; }
    this.timeScale += (tgt - this.timeScale) * Math.min(1, rdt * 9);
  }
  // kind: 'hard' torn plate, 'flesh' wet lumps, 'shard' lit crystal. Each kind is one instanced mesh, so a hundred pieces cost one draw
  debris(x, y, z, n, color, s = 1, kind = 'hard', dx = 0, dz = 0) {   // dx, dz: thrown that way instead of all round
    const P = CHUNK[kind], pool = this.chunks[kind] || (this.chunks[kind] = this._chunkPool(P)), pal = [color, ...P.pal];
    for (let i = 0; i < n; i++) {
      let c = null; for (let q = 0; q < pool.list.length; q++) { pool.at = (pool.at + 1) % pool.list.length; if (!pool.list[pool.at].on) { c = pool.list[pool.at]; break; } } if (!c) break;
      const a = this.rng() * TAU, sp = (4 + this.rng() * 11) * Math.sqrt(s), k = (0.25 + this.rng() * 0.6) * Math.sqrt(s) * P.k;
      c.on = true; c.t = 0; c.life = 1.4 + this.rng() * 1.4; c.vx = Math.cos(a) * sp; c.vz = Math.sin(a) * sp; c.vy = 7 + this.rng() * 11; if (dx || dz) { const q = 0.5 + this.rng() * 0.8; c.vx = c.vx * 0.45 + dx * q; c.vz = c.vz * 0.45 + dz * q; c.vy *= 0.6; }
      c.rx = (this.rng() - 0.5) * 14; c.rz = (this.rng() - 0.5) * 14; c.e.set(this.rng() * 6, this.rng() * 6, 0); c.x = x; c.y = y; c.z = z;
      if (P.long) c.s.set(k * 0.45, k * (1 + this.rng()), k * 0.45); else if (kind === 'flesh') c.s.set(k * (0.7 + this.rng() * 0.5), k * (0.5 + this.rng() * 0.4), k * (0.7 + this.rng() * 0.7)); else c.s.set(k * (0.6 + this.rng()), k * (0.3 + this.rng() * 0.5), k * (0.6 + this.rng()));
      pool.mesh.setColorAt(pool.at, P.vary ? CHC.setHex(color).multiplyScalar(0.55 + this.rng() * 0.75) : CHC.setHex(pal[Math.floor(this.rng() * pal.length)])); pool.mesh.instanceColor.needsUpdate = true;
    }
  }
  _chunkPool(P) {
    const N = 96, mesh = new THREE.InstancedMesh(P.geo(), P.mat(), N); mesh.frustumCulled = false; mesh.visible = false; mesh.userData.own = true; CHM.makeScale(0, 0, 0); for (let i = 0; i < N; i++) { mesh.setMatrixAt(i, CHM); mesh.setColorAt(i, CHC.setHex(0x333333)); }
    this.root.add(mesh); return { mesh, at: 0, P, list: Array.from({ length: N }, () => ({ on: false, s: new THREE.Vector3(), e: new THREE.Euler() })) };
  }
  _tickChunks(dt) {
    for (const kind in this.chunks) {
      const pool = this.chunks[kind], m = pool.mesh; let live = 0;
      for (let i = 0; i < pool.list.length; i++) {
        const c = pool.list[i]; if (!c.on) continue; live++;
        c.t += dt; c.vy -= 32 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const lo = c.s.y * 0.35;
        if (c.y < lo) { if (pool.P.wet && c.vy < -9 && this.rng() < 0.35) this.smoke(c.x, 0.2, c.z, 1, 0.8, 0.5, pool.P.trail, 0.6, 0.6); c.y = lo; c.vy *= pool.P.wet ? -0.12 : -0.3; c.vx *= pool.P.wet ? 0.35 : 0.6; c.vz *= pool.P.wet ? 0.35 : 0.6; c.rx *= 0.5; c.rz *= 0.5; }
        c.e.x += c.rx * dt; c.e.z += c.rz * dt;
        if (this.rng() < dt * 7 && c.t < 1.2 && pool.P.trail) this.smoke(c.x, c.y, c.z, 1, 0.7, 0.8, pool.P.trail, pool.P.wet ? 0.5 : 1.5, 0.45);
        const f = c.t > c.life ? 0 : Math.min(1, (c.life - c.t) * 4); if (!f) c.on = false;
        CHM.makeRotationFromEuler(c.e); CHM.scale(CHV.copy(c.s).multiplyScalar(f)); CHM.setPosition(c.x, c.y, c.z); m.setMatrixAt(i, CHM);
      }
      if (live || m.visible) m.instanceMatrix.needsUpdate = true; m.visible = live > 0;
    }
  }
  _beginDeath(m) {
    this.deathSeq = { t: 0, nx: 0, boom: false, done: false };
    this.shakeAmt = Math.max(this.shakeAmt, 1.4); sfx('death', 1);
    this.ring(m.pos.x, m.pos.z, 1, 10, 0.6, 0xff5030, 0.9); this.sparks(m.pos.x, 3, m.pos.z, 0xffc060, 30, 12, 0.8, 0.45);
    this.debris(m.pos.x, 2.5, m.pos.z, 10, m.chassis.color, m.model.scale, chunkOf(m.chassis));
  }
  _tickDeath(rdt) {
    const ds = this.deathSeq; if (!ds) return;
    const m = this.player, sc = m.model.scale; ds.t += rdt;
    if (!ds.boom) {
      m.mesh.visible = true; m.mesh.rotation.z = (this.rng() - 0.5) * 0.14 * Math.min(1, ds.t); m.mesh.rotation.x = (this.rng() - 0.5) * 0.08 * Math.min(1, ds.t);
      ds.nx -= rdt;
      if (ds.nx <= 0) {
        ds.nx = Math.max(0.07, 0.24 - ds.t * 0.07); const a = this.rng() * TAU, rr = this.rng() * 2.4 * sc;
        const x = m.pos.x + Math.cos(a) * rr, z = m.pos.z + Math.sin(a) * rr, y = 0.8 + this.rng() * 3.2 * sc;
        this.spawnFx('explosion', x, z, { radius: (1.8 + this.rng() * 2.2 + ds.t) * sc, y, color: this.rng() < 0.3 ? 0xffe080 : 0xff7030 });
        if (this.rng() < 0.5) this.debris(x, y, z, 3, m.chassis.color, sc * 0.8, chunkOf(m.chassis));
        this.sparks(x, y, z, 0xffc060, 8, 10, 0.6, 0.35); this.shakeAmt = Math.max(this.shakeAmt, Math.min(1.5, 0.5 + ds.t * 0.3)); sfx('hit', 0.5);
        this.smoke(m.pos.x, 3, m.pos.z, 2, 2.2, 1.4, 0x1a1816, 4, 0.55);
      }
    }
    if (ds.t >= 2.1 && !ds.boom) {
      ds.boom = true; m.mesh.visible = false; if (m.bubble) m.bubble.visible = false; m.shield = 0; m.mesh.rotation.set(0, m.mesh.rotation.y, 0);
      const x = m.pos.x, z = m.pos.z; this.deathFlash = 1;
      this.spawnFx('explosion', x, z, { radius: 18, y: 2.5, color: 0xffa040 }); this.spawnFx('explosion', x, z, { radius: 10, y: 4, color: 0xfff0c0 });
      this.ring(x, z, 1, 30, 1.1, 0xffd080, 1); this.ring(x, z, 1, 20, 0.8, 0xff6030, 1); this.ring(x, z, 1, 42, 1.6, 0xffa050, 0.6);
      this.debris(x, 3, z, 46, m.chassis.color, sc * 1.6, chunkOf(m.chassis)); this.sparks(x, 2, z, 0xffe0a0, 60, 22, 1.2, 0.55);
      this.spawnFx('fire', x, z, { y: 1.5, scale: 3 }); this.smoke(x, 2, z, 12, 4, 2.4, 0x14110e, 5, 0.6);
      this.shakeAmt = 2.2; sfx('death', 1); sfx('ultimate', 0.8);
      if (!m.wreck) { m.wreck = buildSuitWreck(m.chassisId, sc, m.chassis.rarity); this.root.add(m.wreck); }
      m.wreck.position.set(x, 0, z); m.wreck.rotation.y = m.yaw; m.wreck.visible = true;
    }
    if (ds.boom) this.deathFlash = Math.max(0, this.deathFlash - rdt * 1.4);
    if (ds.t >= 3.3 && !ds.done) { ds.done = true; this.events.push({ type: 'playerDied' }); }
  }

  // ------------------------------------------------------------------ main update
  update(dt, input) {
    dt = Math.min(dt, 0.05); if (dt <= 0) dt = 0.0001;
    this.time += dt; this.ctx.time = this.time;
    const ev = this.events; ev.length = 0;
    this._tickTime(dt); this._tickDeath(dt / (this.timeScale || 1)); this._tickChunks(dt);
    input = input || { mx: 0, mz: 0, ax: 0, az: 0, pressed: {} };
    const tg = this.ctx.targets; tg.length = 0;
    if (this.player.alive) tg.push(this.player);
    for (const a of this.allies) if (a.alive) tg.push(a);

    this._updatePlayer(dt, input);
    for (const a of this.allies) this._updateAlly(a, dt);
    this._updateAbilities(dt);
    this._updateEnemies(dt);
    this._updateEnemyVisibility();
    this.sysfx.update(dt);
    this._beamFx(this.player, dt); for (const a of this.allies) this._beamFx(a, dt);
    this._updateProjectiles(dt); this._updatePools(dt); this._updateSentries(dt); this.hazards.update(dt);
    this._drainDestroyed();
    if (this.booms) for (let i = this.booms.length - 1; i >= 0; i--) if ((this.booms[i].t -= dt) <= 0) { const b = this.booms[i]; this.booms.splice(i, 1); this._boom(b.d); }
    // nobody stands inside the player's mech
    for (const m of [this.player, ...this.allies]) if (m.alive && !m.leap) for (const e of this.enemies) { if (!e.alive || e.flying || (e.up !== undefined && e.up < 0.5)) continue; const ex = e.pos.x - m.pos.x, ez = e.pos.z - m.pos.z, q = Math.hypot(ex, ez); if (q < m.radius + e.radius && q > 0.05) this._bump(m, e, ex / q, ez / q); }
    { const P = this.player; if (P.alive) for (const e of this.enemies) { if (!e.alive || e.flying || e.boss || (e.def && e.def.static) || (e.up !== undefined && e.up < 0.5)) continue; const ex = e.pos.x - P.pos.x, ez = e.pos.z - P.pos.z, rr = P.radius * 0.8 + e.radius, q = Math.hypot(ex, ez); if (q >= rr) continue; const k = Math.min(rr - q, 9 * dt), a = q > 0.05 ? 1 / q : 0; e.pos.x += (a ? ex * a : 1) * k; e.pos.z += ez * a * k; } }
    if (this.dungeon.trample && (this._trT = (this._trT || 0) - dt) <= 0) { this._trT = 0.15; for (const e of this.enemies) if (e.alive && !e.flying && !(e.def && e.def.static)) this.dungeon.trample(e.pos.x, e.pos.z, e.radius); }
    this._updatePickups(dt);
    this._updateVisuals(dt);
    this.addParts.update(dt); this.smokeParts.update(dt); this._updateFxPools(dt); fxTick(dt); this._updateGround();
    this.shakeAmt *= Math.exp(-5 * dt); if (this.shakeAmt < 0.005) this.shakeAmt = 0;

    const u = this.player.ab.ultimate;
    if (u.def.id !== 'none' && u.charge >= 1 && !u.full && this.player.alive) { u.full = true; ev.push({ type: 'ultReady' }); sfx('ready', 0.9); }
    else if (u.charge < 0.99) u.full = false;
    return ev;
  }

  // ------------------------------------------------------------------ player
  _updatePlayer(dt, input) {
    const p = this.player, ch = p.chassis, mods = this.mods, ev = this.events;
    p.flash = Math.max(0, p.flash - dt); p.invuln = Math.max(0, p.invuln - dt); p.shieldFlash = Math.max(0, p.shieldFlash - dt);
    p.flinchT = Math.max(0, p.flinchT - dt);
    if (!p.alive) { p.vel.x = p.vel.z = 0; return; }
    const ab = p.ab;
    // toggles (edge-triggered by input)
    const pr = input.pressed || {};
    if (pr.utility) this._toggle(p, 'utility');
    if (pr.ultimate) this._toggle(p, 'ultimate');
    { const ds = ch.drive; if (ds) for (let i = 0; i < ds.length; i++) if (pr['d' + (i + 1)]) p.driveIdx = i; }
    for (let g = 1; g <= 4; g++) { if (pr['g' + g]) { const hasW = p.weapons.some(w => w.group === g); if (p.launchGroup(g)) this.launchT[g - 1] = 0.45; else if (hasW) this.groupOn[g - 1] = !this.groupOn[g - 1]; if (p.itemGroup.ultimate === g) this._toggle(p, 'ultimate'); sfx('ui', 0.4); }
      if (!p.weapons.some(w => w.group === g)) this.groupOn[g - 1] = p.itemGroup.ultimate === g && p.ab.ultimate.on; if (pr['rl' + g] || pr.rlAll) this._reload(p, g); }
    for (let g = 0; g < 4; g++) if (this.launchT[g] > 0 && (this.launchT[g] -= dt) <= 0) {   // tapped, but nothing left the rack
      this.launchT[g] = 0; const ws = p.weapons.filter(w => w.group === g + 1), left = ws.some(w => w.uses > 0);
      ev.push({ type: 'noLaunch', why: !left ? 'empty' : ws.some(w => w.uses > 0 && w.reload <= 0) ? 'target' : 'reload' });
    }
    p.odActive = ab.ultimate.on && ab.ultimate.def.id === 'overdrive';
    p.deActive = ab.ultimate.on && ab.ultimate.def.id === 'deadeye';
    p.ferActive = ab.ultimate.on && ab.ultimate.def.id === 'rampage';
    this._tickSystems(p, dt, true);
    // aim (angular inertia)
    const aim = Math.hypot(input.ax || 0, input.az || 0);
    this._turnMech(p, aim > 0.1 ? Math.atan2(input.ax, input.az) : null, dt);
    // move (linear inertia)
    let mx = input.mx || 0, mz = input.mz || 0; const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const spd = ch.speed * p.st.spdMul * mods.speedMult * (this.sys.has('servos') ? 1 + 0.12 * (1 + this.sysPow.servos) : 1) * (p.overheated ? 0.75 : 1) * (p.odActive ? this._uBonus(p, 1.3) : 1) * (p.ferActive ? this._uBonus(p, ABILITIES.rampage.speedMult) : 1) * (ab.utility.on && ab.utility.def.speed && !p.leap ? ab.utility.def.speed : 1) * (p.phased ? 1.25 : 1);
    if (p.leap) this._leap(p, dt); else this._moveMech(p, mx, mz, spd, dt);
    // heat dissipation
    const moving = ml > 0.1;
    const drv = ch.drive ? ch.drive[p.driveIdx === undefined ? ch.drive.length - 1 : p.driveIdx] : 1; // moving costs cooling in proportion to the drive setting
    const cool = (ch.cool + p.st.coolAdd) * mods.coolMult * (moving ? 1.5 - 0.5 * drv : 1.5) * (p.overheated ? 2.7 * (1 + (p.tree.quick || 0)) : 1);
    // a raised shield holds part of the heat bar: heat climbs to that mark and cannot cool below it
    p.shieldClaim = p.shieldOn && p.shieldHp > 0 ? p.st.sh.claim : 0;
    p.heat = p.heat < p.shieldClaim ? Math.min(p.shieldClaim, p.heat + 45 * dt) : Math.max(p.shieldClaim, p.heat - cool * dt);
    if (p.heat >= p.maxHeat && !p.overheated && p.shieldOn && p.shieldHp > 0 && !this.sys.has('shieldcircuit')) { p.shieldHp = 0; this._shieldBreak(p); }   // overheating brings it down
    if (p.burns) this._burn(p, dt); else if (!p.overheated && p.heat >= p.maxHeat) {
      p.heat = p.maxHeat; p.overheated = true; p.overheatT = 0; ev.push({ type: 'overheat' }); sfx('overheat', 1); this.shakeAmt = Math.max(this.shakeAmt, 0.5);
      this.smoke(p.pos.x, 4, p.pos.z, 8, 2, 1.2, 0xd8e4ee, 4, 0.5);
      this._lockAll(p, 3);
    }
    if (p.overheated) { p.overheatT += dt; if (p.heat < p.maxHeat * 0.35 && p.overheatT > 1.5) { p.overheated = false; sfx('vent', 0.6); } }
    if (p.healT > 0) { const h = Math.min(p.healRate * dt, p.maxHp - p.hp); p.hp += h; p.healT -= dt; }
    if (this.sysfx.upkeep > 0) this._addHeat(p, this.sysfx.upkeep * dt);
    // slow ult charge
    this._addCharge(dt * 0.006);
    // weapons
    this._fireWeapons(p, dt, true);
    // low hp
    if (p.hp < p.maxHp * 0.25) { this._lowHpT -= dt; if (this._lowHpT <= 0) { this._lowHpT = 2; sfx('lowhp', 0.8); } }
    // damage smoke / overheat steam
    if (p.overheated || p.burning) { p.smokeT -= dt; if (p.smokeT <= 0) { p.smokeT = 0.05; this._ventSmoke(p, true); } }
    this._stageFx(p, dt);
  }

  // Bioids never shut down. Heat past the limit burns the hull instead: 20% over costs 20% of the full hull per second, dealt once a second.
  _burn(p, dt) {
    const over = p.heat / p.maxHeat - 1;
    if (over >= -0.2 && !p.warned) { p.warned = true; if (p === this.player) { this.events.push({ type: 'heatwarn' }); sfx('lowhp', 1); } } else if (over < -0.3) p.warned = false;   // 80%: getting hot
    if (over > -0.02 || p.flames) { if (!p.flames) this.root.add((p.flames = new Flames(p.model.H * p.model.scale, p.radius || 1.6)).group); p.flames.update(dt, p.alive ? over : -1, p); }
    if (over > 0 && p.alive) {
      if (!p.burning) { p.burning = true; if (p.burnT <= 0) p.burnT = 1; if (this.time - (p.burnAt || -99) > 3) { p.burnAt = this.time; this.events.push({ type: 'burning' }); sfx('overheat', 0.8); } }
      p.warned = true;
      p.burnAcc += over * dt * p.maxHp;
    } else if (over < -0.05) p.burning = false;
    if ((p.burnT -= dt) > 0 || p.burnAcc <= 0 || !p.alive) return;
    p.burnT = 1; p.hp -= p.burnAcc; p.hurtAt = this.time; p.flash = 0.1; p.burnAcc = 0; sfx('hurt', 0.5); this.shakeAmt = Math.max(this.shakeAmt, 0.25);
    for (let i = 0; i < 10; i++) this.addParts.emit(p.pos.x + (this.rng() - 0.5) * 2.4, 1 + this.rng() * 3, p.pos.z + (this.rng() - 0.5) * 2.4, 0, 4, 0, 0.6, 0.7, 0.1, 0xff6a20, 0.9);
    if (p.hp <= 0) { p.hp = 0; this._onMechDown(p); }
  }
  _ventSmoke(m, steam) {
    const s = Math.sin(m.yaw), c = Math.cos(m.yaw), sc = m.model.scale, v = m.model.vents[this.rng() < 0.5 ? 0 : 1];
    const wx = m.pos.x + (v.x * c + v.z * s) * sc, wz = m.pos.z + (-v.x * s + v.z * c) * sc, wy = (m.model.H + 0.5 + v.y) * sc;
    if (steam) this.smokeParts.emit(wx, wy, wz, (this.rng() - 0.5) * 2 - s * 2, 4, (this.rng() - 0.5) * 2 - c * 2, 0.8, 0.7, 2.2, 0xdfeaf2, 0.55, -0.5, 0.5);
    else this.smokeParts.emit(wx, wy, wz, 0, 2.5, 0, 1.0, 0.6, 1.8, 0x2a2c30, 0.6, -0.3, 0.5);
  }

  // A foot lands: thud, dust squeezed out from under it and, for your own mech, a jolt of the camera (main.js) that grows with mass.
  _footfall(m, side, k, fx, fz) {
    const mass = m.chassis.mass || 2, sc = m.model.scale, s = Math.sin(m.legYaw), c = Math.cos(m.legYaw), x = fx !== undefined ? fx : m.pos.x + (c * side * 0.8 + s * 0.9) * sc, z = fz !== undefined ? fz : m.pos.z + (-s * side * 0.8 + c * 0.9) * sc;
    { const w = (0.34 + mass * 0.06) * sc; if (!m.phased) this.marks.foot(x, z, w, w * 1.45, m.legYaw, this.soft, this.time); }
    if (m !== this.player) { sfxAt('step', 0.35 + mass * 0.12, x, z); return; }
    // small things under a giant foot get crushed; the heavier the mech, the worse
    for (const e of this.enemies) { if (!e.alive || e.flying || e.radius > 1.05 || (e.def && e.def.static)) continue; const q = Math.hypot(e.pos.x - x, e.pos.z - z); if (q > 1.5 * sc + e.radius) continue; this._hitEnemy(e, mass * 14 + Math.min(e.maxHp, 200) * 0.12 * mass, { src: null }); this._impact(e.pos.x, 0.6, e.pos.z, 0xffd0a0, 'mech', false); if (!e.alive) { this.shakeAmt = Math.max(this.shakeAmt, 0.18); sfx('hitflesh', 0.7); } }
    k = 0.5 + 0.5 * k; this.stepAt = this.time; this.stepSide = side; this.stepKick = 0.55 * Math.pow(mass, 0.95) * k;
    if (mass < 2.8) sfx('stomp', (0.6 + mass * 0.2) * k); else sfx('stompL', (0.55 + mass * 0.1) * k);
    const n = mass < 2.8 ? 5 : 8, v = 2 + mass * 0.7;
    for (let i = 0; i < n; i++) { const a = (i + this.rng()) / n * TAU, dx = Math.cos(a), dz = Math.sin(a); this.smokeParts.emit(x + dx * 0.5 * sc, 0.25, z + dz * 0.5 * sc, dx * v, 0.5 + this.rng() * 0.5, dz * v, 0.4 + this.rng() * 0.25, 0.35 * sc, (0.9 + mass * 0.16) * sc, 0x9a8468, 0.42, -0.2, 3); }
  }

  // what the ground here is made of: stone chips in the wall's colour, dust a shade paler
  _grit() { if (!this.gritC) { const t = this.dungeon.def && this.dungeon.def.theme, w = new THREE.Color(t ? t.wall : 0x826a4c); w.lerp(new THREE.Color(0x4c463e), 0.4); this.gritC = { stone: w.getHex(), dust: w.clone().lerp(new THREE.Color(0xc8b8a0), 0.5).getHex() }; } return this.gritC; }
  _hard(s) { return !!s && /charge|barrel|console|crate|pod|bulb|turret|gen|tank|pipe|drone/.test(s.kind || ''); }   // metal rather than rock
  // Something heavy goes into a wall or an object at (x, z). (nx, nz) points back out of it; p = how hard, about 3..14
  _wallBurst(x, z, nx, nz, p, s) {
    const far = Math.hypot(this.player.pos.x - x, this.player.pos.z - z); if (far > 60) return; const C = this._grit(), metal = this._hard(s), k = Math.min(1.6, p / 8), top = s ? Math.max(1.6, s.y || 2) : 6, sp = this.smokeParts, tx = -nz, tz = nx;
    this.debris(x + nx * 0.3, 1.6, z + nz * 0.3, 6 + Math.round(12 * k), metal ? 0x6a6058 : C.stone, 0.75 + 0.55 * k, metal ? 'hard' : 'stone', nx * (4 + 6 * k), nz * (4 + 6 * k));
    for (let i = 0, n = 14 + 14 * k; i < n; i++) { const a = (this.rng() - 0.5) * 2, v = (3 + 8 * this.rng()) * (0.6 + 0.6 * k); sp.emit(x + tx * a, 0.4 + this.rng() * 3, z + tz * a, nx * v * 0.7 + tx * a * v, 0.5 + this.rng() * 3, nz * v * 0.7 + tz * a * v, 0.9 + this.rng() * 1.1, 1.6, 4.8 + 2.6 * k, C.dust, 0.72, 0, 1.9); }
    if (!s) for (let i = 0; i < 9 + 12 * k; i++) { const a = (this.rng() - 0.5) * 5, y = 2.5 + this.rng() * (top - 2); sp.emit(x + tx * a, y, z + tz * a, nx * 1.5, -1 - this.rng() * 2, nz * 1.5, 1 + this.rng() * 0.9, 0.9, 3.2, C.dust, 0.55, 0.5, 0.8); if (i % 3 === 0) this.addParts.emit(x + tx * a, y, z + tz * a, nx * 2, 0, nz * 2, 0.9, 0.24, 0.2, C.stone, 0.8, 20, 0.4); }   // shaken loose from higher up
    this.sparks(x, 2.2, z, 0xffd0a0, Math.round((metal ? 16 : 8) * (0.5 + k)), 10 + 4 * k, 0.45, 0.4); sfxAt(metal ? 'crash' : 'slam', Math.min(1.4, 0.45 + p * 0.075), x, z);
  }
  // Plating dragged along a wall: grit, dust and sparks stream off the contact for as long as it lasts
  _scrape(m, x, z, nx, nz, vx, vz, dt, s) {
    const v = Math.hypot(vx, vz), k = Math.min(1.5, v / 7), C = this._grit(), metal = this._hard(s), isP = m === this.player; if (!isP && Math.hypot(this.player.pos.x - x, this.player.pos.z - z) > 45) return;
    const hit = (r) => this.rng() < dt * r * k * (isP ? 1 : 0.5);
    if (hit(52)) this.smokeParts.emit(x + nx * 0.5, 0.3 + this.rng() * 4, z + nz * 0.5, nx * (1 + this.rng() * 2) + vx * 0.15, 0.4 + this.rng() * 1.6, nz * (1 + this.rng() * 2) + vz * 0.15, 0.9 + this.rng() * 0.8, 1.1, 3.8 + 1.4 * k, C.dust, 0.62, 0, 1.4);
    if (hit(metal ? 70 : 44)) this.addParts.emit(x, 1.4 + this.rng() * 1.8, z, nx * (2 + this.rng() * 5) - vx * (0.2 + this.rng() * 0.7), 1 + this.rng() * 5, nz * (2 + this.rng() * 5) - vz * (0.2 + this.rng() * 0.7), 0.25 + this.rng() * 0.35, 0.3, 0.06, 0xffc070, 1, 20, 1);
    if (hit(12)) this.debris(x + nx * 0.2, 1 + this.rng() * 2.5, z + nz * 0.2, 1, metal ? 0x6a6058 : C.stone, 0.5, metal ? 'hard' : 'stone', nx * 5 - vx * 0.3, nz * 5 - vz * 0.3);
    if (this.time > (m.scrN || 0)) { m.scrN = this.time + 0.24; sfxAt('scrape', Math.min(0.9, 0.25 + 0.5 * k) * (isP ? 1 : 0.5), x, z); } if (isP) this.shakeAmt = Math.max(this.shakeAmt, 0.07 * k);
  }
  // A shove along (nx, nz): the mech slides, rocks on its feet, twists and has to catch its balance. Mass and Stabilizers resist it, and quick repeats add less and less
  _jolt(m, nx, nz, v) {
    if (!m.alive || m.invuln > 0 || m.poweredDown || m.drop || m.leap || m.phased) return;
    const isP = m === this.player, n = m.jN || 0; if (isP && this.sys.has('stabilizers')) v /= 1.5 + 0.5 * this.sysPow.stabilizers; if (m.tree.steady) v /= 1 + m.tree.steady; const k = v / (0.6 + (m.chassis.mass || 2) * 0.3) / (1 + n * 0.6); m.jN = Math.min(4, n + 1); if (k < 0.4) return;
    m.kx = (m.kx || 0) + nx * k; m.kz = (m.kz || 0) + nz * k; const l = Math.hypot(m.kx, m.kz); if (l > 15) { m.kx *= 15 / l; m.kz *= 15 / l; }
    m.tvx = (m.tvx || 0) + nz * k * 0.34; m.tvz = (m.tvz || 0) - nx * k * 0.34;
    const s = Math.sin(m.yaw) * nz - Math.cos(m.yaw) * nx; m.spin = clamp((m.spin || 0) - s * k * 0.11, -5, 5);
    if (k > 3) { const d = Math.min(1, 0.25 + k * 0.05), sk = Math.min(0.6, k * 0.055); if (!(m.stT > 0) || sk > m.stK * m.stT / m.stD) { m.stK = sk; m.stT = m.stD = d; } }
    if (isP) { this.shakeAmt = Math.max(this.shakeAmt, Math.min(0.9, k * 0.07)); if (k > 3) this.events.push({ type: 'smash', k: Math.min(1, k / 11) }); }
  }
  // An enemy's body or fist connects
  _struck(a, e, v) {
    let nx = a.pos.x - e.pos.x, nz = a.pos.z - e.pos.z; const d = Math.hypot(nx, nz) || 1; nx /= d; nz /= d; e._bmp = this.time; this._jolt(a, nx, nz, v);
    const x = e.pos.x + nx * e.radius, z = e.pos.z + nz * e.radius; this.sparks(x, 2, z, 0xffc080, Math.min(16, 4 + v | 0), 9, 0.4, 0.4); sfxAt('crash', Math.min(1.2, 0.35 + v * 0.06), x, z); if (v > 7) { this.smoke(x, 0.6, z, 3, 1.4, 0.8, this._grit().dust, 1, 0.45); this.debris(x, 2, z, 4, 0x6a6058, 0.6, 'hard', nx * 5, nz * 5); }
    if (!e.boss && !(e.def && e.def.static)) this._knock.push({ e, vx: -nx * v * 0.3, vz: -nz * v * 0.3 });
  }
  // Two bodies meet at speed: the lighter one gets the worst of it
  _bump(m, e, nx, nz) {
    const close = m.vel.x * nx + m.vel.z * nz - (e._vx || 0) * nx - (e._vz || 0) * nz; if (close < 2.6 || this.time - (e._bmp || -9) < 0.7 || m.drop || m.phased) return; e._bmp = this.time;
    const st = e.boss || (e.def && e.def.static), mE = st ? 14 : e.ch ? e.ch.mass || 2 : e.radius * e.radius * 0.85, mM = m.chassis.mass || 2, sh = mE / (mE + mM), own = Math.max(0, m.vel.x * nx + m.vel.z * nz) * sh; m.vel.x -= nx * own; m.vel.z -= nz * own;
    if (sh > 0.12) this._jolt(m, -nx, -nz, Math.min(16, close * 2.1 * sh)); if (!st) { const f = Math.min(18, close * 1.9 * (1 - sh)); this._knock.push({ e, vx: nx * f, vz: nz * f }); if (sh < 0.45 && close > 5 && e.applyStatus) e.applyStatus('stun', 0.3); }
    const x = m.pos.x + nx * m.radius, z = m.pos.z + nz * m.radius; this.sparks(x, 2, z, 0xffc080, 9, 9, 0.4, 0.4); this.smoke(x, 0.6, z, 3, 1.4, 0.8, this._grit().dust, 1, 0.4); if (close > 5) this.debris(x, 1.8, z, 3, 0x6a6058, 0.5, 'hard'); sfxAt('crash', Math.min(1.2, 0.35 + close * 0.08), x, z);
  }
  // Linear inertia: velocity ramps toward the target velocity at chassis.accel (speeding up / turning at speed) or chassis.brake (slowing).
  _moveMech(m, mx, mz, spd, dt) {
    const ch = m.chassis, boost = m.boosting;
    const sa = m === this.player && this.sys.has('actuators') ? 1 + 0.4 * (1 + this.sysPow.actuators) : 1;
    const dr = m === this.player && ch.drive ? ch.drive[m.driveIdx === undefined ? ch.drive.length - 1 : m.driveIdx] : 1; // drive: scales accel/decel only, never top speed
    const acc = ch.accel * sa * dr * (boost ? 2.4 : 1), brk = ch.brake * sa * dr * (boost ? 1.8 : 1);
    if (m.stT > 0) { m.stT -= dt; spd *= 1 - m.stK * Math.max(0, m.stT / m.stD); }   // stumbling
    const tx = mx * spd, tz = mz * spd, tl = Math.hypot(tx, tz), vl = Math.hypot(m.vel.x, m.vel.z);
    const ox = m.vel.x, oz = m.vel.z;
    const dvx = tx - m.vel.x, dvz = tz - m.vel.z, dl = Math.hypot(dvx, dvz);
    const step = (tl >= vl * 0.98 ? acc : brk) * dt;
    if (dl <= step) { m.vel.x = tx; m.vel.z = tz; } else { m.vel.x += dvx / dl * step; m.vel.z += dvz / dl * step; }
    const k = Math.min(1, dt * 10);
    m.ax += ((m.vel.x - ox) / dt - m.ax) * k; m.az += ((m.vel.z - oz) / dt - m.az) * k;
    if (boost && vl > 2 && this.rng() < 0.7) this.addParts.emit(m.pos.x - m.vel.x * 0.05, 1.2, m.pos.z - m.vel.z * 0.05, 0, 0, 0, 0.3, 2.0 * m.model.scale, 0.2, m.chassis.accent, 0.55);
    if (m.jN) m.jN = Math.max(0, m.jN - dt * 1.5);
    const kx = m.kx || 0, kz = m.kz || 0; if (kx || kz) { const f = Math.exp(-6 * dt); m.kx = kx * f; m.kz = kz * f; if (Math.abs(m.kx) + Math.abs(m.kz) < 0.15) m.kx = m.kz = 0; }
    m.pos.x += (m.vel.x + kx) * dt; m.pos.z += (m.vel.z + kz) * dt; this._shoulder(m);
    if (this.dungeon.collide) {   // walls take the speed that goes into them; hit one hard and it throws you back
      const x0 = m.pos.x, z0 = m.pos.z, wvx = m.vel.x + kx, wvz = m.vel.z + kz; m.hullR = this.dungeon.hull && !m.leap ? this.dungeon.hull(m.pos, m.radius, m.body + 0.45, (Math.hypot(wvx, wvz) + 5) * dt) : m.radius; this.dungeon.collide(m.pos, m.radius); let nx = m.pos.x - x0, nz = m.pos.z - z0; const l = Math.hypot(nx, nz);
      if (l > 1e-4) { nx /= l; nz /= l; const rim = this.dungeon.pitEdge && this.dungeon.pitEdge(m.pos.x, m.pos.z, m.radius, nx, nz), into = -(m.vel.x * nx + m.vel.z * nz), hit = into - (kx * nx + kz * nz); if (into > 0) { m.vel.x += nx * into; m.vel.z += nz * into; } const q = (m.kx || 0) * nx + (m.kz || 0) * nz; if (q < 0) { m.kx -= nx * q; m.kz -= nz * q; }
        if (!rim && hit > Math.max(3.6, ch.speed * 0.6) && this.time - (m.wallT || -9) > 0.6) { m.wallT = this.time; this._jolt(m, nx, nz, hit * 0.8); this._wallBurst(m.pos.x - nx * m.hullR, m.pos.z - nz * m.hullR, nx, nz, hit * (0.75 + (m.chassis.mass || 2) * 0.1), this.dungeon.touch && this.dungeon.touch(m.pos.x, m.pos.z, m.hullR + 0.3)); }
        const al = -nx * wvz + nz * wvx, tvx = nz * al, tvz = -nx * al; if (!rim && Math.abs(al) > 1.8 && !m.phased) this._scrape(m, m.pos.x - nx * m.hullR, m.pos.z - nz * m.hullR, nx, nz, tvx, tvz, dt, this.dungeon.touch && this.dungeon.touch(m.pos.x, m.pos.z, m.hullR + 0.3)); }
    }
    const sp = Math.hypot(m.vel.x, m.vel.z); m.moveAmt = sp;
    turnHips(m, m.yaw, m.vel.x, m.vel.z, ch.turn * 1.5, dt);
  }

  // Angular inertia: yaw velocity accelerates at chassis.turnAccel toward a speed profile that avoids overshoot (sqrt braking curve).
  _turnMech(m, want, dt) {
    const ch = m.chassis, boost = m.boosting;
    const stb = m === this.player && this.sys.has('stabilizers');
    const tmax = ch.turn * m.st.turnMul * (stb ? 1 + 0.2 * (1 + this.sysPow.stabilizers) : 1) * (boost ? 0.5 : 1), ta = ch.turnAccel * m.st.turnMul * (stb ? 1 + 0.5 * (1 + this.sysPow.stabilizers) : 1) * (boost ? 0.6 : 1);
    let wdes = 0, d = 0;
    if (want !== null) {
      d = angDiff(m.yaw, want); const ad = Math.abs(d);
      wdes = Math.sign(d) * Math.min(tmax, Math.sqrt(2 * ta * 0.8 * ad), ad * 12);
    }
    const step = ta * dt;
    if (m.spin) { m.yaw += m.spin * dt; m.spin *= Math.exp(-(1.6 + 0.4 * (ch.mass || 2)) * (stb ? 1.8 : 1) * dt); if (Math.abs(m.spin) < 0.05) m.spin = 0; }
    m.yawVel += clamp(wdes - m.yawVel, -step, step);
    if (want !== null && Math.abs(d) < 0.004 && Math.abs(m.yawVel) < 0.15) { m.yaw = want; m.yawVel = 0; }
    else m.yaw += m.yawVel * dt;
    if (m.yaw > Math.PI) m.yaw -= TAU; else if (m.yaw < -Math.PI) m.yaw += TAU;
  }

  // Pounce: a fast arc to the landing spot, then a slam
  _startLeap(m, def) {
    let tgt = null, bd = 1e9; const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw);
    for (const e of this.enemies) { if (!e.alive || !this._los(m, e)) continue; const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1; if (d < def.range + e.radius && (dx * fx + dz * fz) / d > 0.6 && d < bd) { bd = d; tgt = e; } }
    let dx = fx, dz = fz, d = def.range * 0.8; const v = Math.hypot(m.vel.x, m.vel.z);
    if (def.free) { tgt = null; d = def.range; } if (tgt) { dx = (tgt.pos.x - m.pos.x) / bd; dz = (tgt.pos.z - m.pos.z) / bd; d = Math.max(0.5, bd - tgt.radius - m.radius); } else if (v > 2) { dx = m.vel.x / v; dz = m.vel.z / v; }
    m.leap = { t: 0, dur: def.maxT, vx: dx * d / def.maxT, vz: dz * d / def.maxT, def };
  }
  // Sensor Sweep: a ring rolls out once a second; whatever it covers is seen and hurt more
  _scan(m, dt, D) {
    if ((m.scanT = (m.scanT || 0) - dt) > 0) return; m.scanT = 1; this.ring(m.pos.x, m.pos.z, 2, D.range, 0.9, 0x9fe6ff, 0.5);
    for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) < D.range + e.radius) { e._scan = this.time + 1.15; e._scanK = D.dmgMult; if (D.slow && e.applyStatus) e.applyStatus('slow', 1.2); this.ring(e.pos.x, e.pos.z, e.radius + 2, e.radius + 0.8, 0.7, 0x9fe6ff, 0.8); }
  }
  // Sentry Gun: a tripod that shoots the nearest enemy it can see. Kept in this.sentries; t = seconds left
  _deploySentry(m, D, side = 0) {
    const g = new THREE.Group(), iron = new THREE.MeshLambertMaterial({ color: 0x4a4c52 }), paint = new THREE.MeshLambertMaterial({ color: m.chassis.color }), lamp = basicMat(m.chassis.accent), add = (geo, mat, p, x, y, z, rx = 0, rz = 0) => { geo.userData.own = true; const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); p.add(o); return o; };
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU, l = add(new THREE.BoxGeometry(0.16, 1.7, 0.22), iron, g, Math.sin(a) * 0.55, 0.65, Math.cos(a) * 0.55); l.rotation.set(-0.75 * Math.cos(a), 0, 0.75 * Math.sin(a)); }
    add(new THREE.CylinderGeometry(0.28, 0.36, 0.5, 10), iron, g, 0, 1.3, 0); const head = new THREE.Group(); head.position.y = 1.8; g.add(head);
    add(new THREE.BoxGeometry(0.9, 0.6, 1.2), paint, head, 0, 0, 0); add(new THREE.BoxGeometry(1.2, 0.36, 0.7), iron, head, 0, -0.05, -0.1); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.09, 0.11, 1.5, 8), iron, head, s * 0.24, 0, 1.1, Math.PI / 2); add(new THREE.BoxGeometry(0.4, 0.12, 0.08), lamp, head, 0, 0.16, 0.62);
    const sa = m.yaw + side * 0.9, x = m.pos.x + Math.sin(sa) * (m.radius + 1.6), z = m.pos.z + Math.cos(sa) * (m.radius + 1.6), pos = { x, z }; if (this.dungeon.collide) this.dungeon.collide(pos, 0.8); g.position.set(pos.x, 0, pos.z); this.root.add(g); this.ring(pos.x, pos.z, 0.5, 4, 0.4, m.chassis.accent, 0.9);
    m.sentry = { g, head, pos, m, D, t: D.maxT, cd: 0.4, yaw: m.yaw, aiT: 0, tgt: null, mats: [iron, paint] }; (this.sentries || (this.sentries = [])).push(m.sentry);
  }
  _updateSentries(dt) {
    const L = this.sentries; if (!L) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const s = L[i]; s.t -= dt; if (s.t <= 0) { this.explosionFx(s.pos.x, s.pos.z, 1.4, 0xffa040); this.root.remove(s.g); s.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); for (const q of s.mats) q.dispose(); L.splice(i, 1); continue; }
      if ((s.aiT -= dt) <= 0) { s.aiT = 0.25; let bd = s.D.range; s.tgt = null; for (const e of this.enemies) { if (!e.alive) continue; const d = Math.hypot(e.pos.x - s.pos.x, e.pos.z - s.pos.z) - e.radius; if (d < bd && (!this.dungeon.los || this.dungeon.los(s.pos.x, s.pos.z, e.pos.x, e.pos.z))) { bd = d; s.tgt = e; } } }
      const e = s.tgt; s.cd -= dt; if (e && e.alive) { const w = Math.atan2(e.pos.x - s.pos.x, e.pos.z - s.pos.z), d = angDiff(s.yaw, w); s.yaw += clamp(d, -6 * dt, 6 * dt);
        if (s.cd <= 0 && Math.abs(d) < 0.2) { s.cd = 1 / s.D.rate; s.n = (s.n || 0) + 1; const a = s.yaw + (this.rng() - 0.5) * 0.05, q = s.n & 1 ? 0.24 : -0.24, dx = Math.sin(a), dz = Math.cos(a), x = s.pos.x + dx * 1.7 + dz * q, z = s.pos.z + dz * 1.7 - dx * q; s.k = 1; this.fireProjectile({ team: 'player', x, z, y: 1.8, dx, dz, speed: 62, damage: s.D.dmg * (s.m === this.player ? this.mods.dmgMult : 0.8), radius: 0.45, life: s.D.range / 60, color: 0xffd060, kind: 'bullet', size: 0.9, src: s, from: s.pos }); this.addParts.emit(x, 1.8, z, 0, 0, 0, 0.07, 1.6, 0.5, 0xffd060, 1); if (s.n % 2) sfxAt('mgun', 0.7, x, z); } }
      s.k = Math.max(0, (s.k || 0) - dt * 10); s.head.rotation.y = s.yaw; s.head.position.set(-Math.sin(s.yaw) * s.k * 0.12, 1.8, -Math.cos(s.yaw) * s.k * 0.12);
    }
  }
  // Gore Charge: runs where the body faces (it can still steer a little), goring each enemy once
  _ram(m, dt) {
    const L = m.leap, D = L.ram, isP = m === this.player, fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), x0 = m.pos.x, z0 = m.pos.z; L.t += dt;
    m.vel.x = fx * D.speed; m.vel.z = fz * D.speed; m.pos.x += m.vel.x * dt; m.pos.z += m.vel.z * dt; this._shoulder(m, true); if (this.dungeon.collide) this.dungeon.collide(m.pos, m.radius);
    m.legYaw = m.yaw; m.moveAmt = D.speed; if (this.rng() < dt * 40) this.smoke(m.pos.x - fx * 2, 0.5, m.pos.z - fz * 2, 1, 1.6, 0.8, 0x9a8468, 1, 0.45);
    for (const e of this.enemies) {
      if (!e.alive || L.hit.has(e) || Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) > m.radius + e.radius + D.radius) continue;
      L.hit.add(e); this._hitEnemy(e, D.dmg * (m.chassis.meleeMult || 1) * (isP ? this.mods.dmgMult : 0.6), { src: m });
      const s = Math.sign((e.pos.x - m.pos.x) * fz - (e.pos.z - m.pos.z) * fx) || 1, k = e.boss || e.def.static || (e.kind === 'heavy' || e.mech) ? 0.2 : 1;
      this._knock.push({ e, vx: (fx * 14 + fz * s * 16) * k, vz: (fz * 14 - fx * s * 16) * k }); if (e.applyStatus) e.applyStatus('stun', 0.7 * k);
      this.sparks(e.pos.x, 2.2, e.pos.z, 0xffb090, 12, 10, 0.5, 0.5); this.shakeAmt = Math.max(this.shakeAmt, isP ? 0.7 : 0.2); sfxAt('maul', 1, e.pos.x, e.pos.z);
    }
    if (this.dungeon.damageArea && isP && (L.dT = (L.dT || 0) - dt) <= 0) { L.dT = 0.15; this.dungeon.damageArea(m.pos.x + fx * 2, m.pos.z + fz * 2, 2.6, 60); }
    const wall = L.t > 0.12 && (m.pos.x - x0) * fx + (m.pos.z - z0) * fz < D.speed * dt * 0.25;
    if (L.t >= L.dur || wall) { m.leap = null; m.vel.x *= 0.3; m.vel.z *= 0.3; if (wall && this.dungeon.pitEdge && this.dungeon.pitEdge(m.pos.x, m.pos.z, m.radius, -fx, -fz)) m.vel.x = m.vel.z = 0; else if (wall) { m.vel.x = m.vel.z = 0; this.shakeAmt = Math.max(this.shakeAmt, isP ? 0.8 : 0); this._wallBurst(m.pos.x + fx * m.radius, m.pos.z + fz * m.radius, -fx, -fz, 14, null); } if (m.ab.utility.on) this._setAb(m, 'utility', false); }
  }
  // Blink: short steps through the collision test, so it slides along walls and never lands inside one
  _blink(m, D) {
    const v = Math.hypot(m.vel.x, m.vel.z), dx = v > 2 ? m.vel.x / v : Math.sin(m.yaw), dz = v > 2 ? m.vel.z / v : Math.cos(m.yaw), x = m.pos.x, z = m.pos.z, isP = m === this.player, c = m.chassis.accent;
    for (let d = 0; d < D.range; d += 0.5) { m.pos.x += dx * 0.5; m.pos.z += dz * 0.5; if (this.dungeon.collide) this.dungeon.collide(m.pos, m.radius); }
    for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - x, e.pos.z - z) < D.radius + e.radius) { this._bolt(x, 2.5, z, e.pos.x, 2, e.pos.z, c); this._hitEnemy(e, D.dmg * (isP ? this.mods.dmgMult : 0.6), { src: m, el: D }); if (e.applyStatus) e.applyStatus('stun', 0.4); }
    this._bolt(x, 2.5, z, m.pos.x, 2.5, m.pos.z, c); this.sparks(x, 2, z, c, 16, 9, 0.5, 0.5); this.sparks(m.pos.x, 2, m.pos.z, c, 12, 7, 0.4, 0.5); this.ragRing(x, z, 1, D.radius, 0.45, c, 1); this.ragRing(m.pos.x, m.pos.z, 0.5, 3, 0.3, c, 0.9);
    m.invuln = Math.max(m.invuln, 0.25); if (isP) this._addHeat(m, D.heat); sfxAt('rail', 0.6, m.pos.x, m.pos.z);
  }
  // Target Lock: the enemy nearest to where the mech is facing
  _pickMark(m, D) {
    let best = null, bs = 0; for (const e of this.enemies) { if (!this._enemyVisible(e)) continue; const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1, c = (dx * Math.sin(m.yaw) + dz * Math.cos(m.yaw)) / d, s = c - d / D.range * 0.25; if (d < D.range && c > 0.6 && s > bs && this._los(m, e)) { bs = s; best = e; } }
    if (best) { this.ring(best.pos.x, best.pos.z, best.radius + 6, best.radius + 1, 0.4, 0xffd060, 1); this._markT = 0; } return best;
  }
  _tickMark(m, dt) {
    const e = m.mark; if (!e.alive) { m.mark = m.ab.utility.on && m.ab.utility.def.hunt ? this._pickMark(m, m.ab.utility.def) : null; if (m.mark) return; if (m.ab.utility.on) this._setAb(m, 'utility', false); return; }
    if ((this._markT -= dt) <= 0) { this._markT = 0.45; this.ring(e.pos.x, e.pos.z, e.radius + 2.2, e.radius + 0.9, 0.5, 0xffd060, 0.95); }
  }
  _leap(m, dt) {
    if (m.leap.ram) return this._ram(m, dt);
    const L = m.leap; L.t += dt; m.pos.x += L.vx * dt; m.pos.z += L.vz * dt; if (this.dungeon.collide) this.dungeon.collide(m.pos, m.radius);
    m.invuln = Math.max(m.invuln, 0.05); m.moveAmt = 0; m.legYaw = Math.atan2(L.vx, L.vz); if (L.t < L.dur) return;
    const def = L.def || ABILITIES.pounce, x = m.pos.x, z = m.pos.z, isP = m === this.player; m.leap = null; m.vel.x = L.vx * 0.25; m.vel.z = L.vz * 0.25;
    const near = def.reset ? this.enemies.filter(e => e.alive && Math.hypot(e.pos.x - x, e.pos.z - z) < def.radius + e.radius) : null;
    this.aoe(x, z, def.radius, def.dmg * (m.chassis.meleeMult || 1) * (isP ? this.mods.dmgMult : 0.6), 'player', m);
    if (near && near.some(e => !e.alive || e.hp <= 0)) { const U = m.ab.utility; if (U.on) U.free = true; else U.lockT = Math.min(U.lockT, 0.2); if (isP) sfx('ready', 0.7); }
    if (def.fire) this._pool(x, z, { r: def.radius * 0.8, dps: 22 * (isP ? this.mods.dmgMult : 0.6), life: 3.5, color: 0xff7a28, slow: false, fire: true, melt: 0.5 });
    this.ring(x, z, 1, def.radius * 1.3, 0.4, 0xffb090, 0.8); this.smoke(x, 0.6, z, 6, 3, 1.4, 0x8a7a68, 1, 0.45); this.shakeAmt = Math.max(this.shakeAmt, isP ? 0.6 : 0.2); sfxAt('land', 1.1, x, z);
  }

  // ------------------------------------------------------------------ allies
  _updateAlly(a, dt) {
    a.flash = Math.max(0, a.flash - dt); a.invuln = Math.max(0, a.invuln - dt); a.shieldFlash = Math.max(0, a.shieldFlash - dt); a.flinchT = Math.max(0, a.flinchT - dt);
    if (!a.alive) return; if (a.drop) { a.vel.x = a.vel.z = 0; return; }
    const pl = this.player, ch = a.chassis;
    if (a.healT > 0) { a.hp = Math.min(a.maxHp, a.hp + a.healRate * dt); a.healT -= dt; }
    this._tickSystems(a, dt, false);
    // tactics: pick a mode (regroup / hunt / flank / support / cover) and a goal point; only regroup when nothing is engaged
    const T = a.tac || (a.tac = { mode: 'regroup', focus: null, side: this.rng() < 0.5 ? 1 : -1, sideT: 0, strafe: 1, strafeT: 0, coverT: 0, cx: 0, cz: 0, hasCover: false, gx: 0, gz: 0, sx: 0, sz: 0 });
    const dun = this.dungeon, wp = this._wp || (this._wp = { x: 0, z: 0 });
    a.tacT = (a.tacT || 0) - dt;
    if (a.tacT <= 0) { a.tacT = 0.2; this._allyThink(a, T, 0.2); }
    T.sideT -= dt; T.strafeT -= dt;
    if (T.mode === 'regroup') {
      // formation point lives in the leader's smoothed travel frame (not its aim), so allies glide along instead of orbiting the cursor
      const plv = Math.hypot(pl.vel.x, pl.vel.z);
      if (T.hd === undefined) T.hd = pl.yaw;
      if (plv > 2) T.hd += angDiff(T.hd, Math.atan2(pl.vel.x, pl.vel.z)) * Math.min(1, dt * 1.6);
      const slot = T.hd + Math.PI + (a.index % 2 ? 1 : -1) * (a.index > 1 ? 0.45 : 0.95), dist = 6.5 + a.index * 2.4 + Math.sin(this.time * 0.5 + a.index * 2.1) * 1.2;
      T.gx = pl.pos.x + Math.sin(slot) * dist; T.gz = pl.pos.z + Math.cos(slot) * dist;
      if (dun.los && !dun.los(a.pos.x, a.pos.z, T.gx, T.gz)) { T.gx = pl.pos.x; T.gz = pl.pos.z; }
    }
    const gx = T.gx, gz = T.gz;
    const dpl = Math.hypot(pl.pos.x - a.pos.x, pl.pos.z - a.pos.z);
    let tx = gx, tz = gz, direct = true;
    const dgoal = Math.hypot(gx - a.pos.x, gz - a.pos.z);
    if (dun.nextWaypoint && (dgoal > 9 || (dun.los && !dun.los(a.pos.x, a.pos.z, gx, gz)))) {
      const w = dun.nextWaypoint(a.pos.x, a.pos.z, gx, gz, wp) || wp;
      if (w && Number.isFinite(w.x) && Number.isFinite(w.z)) { tx = w.x; tz = w.z; direct = Math.hypot(tx - gx, tz - gz) < 0.5; }
    }
    let dx = tx - a.pos.x, dz = tz - a.pos.z; const d = Math.hypot(dx, dz);
    let mx = 0, mz = 0;
    const stop = T.mode === 'regroup' ? 2.2 : 1.2;
    if (d > stop || !direct) { const k = direct ? Math.min(1, (d - stop) / 4) : 1; mx = dx / (d || 1) * k; mz = dz / (d || 1) * k; }
    mx += T.sx; mz += T.sz;
    let glide = false;
    if (T.mode === 'regroup' && direct) { // velocity-match the leader, plus a gentle pull toward the formation point
      const ex = gx - a.pos.x, ez = gz - a.pos.z, ed = Math.hypot(ex, ez), sp0 = ch.speed * a.st.spdMul * 0.95;
      const dead = ed < 1.5 ? ed / 1.5 : 1, gain = 0.9;
      let vx = pl.vel.x * 0.95 + ex * gain * dead, vz = pl.vel.z * 0.95 + ez * gain * dead;
      const vl = Math.hypot(vx, vz), cap = sp0 * (ed > 12 ? 1.25 : 1.0);
      if (vl > cap) { vx *= cap / vl; vz *= cap / vl; }
      mx = vx / sp0; mz = vz / sp0; glide = true;
    }
    // separation from player & other ally
    for (let oi = -1; oi < this.allies.length; oi++) {
      const o = oi < 0 ? pl : this.allies[oi]; if (o === a || !o.alive) continue;
      const sx = a.pos.x - o.pos.x, sz = a.pos.z - o.pos.z, sd = Math.hypot(sx, sz); if (sd < 4 && sd > 0.01) { mx += sx / sd * (4 - sd) * 0.25; mz += sz / sd * (4 - sd) * 0.25; }
    }
    // stuck avoidance: wanted to move but barely did -> sidestep perpendicular for a moment
    const want = Math.hypot(mx, mz);
    const moved = Math.hypot(a.pos.x - a._lx, a.pos.z - a._lz); a._lx = a.pos.x; a._lz = a.pos.z;
    if (want > 0.5 && moved < a.chassis.speed * dt * 0.25) a.stuckT += dt; else a.stuckT = Math.max(0, a.stuckT - dt * 2);
    if (a.stuckT > 0.5 && a.sideT <= 0) { a.sideT = 0.8; a.sideDir = this.rng() < 0.5 ? 1 : -1; a.stuckT = 0; }
    if (a.sideT > 0) { a.sideT -= dt; const l = Math.hypot(mx, mz) || 1; const px = -mz / l * a.sideDir, pz = mx / l * a.sideDir; mx = mx * 0.4 + px; mz = mz * 0.4 + pz; }
    const catchUp = dpl > 14 || glide ? 1.25 : 1;
    if (a.leap) this._leap(a, dt); else this._moveMech(a, mx, mz, ch.speed * a.st.spdMul * 0.95 * catchUp, dt);
    // aim: nearest enemy with los within range, else forward with player
    a.aiT -= dt;
    if (a.aiT <= 0) {
      a.aiT = 0.2; let best = null, bd = (a.maxRange + 2) ** 2;
      for (const e of this.enemies) { if (!e.alive) continue; const ex = e.pos.x - a.pos.x, ez = e.pos.z - a.pos.z, d2 = ex * ex + ez * ez; if (d2 < bd && this._los(a, e)) { bd = d2; best = e; } }
      if (a.tac && a.tac.focus && a.tac.focus.alive && this._los(a, a.tac.focus) && Math.hypot(a.tac.focus.pos.x - a.pos.x, a.tac.focus.pos.z - a.pos.z) <= a.maxRange + 2) best = a.tac.focus;
      a.aimT = best;
      // utility AI (toggles; allies pay no heat)
      const u = a.ab.utility, id = u.def.id;
      if (!u.on) {
        if (u.lockT <= 0) {
          if (id === 'shield' && best && a.hp < a.maxHp * 0.85 && a.shieldHp > 0) this._toggle(a, 'utility');
          else if (id === 'repair' && (a.hp < a.maxHp * 0.55 || pl.hp < pl.maxHp * 0.55)) this._toggle(a, 'utility');
          else if (id === 'cloak' && a.hp < a.maxHp * 0.4 && best) this._toggle(a, 'utility');
          else if ((id === 'staticVeil' || id === 'gravityWell') && best) this._toggle(a, 'utility');
          else if (id === 'jumpJets' && best && a.hurtAt > this.time - 0.6 && a.hp < a.maxHp * 0.7) this._toggle(a, 'utility');
          else if ((id === 'scan' || id === 'sentry') && best) this._toggle(a, 'utility');
          else if (id === 'smoke' && best && a.hp < a.maxHp * 0.6) this._toggle(a, 'utility');
          else if (id === 'regrow' && a.hp < a.maxHp * 0.55) this._toggle(a, 'utility');
          else if ((id === 'pounce' || id === 'charge') && best && Math.hypot(best.pos.x - a.pos.x, best.pos.z - a.pos.z) > 7 && Math.hypot(best.pos.x - a.pos.x, best.pos.z - a.pos.z) < 17) this._toggle(a, 'utility');
        }
      } else {
        u.t += 0.2;
        if (id === 'shield' && !best && u.t > 2) { this._toggle(a, 'utility'); u.t = 0; }
        else if (id === 'repair' && a.hp > a.maxHp * 0.9 && pl.hp > pl.maxHp * 0.9) { this._toggle(a, 'utility'); u.t = 0; }
        else if (id === 'cloak' && (a.hp > a.maxHp * 0.7 || u.t > 6)) { this._toggle(a, 'utility'); u.t = 0; }
        else if ((id === 'staticVeil' || id === 'gravityWell') && !best && u.t > 2) { this._toggle(a, 'utility'); u.t = 0; }
      }
    }
    let wantYaw = pl.yaw;
    if (a.tac && a.tac.focus && a.tac.focus.alive && a.tac.mode !== 'regroup' && !(a.aimT && a.aimT.alive)) wantYaw = Math.atan2(a.tac.focus.pos.x - a.pos.x, a.tac.focus.pos.z - a.pos.z);
    else if (a.aimT && a.aimT.alive) wantYaw = Math.atan2(a.aimT.pos.x - a.pos.x, a.aimT.pos.z - a.pos.z);
    else if (a.moveAmt > 1) wantYaw = Math.atan2(a.vel.x, a.vel.z);
    this._turnMech(a, wantYaw, dt);
    this._fireWeapons(a, dt, false);
    this._stageFx(a, dt);
  }

  // Ally decision tick: choose focus target + mode + goal. Weak/close enemies and ones pressing the leader are favoured.
  _allyThink(a, T, dt) {
    const pl = this.player, dun = this.dungeon, rng = this.rng;
    const reach = a.maxRange + 12;
    let focus = null, bs = 1e9;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Math.hypot(e.pos.x - a.pos.x, e.pos.z - a.pos.z);
      if (d > reach + 14) continue;
      if (!e.alerted && d > a.maxRange) continue;
      const dp = Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z);
      if (dp > 50) continue; // leash: never wander far from the leader
      let s = d / a.maxRange + e.hpFrac * 1.3 + (e.boss ? 0.6 : 0);
      if (dp < 12) s -= 0.3;
      if (e === T.focus) s -= 0.45; // stickiness
      if (s < bs) { bs = s; focus = e; }
    }
    T.focus = focus; T.sx = T.sz = 0;
    if (!focus) { T.mode = 'regroup'; return; }
    const hpF = a.hp / a.maxHp, ex = focus.pos.x, ez = focus.pos.z;
    let dE = Math.hypot(ex - a.pos.x, ez - a.pos.z) || 1;
    const nx = (a.pos.x - ex) / dE, nz = (a.pos.z - ez) / dE; // unit from enemy toward ally
    const hot = a.overheated || a.heat > a.maxHeat * 0.85;
    if (T.mode === 'cover') { if (hpF > 0.6 && !hot && a.heat < a.maxHeat * 0.5) T.mode = 'support'; }
    else if (hpF < 0.35 || hot) T.mode = 'cover';
    else if (focus.hpFrac < 0.4 && !focus.boss) T.mode = 'hunt';
    else T.mode = a.index === 0 ? 'flank' : 'support';
    const pr = Math.max(8, Math.min(a.maxRange * 0.72, 34));
    if (T.mode === 'cover') {
      T.coverT -= dt;
      if (T.coverT <= 0 || !T.hasCover) {
        T.coverT = 0.7; T.hasCover = false; let bd = 1e9;
        for (let i = 0; i < 12; i++) {
          const ang = rng() * TAU, r = 4 + rng() * 10, cx = a.pos.x + Math.sin(ang) * r, cz = a.pos.z + Math.cos(ang) * r;
          if (dun.walkable && !dun.walkable(cx, cz, 2.5)) continue;
          if (dun.los && dun.los(cx, cz, ex, ez)) continue; // must be hidden from the enemy
          if (dun.los && !dun.los(a.pos.x, a.pos.z, cx, cz)) continue; // and directly reachable
          const dd = r + Math.hypot(cx - pl.pos.x, cz - pl.pos.z) * 0.25;
          if (dd < bd) { bd = dd; T.cx = cx; T.cz = cz; T.hasCover = true; }
        }
      }
      if (T.hasCover) { T.gx = T.cx; T.gz = T.cz; }
      else { // no cover: fall back toward the leader, away from the enemy
        T.gx = a.pos.x + nx * 8 + (pl.pos.x - a.pos.x) * 0.4; T.gz = a.pos.z + nz * 8 + (pl.pos.z - a.pos.z) * 0.4;
      }
      return;
    }
    T.hasCover = false;
    let gx, gz;
    if (T.mode === 'hunt') { gx = ex + nx * pr * 0.75; gz = ez + nz * pr * 0.75; }
    else if (T.mode === 'flank') {
      if (T.sideT <= 0) { T.sideT = 5 + rng() * 4; if (rng() < 0.4) T.side = -T.side; }
      const a0 = Math.atan2(pl.pos.x - ex, pl.pos.z - ez), ang = a0 + T.side * 1.3;
      gx = ex + Math.sin(ang) * pr; gz = ez + Math.cos(ang) * pr;
      if (dun.walkable && !dun.walkable(gx, gz, 2.5)) { T.side = -T.side; const an2 = a0 + T.side * 1.3; gx = ex + Math.sin(an2) * pr; gz = ez + Math.cos(an2) * pr; if (dun.walkable && !dun.walkable(gx, gz, 2.5)) { gx = ex + nx * pr; gz = ez + nz * pr; } }
    } else { gx = ex + nx * pr * 1.1; gz = ez + nz * pr * 1.1; }
    if (dun.walkable && !dun.walkable(gx, gz, 2.5)) { gx = a.pos.x; gz = a.pos.z; }
    T.gx = gx; T.gz = gz;
    // strafe while settled at range with a clear shot, so they don't stand still
    if (Math.abs(dE - pr) < 5 && this._los(a, focus)) {
      if (T.strafeT <= 0) { T.strafeT = 1.5 + rng() * 1.8; T.strafe = rng() < 0.5 ? 1 : -1; }
      T.sx = -nz * T.strafe * 0.7; T.sz = nx * T.strafe * 0.7;
    }
  }

  // ------------------------------------------------------------------ weapons: semi-intelligent autofire
  _los(m, e) {
    const dun = this.dungeon; if (!dun.los) return true;
    let c = m.losCache.get(e);
    if (c && this.time - c.t < 0.2) return c.v;
    const v = dun.los(m.pos.x, m.pos.z, e.pos.x, e.pos.z);
    if (!c) { if (m.losCache.size > 90) m.losCache.clear(); c = { t: 0, v: true }; m.losCache.set(e, c); }
    c.t = this.time; c.v = v; return v;
  }
  // Base spread sources shared by all weapons of a mech this frame (movement + flinch from recent hits).
  _accBase(m) {
    const spdFrac = Math.min(1, m.moveAmt / Math.max(1, m.chassis.speed));
    const fl = m.flinch * (m.flinchT / 0.6);
    return (0.02 + spdFrac * 0.04 + fl * 0.1) * (m === this.player && this.sys.has('targeting') ? Math.max(0.3, 1 - 0.35 * (1 + this.sysPow.targeting)) : 1);
  }
  // Half-angle of random shot error (no lead error) for a weapon at distance d: grows with distance^2.
  _sigma(def, base, d, rangeM) {
    const k = Math.min(1.3, d / (def.range * rangeM));
    return def.spread * (def.homing ? 0.5 : 1) + def.accK * (base + 0.1 * k * k);
  }
  // Estimated hit probability for a target. Includes imperfect lead (70% prediction) as a perpendicular-velocity error.
  _hitChance(def, base, e, d, rangeM, fx, fz) {
    let sig = this._sigma(def, base, d, rangeM);
    if (!def.homing && e._vx !== undefined) { const vperp = Math.abs(e._vx * fz - e._vz * fx); sig += 0.3 * vperp / def.speed; }
    const tAng = (e.radius * 0.85 + def.hitR * 0.5) / Math.max(1, d);
    return Math.min(1, tAng / Math.max(0.001, sig));
  }
  _block(m, e, idx) {
    // per-frame cached shotBlock multiplier from mech centre to target
    if (this._cF[idx] === this._cGen) return this._cB[idx];
    let v = 1; const dun = this.dungeon;
    if (dun.shotBlock) {
      const o = this._sb2; o.mult = 1; o.partialId = -1; o.propId = -1; o.propDestructible = false; dun.shotBlock(m.pos.x, m.pos.z, e.pos.x, e.pos.z, o); v = o.mult;
      if (v < 0.5 && o.propDestructible) v = 0.5; // shooting through a destructible blocker is allowed
    }
    this._cB[idx] = v; this._cF[idx] = this._cGen; return v;
  }
  _fireWeapons(m, dt, isPlayer) {
    const mods = this.mods, de = isPlayer && m.deActive, od = isPlayer && m.odActive;
    const coneDeg = de ? 120 : FIRE_CONE_DEG;
    const half = coneDeg * Math.PI / 360, halfTan = Math.tan(half);
    const rangeM = isPlayer ? mods.rangeMult : 1;
    if (m.rampT > 0) { m.rampT -= dt; if (m.rampT <= 0) m.rampN = 0; }
    for (const w of m.weapons) { w.cd -= dt; w.brT -= dt; w.burst = Math.max(0, w.burst - dt); w.recoil = Math.max(0, w.recoil - dt * 6); }
    const byp = isPlayer && this.sys.has('bypass');
    const can = m.alive && !m.phased && !(isPlayer && (m.overheated || (m.poweredDown && !byp)));
    for (const w of m.weapons) if (w.usesMax && w.reload > 0) { w.reload -= dt; if (w.reload <= 0) { w.reload = 0; if (isPlayer) sfx('reload', 0.9); } }
    if (isPlayer) for (const w of m.weapons) if (!w.usesMax && w.reload > 0) { w.reload -= dt; if (w.reload <= 0) { w.reload = 0; w.ammo = w.def.ammo; sfx('reload', 0.9); } }
    if (isPlayer) { for (const mk of this.tMarks) if (this.time - mk.t > 0.3) mk.e = null; }
    if (!can) { for (const w of m.weapons) w.burst = 0; this._cn = 0; return; }
    const fx = Math.sin(m.yaw), fz = Math.cos(m.yaw), maxR = m.maxRange * rangeM;
    // gather candidates: in cone, in range, and visible (no wallhack)
    const E = this._cE, D = this._cD, gapA = isPlayer ? (m.chassis.viewFront || 0) * Math.PI / 360 : 0; let n = 0;   // gapA: eyes and arms on the sides, nothing straight ahead
    const inGap = (e, f, d) => gapA > 0 && d > (e.radius || 1) + m.radius + 2.5 && Math.acos(Math.min(1, f / d)) + Math.asin(Math.min(1, e.radius * 0.6 / d)) < gapA;
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i]; if (!e.alive) continue;
      const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z, f = dx * fx + dz * fz;
      if (f <= 0) continue;
      const d2 = dx * dx + dz * dz, rr = maxR + e.radius; if (d2 > rr * rr) continue;
      if (Math.abs(dx * fz - dz * fx) - e.radius * 0.7 > f * halfTan) continue;
      const d = Math.sqrt(d2); if (inGap(e, f, d) || !this._los(m, e)) continue;
      let j = n++;
      while (j > 0 && D[j - 1] > d) { E[j] = E[j - 1]; D[j] = D[j - 1]; j--; }
      E[j] = e; D[j] = d;
    }
    this._cn = n; this._cGen++;
    const base = this._accBase(m);
    const heatRatio = isPlayer ? Math.min(1, m.heat / m.maxHeat) : 0, stop = isPlayer && !m.burns;
    const slow = heatRatio > 0.8 ? 1 - 0.3 * ((heatRatio - 0.8) / 0.2) : 1;
    const uB = 1 + (m.ab.utility.on && m.ab.utility.def.boost || 0) + (m.ab.utility.def.ambush && (m.ambT > 0 || (m.ab.utility.on && m.ab.utility.def.id === 'cloak')) ? m.ab.utility.def.ambush : 0) + (m.tree.still && m.moveAmt < 0.8 ? m.tree.still : 0);   // skill web: braced, out of the cloak, standing still
    const rateM = slow * (od ? this._uBonus(m, 2.5) : 1) * (m.ab.utility.on && m.ab.utility.def.rateMult || 1) * (m.eclActive ? this._uBonus(m, ABILITIES.eclipse.rateMult) : 1) * (isPlayer && m.ferActive ? this._uBonus(m, ABILITIES.rampage.rateMult) : 1);
    const dmgM = uB * (isPlayer ? mods.dmgMult * (1 + (m.st.sp.flameConv || 0) * Math.min(1, m.heat / m.maxHeat) + (m.rampT > 0 ? m.rampN * (m.st.sp.rampage || 0) : 0)) : 0.75) * (de ? 2 : 1) * (m.eclActive ? this._uBonus(m, ABILITIES.eclipse.dmgMult) : 1) * (isPlayer && m.ferActive ? this._uBonus(m, ABILITIES.rampage.dmgMult) : 1);
    const sn = Math.sin(m.yaw), cs = Math.cos(m.yaw), sc = m.model.scale;
    const fireHalf = half + 0.25;
    for (let wi = 0; wi < m.weapons.length; wi++) {
      const w = m.weapons[wi], def = w.def, range = def.range * rangeM;
      if (w.usesMax) { this._fireMissiles(m, w, n, range, dmgM, isPlayer); continue; }
      if (isPlayer && (!this.groupOn[w.group - 1] || w.reload > 0 || (def.ammo && w.ammo <= 0 && this._reload(m, w.group, true)))) { w.burst = 0; continue; }
      if (def.melee) { this._swing(m, w, n, range, dmgM, rateM, isPlayer); if (stop && m.heat >= m.maxHeat) break; continue; }
      if (def.ramp) { this._fireBeam(m, w, dt, n, range, dmgM, rateM, isPlayer); if (stop && m.heat >= m.maxHeat) break; continue; }
      let tgt = null;
      if (w.burst > 0) {
        // committed: keep the trigger down regardless of conditions
        tgt = w.tgt;
        if (!tgt || !tgt.alive) { w.burst = Math.min(w.burst, 0.15); tgt = null; }
        else {
          const dx = tgt.pos.x - m.pos.x, dz = tgt.pos.z - m.pos.z, f = dx * fx + dz * fz;
          const inCone = f > 0 && Math.abs(dx * fz - dz * fx) - tgt.radius * 0.7 <= f * halfTan && dx * dx + dz * dz < (range + tgt.radius) * (range + tgt.radius) && !inGap(tgt, f, Math.hypot(dx, dz));
          if (inCone && this._los(m, tgt)) this._aimPoint(w, def, m, tgt); // else keep last aim point (target ducked behind cover / left the cone)
        }
        if (w.cd > 0) continue;
      } else {
        if (w.cd > 0) continue;
        for (let c = 0; c < n; c++) {
          if (D[c] > range + E[c].radius) break;
          if (this._block(m, E[c], c) < 0.5) continue;
          const ch = this._hitChance(def, base, E[c], D[c], rangeM, (E[c].pos.x - m.pos.x) / D[c], (E[c].pos.z - m.pos.z) / D[c]);
          if (ch >= def.minChance) { tgt = E[c]; break; }
        }
        if (!tgt) continue;
        w.burst = def.burst[0] + this.rng() * (def.burst[1] - def.burst[0]); w.tgt = tgt;
        this._aimPoint(w, def, m, tgt);
      }
      if (w.ax === undefined) continue;
      this._reveal(m);
      const mt = m.model.mounts[w.mount], muz = def.muzzleZ;
      const lx = mt.x * sc, lz = (mt.z + muz) * sc;
      const mx = m.pos.x + lx * cs + lz * sn, mz = m.pos.z - lx * sn + lz * cs, my = (m.model.H + 0.45 + mt.y) * sc;
      let dx = w.ax - mx, dz = w.az - mz; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      // keep the line inside the weapon arc (committed fire cannot swing wider than the cone)
      const want = Math.atan2(dx, dz), da = angDiff(m.yaw, want);
      if (Math.abs(da) > fireHalf) { const a2 = m.yaw + Math.sign(da) * fireHalf; dx = Math.sin(a2); dz = Math.cos(a2); }
      else if (gapA && Math.abs(da) < gapA && !tgt) { const a2 = m.yaw + (da < 0 ? -gapA : gapA); dx = Math.sin(a2); dz = Math.cos(a2); }
      const dTgt = w.ad || range * 0.7;
      const sig = this._sigma(def, base, dTgt, rangeM);
      const sp = w.sp, pierceB = (de ? 1 : 0) + (sp === 'overpen' ? 2 : 0);
      let shotM = 1; if (sp === 'overload' && ++w.shots % 6 === 0) { shotM = 2; this.ring(mx, mz, 0.5, 2.2, 0.25, def.color); }
      const lobLife = def.lob ? Math.max(0.25, Math.min(w.ad || range * 0.7, range) / def.speed) : 0;
      const lg = def.linger ? { r: def.linger.r, dps: def.linger.dps * dmgM, life: def.linger.life, color: def.linger.color, slow: def.linger.slow, melt: def.melt, one: !!def.fire } : null;   // one: overlapping fires burn a target once, not once each
      for (let k = 0; k < def.count; k++) {
        const a = (this.rng() - 0.5) * 2 * sig; const ca = Math.cos(a), sa = Math.sin(a);
        this.fireProjectile({
          team: 'player', x: mx, z: mz, y: my, dx: dx * ca - dz * sa, dz: dx * sa + dz * ca, speed: def.speed, damage: def.dmg * dmgM * shotM,
          radius: def.hitR, life: lobLife || (def.range * rangeM / def.speed) * (def.homing ? 1.7 : 1.1) + 0.05, color: de ? 0xffd040 : def.color, kind: def.kind,
          size: def.size, homing: def.homing && tgt ? tgt : null, aoe: def.aoe || 0, pierce: (def.pierce || 0) + pierceB, src: m, chain: (def.chain || 0) + (sp === 'conduit' ? 1 : 0), chainR: (def.chainR || 9) * (sp === 'conduit' ? 1.3 : 1),
          sp, w, linger: lg, el: def,
        });
      }
      w.cd = Math.max(w.cd, -dt) + 1 / (def.rate * rateM * (w.brT > 0 ? 1.4 : 1)); w.recoil = 1;   // carry the remainder: the listed fire rate (and heat) at any frame rate
      if (isPlayer && def.ammo) { w.ammo--; w.lastShot = this.time; }
      if (isPlayer) { this._addHeat(m, def.heat); const sk = def.shake || 0; if (sk) this.shakeAmt = Math.max(this.shakeAmt, sk); }
      this._muzzle(mx, my, mz, dx, dz, def, isPlayer);
      if (isPlayer) sfx(def.sfx); else sfxAt(def.sfx, 0.5, mx, mz);
      // marks for target rings (player only)
      if (isPlayer && tgt) { let slot = null; for (const mk of this.tMarks) if (mk.e === tgt) { slot = mk; break; } if (!slot) for (const mk of this.tMarks) if (!mk.e) { slot = mk; break; } if (slot) { slot.e = tgt; slot.t = this.time; } }
      if (stop && m.heat >= m.maxHeat) break;
    }
    if (isPlayer) {
      // accuracy cue: expected hit chance of the first weapon against a typical target at 60% range
      const def0 = (m.weapons[0] || { def: WEAPONS.pulse }).def, d0 = def0.range * rangeM * 0.6;
      const tAng = (1.2 + def0.hitR * 0.5) / d0, c0 = Math.min(1, tAng / Math.max(0.001, this._sigma(def0, base, d0, rangeM)));
      this.accCue += ((c0 >= 0 ? c0 : 1) - this.accCue) * Math.min(1, dt * 6);
    }
  }
  _gunPos(m, w) { const q = w.muz || (w.muz = { x: 0, y: 0, z: 0 }), mt = m.model.mounts[w.mount], sc = m.model.scale, sn = Math.sin(m.yaw), cs = Math.cos(m.yaw), lx = mt.x * sc, lz = (mt.z + w.def.muzzleZ) * sc; q.x = m.pos.x + lx * cs + lz * sn; q.z = m.pos.z - lx * sn + lz * cs; q.y = (m.model.H + 0.45 + mt.y) * sc; return q; }
  _mark(tgt) { let slot = null; for (const mk of this.tMarks) if (mk.e === tgt) { slot = mk; break; } if (!slot) for (const mk of this.tMarks) if (!mk.e) { slot = mk; break; } if (slot) { slot.e = tgt; slot.t = this.time; } }
  // Missiles: a use launches the whole rack, one warhead after another. Your own launch when you tap their group (one rack per tap); racks sharing a group with guns,
  // and allies, wait for a target or a crowd that is worth it.
  _fireMissiles(m, w, n, range, dmgM, isPlayer) {
    const def = w.def, g = w.group - 1, solo = isPlayer && m.launchGroup(w.group);
    if (w.rip <= 0) {
      if (w.uses <= 0 || w.reload > 0 || w.cd > 0 || (solo ? !(this.launchT[g] > 0) : isPlayer && !this.groupOn[g])) return;
      const E = this._cE, D = this._cD, one = def.dmg * dmgM, full = one * def.count, rr = Math.max(def.aoe, 2.5); let best = null, bs = 0;
      for (let c = 0; c < n; c++) {
        const e = E[c]; if (D[c] > range + e.radius || this._block(m, e, c) < 0.5) continue;
        let v = Math.min(e.hp + (e.shield || 0), full); for (let o = 0; o < n; o++) if (o !== c && Math.hypot(E[o].pos.x - e.pos.x, E[o].pos.z - e.pos.z) < rr + E[o].radius) v += Math.min(E[o].hp + (E[o].shield || 0), full * 0.5);
        if (v > bs) { bs = v; best = e; }
      }
      if (!best || (!solo && !best.boss && bs < full * 0.75)) { w.cd = solo ? 0 : 0.2; return; }
      w.tgt = best; w.rip = def.count; w.cd = def.count > 1 ? 0.3 : 0.5; w.reload = def.reloadT * (isPlayer ? 1 : 3);
      if (isPlayer) { w.uses--; if (solo) this.launchT[g] = 0; this._addHeat(m, def.heat); this._mark(best); if (!w.uses) w.reload = 0; sfx('reload', 0.8); }
      { const q = this._gunPos(m, w); this.smoke(q.x, q.y, q.z, 2, 0.8, 0.6, 0xd0c8bc, 1.2, 0.4); }   // the rack opens
      this._reveal(m);
    }
    if (w.cd > 0) return;
    const q = this._gunPos(m, w), t = w.tgt, tl = t && !def.homing && t._vx !== undefined ? missileTime(Math.hypot(t.pos.x - q.x, t.pos.z - q.z), def.speed) * 0.8 : 0, a = (t && t.alive ? Math.atan2(t.pos.x + (tl ? t._vx * tl : 0) - q.x, t.pos.z + (tl ? t._vz * tl : 0) - q.z) : m.yaw) + (this.rng() - 0.5) * 2 * def.spread, dx = Math.sin(a), dz = Math.cos(a);
    this.fireProjectile({ team: 'player', x: q.x, z: q.z, y: q.y, dx, dz, speed: def.speed * (0.92 + this.rng() * 0.16), damage: def.dmg * dmgM, radius: def.hitR, life: missileTime(range * (def.homing ? 1.7 : 1.1), def.speed) + 0.1, color: def.color, kind: 'missile', size: def.size, homing: def.homing && t && t.alive ? t : null, aoe: def.aoe, src: m, sp: w.sp, w, el: def });
    w.rip--; w.cd = w.rip > 0 ? 0.06 : 0.3; w.recoil = 1; this._muzzle(q.x, q.y, q.z, dx, dz, def, isPlayer); this.smoke(q.x, q.y, q.z, def.count > 1 ? 1 : 6, 1.4, 1, 0xb8b0a4, 1.5, 0.45);
    if (isPlayer) { this.shakeAmt = Math.max(this.shakeAmt, def.shake); sfx(def.sfx, def.count > 6 ? 0.6 : 0.9); } else sfxAt(def.sfx, 0.4, q.x, q.z);
  }
  // repair bays restock missiles, about 5 s for an empty rack. Returns the share of a full restock done
  restock(m, dt) {
    let done = 0; for (const w of m.weapons) if (w.uses < w.usesMax) { w.stockT = (w.stockT || 0) + dt * w.usesMax / 5; if (w.stockT >= 1) { w.stockT = 0; w.uses++; w.reload = 0; done += 1 / w.usesMax; sfx('reload', 0.7); } }
    if (m === this.player && m.poweredDown) for (const w of m.weapons) if (!w.usesMax && w.def.ammo && w.ammo < w.def.ammo) { w.fillT = (w.fillT || 0) + dt * w.def.ammo / 2.6; const k = Math.floor(w.fillT); if (k > 0) { w.fillT -= k; w.reload = 0; w.ammo = Math.min(w.def.ammo, w.ammo + k); if (w.ammo >= w.def.ammo) sfx('reload', 0.8); } }   // magazines: a full one in 2.6 s, free
    return done;
  }
  // Shutdown takes the shield with it, unless it has its own circuit. on + full: it comes back topped up
  shieldPower(on, full) {
    const p = this.player; if (!on) { if (p.shDown || this.sys.has('shieldcircuit')) return; p.shDown = true; if (p.shieldOn && p.shieldHp > 0) { this.ring(p.pos.x, p.pos.z, 5, 1, 0.45, 0x60c0ff, 0.8); this.sparks(p.pos.x, 3, p.pos.z, 0x80d0ff, 10, 7, 0.5, 0.4); sfx('shieldbreak', 0.4); } return; }
    p.shDown = false; if (!full || !(p.shieldMax > 0) || !p.alive) return;
    p.shieldHp = p.shieldMax; p.shLock = 0; p.shWait = 0; if (!p.passiveShield) p.ab.utility.lockT = 0; p.shieldFlash = 0.6; this.ring(p.pos.x, p.pos.z, 1, 8, 0.6, 0x60c0ff, 0.9); this.motes(p.pos.x, p.pos.z, 3, 16, 0x80d0ff, 5); sfx('shield', 1.2);
  }
  // Melee: one swing hits every enemy in the cone that is close enough, measured hull to hull
  _swing(m, w, n, range, dmgM, rateM, isPlayer) {
    if (w.cd > 0) return; const def = w.def, E = this._cE, D = this._cD, M = def.melee, list = []; let near = null;
    for (let c = 0; c < n; c++) { const e = E[c]; if (D[c] - e.radius - m.radius > range) continue; if (!near) near = e; list.push(e); }
    if (!near) return;
    this._reveal(m); w.cd = 1 / (def.rate * rateM * (w.brT > 0 ? 1.4 : 1)); w.recoil = 1; w.side = -(w.side || 1); const q = this._gunPos(m, w), p = { kind: 'melee', team: 'player', src: m, x: q.x, z: q.z, dx: Math.sin(m.yaw), dz: Math.cos(m.yaw), el: def, sp: w.sp, w };
    for (const e of list) {
      this._hitEnemy(e, def.dmg * dmgM, p); const dx = e.pos.x - m.pos.x, dz = e.pos.z - m.pos.z, d = Math.hypot(dx, dz) || 1, res = e.boss || e.def.static || e.radius > 2.2 ? 0.2 : 1;
      if (M.knock && !e.boss && !e.def.static) this._knock.push({ e, vx: dx / d * M.knock * res, vz: dz / d * M.knock * res }); if (M.stun && e.applyStatus) e.applyStatus('stun', M.stun * res);
      this._impact(e.pos.x - dx / d * e.radius, 2.2, e.pos.z - dz / d * e.radius, def.color, 'mech', false);
    }
    const R = m.radius + range, a0 = m.yaw; if (this.dungeon.damageArea) this.dungeon.damageArea(m.pos.x + Math.sin(a0) * R * 0.6, m.pos.z + Math.cos(a0) * R * 0.6, R * 0.5, def.dmg * dmgM);
    const heavy = M.stun > 0, ns = heavy ? 16 : 11; for (let l = 0; l < (heavy ? 1 : 3); l++) for (let i = 0; i < ns; i++) { const u = i / (ns - 1), a = a0 + (u - 0.5) * 1.3 * w.side, r = R * (0.72 + 0.28 * Math.sin(u * Math.PI)) - l * 0.7, x = m.pos.x + Math.sin(a) * r, z = m.pos.z + Math.cos(a) * r; this.addParts.emit(x, 2.4 - l * 0.5 + (u - 0.5) * 0.8, z, Math.cos(a) * 5 * w.side, 0, -Math.sin(a) * 5 * w.side, 0.1 + u * 0.12, (heavy ? 1.3 : 0.6) * (0.5 + u), 0.05, i % 3 ? def.color : 0xffffff, 0.9); }
    if (heavy) { this.ring(m.pos.x + Math.sin(a0) * R * 0.7, m.pos.z + Math.cos(a0) * R * 0.7, 0.5, 4, 0.3, def.color, 0.7); this.smoke(near.pos.x, 0.6, near.pos.z, 3, 1.6, 1, 0x8a7a68, 1, 0.4); }
    if (isPlayer) { this._addHeat(m, def.heat); this._mark(near); if (def.shake) this.shakeAmt = Math.max(this.shakeAmt, def.shake); sfx(def.sfx); } else sfxAt(def.sfx, 0.5, m.pos.x, m.pos.z);
  }
  // Held beam: stays on its target while it is in the cone, in range and in sight. n = candidates gathered by _fireWeapons (nearest first).
  _fireBeam(m, w, dt, n, range, dmgM, rateM, isPlayer) {
    const def = w.def, E = this._cE, D = this._cD, R = def.ramp; let tgt = null, bl = 1;
    for (let c = 0; c < n; c++) {
      if (D[c] > range + E[c].radius || (tgt && E[c] !== w.tgt)) continue;
      const b = this._block(m, E[c], c); if (b < 0.5) continue;
      tgt = E[c]; bl = b; if (tgt === w.tgt) break;
    }
    if (!tgt) return;
    if (tgt !== w.tgt) { w.tgt = tgt; w.hold = 0; }
    w.bOn = true; w.hold = Math.min(R.t, (w.hold || 0) + dt); this._reveal(m);
    const k = w.hold / R.t, q = w.muz || (w.muz = { x: 0, y: 0, z: 0 }), mt = m.model.mounts[w.mount], sc = m.model.scale, sn = Math.sin(m.yaw), cs = Math.cos(m.yaw), lx = mt.x * sc, lz = (mt.z + def.muzzleZ) * sc;
    q.x = m.pos.x + lx * cs + lz * sn; q.z = m.pos.z - lx * sn + lz * cs; q.y = (m.model.H + 0.45 + mt.y) * sc;
    if (isPlayer) { let slot = null; for (const mk of this.tMarks) if (mk.e === tgt) { slot = mk; break; } if (!slot) for (const mk of this.tMarks) if (!mk.e) { slot = mk; break; } if (slot) { slot.e = tgt; slot.t = this.time; } }
    w.recoil = 0.2 + 0.25 * k;
    if (w.cd > 0) return;
    w.cd = Math.max(w.cd, -dt) + 1 / (def.rate * rateM * (w.brT > 0 ? 1.4 : 1));   // carry the remainder: same damage at any frame rate
    let dx = tgt.pos.x - q.x, dz = tgt.pos.z - q.z; const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    let dmg = def.dmg * def.count * dmgM * (1 + (R.dmg - 1) * k); if (w.sp === 'overload' && ++w.shots % 6 === 0) dmg *= 2;
    const el = w.el || (w.el = { melt: 0 }); el.melt = def.melt * (1 + (R.melt - 1) * k);
    const p = { kind: 'beam', team: 'player', src: m, x: q.x, z: q.z, dx, dz, el, sp: w.sp, w }, dun = this.dungeon;
    const sb = this._sb; sb.mult = 1; sb.partialId = -1; sb.propId = -1; sb.propDestructible = false; if (dun.shotBlock) dun.shotBlock(m.pos.x, m.pos.z, tgt.pos.x, tgt.pos.z, sb);
    if (sb.propDestructible && sb.propId >= 0 && dun.damageProp) dun.damageProp(sb.propId, dmg);
    w.wall = sb.mult <= 0;   // breakable cover in the way: burn through it first
    if (!w.wall && sb.veil && this.rng() < 0.5) { w.wall = true; w.wx = sb.vx; w.wz = sb.vz; this._veilHit(sb.veil, sb.vx, 3, sb.vz); }
    else if (w.wall) { w.wx = sb.x; w.wz = sb.z; w.hold = 0; }
    else {
      this._hitEnemy(tgt, dmg * Math.min(1, bl), p);
      if (w.sp === 'overpen' || def.pierce) { let left = (w.sp === 'overpen' ? 2 : 0) + (def.pierce || 0); for (const e of this.enemies) { if (!left) break; if (!e.alive || e === tgt) continue; const ex = e.pos.x - q.x, ez = e.pos.z - q.z, f = ex * dx + ez * dz; if (f > 0 && f < range + e.radius && Math.abs(ex * dz - ez * dx) < e.radius + def.hitR && this._los(m, e)) { this._hitEnemy(e, dmg, p); left--; } } }
    }
    if (isPlayer) this._addHeat(m, def.heat);
    if ((w.sndT || 0) <= this.time) { w.sndT = this.time + 0.2; const s = k > 0.7 ? 'beamhot' : 'beam'; if (isPlayer) sfx(s, 0.75 + 0.35 * k); else sfxAt(s, 0.5, q.x, q.z); }
  }
  _beamFx(m, dt) {
    for (const w of m.weapons) {
      if (!w.def.ramp) continue;
      const g = w.beam;
      if (!w.bOn || !m.alive || !w.tgt || !w.tgt.alive) { w.bOn = false; if (g) g.visible = false; w.lostT = (w.lostT || 0) + dt; if (w.lostT > 0.35 || (w.tgt && !w.tgt.alive)) { w.hold = 0; w.tgt = null; } continue; }   // a blink of lost sight is forgiven
      w.bOn = false; w.lostT = 0;
      const k = (w.hold || 0) / w.def.ramp.t, B = w.beam || (w.beam = this._makeBeam(w.def.color)), e = w.tgt, q = w.muz, R = () => this.rng() - 0.5;
      const ty = w.wall ? q.y : Math.min(q.y + 1, Math.max(1.4, (e.hgt || 3) * 0.55)); let tx = w.wall ? w.wx : e.pos.x, tz = w.wall ? w.wz : e.pos.z; const dl = Math.hypot(tx - q.x, tz - q.z) || 1;
      if (!w.wall) { const cut = Math.min(dl * 0.5, e.radius * 0.6); tx -= (tx - q.x) / dl * cut; tz -= (tz - q.z) / dl * cut; }   // ends on the hull, not in its middle
      const len = Math.hypot(tx - q.x, ty - q.y, tz - q.z), fl = 1 + 0.12 * Math.sin(this.time * 70) + R() * 0.12, gw = (0.2 + 0.5 * k) * fl;
      B.visible = true; B.position.set(q.x, q.y, q.z); B.lookAt(tx, ty, tz); B.userData.glow.scale.set(gw, gw, len); B.userData.core.scale.set(gw * (0.28 + 0.2 * k), gw * (0.28 + 0.2 * k), len); B.userData.glow.material.opacity = 0.4 + 0.3 * k;
      w.fxT = (w.fxT || 0) - dt; if (w.fxT > 0) continue; w.fxT = 0.05;
      const ap = this.addParts, c = w.def.color; ap.emit(q.x, q.y, q.z, 0, 0, 0, 0.08, 1 + 1.2 * k, 0.5, c, 1); ap.emit(tx, ty, tz, 0, 0, 0, 0.1, 1.6 + 2.4 * k, 0.6, c, 1);
      for (let i = 0, n = 1 + Math.round(k * 3); i < n; i++) ap.emit(tx, ty, tz, R() * 14, 2 + this.rng() * 6, R() * 14, 0.2 + this.rng() * 0.3, 0.3, 0.05, k > 0.6 ? 0xffe0a0 : c, 1, 18, 1.5);
      if (k > 0.5 && this.rng() < 0.4) this.smoke(tx, ty, tz, 1, 0.8, 0.6, 0x5a5048, 1, 0.3);
      if (m === this.player) { fxLight(tx, ty, tz, 9 + 9 * k, c, 0.7 + 1.1 * k, 0.12); if (k > 0.6) this.shakeAmt = Math.max(this.shakeAmt, 0.05 * k); }
    }
  }
  _makeBeam(color) {
    const geo = PROJ_GEO.beam || (PROJ_GEO.beam = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5)), g = new THREE.Group();
    const mk = (c, o) => { const x = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false })); x.frustumCulled = false; g.add(x); return x; };
    g.userData.glow = mk(color, 0.5); g.userData.core = mk(0xfff0d8, 1); this.root.add(g); return g;
  }
  _muzzle(x, y, z, dx, dz, def, isP) {
    const ap = this.addParts, s = Math.max(0.8, def.size), hv = def.cd > 0.8 || def.kind === 'rail' || def.kind === 'shell' || def.rate < 1.5;
    ap.emit(x + dx * 0.5, y, z + dz * 0.5, dx * 3, 0, dz * 3, 0.075, (hv ? 3.4 : 1.9) * s, 0.7, def.color, 1);
    for (let i = 0, n = hv ? 7 : 2; i < n; i++) { const v = (hv ? 20 : 14) * (0.5 + this.rng()), a = (this.rng() - 0.5) * 0.7, c = Math.cos(a), q = Math.sin(a); ap.emit(x, y, z, (dx * c - dz * q) * v, (this.rng() - 0.3) * 4, (dx * q + dz * c) * v, 0.1 + this.rng() * 0.14, 0.26, 0.05, def.color, 1, 6, 2); }
    if (hv && isP) this.smoke(x + dx, y, z + dz, 2, 0.9, 0.6, 0x8a8074, 1, 0.3);
    if (isP) fxLight(x + dx * 2, y, z + dz * 2, hv ? 20 : 13, def.color, hv ? 1.8 : 0.75, hv ? 0.2 : 0.09);
  }
  // set the weapon's aim point from its target (lead prediction is only ~70% effective)
  _aimPoint(w, def, m, tgt) {
    const dx = tgt.pos.x - m.pos.x, dz = tgt.pos.z - m.pos.z, d = Math.hypot(dx, dz);
    let ax = tgt.pos.x, az = tgt.pos.z;
    if (!def.homing && tgt._vx !== undefined) { const tf = Math.min(1, d / def.speed) * 0.7; ax += tgt._vx * tf; az += tgt._vz * tf; }
    w.ax = ax; w.az = az; w.ad = d;
  }

  // ------------------------------------------------------------------ toggle systems
  _addHeat(m, h) { if (m !== this.player || h <= 0 || m.overheated) return; m.heat = Math.min(m.maxHeat * (m.burns ? 2 : 1.25), m.heat + h * (m.odActive ? 0.5 : 1) * (m.ferActive ? Math.max(0.4, 1 - (1 - ABILITIES.rampage.heatMult) * m.upow) : 1) * (m.deActive ? 0 : 1)); }
  _reveal(m) { const U = m.ab.utility; if (U.on && U.def.reveal) m.revealT = U.def.reveal; }
  _reactive(m, dmg) { // Reactive Plating: throw hull damage back at nearby enemies
    this.ring(m.pos.x, m.pos.z, 1, 7, 0.35, 0xffa040);
    for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) < 7 + e.radius) e.takeDamage(dmg, { team: 'player' });
  }
  _shieldBreak(m) {
    if (m.st.sp.overcharge) { this.ring(m.pos.x, m.pos.z, 1, 10, 0.5, 0x80d0ff); for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - m.pos.x, e.pos.z - m.pos.z) < 10 + e.radius) e.takeDamage(m.st.sp.overcharge, { team: 'player' }); }
    if (m.passiveShield) { m.shLock = SHIELD_LOCK; m.shieldOn = false; } else { const U = m.ab.utility; U.on = false; U.lockT = U.def.lock || SHIELD_LOCK; m.shieldOn = false; }
    this.ring(m.pos.x, m.pos.z, 1, 6, 0.4, 0xff6060); this.sparks(m.pos.x, 3, m.pos.z, 0x80d0ff, 14, 9, 0.5, 0.5); sfxAt('shieldbreak', 1, m.pos.x, m.pos.z);
  }
  _lockAll(m, t) {
    for (const slot of ['utility', 'ultimate']) {
      const a = m.ab[slot]; if (a.def.id === 'shield' && m === this.player && this.sys.has('shieldcircuit')) continue;
      if (a.on) { this._setAb(m, slot, false); a.lockT = Math.max(a.lockT, t); }
    }
  }
  _toggle(m, slot) {
    const a = m.ab[slot]; if (!m.alive || a.def.id === 'none') return false;
    if (a.on) { this._setAb(m, slot, false); return true; }
    const isP = m === this.player, id = a.def.id;
    if (a.lockT > 0 || (isP && m.overheated)) { if (isP) sfx('ui', 0.3); return false; }
    if (slot === 'ultimate' && a.charge < 0.3) return false;
    if (id === 'shield' && m.shieldHp <= 0) return false;
    if (id === 'targetLock' && !this._pickMark(m, a.def)) { if (isP) sfx('ui', 0.3); return false; }
    this._setAb(m, slot, true); return true;
  }
  _setAb(m, slot, on) {
    const a = m.ab[slot], id = a.def.id, isP = m === this.player;
    if (a.on === on) return;
    a.on = on; a.t = 0;
    if (id === 'pounce' && on) { this._startLeap(m, a.def); sfxAt('dash', 1, m.pos.x, m.pos.z); this._reveal(m); }
    if (id === 'charge' && on) { m.leap = { t: 0, dur: a.def.maxT, ram: a.def, hit: new Set() }; sfxAt('dash', 1, m.pos.x, m.pos.z); this._reveal(m); }
    if (id === 'blink' && on) this._blink(m, a.def);
    if (id === 'targetLock') m.mark = on ? this._pickMark(m, a.def) : null; if (!on && a.def.ambush) m.ambT = 3;
    if (!on && a.def.exit && m.alive) { const w = id === 'gravityWell', x = w ? m.wx : m.pos.x, z = w ? m.wz : m.pos.z, R = w ? a.def.radius * 0.8 : 9; this.aoe(x, z, R, a.def.exit * (isP ? this.mods.dmgMult : 0.6), 'player', m); this.ragRing(x, z, 1, R, 0.5, m.chassis.accent, 1); this.explosionFx(x, z, R * 0.5, m.chassis.accent); sfxAt('boomM', 0.9, x, z); }
    if (id === 'jumpJets' && on) { this._startLeap(m, a.def); if (isP) this._addHeat(m, a.def.heat); sfxAt('launch', 0.8, m.pos.x, m.pos.z); this.smoke(m.pos.x, 0.6, m.pos.z, 8, 3, 1.4, 0xb8a890, 1, 0.5); }
    if (id === 'scan') m.scanT = 0; if (id === 'smoke' && on) { const f = a.def.radius / 3; m.smX = m.pos.x + Math.sin(m.yaw) * f; m.smZ = m.pos.z + Math.cos(m.yaw) * f; }   // two thirds ahead, one third behind
     if (id === 'sentry') { if (on) { if (a.def.twin) { this._deploySentry(m, a.def, -1); this._deploySentry(m, a.def, 1); } else this._deploySentry(m, a.def); } else if (m.sentry) { for (const s of this.sentries || []) if (s.m === m) s.t = 0; m.sentry = null; } }
    if (TIMED.has(id)) { if (on) a.used = 0; else if (a.free) { a.free = false; a.lockT = Math.max(a.lockT, 0.2); } else if (a.max > 1) { a.have = Math.max(0, a.have - 1); if (!(a.rT > 0)) a.rT = a.def.lock; a.lockT = Math.max(a.lockT, a.have > 0 ? 0.25 : a.rT); } else a.lockT = Math.max(a.lockT, a.def.lock); }   // full recharge even when ended early, so it cannot be tapped on and off
    if (id === 'cloak') { if (on) a.used = 0; else a.lockT = Math.max(a.lockT, (a.def.lock || 5) * Math.min(1, (a.used || 0) / (a.def.maxT || 3))); }   // short duration cap; recharge scales with time used
    const px = m.pos.x, pz = m.pos.z;
    if (on) {
      switch (id) {
        case 'shield': sfx('shield', 0.8); this.ring(px, pz, 1, 5, 0.4, 0x60c8ff); break;
        case 'cloak': sfx('cloak', 0.8); this.sparks(px, 2, pz, 0xd0a8ff, 10, 6, 0.5);
          if (isP) { this._cloakGroups = this.groupOn.slice(); this.groupOn.fill(false); }   // cloaking powers every weapon group down so it is not instantly revealed
          break;
        case 'dash': sfx('dash', 0.8); this.sparks(px, 1, pz, m.chassis.accent, 8, 8, 0.3); break;
        case 'emberTrail': sfx('dash', 0.8); this.ring(px, pz, 1, 5, 0.4, 0xff7a28); m.trX = 1e9; break;
        case 'brace': sfx('step', 1); this.ring(px, pz, 1, 6, 0.4, m.chassis.accent); this.smoke(px, 0.5, pz, 8, 3, 1.2, 0x9a8468, 1, 0.45); this.shakeAmt = Math.max(this.shakeAmt, isP ? 0.4 : 0); break;
        case 'targetLock': if (isP) sfx('ui', 0.9); break;
        case 'scan': sfx('shield', 0.7); break;
        case 'smoke': sfxAt('vent', 1, px, pz); for (let i = 0; i < 40; i++) { const q = i * 2.4, r = a.def.radius * Math.sqrt(i / 40), vx = m.smX - px + Math.sin(q) * r, vz = m.smZ - pz + Math.cos(q) * r; this.smokeParts.emit(px, 1.5, pz, vx * 2, 1, vz * 2, 1.7, 1.5, 6.5, 0xa89c8c, 0.6, 0, 2); if (a.def.chaff) this.addParts.emit(px, 3, pz, vx * 2, 5 + this.rng() * 5, vz * 2, 1.3, 0.34, 0.2, i & 1 ? 0xffffff : 0xb8d4e8, 1, 6, 2); } break;
        case 'sentry': sfxAt('hcannon', 0.5, px, pz); break;
        case 'repair': sfx('heal', 0.7); this.ring(px, pz, 1, a.def.radius, 0.6, 0x60ff90); break;
        case 'orbitalStrike': this._orbitalSalvo(Math.max(1, Math.round(a.def.strikes * (0.75 + 0.25 * m.upow)))); a.t = 1.8; sfx('ultimate', 1); break;
        case 'deadeye': sfx('ultimate', 1); this.ring(px, pz, 1, 7, 0.5, 0xffd040); break;
        case 'overdrive': sfx('ultimate', 1); this.ring(px, pz, 1, 7, 0.5, 0xff7030); break;
        case 'sanctuary': sfx('ultimate', 1); this._makeZone(); break;
        case 'staticVeil': sfx('shield', 0.8); this.ragRing(px, pz, 1, 6, 0.4, 0x9ff6ff); m.vT = 0; break;
        case 'phaseShift': sfx('cloak', 0.8); this.sparks(px, 2, pz, 0xb070ff, 14, 6, 0.6); this.ragRing(px, pz, 1, 5, 0.5, 0xb070ff); break;
        case 'gravityWell': {
          const e = this._cluster(m, 30); let cx, cz;
          if (e) { cx = e.pos.x; cz = e.pos.z; } else { cx = px + Math.sin(m.yaw) * 11; cz = pz + Math.cos(m.yaw) * 11; }
          m.wx = cx; m.wz = cz; m.vT = 0; if (!m.wellMesh) m.wellMesh = this._makeWellMesh(); m.wellMesh.visible = true;
          sfx('shield', 0.8); this.ragRing(cx, cz, 1, a.def.radius, 0.6, 0xc060ff, 1); break;
        }
        case 'tempest': sfx('ultimate', 1); this.ragRing(px, pz, 1, 14, 0.6, 0x9ff6ff); this.ragRing(px, pz, 1, 9, 0.4, 0xffffff); a.t = 0; break;
        case 'eclipse': sfx('ultimate', 1); this.ragRing(px, pz, 1, ABILITIES.eclipse.radius * this._uRad(m), 0.8, 0xb070ff, 1); this._eclT = 0; break;
        case 'supernova': this.nova = { t: a.def.delay, dmg: (a.def.dmg0 + a.def.dmg1 * a.charge) * m.upow, tick: 0 }; sfx('ultimate', 1); break;
        case 'rampage': sfx('ultimate', 1); this.ring(px, pz, 1, 9, 0.6, 0xff4030, 1); this.ring(px, pz, 1, 6, 0.45, 0x80ff40, 0.9); this.sparks(px, 2, pz, 0x80ff40, 16, 9, 0.6); a.ext = 0; a.t = 0.3; break;
      }
    } else {
      if (id === 'sanctuary' && this.zone) this.zone.t = Math.min(this.zone.t, 1);
      if (id === 'gravityWell' && m.wellMesh) m.wellMesh.visible = false;
      if (id === 'supernova') this.nova = null;
      if (id === 'cloak' && isP && this._cloakGroups) { for (let g = 0; g < this.groupOn.length; g++) if (this._cloakGroups[g]) this.groupOn[g] = true; this._cloakGroups = null; }   // weapons come back online
      if (id === 'cloak' || id === 'phaseShift' || id === 'shield' || id === 'dash') sfx('ui', 0.3);
    }
  }
  // per-frame: lock timers, derived flags, upkeep heat, regen, repair field, ult drain
  _tickSystems(m, dt, isP) {
    const U = m.ab.utility, L = m.ab.ultimate;
    for (const a of [U, L]) if (a.lockT > 0) { a.lockT -= dt * (a.def.id === 'shield' ? 1 : (m.mods && m.mods.cdrMult) || 1); if (a.lockT <= 0) { a.lockT = 0; if (a.def.id === 'shield' && m.shieldHp <= 0) m.shieldHp = m.shieldMax * 0.25; } }
    if (U.max > 1 && U.rT > 0) { U.rT -= dt * ((m.mods && m.mods.cdrMult) || 1); if (U.rT <= 0) { U.have++; U.rT = U.have < U.max ? U.def.lock : 0; } }   // spare uses come back one at a time
    if (m.ambT > 0) m.ambT -= dt;
    if (U.on && U.def.mend) for (const o of [this.player, ...this.allies]) if (o === m || (o.alive && Math.hypot(o.pos.x - m.pos.x, o.pos.z - m.pos.z) < U.def.radius)) o.mendArmor(U.def.mend * dt);
    if (U.on && U.def.dps && (U.def.id === 'smoke' || U.def.id === 'regrow') && (m.auT = (m.auT || 0) - dt) <= 0) { m.auT = 0.5; const s = U.def.id === 'smoke', x = s ? m.smX : m.pos.x, z = s ? m.smZ : m.pos.z; for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - x, e.pos.z - z) < U.def.radius + e.radius) this._hitEnemy(e, U.def.dps * 0.5 * (isP ? this.mods.dmgMult : 0.6), { src: m }); if (!s) this.ring(x, z, 1, U.def.radius, 0.45, 0xa8ff40, 0.5); }
    m.revealT = Math.max(0, m.revealT - dt);
    const uid = U.def.id;
    m.shieldOn = U.on && uid === 'shield' && !m.shDown;
    m.invisible = U.on && ((uid === 'cloak' && m.revealT <= 0) || uid === 'phaseShift' || (uid === 'smoke' && (m.revealT <= 0 || U.def.chaff) && (m.pos.x - m.smX) ** 2 + (m.pos.z - m.smZ) ** 2 < U.def.radius ** 2));
    if (U.on && uid === 'smoke' && this.rng() < dt * 42) { const q = this.rng() * TAU, r = U.def.radius * Math.sqrt(this.rng()); this.smokeParts.emit(m.smX + Math.sin(q) * r, 0.8 + this.rng() * 2, m.smZ + Math.cos(q) * r, (this.rng() - 0.5) * 1.5, 0.5, (this.rng() - 0.5) * 1.5, 1.5, 3, 6.5, 0xa89c8c, 0.52, 0, 0.6); if (U.def.chaff) for (let i = 0; i < 2; i++) { const a = this.rng() * TAU, k = U.def.radius * Math.sqrt(this.rng()); this.addParts.emit(m.smX + Math.sin(a) * k, 2.5 + this.rng() * 3, m.smZ + Math.cos(a) * k, (this.rng() - 0.5) * 2, -0.6, (this.rng() - 0.5) * 2, 0.35 + this.rng() * 0.5, 0.4, 0.05, this.rng() < 0.5 ? 0xffffff : 0xb8d4e8, 1); } }
    if (U.on && uid === 'scan') this._scan(m, dt, U.def);
    if (U.on && U.def.maxT) { U.used = (U.used || 0) + dt; if (U.used >= U.def.maxT) this._setAb(m, 'utility', false); }
    m.boosting = U.on && (uid === 'dash' || uid === 'emberTrail');
    if (U.on && uid === 'emberTrail' && Math.hypot(m.pos.x - (m.trX || 0), m.pos.z - (m.trZ || 0)) > 2.2) { m.trX = m.pos.x; m.trZ = m.pos.z; this._pool(m.pos.x, m.pos.z, U.def.linger); }
    if (m.mark) this._tickMark(m, dt);
    if (m.tmpShield > 0) m.tmpShield = Math.max(0, m.tmpShield - m.maxHp * 0.012 * dt);
    const veil = U.on && uid === 'staticVeil' ? U.def.regenMul : 1; if (m.shWait > 0) m.shWait -= dt * veil;   // Static Veil settles the shield faster too
    if (m.passiveShield) {
      if (m.shLock > 0) { m.shLock -= dt; if (m.shLock <= 0) { m.shLock = 0; m.shieldHp = m.shieldMax * 0.25; } }
      m.shieldOn = m.shLock <= 0 && !m.shDown;
      if (m.shieldOn) { if (!(m.shWait > 0)) m.shieldHp = Math.min(m.shieldMax, m.shieldHp + m.st.sh.regen * dt * veil); if (isP) this._addHeat(m, m.st.sh.heat * dt); }
    } else if (m.shieldOn && !(m.shWait > 0)) m.shieldHp = Math.min(m.shieldMax, m.shieldHp + m.shieldMax * U.def.regen * dt);
    if (U.on && uid === 'regrow' && m.alive && m.hp < m.maxHp) {
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * U.def.heal * dt);
      if (this.rng() < dt * 26) this.addParts.emit(m.pos.x + (this.rng() - 0.5) * 2.4, 1 + this.rng() * 3, m.pos.z + (this.rng() - 0.5) * 2.4, 0, 1.6, 0, 0.6, 0.5, 0.1, 0xff9a80, 0.8);
    }
    if (isP) {
      if (U.on && U.def.upkeep > 0) this._addHeat(m, U.def.upkeep * dt);
    }
    if (U.on && uid === 'repair') {
      m.fieldT -= dt;
      const R = U.def.radius, r2 = R * R, rate = U.def.rate * dt;
      for (const o of [this.player, ...this.allies]) {
        if (!o.alive) continue; const dx = o.pos.x - m.pos.x, dz = o.pos.z - m.pos.z;
        if (dx * dx + dz * dz <= r2 && o.tmpShield < o.maxHp * (U.def.cap || 0.25)) { o.tmpShield = Math.min(o.maxHp * (U.def.cap || 0.25), o.tmpShield + o.maxHp * rate); if (this.rng() < dt * 6) this.addParts.emit(o.pos.x + (this.rng() - 0.5) * 3, 0.5, o.pos.z + (this.rng() - 0.5) * 3, 0, 4, 0, 0.6, 0.6, 0.1, 0x60ff90, 0.9); }
      }
      if (m.fieldT <= 0) { m.fieldT = 1.2; this.ring(m.pos.x, m.pos.z, 1, R, 0.9, 0x60ff90, 0.45); }
    }
    m.phased = U.on && uid === 'phaseShift'; m.eclActive = L.on && L.def.id === 'eclipse';
    if (m.phased) m.invuln = Math.max(m.invuln, 0.12);
    if (U.on && uid === 'staticVeil') this._staticVeil(m, U, dt, isP);
    if (U.on && uid === 'gravityWell') this._gravityWell(m, U, dt, isP);
    if (isP && L.on) {
      L.charge -= L.def.drain * dt / this._uDur(m);
      if (L.charge <= 0) { L.charge = 0; this._setAb(m, 'ultimate', false); }
    }
    if (isP) L.ready = !L.on && L.charge >= 0.3 && m.alive && L.lockT <= 0 && !m.overheated;
  }
  _enemyVisible(e) { return e.alive && e._clr !== false; }
  _orbitalSalvo(count) {
    const p = this.player, dm = this.mods.dmgMult * p.upow, def = ABILITIES.orbitalStrike;
    let best = null, bn = -1;
    for (const e of this.enemies) { if (!e.alive) continue; let n = 0; for (const o of this.enemies) if (o.alive && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 9) n += 1 + (o.boss ? 3 : 0) + (o.maxHp > 300 ? 1 : 0); if (n > bn) { bn = n; best = e; } }
    let cx, cz;
    if (best) { cx = best.pos.x; cz = best.pos.z; } else { cx = p.pos.x + Math.sin(p.yaw) * 14; cz = p.pos.z + Math.cos(p.yaw) * 14; }
    let ux = cx - p.pos.x, uz = cz - p.pos.z; const ul = Math.hypot(ux, uz) || 1; ux /= ul; uz /= ul;
    for (let i = 0; i < count; i++) {
      const off = count > 1 ? (i - (count - 1) / 2) * 4.5 : 0, jit = (this.rng() - 0.5) * 3;
      this.orbital.push({ x: cx + ux * off - uz * jit, z: cz + uz * off + ux * jit, t: 0.9 + i * 0.28, dmg: def.dmg * dm, warned: false });
    }
  }
  // mutant super: red-green steam aura + stomping shockwave pulses (cheap: one aoe + one ring per pulse)
  _rampageTick(p, L, dt) {
    const def = L.def, y = 1 + this.rng() * 3 * p.model.scale;
    if (this.rng() < dt * 40) { const a = this.rng() * TAU, r = p.radius * (0.6 + this.rng() * 0.8); this.addParts.emit(p.pos.x + Math.cos(a) * r, y, p.pos.z + Math.sin(a) * r, Math.cos(a) * 2, 3.5, Math.sin(a) * 2, 0.7, 0.9, 0.1, this.rng() < 0.5 ? 0xff4030 : 0x80ff40, 0.85); }
    if (this.rng() < dt * 8) this.smoke(p.pos.x, 3, p.pos.z, 1, 2.5, 1.2, this.rng() < 0.5 ? 0xff7050 : 0xa0ff70, 2.5, 0.35);
    L.t -= dt; if (L.t > 0) return;
    L.t = def.interval;
    const R = def.radius * this._uRad(p), dm = this.mods.dmgMult * p.upow;
    this.ring(p.pos.x, p.pos.z, 1, R, 0.45, 0xff5030, 0.9); this.ring(p.pos.x, p.pos.z, 0.5, R * 0.6, 0.35, 0x80ff40, 0.7);
    for (const e of this.enemies) {
      if (!e.alive) continue; const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < R + e.radius) {
        this._hitEnemy(e, def.dmg * dm, { src: p });
        const resist = (e.boss || e.def.static || (e.kind === 'heavy' || e.mech)) ? 0.25 : 1, f = (16 + 10 * (1 - Math.min(1, d / R))) * resist;
        const nx = d > 0.01 ? dx / d : Math.sin(p.yaw), nz = d > 0.01 ? dz / d : Math.cos(p.yaw);
        this._knock.push({ e, vx: nx * f, vz: nz * f }); if (e.applyStatus) e.applyStatus('stun', 0.25 * resist);
      }
    }
    this.shakeAmt = Math.max(this.shakeAmt, 0.45); sfx('explode', 0.45);
  }
  _makeZone() {
    const p = this.player, def = ABILITIES.sanctuary, zr = def.radius * this._uRad(p);
    const g = new THREE.Group();
    const disk = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x40ff90, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false }));
    const edge = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xaaffd0, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    g.add(disk, edge); g.position.set(p.pos.x, 0.16, p.pos.z); g.scale.set(zr, 1, zr); this.root.add(g);
    if (this.zone) this.zone.t = 0;
    this.zone = { x: p.pos.x, z: p.pos.z, r: zr, pow: p.upow, t: 1e9, tick: 0, mesh: g, edge };
  }

  _updateAbilities(dt) {
    const p = this.player;
    // orbital strike: repeat strikes while the ultimate is on
    this._updateStrikes(dt);
    const L = p.ab.ultimate;
    if (L.on && L.def.id === 'orbitalStrike') { L.t -= dt; if (L.t <= 0) { L.t = 1.8; this._orbitalSalvo(1); } }
    if (L.on && L.def.id === 'rampage' && p.alive) this._rampageTick(p, L, dt);
    // orbital strikes
    if (this.orbital.length) {
      for (let i = this.orbital.length - 1; i >= 0; i--) {
        const s = this.orbital[i]; s.t -= dt;
        if (!s.warned) { s.warned = true; this.ragRing(s.x, s.z, 7, 1.5, Math.max(0.2, s.t), 0xff4040, 0.9); }
        if (s.t <= 0) {
          this.column(s.x, s.z, 3, 0.6, 0xffe0a0); this.column(s.x, s.z, 1.4, 0.45, 0xffffff);
          this.explosionFx(s.x, s.z, 7, 0xffa040); this.aoe(s.x, s.z, 7, s.dmg, 'player', p);
          this.shakeAmt = Math.max(this.shakeAmt, 1.3); sfx('explode', 1); this.orbital.splice(i, 1);
        }
      }
    }
    // sanctuary zone
    const z = this.zone;
    if (z) {
      z.t -= dt; z.tick -= dt; const pulse = 1 + Math.sin(this.time * 4) * 0.02; z.mesh.scale.set(z.r * pulse, 1, z.r * pulse);
      if (z.t < 1) { z.mesh.children[0].material.opacity = 0.18 * Math.max(0, z.t); z.edge.material.opacity = 0.8 * Math.max(0, z.t); }
      if (this.rng() < 0.6) { const a = this.rng() * TAU, r = Math.sqrt(this.rng()) * z.r; this.addParts.emit(z.x + Math.cos(a) * r, 0.3, z.z + Math.sin(a) * r, 0, 3.5, 0, 0.9, 0.7, 0.1, 0x80ffb0, 0.8); }
      for (const o of [this.player, ...this.allies]) { o.inZone = o.alive && Math.hypot(o.pos.x - z.x, o.pos.z - z.z) < z.r; }
      if (z.tick <= 0) {
        z.tick = 0.25;
        for (const o of [this.player, ...this.allies]) if (o.inZone) o.tmpShield = Math.min(o.maxHp * 0.35, o.tmpShield + o.maxHp * 0.06 * 0.25 * z.pow);
        for (const e of this.enemies) if (e.alive && Math.hypot(e.pos.x - z.x, e.pos.z - z.z) < z.r + e.radius && e.applyStatus) e.applyStatus('slow', 0.6);
      }
      if (z.t <= 0) { this.root.remove(z.mesh); z.mesh.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.zone = null; for (const o of [this.player, ...this.allies]) o.inZone = false; }
    }
  }

  // ------------------------------------------------------------------ enemies
  _updateEnemies(dt) {
    const ctx = this.ctx, ev = this.events, en = this.enemies;
    for (let i = en.length - 1; i >= 0; i--) {
      const e = en[i];
      if (e._px !== undefined && dt > 0) { const k = Math.min(1, dt * 8); e._vx += ((e.pos.x - e._px) / dt - e._vx) * k; e._vz += ((e.pos.z - e._pz) / dt - e._vz) * k; } else { e._vx = 0; e._vz = 0; }
      e._px = e.pos.x; e._pz = e.pos.z;
      try { e.update(dt, ctx); } catch (err) { if (this._errCount++ < 5) console.error('enemy update error', e.kind, err); }
      if (e.champ) champUpdate(this, e, dt);
      if (e.alive && (e.boss || e.kind === 'heavy')) { e._stp = (e._stp || 0) + Math.hypot(e.pos.x - e._px, e.pos.z - e._pz); if (e._stp > 7) { e._stp -= 7; sfxAt('step', e.boss ? 1.5 : 1.1, e.pos.x, e.pos.z); const pd = Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z); this.shakeAmt = Math.max(this.shakeAmt, (e.boss ? 0.4 : 0.16) * clamp(1.2 - pd / 40, 0, 1)); } }
      if (e.escaped) { if (!e._counted) { e._counted = true; ev.push({ type: 'enemyEscaped', enemy: e }); } this._forget(e); if (!e.removeMe && e.dispose) e.dispose(); e.alive = false; e.removeMe = true; }   // boss fled to the next room: no kill, no drops, gone this frame
      if (!e.alive && !e._counted) {
        e._counted = true; ev.push({ type: 'enemyKilled', enemy: e }); if (chunkOf(e.def || {}) === 'flesh') this.marks.splat(e.pos.x, e.pos.z, 1.2 + e.radius * 1.5, ACCENT_GORE[e.def.faction] || 0x8a2018, this.time); if (e.champ) champDown(this, e);
        this._addCharge(0.03);
        { const L = this.player.ab.ultimate; if (L.on && L.def.id === 'rampage' && this.player.alive) { const sec = Math.min(L.def.killExt, L.def.extMax - (L.ext || 0)); if (sec > 0) { L.ext = (L.ext || 0) + sec; L.charge = Math.min(1, L.charge + sec * L.def.drain / this._uDur()); } } }
        { const P = this.player, sp = P.st.sp; if (sp.siphon && P.alive) P.heat = Math.max(0, P.heat - sp.siphon); if (P.tree.kr) for (const w of P.weapons) w.brT = Math.max(w.brT, P.tree.kr); if (P.tree.ks && P.alive) P.tmpShield = Math.max(P.tmpShield, Math.min(P.maxHp * 0.2, P.tmpShield + P.maxHp * P.tree.ks)); if (sp.rampage) { P.rampT = 4; P.rampN = Math.min(5, (P.rampN || 0) + 1); } }
        let drops = []; try { drops = rollDrops(e, this.rng) || []; } catch (err) { console.error(err); }
        for (const d of drops) this.addPickup(d.type, d.amount, e.pos.x, e.pos.z);
        { const er = e.boss ? 8 : Math.max(1.6, e.radius * 1.7); this.explosionFx(e.pos.x, e.pos.z, er, 0xff9040); this.sparks(e.pos.x, 1.5, e.pos.z, 0xffe9a0, 10, 11, 0.6, 0.4); this.spawnFx('fire', e.pos.x, e.pos.z, { y: 1.5, scale: 1.5 }); this.shakeAmt = Math.max(this.shakeAmt, e.boss ? 1.5 : Math.min(0.7, 0.2 + er * 0.1)); } sfxAt(e.boss ? 'boomL' : e.radius > 1.9 ? 'boomM' : 'boomS', 1, e.pos.x, e.pos.z);
      }
      if (e.removeMe) { this._telHome(e); this.scene.remove(e.mesh); en.splice(i, 1); }
    }
    // knockback
    const kb = this._knock;
    for (let i = kb.length - 1; i >= 0; i--) {
      const k = kb[i], e = k.e;
      if (!e.alive || e.removeMe) { kb.splice(i, 1); continue; }
      e.pos.x += k.vx * dt; e.pos.z += k.vz * dt; const f = Math.exp(-7 * dt); k.vx *= f; k.vz *= f;
      if (!e.flying && this.dungeon.collide) this.dungeon.collide(e.pos, e.radius);
      if (e.mesh) { e.mesh.position.x = e.pos.x; e.mesh.position.z = e.pos.z; }
      if (Math.abs(k.vx) + Math.abs(k.vz) < 0.5) kb.splice(i, 1);
    }
  }

  // drop every reference that could keep aiming at (or drawing) an enemy that left without dying
  _forget(e) {
    for (const mk of this.tMarks) if (mk.e === e) { mk.e = null; mk.t = -9; }
    for (const p of this.projs) if (p.homing === e) p.homing = null;
    for (let i = -1; i < this.allies.length; i++) {
      const m = i < 0 ? this.player : this.allies[i]; m.losCache.delete(e); if (m.aimT === e) m.aimT = null; if (m.tac && m.tac.focus === e) m.tac.focus = null;
      for (const w of m.weapons) if (w.tgt === e) { w.tgt = null; w.burst = 0; }
    }
    for (let i = this._knock.length - 1; i >= 0; i--) if (this._knock[i].e === e) this._knock.splice(i, 1);
  }

  // Hide enemies the player cannot see (no opaque LOS, > 9 units away) unless they were hit / fired recently.
  // _clr: nothing solid in the way (abilities and missiles go by this). _vis: also inside the mech's field of view.
  // In the blind spot the enemy itself is hidden, but its warnings on the ground still show.
  _updateEnemyVisibility() {
    const p = this.player, dun = this.dungeon, t = this.time, all = !p.alive || !(p.chassis.view < 360), fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    for (const e of this.enemies) {
      if (e.removeMe || !e.mesh) continue;
      if (!e.alive) { this._telHome(e); if (!e.mesh.visible) e.mesh.visible = true; continue; }
      let vis;
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d2 = dx * dx + dz * dz;
      if (!p.alive || d2 < 81 || e._scan > t) vis = true;
      else if ((e._hitAt && t - e._hitAt < 1.0) || (e._firedAt && t - e._firedAt < 0.7)) vis = true;
      else {
        if (!(e._losT >= 0) || t - e._losT >= 0.15) { e._losT = t + this.rng() * 0.05; e._losV = dun.los ? dun.los(p.pos.x, p.pos.z, e.pos.x, e.pos.z) : true; }
        vis = e._losV;
      }
      let arc = all || e._scan > t; if (!arc) { const d = Math.sqrt(d2), r = e.radius || 1; arc = d < r + p.radius + 2.5; if (!arc) { const c = (dx * fx + dz * fz) / d, E = viewEdges(p.chassis, Math.asin(Math.min(1, r * 0.6 / d))); arc = c >= E[0] && c <= E[1]; } }
      const fd = !!e.feed && e.state >= 3;   // lending its power to another: seen even round a corner, so you know where the beam gets its strength
      e._clr = vis; e._arc = arc; if (fd || (vis && !arc)) { if (e.tel.parent !== this.root) this.root.add(e.tel); e.tel.position.copy(e.mesh.position); vis = vis && arc; } else this._telHome(e);
      e._vis = vis; if (e.mesh.visible !== (vis || fd)) e.mesh.visible = vis || fd;
    }
  }
  _telHome(e) { if (e.tel && e.tel.parent !== e.mesh) { e.mesh.add(e.tel); e.tel.position.set(0, 0, 0); } }

  // ------------------------------------------------------------------ pickups
  _updatePickups(dt) {
    const p = this.player, ev = this.events;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i]; k.age += dt; k.pull = false;
      k.x += k.vx * dt; k.z += k.vz * dt; const f = Math.exp(-3.5 * dt); k.vx *= f; k.vz *= f;
      const dx = p.pos.x - k.x, dz = p.pos.z - k.z, d = Math.hypot(dx, dz);
      if (k.beam) { k.beam.position.set(k.x, 0, k.z); k.beam.material.opacity = 0.34 * Math.min(1, k.age) * (0.8 + 0.2 * Math.sin(this.time * 4)); }
      if (p.alive && k.age > 1.1 && d < 6) { const s = (14 + (6 - d) * 6) * dt; k.x += dx / (d || 1) * s; k.z += dz / (d || 1) * s; k.vx = k.vz = 0; k.pull = true; }
      if (p.alive && k.age > 0.9 && d < 1.8 + p.radius * 0.5) {   // long enough to see it fall
        if (k.type === 'coolant') { const a = k.amount <= 1 ? k.amount * p.maxHeat : k.amount; p.heat = Math.max(0, p.heat - a); }
        else if (k.type === 'repair') { const a = k.amount <= 1 ? k.amount * p.maxHp : k.amount; p.hp = Math.min(p.maxHp, p.hp + a); this.spawnFx('heal', p.pos.x, p.pos.z, { count: 3 }); }
        else if (k.type === 'scrap') { k.amount *= this.scrapK || 1; this.scrap += k.amount; }
        ev.push({ type: 'pickup', kind: k.type, amount: k.amount, item: k.item }); if (!k.item) sfx('pickup', 0.5); if (k.beam) { this.root.remove(k.beam); k.beam.material.dispose(); }
        this.addParts.emit(p.pos.x, 2.2, p.pos.z, 0, 0, 0, 0.18, 1.5, 0.3, PICK_COL[k.type] || (k.color ? parseInt(k.color.slice(1), 16) : 0xffffff), 0.45);
        k.got = true; this.pickups.splice(i, 1);
      }
    }
    this.scrapfx.update(dt, this.time, p.pos.x, p.pos.z);
  }

  // ------------------------------------------------------------------ visuals
  _updateGround() {
    const S = this.shadows; S.begin();
    const p = this.player; if (p.mesh.visible) S.add(p.pos.x, p.pos.z, p.radius * (p.invisible ? 0.8 : 1.35));
    for (const a of this.allies) if (a.alive) S.add(a.pos.x, a.pos.z, a.radius * 1.35);
    for (const e of this.enemies) if (e.mesh.visible && e.body.visible && !(e.fade < 0.4)) S.add(e.pos.x, e.pos.z, e.radius * (e.flying ? 1.1 : 1.4), e.flying ? 3 : 0);
    S.end(); this.scorch.update(this.time); this.marks.update(this.time);
  }
  _updateVisuals(dt) {
    const p = this.player, t = this.time;
    this._animateMech(p, dt, t);
    for (const a of this.allies) { this._animateMech(a, dt, t); if (a.wreck && a.wreck.visible && this.rng() < 0.1) this.smoke(a.pos.x, 1.5, a.pos.z, 1, 1.2, 1, 0x222222, 2, 0.5); }
    // cone indicator
    const de = p.deActive;
    this.fans[0].visible = p.alive && !de && !p.drop; this.fans[1].visible = p.alive && !!de;
    for (const f of this.fans) { f.position.x = p.pos.x; f.position.z = p.pos.z; f.rotation.y = p.yaw; }
    { // accuracy cue: fan opacity + edge tint follow expected hit chance (red = hopeless, cyan = on target)
      const f = this.fans[de ? 1 : 0], acc = this.accCue, u = f.userData;
      if (u.fm) { const fu = u.fm.material.uniforms; fu.uAcc.value = acc; let fr = 0; for (const w of p.weapons) if (w.recoil > fr) fr = w.recoil; fu.uFire.value += (fr * 2 - fu.uFire.value) * Math.min(1, dt * 14); }
    }
    // target rings
    for (let i = 0; i < this.tRings.length; i++) {
      const mk = this.tMarks[i], r = this.tRings[i];
      if (mk.e && mk.e.alive && mk.e._vis !== false && p.alive) {
        const s = mk.e.radius * 1.35 + 0.4 + Math.sin(t * 8 + i) * 0.12; r.visible = true; r.position.set(mk.e.pos.x, 0.15, mk.e.pos.z); r.scale.set(s, 1, s); r.rotation.y = t * 2;
      } else r.visible = false;
    }
    // periodic cache cleanup
    this._losClear -= dt; if (this._losClear <= 0) { this._losClear = 6; for (const m of [p, ...this.allies]) m.losCache.clear(); }
  }

  // creatures (rig.js): plant their own feet; each landing is a real footfall
  _animateLiving(m, md, dt) {
    const o = m._pose || (m._pose = { strikes: [] }); o.x = m.pos.x; o.z = m.pos.z; o.aim = m.yaw; o.heat = Math.min(1.3, m.heat / m.maxHeat); o.boost = m.boosting; o.leap = m.leap ? Math.max(0.01, Math.min(1, m.leap.t / m.leap.dur)) : m.drop && m.lift > 2 ? 0.5 : 0; o.crouch = Math.min(1, (m.slump || 0) * 0.55);
    o.fire = 0; for (const w of m.weapons) { o.strikes[w.hp] = w.def.melee ? w.recoil : 0; if (w.recoil > o.fire) o.fire = w.recoil; } o.super = m.ab.ultimate.on; o.op = m.invisible ? 0.35 : 1; md.pose(dt, o);
    const r = md.rig; if (r.landed && m.moveAmt > 1) { const n = r.nl; if (n < 5 || (m._ft = ((m._ft || 0) + 1) % 2)) this._footfall(m, r.landSide, Math.min(1, m.moveAmt / (m.chassis.speed * 0.6)) * (n > 2 ? 0.75 : 1), r.landX, r.landZ); }
  }
  _animateSuit(m, md, dt, t) {
    md.torso.rotation.y = m.yaw;
    const g = walkSuit(md, m, m.pos.x, m.pos.z, m.leap ? 0 : dt, m.chassis.speed, (m.slump || 0) * md.H * 0.1), amt = m._ga, ph = m.walk, bob = g.bob; if (g.planted) this._footfall(m, g.planted, Math.min(1, m._gv / (m.chassis.speed * 0.6)));   // legs: mechs.js
    if (md.cape) { const c = md.cape.rotation, tx = 0.14 + Math.min(0.75, m.moveAmt * 0.055) + Math.sin(t * 2.1 + ph) * 0.04 * (1 + amt); c.x += (tx - c.x) * Math.min(1, dt * 5); c.z += (clamp(m.yawVel * 0.07, -0.35, 0.35) + Math.sin(t * 1.4) * 0.03 - c.z) * Math.min(1, dt * 5); }
    // inertia reads in the pose: lean into acceleration (forward pitch), lean out when braking, roll when swinging the torso
    const ch = m.chassis, sy = Math.sin(m.yaw), cy = Math.cos(m.yaw), massK = 0.05 + 0.02 * (ch.mass || 2);
    const fwdA = (m.ax * sy + m.az * cy) / ch.accel, latA = (m.ax * cy - m.az * sy) / ch.accel;
    const pitch = clamp(fwdA, -1, 1) * massK + (m.boosting ? 0.18 : 0) + Math.min(0.1, m.moveAmt * 0.006) * 0.5 + md.lean + (m.slump || 0) * 0.16 + (m.stT > 0 ? 0.5 * m.stK * m.stT / m.stD : 0);
    md.torso.rotation.x += (pitch - md.torso.rotation.x) * Math.min(1, dt * 10);
    const roll = Math.sin(ph) * 0.03 * amt - clamp(latA, -1, 1) * massK * 0.6 - clamp(m.yawVel, -6, 6) * 0.01 * (ch.mass || 2);
    md.torso.rotation.z += (roll - md.torso.rotation.z) * Math.min(1, dt * 10);
  }
  _animateMech(m, dt, t) {
    if (!m.alive) return;
    const md = m.model, sc = md.scale;
    m.mesh.position.set(m.pos.x, m.leap ? Math.sin(Math.min(1, m.leap.t / m.leap.dur) * Math.PI) * ((m.leap.def && m.leap.def.height) || 4) : m.lift || 0, m.pos.z + (m.liftZ || 0));
    m.slump = (m.slump || 0) + ((m === this.player && m.poweredDown && !m.waking && (m.drop || !this.sys.has('bypass')) ? 1 : 0) - (m.slump || 0)) * Math.min(1, dt * 2.2);
    { const w = 9.5, d = Math.min(dt, 0.033), tx = m.tx || 0, tz = m.tz || 0; m.tvx = (m.tvx || 0) + (-w * w * tx - 2 * 0.32 * w * (m.tvx || 0)) * d; m.tvz = (m.tvz || 0) + (-w * w * tz - 2 * 0.32 * w * (m.tvz || 0)) * d; m.tx = clamp(tx + m.tvx * d, -0.32, 0.32); m.tz = clamp(tz + m.tvz * d, -0.32, 0.32); m.mesh.rotation.x = m.tx; m.mesh.rotation.z = m.tz; }   // rocking on its feet after a blow
    if (m.leap && m.leap.def && m.leap.def.free) for (const s of [-0.6, 0.6]) { const c = Math.cos(m.yaw), q = Math.sin(m.yaw), x = m.pos.x + c * s - q * 0.9, z = m.pos.z - q * s - c * 0.9; this.addParts.emit(x, m.mesh.position.y + 2.4, z, 0, -12, 0, 0.18, 1.3, 0.3, 0xffc060, 1); if (this.rng() < 0.5) this.smokeParts.emit(x, m.mesh.position.y + 1, z, 0, -3, 0, 0.6, 0.7, 2, 0xb0a898, 0.4, 0, 1); }
    if (md.pose) this._animateLiving(m, md, dt); else this._animateSuit(m, md, dt, t);
    const ch = m.chassis, amt = Math.max(0, Math.min(1, (m.moveAmt - 0.4) / 1.6));
    // recoil
    for (let i = 0; i < m.weapons.length; i++) { const w = m.weapons[i], wm = md.wmodels[w.hp]; if (wm) { if (md.pose && w.def.melee) continue; wm.barrel.position.z = w.def.melee ? Math.sin(w.recoil * Math.PI) * 1.1 : -w.recoil * 0.35; if (w.def.melee) wm.barrel.rotation.y = Math.sin(w.recoil * Math.PI) * 0.6 * (w.mount ? 1 : -1); const ar = wm.barrel.userData.arcs; if (ar) for (const a of ar) { const on = this.rng() < 0.45; a.visible = on; if (on) { a.rotation.set((this.rng() - 0.5) * 2.4, (this.rng() - 0.5) * 2.4, this.rng() * 3); a.position.set((this.rng() - 0.5) * 0.18, (this.rng() - 0.5) * 0.18, 1.55 + (this.rng() - 0.5) * 0.15); } } } }
    if (md.orbit) md.orbit(t, m);
    // materials: flash / heat glow / cloak
    const b = md.mats.body;
    const bc = b.userData.c || (b.userData.c = b.color.clone()); b.color.copy(bc); if (m === this.player && m.overheated) b.color.multiplyScalar(0.16);   // charred hull, so the glow reads red-hot on any paint
    if (m.flash > 0) b.emissive.setHex(0xffe8c8), b.emissiveIntensity = 0.15;
    else if (m === this.player && m.overheated) { b.emissive.setHex(0xff4a08); b.emissiveIntensity = 0.27 + Math.sin(t * 14) * 0.1; }
    else if (m === this.player && m.heat > m.maxHeat * 0.8) { b.emissive.setHex(0xff6a10); b.emissiveIntensity = 0.12 + (Math.min(1.3, m.heat / m.maxHeat) - 0.8) * (m.burns ? 0.3 : 1.2); }
    else b.emissiveIntensity = 0;
    md.mats.accent.emissiveIntensity = (m.deActive || m.odActive) ? 1.0 : 0.35;
    const want = m.invisible ? 0.28 : 1;
    if (m._op !== want) { m._op = want; for (const mat of md.matList) { mat.transparent = want < 1; mat.opacity = want; mat.needsUpdate = true; } if (md.ring) md.ring.material.opacity = 0.7 * want; }
    // shield bubble
    if (m.shieldOn && m.shieldHp > 0 && !m.drop) {
      if (!m.bubble) { m.bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: SH_V, fragmentShader: SH_F, uniforms: { uC: { value: new THREE.Color(m.chassis.shieldColor || 0x60c8ff) }, uF: { value: 0 }, uW: { value: 0.3 }, uT: { value: 0 } } })); m.bubble.renderOrder = 4; this.root.add(m.bubble); }
      const R = m.radius * 1.5 + 0.8, hit = m.shieldFlash > 0 ? 1 : 0, fr = m.shieldHp / m.shieldMax, u = m.bubble.material.uniforms, hy = md.rig ? 3.1 * sc : 2.6 * sc;   // a thin shell: clear in the middle, bright at the rim, cells light up when it is hit
      m.bubble.visible = true; m.bubble.position.set(m.pos.x, hy, m.pos.z); m.bubble.scale.set(R, Math.max(R, md.rig ? 3.3 * sc : 0), R); m.bubble.rotation.y = t * 0.15; u.uT.value = t; u.uF.value = hit * 0.1; u.uW.value = 0.03 + 0.06 * fr + hit * 0.6;
    } else if (m.bubble) m.bubble.visible = false;
    if (m.stepSfx < 0 && amt > 0.4) { m.stepSfx = 14; }
  }

  // ------------------------------------------------------------------ HUD / minimap
  getHud() {
    const p = this.player, h = this.hud, ab = p.ab;
    h.hp = p.hp; h.maxHp = p.maxHp; h.heat = p.heat; h.maxHeat = p.maxHeat; h.overheated = p.overheated; h.burns = p.burns; h.burning = p.burns && p.heat > p.maxHeat; h.heatClaim = p.shieldClaim; h.shield = (p.shieldOn ? p.shieldHp : 0) + (p.tmpShield || 0); h.shieldMax = Math.max(p.shieldMax || 0, h.shield, p.shieldMax ? 0 : p.maxHp * 0.35); h.shieldWait = p.shieldOn && p.shWait > 0 && p.shieldHp < p.shieldMax; h.scrap = this.scrap;
    { const w = h.plates || (h.plates = {}); w.show = p.armorWorn; w.front = p.armorFrac('front'); w.side = p.armorFrac('side'); w.rear = p.armorFrac('rear'); }
    { const dv = p.chassis.drive; h.drive = dv ? { steps: dv, idx: p.driveIdx === undefined ? dv.length - 1 : p.driveIdx } : null; }
    if (!this._hudUlt) this._hudUlt = h.ultimate;
    h.ultimate = ab.ultimate.def.id === 'none' ? null : this._hudUlt;
    for (const k of ['utility', 'ultimate']) {
      if (k === 'ultimate' && !h.ultimate) continue;
      const a = ab[k], o = h[k], d = a.def;
      o.id = d.id; o.name = d.name; o.icon = d.icon; o.desc = d.desc; o.active = a.on; o.uses = a.max > 1 ? a.have : 0;
      o.upkeep = (d.upkeep || 0) + (d.pulseHeat && d.interval ? d.pulseHeat / d.interval : 0);
      o.left = a.on && d.maxT ? Math.max(0, d.maxT - (a.used || 0)) : 0; o.lockT = a.lockT; o.locked = a.lockT > 0; o.cd = 0; o.cdMax = 0;
      if (k === 'ultimate') { o.charge = a.charge; o.ready = a.on || a.ready; }
      else {
        o.charge = d.id === 'shield' ? p.shieldHp / p.shieldMax : 1;
        o.ready = p.alive && (a.on || (a.lockT <= 0 && !p.overheated && (d.id !== 'shield' || p.shieldHp > 0)));
      }
    }
    const gs = h.groups || (h.groups = []); gs.length = 0; const byId = {};
    for (const w of p.weapons) {
      let g = byId[w.group];
      if (!g) { g = byId[w.group] = { id: w.group, ids: [], on: this.groupOn[w.group - 1], ammo: 0, ammoMax: 0, reloading: 0, canReload: false, last: -9 }; gs.push(g); }
      g.ids.push(w.def.id); if (w.usesMax) { g.uses = (g.uses || 0) + w.uses; g.usesMax = (g.usesMax || 0) + w.usesMax; const rl = w.uses > 0 ? w.reload / w.def.reloadT : 1; g.wait = Math.min(g.wait === undefined ? 1 : g.wait, rl); }
      if (w.def.ammo) { g.ammo += w.ammo; g.ammoMax += w.def.ammo; g.last = Math.max(g.last, w.lastShot); if (w.reload > 0) g.reloading = Math.max(g.reloading, 1 - w.reload / w.def.reloadT); }
    }
    { const a = p.ab.ultimate, id = p.itemGroup.ultimate; if (a.def.id !== 'none') {
      let g = byId[id];
      if (!g) { g = byId[id] = { id, ids: [], on: a.on, ammo: 0, ammoMax: 0, reloading: 0, canReload: false, last: -9, item: true }; gs.push(g); }
      g.ids.push('ab:' + a.def.id);
      if (g.item) { g.on = g.on || a.on; g.bar = Math.max(0, Math.min(1, a.charge)); }
    } }
    gs.sort((a, b) => a.id - b.id);
    for (const g of gs) if (g.usesMax && !g.ammoMax && p.launchGroup(g.id)) { g.launch = true; g.on = g.uses > 0 && g.wait <= 0 && !p.overheated; }
    for (const g of gs) g.canReload = g.ammoMax > 0 && g.ammo < g.ammoMax && !g.reloading && this.time - g.last > 0.5;
    h.sysHeat = this.sysfx.upkeep;
    return h;
  }
  _reload(m, g, auto) {
    let any = false;
    for (const w of m.weapons) if (w.group === g && w.def.ammo && w.reload <= 0 && w.ammo < w.def.ammo) { w.reload = w.def.reloadT; any = true; }
    if (any) sfx('ui', 0.5);
    return any;
  }
  getMinimapEntities() {
    const m = this.mm; let n = 0;
    const slot = (arr, i) => arr[i] || (arr[i] = { x: 0, z: 0, boss: false });
    m.enemies.length = 0; for (const e of this.enemies) if (e.alive && (e._vis !== false || (e.boss && e._arc !== false && Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z) < 40))) { const s = this._mmPool[n] || (this._mmPool[n] = { x: 0, z: 0, boss: false }); s.x = e.pos.x; s.z = e.pos.z; s.boss = !!(e.boss || e.fakeBoss); m.enemies.push(s); n++; }
    m.allies.length = 0; for (const a of this.allies) if (a.alive) { const s = this._mmPool[n] || (this._mmPool[n] = { x: 0, z: 0, boss: false }); s.x = a.pos.x; s.z = a.pos.z; m.allies.push(s); n++; }
    m.pickups.length = 0; for (const k of this.pickups) { const s = this._mmPool[n] || (this._mmPool[n] = { x: 0, z: 0, boss: false }); s.x = k.x; s.z = k.z; s.col = k.color; m.pickups.push(s); n++; }
    return m;
  }

  dispose() {
    for (const e of this.enemies) { this._telHome(e); this.scene.remove(e.mesh); if (!e.removeMe && e.dispose) e.dispose(); e.alive = false; e.removeMe = true; }
    this.enemies.length = 0;
    this.scene.remove(this.root);
    this.sysfx.dispose();
    this.addParts.dispose(this.root); this.smokeParts.dispose(this.root); this.shadows.dispose(); this.scorch.dispose(); this.marks.dispose(); this.scrapfx.dispose(); fxReset();
    const seen = new Set();
    this.root.traverse(o => {
      if (o.material && !Array.isArray(o.material) && !seen.has(o.material) && !sharedMat(o.material)) { seen.add(o.material); o.material.dispose(); }
      if (o.isSkinnedMesh && o.skeleton) o.skeleton.dispose();
      if (o.geometry && o.geometry.userData && o.geometry.userData.own) o.geometry.dispose(); else if (o.isInstancedMesh && o.userData.own) { o.geometry.dispose(); o.dispose(); }
    });
    this.pickups.length = 0; this.projs.length = 0; this.orbital.length = 0;
  }
}
