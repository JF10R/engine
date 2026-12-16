'use strict';
// Kernel test specs (the catalogue is owned by another agent). Schema: docs/CONTRAT.md §3.2.
const I4 = { id: 'k-i4', label: 'Test 2.0 L 4 en ligne', layoutKey: 'i4', cylinders: 4, bore: 86, stroke: 86, compression: 11, displacement_cc: 1998,
  valvesPerCyl: 4, vvt: true, fuel: 'gasoline', injection: 'port', idle: 750, redline: 7000, position: 'front', induction: [],
  exhaust: { layout: 'single', headers: 'log', crossover: 'none' }, firingOrder: '1-3-4-2',
  rated: { power_kW: 110, power_rpm: 6200, torque_Nm: 190, torque_rpm: 4400 } };
const V8 = { id: 'k-v8', label: 'Test 6.2 L V8', layoutKey: 'v8-cross', cylinders: 8, bore: 102.2, stroke: 94.6, compression: 11.3, displacement_cc: 6208,
  valvesPerCyl: 4, vvt: true, fuel: 'gasoline', injection: 'port', idle: 650, redline: 7200, position: 'front', induction: [],
  exhaust: { layout: 'dual', headers: 'equal', crossover: 'none' }, firingOrder: '1-8-4-3-6-5-7-2',
  rated: { power_kW: 373, power_rpm: 6800, torque_Nm: 610, torque_rpm: 5200 } };
const F4 = { id: 'k-f4', label: 'Test 2.0 L 4 à plat', layoutKey: 'f4', cylinders: 4, bore: 84, stroke: 90, compression: 10.5, displacement_cc: 1995,
  valvesPerCyl: 4, vvt: true, fuel: 'gasoline', injection: 'port', idle: 750, redline: 6700, position: 'front', induction: [],
  exhaust: { layout: 'single', headers: 'unequal', crossover: 'none' }, firingOrder: '1-3-2-4',
  rated: { power_kW: 110, power_rpm: 6000, torque_Nm: 196, torque_rpm: 4000 } };
const D4 = { id: 'k-d4', label: 'Test 2.0 L diesel 4 en ligne', layoutKey: 'i4', cylinders: 4, bore: 84, stroke: 90, compression: 16.5, displacement_cc: 1995,
  valvesPerCyl: 4, vvt: false, fuel: 'diesel', injection: 'direct', idle: 800, redline: 4500, position: 'front', induction: [],
  exhaust: { layout: 'single', headers: 'log', crossover: 'none' }, firingOrder: '1-3-4-2',
  rated: { power_kW: 66, power_rpm: 4000, torque_Nm: 200, torque_rpm: 2000 } };
// One cylinder, for the motored compression check (custom layout table).
const L1 = { i1: { label: '1 cylindre', layout: 'I', cylinders: 1, bankAngle: 0, fire: [0], bank: [0], order: '1', note: 'test', source: null } };
const C1 = { id: 'k-c1', label: 'Test monocylindre', layoutKey: 'i1', cylinders: 1, bore: 86, stroke: 86, compression: 10, displacement_cc: 500,
  valvesPerCyl: 4, vvt: false, fuel: 'gasoline', injection: 'port', idle: 1000, redline: 7000, position: 'rear', induction: [],
  exhaust: { layout: 'single', headers: 'log', crossover: 'none' }, firingOrder: '1', rated: { power_kW: 30, power_rpm: 6200 } };
module.exports = { I4, V8, F4, D4, C1, L1 };
