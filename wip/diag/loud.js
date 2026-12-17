// Rear and front mic level in dB SPL and dB(A) SPL per exhaust chain, speed and load (dynamics 0).
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById(process.argv[3] || 'test-i4'), mic = process.argv[4] || 'rear';
function run(cfg, rpm, pedal) {
  const sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: rpm ? 'hold' : 'neutral', holdRpm: rpm, mic, room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(1.4 * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < (rpm ? 1.4 : 4) * B.FS / B.BLOCK; i++) sim.process(bl, br);
  let st = { exhaust: 0, intake: 0, mech: 0 }, k = 0, map = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]);
    if (i % 4 === 0) { const t = sim.telemetry(); for (const q in st) st[q] += t.stemRms[q] ** 2; map += t.map_kPa; k++; } }
  const off = 94 - 20 * Math.log10(cfg.refGain);
  return { spl: A.stats(x).rmsDb + off, dba: A.levelDbA(x, B.FS) + off, ex: 94 + 10 * Math.log10(st.exhaust / k), inn: 94 + 10 * Math.log10(st.intake / k), me: 94 + 10 * Math.log10(st.mech / k), map: map / k };
}
const stock = f => { const c = B.configFor(spec, { exhaust: { variant: 'stock' } }); if (f) for (const e of c.exhaust.tail) if (e.t === 'cat') e.flow = f; return c; };
const chains = { straight: () => B.configFor(spec, { exhaust: { variant: 'straight' } }), sport: () => B.configFor(spec, { exhaust: { variant: 'sport' } }), stock: () => stock(0), 'stock cat 1.0': () => stock(1.0), 'stock cat 2.5': () => stock(2.5) };
const r = spec.redline, pts = [[0, 0], [0.3 * r, 1], [0.45 * r, 1], [0.6 * r, 1], [0.85 * r, 1], [0.45 * r, 0.1], [0.45 * r, 0.25]];
console.log(`${spec.id}, ${mic} mic`.padEnd(16) + pts.map(p => (p[0] ? `${p[0].toFixed(0)}@${p[1]}` : 'idle').padStart(22)).join(''));
for (const [name, mk] of Object.entries(chains)) {
  const row = pts.map(p => run(mk(), p[0], p[1]));
  console.log(name.padEnd(16) + row.map(x => `${x.spl.toFixed(0)} ${x.dba.toFixed(0)}A e${x.ex.toFixed(0)} i${x.inn.toFixed(0)} m${x.me.toFixed(0)}`.padStart(22)).join(''));
  if (name === 'stock') console.log('  MAP kPa'.padEnd(16) + row.map(x => x.map.toFixed(0).padStart(22)).join(''));
}
