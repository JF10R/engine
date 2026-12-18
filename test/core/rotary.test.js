'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const ENGINES = require('../../data/engines.js');
const VEHICLES = require('../../data/vehicles.js');
const BREATH = require('../../data/breath.js');

const SR = 48000;
function byId(id) {
  const e = ENGINES.find(x => x.id === id);
  assert.ok(e, `missing engine ${id}`);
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

test('Wankel port laws: peripheral > side-peripheral > side overlap', () => {
  function overlapDeg(id) {
    const cfg = ES.buildConfig(byId(id), {}, LAYOUTS);
    const tab = ES.rotaryTables(cfg);
    let cnt = 0;
    for (let i = 0; i < tab.N; i++) if (tab.cdaI[i] > 0 && tab.cdaE[i] > 0) cnt++;
    return cnt * 0.25;
  }
  const ovPer = overlapDeg('mazda-787b-r26b');
  const ovSP = overlapDeg('mazda-rx7-fd-13b-rew');
  const ovSide = overlapDeg('mazda-rx8-13b-msp');
  assert.ok(ovPer >= 30, `peripheral overlap ${ovPer} deg`);
  assert.ok(ovSP < ovPer, `side-peripheral (${ovSP}) should be less than peripheral (${ovPer})`);
  assert.equal(ovSide, 0, `side-port Renesis should have 0 deg overlap, got ${ovSide}`);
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
    { id: 'mazda-787b-r26b', rotors: 4, rpm: 6000 }    // 400 Hz (not 200 Hz)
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

test('Catalogue rotaries match rated power within 5%, idle cleanly, and stay under Gate 5 CPU cost', () => {
  for (const id of ['mazda-787b-r26b', 'mazda-rx7-fd-13b-rew', 'mazda-rx8-13b-msp']) {
    const spec = byId(id);
    const cfg = ES.buildConfig(spec, {}, LAYOUTS);
    const sim = ES.createSim(cfg, { sampleRate: SR, seed: 3, warm: true });
    // Rated power check
    render(sim, 1.5, { engineOn: true, loadMode: 'hold', holdRpm: spec.rated.power_rpm, pedal: 1, dynamics: 0 });
    const tPow = sim.telemetry();
    const err = Math.abs(tPow.power_kW - spec.rated.power_kW) / spec.rated.power_kW;
    assert.ok(err <= 0.05, `${id} power ${tPow.power_kW.toFixed(1)} vs ${spec.rated.power_kW} kW (err ${(err * 100).toFixed(1)}%)`);
    assert.ok(Number.isFinite(tPow.torque_Nm) && tPow.torque_Nm > 0);

    // Idle stability check (fresh sim, 6 s to settle high-idle race rotary)
    const simIdle = ES.createSim(cfg, { sampleRate: SR, seed: 5 });
    const out = render(simIdle, 6.0, { engineOn: true, loadMode: 'neutral', pedal: 0, dynamics: 0.5 });
    const tIdle = simIdle.telemetry();
    assert.equal(tIdle.running, true, `${id} stalled at idle`);
    assert.ok(Math.abs(tIdle.rpm - spec.idle) < Math.max(150, spec.idle * 0.12), `${id} idle rpm ${tIdle.rpm.toFixed(0)} vs ${spec.idle}`);
    let peak = 0;
    for (let i = 0; i < out.length; i++) {
      assert.ok(Number.isFinite(out[i]), `${id} non-finite sample`);
      if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
    }
    assert.ok(peak <= 1.001, `${id} peak ${peak}`);
  }

  // Gate 5 CPU budget on 4-rotor 787B (< 14 us/sample)
  const cfg787 = ES.buildConfig(byId('mazda-787b-r26b'), {}, LAYOUTS);
  const sim787 = ES.createSim(cfg787, { sampleRate: SR, seed: 1 });
  render(sim787, 0.5, { engineOn: true, loadMode: 'hold', holdRpm: 9000, pedal: 0.9 });
  const t0 = process.hrtime.bigint();
  render(sim787, 1.0);
  const us = Number(process.hrtime.bigint() - t0) / 1000 / SR;
  assert.ok(us < 14, `mazda-787b-r26b cost ${us.toFixed(2)} us/sample exceeds 14 us Gate 5`);
});

test('Rotary config validation rejects missing or invalid spec.rotary', () => {
  const base = byId('mazda-rx8-13b-msp');
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: null }), {}, LAYOUTS), /rotary/i);
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: { rotors: 2, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'invalid' } }), {}, LAYOUTS), /port/i);
  assert.throws(() => ES.buildConfig(Object.assign({}, base, { rotary: { rotors: 2, R_mm: 50, e_mm: 20, width_mm: 80, ports: 'side' } }), {}, LAYOUTS), /ratio/i);
});
