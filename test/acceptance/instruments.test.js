'use strict';
// Proves the measuring instruments on signals whose answer is known, so a later green check is not vacuous.
const test = require('node:test');
const assert = require('node:assert');
const A = require('../../tools/lib/analysis.js');

const FS = 48000;
// Pulses at the given crank angles (deg, 0..720), repeated, at `rpm`. Each pulse is a short decaying burst.
function pulses(rpm, angles, seconds = 2) {
  const x = new Float64Array(Math.round(seconds * FS)), cycle = 120 / rpm * FS;
  for (let c = 0; c * cycle < x.length; c++) for (const a of angles) {
    const start = c * cycle + a / 720 * cycle, i0 = Math.ceil(start);
    for (let i = i0; i < Math.min(x.length, i0 + 400); i++) x[i] += Math.exp(-(i - start) / 60);
  }
  return x;
}

test('order spectrum finds a sine at its order', () => {
  const rpm = 3000, x = new Float64Array(2 * FS);
  for (let i = 0; i < x.length; i++) x[i] = Math.sin(2 * Math.PI * 150 * i / FS); // 150 Hz = order 3 at 3000 rpm
  const o = A.orderSpectrum(x, FS, rpm), top = o.reduce((a, b) => (b.power > a.power ? b : a));
  assert.strictEqual(top.order, 3);
});

test('even firing: nothing between the firing lines', () => {
  const o = A.orderSpectrum(pulses(3000, [0, 180, 360, 540]), FS, 3000);
  assert.ok(A.offFiringRatioDb(o, 2) < -30, `got ${A.offFiringRatioDb(o, 2).toFixed(1)} dB`);
});

test('one bank of a cross-plane V8 (90-180-270-180): strong lines between the firing lines', () => {
  const o = A.orderSpectrum(pulses(3000, [0, 90, 270, 540]), FS, 3000);
  assert.ok(A.offFiringRatioDb(o, 4) > -3, `got ${A.offFiringRatioDb(o, 4).toFixed(1)} dB`);
});

test('two flat-4 banks merged with a delay on one: half orders appear', () => {
  const even = A.offFiringRatioDb(A.orderSpectrum(pulses(3000, [0, 180, 360, 540]), FS, 3000), 2);
  const late = A.offFiringRatioDb(A.orderSpectrum(pulses(3000, [0, 180, 360 + 30, 540 + 30]), FS, 3000), 2);
  assert.ok(late > even + 15, `even ${even.toFixed(1)} dB, delayed ${late.toFixed(1)} dB`);
});

test('stats reports level, DC and non-finite samples', () => {
  const x = new Float64Array(1000).fill(0.5); x[10] = NaN;
  const s = A.stats(x);
  assert.strictEqual(s.nonFinite, 1);
  assert.ok(Math.abs(s.dc - 0.5) < 1e-9 && Math.abs(s.rms - 0.5) < 1e-9 && s.peak === 0.5);
});

test('band share and centroid move with the content', () => {
  const lo = new Float64Array(FS), hi = new Float64Array(FS);
  for (let i = 0; i < FS; i++) { lo[i] = Math.sin(2 * Math.PI * 100 * i / FS); hi[i] = Math.sin(2 * Math.PI * 4000 * i / FS); }
  assert.ok(A.bandShareDb(hi, FS, 2000, 8000) > A.bandShareDb(lo, FS, 2000, 8000) + 40);
  assert.ok(A.centroidHz(hi, FS) > 10 * A.centroidHz(lo, FS));
});

test('quasi-static driveline check: two hand-entered cars land near their published times', () => {
  const Q = require('../../tools/lib/quasistatic.js');
  const camry = { idle: 650, redline: 6800, displacement_cc: 2487, vehicle: { mass_kg: 1590, drive: 'fwd', weightFront: 0.6, wheelbase_m: 2.825, cgHeight_m: 0.56,
    gearbox: { type: 'auto', ratios: [5.25, 3.029, 1.95, 1.457, 1.221, 1, 0.809, 0.673], final: 2.802 }, tire: '235/45R18', grip: 'street', cd: 0.28, frontalArea_m2: 2.26, limiter_kmh: null } };
  const flat = (a, b, c, d, red) => [{ rpm: 1000, torque_Nm: a }, { rpm: 2000, torque_Nm: b }, { rpm: 5000, torque_Nm: c }, { rpm: red, torque_Nm: d }];
  const c1 = flat(190, 225, 252, 212, 6800), r1 = Q.launch(camry, c1);
  assert.ok(r1.t100 > 7.5 && r1.t100 < 9.5, `family saloon: ${r1.t100.toFixed(2)} s (published about 8.3)`);
  assert.ok(Q.topSpeed(camry, c1) > 215 && Q.topSpeed(camry, c1) < 260, `ungoverned top speed ${Q.topSpeed(camry, c1).toFixed(0)} km/h`);
  const v8 = { idle: 650, redline: 7200, displacement_cc: 6208, vehicle: { mass_kg: 1730, drive: 'rwd', weightFront: 0.54, wheelbase_m: 2.765, cgHeight_m: 0.52,
    gearbox: { type: 'auto', ratios: [4.38, 2.86, 1.92, 1.37, 1, 0.82, 0.73], final: 2.82 }, tire: '255/35R19', grip: 'sport', cd: 0.33, frontalArea_m2: 2.2, limiter_kmh: 280 } };
  const c2 = flat(430, 520, 610, 480, 7200), r2 = Q.launch(v8, c2);
  assert.ok(r2.t100 > 3.9 && r2.t100 < 4.9, `507 hp rear-drive saloon: ${r2.t100.toFixed(2)} s (published 4.2)`);
  assert.strictEqual(Q.topSpeed(v8, c2), 280, 'governed top speed');
  assert.ok(Q.launch({ ...v8, vehicle: { ...v8.vehicle, grip: 'street' } }, c2).t100 > r2.t100 * 1.1, 'less grip, slower start');
  assert.throws(() => Q.tireRadius('big'), /unreadable tire/);
});

test('tonal measure: an engine-like harmonic series is far above noise, hiss is at 0 dB', () => {
  const A = require('../../tools/lib/analysis.js'), fs = 48000, n = fs * 2, rpm = 3000, f1 = rpm / 60;
  const tone = new Float32Array(n), hiss = new Float32Array(n), both = new Float32Array(n);
  let s = 3; const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2147483648 - 1; };
  for (let i = 0; i < n; i++) { let v = 0; for (let h = 1; h <= 12; h++) v += Math.sin(2 * Math.PI * 2 * h * f1 * i / fs) / h; tone[i] = 0.2 * v; hiss[i] = 0.2 * rnd(); both[i] = tone[i] + hiss[i]; }
  assert.ok(A.tonalDb(tone, fs, rpm) > 30, `harmonics: ${A.tonalDb(tone, fs, rpm).toFixed(1)} dB`);
  assert.ok(Math.abs(A.tonalDb(hiss, fs, rpm)) < 2, `hiss: ${A.tonalDb(hiss, fs, rpm).toFixed(1)} dB`);
  assert.ok(A.tonalDb(both, fs, rpm) > 8 && A.tonalDb(both, fs, rpm) < 30, `mix: ${A.tonalDb(both, fs, rpm).toFixed(1)} dB`);
  assert.ok(A.bandShareDb(hiss, fs, 10000, 23000, 30, 23900) > -4 && A.bandShareDb(tone, fs, 10000, 23000, 30, 23900) < -60, 'white hiss sits in the top band, the harmonics do not');
  assert.strictEqual(A.clipShare(Float32Array.from([0, 1, -1, 0.5])), 0.5);
  // An idle whose speed wanders by ±3 %: still pitched on its low orders.
  const idle = new Float32Array(fs * 4); let ph = 0;
  for (let i = 0; i < idle.length; i++) { ph += 2 * Math.PI * (700 / 60) * (1 + 0.03 * Math.sin(2 * Math.PI * 0.7 * i / fs)) / fs; idle[i] = 0.2 * (Math.sin(2 * ph) + 0.5 * Math.sin(4 * ph)) + 0.02 * rnd(); }
  assert.ok(A.tonalDb(idle, fs, 700, { maxOrder: 4 }) > 6, `wandering idle: ${A.tonalDb(idle, fs, 700, { maxOrder: 4 }).toFixed(1)} dB`);
  assert.ok(Math.abs(A.tonalDb(hiss, fs, 700, { maxOrder: 4 })) < 3, `hiss at idle orders: ${A.tonalDb(hiss, fs, 700, { maxOrder: 4 }).toFixed(1)} dB`);
});

