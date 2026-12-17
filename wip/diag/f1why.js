const B = require(process.argv[2] + '/tools/lib/bench.js');
const id = process.argv[3], tune = JSON.parse(process.argv[4] || '{}');
const base = B.specById(id);
console.log(id, '| rated', base.rated.power_kW, 'kW @', base.rated.power_rpm, '| torque', base.rated.torque_Nm, '@', base.rated.torque_rpm, '| throttles', base.throttles, '| intake', JSON.stringify(base.intake || null).slice(0, 120), '| valvetrain', JSON.stringify(base.valvetrain || base.cam || null).slice(0, 200));
for (const breath of (process.env.BR || "1.0,1.6").split(",").map(Number)) {
  const spec = { ...base, breath };
  for (const rpm of process.argv.slice(5).map(Number)) {
    let a; try { a = B.steady(spec, tune, { rpm, pedal: 1, settle: 2.5, seconds: 1 }).avg; } catch (x) { console.log(' breath', breath, rpm, 'ERR', x.message.slice(0, 100)); continue; }
    console.log(' breath', breath.toFixed(1), '| rpm', a.rpm.toFixed(0), '| kW', a.power_kW.toFixed(0), '| Nm', a.torque_Nm.toFixed(0), '| ve', a.ve.toFixed(3), '| map', a.map_kPa.toFixed(1), '| air g/s', a.airflow_gps.toFixed(0), '| residual', a.residual.toFixed(3), '| pmax bar', a.pmax_bar.toFixed(0), '| backp', a.backpressure_kPa.toFixed(1), '| lambda', a.lambda.toFixed(2), '| egt', a.egt_K.toFixed(0));
  }
}
