// Diagnostic: where the energy of the kernel output sits. usage: node spectrum.js <repo root> [engine id]
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), A = require(path.join(root, 'tools/lib/analysis.js'));
const spec = B.specById(process.argv[3] || 'test-i4');
const bands = [[30, 200], [200, 1000], [1000, 4000], [4000, 10000], [10000, 23000]];
const tonal = (m, rpm) => A.tonalDb(m, B.FS, rpm, { maxOrder: rpm < 1500 ? 4 : 12 });
function show(name, r) {
  const m = A.mid(r.L, r.R), st = A.stats(m), sp = A.powerSpectrum(m, B.FS), tot = A.bandPower(sp, 20, 23900), t = r.trace[r.trace.length - 1], rpm = B.mean(r.trace, 'rpm');
  let clip = 0; for (let i = 0; i < m.length; i++) if (Math.abs(m[i]) > 0.98) clip++;
  console.log(name.padEnd(26), 'rpm', rpm.toFixed(0).padStart(5), 'rms', st.rmsDb.toFixed(1).padStart(6), 'pk', st.peak.toFixed(2), 'clip%', (100 * clip / m.length).toFixed(1).padStart(4),
    '| share dB', bands.map(([a, b]) => A.dB(A.bandPower(sp, a, b) / tot).toFixed(0).padStart(4)).join(''), '| centroid', A.centroidHz(m, B.FS, 30, 23000).toFixed(0).padStart(5), 'Hz | tonal', tonal(m, rpm).toFixed(1).padStart(5), 'dB | stems', Object.values(t.stemRms).map(x => x.toFixed(3)).join(' '));
}
console.log(spec.label, '| bands', bands.map(b => b.join('-')).join('  '));
for (const dyn of [0, 0.35]) for (const mic of (process.argv[4] || 'rear,front').split(',')) {
  const b = B.open(spec, {}, { controls: { dynamics: dyn, mic } }); b.run(4);
  const tag = `dyn ${dyn} ${mic}`;
  show(`${tag} idle`, b.run(2));
  show(`${tag} hold3000 30%`, (b.run(1.5, { loadMode: 'hold', holdRpm: 3000, pedal: 0.3 }), b.run(1.5)));
  show(`${tag} hold3000 WOT`, (b.run(1.5, { pedal: 1 }), b.run(1.5)));
  show(`${tag} hold3000 lift`, (b.run(1, { pedal: 0 }), b.run(1.5)));
}
