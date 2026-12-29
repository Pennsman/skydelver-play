// What the player knows of the level, in three states: unknown (black), remembered (grey) and in sight (full colour).
// Sight is cast on a coarse grid about 12 times a second and faded on the CPU; the level's materials read it from one small texture that
// follows the camera, so the cost on the GPU is a single texture lookup per pixel and no extra pass.
import * as THREE from 'three';

export const CELL = 1.5; const N = 128, REACH = 62, HALO = 6;   // window 192 m wide, sight 93 m, how far solid ground shows past a wall you can see
const OCT = [[1, 0, 0, 1], [0, 1, 1, 0], [0, -1, 1, 0], [-1, 0, 0, 1], [-1, 0, 0, -1], [0, -1, -1, 0], [0, 1, -1, 0], [1, 0, 0, -1]];
const RIM = []; for (let i = -HALO; i <= HALO; i++) for (let j = -HALO; j <= HALO; j++) { const d = Math.hypot(i, j); if (d <= HALO) RIM.push([i, j, d < 2 ? 1 : 1 - ((d - 2) / (HALO - 1.5)) ** 1.5]); }

export class Sight {
  // sdf: signed distance to the walls (< 0 inside rock). props: opaque solids that block the view; hits(s, x, z, m) = is the point within m of it
  constructor(bounds, sdf, props, hits) {
    this.ox = bounds.minX - 12; this.oz = bounds.minZ - 12; this.sdf = sdf; this.hits = hits;
    const W = this.W = Math.ceil((bounds.maxX - bounds.minX + 24) / CELL), H = this.H = Math.ceil((bounds.maxZ - bounds.minZ + 24) / CELL);
    this.wall = new Uint8Array(W * H); this.tgt = new Float32Array(W * H); this.vis = new Float32Array(W * H); this.mem = new Float32Array(W * H); this.lit = []; this.edge = [];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) if (sdf(this.ox + (i + 0.5) * CELL, this.oz + (j + 0.5) * CELL) < 0.1) this.wall[j * W + i] = 1;
    for (const s of props) this._prop(s, 2);
    this.data = new Uint8Array(N * N * 2); this.tex = new THREE.DataTexture(this.data, N, N, THREE.RGFormat, THREE.UnsignedByteType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.needsUpdate = true;
    this.u = { uSeen: { value: this.tex }, uSeenO: { value: new THREE.Vector4(this.ox, this.oz, 1 / (N * CELL), 0) } };
    this.t = 0; this.yaw = 0; this.rev = 0; this.grew = 0;   // rev: bumped when enough new ground was seen for the map to redraw
  }
  _prop(s, v) {
    const i0 = Math.max(0, Math.floor((s.x0 - this.ox) / CELL)), i1 = Math.min(this.W - 1, Math.floor((s.x1 - this.ox) / CELL)), j0 = Math.max(0, Math.floor((s.z0 - this.oz) / CELL)), j1 = Math.min(this.H - 1, Math.floor((s.z1 - this.oz) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = j * this.W + i; if (this.wall[k] !== 1 && this.hits(s, this.ox + (i + 0.5) * CELL, this.oz + (j + 0.5) * CELL, 0.35)) this.wall[k] = v; }
  }
  gone(s) { this._prop(s, 0); this.t = 0; }   // cover was shot away: see through where it stood
  _mark(i, j, d2) {
    if (i < 0 || j < 0 || i >= this.W || j >= this.H) return; const k = j * this.W + i, f = Math.min(1, (REACH * REACH - d2) / (REACH * REACH * 0.4));
    if (this.tgt[k] === 0) this.lit.push(k); if (f > this.tgt[k]) this.tgt[k] = f; if (this.wall[k]) this.edge.push(i, j, f);
  }
  _shut(i, j) { return i < 0 || j < 0 || i >= this.W || j >= this.H || this.wall[j * this.W + i] !== 0; }
  // recursive shadow casting, one eighth of the circle at a time
  _cast(cx, cz, row, s0, s1, o) {
    if (s0 < s1) return; let ns = 0;
    for (let r = row; r <= REACH; r++) {
      let blocked = false;
      for (let dx = -r; dx <= 0; dx++) {
        const l = (dx - 0.5) / (-r + 0.5), q = (dx + 0.5) / (-r - 0.5); if (s0 < q) continue; if (s1 > l) break;
        const i = cx + dx * o[0] - r * o[1], j = cz + dx * o[2] - r * o[3], d2 = dx * dx + r * r, shut = this._shut(i, j); if (d2 < REACH * REACH) this._mark(i, j, d2);
        if (blocked) { if (shut) ns = q; else { blocked = false; s0 = ns; } }
        else if (shut && r < REACH) { blocked = true; this._cast(cx, cz, r + 1, s0, l, o); ns = q; }
      }
      if (blocked) return;
    }
  }
  // eye: { yaw, view, front } in degrees (data.js VIEW). Nothing: sees all around
  look(x, z, eye) {
    const W = this.W, H = this.H, T = this.tgt; for (const k of this.lit) T[k] = 0; this.lit.length = this.edge.length = 0;
    const cx = Math.floor((x - this.ox) / CELL), cz = Math.floor((z - this.oz) / CELL); this._mark(cx, cz, 0); for (const o of OCT) this._cast(cx, cz, 1, 1, 0, o);
    // a wall you can see shows its top and a little of what lies behind it, fading out; only solid cells, so no neighbouring room is given away
    const E = this.edge; for (let e = 0; e < E.length; e += 3) { const i = E[e], j = E[e + 1], f = E[e + 2], w = this.wall[j * W + i]; if (!w) continue;
      for (const [a, b, g] of RIM) { if (w === 2 && a * a + b * b > 8) continue; const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= W || v >= H) continue; const k = v * W + u, q = f * g; if (this.wall[k] !== w || T[k] >= q) continue; if (T[k] === 0) this.lit.push(k); T[k] = q; } }
    if (eye && eye.view < 360) this._blind(x, z, eye);
  }
  // darken what lies outside the mech's field of view, bar the ground right at its feet
  _blind(x, z, eye) {
    const T = this.tgt, W = this.W, L = this.lit, fx = Math.sin(eye.yaw), fz = Math.cos(eye.yaw), h = eye.view * Math.PI / 360, f = (eye.front || 0) * Math.PI / 360, S = 0.09;   // S: half width of the soft edge, radians
    for (let n = 0; n < L.length; n++) {
      const k = L[n], i = k % W, dx = this.ox + (i + 0.5) * CELL - x, dz = this.oz + ((k - i) / W + 0.5) * CELL - z, d = Math.sqrt(dx * dx + dz * dz); if (d < 4) continue;
      const a = Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))); let q = (h + S - a) / (2 * S); if (f) q = Math.min(q, (a - f + S) / (2 * S)); if (q >= 1) continue;
      T[k] *= Math.max(0, q, 1 - (d - 4) / 3);
    }
  }
  update(dt, x, z, cx, cz, eye) {
    this.t -= dt; const turn = eye && eye.view < 360 ? Math.abs(Math.atan2(Math.sin(eye.yaw - this.yaw), Math.cos(eye.yaw - this.yaw))) : 0;
    if (this.t <= 0 || (this.t < 0.05 && turn > 0.05)) { this.t = 0.08; this.yaw = eye ? eye.yaw : 0; this.look(x, z, eye); }   // sooner while turning
    const W = this.W, H = this.H, T = this.tgt, V = this.vis, M = this.mem, D = this.data, up = Math.min(1, dt * 9), dn = Math.min(1, dt * 4), i0 = Math.round((cx - this.ox) / CELL) - N / 2, j0 = Math.round((cz - this.oz) / CELL) - N / 2;
    for (let j = 0, p = 0; j < N; j++) for (let i = 0; i < N; i++, p += 2) {
      const u = i + i0, v = j + j0; if (u < 0 || v < 0 || u >= W || v >= H) { D[p] = D[p + 1] = 0; continue; }
      const k = v * W + u, t = T[k]; let q = V[k]; if (q !== t) { q += (t - q) * (t > q ? up : dn); if (Math.abs(t - q) < 0.01) q = t; V[k] = q; } if (q > M[k]) { if (M[k] < 0.5 && q >= 0.5) this.grew++; M[k] = q; }
      D[p] = M[k] * 255; D[p + 1] = q * 255;
    }
    if (this.grew > 25) { this.grew = 0; this.rev++; }
    this.u.uSeenO.value.set(this.ox + i0 * CELL, this.oz + j0 * CELL, 1 / (N * CELL), 0); this.tex.needsUpdate = true;
  }
  seen(x, z) { const i = Math.floor((x - this.ox) / CELL), j = Math.floor((z - this.oz) / CELL); return i >= 0 && j >= 0 && i < this.W && j < this.H && this.mem[j * this.W + i] > 0.4; }
  revealAll() { this.mem.fill(1); this.rev++; }
  // remembered ground as an alpha mask, one pixel per cell (for the map)
  paint(cv) { cv.width = this.W; cv.height = this.H; const g = cv.getContext('2d'), im = g.createImageData(this.W, this.H), M = this.mem; for (let k = 0; k < M.length; k++) im.data[k * 4 + 3] = Math.min(255, M[k] * 340); g.putImageData(im, 0, 0); }
  dispose() { this.tex.dispose(); }
}

// make a level material respect what has been seen. sky: things far below the level use the spot of ground they show through
export function patchSeen(mat, u, sky) {
  if (mat.userData.seen) return; mat.userData.seen = true; const was = mat.onBeforeCompile, key = mat.customProgramCacheKey(), add = mat.blending === THREE.AdditiveBlending, see = mat.transparent && !add;
  mat.onBeforeCompile = (sh, r) => {
    was.call(mat, sh, r); Object.assign(sh.uniforms, u);
    sh.vertexShader = 'varying vec3 vSeenP;\n' + sh.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      { vec4 sp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        sp = instanceMatrix * sp;
      #endif
      vSeenP = (modelMatrix * sp).xyz; }`);
    sh.fragmentShader = 'varying vec3 vSeenP; uniform sampler2D uSeen; uniform vec4 uSeenO;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `#include <fog_fragment>
      { vec3 sp = vSeenP; ${sky ? 'vec3 sd = sp - cameraPosition; sp = cameraPosition - sd * (cameraPosition.y / sd.y);' : ''}
        vec2 sg = smoothstep(vec2(0.12, 0.2), vec2(0.8, 0.85), texture2D(uSeen, (sp.xz - uSeenO.xy) * uSeenO.z).rg);
        float sl = dot(gl_FragColor.rgb, vec3(0.3, 0.59, 0.11));
        gl_FragColor.rgb = mix(sl * vec3(${add ? '0.12, 0.13, 0.15' : '0.40, 0.43, 0.48'}), gl_FragColor.rgb, sg.y)${see ? '' : ' * sg.x'};
        ${see ? 'gl_FragColor.a *= sg.x;' : ''} }`);
  };
  mat.customProgramCacheKey = () => key + '|seen' + (sky ? 1 : 0) + (add ? 1 : 0) + (see ? 1 : 0); mat.needsUpdate = true;
}
