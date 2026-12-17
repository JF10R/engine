'use strict';
// 9d probe: test-i4 turbo 3000 rpm, front mic, pedal 0.45 vs 1: shaft line vs neighbours (+-12 %), and muted.
const path = require('node:path');
const B = require(path.resolve(process.argv[2], 'tools/lib/bench.js'));
const A = require(path.resolve(process.argv[2], 'tools/lib/analysis.js'));
const IK = B.ES.IK, I4 = B.specById('test-i4');
if (process.env.PATCH) Object.assign(IK, JSON.parse(process.env.PATCH));
const turbo = { induction: [{ type: 'turbo', count: 1, boost_kPa: 100, size: 0.5, bov: 'recirc' }] };
const wot = pedal => B.steady(I4, turbo, { rpm: 3000, pedal, settle: 3, seconds: 1.5, controls: { dynamics: 0, mic: 'front' } });
const line = (r, f) => A.bandShareDb(A.mid(r.L, r.R), B.FS, f * 0.97, f * 1.03);
const fOf = r => B.mean(r.trace.map(t => ({ f: t.turbo_rpm[0] / 60 })), 'f');
const lo = wot(0.45), hi = wot(1), fLo = fOf(lo), fHi = fOf(hi);
console.log(`shaft ${fLo.toFixed(0)} -> ${fHi.toFixed(0)} Hz, boost ${hi.avg.boost_kPa.toFixed(0)} kPa | hi: line ${line(hi, fHi).toFixed(1)} up ${line(hi, fHi * 1.12).toFixed(1)} down ${line(hi, fHi / 1.12).toFixed(1)} | lo at fHi ${line(lo, fHi).toFixed(1)} | 10-23k ${A.bandShareDb(A.mid(hi.L, hi.R), B.FS, 10000, 23000).toFixed(1)}`);
