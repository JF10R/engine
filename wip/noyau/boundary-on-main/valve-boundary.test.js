'use strict';
// Valve boundary: the exhaust orifice and the primary pipe end must see the same port pressure and carry the same mass.
const test = require('node:test');
const assert = require('node:assert');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const F = require('./fixtures.js');
const K = ES.K;

test('orifice: incoming wave a2 <= 0 (port below vacuum) gives the choked flow for these ports, finite, either side order', () => {
  const Zc = 3e4, Zp = 343 / 0.0012, cda = 4e-4, T = 1100, P = 4e5;
  const k = K.orK * cda / Math.sqrt(K.R * T), mch = k * P / (1 + k * Zc);
  for (const a2 of [100, 0, -1e5, -3e5, -1e7]) {
    const m = ES.orifice(P, Zc, T, a2, Zp, 700, cda), n = ES.orifice(a2, Zp, 700, P, Zc, T, cda);
    assert.ok(Number.isFinite(m) && Number.isFinite(n), `NaN at a2=${a2}`);
    if (a2 <= 0) assert.ok(Math.abs(m - mch) <= 1e-12 * mch, `a2=${a2}: ${m} vs choked ${mch}`);
    assert.ok(Math.abs(m + n) <= 1e-12 * Math.abs(m), `swap a2=${a2}: ${m} vs ${n}`);
  }
  // a2 < 0 with a large downstream Z can still be subsonic (a2 + Z2*m > b*P1): the root must satisfy the §2 law
  let subNeg = 0;
  for (const Z2 of [2.9e5, 9e5, 3e6]) for (let a2 = -3e5; a2 <= 3e5; a2 += 5e3) {
    const m = ES.orifice(P, Zc, T, a2, Z2, 700, cda), p1 = P - Zc * m, p2 = a2 + Z2 * m, b = K.orB;
    const res = p2 <= b * p1 ? Math.abs(m - k * p1) / (k * p1) : Math.abs((m / k) ** 2 - (p1 * p1 - ((p2 - b * p1) / (1 - b)) ** 2)) / (p1 * p1);
    assert.ok(Number.isFinite(m) && res < 1e-9, `a2=${a2} Z2=${Z2}: m ${m} residual ${res}`);
    if (a2 < 0 && p2 > b * p1) subNeg++;
  }
  assert.ok(subNeg > 0, 'no subsonic case with a2 < 0: sweep is vacuous');
});

test('exhaust valve: orifice flow = pipe-end flow (pout-pin)/Z and same port pressure, over one cycle, port below vacuum', () => {
  const rpm = 6000;
  const sim = ES.createSim(ES.buildConfig(F.I4, {}, LAYOUTS), { sampleRate: 48000, seed: 3 });
  sim.setControls({ engineOn: true, pedal: 1, loadMode: 'hold', holdRpm: rpm, dynamics: 0 });
  const bl = new Float32Array(128), br = new Float32Array(128);
  for (let o = 0; o < 0.3 * 48000; o += 128) sim.process(bl, br);
  const S = sim._state(), N = S.N, pri = Array.from(S.priEnd), orig = ES.orificeB, calls = [];
  // force the sub-vacuum port regime (blowdown reflected by a linear junction): primary 0's incoming wave -120 kPa
  const read = ES.netRead, e0 = pri[0]; let nNeg = 0;
  ES.netRead = function (n) { read(n); n.pin[e0] -= 1.2e5; };
  // exhaust calls: side 2 a primary end, side 1 the cylinder (Zc, no pipe impedance); Zend moves with temperature
  ES.orificeB = function (b) {
    orig(b);
    if (!pri.some(e => N.Zend[e] === b[4]) || N.Zend.some(z => z === b[1])) return;
    calls.push(b[3], b[4], b[7]); if (b[3] <= 0) nNeg++;
  };
  const one = new Float32Array(1), one2 = new Float32Array(1), n = Math.round(120 / rpm * 48000);
  let mOr = 0, mNet = 0, gap = 0, nOpen = 0;
  try {
    for (let s = 0; s < n; s++) {
      const z = pri.map(e => N.Zend[e]);   // impedance of this sample (netSetTemps may move it at the sample's end)
      calls.length = 0; sim.process(one, one2);
      pri.forEach((e, q) => { mNet += (N.pout[e] - N.pin[e]) / z[q]; });
      for (let c = 0; c < calls.length; c += 3) {
        const p2 = calls[c] + calls[c + 1] * calls[c + 2]; mOr += calls[c + 2]; nOpen++;
        let best = Infinity;   // the primary end whose network port pressure matches this call
        for (const e of pri) best = Math.min(best, Math.abs(p2 - (K.P0 + N.pin[e] + N.pout[e])));
        gap = Math.max(gap, best);
      }
    }
  } finally { ES.orificeB = orig; ES.netRead = read; }
  assert.ok(nNeg > 20, `exhaust calls with a2 <= 0: ${nNeg}`);
  assert.ok(Number.isFinite(mOr) && Array.from(S.cm).concat(Array.from(S.cT)).every(Number.isFinite), 'non-finite state');
  assert.ok(nOpen > n / 2, `exhaust valve calls ${nOpen} over ${n} samples`);
  assert.ok(mOr > 0, `net exhaust mass ${mOr}`);
  assert.ok(Math.abs(mOr - mNet) <= 1e-9 * Math.abs(mOr), `orifice ${mOr} vs pipe end ${mNet}`);
  assert.ok(gap <= 1e-6, `orifice vs network port pressure gap ${gap} Pa`);
});
