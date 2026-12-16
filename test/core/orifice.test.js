'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { loadParts, BASE } = require('./util.js');
const ES = loadParts(BASE), K = ES.K, or = ES.orifice;

const Zp = 343 / 0.0012;            // pipe end, 39 mm
const Zc = (1 / 48000) * 1.35 * 287 * 900 / 3e-4;   // cylinder port
const cda = 4e-4;

function residual(a1, Z1, T1, a2, Z2, T2, m) {
  // implicit equation of §2 with side 1 upstream; returns relative error
  const k = K.orK * cda / Math.sqrt(K.R * T1), b = K.orB;
  const P1 = a1 - Z1 * m, P2 = a2 + Z2 * m;
  if (P2 <= b * P1) return Math.abs(m - k * P1) / (k * P1);
  const rhs = P1 * P1 - ((P2 - b * P1) / (1 - b)) ** 2;
  return Math.abs((m / k) ** 2 - rhs) / (P1 * P1);
}

test('orifice: zero flow at equal pressure, zero below CdA threshold', () => {
  assert.strictEqual(or(2e5, Zc, 900, 2e5, Zp, 600, cda), 0);
  assert.strictEqual(or(3e5, Zc, 900, 1e5, Zp, 600, 1e-10), 0);
});

test('orifice: monotonic in pressure difference', () => {
  let prev = -Infinity;
  for (let a1 = 0.5e5; a1 <= 8e5; a1 += 1e3) {
    const m = or(a1, Zc, 900, 1.2e5, Zp, 600, cda);
    assert.ok(m >= prev - 1e-15, `not monotonic at a1=${a1}: ${m} < ${prev}`);
    prev = m;
  }
});

test('orifice: antisymmetric under side swap', () => {
  for (const [a1, a2] of [[3e5, 1e5], [1.05e5, 1e5], [8e5, 1.1e5], [0.4e5, 1e5]]) {
    const m = or(a1, Zc, 900, a2, Zp, 600, cda), n = or(a2, Zp, 600, a1, Zc, 900, cda);
    assert.ok(Math.abs(m + n) <= 1e-12 * Math.abs(m), `${m} vs ${n}`);
  }
});

test('orifice: returned flow satisfies the implicit equation (sub- and supersonic)', () => {
  for (const a1 of [1.01e5, 1.2e5, 1.6e5, 2e5, 3e5, 6e5, 2e6]) {
    const m = or(a1, Zc, 900, 1e5, Zp, 600, cda);
    assert.ok(m > 0);
    assert.ok(residual(a1, Zc, 900, 1e5, Zp, 600, m) < 1e-9, `a1=${a1} residual ${residual(a1, Zc, 900, 1e5, Zp, 600, m)}`);
  }
});

test('orifice: continuous across the choke boundary', () => {
  let prev = or(1.5e5, Zc, 900, 1e5, Zp, 600, cda), maxJump = 0;
  for (let a1 = 1.5e5; a1 < 4e5; a1 += 10) {
    const m = or(a1, Zc, 900, 1e5, Zp, 600, cda);
    maxJump = Math.max(maxJump, Math.abs(m - prev)); prev = m;
  }
  // slope bound: dm/da1 <= k ~ 1.2e-6 per Pa -> 10 Pa steps give < 2e-5
  assert.ok(maxJump < 2e-5, `jump ${maxJump}`);
});

test('orifice: finite for extreme and degenerate ports', () => {
  for (const [a1, a2] of [[1e7, 100], [100, 1e7], [1e5, -5e4], [5e3, 4e3]]) {
    const m = or(a1, Zc, 900, a2, Zp, 600, cda);
    assert.ok(Number.isFinite(m), `${a1},${a2} -> ${m}`);
  }
});
