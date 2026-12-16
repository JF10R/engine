'use strict';
// Test helpers: load a subset of the kernel parts, and run a small network.
const path = require('node:path');
const CORE = path.resolve(__dirname, '..', '..', 'src', 'core');

function loadParts(files) {
  const ES = {};
  for (const f of files) require(path.join(CORE, f))(ES);
  return ES;
}
const BASE = ['const.js', 'dsp.js', 'orifice.js', 'net.js'];

function stepNet(ES, N) {
  ES.netRead(N); ES.netOrifices(N); ES.netJunctions(N); ES.netOpenEnds(N); ES.netVolumes(N); ES.netWrite(N);
}
module.exports = { loadParts, BASE, stepNet, CORE };
