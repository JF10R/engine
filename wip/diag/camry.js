// Why does the Camry report 0-100 = 0.00 s and top = 0 km/h? Trace a full-throttle standing start in drive mode.
const path = require('node:path'), root = process.argv[2], id = process.argv[3] || 'toyota-camry-a25a';
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', pedal: 0, brake: 0 } });
b.run(2.5);
b.run(0.2, { pedal: 0, brake: 1, runReset: 1 });
let c = { pedal: 1, brake: 0 };
for (let i = 0; i < 16; i++) { const tr = b.run(0.5, c).trace, t = tr[tr.length - 1]; c = undefined;
  console.log(`${((i + 1) * 0.5).toFixed(1)}s rpm ${t.rpm.toFixed(0)} v ${t.speed_kmh.toFixed(1)} gear ${t.gear} clutch ${t.clutch !== undefined ? t.clutch.toFixed(2) : '-'} slip ${t.slip !== undefined ? t.slip.toFixed(2) : '-'} tq ${t.torque_Nm.toFixed(0)} thr ${t.throttle.toFixed(2)} MAP ${t.map_kPa.toFixed(0)} running ${t.running} shifting ${t.shifting} tc ${t.tractionControl} t100 ${t.run && t.run.t100_s}`); }
