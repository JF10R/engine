// Non-VVT long-cam engines: does the idle hold without the 30 deg overlap cap, with a plenum or with one throttle per cylinder?
// usage: node bigcam.js <root> <camOvlMax> <intake> <id...>
const path = require('node:path'), root = process.argv[2], cap = +process.argv[3], intake = process.argv[4];
const B = require(path.join(root, 'tools/lib/bench.js'));
Object.assign(B.ES.K, { camOvlMax: cap });
for (const id of process.argv.slice(5)) {
  const spec = B.specById(id), tune = { intake }, cfg = B.configFor(spec, tune), c = cfg.cam;
  const b = B.open(spec, tune); b.run(3);
  const idle = b.run(1.5).trace, rpm = B.mean(idle, 'rpm'), alive = idle.every(x => x.running), sd = B.stdev(idle, 'rpm');
  let line = `${id.padEnd(34)} cap ${cap} ${intake.padEnd(5)} overlap ${(c.evc - c.ivo).toFixed(0).padStart(3)}  idle ${rpm.toFixed(0).padStart(5)}/${spec.idle} ±${sd.toFixed(0)} ${alive ? 'alive  ' : 'STOPPED'} res ${B.mean(idle, 'residual').toFixed(2)} MAP ${B.mean(idle, 'map_kPa').toFixed(0)}`;
  for (const n of [Math.round(spec.rated.torque_rpm), Math.min(spec.rated.power_rpm, spec.redline - 100)]) {
    const a = B.steady(spec, tune, { rpm: n, pedal: 1, settle: 1.2, seconds: 0.6 }).avg; line += ` | ${n}: ${a.torque_Nm.toFixed(0)} N·m ${a.power_kW.toFixed(0)} kW ve ${a.ve.toFixed(2)}`; }
  console.log(line + `   rated ${spec.rated.torque_Nm} N·m, ${spec.rated.power_kW} kW`);
}
