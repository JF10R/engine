'use strict';
// Atmo blow-off vent vs IK.bovNoise / IK.bovArea: GTI 9m jump (front, 4000 rpm hold) and I4 9e margins (5000 rpm).
// usage: node bov.js <root> "n,area" ...   (e.g. "0.3,0.25" "0.1,0.25")
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const A = require(path.join(ROOT, 'tools', 'lib', 'analysis.js'));
const ES = B.ES, IK = ES.IK, flat = { dynamics: 0 };
const GTI = B.specById('vw-golf-gti-mk7'), I4 = B.specById('test-i4');
const dbA = r => A.levelDbA(A.mid(r.L, r.R), B.FS);
const gti = bov => {
  const b = B.open(GTI, { induction: GTI.induction.map(u => ({ ...u, bov })) }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 4000, pedal: 1 } });
  b.run(2.5); const before = b.run(0.5), after = b.run(0.5, { pedal: 0 });
  return { jump: dbA(after) - dbA(before), high: A.bandShareDb(A.mid(after.L, after.R), B.FS, 4000, 10000, 30, 23900) };
};
const i4 = bov => {
  const b = B.open(I4, { induction: [{ type: 'turbo', count: 1, boost_kPa: 100, size: 0.5, bov }] }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 5000, pedal: 1 } }); b.run(3.5);
  const r = b.run(0.4, { pedal: 0 }); return A.bandPower(A.powerSpectrum(A.mid(r.L, r.R), B.FS), 1500, 9000);
};
const only = process.env.ONLY || 'gti,i4';
for (const arg of process.argv.slice(3)) {
  const [n, area] = arg.split(',').map(Number), old = { bovNoise: IK.bovNoise, bovArea: IK.bovArea };
  IK.bovNoise = n; IK.bovArea = area;
  let s = `n ${n} area ${area}`;
  if (only.includes('gti')) { const g = { recirc: gti('recirc'), atmo: gti('atmo'), none: gti('none') }; s += ` | GTI jump recirc ${g.recirc.jump.toFixed(1)} atmo ${g.atmo.jump.toFixed(1)} none ${g.none.jump.toFixed(1)} | 4-10k recirc ${g.recirc.high.toFixed(1)}`; }
  if (only.includes('i4')) { const a = i4('atmo'), rc = i4('recirc'), no = i4('none'); s += ` | 9e atmo/recirc ${A.dB(a / rc).toFixed(1)} atmo/none ${A.dB(a / no).toFixed(1)}`; }
  console.log(s);
  Object.assign(IK, old);
}
