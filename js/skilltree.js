// Skill webs: every mech has its own. A node is { id, k: 's' small | 'n' notable | 'x' keystone, name, m: mods, t: extra text, x, y, to: [ids] }.
// mech record = profile.mechs[cid] = { rarity, sk: [node ids], bought, pts (free picks) }. All bonuses are shares that multiply the mech AND its gear; nothing has a downside.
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
  frame: ['wt5 wt5 hp4 wt5', [['Load Bearer', 'wt12'], ['Cargo Rails', 'wt8 ar8']], [['Pack Mule', 'wt20 hp8']]],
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
  bulwark:   { ab: 'T', arms: [['msl', 'F', 0], ['armor', 'W', 0, 0], ['cool', 'D', 1, 1], ['hull', 'S', 1, 0], ['gun', 'L', 0, 0]], sig: ['Deep Magazines', 'msl1 gun:m30 msl:l10'], curl: 0, gap: [] },
  wraith:    { ab: 'F', arms: [['rail', 'T', 0], ['cool', 'S', 1, 1], ['drive', 'W', 0, 1], ['power', 'D', 0, 0], ['beam', 'S', 1, 1]], sig: ['Cold Kill', 'rail:d15 kc40'], curl: 0.5, gap: [3] },
  jackal:    { ab: 'T', arms: [['gun', 'F', 1], ['hull', 'D', 2, 0], ['cool', 'S', 0, 0], ['power', 'W', 1, 0], ['drive', 'T', 0, 1]], sig: ['Point Blank', 'scatter:d18 scatter:r12 sp4'], curl: -0.3, gap: [2] },
  mender:    { ab: 'L', arms: [['cool', 'L', 0], ['beam', 'W', 0, 0], ['frame', 'D', 0, 0], ['hull', 'S', 1, 0], ['power', 'F', 0, 0], ['drive', 'D', 1, 0]], sig: ['Long Shift', 'co14 beam:h-20'], curl: 0.15, gap: [] },
  talon:     { ab: 'F', arms: [['big', 'F', 0], ['msl', 'T', 0, 0], ['armor', 'S', 1, 2], ['cool', 'W', 1, 0], ['gun', 'D', 3, 1]], sig: ['Trophy Wall', 'ramp5 big:d10'], curl: 0.3, gap: [1, 4] },
  bastion:   { ab: 'L', arms: [['big', 'L', 0], ['msl', 'F', 0, 1], ['armor', 'W', 0, 1], ['frame', 'D', 1, 0], ['cool', 'S', 1, 1], ['gun', 'D', 0, 0]], sig: ['Bigger Shells', 'big:d15 big:a25'], curl: 0, gap: [3] },
  hornet:    { ab: 'T', arms: [['msl', 'W', 0], ['drive', 'S', 0, 0], ['hull', 'D', 2, 0], ['cool', 'F', 0, 0], ['gun', 'S', 2, 2]], sig: ['Hornet Swarm', 'msl1 wh20'], curl: -0.55, gap: [0] },
  kestrel:   { ab: 'F', arms: [['gun', 'L', 2], ['drive', 'W', 0, 1], ['cool', 'T', 0, 1], ['beam', 'S', 2, 0]], sig: ['Endless Belts', 'machinegun:l60 machinegun:m40 machinegun:d10'], curl: 0.6, gap: [] },
  brand:     { ab: 'T3', arms: [['fire', 'F', 0], ['armor', 'D', 0, 2], ['cool', 'W', 1, 2], ['hull', 'S', 0, 0], ['gun', 'T', 3, 2]], sig: ['Burn It Down', 'fire:d16 fire:g12'], curl: -0.2, gap: [3] },
  anvil:     { ab: 'L', arms: [['gun', 'T', 0], ['big', 'D', 2, 1], ['frame', 'W', 0, 0], ['cool', 'S', 1, 0], ['armor', 'F', 0, 0], ['beam', 'D', 1, 0]], sig: ['Foreman', 'gun:r14 gun:m30'], curl: 0.1, gap: [2] },
  tempest:   { ab: 'T', arms: [['bolt', 'T', 1], ['cool', 'S', 1, 0], ['power', 'F', 1, 0], ['drive', 'D', 0, 1], ['shield', 'W', 0, 0]], sig: ['Eye of the Storm', 'bolt:c1 bolt:d10 sr20'], curl: 0.7, gap: [] },
  veil:      { ab: 'F', arms: [['void', 'F', 2], ['drive', 'S', 0, 1], ['cool', 'D', 0, 0], ['power', 'S', 0, 0], ['shield', 'T', 1, 2]], sig: ['Thousand Needles', 'needle:r16 void:p1'], curl: -0.7, gap: [1] },
  nova:      { ab: 'T', arms: [['fire', 'L', 0], ['cool', 'T', 1, 2], ['frame', 'D', 0, 0], ['power', 'F', 1, 0], ['shield', 'W', 0, 1]], sig: ['Second Sun', 'fire:a25 fire:d12'], curl: 0.4, gap: [] },
  wisp:      { ab: 'L', arms: [['bolt', 'S', 2], ['drive', 'W', 0, 0], ['cool', 'S', 0, 1], ['shield', 'F', 1, 1]], sig: ['Live Wire', 'bolt:r16 sp5'], curl: 0.85, gap: [2] },
  cinder:    { ab: 'F', arms: [['fire', 'W', 0], ['void', 'D', 0, 1], ['cool', 'S', 1, 0], ['drive', 'D', 0, 1], ['shield', 'F', 0, 2]], sig: ['White Blade', 'fire:d14 void:d14'], curl: -0.45, gap: [3] },
  oracle:    { ab: 'W2', arms: [['void', 'L', 0], ['fire', 'D', 2, 0], ['cool', 'S', 1, 1], ['frame', 'D', 0, 0], ['power', 'W', 0, 0], ['shield', 'T', 0, 1]], sig: ['Foresight', 'void:g20 void:d14'], curl: 0.35, gap: [] },
  skitter:   { ab: 'T', arms: [['claw', 'S', 1], ['drive', 'W', 0, 0], ['hull', 'F', 0, 0], ['bio', 'S', 0, 1]], sig: ['Blood Trail', 'claw:d12 sp5 kr2'], curl: -0.8, gap: [1] },
  behemoth:  { ab: 'F', arms: [['claw', 'D', 2], ['armor', 'W', 0, 0], ['frame', 'S', 0, 0], ['cool', 'D', 1, 1], ['hull', 'L', 0, 1], ['bio', 'T', 0, 0]], sig: ['Avalanche', 'claw:d20 steady60'], curl: 0.05, gap: [4] },
  harrow:    { ab: 'W2', arms: [['claw', 'F', 1], ['drive', 'S', 0, 1], ['cool', 'T', 0, 0], ['hull', 'W', 0, 2], ['bio', 'S', 1, 1]], sig: ['Reaper', 'claw:r12 ramp6'], curl: 0.55, gap: [2] },
  vitriol:   { ab: 'L', arms: [['bio', 'W', 0], ['cool', 'F', 0, 0], ['armor', 'S', 0, 1], ['hull', 'T', 0, 0], ['power', 'D', 1, 0]], sig: ['Rot', 'bio:a25 bio:d12'], curl: -0.4, gap: [] },
  gorehorn:  { ab: 'T', arms: [['claw', 'T', 2], ['drive', 'D', 2, 0], ['cool', 'S', 0, 0], ['armor', 'W', 1, 0], ['hull', 'F', 0, 1]], sig: ['Bone Breaker', 'claw:d22 hp8'], curl: -0.1, gap: [0, 3] },
  matriarch: { ab: 'F', arms: [['bio', 'L', 0], ['cool', 'W', 1, 0], ['frame', 'S', 0, 0], ['armor', 'D', 0, 0], ['power', 'F', 1, 0], ['hull', 'D', 0, 0]], sig: ['Great Brood', 'bio:r15 bio:a15'], curl: 0.25, gap: [5] },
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
  T3: [['s', 100, 0, -1], ['n', 176, 0, 0], ['s', 240, 54, 1], ['s', 250, 0, 1], ['s', 240, -54, 1], ['n', 314, 62, 2], ['x', 330, 0, 3], ['n', 314, -62, 4]],   // T with a third notable
  T: [['s', 100, 0, -1], ['n', 176, 0, 0], ['s', 240, 54, 1], ['s', 250, 0, 1], ['s', 240, -54, 1], ['n', 314, 62, 2], ['x', 330, 0, 3], ['s', 314, -62, 4]],
};

const parse = (s) => { const m = {}; for (const w of s.split(' ')) { const q = /^(.*?[A-Za-z])(-?[\d.]+)$/.exec(w), k = q[1], v = +q[2]; m[k] = (m[k] || 0) + (k.startsWith('A+') || WHOLE.has(k) || /:[pc]$/.test(k) ? v : v / 100); } return m; };
const rnd = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

const CACHE = {};
export function treeOf(cid) {
  if (CACHE[cid]) return CACHE[cid]; const D = W[cid]; if (!D) return null;
  const u = UTIL[cid], ab = AB[u], r = rnd(hash(cid)), nodes = [], by = {}, N = D.arms.length + 1, big = N > 6 ? 1.14 : N < 6 ? 0.96 : 1;
  const add = (n) => { nodes.push(n); by[n.id] = n; return n; }, link = (a, b) => { if (!a.to.includes(b.id)) { a.to.push(b.id); b.to.push(a.id); } };
  const core = add({ id: 'core', k: 'c', name: 'Core', m: {}, x: 0, y: 0, to: [], arm: -1 }), arms = [];
  const ang = Array.from({ length: N }, (_, i) => -Math.PI / 2 + (i + (i ? (r() - 0.5) * 0.12 : 0)) / N * Math.PI * 2);
  const place = (a, out, side) => { const q = Math.hypot(out, side) * big, th = a + Math.atan2(side, out) + D.curl * Math.max(0, out - 90) / 400; return [Math.round(Math.cos(th) * q), Math.round(Math.sin(th) * q)]; };
  for (let i = 0; i < N; i++) {
    const isA = i === 0, A = isA ? null : D.arms[i - 1], sh = SHAPE[isA ? D.ab : A[1]], th = isA ? null : TH[A[0]], flip = r() < 0.5 ? -1 : 1;
    const sm = (isA ? ab.sm : th[0]).split(' '), off = isA ? 0 : (r() * sm.length) | 0, L = []; let si = 0, ni = isA ? 0 : A[2];
    const NN = isA ? ab.n : th[1], X = isA ? ABX[cid] || ab.x : i === 1 ? D.sig : th[2][A[3]];
    sh.forEach(([k, out, side, ...from], j) => {
      const [x, y] = place(ang[i], out, side * flip), src = k === 's' ? [null, sm[(si++ + off) % sm.length]] : k === 'n' ? NN[ni++ % NN.length] : X;
      const n = add({ id: `${i}.${j}`, k, name: src[0], m: parse(src[1]), t: src[2] || '', x, y, to: [], arm: i, ab: isA }); L.push(n); for (const f of from) link(n, f < 0 ? core : L[f]);
    });
    arms.push(L);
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
  return (CACHE[cid] = { cid, util: u, ability: ab.name, nodes, by, size: nodes.length - 1, r: Math.max(...nodes.map(n => Math.hypot(n.x, n.y))) });
}

// ---- text
const FNAME = (f) => (FAM[f] ? FAM[f][0] : { scatter: 'Scatter Cannon', needle: 'Phase Needles' }[f] || f);
export function modText(cid, k, v) {
  const T = treeOf(cid); if (STAT[k]) return `${P(v)} ${STAT[k][0]}`; if (FLAG[k]) return FLAG[k][1](v);
  if (k.startsWith('A:')) { const q = k.slice(2), a = T.ability; return q === 'lock' ? `${a} recharges ${Math.round(-v * 100)}% sooner` : q === 'maxT' ? `${a} lasts ${Math.round(v * 100)}% longer` : q === 'interval' ? `${a} strikes ${Math.round((1 / (1 + v) - 1) * 100)}% more often` : `${P(v)} ${a} ${q === 'rate' && T.util === 'sentry' ? 'fire rate' : ANAME[q]}`; }
  if (k.startsWith('A+')) { const q = k.slice(2), a = T.ability; return q === 'speed' ? `${P(v)} ${a} speed` : q === 'dmgMult' ? `${P(v)} damage from ${a}` : q === 'rateMult' ? `${P(v)} fire rate in ${a}` : q === 'guard' ? `${Math.round(v * 100)}% less damage taken in ${a}` : q === 'burn' ? `${P(v)} ${a} damage` : ''; }
  const [f, s] = k.split(':'), n = FNAME(f); return s === 'p' ? `${n[0].toUpperCase() + n.slice(1)} shots pierce ${v} more` : s === 'c' ? `${n[0].toUpperCase() + n.slice(1)} jumps to ${v} more` : `${P(v)} ${n} ${WSTAT[s]}`;
}
export const nodeLines = (cid, n) => { const own = n.t ? [n.t] : []; for (const k in n.m) { if (n.t && k.startsWith('A+')) continue; const s = modText(cid, k, n.m[k]); if (s) own.push(s); } return own; };
export function nodeIcon(cid, n) {
  if (n.k === 'c') return 'mechs'; if (n.ab) return treeOf(cid).util; const k = Object.keys(n.m)[0]; if (STAT[k]) return STAT[k][1]; if (FLAG[k]) return FLAG[k][0];
  const f = k.split(':')[0]; return { gun: 'autocannon', beam: 'laser', rail: 'railgun', big: 'heavyac', msl: 'missiles', fire: 'flamer', bolt: 'arc', void: 'voidlash', claw: 'claws', bio: 'sporepod' }[f] || f;
}

// ---- progress
export const taken = (cid, mech) => { const T = treeOf(cid); return T && mech && mech.sk ? mech.sk.filter(id => T.by[id] && id !== 'core') : []; };
export const openNodes = (cid, mech) => { const T = treeOf(cid), on = new Set(['core', ...taken(cid, mech)]); return T.nodes.filter(n => !on.has(n.id) && n.to.some(id => on.has(id))).map(n => n.id); };
const KCOST = { s: 1, n: 1.6, x: 2.5 };
export const nodeCost = (mech, n) => (mech && mech.pts > 0 ? 0 : Math.round((80 + 9 * ((mech && mech.bought) | 0)) * KCOST[n.k] / 5) * 5);
export function takeNode(cid, mech, id) {
  if (!openNodes(cid, mech).includes(id)) return false; if (!mech.sk) mech.sk = []; mech.sk.push(id); if (mech.pts > 0) mech.pts--; else mech.bought = (mech.bought | 0) + 1; return true;
}
// saves from when a garage had four plain tracks: every level bought is a free pick now
export function fixMech(mech) { if (mech && !mech.sk) { mech.sk = []; mech.bought = 0; mech.pts = Object.values(mech.up || {}).reduce((a, b) => a + (b | 0), 0); delete mech.up; } return mech; }
// how far along a found mech already is: more in later worlds and for rarer frames, and never far behind the best one you own
export const headStart = (act, rarity, best = 0) => Math.min(30, Math.max(5 + act * 4 + rarity * 3, Math.round(best * 0.75) + rarity * 2));
// n nodes that make sense together: it heads for one notable or keystone after another by the shortest way
export function growTree(cid, n, r = Math.random) {
  const T = treeOf(cid), on = new Set(['core']); let guard = 40;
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
  const L = taken(cid, mech); if (!L.length) return null; const T = treeOf(cid), out = {}; for (const id of L) { const m = T.by[id].m; for (const k in m) out[k] = (out[k] || 0) + m[k]; } return out;
}
// total of one weapon stat over every family the weapon belongs to
export function weaponMod(T, wid, s) { if (!T) return 0; let v = 0; for (const k in T) { const i = k.indexOf(':'); if (i < 1 || k[0] === 'A' || k.slice(i + 1) !== s) continue; const f = k.slice(0, i); if (f === wid || (FAM[f] && FAM[f][1].includes(wid))) v += T[k]; } return v; }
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
  const T = treeOf(cid), on = new Set(['core', ...taken(cid, mech)]), from = {}, q = [...on]; if (on.has(id) || !T.by[id]) return [];
  for (const i of q) from[i] = null; for (let i = 0; i < q.length; i++) for (const n of T.by[q[i]].to) if (from[n] === undefined) { from[n] = q[i]; q.push(n); }
  const path = []; for (let i = id; i && !on.has(i); i = from[i]) path.unshift(i); return path;
}
export function pathCost(cid, mech, path) {
  const T = treeOf(cid), m = { pts: (mech && mech.pts) | 0, bought: (mech && mech.bought) | 0 }; let c = 0;
  for (const id of path) { c += nodeCost(m, T.by[id]); if (m.pts > 0) m.pts--; else m.bought++; } return c;
}
