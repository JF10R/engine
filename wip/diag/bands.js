// Where the A-weighted level of the stock car comes from at 3000 rpm (rear mic), and a few gate values. K overrides: argv[3].
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
Object.assign(B.ES.K, JSON.parse(process.argv[3] || '{}'));
const I4 = B.specById('test-i4'), flat = { dynamics: 0, volume: 1, mic: 'rear', room: 'open' }, dB = v => 10 * Math.log10(Math.max(v, 1e-30));
function bandsA(x) {
  const sp = A.powerSpectrum(x, B.FS, 65536), edges = [30, 200, 1000, 4000, 10000, 20000], out = edges.slice(1).map(() => 0);
  for (let i = 1; i < sp.power.length; i++) { const f = i * sp.binHz, f2 = f * f, ra = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    for (let b = 0; b < out.length; b++) if (f >= edges[b] && f < edges[b + 1]) out[b] += sp.power[i] * (ra * 1.2589) ** 2 * 2 / 0.375; }
  return out.map(v => dB(v).toFixed(0)).join(' / ');
}
const spl = (tr, k) => (94 + 20 * Math.log10(B.mean(tr.map(t => t.stemRms), k))).toFixed(0);
for (const [name, pedal, mic] of [['WOT', 1, 'rear'], ['pedal 0.1', 0.1, 'rear'], ['lift-off', 0, 'rear'], ['WOT', 1, 'front'], ['lift-off', 0, 'front']]) {
  const r = B.steady(I4, {}, { rpm: 3000, pedal, settle: 2, seconds: 2, controls: { ...flat, mic } }), x = A.mid(r.L, r.R);
  console.log(`stock 3000 ${name.padEnd(9)} ${mic.padEnd(5)}: ${A.levelDbA(x, B.FS).toFixed(1)} dBFS(A), rms ${A.stats(x).rmsDb.toFixed(1)} | A-weighted 30-200 / 200-1k / 1-4k / 4-10k / 10-20k: ${bandsA(x)} | stems ex ${spl(r.trace, 'exhaust')} in ${spl(r.trace, 'intake')} mech ${spl(r.trace, 'mech')} | MAP ${r.avg.map_kPa.toFixed(0)} torque ${r.avg.torque_Nm.toFixed(0)} fuelCut ${B.mean(r.trace.map(t => ({ c: t.fuelCut ? 1 : 0 })), 'c').toFixed(2)}`);
}
for (const mic of ['rear', 'front', 'chase', 'cabin']) { const b = B.open(I4, {}, { controls: { ...flat, mic } }); b.run(4); const r = b.run(2), x = A.mid(r.L, r.R);
  console.log(`stock idle ${mic.padEnd(5)}: 4-10 kHz share ${A.bandShareDb(x, B.FS, 4000, 10000, 30, 23900).toFixed(1)} dB | A bands ${bandsA(x)} | ${A.levelDbA(x, B.FS).toFixed(1)} dBFS(A)`); }
const eq = B.steady(I4, { exhaust: { variant: 'straight', headers: 'equal' } }, { rpm: 3000, pedal: 1, settle: 2, seconds: 2, controls: flat });
console.log('I4 equal headers straight, off-firing', A.offFiringRatioDb(A.orderSpectrum(A.mid(eq.L, eq.R), B.FS, 3000), 2).toFixed(1), 'dB');
for (const variant of ['straight', 'open']) for (const intake of ['stock', 'itb']) { const r = B.steady(I4, { intake, exhaust: { variant } }, { rpm: 0.6 * I4.redline, pedal: 1, controls: flat }), x = A.mid(r.L, r.R), s = A.stats(x);
  console.log(`${variant} + ${intake} at 60 % redline: rms ${s.rmsDb.toFixed(1)} dBFS, peak ${s.peak.toFixed(3)}, at full scale ${(100 * A.clipShare(x)).toFixed(2)} % | stems ex ${spl(r.trace, 'exhaust')} in ${spl(r.trace, 'intake')}`); }
