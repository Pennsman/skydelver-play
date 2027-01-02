// A web of nodes you can drag, pinch and zoom: shared by the mechs' skill webs (skillui.js) and the shuttle's upgrades (shuttleui.js).
// T = { nodes:[{ id, k, x, y }], r }, V = { x, y, k, sel } kept between redraws. k: 'c' core, 's' small, 'n' medium, 'x' large
import { sfx } from './audio.js';
const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; return e; };
export function webPane(ui, box, wb, T, V, first = 0.72) {
  const put = () => { const lim = T.r; V.x = Math.max(-lim, Math.min(lim, V.x)); V.y = Math.max(-lim, Math.min(lim, V.y)); wb.style.transform = `scale(${V.k}) translate(${V.x}px, ${V.y}px)`; };
  const fit = () => Math.max(0.2, Math.min(box.clientWidth, box.clientHeight) / (2 * T.r + 60)), zoom = (k) => { V.k = Math.max(fit(), Math.min(1.6, k)); put(); };
  requestAnimationFrame(() => { if (!V.k) V.k = Math.max(first, fit()); put(); });
  const start = (pick) => {
    // pointers: clientX is in screen pixels, the web in its own (menus are zoomed on big screens)
    const P = new Map(); let moved = 0, gap = 0; const z = () => box.getBoundingClientRect().width / (box.offsetWidth || 1) || 1;
    const down = (e) => { if (!P.size) moved = 0; P.set(e.pointerId, [e.clientX, e.clientY]); gap = 0; };
    const move = (e) => {
      const q = P.get(e.pointerId); if (!q) return; const dx = e.clientX - q[0], dy = e.clientY - q[1]; q[0] = e.clientX; q[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy); const s = z() * V.k;
      if (P.size === 1) { if (moved > 8) { V.x += dx / s; V.y += dy / s; put(); } return; }
      const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap > 0) zoom(V.k * g / gap); gap = g; V.x += dx / s / 2; V.y += dy / s / 2; put();
    };
    const up = (e) => { P.delete(e.pointerId); gap = 0; };
    box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move); for (const t of ['pointerup', 'pointercancel', 'pointerleave']) box.addEventListener(t, up);
    box.addEventListener('wheel', (e) => { e.preventDefault(); zoom(V.k * Math.exp(-e.deltaY * 0.0012)); }, { passive: false });
    // a finger is wider than a node: a tap takes the nearest one. Clicks without a position (controller, keyboard) go straight through
    box.addEventListener('click', (e) => {
      if (e.target.closest('.wz') || !(e.clientX || e.clientY)) return; e.stopPropagation(); if (moved > 8) return;
      const r = box.getBoundingClientRect(), s = z() * V.k, x = (e.clientX - r.left - r.width / 2) / s - V.x, y = (e.clientY - r.top - r.height / 2) / s - V.y; let best = null, bd = Math.max(26, 30 / s);
      for (const n of T.nodes) { if (n.k === 'c') continue; const d = Math.hypot(n.x - x, n.y - y) - (n.k === 'x' ? 10 : n.k === 'n' ? 5 : 0); if (d < bd) { bd = d; best = n; } }
      if (best) sfx('ui'); if (best || V.sel) pick(best ? best.id : V.sel);
    }, true);
    const zs = el('wz'); for (const [t, k] of [['+', 1.35], ['\u2212', 1 / 1.35]]) { const b = el('zb', t); ui._on(b, () => zoom(V.k * k)); zs.appendChild(b); }
    box.append(wb, zs);
  };
  return { start, go: (n) => { V.x = -n.x; V.y = -n.y; put(); } };
}
