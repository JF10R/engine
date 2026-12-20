'use strict';
// Kernel integration tests: config validation, determinism, worklet-style loading, block size, reconfigure.
const test = require('node:test');
const assert = require('node:assert');
const vm = require('node:vm');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const F = require('./fixtures.js');

function render(sim, secs, blk = 128, fs = 48000) {
  const n = Math.round(secs * fs / blk) * blk, L = new Float32Array(n), R = new Float32Array(n);
  const bl = new Float32Array(blk), br = new Float32Array(blk);
  for (let o = 0; o < n; o += blk) { sim.process(bl, br); L.set(bl, o); R.set(br, o); }
  return { L, R };
}
function make(spec, tune = {}, opts = {}, ctl = {}) {
  const sim = ES.createSim(ES.buildConfig(spec, tune, LAYOUTS), { sampleRate: 48000, seed: 3, ...opts });
  sim.setControls({ dynamics: 0, ...ctl });
  return sim;
}
const finite = a => a.every(x => Number.isFinite(x));
const maxStep = a => { let m = 0; for (let i = 1; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - a[i - 1])); return m; };

test('buildConfig rejects bad input with a clear Error', () => {
  assert.throws(() => ES.buildConfig({ ...F.I4, layoutKey: 'v8-cross' }, {}, LAYOUTS), /cylinder/i);
  assert.throws(() => ES.buildConfig({ ...F.I4, layoutKey: 'nope' }, {}, LAYOUTS), Error);
  assert.throws(() => ES.buildConfig(F.I4, { bore: 500 }, LAYOUTS), /bore/i);
  assert.throws(() => ES.buildConfig(F.I4, { exhaust: { variant: 'loud' } }, LAYOUTS), Error);
});

test('cfg survives a JSON round trip; same seed gives the same samples', () => {
  const cfg = ES.buildConfig(F.I4, {}, LAYOUTS);
  const a = ES.createSim(cfg, { sampleRate: 48000, seed: 9 }), b = ES.createSim(JSON.parse(JSON.stringify(cfg)), { sampleRate: 48000, seed: 9 });
  const c = ES.createSim(cfg, { sampleRate: 48000, seed: 10 });
  const ra = render(a, 0.5), rb = render(b, 0.5), rc = render(c, 0.5);
  assert.deepStrictEqual(ra.L, rb.L);
  assert.notDeepStrictEqual(ra.L, rc.L);
});

test('worklet-style load (part sources via toString, as host.js builds them) gives the same samples', () => {
  const names = ES.ES_PARTS.map(f => f.name);
  const src = ES.ES_PARTS.map(String).join('\n') + '\nvar ES_PARTS=[' + names.join(',') + '];\n' +
    'function esLoad() { var ES = {}; for (var i = 0; i < ES_PARTS.length; i++) ES_PARTS[i](ES); return ES; }\nvar ES_W = esLoad();';
  const ctx = vm.createContext({ Float64Array, Float32Array, Int32Array, Uint32Array, Math, JSON, Object, Array, Error, isFinite, Number });
  vm.runInContext(src, ctx);
  const cfg = ES.buildConfig(F.V8, {}, LAYOUTS);
  const w = ctx.ES_W.createSim(JSON.parse(JSON.stringify(cfg)), { sampleRate: 48000, seed: 4 }), n = ES.createSim(cfg, { sampleRate: 48000, seed: 4 });
  w.setControls({ pedal: 0.4 }); n.setControls({ pedal: 0.4 });
  assert.deepStrictEqual(Array.from(render(w, 0.3).L), Array.from(render(n, 0.3).L));
});

test('128-sample and 4096-sample blocks give identical output', () => {
  const a = make(F.I4, {}, {}, { pedal: 0.3 }), b = make(F.I4, {}, {}, { pedal: 0.3 });
  assert.deepStrictEqual(render(a, 0.512, 128).L, render(b, 0.512, 4096).L);
});

test('44.1 kHz: idle, full throttle, engine off stay finite and bounded', () => {
  const sim = ES.createSim(ES.buildConfig(F.F4, {}, LAYOUTS), { sampleRate: 44100, seed: 1 });
  for (const ctl of [{ pedal: 0 }, { pedal: 1 }, { pedal: 0, engineOn: false }]) {
    sim.setControls(ctl);
    const r = render(sim, 1, 128, 44100);
    assert.ok(finite(r.L) && finite(r.R) && r.L.every(x => Math.abs(x) <= 1), JSON.stringify(ctl));
  }
  render(sim, 2, 128, 44100);
  assert.ok(sim.telemetry().rpm < 50, `engine stops: ${sim.telemetry().rpm.toFixed(0)} rpm`);
});

test('idle holds, telemetry object is reused', () => {
  const sim = make(F.I4);
  render(sim, 4);
  const t = sim.telemetry(); let lo = 1e9, hi = 0;
  for (let i = 0; i < 20; i++) { render(sim, 0.1); lo = Math.min(lo, t.rpm); hi = Math.max(hi, t.rpm); }
  assert.strictEqual(sim.telemetry(), t);
  assert.ok(lo > 600 && hi < 950 && t.running, `idle ${lo.toFixed(0)}-${hi.toFixed(0)} rpm`);
});

test('light-crank individual-throttle idle holds, survives tip-in and returns after a blip', () => {
  const bike = Object.assign({}, F.I4, {
    id: 'k-bike', layoutKey: 'i4-cross', bore: 79, stroke: 50.9, compression: 13, displacement_cc: 998, vvt: false,
    throttles: 'individual', idle: 1300, redline: 13750, position: 'mid', inertia_kgm2: 0.025,
    exhaust: { layout: 'single', headers: 'equal', crossover: 'none' },
    rated: { power_kW: 148, power_rpm: 13500, torque_Nm: 112, torque_rpm: 11500 }
  });
  const sim = make(bike);
  render(sim, 5);
  let sum = 0; const t = sim.telemetry();
  for (let i = 0; i < 20; i++) { render(sim, 0.1); sim.telemetry(); assert.ok(t.running); sum += t.rpm; }
  assert.ok(Math.abs(sum / 20 / bike.idle - 1) < 0.05, `idle mean ${(sum / 20).toFixed(0)} for ${bike.idle}`);
  sim.setControls({ pedal: 1 }); render(sim, 0.5); sim.telemetry();
  assert.ok(t.running && t.rpm > 4000, `tip-in: running=${t.running}, rpm=${t.rpm.toFixed(0)}`);
  sim.setControls({ pedal: 0 }); render(sim, 4.5);
  let sum2 = 0;
  for (let i = 0; i < 15; i++) { render(sim, 0.1); sim.telemetry(); assert.ok(t.running); sum2 += t.rpm; }
  assert.ok(Math.abs(sum2 / 15 / bike.idle - 1) < 0.05, `post-blip mean ${(sum2 / 15).toFixed(0)} for ${bike.idle}`);
});

test('reconfigure keeps speed and has no click (identical and changed configs)', () => {
  const straight = { exhaust: { variant: 'straight' } };
  for (const [from, tune] of [[{}, {}], [{}, { exhaust: { crossover: 'x' } }], [{}, straight], [straight, {}]]) {
    const sim = make(F.V8, from, { rpm: 3500 }, { loadMode: 'hold', holdRpm: 3500, pedal: 0.8, volume: 1 });
    render(sim, 1.2);
    const before = maxStep(render(sim, 0.2).L);
    sim.reconfigure(ES.buildConfig(F.V8, tune, LAYOUTS));
    const swap = maxStep(render(sim, 0.25).L), after = maxStep(render(sim, 0.2).L);
    assert.ok(swap <= 2 * Math.max(before, after), `${JSON.stringify(tune)}: swap ${swap.toFixed(4)}, steady ${before.toFixed(4)}/${after.toFixed(4)}`);
    assert.ok(Math.abs(sim.telemetry().rpm - 3500) < 150, `rpm ${sim.telemetry().rpm.toFixed(0)}`);
  }
});

test('C63 governed at 280 km/h: VVT latch prevents skipped firings, level bursts, and torque dips', () => {
  const B = require('../../tools/lib/bench.js');
  const spec = B.specById('mercedes-c63-amg-edition-507');
  const b = B.open(spec, {}, { seed: 1, controls: { loadMode: 'drive', pedal: 1, shiftMode: 'auto', mic: 'rear', room: 'open' } });
  b.run(28, { pedal: 1 });
  const r = b.run(6, { pedal: 1 });
  const win = 512, dbs = [];
  for (let i = 0; i < r.trace.length; i++) {
    let e = 0;
    for (let k = 0; k < win && i * win + k < r.L.length; k++) {
      const m = 0.5 * (r.L[i * win + k] + r.R[i * win + k]);
      e += m * m;
    }
    dbs.push(10 * Math.log10(Math.max(e / win, 1e-12)));
  }
  const medDb = [...dbs].sort((a, b2) => a - b2)[Math.floor(dbs.length / 2)];
  const maxBurst = Math.max(...dbs) - medDb;
  let maxTqDrop = 0;
  for (let i = 1; i < r.trace.length; i++) {
    const drop = r.trace[i - 1].torque_Nm - r.trace[i].torque_Nm;
    if (drop > maxTqDrop) maxTqDrop = drop;
  }
  // Basis (seed 1): with the IVC latch 2.40 dB and 9.2 N.m; without it (main 457109a) 15.79 dB and 145.7 N.m.
  // 3.5 dB stays under gate 8o's own 4 dB burst limit; 25 N.m is an estimate between the two torque figures.
  assert.ok(maxBurst <= 3.5, `governed 280 km/h burst ${maxBurst.toFixed(2)} dB above median (${medDb.toFixed(2)} dBFS)`);
  assert.ok(maxTqDrop <= 25, `governed 280 km/h step torque drop ${maxTqDrop.toFixed(1)} N.m`);
});

test('VVT IVC latch: rising MAP across the VVT band never skips combustion', () => {
  // #5: when MAP rises through 45..85 kPa, VVT shifts ivcE downward; a naive phOld < ivcE && ph >= ivcE
  // crossing check skipped decide() for a cylinder, causing a single-cycle misfire and ~14 dB exhaust spike.
  const cfg = ES.buildConfig(F.I4, {}, LAYOUTS);
  const bl = new Float32Array(512), br = new Float32Array(512);
  let worst = 0;
  for (let d = 0; d < 12; d++) {
    const sim = ES.createSim(cfg, { sampleRate: 48000, seed: 1, rpm: 3500 });
    sim.setControls({ dynamics: 0, mic: 'rear', loadMode: 'hold', holdRpm: 3500, pedal: 0.15 });
    for (let k = 0; k < 30; k++) sim.process(bl, br);
    if (d) { const pad = new Float32Array(d * 64); sim.process(pad, pad); }
    sim.setControls({ pedal: 0.45 });
    const lev = [];
    for (let k = 0; k < 25; k++) {
      sim.process(bl, br);
      let e = 0; for (let i = 0; i < 512; i++) { const m = 0.5 * (bl[i] + br[i]); e += m * m; }
      lev.push(10 * Math.log10(Math.max(e / 512, 1e-24)));
    }
    for (let i = 4; i < lev.length - 4; i++) {
      const w = lev.slice(i - 4, i + 5).sort((a, b) => a - b);
      worst = Math.max(worst, lev[i] - w[4]);
    }
  }
  assert.ok(worst < 6, `single-cycle misfire spike during VVT MAP ramp: +${worst.toFixed(1)} dB`);
});

test('VVT IVC latch: one combustion decision per cylinder per cycle while the manifold sweeps the VVT band', () => {
  // decide() runs where the latch goes 0 -> 1 (src/core/sim.js), so the latch's rising edges count the decisions.
  // Basis (seed 1): 697 whole cycles, each with one edge; with the edge test of before #29, one cycle has none.
  const cfg = ES.buildConfig(F.I4, {}, LAYOUTS);
  const blk = 32, bl = new Float32Array(blk), br = new Float32Array(blk);
  const sim = ES.createSim(cfg, { sampleRate: 48000, seed: 1, rpm: 3500 });
  sim.setControls({ dynamics: 0, mic: 'rear', loadMode: 'hold', holdRpm: 3500, pedal: 0.12 });
  for (let k = 0; k < 480; k++) sim.process(bl, br);
  const S = sim._state(), n = S.cIvc.length;
  const ph = Array.from(S.cPhi).slice(0, n), lat = Array.from(S.cIvc), edges = new Array(n).fill(0), open = new Array(n).fill(false);
  let cycles = 0, mapLo = Infinity, mapHi = -Infinity, crossings = 0, was = S.mapF, up = false;
  const bad = [];
  for (let k = 0; k < 9000; k++) {   // 6 s; the pedal toggles every 120 ms
    if (k % 180 === 0) { up = !up; sim.setControls({ pedal: up ? 0.6 : 0.12 }); }
    sim.process(bl, br);
    mapLo = Math.min(mapLo, S.mapF); mapHi = Math.max(mapHi, S.mapF);
    if ((was < 65) !== (S.mapF < 65)) crossings++;
    was = S.mapF;
    for (let i = 0; i < n; i++) {
      if (S.cPhi[i] < ph[i]) {   // cycle wrap: judge the cycle that just ended
        if (open[i]) { cycles++; if (edges[i] !== 1) bad.push(`cylinder ${i + 1}: ${edges[i]} decision(s) in the cycle ending at ${(k * blk / 48000).toFixed(3)} s`); }
        open[i] = true; edges[i] = 0;
      }
      if (S.cIvc[i] && !lat[i]) edges[i]++;
      ph[i] = S.cPhi[i]; lat[i] = S.cIvc[i];
    }
  }
  assert.ok(mapLo < 45 && mapHi > 85 && crossings >= 40, `the manifold must sweep the VVT band: ${mapLo.toFixed(1)} to ${mapHi.toFixed(1)} kPa, ${crossings} crossings of 65 kPa`);
  assert.ok(cycles > 600, `${cycles} whole cycles judged`);
  assert.deepStrictEqual(bad, []);
});
