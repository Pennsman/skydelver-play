// Garage screen for skill webs (skilltree.js): drag to pan, wheel or pinch to zoom, tap a node to see it, then buy it (and every step on the way to it).
import { CHASSIS, RARITY, computeStats, chassisFor, mechOf, mechRarity, enabledItems, weaponItems, superItem } from './data.js';
import { treeOf, taken, openNodes, nodeLines, nodeIcon, pathTo, pathCost } from './skilltree.js';
import { icon } from './icons.js';
import { sfx } from './audio.js';
import { abilInfo, abilHtml } from './abiltext.js';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; return e; };
export const skillCount = (cid, mech) => { const T = treeOf(cid, mechRarity(cid, mech)); return T ? `<span class="skn">${taken(cid, mech).length}<i>/${T.size}</i></span>` : ''; };

// the numbers a mech really has with everything it carries now
function nums(p, cid, mech) {
  const ch = chassisFor(cid, mech), st = computeStats(cid, enabledItems(p, cid), weaponItems(p, cid), superItem(p, cid), mech), m = st.mods, a = st.armor;
  return [['Hull', Math.round(ch.hp * m.hpMult)], ['Armor', `${Math.round(a.front)}/${Math.round(a.side)}/${Math.round(a.rear)}`], ['Shield', Math.round(st.sh.max)], ['Cooling', +((ch.cool + st.coolAdd) * m.coolMult).toFixed(1)], ['Heat limit', Math.round(ch.heatCap * m.heatCapMult)],
    ['Carrying', +st.weight.toFixed(1) + 't'], ['Weight limit', +st.maxWeight.toFixed(1) + 't'], ['Speed', +(ch.speed * st.spdMul * m.speedMult).toFixed(1)], ['Turning', +(ch.turn * st.turnMul).toFixed(2)]];
}

// buy = null: look only
export function renderSkills(ui, cid, buy) {
  const S = ui.state, p = S.profile, mech = mechOf(p, cid) || {}, T = treeOf(cid, mechRarity(cid, mech)), on = new Set(['core', ...taken(cid, mech)]), open = new Set(openNodes(cid, mech));
  const V = S.webV && S.webV.cid === cid ? S.webV : (S.webV = { cid, x: 0, y: 0, k: 0, sel: null });
  const box = el('web'), wb = el('wb'), side = el('scroll wside'), dots = {}, lines = [], acc = '#' + (CHASSIS[cid].accent & 0xffffff).toString(16).padStart(6, '0'); box.style.setProperty('--acc', acc);
  const R = T.r + 40; let svg = '';
  for (const a of T.nodes) for (const id of a.to) if (a.id < id) { const b = T.by[id], both = on.has(a.id) && on.has(id), one = on.has(a.id) || on.has(id); lines.push([a.id, id]); svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${both ? 'on' : one ? 'op' : ''}${a.arm === 0 || b.arm === 0 ? ' ab' : ''}"/>`; }
  wb.innerHTML = `<svg viewBox="${-R} ${-R} ${2 * R} ${2 * R}" style="left:${-R}px;top:${-R}px;width:${2 * R}px;height:${2 * R}px">${svg}</svg>`;
  const L = [...wb.querySelectorAll('line')];
  for (const n of T.nodes) {
    const d = dots[n.id] = el(`sk ${n.k}${on.has(n.id) ? ' on' : open.has(n.id) ? ' op' : ''}${n.ab ? ' ab' : ''}${n.rar ? ' rr' : ''}`, icon(nodeIcon(cid, n))); if (n.rar) d.style.setProperty('--rc', RARITY[n.rar].color); d.style.left = n.x + 'px'; d.style.top = n.y + 'px'; wb.appendChild(d);
    if (n.k === 'c') continue; ui._on(d, () => pick(n.id)); d.scrollIntoView = () => { V.x = -n.x; V.y = -n.y; put(); };   // a controller's focus moves the web, not the page
  }
  const put = () => { const lim = T.r; V.x = Math.max(-lim, Math.min(lim, V.x)); V.y = Math.max(-lim, Math.min(lim, V.y)); wb.style.transform = `scale(${V.k}) translate(${V.x}px, ${V.y}px)`; };
  const fit = () => Math.max(0.2, Math.min(box.clientWidth, box.clientHeight) / (2 * T.r + 60)), zoom = (k) => { V.k = Math.max(fit(), Math.min(1.6, k)); put(); };
  requestAnimationFrame(() => { if (!V.k) V.k = Math.max(0.72, fit()); put(); });

  const detail = () => {
    side.innerHTML = ''; for (const id in dots) dots[id].classList.remove('sel', 'way'); L.forEach(l => l.classList.remove('way'));
    const n = V.sel && T.by[V.sel];
    if (!n) {
      side.append(el('wh', `<b>${esc(CHASSIS[cid].name)}</b>${skillCount(cid, mech)}`), el('abis', abilHtml(abilInfo(T.util, cid, mech, computeStats(cid, enabledItems(p, cid), weaponItems(p, cid), superItem(p, cid), mech)), icon)), el('wnum', nums(p, cid, mech).map(([l, v]) => `<div><small>${l}</small><b>${v}</b></div>`).join('')));
      if (mech.pts > 0) side.appendChild(el('wfree', `${mech.pts} free`)); if (!buy) side.appendChild(el('wno', `${icon('garage')}Upgrade at a garage`)); return;
    }
    const got = on.has(n.id), way = got ? [] : pathTo(cid, mech, n.id), full = new Set([...on, ...way]);
    dots[n.id].classList.add('sel'); for (const id of way) dots[id].classList.add('way'); lines.forEach(([a, b], i) => { if ((way.includes(a) && full.has(b)) || (way.includes(b) && full.has(a))) L[i].classList.add('way'); });
    side.append(el('wh ' + n.k + (n.ab ? ' ab' : ''), `${icon(nodeIcon(cid, n))}<b>${esc(n.name || (n.ab ? T.ability : nodeLines(cid, n)[0].replace(/^\S+ /, '').replace(/^./, c => c.toUpperCase())))}</b>`), el('wfx', nodeLines(cid, n).map(s => `<div>${esc(s)}</div>`).join('')));
    if (n.rar) side.appendChild(el('wrar', `<span style="color:${RARITY[n.rar].color}">${RARITY[n.rar].name} frame</span>`));
    if (got) { side.appendChild(el('wgot', icon('check') + 'Unlocked')); return; }
    const a = nums(p, cid, mech), b = nums(p, cid, Object.assign({}, mech, { sk: [...on].filter(x => x !== 'core').concat(way) })), diff = a.map(([l, v], i) => (v !== b[i][1] ? `<span><small>${l}</small> ${v} <em>\u2192 ${b[i][1]}</em></span>` : '')).join('');
    if (diff) side.appendChild(el('ba', diff)); if (way.length > 1) side.appendChild(el('wway', `${way.length} nodes on the way`));
    const cost = pathCost(cid, mech, way), poor = cost > p.scrap;
    if (!buy) { side.appendChild(el('wno', `${icon('garage')}Upgrade at a garage`)); return; }
    const q = el('price wbuy' + (poor ? ' no poor' : ''), `<b>UNLOCK${way.length > 1 ? ' ' + way.length : ''}</b><span>${cost ? icon('scrap') + cost : 'FREE'}</span>`); ui._on(q, () => { if (poor) return ui.toast(`${cost - p.scrap} scrap short`, 'warn', 1600); buy(n.id); }); side.appendChild(q);
  };
  const pick = (id) => { V.sel = V.sel === id ? null : id; detail(); };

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
  box.append(wb, zs); detail(); return [box, side];
}
