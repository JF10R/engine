// What limits full-throttle power at the rated speed: valve flow, intake restriction, back-pressure or residuals?
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
const ids = process.argv.slice(3);
for (const id of ids) {
  const s0 = B.specById(id), rpm = Math.min(s0.rated.power_rpm, s0.redline - 100);
  console.log(`${id}: rated ${s0.rated.power_kW} kW at ${s0.rated.power_rpm}, redline ${s0.redline}, vvt ${!!s0.vvt}, valves ${s0.valvesPerCyl}, exhaust ${JSON.stringify(s0.exhaust).slice(0, 90)}`);
  for (const br of [1.0, 1.3, 1.6]) {
    for (const tune of [{}, { exhaust: { variant: 'straight' } }]) {
      if (tune.exhaust && br !== 1.0) continue;
      try {
        const r = B.steady({ ...s0, breath: br }, tune, { rpm, pedal: 1, settle: 2.5, seconds: 1 }), a = r.avg;
        console.log(`  breath ${br.toFixed(1)}${tune.exhaust ? ' straight' : '         '}: ${a.power_kW.toFixed(0).padStart(5)} kW  tq ${a.torque_Nm.toFixed(0).padStart(5)}  VE ${a.ve.toFixed(3)}  MAP ${a.map_kPa.toFixed(0)}  back-pressure ${a.backpressure_kPa.toFixed(0)} kPa  residual ${a.residual.toFixed(3)}  lambda ${a.lambda.toFixed(2)}  pmax ${a.pmax_bar.toFixed(0)}  egt ${a.egt_K.toFixed(0)}  fuelCut rows ${r.trace.filter(t => t.fuelCut).length}/${r.trace.length} limiter ${r.trace.filter(t => t.limiter).length}`);
      } catch (e) { console.log(`  breath ${br}: ERR ${e.message.slice(0, 100)}`); }
    }
  }
}
