// The hangar: a live 3D bay behind the menus showing the selected mech with the weapons it actually carries. Drag to turn it.
import * as THREE from 'three';
import { CHASSIS } from './data.js';
import { buildMech } from './combat.js';
import { poseLegs } from './mechs.js';
import { displayFoe, poseFoe } from './enemies.js';
import { patchLevelMat, LEVEL_FX } from './levelfx.js';
import { Particles, BlobShadows } from './fxkit.js';

export class Hangar {
  constructor() {
    const s = this.scene = new THREE.Scene(); s.background = new THREE.Color(0x0b0a0c); s.fog = new THREE.Fog(0x0e0c0e, 17, 46);
    this.camera = new THREE.PerspectiveCamera(30, 2, 0.5, 120);
    s.add(new THREE.HemisphereLight(0xd8dcea, 0x2a1a12, 0.7));
    const key = new THREE.DirectionalLight(0xffe6c8, 1.75); key.position.set(6, 10, 9); s.add(key);
    const rim = new THREE.DirectionalLight(0x7fb0ff, 2.4); rim.position.set(-8, 7, -9); s.add(rim);
    const mat = patchedWall(), glow = new THREE.MeshBasicMaterial({ color: 0xffa24a }); glow.color.multiplyScalar(1.5);
    const box = (w, h, d, x, y, z, m = mat) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); s.add(o); return o; };
    box(90, 1, 60, 0, -0.9, -6);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(5.4, 5.9, 0.4, 10), mat); pad.position.y = -0.2; s.add(pad);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.05, 0.045, 4, 60).rotateX(Math.PI / 2), glow); ring.position.y = 0.03; s.add(ring);
    box(90, 26, 2, 0, 12, -17);
    for (let i = -4; i <= 4; i++) { box(1.8, 22, 2.6, i * 8.5, 10, -15); if (i % 2) box(0.16, 7, 0.2, i * 8.5, 7, -13.6, glow); }
    for (const x of [-9.5, 9.5]) { box(1.3, 15, 1.3, x, 7, -5); box(1.7, 0.9, 5, x * 0.86, 9.5, -4.2); box(2.4, 1.4, 2.4, x, 0.2, -5); }
    box(26, 1.1, 1.6, 0, 14, -6);
    this.u = { uScale: { value: 700 } };
    this.dust = new Particles(s, 90, true, this.u); this.shadow = new BlobShadows(s, 2);
    this.holder = new THREE.Group(); s.add(this.holder);
    this.yaw = -0.55; this.spin = 0; this.drag = null; this.key = ''; this.m = null; this.t = 0; this.inT = 1; this.off = 0; this.offTo = 0; this.dim = 0;
  }
  _clear() {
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
    if (!this.drag) { this.yaw += this.spin * dt; this.spin += (0.12 - this.spin) * Math.min(1, dt * 2.2); }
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
    if (this.foe) {
      this.inT = Math.min(1, this.inT + dt * 2.6); const k = 1 - Math.pow(1 - this.inT, 3); this.holder.rotation.y = this.yaw; this.holder.position.y = (1 - k) * -0.9;
      poseFoe(this.foe, dt); this.shadow.begin(); this.shadow.add(0, 0, this.r * 1.5); this.shadow.end();
    }
    if (Math.random() < dt * 14) this.dust.emit((Math.random() - 0.5) * 26, Math.random() * 9, (Math.random() - 0.5) * 16, 0.25, 0.12, 0, 5 + Math.random() * 3, 0.07, 0.05, 0xffc080, 0.55);
    this.dust.update(dt);
    LEVEL_FX.uPlayer.value.set(0, 0, 15);
    const c = this.camera, H = this.height || 6, side = Math.min(1, Math.abs(this.off) / 0.33), dist = 2.5 + H * 2.22 + side * (this.r || 2) * 0.8; c.aspect = aspect; c.position.set(0, H * 0.24, dist); c.lookAt(0, H * 0.49, 0);
    { const w = 1000 * aspect; c.setViewOffset(w, 1000, -this.off * w, 0, w, 1000); }   // full size must match the screen shape: three.js takes the aspect from it
  }
}
function patchedWall() { const m = new THREE.MeshLambertMaterial({ color: 0x4c4c50 }); patchLevelMat(m); return m; }
