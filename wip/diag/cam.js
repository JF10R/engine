// Cam duration against power and torque, on the stock log manifold and on equal headers with a straight pipe.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
const I4 = B.specById('test-i4');
for (const [name, base] of [['stock manifold and exhaust', {}], ['equal headers, straight pipe', { exhaust: { variant: 'straight', headers: 'equal' } }]]) {
  console.log(name);
  for (const d of [0, 20, 35, 50]) {
    const row = [2000, 3500, 5000, 6000, 6700].map(rpm => { const a = B.steady(I4, { ...base, cam: { duration: d } }, { rpm, pedal: 1, settle: 1.2, seconds: 0.8 }).avg; return `${rpm}: ${a.torque_Nm.toFixed(0)} N·m ve ${a.ve.toFixed(2)} res ${a.residual.toFixed(2)}`; });
    console.log(`  cam +${d}`.padEnd(10) + row.join(' | '));
  }
}
