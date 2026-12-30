// Enemy mechs: hostile pilots in the same 18 machines the player can own. These are the only thing the star map counts.
// They carry their chassis' stock guns, turn and build up speed like a mech, run hot, and shut down when they push it too far.
import * as THREE from 'three';
import { CHASSIS } from './data.js';
import { buildSuit, turnHips, walkSuit } from './mechs.js';

const { sin, cos, abs, min, max, hypot, atan2, PI } = Math, TAU = PI * 2, RED = 0xff4a28;
const SHOCK = { shock: true }, MELT = { melt: 1 }, ACID = { melt: 1.5 };
// how a pilot uses each gun: r reach, cd pause between bursts, n shots per burst, gap between them, tel warning time, heat per shot, p projectile, dmg, v speed, sp spread, c pellets
const GUN = {
  autocannon: { r: 32, cd: 1.7, n: 12, gap: 0.08, heat: 1, p: 'bullet', dmg: 3.5, v: 40, sp: 0.07, col: 0xffd060 },
  machinegun: { r: 22, cd: 1.2, n: 14, gap: 0.06, heat: 0.5, p: 'bullet', dmg: 2, v: 42, sp: 0.09, col: 0xffe0a0 },
  heavyac: { r: 28, cd: 2.7, n: 1, tel: 0.45, heat: 12, p: 'bullet', dmg: 26, v: 34, s: 2.4, aoe: 2, col: 0xffb040 },
  lbx: { r: 26, cd: 1.9, n: 1, heat: 9, p: 'bullet', dmg: 4, v: 36, sp: 0.16, c: 8, s: 0.8, col: 0xffc060 },
  scatter: { r: 19, cd: 1.3, n: 1, heat: 7, p: 'bullet', dmg: 4, v: 34, sp: 0.3, c: 6, s: 0.8, col: 0xffa050 },
  railgun: { r: 44, cd: 4.6, n: 1, tel: 1.1, heat: 26, p: 'rail', dmg: 44, v: 85, s: 1.2, col: 0xa0ffff },
  pulse: { r: 30, cd: 1.7, n: 5, gap: 0.11, heat: 2.4, p: 'plasma', dmg: 6, v: 30, sp: 0.06, s: 1, el: SHOCK, col: 0x80ffb0 },
  laser: { r: 28, cd: 1.9, n: 10, gap: 0.05, heat: 1.3, p: 'laser', dmg: 2.5, v: 62, sp: 0.03, el: MELT, col: 0xff5070 },
  heavylaser: { r: 34, cd: 3.2, n: 1, tel: 0.55, heat: 20, p: 'rail', dmg: 24, v: 90, el: MELT, col: 0xff4050 },
  ppc: { r: 38, cd: 3.4, n: 1, tel: 0.6, heat: 24, p: 'plasma', dmg: 32, v: 42, s: 1.7, el: SHOCK, col: 0x70b0ff },
  missiles: { r: 40, cd: 6.5, n: 4, gap: 0.14, heat: 5, p: 'missile', dmg: 11, v: 24, sp: 0.35, aoe: 2.4, home: 1, col: 0xff7a40 },
  srm: { r: 24, cd: 5, n: 6, gap: 0.07, heat: 4, p: 'missile', dmg: 9, v: 30, sp: 0.16, aoe: 2, col: 0xffa040 },
  lrm: { r: 46, cd: 7.5, n: 10, gap: 0.08, heat: 2.4, p: 'missile', dmg: 6, v: 26, sp: 0.6, aoe: 2, s: 0.8, home: 1, col: 0xffc070 },
  arc: { r: 26, cd: 1.6, n: 8, gap: 0.07, heat: 1.6, p: 'laser', dmg: 3, v: 70, sp: 0.06, s: 1.3, el: SHOCK, col: 0x9ff6ff },
  stormbolt: { r: 36, cd: 2.2, n: 1, heat: 11, p: 'plasma', dmg: 15, v: 36, s: 1.3, el: SHOCK, col: 0xe8ffff },
  needle: { r: 26, cd: 1.5, n: 10, gap: 0.06, heat: 1, p: 'bullet', dmg: 3, v: 50, sp: 0.06, s: 0.9, col: 0xd0a0ff },
  voidlash: { r: 26, cd: 2, n: 1, tel: 0.35, heat: 9, p: 'rail', dmg: 14, v: 60, col: 0x9040ff },
  starfire: { r: 36, cd: 2.6, n: 1, heat: 12, p: 'plasma', dmg: 18, v: 17, s: 2, aoe: 3.8, el: MELT, col: 0xff9a40 },
  cinderlance: { r: 34, cd: 2.1, n: 3, gap: 0.22, heat: 5, p: 'rail', dmg: 9, v: 52, sp: 0.03, el: MELT, col: 0xffd060 },
  bonespur: { r: 26, cd: 1.6, n: 1, heat: 4, p: 'bullet', dmg: 5, v: 42, sp: 0.14, c: 4, s: 1.2, col: 0xe8dcc0 },
  acidspitter: { r: 26, cd: 2, n: 10, gap: 0.08, heat: 1.4, p: 'plasma', dmg: 3, v: 28, sp: 0.1, s: 0.8, el: ACID, col: 0xb4ff3c },
  sporepod: { r: 30, cd: 3, n: 2, gap: 0.35, heat: 6, p: 'plasma', dmg: 13, v: 15, sp: 0.12, s: 1.6, aoe: 3.4, el: ACID, col: 0x9acd32 },
  flamer: { r: 14, cd: 1.5, n: 18, gap: 0.055, heat: 0.9, p: 'plasma', dmg: 1.7, v: 26, sp: 0.14, el: MELT, col: 0xff7a28 },
  mortar: { r: 38, cd: 3.6, n: 2, gap: 0.45, heat: 9, p: 'shell', dmg: 15, v: 19, sp: 0.05, aoe: 3.6, col: 0xffa850 },
  claws: { r: 4.2, cd: 1.1, tel: 0.35, heat: 4, melee: 3, dmg: 9, col: 0xffb090 },
  maul: { r: 5, cd: 2.4, tel: 0.75, heat: 9, melee: 4.2, dmg: 26, col: 0xffa040 },
};
const SIZE = { light: { hp: 300, armor: 0.25, spd: 0.8, turn: 0.75 }, medium: { hp: 450, armor: 0.35, spd: 0.75, turn: 0.75 }, heavy: { hp: 720, armor: 0.45, spd: 0.66, turn: 0.9 } };
const HOT = 100, NAMES = ['VASK', 'ORRIN', 'TESSARD', 'KHOLE', 'MARROW', 'SABLE', 'JUNO', 'RHEN', 'DAGG', 'ISOLDE', 'PYKE', 'CORVANE', 'BREM', 'HALLOW', 'ZEPHRA', 'GRIST'];
let K = null;

function build(e, cid, ch) {
  const paint = Object.assign({}, ch, { accent: RED }), md = e.md = buildSuit(cid, paint, false), m = md.mats; md.root.userData.dyn = true; e.body.add(md.root);
  m.body.color.multiply(new THREE.Color(0xd8a492)); if (!md.creature) m.lit.color.setRGB(1.7, 0.55, 0.4);   // weathered paint, red lamps
  e.M = { body: m.body, dark: m.body, glow: m.glow }; e.glowIdle = new THREE.Color(RED); e.mats = md.matList.slice(); e.extra = md.rig ? [md.rig] : [];
  if (ch.innateShield) K.makeShield(e, ch.radius * 1.5 + 0.9, ch.shieldColor || 0x9fd8ff, 3 * ch.scale);
  e.mech = true; e.dmgMul *= 0.82; e.heat = 0; e.hotT = 0; e.w = { walk: Math.random() * 6, legYaw: e.yaw }; e.vx = e.vz = 0; e.bst = 3; e.bT = 0; e.barName = NAMES[(Math.random() * NAMES.length) | 0] + '  \u00B7  ' + ch.name; e.pose = { strikes: [] };
  e.guns = ch.weapons.map((id, i) => ({ g: GUN[id], i, cd: 1 + i * 0.7 + Math.random(), n: 0, t: 0, tel: 0, rec: 0 })); const far = e.guns.filter(q => !q.g.melee).map(q => q.g.r); e.brawl = e.guns.some(q => q.g.melee); e.want = e.brawl ? 3 : min(...far) * 0.68;
}
function shot(e, ctx, q, aim) {
  const g = q.g, sc = e.md.scale, at = e.md.mounts[q.i] || { x: 0, y: 1, z: 1 }, s = sin(e.yaw), c = cos(e.yaw), x = e.pos.x + (at.x * c + at.z * s) * sc, z = e.pos.z + (-at.x * s + at.z * c) * sc;
  for (let k = 0; k < (g.c || 1); k++) { const a = aim + (K.R(ctx) - 0.5) * 2 * (g.sp || 0.02), sz = g.s || 1; ctx.fireProjectile({ team: 'enemy', x, z, y: min(3.6, max(1.6, (e.md.H + 0.45 + at.y) * sc)), dx: sin(a), dz: cos(a), speed: g.v * (g.c ? 0.92 + K.R(ctx) * 0.16 : 1), damage: g.dmg * e.dmgMul, radius: 0.4 + sz * 0.12, life: g.p === 'shell' ? max(0.7, e.td / g.v) : g.r * 1.35 / g.v + (g.p === 'missile' ? 1 : 0), color: g.col, kind: g.p, size: sz, aoe: g.aoe || 0, pierce: 0, el: g.el || null, homing: g.home && e.tgt && e.tgt.alive ? e.tgt : null, from: e.pos }); }
  q.rec = 1; e.heat += g.heat; if (g.s > 1.5 && ctx.shake) ctx.shake(0.08);
}
function guns(e, dt, ctx) {
  let lines = 0; const off = abs(K.wrapAng(e.tyaw - e.yaw));
  for (const q of e.guns) {
    const g = q.g; q.cd -= dt; if (q.rec > 0) q.rec = max(0, q.rec - dt * (g.melee ? 2.6 : 7));
    if (q.tel > 0) {   // winding up a big one: the line (or ring) shows where it lands, and locks at the end
      q.tel -= dt; const u = 1 - q.tel / g.tel; e.k = max(e.k, u);
      if (g.melee) { if (q.tel > 0.12) { q.lx = e.pos.x + sin(e.yaw) * g.r * 0.75; q.lz = e.pos.z + cos(e.yaw) * g.r * 0.75; } e.showRing(q.i, q.lx, q.lz, g.melee, u, g.col); }
      else { if (q.tel > 0.22) q.aim = lead(e, g); e.showLine(q.i, q.aim, K.clipLen(e, ctx, e.pos.x, e.pos.z, q.aim, g.r * 1.2), 0.5, u, q.tel > 0.22 ? g.col : 0xffffff, 2); }
      if (q.tel <= 0) { e.hideLine(q.i); e.hideRing(q.i); q.cd = g.cd * (0.85 + K.R(ctx) * 0.4);
        if (g.melee) { q.rec = 1; e.heat += g.heat; K.aoeHit(e, ctx, q.lx, q.lz, g.melee, g.dmg); K.terrain(ctx, q.lx, q.lz, g.melee, g.dmg * 1.5); K.fx(ctx, 'spark', q.lx, q.lz, { y: 1.6, color: g.col }); if (g.dmg > 20) { K.fx(ctx, 'explosion', q.lx, q.lz, { radius: 3, color: 0xe8c890, y: 0.4 }); if (ctx.shake) ctx.shake(0.35); } }
        else shot(e, ctx, q, q.aim); }
      continue;
    }
    if (q.n > 0) { q.t -= dt; e.k = max(e.k, 0.35); if (q.t <= 0) { q.t = g.gap || 0.1; q.n--; shot(e, ctx, q, lead(e, g)); if (!q.n) q.cd = g.cd * (0.85 + K.R(ctx) * 0.4); } continue; }
    if (q.cd > 0 || lines > 0 || !e.los || e.td > g.r + (g.melee ? 1.5 : 0) || off > (g.melee ? 0.9 : 0.45) || e.heat > HOT * 0.86) continue;
    if (g.tel) { q.tel = g.tel; q.aim = e.yaw; q.lx = e.pos.x; q.lz = e.pos.z; } else { q.n = g.n || 1; q.t = 0; } lines++;
  }
}
// aim where the target will be, but never further off than the arms can turn
function lead(e, g) { const T = e.tgt; if (!T) return e.yaw; const t = min(0.9, e.td / g.v) * 0.75, a = atan2(T.pos.x + e.tvx * t - e.pos.x, T.pos.z + e.tvz * t - e.pos.z), d = K.wrapAng(a - e.yaw); return e.yaw + max(-0.45, min(0.45, d)); }
function calm(e) { for (const q of e.guns) { q.n = 0; if (q.tel > 0) { q.tel = 0; q.cd = 1; } e.hideLine(q.i); e.hideRing(q.i); } }

function think(e, dt, ctx) {
  const ch = e.ch, S = e.sz; if (!e.tgt) { e.yaw += dt * 0.4; return; }
  if (e.hotT > 0) {   // shut down: it stands there and steams. Your opening
    e.hotT -= dt; e.vx *= 1 - min(1, dt * 5); e.vz *= 1 - min(1, dt * 5); e.heat = HOT * 0.35 * max(0, 1 - e.hotT / 3) + HOT * max(0, e.hotT / 3); e.stm = (e.stm || 0) - dt; if (e.stm <= 0) { e.stm = 0.12; K.fx(ctx, 'steam', e.pos.x, e.pos.z, { count: 2 }); }
    if (e.hotT <= 0) e.heat = HOT * 0.35; push(e, dt); return;
  }
  e.heat = max(0, e.heat - (ch.size === 'heavy' ? 9 : 10.5) * dt);
  if (e.heat >= HOT) { e.hotT = 3; calm(e); K.fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 2, color: 0xffa060, y: 3 }); if (ctx.sfx) ctx.sfx('overheat', 0.7, e.pos.x, e.pos.z); return; }
  // where to stand: brawlers close in, gunners keep their guns' distance and circle
  e.flipT = (e.flipT === undefined ? 1.5 : e.flipT) - dt; if (e.flipT <= 0 || (e.bumped && e.flipT < 1.2)) { e.dir = -e.dir; e.flipT = 2 + K.R(ctx) * 2.5; }
  const busy = e.guns.some(q => q.tel > 0), fwd = !e.los ? 1 : K.clamp((e.td - e.want) * 0.22, -0.8, 1), side = (ch.size === 'light' ? 1 : ch.size === 'medium' ? 0.7 : 0.45) * (e.brawl && e.td < 7 ? 0.3 : 1) * e.dir;
  let dx = e.tnx * fwd - e.tnz * side, dz = e.tnz * fwd + e.tnx * side; const l = hypot(dx, dz) || 1; let v = e.def.speed * min(1, l) * (busy ? 0.45 : 1);
  // thrusters: light mechs dodge with them, brawlers use them to reach you
  e.bst -= dt; if (e.bT > 0) { e.bT -= dt; v = e.def.speed * 2.3; dx = e.bx; dz = e.bz; if (K.R(ctx) < dt * 40) K.fx(ctx, 'spark', e.pos.x - dx * 1.5, e.pos.z - dz * 1.5, { y: 1.6, color: 0xffb060 }); }
  else if (e.bst <= 0 && e.los && !busy && (e.brawl ? e.td > 8 && e.td < 24 : ch.size !== 'heavy' && e.hurtT < 0.6)) { e.bst = (e.brawl ? 4.5 : 3.5) + K.R(ctx) * 2; e.bT = e.brawl ? 0.55 : 0.32; const a = e.brawl ? 0 : e.dir * PI / 2; e.bx = e.tnx * cos(a) + e.tnz * -sin(a); e.bz = e.tnz * cos(a) + e.tnx * sin(a); e.heat += 6; }
  const L = hypot(dx, dz) || 1, acc = (e.bT > 0 ? 60 : ch.accel * 0.9) * dt, ax = dx / L * v - e.vx, az = dz / L * v - e.vz, al = hypot(ax, az); if (al <= acc) { e.vx += ax; e.vz += az; } else { e.vx += ax / al * acc; e.vz += az / al * acc; }
  push(e, dt); e.face(ch.turn * S.turn * (busy ? 0.55 : 1), dt); e.hurtT = (e.hurtT === undefined ? 9 : e.hurtT) + dt; guns(e, dt, ctx);
}
function push(e, dt) { const v = hypot(e.vx, e.vz); if (v > 0.05) e.move(e.vx, e.vz, v, dt); if (e.bumped) { e.vx *= 0.8; e.vz *= 0.8; } }

function anim(e, dt) {
  const md = e.md, w = e.w, c = e._ctx, t = e.t; let fire = 0; for (const q of e.guns) if (q.rec > fire) fire = q.rec; const hot = e.hotT > 0 ? 1 : 0; e._sag = (e._sag || 0) + (hot - (e._sag || 0)) * min(1, dt * 5);
  if (md.pose) { const o = e.pose; o.x = e.pos.x; o.z = e.pos.z; o.aim = e.yaw; o.heat = e.heat / HOT; o.boost = e.bT > 0; o.fire = fire; o.crouch = e._sag * 0.8; o.lamp = hot ? 0.3 : 1; for (const q of e.guns) o.strikes[q.i] = q.g.melee ? q.rec : 0; md.pose(dt, o); step(e, md.rig.landed && e.gv > 1); }
  else {
    turnHips(w, e.yaw, e.vx, e.vz, e.ch.turn * 1.5, dt); const g = walkSuit(md, w, e.pos.x, e.pos.z, dt, e.def.speed, e._sag * 0.22 * md.H); md.torso.rotation.y = e.yaw; step(e, g.planted);
    const f = e.vx * sin(e.yaw) + e.vz * cos(e.yaw); md.torso.rotation.x += (md.lean + f * 0.008 + (e.bT > 0 ? 0.16 : 0) + e._sag * 0.3 - md.torso.rotation.x) * min(1, dt * 7); md.torso.rotation.z = sin(w.walk) * 0.03 * w._ga; if (md.cape) md.cape.rotation.x = 0.14 + min(0.6, e.gv * 0.05) + sin(t * 2.1) * 0.03;
  }
  for (const q of e.guns) { const m = md.wmodels[q.i]; if (m && !(md.pose && q.g.melee)) m.barrel.position.z = -q.rec * 0.35; }
}
function step(e, on) { const c = e._ctx; if (!on || !c || !e.alive) return; const k = e.ch.mass || 2; e._st = (e._st || 0) + 1; if (e.md.rig && e.md.rig.nl > 3 && e._st & 1) return; if (c.sfx) c.sfx('step', 0.45 + k * 0.14, e.pos.x, e.pos.z); if (k > 2.8 && c.shake && c.player) { const d = hypot(e.pos.x - c.player.pos.x, e.pos.z - c.player.pos.z); if (d < 22) c.shake(0.1 * (1 - d / 22) * k / 4); } }

function deathUpdate(e, dt, ctx) {
  const md = e.md, b = e.body; e.deathT += dt; const t = e.deathT, D = 1.7; e.mesh.position.set(e.pos.x, 0, e.pos.z); e._eVis = true;
  if (md.pose) md.pose(dt, { x: e.pos.x, z: e.pos.z, aim: e.yaw, dead: min(1, t * 1.5), lamp: max(0, 1 - t * 1.5) });
  else { const u = min(1, t / D), s = u * u; e._sag = 0; walkSuit(md, e.w, e.pos.x, e.pos.z, dt, 9, (0.12 + 0.3 * s) * md.H); md.torso.rotation.x = md.lean + 0.65 * s; md.torso.rotation.z = 0.35 * s * e.dir; }
  e.nextFx -= dt; if (e.nextFx <= 0 && t < D) { e.nextFx = 0.24; const a = K.R(ctx) * TAU, r = K.R(ctx) * e.radius; K.fx(ctx, 'explosion', e.pos.x + sin(a) * r, e.pos.z + cos(a) * r, { radius: 1.3 + K.R(ctx) * 1.3, color: 0xff8a40, y: 1 + K.R(ctx) * 4 }); if (ctx.shake) ctx.shake(0.16); }
  if (!e._boom && t > D) { e._boom = true; K.fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: e.radius * 3, color: 0xff7a30, y: 1.8 }); K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 10, life: 0.6, color: RED }); K.fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 22, scale: 1.5, color: RED, y: 2.5 }); if (ctx.shake) ctx.shake(0.6); }
  if (t > D) b.position.y = -(t - D) * 5; if (t > D + 1) { e.removeMe = true; e.mesh.visible = false; e.dispose(); } return true;
}

export function installRivals(DEFS, HGT, api) {
  K = api;
  for (const cid in CHASSIS) {
    const ch = CHASSIS[cid], S = SIZE[ch.size], sh = ch.innateShield, bio = ch.faction === 'mutant';
    DEFS['mech_' + cid] = { hp: Math.round(S.hp * (sh ? 0.45 : bio ? 1.05 : 1)), shield: sh ? Math.round(S.hp * 0.36) : 0, armor: sh || bio ? 0 : S.armor, radius: ch.radius * 0.95, speed: ch.speed * S.spd, scale: 1, rise: 4, muzzle: 2, muzzleY: 3, glow: RED, death: 'blow', deathDur: 1.7, stunResist: 0.4, fixedBody: true,
      build(e) { e.ch = ch; e.sz = S; build(e, cid, ch); }, think, anim, deathUpdate, onBreak(e) { calm(e); } };
    HGT['mech_' + cid] = 5.4 * ch.scale;
  }
}
