'use strict';
// Vehicle-free repro of the shift-cut sound: engine held at a fixed speed, wide open, firing for 1 s, then the fuel
// is cut (controls.motored) for 0.3 s, then firing again. Prints each sound source and the output level per phase.
// usage: node cutrepro.js <tree root> <id>:<rpm> [...]   env VARIANT=straight, MIC=rear, PEDAL=1
const path = require('node:path');
const ROOT = path.resolve(process.argv[2]);
const B = require(path.join(ROOT, 'tools', 'lib', 'bench.js'));
const dB = x => (20 * Math.log10(Math.max(x, 1e-9))).toFixed(1).padStart(6);
const tune = process.env.VARIANT ? { exhaust: { variant: process.env.VARIANT } } : {};
console.log(`tree ${ROOT} | K.mufDia ${B.ES.K.mufDia} | variant ${process.env.VARIANT || 'stock'} | flat dynamics`);
for (const arg of process.argv.slice(3)) {
  const [id, rpmS] = arg.split(':'), rpm = +rpmS, spec = B.specById(id), pedal = +(process.env.PEDAL || 1);
  const b = B.open(spec, tune, { controls: { loadMode: 'hold', holdRpm: rpm, pedal, mic: process.env.MIC || 'rear', dynamics: 0 } });
  b.run(spec.induction && spec.induction.length ? 5 : 2.5);
  const phase = (name, sec, ctl) => {
    const r = b.run(sec, ctl), n = r.trace.length, half = r.trace.slice(n >> 1);
    const m = k => Math.sqrt(half.reduce((s, t) => s + t.stemRms[k] * t.stemRms[k], 0) / half.length);
    let e = 0; const i0 = r.L.length >> 1; for (let i = i0; i < r.L.length; i++) { const x = 0.5 * (r.L[i] + r.R[i]); e += x * x; }
    const out = 10 * Math.log10(Math.max(e / (r.L.length - i0), 1e-24)), t = half[half.length - 1];
    console.log(`  ${name.padEnd(22)} exhaust ${dB(m('exhaust'))}  intake ${dB(m('intake'))}  mech ${dB(m('mech'))} dB re 1 Pa | out ${out.toFixed(1)} dBFS | rpm ${Math.round(t.rpm)} map ${Math.round(t.map_kPa)} egt ${Math.round(t.egt_K)} bp ${Math.round(t.backpressure_kPa)} air ${Math.round(t.airflow_gps)} torque ${Math.round(t.torque_Nm)}`);
    return { ex: m('exhaust'), out };
  };
  console.log(`\n${id} held at ${rpm} rpm, pedal ${pedal}`);
  const a = phase('firing', 1, {}), c1 = phase('cut, 0 to 60 ms', 0.06, { motored: true }), c2 = phase('cut, 60 to 160 ms', 0.10, { motored: true }), c3 = phase('cut, 160 to 660 ms', 0.5, { motored: true }), f = phase('firing again, 0.3 s', 0.3, { motored: false });
  console.log(`  => during the cut the exhaust source moves ${(20 * Math.log10(c2.ex / a.ex)).toFixed(1)} dB (60-160 ms) and ${(20 * Math.log10(c3.ex / a.ex)).toFixed(1)} dB (settled); the output moves ${(c2.out - a.out).toFixed(1)} and ${(c3.out - a.out).toFixed(1)} dB`);
}
