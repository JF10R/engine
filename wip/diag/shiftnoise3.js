// Numbers for the "little noises": traction control at launch and every upshift, over the full trace.
const path = require('node:path'), root = process.argv[2], type = process.argv[3] || 'auto', id = process.argv[4] || 'test-v8';
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const base = B.specById(id), spec = { ...base, id: id + '-' + type, vehicle: { ...base.vehicle, gearbox: { ...base.vehicle.gearbox, type } } };
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0, mic: 'rear' } });
b.run(2.5); b.run(0.5, { brake: 1, runReset: 1 });
const L = [], tr = []; let c = { pedal: 1, brake: 0 };
for (let s = 0; s < 16; s += 0.5) { const r = b.run(0.5, c); c = undefined; const m = A.mid(r.L, r.R); for (let i = 0; i < m.length; i++) L.push(m[i]); tr.push(...r.trace); }
const per = L.length / tr.length, dt = per / B.FS, db = x => 20 * Math.log10(Math.max(x, 1e-12));
const lev = tr.map((t, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) e += L[i] * L[i]; return db(Math.sqrt(e / (i1 - i0))); });   // level per telemetry row (about 21 ms)
const mean = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), n = s => Math.round(s / dt);
const starts = []; tr.forEach((t, i) => { if (i && t.shifting && !tr[i - 1].shifting) starts.push(i); });
// launch: from 0.1 s to the first shift
const la = tr.slice(n(0.1), starts[0] || n(3)), ll = lev.slice(n(0.1), starts[0] || n(3));
let rev = 0, dir = 0, ext = la[0].throttle; for (const t of la) { if (dir >= 0 && t.throttle < ext - 0.15) { dir = -1; rev++; ext = t.throttle; } else if (dir <= 0 && t.throttle > ext + 0.15) { dir = 1; rev++; ext = t.throttle; } else if ((dir >= 0 && t.throttle > ext) || (dir <= 0 && t.throttle < ext)) ext = t.throttle; }
let hunt = 0; for (let i = 0; i < la.length; i++) for (let j = i + 1; j < Math.min(la.length, i + n(0.15)); j++) hunt = Math.max(hunt, 1 - la[j].rpm / la[i].rpm);
let dev = 0; for (let i = 6; i < ll.length - 6; i++) { const w = ll.slice(i - 6, i + 7).sort((x, y) => x - y); dev = Math.max(dev, Math.abs(ll[i] - w[6])); }
console.log(`${spec.id} [${path.basename(root)}] launch ${(la.length * dt).toFixed(2)} s: tcs rows ${la.filter(t => t.tcsActive).length}/${la.length}, fuel-cut rows ${la.filter(t => t.fuelCut && !t.limiter).length}, throttle ${Math.min(...la.map(t => t.throttle)).toFixed(2)}..${Math.max(...la.map(t => t.throttle)).toFixed(2)}, reversals(>0.15) ${rev} = ${(rev / (la.length * dt)).toFixed(1)}/s, worst rpm fall in 0.15 s ${(hunt * 100).toFixed(0)} %, level vs 270 ms median: max ${dev.toFixed(1)} dB, slip mean ${mean(la.map(t => t.slip)).toFixed(2)}; 0-100 ${tr[tr.length - 1].run.t100_s}`);
for (const i of starts) {
  if (!(tr[i].gear > tr[i - 1].gear)) continue;
  let j = i; while (tr[j] && tr[j].shifting) j++;
  const w = tr.slice(i, j + n(0.3)), wl = lev.slice(i, j + n(0.3)), pre = mean(lev.slice(i - n(0.1), i)), post = mean(lev.slice(j + n(0.4), j + n(0.6)));
  const tcsBefore = tr.slice(i - n(0.1), i).some(t => t.tcsActive), tcsIn = w.some(t => t.tcsActive);
  console.log(`  ${tr[i - 1].gear}->${tr[i].gear} at ${tr[i].speed_kmh.toFixed(0)} km/h, ${((j - i) * dt * 1000).toFixed(0)} ms: tcs before ${tcsBefore ? 'yes' : 'no'} / during+0.3s ${tcsIn ? 'YES' : 'no'}, peak slip ${Math.max(...w.map(t => t.slip)).toFixed(2)} (before ${tr[i - 1].slip.toFixed(2)}), throttle before ${tr[i - 1].throttle.toFixed(2)} min ${Math.min(...w.map(t => t.throttle)).toFixed(2)}, cut rows ${w.filter(t => t.fuelCut).length}, level before ${pre.toFixed(1)} min ${Math.min(...wl).toFixed(1)} max ${Math.max(...wl).toFixed(1)} steady-after ${post.toFixed(1)} dBFS => burst ${(Math.max(...wl) - Math.max(pre, post)).toFixed(1)} dB, dip ${(Math.min(pre, post) - Math.min(...wl)).toFixed(1)} dB`);
}
