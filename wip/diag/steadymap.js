'use strict';
// Full-load steady map: level of the three stems and of the output against engine speed. usage: node steadymap.js <tree> <id> <from> <to> <step>
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]), B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const id = process.argv[3], from = +process.argv[4], to = +process.argv[5], step = +process.argv[6];
const spec = B.specById(id), db = x => 20 * Math.log10(Math.max(x, 1e-12));
const rms = a => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); };
console.log(id, '| tree', path.basename(ROOT), '| rpm | exhaust intake mech (dB re 1 Pa) | out dBFS | kW | egt');
for (let rpm = from; rpm <= to; rpm += step) {
  const forced = (spec.induction || []).length > 0;
  const r = B.steady(spec, JSON.parse(process.env.TUNE || '{}'), { rpm, pedal: 1, settle: forced ? 5 : 2.5, seconds: 1 });
  const m = k => db(Math.sqrt(r.trace.reduce((s, t) => s + t.stemRms[k] * t.stemRms[k], 0) / r.trace.length));
  console.log(String(rpm).padStart(6), '|', m('exhaust').toFixed(1).padStart(6), m('intake').toFixed(1).padStart(6), m('mech').toFixed(1).padStart(6), '|', db(rms(r.L)).toFixed(1), '|', r.avg.power_kW.toFixed(0), '|', r.avg.egt_K.toFixed(0));
}
