// Speed governor ("Bridé"): does it hold the speed smoothly or chop the throttle?
const path = require('node:path'), root = process.argv[2], type = process.argv[3] || 'auto';
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const base = B.specById('test-v8'), spec = { ...base, id: 'test-v8-gov-' + type, vehicle: { ...base.vehicle, limiter_kmh: 110, gearbox: { ...base.vehicle.gearbox, type } } };
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0, mic: 'rear' } });
b.run(2.5); b.run(0.5, { brake: 1, runReset: 1 });
const L = [], tr = []; let c = { pedal: 1, brake: 0 };
for (let s = 0; s < 12; s += 0.5) { const r = b.run(0.5, c); c = undefined; const m = A.mid(r.L, r.R); for (let i = 0; i < m.length; i++) L.push(m[i]); tr.push(...r.trace); }
const per = L.length / tr.length, dt = per / B.FS, db = x => 20 * Math.log10(Math.max(x, 1e-12));
const lev = tr.map((t, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) e += L[i] * L[i]; return db(Math.sqrt(e / (i1 - i0))); });
const i0 = tr.findIndex(t => t.speedLimited), from = i0 + Math.round(1.5 / dt), w = tr.slice(from), wl = lev.slice(from);
let dev = 0; for (let i = 6; i < wl.length - 6; i++) { const m = wl.slice(i - 6, i + 7).sort((x, y) => x - y); dev = Math.max(dev, Math.abs(wl[i] - m[6])); }
const mm = k => `${Math.min(...w.map(t => t[k])).toFixed(2)}..${Math.max(...w.map(t => t[k])).toFixed(2)}`;
console.log(`${spec.id} [${path.basename(root)}]: governor on at ${(i0 * dt).toFixed(2)} s; from 1.5 s later (${w.length} rows): speed ${mm('speed_kmh')} km/h, throttle ${mm('throttle')}, rpm ${mm('rpm')}, gears ${[...new Set(w.map(t => t.gear))].join(',')}, shifts ${w.filter((t, i) => i && t.shifting && !w[i - 1].shifting).length}, fuel-cut rows ${w.filter(t => t.fuelCut).length}, tcs rows ${w.filter(t => t.tcsActive).length}, level vs 270 ms median max ${dev.toFixed(1)} dB, level ${Math.min(...wl).toFixed(1)}..${Math.max(...wl).toFixed(1)} dBFS`);
const k0 = i0 - 2; console.log(tr.slice(k0, k0 + 70).filter((t, i) => i % 5 === 0).map((t, i) => `${((k0 + i * 5) * dt).toFixed(2)}s v ${t.speed_kmh.toFixed(1)} g${t.gear}${t.shifting ? 'S' : ' '} thr ${t.throttle.toFixed(2)} ${t.fuelCut ? 'F' : '-'} lev ${lev[k0 + i * 5].toFixed(1)}`).join('\n'));
