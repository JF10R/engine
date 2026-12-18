'use strict';
// Specs of a parked file (data/parked/*.js, not loaded by the page) in the catalogue's form, for kernel-property tests.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');

function load(name) {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'data', 'parked', name + '.js'), 'utf8');
  // JSON round trip: plain objects of this realm (the vm context's arrays fail instanceof Array)
  const out = JSON.parse(vm.runInNewContext(src + ';JSON.stringify({ E: PARKED_ENGINES, V: PARKED_VEHICLES, B: typeof PARKED_BREATH === "undefined" ? {} : PARKED_BREATH })'));
  const byId = id => {
    const e = out.E.find(x => x.id === id);
    if (!e) throw new Error(`unknown parked engine: ${id}`);
    return Object.assign({}, e, { vehicle: out.V[id] }, out.B[id] ? { breath: out.B[id] } : null);
  };
  return { engines: out.E, vehicles: out.V, breath: out.B, byId };
}

module.exports = { load };
