// Procedural, tileable canvas textures (no asset files). All are used as brightness multipliers, so they stay light on mobile.
import * as THREE from 'three';

function mulberry(seed) { let s = seed >>> 0; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// tileable value-noise fbm, returns Float32Array(size*size) in 0..1
function fbm(size, cells, oct, seed) {
  const out = new Float32Array(size * size), r = mulberry(seed);
  let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const n = cells << o, g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r();
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const fx = x / size * n, fy = y / size * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), xa = x0 % n, xb = (x0 + 1) % n, ya = y0 % n, yb = (y0 + 1) % n;
      const v = (g[ya * n + xa] * (1 - sx) + g[ya * n + xb] * sx) * (1 - sy) + (g[yb * n + xa] * (1 - sx) + g[yb * n + xb] * sx) * sy;
      out[y * size + x] += v * amp;
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

function toTexture(canvas, aniso) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.anisotropy = aniso || 2; t.needsUpdate = true;
  return t;
}
function mk(size) { const c = document.createElement('canvas'); c.width = c.height = size; return [c, c.getContext('2d')]; }
function paintField(ctx, size, fn) {
  const img = ctx.createImageData(size, size), d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const v = fn(x, y), i = (y * size + x) * 4; d[i] = v[0]; d[i + 1] = v[1]; d[i + 2] = v[2]; d[i + 3] = 255; }
  ctx.putImageData(img, 0, 0);
}
// wrap-safe line / rect so seams tile
function wrapRect(ctx, size, x, y, w, h) { for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) ctx.fillRect(x + ox, y + oy, w, h); }

// FLOOR: riveted deck plates, grime, oil stains, scratches
function floorTex() {
  const S = 256, [c, ctx] = mk(S), r = mulberry(11);
  const n1 = fbm(S, 4, 4, 3), n2 = fbm(S, 12, 3, 8), plate = 64;
  paintField(ctx, S, (x, y) => {
    const px = Math.floor(x / plate), py = Math.floor(y / plate), pr = mulberry(px * 31 + py * 17 + 5)();
    let v = 0.86 + (pr - 0.5) * 0.18 + (n1[y * S + x] - 0.5) * 0.5 + (n2[y * S + x] - 0.5) * 0.14;
    const stain = Math.max(0, n1[y * S + x] - 0.62) * 2.2; v *= 1 - stain * 0.45;
    return [v * 255, v * 252, v * 244];
  });
  ctx.fillStyle = 'rgba(0,0,0,.55)'; for (let i = 0; i < S; i += plate) { wrapRect(ctx, S, i - 1, 0, 2, S); wrapRect(ctx, S, 0, i - 1, S, 2); }
  ctx.fillStyle = 'rgba(255,240,210,.16)'; for (let i = 0; i < S; i += plate) { wrapRect(ctx, S, i + 1, 0, 1, S); wrapRect(ctx, S, 0, i + 1, S, 1); }
  for (let px = 0; px < S; px += plate) for (let py = 0; py < S; py += plate) for (const [ox, oy] of [[6, 6], [plate - 8, 6], [6, plate - 8], [plate - 8, plate - 8]]) {
    ctx.fillStyle = 'rgba(0,0,0,.5)'; wrapRect(ctx, S, px + ox, py + oy, 3, 3); ctx.fillStyle = 'rgba(255,235,200,.28)'; wrapRect(ctx, S, px + ox, py + oy, 2, 1);
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < 46; i++) { const x = r() * S, y = r() * S, a = r() * 6.28, l = 6 + r() * 26; ctx.strokeStyle = r() < 0.6 ? 'rgba(255,240,215,.14)' : 'rgba(0,0,0,.18)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  return toTexture(c, 4);
}

// WALL: stacked panels, vertical rust and soot streaks, rivet rows
function wallTex() {
  const S = 256, [c, ctx] = mk(S), r = mulberry(23);
  const n1 = fbm(S, 3, 4, 5), streak = fbm(S, 16, 2, 9);
  paintField(ctx, S, (x, y) => {
    const py = Math.floor(y / 64), pr = mulberry(py * 13 + Math.floor(x / 128) * 7 + 3)();
    // streaks run vertically: sample noise with strong x frequency, weak y
    const sv = streak[((y >> 3) * S + x) % (S * S)];
    let v = 0.9 + (pr - 0.5) * 0.2 + (n1[y * S + x] - 0.5) * 0.42 - Math.max(0, sv - 0.55) * 0.9;
    return [v * 255, v * (0.97 - Math.max(0, sv - 0.6) * 0.3) * 255, v * (0.9 - Math.max(0, sv - 0.55) * 0.5) * 255];
  });
  ctx.fillStyle = 'rgba(0,0,0,.6)'; for (let y = 0; y < S; y += 64) wrapRect(ctx, S, 0, y - 1, S, 2); for (let x = 0; x < S; x += 128) wrapRect(ctx, S, x - 1, 0, 2, S);
  ctx.fillStyle = 'rgba(255,235,200,.14)'; for (let y = 0; y < S; y += 64) wrapRect(ctx, S, 0, y + 1, S, 1);
  for (let y = 0; y < S; y += 64) for (let x = 6; x < S; x += 22) { ctx.fillStyle = 'rgba(0,0,0,.45)'; wrapRect(ctx, S, x, y + 5, 3, 3); ctx.fillStyle = 'rgba(255,230,190,.26)'; wrapRect(ctx, S, x, y + 5, 2, 1); wrapRect(ctx, S, x, y + 58, 3, 3); }
  for (let i = 0; i < 9; i++) { const x = r() * S, y = r() * S, h = 30 + r() * 90; const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(60,30,12,.0)'); g.addColorStop(0.3, 'rgba(60,30,12,.32)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; wrapRect(ctx, S, x, y, 2 + r() * 4, h); }
  return toTexture(c, 4);
}

// ARMOR: panel lines, edge wear, vents, scuffs. UV-mapped on box faces of mechs/enemies.
function armorTex() {
  const S = 128, [c, ctx] = mk(S), r = mulberry(41), n = fbm(S, 6, 3, 13);
  paintField(ctx, S, (x, y) => { const v = 0.9 + (n[y * S + x] - 0.5) * 0.4; return [v * 255, v * 255, v * 252]; });
  // outer rim wear (light chipped edge) + inner panel line
  ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, S - 2, S - 2);
  ctx.strokeStyle = 'rgba(0,0,0,.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(9, 9, S - 18, S - 18);
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.beginPath(); ctx.moveTo(9, S * 0.55); ctx.lineTo(S - 9, S * 0.55); ctx.moveTo(S * 0.62, 9); ctx.lineTo(S * 0.62, S * 0.55); ctx.stroke();
  ctx.fillStyle = 'rgba(0,0,0,.5)'; for (let i = 0; i < 5; i++) ctx.fillRect(S * 0.12 + i * 6, S * 0.68, 3, S * 0.2);   // vent slits
  for (const [x, y] of [[14, 14], [S - 17, 14], [14, S - 17], [S - 17, S - 17]]) { ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(x, y, 3, 3); ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillRect(x, y, 2, 1); }
  for (let i = 0; i < 26; i++) { ctx.fillStyle = r() < 0.5 ? 'rgba(20,12,8,.3)' : 'rgba(255,240,220,.25)'; ctx.fillRect(r() * S, r() * S, 1 + r() * 5, 1 + r() * 1.5); }
  const g = ctx.createLinearGradient(0, S, 0, S * 0.55); g.addColorStop(0, 'rgba(30,18,8,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, S * 0.55, S, S * 0.45); // soot toward the bottom
  const t = toTexture(c, 2); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}

// STEEL: hammered, brushed and scratched metal that tiles (mech armour; panel shapes come from the geometry)
function steelTex() {
  const S = 256, [c, ctx] = mk(S), r = mulberry(77), n1 = fbm(S, 5, 4, 21), n2 = fbm(S, 28, 2, 33);
  paintField(ctx, S, (x, y) => { let v = 0.93 + (n1[y * S + x] - 0.5) * 0.42 + (n2[y * S + x] - 0.5) * 0.16; v -= Math.max(0, n1[y * S + x] - 0.6) * 0.9; return [v * 255, v * 252, v * 246]; });
  for (let i = 0; i < 90; i++) { const x = r() * S, y = r() * S, a = r() * 6.28, l = 3 + r() * 18; ctx.lineWidth = 0.6 + r() * 0.8; ctx.strokeStyle = r() < 0.6 ? 'rgba(255,248,232,.3)' : 'rgba(20,12,8,.32)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  for (let i = 0; i < 60; i++) { ctx.fillStyle = r() < 0.6 ? 'rgba(30,18,10,.35)' : 'rgba(255,245,225,.3)'; ctx.beginPath(); ctx.arc(r() * S, r() * S, 0.6 + r() * 1.6, 0, 6.3); ctx.fill(); }
  // machined panel lines (dark groove, bright lip) and rivets; every line wraps so the tile stays seamless
  const seam = (x0, y0, x1, y1) => { const v = x0 === x1; for (const [o, st, lw] of [[0, 'rgba(12,9,8,.78)', 2.2], [2, 'rgba(255,250,238,.34)', 1]]) { ctx.strokeStyle = st; ctx.lineWidth = lw; ctx.beginPath(); ctx.moveTo(x0 + (v ? o : 0), y0 + (v ? 0 : o)); ctx.lineTo(x1 + (v ? o : 0), y1 + (v ? 0 : o)); ctx.stroke(); } };
  for (const y of [38, 122, 196]) seam(0, y, S, y); for (const [x, a, b] of [[60, 38, 122], [170, 38, 122], [104, 122, 196], [222, 122, 196], [30, 196, 256], [30, 0, 38], [150, 196, 256], [150, 0, 38]]) seam(x, a, x, b);
  for (const [x0, y0, w, h] of [[60, 38, 110, 84], [104, 122, 118, 74], [30, 196, 120, 60]]) for (const [u, v] of [[8, 8], [w - 8, 8], [8, h - 8], [w - 8, h - 8]]) { const x = x0 + u, y = (y0 + v) % S; ctx.fillStyle = 'rgba(12,9,8,.6)'; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, 6.3); ctx.fill(); ctx.fillStyle = 'rgba(255,248,232,.7)'; ctx.beginPath(); ctx.arc(x - 0.5, y - 0.6, 1.4, 0, 6.3); ctx.fill(); }
  return toTexture(c, 4);
}

// ---- environment textures (campaign looks): rock, pale slabs, ice, hive tissue
// tileable cellular noise: [distance to nearest point, distance to nearest cell border, cell id hash], all in cell units
function voro(size, n, seed) {
  const r = mulberry(seed), px = new Float32Array(n * n), py = new Float32Array(n * n), id = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = r(); py[i] = r(); id[i] = r(); }
  const f1 = new Float32Array(size * size), ed = new Float32Array(size * size), ci = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * n, v = y / size * n, cx = Math.floor(u), cy = Math.floor(v); let a = 9, b = 9, c = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const k = ((cy + j + n) % n) * n + (cx + i + n) % n, dx = cx + i + px[k] - u, dy = cy + j + py[k] - v, d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) { b = a; a = d; c = id[k]; } else if (d < b) b = d;
    }
    const o = y * size + x; f1[o] = a; ed[o] = b - a; ci[o] = c;
  }
  return { f1, ed, ci };
}
const st = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function field(fn, aniso) { const S = 256, [c, ctx] = mk(S); paintField(ctx, S, (x, y) => { const q = fn(y * S + x, x, y); return [Math.min(255, q[0] * 255), Math.min(255, q[1] * 255), Math.min(255, q[2] * 255)]; }); return toTexture(c, aniso || 4); }
// broken rock: angular plates of different brightness, dark fissures, grit
function rockTex(wall) {
  const S = 256, v = voro(S, wall ? 5 : 4, wall ? 61 : 57), w = voro(S, 13, 71), n = fbm(S, 5, 4, 19), g = fbm(S, 40, 2, 27);
  return field((i) => { let k = 0.87 + (v.ci[i] - 0.5) * (wall ? 0.3 : 0.12) + (n[i] - 0.5) * (wall ? 0.55 : 0.32) + (g[i] - 0.5) * 0.24 + (w.ci[i] - 0.5) * 0.12; k *= 0.5 + 0.5 * st(0, 0.09, v.ed[i] + (n[i] - 0.5) * 0.1); k *= 0.82 + 0.18 * st(0, 0.12, w.ed[i]); return [k, k * 0.98, k * 0.95]; });
}
// worn flagstones: offset courses, soft joints, a faint carved arc in some stones
function slabTex(wall) {
  const S = 256, n = fbm(S, 4, 4, 91), g = fbm(S, 32, 2, 93), H = wall ? 64 : 64, W = 128;
  return field((i, x, y) => {
    const row = Math.floor(y / H), ox = (x + (row & 1) * 64) % S, col = Math.floor(ox / W), pr = mulberry(row * 37 + col * 11 + (wall ? 9 : 2))();
    const ex = Math.min(ox % W, W - ox % W), ey = Math.min(y % H, H - y % H), e = Math.min(ex, ey) + (n[i] - 0.5) * 5;
    let k = 0.84 + (pr - 0.5) * 0.22 + (n[i] - 0.5) * 0.36 + (g[i] - 0.5) * 0.12; k *= 0.45 + 0.55 * st(0.5, 3.5, e); if (e > 3.5 && e < 5.5) k *= 1.08;
    const d = Math.hypot(ox % W - 64, y % H - 32); if (pr > 0.62 && (Math.abs(d - 22) < 1.4 || Math.abs(d - 14) < 0.9)) k *= 0.72;
    return [k, k * 0.98, k];
  });
}
// ice: smooth sheets, white fracture lines, drifted frost
function iceTex(wall) {
  const S = 256, v = voro(S, wall ? 4 : 3, wall ? 33 : 35), w = voro(S, 9, 37), n = fbm(S, 3, 4, 39), g = fbm(S, 24, 3, 43);
  return field((i) => {
    const fr = 1 - st(0, 0.045, v.ed[i] + (g[i] - 0.5) * 0.05), f2 = 1 - st(0, 0.05, w.ed[i]), frost = st(0.5, 0.72, n[i] + (g[i] - 0.5) * 0.3);
    const k = 0.76 + (v.ci[i] - 0.5) * 0.08 + (n[i] - 0.5) * (wall ? 0.3 : 0.12) + (g[i] - 0.5) * 0.1 + fr * (wall ? 0.24 : 0.15) + f2 * 0.06 + frost * (wall ? 0.22 : 0.07); return [k * 0.95, k, k * 1.02];
  });
}
// wind-combed sand: fine wavering ripples over soft swells
function sandTex() {
  const S = 256, n = fbm(S, 3, 3, 111), g = fbm(S, 64, 2, 113), T = 6.28318 / S;
  return field((i, x, y) => { const w = Math.sin((y * 14 + x * 2) * T + (n[i] - 0.5) * 9 + Math.sin(x * T * 2) * 1.2), k = 0.86 + w * 0.055 + (n[i] - 0.5) * 0.18 + (g[i] - 0.5) * 0.16; return [k, k * 0.985, k * 0.95]; });
}
// living tissue: swollen cells with dark, wet seams
function hiveTex(wall) {
  const S = 256, v = voro(S, wall ? 6 : 5, wall ? 83 : 87), w = voro(S, 17, 89), n = fbm(S, 4, 4, 97);
  return field((i) => {
    const seam = st(0, 0.22, v.ed[i] + (n[i] - 0.5) * 0.12), lump = 1 - Math.min(1, v.f1[i] * 1.1);
    let k = 0.5 + 0.34 * seam + lump * 0.3 + (n[i] - 0.5) * 0.4 + (w.ci[i] - 0.5) * 0.08; k *= 0.86 + 0.14 * st(0, 0.2, w.ed[i]); return [k, k * (0.9 + seam * 0.08), k * (0.8 + seam * 0.12)];
  });
}

// HIDE: leathery skin for the mutants: pebbled scales, wrinkles and old scars, no straight lines
function hideTex() {
  const S = 256, [c, ctx] = mk(S), r = mulberry(91), n = fbm(S, 4, 4, 57), v = voro(S, 26, 63), w = voro(S, 7, 65);
  paintField(ctx, S, (x, y) => { const i = y * S + x, e = Math.min(1, v.ed[i] / 0.2), b = Math.min(1, w.ed[i] / 0.1); const k = 0.66 + 0.2 * e + (n[i] - 0.5) * 0.5 + (v.ci[i] - 0.5) * 0.1 + 0.08 * b; return [k * 255, k * 250, k * 244]; });
  for (let i = 0; i < 16; i++) { const x = 20 + r() * (S - 40), y = 20 + r() * (S - 40), a = r() * 6.28, l = 6 + r() * 12; ctx.lineWidth = 1.4; ctx.strokeStyle = r() < 0.5 ? 'rgba(255,225,205,.35)' : 'rgba(30,12,12,.4)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); }
  return toTexture(c, 4);
}

// SKIN: a height field for living things. R = height (pebbled scales, folds, pores), G = soft mottling
function skinTex() {
  const S = 256, v = voro(S, 22, 163), w = voro(S, 8, 165), n = fbm(S, 5, 4, 157), g = fbm(S, 40, 2, 159);
  return field((i) => { const e = Math.min(1, v.ed[i] / 0.34), b = st(0, 0.16, w.ed[i] + (n[i] - 0.5) * 0.12); const h = 0.18 + 0.42 * Math.sqrt(e) + 0.24 * b + (n[i] - 0.5) * 0.35 + (g[i] - 0.5) * 0.18; return [h, 0.72 + (n[i] - 0.5) * 0.9 + (v.ci[i] - 0.5) * 0.16, h]; }, 4);
}

// GRIME: R = broad blotches, G = narrow streaks that run down a wall. Tiny: it is only ever seen blown up
function grimeTex() {
  const S = 128, a = fbm(S, 4, 4, 201), b = fbm(S, 24, 2, 203), c = fbm(S, 5, 3, 207), [k, ctx] = mk(S);
  paintField(ctx, S, (x, y) => { const i = y * S + x; return [st(0.28, 0.72, a[i]) * 255, st(0.5, 0.78, b[((y >> 5) * 8 % S) * S + x] * 0.6 + c[i] * 0.4) * 255, 0]; }); return toTexture(k, 2);
}
// relief for a surface, worked out from the brightness of its own texture (dark joints sink, pale faces stand out): RG = slope. Nothing to download
const reliefs = {};
export function getRelief(name) {
  if (reliefs[name]) return reliefs[name]; const src = getTex(name).image, S = src.width, s = src.getContext('2d').getImageData(0, 0, S, S).data, d = new Uint8Array(S * S * 4), m = S - 1, h = (x, y) => s[((y & m) * S + (x & m)) * 4 + 1];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = ((m - y) * S + x) * 4, gx = (h(x + 1, y) - h(x - 1, y) + h(x + 2, y) - h(x - 2, y)) * 0.6, gy = (h(x, y - 1) - h(x, y + 1) + h(x, y - 2) - h(x, y + 2)) * 0.6; d[i] = Math.max(0, Math.min(255, 128 + gx)); d[i + 1] = Math.max(0, Math.min(255, 128 + gy)); d[i + 2] = 255; d[i + 3] = 255; }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return (reliefs[name] = t);
}

const cache = {};
export function getTex(name) {
  if (!cache[name]) cache[name] = ({ floor: floorTex, wall: wallTex, armor: armorTex, steel: steelTex, hide: hideTex, skin: skinTex, grime: grimeTex,
    sand: sandTex, rockF: () => rockTex(false), rockW: () => rockTex(true), slabF: () => slabTex(false), slabW: () => slabTex(true), iceF: () => iceTex(false), iceW: () => iceTex(true), hiveF: () => hiveTex(false), hiveW: () => hiveTex(true) })[name]();
  return cache[name];
}
