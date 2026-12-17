// Camry in drive mode: trace from engine start, to find when it stops.
const path = require('node:path'), root = process.argv[2], id = process.argv[3] || 'toyota-camry-a25a', mode = process.argv[4] || 'drive';
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: mode, shiftMode: 'auto', pedal: 0, brake: 0 } });
const line = (tag, t) => console.log(`${tag} rpm ${t.rpm.toFixed(0)} v ${t.speed_kmh !== undefined ? t.speed_kmh.toFixed(1) : '-'} gear ${t.gear} clutch ${t.clutch !== undefined ? t.clutch.toFixed(2) : '-'} tq ${t.torque_Nm.toFixed(0)} thr ${t.throttle.toFixed(3)} MAP ${t.map_kPa.toFixed(0)} res ${t.residual.toFixed(2)} running ${t.running}`);
for (let i = 0; i < 12; i++) { const tr = b.run(0.25).trace; line(`${((i + 1) * 0.25).toFixed(2)}s`, tr[tr.length - 1]); }
