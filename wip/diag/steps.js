// Diagnostic: time each state of the timbre gate. usage: node steps.js <repo root> [engine id]
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById(process.argv[3] || 'test-i4');
const lap = (name, f) => { const t = Date.now(); const r = f(); const m = A.mid(r.L, r.R), tr = r.trace[r.trace.length - 1]; console.log(name.padEnd(22), String(Date.now() - t).padStart(6), 'ms | rpm', tr.rpm.toFixed(0), 'running', tr.running, 'rms', A.stats(m).rmsDb.toFixed(1), 'nonFinite', A.stats(m).nonFinite); return r; };
let t = Date.now(); B.configFor(spec, {}); console.log('calibrate', Date.now() - t, 'ms');
for (const dynamics of [0, 0.35]) {
  const b = B.open(spec, {}, { controls: { dynamics } });
  lap(`dyn ${dynamics} start 4 s`, () => b.run(4)); lap(`dyn ${dynamics} idle 2 s`, () => b.run(2));
  for (const pedal of [0.3, 1, 0]) lap(`dyn ${dynamics} hold pedal ${pedal}`, () => B.steady(spec, {}, { rpm: 3000, pedal, settle: 2, seconds: 2, controls: { dynamics } }));
}
