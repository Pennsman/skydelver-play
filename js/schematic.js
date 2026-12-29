// The old survey of the place you are walking into: a glowing plan drawn over the dark. It is roughly right. Rooms can be missing, the wrong
// shape or a few metres off, and a few were never there. Where you have really been, the plan gives way to what you found.
import * as THREE from 'three';
import { makeRng } from './data.js';

const { sin, cos, PI, hypot, max, min, abs } = Math;
function shape(k, cx, cz, w, d, r) {
  const a = w / 2, b = d / 2;
  if (k === 'cut') { const c = min(a, b) * (0.3 + r() * 0.3); return [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]].map(p => [cx + p[0], cz + p[1]]); }
  if (k === 'round') return Array.from({ length: 14 }, (_, i) => [cx + cos(i / 14 * PI * 2) * a, cz + sin(i / 14 * PI * 2) * b]);
  if (k === 'ell') { const sx = r() < 0.5 ? 1 : -1, sz = r() < 0.5 ? 1 : -1, u = a * (0.1 + r() * 0.4), v = b * (0.1 + r() * 0.4); return [[-a, -b], [a, -b], [a, v], [u, v], [u, b], [-a, b]].map(p => [cx + p[0] * sx, cz + p[1] * sz]); }
  return [[-a, -b], [a, -b], [a, b], [-a, b]].map(p => [cx + p[0], cz + p[1]]);
}
// pure data, no drawing: parts = [{ pts, closed, gold, rooms: [ids] , fake }]
export function survey(rooms, links, seed) {
  const r = makeRng((seed ^ 0x7a11c3) >>> 0), parts = [], at = new Map(), gone = new Set(), kinds = ['box', 'box', 'cut', 'cut', 'round', 'ell'];
  for (const q of rooms) if (q.type !== 'start' && q.type !== 'exit' && q.type !== 'boss' && rooms.length > 5 && r() < 0.15) gone.add(q.id);
  const room = (cx, cz, w, d, o) => { const p = Object.assign({ pts: shape(kinds[(r() * kinds.length) | 0], cx, cz, w, d, r), closed: true, cx, cz, f: 1 }, o); parts.push(p); return p; };
  for (const q of rooms) if (!gone.has(q.id)) at.set(q.id, room(q.cx + (r() - 0.5) * 9, q.cz + (r() - 0.5) * 9, q.w * (0.8 + r() * 0.36), q.d * (0.8 + r() * 0.36), { rooms: [q.id], gold: q.type === 'exit' }));
  const hall = (a, b, w, o) => { const dx = b[0] - a[0], dz = b[1] - a[1], l = hypot(dx, dz) || 1, nx = -dz / l * w / 2, nz = dx / l * w / 2; for (const s of [-1, 1]) parts.push(Object.assign({ pts: [[a[0] + nx * s, a[1] + nz * s], [b[0] + nx * s, b[1] + nz * s]], closed: false, f: 1 }, o)); };
  for (const l of links) { if (gone.has(l.a.id) || gone.has(l.b.id) || r() < 0.08) continue; const j = () => (r() - 0.5) * 5; hall([l.pa.x + j(), l.pa.z + j()], [l.pb.x + j(), l.pb.z + j()], min(9, l.w || 7), { rooms: [l.a.id, l.b.id] }); }
  // rooms that were planned but never dug
  for (let n = Math.round(rooms.length / 8), t = 0; n > 0 && t < 60; t++) {
    const q = rooms[(r() * rooms.length) | 0]; if (gone.has(q.id) || q.type === 'start') continue; const s = r() < 0.5 ? 1 : -1, side = r() < 0.5, w = 26 + r() * 22, d = 26 + r() * 22, gap = 9 + r() * 8, x = side ? q.cx + s * (q.w / 2 + gap + w / 2) : q.cx + (r() - 0.5) * 10, z = side ? q.cz + (r() - 0.5) * 10 : q.cz + s * (q.d / 2 + gap + d / 2);
    if (rooms.some(o => abs(o.cx - x) < (o.w + w) / 2 + 3 && abs(o.cz - z) < (o.d + d) / 2 + 3)) continue;
    room(x, z, w, d, { rooms: [q.id], fake: true }); hall(side ? [q.cx + s * q.w / 2, z] : [x, q.cz + s * q.d / 2], side ? [x - s * w / 2, z] : [x, z - s * d / 2], 7, { rooms: [q.id], fake: true }); n--;
  }
  return { parts, missing: gone.size, at: (id) => at.get(id) || null };
}

const VS = `attribute vec3 aK; attribute float aF; varying vec3 vK; varying float vF; varying vec2 vP; void main(){ vK = aK; vF = aF; vP = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
const FS = `varying vec3 vK; varying float vF; varying vec2 vP; uniform sampler2D uSeen; uniform vec4 uSeenO; uniform float uTime; uniform vec3 uPlayer;
void main(){
  float m = 1.0 - smoothstep(0.05, 0.6, texture2D(uSeen, (vP - uSeenO.xy) * uSeenO.z).r), d = distance(vP, uPlayer.xz);
  float a = 0.0;
  if (vK.y > 0.5) { vec2 g = abs(fract(vP / 6.0) - 0.5); a = 0.045 + 0.10 * smoothstep(0.47, 0.5, max(g.x, g.y)); }   // floor plan: faint grid
  else a = 0.62 * smoothstep(1.0, 0.35, abs(vK.x));
  float w = fract(uTime * 0.22) * 150.0; a *= 0.7 + 0.9 * exp(-pow((d - w) / 7.0, 2.0)) * (1.0 - w / 150.0);     // a slow ping runs out over the plan
  a *= 0.9 + 0.1 * sin(vP.y * 5.0 - uTime * 9.0); a *= mix(1.0, 0.4, smoothstep(30.0, 120.0, d));
  a *= m * (vF < 0.99 ? vF * step(0.35, fract(sin(floor(uTime * 24.0) * 12.9 + floor(vP.y * 0.4) * 7.7) * 437.5) + vF * 0.4) : 1.0);        // a wrong part tears apart as it goes
  gl_FragColor = vec4(mix(vec3(0.16, 0.62, 0.86), vec3(1.0, 0.66, 0.2), vK.z) * a, 1.0);
}`;
export class Schematic {
  constructor(rooms, links, seed, uniforms) {
    this.plan = survey(rooms, links, seed); this.rooms = rooms; const P = [], K = [], I = [], y = 0.3; this.rev = 0;
    const v = (x, z, e, fill, gold) => { P.push(x, y, z); K.push(e, fill, gold); return P.length / 3 - 1; };
    for (const p of this.plan.parts) {
      p.v0 = P.length / 3; const L = p.pts, g = p.gold ? 1 : 0, n = L.length, hw = 0.42;
      for (let i = 0; i < (p.closed ? n : n - 1); i++) { const a = L[i], b = L[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l * hw, uz = (b[1] - a[1]) / l * hw; const q = [v(a[0] - ux - uz, a[1] - uz + ux, 1, 0, g), v(a[0] - ux + uz, a[1] - uz - ux, -1, 0, g), v(b[0] + ux + uz, b[1] + uz - ux, -1, 0, g), v(b[0] + ux - uz, b[1] + uz + ux, 1, 0, g)]; I.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
      if (p.closed) { const T = THREE.ShapeUtils.triangulateShape(L.map(q => new THREE.Vector2(q[0], q[1])), []), b = P.length / 3; for (const q of L) v(q[0], q[1], 0, 1, g); for (const t of T) I.push(b + t[0], b + t[1], b + t[2]); }
      p.v1 = P.length / 3;
    }
    const G = this.geo = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); G.setAttribute('aK', new THREE.Float32BufferAttribute(K, 3)); this.fade = new THREE.Float32BufferAttribute(new Float32Array(P.length / 3).fill(1), 1); G.setAttribute('aF', this.fade); G.setIndex(I);
    // drawn right after the level and before anything that moves on it: opaque queue, added on top, no depth
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.Mesh(G, this.mat); this.mesh.renderOrder = -1; this.mesh.frustumCulled = false; this.t = 0;
  }
  // parts dissolve once the rooms they belong to are known; a room that never was lasts until you have looked for it
  update(dt, here) {
    let ch = false; for (const p of this.plan.parts) { if (p.f <= 0) continue;
      if (!p.go) { if (p.rooms.every(i => this.rooms[i].explored) && (!p.fake || here === p.rooms[0])) { p.wait = (p.wait || 0) + dt; if (p.wait > (p.fake ? 7 : 2.5)) p.go = true; } continue; }
      p.f = max(0, p.f - dt * 0.8); this.fade.array.fill(p.f, p.v0, p.v1); ch = true; if (p.f <= 0) this.rev++; }
    if (ch) this.fade.needsUpdate = true;
  }
  hide() { for (const p of this.plan.parts) p.f = 0; this.mesh.visible = false; this.rev++; }
  dispose() { this.geo.dispose(); this.mat.dispose(); }
}
