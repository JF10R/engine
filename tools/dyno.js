'use strict';
// Full-throttle sweep on the speed-controlled dyno, printed next to the manufacturer figures.
// usage: node tools/dyno.js <engine-id> [--exhaust stock|sport|straight|open] [--step 500] [--tune '{"cam":{"duration":20}}']
const B = require('./lib/bench.js');

function arg(name, dflt) { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : dflt; }

function sweep(spec, tune, step = 500) {
  const rows = [], top = (tune.redline || spec.redline) - 100;
  for (let rpm = Math.max(1000, Math.ceil(spec.idle * 1.6 / step) * step); rpm <= top; rpm += step) {
    const { avg } = B.steady(spec, tune, { rpm, pedal: 1, settle: 1.2, seconds: 0.8 });
    rows.push({ rpm, ...avg });
  }
  return rows;
}

function peaks(rows) {
  const t = rows.reduce((a, b) => (b.torque_Nm > a.torque_Nm ? b : a)), p = rows.reduce((a, b) => (b.power_kW > a.power_kW ? b : a));
  return { torque_Nm: t.torque_Nm, torque_rpm: t.rpm, power_kW: p.power_kW, power_rpm: p.rpm, atTorque: t, atPower: p };
}

if (require.main === module) {
  const spec = B.specById(process.argv[2] || 'test-i4');
  const tune = { ...JSON.parse(arg('tune', '{}')) };
  if (arg('exhaust')) tune.exhaust = { ...(tune.exhaust || {}), variant: arg('exhaust') };
  const rows = sweep(spec, tune, +arg('step', 500)), pk = peaks(rows), f = (x, d = 0) => x.toFixed(d).padStart(8);
  console.log(`${spec.label}`);
  console.log('     rpm   N·m      kW   MAP kPa      VE  EGT K  Pmax bar  contre-pr. kPa');
  for (const r of rows) console.log(f(r.rpm) + f(r.torque_Nm) + f(r.power_kW) + f(r.map_kPa, 1) + f(r.ve, 2) + f(r.egt_K) + f(r.pmax_bar, 1) + f(r.backpressure_kPa, 1));
  const pct = (a, b) => (b ? ` (${((a / b - 1) * 100).toFixed(0).replace(/^(?!-)/, '+')} %)` : '');
  const rated = spec.rated || {};
  console.log(`couple maxi simulé : ${pk.torque_Nm.toFixed(0)} N·m à ${pk.torque_rpm} ; constructeur : ${rated.torque_Nm ?? '—'} à ${rated.torque_rpm ?? '—'}${pct(pk.torque_Nm, rated.torque_Nm)}`);
  console.log(`puissance maxi simulée : ${pk.power_kW.toFixed(0)} kW à ${pk.power_rpm} ; constructeur : ${rated.power_kW ?? '—'} à ${rated.power_rpm ?? '—'}${pct(pk.power_kW, rated.power_kW)}`);
}

module.exports = { sweep, peaks };
