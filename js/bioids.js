// Playable Bioids: a sculpted, rigged creature (rig.js) wearing the same interface as a mech suit, so combat, hangar and mech ports treat both alike.
import * as THREE from 'three';
import { Rig, fleshMat, bodyInfo, hasBody } from './rig.js';

const { sin, max, min, PI } = Math, Q = PI / 2;
const GLOW = { skitter: 0xff7a30, harrow: 0xffb040, vitriol: 0xa8f040, behemoth: 0xff9040, gorehorn: 0xff5424, matriarch: 0xff5cb4 };
const RAR = [null, 0x6fe07c, 0x5ab4ff, 0xbe80ff, 0xffb63c], BONE = [0xffffff, 0xf4fff0, 0xe4f0ff, 0xeedcff, 0xffd890];
const GROWN = new Set(['bonespur', 'acidspitter', 'sporepod']);   // weapons that grow from the body; claws and maul are the body itself
const quiet = () => { const m = new THREE.MeshLambertMaterial(); return m; };

export function grownWeapon(wid, mat) { const g = new THREE.Mesh(bodyInfo('w_' + wid).geo, mat); return g; }
export function buildCreature(id, ch, isAlly, wl, weaponModel, materials) {
  if (!hasBody(id)) id = 'behemoth'; const rar = max(0, min(4, ch.rarity | 0)), scale = ch.scale * (isAlly ? 0.82 : 1), mat = fleshMat(GLOW[id] || ch.accent, RAR[rar] || GLOW[id]); mat.userData.u.uBone.value.setHex(BONE[rar]);
  if (rar) mat.userData.u.uGlow.value.lerp(new THREE.Color(RAR[rar]), 0.3);
  const rig = new Rig(id, { mat, scale, local: true }), root = new THREE.Group(); root.add(rig.root); const info = rig.L, hipY = info.bones[rig.hip].q[1], H = hipY * 0.95;
  let ring = null; if (isAlly) { ring = new THREE.Mesh(new THREE.RingGeometry(1.7, 2.1, 20).rotateX(-Q), new THREE.MeshBasicMaterial({ color: ch.accent, transparent: true, opacity: 0.7, depthWrite: false })); ring.position.y = 0.08; ring.scale.setScalar(scale); root.add(ring); }
  let M = null; const other = () => M || (M = materials(ch)), mats = { body: mat, accent: quiet(), lit: quiet(), glow: quiet() }, mounts = info.meta.mount, melee = [];
  const list = wl || ch.weapons, wmodels = list.map((w, i) => {
    if (!w) return null; const at = mounts[i % 3], group = new THREE.Group(), barrel = new THREE.Group(); group.add(barrel);
    if (w === 'claws' || w === 'maul') melee.push(i); else if (GROWN.has(w)) barrel.add(grownWeapon(w, mat)); else { const wm = weaponModel(w, 'jackal', other()); wm.group.scale.setScalar(0.95); group.add(wm.group); barrel.userData.arcs = wm.barrel.userData.arcs; const cuff = grownWeapon('cuff', mat); group.add(cuff); }
    rig.attach(at[0], at[1], at[2], at[3], group); return { group, barrel };
  });
  const md = { root, rig, ring, scale, H, P: { L2: 1 }, tw: 2, th: 2, td: 1.6, lean: 0, legsG: new THREE.Group(), torso: new THREE.Group(), legs: [], wmodels, mats, creature: true };
  md.mounts = [0, 1, 2].map(i => ({ x: mounts[i][1], y: mounts[i][2] - H - 0.45, z: mounts[i][3] })); md.vents = [-1, 1].map(s => ({ x: s * 0.5, y: H * 0.35 + 0.4, z: -0.9 }));
  md.matList = [mat]; if (M) md.matList.push(M.body, M.accent, M.lit, M.glow);
  // s: { aim, x, z, strikes:[0..1 per hardpoint], leap 0..1|undefined, heat 0..1, boost, yawVel }
  const S = { x: 0, z: 0, y: 0, aim: 0, strike: [0, 0], crouch: 0, open: 0, pitch: 0, lunge: 0, tuck: false, dead: 0 };
  md.pose = (dt, o) => {
    S.x = o.x || 0; S.z = o.z || 0; S.aim = o.aim || 0; S.dead = o.dead || 0; S.crouch = o.crouch || 0; let l = 0, r = 0, any = 0; const st = o.strikes; if (st) for (const i of melee) { const v = st[i] || 0; if (i % 3 === 0) l = v; else r = v; any = max(any, v); }
    if (melee.length === 1) { const a = md.alt || 0; if (any > 0 && !md._on) md.alt = a ^ 1; md._on = any > 0; if (md.alt) { r = any; l = any * 0.25; } else { l = any; r = any * 0.25; } }
    S.strike[0] = l; S.strike[1] = r; S.lunge = sin(any * PI) * 0.7 + (o.boost ? 0.35 : 0); S.pitch = sin(any * PI) * 0.1 + (o.leap ? -0.35 + 0.8 * o.leap : 0); S.tuck = !!o.leap; S.open = max(any > 0 ? 0.8 : 0, o.open || 0, o.leap ? 1 : 0); S.swell = o.swell || 0;
    rig.update(dt, S); mat.userData.u.uPulse.value = (o.lamp === undefined ? 1 : o.lamp) * (0.82 + 0.18 * sin(rig.t * 2.4) + 0.7 * (o.heat || 0));
  };
  for (let i = 0; i < 4; i++) md.pose(0.02, {}); return md;
}
export function buildCreatureWreck(id, scale) {
  const mat = fleshMat(0x000000), r = new Rig(hasBody(id) ? id : 'behemoth', { mat, scale, local: true }), g = new THREE.Group(); mat.color.setHex(0x4a3a32); mat.userData.u.uWet.value = 0.3; g.add(r.root); for (let i = 0; i < 50; i++) r.update(0.04, { x: 0, z: 0, aim: 0, dead: 1, open: 0.7 }); g.visible = false; return g;
}
// a dormant Bioid curled in its cradle, grey and still; it uncurls and lights up when claimed
export function buildCreaturePort(m) {
  const L = new THREE.Color(0x5a544c), W = new THREE.Color(0xffffff); let k = 0; const port = { root: m.root, model: m, active: false, setActive(on) { port.active = !!on; }, update(dt) { const to = port.active ? 1 : 0; k += (to - k) * min(1, dt * 2.2); m.mats.body.color.copy(L).lerp(W, k); m.pose(dt * (0.25 + 0.75 * k), { aim: 0, crouch: (1 - k) * 0.9, lamp: 0.04 + 0.96 * k, open: sin(k * PI) }); }, dispose() { m.root.removeFromParent(); m.rig.dispose(); for (const x of m.matList) x.dispose(); } };
  port.update(0.016); return port;
}
