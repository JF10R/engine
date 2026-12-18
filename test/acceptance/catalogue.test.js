'use strict';
// Every catalogue engine must build, start, idle and take full throttle. Slow: one short run per engine.
// Rated torque is compared for naturally aspirated engines only until forced induction exists (docs/PHYSIQUE.md §11).
const test = require('node:test');
const assert = require('node:assert');
const B = require('../../tools/lib/bench.js');
const A = require('../../tools/lib/analysis.js');

const boosted = e => e.induction.length > 0;
const hasInduction = (() => { const e = B.CATALOG.find(boosted); if (!e) return false; try { const b = B.open(e, {}); b.run(0.2); return b.sim.telemetry().turbo_rpm.length > 0 || b.sim.telemetry().blower_rpm > 0; } catch (x) { return false; } })();

test('catalogue: every engine builds, idles and survives full throttle', { skip: B.CATALOG.length ? false : 'no catalogue' }, t => {
  const rows = [], bad = [];
  for (const e of B.CATALOG) {
    try {
      const b = B.open(B.specById(e.id), {}); b.run(3);
      const idle = b.run(1.5).trace, rpm = B.mean(idle, 'rpm');
      // a boosted engine gets 5 s to build its boost, and must then be within 10 % (a turbo that is still spooling reads low)
      // an entry declaring its torque unpublished runs at the kernel's reference speed, with no rated figure to compare
      const unpub = 'torque_unpublished' in e.rated, tqRpm = unpub ? B.ES.torqueRefRpm(e.rated, e.rated.power_rpm) : e.rated.torque_rpm;
      if (!unpub && !(e.rated.torque_Nm > 0 && e.rated.torque_rpm > 0)) bad.push(`${e.id}: no rated torque`);
      const r = b.run(boosted(e) ? 5 : 1.2, { loadMode: 'hold', holdRpm: tqRpm, pedal: 1 }), tq = B.mean(r.trace.slice(-40), 'torque_Nm'), s = A.stats(A.mid(r.L, r.R));
      const ratio = tq / e.rated.torque_Nm;
      rows.push(`${e.id.padEnd(36)} idle ${rpm.toFixed(0).padStart(5)}/${String(e.idle).padEnd(5)} torque ${tq.toFixed(0).padStart(5)}/${String(unpub ? '-' : e.rated.torque_Nm).padEnd(5)} ${unpub ? '   -' : (ratio * 100).toFixed(0).padStart(4)} %  ${s.rmsDb.toFixed(1)} dBFS`);
      if (!idle.every(x => x.running) || Math.abs(rpm / e.idle - 1) > 0.15) bad.push(`${e.id}: idle ${rpm.toFixed(0)} rpm for ${e.idle}`);
      if (s.nonFinite || s.peak > 1) bad.push(`${e.id}: output not finite or above 1`);
      if (!unpub && (!boosted(e) || hasInduction) && Math.abs(ratio - 1) > (boosted(e) ? 0.10 : 0.25)) bad.push(`${e.id}: torque ${tq.toFixed(0)} N·m at ${e.rated.torque_rpm} rpm for ${e.rated.torque_Nm} rated`);
      if (!boosted(e) || hasInduction) {   // a stale data/breath.js shows here: run tools/fit-breath.js
        const n = Math.min(e.rated.power_rpm, e.redline - 200), held = b.run(boosted(e) ? 4 : 2, { loadMode: 'hold', holdRpm: n, pedal: 1 }).trace.slice(-60), kw = B.mean(held, 'power_kW');   // as tools/fit-breath.js: clear of the limiter
        if (held.some(x => x.limiter)) bad.push(`${e.id}: rev limiter active at ${n} rpm, power reading invalid`);
        rows[rows.length - 1] += `  power ${kw.toFixed(0)}/${e.rated.power_kW} kW`;
        if (Math.abs(kw / e.rated.power_kW - 1) > 0.10) bad.push(`${e.id}: ${kw.toFixed(0)} kW at ${n} rpm for ${e.rated.power_kW} rated`);
      }
    } catch (x) { bad.push(`${e.id}: ${x.message}`); }
  }
  t.diagnostic('\n' + rows.join('\n'));
  assert.deepStrictEqual(bad, []);
});

// Every catalogue car must leave the line: creep at idle, hold on the brake for a second, then full throttle to 100 km/h.
// The published time is compared at 30 % (many are estimates), and only for engines that make their power.
// Lowest engine speed averaged over one engine cycle at idle speed: the firing ripple of a loaded idle is not a sag.
function cycleMin(tr, idle) {
  const n = Math.max(1, Math.round(120 / idle / (4 * B.BLOCK / B.FS))); let m = Infinity;
  for (let i = n; i <= tr.length; i++) { let s = 0; for (let k = i - n; k < i; k++) s += tr[k].rpm; m = Math.min(m, s / n); }
  return m;
}

test('catalogue: every car holds on the brake and launches', { skip: B.ES.features && B.ES.features.drive ? false : 'kernel has no vehicle yet' }, t => {
  const rows = [], bad = [];
  for (const e of B.CATALOG) {
    const spec = B.specById(e.id);
    if (!spec.vehicle) { bad.push(`${e.id}: no vehicle`); continue; }
    try {
      const b = B.open(spec, {}, { controls: { loadMode: 'drive', shiftMode: 'auto', tcs: true, pedal: 0, brake: 0 } });
      b.run(2.5);
      const held = b.run(1, { brake: 1, runReset: 1 }).trace, heldRpm = cycleMin(held, e.idle);
      let last = held[held.length - 1], alive = held.every(x => x.running);
      alive = alive && b.run(1, { pedal: 1 }).trace.every(x => x.running);   // as a published figure: gas floored on the brake, the clock runs from the release
      for (let s = 0; s < 40 && alive; s += 0.5) { const tr = b.run(0.5, s ? undefined : { brake: 0 }).trace; last = tr[tr.length - 1]; alive = tr.every(x => x.running); if (last.run.t100_s > 0) break; }
      const t100 = last.run.t100_s, pub = spec.vehicle.rated && spec.vehicle.rated.zeroTo100_s, full = !boosted(e) || hasInduction;
      rows.push(`${e.id.padEnd(36)} braked ${heldRpm.toFixed(0).padStart(5)}/${String(e.idle).padEnd(5)} rpm  0-100 ${t100 > 0 ? t100.toFixed(2).padStart(6) : '     -'} s  published ${pub || '-'}${alive ? '' : '  ENGINE STOPPED'}`);
      if (!alive) bad.push(`${e.id}: engine stopped (lowest ${heldRpm.toFixed(0)} rpm on the brake)`);
      else if (heldRpm < 0.80 * e.idle) bad.push(`${e.id}: ${heldRpm.toFixed(0)} rpm on the brake for an idle of ${e.idle}`);
      else if (!(t100 > 0)) bad.push(`${e.id}: no 100 km/h within 40 s (${last.speed_kmh.toFixed(0)} km/h)`);
      else if (pub && full && Math.abs(t100 / pub - 1) > 0.30) bad.push(`${e.id}: 0-100 km/h in ${t100.toFixed(2)} s for ${pub} published`);
    } catch (x) { bad.push(`${e.id}: ${x.message}`); }
  }
  t.diagnostic('\n' + rows.join('\n'));
  assert.deepStrictEqual(bad, []);
});
