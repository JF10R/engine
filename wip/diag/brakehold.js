// Idle in drive on a held brake: engine speed, converter load and manifold pressure over 4 s.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
for (const id of process.argv.slice(3)) {
  const spec = B.specById(id), g = spec.vehicle.gearbox;
  const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } });
  let tr = b.run(2.5).trace, t = tr[tr.length - 1];
  if (!global.keysShown) { console.log('telemetry keys:', Object.keys(t).join(' ')); global.keysShown = 1; }
  let line = `${id} (${g.type}, idle ${spec.idle}) creep: ${t.rpm.toFixed(0)} rpm ${t.speed_kmh.toFixed(1)} km/h MAP ${t.map_kPa.toFixed(0)} Tc ${(t.clutchTorque_Nm ?? t.T_clutch ?? NaN).toFixed ? (t.clutchTorque_Nm ?? t.T_clutch ?? NaN).toFixed(0) : '?'}`;
  for (let i = 0; i < 8; i++) { tr = b.run(0.5, i ? undefined : { brake: 1, runReset: 1 }).trace; t = tr[tr.length - 1]; const lo = Math.min(...tr.map(x => x.rpm));
    line += ` | ${(0.5 * (i + 1)).toFixed(1)}s min ${lo.toFixed(0)} end ${t.rpm.toFixed(0)} MAP ${t.map_kPa.toFixed(0)} thr ${t.throttle.toFixed(3)} tq ${t.torque_Nm.toFixed(0)}${t.running ? '' : ' STOPPED'}`; }
  console.log(line);
}
