'use strict';
// Feasibility of a two-parameter fit per engine: for several cam-duration offsets, fit `breath` on the rated power,
// then read the torque at the rated torque speed and the idle. usage: node fit2.js <tree root> [engine id ...]
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const IDS = process.argv.slice(3).length ? process.argv.slice(3) : ['chevrolet-corvette-c6-z06-ls7', 'dodge-viper-84-v10', 'nissan-370z-vq37vhr', 'lexus-lfa-1lr-gue', 'honda-s2000-ap1', 'toyota-camry-a25a'];
const LO = 0.5, HI = 1.6, TOL = 0.015, CAMS = (process.env.CAMS || '0,12,24,36').split(',').map(Number);

function at(spec, breath, cam, rpm, key) {
  const forced = (spec.induction || []).length > 0, r = B.steady({ ...spec, breath }, { cam: { duration: cam } }, { rpm, pedal: 1, settle: forced ? 6 : 2.5, seconds: 1 });
  if (r.trace.some(t => t.limiter || !t.running)) throw new Error('mesure invalide (rupteur ou arrêt)');
  return key ? r.avg[key] : r.avg;
}
function fit(spec, cam) {
  const rpm = Math.min(spec.rated.power_rpm, spec.redline - 200), want = spec.rated.power_kW;
  let p = at(spec, 1, cam, rpm, 'power_kW'); if (Math.abs(p / want - 1) < TOL) return { b: 1, p };
  const up = p < want, edge = at(spec, up ? HI : LO, cam, rpm, 'power_kW');
  if (up ? edge < want * (1 - TOL) : edge > want * (1 + TOL)) return { b: up ? HI : LO, p: edge, note: 'butée' };
  let lo = up ? 1 : LO, hi = up ? HI : 1, b = 1;
  for (let i = 0; i < 7; i++) { b = Math.sqrt(lo * hi); p = at(spec, b, cam, rpm, 'power_kW'); if (Math.abs(p / want - 1) < TOL) break; if (p < want) lo = b; else hi = b; }
  return { b, p };
}
console.log(`tree ${ROOT} | features ${JSON.stringify(B.ES.features)}`);
for (const id of IDS) {
  const spec = B.specById(id), r = spec.rated;
  console.log(`${id} | rated ${r.power_kW} kW at ${r.power_rpm}, ${r.torque_Nm} N·m at ${r.torque_rpm} | vvt ${spec.vvt} valves ${spec.valvesPerCyl} idle ${spec.idle}`);
  for (const cam of CAMS) {
    try {
      const f = fit(spec, cam), a = at(spec, f.b, cam, r.torque_rpm), lowRpm = Math.max(1500, Math.round(spec.idle * 2)), low = at(spec, f.b, cam, lowRpm, 'torque_Nm');
      const b = B.open({ ...spec, breath: f.b }, { cam: { duration: cam } }); b.run(4); const idle = b.run(2).trace, im = B.mean(idle, 'rpm');
      console.log(`  cam ${String(cam).padStart(3)}°  breath ${f.b.toFixed(2)}${f.note ? ' ' + f.note : ''}  power ${f.p.toFixed(0)}/${r.power_kW}  torque ${a.torque_Nm.toFixed(0)}/${r.torque_Nm} (${((a.torque_Nm / r.torque_Nm - 1) * 100).toFixed(0).padStart(3)} %)  boost ${a.boost_kPa.toFixed(0)}  torque at ${lowRpm} ${low.toFixed(0)}  idle ${im.toFixed(0)}/${spec.idle} sd ${B.stdev(idle, 'rpm').toFixed(0)}${idle.every(t => t.running) ? '' : ' CALE'}`);
    } catch (x) { console.log(`  cam ${String(cam).padStart(3)}°  ${x.message}`); }
  }
}
