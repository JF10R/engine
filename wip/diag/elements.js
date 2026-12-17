// Exhaust stem level (Pa at 1 m, dB re 1 Pa) per chain variant, speed and load: which element costs what.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById(process.argv[3] || 'test-i4');
function run(cfg, rpm, pedal) {
  const sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK);
  let n = 0, ex = 0, air = 0, bp = 0, tq = 0;
  for (let i = 0; i < 2.4 * B.FS / B.BLOCK; i++) {
    sim.process(bl, br);
    if (i > 1.4 * B.FS / B.BLOCK && i % 4 === 0) { const t = sim.telemetry(); ex += t.stemRms.exhaust ** 2; air += t.airflow_gps; bp += t.backpressure_kPa; tq += t.torque_Nm; n++; }
  }
  return { ex: 10 * Math.log10(ex / n), air: air / n, bp: bp / n, tq: tq / n };
}
const base = () => B.configFor(spec, { exhaust: { variant: 'stock' } });
const tailOf = f => { const c = base(); c.exhaust.tail = f(c.exhaust.tail); return c; };
const pipeFor = e => ({ t: 'pipe', len: e.len || 0.35, dia: e.dia, k: e.k || 0.6 });
const chains = {
  'straight (variant)': () => B.configFor(spec, { exhaust: { variant: 'straight' } }),
  'stock': base,
  'stock, no cat': () => tailOf(t => t.filter(e => e.t !== 'cat')),
  'stock, no resonator': () => tailOf(t => t.filter(e => e.t !== 'resonator')),
  'stock, no muffler': () => tailOf(t => t.filter(e => e.t !== 'muffler')),
  'pipes only (stock dia)': () => tailOf(t => t.filter(e => e.t === 'pipe' || e.t === 'tip')),
  'pipes + cat': () => tailOf(t => t.filter(e => e.t !== 'resonator' && e.t !== 'muffler')),
  'pipes + resonator': () => tailOf(t => t.filter(e => e.t !== 'cat' && e.t !== 'muffler')),
  'pipes + muffler': () => tailOf(t => t.filter(e => e.t !== 'cat' && e.t !== 'resonator')),
};
const pts = [[2100, 1], [3000, 1], [4200, 1], [5950, 1], [3000, 0.2], [900, 0.05]];
console.log('exhaust stem, dB re 1 Pa'.padEnd(26) + pts.map(p => `${p[0]}@${p[1]}`.padStart(10)).join('') + '   backpressure kPa @5950, torque');
for (const [name, mk] of Object.entries(chains)) {
  const r = pts.map(p => run(mk(), p[0], p[1]));
  console.log(name.padEnd(26) + r.map(x => x.ex.toFixed(1).padStart(10)).join('') + '   ' + r[3].bp.toFixed(1).padStart(6) + r[3].tq.toFixed(0).padStart(6));
}
