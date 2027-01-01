// What an ability does, in one line, with the numbers a mech really has for it (skill web, gear and super included).
import { ABILITIES } from './combat.js';
import { treeMods, treeAbility, treeOf, taken } from './skilltree.js';
import { SUPER_NAMES } from './data.js';

const LINE = {
  shield: 'A shield soaks up hits while it is on.', cloak: 'Turn invisible. Firing gives you away for a moment.', dash: 'Run much faster, but turn slower.', repair: 'You and allies close by grow a temporary shield.',
  pounce: 'Leap onto the enemy ahead and tear into everything where you land. Nothing can hit you in the air.', regrow: 'Grow back part of your hull, even under fire.', targetLock: 'Mark the enemy you face. You deal far more damage to it.',
  jumpJets: 'Fly the way you are moving and crush what you land on. Nothing can hit you in the air.', scan: 'See every enemy around you, even through walls, and hurt them more.', smoke: 'Cover the ground ahead in smoke. Most shots at you inside it miss.',
  sentry: 'Set down a gun that shoots the nearest enemy.', brace: 'Dig in: fire faster and take less damage, but barely move.', charge: 'Run straight ahead, goring and throwing everything in the way.', blink: 'Jump the way you are moving in an instant. Lightning bursts where you stood.',
  emberTrail: 'Run faster and set the ground behind you on fire.', staticVeil: 'Your shield recharges faster and shoots lightning at enemies close by.', phaseShift: 'Shots pass through you and enemies lose you. You cannot fire.', gravityWell: 'Drag a crowd of enemies together and grind them down.',
  orbitalStrike: 'Strikes from orbit hit the thickest crowd, again and again.', overdrive: 'Fire 2.5 times as fast with half the heat, and move 30% faster.', sanctuary: 'A safe zone: less damage, temporary shields, and slowed enemies.', tempest: 'Lightning rains down on everything around you.',
  eclipse: 'Enemies and their shots crawl. You deal 60% more damage and fire 30% faster.', supernova: 'Charge up, then a huge blast. A fuller meter hits harder.', rampage: 'Move, hit and fire faster. Kills make it last longer, and your steps knock enemies back.', deadeye: 'Every shot hits its mark.',
};
const f = (v) => String(Math.round(v * 10) / 10), pc = (v) => Math.round(v * 100) + '%';
// { id, name, text, nums: [[label, value]], more: [lines the skill web added] }. st = computeStats of the mech with its gear
export function abilInfo(id, cid, mech, st) {
  const a = ABILITIES[id]; if (!a || id === 'none') return null; const sup = a.slot === 'ultimate', d = sup ? a : treeAbility(a, treeMods(cid, mech)), cdr = (st && st.mods && st.mods.cdrMult) || 1, n = [], add = (l, v) => n.push([l, v]);
  if (id === 'shield' && st) { add('Shield', Math.round(st.sh.max)); add('Recharge', `${f(st.sh.regen)}/s`); }
  if (d.maxT && d.maxT >= 1.5) add('Lasts', f(d.maxT) + 's'); if (d.lock && id !== 'shield') add('Ready again', f(d.lock / cdr) + 's'); if (d.charges > 1) add('Uses', d.charges);
  if (d.speed && (id === 'dash' || id === 'emberTrail')) add('Speed', '+' + pc(d.speed - 1)); if (d.heal) add('Hull', '+' + pc(d.heal * d.maxT)); if (d.dmgMult && !sup) add('Damage', '+' + pc(d.dmgMult - 1)); if (d.miss) add('Miss', pc(d.miss)); if (d.cap || id === 'repair') add('Shield', pc(d.cap || 0.25) + ' of hull');
  if (d.rateMult && !sup) add('Fire rate', '+' + pc(d.rateMult - 1)); if (d.guard) add('Damage taken', '\u2212' + pc(d.guard)); if (d.dmg && !sup) add('Damage', Math.round(d.dmg)); if (d.dps && !sup) add('Damage', Math.round(d.dps) + '/s'); if (d.linger) add('Fire', Math.round(d.linger.dps) + '/s');
  if (d.range && d.range > 6) add('Reach', Math.round(d.range) + 'm'); if (d.radius && id !== 'charge' && !(d.range && id === 'scan')) add('Area', f(d.radius) + 'm'); if (d.drain) add('Lasts', '~' + Math.round(1 / d.drain) + 's');
  const heat = id === 'shield' && st ? st.sh.heat : d.upkeep; if (heat) add('Heat', f(heat) + '/s'); else if (d.heat) add('Heat', f(d.heat));
  const T = sup ? null : treeOf(cid, (mech && mech.rarity) | 0);
  return { id, name: SUPER_NAMES[id] || a.name, sup, text: LINE[id] || a.desc, nums: n, more: T ? taken(cid, mech).map(x => T.by[x]).filter(x => x.ab && x.t).map(x => x.t) : [] };
}
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const abilHtml = (q, icon, more = true) => (!q ? '' : `<div class="abi${q.sup ? ' u' : ''}">${icon(q.id)}<div><b>${esc(q.name)}${q.sup ? '<small>SUPER</small>' : ''}</b><p>${esc(q.text)}</p><div class="abn">${q.nums.map(([l, v]) => `<span>${l} <em>${esc(v)}</em></span>`).join('')}</div>${more ? q.more.map(t => `<div class="abm">${esc(t)}</div>`).join('') : ''}</div></div>`);
