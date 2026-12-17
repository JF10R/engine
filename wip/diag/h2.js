'use strict';
// H2 9l probe: blower state (PR, mc, rs) and the strongest added lines (1-9 kHz) with whistle parts zeroed.
// usage: node h2.js <root> [rpm...]   env PATCH='{"wB":0.005}' applied before anything (calibration included)
const path = require('node:path');
const B = require(path.resolve(process.argv[2], 'tools/lib/bench.js'));
const A = require(path.resolve(process.argv[2], 'tools/lib/analysis.js'));
const ES = B.ES, IK = ES.IK, flat = { dynamics: 0 }, H2 = B.specById('kawasaki-ninja-h2');
if (process.env.PATCH) Object.assign(IK, JSON.parse(process.env.PATCH));
let rec = null;
const orig = ES.createInduction;
ES.createInduction = function (c, s, f) {
  const ind = orig(c, s, f), w = ind.whistle, io = ind.io;
  ind.whistle = function (k) { w(k); if (rec) { rec.n++; rec.PR += io[11]; rec.mc += io[8]; } };
  return ind;
};
const wot = (tune, rpm) => B.steady(H2, tune, { rpm, pedal: 1, settle: 3, seconds: 1.5, controls: { ...flat, mic: 'front' } });
const top = (on, off, nBest) => {
  const pOn = A.powerSpectrum(A.mid(on.L, on.R), B.FS), pOff = A.powerSpectrum(A.mid(off.L, off.R), B.FS), out = [];
  for (let c = 1000; c < 9000; c *= 1.01) out.push([c, A.dB(A.bandPower(pOn, c * 0.985, c * 1.015) / A.bandPower(pOff, c * 0.985, c * 1.015)), A.bandShareDb(A.mid(on.L, on.R), B.FS, c * 0.97, c * 1.03)]);
  out.sort((a, b) => b[1] - a[1]);
  const keep = []; for (const x of out) { if (keep.every(y => Math.abs(y[0] / x[0] - 1) > 0.05)) keep.push(x); if (keep.length >= nBest) break; }
  return keep.map(x => `${x[0].toFixed(0)}Hz +${x[1].toFixed(1)} (${x[2].toFixed(1)})`).join(', ');
};
const rpms = process.argv.slice(3).length ? process.argv.slice(3).map(Number) : [8000, 11000];
for (const rpm of rpms) {
  const off = wot({ induction: [] }, rpm);
  rec = { n: 0, PR: 0, mc: 0 }; const on = wot({}, rpm); const st = rec; rec = null;
  const bl = on.avg.blower_rpm, u = B.ES.buildInduction(H2, {}).units[0];
  console.log(`${rpm}: PR ${(st.PR / st.n).toFixed(3)} mc ${(st.mc / st.n).toFixed(4)} mRef ${u.mRef.toFixed(3)} rs ${(bl / u.nRef).toFixed(3)} blade ${(6 * bl / 60).toFixed(0)} Hz | ${top(on, off, 4)}`);
  for (const k of ['wH', 'wB', 'wS']) { const o = IK[k]; IK[k] = 0; console.log(`   ${k}=0: ${top(wot({}, rpm), off, 3)}`); IK[k] = o; }
}
