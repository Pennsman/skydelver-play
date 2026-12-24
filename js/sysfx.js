// Skydelver systems visuals: radar pings, enemy health bars, hologram ghosts of unseen enemies.
import * as THREE from 'three';
import { SYSTEMS } from './data.js';

const RING = new THREE.RingGeometry(0.72, 1, 28).rotateX(-Math.PI / 2);
const QUAD = new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const TILT = Math.atan(1 / 0.63);   // camera pitch: height / back-offset ratio is fixed in main.js

const EDGES = new WeakMap();   // enemies share geometry, so their outlines can too
const edgesOf = (g) => { let e = EDGES.get(g); if (!e) EDGES.set(g, e = new THREE.EdgesGeometry(g, 38)); return e; };

export class SysFx {
  constructor(combat, ids) {
    this.c = combat; this.on = new Set(ids || []);
    this.root = new THREE.Group(); this.root.name = 'sysfx'; combat.root.add(this.root);
    this.upkeep = 0; for (const id of this.on) if (SYSTEMS[id]) this.upkeep += SYSTEMS[id].heat * (combat.sysHeatMul[id] == null ? 1 : combat.sysHeatMul[id]);
    this.radarRange = this.on.has('radarFar') ? SYSTEMS.radarFar.range : this.on.has('radarMid') ? SYSTEMS.radarMid.range : this.on.has('radarClose') ? SYSTEMS.radarClose.range : 0;
    { const rid = this.on.has('radarFar') ? 'radarFar' : this.on.has('radarMid') ? 'radarMid' : 'radarClose'; this.radarRange *= 1 + 0.5 * ((combat.sysPow || {})[rid] || 0); }
    this.rt = 0; this.t = 0;
    this.pings = []; this.ghosts = []; this.bars = [];
    if (this.radarRange) {
      for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(RING, new THREE.MeshBasicMaterial({ color: 0xff2a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); m.visible = false; this.root.add(m); this.pings.push({ m, t: 99, life: 1 }); }
      this.sweep = new THREE.Mesh(RING, new THREE.MeshBasicMaterial({ color: 0xff4040, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })); this.sweep.visible = false; this.root.add(this.sweep); this.sweepT = 99;
    }
    // visualizer: unseen enemies are re-rendered as holograms: a faint blue shell with bright blue edge lines
    this.holo = null; this.holoSet = new Set();
    if (this.on.has('visualizer')) {
      const fill = new THREE.MeshBasicMaterial({ color: 0x1a58ff, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending });
      const L = (c) => new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
      this.holo = { fill, idle: L(0x45b8ff), hunt: L(0xffb040), fire: L(0xff4a4a), all: [] }; this.holo.all.push(this.holo.idle, this.holo.hunt, this.holo.fire);
    }
    if (this.on.has('reader')) {
      for (let i = 0; i < 22; i++) {
        const g = new THREE.Group(); g.rotation.x = -TILT;
        const bg = new THREE.Mesh(QUAD, new THREE.MeshBasicMaterial({ color: 0x05080a, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false }));
        const fl = new THREE.Mesh(QUAD, new THREE.MeshBasicMaterial({ color: 0x50ff70, depthTest: false, depthWrite: false }));
        bg.renderOrder = 40; fl.renderOrder = 41; fl.position.z = 0.01; g.add(bg, fl); g.visible = false; this.root.add(g); this.bars.push({ g, bg, fl });
      }
    }
  }

  update(dt) {
    const c = this.c, P = c.player; this.t += dt;
    if (!P.alive) { for (const p of this.pings) p.m.visible = false; return; }
    const px = P.pos.x, pz = P.pos.z;
    // ---- radar
    if (this.radarRange) {
      this.rt -= dt;
      if (this.rt <= 0) {
        this.rt = 1.3; this.sweepT = 0;
        for (const e of c.enemies) {
          if (!e.alive) continue;
          const dx = e.pos.x - px, dz = e.pos.z - pz; if (dx * dx + dz * dz > this.radarRange * this.radarRange) continue;
          const sp = Math.hypot(e._vx || 0, e._vz || 0); if (sp < 2 || e.kind === 'turret' || (e.ent && !e.ent.done)) continue;   // radar only paints movers
          e._known = true;
          const p = this.pings.find(q => q.t >= q.life); if (!p) break;
          p.t = 0; p.life = 0.9; p.m.position.set(e.pos.x, 0.25, e.pos.z); p.r = Math.max(1.2, e.radius * 1.3); p.m.visible = true;
        }
      }
      for (const p of this.pings) { if (p.t >= p.life) { p.m.visible = false; continue; } p.t += dt; const k = p.t / p.life; p.m.scale.setScalar(p.r * (0.4 + k * 1.6)); p.m.material.opacity = 0.85 * (1 - k); }
      if (this.sweepT < 1.1) { this.sweepT += dt; const k = this.sweepT / 1.1; this.sweep.visible = true; this.sweep.position.set(px, 0.22, pz); this.sweep.scale.setScalar(this.radarRange * k); this.sweep.material.opacity = 0.16 * (1 - k); } else this.sweep.visible = false;
    }
    // ---- ghosts (enemies you cannot see) and bars (enemies you can)
    let bi = 0;
    const H = this.holo, nowSet = H ? new Set() : null;
    if (H) { const p = 0.7 + 0.25 * Math.sin(this.t * 7); H.idle.opacity = H.hunt.opacity = H.fire.opacity = p; }
    if (H || this.bars.length) for (const e of c.enemies) {
      if (!e.alive || (e.ent && !e.ent.done)) continue;
      const dx = e.pos.x - px, dz = e.pos.z - pz, d2 = dx * dx + dz * dz;
      if (e._vis !== false) e._known = true;   // seen with your own eyes
      if (e._vis === false) {
        if (!H || !e._known || d2 > 78 * 78) continue;   // visualizer only outlines enemies you have seen or pinged
        nowSet.add(e); this._holo(e, e.state > 0 && e.alerted ? H.fire : e.alerted ? H.hunt : H.idle);
      } else if (this.bars.length && bi < this.bars.length && d2 < 62 * 62) {
        const B = this.bars[bi++], w = Math.max(2.2, e.radius * 2.2), h = Math.max(2.4, e.radius * 2.4) + 1.4 + (e.def && e.def.rise ? 0 : 0);
        const f = Math.max(0, Math.min(1, e.hp / e.maxHp));
        B.g.visible = true; B.g.position.set(e.pos.x, (e.flying ? 3.2 : h) + 1.2, e.pos.z - 0.2);
        B.bg.position.x = -w / 2 - 0.08; B.bg.scale.set(w + 0.16, 0.5, 1); B.bg.position.y = 0;
        B.fl.position.x = -w / 2; B.fl.scale.set(w * f, 0.34, 1);
        B.fl.material.color.setHex(f > 0.6 ? 0x50ff70 : f > 0.3 ? 0xffc030 : 0xff4040);
      }
    }
    if (H) { for (const e of this.holoSet) if (!nowSet.has(e)) this._unholo(e); this.holoSet = nowSet; }
    for (let i = bi; i < this.bars.length; i++) this.bars[i].g.visible = false;
  }

  _holo(e, lineMat) {
    const H = this.holo; e.mesh.visible = true;
    e.body.traverse((o) => {
      if (!o.isMesh) return;
      const u = o.userData;
      if (u._holoEdge === undefined) { u._holoEdge = o.geometry && o.geometry.attributes && o.geometry.attributes.position ? new THREE.LineSegments(edgesOf(o.geometry), lineMat) : null; if (u._holoEdge) { u._holoEdge.userData.isHolo = true; o.add(u._holoEdge); } }
      if (u._holoOn) { if (u._holoEdge) u._holoEdge.material = lineMat; return; }
      u._holoOn = true; u._holoMat = o.material; u._holoVis = o.visible;
      if (o.material && o.material.transparent) o.visible = false; else o.material = H.fill;
      if (u._holoEdge) { u._holoEdge.material = lineMat; u._holoEdge.visible = true; }
    });
  }
  _unholo(e) {
    e.body.traverse((o) => {
      if (!o.isMesh || !o.userData._holoOn) return;
      const u = o.userData; u._holoOn = false; o.material = u._holoMat; o.visible = u._holoVis; if (u._holoEdge) u._holoEdge.visible = false;
    });
  }
  dispose() { this.c.root.remove(this.root); this.root.traverse(o => { if (o.material) o.material.dispose(); }); }
}
