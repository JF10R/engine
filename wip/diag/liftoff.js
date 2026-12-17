// Drive mode: full throttle up to a speed, then lift off for 12 s. Prints rpm, gear shown, and the gear implied by rpm/speed.
const path = require('node:path'), root = process.argv[2], id = process.argv[3], vLift = +(process.argv[4] || 200);
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById(id), g = spec.vehicle.gearbox;
const tyre = /(\d+)\/(\d+)R(\d+)/.exec(spec.vehicle.tire), R = (+tyre[3] * 25.4 / 2 + +tyre[1] * +tyre[2] / 100) / 1000;
const implied = t => { if (t.speed_kmh < 3) return '-'; const ratio = t.rpm * 2 * Math.PI / 60 / (t.speed_kmh / 3.6 / R) / g.final; let best = 0; g.ratios.forEach((r, i) => { if (Math.abs(r - ratio) < Math.abs(g.ratios[best] - ratio)) best = i; }); return `${best + 1} (x${(ratio / g.ratios[best]).toFixed(2)})`; };
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } });
b.run(2.5); b.run(0.3, { brake: 1, runReset: 1 });
let c = { pedal: 1, brake: 0 }, t;
for (let s = 0; s < 60; s += 0.5) { const tr = b.run(0.5, c).trace; c = undefined; t = tr[tr.length - 1]; if (t.speed_kmh >= vLift) break; }
console.log(`${id} (${g.type}, ${g.ratios.length} gears): at lift ${t.speed_kmh.toFixed(0)} km/h, gear ${t.gear}, ${t.rpm.toFixed(0)} rpm`);
c = { pedal: 0 };
for (let i = 0; i < 48; i++) { const tr = b.run(0.25, c).trace; c = undefined; t = tr[tr.length - 1];
  console.log(`+${((i + 1) * 0.25).toFixed(2)}s v ${t.speed_kmh.toFixed(0).padStart(3)} rpm ${t.rpm.toFixed(0).padStart(5)} gear ${t.gear}/${t.gearCount} implied ${implied(t).padEnd(9)} clutch ${t.clutch.toFixed(2)} shifting ${t.shifting ? 1 : 0} fuelCut ${t.fuelCut ? 1 : 0} tq ${t.torque_Nm.toFixed(0).padStart(4)} accel ${t.accel_g.toFixed(2)} MAP ${t.map_kPa.toFixed(0)}`); }
