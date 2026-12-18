'use strict';
// Builds dist/engine-sound.js: kernel parts, loader, data, host and facade in one UMD file.
// Sources are embedded verbatim (host.js rebuilds the worklet text from the kernel functions).
// `node tools/build-lib.js` writes the file; require() gives buildLib() for tests.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

function buildLib() {
  const version = JSON.parse(read('package.json')).version;
  const loader = read('src', 'core', 'index.js');
  const m = /var ES_PART_FILES = \[([^\]]*)\]/.exec(loader);
  if (!m) throw new Error('ES_PART_FILES not found in src/core/index.js');
  const parts = m[1].split(',').map(s => s.trim().replace(/^'|'$/g, ''));
  const files = [
    ...parts.map(f => ['src', 'core', f]), ['src', 'core', 'index.js'],
    ['data', 'layouts.js'], ['data', 'engines.js'], ['data', 'vehicles.js'], ['data', 'breath.js'],
    ['src', 'audio', 'host.js'], ['src', 'lib', 'facade.js']
  ];
  const banner = `/*! engine-sound v${version} | MIT | https://github.com/JF10R/engine\n` +
    ` * Real-time engine sound simulator. Physical model still being tuned, not validated. */\n`;
  const head = `(function (root, factory) {
  if (typeof module === 'object' && module && module.exports) module.exports = factory(root);
  else root.EngineSound = factory(root);
})(typeof globalThis !== 'undefined' ? globalThis : typeof self !== 'undefined' ? self : this, function (root) {
  // The embedded files take their browser branch: module/exports/require are undefined here.
  // host.js writes createEngineHost on this local window and reads AudioContext from the real global.
  var module, exports, require;
  var window = { get AudioContext() { return root.AudioContext; }, get webkitAudioContext() { return root.webkitAudioContext; } };
  var ES_LIB_VERSION = ${JSON.stringify(version)};
`;
  const body = files.map(f => `\n// ---- ${f.join('/')}\n${read(...f)}`).join('\n');
  return `${banner}${head}${body}\n  return ES_LIB_API;\n});\n`;
}

module.exports = { buildLib };

if (require.main === module) {
  const out = path.join(ROOT, 'dist', 'engine-sound.js');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buildLib());
  console.log(out, fs.statSync(out).size + ' bytes');
}
