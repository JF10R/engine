'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const B = require('../../tools/lib/bench.js');
const { writeWav, readWav } = require('../../tools/lib/wav.js');
const { compareRecording, formatReport } = require('../../tools/compare-recording.js');

function writeCustomWav(file, samples, sampleRate, { channels = 1, bitDepth = 16, format = 1, junk = false } = {}) {
  const bytesPerSample = bitDepth / 8;
  const dataLen = samples.length * channels * bytesPerSample;
  const junkChunk = junk ? Buffer.from('JUNK\x04\x00\x00\x00abcd', 'latin1') : Buffer.alloc(0);
  const totalLen = 12 + junkChunk.length + 24 + 8 + dataLen;
  const buf = Buffer.alloc(totalLen);
  let p = 0;
  buf.write('RIFF', p); p += 4;
  buf.writeUInt32LE(totalLen - 8, p); p += 4;
  buf.write('WAVE', p); p += 4;
  if (junkChunk.length) { junkChunk.copy(buf, p); p += junkChunk.length; }
  buf.write('fmt ', p); p += 4;
  buf.writeUInt32LE(16, p); p += 4;
  buf.writeUInt16LE(format, p); p += 2;
  buf.writeUInt16LE(channels, p); p += 2;
  buf.writeUInt32LE(sampleRate, p); p += 4;
  buf.writeUInt32LE(sampleRate * channels * bytesPerSample, p); p += 4;
  buf.writeUInt16LE(channels * bytesPerSample, p); p += 2;
  buf.writeUInt16LE(bitDepth, p); p += 2;
  buf.write('data', p); p += 4;
  buf.writeUInt32LE(dataLen, p); p += 4;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    for (let c = 0; c < channels; c++) {
      if (format === 1 && bitDepth === 16) {
        buf.writeInt16LE(Math.round(v * 32767), p); p += 2;
      } else if (format === 1 && bitDepth === 24) {
        let q = Math.round(v * 8388607);
        if (q < 0) q += 0x1000000;
        buf[p] = q & 0xff; buf[p + 1] = (q >> 8) & 0xff; buf[p + 2] = (q >> 16) & 0xff; p += 3;
      } else if (format === 3 && bitDepth === 32) {
        buf.writeFloatLE(v, p); p += 4;
      }
    }
  }
  fs.writeFileSync(file, buf);
}

test('readWav decodes PCM16, PCM24, and float32 WAVs (including non-data chunks)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-wav-'));
  try {
    const ref = new Float64Array(256);
    for (let i = 0; i < ref.length; i++) ref[i] = 0.75 * Math.sin(2 * Math.PI * 7 * i / ref.length);
    for (const spec of [
      { name: 'pcm16.wav', bitDepth: 16, format: 1, channels: 2, tol: 1e-4 },
      { name: 'pcm24.wav', bitDepth: 24, format: 1, channels: 1, tol: 1e-6, junk: true },
      { name: 'f32.wav', bitDepth: 32, format: 3, channels: 2, tol: 1e-6, junk: true }
    ]) {
      const fp = path.join(tmp, spec.name);
      writeCustomWav(fp, ref, 48000, spec);
      const w = readWav(fp);
      assert.strictEqual(w.sampleRate, 48000);
      assert.strictEqual(w.bitDepth, spec.bitDepth);
      assert.strictEqual(w.samples.length, ref.length);
      let maxErr = 0;
      for (let i = 0; i < ref.length; i++) maxErr = Math.max(maxErr, Math.abs(w.samples[i] - ref[i]));
      assert.ok(maxErr < spec.tol, `${spec.name} maxErr=${maxErr}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('compare-recording: self-match gives ~0 dB across orders 0.5..8 and detects known gain & order offsets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-cmp-'));
  try {
    const spec = B.specById('toyota-camry-a25a');
    const meta = {
      carId: 'toyota-camry-a25a',
      scenario: 'hold',
      rpm: 3000,
      pedal: 1,
      mic: 'rear',
      room: 'open',
      variant: 'stock',
      dynamics: 0.45,
      settle_s: 1.0,
      duration_s: 1.5
    };
    const r = B.steady(spec, {}, { rpm: meta.rpm, pedal: meta.pedal, settle: meta.settle_s, seconds: meta.duration_s, controls: { mic: meta.mic, room: meta.room, dynamics: meta.dynamics }, seed: 1 });

    // 1. Exact self-match
    const wavExact = path.join(tmp, 'exact.wav');
    const metaPath = path.join(tmp, 'exact.json');
    writeWav(wavExact, r.L, r.R, B.FS);
    fs.writeFileSync(metaPath, JSON.stringify(meta));
    const exact = compareRecording(wavExact, meta);
    assert.strictEqual(exact.orders.length, 16); // orders 0.5 to 8 in steps of 0.5
    assert.ok(Math.abs(exact.deltaRmsDb) < 0.05, `exact deltaRmsDb=${exact.deltaRmsDb}`);
    assert.ok(Math.abs(exact.deltaTiltDb) < 0.05, `exact deltaTiltDb=${exact.deltaTiltDb}`);
    assert.ok(exact.maeRelDb < 0.05 && exact.maeRawDb < 0.05, `exact MAE rel=${exact.maeRelDb} raw=${exact.maeRawDb}`);

    // 2. Uniform -6 dB gain offset on recording -> deltaRmsDb ~ +6 dB, relative orders still ~0 dB
    const scale = Math.pow(10, -6 / 20);
    const L6 = r.L.map((v) => v * scale), R6 = r.R.map((v) => v * scale);
    const wavGain = path.join(tmp, 'gain.wav');
    writeWav(wavGain, L6, R6, B.FS);
    const gainRes = compareRecording(wavGain, meta);
    assert.ok(Math.abs(gainRes.deltaRmsDb - 6.0) < 0.15, `expected +6 dB RMS offset, got ${gainRes.deltaRmsDb}`);
    assert.ok(gainRes.maeRelDb < 0.15, `relative order error should stay ~0 under uniform gain, got ${gainRes.maeRelDb}`);

    // 3. Inject strong sine at order 2 (100 Hz @ 3000 rpm) into recording -> order 2 rawDiffDb shifts clearly negative
    const L2 = new Float32Array(r.L.length), R2 = new Float32Array(r.R.length);
    const f2 = 2 * meta.rpm / 60;
    for (let i = 0; i < r.L.length; i++) {
      const tone = 0.08 * Math.sin(2 * Math.PI * f2 * i / B.FS);
      L2[i] = r.L[i] + tone;
      R2[i] = r.R[i] + tone;
    }
    const wavTone = path.join(tmp, 'tone.wav');
    writeWav(wavTone, L2, R2, B.FS);
    const toneRes = compareRecording(wavTone, meta);
    const ord2 = toneRes.orders.find((o) => o.order === 2);
    const ord5 = toneRes.orders.find((o) => o.order === 5);
    assert.ok(ord2.rawDiffDb < -4.0, `injected order 2 should show strong negative rawDiffDb, got ${ord2.rawDiffDb}`);
    assert.ok(Math.abs(ord5.rawDiffDb) < 0.3, `unmodified order 5 should stay near 0 dB, got ${ord5.rawDiffDb}`);

    // 3b. A half-order tone (order 1.5 = 75 Hz @ 3000 rpm) is now measured too
    const L15 = new Float32Array(r.L.length), R15 = new Float32Array(r.R.length);
    for (let i = 0; i < r.L.length; i++) {
      const tone = 0.08 * Math.sin(2 * Math.PI * 1.5 * meta.rpm / 60 * i / B.FS);
      L15[i] = r.L[i] + tone;
      R15[i] = r.R[i] + tone;
    }
    const wavHalf = path.join(tmp, 'half.wav');
    writeWav(wavHalf, L15, R15, B.FS);
    const halfRes = compareRecording(wavHalf, meta);
    const ord15 = halfRes.orders.find((o) => o.order === 1.5);
    assert.ok(ord15.rawDiffDb < -4.0, `injected order 1.5 should show strong negative rawDiffDb, got ${ord15.rawDiffDb}`);

    // 4. CLI smoke test
    const cli = spawnSync(process.execPath, [path.resolve(__dirname, '../../tools/compare-recording.js'), wavExact], { encoding: 'utf8' });
    assert.strictEqual(cli.status, 0, cli.stderr);
    assert.match(cli.stdout, /Total RMS/);
    assert.match(cli.stdout, /Spectral tilt/);
    assert.match(cli.stdout, /MAE orders 0\.5\.\.8/);
    assert.ok(formatReport(exact).includes('toyota-camry-a25a'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('test/reference/checklist.json lists the 5 benchmark cars and keeps wipBannerRemoved false', () => {
  const ck = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../reference/checklist.json'), 'utf8'));
  assert.strictEqual(ck.wipBannerRemoved, false);
  assert.strictEqual(ck.cars.length, 5);
  for (const car of ck.cars) {
    assert.ok(B.specById(car.carId), `benchmark car exists in catalog: ${car.carId}`);
  }
});

function sineWav(file, seconds, sampleRate, tones) {
  const n = Math.round(seconds * sampleRate), x = new Float32Array(n);
  for (let i = 0; i < n; i++) for (const [hz, amp] of tones) x[i] += amp * Math.sin(2 * Math.PI * hz * i / sampleRate);
  writeWav(file, x, x, sampleRate);
}

test('readWav keeps a truncated or streamed data chunk and warns', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-wavt-'));
  try {
    const ref = new Float64Array(1000).fill(0.5);
    const fp = path.join(tmp, 'full.wav');
    writeCustomWav(fp, ref, 48000, { channels: 2, bitDepth: 24 });
    const full = fs.readFileSync(fp);
    // Cut mid-frame: 300 whole stereo 24-bit frames plus 4 stray bytes.
    const cut = path.join(tmp, 'cut.wav');
    fs.writeFileSync(cut, full.subarray(0, 44 + 300 * 6 + 4));
    const w = readWav(cut);
    assert.strictEqual(w.samples.length, 300);
    assert.strictEqual(w.warnings.length, 1);
    assert.ok(Math.abs(w.samples[299] - 0.5) < 1e-6, `last whole frame ${w.samples[299]}`);
    // Streamed file: data size left at 0xFFFFFFFF.
    const streamed = Buffer.from(full);
    streamed.writeUInt32LE(0xffffffff, 40);
    const sp = path.join(tmp, 'streamed.wav');
    fs.writeFileSync(sp, streamed);
    const s = readWav(sp);
    assert.strictEqual(s.samples.length, 1000);
    assert.strictEqual(s.warnings.length, 1);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('readWav rejects hostile headers', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-wavh-'));
  try {
    const fp = path.join(tmp, 'base.wav');
    writeCustomWav(fp, new Float64Array(64).fill(0.25), 48000, { channels: 2, bitDepth: 24 });
    const base = fs.readFileSync(fp);
    const cases = [
      ['sample rate 0', (b) => b.writeUInt32LE(0, 24), /sample rate/],
      ['blockAlign 3 for stereo 24-bit', (b) => b.writeUInt16LE(3, 32), /blockAlign/],
      ['blockAlign 0', (b) => b.writeUInt16LE(0, 32), /blockAlign/],
      ['fmt chunk past the end', (b) => b.writeUInt32LE(0xffff, 16), /truncated WAV chunk "fmt "/],
      ['8-bit PCM', (b) => b.writeUInt16LE(8, 34), /unsupported WAV format/]
    ];
    for (const [name, patch, re] of cases) {
      const b = Buffer.from(base);
      patch(b);
      const p = path.join(tmp, 'hostile.wav');
      fs.writeFileSync(p, b);
      assert.throws(() => readWav(p), re, name);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('compare-recording refuses a window the recording or the method cannot support', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-cmpw-'));
  try {
    const fp = path.join(tmp, 'short.wav');
    sineWav(fp, 1.0, 48000, [[100, 0.3]]);
    const base = { carId: 'toyota-camry-a25a', scenario: 'hold', rpm: 3000 };
    assert.throws(() => compareRecording(fp, { ...base, start_s: 0.5, duration_s: 1.5 }), /analysis window needs 2\.00 s/);
    // 0.5 s at 600 rpm: 5 revolutions, too few for ±0.12-order lines.
    assert.throws(() => compareRecording(fp, { ...base, scenario: 'idle', rpm: 600, duration_s: 0.5 }), /revolutions/);
    assert.throws(() => compareRecording(fp, { ...base, scenario: 'pull', duration_s: 0.5 }), /sim_start_s/);
    assert.throws(() => compareRecording(fp, { ...base, rpm: undefined, duration_s: 0.5 }), /requires rpm/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('compare-recording prints no order figure on a pull, and analyses idle at each signal\'s own speed', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'es-cmpp-'));
  try {
    const fp = path.join(tmp, 'rec.wav');
    // Recording "idles" at 900 rpm: lines at order 1.5 (22.5 Hz) and order 3 (45 Hz).
    sineWav(fp, 3.2, 48000, [[22.5, 0.2], [45, 0.1]]);
    const pull = compareRecording(fp, { carId: 'toyota-camry-a25a', scenario: 'pull', start_s: 0.5, duration_s: 1.5, sim_start_s: 3 });
    assert.strictEqual(pull.orders, null);
    assert.strictEqual(pull.maeRelDb, null);
    assert.strictEqual(pull.simRpm, null);
    assert.ok(Number.isFinite(pull.deltaRmsDb) && Number.isFinite(pull.deltaTiltDb));
    const text = formatReport(pull);
    assert.match(text, /Orders: not computed/);
    assert.doesNotMatch(text, /MAE|rpm \|/);
    assert.strictEqual(JSON.parse(JSON.stringify(pull)).orders, null);

    const idle = compareRecording(fp, { carId: 'toyota-camry-a25a', scenario: 'idle', rpm: 900, start_s: 0, duration_s: 3.0 });
    assert.strictEqual(idle.recRpm, 900);
    assert.ok(Math.abs(idle.simRpm - 900) > 20, `sim idles at its own speed, got ${idle.simRpm}`);
    for (const o of idle.orders) {
      assert.ok(Math.abs(o.recHz - o.order * 15) < 1e-9 && Math.abs(o.simHz - o.order * idle.simRpm / 60) < 1e-9, `order ${o.order}`);
    }
    const rec = (k) => idle.orders.find((o) => o.order === k).recRelDb;
    assert.ok(rec(1.5) - rec(2) > 20 && rec(3) - rec(2.5) > 20, `recording lines at 1.5 and 3: ${rec(1.5)} ${rec(2)} ${rec(3)} ${rec(2.5)}`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
