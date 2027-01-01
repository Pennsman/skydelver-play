// Skill webs: every mech has its own. A node is { id, k: 's' small | 'n' notable | 'x' keystone, name, m: mods, t: extra text, x, y, to: [ids] }.
// mech record = profile.mechs[cid] = { rarity, sk: [node ids], bought, pts (free picks) }. Rarer frames have longer webs: treeOf(cid, rarity). All bonuses are shares that multiply the mech AND its gear; nothing has a downside.
// Pure data and maths: no three.js, no DOM. data.js computeStats applies the numbers, combat.js the flags.

// weapon families a node can improve; a single weapon id works as a family too
export const FAM = {
  gun: ['gun', ['autocannon', 'machinegun', 'heavyac', 'lbx', 'scatter', 'mortar']], beam: ['laser', ['laser', 'heavylaser', 'beamlaser', 'pulse']], rail: ['railgun', ['railgun']],
  big: ['heavy weapon', ['heavyac', 'ppc', 'railgun', 'heavylaser', 'mortar']], msl: ['missile', ['missiles', 'srm', 'lrm', 'thunderbolt', 'siege']], fire: ['fire', ['flamer', 'cinderlance', 'starfire']],
  bolt: ['lightning', ['arc', 'stormbolt', 'ppc']], void: ['void', ['needle', 'voidlash']], claw: ['melee', ['claws', 'maul']], bio: ['bio weapon', ['sporepod', 'bonespur', 'acidspitter']],
  machinegun: ['machine gun', ['machinegun']],
};
const P = (v) => (v > 0 ? '+' : '\u2212') + Math.round(Math.abs(v) * 100) + '%';
const STAT = {
  hp: ['hull', 'hull'], ar: ['armor', 'plating'], arF: ['front armor', 'plating'], arR: ['rear armor', 'plating'], co: ['cooling', 'cooling'], ht: ['heat limit', 'reactor'], sh: ['shield', 'shieldgen'], sr: ['shield recharge', 'shieldgen'], shh: ['shield heat', 'shieldgen'],
  wt: ['weight limit', 'depot'], sp: ['speed', 'speed'], tu: ['turning', 'stabilizers'], ac: ['acceleration', 'actuators'], cd: ['ability recharge', 'power'], ul: ['super charge', 'crown'], dm: ['damage', 'targeting'], rg: ['range', 'targeting'],
};
const WSTAT = { d: 'damage', r: 'fire rate', h: 'heat', g: 'range', l: 'reload speed', a: 'blast size', m: 'ammo' };
// flags: [icon, text]
const FLAG = {
  msl: ['missiles', (v) => `+${v} missile use${v > 1 ? 's' : ''} per rack`], wh: ['missiles', (v) => `${P(v)} missiles per launch`], steady: ['stabilizers', (v) => `${P(v)} steadier when hit`], wait: ['shieldgen', (v) => `Shield recovers ${v}s sooner`],
  last: ['hull', (v) => `Below 35% hull, take ${Math.round(v * 100)}% less damage`], react: ['plating', (v) => `Throws ${Math.round(v * 100)}% of hull damage back at enemies close by`], quick: ['cooling', (v) => `Overheating ends ${Math.round(v * 100)}% faster`],
  kc: ['cooling', (v) => `Each kill sheds ${v} heat`], hot: ['reactor', (v) => `Up to ${P(v)} damage the hotter you run`], ks: ['shieldgen', (v) => `Each kill adds a small shield (${Math.round(v * 100)}% of hull)`], boom: ['shieldgen', (v) => `When your shield breaks, it blasts everything near it for ${v}`],
  kr: ['reload', (v) => `Kills make every weapon fire 40% faster for ${v}s`], ramp: ['claws', (v) => `Each kill adds ${Math.round(v * 100)}% damage for 4s, up to 5 times`], still: ['targeting', (v) => `Standing still: ${P(v)} damage`],
};
const WHOLE = new Set(['msl', 'wait', 'kc', 'boom', 'kr']);

// ---- ability branches. sm = small nodes, n = two notables, x = keystone. 'A:key' scales a number of the ability, 'A+key' adds to it or switches something on
const ANAME = { maxT: 'lasts', lock: 'recharge', upkeep: 'heat', heat: 'heat', radius: 'area', range: 'reach', dmg: 'damage', dps: 'damage', rate: 'strength', heal: 'regrowth', pull: 'pull', interval: 'pulse', regenMul: 'shield boost', speed: 'speed' };
const AB = {
  shield: { name: 'Shield', sm: 'A:upkeep-10 sr8 A:lock-10 sh6', n: [['Fast Settle', 'wait2 sr10'], ['Cool Projector', 'A:upkeep-25 sh8']], x: ['Shock Front', 'boom160 sh12'] },
  cloak: { name: 'Cloak', sm: 'A:maxT12 A:lock-8 A:upkeep-10', n: [['Muffled Shots', 'A+reveal-1.2', 'Firing gives you away for 0.8s instead of 2s'], ['Long Night', 'A:maxT30']], x: ['Ambush', 'A+ambush0.5', '+50% damage from the cloak and for 3s after it ends'] },
  dash: { name: 'Boost', sm: 'A:upkeep-10 A+speed0.06', n: [['Ram Plate', 'A+guard0.25', 'Take 25% less damage while boosting'], ['Clean Burn', 'A:upkeep-25']], x: ['Drive-by', 'A+rateMult0.3', 'Fire 30% faster while boosting'] },
  repair: { name: 'Repair Field', sm: 'A:rate12 A:radius10 A:upkeep-10', n: [['Deep Reserve', 'A+cap0.15', 'Its shield can grow to 40% of the hull'], ['Quick Weave', 'A:rate30']], x: ['Field Welder', 'A+mend0.025', 'Also mends worn armor, on you and allies'] },
  targetLock: { name: 'Target Lock', sm: 'A:maxT12 A:lock-8 A+dmgMult0.04', n: [['On to the Next', 'A+hunt1', 'When the target dies, the lock jumps to another'], ['Patient Hunter', 'A:maxT30']], x: ['Weak Point', 'A+dmgMult0.25', 'The lock adds 25% more damage'] },
  brace: { name: 'Siege Stance', sm: 'A+rateMult0.05 A:upkeep-15 A+guard0.03', n: [['Rolling Siege', 'A+speed0.25', 'Move more than twice as fast while dug in'], ['Deep Anchors', 'A+guard0.12', 'Take another 12% less damage while dug in']], x: ['Full Barrage', 'A+boost0.25', '+25% damage while dug in'] },
  jumpJets: { name: 'Jump Jets', sm: 'A:range8 A:lock-8 A:dmg15', n: [['Hot Landing', 'A+fire1', 'Sets the ground alight where you land'], ['Hard Landing', 'A:dmg40 A:radius20']], x: ['Double Jump', 'A+charges1', 'Holds two jumps'] },
  scan: { name: 'Sensor Sweep', sm: 'A:maxT12 A:lock-8 A:range10', n: [['Jam Signal', 'A+slow1', 'Enemies it finds are slowed'], ['Painted Targets', 'A+dmgMult0.1', 'Enemies it finds take another 10% damage']], x: ['Fire Control', 'A+rateMult0.25', 'Fire 25% faster during a sweep'] },
  smoke: { name: 'Smoke Screen', sm: 'A:radius10 A:maxT12 A:lock-8', n: [['Choking Smoke', 'A+dps22', 'Hurts enemies inside it'], ['Thick Smoke', 'A:maxT30 A:radius10'], ['Metallic Chaff', 'A+chaff1', 'Jams radar in the smoke: firing no longer gives you away, and missiles lose their lock']], x: ['Spare Canister', 'A+charges1', 'Holds two smoke screens'] },
  sentry: { name: 'Sentry Gun', sm: 'A:maxT12 A:lock-8 A:dmg12', n: [['Long Barrel', 'A:range25 A:dmg15'], ['Fast Feed', 'A:rate25']], x: ['Twin Guns', 'A+twin1', 'Sets down two guns'] },
  staticVeil: { name: 'Static Veil', sm: 'A:dmg15 A:radius10 A:regenMul10', n: [['Forked', 'A+targets2', 'Strikes up to 4 enemies at once'], ['Fast Pulse', 'A:interval-25']], x: ['Numbing Current', 'A+stun0.35 A:dmg25', 'Its lightning stuns for a moment'] },
  phaseShift: { name: 'Phase Shift', sm: 'A:maxT10 A:lock-8 A:upkeep-12', n: [['Violent Return', 'A+exit140', 'Coming back blasts everything around you'], ['Short Absence', 'A:lock-20']], x: ['Out of Nowhere', 'A+ambush0.6', '+60% damage for 3s after you come back'] },
  gravityWell: { name: 'Gravity Well', sm: 'A:radius8 A:dps20 A:upkeep-10', n: [['Strong Pull', 'A:pull35 A:radius10'], ['Grinder', 'A:dps80']], x: ['Collapse', 'A+exit220', 'Blows up when it ends'] },
  blink: { name: 'Blink', sm: 'A:range8 A:lock-8 A:dmg15', n: [['Thunderclap', 'A:radius25 A:dmg30'], ['Cold Step', 'A:heat-40 A:lock-10']], x: ['Double Step', 'A+charges1', 'Holds two blinks'] },
  emberTrail: { name: 'Ember Trail', sm: 'A:upkeep-10 A+speed0.05 A+burn0.2', n: [['Long Burn', 'A+life1.5', 'The fire lasts 1.5s longer'], ['Heat Haze', 'A+guard0.2', 'Take 20% less damage while it burns']], x: ['Wildfire', 'A+burn1', 'The trail burns twice as hot'] },
  pounce: { name: 'Pounce', sm: 'A:range8 A:lock-8 A:dmg12', n: [['Wide Landing', 'A:radius30'], ['Coiled Legs', 'A:range20 A:lock-10']], x: ['Double Pounce', 'A+charges1', 'Holds two pounces'] },
  regrow: { name: 'Regrowth', sm: 'A:heal8 A:lock-8 A:upkeep-12', n: [['Thick Scabs', 'A+guard0.2', 'Take 20% less damage while regrowing'], ['Fast Blood', 'A:lock-20']], x: ['Second Heart', 'A+charges1', 'Holds two regrowths'] },
  charge: { name: 'Gore Charge', sm: 'A:dmg12 A:lock-8 A:speed6', n: [['Long Run', 'A:maxT35'], ['Wide Horns', 'A:radius50 A:dmg15']], x: ['Unstoppable', 'A+ramGuard0.5 A:dmg20', 'Nothing hurts you during a charge'] },
};
const ABX = {   // where two mechs share an ability, one gets a different end to its branch
  harrow: ['Chain Pounce', 'A+reset1 A:dmg20', 'A pounce that kills is ready again at once'], vitriol: ['Acid Blood', 'A+dps40 A+radius9', 'Burns everything within 9m while regrowing'], matriarch: ['Brood Fury', 'A+rateMult0.35', 'Fire 35% faster while regrowing'],
  oracle: ['Event Horizon', 'A:radius35 A:pull30 A:dps50'],
};

// ---- the other branches: [small nodes, notables, keystones]
const TH = {
  hull: ['hp5 hp5 ar5 hp5', [['Reinforced Spine', 'hp12'], ['Welded Ribs', 'hp8 ar10'], ['Crash Frame', 'hp8 steady35']], [['Last Stand', 'hp10 last30'], ['Immovable', 'hp12 ar12 steady80'], ['Payback', 'hp10 react40']]],
  armor: ['ar7 hp4 ar7 arF8', [['Sloped Plates', 'ar16'], ['Thick Front', 'arF25 hp5'], ['Covered Back', 'arR35 ar5']], [['Fortress Plate', 'ar25 hp8'], ['Spiked Plate', 'ar15 react40'], ['Dead Weight', 'ar15 last30']]],
  cool: ['co5 co5 ht4 co5', [['Open Vents', 'co12'], ['Deep Sinks', 'co8 ht8'], ['Hot Restart', 'quick40 co6']], [['Kill Vent', 'kc14 co8'], ['Cold Core', 'co18 ht10'], ['Furnace Heart', 'hot25 ht10']]],
  drive: ['sp2 tu5 sp2 ac6', [['Long Stride', 'sp5'], ['Quick Hips', 'tu15 ac10'], ['Sure Footed', 'sp3 steady40']], [['Runner', 'sp8 ac15'], ['Hit and Run', 'sp4 ks4']]],
  shield: ['sh6 sr8 sh6 sr8', [['Layered Field', 'sh14'], ['Quick Field', 'wait1.5 sr10'], ['Cool Field', 'shh-25 sh6']], [['Field Burst', 'boom120 sh10'], ['Twin Field', 'sh22 wait1'], ['Kill Field', 'ks5 sh8']]],
  msl: ['msl:d5 msl:l6 msl:d5 msl:h-6', [['Spare Missile', 'msl1'], ['Fast Loader', 'msl:l20'], ['Heavy Warheads', 'msl:d10 msl:a12']], [['Full Magazine', 'msl1 msl:d12 msl:l10'], ['Cluster Racks', 'wh25 msl:a10']]],
  gun: ['gun:d5 gun:r4 gun:h-6 gun:l7', [['Big Belts', 'gun:m25'], ['Hot Barrels', 'gun:r10'], ['Fast Hands', 'gun:l20'], ['Dense Rounds', 'gun:d12']], [['Wall of Lead', 'gun:r12 gun:m20 gun:h-10'], ['Punch Through', 'gun:p1 gun:d10'], ['Blood Rush', 'kr2 gun:d6']]],
  beam: ['beam:d5 beam:h-6 beam:r4 beam:g4', [['Clean Lens', 'beam:d12'], ['Cold Beam', 'beam:h-15'], ['Long Lens', 'beam:g12 beam:d6']], [['Burning Light', 'beam:d14 beam:r8'], ['Through and Through', 'beam:p1 beam:d8']]],
  rail: ['rail:d6 rail:h-6 rail:r5 rail:g4', [['Charged Rails', 'rail:d14'], ['Fast Coils', 'rail:r12']], [['One Shot', 'rail:d20 rail:p2']]],
  big: ['big:d5 big:r4 big:h-6 big:d5', [['Siege Charge', 'big:d12'], ['Quick Breech', 'big:r12'], ['Blast Shells', 'big:a15 big:d6']], [['Siege Breaker', 'big:d18 big:a10'], ['Steady Aim', 'still20 big:d8']]],
  fire: ['fire:d5 fire:h-6 fire:r4 fire:g4', [['White Heat', 'fire:d12'], ['Slow Burn', 'fire:h-15'], ['Wide Burn', 'fire:a15 fire:g8']], [['Inferno', 'fire:d16 fire:r8'], ['Furnace Heart', 'hot25 ht10']]],
  bolt: ['bolt:d5 bolt:r4 bolt:h-6 bolt:g4', [['High Voltage', 'bolt:d12'], ['Extra Arc', 'bolt:c1'], ['Fast Coils', 'bolt:r10']], [['Storm Front', 'bolt:c1 bolt:d14'], ['Cold Lightning', 'bolt:h-20 bolt:r8']]],
  void: ['void:d5 void:r4 void:h-6 void:g4', [['Thin Edge', 'void:d12'], ['Long Reach', 'void:g15'], ['Fast Hands', 'void:r10']], [['Through Everything', 'void:p2 void:d12'], ['Blood Rush', 'kr2 void:d6']]],
  claw: ['claw:d5 claw:r4 claw:d5 claw:g6', [['Long Arms', 'claw:g15'], ['Frenzy', 'claw:r10'], ['Heavy Hands', 'claw:d13']], [['Tear Apart', 'claw:d16 claw:r8'], ['Killing Spree', 'ramp6 claw:d8']]],
  bio: ['bio:d5 bio:r4 bio:h-6 bio:g4', [['Rich Acid', 'bio:d12'], ['Fast Glands', 'bio:r10'], ['Wide Spores', 'bio:a18']], [['Plague', 'bio:d16 bio:a12'], ['Sharp Spurs', 'bio:p1 bio:m25 bio:d8']]],
  power: ['ul6 cd4 ul6 cd4', [['Fast Cells', 'cd10'], ['Primed', 'ul18']], [['Overcharge', 'cd12 ul15']]],
};

// ---- the mechs. ab = shape of the ability branch; arms = [theme, shape, first notable, keystone], the first with a keystone of its own (sig); curl twists the web, rot leans it, gap = pairs of arms left unlinked
const W = {
  bulwark:   { ab: 'T', arms: [['msl', 'F', 0], ['armor', 'W', 0, 0], ['cool', 'D', 1, 1], ['hull', 'S', 1, 0], ['gun', 'L', 0, 0], ['load']], sig: ['Deep Magazines', 'msl1 gun:m30 msl:l10'], curl: 0, gap: [] },
  wraith:    { ab: 'F', arms: [['rail', 'T', 0], ['cool', 'S', 1, 1], ['drive', 'W', 0, 1], ['power', 'D', 0, 0], ['beam', 'S', 1, 1], ['load']], sig: ['Cold Kill', 'rail:d15 kc40'], curl: 0.5, gap: [3] },
  jackal:    { ab: 'T', arms: [['gun', 'F', 1], ['hull', 'D', 2, 0], ['cool', 'S', 0, 0], ['power', 'W', 1, 0], ['drive', 'T', 0, 1], ['load']], sig: ['Point Blank', 'scatter:d18 scatter:r12 sp4'], curl: -0.3, gap: [2] },
  mender:    { ab: 'L', arms: [['cool', 'L', 0], ['beam', 'W', 0, 0], ['load'], ['hull', 'S', 1, 0], ['power', 'F', 0, 0], ['drive', 'D', 1, 0]], sig: ['Long Shift', 'co14 beam:h-20'], curl: 0.15, gap: [] },
  talon:     { ab: 'F', arms: [['big', 'F', 0], ['msl', 'T', 0, 0], ['armor', 'S', 1, 2], ['cool', 'W', 1, 0], ['gun', 'D', 3, 1], ['load']], sig: ['Trophy Wall', 'ramp5 big:d10'], curl: 0.3, gap: [1, 4] },
  bastion:   { ab: 'L', arms: [['big', 'L', 0], ['msl', 'F', 0, 1], ['armor', 'W', 0, 1], ['load'], ['cool', 'S', 1, 1], ['gun', 'D', 0, 0]], sig: ['Bigger Shells', 'big:d15 big:a25'], curl: 0, gap: [3] },
  hornet:    { ab: 'T', arms: [['msl', 'W', 0], ['drive', 'S', 0, 0], ['hull', 'D', 2, 0], ['cool', 'F', 0, 0], ['gun', 'S', 2, 2], ['load']], sig: ['Hornet Swarm', 'msl1 wh20'], curl: -0.55, gap: [0] },
  kestrel:   { ab: 'F', arms: [['gun', 'L', 2], ['drive', 'W', 0, 1], ['cool', 'T', 0, 1], ['beam', 'S', 2, 0], ['load']], sig: ['Endless Belts', 'machinegun:l60 machinegun:m40 machinegun:d10'], curl: 0.6, gap: [] },
  brand:     { ab: 'T3', arms: [['fire', 'F', 0], ['armor', 'D', 0, 2], ['cool', 'W', 1, 2], ['hull', 'S', 0, 0], ['gun', 'T', 3, 2], ['load']], sig: ['Burn It Down', 'fire:d16 fire:g12'], curl: -0.2, gap: [3] },
  anvil:     { ab: 'L', arms: [['gun', 'T', 0], ['big', 'D', 2, 1], ['load'], ['cool', 'S', 1, 0], ['armor', 'F', 0, 0], ['beam', 'D', 1, 0]], sig: ['Foreman', 'gun:r14 gun:m30'], curl: 0.1, gap: [2] },
  tempest:   { ab: 'T', arms: [['bolt', 'T', 1], ['cool', 'S', 1, 0], ['power', 'F', 1, 0], ['drive', 'D', 0, 1], ['shield', 'W', 0, 0], ['load']], sig: ['Eye of the Storm', 'bolt:c1 bolt:d10 sr20'], curl: 0.7, gap: [] },
  veil:      { ab: 'F', arms: [['void', 'F', 2], ['drive', 'S', 0, 1], ['cool', 'D', 0, 0], ['power', 'S', 0, 0], ['shield', 'T', 1, 2], ['load']], sig: ['Thousand Needles', 'needle:r16 void:p1'], curl: -0.7, gap: [1] },
  nova:      { ab: 'T', arms: [['fire', 'L', 0], ['cool', 'T', 1, 2], ['load'], ['power', 'F', 1, 0], ['shield', 'W', 0, 1]], sig: ['Second Sun', 'fire:a25 fire:d12'], curl: 0.4, gap: [] },
  wisp:      { ab: 'L', arms: [['bolt', 'S', 2], ['drive', 'W', 0, 0], ['cool', 'S', 0, 1], ['shield', 'F', 1, 1], ['load']], sig: ['Live Wire', 'bolt:r16 sp5'], curl: 0.85, gap: [2] },
  cinder:    { ab: 'F', arms: [['fire', 'W', 0], ['void', 'D', 0, 1], ['cool', 'S', 1, 0], ['drive', 'D', 0, 1], ['shield', 'F', 0, 2], ['load']], sig: ['White Blade', 'fire:d14 void:d14'], curl: -0.45, gap: [3] },
  oracle:    { ab: 'W2', arms: [['void', 'L', 0], ['fire', 'D', 2, 0], ['cool', 'S', 1, 1], ['load'], ['power', 'W', 0, 0], ['shield', 'T', 0, 1]], sig: ['Foresight', 'void:g20 void:d14'], curl: 0.35, gap: [] },
  skitter:   { ab: 'T', arms: [['claw', 'S', 1], ['drive', 'W', 0, 0], ['hull', 'F', 0, 0], ['bio', 'S', 0, 1], ['load']], sig: ['Blood Trail', 'claw:d12 sp5 kr2'], curl: -0.8, gap: [1] },
  behemoth:  { ab: 'F', arms: [['claw', 'D', 2], ['armor', 'W', 0, 0], ['load'], ['cool', 'D', 1, 1], ['hull', 'L', 0, 1], ['bio', 'T', 0, 0]], sig: ['Avalanche', 'claw:d20 steady60'], curl: 0.05, gap: [4] },
  harrow:    { ab: 'W2', arms: [['claw', 'F', 1], ['drive', 'S', 0, 1], ['cool', 'T', 0, 0], ['hull', 'W', 0, 2], ['bio', 'S', 1, 1], ['load']], sig: ['Reaper', 'claw:r12 ramp6'], curl: 0.55, gap: [2] },
  vitriol:   { ab: 'L', arms: [['bio', 'W', 0], ['cool', 'F', 0, 0], ['armor', 'S', 0, 1], ['hull', 'T', 0, 0], ['power', 'D', 1, 0], ['load']], sig: ['Rot', 'bio:a25 bio:d12'], curl: -0.4, gap: [] },
  gorehorn:  { ab: 'T', arms: [['claw', 'T', 2], ['drive', 'D', 2, 0], ['cool', 'S', 0, 0], ['armor', 'W', 1, 0], ['hull', 'F', 0, 1], ['load']], sig: ['Bone Breaker', 'claw:d22 hp8'], curl: -0.1, gap: [0, 3] },
  matriarch: { ab: 'F', arms: [['bio', 'L', 0], ['cool', 'W', 1, 0], ['load'], ['armor', 'D', 0, 0], ['power', 'F', 1, 0], ['hull', 'D', 0, 0]], sig: ['Great Brood', 'bio:r15 bio:a15'], curl: 0.25, gap: [5] },
};
// ---- weight. Every mech has one branch (theme 'load') about carrying more: by a higher limit, or by making one kind of gear lighter ('W:kind-25' = weighs 25% less)
const LIGHT = { plating: 'Armor plating weighs', cooling: 'Cooling systems weigh', shield: 'Shield generators weigh', parts: 'Reactors, servos and weapon mods weigh', gun: 'Guns weigh', beam: 'Lasers weigh', rail: 'Railguns weigh', big: 'Heavy weapons weigh', msl: 'Missile racks weigh', fire: 'Fire weapons weigh', bolt: 'Lightning weapons weigh', void: 'Void weapons weigh', claw: 'Claws and mauls weigh', bio: 'Bio weapons weigh' };
const PARTS = ['reactor', 'servo', 'weaponmod'];
// what a piece of gear weighs on this mech, as a share of its real weight. kind: 'weapon' or the part type
export function gearLight(T, kind, base) {
  if (!T) return 1; let v = 0; for (const k in T) { if (k[0] !== 'W' || k[1] !== ':') continue; const f = k.slice(2); if (kind === 'weapon' ? FAM[f] && FAM[f][1].includes(base) : f === kind || (f === 'parts' && PARTS.includes(kind))) v += T[k]; }
  return Math.max(0.25, 1 + v);
}
// shape, small nodes, notables, keystone, then what rare frames (n2) and legendary ones (x2) add
const LOAD = {
  bulwark:   ['H', 'wt5 sh5 wt5', [['Light Projector', 'W:shield-25'], ['Lean Field', 'W:shield-25 wt5']], ['Weightless Wall', 'W:shield-25 wt8 sh10'], ['Hollow Plates', 'W:plating-25 wt6'], ['Walking Keep', 'W:plating-35 wt22 hp12']],
  wraith:    ['H', 'wt4 sp1 wt4', [['Skeleton Rails', 'W:rail-25'], ['Carbon Stock', 'W:rail-25 wt5']], ['Nothing to Hold', 'W:rail-20 rail:r15 wt6'], ['Thin Coolant', 'W:cooling-30 wt5'], ['Hollow Man', 'W:cooling-40 wt18 sp7']],
  jackal:    ['T', 'wt6 wt4 gun:l6', [['Slim Receivers', 'W:gun-20 wt5'], ['Saddlebags', 'wt12']], ['Quick Rig', 'W:gun-33 gun:l33'], ['Pack Runner', 'wt12 sp3'], ['Scavenger King', 'wt30 sp6 gun:l25']],
  mender:    ['D', 'wt6 wt6 co4', [['Long Bed', 'wt16']], ['Pack Mule', 'wt26 hp8'], ['Light Radiators', 'W:cooling-33 wt6'], ['Supply Train', 'W:cooling-33 wt28 co15']],
  talon:     ['W', 'wt5 wt4 big:l6', [['Trophy Hooks', 'W:big-25 W:msl-20']], ['Trophy Rack', 'W:big-25 W:msl-25 wt8'], ['Bare Frame', 'W:plating-25 wt8'], ['Big Game', 'wt22 big:d15 W:msl-20']],
  bastion:   ['D', 'wt6 wt6 hp4', [['Deep Foundations', 'wt18']], ['Gun Platform', 'wt34 hp8'], ['Cast Barrels', 'W:big-20 wt10'], ['Moving Mountain', 'wt40 W:big-20 steady40']],
  hornet:    ['T', 'wt4 W:msl-5 msl:l5', [['Light Tubes', 'W:msl-20 wt5'], ['Slide Racks', 'W:msl-12 msl:l12']], ['Feather Racks', 'W:msl-33 msl:l33'], ['Wing Pylons', 'wt16'], ['Full Payload', 'wt26 msl1 msl:l20']],
  kestrel:   ['H', 'wt5 gun:m6 wt5', [['Alloy Barrels', 'W:gun-25'], ['Linkless Feed', 'W:gun-25 gun:m15']], ['Air Cooled', 'W:gun-25 gun:h-15 wt6'], ['Long Belts', 'wt14 gun:m20'], ['Flying Armory', 'wt30 gun:m40 gun:r10']],
  brand:     ['H', 'wt4 ar5 wt4', [['Heat Shingles', 'W:plating-25'], ['Ceramic Plates', 'W:plating-25 wt5']], ['Burnt Offering', 'W:plating-25 ar15'], ['Thin Tanks', 'W:fire-33 wt8'], ['Walking Kiln', 'wt24 ar20 fire:d12']],
  anvil:     ['W', 'wt6 wt6 wt5', [['Load Bearer', 'wt14']], ['Pack Mule', 'wt24 hp8'], ['Tool Belt', 'W:parts-50 wt8'], ['Whole Workshop', 'wt30 W:parts-25 W:gun-30']],
  tempest:   ['H', 'wt5 sh5 wt5', [['Floating Coils', 'W:bolt-33'], ['Light Projector', 'W:shield-25 wt5']], ['Carried by Wind', 'W:shield-25 W:bolt-33 wt8'], ['Airborne', 'wt16'], ['Weight of Clouds', 'wt26 W:shield-25 sh15']],
  veil:      ['T', 'wt5 void:r3 wt5', [['Half Here', 'W:void-33 wt5'], ['Hollow Frame', 'wt13']], ['Weight of Nothing', 'W:void-33 W:shield-33 wt6'], ['Borrowed Space', 'wt16'], ['Elsewhere', 'wt28 W:shield-40 sp6']],
  nova:      ['D', 'wt6 wt6 ht4', [['Load Bearer', 'wt15']], ['Own Gravity', 'wt24 W:fire-33'], ['Star Cradle', 'W:cooling-30 wt8'], ['Dense Star', 'wt34 W:cooling-30 ht15']],
  wisp:      ['H', 'wt6 sh5 wt6', [['Light Projector', 'W:shield-25'], ['Lean Field', 'W:shield-25 wt8']], ['Soap Bubble', 'W:shield-25 wt10 sh12'], ['Floating Coils', 'W:bolt-40 wt10'], ['Lighter than Air', 'wt34 sh20 sp6']],
  cinder:    ['T', 'wt5 wt4 fire:h-5', [['Ember Lattice', 'W:fire-25 wt5'], ['Void Lattice', 'W:void-25 wt5']], ['Ash on the Wind', 'W:fire-25 W:void-25 wt12'], ['Burn the Excess', 'W:cooling-33 wt6'], ['Phoenix Frame', 'wt28 fire:d10 void:d10']],
  oracle:    ['D', 'wt6 wt6 co4', [['Load Bearer', 'wt15']], ['Suspended Mind', 'wt20 W:void-33'], ['Silent Engines', 'W:parts-50 wt8'], ['Gravity Obeys', 'wt34 W:shield-33 W:parts-25']],
  skitter:   ['T', 'wt8 wt8 claw:d4', [['Strong Back', 'wt16'], ['Hollow Claws', 'W:claw-40 wt8']], ['Ant Strength', 'wt34 claw:d10'], ['Spare Limbs', 'wt20'], ['Ten Times Its Weight', 'wt55 sp6']],
  behemoth:  ['S', 'wt6 wt6 hp4', [['Load Bearer', 'wt14']], ['Beast of Burden', 'wt26 hp10'], ['Hollow Bones', 'W:claw-40 wt10'], ['Carries the World', 'wt40 hp15 steady40']],
  harrow:    ['H', 'wt5 claw:r3 wt5', [['Lean Talons', 'W:claw-33'], ['Wiry', 'wt14']], ['Sinew', 'W:claw-33 claw:r14 wt10'], ['Bare Ribs', 'W:plating-33 wt8'], ['All Muscle', 'wt32 claw:d12 sp5']],
  vitriol:   ['H', 'wt5 bio:h-5 wt5', [['Thin Sacs', 'W:bio-25'], ['Pressure Veins', 'W:bio-25 bio:r8']], ['Floating Glands', 'W:bio-25 wt10 bio:d10'], ['Porous Hide', 'W:plating-33 wt8'], ['Bottomless', 'wt30 bio:m40 bio:a15']],
  gorehorn:  ['H', 'wt5 ar5 wt5', [['Horn Plate', 'W:plating-25'], ['Grown Plate', 'W:plating-25 arF12']], ['Born Armored', 'W:plating-25 arF20 wt8'], ['Ox Back', 'wt16'], ['Juggernaut', 'wt32 ar20 steady50']],
  matriarch: ['S', 'wt6 wt6 bio:m6', [['Load Bearer', 'wt14']], ['Nest Carrier', 'wt22 W:bio-33'], ['Brood Sacs', 'W:bio-20 wt10'], ['Mother of Many', 'wt36 W:bio-20 bio:d14']],
};

// ---- rarer frames: longer branches. Uncommon and up add a notable by the core each; theme -> [notable past the keystone (n2), keystone past that (x2)]
const EARLY = [null, ['Well Kept', 'hp8 wt8'], ['Matched Parts', 'dm8 co8'], ['Tuned Reactor', 'ht14 cd12'], ['Masterwork', 'dm12 hp12 wt12 sp5']];
const EX = {
  hull: [['Double Ribs', 'hp14 steady25'], ['Titan Frame', 'hp32 ar15 last15']], armor: [['Layered Plate', 'ar18 hp6'], ['Living Fortress', 'ar38 arF20 react50']], cool: [['Wide Vents', 'co14 ht8'], ['Absolute Zero', 'co32 ht22 kc15']],
  drive: [['Light Step', 'sp5 ac15'], ['Seven League Legs', 'sp14 tu25 ac30 dm10']], shield: [['Deep Field', 'sh16 sr14'], ['Aegis Eternal', 'sh40 wait2 boom200']], power: [['Hot Cells', 'cd12 ul12'], ['Endless Power', 'cd25 ul40 dm8']],
  msl: [['Second Rack', 'msl1 msl:l12'], ['Iron Rain', 'msl2 wh25 msl:d15']], gun: [['Match Barrels', 'gun:d10 gun:r8'], ['Leadstorm', 'gun:r25 gun:m50 gun:p1']], beam: [['Twin Crystal', 'beam:d14 beam:g8'], ['Sunbeam', 'beam:d30 beam:h-25 beam:p1']],
  rail: [['Long Coils', 'rail:d14 rail:g10'], ['Godspeed', 'rail:d35 rail:r15 rail:p3']], big: [['Packed Charge', 'big:d14 big:a10'], ['City Breaker', 'big:d32 big:a25 big:r10']], fire: [['Blue Flame', 'fire:d14 fire:g8'], ['Firestorm', 'fire:d30 fire:a30 fire:r12']],
  bolt: [['Live Coils', 'bolt:d14 bolt:r6'], ['Thunderhead', 'bolt:d28 bolt:c2 bolt:r12']], void: [['Second Edge', 'void:d14 void:g8'], ['Unmaking', 'void:d30 void:p2 void:r12']], claw: [['Long Claws', 'claw:d14 claw:g10'], ['Butcher', 'claw:d30 claw:r18 ks5']], bio: [['Potent Strain', 'bio:d14 bio:a10'], ['Pandemic', 'bio:d30 bio:a30 bio:r12']],
};
const ABEX = {
  shield: [['Deep Cells', 'sh15 sr20'], ['Living Wall', 'sh30 wait2 A+rateMult0.25', 'Fire 25% faster while the shield is up']], cloak: [['Quiet Reactor', 'A:upkeep-30 A:lock-15'], ['Vanish', 'A:maxT70 A+ambush0.5', 'Another 50% damage from the cloak']],
  dash: [['Afterburner', 'A+speed0.25'], ['Bullet Time', 'A+rateMult0.35 A+guard0.25', 'While boosting, fire another 35% faster and take another 25% less damage']], repair: [['Wide Weave', 'A:radius40 A:rate25'], ['Living Hull', 'A+cap0.35 A+mend0.035', 'Its shield can grow by another 35% of the hull, and it mends worn armor'], ],
  targetLock: [['Quick Mark', 'A:lock-25'], ['Death Mark', 'A+dmgMult0.5', 'The lock adds another 50% damage']], brace: [['Bedrock', 'A+guard0.1 steady40'], ['Mobile Fortress', 'A+boost0.35 A+speed0.3', '+35% damage while dug in, and you can walk while you do it']],
  jumpJets: [['Long Flight', 'A:range25 A:lock-15'], ['Meteor', 'A+charges1 A:dmg150 A:radius40', 'Holds another jump']], scan: [['Wide Net', 'A:range40 A:maxT20'], ['All Seeing', 'A+dmgMult0.25 A+rateMult0.2', 'Enemies it finds take another 25% damage, and you fire 20% faster']],
  smoke: [['Fog Bank', 'A:radius25 A:maxT25'], ['Unseen', 'A+miss0.15 A+charges1', '90% of shots miss you in the smoke. Holds another smoke screen']], sentry: [['Hardened Rounds', 'A:dmg40'], ['Gun Nest', 'A:rate50 A:dmg50 A:maxT50']],
  staticVeil: [['High Tension', 'A:dmg50 A:radius20'], ['Storm Cage', 'A+targets4 A:dmg60', 'Strikes 4 more enemies at once']], phaseShift: [['Long Absence', 'A:maxT40 A:lock-10'], ['Ghost Walk', 'A+exit300 A:lock-25', 'Coming back blasts everything around you, hard']],
  gravityWell: [['Deeper Well', 'A:pull40 A:radius20'], ['Black Hole', 'A:dps250 A+exit320', 'Blows up when it ends, hard']], blink: [['Long Step', 'A:range30 A:dmg40'], ['Storm Step', 'A+charges1 A:dmg150', 'Holds another blink']],
  emberTrail: [['Hot Tar', 'A+life2', 'The fire lasts another 2s'], ['Sea of Fire', 'A+burn1.5 A+rateMult0.3', 'The trail burns far hotter, and you fire 30% faster']], pounce: [['Long Claws', 'A:radius25 A:dmg40'], ['Apex Predator', 'A+charges1 A:dmg120', 'Holds another pounce']],
  regrow: [['Deep Roots', 'A:heal35'], ['Undying', 'A:heal50 A+guard0.3', 'Take another 30% less damage while regrowing']], charge: [['Heavy Skull', 'A:dmg50'], ['Stampede', 'A+charges1 A:dmg70 A:maxT25', 'Holds two charges']],
};
// the far end of a legendary mech's first branch
const LEG = {
  bulwark: ['Arsenal Unending', 'msl2 msl:l30 gun:m50 gun:d20 sh20'], wraith: ['The Last Thing They Hear', 'rail:d50 still40 kc40'], jackal: ['Alpha', 'gun:d30 gun:r20 ramp6 sp6'], mender: ['Eternal Spring', 'co40 ht25 beam:d25 beam:h-25'],
  talon: ['Apex Hunter', 'big:d35 msl:d25 ramp6'], bastion: ['World Ender', 'big:d40 big:a35 msl2'], hornet: ['The Whole Nest', 'msl3 wh50 msl:d15'], kestrel: ['Never Stops', 'gun:r30 gun:m80 gun:h-30'],
  brand: ['Hell Walks', 'fire:d35 fire:a30 hot40'], anvil: ['Iron Foreman', 'gun:d30 gun:r20 big:d25 hp12'], tempest: ['God of Thunder', 'bolt:d35 bolt:c2 sr30'], veil: ['A Thousand More', 'void:d30 void:r25 void:p2'],
  nova: ['Supergiant', 'fire:d35 fire:a40 ul30'], wisp: ['Ball Lightning', 'bolt:d30 bolt:r25 bolt:c2 sp6'], cinder: ['Dragonfire', 'fire:d30 void:d30 hot35'], oracle: ['It Was Always So', 'void:d35 fire:d25 rg20'],
  skitter: ['Red Mist', 'claw:d35 claw:r20 ramp8 ks6'], behemoth: ['Cataclysm', 'claw:d45 claw:g20 react60'], harrow: ['Death Itself', 'claw:d30 claw:r25 ramp8'], vitriol: ['Extinction', 'bio:d35 bio:a40 bio:r15'],
  gorehorn: ['Worldbreaker', 'claw:d40 hp20 ar20'], matriarch: ['Endless Brood', 'bio:d30 bio:r25 bio:a30'],
};
const UTIL = { bulwark: 'shield', wraith: 'cloak', jackal: 'dash', mender: 'repair', talon: 'targetLock', bastion: 'brace', hornet: 'jumpJets', kestrel: 'scan', brand: 'smoke', anvil: 'sentry', tempest: 'staticVeil', veil: 'phaseShift', nova: 'gravityWell', wisp: 'blink', cinder: 'emberTrail', oracle: 'gravityWell', skitter: 'pounce', behemoth: 'regrow', harrow: 'pounce', vitriol: 'regrow', gorehorn: 'charge', matriarch: 'regrow' };

// ---- shapes: [kind, distance out, sideways, links to earlier entries (-1 = the core)]
const SHAPE = {
  W: [['s', 100, 0, -1], ['s', 178, 0, 0], ['s', 216, 58, 1], ['s', 216, -58, 1], ['s', 286, 44, 2], ['s', 286, -44, 3], ['n', 238, 0, 1], ['x', 352, 0, 4, 5]],
  W2: [['s', 100, 0, -1], ['s', 178, 0, 0], ['s', 216, 58, 1], ['s', 216, -58, 1], ['n', 288, 50, 2], ['n', 288, -50, 3], ['x', 360, 0, 4, 5]],
  F: [['s', 100, 0, -1], ['s', 172, 32, 0], ['s', 172, -32, 0], ['s', 244, 50, 1], ['s', 244, -50, 2], ['n', 316, 52, 3], ['n', 316, -52, 4], ['x', 376, 0, 5, 6]],
  S: [['s', 100, 0, -1], ['s', 168, 26, 0], ['s', 234, 50, 1], ['n', 306, 52, 2], ['s', 366, 14, 3], ['x', 344, -56, 4], ['s', 200, -36, 0]],
  D: [['s', 100, 0, -1], ['s', 168, 40, 0], ['s', 168, -40, 0], ['n', 236, 0, 1, 2], ['s', 302, 44, 3], ['s', 302, -44, 3], ['x', 370, 0, 4, 5]],
  L: [['s', 104, 27, -1], ['s', 104, -27, -1], ['s', 176, 35, 0], ['s', 176, -35, 1, 2], ['s', 248, 43, 2], ['s', 248, -43, 3], ['n', 320, 48, 4], ['n', 320, -48, 5], ['x', 382, 0, 6, 7]],
  H: [['s', 100, 0, -1], ['n', 172, 0, 0], ['s', 238, 44, 1], ['s', 238, -44, 1], ['n', 306, 0, 2, 3], ['x', 376, 0, 4]],   // a ladder: each step builds on the last
  T3: [['s', 100, 0, -1], ['n', 176, 0, 0], ['s', 240, 54, 1], ['s', 250, 0, 1], ['s', 240, -54, 1], ['n', 314, 62, 2], ['x', 330, 0, 3], ['n', 314, -62, 4]],   // T with a third notable
  T: [['s', 100, 0, -1], ['n', 176, 0, 0], ['s', 240, 54, 1], ['s', 250, 0, 1], ['s', 240, -54, 1], ['n', 314, 62, 2], ['x', 330, 0, 3], ['s', 314, -62, 4]],
};

const parse = (s) => { const m = {}; for (const w of s.split(' ')) { const q = /^(.*?[A-Za-z])(-?[\d.]+)$/.exec(w), k = q[1], v = +q[2]; m[k] = (m[k] || 0) + (k.startsWith('A+') || WHOLE.has(k) || /:[pc]$/.test(k) ? v : v / 100); } return m; };
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const CACHE = {}, rarOf = (mech) => Math.max(0, Math.min(4, (mech && mech.rarity) | 0));
export function treeOf(cid, rar = 0) {
  const key = cid + rar; if (CACHE[key]) return CACHE[key]; const D = W[cid]; if (!D) return null;
  const u = UTIL[cid], ab = AB[u], r = rnd(hash(cid)), nodes = [], by = {}, N = D.arms.length + 1, big = N > 6 ? 1.14 : N < 6 ? 0.96 : 1;
  const add = (n) => { nodes.push(n); by[n.id] = n; return n; }, link = (a, b) => { if (!a.to.includes(b.id)) { a.to.push(b.id); b.to.push(a.id); } };
  const core = add({ id: 'core', k: 'c', name: 'Core', m: {}, x: 0, y: 0, to: [], arm: -1 }), arms = [];
  const ang = Array.from({ length: N }, (_, i) => -Math.PI / 2 + (i + (i ? (r() - 0.5) * 0.12 : 0)) / N * Math.PI * 2);
  const place = (a, out, side) => { const q = Math.hypot(out, side) * big, th = a + Math.atan2(side, out) + D.curl * Math.max(0, out - 90) / 400; return [Math.round(Math.cos(th) * q), Math.round(Math.sin(th) * q)]; };
  for (let i = 0; i < N; i++) {
    const isA = i === 0, A = isA ? null : D.arms[i - 1], ld = !isA && A[0] === 'load' ? LOAD[cid] : null, sh = SHAPE[isA ? D.ab : ld ? ld[0] : A[1]], th = isA ? null : ld ? [ld[1], ld[2], [ld[3]]] : TH[A[0]], flip = r() < 0.5 ? -1 : 1;
    const sm = (isA ? ab.sm : th[0]).split(' '), off = isA ? 0 : (r() * sm.length) | 0, L = []; let si = 0, ni = isA || ld ? 0 : A[2];
    const NN = isA ? ab.n : th[1], X = isA ? ABX[cid] || ab.x : i === 1 ? D.sig : th[2][ld ? 0 : A[3]];
    sh.forEach(([k, out, side, ...from], j) => {
      const [x, y] = place(ang[i], out, side * flip), src = k === 's' ? [null, sm[(si++ + off) % sm.length]] : k === 'n' ? NN[ni++ % NN.length] : X;
      const n = add({ id: `${i}.${j}`, k, name: src[0], m: parse(src[1]), t: src[2] || '', x, y, to: [], arm: i, ab: isA }); L.push(n); n.fx = [out, side * flip]; for (const f of from) link(n, f < 0 ? core : L[f]);
    });
    L.ex = isA ? ABEX[u] : ld ? [ld[4], ld[5]] : EX[A[0]]; L.sm = sm; arms.push(L);
  }
  // cross links make it a web: a node or two between neighbouring branches. Two of them help the ability from elsewhere
  const mix = ['hp4', 'co4', 'ht4', 'wt4', 'tu4', 'sp2', 'dm2', 'rg3', D.arms.some(a => a[0] === 'shield') ? 'sh5' : 'ar5'], abSm = ab.sm.split(' ').filter(s => s.startsWith('A')); let bi = (r() * mix.length) | 0, an = 0;
  const seg = (a, b, c, d) => { const o = (p, q, s) => (q.x - p.x) * (s.y - p.y) - (q.y - p.y) * (s.x - p.x); return a !== c && a !== d && b !== c && b !== d && o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
  const free = (x, y, d) => nodes.every(n => Math.hypot(n.x - x, n.y - y) > d), far = (p, a, b) => { const vx = b.x - a.x, vy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / (vx * vx + vy * vy))); return Math.hypot(p.x - a.x - vx * t, p.y - a.y - vy * t); };
  const clear = (a, b) => { for (const p of nodes) if (p !== a && p !== b && far(p, a, b) < 27) return false; for (const p of nodes) for (const q of p.to) if (p.id < q && seg(a, b, p, by[q])) return false; return true; };
  for (const [ring, reach] of [[1, 175], [2, 300]]) for (let i = 0; i < N; i++) {
    if (ring === 1 ? D.gap.includes(i) : (i + hash(cid)) % 2 === 1) continue;
    const j = (i + 1) % N, a0 = ang[i], a1 = ang[j] + (j ? 0 : Math.PI * 2), [x, y] = place((a0 + a1) / 2, reach, 0); if (!free(x, y, 46)) continue;
    const b = { id: `b${ring}.${i}`, k: 's', name: null, m: {}, t: '', x, y, to: [], arm: -1 }, near = (L) => L.filter(n => n.k !== 'x').map(n => [Math.hypot(n.x - x, n.y - y), n]).sort((p, q) => p[0] - q[0]).filter(([d, n]) => d < 190 && clear(b, n)).map(q => q[1])[0];
    const p = near(arms[i]), q = near(arms[j]); if (!p || !q) continue;
    const help = an < 2 && i !== 0 && j !== 0; b.m = parse(help ? abSm[an++ % abSm.length] : mix[bi++ % mix.length]); b.ab = help; add(b); link(b, p); link(b, q);
  }
  if (!an) { const b = nodes.filter(n => n.id[0] === 'b').pop(); if (b) { b.m = parse(abSm[0]); b.ab = true; } }
  // what rarer frames add: a notable by the core for each step, and branches that go on past their keystones
  if (rar) {
    const gap = (i) => { const q = (ang[i] + (i + 1 < N ? ang[i + 1] : ang[0] + Math.PI * 2)) / 2, p = { x: Math.round(Math.cos(q) * 78), y: Math.round(Math.sin(q) * 78) }; let d = 1e9; for (const n of nodes) { if (n !== core) d = Math.min(d, Math.hypot(n.x - p.x, n.y - p.y) - 20); if (n.to.includes('core')) d = Math.min(d, far(p, core, n)); } return [d, i, p]; };
    const G = Array.from({ length: N }, (_, i) => gap(i)).sort((p, q) => q[0] - p[0]);
    for (let r = 1; r <= rar; r++) { const q = G[r - 1][2], n = add({ id: 'c' + r, k: 'n', name: EARLY[r][0], m: parse(EARLY[r][1]), t: '', x: q.x, y: q.y, to: [], arm: -1, rar: r }); link(n, core); }
    const grow = (i, part, from) => {   // part 0: to the notable, 1: to the second keystone, 2: to the legendary one
      const L = arms[i], x = L.find(n => n.k === 'x'), sd = x.fx[1], sm = (q) => ['s', null, L.sm[(q + i) % L.sm.length]], put = (id, [k, name, mods, t], out, side, to) => { const [px, py] = place(ang[i], out, side), n = add({ id: `${i}.${id}`, k, name, m: parse(mods), t: t || '', x: px, y: py, to: [], arm: i, ab: i === 0, rar: from }); for (const q of to) link(n, q); return n; };
      if (part === 0) { const a = put('t0', sm(0), x.fx[0] + 70, sd * 0.5, [x]); L.end = put('t1', ['n', ...L.ex[0]], x.fx[0] + 142, 0, [a]); L.out = x.fx[0] + 142; return; }
      const X = part === 1 ? L.ex[1] : LEG[cid], t = 'tuv'[part], a = put(t + 0, sm(part * 2 - 1), L.out + 68, 42, [L.end]), b = put(t + 1, sm(part * 2), L.out + 68, -42, [L.end]); L.end = put(t + 2, ['x', ...X], L.out + 142, 0, [a, b]); L.out += 142;
    };
    const ld = 1 + D.arms.findIndex(a => a[0] === 'load'), second = ld === 2 ? 3 : 2;
    grow(1, 0, 1); if (rar > 1) { grow(0, 0, 2); grow(ld, 0, 2); } if (rar > 2) { grow(1, 1, 3); grow(0, 1, 3); grow(second, 0, 3); } if (rar > 3) { grow(1, 2, 4); grow(second, 1, 4); grow(ld, 1, 4); }
  }
  return (CACHE[key] = { cid, util: u, ability: ab.name, nodes, by, size: nodes.length - 1, r: Math.max(...nodes.map(n => Math.hypot(n.x, n.y))) });
}

// ---- text
const FNAME = (f) => (FAM[f] ? FAM[f][0] : { scatter: 'Scatter Cannon', needle: 'Phase Needles' }[f] || f);
export function modText(cid, k, v) {
  const T = treeOf(cid); if (STAT[k]) return `${P(v)} ${STAT[k][0]}`; if (k.startsWith('W:')) return `${LIGHT[k.slice(2)]} ${Math.round(-v * 100)}% less`; if (FLAG[k]) return FLAG[k][1](v);
  if (k.startsWith('A:')) { const q = k.slice(2), a = T.ability; return q === 'lock' ? `${a} recharges ${Math.round(-v * 100)}% sooner` : q === 'maxT' ? `${a} lasts ${Math.round(v * 100)}% longer` : q === 'interval' ? `${a} strikes ${Math.round((1 / (1 + v) - 1) * 100)}% more often` : `${P(v)} ${a} ${q === 'rate' && T.util === 'sentry' ? 'fire rate' : ANAME[q]}`; }
  if (k.startsWith('A+')) { const q = k.slice(2), a = T.ability; return q === 'speed' ? `${P(v)} ${a} speed` : q === 'dmgMult' ? `${P(v)} damage from ${a}` : q === 'rateMult' ? `${P(v)} fire rate in ${a}` : q === 'guard' ? `${Math.round(v * 100)}% less damage taken in ${a}` : q === 'burn' ? `${P(v)} ${a} damage` : ''; }
  const [f, s] = k.split(':'), n = FNAME(f); return s === 'p' ? `${n[0].toUpperCase() + n.slice(1)} shots pierce ${v} more` : s === 'c' ? `${n[0].toUpperCase() + n.slice(1)} jumps to ${v} more` : `${P(v)} ${n} ${WSTAT[s]}`;
}
export const nodeLines = (cid, n) => { const own = n.t ? [n.t] : []; for (const k in n.m) { if (n.t && k.startsWith('A+')) continue; const s = modText(cid, k, n.m[k]); if (s) own.push(s); } return own; };
export function nodeIcon(cid, n) {
  if (n.k === 'c') return 'mechs'; if (n.ab) return treeOf(cid).util; let k = Object.keys(n.m)[0]; if (k.startsWith('W:')) { k = k.slice(2); if (['plating', 'cooling'].includes(k)) return k; if (k === 'shield') return 'shieldgen'; if (k === 'parts') return 'depot'; k += ':'; } if (STAT[k]) return STAT[k][1]; if (FLAG[k]) return FLAG[k][0];
  const f = k.split(':')[0]; return { gun: 'autocannon', beam: 'laser', rail: 'railgun', big: 'heavyac', msl: 'missiles', fire: 'flamer', bolt: 'arc', void: 'voidlash', claw: 'claws', bio: 'sporepod' }[f] || f;
}

// ---- progress
export const taken = (cid, mech) => { const T = treeOf(cid, rarOf(mech)); return T && mech && mech.sk ? mech.sk.filter(id => T.by[id] && id !== 'core') : []; };
export const openNodes = (cid, mech) => { const T = treeOf(cid, rarOf(mech)), on = new Set(['core', ...taken(cid, mech)]); return T.nodes.filter(n => !on.has(n.id) && n.to.some(id => on.has(id))).map(n => n.id); };
const KCOST = { s: 1, n: 1.6, x: 2.5 };
export const nodeCost = (mech, n) => (mech && mech.pts > 0 ? 0 : Math.round((80 + 9 * ((mech && mech.bought) | 0)) * (n.k === 'x' && n.rar ? n.rar : KCOST[n.k]) / 5) * 5);   // a rare frame's far keystones cost 3 or 4 shares
export function takeNode(cid, mech, id) {
  if (!openNodes(cid, mech).includes(id)) return false; if (!mech.sk) mech.sk = []; mech.sk.push(id); if (mech.pts > 0) mech.pts--; else mech.bought = (mech.bought | 0) + 1; return true;
}
// saves from when a garage had four plain tracks: every level bought is a free pick now. cid: nodes a reworked web no longer has are handed back as free picks too
export function fixMech(mech, cid) { if (mech && !mech.sk) { mech.sk = []; mech.bought = 0; mech.pts = Object.values(mech.up || {}).reduce((a, b) => a + (b | 0), 0); delete mech.up; }
  if (mech && cid) { const T = treeOf(cid, rarOf(mech)), ok = mech.sk.filter(id => T.by[id] && id !== 'core'); if (ok.length < mech.sk.length) { mech.pts = (mech.pts | 0) + mech.sk.length - ok.length; mech.sk = ok; } } return mech; }
// how far along a found mech already is: more in later worlds and for rarer frames, and never far behind the best one you own
export const headStart = (act, rarity, best = 0) => Math.min(30, Math.max(5 + act * 4 + rarity * 3, Math.round(best * 0.75) + rarity * 2));
// n nodes that make sense together: it heads for one notable or keystone after another by the shortest way
export function growTree(cid, n, r = Math.random, rar = 0) {
  const T = treeOf(cid, rar), on = new Set(['core']); let guard = 40;
  while (on.size - 1 < n && guard--) {
    const from = {}, q = [...on]; for (const id of q) from[id] = null; for (let i = 0; i < q.length; i++) for (const id of T.by[q[i]].to) if (from[id] === undefined) { from[id] = q[i]; q.push(id); }
    const goals = T.nodes.filter(x => !on.has(x.id) && (x.k === 'n' || x.k === 'x')).map(x => { let d = 0; for (let i = x.id; i && !on.has(i); i = from[i]) d++; return [x, d]; }).sort((a, b) => a[1] - b[1]); if (!goals.length) break;
    const near = goals.filter(g => g[1] <= Math.max(goals[0][1] + 1, n - on.size + 1)), g = (near.length ? near : goals.slice(0, 1))[(r() * (near.length || 1)) | 0][0], path = []; for (let i = g.id; i && !on.has(i); i = from[i]) path.unshift(i);
    for (const id of path) if (on.size - 1 < n) on.add(id);
  }
  on.delete('core'); return [...on];
}

// ---- effects: everything a mech's nodes add up to, or null
export function treeMods(cid, mech) {
  const L = taken(cid, mech); if (!L.length) return null; const T = treeOf(cid, rarOf(mech)), out = {}; for (const id of L) { const m = T.by[id].m; for (const k in m) out[k] = (out[k] || 0) + m[k]; } return out;
}
// total of one weapon stat over every family the weapon belongs to
export function weaponMod(T, wid, s) { if (!T) return 0; let v = 0; for (const k in T) { const i = k.indexOf(':'); if (i < 2 || k[1] === '+' || k.slice(i + 1) !== s) continue; const f = k.slice(0, i); if (f === wid || (FAM[f] && FAM[f][1].includes(wid))) v += T[k]; } return v; }
const BASE = { rateMult: 1, charges: 1, targets: 2, cap: 0.25, ramGuard: 0.5 };
export function treeAbility(def, T) {
  if (!T || def.id === 'none') return def; let d = null;
  for (const k in T) { if (k[0] !== 'A' || (k[1] !== ':' && k[1] !== '+')) continue; if (!d) d = Object.assign({}, def); const q = k.slice(2), v = T[k]; if (k[1] === ':') { if (typeof d[q] === 'number') d[q] *= Math.max(0.25, 1 + v); } else d[q] = (d[q] === undefined ? BASE[q] || 0 : d[q]) + v; }
  if (d && d.linger && (d.burn || d.life)) d.linger = Object.assign({}, d.linger, { dps: d.linger.dps * (1 + (d.burn || 0)), life: d.linger.life + (d.life || 0) });
  return d || def;
}
export const TREES = Object.keys(W);
// nodes to take, in order, to reach one: the shortest way from what is taken already
export function pathTo(cid, mech, id) {
  const T = treeOf(cid, rarOf(mech)), on = new Set(['core', ...taken(cid, mech)]), from = {}, q = [...on]; if (on.has(id) || !T.by[id]) return [];
  for (const i of q) from[i] = null; for (let i = 0; i < q.length; i++) for (const n of T.by[q[i]].to) if (from[n] === undefined) { from[n] = q[i]; q.push(n); }
  const path = []; for (let i = id; i && !on.has(i); i = from[i]) path.unshift(i); return path;
}
export function pathCost(cid, mech, path) {
  const T = treeOf(cid, rarOf(mech)), m = { pts: (mech && mech.pts) | 0, bought: (mech && mech.bought) | 0 }; let c = 0;
  for (const id of path) { c += nodeCost(m, T.by[id]); if (m.pts > 0) m.pts--; else m.bought++; } return c;
}
