// Champions: a named foe at the end of a fight. Bigger and tougher than its kind, with one trait that shows in the colour of the crown at its feet. Always drops a part.
import * as THREE from 'three';
import { ENEMY_KINDS } from './data.js';

export const TRAITS = {
  warded:  { id: 'warded', title: 'the Warded', col: 0x6fc4ff, desc: 'Carries a heavy energy shield.' },
  swift:   { id: 'swift', title: 'the Swift', col: 0xfff08a, desc: 'Moves and attacks much faster.' },
  burning: { id: 'burning', title: 'the Volatile', col: 0xff5a1c, desc: 'Explodes a moment after it falls.' },
  brood:   { id: 'brood', title: 'the Many', col: 0xa8ff50, desc: 'Lesser foes pour out when it dies.' },
  storm:   { id: 'storm', title: 'the Stormcaller', col: 0xb48cff, desc: 'Calls lightning down on you.' },
  warlord: { id: 'warlord', title: 'the Warlord', col: 0xff4a5c, desc: 'Drives everyone nearby into a rage.' },
};
const IDS = Object.keys(TRAITS), A = ['Kor', 'Vash', 'Ur', 'Mor', 'Tze', 'Hal', 'Gra', 'Ska', 'Oss', 'Dre', 'Ix', 'Bel'], B = ['vax', 'gath', 'mun', 'rek', 'tooth', 'dara', 'zul', 'nok', 'thane', 'mire', 'ka', 'vorn'];
const LESSER = { machine: 'drone', ascendant: 'acolyte', bioid: 'bio_crawler', beast: 'ravager' };
// pick one out of a wave and mark it. rng = the level's own dice, so a map always has the same champions
export function crown(wave, rng) {
  const ok = wave.filter(u => { const K = ENEMY_KINDS[u.kind]; return K && !K.fixed && !K.site && !K.boss && !K.siteBoss && !K.big && !u.opts && K.cost >= 2 && K.cost <= 5; }); if (!ok.length) return false;
  const top = Math.max(...ok.map(u => ENEMY_KINDS[u.kind].cost)), c = ok.filter(u => ENEMY_KINDS[u.kind].cost >= top - 1), u = c[Math.floor(rng() * c.length)], t = IDS[Math.floor(rng() * IDS.length)];
  u.opts = { champ: t, hpMul: 2.8, dmgMul: 1.2, name: A[Math.floor(rng() * A.length)] + B[Math.floor(rng() * B.length)] }; return true;
}
// the unit's own copy of its definition, before the body is built
export function champDef(def, t) { const k = def.radius > 1.9 ? 1.18 : 1.36; return Object.assign({}, def, { scale: def.scale * k, radius: Math.min(def.radius * k, Math.max(def.radius, 2.3)), speed: (def.speed || 0) * (t === 'swift' ? 1.5 : 1.08), champK: k }); }

let ringGeo = null;
function crownGeo() {   // a circlet of blades lying on the ground, points outward
  if (ringGeo) return ringGeo; const P = [], N = 12, q = (a, r) => [Math.sin(a) * r, 0, Math.cos(a) * r], tri = (...v) => { for (const p of v) P.push(...p); }, S = 40;
  for (let i = 0; i < S; i++) { const a = i / S * Math.PI * 2, b = (i + 1) / S * Math.PI * 2; tri(q(a, 1), q(a, 1.09), q(b, 1.09)); tri(q(a, 1), q(b, 1.09), q(b, 1)); }
  for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, w = 0.1, L = i % 3 ? 1.28 : 1.5; tri(q(a - w, 1.15), q(a, L), q(a + w, 1.15)); }
  ringGeo = new THREE.BufferGeometry(); ringGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return ringGeo;
}
export function champBuild(e, o) {
  const T = TRAITS[o.champ]; e.champ = T; e.barName = `${o.name} ${T.title}`.toUpperCase(); e.chT = 2.5; e.chK = 0;
  const m = new THREE.MeshBasicMaterial({ color: T.col, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }); e.mats.push(m);
  const g = e.chM = new THREE.Mesh(crownGeo(), m); g.position.y = 0.16; g.scale.setScalar(0.01); e.mesh.add(g);
}
// every frame, from combat
export function champUpdate(c, e, dt) {
  const T = e.champ, P = c.player, up = e.up === undefined || e.up > 0.5, show = e.alive && up && e._vis !== false; e.chK += ((show ? 1 : 0) - e.chK) * Math.min(1, dt * 5);
  e.chM.visible = e.chK > 0.02; e.chM.rotation.y += dt * (T.id === 'swift' ? 2.4 : 0.7); e.chM.scale.setScalar(Math.max(0.01, (e.radius * 1.25 + 0.7) * e.chK)); e.chM.material.opacity = 0.6 + 0.25 * Math.sin(e.age * 5);
  if (!e.alive || !up || e._clr === false || !e.alerted) return;   // it still acts from your blind spot
  if (show && c.rng() < dt * 9) { const a = c.rng() * 6.283, r = e.radius * 1.2; c.addParts.emit(e.pos.x + Math.cos(a) * r, 0.4, e.pos.z + Math.sin(a) * r, 0, 3 + c.rng() * 3, 0, 0.8, 0.28, 0.05, T.col, 0.9); }
  const d = Math.hypot(P.pos.x - e.pos.x, P.pos.z - e.pos.z); if (d > 46 || (e.chT -= dt) > 0) return;
  if (T.id === 'storm') { e.chT = 4.2; if (P.alive) c.hazards.once('glyph', P.pos.x + (P.vel ? P.vel.x * 0.5 : 0), P.pos.z + (P.vel ? P.vel.z * 0.5 : 0), 3.2); }
  else if (T.id === 'warlord') { e.chT = 6; c.ring(e.pos.x, e.pos.z, 2, 17, 0.6, T.col, 0.7); for (const o of c.enemies) if (o !== e && o.alive && !o.boss && !(o.def && o.def.structure) && Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 17) o.rage = Math.max(o.rage, 4); }
  else e.chT = 9;
}
export function champDown(c, e) {
  const T = e.champ, { x, z } = e.pos; e.chM.visible = false; c.ring(x, z, 1, 9, 0.7, T.col, 0.9); c.shakeAmt = Math.max(c.shakeAmt, 0.4);
  if (T.id === 'burning') c.hazards.once('blast', x, z, 6.5);
  else if (T.id === 'brood') { const k = LESSER[ENEMY_KINDS[e.kind].faction || 'machine'] || 'drone', n = k === 'ravager' ? 3 : 4; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + 0.4, o = c._spawnOne(k, x + Math.cos(a) * 1.6, z + Math.sin(a) * 1.6, e.roomId, e.tier, null, a, { summoned: true, alerted: true }); if (o) o.pushV = null; } }
}
