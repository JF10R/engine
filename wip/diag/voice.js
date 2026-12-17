'use strict';
// What a car sounds like at each microphone: level with the page's default dynamics, spectral balance, and which stem
// carries the sound (the same microphone hearing one stem alone). usage: node voice.js <tree root> <engine id> [...]
// env MICS=rear,cabin  MODES=idle,cruise,wot4,wotHi  PATCH='{"K":{"jetK":0}}' (constants overridden for the run)
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const A = require(path.join(ROOT, 'tools', 'lib', 'analysis.js'));
const ES = B.ES, MIC = ES.MIC;
const MICS = (process.env.MICS || 'rear,cabin').split(','), MODES = (process.env.MODES || 'idle,cruise,wot4,wotHi').split(',');
const PATCH = process.env.PATCH ? JSON.parse(process.env.PATCH) : {};
for (const k in PATCH) Object.assign(k === 'MIC' ? MIC : ES[k], PATCH[k]);
const STEMS = ['ex', 'in', 'me', 'sh'];
for (const m of Object.keys(MIC)) STEMS.forEach((s, i) => { const row = [0, 0, 0, 0, 0, 0, 0, 0, MIC[m][8], MIC[m][9]]; row[2 * i] = MIC[m][2 * i]; row[2 * i + 1] = MIC[m][2 * i + 1]; MIC[`${m}_${s}`] = row; });
const BANDS = [[30, 150], [150, 400], [400, 1000], [1000, 2500], [2500, 6000], [6000, 20000]];

function run(spec, mode, controls) {
  if (mode === 'idle') { const b = B.open(spec, {}, { controls }); b.run(4); return b.run(2); }
  const rpm = mode === 'cruise' ? 2500 : mode === 'wot4' ? 4000 : Math.round(0.85 * spec.redline);
  return B.steady(spec, {}, { rpm, pedal: mode === 'cruise' ? 0.15 : 1, settle: 2.5, seconds: 1.5, controls });
}
console.log(`tree ${ROOT} | patch ${JSON.stringify(PATCH)} | bands ${BANDS.map(b => b.join('-')).join(' ')} Hz, dB of the signal | stems: dB(A) of the microphone hearing that stem alone`);
for (const id of process.argv.slice(3)) {
  const spec = B.specById(id);
  for (const mode of MODES) for (const mic of MICS) {
    const r = run(spec, mode, { mic }), x = A.mid(r.L, r.R), flat = A.mid(...(q => [q.L, q.R])(run(spec, mode, { mic, dynamics: 0 })));
    const p = A.powerSpectrum(flat, B.FS), tot = A.bandPower(p, 30, 20000), sh = BANDS.map(([a, b]) => (A.dB(A.bandPower(p, a, b)) - A.dB(tot)).toFixed(0).padStart(4)).join('');
    let c = 0, w = 0; for (let f = 40; f < 16000; f *= 1.02) { const e = A.bandPower(p, f, f * 1.02); c += e * Math.log(f); w += e; }
    const st = STEMS.map(s => { const q = run(spec, mode, { mic: `${mic}_${s}`, dynamics: 0 }); return `${s} ${A.levelDbA(A.mid(q.L, q.R), B.FS).toFixed(0).padStart(4)}`; }).join(' ');
    console.log(`${id.slice(0, 22).padEnd(22)} ${mode.padEnd(6)} ${mic.padEnd(5)} ${B.mean(r.trace, 'rpm').toFixed(0).padStart(5)} rpm | page ${A.stats(x).rmsDb.toFixed(1).padStart(6)} dBFS ${A.levelDbA(x, B.FS).toFixed(1).padStart(6)} dBA | flat ${A.levelDbA(flat, B.FS).toFixed(1).padStart(6)} dBA | bands${sh} | centroid ${Math.exp(c / w).toFixed(0).padStart(5)} Hz | ${st}`);
  }
}
