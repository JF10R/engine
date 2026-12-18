// Node smoke test of host.js: captures the worklet text via a fake AudioContext, runs it in a fake worklet scope.
const vm = require('vm'), fs = require('fs');
const L = require('../../data/layouts.js');
let captured = null, lastCtx = null, fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL:', msg); } }
const node = () => ({ connect() {}, disconnect() {}, gain: { value: 1, setTargetAtTime() {} } });
const win = { console, URL, Blob, setTimeout, clearTimeout, setInterval, clearInterval, encodeURIComponent, Promise, JSON };
win.window = win;
win.AudioContext = function () {
  lastCtx = this;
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
  // run the worklet text; currentTime is the start of each 128-sample block, as in an AudioWorkletGlobalScope
  const registered = {};
  const ws = { sampleRate: 48000, currentTime: 0, AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => wsPosted.push(m) }; } }, registerProcessor: (n, c) => { registered[n] = c; }, Math, Float32Array, Float64Array, Error, Object, String };
  const wsPosted = [];
  vm.createContext(ws); vm.runInContext(captured, ws);
  const P = new (Object.values(registered)[0])();
  P.port.onmessage({ data: { type: 'controls', engineOn: true, pedal: 1 } });
  P.port.onmessage({ data: { type: 'config', cfg } });
  const o = [new Float32Array(128), new Float32Array(128)]; let mx = 0, stampErr = 0;
  for (let i = 0; i < 48000 * 3 / 128; i++) {
    ws.currentTime = i * 128 / 48000;
    const n0 = wsPosted.length;
    P.process([], [o]);
    for (const v of o[0]) mx = Math.max(mx, Math.abs(v));
    // the stamp is the END of the block just rendered: the start of the next one
    for (let j = n0; j < wsPosted.length; j++) if (wsPosted[j].type === 'telemetry') stampErr = Math.max(stampErr, Math.abs(wsPosted[j].audio_t - (i + 1) * 128 / 48000));
  }
  const errors = wsPosted.filter((m) => m.type === 'error'), tels = wsPosted.filter((m) => m.type === 'telemetry');
  console.log('registered', Object.keys(registered), 'max', mx.toFixed(3), 'telemetry msgs', tels.length, 'errors', errors);
  const t = tels.pop(); console.log('last rpm', t.rpm.toFixed(0), 'running', t.running, 'audio_t', t.audio_t);
  ok(errors.length === 0 && tels.length > 80, 'worklet runs 3 s without error and posts telemetry: ' + tels.length + ' ' + JSON.stringify(errors));
  ok(typeof t.audio_t === 'number' && stampErr < 1e-12, 'worklet telemetry audio_t = end of the block it describes: max err ' + stampErr);
  // lead = stamp - now + baseLatency + outputLatency; unknown -> 0
  lastCtx.currentTime = 1.0; lastCtx.baseLatency = 0.01; lastCtx.outputLatency = 0.04;
  const lead = host.audioLead(1.1);
  ok(Math.abs(lead - 0.15) < 1e-12 && host.audioLead(undefined) === 0 && host.audioLead(NaN) === 0, 'audioLead(1.1) at t=1 with 50 ms latency = 0.15 s: ' + lead);
  host.close();
  ok(host.audioLead(1.1) === 0, 'audioLead is 0 once the context is closed');
}).then(() => {
  // main-thread fallback: the stamp is the end of the last scheduled chunk (8 + 6 chunks of 1024 at 48 kHz ahead of t = 0)
  const AC = win.AudioContext;
  win.AudioContext = function () {
    AC.call(this); delete this.audioWorklet;
    this.createBuffer = (ch, len) => { const d = [new Float32Array(len), new Float32Array(len)]; return { getChannelData: (i) => d[i] }; };
    this.createBufferSource = () => ({ connect() {}, start() {} });
  };
  const msgs = [];
  const h2 = win.createEngineHost({ onTelemetry: (m) => msgs.push(m), onError: (m) => console.log('err', m) });
  h2.setConfig(cfg); h2.setControls({ engineOn: true });
  return h2.start().then((p) => new Promise((res) => setTimeout(() => {
    h2.close();
    const want = 0.08 + Math.ceil((0.2 - 0.08) / (1024 / 48000)) * 1024 / 48000;
    const m = msgs[msgs.length - 1];
    ok(p === 'Main thread (scheduled buffers)' && m && Math.abs(m.audio_t - want) < 1e-9, 'fallback telemetry audio_t = end of the last scheduled chunk: ' + (m && m.audio_t) + ' want ' + want);
    res();
  }, 120)));
}).catch((e) => { fails++; console.log('FAIL', e); }).then(() => {
  console.log(fails ? fails + ' assertion(s) failed' : 'assertions: all passed'); process.exitCode = fails ? 1 : 0;
});
