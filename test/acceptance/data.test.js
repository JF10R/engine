'use strict';
// Checks the two data files against docs/CONTRAT.md §3. Arithmetic only: it cannot tell a wrong sourced number from a right one.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const LAYOUTS = require('../../data/layouts.js');
const enginesFile = path.join(__dirname, '..', '..', 'data', 'engines.js');
const CATALOG = fs.existsSync(enginesFile) ? require(enginesFile) : null;
const vehiclesFile = path.join(__dirname, '..', '..', 'data', 'vehicles.js');
const VEHICLES = fs.existsSync(vehiclesFile) ? require(vehiclesFile) : null;
const Q = require('../../tools/lib/quasistatic.js');

// Firing intervals over one revolution/cycle (720° 4-stroke piston, 360° per shaft rev for Wankel rotary).
function intervals(fire, keep = () => true, span = 720) {
  const a = fire.filter((_, i) => keep(i)).slice().sort((x, y) => x - y);
  return a.map((x, i) => (i + 1 < a.length ? a[i + 1] : a[0] + span) - x);
}

test('layouts: every row is well formed', () => {
  for (const [key, row] of Object.entries(LAYOUTS)) {
    const isRot = row.layout === 'R', span = isRot ? 360 : 720;
    assert.ok(typeof row.label === 'string' && row.label.length > 0, `${key}: label`);
    assert.ok(typeof row.labelEn === 'string' && row.labelEn.length > 0, `${key}: labelEn`);
    assert.strictEqual(row.fire.length, row.cylinders, `${key}: fire length`);
    assert.strictEqual(row.bank.length, row.cylinders, `${key}: bank length`);
    assert.ok(row.fire.every(a => a >= 0 && a < span), `${key}: angles in [0, ${span})`);
    assert.strictEqual(new Set(row.fire).size, row.cylinders, `${key}: two cylinders fire at the same angle`);
    assert.ok(row.bank.every(b => b === 0 || b === 1), `${key}: bank values`);
    assert.ok(['I', 'V', 'F', 'VR', 'R'].includes(row.layout), `${key}: layout letter`);
    assert.strictEqual(intervals(row.fire, () => true, span).reduce((s, x) => s + x, 0), span, `${key}: intervals sum`);
    const order = row.order.split('-').map(Number), byAngle = row.fire.map((a, i) => [a, i + 1]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
    assert.deepStrictEqual(byAngle, order, `${key}: 'order' does not match 'fire'`);
  }
});

test('layouts: the cadences the kernel relies on', () => {
  const even = key => new Set(intervals(LAYOUTS[key].fire)).size === 1;
  for (const key of ['i3', 'i4', 'f4', 'i5', 'i6', 'v6-60', 'f6', 'v8-cross', 'v8-flat', 'v10-72', 'v12-60']) assert.ok(even(key), `${key} should fire evenly`);
  for (const key of ['i4-cross', 'v6-90-odd', 'v10-90-odd', 'v2-45', 'v2-90', 'i2-270']) assert.ok(!even(key), `${key} should fire unevenly`);
  const bank = (key, b) => intervals(LAYOUTS[key].fire, i => LAYOUTS[key].bank[i] === b);
  assert.deepStrictEqual(bank('v8-cross', 0).slice().sort((a, b) => a - b), [90, 180, 180, 270], 'cross-plane V8: bank pattern');
  assert.deepStrictEqual(bank('v8-flat', 0), [180, 180, 180, 180], 'flat-plane V8: each bank even');
  assert.deepStrictEqual(bank('f4', 0).slice().sort((a, b) => a - b), [180, 540], 'flat-4: each bank fires twice in a row');
  assert.deepStrictEqual(bank('f6', 0), [240, 240, 240], 'flat-6: each bank even');
  assert.deepStrictEqual(bank('v6-60', 0), [240, 240, 240], 'V6: each bank even');
});

test('layouts: sourced rows', { skip: false }, t => {
  const missing = Object.entries(LAYOUTS).filter(([, r]) => !r.source).map(([k]) => k);
  if (missing.length) t.diagnostic(`rows without a source: ${missing.join(', ')}`);
});

test('catalogue: schema, arithmetic and references', { skip: CATALOG ? false : 'data/engines.js not written yet' }, t => {
  const ids = new Set();
  for (const e of CATALOG) {
    const at = `${e.id}:`;
    assert.ok(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id) && !ids.has(e.id), `${at} id`); ids.add(e.id);
    for (const k of ['make', 'model', 'label', 'labelEn', 'layoutKey', 'firingOrder', 'fuel', 'injection', 'position']) assert.strictEqual(typeof e[k], 'string', `${at} ${k}`);
    assert.ok(e.labelEn.length > 0 && !/\b(atmo|biturbo|en ligne|à plat|compresseur|vilebrequin|tr\/min|papillons|cyl\.)\b/i.test(e.labelEn), `${at} labelEn contains French: ${e.labelEn}`);
    const row = LAYOUTS[e.layoutKey];
    assert.ok(row, `${at} unknown layoutKey ${e.layoutKey}`);
    assert.strictEqual(row.cylinders, e.cylinders, `${at} cylinders vs layout`);
    if (row.layout === 'R') {
      assert.ok(e.rotary && typeof e.rotary === 'object', `${at} rotary object required`);
      for (const k of ['rotors', 'R_mm', 'e_mm', 'width_mm']) assert.ok(Number.isFinite(e.rotary[k]) && e.rotary[k] > 0, `${at} rotary.${k}`);
      assert.strictEqual(e.rotary.rotors, e.cylinders, `${at} rotary.rotors vs cylinders`);
      assert.ok(['peripheral', 'side-peripheral', 'side'].includes(e.rotary.ports), `${at} rotary.ports`);
      for (const k of ['compression', 'displacement_cc', 'idle', 'redline']) assert.ok(Number.isFinite(e[k]) && e[k] > 0, `${at} ${k}`);
      const cc = e.rotary.rotors * 3 * Math.sqrt(3) * (e.rotary.e_mm / 10) * (e.rotary.R_mm / 10) * (e.rotary.width_mm / 10);
      assert.ok(Math.abs(cc / e.displacement_cc - 1) < 0.01, `${at} epitrochoid gives ${cc.toFixed(0)} cc, entry says ${e.displacement_cc}`);
    } else {
      for (const k of ['bore', 'stroke', 'compression', 'displacement_cc', 'valvesPerCyl', 'idle', 'redline']) assert.ok(Number.isFinite(e[k]) && e[k] > 0, `${at} ${k}`);
      const cc = e.cylinders * Math.PI / 4 * (e.bore / 10) ** 2 * (e.stroke / 10);
      assert.ok(Math.abs(cc / e.displacement_cc - 1) < 0.01, `${at} bore × stroke gives ${cc.toFixed(0)} cc, entry says ${e.displacement_cc}`);
    }
    assert.ok(['gasoline', 'diesel'].includes(e.fuel) && ['port', 'direct', 'dual'].includes(e.injection) && ['front', 'mid', 'rear'].includes(e.position), `${at} enums`);
    assert.ok(Array.isArray(e.induction), `${at} induction is a list`);
    for (const x of e.induction) {
      assert.ok(['turbo', 'supercharger'].includes(x.type) && x.boost_kPa > 0 && x.boost_kPa < 400, `${at} induction entry`);
      if (x.type === 'turbo') assert.ok([1, 2, 3, 4].includes(x.count), `${at} turbo count`);
      else assert.ok(['roots', 'twinscrew', 'centrifugal'].includes(x.kind), `${at} supercharger kind`);
    }
    assert.ok(['single', 'dual'].includes(e.exhaust.layout) && ['log', 'equal', 'unequal', 'tri-y'].includes(e.exhaust.headers) && ['none', 'h', 'x'].includes(e.exhaust.crossover), `${at} exhaust enums`);
    // torque may be missing only from an entry that declares it unpublished, with its reason (the kernel then uses ES.torqueRef)
    const unpub = 'torque_unpublished' in e.rated;
    if (unpub) {
      assert.ok(typeof e.rated.torque_unpublished === 'string' && e.rated.torque_unpublished.length > 10, `${at} rated.torque_unpublished needs its reason`);
      assert.ok(e.rated.torque_Nm === undefined && e.rated.torque_rpm === undefined, `${at} torque declared unpublished but given`);
      for (const k of ['power_kW', 'power_rpm']) assert.ok(e.rated[k] > 0, `${at} rated.${k}`);
      assert.ok(e.rated.power_rpm <= e.redline + 300, `${at} rated rpm vs redline`);
    } else {
      for (const k of ['power_kW', 'power_rpm', 'torque_Nm', 'torque_rpm']) assert.ok(e.rated[k] > 0, `${at} rated.${k}`);
      assert.ok(e.rated.power_rpm <= e.redline + 300 && e.idle < e.rated.torque_rpm, `${at} rated rpm vs idle and redline`);
      // a rotary fires once per rotor per shaft turn: twice per 720° per rotor, so 2π, not 4π
      const bmep = (row.layout === 'R' ? 2 : 4) * Math.PI * e.rated.torque_Nm / (e.displacement_cc * 1e-6) / 1e5;
      assert.ok(bmep > 7 && bmep < 32, `${at} rated torque gives a mean effective pressure of ${bmep.toFixed(1)} bar`);
    }
    assert.ok(Array.isArray(e.sources) && e.sources.length > 0 && e.sources.every(u => /^https?:\/\//.test(u)), `${at} sources`);
    assert.ok(Array.isArray(e.estimated), `${at} estimated is a list`);
  }
  t.diagnostic(`${CATALOG.length} engines checked`);
});

test('vehicles: schema, references and gearing arithmetic', { skip: VEHICLES && CATALOG ? false : 'data/vehicles.js not written yet' }, t => {
  const short = [], missing = CATALOG.filter(e => !VEHICLES[e.id]).map(e => e.id);
  for (const [id, v] of Object.entries(VEHICLES)) {
    const at = `${id}:`, e = CATALOG.find(x => x.id === id);
    assert.ok(e, `${at} no engine with this id`);
    for (const k of ['mass_kg', 'weightFront', 'wheelbase_m', 'cgHeight_m', 'cd', 'frontalArea_m2']) assert.ok(Number.isFinite(v[k]) && v[k] > 0, `${at} ${k}`);
    assert.ok(v.mass_kg > 120 && v.mass_kg < 4500 && v.weightFront > 0.3 && v.weightFront < 0.7 && v.cgHeight_m < 1.1 && v.cd > 0.2 && v.cd < 0.9 && v.frontalArea_m2 > 0.4 && v.frontalArea_m2 < 4.5, `${at} out of range`);
    assert.ok(['fwd', 'rwd', 'awd'].includes(v.drive) && ['manual', 'auto', 'dct', 'sequential', 'direct'].includes(v.gearbox.type) && ['street', 'sport', 'track', 'slick'].includes(v.grip), `${at} enums`);
    assert.ok((v.downforce_m2 === undefined || v.downforce_m2 >= 0 && v.downforce_m2 <= 8) && (v.aeroFront === undefined || v.aeroFront > 0 && v.aeroFront < 1), `${at} downforce`);
    const r = v.gearbox.ratios, minGears = v.gearbox.type === 'direct' ? 1 : 3;
    assert.ok(Array.isArray(r) && r.length >= minGears && r.length <= 10 && r.every((x, i) => x > 0 && (i === 0 || x < r[i - 1])) && v.gearbox.final > 1, `${at} ratios must fall from first to top`);
    const d = Q.derive({ ...e, vehicle: v }); // also validates the tyre string
    assert.ok(v.limiter_kmh === null || v.limiter_kmh > 80, `${at} limiter_kmh`);
    assert.ok(v.rated && v.rated.zeroTo100_s > 1.5 && v.rated.zeroTo100_s < 30 && v.rated.topSpeed_kmh > 80 && v.rated.topSpeed_kmh < 450, `${at} rated`);
    assert.ok(!v.limiter_kmh || v.rated.topSpeed_kmh <= v.limiter_kmh + 5, `${at} published top speed above the governor`);
    assert.ok(Array.isArray(v.sources) && v.sources.every(u => /^https?:\/\//.test(u)) && Array.isArray(v.estimated), `${at} sources and estimated`);
    // Best speed any gear reaches at the redline: below the published top speed means a wrong ratio, final drive or tyre.
    const geared = Math.max(...r.map((_, g) => e.redline / Q.rpmAt(d, 1, g))) * 3.6;
    if (geared < v.rated.topSpeed_kmh * 0.95) short.push(`${id} (${geared.toFixed(0)} km/h at the redline, published ${v.rated.topSpeed_kmh})`);
  }
  if (missing.length) t.diagnostic(`engines without a vehicle: ${missing.join(', ')}`);
  const bare = Object.entries(VEHICLES).filter(([, v]) => !v.sources.length).map(([id]) => id);
  if (bare.length) t.diagnostic(`vehicles without any source: ${bare.join(', ')}`);
  assert.deepStrictEqual(short, [], 'gearing cannot reach the published top speed');
  t.diagnostic(`${Object.keys(VEHICLES).length} vehicles checked`);
});
