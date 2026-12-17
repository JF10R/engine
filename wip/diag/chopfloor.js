'use strict';
// Launch chop figure of gate 8o for several smoothing lengths, with traction control on and off: finds the floor
// that the firing pulses alone give to a per-row level. usage: node chopfloor.js <tree root>
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const V8 = B.specById('test-v8'), I4 = B.specById('test-i4');
const twin = (id, type) => ({ ...V8, id, vehicle: { ...V8.vehicle, gearbox: { ...V8.vehicle.gearbox, type } } });
const DT = 4 * B.BLOCK / B.FS, rows = s => Math.round(s / DT);

function listen(spec, seconds, extra) {
  const b = B.open(spec, {}, { controls: { loadMode: 'drive', mic: 'rear', ...extra } }); b.run(2.5);
  b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
  const tr = [], en = [];
  for (let t = 0, ctl = { pedal: 1, brake: 0 }; t < seconds; t += 0.5, ctl = undefined) {
    const r = b.run(0.5, ctl), per = r.L.length / r.trace.length;
    r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } en.push(e / (i1 - i0)); });
    tr.push(...r.trace);
  }
  return { tr, en };
}
// level over `n` rows (centred), then the largest gap to the median of the `half` rows each side
function chop(en, n, half) {
  const h = (n - 1) / 2, lev = en.map((_, i) => { let s = 0, c = 0; for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < en.length) { s += en[j]; c++; } return 10 * Math.log10(Math.max(s / c, 1e-24)); });
  let d = 0, at = 0;
  for (let i = half; i < lev.length - half; i++) { const w = lev.slice(i - half, i + half + 1).sort((x, y) => x - y), g = Math.abs(lev[i] - w[half]); if (g > d) { d = g; at = i; } }
  return { d, at };
}
console.log(`tree ${ROOT} | row ${(DT * 1000).toFixed(2)} ms`);
for (const [spec, label] of [[V8, 'v8 auto'], [twin('test-v8-dct', 'dct'), 'v8 dct'], [twin('test-v8-manual', 'manual'), 'v8 manual'], [I4, 'i4 manual']]) {
  for (const tcs of [true, false]) {
    let out; try { out = listen(spec, 4, { tcs }); } catch (x) { console.log(`${label} tcs ${tcs}: ERREUR ${x.message}`); continue; }
    const { tr, en } = out, up = tr.findIndex((t, i) => i && t.shifting && !tr[i - 1].shifting && t.gear > tr[i - 1].gear), end = up > 0 ? up : rows(3);
    const seg = en.slice(rows(0.1), end), st = tr.slice(rows(0.1), end);
    const f = (n, half) => { const c = chop(seg, n, half), t = st[c.at] || {}; return `${c.d.toFixed(1).padStart(5)} dB at ${((c.at + rows(0.1)) * DT).toFixed(2)} s (rpm ${(t.rpm || 0).toFixed(0)}, thr ${(t.throttle || 0).toFixed(2)}, slip ${(t.slip || 0).toFixed(2)}${t.fuelCut ? ', CUT' : ''}${t.limiter ? ', LIM' : ''})`; };
    console.log(`${label.padEnd(10)} tcs ${String(tcs).padEnd(5)} first gear ${(end * DT).toFixed(2)} s | 1 row/13: ${f(1, 6)} | 3 rows/25: ${f(3, 12)} | 5 rows/25: ${f(5, 12)}`);
  }
}
