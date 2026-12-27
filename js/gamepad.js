// Controller support: twin sticks + buttons in a run, focus navigation in menus. Uses the standard Gamepad layout (Xbox, PlayStation, Switch Pro, most phone clips).
//  run:  LS move  RS aim  RT LT RB LB weapon groups 1-4  A utility  X reload  Y map  D-pad up/down drive  START menu
//  menu: D-pad/LS move  A select  B back  Y main action  LB/RB tabs  RS scroll  START menu
const A = 0, B = 1, X = 2, Y = 3, LB = 4, RB = 5, LT = 6, RT = 7, VIEW = 8, START = 9, UP = 12, DOWN = 13, LEFT = 14, RIGHT = 15;
const RUN_BTN = { [A]: 'utility', [X]: 'rlAll', [RT]: 'g1', [LT]: 'g2', [RB]: 'g3', [LB]: 'g4' };
const NAMES = { xbox: { [A]: 'A', [X]: 'X', [Y]: 'Y', [RT]: 'RT', [LT]: 'LT', [RB]: 'RB', [LB]: 'LB' }, ps: { [A]: '\u2715', [X]: '\u25A1', [Y]: '\u25B3', [RT]: 'R2', [LT]: 'L2', [RB]: 'R1', [LB]: 'L1' } };
const NAV = '[data-nav], select, input, .qm';
const FIRST = ['.btn.solid', '.node.sel', '.node.reach', '.jumpb', '.chip.on', '.card.sel', '.dhead:not(.locked)', '.crow [data-nav]', '.scroll .price', '.scroll [data-nav]', '.deploy'];
const shown = (el) => el && !el.classList.contains('hidden');

export class Pad {
  constructor(root, input, ui, opts) {
    this.root = root; this.input = input; this.ui = ui; this.o = opts;   // opts: inRun(), drive(), unlock(), rumbleOn()
    this.on = false; this.gp = null; this.idx = -1; this.prev = new Map(); this.ax = [0, 0, 0, 0];
    this.focus = null; this.scope = ''; this.at = null; this.rep = 0; this.dir = ''; this.busy = 0; this.power = 0;
    // a real touch or mouse movement hands control back (browsers also send still mouse events when the page changes under the cursor)
    let mx = null, my = null;
    window.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const moved = mx !== null && Math.hypot(e.clientX - mx, e.clientY - my) > 3; if (moved || mx === null) { mx = e.clientX; my = e.clientY; } if (moved) this.release(); }, true);
    window.addEventListener('pointerdown', () => this.release(), true);
    window.addEventListener('gamepaddisconnected', (e) => {
      this.prev.delete(e.gamepad.index); if (e.gamepad.index !== this.idx) return;
      const was = this.on; this.idx = -1; this.gp = null; this.release();
      if (was && this.o.inRun() && !shown(this.ui.el.pause)) this.ui.togglePause();   // batteries died mid-fight
    });
  }

  release() {
    if (!this.on) return; this.on = false; this.ax = [0, 0, 0, 0]; this.input.pad = null;
    for (const n of Object.values(RUN_BTN)) this.input._release(n);
    this.root.classList.remove('pad-mode'); this._mark(null); this._labels(false);
    if (this.lock) { this.lock.release().catch(() => {}); this.lock = null; }
  }
  _take(gp) {
    this.idx = gp.index; if (this.on) return; this.on = true; this.input.mouse.active = false;
    this.root.classList.remove('mouse-mode'); this.root.classList.add('pad-mode'); this._labels(true); this._awake();
  }
  // playing without touching the screen would let a phone go to sleep
  _awake() { if (this.lock || this.asking || !navigator.wakeLock || document.hidden) return; this.asking = true; navigator.wakeLock.request('screen').then((l) => { if (!this.on) { l.release(); return; } this.lock = l; l.addEventListener('release', () => { if (this.lock === l) this.lock = null; }); }).catch(() => {}).finally(() => { this.asking = false; }); }
  names() { return NAMES[this.gp && /054c|playstation|dualshock|dualsense/i.test(this.gp.id) ? 'ps' : 'xbox']; }
  _labels(on) {
    const N = this.names();
    for (const [b, n] of Object.entries(RUN_BTN)) { const el = this.input.btnEls[n], k = el && el.querySelector('.key'); if (!k) continue; if (k._kb === undefined) k._kb = k.textContent; k.textContent = on ? N[b] : k._kb; }
  }

  rumble(strong, weak, ms) {
    const v = this.on && this.o.rumbleOn() && this.gp && this.gp.vibrationActuator; if (!v || !v.playEffect) return;
    const now = performance.now(), p = strong + weak * 0.5; if (now < this.busy && p < this.power) return;   // a footstep never cuts off an explosion
    this.busy = now + ms; this.power = p;
    try { const r = v.playEffect('dual-rumble', { startDelay: 0, duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* no motors */ }
  }

  poll(now) {
    let list; try { list = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return; }
    const dt = Math.min(0.1, (now - (this.last || now)) / 1000); this.last = now; let cur = null;
    for (const gp of list) {
      if (!gp || !gp.connected || gp.axes.length < 2) continue;
      const down = gp.buttons.map((b) => b.pressed || b.value > 0.35), was = this.prev.get(gp.index); this.prev.set(gp.index, down);
      if (!was) { if (gp.index === this.idx) cur = { gp, down, was: down }; continue; }   // buttons held while connecting do nothing
      if (down.some((d, i) => d && !was[i]) || gp.axes.slice(0, 4).some((a) => Math.abs(a) > 0.5)) this.gp = gp, this._take(gp);
      if (gp.index === this.idx) cur = { gp, down, was };
    }
    if (!cur || !this.on) return;
    const { gp, down, was } = cur; this.gp = gp; const hit = (b) => down[b] && !was[b], up = (b) => !down[b] && was[b];
    if (!this.lock) this._awake();
    if (down.some((d, i) => d && !was[i])) this.o.unlock();
    this.ax = [0, 1, 2, 3].map((i) => gp.axes[i] || 0);
    const top = this._top();
    if (hit(START)) { if (this._title()) this.ui.el.menu.click(); else this.ui.togglePause(); return; }
    if (!top) {
      this._mark(null); this.scope = ''; const I = this.input; I.pad = this.ax;
      for (const [b, n] of Object.entries(RUN_BTN)) { if (hit(b)) I._press(n); if (up(b)) I._release(n); }
      if (hit(Y) || hit(VIEW)) this.ui.setMinimapExpanded(!this.ui.mm.expanded);
      if (hit(B) && this.ui.mm.expanded) this.ui.setMinimapExpanded(false);
      const d = this.o.drive(); if (d) { const s = (hit(UP) ? 1 : 0) - (hit(DOWN) ? 1 : 0), i = Math.max(0, Math.min(d.steps.length - 1, d.idx + s)); if (s && i !== d.idx) { I._press('d' + (i + 1)); I._release('d' + (i + 1)); } }
      return;
    }
    this.input.pad = null; this._menu(top, hit, down, dt);
  }

  // ---------------------------------------------------------------- menus
  _title() { return !this.ui.state.titleSeen && shown(this.ui.el.menu); }
  _top() { const E = this.ui.el, j = this.root.querySelector('.jumpfx:not(.out)'); return j || (shown(E.pause) ? E.pause : shown(E.result) ? E.result : shown(E.menu) ? E.menu : null); }
  _list(top) { return [...top.querySelectorAll(NAV)].filter((e) => { if (e.matches('.npanel, .mapin')) return false; const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; }); }
  _mark(el) {
    if (this.focus !== el) { if (this.focus) this.focus.classList.remove('padfocus'); this.focus = el; }
    if (el) { el.classList.add('padfocus'); this._note(el); }
  }
  _sig(el) { return el.tagName + (el.className.replace(/ ?padfocus/, '').split(' ')[0]) + el.textContent; }
  _note(el) { const r = el.getBoundingClientRect(); this.at = { x: r.left + r.width / 2, y: r.top + r.height / 2, sig: this._sig(el) }; }
  _go(el) { this._mark(el); el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); this._note(el); }

  // menus are rebuilt on every change: pick the control that took the place of the one that had focus
  _keep(top) {
    const S = this.ui.state, scope = [top.id || top.className, top.id === 'menu' ? [S.screen, S.tab, S.svc, S.storeTab, S.garTab].join() : top.id === 'pause' ? this.ui.pauseTab : ''].join('|');
    const panel = !!top.querySelector('.npanel .deploy'), opened = panel && !this.panel; this.panel = panel;
    if (scope === this.scope && this.focus && this.focus.isConnected && top.contains(this.focus) && !opened) { this._note(this.focus); return; }
    const L = this._list(top); if (!L.length) { this._mark(null); return; }
    let el = null;
    if (opened) el = top.querySelector('.npanel .deploy');
    else if (scope === this.scope && this.at) { let best = 1e9; for (const e of L) { const r = e.getBoundingClientRect(), d = (Math.hypot(r.left + r.width / 2 - this.at.x, r.top + r.height / 2 - this.at.y) + 1) * (this._sig(e) === this.at.sig ? 0.2 : 1); if (d < best) { best = d; el = e; } } }
    else for (const s of FIRST) { el = L.find((e) => e.matches(s)); if (el) break; }
    this.scope = scope; this._go(el || L[0]);
  }

  _step(top, dir) {
    const f = this.focus; if (!f) return;
    const v = dir === 'up' || dir === 'down', sg = dir === 'down' || dir === 'right' ? 1 : -1;
    if (f.tagName === 'INPUT' && !v) { const s = f.type === 'range' ? 5 : 1; f.value = Math.max(+f.min, Math.min(+f.max, +f.value + s * sg)); f.dispatchEvent(new Event('input')); f.dispatchEvent(new Event('change')); return; }
    const a = f.getBoundingClientRect(), home = f.closest('.scroll, .pbody, .lootlist'), m = (r) => (v ? [r.top, r.bottom, r.left, r.right] : [r.left, r.right, r.top, r.bottom]), [a0, a1, b0, b1] = m(a);
    let best = null, bs = 1e9;
    for (const e of this._list(top)) {
      if (e === f) continue; const [c0, c1, d0, d1] = m(e.getBoundingClientRect()), ahead = ((c0 + c1) - (a0 + a1)) / 2 * sg; if (ahead < 3) continue;
      const side = Math.max(0, d0 - b1, b0 - d1), over = Math.min(a1, c1) - Math.max(a0, c0); if (side > 0 && over > 0.5 * Math.min(a1 - a0, c1 - c0)) continue;   // beside it, not beyond it
      const gap = Math.max(0, sg > 0 ? c0 - a1 : a0 - c1), s = gap + ahead * 0.25 + (v && !(e.matches('.node') && f.matches('.node')) ? Math.min(side * 1.5, 30 + side * 0.1) : side * 2.5) + (home && e.closest('.scroll, .pbody, .lootlist') !== home ? 1e5 : 0);   // finish the list before leaving it
      if (s < bs) { bs = s; best = e; }
    }
    if (best) this._go(best);
  }

  _menu(top, hit, down, dt) {
    const click = (el) => { if (el) el.click(); return !!el; }, q = (s) => top.querySelector(s);
    if (this._title() && top.id === 'menu') { if (hit(A) || hit(B) || hit(X) || hit(Y)) top.click(); return; }
    if (top.classList.contains('jumpfx')) { if (hit(A) || hit(B)) top.click(); return; }
    this._keep(top);
    const ax = this.ax, x = Math.abs(ax[0]) > 0.55 && Math.abs(ax[0]) >= Math.abs(ax[1]) ? Math.sign(ax[0]) : 0, y = Math.abs(ax[1]) > 0.55 && !x ? Math.sign(ax[1]) : 0;
    const dir = down[UP] || y < 0 ? 'up' : down[DOWN] || y > 0 ? 'down' : down[LEFT] || x < 0 ? 'left' : down[RIGHT] || x > 0 ? 'right' : '';
    if (dir !== this.dir) { this.dir = dir; this.rep = 0.36; if (dir) this._step(top, dir); } else if (dir && (this.rep -= dt) <= 0) { this.rep = 0.1; this._step(top, dir); }
    if (Math.abs(ax[2]) > 0.25 || Math.abs(ax[3]) > 0.25) { const f = this.focus, sc = (f && f.closest('.scroll, .pbody, .lootlist')) || q('.scroll, .pbody, .lootlist, .mdetail'); if (sc) { const k = top.clientHeight * 1.6 * dt; sc.scrollTop += ax[3] * k; sc.scrollLeft += ax[2] * k; } }
    if (hit(LB) || hit(RB)) {
      const t = [...top.querySelectorAll('.segb')], T = t.length ? t : [...top.querySelectorAll('.tab')]; if (T.length) click(T[(T.findIndex((e) => e.classList.contains('on')) + (hit(RB) ? 1 : -1) + T.length) % T.length]);
    } else if (hit(A)) {
      const f = this.focus; if (!f) return;
      if (f.tagName === 'SELECT') { f.selectedIndex = (f.selectedIndex + 1) % f.options.length; f.dispatchEvent(new Event('change')); } else if (f.tagName !== 'INPUT') f.click();
    } else if (hit(B)) {
      if (top.id === 'pause') this.ui.closePause(); else if (!click(q('.backb')) && !click(q('.btn.back')) && this.ui.state.node && q('.npanel')) { const id = this.ui.state.node; this.ui.state.node = null; this.ui._renderMenu(); this.panel = false; const n = q(`.node[data-id="${id}"]`); if (n) this._go(n); }
    } else if (hit(Y) && top.id === 'menu') click(q('.npanel .deploy') || q('.foot .deploy'));
    if (this._top() === top) this._keep(top);
  }
}
