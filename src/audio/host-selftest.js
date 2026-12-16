// Node smoke test of host.js: captures the worklet text via a fake AudioContext, runs it in a fake worklet scope.
const vm = require('vm'), fs = require('fs');
const L = require('../../data/layouts.js');
let captured = null;
const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setTargetAtTime() {} } });
const win = { console, URL, Blob, setTimeout, clearTimeout, setInterval, clearInterval, encodeURIComponent, Promise, JSON };
win.window = win;
win.AudioContext = function () {
  this.sampleRate = 48000; this.currentTime = 0; this.destination = {};
  this.createGain = node; this.createAnalyser = () => Object.assign(node(), {}); this.resume = () => Promise.resolve();
  this.audioWorklet = { addModule: (u) => { if (u.startsWith('blob:')) return Promise.reject(new Error('blob refused')); captured = decodeURIComponent(u.split(',').slice(1).join(',')); return Promise.resolve(); } };
  this.close = () => {};
};
let posted = [];
win.AudioWorkletNode = function (ctx, name) { this.name = name; this.port = { postMessage: (m) => posted.push(m) }; this.connect = () => {}; };
vm.createContext(win);
for (const f of ['src/audio/stub-core.js', 'src/audio/host.js']) vm.runInContext(fs.readFileSync(f, 'utf8').replace(/if \(typeof module[^\n]*/, ''), win, { filename: f });
const host = win.createEngineHost({ onPath: (p) => console.log('path:', p), onError: (m) => console.log('err', m) });
const ES = vm.runInContext('esLoad()', win);
const spec = { id: 't', layoutKey: 'v6-60', cylinders: 6, bore: 92, stroke: 83.8, compression: 10, displacement_cc: 3342, idle: 700, redline: 6500, induction: [], rated: {} };
const cfg = ES.buildConfig(spec, { exhaust: {} }, L);
host.setConfig(cfg); host.setControls({ engineOn: true });
host.start().then(() => {
  console.log('posted:', posted.map((m) => m.type).join(','), 'worklet text bytes', captured.length);
  // run the worklet text
  const registered = {};
  const ws = { sampleRate: 48000, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => wsPosted.push(m) }; } }, registerProcessor: (n, c) => { registered[n] = c; }, Math, Float32Array, Float64Array, Error, Object, String };
  const wsPosted = [];
  vm.createContext(ws); vm.runInContext(captured, ws);
  const P = new (Object.values(registered)[0])();
  P.port.onmessage({ data: { type: 'controls', engineOn: true, pedal: 1 } });
  P.port.onmessage({ data: { type: 'config', cfg } });
  const o = [new Float32Array(128), new Float32Array(128)]; let mx = 0;
  for (let i = 0; i < 48000 * 3 / 128; i++) { P.process([], [o]); for (const v of o[0]) mx = Math.max(mx, Math.abs(v)); }
  console.log('registered', Object.keys(registered), 'max', mx.toFixed(3), 'telemetry msgs', wsPosted.filter((m) => m.type === 'telemetry').length, 'errors', wsPosted.filter((m) => m.type === 'error'));
  const t = wsPosted.filter((m) => m.type === 'telemetry').pop(); console.log('last rpm', t.rpm.toFixed(0), 'running', t.running);
}).catch((e) => console.log('FAIL', e));
