'use strict';
// Steady full-load map heard as the 8o check hears it: rear mic, page dynamics, level per trace row (10.67 ms).
// usage: node steadyrows.js <tree> <id> <from> <to> <step>   env VARIANT=straight, DYN=0
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]), B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const id = process.argv[3], from = +process.argv[4], to = +process.argv[5], step = +process.argv[6];
if (process.env.K) Object.assign(B.ES.K, JSON.parse(process.env.K));
const spec = B.specById(id), tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
const controls = { mic: 'rear' }; if (process.env.DYN !== undefined) controls.dynamics = +process.env.DYN;
console.log(`${id} | tree ${path.basename(ROOT)} | variant ${process.env.VARIANT || 'stock'} | dynamics ${process.env.DYN === undefined ? 'page default' : process.env.DYN}`);
console.log('   rpm | out: mean row dB, loudest row, quietest row | exhaust stem dB re 1 Pa');
let ref = null;
for (let rpm = to; rpm >= from; rpm -= step) {
  const r = B.steady(spec, tune, { rpm, pedal: 1, settle: 2.5, seconds: 1, controls }), per = r.L.length / r.trace.length, lev = [];
  r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
  const mean = lev.reduce((a, b) => a + b, 0) / lev.length, ex = 20 * Math.log10(Math.sqrt(r.trace.reduce((s, t) => s + t.stemRms.exhaust ** 2, 0) / r.trace.length));
  if (ref === null) ref = mean;
  const av = k => r.trace.reduce((s, t) => s + t[k], 0) / r.trace.length, st = k => (20 * Math.log10(Math.sqrt(r.trace.reduce((s, t) => s + t.stemRms[k] ** 2, 0) / r.trace.length))).toFixed(1);
  console.log(rpm, 've', av('ve').toFixed(3), 'Nm', av('torque_Nm').toFixed(0), 'egt', av('egt_K').toFixed(0), 'bp', av('backpressure_kPa').toFixed(1), 'stems ex/in/mech', st('exhaust'), st('intake'), st('mech'), 'out', (mean - ref).toFixed(1));
  if (process.env.Q) continue;
  console.log(String(rpm).padStart(6), '|', (mean - ref).toFixed(1).padStart(5), (Math.max(...lev) - ref).toFixed(1).padStart(5), (Math.min(...lev) - ref).toFixed(1).padStart(5), '| (ref', ref.toFixed(1), 'dBFS at', to, ') |', ex.toFixed(1));
}
