// Does the stock chain squeeze loud sounds more than quiet ones, and is the catalyst (a quadratic orifice) the cause?
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
Object.assign(B.ES.K, JSON.parse(process.argv[3] || '{}'));
const spec = B.specById(process.argv[4] || 'test-i4'), R = spec.redline;
function run(label, tune, edit, rpm, pedal) {
  const cfg = B.configFor(spec, tune); if (edit) edit(cfg);
  const sim = B.ES.createSim(cfg, { sampleRate: B.FS, seed: 1 });
  sim.setControls({ engineOn: true, pedal, loadMode: 'hold', holdRpm: rpm, mic: 'rear', room: 'open', dynamics: 0, volume: 1 });
  const bl = new Float32Array(B.BLOCK), br = new Float32Array(B.BLOCK), n = Math.round(1.5 * B.FS / B.BLOCK), x = new Float64Array(n * B.BLOCK);
  for (let i = 0; i < 1.6 * B.FS / B.BLOCK; i++) sim.process(bl, br);
  let ex = 0, k = 0, tq = 0, bp = 0;
  for (let i = 0; i < n; i++) { sim.process(bl, br); for (let j = 0; j < B.BLOCK; j++) x[i * B.BLOCK + j] = 0.5 * (bl[j] + br[j]); const t = sim.telemetry(); ex += t.stemRms.exhaust ** 2; tq += t.torque_Nm; bp += t.backpressure_kPa; k++; }
  const res = { a: A.levelDbA(x, B.FS) + 94 - 20 * Math.log10(cfg.refGain), ex: 94 + 10 * Math.log10(ex / k), tq: tq / k, bp: bp / k };
  return res;
}
const noCat = cfg => { cfg.exhaust.tail = cfg.exhaust.tail.filter(e => e.t !== 'cat'); }, bigCat = cfg => { for (const e of cfg.exhaust.tail) if (e.t === 'cat') e.flow = 3; };
const noMuf = cfg => { cfg.exhaust.tail = cfg.exhaust.tail.filter(e => e.t !== 'muffler'); }, noRes = cfg => { cfg.exhaust.tail = cfg.exhaust.tail.filter(e => e.t !== 'resonator'); };
const cases = [['straight', { exhaust: { variant: 'straight' } }, null], ['stock', {}, null], ['stock, cat flow 3', {}, bigCat], ['stock, no cat', {}, noCat], ['stock, no muffler', {}, noMuf], ['stock, no resonator', {}, noRes]];
const f = v => v.toFixed(0);
for (const [label, tune, edit] of cases) {
  const w = run(label, tune, edit, 3000, 1), l = run(label, tune, edit, 3000, 0.1), o = run(label, tune, edit, 3000, 0);
  const g = [0.3, 0.6, 0.85].map(fr => run(label, tune, edit, fr * R, 1));
  console.log(`${label.padEnd(20)} 3000 rpm exhaust stem WOT ${f(w.ex)} / pedal 0.1 ${f(l.ex)} / lift-off ${f(o.ex)} dB SPL | dB(A) ${f(w.a)} / ${f(l.a)} / ${f(o.a)} | WOT at 30-60-85 %: stem ${g.map(r => f(r.ex)).join(' ')} dB(A) ${g.map(r => f(r.a)).join(' ')} torque ${g.map(r => f(r.tq)).join(' ')} back-pressure ${g.map(r => r.bp.toFixed(1)).join(' ')}`);
}
