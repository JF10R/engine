// Canvas drawing for the bench: two dials and the spectrum. Classic script, global `Gauges`.
var Gauges = (function () {
  'use strict';
  var C = null;
  function colors() {
    if (C) return C;
    var s = getComputedStyle(document.documentElement);
    function v(n, d) { return (s.getPropertyValue(n) || '').trim() || d; }
    C = { ink: v('--ink', '#e9e5d9'), steel: v('--steel', '#8794a4'), intake: v('--intake', '#5eb0f0'),
      exhaust: v('--exhaust', '#ff8f26'), redline: v('--redline', '#ec3d4d'), inset: v('--inset', '#0a0e13'), rule: v('--rule', '#2b3541') };
    return C;
  }
  var FL = "'Barlow Condensed','Arial Narrow','Roboto Condensed',sans-serif";
  var FM = "'IBM Plex Mono',ui-monospace,Consolas,monospace";

  function fit(canvas) {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    var g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g: g, w: r.width, h: r.height };
  }

  var A0 = Math.PI * 0.75, SWEEP = Math.PI * 1.5;
  function ang(v, min, max) { return A0 + Math.max(0, Math.min(1, (v - min) / (max - min))) * SWEEP; }

  // o: { min, max, major, minor, value, zones:[{from,to,color}], label, unit, scale (divide numerals), readout (text) }
  function dial(canvas, o) {
    var c = colors(), f = fit(canvas), g = f.g, w = f.w, h = f.h;
    if (w < 10) return;
    var cx = w / 2, cy = h / 2, R = Math.min(w, h) / 2 - 3, i, a, v;
    g.clearRect(0, 0, w, h);
    g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fillStyle = 'rgba(255,255,255,0.025)'; g.fill();
    g.lineWidth = 1; g.strokeStyle = c.rule; g.stroke();
    // zones
    var zr = R * 0.87;
    for (i = 0; i < o.zones.length; i++) {
      var z = o.zones[i];
      g.beginPath(); g.arc(cx, cy, zr, ang(z.from, o.min, o.max), ang(z.to, o.min, o.max));
      g.lineWidth = Math.max(3, R * 0.05); g.strokeStyle = z.color; g.lineCap = 'butt'; g.stroke();
    }
    // ticks + numerals
    g.fillStyle = c.ink; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 ' + Math.max(11, Math.round(R * 0.13)) + 'px ' + FL;
    for (v = o.min; v <= o.max + 1e-6; v += o.minor) {
      a = ang(v, o.min, o.max);
      var major = Math.abs(v / o.major - Math.round(v / o.major)) < 1e-6;
      var r1 = R * (major ? 0.74 : 0.79), r2 = R * 0.83;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      g.lineWidth = major ? 2 : 1; g.strokeStyle = major ? c.ink : c.steel; g.stroke();
      if (major) g.fillText(String(Math.round(v / (o.scale || 1) * 10) / 10), cx + Math.cos(a) * R * 0.6, cy + Math.sin(a) * R * 0.6);
    }
    // labels
    g.fillStyle = c.steel; g.font = '600 ' + Math.max(10, Math.round(R * 0.1)) + 'px ' + FL;
    g.fillText(o.label, cx, cy + R * 0.3);
    g.fillStyle = c.ink; g.font = '500 ' + Math.max(12, Math.round(R * 0.15)) + 'px ' + FM;
    g.fillText(o.readout, cx, cy + R * 0.5);
    g.fillStyle = c.steel; g.font = '400 ' + Math.max(9, Math.round(R * 0.09)) + 'px ' + FM;
    g.fillText(o.unit, cx, cy + R * 0.64);
    // needle
    a = ang(o.value, o.min, o.max);
    g.save(); g.translate(cx, cy); g.rotate(a);
    g.beginPath(); g.moveTo(-R * 0.12, 0); g.lineTo(R * 0.8, 0);
    g.lineWidth = Math.max(2, R * 0.025); g.strokeStyle = o.needle || c.ink; g.lineCap = 'round'; g.stroke();
    g.restore();
    g.beginPath(); g.arc(cx, cy, R * 0.045, 0, Math.PI * 2); g.fillStyle = c.inset; g.fill(); g.lineWidth = 2; g.strokeStyle = c.ink; g.stroke();
  }

  var FMIN = 20, FMAX = 12000, LOGR = Math.log(FMAX / FMIN);
  var DB0 = -95, DB1 = -25;
  var buf = null;
  function xOf(f, w) { return Math.log(f / FMIN) / LOGR * w; }

  // o: { analyser, sampleRate, fireHz, idleText, fireLabel }
  function spectrum(canvas, o) {
    var c = colors(), f = fit(canvas), g = f.g, w = f.w, h = f.h, i;
    if (w < 10) return;
    g.clearRect(0, 0, w, h);
    g.font = '10px ' + FM; g.textAlign = 'left'; g.textBaseline = 'bottom';
    var marks = [50, 100, 200, 500, 1000, 2000, 5000, 10000];
    for (i = 0; i < marks.length; i++) {
      var x = Math.round(xOf(marks[i], w)) + 0.5;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.lineWidth = 1; g.strokeStyle = c.rule; g.stroke();
      g.fillStyle = c.steel; g.fillText(marks[i] >= 1000 ? (marks[i] / 1000) + ' k' : String(marks[i]), x + 3, h - 2);
    }
    var an = o.analyser;
    if (an) {
      if (!buf || buf.length !== an.frequencyBinCount) buf = new Float32Array(an.frequencyBinCount);
      an.getFloatFrequencyData(buf);
      var nyq = o.sampleRate / 2, binHz = nyq / buf.length;
      g.beginPath(); g.moveTo(0, h);
      for (var px = 0; px < w; px += 1) {
        var f0 = FMIN * Math.exp(px / w * LOGR), f1 = FMIN * Math.exp((px + 1) / w * LOGR);
        var b0 = Math.floor(f0 / binHz), b1 = Math.max(b0, Math.ceil(f1 / binHz) - 1), m = -200;
        if (b1 >= buf.length) b1 = buf.length - 1;
        for (var b = b0; b <= b1; b++) if (buf[b] > m) m = buf[b];
        var t = (m - DB0) / (DB1 - DB0); t = t < 0 ? 0 : t > 1 ? 1 : t;
        g.lineTo(px, h - 14 - t * (h - 20));
      }
      g.lineTo(w, h); g.closePath();
      g.fillStyle = 'rgba(255,143,38,0.22)'; g.fill();
      g.strokeStyle = c.exhaust; g.lineWidth = 1.25; g.stroke();
    } else {
      g.fillStyle = c.steel; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '13px ' + FL;
      g.fillText(o.idleText, w / 2, h / 2 - 8);
    }
    if (o.fireHz > FMIN && o.fireHz < FMAX) {
      var fx = Math.round(xOf(o.fireHz, w)) + 0.5;
      g.setLineDash([4, 3]); g.beginPath(); g.moveTo(fx, 0); g.lineTo(fx, h - 14); g.strokeStyle = c.ink; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      g.fillStyle = c.ink; g.textAlign = fx > w - 60 ? 'right' : 'left'; g.textBaseline = 'top'; g.font = '10px ' + FM;
      g.fillText((o.fireLabel || 'allumage') + ' ' + Math.round(o.fireHz) + ' Hz', fx + (fx > w - 60 ? -4 : 4), 3);
    }
  }

  return { dial: dial, spectrum: spectrum, colors: colors };
})();
