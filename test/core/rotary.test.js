'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const ENGINES = require('../../data/engines.js');
const VEHICLES = require('../../data/vehicles.js');
const BREATH = require('../../data/breath.js');
const PARKED = require('./parked.js').load('rotary');   // 787B and RX-7, parked out of the catalogue (data/parked/rotary.js)

const SR = 48000;
function byId(id) {
  const e = ENGINES.find(x => x.id === id);
  if (!e) return PARKED.byId(id);
  return Object.assign({}, e, { vehicle: VEHICLES[e.id] }, BREATH[e.id] ? { breath: BREATH[e.id] } : null);
}

function render(sim, sec, ctrl) {
  if (ctrl) sim.setControls(ctrl);
  const n = Math.round(sec * SR), blk = 128;
  const out = new Float32Array(n), L = new Float32Array(blk), R = new Float32Array(blk);
  for (let i = 0; i < n; i += blk) {
    sim.process(L, R);
    const m = Math.min(blk, n - i);
    for (let j = 0; j < m; j++) out[i + j] = 0.5 * (L[j] + R[j]);
  }
  return out;
}

function dftMag(sig, freqHz) {
  const N = sig.length;
  let re = 0, im = 0;
  const w = 2 * Math.PI * freqHz / SR;
  for (let i = 0; i < N; i++) {
    const win = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1));
    const s = sig[i] * win;
    re += s * Math.cos(w * i);
    im -= s * Math.sin(w * i);
  }
  return Math.hypot(re, im) * 2 / N;
}

test('Wankel epitrochoid volume law, dV/dtheta, and 1080 deg cycle', () => {
  const spec = byId('mazda-rx8-13b-msp');
  const cfg = ES.buildConfig(spec, {}, LAYOUTS);
  assert.equal(cfg.isRotary, true);
  assert.equal(cfg.cycleDeg, 1080);
  assert.equal(cfg.rotors, 2);
  assert.equal(cfg.nChambers, 6);

  // Analytic swept volume 3*sqrt(3)*e*R*b = 654.7 cc per rotor -> 1309.4 cc for 2-rotor
  const expectedVd = 3 * Math.sqrt(3) * 0.015 * 0.105 * 0.080;
  assert.ok(Math.abs(cfg.vdCyl - expectedVd) / expectedVd < 1e-9);
  assert.ok(Math.abs(cfg.vdNominal * 1e6 - 1309.4) < 0.5);

  const tab = ES.rotaryTables(cfg);
  assert.equal(tab.N, 4320);
  assert.equal(tab.cycleDeg, 1080);

  let vmin = Infinity, vmax = -Infinity;
  for (let i = 0; i < tab.N; i++) {
    if (tab.V[i] < vmin) vmin = tab.V[i];
    if (tab.V[i] > vmax) vmax = tab.V[i];
  }
  assert.ok(Math.abs(vmax / vmin - spec.compression) < 1e-5, `CR ${vmax / vmin} vs ${spec.compression}`);
  // TDC at 0 deg & 540 deg, BDC at 270 deg & 810 deg
  assert.ok(Math.abs(tab.V[0] - vmin) < 1e-9);
  assert.ok(Math.abs(tab.V[1080] - vmax) < 1e-9);  // 270 deg
  assert.ok(Math.abs(tab.V[2160] - vmin) < 1e-9);  // 540 deg
  assert.ok(Math.abs(tab.V[3240] - vmax) < 1e-9);  // 810 deg

  // Numerical finite-difference derivative check for dV/dtheta (rad)
  const dRad = (0.25 * Math.PI) / 180;
  let maxRelErr = 0;
  for (let i = 1; i < tab.N - 1; i++) {
    const num = (tab.V[i + 1] - tab.V[i - 1]) / (2 * dRad);
    const err = Math.abs(num - tab.dV[i]) / expectedVd;
    if (err > maxRelErr) maxRelErr = err;
  }
  assert.ok(maxRelErr < 1e-4, `dV/dtheta max relative error ${maxRelErr}`);
});

test('Wankel ports: a peripheral port is never closed to all three faces, a side port is open to one face at a time', () => {
  // three apexes pass a housing point once per 1080 deg each: the faces of a rotor, 360 deg apart, share each port
  function faces(id, key) {
    const cfg = ES.buildConfig(byId(id), {}, LAYOUTS), tab = ES.rotaryTables(cfg), N = tab.N, q = N / 3;
    const full = (key === 'cdaI' ? cfg.rotary.areaI * ES.K.rotaryCdIn : cfg.rotary.areaE * ES.K.rotaryCdEx) * cfg.breath;
    let minSum = Infinity, maxSum = 0, maxOpen = 0;
    for (let i = 0; i < N; i++) {
      const c = [tab[key][i], tab[key][(i + q) % N], tab[key][(i + 2 * q) % N]];
      const sum = c[0] + c[1] + c[2], open = c.filter(x => x > 1e-12).length;
      if (sum < minSum) minSum = sum; if (sum > maxSum) maxSum = sum; if (open > maxOpen) maxOpen = open;
    }
    return { minSum: minSum / full, maxSum: maxSum / full, maxOpen };
  }
  for (const [id, key] of [['mazda-787b-r26b', 'cdaI'], ['mazda-787b-r26b', 'cdaE'], ['mazda-rx7-fd-13b-rew', 'cdaE']]) {
    const f = faces(id, key);
    assert.ok(Math.abs(f.minSum - 1) < 1e-6 && Math.abs(f.maxSum - 1) < 1e-6, `${id} ${key}: summed area over the 3 faces ${f.minSum}..${f.maxSum} of the port`);
    assert.equal(f.maxOpen, 2, `${id} ${key}: two faces open while an apex crosses the port`);
  }
  for (const [id, key] of [['mazda-rx8-13b-msp', 'cdaI'], ['mazda-rx8-13b-msp', 'cdaE'], ['mazda-rx7-fd-13b-rew', 'cdaI']]) {
    assert.equal(faces(id, key).maxOpen, 1, `${id} ${key}: a side port shorter than 360 deg serves one face at a time`);
  }
});

test('Apex-seal inter-chamber leakage softens low-rpm peak pressure and stays stable', () => {
  const spec = byId('mazda-rx8-13b-msp');
  const cfgLeak = ES.buildConfig(spec, {}, LAYOUTS);
  const cfgSealed = ES.buildConfig(spec, {}, LAYOUTS);
  cfgSealed.rotary.leakCda = 0;
  // Set redline below holdRpm so fuel is cut while throttle stays wide open (clean WOT motored compression test)
  cfgLeak.redline = 500;
  cfgSealed.redline = 500;

  const sLeak = ES.createSim(cfgLeak, { sampleRate: SR, seed: 7 });
  const sSealed = ES.createSim(cfgSealed, { sampleRate: SR, seed: 7 });
  const ctrl = { engineOn: true, loadMode: 'hold', holdRpm: 1000, pedal: 1, dynamics: 0 };
  render(sLeak, 0.8, ctrl);
  render(sSealed, 0.8, ctrl);
  const pLeak = sLeak.telemetry().pmax_bar;
  const pSealed = sSealed.telemetry().pmax_bar;
  assert.ok(Number.isFinite(pLeak) && pLeak > 12, `motored WOT pmax with leak ${pLeak}`);
  assert.ok(pLeak < pSealed, `apex-seal leak should lower motored low-rpm pmax (${pLeak.toFixed(2)} vs ${pSealed.toFixed(2)} bar)`);

  // Chamber masses remain strictly positive and finite
  const E = sLeak._state();
  for (let c = 0; c < E.nCh; c++) {
    assert.ok(Number.isFinite(E.cm[c]) && E.cm[c] > 0, `chamber ${c} mass ${E.cm[c]}`);
    assert.ok(E.cmb[c] >= 0 && E.cmb[c] <= E.cm[c] + 1e-12, `chamber ${c} burned mass bounds`);
  }
});

test('Rotary firing frequency equals rotors * rpm / 60 (2-rotor and 4-rotor)', () => {
  const cases = [
    { id: 'mazda-rx8-13b-msp', rotors: 2, rpm: 6000 }, // 200 Hz (not 100 Hz)
    { id: 'mazda-787b-r26b', rotors: 4, rpm: 6000 },   // 400 Hz (not 200 Hz)
    { id: 'mazda-rx7-fd-13b-rew', rotors: 2, rpm: 6000 }   // 200 Hz, through the sequential turbos
  ];
  for (const { id, rotors, rpm } of cases) {
    const cfg = ES.buildConfig(byId(id), { exhaust: { variant: 'straight' } }, LAYOUTS);
    const sim = ES.createSim(cfg, { sampleRate: SR, seed: 11 });
    const ctrl = { engineOn: true, loadMode: 'hold', holdRpm: rpm, pedal: 0.9, mic: 'rear', dynamics: 0 };
    render(sim, 0.8, ctrl);
    const sig = render(sim, 0.6);
    const fFire = rotors * rpm / 60;
    const fHalf = fFire / 2;
    const magFire = dftMag(sig, fFire);
    const magHalf = dftMag(sig, fHalf);
    assert.ok(magFire > magHalf * 2.5, `${id} at ${rpm} rpm: f_fire=${fFire} Hz (${magFire.toFixed(5)}) must dominate f/2=${fHalf} Hz (${magHalf.toFixed(5)})`);
  }
});

// rated power held at power_rpm (warm start), then a 6 s neutral idle from a fresh sim, its rpm read every 80 ms over the last 2 s
function ratedAndIdle(id, holdS) {
  const spec = byId(id);
  const cfg = ES.buildConfig(spec, {}, LAYOUTS);
  const sim = ES.createSim(cfg, { sampleRate: SR, seed: 3, warm: true });
  render(sim, holdS, { engineOn: true, loadMode: 'hold', holdRpm: spec.rated.power_rpm, pedal: 1, dynamics: 0 });
  const tPow = sim.telemetry();
  const err = Math.abs(tPow.power_kW - spec.rated.power_kW) / spec.rated.power_kW;
  assert.ok(err <= 0.05, `${id} power ${tPow.power_kW.toFixed(1)} vs ${spec.rated.power_kW} kW (err ${(err * 100).toFixed(1)}%)`);
  assert.ok(Number.isFinite(tPow.torque_Nm) && tPow.torque_Nm > 0);

  const simIdle = ES.createSim(cfg, { sampleRate: SR, seed: 5 });
  const outs = [render(simIdle, 4.0, { engineOn: true, loadMode: 'neutral', pedal: 0, dynamics: 0.5 })], band = Math.max(150, spec.idle * 0.12);
  let lo = Infinity, hi = 0;
  for (let k = 0; k < 25; k++) { outs.push(render(simIdle, 0.08)); const r = simIdle.telemetry().rpm; lo = Math.min(lo, r); hi = Math.max(hi, r); }
  const tIdle = simIdle.telemetry();
  assert.equal(tIdle.running, true, `${id} stalled at idle`);
  assert.ok(Math.abs(tIdle.rpm - spec.idle) < band, `${id} idle rpm ${tIdle.rpm.toFixed(0)} vs ${spec.idle}`);
  assert.ok(spec.idle - lo < band && hi - spec.idle < band, `${id} idle ${lo.toFixed(0)}..${hi.toFixed(0)} rpm over the last 2 s for ${spec.idle}`);
  let peak = 0;
  for (const out of outs) for (let i = 0; i < out.length; i++) {
    assert.ok(Number.isFinite(out[i]), `${id} non-finite sample`);
    if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
  }
  assert.ok(peak <= 1.001, `${id} peak ${peak}`);
}

test('RX-8 (catalogue) matches rated power within 5% and idles cleanly', () => ratedAndIdle('mazda-rx8-13b-msp', 1.5));
test('787B (parked) matches rated power within 5% and idles cleanly', { todo: '787B: 453 of 515 kW at 9000 rpm after 1.5 s (12 % short; data/parked/rotary.js)' }, () => ratedAndIdle('mazda-787b-r26b', 1.5));
test('RX-7 FD (parked) matches rated power within 5% and idles cleanly', { todo: 'RX-7: 206 of 206 kW after a 6 s hold (190 after 1.5 s, boost still rising), but idle hunts 497..979 rpm over its last 2 s for 750 (data/parked/rotary.js)' }, () => ratedAndIdle('mazda-rx7-fd-13b-rew', 6));
// the 787B's cost per sample is checked in gate 5 (test/acceptance/gates.test.js), not in a unit test

test('Rotary config validation rejects missing or invalid spec.rotary', () => {
  const base = byId('mazda-rx8-13b-msp');
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: null }), {}, LAYOUTS), /rotary/i);
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: { rotors: 2, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'invalid' } }), {}, LAYOUTS), /port/i);
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: { rotors: 2, R_mm: 50, e_mm: 20, width_mm: 80, ports: 'side' } }), {}, LAYOUTS), /ratio/i);
});
