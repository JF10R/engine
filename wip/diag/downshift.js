// Drive mode: accelerate, lift (or brake) and print the telemetry around each downshift: is there a throttle blip, does rpm meet the new gear?
// usage: node downshift.js <root> <id> <speed at lift> <brake 0..1>
const path = require('node:path'), root = process.argv[2], id = process.argv[3], vLift = +process.argv[4], brake = +process.argv[5];
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById(id), g = spec.vehicle.gearbox;
const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } });
b.run(2.5); b.run(0.3, { brake: 1, runReset: 1 });
let c = { pedal: 1, brake: 0 }, t;
for (let s = 0; s < 60; s += 0.25) { const tr = b.run(0.25, c).trace; c = undefined; t = tr[tr.length - 1]; if (t.speed_kmh >= vLift) break; }
console.log(`${id} (${g.type}): lift at ${t.speed_kmh.toFixed(0)} km/h in gear ${t.gear}, ${t.rpm.toFixed(0)} rpm, brake ${brake}`);
const all = []; c = { pedal: 0, brake };
for (let s = 0; s < 40; s += 0.5) { const tr = b.run(0.5, c).trace; c = undefined; all.push(...tr); if (tr[tr.length - 1].speed_kmh < 8) break; }
const dt = 0.5 / (all.length / Math.ceil(all.length / (all.length / 1))) ; let shown = 0;
for (let i = 1; i < all.length && shown < 3; i++) if (all[i].gear < all[i - 1].gear) { shown++;
  console.log(`  downshift ${all[i - 1].gear} -> ${all[i].gear} at ${all[i].speed_kmh.toFixed(0)} km/h`);
  for (let k = Math.max(0, i - 2); k < Math.min(all.length, i + 14); k++) { const x = all[k]; console.log(`    ${k === i ? '>' : ' '} rpm ${x.rpm.toFixed(0).padStart(5)} gear ${x.gear} clutch ${x.clutch.toFixed(2)} shifting ${x.shifting ? 1 : 0} thr ${x.throttle.toFixed(3)} fuelCut ${x.fuelCut ? 1 : 0} tq ${x.torque_Nm.toFixed(0).padStart(4)} accel ${x.accel_g.toFixed(2)} v ${x.speed_kmh.toFixed(1)}`); } }
const gears = []; for (const x of all) if (!gears.length || gears[gears.length - 1].g !== x.gear) gears.push({ g: x.gear, v: x.speed_kmh.toFixed(0), rpm: x.rpm.toFixed(0) });
console.log('  sequence: ' + gears.map(x => `${x.g}@${x.v}km/h/${x.rpm}rpm`).join(' -> ') + `   (${all.length} samples, last ${all[all.length - 1].speed_kmh.toFixed(0)} km/h, running ${all[all.length - 1].running})`);
