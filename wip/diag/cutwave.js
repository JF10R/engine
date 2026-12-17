'use strict';
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES;
let rec = null, S = null;
const orig = ES.netOpenEnds;
ES.netOpenEnds = function (N) {
  orig(N);
  if (!rec || S.N !== N) return;
  const e = S.priEnd[0], ph = S.cPhi[0], bin = Math.floor(ph / 20);
  const k = S.oeTip[0], te = N.oeEnd[k];
  rec.cnt[bin]++; rec.pc[bin] += S.cP[0]; rec.pp[bin] += N.pin[e] + N.pout[e]; rec.pi[bin] += N.pin[e]; rec.tip[bin] += N.pin[te];
  rec.mx[bin] = Math.max(rec.mx[bin], N.pin[e] + N.pout[e]); rec.mn[bin] = Math.min(rec.mn[bin], N.pin[e] + N.pout[e]);
};
const [id, rpmS] = process.argv[3].split(':');
const spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: 'hold', holdRpm: +rpmS, pedal: 1, mic: 'rear', dynamics: 0 } });
S = b.sim._state();
b.run(2.5);
const show = (name, sec, ctl) => {
  b.run(sec, ctl);
  const z = () => new Float64Array(36);
  rec = { cnt: z(), pc: z(), pp: z(), pi: z(), tip: z(), mx: z().fill(-1e9), mn: z().fill(1e9) };
  b.run(0.2);
  console.log(`${name} evo ${S.cfg.cam.evo.toFixed(0)} evc ${S.cfg.cam.evc.toFixed(0)} | deg: Pcyl kPa | port mean kPa (min..max) | port pin kPa | tip pin kPa`);
  for (let i = 0; i < 36; i++) { const c = rec.cnt[i] || 1; console.log(`  ${String(i * 20).padStart(3)} ${(rec.pc[i] / c / 1000).toFixed(0).padStart(5)} | ${(rec.pp[i] / c / 1000).toFixed(1).padStart(7)} (${(rec.mn[i] / 1000).toFixed(0)}..${(rec.mx[i] / 1000).toFixed(0)}) | ${(rec.pi[i] / c / 1000).toFixed(1).padStart(7)} | ${(rec.tip[i] / c / 1000).toFixed(2)}`); }
  rec = null;
};
show('FIRING', 0.5, {}); show('CUT 1.5s', 1.3, { motored: true });
