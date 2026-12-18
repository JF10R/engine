'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadParts, BASE, stepNet } = require('./util.js');
const ES = loadParts(BASE), K = ES.K;
const FS = 48000;

test('pipe delays a wave by L/c', () => {
  const B = ES.netBuilder(FS);
  const p = B.pipe({ len: 1.0, dia: 0.04, side: 0, gain: 1, fc: 0 });
  B.external(B.A(p), 'test'); B.external(B.B(p), 'test');
  const N = ES.netBuild(B, 1);
  const c = Math.sqrt(K.gAir * K.R * K.T0), D = 1.0 / c * FS;
  // write one impulse into the A->B line at n = 0; read at end B
  let peakAt = -1, peak = 0, cen = 0, tot = 0;
  for (let n = 0; n < 400; n++) {
    ES.netRead(N);
    const y = N.pin[1];
    if (Math.abs(y) > peak) { peak = Math.abs(y); peakAt = n; }
    cen += n * y; tot += y;
    N.pout[0] = n === 0 ? 1 : 0; N.pout[1] = 0;
    ES.netWrite(N);
  }
  // linear interpolation splits the impulse over floor(D), ceil(D): centroid = D exactly
  assert.ok(Math.abs(cen / tot - D) < 1e-9, `centroid ${cen / tot}, expected ${D}`);
  assert.ok(Math.abs(tot - 1) < 1e-9);
  assert.ok(peakAt === Math.floor(D) || peakAt === Math.ceil(D));
});

test('junction conserves mass, with and without injection', () => {
  const B = ES.netBuilder(FS);
  const a = B.pipe({ len: 0.5, dia: 0.04 }), b = B.pipe({ len: 0.3, dia: 0.03 }), c = B.pipe({ len: 0.7, dia: 0.05 });
  B.junction([B.B(a), B.A(b), B.A(c)]);
  B.closedEnd(B.A(a)); B.closedEnd(B.B(b)); B.closedEnd(B.B(c));
  const N = ES.netBuild(B, 1);
  N.pin[1] = 1234; N.pin[2] = -300; N.pin[4] = 77;
  for (const ext of [0, 0.05]) {
    N.jExt[0] = ext;
    ES.netJunctions(N);
    let out = 0;   // finite-amplitude mass flow from the junction into the pipes (-endFlow)
    const ps = [];
    for (const e of [1, 2, 4]) { out -= ES.endFlow(N, e); ps.push(ES.endPressure(N, e)); }
    assert.ok(Math.abs(out - ext) < 1e-10, `net outflow ${out} vs injection ${ext}`);
    assert.ok(ps.every(p => p > 0 && Math.abs(p - ps[0]) < 1e-6), `equal positive branch pressures: ${ps}`);
  }
});

test('finite-amplitude Riemann waves: small-amplitude matches linear to < 1e-3, extreme rarefaction stays strictly positive', () => {
  const B = ES.netBuilder(FS);
  const pAir = B.pipe({ len: 0.5, dia: 0.04, side: 0 });
  const pExh = B.pipe({ len: 0.5, dia: 0.04, side: 1, k: 0.92 });
  B.external(B.A(pAir), 't'); B.closedEnd(B.B(pAir));
  B.external(B.A(pExh), 't'); B.closedEnd(B.B(pExh));
  const N = ES.netBuild(B, 1);
  // Small amplitude (50 Pa wave): Riemann matches linear pressure and flow to < 1e-3 (exact dRho/Rho0 ~ 5e-4)
  for (const e of [0, 2]) {
    N.pin[e] = 50; N.pout[e] = 20;
    const pLin = K.P0 + 70, mLin = (50 - 20) / N.Zend[e];
    const pR = ES.endPressure(N, e), mR = ES.endFlow(N, e);
    assert.ok(Math.abs((pR - K.P0) / (pLin - K.P0) - 1) < 1e-3, `small-amp gauge P: ${pR - K.P0} vs 70`);
    assert.ok(Math.abs(mR / mLin - 1) < 1e-3, `small-amp flow: ${mR} vs ${mLin}`);
  }
  // Extreme rarefaction (-120 kPa at closed exhaust end): linear gives -138.7 kPa, Riemann gives ~6.1 kPa abs (> 0)
  N.pin[3] = -1.2e5; ES.netOpenEnds(N);   // closed end sets pout[3] = pin[3]
  const pRare = ES.endPressure(N, 3);
  assert.ok(pRare > 4000 && pRare < 9000, `closed exhaust end under -120 kPa rarefaction: ${(pRare / 1000).toFixed(2)} kPa abs`);
  // Pipe-to-pipe orifice: finite-amplitude mass conservation and positive pressures under strong pressure difference
  const B2 = ES.netBuilder(FS);
  const pa = B2.pipe({ len: 0.4, dia: 0.04, side: 1, k: 0.85 }), pb = B2.pipe({ len: 0.4, dia: 0.04, side: 1, k: 0.72 });
  B2.closedEnd(B2.A(pa)); B2.closedEnd(B2.B(pb));
  B2.orifice({ end: B2.B(pa) }, { end: B2.A(pb) }, { cda: 4e-4 });
  const N2 = ES.netBuild(B2, 1);
  N2.pin[1] = 1.5e5; N2.pin[2] = -1.2e5;
  ES.netOrifices(N2);
  const m1 = ES.endFlow(N2, 1), m2 = -ES.endFlow(N2, 2);
  assert.ok(N2.oFlow[0] > 0 && Math.abs(m1 - N2.oFlow[0]) < 1e-9 && Math.abs(m2 - N2.oFlow[0]) < 1e-9, `orifice mass: ${N2.oFlow[0]} vs ${m1} / ${m2}`);
  assert.ok(ES.endPressure(N2, 1) > 0 && ES.endPressure(N2, 2) > 0, 'both pipe-orifice ports stay strictly positive');
});

test('open end reflects with sign inversion at low frequency, transmits at high frequency', () => {
  const B = ES.netBuilder(FS);
  const p = B.pipe({ len: 0.5, dia: 0.05 });
  B.external(B.A(p), 'test'); B.openEnd({ end: B.B(p), radius: 0.025 });
  const N = ES.netBuild(B, 1);
  const run = f => {
    N.oeLp[0] = 0; let num = 0, den = 0;
    for (let n = 0; n < 9600; n++) {
      const x = Math.sin(2 * Math.PI * f * n / FS);
      N.pin[1] = x; ES.netOpenEnds(N);
      if (n > 4800) { num += N.pout[1] * x; den += x * x; }
    }
    return num / den;
  };
  const low = run(30), high = run(10000);
  assert.ok(low < -0.99, `low-frequency reflection ${low}`);
  assert.ok(Math.abs(high) < 0.5, `high-frequency reflection ${high}`);
});

test('volume between two orifices: equalises without overshoot', () => {
  const B = ES.netBuilder(FS);
  const v0 = B.volume({ V: 0.002, side: 0, P: 2e5 }), v1 = B.volume({ V: 0.002, side: 0, P: 1e5 });
  B.orifice({ vol: v0 }, { vol: v1 }, { cda: 5e-4 });
  const N = ES.netBuild(B, 1);
  const m0 = N.vm[0] + N.vm[1];
  let prevDp = N.vP[0] - N.vP[1];
  for (let n = 0; n < 48000; n++) {
    ES.netOrifices(N); ES.netVolumes(N);
    const dp = N.vP[0] - N.vP[1];
    assert.ok(dp >= -1e-6 && dp <= prevDp + 1e-9, `overshoot or growth at ${n}: ${dp}`);
    prevDp = dp;
  }
  assert.ok(prevDp < 1, `not equalised: ${prevDp}`);
  assert.ok(Math.abs(N.vm[0] + N.vm[1] - m0) < 1e-12, 'mass not conserved');
});

test('pipe between volume and open end: mean flow passes, network stays finite', () => {
  const B = ES.netBuilder(FS);
  const v = B.volume({ V: 0.01, side: 0, P: 1.3e5 });
  const p = B.pipe({ len: 1.2, dia: 0.04 });
  B.orifice({ vol: v }, { end: B.A(p) }, { cda: 0.9 * Math.PI * 0.02 * 0.02 });
  B.openEnd({ end: B.B(p), radius: 0.02 });
  const N = ES.netBuild(B, 1);
  for (let n = 0; n < 48000; n++) {
    stepNet(ES, N);
    assert.ok(Number.isFinite(N.vP[0]));
  }
  assert.ok(Math.abs(N.vP[0] - K.P0) < 200, `volume ends at ${N.vP[0]}`);
});
