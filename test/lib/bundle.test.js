'use strict';
// The built library (dist/engine-sound.js text) behaves like the multi-file kernel and host.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const { buildLib } = require('../../tools/build-lib.js');
const B = require('../../tools/lib/bench.js');

const TEXT = buildLib();
const API = ['config', 'createHost', 'engines', 'kernel', 'layouts', 'spec', 'vehicles', 'version'];
const loadInVm = (sandbox) => { vm.createContext(sandbox); vm.runInContext(TEXT, sandbox, { filename: 'engine-sound.js' }); return sandbox; };

test('bare vm context gains exactly one global, EngineSound', () => {
  const sb = loadInVm({});
  assert.deepEqual(Object.keys(sb), ['EngineSound']);
  assert.deepEqual(Object.keys(sb.EngineSound).sort(), API);
  assert.equal(sb.EngineSound.version, JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8')).version);
  assert.equal(sb.EngineSound.engines.length, B.CATALOG.length);
  assert.equal(typeof sb.EngineSound.createHost, 'function');
  assert.throws(() => sb.EngineSound.spec('nope'), /unknown engine: nope/);
});

test('require of the built file gives the same API', () => {
  const f = path.join(__dirname, '../../dist/engine-sound.js');
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, TEXT);
  const E = require(f);
  assert.deepEqual(Object.keys(E).sort(), API);
  assert.equal(typeof E.config, 'function');
});

function render(sim, controls) {
  sim.setControls(controls);
  const L = new Float32Array(48000), R = new Float32Array(48000), bl = new Float32Array(128), br = new Float32Array(128);
  for (let i = 0; i + 128 <= 48000; i += 128) { sim.process(bl, br); L.set(bl, i); R.set(br, i); }
  return [L, R];
}

const CASES = [
  ['toyota-camry-a25a', { engineOn: true, pedal: 0.5, loadMode: 'neutral' }],
  ['nissan-gtr-r35', { engineOn: true, pedal: 1, loadMode: 'drive' }],
  ['yamaha-yzf-r1-crossplane', { engineOn: true, pedal: 0.3, loadMode: 'neutral' }]
];
for (const [id, ctl] of CASES) {
  test('parity with the multi-file kernel: ' + id, () => {
    const E = loadInVm({}).EngineSound;
    const cfg = E.config(id);
    assert.equal(JSON.stringify(cfg), JSON.stringify(B.configFor(B.specById(id))));
    const ctls = { mic: 'rear', room: 'open', dynamics: 0.45, volume: 1, ...ctl };
    const a = render(E.kernel.createSim(cfg, { sampleRate: 48000, seed: 1 }), ctls);
    const b = render(B.ES.createSim(B.configFor(B.specById(id)), { sampleRate: 48000, seed: 1 }), ctls);
    let peak = 0;
    for (let c = 0; c < 2; c++) for (let i = 0; i < a[c].length; i++) { peak = Math.max(peak, Math.abs(a[c][i])); if (a[c][i] !== b[c][i]) assert.fail(`sample ${i} ch ${c}: ${a[c][i]} vs ${b[c][i]}`); }
    assert.ok(peak > 0, 'render is not silent');
  });
}

test('a caller\'s own spec is calibrated for itself, even under a catalogue id', () => {
  const E = loadInVm({}).EngineSound, camry = E.config('toyota-camry-a25a'), gtr = E.config('nissan-gtr-r35');
  const own = { ...E.spec('nissan-gtr-r35'), id: 'toyota-camry-a25a' };
  assert.notEqual(camry.refGain, gtr.refGain);
  assert.equal(E.config(own).refGain, gtr.refGain);
  assert.equal(E.config('toyota-camry-a25a').refGain, camry.refGain);
});

test('host from the bundle: worklet text registers a processor and renders sound', async () => {
  let captured = null;
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setTargetAtTime() {} } });
  const posted = [];
  const sb = {
    console, URL, Blob, setTimeout, clearTimeout, setInterval, clearInterval, encodeURIComponent,
    AudioContext: function () {
      this.sampleRate = 48000; this.currentTime = 0; this.destination = {};
      this.createGain = node; this.createAnalyser = node; this.resume = () => Promise.resolve(); this.close = () => {};
      this.audioWorklet = { addModule: (u) => { if (u.startsWith('blob:')) return Promise.reject(new Error('blob refused')); captured = decodeURIComponent(u.split(',').slice(1).join(',')); return Promise.resolve(); } };
    },
    AudioWorkletNode: function () { this.port = { postMessage: (m) => posted.push(m) }; this.connect = () => {}; }
  };
  const before = Object.keys(sb).sort();
  loadInVm(sb);
  assert.deepEqual(Object.keys(sb).sort(), [...before, 'EngineSound'].sort());
  const E = sb.EngineSound, errors = [];
  const host = E.createHost({ onError: (m) => errors.push(m) });
  const cfg = E.config('toyota-camry-a25a');
  host.setConfig(cfg); host.setControls({ engineOn: true });
  await host.start();
  assert.ok(captured, 'worklet text captured');
  assert.match(host.getPath(), /AudioWorklet/);
  const registered = {}, out = [];
  const ws = { sampleRate: 48000, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => out.push(m) }; } }, registerProcessor: (n, c) => { registered[n] = c; } };
  vm.createContext(ws); vm.runInContext(captured, ws);
  assert.equal(Object.keys(registered).length, 1);
  const P = new (Object.values(registered)[0])();
  P.port.onmessage({ data: { type: 'controls', engineOn: true, pedal: 1 } });
  P.port.onmessage({ data: { type: 'config', cfg } });
  const o = [new Float32Array(128), new Float32Array(128)];
  let mx = 0;
  for (let i = 0; i < 48000 / 128; i++) { P.process([], [o]); for (const v of o[0]) mx = Math.max(mx, Math.abs(v)); }
  assert.ok(mx > 1e-4, 'non-silent block, peak ' + mx);
  assert.deepEqual(errors, []);
  assert.deepEqual(out.filter((m) => m.type === 'error'), []);
  host.close();
});
