'use strict';
// Tapped cut repro: per phase, cylinder P at EVO, port wave rms, tip wave rms, tip T, tip source rms split (acoustic vs jet).
// usage: node cutdiag.js <tree root> <id>:<rpm> [...]   env ABL=tempfix (source x T/T0 at tip)
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES; require('./freeze.js');
let acc = null, S = null;
const origOE = ES.netOpenEnds;
ES.netOpenEnds = function (N) {
  origOE(N);
  if (!acc || !S || S.N !== N) return;
  const cfg = S.cfg, evo = cfg.cam.evo;
  for (let i = 0; i < S.n; i++) {
    const ph = S.cPhi[i];
    if (ph >= evo && ph - evo < 0.5 * 360 * 0 + 2) { /* near EVO */ }
    if (acc.prevPh[i] < evo && ph >= evo && ph - evo < 90) { acc.pevo += S.cP[i]; acc.nevo++; acc.tevo += S.cT[i]; }
    acc.prevPh[i] = ph;
    const e = S.priEnd[i]; const pp = N.pin[e] + N.pout[e]; acc.port += pp * pp;
  }
  for (const k of S.oeTip) {
    const e = N.oeEnd[k], py = N.pin[e] - N.pout[e];
    acc.tipP += N.pin[e] * N.pin[e]; acc.oeS += N.oeS[k] * N.oeS[k]; acc.tipT += N.pT[e >> 1]; acc.flow += N.oeFlow[k];
    acc.nt++;
  }
  acc.ns++;
};
const dB = x => (10 * Math.log10(Math.max(x, 1e-24))).toFixed(1).padStart(6);
for (const arg of process.argv.slice(3)) {
  const [id, rpmS] = arg.split(':'), rpm = +rpmS, spec = B.specById(id);
  const tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
  const b = B.open(spec, tune, { controls: { loadMode: 'hold', holdRpm: rpm, pedal: 1, mic: 'rear', dynamics: 0 } });
  S = b.sim._state();
  b.run(spec.induction && spec.induction.length ? 5 : 2.5);
  console.log(`\n${id} @${rpm}  evo ${S.cfg.cam.evo.toFixed(0)}`);
  const phase = (name, sec, ctl) => { if (process.env.FREEZE) global.__frz.on = !!ctl.motored;
    b.run(sec / 2, ctl);
    acc = { prevPh: Float64Array.from(S.cPhi), pevo: 0, nevo: 0, tevo: 0, port: 0, tipP: 0, oeS: 0, tipT: 0, flow: 0, nt: 0, ns: 0 };
    const r = b.run(sec / 2);
    const half = r.trace;
    const ex = half.reduce((s, t) => s + t.stemRms.exhaust ** 2, 0) / half.length;
    const a = acc; acc = null;
    console.log(`  ${name.padEnd(12)} Pevo ${(a.pevo / Math.max(1, a.nevo) / 1e5).toFixed(2)} bar Tevo ${(a.tevo / Math.max(1, a.nevo)).toFixed(0)} | port ${dB(a.port / a.ns / S.n)} | tip pin ${dB(a.tipP / a.nt)} | oeS ${dB(a.oeS / a.nt)} | tipT ${(a.tipT / a.nt).toFixed(0)} flow ${(a.flow / a.nt * 1000).toFixed(1)} g/s | stem ${dB(ex)} | rpm ${Math.round(half[half.length - 1].rpm)}`);
  };
  phase('firing', 1, {}); phase('cut 0-160', 0.16, { motored: true }); phase('cut 160-660', 0.5, { motored: true });
  phase('cut 1.2s', 1.2, { motored: true });
}
