// Replays the start of trial.js to explain its "straight = stock" reading at 2100 rpm.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById('test-i4'), R = spec.redline;
function run(tune, rpm, pedal, mic = 'rear', secs = 1.2) {
  const cfg = B.configFor(spec, tune), sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: rpm ? 'hold' : 'neutral', holdRpm: rpm, mic, room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(secs * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < (rpm ? 1.4 : 4) * B.FS / B.BLOCK; i++) sim.process(bl, br);
  const st = { exhaust: 0, intake: 0, mech: 0 }; let k = 0, rp = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]);
    if (i % 4 === 0) { const t = sim.telemetry(); for (const q in st) st[q] += t.stemRms[q] ** 2; rp += t.rpm; k++; } }
  const off = 94 - 20 * Math.log10(cfg.refGain);
  return `tail [${cfg.exhaust.tail.map(e => e.t).join(' ')}] refGain ${cfg.refGain.toFixed(4)} | ${A.levelDbA(x, B.FS).toFixed(1)} dBFS(A) -> ${(A.levelDbA(x, B.FS) + off).toFixed(1)} dB(A) | rms ${A.stats(x).rmsDb.toFixed(1)} dBFS | exhaust stem ${(94 + 10 * Math.log10(st.exhaust / k)).toFixed(1)} | ${(rp / k).toFixed(0)} rpm`;
}
const st = { exhaust: { variant: 'straight' } }, sk = {};
console.log('before sweep  straight 2100:', run(st, 0.3 * R, 1));
for (let r = 2000; r <= 6500; r += 250) run(st, r, 1);
console.log('after sweep   straight 2100:', run(st, 0.3 * R, 1));
console.log('after sweep   stock    2100:', run(sk, 0.3 * R, 1));
console.log('again         straight 2100:', run(st, 0.3 * R, 1));
