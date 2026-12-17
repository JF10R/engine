// Timeline around the first upshift and during the traction-control phase: what the sound does, frame by frame.
const path = require('node:path'), root = process.argv[2], type = process.argv[3] || 'auto';
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const V8 = B.specById('test-v8'), spec = { ...V8, id: 'test-v8-' + type, vehicle: { ...V8.vehicle, gearbox: { ...V8.vehicle.gearbox, type } } };
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0, mic: 'rear' } });
b.run(2.5); b.run(0.5, { brake: 1, runReset: 1 });
const L = [], tr = []; let c = { pedal: 1, brake: 0 };
for (let s = 0; s < 6; s += 0.5) { const r = b.run(0.5, c); c = undefined; const m = A.mid(r.L, r.R); for (let i = 0; i < m.length; i++) L.push(m[i]); tr.push(...r.trace); }
if (process.argv[4] === 'keys') { console.log(Object.keys(tr[0]).join(' ')); process.exit(0); }
const per = L.length / tr.length, db = x => 20 * Math.log10(Math.max(x, 1e-12));
const rms = (i0, i1) => { let e = 0, pk = 0; for (let i = Math.max(0, i0); i < Math.min(L.length, i1); i++) { e += L[i] * L[i]; pk = Math.max(pk, Math.abs(L[i])); } return [Math.sqrt(e / Math.max(1, i1 - i0)), pk]; };
const row = k => { const t = tr[k], [r, pk] = rms(Math.round(k * per), Math.round((k + 1) * per)); return `${(k * per / B.FS).toFixed(3)}s g${t.gear} ${t.shifting ? 'SHIFT' : '     '} ${t.tcsActive ? 'TCS' : '   '} cl ${(+t.clutch).toFixed(2)} rpm ${t.rpm.toFixed(0).padStart(5)} thr ${(+t.throttle).toFixed(2)} map ${(t.map_kPa || 0).toFixed(0).padStart(3)} tq ${(t.torque_Nm || 0).toFixed(0).padStart(5)} cut ${t.fuelCut ? 'F' : '-'}${t.limiter ? 'L' : '-'} spl ${(t.spl_dB || 0).toFixed(1)} slip ${(+t.slip).toFixed(2)} rms ${db(r).toFixed(1)} pk ${pk.toFixed(3)}`; };
const s0 = tr.findIndex((t, i) => i && t.shifting && !tr[i - 1].shifting);
console.log(`== ${spec.id}: first upshift`); for (let k = s0 - 4; k < s0 + 60; k += (k < s0 + 44 ? 2 : 4)) if (tr[k]) console.log(row(k));
const t0 = tr.findIndex(t => t.tcsActive);
console.log(`== ${spec.id}: traction control from ${t0}`); for (let k = Math.max(0, t0 - 2); k < t0 + 70; k += 3) if (tr[k]) console.log(row(k));
