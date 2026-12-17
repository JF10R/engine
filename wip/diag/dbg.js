const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const I4 = B.specById('test-i4');
for (const settle of [1.4, 3]) for (const variant of ['straight', 'stock']) {
  const r = B.steady(I4, { exhaust: { variant } }, { rpm: 2100, pedal: 1, settle, seconds: 1.2, controls: { dynamics: 0 } });
  const x = A.mid(r.L, r.R), tr = r.trace;
  console.log(variant.padEnd(9), 'settle', settle, 'rms', A.stats(x).rmsDb.toFixed(1), 'dBFS  A', A.levelDbA(x, B.FS).toFixed(1), ' rpm', B.mean(tr, 'rpm').toFixed(0), '±', B.stdev(tr, 'rpm').toFixed(0),
    'torque', r.avg.torque_Nm.toFixed(0), 'stems', B.mean(tr.map(t => t.stemRms), 'exhaust').toFixed(2), B.mean(tr.map(t => t.stemRms), 'intake').toFixed(2), 'spl', B.mean(tr, 'spl_dB').toFixed(0));
}
