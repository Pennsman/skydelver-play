// Title screen: a sandstone wall carved with the game's own mechs, lit by torches. Everything is baked once into a height map; each frame is one full-screen shader.
// On the first tap the wall splits down the middle and slides away from the hangar behind it.
import * as THREE from 'three';
import { CHASSIS } from './data.js';
import { buildMech } from './combat.js';
import { poseLegs } from './mechs.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
float fbm(vec2 p){ return vn(p) * 0.5 + vn(p * 2.1 + 7.0) * 0.27 + vn(p * 4.3 + 3.0) * 0.15 + vn(p * 9.1) * 0.08; }`;
const BLUR = `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uD; void main(){ vec4 c = texture2D(tA, vUv) * 0.204; c += (texture2D(tA, vUv + uD * 1.41) + texture2D(tA, vUv - uD * 1.41)) * 0.304; c += (texture2D(tA, vUv + uD * 3.29) + texture2D(tA, vUv - uD * 3.29)) * 0.094; gl_FragColor = c; }`;
// height in screen heights
const HEIGHT = `varying vec2 vUv; uniform sampler2D tMech, tInk, tOrn; uniform float uAsp; ${NOISE}
void main(){ vec2 p = vec2(vUv.x * uAsp, vUv.y); vec4 m = texture2D(tMech, vUv); float ink = texture2D(tInk, vUv).r, orn = texture2D(tOrn, vUv).r;
  float calm = 1.0 - 0.72 * smoothstep(0.34, 0.2, abs(p.x - uAsp * 0.5) * 0.62) * smoothstep(0.17, 0.09, abs(p.y - 0.5)), wall = (orn - 0.5) * 0.034 * calm, chip = smoothstep(0.66, 0.8, fbm(p * 7.0 + 11.0)) * 0.006;
  float h = mix(wall, max(wall, 0.008 + m.r * 0.105), smoothstep(0.25, 0.75, m.a));
  h -= ink * 0.019; h -= chip * (1.0 - ink); h += (fbm(p * 26.0) - 0.5) * 0.0034 + (vn(p * vec2(9.0, 150.0)) - 0.5) * 0.0011;
  gl_FragColor = vec4(h, m.a, 0.0, 1.0); }`;
const NORMAL = `varying vec2 vUv; uniform sampler2D tA, tB; uniform vec2 uPx; uniform float uH;
void main(){ float l = texture2D(tA, vUv - vec2(uPx.x, 0.0)).r, r = texture2D(tA, vUv + vec2(uPx.x, 0.0)).r, d = texture2D(tA, vUv - vec2(0.0, uPx.y)).r, u = texture2D(tA, vUv + vec2(0.0, uPx.y)).r, h = texture2D(tA, vUv).r;
  vec2 g = vec2(l - r, d - u) * uH * 0.5; float ao = clamp(1.0 - (texture2D(tB, vUv).r - h) * 46.0, 0.25, 1.25);
  gl_FragColor = vec4(g, h, ao); }`;
const FINAL = `varying vec2 vUv; uniform sampler2D tN, tInk, tGlow; uniform float uAsp, uT, uOpen, uIn; ${NOISE}
vec3 torch(vec3 p, vec3 n, vec3 l, vec3 c, float gold){ vec3 d = l - p; float q = dot(d, d); d /= sqrt(q); float w = max(dot(n, d), 0.0), s = pow(max(dot(reflect(-d, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0); return c * (w + s * gold * 2.6) / (0.12 + q * 2.4); }
void main(){
  float sd = vUv.x < 0.5 ? -1.0 : 1.0, go = uOpen * uOpen * (3.0 - 2.0 * uOpen), sl = go * 0.56; vec2 uv = vUv; uv.x -= sd * sl;
  float gap = abs(vUv.x - 0.5) - sl;                                           // > 0 on the wall
  float shake = uOpen > 0.0 && uOpen < 1.0 ? (1.0 - uOpen) * 0.0022 : 0.0; uv += vec2(sin(uT * 71.0), sin(uT * 93.0)) * shake;
  vec2 p = vec2(uv.x * uAsp, uv.y); float dust = 0.0;
  if (uOpen > 0.0) { float n = fbm(vec2(p.x * 5.0, p.y * 3.0 + uT * 0.9)); dust = smoothstep(0.16 + 0.1 * n, 0.0, abs(gap)) * n * (1.0 - uOpen) * 1.5; }
  if (gap < 0.0) { float a = dust * smoothstep(0.0, 0.1, uOpen); gl_FragColor = vec4(vec3(0.5, 0.33, 0.18) * 0.8, a); }
  else {
    vec4 b = texture2D(tN, uv); vec3 ink = texture2D(tInk, uv).rgb, gl = texture2D(tGlow, uv).rgb; vec3 n = normalize(vec3(b.xy, 1.0)), P = vec3(p, b.z);
    float gold = ink.g, grain = fbm(p * 30.0), band = vn(vec2(p.x * 1.2, p.y * 15.0 + fbm(p * 2.0) * 3.0));
    vec3 alb = mix(vec3(0.36, 0.205, 0.095), vec3(0.62, 0.42, 0.22), band * 0.6 + grain * 0.5); alb *= 0.72 + 0.5 * fbm(p * 2.3 + 9.0); alb *= 1.0 - ink.r * (1.0 - gold) * 0.86;
    alb = mix(alb, vec3(1.0, 0.58, 0.17) * (0.8 + 0.7 * grain), gold * 0.96);
    // low sun raking across the relief, with real shadows
    float a = 2.5 + sin(uT * 0.11) * 0.45; vec2 sun = vec2(cos(a), sin(a) * 0.8 + 0.25); sun = normalize(sun); float tilt = 0.42, sh = 1.0, j = h2(gl_FragCoord.xy) * 0.7;
    for (int i = 0; i < 9; i++) { float s = (float(i) + 0.4 + j) * 0.0105; vec2 q = uv + sun * s * vec2(1.0 / uAsp, 1.0); sh = min(sh, 1.0 - clamp((texture2D(tN, q).z - b.z - s * tilt) * 150.0, 0.0, 1.0)); }
    vec3 L = normalize(vec3(sun, tilt)); float df = max(dot(n, L), 0.0) * sh;
    vec3 c = alb * vec3(1.0, 0.74, 0.45) * df * 1.75 * (0.55 + 0.45 * smoothstep(1.5, 0.0, distance(p, vec2(uAsp * 0.5, 0.6))));
    c += alb * vec3(0.13, 0.15, 0.24) * b.w * (0.6 + 0.4 * n.y);
    c += vec3(1.0, 0.7, 0.3) * gold * sh * pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 5.0) * 0.9 + vec3(1.0, 0.5, 0.14) * gold * 0.07;
    float f1 = 0.8 + 0.2 * vn(vec2(uT * 7.0, 1.0)) + 0.14 * sin(uT * 2.3), f2 = 0.8 + 0.2 * vn(vec2(uT * 6.3, 9.0)) + 0.14 * sin(uT * 1.9 + 2.0);
    vec3 t1 = vec3(uAsp * 0.27 + 0.012 * sin(uT * 5.0), 0.17, 0.2), t2 = vec3(uAsp * 0.73 + 0.012 * sin(uT * 4.3), 0.17, 0.2);
    c += alb * b.w * (torch(P, n, t1, vec3(1.0, 0.42, 0.12) * f1 * 0.34, gold) + torch(P, n, t2, vec3(1.0, 0.42, 0.12) * f2 * 0.34, gold));
    c *= 0.3;
    // light running along the runes, and the call to begin
    float run = 0.3 + 0.7 * pow(0.5 + 0.5 * sin(p.x * 3.2 - uT * 1.1 + p.y * 2.0), 3.0), tap = step(0.11, uv.y) * step(uv.y, 0.25), pulse = mix(run, 0.62 + 0.38 * sin(uT * 2.6), tap);
    c += vec3(1.0, 0.45, 0.11) * (ink.b * 0.95 + gl.b * 0.2) * pulse;
    float seam = smoothstep(0.0016, 0.0005, abs(uv.x - 0.5) ); c *= 1.0 - seam * 0.75 * step(uOpen, 0.0);
    // dust in the light
    float hz = fbm(vec2(p.x * 1.6 - uT * 0.05, p.y * 2.6 + uT * 0.02)) * fbm(vec2(p.x * 3.0 + uT * 0.07, p.y * 1.5)); c += vec3(1.0, 0.6, 0.3) * hz * 0.04;
    for (int k = 0; k < 2; k++) { float s = 9.0 + float(k) * 7.0; vec2 g = p * s + vec2(uT * (0.25 + 0.2 * float(k)), -uT * 0.35), id = floor(g); float r = h2(id + float(k) * 17.0); vec2 o = fract(g) - 0.5 - (vec2(h2(id + 3.0), h2(id + 5.0)) - 0.5) * 0.7; c += vec3(1.0, 0.55, 0.2) * smoothstep(0.045, 0.0, length(o)) * step(0.78, r) * (0.5 + 0.5 * sin(uT * (1.0 + r * 2.0) + r * 40.0)); }
    float e = length((vUv - 0.5) * vec2(1.0, 1.05)); c *= 1.0 - smoothstep(0.36, 0.72, e) * 0.75;
    c *= 1.0 - smoothstep(0.02, 0.0, gap) * step(0.001, uOpen) * 0.6;
    c = mix(c, vec3(0.5, 0.33, 0.18) * 0.8, min(0.55, dust)) * uIn; gl_FragColor = vec4(c, 1.0);
  }
  #include <colorspace_fragment>
}`;

export class TitleScene {
  constructor(renderer) {
    this.r = renderer; this.t = Math.random() * 40; this.open = 0; this.opening = false; this.done = false; this.key = ''; this.inT = 0;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.u = { tN: { value: null }, tInk: { value: null }, tGlow: { value: null }, uAsp: { value: 2 }, uT: { value: 0 }, uOpen: { value: 0 }, uIn: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FINAL, transparent: true, depthTest: false, depthWrite: false });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 999; this.scene.add(this.mesh); this.keep = [];
    const ids = Object.keys(CHASSIS).filter((id) => CHASSIS[id].size !== 'light'), a = Math.floor(Math.random() * ids.length); this.ids = [ids[a], ids[(a + 1 + Math.floor(Math.random() * (ids.length - 1))) % ids.length]];
    if (document.fonts && document.fonts.load) Promise.all(['900 80px "Cinzel Decorative"', '700 40px "Cinzel"'].map((f) => document.fonts.load(f))).then(() => { if (!this.done && this.key) { const [w, h] = this.size; this.key = ''; this.resize(w, h); } }).catch(() => {});
  }
  _free() { for (const x of this.keep) x.dispose(); this.keep.length = 0; }
  resize(w, h) {
    if (this.done || this.opening) return; const s = Math.min(1, 1800 / w), W = Math.max(64, Math.round(w * s)), H = Math.max(64, Math.round(h * s)), key = W + 'x' + H; if (key === this.key) return; this.key = key; this.size = [w, h];
    this._free(); const r = this.r, asp = W / H, tmp = [], rt = (o) => { const x = new THREE.WebGLRenderTarget(W, H, Object.assign({ type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false }, o)); tmp.push(x); return x; };
    const was = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0, 0);
    const pass = (fs, u, to) => { const m = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false }); const q = new THREE.Mesh(this.g, m), sc = new THREE.Scene(); q.frustumCulled = false; sc.add(q); r.setRenderTarget(to); r.render(sc, this.cam); m.dispose(); };
    const blur = (tex, px) => { const a = rt(), b = rt(); pass(BLUR, { tA: { value: tex }, uD: { value: new THREE.Vector2(px / W, 0) } }, a); pass(BLUR, { tA: { value: a.texture }, uD: { value: new THREE.Vector2(0, px / H) } }, b); return b; };
    const ct = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
    const ink = ct(this._ink(W, H)), orn = ct(this._orn(W, H)), mech = rt({ depthBuffer: true, samples: 4 }); this.keep.push(ink); tmp.push(orn);
    this._mechs(mech, asp);
    const px = H / 540, soft = blur(ink, px * 1.1), ornS = blur(orn, px * 0.9), hgt = rt(); pass(HEIGHT, { tMech: { value: mech.texture }, tInk: { value: soft.texture }, tOrn: { value: ornS.texture }, uAsp: { value: asp } }, hgt);
    const wide = blur(blur(hgt.texture, px * 5).texture, px * 9), nor = rt(); pass(NORMAL, { tA: { value: hgt.texture }, tB: { value: wide.texture }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) }, uH: { value: H } }, nor);
    const glow = blur(blur(ink, px * 5).texture, px * 8);
    for (const x of tmp) if (x !== nor && x !== glow) x.dispose(); this.keep.push(nor, glow); r.setRenderTarget(was); r.setClearColor(cc, ca);
    this.u.tN.value = nor.texture; this.u.tInk.value = ink; this.u.tGlow.value = glow.texture; this.u.uAsp.value = asp;
  }
  // the two guardians, as depth
  _mechs(to, asp) {
    const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(-asp / 2, asp / 2, 0.5, -0.5, 0, 2), made = [], x0 = Math.max(0.3, asp / 2 - 0.255); cam.position.z = 1; sc.overrideMaterial = new THREE.MeshDepthMaterial();
    this.ids.forEach((id, i) => { try {
      const ch = CHASSIS[id], m = buildMech(id, ch, false), s = i ? 1 : -1, H = new THREE.Group(); made.push(m); H.add(m.root); sc.add(H);
      if (m.pose) for (let k = 0; k < 20; k++) m.pose(0.05, { aim: -s * 0.15, lamp: 1 }); else { m.torso.position.y = m.H + 0.45; m.torso.rotation.y = -s * 0.15; poseLegs(m, 0, 0, 0); m.torso.rotation.x = m.lean; }
      H.traverse((o) => { if (o.isPoints || (o.material && !Array.isArray(o.material) && o.material.transparent)) o.visible = false; });
      H.rotation.y = -s * 0.5; H.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(H), k = Math.min(0.74 / (b.max.y - b.min.y), 0.5 / (b.max.x - b.min.x));
      H.scale.setScalar(k); H.position.set(s * x0 - (b.max.x + b.min.x) / 2 * k, -0.375 - b.min.y * k, -(b.max.z + b.min.z) / 2 * k);
    } catch (e) { console.warn('title guardian', id, e); } });
    if (!made.length) return;
    sc.updateMatrixWorld(true); const B = new THREE.Box3().setFromObject(sc); cam.near = 1 - B.max.z - 0.01; cam.far = 1 - B.min.z + 0.05; cam.updateProjectionMatrix();
    this.r.setRenderTarget(to); this.r.clear(); this.r.render(sc, cam); for (const m of made) { for (const x of m.matList) x.dispose(); } sc.overrideMaterial.dispose();
  }
  // carved: red = depth, green = gilded, blue = glowing
  _ink(W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic'; g.globalCompositeOperation = 'lighter';
    const text = (s, x, y, sp) => { for (const ch of s) { g.fillText(ch, x, y); x += g.measureText(ch).width + sp; } return x; }, wide = (s, sp) => [...s].reduce((a, ch) => a + g.measureText(ch).width + sp, -sp);
    const face = '"Cinzel Decorative","Cinzel","Trajan Pro","Palatino Linotype",Georgia,serif'; let z = H * 0.235; g.font = `900 ${z}px ${face}`; const room = Math.min(W * 0.6, W - H * 1.03), fit = room / g.measureText('SKYDELVER').width; z = Math.min(H * 0.26, z * fit); g.font = `900 ${z}px ${face}`;
    const w = g.measureText('SKYDELVER').width, x0 = (W - w) / 2, y = H * 0.5; g.fillStyle = 'rgb(255,0,0)'; g.fillText('SKY', x0, y); g.fillStyle = 'rgb(255,255,0)'; g.fillText('DELVER', x0 + g.measureText('SKY').width, y);
    const f2 = '"Cinzel","Trajan Pro","Palatino Linotype",Georgia,serif'; g.font = `700 ${H * 0.036}px ${f2}`; g.fillStyle = 'rgb(235,190,0)'; let sp = H * 0.017; text('MECH DUNGEON DELVER', (W - wide('MECH DUNGEON DELVER', sp)) / 2, H * 0.592, sp);
    g.font = `700 ${H * 0.046}px ${f2}`; sp = H * 0.016; g.fillStyle = 'rgb(160,0,255)'; text('TAP TO BEGIN', (W - wide('TAP TO BEGIN', sp)) / 2, H * 0.835, sp);
    // diamonds and a rule either side of the subtitle
    g.fillStyle = g.strokeStyle = 'rgb(255,200,0)'; g.lineWidth = H * 0.004; const dia = (x, y, s) => { g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + s * 0.8, y); g.lineTo(x, y + s); g.lineTo(x - s * 0.8, y); g.fill(); };
    for (const s of [-1, 1]) { const a = W / 2 + s * H * 0.05, b = W / 2 + s * room * 0.44; g.beginPath(); g.moveTo(a, H * 0.655); g.lineTo(b, H * 0.655); g.stroke(); dia(b + s * H * 0.018, H * 0.655, H * 0.009); } dia(W / 2, H * 0.655, H * 0.016); dia(W / 2 - H * 0.03, H * 0.655, H * 0.008); dia(W / 2 + H * 0.03, H * 0.655, H * 0.008);
    // runes along the lintel and the plinth: strokes hung on a stave
    g.strokeStyle = 'rgb(190,0,255)'; g.lineWidth = H * 0.0052; g.lineCap = 'round'; let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const y of [H * 0.052, H * 0.945]) for (let x = H * 0.05; x < W - H * 0.04; x += H * 0.05) { const h = H * 0.017, q = H * 0.012; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x, y + h); for (let k = 0; k < 2; k++) { const a = (Math.floor(R() * 3) - 1) * h, b = (Math.floor(R() * 3) - 1) * h, s = R() < 0.5 ? -1 : 1; g.moveTo(x, y + a); g.lineTo(x + s * q, y + (a + b) / 2); if (R() < 0.5) g.lineTo(x, y + b); } g.stroke(); }
    return c;
  }
  // raised and sunken stonework around it, mid grey = the face of the wall
  _orn(W, H) {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), v = (k) => { const q = Math.round(k * 255); return `rgb(${q},${q},${q})`; }; g.fillStyle = v(0.5); g.fillRect(0, 0, W, H);
    g.strokeStyle = v(0.36); g.lineWidth = Math.max(1, H * 0.004); let n = 0; for (let y = H * 0.1; y < H * 0.9; y += H * 0.1333, n++) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); for (let x = W / 2 + (n % 2 ? 0 : H * 0.16) - H * 1.92; x < W; x += H * 0.32) { g.moveTo(x, y); g.lineTo(x, y + H * 0.1333); } g.stroke(); }
    const cx = W / 2, cy = H * 0.42; for (let i = 0; i < 32; i++) { const a = (i + 0.5) / 32 * 6.2832, l = i % 2 ? 0.47 : 0.38, d = 0.052; g.fillStyle = v(i % 2 ? 0.66 : 0.6); g.beginPath(); g.moveTo(cx + Math.cos(a - d) * H * 0.23, cy + Math.sin(a - d) * H * 0.23); g.lineTo(cx + Math.cos(a) * H * l, cy + Math.sin(a) * H * l); g.lineTo(cx + Math.cos(a + d) * H * 0.23, cy + Math.sin(a + d) * H * 0.23); g.fill(); }
    for (const [r, w, k] of [[0.215, 0.016, 0.72], [0.18, 0.006, 0.38], [0.15, 0.006, 0.62]]) { g.strokeStyle = v(k); g.lineWidth = H * w; g.beginPath(); g.arc(cx, cy, H * r, 0, 7); g.stroke(); }
    const ax = Math.max(H * 0.3, W / 2 - H * 0.27); for (const s of [-1, 1]) { const x = W / 2 + s * ax, r = H * 0.33, arch = (q) => { g.beginPath(); g.moveTo(x - q, H * 0.9); g.lineTo(x - q, H * 0.44); g.arc(x, H * 0.44, q, Math.PI, 0); g.lineTo(x + q, H * 0.9); }; g.fillStyle = v(0.2); arch(r); g.fill(); g.strokeStyle = v(0.86); g.lineWidth = H * 0.022; arch(r); g.stroke(); g.strokeStyle = v(0.55); g.lineWidth = H * 0.005; arch(r + H * 0.02); g.stroke(); }
    for (const [y, h, k] of [[0, 0.105, 0.8], [0.092, 0.012, 0.95], [0.868, 0.026, 0.98], [0.894, 0.106, 0.8]]) { g.fillStyle = v(k); g.fillRect(0, H * y, W, H * h); }
    return c;
  }
  start(into) { if (this.opening || this.done) return; this.opening = true; into.add(this.mesh); }
  update(dt) { this.t += dt; this.inT = Math.min(1, this.inT + dt * 1.4); if (this.opening) { this.open = Math.min(1, this.open + dt / 1.25); if (this.open >= 1) this.dispose(); } this.u.uT.value = this.t; this.u.uOpen.value = this.open; this.u.uIn.value = this.inT; }
  dispose() { this.done = true; this.mesh.removeFromParent(); this._free(); this.g.dispose(); this.mat.dispose(); }
}
