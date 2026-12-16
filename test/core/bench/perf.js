'use strict';
// Cost per sample at 48 kHz, V8 and I4 under load. usage: node test/core/bench/perf.js [seconds]
const T = require('./table.js');
const F = require('../fixtures.js');
const secs = +(process.argv[2] || 5);
for (const spec of [F.I4, F.V8]) {
  const { sim } = T.run(spec, {}, { loadMode: 'hold', holdRpm: 4000, pedal: 0.7 }, 0, { rpm: 4000 });
  const N = sim._state().N;
  T.render(sim, 1);
  const t0 = process.hrtime.bigint(); T.render(sim, secs);
  const us = Number(process.hrtime.bigint() - t0) / 1000 / (secs * 48000);
  console.log(`${spec.id}: ${us.toFixed(2)} us/sample  (pipes ${N.np}, junctions ${N.nj}, orifices ${N.no}, open ends ${N.nop}, volumes ${N.nv}, buffer ${N.buf.length})`);
}
