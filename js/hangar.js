// The hangar: a live 3D bay behind the menus showing the selected mech with the weapons it actually carries. Drag to turn it.
import * as THREE from 'three';
import { CHASSIS } from './data.js';
import { buildMech } from './combat.js';
import { poseLegs } from './mechs.js';
import { displayFoe, poseFoe } from './enemies.js';
import { LEVEL_FX } from './levelfx.js';
import { SETS, buildSet } from './hangarsets.js';
import { Mechanic } from './mechanic.js';
import { Particles, BlobShadows } from './fxkit.js';

export class Hangar {
  constructor() {
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(); s.fog = new THREE.Fog(0, 17, 46);
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.5, 120);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0, 0.7); this.key3 = new THREE.DirectionalLight(0xffffff, 1.75); this.key3.position.set(6, 10, 9); this.rim = new THREE.DirectionalLight(0xffffff, 2.4); this.rim.position.set(-8, 7, -9); s.add(this.hemi, this.key3, this.rim);
    this.u = { uScale: { value: 700 } };
    this.dust = new Particles(s, 240, true, this.u); this.sparks = new Particles(s, 420, true, this.u); this.man = new Mechanic(this.sparks); this.shadow = new BlobShadows(s, 2);
    this.holder = new THREE.Group(); s.add(this.holder);
    this.yaw = -0.55; this.spin = 0; this.drag = null; this.key = ''; this.m = null; this.t = 0; this.inT = 1; this.off = 0; this.offTo = 0; this.dim = 0; this.shuffle();
  }
  // another place to stand in, never the same twice running
  shuffle(id) {
    const ids = Object.keys(SETS).filter((k) => k !== this.setId); this.setId = id || ids[Math.floor(Math.random() * ids.length)]; if (this.set) this.set.dispose(); this.set = buildSet(this.setId); this.scene.add(this.set.group);
    const S = this.set.S, L = (l, [c, k]) => { l.color.setHex(c); l.intensity = k; }; this.scene.background.setHex(S.bg); this.scene.fog.color.setHex(S.fog[0]); this.scene.fog.near = S.fog[1]; this.scene.fog.far = S.fog[2]; L(this.key3, S.key); L(this.rim, S.rim); this.hemi.color.setHex(S.hemi[0]); this.hemi.groundColor.setHex(S.hemi[1]); this.hemi.intensity = S.hemi[2];
  }
  _clear() {
    this.man.clear();
    if (this.m) { this.holder.remove(this.m.root); for (const x of this.m.matList) x.dispose(); this.m = null; }
    if (this.foe) { this.holder.remove(this.foe.mesh); this.foe.dispose(); this.foe = null; }
    this.holder.scale.setScalar(1); this.holder.position.y = 0; this.holder.updateMatrixWorld();   // the next model is measured against this
  }
  // library: an enemy on the stand. Big ones are scaled down to fit it. Returns the enemy, so the page can show its real stats
  showFoe(kind, offset) {
    this.offTo = offset; const key = 'foe|' + kind; if (key === this.key) return this.foe;
    this._clear(); this.key = key; this.cid = null; const e = this.foe = displayFoe(kind); this.holder.add(e.mesh); this.holder.rotation.y = 0; this.holder.position.y = 0;
    poseFoe(e, 0.016); e.mesh.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(e.rig ? e.rig.root : e.body), w = Math.max(b.max.x - b.min.x, b.max.z - b.min.z), k = Math.min(1, 6.4 / b.max.y, 7.5 / w);
    this.holder.scale.setScalar(k); this.r = e.radius * k; this.height = Math.max(3.6, b.max.y * k, w * k * 0.85); this.inT = 0; this.yaw = -1.1; this.spin = 1.8; return e;
  }
  // offset: where the mech sits, in screen widths from centre (-0.2 = left of centre)
  // ch: optional chassis object (data.js chassisFor), so rarer versions show their own finish
  show(cid, weapons, offset, chIn) {
    this.offTo = offset;
    const ch = chIn || CHASSIS[cid], key = cid + '|' + ((ch && ch.rarity) | 0) + '|' + (weapons || []).join(); if (key === this.key) return;
    const swap = cid !== this.cid; this.key = key; this.cid = cid; if (!ch) return;
    this._clear();
    this.m = buildMech(cid, ch, false, weapons); this.holder.add(this.m.root); this.r = ch.radius;
    this.height = new THREE.Box3().setFromObject(this.m.root).max.y;
    this.accent = ch.accent; if (swap) { this.inT = 0; this.yaw = -1.35; this.spin = 2.2; }
  }
  bind(el, active) {   // drag anywhere that is not a control
    el.addEventListener('pointerdown', (e) => { if (!active() || e.target.closest('.card,.btn,.tab,.deploy,.scroll,.chips,select,input,.rarrow,.mdetail')) return; this.drag = { id: e.pointerId, x: e.clientX }; });
    window.addEventListener('pointermove', (e) => { if (!this.drag || e.pointerId !== this.drag.id) return; const d = e.clientX - this.drag.x; this.drag.x = e.clientX; this.yaw += d * 0.011; this.spin = d * 0.32; });
    const up = (e) => { if (this.drag && e.pointerId === this.drag.id) this.drag = null; }; window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  update(dt, aspect, pxH) {
    this.t += dt; const t = this.t, m = this.m; this.u.uScale.value = pxH * 1.8;
    if (!this.drag) { this.yaw += this.spin * dt; this.spin += (0.06 - this.spin) * Math.min(1, dt * 2.2); }
    this.off += (this.offTo - this.off) * Math.min(1, dt * 6);
    if (m) {
      this.inT = Math.min(1, this.inT + dt * 2.6); const k = 1 - Math.pow(1 - this.inT, 3);
      this.holder.rotation.y = this.yaw; this.holder.position.y = (1 - k) * -0.9;
      if (m.pose) { m.pose(dt, { aim: Math.sin(t * 0.5) * 0.12, lamp: 1 + (1 - k) * 1.5 }); m.mats.body.emissive.setHex(0xffb060); m.mats.body.emissiveIntensity = (1 - k) * 0.5; } else {
      m.torso.position.y = m.H + 0.45 + Math.sin(t * 1.5) * 0.03; m.torso.rotation.y = 0.14 + Math.sin(t * 0.5) * 0.07;
      const br = Math.sin(t * 1.5) * 0.02; m.legsG.rotation.y = -0.2; m.legsG.position.y = br; poseLegs(m, 0, 0, br); m.torso.rotation.x = m.lean; if (m.cape) { m.cape.rotation.x = 0.15 + Math.sin(t * 1.3) * 0.035; m.cape.rotation.z = Math.sin(t * 0.9) * 0.03; }
      m.mats.accent.emissiveIntensity = 0.35 + (1 - k) * 2.5; m.mats.body.emissive.setHex(0xffb060); m.mats.body.emissiveIntensity = (1 - k) * 0.7;
      if (m.orbit) m.orbit(t, { moveAmt: 0, overheated: false, _op: 1 });
      }
      this.shadow.begin(); this.shadow.add(0, 0, this.r * 1.5); this.shadow.end();
    }
    if (m && this.inT >= 1) { if (!this.man.pt) { this.man.front = this.offTo < -0.3; this.man.attach(this.holder, m); } this.holder.updateMatrixWorld(); this.man.front = this.offTo < -0.3; this.man.update(dt, t); } this.sparks.update(dt);
    if (this.foe) {
      this.inT = Math.min(1, this.inT + dt * 2.6); const k = 1 - Math.pow(1 - this.inT, 3); this.holder.rotation.y = this.yaw; this.holder.position.y = (1 - k) * -0.9;
      poseFoe(this.foe, dt); this.shadow.begin(); this.shadow.add(0, 0, this.r * 1.5); this.shadow.end();
    }
    { const [c, vx, vy, n, z] = this.set.S.mote; for (let k = Math.floor(dt * n + Math.random()); k-- > 0;) this.dust.emit((Math.random() - 0.5) * 26 - vx * 2, vy < -0.5 ? 9 : Math.random() * 9, (Math.random() - 0.5) * 16, vx, vy, 0, 5 + Math.random() * 3, z, z * 0.7, c, 0.55); }
    this.dust.update(dt);
    LEVEL_FX.uPlayer.value.set(0, 0, 15);
    const c = this.camera, H = this.height || 6, side = Math.min(1, Math.abs(this.off) / 0.33), dist = 2.5 + H * 2.22 + side * (this.r || 2) * 0.8; c.aspect = aspect; c.position.set(0, Math.max(1, H * 0.24), dist); c.lookAt(0, H * 0.49, 0);
    { const w = 1000 * aspect; c.setViewOffset(w, 1000, -this.off * w, 0, w, 1000); }   // full size must match the screen shape: three.js takes the aspect from it
  }
}
