// Skydelver input: virtual sticks (fixed bases), mouse aim, WASD, ability buttons. Multitouch via pointer ids.
// Move vector is in world axes (screen up = -z). Aim vector is (0,0) when there is no aim input on touch.
const BTN_KEYS = { KeyQ: 'utility', Space: 'utility', KeyE: 'offense', KeyR: 'ultimate', ShiftLeft: 'utility', Digit1: 'g1', Digit2: 'g2', Digit3: 'g3', Digit4: 'g4', KeyF: 'rlAll', KeyZ: 'd1', KeyX: 'd2', KeyC: 'd3' };
const BTN_NAMES = ['utility', 'offense', 'ultimate', 'g1', 'g2', 'g3', 'g4', 'rl1', 'rl2', 'rl3', 'rl4', 'rlAll', 'd1', 'd2', 'd3'];

export class Input {
  constructor(root) {
    this.root = root;
    this.enabled = true;
    this.keys = new Set();
    this.edges = {}; this.held = {};
    for (const n of BTN_NAMES) { this.edges[n] = false; this.held[n] = false; }
    this.stickL = { id: -1, x: 0, y: 0 };
    this.stickR = { id: -1, x: 0, y: 0 };
    this.mouse = { active: false, x: 0, y: 0, ax: 0, az: 0 };
    this.pad = null; // [lx, ly, rx, ry] while a controller is in use (gamepad.js)
    this.btnPtrs = new Map(); // pointerId -> btn name
    this.elL = root.querySelector('#stickL'); this.elR = root.querySelector('#stickR');
    this.knobL = root.querySelector('#knobL'); this.knobR = root.querySelector('#knobR');
    this.btnEls = {};
    root.querySelectorAll('[data-btn]').forEach(el => { this.btnEls[el.dataset.btn] = el; });
    this._bind();
  }

  setEnabled(b) { this.enabled = !!b; if (!b) this.reset(); }

  reset() {
    this.keys.clear();
    for (const k in this.edges) { this.edges[k] = false; this.held[k] = false; }
    this.stickL.id = -1; this.stickR.id = -1; this.stickL.x = this.stickL.y = this.stickR.x = this.stickR.y = 0;
    this.btnPtrs.clear();
    this._knob(this.knobL, 0, 0); this._knob(this.knobR, 0, 0);
    if (this.elL) this.elL.classList.remove('active'); if (this.elR) this.elR.classList.remove('active');
    for (const k in this.btnEls) this.btnEls[k].classList.remove('pressed');
  }

  _knob(el, x, y) { if (el) el.style.transform = `translate(${x}px,${y}px)`; }

  _stickVec(st, el, ev) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width * 0.5;
    let dx = (ev.clientX - cx) / rad, dy = (ev.clientY - cy) / rad;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    st.x = dx; st.y = dy;
    return rad;
  }

  _press(name) { if (!this.enabled) return; this.edges[name] = true; this.held[name] = true; const e = this.btnEls[name]; if (e) e.classList.add('pressed'); }
  _release(name) { this.held[name] = false; const e = this.btnEls[name]; if (e) e.classList.remove('pressed'); }

  _bind() {
    const root = this.root;
    const down = (ev) => {
      if (!this.enabled) return;
      const t = ev.target;
      const btnEl = t.closest && t.closest('[data-btn]');
      if (btnEl) { // buttons accept touch, pen and mouse
        ev.preventDefault();
        try { btnEl.setPointerCapture(ev.pointerId); } catch (e) { /* */ }
        this.btnPtrs.set(ev.pointerId, btnEl.dataset.btn);
        this._press(btnEl.dataset.btn);
        return;
      }
      if (ev.pointerType === 'mouse') return; // mouse aims by position, never drives sticks
      if (t.closest && (t.closest('.noStick') || t.closest('.overlay'))) return;
      const rr = root.getBoundingClientRect();
      const x = ev.clientX - rr.left, y = ev.clientY - rr.top;
      if (y < rr.height * 0.28) return; // keep top HUD area free
      const left = x < rr.width * 0.5;
      const st = left ? this.stickL : this.stickR;
      if (st.id !== -1) return;
      st.id = ev.pointerId;
      const el = left ? this.elL : this.elR, knob = left ? this.knobL : this.knobR;
      el.classList.add('active');
      const rad = this._stickVec(st, el, ev);
      this._knob(knob, st.x * rad * 0.6, st.y * rad * 0.6);
      try { root.setPointerCapture(ev.pointerId); } catch (e) { /* */ }
      ev.preventDefault();
    };
    const move = (ev) => {
      if (ev.pointerType === 'mouse') {
        const r = root.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height * 0.5);
        this.mouse.active = true; this.mouse.x = dx; this.mouse.y = dy; this.mouse.cx = ev.clientX; this.mouse.cy = ev.clientY;
        root.classList.add('mouse-mode');
        return;
      }
      for (const [st, el, knob] of [[this.stickL, this.elL, this.knobL], [this.stickR, this.elR, this.knobR]]) {
        if (st.id === ev.pointerId) {
          const rad = this._stickVec(st, el, ev);
          this._knob(knob, st.x * rad * 0.6, st.y * rad * 0.6);
          ev.preventDefault();
        }
      }
    };
    const up = (ev) => {
      if (this.btnPtrs.has(ev.pointerId)) { this._release(this.btnPtrs.get(ev.pointerId)); this.btnPtrs.delete(ev.pointerId); }
      for (const [st, el, knob] of [[this.stickL, this.elL, this.knobL], [this.stickR, this.elR, this.knobR]]) {
        if (st.id === ev.pointerId) { st.id = -1; st.x = st.y = 0; el.classList.remove('active'); this._knob(knob, 0, 0); }
      }
    };
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    root.addEventListener('lostpointercapture', up);
    root.addEventListener('contextmenu', e => e.preventDefault());
    // block page scroll/zoom only during gameplay; menus and overlays must scroll natively
    root.addEventListener('touchmove', e => {
      if (e.target.closest && e.target.closest('.overlay, .scroll')) return;
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    root.addEventListener('gesturestart', e => e.preventDefault());
    // mouse aim also tracked on window so it keeps working outside the container
    window.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse' && !root.contains(ev.target)) move(ev); });
    window.addEventListener('keydown', (ev) => {
      if (!this.enabled) return;
      if (ev.code === 'Space' || ev.code.startsWith('Arrow')) ev.preventDefault();
      if (ev.repeat) return;
      this.keys.add(ev.code);
      const b = BTN_KEYS[ev.code]; if (b) this._press(b);
    });
    window.addEventListener('keyup', (ev) => {
      this.keys.delete(ev.code);
      const b = BTN_KEYS[ev.code]; if (b) this._release(b);
    });
    window.addEventListener('blur', () => this.reset());
  }

  getFrame() {
    let mx = 0, mz = 0, ax = 0, az = 0;
    if (this.enabled) {
      const k = this.keys;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1;
      if (this.stickL.id !== -1) {
        const m = Math.hypot(this.stickL.x, this.stickL.y);
        if (m > 0.12) { const s = Math.min(1, (m - 0.12) / 0.78) / m; mx += this.stickL.x * s; mz += this.stickL.y * s; }
      }
      const pd = this.pad;
      if (pd) { const m = Math.hypot(pd[0], pd[1]); if (m > 0.16) { const s = Math.min(1, (m - 0.16) / 0.76) / m; mx += pd[0] * s; mz += pd[1] * s; } }
      const ml = Math.hypot(mx, mz);
      if (ml > 1) { mx /= ml; mz /= ml; }
      // aim: right stick wins; else mouse
      if (this.stickR.id !== -1) {
        const m = Math.hypot(this.stickR.x, this.stickR.y);
        if (m > 0.2) { ax = this.stickR.x / m; az = this.stickR.y / m; }
      } else if (pd) {
        const m = Math.hypot(pd[2], pd[3]); if (m > 0.3) { ax = pd[2] / m; az = pd[3] / m; }
      } else if (this.mouse.active) {
        // aim from the mech's own position on screen (main.js supplies aimFn: client px -> world direction from the mech)
        const a = this.aimFn && this.mouse.cx !== undefined ? this.aimFn(this.mouse.cx, this.mouse.cy) : null;
        if (a) { ax = a.ax; az = a.az; }
        else { const m = Math.hypot(this.mouse.x, this.mouse.y); if (m > 24) { ax = this.mouse.x / m; az = this.mouse.y / m; } }
      }
      // visual feedback of keyboard movement on the left knob
      if (this.stickL.id === -1 && this.knobL) this._knob(this.knobL, mx * 20, mz * 20);
    }
    const e = this.edges;
    const pressed = {};
    for (const n of BTN_NAMES) { pressed[n] = e[n]; e[n] = false; }
    return { mx, mz, ax, az, pressed };
  }
}
