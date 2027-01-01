// Adaptive score. One endless pattern with many layers; what is happening in the fight decides which layers you hear:
// hangar -> exploring (drone, oud, a lonely reed) -> hunted (bass, frame drum) -> battle (war drums, strings, anvil) -> boss (horns, choir, double drums).
// Layers are always in step with each other, so they can come in the moment a fight starts and thin out slowly after it.
// Outside a run a recorded song plays instead (SONGS, by how far the campaign has come); the hangar layers are only the fallback if its file cannot be loaded.
const BPM = [80, 88, 98, 106, 114];
//             hangar explore hunted battle boss
const MIX = {
  drone:       [0.95, 0.9, 0.75, 0.6, 0.6], choir: [0.4, 0.22, 0.28, 0.3, 0.85], oud: [0.8, 0.8, 0.55, 0, 0], reed: [0.7, 0.6, 0, 0, 0],
  frame:       [0, 0.45, 0.8, 0.6, 0.3], shake: [0, 0, 0.7, 1, 1], bass: [0, 0, 0.75, 0.95, 1], str: [0, 0, 0, 0.8, 1], drums: [0, 0, 0.3, 1, 1.1], anvil: [0, 0, 0, 0.5, 0.95], horn: [0, 0, 0, 0.5, 1],
};
const TRIM = [1.3, 1.25, 0.85, 0.56, 0.52];   // battle music sits under the guns, not on top of them
const KEY = { dune: 0, station: -3, asteroid: 2, moons: 4, ice: -5, hive: -1 };
const SCALE = [0, 1, 4, 5, 7, 8, 10];                       // phrygian dominant: the desert colour
const deg = (d) => SCALE[((d % 7) + 7) % 7] + 12 * Math.floor(d / 7);
const ROOT = [0, 0, 1, 0, 0, 0, -2, 0];                      // bass note of each bar, in semitones
const hits = (s) => [...s].map(c => (c === 'X' ? 1 : c === 'x' ? 0.68 : c === 'o' ? 0.4 : 0));
const PAT = {
  low: ['X..x..X...x.X...', 'X..x..X...x.X.xx', 'X.....X.x...X...'].map(hits), lowB: ['X.x...X.x.X...x.', 'X.xx..X.x.X.x.xx'].map(hits),
  mid: ['....X..o....X.oo', '..o.X..o..o.X...', '....X.oo....XoXx'].map(hits), fill: hits('x.xxX.xxX.XXXXXX'),
  frame: ['X..o..x...o.x...', 'X..o..x.o.o.x.oo'].map(hits), rim: ['....x.......x..o', '..o.x...o...x.o.'].map(hits), shake: hits('x.oxx.oxx.oxx.ox'), anvil: ['............X...', '....x.......X...'].map(hits),
  bass: ['X.x.x.x.X.x.x.xx', 'X..x..x.X..x..x.'].map(hits), str: hits('XoxoXoxoXoxoXoxo'),
};
const RIFF = [[0, 0, 1, 0, 4, 0, 1, 0, 0, 0, 1, 0, 5, 4, 1, 0], [0, 0, 4, 0, 5, 0, 4, 1, 0, 0, 4, 0, 7, 5, 4, 1], [7, 0, 5, 0, 4, 0, 5, 0, 7, 0, 8, 7, 5, 4, 1, 0]];
const OUD = [[[0, 0], [3, 1], [4, 2], [8, 1], [10, 0]], [[0, 4], [2, 5], [4, 4], [7, 2], [8, 1], [12, 0]], [[0, 0], [6, 4], [8, 5], [11, 4], [12, 2]], [[4, 7], [6, 5], [7, 4], [10, 2], [12, 1], [14, 0]]];
const REED = [[[0, 4], [8, 5]], [[0, 4], [6, 2], [10, 1]], [[0, 0]], [[4, 7], [10, 5]]];

// Menu songs: "Last Man Aboard" on the title screen and in act 1, "Three Cells of Fuel" from act 2, "Nobody Buries the Machine" from act 3.
// Each file repeats a little of itself at both ends, so the loop stays seamless even where a decoder adds padding.
const song = (url, length) => ({ url, from: 0.25, length, vol: 1.3 });
const SONGS = [song(new URL('../audio/title.mp3', import.meta.url), 113.7), song(new URL('../audio/fuel.mp3', import.meta.url), 112.559), song(new URL('../audio/buries.mp3', import.meta.url), 118.153)];

export function createMusic(ctx, out, buffer) {
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 14000; lp.Q.value = 0.4; lp.connect(out);
  const L = {}; for (const k in MIX) { L[k] = ctx.createGain(); L[k].gain.value = 0; L[k].connect(lp); }
  let on = false, level = 0, next = 0, step = 0, bar = 0, bpm = BPM[0], key = 0, heat = 0, hold = 0, last = 0, loops = [], accent = false, cut = 14000, sect = 0;
  const S = { mode: 'menu', heat: 0, boss: false, low: false, paused: false, env: 'dune', song: 0 };
  let s = 5; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }, pick = (a) => a[(rnd() * a.length) | 0];
  let now = { low: PAT.low[0], mid: PAT.mid[0], frame: PAT.frame[0], rim: PAT.rim[0], bass: PAT.bass[0], anvil: PAT.anvil[0], riff: RIFF[0], oud: null, reed: null };

  // Loaded when a menu opens and let go when a run starts: decoded, it takes about 40 MB, which a phone wants back during a fight.
  let theme = null; const themed = () => level === 0 && !(theme && theme.failed);
  function themeOn() {
    if (theme && theme.song === S.song) return; if (theme) { const was = theme.failed; themeOff(0.5); if (was) mix(ctx.currentTime); }
    const me = theme = { song: S.song }, TITLE = SONGS[S.song] || SONGS[0];
    fetch(TITLE.url).then(q => { if (!q.ok) throw new Error('menu song: ' + q.status); return q.arrayBuffer(); }).then(a => (theme === me ? ctx.decodeAudioData(a) : null)).then(b => {
      if (!b || theme !== me) return; const n = me.n = ctx.createBufferSource(), g = me.g = ctx.createGain(), t = ctx.currentTime;
      n.buffer = b; n.loop = true; n.loopStart = TITLE.from; n.loopEnd = TITLE.from + TITLE.length; g.gain.value = 0; g.gain.setTargetAtTime(TITLE.vol, t, 0.15); n.connect(g); g.connect(lp); n.onended = () => g.disconnect(); n.start(t, TITLE.from);
    }).catch(() => { if (theme === me) { me.failed = true; if (on) mix(ctx.currentTime); } });
  }
  function themeOff(fade) { const me = theme, t = ctx.currentTime; theme = null; if (me && me.n) { me.g.gain.cancelScheduledValues(t); me.g.gain.setTargetAtTime(0, t, fade); me.n.stop(t + fade * 6); } }

  function note(name, semi, t, g, layer, v = 0) {
    const b = buffer(name, v); if (!b || g <= 0) return; const n = ctx.createBufferSource(), a = ctx.createGain(); n.buffer = b; n.playbackRate.value = Math.pow(2, semi / 12); a.gain.value = g; n.connect(a); a.connect(L[layer]); n.start(t); n.onended = () => a.disconnect();
  }
  function newBar() {
    const b = bar % 8; if (b === 0) { now.riff = RIFF[sect++ % RIFF.length]; now.bass = pick(PAT.bass); now.frame = pick(PAT.frame); now.anvil = pick(PAT.anvil); if (S.mode === 'run') key = KEY[S.env] || 0; else key = 0; tune(); }
    if (b % 2 === 0) { now.low = pick(level > 3 ? PAT.lowB : PAT.low); now.rim = pick(PAT.rim); } now.mid = b === 7 ? PAT.fill : pick(PAT.mid);
    now.oud = b % 2 === 0 || rnd() < 0.3 ? pick(OUD) : null; now.reed = b === 2 || b === 6 ? pick(REED) : null;
  }
  function play(t) {
    const i = step, r = ROOT[bar % 8], k = key, w = MIX, lv = level, hv = 0.93 + rnd() * 0.14, two = (rnd() * 2) | 0, v = (p) => p[i] * hv;
    if (accent && i % 2 === 0) { accent = false; note('m_low', 0, t, 1.1, 'drums', 0); note('m_anvil', 0, t, 0.8, 'anvil'); note('m_horn', k + r - 12, t, 0.8, 'horn'); }   // a fight just broke out
    if (w.drums[lv]) { note('m_low', 0, t, v(now.low), 'drums', two); note('m_mid', i > 7 ? -2 : 0, t, v(now.mid) * 0.9, 'drums', two); }
    if (w.frame[lv]) { note('m_frame', 0, t, v(now.frame), 'frame', two); note('m_rim', 0, t, v(now.rim) * 0.8, 'frame', two); }
    if (w.shake[lv]) note('m_shake', 0, t, v(PAT.shake), 'shake', two);
    if (w.anvil[lv]) note('m_anvil', 0, t, v(now.anvil) * 0.8, 'anvil');
    if (w.bass[lv]) note('m_bass', k + r + (i === 14 ? 12 : 0), t, v(now.bass), 'bass');
    if (w.str[lv]) { const d = now.riff[i]; note('m_str', k + r + deg(d) - (lv > 3 ? 12 : 0), t, v(PAT.str), 'str', two); if (lv > 3 && i % 4 === 0) note('m_str', k + r + deg(d), t, 0.6 * hv, 'str', 1 - two); }
    if (w.horn[lv] && ((lv > 3 && ((i === 0 && bar % 2 === 0) || (i === 10 && bar % 4 === 3))) || (lv === 3 && i === 0 && bar % 8 === 2))) { note('m_horn', k + r, t, 0.85, 'horn'); if (lv > 3 && i === 0) note('m_horn', k + r - 12, t, 0.8, 'horn'); }
    if (w.oud[lv] && now.oud) for (const [q, d] of now.oud) if (q === i) note('m_oud', k + r + deg(d) - (sect & 1 ? 12 : 0), t + rnd() * 0.012, 0.75 + rnd() * 0.25, 'oud', two);
    if (w.reed[lv] && now.reed) for (const [q, d] of now.reed) if (q === i) note('m_reed', k + deg(d), t, 0.9, 'reed');
  }
  function mix(t) { const hush = themed(); for (const n in MIX) { const g = hush ? 0 : MIX[n][level] * TRIM[level], q = L[n].gain; q.cancelScheduledValues(t); q.setTargetAtTime(g, t, g > q.value ? 0.12 : level < 2 ? 1.6 : 0.8); } }
  function tune() { for (const l of loops) l.n.playbackRate.setTargetAtTime(Math.pow(2, key / 12), ctx.currentTime, 0.8); }
  function loopsOn() { if (loops.length) return; const a = buffer('m_drone', 0), b = buffer('m_choir', 0); if (!a || !b) return; loops = [[a, 'drone'], [b, 'choir']].map(([buf, l]) => { const n = ctx.createBufferSource(); n.buffer = buf; n.loop = true; n.connect(L[l]); n.start(); return { n }; }); tune(); }
  // which musical state fits right now; quick to rise, slow to settle
  function judge(t) {
    const dt = Math.min(0.5, Math.max(0, t - last)); last = t; const want = S.mode === 'run' ? S.heat : 0;
    if (want >= heat) { heat += (want - heat) * Math.min(1, dt * 4); hold = 2.5; } else if ((hold -= dt) <= 0) heat += (want - heat) * Math.min(1, dt * 0.3);
    let q = S.mode !== 'run' ? 0 : S.boss ? 4 : heat > 0.36 ? 3 : heat > 0.07 ? 2 : 1;
    if (S.mode === 'run' && !S.boss && q < level && level < 4 && heat > [0, 0, 0.04, 0.2][level]) q = level;   // do not flicker between two states
    if (q !== level) { if (q > 2 && q > level) accent = true; if (level === 0) themeOff(0.6); level = q; mix(t); }
    const c = S.paused ? 520 : S.low ? 1700 : 14000; if (c !== cut) { cut = c; lp.frequency.setTargetAtTime(c, t, 0.15); }
  }
  function tick(ahead = 0.2) {
    if (!on) return; const t = ctx.currentTime; if (level === 0) themeOn(); loopsOn(); if (!loops.length) return; judge(t); if (next < t) next = t + 0.06;
    while (next < t + ahead) { if (step === 0) newBar(); if (!themed()) play(next); bpm += (BPM[level] - bpm) * 0.12; next += 15 / bpm; if (++step > 15) { step = 0; bar++; } }
  }
  return {
    state: S, tick, get level() { return level; }, get song() { return theme && theme.n ? theme.song : -1; },
    start() { if (on) return; on = true; next = 0; last = ctx.currentTime; mix(ctx.currentTime); tick(); },
    stop() { if (!on) return; on = false; const t = ctx.currentTime; themeOff(0.25); for (const n in L) { L[n].gain.cancelScheduledValues(t); L[n].gain.setTargetAtTime(0, t, 0.25); } for (const l of loops) l.n.stop(t + 1.5); loops = []; },
  };
}
