// Diagnostic: published 0-100 and top speed against a quasi-static run on a torque curve drawn from the rated figures.
const path = require('node:path'), root = process.argv[2];
const Q = require(path.join(root, 'tools/lib/quasistatic.js')), C = require(path.join(root, 'data/engines.js')), V = require(path.join(root, 'data/vehicles.js'));
const rows = [];
for (const e of C) {
  const v = V[e.id]; if (!v) continue;
  const r = e.rated, tp = r.power_kW * 1000 / (r.power_rpm * 2 * Math.PI / 60), boosted = e.induction.length > 0;
  const curve = [{ rpm: 1000, torque_Nm: r.torque_Nm * (boosted ? 0.6 : 0.8) }, { rpm: Math.max(1500, r.torque_rpm), torque_Nm: r.torque_Nm }, { rpm: r.power_rpm, torque_Nm: tp }, { rpm: e.redline, torque_Nm: tp * 0.9 }].filter((p, i, a) => i === 0 || p.rpm > a[i - 1].rpm);
  const spec = { ...e, vehicle: v }, d = Q.derive(spec), l = Q.launch(spec, curve), top = Q.topSpeed(spec, curve);
  rows.push({ id: e.id, t: l.t100, pub: v.rated.zeroTo100_s, dt: l.t100 / v.rated.zeroTo100_s - 1, top, ptop: v.rated.topSpeed_kmh, dv: top / v.rated.topSpeed_kmh - 1, cap: d.Fmax / d.m / 9.81, v });
}
for (const x of rows.sort((a, b) => Math.abs(b.dt) - Math.abs(a.dt)))
  console.log(x.id.padEnd(36), '0-100', x.t.toFixed(1).padStart(5), 'pub', String(x.pub).padStart(5), ((x.dt * 100).toFixed(0) + '%').padStart(5), '| top', x.top.toFixed(0).padStart(4), 'pub', String(x.ptop).padStart(4), ((x.dv * 100).toFixed(0) + '%').padStart(5), '|', x.v.drive, x.v.gearbox.type.padEnd(6), x.v.grip.padEnd(6), 'cap', x.cap.toFixed(2), 'g', x.v.mass_kg, 'kg', x.v.limiter_kmh ? 'lim ' + x.v.limiter_kmh : '');
const ok = rows.filter(x => Math.abs(x.dt) < 0.15).length;
console.log(`${ok}/${rows.length} within 15 % on 0-100 ; ${rows.filter(x => Math.abs(x.dv) < 0.07).length}/${rows.length} within 7 % on top speed`);
