// Green shots (energy darts and globs of acid) and the fire that breaks out on an overheating Bioid. Both are small shaders with one shared clock.
import * as THREE from 'three';

const T = { value: 0 };   // seconds, advanced by whoever ticks first each frame
const FOGLESS = { fog: false, toneMapped: false };
const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`;

// is this colour green enough to be one of ours? -> 'dart' (energy) or 'glob' (acid, spores)
const LOOK = new Map();
export function lookOf(kind, col) {
  if (kind !== 'plasma' && kind !== 'shell') return ''; const k = kind + col; let r = LOOK.get(k); if (r !== undefined) return r;
  const R = (col >> 16) & 255, G = (col >> 8) & 255, B = col & 255; r = G > R * 1.12 && G > B * 1.12 ? (kind === 'plasma' && B > R ? 'dart' : 'glob') : ''; LOOK.set(k, r); return r;
}

// ---- glob: a wobbling drop of liquid. Dark inside, lit rim, a wet highlight, brighter veins drifting through it. ax = stretch along the way it flies
const GLOB_V = `uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main(){ vec3 p = position; float s = instanceSeed(); float w = sin(p.x * 5.0 + uT * 9.0 + s) * 0.07 + sin(p.y * 6.0 - uT * 11.0 + s * 2.0) * 0.06 + sin(p.z * 4.0 - uT * 14.0 + s) * 0.08;
  float tail = max(0.0, -p.z); p *= 1.0 + w; p.xy *= 1.0 - 0.62 * tail * tail; p.z -= tail * tail * 0.95; vP = p;
  vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalMatrix * normalize(normal + vec3(w * 2.0, -w, 0.0)); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`.replace('instanceSeed()', 'modelMatrix[3].y * 3.0');
const GLOB_F = `uniform vec3 uC; uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vP;${NOISE}
void main(){ vec3 n = normalize(vN + 1e-5), v = normalize(vV + 1e-5); float f = clamp(dot(n, v), 0.0, 1.0), rim = pow(1.0 - f, 2.2);
  float a = vn(vP.xy * 5.0 + vec2(uT * 1.5, vP.z * 4.0 + uT * 3.0)), vein = smoothstep(0.52, 0.72, a);
  float sp = pow(clamp(dot(n, normalize(vec3(-0.35, 0.8, 0.5))), 0.0, 1.0), 40.0), sp2 = pow(clamp(dot(n, normalize(vec3(0.5, 0.35, 0.75))), 0.0, 1.0), 70.0);
  vec3 c = uC * uC * 0.32 + uC * (rim * 1.5 + vein * 0.75 + (1.0 - f) * 0.2) + vec3(1.0, 1.0, 0.85) * (sp * 1.6 + sp2 * 0.8);
  gl_FragColor = vec4(c, 1.0); }`;
// ---- dart: a white-hot needle in a sheath of light. Two crossed planes carry the sheath, drawn additively
const DART_F = `uniform vec3 uC; uniform float uT; varying vec2 vUv;${NOISE}
void main(){ float x = abs(vUv.x - 0.5) * 2.0, z = vUv.y, nose = smoothstep(1.0, 0.86, z), w = (0.1 + 0.9 * smoothstep(0.0, 0.8, z)) * nose;
  float n = vn(vec2(vUv.x * 7.0, z * 9.0 + uT * 26.0)), core = smoothstep(w * 0.34 + 0.02, 0.0, x) * smoothstep(0.25, 0.8, z), halo = pow(max(0.0, 1.0 - x / max(w, 0.02)), 1.7);
  float tail = halo * smoothstep(0.0, 0.55, z) * (0.45 + 0.9 * n);
  vec3 c = uC * tail * 1.5 + mix(uC, vec3(1.0), 0.8) * core * 2.2; gl_FragColor = vec4(c, 1.0); }`;
const UV_V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const MATS = new Map(), G = {};
function mat(look, col) {
  const k = look + col; let m = MATS.get(k); if (m) return m; const c = new THREE.Color(col), u = { uC: { value: c }, uT: T };
  m = look === 'glob' ? new THREE.ShaderMaterial({ uniforms: u, vertexShader: GLOB_V, fragmentShader: GLOB_F, ...FOGLESS })
    : new THREE.ShaderMaterial({ uniforms: u, vertexShader: UV_V, fragmentShader: DART_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...FOGLESS });
  m.userData.shared = true; MATS.set(k, m); return m;
}
function geo(look) {
  if (G[look]) return G[look];
  if (look === 'glob') return G.glob = new THREE.IcosahedronGeometry(0.55, 3);
  const a = new THREE.PlaneGeometry(0.95, 3.6).rotateX(Math.PI / 2), b = a.clone().rotateZ(Math.PI / 2), g = new THREE.BufferGeometry();   // +v points along +z
  const cat = (n, s) => new THREE.BufferAttribute(new Float32Array([...a.attributes[n].array, ...b.attributes[n].array]), s); g.setAttribute('position', cat('position', 3)); g.setAttribute('uv', cat('uv', 2));
  const i = [...a.index.array]; g.setIndex([...i, ...i.map(q => q + 4)]); return G.dart = g;
}
export function makeShot(look) { const m = new THREE.Mesh(geo(look), mat(look, 0x80ffb0)); m.userData.look = look; return m; }
export function dressShot(m, col) { m.material = mat(m.userData.look, col); m.rotation.set(0, 0, 0); }
// c = the Combat that owns the particles. Darts leave sparks; globs drip and leave a short mist
export function tickShot(p, dt, c, i) {
  if (T.at !== c.time) { T.at = c.time; T.value = (T.value + dt) % 1000; }
  const m = p.mesh, s = p.size, yaw = Math.atan2(p.dx, p.dz), r = c.rng;
  if (p.look === 'dart') {
    m.scale.set(s * (0.95 + 0.12 * Math.sin(T.value * 40 + i)), s, s); m.rotation.y = yaw; p.trail -= dt;
    if (p.trail <= 0) { p.trail = 0.05; c.addParts.emit(p.x - p.dx * 1.4 * s, p.y, p.z - p.dz * 1.4 * s, (r() - 0.5) * 2.5, (r() - 0.3) * 2, (r() - 0.5) * 2.5, 0.22, 0.34 * s, 0.05, p.color, 0.9); }
    return;
  }
  let pitch = 0; if (p.lob) { const vy = Math.cos((1 - p.life / p.life0) * Math.PI) * Math.PI * 9 / p.life0; pitch = -Math.atan2(vy, p.speed); }
  const k = s * (p.lob ? 1.35 : 1.1); m.scale.set(k, k, k * (p.lob ? 1 : 1.15)); m.rotation.set(pitch, yaw, 0, 'YXZ'); p.trail -= dt;
  if (p.trail <= 0) { p.trail = 0.055 + r() * 0.04; c.addParts.emit(p.x - p.dx * s * 0.7 + (r() - 0.5) * 0.3, p.y - 0.1, p.z - p.dz * s * 0.7 + (r() - 0.5) * 0.3, p.dx * p.speed * 0.25, 0.5, p.dz * p.speed * 0.25, 0.4, 0.3 * s, 0.08, p.color, 0.75, 16, 0.5);
    if (r() < 0.4) c.smokeParts.emit(p.x - p.dx * s, p.y, p.z - p.dz * s, 0, 0.3, 0, 0.45, 0.3 * s, 0.9 * s, p.color, 0.16, 0, 1); }
}

// ---- fire on a body: tongues of flame that face the camera. heat over the limit decides how many burn and how tall they stand
const FIRE_V = `attribute float aI; uniform float uK; uniform float uS; uniform float uR; varying vec2 vUv; varying float vI; varying float vA;
void main(){ vUv = uv; vI = aI; float g = smoothstep(aI * 0.62, aI * 0.62 + 0.3, uK); vA = g; vec3 c = position; vec4 mv = modelViewMatrix * vec4(c, 1.0); vec4 up = viewMatrix * vec4(0.0, 1.0, 0.0, 0.0);
  float h = uS * (0.75 + 1.35 * uK) * g, w = h * 0.72; mv.xyz += up.xyz * uv.y * h; mv.x += (uv.x - 0.5) * w; mv.z += uR * 1.15; gl_Position = projectionMatrix * mv; }`;
const FIRE_F = `uniform float uT; uniform float uK; varying vec2 vUv; varying float vI; varying float vA;${NOISE}
void main(){ if (vA < 0.01) discard; vec2 u = vUv; float t = uT * 1.9 + vI * 17.0, n = vn(vec2(u.x * 3.2 + vI * 9.0, u.y * 2.6 - t * 1.7)) * 0.65 + vn(vec2(u.x * 7.0, u.y * 6.0 - t * 3.1)) * 0.35;
  float x = abs(u.x - 0.5 + (n - 0.5) * 0.42 * u.y) * 2.0, body = 1.0 - x / max(0.05, (1.0 - u.y * 0.9) * (0.55 + 0.5 * n)), f = clamp(body, 0.0, 1.0) * smoothstep(0.0, 0.14, u.y) * smoothstep(1.0, 0.45, u.y + (0.5 - n) * 0.5);
  float e = smoothstep(0.04, 0.4, f); vec3 c = mix(vec3(0.75, 0.07, 0.01), vec3(1.0, 0.42, 0.06), smoothstep(0.1, 0.5, f)); c = mix(c, vec3(1.0, 0.86, 0.42), smoothstep(0.5, 0.95, f));
  gl_FragColor = vec4(c * 1.05, e * vA * 0.85); }`;
export class Flames {
  constructor(H, R, n = 16) {
    const pos = [], uv = [], ai = [], idx = [];
    for (let i = 0; i < n; i++) { const a = i * 2.4, y = H * (0.35 + 0.85 * ((i * 0.618 + 0.55) % 1)), r = R * (0.65 + 0.45 * ((i * 0.37) % 1)) * (y > H ? 0.8 : 1), b = i * 4; for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { pos.push(Math.cos(a) * r, y, Math.sin(a) * r); uv.push(u, v); ai.push(i / n); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aI', new THREE.Float32BufferAttribute(ai, 1)); g.setIndex(idx);
    this.u = { uT: { value: 0 }, uK: { value: 0 }, uS: { value: H * 0.62 }, uR: { value: R } }; this.k = 0; this.R = R; this.H = H;
    this.group = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: FIRE_V, fragmentShader: FIRE_F, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...FOGLESS })); this.group.frustumCulled = false; this.group.renderOrder = 4; this.group.visible = false; this.emT = 0;
  }
  // over = heat past the limit (0.25 = 25% over). First tongues at 100%, fully ablaze at 40% over
  update(dt, over, p) {
    const to = over <= 0 ? 0 : 0.22 + 0.78 * Math.min(1, over / 0.4); this.k += (to - this.k) * Math.min(1, dt * (to > this.k ? 3 : 1.6)); if (this.k < 0.01 && !to) { this.k = 0; this.group.visible = false; return; }
    this.group.visible = true; this.u.uK.value = this.k; this.u.uT.value += dt; this.group.position.set(p.pos.x, 0, p.pos.z); this.group.rotation.y = p.yaw;
    const c = p.combat; if (!c || (this.emT -= dt) > 0) return; this.emT = 0.12 - 0.09 * this.k; const r = c.rng, a = r() * 6.283, d = this.R * Math.sqrt(r());   // embers, more of them as it grows
    c.addParts.emit(p.pos.x + Math.cos(a) * d, this.H * (0.5 + r() * 0.8), p.pos.z + Math.sin(a) * d, (r() - 0.5) * 3, 4 + r() * 4, (r() - 0.5) * 3, 0.5 + r() * 0.5, 0.22 + 0.2 * this.k, 0.05, r() < 0.4 ? 0xffd070 : 0xff7020, 1);
  }
}
