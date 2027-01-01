// Frame pipeline: HDR scene target -> 4-step bloom pyramid -> one composite pass (shockwave bend, bloom, film curve, grade, vignette, grain).
// Replaces the old full-screen CSS filter / blend layers, which phones had to re-composite every frame.
// Quality: 2 high (MSAA, full pixels), 1 medium, 0 low (no post at all, plain render + the old CSS grade).
import * as THREE from 'three';
import { SHOCKS } from './levelfx.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const DOWN = `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uPx; uniform float uCut;
void main(){
  vec3 c = texture2D(tA, vUv + uPx * vec2(-1.0,-1.0)).rgb + texture2D(tA, vUv + uPx * vec2(1.0,-1.0)).rgb + texture2D(tA, vUv + uPx * vec2(-1.0,1.0)).rgb + texture2D(tA, vUv + uPx * vec2(1.0,1.0)).rgb;
  c *= 0.25; c = c.r + c.g + c.b < 1e5 ? max(c, vec3(0.0)) : vec3(0.0);   // a bad (NaN) pixel must not spread into a block
  if (uCut > 0.0) { c = min(c, vec3(6.0)); float m = max(c.r, max(c.g, c.b)); float s = clamp(m - uCut + 0.2, 0.0, 0.4); c *= max(m - uCut, s * s * 1.25) / max(m, 1e-4); }
  gl_FragColor = vec4(c, 1.0); }`;
const UP = `varying vec2 vUv; uniform sampler2D tA; uniform sampler2D tB; uniform vec2 uPx; uniform float uK;
void main(){
  vec3 c = texture2D(tA, vUv + uPx * vec2(-1.0,0.0)).rgb + texture2D(tA, vUv + uPx * vec2(1.0,0.0)).rgb + texture2D(tA, vUv + uPx * vec2(0.0,-1.0)).rgb + texture2D(tA, vUv + uPx * vec2(0.0,1.0)).rgb;
  gl_FragColor = vec4(texture2D(tB, vUv).rgb + c * 0.25 * uK, 1.0); }`;
const COMP = `varying vec2 vUv; uniform sampler2D tA; uniform sampler2D tB; uniform vec4 uSh[4]; uniform float uAsp, uTime, uHurt, uHeat, uBloom, uExp;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 uv = vUv;
  for (int i = 0; i < 4; i++) { if (uSh[i].w > 0.0) {
    vec2 d = (vUv - uSh[i].xy) * vec2(uAsp, 1.0); float l = length(d), w = 0.045 + uSh[i].z * 0.12;
    float b = 1.0 - min(1.0, abs(l - uSh[i].z) / w); uv -= d / max(l, 1e-3) * vec2(1.0 / uAsp, 1.0) * b * b * uSh[i].w; } }
  vec2 q = vUv - 0.5; float edge = dot(q, q);
  if (uHeat > 0.0) uv += vec2(sin(vUv.y * 46.0 + uTime * 7.0), cos(vUv.x * 38.0 + uTime * 6.0)) * 0.0022 * uHeat * smoothstep(0.08, 0.4, edge);
  vec3 c;
  if (uHurt > 0.01) { vec2 o = q * uHurt * 0.009; c = vec3(texture2D(tA, uv + o).r, texture2D(tA, uv).g, texture2D(tA, uv - o).b); }
  else c = texture2D(tA, uv).rgb;
  c = c.r + c.g + c.b < 1e5 ? max(c, vec3(0.0)) : vec3(0.0);
  c += texture2D(tB, uv).rgb * uBloom;
  c *= uExp * (1.0 - smoothstep(0.1, 0.62, edge) * 0.62);
  c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.06) * mix(vec3(0.90, 0.97, 1.12), vec3(1.06, 1.0, 0.91), smoothstep(0.0, 0.42, l));
  c = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
  c += (h(vUv * vec2(917.0, 613.0) + fract(uTime * 3.7)) - 0.5) * 0.035;
  gl_FragColor = vec4(c, 1.0); }`;

export class PostFX {
  constructor(renderer) {
    this.r = renderer; this.q = -1; this.w = this.h = 0; this.rt = null; this.mips = [];
    this.hurt = 0; this.heat = 0; this.exposure = 1.25;
    this.hdr = !!renderer.extensions.has('EXT_color_buffer_float') || !!renderer.extensions.has('EXT_color_buffer_half_float');
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mk = (fs, u) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
    this.down = mk(DOWN, { tA: { value: null }, uPx: { value: new THREE.Vector2() }, uCut: { value: 0 } });
    this.up = mk(UP, { tA: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0.8 } });
    this.comp = mk(COMP, { tA: { value: null }, tB: { value: null }, uSh: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uAsp: { value: 2 }, uTime: { value: 0 }, uHurt: { value: 0 }, uHeat: { value: 0 }, uBloom: { value: 0.85 }, uExp: { value: 1 } });
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3();
  }
  get on() { return this.q > 0 && this.hdr; }

  // size in device pixels; rebuilds targets only when something changed
  setup(q, w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (q === this.q && w === this.w && h === this.h) return;
    this.q = q; this.w = w; this.h = h; this._free(); if (!this.on) return;
    const opt = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.rt = new THREE.WebGLRenderTarget(w, h, Object.assign({ samples: q >= 2 ? 4 : 0 }, opt));
    let mw = w >> 2, mh = h >> 2;
    for (let i = 0; i < 4; i++) { const o = Object.assign({ depthBuffer: false }, opt); this.mips.push({ d: new THREE.WebGLRenderTarget(Math.max(2, mw), Math.max(2, mh), o), u: i < 3 ? new THREE.WebGLRenderTarget(Math.max(2, mw), Math.max(2, mh), o) : null }); mw >>= 1; mh >>= 1; }
  }
  _free() { if (this.rt) this.rt.dispose(); this.rt = null; for (const m of this.mips) { m.d.dispose(); if (m.u) m.u.dispose(); } this.mips.length = 0; }
  _pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }

  render(scene, camera, time) {
    const r = this.r;
    if (!this.on) { r.setRenderTarget(null); r.render(scene, camera); return; }
    r.setRenderTarget(this.rt); r.render(scene, camera);
    let src = this.rt;
    for (let i = 0; i < 4; i++) {
      const u = this.down.uniforms, k = i ? 0.75 : 1; u.tA.value = src.texture; u.uPx.value.set(k / src.width, k / src.height); u.uCut.value = i ? 0 : 0.62;
      this._pass(this.down, this.mips[i].d); src = this.mips[i].d;
    }
    for (let i = 2; i >= 0; i--) {
      const u = this.up.uniforms; u.tA.value = src.texture; u.tB.value = this.mips[i].d.texture; u.uPx.value.set(1 / src.width, 1 / src.height);
      this._pass(this.up, this.mips[i].u); src = this.mips[i].u;
    }
    const u = this.comp.uniforms; u.tA.value = this.rt.texture; u.tB.value = src.texture; u.uAsp.value = this.w / this.h; u.uTime.value = time % 100; u.uHurt.value = this.hurt; u.uHeat.value = this.heat; u.uExp.value = this.exposure;
    for (let i = 0; i < 4; i++) {
      const s = SHOCKS[i], o = u.uSh.value[i]; if (s.t >= s.life) { o.w = 0; continue; }
      const k = s.t / s.life, rad = s.r * (1 - (1 - k) * (1 - k)), a = this._v.set(s.x, 0, s.z).project(camera), b = this._v2.set(s.x + rad, 0, s.z).project(camera);
      o.set(a.x * 0.5 + 0.5, a.y * 0.5 + 0.5, Math.abs(b.x - a.x) * 0.5 * (this.w / this.h), s.str * (1 - k));
    }
    this._pass(this.comp, null);
  }
}

// Watches frame times. Steps quality down when a phone cannot hold ~45 fps for about 3 s, back up after 20 s of smooth running, and never
// returns to a level that failed this session. If even the lowest level is no faster, pixels were not the problem (battery saver, a slow
// browser pane), so the best picture comes back and stays. Each session starts one level above the last, so one bad moment is not forever.
export class AutoQuality {
  constructor(level, top, onChange) { this.top = top; this.cb = onChange; this.reset(Math.min(top, level + 1)); }
  reset(level) { this.level = this.first = level; this.cap = this.top; this.ms0 = 0; this.done = false; this.hitch = 0; this._win(0.8); this.bad = this.good = 0; }
  _win(skip) { this.n = this.slow = this.el = 0; if (skip) this.skip = skip; }
  _to(l) { this.level = l; this.bad = this.good = 0; this._win(0.7); this.cb(l); }
  frame(rawDt) {
    if (this.done) return;
    if (rawDt > 0.25 && ++this.hitch < 4) { this._win(0.4); return; }   // tab switch / loading hitch, unless they keep coming
    if (rawDt <= 0.25) this.hitch = 0;
    if (this.skip > 0) { this.skip -= rawDt; return; }   // windows are in seconds, so a struggling phone steps down just as fast
    this.n++; this.el += rawDt; if (rawDt > 0.024) this.slow++;
    if (this.el < 1.6) return;
    const ms = this.el / this.n, bad = this.slow > this.n * 0.6, good = this.slow < this.n * 0.05; this._win(0);
    this.bad = bad ? this.bad + 1 : 0; this.good = good ? this.good + 1 : 0;
    if (this.bad >= 2 || (bad && ms > 0.045)) {
      if (!this.ms0) { this.ms0 = ms; this.first = this.level; }
      if (this.level > 0) { this.cap = Math.min(this.cap, this.level - 1); this._to(this.level - 1); }
      else if (this.first > 0 && ms > this.ms0 * 0.92) { this.done = true; this._to(this.first); }
    } else if (this.good >= 12 && this.level < this.cap) this._to(this.level + 1);
  }
}
// auto ladder: [quality, max device pixel ratio]
export const LADDER = [[0, 1], [1, 1], [1, 1.35], [2, 1.5], [2, 2]];
// phones stop one step short of the top on auto: it looks nearly the same in the hand and runs much cooler
export const topLevel = () => LADDER.length - (window.matchMedia && matchMedia('(pointer: coarse)').matches ? 2 : 1);
export const FIXED = { low: [0, 1], medium: [1, 1.35], high: [2, 2] };
