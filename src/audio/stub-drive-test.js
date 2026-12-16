var ES = require('./stub-core.js'), L = require('../../data/layouts.js');
var spec = require('../../data/engines.js').filter(function (s) { return s.id === 'kia-stinger-33t'; })[0];
spec.vehicle = { mass_kg: 1855, drive: 'rwd', gearbox: { type: 'auto', ratios: [3.665, 2.396, 1.61, 1.19, 1, 0.826, 0.643, 0.556], final: 3.538 }, tire: '255/35R19', grip: 'street', cd: 0.3, frontalArea_m2: 2.3, limiter_kmh: 270 };
var cfg = ES.buildConfig(spec, { exhaust: {}, vehicle: { limiter: true } }, L); console.log('vehicle radius', cfg.vehicle.radius.toFixed(3), 'generic', cfg.vehicle.generic);
var sim = ES.createSim(cfg, { sampleRate: 48000 }), a = new Float32Array(128), b = new Float32Array(128);
sim.setControls({ engineOn: true, loadMode: 'drive', pedal: 1, brake: 0 });
function go(s) { for (var i = 0; i < s * 375; i++) sim.process(a, b); }
go(2); sim.setControls({ pedal: 1 }); go(40); var t = sim.telemetry();
console.log('t', t.speed_kmh.toFixed(0), 'gear', t.gear, '/', t.gearCount, 'run', JSON.stringify(t.run), 'limited', t.speedLimited);
sim.setControls({ runReset: 1, shiftMode: 'manual', gearReq: 2 }); go(1); console.log('after reset', sim.telemetry().speed_kmh.toFixed(1), sim.telemetry().run.t_s.toFixed(2));
