// The extractor: a four-engine desert hauler. It swings in, turns over the pad, drops its clamps and takes the mech up and away.
import * as THREE from 'three';
import { Baker, loft, tube, lathe, plate, bar } from './meshkit.js';
import { patchArmorMat } from './levelfx.js';
import { getTex } from './tex.js';
import { sfx } from './audio.js';

const { sin, cos, min, max, PI, random, pow, abs } = Math, rr = (a, b) => a + random() * (b - a), clamp = (v, a, b) => max(a, min(b, v)), ease = (k) => k * k * (3 - 2 * k);
// [paint, metal amount] per slot: face, worn edge, recess
const DARK = [0x15130f, 0.1], OCH = [[0x5f452a, 0.35], [0xa09078, 0.8], DARK], SAND = [[0x6b6250, 0.35], [0xa8a090, 0.75], DARK], GUN = [[0x3b3a38, 0.55], [0x76726a, 0.8], DARK], BRS = [[0x86683a, 0.9], [0xb89a62, 0.95], DARK], STL = [[0x77766f, 0.85], [0xa09e96, 0.9], DARK], HAZ = [[0xc8901a, 0.2], [0xd8b050, 0.5], DARK], BLK = [[0x1a1917, 0.25], [0x4a4640, 0.6], DARK], GLS = [[0x0d2027, 1], [0x5a5040, 0.9], DARK], RED = [[0x7a2416, 0.25], [0xa88a78, 0.7], DARK];
const _e = new THREE.Euler(), _a = new THREE.Matrix4(), _b = new THREE.Matrix4();
const spin = (y, x = 0, z = 0) => { _e.setFromRotationMatrix(_a.makeRotationY(y).multiply(_b.makeRotationFromEuler(_e.set(x, 0, z)))); return [_e.x, _e.y, _e.z]; };   // tilt first, then turn about the upright
const UP = PI / 2, ENG = [[5.15, -3.5], [5.15, 3.9]];   // one side; the other mirrors it
const cyl = (r, h, seg = 12, lip = 0.06) => lathe([[0, -h / 2], [r - lip, -h / 2, 1], [r, -h / 2 + lip], [r, h / 2 - lip, 1], [r - lip, h / 2], [0, h / 2]], seg);

function hull(b) {
  // spine: lofted nose to tail (authored along Y, laid down along Z)
  b.a(loft([[-7, 0.42, 0.2, 0.3, 0.5], [-6.4, 0.98, 0.55, 0.16, 0.45], [-5.2, 1.42, 0.86, 0.04, 0.42, 0.1], [-3, 1.66, 1.02, 0, 0.4, 0.12], [0.6, 1.7, 1.04, 0, 0.4, 0.12], [3.4, 1.62, 1, 0, 0.4, 0.1], [5.4, 1.25, 0.84, -0.1, 0.42], [6.7, 0.78, 0.5, -0.24, 0.45]]), OCH, 0, 0, 0, UP);
  b.a(loft([[-6.6, 0.62, 0.2, 0, 0.3], [-4.6, 1.5, 0.3, 0, 0.3], [4.4, 1.58, 0.3, 0, 0.3], [6, 0.9, 0.22, 0, 0.3]]), GUN, 0, -0.92, 0, UP);   // belly pan
  // cockpit: stepped glass in a brass cage
  b.a(loft([[-6.35, 0.42, 0.08, 0, 0.6], [-5.7, 0.72, 0.42, 0, 0.55], [-4.7, 0.82, 0.62, 0, 0.5], [-3.9, 0.7, 0.5, 0, 0.5]]), GLS, 0, 0.66, 0, UP);
  for (const [z, w, h] of [[-5.72, 0.74, 0.46], [-4.72, 0.86, 0.66], [-3.9, 0.76, 0.56]]) b.a(loft([[-0.06, w, h, 0, 0.55], [0.06, w, h, 0, 0.55]]), BRS, 0, 0.66, z, UP);
  b.a(tube([[0, 0.76, -6.3, 0.05], [0, 1.1, -5.7, 0.06], [0, 1.32, -4.7, 0.06], [0, 1.2, -3.9, 0.06]], 5), BRS); b.g(bar(0.5, 0.05, 0.22), 0x8ff0ff, 0, 1.0, -5.9, 0.5); b.g(bar(0.9, 0.04, 0.12), 0xffb050, 0, 1.24, -4.2);
  // layered dorsal armour, each piece a little proud of the last
  [[-3.1, 1.28, 1.5, OCH], [-1.25, 1.36, 1.7, SAND], [0.7, 1.36, 1.7, OCH], [2.6, 1.3, 1.6, OCH]].forEach(([z, w, l, m], i) => { b.a(plate([[-w, -l / 2 + 0.25], [-w + 0.3, -l / 2], [w - 0.3, -l / 2], [w, -l / 2 + 0.25], [w, l / 2 - 0.2], [w - 0.35, l / 2], [-w + 0.35, l / 2], [-w, l / 2 - 0.2]], 0.16, 0.06), m, 0, 1.09 + (i & 1) * 0.05, z, -UP); });
  // backbone: grille boxes over the heat exchangers, with fire showing between the slats
  for (const z of [-2.2, -0.3, 1.65]) { b.a(bar(0.78, 0.34, 1.35, 0.2), GUN, 0, 1.3, z); b.g(bar(0.5, 0.05, 1.0), 0xe85a14, 0, 1.46, z); for (let i = 0; i < 7; i++) b.a(bar(0.6, 0.1, 0.07), BLK, 0, 1.52, z - 0.48 + i * 0.16, 0.5); }
  b.a(plate([[0, 0.55], [0.42, 0], [0, -0.55], [-0.42, 0]], 0.1, 0.05), BRS, 0, 1.2, -3.35, -UP);   // the company diamond
  // hazard-striped deck aft and the ramp under it
  b.a(bar(2.1, 0.12, 1.3), BLK, 0, 1.06, 4.35); for (let i = 0; i < 6; i++) b.a(plate([[-0.14, -0.6], [0.06, -0.6], [0.24, 0.6], [0.04, 0.6]], 0.06, 0.015), HAZ, -0.86 + i * 0.34, 1.14, 4.35, -UP);
  b.a(bar(1.3, 0.3, 0.9, 0.2), GUN, 0, 0.62, 6.25, 0.25); b.a(cyl(0.42, 0.5), STL, 0, 1.3, 3.75); b.a(lathe([[0, 0.02], [0.75, 0.2, 1], [0.8, 0.26], [0, 0.1]], 14), SAND, 0, 1.55, 3.75, 0.5);   // dish
  b.a(tube([[0.5, 1.1, 5.2, 0.05], [0.55, 2.7, 5.5, 0.025]], 5), BLK); b.a(tube([[-0.55, 1.1, 5.1, 0.05], [-0.6, 2.2, 5.3, 0.025]], 5), BLK);
  b.both(() => {
    b.a(plate([[-1.5, -0.34], [1.35, -0.34], [1.6, 0.05], [1.2, 0.36], [-1.3, 0.36], [-1.6, 0.1]], 0.14, 0.05), SAND, 1.64, 0.18, -2.4, 0, UP); b.a(plate([[-1.4, -0.32], [1.4, -0.32], [1.4, 0.34], [-1.4, 0.34]], 0.14, 0.05), OCH, 1.7, 0.18, 1.2, 0, UP);   // flank plates
    for (let i = 0; i < 5; i++) b.a(bar(0.1, 0.5, 0.1), BLK, 1.76, 0.2, 0.3 + i * 0.42); b.a(plate([[-0.5, -0.2], [0.5, -0.2], [0.5, 0.2], [-0.5, 0.2]], 0.05, 0.02), RED, 1.74, 0.2, -2.9, 0, UP);
    b.a(tube([[1.06, 1.16, -2.6, 0.075], [1.14, 1.2, 0, 0.075], [1.1, 1.18, 2.6, 0.075], [0.8, 1.1, 4.8, 0.075]], 6), BRS); b.a(tube([[1.26, 1.02, -2.2, 0.05], [1.36, 1.05, 0.5, 0.05], [1.2, 1, 3.4, 0.05]], 6), STL); for (let i = 0; i < 6; i++) b.a(bar(0.34, 0.1, 0.1), BLK, 1.18, 1.15, -2.1 + i * 0.95);
    b.a(cyl(0.44, 2.1, 12, 0.12), SAND, 2.12, 0.1, 0.25, UP); for (const z of [-0.45, 0.95]) b.a(cyl(0.48, 0.14, 12, 0.03), BRS, 2.12, 0.1, z, UP); b.a(tube([[1.6, 0.55, 0.25, 0.06], [2.05, 0.66, 0.25, 0.06]], 5), STL);   // fuel drums
    for (const [x, z] of ENG) {   // the arms that carry the engines
      b.a(loft([[1.2, 0.36, 0.86, 0, 0.45], [2.4, 0.27, 0.58, 0, 0.45], [3.75, 0.21, 0.46, 0, 0.45]]), GUN, 0, 0.3, z * 0.88, 0, 0, -UP); b.a(plate([[-1.02, -0.5], [0.95, -0.3], [0.95, 0.3], [-1.02, 0.5]], 0.12, 0.05), OCH, 2.65, 0.62, z * 0.88, -UP);
      b.a(tube([[1.5, 0.85, z * 0.88 - 0.35, 0.1], [2.6, 0.8, z * 0.9 - 0.3, 0.1]], 7), BLK); b.a(tube([[2.5, 0.8, z * 0.9 - 0.3, 0.055], [3.7, 0.55, z * 0.94 - 0.2, 0.055]], 6), STL); b.a(cyl(0.36, 0.5), BRS, x - 1.62, 0.3, z * 0.95, 0, 0, UP);
    }
    b.a(plate([[-0.9, 0], [0.85, 0], [1.15, 1.7], [0.45, 1.85], [-0.35, 0.75]], 0.13, 0.05), OCH, 0.95, 0.7, 5.7, ...spin(-UP, 0.0, 0).slice(0, 3)); b.a(plate([[0.55, 1.15], [1.0, 1.15], [1.13, 1.62], [0.55, 1.72]], 0.17, 0.03), RED, 0.95, 0.7, 5.7, 0, -UP);   // fins
    b.a(plate([[0, -0.6], [1.5, -0.1], [1.6, 0.4], [0, 0.6]], 0.12, 0.05), SAND, 0.9, 0.62, 5.7, -UP); b.a(lathe([[0.2, 0.5], [0.34, 0.3, 1], [0.46, -0.4], [0.4, -0.46, 2], [0.26, 0.2, 2], [0.2, 0.5]], 12), STL, 0.55, 0.05, 6.75, -UP); b.g(lathe([[0, 0], [0.3, 0.02]], 10), 0xff9a40, 0.55, 0.05, 6.95, -UP);
    b.a(bar(0.36, 0.3, 0.5, 0.25), BLK, 0.78, -0.75, -6, 0.3); b.g(bar(0.26, 0.2, 0.06), 0xfff0d0, 0.78, -0.82, -6.27, 0.3); b.g(bar(0.1, 0.1, 0.24), 0xffc870, 1.36, 0.25, -5.35);   // landing lamps
    for (const z of [-1.5, 1.5]) { b.a(bar(0.3, 0.75, 0.3, 0.2), GUN, 1.55, -1.1, z); b.a(cyl(0.42, 0.34), HAZ, 1.55, -1.45, z, 0, 0, UP); b.a(cyl(0.26, 0.44), STL, 1.55, -1.45, z, 0, 0, UP); }   // winches
  });
  b.a(bar(0.35, 0.3, 3.6, 0.2), GUN, 0, -1.25, 0); for (const z of [-1.5, 1.5]) b.a(bar(3.4, 0.26, 0.4, 0.2), HAZ, 0, -1.2, z);
}
function duct(b) {   // an open ducted engine: from above you look straight down on the fan and the fire under it
  b.a(lathe([[1.34, -0.95], [1.62, -0.62], [1.76, -0.1], [1.74, 0.45, 1], [1.6, 0.74, 1], [1.42, 0.74, 1], [1.3, 0.5, 2], [1.24, -0.2, 2], [1.24, -0.95]], 22, 30), OCH); b.a(lathe([[1.78, -0.2], [1.85, -0.12], [1.85, 0.12], [1.77, 0.2]], 22), BLK);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832 + 0.2; b.a(bar(0.36, 0.5, 0.12, 0.25), i % 4 ? SAND : HAZ, sin(a) * 1.82, 0.02, cos(a) * 1.82, ...spin(a)); b.a(cyl(0.05, 0.08, 6, 0.02), BLK, sin(a + 0.39) * 1.5, 0.78, cos(a + 0.39) * 1.5); }
  for (let i = 0; i < 3; i++) { const a = i / 3 * 6.2832 + 0.5; b.a(bar(0.12, 0.16, 1.0, 0.2), STL, sin(a) * 0.82, 0.46, cos(a) * 0.82, ...spin(a)); }
  b.a(lathe([[0, 0.74], [0.14, 0.68], [0.28, 0.42, 1], [0.3, 0.3], [0.3, -0.7], [0.16, -1.15], [0, -1.2]], 12), BRS); b.g(lathe([[0.3, -0.62], [0.75, -0.6]], 20), 0xffb45a); b.g(lathe([[0.75, -0.6], [1.24, -0.62]], 20), 0xd2480e);
  b.a(bar(0.7, 0.5, 0.8, 0.2), GUN, -1.86, 0.1, 0); b.a(tube([[-1.5, 0.75, 0.4, 0.06], [-1.95, 0.72, 0.3, 0.06], [-2.2, 0.4, 0.2, 0.06]], 5), BRS);
}
const fan = (b) => { for (let i = 0; i < 11; i++) { const a = i / 11 * 6.2832; b.a(plate([[-0.1, 0.27], [0.1, 0.27], [0.2, 1.2], [-0.2, 1.2]], 0.05, 0.015), i ? STL : HAZ, 0, 0.12, 0, ...spin(a, UP - 0.0, 0)); } };
const claw = (b) => { b.a(cyl(0.34, 0.36, 10), HAZ, 0, 0.1, 0); b.a(cyl(0.2, 0.7, 8), STL, 0, 0.3, 0); for (let i = 0; i < 3; i++) { const a = i / 3 * 6.2832; b.a(tube([[sin(a) * 0.2, 0, cos(a) * 0.2, 0.12], [sin(a) * 0.55, -0.25, cos(a) * 0.55, 0.12], [sin(a) * 0.5, -0.65, cos(a) * 0.5, 0.09], [sin(a) * 0.22, -0.85, cos(a) * 0.22, 0.04]], 5), BLK); } };
const GEO = {}; const baked = (k, f) => { if (!GEO[k]) { const b = new Baker(); f(b); GEO[k] = b.finish(); } return GEO[k]; };   // kept for the next flight

const PLUME = { v: 'uniform float uT; varying vec3 vP; varying float vF; void main(){ vP = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vF = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }',
  f: 'uniform float uT, uK; varying vec3 vP; varying float vF; void main(){ float y = -vP.y, d = 0.72 + 0.28 * sin(y * 22.0 - uT * 40.0), n = 0.8 + 0.2 * sin(vP.x * 9.0 + uT * 31.0) * sin(vP.z * 11.0 - uT * 27.0); vec3 c = mix(vec3(1.0, 0.86, 0.6), vec3(1.0, 0.32, 0.05), smoothstep(0.0, 0.55, y)); gl_FragColor = vec4(c * d * n * uK * vF * pow(1.0 - y, 1.6) * 1.5, 1.0); }' };
const BEAM = 'uniform float uK; varying vec3 vP; varying float vF; void main(){ gl_FragColor = vec4(vec3(1.0, 0.85, 0.62) * uK * vF * vF * (1.0 + vP.y * 0.75), 1.0); }';
const SHADE = { v: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', f: 'uniform float uK, uS; varying vec2 vP; float b(vec2 p, vec2 h){ vec2 q = abs(p) - h; return smoothstep(uS, -uS, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0)); } void main(){ vec2 p = vP; float a = b(p, vec2(0.14, 0.62)); a = max(a, b(vec2(abs(p.x), p.y) - vec2(0.3, -0.31), vec2(0.18, 0.05))); a = max(a, b(vec2(abs(p.x), p.y) - vec2(0.3, 0.34), vec2(0.18, 0.05))); a = max(a, smoothstep(0.16 + uS, 0.16 - uS, length(vec2(abs(p.x) - 0.47, p.y + 0.32)))); a = max(a, smoothstep(0.16 + uS, 0.16 - uS, length(vec2(abs(p.x) - 0.47, p.y - 0.355)))); gl_FragColor = vec4(0.0, 0.0, 0.0, a * uK); }' };
const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };

export class Lifter {
  constructor(scene, x, z) {
    this.x = x; this.z = z; this.t = 0; this.st = 0; this.y = 0; this.scene = scene; const g = this.g = new THREE.Group(); scene.add(g);
    this.body = patchArmorMat(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, map: getTex('steel') })); this.lit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const put = (k, f, to) => { const r = baked(k, f), o = new THREE.Group(); if (r.armor) o.add(new THREE.Mesh(r.armor, this.body)); if (r.lit) o.add(new THREE.Mesh(r.lit, this.lit)); to.add(o); return o; };
    put('hull', hull, g); this.mats = [this.body, this.lit]; this.geoms = []; const sm = (o) => { const m = new THREE.ShaderMaterial(o); this.mats.push(m); return m; }, G = (q) => { this.geoms.push(q); return q; };
    this.fire = sm({ ...add, uniforms: { uT: { value: 0 }, uK: { value: 1 } }, vertexShader: PLUME.v, fragmentShader: PLUME.f }); const fg = G(new THREE.CylinderGeometry(1.15, 0.5, 1, 18, 6, true).translate(0, -0.5, 0));
    this.eng = []; for (const s of [-1, 1]) for (const [ex, ez] of ENG) { const e = new THREE.Group(); e.position.set(s * ex, 0.3, ez); if (s < 0) e.rotation.y = PI; const tilt = new THREE.Group(); e.add(tilt); put('duct', duct, tilt); const f = put('fan', fan, tilt), p = new THREE.Mesh(fg, this.fire); p.position.y = -0.85; tilt.add(p); g.add(e); this.eng.push({ tilt, f, p, s, d: s * (ez > 0 ? 1 : -1) }); }
    this.cone = new THREE.Mesh(G(new THREE.CylinderGeometry(0.5, 4.4, 1, 24, 1, true).translate(0, -0.5, 0)), sm({ ...add, uniforms: { uK: { value: 0 } }, vertexShader: PLUME.v.replace('uniform float uT;', ''), fragmentShader: BEAM })); this.cone.position.y = -1.3; g.add(this.cone);   // work light on the mech
    const kg = G(new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, true).translate(0, -0.5, 0)), wire = new THREE.MeshLambertMaterial({ color: 0x2a2620 }); this.mats.push(wire);
    this.cables = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => { const c = new THREE.Mesh(kg, wire), k = put('claw', claw, g); c.position.set(a * 1.55, -1.45, b * 1.5); k.position.set(a * 1.55, -1.9, b * 1.5); g.add(c); return { c, k, a, b }; });
    const nav = (x0, y0, z0, c) => { const m = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }); this.mats.push(m); const q = new THREE.Mesh(this.ball || (this.ball = G(new THREE.SphereGeometry(0.34, 8, 6))), m); q.position.set(x0, y0, z0); g.add(q); return m; };
    this.nav = [nav(7.1, 0.4, -3.5, 0x30ff70), nav(-7.1, 0.4, -3.5, 0xff3020), nav(0, 1.75, 5.2, 0xffffff)];
    this.sh = new THREE.Mesh(G(new THREE.PlaneGeometry(2, 2).rotateX(-UP)), sm({ transparent: true, depthWrite: false, uniforms: { uK: { value: 0 }, uS: { value: 0.1 } }, vertexShader: SHADE.v, fragmentShader: SHADE.f })); this.sh.renderOrder = 1; this.sh.position.y = 0.09; scene.add(this.sh);
    g.scale.setScalar(0.9); this.v = 0; g.position.set(x + 34, 60, z - 90); sfx('flyin', 1);
  }
  leave() { if (this.st < 2) { this.st = 3; this.lt = 0; this.p0 = this.g.position.clone(); sfx('liftoff', 0.7); } }
  // k: 0..1 through the count-down, from first sight to lift-off
  update(dt, k, P, combat, top) {
    this.t += dt; const g = this.g, T = this.t, hov = 12.5 + sin(T * 2.1) * 0.18, W = clamp(T / 2.7, 0, 1), e = 1 - pow(1 - W, 3); let near = e, drop = 0, thrust = 0.8, fwd = 0;
    if (this.st === 0) {   // comes in nose first, swings round over the pad and settles
      const q = ease(clamp((W - 0.22) / 0.78, 0, 1)), turn = sin(q * PI); g.position.set(this.x + 34 * (1 - e) + sin(T * 1.3) * 0.14, hov + 46 * (1 - e) * (1 - e * 0.4), this.z - 90 * (1 - e) + sin(T * 1.7) * 0.12); g.rotation.set(0.24 * (1 - e) - 0.16 * turn + sin(T * 1.9) * 0.008, 2.78 * (1 - q), -0.4 * turn * (1 - q * 0.5) + sin(T * 1.5) * 0.012, 'YXZ');
      fwd = (1 - e) * 0.7; thrust = 0.7 + 0.5 * turn; drop = ease(clamp((k - 0.36) / 0.24, 0, 1));
      if (k >= 0.6 && !this.held) { this.held = true; sfx('clamp', 1.2); combat.shakeAmt = max(combat.shakeAmt, 0.7); for (const c of this.cables) { combat.sparks(this.x + c.a * 1.4, top, this.z + c.b * 1.4, 0xffc060, 12, 9, 0.55, 0.4); combat.smoke(this.x + c.a * 1.4, top, this.z + c.b * 1.4, 1, 1.1, 0.7, 0x8a7a66, 1, 0.4); } }
      const l = clamp((k - 0.66) / 0.34, 0, 1); this.y = ease(l) * 2.4; thrust += l * 0.5; g.position.y += this.y; if (P && this.held) P.lift = this.y; if (k >= 1) this.st = 2, this.lt = 0;
    } else if (this.st === 2) { this.lt += dt; drop = 1; const u = this.lt; this.y = 2.4 + 5 * u + 15 * u * u; g.position.set(this.x, hov + this.y, this.z - 5 * u * u); if (P) { P.lift = this.y; P.liftZ = -5 * u * u; } g.rotation.set(-0.09 * u, 0, 0.02 * sin(u * 9)); thrust = 1.8; fwd = u * 0.4; }
    else { this.lt += dt; const u = this.lt; near = max(0, 1 - u); g.position.set(this.p0.x + 10 * u * u, this.p0.y + 26 * u * u, this.p0.z - 46 * u * u); g.rotation.x = -0.2 * min(1, u); g.rotation.z = -0.25 * min(1, u); thrust = 1.7; fwd = u; if (P && P.lift) P.lift = max(0, P.lift - dt * 9); if (u > 1.6) return false; }
    const len = max(0.2, (hov - 1.3 - top) / 0.9) * drop + 0.2; for (const c of this.cables) { const sw = this.held ? 0 : (1 - W + 0.15) * 0.12 * drop; c.c.scale.y = len; c.c.rotation.set(sin(T * 3 + c.a) * sw, 0, cos(T * 2.6 + c.b) * sw); c.k.position.set(c.a * 1.55 + sin(c.c.rotation.z) * len, -1.45 - len, c.b * 1.5 - sin(c.c.rotation.x) * len); }
    this.fire.uniforms.uT.value = T; this.fire.uniforms.uK.value = 0.75 + 0.3 * thrust;
    for (const o of this.eng) { o.f.rotation.y += dt * (17 + thrust * 4) * o.d; const w = clamp(fwd, 0, 1) * 0.55 * (this.st === 0 ? 1 : 1); o.tilt.rotation.x = -w * o.s + sin(T * 2.3 + o.d) * 0.02; const q = rr(0.9, 1.08); o.p.scale.set(q, (2 + 1.7 * thrust) * rr(0.9, 1.1), q); }
    const bl = (T * 1.1) % 1; this.nav[0].opacity = this.nav[1].opacity = 0.75; this.nav[2].opacity = bl < 0.07 || (bl > 0.16 && bl < 0.23) ? 1 : 0;
    this.cone.material.uniforms.uK.value = 0.3 * near * drop * (this.st === 2 ? max(0, 1 - this.lt * 1.4) : 1); this.cone.scale.set(1, (g.position.y - 1.2) / 0.9, 1);
    { const h = g.position.y, s = this.sh, f = clamp(1.5 - h / 36, 0, 1); s.visible = f > 0; s.position.x = g.position.x + h * 0.2; s.position.z = g.position.z + h * 0.16; s.rotation.y = g.rotation.y; s.scale.setScalar(9.6 + h * 0.06); s.material.uniforms.uK.value = 0.6 * f; s.material.uniforms.uS.value = clamp(h * 0.006, 0.03, 0.3); }
    if (this.st !== 3 && near > 0.35 && g.position.y < 34) {   // four columns of air hit the ground and roll outward
      const f = near * clamp(1.6 - g.position.y / 26, 0, 1), sy = sin(g.rotation.y), cy = cos(g.rotation.y); for (let i = 0; i < 4; i++) if (random() < f * dt * 34) { const s = i & 1 ? 1 : -1, ez = i & 2 ? 3.5 : -3.2, lx = s * 4.6, x0 = g.position.x + lx * cy + ez * sy, z0 = g.position.z - lx * sy + ez * cy, a = Math.atan2(x0 - this.x, z0 - this.z) + rr(-0.9, 0.9), v = rr(12, 22); combat.smokeParts.emit(x0 + rr(-1, 1), 0.4, z0 + rr(-1, 1), sin(a) * v, rr(0.4, 1.8), cos(a) * v, rr(0.7, 1.2), 1.4, rr(4, 6), 0xa89272, 0.36 * f, 0, 1.6); if (random() < 0.3) combat.addParts.emit(x0, 0.4, z0, sin(a) * v * 1.2, rr(1, 4), cos(a) * v * 1.2, 0.5, 0.22, 0.08, 0xd8b078, 0.7, 10, 1); }
      combat.shakeAmt = max(combat.shakeAmt, 0.13 * f + (this.st === 2 ? 0.35 : 0)); }
    return !(this.st === 2 && this.lt > 2.4);
  }
  dispose() { this.scene.remove(this.g); this.scene.remove(this.sh); for (const m of this.mats) m.dispose(); for (const g of this.geoms) g.dispose(); }
}
