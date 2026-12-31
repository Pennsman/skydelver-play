// Shutdown, repair and lift-off: the HUD that goes dark piece by piece, the repair bay's arms, and the lifter that comes for you.
import * as THREE from 'three';
import { Batch } from './batch.js';
import { sfx, sfxAt } from './audio.js';

const { sin, cos, min, max, hypot, atan2, acos, PI, random } = Math, rr = (a, b) => a + random() * (b - a), clamp = (v, a, b) => max(a, min(b, v)), ease = (k) => k * k * (3 - 2 * k);
const BRASS = [0.3, 0.185, 0.07], IRON = [0.075, 0.07, 0.066], HAZ = [0.62, 0.43, 0.05], BLK = [0.025, 0.024, 0.022], STEEL = [0.2, 0.19, 0.18];

// ======================================================================= the HUD's power
// Everything blinks out in order, weapons last (they stay as grey ghosts so you can watch them being loaded). part: a Systems Bypass keeps weapons, aim and gauges alive
const ALL = ['#minimap', '#squad', '#stickL', '#drive', '#btnUtility', '#btnRl4', '#btnRl3', '#btnRl2', '#btnRl1', '#stickR', '#bossBar', '#info', '#heatBar', '#hpBar'], PART = ['#minimap', '#squad', '#stickL', '#drive', '#btnUtility'];
export class PowerHud {
  constructor(root) {
    this.root = root; this.q = (s) => root.querySelector(s); this.all = ALL.map(this.q); this.guns = [1, 2, 3, 4].map((i) => this.q('#btnG' + i));
    this.btn = this.q('#restart'); this.bar = this.btn.querySelector('u'); this.say = this.btn.querySelector('small'); this.state = 0; this.t = 0; this.i = 0; this.list = []; this.full = [];
  }
  get on() { return this.state > 0; }
  get dark() { return (this.state === 1 || this.state === 2) && !this.part; }
  // state: 0 live, 1 going down, 2 dark, 3 coming back
  down(dur, part, keep) {
    this.reset(); this.state = 1; this.dur = dur; this.part = part; this.t = 0; this.i = 0;
    this.list = (part ? PART : ALL).filter((s) => !(keep && s === '#btnUtility')).map(this.q).filter((e) => e && !e.classList.contains('hidden'));
    if (!part) for (const g of this.guns) if (!g.classList.contains('hidden')) this.list.push(g);
    this.root.classList.add('pw'); this.root.classList.toggle('pwpart', !!part); this.btn.classList.remove('hidden', 'busy'); sfx('powerdown', part ? 0.45 : 0.9);
  }
  // straight to dark, nothing blinking: the mech arrives switched off
  boot() { this.reset(); this.state = 2; this.part = false; this.cold = true; this.t = 0; this.list = this.all.concat(this.guns); this.i = this.list.length; for (const e of this.list) e.classList.add('pwcold'); this.root.classList.add('pw'); }
  up(dur) { if (!this.state) return; this.state = 3; this.dur = dur; this.t = 0; this.list = this.list.slice(0, this.i).reverse(); if (this.cold) this.list = this.list.filter((e) => !e.classList.contains('hidden')); this.i = 0; this.btn.classList.add('busy'); sfx('powerup', this.part ? 0.5 : 0.95); }
  reset() { for (const e of this.all.concat(this.guns)) e.classList.remove('pwoff', 'pwon', 'pwgrey', 'pwfull', 'pwcold'); this.root.classList.remove('pw', 'pwpart'); this.btn.classList.add('hidden'); this.state = 0; this.cold = false; this.full = []; this.txt = null; }
  label(text, fill) { if (text !== this.txt) { this.txt = text; this.say.textContent = text; } const f = Math.round(clamp(fill, 0, 1) * 200); if (f !== this.fl) { this.fl = f; this.bar.style.transform = `scaleX(${f / 200})`; } }
  update(dt, groups) {
    if (!this.state) return; this.t += dt; const n = this.list.length;
    if (this.state === 1 || this.state === 3) {
      const k = clamp(this.t / this.dur, 0, 1), want = Math.floor(n * (this.state === 1 ? Math.pow(k, 0.8) : k) + 1e-6);   // each one a little sooner than the last
      while (this.i < want) {
        const e = this.list[this.i], g = this.guns.includes(e), c = e.classList;
        if (this.state === 1) { c.remove('pwon'); c.add(g ? 'pwgrey' : 'pwoff'); sfx('blipoff', 0.9, 1.35 - 0.7 * this.i / n); } else { c.remove('pwoff', 'pwgrey', 'pwfull', 'pwcold'); c.add('pwon'); sfx('blipon', 0.7, 0.8 + 0.6 * this.i / n); }
        this.i++;
      }
      if (k >= 1) { if (this.state === 1) this.state = 2; else this.reset(); }
    }
    if (this.state === 2 && !this.part && !this.cold) for (const g of groups || []) {   // a gun snaps from grey to loaded
      const e = this.guns[g.id - 1]; if (!e || !(g.ammoMax || g.usesMax)) continue; const ok = (!g.ammoMax || g.ammo >= g.ammoMax) && (!g.usesMax || g.uses >= g.usesMax);
      if (ok !== !!this.full[g.id]) { if (ok && this.full[g.id] === false) sfx('clamp', 0.45, 1.3); this.full[g.id] = ok; e.classList.toggle('pwfull', ok); } else if (this.full[g.id] === undefined) this.full[g.id] = ok;
    }
  }
}

// ======================================================================= repair arms: fold out of the pad, rivet and weld the hull, fold away
const L1 = 2.7, L2 = 2.6, SH = 1.35, SC = 1.42;
const parts = {}; const part = (k, f) => { if (!parts[k]) { const b = new Batch(); f(b); parts[k] = b; } return parts[k]; };
export class BayRig {
  constructor(node, parent, mat, own) {
    this.n = node; this.arms = []; const glow = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), gg = new THREE.SphereGeometry(1, 8, 6); own.mats.push(glow); own.geoms.push(gg);
    const mesh = (k, f) => { const m = part(k, f).mesh(mat); own.geoms.push(m.geometry); return m; };
    for (const [x, z, kind] of [[-4, 1.7, 'rivet'], [3.6, -2.7, 'rivet'], [1.7, 4.1, 'weld']]) {
      const root = new THREE.Group(), yaw = new THREE.Group(), up = new THREE.Group(), fore = new THREE.Group(); root.position.set(x, 0, z); root.scale.setScalar(SC);
      root.add(mesh('base', (b) => { b.cone(0, 0, 0, 0.85, 0.4, 8, IRON, 0.9); b.cone(0, 0.4, 0, 0.55, 0.75, 8, BRASS, 0.85); for (let i = 0; i < 4; i++) b.box(sin(i * PI / 2) * 0.72, 0.42, cos(i * PI / 2) * 0.72, 0.2, 0.12, 0.2, HAZ); }));
      yaw.position.y = SH; yaw.add(mesh('turn', (b) => { b.box(0, 0, 0, 0.95, 0.7, 0.8, HAZ); b.box(0, 0, 0, 1.15, 0.34, 0.34, BLK); }));
      up.add(mesh('up', (b) => { b.box(0, 0, L1 / 2, 0.46, 0.4, L1, BRASS); b.box(0, 0.24, L1 * 0.45, 0.2, 0.16, L1 * 0.7, STEEL); for (const q of [0.3, 0.75]) b.box(0, 0, L1 * q, 0.54, 0.46, 0.18, BLK); b.box(0, 0, L1, 0.8, 0.52, 0.56, IRON); })); fore.position.z = L1;
      fore.add(mesh('fore' + kind, (b) => { b.box(0, 0, L2 * 0.36, 0.34, 0.32, L2 * 0.72, STEEL); b.box(0, 0.2, L2 * 0.35, 0.12, 0.12, L2 * 0.6, HAZ);
        if (kind === 'rivet') { b.box(0, 0, L2 * 0.76, 0.62, 0.62, 0.7, HAZ); b.box(0, 0.36, L2 * 0.72, 0.3, 0.3, 0.42, BLK); b.box(0, 0, L2 * 0.94, 0.2, 0.2, 0.34, BLK); } else { b.box(0, 0, L2 * 0.76, 0.46, 0.46, 0.5, IRON); b.box(0, 0, L2 * 0.9, 0.22, 0.22, 0.5, BRASS); } }));
      up.add(fore); yaw.add(up); root.add(yaw); parent.add(root); const spot = new THREE.Mesh(gg, glow); spot.visible = false; parent.add(spot);
      this.arms.push({ x, z, kind, yaw, up, fore, spot, T: { x: x * 0.7, y: 1.7, z: z * 0.7 }, W: { x: 0, y: 0, z: 0 }, st: 0, t: rr(0, 0.4), n: 0, jab: 0 });
    }
    this.glow = glow; this.pose(1);
  }
  fold(a) { a.W.x = a.x * 0.78; a.W.y = 3; a.W.z = a.z * 0.78; }
  // work = 0..1 how far out they are; hurt: false once there is nothing left to mend
  update(dt, phase, P, combat, work = true) {
    const busy = phase === 2 && work, H = P ? (P.model.H + 1.1) * P.model.scale : 4, R = P ? P.radius * 0.62 : 1.2; let any = false;
    for (const a of this.arms) {
      a.jab = max(0, a.jab - dt * 9); a.spot.visible = false; a.t -= dt;
      if (phase === 0 || phase === 3) { this.fold(a); a.st = 0; a.t = rr(0, 0.35); }
      else if (phase === 1) { const l = hypot(a.x, a.z), k = (R + 1.5) / l; a.W.x = a.x * k; a.W.y = H * 0.75; a.W.z = a.z * k; if (a.t <= 0 && !a.st) { a.st = 1; a.t = 0.2; sfxAt('servo', 0.8, this.n.x + a.x, this.n.z + a.z); } }
      else if (!busy) { const l = hypot(a.x, a.z), k = (R + 1.6) / l; a.W.x = a.x * k; a.W.y = H * 0.8; a.W.z = a.z * k; a.st = 1; }
      else if (a.st <= 1) { if (a.t <= 0) { const q = atan2(a.x, a.z) + rr(-0.75, 0.75); a.W.x = sin(q) * R; a.W.z = cos(q) * R; a.W.y = H * rr(0.28, 0.86); a.st = 2; a.t = rr(0.3, 0.45); if (random() < 0.7) sfxAt('servo', 0.55, this.n.x + a.x, this.n.z + a.z); } }
      else if (a.st === 2) { if (a.t <= 0) { a.st = 3; a.n = a.kind === 'rivet' ? 3 + Math.floor(random() * 4) : 1; a.t = 0; a.hold = rr(0.7, 1.2); } }
      else if (a.kind === 'rivet') {
        if (a.t <= 0) { if (a.n-- > 0) { a.t = 0.13; a.jab = 1; this.hit(a, combat); } else { a.st = 1; a.t = rr(0.05, 0.3); } }
      } else { a.hold -= dt; const x = this.n.x + a.T.x, z = this.n.z + a.T.z; a.spot.visible = true; a.spot.position.set(a.T.x, a.T.y, a.T.z); a.spot.scale.setScalar(rr(0.4, 1.1)); any = true; if (a.t <= 0) { a.t = 0.05; combat.sparks(x, a.T.y, z, random() < 0.5 ? 0xffffff : 0xffc060, 3, 9, 0.6, 0.42); if (random() < 0.3) combat.addParts.emit(x, a.T.y, z, 0, 0, 0, 0.1, 4, 2, 0x8fc8ff, 0.5); sfxAt('weld', 0.7, x, z); } if (a.hold <= 0) { a.st = 1; a.t = rr(0.1, 0.3); } }
    }
    this.glow.opacity = any ? rr(0.5, 1) : 0; this.pose(min(1, dt * (busy ? 11 : 5)));
  }
  hit(a, combat) { const x = this.n.x + a.T.x, z = this.n.z + a.T.z; sfxAt('rivet', 1, x, z); combat.addParts.emit(x, a.T.y, z, 0, 0, 0, 0.08, 2.6, 0.6, 0xfff0c0, 1); combat.sparks(x, a.T.y, z, 0xffb040, 10, 12, 0.55, 0.5); combat.shakeAmt = max(combat.shakeAmt, 0.07); }
  pose(k) {
    for (const a of this.arms) {
      const T = a.T, W = a.W; if (k >= 1) this.fold(a); T.x += (W.x - T.x) * k; T.y += (W.y - T.y) * k; T.z += (W.z - T.z) * k;
      const dx = (T.x - a.x) / SC, dz = (T.z - a.z) / SC, r = max(0.05, hypot(dx, dz) - a.jab * 0.4), h = T.y / SC - SH, D = clamp(hypot(r, h), 0.7, L1 + L2 - 0.03);
      const el = atan2(h, r) + acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)), bend = PI - acos(clamp((L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2), -1, 1));
      a.yaw.rotation.y = atan2(dx, dz); a.up.rotation.x = -el; a.fore.rotation.x = bend;
    }
  }
}

// ======================================================================= the ejection seat: a small capsule on a pillar of fire
export class EjectPod {
  constructor(scene, x, z, y) {
    this.scene = scene; this.x = x; this.z = z; this.y0 = this.y = y; this.t = 0; const L = new Batch(), g = this.g = new THREE.Group(); this.mats = [new THREE.MeshLambertMaterial({ vertexColors: true }), new THREE.MeshBasicMaterial({ color: 0xffb050, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending })];
    L.cone(0, -0.7, 0, 0.8, 1.5, 8, HAZ, 0.8); L.cone(0, 0.8, 0, 0.64, 0.7, 8, STEEL, 0.3); L.box(0, 0.3, 0.72, 0.7, 0.5, 0.2, [0.4, 0.75, 0.9]); for (let i = 0; i < 4; i++) L.box(sin(i * PI / 2) * 0.85, -0.5, cos(i * PI / 2) * 0.85, 0.24, 0.8, 0.24, IRON);
    const m = L.mesh(this.mats[0]); g.add(m); const f = new THREE.ConeGeometry(0.6, 1, 8, 1, true).rotateX(PI).translate(0, -0.5, 0); this.f = new THREE.Mesh(f, this.mats[1]); this.f.position.y = -0.7; g.add(this.f); this.geoms = [m.geometry, f]; g.scale.setScalar(1.35); g.position.set(x, y, z); scene.add(g); sfx('clamp'); sfx('launch', 1);
  }
  update(dt, combat) {
    this.t += dt; const u = this.t; if (u > 2.4) return false; const y = this.y0 + 8 * u + 16 * u * u, x = this.x + 3 * u * u, z = this.z - 4 * u * u; this.g.position.set(x, y, z); this.g.rotation.set(-0.12 * u, u * 2, -0.1 * u); this.f.scale.set(rr(0.8, 1.2), rr(3, 5), rr(0.8, 1.2));
    if (y < 34) { combat.smokeParts.emit(x, y - 1.6, z, rr(-1, 1), -4, rr(-1, 1), rr(0.9, 1.5), 1, 3.4, 0xb8a48c, 0.6, 0, 1); combat.addParts.emit(x, y - 1.4, z, 0, -9, 0, 0.3, 1.8, 0.4, 0xffb050, 0.9); }
    return true;
  }
  dispose() { this.scene.remove(this.g); for (const q of this.mats) q.dispose(); for (const q of this.geoms) q.dispose(); }
}

// ======================================================================= arrival: mechs fall through the ceiling with half of it around them
const FALL = 0.8, TOP = 48;
export class DropIn {
  constructor(scene, combat, mechs, onLand) {
    this.scene = scene; this.c = combat; this.t = 0; this.downT = 0; this.onLand = onLand; this.mats = []; this.geoms = [];
    this.L = mechs.filter((m) => m.alive).map((m, i) => { m.drop = true; m.lift = TOP; m.slump = 0; return { m, at: 0.35 + i * 0.22, down: false, sc: m.model.scale }; });
    const lead = this.L[0].m.pos, n = min(70, 22 + 10 * this.L.length), g = new THREE.DodecahedronGeometry(1, 0), mat = new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }); this.geoms.push(g); this.mats.push(mat);
    this.rock = new THREE.InstancedMesh(g, mat, n); this.rock.frustumCulled = false; scene.add(this.rock); const col = new THREE.Color();
    this.S = []; for (let i = 0; i < n; i++) {   // slabs of ceiling: some come down ahead of the mech, most with it. They stay where they stop
      const o = this.L[i % this.L.length], a = random() * 6.283, d = rr(1.2, 6.5), big = i % 5 === 0, s = big ? rr(0.6, 0.95) : rr(0.16, 0.45), q = o.m.pos;
      this.S.push({ x: q.x + sin(a) * d * 0.6, z: q.z + cos(a) * d * 0.6, y: rr(38, 52), vx: sin(a) * d * 0.5, vz: cos(a) * d * 0.5, vy: -rr(4, 18), at: o.at + rr(-0.35, 0.4), sx: s * rr(1, 1.7), sy: s * rr(0.4, 0.7), sz: s * rr(0.8, 1.4), rx: random() * 6, ry: random() * 6, rz: random() * 6, w: rr(-7, 7), n: 0 });
      const k = rr(0.1, 0.24); this.rock.setColorAt(i, col.setRGB(k * 1.08, k, k * 0.88));
    }
    const sg = new THREE.CylinderGeometry(2.6, 6.2, 60, 24, 1, true).translate(0, 30, 0); this.geoms.push(sg); this.shaft = new THREE.Mesh(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uA: { value: 0 }, uT: { value: 0 } },
      vertexShader: 'varying float vF, vY, vX; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-p.xyz))); vY = position.y / 60.0; vX = atan(position.x, position.z); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uA, uT; varying float vF, vY, vX; void main(){ float d = 0.75 + 0.25 * sin(vX * 9.0 + uT * 0.5) * sin(vX * 5.0 - uT * 0.3); gl_FragColor = vec4(vec3(1.0, 0.8, 0.55) * uA * d * vF * vF * smoothstep(0.0, 0.12, vY), 1.0); }' })); this.mats.push(this.shaft.material); this.shaft.position.set(lead.x, 0, lead.z); scene.add(this.shaft);   // daylight through the hole
    this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.p = new THREE.Vector3(); this.sv = new THREE.Vector3(); this.mx = new THREE.Matrix4(); this.place(); sfx('crumble', 1.3); combat.shakeAmt = max(combat.shakeAmt, 0.5);
  }
  place() { for (let i = 0; i < this.S.length; i++) { const s = this.S[i]; this.mx.compose(this.p.set(s.x, s.y, s.z), this.q.setFromEuler(this.e.set(s.rx, s.ry, s.rz)), this.sv.set(s.sx, s.sy, s.sz)); this.rock.setMatrixAt(i, this.mx); } this.rock.instanceMatrix.needsUpdate = true; }
  land(o) {
    const c = this.c, x = o.m.pos.x, z = o.m.pos.z, mass = o.m.chassis.mass || 2, lead = o === this.L[0], N = lead ? 30 : 16; o.down = true; o.m.lift = 0; o.m.slump = 2.1; o.m.tvx = rr(-1, 1); o.m.tvz = rr(-1, 1);
    c.ring(x, z, 1, 11 + mass * 1.5, 0.5, 0x8a7050, 0.5); c.scorch.add(x, z, 3.4 * o.sc, c.time - 6); c.sparks(x, 0.6, z, 0xffc070, 26, 15, 0.7, 0.45); c.debris(x, 0.6, z, 14, 0x4a4238, 1);
    for (let i = 0; i < N; i++) { const a = (i + random()) / N * 6.283, v = rr(9, 19); c.smokeParts.emit(x + sin(a) * 1.6, 0.5, z + cos(a) * 1.6, sin(a) * v, rr(0.6, 3), cos(a) * v, rr(1.1, 2.4), 2, rr(5.5, 9), 0xb09a7c, 0.8, 0, 2.2); }
    for (let i = 0; i < 8; i++) c.smokeParts.emit(x + rr(-2, 2), rr(1, 5), z + rr(-2, 2), rr(-1, 1), rr(1, 4), rr(-1, 1), rr(1.4, 2.6), 2.4, 7, 0xa08c70, 0.6, -0.1, 0.8);
    c.shakeAmt = max(c.shakeAmt, lead ? 1.9 : 0.9); if (lead) { c.stepAt = c.time; c.stepSide = 1; c.stepKick = 5; sfx('slam', 1.5); sfx('boomM', 0.8); sfx('crash', 0.9); this.onLand(); } else sfxAt('slam', 1.1, x, z);
  }
  update(dt) {
    const c = this.c; this.t += dt; const t = this.t; let all = true, moving = false;
    for (const o of this.L) { if (o.down) continue; const u = (t - o.at) / FALL; if (u >= 1) { this.land(o); continue; } all = false; o.m.lift = TOP * (1 - max(0, u) * max(0, u)); if (random() < dt * 45) c.smokeParts.emit(o.m.pos.x + rr(-3, 3), rr(3, 18), o.m.pos.z + rr(-3, 3), 0, -14, 0, 0.9, 1.2, 3.4, 0xa8967c, 0.5, 0, 0.5); }
    if (all) this.downT += dt;
    for (const s of this.S) { if (t < s.at || s.n > 3) continue; moving = true; s.vy -= 60 * dt; s.x += s.vx * dt; s.z += s.vz * dt; s.y += s.vy * dt; s.rx += s.w * dt; s.rz += s.w * 0.7 * dt; const f = s.sy * 0.55;
      if (s.y < f) { s.y = f; s.n++; if (s.n === 1 && s.sx > 0.6) { c.smoke(s.x, 0.3, s.z, 2, 1.2, 0.8, 0x9a8468, 1, 0.4); sfxAt('slam', 0.35, s.x, s.z); } s.vy = s.n > 3 ? 0 : -s.vy * 0.26; s.vx *= 0.5; s.vz *= 0.5; s.w *= 0.5; if (s.n > 3) s.rx = s.rz = 0; if (c.dungeon.collide) c.dungeon.collide(s, 0.3); } }
    if (moving) this.place(); else if (t < 9 && random() < dt * 5) { const p = this.L[0].m.pos; if (t < 5) c.smokeParts.emit(this.shaft.position.x + rr(-2, 2), rr(12, 22), this.shaft.position.z + rr(-2, 2), 0, -6, 0, 1.4, 0.4, 1.6, 0x9a8a74, 0.3, 0, 0.3); }   // the edge of the hole keeps trickling
    this.shaft.material.uniforms.uT.value = t; this.shaft.material.uniforms.uA.value = 0.2 * clamp((t - 0.15) * 4, 0, 1) * clamp((9 - t) / 4, 0, 1); this.shaft.visible = t < 9;
    return true;   // the rubble stays for the whole run
  }
  dispose() { this.scene.remove(this.rock, this.shaft); this.rock.dispose(); for (const m of this.mats) m.dispose(); for (const g of this.geoms) g.dispose(); }
}
