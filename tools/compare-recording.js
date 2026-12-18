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
// Engine orders compared: crank orders 0.5 to 8 in steps of 0.5; each line sums ±HALF_WIDTH order (analysis.js default).
const ORDER_STEP = 0.5, MAX_ORDER = 8, HALF_WIDTH = 0.12;
// Up to 5.5 s at 48 kHz, so that a slow idle still resolves its half orders (see checkWindow).
const ORDER_FFT_MAX = 262144;
// A speed error of HALF_WIDTH / MAX_ORDER (1.5 %) moves order 8 to the edge of its band.
const RPM_TOLERANCE = HALF_WIDTH / MAX_ORDER;

function sliceAudio(samples, fs, startS, durationS, label) {
  const start = Math.max(0, Math.round((startS || 0) * fs));
  const end = durationS > 0 ? start + Math.round(durationS * fs) : samples.length;
  if (end > samples.length) {
    throw new Error(`${label} is ${(samples.length / fs).toFixed(2)} s long; the analysis window needs ${(end / fs).toFixed(2)} s (start ${startS || 0} s + ${durationS} s)`);
  }
  if (end <= start) throw new Error(`${label}: empty analysis window [${startS}s .. +${durationS}s] for ${samples.length} samples`);
  return samples.subarray(start, end);
}

function fftLength(len, maxN) { let n = 1; while (n * 2 <= Math.min(len, maxN)) n *= 2; return n; }

// Refuses a window too short for the method. Hann main lobe = ±2 bins, so a band of half-width h needs bins <= h / 2.
function checkWindow(x, fs, rpm, label) {
  const nTilt = fftLength(x.length, 65536);
  if (fs / nTilt > TILT_LO[0] / 2) {
    let n = 1; while (n < 2 * fs / TILT_LO[0]) n *= 2;
    throw new Error(`${label}: ${x.length} samples is too short for the ${TILT_LO[0]}-${TILT_LO[1]} Hz band (needs ${n} samples)`);
  }
  if (!(rpm > 0)) return;
  const nOrd = fftLength(x.length, ORDER_FFT_MAX), revs = nOrd / fs * rpm / 60, needRevs = 2 / HALF_WIDTH;
  if (revs < needRevs) {
    let n = 1; while (n < needRevs * fs * 60 / rpm) n *= 2;
    throw new Error(`${label}: the analysed block holds ${revs.toFixed(1)} revolutions at ${rpm.toFixed(0)} rpm; ±${HALF_WIDTH}-order lines need ${Math.ceil(needRevs)} (a window of at least ${(n / fs).toFixed(2)} s)`);
  }
}

function spectralTiltDb(x, fs) {
  const spec = A.powerSpectrum(x, fs);
  const lo = A.bandPower(spec, TILT_LO[0], TILT_LO[1]);
  const hi = A.bandPower(spec, TILT_HI[0], TILT_HI[1]);
  return A.dB(hi) - A.dB(lo);
}

// Level, tilt and centroid of x; order lines too when rpm is given (x must then run at that constant speed).
function measureSignal(x, fs, rpm) {
  const st = A.stats(x);
  const rmsPower = Math.max(st.rms * st.rms, 1e-30);
  let orders = null;
  if (rpm > 0) {
    const spec = A.powerSpectrum(x, fs, ORDER_FFT_MAX), f1 = rpm / 60;
    orders = [];
    for (let o = ORDER_STEP; o <= MAX_ORDER + 1e-9; o += ORDER_STEP) {
      const power = A.bandPower(spec, (o - HALF_WIDTH) * f1, (o + HALF_WIDTH) * f1);
      orders.push({ order: o, hz: o * f1, rawDb: A.dB(power), relDb: A.dB(power / rmsPower) });
    }
  }
  return { rmsDb: st.rmsDb, peak: st.peak, tiltDb: spectralTiltDb(x, fs), centroidHz: A.centroidHz(x, fs), orders };
}

// Returns the simulated slice and its own speed (null when the speed changes over the slice).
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
    const settle = meta.settle_s !== undefined ? meta.settle_s : 2.5;
    const b = B.open(spec, tune, { seed, controls: { ...controls, loadMode: 'neutral', pedal: 0 } });
    b.run(settle);
    const r = b.run(duration);
    return { samples: A.mid(r.L, r.R), fs: B.FS, rpm: B.mean(r.trace, 'rpm'), window: `idle after ${settle} s, ${duration} s` };
  }
  if (scenario === 'hold') {
    if (!(meta.rpm > 0)) throw new Error('hold metadata requires rpm (the dyno speed of the recording)');
    const pedal = meta.pedal !== undefined ? meta.pedal : 1;
    const settle = meta.settle_s !== undefined ? meta.settle_s : 1.5;
    const r = B.steady(spec, tune, { rpm: meta.rpm, pedal, settle, seconds: duration, controls, seed });
    if (Math.abs(r.avg.rpm - meta.rpm) > RPM_TOLERANCE * meta.rpm) {
      throw new Error(`simulation held ${r.avg.rpm.toFixed(0)} rpm for ${meta.rpm} rpm, outside the ${(RPM_TOLERANCE * 100).toFixed(1)} % the order bands allow`);
    }
    return { samples: A.mid(r.L, r.R), fs: B.FS, rpm: meta.rpm, window: `dyno at ${meta.rpm} rpm after ${settle} s, ${duration} s` };
  }
  if (scenario === 'pull' || scenario === 'rev') {
    // sim_start_s is on the scenario clock of tools/render.js, unrelated to the recording's start_s.
    if (!(meta.sim_start_s >= 0)) throw new Error(`${scenario} metadata requires sim_start_s (seconds into the tools/render.js ${scenario} scenario)`);
    const { render } = require('./render.js');
    const r = render(spec, tune, scenario, controls);
    const samples = sliceAudio(A.mid(r.L, r.R), B.FS, meta.sim_start_s, duration, `simulated ${scenario}`);
    return { samples, fs: B.FS, rpm: null, window: `render.js ${scenario} from ${meta.sim_start_s} s, ${duration} s` };
  }
  throw new Error(`unsupported scenario: ${scenario}`);
}

function ordersNote(scenario, recRpm) {
  if (scenario === 'pull' || scenario === 'rev') return `not computed: the speed changes over a ${scenario} slice and the tool does not follow it`;
  if (!(recRpm > 0)) return 'not computed: the metadata gives no rpm for the recording';
  return null;
}

function compareRecording(wavPath, meta) {
  const wav = readWav(wavPath);
  const scenario = meta.scenario || 'hold';
  const recSlice = sliceAudio(wav.samples, wav.sampleRate, meta.start_s || 0, meta.duration_s || 0, `recording ${path.basename(wavPath)}`);
  const recRpm = (scenario === 'idle' || scenario === 'hold') && meta.rpm > 0 ? meta.rpm : null;
  const note = ordersNote(scenario, recRpm);
  checkWindow(recSlice, wav.sampleRate, recRpm, 'recording');
  const sim = runSimulation(meta);
  const simRpm = note ? null : sim.rpm;
  checkWindow(sim.samples, sim.fs, simRpm, 'simulation');
  const recM = measureSignal(recSlice, wav.sampleRate, recRpm);
  const simM = measureSignal(sim.samples, sim.fs, simRpm);

  // Each signal is analysed at its own speed; lines are paired by order number.
  const orders = note ? null : recM.orders.map((ro, i) => {
    const so = simM.orders[i];
    return {
      order: ro.order,
      recHz: ro.hz,
      simHz: so.hz,
      recRawDb: ro.rawDb,
      simRawDb: so.rawDb,
      rawDiffDb: so.rawDb - ro.rawDb,
      recRelDb: ro.relDb,
      simRelDb: so.relDb,
      relDiffDb: so.relDb - ro.relDb
    };
  });
  const mae = (k) => orders ? orders.reduce((s, o) => s + Math.abs(o[k]), 0) / orders.length : null;

  return {
    wavPath,
    carId: meta.carId || meta.engineId || meta.id,
    scenario,
    recRpm,
    simRpm,
    recWindow: `${meta.start_s || 0} s, ${meta.duration_s > 0 ? meta.duration_s + ' s' : 'to the end'}`,
    simWindow: sim.window,
    mic: meta.mic || 'rear',
    variant: meta.variant || (meta.tune && meta.tune.exhaust && meta.tune.exhaust.variant) || 'stock',
    recSampleRate: wav.sampleRate,
    recBitDepth: wav.bitDepth,
    warnings: wav.warnings,
    recRmsDb: recM.rmsDb,
    simRmsDb: simM.rmsDb,
    deltaRmsDb: simM.rmsDb - recM.rmsDb,
    recTiltDb: recM.tiltDb,
    simTiltDb: simM.tiltDb,
    deltaTiltDb: simM.tiltDb - recM.tiltDb,
    recCentroidHz: recM.centroidHz,
    simCentroidHz: simM.centroidHz,
    maeRelDb: mae('relDiffDb'),
    maeRawDb: mae('rawDiffDb'),
    ordersNote: note,
    orders
  };
}

function fmt(v, d = 2) { return (v >= 0 ? '+' : '') + v.toFixed(d); }
const rpmText = (v) => v > 0 ? `${v.toFixed(0)} rpm` : 'speed not analysed';

function formatReport(res) {
  const lines = [];
  lines.push(`=== ${res.carId} | ${res.scenario} | mic=${res.mic} | exhaust=${res.variant} ===`);
  lines.push(`File: ${path.basename(res.wavPath)} (${res.recSampleRate} Hz, ${res.recBitDepth}-bit)`);
  lines.push(`Recording : from ${res.recWindow} | ${rpmText(res.recRpm)}`);
  lines.push(`Simulation: ${res.simWindow} | ${rpmText(res.simRpm)}`);
  lines.push(`Total RMS    : rec ${res.recRmsDb.toFixed(2)} dBFS | sim ${res.simRmsDb.toFixed(2)} dBFS | Δ ${fmt(res.deltaRmsDb)} dB`);
  lines.push(`Spectral tilt: rec ${res.recTiltDb.toFixed(2)} dB   | sim ${res.simTiltDb.toFixed(2)} dB   | Δ ${fmt(res.deltaTiltDb)} dB (1-8 kHz vs 50-500 Hz)`);
  lines.push(`Centroid     : rec ${res.recCentroidHz.toFixed(0)} Hz   | sim ${res.simCentroidHz.toFixed(0)} Hz`);
  lines.push('');
  if (!res.orders) {
    lines.push(`Orders: ${res.ordersNote}.`);
    return lines.join('\n');
  }
  lines.push('Order  RecHz(Hz)  SimHz(Hz)  Rec(rel)  Sim(rel)  ΔRel(dB)  ΔRaw(dB)');
  lines.push('-----  ---------  ---------  --------  --------  --------  --------');
  for (const o of res.orders) {
    lines.push(
      String(o.order).padStart(5) + '  ' +
      o.recHz.toFixed(1).padStart(9) + '  ' +
      o.simHz.toFixed(1).padStart(9) + '  ' +
      o.recRelDb.toFixed(2).padStart(8) + '  ' +
      o.simRelDb.toFixed(2).padStart(8) + '  ' +
      fmt(o.relDiffDb).padStart(8) + '  ' +
      fmt(o.rawDiffDb).padStart(8)
    );
  }
  lines.push(`MAE orders 0.5..8: rel ${res.maeRelDb.toFixed(2)} dB | raw ${res.maeRawDb.toFixed(2)} dB`);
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
    const res = compareRecording(wp, meta);
    for (const w of res.warnings) console.error(`warning: ${w}`);
    return res;
  });
  if (asJson) console.log(JSON.stringify(results.length === 1 ? results[0] : results, null, 2));
  else console.log(results.map(formatReport).join('\n\n'));
  return results;
}

if (require.main === module) runCli(process.argv);

module.exports = { compareRecording, formatReport, measureSignal, spectralTiltDb };
