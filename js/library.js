// The library: a browsable reference for mechs, enemies, weapons, gear, worlds and rules.
// Every number is read from the game's own data, so balance changes show up here by themselves. Only the enemy notes and rules are written by hand.
import { TRAITS } from './champions.js';
import { CHASSIS, SIZE_NAME, rosterOf, ENEMY_KINDS, WEAPON_NAMES, WEAPON_CLASS, WEAPON_WEIGHT, SUPER_MODELS, SUPER_NAMES, MODELS, COMP_TYPES, SPECIALS, WEAPON_SPECIALS, SYSTEMS, SYS_WEIGHT, RARITY, MECH_BASE_RARITY,
  SHOCK_MULT, DMG_TYPES, dmgType, GEAR_UP_MAX, makeComponent, statLines, viewText } from './data.js';
import { WEAPONS, ABILITIES } from './combat.js';
import { ENVS, FEATURES, FUEL_NEED } from './campaign.js';
import { icon } from './icons.js';

const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (v) => (Math.round(v * 10) / 10).toString();
const pct = (v) => Math.round(v * 100) + '%';

const FAC = { machine: ['Machines', '#e8a050'], beast: ['Mutants', '#9fd47a'], bioid: ['Bioids', '#ff9a78'], ascendant: ['Ascendants', '#c89cff'] };
const CLS = { machine: ['Mech guns', '#8fb8d8', 'Ascendant mechs need a Gun Mount Rig'], ascendant: ['Arcane', '#c89cff', 'Other mechs need an Aether Adapter'], mutant: ['Bioid growths', '#ff9a78', 'Mechs need a Biograft Harness'] };

// what it does, how to beat it
const FOES = {
  drone: ['Fast flier. Shoots single bolts and sometimes dives.', 'It dives straight along the line it shows. Step aside.'],
  trooper: ['Stops, takes aim, then fires a 3-shot burst.', 'Move sideways when it stops.'],
  turret: ['Bolted down. Locks a line, then fires 5 shots.', 'It turns slowly while locking on. Circle it.'],
  charger: ['Winds up, then rams in a straight line.', 'Its line locks just before it runs. Sidestep, then hit it while it is dazed.'],
  spitter: ['Slow fans of 3 or 5 plasma shots.', 'Keep your distance and walk through the gaps.'],
  sniper: ['One huge long-range shot after a slow charge.', 'Break its line of sight early, or move the moment its line stops following you.'],
  artillery: ['Lobs shells at where you are heading.', 'Get close. It cannot fire at point-blank range.'],
  heavy: ['Wide volleys at range. Slams the ground up close.', 'Fight from mid range and melt its armor.'],
  ravager: ['Leaps onto a marked spot.', 'Leave the mark once it locks, then shoot while it pants.'],
  gorger: ['Lobs acid that leaves pools and melts armor. Belches if you get close.', 'Kill it first. Its pools stop hurting when it dies.'],
  bonecaster: ['Sends lines of bone spikes along the floor.', 'The lines lock just before they erupt. Step between them.'],
  brute: ['Shoulder-charges at range. Pounds the ground up close.', 'Bait the charge into a wall and it stays dazed twice as long.'],
  bio_stalker: ['Light. Circles to your flank, dashes in and rakes with its claws. Heals when left alone.', 'Dodge the line, then burst it down as it backs off.'],
  bio_hulk: ['Heavy. Brings its maul down up close and fires bone spurs at range. Heals when left alone.', 'Save a missile for it. Bullets, blades and missiles hit it hardest.'],
  bio_pilot: ['The creature that was driving the body. Bites.', 'Weak. Shoot it before it reaches you.'],
  asc_tempest: ['Keeps away, throwing chain lightning and marked strikes. Hits shields harder.', 'Break its shield fast and keep moving.'],
  asc_veil: ['Vanishes, reappears and fires a burst. Leaves decoys that explode.', 'A purple ring shows where it will appear. Aim there.'],
  asc_nova: ['Calls armor-melting meteors and wells that drag you in.', 'It is slow. Rush it between casts.'],
  scout: ['Races around you firing a light gun.', 'Fast but thin. Lead it, or let it come to you.'],
  gatling: ['Bolted down. Spins up once, then hardly ever stops firing.', 'It turns slowly. Outrun the stream or break its line of sight.'],
  flamer: ['Bolted down. Sweeps fire over everything close.', 'It cannot reach far. Stay out of the marked cone.'],
  battery: ['Bolted down. Launches packs of homing missiles.', 'Put a wall between you and the missiles.'],
  lancer: ['Bolted down. Sweeps an armor-melting beam across the room.', 'The far edge of the sweep is marked first. Get behind it or behind cover.'],
  mortar: ['Bolted down. Rains shells on where you are heading.', 'Change direction. It cannot fire at point-blank range.'],
  aegis: ['Halves the damage everything near it takes.', 'Break it first.'],
  furnace: ['Rolls in and pours fire in a wide cone. Its tank explodes when it dies.', 'Kill it next to its friends.'],
  siegetank: ['Drives and aims separately. One heavy shell at a time.', 'Move when its line turns white. Its armor melts well.'],
  carrier: ['Keeps its distance and launches waves of missiles.', 'Rush it. It is slow and has nothing for close range.'],
  acolyte: ['Small floating caster. Comes in groups, one bolt each.', 'Area damage clears them quickly.'],
  prism: ['Fixed crystal. Its beam hurts more the longer it touches you.', 'Crystals without a shot feed their power into one that has it. Break that one first.'],
  seer: ['Restores the shields and hull of everyone around it.', 'Kill it before anything else.'],
  sentinel: ['Ancient guard. Slams the ground up close and throws stones at range.', 'Break its shield with lightning, then stay at mid range.'],
  bio_crawler: ['Fast, tiny and never alone. Leaps and bites.', 'Keep moving back while you fire. Anything that explodes helps.'],
  bio_bloater: ['Waddles up to you and bursts into acid.', 'Pop it from afar, next to its friends.'],
  bio_wasp: ['Flies in, fires bursts and dives along a line.', 'Sidestep the dive and shoot it as it passes.'],
  bio_spiner: ['Rooted. Throws fans of bone spines.', 'Walk through the gaps or circle it.'],
  bio_burrower: ['Digs under you and bursts out of the ground.', 'Leave the ring, then punish it while it is up.'],
  fabricator: ['A factory. Keeps building machines while it stands.', 'Break it early. It only has parts for a few more.'],
  obelisk: ['Keeps calling Acolytes. Sends out a shock ring if you stand close.', 'Lightning drops its shield fast. Break it early.'],
  bio_nest: ['Keeps hatching Brood Crawlers.', 'Break it early and the hatching stops.'],
  den: ['Mutants keep crawling out of it.', 'Break it early and they stop coming.'],
  martyr: ['A moving fortress. Heavy cannons, gatlings, shell rain, homing missiles and a ram.', 'Melt its armor, and get out of its lane when the ground lights up.'],
  archon: ['The oldest Ascendant. Blades, lightning, meteors, a turning cross of beams, and a sun.', 'Lightning breaks its shield, which also stops the spell it is casting.'],
  broodmaw: ['The mother of the hive. Claws, acid, spines, and a brood that never ends.', 'Save some shots for the young.'],
  sandmaw: ['A burrowing worm. Swallows the ground under you, over and over when hurt.', 'Leave the ring, then fire everything while it stands.'],
  titan: ['Stomps, swats, and roars to enrage mutants and call Ravagers.', 'Back out before the stomp lands, and clear the Ravagers.'],
  boss: ['Spinning fire, charges, volleys and drone waves. Gets tougher at two thirds and one third hull.', 'Its shot rings always leave a gap. Melt its armor early.'],
  colossus: ['Siege cannons, gatling, stomps and trampling runs. Something smaller is alive inside.', 'Hit the engine on its back for +50% damage.'],
  hivelord: ['Flak, bombing runs, a sweeping armor-melting beam and endless fliers.', 'Hit it while its bays are open for +60% damage. Enough damage staggers it.'],
  phantom: ['Teleports and splits into illusions. Flees twice before its last stand.', 'Only the real one casts a shadow.'],
  hive_diver: ['Launched by the Carrion Carrier. Crashes into a marked spot and explodes.', 'Shoot it early or leave the ring.'],
  hive_stinger: ['Launched by the Carrion Carrier. Circles and fires short bursts.', 'Move sideways off its line.'],
};
const FOE_GROUPS = [['machine', 'MACHINES'], ['beast', 'MUTANTS'], ['bioid', 'BIOIDS'], ['ascendant', 'ASCENDANTS'], ['boss', 'BOSSES']];
const isBig = (k) => { const d = ENEMY_KINDS[k]; return !!(d.act || d.big || k === 'boss'); };

const RULES = [
  ['heat', 'Heat', ['Firing, devices, shields and most abilities make heat.', 'At the limit you overheat: weapons shut off and you slow down until it drops to 35%.', 'Bioids never shut down. Past the limit they burn: 20% over costs 20% of the full hull every second.', 'The screen edges glow red from 80% heat in a Bioid.', 'Standing still cools faster.']],
  ['plating', 'Armor', ['Each hit is reduced by two random rolls from 0 to your armor, added together.', 'At least 20% of a hit always gets through.', 'Front, sides and rear are separate.', 'Armor does nothing while a shield is up.', 'Melting attacks wear it off. Repair bays restore it.']],
  ['missiles', 'Missiles', ['Few uses, big payloads. Save them for bosses, heavies and crowds.', 'Put them in their own group: each tap launches one rack.', 'Racks with several uses reload between launches.', 'They leave the tube slowly, then speed up. Launch early.', 'Repair bays refill them. Bulwarks, Missile Magazines and the Deep Magazine perk add uses.']],
  ['regrow', 'Bioids and mutants', ['Mutants are monsters. They think and move for themselves.', 'Bioids are grown bodies with no mind. A creature seals itself inside to pilot one.', 'Bioids have huge hulls but do not heal on their own.']],
  ['shield', 'Shields', ['A shield starts to recharge after 8 seconds without a hit. Any hit restarts the wait.', 'A raised shield holds part of your heat bar (marked blue). Bigger shields hold more, up to half.', 'Overheat and your shield drops for 10 seconds, unless it runs on a Shield Circuit.', 'Shields take damage first and protect your armor from melting.', 'Enemies whose shield breaks are stunned briefly and take 25% more damage.']],
  ['laser', 'Damage types', ['Two types have a strength. Nothing is weak.', `ELECTRIC beats SHIELDS: +${pct(SHOCK_MULT - 1)} damage. ${names('shock')}.`, `MELTING beats ARMOR: ignores half of it and wears it off. ${names('melt')}.`, `RAW is plain damage. ${names('raw')}.`, 'Enemy weapons follow the same rules against you.']],
  ['stabilizers', 'Weight', ['Heavier loads slow you, by up to 30% at your limit.', 'Rams, melee and blasts knock you off balance. Heavy mechs shrug off more, and Stabilizers help.',  'Past the limit, speed and turning drop fast. At 1.5 times the limit you cannot move.', 'Walk over small enemies to crush them. Heavier mechs crush harder.']],
  ['supernova', 'Surroundings', ['Red barrels, tanks, ammo, sacs, gas bulbs and charged crystals explode. They hurt you too.', 'Factories, obelisks, nests and dens call reinforcements until you break them.', 'Flame vents, storm glyphs, acid geysers and bone traps warn before they strike. They hit enemies too.', 'Grass, webs, bones and eggs can be walked through.', 'Crystals and barrels break when you walk into them, but you stumble. Low rocks and crates need a medium or heavy mech.', 'An orrery stops about half of the shots that pass through it.']],
  ['mechs', 'Enemy mechs', ['The star map counts mechs like yours: light, medium and heavy. Nothing smaller.', 'They use the same machines and guns as you. One is a duel. Two at once is trouble.', 'They run hot. Push them until they shut down, then hit hard.', 'They often drop a part.']],
  ['crown', 'Champions', ['Named foes with a ring of blades at their feet. Always drop a better part.', ...Object.values(TRAITS).map(t => `${t.title.replace('the ', '').toUpperCase()}: ${t.desc}`)]],
  ['repair', 'Repair bays', ['Stop on one to restore hull and armor and clear heat.', 'Your mech shuts down while it works and restarts with full shields and ammo.', 'Emergency Restart ends it early. A Systems Bypass keeps your weapons and shields on.', 'Each bay holds a limited charge.']],
  ['supernova', 'Supers', ['Supers charge slowly over time, and faster as you fight.', 'Most drain while active. Supernova spends everything at once.']],
  ['skull', 'Reinforcements', ['They never stop, and every wave hits harder than the last.', 'Stand on an exit pad to leave: a short shutdown, then a 3 second lift.', 'An Ejector Seat gets you out when your mech is destroyed.']],
  ['fuel', 'Campaign', [`Collect ${FUEL_NEED} fuel cells to jump to the next world.`, 'Each world has a boss. Beat the last one to reach the fortress.', 'You can bring home more mechs from mech ports.']],
  ['ship', 'Shuttle', ['The hold has a weight limit. Mechs, their gear and loose parts all count.', 'Too heavy and it stays put: scrap gear or a mech, or sell gear at a store.', 'Enemy mechs, champions and bosses drop schematics. You keep them even if the run is lost.', 'Schematics unlock the shuttle\u2019s own web: hold, clearance, stores, scrap, scans and crew.', 'Each scan grade shows more about a site. The fifth names the mechs you will fight.']],
  ['skull', 'Fortresses', ['Lead up to five of your mechs inside. When yours falls, you take over the next.', 'Mechs lost there are gone for good. Repair bays patch up everyone close by.', 'Take a fortress to open the next difficulty and the next fortress.']],
  ['garage', 'Upgrades', ['Every mech has its own skill web. Garages unlock its nodes for scrap.', 'Skill bonuses multiply the mech and its gear together.', 'Mechs you find already have some of their web unlocked.', 'Rarer mechs have longer webs with stronger upgrades at the ends.', 'Every mech has a branch for carrying more.', `Garages upgrade gear ${GEAR_UP_MAX} times.`, 'Devices that only switch on or off cannot be upgraded.', 'Stores pay full price for gear. Anywhere else you scrap it for half.', 'Rarer gear starts stronger. Legendary parts and weapons carry a perk.']],
];
const strong = (el) => { const t = DMG_TYPES[dmgType(el)]; return !t.vs ? '' : row('Strong against', `<span style="color:${t.css}">${t.vs} (${t.bonus})</span>`); };
const weakTo = (k) => `<span style="color:${DMG_TYPES[k].css}">${DMG_TYPES[k].name}</span>`;
const foeWeak = (e, d) => { const w = [e.maxShield && 'shock', e.plateMax && 'melt'].filter(Boolean); return w.length ? row('Weak to', w.map(weakTo).join(', ')) : ''; };
const HARMS = new Set(['orbitalStrike', 'tempest', 'supernova', 'rampage']);   // supers that deal damage themselves
function names(type) { return Object.keys(WEAPONS).filter(k => dmgType(WEAPONS[k]) === type).map(k => WEAPON_NAMES[k]).join(', '); }

const row = (k, v) => `<div class="lr"><span>${k}</span><b>${v}</b></div>`;
const bar = (ic, lab, val, frac) => `<div class="sbar">${icon(ic)}<span>${lab}</span><i><u style="width:${Math.round(Math.max(0, Math.min(1, frac)) * 100)}%"></u></i><b>${val}</b></div>`;
const abil = (id) => { const a = ABILITIES[id]; return a ? `<div class="la">${icon(id)}<div><b>${esc(a.name)}</b><p>${esc(a.desc)}</p></div></div>` : ''; };
const head = (name, sub) => `<h2>${esc(name)}</h2><div class="role">${sub}</div>`;
const common = (type, id, ri) => makeComponent(type, id, ri, 1, () => 0.5, { vary: false, special: false });

// ---- pages: each returns [{ group, items: [{ id, name, sub, color, show(ui, foe) , html(foe) }] }]
const PAGES = {
  mechs: () => rosterOf(Object.keys(CHASSIS)).map(({ label: group, ids }) => ({ group, items: ids.map(id => {
    const c = CHASSIS[id], sh = c.innateShield, guns = {}; for (const w of c.weapons) guns[w] = (guns[w] || 0) + 1;
    return { id, name: c.name, sub: `${SIZE_NAME[c.size]} \u00B7 ${c.role}`, color: hex(c.accent), mech: [id, c.weapons], html: () => head(c.name, `${SIZE_NAME[c.size]} \u00B7 ${esc(c.role)} \u00B7 from ${RARITY[MECH_BASE_RARITY[id] || 0].name}`)
      + bar('hull', 'HULL', c.hp, c.hp / 1600) + (sh ? bar('shield', 'SHIELD', sh.max, sh.max / 400) : '') + bar('speed', 'SPEED', f1(c.speed), c.speed / 13.5) + bar('heat', 'HEAT', c.heatCap, c.heatCap / 320) + bar('cooling', 'COOL', c.cool, c.cool / 26)
      + row('Armor', c.noPlating ? 'none, cannot fit plating' : c.armor + ' all sides') + row('Weight limit', c.maxWeight + 't') + row('Sees', viewText(c)) + row('Hardpoints', `${c.slots}, ${c.weapons.length} filled at the start`)
      + (c.faction === 'mutant' ? row('Overheating', 'burns the hull, never shuts down') + row('Weak to', weakTo('raw')) : '') + (c.meleeMult ? row('Melee damage', '+' + pct(c.meleeMult - 1)) : '') + (c.missileAdd ? row('Missile racks', `+${c.missileAdd} use`) : '')
      + row('Starts with', Object.keys(guns).map(w => (guns[w] > 1 ? guns[w] + '\u00D7 ' : '') + esc(WEAPON_NAMES[w])).join(', '))
      + [c.utility, c.ultimate].filter(Boolean).map(abil).join('') };
  }) })),

  enemies: () => FOE_GROUPS.map(([g, group]) => ({ group, items: Object.keys(FOES).filter(k => (g === 'boss' ? isBig(k) : !isBig(k) && ENEMY_KINDS[k].faction === g)).map(k => {
    const d = ENEMY_KINDS[k], fac = FAC[d.faction], name = d.label.replace('Ascendant ', '');
    return { id: k, name, sub: g === 'boss' ? fac[0] : '', color: fac[1], foe: k, html: (e) => head(name, g === 'boss' ? 'Boss \u00B7 ' + fac[0] : fac[0])
      + `<p>${esc(FOES[k][0])}</p><p class="tip"><b>TIP</b> ${esc(FOES[k][1])}</p>`
      + (e ? (isBig(k) ? row('Hull', 'depends on the site') : row('Hull', e.maxHp + '+')) + (e.maxShield ? row('Shield', e.maxShield + '+') : '') + (e.plateMax ? row('Armor', `blocks ${pct(e.def.armor)} until melted`) : '') + foeWeak(e, d) + row('Speed', e.def.static ? 'fixed in place' : f1(e.def.speed)) : '') };
  }) })),

  weapons: () => ['machine', 'ascendant', 'mutant'].map(cls => ({ group: CLS[cls][0].toUpperCase(), items: Object.keys(WEAPONS).filter(w => WEAPON_CLASS[w] === cls).map(id => {
    const w = WEAPONS[id], n = w.count || 1, dps = w.dmg * n * w.rate, hps = w.heat * w.rate, U = w.uses, M = w.melee, L = w.linger;
    const B = w.ramp, notes = [B ? `Holds a steady beam on one target. Damage builds to ${B.dmg}\u00D7 and melting to ${B.melt}\u00D7 over ${B.t}s.` : '', B ? 'Losing or changing the target starts the build-up over.' : '', M ? 'Hits everything in front of you, within reach.' + (M.stun ? ' Stuns.' : '') : '', w.fire ? 'Sets targets on fire' : '', w.lob ? 'Lobbed: lands on the aimed point' : '', U ? 'Tap its group to launch. Refill at a repair bay.' : '', w.homing ? 'Homes in on targets' : '', w.pierce ? `Pierces ${w.pierce} target${w.pierce > 1 ? 's' : ''}` : '', w.chain ? `Arcs to ${w.chain} more enemies` : '', w.aoe ? `Explodes in a ${w.aoe}m radius` : '', L ? `Leaves a ${L.slow ? 'slowing ' : ''}pool: ${f1(L.dps)} damage/s for ${L.life}s` : ''].filter(Boolean);
    return { id, name: WEAPON_NAMES[id], sub: '', color: CLS[cls][1], mech: [{ machine: 'jackal', ascendant: 'tempest', mutant: 'behemoth' }[cls], [id, id, id]], html: () => head(WEAPON_NAMES[id], esc(CLS[cls][0]))
      + (U ? bar('pulse', 'DAMAGE', Math.round(w.dmg * n), w.dmg * n / 1500) + bar('targeting', 'RANGE', w.range + 'm', w.range / 104) + bar('missiles', 'USES', U, U / 6) : bar('pulse', 'DMG/S', B ? `${f1(dps)}\u2013${f1(dps * B.dmg)}` : f1(dps), dps * (B ? B.dmg : 1) / 80) + bar('targeting', M ? 'REACH' : 'RANGE', w.range + 'm', w.range / 104) + bar('heat', 'HEAT/S', f1(hps), hps / 40))
      + (B ? '' : row(U ? 'Warheads' : M ? 'Per hit' : 'Per shot', `${f1(w.dmg)}${n > 1 ? ' \u00D7 ' + n : ''}`) + (U ? (U > 1 ? row('Reload', w.reloadT + 's') : '') + row('Heat', w.heat + ' per launch') : row(M ? 'Swings' : 'Fire rate', f1(w.rate) + '/s'))) + (w.ammo ? row('Ammo', `${w.ammo}, reloads in ${w.reloadT}s`) : '')
      + strong(w)
      + row('Weight', WEAPON_WEIGHT[id] + 't') + notes.map(t => `<p class="nt">${esc(t)}</p>`).join('') + `<p class="nt dim">${esc(CLS[cls][2])}</p>` };
  }) })).concat({ group: 'SUPERS', items: SUPER_MODELS.map(m => ({ id: 's_' + m.id, name: SUPER_NAMES[m.id], sub: '', color: CLS[m.wclass][1], ic: m.id, html: () => {
    const a = ABILITIES[m.id];
    return head(SUPER_NAMES[m.id], 'Super \u00B7 ' + esc(CLS[m.wclass][0])) + `<p>${esc(a.desc)}</p>` + (a.drain ? row('Full charge lasts', Math.round(1 / a.drain) + 's') : '') + (HARMS.has(m.id) ? strong(a) : '') + row('Weight', m.weight + 't') + `<p class="nt dim">${esc(CLS[m.wclass][2])}</p>`;
  } })) }),

  gear: () => [{ group: 'PARTS', items: ['plating', 'cooling', 'shield', 'reactor', 'servo', 'weaponmod'].map(t => ({ id: t, name: COMP_TYPES[t].name, sub: '', color: '#e0a24a', ic: t === 'shield' ? 'shieldgen' : t, html: () => {
    const sp = SPECIALS[t][0], base = (id, ri, keys) => { const s = common(t, id, ri).stats, o = {}; for (const k of keys) o[k] = s[k]; return statLines(o); };
    return head(COMP_TYPES[t].name, `Up to ${COMP_TYPES[t].max} per mech \u00B7 Common to Legendary`)
      + MODELS[t].map(m => { const ks = Object.keys(m.stats), lo = base(m.id, 0, ks), hi = base(m.id, 4, ks); return `<div class="lm"><b>${esc(m.name)}</b><small>${m.weight}t</small>${lo.map((l, i) => { const [v, ...r] = l.split(' '); return `<span><em>${v}</em> to <em>${hi[i].split(' ')[0]}</em> ${esc(r.join(' '))}</span>`; }).join('')}</div>`; }).join('')
      + `<div class="la perk"><i>\u2605</i><div><b>${esc(sp.name)}</b><p>${esc(sp.desc(sp.v[1]))}</p></div></div><p class="nt dim">Legendary perk, at its strongest</p>`;
  } })) },
  { group: 'DEVICES', items: Object.values(SYSTEMS).map(s => ({ id: s.id, name: s.name, sub: '', color: '#8fb86a', ic: s.id, html: () => {
    const gain = statLines({ sysPower: 0.8 }, s.id)[0];
    return head(s.name, `Device \u00B7 up to ${COMP_TYPES.system.max} per mech`) + `<p>${esc(s.desc)}</p>` + row('Heat', `+${f1(s.heat)}/s`) + row('Weight', SYS_WEIGHT[s.id] + 't') + (gain ? row('Legendary', esc(gain)) : '');
  } })) },
  { group: 'RARITY', items: [{ id: 'rarity', name: 'Rarity', sub: '', color: '#ffb02e', ic: 'loot', html: () => { const t = RARITY.reduce((a, r) => a + r.weight, 0); return head('Rarity', 'Basic drop odds') + RARITY.map(r => row(`<span style="color:${r.color}">${r.name}</span>`, f1(r.weight / t * 100) + '%')).join('') + '<p class="nt">Harder sites drop better loot.</p>'; } },
    { id: 'perks', name: 'Weapon perks', sub: '', color: '#ffb02e', ic: 'weaponmod', html: () => head('Weapon perks', 'Legendary weapons, and a few Epic ones') + Object.values(WEAPON_SPECIALS).map(s => `<div class="la perk"><i>\u2605</i><div><b>${esc(s.name)}</b><p>${esc(s.desc)}${s.classes ? ` <span class="dim">${s.classes.map(c => CLS[c][0]).join(', ')} only.</span>` : ''}</p></div></div>`).join('') }] }],

  worlds: () => [{ group: 'WORLDS', items: Object.values(ENVS).map(w => ({ id: w.id, name: w.name, sub: w.kind, color: w.color, html: () => head(w.name, esc(w.kind)) + '<p>Who you will fight here:</p>'
    + Object.keys(w.fac).sort((a, b) => w.fac[b] - w.fac[a]).map(k => `<div class="sbar fac" style="--c:${FAC[k][1]}"><span>${FAC[k][0]}</span><i><u style="width:${pct(w.fac[k])};background:${FAC[k][1]}"></u></i><b>${pct(w.fac[k])}</b></div>`).join('') })) },
  { group: 'ON THE MAP', items: Object.values(FEATURES).map(x => ({ id: 'f_' + x.id, name: x.name, sub: '', color: '#e0a24a', ic: x.id, html: () => head(x.name, 'Star map') + `<p>${esc(x.desc)}</p>` })) }],

  rules: () => [{ group: 'HOW IT WORKS', items: RULES.map(([ic, name, lines]) => ({ id: name, name, sub: '', color: '#e0a24a', ic, html: () => head(name, 'How it works') + lines.map(l => `<p class="nt">${esc(l)}</p>`).join('') })) }],
};
const TABS = [['mechs', 'MECHS'], ['enemies', 'ENEMIES'], ['weapons', 'WEAPONS'], ['gear', 'GEAR'], ['worlds', 'WORLDS'], ['rules', 'RULES']];
const cache = {};
export const pageOf = (tab) => cache[tab] || (cache[tab] = PAGES[tab]());

export function renderLibrary(ui, M) {
  const L = ui.lib || (ui.lib = { tab: 'mechs', sel: {}, top: {} });
  M.innerHTML = ''; M.onclick = null; M.dataset.tab = 'library'; M._tab = 'library'; M.classList.add('stage');
  const topRow = document.createElement('div'); topRow.className = 'topRow';
  const back = document.createElement('div'); back.className = 'btn back'; back.textContent = 'BACK'; ui._on(back, () => ui.closeLibrary());
  const tabs = document.createElement('div'); tabs.className = 'tabs';
  for (const [id, label] of TABS) { const t = document.createElement('div'); t.className = 'tab' + (L.tab === id ? ' on' : ''); t.textContent = label; ui._on(t, () => { L.tab = id; renderLibrary(ui, M); }); tabs.appendChild(t); }
  topRow.append(back, tabs); M.appendChild(topRow);

  const st = document.createElement('div'); st.className = 'mstage lib'; const rail = document.createElement('div'), d = document.createElement('div'); rail.className = 'chips scroll'; d.className = 'mdetail';
  const groups = pageOf(L.tab), all = groups.flatMap(g => g.items), chips = {};
  const pick = (it) => {
    L.sel[L.tab] = it.id; for (const k in chips) chips[k].classList.toggle('on', k === it.id);
    const live = !!(it.mech || it.foe); st.classList.toggle('flat', !live); M.classList.toggle('libflat', !live);
    const foe = ui.h.onLibPreview ? ui.h.onLibPreview(it) : null;   // the live enemy also supplies its real stats
    d.style.setProperty('--c', it.color); d.innerHTML = (it.ic ? `<div class="lic">${icon(it.ic)}</div>` : '') + it.html(foe); d.scrollTop = 0;
  };
  for (const g of groups) {
    const h = document.createElement('div'); h.className = 'lgrp'; h.textContent = g.group; rail.appendChild(h);
    for (const it of g.items) { const c = chips[it.id] = document.createElement('div'); c.className = 'chip'; c.style.setProperty('--c', it.color); c.innerHTML = `<b>${esc(it.name)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}`; ui._on(c, () => pick(it)); rail.appendChild(c); }
  }
  rail.addEventListener('scroll', () => { L.top[L.tab] = rail.scrollTop; }, { passive: true });
  st.append(rail, d); M.appendChild(st); const keep = L.top[L.tab] || 0;
  pick(all.find(x => x.id === L.sel[L.tab]) || all[0]); rail.scrollTop = keep;
}
