// VFX building blocks: shader particles (fire, lit smoke, streaking sparks), shock rings, the weapon cone, contact shadows, scorch marks.
import * as THREE from 'three';

const NOISE = `float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const OUT = '\n#include <colorspace_fragment>\n';

// ---------------------------------------------------------------- particles
const PV = `attribute vec4 aColor; attribute float aSize; attribute vec3 aVel; attribute vec2 aFx; varying vec4 vC; varying vec4 vD; varying vec2 vF; uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0); float px = aSize * uScale / max(0.1, -mv.z);
  vec2 sv = (modelViewMatrix * vec4(aVel, 0.0)).xy; float sp = length(sv);
  float st = aSize < 0.75 ? clamp(sp * 0.16, 0.0, 3.2) : 0.0;                       // small + fast = streak
  vC = vec4(pow(aColor.rgb, vec3(2.2)), aColor.a); vD = vec4(sp > 0.01 ? sv / sp : vec2(1.0, 0.0), 1.0 + st, step(1.05, aSize)); vF = aFx;
  gl_PointSize = min(px * (1.0 + st), uScale * 0.45); gl_Position = projectionMatrix * mv; }`;
const PF_ADD = `varying vec4 vC; varying vec4 vD; varying vec2 vF; ${NOISE}
void main(){
  vec2 p = (gl_PointCoord - 0.5) * 2.0; p.y = -p.y;
  if (vD.w < 0.5) {                                                                  // spark / mote: capsule along travel
    vec2 q = vec2(dot(p, vD.xy), dot(p, vec2(-vD.y, vD.x))) * vD.z; q.x = max(0.0, abs(q.x) - (vD.z - 1.0));
    float d = length(q); if (d > 1.0) discard; float a = 1.0 - d; a = a * a * (3.0 - 2.0 * a);
    gl_FragColor = vec4(vC.rgb * (1.4 + 2.2 * a * a) + vec3(0.9, 0.7, 0.45) * a * a * a * vC.a, vC.a * a);
  } else {                                                                           // fireball: noise-eaten ball, white core -> colour -> embers
    float d = length(p); if (d > 1.0) discard;
    float n = vn(p * 2.6 + vF.x * 37.0) * 0.6 + vn(p * 5.7 - vF.x * 19.0 + vF.y * 1.6) * 0.4;
    float body = 1.0 - d; float a = smoothstep(0.0, 0.42, body - (n - 0.22) * (0.25 + 0.75 * vF.y));
    float hot = clamp(body * 1.7 - vF.y * 1.1 + (n - 0.5) * 0.5, 0.0, 1.0);
    vec3 c = vC.rgb * (0.7 + 1.6 * hot) + vec3(1.0, 0.72, 0.38) * hot * hot * 1.5;
    gl_FragColor = vec4(c, vC.a * a);
  }${OUT}}`;
const PF_SMK = `varying vec4 vC; varying vec4 vD; varying vec2 vF; ${NOISE}
void main(){
  vec2 p = (gl_PointCoord - 0.5) * 2.0; p.y = -p.y; float d = length(p); if (d > 1.0) discard;
  float n = vn(p * 1.9 + vF.x * 41.0 + vF.y * 0.5) * 0.65 + vn(p * 4.3 + vF.x * 23.0) * 0.35;
  float a = smoothstep(0.0, 0.5, (1.0 - d) - (n - 0.25) * (0.35 + 0.6 * vF.y));
  float lit = clamp(0.62 + p.y * 0.42 - p.x * 0.2 + (n - 0.5) * 0.9, 0.18, 1.35);    // lit from upper left
  float glow = (1.0 - smoothstep(0.0, 0.3, vF.y)) * smoothstep(0.55, 0.0, d) * step(0.5, vD.w);
  gl_FragColor = vec4(vC.rgb * lit * vec3(1.12, 1.0, 0.86) + vec3(1.0, 0.34, 0.08) * glow * 0.4, vC.a * a);${OUT}}`;

export class Particles {
  constructor(parent, cap, additive, uniforms) {
    this.cap = cap; this.n = 0; this.seed = 0;
    const F = (k) => new Float32Array(cap * k);
    this.pos = F(3); this.col = F(4); this.siz = F(1); this.vel = F(3); this.fx = F(2);
    this.life = F(1); this.max = F(1); this.s0 = F(1); this.s1 = F(1); this.ca = F(1); this.grav = F(1); this.drag = F(1);
    this.geo = new THREE.BufferGeometry();
    const at = (n, a, k) => this.geo.setAttribute(n, new THREE.BufferAttribute(a, k).setUsage(THREE.DynamicDrawUsage));
    at('position', this.pos, 3); at('aColor', this.col, 4); at('aSize', this.siz, 1); at('aVel', this.vel, 3); at('aFx', this.fx, 2);
    this.geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({ uniforms, vertexShader: PV, fragmentShader: additive ? PF_ADD : PF_SMK, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(this.geo, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 6 : 5;
    parent.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, color, alpha = 1, grav = 0, drag = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++, a = i * 3, b = i * 4;
    this.pos[a] = x; this.pos[a + 1] = y; this.pos[a + 2] = z; this.vel[a] = vx; this.vel[a + 1] = vy; this.vel[a + 2] = vz;
    this.life[i] = this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1; this.ca[i] = alpha; this.grav[i] = grav; this.drag[i] = drag;
    this.col[b] = ((color >> 16) & 255) / 255; this.col[b + 1] = ((color >> 8) & 255) / 255; this.col[b + 2] = (color & 255) / 255; this.col[b + 3] = 0; this.siz[i] = s0;
    this.seed = (this.seed + 0.618034) % 1; this.fx[i * 2] = this.seed; this.fx[i * 2 + 1] = 0;
  }
  _move(i, l) {
    for (const [arr, k] of this._arrs || (this._arrs = [[this.pos, 3], [this.vel, 3], [this.col, 4], [this.fx, 2], [this.siz, 1], [this.life, 1], [this.max, 1], [this.s0, 1], [this.s1, 1], [this.ca, 1], [this.grav, 1], [this.drag, 1]])) for (let j = 0; j < k; j++) arr[i * k + j] = arr[l * k + j];
  }
  update(dt) {
    let i = 0; const { pos, vel, life } = this;
    while (i < this.n) {
      life[i] -= dt;
      if (life[i] <= 0) { const l = --this.n; if (i !== l) this._move(i, l); continue; }
      const a = i * 3, dr = 1 - Math.min(1, this.drag[i] * dt), k = 1 - life[i] / this.max[i];
      vel[a] *= dr; vel[a + 2] *= dr; vel[a + 1] = vel[a + 1] * dr - this.grav[i] * dt;
      pos[a] += vel[a] * dt; pos[a + 1] += vel[a + 1] * dt; pos[a + 2] += vel[a + 2] * dt;
      if (this.grav[i] > 5 && pos[a + 1] < 0.12 && vel[a + 1] < 0) { pos[a + 1] = 0.12; vel[a + 1] *= -0.38; vel[a] *= 0.7; vel[a + 2] *= 0.7; }   // sparks skitter off the floor
      this.siz[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k; this.fx[i * 2 + 1] = k;
      this.col[i * 4 + 3] = this.ca[i] * (1 - k) * (k < 0.08 ? k / 0.08 : 1);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    if (this.n || this._had) for (const n of ['position', 'aColor', 'aSize', 'aVel', 'aFx']) { const at = this.geo.attributes[n]; at.clearUpdateRanges(); at.addUpdateRange(0, this.n * at.itemSize); at.needsUpdate = true; }
    this._had = this.n > 0;
  }
  dispose(parent) { parent.remove(this.points); this.geo.dispose(); this.mat.dispose(); }
}

// ---------------------------------------------------------------- shock ring (drop-in for a MeshBasicMaterial: .color / .opacity)
export const RING_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
export function ringMat() {
  const col = new THREE.Color(0xffffff), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform vec3 uC; uniform float uA; ${NOISE}
      void main(){ float r = length(vP); if (r > 1.0) discard; float an = atan(vP.y, vP.x);
        float n = vn(vec2(cos(an), sin(an)) * 5.0 + uA * 2.0);
        float lead = smoothstep(0.86, 0.965, r) * (1.0 - smoothstep(0.965, 1.0, r)), wake = smoothstep(0.35 + n * 0.3, 0.97, r) * (1.0 - smoothstep(0.95, 1.0, r));
        gl_FragColor = vec4(uC * (lead * 2.4 + wake * 0.6 * n), uA * min(1.0, lead + wake * 0.7));${OUT}}` });
  m.color = col; m.uniforms = { uC: { value: col }, uA: { get value() { return m.opacity; } } };
  return m;
}

// ---------------------------------------------------------------- weapon cone: faint wash, crisp arc edges, range ticks. uAcc: 0 = wild, 1 = on target
export function coneMat(deg, on, off) {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uH: { value: deg * Math.PI / 360 }, uAcc: { value: 0.5 }, uR: { value: 30 }, uOn: { value: new THREE.Color(on) }, uOff: { value: new THREE.Color(off) }, uT: { value: 0 }, uFire: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform float uH, uAcc, uR, uT, uFire; uniform vec3 uOn, uOff;
      void main(){ float r = length(vP), a = abs(atan(vP.x, vP.y)); float m = r * uR, side = (uH - a) * m;
        float edge = smoothstep(0.0, 0.1, side) * (1.0 - smoothstep(0.14, 0.34, side)) * smoothstep(0.07, 0.2, r) * (1.0 - smoothstep(0.72, 1.0, r));
        float dash = step(0.35, fract(a * 26.0)); float arc = (smoothstep(uR - 0.55, uR - 0.35, m) - smoothstep(uR - 0.15, uR, m)) * dash;
        float tick = (1.0 - smoothstep(0.03, 0.12, abs(fract(m / 10.0 + 0.5) - 0.5) * 10.0)) * step(uH - 0.05, a) * step(5.0, m);
        float wash = 0.045 * (1.0 - r) * (1.0 + uFire) + 0.02 * smoothstep(0.75, 1.0, r);
        gl_FragColor = vec4(mix(uOff, uOn, uAcc) * (0.55 + 0.45 * uAcc), clamp(edge * 0.55 + arc * 0.42 + tick * 0.5 + wash, 0.0, 1.0));${OUT}}` });
}

// ---------------------------------------------------------------- contact shadows (one instanced draw for every unit)
export class BlobShadows {
  constructor(parent, cap = 72) {
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vP; void main(){ float d = 1.0 - length(vP); if (d < 0.0) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.72 * d * d * (3.0 - 2.0 * d)); }' });
    this.m = new THREE.InstancedMesh(RING_GEO, mat, cap); this.m.frustumCulled = false; this.m.renderOrder = 1; this.m.count = 0; this.cap = cap; this.n = 0; this.o = new THREE.Object3D(); parent.add(this.m);
  }
  begin() { this.n = 0; }
  // light comes from the upper left, so the blob is pushed and stretched to the lower right
  add(x, z, r, h = 0) { if (this.n >= this.cap) return; const o = this.o; o.position.set(x + 0.25 * r + h * 0.35, 0.075, z + 0.18 * r + h * 0.3); o.rotation.y = -0.6; o.scale.set(r * 1.5, 1, r * 1.25); o.updateMatrix(); this.m.setMatrixAt(this.n++, o.matrix); }
  end() { this.m.count = this.n; this.m.instanceMatrix.needsUpdate = true; }
  dispose() { this.m.material.dispose(); this.m.dispose(); }
}

// ---------------------------------------------------------------- scorch marks: ragged burns whose rim keeps glowing for a few seconds
export class Scorch {
  constructor(parent, cap = 40) {
    const g = new THREE.InstancedBufferGeometry(); g.index = RING_GEO.index; g.setAttribute('position', RING_GEO.attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aI', this.a); g.setAttribute('aB', this.b); g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: 'attribute vec4 aI; attribute float aB; uniform float uT; varying vec2 vP; varying float vS, vA; void main(){ vP = position.xz; vS = aI.w; vA = uT - aB; gl_Position = projectionMatrix * modelViewMatrix * vec4(aI.x + position.x * aI.z, 0.06, aI.y + position.z * aI.z, 1.0); }',
      fragmentShader: `varying vec2 vP; varying float vS, vA; ${NOISE}
        void main(){ float r = length(vP); if (r > 1.0) discard; float n = vn(vP * 3.1 + vS * 57.0) * 0.6 + vn(vP * 8.3 + vS * 31.0) * 0.4;
          float b = smoothstep(0.02, 0.5, 1.0 - r - (n - 0.2) * 0.75), rim = b * (1.0 - b) * 4.0, hot = exp(-vA * 0.9) * smoothstep(0.35, 0.75, n) * rim;
          float a = b * 0.7 * (1.0 - smoothstep(24.0, 32.0, vA));
          gl_FragColor = vec4(vec3(0.006, 0.004, 0.003) * (1.0 - hot) + vec3(3.2, 0.7, 0.08) * hot, max(a, hot * 0.9));${OUT}}` });
    this.m = new THREE.Mesh(g, this.mat); this.m.frustumCulled = false; this.m.renderOrder = 1; this.cap = cap; this.i = 0; this.g = g; parent.add(this.m);
  }
  add(x, z, r, t) { const i = this.i++ % this.cap; this.a.setXYZW(i, x, z, r, Math.random()); this.b.setX(i, t); this.a.needsUpdate = this.b.needsUpdate = true; this.g.instanceCount = Math.min(this.cap, this.i); }
  update(t) { this.mat.uniforms.uT.value = t; }
  dispose() { this.g.dispose(); this.mat.dispose(); }
}
