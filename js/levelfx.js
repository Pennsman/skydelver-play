// Shared lighting for level + mech materials: world-space textures, a warm torch around the player, and 4 dynamic "event" lights
// (muzzle flashes, explosions) that are plain uniforms, so they cost no extra draw calls and never recompile a shader.
import * as THREE from 'three';
import { getTex, getRelief } from './tex.js';

export const LEVEL_FX = {
  uFloor: { value: null }, uWall: { value: null }, uFloorN: { value: null }, uWallN: { value: null }, uGrime: { value: null }, uRelief: { value: 1 },   // uRelief 0 = low quality: skips the relief and wear altogether
  uPlayer: { value: new THREE.Vector3(1e5, 0, 1e5) }, uTime: { value: 0 }, uWarm: { value: new THREE.Color(1.0, 0.62, 0.3) },
  uFxP: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, -1e4, 0, 1)) }, uFxC: { value: [0, 1, 2, 3].map(() => new THREE.Vector3()) },
};
export const MECH_U = { uPlayer: LEVEL_FX.uPlayer, uFxP: LEVEL_FX.uFxP, uFxC: LEVEL_FX.uFxC };

// ---- event lights: strongest four win
const LIGHTS = [0, 1, 2, 3].map(() => ({ t: 1, life: 1, c: new THREE.Color(), k: 0 }));
export function fxLight(x, y, z, r, color, k, life) {
  let b = 0, bv = 1e9;
  for (let i = 0; i < 4; i++) { const L = LIGHTS[i], v = L.t >= L.life ? -1 : L.k * (1 - L.t / L.life); if (v < bv) { bv = v; b = i; } }
  if (bv > k) return;
  const L = LIGHTS[b]; L.t = 0; L.life = life; L.k = k; L.c.setHex(color); LEVEL_FX.uFxP.value[b].set(x, y, z, r);
}
// ---- screen-bending shockwaves, read by postfx.js
export const SHOCKS = [0, 1, 2, 3].map(() => ({ t: 1, life: 1, x: 0, z: 0, r: 1, str: 0 }));
export function fxShock(x, z, r, str, life) {
  let s = SHOCKS[0]; for (const o of SHOCKS) { if (o.t >= o.life) { s = o; break; } if (o.str * (1 - o.t / o.life) < s.str * (1 - s.t / s.life)) s = o; }
  if (s.t < s.life && s.str * (1 - s.t / s.life) > str) return;
  s.t = 0; s.life = life; s.x = x; s.z = z; s.r = r; s.str = str;
}
export function fxTick(dt) {
  for (let i = 0; i < 4; i++) {
    const L = LIGHTS[i], c = LEVEL_FX.uFxC.value[i]; if (L.t >= L.life) { c.set(0, 0, 0); } else { L.t += dt; const k = Math.max(0, 1 - L.t / L.life); const v = L.k * k * k; c.set(L.c.r * v, L.c.g * v, L.c.b * v); }
    const s = SHOCKS[i]; if (s.t < s.life) s.t += dt;
  }
}
export function fxReset() { for (const L of LIGHTS) L.t = L.life; for (const s of SHOCKS) s.t = s.life; fxTick(0); }

export const FX_GLSL = `uniform vec4 uFxP[4]; uniform vec3 uFxC[4];
vec3 fxLit(vec3 wp, vec3 n){ vec3 s = vec3(0.0);
  for (int i = 0; i < 4; i++) { vec3 d = uFxP[i].xyz - wp; float q = dot(d, d) / (uFxP[i].w * uFxP[i].w); if (q < 1.0) { float a = 1.0 - q; s += uFxC[i] * a * a * (0.25 + 0.75 * max(dot(n, normalize(d)), 0.0)); } }
  return s / (1.0 + 0.3 * max(s.r, max(s.g, s.b))); }`;

// opt (campaign looks): {floor, wall: texture names, warm: torch colour hex, dirt: 0..1 how strongly walls darken toward the ground}. Per material, so the hangar keeps its own look.
export function patchLevelMat(mat, opt) {
  LEVEL_FX.uFloor.value = getTex('floor'); LEVEL_FX.uWall.value = getTex('wall'); LEVEL_FX.uFloorN.value = getRelief('floor'); LEVEL_FX.uWallN.value = getRelief('wall'); LEVEL_FX.uGrime.value = getTex('grime');
  const own = opt ? { uFloor: { value: getTex(opt.floor || 'floor') }, uWall: { value: getTex(opt.wall || 'wall') }, uFloorN: { value: getRelief(opt.floor || 'floor') }, uWallN: { value: getRelief(opt.wall || 'wall') }, uWarm: { value: new THREE.Color(1, 0.62, 0.3) } } : null;
  if (own && opt.warm !== undefined) own.uWarm.value.setHex(opt.warm);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, LEVEL_FX, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aT; varying float vT; varying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal); vT = 6.0 - aT;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying float vT; uniform sampler2D uFloor; uniform sampler2D uWall; uniform sampler2D uFloorN; uniform sampler2D uWallN; uniform sampler2D uGrime; uniform float uRelief; uniform vec3 uPlayer; uniform float uTime; uniform vec3 uWarm;\n' + FX_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lN = normalize(vWN);
        float lUp = smoothstep(0.5, 0.85, lN.y);
        vec3 tF = texture2D(uFloor, vWP.xz * 0.2).rgb;
        vec3 tW = texture2D(uWall, (abs(lN.x) > abs(lN.z) ? vWP.zy : vWP.xy) * 0.2).rgb;
        vec3 tex = mix(tW, tF, lUp);
        float big = texture2D(uFloor, vWP.xz * 0.019 + 0.37).g;
        float baseDark = mix(0.55, 1.0, smoothstep(0.0, 3.2, vWP.y));
        diffuseColor.rgb *= tex * 1.22 * (0.82 + 0.34 * big) * mix(baseDark, 1.0, lUp * 0.8);
        diffuseColor.rgb *= mix(1.0, 1.18, smoothstep(5.0, 9.0, vWP.y) * (1.0 - lUp));
        if (uRelief > 0.0) {   // wear: blotches, stains running down from the top edge, a pale chipped lip, damp feet
          float wl = 1.0 - lUp, along = abs(lN.x) > abs(lN.z) ? vWP.z : vWP.x;
          float g1 = texture2D(uGrime, mix(vec2(along, vWP.y), vWP.xz, lUp) * 0.061).r, g2 = texture2D(uGrime, vec2(along * 0.083, vWP.y * 0.02)).g;
          float run = g2 * smoothstep(5.0, 0.2, vT) * wl, lip = smoothstep(0.2 + 0.4 * g1, 0.06, vT) * wl;
          diffuseColor.rgb *= mix(1.0, mix(0.5, 1.32, g1), max(wl, 0.85 * smoothstep(2.0, 4.0, vWP.y)));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.34, 0.27), run) * (1.0 + 0.8 * lip) * mix(1.0, mix(0.6, 1.0, smoothstep(0.0, 2.6, vWP.y)), wl); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if (uRelief > 0.0) {   // relief: light catches joints and chips instead of meeting one flat sheet
          bool ax = abs(lN.x) > abs(lN.z); vec2 q = (mix(texture2D(uWallN, (ax ? vWP.zy : vWP.xy) * 0.2).rg, texture2D(uFloorN, vWP.xz * 0.2).rg, lUp) - 0.502) * (6.0 - 2.8 * lUp) * uRelief;
          lN = normalize(lN - (lUp > 0.5 || !ax ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0)) * q.x - (lUp > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0)) * q.y);
          normal = normalize((viewMatrix * vec4(lN, 0.0)).xyz); }`)
      .replace('#include <opaque_fragment>', `
        { float dTorch = distance(vWP.xz, uPlayer.xz);
          float fall = smoothstep(34.0, 2.0, dTorch);
          float tor = fall * (0.42 + 0.03 * sin(uTime * 7.0 + dTorch * 0.2)) * (0.45 + 0.55 * max(lN.y, 0.0) + 0.25 * (1.0 - lUp));
          outgoingLight += diffuseColor.rgb * uWarm * tor;
          outgoingLight += (diffuseColor.rgb * 1.5 + 0.012) * fxLit(vWP, lN);
          // worn metal sheen: bare, polished plate picks up the torch at a glancing angle
          vec3 V = normalize(cameraPosition - vWP), Lp = normalize(uPlayer + vec3(0.0, 9.0, 0.0) - vWP);
          float sp = pow(max(dot(reflect(-Lp, lN), V), 0.0), 18.0) * smoothstep(0.62, 1.0, tF.g) * lUp * fall;
          outgoingLight += uWarm * sp * 0.16;
          // dust haze crawling along the floor
          float hz = texture2D(uFloor, vWP.xz * 0.011 + vec2(uTime * 0.006, uTime * 0.0037)).g * texture2D(uFloor, vWP.xz * 0.017 - vec2(uTime * 0.005, 0.0)).g;
          outgoingLight += uWarm * smoothstep(0.55, 1.0, hz) * 0.03 * smoothstep(7.0, 0.0, vWP.y) * smoothstep(4.0, 26.0, dTorch); }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'levelfx3';
  mat.needsUpdate = true;
}

// Grass, reeds, cloth, tendrils: they sway in the wind and bend away from the player walking through. aB = how loose a vertex is
export function patchSway(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uPlayer: LEVEL_FX.uPlayer, uTime: LEVEL_FX.uTime, uWarm: LEVEL_FX.uWarm, uFxP: LEVEL_FX.uFxP, uFxC: LEVEL_FX.uFxC });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aB; uniform vec3 uPlayer; uniform float uTime; varying vec3 vWP; varying float vB;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        { float w = sin(uTime * 1.7 + position.x * 0.35 + position.z * 0.27) * 0.6 + sin(uTime * 3.1 + position.x * 0.9) * 0.25; transformed.xz += vec2(w, w * 0.5) * aB * 0.55;
          vec2 d = position.xz - uPlayer.xz; float l = length(d), k = smoothstep(4.2, 0.8, l) * min(aB, 1.0); transformed.xz += d / max(l, 0.1) * k * 2.2; transformed.y -= k * 0.5 * step(position.y, 5.0); }
        vWP = transformed; vB = aB;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying float vB; uniform vec3 uPlayer; uniform vec3 uWarm;\n' + FX_GLSL)
      .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * uWarm * smoothstep(30.0, 2.0, distance(vWP.xz, uPlayer.xz)) * 0.5; outgoingLight += diffuseColor.rgb * 1.4 * fxLit(vWP, vec3(0.0, 1.0, 0.0));\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'sway1'; mat.needsUpdate = true; return mat;
}

// Mechs + enemies: warm key rim from above, cool back rim (separates dark hulls from a dark floor), and the same event lights.
export function patchMechMat(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, MECH_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uPlayer;\n' + FX_GLSL)
      .replace('#include <opaque_fragment>', `
        { vec3 wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz), V = normalize(vViewPosition);
          float rim = pow(1.0 - clamp(dot(normal, V), 0.0, 1.0), 2.6);
          outgoingLight += (diffuseColor.rgb * 0.9 + 0.05) * rim * mix(vec3(0.35, 0.55, 0.85), vec3(1.0, 0.66, 0.34), clamp(wn.z * 0.5 + 0.5, 0.0, 1.0)) * 0.75;
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.82, 0.6) * pow(max(wn.y, 0.0), 3.0) * 0.28;
          outgoingLight += (diffuseColor.rgb * 1.3 + 0.015) * fxLit(vWP, wn) * 0.8;
          outgoingLight *= mix(0.62, 1.0, smoothstep(0.0, 3.0, vWP.y)); }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'mechfx1';
  mat.needsUpdate = true; return mat;
}

// Mech armour: same lighting, plus painted-on reflections (sky, torch glint, horizon band) scaled by each vertex's metal amount.
export function patchArmorMat(mat) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, MECH_U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMet; varying float vMet; varying vec3 vWP;')
      .replace('#include <skinning_vertex>', '#include <skinning_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vMet = aMet;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vMet; varying vec3 vWP; uniform vec3 uPlayer;\n' + FX_GLSL)
      .replace('#include <opaque_fragment>', `
        { vec3 N = normalize(normal), V = normalize(vViewPosition), wn = normalize((vec4(N, 0.0) * viewMatrix).xyz), R = (vec4(reflect(-V, N), 0.0) * viewMatrix).xyz;
          float scuff = sampledDiffuseColor.g, dirt = clamp((0.92 - scuff) * 2.2 + (1.5 - vWP.y) * 0.2, 0.0, 0.55) * step(0.001, vMet);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.085, 0.05), dirt); outgoingLight *= 1.0 - dirt * 0.45;
          float met = clamp(vMet * (1.0 - dirt * 0.8) * (0.55 + 0.6 * scuff), 0.0, 1.0);
          vec3 env = mix(vec3(0.16, 0.09, 0.05), vec3(0.42, 0.52, 0.72), smoothstep(-0.25, 0.75, R.y)) + vec3(1.0, 0.72, 0.42) * exp(-pow(R.y - 0.12, 2.0) * 26.0) * 0.4;
          float sp = pow(max(dot(R, vec3(0.37, 0.60, 0.71)), 0.0), 22.0);
          outgoingLight = outgoingLight * (1.0 - 0.45 * met) + diffuseColor.rgb * env * met * 1.35 + mix(vec3(1.0, 0.86, 0.66), diffuseColor.rgb * 2.2, 0.5) * sp * met * (1.0 - dirt) * 0.7;
          float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
          outgoingLight += (diffuseColor.rgb * 0.9 + 0.04) * rim * mix(vec3(0.35, 0.55, 0.9), vec3(1.0, 0.66, 0.34), clamp(wn.z * 0.5 + 0.5, 0.0, 1.0)) * 0.7;
          outgoingLight += diffuseColor.rgb * vec3(1.0, 0.84, 0.62) * pow(max(wn.y, 0.0), 2.0) * 0.3;
          outgoingLight += (diffuseColor.rgb * 1.3 + 0.015) * fxLit(vWP, wn) * 0.8;
          outgoingLight *= mix(0.6, 1.0, smoothstep(0.0, 3.0, vWP.y)); }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'armorfx3';
  mat.needsUpdate = true; return mat;
}

// Light beams (loot, exits, repair bays): fade out toward the top instead of ending in a hard edge.
export function patchBeam(mat, h) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBy;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvBy = position.y / ${h.toFixed(1)};`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBy;').replace('#include <opaque_fragment>', 'float bf = clamp(1.0 - vBy, 0.0, 1.0); diffuseColor.a *= bf * bf; outgoingLight *= 1.0 + 1.5 * bf * bf;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'beam' + h; mat.needsUpdate = true; return mat;
}
