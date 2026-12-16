'use strict';
// Naturally aspirated output must stay bit-identical to the stage 1 reference (test/core/fixtures/na-reference.json).
// A deliberate kernel change that moves NA output: regenerate with `node test/core/bench/na-reference.js`.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const { fingerprint, OUT } = require('./bench/na-reference.js');

test('NA engines render bit-identical audio to the stage 1 reference', () => {
  const ref = require(OUT).engines, now = fingerprint(path.join(__dirname, '..', '..'));
  for (const id of Object.keys(ref)) assert.deepStrictEqual(now[id], ref[id], `${id}: NA output moved`);
});
