'use strict';
// Valve boundary: exhaust/intake orifices and pipe ends see the exact same positive Riemann port pressure and carry the exact same mass.
const test = require('node:test');
const assert = require('node:assert');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const F = require('./fixtures.js');
const K = ES.K;

test('orifice: incoming wave a2 <= 0 gives the choked flow for these ports, finite, either side order', () => {
  const Zc = 3e4, Zp = 343 / 0.0012, cda = 4e-4, T = 1100, P = 4e5;
  const k = K.orK * cda / Math.sqrt(K.R * T), mch = k * P / (1 + k * Zc);
  for (const a2 of [100, 0, -1e5, -3e5, -1e7]) {
    const m = ES.orifice(P, Zc, T, a2, Zp, 700, cda), n = ES.orifice(a2, Zp, 700, P, Zc, T, cda);
    assert.ok(Number.isFinite(m) && Number.isFinite(n), `NaN at a2=${a2}`);
    if (a2 <= 0) assert.ok(Math.abs(m - mch) <= 1e-12 * mch, `a2=${a2}: ${m} vs choked ${mch}`);
    assert.ok(Math.abs(m + n) <= 1e-12 * Math.abs(m), `swap a2=${a2}: ${m} vs ${n}`);
  }
  let subNeg = 0;
  for (const Z2 of [2.9e5, 9e5, 3e6]) for (let a2 = -3e5; a2 <= 3e5; a2 += 5e3) {
    const m = ES.orifice(P, Zc, T, a2, Z2, 700, cda), p1 = P - Zc * m, p2 = a2 + Z2 * m, b = K.orB;
    const res = p2 <= b * p1 ? Math.abs(m - k * p1) / (k * p1) : Math.abs((m / k) ** 2 - (p1 * p1 - ((p2 - b * p1) / (1 - b)) ** 2)) / (p1 * p1);
    assert.ok(Number.isFinite(m) && res < 1e-9, `a2=${a2} Z2=${Z2}: m ${m} residual ${res}`);
    if (a2 < 0 && p2 > b * p1) subNeg++;
  }
  assert.ok(subNeg > 0, 'no subsonic case with a2 < 0: sweep is vacuous');
});

test('exhaust valve: strictly positive port pressure, exact mass conservation (< 1e-9) and zero pressure gap under -120 kPa rarefaction', () => {
  const rpm = 6000;
  const sim = ES.createSim(ES.buildConfig(F.I4, {}, LAYOUTS), { sampleRate: 48000, seed: 3 });
  sim.setControls({ engineOn: true, pedal: 1, loadMode: 'hold', holdRpm: rpm, dynamics: 0 });
  const bl = new Float32Array(128), br = new Float32Array(128);
  for (let o = 0; o < 0.3 * 48000; o += 128) sim.process(bl, br);
  const S = sim._state(), N = S.N, pri = Array.from(S.priEnd);
  const origVP = ES.orificeVolPipeB, read = ES.netRead, e0 = pri[0];
  let nStrong = 0, minPort = Infinity, subZero = 0, mOr = 0, mNet = 0, gap = 0, nOpen = 0;
  const calls = [];
  // Force strong rarefaction (-120 kPa incoming wave) that caused sub-vacuum port pressures in the linear network
  ES.netRead = function (n) { read(n); n.pin[e0] -= 1.2e5; };
  ES.orificeVolPipeB = function (n, e2) {
    origVP(n, e2);
    if (pri.indexOf(e2) >= 0) {
      calls.push(e2, n.ob[3], n.ob[7]);
      if (e2 === e0 && n.pin[e0] <= -1e5) nStrong++;
    }
  };
  const one = new Float32Array(1), one2 = new Float32Array(1), n = Math.round(120 / rpm * 48000);
  try {
    for (let s = 0; s < n; s++) {
      const z = pri.map(e => N.Zend[e]);   // impedance of this sample (netSetTemps may move it at the sample's end)
      calls.length = 0; sim.process(one, one2);
      pri.forEach((e, q) => {
        const pe = ES.endPressure(N, e);
        if (pe < minPort) minPort = pe;
        if (pe <= 0) subZero++;
        mNet += -ES.endFlow(N, e) * (N.Zend[e] / z[q]);   // flow into pipe at the sample's Z
      });
      for (let c = 0; c < calls.length; c += 3) {
        const e = calls[c], pOr = calls[c + 1], m = calls[c + 2];
        mOr += m; nOpen++;
        gap = Math.max(gap, Math.abs(pOr - ES.endPressure(N, e)));
      }
    }
  } finally { ES.orificeVolPipeB = origVP; ES.netRead = read; }
  assert.ok(nStrong > 20, `strong rarefaction exhaust calls: ${nStrong}`);
  assert.strictEqual(subZero, 0, `sub-zero port pressure samples: ${subZero}`);
  assert.ok(minPort > 0, `minimum port pressure ${minPort} Pa abs must stay strictly positive`);
  assert.ok(Number.isFinite(mOr) && Array.from(S.cm).concat(Array.from(S.cT)).every(Number.isFinite), 'non-finite state');
  assert.ok(nOpen > n / 2, `exhaust valve calls ${nOpen} over ${n} samples`);
  assert.ok(mOr > 0, `net exhaust mass ${mOr}`);
  assert.ok(Math.abs(mOr - mNet) <= 1e-9 * Math.abs(mOr), `orifice mass ${mOr} vs pipe end ${mNet}`);
  assert.ok(gap <= 1e-6, `orifice vs network port pressure gap ${gap} Pa`);
});

test('Ninja H2 at 13 000 rpm WOT: exhaust and intake port pressures stay strictly positive across a full cycle', () => {
  const B = require('../../tools/lib/bench.js');
  const H2 = B.specById('kawasaki-ninja-h2');
  const b = B.open(H2, {}, { controls: { loadMode: 'hold', holdRpm: 13000, pedal: 1, dynamics: 0 } });
  b.run(4);
  const S = b.sim._state(), N = S.N, fs = 48000, cyc = Math.round(120 / 13000 * fs);
  const one = new Float32Array(1), one2 = new Float32Array(1);
  let minExh = Infinity, minIn = Infinity, subZero = 0;
  for (let s = 0; s < cyc; s++) {
    b.sim.process(one, one2);
    for (let i = 0; i < S.n; i++) {
      const pe = ES.endPressure(N, S.priEnd[i]), pi = ES.endPressure(N, S.runEnd[i]);
      if (pe < minExh) minExh = pe; if (pi < minIn) minIn = pi;
      if (pe <= 0 || pi <= 0) subZero++;
    }
  }
  const tel = b.sim.telemetry();
  assert.strictEqual(subZero, 0, `sub-zero port pressure samples on H2 @ 13000 rpm: ${subZero}`);
  assert.ok(minExh > 10000 && minIn > 10000, `H2 @ 13000 rpm min pressures: exh ${(minExh / 1000).toFixed(1)} kPa, in ${(minIn / 1000).toFixed(1)} kPa`);
  assert.ok(tel.power_kW > 150 && Number.isFinite(tel.power_kW), `H2 @ 13000 rpm power ${tel.power_kW.toFixed(1)} kW`);
});
