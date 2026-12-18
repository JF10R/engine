'use strict';
// Compares a real reference WAV recording against the engine simulation at the matching operating point.
// Usage:
//   node tools/compare-recording.js <recording.wav> [meta.json] [--json]
//   node tools/compare-recording.js --dir test/reference [--json]
const fs = require('node:fs');
const path = require('node:path');
const B = require('./lib/bench.js');
const A = require('./lib/analysis.js');
const { readWav } = require('./lib/wav.js');

const TILT_LO = [50, 500];
const TILT_HI = [1000, 8000];

function sliceAudio(samples, fs, startS, durationS) {
  const start = Math.max(0, Math.round((startS || 0) * fs));
  const end = durationS > 0 ? Math.min(samples.length, start + Math.round(durationS * fs)) : samples.length;
  if (end <= start) throw new Error(`empty analysis window [${startS}s .. +${durationS}s] for ${samples.length} samples`);
  return samples.subarray(start, end);
}

function spectralTiltDb(x, fs) {
  const spec = A.powerSpectrum(x, fs);
  const lo = A.bandPower(spec, TILT_LO[0], TILT_LO[1]);
  const hi = A.bandPower(spec, TILT_HI[0], TILT_HI[1]);
  return A.dB(hi) - A.dB(lo);
}

function measureSignal(x, fs, rpm, maxOrder = 8) {
  const st = A.stats(x);
  const orders = A.orderSpectrum(x, fs, rpm, { maxOrder, step: 1, halfWidth: 0.12 });
  const rmsPower = Math.max(st.rms * st.rms, 1e-30);
  const tiltDb = spectralTiltDb(x, fs);
  const centroidHz = A.centroidHz(x, fs);
  return {
    rmsDb: st.rmsDb,
    peak: st.peak,
    tiltDb,
    centroidHz,
    orders: orders.map((o) => {
      const rawDb = A.dB(o.power);
      const relDb = A.dB(o.power / rmsPower);
      return { order: o.order, hz: o.order * rpm / 60, rawDb, relDb };
    })
  };
}

function runSimulation(meta) {
  const carId = meta.carId || meta.engineId || meta.id;
  if (!carId) throw new Error('metadata requires carId');
  const spec = B.specById(carId);
  const tune = meta.tune ? JSON.parse(JSON.stringify(meta.tune)) : {};
  if (meta.variant) tune.exhaust = { ...(tune.exhaust || {}), variant: meta.variant };
  if (meta.intake) tune.intake = meta.intake;
  const controls = {
    mic: meta.mic || 'rear',
    room: meta.room || 'open',
    dynamics: meta.dynamics !== undefined ? meta.dynamics : 0.45
  };
  const scenario = meta.scenario || 'hold';
  const duration = meta.duration_s > 0 ? meta.duration_s : 1.5;
  const seed = meta.seed || 1;

  if (scenario === 'idle') {
    const b = B.open(spec, tune, { seed, controls: { ...controls, loadMode: 'neutral', pedal: 0 } });
    b.run(meta.settle_s !== undefined ? meta.settle_s : 2.5);
    const r = b.run(duration);
    const measuredRpm = B.mean(r.trace, 'rpm');
    return { samples: A.mid(r.L, r.R), fs: B.FS, rpm: meta.rpm || measuredRpm };
  }
  if (scenario === 'hold') {
    const rpm = meta.rpm || Math.round(spec.redline * 0.5);
    const pedal = meta.pedal !== undefined ? meta.pedal : 1;
    const settle = meta.settle_s !== undefined ? meta.settle_s : 1.5;
    const r = B.steady(spec, tune, { rpm, pedal, settle, seconds: duration, controls, seed });
    return { samples: A.mid(r.L, r.R), fs: B.FS, rpm: meta.rpm || r.avg.rpm };
  }
  if (scenario === 'pull' || scenario === 'rev') {
    const { render } = require('./render.js');
    const r = render(spec, tune, scenario, controls);
    const simSamples = sliceAudio(A.mid(r.L, r.R), B.FS, meta.sim_start_s || meta.start_s || 0, duration);
    const rpm = meta.rpm || Math.round(spec.redline * 0.6);
    return { samples: simSamples, fs: B.FS, rpm };
  }
  throw new Error(`unsupported scenario: ${scenario}`);
}

function compareRecording(wavPath, meta) {
  const wav = readWav(wavPath);
  const recSlice = sliceAudio(wav.samples, wav.sampleRate, meta.start_s || 0, meta.duration_s || 0);
  const sim = runSimulation(meta);
  const rpm = meta.rpm || sim.rpm;
  const recM = measureSignal(recSlice, wav.sampleRate, rpm, 8);
  const simM = measureSignal(sim.samples, sim.fs, rpm, 8);

  const orders = recM.orders.map((ro, i) => {
    const so = simM.orders[i];
    return {
      order: ro.order,
      hz: ro.hz,
      recRawDb: ro.rawDb,
      simRawDb: so.rawDb,
      rawDiffDb: so.rawDb - ro.rawDb,
      recRelDb: ro.relDb,
      simRelDb: so.relDb,
      relDiffDb: so.relDb - ro.relDb
    };
  });
  const maeRelDb = orders.reduce((s, o) => s + Math.abs(o.relDiffDb), 0) / orders.length;
  const maeRawDb = orders.reduce((s, o) => s + Math.abs(o.rawDiffDb), 0) / orders.length;

  return {
    wavPath,
    carId: meta.carId || meta.engineId || meta.id,
    scenario: meta.scenario || 'hold',
    rpm,
    mic: meta.mic || 'rear',
    variant: meta.variant || (meta.tune && meta.tune.exhaust && meta.tune.exhaust.variant) || 'stock',
    recSampleRate: wav.sampleRate,
    recBitDepth: wav.bitDepth,
    recRmsDb: recM.rmsDb,
    simRmsDb: simM.rmsDb,
    deltaRmsDb: simM.rmsDb - recM.rmsDb,
    recTiltDb: recM.tiltDb,
    simTiltDb: simM.tiltDb,
    deltaTiltDb: simM.tiltDb - recM.tiltDb,
    recCentroidHz: recM.centroidHz,
    simCentroidHz: simM.centroidHz,
    maeRelDb,
    maeRawDb,
    orders
  };
}

function fmt(v, d = 2) { return (v >= 0 ? '+' : '') + v.toFixed(d); }

function formatReport(res) {
  const lines = [];
  lines.push(`=== ${res.carId} | ${res.scenario} @ ${res.rpm.toFixed(0)} rpm | mic=${res.mic} | exhaust=${res.variant} ===`);
  lines.push(`File: ${path.basename(res.wavPath)} (${res.recSampleRate} Hz, ${res.recBitDepth}-bit)`);
  lines.push(`Total RMS    : rec ${res.recRmsDb.toFixed(2)} dBFS | sim ${res.simRmsDb.toFixed(2)} dBFS | Δ ${fmt(res.deltaRmsDb)} dB`);
  lines.push(`Spectral tilt: rec ${res.recTiltDb.toFixed(2)} dB   | sim ${res.simTiltDb.toFixed(2)} dB   | Δ ${fmt(res.deltaTiltDb)} dB (1-8 kHz vs 50-500 Hz)`);
  lines.push(`Centroid     : rec ${res.recCentroidHz.toFixed(0)} Hz   | sim ${res.simCentroidHz.toFixed(0)} Hz`);
  lines.push('');
  lines.push('Order   Freq(Hz)  Rec(rel)  Sim(rel)  ΔRel(dB)  ΔRaw(dB)');
  lines.push('-----  ---------  --------  --------  --------  --------');
  for (const o of res.orders) {
    lines.push(
      String(o.order).padStart(5) + '  ' +
      o.hz.toFixed(1).padStart(9) + '  ' +
      o.recRelDb.toFixed(2).padStart(8) + '  ' +
      o.simRelDb.toFixed(2).padStart(8) + '  ' +
      fmt(o.relDiffDb).padStart(8) + '  ' +
      fmt(o.rawDiffDb).padStart(8)
    );
  }
  lines.push(`MAE orders 1..8: rel ${res.maeRelDb.toFixed(2)} dB | raw ${res.maeRawDb.toFixed(2)} dB`);
  return lines.join('\n');
}

function runCli(argv) {
  const args = argv.slice(2);
  const asJson = args.includes('--json');
  const dirIdx = args.indexOf('--dir');
  const pairs = [];
  if (dirIdx >= 0 && args[dirIdx + 1]) {
    const dir = args[dirIdx + 1];
    const wavs = fs.readdirSync(dir).filter((f) => /\.wav$/i.test(f)).sort();
    for (const w of wavs) {
      const wp = path.join(dir, w);
      const mp = wp.replace(/\.wav$/i, '.json');
      if (fs.existsSync(mp)) pairs.push([wp, mp]);
    }
    if (pairs.length === 0) {
      console.log(`No reference .wav + .json pairs found in ${dir}. See test/reference/README.md.`);
      return [];
    }
  } else {
    const pos = args.filter((a) => !a.startsWith('--'));
    if (pos.length < 1) {
      console.error('Usage: node tools/compare-recording.js <recording.wav> [meta.json] [--json]');
      console.error('       node tools/compare-recording.js --dir <folder> [--json]');
      process.exit(2);
    }
    const wp = pos[0];
    const mp = pos[1] || wp.replace(/\.wav$/i, '.json');
    pairs.push([wp, mp]);
  }
  const results = pairs.map(([wp, mp]) => {
    const meta = JSON.parse(fs.readFileSync(mp, 'utf8'));
    return compareRecording(wp, meta);
  });
  if (asJson) console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
  else console.log(results.map(formatReport).join('\n\n'));
  return results;
}

if (require.main === module) runCli(process.argv);

module.exports = { compareRecording, formatReport, measureSignal, spectralTiltDb };
