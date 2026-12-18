'use strict';
// Stage 2 parts on their own (docs/PHYSIQUE.md §11): no network, a charge volume and an engine pump stand in.
const test = require('node:test');
const assert = require('node:assert');
const { loadParts } = require('./util.js');
const ES = loadParts(['const.js', 'dsp.js', 'orifice.js', 'induction.js']), K = ES.K, IK = ES.IK, L = ES.inductionLaws;
const RPM = Math.PI / 30, FS = 48000, DT = 1 / FS;

const I4 = { id: 't-i4', displacement_cc: 1998, bore: 86, stroke: 86, cylinders: 4, redline: 7000, induction: [],
  rated: { power_kW: 185, power_rpm: 5800, torque_Nm: 350, torque_rpm: 2600 } };
const turbo = (o = {}) => ({ induction: [{ type: 'turbo', count: 1, boost_kPa: 100, size: 0.5, ...o }] });
const one = (spec, tune) => ES.buildInduction(spec, tune).units[0];

test('build: reference speeds, inertia, size from the rated torque speed, derived boost', () => {
  assert.strictEqual(one(I4, turbo({ size: 0 })).nRef, 185000);
  assert.strictEqual(one(I4, turbo({ size: 1 })).nRef, 100000);
  const u = one(I4, turbo());
  assert.ok(IK.cap === 1.3 && Math.abs(u.omegaCap / u.omegaRef - IK.cap) < 1e-12 && u.J > IK.Jsmall && u.J < IK.Jbig);
  // catalogue entry without a size: (2600/7000 - 0.18)/0.6
  const cat = one({ ...I4, induction: [{ type: 'turbo', count: 1, boost_kPa: 100 }] }, {});
  assert.ok(Math.abs(cat.size - (2600 / 7000 - 0.18) / 0.6) < 1e-12, `size ${cat.size}`);
  // a catalogue figure marked estimated is replaced by the rated-torque rule; a tune figure is kept
  const est = one({ ...I4, induction: [{ type: 'turbo', count: 1, boost_kPa: 20 }], estimated: ['boost_kPa'] }, {});
  const pr = Math.min(3.5, Math.max(1.2, 1.08 * 4 * Math.PI * 350 / 1.998e-3 / 12.5e5));
  assert.ok(Math.abs(est.boost_kPa - (pr - 1) * K.P0 / 1000) < 1e-9 && est.boost_kPa > 60, `derived ${est.boost_kPa}`);
  assert.strictEqual(one({ ...I4, estimated: ['boost_kPa'] }, turbo({ boost_kPa: 80 })).boost_kPa, 80);
  assert.strictEqual(one(I4, { induction: [{ type: 'turbo', count: 2, arrangement: 'sequential', boost_kPa: 90 }] }).arrangement, 'sequential');
  assert.strictEqual(one(I4, { induction: [{ type: 'turbo', count: 3, arrangement: 'sequential', boost_kPa: 90 }] }).arrangement, 'parallel');
  assert.strictEqual(one(I4, { induction: [{ type: 'turbo', count: 1, arrangement: 'twin-scroll', boost_kPa: 90 }] }).arrangement, 'single');
  assert.throws(() => ES.buildInduction(I4, { induction: [{ type: 'jet' }] }), /unknown type/);
  assert.deepStrictEqual(ES.buildInduction(I4, {}).units, []);
  assert.doesNotThrow(() => JSON.stringify(ES.buildInduction(I4, turbo())));
});

test('compressor map: PR_max(w) and no flow past it', () => {
  const u = one(I4, turbo());
  assert.ok(Math.abs(L.compFlow(u, u.omegaRef, 1) - u.mRef) < 1e-12, 'full flow at PR 1');
  assert.strictEqual(L.compFlow(u, u.omegaRef, 2.5), 0, 'PR_max(w_ref) = PR_ref');
  assert.strictEqual(L.compFlow(u, u.omegaRef, 3), 0);
  assert.strictEqual(L.compFlow(u, 0.5 * u.omegaRef, 1 + 1.5 * 0.25), 0, 'PR_max(w_ref/2) = 1.375');
  assert.ok(L.compFlow(u, 0.5 * u.omegaRef, 1.3) > 0);
  const w = L.equilibriumOmega(u, 2, 0.05);
  assert.ok(Math.abs(L.compFlow(u, w, 2) - 0.05) < 1e-9, 'equilibrium speed delivers the flow');
});

test('turbine area: the turbo holds the target from x * m_nom, not below', () => {
  for (const size of [0.2, 0.5, 0.9]) {
    const u = one(I4, turbo({ size })), m = u.x * u.mNom, mt = IK.exhPerAir * m;
    const need = flow => { const w = L.equilibriumOmega(u, u.PRt, flow); return L.compressorPower(flow, K.T0, u.PRt) + u.fric * w * w; };
    const give = flow => { const g = IK.exhPerAir * flow; return L.turbinePower(g, 1100, L.upstreamFor(u.At, g, 1100, K.P0), K.P0); };
    assert.ok(Math.abs(give(m) / need(m) - 1) < 0.01, `size ${size}: balance at x*m_nom ${(give(m) / need(m)).toFixed(4)}`);
    assert.ok(give(0.8 * m) < need(0.8 * m), `size ${size}: below x*m_nom the turbine cannot hold the target`);
    assert.ok(mt > 0 && u.At > 0);
  }
  assert.ok(one(I4, turbo({ size: 0.2 })).At < one(I4, turbo({ size: 0.9 })).At, 'a small turbo chokes the exhaust more');
});

// Charge volume + engine pump + turbine orifice: enough loop to spool, hold the target and open the wastegate.
const IO = ES.INDUCTION_IO;
// One turbo sample through the io array; returns io (read with IO.*).
function T(ind, k, Pin, Pout, mExh, Tup, PtUp, PtDown) {
  const io = ind.io; io[IO.Pin] = Pin; io[IO.Pout] = Pout; io[IO.mExh] = mExh; io[IO.Tup] = Tup; io[IO.PtUp] = PtUp; io[IO.PtDown] = PtDown;
  ind.turbo(k); return io;
}
function W(ind, PR, mdotC) { ind.io[IO.PR] = PR; ind.io[IO.mdotC] = mdotC; ind.whistle(0); return ind.io[IO.whistle]; }
function Bl(ind, wCrank, Pin, Tin, Pout) { const io = ind.io; io[IO.Pin] = Pin; io[IO.Pout] = Pout; io[IO.wCrank] = wCrank; io[IO.Tin] = Tin; ind.blower(); return io; }

function loop(tune, { rpm = 4000, seconds = 4, start, fs = FS } = {}) {
  const DT = 1 / fs, ic = ES.buildInduction(I4, tune), ind = ES.createInduction(ic, 7, fs), V = 2.5e-3, vd = ic.vd, T0 = 320;
  let P = K.P0; const out = [];
  if (start) ind.setOmega(0, start(ind));
  let cda = ind.unit(0).At;
  for (let n = 0; n < seconds * fs; n++) {
    const mEng = P / (K.R * T0) * vd * rpm / 120 * 0.9, mEx = IK.exhPerAir * mEng;
    const o = T(ind, 0, K.P0, P, mEx, 1100, L.upstreamFor(cda, mEx, 1100, K.P0), K.P0);
    cda = o[IO.cda];
    P += K.R * T0 / V * (o[IO.mdotC] - mEng) * DT;
    if (n % Math.round(fs / 100) === 0) out.push({ t: n * DT, boost: (P - K.P0) / 1000, w: o[IO.omega], frac: o[IO.frac] });
  }
  return out;
}

test('shaft and wastegate: spools, holds the target, a big turbo is slower; speed floored and capped', () => {
  const t80 = tr => { const s = tr.find(x => x.boost > 80); return s ? s.t : Infinity; };
  const small = loop(turbo({ size: 0.2 })), big = loop(turbo({ size: 0.5 })), slow = loop(turbo({ size: 0.2 }), { fs: 44100 });
  const end = small[small.length - 1];
  assert.ok(Math.abs(end.boost / 100 - 1) < 0.1, `boost held at ${end.boost.toFixed(1)} kPa`);
  assert.ok(end.frac < 0.9, `wastegate open at the target: turbine share ${end.frac.toFixed(2)}`);
  assert.ok(t80(small) > 0.05 && isFinite(t80(big)) && t80(big) > t80(small) * 1.3, `80 kPa after ${t80(small).toFixed(2)} s (size 0.2), ${t80(big).toFixed(2)} s (size 0.5)`);
  assert.ok(Math.abs(t80(slow) / t80(small) - 1) < 0.05, `same spool at 44.1 kHz: ${t80(slow).toFixed(3)} s`);
  // a request above 250 kPa resolves to 250 (the page shows the resolved value); finite, the shaft never passes the cap
  const uh = one(I4, turbo({ boost_kPa: 400, size: 0.5 }));
  assert.ok(uh.boost_kPa === 250, `400 kPa asked, ${uh.boost_kPa} kPa resolved`);
  const hi = loop(turbo({ boost_kPa: 400, size: 0.5 }), { rpm: 6500, seconds: 3 }), last = hi[hi.length - 1];
  assert.ok(isFinite(uh.At) && uh.At > 0 && hi.every(x => isFinite(x.boost) && x.w <= uh.omegaCap * (1 + 1e-9)), '250 kPa target: finite, under the cap');
  assert.ok(last.boost < 250 * 1.1, `250 kPa target: ${last.boost.toFixed(0)} kPa`);
  // no exhaust: the shaft winds down to turbo idle and stays there
  const ic = ES.buildInduction(I4, turbo()), ind = ES.createInduction(ic, 1), u = ind.unit(0);
  ind.setOmega(0, 1.2 * u.omegaIdle);
  for (let n = 0; n < 20 * FS; n++) T(ind, 0, K.P0, K.P0, 0, 300, K.P0, K.P0);
  assert.ok(Math.abs(ind.omega(0) / u.omegaIdle - 1) < 1e-9, 'floored at turbo idle');
  // huge exhaust flow, wastegate shut: capped at IK.cap N_ref
  for (let n = 0; n < 2 * FS; n++) T(ind, 0, K.P0, K.P0, 1, 1300, 5 * K.P0, K.P0);
  assert.ok(Math.abs(ind.omega(0) / u.omegaCap - 1) < 1e-9, 'capped at IK.cap N_ref');
});

test('twin turbos differ by a few per cent', () => {
  const ind = ES.createInduction(ES.buildInduction(I4, turbo({ count: 2 })), 1);
  assert.strictEqual(ind.turbos, 2);
  const r = ind.turbineArea(0) / ind.turbineArea(1);
  assert.ok(r > 1.02 && r < 1.06, `turbine areas ${r.toFixed(3)}`);
  const t = { turbo_rpm: [] }; ind.telemetry(t);
  assert.strictEqual(t.turbo_rpm.length, 2); assert.strictEqual(t.blower_rpm, 0);
});

test('three and four turbos: one shaft each, m_ref split per turbo, areas within the same spread; bad splits refused', () => {
  const m1 = one(I4, turbo()).mRef, pair = one(I4, turbo({ count: 2 }));
  for (const n of [3, 4]) {
    const ic = ES.buildInduction(I4, turbo({ count: n })), u = ic.units[0], ind = ES.createInduction(ic, 1);
    assert.strictEqual(u.count, n); assert.strictEqual(u.arrangement, 'parallel');
    assert.ok(Math.abs(u.mRef * n / m1 - 1) < 1e-12, `m_ref x ${n}: ${u.mRef * n} vs ${m1}`);
    const d = Math.sqrt(2 / n);   // wheel scaled from the pair's: speed / d, inertia x d^5
    assert.ok(Math.abs(u.nRef * d / pair.nRef - 1) < 1e-12 && Math.abs(u.J / (pair.J * d ** 5) - 1) < 1e-12, `wheel of ${n}: n_ref ${u.nRef}, J ${u.J}`);
    assert.strictEqual(ind.turbos, n); assert.strictEqual(ind.shafts, n);
    const a = []; for (let k = 0; k < n; k++) a.push(ind.turbineArea(k));
    for (let k = 1; k < n; k++) assert.ok(a[k] < a[k - 1], `areas fall: ${a}`);
    assert.ok(Math.abs(a[0] / a[n - 1] - 1.025 / 0.975) < 1e-12, `end areas ${a[0] / a[n - 1]}`);
    const t = { turbo_rpm: [] }; ind.telemetry(t); assert.strictEqual(t.turbo_rpm.length, n);
  }
  assert.strictEqual(one(I4, turbo({ count: 5 })).count, 1, 'other counts still read as one');
  // groups come from the layout: the full kernel builds them
  const FULL = require('../../src/core/index.js'), LAYOUTS = require('../../data/layouts.js'), F = require('./fixtures.js');
  const cfg = (spec, n) => FULL.buildConfig({ ...spec, induction: [{ type: 'turbo', count: n, boost_kPa: 80 }] }, {}, LAYOUTS);
  const e = cfg(F.V8, 4).exhaust;
  assert.strictEqual(e.groups.length, 4); assert.deepStrictEqual(e.groups.map(g => g.length), [2, 2, 2, 2]);
  assert.deepStrictEqual(e.branches.map(b => b[0].unit), [0, 1, 2, 3], 'one turbine per group');
  assert.strictEqual(e.merge, 'pair', '4 parallel turbos on dual exhaust merge in pairs by bank');
  assert.strictEqual(e.tips, 2, 'pair-merged quad exhaust has 2 rear tips');
  assert.strictEqual(cfg(F.I4, 4).exhaust.groups.length, 4);
  assert.throws(() => cfg(F.V8, 3), /3 turbos need each bank to split into equal groups/);
  assert.throws(() => cfg(F.I4, 3), /3 turbos need each bank/);
});

test('sequential staging: primary spools early while secondary idles, smooth ramp across threshold, 4-shaft spread >= 0.2%, Chiron power & spool', () => {
  const s2 = one(I4, { induction: [{ type: 'turbo', count: 2, arrangement: 'sequential', stage_rpm: 3800, boost_kPa: 100 }] });
  assert.strictEqual(s2.arrangement, 'sequential');
  assert.strictEqual(s2.stageRpm, 3800);
  assert.ok(s2.stageLo < 3800 && s2.stageHi > 3800, `stage window ${s2.stageLo}..${s2.stageHi}`);
  const ind2 = ES.createInduction({ units: [s2] }, 1);
  assert.strictEqual(ind2.isSecondary(0), false); assert.strictEqual(ind2.isSecondary(1), true);
  // standalone: with stage = 0, secondary orifice is shut, compressor flow & whistle are 0, shaft stays at idle
  ind2.io[IO.stage] = 0;
  const o0 = T(ind2, 1, K.P0, 2 * K.P0, 0, 1100, 2 * K.P0, K.P0);
  assert.strictEqual(o0[IO.cda], 0, 'secondary exhaust orifice shut when stage = 0');
  assert.strictEqual(o0[IO.mdotC], 0, 'secondary compressor flow zero when stage = 0');
  ind2.io[IO.PR] = 2; ind2.io[IO.mdotC] = 0.05; ind2.whistle(1);
  assert.strictEqual(ind2.io[IO.whistle], 0, 'secondary whistle silent when stage = 0');
  ind2.io[IO.stage] = 1;
  const o1 = T(ind2, 1, K.P0, 1.2 * K.P0, 0.2, 1100, 2 * K.P0, K.P0);
  assert.ok(o1[IO.cda] > 0 && o1[IO.Pt] > 0, 'secondary opens and extracts turbine power when stage = 1');

  // full kernel: Chiron (4-turbo sequential) & Veyron (4-turbo parallel, pair-merged)
  const B = require('../../tools/lib/bench.js'), A = require('../../tools/lib/analysis.js');
  const CH = B.specById('bugatti-chiron-w16'), VEY = B.specById('bugatti-veyron-w16'), SUP = B.specById('toyota-supra-a80-2jz');
  const cfgCh = B.ES.buildConfig(CH, {}, B.LAYOUTS), cfgSup = B.ES.buildConfig(SUP, {}, B.LAYOUTS);
  assert.strictEqual(cfgCh.exhaust.groups.length, 2); assert.strictEqual(cfgCh.exhaust.tips, 2);
  assert.strictEqual(cfgCh.exhaust.branches[0][0].t, 'seqTurbine'); assert.strictEqual(cfgCh.exhaust.branches[1][0].t, 'seqTurbine');
  assert.strictEqual(cfgSup.exhaust.tips, 1); assert.strictEqual(cfgSup.exhaust.tail[0].t, 'seqTurbine');

  const meanShafts = r => [0, 1, 2, 3].map(k => B.mean(r.trace.map(x => ({ v: x.turbo_rpm[k] })), 'v'));
  const minGapPct = arr => {
    const s = arr.slice().sort((a, b) => a - b);
    let m = Infinity; for (let i = 1; i < s.length; i++) m = Math.min(m, (s[i] / s[i - 1] - 1) * 100);
    return m;
  };
  // Chiron below threshold (2000 rpm): primaries spooled & making boost, secondaries idling
  const lo = B.steady(CH, {}, { rpm: 2000, pedal: 1, settle: 4, seconds: 0.5 });
  const shLo = meanShafts(lo);
  assert.ok(shLo[0] > 100000 && shLo[1] > 100000, `Chiron primaries spooled at 2000 rpm: ${shLo.map(Math.round)}`);
  assert.ok(shLo[2] < 40000 && shLo[3] < 40000, `Chiron secondaries idling at 2000 rpm: ${shLo.map(Math.round)}`);
  assert.ok(lo.avg.boost_kPa > 90 && lo.avg.torque_Nm > 1350, `Chiron low-end spool: ${lo.avg.boost_kPa.toFixed(0)} kPa, ${lo.avg.torque_Nm.toFixed(0)} Nm`);

  // Smooth transition across the staging band (read from the config): no click/step, secondaries stage in cleanly
  const uCh = cfgCh.induction[0], r0 = Math.floor(uCh.stageLo / 100) * 100 - 300, r1 = Math.ceil(uCh.stageHi / 100) * 100 + 300;
  const b = B.open(CH, {}, { controls: { loadMode: 'hold', holdRpm: r0, pedal: 1, dynamics: 0 } });
  b.run(3);
  const pre = b.run(0.4);
  let rampMaxStep = 0, rampNonFinite = 0;
  for (let rpm = r0 + 100; rpm <= r1; rpm += 100) {
    const seg = b.run(0.15, { holdRpm: rpm });
    rampMaxStep = Math.max(rampMaxStep, A.maxStep(seg.L));
    rampNonFinite += A.stats(seg.L).nonFinite;
  }
  b.run(1.5, { holdRpm: 4500 });
  const post = b.run(0.4), shPost = meanShafts(post);
  assert.strictEqual(rampNonFinite, 0, 'staging ramp stays finite');
  assert.ok(shPost[2] > 120000 && shPost[3] > 120000, `Chiron secondaries staged in at 4500 rpm: ${shPost.map(Math.round)}`);
  assert.ok(rampMaxStep < Math.max(2.0 * Math.max(A.maxStep(pre.L), A.maxStep(post.L)), 0.02),
    `staging ramp click-free: ramp maxStep ${rampMaxStep.toFixed(4)} vs steady ${Math.max(A.maxStep(pre.L), A.maxStep(post.L)).toFixed(4)}`);

  // Chiron rated power (6700 rpm) & 4-shaft separation >= 0.2%
  const hi = B.steady(CH, {}, { rpm: 6700, pedal: 1, settle: 4, seconds: 0.5 });
  const shHi = meanShafts(hi), gapHi = minGapPct(shHi);
  assert.ok(Math.abs(hi.avg.power_kW / CH.rated.power_kW - 1) < 0.015, `Chiron rated power ${hi.avg.power_kW.toFixed(0)}/${CH.rated.power_kW} kW`);
  assert.ok(gapHi >= 0.2, `Chiron 4-shaft spread at 6700 rpm: ${shHi.map(Math.round)} (min gap ${gapHi.toFixed(2)}%)`);

  // Veyron 4-shaft separation >= 0.2% at 2500 rpm (previously 0.03%)
  const v25 = B.steady(VEY, {}, { rpm: 2500, pedal: 1, settle: 4, seconds: 0.5 });
  const shVey = meanShafts(v25), gapVey = minGapPct(shVey);
  assert.ok(gapVey >= 0.2, `Veyron 4-shaft spread at 2500 rpm: ${shVey.map(Math.round)} (min gap ${gapVey.toFixed(2)}%)`);
});

test('four turbos: shaft speeds spread over +/-IK.detune; Veyron rated power; four reach the boost earlier than two', () => {
  // IK.detune is the shaft-speed spread between the turbos of one engine: equilibrium speeds span (1 + d) / (1 - d)
  const ind = ES.createInduction(ES.buildInduction(I4, turbo({ count: 4 })), 1), w = [0, 1, 2, 3].map(q => ind.equilibriumOmega(q, 1.8, 0.02));
  const span = Math.max(...w) / Math.min(...w);
  assert.ok(Math.abs(span / ((1 + IK.detune) / (1 - IK.detune)) - 1) < 1e-9, `equilibrium speeds span ${span}`);
  const two = ES.createInduction(ES.buildInduction(I4, turbo({ count: 2 })), 1);
  assert.strictEqual(two.equilibriumOmega(0, 1.8, 0.02), two.equilibriumOmega(1, 1.8, 0.02), 'two turbos: no speed spread');

  const B = require('../../tools/lib/bench.js'), V = B.specById('bugatti-veyron-w16');
  const r = B.steady(V, {}, { rpm: V.rated.power_rpm, pedal: 1, settle: 4, seconds: 0.5 });
  assert.ok(Math.abs(r.avg.power_kW / V.rated.power_kW - 1) < 0.015, `Veyron rated power ${r.avg.power_kW.toFixed(1)}/${V.rated.power_kW} kW`);
  // "reached": time from a throttle step 0 -> 1 at a held 2500 rpm (above the rated torque speed, 2200) to 90 % of the
  // target boost; the same resolved target on both, entered as tunes so neither derives its own
  const X = B.ES.buildConfig(V, {}, B.LAYOUTS).induction[0].boost_kPa;
  const t90 = count => {
    const b = B.open(V, { induction: [{ type: 'turbo', count, arrangement: 'parallel', boost_kPa: X }] }, { controls: { loadMode: 'hold', holdRpm: 2500, pedal: 0 } });
    b.run(3);
    const tr = b.run(3, { pedal: 1 }).trace, i = tr.findIndex(x => x.boost_kPa >= 0.9 * X);
    return i < 0 ? Infinity : i * 4 * B.BLOCK / B.FS;
  };
  const t4 = t90(4), t2 = t90(2);
  assert.ok(isFinite(t4) && t4 < t2, `90 % of ${X.toFixed(1)} kPa after ${t4.toFixed(3)} s with four, ${t2.toFixed(3)} s with two`);
});

test('Supra sequential staging: the secondary carries no flow under the staging speed, both turbos share it above', () => {
  const B = require('../../tools/lib/bench.js'), S = B.specById('toyota-supra-a80-2jz'), u = B.ES.buildConfig(S, {}, B.LAYOUTS).induction[0];
  assert.strictEqual(u.arrangement, 'sequential'); assert.ok(u.stageLo > 3000 && u.stageHi < 5000, `staging ${u.stageLo}..${u.stageHi} rpm`);
  // unit level, on the Supra's own resolved unit: stage 0 shuts the secondary's turbine and compressor, stage 1 lets it flow
  const ind = ES.createInduction({ units: [u] }, 1);
  ind.setOmega(1, u.omegaRef);
  ind.io[IO.stage] = 0;
  let o = T(ind, 1, K.P0, 1.3 * K.P0, 0.1, 1100, 1.6 * K.P0, K.P0);
  assert.ok(o[IO.cda] === 0 && o[IO.mdotC] === 0, `stage 0: secondary cda ${o[IO.cda]}, flow ${o[IO.mdotC]}`);
  ind.io[IO.stage] = 1;
  o = T(ind, 1, K.P0, 1.3 * K.P0, 0.1, 1100, 1.6 * K.P0, K.P0);
  assert.ok(o[IO.cda] > 0 && o[IO.mdotC] > 0, `stage 1: secondary cda ${o[IO.cda]}, flow ${o[IO.mdotC]}`);
  // kernel: under the staging speed the secondary shaft stays at turbo idle; above it, both shafts spin within 20 % of each other
  const sh = rpm => { const r = B.steady(S, {}, { rpm, pedal: 1, settle: 3, seconds: 0.5 }); return [0, 1].map(k => B.mean(r.trace.map(x => ({ v: x.turbo_rpm[k] })), 'v')); };
  const lo = sh(3000), hi = sh(5000), idle = u.omegaIdle / (Math.PI / 30);
  assert.ok(lo[0] > 3 * idle && lo[1] < 1.05 * idle, `3000 rpm: primary ${lo[0].toFixed(0)}, secondary ${lo[1].toFixed(0)} rpm (idle ${idle.toFixed(0)})`);
  assert.ok(hi[1] > 3 * idle && Math.abs(hi[1] / hi[0] - 1) < 0.2, `5000 rpm: primary ${hi[0].toFixed(0)}, secondary ${hi[1].toFixed(0)} rpm`);
});

test('whistle: shaft line follows the shaft, blade pass fades out between 8 and 16 kHz, silent at PR 1', () => {
  const ind = ES.createInduction(ES.buildInduction(I4, turbo()), 3), u = ind.unit(0);
  const run = (fShaft, PR, n = FS / 2) => {
    ind.setOmega(0, fShaft * 2 * Math.PI); const x = new Float64Array(n);
    for (let i = 0; i < n; i++) x[i] = W(ind, PR, 0);
    return x;
  };
  const peak = x => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  const lvl = u.mRef;   // (PR - 1) = 1
  // blade pass at 6 x 2700 = 16.2 kHz: only the shaft sine is left (2700 Hz is under the 1.18 N_ref cap)
  let x = run(2700, 2);
  assert.ok(Math.abs(peak(x) / (IK.wS * lvl) - 1) < 1e-3, 'blade pass silent above 16 kHz');
  let zc = 0; for (let i = 1; i < x.length; i++) if (x[i - 1] < 0 && x[i] >= 0) zc++;
  assert.ok(Math.abs(zc / 0.5 / 2700 - 1) < 0.01, `shaft line at ${(zc / 0.5).toFixed(0)} Hz`);
  x = run(1000, 2);   // blade pass at 6 kHz: full
  assert.ok(peak(x) > IK.wS * lvl * 1.3, 'blade pass present under 8 kHz');
  assert.strictEqual(peak(run(1000, 1)), 0, 'no whistle without pressure ratio');
  // same seed, same samples (the hiss uses the seeded generator)
  const a = ES.createInduction(ES.buildInduction(I4, turbo()), 9), b = ES.createInduction(ES.buildInduction(I4, turbo()), 9);
  for (let i = 0; i < 1000; i++) assert.strictEqual(W(a, 1.8, 0.1), W(b, 1.8, 0.1));
});

test('blowers: locked to the crank, sized by the target, lobe pulsation, torque to drive', () => {
  const blow = kind => ES.buildInduction(I4, { induction: [{ type: 'supercharger', kind, boost_kPa: 60 }] }).units[0];
  const r = blow('roots');
  // stage 2 measured the rule on the network (V8, 60 kPa at 4000 rpm: 38 kPa at 0.55 Vd): 0.57 Vd and the leak made up for
  assert.ok(Math.abs(r.Vc * r.ratio / (0.57 * 1.998e-3 * (1 + 60000 / K.P0) / (1 - IK.leak.roots)) - 1) < 1e-12, 'V_c r = 0.57 Vd (1 + target/P0) / (1 - leak)');
  const ind = ES.createInduction({ units: [r] }, 1), w = 3000 * RPM;
  let sum = 0, n = 0, mx = -Infinity, mn = Infinity;
  for (let i = 0; i < FS / 10; i++) { const m = Bl(ind, w, K.P0, K.T0, K.P0)[IO.bMdot]; sum += m; n++; mx = Math.max(mx, m); mn = Math.min(mn, m); }
  const mean = K.P0 / (K.R * K.T0) * r.Vc * r.ratio * 3000 / 60 * IK.blowerFill;
  assert.ok(Math.abs(sum / n / mean - 1) < 0.01, 'displacement flow at PR 1');
  assert.ok(Math.abs((mx - mn) / 2 / mean - IK.depth.roots) < 0.01, 'Roots pulsation depth');
  const t = {}; ind.telemetry(t);
  assert.ok(Math.abs(t.blower_rpm / 3000 - r.ratio) < 1e-9 && t.turbo_rpm.length === 0, 'fixed drive ratio');
  const loaded = Bl(ind, w, K.P0, K.T0, K.P0 + 60000);
  assert.ok(loaded[IO.bTorque] > 0 && loaded[IO.bMdot] < mean, 'boost costs torque and leaks back');
  const c = blow('centrifugal'), ci = ES.createInduction({ units: [c] }, 1);
  assert.ok(Math.abs(c.ratio * 7000 / c.nRef - 1) < 1e-12, 'centrifugal: N_ref at the redline');
  assert.strictEqual(Bl(ci, 7000 * RPM, K.P0, K.T0, K.P0 * c.PRref)[IO.bMdot], 0, 'centrifugal: PR_ref reached at the redline');
  assert.ok(Bl(ci, 7000 * RPM, K.P0, K.T0, K.P0 * 1.3)[IO.bMdot] > 0);
  // published driveRatio, blade count, splitter and valveless lift-off surge (e.g. Ninja H2: 9.2:1, 6+6=12 blades, bov:'none')
  const h2u = ES.buildInduction({ ...I4, redline: 14000 }, { induction: [{ type: 'supercharger', kind: 'centrifugal', boost_kPa: 80, driveRatio: 9.2, blades: 12, splitter: true, bov: 'none' }] }).units[0];
  assert.ok(Math.abs(h2u.ratio - 9.2) < 1e-12 && Math.abs(h2u.nRef - 9.2 * 14000) < 1e-9 && h2u.blades === 12 && h2u.splitter === true && h2u.bov === 'none', 'published centrifugal ratio, blades, splitter and bov');
  const h2i = ES.createInduction({ units: [h2u] }, 1);
  h2i.io[IO.lift] = 1; // lift-off into surge (PR >= prm) triggers reverse surge backflow & chirp
  let rev = 0;
  for (let i = 0; i < 400; i++) { const o = Bl(h2i, 10000 * RPM, K.P0, K.T0, K.P0 * h2u.PRref); if (o[IO.bMdot] < 0) rev++; }
  assert.ok(rev > 300, `valveless centrifugal lift-off relieves pressure via surge backflow (${rev}/400 samples)`);
  // the surge follows the lift slot alone: a zero boost request (the Roots relief input) must not start it
  const h2j = ES.createInduction({ units: [h2u] }, 1);
  h2j.io[IO.lift] = 0; h2j.io[IO.boostReq] = 0;
  let revNo = 0;
  for (let i = 0; i < 400; i++) { const o = Bl(h2j, 10000 * RPM, K.P0, K.T0, K.P0 * h2u.PRref); if (o[IO.bMdot] < 0) revNo++; }
  assert.strictEqual(revNo, 0, 'no surge backflow without a lift, whatever the boost request');
});

// Run in a child process: the test runner's own activity (and the polymorphism left by the tests above) adds GCs.
test('per-sample calls allocate nothing (no GC while 2e6 samples run)', () => {
  const code = `
    const { loadParts } = require(${JSON.stringify(require.resolve('./util.js'))});
    const ES = loadParts(['const.js', 'dsp.js', 'orifice.js', 'induction.js']), K = ES.K;
    const I4 = { displacement_cc: 1998, redline: 7000, rated: { torque_Nm: 350, torque_rpm: 2600 } };
    const ind = ES.createInduction(ES.buildInduction(I4, { induction: [{ type: 'turbo', count: 2, boost_kPa: 100, size: 0.5 }] }), 1);
    const bl = ES.createInduction(ES.buildInduction(I4, { induction: [{ type: 'supercharger', kind: 'roots', boost_kPa: 60 }] }), 1);
    const io = ind.io, bio = bl.io, sink = new Float64Array(1);
    const run = n => { for (let i = 0; i < n; i++) {
      io[0] = K.P0; io[1] = 1.5 * K.P0; io[2] = 0.1; io[3] = 1000; io[4] = 1.6 * K.P0; io[5] = K.P0;
      ind.turbo(0); ind.whistle(0); ind.turbo(1); ind.whistle(1); sink[0] += io[16];
      bio[0] = K.P0; bio[1] = 1.4 * K.P0; bio[6] = 400; bio[7] = K.T0; bl.blower(); bl.gearWhine(); sink[0] += bio[21];
    } };
    run(2e5);
    const { PerformanceObserver } = require('node:perf_hooks'); let g = 0;
    const obs = new PerformanceObserver(l => { g += l.getEntries().length; }); obs.observe({ entryTypes: ['gc'] });
    run(2e6);
    setTimeout(() => { obs.disconnect(); process.stdout.write(String(g)); }, 50);`;
  const gcs = +require('node:child_process').execFileSync(process.execPath, ['-e', code], { encoding: 'utf8' });
  // at most 2: a lone collection was seen once (runner noise); a per-sample allocation makes dozens over 2e6 samples
  assert.ok(gcs <= 2, `${gcs} garbage collections`);
});

test('telemetry reuses its array; induction is declared', () => {
  const ind = ES.createInduction(ES.buildInduction(I4, turbo({ count: 2 })), 1);
  const t = { turbo_rpm: [] }; ind.telemetry(t); const arr = t.turbo_rpm; ind.telemetry(t);
  assert.strictEqual(t.turbo_rpm, arr);
  assert.strictEqual(ES.features.induction, true, 'declared once the kernel is wired');
});

test('dynamic torque ceiling holds stock boosted torque during a ramp and lifts on tune.induction', () => {
  const FULL = require('../../src/core/index.js'), LAYOUTS = require('../../data/layouts.js'), F = require('./fixtures.js');
  // high-boost stock spec whose full boost would far exceed rated torque in the mid-range
  const stockSpec = { ...F.I4, id: 't-cap-i4', induction: [{ type: 'turbo', count: 1, arrangement: 'single', boost_kPa: 120, size: 0.25 }],
    rated: { power_kW: 195, power_rpm: 6000, torque_Nm: 320, torque_rpm: 2800 } };
  const cfgStock = FULL.buildConfig(stockSpec, {}, LAYOUTS);
  const cfgTuned = FULL.buildConfig(stockSpec, { induction: [{ type: 'turbo', count: 1, boost_kPa: 120, size: 0.25 }] }, LAYOUTS);
  assert.strictEqual(cfgStock.tqCap, 320, 'stock boosted spec sets tqCap');
  assert.strictEqual(cfgTuned.tqCap, 0, 'tune.induction lifts tqCap');
  // power-fallback boost derivation when rated.torque_Nm is unpublished
  const noTq = ES.buildInduction({ ...I4, induction: [{ type: 'turbo', count: 1, boost_kPa: 20 }], estimated: ['boost_kPa'],
    rated: { power_kW: 185, power_rpm: 5800 } }, {}).units[0];
  assert.ok(noTq.boost_kPa > 60 && noTq.boost_kPa < 150, `derived boost from power fallback: ${noTq.boost_kPa.toFixed(1)} kPa`);
  // dynamic step from idle into full-throttle pull at 3000 rpm: stock stays near cap, tuned exceeds it
  const runPeak = cfg => {
    const sim = FULL.createSim(cfg, { sampleRate: FS, seed: 1 });
    const L = new Float32Array(128), R = new Float32Array(128);
    sim.setControls({ loadMode: 'hold', holdRpm: 3000, pedal: 0 });
    for (let i = 0; i < 400; i++) sim.process(L, R);
    sim.setControls({ pedal: 1 });
    let pk = 0;
    for (let i = 0; i < 1200; i++) { sim.process(L, R); const tq = sim.telemetry().torque_Nm; if (tq > pk) pk = tq; }
    return pk;
  };
  const pkStock = runPeak(cfgStock), pkTuned = runPeak(cfgTuned);
  assert.ok(pkStock < 320 * 1.10 && pkStock > 320 * 0.90, `stock dynamic peak ${pkStock.toFixed(0)} N·m for 320 cap`);
  assert.ok(pkTuned > pkStock * 1.12, `tuned peak ${pkTuned.toFixed(0)} N·m lifts above stock ${pkStock.toFixed(0)} N·m`);
});
