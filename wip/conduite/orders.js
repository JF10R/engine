// output spectrum at steady full load: 1/6-octave bands, dB relative between rpms. node spec.js <tree> <id> rpm...
const path = require('node:path'); const B = require(path.join(path.resolve(process.argv[2]), 'tools', 'lib', 'bench.js'));
if (process.env.K) Object.assign(B.ES.K, JSON.parse(process.env.K));
const spec = B.specById(process.argv[3]), N = 32768, tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k), xr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, xi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi; } } }

const NO = 48, rpms = process.argv.slice(4).map(Number), tab = [];
for (const rpm of rpms) {
  const r = B.steady(spec, tune, { rpm, pedal: 1, settle: 2.5, seconds: 1, controls: { mic: 'rear', dynamics: 0 } });
  const re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = 0.5 * (r.L[i] + r.R[i]) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
  fft(re, im); const fc = rpm / 120, row = [];
  let tot = 0; for (let k = 1; k < N / 2; k++) tot += re[k] ** 2 + im[k] ** 2;
  for (let n = 1; n <= NO; n++) { const k0 = Math.round(n * fc * N / B.FS); let e = 0; for (let k = k0 - 3; k <= k0 + 3; k++) e += re[k] ** 2 + im[k] ** 2; row.push(10 * Math.log10(e + 1e-30)); }
  tab.push({ rpm, row, tot: 10 * Math.log10(tot) });
}
console.log('total dB: ' + tab.map(t => t.rpm + ' ' + t.tot.toFixed(1)).join(' | '));
// per half-order: level at each rpm, relative to its mean; show orders carrying energy
const top = tab.map(t => Math.max(...t.row));
for (let n = 1; n <= NO; n++) {
  const lv = tab.map(t => t.row[n - 1]), mx = Math.max(...lv), at = rpms[lv.indexOf(mx)];
  if (mx < Math.max(...top) - 25) continue;
  console.log(`order ${(n / 2).toFixed(1).padStart(5)} | ` + lv.map(x => x.toFixed(0).padStart(4)).join('') + ` | max at ${at} rpm = ${(n / 2 * at / 60).toFixed(0)} Hz`);
}
