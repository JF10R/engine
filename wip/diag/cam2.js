// Cam response of test-i4 (equal headers, straight pipe): torque and filling at four speeds for +0, +15, +30 deg of duration.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
const spec = B.specById('test-i4');
for (const cam of [0, 15, 30]) { let line = `cam +${String(cam).padStart(2)}`;
  for (const rpm of [2000, 5000, 6000, 6500, 6900]) { const a = B.steady(spec, { exhaust: { variant: 'straight', headers: 'equal' }, cam: { duration: cam } }, { rpm, pedal: 1, settle: 1.2, seconds: 0.8 }).avg; line += ` | ${rpm}: ${a.torque_Nm.toFixed(1)} N·m ve ${a.ve.toFixed(3)} res ${a.residual.toFixed(3)}`; }
  console.log(line); }
