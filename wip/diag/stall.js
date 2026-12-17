// Why do some catalogue engines stall at idle? Start-up trace and cam timing of a few of them.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js'));
for (const id of process.argv.slice(3)) {
  const spec = B.specById(id), cfg = B.configFor(spec, {}), c = cfg.cam;
  console.log(`\n${id}: idle ${spec.idle}, vvt ${!!spec.vvt}, intake ${cfg.intake.kind || cfg.intake.type || JSON.stringify(Object.keys(cfg.intake)).slice(0, 80)}, sc ${c.sc.toFixed(2)}, IVO ${c.ivo.toFixed(0)} IVC ${c.ivc.toFixed(0)} EVO ${c.evo.toFixed(0)} EVC ${c.evc.toFixed(0)}, overlap ${(c.evc - c.ivo).toFixed(0)} deg, compression ${cfg.compression || spec.compression}`);
  const b = B.open(spec, {}); let line = '';
  for (let i = 0; i < 12; i++) { const tr = b.run(0.25).trace, t = tr[tr.length - 1];
    line += ` | ${(0.25 * (i + 1)).toFixed(2)}s ${t.rpm.toFixed(0)} rpm MAP ${t.map_kPa.toFixed(0)} res ${t.residual.toFixed(2)} thr ${t.throttle.toFixed(3)} tq ${t.torque_Nm.toFixed(0)}${t.running ? '' : ' STOPPED'}`; }
  console.log(line.slice(3));
}
