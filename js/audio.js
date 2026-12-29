// Skydelver audio. Sounds are synthesised once into buffers by a worker (recipes: synth.js), so nothing is downloaded and a shot in play is
// just one buffer with a gain and a pan. Mixer: effects + score (music.js) -> compressor -> volume. Loud blasts push the score down for a moment.
import { SOUNDS, SR } from './synth.js';
import { createMusic } from './music.js';

let ctx = null, master = null, sfxBus = null, duckBus = null, music = null, musicOn = false, userVol = 0.6, voices = 0;
const raw = Object.create(null), bufs = Object.create(null), lastPlay = Object.create(null), lastVar = Object.create(null);
const state = { mode: 'menu', heat: 0, boss: false, low: false, paused: false, env: 'dune' }, ear = { x: 0, z: 0 };
export function setMasterVolume(v) { userVol = Math.max(0, Math.min(1, +v || 0)); if (master) master.gain.value = userVol * 1.5; }

// ---- rendering: what a fight needs first, then menus and instruments
const FIRST = ['ui', 'autocannon', 'hit', 'pulse', 'laser', 'beam', 'beamhot', 'scatter', 'rail', 'missile', 'boomS', 'boomM', 'stomp', 'stompL', 'm_drone', 'm_choir', 'm_oud', 'm_reed', 'm_low', 'm_mid', 'm_frame', 'm_bass'];
const QUEUE = [...FIRST, ...Object.keys(SOUNDS).filter(n => !FIRST.includes(n))];
const store = (name, v, b) => { (raw[name] || (raw[name] = []))[v] = b; };
let fellBack = false;
async function renderHere() {   // no module workers (old browsers): one sound at a time between frames
  if (fellBack) return; fellBack = true; const { render } = await import('./synth.js');
  for (const n of QUEUE) for (let v = 0; v < SOUNDS[n][0]; v++) { if (raw[n] && raw[n][v]) continue; store(n, v, render(n, v)); await new Promise(r => setTimeout(r, 12)); }
}
if (typeof window !== 'undefined') {
  try { const w = new Worker(new URL('./synthworker.js', import.meta.url), { type: 'module' }); w.onmessage = (e) => store(e.data.name, e.data.v, e.data.b); w.onerror = () => { w.terminate(); renderHere(); }; w.postMessage(QUEUE); } catch (e) { renderHere(); }
}
function buffer(name, v) {
  const k = name + v; if (bufs[k]) return bufs[k]; const b = raw[name] && raw[name][v]; if (!b) return null;
  const a = ctx.createBuffer(1, b.length, SR); a.copyToChannel(b, 0); raw[name][v] = true; return (bufs[k] = a);
}

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 9; comp.ratio.value = 7; comp.attack.value = 0.006; comp.release.value = 0.14;   // slow enough to let the crack through
  master = ctx.createGain(); setMasterVolume(userVol); sfxBus = ctx.createGain(); sfxBus.gain.value = 0.95; duckBus = ctx.createGain();
  const musicBus = ctx.createGain(); musicBus.gain.value = 0.5; duckBus.connect(musicBus); musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master);
  const lim = ctx.createWaveShaper(), half = ctx.createGain(), cv = new Float32Array(2049); half.gain.value = 0.5;   // last in line: rounds peaks off instead of letting the phone clip them
  for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, u = Math.abs(x); cv[i] = Math.sign(x) * (u < 0.7 ? u : 0.7 + 0.28 * Math.tanh((u - 0.7) / 0.28)); }
  lim.curve = cv; master.connect(half); half.connect(lim); lim.connect(ctx.destination);
  music = createMusic(ctx, duckBus, buffer); Object.assign(music.state, state); setInterval(() => { if (ctx.state === 'running') music.tick(); }, 60);
  return ctx;
}
export function unlockAudio() { if (!ensure()) return; if (ctx.state !== 'running' && !document.hidden) ctx.resume(); if (musicOn) music.start(); }
if (typeof window !== 'undefined') {
  const h = () => unlockAudio();
  window.addEventListener('pointerdown', h, { passive: true }); window.addEventListener('keydown', h); window.addEventListener('touchend', h, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
}

// ---- playing
const GAP = { flame: 70, missile: 40, beam: 90, beamhot: 90, hit: 48, hitflesh: 48, hitshield: 60, hitstrong: 110, eshot: 45, eplasma: 60, crumble: 70, boomS: 45, boomM: 60, boomL: 120, pickup: 55, step: 90, stomp: 90, stompL: 90, hurt: 80 }, DUCK = { boomL: 0.45, death: 0.3, ultimate: 0.4, boomM: 0.72, rail: 0.75, ppc: 0.78, launch: 0.7, hcannon: 0.8, storm: 0.78 };
const FLAT = new Set(['beam', 'beamhot', 'ui', 'loot', 'heal', 'ready', 'lowhp', 'extract', 'overheat', 'ultimate', 'reload', 'shield']);   // these keep their exact pitch
function duck(to) { const t = ctx.currentTime, g = duckBus.gain; if (g.value < to) return; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.015); g.setTargetAtTime(1, t + 0.16, 0.32); }
function fire(name, vol, pan) {
  const now = performance.now(); if (now - (lastPlay[name] || 0) < (GAP[name] || 26)) return; if (voices > 34 || (voices > 22 && vol < 0.3)) return;
  const n = SOUNDS[name][0]; let v = (Math.random() * n) | 0; if (n > 1 && v === lastVar[name]) v = (v + 1) % n; const b = buffer(name, v) || buffer(name, 0); if (!b) return;
  lastPlay[name] = now; lastVar[name] = v; const s = ctx.createBufferSource(), g = ctx.createGain(), flat = FLAT.has(name); s.buffer = b; s.playbackRate.value = flat ? 1 : 0.955 + Math.random() * 0.09; g.gain.value = vol * (flat ? 1 : 0.9 + Math.random() * 0.2);
  s.connect(g); let end = g; if (pan && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = pan; g.connect(end); } end.connect(sfxBus);
  voices++; s.onended = () => { voices--; end.disconnect(); }; s.start(); if (DUCK[name] && vol > 0.5) duck(DUCK[name]);
}
const ready = (name) => ctx && ctx.state === 'running' && SOUNDS[name];
export function sfx(name, vol = 1) {
  if (name === 'explode') { name = vol > 0.85 ? 'boomL' : 'boomM'; vol = Math.min(1, vol + 0.2); } if (ready(name)) fire(name, Math.max(0, Math.min(1.5, vol)), 0); }
// a sound somewhere on the map: quieter with distance, panned by where it is on screen
export function sfxAt(name, vol, x, z) {
  if (!ready(name)) return; const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz), g = Math.max(0, 1 - d / 75); if (g < 0.06) return;
  fire(name, vol * g * (0.45 + 0.55 * g), Math.max(-0.75, Math.min(0.75, dx / 48)));
}
export function setListener(x, z) { ear.x = x; ear.z = z; }

// ---- score
export function setMusic(on) { musicOn = !!on; if (!ctx) return; if (musicOn) music.start(); else music.stop(); }
export function musicState(o) { Object.assign(state, o); if (music) Object.assign(music.state, o); }
export const audioDebug = () => ({ ctx: ctx && ctx.state, level: music && music.level, voices, ready: Object.keys(raw).length, of: QUEUE.length, state });
