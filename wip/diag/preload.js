// Applies trial constants to the kernel before a test file loads it: K_TRIAL='{"nzThrottle":0.03}' node -r preload.js <test file>
const path = require('node:path');
const B = require(path.join(process.env.ENGINE_ROOT, 'tools/lib/bench.js'));
Object.assign(B.ES.K, JSON.parse(process.env.K_TRIAL || '{}'));
