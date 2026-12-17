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
  return { x, rpm: rp / k, dba: A.levelDbA(x, B.FS) + off, ex: spl('exhaust'), inn: spl('intake'), me: spl('mech'), tq: tq / k,
    hiss: A.bandShareDb(x, B.FS, 1000, 10000), tonal: A.tonalDb(x, B.FS, rp / k, { maxOrder: rpm ? 12 : 4 }) };
}
const f = (v, d = 0) => v.toFixed(d), st = { exhaust: { variant: 'straight' } }, sk = {};
const sw = []; for (let r = 2000; r <= 6500; r += 250) sw.push(run(st, r, 1).ex);
const ripple = Math.max(...sw.map((v, i) => i > 0 && i < sw.length - 1 ? Math.abs(v - (sw[i - 1] + sw[i + 1]) / 2) : 0));
console.log('straight stem SPL 2000..6500:', sw.map(v => f(v)).join(' '), '| worst jump from neighbours', f(ripple, 1), 'dB');
for (const fr of [0.3, 0.6, 0.85]) { const a = run(st, fr * R, 1), b = run(sk, fr * R, 1); console.log(`${f(fr * R)} rpm WOT: straight ${f(a.dba)} dB(A), stock ${f(b.dba)} dB(A), gap ${f(a.dba - b.dba, 1)} | stock stems ex ${f(b.ex)} in ${f(b.inn)} mech ${f(b.me)} | torque stock ${f(b.tq)}`); }
const idle = run(sk, 0, 0), light = run(sk, 0.45 * R, 0.1), wot = run(sk, 0.45 * R, 1);
console.log(`stock rear: idle ${f(idle.dba)} dB(A) (${f(idle.rpm)} rpm), light load ${f(light.dba)}, WOT ${f(wot.dba)} | light-load stems ex ${f(light.ex)} in ${f(light.inn)}`);
for (const mic of ['front', 'chase', 'cabin']) { const i = run(sk, 0, 0, mic), l = run(sk, 0.45 * R, 0, mic), w = run(sk, 0.45 * R, 1, mic);
  console.log(`stock ${mic}: idle hiss share ${f(i.hiss, 1)} dB tonal ${f(i.tonal, 1)} | lift-off hiss ${f(l.hiss, 1)} tonal ${f(l.tonal, 1)} | WOT hiss ${f(w.hiss, 1)} tonal ${f(w.tonal, 1)} | idle stems ex ${f(i.ex)} in ${f(i.inn)} mech ${f(i.me)}`); }
const eq = run({ exhaust: { variant: 'straight', headers: 'equal' } }, 3000, 1, 'rear', 2);
console.log('I4 equal headers, off-firing', f(A.offFiringRatioDb(A.orderSpectrum(eq.x, B.FS, eq.rpm), 2), 1), 'dB');
const itb = run({ intake: 'itb', exhaust: { variant: 'straight' } }, 0.6 * R, 1), si = run(sk, 0.6 * R, 1);
console.log(`intake stem at ${f(0.6 * R)} WOT: stock ${f(si.inn)} dB SPL, trumpets ${f(itb.inn)}, straight exhaust ${f(itb.ex)}`);
