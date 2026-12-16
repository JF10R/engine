// DSP coefficient helpers. Called at build time only (they may allocate); the per-sample filters are inlined by callers.
function esDsp(ES) {
  // One-pole low-pass coefficient: y += a*(x - y).
  // Scale that gives unit variance to uniform(-1,1) noise after two cascaded one-poles of coefficient a (§13: noise is low-passed at order 2).
  ES.noiseNorm2 = function (a) {
    if (!(a > 0)) return 0;
    var b = 1 - a, b2 = b * b;
    return Math.sqrt(3 * (1 - b2) * (1 - b2) * (1 - b2) / (a * a * a * a * (1 + b2)));
  };
  ES.onePoleA = function (fc, fs) {
    if (!(fc > 0)) return 0;
    if (fc >= 0.49 * fs) return 1;
    return 1 - Math.exp(-6.283185307179586 * fc / fs);
  };
  // RBJ biquads, normalised to a0 = 1. Layout [b0, b1, b2, a1, a2]; y = b0 x + b1 x1 + b2 x2 - a1 y1 - a2 y2.
  function rbj(type, f, q, fs, out, o) {
    f = Math.min(f, 0.45 * fs);
    var w = 6.283185307179586 * f / fs, cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * q);
    var b0, b1, b2, a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
    if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; }
    else if (type === 'hp') { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = (1 + cw) / 2; }
    else { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = (1 - cw) / 2; }
    out[o] = b0 / a0; out[o + 1] = b1 / a0; out[o + 2] = b2 / a0; out[o + 3] = a1 / a0; out[o + 4] = a2 / a0;
    return out;
  }
  ES.biquad = function (type, f, q, fs, out, o) { return rbj(type, f, q, fs, out || new Float64Array(5), o || 0); };
}
if (typeof module !== 'undefined') module.exports = esDsp;
