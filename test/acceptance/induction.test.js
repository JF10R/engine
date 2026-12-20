'use strict';
// Stage 2 gates (docs/PHYSIQUE.md §11): turbochargers and superchargers.
// Thresholds are provisional until the first kernel with forced induction is measured.
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../tools/lib/bench.js');
const A = require('../../tools/lib/analysis.js');

const I4 = B.specById('test-i4'), V8 = B.specById('test-v8');
const turbo = (o = {}) => ({ induction: [{ type: 'turbo', count: 1, boost_kPa: 100, size: 0.5, bov: 'recirc', ...o }] });
const blower = kind => ({ induction: [{ type: 'supercharger', kind, boost_kPa: 60 }] });
const NA = { induction: [] }, flat = { dynamics: 0 };

// Stage 1 accepts the induction list and ignores it: one turbo must report one shaft speed.
let ready = false;
try { const probe = B.open(I4, turbo()); probe.run(0.2); ready = probe.sim.telemetry().turbo_rpm.length === 1; } catch (e) { /* stage 1 may refuse the list */ }
const opt = { skip: ready ? false : 'kernel has no forced induction yet (turbo_rpm empty)' };

const wot = (spec, tune, rpm, o = {}) => B.steady(spec, tune, { rpm, pedal: 1, settle: 3, seconds: 1.5, ...o, controls: { ...flat, ...(o.controls || {}) } });
// Power in a narrow band around f, relative to the whole signal (dB).
const line = (r, f) => A.bandShareDb(A.mid(r.L, r.R), B.FS, f * 0.97, f * 1.03);

test('9a. boost builds, holds its target and makes torque', opt, () => {
  const na = wot(I4, NA, 4000), t = wot(I4, turbo(), 4000);
  assert.ok(Math.abs(t.avg.boost_kPa / 100 - 1) < 0.15, `boost ${t.avg.boost_kPa.toFixed(0)} kPa for a 100 kPa target`);
  assert.ok(t.avg.torque_Nm > na.avg.torque_Nm * 1.5, `torque ${t.avg.torque_Nm.toFixed(0)} N·m, ${na.avg.torque_Nm.toFixed(0)} without the turbo`);
  assert.ok(t.avg.backpressure_kPa > na.avg.backpressure_kPa + 10, 'the turbine raises the back-pressure');
  const hi = wot(I4, turbo({ boost_kPa: 150 }), 4000), top = wot(I4, turbo(), I4.redline - 300);
  assert.ok(hi.avg.torque_Nm > t.avg.torque_Nm * 1.12, 'more boost, more torque');
  assert.ok(top.avg.boost_kPa < 125 && top.avg.pmax_bar < 160, `wastegate holds at high speed: ${top.avg.boost_kPa.toFixed(0)} kPa, ${top.avg.pmax_bar.toFixed(0)} bar`);
});

test('9b. lag: boost takes time, a bigger turbo takes longer', opt, () => {
  const spool = size => {
    const b = B.open(I4, turbo({ size }), { controls: { loadMode: 'hold', holdRpm: 2500, pedal: 0.05 } }); b.run(3);
    const tr = b.run(5, { pedal: 1 }).trace, i = tr.findIndex(t => t.boost_kPa > 80);
    return i < 0 ? Infinity : i * 4 * B.BLOCK / B.FS;
  };
  const small = spool(0.2), big = spool(0.9);
  assert.ok(small > 0.15 && small < 3, `small turbo reaches 80 kPa in ${small.toFixed(2)} s`);
  assert.ok(big > small * 1.3, `big turbo is slower: ${big.toFixed(2)} s`);
});

test('9c. turbo count and arrangement', opt, () => {
  const one = B.open(V8, turbo()), two = B.open(V8, turbo({ count: 2 })), none = B.open(V8, NA);
  for (const b of [one, two, none]) b.run(3, { loadMode: 'hold', holdRpm: 4000, pedal: 1 });
  const t1 = one.sim.telemetry().turbo_rpm, t2 = two.sim.telemetry().turbo_rpm;
  assert.strictEqual(t1.length, 1); assert.strictEqual(none.sim.telemetry().turbo_rpm.length, 0);
  assert.ok(t2.length === 2 && t2[0] > 20000 && Math.abs(t2[0] / t2[1] - 1) > 0.002 && Math.abs(t2[0] / t2[1] - 1) < 0.08, `two shafts, close but not equal: ${t2.map(x => x.toFixed(0))}`);
});

test('9d. the turbo whistle follows the shaft, not the crank', opt, () => {
  // Same engine speed, two loads: the crank orders stay put, the shaft line moves.
  const front = { controls: { mic: 'front' } };
  const lo = wot(I4, turbo(), 3000, { ...front, pedal: 0.45 }), hi = wot(I4, turbo(), 3000, front);
  const fLo = B.mean(lo.trace.map(t => ({ f: t.turbo_rpm[0] / 60 })), 'f'), fHi = B.mean(hi.trace.map(t => ({ f: t.turbo_rpm[0] / 60 })), 'f');
  assert.ok(fHi > fLo * 1.15, `shaft speed rises with load at a fixed engine speed: ${fLo.toFixed(0)} → ${fHi.toFixed(0)} Hz`);
  assert.ok(line(hi, fHi) > line(hi, fHi * 1.12) + 6 && line(hi, fHi) > line(hi, fHi / 1.12) + 6, 'a line stands at the shaft frequency');
  assert.ok(line(hi, fHi) > line(lo, fHi) + 6, 'and it is not there at the other load');
  const top = A.bandShareDb(A.mid(hi.L, hi.R), B.FS, 10000, 23000);
  assert.ok(top <= -25, `the whistle is band-limited: 10-23 kHz holds ${top.toFixed(1)} dB of the signal`);
});

test('9e. blow-off valve: a vent to atmosphere is heard on lift-off', opt, () => {
  const lift = bov => {
    const b = B.open(I4, turbo({ bov }), { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 5000, pedal: 1 } }); b.run(3.5);
    const r = b.run(0.4, { pedal: 0 }); return A.bandPower(A.powerSpectrum(A.mid(r.L, r.R), B.FS), 1500, 9000);
  };
  const atmo = lift('atmo'), recirc = lift('recirc'), none = lift('none');
  assert.ok(A.dB(atmo / recirc) > 6 && A.dB(atmo / none) > 6, `atmo ${A.dB(atmo / recirc).toFixed(1)} dB over recirculating, ${A.dB(atmo / none).toFixed(1)} dB over none`);
});

test('9f. superchargers are locked to the crank and cost torque to drive', opt, () => {
  for (const kind of ['roots', 'twinscrew', 'centrifugal']) {
    const lo = wot(V8, blower(kind), 2500), hi = wot(V8, blower(kind), 5000), na = wot(V8, NA, 5000);
    assert.strictEqual(hi.trace[0].turbo_rpm.length, 0, `${kind}: no turbo shaft`);
    assert.ok(hi.avg.torque_Nm > na.avg.torque_Nm * 1.2, `${kind}: more torque than without`);
    assert.ok(hi.avg.blower_rpm > 0 && Math.abs(hi.avg.blower_rpm / 5000 / (lo.avg.blower_rpm / 2500) - 1) < 0.01, `${kind}: fixed drive ratio`);
    if (kind !== 'centrifugal') assert.ok(lo.avg.boost_kPa > 0.5 * hi.avg.boost_kPa, `${kind}: boost already there at low speed`);
    else assert.ok(lo.avg.boost_kPa < 0.5 * hi.avg.boost_kPa, 'centrifugal: boost grows with speed');
    // The pressure setting sizes the blower: it must land near its target and move the torque.
    const at = kind === 'centrifugal' ? V8.redline - 300 : 4000, on = wot(V8, blower(kind), at);
    const more = wot(V8, { induction: [{ type: 'supercharger', kind, boost_kPa: 100 }] }, at);
    assert.ok(Math.abs(on.avg.boost_kPa / 60 - 1) < 0.25, `${kind}: ${on.avg.boost_kPa.toFixed(0)} kPa for a 60 kPa target at ${at} rpm`);
    assert.ok(more.avg.torque_Nm > on.avg.torque_Nm * 1.08, `${kind}: 100 kPa target makes more torque than 60: ${more.avg.torque_Nm.toFixed(0)} vs ${on.avg.torque_Nm.toFixed(0)} N·m`);
  }
  const mic = { controls: { mic: 'front' } }, lobes = 6;
  const r = wot(V8, blower('roots'), 3000, mic), n = wot(V8, NA, 3000, mic), f = lobes * r.avg.blower_rpm / 60;
  assert.ok(line(r, f) > line(n, f) + 3, 'Roots: the lobe-pass line rises above the same engine without the blower');
});

test('9g. boost pressure the catalogue does not confirm is derived from the rated torque', opt, () => {
  const spec = { ...I4, id: 'test-i4-turbo', induction: [{ type: 'turbo', count: 1, arrangement: 'single', boost_kPa: 20 }], estimated: ['boost_kPa'],
    rated: { power_kW: 180, power_rpm: 5800, torque_Nm: 350, torque_rpm: 3000 } };
  const r = wot(spec, {}, 3500);
  assert.ok(r.avg.boost_kPa > 60, `the 20 kPa placeholder is ignored: ${r.avg.boost_kPa.toFixed(0)} kPa`);
  assert.ok(Math.abs(r.avg.torque_Nm / 350 - 1) < 0.2, `torque ${r.avg.torque_Nm.toFixed(0)} N·m for 350 rated`);
});

const level = r => A.stats(A.mid(r.L, r.R)).rmsDb;
const TI4 = { ...I4, id: 'test-i4-t100', induction: [{ type: 'turbo', count: 1, arrangement: 'single', boost_kPa: 100 }],
  rated: { power_kW: 185, power_rpm: 5800, torque_Nm: 350, torque_rpm: 2600 } };

test('9h. level: a boosted engine is calibrated at settled boost, and the wildest tune does not clip', opt, () => {
  const sp = { exhaust: { variant: 'straight' } };
  const ref = level(B.steady(TI4, sp, { rpm: 0.6 * TI4.redline, pedal: 1, settle: 3, controls: flat }));
  assert.ok(Math.abs(ref + 15) < 2, `boosted engine on a straight pipe at ${ref.toFixed(1)} dBFS, wanted -15: the calibration saw the settled boost`);
  const wild = { ...sp, induction: [{ type: 'turbo', count: 1, boost_kPa: 250, size: 0.5, bov: 'atmo' }] };
  for (const mic of ['rear', 'front']) {
    const r = B.steady(I4, wild, { rpm: I4.redline - 300, pedal: 1, settle: 3, seconds: 1, controls: { mic, dynamics: 0.5 } });
    assert.ok(A.clipShare(A.mid(r.L, r.R)) < 1e-3, `250 kPa on a straight pipe, ${mic} mic: ${(100 * A.clipShare(A.mid(r.L, r.R))).toFixed(2)} % of samples at full scale`);
    const raw = A.stats(B.steady(I4, wild, { rpm: I4.redline - 300, pedal: 1, settle: 3, seconds: 1, controls: { mic, dynamics: 0 } }).L);
    assert.ok(raw.nonFinite === 0 && raw.peak <= 1, `${mic} mic at dynamics 0: peak ${raw.peak.toFixed(2)}`);
  }
});

test('9i. induction is swapped on a running engine: no stall, no click, torque follows', opt, () => {
  const b = B.open(I4, NA, { controls: { ...flat, loadMode: 'hold', holdRpm: 4000, pedal: 1 } }); b.run(2);
  const na = B.mean(b.run(0.5).trace, 'torque_Nm');
  for (const [name, tune, shafts] of [['turbo', turbo(), 1], ['Roots blower', blower('roots'), 0], ['twin turbo', turbo({ count: 2 }), 2], ['none', NA, 0]]) {
    b.reconfigure(tune);
    const swap = b.run(0.3); b.run(3);
    const r = b.run(0.5), last = r.trace[r.trace.length - 1], tq = B.mean(r.trace, 'torque_Nm');
    assert.strictEqual(A.stats(swap.L).nonFinite + A.stats(r.L).nonFinite, 0, `${name}: finite output`);
    assert.strictEqual(last.turbo_rpm.length, shafts, `${name}: ${shafts} turbo shaft(s)`);
    assert.ok(last.rpm > 3600, `${name}: still running at ${last.rpm.toFixed(0)} rpm`);
    assert.ok(A.maxStep(swap.L) < Math.max(1.5 * A.maxStep(r.L), 0.02), `${name}: largest jump ${A.maxStep(swap.L).toFixed(3)} during the swap, ${A.maxStep(r.L).toFixed(3)} once settled`);
    if (tune === NA) assert.ok(Math.abs(tq / na - 1) < 0.08, `back to the unboosted torque: ${tq.toFixed(0)} vs ${na.toFixed(0)} N·m`);
    else assert.ok(tq > na * 1.2, `${name}: ${tq.toFixed(0)} N·m, ${na.toFixed(0)} without`);
  }
});

test('9j. the turbine muffles the tailpipe: less level and less rasp per unit of air', opt, t => {
  const sp = { exhaust: { variant: 'straight' } };
  const na = wot(I4, { ...NA, ...sp }, 4000), tb = wot(I4, { ...turbo(), ...sp }, 4000);
  const perAir = r => level(r) - 20 * Math.log10(r.avg.airflow_gps), rasp = r => A.bandShareDb(A.mid(r.L, r.R), B.FS, 1000, 4000);
  t.diagnostic(`level per unit of air: ${perAir(na).toFixed(1)} dB without, ${perAir(tb).toFixed(1)} dB with the turbo; 1-4 kHz share ${rasp(na).toFixed(1)} and ${rasp(tb).toFixed(1)} dB`);
  assert.ok(perAir(tb) < perAir(na) - 3, `${(perAir(na) - perAir(tb)).toFixed(1)} dB quieter per unit of air`);
  assert.ok(rasp(tb) < rasp(na) + 1, 'no more rasp than the unboosted engine');
});

test('9k. a catalogue turbo without a size makes its boost where the maker puts the torque', opt, () => {
  const early = { ...TI4, id: 'test-i4-early', rated: { ...TI4.rated, torque_rpm: 1800 } }, late = { ...TI4, id: 'test-i4-late', rated: { ...TI4.rated, torque_rpm: 4600 } };
  const at = (spec, rpm) => wot(spec, {}, rpm, { settle: 5 }).avg.boost_kPa;
  assert.ok(at(early, 2200) > 80, `early turbo: ${at(early, 2200).toFixed(0)} kPa at 2200 rpm`);
  assert.ok(at(late, 2200) < 60 && at(late, 5200) > 80, `late turbo: ${at(late, 2200).toFixed(0)} kPa at 2200 rpm, ${at(late, 5200).toFixed(0)} at 5200`);
  assert.ok(ES_features(), 'the kernel declares ES.features.induction');
});
function ES_features() { return !!(B.ES.features && B.ES.features.induction); }

// Issue #8: "stays above" = share of a 12 s standing start's samples over 1.10 x rated. Seeds 1-5: 0.0 % on all three (peak
// +7.5 % at most); main before the dynamic ceiling: Hellcat 23.6-24.7 %, WRX 16.3-17.6 %, ZL1 0.0 %. Bound 2 %, margin for seeds.
const PULL_IDS = ['dodge-challenger-srt-hellcat', 'chevrolet-camaro-zl1-lt4', 'subaru-wrx-fa24f'], PULL_OVER = 1.10, PULL_MAX = 0.02;
function ceilingPull(B, id) {
  const spec = B.specById(id), b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, brake: 0, pedal: 0 } });
  b.run(2.5); b.run(0.2, { brake: 1, runReset: 1 }); b.run(1, { pedal: 1, brake: 1 });   // as drive.test.js fullRun: floored on the brake
  const tr = b.run(12, { brake: 0 }).trace, rated = spec.rated.torque_Nm;
  const over = tr.filter(t => t.torque_Nm > PULL_OVER * rated).length / tr.length, peak = Math.max(...tr.map(t => t.torque_Nm));
  return { id, rated, over, peak, gears: new Set(tr.map(t => t.gear)).size, kmh: tr[tr.length - 1].speed_kmh };
}
const pullReady = !!(B.ES.features && B.ES.features.drive) && PULL_IDS.every(id => B.CATALOG.some(e => e.id === id));
test('9n. the stock torque ceiling holds through a full-throttle pull in the gears', !ready ? opt : pullReady ? opt : { skip: 'no drive mode, or a car missing from the catalogue' }, t => {
  const bad = [];
  for (const id of PULL_IDS) {
    const p = ceilingPull(B, id), say = `${id}: ${(p.over * 100).toFixed(1)} % of the pull above ${PULL_OVER} x ${p.rated} N·m, peak ${p.peak.toFixed(0)}, ${p.gears} gears, ${p.kmh.toFixed(0)} km/h`;
    t.diagnostic(say);
    if (p.gears < 3 || p.over > PULL_MAX) bad.push(say);
  }
  assert.ok(bad.length === 0, `torque stays above the ceiling (or the pull did not go through 3 gears):\n  - ${bad.join('\n  - ')}`);
});

// User report (2026-12-18): the boost stuttered at full throttle. Half the spread of the manifold pressure over 2 s at a held speed:
// 0.7 kPa at most on the 32 boosted cars; with tqKp at 4.5 these read 2.5 to 11.1 (the Chiron: 2.5, 5.5 and 11.1). Bound 2 kPa.
const HUNT = [['bugatti-chiron-w16', 5850], ['bugatti-chiron-w16', 6500], ['bugatti-chiron-w16', 6700], ['mecachrome-v634t-f2', 7450], ['mclaren-720s-m840t', 3850], ['koenigsegg-jesko', 7250], ['bmw-b58-m340i', 5000]].filter(h => B.CATALOG.some(e => e.id === h[0]));
test('9o. the torque ceiling does not make the boost hunt at a held speed', !ready ? opt : HUNT.length ? opt : { skip: 'none of the cars is in the catalogue' }, t => {
  const bad = [];
  for (const [id, rpm] of HUNT) {
    const mp = B.steady(B.specById(id), {}, { rpm, pedal: 1, settle: 5, seconds: 2 }).trace.map(x => x.map_kPa);
    const half = (Math.max(...mp) - Math.min(...mp)) / 2, say = `${id} at ${rpm} rpm: manifold pressure +/- ${half.toFixed(1)} kPa`;
    t.diagnostic(say);
    if (!(half < 2)) bad.push(say);
  }
  assert.ok(bad.length === 0, `the boost hunts under the torque ceiling:\n  - ${bad.join('\n  - ')}`);
});

// The user's own check (2026-12-16): « on entend pas le sifflement du supercharger de la H2 ».
const H2 = B.CATALOG.some(e => e.id === 'kawasaki-ninja-h2') ? B.specById('kawasaki-ninja-h2') : null;
test('9l. the Kawasaki H2: its blower whine stands out and stays locked to the crank', H2 ? opt : { skip: 'no H2 in the catalogue' }, () => {
  const mic = { controls: { mic: 'front' } };
  // Strongest narrow line (1 to 9 kHz) that the blower adds to the same engine without it.
  const best = rpm => {
    const on = wot(H2, {}, rpm, mic), off = wot(H2, NA, rpm, mic), pOn = A.powerSpectrum(A.mid(on.L, on.R), B.FS), pOff = A.powerSpectrum(A.mid(off.L, off.R), B.FS);
    let f = 0, gain = -Infinity;
    for (let c = 1000; c < 9000; c *= 1.01) { const d = A.dB(A.bandPower(pOn, c * 0.985, c * 1.015) / A.bandPower(pOff, c * 0.985, c * 1.015)); if (d > gain) { gain = d; f = c; } }
    return { f, gain, order: f / (rpm / 60), share: A.bandShareDb(A.mid(on.L, on.R), B.FS, f * 0.97, f * 1.03), blower: on.avg.blower_rpm };
  };
  const a = best(8000), b = best(11000), say = x => `${x.f.toFixed(0)} Hz (order ${x.order.toFixed(1)}, +${x.gain.toFixed(1)} dB, ${x.share.toFixed(1)} dB of the signal, blower ${x.blower.toFixed(0)} rpm)`;
  assert.ok(a.gain > 10 && b.gain > 10, `a line the blower adds: ${say(a)} at 8000 rpm, ${say(b)} at 11000 rpm`);
  assert.ok(Math.abs(a.order / b.order - 1) < 0.04, `locked to the crank: ${say(a)} then ${say(b)}`);
  assert.ok(b.share > -25 && b.share <= -8, `heard at the front microphone without leading the signal (-25 to -8 dB): ${say(b)}`);
});

// Measured before the fix (Golf GTI, front microphone): at idle a 2.7 kHz blade-pass tone held -3.6 dB of the whole
// signal, at full load the shaft line held -7.2 dB, and an atmospheric blow-off valve came out 20 dB(A) above full load.
const GTI = B.CATALOG.some(e => e.id === 'vw-golf-gti-mk7') ? B.specById('vw-golf-gti-mk7') : null;
test('9m. the whistle keeps its place: silent at idle, discreet at full load, a vent no louder than the engine', GTI ? opt : { skip: 'no Golf GTI in the catalogue' }, t => {
  const bad = [], ok = (cond, msg) => { if (!cond) bad.push(msg); }, IK = B.ES.IK, blades = IK.blades || 6;
  const dbA = r => A.levelDbA(A.mid(r.L, r.R), B.FS), hi = Math.round(0.85 * GTI.redline);
  // the same run with the whistle sources off (every ES.IK level named w + capital): tells the whistle from an engine order
  const muted = fn => { const old = {}; for (const k in IK) if (/^w[A-Z]/.test(k) && typeof IK[k] === 'number') { old[k] = IK[k]; IK[k] = 0; } try { return fn(); } finally { Object.assign(IK, old); } };
  // strongest line the whistle adds (shaft and blade pass, 1 kHz and up, 3 % wide), against the whole signal
  const tone = fn => {
    const on = fn(), off = muted(fn), f = B.mean(on.trace.map(x => ({ f: x.turbo_rpm[0] / 60 })), 'f');
    const db = Math.max(-99, ...[f, blades * f].filter(h => h >= 1000 && h < 20000 && line(on, h) > line(off, h) + 3).map(h => line(on, h)));
    return { f, db, added: dbA(on) - dbA(off) };
  };
  const say = (what, x) => `${what}: shaft at ${x.f.toFixed(0)} Hz, the whistle's strongest line holds ${x.db.toFixed(1)} dB of the signal and adds ${x.added.toFixed(1)} dB(A)`;
  for (const mic of ['front', 'chase', 'rear', 'cabin']) {
    const idle = tone(() => { const b = B.open(GTI, {}, { controls: { ...flat, mic } }); b.run(4); return b.run(2); });
    const light = tone(() => B.steady(GTI, {}, { rpm: 3000, pedal: 0.2, settle: 3, seconds: 1.5, controls: { ...flat, mic } }));
    const full = tone(() => wot(GTI, {}, hi, { controls: { mic } }));
    t.diagnostic(`${mic}: ${say('idle', idle)}; ${say('light load', light)}; ${say('full load', full)}`);
    ok(idle.db <= -25 && idle.added <= 1, say(`${mic} microphone, idle (a turbo is not heard at idle: -25 dB and +1 dB(A) at most)`, idle));
    ok(light.db <= -25 && light.added <= 1, say(`${mic} microphone, 3000 rpm light load (-25 dB and +1 dB(A) at most)`, light));
    ok(full.db <= -18 && (full.db >= -35 || mic === 'rear' || mic === 'cabin'), say(`${mic} microphone, full load, stock intake (heard, never leading: -35 to -18 dB)`, full));
  }
  const front = { controls: { mic: 'front' } }, open = tone(() => wot(GTI, { intake: 'open' }, hi, front));
  ok(open.db <= -8 && open.db >= -30, say('open intake, front microphone, full load (-30 to -8 dB)', open));
  // lift-off from settled boost at 4000 rpm: the half second before, then the half second after
  for (const bov of ['recirc', 'atmo', 'none']) {
    const b = B.open(GTI, { induction: GTI.induction.map(u => ({ ...u, bov })) }, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 4000, pedal: 1 } });
    b.run(2.5); const before = b.run(0.5), after = b.run(0.5, { pedal: 0 }), high = A.bandShareDb(A.mid(after.L, after.R), B.FS, 4000, 10000, 30, 23900), jump = dbA(after) - dbA(before);
    t.diagnostic(`lift-off, valve ${bov}: ${jump.toFixed(1)} dB(A) against full load, 4-10 kHz holds ${high.toFixed(1)} dB`);
    if (bov === 'recirc') ok(high <= -12, `lift-off, recirculating valve: 4-10 kHz holds ${high.toFixed(1)} dB of the signal (-12 at most)`);
    if (bov === 'atmo') ok(jump <= 10, `lift-off, valve to atmosphere: the vent is ${jump.toFixed(1)} dB(A) above the engine at full load (10 at most)`);
    if (bov === 'none') ok(jump <= 0, `lift-off, no valve: ${jump.toFixed(1)} dB(A) above the engine at full load (never louder)`);
  }
  assert.ok(bad.length === 0, `${bad.length} check(s) failed:\n  - ${bad.join('\n  - ')}`);
});

test('9p. the Kawasaki H2 spins at its 9.2:1 ratio with 6/12-blade spectral peaks and valveless lift-off chirp', H2 ? opt : { skip: 'no H2 in the catalogue' }, t => {
  const mic = { controls: { mic: 'front' } };
  const on8 = wot(H2, {}, 8000, mic), off8 = wot(H2, NA, 8000, mic);
  const on11 = wot(H2, {}, 11000, mic), off11 = wot(H2, NA, 11000, mic);
  // 9.2: Kawasaki 2015 press kit (data/engines.js sources); +/- 0.05: estimate (the ratio is exact in the kernel)
  const ratio8 = on8.avg.blower_rpm / 8000, ratio11 = on11.avg.blower_rpm / 11000;
  assert.ok(Math.abs(ratio8 - 9.2) < 0.05 && Math.abs(ratio11 - 9.2) < 0.05, `impeller ratio ${ratio8.toFixed(2)} / ${ratio11.toFixed(2)} for 9.2:1`);
  const gainAt = (on, off, f) => A.dB(A.bandPower(A.powerSpectrum(A.mid(on.L, on.R), B.FS), f * 0.985, f * 1.015) / A.bandPower(A.powerSpectrum(A.mid(off.L, off.R), B.FS), f * 0.985, f * 1.015));
  const f8 = on8.avg.blower_rpm / 60, f11 = on11.avg.blower_rpm / 60;
  const g1_8 = gainAt(on8, off8, f8), g6_8 = gainAt(on8, off8, 6 * f8), g12_8 = gainAt(on8, off8, 12 * f8), g6_11 = gainAt(on11, off11, 6 * f11);
  t.diagnostic(`8000 rpm: 1x(${f8.toFixed(0)} Hz) +${g1_8.toFixed(1)} dB, 6x(${(6 * f8).toFixed(0)} Hz) +${g6_8.toFixed(1)} dB, 12x(${(12 * f8).toFixed(0)} Hz) +${g12_8.toFixed(1)} dB; 11000 rpm: 6x(${(6 * f11).toFixed(0)} Hz) +${g6_11.toFixed(1)} dB`);
  // +15 / +12 / +15 / +20 dB over the same engine without the blower: estimates, no reference recording yet (#16);
  // 6x and 12x are the press kit's 6 blades at the tip and 12 at the base
  assert.ok(g1_8 > 15 && g6_8 > 12 && g12_8 > 15 && g6_11 > 20,`blade-pass peaks too weak: 1x +${g1_8.toFixed(1)}, 6x +${g6_8.toFixed(1)} / +${g6_11.toFixed(1)}, 12x +${g12_8.toFixed(1)} dB`);
  // valveless lift-off chirp vs recirculating BOV at 11 000 rpm
  const liftRun = tune => {
    const b = B.open(H2, tune, { controls: { ...flat, mic: 'front', loadMode: 'hold', holdRpm: 11000, pedal: 1 } });
    b.run(2.5); b.run(0.4); return b.run(0.35, { pedal: 0 });
  };
  const chirp = liftRun({}), recirc = liftRun({ induction: [{ ...H2.induction[0], bov: 'recirc' }] });
  const pChirp = A.bandPower(A.powerSpectrum(A.mid(chirp.L, chirp.R), B.FS), 1400, 9000);
  const pRecirc = A.bandPower(A.powerSpectrum(A.mid(recirc.L, recirc.R), B.FS), 1400, 9000);
  const delta = A.dB(pChirp / pRecirc), pk = A.stats(chirp.L).peak;
  t.diagnostic(`lift-off 1.4-9 kHz: valveless +${delta.toFixed(1)} dB over recirc, peak ${pk.toFixed(3)}`);
  // +3 dB over recirc: estimate (the chirp is a by-ear report, not measured); peak 0.8: estimate, headroom under full scale
  assert.ok(delta > 3 && pk < 0.8,`lift-off chirp +${delta.toFixed(1)} dB over recirc, peak ${pk.toFixed(3)}`);
});
