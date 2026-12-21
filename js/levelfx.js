// Level shading: world-space textures (no UVs needed), base-of-wall grime, a warm torch around the player, and slow dust breathing.
import * as THREE from 'three';
import { getTex } from './tex.js';

export const LEVEL_FX = {
  uFloor: { value: null }, uWall: { value: null },
  uPlayer: { value: new THREE.Vector3(1e5, 0, 1e5) }, uTime: { value: 0 }, uWarm: { value: new THREE.Color(1.0, 0.62, 0.3) },
};

export function patchLevelMat(mat) {
  LEVEL_FX.uFloor.value = getTex('floor'); LEVEL_FX.uWall.value = getTex('wall');
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, LEVEL_FX);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = (modelMatrix * vec4(position, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * normal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform sampler2D uFloor; uniform sampler2D uWall; uniform vec3 uPlayer; uniform float uTime; uniform vec3 uWarm;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 lN = normalize(vWN);
        float lUp = smoothstep(0.5, 0.85, lN.y);
        vec3 tF = texture2D(uFloor, vWP.xz * 0.2).rgb;
        vec3 tW = texture2D(uWall, (abs(lN.x) > abs(lN.z) ? vWP.zy : vWP.xy) * 0.2).rgb;
        vec3 tex = mix(tW, tF, lUp);
        float big = texture2D(uFloor, vWP.xz * 0.019 + 0.37).g;
        float baseDark = mix(0.55, 1.0, smoothstep(0.0, 3.2, vWP.y));
        diffuseColor.rgb *= tex * 1.22 * (0.82 + 0.34 * big) * mix(baseDark, 1.0, lUp * 0.8);
        diffuseColor.rgb *= mix(1.0, 1.18, smoothstep(5.0, 9.0, vWP.y) * (1.0 - lUp));`)
      .replace('#include <opaque_fragment>', `
        { float dTorch = distance(vWP.xz, uPlayer.xz);
          float tor = smoothstep(30.0, 2.0, dTorch) * (0.30 + 0.03 * sin(uTime * 7.0 + dTorch * 0.2)) * (0.45 + 0.55 * max(lN.y, 0.0) + 0.25 * (1.0 - lUp));
          outgoingLight += diffuseColor.rgb * uWarm * tor; }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'levelfx1';
  mat.needsUpdate = true;
}
