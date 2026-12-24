// Draw-call reducer: bakes rigid leaf meshes that share a parent and a material into one geometry.
// Anything the game animates individually is left alone: meshes reachable from `refs` (parts tables, weapon models, shells...),
// anything flagged userData.dyn, anything hidden, and everything below a group flagged userData.dyn.
import * as THREE from 'three';

const CACHE = new Map(), MAX_CACHE = 700;   // same build + same layout = same geometry, so repeated enemies share one buffer
const plain = new WeakMap();
function flat(g) { let f = plain.get(g); if (!f) { f = g.index ? g.toNonIndexed() : g; plain.set(g, f); } return f; }

function collect(v, out, seen, depth) {
  if (!v || typeof v !== 'object' || seen.has(v) || depth > 5) return;
  seen.add(v);
  if (v.isObject3D) { out.add(v); if (v.userData) collect(v.userData, out, seen, depth + 1); return; }
  if (v.isMaterial || v.isBufferGeometry || v.isTexture || ArrayBuffer.isView(v)) return;
  if (v instanceof Map || v instanceof Set) { for (const x of v.values()) collect(x, out, seen, depth + 1); return; }
  for (const k of Object.keys(v)) { if (k[0] === '_' || k === 'combat' || k === 'tgt') continue; collect(v[k], out, seen, depth + 1); }
}

export function mergeParts(root, refs) {
  const keep = new Set(); collect(refs, keep, new Set(), 0);
  const groups = [];
  (function walk(o) { if (o.userData.dyn) return; groups.push(o); for (const c of o.children) { if (c.isMesh && c.userData.arcs) collect(c.userData, keep, new Set(), 0); walk(c); } })(root);
  for (const g of groups) if (g.userData.arcs) for (const a of g.userData.arcs) keep.add(a);
  for (const g of groups) {
    const by = new Map();
    for (const c of g.children) {
      if (!c.isMesh || c.isInstancedMesh || keep.has(c) || c.children.length || !c.visible || c.userData.dyn || c.renderOrder || Array.isArray(c.material)) continue;
      if (!c.geometry.attributes.uv || !c.geometry.attributes.normal || c.geometry.morphAttributes.position) continue;
      let l = by.get(c.material); if (!l) by.set(c.material, l = []); l.push(c);
    }
    for (const [mat, list] of by) {
      if (list.length < 2) continue;
      let key = '';
      for (const m of list) { m.updateMatrix(); key += m.geometry.id + ':'; for (const e of m.matrix.elements) key += Math.round(e * 500) + ','; }
      let geo = CACHE.get(key);
      if (!geo) {
        if (CACHE.size >= MAX_CACHE) continue;
        let n = 0; for (const m of list) n += flat(m.geometry).attributes.position.count;
        const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), v = new THREE.Vector3(), nm = new THREE.Matrix3(); let o = 0;
        for (const m of list) {
          const f = flat(m.geometry), a = f.attributes; nm.getNormalMatrix(m.matrix);
          for (let i = 0; i < a.position.count; i++) {
            v.fromBufferAttribute(a.position, i).applyMatrix4(m.matrix).toArray(P, (o + i) * 3);
            v.fromBufferAttribute(a.normal, i).applyMatrix3(nm).normalize().toArray(N, (o + i) * 3);
          }
          U.set(a.uv.array.subarray(0, a.position.count * 2), o * 2); o += a.position.count;
        }
        geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
        geo.computeBoundingSphere(); CACHE.set(key, geo);
      }
      for (const m of list) g.remove(m);
      g.add(new THREE.Mesh(geo, mat));
    }
  }
  return root;
}
