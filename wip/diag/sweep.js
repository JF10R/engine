// (a) fine WOT sweep of the exhaust stem, straight and stock; (b) muffler trials; (c) firing-order purity against header dispersion.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById('test-i4');
function run(cfg, rpm, pedal = 1, secs = 1.0) {
  const sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(secs * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < 1.2 * B.FS / B.BLOCK; i++) sim.process(bl, br);
  let ex = 0, k = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]); if (i % 4 === 0) { ex += sim.telemetry().stemRms.exhaust ** 2; k++; } }
  const off = 94 - 20 * Math.log10(cfg.refGain);
  return { ex: 94 + 10 * Math.log10(ex / k), dba: A.levelDbA(x, B.FS) + off, x };
}
const cfgOf = (variant, f) => { const c = B.configFor(spec, { exhaust: { variant } }); if (f) f(c); return c; };
const muff = (ratio, gain) => c => { for (const e of c.exhaust.tail) if (e.t === 'muffler') { e.cdia = ratio * e.dia; e.gain = gain; } };
const rpms = []; for (let r = 1500; r <= 6500; r += 250) rpms.push(r);
console.log('rpm'.padEnd(22) + rpms.map(r => String(r).padStart(5)).join(''));
for (const [name, c] of [['straight ex SPL', () => cfgOf('straight')], ['stock ex SPL', () => cfgOf('stock')], ['stock 2.6d g0.93 ex', () => cfgOf('stock', muff(2.6, 0.93))]]) {
  const row = rpms.map(r => run(c(), r));
  console.log(name.padEnd(22) + row.map(x => x.ex.toFixed(0).padStart(5)).join(''));
  console.log((name.split(' ')[0] + ' total dB(A)').padEnd(22) + row.map(x => x.dba.toFixed(0).padStart(5)).join(''));
}
for (const [ratio, gain] of [[3.4, 0.88], [2.9, 0.9], [2.6, 0.93], [2.3, 0.95]]) {
  const pts = [[2100, 1], [3150, 1], [4200, 1], [5950, 1], [900, 0.05], [3150, 0.1]];
  console.log(`muffler ${ratio}d gain ${gain}`.padEnd(22) + pts.map(p => { const s = run(cfgOf('stock', muff(ratio, gain)), p[0], p[1]); return `${s.ex.toFixed(0)}/${s.dba.toFixed(0)}A`.padStart(10); }).join(''));
}
// (c) order purity: equal headers, straight pipe, 3000 rpm: primaries as built, then forced identical.
for (const [name, f] of [['as built', null], ['identical primaries', c => { const L = c.exhaust.primaries.reduce((s, p) => s + p.len, 0) / c.exhaust.primaries.length; for (const p of c.exhaust.primaries) p.len = L; }]]) {
  const c = B.configFor(spec, { exhaust: { variant: 'straight', headers: 'equal' } }); if (f) f(c);
  const r = run(c, 3000, 1, 2.0), o = A.orderSpectrum(r.x, B.FS, 3000);
  console.log(name.padEnd(22) + 'primaries ' + c.exhaust.primaries.map(p => p.len.toFixed(3)).join(' ') + '  off-firing ' + A.offFiringRatioDb(o, 2).toFixed(1) + ' dB');
  console.log('  orders 0.5..6: ' + JSON.stringify(Array.from(o.power || o).slice(0, 12).map(v => +(10 * Math.log10(v + 1e-30)).toFixed(0))));
}
