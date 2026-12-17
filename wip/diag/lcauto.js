'use strict';
// Brake-torque launch of a converter automatic with launch control: the hold, then the first 1.2 s after the release.
// usage: node lcauto.js <tree root> [engine id | test-v8] [launch rpm for a synthetic car]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const id = process.argv[3] || 'test-v8', base = B.specById(id);
const spec = base.vehicle.launchControl ? base : { ...base, id: id + '-lc', vehicle: { ...base.vehicle, launchControl: { rpm: Number(process.argv[4] || 3500) } } };
const DT = 4 * B.BLOCK / B.FS;
for (const launch of [true, false]) {
  const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0, launch } });
  b.run(2.5); b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
  const hold = b.run(2.5, { pedal: 1, brake: 1 }).trace.slice(90), rel = hold[hold.length - 1];
  const go = b.run(1.2, { brake: 0 }).trace;
  const keys = Object.keys(rel).filter(k => typeof rel[k] === 'number' || typeof rel[k] === 'boolean');
  console.log(`${spec.id} | ${spec.vehicle.gearbox.type} | launch ${launch} | hold ${Math.min(...hold.map(t => t.rpm)).toFixed(0)}-${Math.max(...hold.map(t => t.rpm)).toFixed(0)} rpm launchActive ${rel.launchActive} | keys ${keys.join(' ')}`);
  for (let i = 0; i < go.length; i += 6) { const t = go[i]; console.log(`  t ${(i * DT).toFixed(2)}  rpm ${t.rpm.toFixed(0).padStart(5)}  v ${t.speed_kmh.toFixed(1).padStart(5)}  slip ${(t.slip ?? NaN).toFixed(2).padStart(5)}  thr ${(t.throttle ?? NaN).toFixed(2)}  tq ${(t.torque_Nm ?? NaN).toFixed(0).padStart(5)}  g ${(t.accel_g ?? NaN).toFixed(2)}  tcs ${t.tcsActive ? 1 : 0} lim ${t.limiter ? 1 : 0} cut ${t.fuelCut ? 1 : 0} gear ${t.gear}`); }
  const more = b.run(8).trace.find(t => t.run.t100_s > 0);
  console.log(`  dip ${(Math.min(...go.slice(0, Math.round(0.5 / DT)).map(t => t.rpm)) / rel.rpm * 100).toFixed(0)} % of ${rel.rpm.toFixed(0)} | 0-100 ${more ? more.run.t100_s : 'n/a'} s`);
}
