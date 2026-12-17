'use strict';
// Whistle-law sweep, one config per process (PATCH env, applied before calibration). Prints the gate-limiting numbers:
// GTI full-load shaft line (front, open intake), GTI idle blade line, GTI recirc lift-off 4-10 kHz, lift-off none jump,
// I4 9d (line vs neighbours and vs low load), H2 9l (8000 strongest added line + gain, 11000 share), with the state.
const path = require('node:path');
const B = require(path.resolve(process.argv[2], 'tools/lib/bench.js'));
const A = require(path.resolve(process.argv[2], 'tools/lib/analysis.js'));
const ES = B.ES, IK = ES.IK, flat = { dynamics: 0 };
if (process.env.PATCH) Object.assign(IK, JSON.parse(process.env.PATCH));
const ONLY = (process.env.ONLY || 'gti,lift,d9,h2').split(',');
let rec = null;
const orig = ES.createInduction;
ES.createInduction = function (c, s, f) {
  const ind = orig(c, s, f), w = ind.whistle, io = ind.io;
  ind.whistle = function (k) { w(k); if (rec && k === 0) { rec.n++; rec.PR += io[11]; rec.mc += io[8]; } };
  return ind;
};
const st = fn => { rec = { n: 0, PR: 0, mc: 0 }; const r = fn(); r.st = `PR ${(rec.PR / rec.n).toFixed(3)} mc ${(rec.mc / rec.n).toFixed(3)}`; rec = null; return r; };
const line = (r, f) => A.bandShareDb(A.mid(r.L, r.R), B.FS, f * 0.97, f * 1.03);
const dbA = r => A.levelDbA(A.mid(r.L, r.R), B.FS);
const fOf = r => B.mean(r.trace.map(t => ({ f: t.turbo_rpm[0] / 60 })), 'f');
const steady = (spec, tune, rpm, pedal, mic) => B.steady(spec, tune, { rpm, pedal, settle: 3, seconds: 1.5, controls: { ...flat, mic } });
const out = [];
const GTI = B.specById('vw-golf-gti-mk7'), I4 = B.specById('test-i4'), H2 = B.specById('kawasaki-ninja-h2');
if (ONLY.includes('gti')) {
  const hi = Math.round(0.85 * GTI.redline), w = steady(GTI, {}, hi, 1, 'front'), o = steady(GTI, { intake: 'open' }, hi, 1, 'front');
  const b = B.open(GTI, {}, { controls: { ...flat, mic: 'front' } }); b.run(4); const id = b.run(2), fi = fOf(id);
  const ch = steady(GTI, {}, hi, 1, 'chase'), cb = steady(GTI, {}, hi, 1, 'cabin');
  out.push(`GTI wot ${line(w, fOf(w)).toFixed(1)} chase ${line(ch, fOf(ch)).toFixed(1)} cabin ${line(cb, fOf(cb)).toFixed(1)} open ${line(o, fOf(o)).toFixed(1)} idle6f ${line(id, 6 * fi).toFixed(1)}`);
}
if (ONLY.includes('lift')) for (const bov of ['recirc', 'none']) {
  const b = B.open(GTI, { induction: GTI.induction.map(u => ({ ...u, bov })) }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 4000, pedal: 1 } });
  b.run(2.5); const before = b.run(0.5), after = b.run(0.5, { pedal: 0 });
  out.push(`${bov} 4-10k ${A.bandShareDb(A.mid(after.L, after.R), B.FS, 4000, 10000, 30, 23900).toFixed(1)} jump ${(dbA(after) - dbA(before)).toFixed(1)}`);
}
if (ONLY.includes('d9')) {
  const t = { induction: [{ type: 'turbo', count: 1, boost_kPa: 100, size: 0.5, bov: 'recirc' }] };
  const lo = steady(I4, t, 3000, 0.45, 'front'), hi = st(() => steady(I4, t, 3000, 1, 'front')), f = fOf(hi);
  const nb = Math.max(line(hi, f * 1.12), line(hi, f / 1.12));
  out.push(`9d line ${line(hi, f).toFixed(1)} (nb+6 ${(nb + 6).toFixed(1)}, lo+6 ${(line(lo, f) + 6).toFixed(1)}) rs ${(f / (142500 / 60)).toFixed(2)} ${hi.st}`);
}
if (ONLY.includes('h2')) {
  const best = rpm => {
    const on = st(() => steady(H2, {}, rpm, 1, 'front')), off = steady(H2, { induction: [] }, rpm, 1, 'front');
    const pOn = A.powerSpectrum(A.mid(on.L, on.R), B.FS), pOff = A.powerSpectrum(A.mid(off.L, off.R), B.FS);
    let f = 0, g = -Infinity; for (let c = 1000; c < 9000; c *= 1.01) { const d = A.dB(A.bandPower(pOn, c * 0.985, c * 1.015) / A.bandPower(pOff, c * 0.985, c * 1.015)); if (d > g) { g = d; f = c; } }
    return `${rpm}: ${f.toFixed(0)} Hz +${g.toFixed(1)} share ${line(on, f).toFixed(1)}`;
  };
  out.push(`H2 ${best(8000)} | ${best(11000)}`);
}
console.log(`${process.env.PATCH || '{}'}\n  ${out.join('\n  ')}`);
