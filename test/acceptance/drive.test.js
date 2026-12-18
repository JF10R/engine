'use strict';
// Stage 1b gates (docs/CONTRAT.md §7.8, docs/PHYSIQUE.md §16): the car, from standstill to top speed.
// Thresholds are provisional until the first kernel with `drive` is measured.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../tools/lib/bench.js');
const Q = require('../../tools/lib/quasistatic.js');
const { sweep } = require('../../tools/dyno.js');

const I4 = B.specById('test-i4'), V8 = B.specById('test-v8');
const DRIVE = { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0 };
const kernelDrives = !!B.configFor(I4).vehicle;
const opt = { skip: kernelDrives ? false : 'kernel has no drive mode yet (cfg.vehicle missing)' };

function car(spec, tune = {}, controls = {}) {
  const b = B.open(spec, tune, { controls: { ...DRIVE, ...controls } });
  b.run(2.5); // start and settle at idle
  let reset = 0;
  return {
    ...b,
    reset() { b.run(0.2, { pedal: 0, brake: 1, runReset: ++reset }); },
    // Runs until the predicate holds on a telemetry sample, or maxSeconds. Returns the whole trace.
    until(pred, maxSeconds, controls) {
      const trace = []; let c = controls;
      for (let t = 0; t < maxSeconds; t += 0.5) { const r = b.run(0.5, c); c = undefined; trace.push(...r.trace); if (r.trace.some(pred)) break; }
      return trace;
    }
  };
}
const last = tr => tr[tr.length - 1];

// Full-throttle standing start, then on to top speed (speed gain under 0.3 km/h in 5 s).
// Started as a published figure is: brake held and gas floored for 1 s, engine at its launch speed, the clock runs from the brake release.
function fullRun(spec, tune, { top = true } = {}) {
  const c = car(spec, tune); c.reset(); c.run(1, { pedal: 1, brake: 1 });
  let tr = c.until(t => t.run.t100_s > 0, 40, { brake: 0 });
  const t100 = last(tr).run.t100_s, trace = [...tr];
  let vmax = last(tr).speed_kmh;
  if (top) for (let i = 0; i < 36; i++) { tr = c.run(5).trace; trace.push(...tr); const v = last(tr).speed_kmh; if (v - vmax < 0.3) { vmax = Math.max(v, vmax); break; } vmax = v; }
  return { t100, vmax, trace, end: last(trace) };
}

test('8a. gearing: engine speed follows the driven wheels through the ratio', opt, () => {
  const d = Q.derive(I4), c = car(I4); c.reset();
  const tr = c.until(t => t.speed_kmh > 120, 40, { pedal: 1, brake: 0 });
  const locked = tr.filter(t => t.gear >= 2 && t.clutch > 0.99 && !t.shifting && Math.abs(t.slip) < 0.10);   // under load the tyre slips 4 to 5 %
  assert.ok(locked.length > 20, 'the run has locked, in-gear samples');
  for (const t of locked) { const n = Q.rpmAt(d, t.speed_kmh / 3.6, t.gear - 1) * (1 + t.slip); assert.ok(Math.abs(t.rpm / n - 1) < 0.03, `gear ${t.gear}: ${t.rpm.toFixed(0)} rpm at ${t.speed_kmh.toFixed(1)} km/h, ratio gives ${n.toFixed(0)}`); }
  assert.ok(new Set(tr.map(t => t.gear)).size >= 3, 'several gears used');
});

test('8b. standstill and launch: no creep on a manual, creep on an automatic, never a stall', opt, () => {
  const m = car(I4); m.reset();
  let tr = m.run(3, { brake: 0, pedal: 0 }).trace;
  assert.ok(last(tr).speed_kmh < 1 && Math.abs(B.mean(tr, 'rpm') / I4.idle - 1) < 0.15, 'manual: stands still at idle');
  tr = m.until(t => t.speed_kmh > 60, 20, { pedal: 1 });
  assert.ok(Math.min(...tr.map(t => t.rpm)) > 0.6 * I4.idle && tr.every(t => t.running), 'manual: full-throttle launch without stalling');
  const a = car(V8); a.reset();
  tr = a.run(5, { brake: 0, pedal: 0 }).trace;
  assert.ok(last(tr).speed_kmh > 2 && last(tr).speed_kmh < 20, `automatic creeps: ${last(tr).speed_kmh.toFixed(1)} km/h`);
  tr = a.run(3, { brake: 1 }).trace;
  assert.ok(last(tr).speed_kmh < 0.5 && last(tr).running, 'automatic: held by the brake, engine alive');
});

test('8c. traction: thrust never beats the tyres, traction control tames a powerful rear-drive car', opt, () => {
  const d = Q.derive(V8), cap = d.Fmax / (d.m * 9.81);
  const on = fullRun(V8, {}, { top: false });
  assert.ok(Math.max(...on.trace.map(t => t.accel_g)) < cap * 1.08, `peak ${Math.max(...on.trace.map(t => t.accel_g)).toFixed(2)} g, tyres allow ${cap.toFixed(2)} g`);
  assert.ok(on.trace.some(t => t.tcsActive), 'traction control acts at launch');
  const c = car(V8, {}, { tcs: false }); c.reset();
  const off = c.until(t => t.speed_kmh > 60, 15, { pedal: 1, brake: 0 });
  assert.ok(Math.max(...off.map(t => t.slip)) > 0.25, 'without it the wheels spin');
  const grip = fullRun(V8, { vehicle: { grip: 'street' } }, { top: false });
  assert.ok(grip.t100 > on.t100 * 1.08, `less grip, slower start: ${grip.t100.toFixed(2)} s vs ${on.t100.toFixed(2)} s`);
});

test('8d. shifts: each upshift drops the revs by the ratio step and pauses the thrust', opt, () => {
  const d = Q.derive(I4), tr = fullRun(I4, {}, { top: false }).trace;
  let ups = 0;
  for (let i = 1; i < tr.length; i++) if (tr[i].gear === tr[i - 1].gear + 1 && tr[i - 1].gear >= 1) {
    const before = tr[Math.max(0, i - 3)].rpm, after = tr.slice(i, i + 80).find(t => !t.shifting && t.clutch > 0.99);
    if (!after) continue;
    const step = d.ratios[tr[i].gear - 1] / d.ratios[tr[i].gear - 2];
    assert.ok(Math.abs(after.rpm / (before * step) - 1) < 0.10, `shift to ${tr[i].gear}: ${before.toFixed(0)} → ${after.rpm.toFixed(0)} rpm, step ${step.toFixed(2)}`);
    ups++;
  }
  assert.ok(ups >= 1, 'at least one upshift before 100 km/h');
  const gap = tr.filter(t => t.shifting);
  assert.ok(gap.length > 0 && B.mean(gap, 'accel_g') < 0.5 * B.mean(tr.filter(t => !t.shifting && t.gear === 2), 'accel_g'), 'manual gearbox: thrust drops during the shift');
});

// The user's first drive on the placeholder: "the car does not seem to downshift".
for (const spec of [I4, V8]) {
  test(`8d2. automatic mode downshifts when slowing and kicks down on full throttle: ${spec.id}`, opt, () => {
    const c = car(spec); c.reset();
    c.until(t => t.speed_kmh > 110, 40, { pedal: 1, brake: 0 });
    let tr = c.until(t => t.gear >= 4, 15, { pedal: 0.15 });
    const cruise = last(tr);
    assert.ok(cruise.gear >= 4, `light throttle near 110 km/h: gear ${cruise.gear}`);
    tr = c.run(1.5, { pedal: 1 }).trace;
    assert.ok(last(tr).gear < cruise.gear && Math.max(...tr.map(t => t.rpm)) > cruise.rpm * 1.25, `kick-down: gear ${cruise.gear} → ${last(tr).gear}, ${cruise.rpm.toFixed(0)} → ${Math.max(...tr.map(t => t.rpm)).toFixed(0)} rpm`);
    tr = c.until(t => t.speed_kmh < 15, 20, { pedal: 0, brake: 0.5 });
    const gears = tr.map(t => t.gear).filter(g => g > 0);
    assert.ok(Math.min(...gears) <= 2 && tr.every(t => t.running && t.rpm > 0.6 * spec.idle), `slowing to 15 km/h: lowest gear ${Math.min(...gears)}, engine never lugged or stalled`);
    assert.ok(gears.every((g, i) => i === 0 || g <= gears[i - 1]), 'no upshift while braking');
  });
}

for (const spec of [I4, V8]) {
  test(`8e. the kernel agrees with a quasi-static run of its own torque curve: ${spec.id}`, opt, t => {
    const curve = sweep(spec, {}, 500), q = Q.launch(spec, curve), qTop = Q.topSpeed(spec, curve), k = fullRun(spec, {});
    t.diagnostic(`${spec.id}: 0-100 ${k.t100.toFixed(2)} s (quasi-static ${q.t100.toFixed(2)}), top ${k.vmax.toFixed(0)} km/h (quasi-static ${qTop.toFixed(0)})`);
    assert.ok(Math.abs(k.t100 / q.t100 - 1) < 0.10, '0-100 km/h within 10 %');
    assert.ok(Math.abs(k.vmax / qTop - 1) < 0.03, 'top speed within 3 %');
    if (spec.vehicle.limiter_kmh) assert.ok(k.end.speedLimited, 'governor reported');
  });
}

// Published figures, naturally aspirated cars only until forced induction exists.
// A figure the vehicle file lists as `estimated` gets twice the tolerance. The car must move in every case.
for (const id of ['mercedes-c63-amg-edition-507', 'ferrari-458-italia-f136fb', 'bmw-m3-e46-s54', 'toyota-camry-a25a']) {
  const has = B.CATALOG.some(e => e.id === id) && B.VEHICLES[id] && B.VEHICLES[id].rated;
  test(`8f. published figures: ${id}`, { skip: !kernelDrives ? opt.skip : has ? false : 'no vehicle data yet' }, t => {
    const spec = B.specById(id), r = spec.vehicle.rated, k = fullRun(spec, {});
    const confirmed = f => !spec.vehicle.estimated.some(x => x === 'rated' || x === `rated.${f}`);
    t.diagnostic(`${id}: 0-100 ${k.t100.toFixed(2)} s (published ${r.zeroTo100_s}${confirmed('zeroTo100_s') ? '' : ', unconfirmed'}), top ${k.vmax.toFixed(0)} km/h (published ${r.topSpeed_kmh}${confirmed('topSpeed_kmh') ? '' : ', unconfirmed'})`);
    assert.ok(k.t100 > 0 && k.trace.every(x => x.running), 'the car reaches 100 km/h and the engine never stops');
    assert.ok(Math.abs(k.t100 / r.zeroTo100_s - 1) < (confirmed('zeroTo100_s') ? 0.15 : 0.30), '0-100 km/h within 15 % (30 % for an estimated figure)');
    assert.ok(Math.abs(k.vmax / r.topSpeed_kmh - 1) < (confirmed('topSpeed_kmh') ? 0.07 : 0.14), 'top speed within 7 % (14 % for an estimated figure)');
  });
}

test('8g. governor, brakes and engine braking', opt, () => {
  const slow = { ...I4, id: 'test-i4-governed', vehicle: { ...I4.vehicle, limiter_kmh: 120 } };
  const g = fullRun(slow, {});
  assert.ok(Math.abs(g.vmax - 120) < 3 && g.end.speedLimited, `governed at 120 km/h: ${g.vmax.toFixed(1)}`);
  const free = fullRun(slow, { vehicle: { limiter: false } });
  assert.ok(free.vmax > 150, `governor removed by the tune: ${free.vmax.toFixed(0)} km/h`);
  const c = car(I4); c.reset(); c.until(t => t.speed_kmh > 100, 40, { pedal: 1, brake: 0 });
  const coast = c.run(1.5, { pedal: 0 }).trace.slice(40);
  assert.ok(B.mean(coast, 'accel_g') < -0.02 && B.mean(coast, 'accel_g') > -0.3, `lift-off slows the car gently: ${B.mean(coast, 'accel_g').toFixed(3)} g`);
  const stop = c.until(t => t.speed_kmh < 0.5, 12, { brake: 1 });
  assert.ok(Math.min(...stop.map(t => t.accel_g)) < -0.8 && last(stop).speed_kmh < 0.5 && stop.every(t => t.speed_kmh >= 0 && t.running), 'full braking: about 1 g, stops, never reverses, engine alive');
});

test('8h. vehicle tune and manual gearbox', opt, () => {
  const base = fullRun(I4, {}, { top: false }), heavy = fullRun(I4, { vehicle: { mass_kg: 1700 } }, { top: false });
  assert.ok(heavy.t100 > base.t100 * 1.10, `+400 kg: ${heavy.t100.toFixed(2)} s vs ${base.t100.toFixed(2)} s`);   // less than the mass ratio: the grip-limited start does not depend on mass
  const c = car(I4, {}, { shiftMode: 'manual', gearReq: 1 }); c.reset();
  let tr = c.until(t => t.limiter, 15, { pedal: 1, brake: 0, gearReq: 1 });
  assert.ok(tr.every(t => t.gear <= 1) && tr.some(t => t.limiter), 'manual: stays in first, up to the limiter');   // the limiter flutters: any sample counts
  tr = c.run(1.5, { gearReq: 3 }).trace;
  assert.strictEqual(last(tr).gear, 3, 'manual: the requested gear is engaged');
  const v = last(tr).speed_kmh; c.until(t => t.speed_kmh > v + 40, 30);
  tr = c.run(1, { gearReq: 1 }).trace;
  assert.notStrictEqual(last(tr).gear, 1, 'a downshift that would over-rev is refused');
});

test('8i. reconfigure in mid-pull keeps speed, gear and timers; reset stops the car', opt, () => {
  const c = car(I4); c.reset();
  const tr = c.until(t => t.speed_kmh > 60, 20, { pedal: 1, brake: 0 }), before = last(tr);
  c.reconfigure({ exhaust: { variant: 'straight' } });
  const after = c.run(0.05).trace[0];
  assert.ok(Math.abs(after.speed_kmh - before.speed_kmh) < 2 && after.gear === before.gear && after.run.t_s >= before.run.t_s, 'state kept across the exhaust swap');
  c.reset();
  const z = last(c.run(0.5).trace);
  assert.ok(z.speed_kmh < 0.5 && z.run.t100_s === 0 && z.run.t_s === 0, 'reset: standstill, timers at zero');
});

test('8j. stability: random driving inputs stay finite and bounded', opt, () => {
  let s = 7; const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  for (const spec of [I4, V8]) {
    const c = car(spec);
    for (let i = 0; i < 40; i++) {
      const out = c.run(0.4, { pedal: r() < 0.3 ? 0 : r(), brake: r() < 0.7 ? 0 : r(), tcs: r() < 0.5, shiftMode: r() < 0.5 ? 'auto' : 'manual', gearReq: Math.floor(r() * 8), ...(r() < 0.1 ? { runReset: 1000 + i } : {}) });
      for (const ch of [out.L, out.R]) for (let k = 0; k < ch.length; k++) if (!(Math.abs(ch[k]) <= 1)) assert.fail(`${spec.id}: sample ${ch[k]} at step ${i}`);
      for (const t of out.trace) assert.ok(Number.isFinite(t.rpm) && Number.isFinite(t.speed_kmh) && t.speed_kmh >= 0 && t.rpm < spec.redline * 1.15, `${spec.id}: telemetry at step ${i}`);
    }
  }
});

// Twins of the V8 car for the shift, clock and launch gates (docs/CONTRAT.md §4, docs/PHYSIQUE.md §16).
const V8DCT = { ...V8, id: 'test-v8-dct', vehicle: { ...V8.vehicle, gearbox: { ...V8.vehicle.gearbox, type: 'dct' } } };
const V8LC = { ...V8DCT, id: 'test-v8-lc', vehicle: { ...V8DCT.vehicle, launchControl: { rpm: 3500 } } };
const DT = 4 * B.BLOCK / B.FS;   // spacing of the telemetry trace
function checks() { const bad = []; return { ok(cond, msg) { if (!cond) bad.push(msg); }, done() { assert.ok(bad.length === 0, `${bad.length} check(s) failed:\n  - ${bad.join('\n  - ')}`); } }; }

test('8k. lift-off: every gearbox holds its gear and the engine brakes', opt, () => {
  const ck = checks();
  for (const spec of [V8, V8DCT, I4]) {
    const c = car(spec); c.reset();
    const before = last(c.until(t => t.gear >= 3 && !t.shifting && t.rpm > 0.7 * spec.redline, 40, { pedal: 1, brake: 0 }));
    const coast = c.run(3, { pedal: 0 }).trace;
    ck.ok(coast.every(t => t.gear === before.gear), `${spec.id}: gear ${before.gear} at ${before.rpm.toFixed(0)} rpm, after lift-off the box went through ${[...new Set(coast.map(t => t.gear))].join(', ')}`);
    ck.ok(coast.every((t, i) => !i || t.rpm < coast[i - 1].rpm * 1.02), `${spec.id}: engine speed jumps after lift-off`);
    ck.ok(B.mean(coast.slice(30), 'accel_g') < -0.03, `${spec.id}: engine braking ${B.mean(coast.slice(30), 'accel_g').toFixed(3)} g`);
  }
  ck.done();
});

test('8l. downshifts: engine speed is matched and the car is never thrown forward', opt, () => {
  const ck = checks();
  for (const [spec, brake] of [[V8, 0], [V8, 0.5], [V8DCT, 0], [V8DCT, 0.5]]) {
    const d = Q.derive(spec), c = car(spec); c.reset();
    c.until(t => t.speed_kmh > 110, 40, { pedal: 1, brake: 0 });
    const tr = c.until(t => t.speed_kmh < 6, 90, { pedal: 0, brake });
    let shifts = 0;
    for (let i = 3; i < tr.length - 1; i++) {
      if (!(tr[i].gear < tr[i - 1].gear) || tr[i].gear < 1) continue;
      shifts++;
      const tag = `${spec.id}, brake ${brake}: ${tr[i - 1].gear} -> ${tr[i].gear} at ${tr[i].speed_kmh.toFixed(0)} km/h`, base = B.mean(tr.slice(i - 3, i), 'accel_g');
      let j = i + 1; while (j < tr.length - 1 && (tr[j].shifting || j < i + 40)) j++;   // the shift and the 0.4 s that follow
      const peak = Math.max(...tr.slice(i, j).map(t => t.accel_g));
      // under braking a lower gear reflects more engine inertia, so the same brake force slows the car less for good: a step is allowed, a transient above it is not
      const settled = brake > 0 ? Math.max(base, B.mean(tr.slice(j - 14, j), 'accel_g')) : base;
      ck.ok(peak < settled + 0.08, `${tag}: acceleration ${base.toFixed(2)} -> ${peak.toFixed(2)} g${settled > base ? ` (settles at ${settled.toFixed(2)} g)` : ''}`);
      ck.ok(settled < base + 0.15, `${tag}: deceleration eases by ${(settled - base).toFixed(2)} g after the shift, more than engine inertia explains`);
      const k = tr.slice(i, j).find(t => !t.shifting && t.clutch > 0.9);   // a converter that stays open has no lock-up speed to match
      if (k) { const n = Q.rpmAt(d, k.speed_kmh / 3.6, k.gear - 1); ck.ok(Math.abs(k.rpm / n - 1) < 0.08, `${tag}: ${k.rpm.toFixed(0)} rpm when the clutch closes, the gear gives ${n.toFixed(0)}`); }
    }
    ck.ok(shifts >= 2, `${spec.id}, brake ${brake}: ${shifts} downshift(s) from 110 km/h to walking pace`);
    ck.ok(tr.every(t => t.running), `${spec.id}, brake ${brake}: engine stopped on the way down`);
  }
  ck.done();
});

test('8m. the clock starts when the driver floors it, and gives the drag-strip marks', opt, () => {
  const ck = checks(), c = car(V8); c.reset();
  c.run(3);                                                   // three seconds at rest after the reset must not count
  const rest = last(c.run(0.5, { brake: 1 }).trace).run;
  ck.ok(rest.armed === true && rest.t_s === 0, `at rest: armed ${rest.armed}, clock ${rest.t_s} s`);
  const tr = c.until(t => t.run.t14mile_s > 0, 40, { pedal: 1, brake: 0 }), r = last(tr).run;
  const at = pred => { const i = tr.findIndex(pred); return i < 0 ? NaN : (i + 1) * DT; };
  ck.ok(Math.abs(r.t100_s - at(t => t.speed_kmh >= 100)) < 0.06, `0-100 km/h: clock ${r.t100_s} s, ${at(t => t.speed_kmh >= 100).toFixed(2)} s after the pedal`);
  ck.ok(Math.abs(r.t60mph_s - at(t => t.speed_kmh >= 96.56)) < 0.06 && r.t60mph_s < r.t100_s, `0-60 mph: ${r.t60mph_s} s`);
  ck.ok(r.rolling_kmh < 1, `standing start reported as rolling at ${r.rolling_kmh} km/h`);
  for (const [name, m] of [['18mile', 201.168], ['14mile', 402.336]]) {
    const x = tr.find(t => t.run.t_s >= r[`t${name}_s`]);
    ck.ok(x && Math.abs(x.distance_m - m) < 2 && Math.abs(x.speed_kmh - r[`v${name}_kmh`]) < 2, `${name}: ${r[`t${name}_s`]} s at ${r[`v${name}_kmh`]} km/h, trace has ${x && x.distance_m.toFixed(1)} m at ${x && x.speed_kmh.toFixed(1)} km/h`);
  }
  ck.ok(r.t18mile_s < r.t14mile_s && r.v18mile_kmh < r.v14mile_kmh && r.t12mile_s === 0, 'marks in order, half mile not reached yet');
  // second start without a reset: stop on the brake, results stay until the next start, then a fresh clock
  c.until(t => t.speed_kmh < 0.3, 40, { pedal: 0, brake: 1 });
  const kept = last(c.run(1).trace).run;
  ck.ok(kept.armed === true && kept.t100_s === r.t100_s, `stopped: armed ${kept.armed}, previous 0-100 kept (${kept.t100_s} s)`);
  const early = last(c.run(0.3, { pedal: 1, brake: 0 }).trace).run;
  ck.ok(early.t100_s === 0 && early.t_s > 0.2 && early.t_s < 0.4, `0.3 s into the second start: clock ${early.t_s} s, 0-100 ${early.t100_s} s`);
  const again = last(c.until(t => t.run.t100_s > 0, 40)).run.t100_s;
  ck.ok(Math.abs(again / r.t100_s - 1) < 0.10, `second start ${again} s, first ${r.t100_s} s`);
  // rolling start: an automatic creeps with no pedal and stays armed
  c.reset(); const creep = last(c.run(2.5, { pedal: 0, brake: 0 }).trace);
  ck.ok(creep.run.armed === true && creep.speed_kmh > 1 && creep.run.t_s === 0, `creeping at ${creep.speed_kmh.toFixed(1)} km/h: armed ${creep.run.armed}, clock ${creep.run.t_s} s`);
  const roll = last(c.run(0.5, { pedal: 1 }).trace).run;
  ck.ok(roll.rolling_kmh > 1 && roll.rolling_kmh < 10 && roll.t_s > 0.4, `rolling start reported at ${roll.rolling_kmh} km/h`);
  ck.done();
});

// A clutch holds the launch rpm. A converter is launched on the brake: it holds its stall speed, which may lie below the launch rpm.
const V8ALC = { ...V8, id: 'test-v8-auto-lc', vehicle: { ...V8.vehicle, launchControl: { rpm: 3500 } } };
test('8n. launch control holds the engine steady and leaves at least as hard', opt, () => {
  const ck = checks();
  for (const [spec, base] of [[V8LC, V8DCT], [V8ALC, V8]]) {
    const auto = spec.vehicle.gearbox.type === 'auto', plain = fullRun(base, {}, { top: false }).t100;
    const c = car(spec, {}, { launch: true }); c.reset();
    const hold = c.run(2.5, { pedal: 1, brake: 1 }).trace.slice(90), rpm = hold.map(t => t.rpm), lo = Math.min(...rpm), hi = Math.max(...rpm);
    ck.ok(hold.every(t => t.speed_kmh < 0.5 && t.running), `${spec.id} held: the car stays put and the engine runs`);
    ck.ok(hold.every(t => t.launchActive === true), `${spec.id} held: launchActive`);
    if (auto) ck.ok(hi < 3500 * 1.08 && lo > 1.5 * spec.idle && hi - lo < 0.12 * hi, `${spec.id} held between ${lo.toFixed(0)} and ${hi.toFixed(0)} rpm (loaded converter: above ${1.5 * spec.idle}, at most ${3500 * 1.08}, steady within 12 %)`);
    else ck.ok(lo > 3500 * 0.88 && hi < 3500 * 1.12, `${spec.id} held between ${lo.toFixed(0)} and ${hi.toFixed(0)} rpm for a 3500 rpm launch`);
    const t = last(c.until(x => x.run.t100_s > 0, 20, { brake: 0 })).run.t100_s;
    ck.ok(t > 0 && t < plain * 1.02, `${spec.id} 0-100 km/h: ${t} s with launch control, ${plain.toFixed(2)} s without`);
  }
  const n = car(V8DCT, {}, { launch: true }); n.reset();
  ck.ok(n.run(1.5, { pedal: 1, brake: 1 }).trace.every(x => !x.launchActive), 'a car without launch control ignores the switch');
  ck.done();
});

// The user, 2026-12-16: « chaque fois qu'on shift, Passage, antipatinage, etc. font des petits bruits inutiles ».
// Baseline that day (snap4): the traction control swings the throttle 0 <-> 1 about 6 times a second and trips the decel fuel cut
// (level +/- 13 to 16 dB around its median), an upshift in a traction-limited gear slams the throttle shut (slip 0.10 -> 0.31),
// and the gas comes back as a step after a manual shift (burst of 11 to 12 dB on the V8).
const V8MAN = { ...V8, id: 'test-v8-manual', vehicle: { ...V8.vehicle, gearbox: { ...V8.vehicle.gearbox, type: 'manual' } } };
const V8GOV = { ...V8, id: 'test-v8-governed', vehicle: { ...V8.vehicle, limiter_kmh: 110 } };
// Full-throttle run with the sound: the telemetry rows and the level of each row (about 11 ms), in dBFS.
function listen(spec, seconds, controls = {}, hold = 0) {
  const c = car(spec, {}, { mic: 'rear', ...controls }), tr = [], lev = []; c.reset();
  if (hold) c.run(hold, { pedal: 1, brake: 1 });   // gas floored on the brake, the recording starts at the release
  for (let t = 0, ctl = { pedal: 1, brake: 0 }; t < seconds; t += 0.5, ctl = undefined) {
    const r = c.run(0.5, ctl), per = r.L.length / r.trace.length;
    r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
    tr.push(...r.trace);
  }
  return { tr, lev };
}
const rows = s => Math.round(s / DT), avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
// Largest gap between a row's level and the median of the 140 ms around it: a chopped sound scores high, a steady or gliding one low.
function chop(lev) { let d = 0; for (let i = 6; i < lev.length - 6; i++) { const w = lev.slice(i - 6, i + 7).sort((x, y) => x - y); d = Math.max(d, Math.abs(lev[i] - w[6])); } return d; }
// Number of direction changes of a signal, counting only swings larger than `min`.
function swings(a, min) { let k = 0, dir = 0, ext = a[0]; for (const x of a) { if (dir >= 0 && x < ext - min) { dir = -1; k++; ext = x; } else if (dir <= 0 && x > ext + min) { dir = 1; k++; ext = x; } else if (dir >= 0 ? x > ext : x < ext) ext = x; } return k; }

test('8o. traction control, shifts and the speed governor leave no chop in the sound', opt, () => {
  const ck = checks(), floors = {};
  for (const [spec, seconds] of [[V8, 9], [V8DCT, 9], [V8MAN, 9], [I4, 10]]) {
    const { tr, lev } = listen(spec, seconds), type = spec.vehicle.gearbox.type, ups = [];
    tr.forEach((t, i) => { if (i && t.shifting && !tr[i - 1].shifting && t.gear > tr[i - 1].gear) ups.push(i); });
    ck.ok(ups.length >= 2, `${spec.id}: ${ups.length} upshift(s) in ${seconds} s`);
    // the car's own electronics never look like the driver lifting off (decel fuel cut, idle air)
    const trip = tr.filter(t => t.pedal >= 0.9 && (t.tcsActive || t.speedLimited) && t.fuelCut && !t.limiter && !t.shifting).length;
    ck.ok(trip === 0, `${spec.id}: ${trip} row(s) of fuel cut under traction control with the pedal down`);
    // launch, up to the first shift: a regulator, not a switch
    const la = tr.slice(rows(0.1), ups[0] || rows(3)), ll = lev.slice(rows(0.1), ups[0] || rows(3));
    const sw = swings(la.map(t => t.throttle), 0.15); let fall = 0;
    for (let i = 0; i < la.length; i++) for (let j = i + 1; j < Math.min(la.length, i + rows(0.15)); j++) fall = Math.max(fall, 1 - la[j].rpm / la[i].rpm);
    ck.ok(sw <= 4, `${spec.id} launch: throttle changes direction ${sw} times in ${(la.length * DT).toFixed(1)} s (swings over 0.15)`);
    ck.ok(fall <= 0.15, `${spec.id} launch: engine speed falls ${(fall * 100).toFixed(0)} % within 0.15 s`);
    // the engine's own level wanders as it sweeps first gear (test-v8: 6.7 to 7.3 dB with the pedal pinned): the electronics must add nothing to it
    const free = listen(spec, 4, { tcs: false }), fu = free.tr.findIndex((t, i) => i && t.shifting && !free.tr[i - 1].shifting && t.gear > free.tr[i - 1].gear);
    const floor = floors[spec.id] = chop(free.lev.slice(rows(0.1), fu > 0 ? fu : rows(3)));
    ck.ok(chop(ll) <= Math.max(6, floor + 1.5), `${spec.id} launch: level strays ${chop(ll).toFixed(1)} dB from its 140 ms median (${floor.toFixed(1)} dB with traction control off)`);
    for (const i of ups) {
      let j = i; while (tr[j] && tr[j].shifting) j++;
      if (j + rows(0.6) >= tr.length) continue;
      const w = tr.slice(i, j + rows(0.3)), wl = lev.slice(i, j + rows(0.3)), b = tr[i - 1], tag = `${spec.id} ${b.gear} -> ${tr[i].gear} at ${tr[i].speed_kmh.toFixed(0)} km/h`;
      const burst = Math.max(...wl) - Math.max(avg(lev.slice(i - rows(0.1), i)), avg(lev.slice(j + rows(0.4), j + rows(0.6))));
      ck.ok(burst <= 4, `${tag}: the sound comes back ${burst.toFixed(1)} dB above the level before and after`);
      if (type === 'manual') continue;   // a manual shift is a real lift: the dip stays, only the burst goes
      const slip = Math.max(...w.map(t => t.slip)), thr = Math.min(...w.map(t => t.throttle));
      ck.ok(slip <= b.slip + 0.08, `${tag}: tyre slip ${b.slip.toFixed(2)} -> ${slip.toFixed(2)} during the handover`);
      ck.ok(thr >= 0.5 * b.throttle, `${tag}: throttle ${b.throttle.toFixed(2)} -> ${thr.toFixed(2)} (the torque cut of an automatic or dual-clutch shift is on the ignition)`);
      if (type === 'auto') ck.ok(!w.some(t => t.fuelCut), `${tag}: fuel cut during an automatic shift`);
    }
  }
  // the same rules from a brake-held start (gas floored on the brake for 1 s, then released), with and without launch control
  for (const [spec, base, controls] of [[V8, V8, {}], [V8ALC, V8, { launch: true }], [V8LC, V8DCT, { launch: true }]]) {
    const { tr, lev } = listen(spec, 3, controls, 1), up = tr.findIndex((t, i) => i && t.shifting && !tr[i - 1].shifting), end = up > 0 ? up : rows(2.5);
    const la = tr.slice(0, end), sw = swings(la.map(t => t.throttle), 0.15), c = chop(lev.slice(rows(0.1), end)), tag = `${spec.id} off the brake`; let fall = 0;
    for (let i = 0; i < la.length; i++) for (let j = i + 1; j < Math.min(la.length, i + rows(0.15)); j++) fall = Math.max(fall, 1 - la[j].rpm / la[i].rpm);
    ck.ok(!la.some(t => t.fuelCut && !t.limiter), `${tag}: fuel cut with the pedal down`);
    ck.ok(sw <= 4, `${tag}: throttle changes direction ${sw} times in ${(la.length * DT).toFixed(1)} s (swings over 0.15)`);
    ck.ok(fall <= 0.15, `${tag}: engine speed falls ${(fall * 100).toFixed(0)} % within 0.15 s`);
    ck.ok(c <= Math.max(6, floors[base.id] + 1.5), `${tag}: level strays ${c.toFixed(1)} dB from its 140 ms median (${floors[base.id].toFixed(1)} dB from rest with traction control off)`);
  }
  // governed top speed: held, not hunted
  const { tr, lev } = listen(V8GOV, 8), on = tr.findIndex(t => t.speedLimited), g = tr.slice(on + rows(1.5)), thr = g.map(t => t.throttle), v = g.map(t => t.speed_kmh);
  ck.ok(on > 0 && g.length > rows(1.5), `governor reached (row ${on} of ${tr.length})`);
  ck.ok(Math.min(...v) > 108 && Math.max(...v) < 112, `governed at 110 km/h: ${Math.min(...v).toFixed(1)} to ${Math.max(...v).toFixed(1)} km/h`);
  ck.ok(Math.max(...thr) - Math.min(...thr) <= 0.1 && !g.some(t => t.fuelCut), `governed: throttle ${Math.min(...thr).toFixed(2)} to ${Math.max(...thr).toFixed(2)}, fuel cut ${g.some(t => t.fuelCut)}`);
  ck.ok(chop(lev.slice(on + rows(1.5))) <= 5, `governed: level strays ${chop(lev.slice(on + rows(1.5))).toFixed(1)} dB from its 140 ms median`);
  ck.ok(!tr.some(t => t.pedal >= 0.9 && t.speedLimited && t.fuelCut && !t.limiter && !t.shifting), 'governor: fuel cut with the pedal down');
  ck.done();
});

// The user, 2026-12-16: « les changements de vitesse sur les motos font des gros bruits étranges ». Baseline that day (ef614d7):
// the cut is 6.0 to 6.7 dB louder than the pull, braking downshifts stray 6.4 to 7.6 dB, overrun exhaust is 12.5 dB over full throttle.
const BIKES = [
  B.specById('kawasaki-ninja-h2'),        // supercharged, 14 000 rpm, quickshifter
  B.specById('yamaha-yzf-r1-crossplane')  // naturally aspirated superbike, 13 750 rpm, quickshifter
];
test('8p. a quickshift bike: the cut is never louder than the pull, downshifts leave no hole, overrun stays under full throttle', opt, () => {
  const ck = checks(), dB = x => 20 * Math.log10(Math.max(x, 1e-9));
  for (const spec of BIKES) {
    const c = car(spec, {}, { mic: 'rear' }), tr = [], lev = []; c.reset();
    const go = (seconds, ctl) => { for (let t = 0; t < seconds; t += 0.5, ctl = undefined) { const r = c.run(0.5, ctl), per = r.L.length / r.trace.length;
      r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
      tr.push(...r.trace); } };
    go(9, { pedal: 1, brake: 0 }); go(1.5, { pedal: 0 }); go(6, { brake: 0.6 });   // pull through the gears, lift, brake
    const shifts = []; tr.forEach((t, i) => { if (i && t.shifting && !tr[i - 1].shifting) { let j = i; while (tr[j] && tr[j].shifting) j++; if (j + rows(0.6) < tr.length) shifts.push([i, j]); } });
    const ups = shifts.filter(([i, j]) => tr[j].gear > tr[i - 1].gear), downs = shifts.filter(([i, j]) => tr[j].gear < tr[i - 1].gear);
    ck.ok(ups.length >= 2 && downs.length >= 2, `${spec.id}: ${ups.length} upshift(s) at full throttle, ${downs.length} downshift(s) on the brake`);
    for (const [i, j] of ups) {
      const tag = `${spec.id} ${tr[i - 1].gear} -> ${tr[j].gear} at ${tr[i].speed_kmh.toFixed(0)} km/h`, pull = avg(lev.slice(i - rows(0.1), i));
      // an ignition cut removes energy: whatever the line, the cut cannot sound louder than the pull it interrupts
      ck.ok(Math.max(...lev.slice(i, j)) - pull <= 1.5, `${tag}: the cut is ${(Math.max(...lev.slice(i, j)) - pull).toFixed(1)} dB louder than the pull before it (${((j - i) * DT * 1000).toFixed(0)} ms)`);
      const burst = Math.max(...lev.slice(j, j + rows(0.3))) - Math.max(pull, avg(lev.slice(j + rows(0.4), j + rows(0.6))));
      ck.ok(burst <= 4, `${tag}: the sound comes back ${burst.toFixed(1)} dB above the level before and after`);
    }
    for (const [i, j] of downs) {
      const hole = chop(lev.slice(i - 6, j + rows(0.2) + 6));
      ck.ok(hole <= 5, `${spec.id} ${tr[i - 1].gear} -> ${tr[j].gear} on the brake: level strays ${hole.toFixed(1)} dB from its 140 ms median`);
    }
    // overrun with the fuel cut moves a fraction of the air of full throttle (closed throttle, a third of the speed): its exhaust is well under
    const wot = avg(tr.slice(ups[0][0] - rows(0.1), ups[0][0]).map(t => t.stemRms.exhaust));
    const coast = tr.filter(t => t.pedal < 0.02 && t.fuelCut && !t.shifting && t.clutch >= 0.99), loud = coast.reduce((a, t) => t.stemRms.exhaust > a.stemRms.exhaust ? t : a, coast[0]);
    ck.ok(coast.length > rows(1), `${spec.id}: ${coast.length} row(s) of fuel-cut overrun in gear`);
    if (loud) ck.ok(dB(loud.stemRms.exhaust / wot) <= -6, `${spec.id} overrun at ${Math.round(loud.rpm)} rpm: exhaust ${dB(loud.stemRms.exhaust / wot).toFixed(1)} dB against full throttle at ${Math.round(tr[ups[0][0] - 1].rpm)} rpm (at least 6 dB under)`);
  }
  ck.done();
});

// #22: the full cut of the rev limiter banged about 12 times a second on a car at its redline in top gear (GT-R, 307 km/h).
test('8q. at its redline in top gear the throttle holds the engine: no fuel cut, a steady speed and level', opt, () => {
  const ck = checks();
  for (const [id, sec] of [
    ['nissan-gtr-r35', 40],
    ['ferrari-458-italia-f136fb', 42],
    ['ducati-panigale-1199-superquadro', 34],
    ['porsche-911-gt3-r-992', 32],
    ['oreca-07-gk428', 32]
  ]) {
    const spec = B.specById(id), run = listen(spec, sec), tr = run.tr.slice(-rows(4)), lev = run.lev.slice(-rows(4)), n = tr.map(t => t.rpm);
    ck.ok(tr.every(t => t.gear === t.gearCount && t.limiter && !t.fuelCut), `${id}: top gear, limiter lamp on, ${tr.filter(t => t.fuelCut).length} row(s) of fuel cut`);
    // band: main's 80 rpm on the GT-R (7100 rpm) as a share of the redline, since the speed ripple of a held engine scales with its speed
    ck.ok(Math.min(...n) > spec.redline * (1 - 80 / 7100) && Math.max(...n) < spec.redline, `${id}: held at ${Math.min(...n).toFixed(0)} to ${Math.max(...n).toFixed(0)} rpm under ${spec.redline}`);
    ck.ok(chop(lev) <= 3, `${id}: level strays ${chop(lev).toFixed(1)} dB from its 140 ms median`);
  }
  // #35 follow-up: a turbo-diesel drag-limited at the hold (redline - 60) hunted once the boosted gains were dropped: 8.3 dB for 2.3
  {
    const run = listen(B.specById('ram-2500-cummins-67'), 55), tr = run.tr.slice(-rows(4)), lev = run.lev.slice(-rows(4));
    ck.ok(tr.every(t => t.gear === t.gearCount && !t.fuelCut) && chop(lev) <= 3, `ram-2500-cummins-67: top gear, ${tr.filter(t => t.fuelCut).length} row(s) of fuel cut, level strays ${chop(lev).toFixed(1)} dB from its 140 ms median`);
  }
  // manual lower-gear holds: wide throttle band still settles with zero fuel cuts and <= 3 dB level stray
  for (const [id, gear, maxSec] of [['nissan-gtr-r35', 5, 35], ['toyota-camry-a25a', 4, 45], ['lamborghini-aventador-l539', 6, 35]]) {
    const spec = B.specById(id), c = car(spec, {}, { mic: 'rear' }), tr = [], lev = []; c.reset();
    let locked = false, held = 0;
    for (let t = 0, ctl = { pedal: 1, brake: 0 }; t < maxSec; t += 0.5, ctl = undefined) {
      const r = c.run(0.5, ctl), per = r.L.length / r.trace.length;
      if (!locked && r.trace[r.trace.length - 1].gear >= gear) { c.sim.setControls({ shiftMode: 'manual', gearReq: gear }); locked = true; }
      r.trace.forEach((x, k) => { let e = 0; const i0 = Math.round(k * per), i1 = Math.round((k + 1) * per); for (let i = i0; i < i1; i++) { const m = 0.5 * (r.L[i] + r.R[i]); e += m * m; } lev.push(10 * Math.log10(Math.max(e / (i1 - i0), 1e-24))); });
      tr.push(...r.trace);
      if (locked && r.trace[r.trace.length - 1].rpm > spec.redline - 150 && ++held >= 12) break;
    }
    const tail = tr.slice(-rows(4)), tailLev = lev.slice(-rows(4));
    ck.ok(tail.every(t => t.gear === gear && t.limiter && !t.fuelCut), `${id} manual ${gear}: limiter lamp on, ${tail.filter(t => t.fuelCut).length} row(s) of fuel cut`);
    ck.ok(chop(tailLev) <= 3, `${id} manual ${gear}: level strays ${chop(tailLev).toFixed(1)} dB from its 140 ms median`);
  }
  // per-engine hardCut: true keeps the classic fuel-cut rev limiter
  const hardSpec = { ...B.specById('nissan-gtr-r35'), hardCut: true };
  const hRun = listen(hardSpec, 12, { shiftMode: 'manual', gearReq: 1 });
  const hTail = hRun.tr.slice(-rows(3));
  ck.ok(hTail.some(t => t.fuelCut && t.limiter), 'hardCut: true takes fuel cuts at redline');
  ck.done();
});
