// Skydelver audio: fully synthesized WebAudio sfx + quiet generative ambience. No assets.
let ctx = null, master = null, sfxBus = null, musicBus = null, noiseBuf = null;
let voices = 0, musicWanted = false, musicNodes = null, pingTimer = 0, wantUnlock = false;
const lastPlay = Object.create(null);
let curVol = 1, userVol = 0.6;
export function setMasterVolume(v) { userVol = Math.max(0, Math.min(1, +v || 0)); if (master) master.gain.value = userVol; }

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
  master = ctx.createGain(); master.gain.value = userVol;
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9;
  musicBus = ctx.createGain(); musicBus.gain.value = 0.0;
  sfxBus.connect(comp); musicBus.connect(comp); comp.connect(master); master.connect(ctx.destination);
  const n = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  return ctx;
}

export function unlockAudio() {
  if (!ensure()) return;
  if (ctx.state === 'suspended') ctx.resume();
  if (musicWanted) startMusic();
}

if (typeof window !== 'undefined') {
  const h = () => { unlockAudio(); };
  window.addEventListener('pointerdown', h, { passive: true });
  window.addEventListener('keydown', h);
  window.addEventListener('touchend', h, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) ctx.suspend(); else ctx.resume();
  });
}

// --- primitives -----------------------------------------------------------
function envGain(t, vol, attack, dur) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol * curVol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  return g;
}
function done(node, t) { voices++; node.onended = () => { voices--; }; }
function tone(f0, f1, dur, type = 'square', vol = 0.3, delay = 0, attack = 0.004) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = envGain(t, vol, attack, dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.02); done(o);
}
function noise(dur, ftype, fa, fb, vol = 0.3, delay = 0, q = 1, attack = 0.002) {
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter(); f.type = ftype; f.Q.value = q;
  f.frequency.setValueAtTime(fa, t);
  if (fb !== fa) f.frequency.exponentialRampToValueAtTime(Math.max(30, fb), t + dur);
  const g = envGain(t, vol, attack, dur);
  s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.02); done(s);
}

const SFX = {
  autocannon() { noise(0.09, 'bandpass', 2200, 700, 0.35, 0, 0.8); tone(180, 70, 0.08, 'square', 0.2); },
  missile() { noise(0.35, 'bandpass', 900, 3200, 0.3, 0, 1.2, 0.05); tone(260, 120, 0.25, 'sawtooth', 0.12); },
  laser() { tone(1500, 500, 0.16, 'sawtooth', 0.14); tone(1504, 520, 0.16, 'sine', 0.12); },
  scatter() { noise(0.2, 'lowpass', 3000, 300, 0.5, 0, 0.7); tone(120, 40, 0.15, 'square', 0.25); },
  rail() { tone(2400, 120, 0.4, 'sawtooth', 0.25); noise(0.3, 'highpass', 4000, 800, 0.3); tone(60, 40, 0.35, 'sine', 0.35); },
  pulse() { tone(900, 300, 0.11, 'square', 0.15); tone(450, 150, 0.1, 'triangle', 0.2); },
  hit() { noise(0.05, 'bandpass', 1800, 900, 0.18, 0, 2); tone(300, 160, 0.04, 'triangle', 0.1); },
  explode() { noise(0.7, 'lowpass', 1800, 70, 0.7, 0, 0.7, 0.004); tone(90, 28, 0.6, 'sine', 0.5); },
  enemyShot() { tone(650, 220, 0.12, 'sawtooth', 0.1); noise(0.06, 'bandpass', 1500, 900, 0.1); },
  pickup() { tone(880, 880, 0.07, 'sine', 0.15); tone(1320, 1320, 0.09, 'sine', 0.15, 0.05); },
  shield() { tone(300, 900, 0.35, 'sine', 0.3); tone(600, 1800, 0.35, 'triangle', 0.12); noise(0.3, 'bandpass', 1200, 4000, 0.12); },
  dash() { noise(0.28, 'bandpass', 500, 4200, 0.4, 0, 1.4, 0.03); tone(200, 700, 0.2, 'triangle', 0.12); },
  heal() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.18, i * 0.07)); },
  cloak() { tone(1200, 150, 0.7, 'sine', 0.25); noise(0.6, 'bandpass', 3000, 300, 0.12, 0, 3, 0.1); },
  ultimate() { tone(55, 330, 0.9, 'sawtooth', 0.3); tone(110, 880, 0.9, 'square', 0.12); noise(1.0, 'bandpass', 200, 5000, 0.35, 0.05, 0.8, 0.3); tone(60, 30, 0.9, 'sine', 0.5, 0.9); },
  overheat() { tone(880, 880, 0.15, 'square', 0.22); tone(660, 660, 0.15, 'square', 0.22, 0.18); tone(880, 880, 0.15, 'square', 0.22, 0.36); noise(0.8, 'highpass', 3000, 6000, 0.25); },
  vent() { noise(0.7, 'bandpass', 3500, 1200, 0.35, 0, 0.9, 0.04); },
  door() { tone(70, 45, 0.5, 'sawtooth', 0.28); noise(0.45, 'lowpass', 600, 120, 0.4, 0, 1); },
  loot() { [660, 880, 1100, 1320, 1760].forEach((f, i) => tone(f, f * 1.01, 0.28, 'triangle', 0.17, i * 0.07)); },
  ui() { tone(1000, 1400, 0.05, 'square', 0.08); },
  death() { tone(220, 30, 1.4, 'sawtooth', 0.35); noise(1.4, 'lowpass', 2500, 50, 0.6, 0, 0.7); },
  lowhp() { tone(440, 440, 0.1, 'sine', 0.2); tone(330, 330, 0.18, 'sine', 0.2, 0.14); },
};

export function sfx(name, vol = 1) {
  const fn = SFX[name];
  if (!fn || !ctx || ctx.state !== 'running') return;
  const now = performance.now();
  if (now - (lastPlay[name] || 0) < 30) return;
  if (voices > 40) return;
  lastPlay[name] = now;
  curVol = Math.max(0, Math.min(2, vol));
  try { fn(); } catch (e) { /* ignore */ }
  curVol = 1;
}

// --- ambient music --------------------------------------------------------
function startMusic() {
  if (!ensure() || musicNodes) return;
  const t = ctx.currentTime;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 4;
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
  const lfoG = ctx.createGain(); lfoG.gain.value = 220; lfo.connect(lfoG); lfoG.connect(lp.frequency);
  const mk = (f, type, vol) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = vol; o.connect(g); g.connect(lp); o.start(t); return o; };
  const oscs = [mk(55, 'sawtooth', 0.35), mk(55.4, 'sawtooth', 0.3), mk(82.4, 'triangle', 0.25), mk(110.3, 'sine', 0.2)];
  lfo.start(t); lp.connect(musicBus);
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setValueAtTime(musicBus.gain.value, t);
  musicBus.gain.linearRampToValueAtTime(0.11, t + 3);
  const scale = [220, 261.6, 293.7, 329.6, 392, 440];
  pingTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running' || !musicWanted) return;
    const f = scale[Math.floor(Math.random() * scale.length)] * (Math.random() < 0.3 ? 2 : 1);
    const tt = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const g = envGain(tt, 0.05, 0.05, 3.5);
    const dl = ctx.createDelay(1); dl.delayTime.value = 0.45; const fb = ctx.createGain(); fb.gain.value = 0.4;
    o.connect(g); g.connect(musicBus); g.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(musicBus);
    o.start(tt); o.stop(tt + 3.6);
  }, 4200);
  musicNodes = { oscs, lfo, lp };
}
function stopMusic() {
  clearInterval(pingTimer); pingTimer = 0;
  if (!musicNodes || !ctx) { musicNodes = null; return; }
  const t = ctx.currentTime, n = musicNodes; musicNodes = null;
  musicBus.gain.cancelScheduledValues(t);
  musicBus.gain.setValueAtTime(musicBus.gain.value, t);
  musicBus.gain.linearRampToValueAtTime(0, t + 1);
  setTimeout(() => { try { n.oscs.forEach(o => o.stop()); n.lfo.stop(); } catch (e) { /* */ } }, 1100);
}
export function setMusic(on) {
  musicWanted = !!on;
  if (on) { if (ctx) startMusic(); } else stopMusic();
}
