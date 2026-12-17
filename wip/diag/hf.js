'use strict';
// High-frequency content of a boosted engine, per microphone, against the same engine without boost, with ablations.
// usage: node hf.js <tree root> [engine id] [mode: wot|lift|light|idle ...]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const A = require(path.join(ROOT, 'tools', 'lib', 'analysis.js'));
const ID = process.argv[3] || 'vw-golf-gti-mk7', MODES = process.argv.slice(4).length ? process.argv.slice(4) : ['wot', 'light', 'idle', 'lift'];
const spec = B.specById(ID), na = { ...spec, id: spec.id + '-na', induction: [] };
const ES = B.ES, flat = { dynamics: 0 };
const spl = pa => 94 + 20 * Math.log10(Math.max(pa, 1e-12));

function describe(x, trace) {
  const p = A.powerSpectrum(x, B.FS), tot = A.bandPower(p, 30, 23900), sh = (a, b) => (A.dB(A.bandPower(p, a, b)) - A.dB(tot)).toFixed(1).padStart(6);
  let f = 0, best = -Infinity;   // strongest 3 % wide line from 1 to 16 kHz, against the whole signal
  for (let c = 1000; c < 16000; c *= 1.01) { const d = A.dB(A.bandPower(p, c * 0.985, c * 1.015)) - A.dB(tot); if (d > best) { best = d; f = c; } }
  const st = k => spl(B.mean(trace.map(t => t.stemRms), k)).toFixed(0).padStart(4);
  return `dBA ${A.levelDbA(x, B.FS).toFixed(1).padStart(6)} | 1-4k ${sh(1000, 4000)} 4-10k ${sh(4000, 10000)} >10k ${sh(10000, 23900)} | line ${f.toFixed(0).padStart(5)} Hz ${best.toFixed(1).padStart(6)} | stems ex ${st('exhaust')} in ${st('intake')} me ${st('mech')}`;
}

function measure(s, tune, mode, mic) {
  const controls = { ...flat, mic };
  if (mode === 'wot') { const rpm = Math.round(0.85 * s.redline); const r = B.steady(s, tune, { rpm, pedal: 1, settle: 3, seconds: 1.5, controls }); return { r, note: `${rpm} rpm, boost ${r.avg.boost_kPa.toFixed(0)} kPa, shaft ${((r.trace[0].turbo_rpm[0] || 0) / 60).toFixed(0)} Hz` }; }
  if (mode === 'light') { const r = B.steady(s, tune, { rpm: 3000, pedal: 0.2, settle: 3, seconds: 1.5, controls }); return { r, note: `3000 rpm pedal 0.2, boost ${r.avg.boost_kPa.toFixed(0)} kPa, shaft ${((r.trace[0].turbo_rpm[0] || 0) / 60).toFixed(0)} Hz` }; }
  if (mode === 'idle') { const b = B.open(s, tune, { controls }); b.run(4); const r = b.run(2); return { r, note: `idle ${B.mean(r.trace, 'rpm').toFixed(0)} rpm, shaft ${((r.trace[0].turbo_rpm[0] || 0) / 60).toFixed(0)} Hz` }; }
  // lift: full load at 4000 rpm until boost settles, then the first 0.5 s after the pedal is released
  const b = B.open(s, tune, { controls: { ...controls, loadMode: 'hold', holdRpm: 4000, pedal: 1 } }); const pre = b.run(3);
  const r = b.run(0.5, { pedal: 0 });
  return { r, note: `lift-off from ${pre.trace[pre.trace.length - 1].boost_kPa.toFixed(0)} kPa at 4000 rpm, first 0.5 s, shaft ${((r.trace[0].turbo_rpm[0] || 0) / 60).toFixed(0)} -> ${((r.trace[r.trace.length - 1].turbo_rpm[0] || 0) / 60).toFixed(0)} Hz` };
}

// ablations: [label, spec, tune, patch(ES) -> undo]
const patch = (obj, vals) => () => { const old = {}; for (const k in vals) { old[k] = obj[k]; obj[k] = vals[k]; } return () => Object.assign(obj, old); };
const CASES = [
  ['boosted', spec, {}, null],
  ['no boost', na, {}, null],
  ['no whistle', spec, {}, ES.IK ? patch(ES.IK, { wS: 0, wB: 0, wH: 0 }) : null],
  ['wB 0.005', spec, {}, ES.IK ? patch(ES.IK, { wB: 0.005 }) : null],
  ['no mech', spec, {}, patch(ES.K, { mechGain: 0, clickGain: 1e-9, injGain: 0, sheetGain: 0 })],
  ['no dP/dt', spec, {}, patch(ES.K, { mechGain: 0 })],
  ['no clicks', spec, {}, patch(ES.K, { clickGain: 1e-9, injGain: 0 })],
  ['no jet', spec, {}, patch(ES.K, { jetK: 0 })],
  ['no flow nz', spec, {}, patch(ES.K, { nzEx: 0, nzIn: 0, nzThrottle: 0 })],
  ['na no dPdt', na, {}, patch(ES.K, { mechGain: 0 })],
  ['na no jet', na, {}, patch(ES.K, { jetK: 0 })],
  ['bov none', spec, { induction: (spec.induction || []).map(u => ({ ...u, bov: 'none' })) }, null],
  ['bov atmo', spec, { induction: (spec.induction || []).map(u => ({ ...u, bov: 'atmo' })) }, null]
];
console.log(`${ID} | induction ${JSON.stringify(spec.induction)} | features ${JSON.stringify(ES.features)} | wB ${ES.IK && ES.IK.wB}`);
const ONLY = process.env.CASES ? process.env.CASES.split(',') : null, MICS = process.env.MICS ? process.env.MICS.split(',') : ['rear', 'front', 'chase', 'cabin'];
for (const mode of MODES) {
  for (const mic of MICS) {
    for (const [label, s, tune, p] of CASES) {
      if (ONLY ? !ONLY.includes(label) : /^(no dP|no clicks|no jet|no flow|na no)/.test(label)) continue;
      if (mode !== 'lift' && label.startsWith('bov')) continue;
      const undo = p ? p() : null;
      try { const { r, note } = measure(s, tune, mode, mic); console.log(`${mode.padEnd(5)} ${mic.padEnd(5)} ${label.padEnd(10)} ${describe(A.mid(r.L, r.R), r.trace)} | ${label === 'boosted' ? note : ''}`); }
      catch (x) { console.log(`${mode.padEnd(5)} ${mic.padEnd(5)} ${label.padEnd(10)} ERREUR ${x.message}`); }
      if (undo) undo();
    }
  }
}
