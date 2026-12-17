// Share of each reference change in the 0-100 time: original, grip-limited inertia, plus shifts under power.
const path = require('node:path'), root = process.argv[2];
const B = require(path.join(root, 'tools/lib/bench.js')), Q = require(path.join(root, 'tools/lib/quasistatic.js'));
function launch(spec, curve, grip, power) {
  const d = Q.derive(spec), dt = 0.001, idle = spec.idle, nL = idle + 300 + (0.45 * spec.redline - idle), nUp = spec.redline - 150;
  let v = 0, g = 0, gap = 0, t = 0;
  const drive = (speed, gear) => { const tied = Q.rpmAt(d, speed, gear), n = Math.max(tied, gear === 0 ? nL : idle); let T = Q.torqueAt(curve, Math.min(n, spec.redline));
    if (d.type === 'auto' && gear === 0) { const sr = Math.min(1, tied / Math.max(n, 2400)); if (sr < 0.85) T *= 1.8 - 0.8 * sr / 0.85; } return T * d.ratios[gear] * d.final * d.eta / d.R; };
  const thrust = (s, gr) => Math.min(drive(s, gr), d.Fmax);
  while (t < 60) {
    const tied = Q.rpmAt(d, v, g), last = g === d.ratios.length - 1;
    if (!last && gap <= 0 && (tied >= nUp || (tied > nL && thrust(v, g + 1) > thrust(v, g)))) { g++; gap = Q.GAP[d.type]; }
    const locked = Q.rpmAt(d, v, g) >= (g === 0 ? nL : idle), mCar = d.m * 1.03, mEff = mCar + (locked ? d.Je * (d.ratios[g] * d.final) ** 2 * d.eta / (d.R * d.R) : 0), res = Q.resistance(d, v);
    const share = gap > 0 ? (d.type === 'manual' ? 0 : power ? 1 : d.type === 'auto' ? 0.5 : 0) : 1;
    const a = grip ? Math.min((share * drive(v, g) - res) / mEff, (d.Fmax - res) / mCar) : (share * thrust(v, g) - res) / mEff;
    v = Math.max(0, v + a * dt); gap -= dt; t += dt;
    if (v * 3.6 >= 100) return t;
  }
  return 0;
}
for (const id of ['test-i4', 'test-v8', 'ferrari-458-italia-f136fb', 'mercedes-c63-amg-edition-507', 'toyota-camry-a25a']) {
  const spec = B.specById(id), r = spec.rated, tp = r.power_kW * 1000 / (r.power_rpm * Math.PI / 30);
  const curve = [{ rpm: spec.idle, torque_Nm: 0.72 * r.torque_Nm }, { rpm: r.torque_rpm, torque_Nm: r.torque_Nm }, { rpm: r.power_rpm, torque_Nm: tp }, { rpm: spec.redline, torque_Nm: 0.92 * tp }];
  const a = launch(spec, curve, false, false), b = launch(spec, curve, true, false), c = launch(spec, curve, true, true), now = Q.launch(spec, curve).t100;
  console.log(id.padEnd(30), spec.vehicle.gearbox.type.padEnd(7), `original ${a.toFixed(2)} s | grip-limited inertia ${b.toFixed(2)} (${(100 * (b / a - 1)).toFixed(1)} %) | + shifts under power ${c.toFixed(2)} (${(100 * (c / a - 1)).toFixed(1)} %) | file now ${now.toFixed(2)}`);
}
