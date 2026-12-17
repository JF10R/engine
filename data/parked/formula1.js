// Parked, not loaded by the page: two Formula 1 entries waiting for the kernel. At the fit bound they make 429 of 645 kW and 354 of 577.
// Cause measured 2026-12-16 on the F2004: the pipe-length floors in config.js (runner 0.18 m, primary 0.30 m); lowered, 568 kW. Rest not explained.
var PARKED_ENGINES = [
{ id: 'ferrari-f2004-tipo-053', make: 'Ferrari', model: 'F2004 (F1)', years: '2004', code: 'Tipo 053',
  label: 'Ferrari F2004 · V10 3,0 L F1 90°',
  layoutKey: 'v10-90-odd', cylinders: 10, bore: 98.0, stroke: 39.75, compression: 12.5, displacement_cc: 2998,
  valvesPerCyl: 4, vvt: false, fuel: 'gasoline', injection: 'port',
  idle: 4500, redline: 19000, position: 'mid',
  induction: [],
  exhaust: { layout: 'dual', headers: 'equal', crossover: 'none' },
  firingOrder: '1-6-5-10-2-7-3-8-4-9',
  rated: { power_kW: 645, power_rpm: 18300, torque_Nm: 350, torque_rpm: 16000 },
  sources: ['https://en.wikipedia.org/wiki/Ferrari_V10_engine', 'https://en.wikipedia.org/wiki/Ferrari_F2004', 'https://www.f1technical.net/f1db/cars/873/ferrari-f2004'],
  estimated: ['layoutKey', 'compression', 'valvesPerCyl', 'injection', 'idle', 'exhaust', 'firingOrder', 'rated.torque_Nm', 'rated.torque_rpm'] },
{ id: 'ferrari-f2008-tipo-056', make: 'Ferrari', model: 'F2008 (F1)', years: '2006-2013', code: 'Tipo 056',
  label: 'Ferrari F2008 · V8 2,4 L F1 plat-plane',
  layoutKey: 'v8-flat', cylinders: 8, bore: 98.0, stroke: 39.75, compression: 13.0, displacement_cc: 2398,
  valvesPerCyl: 4, vvt: false, fuel: 'gasoline', injection: 'port',
  idle: 4500, redline: 19000, position: 'mid',
  induction: [],
  exhaust: { layout: 'dual', headers: 'equal', crossover: 'none' },
  firingOrder: '1-4-3-8-7-6-5-2',
  rated: { power_kW: 577, power_rpm: 19000, torque_Nm: 325, torque_rpm: 16000 },
  sources: ['https://en.wikipedia.org/wiki/Ferrari_V8_F1_engine', 'https://en.wikipedia.org/wiki/Ferrari_F2008', 'https://www.f1technical.net/f1db/cars/931/ferrari-f2008', 'https://argent.fia.com/web/fia-public.nsf/115F0A1E47E0A282C12573FB0042CB0D/$FILE/1-2008%20F1%20TECHNICAL%20REGULATIONS%2022-02-2008.pdf'],
  estimated: ['layoutKey', 'compression', 'injection', 'idle', 'exhaust', 'firingOrder', 'rated.power_kW', 'rated.torque_rpm'] }
];
var PARKED_VEHICLES = {
'ferrari-f2004-tipo-053': {
  mass_kg: 530, drive: 'rwd', weightFront: 0.45, wheelbase_m: 3.050, cgHeight_m: 0.27,
  gearbox: { type: 'dct', ratios: [3.600, 2.979, 2.465, 2.039, 1.687, 1.396, 1.155], final: 5.60 },
  tire: '380/43R13', grip: 'slick', downforce_m2: 4.2, aeroFront: 0.43, cd: 0.75, frontalArea_m2: 1.40,
  limiter_kmh: null, rated: { zeroTo100_s: 2.6, topSpeed_kmh: 360 },
  sources: ['https://www.f1technical.net/f1db/cars/873/ferrari-f2004', 'https://en.wikipedia.org/wiki/Ferrari_F2004', 'https://argent.fia.com/web/fia-public.nsf/115F0A1E47E0A282C12573FB0042CB0D/$FILE/1-2008%20F1%20TECHNICAL%20REGULATIONS%2022-02-2008.pdf'],
  estimated: ['weightFront', 'cgHeight_m', 'gearbox.ratios', 'gearbox.final', 'tire', 'cd', 'frontalArea_m2', 'rated.zeroTo100_s', 'rated.topSpeed_kmh', 'grip', 'downforce_m2', 'aeroFront'] },
'ferrari-f2008-tipo-056': {
  mass_kg: 530, drive: 'rwd', weightFront: 0.45, wheelbase_m: 3.100, cgHeight_m: 0.27,
  gearbox: { type: 'dct', ratios: [3.600, 2.979, 2.465, 2.039, 1.687, 1.396, 1.155], final: 5.60 },
  tire: '380/43R13', grip: 'slick', downforce_m2: 4.0, aeroFront: 0.42, cd: 0.75, frontalArea_m2: 1.40,
  limiter_kmh: null, rated: { zeroTo100_s: 2.6, topSpeed_kmh: 345 },
  sources: ['https://en.wikipedia.org/wiki/Ferrari_F2008', 'https://www.f1technical.net/f1db/cars/931/ferrari-f2008', 'https://argent.fia.com/web/fia-public.nsf/115F0A1E47E0A282C12573FB0042CB0D/$FILE/1-2008%20F1%20TECHNICAL%20REGULATIONS%2022-02-2008.pdf'],
  estimated: ['weightFront', 'wheelbase_m', 'cgHeight_m', 'gearbox.ratios', 'gearbox.final', 'tire', 'cd', 'frontalArea_m2', 'rated.zeroTo100_s', 'rated.topSpeed_kmh', 'grip', 'downforce_m2', 'aeroFront'] }
};
