// Audio host (docs/CONTRAT.md §5). Classic script; defines the global createEngineHost().
// Paths tried in order: AudioWorklet from a Blob URL, from a data: URL, then main-thread scheduled buffers.
(function (global) {
  'use strict';

  // Text of the worklet bootstrap: runs inside the AudioWorkletGlobalScope, after the kernel parts.
  // It only uses esLoad, sampleRate, currentTime, registerProcessor and AudioWorkletProcessor from that scope.
  function boot(procName) {
    var ES = esLoad();
    class EngineProcessor extends AudioWorkletProcessor {
      constructor() {
        super();
        var self = this;
        this.sim = null;
        this.pending = {};
        this.acc = 0;
        this.every = Math.round(sampleRate / 30);
        this.dead = false;
        this.port.onmessage = function (e) {
          var m = e.data;
          if (!m) return;
          try {
            if (m.type === 'config') {
              if (!self.sim) {
                self.sim = ES.createSim(m.cfg, { sampleRate: sampleRate, seed: 1 });
                self.sim.setControls(self.pending);
              } else {
                self.sim.reconfigure(m.cfg);
              }
            } else if (m.type === 'controls') {
              var c = {};
              for (var k in m) { if (k !== 'type') { c[k] = m[k]; self.pending[k] = m[k]; } }
              if (self.sim) self.sim.setControls(c);
            }
          } catch (err) {
            self.port.postMessage({ type: 'error', message: String(err && err.message || err) });
          }
        };
      }
      process(inputs, outputs) {
        var out = outputs[0];
        if (!this.sim || this.dead) return true;
        try {
          this.sim.process(out[0], out[1] || out[0]);
          this.acc += out[0].length;
          if (this.acc >= this.every) {
            this.acc = 0;
            var t = this.sim.telemetry(), m = { type: 'telemetry' };
            for (var k in t) m[k] = t[k];
            // currentTime is this block's start: the telemetry state is the block's last sample (CONTRAT §5 audio_t)
            if (typeof currentTime === 'number') m.audio_t = currentTime + out[0].length / sampleRate;
            this.port.postMessage(m);
          }
        } catch (err) {
          this.dead = true;
          this.port.postMessage({ type: 'error', message: String(err && err.message || err) });
        }
        return true;
      }
    }
    registerProcessor(procName, EngineProcessor);
  }

  function buildWorkletSource(procName) {
    var names = ES_PARTS.map(function (f) { return f.name; });
    return ES_PARTS.map(String).join('\n') + '\n' +
      'var ES_PARTS=[' + names.join(',') + '];\n' +
      String(esLoad) + '\n' +
      '(' + String(boot) + ')(' + JSON.stringify(procName) + ');\n';
  }

  function withTimeout(p, ms, what) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error(what + ': timed out')); }, ms);
      p.then(function (v) { clearTimeout(t); resolve(v); }, function (e) { clearTimeout(t); reject(e); });
    });
  }

  // opts: { onTelemetry(t), onPath(label), onError(message) }
  function createEngineHost(opts) {
    opts = opts || {};
    var ctx = null, master = null, analyser = null, node = null, sim = null;
    var cfg = null, ctl = {}, volume = 0.5, path = '', starting = null;
    var timers = [], nextTime = 0, attempt = 0;
    var CHUNK = 1024, AHEAD = 0.2;

    function setPath(p) { path = p; if (opts.onPath) opts.onPath(p); }
    function fail(msg) { if (opts.onError) opts.onError(msg); }

    function buildGraph() {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) throw new Error('Web Audio is not available in this browser.');
      ctx = new AC({ latencyHint: 'interactive' });
      master = ctx.createGain();
      master.gain.value = volume * volume;
      analyser = ctx.createAnalyser();
      analyser.fftSize = 4096;
      analyser.smoothingTimeConstant = 0.72;
      analyser.minDecibels = -100;
      analyser.maxDecibels = -10;
      master.connect(analyser);
      analyser.connect(ctx.destination);
    }

    function tryWorklet(kind) {
      var name = 'engine-proc-' + (++attempt);
      var src = buildWorkletSource(name);
      var url, revoke = null;
      if (kind === 'blob') {
        url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
        revoke = url;
      } else {
        url = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(src);
      }
      return withTimeout(ctx.audioWorklet.addModule(url), 4000, 'addModule ' + kind).then(function () {
        if (revoke) URL.revokeObjectURL(revoke);
        var n = new AudioWorkletNode(ctx, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        n.port.onmessage = function (e) {
          var m = e.data;
          if (!m) return;
          if (m.type === 'telemetry') { if (opts.onTelemetry) opts.onTelemetry(m); }
          else if (m.type === 'error') fail(m.message);
        };
        n.onprocessorerror = function () { fail('The audio engine (worklet) has stopped.'); };
        n.connect(master);
        node = n;
        n.port.postMessage({ type: 'config', cfg: cfg });
        var c = { type: 'controls' };
        for (var k in ctl) c[k] = ctl[k];
        n.port.postMessage(c);
        setPath(kind === 'blob' ? 'AudioWorklet (Blob)' : 'AudioWorklet (data:)');
      }, function (err) { if (revoke) URL.revokeObjectURL(revoke); throw err; });
    }

    function startMain() {
      var ES = esLoad();
      sim = ES.createSim(cfg, { sampleRate: ctx.sampleRate, seed: 1 });
      sim.setControls(ctl);
      nextTime = ctx.currentTime + 0.08;
      function pump() {
        if (nextTime < ctx.currentTime) nextTime = ctx.currentTime + 0.05; // underrun (tab throttled)
        while (nextTime < ctx.currentTime + AHEAD) {
          var buf = ctx.createBuffer(2, CHUNK, ctx.sampleRate);
          sim.process(buf.getChannelData(0), buf.getChannelData(1));
          var s = ctx.createBufferSource();
          s.buffer = buf;
          s.connect(master);
          s.start(nextTime);
          nextTime += CHUNK / ctx.sampleRate;
        }
      }
      pump();
      timers.push(setInterval(pump, 20));
      timers.push(setInterval(function () {
        if (!opts.onTelemetry) return;
        var t = sim.telemetry(), m = { type: 'telemetry' };
        for (var k in t) m[k] = t[k];
        m.audio_t = nextTime;   // the sim has rendered up to the end of the last scheduled chunk
        opts.onTelemetry(m);
      }, 33));
      setPath('Main thread (scheduled buffers)');
    }

    // Must be called from a click handler: the AudioContext is created synchronously here.
    function start() {
      if (starting) return starting;
      if (!cfg) return Promise.reject(new Error('No engine configuration.'));
      var resumed;
      try {
        if (!ctx) buildGraph();
        resumed = ctx.resume();
      } catch (e) { return Promise.reject(e); }
      starting = Promise.resolve(resumed).then(function () {
        if (!ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') throw new Error('AudioWorklet is not available');
        return tryWorklet('blob').catch(function () { return tryWorklet('data'); });
      }).catch(function () {
        startMain();
      }).then(function () { return path; });
      return starting;
    }

    function setConfig(c) {
      cfg = c;
      if (node) node.port.postMessage({ type: 'config', cfg: c });
      else if (sim) sim.reconfigure(c);
    }

    function setControls(partial) {
      var c = { type: 'controls' };
      for (var k in partial) { ctl[k] = partial[k]; c[k] = partial[k]; }
      if (node) node.port.postMessage(c);
      else if (sim) sim.setControls(partial);
    }

    function setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (master) master.gain.setTargetAtTime(volume * volume, ctx.currentTime, 0.02);
    }

    // Seconds until the sample stamped audio_t reaches the speaker (negative: already heard); 0 when unknown.
    function audioLead(stamp) {
      if (!ctx || typeof stamp !== 'number' || !isFinite(stamp)) return 0;
      var lead = stamp - ctx.currentTime + (ctx.baseLatency || 0) + (ctx.outputLatency || 0);
      return isFinite(lead) ? lead : 0;
    }

    function close() {
      timers.forEach(clearInterval); timers = [];
      if (node) { try { node.disconnect(); } catch (e) {} node = null; }
      sim = null; starting = null;
      if (ctx) { try { ctx.close(); } catch (e) {} ctx = null; }
      setPath('');
    }

    return {
      start: start, setConfig: setConfig, setControls: setControls, setVolume: setVolume, close: close,
      getAnalyser: function () { return analyser; },
      getSampleRate: function () { return ctx ? ctx.sampleRate : 48000; },
      getPath: function () { return path; },
      audioLead: audioLead,
      isStarted: function () { return !!(node || sim); }
    };
  }

  global.createEngineHost = createEngineHost;
})(typeof window !== 'undefined' ? window : this);
