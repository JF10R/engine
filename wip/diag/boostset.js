'use strict';
// Boosted catalogue engines on the dyno: boost, torque and power against the settle time, at the rated torque speed and
// at the rated power speed. Tells a turbo that has not spooled yet from one that cannot reach its target.
// usage: node boostset.js <tree root> [engine id ...]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const IDS = process.argv.slice(3).length ? process.argv.slice(3) : B.CATALOG.filter(e => (e.induction || []).length).map(e => e.id);
console.log(`features ${JSON.stringify(B.ES.features)}`);
for (const id of IDS) {
  const spec = B.specById(id), u = spec.induction[0], cfg = B.configFor(spec, {});
  const tgt = cfg.induction && cfg.induction[0] ? cfg.induction[0] : {};
  console.log(`${id} | ${u.type}${u.kind ? ' ' + u.kind : ''} x${u.count || 1} catalogue boost ${u.boost_kPa} kPa size ${u.size} | resolved ${JSON.stringify(tgt).slice(0, 260)}`);
  for (const [what, rpm, want] of [['torque', spec.rated.torque_rpm, spec.rated.torque_Nm], ['power', Math.min(spec.rated.power_rpm, spec.redline - 200), spec.rated.power_kW]]) {
    const b = B.open(spec, {}, { controls: { loadMode: 'hold', holdRpm: rpm, pedal: 1, dynamics: 0 } });
    let row = `  ${what.padEnd(6)} at ${String(rpm).padStart(5)} rpm, rated ${String(want).padStart(5)} ${what === 'torque' ? 'N·m' : 'kW '}:`, t = 0;
    for (const step of [1.5, 1.5, 2, 3, 4]) {
      const r = b.run(step); t += step; const last = r.trace.slice(-40), m = k => B.mean(last, k);
      row += `  t=${String(t).padStart(4)} s boost ${m('boost_kPa').toFixed(0).padStart(3)} ${what === 'torque' ? m('torque_Nm').toFixed(0).padStart(4) : m('power_kW').toFixed(0).padStart(4)}${last.some(x => x.limiter) ? ' LIM' : ''}`;
    }
    const r = b.run(0.5), last = r.trace, m = k => B.mean(last, k);
    console.log(row + `  | shaft ${((last[0].turbo_rpm[0] || 0) / 1000).toFixed(0)}k rpm, blower ${(m('blower_rpm') / 1000).toFixed(1)}k, egt ${m('egt_K').toFixed(0)} K, backpr ${m('backpressure_kPa').toFixed(0)} kPa, VE ${m('ve').toFixed(2)}, lambda ${m('lambda').toFixed(2)}`);
  }
}
