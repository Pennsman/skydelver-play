// Skydelver UI: HUD, minimap, menus, results. DOM lives in index.html (HUD) and is built here (menu/result).
import { DMG_TYPES, dmgType, CHASSIS, SIZE_NAME, rosterOf, DUNGEONS, RARITY, COMP_TYPES, COMP_ORDER, computeStats, weightOn, enabledItems, enabledOn, statLines, SYSTEMS, defaultGroups, DEFAULT_SYSTEMS,
  WEAPON_NAMES, WEAPON_CLASS, CLASS_LABEL, weaponItems, mountReason, sanitizeWeapons, sysIdsOf, syncGroups, SUPER_NAMES, isSuper, weaponLoc, superItem, chassisFor, mechOf, mechRarity } from './data.js';
import { sfx, unlockAudio } from './audio.js';
import { icon, hasIcon, glyph } from './icons.js';
import { WEAPONS, ABILITIES, missileUses } from './combat.js';
import { abilInfo, abilHtml } from './abiltext.js';
import { treeMods } from './skilltree.js';
import { renderLibrary } from './library.js';
import { renderMap, renderCampaignResult, renderService, abortCard, mechTag } from './starmap.js';
import { renderShuttle, diffPick } from './shuttleui.js';
import { services } from './campaign.js';

const ABIL = {
  shield: 'Shield Bubble', cloak: 'Cloak', dash: 'Dash', repair: 'Repair Burst',
  orbitalStrike: 'Orbital Strike', overdrive: 'Overdrive', sanctuary: 'Sanctuary',
  jumpJets: 'Jump Jets', scan: 'Sensor Sweep', smoke: 'Smoke Screen', sentry: 'Sentry Gun', pounce: 'Pounce', regrow: 'Regrowth', targetLock: 'Target Lock', brace: 'Siege Stance', charge: 'Gore Charge', blink: 'Blink', emberTrail: 'Ember Trail',
  staticVeil: 'Static Veil', phaseShift: 'Phase Shift', gravityWell: 'Gravity Well', tempest: 'Tempest', eclipse: 'Eclipse', supernova: 'Supernova',
  rampage: 'Feral Rampage', deadeye: 'Deadeye',
};
const CLASS_NAME = { machine: 'Mech gun', ascendant: 'Arcane', mutant: 'Bioid growth' };
const MOUNT_TXT = { machine: 'Mounts on Mech chassis and Bioids. Ascendants need the Gun Mount Rig system.', ascendant: 'Mounts on Ascendants. Mech chassis need the Aether Adapter system. Bioids cannot channel it.', mutant: 'Mounts on Bioids. Any other chassis needs the Biograft Harness system.' };
// fallback descriptions for supers whose ability is missing from combat.js ABILITIES
const SUPER_FALLBACK = { rampage: { name: 'Feral Rampage', icon: '\u{1F98D}', drain: 0.12, desc: 'A Bioid frenzy: faster, harder-hitting and resistant to damage while the meter drains.' } };
const CLASS_COL = { machine: '#8fb8d8', ascendant: '#c89cff', mutant: '#9fd47a' };
const gIcon = (id) => icon(id.startsWith('ab:') ? id.slice(3) : id);
const gName = (id) => id.startsWith('ab:') ? (ABIL[id.slice(3)] || id.slice(3)) : (WEAPON_NAMES[id] || id);
const compIcon = (t) => icon(t === 'shield' ? 'shieldgen' : t);
// little blueprint for a site card: a seeded random walk of rooms, so bigger sites visibly sprawl
function sitePlan(n, seed) {
  let s = seed * 9301 + 7; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280, cells = [[0, 0]], used = new Set(['0,0']), links = [];
  for (let g = 0; cells.length < n && g < 900; g++) {
    const f = cells[Math.floor(r() * cells.length)], a = Math.floor(r() * 4), x = f[0] + [1, -1, 0, 0][a], y = f[1] + [0, 0, 1, -1][a];
    if (Math.abs(y) > 2 || used.has(x + ',' + y)) continue; used.add(x + ',' + y); links.push([f, [x, y]]); cells.push([x, y]);
  }
  const xs = cells.map(c => c[0]), x0 = Math.min(...xs), w = Math.max(...xs) - x0, sc = Math.min(20, 170 / (w + 1)), X = (x) => 100 + (x - x0 - w / 2) * sc, ys = cells.map(c => c[1]), ym = (Math.min(...ys) + Math.max(...ys)) / 2, sy = Math.min(sc, 11), Y = (y) => 30 + (y - ym) * sy;
  return `<svg class="plan" viewBox="0 0 200 60" aria-hidden="true">${links.map(([a, b]) => `<path d="M${X(a[0])} ${Y(a[1])}L${X(b[0])} ${Y(b[1])}"/>`).join('')}${cells.map((c, i) => `<rect class="${i === 0 ? 's' : i === cells.length - 1 ? 'e' : ''}" x="${X(c[0]) - sc * 0.32}" y="${Y(c[1]) - sy * 0.32}" width="${sc * 0.64}" height="${sy * 0.64}"/>`).join('')}</svg>`;
}
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const pop = (el) => { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); };

const HARMS = new Set(['orbitalStrike', 'tempest', 'supernova', 'rampage']);   // supers that deal damage themselves
export class UI {
  constructor(root, handlers = {}) {
    this.root = root; this.h = handlers;
    const $ = (id) => root.querySelector('#' + id);
    this.el = {};
    for (const id of ['hud', 'hpFill', 'shFill', 'hpBar', 'hpTxt', 'heatBar', 'heatFill', 'heatClaim', 'heatGlow', 'heatOver', 'heatTxt', 'heatLbl', 'dName', 'dScrap', 'dLoot',
      'bossBar', 'bossFill', 'bossName', 'bossTxt', 'toasts', 'minimap', 'vignette', 'lowhp', 'menu', 'result',
      'btnUtility', 'menuBtn', 'pause', 'dLeft', 'dFuel', 'dPort', 'padLock', 'squad']) this.el[id] = $(id);
    this.cache = {};
    this.btns = {};
    for (const k of ['Utility']) {
      const b = this.el['btn' + k];
      const cdEl = b.querySelector('.cd'); if (cdEl) cdEl.remove();   // toggle systems: no cooldown sweep
      const up = document.createElement('div'); up.className = 'up'; b.appendChild(up);
      const lk = document.createElement('div'); lk.className = 'lock'; b.appendChild(lk);
      const st = document.createElement('div'); st.className = 'st'; b.appendChild(st);
      this.btns[k.toLowerCase()] = { el: b, ico: b.querySelector('.ico'), nm: b.querySelector('.nm'), ring: b.querySelector('.ring'), up, lock: lk, st };
    }
    this.gb = [1, 2, 3, 4].map(i => { const el = root.querySelector('#btnG' + i), rl = root.querySelector('#btnRl' + i); return { el, rl, ico: el.querySelector('.ico'), nm: el.querySelector('.nm'), ammo: el.querySelector('.ammo'), fill: el.querySelector('.ammo u') }; });
    this.mm = { ctx: this.el.minimap.getContext('2d'), expanded: false, last: 0, dungeon: null, roomById: null, w: 0, h: 0 };
    this.el.minimap.addEventListener('click', (e) => { e.stopPropagation(); this.setMinimapExpanded(!this.mm.expanded); sfx('ui'); });
    this.state = { tab: 'mech', chassis: 'bulwark', dungeon: 'outpost', sel: null, titleSeen: false, profile: null, screen: 'mode' };
    this.hudOn = false; this.pauseTab = 'settings'; this.pauseMsg = '';
    this.el.menuBtn.addEventListener('click', (e) => { e.stopPropagation(); sfx('ui'); this.togglePause(); });
    this.el.menuBtn.addEventListener('pointerdown', (e) => e.stopPropagation());
    this._lowSfx = 0; this._vigTimer = 0;
    { const g = document.createElement('div'); g.className = 'ghost'; this.el.hpBar.insertBefore(g, this.el.hpFill); this.el.hpGhost = g; }   // recent damage drains behind the bar
    { const d = document.createElement('div'); d.className = 'plates hidden'; this.el.hpBar.appendChild(d); this.el.plates = d; }   // front / sides / rear armor left
    this.el.menuBtn.innerHTML = icon('menu'); for (const b of this.gb) b.rl.querySelector('.ico').innerHTML = icon('reload');
    this.el.wipe = document.createElement('div'); this.el.wipe.id = 'wipe'; root.appendChild(this.el.wipe);
  }

  // ---------------------------------------------------------------- HUD
  _set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }
  _syncBtn() {
    const up = (el) => !this.el[el].classList.contains('hidden');
    this.el.menuBtn.classList.toggle('hidden', !((this.hudOn || (up('menu') && this.state.titleSeen)) && !up('result') && !this.libOpen));
  }
  showHud(show) {
    this.hudOn = !!show; this._syncBtn();
    this.el.hud.classList.toggle('hidden', !show);
    if (!show) { clearTimeout(this._padT); this._padWas = 0; this.cache.pad = undefined; this.el.padLock.classList.add('hidden'); this.setMinimapExpanded(false); this.el.lowhp.classList.remove('on'); this.el.toasts.innerHTML = ''; }
  }

  updateHud(hud, run = {}) {
    const E = this.el, set = this._set.bind(this);
    if (!hud) return;
    { // drive selector (medium 2 / heavy 3 settings), right of the move stick
      const d = hud.drive, key = d ? d.steps.length + ':' + d.idx : '-';
      set('drv', key, () => {
        const dr = this.root.querySelector('#drive'); if (!dr) return;
        dr.classList.toggle('hidden', !d);
        dr.querySelectorAll('[data-btn]').forEach((b) => {
          const n = +b.dataset.btn.slice(1), has = d && n <= d.steps.length;
          b.style.display = has ? '' : 'none';
          if (has) { b.querySelector('b').textContent = Math.round(d.steps[n - 1] * 100) + '%'; b.classList.toggle('on', n - 1 === d.idx); }
        });
      });
    }
    const hpF = hud.maxHp > 0 ? Math.max(0, Math.min(1, hud.hp / hud.maxHp)) : 0;
    set('hp', Math.round(hpF * 200), () => { E.hpFill.style.transform = `scaleX(${hpF})`; E.hpGhost.style.transform = `scaleX(${hpF})`; });
    set('hpt', Math.ceil(hud.hp) + '|' + Math.ceil(hud.maxHp) + '|' + Math.ceil(hud.shield || 0), () => { E.hpTxt.innerHTML = `${hud.shield > 0 ? `<em>+${Math.ceil(hud.shield)}</em>` : ''}${Math.ceil(hud.hp)} / ${Math.ceil(hud.maxHp)}`; });
    const low = hpF < 0.3 && hud.hp > 0;
    set('low', low, (v) => { E.hpBar.classList.toggle('low', v); E.lowhp.classList.toggle('on', v); });
    if (low) { const n = performance.now(); if (n - this._lowSfx > 2500) { this._lowSfx = n; sfx('lowhp'); } }
    const sh = hud.shield > 0 ? Math.min(1, hud.shield / Math.max(1, hud.shieldMax)) : 0;   // full = the whole shield
    set('shw', !!hud.shieldWait, (v) => E.shFill.classList.toggle('wait', v));
    set('sh', Math.round(sh * 200), () => { E.shFill.style.transform = `scaleX(${sh})`; });
    { const w = hud.plates, q = (v) => Math.round(v * 10); // armor plates: only shown once something has eaten into them
      set('arm', w && w.show ? [w.front, w.side, w.rear].map(q).join() : '', (v) => { const c = (f) => (f > 0.66 ? '#e8d8b0' : f > 0.05 ? '#ff9a3a' : 'rgba(255,60,30,.35)'); E.plates.classList.toggle('hidden', !v); if (v) E.plates.style.borderColor = `${c(w.front)} ${c(w.side)} ${c(w.rear)}`; }); }
    // past the limit (Bioids only) the whole bar is squeezed to the left to make room for the part that burns
    const heatR = hud.maxHeat > 0 ? Math.max(0, hud.heat / hud.maxHeat) : 0, heatF = Math.min(1, heatR), sq = hud.burning ? 1 / heatR : 1;
    set('ht', Math.round(heatF * sq * 400), () => { E.heatFill.style.transform = `scaleX(${heatF * sq})`; E.heatOver.style.transform = `scaleX(${1 - sq})`; });
    { const cl = hud.heatClaim > 0 ? Math.min(1, hud.heatClaim / hud.maxHeat) * sq : 0; set('hcl', Math.round(cl * 200), () => { E.heatClaim.style.transform = `scaleX(${cl})`; }); }   // the part a raised shield holds
    set('burn', !!hud.burning, (v) => { E.heatBar.classList.toggle('burn', v); });
    set('htt', hud.burning ? 'b' + Math.round(heatR * 100) : Math.round(heatF * 100) + (hud.overheated ? 'o' : ''), () => { E.heatTxt.textContent = hud.overheated ? 'VENTING' : Math.round((hud.burning ? heatR : heatF) * 100) + '%'; });
    set('hot', heatF > 0.8 && !hud.overheated, (v) => E.heatBar.classList.toggle('hot', v));
    set('over', !!hud.overheated, (v) => E.heatBar.classList.toggle('over', v));
    { const g = hud.burns ? Math.max(0, Math.min(1, (heatR - 0.8) / 0.45)) : 0; set('hg', Math.round((g > 0 ? 0.3 + g * 0.7 : 0) * 50), (v) => { E.heatGlow.style.opacity = v / 50; E.heatGlow.classList.toggle('burn', heatR >= 1); }); }   // Bioids: red edges from 80%, full at 125%
    set('hlb', hud.overheated ? 'OVERHEAT' : hud.burning ? 'BURNING' : hud.burns && heatR >= 0.8 ? 'HOT' : 'HEAT', (v) => { E.heatLbl.textContent = v; });

    set('dn', run.dungeonName, (v) => { E.dName.textContent = v || ''; });
    set('sc', hud.scrap ?? run.scrap, (v) => { E.dScrap.innerHTML = icon('scrap') + (v | 0); pop(E.dScrap); });
    set('lc', run.lootCount, (v) => { E.dLoot.innerHTML = icon('loot') + (v | 0); pop(E.dLoot); });

    // campaign: hostiles left, what this map holds (lit once taken), locked take-off pad
    set('left', run.remaining == null ? -1 : run.remaining, (v) => { E.dLeft.classList.toggle('hidden', v < 0); if (v >= 0) { E.dLeft.innerHTML = icon('mechs') + v; E.dLeft.classList.toggle('clear', v === 0); } });
    { const Q = E.squad, L = run.squad; Q.classList.toggle('hidden', !L); if (L) { if (Q._n !== L.map(a => a.chassisId).join()) { Q._n = L.map(a => a.chassisId).join(); Q.innerHTML = L.map(a => `<div><b>${esc(CHASSIS[a.chassisId].name)}</b><u><s></s></u></div>`).join(''); } L.forEach((a, i) => { const d = Q.children[i], v = a.alive ? Math.ceil(a.hp / a.maxHp * 50) * 2 : 0; if (d._v !== v) { d._v = v; d.querySelector('s').style.width = v + '%'; d.className = v ? v < 30 ? 'low' : '' : 'gone'; } }); } }
    for (const [k, el, ic] of [['fuelHere', E.dFuel, 'fuel'], ['portHere', E.dPort, 'mechport']]) set(k, run[k] || 'none', (v) => { el.classList.toggle('hidden', v === 'none'); el.classList.toggle('got', v === 'taken'); el.innerHTML = icon(ic); if (v === 'taken') pop(el); });
    set('pad', run.padLocked ? (run.boss ? 2 : 1) : 0, (v) => {
      const was = this._padWas; this._padWas = v; clearTimeout(this._padT); E.padLock.classList.toggle('hidden', v !== 1); E.padLock.classList.remove('open');
      if (v === 1) E.padLock.innerHTML = icon('lock') + 'DESTROY THE BOSS';
      else if (v === 0 && was) { E.padLock.innerHTML = icon('pad') + 'PAD OPEN'; E.padLock.classList.remove('hidden'); E.padLock.classList.add('open'); this._padT = setTimeout(() => E.padLock.classList.add('hidden'), 4000); }
    });

    // abilities
    this._btn('utility', hud.utility);

    // weapon groups (fixed slot per group id)
    const gs = hud.groups || [];
    for (let i = 0; i < 4; i++) {
      const B = this.gb[i], g = gs.find(x => x.id === i + 1);
      set('gv' + i, !!g, (v) => { B.el.classList.toggle('hidden', !v); if (!v) B.rl.classList.add('hidden'); });
      if (!g) continue;
      set('gk' + i, g.ids.join(), () => {
        const u = [...new Set(g.ids)]; B.ico.innerHTML = u.map(gIcon).join(''); B.ico.classList.toggle('many', u.length > 1);
        B.nm.textContent = u.map(w => (w.startsWith('ab:') ? gName(w).split(' ').pop() : gName(w)).slice(0, u.length > 1 ? 5 : g.ids.length > 1 ? 7 : 9).toUpperCase()).join('+') + (g.ids.length > 1 && u.length === 1 ? ' x' + g.ids.length : '');
      });
      set('go' + i, !!g.on, (v) => B.el.classList.toggle('on', v));
      const hasBar = g.ammoMax > 0 || g.bar !== undefined || g.usesMax > 0;
      set('gu' + i, g.usesMax ? g.uses : -1, (v) => { if (v < 0) delete B.el.dataset.uses; else B.el.dataset.uses = v; });
      set('ge' + i, !hasBar, (v) => B.ammo.classList.toggle('empty', v));
      if (hasBar) { const wait = !g.ammoMax && g.usesMax && g.uses > 0 && g.wait > 0, f = g.ammoMax > 0 ? (g.reloading ? g.reloading : g.ammo / g.ammoMax) : g.usesMax ? (wait ? 1 - g.wait : g.uses / g.usesMax) : g.bar; set('gf' + i, Math.round(f * 100), () => { B.fill.style.transform = `scaleX(${f})`; }); set('gr' + i, !!g.reloading || !!wait, (v) => B.el.classList.toggle('reloading', v)); }
      set('gc' + i, !!g.canReload, (v) => B.rl.classList.toggle('hidden', !v));
    }
    // boss
    const b = run.boss;
    set('boss', !!b, (v) => E.bossBar.classList.toggle('hidden', !v));
    if (b) {
      const f = Math.max(0, Math.min(1, b.hp / b.max));
      set('bf', Math.round(f * 300), () => { E.bossFill.style.transform = `scaleX(${f})`; });
      set('bn', (b.name || 'BOSS') + (b.name2 ? ' \u00B7 ' + b.name2 : ''), (v) => { E.bossName.textContent = v.toUpperCase(); });
      set('bt', Math.ceil(b.hp), (v) => { E.bossTxt.textContent = v; });
    }
  }

  _btn(key, a, isUlt) {
    const B = this.btns[key]; if (!a) return;
    const set = this._set.bind(this);
    set(key + 'i', a.id, (v) => { B.ico.innerHTML = icon(v); });
    set(key + 'n', a.name, (v) => { B.nm.textContent = (v || key).toUpperCase().split(' ')[0].slice(0, 9); B.el.title = v || ''; });
    // meter ring: ultimate charge, or shield integrity for the shield projector
    const meter = isUlt || a.id === 'shield';
    set(key + 'm', meter, (v) => B.el.classList.toggle('meter', v));
    if (meter) { const ch = Math.max(0, Math.min(1, a.charge ?? 0)); set(key + 'ch', Math.round(ch * 180), () => B.ring.style.setProperty('--p', (ch * 360) + 'deg')); }
    set(key + 'up', a.upkeep > 0 ? Math.round(a.upkeep) : 0, (v) => { B.up.textContent = v > 0 ? '+' + v + '/s' : ''; });
    set(key + 'ac', !!a.active, (v) => B.el.classList.toggle('on', v));
    set(key + 'st', !a.active ? (a.uses > 0 ? '\u00D7' + a.uses : '') : a.left > 0 ? Math.ceil(a.left) + 's' : 'ON', (v) => { B.st.textContent = v; });
    set(key + 'r', !!a.ready && !a.active, (v) => B.el.classList.toggle('ready', v));
    const lk = !!a.locked || (!a.ready && !a.active);
    set(key + 'lk', lk, (v) => B.el.classList.toggle('locked', v));
    set(key + 'lt', a.locked ? Math.ceil(a.lockT) : 0, (v) => { B.lock.textContent = v > 0 ? v : ''; });
  }

  // iris-style cover that clears when a run starts or ends
  wipe() { const w = this.el.wipe; w.classList.remove('go'); void w.offsetWidth; w.classList.add('go'); }
  lootToast(it) {
    const r = RARITY[it.rarity] || RARITY[0], ic = it.type === 'weapon' || it.type === 'system' ? it.base : it.type;
    this.toast('', 'loot r' + it.rarity, 2000 + it.rarity * 450, `${it.type === 'weapon' || it.type === 'system' ? icon(hasIcon(ic) ? ic : it.type) : compIcon(ic)}<span><small>${r.name}${it.type === 'weapon' && CLASS_LABEL[it.wclass] ? ' ' + CLASS_LABEL[it.wclass] : ''}${isSuper(it) ? ' super' : ''}</small>${esc(it.name)}${this._lvl(it)}</span>`, r.color);
  }
  toast(text, kind = 'info', ms = 2200, html = '', color = '') {
    const t = document.createElement('div');
    t.className = 'toast ' + kind; if (html) t.innerHTML = html; else t.textContent = text; if (color) t.style.setProperty('--c', color);
    const box = this.el.toasts;
    box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 380); }, ms);
  }

  flashDamage(a = 0.5) {
    const v = this.el.vignette;
    v.style.transition = 'none'; v.style.opacity = Math.min(1, 0.25 + a * 1.2);
    void v.offsetWidth;
    v.style.transition = 'opacity .5s ease-out'; v.style.opacity = 0;
  }

  // ------------------------------------------------------------- Minimap
  setMinimapExpanded(on) {
    this.mm.expanded = !!on;
    this.el.minimap.classList.toggle('expanded', !!on);
    this.mm.last = 0;
  }

  updateMinimap(dungeon, player, ents) {
    const mm = this.mm, cv = this.el.minimap;
    if (!dungeon || !player || this.el.hud.classList.contains('hidden')) return;
    const now = performance.now();
    if (now - mm.last < 45) return; mm.last = now;
    if (mm.dungeon !== dungeon) { mm.dungeon = dungeon; mm.roomById = new Map(dungeon.rooms.map(r => [r.id, r])); }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = cv.getBoundingClientRect();
    const W = Math.max(8, Math.round(rect.width * dpr)), H = Math.max(8, Math.round(rect.height * dpr));
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const c = mm.ctx; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, W, H);
    const big = mm.expanded;
    let sc, ox, oz;
    if (big) {
      const b = dungeon.bounds, pad = 6;
      const bw = (b.maxX - b.minX) + pad * 2, bh = (b.maxZ - b.minZ) + pad * 2;
      sc = Math.min(W / bw, H / bh); ox = (b.minX + b.maxX) / 2; oz = (b.minZ + b.maxZ) / 2;
    } else { sc = W / 90; ox = player.x; oz = player.z; }
    const X = (x) => W / 2 + (x - ox) * sc, Z = (z) => H / 2 + (z - oz) * sc;
    c.save();
    if (!big) { c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, 7); c.clip(); }
    // the explored part of the map, painted once per change onto its own canvas
    let sig = ''; for (const r of dungeon.rooms) sig += r.cleared ? 1 : 0; const fresh = mm.sig !== sig || mm.map0 !== dungeon;
    if (fresh) {
      mm.sig = sig; mm.map0 = dungeon; const b = dungeon.bounds, w = b.maxX - b.minX, h = b.maxZ - b.minZ, k = mm.k = Math.min(3, 1100 / Math.max(w, h)), m = mm.map || (mm.map = document.createElement('canvas')); m.width = Math.ceil(w * k); m.height = Math.ceil(h * k);
      const g = m.getContext('2d'); g.setTransform(k, 0, 0, k, -b.minX * k, -b.minZ * k); const path = (L) => { const p = new Path2D(); for (const l of L) { l.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); } return p; }, open = path(dungeon.loops), pits = path(dungeon.pits);
      for (const f of dungeon.floors) {
        const room = f.roomId >= 0 ? mm.roomById.get(f.roomId) : null; let col = 'rgba(120,98,72,.75)';
        if (room) switch (room.type) {
          case 'combat': col = room.cleared ? 'rgba(60,170,90,.65)' : 'rgba(210,60,60,.7)'; break;
          case 'boss': col = room.cleared ? 'rgba(60,170,90,.65)' : 'rgba(230,50,130,.75)'; break;
          case 'loot': col = 'rgba(220,170,40,.65)'; break;
          case 'exit': col = 'rgba(235,222,190,.6)'; break;
          case 'rest': col = 'rgba(140,190,80,.6)'; break;
          default: col = 'rgba(130,112,88,.6)';
        }
        g.save(); g.beginPath(); g.rect(f.minX - (room ? 0 : 1), f.minZ - (room ? 0 : 1), f.maxX - f.minX + (room ? 0 : 2), f.maxZ - f.minZ + (room ? 0 : 2)); g.clip(); g.fillStyle = col; g.fill(open, 'evenodd'); g.fillStyle = 'rgba(16,9,5,.8)'; g.fill(pits); g.strokeStyle = 'rgba(240,195,125,.7)'; g.lineWidth = 1.1; g.stroke(open); g.restore();
      }
    }
    // ...cut down to the ground that has really been seen
    const sg = dungeon.sight, b0 = dungeon.bounds;
    if (fresh || mm.rev !== sg.rev && now - (mm.cutT || 0) > 350) {
      mm.rev = sg.rev; mm.cutT = now; const o = mm.cut || (mm.cut = document.createElement('canvas')), k = mm.k; sg.paint(mm.mask || (mm.mask = document.createElement('canvas'))); o.width = mm.map.width; o.height = mm.map.height; const g = o.getContext('2d');
      g.drawImage(mm.map, 0, 0); g.globalCompositeOperation = 'destination-in'; g.drawImage(mm.mask, (sg.ox - b0.minX) * k, (sg.oz - b0.minZ) * k, sg.W * 1.5 * k, sg.H * 1.5 * k);
    }
    // the old plan underneath: a guess at the rest
    for (const p of dungeon.plan.plan.parts) { if (p.f <= 0) continue; c.globalAlpha = p.f; c.beginPath(); p.pts.forEach((q, i) => (i ? c.lineTo(X(q[0]), Z(q[1])) : c.moveTo(X(q[0]), Z(q[1])))); if (p.closed) { c.closePath(); c.fillStyle = p.gold ? 'rgba(240,180,80,.16)' : 'rgba(80,190,240,.13)'; c.fill(); } c.strokeStyle = p.gold ? 'rgba(250,190,90,.8)' : 'rgba(96,200,245,.65)'; c.lineWidth = Math.max(1, dpr); c.stroke(); } c.globalAlpha = 1;
    c.drawImage(mm.cut, X(b0.minX), Z(b0.minZ), (b0.maxX - b0.minX) * sc, (b0.maxZ - b0.minZ) * sc);
    const dot = (x, z, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(X(x), Z(z), r, 0, 7); c.fill(); };
    const u = Math.max(2, W / 80) * (big ? 1.6 : 1);
    const mark = (x, z, id, col) => { const q = u * (big ? 1.8 : 8) / 24, px = X(x), py = Z(z); c.fillStyle = 'rgba(14,8,4,.85)'; c.beginPath(); c.arc(px, py, q * 14, 0, 7); c.fill(); c.save(); c.translate(px - q * 12, py - q * 12); c.scale(q, q); c.strokeStyle = col; c.lineWidth = 2; c.stroke(glyph(id)); c.restore(); };
    for (const e of dungeon.exitPads || []) { const g = dungeon.seen(e.x, e.z) ? null : dungeon.plan.plan.at(e.roomId), p = g ? { x: g.cx, z: g.cz, locked: e.locked } : e; if (!big && Math.hypot(p.x - ox, p.z - oz) > 60) continue; const pc = p.locked ? '#ff5a3c' : '#f0c878'; c.strokeStyle = pc; c.lineWidth = 2; c.beginPath(); c.arc(X(p.x), Z(p.z), u * 1.6, 0, 7); if (p.locked) { const q = u * 1.1; c.moveTo(X(p.x) - q, Z(p.z) - q); c.lineTo(X(p.x) + q, Z(p.z) + q); c.moveTo(X(p.x) + q, Z(p.z) - q); c.lineTo(X(p.x) - q, Z(p.z) + q); } c.stroke(); if (!p.locked) dot(p.x, p.z, u * 0.6, pc); }
    for (const n of dungeon.lootNodes || []) if (!n.taken && dungeon.seen(n.x, n.z)) { if (n.kind === 'depot') mark(n.x, n.z, 'depot', '#4aa8ff'); else dot(n.x, n.z, u, n.kind === 'vault' ? '#ffffff' : '#ffc030'); }
    for (const n of dungeon.fuelNodes || []) if (!n.taken && dungeon.seen(n.x, n.z)) mark(n.x, n.z, 'fuel', '#ffb02e');
    if (dungeon.mechPort && !dungeon.mechPort.taken && dungeon.seen(dungeon.mechPort.x, dungeon.mechPort.z)) mark(dungeon.mechPort.x, dungeon.mechPort.z, 'mechport', '#5fe0c0');
    for (const n of dungeon.repairNodes || []) if (!n.used && dungeon.seen(n.x, n.z)) { c.fillStyle = '#5fe07a'; c.fillRect(X(n.x) - u, Z(n.z) - u * 0.35, u * 2, u * 0.7); c.fillRect(X(n.x) - u * 0.35, Z(n.z) - u, u * 0.7, u * 2); }
    if (ents) {
      for (const p of ents.pickups || []) dot(p.x, p.z, u * (p.col ? 1 : 0.5), p.col || '#a0ffd0');
      for (const a of ents.allies || []) dot(a.x, a.z, u * 1.1, '#6ab8ff');
      for (const e of ents.enemies || []) {
        if (!big && Math.hypot(e.x - ox, e.z - oz) > 48) continue;
        dot(e.x, e.z, e.boss ? u * 2 : u * 0.9, e.boss ? '#ff3a9a' : '#ff4a4a');
      }
    }
    // player arrow
    c.translate(X(player.x), Z(player.z)); c.rotate(Math.PI - (player.yaw || 0));
    const s = u * 2.2;
    c.fillStyle = '#ffc060'; c.strokeStyle = '#1a0e04'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.75, s * 0.8); c.lineTo(0, s * 0.35); c.lineTo(-s * 0.75, s * 0.8); c.closePath(); c.fill(); c.stroke();
    c.restore();
    if (big) { c.fillStyle = 'rgba(240,200,140,.75)'; c.font = `700 ${Math.round(W / 36)}px ui-monospace,Consolas,monospace`; c.textAlign = 'center'; c.fillText(this.pad && this.pad.on ? this.pad.names()[3] + ' TO CLOSE' : 'TAP MAP TO CLOSE', W / 2, H - Math.round(W / 14)); }
  }

  // ----------------------------------------------------------------- Menu
  hideMenu() { this.el.menu.classList.add('hidden'); this.el.result.classList.add('hidden'); this.root.classList.remove('inmenu'); this._syncBtn(); }

  showMenu(profile) {
    const S = this.state;
    if (profile) S.profile = profile;
    const p = S.profile || (S.profile = { scrap: 0, stash: [], loadouts: {} });
    if (p.lastChassis && CHASSIS[p.lastChassis] && !S._init) S.chassis = p.lastChassis;
    if (p.lastDungeon && DUNGEONS[p.lastDungeon] && !S._init) S.dungeon = p.lastDungeon;
    S._init = true;
    this.el.result.classList.add('hidden');
    this.setMinimapExpanded(false);
    this.el.menu.classList.remove('hidden');
    this.root.classList.add('inmenu');
    this._renderMenu(); this._syncBtn();
  }
  // library: opens over the menus, or over a paused run
  openLibrary() {
    this.libRun = !!(this.h.inRun && this.h.inRun()); this.libOpen = true; this.closePause(true);
    if (this.libRun) { this.showHud(false); this.el.menu.classList.remove('hidden'); this.root.classList.add('inmenu'); }
    this._renderMenu(); this._syncBtn();
  }
  closeLibrary() {
    this.libOpen = false;
    if (this.libRun) { this.hideMenu(); this.showHud(true); this.openPause(); } else this._renderMenu();
    this._syncBtn();
  }
  showModeSelect() { this.state.screen = 'mode'; this.closePause(true); this.showMenu(); }

  _on(el, fn) { el.dataset.nav = ''; el.addEventListener('click', (e) => { e.stopPropagation(); unlockAudio(); sfx('ui'); fn(e); }); return el; }

  _renderMenu() {
    const S = this.state, p = S.profile, M = this.el.menu;
    const prevEl = M.querySelector('.scroll');
    const prevScroll = prevEl ? prevEl.scrollTop : 0, prevLeft = prevEl ? prevEl.scrollLeft : 0;
    if (!S.titleSeen) {
      M.classList.add('titlescreen');
      M.innerHTML = '<h1 class="sr">Skydelver. Tap to begin</h1>';   // the wall itself is drawn by titlescene.js
      M.onclick = () => { M.classList.remove('titlescreen'); M.classList.add('unveil'); setTimeout(() => M.classList.remove('unveil'), 1500); S.titleSeen = true; unlockAudio(); sfx('ui'); sfx('crumble', 0.9); this._renderMenu(); this._syncBtn(); };
      return;
    }
    if (this.libOpen) return renderLibrary(this, M);
    M.classList.remove('libflat'); M.onclick = null;
    M.dataset.tab = S.screen; M.classList.toggle('stage', true); if (S.screen !== 'game') M._tab = '';
    if (S.screen === 'mode') return this._renderMode(M);
    if (S.screen === 'pick') return this._renderPick(M);
    if (S.screen === 'shuttle') return renderShuttle(this, M);
    if (p.owned && !p.owned.includes(S.chassis)) S.chassis = p.owned[0];
    if (p.openDungeons && !p.openDungeons.includes(S.dungeon)) S.dungeon = p.openDungeons[0];
    const tabs = [['mech', 'MECH'], ['dungeon', p.camp ? 'MAP' : 'DUNGEON'], ['loadout', 'LOADOUT'], ['systems', 'DEVICES']], sv = p.camp ? services(p.camp) : {};
    if (p.camp) tabs.push(['store', 'STORE'], ['garage', 'GARAGE']); else if (S.tab === 'store' || S.tab === 'garage') S.tab = 'mech';
    M.innerHTML = '';
    const tabBar = document.createElement('div'); tabBar.className = 'tabs';
    tabs.forEach(([id, label]) => { const t = document.createElement('div'); t.className = 'tab' + (S.tab === id ? ' on' : '') + ((id === 'store' || id === 'garage') && !sv[id] ? ' none' : ''); t.dataset.id = id; t.textContent = label; if ((id === 'loadout' || id === 'systems') && S.profile && S.profile.stash.some(x => x.isNew && ((x.type === 'system') === (id === 'systems')))) { const d = document.createElement('i'); d.className = 'ndot'; t.appendChild(d); } this._on(t, () => { S.tab = id; S.sel = null; S.sellSure = null; S.svcMsg = ''; S.svcScroll = 0; this._renderMenu(); }); tabBar.appendChild(t); });
    const topRow = document.createElement('div'); topRow.className = 'topRow'; topRow.appendChild(tabBar); M.appendChild(topRow);
    const head = document.createElement('div'); head.className = 'head';
    head.innerHTML = `<b></b><span>${icon('scrap')}${p.scrap | 0}</span>`;
    topRow.appendChild(head);
    if (p.camp && (S.tab === 'dungeon' || S.tab === 'store' || S.tab === 'garage')) { M.dataset.tab = 'map'; const id = S.tab === 'dungeon' ? 'map' : S.tab, fresh = M._tab !== id; if (id === 'map') renderMap(this, M); else renderService(this, M, id); if (fresh) { M.classList.remove('enter'); void M.offsetWidth; M.classList.add('enter'); } M._tab = id; return; }
    const isRow = S.tab === 'dungeon';
    const sc = document.createElement('div'); sc.className = S.tab === 'mech' ? 'mstage' : 'scroll' + (isRow ? ' row three' : ' side');
    M.dataset.tab = S.tab; this._preview(S.chassis, weaponItems(p, S.chassis).map(w => (w ? w.base : null)), S.tab === 'mech' ? -0.06 : S.tab === 'dungeon' ? 0 : -0.335);
    if (isRow) { const wrap = document.createElement('div'); wrap.className = 'rowwrap'; wrap.appendChild(sc); M.appendChild(wrap); this._rowScroll(sc, wrap); } else M.appendChild(sc);
    if (S.tab === 'mech') this._tabMech(sc); else if (S.tab === 'dungeon') this._tabDungeon(sc); else if (S.tab === 'systems') this._tabSystems(sc); else this._tabLoadout(sc);
    const ch = CHASSIS[S.chassis], dg = DUNGEONS[S.dungeon];
    const dep = document.createElement('div'); dep.className = 'deploy'; dep.textContent = 'DEPLOY';
    this._on(dep, () => { p.lastChassis = S.chassis; p.lastDungeon = S.dungeon; this.h.onStart && this.h.onStart(S.chassis, S.dungeon); });
    const foot = document.createElement('div'); foot.className = 'foot';
    const sum = document.createElement('div'); sum.className = 'sum'; sum.innerHTML = `<b>${esc(ch.name)}</b> to ${esc(dg.name)}`;
    if (p.camp) { sum.innerHTML = mechTag(S.chassis, mechOf(p, S.chassis)); const map = document.createElement('div'); map.className = 'deploy'; map.innerHTML = 'STAR MAP'; this._on(map, () => { S.tab = 'dungeon'; S.sel = null; this._renderMenu(); }); foot.append(sum, map); }
    else foot.append(sum, dep);
    M.appendChild(foot);
    const se = M.querySelector('.scroll'); if (se && M._tab === S.tab) { se.scrollTop = prevScroll; se.scrollLeft = prevLeft; }
    if (M._tab !== S.tab) { M.classList.remove('enter'); void M.offsetWidth; M.classList.add('enter'); } M._tab = S.tab;
  }

  // mouse-only PCs: wheel -> sideways scroll, click-drag panning, and edge arrows (touch scrolling is untouched)
  _rowScroll(sc, wrap) {
    const canX = () => sc.scrollWidth > sc.clientWidth + 2;
    sc.addEventListener('wheel', (e) => {
      if (!canX() || Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.ctrlKey) return;
      // tall cards: let the wheel scroll vertically while there is vertical room (Shift forces sideways); otherwise go sideways
      const vRoom = e.deltaY > 0 ? sc.scrollTop < sc.scrollHeight - sc.clientHeight - 1 : sc.scrollTop > 0;
      if (!e.shiftKey && vRoom) return;
      const d = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * sc.clientWidth : e.deltaY;
      e.preventDefault(); sc.scrollLeft += d;
    }, { passive: false });
    let drag = null, suppress = false;
    sc.addEventListener('pointerdown', (e) => { suppress = false; if (e.pointerType !== 'mouse' || e.button !== 0 || !canX()) return; drag = { x: e.clientX, left: sc.scrollLeft, id: e.pointerId, on: false }; });
    sc.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      if (!drag.on) { if (Math.abs(dx) < 6) return; drag.on = true; sc.classList.add('dragging'); try { sc.setPointerCapture(e.pointerId); } catch (_) {} }
      sc.scrollLeft = drag.left - dx;
    });
    const end = (e) => { if (!drag || (e.pointerId !== undefined && e.pointerId !== drag.id)) return; if (drag.on) { suppress = true; sc.classList.remove('dragging'); try { sc.releasePointerCapture(drag.id); } catch (_) {} } drag = null; };
    sc.addEventListener('pointerup', end); sc.addEventListener('pointercancel', end);
    sc.addEventListener('click', (e) => { if (suppress) { e.stopPropagation(); e.preventDefault(); suppress = false; } }, true);
    const mk = (dir, ch) => { const b = document.createElement('div'); b.className = 'rarrow ' + (dir < 0 ? 'l' : 'r'); b.textContent = ch; b.addEventListener('click', (e) => { e.stopPropagation(); sfx('ui', 0.3); const c = sc.querySelector('.card'); sc.scrollBy({ left: dir * ((c ? c.getBoundingClientRect().width : sc.clientWidth * 0.5) + 12), behavior: 'smooth' }); }); b.addEventListener('pointerdown', (e) => e.stopPropagation()); wrap.appendChild(b); return b; };
    const L = mk(-1, '\u2039'), R = mk(1, '\u203A');
    const upd = () => { const m = sc.scrollWidth - sc.clientWidth; L.classList.toggle('hid', !(m > 2 && sc.scrollLeft > 2)); R.classList.toggle('hid', !(m > 2 && sc.scrollLeft < m - 2)); };
    sc.addEventListener('scroll', upd, { passive: true });
    requestAnimationFrame(() => { upd(); requestAnimationFrame(upd); }); setTimeout(upd, 120);
  }

  // MECH: roster rail on the left, the live mech in the middle (hangar.js draws it behind the menu), its sheet on the right
  _tabMech(sc) {
    const S = this.state, ids = Object.keys(CHASSIS).filter(id => !S.profile.owned || S.profile.owned.includes(id));
    const mech = (id) => mechOf(S.profile, id);
    this._mechStage(sc, ids, S.chassis, computeStats(S.chassis, enabledItems(S.profile, S.chassis), weaponItems(S.profile, S.chassis), superItem(S.profile, S.chassis), mech(S.chassis)), mech, (id) => { S.chassis = id; this._renderMenu(); });
  }
  _mechStage(sc, ids, cur, stats, mechFor, pick) {
    const mods = stats.mods;
    const rar = (id) => RARITY[mechRarity(id, mechFor(id))];
    const rail = document.createElement('div'); rail.className = 'chips scroll';
    for (const g of rosterOf(ids)) { if (ids.length > 3) { const h = document.createElement('div'); h.className = 'cgrp'; h.textContent = g.label; rail.appendChild(h); } for (const id of g.ids) {
      const c = CHASSIS[id], b = document.createElement('div'); b.className = 'chip' + (id === cur ? ' on' : ''); b.style.setProperty('--c', rar(id).color);
      b.innerHTML = `<b>${esc(c.name)}</b><small><em>${rar(id).name}</em> ${SIZE_NAME[c.size]}</small>`; this._on(b, () => pick(id)); rail.appendChild(b);
    } }
    const c = chassisFor(cur, mechFor(cur)), d = document.createElement('div'); d.className = 'mdetail'; d.style.setProperty('--c', hex(c.accent));
    const st = (ic, lab, val, frac) => `<div class="sbar">${icon(ic)}<span>${lab}</span><i><u style="width:${Math.round(Math.min(1, frac) * 100)}%"></u></i><b>${val}</b></div>`;
    const kit = (stats.weapons || []).filter(Boolean).map(w => [w.id, WEAPON_NAMES[w.id] || w.id]), abil = [c.utility, stats.superId].map(a => abilHtml(abilInfo(a, cur, mechFor(cur), stats), icon)).join('');
    d.innerHTML = `<h2>${esc(c.name)}</h2><div class="role"><span class="rtag" style="--c:${rar(cur).color}">${rar(cur).name}</span>${SIZE_NAME[c.size]} \u00B7 ${esc(c.role)}</div><p>${esc(c.blurb)}</p>
      <div class="abis">${abil}</div><div class="sbars">${st('hull', 'HULL', Math.round(c.hp * mods.hpMult), c.hp * mods.hpMult / 1600)}${st('speed', 'SPEED', (c.speed * mods.speedMult).toFixed(1), c.speed * mods.speedMult / 13.5)}${st('heat', 'HEAT', Math.round(c.heatCap * mods.heatCapMult), c.heatCap * mods.heatCapMult / 320)}${st('cooling', 'COOL', Math.round(c.cool * mods.coolMult), c.cool * mods.coolMult / 26)}</div>
      <div class="kit">${kit.map(([i, n]) => `<div class="k">${icon(i)}<span>${esc(n)}</span></div>`).join('')}</div>`;
    sc.append(rail, d);
  }

  // stats + weight budget for the chassis with its currently enabled components (live: every toggle re-renders it)
  _statBox(sc) {
    const S = this.state, p = S.profile, mech = mechOf(p, S.chassis), ch = chassisFor(S.chassis, mech);
    const st = computeStats(S.chassis, enabledItems(p, S.chassis), weaponItems(p, S.chassis), superItem(p, S.chassis), mech), mods = st.mods, pc = (v) => Math.round(v * 100);
    const box = document.createElement('div'); box.className = 'heatbox';
    const fill = Math.min(1, st.weight / (st.maxWeight * 1.5)), mark = 1 / 1.5;
    const warn = st.over ? `<div class="wwarn">\u26A0 OVERWEIGHT +${pc(st.load - 1)}%  \u2014  SPEED AND TURN \u2212${pc(st.pen)}%${st.pen >= 1 ? '  (IMMOBILE)' : ''}</div>` : '';
    const shTxt = st.sh.max ? `${Math.round(st.sh.max)} \u00B7 +${+st.sh.regen.toFixed(1)}/s${ch.innateShield ? ' (innate)' : ''}` : 'none';
    const extra = [mods.dmgMult > 1 ? `DMG <b>+${pc(mods.dmgMult - 1)}%</b>` : '', mods.rangeMult > 1 ? `RANGE <b>+${pc(mods.rangeMult - 1)}%</b>` : '', mods.cdrMult > 1 ? `RECHARGE <b>+${pc(mods.cdrMult - 1)}%</b>` : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('');
    box.innerHTML = `<div class="hh"><span>${esc(ch.name)} \u00B7 WEIGHT <b class="${st.over ? 'bad' : 'ok'}">${st.weight.toFixed(1)}</b> / ${st.maxWeight}t</span><span>LOAD <b>${pc(st.load)}%</b></span></div>
      <div class="hbar wbar"><i style="width:${fill * 100}%;background:${st.over ? '#c8442a' : '#e0a24a'}"></i><u style="left:${mark * 100}%"></u></div>${warn}
      <div class="hh" style="margin:1.2cqh 0 0"><span>SPEED <b>${(ch.speed * st.spdMul * mods.speedMult).toFixed(1)}</b></span><span>TURN <b>${(ch.turn * st.turnMul).toFixed(1)}</b></span><span>ARMOR F <b>${st.armor.front}</b> S <b>${st.armor.side}</b> R <b>${st.armor.rear}</b></span><span>COOL <b>${((ch.cool + st.coolAdd) * mods.coolMult).toFixed(1)}/s</b></span><span>HEAT <b>${Math.round(ch.heatCap * mods.heatCapMult)}</b></span><span>HULL <b>${Math.round(ch.hp * mods.hpMult)}</b></span><span>SHIELD <b>${shTxt}</b></span>${extra}</div>`;
    sc.appendChild(box);
    return st;
  }

  _tabDungeon(sc) {
    const S = this.state;
    for (const id of Object.keys(DUNGEONS)) {
      const d = DUNGEONS[id], locked = !!(S.profile.openDungeons && !S.profile.openDungeons.includes(id)), n = d.size ? d.size[0] : d.rooms;
      const card = document.createElement('div'); card.className = 'card site' + (S.dungeon === id ? ' sel' : '') + (locked ? ' lockd' : ''); card.style.setProperty('--c', hex(d.theme.trim));
      card.innerHTML = `${sitePlan(n, d.seed || n)}<h3>${esc(d.name)}</h3><div class="role">${esc(d.kind)}</div><p>${esc(d.blurb)}</p>
        <div class="facts"><span>${icon('room')}${d.size ? (d.size[0] - d.size[1]) + '\u2013' + (d.size[0] + d.size[1]) : d.rooms} rooms</span><span class="lt">${icon('loot')}${[1, 2, 3].map(i => `<i class="${i <= d.lootTierBase ? 'on' : ''}"></i>`).join('')}</span></div>${locked ? `<div class="lk">${icon('lock')}Extract from the previous site first</div>` : ''}`;
      if (!locked) this._on(card, () => { S.dungeon = id; this._renderMenu(); });
      sc.appendChild(card);
    }
  }

  // ---- mode select / rogue-lite mech pick
  _renderMode(M) {
    const S = this.state; M.innerHTML = '';
    const saved = !!(this.h.onRogueInfo && this.h.onRogueInfo().saved);
    const wrap = document.createElement('div'); wrap.className = 'modes';
    const mk = (title, sub, text, btns, cls) => {
      const c = document.createElement('div'); c.className = 'card ' + cls;
      c.innerHTML = `<div class="role">${sub}</div><h3>${title}</h3><p>${text}</p>`;
      const row = document.createElement('div'); row.className = 'mrow';
      for (const [t, bc, fn] of btns) { const b = document.createElement('div'); b.className = 'btn ' + bc; b.textContent = t; this._on(b, fn); row.appendChild(b); }
      c.appendChild(row); return c;
    };
    const start = () => { S.choices = (this.h.onRogueNew && this.h.onRogueNew()) || []; S.pick = S.choices[0]; S.screen = 'pick'; this._renderMenu(); };
    const btns = [[saved ? 'NEW RUN' : 'START A RUN', saved ? '' : 'solid', (e) => {
      if (saved && !S.confirmNew) { S.confirmNew = true; e.currentTarget.textContent = 'REPLACE SAVED RUN?'; return; }   // one extra tap before a saved run is thrown away
      S.confirmNew = false; start();
    }]];
    S.confirmNew = false;
    if (saved) btns.unshift(['CONTINUE', 'solid', () => { const p = this.h.onRogueContinue && this.h.onRogueContinue(); if (p) { S.chassis = (p.owned && p.owned[0]) || p.lastChassis; S.dungeon = p.lastDungeon || 'outpost'; S.screen = 'game'; S.tab = p.camp ? 'dungeon' : 'mech'; this.showMenu(p); } }]);
    wrap.appendChild(mk('THREE WORLDS', 'CAMPAIGN', 'Cross three worlds, gather a squad, take the fortress.', btns, 'main'));
    wrap.appendChild(mk('ARMORY', 'FREE PLAY', 'Every mech and your permanent stash.', [['ENTER ARMORY', '', () => { const p = this.h.onArmory && this.h.onArmory(); S.screen = 'game'; this.showMenu(p || S.profile); }]], ''));
    const lib = document.createElement('div'); lib.className = 'btn libb'; lib.innerHTML = icon('book') + ' LIBRARY'; this._on(lib, () => this.openLibrary()); const sh = document.createElement('div'); sh.className = 'btn libb'; sh.innerHTML = icon('ship') + ` SHUTTLE <em>${icon('schem')}${this.h.meta().sch}</em>`; this._on(sh, () => { S.screen = 'shuttle'; this._renderMenu(); }); const two = document.createElement('div'); two.className = 'mrow lib2'; two.append(sh, lib); wrap.appendChild(two);
    M.appendChild(wrap);
    this._preview(CHASSIS[S.chassis] ? S.chassis : 'bulwark', null, -0.24);
  }
  _renderPick(M) {
    const S = this.state; M.innerHTML = '';
    if (!S.choices.includes(S.pick)) S.pick = S.choices[0];
    const top = document.createElement('div'); top.className = 'topRow'; top.innerHTML = '<div class="head"><b>CHOOSE YOUR MECH</b></div>'; M.appendChild(top);
    const st = document.createElement('div'); st.className = 'mstage'; M.appendChild(st);
    this._mechStage(st, S.choices, S.pick, computeStats(S.pick), () => null, (id) => { S.pick = id; this._renderMenu(); });
    const foot = document.createElement('div'); foot.className = 'foot';
    const back = document.createElement('div'); back.className = 'btn back'; back.textContent = 'BACK'; this._on(back, () => { S.screen = 'mode'; this._renderMenu(); });
    const sum = diffPick(this);
    const go = document.createElement('div'); go.className = 'deploy'; go.textContent = 'TAKE ' + CHASSIS[S.pick].name;
    this._on(go, () => { const id = S.pick, p = this.h.onRoguePick && this.h.onRoguePick(id, S.diff); S.squad = null; S.cargo = false; S.chassis = id; S.dungeon = 'outpost'; S.screen = 'game'; S.tab = p && p.camp ? 'dungeon' : 'mech'; this.showMenu(p || S.profile); });
    foot.append(back, sum, go); M.appendChild(foot);
    this._preview(S.pick, null, -0.06);
  }
  // hangar.js draws the mech behind the menu; weapons null = the chassis' stock guns
  _preview(cid, weapons, offset) { this.h.onPreview && this.h.onPreview(cid, weapons || CHASSIS[cid].weapons, offset); }
  wantsStage() { return this.state.titleSeen; }

  // ---- menu panel: settings, abandon, debug
  togglePause() { if (this.libOpen) this.closeLibrary(); else if (!this.el.pause.classList.contains('hidden')) this.closePause(); else if (!this.el.menuBtn.classList.contains('hidden')) this.openPause(); }
  openPause() { this.pauseMsg = ''; this._confirmAb = false; this.h.onPause && this.h.onPause(true); this.el.pause.classList.remove('hidden'); this._renderPause(); }
  closePause(silent) { if (this.el.pause.classList.contains('hidden')) return; this.el.pause.classList.add('hidden'); if (!silent) this.h.onPause && this.h.onPause(false); }
  _renderPause() {
    const P = this.el.pause, h = this.h, S = this.state, st = (h.getSettings && h.getSettings()) || {};
    const inRun = !!(h.inRun && h.inRun());
    P.innerHTML = '';
    const hd = document.createElement('div'); hd.className = 'ph';
    hd.innerHTML = '<b>MENU</b>';
    for (const [id, label] of [['settings', 'SETTINGS'], ['debug', 'DEBUG']]) { const t = document.createElement('div'); t.className = 'tab' + (this.pauseTab === id ? ' on' : ''); t.style.cssText = 'flex:none;min-width:16cqh;padding:1.4cqh 2cqh'; t.textContent = label; this._on(t, () => { this.pauseTab = id; this._renderPause(); }); hd.appendChild(t); }
    const lb = document.createElement('div'); lb.className = 'btn'; lb.style.cssText = 'flex:none;min-width:16cqh;margin-left:auto'; lb.textContent = 'LIBRARY'; this._on(lb, () => this.openLibrary()); hd.appendChild(lb);
    const cl = document.createElement('div'); cl.className = 'btn solid'; cl.style.cssText = 'flex:none;min-width:14cqh'; cl.textContent = inRun ? 'RESUME' : 'CLOSE'; this._on(cl, () => this.closePause()); hd.appendChild(cl);
    P.appendChild(hd);
    const body = document.createElement('div'); body.className = 'pbody'; P.appendChild(body);
    const row = (label) => { const r = document.createElement('div'); r.className = 'prow'; if (label) { const l = document.createElement('label'); l.textContent = label; r.appendChild(l); } body.appendChild(r); return r; };
    const btn = (r, text, cls, fn) => { const b = document.createElement('div'); b.className = 'btn ' + (cls || ''); b.textContent = text; this._on(b, fn); r.appendChild(b); return b; };
    const sel = (r, opts, val) => { const e = document.createElement('select'); for (const [v, t] of opts) { const o = document.createElement('option'); o.value = v; o.textContent = t; e.appendChild(o); } e.value = val; e.addEventListener('click', (ev) => ev.stopPropagation()); r.appendChild(e); return e; };
    const sec = (t) => { const e = document.createElement('div'); e.className = 'sec'; e.textContent = t; body.appendChild(e); };
    const note = (t) => { const e = document.createElement('div'); e.className = 'pnote'; e.textContent = t; body.appendChild(e); return e; };
    if (this.pauseTab === 'settings') {
      const r = row('VOLUME'); const rg = document.createElement('input'); rg.type = 'range'; rg.min = 0; rg.max = 100; rg.value = Math.round((st.volume == null ? 0.6 : st.volume) * 100);
      rg.addEventListener('input', () => h.onSetting && h.onSetting('volume', rg.value / 100)); rg.addEventListener('click', (e) => e.stopPropagation()); r.appendChild(rg);
      const m = row('MUSIC'); const mb = btn(m, st.music === false ? 'OFF' : 'ON', st.music === false ? '' : 'solid', () => { h.onSetting && h.onSetting('music', st.music === false); this._renderPause(); });
      const opt = (label, key, opts) => { const r = row(label), seg = document.createElement('div'); seg.className = 'seg'; for (const [v, t] of opts) { const b = btn(r, t, st[key] === v ? 'solid' : '', () => { h.onSetting && h.onSetting(key, v); this._renderPause(); }); seg.appendChild(b); } r.appendChild(seg); };
      opt('GRAPHICS', 'gfx', [['auto', 'AUTO'], ['low', 'LOW'], ['medium', 'MEDIUM'], ['high', 'HIGH']]);
      opt('SCREEN SHAKE', 'shake', [[1, 'FULL'], [0.4, 'REDUCED'], [0, 'OFF']]);
      if (navigator.vibrate || (this.pad && this.pad.on)) opt('VIBRATION', 'buzz', [[true, 'ON'], [false, 'OFF']]);
      if (this.pad && this.pad.on) { const N = this.pad.names(); note(`${N[0]} utility \u00B7 ${N[2]} reload \u00B7 ${N[3]} map \u00B7 D-pad \u2195 drive \u00B7 triggers and bumpers fire groups`); }
      if (inRun) {
        if (S.profile && S.profile.camp) abortCard(this, body);
        else { sec('RUN'); const a = row(); const ab = btn(a, 'ABANDON RUN', 'rd', () => { if (!this._confirmAb) { this._confirmAb = true; ab.textContent = 'TAP AGAIN TO ABANDON'; return; } this._confirmAb = false; this.closePause(true); h.onAbandon && h.onAbandon(); });
        note('Loot from this run is lost; half the scrap is kept.'); }
      } else if (S.screen === 'game') {
        sec('MODE'); const a = row(); btn(a, 'MODE SELECT', '', () => { this.closePause(); h.onModeSelect && h.onModeSelect(); });
        note('Runs save automatically.');
      }
    } else {
      note('Debug tools change the active profile (roguelite run or armory). They apply immediately.');
      sec('MECHS');
      const r1 = row('MECH'); const ms = sel(r1, Object.keys(CHASSIS).map(id => [id, CHASSIS[id].name]), Object.keys(CHASSIS)[0]);
      btn(r1, 'ADD MECH', '', () => say(h.onDebug('mech', { id: ms.value })));
      btn(r1, 'ADD ALL', '', () => say(h.onDebug('mechAll')));
      sec('LOOT');
      const kinds = [['any', 'Any type']].concat(COMP_ORDER.map(t => [t, COMP_TYPES[t].name]), [['weapon:machine', 'Mech guns'], ['weapon:ascendant', 'Arcane weapons'], ['weapon:mutant', 'Bioid weapons'], ['super:machine', 'Mech supers'], ['super:ascendant', 'Arcane supers'], ['super:mutant', 'Bioid supers']]);
      const r2 = row('TYPE'); const ks = sel(r2, kinds, this._dbgKind || 'any'); ks.addEventListener('change', () => { this._dbgKind = ks.value; });
      const rs = sel(r2, [['-1', 'Any rarity']].concat(RARITY.map((x, i) => [String(i), x.name])), this._dbgRar || '-1'); rs.addEventListener('change', () => { this._dbgRar = rs.value; });
      const cn = document.createElement('input'); cn.type = 'number'; cn.min = 1; cn.max = 50; cn.value = this._dbgN || 1; cn.style.width = '10cqh'; cn.addEventListener('change', () => { this._dbgN = cn.value; }); cn.addEventListener('click', (e) => e.stopPropagation()); r2.appendChild(cn);
      btn(r2, 'ADD LOOT', 'solid', () => say(h.onDebug('loot', { kind: ks.value, rarity: +rs.value, n: Math.max(1, Math.min(50, +cn.value || 1)) })));
      sec('EVERYTHING');
      const r3 = row(); const ub = btn(r3, 'FULL UNLOCK', 'am', () => { if (!this._confirmUn) { this._confirmUn = true; ub.textContent = 'TAP AGAIN: GIVE EVERYTHING'; return; } this._confirmUn = false; say(h.onDebug('unlockAll')); });
      note('Full unlock: every mech, every component, weapon and super at every rarity, 9999 scrap, all dungeons open.');
      sec('TESTING');
      const r4 = row('ALLIES AT START'); const al = sel(r4, [['0', 'None (default)'], ['1', '1 ally'], ['2', '2 allies']], String(st.allies | 0)); al.addEventListener('change', () => h.onSetting && h.onSetting('allies', +al.value));
      note('Applies to the next deployment.');
      this._msgEl = note(this.pauseMsg || '');
    }
    function say(m) { if (!m) return; S.ui_msg = m; const ui = P.__ui; ui.pauseMsg = m; ui._msgEl && (ui._msgEl.textContent = m); if (S.screen === 'game' && !ui.el.menu.classList.contains('hidden')) ui._renderMenu(); }
    P.__ui = this;
  }

  _lvl(it) { return it.lvl ? ` <b class="lvl">+${it.lvl}</b>` : ''; }
  // an item's weight on the mech being looked at: some skill webs make a kind of gear lighter
  _wt(it) { const S = this.state, w = S.profile && CHASSIS[S.chassis] ? weightOn(treeMods(S.chassis, mechOf(S.profile, S.chassis)), it) : it.weight; return w < it.weight - 0.04 ? `<em class="lt">${Math.round(w * 10) / 10}t</em>` : it.weight + 't'; }
  _itemHtml(it, compact) {
    const r = RARITY[it.rarity] || RARITY[0], ct = COMP_TYPES[it.type];
    const sp = it.special ? `<div class="sp" style="color:${r.color}">\u2605 ${esc(it.special.name)}<small>${esc(it.special.desc)}</small></div>` : '';
    const kind = it.type === 'weapon' ? `<span style="color:${CLASS_COL[it.wclass] || '#ccc'}">${CLASS_LABEL[it.wclass] || ''}</span> ${isSuper(it) ? '<span class="stag">SUPER</span> ' : ''}${esc((SUPER_NAMES[it.base] || WEAPON_NAMES[it.base] || 'Weapon').toUpperCase())}` : esc((ct ? ct.name : it.type).toUpperCase());
    return `<div class="nm" style="color:${r.color}">${it.type === 'weapon' || it.type === 'system' ? icon(it.base) : compIcon(it.type)} ${esc(it.name)}${this._lvl(it)}</div><div class="sub">${r.name.toUpperCase()} ${kind} \u00B7 ${this._wt(it)}${compact ? '' : ' \u00B7 \u2699' + (it.value | 0)}</div><div class="mt">${statLines(it.stats, it.base).join('  ')}</div>${it.type === 'system' && SYSTEMS[it.base] ? `<div class="sub">${esc(SYSTEMS[it.base].desc)}</div>` : ''}${sp}`;
  }

  // LOADOUT: stat box, heat panel, weapon groups, then one collapsible dropdown per component type (enable one or more owned parts)
  _tabLoadout(sc) {
    const S = this.state, p = S.profile, cid = S.chassis, ch = chassisFor(cid, mechOf(p, cid));
    const gone = sanitizeWeapons(p, cid);   // an adapter/rig was switched off in SYSTEMS: weapons that no longer fit go back to the stash
    if (gone.length) { S.note = `${gone.map(w => w.name).join(', ')} unequipped: no longer mountable on ${ch.name} (system disabled)`; this.h.onSave && this.h.onSave(); }
    const grp = syncGroups(p, cid), wi = weaponItems(p, cid), sysIds = sysIdsOf(p, cid);
    if (S.note) { const n = document.createElement('div'); n.className = 'note'; n.textContent = '\u26A0 ' + S.note; sc.appendChild(n); S.note = null; }
    const st = this._statBox(sc);
    this._heatPanel(sc, ch, grp, null, st);
    const open = S.open || (S.open = {});
    const mkHead = (key, title, info) => {
      const h = document.createElement('div'); h.className = 'dhead' + (open[key] ? ' open' : '');
      h.innerHTML = `<span class="ar">${open[key] ? '\u25BE' : '\u25B8'}</span>${compIcon(key === 'weapons' ? 'weapon' : key)}<b>${esc(title)}</b>${this.state.profile.stash.some(x => x.isNew && x.type === (key === 'weapons' ? 'weapon' : key)) ? '<i class="ndot"></i>' : ''}<em>${info}</em>`;
      this._on(h, () => { open[key] = !open[key]; this._renderMenu(); }); sc.appendChild(h);
    };
    this._weaponsSection(sc, mkHead, open, grp, wi, sysIds);
    for (const type of COMP_ORDER) {
      const ct = COMP_TYPES[type];
      if (type === 'system') continue;   // devices live in the DEVICES tab
      if (type === 'plating' && ch.noPlating) {
        const d = document.createElement('div'); d.className = 'dhead locked'; d.innerHTML = `<span class="ar">\u2715</span><b>${esc(ct.name.toUpperCase())}</b><em>OPEN FRAME \u2014 plating would choke the aether flow</em>`; sc.appendChild(d); continue;
      }
      const owned = p.stash.filter(x => x.type === type), lo = ((p.loadouts || {})[cid] || {})[type] || [];
      const names = lo.map(id => (p.stash.find(x => x.id === id) || {}).name).filter(Boolean);
      mkHead(type, ct.name.toUpperCase(), `<span class="cnt">${lo.length}/${ct.max}</span> ${names.length ? esc(names.join(', ')) : 'none enabled'} \u00B7 ${owned.length} owned`);
      if (!open[type]) continue;
      if (!owned.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'None owned. Delve and extract with loot.'; sc.appendChild(n); continue; }
      sc.appendChild(this._rarSelect(type));
      const mr = this._minRar(type), shown = owned.filter(x => x.rarity >= mr || lo.includes(x.id));
      shown.sort((a, b) => (lo.includes(b.id) - lo.includes(a.id)) || (b.rarity - a.rarity));
      if (!shown.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'Nothing at or above this rarity.'; sc.appendChild(n); }
      for (const it of shown) {
        const on = lo.includes(it.id), elsewhere = on ? null : enabledOn(p, it.id), r = RARITY[it.rarity] || RARITY[0];
        const row = document.createElement('div'); row.className = 'crow' + (on ? ' on' : '') + (S.sel === it.id ? ' sel' : ''); row.style.borderLeftColor = r.color;
        const body = document.createElement('div'); body.className = 'cb'; body.innerHTML = this._dot(it) + this._itemHtml(it, true) + (elsewhere ? `<div class="sub">enabled on ${esc(CHASSIS[elsewhere] ? CHASSIS[elsewhere].name : elsewhere)} \u2014 enabling here moves it</div>` : '');
        const tg = document.createElement('div'); tg.className = 'tgl' + (on ? ' on' : ''); tg.textContent = on ? 'ON' : 'OFF';
        this._on(tg, () => { this._seen(it); const res = this.h.onToggle && this.h.onToggle(cid, it.id); if (res && !res.ok) S.note = res.reason; this._renderMenu(); });
        row.append(body, tg);
        if (S.sel === it.id && !on && !elsewhere) {
          const acts = document.createElement('div'); acts.className = 'acts';
          const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = this._worth(it);
          this._on(sb, () => { S.sel = null; this._call('onSell', it.id); });
          acts.appendChild(sb); body.appendChild(acts);
        }
        this._on(body, () => { this._seen(it); S.sel = S.sel === it.id ? null : it.id; this._renderMenu(); });
        sc.appendChild(row);
      }
    }
  }

  _dot(it) { return it.isNew ? '<i class="ndot" title="New"></i>' : ''; }
  _seen(it) { if (it && it.isNew) { delete it.isNew; this.h.onSave && this.h.onSave(); } }
  _minRar(key) { const m = this.state.minRar || (this.state.minRar = {}); return m[key] | 0; }
  _rarSelect(key) {
    const wrap = document.createElement('label'); wrap.className = 'rarsel'; wrap.append('MINIMUM RARITY ');
    const sel = document.createElement('select'), cur = this._minRar(key);
    RARITY.forEach((r, i) => { const o = document.createElement('option'); o.value = i; o.textContent = r.name + (i === 0 ? ' (all)' : '+'); if (i === cur) o.selected = true; sel.appendChild(o); });
    sel.addEventListener('change', () => { this.state.minRar[key] = +sel.value | 0; this._renderMenu(); });
    sel.addEventListener('click', (e) => e.stopPropagation());
    wrap.appendChild(sel); return wrap;
  }

  // ---- weapons: ONE merged list (weapons + supers). Equip -> first free hardpoint; once equipped: [DISABLE][1][2][3][4]
  _weaponsSection(sc, mkHead, open, grp, wi, sysIds) {
    const S = this.state, p = S.profile, cid = S.chassis, ch = CHASSIS[cid], nw = ch.slots;
    const su = superItem(p, cid), owned = p.stash.filter(x => x.type === 'weapon');
    const wf = S.wfilter || 'all', un = !!S.wunclaimed;
    mkHead('weapons', 'WEAPONS', `<span class="cnt">${wi.filter(Boolean).length}/${nw}</span> hardpoints \u00B7 super: ${su ? esc(su.name) : 'empty'} \u00B7 ${owned.length} owned`);
    if (!open.weapons) return;
    const fb = document.createElement('div'); fb.className = 'wfilter';
    for (const [id, lab] of [['all', 'ALL'], ['machine', 'MECH'], ['ascendant', 'ARCANE'], ['mutant', 'BIOID']]) { const t = document.createElement('div'); t.className = 'wf' + (wf === id ? ' on' : ''); t.textContent = lab; this._on(t, () => { S.wfilter = id; this._renderMenu(); }); fb.appendChild(t); }
    const ut = document.createElement('div'); ut.className = 'wf tog' + (un ? ' on' : ''); ut.textContent = (un ? '\u2611 ' : '\u2610 ') + 'UNCLAIMED'; ut.title = 'Hide weapons equipped on other mechs'; this._on(ut, () => { S.wunclaimed = !un; this._renderMenu(); }); fb.appendChild(ut);
    sc.appendChild(this._rarSelect('weapons'));
    sc.appendChild(fb);
    const locs = new Map(owned.map(x => [x.id, weaponLoc(p, x.id)])), slotKey = (l) => (l.slot === 'super' ? 99 : l.slot);
    const mr = this._minRar('weapons'), list = owned.filter(x => (x.rarity >= mr || (locs.get(x.id) && locs.get(x.id).cid === cid)) && (wf === 'all' || x.wclass === wf) && !(un && locs.get(x.id) && locs.get(x.id).cid !== cid));
    list.sort((a, b) => { const la = locs.get(a.id), lb = locs.get(b.id), ha = la && la.cid === cid, hb = lb && lb.cid === cid; if (ha !== hb) return ha ? -1 : 1; if (ha) return slotKey(la) - slotKey(lb); return (b.rarity - a.rarity) || a.base.localeCompare(b.base); });
    if (!list.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = owned.length ? 'Nothing matches the filter.' : 'No weapons owned. Delve and extract with loot.'; sc.appendChild(n); }
    for (const it of list) this._weaponRow(sc, it, locs.get(it.id), grp, wi, sysIds);
  }

  _weaponRow(sc, it, loc, grp, wi, sysIds) {
    const S = this.state, p = S.profile, cid = S.chassis, ch = CHASSIS[cid], nw = ch.slots, sup = isSuper(it);
    const here = !!loc && loc.cid === cid, other = loc && !here ? loc : null, why = mountReason(cid, it, sysIds), r = RARITY[it.rarity] || RARITY[0];
    const row = document.createElement('div'); row.className = 'wr' + (here ? ' here' : '') + (why && !here ? ' bad' : '') + (S.sel === it.id ? ' sel' : ''); row.style.borderLeftColor = r.color;
    const top = document.createElement('div'); top.className = 'wtop';
    const body = document.createElement('div'); body.className = 'cb';
    const slotTxt = here ? `<span class="wslot">${loc.slot === 'super' ? 'SUPER SLOT' : 'HP' + (loc.slot + 1)}</span> ` : '';
    const claim = other ? `<div class="sub claim">\u25CF on ${esc(CHASSIS[other.cid] ? CHASSIS[other.cid].name : other.cid)}</div>` : '';
    body.innerHTML = this._dot(it) + this._itemHtml(it, true).replace('<div class="sub">', '<div class="sub">' + slotTxt) + claim + (why && !here ? `<div class="sub" style="color:#ff7a4a">\u2715 ${esc(why)}</div>` : '');
    this._on(body, () => { this._seen(it); S.sel = S.sel === it.id ? null : it.id; this._renderMenu(); });
    const btns = document.createElement('div'); btns.className = 'wbtns';
    const info = this._infoBtn(it, row); btns.appendChild(info.btn);
    if (!here && !why) {
      const full = !sup && wi.every(Boolean), b = document.createElement('div'); b.className = 'gbtn eq' + (full ? ' dis' : ''); b.textContent = other ? 'TAKE' : 'EQUIP';
      if (full) b.title = 'no free hardpoint \u2014 disable one first';
      this._on(b, () => { this._seen(it); const res = this.h.onEquipItem && this.h.onEquipItem(cid, it.id); if (res && !res.ok) S.note = res.reason; this._renderMenu(); });
      btns.appendChild(b);
      if (full) { const n = document.createElement('div'); n.className = 'sub nofree'; n.textContent = 'no free hardpoint \u2014 disable one first'; btns.appendChild(n); }
    }
    top.append(body, btns); row.appendChild(top);
    if (info.panel) row.appendChild(info.panel);
    if (here) {
      const g = document.createElement('div'); g.className = 'wgrp';
      const lab = document.createElement('span'); lab.textContent = 'GROUP'; g.appendChild(lab);
      const d = document.createElement('div'); d.className = 'gbtn wide dis0'; d.textContent = 'DISABLE'; d.title = 'Unequip back to the list';
      this._on(d, () => { const res = this.h.onUnequipItem && this.h.onUnequipItem(cid, it.id); if (res && !res.ok) S.note = res.reason; this._renderMenu(); });
      g.appendChild(d);
      const gi = loc.slot === 'super' ? nw + 1 : loc.slot;
      for (let n = 1; n <= 4; n++) { const b = document.createElement('div'); b.className = 'gbtn' + (grp[gi] === n ? ' on' : ''); b.textContent = n; this._on(b, () => { grp[gi] = n; this.h.onSave && this.h.onSave(); this._renderMenu(); }); g.appendChild(b); }
      row.appendChild(g);
    }
    if (S.sel === it.id && !loc) {
      const acts = document.createElement('div'); acts.className = 'acts';
      const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = this._worth(it);
      this._on(sb, () => { S.sel = null; this._call('onSell', it.id); });
      acts.appendChild(sb); row.appendChild(acts);
    }
    sc.appendChild(row);
  }

  // a store pays the full price; anywhere else gear can only be broken up for half
  _worth(it) { const w = this.h.onWorth ? this.h.onWorth(it) : { shop: true, val: it.value | 0 }; return `${w.shop ? 'SELL' : 'SCRAP'} \u2699${w.val}`; }
  // '?' toggle for a weapon/super: returns {btn, panel|null}; panel is appended by the caller (visible state persists in S.winfo)
  _infoBtn(it, host) {
    const S = this.state, open = S.winfo || (S.winfo = {});
    const btn = document.createElement('div'); btn.className = 'gbtn qm' + (open[it.id] ? ' on' : ''); btn.textContent = '?'; btn.title = 'Details';
    const panel = document.createElement('div'); panel.className = 'winfo'; panel.innerHTML = this._weaponInfo(it); panel.style.display = open[it.id] ? '' : 'none';
    btn.addEventListener('click', (e) => { e.stopPropagation(); unlockAudio(); sfx('ui'); open[it.id] = !open[it.id]; panel.style.display = open[it.id] ? '' : 'none'; btn.classList.toggle('on', !!open[it.id]); });
    return { btn, panel };
  }

  _weaponInfo(it) {
    const r = RARITY[it.rarity] || RARITY[0], s = it.stats || {}, sup = isSuper(it);
    const row = (k, v) => `<div class="ir"><span>${k}</span><b>${v}</b></div>`;
    const f = (v) => (Math.round(v * 10) / 10).toString();
    const dl = (mod, lowerBetter) => { if (!mod || Math.abs(mod) < 0.005) return ''; const good = lowerBetter ? mod < 0 : mod > 0; return ` <i class="${good ? 'up' : 'dn'}">(${mod > 0 ? '+' : '\u2212'}${Math.round(Math.abs(mod) * 100)}%)</i>`; };
    const strong = (el) => { const t = DMG_TYPES[dmgType(el)]; return !t.vs ? '' : row('Strong against', `<span style="color:${t.css}">${t.vs} (${t.bonus})</span>`); };
    const out = [row('Class', `<span style="color:${CLASS_COL[it.wclass] || '#ccc'}">${CLASS_NAME[it.wclass] || it.wclass}</span>${sup ? ' \u00B7 SUPER (ultimate)' : ''}`), `<div class="ir inote">${esc(MOUNT_TXT[it.wclass] || '')}</div>`];
    if (sup) {
      const A = ABILITIES[it.base] || SUPER_FALLBACK[it.base] || {};
      out.push(row('Ability', esc(A.name || SUPER_NAMES[it.base] || it.base)));
      if (A.desc) out.push(`<div class="ir inote">${esc(A.desc)}</div>`);
      if (HARMS.has(it.base)) out.push(strong(A));
      out.push(row('Power', `+${Math.round((s.powerMult || 0) * 100)}%${'' } <small>(damage / duration / area)</small>`), row('Charge rate', `+${Math.round((s.chargeMult || 0) * 100)}%`));
      if (A.drain > 0) out.push(row('Meter', `drains in ~${(1 / A.drain / (1 + 0) ).toFixed(0)}s at full charge`)); else if (A.delay) out.push(row('Meter', 'spends the whole meter on release'));
    } else {
      const W = WEAPONS[it.base];
      if (W) {
        out.push(strong(W));
        const dm = s.dmgMult || 0, rm = s.rateMult || 0, hm = Math.max(-0.8, s.heatMult || 0), gm = s.rangeMult || 0, n = W.count || 1;
        if (W.ramp) {
          const d = W.dmg * W.rate * (1 + dm) * (1 + rm), h = W.heat * W.rate * (1 + hm) * (1 + rm);
          out.push(row('Damage/sec', `${f(d)} \u2192 ${f(d * W.ramp.dmg)}${dl(dm)} <small>after ${W.ramp.t}s on one target</small>`), row('Range', `${f(W.range * (1 + gm))}m${dl(gm)} <small>base ${f(W.range)}</small>`), row('Heat/sec', `${f(h)}${dl(hm, true)}`));
          out.push('<div class="ir inote">Losing the target or switching to another starts the build-up over.</div>');
        } else if (W.uses) {
          const ch = CHASSIS[this.state.chassis] || {}, mods = computeStats(this.state.chassis, enabledItems(this.state.profile, this.state.chassis), undefined, undefined, mechOf(this.state.profile, this.state.chassis)).mods, u = missileUses(W.uses, ch, mods, it.special && it.special.id), v = W.dmg * (1 + dm) * n * (mods.missileDmg || 1), bon = u - W.uses;
          out.push(row('Damage/launch', `${Math.round(v)}${n > 1 ? ` <small>${n} \u00D7 ${Math.round(W.dmg * (1 + dm))}</small>` : ''}${dl(dm)}`), row('Uses', `${u}${bon > 0 ? ` <i class="up">(+${bon})</i> <small>on this mech</small>` : ''}`));
          if (u > 1) out.push(row('Reload', `${f(W.reloadT / (1 + rm) / (mods.missileRate || 1))}s${dl(rm)}`)); out.push(row('Range', `${f(W.range * (1 + gm))}m${dl(gm)}`), row('Blast', `${W.aoe}m`), row('Heat/launch', `${f(W.heat * (1 + hm))}${dl(hm, true)}`));
          out.push(`<div class="ir inote">${W.homing ? 'Homing. ' : 'Flies straight. '}Tap its group to launch. Refill at a repair bay. In a group with guns it waits for a target worth it.</div>`);
        } else {
        out.push(row('Damage/shot', `${f(W.dmg * (1 + dm))}${n > 1 ? ' \u00D7 ' + n : ''}${dl(dm)} <small>base ${f(W.dmg)}</small>`));
        out.push(row('Fire rate', `${f(W.rate * (1 + rm))}/s${dl(rm)} <small>base ${f(W.rate)}</small>`));
        out.push(row('Dmg/sec (approx)', f(W.dmg * (1 + dm) * n * W.rate * (1 + rm))));
        out.push(row('Range', `${f(W.range * (1 + gm))}m${dl(gm)} <small>base ${f(W.range)}</small>`));
        out.push(row('Heat/shot', `${(W.heat * (1 + hm)).toFixed(1)}${dl(hm, true)} <small>base ${W.heat.toFixed(1)}</small>`));
        if (W.ammo) out.push(row('Ammo', `${W.ammo} rounds \u00B7 ${W.reloadT}s reload`));
        const notes = [W.melee ? 'hits everything in front of you, within reach' : '', W.melee && W.melee.stun ? 'stuns' : '', W.fire ? 'sets targets on fire' : '', W.pierce ? `pierces ${W.pierce}` : '', W.chain ? `chains to ${W.chain} more (${W.chainR}m)` : '', W.aoe ? `blast radius ${W.aoe}m` : '', W.homing ? 'homing' : '', W.lob ? 'lobbed shell' : '', W.linger ? `leaves a ${W.linger.r}m ${W.linger.slow ? 'slowing ' : ''}pool (${W.linger.dps} dps, ${W.linger.life}s)` : '', n > 1 ? `${n} projectiles per shot` : ''].filter(Boolean);
        if (notes.length) out.push(row(W.melee ? 'Swing' : 'Projectile', esc(notes.join(' \u00B7 '))));
        }
      }
    }
    out.push(row('Weight', this._wt(it)), row('Rarity', `<span style="color:${r.color}">${r.name}</span>`), row('Value', '\u2699' + (it.value | 0)));
    if (it.special) out.push(`<div class="ir sp" style="color:${r.color}">\u2605 ${esc(it.special.name)}<small>${esc(it.special.desc)}</small></div>`);
    return out.join('');
  }

  // DEVICES (internally 'system'): secondary devices found as loot (radar, reader, visualizer, targeting...). Rarity = stronger effect + less heat. Enabled per mech.
  _tabSystems(sc) {
    const S = this.state, p = S.profile, cid = S.chassis, ct = COMP_TYPES.system;
    const owned = p.stash.filter(x => x.type === 'system'), lo = ((p.loadouts || {})[cid] || {}).system || [];
    const st = computeStats(cid, enabledItems(p, cid), weaponItems(p, cid), superItem(p, cid), mechOf(p, cid));
    let heat = 0; for (const se of st.sys) if (SYSTEMS[se.id]) heat += SYSTEMS[se.id].heat * se.heatMul;
    if (S.note) { const n = document.createElement('div'); n.className = 'note'; n.textContent = '\u26A0 ' + S.note; sc.appendChild(n); S.note = null; }
    const h2 = document.createElement('div'); h2.className = 'sect'; h2.textContent = `DEVICES \u2014 ${lo.length}/${ct.max} RUNNING \u00B7 POWER DRAW +${heat.toFixed(1)} HEAT/s  (found in crates, caches and vaults; drawn constantly during a run)`; sc.appendChild(h2);
    this._heatPanel(sc, chassisFor(cid, mechOf(p, cid)), syncGroups(p, cid), null, st);
    if (!owned.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'No devices yet. Delve and extract with loot.'; sc.appendChild(n); return; }
    sc.appendChild(this._rarSelect('system'));
    const mr = this._minRar('system'), shown = owned.filter(x => x.rarity >= mr || lo.includes(x.id));
    shown.sort((x, y) => (lo.includes(y.id) - lo.includes(x.id)) || (y.rarity - x.rarity));
    if (!shown.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'Nothing at or above this rarity.'; sc.appendChild(n); }
    for (const it of shown) {
      const on = lo.includes(it.id), elsewhere = on ? null : enabledOn(p, it.id), r = RARITY[it.rarity] || RARITY[0], def = SYSTEMS[it.base] || {};
      const row = document.createElement('div'); row.className = 'crow' + (on ? ' on' : '') + (S.sel === it.id ? ' sel' : ''); row.style.borderLeftColor = r.color;
      const body = document.createElement('div'); body.className = 'cb';
      body.innerHTML = this._dot(it) + `<div class="nm" style="color:${r.color}">${icon(it.base)} ${esc(it.name)}${this._lvl(it)}</div><div class="sub">${r.name.toUpperCase()} DEVICE \u00B7 ${this._wt(it)} \u00B7 heat +${((def.heat || 0) * (1 + ((it.stats || {}).sysHeat || 0))).toFixed(1)}/s</div><div class="mt">${statLines(it.stats, it.base).join('  ')}</div><div class="sub">${esc(def.desc || '')}</div>` + (elsewhere ? `<div class="sub">enabled on ${esc(CHASSIS[elsewhere] ? CHASSIS[elsewhere].name : elsewhere)} \u2014 enabling here moves it</div>` : '');
      const tg = document.createElement('div'); tg.className = 'tgl' + (on ? ' on' : ''); tg.textContent = on ? 'ON' : 'OFF';
      this._on(tg, () => { this._seen(it); const res = this.h.onToggle && this.h.onToggle(cid, it.id); if (res && !res.ok) S.note = res.reason; this._renderMenu(); });
      row.append(body, tg);
      if (S.sel === it.id && !on && !elsewhere) {
        const acts = document.createElement('div'); acts.className = 'acts';
        const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = this._worth(it);
        this._on(sb, () => { S.sel = null; this._call('onSell', it.id); });
        acts.appendChild(sb); body.appendChild(acts);
      }
      this._on(body, () => { this._seen(it); S.sel = S.sel === it.id ? null : it.id; this._renderMenu(); });
      sc.appendChild(row);
    }
  }

  // heat vs cooling what-if: every heat source as a toggleable bar segment (toggles here never change the real loadout)
  _heatPanel(sc, ch, grp, sysList, stc) {
    const S = this.state, mods = stc.mods, sim = S.heatSim || (S.heatSim = {});
    const on = (k, d) => (sim[k] === undefined ? d : sim[k]);
    const cool0 = (ch.cool + stc.coolAdd) * mods.coolMult, cap = ch.heatCap * mods.heatCapMult;
    const WCOL = ['#e8742a', '#f0a030', '#d9502a', '#ffcf60'], items = [];
    items.push({ k: 'move', label: 'MOVE', icon: icon('move'), col: '#a8946c', def: true, kind: 'move' });
    for (let g = 1; g <= 4; g++) {
      const ws = (stc.weapons || []).filter((w, i) => w && grp[i] === g); if (!ws.length) continue;   // equipped weapons only, with their item modifiers
      items.push({ k: 'g' + g, label: 'G' + g, icon: gIcon(ws[0].id), col: WCOL[g - 1], def: true, kind: 'weapon', ws: ws.filter(w => WEAPONS[w.id]).map(w => ({ d: WEAPONS[w.id], rm: w.rateMult || 1, hm: w.heatMult || 1 })), tip: ws.map(w => gName(w.id)).join(' + ') });
    }
    for (const se of (stc.sys || [])) if (SYSTEMS[se.id]) { const id = se.id; items.push({ k: 's' + id, label: SYSTEMS[id].name.replace(/^Radar: /, 'Radar ').replace('Chassis ', '').replace('Speed Booster', 'Booster').replace('Kick Thrusters', 'Thrusters').replace('Targeting Computer', 'Targeting').replace('Health Reader', 'Reader'), icon: icon(id), col: '#8fb86a', def: true, kind: 'sys', heat: SYSTEMS[id].heat * se.heatMul }); }
    for (const id of [ch.utility, stc.superId]) {
      const a = id && ABILITIES[id]; if (!a) continue;
      if (id === 'shield' && !stc.sh.max) continue;
      const heat = id === 'shield' ? stc.sh.heat : (a.upkeep || 0) + (a.pulseHeat && a.interval ? a.pulseHeat / a.interval : 0);
      if (id === 'overdrive') items.push({ k: 'a' + id, label: a.name, icon: icon(id), col: '#6ab0c8', def: false, kind: 'od', tag: '\u00BD HEAT' });
      else if (heat > 0) items.push({ k: 'a' + id, label: a.name, icon: icon(id), col: '#6ab0c8', def: false, kind: 'abil', heat });
    }
    if (ch.utility !== 'shield' && stc.sh.max) items.push({ k: 'sh', label: 'Shield', icon: icon('shield'), col: '#6ab0c8', def: true, kind: 'sys', heat: stc.sh.heat });
    const isOn = (it) => on(it.k, it.def);
    const od = items.some(i => i.kind === 'od' && isOn(i));
    const wMul = od ? 2.5 : 1, hMul = od ? 0.5 : 1;
    const cooling = cool0 * 1.5;
    // ammo weapons: average heat over the whole fire+reload cycle (cooling keeps running during reload)
    const wHeat = (w) => { const d = w.d, r = d.rate * w.rm * wMul, h = d.heat * hMul * w.hm; return d.uses ? h * w.rm / d.reloadT : d.ammo ? h * d.ammo / (d.ammo / r + d.reloadT) : h * r; };
    for (const it of items) if (it.ws) it.heat = it.ws.reduce((a, d) => a + wHeat(d), 0);
    for (const it of items) it.v = it.kind === 'move' ? cool0 * 0.5 : (it.heat || 0) * (it.kind === 'weapon' ? 1 : hMul);
    const act = items.filter(i => isOn(i) && i.v > 0), total = act.reduce((a, i) => a + i.v, 0), net = total - cooling, held = isOn({ k: ch.utility === 'shield' ? 'ashield' : 'sh', def: ch.utility !== 'shield' }) ? stc.sh.claim || 0 : 0, scale = Math.max(total, cooling) * 1.08 || 1;
    const box = document.createElement('div'); box.className = 'heatbox';
    const verdict = net <= 0 ? '<span class="ok">STABLE</span>' : `<span class="bad">OVERHEAT ${Math.max(1, Math.round((cap - held) / net))}s <small>NONSTOP FIRE</small></span>`, claim = held ? `<div class="hclaim">Shield holds <b>${Math.round(held)}</b> of ${Math.round(cap)} heat. Overheat and it drops.</div>` : '';
    box.innerHTML = `<div class="hh"><span>HEAT <b>+${total.toFixed(1)}</b></span><span>COOL <b>\u2212${cooling.toFixed(1)}</b></span><span>NET <b class="${net > 0 ? 'bad' : 'ok'}">${net > 0 ? '+' : ''}${net.toFixed(1)}/s</b></span>${verdict}</div>${claim}`;
    const bar = document.createElement('div'); bar.className = 'hbar';
    for (const it of act) { const s = document.createElement('i'); s.style.width = (it.v / scale * 100) + '%'; s.style.background = it.col; s.title = it.label + ' +' + it.v.toFixed(1); bar.appendChild(s); }
    const mk = document.createElement('u'); mk.style.left = (cooling / scale * 100) + '%'; bar.appendChild(mk);
    box.appendChild(bar);
    const chips = document.createElement('div'); chips.className = 'hchips';
    for (const it of items) {
      const c = document.createElement('div'); c.className = 'hchip' + (isOn(it) ? ' on' : ''); c.title = it.tip || '';
      c.innerHTML = `<s style="background:${it.col}"></s>${it.icon || ''} ${esc(it.label)} <b>${it.tag || (it.kind === 'move' ? '+' + it.v.toFixed(1) : '+' + (it.v || 0).toFixed(1))}</b>`;
      this._on(c, () => { sim[it.k] = !isOn(it); sfx('ui', 0.3); this._renderMenu(); });
      chips.appendChild(c);
    }
    box.appendChild(chips); sc.appendChild(box);
  }

  _call(name, ...args) {
    const r = this.h[name] && this.h[name](...args);
    if (r && typeof r === 'object' && r.stash) this.state.profile = r;
    this._renderMenu();
  }

  // --------------------------------------------------------------- Result
  showResult(res) {
    if (res.camp) { this.setMinimapExpanded(false); this.root.classList.add('inmenu'); renderCampaignResult(this, res); this._syncBtn(); this.wipe(); return; }
    const R = this.el.result, ok = res.type === 'extracted';
    this.setMinimapExpanded(false);
    R.classList.remove('hidden');
    this.root.classList.add('inmenu'); this._syncBtn();
    const loot = (res.loot || []).slice().sort((a, b) => b.rarity - a.rarity); this.wipe();
    R.innerHTML = `<div class="result ${ok ? 'ok' : 'dead'}${ok && loot.length ? '' : ' solo'}"><h2>${ok ? 'EXTRACTED' : res.type === 'escaped' ? 'EJECTED' : 'MECH LOST'}</h2>
      <div class="rs">${esc(res.dungeonName || '')}${ok ? '' : ' \u2014 LOOT LOST'}</div>
      <div class="row"><div>${icon('kills')}<em data-n="${res.kills | 0}">0</em><small>KILLS</small></div><div>${icon('scrap')}<em data-n="${res.scrap | 0}">0</em><small>SCRAP</small></div><div>${icon('loot')}<em data-n="${ok ? loot.length : 0}">0</em><small>LOOT</small></div></div>
      <div class="lootlist"></div><div class="acts"></div></div>`;
    const list = R.querySelector('.lootlist'), acts = R.querySelector('.acts');
    if (ok && loot.length) loot.forEach((it, i) => { const d = document.createElement('div'); d.className = 'item rev r' + it.rarity; d.style.setProperty('--c', (RARITY[it.rarity] || RARITY[0]).color); d.style.animationDelay = (0.45 + Math.min(i, 10) * 0.11) + 's'; d.style.borderLeftColor = (RARITY[it.rarity] || RARITY[0]).color; d.innerHTML = this._itemHtml(it); if (it.type === 'weapon') { const ib = this._infoBtn(it); ib.btn.classList.add('corner'); d.style.position = 'relative'; d.append(ib.btn, ib.panel); } list.appendChild(d); });
    else list.remove();
    { const t0 = performance.now() + 250, els = [...R.querySelectorAll('[data-n]')], step = () => { if (!R.contains(els[0])) return; const k = Math.max(0, Math.min(1, (performance.now() - t0) / 900)), e = 1 - Math.pow(1 - k, 3); for (const x of els) x.textContent = Math.round(+x.dataset.n * e); if (k < 1) requestAnimationFrame(step); }; step(); }
    const mk = (txt, cls, fn) => { const b = document.createElement('div'); b.className = 'btn ' + cls; b.textContent = txt; this._on(b, fn); acts.appendChild(b); };
    if (ok) { mk('REDEPLOY', '', () => this.h.onRetry && this.h.onRetry()); mk('BASE', 'solid', () => (this.h.onExtractContinue || this.h.onMenu || (() => {}))()); }
    else if (res.rogue) mk('NEW RUN', 'solid', () => this.h.onMenu && this.h.onMenu());
    else { mk('MENU', '', () => this.h.onMenu && this.h.onMenu()); mk('RETRY', 'solid', () => this.h.onRetry && this.h.onRetry()); }
  }
}
