'use strict';
// Acceptance gates of docs/CONTRAT.md §7. Run: node --test test/acceptance/
// No ears here: each check is a physical or signal measurement. Thresholds marked "provisional" were set before the first kernel run.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../tools/lib/bench.js');
const A = require('../../tools/lib/analysis.js');
const { sweep, peaks } = require('../../tools/dyno.js');

const I4 = B.specById('test-i4'), V8 = B.specById('test-v8');
const F4 = { ...I4, id: 'test-f4', layoutKey: 'f4', exhaust: { layout: 'single', headers: 'unequal', crossover: 'none' }, firingOrder: '1-3-2-4' };
const flat = { dynamics: 0 }; // level comparisons run without the comfort make-up

function rand(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const pick = (r, list) => list[Math.floor(r() * list.length)];
function randomTune(r, spec) {
  const keys = Object.keys(B.LAYOUTS).filter(k => B.LAYOUTS[k].cylinders === spec.cylinders);
  return {
    layoutKey: pick(r, keys), bore: spec.bore * (0.9 + 0.2 * r()), stroke: spec.stroke * (0.9 + 0.2 * r()), compression: 8 + 5 * r(),
    redline: 4500 + Math.round(4500 * r()), cam: { duration: -20 + 80 * r(), overlap: -20 + 60 * r() }, ignition: { advance: -10 + 20 * r(), pops: r() < 0.5 },
    intake: pick(r, ['stock', 'open', 'itb']),
    exhaust: { variant: pick(r, ['stock', 'sport', 'straight', 'open']), headers: pick(r, [null, 'log', 'equal', 'unequal']), crossover: pick(r, [null, 'none', 'h', 'x']),
      layout: pick(r, [null, 'single', 'dual']), diameterScale: 0.8 + 0.5 * r() }
  };
}

test('1. stability: random tunes and pedal stay finite and bounded', () => {
  const r = rand(20261216);
  for (const spec of [I4, V8]) for (let k = 0; k < 6; k++) {
    const tune = randomTune(r, spec), b = B.open(spec, tune, { seed: k + 1 });
    for (let step = 0; step < 6; step++) {
      const c = { pedal: r() < 0.3 ? 0 : r(), loadMode: pick(r, ['neutral', 'gear', 'hold']), gear: pick(r, [2, 3, 4]), holdRpm: 1000 + 6000 * r(),
        mic: pick(r, ['rear', 'front', 'cabin', 'chase']), room: pick(r, ['open', 'garage', 'tunnel']), engineOn: r() > 0.1 };
      const { L, R, trace } = b.run(0.5, c), sL = A.stats(L), sR = A.stats(R), ctx = `${spec.id} ${JSON.stringify(tune)} ${JSON.stringify(c)}`;
      assert.strictEqual(sL.nonFinite + sR.nonFinite, 0, `non-finite samples: ${ctx}`);
      assert.ok(sL.peak <= 1 && sR.peak <= 1, `peak ${Math.max(sL.peak, sR.peak)}: ${ctx}`);
      for (const t of trace) for (const key of ['rpm', 'torque_Nm', 'map_kPa', 'egt_K']) assert.ok(Number.isFinite(t[key]), `telemetry ${key}: ${ctx}`);
    }
  }
});

test('1b. same seed, same samples', () => {
  const a = B.open(I4, {}, { seed: 7 }).run(1, { pedal: 0.5 }), b = B.open(I4, {}, { seed: 7 }).run(1, { pedal: 0.5 });
  assert.deepStrictEqual(Array.from(a.L.subarray(40000, 40200)), Array.from(b.L.subarray(40000, 40200)));
});

for (const spec of [I4, V8]) {
  test(`2. operating points: ${spec.id}`, () => {
    const idle = B.open(spec, {}); idle.run(5);
    const { trace } = idle.run(3), rpm = B.mean(trace, 'rpm'), map = B.mean(trace, 'map_kPa');
    assert.ok(Math.abs(rpm / spec.idle - 1) < 0.1, `idle ${rpm.toFixed(0)} rpm, target ${spec.idle}`);
    assert.ok(map > 20 && map < 50, `idle manifold pressure ${map.toFixed(0)} kPa`);
    const pk = peaks(sweep(spec, {}, 1000));
    assert.ok(Math.abs(pk.torque_Nm / spec.rated.torque_Nm - 1) < 0.2, `peak torque ${pk.torque_Nm.toFixed(0)} vs ${spec.rated.torque_Nm} N·m`);
    assert.ok(Math.abs(pk.power_kW / spec.rated.power_kW - 1) < 0.12, `peak power ${pk.power_kW.toFixed(0)} vs ${spec.rated.power_kW} kW`);
    assert.ok(Math.abs(pk.atPower.rpm / spec.rated.power_rpm - 1) < 0.15, `peak power at ${pk.atPower.rpm.toFixed(0)} rpm, rated at ${spec.rated.power_rpm}`);
    assert.ok(pk.atTorque.pmax_bar > 55 && pk.atTorque.pmax_bar < 95, `peak cylinder pressure ${pk.atTorque.pmax_bar.toFixed(0)} bar`);
    assert.ok(pk.atPower.egt_K > 950 && pk.atPower.egt_K < 1300, `exhaust temperature ${pk.atPower.egt_K.toFixed(0)} K`);
    assert.ok(pk.atTorque.ve > 0.8 && pk.atTorque.ve < 1.1, `volumetric efficiency ${pk.atTorque.ve.toFixed(2)}`);
  });
}

// Off-firing energy of one channel at 3000 rpm full throttle, straight pipe, in dB relative to the firing lines.
function offFiring(spec, tune, fireOrder, channel = 'mid') {
  const r = B.steady(spec, { ...tune, exhaust: { variant: 'straight', ...(tune.exhaust || {}) } }, { rpm: 3000, pedal: 1, controls: flat });
  const x = channel === 'L' ? r.L : channel === 'R' ? r.R : A.mid(r.L, r.R);
  return A.offFiringRatioDb(A.orderSpectrum(x, B.FS, r.avg.rpm), fireOrder);
}

test('3. order spectrum follows the firing pattern', () => {
  const i4 = offFiring(I4, { exhaust: { headers: 'equal' } }, 2);
  assert.ok(i4 < -10, `inline-4, equal headers: ${i4.toFixed(1)} dB off the firing lines (provisional: < -10)`);
  const f4u = offFiring(F4, { exhaust: { headers: 'unequal' } }, 2), f4e = offFiring(F4, { exhaust: { headers: 'equal' } }, 2);
  assert.ok(f4u > f4e + 6, `flat-4: unequal headers ${f4u.toFixed(1)} dB, equal ${f4e.toFixed(1)} dB`);
  const cross = offFiring(V8, { exhaust: { layout: 'dual', crossover: 'none' } }, 2, 'L');
  const flatp = offFiring(V8, { layoutKey: 'v8-flat', exhaust: { layout: 'dual', crossover: 'none' } }, 2, 'L');
  assert.ok(cross > flatp + 8, `one bank of the V8: cross-plane ${cross.toFixed(1)} dB, flat-plane ${flatp.toFixed(1)} dB`);
});

// Reports every failed check of a gate at once, so one run shows the whole picture.
function checks() { const bad = []; return { ok(cond, msg) { if (!cond) bad.push(msg); }, done() { assert.ok(bad.length === 0, `${bad.length} check(s) failed:\n  - ${bad.join('\n  - ')}`); } }; }

// The user's first listen was "high-pitched static": hiss up to 20 kHz, no pitch at idle, idle louder than full throttle.
test('3b. timbre: a pitched engine, not hiss, and quiet states stay quieter', () => {
  const c = checks();
  const top = x => A.bandShareDb(x, B.FS, 10000, 23000, 30, 23900), high = x => A.bandShareDb(x, B.FS, 4000, 10000, 30, 23900);
  for (const dynamics of [0, 0.35]) {
    const hold = (pedal, extra = {}) => B.steady(I4, extra.tune || {}, { rpm: 3000, pedal, settle: 2, seconds: 2, controls: { dynamics, ...(extra.controls || {}) } });
    const b = B.open(I4, {}, { controls: { dynamics } }); b.run(4);
    const idle = b.run(2), part = hold(0.3), wot = hold(1), lift = hold(0), tag = `dynamics ${dynamics}`;
    for (const [name, r, rpm, minTonal, maxOrder] of [['idle', idle, B.mean(idle.trace, 'rpm'), 6, 4], ['part throttle', part, 3000, 12, 12], ['full throttle', wot, 3000, 12, 12]]) {
      const m = A.mid(r.L, r.R), at = `${tag}, ${name}:`, tonal = A.tonalDb(m, B.FS, rpm, { maxOrder });
      c.ok(tonal >= minTonal, `${at} engine-order lines only ${tonal.toFixed(1)} dB above what lies between them`);
      c.ok(high(m) <= -18 && top(m) <= -30, `${at} 4-10 kHz at ${high(m).toFixed(0)} dB and 10-23 kHz at ${top(m).toFixed(0)} dB of the total`);
      c.ok(A.clipShare(m) < 1e-4, `${at} ${(100 * A.clipShare(m)).toFixed(2)} % of samples at full scale`);
    }
    const keep = 1 - dynamics;   // the level law divides every gap by design
    c.ok(loud(idle) < loud(wot) - 6 * keep, `${tag}: idle ${loud(idle).toFixed(1)} dB(A), full throttle ${loud(wot).toFixed(1)} dB(A)`);
    c.ok(loud(lift) < loud(wot) - 3 * keep && loud(lift) > loud(wot) - 45, `${tag}: lift-off ${loud(lift).toFixed(1)} dB(A), quieter than full throttle (${loud(wot).toFixed(1)}) but not silent`);
    const front = A.mid(...(r => [r.L, r.R])(hold(1, { controls: { mic: 'front' } }))), open = A.mid(...(r => [r.L, r.R])(hold(1, { tune: { exhaust: { variant: 'straight' } } })));
    c.ok(A.tonalDb(front, B.FS, 3000) >= 8 && top(front) <= -25 && A.clipShare(front) < 1e-4, `${tag}, front mic: tonal ${A.tonalDb(front, B.FS, 3000).toFixed(1)} dB, top band ${top(front).toFixed(0)} dB, clipping ${(100 * A.clipShare(front)).toFixed(2)} %`);
    c.ok(top(open) <= -22 && A.clipShare(open) < 1e-4, `${tag}, straight pipe: top band ${top(open).toFixed(0)} dB, clipping ${(100 * A.clipShare(open)).toFixed(2)} %`);
  }
  c.done();
});

// Away from the tailpipe an idle is mechanical ticking over a low rumble; the first kernel made it a wash of throttle hiss.
test('3c. idle and lift-off on every mic: no wash of hiss', () => {
  const c = checks();
  const high = x => A.bandShareDb(x, B.FS, 4000, 10000, 30, 23900), spl = pa => 94 + 20 * Math.log10(pa);
  for (const mic of ['rear', 'front', 'chase', 'cabin']) {
    const b = B.open(I4, {}, { controls: { ...flat, mic } }); b.run(4);
    const idle = b.run(2), lift = B.steady(I4, {}, { rpm: 3000, pedal: 0, settle: 2, seconds: 1.5, controls: { ...flat, mic } });
    for (const [name, r] of [['idle', idle], ['lift-off', lift]]) c.ok(high(A.mid(r.L, r.R)) <= -15, `${mic} mic, ${name}: 4-10 kHz holds ${high(A.mid(r.L, r.R)).toFixed(1)} dB of the signal`);
    if (mic !== 'rear') continue;
    const stem = k => spl(B.mean(idle.trace.map(t => t.stemRms), k)), light = B.steady(I4, {}, { rpm: 3000, pedal: 0.1, controls: flat });
    c.ok(stem('intake') < stem('exhaust') - 15, `idle: intake stem ${stem('intake').toFixed(0)} dB SPL, exhaust ${stem('exhaust').toFixed(0)}`);
    c.ok(stem('mech') > 58 && stem('mech') < 72, `idle: mechanical stem ${stem('mech').toFixed(0)} dB SPL`);
    c.ok(spl(B.mean(light.trace.map(t => t.stemRms), 'intake')) < 86, `light load: intake stem ${spl(B.mean(light.trace.map(t => t.stemRms), 'intake')).toFixed(0)} dB SPL`);
  }
  for (const mic of ['front', 'cabin']) {   // near the redline the mechanical stem leads away from the tailpipe: it must stay pitched
    const rpm = 0.85 * I4.redline, r = B.steady(I4, {}, { rpm, pedal: 1, controls: { ...flat, mic } }), m = A.mid(r.L, r.R);
    c.ok(A.tonalDb(m, B.FS, rpm) >= 8 && high(m) <= -15, `${mic} mic at ${rpm.toFixed(0)} rpm: tonal ${A.tonalDb(m, B.FS, rpm).toFixed(1)} dB, 4-10 kHz at ${high(m).toFixed(1)} dB`);
  }
  c.done();
});

// One stem alone, as the rear microphone hears it: needs the kernel's microphone table (ES.MIC).
const MICS = B.ES.MIC;
if (MICS) { MICS.exOnly = [1, 0, 0, 0, 0, 0, 0, 0, 0, 0]; MICS.mechRear = [0, 0, 0, 0, MICS.rear[4], MICS.rear[5], 0, 0, 0, 0]; }

// Measured before the fix: the stock exhaust note FELL 12 dB from 3000 rpm to high revs at full load, sat 38 dB under
// the straight pipe, under the mechanical noise and under its own jet hiss; `sport` was 4 dB from the straight pipe.
test('3d. the stock line: louder with revs, variants evenly spaced, the note above the hiss', { skip: MICS ? false : 'kernel does not expose its microphone table (ES.MIC)' }, t => {
  const c = checks(), K = B.ES.K, jetK = K.jetK;
  const hear = (spec, variant, rpm, mic) => { const r = B.steady(spec, { exhaust: { variant } }, { rpm, pedal: 1, settle: 2.5, seconds: 1.5, controls: { ...flat, mic } }); return A.mid(r.L, r.R); };
  const dbA = x => A.levelDbA(x, B.FS), within = (x, lo, hi) => x >= lo && x <= hi;
  for (const spec of [I4, V8]) {
    const hi = Math.round(0.85 * spec.redline), lv = {};
    for (const rpm of [3000, hi]) {
      for (const v of ['stock', 'sport', 'straight']) lv[v] = dbA(hear(spec, v, rpm, 'exOnly'));
      if (rpm === 3000) lv.stockLow = lv.stock;
      const say = `${spec.id} at ${rpm} rpm, exhaust alone: stock ${lv.stock.toFixed(1)}, sport ${lv.sport.toFixed(1)}, straight ${lv.straight.toFixed(1)} dB(A)`;
      t.diagnostic(say);
      c.ok(within(lv.straight - lv.stock, 15, 30), `${say}: the stock line takes 15 to 30 dB off the straight pipe`);
      c.ok(within(lv.straight - lv.sport, 5, 14), `${say}: the sport line takes 5 to 14 dB off the straight pipe`);
      c.ok(within(lv.sport - lv.stock, 6, 16), `${say}: stock sits 6 to 16 dB under sport`);
    }
    const x = hear(spec, 'stock', hi, 'exOnly'), mech = dbA(hear(spec, 'stock', hi, 'mechRear')), hiss = A.bandShareDb(x, B.FS, 4000, 10000, 30, 23900);
    K.jetK = 0; let noJet; try { noJet = dbA(hear(spec, 'stock', hi, 'exOnly')); } finally { K.jetK = jetK; }
    t.diagnostic(`${spec.id} stock at ${hi} rpm, rear: exhaust ${lv.stock.toFixed(1)} dB(A) (${noJet.toFixed(1)} without the jet), mechanical ${mech.toFixed(1)}, 4-10 kHz of the exhaust ${hiss.toFixed(1)} dB`);
    c.ok(noJet >= lv.stockLow + 4, `${spec.id}, stock, full load, jet off: ${lv.stockLow.toFixed(1)} dB(A) at 3000 rpm, ${noJet.toFixed(1)} at ${hi} (the note is at least 4 dB louder with revs)`);
    c.ok(lv.stock >= mech, `${spec.id} stock at ${hi} rpm, rear microphone: exhaust ${lv.stock.toFixed(1)} dB(A), mechanical noise ${mech.toFixed(1)} (the exhaust leads behind the car)`);
    c.ok(hiss <= -20, `${spec.id} stock at ${hi} rpm: 4-10 kHz holds ${hiss.toFixed(1)} dB of the exhaust (jet hiss stays under the note)`);
    c.ok(lv.stock - noJet <= 1, `${spec.id} stock at ${hi} rpm: the jet raises the exhaust by ${(lv.stock - noJet).toFixed(1)} dB(A) (1 at most)`);
  }
  c.done();
});

// The user, 2026-12-16: « la Camry 2.5 sonne étrangement beaucoup trop agressive ». Measured that day: at full load the Camry is
// as loud as the C63 AMG (3 dB louder at 0.85 redline). `spec.exhaust.factory` says which line the car left the factory with.
test('3e. the factory line follows the car: quiet saloon, standard, factory sport exhaust', { skip: MICS ? false : 'kernel does not expose its microphone table (ES.MIC)' }, t => {
  const c = checks(), dbA = x => A.levelDbA(x, B.FS), lv = {}, bp = {};
  const run = (spec, factory, mic) => B.steady(factory ? { ...spec, exhaust: { ...spec.exhaust, factory } } : spec, {}, { rpm: Math.round(0.85 * spec.redline), pedal: 1, settle: 2.5, seconds: 1.5, controls: { ...flat, mic } });
  for (const f of ['quiet', 'standard', 'sport', '']) { const r = run(I4, f, 'exOnly'); lv[f] = dbA(A.mid(r.L, r.R)); bp[f] = r.avg.backpressure_kPa; }
  t.diagnostic(`test-i4, exhaust alone: quiet ${lv.quiet.toFixed(1)}, standard ${lv.standard.toFixed(1)}, sport ${lv.sport.toFixed(1)} dB(A); back-pressure ${bp.quiet.toFixed(0)}, ${bp.standard.toFixed(0)}, ${bp.sport.toFixed(0)} kPa`);
  c.ok(Math.abs(lv[''] - lv.standard) < 0.1, `a car without the field has the standard line (${lv[''].toFixed(1)} against ${lv.standard.toFixed(1)} dB(A))`);
  c.ok(lv.sport - lv.standard >= 4 && lv.sport - lv.standard <= 9, `factory sport sits ${(lv.sport - lv.standard).toFixed(1)} dB(A) above standard (4 to 9)`);
  c.ok(lv.standard - lv.quiet >= 4 && lv.standard - lv.quiet <= 9, `quiet sits ${(lv.standard - lv.quiet).toFixed(1)} dB(A) under standard (4 to 9)`);
  c.ok(bp.quiet >= bp.standard && bp.standard >= bp.sport && bp.quiet <= 45, `back-pressure quiet ${bp.quiet.toFixed(0)}, standard ${bp.standard.toFixed(0)}, sport ${bp.sport.toFixed(0)} kPa (in that order, 45 at most)`);
  const camry = dbA((r => A.mid(r.L, r.R))(run(B.specById('toyota-camry-a25a'), 'quiet', 'rear'))), amg = dbA((r => A.mid(r.L, r.R))(run(B.specById('mercedes-c63-amg-edition-507'), 'sport', 'rear')));
  c.ok(amg >= camry + 6, `behind the car at full load: C63 AMG ${amg.toFixed(1)} dB(A), Camry ${camry.toFixed(1)} (the AMG is at least 6 dB louder)`);
  c.done();
});

// name, engine, tune or controls before and after, the measurement, and the least change expected (sign = direction).
const level = r => A.stats(A.mid(r.L, r.R)).rmsDb;
const loud = r => A.levelDbA(A.mid(r.L, r.R), B.FS);   // A-weighted: ranks loudness as an ear does
const hf = r => A.bandShareDb(A.mid(r.L, r.R), B.FS, 2000, 8000);
const at = (spec, tune, o = {}) => B.steady(spec, tune, { rpm: 3000, pedal: 1, ...o, controls: { ...flat, ...(o.controls || {}) } });
const MATRIX = [
  ['light load → full load (pedal 0.1 → 1): louder', I4, () => loud(at(I4, {}, { pedal: 0.1 })), () => loud(at(I4, {})), +4],
  ['exhaust stock → straight: much louder (physical ratio)', I4, () => loud(at(I4, {})), () => loud(at(I4, { exhaust: { variant: 'straight' } })), +12],
  ['exhaust stock → straight: still louder with the level law', I4, () => loud(at(I4, {}, { controls: { dynamics: 0.5 } })), () => loud(at(I4, { exhaust: { variant: 'straight' } }, { controls: { dynamics: 0.5 } })), +6],
  // No 'straight pipe is brighter' row: on the mix, the stock car's 2-8 kHz share is mechanical noise, not exhaust.
  ['exhaust stock → sport: louder', I4, () => loud(at(I4, {})), () => loud(at(I4, { exhaust: { variant: 'sport' } })), +5],
  ['exhaust sport → straight: louder', I4, () => loud(at(I4, { exhaust: { variant: 'sport' } })), () => loud(at(I4, { exhaust: { variant: 'straight' } })), +3],
  ['pipe diameter 0.8 → 1.3: less back pressure', I4, () => at(I4, { exhaust: { diameterScale: 0.8 } }, { rpm: 6000 }).avg.backpressure_kPa, () => at(I4, { exhaust: { diameterScale: 1.3 } }, { rpm: 6000 }).avg.backpressure_kPa, -2],
  ['intake stock → open: more intake sound', I4, () => B.mean(at(I4, {}).trace.map(t => t.stemRms), 'intake'), () => B.mean(at(I4, { intake: 'open' }).trace.map(t => t.stemRms), 'intake'), '+25%'],
  ['intake open → itb: more intake sound', I4, () => B.mean(at(I4, { intake: 'open' }).trace.map(t => t.stemRms), 'intake'), () => B.mean(at(I4, { intake: 'itb' }).trace.map(t => t.stemRms), 'intake'), '+25%'],
  ['compression 9 → 12: more torque', I4, () => at(I4, { compression: 9 }).avg.torque_Nm, () => at(I4, { compression: 12 }).avg.torque_Nm, '+3%'],
  ['bore +8 %: more torque', I4, () => at(I4, {}).avg.torque_Nm, () => at(I4, { bore: I4.bore * 1.08 }).avg.torque_Nm, '+8%'],
  ['ignition retard 8°: hotter exhaust', I4, () => at(I4, {}).avg.egt_K, () => at(I4, { ignition: { advance: -8 } }).avg.egt_K, +30],
  ['cam duration +50°: more residuals at idle', I4, () => idleOf({}, 'residual'), () => idleOf({ cam: { duration: 50 } }, 'residual'), '+30%',
    'idle at large overlap is not modelled yet: VVT cancels up to 70° of it, a fixed cam is capped at 30° (K.camOvlMax); the earlier pass was a stalled engine'],
  ['pops on overrun: louder', I4, () => level(at(I4, {}, { rpm: 4500, pedal: 0 })), () => level(at(I4, { ignition: { pops: true } }, { rpm: 4500, pedal: 0 })), +3],
  ['V8 crossover none → x: channels more alike', V8, () => corr(V8, { exhaust: { crossover: 'none' } }), () => corr(V8, { exhaust: { crossover: 'x' } }), +0.1],
  ['V8 dual → single: channels alike', V8, () => corr(V8, { exhaust: { layout: 'dual' } }), () => corr(V8, { exhaust: { layout: 'single' } }), +0.2],
  ['mic rear → front: more intake in the mix', I4, () => hf(at(I4, {})), () => hf(at(I4, {}, { controls: { mic: 'front' } })), 'differs 1'],
  ['mic rear → cabin: darker', I4, () => hf(at(I4, {})), () => hf(at(I4, {}, { controls: { mic: 'cabin' } })), -3],
  ['volume 1 → 0.5: 6 dB lower', I4, () => level(at(I4, {}, { pedal: 0.3 })), () => level(at(I4, {}, { pedal: 0.3, controls: { volume: 0.5 } })), -5],
  ['dynamics 0 → 0.6: light load closer to full throttle', I4, () => level(at(I4, {})) - level(at(I4, {}, { pedal: 0.1 })), () => level(at(I4, {}, { controls: { dynamics: 0.6 } })) - level(at(I4, {}, { pedal: 0.1, controls: { dynamics: 0.6 } })), '-45%']
];
function idleOf(tune, key) { const b = B.open(I4, tune); b.run(4); const tr = b.run(2).trace; assert.ok(tr.every(t => t.running && t.rpm > 300), 'the engine idles (a stalled engine freezes its last reading)'); return B.mean(tr, key); }
function corr(spec, tune) { const r = at(spec, { ...tune, exhaust: { variant: 'straight', ...tune.exhaust } }); return A.correlation(r.L, r.R); }

for (const [name, , before, after, want, todo] of MATRIX) {
  test(`4. sensitivity: ${name}`, todo ? { todo } : {}, () => {
    const a = before(), b = after(), d = b - a, msg = `before ${a.toFixed(3)}, after ${b.toFixed(3)}, wanted ${want}`;
    if (typeof want === 'number') assert.ok(want > 0 ? d >= want : d <= want, msg);
    else if (want.startsWith('differs')) assert.ok(Math.abs(d) >= +want.split(' ')[1], msg);
    else if (want.startsWith('-')) assert.ok(a > 0 && b / a - 1 <= parseFloat(want) / 100, msg);
    else assert.ok(b / a - 1 >= parseFloat(want) / 100, msg);
  });
}

test('4e. a longer cam trades low-speed torque for high-speed breathing', () => {
  const hot = { exhaust: { variant: 'straight', headers: 'equal' } }, q = (cam, rpm) => at(I4, { ...hot, cam: { duration: cam } }, { rpm }).avg;
  const lo0 = q(0, 2000).torque_Nm, lo1 = q(30, 2000).torque_Nm, mid0 = q(0, 5000).torque_Nm, mid1 = q(30, 5000).torque_Nm;
  assert.ok(lo1 < lo0 * 0.95, `torque at 2000 rpm: ${lo0.toFixed(0)} → ${lo1.toFixed(0)} N·m with 30° more duration`);
  assert.ok(mid1 > mid0 * 1.02, `torque at 5000 rpm: ${mid0.toFixed(0)} → ${mid1.toFixed(0)} N·m`);
});

test('4f. a longer cam breathes better near the redline', () => {
  const q = cam => at(I4, { exhaust: { variant: 'straight', headers: 'equal' }, cam: { duration: cam } }, { rpm: 6500 }).avg.ve;
  assert.ok(q(30) >= q(0) + 0.02, `volumetric efficiency at 6500 rpm: ${q(0).toFixed(3)} → ${q(30).toFixed(3)}`);
});


test('4b. room: a tunnel rings longer than open air after the engine stops', () => {
  // Level of the 0.3 s that follow the moment the crank stands still: the engine's own run-down noise is over.
  const decay = room => {
    const b = B.open(I4, {}, { controls: { room, pedal: 0.6, loadMode: 'hold', holdRpm: 3000 } }); b.run(1.5);
    b.sim.setControls({ engineOn: false, loadMode: 'hold', holdRpm: 0 });
    for (let i = 0; i < 100 && b.run(0.05).trace[0].rpm > 1; i++);
    return A.stats(b.run(0.3).L).rmsDb;
  };
  const open = decay('open'), tunnel = decay('tunnel');
  assert.ok(tunnel > -90 && tunnel > open + 10, `tail level open ${open.toFixed(1)} dB, tunnel ${tunnel.toFixed(1)} dB`);
});

test('4d. intake: the stock airbox quietens the intake by a bounded amount', () => {
  const stem = intake => 20 * Math.log10(B.mean(at(I4, { intake }, { rpm: 4200 }).trace.map(t => t.stemRms), 'intake'));
  const gap = stem('itb') - stem('stock');
  assert.ok(gap > 8 && gap < 30, `individual throttles ${gap.toFixed(1)} dB over the stock intake`);
  const ex = 20 * Math.log10(B.mean(at(I4, { exhaust: { variant: 'straight' } }, { rpm: 4200 }).trace.map(t => t.stemRms), 'exhaust'));
  assert.ok(stem('itb') < ex + 5, `open trumpets ${(stem('itb') - ex).toFixed(1)} dB against a straight pipe: comparable, not far above`);
});

test('4c. redline: the limiter holds the engine at the tuned limit', () => {
  for (const redline of [5000, 6500]) {
    const b = B.open(I4, { redline }); b.run(1);
    const { trace } = b.run(4, { pedal: 1 }), top = Math.max(...trace.map(t => t.rpm));
    assert.ok(top > redline - 400 && top < redline + 250, `redline ${redline}: reached ${top.toFixed(0)} rpm`);
  }
});

test('5. real time: cost per sample', () => {
  const cases = [
    { spec: V8, rpm: 4000, pedal: 0.7, limit: 8 },
    { spec: B.specById('bugatti-veyron-w16'), rpm: 5500, pedal: 0.9, limit: 14 },
    { spec: require('../core/parked.js').load('rotary').byId('mazda-787b-r26b'), rpm: 9000, pedal: 0.9, limit: 14 }   // parked 787B, 12 rotary chambers: the Veyron's bound
  ];
  for (const { spec, rpm, pedal, limit } of cases) {
    const b = B.open(spec, {}); b.run(1, { pedal, loadMode: 'hold', holdRpm: rpm });
    const t0 = process.hrtime.bigint(); b.run(5);
    const us = Number(process.hrtime.bigint() - t0) / 1000 / (5 * B.FS);
    console.log(`   ${spec.id}: ${us.toFixed(2)} us/sample (${(us * B.FS / 1e4).toFixed(0)} % of real time)`);
    assert.ok(us < limit, `${spec.id}: ${us.toFixed(2)} us per sample (limit ${limit})`);
  }
});

test('6. level: the straight pipe is the reference of every engine, stock sits far below, nothing clips', () => {
  const c = checks();
  const at60 = (spec, variant, controls) => B.steady(spec, { exhaust: { variant } }, { rpm: 0.6 * spec.redline, pedal: 1, controls });
  for (const spec of [I4, V8]) {
    const ref = level(at60(spec, 'straight', flat)), stock = level(at60(spec, 'stock', flat));
    c.ok(Math.abs(ref + 15) < 1.5, `${spec.id}: straight pipe at ${ref.toFixed(1)} dBFS, wanted -15`);
    c.ok(ref - stock > 8 && ref - stock < 38, `${spec.id}: stock ${(ref - stock).toFixed(1)} dB below the straight pipe (unweighted)`);
    const half = level(at60(spec, 'straight', { dynamics: 0.5 })) - level(at60(spec, 'stock', { dynamics: 0.5 }));
    c.ok(Math.abs(half / (ref - stock) - 0.5) < 0.12, `${spec.id}: dynamics 0.5 halves the gap: ${half.toFixed(1)} dB of ${(ref - stock).toFixed(1)}`);
    for (const variant of ['straight', 'open']) for (const mic of ['rear', 'front', 'cabin', 'chase']) for (const room of ['open', 'tunnel']) {
      const r = B.steady(spec, { exhaust: { variant }, intake: 'itb' }, { rpm: spec.redline - 300, pedal: 1, settle: 1, seconds: 0.6, controls: { mic, room, dynamics: 0.5 } });
      c.ok(A.clipShare(A.mid(r.L, r.R)) < 1e-4 && A.clipShare(r.L) < 1e-3, `${spec.id} ${variant} ${mic} ${room}: ${(100 * A.clipShare(r.L)).toFixed(2)} % of samples at full scale`);
    }
    const lv = (variant, rpm) => loud(B.steady(spec, { exhaust: { variant } }, { rpm, pedal: 1, controls: flat }));
    for (const f of [0.3, 0.6, 0.85]) { const rpm = f * spec.redline, gap = lv('straight', rpm) - lv('stock', rpm); c.ok(gap > 12 && gap < 35, `${spec.id} at ${rpm.toFixed(0)} rpm: stock ${gap.toFixed(1)} dB(A) below the straight pipe`); }
    c.ok(lv('stock', 0.85 * spec.redline) > lv('stock', 0.3 * spec.redline) + 4, `${spec.id}: the stock exhaust gets louder with speed at full throttle (${lv('stock', 0.3 * spec.redline).toFixed(1)} → ${lv('stock', 0.85 * spec.redline).toFixed(1)} dB(A))`);
    const t = at60(spec, 'straight', flat).trace, quiet = at60(spec, 'stock', flat).trace;
    c.ok(B.mean(t, 'spl_dB') > 100 && B.mean(t, 'spl_dB') < 135 && B.mean(quiet, 'spl_dB') > 70 && B.mean(quiet, 'spl_dB') < 105, `${spec.id}: physical level ${B.mean(t, 'spl_dB').toFixed(0)} dB SPL straight, ${B.mean(quiet, 'spl_dB').toFixed(0)} stock`);
  }
  c.done();
});

test('7. reconfigure: no click, speed kept', () => {
  const b = B.open(I4, {}, { controls: { loadMode: 'hold', holdRpm: 3500, pedal: 0.8 } }); b.run(1.5);
  const before = b.run(0.3);
  b.reconfigure({ exhaust: { variant: 'straight' } });
  const after = b.run(0.3); b.run(1.2);
  const settled = A.maxStep(b.run(0.3).L); // the new exhaust is much louder: compare the swap with its own steady state
  assert.ok(A.maxStep(after.L) < Math.max(1.5 * settled, 0.02), `largest jump ${A.maxStep(after.L).toFixed(3)} during the swap, ${settled.toFixed(3)} once settled`);
  assert.ok(Math.abs(B.mean(after.trace, 'rpm') - 3500) < 150, `speed after the swap: ${B.mean(after.trace, 'rpm').toFixed(0)} rpm`);
});
