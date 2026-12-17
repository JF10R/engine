'use strict';
// Whistle-source state per condition (GTI / H2): PR, mdotC, shaft, Pc, whistle rms, plus line shares on/muted.
// usage: node wh.js <root> [cases...]   cases: idle wot open light lift-recirc lift-atmo lift-none h2-8000 h2-11000
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const A = require(path.join(ROOT, 'tools', 'lib', 'analysis.js'));
const ES = B.ES, IK = ES.IK, flat = { dynamics: 0 };
const GTI = B.specById('vw-golf-gti-mk7'), H2 = B.specById('kawasaki-ninja-h2');
const MIC = process.env.MIC || 'front';
let rec = null, armed = false, bins = [], bin = null;
const arm = () => { armed = true; bins = []; bin = { n: 0, PR: 0, mc: 0, w: 0 }; };
const orig = ES.createInduction;
ES.createInduction = function (c, s, f) {
  const ind = orig(c, s, f), w = ind.whistle, io = ind.io;
  ind.whistle = function (k) { w(k); if (rec && armed && k === 0) { bin.n++; bin.PR += io[11]; bin.mc += io[8]; bin.w += k < ind.turbos ? ind.omega(k) / 2 / Math.PI : 0; if (bin.n === 4800) { bins.push(`${(bin.PR / 4800).toFixed(3)}/${(bin.mc / 4800).toFixed(3)}/${(bin.w / 4800).toFixed(0)}`); bin = { n: 0, PR: 0, mc: 0, w: 0 }; } rec.n++; rec.PR += io[11]; rec.mc += io[8]; rec.om += ind.omega ? (k < ind.turbos ? ind.omega(k) : 0) : 0; rec.Pc += io[14]; rec.wh2 += io[16] * io[16]; } };
  return ind;
};
const line = (r, f) => A.bandShareDb(A.mid(r.L, r.R), B.FS, f * 0.97, f * 1.03);
const dbA = r => A.levelDbA(A.mid(r.L, r.R), B.FS);
const muted = fn => { const old = {}; for (const k in IK) if (/^w[A-Z]/.test(k) && typeof IK[k] === 'number') { old[k] = IK[k]; IK[k] = 0; } try { return fn(); } finally { Object.assign(IK, old); } };
const wot = (spec, tune, rpm, mic) => { arm(); return B.steady(spec, tune, { rpm, pedal: 1, settle: 3, seconds: 1.5, controls: { ...flat, mic } }); };
const runs = {
  idle: () => { const b = B.open(GTI, {}, { controls: { ...flat, mic: MIC } }); b.run(4); arm(); return b.run(2); },
  light: () => (arm(), B.steady(GTI, {}, { rpm: 3000, pedal: 0.2, settle: 3, seconds: 1.5, controls: { ...flat, mic: MIC } })),
  wot: () => wot(GTI, {}, Math.round(0.85 * GTI.redline), MIC),
  open: () => wot(GTI, { intake: 'open' }, Math.round(0.85 * GTI.redline), 'front'),
};
for (const bov of ['recirc', 'atmo', 'none']) runs['lift-' + bov] = () => {
  const b = B.open(GTI, { induction: GTI.induction.map(u => ({ ...u, bov })) }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 4000, pedal: 1 } });
  b.run(2.5); const before = b.run(0.5); arm(); const after = b.run(0.5, { pedal: 0 }); after.before = before; return after;
};
const cases = process.argv.slice(3).length ? process.argv.slice(3) : ['idle', 'light', 'wot', 'open', 'lift-recirc', 'lift-atmo', 'lift-none'];
for (const c of cases) {
  if (c.startsWith('h2-')) {
    const rpm = +c.slice(3), pOf = r => A.powerSpectrum(A.mid(r.L, r.R), B.FS);
    rec = { n: 0, PR: 0, mc: 0, om: 0, Pc: 0, wh2: 0 };
    const on = wot(H2, {}, rpm, 'front'); const st = rec; rec = null;
    const off = wot(H2, { induction: [] }, rpm, 'front'), pOn = pOf(on), pOff = pOf(off);
    let f = 0, gain = -Infinity;
    for (let x = 1000; x < 9000; x *= 1.01) { const d = A.dB(A.bandPower(pOn, x * 0.985, x * 1.015) / A.bandPower(pOff, x * 0.985, x * 1.015)); if (d > gain) { gain = d; f = x; } }
    console.log(`${c}: line ${f.toFixed(0)} Hz gain ${gain.toFixed(1)} share ${line(on, f).toFixed(1)} | blower ${on.avg.blower_rpm.toFixed(0)} rpm boost ${on.avg.boost_kPa.toFixed(0)}`);
    continue;
  }
  rec = { n: 0, PR: 0, mc: 0, om: 0, Pc: 0, wh2: 0 };
  armed = false; const on = runs[c](); const st = rec; rec = null; armed = false; const bs = bins.join(' ');
  const off = muted(runs[c]);
  const f = B.mean(on.trace.map(x => ({ f: x.turbo_rpm[0] / 60 })), 'f');
  const hi = r => A.bandShareDb(A.mid(r.L, r.R), B.FS, 4000, 10000, 30, 23900);
  const n = st.n || 1;
  let s = `${c.padEnd(11)} shaft ${f.toFixed(0)} Hz | PR ${(st.PR / n).toFixed(3)} mc ${(st.mc / n).toFixed(4)} Pc ${(st.Pc / n).toFixed(0)} W whRms ${Math.sqrt(st.wh2 / n).toExponential(2)}`;
  s += ` | line f ${line(on, f).toFixed(1)}/${line(off, f).toFixed(1)} 6f ${line(on, 6 * f).toFixed(1)}/${line(off, 6 * f).toFixed(1)} | dBA ${dbA(on).toFixed(1)}/${dbA(off).toFixed(1)} | 4-10k ${hi(on).toFixed(1)}/${hi(off).toFixed(1)}`;
  if (on.before) s += ` | jump ${(dbA(on) - dbA(on.before)).toFixed(1)} (muted ${(dbA(off) - dbA(off.before)).toFixed(1)})`;
  console.log(s); if (c.startsWith('lift') || c === 'idle') console.log('   PR/mc/shaftHz per 0.1 s: ' + bs);
}
