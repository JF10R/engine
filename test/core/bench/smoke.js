'use strict';
// Exploratory: node test/core/bench/smoke.js [i4|v8|f4|d4|c1] [seconds] [controls-json]
const ES = require('../../../src/core/index.js');
const LAYOUTS = require('../../../data/layouts.js');
const F = require('../fixtures.js');
const which = process.argv[2] || 'i4', secs = +(process.argv[3] || 2), ctl = JSON.parse(process.argv[4] || '{}');
const tune = JSON.parse(process.argv[5] || '{}');
Object.assign(ES.K, JSON.parse(process.argv[6] || '{}'));
const spec = { i4: F.I4, v8: F.V8, f4: F.F4, d4: F.D4, c1: F.C1 }[which];
const lay = which === 'c1' ? F.L1 : LAYOUTS;
const cfg = ES.buildConfig(spec, tune, lay);
const sim = ES.createSim(cfg, { sampleRate: 48000, seed: 1, rpm: ctl.rpm0 });
sim.setControls(ctl);
const L = new Float32Array(128), R = new Float32Array(128);
const nb = Math.round(secs * 48000 / 128);
let peak = 0, nonfin = 0;
for (let b = 0; b < nb; b++) {
  sim.process(L, R);
  for (let i = 0; i < 128; i++) { if (!Number.isFinite(L[i])) nonfin++; peak = Math.max(peak, Math.abs(L[i])); }
  if ((b + 1) % Math.round(0.25 * 48000 / 128) === 0) {
    const t = sim.telemetry();
    console.log(((b + 1) * 128 / 48000).toFixed(2) + 's', ['rpm', 'throttle', 'map_kPa', 'torque_Nm', 'power_kW', 'airflow_gps', 've', 'residual', 'pmax_bar', 'egt_K', 'backpressure_kPa', 'lambda']
      .map(k => k + '=' + (+t[k]).toFixed(k === 'throttle' || k === 've' || k === 'residual' ? 3 : 1)).join(' '), 'blow=' + (sim._state().blow || 0).toFixed(2), 'etaI=' + (sim._state().dWi / sim._state().dQ).toFixed(3), 'wall=' + (sim._state().dWall / sim._state().dQ).toFixed(3), 'run=' + t.running);
  }
}
console.log('peak', peak.toFixed(3), 'nonfinite', nonfin);
