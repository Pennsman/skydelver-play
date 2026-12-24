// Skydelver act bosses: COLOSSUS MATRYON (a fortress with something smaller alive inside), THE CARRION CARRIER (endless fliers from
// visible bays) and MIRAJ THE UNSEEN (teleports, illusions, flees twice). enemies.js hands its helpers to installBosses(), so there is
// no import cycle; everything runs through the normal Enemy class (hooks: dmgIn, onMin, onDie, deathUpdate).
// Models are baked once per part (meshkit) and shared; every boss needs two or three materials.
import * as THREE from 'three';
import { loft, tube, lathe, ring, plate, ball, gem, Baker } from './meshkit.js';
import { patchArmorMat } from './levelfx.js';
import { getTex } from './tex.js';

const PI = Math.PI, TAU = PI * 2, Q = PI / 2, { sin, cos, abs, min, max, hypot, atan2 } = Math;
let K = null;   // helper kit from enemies.js

// ======================================================================= hard-surface kit
const BONE = [0xb9aa88, 0.15], DARK = [0x17161a, 0.15], STEEL = [0x757880, 0.85], IRON = [0x33343a, 0.6];
const wear = (h, k = 0.42) => new THREE.Color(h).lerp(new THREE.Color(0xa39c90), k).getHex();
const palOf = (c) => ({
  M: [[c.main, 0.4], [wear(c.main), 0.75], DARK], A: [[c.alt, 0.4], [wear(c.alt), 0.75], DARK], T: [[c.trim, 0.85], [wear(c.trim), 0.9], DARK],
  S: [STEEL, [0x9a9ca2, 0.9], DARK], I: [IRON, [0x55565c, 0.8], DARK], D: [DARK, IRON, DARK], B: [BONE, [0xcfc3a4, 0.2], DARK], N: [[c.cloth, 0], [c.cloth, 0], [c.cloth, 0]], g: c.glow, e: c.eye,
});
const P_COL = palOf({ main: 0x5c3d2e, alt: 0x544f46, trim: 0x86683a, cloth: 0x5a1c18, glow: 0xff7a28, eye: 0xffe0a0 });
const P_INN = palOf({ main: 0x6b2a20, alt: 0x3c3836, trim: 0x937440, cloth: 0x4a1418, glow: 0xffb040, eye: 0xfff0c0 });
const P_HIV = palOf({ main: 0x4c5140, alt: 0x6a5a40, trim: 0x8a6a34, cloth: 0x5c2a1c, glow: 0x9fe04a, eye: 0xd8ff80 });
const P_FLY = palOf({ main: 0x6e4a2c, alt: 0x4c5140, trim: 0x8a6a34, cloth: 0x5c2a1c, glow: 0xb8ff50, eye: 0xe8ffa0 });
const P_PHA = palOf({ main: 0x37304a, alt: 0x7c7484, trim: 0xa08a58, cloth: 0x241c38, glow: 0xb880ff, eye: 0xf4e8ff });

const hull = (secs) => loft(secs.map(q => { const o = q.slice(); o[4] = (q[4] === undefined ? 0.3 : q[4]) * 0.62; return o; }), 16);
const box = (w, h, d, c = 0.2) => { const k = min(w, h, d) * 0.16; return hull([[-h / 2, w / 2 - k, d / 2 - k, 0, c], [-h / 2 + k, w / 2, d / 2, 0, c], [h / 2 - k, w / 2, d / 2, 0, c], [h / 2, w / 2 - k, d / 2 - k, 0, c]]); };
const pan = (w0, w1, h, cut = 0.12, d = 0.1) => { cut *= 0.62; const a = w0 / 2, e = w1 / 2, t = h / 2; return plate([[-a + cut, t], [a - cut, t], [a, t - cut], [e, -t + cut], [e - cut, -t], [-e + cut, -t], [-e, -t + cut], [-a, t - cut]], d, 0.03); };
const drum = (r, l, seg = 12) => lathe([[0, -l / 2, 0], [r * 0.82, -l / 2, 1], [r, -l / 2 + r * 0.14, 0], [r, l / 2 - r * 0.14, 1], [r * 0.82, l / 2, 0], [0, l / 2, 0]], seg, 25);
const rod = (a, b, r, seg = 6) => tube([[...a, r], [...b, r]], seg);
const horn = (pts, r, seg = 6, n = 6) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return tube(c.getPoints(n).map((p, i) => [p.x, p.y, p.z, max(0.012, r * (1 - Math.pow(i / n, 1.7)))]), seg); };
const curve = (pts, r, seg = 6, n = 8) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))); return tube(c.getPoints(n).map(p => [p.x, p.y, p.z, r]), seg); };
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const rivet = (r) => lathe([[r, -r * 0.4, 1], [r * 0.8, r * 0.5, 1], [0, r * 0.7, 1]], 5, 30);
function piston(b, p, a, c, r) { b.a(rod(a, mix3(a, c, 0.58), r), p.I); b.a(rod(mix3(a, c, 0.5), c, r * 0.58), p.S); }
function louver(b, p, w, h, n, x, y, z, rx = 0, ry = 0, hot) {
  const q = new THREE.Euler(rx, ry, 0), at = (u, v, k) => { const o = new THREE.Vector3(u, v, k).applyEuler(q); return [x + o.x, y + o.y, z + o.z]; };
  b.a(box(w + 0.1, h + 0.1, 0.1), p.I, x, y, z, rx, ry); if (hot) b.r(box(w * 0.92, h * 0.9, 0.04), ...at(0, 0, 0.045), rx, ry); else b.a(box(w * 0.94, h * 0.92, 0.04), p.D, ...at(0, 0, 0.045), rx, ry);
  for (let i = 0; i < n; i++) b.a(box(w, h / n * 0.5, 0.09), p.S, ...at(0, h * ((i + 0.5) / n - 0.5), 0.07), rx + 0.5, ry);
}
const stack = (r, h) => lathe([[0, 0], [r, 0], [r, h * 0.72], [r * 1.3, h * 0.76, 1], [r * 1.3, h, 1], [r * 0.85, h, 2], [r * 0.7, h * 0.8, 2], [0, h * 0.8, 2]], 10, 25);
function chain(b, p, a, c, sag, n, r = 0.05) { for (let i = 0; i < n; i++) { const u = (i + 0.5) / n, m = mix3(a, c, u); b.a(ring(r, r * 0.34, 7, 4), p.S, m[0], m[1] - sin(u * PI) * sag, m[2], 0, (i & 1) * Q, (i & 1) ? 0 : 0.5, [0.75, 1.3, 1]); } }
// tattered banner hung from y = 0
const rag = (w, h, d = 0.03) => plate([[-w / 2, 0], [w / 2, 0], [w * 0.46, -h * 0.55], [w * 0.5, -h * 0.86], [w * 0.28, -h * 0.76], [w * 0.14, -h], [-w * 0.05, -h * 0.8], [-w * 0.24, -h * 0.95], [-w * 0.34, -h * 0.7], [-w * 0.48, -h * 0.82]], d, 0.008);
// curved sword outline: length L along +x, belly width W, hooked tip
const saber = (L, W, d = 0.06) => plate([[0, -W * 0.3], [L * 0.3, -W * 0.5], [L * 0.62, -W * 0.36], [L * 0.86, W * 0.08], [L, W * 0.72], [L * 0.78, W * 0.62], [L * 0.52, W * 0.36], [L * 0.26, W * 0.3], [0, W * 0.34]], d, d * 0.45);

// turn a prim about X before placing it, so petals can be tilted outward and then fanned around Y
function tilt(P, a) { const c = cos(a), s = sin(a); for (const l of [P.p, P.n]) for (let i = 0; i < l.length; i++) { const q = l[i]; l[i] = [q[0], q[1] * c - q[2] * s, q[1] * s + q[2] * c]; } return P; }

// ---- baking + materials
const GEO = new Map();
function bake(key, fn) { let r = GEO.get(key); if (!r) { const b = new Baker(); fn(b); GEO.set(key, r = b.finish()); } return r; }
function put(g, M, key, fn) {
  const r = bake(key, fn);
  for (const k of ['armor', 'lit', 'rune']) if (r[k]) { const m = new THREE.Mesh(r[k], k === 'armor' ? M.body : k === 'lit' ? M.lit : M.glow); m.userData.dyn = true; g.add(m); }
  return g;
}
function mats(e, glow) {
  const body = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex('steel') }));
  const lit = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }); lit.color.multiplyScalar(1.35);
  const g = new THREE.MeshBasicMaterial({ color: glow });
  e.M = { body, dark: body, glow: g, lit }; e.mats = [body, g, lit]; e.glowIdle = new THREE.Color(glow); e.def = Object.assign({}, e.def);
  return e.M;
}
const grp = (par, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); par.add(g); return g; };
function tint(e, hex) { e.glowIdle.setHex(hex); e.def.glow = hex; e.M.glow.color.setHex(hex); }

// ======================================================================= behaviour kit
// An act is a function (e, dt, ctx) stepped every frame; e.at = seconds since it began, returns true when finished.
function begin(e, name) { e.act = name; e.at = 0; e.ap = 0; e.n = 0; e.last = name; e.hitL.length = 0; e.lock = false; const s = e.def.starts && e.def.starts[name]; if (s) s(e, e._ctx); }
function endAct(e, cd) { e.act = null; e.cd = cd; tidy(e); }
function tidy(e) { for (let i = 0; i < 10; i++) { e.hideRing(i); e.hideLine(i); } if (e.beam) e.beam.visible = false; }
const at = (e, t) => e.ap < t && e.at >= t;                                                       // passed t during this frame
const every = (e, t0, gap, n) => (e.n < n && e.at >= t0 + e.n * gap ? e.n++ : -1);                 // index of the shot due now, or -1
function step(e, dt, ctx) { e.ap = e.at; e.at += dt; const done = e.def.acts[e.act](e, dt, ctx); if (!e._own) keepIn(e, ctx, e.radius + 0.2); return done; }
const HOT = 0xffffff;
function roomOf(e, ctx) { if (e._room === undefined) { const L = ctx.dungeon && ctx.dungeon.rooms; e._room = (L && L.find(r => r.id === e.roomId)) || null; } return e._room; }
function keepIn(e, ctx, pad) {
  const r = roomOf(e, ctx); if (!r || r.minX === undefined) return false; const x = e.pos.x, z = e.pos.z;
  e.pos.x = K.clamp(x, r.minX + pad, r.maxX - pad); e.pos.z = K.clamp(z, r.minZ + pad, r.maxZ - pad); return e.pos.x !== x || e.pos.z !== z;
}
const _tp = { x: 0, z: 0 };
function freeSpot(e, ctx, x, z, rad, los) {
  const r = roomOf(e, ctx), dg = ctx.dungeon, t = e.tgt; if (r && r.minX !== undefined && (x < r.minX + rad + 1 || x > r.maxX - rad - 1 || z < r.minZ + rad + 1 || z > r.maxZ - rad - 1)) return false;
  if (!dg) return true; _tp.x = x; _tp.z = z; if (dg.collide) { dg.collide(_tp, rad); if (abs(_tp.x - x) + abs(_tp.z - z) > 0.4) return false; }
  const b = dg.bounds; if (b && (x < b.minX + 2 || x > b.maxX - 2 || z < b.minZ + 2 || z > b.maxZ - 2)) return false;
  return !(los && t && dg.los && !dg.los(x, z, t.pos.x, t.pos.z));
}
// a free place at distance d and angle a from the target; widens the search until something fits. false = stay
function pickSpot(e, ctx, a, d, out) {
  const t = e.tgt; if (!t) return false;
  for (let i = 0; i < 22; i++) {
    const k = i / 22, aa = a + (K.R(ctx) - 0.5) * TAU * k, dd = d * (1 - 0.45 * k * K.R(ctx)) + (i > 14 ? K.R(ctx) * 4 : 0), x = t.pos.x + sin(aa) * dd, z = t.pos.z + cos(aa) * dd;
    if (freeSpot(e, ctx, x, z, e.radius + 0.4, i < 16)) { out.x = x; out.z = z; return true; }
  }
  return false;
}
function shoot(e, ctx, x, z, ang, speed, dmg, kind, size, o = 0, col, aoe = 0) {
  const sx = sin(ang), cz = cos(ang);
  ctx.fireProjectile({ team: 'enemy', x: x + sx * o, z: z + cz * o, dx: sx, dz: cz, speed, damage: dmg * e.dmgMul, radius: 0.34 + size * 0.14, life: 46 / speed, color: col || e.def.glow, kind, size, homing: null, aoe, pierce: 0, y: e.shotY || 3 });
  e.recoil = 1;
}
// ring of shots with openings to slip through
function nova(e, ctx, n, speed, dmg, off, gaps, kind = 'plasma', size = 1.3) {
  const g0 = Math.floor(K.R(ctx) * n), sp = Math.floor(n / gaps);
  for (let i = 0; i < n; i++) { if ((((i - g0) % n) + n) % n % sp < 2) continue; shoot(e, ctx, e.pos.x, e.pos.z, off + i * TAU / n, speed, dmg, kind, size, e.radius * 0.8); }
}
function blast(e, ctx, x, z, r, dmg, col, sh = 0.6) {
  K.aoeHit(e, ctx, x, z, r, dmg); K.terrain(ctx, x, z, r, 80); K.fx(ctx, 'explosion', x, z, { radius: r * 0.8, color: col, y: 0.6 }); K.fx(ctx, 'ring', x, z, { radius: r, color: col }); if (ctx.shake) ctx.shake(sh);
}
const warn = (e, i, x, z, r, u, col) => e.showRing(i, x, z, r, min(1, u), u > 0.72 ? HOT : col);
function offsetLine(e, i, side) { const l = e._lines[i]; if (l) { l.mesh.position.x += cos(e.yaw) * side; l.mesh.position.z -= sin(e.yaw) * side; } }
const rmesh = (geo, mat, par) => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.userData.dyn = true; par.add(m); return m; };
// lobbed / dropped bombs with a ground ring each
let BOMB_GEO = null, BEAM_GEO = null; const BOMB_MAT = new THREE.MeshBasicMaterial({ color: 0xffb040 });
function makeBombs(e, n) { BOMB_GEO = BOMB_GEO || new THREE.IcosahedronGeometry(0.62, 0).scale(0.8, 1.35, 0.8); e.bombs = []; for (let i = 0; i < n; i++) e.bombs.push({ on: false, m: rmesh(BOMB_GEO, BOMB_MAT, e.tel), t: 0, dur: 1, sx: 0, sy: 0, sz: 0, tx: 0, tz: 0, r: 4, dmg: 20, arc: 10, ring: 12 + i }); }
function lob(e, sx, sy, sz, tx, tz, dur, delay, r, dmg, arc) {
  for (let i = 0; i < e.bombs.length; i++) { const b = e.bombs[i]; if (b.on) continue; b.on = true; b.t = -delay; b.dur = dur; b.sx = sx; b.sy = sy; b.sz = sz; b.tx = tx; b.tz = tz; b.r = r; b.dmg = dmg; b.arc = arc; return; }
}
function updBombs(e, dt, ctx) {
  const B = e.bombs; if (!B) return;
  for (let i = 0; i < B.length; i++) {
    const b = B[i]; if (!b.on) continue; b.t += dt; if (b.t < 0) continue;
    const u = min(1, b.t / b.dur); b.m.visible = true; b.m.position.set(b.sx + (b.tx - b.sx) * u - e.pos.x, b.sy * (1 - u) + 0.4 + sin(u * PI) * b.arc, b.sz + (b.tz - b.sz) * u - e.pos.z); b.m.rotation.x += dt * 5;
    e.showRing(b.ring, b.tx, b.tz, b.r, u, u > 0.75 ? HOT : e.def.glow);
    if (u >= 1) { b.on = false; b.m.visible = false; e.hideRing(b.ring); blast(e, ctx, b.tx, b.tz, b.r, b.dmg, e.def.glow, 0.3); }
  }
}
function clearBombs(e) { if (e.bombs) for (const b of e.bombs) { b.on = false; b.m.visible = false; e.hideRing(b.ring); } }
function pick(e, ctx, table) {   // [name, weight]; never the same act twice in a row
  let t = 0; for (const o of table) if (o[0] !== e.last) t += max(0, o[1]);
  let r = K.R(ctx) * t; for (const o of table) { if (o[0] === e.last || !(o[1] > 0)) continue; r -= o[1]; if (r <= 0) return o[0]; }
  return table[0][0];
}
const ease = (c, t, dt, k = 8) => c + (t - c) * min(1, dt * k);

// legs: hip > knee > foot groups authored straight down; solved so the soles stay on the ground
function makeLegs(par, hx, hy, L1, L2, A) {
  const out = []; for (const s of [-1, 1]) { const hip = grp(par, s * hx, hy, 0), knee = grp(hip, 0, -L1, 0), foot = grp(knee, 0, -L2, 0); out.push({ hip, knee, foot, side: s, lift: 0 }); } out.d = { L1, L2, A, hy }; return out;
}
function poseLegs(legs, ph, amt, lead, bob, stride = 0.27, bend = 1) {
  const { L1, L2, A, hy } = legs.d, R = L1 + L2;
  for (const L of legs) {
    const a = ph + (L.side > 0 ? 0 : PI), z = -L.side * lead * (1 - amt) + sin(a) * R * stride * amt, y = hy + bob - A - max(0, cos(a)) * amt * R * 0.16 - L.lift, D = min(hypot(y, z), R * 0.998);
    const kA = Math.acos(K.clamp((D * D - L1 * L1 - L2 * L2) / (2 * L1 * L2), -1, 1)) * bend, hA = Math.acos(K.clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1)) * bend, g = atan2(z, y);
    L.hip.rotation.x = -(g + hA); L.knee.rotation.x = kA; L.foot.rotation.x = g + hA - kA + L.lift * 0.3;
  }
}

// ======================================================================= COLOSSUS MATRYON: models (authored ~4.4 tall, drawn x2.4)
function colHalf(b, p) {   // one side of the hull. The seam is the gate: it splits down the middle when the hull breaks
  b.a(hull([[0, 0.46, 0.66, 0, 0.3, 0.04, 0, 0.5], [0.22, 0.62, 0.92, 0.02, 0.3, 0.08, 0, 0.64], [0.9, 0.72, 1.02, 0.02, 0.3, 0.1, 0, 0.74], [1.32, 0.62, 0.86, -0.04, 0.3, 0.06, 0, 0.66], [1.54, 0.4, 0.6, -0.1, 0.3, 0, 0, 0.5]]), p.M);
  // furnace gate, with something looking out of it
  b.r(box(0.46, 0.94, 0.05), 0.23, 0.68, 1.1); 
  for (let i = 0; i < 3; i++) b.a(rod([0.07 + i * 0.15, 0.2, 1.2], [0.07 + i * 0.15, 1.18, 1.2], 0.032), p.I); for (let i = 0; i < 3; i++) b.a(box(0.48, 0.055, 0.06), p.I, 0.23, 0.42 + i * 0.27, 1.2);
  b.a(box(0.15, 1.16, 0.26), p.T, 0.54, 0.68, 1.12); b.a(hull([[0, 0.3, 0.15, 0, 0.2, 0, 0, 0.29], [0.12, 0.3, 0.16, 0, 0.2, 0, 0, 0.29], [0.26, 0.16, 0.13, 0, 0.2, 0, 0, 0.15]]), p.T, 0, 1.18, 1.12); b.a(box(0.6, 0.15, 0.3), p.I, 0.29, 0.12, 1.06);
  // slabs
  b.a(pan(0.66, 0.54, 0.62, 0.14, 0.13), p.M, 0.98, 1.0, 1.1, -0.12, 0.3); b.a(pan(0.56, 0.42, 0.42, 0.12, 0.12), p.A, 0.93, 0.42, 1.06, 0.16, 0.3); b.a(plate([[-0.05, 0.2], [0.05, 0.2], [0.05, 0.06], [0.15, 0.06], [0.15, -0.03], [0.05, -0.03], [0.05, -0.24], [-0.05, -0.24], [-0.05, -0.03], [-0.15, -0.03], [-0.15, 0.06], [-0.05, 0.06]], 0.05, 0.015), p.T, 1.0, 1.0, 1.18, -0.12, 0.3);
  for (const [x, y] of [[0.74, 1.24], [1.2, 1.22], [0.76, 0.78], [1.16, 0.78]]) b.a(rivet(0.04), p.S, x, y, 1.26 - x * 0.12, Q - 0.12);
  b.a(pan(1.5, 1.2, 0.78, 0.2, 0.13), p.M, 1.46, 0.92, 0, 0, Q, -0.08); b.a(pan(1.2, 0.86, 0.4, 0.14, 0.12), p.A, 1.36, 0.34, 0, 0, Q, 0.18);
  for (let i = 0; i < 5; i++) b.a(rivet(0.042), p.S, 1.53, 1.22, -0.56 + i * 0.28, 0, 0, -Q);
  // battlements
  b.a(hull([[0, 0.56, 0.86, 0, 0.26, 0, 0, 0.6], [0.1, 0.6, 0.92, 0, 0.26, 0, 0, 0.62], [0.16, 0.58, 0.9, 0, 0.26, 0, 0, 0.61]]), p.A, 0, 1.42, -0.04);
  for (let i = 0; i < 3; i++) b.a(box(0.2, 0.2, 0.13), p.M, 0.34 + i * 0.32, 1.66, 0.76 - i * i * 0.05); for (let i = 0; i < 4; i++) b.a(box(0.13, 0.2, 0.2), p.M, 1.16, 1.66, 0.44 - i * 0.34);
  // engine deck on the back: the weak point glows
  b.a(hull([[0.16, 0.42, 0.24, 0, 0.25, 0, 0, 0.5], [0.4, 0.5, 0.34, 0, 0.25, 0, 0, 0.54], [1.2, 0.5, 0.34, 0, 0.25, 0, 0, 0.54], [1.4, 0.36, 0.22, 0, 0.25, 0, 0, 0.5]]), p.A, 0, 0, -1.02);
  louver(b, p, 0.72, 0.66, 5, 0.54, 0.8, -1.4, 0, PI, true); b.a(stack(0.15, 0.95), p.I, 0.4, 1.3, -1.02, -0.14); b.a(stack(0.12, 0.72), p.I, 0.76, 1.3, -0.98, -0.14, 0, -0.1);
  for (const y of [0.24, 1.3]) b.a(curve([[0.1, y, -1.36], [0.6, y + 0.04, -1.44], [1.1, y, -1.2], [1.4, y, -0.7]], 0.045), p.T);
  chain(b, p, [0.6, 0.22, 1.12], [1.38, 0.5, 0.86], 0.26, 9, 0.055);
}
function colFrame(b, p) {   // spine and firebox behind the hull halves; bared as they part
  b.a(hull([[-0.12, 0.6, 0.5], [0.3, 0.42, 0.42], [1.1, 0.42, 0.42], [1.4, 0.34, 0.34]]), p.I); b.r(ball(0.42, 10), 0, 0.72, 0.12); b.both(() => b.g(gem(0.06, 0.06, 6), p.e, 0.15, 0.9, 1.16, 0, 0, 0, [1.7, 0.7, 0.5])); for (let i = 0; i < 4; i++) b.a(ring(0.52, 0.05, 14, 4), p.S, 0, 0.3 + i * 0.28, 0.1, Q);
  b.a(lathe([[0, -0.34], [0.66, -0.34, 1], [0.76, -0.26, 0], [0.76, -0.12, 1], [0.6, -0.04, 0], [0, 0, 0]], 16, 25), p.I);
}
function colPelvis(b, p) {
  b.a(hull([[-0.5, 0.36, 0.34], [-0.26, 0.66, 0.5], [0.02, 0.72, 0.56], [0.1, 0.5, 0.42]]), p.I); b.a(drum(0.34, 2.0), p.I, 0, -0.18, 0, 0, 0, Q);
  b.a(hull([[-0.72, 0.16, 0.08, 0.5, 0.3, 0.05], [-0.3, 0.36, 0.13, 0.56, 0.3, 0.1], [0.04, 0.44, 0.12, 0.52, 0.3, 0.1]]), p.M); b.a(rag(0.62, 1.15, 0.035), p.N, 0, -0.16, 0.76, 0.06); b.a(ring(0.13, 0.03, 12, 4), p.T, 0, -0.42, 0.79);
  b.both(() => { b.a(pan(0.66, 0.5, 0.72, 0.14, 0.14), p.A, 0.6, -0.2, 0.62, -0.32, 0.3); b.a(pan(0.7, 0.54, 0.74, 0.14, 0.14), p.M, 1.02, -0.12, 0.05, 0, Q, 0.3); b.a(pan(0.62, 0.5, 0.66, 0.14, 0.13), p.M, 0.56, -0.18, -0.6, 0.34, -0.3); });
}
function colThigh(b, p, W, L) {
  b.a(drum(W * 0.72, W * 1.3), p.I, 0, 0, 0, 0, 0, Q); b.a(drum(W * 0.42, W * 0.24), p.T, W * 0.74, 0, 0, 0, 0, Q);
  b.a(hull([[-L, W * 0.4, W * 0.42], [0, W * 0.5, W * 0.54]]), p.I); b.a(hull([[-L * 0.84, W * 0.6, W * 0.62, W * 0.06, 0.3, 0.06], [-L * 0.56, W * 0.78, W * 0.8, W * 0.08, 0.3, 0.1], [-L * 0.1, W * 0.74, W * 0.78, W * 0.06, 0.3, 0.06]]), p.M);
  b.a(pan(W * 1.1, W * 0.9, L * 0.52, W * 0.2, 0.13), p.A, W * 0.8, -L * 0.42, W * 0.06, 0, Q); b.a(pan(W * 0.86, W * 0.7, L * 0.44, W * 0.18, 0.13), p.A, 0, -L * 0.44, W * 0.98, 0.05);
  for (const s of [-1, 1]) piston(b, p, [s * W * 0.3, -L * 0.1, -W * 0.8], [s * W * 0.3, -L * 0.98, -W * 0.6], W * 0.16);
}
function colShin(b, p, W, L) {
  b.a(drum(W * 0.58, W * 1.36), p.I, 0, 0, 0, 0, 0, Q); b.a(hull([[-L, W * 0.4, W * 0.42], [0, W * 0.44, W * 0.46]]), p.I);
  b.a(hull([[-W * 0.55, W * 0.42, W * 0.16, W * 0.68, 0.3, 0.06], [-W * 0.1, W * 0.66, W * 0.3, W * 0.66, 0.3, 0.16], [W * 0.34, W * 0.62, W * 0.28, W * 0.66, 0.3, 0.14], [W * 0.74, W * 0.3, W * 0.12, W * 0.7, 0.3, 0.06]]), p.T);
  b.a(hull([[-L * 0.98, W * 0.86, W * 0.9, 0, 0.28, 0.06], [-L * 0.8, W * 0.98, W * 1.02, 0, 0.28, 0.1], [-L * 0.36, W * 0.86, W * 0.92, -W * 0.06, 0.28, 0.1], [-L * 0.18, W * 0.6, W * 0.62, 0, 0.28, 0.05]]), p.M);
  b.a(pan(W * 0.8, W * 1.0, L * 0.44, W * 0.2, 0.13), p.A, 0, -L * 0.62, W * 1.12, 0.03); b.a(pan(W * 1.0, W * 1.2, L * 0.44, W * 0.2, 0.13), p.M, W * 1.0, -L * 0.62, 0, 0, Q);
  for (const s of [-1, 0, 1]) b.a(horn([[s * W * 0.26, 0, 0], [s * W * 0.32, W * 0.1, W * 0.26], [s * W * 0.36, W * 0.36, W * 0.36]], W * 0.1, 5, 4), p.B, 0, -W * 0.02, W * 0.98);
  louver(b, p, W * 0.9, L * 0.3, 3, 0, -L * 0.58, -W * 1.02, 0, PI);
}
function colFoot(b, p, W, A) {
  b.a(drum(W * 0.46, W * 1.1), p.S, 0, 0, 0, 0, 0, Q); b.a(hull([[-A, W * 1.04, W * 1.36, W * 0.18, 0.24], [-A * 0.66, W * 1.08, W * 1.4, W * 0.18, 0.24], [-A * 0.5, W * 0.92, W * 1.22, W * 0.14, 0.24]]), p.I); b.a(hull([[-A * 0.52, W * 0.9, W * 1.0, 0, 0.25], [A * 0.1, W * 0.66, W * 0.72, 0, 0.25], [A * 0.4, W * 0.44, W * 0.46, 0, 0.25]]), p.M);
  for (const s of [-1, 0, 1]) { b.a(hull([[-A * 0.98, W * 0.3, W * 0.36, W * 1.5, 0.2], [-A * 0.4, W * 0.28, W * 0.32, W * 1.44, 0.2], [-A * 0.1, W * 0.2, W * 0.14, W * 1.24, 0.2]]), p.A, s * W * 0.62); b.a(horn([[s * W * 0.62, -A * 0.5, W * 1.75], [s * W * 0.62, -A * 0.5, W * 2.05], [s * W * 0.62, -A * 0.96, W * 2.24]], W * 0.18, 5, 4), p.S); }
}
function colPauldron(b, p) {   // tower-shield shoulder: three stacked plates, merlons, a row of trophies
  b.a(drum(0.42, 0.62), p.I, 0.05, 0, 0, 0, 0, Q);
  b.a(hull([[-0.62, 0.34, 0.66, 0, 0.24, 0, 0, 0.36], [-0.44, 0.5, 0.8, 0, 0.24, 0, 0, 0.3], [0.12, 0.54, 0.86, 0, 0.24, 0, 0, 0.24], [0.42, 0.46, 0.74, 0, 0.24, 0, 0, 0.16], [0.54, 0.3, 0.54, 0, 0.26, 0, 0, 0.1]]), p.M, 0.08, 0.08, 0, 0, 0, -0.14);
  b.a(pan(1.34, 1.1, 0.5, 0.18, 0.13), p.A, 0.88, 0.02, 0, 0, Q, -0.24); b.a(pan(1.1, 0.8, 0.38, 0.16, 0.12), p.M, 0.82, -0.46, 0, 0, Q, 0.02); b.a(pan(0.7, 0.62, 0.5, 0.12, 0.12), p.M, 0.34, 0.1, 0.86, -0.08, 0, -0.14); b.a(pan(0.7, 0.62, 0.5, 0.12, 0.12), p.M, 0.34, 0.1, -0.86, 0.08, 0, -0.14);
  for (let i = 0; i < 4; i++) b.a(box(0.13, 0.17, 0.2), p.T, 0.52, 0.5, -0.48 + i * 0.32, 0, 0, -0.2); for (let i = 0; i < 3; i++) b.a(horn([[0, 0, 0], [0.22, 0.1, 0], [0.4, 0.36, 0]], 0.095, 6, 5), p.B, 0.86, -0.02, -0.4 + i * 0.4);
  for (let i = 0; i < 5; i++) b.a(rivet(0.04), p.S, 0.98, -0.16, -0.46 + i * 0.23, 0, 0, -Q);
}
function colArmGun(b, p) {   // six-barrel siege battery (grows straight out of the forearm)
  colPauldron(b, p); b.a(tube([[0.3, -0.1, 0, 0.3], [0.36, -0.7, -0.1, 0.26], [0.34, -0.96, 0.1, 0.28]], 8), p.I); b.a(drum(0.3, 0.7), p.S, 0.34, -0.92, 0, 0, 0, Q);
  b.a(hull([[-0.5, 0.4, 0.42], [-0.3, 0.52, 0.54], [0.4, 0.52, 0.54], [0.6, 0.42, 0.44]]), p.M, 0.34, -0.98, 0.35, Q); b.a(pan(0.8, 0.66, 0.6, 0.12, 0.12), p.A, 0.9, -0.96, 0.36, 0, Q); b.a(pan(0.74, 0.62, 0.66, 0.12, 0.12), p.A, 0.34, -0.4, 0.36, -Q); b.a(drum(0.36, 0.7), p.T, -0.02, -1.2, 0.1, 0, 0, Q);
  piston(b, p, [0.6, -0.3, 0.3], [0.62, -0.6, 0.7], 0.07);
}
function colBarrels(b, p) {
  b.a(drum(0.4, 0.2), p.I, 0, 0, 0.06, Q); for (let i = 0; i < 6; i++) { const a = i * TAU / 6, x = cos(a) * 0.26, y = sin(a) * 0.26; b.a(lathe([[0.075, 0], [0.09, 0.02, 1], [0.09, 1.2], [0.12, 1.24, 1], [0.12, 1.4, 1], [0.07, 1.4, 2], [0, 1.3, 2]], 7, 25), p.S, x, y, 0, Q); } b.a(ring(0.34, 0.045, 14, 4), p.T, 0, 0, 0.5); b.a(ring(0.34, 0.045, 14, 4), p.T, 0, 0, 1.0); b.r(lathe([[0, 0], [0.13, 0], [0.1, 0.3], [0, 0.34]], 7), 0, 0, 0.12, Q);
}
function colArmMaul(b, p) {   // piston ram: a gate-breaker's head
  colPauldron(b, p); b.a(tube([[0.3, -0.1, 0, 0.3], [0.36, -0.7, -0.1, 0.26], [0.34, -0.96, 0.1, 0.28]], 8), p.I); b.a(drum(0.3, 0.7), p.S, 0.34, -0.92, 0, 0, 0, Q);
  b.a(hull([[-0.45, 0.36, 0.38], [-0.3, 0.48, 0.5], [0.24, 0.48, 0.5], [0.4, 0.38, 0.4]]), p.M, 0.34, -1.0, 0.3, Q); b.a(rod([0.34, -1.0, 0.6], [0.34, -1.0, 1.1], 0.22, 10), p.S); for (const s of [-1, 1]) piston(b, p, [0.34 + s * 0.36, -0.86, 0.2], [0.34 + s * 0.36, -0.94, 1.08], 0.075);
  b.a(hull([[0, 0.5, 0.52, 0, 0.3], [0.14, 0.62, 0.64, 0, 0.3], [0.58, 0.62, 0.64, 0, 0.3], [0.7, 0.5, 0.52, 0, 0.3]]), p.A, 0.34, -1.0, 1.0, Q); for (const y of [0.18, 0.5]) b.a(hull([[0, 0.66, 0.68, 0, 0.3], [0.09, 0.66, 0.68, 0, 0.3]]), p.T, 0.34, -1.0, 1.0 + y, Q);
  for (const [x, y] of [[-0.3, 0.3], [0.3, 0.3], [-0.3, -0.3], [0.3, -0.3], [0, 0]]) b.a(lathe([[0, 0], [0.15, 0], [0.1, 0.14, 1], [0, 0.34, 1]], 5, 10), p.S, 0.34 + x, -1.0 + y, 1.68, Q); b.r(box(0.5, 0.07, 0.07), 0.34, -0.34, 1.3); b.r(box(0.07, 0.5, 0.07), 0.99, -1.0, 1.3);
}
function colCannon(b, p) {   // shoulder siege gun, pivots at its trunnion
  b.a(drum(0.26, 0.74), p.I, 0, 0, 0, 0, 0, Q); b.a(hull([[-0.72, 0.24, 0.24], [-0.6, 0.36, 0.36], [0.2, 0.36, 0.36], [0.44, 0.27, 0.27]]), p.M, 0, 0, 0, Q);
  b.a(lathe([[0, 0], [0.24, 0], [0.22, 0.3], [0.26, 0.32, 1], [0.26, 0.42, 1], [0.19, 0.46], [0.17, 1.3], [0.27, 1.34, 1], [0.29, 1.62, 1], [0.24, 1.7, 1], [0.15, 1.7, 2], [0.13, 1.3, 2], [0, 1.28, 2]], 12, 25), p.S, 0, 0, 0.36, Q);
  b.both(() => { b.a(box(0.05, 0.12, 0.2), p.D, 0.27, 0, 1.86); piston(b, p, [0.26, -0.24, -0.3], [0.2, -0.14, 0.9], 0.055); }); b.a(pan(0.66, 0.56, 0.6, 0.12, 0.1), p.A, 0, 0.4, -0.2, -Q); for (let i = 0; i < 3; i++) b.a(box(0.46, 0.06, 0.09), p.I, 0, 0.44, -0.42 + i * 0.2);
}
function colHead(b, p) {   // sunken great helm, broken crown of horns
  b.a(tube([[0, -0.3, -0.1, 0.3], [0, 0.1, 0, 0.26]], 10), p.I);
  b.a(hull([[-0.16, 0.26, 0.32, 0, 0.32, 0.06], [0.08, 0.36, 0.4, 0, 0.32, 0.1], [0.4, 0.35, 0.38, 0, 0.32, 0.08], [0.6, 0.2, 0.24, -0.03, 0.34, 0]]), p.A); b.a(box(0.62, 0.12, 0.1), p.D, 0, 0.22, 0.42); b.a(box(0.1, 0.34, 0.1), p.D, 0, 0.04, 0.45);
  b.both(() => { b.g(box(0.22, 0.055, 0.05), p.e, 0.16, 0.22, 0.47); b.a(plate([[-0.3, 0.1], [0.2, 0.12], [0.3, -0.1], [0.14, -0.32], [-0.14, -0.24]], 0.08, 0.025), p.M, 0.37, 0.04, 0.08, 0, -Q + 0.12); b.a(horn([[0.26, 0.42, 0], [0.62, 0.5, -0.06], [0.84, 0.82, 0.06], [0.78, 1.16, 0.16]], 0.13, 7, 7), p.B); });
  b.a(plate([[-0.34, 0], [0.4, 0], [0.46, 0.12], [0.1, 0.3], [-0.4, 0.34]], 0.09, 0.03), p.T, 0, 0.5, 0, 0, -Q); for (let i = -2; i <= 2; i++) if (i !== 1) b.a(plate([[-0.05, 0], [0.05, 0], [0.03, 0.18], [0, 0.28], [-0.03, 0.18]], 0.05, 0.015), p.T, i * 0.13, 0.42, 0.34 - abs(i) * 0.05, -0.12);
}
// ---- the thing inside: a lean duelling frame (authored ~4.2 tall)
function innTorso(b, p) {
  b.a(lathe([[0, -0.2], [0.34, -0.2, 1], [0.4, -0.1], [0.24, 0.1], [0, 0.12]], 12, 25), p.I); b.a(tube([[0, 0, -0.04, 0.17], [0, 0.4, -0.06, 0.2], [0, 0.8, -0.04, 0.24]], 8), p.I); for (let i = 0; i < 3; i++) b.a(ring(0.24 + i * 0.02, 0.04, 12, 4), p.S, 0, 0.12 + i * 0.13, -0.05, Q);
  b.both(() => { b.a(hull([[0.44, 0.2, 0.26, 0.02, 0.3, 0.04, 0, 0.2], [0.72, 0.36, 0.42, 0.04, 0.3, 0.1, 0, 0.4], [1.06, 0.4, 0.42, 0, 0.3, 0.08, 0, 0.46], [1.26, 0.24, 0.3, -0.06, 0.3, 0, 0, 0.36]]), p.M); b.a(pan(0.42, 0.24, 0.4, 0.1, 0.09), p.T, 0.46, 0.98, 0.5, -0.24, 0.3); b.a(pan(0.3, 0.2, 0.3, 0.08, 0.08), p.A, 0.32, 0.56, 0.42, 0.34, 0.24); for (let i = 0; i < 3; i++) b.a(horn([[0.2, 0, 0], [0.42, 0.02, 0.1], [0.34, 0, 0.36]], 0.045, 5, 5), p.B, 0, 0.18 + i * 0.13, -0.06); b.a(stack(0.09, 0.5), p.I, 0.28, 1.02, -0.38, -0.5); b.a(pan(0.5, 0.36, 0.44, 0.1, 0.08), p.A, 0.26, -0.24, 0.34, -0.3, 0.34); b.a(pan(0.44, 0.34, 0.5, 0.1, 0.08), p.M, 0.46, -0.24, 0, 0, Q, 0.3); });
  b.r(gem(0.22, 0.3, 8), 0, 0.84, 0.44, 0, 0, 0, [1, 1, 0.55]); b.a(ring(0.26, 0.045, 16, 4), p.T, 0, 0.84, 0.46); b.a(rag(0.5, 1.5), p.N, 0, -0.1, 0.4, 0.05); b.a(rag(0.9, 1.9), p.N, 0, 1.1, -0.5, 0.24);
  // helm: narrow visor, swept blades of horn
  b.a(tube([[0, 1.1, 0, 0.13], [0, 1.5, 0.06, 0.13]], 8), p.I); b.a(hull([[1.36, 0.12, 0.2, 0.12, 0.3, 0.12], [1.52, 0.22, 0.27, 0.08, 0.3, 0.12], [1.76, 0.21, 0.27, 0.04, 0.3, 0.06], [1.94, 0.1, 0.16, -0.02, 0.3, 0]]), p.M); b.a(box(0.36, 0.07, 0.06), p.D, 0, 1.64, 0.36);
  b.both(() => { b.g(box(0.15, 0.04, 0.05), p.e, 0.1, 1.64, 0.39, 0, 0.2, 0.2); b.a(horn([[0.16, 1.78, 0.06], [0.42, 1.98, -0.1], [0.5, 2.34, -0.36], [0.4, 2.66, -0.5]], 0.085, 6, 7), p.B); }); b.a(plate([[-0.3, 0], [0.3, 0], [0.12, 0.16], [-0.46, 0.4]], 0.06, 0.02), p.T, 0, 1.88, 0, 0, -Q);
}
function innArm(b, p) {
  b.a(drum(0.2, 0.36), p.I, 0, 0, 0, 0, 0, Q); b.a(hull([[-0.34, 0.16, 0.3, 0, 0.25, 0, 0, 0.2], [0.02, 0.26, 0.4, 0, 0.25, 0, 0, 0.14], [0.26, 0.18, 0.3, 0, 0.25, 0, 0, 0.06]]), p.M, 0.08, 0.04, 0, 0, 0, -0.2); b.a(horn([[0.3, 0.1, 0], [0.56, 0.24, -0.04], [0.68, 0.56, -0.12]], 0.08, 5, 5), p.B); b.a(pan(0.6, 0.44, 0.26, 0.08, 0.08), p.T, 0.4, -0.1, 0, 0, Q, -0.2);
  b.a(tube([[0.08, 0, 0, 0.13], [0.16, -0.62, -0.16, 0.11]], 7), p.I); b.a(hull([[-0.56, 0.12, 0.14], [-0.3, 0.17, 0.19], [-0.16, 0.14, 0.15]]), p.A, 0.12, 0, -0.06, 0.24); b.a(drum(0.15, 0.32), p.S, 0.16, -0.64, -0.16, 0, 0, Q);
  b.a(hull([[0, 0.13, 0.14], [0.14, 0.19, 0.2], [0.62, 0.17, 0.18], [0.78, 0.12, 0.12]]), p.M, 0.16, -0.66, -0.16, Q); b.a(rod([0.16, -0.8, 0.1], [0.16, -0.8, 0.86], 0.06, 8), p.S); b.a(lathe([[0.09, 0], [0.09, 0.16, 1], [0.05, 0.16, 2]], 8, 25), p.I, 0.16, -0.8, 0.82, Q);
  b.a(saber(2.1, 0.42, 0.075), p.S, 0.32, -0.58, 0.1, 0, -Q, 0); b.r(box(0.03, 0.05, 1.3), 0.37, -0.6, 0.86); b.a(box(0.12, 0.36, 0.16), p.T, 0.32, -0.58, 0.14);
}
const innThigh = (b, p) => { b.a(drum(0.2, 0.36), p.I, 0, 0, 0, 0, 0, Q); b.a(hull([[-0.9, 0.12, 0.13], [0, 0.15, 0.17]]), p.I); b.a(hull([[-0.74, 0.17, 0.19, 0.03, 0.3, 0.04], [-0.44, 0.23, 0.26, 0.04, 0.3, 0.06], [-0.1, 0.2, 0.23, 0.02, 0.3, 0.03]]), p.M); b.a(pan(0.34, 0.24, 0.5, 0.08, 0.07), p.T, 0, -0.42, 0.33, 0.06); piston(b, p, [0, -0.1, -0.24], [0, -0.86, -0.16], 0.05); };
const innShin = (b, p) => { b.a(drum(0.17, 0.36), p.S, 0, 0, 0, 0, 0, Q); b.a(horn([[0, 0, 0.1], [0, 0.1, 0.3], [0, 0.4, 0.36]], 0.1, 5, 5), p.B); b.a(hull([[-0.9, 0.09, 0.1], [0, 0.13, 0.14]]), p.I); b.a(hull([[-0.86, 0.13, 0.15, 0, 0.3, 0.04], [-0.4, 0.21, 0.24, -0.02, 0.3, 0.08], [-0.1, 0.17, 0.18, 0, 0.3, 0.04]]), p.M); b.a(saber(0.8, 0.2, 0.05), p.S, 0, -0.3, -0.24, 0, Q, 2.0); };
const innFoot = (b, p) => { b.a(drum(0.12, 0.3), p.S, 0, 0, 0, 0, 0, Q); b.a(hull([[-0.24, 0.17, 0.28, 0.08, 0.25], [-0.1, 0.14, 0.22, 0.04, 0.25], [0.08, 0.09, 0.1, 0, 0.25]]), p.M); for (const s of [-1, 1]) b.a(horn([[s * 0.1, -0.12, 0.3], [s * 0.13, -0.1, 0.5], [s * 0.14, -0.23, 0.68]], 0.08, 5, 4), p.S); };

// ======================================================================= COLOSSUS: behaviour
const COL1 = 0xff7a28, COL2 = 0xff3c1a, COL3 = 0xffb040, COL4 = 0xff4a5a;
const colRear = (e, src) => { const s = src && src.src && src.src.pos ? src.src.pos : src && src.pos ? src.pos : null; if (!s) return false; const dx = s.x - e.pos.x, dz = s.z - e.pos.z, l = hypot(dx, dz) || 1; return (sin(e.yaw) * dx + cos(e.yaw) * dz) / l < -0.25; };
const cannonAt = (e, s, o) => { _tp.x = e.pos.x + cos(e.yaw) * 2.2 * s + sin(e.yaw) * o; _tp.z = e.pos.z - sin(e.yaw) * 2.2 * s + cos(e.yaw) * o; return _tp; };
function siegeShot(e, ctx) { for (const s of [-1, 1]) { const q = cannonAt(e, s, 5); shoot(e, ctx, q.x, q.z, e.yaw, 31, 22, 'plasma', 2.1, 0, null, 3.6); K.fx(ctx, 'explosion', q.x, q.z, { radius: 1.8, color: e.def.glow, y: 7 }); K.fx(ctx, 'smoke', q.x, q.z, { y: 7, scale: 2.4 }); } if (ctx.shake) ctx.shake(0.55); e.kick = 1; }
function siegeLines(e, u, col) { for (let i = 0; i < 2; i++) { e.showLine(i, e.yaw, 40, 2.0, u, col, 4.5); offsetLine(e, i, i ? 2.2 : -2.2); } }
const COLACTS = {
  siege(e, dt, ctx) {
    const two = e.phase >= 2;
    if (e.at < 1.35) { if (e.at < 0.95) e.face(0.95, dt); e.k = e.at / 1.35; siegeLines(e, e.k, e.at < 0.95 ? e.def.glow : HOT); }
    if (at(e, 1.35)) { siegeShot(e, ctx); e.hideLine(0); e.hideLine(1); }
    if (two && e.at > 1.75 && e.at < 2.65) { if (e.at < 2.3) e.face(1.1, dt); siegeLines(e, (e.at - 1.75) / 0.9, e.at < 2.3 ? e.def.glow : HOT); }
    if (two && at(e, 2.65)) { siegeShot(e, ctx); e.hideLine(0); e.hideLine(1); }
    return e.at > (two ? 3.5 : 2.4);
  },
  stomp(e, dt, ctx) {
    if (e.at < 1.25) { e.k = e.at / 1.25; warn(e, 0, e.pos.x, e.pos.z, 10.5, e.k, e.def.glow); e.lift = min(1, e.at / 0.9); }
    if (at(e, 1.25)) { e.lift = 0; e.hideRing(0); blast(e, ctx, e.pos.x, e.pos.z, 10.5, 30, e.def.glow, 1); K.fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 16, scale: 1.4, color: 0x8a7a68, y: 0.6 }); nova(e, ctx, 20, 13, 9, K.R(ctx) * TAU, 2); }
    if (e.phase >= 2) { if (e.at > 1.5 && e.at < 2.5) { e.k = e.at - 1.5; e.lift = min(1, e.k * 1.3); warn(e, 0, e.pos.x, e.pos.z, 12.5, e.k, e.def.glow); } if (at(e, 2.5)) { e.lift = 0; e.hideRing(0); blast(e, ctx, e.pos.x, e.pos.z, 12.5, 30, e.def.glow, 1); nova(e, ctx, 24, 15, 9, K.R(ctx) * TAU, 3); } }
    return e.at > (e.phase >= 2 ? 3.8 : 2.4);
  },
  barrage(e, dt, ctx) {   // plants itself: the best moment to get behind it
    e.k = e.at < 0.8 ? e.at / 0.8 : 0.3; e.face(0.35, dt); if (e.at < 0.8) warn(e, 0, e.pos.x, e.pos.z, 5.5, e.at / 0.8, e.def.glow);
    if (at(e, 0.8)) e.hideRing(0);
    const i = every(e, 0.8, 0.2, e.phase >= 2 ? 10 : 7), t = e.tgt;
    if (i >= 0 && t) { const a = K.R(ctx) * TAU, d = i % 3 === 0 ? 0 : 4 + K.R(ctx) * 5, q = cannonAt(e, i & 1 ? 1 : -1, -1); lob(e, q.x, 9, q.z, t.pos.x + e.tvx * 0.9 + sin(a) * d, t.pos.z + e.tvz * 0.9 + cos(a) * d, 1.55, 0, 4.2, 20, 13); e.kick = 0.6; K.fx(ctx, 'smoke', q.x, q.z, { y: 10, scale: 1.8 }); if (ctx.shake) ctx.shake(0.12); }
    return e.at > (e.phase >= 2 ? 4.2 : 3.6);
  },
  gatling(e, dt, ctx) {   // a slow hose of fire: run around it, not away from it
    const L = e.phase >= 2 ? 3.2 : 2.7;
    if (e.at < 0.8) { e.k = e.at / 0.8; e.face(0.9, dt); for (const s of [0, 1]) e.showLine(s, e.yaw + (s ? 0.17 : -0.17), 30, 0.7, e.k, e.def.glow, 5); e.spin = e.k; return false; }
    if (at(e, 0.8)) { e.hideLine(0); e.hideLine(1); }
    if (e.at < 0.8 + L) {
      e.spin = 1; e.k = 0.35; e.face(e.phase >= 2 ? 0.72 : 0.56, dt); const i = every(e, 0.8, 0.075, 60);
      if (i >= 0) { const q = cannonAt(e, 2.1, 5.2); shoot(e, ctx, q.x, q.z, e.yaw - 0.1 + sin(e.at * 5) * 0.13 + (K.R(ctx) - 0.5) * 0.07, 25, 5, 'bullet', 1.4); if (e.phase >= 2 && i % 8 === 0) for (const s of [-1, 1]) { const w = cannonAt(e, s, 5); shoot(e, ctx, w.x, w.z, e.yaw + s * 0.5, 17, 9, 'plasma', 1.4); } }
      return false;
    }
    return e.at > L + 1.9;
  },
  trample(e, dt, ctx) {
    if (e.at < 1.2) { e.k = e.at / 1.2; if (e.at < 0.8) e.face(1.2, dt); e.showLine(0, e.yaw, 30, 8.4, e.k, e.at < 0.8 ? e.def.glow : HOT); return false; }
    if (!e.lock) { e.lock = true; e.hideLine(0); e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); e.hitL.length = 0; e.trav = 0; e.run = 1; }
    if (e.run) {
      const s = 19 * dt; e.pos.x += e.dvx * s; e.pos.z += e.dvz * s; e.trav += s; e._want += s; e.k = 0.7; e.runT = e.at;
      if (K.contact(e, ctx, 28, 0.4)) { if (ctx.shake) ctx.shake(0.6); } if (K.R(ctx) < dt * 14) K.fx(ctx, 'smoke', e.pos.x + (K.R(ctx) - 0.5) * 6, e.pos.z + (K.R(ctx) - 0.5) * 6, { y: 0.6, scale: 2, color: 0x8a7a68 }); K.terrain(ctx, e.pos.x + e.dvx * 3, e.pos.z + e.dvz * 3, 4, 40);
      const wall = keepIn(e, ctx, e.radius + 0.4) || (e.trav > 3 && e.bumped); if (wall || e.trav > 28) { e.run = 0; if (wall) { blast(e, ctx, e.pos.x + e.dvx * 4, e.pos.z + e.dvz * 4, 6, 18, e.def.glow, 1); e.runT += 0.9; } } return false;
    }
    e.k = 0; return e.at > e.runT + 1.3;   // winded; longer if it hit a wall
  },
  swat(e, dt, ctx) {
    const cx = e.pos.x + sin(e.yaw) * 6.2, cz = e.pos.z + cos(e.yaw) * 6.2; if (e.at < 0.9) { e.k = e.at / 0.9; if (e.at < 0.6) e.face(1.3, dt); warn(e, 0, cx, cz, 5.8, e.k, e.def.glow); e.ram = -e.k; }
    if (at(e, 0.9)) { e.ram = 1; e.hideRing(0); blast(e, ctx, cx, cz, 5.8, 28, e.def.glow, 0.8); for (let i = -2; i <= 2; i++) shoot(e, ctx, cx, cz, e.yaw + i * 0.3, 16, 8, 'plasma', 1.3); }
    if (e.at > 1.3) e.ram = ease(e.ram, 0, dt, 5); return e.at > 1.9;
  },
  // the hull gives out: it kneels, splits down the gate and throws its own plating
  crack(e, dt, ctx) {
    e.invuln = 0.25; const c = e.def.glow, x = e.pos.x, z = e.pos.z;
    if (e.at < 2.5) {
      e.k = 0.5 + 0.5 * sin(e.at * 34); e.open = e.at < 1.1 ? 0.04 * sin(e.at * 40) : (e.at - 1.1) / 1.4; if (e.at > 1.2) warn(e, 0, x, z, 11, (e.at - 1.2) / 1.3, c);
      if ((e.nextFx -= dt) <= 0) { e.nextFx = 0.17; const a = K.R(ctx) * TAU, r = 1.5 + K.R(ctx) * 3; K.fx(ctx, 'explosion', x + sin(a) * r, z + cos(a) * r, { radius: 1.6 + e.at * 0.6, color: c, y: 2 + K.R(ctx) * 6 }); K.fx(ctx, 'fire', x + sin(a) * r, z + cos(a) * r, { y: 3 + K.R(ctx) * 5, scale: 2 }); if (ctx.shake) ctx.shake(0.3 + e.at * 0.2); }
      return false;
    }
    if (at(e, 2.5)) {
      e.hideRing(0); if (ctx.slowMo) ctx.slowMo(0.3, 0.9); K.aoeHit(e, ctx, x, z, 11, 26); K.terrain(ctx, x, z, 11, 120); for (let i = 0; i < 3; i++) K.fx(ctx, 'explosion', x + (i - 1) * 2, z, { radius: 9 - i, color: i ? 0xffe0a0 : c, y: 2 + i * 2 }); K.fx(ctx, 'ring', x, z, { radius: 17, life: 0.7, color: c }); K.fx(ctx, 'debris', x, z, { count: 34, scale: 2.2, color: 0x6a3826, y: 5 }); if (ctx.shake) ctx.shake(1.6);
      breakHull(e); e.barName = 'MATRYON UNBOUND'; e.maxHp = e.innerHp; e.hp = 1; e.def.speed = 9; e.radius = 2.0; e.hgt = 5.6; e.fxS = 1.5; e.fxSz = 1.3; e.fxRate = 1.2; e.shotY = 3; tint(e, COL3); e.yaw = e.tyaw;
    }
    const u = min(1, (e.at - 2.5) / 1.1); e.hp = max(1, e.innerHp * u); e.air = sin(min(1, u * 1.15) * PI) * 6; e.k = 1 - u; e.face(6, dt);
    if (at(e, 3.45)) { K.fx(ctx, 'ring', x, z, { radius: 9, color: COL3 }); K.fx(ctx, 'explosion', x, z, { radius: 4, color: COL3, y: 0.4 }); if (ctx.shake) ctx.shake(0.7); }
    if (e.at > 3.8) { e.hp = e.maxHp; e.air = 0; e.form = 2; e.phase = 3; e.minHp = undefined; e.def.acts = INNACTS; e.def.starts = INNSTART; e.last = ''; return true; }
    return false;
  },
};
const INNSTART = { dash: (e) => { e.chain = e.phase >= 4 ? 4 : 2; e.ct = 0; e.run = 0; }, leap: (e) => { e.sx = e.pos.x; e.sz = e.pos.z; }, waves: (e) => { e.chain = e.phase >= 4 ? 3 : 2; } };
const INNACTS = {
  dash(e, dt, ctx) {   // chained cuts, each on its own line; kneels when spent
    e.ct += dt; const w = e.phase >= 4 ? 0.48 : 0.6;
    if (e.chain > 0) {
      if (!e.run) {
        e.k = e.ct / w; if (e.ct < w - 0.22) e.face(9, dt); e.showLine(0, e.yaw, 24, 3.4, min(1, e.k), e.ct < w - 0.22 ? e.def.glow : HOT); e.slash = -1;
        if (e.ct >= w) { e.hideLine(0); e.run = 1; e.trav = 0; e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); e.hitL.length = 0; e.dl = K.clamp(e.td + 6, 12, 23); K.fx(ctx, 'smoke', e.pos.x, e.pos.z, { y: 0.6, scale: 1.8, color: 0x8a7a68 }); }
      } else {
        const s = 48 * dt; e.pos.x += e.dvx * s; e.pos.z += e.dvz * s; e.trav += s; e._want += s; e.slash = 1; e.k = 0.8; K.contact(e, ctx, 17, 0.7); if (K.R(ctx) < dt * 40) K.fx(ctx, 'flash', e.pos.x, e.pos.z, { y: 2.6, radius: 3, color: e.def.glow });
        const wall = keepIn(e, ctx, e.radius + 0.3) || (e.trav > 3 && e.bumped); if (wall || e.trav >= e.dl) { e.run = 0; e.ct = 0; e.chain--; K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 4, color: e.def.glow }); }
      }
      e.runT = e.at; return false;
    }
    e.slash = 0; e.k = 0; e.rest = 1; return e.at > e.runT + 1.35;
  },
  waves(e, dt, ctx) {   // sword beams
    const n = e.phase >= 4 ? 7 : 5, g = 0.8;
    if (e.n < e.chain) { const t = e.at - e.n * g; e.k = t / g; if (t < 0.5) e.face(6, dt); for (let i = 0; i < n; i++) e.showLine(i, e.yaw + (i - (n - 1) / 2) * 0.24 + (e.n & 1 ? 0.12 : 0), 28, 1.0, min(1, e.k), t < 0.5 ? e.def.glow : HOT, 1.6); e.slash = -min(1, t / 0.5);
      if (t >= g) { for (let i = 0; i < n; i++) shoot(e, ctx, e.pos.x, e.pos.z, e.yaw + (i - (n - 1) / 2) * 0.24 + (e.n & 1 ? 0.12 : 0), 34, 11, 'plasma', 1.5, 2); e.n++; e.slash = 1; if (ctx.shake) ctx.shake(0.25); } e.runT = e.at; return false; }
    for (let i = 0; i < n; i++) e.hideLine(i); e.slash = ease(e.slash, 0, dt); e.k = 0; return e.at > e.runT + 0.75;
  },
  guns(e, dt, ctx) {   // strafing run with both wrist guns
    if (e.at < 0.45) { e.k = e.at / 0.45; e.face(6, dt); e.showLine(0, e.yaw, 24, 0.8, e.k, e.def.glow, 2); return false; } if (at(e, 0.45)) e.hideLine(0);
    if (e.at < 2.9) { const fw = K.clamp((e.td - 12) * 0.25, -1, 1); e.move(e.tnx * fw - e.tnz * e.dir, e.tnz * fw + e.tnx * e.dir, 10.5, dt); e.face(2.6, dt); e.k = 0.3; const i = every(e, 0.45, 0.11, 22); if (i >= 0 && i % 7 < 5) { const s = i & 1 ? 1 : -1; shoot(e, ctx, e.pos.x + cos(e.yaw) * s * 1.1, e.pos.z - sin(e.yaw) * s * 1.1, e.yaw + (K.R(ctx) - 0.5) * 0.08, 27, 6, 'bullet', 1.3, 2.4); } return false; }
    return e.at > 3.5;
  },
  leap(e, dt, ctx) {
    const T = 1.05; if (e.at < T) {
      if (e.at < 0.6 && e.tgt) { e.lx = e.tgt.pos.x + e.tvx * 0.35; e.lz = e.tgt.pos.z + e.tvz * 0.35; } warn(e, 0, e.lx, e.lz, 6, e.at / T, e.def.glow); e.face(8, dt); const u = K.clamp((e.at - 0.25) / (T - 0.25), 0, 1), v = u * u * (3 - 2 * u);
      e.air = sin(u * PI) * 9; e.pos.x = e.sx + (e.lx - e.sx) * v; e.pos.z = e.sz + (e.lz - e.sz) * v; keepIn(e, ctx, e.radius + 0.3); e.slash = -u; e.k = u; return false; }
    if (at(e, T)) { e.air = 0; e.slash = 1; e.hideRing(0); blast(e, ctx, e.pos.x, e.pos.z, 6, 24, e.def.glow, 0.9); nova(e, ctx, e.phase >= 4 ? 22 : 16, 15, 8, K.R(ctx) * TAU, 2); }
    e.slash = ease(e.slash, 0, dt, 3); e.k = 0; e.rest = 1; return e.at > T + 0.95;
  },
  whirl(e, dt, ctx) {   // blade storm: outrun it, then punish the stagger
    const L = e.phase >= 4 ? 3.0 : 2.4; if (e.at < 0.7) { e.k = e.at / 0.7; warn(e, 0, e.pos.x, e.pos.z, 5.6, e.k, e.def.glow); e.slash = -e.k; return false; }
    if (e.at < 0.7 + L) { e.whirl = 1; e.k = 0.5; e.showRing(0, e.pos.x, e.pos.z, 5.6, 0.6, e.def.glow); e.move(e.tnx, e.tnz, e.phase >= 4 ? 9.2 : 8.2, dt); e.yaw += dt * 17; const i = every(e, 0.7, 0.42, 9); if (i >= 0) { K.aoeHit(e, ctx, e.pos.x, e.pos.z, 5.2, 9); if (e.phase >= 4) for (let k = 0; k < 4; k++) shoot(e, ctx, e.pos.x, e.pos.z, e.yaw + k * Q, 15, 7, 'plasma', 1.2, 3); } return false; }
    if (e.whirl) { e.whirl = 0; e.hideRing(0); e.slash = 0; } e.k = 0; e.rest = 1; return e.at > L + 2.3;
  },
};
function breakHull(e) {
  const T = e.tel; e.mesh.updateMatrixWorld(true); const dead = new THREE.MeshBasicMaterial({ color: 0x3a1206 }); e.mats.push(dead); e.chunks = [];
  for (const [g, s, up] of e.hullParts) {
    const w = new THREE.Vector3(); T.attach(g); g.getWorldPosition(w); g.traverse(o => { if (o.isMesh) { if (o.material === e.M.glow) o.material = dead; else if (o.material === e.M.lit) o.visible = false; } });
    let dx = w.x - e.pos.x, dz = w.z - e.pos.z; const l = hypot(dx, dz); if (l < 0.5) { dx = cos(e.yaw) * (s || 1); dz = -sin(e.yaw) * (s || 1); } else { dx /= l; dz /= l; }
    e.chunks.push({ g, x: w.x, y: w.y, z: w.z, vx: dx * (7 + Math.random() * 6), vz: dz * (7 + Math.random() * 6), vy: up + Math.random() * 6, rx: (Math.random() - 0.5) * 5, rz: (Math.random() - 0.5) * 5, t: 0 });
  }
  e.parts.outer.visible = false; e.parts.inner.visible = true;
}
function updChunks(e, dt) {   // world-space wreckage: bounces, lies there a while, sinks
  const C = e.chunks; if (!C) return;
  for (const c of C) {
    if (c.t < 0) continue; c.t += dt; c.vy -= 24 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.y += c.vy * dt; const fl = 0.9;
    if (c.t < 3.4 && c.y < fl) { c.y = fl; if (c.vy < -4) c.vy *= -0.28; else c.vy = 0; const f = Math.exp(-5 * dt); c.vx *= f; c.vz *= f; c.rx *= f; c.rz *= f; }
    if (c.t >= 3.4) { c.vy = -1.6; c.vx = c.vz = 0; } c.g.position.set(c.x - e.pos.x, c.y, c.z - e.pos.z); c.g.rotation.x += c.rx * dt; c.g.rotation.z += c.rz * dt; if (c.t > 5.2) { c.t = -1; c.g.visible = false; if (c.g.parent) c.g.parent.remove(c.g); }
  }
}
const COLOSSUS = {
  hp: 430, tierHp: 1, radius: 4.2, speed: 3.6, scale: 2.4, rise: 9, boss: true, muzzle: 5, muzzleY: 6, glow: COL1, death: 'blow', deathDur: 2.6, stunResist: 0.12, slowK: 0.85, steady: 5,
  build(e) {
    const M = mats(e, COL1), p = e.parts, P = P_COL; e.def.acts = COLACTS; e.def.starts = null; e.barName = 'COLOSSUS MATRYON'; e.shotY = 5;
    const o = p.outer = grp(e.body, 0, 0, 0), W = 0.6, L1 = 0.78, L2 = 0.8, A = 0.36, H = 1.78;
    p.pelvis = put(grp(o, 0, H, 0), M, 'c_pel', b => colPelvis(b, P));
    p.legs = makeLegs(o, 0.92, H - 0.16, L1, L2, A);
    for (const L of p.legs) { put(L.hip, M, 'c_th' + L.side, b => { b.side = L.side; colThigh(b, P, W, L1); }); put(L.knee, M, 'c_sh' + L.side, b => { b.side = L.side; colShin(b, P, W, L2); }); put(L.foot, M, 'c_ft', b => colFoot(b, P, W, A)); }
    p.torso = grp(o, 0, H + 0.34, 0); p.frame = put(grp(p.torso, 0, 0, 0), M, 'c_fr', b => colFrame(b, P)); p.half = [];
    for (const s of [-1, 1]) p.half.push(put(grp(p.torso, 0, 0, 0), M, 'c_hf' + s, b => { b.side = s; colHalf(b, P); }));
    p.head = put(grp(p.torso, 0, 1.62, 0.34), M, 'c_hd', b => colHead(b, P));
    p.gun = put(grp(p.torso, 1.52, 1.1, 0), M, 'c_ag', b => colArmGun(b, P)); p.rot = put(grp(p.gun, 0.34, -0.98, 0.92), M, 'c_br', b => colBarrels(b, P));
    p.maul = put(grp(p.torso, -1.52, 1.1, 0), M, 'c_am', b => { b.side = -1; colArmMaul(b, P); });
    p.can = [-1, 1].map(s => put(grp(p.torso, s * 0.92, 1.98, -0.2), M, 'c_cn', b => colCannon(b, P)));
    // inner machine, authored at its own size and scaled down inside the hull
    const n = p.inner = grp(e.body, 0, 0, 0), I = P_INN; n.scale.setScalar(0.56); n.visible = false; p.iLegs = makeLegs(n, 0.36, 1.86, 0.9, 0.9, 0.24);
    for (const L of p.iLegs) { put(L.hip, M, 'i_th', b => innThigh(b, I)); put(L.knee, M, 'i_sh', b => innShin(b, I)); put(L.foot, M, 'i_ft', b => innFoot(b, I)); }
    p.iTorso = put(grp(n, 0, 2.1, 0), M, 'i_to', b => innTorso(b, I)); p.iArm = [-1, 1].map(s => put(grp(p.iTorso, s * 0.84, 1.0, 0), M, 'i_ar' + s, b => { b.side = s; innArm(b, I); }));
    e.hullParts = [[p.half[0], -1, 12], [p.half[1], 1, 12], [p.head, 0, 20], [p.gun, 1, 11], [p.maul, -1, 11], [p.can[0], -1, 16], [p.can[1], 1, 16], [p.legs[0].hip, -1, 5], [p.legs[1].hip, 1, 5], [p.pelvis, 1, 4], [p.frame, -1, 7]];
    makeBombs(e, 12); const tot = e.maxHp; e.maxHp = e.hp = Math.round(tot * 0.6); e.innerHp = Math.round(tot * 0.4); e.minHp = 0;
    e.phase = 1; e.form = 0; e.act = null; e.last = ''; e.at = 0; e.ap = 0; e.cd = 1.8; e.lift = 0; e.kick = 0; e.spin = 0; e.ram = 0; e.open = 0; e.air = 0; e.slash = 0; e.whirl = 0; e.rest = 0; e.run = 0; e.gA = 0; e.wk = 0; e.vfx = 0;
  },
  dmgIn(e, a, src) {   // engine deck: +50% from behind
    if (e.form !== 0 || !colRear(e, src)) return a;
    if (e._ctx && e.t > e.vfx) { e.vfx = e.t + 0.12; K.fx(e._ctx, 'spark', e.pos.x - sin(e.yaw) * 3.4, e.pos.z - cos(e.yaw) * 3.4, { y: 6.5, color: 0xffd060, scale: 1.6 }); } return a * 1.5;
  },
  onMin(e) { if (e.form !== 0) return false; e.form = 1; e.hp = 1; e.invuln = 9; tidy(e); clearBombs(e); e.nextFx = 0; e.stunT = 0; e.lift = e.spin = e.ram = e.run = 0; if (e._ctx && e._ctx.slowMo) e._ctx.slowMo(0.35, 0.8); begin(e, 'crack'); return true; },
  onDie(e) { clearBombs(e); if (e.beam) e.beam.visible = false; },
  think(e, dt, ctx) {
    updBombs(e, dt, ctx); e._firedAt = ctx.time; e.rest = 0;
    if (!e.act || e.act !== 'crack') { if (!e.tgt) { tidy(e); e.act = null; return; } }
    if (e.act) { if (step(e, dt, ctx)) endAct(e, e.form ? (e.phase >= 4 ? 0.3 : 0.55) : e.phase >= 2 ? 0.65 : 1.0); return; }
    const f = e.hp / e.maxHp;
    if (e.form === 0) {
      if (e.phase === 1 && f < 0.5) { e.phase = 2; tint(e, COL2); K.fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 6, color: COL2, y: 5 }); K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 15, color: COL2 }); if (ctx.shake) ctx.shake(0.9); begin(e, 'stomp'); return; }
      if (e.td > 13 || !e.los) e.move(e.tnx, e.tnz, 3.6 + e.phase * 0.5, dt); keepIn(e, ctx, e.radius + 0.3); e.face(0.8 + e.phase * 0.1, dt); e.cd -= dt;
      if (e.cd <= 0 && e.td < 55) { const d = K.wrapAng(e.tyaw - e.yaw), front = abs(d) < 0.7, near = e.td < 11; begin(e, pick(e, ctx, [['siege', front && e.td > 7 ? 3 : 0], ['stomp', near ? 3.4 : 0], ['swat', near && front ? 3 : 0], ['barrage', e.td > 6 ? 2.2 : 0.8], ['gatling', front ? 2.4 : 0.6], ['trample', front && e.td > 9 && e.los ? (e.phase >= 2 ? 2.4 : 1.2) : 0]])); }
      return;
    }
    if (e.phase === 3 && f < 0.45) { e.phase = 4; tint(e, COL4); K.fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 5, color: COL4, y: 3 }); K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 13, color: COL4 }); if (ctx.shake) ctx.shake(0.8); begin(e, 'whirl'); return; }
    const fw = e.td > 10 || !e.los ? 1 : e.td < 5 ? -0.5 : 0; e.move(e.tnx * fw - e.tnz * e.dir * 0.8, e.tnz * fw + e.tnx * e.dir * 0.8, 9, dt); keepIn(e, ctx, e.radius + 0.3); e.face(7, dt); e.cd -= dt;
    if (e.cd <= 0) { e.dir = K.R(ctx) < 0.5 ? -1 : 1; begin(e, pick(e, ctx, [['dash', 3], ['waves', e.td > 6 ? 2 : 1], ['guns', 1.6], ['leap', e.td > 7 ? 2.4 : 1], ['whirl', e.td < 13 ? 2 : 0.6]])); }
  },
  anim(e, dt) {
    const p = e.parts, R = e.act === 'trample' && e.run; updChunks(e, dt); e.kick = max(0, e.kick - dt * 3);
    if (e.form < 2 && p.outer.visible) {
      e.wk += dt * (R ? 9 : 2.6 * e.mv); const amt = R ? 1 : min(1, e.mv), kn = e.form === 1 ? min(1, e.at / 0.9) : 0, cr = e.act === 'trample' && !R ? min(1, e.at) * 0.5 : 0, bob = abs(sin(e.wk)) * 0.05 * amt - kn * 0.42 - cr * 0.2 - (e.act === 'barrage' ? 0.12 : 0) - e.kick * 0.04;
      p.legs[1].lift = e.lift * 0.62; poseLegs(p.legs, e.wk, amt, 0.18, bob); p.pelvis.position.y = 1.78 + bob; p.torso.position.y = 2.12 + bob; p.pelvis.rotation.z = p.torso.rotation.z = sin(e.wk) * 0.05 * amt + e.lift * 0.09 + (kn ? sin(e.at * 38) * 0.02 : 0);
      p.torso.rotation.x = (R ? 0.24 : 0) + cr * 0.3 - e.kick * 0.05 + kn * 0.16; p.torso.rotation.y = e.ram * -0.3 + sin(e.t * 0.7) * 0.03;
      const op = max(0, e.open); p.half[0].rotation.y = -op * 0.62; p.half[1].rotation.y = op * 0.62; p.half[0].position.x = -op * 0.42; p.half[1].position.x = op * 0.42; p.half[0].rotation.z = op * 0.1; p.half[1].rotation.z = -op * 0.1;
      const up = e.act === 'barrage' ? min(1, e.at * 1.6) : 0; for (let i = 0; i < 2; i++) { const c = p.can[i]; c.rotation.x = ease(c.rotation.x, up ? -1.0 : 0.05, dt, 5); c.position.z = -0.2 - e.kick * 0.28 * (up ? 0.5 : 1); }
      e.spin = max(0, e.spin - dt * (e.act === 'gatling' ? 0 : 1.2)); e.gA += dt * 26 * e.spin; p.rot.rotation.z = e.gA; p.gun.rotation.x = ease(p.gun.rotation.x, e.act === 'gatling' ? -0.12 : 0.06 + sin(e.wk) * 0.14 * amt + kn * 0.3, dt, 6); p.maul.rotation.x = e.ram < 0 ? 0.7 * -e.ram : -0.35 * e.ram - sin(e.wk) * 0.14 * amt + kn * 0.3; p.maul.position.z = e.ram > 0 ? e.ram * 0.75 : e.ram * 0.25;
      p.head.rotation.y = K.clamp(K.wrapAng(e.tyaw - e.yaw), -0.8, 0.8) * 0.7; p.head.rotation.x = kn * 0.35;
      return;
    }
    e.wk += dt * 9 * e.mv; const amt = min(1, e.mv), air = e.air > 0.2 ? 1 : 0, ds = e.act === 'dash' && e.run ? 1 : 0, bob = abs(sin(e.wk)) * 0.07 * amt - e.rest * 0.34 - ds * 0.3 - (e.act === 'dash' && !ds && !e.rest ? 0.3 : 0); e.bobS = ease(e.bobS || 0, bob, dt, 12);
    p.iLegs[0].lift = p.iLegs[1].lift = air * 0.35; poseLegs(p.iLegs, e.wk, ds || air ? 0 : amt, ds ? 0.75 : 0.24, e.bobS, 0.36); e.body.position.y += e.air; p.iTorso.position.y = 2.1 + e.bobS; p.iTorso.rotation.x = ease(p.iTorso.rotation.x, ds ? 0.75 : e.rest ? 0.5 : 0.12 + amt * 0.12, dt, 12); p.iTorso.rotation.y = e.whirl ? 0 : ease(p.iTorso.rotation.y, e.slash * 0.35, dt, 16);
    for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, a = p.iArm[i]; a.rotation.x = ease(a.rotation.x, e.whirl ? -0.5 : e.slash < 0 ? -1.5 : e.slash > 0 ? 0.35 : e.act === 'guns' ? -0.15 : -0.2 + s * sin(e.wk) * 0.4 * amt, dt, 18); a.rotation.z = ease(a.rotation.z, s * (e.whirl ? 1.2 : e.slash ? 0.5 : 0.14), dt, 14); a.rotation.y = ease(a.rotation.y, e.slash > 0 ? -s * 0.7 : e.slash < 0 ? s * 0.6 : 0, dt, 18); }
  },
  deathUpdate(e, dt) { updChunks(e, dt); return false; },
};

// ======================================================================= THE CARRION CARRIER: models (nose = +z, authored ~5.6 long, drawn x2.4)
const along = hull;   // turn with rx = Q: loft height runs along +z, loft depth runs downward
const BAYS = [[0.98, 0.42, 1.0], [1.08, 0.42, 0.0], [0.98, 0.42, -1.0]];
function hivHull(b, p) {
  b.a(along([[-2.5, 0.3, 0.3, -0.1, 0.4], [-2.1, 0.62, 0.52, 0, 0.36, 0.05], [-1.2, 0.9, 0.7, 0.04, 0.34, 0.16], [0.2, 0.98, 0.74, 0.04, 0.34, 0.2], [1.3, 0.8, 0.62, 0.02, 0.34, 0.14], [1.9, 0.46, 0.42, -0.02, 0.36, 0.05]]), p.M, 0, 0, 0, Q);
  // spine ridge: vertebrae over an armoured deck
  b.a(along([[-1.9, 0.26, 0.1], [-1.5, 0.4, 0.16], [1.1, 0.4, 0.16], [1.5, 0.24, 0.1]]), p.A, 0, 0.74, 0, Q);
  for (let i = 0; i < 9; i++) { const z = -1.7 + i * 0.38; b.a(hull([[0, 0.17, 0.12], [0.1, 0.13, 0.1], [0.2 + 0.12 * sin(i / 8 * PI), 0.035, 0.05, -0.1]]), p.B, 0, 0.84, z); b.both(() => b.a(horn([[0.1, 0, 0], [0.3, 0.02, 0], [0.42, -0.1, 0.03]], 0.05, 5, 4), p.B, 0, 0.88, z)); }
  b.both(() => {
    // ribs clasping the hull
    for (let i = 0; i < 4; i++) { const z = -1.5 + i * 1.0, w = i === 0 || i === 3 ? 0.92 : 1.0; b.a(horn([[0.36, 0.86, 0], [w, 0.62, 0.02], [w * 1.16, 0.0, 0.05], [w * 0.8, -0.62, 0.1], [0.24, -0.98, 0.16]], 0.1, 6, 9), p.B, 0, 0, z); }
    // launch bays: raised coaming, lit throat
    for (const [x, y, z] of BAYS) { b.r(box(0.5, 0.03, 0.62), x - 0.06, y + 0.12, z, 0, 0, -0.62); for (const s of [-1, 1]) b.a(box(0.62, 0.2, 0.08), p.T, x - 0.02, y + 0.14, z + s * 0.36, 0, 0, -0.62); b.a(box(0.08, 0.2, 0.78), p.I, x + 0.24, y - 0.03, z, 0, 0, -0.62); b.a(box(0.1, 0.22, 0.78), p.I, x - 0.27, y + 0.33, z, 0, 0, -0.62); for (const s of [-1, 1]) b.g(box(0.06, 0.06, 0.06), 0xff5030, x + 0.26, y + 0.08, z + s * 0.36); }
    // wing stubs, engine nacelles and gun pods
    for (const [z, w] of [[1.15, 1.72], [-1.45, 1.9]]) {
      b.a(tube([[0.7, 0.1, z, 0.16], [w - 0.3, 0.28, z, 0.13]], 7), p.I); b.a(plate([[0, -0.3], [w - 0.9, -0.2], [w - 0.8, 0.12], [0, 0.36]], 0.1, 0.03), p.M, 0.72, 0.28, z, -Q, 0, 0); piston(b, p, [0.72, -0.3, z], [w - 0.2, 0.12, z], 0.05);
      b.a(lathe([[0.44, -0.24, 1], [0.54, -0.2, 0], [0.56, 0.12, 0], [0.5, 0.26, 1], [0.43, 0.26, 2], [0.4, 0, 2], [0.42, -0.24, 2]], 16, 30), p.A, w + 0.18, 0.3, z); b.a(ring(0.55, 0.045, 16, 4), p.T, w + 0.18, 0.36, z, Q); for (const a of [0, Q]) b.a(box(0.96, 0.05, 0.06), p.I, w + 0.18, 0.12, z, 0, a); b.a(horn([[0.5, 0, 0], [0.74, 0.08, -0.05], [0.88, 0.3, -0.16]], 0.08, 5, 5), p.B, w + 0.18, 0.3, z);
    }
    b.a(drum(0.2, 0.3), p.I, 0.98, -0.3, 1.5); for (const s of [-1, 1]) b.a(lathe([[0.05, 0], [0.06, 0.7], [0.09, 0.72, 1], [0.09, 0.9, 1], [0.04, 0.9, 2]], 7, 25), p.S, 0.98 + s * 0.09, -0.32, 1.55, Q); b.a(hull([[-0.16, 0.2, 0.24], [0.02, 0.24, 0.28], [0.16, 0.16, 0.2]]), p.M, 0.98, -0.24, 1.46);
    b.a(pan(0.9, 0.7, 0.6, 0.16, 0.1), p.M, 0.62, -0.44, 0.4, 0, Q, 0.8); b.a(pan(0.8, 0.6, 0.5, 0.14, 0.1), p.A, 0.6, -0.42, -0.7, 0, Q, 0.8); louver(b, p, 0.42, 0.3, 3, 0.3, 0.1, -2.5, 0, PI, true);
    b.a(plate([[0, 0], [0.9, -0.5], [1.1, -0.42], [0.8, 0.12], [0.1, 0.46]], 0.07, 0.025), p.M, 0.2, 0.36, -2.0, -Q + 0.3, 0, 0.2); b.a(rag(0.3, 1.0), p.N, 0.72, -0.44, -1.9, 0.3); chain(b, p, [0.5, -0.66, 1.0], [0.56, -0.66, -0.9], 0.36, 13, 0.055);
  });
  b.a(plate([[-0.5, 0], [0.5, 0], [0.2, 0.42], [-0.3, 0.9], [-0.56, 0.86]], 0.08, 0.03), p.M, 0, 0.6, -1.9, 0, -Q); for (let i = 0; i < 4; i++) b.a(lathe([[0, -0.16], [0.09, -0.1], [0.1, 0.12, 1], [0, 0.2]], 7, 25), p.S, 0, -0.92, -0.9 + i * 0.5, Q); b.a(box(0.12, 0.1, 2.0), p.I, 0, -0.8, -0.1);
}
function hivSkull(b, p) {   // vulture-skull prow on an armoured neck
  b.a(tube([[0, 0.02, -0.5, 0.36], [0, 0.06, 0.1, 0.3]], 9), p.I); for (let i = 0; i < 3; i++) b.a(ring(0.36 - i * 0.02, 0.05, 12, 4), p.S, 0, 0.03, -0.36 + i * 0.18);
  b.a(along([[-0.2, 0.3, 0.28, -0.1, 0.4], [0.1, 0.44, 0.38, -0.12, 0.36, 0.02], [0.5, 0.4, 0.32, -0.08, 0.36, 0.02], [0.78, 0.22, 0.2, 0, 0.4], [1.1, 0.16, 0.16, 0.06, 0.4], [1.38, 0.09, 0.12, 0.2, 0.4], [1.5, 0.03, 0.05, 0.36, 0.4]]), p.B, 0, 0, 0, Q);
  b.both(() => { b.a(box(0.12, 0.2, 0.28), p.D, 0.36, 0.14, 0.52, 0, 0.32); b.r(ball(0.1, 8), 0.4, 0.15, 0.54); b.a(hull([[0, 0.1, 0.28], [0.08, 0.06, 0.2]]), p.B, 0.36, 0.28, 0.46, 0, 0.3, -0.5); b.a(horn([[0.3, 0.3, 0.1], [0.56, 0.5, -0.2], [0.6, 0.76, -0.6]], 0.1, 6, 6), p.B); b.a(box(0.05, 0.05, 0.16), p.D, 0.12, 0.08, 1.02); });
  b.a(plate([[-0.4, 0], [0.3, 0], [0.1, 0.24], [-0.5, 0.4]], 0.07, 0.02), p.T, 0, 0.4, 0.2, 0, -Q); b.r(lathe([[0, 0], [0.13, 0], [0, 0.05]], 8), 0, -0.16, 0.62, Q);
}
const hivJaw = (b, p) => { b.a(along([[0, 0.24, 0.07], [0.5, 0.18, 0.07], [0.92, 0.06, 0.05, -0.04]]), p.B, 0, 0, 0, Q); b.both(() => { for (let i = 0; i < 3; i++) b.a(horn([[0, 0, 0], [0, 0.08, 0.01], [0, 0.15, 0.03]], 0.03, 5, 3), p.B, 0.17 - i * 0.035, 0.05, 0.3 + i * 0.18); }); };
const hivFan = (b, p) => { b.a(drum(0.1, 0.16), p.T); for (let i = 0; i < 5; i++) b.a(plate([[0, -0.03], [0.4, -0.08], [0.41, 0.07], [0, 0.05]], 0.025, 0.008), p.S, 0, 0, 0, -Q + 0.4, 0, i * TAU / 5); };
function flyDiver(b, p) {   // kamikaze: a warhead with claws
  b.a(along([[-0.6, 0.14, 0.12], [-0.2, 0.28, 0.24, 0, 0.35, 0.04], [0.35, 0.24, 0.22, 0, 0.35, 0.04], [0.62, 0.1, 0.1]]), p.M, 0, 0, 0, Q); b.r(gem(0.16, 0.34, 6), 0, 0, 0.72, Q); b.a(ring(0.27, 0.04, 10, 4), p.T, 0, 0, 0.3);
  b.both(() => { b.a(plate([[0, 0.2], [0.9, -0.36], [1.0, -0.6], [0.5, -0.4], [0, -0.32]], 0.05, 0.02), p.A, 0.18, 0.06, 0, -Q + 0.15, 0, 0.2); b.a(horn([[0.16, -0.1, 0.3], [0.32, -0.26, 0.6], [0.14, -0.3, 0.94]], 0.05, 5, 5), p.B); }); b.g(box(0.2, 0.1, 0.05), 0xff7a30, 0, 0, -0.62);
}
function flyStinger(b, p) {   // gunner: wasp body slung under two rotors
  b.a(hull([[-0.24, 0.16, 0.24], [0, 0.32, 0.42], [0.2, 0.22, 0.3], [0.32, 0.08, 0.12]]), p.A); b.r(box(0.34, 0.08, 0.06), 0, 0.02, 0.43); b.a(horn([[0, 0, -0.3], [0, 0.12, -0.8], [0, -0.2, -1.1], [0, -0.42, -0.9]], 0.16, 6, 6), p.M);
  b.both(() => { b.a(tube([[0.2, 0.06, 0, 0.07], [0.8, 0.22, 0, 0.05]], 6), p.I); b.a(ring(0.42, 0.045, 14, 4), p.T, 0.98, 0.24, 0, Q); b.a(lathe([[0, 0], [0.4, 0.02, 1], [0, 0.04]], 10), p.D, 0.98, 0.22, 0); b.a(lathe([[0.05, 0], [0.05, 0.6], [0.08, 0.62, 1], [0.08, 0.76, 1], [0, 0.76, 2]], 6, 25), p.S, 0.2, -0.2, 0.2, Q); });
}

// ======================================================================= CARRIER: behaviour
const HC = [0, 0x9fe04a, 0xffc030, 0xff5a30], CAP = 14;
const brood = (e) => { let n = 0; for (let i = e._kids.length - 1; i >= 0; i--) { const m = e._kids[i]; if (!m.alive || m.removeMe) e._kids.splice(i, 1); else n++; } return n; };
const bayPos = (e, i) => { const q = BAYS[i % 3], s = i < 3 ? -1 : 1, lx = s * (q[0] + 0.35) * 2.4, lz = q[2] * 2.4; _tp.x = e.pos.x + lx * cos(e.yaw) + lz * sin(e.yaw); _tp.z = e.pos.z - lx * sin(e.yaw) + lz * cos(e.yaw); return _tp; };
function launch(e, ctx, i) {
  if (!ctx.spawnEnemy || brood(e) >= CAP) return; const q = bayPos(e, i), x = q.x, z = q.z, r = K.R(ctx), kind = e.phase === 1 ? (r < 0.5 ? 'hive_diver' : r < 0.85 ? 'hive_stinger' : 'drone') : r < 0.5 ? 'hive_diver' : r < 0.9 ? 'hive_stinger' : 'drone';
  const m = ctx.spawnEnemy(kind, x, z, { roomId: e.roomId, tier: e.tier, alerted: true, yaw: e.yaw }); if (!m) return; m._own = e; e._kids.push(m); const a = e.yaw + (i < 3 ? -Q : Q); m.yaw = a; m.lax = sin(a); m.laz = cos(a); if (kind !== 'drone') { m.age = 0.7; m.state = 9; m.st = 0.5; }
  K.fx(ctx, 'smoke', x, z, { y: 5.5, scale: 1.4 }); K.fx(ctx, 'spark', x, z, { y: 5.5, color: e.def.glow, scale: 1.6 });
}
// The bays run on their own clock, beside whatever the carrier is doing: warning lights > doors open > launch > close.
function bays(e, dt, ctx) {
  const ph = e.phase; e.bt += dt;
  if (e.bay === 0) { if (e.bt > [0, 3.0, 2.3, 1.7][ph] && brood(e) < CAP - 1) { e.bay = 1; e.bt = 0; e.bdmg = 0; e.bl = 0; const n = [0, 2, 4, 6][ph]; for (let i = 0; i < 6; i++) e.bopen[i] = n === 6 || (n === 4 ? i % 3 !== e.bsel % 3 : i % 3 === e.bsel % 3); e.bsel++; e.bn = [0, 4, 5, 7][ph]; } return; }
  if (e.bay === 1) { if (e.bt > 0.95) { e.bay = 2; e.bt = 0; } }
  else if (e.bay === 2) { if (e.bl < e.bn) { if (e.bt >= e.bl * [0, 0.46, 0.38, 0.3][ph]) { let i = (e.bl * 5 + e.bsel) % 6; for (let k = 0; k < 6 && !e.bopen[i]; k++) i = (i + 1) % 6; launch(e, ctx, i); e.bl++; } } else if (e.bt > e.bn * [0, 0.46, 0.38, 0.3][ph] + 0.7) { e.bay = 0; e.bt = 0; } }
}
const HIVACTS = {
  flak(e, dt, ctx) {
    if (e.at < 0.8) { e.k = e.at / 0.8; if (e.at < 0.55) e.face(2, dt); const h = e.phase >= 2 ? 0.5 : 0.4; for (const s of [0, 1]) e.showLine(s, e.yaw + (s ? h : -h), 30, 0.7, e.k, e.at < 0.55 ? e.def.glow : HOT, 4); return false; } if (at(e, 0.8)) { e.hideLine(0); e.hideLine(1); }
    e.face(0.8, dt); const N = 2 + e.phase, i = every(e, 0.8, 0.42, N); if (i >= 0) { const n = e.phase >= 2 ? 9 : 7, h = e.phase >= 2 ? 0.5 : 0.4, o = i & 1 ? h / (n - 1) : 0; for (let k = 0; k < n; k++) shoot(e, ctx, e.pos.x, e.pos.z, e.yaw - h + k * 2 * h / (n - 1) + o, 17, 6, 'bullet', 1.4, 4.5); e.kick = 1; if (ctx.shake) ctx.shake(0.1); }
    return e.at > 0.8 + N * 0.42 + 0.7;
  },
  bombrun(e, dt, ctx) {   // a lane right across the player, then it carpets the lane
    if (e.at < 1.15) { e.k = e.at / 1.15; if (e.at < 0.8) e.face(3.2, dt); e.showLine(0, e.yaw, e.dl = K.clamp(e.td + 16, 22, 40), 8, e.k, e.at < 0.8 ? e.def.glow : HOT); return false; }
    if (!e.lock) { e.lock = true; e.hideLine(0); e.dvx = sin(e.yaw); e.dvz = cos(e.yaw); e.trav = 0; e.run = 1; e.nb = 2; }
    if (e.run) { const s = 21 * dt; e.pos.x += e.dvx * s; e.pos.z += e.dvz * s; e.trav += s; e._want += s; e.k = 0.5; if (e.trav > e.nb) { e.nb += 3.8; const sd = (e.phase >= 2 ? [-2.4, 2.4] : [0]); for (const q of sd) lob(e, e.pos.x, 4, e.pos.z, e.pos.x + cos(e.yaw) * q, e.pos.z - sin(e.yaw) * q, 0.95, 0, 3.7, 18, 0); } if (keepIn(e, ctx, e.radius + 1) || e.trav > e.dl || (e.trav > 5 && e.bumped)) { e.run = 0; e.runT = e.at; } return false; }
    e.face(1.6, dt); return e.at > e.runT + 0.9;
  },
  beam(e, dt, ctx) {   // sweeping ray: the lit arc shows where it will pass; cover stops it
    const S = 1.0, L = e.phase >= 3 ? 4.0 : 2.5, half = 0.85, w = 0.72;
    if (e.at < S) { e.k = e.at / S; if (e.at < 0.6) { e.face(2.4, dt); e.y0 = e.yaw - e.dir * half; } for (let i = 0; i < 5; i++) e.showLine(i, e.y0 + e.dir * half * 0.5 * i, 32, i ? 0.4 : 1.7, i ? e.k * 0.6 : e.k, e.at < 0.6 ? e.def.glow : HOT, 4.4); return false; }
    if (at(e, S)) for (let i = 1; i < 5; i++) e.hideLine(i);
    const t = e.at - S; if (t < L) {
      const u = t * w, span = half * 2, a = u < span ? u : max(0, 2 * span - u), y = e.y0 + e.dir * a, sx = e.pos.x + sin(y) * 4.2, sz = e.pos.z + cos(y) * 4.2; e.yaw = K.turnToward(e.yaw, y, 3 * dt); let len = 32; const dg = ctx.dungeon;
      if (dg && dg.shotBlock) { const o = dg.shotBlock(sx, sz, sx + sin(y) * 32, sz + cos(y) * 32, e._sb) || e._sb; if (o.mult <= 0.5) len = min(32, hypot(o.x - sx, o.z - sz)); }
      e.showLine(0, y, len, 1.9, 0.7, e.def.glow, 4.2); const b = e.beam; b.visible = true; b.position.set(sin(y) * 4.2, 3.4, cos(y) * 4.2); b.rotation.y = y; const f = 0.8 + 0.25 * sin(e.t * 60); b.scale.set(f, f, len); e.k = 0.8; K.fx(ctx, 'flash', sx + sin(y) * len, sz + cos(y) * len, { y: 1.5, radius: 3, color: e.def.glow });
      if ((e.tk -= dt) <= 0) { if (K.lineHit(e, ctx, sx, sz, y, len, 1.5, 11)) e.tk = 0.4; else e.tk = 0; } if (ctx.shake) ctx.shake(0.06); return false; }
    tidy(e); return e.at > S + L + 0.8;
  },
  skyfall(e, dt, ctx) {
    e.k = min(1, e.at / 0.7); e.face(1, dt); const n = 4 + e.phase * 2, i = every(e, 0.6, 0.2, n), t = e.tgt; if (i >= 0 && t) { const a = i * 2.4 + e.seed, d = i % 4 === 0 ? 0 : 3.5 + (i * 0.9) % 6; lob(e, e.pos.x, 5, e.pos.z, t.pos.x + e.tvx * 0.8 + sin(a) * d, t.pos.z + e.tvz * 0.8 + cos(a) * d, 1.4, 0, 3.8, 18, 11); K.fx(ctx, 'smoke', e.pos.x, e.pos.z, { y: 6, scale: 1.5 }); } return e.at > 0.6 + n * 0.2 + 0.8;
  },
  screech(e, dt, ctx) {   // orders every flier in at once
    if (e.at < 0.9) { e.k = e.at / 0.9; e.face(2, dt); warn(e, 0, e.pos.x, e.pos.z, 6 + 14 * e.k, e.k, e.def.glow); return false; } if (at(e, 0.9)) { e.hideRing(0); K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 20, life: 0.6, color: e.def.glow }); if (ctx.shake) ctx.shake(0.4); for (let i = 0; i < e._kids.length; i++) if (e._kids[i].alive) e._kids[i].cd = i * 0.16; nova(e, ctx, 22, 13, 8, K.R(ctx) * TAU, 3); } return e.at > 1.7;
  },
  stagger(e, dt, ctx) {   // launch disrupted: it sags, burning, wide open
    e.sag = min(1, e.at * 3); e.k = 0.3 * K.R(ctx); if ((e.nextFx -= dt) <= 0) { e.nextFx = 0.22; const q = bayPos(e, (K.R(ctx) * 6) | 0); K.fx(ctx, 'fire', q.x, q.z, { y: 4, scale: 2 }); K.fx(ctx, 'spark', q.x, q.z, { y: 4, color: 0xffd060, scale: 1.4 }); } return e.at > 2.4;
  },
};
const HIVELORD = {
  hp: 400, tierHp: 1, radius: 4.3, speed: 7, scale: 2.4, rise: 0, flying: true, hover: 4.3, boss: true, muzzle: 4, muzzleY: 4, glow: HC[1], death: 'blow', deathDur: 3, stunResist: 0.12, slowK: 0.85, steady: 5, acts: HIVACTS, starts: { beam: (e) => { e.tk = 0; e.dir = Math.random() < 0.5 ? -1 : 1; } },
  build(e) {
    const M = mats(e, HC[1]), p = e.parts, P = P_HIV; e.barName = 'THE CARRION CARRIER'; e.shotY = 3.4; const g = p.hull = put(grp(e.body, 0, 0, 0), M, 'h_hull', b => hivHull(b, P));
    p.skull = put(grp(g, 0, 0.04, 2.1), M, 'h_sk', b => hivSkull(b, P)); p.jaw = put(grp(p.skull, 0, -0.3, 0.3), M, 'h_jaw', b => hivJaw(b, P));
    p.doors = []; for (const s of [-1, 1]) for (const [x, y, z] of BAYS) { const h = grp(g, s * (x - 0.3), y + 0.42, z), d = grp(h, 0, 0, 0); if (s > 0) { h.rotation.z = -0.62; d.userData.s = 1; } else { h.rotation.z = 0.62; d.userData.s = -1; } put(d, M, 'h_dr' + s, b => { b.side = s; hivDoorR(b, P); }); p.doors.push(d); }
    p.fans = []; for (const s of [-1, 1]) for (const [z, w] of [[1.15, 1.72], [-1.45, 1.9]]) p.fans.push(put(grp(g, s * (w + 0.18), 0.4, z), M, 'h_fan', b => hivFan(b, P)));
    BEAM_GEO = BEAM_GEO || new THREE.CylinderGeometry(0.55, 0.55, 1, 8, 1, true).rotateX(Q).translate(0, 0, 0.5); const bm = new THREE.MeshBasicMaterial({ color: 0xffffd8, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }); e.mats.push(bm); e.beam = rmesh(BEAM_GEO, bm, e.tel);
    makeBombs(e, 18); e._kids = []; e.phase = 1; e.act = null; e.last = ''; e.at = e.ap = 0; e.cd = 2.2; e.bay = 0; e.bt = 1.2; e.bopen = [false, false, false, false, false, false]; e.bsel = 0; e.bn = 3; e.bl = 0; e.bdmg = 0; e.sag = 0; e.kick = 0; e.roll = 0; e.run = 0; e.tk = 0; e.vfx = 0; e.dl = 30;
  },
  dmgIn(e, a) {
    if (e.act === 'stagger') return a * 1.6; if (e.bay === 0) return a; a *= 1.6; e.bdmg += a;
    if (e._ctx && e.t > e.vfx) { e.vfx = e.t + 0.14; let i = 0; for (let k = 0; k < 6; k++) if (e.bopen[k]) { i = k; if (K.R(e._ctx) < 0.5) break; } const q = bayPos(e, i); K.fx(e._ctx, 'spark', q.x, q.z, { y: 5, color: 0xffd060, scale: 1.8 }); }
    if (e.bdmg > e.maxHp * 0.045 && e.hp > a) { e.bay = 0; e.bt = -2.4; tidy(e); e.run = 0; e.nextFx = 0; const c = e._ctx; if (c) { for (let k = 0; k < 6; k++) if (e.bopen[k]) { const q = bayPos(e, k); K.fx(c, 'explosion', q.x, q.z, { radius: 2.6, color: 0xffb040, y: 5 }); } K.fx(c, 'debris', e.pos.x, e.pos.z, { count: 12, scale: 1.3, color: 0x6a5a40, y: 5 }); if (c.shake) c.shake(0.8); } begin(e, 'stagger'); }
    return a;
  },
  onDie(e) { clearBombs(e); if (e.beam) e.beam.visible = false; for (const m of e._kids) if (m.alive) { m._counted = true; m.alive = false; m.stage = 6; m.k = 0; m.hideTel(); m.deathT = -Math.random() * 0.8; m.M.glow.color.setHex(0x222222); } e.dy = e.by; e.nextFx = 0; if (e._ctx && e._ctx.slowMo) e._ctx.slowMo(0.3, 1.4); },
  think(e, dt, ctx) {
    updBombs(e, dt, ctx); e._firedAt = ctx.time; const f = e.hp / e.maxHp, ph = f < 0.33 ? 3 : f < 0.66 ? 2 : 1; e.sag = e.act === 'stagger' ? e.sag : max(0, e.sag - dt * 1.5);
    if (!e.tgt) { tidy(e); e.act = null; e.bay = 0; e.yaw += dt * 0.3; return; }
    if (e.act !== 'stagger') bays(e, dt, ctx);
    if (e.act) { if (step(e, dt, ctx)) endAct(e, [0, 1.3, 1.0, 0.7][e.phase]); return; }
    if (ph > e.phase) { e.phase = ph; tint(e, HC[ph]); K.fx(ctx, 'explosion', e.pos.x, e.pos.z, { radius: 7, color: HC[ph], y: 5 }); if (ctx.shake) ctx.shake(0.9); begin(e, 'screech'); return; }
    const fw = K.clamp((e.td - 16) * 0.2, -1, 1); e.move(e.tnx * fw - e.tnz * e.dir * 0.7, e.tnz * fw + e.tnx * e.dir * 0.7, 5 + e.phase, dt); if (keepIn(e, ctx, e.radius + 1) || e.bumped) { if (e.t > (e.flipAt || 0)) { e.dir = -e.dir; e.flipAt = e.t + 1.5; } } e.face(1.5, dt); e.cd -= dt;
    if (e.cd <= 0 && e.td < 55) begin(e, pick(e, ctx, [['flak', 2.4], ['bombrun', 2.2], ['beam', e.los ? 1.8 : 0.4], ['skyfall', 1.8], ['screech', e.phase >= 2 && e._kids.length > 4 ? 1.6 : 0]]));
  },
  anim(e, dt) {
    const p = e.parts; e.kick = max(0, e.kick - dt * 4); for (let i = 0; i < 4; i++) p.fans[i].rotation.y += dt * (i & 1 ? 26 : -26) * (1 - 0.7 * e.sag);
    for (let i = 0; i < 6; i++) { const d = p.doors[i], on = e.act === 'stagger' ? e.bopen[i] : e.bay > 0 && e.bopen[i], u = on ? (e.bay === 1 ? min(1, e.bt / 0.8) : 1) : 0; d.rotation.z = ease(d.rotation.z, d.userData.s * 2.0 * u, dt, on ? 9 : 5); }
    if (e.bay === 1) e.k = max(e.k, 0.5 + 0.5 * sin(e.t * 22)); e.roll = ease(e.roll, e.run ? 0 : -e.dir * 0.12 * min(1, e.mv), dt, 3); e.body.position.y -= e.sag * 1.7; p.hull.rotation.z = e.roll + (e.sag ? sin(e.t * 17) * 0.05 * e.sag + 0.14 * e.sag : 0); p.hull.rotation.x = e.run ? 0.16 : e.sag * 0.16 + sin(e.t * 1.1) * 0.02 - e.kick * 0.05;
    p.skull.rotation.y = ease(p.skull.rotation.y, K.clamp(K.wrapAng(e.tyaw - e.yaw), -0.6, 0.6) * 0.8, dt, 4); p.jaw.rotation.x = ease(p.jaw.rotation.x, e.act === 'beam' || e.act === 'screech' ? 0.7 : 0.12 + 0.05 * sin(e.t * 2), dt, 7);
  },
  deathUpdate(e, dt, ctx) {   // burns, rolls over and falls out of the air
    e.deathT += dt; const t = e.deathT, h = e.parts.hull, u = min(1, t / 2.0); e.mesh.position.set(e.pos.x, 0, e.pos.z); if (e.flash > 0) { e.flash = max(0, e.flash - dt * 4); const f = e.flash * 0.2; e.M.body.emissive.setRGB(f, f, f); }
    if (t < 2.0) { e.body.position.y = e.dy + (0.9 - e.dy) * u * u; h.rotation.z += dt * 0.42; h.rotation.x += dt * 0.12; e.body.rotation.y += dt * 0.7; if ((e.nextFx -= dt) <= 0) { e.nextFx = 0.13; const a = K.R(ctx) * TAU, r = K.R(ctx) * 5; K.fx(ctx, 'explosion', e.pos.x + sin(a) * r, e.pos.z + cos(a) * r, { radius: 1.6 + K.R(ctx) * 1.6, color: 0xffa040, y: e.body.position.y + 1 }); K.fx(ctx, 'fire', e.pos.x + sin(a) * r, e.pos.z + cos(a) * r, { y: e.body.position.y + 1, scale: 2.4 }); if (ctx.shake) ctx.shake(0.35); } }
    else if (!e._boom) { e._boom = true; for (let i = 0; i < 3; i++) K.fx(ctx, 'explosion', e.pos.x + (i - 1) * 4, e.pos.z + (i & 1) * 3, { radius: 9 - i, color: i ? 0xffe0a0 : 0xff7a30, y: 1.5 }); K.fx(ctx, 'ring', e.pos.x, e.pos.z, { radius: 18, life: 0.7, color: 0xffa040 }); K.fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 34, scale: 2.2, color: 0x6a5a40, y: 2 }); if (ctx.shake) ctx.shake(1.5); }
    else { e.body.position.y -= dt * 2.4; }
    if (t > 3.6) { e.removeMe = true; e.mesh.visible = false; e.dispose(); } return true;
  },
};
const hivDoorR = (b, p) => { b.a(pan(0.66, 0.66, 0.56, 0.1, 0.08), p.M, 0.3, 0, 0, Q, 0, Q); b.a(box(0.44, 0.06, 0.09), p.T, 0.3, 0.05, 0); b.a(box(0.09, 0.06, 0.52), p.T, 0.42, 0.05, 0); for (const s of [-1, 1]) b.a(drum(0.05, 0.14, 7), p.S, 0, 0.02, s * 0.22, Q); };

// ---- the brood
const flyAnim = (e) => { e.body.rotation.z = -e.dir * e.mv * 0.35 + sin(e.t * 3 + e.seed) * 0.08; e.body.rotation.x = e.state === 2 ? 0.6 : e.mv * 0.15; };
function flyLaunch(e, dt) { if (e.state !== 9) return false; e.st -= dt; e.move(e.lax, e.laz, 15, dt); e.k = 0.6; if (e.st <= 0) { e.state = 0; e.cd = 0.7 + Math.random() * 1.3; } return true; }
const DIVER = {
  hp: 9, tierHp: 0.18, radius: 0.85, speed: 10, scale: 1.25, rise: 0, flying: true, hover: 3.6, muzzle: 1, muzzleY: 3, glow: 0xff7030, death: 'fall', deathDur: 1.1, stunResist: 1,
  build(e) { const M = mats(e, 0xff7030); put(grp(e.body, 0, 0, 0), M, 'f_div', b => flyDiver(b, P_FLY)); e.lax = 0; e.laz = 1; e.flipT = 1; e.lx = e.lz = 0; },
  think(e, dt, ctx) {
    if (flyLaunch(e, dt)) return; if (!e.tgt) return;
    if (e.state === 0) { const fw = K.clamp((e.td - 11) * 0.4, -1, 1); if ((e.flipT -= dt) <= 0) { e.dir = -e.dir; e.flipT = 1.5 + K.R(ctx) * 2; } e.move(e.tnx * fw - e.tnz * e.dir, e.tnz * fw + e.tnx * e.dir, 10, dt); e.face(8, dt); e.cd -= dt; if (e.cd <= 0 && e.td < 20 && e.los) { e.state = 1; e.st = 0.85; } return; }
    if (e.state === 1) { e.st -= dt; e.k = 1 - e.st / 0.85; if (e.st > 0.3) { e.lx = e.tgt.pos.x + e.tvx * 0.3; e.lz = e.tgt.pos.z + e.tvz * 0.3; } e.yaw = atan2(e.lx - e.pos.x, e.lz - e.pos.z); warn(e, 0, e.lx, e.lz, 2.9, e.st > 0.3 ? e.k * 0.7 : 1, 0xff7030); if (e.st <= 0) { e.state = 2; e.st = 0; e.sx = e.pos.x; e.sz = e.pos.z; e.lt = max(0.22, hypot(e.lx - e.sx, e.lz - e.sz) / 34); } return; }
    e.st += dt; const u = min(1, e.st / e.lt); e.k = 0.8; e.pos.x = e.sx + (e.lx - e.sx) * u; e.pos.z = e.sz + (e.lz - e.sz) * u; e.showRing(0, e.lx, e.lz, 2.9, 1, HOT); if (u >= 1) { e.hideRing(0); K.aoeHit(e, ctx, e.lx, e.lz, 2.7, 9); K.terrain(ctx, e.lx, e.lz, 2.7, 25); e._counted = true; e.hp = 0; e._die(); e.deathT = 5; }
  },
  anim(e) { flyAnim(e); if (e.state === 2) e.body.position.y = max(0.7, e.body.position.y * (1 - 0.85 * min(1, e.st / e.lt))); },
};
const STINGER = {
  hp: 13, tierHp: 0.18, radius: 0.9, speed: 9, scale: 1.2, rise: 0, flying: true, hover: 3.4, muzzle: 1.2, muzzleY: 3, glow: 0xb8ff50, death: 'fall', deathDur: 1.1, stunResist: 1,
  build(e) { const M = mats(e, 0xb8ff50); put(grp(e.body, 0, 0, 0), M, 'f_sti', b => flyStinger(b, P_FLY)); e.lax = 0; e.laz = 1; e.flipT = 1; e.shotY = 3; },
  think(e, dt, ctx) {
    if (flyLaunch(e, dt)) return; if (!e.tgt) return; const fw = K.clamp((e.td - 14) * 0.35, -1, 1); if ((e.flipT -= dt) <= 0) { e.dir = -e.dir; e.flipT = 1.5 + K.R(ctx) * 2; } e.move(e.tnx * fw - e.tnz * e.dir * 0.8, e.tnz * fw + e.tnx * e.dir * 0.8, e.state === 1 ? 3.5 : 9, dt);
    if (e.state === 0) { e.face(6, dt); e.cd -= dt; if (e.cd <= 0 && e.los && e.td < 24) { e.state = 1; e.st = 0.75; e.n = 0; } return; }
    e.st -= dt; if (e.st > 0.25) e.face(5, dt); e.k = min(1, 1 - e.st / 0.75); if (e.st > 0) e.showLine(0, e.yaw, 18, 0.5, e.k, e.st > 0.25 ? 0xb8ff50 : HOT, 1); else { e.hideLine(0); if (e.st <= -e.n * 0.13) { shoot(e, ctx, e.pos.x, e.pos.z, e.yaw, 21, 3.2, 'bullet', 1, 1.2); if (++e.n >= 3) { e.state = 0; e.cd = 1.8 + K.R(ctx) * 1.4; } } }
  },
  anim: flyAnim,
};

// ======================================================================= MIRAJ: models (floats; authored ~4 tall, drawn x1.6)
function phaBody(b, p) {
  b.a(lathe([[0, -0.3], [0.2, -0.3, 1], [0.27, -0.2], [0.15, 0.05], [0, 0.08]], 12, 25), p.I); b.a(tube([[0, -0.1, 0, 0.13], [0, 0.3, -0.02, 0.12], [0, 0.6, -0.02, 0.17]], 8), p.I); for (let i = 0; i < 4; i++) b.a(ring(0.17, 0.03, 10, 4), p.T, 0, 0.02 + i * 0.12, -0.01, Q);
  b.a(hull([[0.44, 0.18, 0.18, 0.02, 0.3, 0.06], [0.64, 0.32, 0.26, 0.03, 0.3, 0.12], [0.98, 0.42, 0.27, 0, 0.3, 0.1], [1.14, 0.24, 0.17, -0.03, 0.32, 0.03]]), p.M);
  b.a(plate([[0, 0.34], [0.2, 0.2], [0.17, -0.08], [0, -0.4], [-0.17, -0.08], [-0.2, 0.2]], 0.07, 0.025), p.A, 0, 0.82, 0.37, -0.1); b.r(gem(0.085, 0.15, 6), 0, 0.84, 0.42);
  b.both(() => { b.a(plate([[0, 0.12], [0.44, 0.24], [0.66, 0.08], [0.4, -0.14], [0.06, -0.16]], 0.06, 0.02), p.A, 0.26, 1.02, 0.08, 0, 0.1); b.a(horn([[0.56, 1.14, 0], [0.84, 1.38, -0.04], [0.92, 1.76, -0.14]], 0.07, 5, 6), p.S); b.a(saber(0.62, 0.17, 0.04), p.T, 0.1, 0.62, 0.28, 0, 0.3, 0.9); b.a(curve([[0.18, 1.06, -0.1], [0.32, 0.8, -0.32], [0.16, 0.4, -0.26]], 0.03, 5, 6), p.T); });
  // cracked mirror mask under a deep steel cowl
  b.a(tube([[0, 1.06, 0, 0.09], [0, 1.36, 0.03, 0.1]], 7), p.I); b.a(plate([[0, 0.3], [0.15, 0.2], [0.17, 0], [0.09, -0.2], [0, -0.32], [-0.09, -0.2], [-0.17, 0], [-0.15, 0.2]], 0.07, 0.03), [[0xb4b8c6, 0.95], [0xd8dce6, 0.95], DARK], 0, 1.5, 0.22, 0.06); b.both(() => b.r(plate([[-0.06, 0.012], [0.05, 0.034], [0.06, 0], [-0.02, -0.026]], 0.03, 0.006), 0.075, 1.53, 0.268, 0.06)); b.a(rod([0.02, 1.72, 0.25], [-0.07, 1.34, 0.262], 0.008, 4), p.D); b.a(rod([-0.03, 1.55, 0.262], [0.12, 1.4, 0.255], 0.007, 4), p.D);
  b.a(hull([[1.14, 0.27, 0.2, -0.1, 0.4], [1.42, 0.27, 0.23, -0.06, 0.4], [1.72, 0.22, 0.22, -0.02, 0.4], [1.98, 0.07, 0.1, -0.12, 0.4], [2.2, 0.015, 0.03, -0.32, 0.4]]), p.M); b.both(() => b.a(plate([[-0.1, 0.42], [0.1, 0.34], [0.16, 0], [0.04, -0.4], [-0.1, -0.3]], 0.05, 0.02), p.M, 0.22, 1.48, 0.14, 0, -Q + 0.45)); b.a(plate([[-0.04, 0], [0.04, 0], [0, 0.42]], 0.03, 0.01), p.T, 0, 1.7, 0.24, -0.2);
}
function phaSkirt(b, p) {   // a bell of long blade petals over trailing cloth; no legs at all
  b.a(lathe([[0.2, 0], [0.34, -0.3], [0.42, -0.8], [0.34, -1.3], [0, -1.5]], 10, 60), p.D);
  for (let i = 0; i < 11; i++) { const a = i * TAU / 11, L = 1.3 + (i % 3) * 0.24, w = 0.19; b.a(tilt(plate([[-w * 0.6, 0], [w * 0.6, 0], [w, -L * 0.4], [w * 0.62, -L * 0.8], [0, -L], [-w * 0.62, -L * 0.8], [-w, -L * 0.4]], 0.05, 0.02), -0.3), i % 2 ? p.A : p.M, sin(a) * 0.24, -0.06, cos(a) * 0.24, 0, a); }
  for (let i = 0; i < 7; i++) { const a = i * TAU / 7 + 0.3, L = 1.7 + (i % 2) * 0.4; b.a(tilt(rag(0.36, L, 0.02), -0.16), p.N, sin(a) * 0.22, -0.2, cos(a) * 0.22, 0, a); }
  b.both(() => b.a(rag(0.34, 2.1, 0.02), p.N, 0.36, 0.95, -0.24, 0.42, 0.24, 0.06));
}
function phaArm(b, p) {
  b.a(ball(0.13, 8), p.I); b.a(hull([[-0.22, 0.08, 0.13, 0, 0.3, 0, 0, 0.08], [0.02, 0.15, 0.19, 0, 0.3, 0, 0, 0.05], [0.16, 0.08, 0.11, 0, 0.3]]), p.M, 0.02, 0.03, 0); b.a(tube([[0.02, 0, 0, 0.075], [0.12, -0.55, -0.06, 0.06]], 7), p.I); b.a(ball(0.085, 7), p.T, 0.12, -0.56, -0.06);
  b.a(hull([[0, 0.055, 0.06], [0.12, 0.1, 0.11], [0.5, 0.07, 0.08], [0.62, 0.045, 0.05]]), p.A, 0.12, -0.57, -0.06, Q - 0.25); b.a(saber(1.9, 0.32, 0.05), [[0x9ea2b4, 0.95], [0xdce0ec, 1], DARK], 0.12, -0.5, 0.36, 0, -Q, -0.22); b.a(saber(0.5, 0.14, 0.04), p.T, 0.12, -0.42, 0.1, 0, Q, 0.4); for (const s of [-1, 0, 1]) b.a(horn([[0, 0, 0], [s * 0.05, -0.02, 0.1], [s * 0.05, -0.1, 0.18]], 0.026, 4, 3), p.S, 0.12, -0.48, 0.5);
}
function phaHalo(b) { b.r(ring(0.72, 0.035, 26, 4, 0.8), 0, 0, 0, 0, 0, Q + TAU * 0.1); for (let i = 0; i < 7; i++) { const a = Q + TAU * 0.1 + (i + 0.5) / 7 * TAU * 0.8; b.r(plate([[-0.035, 0], [0.035, 0], [0, i % 2 ? 0.3 : 0.18]], 0.025, 0.008), cos(a) * 0.74, sin(a) * 0.74, 0, 0, 0, a - Q); } }

// ======================================================================= MIRAJ: behaviour (the real one and its echoes share the acts)
const PC = [0xb880ff, 0x7ab0ff, 0xff5a9a], ECHO_N = [2, 3, 5];
const stageOf = (e) => (e._own ? e._own.stageN : e.stageN), wild = (e) => stageOf(e) === 2;
const pw = (e, d) => (e._own ? d * 0.4 : d);   // echoes hit weakly
const shards = (ctx, x, z, col, n = 2) => { K.fx(ctx, 'spark', x, z, { y: 3.4, color: col, scale: n }); K.fx(ctx, 'ring', x, z, { radius: 2.8, life: 0.35, color: col }); };
const PHACTS = {
  fan(e, dt, ctx) {
    const n = e._own ? 3 : 5 + stageOf(e), V = e._own ? 1 : stageOf(e) >= 1 ? 2 : 1, sp = 0.2, T = 0.85;
    if (e.n < V) { const t = e.at - (e.n ? T + (e.n - 1) * 0.6 : 0), W = e.n ? 0.6 : T; e.k = t / W; if (t < W - 0.28) e.face(8, dt); e.arm = -min(1, t / 0.4); for (let i = 0; i < n; i++) e.showLine(i, e.yaw + (i - (n - 1) / 2) * sp + (e.n & 1 ? sp / 2 : 0), 26, 0.6, min(1, e.k), t < W - 0.28 ? e.def.glow : HOT, 1.6);
      if (t >= W) { for (let i = 0; i < n; i++) shoot(e, ctx, e.pos.x, e.pos.z, e.yaw + (i - (n - 1) / 2) * sp + (e.n & 1 ? sp / 2 : 0), 31, pw(e, 10), 'bullet', 1.8, 1.8); e.n++; e.arm = 1; e.runT = e.at; } return false; }
    for (let i = 0; i < n; i++) e.hideLine(i); e.arm = ease(e.arm, 0, dt, 5); e.k = 0; return e.at > e.runT + 0.75;
  },
  backstab(e, dt, ctx) {
    if (e.at < 0.8) { if (e.at < 0.5 && e.tgt) { const t = e.tgt, y = t.yaw !== undefined ? t.yaw + PI : e.tyaw; if (!pickSpot(e, ctx, y, 5.4, e.dest)) { e.dest.x = e.pos.x; e.dest.z = e.pos.z; } } e.k = e.at / 0.8; e.face(6, dt); warn(e, 0, e.dest.x, e.dest.z, 2.8, e.k, e.def.glow); return false; }
    if (e.at < 1.0) { e.vis = 1 - (e.at - 0.8) / 0.2; return false; } if (at(e, 1.0)) { e.hideRing(0); if (stageOf(e) >= 1) addEcho(e, ctx, e.pos.x, e.pos.z); e.pos.x = e.dest.x; e.pos.z = e.dest.z; e.yaw = atan2(e.tgt.pos.x - e.pos.x, e.tgt.pos.z - e.pos.z); shards(ctx, e.pos.x, e.pos.z, e.def.glow); }
    e.vis = min(1, (e.at - 1.0) / 0.15); const S = 1.55, cx = e.pos.x + sin(e.yaw) * 3.6, cz = e.pos.z + cos(e.yaw) * 3.6; if (e.at < S) { if (e.at < 1.3) e.face(9, dt); e.arm = -1; e.k = (e.at - 1) / 0.55; warn(e, 1, cx, cz, 5.0, e.k, e.def.glow); return false; }
    if (at(e, S)) { e.hideRing(1); e.arm = 1; K.aoeHit(e, ctx, cx, cz, 5.0, 24); K.terrain(ctx, cx, cz, 5, 40); K.fx(ctx, 'ring', cx, cz, { radius: 5, color: e.def.glow }); K.fx(ctx, 'explosion', cx, cz, { radius: 3, color: e.def.glow, y: 2 }); if (ctx.shake) ctx.shake(0.45); if (stageOf(e) >= 1) for (let i = -1; i <= 1; i++) shoot(e, ctx, e.pos.x, e.pos.z, e.yaw + i * 0.34, 26, 9, 'bullet', 1.6, 3); }
    e.arm = ease(e.arm, 0, dt, 2); e.k = 0; e.tired = 1; return e.at > S + 1.15;
  },
  cross(e, dt, ctx) {   // everyone appears around the player and fires along a shown line
    const V = e._own ? e.rounds : (e.rounds = wild(e) ? 2 : 1), T = 1.55;
    if (e.n < V) { const t = e.at - e.n * T; if (t < 0.25) { e.vis = 1 - t / 0.25; } else { if (!e.lock) { e.lock = true; const a = e.slot + (e.n ? 0.45 : 0); if (pickSpot(e, ctx, a, 13, e.dest)) { e.pos.x = e.dest.x; e.pos.z = e.dest.z; } e.yaw = atan2(e.tgt.pos.x - e.pos.x, e.tgt.pos.z - e.pos.z); shards(ctx, e.pos.x, e.pos.z, e.def.glow, 1); } e.vis = min(1, (t - 0.25) / 0.2);
      if (t < 1.1) e.yaw = K.turnToward(e.yaw, atan2(e.tgt.pos.x - e.pos.x, e.tgt.pos.z - e.pos.z), 3 * dt); e.k = min(1, (t - 0.25) / 1.1); e.arm = -e.k; e.showLine(0, e.yaw, 30, 1.0, e.k, t < 1.1 ? e.def.glow : HOT, 1.8); if (t >= 1.38) { e.hideLine(0); shoot(e, ctx, e.pos.x, e.pos.z, e.yaw, 56, pw(e, 20), 'rail', 1.4, 2); e.n++; e.lock = false; e.arm = 1; e.runT = e.at; e.at = max(e.at, e.n * T); } } return false; }
    e.vis = 1; e.k = 0; e.arm = ease(e.arm, 0, dt, 3); e.tired = 1; return e.at > e.runT + (e._own ? 0.6 : 1.4);
  },
  dance(e, dt, ctx) {   // one after another, each cuts through where the player stands
    const t = e.at - 0.45 - e.ord * 0.38; if (e.at < 0.25) { e.vis = 1 - e.at / 0.25; return false; } if (at(e, 0.25)) { if (pickSpot(e, ctx, e.slot, 12, e.dest)) { e.pos.x = e.dest.x; e.pos.z = e.dest.z; } shards(ctx, e.pos.x, e.pos.z, e.def.glow, 1); } e.vis = min(1, (e.at - 0.25) / 0.2);
    if (t < 0.75) { e.face(12, dt); e.arm = -1; if (t < 0) return false; if (t > 0.5 && !e.lock) { e.lock = true; e.ly = e.yaw = atan2(e.tgt.pos.x - e.pos.x, e.tgt.pos.z - e.pos.z); } if (e.lock) e.yaw = e.ly; e.k = t / 0.75; e.showLine(0, e.yaw, 25, 2.6, e.k, e.lock ? HOT : e.def.glow); e.trav = 0; e.hitL.length = 0; e.runT = e.at; return false; }
    if (e.trav < 24) { e.hideLine(0); const s = 46 * dt; e.pos.x += sin(e.ly) * s; e.pos.z += cos(e.ly) * s; e.trav += s; e._want += s; e.arm = 1; K.contact(e, ctx, pw(e, 16), 0.6); if (keepIn(e, ctx, e.radius + 0.4) || (e.trav > 3 && e.bumped)) e.trav = 99; e.runT = e.at; return false; }
    e.arm = ease(e.arm, 0, dt, 3); e.k = 0; e.tired = 1; return e.at > e.runT + (e._own ? 0.5 : 1.45 + (e.after || 0));
  },
  ringblades(e, dt, ctx) {
    const V = 2 + (wild(e) ? 2 : 0), n = 22; if (e.at < 0.9) { e.k = e.at / 0.9; warn(e, 0, e.pos.x, e.pos.z, 5, e.k, e.def.glow); e.arm = -e.k; e.lift2 = e.k; return false; } if (at(e, 0.9)) { e.hideRing(0); K.aoeHit(e, ctx, e.pos.x, e.pos.z, 4.6, 14); }
    const i = every(e, 0.9, 0.55, V); if (i >= 0) { nova(e, ctx, n, 14 + i * 1.5, 9, i * TAU / n / 2, 3, 'bullet', 1.6); e.arm = 1; if (ctx.shake) ctx.shake(0.2); } e.lift2 = max(0, (e.lift2 || 0) - dt * 0.6); e.arm = ease(e.arm, 0, dt, 3); e.k = 0; e.tired = e.at > 0.9 + V * 0.55 ? 1 : 0; return e.at > 0.9 + V * 0.55 + 1.0;
  },
  blink(e, dt, ctx) {   // slips away, leaving a copy
    if (e.at < 0.2) { e.vis = 1 - e.at / 0.2; return false; } if (at(e, 0.2)) { const x = e.pos.x, z = e.pos.z; if (pickSpot(e, ctx, K.R(ctx) * TAU, 11 + K.R(ctx) * 4, e.dest)) { e.pos.x = e.dest.x; e.pos.z = e.dest.z; addEcho(e, ctx, x, z); } shards(ctx, e.pos.x, e.pos.z, e.def.glow, 1); e.yaw = e.tyaw; } e.vis = min(1, (e.at - 0.2) / 0.2); return e.at > 0.45;
  },
  flee(e, dt, ctx) {   // beaten for now: the copies shatter, it folds into its own halo and is gone
    e.invuln = 0.3; const x = e.pos.x, z = e.pos.z, c = e.def.glow; e.k = 0.6 + 0.4 * sin(e.at * 40); e.showRing(0, x, z, max(0.5, 9 * (1 - e.at / 1.5)), 0.6, c); e.arm = -min(1, e.at * 3); e.lift2 = min(1.5, e.at * 1.2);
    if ((e.nextFx -= dt) <= 0) { e.nextFx = 0.12; const a = K.R(ctx) * TAU, r = 5 * (1 - e.at / 1.6) + 1; K.fx(ctx, 'spark', x + sin(a) * r, z + cos(a) * r, { y: 1 + e.at * 3, color: c, scale: 1.4 }); } e.vis = e.at < 1.0 ? 1 : max(0, 1 - (e.at - 1.0) / 0.5);
    if (e.at < 1.5) return false; for (let i = 0; i < 2; i++) K.fx(ctx, 'explosion', x, z, { radius: 4 + i * 2, color: i ? HOT : c, y: 3 }); K.fx(ctx, 'ring', x, z, { radius: 14, life: 0.7, color: c }); if (ctx.shake) ctx.shake(0.8);
    e.hideTel(); popEchoes(e, ctx); e.vis = e.fade = 0; e.alive = false; e.escaped = true; e.deathT = 0; return true;
  },
};
function popEcho(m, ctx) { if (!m.alive) return; m._counted = true; m.alive = false; m.stage = 6; m.deathT = 0; m.hideTel(); if (ctx) shards(ctx, m.pos.x, m.pos.z, m.def.glow, 1.4); }
function popEchoes(e, ctx) { for (const m of e._echo) popEcho(m, ctx); e._echo.length = 0; }
function liveEchoes(e) { for (let i = e._echo.length - 1; i >= 0; i--) if (!e._echo[i].alive) e._echo.splice(i, 1); return e._echo.length; }
function addEcho(e, ctx, x, z) { if (!ctx.spawnEnemy || liveEchoes(e) >= ECHO_N[e.stageN]) return; const m = ctx.spawnEnemy('phantom_echo', x, z, { roomId: -2, tier: e.tier, alerted: true, yaw: e.yaw }); if (!m) return; m._own = e; m.age = 0.7; m.vis = 0.2; m.fd = 0.2; m.cd = 1.6 + K.R(ctx) * 2; tint(m, e.def.glow); e._echo.push(m); e.echoT = [4.5, 3.4, 2.2][e.stageN]; }
function command(e, ctx, act) { const n = liveEchoes(e), off = K.R(ctx) * TAU, me = Math.floor(K.R(ctx) * (n + 1)); let k = 0; for (let i = 0; i <= n; i++) { const m = i === me ? e : e._echo[k++]; tidy(m); begin(m, act); m.slot = off + i * TAU / (n + 1); m.ord = i; m.rounds = wild(e) ? 2 : 1; } e.after = (n - me) * 0.38; }
function phaModel(e, glow) {
  const M = mats(e, glow), p = e.parts, P = P_PHA, g = p.root = grp(e.body, 0, 2.05, 0); put(g, M, 'p_bd', b => phaBody(b, P)); p.skirt = put(grp(g, 0, -0.12, 0), M, 'p_sk', b => phaSkirt(b, P)); p.arm = [-1, 1].map(s => put(grp(g, s * 0.56, 1.0, 0), M, 'p_ar' + s, b => { b.side = s; phaArm(b, P); })); p.halo = put(grp(g, 0, 1.52, -0.34), M, 'p_hl', b => phaHalo(b));
  e.vis = 1; e.arm = 0; e.tired = 0; e.lift2 = 0; e.dest = { x: 0, z: 0 }; e.slot = 0; e.ord = 0; e.rounds = 1; e.after = 0; e.ly = 0; e.shotY = 3; e.act = null; e.last = ''; e.at = e.ap = 0; e.trav = 0; e.lean = 0;
}
function phaAnim(e, dt) {
  const p = e.parts, f = e.vis, M = e.M, tr = f < 0.99, w = e.t + e.seed; if (tr !== e._tr) { e._tr = tr; for (const m of e.mats) m.transparent = tr; } if (tr) for (const m of e.mats) m.opacity = f; else if (M.body.opacity !== 1) for (const m of e.mats) m.opacity = 1; if (!e._own) e.fade = f;
  e.lean = ease(e.lean, e.act === 'dance' && e.arm > 0 ? 0.9 : e.tired ? 0.38 : 0.1 + e.mv * 0.25, dt, 8); p.root.rotation.x = e.lean; p.root.position.y = 2.05 + sin(w * 1.8) * 0.08 + e.lift2 * 0.8 - e.tired * 0.3; p.root.rotation.z = -e.dir * e.mv * 0.12; p.skirt.rotation.x = -e.lean * 0.5 + sin(w * 1.3) * 0.05; p.skirt.rotation.y = sin(w * 0.8) * 0.12; p.halo.rotation.z += dt * (e._own ? -0.5 : 0.5) * (1 + 5 * max(0, -e.arm));
  for (let i = 0; i < 2; i++) { const s = i ? 1 : -1, a = p.arm[i]; a.rotation.x = ease(a.rotation.x, e.arm < 0 ? -1.5 : e.arm > 0.15 ? 0.5 : e.tired ? 0.5 : -0.15 + sin(w * 1.6 + i) * 0.08, dt, 16); a.rotation.z = ease(a.rotation.z, s * (e.arm < 0 ? 0.75 : 0.2), dt, 14); a.rotation.y = ease(a.rotation.y, e.arm > 0.15 ? -s * 0.8 : e.arm < 0 ? s * 0.4 : 0, dt, 16); }
}
const PHANTOM = {
  hp: 370, tierHp: 1, radius: 1.7, speed: 7.5, scale: 1.7, rise: 0, hover: 0.5, boss: true, muzzle: 1.6, muzzleY: 3, glow: PC[0], death: 'blow', deathDur: 2.4, stunResist: 0.12, slowK: 0.85, steady: 1, acts: PHACTS, starts: null,
  build(e) {
    phaModel(e, PC[0]); const s = e.stageN = K.clamp((e.opts && e.opts.stage) | 0, 0, 2); tint(e, PC[s]); e.barName = 'MIRAJ THE UNSEEN'; e.hp = Math.round(e.maxHp * [1, 0.67, 0.33][s]); if (s < 2) e.minHp = Math.round(e.maxHp * [0.67, 0.33][s]);
    e._echo = []; e.echoT = 0.6; e.blind = 0; e.cd = 1.4; e.blinkCd = 3; e.hurt = 0; e.moteT = 0; e.nextFx = 0;
  },
  dmgIn(e, a) { e.hurt += a; return a; },
  onMin(e) { if (e.stageN >= 2 || e.act === 'flee') return e.stageN < 2; e.hp = e.minHp; e.invuln = 9; tidy(e); e.stunT = 0; e.nextFx = 0; popEchoes(e, e._ctx); begin(e, 'flee'); if (e._ctx && e._ctx.slowMo) e._ctx.slowMo(0.45, 0.6); return true; },
  onDie(e, ctx) { popEchoes(e, ctx); e.vis = 1; e.nextFx = 0; },
  think(e, dt, ctx) {
    e._firedAt = ctx.time; e.tired = 0; const s = e.stageN, fz = s === 2 && e.hp < e.maxHp * 0.16; if (e.act === 'flee') { step(e, dt, ctx); return; }
    if (!e.tgt) { tidy(e); e.act = null; e.vis = 1; return; } if (e.vis < 0.5) e.invuln = 0.05;
    if ((e.moteT -= dt) <= 0 && e.vis > 0.9) { e.moteT = 0.3 + K.R(ctx) * 0.3; K.fx(ctx, 'flash', e.pos.x + (K.R(ctx) - 0.5) * 1.6, e.pos.z + (K.R(ctx) - 0.5) * 1.6, { y: 1 + K.R(ctx) * 1.4, radius: 0.9, color: 0xffd070 }); }   // tell: only the real one sheds gold motes (and casts a shadow)
    e.echoT -= dt; if (e.act) { if (step(e, dt, ctx)) { if (!e.alive) return; endAct(e, fz ? 0.25 : [0.9, 0.7, 0.45][s]); e.hurt = 0; } return; }
    e.vis = min(1, e.vis + dt * 4); e.arm = ease(e.arm, 0, dt, 5); e.lift2 = ease(e.lift2, 0, dt, 5);
    if (e.echoT <= 0 && liveEchoes(e) < ECHO_N[s] && pickSpot(e, ctx, K.R(ctx) * TAU, 12, e.dest)) addEcho(e, ctx, e.dest.x, e.dest.z);
    const fw = K.clamp((e.td - 12) * 0.25, -1, 1); e.move(e.tnx * fw - e.tnz * e.dir, e.tnz * fw + e.tnx * e.dir, 7.5, dt); if (keepIn(e, ctx, e.radius + 0.5) || e.bumped) { if (e.t > (e.flipAt || 0)) { e.dir = -e.dir; e.flipAt = e.t + 1.2; } } e.face(6, dt); e.cd -= dt; e.blinkCd -= dt; e.blind = e.los ? 0 : e.blind + dt;
    if (e.blind > 1.1) { e.blind = 0; begin(e, 'blink'); return; }   // walls between: it steps through them, back into view
    if (e.blinkCd <= 0 && (e.hurt > e.maxHp * 0.035 || e.td < 5)) { e.blinkCd = [6, 5, 3.5][s]; e.hurt = 0; begin(e, 'blink'); return; }
    if (e.cd <= 0 && e.td < 55) { const n = liveEchoes(e), a = pick(e, ctx, [['backstab', 2.4], ['fan', e.los ? 2 : 0], ['cross', n >= 1 ? 2 + n * 0.4 : 0], ['dance', s >= 1 && n >= 1 ? 1.6 + s * 0.6 : 0], ['ringblades', e.los ? (s >= 1 ? 1.5 : 0.9) : 0]]); if (a === 'cross' || a === 'dance') command(e, ctx, a); else begin(e, a); }
  },
  anim: phaAnim,
  deathUpdate(e, dt, ctx) {
    e.deathT += dt; const t = e.deathT, c = e.def.glow, x = e.pos.x, z = e.pos.z; if (e.escaped) { e.body.visible = false; if (t > 0.1) { e.removeMe = true; e.mesh.visible = false; e.dispose(); } return true; }
    e.mesh.position.set(x + (K.R(ctx) - 0.5) * 0.2, 0, z); const p = e.parts; p.root.position.y = 2.05 - min(1, t) * 0.7; p.root.rotation.x = 0.4 + 0.3 * min(1, t); p.halo.rotation.z += dt * 14; p.halo.scale.setScalar(1 + t * 0.5); e.vis = t < 1.3 ? 0.6 + 0.4 * sin(t * 50) : max(0, 1 - (t - 1.3) / 0.9); for (const m of e.mats) { m.transparent = true; m.opacity = e.vis; }
    if ((e.nextFx -= dt) <= 0) { e.nextFx = 0.14; const a = K.R(ctx) * TAU, r = K.R(ctx) * 3; K.fx(ctx, 'explosion', x + sin(a) * r, z + cos(a) * r, { radius: 1.4 + K.R(ctx), color: c, y: 1.5 + K.R(ctx) * 4 }); shards(ctx, x + sin(a) * r, z + cos(a) * r, 0xffffff, 1); if (ctx.shake) ctx.shake(0.3); }
    if (t > 1.9 && !e._boom) { e._boom = true; for (let i = 0; i < 3; i++) K.fx(ctx, 'explosion', x, z, { radius: 9 - i * 2, color: i === 1 ? HOT : c, y: 2 + i }); K.fx(ctx, 'ring', x, z, { radius: 20, life: 0.8, color: c }); K.fx(ctx, 'debris', x, z, { count: 30, scale: 1.4, color: 0xb4b8c6, y: 3 }); if (ctx.shake) ctx.shake(1.4); } if (t > 2.4) { e.removeMe = true; e.mesh.visible = false; e.dispose(); } return true;
  },
};
const ECHO = {
  hp: 0.4, tierHp: 0, radius: 1.7, speed: 7.5, scale: 1.7, rise: 0, hover: 0.5, muzzle: 1.6, muzzleY: 3, glow: PC[0], death: 'blow', deathDur: 0.4, stunResist: 0.2, steady: 1, acts: PHACTS, starts: null,
  build(e) { phaModel(e, PC[0]); e.fakeBoss = true; e.fade = 0.39; },   // fade < 0.4: combat draws no ground shadow, the giveaway
  dmgIn(e) { return e.hp + 1; },
  onDie(e, ctx) { e._counted = true; if (ctx) { shards(ctx, e.pos.x, e.pos.z, e.def.glow, 2.4); K.fx(ctx, 'debris', e.pos.x, e.pos.z, { count: 7, scale: 0.7, color: 0xb4b8c6, y: 3 }); } },
  think(e, dt, ctx) {
    const o = e._own; if (!o || !o.alive) { popEcho(e, ctx); return; } e._firedAt = ctx.time; e.tired = 0; e.tgt = o.tgt; if (!e.tgt) return; if (e.vis < 0.5) e.invuln = 0.05;
    if (e.act) { if (step(e, dt, ctx)) endAct(e, 2.4 + K.R(ctx) * 2); return; } e.vis = min(1, e.vis + dt * 3); e.arm = ease(e.arm, 0, dt, 5);
    const fw = K.clamp((e.td - 12) * 0.25, -1, 1); e.move(e.tnx * fw - e.tnz * e.dir, e.tnz * fw + e.tnx * e.dir, 7, dt); if (e.bumped) e.dir = -e.dir; e.face(6, dt); e.cd -= dt; if (e.cd <= 0 && e.td < 40) begin(e, 'fan');
  },
  anim: phaAnim,
  deathUpdate(e, dt) { e.deathT += dt; e.vis = max(0, 1 - e.deathT / 0.35); for (const m of e.mats) { m.transparent = true; m.opacity = e.vis; } e.body.scale.x = 1.7 * (1 + e.deathT * 2); if (e.deathT > 0.35) { e.removeMe = true; e.mesh.visible = false; e.dispose(); } return true; },
};

export function installBosses(DEFS, HGT, kit) {
  K = kit; Object.assign(DEFS, { colossus: COLOSSUS, hivelord: HIVELORD, phantom: PHANTOM, hive_diver: DIVER, hive_stinger: STINGER, phantom_echo: ECHO });
  Object.assign(HGT, { colossus: 11, hivelord: 7.5, phantom: 6.4, hive_diver: 4, hive_stinger: 4, phantom_echo: 6.4 });
}
// bakes the shared geometry (a few hundred ms on a phone) while the map loads
export function prewarmBosses(kind) {
  const list = kind === 'colossus' ? [COLOSSUS] : kind === 'hivelord' ? [HIVELORD, DIVER, STINGER] : kind === 'phantom' ? [PHANTOM] : [];
  for (const def of list) { const e = { def, maxHp: 1, hp: 1, opts: {}, parts: {}, body: new THREE.Group(), tel: new THREE.Group(), seed: 0 }; def.build(e); for (const m of e.mats) m.dispose(); }
}

export { palOf, hull, box, pan, drum, rod, horn, curve, rivet, piston, louver, stack, chain, rag, saber, put, mats };   // shared with foes.js
