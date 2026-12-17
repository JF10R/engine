const ES = require(process.env.TREE + '/src/core/index.js');
const o = ES.netSetTemps;
ES.netSetTemps = function (N) { const r = o.apply(this, arguments); if (N.oeTk) N.oeTk.fill(1); return r; };
