'use strict';
// Independent check of the driveline (docs/PHYSIQUE.md §16): integrates a full-throttle torque curve through the gearbox.
// No waves, no clutch dynamics. It tells a driveline fault from an engine-torque fault.
const G = 9.81, RHO = 1.2, CRR = 0.013, DRIVER = 75;
const MU = { street: 1.0, sport: 1.3, track: 1.45 };
// sequential: the kernel's full-throttle upshifts on F2 and 911 GT3 R, 56 to 94 ms, mean 71 ms (test rig, 1 ms rows), wheel acceleration kept
// direct: one ratio, never shifts, so the gap is never used
const GAP = { manual: 0.35, auto: 0.25, dct: 0.09, sequential: 0.07, direct: 0 };

function tireRadius(tire) {
  const m = /^(\d{3})\/(\d{2})Z?R(\d{2})$/.exec(tire);
  if (!m) throw new Error(`unreadable tire: ${tire}`);
  return 0.97 * (+m[3] * 12.7 + +m[1] * +m[2] / 100) / 1000;
}

function derive(spec) {
  const v = spec.vehicle, m = v.mass_kg + DRIVER, R = tireRadius(v.tire), mu = MU[v.grip || 'street'];
  const eta = (v.gearbox.type === 'direct' ? 0.95 : v.gearbox.type === 'auto' ? 0.90 : 0.92) - (v.drive === 'awd' ? 0.03 : 0);
  const k = mu * v.cgHeight_m / v.wheelbase_m, a = v.weightFront;
  let Fmax = v.drive === 'awd' ? mu * m * G : v.drive === 'rwd' ? mu * m * G * (1 - a) / (1 - k) : mu * m * G * a / (1 + k);
  if (v.drive === 'rwd') Fmax = Math.min(Fmax, m * G * a * v.wheelbase_m / v.cgHeight_m);
  const Je = spec.inertia_kgm2 !== undefined ? spec.inertia_kgm2 : 0.06 + 0.04 * spec.displacement_cc / 1000;
  return { m, R, mu, eta, Fmax, Je, ratios: v.gearbox.ratios, final: v.gearbox.final, type: v.gearbox.type, CdA: v.cd * v.frontalArea_m2, limiter: v.limiter_kmh || Infinity };
}

const rpmAt = (d, speed, g) => speed / d.R * d.ratios[g] * d.final * 60 / (2 * Math.PI);
const resistance = (d, speed) => 0.5 * RHO * d.CdA * speed * speed + CRR * d.m * G;

// curve: [{ rpm, torque_Nm }] at full throttle, rising rpm.
function torqueAt(curve, rpm) {
  if (rpm <= curve[0].rpm) return curve[0].torque_Nm;
  for (let i = 1; i < curve.length; i++) if (rpm <= curve[i].rpm) {
    const a = curve[i - 1], b = curve[i]; return a.torque_Nm + (b.torque_Nm - a.torque_Nm) * (rpm - a.rpm) / (b.rpm - a.rpm);
  }
  return curve[curve.length - 1].torque_Nm;
}

// Steady top speed: best gear where thrust meets resistance, under the redline and the governor.
function topSpeed(spec, curve) {
  const d = derive(spec); let best = 0;
  for (let g = 0; g < d.ratios.length; g++) {
    let v = 0;
    for (let s = 1; s < 140; s += 0.05) {
      const n = rpmAt(d, s, g);
      if (n > spec.redline) break;
      if (torqueAt(curve, n) * d.ratios[g] * d.final * d.eta / d.R < resistance(d, s)) break;
      v = s;
    }
    best = Math.max(best, v);
  }
  return Math.min(best * 3.6, d.limiter);
}

// Standing start at full throttle. Returns times in seconds (0 if not reached within maxSeconds).
function launch(spec, curve, { maxSeconds = 60 } = {}) {
  const d = derive(spec), dt = 0.001, idle = spec.idle, nL = idle + 300 + (0.45 * spec.redline - idle), nUp = spec.redline - 150;
  let v = 0, g = 0, gap = 0, t = 0, dist = 0, t100 = 0, t200 = 0, t400 = 0;
  const drive = (speed, gear) => {
    const tied = rpmAt(d, speed, gear), n = Math.max(tied, gear === 0 ? nL : idle);
    let T = torqueAt(curve, Math.min(n, spec.redline));
    if (d.type === 'auto' && gear === 0) { const sr = Math.min(1, tied / Math.max(n, 2400)); if (sr < 0.85) T *= 1.8 - 0.8 * sr / 0.85; }
    return T * d.ratios[gear] * d.final * d.eta / d.R;
  };
  const thrust = (speed, gear) => Math.min(drive(speed, gear), d.Fmax);
  while (t < maxSeconds) {
    const tied = rpmAt(d, v, g), last = g === d.ratios.length - 1;
    if (!last && gap <= 0 && (tied >= nUp || (tied > nL && thrust(v, g + 1) > thrust(v, g)))) { g++; gap = GAP[d.type]; }
    const locked = rpmAt(d, v, g) >= (g === 0 ? nL : idle), mCar = d.m * 1.03;
    // The crank's inertia loads the car only while the tyres hold: at the grip limit the surplus torque spins up the engine instead.
    const mEff = mCar + (locked ? d.Je * (d.ratios[g] * d.final) ** 2 * d.eta / (d.R * d.R) : 0);
    const F = gap > 0 && d.type === 'manual' ? 0 : drive(v, g), res = resistance(d, v);   // automatic, dual clutch and sequential shift under power
    v = Math.max(0, v + Math.min((F - res) / mEff, (d.Fmax - res) / mCar) * dt);
    if (v * 3.6 > d.limiter) v = d.limiter / 3.6;
    gap -= dt; t += dt; dist += v * dt;
    if (!t100 && v * 3.6 >= 100) t100 = t;
    if (!t200 && v * 3.6 >= 200) t200 = t;
    if (!t400 && dist >= 400) t400 = t;
  }
  return { t100, t200, t400, vEnd_kmh: v * 3.6 };
}

module.exports = { derive, tireRadius, rpmAt, resistance, torqueAt, topSpeed, launch, MU, GAP };
