'use strict';
// §15 control table for the kernel fixtures. usage: node test/core/bench/table.js [i4|v8|all] [--sweep]
const ES = require('../../../src/core/index.js');
const LAYOUTS = require('../../../data/layouts.js');
const F = require('../fixtures.js');
const FS = 48000, BLK = 128;

function run(spec, tune, ctl, secs, opts = {}) {
  const cfg = ES.buildConfig(spec, tune, opts.layouts || LAYOUTS);
  const sim = ES.createSim(cfg, { sampleRate: FS, seed: opts.seed || 1, rpm: opts.rpm });
  sim.setControls(ctl);
  return { sim, cfg };
}
function render(sim, secs, onBlock) {
  const L = new Float32Array(BLK), R = new Float32Array(BLK), nb = Math.round(secs * FS / BLK);
  for (let b = 0; b < nb; b++) { sim.process(L, R); if (onBlock) onBlock(L, R, b); }
}
function avgTel(sim, secs, keys) {
  const acc = {}; let n = 0;
  for (const k of keys) acc[k] = 0;
  render(sim, secs, (L, R, b) => { if (b % 4 === 0) { const t = sim.telemetry(); for (const k of keys) acc[k] += t[k]; n++; } });
  for (const k of keys) acc[k] /= n;
  return acc;
}
const KEYS = ['rpm', 'torque_Nm', 'power_kW', 'map_kPa', 'airflow_gps', 've', 'residual', 'pmax_bar', 'egt_K', 'backpressure_kPa'];

function wotPoint(spec, rpm, tune = {}) {
  const { sim } = run(spec, tune, { loadMode: 'hold', holdRpm: rpm, pedal: 1, dynamics: 0 }, 0, { rpm });
  render(sim, 1.2);
  let blow = 0;
  const S = sim._state();
  const a = avgTel(sim, 0.8, KEYS);
  blow = S.blow;
  return { ...a, blow };
}
function sweep(spec, step = 500) {
  const rows = [];
  for (let rpm = 1500; rpm <= spec.redline - 100; rpm += step) rows.push({ set: rpm, ...wotPoint(spec, rpm) });
  return rows;
}
function idle(spec) {
  const { sim } = run(spec, {}, { dynamics: 0 }, 0);
  render(sim, 5);
  return avgTel(sim, 3, KEYS);
}
function motored(spec, cr) {
  const { sim } = run(spec, { compression: cr }, { loadMode: 'hold', holdRpm: 1500, pedal: 1, motored: true }, 0, { rpm: 1500 });
  render(sim, 1);
  return avgTel(sim, 0.5, ['pmax_bar']).pmax_bar;
}
function cost(spec, secs = 5) {
  const { sim } = run(spec, {}, { loadMode: 'hold', holdRpm: 4000, pedal: 0.7 }, 0, { rpm: 4000 });
  render(sim, 1);
  const t0 = process.hrtime.bigint(); render(sim, secs);
  return Number(process.hrtime.bigint() - t0) / 1000 / (secs * FS);
}
function signal(spec) {
  const { sim } = run(spec, {}, { loadMode: 'hold', holdRpm: 0.6 * spec.redline, pedal: 1, dynamics: 0 }, 0, { rpm: 0.6 * spec.redline });
  let peak = 0, sum = 0, n = 0, bad = 0;
  render(sim, 3, (L, R) => { for (let i = 0; i < BLK; i++) { const x = L[i]; if (!Number.isFinite(x)) bad++; peak = Math.max(peak, Math.abs(x), Math.abs(R[i])); sum += x; n++; } });
  return { peak, dc: sum / n, bad };
}

function table(spec) {
  const vdL = Math.PI / 4 * spec.bore ** 2 * spec.stroke * spec.cylinders / 1e6;
  const rows = sweep(spec);
  const pkT = rows.reduce((a, b) => (b.torque_Nm > a.torque_Nm ? b : a)), pkP = rows.reduce((a, b) => (b.power_kW > a.power_kW ? b : a));
  const id = idle(spec), us = cost(spec), sig = signal(spec);
  const bmep = 4 * Math.PI * pkT.torque_Nm / (vdL / 1000) / 1e5;
  const out = [
    ['compression end, motored WOT, CR 10 (bar)', motored(spec, 10), 17, 22],
    ['peak cylinder pressure, WOT, at peak torque (bar)', pkT.pmax_bar, 55, 90],
    ['BMEP at peak torque (bar)', bmep, 10.5, 13.5],
    ['volumetric efficiency at peak torque', pkT.ve, 0.82, 1.05],
    ['exhaust temperature, WOT, at peak power (K)', pkP.egt_K, 950, 1250],
    ['plenum pressure at idle (kPa)', id.map_kPa, 25, 45],
    ['residual fraction at idle', id.residual, 0.08, 0.20],
    ['exhaust port blowdown peak, WOT, peak power (bar gauge)', pkP.blow, 0.5, 2.5],
    ['cost at 48 kHz (us/sample)', us, 0, 6],
    ['output peak (|x|)', sig.peak, 0, 1],
    ['output DC', Math.abs(sig.dc), 0, 0.01]
  ];
  console.log(`\n${spec.label}  (${vdL.toFixed(2)} L)`);
  console.log('  rpm   N·m     kW   MAP    VE  resid  Pmax   EGT  blow  backp');
  for (const r of rows) console.log(`${String(r.set).padStart(5)} ${r.torque_Nm.toFixed(0).padStart(5)} ${r.power_kW.toFixed(0).padStart(6)} ${r.map_kPa.toFixed(0).padStart(5)} ${r.ve.toFixed(2).padStart(5)} ${r.residual.toFixed(3).padStart(6)} ${r.pmax_bar.toFixed(0).padStart(5)} ${r.egt_K.toFixed(0).padStart(5)} ${r.blow.toFixed(2).padStart(5)} ${r.backpressure_kPa.toFixed(1).padStart(6)}`);
  console.log(`peak torque ${pkT.torque_Nm.toFixed(0)} N·m @ ${pkT.set} (rated ${spec.rated.torque_Nm} @ ${spec.rated.torque_rpm}); peak power ${pkP.power_kW.toFixed(0)} kW @ ${pkP.set} (rated ${spec.rated.power_kW} @ ${spec.rated.power_rpm})`);
  console.log(`idle: ${id.rpm.toFixed(0)} rpm (target ${spec.idle}), MAP ${id.map_kPa.toFixed(1)} kPa, residual ${id.residual.toFixed(3)}`);
  console.log('| measure | value | target | result |\n|---|---|---|---|');
  for (const [name, v, lo, hi] of out) console.log(`| ${name} | ${v.toFixed(v < 10 ? 3 : 1)} | ${lo} to ${hi} | ${v >= lo && v <= hi ? 'pass' : 'FAIL'} |`);
  return out;
}

if (require.main === module) {
  const which = process.argv[2] || 'all';
  if (which === 'i4' || which === 'all') table(F.I4);
  if (which === 'v8' || which === 'all') table(F.V8);
  if (which === 'f4') table(F.F4);
  if (which === 'd4') table(F.D4);
}
module.exports = { run, render, avgTel, wotPoint, sweep, idle, cost, table };
