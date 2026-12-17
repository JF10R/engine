'use strict';
// node floorprobe.js <tree> id:rpm  -> share of samples where an exhaust pipe end would sit below pFloor (pre-floor), min pre-floor end pressure
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const ES = B.ES, K = ES.K;
let post = 1e9, mnA = 1e9, S = null, on = false, n = 0, nf = 0, mn = 1e9, mnPort = 1e9;
const orig = ES.netWrite;
ES.netWrite = function (N) {
  if (on && S && S.N === N) {
    n++; let f = 0;
    for (let L = 0; L < N.nl; L++) {
      if (N.pSide[L >> 1] !== 1) continue;
      const p = K.P0 + N.pin[L] + N.pout[L];
      if (p < mn) mn = p;
      if (p < (K.pFloor || -1e9)) f = 1;
    }
    const e = S.priEnd[0], pp = K.P0 + N.pin[e] + N.pout[e]; if (pp < mnPort) mnPort = pp; const aa = K.P0 + 2 * N.pin[e]; if (aa < mnA) mnA = aa;
    nf += f;
  }
  orig(N);
  if (on && S && S.N === N) { const e = S.priEnd[0], q = K.P0 + N.pin[e] + N.pout[e]; if (q < post) post = q; }
};
const [id, rpmS] = process.argv[3].split(':');
const b = B.open(B.specById(id), {}, { controls: { loadMode: 'hold', holdRpm: +rpmS, pedal: 1, mic: 'rear', dynamics: 0 } });
S = b.sim._state();
b.run(1.5); on = true; b.run(0.5);
console.log(id, rpmS, 'firing: samples with an exhaust end below pFloor (pre-floor)', (100 * nf / n).toFixed(1) + '%',
  '| min exhaust end P', (mn / 1000).toFixed(0), 'kPa abs | min port 0', (mnPort / 1000).toFixed(0), "kPa abs | min P0+2pin port 0", (mnA / 1000).toFixed(0), "kPa | post-floor port 0 min", (post / 1000).toFixed(1), "kPa abs");
