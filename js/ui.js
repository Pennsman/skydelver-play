// Skydelver UI: HUD, minimap, menus, results. DOM lives in index.html (HUD) and is built here (menu/result).
import { CHASSIS, DUNGEONS, RARITY, COMP_TYPES, COMP_ORDER, computeStats, enabledItems, enabledOn, statLines, SYSTEMS, defaultGroups, DEFAULT_SYSTEMS,
  WEAPON_NAMES, WEAPON_CLASS, CLASS_LABEL, weaponItems, mountReason, sanitizeWeapons, sysIdsOf, syncGroups, SUPER_NAMES, isSuper, weaponLoc, superItem } from './data.js';
import { sfx, unlockAudio } from './audio.js';
import { WEAPONS, ABILITIES } from './combat.js';

const ABIL = {
  shield: ['Shield Bubble', '\u{1F6E1}\uFE0F'], cloak: ['Cloak', '\u{1F47B}'], dash: ['Dash', '\u{1F4A8}'], repair: ['Repair Burst', '\u{1F527}'],
  blastWave: ['Blast Wave', '\u{1F4A5}'], coolantBurst: ['Coolant Burst', '\u2744\uFE0F'],
  orbitalStrike: ['Orbital Strike', '\u2604\uFE0F'], overdrive: ['Overdrive', '\u{1F525}'], sanctuary: ['Sanctuary', '\u{1F54A}\uFE0F'],
  staticVeil: ['Static Veil', '\u26A1'], phaseShift: ['Phase Shift', '\u{1F300}'], gravityWell: ['Gravity Well', '\u{1F573}\uFE0F'], stormSurge: ['Storm Surge', '\u{1F329}\uFE0F'], mirage: ['Mirage', '\u{1F47E}'], meteorCall: ['Meteor Call', '\u2604\uFE0F'], tempest: ['Tempest', '\u{1F300}'], eclipse: ['Eclipse', '\u{1F311}'], supernova: ['Supernova', '\u{1F31F}'],
  rampage: ['Feral Rampage', '\u{1F98D}'], deadeye: ['Deadeye', '\u{1F3AF}'],
};
const CLASS_NAME = { machine: 'Mech gun', ascendant: 'Arcane', mutant: 'Mutation' };
const MOUNT_TXT = { machine: 'Mounts on Mech chassis and Mutants. Ascendants need the Gun Mount Rig system.', ascendant: 'Mounts on Ascendants. Mech chassis need the Aether Adapter system. Mutants cannot channel it.', mutant: 'Mounts on Mutants. Any other chassis needs the Biograft Harness system.' };
// fallback descriptions for supers whose ability is missing from combat.js ABILITIES
const SUPER_FALLBACK = { rampage: { name: 'Feral Rampage', icon: '\u{1F98D}', drain: 0.12, desc: 'The mutant frenzy: faster, harder-hitting and resistant to damage while the meter drains.' } };
const CLASS_COL = { machine: '#8fb8d8', ascendant: '#c89cff', mutant: '#9fd47a' };
const gIcon = (id) => id.startsWith('ab:') ? ((ABIL[id.slice(3)] || [])[1] || '\u2022') : (WEAPON_ICON[id] || '\u2022');
const gName = (id) => id.startsWith('ab:') ? ((ABIL[id.slice(3)] || [id])[0]) : (WEAPON_NAMES[id] || id);
const WEAPON_ICON = { autocannon: '\u{1F52B}', missiles: '\u{1F680}', railgun: '\u26A1', pulse: '\u{1F4A0}', scatter: '\u{1F4A5}', laser: '\u{1F506}', arc: '\u{1F329}\uFE0F', stormbolt: '\u26C8\uFE0F', needle: '\u{1F5E1}\uFE0F', voidlash: '\u{1F300}', starfire: '\u{1F320}', cinderlance: '\u{1F531}', sporepod: '\u{1F344}', bonespur: '\u{1F9B4}', acidspitter: '\u{1F9EA}' };
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export class UI {
  constructor(root, handlers = {}) {
    this.root = root; this.h = handlers;
    const $ = (id) => root.querySelector('#' + id);
    this.el = {};
    for (const id of ['hud', 'hpFill', 'shFill', 'hpBar', 'hpTxt', 'heatBar', 'heatFill', 'heatTxt', 'heatLbl', 'dName', 'dScrap', 'dLoot',
      'bossBar', 'bossFill', 'bossName', 'bossTxt', 'toasts', 'extract', 'extractRing', 'minimap', 'vignette', 'lowhp', 'menu', 'result',
      'btnUtility', 'menuBtn', 'pause']) this.el[id] = $(id);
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
  }

  // ---------------------------------------------------------------- HUD
  _set(key, val, fn) { if (this.cache[key] !== val) { this.cache[key] = val; fn(val); } }
  _syncBtn() {
    const up = (el) => !this.el[el].classList.contains('hidden');
    this.el.menuBtn.classList.toggle('hidden', !((this.hudOn || (up('menu') && this.state.titleSeen)) && !up('result')));
  }
  showHud(show) {
    this.hudOn = !!show; this._syncBtn();
    this.el.hud.classList.toggle('hidden', !show);
    if (!show) { this.setMinimapExpanded(false); this.el.lowhp.classList.remove('on'); this.el.toasts.innerHTML = ''; }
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
    set('hp', Math.round(hpF * 200), () => { E.hpFill.style.transform = `scaleX(${hpF})`; });
    set('hpt', Math.ceil(hud.hp) + '|' + Math.ceil(hud.maxHp), () => { E.hpTxt.textContent = `${Math.ceil(hud.hp)} / ${Math.ceil(hud.maxHp)}`; });
    const low = hpF < 0.3 && hud.hp > 0;
    set('low', low, (v) => { E.hpBar.classList.toggle('low', v); E.lowhp.classList.toggle('on', v); });
    if (low) { const n = performance.now(); if (n - this._lowSfx > 2500) { this._lowSfx = n; sfx('lowhp'); } }
    const sh = hud.shield > 0 ? Math.min(1, hud.shield / Math.max(1, hud.maxHp * 0.5)) : 0;
    set('sh', Math.round(sh * 100), () => { E.shFill.style.transform = `scaleX(${sh})`; });
    const heatF = hud.maxHeat > 0 ? Math.max(0, Math.min(1, hud.heat / hud.maxHeat)) : 0;
    set('ht', Math.round(heatF * 200), () => { E.heatFill.style.transform = `scaleX(${heatF})`; });
    set('htt', Math.round(heatF * 100) + (hud.overheated ? 'o' : ''), () => { E.heatTxt.textContent = hud.overheated ? 'VENTING' : Math.round(heatF * 100) + '%'; });
    set('hot', heatF > 0.8 && !hud.overheated, (v) => E.heatBar.classList.toggle('hot', v));
    set('over', !!hud.overheated, (v) => { E.heatBar.classList.toggle('over', v); E.heatLbl.textContent = v ? 'OVERHEAT' : 'HEAT'; });

    set('dn', run.dungeonName, (v) => { E.dName.textContent = v || ''; });
    set('sc', hud.scrap ?? run.scrap, (v) => { E.dScrap.textContent = '\u2699 ' + (v | 0); });
    set('lc', run.lootCount, (v) => { E.dLoot.textContent = '\u25C6 ' + (v | 0); });

    // abilities
    this._btn('utility', hud.utility);

    // weapon groups (fixed slot per group id)
    const gs = hud.groups || [];
    for (let i = 0; i < 4; i++) {
      const B = this.gb[i], g = gs.find(x => x.id === i + 1);
      set('gv' + i, !!g, (v) => { B.el.classList.toggle('hidden', !v); if (!v) B.rl.classList.add('hidden'); });
      if (!g) continue;
      set('gk' + i, g.ids.join(), () => {
        const u = [...new Set(g.ids)]; B.ico.textContent = u.map(gIcon).join('');
        B.nm.textContent = u.map(w => (w.startsWith('ab:') ? gName(w).split(' ').pop() : gName(w)).slice(0, 7).toUpperCase()).join('+') + (g.ids.length > 1 && u.length === 1 ? ' x' + g.ids.length : '');
      });
      set('go' + i, !!g.on, (v) => B.el.classList.toggle('on', v));
      const hasBar = g.ammoMax > 0 || g.bar !== undefined;
      set('ge' + i, !hasBar, (v) => B.ammo.classList.toggle('empty', v));
      if (hasBar) { const f = g.ammoMax > 0 ? (g.reloading ? g.reloading : g.ammo / g.ammoMax) : g.bar; set('gf' + i, Math.round(f * 100), () => { B.fill.style.transform = `scaleX(${f})`; }); set('gr' + i, !!g.reloading, (v) => B.el.classList.toggle('reloading', v)); }
      set('gc' + i, !!g.canReload, (v) => B.rl.classList.toggle('hidden', !v));
    }
    // boss
    const b = run.boss;
    set('boss', !!b, (v) => E.bossBar.classList.toggle('hidden', !v));
    if (b) {
      const f = Math.max(0, Math.min(1, b.hp / b.max));
      set('bf', Math.round(f * 300), () => { E.bossFill.style.transform = `scaleX(${f})`; });
      set('bn', b.name, (v) => { E.bossName.textContent = (v || 'BOSS').toUpperCase(); });
      set('bt', Math.ceil(b.hp), (v) => { E.bossTxt.textContent = v; });
    }
    // extraction
    const ex = run.extractFrac || 0;
    set('ex', ex > 0.001, (v) => E.extract.classList.toggle('hidden', !v));
    if (ex > 0.001) set('exr', Math.round(ex * 100), () => E.extractRing.style.setProperty('--p', (ex * 360) + 'deg'));
  }

  _btn(key, a, isUlt) {
    const B = this.btns[key]; if (!a) return;
    const set = this._set.bind(this);
    set(key + 'i', a.icon, (v) => { B.ico.textContent = v || '\u2022'; });
    set(key + 'n', a.name, (v) => { B.nm.textContent = (v || key).toUpperCase().split(' ')[0].slice(0, 9); B.el.title = v || ''; });
    // meter ring: ultimate charge, or shield integrity for the shield projector
    const meter = isUlt || a.id === 'shield';
    set(key + 'm', meter, (v) => B.el.classList.toggle('meter', v));
    if (meter) { const ch = Math.max(0, Math.min(1, a.charge ?? 0)); set(key + 'ch', Math.round(ch * 180), () => B.ring.style.setProperty('--p', (ch * 360) + 'deg')); }
    set(key + 'up', a.upkeep > 0 ? Math.round(a.upkeep) : 0, (v) => { B.up.textContent = v > 0 ? '+' + v + '/s' : ''; });
    set(key + 'ac', !!a.active, (v) => { B.el.classList.toggle('on', v); B.st.textContent = v ? 'ON' : ''; });
    set(key + 'r', !!a.ready && !a.active, (v) => B.el.classList.toggle('ready', v));
    const lk = !!a.locked || (!a.ready && !a.active);
    set(key + 'lk', lk, (v) => B.el.classList.toggle('locked', v));
    set(key + 'lt', a.locked ? Math.ceil(a.lockT) : 0, (v) => { B.lock.textContent = v > 0 ? v : ''; });
  }

  toast(text, kind = 'info', ms = 2200) {
    const t = document.createElement('div');
    t.className = 'toast ' + kind; t.textContent = text;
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
    // floors (explored only)
    for (const f of dungeon.floors) {
      if (!f.explored) continue;
      const room = f.roomId >= 0 ? mm.roomById.get(f.roomId) : null;
      let col = 'rgba(96,78,58,.7)';
      if (room) {
        switch (room.type) {
          case 'combat': col = room.cleared ? 'rgba(60,170,90,.65)' : 'rgba(210,60,60,.7)'; break;
          case 'boss': col = room.cleared ? 'rgba(60,170,90,.65)' : 'rgba(230,50,130,.75)'; break;
          case 'loot': col = 'rgba(220,170,40,.65)'; break;
          case 'exit': case 'start': col = 'rgba(235,222,190,.6)'; break;
          case 'rest': col = 'rgba(140,190,80,.6)'; break;
          default: col = 'rgba(130,112,88,.6)';
        }
      }
      c.fillStyle = col;
      c.fillRect(X(f.minX), Z(f.minZ), (f.maxX - f.minX) * sc, (f.maxZ - f.minZ) * sc);
      if (room) { c.strokeStyle = 'rgba(230,180,110,.38)'; c.lineWidth = 1; c.strokeRect(X(f.minX), Z(f.minZ), (f.maxX - f.minX) * sc, (f.maxZ - f.minZ) * sc); }
    }
    // curved rooms: carve the wall-mass corners/bumps out of the rect and trace interior curved walls
    for (const r of dungeon.rooms) {
      if (!r.explored || (!r.fills && !r.curves)) continue;
      if (r.fills) {
        c.save(); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000';
        for (const f of r.fills) { c.beginPath(); f.poly.forEach((p, i) => (i ? c.lineTo(X(p[0]), Z(p[1])) : c.moveTo(X(p[0]), Z(p[1])))); c.closePath(); c.fill(); }
        c.restore();
        c.strokeStyle = 'rgba(230,180,110,.5)'; c.lineWidth = 1;
        for (const f of r.fills) { c.beginPath(); f.arc.forEach((p, i) => (i ? c.lineTo(X(p[0]), Z(p[1])) : c.moveTo(X(p[0]), Z(p[1])))); c.stroke(); }
      }
      if (r.curves) { c.strokeStyle = 'rgba(230,180,110,.75)'; c.lineWidth = 1.5; for (const cu of r.curves) { c.beginPath(); cu.forEach((p, i) => (i ? c.lineTo(X(p[0]), Z(p[1])) : c.moveTo(X(p[0]), Z(p[1])))); c.stroke(); } }
    }
    const explored = (rid) => { const r = mm.roomById.get(rid); return r && r.explored; };
    const dot = (x, z, r, col) => { c.fillStyle = col; c.beginPath(); c.arc(X(x), Z(z), r, 0, 7); c.fill(); };
    const u = Math.max(2, W / 80) * (big ? 1.6 : 1);
    for (const p of dungeon.exitPads || []) { if (!big && Math.hypot(p.x - ox, p.z - oz) > 60) continue; c.strokeStyle = '#f0c878'; c.lineWidth = 2; c.beginPath(); c.arc(X(p.x), Z(p.z), u * 1.6, 0, 7); c.stroke(); dot(p.x, p.z, u * 0.6, '#f0c878'); }
    for (const n of dungeon.lootNodes || []) if (!n.taken && explored(n.roomId)) dot(n.x, n.z, u, n.kind === 'vault' ? '#ffffff' : '#ffc030');
    for (const n of dungeon.repairNodes || []) if (!n.used && explored(n.roomId)) { c.fillStyle = '#5fe07a'; c.fillRect(X(n.x) - u, Z(n.z) - u * 0.35, u * 2, u * 0.7); c.fillRect(X(n.x) - u * 0.35, Z(n.z) - u, u * 0.7, u * 2); }
    if (ents) {
      for (const p of ents.pickups || []) dot(p.x, p.z, u * 0.5, '#a0ffd0');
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
    if (big) { c.fillStyle = 'rgba(240,200,140,.75)'; c.font = `700 ${Math.round(W / 36)}px ui-monospace,Consolas,monospace`; c.textAlign = 'center'; c.fillText('TAP MAP TO CLOSE', W / 2, H - Math.round(W / 14)); }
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
  showModeSelect() { this.state.screen = 'mode'; this.closePause(true); this.showMenu(); }

  _on(el, fn) { el.addEventListener('click', (e) => { e.stopPropagation(); unlockAudio(); sfx('ui'); fn(e); }); return el; }

  _renderMenu() {
    const S = this.state, p = S.profile, M = this.el.menu;
    const prevEl = M.querySelector('.scroll');
    const prevScroll = prevEl ? prevEl.scrollTop : 0, prevLeft = prevEl ? prevEl.scrollLeft : 0;
    if (!S.titleSeen) {
      M.classList.add('titlescreen');
      M.innerHTML = `<div class="title"><div class="rune">\u25C6 \u2756 \u25C6</div><h1><span>SKY</span><em>DELVER</em></h1><div class="sub">MECH DUNGEON DELVER</div>
        <div class="tap">TAP TO BEGIN</div><div class="tagline">Crew your mech. Breach the ruins.<br>Push your luck. Extract with the loot.</div></div>`;
      M.onclick = () => { M.classList.remove('titlescreen'); S.titleSeen = true; unlockAudio(); sfx('ui'); this._renderMenu(); this._syncBtn(); };
      return;
    }
    M.onclick = null;
    if (S.screen === 'mode') return this._renderMode(M);
    if (S.screen === 'pick') return this._renderPick(M);
    if (p.owned && !p.owned.includes(S.chassis)) S.chassis = p.owned[0];
    if (p.openDungeons && !p.openDungeons.includes(S.dungeon)) S.dungeon = p.openDungeons[0];
    const tabs = [['mech', 'MECH'], ['dungeon', 'DUNGEON'], ['loadout', 'LOADOUT'], ['systems', 'DEVICES']];
    M.innerHTML = '';
    const tabBar = document.createElement('div'); tabBar.className = 'tabs';
    tabs.forEach(([id, label]) => { const t = document.createElement('div'); t.className = 'tab' + (S.tab === id ? ' on' : ''); t.textContent = label; if ((id === 'loadout' || id === 'systems') && S.profile && S.profile.stash.some(x => x.isNew && ((x.type === 'system') === (id === 'systems')))) { const d = document.createElement('i'); d.className = 'ndot'; t.appendChild(d); } this._on(t, () => { S.tab = id; S.sel = null; this._renderMenu(); }); tabBar.appendChild(t); });
    const topRow = document.createElement('div'); topRow.className = 'topRow'; topRow.appendChild(tabBar); M.appendChild(topRow);
    const head = document.createElement('div'); head.className = 'head';
    const titles = { mech: 'SELECT CHASSIS', dungeon: 'SELECT TARGET', loadout: 'MECH LOADOUT', systems: 'DEVICES' };
    head.innerHTML = `<b>${titles[S.tab]}</b><span>\u2699 ${p.scrap | 0}</span>`;
    topRow.appendChild(head);
    const isRow = S.tab === 'mech' || S.tab === 'dungeon';
    const sc = document.createElement('div'); sc.className = 'scroll' + (S.tab === 'mech' ? ' row' : S.tab === 'dungeon' ? ' row three' : '');
    if (isRow) { const wrap = document.createElement('div'); wrap.className = 'rowwrap'; wrap.appendChild(sc); M.appendChild(wrap); this._rowScroll(sc, wrap); } else M.appendChild(sc);
    if (S.tab === 'mech') this._tabMech(sc); else if (S.tab === 'dungeon') this._tabDungeon(sc); else if (S.tab === 'systems') this._tabSystems(sc); else this._tabLoadout(sc);
    const ch = CHASSIS[S.chassis], dg = DUNGEONS[S.dungeon];
    const dep = document.createElement('div'); dep.className = 'deploy'; dep.textContent = 'DEPLOY';
    this._on(dep, () => { p.lastChassis = S.chassis; p.lastDungeon = S.dungeon; this.h.onStart && this.h.onStart(S.chassis, S.dungeon); });
    const foot = document.createElement('div'); foot.className = 'foot';
    const sum = document.createElement('div'); sum.className = 'sum'; sum.textContent = `${ch.name} \u2192 ${dg.name}`;
    foot.append(sum, dep); M.appendChild(foot);
    sc.scrollTop = prevScroll; sc.scrollLeft = prevLeft;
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

  _tabMech(sc) {
    const S = this.state;
    for (const id of Object.keys(CHASSIS)) {
      if (S.profile.owned && !S.profile.owned.includes(id)) continue;
      const card = this._mechCard(id, computeStats(id, enabledItems(S.profile, id)).mods);
      this._on(card, () => { S.chassis = id; this._renderMenu(); });
      sc.appendChild(card);
    }
  }
  _mechCard(id, mods) {
    const S = this.state, maxHp = 520, maxSpd = 9, maxHeat = 120, maxCool = 18;
    {
      const c = CHASSIS[id];
      const card = document.createElement('div'); card.className = 'card' + (S.chassis === id && S.screen !== 'pick' ? ' sel' : '');
      const col = hex(c.color), acc = hex(c.accent);
      const st = (lab, val, frac) => `<div class="stat" style="color:${acc}"><small>${lab}</small>${val}<i><u style="width:${Math.round(frac * 100)}%"></u></i></div>`;
      card.innerHTML = `<h3 style="color:${acc}">${c.name}<small>${esc(c.role)}</small></h3>
        <p>${esc(c.blurb)}</p>
        <div class="stats">${st('HULL', Math.round(c.hp * mods.hpMult), c.hp / maxHp)}${st('SPEED', (c.speed * mods.speedMult).toFixed(1), c.speed / maxSpd)}${st('HEAT', Math.round(c.heatCap * mods.heatCapMult), c.heatCap / maxHeat)}${st('COOL', Math.round(c.cool * mods.coolMult), c.cool / maxCool)}</div>
        <div class="tags"><span class="tag">STARTS WITH</span>${c.weapons.map(w => `<span class="tag w">${esc(WEAPON_NAMES[w] || w)}</span>`).join('')}${c.ultimate ? `<span class="tag w">\u2605 ${esc(SUPER_NAMES[c.ultimate] || c.ultimate)}</span>` : ''}</div>
        <div class="tags">${[c.utility, c.offense, c.ultimate].filter(Boolean).map(a => `<span class="tag">${ABIL[a] ? ABIL[a][1] + ' ' + ABIL[a][0] : esc(a)}</span>`).join('')}</div>
        <div class="tags">${c.crew.map(n => `<span class="tag c">${esc(n)}</span>`).join('')}</div>`;
      card.style.borderLeft = `4px solid ${col}`;
      return card;
    }
  }

  // stats + weight budget for the chassis with its currently enabled components (live: every toggle re-renders it)
  _statBox(sc) {
    const S = this.state, p = S.profile, ch = CHASSIS[S.chassis];
    const st = computeStats(S.chassis, enabledItems(p, S.chassis), weaponItems(p, S.chassis), superItem(p, S.chassis)), mods = st.mods, pc = (v) => Math.round(v * 100);
    const box = document.createElement('div'); box.className = 'heatbox';
    const fill = Math.min(1, st.weight / (st.maxWeight * 1.5)), mark = 1 / 1.5;
    const warn = st.over ? `<div class="wwarn">\u26A0 OVERWEIGHT +${pc(st.load - 1)}%  \u2014  SPEED AND TURN \u2212${pc(st.pen)}%${st.pen >= 1 ? '  (IMMOBILE)' : ''}</div>` : '';
    const shTxt = st.sh.max ? `${Math.round(st.sh.max)} \u00B7 +${+st.sh.regen.toFixed(1)}/s${ch.innateShield ? ' (innate)' : ''}` : 'none';
    const extra = [mods.dmgMult > 1 ? `DMG <b>+${pc(mods.dmgMult - 1)}%</b>` : '', mods.rangeMult > 1 ? `RANGE <b>+${pc(mods.rangeMult - 1)}%</b>` : '', mods.cdrMult > 1 ? `HASTE <b>+${pc(mods.cdrMult - 1)}%</b>` : ''].filter(Boolean).map(x => `<span>${x}</span>`).join('');
    box.innerHTML = `<div class="hh"><span>${esc(ch.name)} \u00B7 WEIGHT <b class="${st.over ? 'bad' : 'ok'}">${st.weight.toFixed(1)}</b> / ${st.maxWeight}t</span><span>LOAD <b>${pc(st.load)}%</b></span></div>
      <div class="hbar wbar"><i style="width:${fill * 100}%;background:${st.over ? '#c8442a' : '#e0a24a'}"></i><u style="left:${mark * 100}%"></u></div>${warn}
      <div class="hh" style="margin:1.2cqh 0 0"><span>SPEED <b>${(ch.speed * st.spdMul * mods.speedMult).toFixed(1)}</b></span><span>TURN <b>${(ch.turn * st.turnMul).toFixed(1)}</b></span><span>ARMOR <b>${st.armor}</b> (\u2212${pc(1 - 100 / (100 + st.armor))}% dmg)</span><span>COOL <b>${((ch.cool + st.coolAdd) * mods.coolMult).toFixed(1)}/s</b></span><span>HEAT <b>${Math.round(ch.heatCap * mods.heatCapMult)}</b></span><span>HULL <b>${Math.round(ch.hp * mods.hpMult)}</b></span><span>SHIELD <b>${shTxt}</b></span>${extra}</div>`;
    sc.appendChild(box);
    return st;
  }

  _tabDungeon(sc) {
    const S = this.state, best = S.profile.bestRuns || {};
    for (const id of Object.keys(DUNGEONS)) {
      const d = DUNGEONS[id], locked = !!(S.profile.openDungeons && !S.profile.openDungeons.includes(id));
      const card = document.createElement('div'); card.className = 'card' + (S.dungeon === id ? ' sel' : ''); if (locked) card.style.opacity = '.45';
      const b = best[id];
      const diff = '\u25C6'.repeat(d.lootTierBase) + '\u25C7'.repeat(3 - d.lootTierBase);
      card.innerHTML = `<h3>${esc(d.name)}<small>${esc(d.kind)}</small></h3><p>${esc(d.blurb)}</p>
        <div class="tags"><span class="tag">${d.size ? (d.size[0] - d.size[1]) + '-' + (d.size[0] + d.size[1]) : d.rooms} ROOMS</span>${locked ? '<span class="tag c">\u{1F512} EXTRACT FROM THE PREVIOUS SITE</span>' : ''}<span class="tag">LOOT ${diff}</span>${b != null ? `<span class="tag c">BEST ${typeof b === 'object' ? esc(JSON.stringify(b)) : esc(b)}</span>` : ''}</div>`;
      card.style.borderLeft = `4px solid ${hex(d.theme.trim)}`;
      if (!locked) this._on(card, () => { S.dungeon = id; this._renderMenu(); });
      sc.appendChild(card);
    }
  }

  // ---- mode select / rogue-lite mech pick
  _renderMode(M) {
    const S = this.state; M.innerHTML = '';
    const saved = !!(this.h.onRogueInfo && this.h.onRogueInfo().saved);
    const wrap = document.createElement('div'); wrap.className = 'modes';
    const mk = (title, sub, text, btns) => {
      const c = document.createElement('div'); c.className = 'card';
      c.innerHTML = `<h3>${title}<small>${sub}</small></h3><p>${text}</p>`;
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:1.6cqh;justify-content:center;flex-wrap:wrap';
      for (const [t, cls, fn] of btns) { const b = document.createElement('div'); b.className = 'btn ' + cls; b.style.flex = '0 1 auto'; b.style.minWidth = '16cqh'; b.textContent = t; this._on(b, fn); row.appendChild(b); }
      c.appendChild(row); return c;
    };
    const btns = [[saved ? 'NEW RUN (REPLACES SAVE)' : 'NEW RUN', 'solid', () => { S.choices = (this.h.onRogueNew && this.h.onRogueNew()) || []; S.screen = 'pick'; this._renderMenu(); }]];
    if (saved) btns.unshift(['CONTINUE RUN', 'solid', () => { const p = this.h.onRogueContinue && this.h.onRogueContinue(); if (p) { S.chassis = (p.owned && p.owned[0]) || p.lastChassis; S.dungeon = p.lastDungeon || 'outpost'; S.screen = 'game'; S.tab = 'mech'; this.showMenu(p); } }]);
    wrap.appendChild(mk('ROGUELITE RUN', 'MAIN MODE', 'Pick one of three mechs with minimum equipment. Delve, extract, and build up what you find. If your mech is lost, the run is over.', btns));
    wrap.appendChild(mk('ARMORY', 'FREE PLAY', 'Your permanent collection: every mech, your whole stash and loadouts.', [['ENTER ARMORY', '', () => { const p = this.h.onArmory && this.h.onArmory(); S.screen = 'game'; this.showMenu(p || S.profile); }]]));
    M.appendChild(wrap);
  }
  _renderPick(M) {
    const S = this.state; M.innerHTML = '';
    const head = document.createElement('div'); head.className = 'head'; head.style.cssText = 'flex:none;margin-bottom:2cqh;padding-right:9cqh'; head.innerHTML = '<b>CHOOSE YOUR MECH</b><span>1 OF 3</span>'; M.appendChild(head);
    const row = document.createElement('div'); row.className = 'picks';
    for (const id of S.choices || []) {
      const card = this._mechCard(id, computeStats(id, []).mods);
      this._on(card, () => { const p = this.h.onRoguePick && this.h.onRoguePick(id); S.chassis = id; S.dungeon = 'outpost'; S.screen = 'game'; S.tab = 'mech'; this.showMenu(p || S.profile); });
      row.appendChild(card);
    }
    M.appendChild(row);
    const foot = document.createElement('div'); foot.className = 'foot';
    const back = document.createElement('div'); back.className = 'btn'; back.textContent = 'BACK'; this._on(back, () => { S.screen = 'mode'; this._renderMenu(); }); foot.appendChild(back);
    M.appendChild(foot);
  }

  // ---- menu panel: settings, abandon, debug
  togglePause() { if (!this.el.pause.classList.contains('hidden')) this.closePause(); else if (!this.el.menuBtn.classList.contains('hidden')) this.openPause(); }
  openPause() { this.pauseMsg = ''; this.h.onPause && this.h.onPause(true); this.el.pause.classList.remove('hidden'); this._renderPause(); }
  closePause(silent) { if (this.el.pause.classList.contains('hidden')) return; this.el.pause.classList.add('hidden'); if (!silent) this.h.onPause && this.h.onPause(false); }
  _renderPause() {
    const P = this.el.pause, h = this.h, S = this.state, st = (h.getSettings && h.getSettings()) || {};
    const inRun = !!(h.inRun && h.inRun());
    P.innerHTML = '';
    const hd = document.createElement('div'); hd.className = 'ph';
    hd.innerHTML = '<b>MENU</b>';
    for (const [id, label] of [['settings', 'SETTINGS'], ['debug', 'DEBUG']]) { const t = document.createElement('div'); t.className = 'tab' + (this.pauseTab === id ? ' on' : ''); t.style.cssText = 'flex:none;min-width:16cqh;padding:1.4cqh 2cqh'; t.textContent = label; this._on(t, () => { this.pauseTab = id; this._renderPause(); }); hd.appendChild(t); }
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
      if (inRun) {
        sec('RUN');
        const a = row(); const ab = btn(a, 'ABANDON RUN', 'rd', () => { if (!this._confirmAb) { this._confirmAb = true; ab.textContent = 'TAP AGAIN TO ABANDON'; return; } this._confirmAb = false; this.closePause(true); h.onAbandon && h.onAbandon(); });
        const rg2 = this.state.profile && this.state.profile.rogue;
        note(rg2 ? 'Abandoning ends the roguelite run: the mech and everything it carries is lost.' : 'Abandoning leaves the dungeon at once. Loot collected this run is lost; half the scrap is kept.');
      } else if (S.screen === 'game') {
        sec('MODE'); const a = row(); btn(a, 'MODE SELECT', '', () => { this.closePause(); h.onModeSelect && h.onModeSelect(); });
        note('A roguelite run is saved automatically and can be continued from the mode screen.');
      }
    } else {
      note('Debug tools change the active profile (roguelite run or armory). They apply immediately.');
      sec('MECHS');
      const r1 = row('MECH'); const ms = sel(r1, Object.keys(CHASSIS).map(id => [id, CHASSIS[id].name]), Object.keys(CHASSIS)[0]);
      btn(r1, 'ADD MECH', '', () => say(h.onDebug('mech', { id: ms.value })));
      btn(r1, 'ADD ALL', '', () => say(h.onDebug('mechAll')));
      sec('LOOT');
      const kinds = [['any', 'Any type']].concat(COMP_ORDER.map(t => [t, COMP_TYPES[t].name]), [['weapon:machine', 'Mech guns'], ['weapon:ascendant', 'Arcane weapons'], ['weapon:mutant', 'Mutation weapons'], ['super:machine', 'Mech supers'], ['super:ascendant', 'Arcane supers'], ['super:mutant', 'Mutation supers']]);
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

  _itemHtml(it, compact) {
    const r = RARITY[it.rarity] || RARITY[0], ct = COMP_TYPES[it.type];
    const sp = it.special ? `<div class="sp" style="color:${r.color}">\u2605 ${esc(it.special.name)}<small>${esc(it.special.desc)}</small></div>` : '';
    const kind = it.type === 'weapon' ? `<span style="color:${CLASS_COL[it.wclass] || '#ccc'}">${CLASS_LABEL[it.wclass] || ''}</span> ${isSuper(it) ? '<span class="stag">SUPER</span> ' : ''}${esc((SUPER_NAMES[it.base] || WEAPON_NAMES[it.base] || 'Weapon').toUpperCase())}` : esc((ct ? ct.name : it.type).toUpperCase());
    return `<div class="nm" style="color:${r.color}">${esc(it.name)}</div><div class="sub">${r.name.toUpperCase()} ${kind} \u00B7 ${it.weight}t${compact ? '' : ' \u00B7 \u2699' + (it.value | 0)}</div><div class="mt">${statLines(it.stats).join('  ')}</div>${it.type === 'system' && SYSTEMS[it.base] ? `<div class="sub">${esc(SYSTEMS[it.base].desc)}</div>` : ''}${sp}`;
  }

  // LOADOUT: stat box, heat panel, weapon groups, then one collapsible dropdown per component type (enable one or more owned parts)
  _tabLoadout(sc) {
    const S = this.state, p = S.profile, ch = CHASSIS[S.chassis], cid = S.chassis;
    const gone = sanitizeWeapons(p, cid);   // an adapter/rig was switched off in SYSTEMS: weapons that no longer fit go back to the stash
    if (gone.length) { S.note = `${gone.map(w => w.name).join(', ')} unequipped: no longer mountable on ${ch.name} (system disabled)`; this.h.onSave && this.h.onSave(); }
    const grp = syncGroups(p, cid), wi = weaponItems(p, cid), sysIds = sysIdsOf(p, cid);
    if (S.note) { const n = document.createElement('div'); n.className = 'note'; n.textContent = '\u26A0 ' + S.note; sc.appendChild(n); S.note = null; }
    const st = this._statBox(sc);
    this._heatPanel(sc, ch, grp, null, st);
    const open = S.open || (S.open = {});
    const mkHead = (key, title, info) => {
      const h = document.createElement('div'); h.className = 'dhead' + (open[key] ? ' open' : '');
      h.innerHTML = `<span class="ar">${open[key] ? '\u25BE' : '\u25B8'}</span><b>${esc(title)}</b>${this.state.profile.stash.some(x => x.isNew && x.type === (key === 'weapons' ? 'weapon' : key)) ? '<i class="ndot"></i>' : ''}<em>${info}</em>`;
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
          const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = `SELL \u2699${it.value | 0}`;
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
    const S = this.state, p = S.profile, cid = S.chassis, ch = CHASSIS[cid], nw = ch.weapons.length;
    const su = superItem(p, cid), owned = p.stash.filter(x => x.type === 'weapon');
    const wf = S.wfilter || 'all', un = !!S.wunclaimed;
    mkHead('weapons', 'WEAPONS', `<span class="cnt">${wi.filter(Boolean).length}/${nw}</span> hardpoints \u00B7 super: ${su ? esc(su.name) : 'empty'} \u00B7 ${owned.length} owned`);
    if (!open.weapons) return;
    const fb = document.createElement('div'); fb.className = 'wfilter';
    for (const [id, lab] of [['all', 'ALL'], ['machine', 'MECH'], ['ascendant', 'ARCANE'], ['mutant', 'MUTATION']]) { const t = document.createElement('div'); t.className = 'wf' + (wf === id ? ' on' : ''); t.textContent = lab; this._on(t, () => { S.wfilter = id; this._renderMenu(); }); fb.appendChild(t); }
    const ut = document.createElement('div'); ut.className = 'wf tog' + (un ? ' on' : ''); ut.textContent = (un ? '\u2611 ' : '\u2610 ') + 'UNCLAIMED'; ut.title = 'Hide weapons equipped on other mechs'; this._on(ut, () => { S.wunclaimed = !un; this._renderMenu(); }); fb.appendChild(ut);
    sc.appendChild(this._rarSelect('weapons'));
    sc.appendChild(fb);
    const locs = new Map(owned.map(x => [x.id, weaponLoc(p, x.id)])), slotKey = (l) => (l.slot === 'super' ? 99 : l.slot);
    const mr = this._minRar('weapons'), list = owned.filter(x => (x.rarity >= mr || (locs.get(x.id) && locs.get(x.id).cid === cid)) && (wf === 'all' || x.wclass === wf) && !(un && locs.get(x.id) && locs.get(x.id).cid !== cid));
    list.sort((a, b) => { const la = locs.get(a.id), lb = locs.get(b.id), ha = la && la.cid === cid, hb = lb && lb.cid === cid; if (ha !== hb) return ha ? -1 : 1; if (ha) return slotKey(la) - slotKey(lb); return (b.rarity - a.rarity) || a.base.localeCompare(b.base); });
    if (!list.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = owned.length ? 'Nothing matches the filter.' : 'No weapons owned. Delve and extract with loot.'; sc.appendChild(n); }
    for (const it of list) this._weaponRow(sc, it, locs.get(it.id), grp, wi, sysIds);
    [ch.offense && 'ab:' + ch.offense].forEach((w) => { if (!w) return;
      const row = document.createElement('div'); row.className = 'grow';
      const nm = document.createElement('div'); nm.className = 'gn'; nm.textContent = `${gIcon(w)} ${gName(w)} \u00B7 group`; row.appendChild(nm);
      for (let g = 1; g <= 4; g++) { const b = document.createElement('div'); b.className = 'gbtn' + (grp[nw] === g ? ' on' : ''); b.textContent = g; this._on(b, () => { grp[nw] = g; this.h.onSave && this.h.onSave(); this._renderMenu(); }); row.appendChild(b); }
      sc.appendChild(row);
    });
  }

  _weaponRow(sc, it, loc, grp, wi, sysIds) {
    const S = this.state, p = S.profile, cid = S.chassis, ch = CHASSIS[cid], nw = ch.weapons.length, sup = isSuper(it);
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
      const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = `SELL \u2699${it.value | 0}`;
      this._on(sb, () => { S.sel = null; this._call('onSell', it.id); });
      acts.appendChild(sb); row.appendChild(acts);
    }
    sc.appendChild(row);
  }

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
    const out = [row('Class', `<span style="color:${CLASS_COL[it.wclass] || '#ccc'}">${CLASS_NAME[it.wclass] || it.wclass}</span>${sup ? ' \u00B7 SUPER (ultimate)' : ''}`), `<div class="ir inote">${esc(MOUNT_TXT[it.wclass] || '')}</div>`];
    if (sup) {
      const A = ABILITIES[it.base] || SUPER_FALLBACK[it.base] || {};
      out.push(row('Ability', esc(A.name || SUPER_NAMES[it.base] || it.base)));
      if (A.desc) out.push(`<div class="ir inote">${esc(A.desc)}</div>`);
      out.push(row('Power', `+${Math.round((s.powerMult || 0) * 100)}%${'' } <small>(damage / duration / area)</small>`), row('Charge rate', `+${Math.round((s.chargeMult || 0) * 100)}%`));
      if (A.drain > 0) out.push(row('Meter', `drains in ~${(1 / A.drain / (1 + 0) ).toFixed(0)}s at full charge`)); else if (A.delay) out.push(row('Meter', 'spends the whole meter on release'));
    } else {
      const W = WEAPONS[it.base];
      if (W) {
        const dm = s.dmgMult || 0, rm = s.rateMult || 0, hm = Math.max(-0.8, s.heatMult || 0), gm = s.rangeMult || 0, n = W.count || 1;
        out.push(row('Damage/shot', `${f(W.dmg * (1 + dm))}${n > 1 ? ' \u00D7 ' + n : ''}${dl(dm)} <small>base ${f(W.dmg)}</small>`));
        out.push(row('Fire rate', `${f(W.rate * (1 + rm))}/s${dl(rm)} <small>base ${f(W.rate)}</small>`));
        out.push(row('Dmg/sec (approx)', f(W.dmg * (1 + dm) * n * W.rate * (1 + rm))));
        out.push(row('Range', `${f(W.range * (1 + gm))}m${dl(gm)} <small>base ${f(W.range)}</small>`));
        out.push(row('Heat/shot', `${f(W.heat * 2 * (1 + hm))}${dl(hm, true)} <small>base ${f(W.heat * 2)}</small>`));
        if (W.ammo) out.push(row('Ammo', `${W.ammo} rounds \u00B7 ${W.reloadT}s reload`));
        const notes = [W.pierce ? `pierces ${W.pierce}` : '', W.chain ? `chains to ${W.chain} more (${W.chainR}m)` : '', W.aoe ? `blast radius ${W.aoe}m` : '', W.homing ? 'homing' : '', W.lob ? 'lobbed shell' : '', W.linger ? `leaves a ${W.linger.r}m ${W.linger.slow ? 'slowing ' : ''}pool (${W.linger.dps} dps, ${W.linger.life}s)` : '', n > 1 ? `${n} projectiles per shot` : ''].filter(Boolean);
        if (notes.length) out.push(row('Projectile', esc(notes.join(' \u00B7 '))));
      }
    }
    out.push(row('Weight', it.weight + 't'), row('Rarity', `<span style="color:${r.color}">${r.name}</span>`), row('Value', '\u2699' + (it.value | 0)));
    if (it.special) out.push(`<div class="ir sp" style="color:${r.color}">\u2605 ${esc(it.special.name)}<small>${esc(it.special.desc)}</small></div>`);
    return out.join('');
  }

  // DEVICES (internally 'system'): secondary devices found as loot (radar, reader, visualizer, targeting...). Rarity = stronger effect + less heat. Enabled per mech.
  _tabSystems(sc) {
    const S = this.state, p = S.profile, cid = S.chassis, ct = COMP_TYPES.system;
    const owned = p.stash.filter(x => x.type === 'system'), lo = ((p.loadouts || {})[cid] || {}).system || [];
    const st = computeStats(cid, enabledItems(p, cid), weaponItems(p, cid), superItem(p, cid));
    let heat = 0; for (const se of st.sys) if (SYSTEMS[se.id]) heat += SYSTEMS[se.id].heat * se.heatMul;
    if (S.note) { const n = document.createElement('div'); n.className = 'note'; n.textContent = '\u26A0 ' + S.note; sc.appendChild(n); S.note = null; }
    const h2 = document.createElement('div'); h2.className = 'sect'; h2.textContent = `DEVICES \u2014 ${lo.length}/${ct.max} RUNNING \u00B7 POWER DRAW +${heat.toFixed(1)} HEAT/s  (found in crates, caches and vaults; drawn constantly during a run)`; sc.appendChild(h2);
    this._heatPanel(sc, CHASSIS[cid], syncGroups(p, cid), null, st);
    if (!owned.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'No devices yet. Delve and extract with loot.'; sc.appendChild(n); return; }
    sc.appendChild(this._rarSelect('system'));
    const mr = this._minRar('system'), shown = owned.filter(x => x.rarity >= mr || lo.includes(x.id));
    shown.sort((x, y) => (lo.includes(y.id) - lo.includes(x.id)) || (y.rarity - x.rarity));
    if (!shown.length) { const n = document.createElement('div'); n.className = 'empty-note'; n.textContent = 'Nothing at or above this rarity.'; sc.appendChild(n); }
    for (const it of shown) {
      const on = lo.includes(it.id), elsewhere = on ? null : enabledOn(p, it.id), r = RARITY[it.rarity] || RARITY[0], def = SYSTEMS[it.base] || {};
      const row = document.createElement('div'); row.className = 'crow' + (on ? ' on' : '') + (S.sel === it.id ? ' sel' : ''); row.style.borderLeftColor = r.color;
      const body = document.createElement('div'); body.className = 'cb';
      body.innerHTML = this._dot(it) + `<div class="nm" style="color:${r.color}">${def.icon || ''} ${esc(it.name)}</div><div class="sub">${r.name.toUpperCase()} DEVICE \u00B7 ${it.weight}t \u00B7 heat +${((def.heat || 0) * (1 + ((it.stats || {}).sysHeat || 0))).toFixed(1)}/s</div><div class="mt">${statLines(it.stats).join('  ')}</div><div class="sub">${esc(def.desc || '')}</div>` + (elsewhere ? `<div class="sub">enabled on ${esc(CHASSIS[elsewhere] ? CHASSIS[elsewhere].name : elsewhere)} \u2014 enabling here moves it</div>` : '');
      const tg = document.createElement('div'); tg.className = 'tgl' + (on ? ' on' : ''); tg.textContent = on ? 'ON' : 'OFF';
      this._on(tg, () => { this._seen(it); const res = this.h.onToggle && this.h.onToggle(cid, it.id); if (res && !res.ok) S.note = res.reason; this._renderMenu(); });
      row.append(body, tg);
      if (S.sel === it.id && !on && !elsewhere) {
        const acts = document.createElement('div'); acts.className = 'acts';
        const sb = document.createElement('div'); sb.className = 'btn am'; sb.textContent = `SELL \u2699${it.value | 0}`;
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
    items.push({ k: 'move', label: 'MOVE', icon: '\u{1F463}', col: '#a8946c', def: true, kind: 'move' });
    for (let g = 1; g <= 4; g++) {
      const ws = (stc.weapons || []).filter((w, i) => w && grp[i] === g); if (!ws.length) continue;   // equipped weapons only, with their item modifiers
      items.push({ k: 'g' + g, label: 'G' + g, icon: gIcon(ws[0].id), col: WCOL[g - 1], def: true, kind: 'weapon', ws: ws.filter(w => WEAPONS[w.id]).map(w => ({ d: WEAPONS[w.id], rm: w.rateMult || 1, hm: w.heatMult || 1 })), tip: ws.map(w => gName(w.id)).join(' + ') });
    }
    for (const se of (stc.sys || [])) if (SYSTEMS[se.id]) { const id = se.id; items.push({ k: 's' + id, label: SYSTEMS[id].name.replace(/^Radar: /, 'Radar ').replace('Chassis ', '').replace('Overclocked ', '').replace('Drive ', '').replace('Targeting Computer', 'Targeting').replace('Health Reader', 'Reader'), icon: SYSTEMS[id].icon, col: '#8fb86a', def: true, kind: 'sys', heat: SYSTEMS[id].heat * se.heatMul }); }
    for (const id of [ch.utility, ch.offense, stc.superId]) {
      const a = id && ABILITIES[id]; if (!a) continue;
      if (id === 'shield' && !stc.sh.max) continue;
      const heat = id === 'shield' ? stc.sh.heat : (a.upkeep || 0) + (a.pulseHeat && a.interval ? a.pulseHeat / a.interval : 0);
      if (id === 'coolantBurst') items.push({ k: 'a' + id, label: a.name, icon: a.icon, col: '#6ab0c8', def: false, kind: 'cool', tag: '\u00D73 COOL' });
      else if (id === 'overdrive') items.push({ k: 'a' + id, label: a.name, icon: a.icon, col: '#6ab0c8', def: false, kind: 'od', tag: '\u00BD HEAT' });
      else if (heat > 0) items.push({ k: 'a' + id, label: a.name, icon: a.icon, col: '#6ab0c8', def: false, kind: 'abil', heat });
    }
    if (ch.utility !== 'shield' && stc.sh.max) items.push({ k: 'sh', label: 'Shield', icon: '\u{1F6E1}\uFE0F', col: '#6ab0c8', def: true, kind: 'sys', heat: stc.sh.heat });
    const isOn = (it) => on(it.k, it.def);
    const coolMul = items.some(i => i.kind === 'cool' && isOn(i)) ? 3 : 1, od = items.some(i => i.kind === 'od' && isOn(i));
    const wMul = (coolMul > 1 ? 0.6 : 1) * (od ? 2.5 : 1), hMul = od ? 0.5 : 1;
    const cooling = cool0 * 1.5 * coolMul;
    // ammo weapons: average heat over the whole fire+reload cycle (cooling keeps running during reload)
    const wHeat = (w) => { const d = w.d, r = d.rate * w.rm * wMul, h = d.heat * 2 * hMul * w.hm; return d.ammo ? h * d.ammo / (d.ammo / r + d.reloadT) : h * r; };
    for (const it of items) if (it.ws) it.heat = it.ws.reduce((a, d) => a + wHeat(d), 0);
    for (const it of items) it.v = it.kind === 'move' ? cool0 * 0.5 * coolMul : (it.heat || 0) * (it.kind === 'weapon' ? 1 : hMul);
    const act = items.filter(i => isOn(i) && i.v > 0), total = act.reduce((a, i) => a + i.v, 0), net = total - cooling, scale = Math.max(total, cooling) * 1.08 || 1;
    const box = document.createElement('div'); box.className = 'heatbox';
    const verdict = net <= 0 ? '<span class="ok">STABLE</span>' : `<span class="bad">OVERHEAT ${Math.max(1, Math.round(cap / net))}s</span>`;
    box.innerHTML = `<div class="hh"><span>HEAT <b>+${total.toFixed(1)}</b></span><span>COOL <b>\u2212${cooling.toFixed(1)}</b></span><span>NET <b class="${net > 0 ? 'bad' : 'ok'}">${net > 0 ? '+' : ''}${net.toFixed(1)}/s</b></span>${verdict}</div>`;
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
    const R = this.el.result, ok = res.type === 'extracted';
    this.setMinimapExpanded(false);
    R.classList.remove('hidden');
    this.root.classList.add('inmenu'); this._syncBtn();
    const loot = res.loot || [];
    R.innerHTML = `<div class="result ${ok ? 'ok' : 'dead'}"><h2>${ok ? 'EXTRACTED' : 'MECH LOST'}</h2>
      <div class="rs">${esc(res.dungeonName || '')}${ok ? '' : ' \u2014 LOOT LOST'}</div>
      <div class="row"><div><small>KILLS</small>${res.kills | 0}</div><div><small>SCRAP</small><span style="color:var(--am)">\u2699${res.scrap | 0}</span></div><div><small>${ok ? 'LOOT' : 'RECOVERED'}</small>${ok ? loot.length : 0}</div></div>
      <div class="lootlist"></div><div class="acts"></div></div>`;
    const list = R.querySelector('.lootlist'), acts = R.querySelector('.acts');
    if (ok && loot.length) loot.forEach(it => { const d = document.createElement('div'); d.className = 'item'; d.style.borderLeftColor = (RARITY[it.rarity] || RARITY[0]).color; d.innerHTML = this._itemHtml(it); if (it.type === 'weapon') { const ib = this._infoBtn(it); ib.btn.classList.add('corner'); d.style.position = 'relative'; d.append(ib.btn, ib.panel); } list.appendChild(d); });
    else list.innerHTML = `<div class="empty-note">${ok ? 'No loot recovered.' : 'The wreck is lost to the dark.'}</div>`;
    const mk = (txt, cls, fn) => { const b = document.createElement('div'); b.className = 'btn ' + cls; b.textContent = txt; this._on(b, fn); acts.appendChild(b); };
    if (ok) { mk('REDEPLOY', '', () => this.h.onRetry && this.h.onRetry()); mk('BASE', 'solid', () => (this.h.onExtractContinue || this.h.onMenu || (() => {}))()); }
    else if (res.rogue) mk('NEW RUN', 'solid', () => this.h.onMenu && this.h.onMenu());
    else { mk('MENU', '', () => this.h.onMenu && this.h.onMenu()); mk('RETRY', 'solid', () => this.h.onRetry && this.h.onRetry()); }
  }
}
