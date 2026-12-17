'use strict';
// Gate-5 style cost for boosted engines: hold 4000 rpm, pedal 0.7, 5 s; best of 3. arg: repo root.
const B = require(require('node:path').resolve(process.argv[2], 'tools/lib/bench.js'));
function time(fn) { const t0 = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t0) / 1000 / (5 * B.FS); }
const turbo = count => ({ induction: [{ type: 'turbo', count, boost_kPa: 100, size: 0.5, bov: 'recirc' }] });
for (const [name, spec, tune] of [['turbo I4', B.specById('test-i4'), turbo(1)], ['twin-turbo V8', B.specById('test-v8'), turbo(2)], ['Roots V8', B.specById('test-v8'), { induction: [{ type: 'supercharger', kind: 'roots', boost_kPa: 60 }] }]]) {
  const b = B.open(spec, tune); b.run(1, { pedal: 0.7, loadMode: 'hold', holdRpm: 4000 });
  const t = Math.min(time(() => b.run(5)), time(() => b.run(5)), time(() => b.run(5)));
  console.log(`${name.padEnd(14)} ${t.toFixed(3)} us/sample`);
}
