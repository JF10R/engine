'use strict';
// Runs the kernel offline. Everything the acceptance checks and the CLI tools need to drive a sim.
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.resolve(__dirname, '..', '..');
const ES = require(path.join(ROOT, 'src', 'core', 'index.js'));
const LAYOUTS = require(path.join(ROOT, 'data', 'layouts.js'));
const CATALOG = fs.existsSync(path.join(ROOT, 'data', 'engines.js')) ? require(path.join(ROOT, 'data', 'engines.js')) : [];
const VEHICLES = fs.existsSync(path.join(ROOT, 'data', 'vehicles.js')) ? require(path.join(ROOT, 'data', 'vehicles.js')) : {};
const BREATH = fs.existsSync(path.join(ROOT, 'data', 'breath.js')) ? require(path.join(ROOT, 'data', 'breath.js')) : {};   // fitted by tools/fit-breath.js
const FS = 48000, BLOCK = 128;

// Stand-in specs, used until the catalogue has the matching entry.
const FALLBACK = {
  'test-i4': { id: 'test-i4', label: 'Test · 4 en ligne 2,0 L', layoutKey: 'i4', cylinders: 4, bore: 86, stroke: 86, compression: 11, displacement_cc: 1998,
    valvesPerCyl: 4, vvt: true, breath: 0.81, fuel: 'gasoline', injection: 'port', idle: 750, redline: 7000, position: 'front', induction: [],
    exhaust: { layout: 'single', headers: 'log', crossover: 'none' }, firingOrder: '1-3-4-2', rated: { power_kW: 110, power_rpm: 6200, torque_Nm: 190, torque_rpm: 4400 } },
  'test-v8': { id: 'test-v8', label: 'Test · V8 6,2 L', layoutKey: 'v8-cross', cylinders: 8, bore: 102.2, stroke: 94.6, compression: 11.3, displacement_cc: 6208,
    valvesPerCyl: 4, vvt: true, fuel: 'gasoline', injection: 'port', idle: 650, redline: 7200, position: 'front', induction: [],
    exhaust: { layout: 'dual', headers: 'equal', crossover: 'none' }, firingOrder: '1-5-4-2-6-3-7-8', rated: { power_kW: 373, power_rpm: 6800, torque_Nm: 610, torque_rpm: 5200 } }
};

// Stand-in vehicles for the stand-in specs: a light front-drive manual and a heavy rear-drive automatic.
const FALLBACK_VEHICLE = {
  'test-i4': { mass_kg: 1300, drive: 'fwd', weightFront: 0.61, wheelbase_m: 2.65, cgHeight_m: 0.55, gearbox: { type: 'manual', ratios: [3.58, 2.02, 1.35, 0.98, 0.77, 0.64], final: 4.06 },
    tire: '205/55R16', grip: 'street', cd: 0.30, frontalArea_m2: 2.15, limiter_kmh: null },
  'test-v8': { mass_kg: 1750, drive: 'rwd', weightFront: 0.54, wheelbase_m: 2.77, cgHeight_m: 0.52, gearbox: { type: 'auto', ratios: [4.38, 2.86, 1.92, 1.37, 1.00, 0.82, 0.73], final: 2.82 },
    tire: '255/35R19', grip: 'sport', cd: 0.33, frontalArea_m2: 2.20, limiter_kmh: 280 }
};

function specById(id) {
  const s = CATALOG.find(e => e.id === id) || FALLBACK[id];
  if (!s) throw new Error(`moteur inconnu : ${id}`);
  const vehicle = VEHICLES[id] || FALLBACK_VEHICLE[id], out = vehicle ? { ...s, vehicle } : { ...s };
  if (BREATH[id]) out.breath = BREATH[id];
  return out;
}

const calCache = new Map();
function configFor(spec, tune = {}) {
  if (!calCache.has(spec.id)) calCache.set(spec.id, ES.calibrate(spec, LAYOUTS));
  const cfg = ES.buildConfig(spec, tune, LAYOUTS), cal = calCache.get(spec.id);
  Object.assign(cfg, cal);
  return cfg;
}

// Creates a sim with the engine running. `run(seconds, controls)` renders and returns { L, R, trace } ;
// trace holds one telemetry copy per ~10 ms.
function open(spec, tune = {}, { seed = 1, controls = {} } = {}) {
  const sim = ES.createSim(configFor(spec, tune), { sampleRate: FS, seed });
  sim.setControls({ engineOn: true, pedal: 0, loadMode: 'neutral', mic: 'rear', room: 'open', dynamics: 0.45, volume: 1, ...controls });
  const bl = new Float32Array(BLOCK), br = new Float32Array(BLOCK);
  return {
    sim,
    reconfigure(t) { sim.reconfigure(configFor(spec, t)); },
    run(seconds, c) {
      if (c) sim.setControls(c);
      const n = Math.round(seconds * FS / BLOCK) * BLOCK, L = new Float32Array(n), R = new Float32Array(n), trace = [];
      for (let i = 0; i < n; i += BLOCK) {
        sim.process(bl, br); L.set(bl, i); R.set(br, i);
        if ((i / BLOCK) % 4 === 0) { const t = sim.telemetry(); trace.push({ ...t, turbo_rpm: [...(t.turbo_rpm || [])], stemRms: { ...t.stemRms }, run: { ...t.run } }); }
      }
      return { L, R, trace };
    }
  };
}

const mean = (trace, key) => trace.reduce((s, t) => s + t[key], 0) / Math.max(1, trace.length);
const stdev = (trace, key) => { const m = mean(trace, key); return Math.sqrt(trace.reduce((s, t) => s + (t[key] - m) ** 2, 0) / Math.max(1, trace.length)); };

// Steady point on the speed-controlled dyno: settles, then measures. Returns audio plus averaged telemetry.
function steady(spec, tune, { rpm, pedal = 1, settle = 1.5, seconds = 1.5, controls = {}, seed = 1 } = {}) {
  const b = open(spec, tune, { seed, controls: { loadMode: 'hold', holdRpm: rpm, pedal, ...controls } });
  b.run(settle);
  const r = b.run(seconds);
  const avg = {};
  for (const k of ['rpm', 'torque_Nm', 'power_kW', 'map_kPa', 'boost_kPa', 'airflow_gps', 'egt_K', 've', 'residual', 'pmax_bar', 'backpressure_kPa', 'lambda', 'blower_rpm']) avg[k] = mean(r.trace, k);
  return { ...r, avg };
}

module.exports = { ES, LAYOUTS, CATALOG, VEHICLES, BREATH, FALLBACK, FS, BLOCK, specById, configFor, open, steady, mean, stdev };
