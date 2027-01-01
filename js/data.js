// Shared static data + helpers for Skydelver. All modules import from here.
// World axes: X right, Z toward camera (screen-down), Y up. yaw: forward = (sin(yaw), cos(yaw)) on (x,z).
import { treeMods, weaponMod, gearLight } from './skilltree.js';

export function makeRng(seed = 1) {
  let s = (seed >>> 0) || 1;
  const f = () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + (b - a) * f();
  f.int = (a, b) => Math.floor(a + (b - a + 1) * f());
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

// enemy mechs (rivals.js), by weight: 1 light, 2 medium, 3 heavy. One per playable chassis, filled in below CHASSIS. The only foes the star map counts
export const MECH_WT = {};
export const isGun = (k) => { const K = ENEMY_KINDS[k]; return !!(K && K.fixed && !K.site); };

export const FIRE_CONE_DEG = 75; // total cone, centred on facing (±37.5°)

// Enemy kinds; cost = threat budget used by the dungeon fight generator.
export const ENEMY_KINDS = {
  // faction 'machine' = Warden constructs; 'beast' = hulking mutants; 'ascendant' = open-frame cosmic mages (shielded glass cannons)
  drone:     { cost: 1, minDepth: 0, faction: 'machine', label: 'Scout Drone' },      // fast flyer, weak, swarms
  trooper:   { cost: 2, minDepth: 0, faction: 'machine', label: 'Walker Trooper' },   // basic ranged biped
  turret:    { cost: 2, minDepth: 0, faction: 'machine', fixed: true, label: 'Auto Turret' },      // stationary
  charger:   { cost: 3, minDepth: 1, faction: 'machine', label: 'Ram Hound' },        // melee dasher
  spitter:   { cost: 3, minDepth: 1, faction: 'machine', label: 'Plasma Spitter' },   // slow big projectiles, area denial
  sniper:    { cost: 4, minDepth: 2, faction: 'machine', label: 'Rail Sniper' },      // telegraphed long-range shot
  artillery: { cost: 5, minDepth: 3, faction: 'machine', label: 'Mortar Crawler' },   // lobs AoE shells at player position
  heavy:     { cost: 7, minDepth: 3, faction: 'machine', label: 'Siege Heavy' },      // tanky, multi-weapon
  boss:      { cost: 30, minDepth: 99, faction: 'machine', label: 'Warden Prime' },   // boss; only placed explicitly
  // --- beasts (mutants)
  ravager:    { cost: 3, minDepth: 0, faction: 'beast', label: 'Ravager' },           // fast four-legged pouncer
  gorger:     { cost: 4, minDepth: 1, faction: 'beast', label: 'Acid Gorger' },       // lobs acid globs that leave pools
  bonecaster: { cost: 5, minDepth: 2, faction: 'beast', label: 'Bone Horror' },       // ground spike-line volleys
  brute:      { cost: 6, minDepth: 2, faction: 'beast', label: 'Hulk Brute' },        // ground-pound shockwave + shoulder charge
  titan:      { cost: 10, minDepth: 4, faction: 'beast', big: true, label: 'Mutant Titan' }, // rare mini-boss: stomp, swat, rage roar + calls ravagers
  // --- bioids: grown bodies with no mind of their own, driven by a creature that has crawled inside. They heal and shrug off fire, acid and lightning
  bio_stalker: { cost: 4, minDepth: 1, faction: 'bioid', label: 'Bioid Stalker' },   // light: circles, dashes in, rakes with claws
  bio_hulk:    { cost: 7, minDepth: 3, faction: 'bioid', label: 'Bioid Hulk' },      // heavy: overhead maul, spur volleys, throws out its pilot when it dies
  bio_pilot:   { cost: 1, minDepth: 99, faction: 'bioid', noDrop: true, label: 'Bioid Pilot' },   // the creature that was driving it
  // --- ascendants (shielded open-frame mages; also playable chassis tempest/veil/nova)
  asc_tempest: { cost: 4, minDepth: 1, faction: 'ascendant', label: 'Ascendant Stormcaller' },  // kiting chain lightning + storm strikes
  asc_veil:    { cost: 4, minDepth: 2, faction: 'ascendant', label: 'Ascendant Veilwalker' },   // blinks, exploding decoys, backstab bolts
  asc_nova:    { cost: 5, minDepth: 3, faction: 'ascendant', label: 'Ascendant Starcaller' },   // meteors + gravity wells
  // --- legion (legion.js). fixed: bolted down, placed where the room wants a gun. site: a faction structure, one per room, breaks what it feeds
  scout:      { cost: 2, minDepth: 1, faction: 'machine', label: 'Dune Runner' },
  gatling:    { cost: 3, minDepth: 1, faction: 'machine', fixed: true, label: 'Gatling Turret' },
  flamer:     { cost: 3, minDepth: 1, faction: 'machine', fixed: true, label: 'Flame Spout' },
  battery:    { cost: 4, minDepth: 2, faction: 'machine', fixed: true, label: 'Missile Battery' },
  lancer:     { cost: 4, minDepth: 2, faction: 'machine', fixed: true, label: 'Sweep Lancer' },
  mortar:     { cost: 4, minDepth: 2, faction: 'machine', fixed: true, label: 'Mortar Pit' },
  aegis:      { cost: 4, minDepth: 3, faction: 'machine', fixed: true, label: 'Aegis Projector' },
  furnace:    { cost: 4, minDepth: 2, faction: 'machine', label: 'Furnace Crawler' },
  siegetank:  { cost: 5, minDepth: 2, faction: 'machine', label: 'Siege Tank' },
  carrier:    { cost: 5, minDepth: 3, faction: 'machine', label: 'Missile Carrier' },
  acolyte:    { cost: 1, minDepth: 0, faction: 'ascendant', label: 'Acolyte' },
  prism:      { cost: 3, minDepth: 1, faction: 'ascendant', fixed: true, label: 'Prism Pylon' },
  seer:       { cost: 5, minDepth: 2, faction: 'ascendant', label: 'Ascendant Seer' },
  sentinel:   { cost: 6, minDepth: 2, faction: 'ascendant', label: 'Rune Sentinel' },
  bio_crawler:  { cost: 1, minDepth: 0, faction: 'bioid', label: 'Brood Crawler' },
  bio_bloater:  { cost: 2, minDepth: 1, faction: 'bioid', label: 'Bloater' },
  bio_wasp:     { cost: 3, minDepth: 1, faction: 'bioid', label: 'Marrow Wasp' },
  bio_spiner:   { cost: 3, minDepth: 1, faction: 'bioid', fixed: true, label: 'Spine Bloom' },
  bio_burrower: { cost: 5, minDepth: 2, faction: 'bioid', label: 'Burrower' },
  fabricator: { cost: 6, minDepth: 90, faction: 'machine', site: true, fixed: true, label: 'Fabricator' },
  obelisk:    { cost: 6, minDepth: 90, faction: 'ascendant', site: true, fixed: true, label: 'Obelisk' },
  bio_nest:   { cost: 6, minDepth: 90, faction: 'bioid', site: true, fixed: true, label: 'Brood Nest' },
  den:        { cost: 6, minDepth: 90, faction: 'beast', site: true, fixed: true, label: 'Beast Den' },
  martyr:     { cost: 30, minDepth: 99, faction: 'machine', siteBoss: true, big: true, label: 'Old Martyr' },
  archon:     { cost: 30, minDepth: 99, faction: 'ascendant', siteBoss: true, big: true, label: 'The Archon' },
  broodmaw:   { cost: 30, minDepth: 99, faction: 'bioid', siteBoss: true, big: true, label: 'The Broodmaw' },
  sandmaw:    { cost: 30, minDepth: 99, faction: 'beast', siteBoss: true, big: true, label: 'The Sandmaw' },
  // --- act bosses + their minions (bosses.js); only placed / summoned explicitly. act: big drops, brood: endless launches, noDrop: illusions
  colossus: { cost: 30, minDepth: 99, faction: 'machine', act: true, label: 'Colossus Matryon' },
  hivelord: { cost: 30, minDepth: 99, faction: 'machine', act: true, label: 'The Carrion Carrier' },
  phantom:  { cost: 30, minDepth: 99, faction: 'ascendant', act: true, label: 'Miraj the Unseen' },
  hive_diver:   { cost: 1, minDepth: 99, faction: 'machine', brood: true, label: 'Carrion Diver' },     // kamikaze
  hive_stinger: { cost: 1, minDepth: 99, faction: 'machine', brood: true, label: 'Carrion Stinger' },   // strafing gunner
  phantom_echo: { cost: 1, minDepth: 99, faction: 'ascendant', noDrop: true, label: 'Illusion' },
};

export const MOD_LABELS = {
  dmgMult: 'Damage', hpMult: 'Hull', heatCapMult: 'Heat Cap', coolMult: 'Cooling Eff.',
  speedMult: 'Speed', rangeMult: 'Range', cdrMult: 'Ability Recharge',
};
export const RARITY = [
  { id: 'common',    name: 'Common',    color: '#b8c0c8', mult: 1.0, weight: 74 },
  { id: 'uncommon',  name: 'Uncommon',  color: '#5fd16a', mult: 1.6, weight: 19 },
  { id: 'rare',      name: 'Rare',      color: '#4aa8ff', mult: 2.4, weight: 5.2 },
  { id: 'epic',      name: 'Epic',      color: '#b86bff', mult: 3.4, weight: 1.5 },
  { id: 'legendary', name: 'Legendary', color: '#ffb02e', mult: 5.0, weight: 0.3 },
];

// Combined multipliers from enabled components (additive fractions -> 1 + sum). Pass the enabled item array.
export function computeMods(items) {
  const m = { dmgMult: 1, hpMult: 1, heatCapMult: 1, coolMult: 1, speedMult: 1, rangeMult: 1, cdrMult: 1, missileAdd: 0, missileRate: 1, missileDmg: 1 };
  for (const it of Array.isArray(items) ? items : []) for (const k in (it && it.stats) || {}) if (k in m) m[k] += it.stats[k];
  return m;
}

// radius: what must fit through a gap. body: how far the hull really reaches, kept clear of walls wherever there is room
// Chassis: three hardpoint weapons (ids defined in combat.js WEAPONS) + two abilities: utility and ultimate (ids defined in combat.js ABILITIES).
export const CHASSIS = {
  bulwark: {
    name: 'BULWARK', size: 'heavy', role: 'Tank', color: 0x5f7fa8, accent: 0xb4cce6,
    crew: ['Cmdr. Okafor (pilot)', 'Reyes (gunner)', 'Tam (engineer)'],
    hp: 520, speed: 7.6, turn: 1.7, armor: 16, weight: 15, maxWeight: 46, core: { plating: 'none', cooler: 'none', shield: 'aegis' }, heatCap: 200, cool: 14, radius: 1.9, body: 3.8, scale: 1.25,
    drive: [1 / 3, 2 / 3, 1],   // heavy: 3 drive settings (scale accel/brake and movement heat)
    mass: 5.0, accel: 4.5, brake: 6.25, turnAccel: 3.25,   // ~0.7s to full speed, ~0.5s to stop, slow turn spin-up
    weapons: ['autocannon', 'autocannon', 'missiles'],
    missileAdd: 1,   // extra uses for every missile rack it carries
    utility: 'shield', ultimate: 'orbitalStrike',
    blurb: 'Heavy, slow to turn and stop. Toggle a heat-hungry shield projector. Autocannons up front, and deep magazines: every missile rack gets one extra use. Orbital strike ultimate.',
  },
  wraith: {
    name: 'WRAITH', size: 'light', role: 'Stealth / Sniper', color: 0x7a5f96, accent: 0xcdb4e0,
    crew: ['Vex (pilot)', 'Ilsa (sensors)'],
    hp: 460, speed: 9.8, turn: 6.0, armor: 9, weight: 6, maxWeight: 26, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 210, cool: 12, radius: 1.5, body: 2.1, scale: 0.95,
    mass: 1.8, accel: 20, brake: 24, turnAccel: 18,
    weapons: ['railgun', 'pulse', 'pulse'],
    utility: 'cloak', ultimate: null,
    blurb: 'Fragile and fast. Cloak to reposition (firing reveals you); the railgun does the heavy lifting.',
  },
  jackal: {
    name: 'JACKAL', size: 'light', role: 'Skirmisher', color: 0xbc7a3e, accent: 0xf0cf98,
    crew: ['Dax (pilot)', 'Mori (gunner)'],
    hp: 440, speed: 11.0, turn: 6.8, armor: 9, weight: 7, maxWeight: 23, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 220, cool: 15, radius: 1.5, body: 2.1, scale: 1.0,
    mass: 2.2, accel: 22, brake: 26, turnAccel: 20,
    weapons: ['scatter', 'scatter', 'pulse'],
    utility: 'dash', ultimate: 'overdrive',
    blurb: 'Close-range brawler. Boost in, empty both scatterguns, and trigger Overdrive for crazy fire rate.',
  },
  mender: {
    name: 'MENDER', size: 'medium', role: 'Support', color: 0x5a9a78, accent: 0xbfe6cf,
    crew: ['Dr. Sung (medic)', 'Pike (pilot)', 'Ola (drone op)'],
    hp: 470, speed: 8.3, turn: 4.2, armor: 12, weight: 8, maxWeight: 24, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 260, cool: 18, radius: 1.7, body: 2.4, scale: 1.1,
    drive: [0.5, 1],   // medium: 2 drive settings
    mass: 3.4, accel: 9, brake: 12.5, turnAccel: 6.5,
    weapons: ['pulse', 'laser', 'laser'],
    utility: 'repair', ultimate: 'sanctuary',
    blurb: 'Best cooling. Repair field grants you and allies a temporary overshield (no hull repair), Sanctuary shelters the whole squad.',
  },
  talon: {
    name: 'TALON', size: 'medium', role: 'Hunter-Killer', color: 0x7c7a52, accent: 0xe6d890,
    crew: ['Brannoch (pilot)', 'Suri (spotter)'],
    hp: 430, speed: 8.8, turn: 4.8, armor: 13, weight: 9, maxWeight: 31, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 230, cool: 16, radius: 1.7, body: 3.3, scale: 1.1,
    drive: [0.5, 1],
    mass: 3.2, accel: 11, brake: 14, turnAccel: 8,
    weapons: ['lbx', 'heavylaser', 'srm'],
    utility: 'targetLock', ultimate: 'overdrive',
    blurb: 'Takes big prey apart. Lock a target and everything you fire hits it harder.',
  },
  bastion: {
    name: 'BASTION', size: 'heavy', role: 'Siege Artillery', color: 0x8a6a34, accent: 0xf0c060,
    crew: ['Sgt. Halloran (pilot)', 'Big Imre (loader)', 'Little Imre (loader)', 'Quill (spotter)'],
    hp: 540, speed: 6.6, turn: 1.6, armor: 18, weight: 17, maxWeight: 54, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 260, cool: 15, radius: 2.05, body: 4.5, scale: 1.28,
    drive: [1 / 3, 2 / 3, 1],
    mass: 5.6, accel: 3.8, brake: 6, turnAccel: 3,
    weapons: ['heavyac', 'ppc', 'lrm'],
    utility: 'brace', ultimate: 'orbitalStrike',
    blurb: 'The slowest mech, the biggest guns. Dig in to fire faster and shrug off hits.',
  },
  hornet: {
    name: 'HORNET', size: 'light', role: 'Jump Harrier', color: 0x8a7a34, accent: 0xffd860,
    crew: ['Tavi (pilot)', 'Tavi\'s Twin (missiles)'],
    hp: 440, speed: 10.4, turn: 6.4, armor: 9, weight: 6.5, maxWeight: 23, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 230, cool: 14, radius: 1.5, body: 1.8, scale: 0.98,
    mass: 2, accel: 21, brake: 25, turnAccel: 19,
    weapons: ['srm', 'autocannon', 'scatter'],
    utility: 'jumpJets', ultimate: 'overdrive',
    blurb: 'Goes over things. Jump Jets carry it out of trouble or on top of someone, then it empties an SRM rack point blank.',
  },
  kestrel: {
    name: 'KESTREL', size: 'light', role: 'Recon', color: 0x6a7c84, accent: 0x9fe6ff,
    crew: ['Wren Adeyo (pilot)', 'The Listener (sensors)'],
    hp: 370, speed: 12, turn: 7.2, armor: 6, weight: 5, maxWeight: 20, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 210, cool: 16, radius: 1.4, body: 1.6, scale: 0.94,
    mass: 1.6, accel: 25, brake: 29, turnAccel: 23,
    weapons: ['laser', 'machinegun', 'machinegun'],
    utility: 'scan', ultimate: 'overdrive',
    blurb: 'The fastest mech, with the widest eyes. Sensor Sweep shows everything around it, even through walls, and makes it easier to hurt.',
  },
  brand: {
    name: 'BRAND', size: 'light', role: 'Firestarter', color: 0x7c3a28, accent: 0xff9040,
    crew: ['Old Ketch (pilot)', 'Smudge (fuel)'],
    hp: 480, speed: 9.4, turn: 5.6, armor: 12, weight: 7.5, maxWeight: 24, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 270, cool: 15, radius: 1.55, body: 1.9, scale: 1.0,
    mass: 2.5, accel: 18, brake: 22, turnAccel: 16,
    weapons: ['flamer', 'flamer', 'scatter'],
    utility: 'smoke', ultimate: 'overdrive',
    blurb: 'Tough for its size, and only happy up close. Walk in under a Smoke Screen, then set the room on fire.',
  },
  anvil: {
    name: 'ANVIL', size: 'medium', role: 'Field Engineer', color: 0x4c6c6e, accent: 0xffb868,
    crew: ['Forewoman Hask (pilot)', 'Bolt (rigger)', 'Nut (rigger)'],
    hp: 480, speed: 8, turn: 4, armor: 14, weight: 10, maxWeight: 31, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 240, cool: 16, radius: 1.75, body: 2.3, scale: 1.12,
    drive: [0.5, 1],
    mass: 3.6, accel: 9, brake: 12, turnAccel: 6.5,
    weapons: ['autocannon', 'mortar', 'laser'],
    utility: 'sentry', ultimate: 'sanctuary',
    blurb: 'Brings its own backup. Drop a Sentry Gun to hold a doorway while the mortar works on the room behind it.',
  },
  // ---- ASCENDANTS: open-frame mechs, no plating at all. Pilots fused with ninites and an unexplained cosmic power. Low hull, big innate shields.
  tempest: {
    name: 'TEMPEST', size: 'medium', role: 'Stormcaller', faction: 'ascendant', color: 0x5d7898, accent: 0x8ff4ff, shieldColor: 0x7fe8ff,
    crew: ['Ysolde Marr (pilot)', 'Kaito Venn (conduit)', 'The Ninite Choir'],
    hp: 210, speed: 9.2, turn: 5.2, armor: 0, weight: 5, maxWeight: 22, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 150, regen: 9, heat: 1.5 }, heatCap: 310, cool: 14, radius: 1.5, body: 1.6, scale: 1.0,
    mass: 1.9, accel: 17, brake: 20, turnAccel: 14,
    weapons: ['arc', 'arc', 'stormbolt'],
    utility: 'staticVeil', ultimate: 'tempest',
    blurb: 'Glass-cannon stormcaller. Chain lightning leaps between enemies, Static Veil doubles shield recovery and shocks attackers, Tempest rains lightning over the field.',
  },
  veil: {
    name: 'VEIL', size: 'light', role: 'Phase Assassin', faction: 'ascendant', color: 0x5a4688, accent: 0xb070ff, shieldColor: 0xb890ff,
    crew: ['Sable Okoro (pilot)', 'Dr. Ibsen Thule (phasewright)', 'The Voice Beneath'],
    hp: 180, speed: 10.6, turn: 6.5, armor: 0, weight: 4, maxWeight: 20, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 120, regen: 9, heat: 1.2 }, heatCap: 250, cool: 13, radius: 1.4, body: 1.5, scale: 0.95,
    mass: 1.5, accel: 22, brake: 26, turnAccel: 20,
    weapons: ['needle', 'needle', 'voidlash'],
    utility: 'phaseShift', ultimate: 'eclipse',
    blurb: 'Fragile assassin. Phase Shift makes you intangible and unseen (no firing), Eclipse slows the whole field while you hit harder and faster.',
  },
  nova: {
    name: 'NOVA', size: 'heavy', role: 'Starfire Pyromancer', faction: 'ascendant', color: 0x84504a, accent: 0xffb040, shieldColor: 0xff7ad0,
    crew: ['Madam Corvane (pilot)', 'Tobias Ash (stokers\' guild)', 'A Thing Wearing the Stars'],
    hp: 290, speed: 7.4, turn: 3.4, armor: 0, weight: 7, maxWeight: 26, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 280, regen: 10, heat: 2.5 }, heatCap: 290, cool: 12, radius: 1.8, body: 2.3, scale: 1.2,
    drive: [0.5, 1],
    mass: 3.0, accel: 9, brake: 12, turnAccel: 6,
    weapons: ['starfire', 'starfire', 'cinderlance'],
    utility: 'gravityWell', ultimate: 'supernova',
    blurb: 'Slow area-denial pyromancer with the biggest shield. Starfire orbs burst wide, Gravity Well drags enemies together, Supernova ends rooms.',
  },
  wisp: {
    name: 'WISP', size: 'light', role: 'Spark Dancer', faction: 'ascendant', color: 0x4f8a86, accent: 0xa8fff0, shieldColor: 0xa8fff0,
    crew: ['Linnet Aro (pilot)', 'Her Own Echo'],
    hp: 160, speed: 11.6, turn: 7.4, armor: 0, weight: 3.5, maxWeight: 17, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 115, regen: 9, heat: 1.1 }, heatCap: 180, cool: 14, radius: 1.35, body: 1.45, scale: 0.92,
    mass: 1.3, accel: 26, brake: 30, turnAccel: 24,
    weapons: ['stormbolt', 'arc'],
    utility: 'blink', ultimate: 'tempest',
    blurb: 'The thinnest frame in the war. Blink through a crowd and leave lightning behind.',
  },
  cinder: {
    name: 'CINDER', size: 'light', role: 'Ember Duelist', faction: 'ascendant', color: 0x7a3626, accent: 0xff7a38, shieldColor: 0xffa060,
    crew: ['Ruk Vashti (pilot)', 'The Last Coal'],
    hp: 220, speed: 10.2, turn: 6.4, armor: 0, weight: 4.5, maxWeight: 21, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 170, regen: 10, heat: 1.4 }, heatCap: 280, cool: 13, radius: 1.45, body: 1.55, scale: 0.98,
    mass: 1.8, accel: 21, brake: 24, turnAccel: 18,
    weapons: ['cinderlance', 'cinderlance', 'needle'],
    utility: 'emberTrail', ultimate: 'supernova',
    blurb: 'Runs hot and leaves the floor burning. Lances cut straight through armor.',
  },
  oracle: {
    name: 'ORACLE', size: 'medium', role: 'Void Seer', faction: 'ascendant', color: 0x3e5a50, accent: 0xffe6a0, shieldColor: 0xffe6a0,
    crew: ['Mother Issoria (pilot)', 'Two Blind Scribes', 'What They Saw'],
    hp: 240, speed: 8.4, turn: 4.4, armor: 0, weight: 6, maxWeight: 25, noPlating: true, core: { plating: 'none', cooler: 'none', shield: 'none' },
    innateShield: { max: 190, regen: 8, heat: 1.9 }, heatCap: 260, cool: 14, radius: 1.65, body: 1.9, scale: 1.1,
    drive: [0.5, 1],
    mass: 2.6, accel: 11, brake: 14, turnAccel: 8,
    weapons: ['voidlash', 'voidlash', 'starfire'],
    utility: 'gravityWell', ultimate: 'eclipse',
    blurb: 'Drags enemies into a Gravity Well, then cuts down the whole line.',
  },
  // ---- BIOIDS: grown, not built. The body is alive but empty; a creature seals itself inside and becomes its mind.
  // Huge hulls, no healing of their own. They never shut down from heat: past the limit it burns the hull (combat.js _burn). meleeMult = melee damage.
  skitter: {
    name: 'SKITTER', size: 'light', role: 'Bioid Hunter', faction: 'mutant', color: 0x8a5a4a, accent: 0xff9a6a,
    crew: ['Nhim (assimilated)', 'The Second Heartbeat'],
    hp: 940, speed: 12.6, turn: 8.2, armor: 2, weight: 4, maxWeight: 14, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 190, cool: 14, radius: 1.35, body: 2.4, scale: 0.92,
    meleeMult: 1.15,
    mass: 1.4, accel: 30, brake: 34, turnAccel: 26,
    weapons: ['claws', 'bonespur'],
    utility: 'pounce', ultimate: 'rampage',
    blurb: 'A light Bioid: the fastest thing on two legs. Tiny weight limit. Pounce onto prey and rake it with claws. Two more bone arms can grow out of its open ribs.',
  },
  behemoth: {
    name: 'BEHEMOTH', size: 'heavy', role: 'Bioid Hulk', faction: 'mutant', color: 0x6a5a48, accent: 0xffb070,
    crew: ['Old Maro (assimilated)', 'Something That Was His Dog', 'The Marrow Choir'],
    hp: 1560, speed: 7.8, turn: 2.6, armor: 8, weight: 15, maxWeight: 56, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 210, cool: 11, radius: 2, body: 3, scale: 1.25,
    meleeMult: 1.25,
    drive: [0.5, 1],
    mass: 4.6, accel: 7, brake: 8, turnAccel: 5,
    weapons: ['maul', 'acidspitter', 'sporepod'],
    utility: 'regrow', ultimate: 'rampage',
    blurb: 'A hulking Bioid: the most hull and the highest weight limit of any body. Wade in, swing the maul, and regrow what you lose.',
  },
  harrow: {
    name: 'HARROW', size: 'medium', role: 'Bioid Reaper', faction: 'mutant', color: 0x7a6a50, accent: 0xffc07a,
    crew: ['Teodra (assimilated)', 'The Many Knives'],
    hp: 1080, speed: 10, turn: 5.6, armor: 5, weight: 8, maxWeight: 29, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 200, cool: 13, radius: 1.65, body: 2.4, scale: 1.08,
    meleeMult: 1.2,
    mass: 2.9, accel: 17, brake: 18, turnAccel: 13,
    weapons: ['claws', 'claws', 'bonespur'],
    utility: 'pounce', ultimate: 'rampage',
    blurb: 'All blades. Pounce into a pack, shred it, and fire bone at whatever runs.',
  },
  vitriol: {
    name: 'VITRIOL', size: 'medium', role: 'Bioid Blightcaster', faction: 'mutant', color: 0x5f6a3e, accent: 0xc8ff5a,
    crew: ['Doctor Pell (assimilated)', 'His Garden'],
    hp: 1080, speed: 8.8, turn: 4.2, armor: 5, weight: 9, maxWeight: 30, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 230, cool: 14, radius: 1.75, body: 2.6, scale: 1.1,
    meleeMult: 1.1,
    drive: [0.5, 1],
    mass: 3.4, accel: 11, brake: 12, turnAccel: 7,
    weapons: ['acidspitter', 'acidspitter', 'sporepod'],
    utility: 'regrow', ultimate: 'rampage',
    blurb: 'A walking blight. Acid eats through armor and spores rot the ground.',
  },
  gorehorn: {
    name: 'GOREHORN', size: 'heavy', role: 'Bioid Ram', faction: 'mutant', color: 0x7a4030, accent: 0xff9060,
    crew: ['Captain Dree (assimilated)', 'The Red Thing'],
    hp: 1400, speed: 8.6, turn: 2.8, armor: 8, weight: 14, maxWeight: 50, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 210, cool: 12, radius: 1.95, body: 3.3, scale: 1.22,
    meleeMult: 1.3,
    drive: [0.5, 1],
    mass: 4.8, accel: 8, brake: 8, turnAccel: 5.5,
    weapons: ['maul', 'maul', 'bonespur'],
    utility: 'charge', ultimate: 'rampage',
    blurb: 'Horns first. Charge through a line of enemies, then swing two mauls.',
  },
  matriarch: {
    name: 'MATRIARCH', size: 'heavy', role: 'Bioid Brood Mother', faction: 'mutant', color: 0x7a5668, accent: 0xff9ac0,
    crew: ['Sister Oriel (assimilated)', 'Her Unborn'],
    hp: 1280, speed: 7.2, turn: 2.8, armor: 5, weight: 14, maxWeight: 52, core: { plating: 'none', cooler: 'none', shield: 'none' }, heatCap: 240, cool: 14, radius: 2, body: 3.3, scale: 1.24,
    meleeMult: 1.15,
    drive: [0.5, 1],
    mass: 4.4, accel: 7, brake: 8, turnAccel: 5,
    weapons: ['sporepod', 'sporepod', 'acidspitter'],
    utility: 'regrow', ultimate: 'rampage',
    blurb: 'Buries the field in spores and lets them rot. Room for six growths.',
  },
};

// How much each mech sees, in degrees around where it faces; the rest is a blind spot. front: also blind over this many degrees dead ahead (eyes on the sides).
const VIEW = { hornet: 180, kestrel: 270, brand: 155, anvil: 180, bulwark: 155, bastion: 155, mender: 155, jackal: 180, talon: 180, wraith: 120, nova: 155, cinder: 155, oracle: 360, veil: 210, wisp: 210, tempest: 210, matriarch: 240, gorehorn: 210, behemoth: 210, harrow: 210, vitriol: 100, skitter: 330 };
for (const id in VIEW) CHASSIS[id].view = VIEW[id];
CHASSIS.skitter.viewFront = 20;   // its guns and claws cannot reach into that gap either (combat.js _fireWeapons)
// Hardpoints on each body. `weapons` above only fills the first few; the rest start empty and grow or bolt on a visible mount when used.
const SLOTS = { hornet: 4, kestrel: 4, brand: 4, anvil: 5, bulwark: 5, bastion: 6, mender: 4, jackal: 4, talon: 5, wraith: 4, tempest: 4, veil: 4, nova: 5, wisp: 2, cinder: 4, oracle: 5, skitter: 4, harrow: 5, vitriol: 5, behemoth: 5, gorehorn: 5, matriarch: 6 };
for (const id in SLOTS) CHASSIS[id].slots = SLOTS[id];
export const slotList = (ch) => Array.from({ length: ch.slots }, (_, i) => ch.weapons[i] || null);   // starting weapon per hardpoint, null = empty
// cosines of the edges of a view: in sight when a <= cos(angle off the nose) <= b. slack: widen by this angle (radians)
export const viewEdges = (ch, slack = 0) => { const h = Math.min(Math.PI, (ch.view || 360) * Math.PI / 360 + slack), f = (ch.viewFront || 0) * Math.PI / 360 - slack; return [h >= Math.PI ? -2 : Math.cos(h), f > 0 ? Math.cos(f) : 2]; };
export const viewText = (ch) => ch.viewFront ? `both sides, blind ${ch.viewFront}\u00B0 ahead and ${360 - ch.view}\u00B0 behind` : ch.view >= 360 ? 'all around' : ch.view + '\u00B0 ahead';

// Roster order for menus: by type, then light to heavy. rosterOf(ids) -> [{ fac, label, ids }], empty types left out.
for (const id in CHASSIS) { const c = CHASSIS[id], w = { light: 1, medium: 2, heavy: 3 }[c.size]; MECH_WT['mech_' + id] = w; ENEMY_KINDS['mech_' + id] = { cost: 6 + w * 3, minDepth: 99, faction: c.faction === 'mutant' ? 'bioid' : c.faction || 'machine', mech: id, label: c.name }; }
export const SIZE_NAME = { light: 'Light', medium: 'Medium', heavy: 'Heavy' };
const _SIZE = ['light', 'medium', 'heavy'];
export const rosterOf = (ids) => [['machine', 'MECHS'], ['ascendant', 'ASCENDANTS'], ['mutant', 'BIOIDS']].map(([fac, label]) => ({ fac, label,
  ids: ids.filter(id => (CHASSIS[id].faction || 'machine') === fac).sort((a, b) => _SIZE.indexOf(CHASSIS[a].size) - _SIZE.indexOf(CHASSIS[b].size)) })).filter(g => g.ids.length);

// =============================================================================================
// v4 COMPONENTS: typed, rarity-scaled mech parts. Loot drops components; the player ENABLES any number of owned
// components per type (limited by COMP_TYPES[type].max and the chassis weight budget) in the LOADOUT tab.
// component = { id, type, base (model id), name, rarity (RARITY index), weight, stats:{...}, special: null | {id,name,desc,v}, value }
// stats keys: armor, cool (flat +cooling/s), shieldMax, shieldRegen, shieldHeat (flat) and additive fractions
// hpMult, heatCapMult, coolMult, speedMult, rangeMult, cdrMult, dmgMult (0.06 = +6%).
// =============================================================================================
export const WEAPON_WEIGHT = { autocannon: 3, missiles: 5, railgun: 6, pulse: 2, scatter: 2.5, laser: 2, beamlaser: 4.5,
  machinegun: 1.5, heavyac: 6.5, lbx: 4.5, heavylaser: 4, ppc: 5.5, flamer: 1.5, mortar: 4, srm: 5, lrm: 7.5, thunderbolt: 7.5, siege: 11,
  arc: 2, stormbolt: 2.5, needle: 1.5, voidlash: 2.5, starfire: 3, cinderlance: 3.5,
  claws: 1.5, maul: 4, sporepod: 3, bonespur: 2.5, acidspitter: 2.5 };
// weapon CLASS: 'machine' = guns, 'ascendant' = arcane, 'mutant' = Bioid growths
export const MISSILES = ['missiles', 'srm', 'lrm', 'thunderbolt', 'siege'], MELEE = ['claws', 'maul'];
export const WEAPON_CLASS = { autocannon: 'machine', missiles: 'machine', railgun: 'machine', pulse: 'machine', scatter: 'machine', laser: 'machine', beamlaser: 'machine',
  machinegun: 'machine', heavyac: 'machine', lbx: 'machine', heavylaser: 'machine', ppc: 'machine', flamer: 'machine', mortar: 'machine', srm: 'machine', lrm: 'machine', thunderbolt: 'machine', siege: 'machine',
  arc: 'ascendant', stormbolt: 'ascendant', needle: 'ascendant', voidlash: 'ascendant', starfire: 'ascendant', cinderlance: 'ascendant',
  claws: 'mutant', maul: 'mutant', sporepod: 'mutant', bonespur: 'mutant', acidspitter: 'mutant' };
export const WEAPON_NAMES = { autocannon: 'Autocannon', missiles: 'Missile Pod', railgun: 'Railgun', pulse: 'Pulse', scatter: 'Scattergun', laser: 'Laser', beamlaser: 'Beam Laser',
  machinegun: 'Machine Gun', heavyac: 'Heavy Autocannon', lbx: 'LB-X Cannon', heavylaser: 'Heavy Laser', ppc: 'Particle Cannon', flamer: 'Flamer', mortar: 'Mech Mortar', srm: 'SRM Rack', lrm: 'LRM Rack', thunderbolt: 'Thunderbolt', siege: 'Siege Missile',
  arc: 'Arc Coil', stormbolt: 'Stormbolt', needle: 'Needles', voidlash: 'Voidlash', starfire: 'Starfire', cinderlance: 'Cinder Lance',
  claws: 'Rending Claws', maul: 'Bone Maul', sporepod: 'Spore Pod', bonespur: 'Bone Spur', acidspitter: 'Acid Spitter' };
export const CLASS_LABEL = { machine: 'MECH', ascendant: 'ARCANE', mutant: 'BIOID' };
// SUPERS: a chassis' ultimate is a swappable item (slotKind 'super', base = ability id). Class decides who can mount it (same canMount rules as weapons).
export const ABILITY_CLASS = { orbitalStrike: 'machine', overdrive: 'machine', sanctuary: 'machine', deadeye: 'machine', tempest: 'ascendant', eclipse: 'ascendant', supernova: 'ascendant', rampage: 'mutant' };
export const SUPER_WEIGHT = { orbitalStrike: 3, overdrive: 1.5, sanctuary: 2, deadeye: 2, tempest: 2, eclipse: 2, supernova: 3, rampage: 2.5 };
export const SUPER_NAMES = { orbitalStrike: 'Orbital Strike', overdrive: 'Overdrive', sanctuary: 'Sanctuary', deadeye: 'Deadeye', tempest: 'Tempest', eclipse: 'Eclipse', supernova: 'Supernova', rampage: 'Feral Rampage' };
export const isSuper = (it) => !!it && it.slotKind === 'super';
const _SYS_HAS = (sys, id) => Array.isArray(sys) ? sys.includes(id) : !!(sys && sys[id]);
// Why `weapon` (item or base id) cannot be mounted on the chassis with these enabled systems; '' if it can.
export function mountReason(chassisId, weapon, sys) {
  const base = typeof weapon === 'string' ? weapon : weapon && weapon.base, cls = WEAPON_CLASS[base] || ABILITY_CLASS[base], ch = CHASSIS[chassisId];
  if (!cls || !ch) return 'unknown weapon';
  const fac = ch.faction || 'machine';
  if (cls === 'mutant') return fac === 'mutant' || _SYS_HAS(sys, 'biograft') ? '' : 'needs Biograft Harness';
  if (cls === 'machine') return fac !== 'ascendant' || _SYS_HAS(sys, 'gunrig') ? '' : 'needs Gun Mount Rig';
  if (cls === 'ascendant') return fac === 'ascendant' || (fac === 'machine' && _SYS_HAS(sys, 'aether')) ? '' : fac === 'mutant' ? 'Bioids cannot channel arcane' : 'needs Aether Adapter';
  return 'incompatible';
}
export const canMount = (chassisId, weapon, sys) => mountReason(chassisId, weapon, sys) === '';
// DAMAGE TYPES: electric and melting are strong against one thing and normal against the rest. The same rules hold for the player and for enemies.
export const SHOCK_MULT = 1.5;   // electric against shields
export const MELT_PASS = 0.5;   // melting: share of the armor it ignores
export const DMG_TYPES = {
  raw:   { name: 'Raw', vs: '', bonus: '', color: 0xff5040, css: '#ff9a78' },   // plain damage: no bonus
  shock: { name: 'Electric', vs: 'Shields', bonus: `+${Math.round((SHOCK_MULT - 1) * 100)}%`, color: 0x9ff6ff, css: '#9fe8f8' },
  melt:  { name: 'Melting', vs: 'Armor', bonus: 'ignores half', color: 0xff8a30, css: '#ffb060' },
};
export const dmgType = (el) => (el && el.shock ? 'shock' : el && el.melt ? 'melt' : 'raw');
export const SHIELD_LOCK = 10; // seconds offline after a shield breaks
export const SHIELD_WAIT = 8;   // seconds without being hit before a shield starts to recharge
export const SHIELD_CLAIM = 0.28, CLAIM_MAX = 0.5;   // a raised shield holds this much heat per point of shield, up to half the heat bar

export const COMP_TYPES = {
  plating:   { name: 'Armor Plating', icon: '\u{1F6E1}\uFE0F', max: 2, sec: [['hpMult', 0.03], ['speedMult', 0.02]] },
  cooling:   { name: 'Cooling System', icon: '\u2744\uFE0F', max: 3, sec: [['heatCapMult', 0.04], ['coolMult', 0.04]] },
  shield:    { name: 'Shield Generator', icon: '\u{1F535}', max: 2, sec: [['shieldRegen', 1.2], ['hpMult', 0.03]] },
  reactor:   { name: 'Reactor', icon: '\u2622\uFE0F', max: 2, sec: [['coolMult', 0.04], ['dmgMult', 0.03]] },
  servo:     { name: 'Servo Frame', icon: '\u2699\uFE0F', max: 2, sec: [['cdrMult', 0.04], ['heatCapMult', 0.03]] },
  weaponmod: { name: 'Weapon Mod', icon: '\u{1F52B}', max: 3, sec: [['cdrMult', 0.03], ['heatCapMult', 0.03]] },
  system:    { name: 'Device', icon: '\u{1F4BE}', max: 4, sec: [] },   // secondary systems (radar, reader...): found as loot; rarity = stronger effect + less heat
  weapon:    { name: 'Weapon', icon: '\u{1F52B}', max: 99, sec: [] },   // equipped per hardpoint (profile.loadouts[c].weapons), not enabled via toggleItem
};
export const COMP_ORDER = ['plating', 'cooling', 'shield', 'reactor', 'servo', 'weaponmod', 'system'];   // enable-able dropdown types ('weapon' is separate)
// drop weights per type
export const COMP_DROP = { plating: 22, cooling: 22, shield: 18, reactor: 12, servo: 14, weaponmod: 12, system: 16, weapon: 20 };

// base models: stats are the common-rarity numbers (old CORE_PARTS numbers reused as the starting point)
export const MODELS = {
  plating: [
    { id: 'light', name: 'Light Plating', weight: 3, stats: { armor: 3.85 } },
    { id: 'reinforced', name: 'Reinforced Plating', weight: 7, stats: { armorSide: 17.3 } },
    { id: 'siege', name: 'Siege Plating', weight: 13, stats: { armorFront: 23.1 } },
  ],
  cooling: [
    { id: 'light', name: 'Light Cooling System', weight: 1.2, stats: { cool: 1.8 } },
    { id: 'fins', name: 'Radiator Fins', weight: 2, stats: { cool: 3 } },
    { id: 'loop', name: 'Coolant Loop', weight: 4.5, stats: { cool: 6 } },
    { id: 'cryo', name: 'Cryo Core', weight: 8.5, stats: { cool: 10 } },
  ],
  shield: [
    { id: 'buckler', name: 'Buckler Cell', weight: 2.5, stats: { shieldMax: 90, shieldRegen: 3, shieldHeat: 2 } },
    { id: 'regen', name: 'Regen Cell', weight: 4, stats: { shieldMax: 70, shieldRegen: 9, shieldHeat: 3.5 } },
    { id: 'aegis', name: 'Aegis Generator', weight: 5.5, stats: { shieldMax: 180, shieldRegen: 4, shieldHeat: 4 } },
    { id: 'bastion', name: 'Bastion Matrix', weight: 10, stats: { shieldMax: 320, shieldRegen: 5.5, shieldHeat: 7 } },
  ],
  reactor: [
    { id: 'tap', name: 'Auxiliary Tap', weight: 2, stats: { cdrMult: 0.06 } },
    { id: 'fusion', name: 'Fusion Core', weight: 5, stats: { cdrMult: 0.04, heatCapMult: 0.08 } },
    { id: 'zeropoint', name: 'Zero-Point Cell', weight: 8, stats: { cdrMult: 0.1, heatCapMult: 0.04 } },
  ],
  servo: [
    { id: 'frame', name: 'Servo Frame', weight: 2, stats: { speedMult: 0.05 } },
    { id: 'myomer', name: 'Myomer Bundle', weight: 4, stats: { speedMult: 0.07, hpMult: 0.05 } },
    { id: 'gyro', name: 'Gyro Actuators', weight: 3, stats: { speedMult: 0.04, cdrMult: 0.04 } },
  ],
  weaponmod: [
    { id: 'lens', name: 'Focus Lens', weight: 1.5, stats: { rangeMult: 0.08 } },
    { id: 'barrel', name: 'Overbored Barrel', weight: 3, stats: { dmgMult: 0.08 } },
    { id: 'feed', name: 'Feed Assembly', weight: 2.5, stats: { dmgMult: 0.05, rangeMult: 0.04 } },
    { id: 'rack', name: 'Missile Magazine', weight: 3, stats: { missileAdd: 1, missileRate: 0.05 } },   // garage levels: faster reload, then damage, then both (rackLevel)
  ],
  system: [],   // filled from SYSTEMS below
  // weapons: base stats are neutral (modifiers are generated per item by makeWeapon); weight from WEAPON_WEIGHT
  weapon: Object.keys(WEAPON_WEIGHT).map(id => ({ id, name: WEAPON_NAMES[id], weight: WEAPON_WEIGHT[id], wclass: WEAPON_CLASS[id], stats: {} })),
};

// Specials: legendary (rarely epic) components carry one. Implemented in combat.js (all keyed off Mech.st.sp[id] = v).
export const SPECIALS = {
  plating: [{ id: 'reactive', name: 'Reactive Plating', desc: (v) => `Hits that reach the hull detonate outward: ${Math.round(v * 100)}% of the damage is thrown back at enemies within 7m.`, v: [0.5, 0.8] }],
  cooling: [{ id: 'flameConv', name: 'Flame Converter', desc: (v) => `Routes waste heat into the guns: up to +${Math.round(v * 100)}% weapon damage as the mech runs hot (scales with heat).`, v: [0.3, 0.5] }],
  shield: [{ id: 'overcharge', name: 'Overcharge Capacitor', desc: (v) => `When the shield breaks it discharges a shockwave for ${Math.round(v)} damage to everything within 10m.`, v: [90, 160] }],
  reactor: [{ id: 'siphon', name: 'Heat Siphon', desc: (v) => `Every kill vents ${Math.round(v)} heat from the mech.`, v: [8, 14] }],
  servo: [{ id: 'phase', name: 'Phase Servos', desc: (v) => `A heavy hit phases the mech out: ${v.toFixed(1)}s of invulnerability (10s recharge).`, v: [0.5, 0.9] }],
  weaponmod: [{ id: 'rampage', name: 'Rampage Loader', desc: (v) => `Each kill grants +${Math.round(v * 100)}% damage for 4s, stacking up to 5 times.`, v: [0.06, 0.1] }],
};

export const STAT_LABEL = {
  armor: ['All-Side Armor', 0], armorFront: ['Front Armor', 0], armorSide: ['Side Armor', 0], armorRear: ['Rear Armor', 0], cool: ['Cooling/s', 1], shieldMax: ['Shield', 0], shieldRegen: ['Recharge/s', 1], shieldHeat: ['Heat/s', 1],
  hpMult: ['Hull', 2], heatCapMult: ['Heat Cap', 2], coolMult: ['Cooling Eff.', 2], speedMult: ['Speed', 2], rangeMult: ['Range', 2], cdrMult: ['Ability Recharge', 2], dmgMult: ['Damage', 2], missileAdd: ['Missile Uses', 0], missileRate: ['Missile Reload Speed', 2], missileDmg: ['Missile Damage', 2],
  sysPower: ['Device Effect', 2], sysHeat: ['Device Heat', 2],
  rateMult: ['Fire Rate', 2], heatMult: ['Weapon Heat', 2], powerMult: ['Power', 2], chargeMult: ['Charge Rate', 2],
};
// Devices whose strength grows with rarity and garage levels: what the bonus really amounts to. Devices not listed simply work or don't, so theirs only run cooler.
const SYS_GAIN = {
  radarClose: (p) => `${Math.round(22.5 * (1 + 0.5 * p))}m Range`, radarMid: (p) => `${Math.round(39 * (1 + 0.5 * p))}m Range`, radarFar: (p) => `${Math.round(60 * (1 + 0.5 * p))}m Range`,
  actuators: (p) => `+${Math.round(40 * (1 + p))}% Acceleration`, servos: (p) => `+${Math.round(12 * (1 + p))}% Top Speed`,
  stabilizers: (p) => `+${Math.round(20 * (1 + p))}% Turn Rate`, targeting: (p) => `\u2212${Math.round(Math.min(0.7, 0.35 * (1 + p)) * 100)}% Spread`,
};
const pct1 = (v) => { const p = Math.abs(v * 100); return p < 9.95 ? +p.toFixed(1) : Math.round(p); };   // small bonuses keep a decimal, so an upgrade always shows
export function statLines(stats, base) {   // base: device id, needed to describe a device's effect
  const out = [], sg = (v) => (v < 0 ? '\u2212' : '+');
  if (SYS_GAIN[base]) out.push(SYS_GAIN[base]((stats || {}).sysPower || 0));
  for (const k in stats || {}) { const l = STAT_LABEL[k]; if (!l || k === 'sysPower') continue; const v = stats[k]; if (!v) continue; out.push(l[1] === 2 ? `${sg(v)}${pct1(v)}% ${l[0]}` : l[1] === 1 ? `${sg(v)}${Math.abs(+v.toFixed(1))} ${l[0]}` : `${sg(v)}${Math.abs(Math.round(v))} ${l[0]}`); }
  return out;
}

const PREFIX = [[''], ['Salvaged', 'Refurbished', 'Standard-Issue', 'Field-Patched'], ['Military-Grade', 'Prototype', 'Tuned', 'Hardened'],
  ['Experimental', 'Black-Ops', 'Kharon-Forged', 'Overbuilt'], ["Warden's", 'Ancestral', 'Apex', 'Starforged']];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const R3 = (v) => Math.round(v * 1000) / 1000;
let COMP_N = 0;
const _rscale = (ri) => 1 + (RARITY[ri].mult - 1) * 0.4; // damped rarity scaling: x1, 1.24, 1.56, 1.96, 2.6

// Build a component. r = rng function (0..1). opts: {id, special: false to forbid, vary: false for deterministic numbers}
export function makeComponent(type, baseId, ri, tier, r, opts = {}) {
  r = r || Math.random; ri = Math.max(0, Math.min(RARITY.length - 1, ri | 0)); tier = Math.max(1, tier | 0 || 1);
  if (type === 'weapon') return ABILITY_CLASS[baseId] ? makeSuper(baseId, ri, tier, r, opts) : makeWeapon(baseId, ri, tier, r, opts);
  const list = MODELS[type], m = list.find(x => x.id === baseId) || list[0];
  const sc = _rscale(ri) * (1 + 0.05 * (tier - 1)), vary = opts.vary === false ? () => 1 : () => 0.92 + r() * 0.16;
  const stats = {};
  for (const k in m.stats) { const v = m.stats[k] * sc * vary(); stats[k] = (STAT_LABEL[k][1] === 0) ? Math.round(v) : R3(v); }
  if (type === 'system' && ri > 0) { stats.sysPower = [0, 0.15, 0.3, 0.5, 0.8][ri]; stats.sysHeat = -[0, 0.08, 0.16, 0.24, 0.32][ri]; }
  const nSec = ri >= 4 ? 2 : ri >= 2 ? 1 : 0, pool = COMP_TYPES[type].sec.filter(s => !(s[0] in stats));
  for (let i = 0; i < nSec && pool.length; i++) { const s = pool.splice(Math.floor(r() * pool.length), 1)[0]; stats[s[0]] = R3(s[1] * (0.6 + 0.25 * ri) * vary()); }
  let special = null;
  if (opts.special !== false && SPECIALS[type] && (ri >= 4 || (ri === 3 && r() < 0.15))) {
    const sp = SPECIALS[type][Math.floor(r() * SPECIALS[type].length)], v = R3(sp.v[0] + (sp.v[1] - sp.v[0]) * (ri >= 4 ? 0.4 + r() * 0.6 : r() * 0.5));
    special = { id: sp.id, name: sp.name, desc: sp.desc(v), v };
  }
  const weight = Math.round(m.weight * (1 - 0.035 * ri) * 10) / 10;
  const pre = PREFIX[ri][Math.floor(r() * PREFIX[ri].length)];
  const name = (pre ? pre + ' ' : '') + m.name + ' Mk.' + ROMAN[Math.min(9, Math.max(0, tier - 1 + (ri >> 1)))];
  const value = Math.max(5, Math.round((4 + m.weight * 1.5) * [1, 1.8, 3, 5, 8][ri] * (1 + 0.1 * (tier - 1)) * (special ? 1.4 : 1)));
  return { id: opts.id || ('c' + Date.now().toString(36) + '_' + (COMP_N++) + '_' + Math.floor(r() * 1e6).toString(36)), type, base: m.id, name, rarity: ri, weight, stats, special, value, ...(type === 'plating' ? { av: PLATE_V } : null) };
}
// Weapon item. stats are ADDITIVE fractions (dmgMult 0.12 = +12% damage; heatMult -0.1 = 10% less heat per shot; rateMult +0.1 = +10% fire rate).
// Commons are neutral; mid rarities carry a tradeoff profile; legendary stacks gains with little cost. Epic (15%) / legendary roll a special.
const _WPROF = [   // [stat, factor of magnitude]
  [['dmgMult', 1], ['heatMult', 0.5]],                  // hot rounds: +dmg, +heat
  [['heatMult', -0.9], ['dmgMult', 0.15]],              // efficient: cooler, a touch stronger
  [['rateMult', 1], ['heatMult', 0.4]],                 // rapid: +rate, +heat
  [['rangeMult', 1], ['dmgMult', 0.25], ['rateMult', -0.15]],   // long barrel: +range, slower
];
const _WPROF_TOP = [[['dmgMult', 1], ['rateMult', 0.5], ['heatMult', -0.3]], [['dmgMult', 0.8], ['rangeMult', 0.6], ['heatMult', -0.4]], [['rateMult', 0.9], ['dmgMult', 0.6], ['heatMult', -0.2]]];
// missile racks saved before they got heavier: rescaled once (mw marks the new weight)
const OLD_MSL = { missiles: 3.5, srm: 3, lrm: 5, thunderbolt: 5, siege: 8 };
const fixMissiles = (list) => { for (const it of list) if (it && it.type === 'weapon' && OLD_MSL[it.base] && !it.mw) { it.weight = Math.round(it.weight * WEAPON_WEIGHT[it.base] / OLD_MSL[it.base] * 10) / 10; it.mw = 1; } };
export function makeWeapon(baseId, ri, tier, r, opts = {}) {
  r = r || Math.random; ri = Math.max(0, Math.min(RARITY.length - 1, ri | 0)); tier = Math.max(1, tier | 0 || 1);
  const list = MODELS.weapon, m = list.find(x => x.id === baseId) || list[0], vary = opts.vary === false ? () => 1 : () => 0.9 + r() * 0.2;
  const stats = {};
  if (ri > 0) {
    const mag = [0, 0.07, 0.12, 0.2, 0.32][ri] * (1 + 0.03 * (tier - 1));
    const prof = ri >= 4 ? _WPROF_TOP[Math.floor(r() * _WPROF_TOP.length)] : _WPROF[Math.floor(r() * _WPROF.length)];
    for (const [k, f] of prof) { const v = R3(mag * f * vary()); if (v) stats[k] = v; }
  }
  let special = null;
  const tbl = typeof WEAPON_SPECIALS !== 'undefined' && WEAPON_SPECIALS ? Object.values(WEAPON_SPECIALS) : [];
  if (opts.special !== false && tbl.length && (ri >= 4 || (ri === 3 && r() < 0.15))) {
    const pool = tbl.filter(s => (!s.classes || s.classes.includes(m.wclass)) && (!s.missile || MISSILES.includes(m.id)) && !(NO_SPECIAL[s.id] || []).includes(m.id));
    if (pool.length) { const sp = pool[Math.floor(r() * pool.length)]; special = { id: sp.id, name: sp.name, desc: typeof sp.desc === 'function' ? sp.desc(1) : sp.desc }; }
  }
  const weight = Math.round(m.weight * (0.95 + r() * 0.1) * 10) / 10;
  const pre = PREFIX[ri][Math.floor(r() * PREFIX[ri].length)];
  const name = (pre ? pre + ' ' : '') + m.name + ' Mk.' + ROMAN[Math.min(9, Math.max(0, tier - 1 + (ri >> 1)))];
  const value = Math.max(5, Math.round((4 + m.weight * 1.5) * [1, 1.8, 3, 5, 8][ri] * (1 + 0.1 * (tier - 1)) * (special ? 1.4 : 1)));
  return { id: opts.id || ('w' + Date.now().toString(36) + '_' + (COMP_N++) + '_' + Math.floor(r() * 1e6).toString(36)), type: 'weapon', base: m.id, wclass: m.wclass, name, rarity: ri, weight: opts.vary === false ? m.weight : weight, stats, special, value, ...(OLD_MSL[m.id] ? { mw: 1 } : {}) };
}
// Super (ultimate) item: stats are additive fractions: powerMult (damage / duration / area scaling), chargeMult (faster meter charge).
export const SUPER_MODELS = Object.keys(ABILITY_CLASS).filter(id => id !== 'deadeye').map(id => ({ id, name: SUPER_NAMES[id], weight: SUPER_WEIGHT[id], wclass: ABILITY_CLASS[id] }));
export function makeSuper(baseId, ri, tier, r, opts = {}) {
  r = r || Math.random; ri = Math.max(0, Math.min(RARITY.length - 1, ri | 0)); tier = Math.max(1, tier | 0 || 1);
  const m = SUPER_MODELS.find(x => x.id === baseId) || SUPER_MODELS[0], vary = opts.vary === false ? () => 1 : () => 0.9 + r() * 0.2;
  const stats = {};
  if (ri > 0) { const mag = [0, 0.08, 0.15, 0.25, 0.4][ri] * (1 + 0.03 * (tier - 1)); stats.powerMult = R3(mag * vary()); stats.chargeMult = R3(mag * (ri >= 4 ? 0.8 : 0.5) * vary()); }
  const weight = opts.vary === false ? m.weight : Math.round(m.weight * (0.95 + r() * 0.1) * 10) / 10;
  const pre = PREFIX[ri][Math.floor(r() * PREFIX[ri].length)];
  const name = (pre ? pre + ' ' : '') + m.name + ' Mk.' + ROMAN[Math.min(9, Math.max(0, tier - 1 + (ri >> 1)))];
  const value = Math.max(10, Math.round((8 + m.weight * 4) * [1, 1.8, 3, 5, 8][ri] * (1 + 0.1 * (tier - 1))));
  return { id: opts.id || ('s' + Date.now().toString(36) + '_' + (COMP_N++) + '_' + Math.floor(r() * 1e6).toString(36)), type: 'weapon', slotKind: 'super', base: m.id, wclass: m.wclass, name, rarity: ri, weight, stats, special: null, value };
}
// Combat loadout entry for a super item: real multipliers
export const superEntry = (it) => ({ id: it.base, powerMult: 1 + ((it.stats || {}).powerMult || 0), chargeMult: 1 + ((it.stats || {}).chargeMult || 0), rarity: it.rarity | 0 });
// Combat loadout entry for one weapon item (multipliers, not fractions)
export function weaponEntry(it) {
  const s = it.stats || {};
  return { id: it.base, dmgMult: 1 + (s.dmgMult || 0), rateMult: 1 + (s.rateMult || 0), heatMult: Math.max(0.2, 1 + (s.heatMult || 0)), rangeMult: 1 + (s.rangeMult || 0), special: it.special ? it.special.id : null, rarity: it.rarity | 0 };
}
export function modelName(it) { const l = MODELS[it.type]; const m = l && l.find(x => x.id === it.base); return m ? m.name : it.name; }

// Chassis defaults (CHASSIS[x].core = {plating, cooler, shield}) become common starter items, auto-enabled.
const _CORE_TYPE = { plating: 'plating', cooler: 'cooling', shield: 'shield' };
export function starterItemsFor(chassisId) {
  const ch = CHASSIS[chassisId], out = [];
  for (const k in (ch && ch.core) || {}) { const t = _CORE_TYPE[k], b = ch.core[k]; if (t && b && b !== 'none') out.push(makeComponent(t, b, 0, 1, () => 0.5, { id: `st_${chassisId}_${t}`, vary: false, special: false })); }
  return out;
}

// ---- MECH RARITY. mech record = profile.mechs[chassisId] = { rarity, sk, bought, pts } (sk = skill web nodes, skilltree.js); none = the base version.
// A chassis' normal stats are its lowest rarity; every rarity step above that adds to them. The skill web multiplies the result, gear included (computeStats).
export const MECH_BASE_RARITY = {};   // chassis whose lowest version is above Common (none now: the heavies have a Common version again)
const _MECH_STEP = { hp: 0.12, heatCap: 0.07, cool: 0.1, maxWeight: 0.1, speed: 0.04, turn: 0.04 };   // per rarity step
export const GEAR_UP_MAX = 3;
export const mechOf = (profile, cid) => ((profile && profile.mechs) || {})[cid] || null;
export const mechRarity = (cid, mech) => Math.max(MECH_BASE_RARITY[cid] || 0, (mech && mech.rarity) | 0);
export function chassisFor(cid, mech) {
  const ch = CHASSIS[cid]; if (!ch || !mech) return ch;
  const m = {}, n = mechRarity(cid, mech) - (MECH_BASE_RARITY[cid] || 0);
  for (const k in _MECH_STEP) m[k] = 1 + _MECH_STEP[k] * n;
  const T = treeMods(cid, mech) || {}, f = (k) => 1 + (T[k] || 0); m.maxWeight *= f('wt'); m.turn *= f('tu'); m.turnAccel = f('tu'); m.accel = m.brake = f('ac');
  const out = Object.assign({}, ch, { rarity: mechRarity(cid, mech) });
  for (const k in m) out[k] = Math.round(ch[k] * m[k] * 100) / 100;
  out.hp = Math.round(out.hp); out.maxWeight = Math.round(out.maxWeight * 10) / 10;
  if (ch.innateShield) out.innateShield = Object.assign({}, ch.innateShield, { max: Math.round(ch.innateShield.max * m.hp) });
  return out;
}
export const gearUpCost = (it) => Math.round((40 + (it.value || 10) * 1.5) * (1 + (it.lvl | 0)) / 5) * 5;
// Devices that simply work or don't have nothing for a garage to improve
export const canUpgrade = (it) => !!it && (it.type !== 'system' || !!SYS_GAIN[it.base]);
// Missile Magazine: the extra uses are whole missiles and stay as they are. Level 1 loads faster, 2 hits harder, 3 does both
const rackLevel = (it) => { const L = it.lvl | 0, b = it.base0 || it.stats; it.stats.missileRate = R3((b.missileRate || 0) + [0, 0.08, 0.08, 0.16][L]); if (L > 1) it.stats.missileDmg = [0, 0, 0.08, 0.16][L]; };
// one garage level on an item: +12% of its base numbers (weapons: +6% damage, 2% less heat; supers: +6% power)
export function upgradeGear(it) {
  if (!canUpgrade(it) || (it.lvl | 0) >= GEAR_UP_MAX) return false;
  const s = it.stats || (it.stats = {}); if (!it.base0) it.base0 = Object.assign({}, s);
  it.lvl = (it.lvl | 0) + 1; const L = it.lvl;
  if (isSuper(it)) s.powerMult = R3((it.base0.powerMult || 0) + 0.06 * L);
  else if (it.type === 'weapon') { s.dmgMult = R3((it.base0.dmgMult || 0) + 0.06 * L); s.heatMult = R3((it.base0.heatMult || 0) - 0.02 * L); }
  else if (it.type === 'system') { s.sysPower = R3((it.base0.sysPower || 0) + 0.08 * L); s.sysHeat = R3((it.base0.sysHeat || 0) - 0.04 * L); }
  else for (const k in it.base0) { if (k.startsWith('missile')) continue; const v = it.base0[k] * (1 + (k === 'shieldHeat' ? 0 : 0.12) * L); s[k] = k.startsWith('armor') ? Math.max(it.base0[k] + L, Math.round(v)) : STAT_LABEL[k] && STAT_LABEL[k][1] === 0 ? Math.round(v) : R3(v); }
  if (it.base === 'rack') rackLevel(it);
  it.value = Math.round((it.value || 10) * 1.2);
  return true;
}

// what an item weighs on a mech: some skill webs make a kind of gear lighter. T = that mech's treeMods
export const weightOn = (T, it) => (it.weight || 0) * (isSuper(it) ? 1 : gearLight(T, it.type, it.base));

// Weight model: speed falls 30% as load goes 0 -> max. Past max, speed AND turn drop by (overload% x2): 1.5x max = immobile.
// items = array of ENABLED components (undefined -> the chassis' starter defaults, used for allies). Respects per-type max,
// ch.noPlating (plating ignored) and ch.innateShield {max,regen,heat} (added to component shields).
// wItems = per-hardpoint equipped weapon items (item|null each); omitted -> the chassis' default weapons (allies). Result.weapons is the
// combat loadout shape: [{id, dmgMult, rateMult, heatMult, rangeMult, special, rarity} | null] per hardpoint.
export function computeStats(chassisId, items, wItems, sItem, mech) {
  const ch = chassisFor(chassisId, mech);
  if (!Array.isArray(items)) items = starterItemsFor(chassisId);
  const used = [], cnt = {};
  for (const it of items) {
    if (!it || !COMP_TYPES[it.type] || (it.type === 'plating' && ch.noPlating)) continue;
    if ((cnt[it.type] = (cnt[it.type] || 0) + 1) > COMP_TYPES[it.type].max) continue;
    used.push(it);
  }
  const mods = computeMods(used), T = treeMods(chassisId, mech);
  const sh = { max: 0, regen: 0, heat: 0, wait: SHIELD_WAIT }, sp = {}; const armor = { front: ch.armor, side: ch.armor, rear: ch.armor }; let coolAdd = 0, cw = 0;
  for (const it of used) {
    const s = it.stats || {}; cw += weightOn(T, it);
    const all = s.armor || 0; armor.front += all + (s.armorFront || 0); armor.side += all + (s.armorSide || 0); armor.rear += all + (s.armorRear || 0);
    coolAdd += s.cool || 0; sh.max += s.shieldMax || 0; sh.regen += s.shieldRegen || 0; sh.heat += s.shieldHeat || 0;
    if (it.special && it.special.id) sp[it.special.id] = Math.max(sp[it.special.id] || 0, it.special.v || 1);
  }
  const inn = ch.innateShield; if (inn) { sh.max += inn.max || 0; sh.regen += inn.regen || 0; sh.heat += inn.heat || 0; }
  if (T) {   // skill web: multiplies what the mech and its gear come to together
    const f = (k) => 1 + (T[k] || 0); mods.hpMult *= f('hp'); mods.heatCapMult *= f('ht'); mods.coolMult *= f('co'); mods.speedMult *= f('sp'); mods.dmgMult *= f('dm'); mods.rangeMult *= f('rg'); mods.cdrMult *= f('cd'); mods.missileAdd += T.msl || 0;
    armor.front *= f('ar') * f('arF'); armor.side *= f('ar'); armor.rear *= f('ar') * f('arR'); for (const k in armor) armor[k] = Math.round(armor[k] * 10) / 10;
    sh.max = Math.round(sh.max * f('sh')); sh.regen *= f('sr'); sh.heat *= Math.max(0.3, f('shh')); sh.wait = Math.max(3, sh.wait - (T.wait || 0));
    for (const [k, s] of [['hot', 'flameConv'], ['react', 'reactive'], ['boom', 'overcharge'], ['kc', 'siphon'], ['ramp', 'rampage']]) if (T[k]) sp[s] = (sp[s] || 0) + T[k];
  }
  sh.claim = Math.min(ch.heatCap * mods.heatCapMult * CLAIM_MAX, sh.max * SHIELD_CLAIM);
  const sys = used.filter(it => it.type === 'system').map(it => ({ id: it.base, power: (it.stats || {}).sysPower || 0, heatMul: 1 + ((it.stats || {}).sysHeat || 0), rarity: it.rarity }));
  let wpn = 0, weapons;
  if (Array.isArray(wItems)) { weapons = slotList(ch).map((_, i) => { const w = wItems[i]; if (!w) return null; wpn += weightOn(T, w); return weaponEntry(w); }); }
  else { wpn = ch.weapons.reduce((a, w) => a + (WEAPON_WEIGHT[w] || 2) * gearLight(T, 'weapon', w), 0); weapons = ch.weapons.map(id => ({ id, dmgMult: 1, rateMult: 1, heatMult: 1, rangeMult: 1, special: null, rarity: 0 })); }
  if (T) for (const w of weapons) if (w) { w.dmgMult *= 1 + weaponMod(T, w.id, 'd'); w.rateMult *= 1 + weaponMod(T, w.id, 'r'); w.rangeMult *= 1 + weaponMod(T, w.id, 'g'); w.heatMult = Math.max(0.2, w.heatMult * (1 + weaponMod(T, w.id, 'h'))); }
  if (sItem) wpn += sItem.weight || 0;   // equipped super (ultimate) weighs the mech down too
  const ultimate = sItem === undefined ? undefined : sItem ? superEntry(sItem) : null;   // undefined = chassis default, null = none
  const weight = ch.weight + wpn + cw, load = weight / ch.maxWeight;
  const pen = Math.min(1, Math.max(0, (load - 1) * 2));
  return { tree: T, sys, items: used, weapons, ultimate, superId: sItem === undefined ? ch.ultimate : sItem ? sItem.base : null, sh, sp, mods, weight, wpn, compWeight: cw, maxWeight: ch.maxWeight, load, over: load > 1, pen,
    spdMul: (1 - 0.3 * Math.min(1, load)) * (1 - pen), turnMul: 1 - pen, armor, coolAdd, noPlating: !!ch.noPlating };
}

// ---- profile helpers (profile.stash = owned components; profile.loadouts[chassisId] = {type:[itemIds]} enabled ones)
export const enabledIds = (profile, chassisId) => { const lo = (profile.loadouts || {})[chassisId] || {}; return [].concat(...Object.values(lo)); };
export function enabledItems(profile, chassisId) {
  const lo = (profile.loadouts || {})[chassisId] || {}, out = [];
  for (const t of COMP_ORDER) for (const id of lo[t] || []) { const it = profile.stash.find(x => x.id === id); if (it) out.push(it); }
  return out;
}
export function enabledOn(profile, itemId) { for (const c of Object.keys(profile.loadouts || {})) if (enabledIds(profile, c).includes(itemId)) return c; return null; }
// toggle an owned component on a chassis; enabling moves it from any other chassis. returns {ok, reason}
export function toggleItem(profile, chassisId, itemId) {
  const it = profile.stash.find(x => x.id === itemId); if (!it) return { ok: false, reason: 'missing' };
  const lo = (profile.loadouts || (profile.loadouts = {}))[chassisId] || (profile.loadouts[chassisId] = {}), arr = lo[it.type] || (lo[it.type] = []);
  const i = arr.indexOf(itemId);
  if (i >= 0) { arr.splice(i, 1); return { ok: true, on: false }; }
  if (it.type === 'plating' && CHASSIS[chassisId].noPlating) return { ok: false, reason: 'OPEN FRAME - plating would choke the aether flow' };
  if (it.type === 'system') {
    const own = (id) => profile.stash.find(x => x.id === id), grp = SYSTEMS[it.base] && SYSTEMS[it.base].group;
    if (arr.some(id => { const o = own(id); return o && o.base === it.base; })) return { ok: false, reason: `${SYSTEMS[it.base] ? SYSTEMS[it.base].name : it.name} is already running - disable it first` };
    if (grp) for (let j = arr.length - 1; j >= 0; j--) { const o = own(arr[j]); if (o && SYSTEMS[o.base] && SYSTEMS[o.base].group === grp) arr.splice(j, 1); }   // one radar at a time
  }
  if (arr.length >= COMP_TYPES[it.type].max) return { ok: false, reason: `Max ${COMP_TYPES[it.type].max} ${COMP_TYPES[it.type].name.toLowerCase()} components - disable one first` };
  for (const c of Object.keys(profile.loadouts)) { const a = profile.loadouts[c][it.type]; if (a) { const j = a.indexOf(itemId); if (j >= 0) a.splice(j, 1); } }
  arr.push(itemId); return { ok: true, on: true };
}
// ---- weapons: profile.loadouts[chassisId].weapons = [itemId|null per hardpoint]; weapon items live in profile.stash (type 'weapon')
export const sysIdsOf = (profile, chassisId) => (profile ? enabledItems(profile, chassisId || profile.lastChassis).filter(x => x.type === 'system').map(x => x.base) : []);
export function weaponItems(profile, chassisId) {
  const ch = CHASSIS[chassisId], arr = (((profile.loadouts || {})[chassisId]) || {}).weapons || [];
  return slotList(ch).map((_, i) => (arr[i] && profile.stash.find(x => x.id === arr[i] && x.type === 'weapon')) || null);
}
export function superItem(profile, chassisId) {
  const id = (((profile.loadouts || {})[chassisId]) || {}).super;
  return (id && profile.stash.find(x => x.id === id && x.type === 'weapon' && isSuper(x))) || null;
}
// where a weapon/super item is equipped: {cid, slot: hardpoint index | 'super'} or null
export function weaponLoc(profile, itemId) {
  for (const cid of Object.keys(profile.loadouts || {})) {
    const lo = profile.loadouts[cid] || {}, i = Array.isArray(lo.weapons) ? lo.weapons.indexOf(itemId) : -1;
    if (i >= 0) return { cid, slot: i };
    if (lo.super === itemId) return { cid, slot: 'super' };
  }
  return null;
}
// starter weapons (common items for the chassis' default hardpoints), equipped. Only fills missing/short loadouts.
// plates saved with older numbers -> the current ones (av marks a converted plate). [stat, factor from the old all-round number, factor from the first sided one]
export const PLATE_V = 2;
const _OLD_PLATE = { light: ['armor', 0.385, 0.385], reinforced: ['armorSide', 17.3 / 22, 17.3 / 45], siege: ['armorFront', 23.1 / 38, 23.1 / 60] };
export function fixPlates(items) {
  for (const it of items || []) if (it && it.type === 'system' && it.name) it.name = it.name.replace('Overclocked Servos', 'Speed Booster').replace('Drive Actuators', 'Kick Thrusters');   // servos and actuators are loadout parts; the devices have their own names
  for (const it of items || []) {
    if (it && it.type === 'weaponmod' && it.base === 'rack' && it.stats && it.stats.missileRate === undefined) { const v = R3(0.05 * _rscale(it.rarity | 0)); it.stats.missileRate = v; if (it.base0) it.base0.missileRate = v; rackLevel(it); }   // magazines from before they sped up the reload
    const o = it && it.type === 'plating' && it.av !== PLATE_V && _OLD_PLATE[it.base]; if (!o) continue; it.av = PLATE_V;
    for (const s of [it.stats, it.base0]) if (s) { const v = s.armor ? s.armor * o[1] : (s[o[0]] || 0) * o[2]; delete s.armor; s[o[0]] = Math.max(1, Math.round(v)); }
  }
}
export function ensureWeapons(p) {
  if (!p.loadouts) p.loadouts = {}; if (!Array.isArray(p.stash)) p.stash = [];
  fixPlates(p.stash); fixMissiles(p.stash);
  if (p.systems !== undefined) delete p.systems;
  if (!p.rogue && !p.sysStarter) {   // systems are loot now: drop the old always-available list; one common Health Reader to start
    p.sysStarter = true;
    if (!p.stash.some(x => x.type === 'system')) p.stash.push(makeComponent('system', 'reader', 0, 1, () => 0.5, { id: 'st_sys_reader', vary: false, special: false }));
  }
  for (const cid of Object.keys(CHASSIS)) {
    const ch = CHASSIS[cid], had = !!p.loadouts[cid], lo = p.loadouts[cid] || (p.loadouts[cid] = {});
    if (!had)   // chassis added after the save: starter components too
      for (const it of starterItemsFor(cid)) if (!p.stash.some(x => x.id === it.id)) { p.stash.push(it); lo[it.type] = [it.id]; }
    if (!Array.isArray(lo.weapons)) lo.weapons = [];
    const fresh = lo.weapons.length === 0;
    ch.weapons.forEach((b, i) => {
      if (!fresh) { if (lo.weapons[i] === undefined) lo.weapons[i] = null; return; }
      const id = `st_w_${cid}_${i}`; let it = p.stash.find(x => x.id === id);
      if (!it) { it = makeWeapon(b, 0, 1, () => 0.5, { id, vary: false, special: false }); p.stash.push(it); }
      lo.weapons[i] = id;
    });
    for (let i = 0; i < ch.slots; i++) if (lo.weapons[i] === undefined) lo.weapons[i] = null;
    lo.weapons.length = ch.slots;
    if (lo.super === undefined) {   // new slot (older saves): the chassis' default ultimate becomes a starter super item, equipped; chassis without one start empty
      if (ch.ultimate) { const id = `st_s_${cid}`; let it = p.stash.find(x => x.id === id); if (!it) { it = makeSuper(ch.ultimate, 0, 1, () => 0.5, { id, vary: false }); p.stash.push(it); } lo.super = id; }
      else lo.super = null;
    }
  }
  return p;
}
// next group number for a new weapon: the group of an identical base elsewhere, else the lowest group not used by other weapons
function _groupFor(bases, grp, i) {
  const j = bases.findIndex((b, k) => k !== i && b && b === bases[i]); if (j >= 0) return grp[j];
  const used = new Set(grp.filter((g, k) => k !== i && k < bases.length && bases[k])); for (let g = 1; g <= 4; g++) if (!used.has(g)) return g;
  return 4;
}
// put weapon item (or null) on hardpoint idx; it moves from any other hardpoint/chassis. returns {ok, reason}
export function equipWeapon(profile, chassisId, idx, itemId) {
  const ch = CHASSIS[chassisId]; if (!ch || idx < 0 || idx >= ch.slots) return { ok: false, reason: 'no such hardpoint' };
  const lo = ((profile.loadouts || (profile.loadouts = {}))[chassisId] || (profile.loadouts[chassisId] = {}));
  if (!Array.isArray(lo.weapons)) lo.weapons = slotList(ch).map(() => null);
  syncGroups(profile, chassisId);   // baseline groups from the CURRENT equipment before it changes
  if (itemId) {
    const it = profile.stash.find(x => x.id === itemId && x.type === 'weapon'); if (!it) return { ok: false, reason: 'missing' };
    if (isSuper(it)) return equipSuper(profile, chassisId, itemId);
    const why = mountReason(chassisId, it, sysIdsOf(profile, chassisId)); if (why) return { ok: false, reason: `${it.name}: ${why}` };
    for (const c of Object.keys(profile.loadouts)) { const a = profile.loadouts[c].weapons; if (a) for (let k = 0; k < a.length; k++) if (a[k] === itemId) a[k] = null; }
  }
  lo.weapons[idx] = itemId || null;
  syncGroups(profile, chassisId, idx);
  return { ok: true };
}
// regroup hardpoint idx (a changed one) from the equipped bases; other hardpoints keep their user-chosen groups
export function syncGroups(profile, chassisId, idx) {
  const ch = CHASSIS[chassisId], g = ((profile.groups || (profile.groups = {}))[chassisId] || (profile.groups[chassisId] = defaultGroups(slotList(ch)))), n0 = ch.weapons.length;
  if (ch.slots > n0 && g.length === n0 + 2) g.splice(n0, 0, ...Array(ch.slots - n0).fill(null));   // saved before the extra hardpoints: keep the last two entries last
  const bases = weaponItems(profile, chassisId).map(w => w && w.base), dg = defaultGroups(bases);
  for (let i = 0; i < dg.length; i++) if (g[i] === undefined || g[i] === null) g[i] = dg[i];   // 0 = cleared (disabled hardpoint)
  if (idx !== undefined && bases[idx]) g[idx] = _groupFor(bases, g, idx);
  return g;
}
// unequip weapons the chassis can no longer mount (e.g. adapter disabled); returns the removed items
export function sanitizeWeapons(profile, chassisId) {
  const lo = ((profile.loadouts || {})[chassisId]) || {}, out = [], ws = weaponItems(profile, chassisId);
  ws.forEach((it, i) => { if (it && !canMount(chassisId, it, sysIdsOf(profile, chassisId))) { lo.weapons[i] = null; out.push(it); } });
  const su = superItem(profile, chassisId); if (su && !canMount(chassisId, su, sysIdsOf(profile, chassisId))) { lo.super = null; out.push(su); }
  return out;
}
// equip a super (ultimate) item (or null to empty the slot); a previously equipped super just returns to the list. Group = existing ultimate group index.
export function equipSuper(profile, chassisId, itemId) {
  const ch = CHASSIS[chassisId]; if (!ch) return { ok: false, reason: 'unknown chassis' };
  const lo = ((profile.loadouts || (profile.loadouts = {}))[chassisId] || (profile.loadouts[chassisId] = {}));
  if (itemId) {
    const it = profile.stash.find(x => x.id === itemId && x.type === 'weapon' && isSuper(x)); if (!it) return { ok: false, reason: 'missing' };
    const why = mountReason(chassisId, it, sysIdsOf(profile, chassisId)); if (why) return { ok: false, reason: `${it.name}: ${why}` };
    for (const c of Object.keys(profile.loadouts)) if (profile.loadouts[c].super === itemId) profile.loadouts[c].super = null;
  }
  lo.super = itemId || null;
  const g = syncGroups(profile, chassisId), k = ch.slots + 1; if (!g[k]) g[k] = 4;
  return { ok: true };
}
// generic: equip a weapon into the first free hardpoint, or a super into the super slot. returns {ok, reason, idx}
export function equipItem(profile, chassisId, itemId) {
  const it = profile.stash.find(x => x.id === itemId && x.type === 'weapon'); if (!it) return { ok: false, reason: 'missing' };
  if (isSuper(it)) return equipSuper(profile, chassisId, itemId);
  const idx = weaponItems(profile, chassisId).findIndex(w => !w);
  if (idx < 0) return { ok: false, reason: 'no free hardpoint - disable one first' };
  const r = equipWeapon(profile, chassisId, idx, itemId); r.idx = idx; return r;
}
// disable (unequip) a weapon/super on this chassis: it returns to the list; a weapon's group is cleared (0)
export function unequipItem(profile, chassisId, itemId) {
  const loc = weaponLoc(profile, itemId); if (!loc || loc.cid !== chassisId) return { ok: false, reason: 'not equipped here' };
  if (loc.slot === 'super') return equipSuper(profile, chassisId, null);
  const r = equipWeapon(profile, chassisId, loc.slot, null);
  const g = profile.groups && profile.groups[chassisId]; if (g) g[loc.slot] = 0;
  return r;
}
export function newProfile() {
  const p = { v: 5, scrap: 0, stash: [], loadouts: {}, lastChassis: 'bulwark', lastDungeon: 'outpost', runs: 0, extractions: 0 };
  for (const id of Object.keys(CHASSIS)) for (const it of starterItemsFor(id)) { p.stash.push(it); (p.loadouts[id] || (p.loadouts[id] = {}))[it.type] = [it.id]; }
  const mk = (t, b, n) => p.stash.push(makeComponent(t, b, 0, 1, () => 0.5, { id: `st_extra_${t}_${b}`, vary: false, special: false }));
  mk('plating', 'light'); mk('cooling', 'light'); mk('cooling', 'fins'); mk('shield', 'buckler'); mk('servo', 'frame'); mk('weaponmod', 'lens');
  ensureWeapons(p);
  return p;
}
// Old v1 profile (equipped slots, stash of {slot,mods}, cores) -> v4. Unknown slots are scrapped for their value.
const _OLD_SLOT = { armor: 'plating', coolant: 'cooling', weapon: 'weaponmod', reactor: 'reactor', servo: 'servo' };
export function migrateProfile(old) {
  const p = newProfile(); if (!old || typeof old !== 'object') return p;
  if (old.v === 4 || old.v === 5) {   // in place: keep stash/loadouts, add starter weapon items + equipped starters where missing
    Object.assign(p, old); p.sysStarter = old.sysStarter; p.v = 5; if (!Array.isArray(p.stash)) p.stash = []; if (!p.loadouts) p.loadouts = {};
    return ensureWeapons(p);
  }
  for (const k of ['scrap', 'lastChassis', 'lastDungeon', 'runs', 'extractions', 'systems', 'groups', 'bestRuns']) if (old[k] !== undefined) p[k] = old[k];
  const olds = [...(old.stash || []), ...Object.values(old.equipped || {}).filter(Boolean)];
  for (const it of olds) {
    const t = _OLD_SLOT[it.slot];
    if (!t) { p.scrap += it.value | 0; continue; }
    const c = makeComponent(t, MODELS[t][Math.floor(Math.random() * MODELS[t].length)].id, it.rarity | 0, 1, Math.random, { special: false });
    if (it.name) c.name = it.name; c.value = Math.max(c.value, it.value | 0); p.stash.push(c);
  }
  // old per-chassis core picks replace the starter defaults
  for (const cid of Object.keys(old.cores || {})) {
    if (!CHASSIS[cid]) continue; p.loadouts[cid] = {};
    p.stash = p.stash.filter(x => !x.id.startsWith(`st_${cid}_`));
    for (const k in old.cores[cid]) { const t = _CORE_TYPE[k], b = old.cores[cid][k]; if (!t || !b || b === 'none') continue; const c = makeComponent(t, b, 0, 1, () => 0.5, { id: `mig_${cid}_${t}`, vary: false, special: false }); p.stash.push(c); p.loadouts[cid][t] = [c.id]; }
  }
  return ensureWeapons(p);
}

export const DUNGEONS = {
  outpost: {
    id: 'outpost', name: 'RELAY OUTPOST 9', kind: 'Military Facility', fights: 2, rooms: 5, size: [8, 1],
    theme: { floor: 0x4a4034, wall: 0x7a6650, trim: 0xe8892c, fog: 0x2a2018, light: 0xffc890 },
    blurb: 'Small site, 7-9 rooms. A good warm-up.', lootTierBase: 1, seed: 11,
  },
  bunker: {
    id: 'bunker', name: 'BUNKER SEVEN', kind: 'Underground Bunker', fights: 5, rooms: 11, size: [15, 2],
    theme: { floor: 0x2c2420, wall: 0x5e4636, trim: 0xd9601c, fog: 0x140c08, light: 0xff9a58 },
    blurb: 'Medium site, 13-17 rooms of branching halls, with a vault.', lootTierBase: 2, seed: 29,
  },
  station: {
    id: 'station', name: 'STATION KHARON', kind: 'Ruined Space Station', fights: 15, rooms: 28, size: [27, 3],
    theme: { floor: 0x2a2924, wall: 0x4e4a42, trim: 0xc89a3c, fog: 0x080706, light: 0xffd8a0 },
    blurb: 'Vast, non-linear, 24-30 rooms with a boss deep inside. Push your luck, then extract.', lootTierBase: 3, seed: 47,
  },
};

export const SAVE_KEY = 'skydelver.profile.v4';
export const OLD_SAVE_KEYS = ['skydelver.profile.v1'];

// ---- Optional mech systems: toggled in the SYSTEMS tab; each draws `heat` per second while the run lasts (energy -> heat).
// group: only one system of a group may be enabled (radar ranges).
export const SYSTEMS = {
  radarClose: { id: 'radarClose', name: 'Radar: Close', icon: '\u{1F4E1}', heat: 0.5, group: 'radar', range: 22.5, desc: 'Red floor pulses mark moving enemies within 22m, even through walls.' },
  radarMid:   { id: 'radarMid', name: 'Radar: Medium', icon: '\u{1F4E1}', heat: 1.0, group: 'radar', range: 39, desc: 'Same pulses out to 39m.' },
  radarFar:   { id: 'radarFar', name: 'Radar: Far', icon: '\u{1F4E1}', heat: 1.8, group: 'radar', range: 60, desc: 'Same pulses out to 60m.' },
  reader:     { id: 'reader', name: 'Health Reader', icon: '\u2764\uFE0F', heat: 0.7, desc: 'Health bars over every enemy you can see.' },
  visualizer: { id: 'visualizer', name: 'Visualizer', icon: '\u{1F47E}', heat: 2.0, desc: 'Holographic outlines of enemies out of sight: where they are, which way they face, and whether they are hunting you. Only works on enemies you have already seen or pinged on radar.' },
  scrambler:  { id: 'scrambler', name: 'Scrambler', icon: '\u{1F4F6}', heat: 1.2, desc: 'Jams enemy sensors. Common: enemies only pick you up within 28m (hides you at long range). Uncommon: 15m (medium). Rare: 7m (short). Epic: also, hunters that lose sight of you give up after 3s. Legendary: they give up after 0.5s and cannot track your noise at all.' },
  bypass:     { id: 'bypass', name: 'Systems Bypass', icon: '\u{1F50C}', heat: 1.5, desc: 'Weapons and their controls stay live while a repair bay or the take-off pad has the mech shut down.' },
  shieldcircuit: { id: 'shieldcircuit', name: 'Shield Circuit', icon: '\u{1F6E1}\uFE0F', heat: 1.3, desc: 'Puts the shield on its own power. Overheating, repair bays and take-off no longer switch it off. Enemy fire still can.' },
  ejector:    { id: 'ejector', name: 'Ejection Seat', icon: '\u{1F4BA}', heat: 0.4, desc: 'You always eject when this mech is destroyed, instead of 1 time in 10. The mech is still lost, and you need another mech to go on.' },
  actuators:  { id: 'actuators', name: 'Kick Thrusters', icon: '\u2699\uFE0F', heat: 1.0, desc: '+40% acceleration and braking.' },
  servos:     { id: 'servos', name: 'Speed Booster', icon: '\u{1F3C3}', heat: 1.2, desc: '+12% top speed.' },
  stabilizers:{ id: 'stabilizers', name: 'Chassis Stabilizers', icon: '\u{1F300}', heat: 1.2, desc: 'Smoother, faster turning (+20% turn rate, +50% turn acceleration) and much steadier when hit, rammed or spun.' },
  targeting:  { id: 'targeting', name: 'Targeting Computer', icon: '\u{1F3AF}', heat: 1.4, desc: '-35% weapon spread.' },
  // weapon-compatibility augmentations (see canMount): a little crossover between the three weapon classes
  aether:     { id: 'aether', name: 'Aether Adapter', icon: '\u2728', heat: 1.5, desc: 'Ninite-spun resonator couplings let a machine chassis mount arcane (Ascendant) weapons. Draws constant heat.' },
  biograft:   { id: 'biograft', name: 'Biograft Harness', icon: '\u{1F9EC}', heat: 1.2, desc: 'Living tissue sleeves and nerve-cable grafts: any chassis can mount Bioid growths: claws, mauls, spore pods, spurs and spitters.' },
  gunrig:     { id: 'gunrig', name: 'Gun Mount Rig', icon: '\u{1F529}', heat: 0.8, desc: 'A crude clamp-and-cable cradle that lets an open-frame Ascendant chassis bolt on conventional guns.' },
};
export const DEFAULT_SYSTEMS = [];
export const SYS_WEIGHT = { radarClose: 0.8, radarMid: 1.2, radarFar: 1.8, reader: 0.4, visualizer: 1.5, scrambler: 1.2, bypass: 1, shieldcircuit: 1.4, ejector: 1, actuators: 1.5, servos: 1.2, stabilizers: 1.5, targeting: 1, aether: 2, biograft: 2, gunrig: 1.5 };
for (const id in SYSTEMS) MODELS.system.push({ id, name: SYSTEMS[id].name, weight: SYS_WEIGHT[id] || 1, stats: {} });

// weapon -> group (1..4). Default: identical weapons share a group, in order of first appearance.
export function defaultGroups(weaponIds) {
  const seen = []; const g = weaponIds.map(id => { if (!id) return 1; let i = seen.indexOf(id); if (i < 0) { seen.push(id); i = seen.length - 1; } return Math.min(4, i + 1); });   // null = empty hardpoint
  g.push(0, 4); // + one unused entry (older saves keep an ability there), ultimate
  return g;
}

// ---- WEAPON_SPECIALS (implemented in combat.js; weapon instance carries `special: <id>`; classes = who may roll it)
export const WEAPON_SPECIALS = {
  overpen:   { id: 'overpen',   name: 'Overpenetrator', desc: 'Shots punch through 2 additional targets.', classes: ['machine', 'mutant'] },
  siphon:    { id: 'siphon',    name: 'Heat Siphon',    desc: 'Every hit vents heat from the mech.', classes: ['machine'] },
  volley:    { id: 'volley',    name: 'Volley Rig',     desc: '+50% projectiles per shot (single shots fire a pair at 65% damage each; beams and melee gain 30% damage).' },
  ember:     { id: 'ember',     name: 'Ember Rounds',   desc: 'Hits set targets ablaze.', classes: ['machine', 'mutant'] },
  overload:  { id: 'overload',  name: 'Overload Cycle', desc: 'Every 6th shot deals double damage.', classes: ['machine', 'ascendant'] },
  bloodrush: { id: 'bloodrush', name: 'Bloodrush',      desc: 'Kills drive this weapon into a frenzy: +40% fire rate for 3s.', classes: ['mutant'] },
  conduit:   { id: 'conduit',   name: 'Conduit',        desc: 'Hits arc to 1 extra target, and chains reach 30% further.', classes: ['ascendant'] },
  magazine:  { id: 'magazine',  name: 'Deep Magazine',  desc: '+50% missile uses, at least one more.', missile: true },
};
// specials that would do nothing on these weapons
const NO_SPECIAL = { overpen: [...MISSILES, ...MELEE, 'mortar', 'sporepod', 'beamlaser'], overload: [...MISSILES, 'beamlaser'], siphon: MISSILES };
