// Scorecard of the I4 with kernel constants overridden: node trial.js <root> '{"nzThrottle":0.03}'
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
Object.assign(B.ES.K, JSON.parse(process.argv[3] || '{}'));
const spec = B.specById(process.argv[4] || 'test-i4'), R = spec.redline;
function run(tune, rpm, pedal, mic = 'rear', secs = 1.2) {
  const cfg = B.configFor(spec, tune), sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: rpm ? 'hold' : 'neutral', holdRpm: rpm, mic, room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(secs * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < (rpm ? 1.4 : 4) * B.FS / B.BLOCK; i++) sim.process(bl, br);
  const st = { exhaust: 0, intake: 0, mech: 0 }; let k = 0, tq = 0, rp = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]);
    if (i % 4 === 0) { const t = sim.telemetry(); for (const q in st) st[q] += t.stemRms[q] ** 2; tq += t.torque_Nm; rp += t.rpm; k++; } }
  const off = 94 - 20 * Math.log10(cfg.refGain), spl = q => 94 + 10 * Math.log10(st[q] / k);
  console.log('  in run:', JSON.stringify(tune), rpm, 'tail', cfg.exhaust.tail.map(e => e.t).join(' '), 'A', A.levelDbA(x, B.FS), 'rms', A.stats(x).rmsDb, 'stem', spl('exhaust'), 'rpm', rp / k);
  return { x, rpm: rp / k, dba: A.levelDbA(x, B.FS) + off, ex: spl('exhaust'), inn: spl('intake'), me: spl('mech'), tq: tq / k,
    hiss: A.bandShareDb(x, B.FS, 1000, 10000), tonal: A.tonalDb(x, B.FS, rp / k, { maxOrder: rpm ? 12 : 4 }) };
}
const f = (v, d = 0) => v.toFixed(d), st = { exhaust: { variant: 'straight' } }, sk = {};
const sw = []; for (let r = 2000; r <= 6500; r += 250) sw.push(run(st, r, 1).ex);
const ripple = Math.max(...sw.map((v, i) => i > 0 && i < sw.length - 1 ? Math.abs(v - (sw[i - 1] + sw[i + 1]) / 2) : 0));
console.log('straight stem SPL 2000..6500:', sw.map(v => f(v)).join(' '), '| worst jump from neighbours', f(ripple, 1), 'dB');
for (const fr of [0.3, 0.6]) { const a = run(st, fr * R, 1), b = run(sk, fr * R, 1);
  for (const [n, r] of [['straight', a], ['stock', b]]) console.log(fr * R, n, 'dba', r.dba, 'ex', r.ex, 'rpm', r.rpm, 'rms', A.stats(r.x).rmsDb, 'A again', A.levelDbA(r.x, B.FS), 'tq', r.tq); }
console.log('st is', JSON.stringify(st), 'sk is', JSON.stringify(sk));
