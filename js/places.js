// Backdrops of the star map: one hand-drawn canvas picture per act environment. Drawn once, seeded, no assets.
const TAU = Math.PI * 2;
let noise = null;
function grain(g, W, H, a) {
  if (!noise) { noise = document.createElement('canvas'); noise.width = noise.height = 160; const n = noise.getContext('2d'), d = n.createImageData(160, 160); let s = 7; for (let i = 0; i < d.data.length; i += 4) { s = (s * 16807) % 2147483647; const v = s & 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } n.putImageData(d, 0, 0); }
  g.save(); g.globalAlpha = a; g.globalCompositeOperation = 'overlay'; g.fillStyle = g.createPattern(noise, 'repeat'); g.scale(1.6, 0.8); g.fillRect(0, 0, W / 1.6, H / 0.8); g.restore();
}
const lin = (g, y0, y1, ...st) => { const q = g.createLinearGradient(0, y0, 0, y1); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
const rad = (g, x, y, r, ...st) => { const q = g.createRadialGradient(x, y, 0, x, y, r); st.forEach((c, i) => q.addColorStop(i / (st.length - 1), c)); return q; };
function space(g, W, H, r, a, b, neb) {
  g.fillStyle = lin(g, 0, H, a, b); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 5; i++) { const x = r() * W, y = r() * H, R = W * (0.12 + r() * 0.2); g.globalAlpha = 0.16; g.fillStyle = rad(g, x, y, R, neb, 'transparent'); g.fillRect(x - R, y - R, R * 2, R * 2); }
  for (let i = 0; i < W * H / 1500; i++) { g.globalAlpha = 0.2 + r() * 0.7; g.fillStyle = r() < 0.2 ? '#ffd9a0' : '#fff'; const s = r() < 0.06 ? 1.8 : 0.9; g.fillRect(r() * W, r() * H, s, s); }
  g.globalAlpha = 1;
}
// planet limb filling the picture: returns horizon height at x
function limb(g, W, H, y0, sky) {
  const R = W * 1.7, cx = W / 2, cy = y0 + R, f = (x) => cy - Math.sqrt(R * R - (x - cx) * (x - cx));
  const q = g.createRadialGradient(cx, cy, R * 0.985, cx, cy, R + 46); q.addColorStop(0, sky); q.addColorStop(0.35, sky); q.addColorStop(1, 'transparent'); g.globalAlpha = 0.75; g.fillStyle = q; g.fillRect(0, 0, W, H); g.globalAlpha = 1; return f;
}
function ridge(g, W, H, f, col, dark, drop) { g.beginPath(); g.moveTo(0, H); let top = H; for (let x = 0; x <= W; x += 3) { const y = f(x); if (y < top) top = y; g.lineTo(x, y); } g.lineTo(W, H); g.closePath(); g.fillStyle = lin(g, top, top + drop, col, dark); g.fill(); }
const mix = (a, b, k) => { const p = (c, i) => parseInt(c.slice(1 + i * 2, 3 + i * 2), 16); return '#' + [0, 1, 2].map(i => Math.round(p(a, i) + (p(b, i) - p(a, i)) * k).toString(16).padStart(2, '0')).join(''); };

function dune(g, W, H, r) {
  space(g, W, H, r, '#120a08', '#3a1c0c', '#c86a2a');
  g.fillStyle = rad(g, W * 0.8, 34, 90, '#fff0c8', 'rgba(255,170,80,.55)', 'transparent'); g.fillRect(W * 0.8 - 90, 0, 180, 130); g.fillStyle = '#fff3d4'; g.beginPath(); g.arc(W * 0.8, 34, 9, 0, TAU); g.arc(W * 0.8 + 24, 24, 4, 0, TAU); g.fill();
  const hz = limb(g, W, H, 40, '#f0a050'), N = 11;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), a = 2 + k * 15, w = 0.03 - k * 0.018, p = r() * 9, q = r() * 9, base = Math.pow(k, 1.35) * (H - 60);
    const f = (x) => { const s = Math.sin(x * w + p); return hz(x) + base + a * (1 - Math.abs(s)) * -1 + a * 0.6 * Math.sin(x * w * 0.37 + q); };
    ridge(g, W, H, f, mix('#c9813e', '#8a4f24', k), mix('#7a4420', '#2e180b', k), 26 + k * 60);
    g.strokeStyle = 'rgba(255,214,150,.35)'; g.lineWidth = 0.8 + k; g.beginPath(); for (let x = 0; x <= W; x += 3) g[x ? 'lineTo' : 'moveTo'](x, f(x)); g.stroke();
    if (i % 3 === 1) for (let j = 0; j < 3; j++) { const x = r() * W, y = f(x) + 5, h = 8 + k * 26 + r() * 8, t = 2 + k * 5; g.fillStyle = mix('#5a3218', '#1c0e06', k); g.beginPath(); g.moveTo(x - t, y); g.lineTo(x - t * 0.6, y - h); g.lineTo(x + t * 0.5, y - h * 0.82); g.lineTo(x + t, y); g.fill(); }
  }
}
function ice(g, W, H, r) {
  space(g, W, H, r, '#050a14', '#10263a', '#2a8a9a');
  g.save(); g.globalCompositeOperation = 'screen'; for (let i = 0; i < 3; i++) { const p = r() * 9; for (let x = 0; x < W; x += 5) { const y = 34 + i * 9 + Math.sin(x * 0.012 + p) * 14, h = 26 + 14 * Math.sin(x * 0.05 + p); g.fillStyle = lin(g, y - h, y + 8, 'transparent', i === 1 ? 'rgba(150,120,255,.16)' : 'rgba(90,255,190,.2)', 'transparent'); g.fillRect(x, y - h, 5, h + 8); } } g.restore();
  const hz = limb(g, W, H, 48, '#8fd4ee'), N = 9;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), step = 14 + k * 46, amp = 7 + k * 20, pts = Array.from({ length: Math.ceil(W / step) + 2 }, () => r()), base = Math.pow(k, 1.3) * (H - 56);
    const f = (x) => { const u = x / step, j = Math.floor(u), t = u - j; return hz(x) + base - amp * (pts[j] + (pts[j + 1] - pts[j]) * t); };
    ridge(g, W, H, f, mix('#b4d8e4', '#5f8ea6', k), mix('#3e6a84', '#0c2030', k), 22 + k * 50);
    for (let j = 0; j < pts.length - 1; j++) { const x = j * step, y = f(x), y2 = y + 14 + k * 34; g.fillStyle = 'rgba(8,26,44,.28)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + step * 0.8, f(x + step * 0.8)); g.lineTo(x + step * 0.3, y2); g.fill(); }
  }
  g.strokeStyle = 'rgba(190,240,255,.35)'; for (let i = 0; i < 12; i++) { let x = r() * W, y = H * (0.4 + r() * 0.6), a = r() * TAU; g.lineWidth = 0.8 + r(); g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 7; j++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * 17; y += Math.sin(a) * 8; g.lineTo(x, y); } g.stroke(); }
}
function hive(g, W, H, r) {
  space(g, W, H, r, '#0a0c06', '#26200c', '#7a9a2a');
  const hz = limb(g, W, H, 42, '#a8c84a'), N = 9;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1), w = 0.07 - k * 0.045, a = 6 + k * 15, p = r() * 9, base = Math.pow(k, 1.3) * (H - 58), f = (x) => hz(x) + base - a * Math.sqrt(Math.abs(Math.sin(x * w + p))) - a * 0.5 * Math.sin(x * w * 0.31 + p);
    ridge(g, W, H, f, mix('#8a8a42', '#6a4a30', k), mix('#40351c', '#1a0d0a', k), 20 + k * 56);
    g.strokeStyle = 'rgba(214,226,120,.3)'; g.lineWidth = 1 + k; g.beginPath(); for (let x = 0; x <= W; x += 3) g[x ? 'lineTo' : 'moveTo'](x, f(x)); g.stroke();
    if (i === 2 || i === 5) { g.strokeStyle = mix('#c8bc8c', '#8a7a5a', k); g.lineCap = 'round'; const cx = W * (i === 2 ? 0.62 : 0.24); for (let j = 0; j < 7; j++) { const x = cx + j * (9 + k * 12), h = (18 + k * 34) * (1 - Math.abs(j - 3) * 0.12), y = f(x) + 8; g.lineWidth = 2 + k * 3; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x - 4, y - h, x + 12 + k * 12, y - h * 1.05); g.stroke(); } }
  }
  g.lineCap = 'round'; for (let i = 0; i < 16; i++) { let x = r() * W, y = H * (0.35 + r() * 0.65), a = r() * TAU; g.strokeStyle = 'rgba(196,60,50,.4)'; for (let j = 0; j < 9; j++) { g.lineWidth = 3.2 - j * 0.33; g.beginPath(); g.moveTo(x, y); a += (r() - 0.5) * 1.1; x += Math.cos(a) * 13; y += Math.sin(a) * 7; g.lineTo(x, y); g.stroke(); } }
  for (let i = 0; i < 30; i++) { const x = r() * W, y = H * (0.3 + r() * 0.7), q = 2 + r() * 7; g.fillStyle = rad(g, x - q * 0.3, y - q * 0.4, q * 1.2, '#eaf08a', '#8aa030', '#2c300c'); g.beginPath(); g.ellipse(x, y, q, q * 0.8, 0, 0, TAU); g.fill(); }
}
function globe(g, x, y, R, lit, mid, dark, r, n) {
  g.save(); g.beginPath(); g.arc(x, y, R, 0, TAU); g.clip(); const q = g.createRadialGradient(x - R * 0.42, y - R * 0.5, R * 0.05, x - R * 0.1, y - R * 0.12, R * 1.16); q.addColorStop(0, lit); q.addColorStop(0.55, mid); q.addColorStop(1, dark); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2);
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * R * 0.8, s = R * (0.1 + r() * 0.24); g.globalAlpha = 0.16; g.fillStyle = dark; g.beginPath(); g.ellipse(x + Math.cos(a) * d, y + Math.sin(a) * d, s, s * 0.6, r() * 3, 0, TAU); g.fill(); }
  for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * R * 0.94, s = R * (0.015 + Math.pow(r(), 3) * 0.13), sq = Math.sqrt(1 - (d / R) ** 2) * 0.75 + 0.25, cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d; g.globalAlpha = 0.5; g.fillStyle = dark; g.beginPath(); g.ellipse(cx, cy, s, s * sq, a + 1.57, 0, TAU); g.fill(); g.globalAlpha = 0.45; g.strokeStyle = lit; g.lineWidth = Math.max(0.6, s * 0.14); g.beginPath(); g.ellipse(cx + s * 0.08, cy + s * 0.1, s, s * sq, a + 1.57, a > 3 ? 0 : 0.2, 2.6); g.stroke(); }
  g.restore();
}
function moons(g, W, H, r) {
  space(g, W, H, r, '#090716', '#1c1430', '#6a4ab0');
  g.fillStyle = rad(g, W * 0.5, H * 0.1, W * 0.3, 'rgba(200,180,255,.3)', 'transparent'); g.fillRect(0, 0, W, H);
  const R = Math.max(H * 0.62, W * 0.27), a = [W * 0.23, H * 0.6], b = [W * 0.77, H * 0.58];
  g.strokeStyle = 'rgba(190,170,240,.3)'; g.lineWidth = 1; for (let i = 0; i < 5; i++) { g.beginPath(); g.ellipse(W / 2, H * 0.6, W * (0.36 + i * 0.012), H * (0.42 + i * 0.012), 0, 0, TAU); g.stroke(); }
  globe(g, a[0], a[1], R, '#d8cce8', '#7c6c9c', '#191228', r, 46); globe(g, b[0], b[1], R * 0.97, '#e2c4b4', '#8c6468', '#200f18', r, 46);
  for (const y of [-9, 9]) { g.strokeStyle = '#c8b48a'; g.globalAlpha = 0.7; g.lineWidth = 2; g.beginPath(); g.moveTo(a[0] + R * 0.86, H * 0.59 + y); g.lineTo(b[0] - R * 0.86, H * 0.59 + y); g.stroke(); } g.globalAlpha = 1;
}
function rock(g, x, y, R, r, c = ['#a28a72', '#5c4a3c', '#1c1410']) {
  const n = 13, p = Array.from({ length: n }, (_, i) => { const a = i / n * TAU, q = R * (0.8 + r() * 0.3); return [x + Math.cos(a) * q * 1.15, y + Math.sin(a) * q * 0.86]; }), shape = () => { g.beginPath(); p.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](q[0], q[1])); g.closePath(); };
  g.save(); shape(); const q = g.createRadialGradient(x - R * 0.5, y - R * 0.6, 0, x, y, R * 1.4); q.addColorStop(0, c[0]); q.addColorStop(0.5, c[1]); q.addColorStop(1, c[2]); g.fillStyle = q; g.fill(); g.clip();
  for (let i = 0; i < 7; i++) { const a = p[Math.floor(r() * n)], b = p[Math.floor(r() * n)]; g.globalAlpha = 0.16; g.fillStyle = i % 2 ? '#000' : '#ffdcb0'; g.beginPath(); g.moveTo(a[0], a[1]); g.lineTo(b[0], b[1]); g.lineTo(x + (r() - 0.5) * R, y + (r() - 0.5) * R); g.fill(); }
  for (let i = 0; i < 4; i++) { const cx = x + (r() - 0.5) * R * 1.5, cy = y + (r() - 0.5) * R, s = R * (0.08 + r() * 0.14); g.globalAlpha = 0.5; g.fillStyle = '#120c08'; g.beginPath(); g.ellipse(cx, cy, s, s * 0.7, 0, 0, TAU); g.fill(); g.globalAlpha = 0.4; g.strokeStyle = c[0]; g.lineWidth = 1; g.beginPath(); g.ellipse(cx, cy + 1, s, s * 0.7, 0, 0.2, 2.9); g.stroke(); }
  g.restore(); g.globalAlpha = 0.55; g.strokeStyle = c[0]; g.lineWidth = 1.2; g.beginPath(); for (let i = Math.floor(n * 0.5); i <= n * 0.85; i++) g.lineTo(p[i][0], p[i][1]); g.stroke(); g.globalAlpha = 1;
}
function asteroid(g, W, H, r, pts, links, land, K) {
  space(g, W, H, r, '#0b0807', '#241812', '#a0603a');
  g.fillStyle = rad(g, W * 0.12, -30, W * 0.5, 'rgba(255,200,130,.4)', 'rgba(200,110,50,.12)', 'transparent'); g.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const k = r(), x = k * W, y = H * (0.75 - k * 0.5) + (r() - 0.5) * H * 0.9; g.globalAlpha = 0.55; rock(g, x, y, 1.5 + r() * 6, r); } g.globalAlpha = 1;
  g.strokeStyle = '#6a5644'; g.lineWidth = 1; for (const [a, b] of links) { g.beginPath(); g.moveTo(a[0], a[1] + 8); g.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 24, b[0], b[1] + 8); g.stroke(); }
  pts.forEach(([x, y], i) => rock(g, x, y + 4, (i === pts.length - 1 ? 74 : 40 + r() * 8) * K, r));
}
function station(g, W, H, r, pts, links, land, K) {
  space(g, W, H, r, '#05070b', '#0e1620', '#2f5f86');
  globe(g, W * 0.86, H * 1.5, H * 1.05, '#6f8a9a', '#2a3c4a', '#070b10', r, 0);
  const cx = W * 0.47, cy = H * 0.56; for (const [w, c] of [[26, '#0c1117'], [22, '#2b3641'], [12, '#39474f'], [2, '#7f95a4']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.ellipse(cx, cy, W * 0.36, H * 0.42, -0.04, 0, TAU); g.stroke(); }
  g.fillStyle = '#ffcf86'; for (let i = 0; i < 90; i++) if (r() < 0.55) { const a = i / 90 * TAU; g.globalAlpha = 0.35 + r() * 0.5; g.fillRect(cx + Math.cos(a) * W * 0.36, cy + Math.sin(a) * H * 0.42, 2.5, 1.6); } g.globalAlpha = 1;
  for (const [x, y] of [[W * 0.3, 62], [W * 0.62, 58], [W * 0.36, H - 22], [W * 0.68, H - 24]]) { g.fillStyle = '#16283c'; g.fillRect(x, y - 11, 92, 24); g.strokeStyle = '#4a6c8c'; g.lineWidth = 0.8; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(x + i * 11.5, y - 11); g.lineTo(x + i * 11.5, y + 13); g.stroke(); } g.strokeRect(x, y - 11, 92, 24); }
  const tube = (a, b, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(a[0], a[1]); const m = (a[0] + b[0]) / 2; g.bezierCurveTo(m, a[1], m, b[1], b[0], b[1]); g.stroke(); };
  for (const [a, b] of links) { tube(a, b, 13, '#0a0e13'); tube(a, b, 10, '#3a4650'); tube(a, b, 5, '#202931'); }
  const mod = (x, y, w, h) => { g.fillStyle = '#0a0e13'; g.fillRect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 5); g.fillStyle = lin(g, y - h / 2, y + h / 2, '#6c7c88', '#3c4852', '#1c242b'); g.beginPath(); const c = 9; g.moveTo(x - w / 2 + c, y - h / 2); g.lineTo(x + w / 2 - c, y - h / 2); g.lineTo(x + w / 2, y - h / 2 + c); g.lineTo(x + w / 2, y + h / 2 - c); g.lineTo(x + w / 2 - c, y + h / 2); g.lineTo(x - w / 2 + c, y + h / 2); g.lineTo(x - w / 2, y + h / 2 - c); g.lineTo(x - w / 2, y - h / 2 + c); g.fill(); g.strokeStyle = 'rgba(180,205,220,.35)'; g.lineWidth = 1; g.stroke(); g.fillStyle = '#ffcf86'; for (let i = 0; i < w / 9 - 2; i++) if (r() < 0.6) g.fillRect(x - w / 2 + 11 + i * 9, y + h / 2 - 5, 4, 2); };
  pts.forEach(([x, y], i) => (i === pts.length - 1 ? mod(x, y, 100 * K, 112 * K) : mod(x, y, 82 * K, 58 * K))); mod(land[0], land[1], 38 * K, 46 * K);
}
const ART = { dune, ice, hive, moons, asteroid, station };
export function drawPlace(g, W, H, env, rng, pts, links, land, K = 1) {
  (ART[env] || dune)(g, W, H, rng, pts, links, land, K); grain(g, W, H, 0.22);
  g.fillStyle = 'rgba(12,7,4,.22)'; g.fillRect(0, 0, W, H);
  const v = g.createRadialGradient(W / 2, H * 0.55, H * 0.3, W / 2, H * 0.55, W * 0.62); v.addColorStop(0, 'transparent'); v.addColorStop(1, 'rgba(10,5,3,.7)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  g.fillStyle = lin(g, 0, 60 * K, 'rgba(12,7,4,.85)', 'transparent'); g.fillRect(0, 0, W, 60 * K);
}
