// Does a sim's output depend on the sims run before it in the same process? And what limits filling at high speed?
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById('test-i4');
function run(tune, rpm, settle = 1.4, secs = 1.2) {
  const cfg = B.configFor(spec, tune), sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal: 1, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(secs * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < settle * B.FS / B.BLOCK; i++) sim.process(bl, br);
  let ex = 0, k = 0, rp = 0, run = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]); const t = sim.telemetry(); ex += t.stemRms.exhaust ** 2; rp += t.rpm; run += t.running ? 1 : 0; k++; }
  return `${(A.levelDbA(x, B.FS)).toFixed(1)} dBFS(A), exhaust stem ${(94 + 10 * Math.log10(ex / k)).toFixed(1)} dB SPL, ${(rp / k).toFixed(0)} rpm, running ${(100 * run / k).toFixed(0)} %, refGain ${cfg.refGain.toFixed(4)}`;
}
const st = { exhaust: { variant: 'straight' } };
console.log('straight 2040, first sim      :', run(st, 2040));
for (let r = 2000; r <= 6500; r += 750) run(st, r);
console.log('straight 2040, after 7 sims   :', run(st, 2040));
console.log('straight 2040.0000000000002   :', run(st, 0.3 * spec.redline));
console.log('stock 2040                    :', run({}, 2040));
console.log('straight 2040, settle 3 s     :', run(st, 2040, 3));
console.log('telemetry keys:', Object.keys(B.open(spec, {}).sim.telemetry()).join(' '));
for (const id of ['test-i4', 'test-v8']) { const s = B.specById(id);
  for (const [name, tune] of [['stock', {}], ['open intake', { intake: 'open' }], ['trumpets', { intake: 'itb' }], ['trumpets + straight', { intake: 'itb', exhaust: { variant: 'straight' } }]]) for (const rpm of [0.6 * s.redline, 0.92 * s.redline]) {
    const r = B.steady(s, tune, { rpm, pedal: 1, controls: { dynamics: 0 } }), t = r.avg;
    console.log(id, name.padEnd(20), rpm.toFixed(0), 'rpm: MAP', (t.map_kPa === undefined ? NaN : t.map_kPa).toFixed(1), 'kPa, ve', t.ve.toFixed(3), 'torque', t.torque_Nm.toFixed(0), 'back-pressure', t.backpressure_kPa.toFixed(1), 'residual', (t.residual === undefined ? NaN : t.residual).toFixed(3)); }
}
