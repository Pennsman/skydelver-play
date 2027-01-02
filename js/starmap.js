// Campaign screens: star map, store, garage, abort card and campaign results. `ui` is the UI instance (ui.js); state in ui.state, handlers in ui.h.
import { CHASSIS, RARITY, mechOf, mechRarity, GEAR_UP_MAX, gearUpCost, upgradeGear, ENEMY_KINDS, MECH_WT, canUpgrade, statLines, enabledItems, enabledOn, weaponItems, superItem, weaponLoc, makeRng } from './data.js';
import { FAC_NAME, forceOf, missionFor, condOf, ENVS, ACT_BOSSES, FUEL_NEED, curAct, nodeById, reachable, canJump, actBossDown, services, dockKey, mechsOf, likelyFoes } from './campaign.js';
import { icon, hasIcon } from './icons.js';
import { sfx } from './audio.js';
import { drawPlace } from './places.js';
import { renderSkills, skillCount } from './skillui.js';
import { holdGauge, cargoPanel, renderSiege } from './shuttleui.js';
import { fortFor } from './fortress.js';

const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (cls, html = '', tag = 'div') => { const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e; };
const FEAT = { depot: ['Depot', 'Three parts, better odds'], fuel: ['Fuel', '1 cell'], boss: ['Boss', 'Best parts, 5 schematics'], mechport: ['Mech port', 'A mech to claim'], store: ['Store', 'Trade once cleared'], garage: ['Garage', 'Upgrade once cleared'] };
const ROMAN = ['I', 'II', 'III'];
const DCOL = ['#8fbf5a', '#d8c04a', '#f09a38', '#ee5a30', '#e0305a'];
const dLevel = (d) => Math.max(1, Math.min(5, Math.ceil(d / 20)));
const skulls = (d) => { const n = dLevel(d); return `<span class="skulls" style="--c:${DCOL[n - 1]}">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}">${icon('skull')}</i>`).join('')}</span>`; };
const cells = (n, need = FUEL_NEED) => `<span class="cells">${Array.from({ length: Math.max(need, Math.min(n, 6)) }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const foe = (k) => esc((ENEMY_KINDS[k] || {}).label || k);
// exactly which mechs: the best scan grade. kinds = ['mech_anvil', ...], heaviest first
export const mechNames = (kinds) => { const c = new Map(); for (const k of kinds) c.set(k, (c.get(k) || 0) + 1); return kinds.length ? `<div class="mnames">${[...c].map(([k, n]) => `<span class="w${MECH_WT[k] - 1}">${icon('mechs')}${foe(k)}${n > 1 ? ' \u00d7' + n : ''}</span>`).join('')}</div>` : ''; };
const nodeIcon = (n) => (n.actBoss ? n.boss : null);

export function mechTag(cid, mech) { const r = RARITY[mechRarity(cid, mech)]; return `<span class="mtag" style="--c:${r.color}"><b>${esc(CHASSIS[cid].name)}</b><small>${r.name}</small></span>`; }

// ------------------------------------------------------------------ star map
export function renderMap(ui, M) {
  const S = ui.state, p = S.profile, camp = p.camp, A = curAct(camp), key = dockKey(camp);
  if (S.mapKey !== key) { S.mapKey = key; S.node = null; S.mapX = null; const c = camp.pos && nodeById(camp, camp.pos); if (c && c.actBoss && canJump(camp)) S.node = 'jump'; }
  const W0 = el('smap'); W0.style.setProperty('--env', ENVS[A.env].color); M.appendChild(W0);
  W0.appendChild(strip(ui, camp, A));
  if (camp.siege) { renderSiege(ui, W0); if (S.cargo) W0.appendChild(cargoPanel(ui)); return; }

  const reach = new Set(reachable(camp).map(n => n.id)), by = new Map(A.nodes.map(n => [n.id, n])), open = new Set(reach);
  for (const n of A.nodes) if (open.has(n.id)) n.next.forEach(id => open.add(id));   // nodes come sorted by column
  if (S.node && S.node !== 'jump' && !by.has(S.node)) S.node = null;
  if (S.node === 'jump' && !canJump(camp)) S.node = null;
  const sel = S.node === 'jump' ? null : by.get(S.node);

  const vp = el('scroll mapvp'), inner = el('mapin'); vp.appendChild(inner); W0.appendChild(vp);
  const vw = Math.max(320, vp.clientWidth), H = Math.max(180, vp.clientHeight), cols = Math.max(...A.nodes.map(n => n.col)) + 1;
  const K = parseFloat(getComputedStyle(W0).getPropertyValue('--k')) || 1, L = 46 * K, W = Math.max(vw, L + 14 + cols * 82 * K), cw = (W - L - 14) / cols, top = 50 * K, lh = (H - top - 6) / 4;
  const pt = (n) => n.actBoss ? [L + (n.col + 0.5) * cw - 4, top + lh * 2] : [L + (n.col + 0.5) * cw + (n.x - (n.col + 0.5) / cols) * W * 0.4, top + (n.lane + 0.5) * lh + (n.y - (n.lane + 0.5) / 4) * lh * 0.9];
  const pos = new Map(A.nodes.map(n => [n.id, pt(n)])), land = [20 * K, top + lh * 2];
  const links = []; for (const n of A.nodes) for (const id of n.next) links.push([pos.get(n.id), pos.get(id), n.id, id]);
  for (const n of A.nodes) if (n.col === 0) links.push([land, pos.get(n.id), null, n.id]);

  // the place itself: drawn once per act and size, then reused
  const ak = [A.env, camp.seed, camp.act, W | 0, H | 0].join();
  if (!ui._place || ui._place.key !== ak) { const cv = document.createElement('canvas'), d = Math.min(2, window.devicePixelRatio || 1); cv.width = W * d; cv.height = H * d; const g = cv.getContext('2d'); g.scale(d, d); drawPlace(g, W, H, A.env, makeRng(camp.seed + camp.act * 991 + 5), [...pos.values()], links, land, K); cv.style.width = W + 'px'; cv.style.height = H + 'px'; ui._place = { key: ak, cv }; }
  inner.appendChild(ui._place.cv);

  const done = (id) => id === null || by.get(id).done, cur = camp.pos;
  // travelled route = cleared nodes in column order
  const path = A.nodes.filter(n => n.done).map(n => n.id), trail = new Set(); [null, ...path].forEach((id, i, a) => { if (i) trail.add(a[i - 1] + '>' + id); });
  const kind = (a, b) => (trail.has(a + '>' + b) ? 'was' : (a || null) === (cur || null) && reach.has(b) ? 'next' : open.has(b) && (a === null ? !cur : open.has(a)) ? 'open' : 'shut');
  const line = links.map(([a, b, ia, ib]) => { const mx = (a[0] + b[0]) / 2, k = kind(ia, ib); return [k, `M${a[0].toFixed(1)} ${a[1].toFixed(1)}C${mx.toFixed(1)} ${a[1].toFixed(1)} ${mx.toFixed(1)} ${b[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`]; });
  const order = ['shut', 'open', 'was', 'next'].map(k => [k, line.filter(l => l[0] === k).map(l => l[1]).join('')]).filter(x => x[1]);
  inner.appendChild(el('', `<svg class="links" width="${W}" height="${H}" aria-hidden="true">${order.map(([k, d]) => `<path class="under" d="${d}"/><path class="${k}" d="${d}"/>`).join('')}</svg>`)).className = 'linkw';

  const dock = el('landing' + (cur ? '' : ' here'), icon(cur ? 'pad' : 'ship')); dock.style.left = land[0] + 'px'; dock.style.top = land[1] + 'px'; inner.appendChild(dock);
  if (!cur) for (const [id, dy] of [['store', -44], ['garage', 44]]) {   // every map starts at a port with both
    const b = el('landing svcp', icon(id)); b.style.left = land[0] + 'px'; b.style.top = land[1] + dy * K + 'px'; b.setAttribute('role', 'button'); b.setAttribute('aria-label', id);
    ui._on(b, () => { S.tab = id; S.node = null; S.cargo = false; S.svcMsg = ''; S.svcScroll = 0; ui._renderMenu(); }); inner.appendChild(b);
  }
  for (const n of A.nodes) {
    const [x, y] = pos.get(n.id), st = n.id === cur ? 'cur' : n.done ? 'done' : reach.has(n.id) ? 'reach' : open.has(n.id) ? 'open' : 'shut', lv = dLevel(n.difficulty);
    const b = el(`node ${st}${n.actBoss ? ' act' : ''}${S.node === n.id ? ' sel' : ''}`); b.dataset.id = n.id; b.style.cssText = `left:${x}px;top:${y}px;--d:${DCOL[lv - 1]};--i:${n.col}${n.faction ? ';border-left:3px solid ' + FAC_NAME[n.faction][1] : ''}`;
    const ros = missionFor(camp, n.id).roster, fe = n.actBoss ? icon(nodeIcon(n)) : n.features.map(f => `<i class="f-${f}">${icon(f)}</i>`).join('') || '<u></u>';
    b.innerHTML = `<div class="fe">${fe}</div><div class="nn"><span>${icon('len')}${n.length}</span></div>${mechRow(ros)}<div class="dl">${[1, 2, 3, 4, 5].map(i => `<s class="${i <= lv ? 'on' : ''}"></s>`).join('')}</div>${st === 'cur' ? `<div class="mk">${icon('ship')}</div>` : st === 'done' ? `<div class="mk">${icon('check')}</div>` : ''}`;
    b.setAttribute('role', 'button'); b.setAttribute('aria-label', `${n.name}, length ${n.length}, mechs: ${ros[0]} light, ${ros[1]} medium, ${ros[2]} heavy`);
    ui._on(b, () => { S.cargo = false; S.node = S.node === n.id ? null : n.id; S.mapX = vp.scrollLeft; ui._renderMenu(); });
    inner.appendChild(b);
  }
  let panel = null;
  if (S.cargo) panel = cargoPanel(ui); else if (S.node === 'jump') panel = jumpPanel(ui, camp); else if (sel) panel = nodePanel(ui, camp, sel, reach.has(sel.id), open.has(sel.id));
  if (panel) W0.appendChild(panel);
  const pw = panel ? Math.round(panel.getBoundingClientRect().width) : 0; inner.style.width = W + pw + 'px'; if (W + pw <= vw + 1) inner.style.width = W + 'px';
  ui._on(inner, () => { if (S.node || S.cargo) { S.node = null; S.cargo = false; S.mapX = vp.scrollLeft; ui._renderMenu(); } });
  // keep the selected node (or the ship) in the part of the map that is visible
  const fx = sel ? pos.get(sel.id)[0] : cur ? pos.get(cur)[0] : 0, vis = vw - pw, first = S.mapX == null;
  vp.scrollLeft = first ? 0 : S.mapX;
  let to = vp.scrollLeft; if (fx - 50 * K < to) to = fx - 60 * K; else if (fx + 50 * K > to + vis) to = fx + 60 * K - vis; else if (first && W > vis) to = fx - vis * 0.35;
  if (Math.abs(to - vp.scrollLeft) > 1) { if (first) vp.scrollLeft = to; else vp.scrollTo({ left: to, behavior: 'smooth' }); }
  S.mapX = Math.max(0, to);
  vp.addEventListener('scroll', () => { S.mapX = vp.scrollLeft; }, { passive: true });
  dragScroll(vp);
  if (!ui._mapRO && window.ResizeObserver) { ui._mapRO = new ResizeObserver(() => { const m = ui.el.menu, v = m.querySelector('.mapvp'); if (v && !m.classList.contains('hidden') && ui._mapSz !== v.clientWidth + 'x' + v.clientHeight) { ui._mapSz = v.clientWidth + 'x' + v.clientHeight; ui._renderMenu(); } }); ui._mapRO.observe(ui.root); }
  ui._mapSz = vp.clientWidth + 'x' + vp.clientHeight;
}
function dragScroll(sc) {   // mouse only: wheel and drag (touch scrolls natively)
  let d = null, moved = false;
  sc.addEventListener('wheel', (e) => { if (sc.scrollWidth > sc.clientWidth + 2) { e.preventDefault(); sc.scrollLeft += e.deltaY || e.deltaX; } }, { passive: false });
  sc.addEventListener('pointerdown', (e) => { moved = false; if (e.pointerType === 'mouse') d = { x: e.clientX, l: sc.scrollLeft }; });
  sc.addEventListener('pointermove', (e) => { if (!d) return; if (!e.buttons) { d = null; return; } const dx = e.clientX - d.x; if (Math.abs(dx) > 6) moved = true; if (moved) sc.scrollLeft = d.l - dx; });
  sc.addEventListener('pointerup', () => { d = null; });
  sc.addEventListener('click', (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } }, true);
}

// store and garage: their own tabs, open only where the current site has one
export function renderService(ui, M, id) {
  const W0 = el('smap svc'), here = services(ui.state.profile.camp)[id]; M.appendChild(W0);
  if (!here && id === 'garage') { ui.state.garTab = 'mech'; renderGarage(ui, W0); return; }   // no garage here: the webs can still be read
  if (!here) { W0.appendChild(el('nosvc', `${icon(id)}<b>No ${id} at this site</b><small>Clear a site marked ${icon(id)} on the map.</small>`)); return; }
  const s = el('mstrip'); svcBar(ui, s, id === 'store' ? 'storeTab' : 'garTab', id === 'store' ? [['buy', 'BUY'], ['sell', 'SELL']] : [['mech', 'MECH'], ['gear', 'GEAR']]); W0.appendChild(s);
  if (id === 'store' && ui.state.storeTab === 'buy' && ui.h.canRestock()) { const b = el('segb rest', icon('loot') + 'NEW DELIVERY'); ui._on(b, () => { ui.h.onRestock(); sfx('loot', 0.7); ui.state.svcScroll = 0; ui._renderMenu(); }); s.appendChild(b); }
  if (id === 'store') renderStore(ui, W0); else renderGarage(ui, W0);
}

function strip(ui, camp, A) {
  const S = ui.state, s = el('mstrip');
  s.appendChild(el('acts3', ROMAN.map((r, i) => `<i class="${i < camp.act || camp.won || camp.siege ? 'past' : i === camp.act ? 'on' : ''}">${r}</i>`).join('')));
  const F = fortFor(camp.diff || 1); s.appendChild(el('place', `<b>${esc(camp.siege ? F.name : A.name)}</b><small>${esc(camp.siege ? F.kind : A.kind)}</small>`));
  s.appendChild(holdGauge(ui));
  if (camp.siege) { /* the siege screen says the rest */ } else if (camp.act === 2) s.appendChild(el('goal' + (camp.won ? ' won' : ''), camp.won ? icon('trophy') + '<span>WON</span>' : icon(A.nodes[A.nodes.length - 1].boss) + '<span>LAST BOSS<small>Then the fortress</small></span>'));
  else if (canJump(camp)) { const j = el('jumpb', `${cells(camp.fuel)}<b>JUMP</b>`); ui._on(j, () => { S.cargo = false; S.node = S.node === 'jump' ? null : 'jump'; ui._renderMenu(); }); s.appendChild(j); }
  else s.appendChild(el('fuelg', `${icon('fuel')}${cells(camp.fuel)}<b>${camp.fuel}/${FUEL_NEED}</b>`));
  return s;
}

// which mech goes: tap to cycle through the ones you own
function mechPick(ui) {
  const S = ui.state, own = S.profile.owned || [], b = el('mpick', `${icon('mechs')}${mechTag(S.chassis, mechOf(S.profile, S.chassis))}${own.length > 1 ? `<em>${own.indexOf(S.chassis) + 1}/${own.length} \u203A</em>` : ''}`);
  if (own.length > 1) ui._on(b, () => { S.chassis = own[(own.indexOf(S.chassis) + 1) % own.length]; ui._renderMenu(); });
  return b;
}
// light, medium and heavy mechs at a site; the icon grows with the weight
export const mechRow = (r, big) => `<div class="mw${big ? ' big' : ''}">${['LIGHT', 'MEDIUM', 'HEAVY'].map((l, i) => `<span class="w${i}${r[i] ? '' : ' no'}">${icon('mechs')}<b>${r[i]}</b>${big ? `<small>${l}</small>` : ''}</span>`).join('')}</div>`;
function nodePanel(ui, camp, n, can, ahead) {
  const S = ui.state, P = el('npanel'), body = el('npb'), lv = dLevel(n.difficulty);
  const fact = (ic, v, l) => `<div>${icon(ic)}<b>${v}</b><small>${l}</small></div>`;
  const cond = condOf(n, camp.acts[camp.act].env), scan = n.done ? 0 : ui.h.perks().scan, seen = scan ? ui.h.onScout(n.id) : null;   // what the shuttle's scanners add, grade by grade
  const bl = n.actBoss ? [[n.boss, 'Act boss', { colossus: 'A smaller one hides inside', hivelord: 'Never stops launching fliers', phantom: 'Illusions. Flees twice' }[n.boss]], camp.act < 2 ? ['fuel', 'Fuel', '3 cells'] : ['len', fortFor(camp.diff || 1).name, 'Opens the way in']] : n.features.map(f => [f, ...FEAT[f]]);
  for (const b of bl) { if (b[0] === 'boss' && !n.actBoss && scan >= 1 && n.boss) b[1] = foe(n.boss); if (b[0] === 'mechport' && scan >= 3 && seen.port) { const q = RARITY[seen.port.rarity]; b[1] = esc(CHASSIS[seen.port.cid].name); b[2] = `<span style="color:${q.color}">${q.name}</span> mech to claim`; } if (b[0] === 'store' && scan >= 4 && seen.stock) b[2] = seen.stock.slice().sort((x, y) => y.rarity - x.rarity).map(it => `<span style="color:${RARITY[it.rarity].color}">${esc(it.name)}</span>`).join(', '); }
  body.innerHTML = `<h3>${esc(n.name)}</h3><div class="nhead">${n.faction ? `<div class="role" style="color:${FAC_NAME[n.faction][1]}">${FAC_NAME[n.faction][0]}${forceOf(n) ? ' \u00b7 ' + forceOf(n).name : ''}</div>` : ''}<div class="nfacts">${fact('len', n.length, 'LENGTH')}${scan >= 1 ? fact('kills', mechsOf(n), 'FOES') : ''}</div></div>${scan >= 5 ? mechNames(seen.m.mechKinds) || '<div class="mnames none">No mechs here</div>' : mechRow(missionFor(camp, n.id).roster, true)}${scan >= 2 && n.faction ? `<div class="likely"><small>MOSTLY</small>${likelyFoes(seen.m).map(foe).join(', ')}</div>` : ''}<div class="ndiff" style="--c:${DCOL[lv - 1]}"><small>DIFFICULTY</small>${skulls(n.difficulty)}<b>${n.difficulty}</b></div>${cond ? `<div class="nfeat cond">${icon(cond.ic)}<div><b>${cond.name}</b><small>${cond.desc}</small></div></div>` : ''}${bl.map(([i, t, d]) => `<div class="nfeat f-${i}">${icon(i)}<div><b>${t}</b><small>${d}</small></div></div>`).join('')}`;
  if (can && cond && bl.length > 1 && scan < 3) { body.classList.add('tight'); const two = el('two'); two.append(...body.querySelectorAll('.nfeat:not(.cond)')); body.appendChild(two); }
  const ft = el('npf');
  if (can) { ft.appendChild(mechPick(ui)); const over = ui.h.onCargo().over > 0, d = el('deploy' + (over ? ' off' : ''), over ? 'TOO HEAVY' : 'DEPLOY'); ui._on(d, () => { if (over) { S.cargo = true; ui._renderMenu(); return; } S.profile.lastChassis = S.chassis; ui.h.onDeployNode && ui.h.onDeployNode(n.id, S.chassis); }); ft.appendChild(d); }
  else ft.appendChild(el('nstate' + (n.done ? ' ok' : ''), n.done ? icon('check') + 'CLEARED' : ahead ? icon('len') + 'AHEAD' : icon('lock') + 'OUT OF REACH'));
  P.append(body, ft); ui._on(P, () => {}); return P;
}
function jumpPanel(ui, camp) {
  const nx = camp.acts[camp.act + 1], P = el('npanel jp'), left = curAct(camp).nodes.some(n => n.actBoss && !n.done); P.style.setProperty('--env', ENVS[nx.env].color);
  P.appendChild(el('npb', `<div class="role">ACT ${ROMAN[camp.act + 1]}</div><h3>${esc(nx.name)}</h3><p>${esc(nx.kind)}</p><div class="jcost">${icon('fuel')}<b>\u2212${FUEL_NEED}</b><small>${camp.fuel - FUEL_NEED} left</small></div>${left ? `<div class="nfeat">${icon('jump')}<div><b>Skips the boss</b><small>No way back</small></div></div>` : ''}<div class="nfeat">${icon('store')}<div><b>Store and garage</b><small>Open on arrival</small></div></div>`));
  const ft = el('npf'), over = ui.h.onCargo().over > 0 && !actBossDown(camp), d = el('deploy' + (over ? ' off' : ''), over ? 'TOO HEAVY' : 'JUMP'); ui._on(d, () => { if (over) { S.cargo = true; ui._renderMenu(); } else doJump(ui, camp, nx); }); ft.appendChild(d); P.appendChild(ft); ui._on(P, () => {}); return P;
}
function doJump(ui, camp, nx) {
  if (ui._jumping) return; const ok = ui.h.onJump && ui.h.onJump(); if (!ok) return;
  ui._jumping = true; sfx('extract');
  const o = el('jumpfx', `<canvas></canvas><div class="jt"><small>ACT ${ROMAN[camp.act]}</small><b>${esc(nx.name)}</b><em>${esc(nx.kind)}</em></div>`); o.style.setProperty('--env', ENVS[nx.env].color); ui.root.appendChild(o);
  const cv = o.firstChild, W = cv.width = o.clientWidth, H = cv.height = o.clientHeight, g = cv.getContext('2d'), t0 = performance.now(), T = 2300, st = Array.from({ length: 170 }, () => [Math.random() * 6.283, Math.random(), 0.4 + Math.random()]);
  const calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; let last = t0;
  const end = () => { if (!o.isConnected || o.classList.contains('out')) return; o.classList.add('out'); ui._jumping = false; setTimeout(() => o.remove(), 420); };
  const step = (now) => {
    if (!o.isConnected) return; const k = Math.min(1, (now - t0) / T), dt = Math.min(0.05, (now - last) / 1000); last = now;
    const v = 0.15 + Math.pow(Math.sin(Math.min(1, k * 1.25) * Math.PI), 2) * 3.2, R = Math.hypot(W, H) / 2;
    g.fillStyle = 'rgba(8,5,3,.35)'; g.fillRect(0, 0, W, H); g.lineCap = 'round';
    for (const s of st) { const a = s[1]; s[1] += dt * v * s[2] * (0.15 + s[1]); if (s[1] > 1) { s[1] = Math.random() * 0.1; continue; } const c = Math.cos(s[0]), q = Math.sin(s[0]), b = Math.max(0, a - v * 0.05 * a); g.strokeStyle = s[2] > 1.1 ? '#ffd08a' : '#ffffff'; g.globalAlpha = Math.min(1, a * 1.6); g.lineWidth = 0.6 + a * 2; g.beginPath(); g.moveTo(W / 2 + c * b * R, H / 2 + q * b * R); g.lineTo(W / 2 + c * s[1] * R, H / 2 + q * s[1] * R); g.stroke(); }
    g.globalAlpha = 1; if (k < 1) requestAnimationFrame(step);
  };
  if (!calm) requestAnimationFrame(step);
  setTimeout(() => { ui.state.node = null; ui.state.tab = 'dungeon'; ui._renderMenu(); }, 500); setTimeout(end, calm ? 900 : T);
  o.addEventListener('click', (e) => { e.stopPropagation(); if (performance.now() - t0 > 700) end(); });
}

// ------------------------------------------------------------------ store
const priceBtn = (cost, scrap, label, on) => el('price' + (on ? '' : ' no') + (cost > scrap ? ' poor' : ''), `<b>${label}</b><span>${icon('scrap')}${cost}</span>`);
const msgLine = (S) => el('smsg', S.svcMsg ? esc(S.svcMsg) : '');
function segs(ui, key, list) {
  const S = ui.state, r = el('segs'); for (const [id, t] of list) { const b = el('segb' + (S[key] === id ? ' on' : ''), t); ui._on(b, () => { S[key] = id; S.sellSure = null; S.svcMsg = ''; S.svcScroll = 0; ui._renderMenu(); }); r.appendChild(b); }
  return r;
}
function svcBar(ui, bar, key, list) {
  const S = ui.state; if (!S[key]) S[key] = list[0][0];
  bar.append(segs(ui, key, list), msgLine(S));
}
function keepScroll(ui, sc) { const S = ui.state; sc.scrollTop = S.svcScroll || 0; sc.addEventListener('scroll', () => { S.svcScroll = sc.scrollTop; }, { passive: true }); }
const act = (ui, res) => { const S = ui.state; S.svcMsg = res && res.ok === false ? res.reason || 'Not possible' : ''; if (!S.svcMsg) sfx('loot', 0.5); ui._renderMenu(); };

function renderStore(ui, W0) {
  const S = ui.state, p = S.profile;
  const free = p.stash.filter(x => !(x.type === 'weapon' ? weaponLoc(p, x.id) : enabledOn(p, x.id)));
  const g = el('scroll sgrid'); W0.appendChild(g);
  const card = (it, btn, sold) => { const d = el('sitem' + (sold ? ' sold' : ''), `<div class="ib">${ui._itemHtml(it, true)}</div>`); d.style.setProperty('--c', RARITY[it.rarity].color); d.appendChild(btn); g.appendChild(d); };
  if (S.storeTab === 'buy') {
    const stock = (ui.h.onStore && ui.h.onStore()) || []; if (!stock.length) g.appendChild(el('empty-note', 'Shelves are empty.'));
    for (const it of stock) {
      const c = ui.h.onPrice(it), b = it.sold ? el('price no', '<b>SOLD</b>') : priceBtn(c, p.scrap, 'BUY', c <= p.scrap);
      if (!it.sold) ui._on(b, () => act(ui, c > p.scrap ? { ok: false, reason: `${c - p.scrap} scrap short` } : ui.h.onBuy && ui.h.onBuy(it.id))); card(it, b, it.sold);
    }
  } else {
    if (!free.length) g.appendChild(el('empty-note', 'Nothing spare to sell.'));
    for (const it of free.sort((a, b) => b.rarity - a.rarity || b.value - a.value)) {
      const sure = S.sellSure === it.id, b = el('price' + (sure ? ' sure' : ''), `<b>${sure ? 'SURE?' : 'SELL'}</b><span>${icon('scrap')}+${ui.h.onWorth(it).val}</span>`);
      ui._on(b, () => { if (!sure) { S.sellSure = it.id; ui._renderMenu(); return; } S.sellSure = null; S.svcMsg = ''; sfx('loot', 0.5); ui._call('onSell', it.id); }); card(it, b);
    }
  }
  keepScroll(ui, g);
}

// ------------------------------------------------------------------ garage
const pips = (n, max) => `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
function renderGarage(ui, W0) {
  const S = ui.state, p = S.profile, cid = S.chassis;
  if (S.garTab === 'mech') {
    const row = el('garm'), rail = el('scroll grail'), here = services(p.camp).garage;
    for (const id of p.owned || Object.keys(CHASSIS)) { const b = el('gchip' + (id === cid ? ' on' : ''), mechTag(id, mechOf(p, id)) + skillCount(id, mechOf(p, id))); ui._on(b, () => { S.chassis = id; S.svcMsg = ''; ui._renderMenu(); }); rail.appendChild(b); }
    row.append(rail, ...renderSkills(ui, cid, here ? (id) => act(ui, ui.h.onUpgradeMech && ui.h.onUpgradeMech(cid, id)) : null)); W0.appendChild(row); return;
  }
  const g = el('scroll sgrid'); W0.appendChild(g);
  const on = (it) => (it.type === 'weapon' ? (weaponLoc(p, it.id) || {}).cid : enabledOn(p, it.id)) || null, rank = (o) => (o === cid ? 0 : o ? 1 : 2);
  const list = p.stash.filter(canUpgrade).map(it => [it, on(it)]).sort((a, b) => rank(a[1]) - rank(b[1]) || b[0].rarity - a[0].rarity);
  if (!list.length) g.appendChild(el('empty-note', 'No gear yet.'));
  for (const [it, own] of list) {
    const r = RARITY[it.rarity], lv = it.lvl | 0, max = lv >= GEAR_UP_MAX, cost = ui.h.garCost(gearUpCost(it)), cp = JSON.parse(JSON.stringify(it)); if (!max) upgradeGear(cp);
    const label = (s) => s.replace(/^\S+ /, ''), was = new Map(statLines(it.stats, it.base).map(s => [label(s), s.split(' ')[0]]));
    const diff = max ? statLines(it.stats, it.base).map(s => `<span>${s}</span>`) : statLines(cp.stats, cp.base).filter(s => was.get(label(s)) !== s.split(' ')[0]).map(s => `<span><small>${label(s)}</small> ${was.get(label(s)) || 0} <em>\u2192 ${s.split(' ')[0]}</em></span>`);
    const ic = it.type === 'weapon' || it.type === 'system' ? it.base : it.type === 'shield' ? 'shieldgen' : it.type;
    const d = el('sitem gear', `<div class="ib"><div class="nm" style="color:${r.color}">${icon(hasIcon(ic) ? ic : 'none')} ${esc(it.name)}${ui._lvl(it)}</div><div class="sub">${pips(lv, GEAR_UP_MAX)} ${own ? 'On ' + esc(CHASSIS[own] ? CHASSIS[own].name : own) : 'Stash'}</div><div class="ba">${diff.join('')}</div></div>`); d.style.setProperty('--c', r.color);
    const b = max ? el('price no', '<b>MAX</b>') : priceBtn(cost, p.scrap, 'UPGRADE', cost <= p.scrap);
    if (!max) ui._on(b, () => act(ui, cost > p.scrap ? { ok: false, reason: `${cost - p.scrap} scrap short` } : ui.h.onUpgradeGear && ui.h.onUpgradeGear(it.id))); d.appendChild(b); g.appendChild(d);
  }
  keepScroll(ui, g);
}

// ------------------------------------------------------------------ pause menu: abort with a second tap that shows the price
export function abortCard(ui, body) {
  const S = ui.state, p = S.profile, cid = p.lastChassis || S.chassis, team = (ui.h.team && ui.h.team()) || [cid], c = el('abort'); body.prepend(c);
  const draw = () => {
    c.innerHTML = ''; c.classList.toggle('sure', !!ui._confirmAb);
    if (!ui._confirmAb) { const b = el('btn rd', icon('eject') + ' ABORT'); ui._on(b, () => { ui._confirmAb = true; draw(); }); c.append(b, el('abn', team.length > 1 ? 'Escape for sure. Lose the squad.' : 'Escape for sure. Lose the mech.')); return; }
    const wait = !!(ui.h.canAbort && ui.h.canAbort()), others = (p.owned || []).filter(x => !team.includes(x));
    c.appendChild(el('ablost', `<small>YOU LOSE</small><div>${team.map(x => mechTag(x, mechOf(p, x))).join('')}<span>${icon('autocannon')}Loadout</span><span>${icon('loot')}This haul</span></div>`));
    c.appendChild(el('abnext' + (wait ? '' : ' end'), wait ? `<small>WAITING</small><div>${others.slice(0, 3).map(x => mechTag(x, mechOf(p, x))).join('') || 'Another mech'}${others.length > 3 ? '+' + (others.length - 3) : ''}</div>` : `${icon('skull')}<b>NO MECH LEFT. THE RUN ENDS.</b>`));
    const r = el('abb'), no = el('btn', 'STAY'), yes = el('btn rd solidrd', wait ? 'ABORT' : 'END RUN'); ui._on(no, () => { ui._confirmAb = false; draw(); }); ui._on(yes, () => { ui._confirmAb = false; ui.closePause(true); ui.h.onAbort && ui.h.onAbort(); }); r.append(no, yes); c.appendChild(r); c.scrollIntoView({ block: 'nearest' });
  };
  draw();
}

// ------------------------------------------------------------------ results
const RES = {
  extracted: ['EXTRACTED', 'ok', 'pad'], escaped: ['EJECTED', 'esc', 'eject'], aborted: ['ABORTED', 'ab', 'eject'], dead: ['MECH LOST', 'dead', 'skull'], victory: ['VICTORY', 'win', 'trophy'],
};
export function renderCampaignResult(ui, res) {
  const R = ui.el.result, [title, cls, ic] = RES[res.type] || RES.dead, over = !!res.runOver, win = res.type === 'victory', camp = res.camp;
  const loot = (res.loot || []).slice().sort((a, b) => b.rarity - a.rarity), got = res.type === 'extracted' || win, list = got && loot.length > 0;
  R.classList.remove('hidden');
  const n = (i, v, l) => `<div>${icon(i)}<em data-n="${v | 0}">0</em><small>${l}</small></div>`;
  const sub = { escaped: res.ejector ? 'Your ejection seat fired.' : 'You made it out.', aborted: over ? 'No mech left.' : 'You live. The mech does not.', victory: res.unlocked ? `Difficulty ${ROMAN[res.unlocked - 1]} is open.` : 'The fortress has fallen.', dead: res.fort && !over ? 'The fortress still stands.' : res.ejectRoll ? 'Eject failed.' : '' }[res.type] || '';
  const mechs = [res.mech && `<div class="mcard gain">${icon('mechport')}<small>CLAIMED</small>${mechTag(res.mech.cid, res.mech)}${res.mech.sk ? `<span class="skn">+${res.mech.sk.length}<i> skills</i></span>` : ''}</div>`, ...(res.lostMechs || []).slice(0, 5).map(l => `<div class="mcard lost">${icon('mechs')}<small>LOST</small>${mechTag(l.cid, l)}</div>`)].filter(Boolean).join('');
  const done = camp.acts.reduce((a, x) => a + x.nodes.filter(q => q.done).length, 0);
  R.innerHTML = `<div class="cres ${cls}${list ? ' two' : ''}${over && !win ? ' over' : ''}"><div class="cmain"><div class="cic">${icon(ic)}</div><h2>${over && !win ? 'RUN OVER' : title}</h2>
    <div class="rs">${esc(res.dungeonName || '')}${sub ? `<b>${sub}</b>` : ''}</div>
    ${over || win ? `<div class="acts3 big">${ROMAN.map((r, i) => `<i class="${win || i < camp.act ? 'past' : i === camp.act ? 'on' : ''}">${r}</i>`).join('')}</div>` : ''}
    <div class="row">${n('kills', res.kills, 'KILLS')}${n('scrap', res.scrap, 'SCRAP')}${res.schem ? n('schem', res.schem, 'SCHEMATICS') : ''}${over || win ? n('pad', done, 'SITES') : got ? n('loot', loot.length, 'LOOT') : ''}</div>
    ${got && res.fuel ? `<div class="fgain">${icon('fuel')}<b>+${res.fuel}</b>${cells(camp.fuel)}</div>` : ''}${mechs ? `<div class="mcards">${mechs}</div>` : ''}<div class="acts"></div></div>${list ? '<div class="lootlist"></div>' : ''}</div>`;
  if (list) { const box = R.querySelector('.lootlist'); loot.forEach((it, i) => { const c = RARITY[it.rarity].color, d = el('item rev r' + it.rarity, ui._itemHtml(it)); d.style.setProperty('--c', c); d.style.borderLeftColor = c; d.style.animationDelay = 0.45 + Math.min(i, 10) * 0.11 + 's'; if (it.type === 'weapon') { const ib = ui._infoBtn(it); ib.btn.classList.add('corner'); d.style.position = 'relative'; d.append(ib.btn, ib.panel); } box.appendChild(d); }); }
  const els = [...R.querySelectorAll('[data-n]')], t0 = performance.now() + 250, fin = () => { for (const x of els) x.textContent = x.dataset.n; };
  const step = () => { if (!els[0].isConnected) return; const k = Math.max(0, Math.min(1, (performance.now() - t0) / 900)); for (const x of els) x.textContent = Math.round(x.dataset.n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); }; step(); setTimeout(fin, 1300);
  const b = el('btn solid', win ? 'FINISH' : over ? 'NEW RUN' : 'STAR MAP'); ui._on(b, () => { ui.state.tab = 'dungeon'; (ui.h.onExtractContinue || ui.h.onMenu || (() => {}))(); }); R.querySelector('.acts').appendChild(b);
}
