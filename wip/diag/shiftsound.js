'use strict';
// What a gear change sounds like: level before, deepest hole during the change, loudest moment in the 200 ms after,
// level once settled, per shift; plus the level row by row around the first shifts. Upshifts at full throttle, then
// lift and brake for the downshifts. usage: node shiftsound.js <tree root> [ids...]   env DYN=0 (flat), INERTIA, ROWS=1 (print rows), MODE=manual
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const DT = 4 * B.BLOCK / B.FS, rows = s => Math.round(s / DT);
const med = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
console.log(`tree ${ROOT} features ${JSON.stringify(B.ES.features)} | dynamics ${process.env.DYN === undefined ? 'page default' : process.env.DYN}`);
for (const id of process.argv.slice(3)) {
  let s = B.specById(id); if (process.env.INERTIA === 'default') { s = { ...s }; delete s.inertia_kgm2; } else if (process.env.INERTIA) s = { ...s, inertia_kgm2: +process.env.INERTIA };
  const controls = { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0, mic: 'rear', launch: false };
  if (process.env.DYN !== undefined) controls.dynamics = +process.env.DYN;
  const tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
  if (process.env.K) Object.assign(B.ES.K, JSON.parse(process.env.K));
  const b = B.open(s, tune, { controls });
  b.run(2.5); b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
  const tr = [], lev = [], pk = [];
  const go = (sec, ctl) => { for (let t = 0; t < sec; t += 0.5, ctl = undefined) { const r = b.run(0.5, ctl), per = r.L.length / r.trace.length;
    r.trace.forEach((x, k) => { let e = 0, p = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; if (Math.abs(m) > p) p = Math.abs(m); } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); pk.push(20 * Math.log10(Math.max(p, 1e-12))); });
    tr.push(...r.trace); } };
  go(+process.env.UPONLY || 9, { pedal: 1, brake: 0 });             // upshifts at full throttle
  if (process.env.UPONLY) { go(0, {}); } else { go(1.5, { pedal: 0, brake: 0 });           // lift
  go(6, { pedal: 0, brake: 0.6 }); }          // brake: downshifts
  const g = s.vehicle.gearbox;
  console.log(`\n${id}: ${g.type}${g.quickshift ? ' quickshift ' + g.quickshift : ''}, inertia ${s.inertia_kgm2 || 'default'}`);
  let shown = 0; const shownBy = {};
  for (let i = 1; i < tr.length; i++) if (tr[i].shifting && !tr[i - 1].shifting) {
    let j = i; while (j < tr.length && tr[j].shifting) j++;
    const before = med(lev.slice(Math.max(0, i - 30), i - 3)), hole = Math.min(...lev.slice(i, j + 1)), after = Math.max(...lev.slice(j, j + rows(0.2))), settled = med(lev.slice(j + 30, j + 60));
    const pkB = Math.max(...pk.slice(Math.max(0, i - 30), i - 3)), pkA = Math.max(...pk.slice(i, j + rows(0.2)));
    const g0 = tr[i - 1].gear, g1 = tr[Math.min(j, tr.length - 1)].gear;
    console.log(`  ${g0}->${g1} at ${(i * DT).toFixed(2)} s, pedal ${tr[i].pedal.toFixed(1)}, ${((j - i) * DT * 1000).toFixed(0)} ms | level before ${before.toFixed(1)} dBFS | hole ${(hole - before).toFixed(1)} dB | loudest after ${(after - before).toFixed(1)} dB vs before, ${(after - settled).toFixed(1)} vs settled | sample peak ${(pkA - pkB).toFixed(1)} dB vs before | rpm ${tr[i - 1].rpm.toFixed(0)} -> ${tr[Math.min(j, tr.length - 1)].rpm.toFixed(0)}`);
    const dir = g1 > g0 ? 'up' : 'dn'; shownBy[dir] = (shownBy[dir] || 0) + 1;
    if (process.env.STEMS && shownBy[dir] <= +process.env.STEMS) { const d = x => (20 * Math.log10(Math.max(x, 1e-9))).toFixed(0).padStart(4);
      console.log('     row: ms from start | out dB vs before | exhaust intake mech (dB re 1 Pa) | rpm thr map clutch cut');
      for (let k = i - 3; k < Math.min(tr.length, j + 14); k += (k >= i - 3 && k < j + 4) ? 1 : 2) { const r = tr[k], st = r.stemRms; console.log(`       ${String(Math.round((k - i) * DT * 1000)).padStart(5)} | ${(lev[k] - before).toFixed(0).padStart(4)} | ${d(st.exhaust)} ${d(st.intake)} ${d(st.mech)} | ${Math.round(r.rpm)} ${r.throttle.toFixed(2)} ${Math.round(r.map_kPa)} ${(+r.clutch).toFixed(2)} egt ${Math.round(r.egt_K)} bp ${Math.round(r.backpressure_kPa)} air ${Math.round(r.airflow_gps)} ${r.fuelCut ? 'cut' : ''}${r.shifting ? ' *' : ''}`); } }
    if (process.env.ROWS && shown++ < +process.env.ROWS) { let out = '     rows (10.7 ms each, dB vs before; * = shifting; c = cut): '; for (let k = i - 4; k < Math.min(tr.length, j + 22); k++) out += `${(lev[k] - before).toFixed(0)}${tr[k].shifting ? '*' : ''}${tr[k].fuelCut ? 'c' : ''} `; console.log(out); }
  }
}
