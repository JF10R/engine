'use strict';
// Full-throttle run from rest: gear used over time, top speed, and what each upshift costs (time without drive, rpm drop).
// usage: node bikeshift.js <tree root> <seconds> [ids...]   env RATIOS="a,b,c,d,e,f;final" overrides the gearbox, INERTIA sets spec.inertia_kgm2
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]), SEC = +process.argv[3] || 30;
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const DT = 4 * B.BLOCK / B.FS;
console.log(`tree ${ROOT}  features ${JSON.stringify(B.ES.features)}`);
for (const id of process.argv.slice(4)) {
  let s = B.specById(id);
  if (process.env.RATIOS) { const [r, f] = process.env.RATIOS.split(';'); s = { ...s, vehicle: { ...s.vehicle, gearbox: { ...s.vehicle.gearbox, ratios: r.split(',').map(Number), final: +f } } }; }
  if (process.env.INERTIA) s = { ...s, inertia_kgm2: +process.env.INERTIA };
  const b = B.open(s, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0, mic: 'rear', launch: false } });
  b.run(2.5); b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
  const tr = [], lev = [];
  for (let t = 0, ctl = { pedal: 1, brake: 0 }; t < SEC; t += 0.5, ctl = undefined) {
    const r = b.run(0.5, ctl), per = r.L.length / r.trace.length;
    r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
    tr.push(...r.trace);
  }
  // largest departure of the level from its 140 ms median, between rows a and b (the same measure as gate 8o)
  const chop = (a, z) => { let d = 0; for (let i = Math.max(6, a); i < Math.min(lev.length - 6, z); i++) { const w = lev.slice(i - 6, i + 7).sort((x, y) => x - y); d = Math.max(d, Math.abs(lev[i] - w[6])); } return d; };
  const keys = Object.keys(tr[0]).join(' ');
  const g = s.vehicle.gearbox;
  console.log(`\n${id}: ${g.ratios.length} ratios ${g.ratios.join(' ')} final ${g.final} quickshift ${g.quickshift || 'none'}  inertia ${s.inertia_kgm2 || 'default'}`);
  if (process.env.KEYS) console.log('trace keys: ' + keys);
  let v100 = null; for (let i = 0; i < tr.length; i++) if (tr[i].speed_kmh >= 100) { v100 = i * DT; break; }
  const vmax = Math.max(...tr.map(t => t.speed_kmh)), last = tr[tr.length - 1];
  console.log(`  0-100 ${v100 === null ? 'never' : v100.toFixed(2) + ' s'} | max ${vmax.toFixed(0)} km/h | end: gear ${last.gear} at ${last.rpm.toFixed(0)} rpm, ${last.speed_kmh.toFixed(0)} km/h | peak rpm ${Math.max(...tr.map(t => t.rpm)).toFixed(0)}`);
  // each upshift: rows flagged shifting, rpm before and after, lowest acceleration, rows with the ignition or fuel cut
  for (let i = 1; i < tr.length; i++) if (tr[i].shifting && !tr[i - 1].shifting) {
    let j = i; while (j < tr.length && tr[j].shifting) j++;
    const seg = tr.slice(i, j), before = tr[i - 1], after = tr[Math.min(j, tr.length - 1)];
    let k = j; while (k < tr.length && tr[k].accel_g < 0.8 * before.accel_g && k < j + 60) k++;   // back to 80 % of the pull before
    console.log(`  ${before.gear}->${after.gear} at ${(i * DT).toFixed(2)} s ${before.speed_kmh.toFixed(0)} km/h: shifting ${(seg.length * DT * 1000).toFixed(0)} ms, pull back after ${((k - i) * DT * 1000).toFixed(0)} ms | rpm ${before.rpm.toFixed(0)} -> ${after.rpm.toFixed(0)} | g before ${before.accel_g.toFixed(2)} min ${Math.min(...seg.map(t => t.accel_g)).toFixed(2)} | cut rows ${seg.filter(t => t.fuelCut || t.ignCut).length}/${seg.length} | level strays ${chop(i - 20, k + 20).toFixed(1)} dB (steady before: ${chop(i - 60, i - 20).toFixed(1)})`);
  }
}
