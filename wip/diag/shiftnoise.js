// Is there a click or burst in the audio when the gearbox shifts or the traction control acts?
// Full-throttle run through the gears; 5 ms frames; compares shift / traction-control frames with plain full-throttle frames.
const path = require('node:path'), root = process.argv[2], type = process.argv[3] || 'auto', mic = process.argv[4] || 'rear';
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const V8 = B.specById('test-v8'), spec = { ...V8, id: 'test-v8-' + type, vehicle: { ...V8.vehicle, gearbox: { ...V8.vehicle.gearbox, type } } };
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0, mic } });
b.run(2.5); b.run(0.5, { brake: 1, runReset: 1 });
const L = [], tr = []; let c = { pedal: 1, brake: 0 };
for (let s = 0; s < 14; s += 0.5) { const r = b.run(0.5, c); c = undefined; const m = A.mid(r.L, r.R); for (let i = 0; i < m.length; i++) L.push(m[i]); tr.push(...r.trace); }
const FS = B.FS, N = 240, frames = Math.floor(L.length / N), per = L.length / tr.length;   // samples per trace entry
// one-pole high-pass at 5 kHz to isolate clicks
const hp = new Float64Array(L.length); { const a = Math.exp(-2 * Math.PI * 5000 / FS); let lp = 0; for (let i = 0; i < L.length; i++) { lp += (1 - a) * (L[i] - lp); hp[i] = L[i] - lp; } }
const rows = [];
for (let f = 0; f < frames; f++) { let e = 0, h = 0, step = 0, pk = 0; for (let i = f * N; i < (f + 1) * N; i++) { e += L[i] * L[i]; h += hp[i] * hp[i]; if (i) step = Math.max(step, Math.abs(L[i] - L[i - 1])); pk = Math.max(pk, Math.abs(L[i])); }
  const t = tr[Math.min(tr.length - 1, Math.floor((f + 0.5) * N / per))]; rows.push({ f, rms: Math.sqrt(e / N), hf: Math.sqrt(h / N), step, pk, shifting: t.shifting, tcs: t.tcsActive, gear: t.gear, rpm: t.rpm, v: t.speed_kmh, thr: t.throttle, fuelCut: t.fuelCut }); }
const near = (f, key, k) => { for (let d = -k; d <= k; d++) { const r = rows[f + d]; if (r && r[key]) return true; } return false; };
const plain = rows.filter(r => r.v > 20 && !near(r.f, 'shifting', 40) && !near(r.f, 'tcs', 40));
const med = (a, k) => { const s = a.map(x => x[k]).sort((x, y) => x - y); return s[s.length >> 1]; }, p99 = (a, k) => { const s = a.map(x => x[k]).sort((x, y) => x - y); return s[Math.floor(s.length * 0.99)]; };
const db = x => 20 * Math.log10(Math.max(x, 1e-12));
console.log(`${spec.id} mic ${mic}: plain full-throttle frames ${plain.length}: rms ${db(med(plain, 'rms')).toFixed(1)} dBFS, HF(>5k) median ${db(med(plain, 'hf')).toFixed(1)} / 99th ${db(p99(plain, 'hf')).toFixed(1)} dBFS, step median ${med(plain, 'step').toFixed(4)} / 99th ${p99(plain, 'step').toFixed(4)}`);
let i = 0, n = 0;
while (i < rows.length && n < 7) { if (rows[i].shifting && !(rows[i - 1] && rows[i - 1].shifting)) { n++; let j = i; while (rows[j] && rows[j].shifting) j++;
    const w = rows.slice(Math.max(0, i - 4), j + 30), worst = w.reduce((a, r) => (r.hf > a.hf ? r : a)), ws = w.reduce((a, r) => (r.step > a.step ? r : a)), lo = Math.min(...w.map(r => r.rms)), hi = Math.max(...w.map(r => r.rms));
    console.log(`  shift to gear ${rows[j] ? rows[j].gear : '?'} at ${rows[i].v.toFixed(0)} km/h, ${((j - i) * N / FS * 1000).toFixed(0)} ms: HF peak ${db(worst.hf).toFixed(1)} dBFS (${((worst.f - i) * 5)} ms from start, ${(db(worst.hf) - db(med(plain, 'hf'))).toFixed(1)} dB over plain), largest step ${ws.step.toFixed(4)} (${(ws.step / p99(plain, 'step')).toFixed(1)}x the plain 99th), rms ${db(lo).toFixed(1)}..${db(hi).toFixed(1)} dBFS, peak ${Math.max(...w.map(r => r.pk)).toFixed(2)}`); i = j; } i++; }
const tc = rows.filter(r => r.tcs); if (tc.length) console.log(`  traction control frames ${tc.length}: HF 99th ${db(p99(tc, 'hf')).toFixed(1)} dBFS, step 99th ${p99(tc, 'step').toFixed(4)}, rms median ${db(med(tc, 'rms')).toFixed(1)} dBFS, throttle ${Math.min(...tc.map(r => r.thr)).toFixed(2)}..${Math.max(...tc.map(r => r.thr)).toFixed(2)}`);
