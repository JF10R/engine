// Prints the compiled exhaust and intake description of one engine.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
const cfg = B.configFor(B.specById(process.argv[3] || 'test-i4'), { exhaust: { variant: process.argv[4] || 'stock' } });
console.log(JSON.stringify(cfg.exhaust, null, 1).replace(/\n\s+/g, ' ').slice(0, 2600));
console.log(JSON.stringify(cfg.intake).slice(0, 700));
console.log('refGain', cfg.refGain, 'refLevel', cfg.refLevel);
