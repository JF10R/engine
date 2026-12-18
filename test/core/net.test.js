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
    let out = 0;   // flow from the junction into the pipes
    for (const e of [1, 2, 4]) out += (N.pout[e] - N.pin[e]) / N.Zend[e];
    assert.ok(Math.abs(out - ext) < 1e-12, `net outflow ${out} vs injection ${ext}`);
  }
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

test('exhaust section temperature advects with transport delay V/Q and scales tip radiation by T/tRadRef', () => {
  const B = ES.netBuilder(FS);
  // primary (0.25 L, share 1/4) -> muffler (10 L, share 1) -> tip (0.5 L, share 1)
  const pri = B.pipe({ len: 0.4, dia: 0.0282, side: 1, k: K.kPrimary, up: [], share: 0.25 });
  const muf = B.pipe({ len: 0.5, dia: 0.16, side: 1, k: K.kMuffler, up: [pri], share: 1 });
  const tip = B.pipe({ len: 0.25, dia: 0.05, side: 1, k: K.kTip, up: [muf], share: 1 });
  B.external(B.A(pri), 'port');
  B.junction([B.B(pri), B.A(muf)]);
  B.junction([B.B(muf), B.A(tip)]);
  B.openEnd({ end: B.B(tip), radius: 0.025, stem: 1 });
  const N = ES.netBuild(B, 1);
  // snap hot at 1300 K, then step port gas to 450 K at 0.14 kg/s (H2 high-rpm flow)
  ES.netSetTemps(N, K.T0, 1300, true);
  const tPriHot = N.pT[pri], tTipHot = N.pT[tip], oeHot = N.oeTk[0];
  const dt64 = 64 / FS;
  for (let s = 0; s < 8; s++) ES.netSetTemps(N, K.T0, 450, false, K.T0, 0.14, dt64);   // ~10.7 ms
  const fracPri10 = (tPriHot - N.pT[pri]) / (tPriHot - (K.T0 + (450 - K.T0) * K.kPrimary));
  const fracTip10 = (tTipHot - N.pT[tip]) / (tTipHot - (K.T0 + (450 - K.T0) * K.kTip));
  assert.ok(fracPri10 > 0.7 && fracTip10 < 0.25, `at 11 ms: primary cooled ${(100 * fracPri10).toFixed(0)} %, tip cooled ${(100 * fracTip10).toFixed(0)} %`);
  for (let s = 0; s < 200; s++) ES.netSetTemps(N, K.T0, 450, false, K.T0, 0.14, dt64);   // ~270 ms settled
  assert.ok(Math.abs(N.pT[tip] - (K.T0 + (450 - K.T0) * K.kTip)) < 5, `tip settled at ${N.pT[tip].toFixed(1)} K`);
  assert.ok(N.oeTk[0] < oeHot * 0.65 && Math.abs(N.oeTk[0] - N.pT[tip] / K.tRadRef) < 1e-9, `oeTk ${oeHot.toFixed(3)} -> ${N.oeTk[0].toFixed(3)}`);
});
