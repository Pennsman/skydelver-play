// Skydelver enemies: procedural low-poly models, AI, telegraphs, drops and loot generation.
// Contract: see SPEC.md "enemies.js". Shared geometry, per-enemy cheap materials (for hit flash), no shadow maps.
import { getTex } from './tex.js';
import * as THREE from 'three';
import { ENEMY_KINDS, RARITY, COMP_ORDER, COMP_DROP, MODELS, SUPER_MODELS, makeComponent, makeSuper } from './data.js';

const PI = Math.PI, TAU = PI * 2;
const sin = Math.sin, cos = Math.cos, atan2 = Math.atan2, sqrt = Math.sqrt, abs = Math.abs;
const mn = Math.min, mx = Math.max;
const WHITE = new THREE.Color(0xffffff);
const EMPTY = [];

function wrapAng(a) { a %= TAU; if (a > PI) a -= TAU; else if (a < -PI) a += TAU; return a; }
function turnToward(cur, tgt, step) { let d = wrapAng(tgt - cur); if (d > step) d = step; else if (d < -step) d = -step; return cur + d; }
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function R(ctx) { return ctx.rng ? ctx.rng() : Math.random(); }

// ---------------------------------------------------------------- geometry cache
const GC = new Map();
function cached(key, f) { let g = GC.get(key); if (!g) { g = f(); GC.set(key, g); } return g; }
const gBox = (w, h, d) => cached('b' + w + '_' + h + '_' + d, () => new THREE.BoxGeometry(w, h, d));
const gCyl = (rt, rb, h, s = 8) => cached('c' + rt + '_' + rb + '_' + h + '_' + s, () => new THREE.CylinderGeometry(rt, rb, h, s));
const gSph = (r, d = 0) => cached('s' + r + '_' + d, () => new THREE.IcosahedronGeometry(r, d));
const gCone = (r, h, s = 6) => cached('k' + r + '_' + h + '_' + s, () => new THREE.ConeGeometry(r, h, s));
const gTor = (r, t) => cached('t' + r + '_' + t, () => new THREE.TorusGeometry(r, t, 5, 12));
const gRing = cached('ring', () => new THREE.RingGeometry(0.93, 1, 40).rotateX(-PI / 2));
const gDisc = cached('disc', () => new THREE.CircleGeometry(1, 28).rotateX(-PI / 2));
const gLine = cached('line', () => new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2).translate(0, 0, 0.5));
const SHELL_MAT = new THREE.MeshBasicMaterial({ color: 0xffd040 });

function part(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
}
// cylinder whose axis points along local +Z
function barrel(parent, mat, r, len, x, y, z) {
  const m = part(parent, gCyl(r, r, len, 6), mat, x, y, z + len / 2); m.rotation.x = PI / 2; return m;
}
function pivot(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }

function mats(e, body, dark, glow) {
  const M = {
    body: new THREE.MeshLambertMaterial({ color: body, flatShading: true, map: getTex('armor') }),
    dark: new THREE.MeshLambertMaterial({ color: new THREE.Color(dark).lerp(new THREE.Color(body), 0.3).multiplyScalar(1.25), flatShading: true, map: getTex('armor') }),
    glow: new THREE.MeshBasicMaterial({ color: glow }),
  };
  e.M = M; e.glowIdle = new THREE.Color(glow); e.mats = [M.body, M.dark, M.glow];
  return M;
}

// ---------------------------------------------------------------- shared projectile option presets
const O_DRONE = { kind: 'bullet', radius: 0.4, size: 0.8, muzzle: 1.0, y: 3.0 };
const O_BULLET = { kind: 'bullet', radius: 0.45, size: 1, muzzle: 1.8, y: 2.6 };
const O_TURRET = { kind: 'bullet', radius: 0.45, size: 1, muzzle: 2.4, y: 2.4 };
const O_PLASMA = { kind: 'plasma', radius: 0.95, size: 1.5, muzzle: 2.0, y: 2.4, aoe: 3.2, life: 2.8 };
const O_RAIL = { kind: 'rail', radius: 0.55, size: 1.2, muzzle: 3.6, y: 3.2, life: 1.9 };
const O_HEAVY = { kind: 'bullet', radius: 0.5, size: 1.2, muzzle: 2.8, y: 3.4 };
const O_BOSS = { kind: 'bullet', radius: 0.5, size: 1.3, muzzle: 3.4, y: 4.0 };
const O_BOSS_PL = { kind: 'plasma', radius: 0.6, size: 1.4, muzzle: 3.4, y: 4.0 };

function fire(e, ctx, ang, speed, dmg, o, color) {
  const sx = sin(ang), cz = cos(ang), m = o.muzzle;
  ctx.fireProjectile({
    team: 'enemy', x: e.pos.x + sx * m, z: e.pos.z + cz * m, dx: sx, dz: cz, speed, damage: dmg * e.dmgMul,
    radius: o.radius, life: o.life || 46 / speed, color: color || e.def.glow, kind: o.kind, size: o.size,
    homing: null, aoe: o.aoe || 0, pierce: 0, y: o.y,
  });
  e.recoil = 1;
}
function fx(ctx, kind, x, z, o) { if (ctx && ctx.spawnFx) ctx.spawnFx(kind, x, z, o); }
// explosions also damage destructible terrain (no-op if the host does not provide damageArea)
function terrain(ctx, x, z, r, dmg) {
  if (!ctx) return;
  if (ctx.damageArea) ctx.damageArea(x, z, r, dmg);
  else if (ctx.dungeon && ctx.dungeon.damageArea) ctx.dungeon.damageArea(x, z, r, dmg);
}
const HP_MUL = 2.5; // enemy HP (x2 v3, +25%)
const DMG_MUL = 2;  // enemy damage doubled
// approximate model height (world units) per kind, for damage-effect emission points
const HGT = { drone: 3.8, trooper: 3.4, turret: 3.2, charger: 2.8, spitter: 3.8, sniper: 4.2, artillery: 3.2, heavy: 5.6, boss: 9,
  ravager: 3.4, gorger: 4.6, bonecaster: 6.8, brute: 6.4, titan: 9.8, asc_tempest: 4.6, asc_veil: 4.4, asc_nova: 5.6 };
function targetsOf(ctx) {
  if (ctx.targets) return ctx.targets;
  return ctx.player ? [ctx.player] : EMPTY;
}
function aoeHit(e, ctx, x, z, r, dmg) {
  const L = targetsOf(ctx);
  for (let i = 0; i < L.length; i++) {
    const a = L[i]; if (!a || !a.alive) continue;
    const dx = a.pos.x - x, dz = a.pos.z - z, rr = r + a.radius * 0.6;
    if (dx * dx + dz * dz < rr * rr) a.takeDamage(dmg * e.dmgMul, e);
  }
}
// first-time-per-attack hit bookkeeping
function once(e, a) { if (e.hitL.indexOf(a) >= 0) return false; e.hitL.push(a); return true; }
function contact(e, ctx, dmg, reach) {
  const L = targetsOf(ctx); let hit = false;
  for (let i = 0; i < L.length; i++) {
    const a = L[i]; if (!a || !a.alive) continue;
    const dx = a.pos.x - e.pos.x, dz = a.pos.z - e.pos.z, rr = e.radius + a.radius + reach;
    if (dx * dx + dz * dz < rr * rr && once(e, a)) { a.takeDamage(dmg * e.dmgMul, e); hit = true; }
  }
  return hit;
}

// ---------------------------------------------------------------- telegraph slots (children of e.tel, which is unrotated)
function makeRingSlot(tel) {
  const g = new THREE.Group();
  const mo = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide });
  const mf = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide });
  const o = new THREE.Mesh(gRing, mo), f = new THREE.Mesh(gDisc, mf);
  f.position.y = -0.01; g.add(o, f); g.visible = false; tel.add(g);
  return { g, o, f, mo, mf, on: false, wx: 0, wz: 0 };
}
function makeLineSlot(tel) {
  const m = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(gLine, m); mesh.visible = false; tel.add(mesh);
  return { mesh, m };
}

// ---------------------------------------------------------------- Enemy
const LIVE = [];
let UID = 1;

class Enemy {
  constructor(kind, x, z, opts) {
    const def = DEFS[kind];
    if (!def) throw new Error('Unknown enemy kind: ' + kind);
    opts = opts || {};
    const tier = mx(1, (opts.tier | 0) || 1);
    this.id = UID++;
    this.team = 'enemy'; this.kind = kind; this.def = def;
    this.pos = { x, z }; this.yaw = (opts.yaw !== undefined) ? opts.yaw : 0;
    this.radius = def.radius; this.flying = !!def.flying; this.boss = !!def.boss;
    this.tier = tier;
    this.maxHp = Math.round(def.hp * HP_MUL * (1 + (def.boss ? 0.06 : 0.1) * (tier - 1)));
    this.hp = this.maxHp;
    this.dmgMul = DMG_MUL * (1 + 0.05 * (tier - 1));
    this.alive = true; this.removeMe = false;
    this.roomId = opts.roomId !== undefined ? opts.roomId : -1;
    this.mesh = new THREE.Group(); this.body = new THREE.Group(); this.tel = new THREE.Group();
    this.mesh.add(this.body, this.tel); this.mesh.position.set(x, 0, z);
    this.mesh.userData.enemy = this;
    this.parts = {}; this.M = null; this.mats = []; this.glowIdle = null;
    // state
    this.state = 0; this.st = 0; this.cd = 1.0 + Math.random() * 1.5; this.dir = Math.random() < 0.5 ? -1 : 1;
    this.age = 0; this.t = 0; this.seed = Math.random() * 100; this.ph = 0; this.mv = 0; this.k = 0; this._lastK = 0;
    this.flash = 0; this._flashOn = false; this.recoil = 0; this.by = 0; this.fy = 0; this.deathT = 0; this.nextFx = 0;
    this.slowT = 0; this.stunT = 0; this.burnT = 0; this._burnAcc = 0; this.invuln = 0;
    this.tgt = null; this.td = 99; this.tnx = 0; this.tnz = 1; this.tyaw = 0; this.tvx = 0; this.tvz = 0;
    this._lt = null; this._lpx = 0; this._lpz = 0; this._rt = 0; this.los = true; this._lt2 = 0;
    this.unstick = 0; this.wig = 0; this._want = 0; this._chkW = 0; this._chkG = 0; this._chkT = 0; this.bumped = false;
    this._lx = x; this._lz = z; this.hitL = [];
    this._rings = []; this._lines = []; this._seen = -1; this._wall = Date.now(); this._ctx = null;
    // perception / alert model
    this.alerted = !!opts.alerted || def.boss === true; this.sees = this.boss; this.lastKnown = null; this.loseT = 0; this.searchT = 0; this.huntT = 0;
    this._autoAl = (opts.roomId === undefined ? -1 : opts.roomId) < 900; this._init = false; this.home = { x, z };
    this._wp = { x, z }; this._wpT = 0; this._sb = { mult: 1, x: 0, z: 0, partialId: -1 }; this._wt = null; this._idleT = 0.5 + Math.random() * 2;
    this._eyaw = opts.eyaw; this.ent = opts.entr ? { type: opts.entr, t: 0, done: false } : null; this._eY = 0; this._eVis = true; this._eSk = 1; this._door = null; this._doorT = 0; this._crate = null;
    this.trav = 0; this.dvx = 0; this.dvz = 1; this.tick = 0; this.recov = 0;
    // damage stages (1 healthy .. 5 fire; 6 = dead)
    this.stage = 1; this.spdMul = 1; this.hgt = HGT[kind] || def.radius * 2.4;
    this.fxS = clamp(def.radius / 1.3, 0.8, 2.6); this.fxSz = 1 + (this.fxS - 1) * 0.6; this.fxRate = 1 + (this.fxS - 1) * 0.5;
    this._fxA = Math.random() * 0.4; this._fxB = Math.random() * 0.2; this._fxC = Math.random() * 0.3; this._gOn = false; this._tint = false; this._jx = 0; this._jz = 0; this._jT = 0;
    // faction extras: energy shield (ascendants), rage buff (beasts), fade (veil)
    this.maxShield = 0; this.shield = 0; this.shHitT = 0; this.shBrk = 0; this.shFl = 0; this.shM = null; this.fade = 1; this.rage = 0; this.raged = false; this.leapU = 0;
    def.build(this);
    if (def.shield) { this.maxShield = Math.round(def.shield * HP_MUL * (1 + 0.1 * (tier - 1))); this.shield = this.maxShield; }
    this.body.scale.setScalar(def.scale * 0.4);
    // registry for separation
    const now = Date.now();
    for (let i = LIVE.length - 1; i >= 0; i--) { const o = LIVE[i]; if (o.removeMe || now - o._wall > 3000) LIVE.splice(i, 1); }
    LIVE.push(this);
  }

  get hpFrac() { return this.hp / this.maxHp; }

  // ---- telegraph API
  showRing(i, wx, wz, r, prog, color) {
    let s = this._rings[i]; if (!s) s = this._rings[i] = makeRingSlot(this.tel);
    s.on = true; s.g.visible = true; s.wx = wx; s.wz = wz;
    s.o.scale.set(r, 1, r); const fr = r * clamp(prog, 0.02, 1); s.f.scale.set(fr, 1, fr);
    s.mo.color.setHex(color); s.mf.color.setHex(color);
    s.mf.opacity = 0.12 + 0.3 * prog; s.mo.opacity = 0.55 + 0.4 * prog;
  }
  hideRing(i) { const s = this._rings[i]; if (s && s.on) { s.on = false; s.g.visible = false; } }
  showLine(i, yaw, len, width, prog, color, start = 0) {
    let s = this._lines[i]; if (!s) s = this._lines[i] = makeLineSlot(this.tel);
    const m = s.mesh; m.visible = true; m.position.set(sin(yaw) * start, 0.14, cos(yaw) * start);
    m.rotation.y = yaw; m.scale.set(width, 1, len); s.m.color.setHex(color); s.m.opacity = 0.22 + 0.5 * prog;
  }
  hideLine(i) { const s = this._lines[i]; if (s && s.mesh.visible) s.mesh.visible = false; }
  hideTel() {
    for (let i = 0; i < this._rings.length; i++) this.hideRing(i);
    for (let i = 0; i < this._lines.length; i++) this.hideLine(i);
    if (this.shells) for (const s of this.shells) { s.on = false; s.mesh.visible = false; }
  }

  // ---- movement
  move(dx, dz, speed, dt) {
    let l = sqrt(dx * dx + dz * dz); if (l < 1e-4) return;
    dx /= l; dz /= l;
    if (this.unstick > 0) { const c = cos(this.wig), s = sin(this.wig); const nx = dx * c - dz * s; dz = dx * s + dz * c; dx = nx; }
    const d = speed * this.spdMul * dt;
    this.pos.x += dx * d; this.pos.z += dz * d; this._want += d;
  }
  face(rate, dt) { this.yaw = turnToward(this.yaw, this.tyaw, rate * dt); }

  // ---- damage / status
  takeDamage(amount, src) {
    if (!this.alive || !(amount > 0)) return 0;
    if (this.invuln > 0) { this.flash = 0.35; return 0; }
    if (this.maxShield > 0) {
      this.shHitT = 0;
      if (this.shield > 0) {
        const ab = mn(this.shield, amount); this.shield -= ab; amount -= ab; this.shFl = 1;
        if (this.shield <= 0) { this.shield = 0; this._shBreak(); }
        if (amount <= 0) { if (src !== null && !this.boss) this._hurtAlert(src); return ab; }
      } else if (this.shBrk > 0) amount *= 1.25; // shield down: hull is exposed
    }
    this.hp -= amount; this.flash = 1;
    if (this.hp <= 0) { this.hp = 0; this._die(); }
    else if (src !== null && !this.boss) this._hurtAlert(src);
    return amount;
  }
  // ---- perception API
  alert(x, z, quiet) {
    if (!this.alive || this.boss) return;
    if (x === undefined || z === undefined) {
      const p = this._ctx && this._ctx.player; if (!p) { this.alerted = true; return; }
      x = p.pos.x; z = p.pos.z;
    }
    if (!this.lastKnown) this.lastKnown = { x, z }; else { this.lastKnown.x = x; this.lastKnown.z = z; }
    this.alerted = true; this.searchT = 0; this.huntT = 0; this._wpT = 0;
    if (!this.sees) this.loseT = 2;
  }
  _hurtAlert(src) {
    let x, z;
    if (src && src.team === 'enemy') return;
    if (src && src.pos) { x = src.pos.x; z = src.pos.z; }
    else if (src && typeof src.x === 'number' && typeof src.z === 'number') { x = src.x; z = src.z; }
    this.alert(x, z);
  }
  _share(ctx, x, z) {
    for (let i = 0; i < LIVE.length; i++) {
      const o = LIVE[i];
      if (o === this || !o.alive || o.removeMe || o.alerted || o.boss || o._seen < this._seen - 0.3) continue;
      const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
      if (dx * dx + dz * dz < 324) o.alert(x, z, true);
    }
  }
  _calm() {
    this.alerted = false; this.sees = false; this.lastKnown = null; this.searchT = 0; this.huntT = 0;
    if (this.state !== 0) { this.state = 0; this.hideTel(); }
    this.cd = 1 + Math.random() * 1.5; this.home = { x: this.pos.x, z: this.pos.z }; this._wt = null; this._idleT = 1 + Math.random() * 2;
  }
  applyStatus(name, dur) {
    if (!this.alive) return;
    if (name === 'slow') this.slowT = mx(this.slowT, dur);
    else if (name === 'stun') this.stunT = mx(this.stunT, dur * (this.def.stunResist || 1));
    else if (name === 'burn') this.burnT = mx(this.burnT, dur);
  }
  _die() {
    this.alive = false; this.deathT = 0; this.nextFx = 0; this.hideTel(); this.k = 0;
    if (this.decoys) for (const d of this.decoys) { d.on = false; d.g.visible = false; }
    if (this.shM) this.shM.g.visible = false;
    if (this.M) this.M.glow.color.setHex(0x222222);
    const c = this._ctx;
    this.stage = 6;
    if (c) {
      const big = this.boss ? 3 : this.radius > 2.2 ? 2 : 1;
      if (this.def.spore) { // mutant burst: spore cloud + flesh chunks, no fireball
        fx(c, 'explosion', this.pos.x, this.pos.z, { radius: this.radius * 1.7, color: this.def.spore, y: this.hgt * 0.4 });
        sporeBurst(c, this, 7 + big * 4, this.radius * 1.6);
        fx(c, 'ring', this.pos.x, this.pos.z, { radius: this.radius * (2 + big * 1.5), life: 0.6, color: this.def.spore2 });
      } else {
      fx(c, 'explosion', this.pos.x, this.pos.z, { radius: this.radius * 2.2, color: this.def.glow, y: this.hgt * 0.4 });
      fx(c, 'debris', this.pos.x, this.pos.z, { count: [6, 13, 30][big - 1], scale: [0.7, 1.2, 2][big - 1], color: this.def.glow, y: this.hgt * 0.5 });
      fx(c, 'ring', this.pos.x, this.pos.z, { radius: this.radius * (2 + big * 1.5), life: 0.5, color: this.def.glow });
      }
      if (c.shake) c.shake(0.1 + big * 0.12);
      if (this.boss && c.slowMo) c.slowMo(0.25, 1.6); else if (big === 2 && c.slowMo) c.slowMo(0.5, 0.5);
    }
  }
  _shBreak() {
    const c = this._ctx, d = this.def; this.shBrk = 5.5; this.stunT = mx(this.stunT, 0.7);
    this.hideTel(); this.state = 0; this.cd = 2 + Math.random(); this.fade = 1; if (d.onBreak) d.onBreak(this);
    if (c) {
      fx(c, 'explosion', this.pos.x, this.pos.z, { radius: this.radius * 2.4, color: d.glow, y: this.hgt * 0.5 });
      fx(c, 'ring', this.pos.x, this.pos.z, { radius: this.radius * 4.5, life: 0.5, color: d.glow });
      fx(c, 'spark', this.pos.x, this.pos.z, { y: this.hgt * 0.5, color: d.glow, scale: 3 });
      if (c.shake) c.shake(0.15);
    }
  }
  _shVis(dt) {
    const s = this.shM; if (!s) return;
    if (this.shFl > 0) this.shFl = mx(0, this.shFl - dt * 4);
    const f = this.shield / this.maxShield, on = f > 0 && this.alive && this.fade > 0.35;
    s.g.visible = on;
    if (on) {
      const lo = f < 0.3 ? 0.55 + 0.45 * sin(this.t * 34) : 1;
      s.g.rotation.y += dt * 0.7; s.g.rotation.x = sin(this.t * 0.9) * 0.1;
      s.mf.opacity = (0.06 + 0.09 * f + 0.45 * this.shFl) * lo; s.mw.opacity = (0.16 + 0.22 * f + 0.6 * this.shFl) * lo;
      s.mw.color.copy(s.col).lerp(WHITE, this.shFl); s.mf.color.copy(s.mw.color);
    } else if (this.shBrk > 0 && this.alive) {
      this.k = mx(this.k, 0.45 + 0.4 * sin(this.t * 18));
      if (this._ctx && Math.random() < dt * 9) fx(this._ctx, 'spark', this.pos.x + (Math.random() - 0.5) * this.radius * 2, this.pos.z + (Math.random() - 0.5) * this.radius * 2, { y: this.hgt * (0.3 + 0.6 * Math.random()), color: this.def.glow });
    }
  }
  _rmDoor() { if (this._door) { if (this._door.parent) this._door.parent.remove(this._door); this._door = null; } }
  dispose() { this._rmDoor(); for (const m of this.mats) m.dispose(); for (const s of this._rings) if (s) { s.mo.dispose(); s.mf.dispose(); } for (const s of this._lines) if (s) s.m.dispose(); }

  // ---- main update
  update(dt, ctx) {
    if (this._door) { this._doorT -= dt; if (this._doorT <= 0 || this.removeMe) this._rmDoor(); }
    if (this.removeMe) return;
    if (dt > 0.1) dt = 0.1;
    this._ctx = ctx; this._seen = ctx.time; this._wall = Date.now();
    this.t += dt; this.age += dt;
    if (!this.alive) { this._deathUpdate(dt, ctx); return; }
    if (!this._init) {
      this._init = true;
      if (!this.alerted && this._autoAl && ctx.player) {
        const dx = ctx.player.pos.x - this.pos.x, dz = ctx.player.pos.z - this.pos.z;
        if (dx * dx + dz * dz < 2025) this.alert(ctx.player.pos.x, ctx.player.pos.z);
      }
    }

    // timers
    if (this.flash > 0) this.flash = mx(0, this.flash - dt * 5);
    if (this.recoil > 0) this.recoil = mx(0, this.recoil - dt * 7);
    if (this.invuln > 0) this.invuln -= dt;
    let ts = 1;
    if (this.slowT > 0) { this.slowT -= dt; ts = 0.6; }
    if (this.burnT > 0) {
      this.burnT -= dt; this._burnAcc += dt;
      if (this._burnAcc >= 0.5) { this._burnAcc -= 0.5; this.takeDamage(4 + this.maxHp * 0.01, null); if (!this.alive) { this._deathUpdate(0, ctx); return; } }
    }
    if (this.maxShield > 0 && this.alive) {
      this.shHitT += dt;
      if (this.shBrk > 0) {
        this.shBrk -= dt;
        if (this.shBrk <= 0) { this.shield = this.maxShield * 0.35; this.shFl = 1; fx(ctx, 'ring', this.pos.x, this.pos.z, { radius: this.radius * 3, life: 0.4, color: this.def.glow }); }
      } else if (this.shield < this.maxShield && this.shHitT > 3.5) this.shield = mn(this.maxShield, this.shield + this.maxShield * 0.25 * dt);
    }
    const spawning = !this.ent && this.age < 0.7;
    const entActive = !!(this.ent && !this.ent.done) && this._entrance(dt, ctx);
    this.k = 0;
    { const f = this.hp / this.maxHp; this.stage = f > 0.83 ? 1 : (f > 0.66 ? 2 : (f > 0.5 ? 3 : (f > 0.33 ? 4 : 5))); this.spdMul = this.stage >= 5 ? 0.8 : (this.stage === 4 ? 0.9 : 1); }
    if (this.rage > 0) { this.rage -= dt; this.spdMul *= 1.3; this.k = mx(this.k, 0.3); if (!this.raged) { this.raged = true; this.dmgMul *= 1.25; } }
    else if (this.raged) { this.raged = false; this.dmgMul /= 1.25; }
    if (!spawning && !entActive) {
      if (this.stunT > 0) {
        this.stunT -= dt; this.k = 0.5 + 0.5 * sin(this.t * 40); // flicker
      } else {
        this._target(dt, ctx);
        this._brain(dt * ts, ctx);
      }
    }
    // post-move: separation, walls, bounds
    this._post(dt, ctx);
    // visuals
    this._visuals(dt, spawning);
    if (!spawning && this.stage >= 2) this._damageFx(dt, ctx);
  }


  // ---- ambush entrances: drop / rise / burst / cloak / door. Returns true while the entrance is still running.
  _entrance(dt, ctx) {
    const n = this.ent; n.t += dt; const t = n.t, px = this.pos.x, pz = this.pos.z, rd = this.radius;
    this._eVis = true; this._eY = 0; this._eSk = 1;
    const done = () => { n.done = true; this._eVis = true; this._eY = 0; this._eSk = 1; this.hideRing(7); };
    switch (n.type) {
      case 'drop': { // falls through the ceiling, takes a little damage, recovers
        const fall = 0.55, rec = 1.5;
        if (t < fall) {
          const u = t / fall; this.invuln = 0.1; this._eY = (1 - u * u) * 34;
          this.showRing(7, px, pz, rd * 2.4, u, 0xff3030);
          if (!n.hole) { n.hole = true; fx(ctx, 'smoke', px, pz, { y: 14, scale: 2, radius: 2, color: 0x444444 }); fx(ctx, 'spark', px, pz, { y: 12, color: 0xffa060 }); }
        } else {
          if (!n.hit) {
            n.hit = true; this.hideRing(7); this.hp = mx(1, this.hp - this.maxHp * 0.08); this.flash = 1;
            fx(ctx, 'explosion', px, pz, { radius: rd * 1.8, color: 0x998877, y: 0.6 });
            for (let i = 0; i < 4; i++) fx(ctx, 'smoke', px + (R(ctx) - 0.5) * rd * 3, pz + (R(ctx) - 0.5) * rd * 3, { y: 0.5, scale: 1.6, radius: 1.6, color: 0x8a7a68 });
            if (ctx.shake) ctx.shake(0.35);
            if (ctx.player) { const dx = ctx.player.pos.x - px, dz = ctx.player.pos.z - pz; if (dx * dx + dz * dz < 36) ctx.player.takeDamage(12 * this.dmgMul, this); }
          }
          const u = clamp((t - fall) / rec, 0, 1); this._eSk = 0.82 + 0.18 * u; this.k = 0.4 + 0.3 * sin(t * 30) * (1 - u);
          if (t >= fall + rec) done();
        }
        break;
      }
      case 'rise': { // pushes up out of the floor
        const dur = 1.6, u = clamp(t / dur, 0, 1); this.invuln = 0.1;
        this._eY = -(this.hgt + 1) * (1 - u * u);
        n.fx = (n.fx || 0) - dt;
        if (n.fx <= 0) { n.fx = 0.12; fx(ctx, 'spark', px + (R(ctx) - 0.5) * rd * 2, pz + (R(ctx) - 0.5) * rd * 2, { y: 0.3, color: 0xffc060 }); fx(ctx, 'smoke', px, pz, { y: 0.4, scale: 1.2, radius: 1.2, color: 0x6a6258 }); }
        if (ctx.shake && t < 0.2) ctx.shake(0.12);
        if (t >= dur) { fx(ctx, 'explosion', px, pz, { radius: rd * 1.2, color: 0xaa9070, y: 0.4 }); done(); }
        break;
      }
      case 'burst': { // pops out of a crate
        if (!this._crate && this.mesh.parent) {
          const c = new THREE.Mesh(new THREE.BoxGeometry(rd * 3, rd * 3, rd * 3), new THREE.MeshLambertMaterial({ color: 0x7a6440 })); c.position.y = rd * 1.5; this.mesh.add(c); this._crate = c;
        }
        this.invuln = 0.1;
        if (t < 0.9) { this._eVis = false; if (this._crate) { this._crate.position.x = (R(ctx) - 0.5) * 0.25 * (t + 0.3); this._crate.position.z = (R(ctx) - 0.5) * 0.25 * (t + 0.3); this._crate.rotation.y = (R(ctx) - 0.5) * 0.1; } }
        else {
          if (this._crate) { this.mesh.remove(this._crate); this._crate.geometry.dispose(); this._crate.material.dispose(); this._crate = null;
            fx(ctx, 'explosion', px, pz, { radius: rd * 2.2, color: 0xa07840, y: 1.2 }); fx(ctx, 'spark', px, pz, { y: 1.5, color: 0xc09050, count: 14 }); if (ctx.shake) ctx.shake(0.25);
            if (ctx.damageArea) { /* crate shards only */ } }
          this._eSk = 0.9 + 0.1 * clamp((t - 0.9) / 0.3, 0, 1);
          if (t >= 1.2) done();
        }
        break;
      }
      case 'cloak': { // decloaks with a shimmer
        this.invuln = 0.1;
        if (t < 0.5) this._eVis = false;
        else if (t < 1.1) this._eVis = sin(t * 55) > -0.2;
        if (t >= 0.5 && !n.sp) { n.sp = true; fx(ctx, 'spark', px, pz, { y: this.hgt * 0.5, color: 0x80e0ff, count: 12 }); fx(ctx, 'steam', px, pz, { count: 3 }); }
        if (t >= 1.1) done();
        break;
      }
      case 'door': { // a door in a wall pops open and it steps out
        if (!this._door && this.mesh.parent) {
          const g = new THREE.Group(), tp = ctx.player, a = tp ? Math.atan2(tp.pos.x - px, tp.pos.z - pz) : 0;
          const wd = rd * 2.8 + 2, ht = this.hgt + 2;
          const frame = new THREE.MeshLambertMaterial({ color: 0x3a3d44 }), glow = new THREE.MeshBasicMaterial({ color: 0xffa030 }), panelM = new THREE.MeshLambertMaterial({ color: 0x1a1c20 });
          const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
          box(1, ht + 1, 2, frame, -wd / 2 - 0.5, (ht + 1) / 2, 0); box(1, ht + 1, 2, frame, wd / 2 + 0.5, (ht + 1) / 2, 0); box(wd + 2, 1, 2, frame, 0, ht + 0.5, 0);
          box(wd, 0.25, 0.3, glow, 0, ht - 0.2, 0.9);
          box(wd * 0.9, ht, 4, frame, 0, ht / 2, -2.4);  // back wall of the alcove
          this._doorPanel = box(wd, ht, 0.5, panelM, 0, ht / 2, 0.2);
          g.position.set(px - sin(a) * (rd * 1.6 + 1.5), 0, pz - cos(a) * (rd * 1.6 + 1.5)); g.rotation.y = a;
          this._doorH = ht; this._door = g; this._doorT = 1e9; this.mesh.parent.add(g);
          this.yaw = a; this.tyaw = a;
        }
        this.invuln = 0.1;
        const open = clamp((t - 0.4) / 0.6, 0, 1);
        if (this._doorPanel) this._doorPanel.position.y = this._doorH / 2 + open * this._doorH * 0.95;
        if (t < 0.4 && ctx.shake && !n.sh) { n.sh = true; ctx.shake(0.12); }
        if (t < 1.0) this._eVis = false; else { this._eSk = 0.95; }
        if (t >= 1.0 && !n.out) { n.out = true; fx(ctx, 'spark', px, pz, { y: 3, color: 0xffb040 }); }
        if (t >= 1.3) { done(); this._doorT = 3.5; }
        break;
      }
      case 'wall': { // a wall section blows out to reveal a closet / hall, and it charges out
        if (!this._door && this.mesh.parent) {
          const g = new THREE.Group(), a = this._eyaw !== undefined ? this._eyaw : 0;
          const wd = rd * 2.6 + 2.2, ht = this.hgt + 2.4;
          const dark = new THREE.MeshLambertMaterial({ color: 0x14161a }), wallM = new THREE.MeshLambertMaterial({ color: 0x5a6068 }), glow = new THREE.MeshBasicMaterial({ color: 0xff6a30 });
          const box = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
          box(wd, ht, 5, dark, 0, ht / 2, -3.0); box(0.6, ht, 5, wallM, -wd / 2 - 0.3, ht / 2, -2.8); box(0.6, ht, 5, wallM, wd / 2 + 0.3, ht / 2, -2.8); box(wd + 1.2, 0.8, 5, wallM, 0, ht + 0.4, -2.8);
          box(wd * 0.8, 0.2, 0.2, glow, 0, ht - 0.4, -1.0);
          this._doorPanel = box(wd, ht, 0.9, wallM, 0, ht / 2, 0);   // the wall slab that is about to blow
          g.position.set(px - sin(a) * (rd * 1.4 + 1.8), 0, pz - cos(a) * (rd * 1.4 + 1.8)); g.rotation.y = a;
          this._door = g; this._doorT = 1e9; this.mesh.parent.add(g); this.yaw = a; this.tyaw = a;
        }
        this.invuln = 0.1;
        if (t < 0.45) { this._eVis = false; if (ctx.shake && !n.sh0) { n.sh0 = true; ctx.shake(0.1); } if (R(ctx) < dt * 14) fx(ctx, 'spark', px - sin(this.yaw) * 2, pz - cos(this.yaw) * 2, { y: 1 + R(ctx) * 2, color: 0xffc080 }); }
        if (t >= 0.45 && !n.bang) {
          n.bang = true; if (this._doorPanel) this._doorPanel.visible = false;
          const bx = px - sin(this.yaw) * 2, bz = pz - cos(this.yaw) * 2;
          fx(ctx, 'explosion', bx, bz, { radius: 3.2, color: 0xb0a090, y: 1.5 }); fx(ctx, 'smoke', bx, bz, { y: 1.5, scale: 2.5, radius: 2 }); fx(ctx, 'spark', bx, bz, { y: 1.5, color: 0xffd090, count: 18 });
          if (ctx.shake) ctx.shake(0.35);
        }
        if (t >= 0.5) this._eVis = true;
        if (t >= 0.9) { done(); this._doorT = 6; }
        break;
      }
      default: done();
    }
    return !n.done;
  }

  // ---- damage stage effects (smoke -> sparks -> heavy smoke -> fire); only when on screen
  _damageFx(dt, ctx) {
    if (!ctx.spawnFx || !this.alive || this.removeMe || !this.mesh.visible) return;
    const st = this.stage, S = this.fxSz, rate = this.fxRate, rad = this.radius * 0.9, h = this.hgt;
    const px = this.pos.x, pz = this.pos.z;
    if (st <= 3 || st === 4) {
      this._fxA -= dt;
      if (this._fxA <= 0) {
        if (st === 2) { this._fxA = 0.45 / rate; this._puff(ctx, 1 * S, 0x555555, rad, h); }
        else if (st === 3) { this._fxA = (0.35 + R(ctx) * 0.25) / rate; this._spark(ctx, rad, h); if (R(ctx) < 0.4) this._puff(ctx, 1 * S, 0x555555, rad, h); }
        else { this._fxA = 0.2 / rate; this._puff(ctx, 2 * S, 0x2a2a2a, rad, h); }
      }
      if (st === 4) { this._fxB -= dt; if (this._fxB <= 0) { this._fxB = (0.5 + R(ctx) * 0.4) / rate; this._spark(ctx, rad, h); } }
    } else {
      this._fxA -= dt; this._fxB -= dt;
      if (this._fxA <= 0) {
        this._fxA = 0.12 / rate;
        fx(ctx, 'fire', px + (R(ctx) - 0.5) * 2 * rad, pz + (R(ctx) - 0.5) * 2 * rad, { y: h * (0.15 + 0.85 * R(ctx)), scale: S, radius: S, color: R(ctx) < 0.5 ? 0xff6a20 : 0xffb030 });
      }
      if (this._fxB <= 0) { this._fxB = 0.22 / rate; this._puff(ctx, 2 * S, 0x1c1c1c, rad, h); }
      this._fxC -= dt;
      if (this._fxC <= 0) { this._fxC = 0.45 / rate; this._spark(ctx, rad, h); }
    }
  }
  _puff(ctx, scale, color, rad, h) {
    fx(ctx, 'smoke', this.pos.x + (R(ctx) - 0.5) * 2 * rad, this.pos.z + (R(ctx) - 0.5) * 2 * rad, { y: h * (0.2 + 0.8 * R(ctx)), scale, radius: scale, color });
  }
  _spark(ctx, rad, h) {
    fx(ctx, 'spark', this.pos.x + (R(ctx) - 0.5) * 2 * rad, this.pos.z + (R(ctx) - 0.5) * 2 * rad, { y: h * (0.2 + 0.8 * R(ctx)), scale: this.fxSz, color: 0xffd060 });
  }

  _target(dt, ctx) {
    this._rt -= dt;
    let t = this.tgt;
    const inv = 144;
    if (this._rt <= 0 || !t || !t.alive || (t.invisible && this._d2(t) > inv)) {
      if (!(this.sees && t && t.alive && !this.boss)) {
        this._rt = 0.35; t = null;
        const L = targetsOf(ctx); let bd = 1e9;
        for (let i = 0; i < L.length; i++) {
          const a = L[i]; if (!a || !a.alive) continue;
          const d2 = this._d2(a);
          if (a.invisible && d2 > inv) continue;
          if (d2 < bd) { bd = d2; t = a; }
        }
        this.tgt = t;
      } else this._rt = 0.35;
    }
    if (this.boss) { this._targetBoss(dt, ctx, t); return; }
    // perception tick
    this._lt2 -= dt;
    if (this._lt2 <= 0) { this._lt2 = 0.17 + Math.random() * 0.05; this._perceive(ctx); }
    if (!this.sees) this.loseT += dt;
    t = this.tgt;
    let px, pz;
    if (this.sees && t && t.alive) { px = t.pos.x; pz = t.pos.z; }
    else if (this.alerted && this.lastKnown) { px = this.lastKnown.x; pz = this.lastKnown.z; }
    else { this.td = 99; this.tvx = 0; this.tvz = 0; this._lt = null; return; }
    const dx = px - this.pos.x, dz = pz - this.pos.z;
    const d = sqrt(dx * dx + dz * dz) || 0.001;
    this.td = d; this.tnx = dx / d; this.tnz = dz / d; this.tyaw = atan2(dx, dz);
    if (this.sees && t && t === this._lt && dt > 0) {
      const k = mn(1, dt * 6);
      this.tvx += ((t.pos.x - this._lpx) / dt - this.tvx) * k; this.tvz += ((t.pos.z - this._lpz) / dt - this.tvz) * k;
    } else { this.tvx = 0; this.tvz = 0; }
    if (this.sees && t) { this._lt = t; this._lpx = t.pos.x; this._lpz = t.pos.z; } else this._lt = null;
  }
  _targetBoss(dt, ctx, t) {
    if (!t) { this.td = 99; return; }
    const dx = t.pos.x - this.pos.x, dz = t.pos.z - this.pos.z;
    const d = sqrt(dx * dx + dz * dz) || 0.001;
    this.td = d; this.tnx = dx / d; this.tnz = dz / d; this.tyaw = atan2(dx, dz);
    if (t === this._lt && dt > 0) {
      const k = mn(1, dt * 6);
      this.tvx += ((t.pos.x - this._lpx) / dt - this.tvx) * k; this.tvz += ((t.pos.z - this._lpz) / dt - this.tvz) * k;
    } else { this.tvx = 0; this.tvz = 0; }
    this._lt = t; this._lpx = t.pos.x; this._lpz = t.pos.z;
    this._lt2 -= dt;
    if (this._lt2 <= 0) {
      this._lt2 = 0.18;
      const dg = ctx.dungeon;
      this.los = dg && dg.los ? dg.los(this.pos.x, this.pos.z, t.pos.x, t.pos.z) : true;
    }
  }
  _perceive(ctx) {
    const dg = ctx.dungeon, L = targetsOf(ctx);
    let best = null, bd = 1e9;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a || !a.alive) continue;
      let rg = a.invisible ? 12 : 40; if (a.scrRange && a.scrRange < rg) rg = a.scrRange;   // scrambler device shrinks the range enemies can pick you up at
      const d2 = this._d2(a);
      if (d2 > rg * rg || d2 >= bd) continue;
      if (dg && dg.los && !dg.los(this.pos.x, this.pos.z, a.pos.x, a.pos.z)) continue;
      bd = d2; best = a;
    }
    if (best) {
      this.sees = true; this.tgt = best; this.loseT = 0;
      const was = this.alerted;
      if (!this.lastKnown) this.lastKnown = { x: best.pos.x, z: best.pos.z }; else { this.lastKnown.x = best.pos.x; this.lastKnown.z = best.pos.z; }
      if (!was) { this.alerted = true; this.searchT = 0; this.huntT = 0; }
      this._share(ctx, best.pos.x, best.pos.z);
    } else {
      this.sees = false;
      const pl = ctx.player;
      if (!this.alerted && ctx.noiseAt && pl && pl.alive && !pl.scrNoise && ctx.noiseAt(this.pos.x, this.pos.z)) this.alert(pl.pos.x, pl.pos.z);
      // scrambler (epic/legendary): the enemy's tracking of you decays once it has lost sight
      if (this.alerted && !this.boss && pl && pl.scrShed) { this._lostT = (this._lostT || 0) + 0.18; if (this._lostT >= pl.scrShed) { this._lostT = 0; this._calm(); } }
    }
    if (best) this._lostT = 0;
    // fire gate: clear sight line AND shots not stopped by cover; brief suppressive fire at lastKnown
    this.los = false;
    if (this.alerted && (this.sees || this.loseT < 1) && (this.sees ? this.tgt : this.lastKnown)) {
      const P = this.sees ? this.tgt.pos : this.lastKnown;
      let ok = true;
      if (!this.sees && dg && dg.los) ok = dg.los(this.pos.x, this.pos.z, P.x, P.z);
      if (ok && dg && dg.shotBlock) { const o = dg.shotBlock(this.pos.x, this.pos.z, P.x, P.z, this._sb) || this._sb; ok = o.mult > 0.5; }
      this.los = ok;
    }
  }
  // behaviour selection: idle (unalerted) / fight (def.think) / hunt (go to lastKnown, search, give up)
  _brain(dt, ctx) {
    if (this.boss) { this.def.think(this, dt, ctx); return; }
    if (!this.alerted) { this._idle(dt, ctx); return; }
    if (this.tgt && (this.sees || this.loseT < 1 || this.state !== 0) && (this.sees || this.lastKnown)) { this.def.think(this, dt, ctx); return; }
    if (this.state !== 0) { this.state = 0; this.hideTel(); }
    this._hunt(dt, ctx);
  }
  _hunt(dt, ctx) {
    if (this.shells) updateShells(this, dt, ctx);
    const lk = this.lastKnown;
    if (!lk) { this._calm(); return; }
    this.huntT += dt;
    const dx = lk.x - this.pos.x, dz = lk.z - this.pos.z, d = sqrt(dx * dx + dz * dz);
    if (this.def.static) {
      this.tyaw = atan2(dx, dz); this.yaw = turnToward(this.yaw, this.tyaw, 1.2 * dt);
      if (this.loseT > 6) this._calm();
      return;
    }
    if (d < 3.5 + this.radius * 0.5) {
      this.searchT += dt; this.yaw += dt * 0.9 * this.dir * (0.6 + 0.4 * sin(this.t * 1.7));
      if (this.searchT > 4) this._calm();
    } else {
      const dg = ctx.dungeon;
      this._wpT -= dt;
      let wx = this._wp.x, wz = this._wp.z;
      const wd2 = (wx - this.pos.x) * (wx - this.pos.x) + (wz - this.pos.z) * (wz - this.pos.z);
      if (this._wpT <= 0 || wd2 < 4) {
        this._wpT = 0.2;
        if (dg && dg.nextWaypoint) {
          const r = dg.nextWaypoint(this.pos.x, this.pos.z, lk.x, lk.z, this._wp) || this._wp;
          this._wp.x = r.x; this._wp.z = r.z;
        } else { this._wp.x = lk.x; this._wp.z = lk.z; }
        wx = this._wp.x; wz = this._wp.z;
      }
      const sx = wx - this.pos.x, sz = wz - this.pos.z;
      if (sx * sx + sz * sz > 1e-4) { this.tyaw = atan2(sx, sz); this.move(sx, sz, this.def.speed * 0.95, dt); this.face(5, dt); }
    }
    if (this.huntT > 40) this._calm();
  }
  _idle(dt, ctx) {
    if (this.shells) updateShells(this, dt, ctx);
    if (this.def.static) { this.yaw += dt * 0.25 * this.dir; return; }
    this._idleT -= dt;
    const h = this.home;
    if (this.bumped) this._wt = null;
    if (this._idleT <= 0) {
      if (R(ctx) < 0.35) { this._wt = null; this._idleT = 1.5 + R(ctx) * 2.5; }
      else { const a = R(ctx) * TAU, r = 2 + R(ctx) * 7; this._wt = { x: h.x + sin(a) * r, z: h.z + cos(a) * r }; this._idleT = 3 + R(ctx) * 3; }
    }
    if (this._wt) {
      const dx = this._wt.x - this.pos.x, dz = this._wt.z - this.pos.z, d = sqrt(dx * dx + dz * dz);
      if (d < 1.2) { this._wt = null; this._idleT = mn(this._idleT, 1 + R(ctx)); }
      else { this.tyaw = atan2(dx, dz); this.move(dx, dz, this.def.speed * 0.3, dt); this.face(3, dt); }
    } else this.yaw += sin(this.t * 0.7 + this.seed) * 0.4 * dt;
  }
  _d2(a) { const dx = a.pos.x - this.pos.x, dz = a.pos.z - this.pos.z; return dx * dx + dz * dz; }

  _post(dt, ctx) {
    const p = this.pos, def = this.def;
    if (!def.static) {
      // separation
      for (let i = 0; i < LIVE.length; i++) {
        const o = LIVE[i];
        if (o === this || !o.alive || o._seen < ctx.time - 0.3 || o.removeMe) continue;
        const dx = p.x - o.pos.x, dz = p.z - o.pos.z, rr = this.radius + o.radius;
        const d2 = dx * dx + dz * dz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const d = sqrt(d2), push = (rr - d) * 0.5 * (o.radius / rr) * mn(1, dt * 12 + 0.2);
          p.x += dx / d * push; p.z += dz / d * push;
        }
      }
    }
    const dg = ctx.dungeon;
    if (dg) {
      dg.collide(p, this.radius);
      const b = dg.bounds;
      if (b) { p.x = clamp(p.x, b.minX + this.radius, b.maxX - this.radius); p.z = clamp(p.z, b.minZ + this.radius, b.maxZ - this.radius); }
    }
    // stuck detection
    const mvx = p.x - this._lx, mvz = p.z - this._lz; this._lx = p.x; this._lz = p.z;
    const got = sqrt(mvx * mvx + mvz * mvz);
    this.bumped = this._want > 0.05 && got < this._want * 0.4;
    this._chkW += this._want; this._chkG += got; this._chkT += dt;
    if (dt > 0) this.mv += (clamp(got / (dt * (def.speed || 1)), 0, 1.3) - this.mv) * mn(1, dt * 8);
    this._want = 0;
    if (this.unstick > 0) this.unstick -= dt;
    if (this._chkT > 0.5) {
      if (this._chkW > 0.8 && this._chkG < this._chkW * 0.3 && this.unstick <= 0 && this.state !== 2) { this.unstick = 0.8; this.wig = (Math.random() < 0.5 ? -1 : 1) * (1.0 + Math.random() * 0.8); }
      this._chkT = 0; this._chkW = 0; this._chkG = 0;
    }
  }

  _visuals(dt, spawning) {
    const def = this.def, M = this.M;
    // stage 4+: jerky shudder
    if (this.stage >= 4 && !spawning) {
      this._jT -= dt;
      if (this._jT <= 0) { this._jT = 0.05 + Math.random() * 0.12; const a = this.stage >= 5 ? 0.09 : 0.04; this._jx = (Math.random() - 0.5) * a; this._jz = (Math.random() - 0.5) * a; }
    }
    this.mesh.position.set(this.pos.x + this._jx, 0, this.pos.z + this._jz);
    if (!def.fixedBody) this.body.rotation.y = this.yaw;
    this.ph += dt * (3 + this.mv * 7);
    this.by = def.hover ? def.hover + sin(this.t * 3 + this.seed) * 0.25 : 0;
    let sk = 1, rise = 0;
    sk = this._eSk;
    if (spawning) { sk = 0.4 + 0.6 * (this.age / 0.7); rise = (1 - this.age / 0.7) * (def.hover ? 0 : def.rise); }
    this.body.scale.setScalar(def.scale * sk * (1 + 0.05 * this.flash));
    this.body.position.y = this.by - rise + this._eY;
    this.body.visible = this._eVis;
    def.anim(this, dt);
    if (this.maxShield > 0) this._shVis(dt);
    // flash + glow
    if (this.flash > 0) {
      const f = this.flash * 0.7; M.body.emissive.setRGB(f, f, f); M.dark.emissive.setRGB(f, f, f); this._flashOn = true;
    } else if (this._flashOn) { M.body.emissive.setRGB(0, 0, 0); M.dark.emissive.setRGB(0, 0, 0); this._flashOn = false; }
    if (this.k > 0 || this._lastK > 0) { M.glow.color.copy(this.glowIdle).lerp(WHITE, this.k); }
    this._lastK = this.k;
    // damage tint / glow flicker (stage 3+)
    if (this.stage >= 3) {
      if (this.flash <= 0) {
        const st = this.stage;
        if (st >= 5) { const f = 0.5 + 0.5 * sin(this.t * 14 + this.seed); M.body.emissive.setRGB(0.32 + 0.12 * f, 0.09 + 0.05 * f, 0.0); M.dark.emissive.setRGB(0.22 + 0.1 * f, 0.05, 0.0); this._tint = true; }
        else if (Math.random() < 0.08) { M.body.emissive.setRGB(0.3, 0.26, 0.1); M.dark.emissive.setRGB(0.2, 0.17, 0.06); this._tint = true; }
        else if (this._tint) { M.body.emissive.setRGB(0, 0, 0); M.dark.emissive.setRGB(0, 0, 0); this._tint = false; }
      }
      if (Math.random() < (this.stage >= 4 ? 0.14 : 0.07)) { M.glow.color.copy(this.glowIdle).lerp(WHITE, 0.7); this._gOn = true; }
      else if (this._gOn) { this._gOn = false; M.glow.color.copy(this.glowIdle).lerp(WHITE, this.k); }
    }
    this._syncTel();
  }
  _syncTel() {
    const r = this._rings;
    for (let i = 0; i < r.length; i++) { const s = r[i]; if (s && s.on) s.g.position.set(s.wx - this.pos.x, 0.12, s.wz - this.pos.z); }
  }

  _deathUpdate(dt, ctx) {
    const def = this.def, b = this.body, M = this.M;
    this.deathT += dt; const t = this.deathT, dur = def.deathDur;
    this.mesh.position.set(this.pos.x, 0, this.pos.z);
    if (this.flash > 0) { this.flash = mx(0, this.flash - dt * 4); const f = this.flash * 0.7; M.body.emissive.setRGB(f, f, f); M.dark.emissive.setRGB(f, f, f); }
    const u = clamp(t / dur, 0, 1);
    if (def.death === 'fall') {
      this.fy -= dt * 14 * (t + 0.2); b.position.y = mx(0, this.by + this.fy);
      b.rotation.z += dt * 9; b.rotation.x += dt * 5;
      if (b.position.y <= 0.01 && !this._boom) { this._boom = true; fx(ctx, 'explosion', this.pos.x, this.pos.z, { radius: 2.2, color: def.glow, y: 0.5 }); this.deathT = dur * 0.8; }
    } else if (def.death === 'collapse') {
      b.rotation.x = -mn(t * 2.4, 1.2) * (this.dir); b.position.y = -u * u * 1.0;
      if (u > 0.7) b.scale.setScalar(def.scale * (1 - (u - 0.7) / 0.3 * 0.9));
      this.nextFx -= dt;
      if (this.nextFx <= 0) { this.nextFx = 0.3; fx(ctx, 'spark', this.pos.x + (R(ctx) - 0.5) * 2, this.pos.z + (R(ctx) - 0.5) * 2, { color: def.glow, y: 1.5 }); }
      if (!this._boom && u > 0.4) { this._boom = true; fx(ctx, 'explosion', this.pos.x, this.pos.z, { radius: this.radius * 1.6, color: def.glow, y: 1.2 }); }
    } else { // 'blow': shaking with chain explosions, then big one
      b.position.x = (R(ctx) - 0.5) * 0.4 * (1 - u); b.position.z = (R(ctx) - 0.5) * 0.4 * (1 - u);
      b.rotation.z = sin(t * 30) * 0.05 * (1 - u); b.position.y = -u * u * 1.5;
      this.nextFx -= dt;
      if (this.nextFx <= 0) {
        this.nextFx = this.boss ? 0.16 : 0.22; const a = R(ctx) * TAU, rr = R(ctx) * this.radius;
        fx(ctx, 'explosion', this.pos.x + sin(a) * rr, this.pos.z + cos(a) * rr, { radius: 1.6 + R(ctx) * 1.5, color: def.glow, y: 1 + R(ctx) * 3 });
        if (ctx.shake) ctx.shake(this.boss ? 0.5 : 0.25);
      }
      if (u > 0.75) b.scale.setScalar(def.scale * mx(0.05, 1 - (u - 0.75) / 0.25));
    }
    if (t >= dur) {
      if (def.spore) sporeBurst(ctx, this, 6, this.radius * 1.4);
      fx(ctx, 'explosion', this.pos.x, this.pos.z, { radius: this.radius * (this.boss ? 4 : 2), color: def.spore || def.glow, y: 1.5 });
      if (this.boss && ctx.shake) ctx.shake(1.2);
      this.removeMe = true; this.mesh.visible = false; this.dispose();
    }
  }
}

// ======================================================================= DEFS (build / think / anim)
const DEFS = {};

// ------------------------------------------------------------------ DRONE
DEFS.drone = {
  hp: 25, radius: 0.8, speed: 10, scale: 1, flying: true, hover: 3.2, rise: 0, muzzle: 1, muzzleY: 3, glow: 0xff4040,
  death: 'fall', deathDur: 1.2,
  build(e) {
    const M = mats(e, 0x9a3a3a, 0x3a2a2e, 0xff4040), b = e.body, p = e.parts;
    const core = part(b, gSph(0.7, 1), M.body); core.scale.y = 0.75;
    part(b, gSph(0.3, 0), M.glow, 0, 0, 0.55);
    part(b, gBox(2.0, 0.12, 0.2), M.dark, 0, 0.3, 0);
    p.rotL = part(b, gCyl(0.6, 0.6, 0.05, 8), M.dark, -1.0, 0.4, 0);
    p.rotR = part(b, gCyl(0.6, 0.6, 0.05, 8), M.dark, 1.0, 0.4, 0);
    part(b, gBox(0.1, 0.5, 0.9), M.body, 0, 0.2, -0.7);
    e.orbitR = 8 + Math.random() * 5; e.flipT = 2 + Math.random() * 3;
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.8; return; }
    const sp = e.def.speed;
    switch (e.state) {
      case 0: {
        const rad = clamp((e.td - e.orbitR) * 0.6, -1, 1) + sin(e.t * 2 + e.seed) * 0.3;
        e.move(e.tnx * rad - e.tnz * e.dir * 0.9, e.tnz * rad + e.tnx * e.dir * 0.9, sp, dt);
        e.face(8, dt);
        e.flipT -= dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 3; }
        e.cd -= dt;
        if (e.cd <= 0 && e.los) {
          if (R(ctx) < 0.3 && e.td < 18) { e.state = 2; e.st = 0.7; } else { e.state = 1; e.st = 0.5; }
        }
        break;
      }
      case 1: // aim + shoot
        e.st -= dt; e.k = 1 - e.st / 0.5; e.face(10, dt);
        e.move(-e.tnz * e.dir, e.tnx * e.dir, sp * 0.3, dt);
        if (e.st <= 0) {
          const spread = (R(ctx) - 0.5) * 0.1;
          fire(e, ctx, e.yaw + spread, 17, 6, O_DRONE);
          e.cd = 1.8 + R(ctx) * 1.3; e.state = 0;
        }
        break;
      case 2: // dive windup
        e.st -= dt; e.k = 1 - e.st / 0.7; e.face(12, dt);
        e.showLine(0, e.yaw, 12, 0.9, e.k, 0xff3030);
        if (e.st <= 0) { e.state = 3; e.st = 0.55; e.dvx = e.tnx; e.dvz = e.tnz; e.hitL.length = 0; e.hideLine(0); }
        else { e.move(-e.tnx, -e.tnz, sp * 0.4, dt); }
        break;
      case 3:
        e.st -= dt; e.k = 0.6; e.move(e.dvx, e.dvz, 22, dt);
        if (contact(e, ctx, 9, 0.3)) { fx(ctx, 'spark', e.pos.x, e.pos.z, { color: 0xff4040, y: 3 }); e.st = 0; }
        if (e.st <= 0) { e.state = 0; e.cd = 2 + R(ctx) * 1.5; e.dir = -e.dir; }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, sp = 30 + (e.state === 3 ? 20 : 0);
    p.rotL.rotation.y += dt * sp; p.rotR.rotation.y -= dt * sp;
    e.body.rotation.z = sin(e.t * 2 + e.seed) * 0.08 + (e.state === 3 ? 0 : -e.dir * e.mv * 0.25);
    e.body.rotation.x = e.state === 3 ? 0.5 : 0;
  },
};

// ------------------------------------------------------------------ TROOPER
DEFS.trooper = {
  hp: 60, radius: 1.1, speed: 5, scale: 1, rise: 3, muzzle: 1.8, muzzleY: 2.6, glow: 0xffa030, death: 'collapse', deathDur: 1.1,
  build(e) {
    const M = mats(e, 0x8a5a44, 0x2e2a2c, 0xffa030), b = e.body, p = e.parts;
    p.legL = pivot(b, -0.5, 1.5, 0); p.legR = pivot(b, 0.5, 1.5, 0);
    part(p.legL, gBox(0.45, 1.5, 0.5), M.dark, 0, -0.75, 0); part(p.legR, gBox(0.45, 1.5, 0.5), M.dark, 0, -0.75, 0);
    part(p.legL, gBox(0.55, 0.25, 0.8), M.body, 0, -1.45, 0.1); part(p.legR, gBox(0.55, 0.25, 0.8), M.body, 0, -1.45, 0.1);
    p.torso = pivot(b, 0, 2.3, 0);
    part(p.torso, gBox(1.5, 1.2, 1.0), M.body);
    part(p.torso, gBox(0.9, 0.7, 0.2), M.dark, 0, 0.1, -0.55);
    part(p.torso, gBox(0.65, 0.5, 0.65), M.dark, 0, 0.95, 0.05);
    part(p.torso, gBox(0.5, 0.14, 0.1), M.glow, 0, 0.98, 0.4);
    for (const s of [-1, 1]) part(p.torso, gBox(0.05, 0.55, 0.07), M.dark, s * 0.18, 1.45, 0.3).rotation.z = -s * 0.45;
    part(p.torso, gBox(0.85, 0.2, 1.1), M.body, -1.0, 0.65, 0); part(p.torso, gBox(1.2, 0.12, 0.7), M.dark, 0, -0.65, 0.05);
    part(p.torso, gBox(0.5, 0.9, 0.8), M.body, -1.0, 0.1, 0);
    p.gun = pivot(p.torso, 1.0, 0.1, 0.3);
    part(p.gun, gBox(0.45, 0.55, 1.0), M.dark, 0, 0, 0);
    barrel(p.gun, M.dark, 0.13, 1.3, 0, 0.05, 0.4);
    part(p.gun, gBox(0.2, 0.2, 0.2), M.glow, 0, 0.05, 1.75);
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.5; return; }
    switch (e.state) {
      case 0: {
        let fwd = 0;
        if (e.td > 17 || !e.los) fwd = 1; else if (e.td < 10) fwd = -1;
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 1.5; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.5, e.tnz * fwd + e.tnx * e.dir * 0.5, e.def.speed, dt);
        e.face(5, dt);
        e.cd -= dt;
        if (e.cd <= 0 && e.los && e.td < 26) { e.state = 1; e.st = 0.5; }
        break;
      }
      case 1: // aiming (stand still, glow ramps)
        e.st -= dt; e.k = 1 - e.st / 0.5; e.face(4, dt);
        if (e.st <= 0) { e.state = 2; e.st = 0; e.tick = 0; e.n = 0; }
        break;
      case 2: // 3 shot burst
        e.face(1.5, dt); e.k = 0.5; e.tick -= dt;
        if (e.tick <= 0) {
          e.tick = 0.17; e.n++;
          fire(e, ctx, e.yaw + (R(ctx) - 0.5) * 0.12, 20, 7, O_BULLET);
          if (e.n >= 3) { e.state = 0; e.cd = 1.3 + R(ctx) * 0.9; }
        }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph) * 0.8 * e.mv;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 2.3 + abs(sin(e.ph)) * 0.1 * e.mv;
    p.torso.rotation.x = e.state === 1 ? -0.08 : 0;
    p.gun.position.z = 0.3 - e.recoil * 0.25;
    p.gun.rotation.x = e.state === 1 ? -0.12 * (e.k) : 0;
  },
};

// ------------------------------------------------------------------ TURRET
DEFS.turret = {
  hp: 90, radius: 1.2, speed: 1, scale: 1, rise: 2.5, static: true, fixedBody: true, muzzle: 2.4, muzzleY: 2.4, glow: 0xff3030,
  death: 'blow', deathDur: 0.7,
  build(e) {
    const M = mats(e, 0x6c7078, 0x2a2c32, 0xff3030), b = e.body, p = e.parts;
    part(b, gCyl(1.4, 1.6, 0.7, 8), M.dark, 0, 0.35, 0);
    part(b, gCyl(0.7, 0.9, 1.0, 8), M.body, 0, 1.1, 0);
    p.head = pivot(b, 0, 1.9, 0);
    part(p.head, gBox(1.5, 1.0, 1.5), M.body, 0, 0, 0);
    part(p.head, gBox(1.0, 0.3, 0.9), M.dark, 0, 0.65, -0.2);
    p.gunL = barrel(p.head, M.dark, 0.14, 1.9, -0.45, 0.1, 0.4); p.gunR = barrel(p.head, M.dark, 0.14, 1.9, 0.45, 0.1, 0.4);
    part(p.head, gBox(0.45, 0.25, 0.1), M.glow, 0, 0.15, 0.78);
    for (const s of [-1, 1]) {
      part(p.head, gBox(0.2, 1.1, 1.3), M.body, s * 0.85, 0, 0).rotation.z = s * 0.15;
      part(p.head, gBox(0.06, 0.9, 0.07), M.dark, s * 0.55, 1.0, -0.4).rotation.z = -s * 0.4;
      part(p.head, gBox(0.5, 0.12, 0.6), M.body, s * 0.3, 0.55, 0.45).rotation.x = -0.3;
    }
    part(b, gTor(1.45, 0.07), M.glow, 0, 0.72, 0).rotation.x = PI / 2;
    part(p.head, gBox(0.2, 0.2, 0.2), M.glow, -0.45, 0.1, 2.35); part(p.head, gBox(0.2, 0.2, 0.2), M.glow, 0.45, 0.1, 2.35);
    e.yaw = Math.random() * TAU;
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.6; return; }
    const diff = abs(wrapAng(e.tyaw - e.yaw));
    switch (e.state) {
      case 0: // track
        if (e.td < 30 && e.los) { e.yaw = turnToward(e.yaw, e.tyaw, 1.7 * dt); } else e.yaw += dt * 0.4;
        e.cd -= dt;
        if (e.cd <= 0 && e.los && e.td < 28 && diff < 0.2) { e.state = 1; e.st = 0.6; }
        break;
      case 1: // locking: line along heading, slow tracking
        e.st -= dt; e.k = 1 - e.st / 0.6; e.yaw = turnToward(e.yaw, e.tyaw, 0.8 * dt);
        e.showLine(0, e.yaw, 28, 0.7, e.k, 0xff3030, 2.2);
        if (e.st <= 0) { e.state = 2; e.n = 0; e.tick = 0; e.hideLine(0); }
        break;
      case 2:
        e.k = 0.4; e.yaw = turnToward(e.yaw, e.tyaw, 0.6 * dt); e.tick -= dt;
        if (e.tick <= 0) {
          e.tick = 0.13; e.n++;
          const side = (e.n & 1) ? -0.45 : 0.45, ox = cos(e.yaw) * side, oz = -sin(e.yaw) * side;
          fire(e, ctx, e.yaw + (R(ctx) - 0.5) * 0.06, 22, 6, O_TURRET);
          // offset shot sideways cheaply (re-fire already sent from centre; visual only via recoil)
          if (e.n >= 5) { e.state = 0; e.cd = 1.8 + R(ctx) * 1.0; }
        }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts; p.head.rotation.y = e.yaw;
    p.gunL.position.z = 1.35 - e.recoil * 0.2 * ((e.n & 1) ? 1 : 0); p.gunR.position.z = 1.35 - e.recoil * 0.2 * ((e.n & 1) ? 0 : 1);
  },
};

// ------------------------------------------------------------------ CHARGER (Ram Hound)
DEFS.charger = {
  hp: 110, radius: 1.3, speed: 7, scale: 1, rise: 2, muzzle: 0, muzzleY: 1.5, glow: 0xff5020, death: 'collapse', deathDur: 1.0, stunResist: 0.5,
  build(e) {
    const M = mats(e, 0x7a4630, 0x2c2420, 0xff5020), b = e.body, p = e.parts;
    p.torso = pivot(b, 0, 1.6, 0);
    part(p.torso, gBox(1.5, 1.2, 2.7), M.body);
    part(p.torso, gBox(1.0, 0.5, 1.6), M.dark, 0, 0.8, -0.2);
    for (let i = 0; i < 3; i++) part(p.torso, gCone(0.22, 0.7, 4), M.dark, 0, 1.15, -0.9 + i * 0.7);
    p.head = pivot(p.torso, 0, 0.1, 1.5);
    part(p.head, gBox(1.1, 0.9, 1.1), M.body);
    part(p.head, gBox(0.8, 0.3, 0.7), M.dark, 0, -0.5, 0.35);
    part(p.head, gBox(0.2, 0.15, 0.1), M.glow, -0.3, 0.15, 0.56); part(p.head, gBox(0.2, 0.15, 0.1), M.glow, 0.3, 0.15, 0.56);
    const hl = part(p.head, gCone(0.18, 0.9, 4), M.dark, -0.5, 0.55, 0.1); hl.rotation.z = 0.4;
    const hr = part(p.head, gCone(0.18, 0.9, 4), M.dark, 0.5, 0.55, 0.1); hr.rotation.z = -0.4;
    p.legs = [];
    for (let i = 0; i < 4; i++) {
      const lg = pivot(b, (i & 1 ? 0.7 : -0.7), 1.3, (i < 2 ? 1.0 : -1.0));
      part(lg, gBox(0.4, 1.4, 0.45), M.dark, 0, -0.65, 0); p.legs.push(lg);
    }
    part(p.torso, gCone(0.2, 1.0, 4), M.dark, 0, 0.1, -1.7).rotation.x = -PI / 2;
  },
  think(e, dt, ctx) {
    if (e.biteCd > 0) e.biteCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.5; return; }
    switch (e.state) {
      case 0: { // stalk
        let fwd = e.td > 11 ? 1 : (e.td < 7 ? -0.4 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 1.5 + R(ctx) * 1.5; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.8, e.tnz * fwd + e.tnx * e.dir * 0.8, 6.5, dt);
        e.face(6, dt);
        const reach = e.radius + e.tgt.radius + 0.7;
        if (e.sees && e.td < reach && !(e.biteCd > 0)) { e.biteCd = 0.9; e.tgt.takeDamage(9 * e.dmgMul, e); fx(ctx, 'spark', e.pos.x + e.tnx * 1.5, e.pos.z + e.tnz * 1.5, { color: 0xff5020, y: 1.5 }); }
        e.cd -= dt;
        if (e.cd <= 0 && e.td > 5 && e.td < 27 && e.los) { e.state = 1; e.st = 0.85; }
        break;
      }
      case 1: // wind-up: track until last 0.35s, then lock
        e.st -= dt; e.k = 1 - e.st / 0.85;
        if (e.st > 0.35) e.yaw = turnToward(e.yaw, e.tyaw, 7 * dt);
        e.showLine(0, e.yaw, 24, 2.6, e.k, e.st > 0.35 ? 0xff5020 : 0xffffff);
        if (e.st <= 0) { e.state = 2; e.trav = 0; e.hitL.length = 0; e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); e.hideLine(0); e.n = 0; }
        break;
      case 2: { // charge
        e.k = 0.7; const step = 30 * dt;
        if (e.n > 0 && e.bumped) { e.trav = 99; }
        e.n++;
        e.pos.x += e.dvx * step; e.pos.z += e.dvz * step; e.trav += step; e._want += step;
        if (contact(e, ctx, 22, 0.3)) { fx(ctx, 'spark', e.pos.x + e.dvx * 1.5, e.pos.z + e.dvz * 1.5, { color: 0xffa060, y: 1.5 }); if (ctx.shake) ctx.shake(0.3); }
        if (e.trav >= 24) {
          e.state = 3; e.st = 1.1;
          if (e.bumped || e.trav >= 90) { if (ctx.shake) ctx.shake(0.3); fx(ctx, 'explosion', e.pos.x + e.dvx * 1.5, e.pos.z + e.dvz * 1.5, { radius: 1.6, color: 0xff8040, y: 1.5 }); }
        }
        break;
      }
      case 3: // recover (dazed)
        e.st -= dt; e.k = 0;
        if (e.st <= 0) { e.state = 0; e.cd = 1.6 + R(ctx) * 1.2; }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, gal = e.state === 2 ? 1 : e.mv;
    const s = sin(e.ph * (e.state === 2 ? 1.6 : 1)) * 0.8 * gal;
    p.legs[0].rotation.x = s; p.legs[3].rotation.x = s; p.legs[1].rotation.x = -s; p.legs[2].rotation.x = -s;
    p.torso.rotation.x = e.state === 1 ? 0.25 * e.k : (e.state === 2 ? -0.1 : 0);
    p.torso.position.y = 1.6 - (e.state === 1 ? 0.35 * e.k : 0) + (e.state === 3 ? -0.2 : 0);
    p.head.rotation.x = e.state === 3 ? 0.5 : (e.state === 1 ? 0.3 : 0);
  },
};

// ------------------------------------------------------------------ SPITTER
DEFS.spitter = {
  hp: 120, radius: 1.4, speed: 3.6, scale: 1, rise: 2.5, muzzle: 2, muzzleY: 2.4, glow: 0x7dff3a, death: 'collapse', deathDur: 1.1,
  build(e) {
    const M = mats(e, 0x4a6a3c, 0x232a24, 0x7dff3a), b = e.body, p = e.parts;
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2 + PI / 4, lg = pivot(b, sin(a) * 0.9, 1.9, cos(a) * 0.9);
      const m = part(lg, gCyl(0.16, 0.09, 2.0, 5), M.dark, sin(a) * 0.5, -0.9, cos(a) * 0.5);
      m.rotation.set(cos(a) * 0.45, 0, -sin(a) * 0.45);
    }
    p.torso = pivot(b, 0, 2.4, 0);
    const bd = part(p.torso, gSph(1.2, 1), M.body); bd.scale.set(1, 0.8, 1.2);
    p.sac = part(p.torso, gSph(0.75, 1), M.glow, 0, 0.75, -0.3);
    part(p.torso, gTor(0.8, 0.12), M.dark, 0, 0.75, -0.3).rotation.x = PI / 2;
    p.noz = barrel(p.torso, M.dark, 0.3, 1.1, 0, 0.1, 0.9);
    part(p.torso, gCyl(0.42, 0.3, 0.3, 6), M.glow, 0, 0.1, 2.0).rotation.x = PI / 2;
    e.volley = 0;
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.4; return; }
    switch (e.state) {
      case 0: {
        let fwd = (e.td > 17 || !e.los) ? 1 : (e.td < 11 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.4, e.tnz * fwd + e.tnx * e.dir * 0.4, e.def.speed, dt);
        e.face(3, dt);
        e.cd -= dt;
        if (e.cd <= 0 && e.los && e.td < 28) { e.state = 1; e.st = 0.8; }
        break;
      }
      case 1: // swell
        e.st -= dt; e.k = 1 - e.st / 0.8; e.face(2, dt);
        e.showLine(0, e.yaw, mn(e.td, 22), 0.6, e.k * 0.7, 0x7dff3a, 2);
        if (e.st <= 0) {
          e.hideLine(0);
          e.volley++;
          if (e.volley & 1) { for (let i = -1; i <= 1; i++) fire(e, ctx, e.yaw + i * 0.28, 14, 14, O_PLASMA); }
          else { for (let i = -2; i <= 2; i++) fire(e, ctx, e.yaw + i * 0.24, 14, 12, O_PLASMA); }
          if (ctx.shake) ctx.shake(0.12);
          e.state = 0; e.cd = 2.6 + R(ctx) * 1.2;
        }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = e.state === 1 ? 1 + 0.5 * e.k : 1 + 0.06 * sin(e.t * 4 + e.seed);
    p.sac.scale.setScalar(s);
    p.torso.position.y = 2.4 + sin(e.ph) * 0.08 * e.mv;
    p.torso.rotation.z = sin(e.ph) * 0.06 * e.mv;
    p.noz.position.z = 0.9 + 0.55 - e.recoil * 0.3;
  },
};

// ------------------------------------------------------------------ SNIPER
DEFS.sniper = {
  hp: 70, radius: 1.1, speed: 4.5, scale: 1, rise: 3, muzzle: 3.6, muzzleY: 3.2, glow: 0xff2060, death: 'collapse', deathDur: 1.0,
  build(e) {
    const M = mats(e, 0x4a4a6a, 0x22222c, 0xff2060), b = e.body, p = e.parts;
    p.legL = pivot(b, -0.45, 2.5, 0); p.legR = pivot(b, 0.45, 2.5, 0);
    part(p.legL, gBox(0.28, 2.5, 0.3), M.dark, 0, -1.25, 0); part(p.legR, gBox(0.28, 2.5, 0.3), M.dark, 0, -1.25, 0);
    part(p.legL, gBox(0.4, 0.2, 0.7), M.body, 0, -2.45, 0.15); part(p.legR, gBox(0.4, 0.2, 0.7), M.body, 0, -2.45, 0.15);
    p.torso = pivot(b, 0, 3.1, 0);
    part(p.torso, gBox(1.1, 1.0, 0.9), M.body);
    part(p.torso, gBox(0.8, 1.1, 0.4), M.dark, 0, 0.1, -0.65);
    part(p.torso, gSph(0.38, 0), M.glow, 0, 0.75, 0.2);
    { const hd = pivot(p.torso, 0, 1.25, 0.05);
      part(hd, gBox(0.5, 0.4, 0.5), M.body); part(hd, gBox(0.36, 0.1, 0.08), M.glow, 0, 0.02, 0.27);
      for (const s of [-1, 1]) part(hd, gBox(0.05, 0.75, 0.06), M.dark, s * 0.2, 0.5, 0.15).rotation.z = -s * 0.5;
      part(hd, gBox(0.12, 0.12, 0.7), M.dark, 0.32, -0.02, 0.2); }
    part(p.torso, gBox(0.4, 0.5, 0.9), M.body, -0.8, 0.45, 0).rotation.z = 0.2;
    part(p.torso, gBox(0.04, 1.9, 0.04), M.dark, -0.3, 1.2, -0.6);
    part(p.torso, gBox(0.9, 0.5, 0.12), M.body, 0, -0.65, 0.45).rotation.x = 0.3;
    part(p.legL, gBox(0.38, 0.5, 0.45), M.body, 0, -1.4, 0.12); part(p.legR, gBox(0.38, 0.5, 0.45), M.body, 0, -1.4, 0.12);
    p.gun = pivot(p.torso, 0.6, 0.15, 0.2);
    barrel(p.gun, M.dark, 0.14, 3.2, 0, 0, 0.2);
    part(p.gun, gBox(0.3, 0.3, 0.8), M.body, 0, 0.1, 0.4);
    part(p.gun, gBox(0.2, 0.2, 0.2), M.glow, 0, 0, 3.45);
    part(p.gun, gCyl(0.15, 0.15, 0.6, 6), M.dark, 0, 0.35, 0.6).rotation.x = PI / 2;
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.4; return; }
    // 0 = stalk/strafe, 1 = charge the shot (planted), 2 = relocate to break line of sight after firing
    switch (e.state) {
      case 0: {
        let fwd = 0, sp = e.def.speed;
        if (!e.los || e.td > 32) fwd = 1; else if (e.td < 16) { fwd = -1; sp = 7; } else if (e.td < 22) fwd = -0.3;
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.5, e.tnz * fwd + e.tnx * e.dir * 0.5, sp, dt);
        e.face(5, dt);
        e.cd -= dt;
        if (e.cd <= 0 && e.los && e.td < 44) { e.state = 1; e.st = 2.4; e.lostT = 0; }
        break;
      }
      case 1: { // charge: slow, planted, tracks for ~1.7 s then locks for the last 0.7 s
        e.st -= dt; const locked = e.st < 0.7, u = 1 - e.st / 2.4;
        if (!locked) e.yaw = turnToward(e.yaw, e.tyaw, 2.2 * dt);
        e.k = locked ? 1 : 0.15 + 0.7 * u * (0.6 + 0.4 * sin(e.t * 22));
        e.lostT = e.los ? 0 : e.lostT + dt;
        e.showLine(0, e.yaw, mn(e.td + 10, 52), locked ? 1.1 : 0.4, locked ? 1 : u * 0.7, locked ? 0xffffff : 0xff2060, 3.6);
        if (u > 0.3 && R(ctx) < dt * 10) fx(ctx, 'spark', e.pos.x + sin(e.yaw) * 3.4, e.pos.z + cos(e.yaw) * 3.4, { y: 3.2, color: 0xff4080 });
        if (e.lostT > 0.8 && !locked) { e.hideLine(0); e.state = 0; e.cd = 1.2; e.k = 0; break; } // lost sight, abort
        if (e.st <= 0) {
          e.hideLine(0);
          fire(e, ctx, e.yaw, 70, 58, O_RAIL, 0xff4080);
          e.recoil = 1.5;
          if (ctx.shake) ctx.shake(0.3);
          fx(ctx, 'explosion', e.pos.x + sin(e.yaw) * 3.6, e.pos.z + cos(e.yaw) * 3.6, { radius: 1.4, color: 0xff4080, y: 3.2 });
          e.state = 2; e.st = 2.2 + R(ctx) * 1.2; e.cd = 6.5 + R(ctx) * 2.5; e.dir = R(ctx) < 0.5 ? -1 : 1;
        }
        break;
      }
      case 2: { // after the shot: scramble sideways/back, hunting for cover
        e.st -= dt;
        const fwd = e.los ? -0.6 : 0;
        e.move(e.tnx * fwd - e.tnz * e.dir, e.tnz * fwd + e.tnx * e.dir, 7.5, dt);
        e.face(4, dt);
        if (e.st <= 0 || (!e.los && e.st < 1.4)) e.state = 0;
        break;
      }
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph) * 0.6 * e.mv;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 3.1 + abs(sin(e.ph)) * 0.08 * e.mv;
    p.gun.position.z = 0.2 - e.recoil * 0.5;
    p.torso.rotation.x = e.state === 1 ? 0.06 : 0;
  },
};

// artillery shells in flight are updated even without a target
function updateShells(e, dt, ctx) {
    if (e.shellFn) return e.shellFn(e, dt, ctx);
    for (let i = 0; i < e.shells.length; i++) {
      const s = e.shells[i]; if (!s.on) continue;
      s.t += dt; const u = clamp(s.t / s.dur, 0, 1);
      const x = s.sx + (s.tx - s.sx) * u, z = s.sz + (s.tz - s.sz) * u, y = 1.5 + sin(u * PI) * 14 * (1 - u * 0.2) * (1 - 0.0);
      s.mesh.position.set(x - e.pos.x, y, z - e.pos.z);
      e.showRing(s.ring, s.tx, s.tz, 4.2, u, 0xffc030);
      if (u >= 1) {
        s.on = false; s.mesh.visible = false; e.hideRing(s.ring);
        fx(ctx, 'explosion', s.tx, s.tz, { radius: 4.2, color: 0xffb020, y: 0.8 });
        aoeHit(e, ctx, s.tx, s.tz, 4.2, 30); terrain(ctx, s.tx, s.tz, 4.2, 40);
        if (ctx.shake) { const dx = s.tx - ctx.player.pos.x, dz = s.tz - ctx.player.pos.z; if (dx * dx + dz * dz < 200) ctx.shake(0.35); }
      }
    }
}

// ------------------------------------------------------------------ ARTILLERY (Mortar Crawler)
DEFS.artillery = {
  hp: 140, radius: 1.6, speed: 3, scale: 1, rise: 2, muzzle: 0, muzzleY: 3, glow: 0xffcc30, death: 'collapse', deathDur: 1.2,
  build(e) {
    const M = mats(e, 0x6a6244, 0x2a2822, 0xffcc30), b = e.body, p = e.parts;
    part(b, gBox(0.9, 0.9, 3.4), M.dark, -1.3, 0.55, 0); part(b, gBox(0.9, 0.9, 3.4), M.dark, 1.3, 0.55, 0);
    p.trL = part(b, gCyl(0.55, 0.55, 0.95, 8), M.body, -1.3, 0.55, 1.7); p.trL.rotation.z = PI / 2;
    p.trR = part(b, gCyl(0.55, 0.55, 0.95, 8), M.body, 1.3, 0.55, 1.7); p.trR.rotation.z = PI / 2;
    part(b, gBox(2.4, 0.9, 3.0), M.body, 0, 1.3, 0);
    part(b, gBox(2.5, 0.12, 0.3), M.glow, 0, 1.5, 1.45);
    part(b, gCyl(1.0, 1.1, 0.5, 8), M.dark, 0, 1.95, -0.3);
    p.tube = pivot(b, 0, 2.2, -0.3); p.tube.rotation.x = -1.0;
    const t = part(p.tube, gCyl(0.36, 0.45, 2.6, 8), M.dark, 0, 1.2, 0);
    part(p.tube, gCyl(0.46, 0.46, 0.3, 8), M.glow, 0, 2.5, 0);
    part(b, gBox(0.8, 0.7, 0.8), M.dark, -0.8, 2.0, 1.0);
    part(b, gBox(2.2, 0.7, 0.5), M.body, 0, 1.25, 1.75).rotation.x = -0.5;
    for (const s of [-1, 1]) part(b, gBox(0.3, 0.8, 3.0), M.body, s * 1.78, 0.95, 0);
    part(b, gBox(1.6, 0.12, 0.1), M.glow, 0, 1.45, -1.52);
    part(b, gBox(0.06, 1.4, 0.06), M.dark, 0.9, 2.5, -1.0); part(b, gCyl(0.45, 0.08, 0.12, 8), M.body, 0.9, 3.2, -1.0).rotation.x = -0.6;
    for (const s of [-1, 1]) part(b, gBox(0.05, 0.8, 0.07), M.dark, s * 0.3, 2.5, 1.1).rotation.z = -s * 0.45;
    e.shells = [];
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(gSph(0.5, 0), SHELL_MAT); m.visible = false; e.tel.add(m);
      e.shells.push({ on: false, mesh: m, t: 0, dur: 1.6, sx: 0, sz: 0, tx: 0, tz: 0, ring: i });
    }
    e.salvoN = 0;
  },
  think(e, dt, ctx) {
    updateShells(e, dt, ctx);
    if (!e.tgt) { e.yaw += dt * 0.3; return; }
    switch (e.state) {
      case 0: {
        let fwd = e.td > 30 ? 1 : (e.td < 14 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.3, e.tnz * fwd + e.tnx * e.dir * 0.3, e.def.speed, dt);
        e.face(2.2, dt);
        e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td < 36 && e.td > 6) { e.state = 1; e.st = 0.7; }
        break;
      }
      case 1: // raise tube
        e.st -= dt; e.k = 1 - e.st / 0.7; e.face(2.5, dt);
        if (e.st <= 0) {
          const lead = 1.6;
          let k = 0;
          for (let i = 0; i < e.shells.length; i++) {
            const s = e.shells[i]; if (s.on) continue;
            const a = R(ctx) * TAU, rr = i === 0 ? 0 : 3.5 + R(ctx) * 2.5;
            s.tx = e.tgt.pos.x + e.tvx * lead * 0.6 + sin(a) * rr; s.tz = e.tgt.pos.z + e.tvz * lead * 0.6 + cos(a) * rr;
            s.sx = e.pos.x + sin(e.yaw) * 1.0; s.sz = e.pos.z + cos(e.yaw) * 1.0; s.t = -i * 0.28; s.dur = 1.7; s.on = true; s.mesh.visible = true;
            s.mesh.position.set(0, 1.5, 0);
            k++;
          }
          e.recoil = 1; if (ctx.shake) ctx.shake(0.1);
          e.state = 0; e.cd = 4.5 + R(ctx) * 1.5;
        }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts;
    p.tube.rotation.x = -1.0 - (e.state === 1 ? 0.25 * e.k : 0) + e.recoil * 0.12;
    p.trL.rotation.x += e.mv * dt * 4; p.trR.rotation.x += e.mv * dt * 4;
    e.body.position.y += sin(e.t * 20) * 0.02 * e.mv;
  },
};

// ------------------------------------------------------------------ HEAVY (Siege Heavy)
DEFS.heavy = {
  hp: 500, radius: 2.0, speed: 3.4, scale: 1, rise: 4, muzzle: 2.8, muzzleY: 3.4, glow: 0xff6a20, death: 'blow', deathDur: 1.4, stunResist: 0.3,
  build(e) {
    const M = mats(e, 0x6a5848, 0x26242a, 0xff6a20), b = e.body, p = e.parts;
    p.legL = pivot(b, -0.95, 2.2, 0); p.legR = pivot(b, 0.95, 2.2, 0);
    for (const l of [p.legL, p.legR]) { part(l, gBox(1.0, 2.2, 1.2), M.dark, 0, -1.1, 0); part(l, gBox(1.3, 0.4, 1.8), M.body, 0, -2.0, 0.3); part(l, gBox(1.2, 0.8, 0.5), M.body, 0, -0.3, 0.7); }
    p.torso = pivot(b, 0, 3.7, 0);
    part(p.torso, gBox(2.8, 1.9, 2.2), M.body);
    part(p.torso, gBox(2.0, 0.9, 0.5), M.dark, 0, 0.2, 1.2);
    part(p.torso, gBox(1.4, 0.2, 0.15), M.glow, 0, 0.25, 1.48);
    part(p.torso, gBox(0.9, 0.7, 0.9), M.dark, 0, 1.3, 0.2);
    part(p.torso, gBox(0.6, 0.12, 0.1), M.glow, 0, 1.35, 0.7);
    for (const s of [-1, 1]) part(p.torso, gBox(0.12, 0.9, 0.14), M.dark, s * 0.35, 2.0, 0.45).rotation.z = -s * 0.5;
    part(p.torso, gBox(3.0, 0.25, 2.4), M.body, 0, 1.0, 0);
    part(p.torso, gBox(1.6, 1.4, 0.6), M.dark, 0, 0.1, -1.3);
    part(p.torso, gBox(1.0, 0.8, 1.7), M.body, -1.9, 0.9, 0); part(p.torso, gBox(1.0, 0.8, 1.7), M.body, 1.9, 0.9, 0);
    p.armL = pivot(p.torso, -1.9, -0.1, 0.2); p.armR = pivot(p.torso, 1.9, -0.1, 0.2);
    for (const a of [p.armL, p.armR]) {
      part(a, gBox(0.8, 0.9, 1.2), M.dark, 0, 0, 0.2);
      barrel(a, M.dark, 0.24, 2.0, 0, 0, 0.8); part(a, gTor(0.28, 0.08), M.glow, 0, 0, 2.8).rotation.y = 0;
    }
    e.volleys = 0; e.slamCd = 4;
  },
  think(e, dt, ctx) {
    e.slamCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.3; return; }
    switch (e.state) {
      case 0: {
        let fwd = (e.td > 14 || !e.los) ? 1 : (e.td < 8 ? -0.5 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2.5 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.4, e.tnz * fwd + e.tnx * e.dir * 0.4, e.def.speed, dt);
        e.face(2.5, dt);
        e.cd -= dt;
        if (e.sees && e.td < 8.5 && e.slamCd <= 0) { e.state = 3; e.st = 1.0; }
        else if (e.cd <= 0 && e.los && e.td < 30) { e.state = 1; e.st = 0.7; }
        break;
      }
      case 1: // spin-up
        e.st -= dt; e.k = 1 - e.st / 0.7; e.face(2.5, dt);
        if (e.st <= 0) { e.state = 2; e.n = 0; e.tick = 0; }
        break;
      case 2: // 3 fan volleys
        e.k = 0.4; e.face(1.2, dt); e.tick -= dt;
        if (e.tick <= 0) {
          e.tick = 0.4; e.n++;
          for (let i = -2; i <= 2; i++) fire(e, ctx, e.yaw + i * 0.15, 17, 8, O_HEAVY);
          if (ctx.shake) ctx.shake(0.08);
          if (e.n >= 3) { e.state = 0; e.cd = 2.4 + R(ctx) * 1.2; }
        }
        break;
      case 3: // slam telegraph
        e.st -= dt; e.k = 1 - e.st / 1.0; e.showRing(0, e.pos.x, e.pos.z, 7.5, e.k, 0xff4020);
        if (e.st <= 0) {
          e.hideRing(0); aoeHit(e, ctx, e.pos.x, e.pos.z, 7.5, 28); terrain(ctx, e.pos.x, e.pos.z, 7.5, 50);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 7.5, color: 0xff6a20, y: 0.4 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 7.5, color: 0xff6a20 });
          if (ctx.shake) ctx.shake(0.6);
          e.state = 4; e.st = 0.7; e.slamCd = 5 + R(ctx) * 2;
        }
        break;
      case 4: e.st -= dt; if (e.st <= 0) { e.state = 0; e.cd = 1.2; } break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph * 0.8) * 0.5 * e.mv;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 3.7 + abs(sin(e.ph * 0.8)) * 0.12 * e.mv - (e.state === 3 ? 0.4 * e.k : 0);
    const up = e.state === 3 ? -1.1 * e.k : (e.state === 4 ? 0.3 : 0);
    p.armL.rotation.x = up; p.armR.rotation.x = up;
    p.armL.position.z = 0.2 - e.recoil * 0.2; p.armR.position.z = 0.2 - e.recoil * 0.2;
    p.torso.rotation.y = sin(e.t * 0.8) * 0.05;
  },
};

// ------------------------------------------------------------------ BOSS (Warden Prime)
const B_IDLE = 0, B_SPIN_W = 10, B_SPIN = 11, B_CH_W = 20, B_CH = 21, B_CH_R = 22, B_SUM = 30, B_BAR_W = 40, B_BAR = 41,
  B_NOVA_W = 50, B_NOVA = 51, B_SLAM_W = 60, B_SLAM_R = 61, B_PHASE = 99;
const PHASE_COL = [0, 0xff3030, 0xff8a20, 0xff30c0];

function bossStartPhase(e, ctx) {
  e.phase++; e.state = B_PHASE; e.st = 1.8; e.invuln = 1.8; e.hideTel();
  e.glowIdle.setHex(PHASE_COL[e.phase]); e.def.glow = PHASE_COL[e.phase];
  if (ctx.shake) ctx.shake(0.9);
  fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 9, color: PHASE_COL[e.phase], y: 2 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 14, color: PHASE_COL[e.phase] });
  for (let i = 0; i < 2 + e.phase && ctx.spawnEnemy; i++) { const a = i * TAU / (2 + e.phase) + 0.5; ctx.spawnEnemy('drone', e.pos.x + sin(a) * 7, e.pos.z + cos(a) * 7); }
}
function bossPick(e, ctx) {
  const ph = e.phase; let a, tries = 0;
  do {
    const r = R(ctx);
    if (ph === 1) a = r < 0.5 ? B_SPIN_W : (r < 0.85 ? B_CH_W : B_SUM);
    else if (ph === 2) a = r < 0.25 ? B_SPIN_W : (r < 0.45 ? B_CH_W : (r < 0.62 ? B_BAR_W : (r < 0.82 ? B_NOVA_W : B_SUM)));
    else a = r < 0.2 ? B_SPIN_W : (r < 0.35 ? B_CH_W : (r < 0.52 ? B_BAR_W : (r < 0.72 ? B_NOVA_W : (r < 0.88 ? B_SLAM_W : B_SUM))));
    if (ph >= 2 && e.td < 9 && R(ctx) < 0.5) a = B_SLAM_W;
    if (a === B_SUM && e.sumCd > 0) a = B_SPIN_W;
    if (a === B_SLAM_W && ph < 2) a = B_CH_W;
    tries++;
  } while (a === e.last && tries < 4);
  e.last = a; e.state = a;
  switch (a) {
    case B_SPIN_W: e.st = 0.9; break; case B_CH_W: e.st = 1.0; e.chain = ph >= 2 ? 1 : 0; break; case B_SUM: e.st = 1.1; break;
    case B_BAR_W: e.st = 0.8; break; case B_NOVA_W: e.st = 0.9; break; case B_SLAM_W: e.st = 1.2; break;
  }
}
function bossNova(e, ctx, n, speed, offset) {
  const gap = (R(ctx) * n) | 0;
  for (let i = 0; i < n; i++) {
    const d = (i - gap + n) % n; if (d < 2) continue;
    fire(e, ctx, offset + i * TAU / n, speed, 9, O_BOSS_PL, PHASE_COL[e.phase]);
  }
}

DEFS.boss = {
  hp: 4000, radius: 3.2, speed: 4, scale: 1, rise: 6, boss: true, muzzle: 3.4, muzzleY: 4, glow: 0xff3030, death: 'blow', deathDur: 3.2, stunResist: 0, static: false,
  build(e) {
    e.def = Object.assign({}, e.def); // per-instance (glow colour changes by phase)
    const M = mats(e, 0x5a2a30, 0x22181c, 0xff3030), b = e.body, p = e.parts;
    p.legs = [];
    for (let i = 0; i < 4; i++) {
      const lg = pivot(b, (i & 1 ? 1.9 : -1.9), 3.6, (i < 2 ? 1.8 : -1.8));
      part(lg, gBox(1.0, 3.6, 1.2), M.dark, 0, -1.8, 0); part(lg, gBox(1.5, 0.5, 2.0), M.body, 0, -3.4, 0.3);
      part(lg, gBox(1.3, 1.0, 1.4), M.body, 0, -0.2, 0); p.legs.push(lg);
    }
    p.torso = pivot(b, 0, 5.2, 0);
    part(p.torso, gCyl(2.6, 3.2, 3.0, 8), M.body);
    part(p.torso, gCyl(2.0, 2.6, 0.8, 8), M.dark, 0, 1.8, 0);
    part(p.torso, gSph(1.0, 1), M.glow, 0, 0.2, 2.5);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; const s = part(p.torso, gCone(0.35, 1.6, 4), M.dark, sin(a) * 2.0, 2.6, cos(a) * 2.0); s.rotation.set(sin(a) * 0.3, 0, -cos(a) * 0.3 * 0); }
    p.ring = pivot(p.torso, 0, 0.3, 0);
    part(p.ring, gTor(3.8, 0.22), M.glow).rotation.x = PI / 2;
    for (let i = 0; i < 4; i++) { const a = i * PI / 2; part(p.ring, gBox(0.6, 0.6, 0.6), M.dark, sin(a) * 3.8, 0, cos(a) * 3.8); }
    p.armL = pivot(p.torso, -3.5, -0.2, 0.3); p.armR = pivot(p.torso, 3.5, -0.2, 0.3);
    for (const a of [p.armL, p.armR]) {
      part(a, gBox(1.6, 1.8, 2.0), M.dark, 0, 0, 0.3); barrel(a, M.body, 0.4, 3.0, 0, 0, 1.2);
      part(a, gTor(0.5, 0.1), M.glow, 0, 0, 4.1);
    }
    p.head = pivot(p.torso, 0, 2.3, 0.4);
    part(p.head, gBox(1.6, 0.9, 1.4), M.dark); part(p.head, gBox(1.1, 0.2, 0.1), M.glow, 0, 0.05, 0.75);
    for (const s of [-1, 1]) {
      part(p.head, gBox(0.18, 2.4, 0.2), M.body, s * 0.75, 1.5, 0.2).rotation.z = -s * 0.45;        // V-fin crown
      part(p.head, gBox(0.3, 0.8, 1.0), M.dark, s * 0.95, -0.1, 0);                                     // cheek guards
      part(p.torso, gBox(2.2, 0.5, 2.4), M.body, s * 3.0, 1.3, 0).rotation.z = s * 0.25;                // pauldrons
      part(p.torso, gBox(1.8, 0.12, 0.12), M.glow, s * 3.0, 1.05, 1.2);
      part(p.torso, gCyl(0.5, 0.7, 2.0, 8), M.dark, s * 1.2, 0.6, -2.7);                                // thrusters
      part(p.torso, gSph(0.45, 0), M.glow, s * 1.2, -0.5, -2.9);
    }
    part(p.head, gBox(0.25, 1.1, 0.25), M.glow, 0, 1.2, 0.4);                                           // central horn
    part(p.head, gBox(0.9, 0.35, 0.9), M.body, 0, -0.55, 0.3);                                          // jaw plate
    e.phase = 1; e.last = -1; e.sumCd = 4; e.cd = 1.5; e.spin = 0.2; e.sAng = 0; e.chain = 0; e.waves = 0; e.nova = 0;
  },
  think(e, dt, ctx) {
    e.sumCd -= dt;
    if (e.state === B_PHASE) {
      e.st -= dt; e.k = 0.5 + 0.5 * sin(e.t * 25);
      e.showRing(0, e.pos.x, e.pos.z, 5 + (1 - e.st / 1.8) * 11, 1 - e.st / 1.8, PHASE_COL[e.phase]);
      if (e.st <= 0) { e.hideRing(0); e.state = B_IDLE; e.cd = 1.0; }
      return;
    }
    const f = e.hp / e.maxHp;
    if ((e.phase === 1 && f < 0.66) || (e.phase === 2 && f < 0.33)) { bossStartPhase(e, ctx); return; }
    if (!e.tgt) { e.yaw += dt * 0.3; return; }
    const ph = e.phase, col = PHASE_COL[ph];
    switch (e.state) {
      case B_IDLE: {
        const fwd = e.td > 14 ? 1 : (e.td < 8 ? -0.6 : 0);
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.3, e.tnz * fwd + e.tnx * e.dir * 0.3, 3 + ph * 0.6, dt);
        e.face(2.5, dt); e.cd -= dt;
        if (e.cd <= 0) bossPick(e, ctx);
        break;
      }
      case B_SPIN_W:
        e.st -= dt; e.k = 1 - e.st / 0.9; e.face(3, dt); e.showRing(0, e.pos.x, e.pos.z, 5, e.k, col);
        if (e.st <= 0) { e.hideRing(0); e.state = B_SPIN; e.st = 3.4; e.tick = 0; e.sAng = e.tyaw; e.spin = (R(ctx) < 0.5 ? 1 : -1) * 0.2; e.flip = false; }
        break;
      case B_SPIN: {
        e.st -= dt; e.tick -= dt; e.k = 0.5;
        if (ph === 3 && !e.flip && e.st < 1.7) { e.flip = true; e.spin = -e.spin; }
        const arms = 2 + ph;
        while (e.tick <= 0) {
          e.tick += 0.14;
          for (let k = 0; k < arms; k++) fire(e, ctx, e.sAng + k * TAU / arms, 14, 8, O_BOSS, col);
          e.sAng += e.spin;
        }
        e.yaw = e.sAng; e.move(e.tnx, e.tnz, 1.2, dt);
        if (e.st <= 0) { e.state = B_IDLE; e.cd = 2.0 - ph * 0.35; }
        break;
      }
      case B_CH_W: { // line locks in last 0.4 s
        e.st -= dt; e.k = 1 - e.st / 1.0;
        if (e.st > 0.4) e.yaw = turnToward(e.yaw, e.tyaw, 5 * dt);
        e.showLine(0, e.yaw, 27, 4.8, e.k, e.st > 0.4 ? col : 0xffffff);
        if (e.st <= 0) { e.hideLine(0); e.state = B_CH; e.trav = 0; e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); e.hitL.length = 0; e.n = 0; }
        break;
      }
      case B_CH: {
        e.k = 0.8; const step = 26 * dt;
        if (e.n > 0 && e.bumped) e.trav = 99;
        e.n++;
        e.pos.x += e.dvx * step; e.pos.z += e.dvz * step; e.trav += step; e._want += step;
        contact(e, ctx, 32, 0.4);
        if (e.trav >= 26) {
          aoeHit(e, ctx, e.pos.x, e.pos.z, 5, 18); terrain(ctx, e.pos.x, e.pos.z, 5, 40);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 5, color: col, y: 1 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 5, color: col });
          if (ctx.shake) ctx.shake(0.7);
          if (e.chain > 0) { e.chain--; e.state = B_CH_W; e.st = 0.7; } else { e.state = B_CH_R; e.st = 0.9; }
        }
        break;
      }
      case B_CH_R: e.st -= dt; e.k = 0; if (e.st <= 0) { e.state = B_IDLE; e.cd = 1.8 - ph * 0.3; } break;
      case B_SUM:
        e.st -= dt; e.k = 1 - e.st / 1.1; e.showRing(0, e.pos.x, e.pos.z, 7, e.k, col);
        if (e.st <= 0) {
          e.hideRing(0);
          const n = ph === 1 ? 3 : (ph === 2 ? 4 : 5), off = R(ctx) * TAU;
          if (ctx.spawnEnemy) {
            for (let i = 0; i < n; i++) { const a = off + i * TAU / n; ctx.spawnEnemy('drone', e.pos.x + sin(a) * 6, e.pos.z + cos(a) * 6); }
            if (ph === 3) { ctx.spawnEnemy('trooper', e.pos.x + sin(off) * 9, e.pos.z + cos(off) * 9); ctx.spawnEnemy('trooper', e.pos.x - sin(off) * 9, e.pos.z - cos(off) * 9); }
          }
          fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 7, color: col });
          e.sumCd = 14; e.state = B_CH_R; e.st = 0.6;
        }
        break;
      case B_BAR_W:
        e.st -= dt; e.k = 1 - e.st / 0.8; e.face(4, dt);
        e.showLine(0, e.yaw, 30, 1.4, e.k, col, 3);
        if (e.st <= 0) { e.hideLine(0); e.state = B_BAR; e.n = 0; e.tick = 0; }
        break;
      case B_BAR: {
        e.k = 0.5; e.face(1.5, dt); e.tick -= dt;
        if (e.tick <= 0) {
          e.tick = 0.45; e.n++;
          const half = ph === 3 ? 4 : 3;
          for (let i = -half; i <= half; i++) fire(e, ctx, e.yaw + i * 0.14, 19, 8, O_BOSS, col);
          if (ctx.shake) ctx.shake(0.12);
          if (e.n >= (ph === 3 ? 4 : 3)) { e.state = B_CH_R; e.st = 0.5; }
        }
        break;
      }
      case B_NOVA_W:
        e.st -= dt; e.k = 1 - e.st / 0.9; e.face(3, dt); e.showRing(0, e.pos.x, e.pos.z, 6, e.k, col);
        if (e.st <= 0) { e.hideRing(0); e.state = B_NOVA; e.nova = 0; e.tick = 0; }
        break;
      case B_NOVA:
        e.tick -= dt; e.k = 0.5;
        if (e.tick <= 0) {
          const n = ph === 3 ? 30 : 22;
          bossNova(e, ctx, n, e.nova === 0 ? 14 : 17, e.nova * TAU / (2 * n));
          terrain(ctx, e.pos.x, e.pos.z, 5, 25);
          if (ctx.shake) ctx.shake(0.2);
          e.nova++; e.tick = 0.7;
          if (e.nova >= 2) { e.state = B_CH_R; e.st = 0.7; }
        }
        break;
      case B_SLAM_W:
        e.st -= dt; e.k = 1 - e.st / 1.2; e.showRing(0, e.pos.x, e.pos.z, 9, e.k, col);
        if (e.st <= 0) {
          e.hideRing(0); aoeHit(e, ctx, e.pos.x, e.pos.z, 9, 30); terrain(ctx, e.pos.x, e.pos.z, 9, 80);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 9, color: col, y: 0.5 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 9, color: col });
          if (ctx.shake) ctx.shake(0.9);
          const off = R(ctx) * TAU; for (let i = 0; i < 10; i++) fire(e, ctx, off + i * TAU / 10, 16, 7, O_BOSS, col);
          e.state = B_SLAM_R; e.st = 0.9;
        }
        break;
      case B_SLAM_R: e.st -= dt; e.k = 0; if (e.st <= 0) { e.state = B_IDLE; e.cd = 1.2; } break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph * 0.7) * 0.35 * e.mv;
    p.legs[0].rotation.x = s; p.legs[3].rotation.x = s; p.legs[1].rotation.x = -s; p.legs[2].rotation.x = -s;
    p.ring.rotation.y += dt * (1.5 + e.phase * 1.5 + (e.state === B_SPIN ? 3 : 0));
    p.ring.rotation.x = sin(e.t * 1.3) * 0.1;
    p.torso.position.y = 5.2 + sin(e.t * 2) * 0.1 + (e.state === B_SLAM_W ? -0.5 * e.k : 0);
    const up = e.state === B_SLAM_W ? -1.2 * e.k : (e.state === B_BAR_W ? -0.2 : 0);
    p.armL.rotation.x = up; p.armR.rotation.x = up;
    p.armL.position.z = 0.3 - e.recoil * 0.3; p.armR.position.z = 0.3 - e.recoil * 0.3;
    p.head.rotation.y = sin(e.t * 0.9) * 0.3;
  },
};

// ======================================================================= FACTIONS: BEASTS + ASCENDANTS
const gOct = (r) => cached('o' + r, () => new THREE.OctahedronGeometry(r, 0));
const GLOB_MAT = new THREE.MeshBasicMaterial({ color: 0x8dff40 });
const O_SPIT = { kind: 'plasma', radius: 0.7, size: 1.1, muzzle: 2.2, y: 2.2, aoe: 2.4, life: 1.6 };
const O_VEIL = { kind: 'bullet', radius: 0.42, size: 1, muzzle: 1.6, y: 3.0 };
const BONE_COL = 0xd8cfb4;

function sporeBurst(ctx, e, n, spread) {
  const d = e.def, h = e.hgt;
  for (let i = 0; i < n; i++) fx(ctx, 'smoke', e.pos.x + (R(ctx) - 0.5) * spread, e.pos.z + (R(ctx) - 0.5) * spread, { y: h * (0.1 + 0.8 * R(ctx)), scale: 2, radius: 2, color: (i & 1) ? d.spore : d.spore2 });
  fx(ctx, 'debris', e.pos.x, e.pos.z, { count: n * 2, scale: 0.8 + e.radius * 0.3, color: d.flesh, y: h * 0.5 });
}
// damage everything touching a ground line (segment start, heading yaw, length, width)
function lineHit(e, ctx, sx, sz, yaw, len, w, dmg, cb) {
  const dx = sin(yaw), dz = cos(yaw), L = targetsOf(ctx); let n = 0;
  for (let i = 0; i < L.length; i++) {
    const a = L[i]; if (!a || !a.alive) continue;
    const rx = a.pos.x - sx, rz = a.pos.z - sz, t = clamp(rx * dx + rz * dz, 0, len);
    const px = rx - dx * t, pz = rz - dz * t, rr = w * 0.5 + a.radius * 0.7;
    if (px * px + pz * pz < rr * rr) { a.takeDamage(dmg * e.dmgMul, e); n++; if (cb) cb(a); }
  }
  return n;
}
function clipLen(e, ctx, sx, sz, yaw, len) {
  const dg = ctx.dungeon; if (!dg || !dg.shotBlock) return len;
  const o = dg.shotBlock(sx, sz, sx + sin(yaw) * len, sz + cos(yaw) * len, e._sb) || e._sb;
  return o.mult <= 0.5 ? mn(len, sqrt((o.x - sx) * (o.x - sx) + (o.z - sz) * (o.z - sz))) : len;
}
// pooled zig-zag lightning (world endpoints, re-jittered every frame)
function makeBolts(e, col, n) {
  const m = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  e.mats.push(m); e.bolts = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.Group(); g.visible = false; const segs = [];
    for (let k = 0; k < 6; k++) { const s = new THREE.Mesh(gBox(1, 1, 1), m); s.rotation.order = 'YXZ'; g.add(s); segs.push(s); }
    e.tel.add(g); e.bolts.push({ g, segs, on: false, t: 0, life: 0.2, x1: 0, y1: 0, z1: 0, x2: 0, y2: 0, z2: 0, w: 0.4 });
  }
}
function zap(e, x1, y1, z1, x2, y2, z2, life, w) {
  let b = null; for (let i = 0; i < e.bolts.length; i++) if (!e.bolts[i].on) { b = e.bolts[i]; break; }
  if (!b) b = e.bolts[0];
  b.on = true; b.t = 0; b.life = life; b.w = w; b.x1 = x1; b.y1 = y1; b.z1 = z1; b.x2 = x2; b.y2 = y2; b.z2 = z2;
}
function updBolts(e, dt) {
  const B = e.bolts; if (!B) return;
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; if (!b.on) continue;
    b.t += dt; if (b.t >= b.life) { b.on = false; b.g.visible = false; continue; }
    b.g.visible = true; const N = b.segs.length, w = b.w * (1 - 0.5 * b.t / b.life);
    let px = b.x1 - e.pos.x, py = b.y1, pz = b.z1 - e.pos.z;
    const span = sqrt((b.x2 - b.x1) * (b.x2 - b.x1) + (b.z2 - b.z1) * (b.z2 - b.z1) + (b.y2 - b.y1) * (b.y2 - b.y1)), jit = 0.25 + span / N * 0.3;
    for (let k = 0; k < N; k++) {
      const u = (k + 1) / N, last = k === N - 1;
      const nx = b.x1 + (b.x2 - b.x1) * u - e.pos.x + (last ? 0 : (Math.random() - 0.5) * jit), ny = b.y1 + (b.y2 - b.y1) * u + (last ? 0 : (Math.random() - 0.5) * jit * 0.6), nz = b.z1 + (b.z2 - b.z1) * u - e.pos.z + (last ? 0 : (Math.random() - 0.5) * jit);
      const dx = nx - px, dy = ny - py, dz = nz - pz, hl = sqrt(dx * dx + dz * dz), len = sqrt(hl * hl + dy * dy), s = b.segs[k];
      s.position.set((px + nx) / 2, (py + ny) / 2, (pz + nz) / 2); s.scale.set(w, w, len + 0.12);
      s.rotation.set(-atan2(dy, hl), atan2(dx, dz), 0);
      px = nx; py = ny; pz = nz;
    }
  }
}
// translucent energy shield: wire lattice + fill, parented to the body
function makeShield(e, r, col, y) {
  const mf = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const mw = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.3, depthWrite: false, wireframe: true, blending: THREE.AdditiveBlending });
  const g = new THREE.Group(); g.position.y = y;
  const f = new THREE.Mesh(gSph(r, 1), mf), w = new THREE.Mesh(gSph(r * 1.03, 1), mw); g.add(f, w); e.body.add(g);
  e.mats.push(mf, mw); e.shM = { g, mf, mw, col: new THREE.Color(col) };
}

// slender open-frame ascendant mech: no plating, exposed spine/core/conduits, pilot visible, orbiting rune shards
function ascBuild(e, o) {
  const M = mats(e, o.body, o.dark, o.glow), b = e.body, p = e.parts, lh = 2.3 * (o.lh || 1);
  p.legL = pivot(b, -0.5, lh, 0); p.legR = pivot(b, 0.5, lh, 0);
  for (const l of [p.legL, p.legR]) {
    part(l, gCyl(0.09, 0.12, lh * 0.55, 5), M.dark, 0, -lh * 0.25, 0.1).rotation.x = 0.3;
    part(l, gCyl(0.07, 0.09, lh * 0.6, 5), M.dark, 0, -lh * 0.72, 0.05).rotation.x = -0.25;
    part(l, gBox(0.05, lh * 0.8, 0.05), M.glow, 0.14, -lh * 0.5, 0.06);
    part(l, gSph(0.14, 0), M.glow, 0, -lh * 0.5, 0.26);
    part(l, gBox(0.28, 0.1, 0.65), M.dark, 0, -lh + 0.06, 0.18);
  }
  p.torso = pivot(b, 0, lh + 0.75, 0);
  part(p.torso, gBox(0.8, 0.16, 0.5), M.dark, 0, -0.55, 0);
  part(p.torso, gBox(0.12, 1.3, 0.12), M.dark, 0, 0.1, -0.3);
  for (let i = 0; i < 4; i++) part(p.torso, gBox(0.07, 1.25, 0.07), M.dark, (i & 1 ? 0.5 : -0.5), 0.08, (i < 2 ? 0.32 : -0.32));
  for (let i = 0; i < 3; i++) part(p.torso, gTor(0.6 - i * 0.04, 0.045), M.glow, 0, -0.3 + i * 0.4, 0).rotation.x = PI / 2;
  p.core = part(p.torso, gSph(0.34, 1), M.glow, 0, -0.05, 0.02);
  part(p.torso, gBox(0.32, 0.36, 0.2), M.body, 0, 0.38, 0.04);
  part(p.torso, gSph(0.2, 0), M.body, 0, 0.7, 0.04);
  p.armL = pivot(p.torso, -0.85, 0.5, 0); p.armR = pivot(p.torso, 0.85, 0.5, 0);
  for (const a of [p.armL, p.armR]) {
    part(a, gBox(0.5, 0.06, 0.06), M.dark, a === p.armL ? 0.22 : -0.22, 0.02, 0);
    part(a, gCyl(0.06, 0.07, 1.2, 5), M.dark, 0, -0.55, 0.15).rotation.x = -0.25;
    part(a, gBox(0.04, 1.0, 0.04), M.glow, 0.08, -0.55, 0.12);
    part(a, gSph(0.17, 0), M.glow, 0, -1.2, 0.3);
  }
  p.orb = pivot(p.torso, 0, 0.2, 0);
  for (let i = 0; i < o.orbN; i++) { const a = i * TAU / o.orbN, s = part(p.orb, gOct(0.2), M.glow, sin(a) * 1.5, (i % 3 - 1) * 0.4, cos(a) * 1.5); s.scale.set(0.6, 1.5, 0.6); }
  p.halo = part(p.torso, gTor(0.85, 0.04), M.glow, 0, 1.25, 0); p.halo.rotation.x = PI / 2;
  makeShield(e, o.shR, o.glow, lh * 0.5 + 1.2);
  return M;
}
function ascAnim(e, dt, cast) {
  const p = e.parts, s = sin(e.ph) * 0.65 * e.mv;
  p.legL.rotation.x = s; p.legR.rotation.x = -s;
  p.torso.position.y = p.torso.userData.y0 === undefined ? (p.torso.userData.y0 = p.torso.position.y) : p.torso.userData.y0;
  p.torso.position.y += abs(sin(e.ph)) * 0.08 * e.mv + sin(e.t * 2 + e.seed) * 0.06;
  p.orb.rotation.y += dt * (1.4 + cast * 4); p.halo.rotation.z += dt * (1 + cast * 5);
  const c = 1 + 0.12 * sin(e.t * 5 + e.seed) + 0.4 * cast; p.core.scale.setScalar(c);
  const up = -1.5 * cast; p.armL.rotation.x = up + sin(e.ph) * 0.3 * e.mv; p.armR.rotation.x = up - sin(e.ph) * 0.3 * e.mv;
  p.armL.rotation.z = 0.15 + cast * 0.5; p.armR.rotation.z = -0.15 - cast * 0.5;
}

// =============================================================== BEASTS
// ------------------------------------------------------------------ RAVAGER (fast four-legged pouncer)
DEFS.ravager = {
  hp: 85, radius: 1.5, speed: 8, scale: 1, rise: 2, muzzle: 0, muzzleY: 1.6, glow: 0xc050ff, death: 'collapse', deathDur: 1.2, stunResist: 0.6,
  spore: 0x8fd24a, spore2: 0x9a4ad0, flesh: 0x6a4a6e,
  build(e) {
    const M = mats(e, 0x5e4262, 0xcdbf9f, 0xc050ff), b = e.body, p = e.parts;
    p.torso = pivot(b, 0, 1.75, 0);
    part(p.torso, gBox(1.5, 1.25, 2.5), M.body).rotation.x = -0.1;
    const hump = part(p.torso, gSph(1.0, 0), M.body, 0.15, 0.55, -0.35); hump.scale.set(1.0, 0.95, 1.35);
    for (let i = 0; i < 5; i++) part(p.torso, gCone(0.2 + (i % 2) * 0.08, 0.8 + (i === 2 ? 0.5 : 0), 4), M.dark, (i % 2 ? 0.14 : -0.12), 1.1 - i * 0.04, -0.9 + i * 0.5).rotation.x = -0.35;
    part(p.torso, gBox(0.12, 0.1, 2.0), M.glow, 0, 0.7, 0.05);
    part(p.torso, gBox(0.08, 0.5, 0.9), M.glow, 0.78, 0, 0.2);
    p.head = pivot(p.torso, 0, 0.15, 1.35);
    part(p.head, gBox(0.85, 0.75, 1.1), M.body, 0, 0, 0.35);
    p.jaw = pivot(p.head, 0, -0.28, 0.55);
    part(p.jaw, gBox(0.65, 0.18, 1.0), M.dark, 0, 0, 0.3);
    for (let i = 0; i < 3; i++) part(p.jaw, gCone(0.07, 0.3, 4), M.dark, -0.22 + i * 0.22, 0.2, 0.7);
    part(p.head, gBox(0.16, 0.1, 0.1), M.glow, -0.28, 0.18, 0.92); part(p.head, gBox(0.16, 0.1, 0.1), M.glow, 0.28, 0.18, 0.92);
    part(p.head, gCone(0.16, 1.2, 5), M.dark, -0.4, 0.6, 0.1).rotation.set(-0.3, 0, 0.5);
    part(p.head, gCone(0.14, 0.4, 5), M.dark, 0.4, 0.5, 0.1).rotation.z = -0.4;
    p.legs = [];
    for (let i = 0; i < 4; i++) {
      const fr = i < 2, lg = pivot(b, (i & 1 ? 0.85 : -0.85), 1.5, fr ? 0.9 : -0.9), hh = fr ? 1.5 : 1.35;
      part(lg, gBox(fr ? 0.5 : 0.45, hh, 0.5), M.body, 0, -hh / 2, 0);
      part(lg, gCone(0.14, 0.5, 4), M.dark, 0, -hh - 0.1, 0.25).rotation.x = PI; p.legs.push(lg);
    }
    p.armBig = pivot(p.torso, -1.0, 0.2, 1.0);
    part(p.armBig, gBox(0.55, 1.8, 0.6), M.body, 0, -0.8, 0.1);
    for (let i = -1; i <= 1; i++) part(p.armBig, gCone(0.1, 0.9, 4), M.dark, i * 0.18, -1.95, 0.3).rotation.x = PI;
    p.tail = pivot(p.torso, 0, 0.1, -1.3);
    part(p.tail, gBox(0.3, 0.3, 1.8), M.body, 0, 0, -0.9);
    part(p.tail, gCone(0.2, 0.8, 4), M.glow, 0, 0, -2.1).rotation.x = -PI / 2;
    e.biteCd = 0; e.lx = 0; e.lz = 0;
  },
  think(e, dt, ctx) {
    if (e.biteCd > 0) e.biteCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.6; return; }
    switch (e.state) {
      case 0: { // stalk / circle
        const fwd = (e.td > 14 || !e.los) ? 1 : (e.td < 7 ? -0.5 : 0.15);
        e.flipT = (e.flipT === undefined ? 1.5 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 1 + R(ctx) * 1.5; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.9, e.tnz * fwd + e.tnx * e.dir * 0.9, e.def.speed, dt);
        e.face(7, dt);
        if (e.sees && e.td < e.radius + e.tgt.radius + 0.9 && !(e.biteCd > 0)) { e.biteCd = 0.8; e.tgt.takeDamage(8 * e.dmgMul, e); fx(ctx, 'spark', e.pos.x + e.tnx * 1.5, e.pos.z + e.tnz * 1.5, { color: 0xc050ff, y: 1.2 }); }
        e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td > 5 && e.td < 20) { e.state = 1; e.st = 0.75; }
        break;
      }
      case 1: { // crouch: landing mark tracks, then locks
        e.st -= dt; e.k = 1 - e.st / 0.75; e.face(9, dt);
        if (e.st > 0.3) { e.lx = e.tgt.pos.x + e.tvx * 0.35; e.lz = e.tgt.pos.z + e.tvz * 0.35; }
        let dx = e.lx - e.pos.x, dz = e.lz - e.pos.z; const d = sqrt(dx * dx + dz * dz) || 1;
        if (d > 20) { e.lx = e.pos.x + dx / d * 20; e.lz = e.pos.z + dz / d * 20; }
        e.showRing(0, e.lx, e.lz, 3.4, e.k, e.st > 0.3 ? 0xc050ff : 0xffffff);
        if (e.st <= 0) {
          e.hideRing(0); e.state = 2; e.st = 0; e.sx = e.pos.x; e.sz = e.pos.z; e.leapU = 0;
          e.leapT = clamp(sqrt((e.lx - e.sx) ** 2 + (e.lz - e.sz) ** 2) / 24, 0.35, 0.8); e.yaw = atan2(e.lx - e.sx, e.lz - e.sz);
        }
        break;
      }
      case 2: { // leap
        e.st += dt; e.k = 0.7; const u = clamp(e.st / e.leapT, 0, 1); e.leapU = u;
        e.pos.x = e.sx + (e.lx - e.sx) * u; e.pos.z = e.sz + (e.lz - e.sz) * u;
        if (u >= 1) {
          e.leapU = 0; aoeHit(e, ctx, e.pos.x, e.pos.z, 3.4, 20); terrain(ctx, e.pos.x, e.pos.z, 3.4, 30);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 3.2, color: 0x9a4ad0, y: 0.5 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 3.4, color: 0xc050ff });
          fx(ctx, 'smoke', e.pos.x, e.pos.z, { y: 0.5, scale: 1.6, radius: 1.5, color: 0x8fd24a });
          if (ctx.shake) ctx.shake(0.22);
          e.state = 3; e.st = 0.9;
        }
        break;
      }
      case 3: // panting recovery
        e.st -= dt; e.k = 0;
        if (e.st <= 0) { e.state = 0; e.cd = R(ctx) < 0.35 ? 0.4 : 1.8 + R(ctx) * 1.2; }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, g = e.mv, ph = e.ph * 1.15, s = sin(ph) * 0.85 * g, cr = e.state === 1 ? e.k : 0, lp = e.state === 2 ? e.leapU : 0;
    p.legs[0].rotation.x = s; p.legs[3].rotation.x = s; p.legs[1].rotation.x = -s; p.legs[2].rotation.x = -s;
    if (lp > 0) { p.legs[0].rotation.x = p.legs[1].rotation.x = -1.0; p.legs[2].rotation.x = p.legs[3].rotation.x = 0.9; }
    p.torso.position.y = 1.75 - 0.55 * cr + abs(sin(ph)) * 0.18 * g + (lp > 0 ? 0.2 : 0);
    p.torso.rotation.x = 0.15 * cr - 0.25 * lp + sin(ph) * 0.06 * g;
    p.torso.scale.y = 1 + 0.035 * sin(e.t * 2.2 + e.seed);
    p.head.rotation.x = 0.3 * cr + (e.state === 3 ? 0.35 : 0);
    p.jaw.rotation.x = 0.15 + 0.35 * cr + (lp > 0 ? 0.5 : 0) + 0.1 * sin(e.t * 2.4) * (1 - g);
    p.tail.rotation.y = sin(ph + 1) * 0.4 * (0.3 + g); p.tail.rotation.x = -0.3 * cr;
    p.armBig.rotation.x = -0.3 * cr + sin(ph) * 0.4 * g - lp * 1.2;
    if (lp > 0) e.body.position.y += sin(lp * PI) * 3.2;
  },
};

// ------------------------------------------------------------------ GORGER (acid lobber, leaves pools)
function updateGlobs(e, dt, ctx) {
  const G = e.shells;
  for (let i = 0; i < G.length; i++) {
    const g = G[i]; if (!g.on) continue;
    g.t += dt; if (g.t < 0) { g.mesh.visible = false; continue; }
    const u = clamp(g.t / g.dur, 0, 1), x = g.sx + (g.tx - g.sx) * u, z = g.sz + (g.tz - g.sz) * u;
    g.mesh.visible = true; g.mesh.position.set(x - e.pos.x, 2.0 + sin(u * PI) * 9, z - e.pos.z);
    e.showRing(g.ring, g.tx, g.tz, 3.2, u, 0x7dff3a);
    if (u >= 1) {
      g.on = false; g.mesh.visible = false; e.hideRing(g.ring);
      fx(ctx, 'explosion', g.tx, g.tz, { radius: 3, color: 0x7dff3a, y: 0.6 }); fx(ctx, 'smoke', g.tx, g.tz, { y: 0.6, scale: 1.6, radius: 1.6, color: 0x6ad02a });
      aoeHit(e, ctx, g.tx, g.tz, 3.0, 14); terrain(ctx, g.tx, g.tz, 3, 25);
      for (let k = 0; k < e.pools.length; k++) { const pl = e.pools[k]; if (!pl.on) { pl.on = true; pl.x = g.tx; pl.z = g.tz; pl.t = 0; pl.acc = 0; pl.mesh.visible = true; break; } }
    }
  }
  for (let i = 0; i < e.pools.length; i++) {
    const pl = e.pools[i]; if (!pl.on) continue;
    pl.t += dt; if (pl.t >= pl.life) { pl.on = false; pl.mesh.visible = false; continue; }
    pl.acc += dt; if (pl.acc >= 0.5 && e.alive) { pl.acc -= 0.5; aoeHit(e, ctx, pl.x, pl.z, 3.0, 4); if (R(ctx) < 0.4) fx(ctx, 'smoke', pl.x + (R(ctx) - 0.5) * 3, pl.z + (R(ctx) - 0.5) * 3, { y: 0.4, scale: 1, color: 0x6ad02a }); }
    pl.mesh.position.set(pl.x - e.pos.x, 0.1, pl.z - e.pos.z);
    const s = 3.2 * clamp(pl.t / 0.35, 0, 1); pl.mesh.scale.set(s, 1, s);
    pl.mat.opacity = 0.5 * clamp((pl.life - pl.t) / 1.2, 0, 1) * (0.85 + 0.15 * sin(e.t * 6 + i));
  }
}
DEFS.gorger = {
  hp: 140, radius: 2.0, speed: 2.8, scale: 1, rise: 3, muzzle: 2.2, muzzleY: 2.2, glow: 0x8dff40, death: 'collapse', deathDur: 1.3,
  spore: 0x8dff40, spore2: 0x9a4ad0, flesh: 0x587a40,
  build(e) {
    const M = mats(e, 0x587a40, 0xb8c08a, 0x8dff40), b = e.body, p = e.parts;
    p.legs = [];
    for (let i = 0; i < 4; i++) {
      const fr = i < 2, lg = pivot(b, (i & 1 ? 1.15 : -1.15), 1.5, fr ? 1.0 : -1.1);
      part(lg, gBox(fr ? 0.85 : 0.75, 1.5, fr ? 0.9 : 0.8), M.body, 0, -0.7, 0);
      part(lg, gBox(fr ? 1.1 : 0.9, 0.3, 1.2), M.dark, 0, -1.4, 0.2); p.legs.push(lg);
    }
    p.torso = pivot(b, 0, 2.5, 0);
    const bd = part(p.torso, gSph(1.6, 1), M.body); bd.scale.set(1.15, 0.95, 1.3);
    p.sac = part(p.torso, gSph(1.1, 1), M.glow, 0.35, 1.2, -0.7);
    p.sacs = [[-0.9, 0.95, -0.9, 0.45], [1.35, 0.5, 0.1, 0.4], [-0.3, 1.5, 0.5, 0.33]].map((q) => part(p.torso, gSph(q[3], 0), M.glow, q[0], q[1], q[2]));
    for (let i = 0; i < 4; i++) part(p.torso, gBox(0.22, 1.0, 0.7), M.dark, (i & 1 ? 1.65 : -1.65), 0.2 - (i >> 1) * 0.1, -0.5 + (i >> 1) * 1.0).rotation.z = (i & 1 ? -0.25 : 0.25);
    part(p.torso, gCone(0.3, 1.0, 5), M.dark, -0.9, 1.45, 0.3).rotation.z = 0.3;
    p.head = pivot(p.torso, 0, -0.2, 1.8);
    part(p.head, gBox(1.3, 0.9, 1.4), M.body, 0, 0, 0.2);
    p.jaw = pivot(p.head, 0, -0.35, 0.6);
    part(p.jaw, gBox(1.1, 0.3, 1.2), M.dark, 0, -0.1, 0.2); part(p.jaw, gBox(0.8, 0.1, 0.8), M.glow, 0, 0.1, 0.3);
    for (let i = 0; i < 2; i++) part(p.head, gCone(0.12, 0.6, 4), M.dark, i ? 0.4 : -0.4, -0.4, 0.9).rotation.x = PI;
    part(p.head, gSph(0.22, 0), M.glow, -0.35, 0.3, 0.85); part(p.head, gSph(0.12, 0), M.glow, 0.4, 0.25, 0.85);
    e.novaCd = 3;
    e.shells = []; e.shellFn = updateGlobs;
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(gSph(0.55, 0), GLOB_MAT); m.visible = false; e.tel.add(m); e.shells.push({ on: false, mesh: m, t: 0, dur: 1.4, sx: 0, sz: 0, tx: 0, tz: 0, ring: i }); }
    e.pools = [];
    for (let i = 0; i < 4; i++) {
      const pm = new THREE.MeshBasicMaterial({ color: 0x7dff3a, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }); e.mats.push(pm);
      const m = new THREE.Mesh(gDisc, pm); m.visible = false; e.tel.add(m); e.pools.push({ on: false, mesh: m, mat: pm, x: 0, z: 0, t: 0, life: 5.5, acc: 0 });
    }
  },
  think(e, dt, ctx) {
    updateGlobs(e, dt, ctx);
    if (e.novaCd > 0) e.novaCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.4; return; }
    switch (e.state) {
      case 0: {
        const fwd = (e.td > 20 || !e.los) ? 1 : (e.td < 11 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.3, e.tnz * fwd + e.tnx * e.dir * 0.3, e.def.speed, dt);
        e.face(2.5, dt); e.cd -= dt;
        if (e.sees && e.td < 8 && e.novaCd <= 0) { e.state = 3; e.st = 0.9; }
        else if (e.cd <= 0 && e.sees && e.los && e.td < 34 && e.td > 5) { e.state = 1; e.st = 0.9; }
        break;
      }
      case 1: { // swell, aim ring on predicted spot
        e.st -= dt; e.k = 1 - e.st / 0.9; e.face(2.5, dt);
        const lead = e.td / 14;
        if (e.st > 0.25) { e.lx = e.tgt.pos.x + e.tvx * lead * 0.8; e.lz = e.tgt.pos.z + e.tvz * lead * 0.8; }
        e.showRing(3, e.lx, e.lz, 3.2, e.k, 0x7dff3a);
        if (e.st <= 0) {
          e.hideRing(3);
          for (let i = 0, n = 0; i < e.shells.length && n < 2; i++) {
            const g = e.shells[i]; if (g.on) continue;
            const a = R(ctx) * TAU, rr = n === 0 ? 0 : 3.5 + R(ctx) * 2;
            g.sx = e.pos.x + sin(e.yaw) * 1.8; g.sz = e.pos.z + cos(e.yaw) * 1.8; g.tx = e.lx + sin(a) * rr; g.tz = e.lz + cos(a) * rr;
            g.dur = clamp(sqrt((g.tx - g.sx) ** 2 + (g.tz - g.sz) ** 2) / 14, 0.9, 1.8); g.t = -n * 0.4; g.on = true; n++;
          }
          e.recoil = 1; if (ctx.shake) ctx.shake(0.1);
          e.state = 0; e.cd = 3.2 + R(ctx) * 1.2;
        }
        break;
      }
      case 3: // acid belch ring
        e.st -= dt; e.k = 1 - e.st / 0.9; e.face(2, dt); e.showRing(4, e.pos.x, e.pos.z, 6.5, e.k, 0x7dff3a);
        if (e.st <= 0) {
          e.hideRing(4); aoeHit(e, ctx, e.pos.x, e.pos.z, 4.2, 14);
          const off = R(ctx) * TAU; for (let i = 0; i < 8; i++) fire(e, ctx, off + i * TAU / 8, 12, 9, O_SPIT, 0x7dff3a);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 4, color: 0x7dff3a, y: 1.2 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 6.5, color: 0x7dff3a });
          if (ctx.shake) ctx.shake(0.25);
          e.state = 0; e.novaCd = 7 + R(ctx) * 3; e.cd = 1.2;
        }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph * 0.8) * 0.45 * e.mv, sw = e.state === 1 ? e.k : (e.state === 3 ? e.k : 0);
    p.legs[0].rotation.x = s; p.legs[3].rotation.x = s; p.legs[1].rotation.x = -s; p.legs[2].rotation.x = -s;
    p.sac.scale.setScalar(1 + 0.06 * sin(e.t * 3 + e.seed) + 0.45 * sw);
    p.sacs[0].scale.setScalar(1 + 0.12 * sin(e.t * 4.1)); p.sacs[1].scale.setScalar(1 + 0.12 * sin(e.t * 3.3 + 1)); p.sacs[2].scale.setScalar(1 + 0.12 * sin(e.t * 5 + 2));
    p.torso.position.y = 2.5 + abs(sin(e.ph * 0.8)) * 0.1 * e.mv + sin(e.t * 1.5 + e.seed) * 0.05 - 0.2 * sw;
    p.torso.scale.y = 1 + 0.03 * sin(e.t * 1.6 + e.seed); p.torso.rotation.x = -0.12 * sw;
    p.head.rotation.x = 0.2 * sw + (e.recoil > 0 ? -0.3 * e.recoil : 0);
    p.jaw.rotation.x = 0.1 + 0.5 * sw + e.recoil * 0.5;
  },
};

// ------------------------------------------------------------------ BONECASTER (Bone Horror: ground spike lines)
DEFS.bonecaster = {
  hp: 130, radius: 1.8, speed: 3.6, scale: 1, rise: 4, muzzle: 2, muzzleY: 4, glow: 0xc050ff, death: 'collapse', deathDur: 1.3,
  spore: 0xb090ff, spore2: 0x8fd24a, flesh: 0x8a8478,
  build(e) {
    const M = mats(e, 0x8a8478, BONE_COL, 0xc050ff), b = e.body, p = e.parts;
    p.legL = pivot(b, -0.7, 3.2, 0); p.legR = pivot(b, 0.7, 3.2, 0);
    for (const l of [p.legL, p.legR]) {
      part(l, gBox(0.38, 1.7, 0.42), M.body, 0, -0.8, 0.1).rotation.x = 0.25;
      part(l, gBox(0.32, 1.7, 0.36), M.dark, 0, -2.2, 0.1).rotation.x = -0.3;
      part(l, gCone(0.2, 0.7, 4), M.dark, 0, -1.6, -0.45).rotation.x = -PI / 2 - 0.3;
      part(l, gBox(0.5, 0.15, 0.9), M.body, 0, -3.1, 0.3);
    }
    p.torso = pivot(b, 0, 4.1, 0);
    part(p.torso, gBox(0.9, 0.5, 0.7), M.body, 0, -0.6, 0);
    part(p.torso, gBox(0.3, 1.8, 0.3), M.dark, 0, 0.5, -0.2);
    for (let i = 0; i < 4; i++) {
      const y = -0.1 + i * 0.4, w = 1.0 - Math.abs(i - 1.2) * 0.12;
      part(p.torso, gBox(0.12, 0.14, 0.9), M.dark, -w, y, 0.2).rotation.z = 0.2;
      part(p.torso, gBox(0.12, 0.14, 0.9), M.dark, w, y, 0.2).rotation.z = -0.2;
      part(p.torso, gBox(w * 2, 0.12, 0.12), M.dark, 0, y, 0.62);
    }
    p.core = part(p.torso, gSph(0.4, 1), M.glow, 0, 0.35, 0.1);
    for (let i = 0; i < 4; i++) part(p.torso, gCone(0.14, 0.7 + (i % 2) * 0.5, 4), M.dark, (i - 1.5) * 0.12, 1.0 + i * 0.1, -0.35).rotation.x = -0.4;
    p.head = pivot(p.torso, 0, 1.5, 0.35);
    part(p.head, gBox(0.85, 0.75, 1.0), M.dark, 0, 0, 0.1); part(p.head, gBox(0.55, 0.25, 0.7), M.dark, 0, -0.45, 0.4);
    part(p.head, gBox(0.18, 0.12, 0.1), M.glow, -0.22, 0.1, 0.62); part(p.head, gBox(0.18, 0.12, 0.1), M.glow, 0.22, 0.1, 0.62);
    part(p.head, gCone(0.14, 1.6, 4), M.dark, -0.5, 0.8, -0.1).rotation.z = 0.5;
    part(p.head, gCone(0.14, 1.0, 4), M.dark, 0.5, 0.6, -0.1).rotation.z = -0.4;
    part(p.head, gCone(0.1, 0.7, 4), M.dark, 0.1, 0.7, -0.3).rotation.x = -0.4;
    p.armR = pivot(p.torso, 1.45, 0.7, 0.2);   // heavy blade arm
    part(p.armR, gBox(0.5, 2.0, 0.5), M.body, 0, -0.9, 0.2);
    for (let i = -1; i <= 1; i++) part(p.armR, gCone(0.12, 1.5, 4), M.dark, i * 0.2, -2.3, 0.45).rotation.x = PI - 0.3;
    p.armL = pivot(p.torso, -1.2, 0.7, 0.2);   // withered arm clutching a shard
    part(p.armL, gBox(0.25, 1.6, 0.25), M.body, 0, -0.7, 0.2);
    part(p.armL, gSph(0.22, 0), M.glow, 0, -1.6, 0.4);
    e.spikes = [];
    const sm = new THREE.MeshLambertMaterial({ color: BONE_COL, flatShading: true }); e.mats.push(sm);
    for (let i = 0; i < 30; i++) { const m = new THREE.Mesh(gCone(0.5, 2.6, 5), sm); m.visible = false; e.tel.add(m); e.spikes.push({ m, on: false, t: 0, wx: 0, wz: 0, d: 0 }); }
    e.pat = 0; e.lns = [{}, {}, {}, {}, {}]; e.nl = 0; e.lock = false;
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.4; return; }
    switch (e.state) {
      case 0: {
        const fwd = (e.td > 21 || !e.los) ? 1 : (e.td < 13 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.5, e.tnz * fwd + e.tnx * e.dir * 0.5, fwd < 0 ? 5 : e.def.speed, dt);
        e.face(3.5, dt); e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td < 30) { e.state = 1; e.st = 1.0; e.pat ^= 1; e.lock = false; }
        break;
      }
      case 1: { // line telegraphs; they lock in for the last 0.35 s
        e.st -= dt; e.k = 1 - e.st / 1.0;
        if (e.st > 0.35) e.yaw = turnToward(e.yaw, e.tyaw, 3 * dt);
        else if (!e.lock) e.lock = true;
        const yaw = e.yaw, L0 = clamp(e.td + 6, 12, 26), col = e.lock ? 0xffffff : 0xc050ff;
        if (e.pat === 0) {
          e.nl = 3;
          for (let i = 0; i < 3; i++) { const l = e.lns[i]; l.ox = 0; l.oz = 0; l.yaw = yaw + (i - 1) * 0.3; l.len = clipLen(e, ctx, e.pos.x + sin(l.yaw) * 1.5, e.pos.z + cos(l.yaw) * 1.5, l.yaw, L0); l.w = 1.5; }
        } else {
          e.nl = 5;
          for (let i = 0; i < 5; i++) { const l = e.lns[i], o = (i - 2) * 3.2; l.ox = cos(yaw) * o; l.oz = -sin(yaw) * o; l.yaw = yaw; l.len = clipLen(e, ctx, e.pos.x + l.ox + sin(yaw) * 1.5, e.pos.z + l.oz + cos(yaw) * 1.5, yaw, L0); l.w = 1.4; }
        }
        for (let i = 0; i < e.nl; i++) {
          const l = e.lns[i]; e.showLine(i, l.yaw, l.len, l.w, e.k, col, 1.5);
          const m = e._lines[i].mesh; m.position.x += l.ox; m.position.z += l.oz;
        }
        e.armPose = e.k;
        if (e.st <= 0) {
          for (let i = 0; i < e.nl; i++) {
            const l = e.lns[i], sx = e.pos.x + l.ox + sin(l.yaw) * 1.5, sz = e.pos.z + l.oz + cos(l.yaw) * 1.5;
            lineHit(e, ctx, sx, sz, l.yaw, l.len, l.w, 17);
            for (let d = 1.5, k = 0; d < l.len; d += 2.6, k++) {
              const sp = e.spikes.find((s) => !s.on); if (!sp) break;
              sp.on = true; sp.t = -k * 0.04; sp.wx = sx + sin(l.yaw) * d + (R(ctx) - 0.5) * 0.6; sp.wz = sz + cos(l.yaw) * d + (R(ctx) - 0.5) * 0.6; sp.m.rotation.set((R(ctx) - 0.5) * 0.4, R(ctx) * TAU, (R(ctx) - 0.5) * 0.4);
              if (k % 2 === 0) fx(ctx, 'debris', sp.wx, sp.wz, { count: 3, scale: 0.5, color: BONE_COL, y: 0.5 });
            }
            e.hideLine(i);
          }
          if (ctx.shake) ctx.shake(0.15);
          e.state = 2; e.st = 0.9; e.recoil = 1;
        }
        break;
      }
      case 2:
        e.st -= dt; e.k = 0; e.armPose = 0;
        if (e.st <= 0) { e.state = 0; e.cd = 2.2 + R(ctx) * 1.2; }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph * 0.7) * 0.55 * e.mv, ap = e.state === 1 ? (e.armPose || 0) : 0;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 4.1 + abs(sin(e.ph * 0.7)) * 0.12 * e.mv + sin(e.t * 1.6 + e.seed) * 0.05;
    p.torso.scale.y = 1 + 0.02 * sin(e.t * 1.7 + e.seed); p.torso.rotation.x = 0.1 + 0.15 * ap + (e.state === 2 ? 0.3 : 0);
    p.armR.rotation.x = -1.6 * ap + (e.state === 2 ? 0.8 : 0); p.armL.rotation.x = -0.8 * ap + sin(e.t * 2) * 0.05;
    p.head.rotation.x = -0.15 * ap + (e.state === 2 ? 0.3 : 0);
    p.core.scale.setScalar(1 + 0.15 * sin(e.t * 4) + 0.5 * ap);
    for (let i = 0; i < e.spikes.length; i++) {
      const sp = e.spikes[i]; if (!sp.on) continue;
      sp.t += dt; if (sp.t < 0) { sp.m.visible = false; continue; }
      if (sp.t > 1.05) { sp.on = false; sp.m.visible = false; continue; }
      const h = sp.t < 0.12 ? sp.t / 0.12 : (sp.t < 0.7 ? 1 : mx(0.01, 1 - (sp.t - 0.7) / 0.35));
      sp.m.visible = true; sp.m.scale.set(1, h, 1); sp.m.position.set(sp.wx - e.pos.x, 1.3 * h, sp.wz - e.pos.z);
    }
  },
};

// ------------------------------------------------------------------ BRUTE (ground-pound shockwave + shoulder charge)
DEFS.brute = {
  hp: 360, radius: 2.4, speed: 3.4, scale: 1, rise: 4, muzzle: 0, muzzleY: 3, glow: 0xff8040, death: 'collapse', deathDur: 1.6, stunResist: 0.3,
  spore: 0x9acd50, spore2: 0x9a4ad0, flesh: 0x7a5048,
  build(e) {
    const M = mats(e, 0x7a5048, 0xcabf9c, 0xff8040), b = e.body, p = e.parts;
    p.legL = pivot(b, -1.1, 2.1, 0); p.legR = pivot(b, 1.1, 2.1, 0);
    for (const l of [p.legL, p.legR]) { part(l, gBox(1.25, 2.1, 1.35), M.body, 0, -1.0, 0); part(l, gBox(1.5, 0.4, 2.0), M.dark, 0, -1.95, 0.3); }
    p.torso = pivot(b, 0, 3.4, 0);
    const tb = part(p.torso, gBox(3.3, 2.5, 2.8), M.body); tb.rotation.x = 0.0;
    const hump = part(p.torso, gSph(1.7, 1), M.body, -0.3, 1.0, -0.8); hump.scale.set(1.2, 0.9, 1.0);
    for (let i = 0; i < 4; i++) part(p.torso, gBox(1.0 - i * 0.12, 0.3, 0.9), M.dark, (i - 1.5) * 0.45, 1.8 + (i % 2) * 0.2, -1.4 + i * 0.1).rotation.set(-0.4, 0, (i - 1.5) * 0.15);
    const boils = [[1.4, 1.1, -0.6, 0.45], [-1.5, 0.7, 0.6, 0.35], [0.5, 1.9, -1.0, 0.4], [-0.6, 1.6, 0.4, 0.28]];
    p.boils = boils.map((q) => part(p.torso, gSph(q[3], 0), M.glow, q[0], q[1], q[2]));
    p.head = pivot(p.torso, 0.25, 0.7, 1.5);
    part(p.head, gBox(1.2, 0.95, 1.2), M.body, 0, 0, 0.2); part(p.head, gBox(1.0, 0.35, 0.9), M.dark, 0, -0.5, 0.3);
    part(p.head, gCone(0.2, 1.3, 5), M.dark, -0.4, 0.0, 0.8).rotation.set(0.9, 0, 0.3);
    part(p.head, gCone(0.2, 0.5, 5), M.dark, 0.4, -0.1, 0.8).rotation.set(0.9, 0, -0.3);
    part(p.head, gBox(0.22, 0.14, 0.1), M.glow, -0.3, 0.2, 0.82); part(p.head, gBox(0.22, 0.14, 0.1), M.glow, 0.3, 0.2, 0.82);
    p.armL = pivot(p.torso, -2.25, 0.7, 0.2);   // oversized left slab-arm
    part(p.armL, gBox(1.45, 2.4, 1.45), M.body, 0, -1.2, 0.1);
    const fl = part(p.armL, gBox(2.1, 1.9, 2.1), M.body, 0, -2.9, 0.4);
    for (let i = 0; i < 4; i++) part(p.armL, gCone(0.25, 0.8, 4), M.dark, -0.7 + i * 0.47, -2.3, 1.5).rotation.x = PI / 2;
    p.armR = pivot(p.torso, 2.05, 0.5, 0.2);    // smaller right arm
    part(p.armR, gBox(1.0, 2.1, 1.0), M.body, 0, -1.0, 0.1); part(p.armR, gBox(1.45, 1.35, 1.45), M.body, 0, -2.5, 0.3);
    for (let i = 0; i < 3; i++) part(p.armR, gCone(0.18, 0.6, 4), M.dark, -0.4 + i * 0.4, -2.2, 1.1).rotation.x = PI / 2;
    p.arm3 = pivot(p.torso, 0.9, -0.5, 1.35);   // vestigial third arm
    part(p.arm3, gBox(0.3, 1.5, 0.3), M.body, 0, -0.7, 0.2); part(p.arm3, gCone(0.14, 0.7, 4), M.dark, 0, -1.7, 0.3).rotation.x = PI;
    e.poundCd = 3; e.chCd = 5; e.sw = 0;
  },
  think(e, dt, ctx) {
    if (e.poundCd > 0) e.poundCd -= dt; if (e.chCd > 0) e.chCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.3; return; }
    switch (e.state) {
      case 0: {
        const fwd = e.td > 5 || !e.los ? 1 : 0;
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.2, e.tnz * fwd + e.tnx * e.dir * 0.2, e.def.speed, dt);
        e.face(2.4, dt);
        if (e.sees && e.td < 10 && e.poundCd <= 0) { e.state = 3; e.st = 1.1; }
        else if (e.sees && e.los && e.td > 8 && e.td < 26 && e.chCd <= 0) { e.state = 1; e.st = 0.95; }
        break;
      }
      case 1: // charge wind-up: tracks, locks the last 0.35 s
        e.st -= dt; e.k = 1 - e.st / 0.95;
        if (e.st > 0.35) e.yaw = turnToward(e.yaw, e.tyaw, 5 * dt);
        e.showLine(0, e.yaw, clipLen(e, ctx, e.pos.x, e.pos.z, e.yaw, 22), 4.6, e.k, e.st > 0.35 ? 0xff8040 : 0xffffff);
        if (e.st <= 0) { e.hideLine(0); e.state = 2; e.trav = 0; e.n = 0; e.hitL.length = 0; e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); }
        break;
      case 2: { // shoulder charge
        e.k = 0.7; const step = 19 * dt;
        if (e.n > 0 && e.bumped) e.trav = 99;
        e.n++; e.pos.x += e.dvx * step; e.pos.z += e.dvz * step; e.trav += step; e._want += step;
        if (contact(e, ctx, 24, 0.4)) { fx(ctx, 'spark', e.pos.x + e.dvx * 2, e.pos.z + e.dvz * 2, { color: 0xff8040, y: 2 }); if (ctx.shake) ctx.shake(0.3); }
        if (R(ctx) < dt * 10) fx(ctx, 'smoke', e.pos.x, e.pos.z, { y: 0.5, scale: 1.2, radius: 1.2, color: 0x8a7a68 });
        if (e.trav >= 22) {
          const crash = e.bumped || e.trav >= 90;
          e.state = 4; e.st = crash ? 1.8 : 0.9; e.chCd = 6 + R(ctx) * 3;
          if (crash) { if (ctx.shake) ctx.shake(0.45); fx(ctx, 'explosion', e.pos.x + e.dvx * 2, e.pos.z + e.dvz * 2, { radius: 2.6, color: 0x9acd50, y: 1.5 }); aoeHit(e, ctx, e.pos.x + e.dvx * 2.5, e.pos.z + e.dvz * 2.5, 3, 10); }
        }
        break;
      }
      case 3: // ground-pound wind-up
        e.st -= dt; e.k = 1 - e.st / 1.1; e.face(2, dt);
        e.showRing(0, e.pos.x, e.pos.z, 6.8, e.k, 0xff8040); e.showRing(1, e.pos.x, e.pos.z, 11.5, 0.05, 0xff8040);
        if (e.st <= 0) {
          e.hideRing(0); e.hideRing(1); aoeHit(e, ctx, e.pos.x, e.pos.z, 6.8, 22); terrain(ctx, e.pos.x, e.pos.z, 7, 60);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 6.8, color: 0x9acd50, y: 0.4 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 11.5, life: 0.55, color: 0xff8040 });
          fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 12, scale: 1.1, color: 0x8a7a68, y: 0.6 });
          if (ctx.shake) ctx.shake(0.65);
          e.state = 5; e.st = 0; e.hitL.length = 0; e.poundCd = 6 + R(ctx) * 2;
        }
        break;
      case 5: { // expanding shock ring (matches the fx ring 2.3 -> 11.5 over 0.55 s)
        e.st += dt; e.k = 0; const u = clamp(e.st / 0.55, 0, 1), rr = 2.3 + 9.2 * u, L = targetsOf(ctx);
        for (let i = 0; i < L.length; i++) {
          const a = L[i]; if (!a || !a.alive) continue;
          const dx = a.pos.x - e.pos.x, dz = a.pos.z - e.pos.z, d = sqrt(dx * dx + dz * dz);
          if (abs(d - rr) < 1.5 + a.radius * 0.5 && d > 6.2 && once(e, a)) a.takeDamage(12 * e.dmgMul, e);
        }
        if (u >= 1) { e.state = 4; e.st = 0.7; }
        break;
      }
      case 4: e.st -= dt; e.k = 0; if (e.st <= 0) { e.state = 0; } break;
    }
  },
  anim(e, dt) {
    const p = e.parts, s = sin(e.ph * 0.7) * 0.5 * e.mv, ph = e.ph * 0.7, wu = e.state === 3 ? e.k : 0, ch = e.state === 1 ? e.k : (e.state === 2 ? 1 : 0);
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 3.4 + abs(sin(ph)) * 0.14 * e.mv - 0.5 * ch - (e.state === 3 ? 0.2 * e.k : 0) + (e.state === 4 ? -0.15 : 0);
    p.torso.rotation.z = sin(ph) * 0.07 * e.mv; p.torso.rotation.x = 0.55 * ch + (e.state === 4 ? 0.2 : 0) - 0.2 * wu;
    p.torso.scale.y = 1 + 0.03 * sin(e.t * 1.5 + e.seed);
    const slam = e.state === 5 ? 0.9 : 0;
    p.armL.rotation.x = -2.7 * wu + slam - sin(ph) * 0.35 * e.mv; p.armR.rotation.x = -2.5 * wu + slam + sin(ph) * 0.35 * e.mv;
    p.arm3.rotation.x = sin(e.t * 3) * 0.3; p.head.rotation.x = 0.25 * ch + 0.2 * wu;
    for (let i = 0; i < p.boils.length; i++) p.boils[i].scale.setScalar(1 + 0.15 * sin(e.t * 3 + i * 1.7) + 0.4 * wu);
  },
};

// ------------------------------------------------------------------ TITAN (mini-boss mutant: stomp, swat, roar that rages beasts + calls ravagers)
DEFS.titan = {
  hp: 800, radius: 3.4, speed: 3.0, scale: 1, rise: 6, muzzle: 0, muzzleY: 4, glow: 0xff4060, death: 'collapse', deathDur: 2.2, stunResist: 0.1,
  spore: 0xb060ff, spore2: 0x8fd24a, flesh: 0x6a3030,
  build(e) {
    const M = mats(e, 0x6a3030, 0xd0c4a0, 0xff4060), b = e.body, p = e.parts;
    p.legL = pivot(b, -1.9, 3.2, 0); p.legR = pivot(b, 1.9, 3.2, 0);
    for (const l of [p.legL, p.legR]) { part(l, gBox(2.1, 3.2, 2.3), M.body, 0, -1.5, 0); part(l, gBox(2.6, 0.6, 3.2), M.dark, 0, -3.0, 0.5); }
    p.torso = pivot(b, 0, 5.3, 0);
    part(p.torso, gBox(5.0, 3.5, 4.0), M.body);
    const hump = part(p.torso, gSph(2.8, 1), M.body, -0.6, 1.6, -1.2); hump.scale.set(1.3, 0.9, 1.1);
    for (let i = 0; i < 6; i++) part(p.torso, gBox(1.3 - i * 0.1, 0.35, 1.0), M.dark, (i - 2.5) * 0.7, 3.0 + (i % 3) * 0.25, -2.0 + i * 0.08).rotation.set(-0.5, 0, (i - 2.5) * 0.12);
    const bs = [[2.0, 1.6, -1.9, 0.7], [-2.6, 1.0, -1.5, 0.55], [0.4, 3.0, -2.2, 0.6], [-1.0, 2.4, -2.6, 0.45], [2.6, 0.2, -1.8, 0.4], [-0.4, 1.2, 2.0, 0.35]];
    p.sacs = bs.map((q) => part(p.torso, gSph(q[3], 0), M.glow, q[0], q[1], q[2]));
    for (let i = 0; i < 5; i++) part(p.torso, gCone(0.35, 1.8, 4), M.dark, -3.2 + i * 0.35, 2.6 + (i % 2) * 0.5, 0.2 + (i % 3) * 0.5).rotation.z = 0.4 + i * 0.05;   // bony shoulder growth (left)
    part(p.torso, gBox(0.2, 2.4, 0.2), M.glow, 0, 0.2, 2.05);
    p.head = pivot(p.torso, 0.3, 1.5, 2.6);
    part(p.head, gBox(2.2, 1.7, 2.1), M.body, 0, 0, 0.2);
    p.jaw = pivot(p.head, 0, -0.75, 0.9); part(p.jaw, gBox(1.9, 0.55, 1.6), M.dark, 0, -0.1, 0.1);
    part(p.jaw, gCone(0.28, 1.5, 5), M.dark, -0.7, 0.5, 0.8); part(p.jaw, gCone(0.22, 0.8, 5), M.dark, 0.7, 0.3, 0.8);
    for (let i = 0; i < 5; i++) part(p.head, gCone(0.28, 1.2 + (i % 3) * 0.7, 5), M.dark, -0.9 + i * 0.45, 1.0, -0.2).rotation.z = (i - 2) * 0.22;
    part(p.head, gBox(0.4, 0.22, 0.15), M.glow, -0.55, 0.25, 1.28); part(p.head, gBox(0.3, 0.2, 0.15), M.glow, 0.55, 0.2, 1.28); part(p.head, gSph(0.2, 0), M.glow, 0.0, 0.7, 1.2);
    p.armL = pivot(p.torso, -3.3, 0.9, 0.3);
    part(p.armL, gBox(1.9, 3.4, 1.9), M.body, 0, -1.6, 0.2); part(p.armL, gBox(2.6, 2.4, 2.6), M.body, 0, -3.8, 0.6);
    for (let i = 0; i < 4; i++) part(p.armL, gCone(0.32, 1.0, 4), M.dark, -0.9 + i * 0.6, -3.2, 2.0).rotation.x = PI / 2;
    p.armR = pivot(p.torso, 3.1, 0.9, 0.3);
    part(p.armR, gBox(1.6, 3.2, 1.6), M.body, 0, -1.5, 0.2); part(p.armR, gBox(2.1, 2.0, 2.1), M.body, 0, -3.5, 0.5);
    for (let i = 0; i < 3; i++) part(p.armR, gCone(0.28, 0.9, 4), M.dark, -0.6 + i * 0.6, -3.0, 1.7).rotation.x = PI / 2;
    p.armUL = pivot(p.torso, -1.8, 0.2, 1.9); part(p.armUL, gBox(0.6, 2.0, 0.6), M.body, 0, -0.9, 0.2); part(p.armUL, gCone(0.2, 0.9, 4), M.dark, 0, -2.2, 0.3).rotation.x = PI;
    p.armUR = pivot(p.torso, 1.8, 0.2, 1.9); part(p.armUR, gBox(0.5, 1.6, 0.5), M.body, 0, -0.8, 0.2); part(p.armUR, gCone(0.18, 0.7, 4), M.dark, 0, -1.8, 0.3).rotation.x = PI;
    e.stompCd = 4; e.roarCd = 7; e.swatCd = 2; e.spawned = 0;
  },
  think(e, dt, ctx) {
    if (e.stompCd > 0) e.stompCd -= dt; if (e.roarCd > 0) e.roarCd -= dt; if (e.swatCd > 0) e.swatCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.3; return; }
    switch (e.state) {
      case 0: {
        const fwd = e.td > 7 || !e.los ? 1 : 0;
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.15, e.tnz * fwd + e.tnx * e.dir * 0.15, e.def.speed, dt);
        e.face(2.0, dt);
        if (e.sees && e.td < 13 && e.stompCd <= 0) { e.state = 1; e.st = 1.3; }
        else if (e.sees && e.td < 9 && e.swatCd <= 0) { e.state = 4; e.st = 0.75; }
        else if (e.sees && e.td < 32 && e.roarCd <= 0) { e.state = 3; e.st = 1.3; }
        break;
      }
      case 1: // stomp wind-up
        e.st -= dt; e.k = 1 - e.st / 1.3; e.face(1.5, dt);
        e.showRing(0, e.pos.x, e.pos.z, 9, e.k, 0xff4060); e.showRing(1, e.pos.x, e.pos.z, 16, 0.05, 0xff4060);
        if (e.st <= 0) {
          e.hideRing(0); e.hideRing(1); aoeHit(e, ctx, e.pos.x, e.pos.z, 9, 26); terrain(ctx, e.pos.x, e.pos.z, 9, 90);
          fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 9, color: 0xb060ff, y: 0.4 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 16, life: 0.7, color: 0xff4060 });
          fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 18, scale: 1.4, color: 0x8a7a68, y: 0.6 });
          if (ctx.shake) ctx.shake(0.9);
          e.state = 5; e.st = 0; e.hitL.length = 0; e.stompCd = 7 + R(ctx) * 2;
        }
        break;
      case 5: { // expanding shock ring 3.2 -> 16 over 0.7 s
        e.st += dt; e.k = 0; const u = clamp(e.st / 0.7, 0, 1), rr = 3.2 + 12.8 * u, L = targetsOf(ctx);
        for (let i = 0; i < L.length; i++) {
          const a = L[i]; if (!a || !a.alive) continue;
          const dx = a.pos.x - e.pos.x, dz = a.pos.z - e.pos.z, d = sqrt(dx * dx + dz * dz);
          if (abs(d - rr) < 1.6 + a.radius * 0.5 && d > 8.6 && once(e, a)) a.takeDamage(14 * e.dmgMul, e);
        }
        if (u >= 1) { e.state = 6; e.st = 0.9; }
        break;
      }
      case 3: { // roar: expanding ring, then rage + summon
        e.st -= dt; e.k = 1 - e.st / 1.3; e.face(1.5, dt); e.showRing(0, e.pos.x, e.pos.z, 24 * (0.3 + 0.7 * e.k), e.k, 0xb060ff);
        if (R(ctx) < dt * 8) fx(ctx, 'smoke', e.pos.x + sin(e.yaw) * 2.8, e.pos.z + cos(e.yaw) * 2.8, { y: 8, scale: 1.4, color: 0xb060ff });
        if (e.st <= 0) {
          e.hideRing(0); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 24, life: 0.7, color: 0xb060ff }); if (ctx.shake) ctx.shake(0.55);
          for (let i = 0; i < LIVE.length; i++) { const o = LIVE[i]; if (o === e || !o.alive || o.removeMe || !o.def.spore) continue; const dx = o.pos.x - e.pos.x, dz = o.pos.z - e.pos.z; if (dx * dx + dz * dz < 576) { o.rage = 7; fx(ctx, 'ring', o.pos.x, o.pos.z, { radius: o.radius * 2.5, life: 0.5, color: 0xff4060 }); } }
          if (ctx.spawnEnemy && e.spawned < 4) for (let i = 0; i < 2; i++) { const a = e.yaw + PI + (i ? 0.9 : -0.9); ctx.spawnEnemy('ravager', e.pos.x + sin(a) * 6, e.pos.z + cos(a) * 6); e.spawned++; }
          e.state = 6; e.st = 0.8; e.roarCd = 16 + R(ctx) * 4;
        }
        break;
      }
      case 4: { // swat: ring just in front of it
        e.st -= dt; e.k = 1 - e.st / 0.75; e.face(3, dt);
        const cx = e.pos.x + sin(e.yaw) * 4, cz = e.pos.z + cos(e.yaw) * 4;
        e.showRing(0, cx, cz, 5.2, e.k, 0xff4060);
        if (e.st <= 0) {
          e.hideRing(0); aoeHit(e, ctx, cx, cz, 5.2, 20); terrain(ctx, cx, cz, 5, 50);
          fx(ctx, 'explosion', cx, cz, { radius: 4.5, color: 0xb060ff, y: 0.6 }); fx(ctx, 'ring', cx, cz, { radius: 5.2, color: 0xff4060 }); if (ctx.shake) ctx.shake(0.4);
          e.state = 6; e.st = 0.7; e.swatCd = 3.5 + R(ctx) * 1.5;
        }
        break;
      }
      case 6: e.st -= dt; e.k = 0; if (e.st <= 0) e.state = 0; break;
    }
  },
  anim(e, dt) {
    const p = e.parts, ph = e.ph * 0.6, s = sin(ph) * 0.4 * e.mv, wu = e.state === 1 ? e.k : 0, rr = e.state === 3 ? e.k : 0, sw = e.state === 4 ? e.k : 0;
    p.legL.rotation.x = s; p.legR.rotation.x = -s;
    p.torso.position.y = 5.3 + abs(sin(ph)) * 0.16 * e.mv - 0.5 * wu + sin(e.t * 1.4 + e.seed) * 0.06;
    p.torso.rotation.z = sin(ph) * 0.06 * e.mv; p.torso.rotation.x = -0.25 * rr + 0.1 * wu + 0.25 * sw;
    p.torso.scale.y = 1 + 0.025 * sin(e.t * 1.3 + e.seed) + 0.05 * rr;
    const slam = e.state === 5 ? 0.8 : 0;
    p.armL.rotation.x = -2.8 * wu + slam - 1.4 * sw - sin(ph) * 0.3 * e.mv - 0.5 * rr; p.armR.rotation.x = -2.6 * wu + slam + sin(ph) * 0.3 * e.mv - 0.5 * rr;
    p.armL.rotation.z = -0.2 - 0.9 * rr; p.armR.rotation.z = 0.2 + 0.9 * rr;
    p.armUL.rotation.x = sin(e.t * 2.4) * 0.2 - 0.6 * rr; p.armUR.rotation.x = sin(e.t * 2.1 + 1) * 0.2 - 0.6 * rr;
    p.head.rotation.x = -0.4 * rr + 0.15 * wu; p.jaw.rotation.x = 0.1 + 0.8 * rr + 0.06 * sin(e.t * 2);
    for (let i = 0; i < p.sacs.length; i++) p.sacs[i].scale.setScalar(1 + 0.13 * sin(e.t * 2.6 + i * 1.3) + 0.3 * rr);
  },
};

// =============================================================== ASCENDANTS (open-frame mages, energy shield, glass cannons)
// ------------------------------------------------------------------ STORMCALLER: kites, chain lightning, calls lightning strikes
function chainBolt(e, ctx, yaw) {
  const dx = sin(yaw), dz = cos(yaw), sx = e.pos.x + dx * 1.4, sz = e.pos.z + dz * 1.4, len = clipLen(e, ctx, sx, sz, yaw, 28), hit = [];
  lineHit(e, ctx, sx, sz, yaw, len, 1.6, 12, (a) => hit.push(a));
  const f = hit[0];
  zap(e, sx, 3.4, sz, f ? f.pos.x : sx + dx * len, f ? 2.2 : 2.6, f ? f.pos.z : sz + dz * len, 0.3, 0.5);
  fx(ctx, 'spark', f ? f.pos.x : sx + dx * len, f ? f.pos.z : sz + dz * len, { y: 2.2, color: 0x9fe4ff, scale: 1.5 });
  if (f) {
    const L = targetsOf(ctx), vis = [f]; let cur = f;
    for (let j = 0; j < 3; j++) {
      let best = null, bd = 144;
      for (let i = 0; i < L.length; i++) { const a = L[i]; if (!a || !a.alive || vis.indexOf(a) >= 0) continue; const d2 = (a.pos.x - cur.pos.x) ** 2 + (a.pos.z - cur.pos.z) ** 2; if (d2 < bd) { bd = d2; best = a; } }
      if (!best) break;
      best.takeDamage(8 * e.dmgMul * (1 - j * 0.2), e); vis.push(best);
      zap(e, cur.pos.x, 2.4, cur.pos.z, best.pos.x, 2.4, best.pos.z, 0.34, 0.4); fx(ctx, 'spark', best.pos.x, best.pos.z, { y: 2.2, color: 0x9fe4ff }); cur = best;
    }
  }
  if (ctx.shake) ctx.shake(0.1);
}
DEFS.asc_tempest = {
  hp: 45, shield: 60, radius: 1.2, speed: 6.4, scale: 1, rise: 2, muzzle: 1.6, muzzleY: 3, glow: 0x50c0ff, death: 'collapse', deathDur: 1.0,
  build(e) {
    const M = ascBuild(e, { body: 0xc4d8f4, dark: 0x1f2c52, glow: 0x50c0ff, lh: 1.0, orbN: 4, shR: 2.5 }), p = e.parts;
    for (const s of [-1, 1]) { part(p.torso, gCone(0.09, 1.4, 4), M.glow, s * 0.6, 1.0, -0.15).rotation.z = -s * 0.2; part(p.torso, gTor(0.22, 0.03), M.glow, s * 0.62, 0.8, -0.15).rotation.x = PI / 2; }
    makeBolts(e, 0x9fe4ff, 5); e.sites = [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }];
  },
  think(e, dt, ctx) {
    if (!e.tgt) { e.yaw += dt * 0.7; return; }
    switch (e.state) {
      case 0: {
        const fwd = (e.td > 21 || !e.los) ? 1 : (e.td < 12 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 1.5 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 1.2 + R(ctx) * 1.6; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.7, e.tnz * fwd + e.tnx * e.dir * 0.7, fwd < 0 ? 7.5 : e.def.speed, dt);
        e.face(6, dt); e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td < 30) {
          if (R(ctx) < 0.6) { e.state = 1; e.st = 0.85; }
          else {
            e.state = 3; e.st = 1.15;
            const bx = e.tgt.pos.x + e.tvx * 0.8, bz = e.tgt.pos.z + e.tvz * 0.8, sd = R(ctx) < 0.5 ? -1 : 1, px = cos(e.tyaw), pz = -sin(e.tyaw);
            e.sites[0].x = bx; e.sites[0].z = bz; e.sites[1].x = bx + px * 4.5 * sd; e.sites[1].z = bz + pz * 4.5 * sd; e.sites[2].x = bx - px * 4.5 * sd + sin(e.tyaw) * 2; e.sites[2].z = bz - pz * 4.5 * sd + cos(e.tyaw) * 2;
          }
        }
        break;
      }
      case 1: // aimed chain-lightning charge
        e.st -= dt; e.k = 1 - e.st / 0.85;
        if (e.st > 0.3) e.yaw = turnToward(e.yaw, e.tyaw, 6 * dt);
        e.showLine(0, e.yaw, clipLen(e, ctx, e.pos.x, e.pos.z, e.yaw, 28), 1.6, e.k, e.st > 0.3 ? 0x50c0ff : 0xffffff, 1.4);
        if (R(ctx) < dt * 10) fx(ctx, 'spark', e.pos.x + (R(ctx) - 0.5) * 2, e.pos.z + (R(ctx) - 0.5) * 2, { y: 3 + R(ctx), color: 0x9fe4ff });
        if (e.st <= 0) { e.hideLine(0); chainBolt(e, ctx, e.yaw); e.state = 2; e.st = 0.5; e.cd = 2.2 + R(ctx) * 1.4; }
        break;
      case 3: { // storm call
        e.st -= dt; e.k = 1 - e.st / 1.15; e.face(3, dt);
        for (let i = 0; i < 3; i++) e.showRing(i, e.sites[i].x, e.sites[i].z, 2.8, e.k, 0x50c0ff);
        if (e.st <= 0) {
          for (let i = 0; i < 3; i++) {
            const s = e.sites[i]; e.hideRing(i);
            zap(e, s.x, 18, s.z, s.x, 0.2, s.z, 0.35, 0.8); fx(ctx, 'explosion', s.x, s.z, { radius: 2.8, color: 0x9fe4ff, y: 0.8 });
            aoeHit(e, ctx, s.x, s.z, 2.8, 15); terrain(ctx, s.x, s.z, 2.8, 25);
          }
          if (ctx.shake) ctx.shake(0.3);
          e.state = 2; e.st = 0.6; e.cd = 3 + R(ctx) * 1.5;
        }
        break;
      }
      case 2: e.st -= dt; e.k = 0.15; if (e.st <= 0) e.state = 0; break;
    }
  },
  anim(e, dt) { ascAnim(e, dt, e.state === 1 ? e.k : (e.state === 3 ? 0.7 + 0.3 * e.k : 0)); updBolts(e, dt); },
};

// ------------------------------------------------------------------ VEILWALKER: blinks, leaves exploding decoys, backstab bolts
function updateDecoys(e, dt, ctx) {
  const D = e.decoys; if (!D) return;
  for (let i = 0; i < D.length; i++) {
    const d = D[i]; if (!d.on) continue;
    d.t += dt;
    if (d.t >= 2.6) {
      d.on = false; d.g.visible = false; e.hideRing(d.ring);
      if (e.alive) { aoeHit(e, ctx, d.wx, d.wz, 3.4, 14); fx(ctx, 'explosion', d.wx, d.wz, { radius: 3.2, color: 0xb070ff, y: 1.5 }); fx(ctx, 'ring', d.wx, d.wz, { radius: 3.4, color: 0xb070ff }); if (ctx.shake) ctx.shake(0.12); }
      continue;
    }
    d.g.visible = d.t < 0.3 ? sin(d.t * 60) > -0.3 : true; d.g.position.set(d.wx - e.pos.x, 0.15 * sin(d.t * 5), d.wz - e.pos.z); d.g.rotation.y = d.yaw + d.t * 0.4;
    if (d.t > 0.5) e.showRing(d.ring, d.wx, d.wz, 3.4, (d.t - 0.5) / 2.1, 0xb070ff);
  }
}
function veilSpot(e, ctx, behind) {
  const t = e.tgt, dg = ctx.dungeon, tmp = e._tmpP || (e._tmpP = { x: 0, z: 0 });
  const base = t.yaw !== undefined ? t.yaw + PI : atan2(t.pos.x - e.pos.x, t.pos.z - e.pos.z);
  for (let i = 0; i < 12; i++) {
    let x, z;
    if (behind && i < 8) { const a = base + (R(ctx) - 0.5) * (i < 4 ? 0.6 : 2.4), d = 5.5 + R(ctx) * 2; x = t.pos.x + sin(a) * d; z = t.pos.z + cos(a) * d; }
    else { const a = R(ctx) * TAU, d = 13 + R(ctx) * 5; x = t.pos.x + sin(a) * d; z = t.pos.z + cos(a) * d; }
    tmp.x = x; tmp.z = z;
    if (dg) {
      if (dg.collide) { dg.collide(tmp, e.radius + 0.6); if (abs(tmp.x - x) + abs(tmp.z - z) > 0.4) continue; }
      if (dg.los && !dg.los(x, z, t.pos.x, t.pos.z)) continue;
      const b = dg.bounds; if (b && (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2)) continue;
    }
    return tmp;
  }
  return null;
}
function veilVanish(e, ctx, after) {
  if (after === 0) { const s = veilSpot(e, ctx, false); if (!s) { e.blinkCd = 1; return; } e.dest.x = s.x; e.dest.z = s.z; }
  for (let i = 0; i < e.decoys.length; i++) { const d = e.decoys[i]; if (!d.on) { d.on = true; d.t = 0; d.wx = e.pos.x; d.wz = e.pos.z; d.yaw = e.yaw; d.g.visible = true; break; } }
  fx(ctx, 'spark', e.pos.x, e.pos.z, { y: 2.5, color: 0xb070ff, scale: 2 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 2.5, life: 0.35, color: 0xb070ff });
  e.state = 5; e.st = 0.22; e.after = after; e.blinkCd = 4.5;
}
DEFS.asc_veil = {
  hp: 40, shield: 55, radius: 1.2, speed: 6.2, scale: 1, rise: 2, muzzle: 1.6, muzzleY: 3, glow: 0xb070ff, death: 'collapse', deathDur: 1.0,
  build(e) {
    const M = ascBuild(e, { body: 0xd8cff0, dark: 0x2a1a4a, glow: 0xb070ff, lh: 1.05, orbN: 3, shR: 2.5 }), p = e.parts;
    M.body.transparent = M.dark.transparent = M.glow.transparent = true;
    const rb = new THREE.MeshBasicMaterial({ color: 0x8a50e0, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }); e.mats.push(rb);
    p.rib = [];
    for (let i = 0; i < 3; i++) { const r = pivot(p.torso, (i - 1) * 0.5, 0.7, -0.3); part(r, gBox(0.22, 2.4 + (i & 1) * 0.5, 0.04), rb, 0, -1.2, 0); p.rib.push(r); }
    const gm = new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }); e.mats.push(gm);
    e.decoys = [];
    for (let i = 0; i < 2; i++) {
      const g = new THREE.Group(); g.visible = false;
      part(g, gBox(0.22, 2.3, 0.22), gm, -0.45, 1.15, 0); part(g, gBox(0.22, 2.3, 0.22), gm, 0.45, 1.15, 0);
      part(g, gBox(1.0, 1.4, 0.5), gm, 0, 3.0, 0); part(g, gSph(0.3, 0), gm, 0, 4.0, 0); part(g, gBox(0.2, 1.4, 0.2), gm, -0.85, 2.9, 0); part(g, gBox(0.2, 1.4, 0.2), gm, 0.85, 2.9, 0);
      e.tel.add(g); e.decoys.push({ g, on: false, t: 0, wx: 0, wz: 0, yaw: 0, ring: 3 + i });
    }
    e.shells = []; e.shellFn = updateDecoys; e.dest = { x: 0, z: 0 }; e.blinkCd = 2; e.after = 0;
  },
  onBreak(e) { e.fade = 1; },
  think(e, dt, ctx) {
    updateDecoys(e, dt, ctx);
    if (e.blinkCd > 0) e.blinkCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.6; return; }
    switch (e.state) {
      case 0: {
        const fwd = (e.td > 17 || !e.los) ? 1 : (e.td < 9 ? -0.8 : 0);
        e.flipT = (e.flipT === undefined ? 1.5 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 1 + R(ctx) * 1.5; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.8, e.tnz * fwd + e.tnx * e.dir * 0.8, e.def.speed, dt);
        e.face(7, dt);
        if (e.blinkCd <= 0 && e.sees && (e.td < 6.5 || ((e.flash > 0.9 || e.shFl > 0.9) && R(ctx) < 0.5))) { veilVanish(e, ctx, 0); break; }
        e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td < 26) {
          const s = veilSpot(e, ctx, true);
          if (s) { e.dest.x = s.x; e.dest.z = s.z; e.state = 1; e.st = 0.8; } else e.cd = 1;
        }
        break;
      }
      case 1: // mark the strike spot, then vanish
        e.st -= dt; e.k = 1 - e.st / 0.8; e.face(6, dt); e.showRing(1, e.dest.x, e.dest.z, 2.4, e.k, 0xb070ff);
        if (e.st <= 0) { e.hideRing(1); veilVanish(e, ctx, 2); }
        break;
      case 5: // dissolving
        e.st -= dt; e.fade = clamp(e.st / 0.22, 0, 1); if (e.fade < 0.5) e.invuln = 0.1;
        if (e.st <= 0) {
          e.pos.x = e.dest.x; e.pos.z = e.dest.z; e.fade = 0; e.invuln = 0.1;
          fx(ctx, 'spark', e.pos.x, e.pos.z, { y: 2.5, color: 0xb070ff, scale: 2 }); fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 2.5, life: 0.35, color: 0xb070ff });
          e.yaw = e.tyaw; e.state = 6; e.st = 0.22;
        }
        break;
      case 6: // re-forming
        e.st -= dt; e.fade = 1 - clamp(e.st / 0.22, 0, 1); if (e.fade < 0.5) e.invuln = 0.1;
        if (e.st <= 0) { e.fade = 1; if (e.after === 2) { e.state = 2; e.st = 0.45; } else { e.state = 0; e.cd = 0.8 + R(ctx); } }
        break;
      case 2: // aim
        e.st -= dt; e.k = 1 - e.st / 0.45;
        if (e.st > 0.15) e.yaw = turnToward(e.yaw, e.tyaw, 12 * dt);
        e.showLine(0, e.yaw, 26, 0.9, e.k, e.st > 0.15 ? 0xb070ff : 0xffffff, 1.4);
        if (e.st <= 0) { e.hideLine(0); e.state = 3; e.n = 0; e.tick = 0; }
        break;
      case 3: // 3-shot backstab burst
        e.k = 0.6; e.tick -= dt;
        if (e.tick <= 0) { e.tick = 0.13; e.n++; fire(e, ctx, e.yaw + (R(ctx) - 0.5) * 0.08, 24, 9, O_VEIL, 0xc080ff); if (e.n >= 3) { e.state = 0; e.cd = 3 + R(ctx) * 1.5; } }
        break;
    }
  },
  anim(e, dt) {
    const p = e.parts, M = e.M, f = e.fade;
    ascAnim(e, dt, e.state === 1 ? e.k * 0.6 : (e.state === 2 || e.state === 3 ? 0.8 : 0));
    for (let i = 0; i < p.rib.length; i++) p.rib[i].rotation.x = 0.15 + abs(e.mv) * 0.5 + sin(e.t * 2 + i) * 0.1;
    if (f < 1 || e._fadeOn) { M.body.opacity = M.dark.opacity = M.glow.opacity = f; e._fadeOn = f < 1; }
  },
};

// ------------------------------------------------------------------ STARCALLER: slow meteors with big telegraphs, gravity wells
function updateMeteors(e, dt, ctx) {
  const Mt = e.shells;
  for (let i = 0; i < Mt.length; i++) {
    const m = Mt[i]; if (!m.on) continue;
    m.t += dt; if (m.t < 0) { m.mesh.visible = false; continue; }
    const u = clamp(m.t / m.dur, 0, 1), x = m.tx - 9 * (1 - u), z = m.tz - 9 * (1 - u), y = 1.8 + 36 * (1 - u) * (1 - u * 0.2);
    m.mesh.visible = true; m.mesh.position.set(x - e.pos.x, y, z - e.pos.z); m.mesh.rotation.y += dt * 3;
    e.showRing(m.ring, m.tx, m.tz, 5.2, u, 0xff70d0);
    if (R(ctx) < dt * 28) fx(ctx, 'fire', x, z, { y, scale: 2.2 });
    if (u >= 1) {
      m.on = false; m.mesh.visible = false; e.hideRing(m.ring);
      fx(ctx, 'explosion', m.tx, m.tz, { radius: 5.2, color: 0xff70d0, y: 0.8 }); fx(ctx, 'ring', m.tx, m.tz, { radius: 7, color: 0xffa040 }); fx(ctx, 'debris', m.tx, m.tz, { count: 10, scale: 1.2, color: 0x8a6a60, y: 0.6 });
      aoeHit(e, ctx, m.tx, m.tz, 5.2, 28); terrain(ctx, m.tx, m.tz, 5.2, 70);
      if (ctx.shake) ctx.shake(0.45);
    }
  }
  const w = e.well; if (!w || !w.on) return;
  w.t += dt; const ph = w.t / w.life;
  w.g.visible = true; w.g.position.set(w.x - e.pos.x, 1.6, w.z - e.pos.z); w.g.rotation.y += dt * 4; w.g.scale.setScalar(0.6 + 0.5 * sin(clamp(ph, 0, 1) * PI) + 0.4 * ph);
  e.showRing(5, w.x, w.z, 9.5, 1, 0x9a60ff);
  if (R(ctx) < dt * 14) { const a = R(ctx) * TAU; fx(ctx, 'spark', w.x + sin(a) * 7, w.z + cos(a) * 7, { y: 1.5, color: 0xb070ff, scale: 0.6 }); }
  if (e.alive) {
    const L = targetsOf(ctx);
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (!a || !a.alive) continue;
      const dx = w.x - a.pos.x, dz = w.z - a.pos.z, d = sqrt(dx * dx + dz * dz);
      if (d < 9.5 && d > 1.4) { const pull = 3.6 * (0.5 + 0.5 * (1 - d / 9.5)) * dt; a.pos.x += dx / d * pull; a.pos.z += dz / d * pull; }
    }
  }
  if (w.t >= w.life) {
    w.on = false; w.g.visible = false; e.hideRing(5);
    if (e.alive) { aoeHit(e, ctx, w.x, w.z, 3.8, 18); fx(ctx, 'explosion', w.x, w.z, { radius: 4, color: 0xb070ff, y: 1.5 }); fx(ctx, 'ring', w.x, w.z, { radius: 9.5, life: 0.4, color: 0x9a60ff }); if (ctx.shake) ctx.shake(0.3); }
  }
}
DEFS.asc_nova = {
  hp: 70, shield: 100, radius: 1.4, speed: 3.8, scale: 1.1, rise: 3, muzzle: 1.6, muzzleY: 3.4, glow: 0xff70d0, death: 'collapse', deathDur: 1.2,
  build(e) {
    const M = ascBuild(e, { body: 0xf0d8e8, dark: 0x3a1a46, glow: 0xff70d0, lh: 1.15, orbN: 6, shR: 2.7 }), p = e.parts;
    p.sun = part(p.torso, gSph(0.55, 1), M.glow, 0, 2.2, 0);
    p.sunR1 = part(p.torso, gTor(0.95, 0.04), M.glow, 0, 2.2, 0); p.sunR2 = part(p.torso, gTor(1.2, 0.03), M.glow, 0, 2.2, 0);
    for (const s of [-1, 1]) part(p.torso, gCone(0.1, 1.0, 4), M.glow, s * 0.55, 0.9, -0.2).rotation.z = -s * 0.5;
    e.shells = []; e.shellFn = updateMeteors;
    const mm = new THREE.MeshBasicMaterial({ color: 0xffa050 }), mh = new THREE.MeshBasicMaterial({ color: 0xff40a0, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }); e.mats.push(mm, mh);
    for (let i = 0; i < 3; i++) { const g = new THREE.Group(); part(g, gSph(1.2, 1), mm); part(g, gSph(1.75, 1), mh); g.visible = false; e.tel.add(g); e.shells.push({ on: false, mesh: g, t: 0, dur: 2, tx: 0, tz: 0, ring: i }); }
    const wd = new THREE.MeshBasicMaterial({ color: 0x1a0830 }), wr = new THREE.MeshBasicMaterial({ color: 0x9a60ff, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }); e.mats.push(wd, wr);
    const wg = new THREE.Group(); part(wg, gSph(1.1, 1), wd); part(wg, gTor(1.8, 0.1), wr).rotation.x = PI / 2; part(wg, gTor(2.6, 0.07), wr).rotation.x = PI / 2 + 0.3; wg.visible = false; e.tel.add(wg);
    e.well = { on: false, g: wg, x: 0, z: 0, t: 0, life: 4.2 }; e.wellCd = 3; e.lx = 0; e.lz = 0;
  },
  onBreak(e) { e.hideRing(5); if (e.well) { e.well.on = false; e.well.g.visible = false; } },
  think(e, dt, ctx) {
    updateMeteors(e, dt, ctx);
    if (e.wellCd > 0) e.wellCd -= dt;
    if (!e.tgt) { e.yaw += dt * 0.5; return; }
    switch (e.state) {
      case 0: {
        const fwd = (e.td > 25 || !e.los) ? 1 : (e.td < 15 ? -1 : 0);
        e.flipT = (e.flipT === undefined ? 2 : e.flipT) - dt; if (e.flipT <= 0) { e.dir = -e.dir; e.flipT = 2 + R(ctx) * 2; }
        e.move(e.tnx * fwd - e.tnz * e.dir * 0.4, e.tnz * fwd + e.tnx * e.dir * 0.4, e.def.speed, dt);
        e.face(3.5, dt); e.cd -= dt;
        if (e.cd <= 0 && e.sees && e.los && e.td < 38) {
          if (e.wellCd <= 0 && R(ctx) < 0.45) { e.state = 3; e.st = 0.9; } else { e.state = 1; e.st = 1.0; }
        }
        break;
      }
      case 1: // meteor cast: aim ring tracks, then locks
        e.st -= dt; e.k = 1 - e.st / 1.0; e.face(3, dt);
        if (e.st > 0.3) { const lead = 0.9 + e.td / 40; e.lx = e.tgt.pos.x + e.tvx * lead; e.lz = e.tgt.pos.z + e.tvz * lead; }
        e.showRing(4, e.lx, e.lz, 5.2, e.k * 0.8, e.st > 0.3 ? 0xff70d0 : 0xffffff);
        if (e.st <= 0) {
          e.hideRing(4);
          for (let i = 0; i < 2; i++) {
            const m = e.shells[i], a = R(ctx) * TAU, rr = i ? 4.5 + R(ctx) * 2 : 0;
            m.tx = e.lx + sin(a) * rr; m.tz = e.lz + cos(a) * rr; m.dur = 2.0; m.t = -i * 0.5; m.on = true;
          }
          e.state = 2; e.st = 1.0; e.cd = 3.2 + R(ctx) * 1.5;
        }
        break;
      case 3: // gravity well cast
        e.st -= dt; e.k = 1 - e.st / 0.9; e.face(3, dt);
        if (e.st > 0.25) { e.lx = e.tgt.pos.x; e.lz = e.tgt.pos.z; }
        e.showRing(4, e.lx, e.lz, 9.5, e.k, 0x9a60ff);
        if (e.st <= 0) {
          e.hideRing(4); const w = e.well; w.on = true; w.t = 0; w.x = e.lx; w.z = e.lz; w.g.visible = true;
          fx(ctx, 'ring', w.x, w.z, { radius: 9.5, life: 0.5, color: 0x9a60ff });
          e.state = 2; e.st = 0.9; e.wellCd = 9 + R(ctx) * 3; e.cd = 1.5;
        }
        break;
      case 2: e.st -= dt; e.k = 0.15; if (e.st <= 0) e.state = 0; break;
    }
  },
  anim(e, dt) {
    const p = e.parts, c = e.state === 1 ? e.k : (e.state === 3 ? e.k : 0);
    ascAnim(e, dt, c);
    p.sun.scale.setScalar(1 + 0.15 * sin(e.t * 4) + 0.8 * c); p.sunR1.rotation.x += dt * 1.5; p.sunR1.rotation.y += dt * 0.8; p.sunR2.rotation.y += dt * 1.1; p.sunR2.rotation.z += dt * 1.7;
  },
};

// ======================================================================= public API
export function createEnemy(kind, x, z, opts) { return new Enemy(kind, x, z, opts); }

export function rollDrops(enemy, rng) {
  const r = rng || Math.random;
  const kind = enemy && enemy.kind, info = ENEMY_KINDS[kind] || { cost: 2 };
  const cost = info.cost, out = [];
  if (kind === 'boss') {
    for (let i = 0; i < 4; i++) out.push({ type: 'scrap', amount: 40 + Math.floor(r() * 30) });
    for (let i = 0; i < 3; i++) out.push({ type: 'coolant', amount: 45 });
    return out;
  }
  out.push({ type: 'scrap', amount: Math.max(1, Math.round(cost * (3 + r() * 3))) });
  if (r() < Math.min(0.6, 0.26 + 0.03 * cost)) out.push({ type: 'coolant', amount: Math.round(25 + r() * 15) });
  return out;
}

// ---------------------------------------------------------------- loot
// Drops are typed components (see data.js makeComponent): weighted type, random base model, rarity shifted by dungeon tier.
export function rollLoot(tier, rng) {
  const r = rng || Math.random;
  tier = mx(1, Math.round(tier) || 1);
  let total = 0; const w = [];
  for (let i = 0; i < RARITY.length; i++) { const v = RARITY[i].weight * Math.pow(1 + 0.12 * (tier - 1), i); w.push(v); total += v; }
  let roll = r() * total, ri = 0;
  for (let i = 0; i < w.length; i++) { roll -= w[i]; if (roll <= 0) { ri = i; break; } ri = i; }
  const TYPES = COMP_ORDER.concat('weapon');
  let tt = 0; for (const k of TYPES) tt += COMP_DROP[k] || 0;
  let tr = r() * tt, type = TYPES[0];
  for (const k of TYPES) { tr -= COMP_DROP[k] || 0; if (tr <= 0) { type = k; break; } type = k; }
  let models = MODELS[type];
  if (type === 'weapon') {   // class weights: guns 50 / arcane 30 / mutant 20
    const cr = r() * 100, cls = cr < 50 ? 'machine' : cr < 80 ? 'ascendant' : 'mutant';
    if (r() < 1 / 6) {   // ~1 super (ultimate) per 5 weapons, same class odds
      const sm = SUPER_MODELS.filter(m => m.wclass === cls);
      return makeSuper(sm[Math.min(sm.length - 1, Math.floor(r() * sm.length))].id, ri, tier, r);
    }
    models = models.filter(m => m.wclass === cls);
  }
  const base = models[Math.min(models.length - 1, Math.floor(r() * models.length))].id;
  return makeComponent(type, base, ri, tier, r);
}
