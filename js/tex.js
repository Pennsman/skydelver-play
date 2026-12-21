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

const cache = {};
export function getTex(name) {
  if (!cache[name]) cache[name] = ({ floor: floorTex, wall: wallTex, armor: armorTex })[name]();
  return cache[name];
}
