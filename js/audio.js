// Skydelver audio. Sounds are synthesised once into buffers by a worker (recipes: synth.js); the big ones also have recorded-style takes (samples.js,
// audio/sfx) that replace them as soon as they are loaded, so a slow or missing file never means silence. A shot in play is
// just one buffer with a gain and a pan. Mixer: effects + score (music.js) -> compressor -> volume. Loud blasts push the score down for a moment.
import { SOUNDS, SR } from './synth.js';
import { createMusic } from './music.js';
import { SAMPLES, LOOPS } from './samples.js';

let ctx = null, master = null, sfxBus = null, hall = null, duckBus = null, music = null, musicOn = false, userVol = 0.6, voices = 0;
const raw = Object.create(null), bufs = Object.create(null), lastPlay = Object.create(null), lastVar = Object.create(null);
const state = { mode: 'menu', heat: 0, boss: false, low: false, paused: false, env: 'dune' }, ear = { x: 0, z: 0 };
export function setMasterVolume(v) { userVol = Math.max(0, Math.min(1, +v || 0)); if (master) master.gain.value = userVol * 1.5; }

// ---- rendering: what a fight needs first, then menus and instruments
const FIRST = ['ui', 'autocannon', 'hit', 'pulse', 'laser', 'beam', 'beamhot', 'scatter', 'rail', 'missile', 'boomS', 'boomM', 'stomp', 'stompL', 'powerup', 'blipon', 'slam', 'crash', 'scrape', 'crumble', 'hurt', 'm_drone', 'm_choir', 'm_oud', 'm_reed', 'm_low', 'm_mid', 'm_frame', 'm_bass'];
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

// ---- takes from files. Decoded ahead of the first tap; the encoder's silent lead-in is cut so a shot sounds the moment it is fired
const takes = Object.create(null);
async function loadTakes() {
  const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OC) return; const oc = new OC(1, 1, 44100);
  const jobs = []; for (const n in SAMPLES) SAMPLES[n].forEach((f, i) => { if (f) jobs.push([n, i]); });
  const next = async () => { for (let j; (j = jobs.shift());) { const [n, i] = j; try {
    const q = await fetch(new URL(`../audio/sfx/${n}_${i + 1}.mp3`, import.meta.url)); if (!q.ok) continue; const d = await q.arrayBuffer(), b = await new Promise((ok, no) => { const p = oc.decodeAudioData(d, ok, no); if (p && p.catch) p.catch(no); });
    const c0 = b.getChannelData(0); let pk = 0; for (let k = 0; k < c0.length; k++) pk = Math.max(pk, Math.abs(c0[k])); let s = 0; while (s < c0.length && Math.abs(c0[s]) < pk * 0.01) s++; (takes[n] || (takes[n] = []))[i] = { b, at: Math.max(0, s / b.sampleRate - 0.002) };
  } catch (e) { /* the synthesised sound stays */ } } };
  await Promise.all([next(), next(), next(), next()]);
}
if (typeof window !== 'undefined') loadTakes();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
  try { ctx = new AC(); } catch (e) { return null; }
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -9; comp.knee.value = 9; comp.ratio.value = 7; comp.attack.value = 0.006; comp.release.value = 0.14;   // slow enough to let the crack through
  master = ctx.createGain(); setMasterVolume(userVol); sfxBus = ctx.createGain(); sfxBus.gain.value = 0.95; duckBus = ctx.createGain();
  const musicBus = ctx.createGain(); musicBus.gain.value = 0.5; duckBus.connect(musicBus); musicBus.connect(comp); sfxBus.connect(comp); comp.connect(master);
  // effects get a fuller low end, and a stereo stone hall they share: a dry shot sounds like a toy, the same shot in a space sounds like a gun
  sfxBus.disconnect(); const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 125; low.gain.value = 3.5; sfxBus.connect(low); low.connect(comp);
  const con = ctx.createConvolver(), cut = ctx.createBiquadFilter(); con.buffer = impulse(1.5); cut.type = 'highpass'; cut.frequency.value = 90; hall = ctx.createGain(); hall.connect(cut); cut.connect(con); con.connect(comp);
  const lim = ctx.createWaveShaper(), half = ctx.createGain(), cv = new Float32Array(2049); half.gain.value = 0.5;   // last in line: rounds peaks off instead of letting the phone clip them
  for (let i = 0; i < 2049; i++) { const x = (i / 1024 - 1) * 2, u = Math.abs(x); cv[i] = Math.sign(x) * (u < 0.7 ? u : 0.7 + 0.28 * Math.tanh((u - 0.7) / 0.28)); }
  lim.curve = cv; master.connect(half); half.connect(lim); lim.connect(ctx.destination);
  music = createMusic(ctx, duckBus, buffer); Object.assign(music.state, state); setInterval(() => { if (ctx.state === 'running') music.tick(); }, 60);
  return ctx;
}
// a big stone room: a few hard reflections left and right, then a tail whose top end dies first
function impulse(sec) {
  const R = ctx.sampleRate, n = Math.round(R * sec), b = ctx.createBuffer(2, n, R);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0, y2 = 0; for (let i = 0; i < n; i++) { const t = i / R, k = 0.05 + 0.75 * Math.exp(-t * 5); y += k * (Math.random() * 2 - 1 - y); y2 += k * (y - y2); d[i] = y2 * Math.min(1, t / 0.02) * Math.exp(-t * 4.2) * (1 - i / n) * (1 + 1.5 * (1 - Math.min(1, t / 0.4))); } for (let j = 0; j < 7; j++) { const i = Math.round(R * (0.009 + j * 0.0085 + Math.random() * 0.006)); d[i] += (Math.random() < 0.5 ? -1 : 1) * 0.6 * Math.exp(-j * 0.3); } }
  return b;   // the convolver levels it by itself
}
export function unlockAudio() { if (!ensure()) return; if (ctx.state !== 'running' && !document.hidden) ctx.resume(); if (musicOn) music.start(); }
if (typeof window !== 'undefined') {
  const h = () => unlockAudio();
  window.addEventListener('pointerdown', h, { passive: true }); window.addEventListener('keydown', h); window.addEventListener('touchend', h, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else ctx.resume(); });
}

// ---- playing
const GAP = { flame: 70, missile: 40, beam: 90, beamhot: 90, acid: 62, arc: 62, mgun: 50, hit: 48, hitflesh: 48, hitshield: 60, hitstrong: 110, eshot: 45, eplasma: 60, crumble: 70, boomS: 45, boomM: 60, boomL: 120, pickup: 55, step: 90, stomp: 90, stompL: 90, hurt: 80, rivet: 45, weld: 260, reload: 350, storm: 90, land: 120, servo: 180, scrape: 200, slam: 120, crash: 90 }, DUCK = { slam: 0.8, land: 0.85, clamp: 0.75, powerdown: 0.6, powerup: 0.7, boomL: 0.45, death: 0.3, ultimate: 0.4, boomM: 0.72, rail: 0.75, ppc: 0.78, launch: 0.7, hcannon: 0.8, storm: 0.78 };
const FLAT = new Set(['beam', 'beamhot', 'ui', 'loot', 'heal', 'ready', 'lowhp', 'extract', 'overheat', 'ultimate', 'reload', 'shield', 'powerdown', 'powerup', 'liftoff', 'flyin']);
const WET = { ui: 0, pickup: 0.1, beam: 0.12, beamhot: 0.12, flame: 0.12, step: 0.1, stomp: 0.14, stompL: 0.16, mgun: 0.16, autocannon: 0.18, eshot: 0.16, hit: 0.16, scrape: 0.18, boomM: 0.45, boomL: 0.5, slam: 0.4, crash: 0.38, clamp: 0.45, hcannon: 0.45, rail: 0.45, ppc: 0.42, storm: 0.42, land: 0.4, scatter: 0.38, launch: 0.4, maul: 0.4 };   // how much of each goes into the hall   // these keep their exact pitch
function duck(to) { const t = ctx.currentTime, g = duckBus.gain; if (g.value < to) return; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.015); g.setTargetAtTime(1, t + 0.16, 0.32); }
// sustained work (welding, scraping) is asked for again and again: a take loops once and is kept alive, instead of piling copies on top of each other
const HOLD = { weld: 0.42, scrape: 0.4 }, held = Object.create(null);
function hold(name, vol, pan, f) {
  const t = ctx.currentTime; let h = held[name];
  if (!h) {
    const s = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null, end = p || g, send = ctx.createGain(); s.buffer = f.b; s.loop = true; s.loopStart = f.at; s.loopEnd = f.at + LOOPS[name];
    g.gain.value = 0; s.connect(g); if (p) g.connect(p); end.connect(sfxBus); send.gain.value = WET[name] === undefined ? 0.28 : WET[name]; end.connect(send); send.connect(hall); h = held[name] = { s, g, p }; voices++; s.onended = () => { voices--; end.disconnect(); send.disconnect(); }; s.start(0, f.at);
  }
  h.g.gain.cancelScheduledValues(t); h.g.gain.setTargetAtTime(vol, t, 0.02); h.g.gain.setTargetAtTime(0, t + HOLD[name], 0.05); if (h.p) h.p.pan.setTargetAtTime(pan, t, 0.05);
  clearTimeout(h.off); h.off = setTimeout(() => { if (held[name] === h) delete held[name]; h.s.stop(ctx.currentTime + 0.3); }, HOLD[name] * 1000);
}
function fire(name, vol, pan, rate = 1) {
  const now = performance.now(); if (now - (lastPlay[name] || 0) < (GAP[name] || 26)) return; if (voices > 34 || (voices > 22 && vol < 0.3)) return;
  const T = takes[name], M = T && SAMPLES[name], n = M ? M.length : SOUNDS[name][0]; let v = (Math.random() * n) | 0; if (n > 1 && v === lastVar[name]) v = (v + 1) % n; const f = M && M[v] && T[v], b = f ? f.b : buffer(name, M ? 0 : v) || buffer(name, 0); if (!b) return;
  if (f && HOLD[name] && LOOPS[name]) { lastPlay[name] = now; hold(name, vol, pan, f); return; }
  lastPlay[name] = now; lastVar[name] = v; const s = ctx.createBufferSource(), g = ctx.createGain(), flat = FLAT.has(name); s.buffer = b; s.playbackRate.value = (flat ? 1 : 0.955 + Math.random() * 0.09) * rate; g.gain.value = vol * (flat ? 1 : 0.9 + Math.random() * 0.2);
  s.connect(g); let end = g; if (pan && ctx.createStereoPanner) { end = ctx.createStereoPanner(); end.pan.value = pan; g.connect(end); } end.connect(sfxBus);
  const w = WET[name] === undefined ? 0.28 : WET[name]; let send = null; if (w && voices < 22) { send = ctx.createGain(); send.gain.value = w; end.connect(send); send.connect(hall); }
  voices++; s.onended = () => { voices--; end.disconnect(); if (send) send.disconnect(); }; s.start(0, f ? f.at : 0); if (DUCK[name] && vol > 0.5) duck(DUCK[name]);
}
const ready = (name) => ctx && ctx.state === 'running' && SOUNDS[name];
export function sfx(name, vol = 1, rate = 1) {
  if (name === 'explode') { name = vol > 0.85 ? 'boomL' : 'boomM'; vol = Math.min(1, vol + 0.2); } if (ready(name)) fire(name, Math.max(0, Math.min(1.5, vol)), 0, rate); }
// a sound somewhere on the map: quieter with distance, panned by where it is on screen
export function sfxAt(name, vol, x, z) {
  if (!ready(name)) return; const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz), g = Math.max(0, 1 - d / 75); if (g < 0.06) return;
  fire(name, vol * g * (0.45 + 0.55 * g), Math.max(-0.75, Math.min(0.75, dx / 48)));
}
export function setListener(x, z) { ear.x = x; ear.z = z; }

// ---- score
export function setMusic(on) { musicOn = !!on; if (!ctx) return; if (musicOn) music.start(); else music.stop(); }
export function musicState(o) { Object.assign(state, o); if (music) Object.assign(music.state, o); }
export const audioDebug = () => ({ ctx: ctx && ctx.state, level: music && music.level, song: music && music.song, voices, ready: Object.keys(raw).length, of: QUEUE.length, takes: Object.fromEntries(Object.entries(takes).map(([k, t]) => [k, t.map(x => +(x.at * 1000).toFixed(0))])), state });
