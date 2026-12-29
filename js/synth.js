// Sound recipes, rendered once to sample data (in a worker, see audio.js), so a shot in play costs one buffer and can be layered as richly as we like.
// A weapon is built like a real one: a hard crack (first milliseconds), a body that drops in pitch, a character layer, then grit and a short room tail.
// No browser APIs in here.
export const SR = 32000;
const TAU = Math.PI * 2, { sin, cos, exp, tanh, abs, min, max, pow, round } = Math;
let seed = 1, lean = 1; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, nz = () => rnd() * 2 - 1, rr = (a, b) => a + rnd() * (b - a);

class Snd {
  constructor(dur) { this.n = round(dur * SR); this.b = new Float32Array(this.n); }
  // o: { t: start, a: attack, d: decay time constant, len }
  each(o, fn) { const i0 = round((o.t || 0) * SR), a = max(1, (o.a === undefined ? 0.0008 : o.a) * SR), d = o.d * SR, N = min(this.n - i0, round((o.len || o.d * 7) * SR)), rel = min(N, 200); for (let i = 0; i < N; i++) { let e = i < a ? i / a : exp(-(i - a) / d); if (N - i < rel) e *= (N - i) / rel; this.b[i0 + i] += fn(i / SR, i) * e; } return this; }
  // pitched body: slides from f0 to f1 with time constant p; drive adds the harmonics small speakers need to hear a low thump
  thump(v, f0, f1, p, o, drive = 1.6) { let ph = 0; const k = lean / tanh(drive); return this.each({ ...o, d: o.d * lean }, (t) => { ph += TAU * (f1 + (f0 - f1) * exp(-t / p)) / SR; return v * tanh(sin(ph) * drive) * k; }); }
  // swept, filtered noise. type: lp | bp | hp
  noise(v, type, f0, f1, q, o, p) { let lo = 0, bd = 0; const k = 1 / q, T = p || o.d * 1.5; return this.each(o, (t) => { const h = f1 + (f0 - f1) * exp(-t / T), f = 2 * sin(Math.PI * min(0.24, h / SR)), x = nz() * (type === 'hp' ? 1.2 : min(5, Math.sqrt(SR * 0.5 / (type === 'lp' ? h : h / q))));   // narrow bands get the gain they lose
    for (let j = 0; j < 2; j++) { lo += f * 0.5 * bd; const hi = x - lo - k * bd; bd += f * 0.5 * hi; if (j) return v * (type === 'lp' ? lo : type === 'bp' ? bd * k * 1.4 : hi); } }); }
  fm(v, f0, f1, p, ratio, ind, indD, o) { let c = 0, m = 0; return this.each(o, (t) => { const f = f1 + (f0 - f1) * exp(-t / p); c += TAU * f / SR; m += TAU * f * ratio / SR; return v * sin(c + sin(m) * ind * exp(-t / indD)); }); }
  // detuned saws through a falling lowpass (gm: above this the filter runs away to infinity)
  saw(v, f0, f1, p, c0, c1, o, det = 0.007, q = 0.8) { const gm = 0.95 * (Math.sqrt(1 / (q * q) + 4) - 1 / q), ph = [rnd(), rnd(), rnd()]; let lo = 0, bd = 0; return this.each(o, (t) => { const f = f1 + (f0 - f1) * exp(-t / p); let x = 0; for (let j = 0; j < 3; j++) { const dt = f * (1 + (j - 1) * det) / SR; let q = ph[j] += dt; if (q >= 1) q = ph[j] -= 1; let s = 2 * q - 1; if (q < dt) { const u = q / dt; s -= u + u - u * u - 1; } else if (q > 1 - dt) { const u = (q - 1) / dt; s -= u * u + u + u + 1; } x += s; } const g = min(gm, 2 * sin(Math.PI * min(0.24, (c1 + (c0 - c1) * exp(-t / (o.d * 1.2))) / SR))); lo += g * bd; bd += g * (x / 3 - lo - bd / q); return v * lo; }); }
  // struck metal: inharmonic partials, high ones die first
  metal(v, f, o, set = [1, 1.51, 2.27, 2.93, 4.1, 5.43]) { set.forEach((r, i) => { const fr = f * r * rr(0.99, 1.01), w = TAU * fr / SR, a = v / (1 + i * 0.55); if (fr < SR * 0.45) this.each({ ...o, d: o.d / (1 + i * 0.5) }, (t, n) => a * sin(w * n + i)); }); return this; }
  click(v, t = 0) { return this.noise(v, 'hp', 5200, 2600, 0.7, { t, a: 0.0002, d: 0.0022 }); }
  // plucked string (Karplus-Strong)
  pluck(v, f, damp, bright, o = {}) { const N = round(SR / f), l = new Float32Array(N); let y = 0; for (let i = 0; i < N; i++) { y += bright * (nz() - y); l[i] = y; } let i0 = round((o.t || 0) * SR), k = 0, p = 0; for (let i = i0; i < this.n; i++) { const x = l[k], z = l[(k + 1) % N]; this.b[i] += v * x; p = (x + z) * 0.5 * damp; l[k] = p; k = (k + 1) % N; } return this; }
  drive(g) { const b = this.b, k = 1 / tanh(g); for (let i = 0; i < b.length; i++) b[i] = tanh(b[i] * g) * k; return this; }
  hp(f) { const b = this.b, a = exp(-TAU * f / SR); let x0 = 0, y = 0; for (let i = 0; i < b.length; i++) { const x = b[i]; y = a * (y + x - x0); x0 = x; b[i] = y; } return this; }
  lp(f) { const b = this.b, a = 1 - exp(-TAU * f / SR); let y = 0, z = 0; for (let i = 0; i < b.length; i++) { y += a * (b[i] - y); z += a * (y - z); b[i] = z; } return this; }
  // hall: a few damped feedback delays; size scales their length
  room(mix, fb = 0.6, size = 1, damp = 0.35) { const b = this.b, dry = b.slice(); for (const [d, s] of [[0.0297, 1], [0.0371, -1], [0.0411, 1], [0.0533, -1]]) { const N = round(d * size * SR), l = new Float32Array(N); let k = 0, y = 0; for (let i = 0; i < b.length; i++) { const o = l[k]; y += (1 - damp) * (o - y); l[k] = dry[i] + y * fb; k = (k + 1) % N; b[i] += o * mix * s * 0.5; } } return this; }
  // transient: lift the first milliseconds over everything after them
  snap(a, d) { const b = this.b, D = d * SR; for (let i = 0; i < b.length; i++) b[i] *= 1 + a * exp(-i / D); return this; }
  fade(t = 0.03) { const N = min(this.n, round(t * SR)); for (let i = 0; i < N; i++) this.b[this.n - 1 - i] *= i / N; return this; }
  // make a seamless loop by folding the last x seconds over the start
  loop(x) { const N = round(x * SR), out = this.b.slice(0, this.n - N); for (let i = 0; i < N; i++) { const u = i / N; out[i] = out[i] * Math.sqrt(u) + this.b[this.n - N + i] * Math.sqrt(1 - u); } this.b = out; this.n = out.length; return this; }
}
const S = (d) => new Snd(d);

// name: [variants, loudness in dB, recipe]
export const SOUNDS = {
  // ---- weapons
  autocannon: [4, -8, () => S(0.26).click(0.9).thump(1, rr(300, 340), 92, 0.012, { d: 0.032 }, 2.6).noise(0.85, 'bp', 2600, 700, 0.9, { d: 0.02 }).noise(0.45, 'lp', 1500, 300, 0.7, { d: 0.05 }).metal(0.1, rr(1750, 1900), { t: 0.028, d: 0.02 }).drive(2.2).room(0.2, 0.45, 0.6)],
  scatter: [3, -3, () => S(0.75).click(1).thump(1.2, 230, 52, 0.022, { d: 0.09 }, 2.8).noise(1, 'lp', 5200, 380, 0.8, { d: 0.06 }).noise(0.5, 'bp', 1300, 500, 0.8, { t: 0.012, d: 0.07 }).drive(2.4).metal(0.16, 640, { t: 0.2, d: 0.03 }).noise(0.22, 'bp', 1800, 2600, 1.4, { t: 0.2, d: 0.03, a: 0.004 }).metal(0.2, 880, { t: 0.29, d: 0.03 }).room(0.28, 0.6)],
  rail: [2, -2, () => S(1.3).click(1.2).thump(1.3, 420, 44, 0.03, { d: 0.17 }, 3).fm(0.7, 3400, 190, 0.05, 1.41, 5, 0.09, { d: 0.12 }).noise(0.9, 'hp', 6500, 1500, 0.7, { d: 0.045 }).saw(0.35, 180, 60, 0.12, 3800, 300, { d: 0.22 }).drive(2.3).metal(0.12, 1240, { t: 0.02, d: 0.28 }, [1, 1.34, 2.76, 3.9]).room(0.38, 0.76, 1.3)],
  pulse: [4, -9, () => S(0.3).click(0.5).fm(0.9, rr(1500, 1620), 240, 0.028, 2.01, 2.6, 0.04, { d: 0.048 }).thump(0.8, 260, 90, 0.02, { d: 0.045 }, 2).noise(0.3, 'bp', 3800, 1200, 1.2, { d: 0.02 }).drive(1.7).room(0.2, 0.5, 0.7)],
  laser: [4, -13, () => S(0.2).click(0.6).saw(0.8, rr(2300, 2500), 420, 0.022, 9000, 1600, { d: 0.034 }, 0.02).fm(0.4, 1300, 340, 0.03, 3.02, 2, 0.03, { d: 0.035 }).thump(0.45, 220, 110, 0.015, { d: 0.022 }).drive(1.6).room(0.14, 0.4, 0.5)],
  // held beam: overlapping swells that run together into one hum
  beam: [2, -15, () => S(0.5).saw(0.7, 110, 110, 1, 2200, 1500, { d: 0.2, a: 0.07 }, 0.012).fm(0.45, 880, 880, 1, 2.01, 1.6, 0.3, { d: 0.18, a: 0.07 }).noise(0.25, 'bp', 3400, 2800, 1.6, { d: 0.18, a: 0.07 }).drive(1.6)],
  beamhot: [2, -11, () => S(0.5).saw(0.9, 165, 165, 1, 3800, 2600, { d: 0.2, a: 0.07 }, 0.016).fm(0.5, 1320, 1320, 1, 2.01, 2.4, 0.3, { d: 0.18, a: 0.07 }).noise(0.5, 'hp', 4200, 3600, 0.8, { d: 0.18, a: 0.07 }).thump(0.6, 82, 82, 1, { d: 0.2, a: 0.07 }, 2.4).drive(2.2)],
  arc: [4, -10, () => { const s = S(0.34); s.click(0.9); for (let i = 0; i < 5; i++) s.noise(rr(0.4, 1), 'bp', rr(2600, 5200), rr(1200, 2400), 1.6, { t: i * rr(0.012, 0.026), d: rr(0.006, 0.016) }); return s.saw(0.7, 118, 112, 0.1, 5200, 700, { d: 0.07 }, 0.03).thump(0.6, 190, 80, 0.02, { d: 0.04 }).drive(2.4).room(0.18, 0.5, 0.7); }],
  storm: [2, -3, () => { const s = S(1.3); s.click(1.2).thump(1.2, 200, 42, 0.04, { d: 0.2 }, 3).noise(1, 'lp', 7000, 260, 0.7, { d: 0.11 }); for (let i = 0; i < 11; i++) s.noise(rr(0.2, 0.7) * exp(-i * 0.13), 'bp', rr(2000, 6000), rr(700, 2000), 1.3, { t: 0.015 + i * rr(0.022, 0.05), d: rr(0.008, 0.026) }); return s.drive(2.2).noise(0.3, 'lp', 420, 90, 0.8, { t: 0.08, d: 0.3, a: 0.05 }).room(0.36, 0.76, 1.4); }],
  needle: [4, -13, () => S(0.22).click(0.7).fm(0.7, rr(3900, 4300), 1500, 0.014, 1.5, 1.4, 0.02, { d: 0.026 }).metal(0.3, rr(2300, 2500), { d: 0.04 }, [1, 1.41, 2.1]).thump(0.4, 380, 170, 0.01, { d: 0.016 }).room(0.26, 0.55, 0.6)],
  void: [2, -4, () => S(1).noise(0.35, 'bp', 400, 2400, 1.4, { d: 0.05, a: 0.045 }).click(0.9, 0.05).thump(1.3, 170, 34, 0.06, { t: 0.05, d: 0.19 }, 3).fm(0.6, 520, 58, 0.09, 0.51, 6, 0.16, { t: 0.05, d: 0.16 }).noise(0.6, 'lp', 2600, 160, 0.8, { t: 0.05, d: 0.08 }).drive(2.1).room(0.36, 0.72, 1.6)],
  starfire: [2, -4, () => S(1).click(0.6).thump(1.2, 150, 48, 0.05, { d: 0.17 }, 2.6).noise(0.9, 'lp', 1100, 2600, 0.8, { d: 0.14, a: 0.012 }).saw(0.4, 92, 60, 0.2, 1400, 260, { d: 0.22 }, 0.02).drive(1.9).noise(0.18, 'hp', 4200, 5200, 0.7, { t: 0.05, d: 0.16, a: 0.05 }).room(0.3, 0.68, 1.2)],
  cinder: [3, -6, () => S(0.6).click(1).fm(0.8, 2700, 260, 0.032, 1.99, 3.6, 0.05, { d: 0.07 }).thump(1, 270, 66, 0.025, { d: 0.08 }, 2.6).noise(0.6, 'bp', 4200, 900, 0.9, { d: 0.04 }).drive(2.1).noise(0.14, 'hp', 5200, 3200, 0.7, { t: 0.03, d: 0.09 }).room(0.26, 0.6)],
  missile: [3, -6, () => S(0.95).click(0.8).thump(1.1, 190, 60, 0.028, { d: 0.075 }, 2.4).noise(0.85, 'bp', 520, 2100, 0.8, { t: 0.02, d: 0.2, a: 0.03 }, 0.16).noise(0.4, 'lp', 600, 260, 0.8, { t: 0.02, d: 0.22, a: 0.02 }).drive(1.9).room(0.25, 0.6)],
  spore: [3, -7, () => S(0.6).thump(1.2, 330, 74, 0.035, { d: 0.09 }, 2).noise(0.6, 'lp', 900, 220, 2.4, { d: 0.07, a: 0.004 }).thump(0.5, 160, 420, 0.06, { t: 0.05, d: 0.04, a: 0.01 }).drive(1.7).room(0.2, 0.5, 0.8)],
  bone: [3, -6, () => { const s = S(0.42); for (let i = 0; i < 4; i++) s.click(rr(0.6, 1), i * 0.013).noise(0.8, 'bp', rr(1500, 2300), 700, 2.2, { t: i * 0.013, d: 0.014 }).metal(0.3, rr(520, 760), { t: i * 0.013, d: 0.016 }, [1, 2.32, 3.9]); return s.thump(1, 210, 70, 0.02, { d: 0.06 }, 2.4).drive(2.1).room(0.22, 0.5, 0.7); }],
  acid: [4, -12, () => S(0.28).noise(0.8, 'bp', rr(900, 1300), 2600, 3, { d: 0.035, a: 0.003 }).thump(0.8, rr(420, 520), 130, 0.022, { d: 0.036 }, 1.6).noise(0.3, 'hp', 4200, 3000, 0.8, { t: 0.02, d: 0.03, a: 0.01 }).drive(1.6).room(0.14, 0.4, 0.5)],
  mgun: [4, -11, () => S(0.16).click(0.9).thump(0.8, rr(400, 460), 140, 0.009, { d: 0.018 }, 2.4).noise(0.8, 'bp', 3200, 1100, 0.9, { d: 0.013 }).metal(0.08, rr(2100, 2400), { t: 0.02, d: 0.014 }).drive(2.1).room(0.16, 0.4, 0.5)],
  hcannon: [2, -1.5, () => S(1.3).click(1.2).thump(1.5, 230, 38, 0.035, { d: 0.19 }, 3.2).noise(1, 'lp', 4200, 220, 0.8, { d: 0.1 }).noise(0.4, 'bp', 900, 380, 0.9, { t: 0.02, d: 0.12 }).drive(2.5).metal(0.25, 380, { t: 0.34, d: 0.05 }).metal(0.22, 560, { t: 0.46, d: 0.04 }).room(0.34, 0.68, 1.2)],
  hlaser: [2, -5, () => S(0.8).click(0.8).saw(0.9, 1500, 230, 0.09, 8200, 1100, { d: 0.13 }, 0.018).fm(0.6, 2300, 420, 0.07, 1.5, 3, 0.1, { d: 0.11 }).thump(1, 240, 62, 0.03, { d: 0.09 }, 2.6).drive(2).noise(0.16, 'hp', 5200, 4200, 0.8, { t: 0.06, d: 0.12, a: 0.03 }).room(0.3, 0.64)],
  ppc: [2, -2.5, () => { const s = S(1.3); s.fm(0.35, 260, 1400, 0.03, 1.5, 3, 0.1, { d: 0.05, a: 0.035 }).click(1.1, 0.045).thump(1.4, 260, 40, 0.045, { t: 0.045, d: 0.2 }, 3).saw(0.8, 420, 70, 0.08, 6200, 420, { t: 0.045, d: 0.16 }, 0.03).noise(0.7, 'bp', 4200, 700, 0.8, { t: 0.045, d: 0.07 }); for (let i = 0; i < 8; i++) s.noise(rr(0.2, 0.5) * exp(-i * 0.16), 'bp', rr(2600, 5600), rr(900, 2200), 1.5, { t: 0.09 + i * rr(0.025, 0.05), d: rr(0.007, 0.018) }); return s.drive(2.3).room(0.36, 0.72, 1.3); }],
  flame: [3, -14, () => S(0.34).noise(1, 'bp', rr(420, 560), 900, 0.8, { d: 0.1, a: 0.04 }).noise(0.45, 'lp', 1700, 700, 0.8, { d: 0.09, a: 0.03 }).noise(0.2, 'hp', 3600, 3000, 0.8, { d: 0.06, a: 0.03 }).drive(1.8)],
  launch: [2, -2, () => S(1.9).click(1).thump(1.3, 170, 44, 0.05, { d: 0.16 }, 2.8).noise(1, 'bp', 360, 1700, 0.7, { t: 0.03, d: 0.5, a: 0.06 }, 0.35).noise(0.7, 'lp', 700, 200, 0.8, { t: 0.03, d: 0.55, a: 0.04 }).saw(0.3, 70, 130, 0.3, 700, 300, { t: 0.03, d: 0.4, a: 0.05 }, 0.03).drive(2.2).room(0.34, 0.7, 1.3)],
  claw: [4, -8, () => { const s = S(0.36); s.noise(0.7, 'bp', 700, rr(3000, 4200), 1.6, { d: 0.035, a: 0.03 }, 0.05); for (let i = 0; i < 3; i++) s.noise(0.7, 'bp', rr(2600, 3800), 1100, 1.8, { t: 0.05 + i * 0.016, d: 0.016 }); return s.thump(0.9, 210, 80, 0.018, { t: 0.055, d: 0.04 }, 2.2).drive(1.9).room(0.16, 0.45, 0.6); }],
  maul: [3, -3, () => S(0.9).noise(0.5, 'bp', 260, 1100, 1.2, { d: 0.05, a: 0.05 }, 0.07).click(1, 0.09).thump(1.5, 190, 40, 0.04, { t: 0.09, d: 0.15 }, 3.2).noise(0.9, 'lp', 2200, 240, 0.9, { t: 0.09, d: 0.07 }).metal(0.2, 310, { t: 0.09, d: 0.05 }, [1, 2.32, 3.9]).drive(2.3).room(0.26, 0.6)],
  // ---- things being hit and breaking
  hit: [4, -17, () => S(0.14).click(0.8).metal(0.7, rr(820, 1080), { d: 0.02 }).noise(0.6, 'bp', 2600, 1300, 1.2, { d: 0.011 }).thump(0.6, 280, 140, 0.012, { d: 0.02 }).drive(1.6)],
  hitflesh: [3, -16, () => S(0.16).thump(1, rr(240, 290), 88, 0.016, { d: 0.03 }, 2).noise(0.8, 'lp', 1900, 340, 1.4, { d: 0.022 }).drive(1.7)],
  hitstrong: [3, -12, () => S(0.3).click(1).fm(0.8, rr(620, 720), 240, 0.05, 2, 2.4, 0.04, { d: 0.07 }).thump(1, 210, 70, 0.03, { d: 0.05 }).noise(0.5, 'bp', 3200, 1200, 1, { d: 0.03 }).drive(1.8)],
  hitshield: [3, -17, () => S(0.24).fm(0.7, rr(1150, 1320), 760, 0.05, 1.5, 1.6, 0.05, { d: 0.05 }).metal(0.3, 1900, { d: 0.05 }, [1, 1.5, 2.02]).noise(0.3, 'hp', 5200, 3200, 0.8, { d: 0.012 })],
  shieldbreak: [2, -5, () => { const s = S(0.95); s.click(1).thump(0.8, 210, 60, 0.04, { d: 0.1 }, 2.2).noise(0.7, 'hp', 7000, 2600, 0.8, { d: 0.09 }); for (let i = 0; i < 9; i++) s.metal(rr(0.12, 0.26), rr(1700, 3600), { t: i * rr(0.012, 0.04), d: rr(0.04, 0.1) }, [1, 1.47]); return s.room(0.3, 0.66); }],
  hurt: [3, -7, () => S(0.5).click(0.9).metal(0.7, rr(210, 260), { d: 0.1 }, [1, 1.62, 2.41, 3.37, 4.6]).thump(1.2, 170, 52, 0.025, { d: 0.09 }, 2.8).noise(0.7, 'lp', 2600, 320, 0.8, { d: 0.05 }).drive(2.2).room(0.2, 0.5)],
  crumble: [3, -9, () => { const s = S(0.8); s.thump(0.7, 150, 58, 0.03, { d: 0.07 }, 2).noise(0.8, 'lp', 2200, 340, 0.8, { d: 0.08 }); for (let i = 0; i < 12; i++) s.noise(rr(0.2, 0.6) * exp(-i * 0.1), 'bp', rr(500, 1700), rr(300, 800), 1.8, { t: 0.03 + i * rr(0.018, 0.045), d: rr(0.006, 0.02) }); return s.drive(1.7).room(0.18, 0.5); }],
  boomS: [3, -6, () => S(0.75).click(0.9).thump(1.2, 190, 46, 0.035, { d: 0.12 }, 2.8).noise(1, 'lp', 3800, 200, 0.75, { d: 0.09 }).noise(0.35, 'bp', 900, 300, 0.9, { t: 0.04, d: 0.14 }).drive(2.4).room(0.26, 0.6)],
  boomM: [3, -2.5, () => { const s = S(1.35); s.click(1.1).thump(1.4, 170, 36, 0.05, { d: 0.22 }, 3).noise(1.1, 'lp', 4600, 130, 0.75, { d: 0.17 }).noise(0.5, 'lp', 700, 120, 0.9, { t: 0.05, d: 0.32, a: 0.03 }); for (let i = 0; i < 7; i++) s.noise(rr(0.12, 0.36), 'bp', rr(700, 2600), rr(400, 900), 1.6, { t: 0.09 + i * rr(0.03, 0.08), d: rr(0.008, 0.024) }); return s.drive(2.5).room(0.32, 0.7, 1.2); }],
  boomL: [2, 0, () => { const s = S(2.6); s.click(1.2).thump(1.6, 150, 28, 0.09, { d: 0.42 }, 3.2).thump(0.8, 110, 34, 0.07, { t: 0.13, d: 0.3 }, 2.6).noise(1.2, 'lp', 5200, 90, 0.75, { d: 0.32 }).noise(0.7, 'lp', 420, 70, 0.9, { t: 0.08, d: 0.75, a: 0.05 }); for (let i = 0; i < 16; i++) s.noise(rr(0.1, 0.4) * exp(-i * 0.05), 'bp', rr(500, 2600), rr(300, 800), 1.6, { t: 0.14 + i * rr(0.04, 0.09), d: rr(0.01, 0.035) }); return s.drive(2.6).room(0.4, 0.8, 1.7); }],
  // ---- enemy guns: thinner and darker than yours, so your own fire stays on top
  eshot: [4, -14, () => S(0.22).click(0.5).thump(0.8, rr(330, 390), 120, 0.014, { d: 0.028 }, 2).noise(0.7, 'bp', 1500, 520, 1, { d: 0.026 }).drive(1.8).room(0.2, 0.5, 0.8)],
  eplasma: [3, -12, () => S(0.42).fm(0.8, rr(620, 700), 130, 0.06, 1.01, 3, 0.09, { d: 0.085, a: 0.004 }).noise(0.4, 'bp', 1200, 400, 1.4, { d: 0.05 }).thump(0.5, 170, 70, 0.03, { d: 0.06 }).room(0.24, 0.55)],
  erail: [2, -7, () => S(0.9).click(1).thump(1, 320, 58, 0.03, { d: 0.11 }, 2.6).fm(0.6, 2100, 240, 0.05, 1.7, 4, 0.07, { d: 0.09 }).noise(0.6, 'bp', 3600, 700, 0.8, { d: 0.05 }).drive(2).room(0.34, 0.7, 1.3)],
  // ---- your mech
  // footfalls: dull weight through the ground. No click, no clank, nothing sharp
  stomp: [4, -21, () => S(0.5).thump(1, rr(128, 146), 66, 0.05, { d: 0.1, a: 0.012 }, 1.7).noise(0.3, 'lp', 380, 140, 0.7, { d: 0.09, a: 0.018 }).lp(420)],
  stompL: [4, -19, () => S(0.95).thump(1.1, rr(100, 114), 48, 0.07, { d: 0.17, a: 0.016 }, 1.8).noise(0.4, 'lp', 320, 90, 0.7, { d: 0.22, a: 0.03 }).lp(360)],
  step: [4, -25, () => S(0.4).thump(1, rr(112, 130), 58, 0.05, { d: 0.09, a: 0.012 }, 1.6).noise(0.25, 'lp', 340, 130, 0.7, { d: 0.08, a: 0.018 }).lp(380)],
  reload: [1, -12, () => { const s = S(0.8); for (const [t, f] of [[0, 520], [0.13, 700], [0.42, 460], [0.52, 330]]) s.click(0.7, t).metal(0.5, f, { t, d: 0.035 }).noise(0.4, 'bp', 1900, 1100, 1.4, { t, d: 0.02 }); return s.noise(0.2, 'bp', 900, 2300, 1.6, { t: 0.2, d: 0.08, a: 0.05 }).thump(0.8, 180, 80, 0.02, { t: 0.52, d: 0.05 }).drive(1.6).room(0.16, 0.45); }],
  overheat: [1, -7, () => { const s = S(1.4); for (let i = 0; i < 3; i++) s.saw(0.7, i & 1 ? 392 : 523, i & 1 ? 392 : 523, 1, 2600, 1500, { t: i * 0.17, d: 0.12, len: 0.15 }, 0.004); return s.noise(0.9, 'hp', 2400, 5200, 0.8, { t: 0.1, d: 0.34, a: 0.05 }).thump(0.8, 130, 50, 0.05, { d: 0.14 }).drive(1.5).room(0.2, 0.5); }],
  vent: [2, -12, () => S(0.95).noise(1, 'bp', 4600, 1500, 0.8, { d: 0.2, a: 0.02 }).noise(0.4, 'hp', 6000, 5000, 0.8, { d: 0.1 }).thump(0.4, 140, 70, 0.02, { d: 0.05 }).room(0.15, 0.5)],
  shield: [1, -9, () => S(0.9).fm(0.7, 210, 640, 0.14, 1.5, 2.2, 0.3, { d: 0.22, a: 0.02 }).fm(0.35, 420, 1290, 0.14, 2.01, 1.2, 0.3, { d: 0.24, a: 0.03 }).noise(0.25, 'bp', 1200, 4200, 1.4, { d: 0.15, a: 0.04 }).thump(0.8, 120, 60, 0.03, { d: 0.09 }).room(0.34, 0.68)],
  dash: [2, -8, () => S(0.62).thump(1, 210, 58, 0.025, { d: 0.08 }, 2.4).noise(1, 'bp', 480, 3600, 0.9, { d: 0.12, a: 0.018 }, 0.07).noise(0.5, 'lp', 900, 240, 0.8, { d: 0.12 }).drive(1.8).room(0.18, 0.5)],
  heal: [1, -13, () => { const s = S(1.2); [523, 659, 784, 1047].forEach((f, i) => s.fm(0.5, f, f, 1, 2, 0.8, 0.12, { t: i * 0.075, d: 0.17, a: 0.006 })); return s.room(0.4, 0.72); }],
  cloak: [1, -11, () => S(1.1).fm(0.7, 1050, 130, 0.22, 1.01, 3, 0.4, { d: 0.27, a: 0.01 }).noise(0.35, 'bp', 3200, 320, 2.2, { d: 0.25, a: 0.03 }).room(0.4, 0.74, 1.3)],
  ultimate: [1, -2, () => S(2.4).saw(0.8, 41, 118, 0.5, 300, 5200, { d: 0.8, a: 0.42, len: 0.72 }, 0.014).noise(0.6, 'bp', 240, 5200, 0.9, { d: 0.9, a: 0.55, len: 0.72 }, 0.7).click(1.2, 0.68).thump(1.7, 170, 30, 0.08, { t: 0.68, d: 0.4 }, 3.2).noise(1, 'lp', 4800, 140, 0.8, { t: 0.68, d: 0.24 }).metal(0.22, 220, { t: 0.68, d: 0.6 }).drive(2.1).room(0.4, 0.8, 1.6)],
  ready: [1, -11, () => S(0.9).metal(0.6, 392, { d: 0.22 }, [1, 1.5, 2, 3.01]).metal(0.5, 587, { t: 0.09, d: 0.26 }, [1, 2, 3.01]).thump(0.5, 160, 80, 0.02, { d: 0.05 }).room(0.35, 0.7)],
  lowhp: [1, -11, () => S(0.6).thump(1, 96, 48, 0.03, { d: 0.09 }, 2.8).thump(0.75, 88, 44, 0.03, { t: 0.2, d: 0.1 }, 2.8).saw(0.16, 330, 330, 1, 1500, 900, { d: 0.05, len: 0.1 }).room(0.15, 0.5)],
  death: [1, 0, () => { const s = S(3); s.click(1.2).thump(1.6, 140, 26, 0.12, { d: 0.55 }, 3.2).noise(1.2, 'lp', 4200, 80, 0.8, { d: 0.45 }).saw(0.6, 190, 24, 0.5, 2400, 120, { d: 0.7 }, 0.03); for (let i = 0; i < 8; i++) s.metal(rr(0.15, 0.3), rr(140, 420), { t: 0.2 + i * rr(0.08, 0.17), d: rr(0.05, 0.16) }); return s.drive(2.3).room(0.42, 0.82, 1.8); }],
  // ---- world and menus
  pickup: [3, -15, () => S(0.32).metal(0.6, rr(1080, 1240), { d: 0.05 }, [1, 1.52, 2.4, 3.3]).metal(0.5, rr(1500, 1680), { t: 0.045, d: 0.06 }, [1, 1.52, 2.4]).click(0.4).room(0.2, 0.5, 0.7)],
  loot: [1, -8, () => { const s = S(1.7); s.thump(0.9, 150, 60, 0.03, { d: 0.1 }, 2.2); [293.7, 440, 587.3, 740, 880].forEach((f, i) => s.pluck(0.5, f, 0.996, 0.6, { t: i * 0.075 }).metal(0.12, f * 2, { t: i * 0.075, d: 0.16 }, [1, 2.01])); return s.room(0.34, 0.72, 1.2); }],
  door: [1, -7, () => S(1.2).saw(0.7, 58, 42, 0.3, 700, 180, { d: 0.26, a: 0.02 }, 0.03).noise(0.8, 'lp', 900, 220, 1.2, { d: 0.24, a: 0.02 }).metal(0.3, 180, { d: 0.16 }).thump(1.2, 130, 42, 0.03, { t: 0.42, d: 0.13 }, 2.8).metal(0.35, 240, { t: 0.42, d: 0.12 }).drive(1.9).room(0.32, 0.7, 1.4)],
  extract: [1, -4, () => S(2.4).thump(0.9, 110, 40, 0.05, { d: 0.16 }, 2.6).noise(1, 'lp', 260, 3600, 0.8, { d: 1, a: 0.7 }, 0.8).saw(0.5, 48, 150, 0.8, 260, 2600, { d: 0.9, a: 0.6 }, 0.012).drive(1.8).room(0.35, 0.74, 1.5)],
  ui: [2, -19, () => S(0.1).click(0.8).metal(0.7, rr(1500, 1580), { d: 0.012 }, [1, 1.7, 2.6]).thump(0.5, 420, 240, 0.008, { d: 0.012 })],
  // ---- instruments (all tuned to A; the sequencer in music.js pitches them)
  m_low: [2, -6, () => S(1.5).thump(1.4, 128, 55, 0.035, { d: 0.26 }, 2).noise(0.5, 'lp', 1500, 180, 0.8, { d: 0.03 }).noise(0.12, 'bp', 320, 200, 1.5, { d: 0.14 }).room(0.34, 0.72, 1.5)],
  m_mid: [2, -9, () => S(0.9).thump(1.2, 235, 122, 0.022, { d: 0.12 }, 1.8).noise(0.5, 'bp', 1700, 600, 0.9, { d: 0.02 }).room(0.32, 0.68, 1.2)],
  m_frame: [2, -13, () => S(0.6).thump(1, 176, 98, 0.018, { d: 0.09 }, 1.5).noise(0.4, 'bp', 2600, 1300, 1, { d: 0.018 }).noise(0.14, 'hp', 6200, 5200, 0.8, { t: 0.01, d: 0.05 }).room(0.3, 0.66)],
  m_rim: [2, -17, () => S(0.35).click(0.7).noise(1, 'bp', 1950, 1500, 3, { d: 0.022 }).metal(0.3, 910, { d: 0.018 }).room(0.3, 0.62)],
  m_shake: [2, -23, () => S(0.16).noise(1, 'hp', 6800, 6000, 0.8, { d: 0.026, a: 0.012 })],
  m_anvil: [1, -13, () => S(1.4).click(0.8).metal(0.8, 415, { d: 0.26 }, [1, 1.59, 2.14, 2.83, 3.97, 5.2]).thump(0.5, 200, 90, 0.02, { d: 0.05 }).room(0.36, 0.76, 1.3)],
  m_bass: [1, -10, () => S(0.8).saw(1, 55, 55, 1, 1300, 170, { d: 0.19, a: 0.004 }, 0.006, 1.2).thump(0.7, 82, 55, 0.02, { d: 0.17 }, 1.8).drive(1.7)],
  m_str: [2, -15, () => S(0.5).saw(1, 220, 220, 1, 3600, 900, { d: 0.085, a: 0.008 }, 0.009, 1).noise(0.12, 'bp', 2700, 2200, 1.4, { d: 0.02 }).room(0.36, 0.7, 1.2)],
  m_oud: [2, -13, () => S(1.6).pluck(1, 220, 0.9935, 0.42).pluck(0.5, 220.9, 0.992, 0.3, { t: 0.004 }).noise(0.2, 'bp', 1600, 900, 1.2, { d: 0.008 }).room(0.34, 0.72, 1.3)],
  m_horn: [1, -8, () => S(2.2).saw(1, 108, 110, 0.05, 520, 1300, { d: 0.75, a: 0.05 }, 0.011, 1).saw(0.6, 164, 165, 0.05, 420, 1000, { d: 0.6, a: 0.06 }, 0.01, 1).thump(0.6, 120, 55, 0.03, { d: 0.2 }).drive(1.8).room(0.42, 0.78, 1.6)],
  m_reed: [1, -13, () => { const s = S(3.2); let p = 0, lo = 0, bd = 0; s.each({ a: 0.16, d: 1.7, len: 3 }, (t) => { const f = 220 * (1 - 0.035 * exp(-t / 0.07)) * (1 + 0.007 * sin(TAU * 5.1 * t) * min(1, t / 0.8)); p += TAU * f / SR; const x = tanh(1.9 * sin(p) + 0.6 * sin(2 * p)) + 0.05 * nz(), g = 2 * sin(Math.PI * 1150 / SR); lo += g * bd; bd += g * (x - lo - bd * 0.7); return lo * 0.8 + bd * 0.3; }); return s.room(0.5, 0.8, 1.8); }],
  m_drone: [1, -14, () => { const s = S(9); for (const [f, v] of [[55, 1], [82.5, 0.45], [110, 0.4], [164.8, 0.16]]) for (const d of [-1, 1]) { const w = TAU * round(f * 8 + d) / 8 / SR, l = TAU * (d > 0 ? 0.125 : 0.25) / SR; for (let i = 0; i < s.n; i++) { const m = 0.6 + 0.4 * sin(l * i + f), x = w * i; s.b[i] += v * 0.3 * (sin(x) + m * 0.5 * sin(2 * x) + m * m * 0.4 * sin(3 * x) + m * m * 0.25 * sin(5 * x)); } } return s.noise(0.25, 'bp', 260, 260, 2, { a: 0.01, d: 90, len: 9 }).loop(1); }],
  m_choir: [1, -14, () => { const s = S(9); const F = [[600, 1, 9], [1040, 0.45, 11], [2400, 0.16, 12]]; const x = new Float32Array(s.n); for (const f of [110, 164.8, 220, 329.6]) for (let j = 0; j < 3; j++) { const w = round(f * (1 + (j - 1) * 0.006) * 8) / 8 / SR; let p = rnd(); for (let i = 0; i < s.n; i++) { p += w * (1 + 0.004 * sin(TAU * 0.625 * i / SR * (j + 1) + j)); if (p >= 1) p -= 1; x[i] += (2 * p - 1) * 0.12; } } for (const [f, v, q] of F) { let lo = 0, bd = 0; const g = 2 * sin(Math.PI * f / SR); for (let i = 0; i < s.n; i++) { lo += g * bd; bd += g * (x[i] - lo - bd / q * 2.2); s.b[i] += bd * v; } } return s.lp(3200).room(0.4, 0.8, 1.7).loop(1); }],
};
// how hard each one bites: [lift, seconds]
const SNAP = { mgun: [1.8, 0.007], hcannon: [2, 0.035], hlaser: [1.6, 0.02], claw: [0.6, 0.06], autocannon: [2, 0.009], scatter: [2, 0.02], rail: [1.8, 0.03], pulse: [1.4, 0.012], laser: [1.4, 0.008], arc: [1.2, 0.012], storm: [2, 0.03], needle: [1, 0.006], starfire: [1.2, 0.04], cinder: [1.8, 0.018], missile: [1.6, 0.025], spore: [1.4, 0.02], bone: [0.8, 0.03], acid: [1.2, 0.01],
  hurt: [1.8, 0.02], boomS: [2, 0.028], boomM: [2, 0.045], boomL: [1.8, 0.08], crumble: [1, 0.03], eshot: [1.2, 0.01], erail: [1.6, 0.02], dash: [1, 0.03], death: [1.6, 0.08], shieldbreak: [1, 0.02], m_low: [0.9, 0.03], m_mid: [0.9, 0.02], m_frame: [0.8, 0.015] };
const LOOPS = new Set(['m_drone', 'm_choir']);

// loudness: the loudest 60 ms, measured above the deep bass that phone speakers cannot play
export function loud(b) { const N = round(0.06 * SR), a = exp(-TAU * 170 / SR); let x0 = 0, y = 0, sum = 0, best = 0; const q = new Float32Array(b.length); for (let i = 0; i < b.length; i++) { y = a * (y + b[i] - x0); x0 = b[i]; q[i] = y * y; sum += q[i]; if (i >= N) sum -= q[i - N]; if (sum > best) best = sum; } return Math.sqrt(best / min(N, b.length)); }
export function render(name, v) {
  const [, db, fn] = SOUNDS[name]; seed = 7919 * (v + 1); for (let i = 0; i < name.length; i++) seed = (seed * 31 + name.charCodeAt(i)) >>> 0;
  lean = name.startsWith('m_') ? 1 : 0.72;
  const s = fn(v).hp(name.startsWith('m_') ? 28 : 38); if (SNAP[name]) s.snap(...SNAP[name]); if (!LOOPS.has(name)) s.fade(min(0.12, s.n / SR * 0.3));
  for (let i = 0; i < s.n; i++) if (!Number.isFinite(s.b[i])) s.b[i] = 0;   // one bad sample would silence the whole mixer for good
  const b = s.b, g = 0.34 * pow(10, db / 20) / (loud(b) || 1); let pk = 0; for (let i = 0; i < b.length; i++) pk = max(pk, abs(b[i] *= g));
  if (pk > 0.98) for (let i = 0; i < b.length; i++) { const x = b[i], u = abs(x); if (u > 0.7) b[i] = (x < 0 ? -1 : 1) * (0.7 + 0.28 * tanh((u - 0.7) / 0.28)); }   // round off peaks: density instead of clipping
  return b;
}
