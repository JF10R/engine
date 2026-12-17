'use strict';
// Exhaust level against load and speed, per exhaust variant: raw exhaust stem (Pa at 1 m, as dB SPL), with and without
// the tailpipe jet noise, and the A-weighted level at the rear microphone with the level law off (dynamics 0).
// usage: node exlevel.js <tree root> [engine id ...]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const A = require(path.join(ROOT, 'tools', 'lib', 'analysis.js'));
const IDS = process.argv.slice(3).length ? process.argv.slice(3) : ['test-i4', 'mercedes-c63-amg-edition-507', 'toyota-camry-a25a'];
const spl = pa => 94 + 20 * Math.log10(Math.max(pa, 1e-12)), K = B.ES.K;
const stem = (r, k) => spl(B.mean(r.trace.map(t => t.stemRms), k));

function point(spec, tune, rpm, pedal) {
  const o = { rpm, pedal, settle: 3, seconds: 1.5, controls: { dynamics: 0, mic: 'rear' } };
  const r = rpm ? B.steady(spec, tune, o) : (() => { const b = B.open(spec, tune, { controls: o.controls }); b.run(4); const x = b.run(2); return { ...x, avg: { torque_Nm: 0, map_kPa: B.mean(x.trace, 'map_kPa'), backpressure_kPa: B.mean(x.trace, 'backpressure_kPa'), rpm: B.mean(x.trace, 'rpm') } }; })();
  const jet = K.jetK; K.jetK = 0;
  const q = rpm ? B.steady(spec, tune, o) : (() => { const b = B.open(spec, tune, { controls: o.controls }); b.run(4); return b.run(2); })();
  K.jetK = jet;
  const m = A.mid(r.L, r.R), p = A.powerSpectrum(m, B.FS), f1 = (rpm || r.avg.rpm) / 60 * spec.cylinders / 2;
  const fire = A.dB(A.bandPower(p, f1 * 0.9, f1 * 1.1)) - A.dB(A.bandPower(p, 30, 23900));
  return `ex ${stem(r, 'exhaust').toFixed(1).padStart(6)} (no jet ${stem(q, 'exhaust').toFixed(1).padStart(6)}) in ${stem(r, 'intake').toFixed(0).padStart(4)} me ${stem(r, 'mech').toFixed(0).padStart(4)} | rear dBA ${A.levelDbA(m, B.FS).toFixed(1).padStart(6)} | firing line ${f1.toFixed(0).padStart(4)} Hz ${fire.toFixed(1).padStart(6)} dB | MAP ${r.avg.map_kPa.toFixed(0).padStart(4)} torque ${r.avg.torque_Nm.toFixed(0).padStart(4)} backpr ${r.avg.backpressure_kPa.toFixed(1).padStart(5)}`;
}

for (const id of IDS) {
  const spec = B.specById(id), hi = Math.round(0.85 * spec.redline);
  for (const variant of ['stock', 'sport', 'straight']) {
    for (const [name, rpm, pedal] of [['idle', 0, 0], ['2000 / 0.15', 2000, 0.15], ['3000 / 0.2', 3000, 0.2], ['3000 / 1', 3000, 1], [`${hi} / 0.2`, hi, 0.2], [`${hi} / 1`, hi, 1]]) {
      let line; try { line = point(spec, { exhaust: { variant } }, rpm, pedal); } catch (x) { line = 'ERREUR ' + x.message; }
      console.log(`${id.padEnd(30)} ${variant.padEnd(8)} ${name.padEnd(12)} ${line}`);
    }
  }
}
