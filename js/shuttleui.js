// Shuttle screens: permanent upgrades (mode menu), the cargo panel on the star map, and the siege screen once the three worlds are done.
import { CHASSIS, RARITY, mechOf, enabledItems, enabledOn, weaponItems, weaponLoc, superItem, SIZE_NAME } from './data.js';
import { WEB, TRACKS, SCANS, level, wayTo, wayCost } from './shuttle.js';
import { webPane } from './webpane.js';
import { FORTS, fortFor, fortRoster, fortMechs } from './fortress.js';
import { FAC_NAME, ENVS } from './campaign.js';
import { icon, hasIcon } from './icons.js';
import { sfx } from './audio.js';
import { mechTag, mechRow, mechNames } from './starmap.js';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (cls, html = '') => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; return e; };
const t1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace(/\.0$/, '');
const bossIc = (F) => icon(hasIcon(F.boss) ? F.boss : 'boss');
export const ROMAN = ['I', 'II', 'III'];

// what one mech weighs with everything on it
export function mechLoad(p, cid) { let w = CHASSIS[cid].weight; for (const it of [...enabledItems(p, cid), ...weaponItems(p, cid), superItem(p, cid)]) if (it) w += it.weight || 0; return w; }

// the upgrade web: the shuttle in the middle, a line for everything it can learn to do
export function renderShuttle(ui, M) {
  const S = ui.state, m = ui.h.meta(), T = WEB, on = new Set(['core', ...m.web]); M.innerHTML = ''; M.dataset.tab = 'map';
  const V = S.shipV || (S.shipV = { x: 0, y: 0, k: 0, sel: null }), back = el('btn back', 'BACK'), top = el('topRow', '<div class="head shh"><b>SHUTTLE</b></div>'); ui._on(back, () => { S.screen = 'mode'; ui._renderMenu(); }); top.firstChild.prepend(back); top.firstChild.appendChild(el('schn', `${icon('schem')}${m.sch}<small>SCHEMATICS</small>`)); M.appendChild(top);
  const row = el('garm shipw'), box = el('web'), wb = el('wb'), side = el('scroll wside'), dots = {}, lines = [], R = T.r + 40; let svg = ''; box.style.setProperty('--acc', '#9fe4ff');
  for (const a of T.nodes) for (const id of a.to) if (T.nodes.indexOf(a) < T.nodes.indexOf(T.by[id])) { const b = T.by[id]; lines.push([a.id, id]); svg += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="${on.has(id) ? 'on' : on.has(a.id) ? 'op' : ''}"/>`; }
  wb.innerHTML = `<svg viewBox="${-R} ${-R} ${2 * R} ${2 * R}" style="left:${-R}px;top:${-R}px;width:${2 * R}px;height:${2 * R}px">${svg}</svg>`; const L = [...wb.querySelectorAll('line')], pane = webPane(ui, box, wb, T, V, 0.62);
  for (const n of T.nodes) { const d = dots[n.id] = el(`sk ${n.k}${on.has(n.id) ? ' on' : on.has(n.from) ? ' op' : ''}`, icon(n.t ? TRACKS[n.t].ic : 'ship')); d.style.left = n.x + 'px'; d.style.top = n.y + 'px'; wb.appendChild(d); if (n.k === 'c') continue; ui._on(d, () => pick(n.id)); d.scrollIntoView = () => pane.go(n); }
  const detail = () => {
    side.innerHTML = ''; for (const id in dots) dots[id].classList.remove('sel', 'way'); L.forEach(l => l.classList.remove('way')); const n = V.sel && T.by[V.sel];
    if (!n) {
      side.append(el('wh', `${icon('ship')}<b>Upgrades</b><span class="skn">${m.web.length}<i>/${T.size}</i></span>`), el('wway', 'Enemy mechs, named foes and bosses drop schematics.'));
      const f = el('forts'); FORTS.forEach((F, i) => f.appendChild(el('fort' + (i < m.best ? ' won' : i === m.best ? ' on' : ''), `<b>${ROMAN[i]}</b><span>${i <= m.best ? F.name : 'LOCKED'}</span>${i === m.best ? bossIc(F) : icon(i < m.best ? 'check' : 'lock')}`))); side.appendChild(f); return;
    }
    const t = TRACKS[n.t], got = on.has(n.id), way = got ? [] : wayTo(m, n.id), cost = wayCost(way), poor = cost > m.sch, full = new Set([...on, ...way]), have = level(m, n.t);
    dots[n.id].classList.add('sel'); for (const id of way) dots[id].classList.add('way'); lines.forEach(([a, b], i) => { if (way.includes(b) && full.has(a)) L[i].classList.add('way'); });
    side.append(el('wh ' + n.k, `${icon(t.ic)}<b>${t.name}${t.cost.length > 1 ? ' ' + n.n : ''}</b>`), el('wway', t.what));
    if (n.t === 'scan') side.appendChild(el('scanl', SCANS.slice(1).map((x, i) => `<div class="${i < have ? 'on' : i < n.n ? 'nx' : ''}"><b>${i + 1}</b>${x}</div>`).join('')));
    else side.appendChild(el('wfx', got ? t.fx(n.n) : `<div class="was">${t.fx(have)}</div><div>\u2192 ${t.fx(n.n)}</div>`));
    if (got) { side.appendChild(el('wgot', icon('check') + 'Unlocked')); return; }
    if (way.length > 1) side.appendChild(el('wway', `${way.length} upgrades on the way`));
    const q = el('price wbuy' + (poor ? ' no poor' : ''), `<b>UNLOCK${way.length > 1 ? ' ' + way.length : ''}</b><span>${icon('schem')}${cost}</span>`); ui._on(q, () => { if (poor) return ui.toast(`${cost - m.sch} schematics short`, 'warn', 1600); if (ui.h.onBuyUp(n.id)) sfx('loot', 0.7); ui._renderMenu(); }); side.appendChild(q);
  };
  const pick = (id) => { V.sel = V.sel === id ? null : id; detail(); }; row.append(box, side); M.appendChild(row); pane.start(pick); detail();
}

// how hard the run is; each fortress taken opens the next
export function diffPick(ui) {
  const S = ui.state, m = ui.h.meta(), r = el('diffp'); S.diff = Math.max(1, Math.min(m.best + 1, 3, S.diff || m.best + 1));
  for (let i = 1; i <= 3; i++) { const ok = i <= m.best + 1, b = el('segb' + (S.diff === i ? ' on' : '') + (ok ? '' : ' off'), ok ? ROMAN[i - 1] : icon('lock')); if (ok) ui._on(b, () => { S.diff = i; ui._renderMenu(); }); r.appendChild(b); }
  r.appendChild(el('dfn', `<small>DIFFICULTY ${ROMAN[S.diff - 1]}</small><b>${fortFor(S.diff).name}</b>`)); return r;
}

export function holdGauge(ui) {
  const S = ui.state, c = ui.h.onCargo(), b = el('holdg' + (c.over ? ' over' : ''), `${icon('hold')}<div><b>${t1(c.load)}<small>/${c.cap} t</small></b><u><s style="width:${Math.min(100, c.load / c.cap * 100)}%"></s></u></div>`);
  ui._on(b, () => { S.cargo = !S.cargo; S.node = null; S.sure = null; ui._renderMenu(); }); return b;
}
export function cargoPanel(ui) {
  const S = ui.state, p = S.profile, c = ui.h.onCargo(), P = el('npanel cargo'), body = el('npb'); ui._on(P, () => {});
  body.appendChild(el('cgh' + (c.over ? ' over' : ''), c.over ? `<b>${t1(c.over)} t TOO HEAVY</b><small>Scrap gear or a mech, or sell at a store.</small>` : `<b>HOLD</b><small>${t1(c.cap - c.load)} t free</small>`));
  const row = (html, w, label, id, go) => { const sure = S.sure === id, r = el('cgr', `<div>${html}</div><em>${t1(w)} t</em>`); if (label) { const b = el('cgb' + (sure ? ' sure' : ''), sure ? 'SURE?' : label); ui._on(b, () => { if (!sure) S.sure = id; else { S.sure = null; go(); sfx('door', 0.5); if (!p.owned.includes(S.chassis)) S.chassis = p.owned[0]; } S.cgS = body.scrollTop; ui._renderMenu(); }); r.appendChild(b); } body.appendChild(r); };
  for (const cid of p.owned) row(mechTag(cid, mechOf(p, cid)) + (p.owned.length > 1 ? `<small>${icon('scrap')}+${ui.h.gearWorth(cid)}</small>` : ''), mechLoad(p, cid), p.owned.length > 1 ? 'SCRAP' : '', cid, () => ui.h.onLeaveMech(cid));
  const free = p.stash.filter(x => !(x.type === 'weapon' ? weaponLoc(p, x.id) : enabledOn(p, x.id))).sort((a, b) => a.rarity - b.rarity || (b.weight || 0) - (a.weight || 0));
  if (free.length) body.appendChild(el('role', 'LOOSE GEAR'));
  for (const it of free) row(`<span style="color:${RARITY[it.rarity].color}">${esc(it.name)}</span><small>${icon('scrap')}+${ui.h.onWorth(it).val}</small>`, it.weight || 0, ui.h.onWorth(it).shop ? 'SELL' : 'SCRAP', it.id, () => ui.h.onJettison(it.id));
  P.appendChild(body); requestAnimationFrame(() => { body.scrollTop = S.cgS || 0; }); return P;
}

// the squad screen: who leads, who follows, what waits inside
export function renderSiege(ui, W0) {
  const S = ui.state, p = S.profile, camp = p.camp, F = fortFor(camp.diff || 1), own = p.owned; W0.style.setProperty('--env', ENVS[F.env].color);
  if (!S.squad) S.squad = own.slice(0, 5); S.squad = S.squad.filter(c => own.includes(c)); if (!S.squad.length) S.squad = [own[0]];
  const box = el('siege'), L = el('sgl scroll'), R = el('sgr'), over = ui.h.onCargo().over > 0;
  L.appendChild(el('role', `YOUR SQUAD ${S.squad.length}/5`));
  for (const cid of own) {
    const at = S.squad.indexOf(cid), r = el('sqm' + (at === 0 ? ' lead' : at > 0 ? ' on' : ''), `${icon('mechs')}${mechTag(cid, mechOf(p, cid))}<small>${SIZE_NAME[CHASSIS[cid].size]}</small>`), b = el('cgb', at === 0 ? 'LEAD' : at > 0 ? 'MAKE LEAD' : 'JOIN');
    ui._on(r, () => { if (at < 0) { if (S.squad.length < 5) S.squad.push(cid); } else if (S.squad.length > 1) S.squad.splice(at, 1); ui._renderMenu(); });
    ui._on(b, () => { if (at > 0) { S.squad.splice(at, 1); S.squad.unshift(cid); } else if (at < 0 && S.squad.length < 5) S.squad.push(cid); ui._renderMenu(); }); r.appendChild(b); L.appendChild(r);
  }
  R.innerHTML = `<div class="sgi">${bossIc(F)}<div><small>FORTRESS ${ROMAN[(camp.diff || 1) - 1]}</small><h3>${F.name}</h3><p style="color:${FAC_NAME[F.faction][1]}">${F.kind} \u00b7 ${F.rooms.length} rooms</p></div></div><p class="sgd">${F.desc}</p>${ui.h.perks().scan > 4 ? mechNames(fortMechs(F)) : mechRow(fortRoster(F), true)}<p class="sgn">If your mech falls, you take over the next one.</p>`;
  const go = el('deploy' + (over ? ' off' : ''), over ? 'HOLD TOO HEAVY' : 'ASSAULT'); ui._on(go, () => { if (over) { S.cargo = true; ui._renderMenu(); return; } p.lastChassis = S.squad[0]; ui.h.onSiege(S.squad[0], S.squad.slice(1)); }); R.appendChild(go);
  box.append(L, R); W0.appendChild(box);
}
