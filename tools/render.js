'use strict';
// Renders a WAV to out/, for listening outside the page and for A/B pairs.
// usage: node tools/render.js <engine-id> [--scenario rev|pull|hold] [--rpm 3000] [--pedal 1] [--exhaust straight]
//        [--intake open] [--mic rear] [--room open] [--tune '{...}'] [--out out/name.wav]
// rev  : idle, three blips, a long rev to the limiter, lift.      (neutral)
// pull : idle, full-throttle pull in 3rd gear to the redline, lift.
// hold : fixed rpm and pedal on the dyno (--rpm, --pedal), 5 s.
const path = require('node:path');
const B = require('./lib/bench.js');
const { writeWav } = require('./lib/wav.js');
const A = require('./lib/analysis.js');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; }

const SCENARIOS = {
  rev: [[2.5, { loadMode: 'neutral', pedal: 0 }], [0.25, { pedal: 0.6 }], [0.7, { pedal: 0 }], [0.25, { pedal: 0.8 }], [0.8, { pedal: 0 }],
    [0.3, { pedal: 1 }], [1.0, { pedal: 0 }], [2.2, { pedal: 1 }], [3.0, { pedal: 0 }]],
  pull: [[2.0, { loadMode: 'neutral', pedal: 0 }], [0.4, { loadMode: 'gear', gear: 3, pedal: 0.3 }], [7.0, { pedal: 1 }], [3.0, { pedal: 0 }]]
};

function render(spec, tune, scenario, controls) {
  const b = B.open(spec, tune, { controls });
  const steps = scenario === 'hold' ? [[1.5, { loadMode: 'hold', holdRpm: +arg('rpm', 3000), pedal: +arg('pedal', 1) }], [5, {}]] : SCENARIOS[scenario];
  if (!steps) throw new Error(`scénario inconnu : ${scenario}`);
  const parts = steps.map(([s, c]) => b.run(s, c)), n = parts.reduce((a, p) => a + p.L.length, 0);
  const L = new Float32Array(n), R = new Float32Array(n);
  let o = 0; for (const p of parts) { L.set(p.L, o); R.set(p.R, o); o += p.L.length; }
  return { L, R };
}

if (require.main === module) {
  const id = process.argv[2] || 'test-i4', spec = B.specById(id), scenario = arg('scenario', 'rev');
  const tune = { ...JSON.parse(arg('tune', '{}')) };
  if (arg('exhaust')) tune.exhaust = { ...(tune.exhaust || {}), variant: arg('exhaust') };
  if (arg('intake')) tune.intake = arg('intake');
  const out = arg('out', path.join('out', `${id}-${scenario}-${(tune.exhaust && tune.exhaust.variant) || 'stock'}.wav`));
  const { L, R } = render(spec, tune, scenario, { mic: arg('mic', 'rear'), room: arg('room', 'open') });
  writeWav(out, L, R, B.FS);
  const s = A.stats(A.mid(L, R));
  console.log(`${out} : ${(L.length / B.FS).toFixed(1)} s, niveau ${s.rmsDb.toFixed(1)} dBFS, crête ${s.peak.toFixed(2)}, non finis ${s.nonFinite}`);
}

module.exports = { render };
