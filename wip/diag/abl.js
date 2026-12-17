'use strict';
// GTI lift-off (front, 4000 rpm hold) with whistle components zeroed one at a time: 4-10 kHz share and dB(A) jump.
// usage: node abl.js <root> [bov]
const path = require('node:path');
const B = require(path.resolve(process.argv[2], 'tools/lib/bench.js'));
const A = require(path.resolve(process.argv[2], 'tools/lib/analysis.js'));
const IK = B.ES.IK, GTI = B.specById('vw-golf-gti-mk7'), bov = process.argv[3] || 'recirc', flat = { dynamics: 0 };
const dbA = r => A.levelDbA(A.mid(r.L, r.R), B.FS);
const lift = () => {
  const b = B.open(GTI, { induction: GTI.induction.map(u => ({ ...u, bov })) }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 4000, pedal: 1 } });
  b.run(2.5); const before = b.run(0.5), after = b.run(0.5, { pedal: 0 });
  return `4-10k ${A.bandShareDb(A.mid(after.L, after.R), B.FS, 4000, 10000, 30, 23900).toFixed(1)} jump ${(dbA(after) - dbA(before)).toFixed(1)}`;
};
const keys = Object.keys(IK).filter(k => /^w[A-Z]/.test(k) && typeof IK[k] === 'number');
console.log(`${bov} all on: ${lift()}`);
for (const k of keys) { const o = IK[k]; IK[k] = 0; console.log(`${bov} ${k}=0: ${lift()}`); IK[k] = o; }
const old = {}; for (const k of keys) { old[k] = IK[k]; IK[k] = 0; } console.log(`${bov} all off: ${lift()}`); Object.assign(IK, old);
