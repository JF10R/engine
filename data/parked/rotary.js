// Parked, not loaded by the page: two Wankel entries waiting for the kernel (catalogue test, 2026-12-18). PARKED_BREATH: tools/fit-breath.js.
// 787B: 445 of 515 kW at 9000 rpm, 328 of 608 N·m at 6500, peripheral ports open 360° + width; the apex leak costs 15 % with them, 6 % with side ports (not explained); friction law and port set are estimates; the variable-length intake is not modelled.
// RX-7: 206 of 206 kW at breath 0.81, but idles at 548 rpm for 750 and hunts between about 500 and 2000 rpm: residual fraction 0.41 (peripheral exhaust closes 48° ATDC) sits in the misfire band, and the idle law has no rotary term.
// No breath for the 787B: its power is not monotone in breath (447 kW at most, at 0.75), so the fit's bisection does not apply.
var PARKED_ENGINES = [
{ id: 'mazda-787b-r26b', make: 'Mazda', model: '787B', years: '1991', code: 'R26B',
  label: 'Mazda 787B · Wankel 4 rotors 2,6 L (R26B)',
  labelEn: 'Mazda 787B · 2.6 L 4-rotor Wankel (R26B)',
  layoutKey: 'r4', cylinders: 4, rotary: { rotors: 4, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'peripheral' },
  compression: 10.0, displacement_cc: 2619,
  vvt: false, fuel: 'gasoline', injection: 'port', throttles: 'individual',
  idle: 2400, redline: 9300, position: 'mid',
  induction: [],
  exhaust: { layout: 'dual', headers: 'equal', crossover: 'none' },
  firingOrder: '1-3-2-4',
  rated: { power_kW: 515, power_rpm: 9000, torque_Nm: 608, torque_rpm: 6500 },
  sources: ['https://en.wikipedia.org/wiki/Mazda_787B', 'https://en.wikipedia.org/wiki/Mazda_R26B', 'https://www.mulsannescorner.com/mazdar26b.html'],   // 690 bhp @ 9000, 448 lb-ft @ 6500 (514.5 kW, 607.4 N·m)
  estimated: ['idle', 'redline', 'exhaust', 'rotary.ports'] },
{ id: 'mazda-rx7-fd-13b-rew', make: 'Mazda', model: 'RX-7 (FD3S)', years: '1999-2002', code: '13B-REW',
  label: 'Mazda RX-7 FD3S · Wankel bi-rotor 1,3 L biturbo (13B-REW)',
  labelEn: 'Mazda RX-7 FD3S · 1.3 L 2-rotor Wankel twin-turbo (13B-REW)',
  layoutKey: 'r2', cylinders: 2, rotary: { rotors: 2, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'side-peripheral' },
  compression: 9.0, displacement_cc: 1309,
  vvt: false, fuel: 'gasoline', injection: 'port',
  idle: 750, redline: 8000, position: 'front',
  induction: [{ type: 'turbo', count: 2, arrangement: 'sequential', stage_rpm: 4500, boost_kPa: 69, bov: 'recirc' }],   // "10 psi (0.69 bar)" held to redline, "changeover ... at 4,500 rpm": Wikipedia Mazda RX-7, FD section
  exhaust: { layout: 'single', headers: 'equal', crossover: 'none' },
  firingOrder: '1-2',
  rated: { power_kW: 206, power_rpm: 6500, torque_Nm: 314, torque_rpm: 5000 },
  sources: ['https://en.wikipedia.org/wiki/Mazda_RX-7', 'https://en.wikipedia.org/wiki/Mazda_Wankel_engine', 'https://motoiq.com/project-fd-rx7-restomod-part-13-porting-the-13b-rew'],
  estimated: ['idle', 'exhaust', 'rotary.ports'] }
];
var PARKED_VEHICLES = {
'mazda-787b-r26b': {
  mass_kg: 830, drive: 'rwd', weightFront: 0.44, wheelbase_m: 2.662, cgHeight_m: 0.32,
  gearbox: { type: 'manual', ratios: [2.75, 1.94, 1.48, 1.18, 0.96], final: 3.44 },
  tire: '355/35R18', grip: 'slick', downforce_m2: 2.8, aeroFront: 0.42, cd: 0.34, frontalArea_m2: 1.75,
  limiter_kmh: null, rated: { zeroTo100_s: 2.6, topSpeed_kmh: 344 },
  sources: ['https://en.wikipedia.org/wiki/Mazda_787B'],
  estimated: ['weightFront', 'cgHeight_m', 'gearbox.ratios', 'gearbox.final', 'cd', 'frontalArea_m2', 'downforce_m2', 'aeroFront', 'rated.zeroTo100_s'] },
'mazda-rx7-fd-13b-rew': {
  mass_kg: 1270, drive: 'rwd', weightFront: 0.50, wheelbase_m: 2.425, cgHeight_m: 0.45,
  gearbox: { type: 'manual', ratios: [3.483, 2.015, 1.391, 1.000, 0.806], final: 4.100 },
  tire: '235/45ZR17', grip: 'sport', cd: 0.31, frontalArea_m2: 1.85,
  limiter_kmh: null, rated: { zeroTo100_s: 5.0, topSpeed_kmh: 256 },
  sources: ['https://en.wikipedia.org/wiki/Mazda_RX-7'],
  estimated: ['cgHeight_m', 'frontalArea_m2', 'rated.zeroTo100_s', 'rated.topSpeed_kmh'] }
};
var PARKED_BREATH = { 'mazda-rx7-fd-13b-rew': 0.81 };
