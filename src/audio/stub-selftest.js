var ES = require('./stub-core.js');
var L = require('../../data/layouts.js');
var spec = { id:'t', layoutKey:'v6-60', cylinders:6, bore:92, stroke:83.8, compression:10, displacement_cc:3342, idle:700, redline:6500,
  induction:[{type:'turbo',count:2,boost_kPa:90}], exhaust:{layout:'dual',headers:'log',crossover:'none'},
  rated:{power_kW:272,power_rpm:6000,torque_Nm:510,torque_rpm:1300}, fuel:'gasoline' };
var tune = { exhaust:{variant:'stock'}, cam:{}, ignition:{} };
var cal = ES.calibrate(spec, L);
var cfg = ES.buildConfig(spec, tune, L); cfg.refGain = cal.refGain; cfg.refLevel = cal.refLevel;
JSON.stringify(cfg);
var sim = ES.createSim(cfg, { sampleRate: 48000, seed: 1 });
var a = new Float32Array(128), b = new Float32Array(128), mx = 0, bad = 0;
function run(sec, label) { var mxx = 0; for (var i = 0; i < sec * 48000 / 128; i++) { sim.process(a, b); for (var j = 0; j < 128; j++) { var v = Math.abs(a[j]); if (!(v <= 1) || !isFinite(b[j])) bad++; if (v > mxx) mxx = v; } } var t = sim.telemetry(); console.log(label, 'max', mxx.toFixed(3), 'rpm', t.rpm.toFixed(0), 'tq', t.torque_Nm.toFixed(0), 'kW', t.power_kW.toFixed(0), 'boost', t.boost_kPa.toFixed(0), 'run', t.running); }
sim.setControls({ engineOn: true }); run(1.5, 'idle');
sim.setControls({ pedal: 1 }); run(2, 'wot');
tune.exhaust.variant = 'straight'; cfg = ES.buildConfig(spec, tune, L); cfg.refGain = cal.refGain; sim.reconfigure(cfg); run(1, 'straight');
sim.setControls({ room: 'tunnel', mic: 'cabin', loadMode: 'gear', gear: 3 }); run(1, 'tunnel');
sim.setControls({ pedal: 0 }); run(1, 'lift'); sim.setControls({ engineOn: false }); run(1, 'off');
try { tune.bore = 5; ES.buildConfig(spec, tune, L); } catch (e) { console.log('throws ok:', e.message); }
console.log('bad samples', bad);
