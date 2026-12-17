// preload: FREEZE=1 holds the exhaust line temperature at its value when motored first goes true
const path = require('node:path');
const B = require(path.join(path.resolve(process.argv[2]), 'tools', 'lib', 'bench.js'));
const ES = B.ES; const o = ES.netSetTemps; let frz = null;
global.__frz = { on: false };
ES.netSetTemps = function (N, Ta, Tp, snap, Tc) {
  if (global.__frz.on) { if (frz === null) frz = Tp; Tp = frz; } else frz = null;
  return o.call(this, N, Ta, Tp, snap, Tc);
};
