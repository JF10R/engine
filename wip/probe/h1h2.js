'use strict';
// H1/H2 probe: engine held stiff (holdBw x20), firing then cut. Per engine cycle: tip pT, oeTk, line temps, egt (Tport),
// mass-weighted T of gas leaving the cylinders this cycle, line volume / volume flow. Tip mass flow harmonics firing vs motored.
// usage: node h1h2.js <tree root> <id>:<rpm>
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES, K = ES.K;
K.holdBw *= +(process.env.BW || 20);
let acc = null, S = null, prevGN = 0, prevGD = 0, rec = null;
const origOE = ES.netOpenEnds;
ES.netOpenEnds = function (N) {
  origOE(N);
  if (!S || S.N !== N) return;
  const dN = S.gN < prevGN ? S.gN : S.gN - prevGN, dD = S.gD < prevGD ? S.gD : S.gD - prevGD; prevGN = S.gN; prevGD = S.gD;
  let fl = 0, src = 0, tk = 0, tT = 0;
  for (const k of S.oeTip) { fl += N.oeFlow[k]; src += N.oeS[k]; tk += N.oeTk[k]; tT += N.pT[N.oeEnd[k] >> 1]; }
  const nt = S.oeTip.length;
  if (rec) { rec.fl.push(fl); rec.src.push(src); rec.mv.push(dD * 48000); }
  if (!acc) return;
  acc.gN += dN; acc.gD += dD; acc.tk += tk / nt; acc.tipT += tT / nt; acc.Tp += S.Tport; acc.n++;
  acc.flMax = Math.max(acc.flMax, fl); acc.s2 += src * src;
};
const [id, rpmS] = process.argv[3].split(':'), rpm = +rpmS, spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: 'hold', holdRpm: rpm, pedal: 1, mic: 'rear', dynamics: 0 } });
S = b.sim._state(); const N = S.N, fs = 48000;
b.run(spec.induction && spec.induction.length ? 5 : 2.5);
// exhaust line geometry
let Vp = 0, Vv = 0, Lmax = 0; const keys = [];
for (let i = 0; i < N.np; i++) if (N.pSide[i] === 1) { Vp += N.pLen[i] * N.pArea[i]; keys.push(`${N.pKey[i]}:${(N.pLen[i] * 1000).toFixed(0)}mm/${(Math.sqrt(N.pArea[i] * 4 / Math.PI) * 1000).toFixed(0)}k${N.pK[i].toFixed(2)}`); }
for (let i = 0; i < N.nv; i++) if (N.vSide[i] === 1) Vv += N.vV[i];
console.log(`${id} @${rpm} holdBw ${K.holdBw} | exhaust pipes ${(Vp * 1e3).toFixed(2)} L + volumes ${(Vv * 1e3).toFixed(2)} L | tips ${S.oeTip.length}`);
console.log('  pipes: ' + keys.join(' '));
const tip0 = N.oeEnd[S.oeTip[0]] >> 1;
console.log(`  tip pipe pK ${N.pK[tip0].toFixed(3)}  tRadRef ${K.tRadRef}`);
const cyc = 120 / rpm, nCyc = Math.round(cyc * fs);
const cycles = (label, n, ctl) => {
  for (let c = 0; c < n; c++) {
    acc = { gN: 0, gD: 0, tk: 0, tipT: 0, Tp: 0, n: 0, flMax: -1e9, s2: 0 };
    const r = b.run(nCyc / fs, c === 0 ? ctl : undefined);
    const a = acc; acc = null;
    const mdot = a.gD / cyc, Tg = a.gD > 0 ? a.gN / a.gD : NaN;
    const Tline = a.Tp / a.n;   // pipe temps derive from Tport x pK
    const Q = mdot * 287 * (a.tipT / a.n) / 101325, tflush = (Vp + Vv) / Q;
    const t = r.trace[r.trace.length - 1];
    console.log(`  ${label}${String(c).padStart(2)} t=${((c + 1) * cyc * 1000).toFixed(0).padStart(3)}ms rpm ${Math.round(t.rpm)} | Tgas-out ${Tg.toFixed(0)} K | Tport=egt ${Tline.toFixed(0)} | tip pT ${(a.tipT / a.n).toFixed(0)} oeTk ${(a.tk / a.n).toFixed(3)} | m_out ${(mdot * 1000).toFixed(0)} g/s Q ${(Q * 1000).toFixed(0)} L/s flush ${(tflush * 1000).toFixed(1)} ms | tip flow peak ${(a.flMax * 1000).toFixed(0)} g/s | src ${(10 * Math.log10(a.s2 / a.n)).toFixed(1)} dB`);
  }
};
const harm = (label, ctl, sec) => {
  if (ctl) b.run(sec, ctl);
  const nc = +(process.env.NC || 8); rec = { fl: [], src: [], mv: [] };
  b.run(nc * nCyc / fs); const x = rec; rec = null;
  const ff = rpm / 60 * 2 * (spec.cylinders || 4) / 4;   // firing frequency
  const n = x.fl.length, T = n / fs;
  const H = (arr, f) => { let m = 0; for (const v of arr) m += v / n; let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = 2 * Math.PI * f * i / fs, h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / n), v = (arr[i] - m) * h; re += v * Math.cos(w); im -= v * Math.sin(w); } return 4 * Math.hypot(re, im) / n; };
  const pw = fl => fl.reduce((s, f) => s + H(x.src, f) ** 2 / 2, 0), tot = x.src.reduce((s, v) => s + v * v, 0) / n;
  const P14 = pw([1, 2, 3, 4].map(k => k * ff)), P512 = pw([5, 6, 7, 8, 9, 10, 11, 12].map(k => k * ff)), Phalf = pw([0.5, 1.5, 2.5, 3.5, 4.5].map(k => k * ff)), P750 = pw([1, 2, 3, 4, 5, 6].map(k => k * 750));
  console.log(`  ${label.padEnd(18)} src power share: H1-4 ${(100 * P14 / tot).toFixed(0)}% H5-12 ${(100 * P512 / tot).toFixed(0)}% half-orders ${(100 * Phalf / tot).toFixed(0)}% 750Hz-mult ${(100 * P750 / tot).toFixed(0)}% | identity check src_H1 vs 0.159*oeTk*2pi*f*flow_H1`);
  let mx = -1e9, mn = 1e9, mean = 0; for (const v of x.fl) { mx = Math.max(mx, v); mn = Math.min(mn, v); mean += v / n; }
  const hs = [1, 2, 3, 4].map(k => H(x.fl, k * ff)), ss = [1, 2, 3, 4].map(k => H(x.src, k * ff));
  let vmx = 0; for (const v of x.mv) vmx = Math.max(vmx, v); const vh = [1, 2, 3, 4].map(k => H(x.mv, k * ff));
  console.log(`  ${label.padEnd(18)} VALVES sum m_out peak ${(vmx * 1000).toFixed(0)} g/s H1-4 ${vh.map(v => (v * 1000).toFixed(1)).join(' / ')} g/s`);
  let srms = 0; for (const v of x.src) srms += v * v; srms = Math.sqrt(srms / n);
  console.log(`  ${label.padEnd(18)} ff ${ff.toFixed(0)} Hz | tip flow mean ${(mean * 1000).toFixed(0)} peak ${(mx * 1000).toFixed(0)} min ${(mn * 1000).toFixed(0)} g/s | H1-4 ${hs.map(v => (v * 1000).toFixed(1)).join(' / ')} g/s | src rms ${(20 * Math.log10(srms)).toFixed(1)} dB H1-4 ${ss.map(v => (20 * Math.log10(v)).toFixed(1)).join(' / ')} dB | Tport ${S.Tport.toFixed(0)} rpm ${Math.round(S.omega * 30 / Math.PI)}`);
  return { hs, ss, srms, vh };
};
const F = harm('firing', null, 0);
cycles('fire', 2, {});
cycles('cut', 11, { motored: true });
const C1 = harm('cut 100-175ms', null, 0);
const C2 = harm('cut settled 1.2s', { motored: true }, 1.0);
const d = (a, b) => (20 * Math.log10(a / b)).toFixed(1);
console.log(`  motored/firing tip flow H1-4 dB: early ${C1.hs.map((v, i) => d(v, F.hs[i])).join(' / ')} | settled ${C2.hs.map((v, i) => d(v, F.hs[i])).join(' / ')}`);
console.log(`  motored/firing valve flow H1-4 dB: early ${C1.vh.map((v, i) => d(v, F.vh[i])).join(' / ')} | settled ${C2.vh.map((v, i) => d(v, F.vh[i])).join(' / ')}`);
console.log(`  motored/firing radiated src rms dB: early ${d(C1.srms, F.srms)} settled ${d(C2.srms, F.srms)}`);
