'use strict';
// Why does a breath fitted on rated power leave the mid-range too strong? Torque, back-pressure and filling
// against speed, for exhaust stock / straight and two breath values. usage: node vecurve.js <tree root> <engine id> [breath]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const spec = B.specById(process.argv[3]), fitted = Number(process.argv[4] || spec.breath || 1), r = spec.rated;
const Vd = spec.displacement_L || (Math.PI / 4 * spec.bore_mm ** 2 * spec.stroke_mm * spec.cylinders / 1e6);
const rpms = [2000, 3000, r.torque_rpm, Math.round((r.torque_rpm + r.power_rpm) / 2), Math.min(r.power_rpm, spec.redline - 200)];
console.log(`${spec.id} | ${Vd.toFixed(2)} L | rated ${r.torque_Nm} N·m at ${r.torque_rpm}, ${r.power_kW} kW at ${r.power_rpm} | rated BMEP at torque ${(4 * Math.PI * r.torque_Nm / Vd / 100).toFixed(1)} bar, at power ${(r.power_kW * 1000 / (r.power_rpm * Math.PI / 30) * 4 * Math.PI / Vd / 100).toFixed(1)} bar`);
let keys = null;
for (const breath of [1, fitted]) for (const ex of ['stock', 'straight']) {
  const line = [];
  for (const rpm of rpms) {
    const a = B.steady({ ...spec, breath }, { exhaust: { variant: ex } }, { rpm, pedal: 1, settle: 2.5, seconds: 1 }).avg;
    if (!keys) { keys = Object.keys(a); console.log('telemetry: ' + keys.join(' ')); }
    line.push(`${rpm}: ${a.torque_Nm.toFixed(0)} N·m ${(4 * Math.PI * a.torque_Nm / Vd / 100).toFixed(1)} bar bp ${(a.backpressure_kPa ?? NaN).toFixed(0)} map ${(a.map_kPa ?? NaN).toFixed(0)}${a.ve != null ? ' ve ' + a.ve.toFixed(2) : ''}`);
  }
  console.log(`breath ${breath.toFixed(2)} ${ex.padEnd(8)} | ${line.join(' | ')}`);
}
