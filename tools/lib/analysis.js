'use strict';
// Signal measurements for the acceptance checks. No dependency; plain arrays in, numbers out.

// In-place radix-2 FFT on Float64Array re/im (length must be a power of two).
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}

// Power spectrum of the last 2^k samples of x (Hann window). Returns { power: Float64Array(n/2), n, binHz }.
function powerSpectrum(x, fs, maxN = 65536) {
  let n = 1; while (n * 2 <= Math.min(x.length, maxN)) n *= 2;
  const re = new Float64Array(n), im = new Float64Array(n), off = x.length - n;
  for (let i = 0; i < n; i++) re[i] = x[off + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
  fft(re, im);
  const power = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) power[i] = (re[i] * re[i] + im[i] * im[i]) / (n * n);
  return { power, n, binHz: fs / n };
}

const dB = p => 10 * Math.log10(Math.max(p, 1e-30));

function bandPower(spec, f1, f2) {
  let s = 0;
  const a = Math.max(1, Math.floor(f1 / spec.binHz)), b = Math.min(spec.power.length - 1, Math.ceil(f2 / spec.binHz));
  for (let i = a; i <= b; i++) s += spec.power[i];
  return s;
}

// Power at each crank order (1 order = rpm/60 Hz), every `step` order up to maxOrder.
// Each line collects ±halfWidth order around its centre, so a ±1 % speed ripple still lands in it.
function orderSpectrum(x, fs, rpm, { maxOrder = 12, step = 0.5, halfWidth = 0.12 } = {}) {
  const spec = powerSpectrum(x, fs), f1 = rpm / 60, out = [];
  for (let o = step; o <= maxOrder + 1e-9; o += step) {
    out.push({ order: Math.round(o / step) * step, power: bandPower(spec, (o - halfWidth) * f1, (o + halfWidth) * f1) });
  }
  return out;
}

// Share of order energy that is NOT on a multiple of `fireOrder` (in dB relative to the firing lines).
// Even-firing engine through one pipe: strongly negative. Uneven banks or unequal headers: close to 0 or above.
function offFiringRatioDb(orders, fireOrder) {
  let on = 0, off = 0;
  for (const { order, power } of orders) {
    const k = order / fireOrder;
    if (Math.abs(k - Math.round(k)) < 1e-6) on += power; else off += power;
  }
  return dB(off) - dB(on);
}

function stats(x) {
  let s = 0, s2 = 0, pk = 0, bad = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (!Number.isFinite(v)) { bad++; continue; }
    s += v; s2 += v * v; if (Math.abs(v) > pk) pk = Math.abs(v);
  }
  const n = Math.max(1, x.length - bad), mean = s / n, rms = Math.sqrt(s2 / n);
  return { rms, rmsDb: 20 * Math.log10(Math.max(rms, 1e-15)), peak: pk, dc: mean, nonFinite: bad };
}

// Largest sample-to-sample jump, as a click detector around a reconfigure.
function maxStep(x, from = 1, to = x.length) {
  let m = 0;
  for (let i = Math.max(1, from); i < to; i++) { const d = Math.abs(x[i] - x[i - 1]); if (d > m) m = d; }
  return m;
}

function centroidHz(x, fs, fLo = 30, fHi = 12000) {
  const spec = powerSpectrum(x, fs);
  let num = 0, den = 0;
  for (let i = Math.ceil(fLo / spec.binHz); i < spec.power.length && i * spec.binHz <= fHi; i++) { num += i * spec.binHz * spec.power[i]; den += spec.power[i]; }
  return den > 0 ? num / den : 0;
}

// Energy between f1 and f2 relative to the whole band, in dB.
function bandShareDb(x, fs, f1, f2, fLo = 30, fHi = 16000) {
  const spec = powerSpectrum(x, fs);
  return dB(bandPower(spec, f1, f2)) - dB(bandPower(spec, fLo, fHi));
}

function mid(L, R) { const m = new Float64Array(L.length); for (let i = 0; i < m.length; i++) m[i] = 0.5 * (L[i] + R[i]); return m; }

// Normalised correlation of the two channels: 1 = identical (mono), near 0 = unrelated.
function correlation(L, R) {
  let a = 0, b = 0, c = 0;
  for (let i = 0; i < L.length; i++) { a += L[i] * R[i]; b += L[i] * L[i]; c += R[i] * R[i]; }
  return b > 0 && c > 0 ? a / Math.sqrt(b * c) : 0;
}

// Pitched or hiss: power around the half-order lines over power midway between them, up to maxOrder (dB).
// White noise gives 0 dB. Keep maxOrder low when the speed wanders (idle): a line at order n moves n times as far.
function tonalDb(x, fs, rpm, { maxOrder = 12, halfWidth = 0.1 } = {}) {
  const spec = powerSpectrum(x, fs, 262144), f1 = rpm / 60; let on = 0, off = 0;
  for (let o = 0.5; o <= maxOrder + 1e-9; o += 0.5) { on += bandPower(spec, (o - halfWidth) * f1, (o + halfWidth) * f1); off += bandPower(spec, (o + 0.25 - halfWidth) * f1, (o + 0.25 + halfWidth) * f1); }
  return dB(on / off);
}
// Share of samples at or near full scale.
// A-weighted level in dB re full scale (or re the unit of x): what an ear makes of the level, to rank loudness.
function levelDbA(x, fs) {
  const spec = powerSpectrum(x, fs, 65536); let s = 0;
  for (let i = 1; i < spec.power.length; i++) {
    const f2 = (i * spec.binHz) ** 2, ra = 12194 ** 2 * f2 * f2 / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
    s += spec.power[i] * (ra * 1.2589) ** 2;
  }
  return dB(2 * s / 0.375);
}

function clipShare(x, level = 0.98) { let n = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > level) n++; return n / Math.max(1, x.length); }

module.exports = { fft, powerSpectrum, bandPower, orderSpectrum, offFiringRatioDb, stats, maxStep, centroidHz, bandShareDb, mid, correlation, dB, tonalDb, clipShare, levelDbA };
