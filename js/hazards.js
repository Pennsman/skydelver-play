// Dangers that belong to the place, not to a foe: flame vents, storm glyphs, acid geysers and bone traps. Every one warns first, and burns friend and foe alike.
import * as THREE from 'three';
import { sfxAt } from './audio.js';

const TAU = Math.PI * 2;
//            warn: seconds of warning, dur: seconds it stays dangerous, rest: pause between, pl: share of the player's hull per hit, foe: damage to enemies per hit, tick: seconds between hits (0 = one hit)
const KIND = {
  vent:   { warn: 1.1, dur: 1.5, rest: 4.4, pl: 0.022, foe: 30, tick: 0.25, col: 0xff8a30, snd: 'flame' },
  glyph:  { warn: 1.2, dur: 0.25, rest: 4.8, pl: 0.09, foe: 170, tick: 0, col: 0x8fb4ff, el: { shock: true }, snd: 'arc' },
  geyser: { warn: 1.0, dur: 1.2, rest: 5.0, pl: 0.022, foe: 30, tick: 0.25, col: 0xa8ff40, el: { melt: 1.2 }, snd: 'acid' },
  blast:  { warn: 1.25, dur: 0.2, rest: 0, pl: 0.16, foe: 260, tick: 0, col: 0xff5a1c, snd: 'explode' },   // left behind by a Volatile champion
  meteor: { warn: 1.5, dur: 0.2, rest: 0, pl: 0.14, foe: 260, tick: 0, col: 0xff8a3c, snd: 'explode' },
  trap:   { warn: 0.75, dur: 1.3, rest: 3.5, pl: 0.1, foe: 190, tick: 0, col: 0xffa060, snd: 'crumble' },
};
let spikeGeo = null;
function spikes() {
  if (spikeGeo) return spikeGeo; const P = [], N = [], C = [];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4, d = Math.sqrt(i / 13), x = Math.cos(a) * d * 0.86, z = Math.sin(a) * d * 0.86, h = (1.15 - d * 0.45) * (0.85 + 0.3 * ((i * 7) % 5) / 5), w = 0.15, lx = x * 0.35, lz = z * 0.35, g = new THREE.ConeGeometry(w, h, 6, 2).toNonIndexed(), p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < p.count; k++) { const u = p.getY(k) / h + 0.5; P.push(p.getX(k) + x + lx * u * u, p.getY(k) + h / 2 - 0.05, p.getZ(k) + z + lz * u * u); N.push(n.getX(k), n.getY(k), n.getZ(k)); const s = 0.42 + 0.58 * u; C.push(0.86 * s, 0.78 * s, 0.6 * s); }
    g.dispose();
  }
  spikeGeo = new THREE.BufferGeometry(); spikeGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); spikeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); spikeGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); return spikeGeo;
}

export class Hazards {
  constructor(combat, dungeon) { this.c = combat; this.d = dungeon; this.cond = (dungeon && dungeon.cond) || null; this.ct = 9; this.list = (dungeon && dungeon.hazards) || []; this.mat = null; for (const h of this.list) { h.state = 0; h.t = KIND[h.kind].rest * 0.4 + (h.phase || 0); h.mesh = null; } }
  once(kind, x, z, r) { this.list.push({ kind, x, z, r, state: 0, t: 0, mesh: null, once: true }); }   // strikes one time, then it is gone
  hit(h, K) {
    const c = this.c;
    for (const a of c.ctx.targets) { if (!a.alive || Math.hypot(a.pos.x - h.x, a.pos.z - h.z) > h.r + (a.radius || 1) * 0.4) continue; a.takeDamage(a.maxHp * K.pl * (a === c.player ? 1 : 0.3), { team: 'enemy', aoe: true }, h.x, h.z, K.el); }
    for (const e of c.enemies) { if (!e.alive || e.flying || (e.def && (e.def.structure || e.def.static)) || (e.up !== undefined && e.up < 0.5) || Math.hypot(e.pos.x - h.x, e.pos.z - h.z) > h.r + e.radius * 0.4) continue; e.takeDamage(e.boss ? K.foe * 0.4 : K.foe, null); }
  }
  update(dt) {
    const c = this.c, P = c.player.pos, R = c.rng, add = c.addParts;
    if (this.cond && this.cond !== 'blackout' && c.player.alive && (this.ct -= dt) <= 0) {   // the sky (or the ground) joins in: always near the player, never right on top without room to move
      const n = this.cond === 'meteors' ? 1 + (R() < 0.45 ? 1 : 0) + (R() < 0.2 ? 1 : 0) : 1 + (R() < 0.4 ? 1 : 0); this.ct = 3.2 + R() * 3;
      for (let i = 0; i < n; i++) for (let t = 0; t < 8; t++) { const a = R() * TAU, q = 3 + R() * 15, x = P.x + Math.cos(a) * q, z = P.z + Math.sin(a) * q; if (this.d.walkable && !this.d.walkable(x, z, 1.2)) continue; this.once(this.cond === 'meteors' ? 'meteor' : this.cond === 'spores' ? 'geyser' : 'glyph', x, z, this.cond === 'meteors' ? 3.6 + R() * 1.6 : 2.6 + R()); break; }
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const h = this.list[i]; if (h.once && h.gone) { this.list.splice(i, 1); continue; }
      const dx = h.x - P.x, dz = h.z - P.z; if (dx * dx + dz * dz > 2300) { if (h.once) h.gone = true; if (h.state && h.mesh) h.mesh.visible = false; if (h.state) { h.state = 0; h.t = 1 + (h.phase || 0); } continue; }
      const K = KIND[h.kind]; h.t -= dt;
      if (h.state === 0) {
        if (h.t > 0) continue;
        if (h.kind === 'trap') { let on = Math.hypot(dx, dz) < h.r + 0.6 && c.player.alive; if (!on) for (const e of c.enemies) if (e.alive && !e.flying && !(e.def && e.def.static) && (e.up === undefined || e.up > 0.5) && Math.hypot(e.pos.x - h.x, e.pos.z - h.z) < h.r) { on = true; break; } if (!on) { h.t = 0.1; continue; } }
        h.state = 1; h.t = K.warn; c.ring(h.x, h.z, h.r * 0.15, h.r, K.warn, K.col, 0.95); c.ring(h.x, h.z, h.r, h.r * 0.97, K.warn, K.col, 0.5);
      } else if (h.state === 1) {
        if (R() < dt * 26) { const a = R() * TAU, q = R() * h.r * 0.7; add.emit(h.x + Math.cos(a) * q, 0.3, h.z + Math.sin(a) * q, 0, 2 + R() * 4, 0, 0.4, 0.3, 0.08, K.col, 0.9); }
        if (h.kind !== 'glyph' && R() < dt * 9) c.smoke(h.x, 0.4, h.z, 1, h.r * 0.3, 0.7, h.kind === 'geyser' ? 0x9ab860 : 0x9a8f80, 3, 0.35);
        if (h.kind === 'meteor' && h.t < 0.5) for (let i = 0; i < 3; i++) { const u = Math.max(0, h.t - i * dt / 3) / 0.5, y = u * 34, k = u * 13; add.emit(h.x + k + (R() - 0.5) * 0.8, y + 0.8, h.z - k + (R() - 0.5) * 0.8, 1.5, 3, -1.5, 0.3 + R() * 0.35, 2.0, 0.3, R() < 0.3 ? 0xffe0a0 : 0xff7a28, 0.8); }
        if (h.t <= 0) { h.state = 2; h.t = K.dur; h.hit = 0; sfxAt(K.snd, 0.7, h.x, h.z); this.burst(h, K); }
      } else {
        h.hit -= dt; if (h.hit <= 0) { this.hit(h, K); h.hit = K.tick || 99; }
        if (h.kind === 'vent') for (let i = 0; i < 4; i++) { const a = R() * TAU, q = R() * h.r * 0.5; add.emit(h.x + Math.cos(a) * q, 0.4, h.z + Math.sin(a) * q, Math.cos(a) * 1.5, 11 + R() * 8, Math.sin(a) * 1.5, 0.4 + R() * 0.35, 1.1, 2.6, R() < 0.12 ? 0xffb040 : R() < 0.5 ? 0xff5a10 : 0xd82a08, 0.34, -4, 0.8); }
        else if (h.kind === 'geyser') for (let i = 0; i < 3; i++) { const a = R() * TAU, v = R() * h.r * 1.5; add.emit(h.x, 0.6, h.z, Math.cos(a) * v, 10 + R() * 7, Math.sin(a) * v, 0.8 + R() * 0.3, 1.0, 0.7, R() < 0.2 ? 0xc8f070 : 0x6ab820, 0.5, 26, 0.3); }
        else if (h.kind === 'trap') { const u = 1 - h.t / K.dur, y = u < 0.08 ? u / 0.08 : u > 0.7 ? Math.max(0.001, (1 - u) / 0.3) : 1; h.mesh.scale.set(h.r, h.r * 1.25 * y, h.r); h.mesh.position.y = -0.1; }
        if (h.t <= 0) { h.state = 0; h.t = K.rest; h.gone = true; if (h.mesh) h.mesh.visible = false; }
      }
    }
  }
  burst(h, K) {
    const c = this.c, add = c.addParts, R = c.rng;
    if (h.kind === 'meteor') { c.spawnFx('explosion', h.x, h.z, { scale: 1.7, color: 0xff8a40 }); c.debris(h.x, 0.6, h.z, 9, 0x6a5648, 1); c.shakeAmt = Math.max(c.shakeAmt, 0.5); }
    if (h.kind === 'blast') { c.spawnFx('explosion', h.x, h.z, { scale: 2.6, color: 0xff7a30 }); c.shakeAmt = Math.max(c.shakeAmt, 0.7); }
    if (h.kind === 'glyph') { for (let k = 0; k < 3; k++) { let x = h.x + (R() - 0.5) * 7, z = h.z + (R() - 0.5) * 7, y = 22; for (let i = 1; i <= 6; i++) { const u = i / 6, x2 = x + (h.x - x) * u + (i < 6 ? (R() - 0.5) * 3 : 0), z2 = z + (h.z - z) * u + (i < 6 ? (R() - 0.5) * 3 : 0), y2 = 22 * (1 - u) + 0.3; c.beam(x, y, z, x2, y2, z2, k ? 0.16 : 0.42, 0.24, k ? 0x9ab8ff : 0xf0f6ff, 1); x = x2; y = y2; z = z2; } } add.emit(h.x, 1, h.z, 0, 0, 0, 0.2, 9, 3, 0xc8dcff, 0.9); c.ring(h.x, h.z, 0.5, h.r * 1.15, 0.35, K.col, 1); c.sparks(h.x, 0.6, h.z, 0xc8dcff, 16, 13, 0.45); c.shakeAmt = Math.max(c.shakeAmt, 0.22); }
    else if (h.kind === 'trap') {
      if (!h.mesh) { if (!this.mat) this.mat = new THREE.MeshLambertMaterial({ vertexColors: true }); h.mesh = new THREE.Mesh(spikes(), this.mat); h.mesh.position.set(h.x, 0, h.z); h.mesh.rotation.y = h.x; c.root.add(h.mesh); }
      h.mesh.visible = true; h.mesh.scale.set(h.r, 0.01, h.r); c.debris(h.x, 0.5, h.z, 5, 0x7a6a50, 0.7); c.smoke(h.x, 0.4, h.z, 5, h.r * 0.6, 0.8, 0x9a8468, 2, 0.5); c.shakeAmt = Math.max(c.shakeAmt, 0.25);
    } else c.ring(h.x, h.z, h.r * 0.4, h.r * 1.2, 0.4, K.col, 0.8);
  }
}
