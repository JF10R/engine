// Lift-off against full throttle at 3000 rpm: how much of the lift-off level is valve turbulence noise?
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
Object.assign(B.ES.K, JSON.parse(process.argv[3] || '{}'));
const I4 = B.specById('test-i4'), flat = { dynamics: 0, volume: 1, mic: 'rear', room: 'open' };
const spl = (tr, k) => (94 + 20 * Math.log10(B.mean(tr.map(t => t.stemRms), k))).toFixed(1);
for (const variant of ['stock', 'straight']) for (const [name, pedal] of [['WOT', 1], ['pedal 0.1', 0.1], ['lift-off', 0]]) {
  const r = B.steady(I4, { exhaust: { variant } }, { rpm: 3000, pedal, settle: 2, seconds: 2, controls: flat }), x = A.mid(r.L, r.R);
  console.log(`${variant.padEnd(8)} ${name.padEnd(9)}: ${A.levelDbA(x, B.FS).toFixed(1)} dBFS(A) | exhaust stem ${spl(r.trace, 'exhaust')} intake ${spl(r.trace, 'intake')} mech ${spl(r.trace, 'mech')} | 200-1k share ${A.bandShareDb(x, B.FS, 200, 1000).toFixed(1)} 1-4k share ${A.bandShareDb(x, B.FS, 1000, 4000).toFixed(1)} | tonal ${A.tonalDb(x, B.FS, 3000).toFixed(1)} | MAP ${r.avg.map_kPa.toFixed(0)}`);
}
