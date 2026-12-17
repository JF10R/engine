'use strict';
// band spectrum (1/3 octave-ish, naive DFT Hann) of tip source oeS[tip0], tip pin, and port pressure, firing vs cut
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES; require('./freeze.js');
const NS = 16384;
let rec = null, S = null, ri = 0;
const orig = ES.netOpenEnds;
ES.netOpenEnds = function (N) {
  orig(N);
  if (!rec || S.N !== N || ri >= NS) return;
  const k = S.oeTip[0], te = N.oeEnd[k], e = S.priEnd[0];
  rec.s[ri] = N.oeS[k]; rec.t[ri] = N.pin[te]; rec.p[ri] = N.pin[e] + N.pout[e]; ri++;
};
const freqs = []; for (let f = 50; f < 20000; f *= 1.5) freqs.push(f);
function bands(x) {
  const out = [];
  for (const f of freqs) {
    // sum power over DFT bins in [f/1.22, f*1.22]
    let pw = 0;
    const k0 = Math.ceil(f / 1.2247 * NS / 48000), k1 = Math.floor(f * 1.2247 * NS / 48000);
    for (let k = k0; k <= k1; k++) {
      let re = 0, im = 0; const w = 2 * Math.PI * k / NS;
      for (let n = 0; n < NS; n++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / NS), v = x[n] * h; re += v * Math.cos(w * n); im -= v * Math.sin(w * n); }
      pw += re * re + im * im;
    }
    out.push(10 * Math.log10(pw + 1e-30));
  }
  return out;
}
const [id, rpmS] = process.argv[3].split(':');
const spec = B.specById(id);
const tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
const b = B.open(spec, tune, { controls: { loadMode: 'hold', holdRpm: +rpmS, pedal: 1, mic: 'rear', dynamics: 0 } });
S = b.sim._state();
b.run(2.5);
const grab = (sec, ctl) => { if (process.env.FREEZE) global.__frz.on = !!ctl.motored; b.run(sec, ctl); rec = { s: new Float64Array(NS), t: new Float64Array(NS), p: new Float64Array(NS) }; ri = 0; b.run(NS / 48000 + 0.01); const r = rec; rec = null; return r; };
const F = grab(0.3, {}), C = grab(1.2, { motored: true });
const bf = { s: bands(F.s), t: bands(F.t), p: bands(F.p) }, bc = { s: bands(C.s), t: bands(C.t), p: bands(C.p) };
console.log(`${id}@${rpmS} band | oeS fire cut d | tip-pin fire cut d | port fire cut d   (dB, relative)`);
freqs.forEach((f, i) => console.log(`${String(Math.round(f)).padStart(6)} | ${bf.s[i].toFixed(1)} ${bc.s[i].toFixed(1)} ${(bc.s[i] - bf.s[i]).toFixed(1).padStart(5)} | ${bf.t[i].toFixed(1)} ${bc.t[i].toFixed(1)} ${(bc.t[i] - bf.t[i]).toFixed(1).padStart(5)} | ${bf.p[i].toFixed(1)} ${bc.p[i].toFixed(1)} ${(bc.p[i] - bf.p[i]).toFixed(1).padStart(5)}`));
console.log('tipT fire/cut', S.N.pT[S.N.oeEnd[S.oeTip[0]] >> 1].toFixed(0));
