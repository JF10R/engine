const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const I4 = B.specById('test-i4'), flat = { dynamics: 0, volume: 1, mic: 'rear', room: 'open' };
for (const rpm of [2040, 2100]) { const lv = v => { const r = B.steady(I4, { exhaust: { variant: v } }, { rpm, pedal: 1, controls: flat }); return A.levelDbA(A.mid(r.L, r.R), B.FS); };
  const a = lv('straight'), b = lv('stock'); console.log(rpm, 'straight', a.toFixed(1), 'stock', b.toFixed(1), 'gap', (a - b).toFixed(1), 'dB(A)'); }
