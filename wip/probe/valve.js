'use strict';
// usage: node valve.js <tree root> <id>:<rpm>   (tree must carry the ES.hookEx line after pout[e] in sim.js)
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES, K = ES.K;
K.holdBw *= +(process.env.BW || 20);
const [id, rpmS] = process.argv[3].split(':'), rpm = +rpmS, spec = B.specById(id);
const b = B.open(spec, {}, { controls: { loadMode: 'hold', holdRpm: rpm, pedal: 1, mic: 'rear', dynamics: 0 } });
const S = b.sim._state(), fs = 48000, bore = S.cfg.bore, Ab = Math.PI * bore * bore / 4;
let rec = null; const Vprev = [];
ES.hookEx = function (i, ph, P, T, gam, V, m, pe, Z, Zc, me, cda, _fs) {
  const dVdt = Vprev[i] === undefined ? 0 : (V - Vprev[i]) * fs; Vprev[i] = V;
  if (!rec) return;
  const port = K.P0 + 2 * pe + Z * me;
  rec.all++; if (port < 1000) rec.sub++; if (port < rec.min) rec.min = port;
  if (K.P0 + 2 * pe < 1000) rec.subRaw++;
  if (cda > 1e-9) { rec.open++; if (port < 1000) rec.subOpen++; if (K.P0 + 2 * pe < 1000) rec.subRawOpen++; }
  if (i !== 0 || !(cda > 1e-9)) return;
  const a2r = K.P0 + 2 * pe, a2u = a2r < 100 ? 100 : a2r;
  const k = K.orK * cda / Math.sqrt(K.R * T), mch = k * P / (1 + k * Zc);
  const ch = Math.abs(me - mch) < 1e-6 * mch ? 1 : 0;
  const p1 = P - Zc * me, p2 = a2u + Z * me, ratio = p2 / p1;
  const est = cda * P * Math.sqrt(gam / (K.R * T)) * Math.pow(2 / (gam + 1), (gam + 1) / (2 * (gam - 1)));
  const rho = m / V, disp = rho * Math.max(0, -dVdt);   // = rho * piston speed * bore area (upward stroke only)
  const bin = Math.floor(ph / 20) * 20;
  let r = rec.bins.get(bin); if (!r) rec.bins.set(bin, r = { n: 0, me: 0, P: 0, a2r: 0, a2u: 0, port: 0, ratio: 0, ch: 0, est: 0, disp: 0 });
  r.n++; r.me += me; r.P += P; r.a2r += a2r; r.a2u += a2u; r.port += port; r.ratio += ratio; r.ch += ch; r.est += est; r.disp += disp;
};
const cyc = 120 / rpm;
const record = (label) => {
  rec = { bins: new Map(), all: 0, sub: 0, open: 0, subOpen: 0, subRaw: 0, subRawOpen: 0, min: 1e9 };
  b.run(cyc); const x = rec; rec = null;
  console.log(`${label}: exhaust-end samples (all cyl, whole cycle) <1 kPa abs ${(100 * x.sub / x.all).toFixed(1)}% | valve-open samples <1 kPa ${(100 * x.subOpen / x.open).toFixed(1)}% | min port ${(x.min / 1000).toFixed(0)} kPa abs | raw a2<1 kPa: all ${(100 * x.subRaw / x.all).toFixed(1)}% open ${(100 * x.subRawOpen / x.open).toFixed(1)}%`);
  console.log('  ph(deg) mdot(g/s) Pcyl(bar) a2raw(kPa) a2used(kPa) port(kPa abs) p2/p1 choked% est_choked(g/s) est_disp(g/s)');
  for (const k of [...x.bins.keys()].sort((p, q) => p - q)) {
    const r = x.bins.get(k), n = r.n;
    console.log(`  ${String(k).padStart(4)} ${(r.me / n * 1000).toFixed(1).padStart(8)} ${(r.P / n / 1e5).toFixed(2).padStart(7)} ${(r.a2r / n / 1000).toFixed(0).padStart(8)} ${(r.a2u / n / 1000).toFixed(0).padStart(8)} ${(r.port / n / 1000).toFixed(0).padStart(8)} ${(r.ratio / n).toFixed(2).padStart(6)} ${(100 * r.ch / n).toFixed(0).padStart(4)} ${(r.est / n * 1000).toFixed(1).padStart(8)} ${(r.disp / n * 1000).toFixed(1).padStart(8)}`);
  }
};
{ const N = S.N, e0 = S.priEnd[0];
  for (let i = 0; i < N.nj; i++) for (let j = N.jOff[i]; j < N.jOff[i + 1]; j++) if (N.jEnd[j] === (e0 ^ 1)) {
    const mem = []; for (let q = N.jOff[i]; q < N.jOff[i + 1]; q++) mem.push(`${N.pKey[N.jEnd[q] >> 1]}(r=${(2 * N.jInvZ[q] / N.jSum[i] - 1).toFixed(3)})`);
    console.log(`junction at cyl-0 primary far end: ${mem.join(' ')} | jExt ${N.jExt[i]}`); }
  const pk = N.pKey[e0 >> 1]; console.log(`cyl-0 port end ${e0} on pipe ${pk}`); }
b.run(spec.induction && spec.induction.length ? 5 : 2.5);
record(`${id} @${rpm} FIRING (cycle after 2.5 s warm-up)`);
b.run(0.2, { motored: true });
record(`${id} @${rpm} MOTORED (cycle starting 0.2 s after cut)`);
