// Camry in drive mode: idle 2.5 s, brake 0.2 s (run reset), then full throttle; fine trace around the stall.
const path = require('node:path'), root = process.argv[2], id = process.argv[3] || 'toyota-camry-a25a';
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } });
const line = (tag, t) => console.log(`${tag} rpm ${t.rpm.toFixed(0)} v ${t.speed_kmh.toFixed(1)} gear ${t.gear} clutch ${t.clutch.toFixed(2)} tq ${t.torque_Nm.toFixed(0)} thr ${t.throttle.toFixed(3)} MAP ${t.map_kPa.toFixed(0)} res ${t.residual.toFixed(2)} fuelCut ${t.fuelCut} limiter ${t.limiter} running ${t.running}`);
let tr = b.run(2.5).trace; line('idle end ', tr[tr.length - 1]);
tr = b.run(0.2, { pedal: 0, brake: 1, runReset: 1 }).trace; for (const t of tr.filter((_, i) => i % 4 === 0)) line('brake    ', t);
tr = b.run(0.6, { pedal: 1, brake: 0 }).trace; for (const t of tr.filter((_, i) => i % 3 === 0)) line('throttle ', t);
