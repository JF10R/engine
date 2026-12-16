'use strict';
// NA non-regression fingerprint: test-i4 and test-v8, B.open(spec, {}) with the default seed, b.run(2) -> { L, R };
// plus test-i4 held at 4000 rpm: full throttle, lift-off (decel cut), then a swap to the straight pipe (reconfigure).
// usage: node test/core/bench/na-reference.js [treeRoot] [outFile]
// defaults: this repo, test/core/fixtures/na-reference.json. Regenerate only after a deliberate kernel change that moves NA output.
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');

const IDS = ['test-i4', 'test-v8'];
const OUT = path.join(__dirname, '..', 'fixtures', 'na-reference.json');

const sha = a => crypto.createHash('sha256').update(Buffer.from(a.buffer, a.byteOffset, a.byteLength)).digest('hex');
const peak = a => { let m = 0; for (let i = 0; i < a.length; i++) { const v = Math.abs(a[i]); if (v > m) m = v; } return m; };

function fingerprint(root) {
  const B = require(path.join(path.resolve(root), 'tools', 'lib', 'bench.js'));
  const out = {};
  for (const id of IDS) {
    const r = B.open(B.specById(id), {}).run(2);
    out[id] = { samples: r.L.length, L: sha(r.L), R: sha(r.R), peak: Math.max(peak(r.L), peak(r.R)) };
  }
  const b = B.open(B.specById('test-i4'), {}, { controls: { loadMode: 'hold', holdRpm: 4000, pedal: 1 } }), parts = [b.run(1), b.run(0.5, { pedal: 0 })];
  b.reconfigure({ exhaust: { variant: 'straight' } }); parts.push(b.run(0.5, { pedal: 0.5 }));
  const cat = k => { const n = parts.reduce((s, p) => s + p[k].length, 0), a = new Float32Array(n); let o = 0; for (const p of parts) { a.set(p[k], o); o += p[k].length; } return a; };
  const L = cat('L'), R = cat('R');
  out['test-i4:lift-swap'] = { samples: L.length, L: sha(L), R: sha(R), peak: Math.max(peak(L), peak(R)) };
  return out;
}

module.exports = { fingerprint, IDS, OUT };

if (require.main === module) {
  const root = process.argv[2] || path.join(__dirname, '..', '..', '..'), file = process.argv[3] || OUT;
  const fp = fingerprint(root);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ tree: path.resolve(root), seconds: 2, engines: fp }, null, 2) + '\n');
  console.log(JSON.stringify(fp, null, 2));
}
