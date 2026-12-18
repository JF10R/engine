'use strict';
// Issue #9: every catalogue engine holds its catalogue idle, returns to it after a blip and survives a tip-in.
// Speed is judged on the mean over whole engine cycles (720 degrees of crank), never on instantaneous speed. Slow.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../tools/lib/bench.js');

const K = B.ES.K;
const TOL = 0.05;              // issue #9: "holds its sourced idle within 5 %"
const SETTLE = K.idleStartT;   // s: measure once the controller's after-start phase (sim.js, idleStartT) is over
const WINDOW = 2;              // s: >= 10 whole cycles at the lowest catalogue idle (650 rpm = 5.4 cycles/s)
const BLIP = 0.2;              // s of full pedal: a driver's blip (estimate)
const RETURN = 3;              // s after the blip: back within TOL (estimate of a production ECU, 2-3 s), judged over WINDOW
const TIP = 1;                 // s of full pedal from idle
const RISE = 1 + TOL;          // the last cycle of the tip-in above the idle band (on the brake a converter caps it at its stall speed)
const CREEP = 2.5;             // s in drive before the brake, as test/acceptance/catalogue.test.js
const DRIVE =['alfa-giulia-quadrifoglio-690t', 'chevrolet-corvette-c6-z06-ls7', 'koenigsegg-agera-rs'];   // issue #9, against the brake

// Crank-angle tracker: times at which each 720-degree cycle ends; running flag over every block.
function track(b) {
  const k = { sim: b.sim, th: b.sim._state().theta, ang: 0, t: 0, ends: [], stalled: false, bl: new Float32Array(B.BLOCK), br: new Float32Array(B.BLOCK) };
  const wrap = b.sim._state().isRotary ? 1080 : 720;   // the kernel's theta wraps once per chamber cycle: 1080° of shaft on a Wankel
  k.run = (seconds, c) => {
    if (c) k.sim.setControls(c);
    const n = Math.round(seconds * B.FS / B.BLOCK), dt = B.BLOCK / B.FS;
    for (let i = 0; i < n; i++) {
      k.sim.process(k.bl, k.br);
      const th = k.sim._state().theta; let d = th - k.th; if (d < 0) d += wrap; k.th = th;
      const a0 = k.ang; k.ang += d; k.t += dt;
      const c0 = Math.floor(a0 / 720), c1 = Math.floor(k.ang / 720);
      if (c1 > c0) k.ends.push(k.t - dt + (c1 * 720 - a0) / d * dt);
      if (!k.sim.telemetry().running) k.stalled = true;
    }
    return k.t;
  };
  return k;
}
// Mean speed over the whole cycles that start and end in [t0, t1]; per-cycle speeds in the same span.
function cycleMean(k, t0, t1) {
  const e = k.ends.filter(x => x >= t0 && x <= t1);
  return e.length < 2 ? NaN : (e.length - 1) * 120 / (e[e.length - 1] - e[0]);
}
function cycleSpeeds(k, t0, t1) {
  const out = [];
  for (let i = 1; i < k.ends.length; i++) if (k.ends[i - 1] >= t0 && k.ends[i] <= t1) out.push(120 / (k.ends[i] - k.ends[i - 1]));
  return out;
}

// One engine through hold, blip, tip-in. drive: creep CREEP s as the catalogue check does (puts the box in gear), then brake.
function idleRun(spec, drive) {
  const idle = spec.idle, k = track(B.open(spec, {}, { controls: drive ? { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } : {} }));
  const err = rpm => rpm / idle - 1;
  const t0 = drive ? k.run(CREEP) : 0;
  k.run(SETTLE + WINDOW, drive ? { brake: 1 } : undefined);   // the brake is a load step: settling restarts there
  const held = cycleMean(k, t0 + SETTLE, t0 + SETTLE + WINDOW), worstCycle = Math.max(...cycleSpeeds(k, t0 + SETTLE, t0 + SETTLE + WINDOW).map(x => Math.abs(err(x))));
  const stallA = k.stalled, tLoad = k.sim._state().tLoad;
  k.run(BLIP, { pedal: 1 });
  const rel = k.run(RETURN + WINDOW, { pedal: 0 });
  const back = cycleMean(k, rel - WINDOW, rel), stallB = k.stalled;
  const tip0 = k.run(0); k.run(TIP, { pedal: 1 });
  const tipCyc = cycleSpeeds(k, tip0, k.t);
  return { id: spec.id, idle, held: err(held), worstCycle, back: err(back), tipEnd: tipCyc[tipCyc.length - 1] / idle, tipMin: Math.min(...tipCyc) / idle,
    stallA, stallB, stallC: k.stalled && !stallB, tLoad };
}
const pct = x => `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)} %`;
function judge(r, bad) {
  if (r.stallA) bad.push(`${r.id}: stalled at idle`);
  else if (!(Math.abs(r.held) <= TOL)) bad.push(`${r.id}: idle ${pct(r.held)} over ${SETTLE}-${SETTLE + WINDOW} s`);
  if (r.stallB && !r.stallA) bad.push(`${r.id}: stalled after a blip`);
  else if (!r.stallA && !(Math.abs(r.back) <= TOL)) bad.push(`${r.id}: ${pct(r.back)} ${RETURN}-${RETURN + WINDOW} s after a blip`);
  if (r.stallC) bad.push(`${r.id}: stalled on tip-in`);
  else if (!r.stallB && !(r.tipEnd > RISE)) bad.push(`${r.id}: tip-in reached ${r.tipEnd.toFixed(2)} x idle`);
}
function report(rows, key, label, abs) {
  const s = rows.filter(r => isFinite(r[key])).sort((a, b) => abs ? Math.abs(b[key]) - Math.abs(a[key]) : a[key] - b[key]).slice(0, 5);
  return `worst ${label}: ` + s.map(r => `${r.id} ${abs ? pct(r[key]) : r[key].toFixed(2) + 'x'}`).join(', ');
}

test('idle: every catalogue engine holds its idle, returns after a blip and survives a tip-in (neutral)', { skip: B.CATALOG.length ? false : 'no catalogue' }, t => {
  const rows = [], bad = [];
  for (const e of B.CATALOG) {
    try { const r = idleRun(B.specById(e.id), false); rows.push(r); judge(r, bad); } catch (x) { bad.push(`${e.id}: ${x.message}`); }
  }
  t.diagnostic('\n' + rows.map(r => `${r.id.padEnd(36)} ${String(r.idle).padStart(5)}  held ${pct(r.held).padStart(8)}  worst cycle ${pct(r.worstCycle).padStart(8)}  after blip ${pct(r.back).padStart(8)}  tip-in ${r.tipEnd.toFixed(2)}x (min ${r.tipMin.toFixed(2)}x)`).join('\n'));
  t.diagnostic(report(rows, 'held', '(a) held', true));
  t.diagnostic(report(rows, 'worstCycle', '(a) single cycle', true));
  t.diagnostic(report(rows, 'back', '(b) after blip', true));
  t.diagnostic(report(rows, 'tipEnd', '(c) tip-in end', false));
  assert.deepStrictEqual(bad, []);
});

// Issue #9: the automatic box in drive, brake held from the start: the same three checks with the driveline load on.
test('idle: in drive against the brake (Giulia, C6 Z06, Agera RS)', { skip: B.ES.features && B.ES.features.drive ? false : 'kernel has no vehicle yet' }, t => {
  const rows = [], bad = [];
  for (const id of DRIVE) {
    const spec = B.specById(id);
    if (!spec.vehicle) { bad.push(`${id}: no vehicle`); continue; }
    try { const r = idleRun(spec, true); rows.push(r); judge(r, bad); } catch (x) { bad.push(`${id}: ${x.message}`); }
  }
  t.diagnostic('\n' + rows.map(r => `${r.id.padEnd(36)} ${String(r.idle).padStart(5)}  held ${pct(r.held).padStart(8)} (load ${r.tLoad.toFixed(0)} N.m)  worst cycle ${pct(r.worstCycle).padStart(8)}  after blip ${pct(r.back).padStart(8)}  tip-in ${r.tipEnd.toFixed(2)}x`).join('\n'));
  assert.deepStrictEqual(bad, []);
});
