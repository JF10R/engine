'use strict';
// 20 s scenario over every layout and every exhaust/intake/header variant: idle, pedal sweep,
// limiter in neutral, decel, idle, engine off. usage: node test/core/bench/variants.js [quick|all] [name-regex] [K-json]
const ES = require('../../../src/core/index.js');
const LAYOUTS = require('../../../data/layouts.js');
const F = require('../fixtures.js');
const FS = 48000, BLK = 128;

const cal = new Map();   // calibrated per engine, as the page does
function scenario(spec, tune, extra) {
  if (!cal.has(spec.id)) cal.set(spec.id, ES.calibrate(spec, LAYOUTS));
  const cfg = ES.buildConfig(spec, tune, LAYOUTS);
  Object.assign(cfg, cal.get(spec.id));
  const sim = ES.createSim(cfg, { sampleRate: FS, seed: 7 });
  sim.setControls(Object.assign({ dynamics: 0.45 }, extra || {}));
  const L = new Float32Array(BLK), R = new Float32Array(BLK);
  const nb = Math.round(20 * FS / BLK);
  const r = { finite: true, peak: 0, clip: 0, idleMin: 1e9, idleMax: 0, rpmMax: 0, offEnd: 0, decelMin: 1e9 };
  for (let b = 0; b < nb; b++) {
    const t = b * BLK / FS;
    let ped = 0;
    if (t >= 3 && t < 7) ped = (t - 3) / 4; else if (t >= 7 && t < 11) ped = 1;
    sim.setControls({ pedal: ped, engineOn: t < 16 });
    sim.process(L, R);
    for (let i = 0; i < BLK; i++) {
      const x = L[i], y = R[i];
      if (!(x === x && y === y) || Math.abs(x) === Infinity) r.finite = false;
      const a = Math.max(Math.abs(x), Math.abs(y)); if (a > r.peak) r.peak = a; if (a > 0.99) r.clip++;
    }
    const tel = sim.telemetry();
    if (t > 1.5 && t < 3) { r.idleMin = Math.min(r.idleMin, tel.rpm); r.idleMax = Math.max(r.idleMax, tel.rpm); }
    if (t >= 7 && t < 11) r.rpmMax = Math.max(r.rpmMax, tel.rpm);
    if (t >= 11 && t < 16) r.decelMin = Math.min(r.decelMin, tel.rpm);
    r.offEnd = tel.rpm;
  }
  r.idle = cfg.idle; r.redline = cfg.redline; r.clip /= nb * BLK;
  return r;
}

function line(name, r, inGear) {
  // in gear the vehicle keeps turning the engine after decel and engine-off: those two checks do not apply
  // clip share is reported, not judged: straight pipes rail the tanh at the stock calibration (see report)
  const ok = r.finite && r.idleMin > 0.6 * r.idle && r.rpmMax < r.redline + 250 && (inGear || (r.decelMin > 0.5 * r.idle && r.offEnd < 50));
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name.padEnd(42)} idle ${r.idleMin.toFixed(0)}-${r.idleMax.toFixed(0)}  top ${r.rpmMax.toFixed(0)}/${r.redline}  decelMin ${r.decelMin.toFixed(0)}  off ${r.offEnd.toFixed(0)}  peak ${r.peak.toFixed(2)}  clip ${(100 * r.clip).toFixed(2)} %${r.finite ? '' : ' NONFINITE'}`);
  return ok;
}

const quick = process.argv[2] === 'quick';
const filt = process.argv[3] ? new RegExp(process.argv[3]) : null;   // optional name filter
if (process.argv[4]) Object.assign(ES.K, JSON.parse(process.argv[4]));
let fails = 0, n = 0;
const run = (name, spec, tune, extra) => { if (filt && !filt.test(name)) return; n++; if (!line(name, scenario(spec, tune, extra), !!(extra && extra.loadMode === 'gear'))) fails++; };

for (const key of Object.keys(F)) {
  const spec = F[key];
  if (!spec.layoutKey || spec.cylinders === 1) continue;
  for (const v of ['stock', 'sport', 'straight', 'open']) run(`${key} exhaust ${v}`, spec, { exhaust: { variant: v } });
  for (const v of ['open', 'itb']) run(`${key} intake ${v}`, spec, { intake: v });
  if (quick) continue;
  run(`${key} pops`, spec, { ignition: { pops: true } });
  run(`${key} gear 3`, spec, {}, { loadMode: 'gear', gear: 3 });
}
if (!quick) {
  for (const h of ['log', 'equal', 'unequal', 'tri-y'])
    for (const c of ['none', 'h', 'x'])
      for (const l of ['single', 'dual'])
        run(`V8 ${l} ${h} ${c}`, F.V8, { exhaust: { headers: h, crossover: c, layout: l } });
  for (const key of Object.keys(LAYOUTS)) {
    const Lk = LAYOUTS[key], n2 = Lk.cylinders;
    const bore = 86, stroke = 86, cc = Math.round(n2 * Math.PI / 4 * bore * bore * stroke / 1000);
    const spec = Object.assign({}, F.I4, { id: 'k-' + key, layoutKey: key, cylinders: n2, bore, stroke, displacement_cc: cc,
      rated: { power_kW: n2 * 30, power_rpm: 6500, torque_Nm: n2 * 50, torque_rpm: 4500 } });
    run(`layout ${key}`, spec, {});
  }
}
console.log(`${n - fails}/${n} scenarios ok`);
