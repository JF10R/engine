'use strict';
// Issue #13 tests: exhaust power ordering (stock <= sport <= straight) across all 63 catalogue engines,
// aftermarket ECU / piggyback tune gains, and strict compressor flow capacity bounds.
const test = require('node:test');
const assert = require('node:assert');
const ES = require('../../src/core/index.js');
const LAYOUTS = require('../../data/layouts.js');
const CATALOG = require('../../data/engines.js');
const BREATH = require('../../data/breath.js');

const FS = 48000, BLK = 128;
const bl = new Float32Array(BLK), br = new Float32Array(BLK);

function measureAt(spec, tune, rpm, settle = 0.8) {
  const cfg = ES.buildConfig(spec, tune, LAYOUTS);
  const sim = ES.createSim(cfg, { sampleRate: FS, seed: 1, rpm, warm: true });
  sim.setControls({ engineOn: true, pedal: 1, loadMode: 'hold', holdRpm: rpm, dynamics: 0 });
  for (let i = 0; i < Math.round(settle * FS / BLK); i++) sim.process(bl, br);
  let pw = 0, tq = 0, air = 0, boost = 0, bp = 0, cnt = 0;
  let maxTurboRpm = 0;
  for (let i = 0; i < Math.round(0.35 * FS / BLK); i++) {
    sim.process(bl, br);
    if ((i & 3) === 0) {
      const t = sim.telemetry();
      pw += t.power_kW; tq += t.torque_Nm; air += t.airflow_gps; boost += t.boost_kPa; bp += t.backpressure_kPa;
      if (t.turbo_rpm) for (const tr of t.turbo_rpm) if (tr > maxTurboRpm) maxTurboRpm = tr;
      cnt++;
    }
  }
  return { cfg, kW: pw / cnt, Nm: tq / cnt, air_gps: air / cnt, boost_kPa: boost / cnt, bp_kPa: bp / cnt, maxTurboRpm };
}

test('exhaust power ordering stock <= sport <= straight holds across every catalogue engine', () => {
  const failures = [];
  for (const entry of CATALOG) {
    const sp = BREATH[entry.id] ? { ...entry, breath: BREATH[entry.id] } : entry;
    const isTurbo = Array.isArray(sp.induction) && sp.induction.some((u) => u.type === 'turbo');
    const settle = isTurbo ? 1.8 : 0.8;
    const rpm = (sp.rated && sp.rated.power_rpm) ? Math.min(sp.rated.power_rpm, sp.redline - 300) : Math.round(sp.redline * 0.85);
    const st = measureAt(sp, {}, rpm, settle);
    const spo = measureAt(sp, { exhaust: { variant: 'sport' } }, rpm, settle);
    const str = measureAt(sp, { exhaust: { variant: 'straight' } }, rpm, settle);
    if (spo.kW < st.kW - 0.1 || str.kW < spo.kW - 0.1) {
      failures.push(`${entry.id}@${rpm}: stock=${st.kW.toFixed(1)} sport=${spo.kW.toFixed(1)} straight=${str.kW.toFixed(1)}`);
    }
  }
  assert.strictEqual(failures.length, 0, `exhaust ordering failures:\n${failures.join('\n')}`);
});

test('ECU & piggyback tunes increase power monotonically and never exceed turbo compressor flow capacity', () => {
  assert.throws(() => ES.buildConfig(CATALOG[0], { ecu: 'stage99' }, LAYOUTS), /ecu/i);

  // Turbocharged benchmark engines: stock < piggyback < stage1 < stage2, strictly within compressor flow map
  for (const id of ['kia-stinger-33t', 'subaru-wrx-fa24f', 'bmw-b58-m340i']) {
    const entry = CATALOG.find((e) => e.id === id);
    const sp = BREATH[id] ? { ...entry, breath: BREATH[id] } : entry;
    const rpm = Math.min(sp.rated.power_rpm, sp.redline - 300);
    const st = measureAt(sp, { ecu: 'stock' }, rpm, 1.8);
    const pb = measureAt(sp, { ecu: 'piggyback' }, rpm, 1.8);
    const s1 = measureAt(sp, { ecu: 'stage1' }, rpm, 1.8);
    const s2 = measureAt(sp, { ecu: 'stage2', exhaust: { variant: 'sport' }, intake: 'open' }, rpm, 1.8);

    assert.ok(pb.kW > st.kW * 1.04, `${id} piggyback (${pb.kW.toFixed(1)}) > stock (${st.kW.toFixed(1)})`);
    assert.ok(s1.kW > pb.kW * 1.02, `${id} stage1 (${s1.kW.toFixed(1)}) > piggyback (${pb.kW.toFixed(1)})`);
    assert.ok(s2.kW > s1.kW * 1.03, `${id} stage2 (${s2.kW.toFixed(1)}) > stage1 (${s1.kW.toFixed(1)})`);

    // Compressor flow capacity check on every tuned calibration (including stage2 near lifted redline)
    for (const r of [pb, s1, s2]) {
      const u = r.cfg.induction[0];
      assert.ok(u.boost_kPa <= u.maxFlowBoost_kPa + 1e-6, `${id} target boost ${u.boost_kPa.toFixed(1)} <= flow cap ${u.maxFlowBoost_kPa.toFixed(1)}`);
      const capRpm = u.omegaCap * 30 / Math.PI;
      assert.ok(r.maxTurboRpm <= capRpm + 1, `${id} turbo rpm ${r.maxTurboRpm.toFixed(0)} <= cap ${capRpm.toFixed(0)}`);
      const pr = 1 + Math.max(0, r.boost_kPa) * 1000 / ES.K.P0;
      const maxFlowKgs = u.count * ES.inductionLaws.compFlow(u, u.omegaCap, pr);
      const measFlowKgs = r.air_gps / 1000;
      assert.ok(measFlowKgs <= maxFlowKgs * 1.01, `${id} measured flow ${measFlowKgs.toFixed(4)} kg/s <= compressor cap ${maxFlowKgs.toFixed(4)} kg/s`);
    }
  }

  // Naturally aspirated benchmark engine: stage1 & stage2 yield realistic modest gains + redline lift
  const c63 = { ...CATALOG.find((e) => e.id === 'mercedes-c63-amg-edition-507'), breath: BREATH['mercedes-c63-amg-edition-507'] };
  const naSt = measureAt(c63, { ecu: 'stock' }, 6800, 0.8);
  const naS1 = measureAt(c63, { ecu: 'stage1' }, 6800, 0.8);
  const naS2 = measureAt(c63, { ecu: 'stage2', exhaust: { variant: 'sport' }, intake: 'open' }, 6800, 0.8);
  assert.ok(naS1.kW > naSt.kW * 1.02 && naS1.kW < naSt.kW * 1.10, `C63 stage1 gain realistic: ${naSt.kW.toFixed(1)} -> ${naS1.kW.toFixed(1)} kW`);
  assert.ok(naS2.kW > naS1.kW, `C63 stage2 (${naS2.kW.toFixed(1)}) > stage1 (${naS1.kW.toFixed(1)})`);
  assert.strictEqual(naS1.cfg.redline, c63.redline + 300);
  assert.strictEqual(naS2.cfg.redline, c63.redline + 500);
});
