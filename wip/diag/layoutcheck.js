'use strict';
// Builds a trial engine on each new layout key, idles it, revs it, and times the cost per sample.
// usage: node layoutcheck.js <tree root>
const path = require('node:path'), fs = require('node:fs');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const LAY = new Function(fs.readFileSync(path.join(ROOT, 'data', 'layouts.js'), 'utf8') + '; return ENGINE_LAYOUTS;')();
const TRIALS = [
  ['w16', 'mercedes-amg-c63s-w205-m177', { cylinders: 16, displacement_cc: 7993, bore: 86, stroke: 86, idle: 700, redline: 6700 }],
  ['v6-120', 'alfa-giulia-quadrifoglio-690t', {}],
  ['v4-90-70', 'yamaha-yzf-r1-crossplane', { displacement_cc: 1103, bore: 81, stroke: 53.5 }],
  ['v8-cross', 'mercedes-amg-c63s-w205-m177', {}],   // reference for the cost figure
];
for (const [key, base, over] of TRIALS) {
  const lay = LAY[key];
  if (!lay) { console.log(key, 'MISSING from data/layouts.js'); continue; }
  const gaps = lay.fire.slice().sort((a, b) => a - b).map((f, i, a) => ((a[(i + 1) % a.length] - f) + 720) % 720 || 720);
  const s = { ...B.specById(base), ...over, id: 'trial-' + key, layoutKey: key, cylinders: lay.cylinders, firingOrder: lay.order };
  try {
    const b = B.open(s, {}); b.run(4);
    const idle = b.run(1.5).trace, rp = idle.map(t => t.rpm);
    b.run(2, { pedal: 1 });
    const t0 = process.hrtime.bigint(), hot = b.run(2, { pedal: 1 }), us = Number(process.hrtime.bigint() - t0) / 1e3 / (2 * B.FS);
    console.log(`${key.padEnd(9)} ${lay.cylinders} cyl, intervals ${[...new Set(gaps)].join('/')} | idle ${Math.round(B.mean(idle, 'rpm'))} for ${s.idle} (min ${Math.round(Math.min(...rp))} max ${Math.round(Math.max(...rp))}) ${idle.every(t => t.running) ? 'runs' : 'STALLS'} | full throttle: ${Math.round(B.mean(hot.trace, 'rpm'))} rpm, ${Math.round(B.mean(hot.trace, 'power_kW'))} kW, boost ${Math.round(B.mean(hot.trace, 'boost_kPa'))} kPa | ${us.toFixed(2)} us per sample = ${(us * B.FS / 1e4).toFixed(0)} % of real time`);
  } catch (e) { console.log(`${key.padEnd(9)} ERROR ${e.message}`); }
}
