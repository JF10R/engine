'use strict';
// Brake-held start (gas floored on the brake for 1 s, then released): throttle reversals, acceleration hunting, rpm dip
// and level chop until the first upshift, with traction control on and off. usage: node brakestart.js <tree root> [ids...]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const DT = 4 * B.BLOCK / B.FS, rows = s => Math.round(s / DT);
function chop(lev) { let d = 0; for (let i = 6; i < lev.length - 6; i++) { const w = lev.slice(i - 6, i + 7).sort((x, y) => x - y); d = Math.max(d, Math.abs(lev[i] - w[6])); } return d; }
function swings(a, min) { let k = 0, dir = 0, ext = a[0]; for (const x of a) { if (dir >= 0 && x < ext - min) { dir = -1; k++; ext = x; } else if (dir <= 0 && x > ext + min) { dir = 1; k++; ext = x; } else if (dir >= 0 ? x > ext : x < ext) ext = x; } return k; }
function listen(spec, seconds, controls, hold) {
  const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0, mic: 'rear', ...controls } }), tr = [], lev = [];
  b.run(2.5); b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
  let rel = null; if (hold) rel = b.run(hold, { pedal: 1, brake: 1 }).trace.pop();
  for (let t = 0, ctl = { pedal: 1, brake: 0 }; t < seconds; t += 0.5, ctl = undefined) {
    const r = b.run(0.5, ctl), per = r.L.length / r.trace.length;
    r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
    tr.push(...r.trace);
  }
  return { tr, lev, rel };
}
const variant = (id, type, lc) => { const s = B.specById(id), v = { ...s.vehicle, gearbox: { ...s.vehicle.gearbox, type: type || s.vehicle.gearbox.type } }; if (lc) v.launchControl = { rpm: lc }; return { ...s, vehicle: v }; };
const CASES = process.env.NOSYN ? [] : [['test-v8 auto', variant('test-v8'), {}], ['test-v8 auto LC', variant('test-v8', null, 3500), { launch: true }], ['test-v8 dct', variant('test-v8', 'dct'), {}], ['test-v8 dct LC', variant('test-v8', 'dct', 3500), { launch: true }], ['test-v8 manual', variant('test-v8', 'manual'), {}], ['test-i4', variant('test-i4'), {}]];
for (const id of process.argv.slice(3)) { let s = B.specById(id); if (process.env.INERTIA) s = { ...s, inertia_kgm2: +process.env.INERTIA }; CASES.push([id + (s.vehicle.launchControl ? ' LC' : ''), s, s.vehicle.launchControl ? { launch: true } : {}]); }
console.log(`tree ${ROOT}`);
for (const [name, spec, controls] of CASES) for (const hold of [1, 0]) {
  const out = [];
  for (const tcs of [true, false]) {
    const { tr, lev, rel } = listen(spec, 3, { ...controls, tcs }, hold), up = tr.findIndex((t, i) => i && t.shifting && !tr[i - 1].shifting), end = up > 0 ? up : rows(2.5), la = tr.slice(0, end);
    const g = la.slice(rows(0.3)).map(t => t.accel_g), med = [...g].sort((x, y) => x - y)[g.length >> 1] || 0, r0 = rel ? rel.rpm : la[0].rpm;
    let fall = 0; for (let i = 0; i < la.length; i++) for (let j = i + 1; j < Math.min(la.length, i + rows(0.15)); j++) fall = Math.max(fall, 1 - la[j].rpm / la[i].rpm);
    out.push(`tcs ${tcs ? 'on ' : 'off'}: swings ${swings(la.map(t => t.throttle), 0.15)} thr min ${Math.min(...la.map(t => t.throttle)).toFixed(2)} | g min ${Math.min(...g).toFixed(2)} med ${med.toFixed(2)} | rpm ${r0.toFixed(0)} dip ${(Math.min(...la.slice(0, rows(0.5)).map(t => t.rpm)) / r0 * 100).toFixed(0)} % fall ${(fall * 100).toFixed(0)} % | chop ${chop(lev.slice(rows(0.1), end)).toFixed(1)} dB | cut ${la.filter(t => t.fuelCut && !t.limiter).length} lim ${la.filter(t => t.limiter).length} | slip max ${Math.max(...la.slice(rows(0.3)).map(t => t.slip)).toFixed(2)} | ${(la.length * DT).toFixed(1)} s`);
  }
  console.log(`${name.padEnd(16)} ${hold ? 'brake-held' : 'from rest '}  ${out.join('\n' + ' '.repeat(29))}`);
}
