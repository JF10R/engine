'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Writes a 16-bit stereo WAV. L and R: arrays of samples in [-1, 1].
function writeWav(file, L, R, sampleRate) {
  const n = L.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(sampleRate, 24); buf.writeUInt32LE(sampleRate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
  const q = v => Math.max(-32768, Math.min(32767, Math.round((Number.isFinite(v) ? v : 0) * 32767)));
  for (let i = 0; i < n; i++) { buf.writeInt16LE(q(L[i]), 44 + i * 4); buf.writeInt16LE(q(R[i]), 46 + i * 4); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
}

// Reads a RIFF/WAVE file (PCM 16-bit, PCM 24-bit, or IEEE float 32-bit; mono or stereo).
// Returns { sampleRate, channels, bitDepth, format, L, R, samples, warnings }; samples is mono Float64Array in [-1, 1].
function readWav(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error(`not a RIFF/WAVE file: ${file}`);
  }
  let pos = 12, fmt = null, dataOff = -1, dataLen = 0;
  const warnings = [];
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    let sz = buf.readUInt32LE(pos + 4);
    const body = pos + 8;
    if (body + sz > buf.length) {
      // Truncated or streamed files (size 0xFFFFFFFF) end inside their data chunk: keep what is there.
      if (id !== 'data') throw new Error(`truncated WAV chunk "${id}": ${file}`);
      warnings.push(`data chunk declares ${sz} bytes but only ${buf.length - body} remain; reading those: ${file}`);
      sz = buf.length - body;
    }
    if (id === 'fmt ') {
      if (sz < 16) throw new Error(`short fmt chunk: ${file}`);
      let format = buf.readUInt16LE(body);
      const channels = buf.readUInt16LE(body + 2);
      const sampleRate = buf.readUInt32LE(body + 4);
      const blockAlign = buf.readUInt16LE(body + 12);
      const bitDepth = buf.readUInt16LE(body + 14);
      if (format === 65534 && sz >= 40) format = buf.readUInt16LE(body + 24); // WAVE_FORMAT_EXTENSIBLE subformat
      fmt = { format, channels, sampleRate, blockAlign, bitDepth };
    } else if (id === 'data') {
      dataOff = body;
      dataLen = sz;
    }
    pos = body + sz + (sz & 1);
  }
  if (!fmt || dataOff < 0) throw new Error(`missing fmt or data chunk: ${file}`);
  if (fmt.channels < 1) throw new Error(`invalid channel count ${fmt.channels}: ${file}`);
  if (fmt.sampleRate < 1) throw new Error(`invalid sample rate ${fmt.sampleRate}: ${file}`);
  const isPcm16 = fmt.format === 1 && fmt.bitDepth === 16;
  const isPcm24 = fmt.format === 1 && fmt.bitDepth === 24;
  const isFloat32 = fmt.format === 3 && fmt.bitDepth === 32;
  if (!isPcm16 && !isPcm24 && !isFloat32) {
    throw new Error(`unsupported WAV format (code ${fmt.format}, ${fmt.bitDepth}-bit): expected PCM16, PCM24, or float32`);
  }
  const bytesPerSample = fmt.bitDepth / 8;
  if (fmt.blockAlign < fmt.channels * bytesPerSample) {
    throw new Error(`invalid blockAlign ${fmt.blockAlign} for ${fmt.channels} x ${fmt.bitDepth}-bit: ${file}`);
  }
  const frameBytes = fmt.blockAlign;
  const frames = Math.floor(dataLen / frameBytes);
  if (frames < 1) throw new Error(`no audio frames in data chunk: ${file}`);
  const L = new Float64Array(frames);
  const R = new Float64Array(frames);
  const samples = new Float64Array(frames);
  const end = dataOff + dataLen;
  const readSample = (off) => {
    if (off + bytesPerSample > end) throw new RangeError(`WAV read past the data chunk at byte ${off}: ${file}`);
    if (isPcm16) return buf.readInt16LE(off) / 32768;
    if (isPcm24) {
      let v = buf[off] | (buf[off + 1] << 8) | (buf[off + 2] << 16);
      if (v & 0x800000) v |= 0xff000000;
      return v / 8388608;
    }
    return buf.readFloatLE(off);
  };
  for (let i = 0; i < frames; i++) {
    const fOff = dataOff + i * frameBytes;
    const ch0 = readSample(fOff);
    L[i] = ch0;
    R[i] = fmt.channels > 1 ? readSample(fOff + bytesPerSample) : ch0;
    let sum = 0;
    for (let c = 0; c < fmt.channels; c++) sum += readSample(fOff + c * bytesPerSample);
    samples[i] = sum / fmt.channels;
  }
  return { sampleRate: fmt.sampleRate, channels: fmt.channels, bitDepth: fmt.bitDepth, format: fmt.format, L, R, samples, warnings };
}

module.exports = { writeWav, readWav };
