'use strict';
// Cost per sample at 48 kHz, fixtures and heaviest catalogue engines. usage: node test/core/bench/perf.js [seconds]
const T = require('./table.js');
const F = require('../fixtures.js');
const ENGINES = require('../../../data/engines.js');
const VEHICLES = require('../../../data/vehicles.js');
const BREATH = require('../../../data/breath.js');
const secs = +(process.argv[2] || 5);
const byId = id => {
  const e = ENGINES.find(x => x.id === id);
  if (!e) throw new Error(`unknown engine: ${id}`);
  return Object.assign({}, e, { vehicle: VEHICLES[e.id] }, BREATH[e.id] ? { breath: BREATH[e.id] } : null);
};
const cases = [
  { spec: F.I4, rpm: 4000, pedal: 0.7 },
  { spec: F.V8, rpm: 4000, pedal: 0.7 },
  { spec: byId('bugatti-veyron-w16'), rpm: 5500, pedal: 0.9 },
  { spec: byId('bugatti-chiron-w16'), rpm: 5500, pedal: 0.9 },
  { spec: byId('lamborghini-aventador-l539'), rpm: 7000, pedal: 0.9 },
  { spec: byId('kawasaki-ninja-h2'), rpm: 14000, pedal: 0.9 },
  { spec: require('../parked.js').load('rotary').byId('mazda-787b-r26b'), rpm: 9000, pedal: 0.9 }   // parked (data/parked/rotary.js)
];
for (const { spec, rpm, pedal } of cases) {
  const { sim } = T.run(spec, {}, { loadMode: 'hold', holdRpm: rpm, pedal }, 0, { rpm });
  const N = sim._state().N;
  T.render(sim, 1);
  const t0 = process.hrtime.bigint(); T.render(sim, secs);
  const us = Number(process.hrtime.bigint() - t0) / 1000 / (secs * 48000);
  const rt = (us * 48000 / 1e4).toFixed(0);
  console.log(`${spec.id.padEnd(28)} @ ${String(rpm).padStart(5)} rpm: ${us.toFixed(2).padStart(5)} us/sample (${rt.padStart(2)}% RT)  (pipes ${N.np}, junctions ${N.nj}, orifices ${N.no}, open ends ${N.nop}, volumes ${N.nv}, buffer ${N.buf.length})`);
}
