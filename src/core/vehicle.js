// §16 Vehicle and driveline (docs/PHYSIQUE.md §16, docs/CONTRAT.md §4b): clutch or torque converter, driven wheels, tyre, body, gearbox.
// No sound, no other kernel part but const.js (ES.torqueRef): the caller integrates the crank with T_clutch. step() runs every sample and allocates nothing.
function esVehicle(ES) {
  var G = 9.81, RHO = 1.2, CRR = 0.013, DRIVER = 75, RPM = Math.PI / 30;
  var MU = { street: 1.0, sport: 1.3, track: 1.45, slick: 1.7 };   // slick: estimate (warm dry racing slick), docs/PHYSIQUE.md §16
  var KAPPA = 0.08, TCS_SLIP = 0.12;          // tyre slip at peak force, traction-control threshold
  var GRIP = 0.98;                             // a slipping clutch passes at most this share of the torque the tyre can take
  var TC_RET = 300, TC_RMAX = 30, TC_KI = 15, TC_RATE = 6, TC_TD = 0.08, PFLOOR = 0.03;   // traction: retard deg per unit error, max; throttle integral /s, max /s, slip-rate lead s; pedal floor
  var GAS_T = 0.12;                            // manual: gas given back over this time after a shift
  // rev governor, PI on the log pedal scale (docs/PHYSIQUE.md §16). REV_BELOW: hold point under the redline, rpm (main's value; 40 let R1 2nd and Panigale 6th reach the cut);
  // REV_WC: loop crossover rad/s (estimate), REV_WI = REV_WC / 2: integral corner an octave under it (27 deg of phase); at the hold the throttle is under the boost threshold
  var REV_BELOW = 60, REV_WC = 4, REV_WI = 2;
  // boosted engine held above half its peak torque: the boost lag is in the loop, so half the crossover and a quarter of the corner (estimate; without it the Ram hunts at top speed)
  var REV_BOOST = 0.5, REV_BOOST_T = 0.5;
  var REV_FRIC = 0.08;   // engine friction and pumping at the redline, share of peak torque (estimate): part of the torque the throttle sets at the hold
  var REV_EXP = 1.5;     // throttle area ~ pedal^1.5 (docs/PHYSIQUE.md §8): d ln(torque) / d ln(pedal scale) at part throttle
  var REV_ZMAX = -Math.log(PFLOOR);   // deepest log cut: the pedal floor
  var REV_KNEE = Math.log(2), REV_KISAT = 0.12;   // above half throttle the torque barely follows it (estimate): integral at least 0.12 /(rad/s)/s there (estimate)
  // quickshifter: shortest upshift (s) below 35 % / at redline, retard lead (s), throttle dip (rideByWire; the dip is a modelling estimate), down, longest wait (s).
  // All estimate: aftermarket kill times run 40-80 ms, longer at low rpm (sources and what they do not give: docs/PHYSIQUE.md §16)
  var QS_UP_LO = 0.085, QS_UP_HI = 0.055, QS_LEAD = 0.018, QS_THR = 0.10, QS_DN = 0.12, QS_MAX = 0.4, QS_KI = 300;
  function qsUpTime(f) { var u = (f - 0.35) / 0.65; return QS_UP_LO - (QS_UP_LO - QS_UP_HI) * (u > 0 ? (u < 1 ? u : 1) : 0); }   // f: rpm / redline
  var RMP = 0.70, RMP_T = 0.6, RMP_KP = 10, RMP_Q = 0.65;   // brake release, converter: rpm floor falls 10 % per 0.15 s for RMP_T s; its throttle gain; max traction cut
  var DCT_RET = 60;                            // dual clutch upshift: spark retard (deg) that takes the torque off
  var KCAL = 1 / Math.pow(2400 * RPM, 2);      // converter: 1 / omega_cal^2
  var MOTO_KG = 500;                           // catalogue mass under which the vehicle is a motorcycle
  // Upshift law lo + (1 - lo)·pedal^exp (docs/PHYSIQUE.md §16): every profile gives redline - 150 at 100 % pedal.
  var SHIFT_PROFILES = {
    // lo, exp solved for the Camry 2.5 (idle 650, redline 6800): 2050 rpm at 20 % pedal, 2450 at 30 %, inside 2000–2500 rpm
    // (estimate; SAE 2020-01-1286, https://www.epa.gov/sites/default/files/2020-05/documents/sae-2020-01-1286-benchmark-2018-toyota-camry-ub80e-eight-speed-auto-trans.pdf, text and figures read: no upshift speed by pedal)
    economy: { lo: 0.15, exp: 1.44, down: 0.16 },   // down: estimate
    sport:   { lo: 0.35, exp: 0.70, down: 0.22 },   // main's law before profiles
    race:    { lo: 0.45, exp: 0.55, down: 0.28 }    // estimate
  };
  function shiftLaw(idle, red, s, p) { return idle + (red - 150 - idle) * (s.lo + (1 - s.lo) * Math.pow(p, s.exp)); }
  var DECIM = 16;                              // gearbox decisions every 16 samples
  var GENERIC = { mass_kg: 1500, drive: 'fwd', weightFront: 0.60, wheelbase_m: 2.70, cgHeight_m: 0.55,
    gearbox: { type: 'manual', ratios: [3.6, 2.1, 1.4, 1.05, 0.85, 0.7], final: 3.7 },
    tire: '205/55R16', grip: 'street', cd: 0.32, frontalArea_m2: 2.2, limiter_kmh: null };

  function fail(msg) { throw new Error('buildVehicle: ' + msg); }
  function given(x) { return x !== null && x !== undefined; }
  function pick(t, s) { return given(t) ? t : s; }
  function num(v, lo, hi, what) {
    if (typeof v !== 'number' || !isFinite(v)) fail(what + ' must be a finite number (got ' + JSON.stringify(v) + ')');
    if (v < lo || v > hi) fail(what + ' = ' + v + ' is outside [' + lo + ', ' + hi + ']');
    return v;
  }
  function oneOf(v, list, what) {
    if (list.indexOf(v) < 0) fail("unknown " + what + " '" + v + "' (expected one of: " + list.join(', ') + ')');
    return v;
  }

  ES.buildVehicle = function (spec, tune) {
    if (!spec || typeof spec !== 'object') fail('engine spec is missing');
    tune = tune || {};
    var tv = tune.vehicle || {};
    if (typeof tv !== 'object') fail('tune.vehicle must be an object');
    var generic = !spec.vehicle, sv = spec.vehicle || GENERIC;
    if (typeof sv !== 'object') fail('spec.vehicle must be an object');
    var sg = sv.gearbox || {};
    var idle = num(pick(tune.idle, spec.idle), 300, 6000, 'idle (rpm)');
    var redline = num(pick(tune.redline, spec.redline), 1500, 20000, 'redline (rpm)');
    if (redline < idle + 1000) fail('redline (' + redline + ') must exceed idle (' + idle + ') by at least 1000 rpm');
    var mass = num(pick(tv.mass_kg, sv.mass_kg), 80, 8000, 'mass (kg)');
    var moto = (typeof sv.mass_kg === 'number' ? sv.mass_kg : mass) < MOTO_KG;
    var drive = moto ? 'rwd' : oneOf(pick(tv.drive, sv.drive || 'fwd'), ['fwd', 'rwd', 'awd'], 'drive');
    var type = oneOf(pick(tv.gearboxType, sg.type || 'manual'), ['manual', 'auto', 'dct', 'sequential', 'direct'], 'gearbox');
    // quickshifter (sport bikes): manual boxes only; a sequential race box (dog rings, paddles) cuts up and blips down clutch closed
    var qs = type === 'sequential' ? 'updown' : given(sg.quickshift) ? oneOf(sg.quickshift, ['up', 'updown'], 'quickshifter') : null;
    if (type !== 'manual' && type !== 'sequential') qs = null;
    var rbw = given(sv.rideByWire) ? sv.rideByWire : false;   // the ECU drives the throttle: its quickshifter dips it on an upshift
    if (typeof rbw !== 'boolean') fail('rideByWire must be true or false');
    // hybrid electric drive (optional): the motors are one lumped wheel torque on the driven wheels, steady full charge (docs/PHYSIQUE.md §16)
    var els = sv.electric, el = null;
    if (given(els)) {
      if (typeof els !== 'object') fail('electric must be an object { maxPower_kW, maxTorque_Nm }');
      el = {
        maxPower_kW: num(els.maxPower_kW, 1, 5000, 'electric maxPower_kW'),
        maxTorque_Nm: num(els.maxTorque_Nm, 1, 20000, 'electric maxTorque_Nm'),
        maxSpeed_kmh: given(els.maxSpeed_kmh) ? num(els.maxSpeed_kmh, 20, 600, 'electric maxSpeed_kmh') : 450
      };
    }
    var ratios = pick(tv.ratios, sg.ratios);
    if (!Array.isArray(ratios) || ratios.length < 1 || ratios.length > 12) fail('gearbox ratios must be an array of 1 to 12 numbers');
    for (var k = 0; k < ratios.length; k++) {
      num(ratios[k], 0.2, 10, 'gear ' + (k + 1) + ' ratio');
      if (k > 0 && ratios[k] >= ratios[k - 1]) fail('gear ratios must decrease: gear ' + (k + 1) + ' (' + ratios[k] + ') is not taller than gear ' + k + ' (' + ratios[k - 1] + ')');
    }
    var fin = num(pick(tv.final, sg.final), 0.5, 15, 'final drive');
    var tire = pick(tv.tire, sv.tire);
    var tm = typeof tire === 'string' ? /^(\d{3})\/(\d{2})Z?R(\d{2})$/.exec(tire) : null;
    if (!tm) fail('unreadable tire: ' + JSON.stringify(tire) + " (expected width/aspectRrim, e.g. '225/40R19')");
    var radius = 0.97 * (+tm[3] * 12.7 + +tm[1] * +tm[2] / 100) / 1000;
    var grip = oneOf(pick(tv.grip, sv.grip || 'street'), ['street', 'sport', 'track', 'slick'], 'grip');
    var cd = num(pick(tv.cd, pick(sv.cd, 0.32)), 0.1, 1.5, 'drag coefficient (Cd)');
    var area = num(pick(tv.frontalArea_m2, pick(sv.frontalArea_m2, 2.2)), 0.2, 8, 'frontal area (m²)');
    var a = num(pick(sv.weightFront, moto ? 0.5 : drive === 'fwd' ? 0.6 : drive === 'rwd' ? 0.5 : 0.55), 0.2, 0.85, 'front weight share');
    var wb = num(pick(sv.wheelbase_m, moto ? 1.4 : 2.7), 0.8, 6, 'wheelbase (m)');
    var h = num(pick(sv.cgHeight_m, moto ? 0.6 : 0.55), 0.15, 2, 'CG height (m)');
    // downforce: Cl·A (m²) and its share on the front axle; it loads the tyres only (the wings' drag is already in cd and frontalArea_m2)
    var df = given(sv.downforce_m2) ? num(sv.downforce_m2, 0, 8, 'downforce Cl·A (m²)') : 0;
    var af = given(sv.aeroFront) ? num(sv.aeroFront, 0, 1, 'front downforce share') : a;
    var limiter = tv.limiter === false || !given(sv.limiter_kmh) ? null : num(sv.limiter_kmh, 20, 600, 'speed limiter (km/h)');
    // launch control: absent = the car has none. Its rpm is kept between idle + 300 and redline − 300 so a tuned redline never breaks it.
    var lcs = sv.launchControl, lc = null;
    if (given(lcs)) {
      if (typeof lcs !== 'object') fail('launchControl must be an object { rpm }');
      lc = { rpm: Math.max(idle + 300, Math.min(redline - 300, num(lcs.rpm, 500, 20000, 'launch control rpm'))) };
    }

    // engine figures for the clutch capacity and the thrust estimate (three-point curve from spec.rated)
    var rated = spec.rated || {};
    var vdL = spec.displacement_cc > 0 ? spec.displacement_cc / 1000
      : spec.bore > 0 && spec.stroke > 0 && spec.cylinders > 0 ? Math.PI / 4 * spec.bore * spec.bore * spec.stroke * spec.cylinders / 1e6 : 2;
    var ind = pick(tune.induction, spec.induction);
    var pKW = rated.power_kW > 0 ? rated.power_kW : (Array.isArray(ind) && ind.length ? 95 : 55) * vdL;
    var nP = Math.min(redline, rated.power_rpm > 0 ? rated.power_rpm : 0.85 * redline);
    var tMax = ES.torqueRef(rated, pKW, nP);
    var nT = Math.min(nP, ES.torqueRefRpm(rated, nP));
    var tP = Math.min(tMax, pKW * 1000 / (nP * RPM));

    var m = mass + DRIVER, mu = MU[grip], kk = mu * h / wb, Fmax;
    if (drive === 'awd') Fmax = mu * m * G;
    else if (drive === 'fwd') Fmax = mu * m * G * a / (1 + kk);
    else Fmax = Math.min(mu * m * G * (1 - a) / Math.max(0.05, 1 - kk), m * G * a * wb / h);
    // with downforce Fd: Fmax = min(F1 + d1·Fd, F2 + d2·Fd), the same load-transfer limits with Fd added to the axle loads
    var F1 = Fmax, d1 = 0, F2 = -1, d2 = 0;   // F2 < 0: no second limit (plain JSON, no Infinity)
    if (drive === 'awd') d1 = mu;
    else if (drive === 'fwd') d1 = mu * af / (1 + kk);
    else { F1 = mu * m * G * (1 - a) / Math.max(0.05, 1 - kk); d1 = mu * (1 - af) / Math.max(0.05, 1 - kk); F2 = m * G * a * wb / h; d2 = af * wb / h; }
    var jw = moto ? 0.6 : 1.0, nFree = moto ? 1 : drive === 'awd' ? 0 : 2, nDriven = moto ? 1 : drive === 'awd' ? 4 : 2;
    var hardCut = spec.hardCut === true || (given(spec.limiter) && oneOf(spec.limiter, ['soft', 'hard'], 'spec.limiter') === 'hard');
    var pwrToMass = pKW * 1000 / m;
    var defaultShift = grip === 'slick' || df >= 2 ? 'race' : (grip === 'street' && pwrToMass < 180 && redline < 7500) ? 'economy' : 'sport';
    var sp = pick(tv.shiftProfile, sv.shiftProfile);
    var shiftProfile = given(sp) ? oneOf(sp, ['economy', 'sport', 'race'], 'shiftProfile') : defaultShift;
    return {
      generic: generic, moto: moto, mass: mass, m: m, mEff: m + nFree * jw / (radius * radius),
      drive: drive, gearboxType: type, quickshift: qs, rideByWire: rbw, shiftProfile: shiftProfile, ratios: ratios.slice(), final: fin,
      tire: tire, radius: radius, grip: grip, mu: mu, cd: cd, area: area, downforce_m2: df, aeroFront: af,
      dfK: 0.5 * RHO * df, F1: F1, d1: d1, F2: F2, d2: d2,
      weightFront: a, wheelbase: wb, cgHeight: h, limiter_kmh: limiter, launchControl: lc, hardCut: hardCut, electric: el,
      eta: (type === 'direct' ? 0.95 : type === 'auto' ? 0.90 : 0.92) - (drive === 'awd' ? 0.03 : 0),
      Jr: nDriven * jw, Fmax: Fmax, Tcap: 1.6 * tMax, kc: 3.2 * tMax, Je: spec.inertia_kgm2 > 0 ? spec.inertia_kgm2 : 0.06 + 0.04 * vdL,
      cvK: 1.6 * tMax * KCAL,   // converter capacity: Tp = cvK * we^2 * (1 - sr^4)
      boost: Array.isArray(ind) && ind.length > 0,   // supercharged or turbocharged: torque lags the throttle
      idle: idle, redline: redline, curveRpm: [nT, nP, redline], curveNm: [tMax, tP, nP < redline ? 0.9 * tP : tP]
    };
  };

  // Upshift rpm of the automatic law for a buildVehicle() result: the function decide() uses.
  ES.upshiftRpm = function (vc, pedal) { return shiftLaw(vc.idle, vc.redline, SHIFT_PROFILES[vc.shiftProfile] || SHIFT_PROFILES.sport, pedal); };
  // Quickshifter upshift law at engine speed rpm: retard lead, then ignition cut until `kill` s from the request and the engine on the gear.
  ES.quickshiftUp = function (vc, rpm) { return { lead: QS_LEAD, kill: qsUpTime(rpm / vc.redline), longest: QS_MAX }; };

  ES.createVehicle = function (vcfg) {
    // configuration, reloaded by reconfigure
    var n, ratios, fin, R, mEff, Jr, Fmax, FK, Tcap, cvK, tcK, dfK, F1, d1, F2, d2, muA, kc, eta, kAero, Froll, muMG, mGR, idleR, redR, idleW, wRev, tRev, jRev, revBst, hardCut, vLim, auto, dct, direct, eMaxW, eMaxTq, eMaxV, Je, Kp, Ki, cr, ct, shProf, shProfDown;
    var lastDt = 0, invDt = 0, A = 0, kq = 0, ka = 0;
    // state: doubles in one object (fields updated in place, no boxing per sample); integers and flags in the closure
    var S = { v: 0, wr: 0, c: 0, aF: 0, slip: 0, tqF: 0, lnI: 0, tcsI: 0, sTcs: 1, govI: 0, sGov: 1, revI: 0, sRev: 1, iG: 0, wNL: 0, lcW: 0, weP: 0, aE: 0,
      TgG: -1, shT: 0, shDur: 0, shLim: 0, shLo: 0, shHi: 0, since: 0, decT: 0, pedal: 0, brake: 0, req: 1, gas: 1, tcR: 0, slD: 0, slP: 0, qbI: 0, rmpW: 0, rmT: 0, brP: 0,
      tRun: 0, dist: 0, nV: 26.8224, nD: 201.168, roll: 0, t60: 0, t100: 0, t200: 0, t18: 0, v18: 0, t14: 0, v14: 0, t12: 0, v12: 0, t1m: 0, v1m: 0, vmax: 0 };
    var g = 0, decN = 0, lock = false, kick = false, shUp = false, manualMode = false, tcsOn = true, resetTag;
    var qsU = false, qsD = false, qsSh = 0, qsP = 1; // quickshifter: up, down; shift under way: 0 none, 1 up, 2 down; throttle scale on an upshift
    var upWait = false;                              // automatic: an upshift is due, held back by the dwell after the last shift
    var dnPh = 0;                                    // coasting downshift of an automatic or dual clutch: 0 none, 1 synchronising, 2 closing
    var lcOn = false, lcSt = 0, lcG = 0;             // launch control: requested; 0 off, 1 holding the rpm, 2 launching; launch gear
    var atCap = false, cvSeed = false;               // launch: the clutch has reached the grip cap (engine torque now holds N_L); converter launch seeded
    var running = false, armed = true, moved = false;   // run clock
    var out = { T_clutch: 0, pedalScale: 1, pedalMin: 0, ignCut: false, retard_deg: 0, revHold: false };

    function load(cf) {
      ratios = cf.ratios.slice(); n = ratios.length; fin = cf.final; R = cf.radius; mEff = cf.mEff; Jr = cf.Jr;
      Fmax = cf.Fmax; FK = Fmax / KAPPA; Tcap = cf.Tcap; cvK = cf.cvK; tcK = cf.boost ? 0.5 : 1; revBst = !!cf.boost; kc = cf.kc; dfK = cf.dfK; F1 = cf.F1; d1 = cf.d1; F2 = cf.F2; d2 = cf.d2; muA = cf.mu; eta = cf.eta;
      kAero = 0.5 * RHO * cf.cd * cf.area; Froll = CRR * cf.m * G; muMG = cf.mu * cf.m * G; mGR = cf.m * G * R;
      idleR = cf.idle; redR = cf.redline; idleW = idleR * RPM; wRev = (redR - REV_BELOW) * RPM; vLim = cf.limiter_kmh ? cf.limiter_kmh / 3.6 : 0;
      hardCut = !!cf.hardCut;
      auto = cf.gearboxType === 'auto'; dct = cf.gearboxType === 'dct'; direct = cf.gearboxType === 'direct';
      eMaxW = cf.electric ? cf.electric.maxPower_kW * 1000 : 0; eMaxTq = cf.electric ? cf.electric.maxTorque_Nm : 0; eMaxV = cf.electric ? cf.electric.maxSpeed_kmh / 3.6 : 0;
      var shp = SHIFT_PROFILES[cf.shiftProfile] || SHIFT_PROFILES.sport;
      shProf = shp; shProfDown = shp.down;
      Je = cf.Je; Kp = Je / 0.03; Ki = Kp / 0.1; cr = cf.curveRpm.slice(); ct = cf.curveNm.slice(); tRev = Math.max.apply(null, ct);
      S.lcW = cf.launchControl ? cf.launchControl.rpm * RPM : 0;
      qsU = cf.quickshift === 'up' || cf.quickshift === 'updown'; qsD = cf.quickshift === 'updown'; qsP = cf.rideByWire && cf.gearboxType !== 'sequential' ? QS_THR : 1;   // a race box cuts the spark with the throttle held
      if (!(S.lcW > 0)) lcSt = 0;
      lastDt = 0;
      launchSpeed();
    }
    function launchSpeed() { S.wNL = (idleR + 300 + S.pedal * S.pedal * Math.max(0, 0.45 * redR - idleR)) * RPM; }
    function setGear(k) { g = k; S.iG = k >= 0 ? ratios[k] * fin : 0; jRev = k >= 0 ? Je + mEff * R * R / (S.iG * S.iG) : 0; S.TgG = k >= 0 ? GRIP * Fmax * (R + Jr / (mEff * R)) / (S.iG * eta) : -1; }   // TgG: clutch torque at the grip in this gear
    function unit(x) { return x > 0 ? (x < 1 ? x : 1) : 0; }

    function reset() {
      S.v = 0; S.wr = 0; S.c = 0; S.aF = 0; S.slip = 0; S.lnI = 0; S.tcsI = 0; S.sTcs = 1; S.govI = 0; S.sGov = 1; S.revI = 0; S.sRev = 1; S.gas = 1; S.tcR = 0; S.slD = 0; S.slP = 0; S.qbI = 0; S.rmpW = 0; S.brP = 0;
      S.shDur = 0; S.shT = 0; S.since = 1e9; lock = false; kick = false; dnPh = 0; lcSt = 0; atCap = false; cvSeed = false; qsSh = 0;
      setGear(manualMode ? Math.min(n, Math.max(0, Math.floor(S.req) || 0)) - 1 : 0);
      running = false; armed = true; moved = false; clearRun();
    }
    function clearRun() {
      S.tRun = 0; S.dist = 0; S.roll = 0; S.t60 = 0; S.t100 = 0; S.t200 = 0; S.vmax = 0;
      S.t18 = 0; S.v18 = 0; S.t14 = 0; S.v14 = 0; S.t12 = 0; S.v12 = 0; S.t1m = 0; S.v1m = 0;
      S.nV = 26.8224; S.nD = 201.168;   // next speed and distance marks: one test each per sample
    }
    function markV(t, v) {
      var k = v * 3.6;
      if (S.t60 === 0 && v >= 26.8224) S.t60 = t;   // 60 mph
      if (S.t100 === 0 && k >= 100) S.t100 = t;
      if (S.t200 === 0 && k >= 200) S.t200 = t;
      S.nV = S.t60 === 0 ? 26.8224 : S.t100 === 0 ? 100 / 3.6 : S.t200 === 0 ? 200 / 3.6 : 1e9;
    }
    function markD(t, d, k) {
      if (S.t18 === 0 && d >= 201.168) { S.t18 = t; S.v18 = k; }
      if (S.t14 === 0 && d >= 402.336) { S.t14 = t; S.v14 = k; }
      if (S.t12 === 0 && d >= 804.672) { S.t12 = t; S.v12 = k; }
      if (S.t1m === 0 && d >= 1609.344) { S.t1m = t; S.v1m = k; }
      S.nD = S.t18 === 0 ? 201.168 : S.t14 === 0 ? 402.336 : S.t12 === 0 ? 804.672 : S.t1m === 0 ? 1609.344 : 1e12;
    }

    function upRpm(p) { return shiftLaw(idleR, redR, shProf, p); }
    // Full-throttle thrust in gear k at road speed s, from the three-point rated curve.
    function thrustEst(k, s) {
      var rpm = s / R * ratios[k] * fin / RPM;
      return rpm > redR ? 0 : curveT(rpm) * ratios[k] * fin * eta / R;
    }
    function qsBlip(dt, we, wg, aim) {   // quickshifter downshift: integral throttle onto the aim (P alone stalls under the engine's friction)
      var e = (aim - we) / wg, q = S.qbI + QS_KI * (e > 0 ? e : 3 * e) * dt;
      S.qbI = q > 1 ? 1 : q < 0 ? 0 : q;
    }
    function seedThr(T, w) {   // traction throttle integral: start where the engine makes T at w (torque ~ 1 - (1 - throttle)^2)
      var r0 = T / curveT(w / RPM); r0 = r0 > 1 ? 1 : r0 < 0 ? 0 : r0;
      var s0 = 1 - Math.sqrt(1 - r0);
      if (S.tcsI < 1 - s0) S.tcsI = 1 - s0;
    }
    function curveT(rpm) {   // full-throttle engine torque, three-point rated curve
      if (rpm <= cr[0]) return ct[0];
      if (rpm <= cr[1]) return cr[1] > cr[0] ? ct[0] + (ct[1] - ct[0]) * (rpm - cr[0]) / (cr[1] - cr[0]) : ct[1];
      return cr[2] > cr[1] ? ct[1] + (ct[2] - ct[1]) * (rpm - cr[1]) / (cr[2] - cr[1]) : ct[2];
    }

    function shiftTo(k) {
      if (k === g) return;
      var from = g, iOld = S.iG;
      setGear(k); S.since = 0;
      if (from < 0 || k < 0) { lock = false; S.shDur = 0; if (k < 0) S.c = 0; return; }
      shUp = k > from; S.shT = 0;
      S.shLim = Math.max(S.tqF, 0.1 * Tcap) * iOld / S.iG;   // clutch torque that keeps the pre-shift wheel torque
      qsSh = auto || dct ? 0 : shUp ? (qsU && S.pedal >= 0.05 ? 1 : 0) : qsD && S.wr * S.iG > 1.2 * idleW ? 2 : 0;   // up under drive; down above idle
      S.qbI = 0;
      if (qsSh === 1 || shUp && !auto && !dct) { var Fw = mEff * S.aF + kAero * S.v * S.v + Froll; S.shLim = (Fw > 0 ? Fw : 0) * (R + Jr / (mEff * R)) / (S.iG * eta); }   // quickshifter, manual up: the clutch torque of the pre-shift acceleration
      S.shDur = qsSh === 1 ? qsUpTime(S.weP / (redR * RPM)) : qsSh === 2 ? QS_DN : auto ? (shUp ? 0.25 : 0.5) : dct ? (shUp ? 0.09 : 0.35) : 0.35;
      if (!auto && !dct) lock = false;
      // coasting or braking downshift (automatic, dual clutch): keep the pre-shift wheel torque, never push more than 0.03 g above it
      dnPh = qsSh === 2 || !shUp && (auto || dct) && S.pedal < 0.05 && S.wr * S.iG > 1.2 * idleW ? 1 : 0;   // a gear under idle: plain open shift
      var Tw = out.T_clutch * iOld;
      S.shLo = Tw < 0 ? -Tw / S.iG : 0;
      S.shHi = ((Tw > 0 ? Tw : 0) + 0.03 * mGR) / S.iG;
    }

    function decide(T) {
      S.since += T; upWait = false;
      if (S.shDur > 0) return;
      if (direct) {   // single-speed direct drive: no gear shifts (neutral or single ratio)
        if (manualMode) {
          var wantD = Math.min(n, Math.max(0, Math.floor(S.req) || 0)) - 1;
          if (wantD !== g) { setGear(wantD); if (wantD < 0) { lock = false; S.c = 0; } }
        } else if (g < 0) setGear(0);
        return;
      }
      var v = S.v, w = S.wr * fin / RPM, pedal = S.pedal, brake = S.brake;   // w: gearbox-side rpm per unit gear ratio
      if (manualMode) {
        var want = Math.min(n, Math.max(0, Math.floor(S.req) || 0)) - 1;
        if (want !== g && (want < 0 || w * ratios[want] <= redR)) shiftTo(want);
        return;
      }
      var pG = pedal * S.sGov, up = upRpm(pG), k;
      if (g < 0) { for (k = 0; k < n - 1 && w * ratios[k] >= up; k++); shiftTo(v < 0.5 ? 0 : k); return; }
      if (v < 0.5 && g > 0 && S.c === 0) { setGear(0); return; }
      if (S.since < 0.6) { upWait = upDue(v, w, pG, up); return; }
      var rpm = w * ratios[g];
      if (kick) {
        kick = false;
        var lim = Math.min(0.9 * redR, 0.95 * up);
        for (k = 0; k < g; k++) if (w * ratios[k] < lim) { shiftTo(k); return; }
      }
      var low = g > 1 ? Math.max(1.4 * idleR, shProfDown * redR) : 1.4 * idleR;   // coasting: come down before the engine lugs; first gear only near idle
      if (g > 0 && rpm < low + brake * (0.4 * redR - low) && w * ratios[g - 1] < 0.85 * redR) { shiftTo(g - 1); return; }
      if (upDue(v, w, pG, up)) shiftTo(g + 1);
    }
    function upDue(v, w, pG, up) {   // the upshift the law asks for now, dwell aside
      if (S.brake >= 0.02 || S.pedal < 0.05 || g < 0 || g >= n - 1) return false;   // every gearbox holds its gear on lift-off (pedal < 5 %)
      var rpm = w * ratios[g], rpmUp = S.slip < 0.15 ? rpm : v / R * ratios[g] * fin / RPM;   // wheelspin: road speed
      if (rpmUp < up) return false;
      var s = pG > 0.8 && rpmUp > 0 ? v * redR / rpmUp : v;   // full throttle: the next gear must hold the speed this gear reaches at redline
      return thrustEst(g + 1, s) > kAero * s * s + Froll;
    }

    function step(dt, we, Tnet) {
      if (!(dt > 0)) return out;
      if (!(we === we)) we = 0;
      if (!(Tnet === Tnet)) Tnet = 0;
      if (dt !== lastDt) { lastDt = dt; invDt = 1 / dt; A = Jr * invDt; kq = dt < 0.05 ? dt * 20 : 1; ka = dt < 0.02 ? dt * 50 : 1; }
      var tqF = S.tqF + (Tnet - S.tqF) * kq;
      S.tqF = tqF; S.decT += dt;
      if (++decN >= DECIM) { decide(S.decT); decN = 0; S.decT = 0; }
      var v = S.v, wr = S.wr, c = S.c, iG = S.iG, pedal = S.pedal, brake = S.brake, wNL = S.wNL, shDur = S.shDur;
      var FmV = Fmax, FKV = FK, Fd = 0;   // tyre limit and slope at this speed
      if (dfK > 0) {
        Fd = dfK * v * v; var f1 = F1 + d1 * Fd, f2 = F2 + d2 * Fd; FmV = F2 > 0 && f2 < f1 ? f2 : f1; FKV = FmV / KAPPA;
        if (g >= 0) S.TgG = GRIP * FmV * (R + Jr / (mEff * R)) / (iG * eta);
      }
      var aE = S.aE + ((we - S.weP) * invDt - S.aE) * ka;   // engine acceleration, 20 ms filter (downshift blip lead)
      S.aE = aE; S.weP = we;

      // launch control: brake >= 0.5 and pedal >= 0.9 at rest; ignition cut above its rpm. Clutch open, then a launch clutch at that rpm,
      // capped at the grip; automatic: a brake-torque start, the converter loaded throughout. Traction control on until a shift or a lift
      if (S.lcW > 0) {
        if (lcOn && v < 0.3 && g >= 0 && shDur === 0 && brake >= 0.5 && pedal >= 0.9) { if (lcSt === 0) S.lnI = 0; lcSt = 1; lcG = g; }
        else if (lcSt === 1) lcSt = lcOn && pedal >= 0.9 && g === lcG ? 2 : 0;
        else if (lcSt === 2 && (!lcOn || pedal < 0.5 || brake >= 0.5 || shDur > 0 || g !== lcG)) lcSt = 0;
        if (lcSt !== 0) wNL = S.lcW;
      }

      // clutch or lock-up command
      var wg = wr * iG, pS = 1, pMin = 0, cut = false, ret = 0, hi = -1, lo = -1;   // >= 0: caps on the clutch torque that pushes / brakes the car
      var hold = brake > 0.1 && pedal >= 0.02 && v < 0.3 && g >= 0, slipCl = false, launch = false;   // slipCl: clutch slipping under power, capped at the grip
      // a slipping clutch under power passes no more than the tyre can take (traction control or launch control on)
      var gripOn = (tcsOn || lcSt !== 0) && g >= 0, Tg = gripOn ? S.TgG : -1;
      if (auto && gripOn && v < 0.3 && S.brP >= 0.1 && brake < 0.1 && pedal >= 0.5 && we > 1.2 * idleW) { S.rmpW = we; S.rmT = 0; cvSeed = true; }   // brake released at stall: the glide replaces the converter seed
      S.brP = brake;
      if (shDur > 0) {
        var shT = S.shT + dt, dw = we - wg, synced = dw < 0.03 * wg && dw > -0.03 * wg;
        S.shT = shT;
        if (qsSh === 1) {      // quickshifter up: clutch closed, throttle dip (ride-by-wire only), retard lead, then ignition cut until shDur and synced
          pS = qsP; c = 1; hi = S.shLim; slipCl = true;
          if (shT < QS_LEAD) ret = 45; else cut = true;
          var on1 = dw < 0.01 * wg && dw > -0.01 * wg;   // lock only on the gear: closing on a 3 % gap kicks the bike
          if ((shT >= shDur && on1) || shT >= QS_MAX) { shDur = 0; qsSh = 0; lock = on1; }
        } else if (!auto && !dct && qsSh === 0) {   // manual: lift, clutch open 0.20 s (0.05 s after the lift on an upshift), closed over 0.15 s, gas back over GAS_T
          pS = 0; S.gas = 0;
          if (!shUp && wg > 1) pMin = unit(-4 * dw / wg) * 0.7;   // heel-and-toe blip to the lower gear's speed
          c = shUp && shT < 0.05 ? c : shT < 0.2 || wg < 1.1 * idleW ? 0 : Math.min(unit((shT - 0.2) / 0.15), shUp ? (S.shLim + 0.1 * mGR / (S.iG * eta)) / Tcap : 0.2);
          slipCl = shUp;
          if (shUp && shT < 0.05) hi = S.shLim;   // up, the lift: no more than the pre-shift acceleration; closing: 0.1 g above it at most
          if ((shT >= shDur && synced) || shT >= 0.5) { shDur = 0; lock = wg > 1.1 * idleW; }
        } else if (shUp) {     // dct: 60° retard (DCT_RET); automatic: 20° retard. Clutch synchronises within the shift time, wheel torque capped
          ret = dct ? DCT_RET : 20;   // torque cut on the spark (a full cut on a full manifold bangs)
          slipCl = true;
          var rem = shDur - shT;
          c = dw < 0.01 * wg && dw > -0.01 * wg ? 1 : unit(Math.min((tqF > 0 ? tqF : 0) + Je * dw / (rem > 0.02 ? rem : 0.02), S.shLim) / Tcap);
          if ((shT >= shDur && synced) || shT >= 2 * shDur) { shDur = 0; lock = synced || dct; }
        } else if (dnPh > 0) { // coasting or braking downshift: the new gear's clutch keeps the pre-shift drag and never pushes
          var wp = we + 0.06 * aE;   // engine speed 60 ms ahead: the engine answers the throttle that late
          if (dnPh === 1) {    // synchronise: blip aimed under the gear's speed, the clutch drag does the rest
            if (qsSh && wg > 1) qsBlip(dt, we, wg, 0.97 * wg);
            pMin = wg > 1 ? (qsSh ? unit(-10 * (wp - 0.97 * wg) / wg + S.qbI) : unit(-4 * (wp - 0.97 * wg) / wg) * 0.7) : 0;   // quickshifter: the ECU opens the throttle wide
            c = qsSh ? 1 : unit(S.shLo / Tcap); hi = 0; if (qsSh) lo = S.shLo;   // quickshifter: clutch closed, its drag capped instead
            if (dw > -0.06 * wg) dnPh = 2;   // closing from below only adds braking
          }
          if (!qsSh && wp > wg && dw > -0.15 * wg) cut = true;   // the lead is trusted only near the target (firing pulses make aE jumpy); not on the quickshifter (its blip is limited by the engine, not the lag)
          if (dnPh === 2) {    // close over 0.1 s; push capped at the pre-shift wheel torque + 0.03 g, plus what slows the engine with the car;
            c += dt / 0.1; if (c > 1) c = 1;   // until synchronised, drag capped at the pre-shift drag + 0.05 g, the blip closes the rest
            hi = brake < 0.02 ? 0 : S.shHi + (S.aF < 0 ? -S.aF : 0) * Je * iG / R;   // coasting: engine friction follows the car alone
            if (dw < 0.01 * wg && dw > (qsSh ? -0.003 : -0.01) * wg) { if (c >= 1) shDur = 0; }   // quickshifter: its closed clutch locks from below only at the gear
            else {
              lo = S.shLo + 0.05 * mGR / iG;
              if (qsSh && wg > 1) qsBlip(dt, we, wg, wg);
              pMin = wg > 1 ? (qsSh ? unit(-10 * (wp - wg) / wg + S.qbI) : unit(-4 * (wp - wg) / wg) * 0.7) : 0;
            }
            if (!qsSh && dw > -0.005 * wg && pedal < 0.05) cut = true;   // on the gear: the blip still in the manifold must not push
          }
          if (dw > 0.005 * wg) cut = true;   // overshoot: ignition cut until the engine is back on the gear
          if (shT >= (qsSh ? QS_MAX : 2 * S.shDur)) shDur = 0;   // the quickshifter waits for the engine: closing on a gap would jerk
          if (shDur === 0) { dnPh = 0; if (dct || qsSh) lock = wg > 1.1 * idleW; else if (!lock) c = 0; qsSh = 0; }
        } else {               // dct and automatic downshift under power: open, blip to the new gear's speed
          c = 0;
          pMin = wg > 1 ? unit(-4 * dw / wg) * 0.7 : 0;
          if (we >= 0.97 * wg || shT >= shDur) { shDur = 0; if (dct && wg > 1.1 * idleW) { c = 1; lock = true; } }
        }
        S.shDur = shDur;
      } else if (g < 0) { c = 0; lock = false; }
      else if (direct) {       // single-speed direct drive: hydraulic coupling slips below ~50 km/h, locks smoothly above
        if (hold) { c = 0; lock = false; }
        else if (lock) { if (wg < 1.05 * idleW) { lock = false; c = 0; } else if (c < 1) { c += dt / 0.35; if (c > 1) c = 1; slipCl = true; } }
        else if (v >= 14 && wg > 1.2 * idleW) lock = true;
      } else if (auto) {
        if (lock) { if (wg < 1.1 * idleW) { lock = false; c = 0; } else if (c < 1) { c += dt * 5; if (c > 1) c = 1; } }
        else if (wg > (g > 0 ? 0.85 : 0.9) * we && wg > 1.2 * idleW) lock = true;   // near the coupling point, never lugging
      } else if (hold) { c = 0; lock = false; S.lnI = 0; }
      else if (lock) { if (wg < 1.1 * idleW) lock = false; else if (c < 1) { c += dt / 0.15; if (c > 1) c = 1; } }
      else if (pedal < 0.02) { c -= dt * 10; if (c < 0 || we < 0.8 * idleW) c = 0; if (wg > 1.3 * idleW) lock = true; }
      else {                   // launch: the clutch holds the engine at N_L until the gearbox catches up
        var el = we - wNL, lnI = S.lnI, u = (tqF + Kp * el + lnI) / Tcap, uM = Tg > 0 && Tg < Tcap ? Tg / Tcap : 1;   // no windup past the grip
        if (u >= uM) { u = uM; if (el < 0) lnI += Ki * el * dt; }
        else if (u <= 0) { u = 0; if (el > 0) lnI += Ki * el * dt; }
        else lnI += Ki * el * dt;
        S.lnI = lnI > Tcap ? Tcap : lnI < -Tcap ? -Tcap : lnI;
        if (atCap && we > 0.85 * wNL) u = uM;   // at the grip the engine's torque, not the clutch, holds N_L (one loop owns the speed)
        c = u; slipCl = true; launch = true;
        if (wg >= 0.97 * we) lock = true;
      }
      if (!launch) atCap = false;
      if (!auto && !direct && !(shDur > 0) && pedal < 0.02 && we > 1.03 * wg) hi = 0;   // lifted with the clutch slipping (a launch): it drags, never pushes
      if (!(shDur > 0) && S.gas < 1) { var gs = S.gas + dt / GAS_T; S.gas = gs > 1 ? 1 : gs; pS = S.gas; }
      if (slipCl && Tg >= 0 && (hi < 0 || Tg < hi)) hi = Tg;
      if (hold && we > wNL) cut = true;

      // torque converter / direct-drive hydraulic coupling (explicit); bypassed during a shift, where c is the gearbox clutch
      var Tp = 0, Tt = 0, wcM = -1;
      if ((auto || (direct && !hold && pedal >= 0.02)) && g >= 0 && shDur === 0) {   // direct: HydraCoup opens at idle/standstill (zero idle drag/stall)
        var sr = we > 1 ? wg / we : wg;
        if (sr > 1.5) sr = 1.5; else if (sr < 0) sr = 0;
        var s2 = sr * sr;
        Tp = (direct ? 0.25 * cvK : cvK) * we * we * (1 - s2 * s2);   // direct: 0.25, estimate (PR #39's runs), serves the low-speed slip check of test/core/vehicle.test.js "direct drive"
        if (Tp > Tcap) Tp = Tcap; else if (Tp < -Tcap) Tp = -Tcap;
        var kt = direct ? 1 : sr < 0.85 ? 1.8 - sr * 0.8 / 0.85 : 1;
        Tt = Tp * kt;
        // engine speed at which the turbine reaches the grip: the traction regulator holds the engine there (no flare, then no fall)
        if (auto && Tg > 0 && !lock && !hold && brake < 0.1 && pedal >= 0.05 && sr < 0.95) {
          wcM = Math.sqrt(Tg / (cvK * (1 - s2 * s2) * kt));
          if (!cvSeed && lcSt === 0 && we > 0.8 * wcM) { cvSeed = true; seedThr(Tg / kt, we); }   // start the throttle where the engine makes what the converter takes there
        }
      }

      // electric drive: constant wheel torque, then constant power, scaled like the engine by TCS and both governors; last 6 % to maxSpeed: taper (estimate)
      var Te = 0;
      if (eMaxW > 0 && g >= 0 && brake < 0.05 && pedal >= 0.02) {
        var sElPrev = S.sTcs < S.sGov ? S.sTcs : S.sGov; if (S.sRev < sElPrev) sElPrev = S.sRev;
        var tLim = eMaxW / (wr > 1 ? wr : 1);
        if (tLim > eMaxTq) tLim = eMaxTq;
        if (eMaxV > 0 && v > 0.94 * eMaxV) { var tf = (eMaxV - v) / (0.06 * eMaxV); tLim *= tf > 0 ? tf : 0; }
        Te = tLim * pedal * sElPrev;
      }

      if (pedal < 0.05 || brake >= 0.1) cvSeed = false;   // a new press, a new converter launch
      if (S.rmpW > 0) {   // the glide: an rpm floor falling from stall; the wheels may spin meanwhile
        S.rmT += dt; S.rmpW -= dt * RMP * S.rmpW; if (0.97 * we > S.rmpW) S.rmpW = 0.97 * we;   // it follows a flare up
        if (pedal < 0.5 || shDur > 0 || brake >= 0.1 || S.rmT > RMP_T) S.rmpW = 0;
      }

      // driven wheels: implicit in the clutch and the tyre slope, then saturation
      var B = A * wr + (Tt > 0 ? Tt * iG * eta : Tt * iG) + Te;
      var cap = g >= 0 ? c * Tcap : 0, capHi = hi >= 0 && hi < cap ? hi : cap, capLo = lo >= 0 && lo < cap ? lo : cap;
      var ki = kc * iG * (we >= wg ? eta : 1), Kx = FKV / (v > 2 ? v : 2), KR = Kx * R;
      var Tl = 0, Fx, w1, bt = B + KR * v, at = A + KR * R, onRoad = true;   // onRoad: the tyre is under its force peak
      if (cap > 0) {
        w1 = (bt + ki * we) / (at + ki * iG); Tl = kc * (we - w1 * iG);
        if (Tl > capHi || Tl < -capLo) { Tl = Tl > 0 ? capHi : -capLo; w1 = (bt + Tl * iG * (Tl > 0 ? eta : 1)) / at; }
      } else w1 = bt / at;
      Fx = Kx * (w1 * R - v);
      if (Fx > FmV || Fx < -FmV) {
        Fx = Fx > 0 ? FmV : -FmV; onRoad = false;
        var b2 = B - Fx * R;
        if (cap > 0) {
          w1 = (b2 + ki * we) / (A + ki * iG); Tl = kc * (we - w1 * iG);
          if (Tl > capHi || Tl < -capLo) { Tl = Tl > 0 ? capHi : -capLo; w1 = (b2 + Tl * iG * (Tl > 0 ? eta : 1)) / A; }
        } else w1 = b2 / A;
      }
      if (w1 < 0) w1 = 0;

      // body: resistances and brake oppose motion and never reverse it
      var Fb = brake * (Fd > 0 ? muMG + muA * Fd : muMG);
      var v1 = v + dt * (Fx - kAero * v * v - Froll - Fb) / mEff;
      if (v1 < 0) v1 = 0;
      if (v1 === 0 && brake > 0.05 && (Tl + Tt) * iG + Te < (Fb + FmV) * R) w1 = 0;   // the brakes hold the wheels at rest: a driven wheel must beat its brake and its tyre on the road
      var aF = S.aF + ((v1 - v) * invDt - S.aF) * ka;
      var slip = (w1 * R - v1) / (v1 > 2 ? v1 : 2);
      S.v = v1; S.wr = w1; S.c = c; S.aF = aF; S.slip = slip;

      // traction control and speed governor: PIs on the pedal scale
      // traction: spark retard proportional to the error (acts within a cycle), throttle integral at a bounded rate (40 ms manifold lag);
      // a launch whose clutch is at the grip cap holds N_L the same way
      var sTcs = 1, sGov = 1;
      if (gripOn) {
        if (launch && !atCap && Tg > 0 && Tl >= 0.98 * Tg) {   // clutch reaches the grip: start the throttle where the engine makes that torque
          atCap = true; seedThr(Tg, we);
        }
        var slD = S.slD + ((slip - S.slP) * invDt - S.slD) * ka; S.slD = slD; S.slP = slip;   // slip rate, 20 ms filter
        var es = slip - TCS_SLIP, ei = es + TC_TD * slD;   // the throttle integral stops once the slip is falling
        var wH = atCap ? 1.04 * wNL : lcSt === 2 ? -1 : wcM;   // just above N_L: the clutch stays at the grip; converter: its grip speed
        if (wH > 0) {   // speed holds: the spark answers the speed itself, the throttle integral its 50 ms lead (aE carries firing pulses)
          var en = (we - wH) / wH, enL = en + 0.05 * aE / wH; if (en > es) es = en; if (enL > ei) ei = enL; }
        if (S.rmpW > 0 && we < S.rmpW) { es = -1; ei = RMP_KP * (we - S.rmpW) / S.rmpW; }   // the glide: below the floor the slip error waits, the throttle opens
        var rT = TC_RET * es, dI = TC_KI * ei; if (dI < 0) dI *= tcK;   // boosted: the throttle reopens slower than the boost builds
        rT = rT < 0 ? 0 : rT > TC_RMAX ? TC_RMAX : rT;
        if (dI < 0 && atCap) dI *= 3;   // clutch launch: give the torque back faster than it was taken, no thrust hole
        dI = dI > TC_RATE ? TC_RATE : dI < -3 * tcK * TC_RATE ? -3 * tcK * TC_RATE : dI;
        var tcsI = S.tcsI + dI * dt;
        tcsI = tcsI < 0 ? 0 : tcsI > 1 ? 1 : tcsI;
        if (S.rmpW > 0 && tcsI > RMP_Q) tcsI = RMP_Q;   // the glide: the manifold stays charged, the spark takes the flare
        S.tcsI = tcsI; S.tcR = rT; sTcs = 1 - tcsI;
        if (rT > ret) ret = rT;
      } else { S.tcsI = 0; S.tcR = 0; }
      if (vLim > 0) {
        var eg = (v1 + 0.3 * aF - vLim) / vLim, govI = S.govI + 20 * eg * dt;   // 0.3 s of acceleration as lead
        govI = govI < 0 ? 0 : govI > 1 ? 1 : govI;
        S.govI = govI; sGov = 1 - unit(govI + 30 * eg);
      }
      // rev governor: PI on the log pedal scale, gains sized for the inertia of the engaged gear and the torque at the hold.
      // Only with the driveline on the road (clutch or lock-up closed, tyre under its peak) and no upshift due: otherwise the hard cut is the limiter.
      var sRev = 1;
      if (!hardCut && g >= 0 && shDur === 0 && lock && c >= 1 && onRoad && pedal >= 0.02 && !upWait) {
        var er = w1 * iG - wRev, revI = S.revI;   // wheel-side engine speed: no lag, and it follows the tyre slip
        var tOp = (kAero * v1 * v1 + Froll) * R / (iG * eta) + REV_FRIC * tRev;   // torque the throttle sets at the hold
        var inB = revBst && tOp > REV_BOOST_T * tRev;   // held in boost
        var kp = (inB ? REV_BOOST : 1) * REV_WC * jRev / (REV_EXP * tOp);
        if (er > 0 && revI === 0 && S.sRev === 1) revI = tOp < tRev ? Math.log(tRev / tOp) : 0;   // engaging: start at the road-load throttle
        var ki = (inB ? REV_BOOST * REV_BOOST : 1) * REV_WI * kp;
        revI += (er > 0 && revI < REV_KNEE && ki < REV_KISAT ? REV_KISAT : ki) * er * dt;
        revI = revI < 0 ? 0 : revI > REV_ZMAX ? REV_ZMAX : revI;
        S.revI = revI;
        var z = revI + kp * er;
        if (z > 0) sRev = Math.exp(z > REV_ZMAX ? -REV_ZMAX : -z);
      } else S.revI = 0;
      S.sTcs = sTcs; S.sGov = sGov; S.sRev = sRev;

      // run clock (CONTRAT §4): armed at rest, or creeping from rest without gas; starts when, armed, pedal >= 0.2 with brake < 0.1
      var kmh = v1 * 3.6;
      if (running) {
        if (kmh >= 0.5) moved = true;
        if (moved ? kmh < 0.5 : pedal < 0.2 || brake >= 0.1) { running = false; armed = true; }   // back at rest, or a press that went nowhere
        else {
          var tRun = S.tRun + dt, dist = S.dist + v1 * dt;
          S.tRun = tRun; S.dist = dist;
          if (kmh > S.vmax) S.vmax = kmh;
          if (v1 >= S.nV) markV(tRun, v1);
          if (dist >= S.nD) markD(tRun, dist, kmh);
        }
      } else {
        if (kmh < 0.5) armed = true;
        else if (armed && (kmh >= 10 || pedal >= 0.05)) armed = pedal >= 0.2 && brake < 0.1;   // left rest under gas: armed only if it starts now
        if (armed && pedal >= 0.2 && brake < 0.1) {
          running = true; armed = false; moved = kmh >= 0.5; clearRun();
          S.roll = moved ? kmh : 0; S.vmax = kmh;
        }
      }

      out.T_clutch = Tl + Tp;
      var sEl = sTcs < sGov ? sTcs : sGov; if (sRev < sEl) sEl = sRev;
      var sc = pS * sEl;   // electronics never look like a lift: pedal × scale >= PFLOOR while the foot is down
      if (pS > 0 && pedal >= PFLOOR && sc * pedal < PFLOOR) sc = PFLOOR / pedal;
      out.pedalScale = sc;
      out.pedalMin = pMin; out.ignCut = cut; out.retard_deg = ret; out.revHold = sRev < 0.99;
      return out;
    }

    function setControls(p) {
      if (!p) return;
      if (p.pedal !== undefined) {
        var np = unit(+p.pedal);
        if (np > 0.8 && S.pedal <= 0.8) kick = true; else if (np <= 0.8) kick = false;
        S.pedal = np; launchSpeed();
      }
      if (p.brake !== undefined) S.brake = unit(+p.brake);
      if (p.shiftMode !== undefined) manualMode = p.shiftMode === 'manual';
      if (p.gearReq !== undefined && +p.gearReq === +p.gearReq) S.req = +p.gearReq;
      if (p.tcs !== undefined) tcsOn = !!p.tcs;
      if (p.launch !== undefined) lcOn = !!p.launch;
      if (p.runReset !== undefined && p.runReset !== resetTag) { resetTag = p.runReset; reset(); }
    }

    function telemetry(t) {
      t.speed_kmh = S.v * 3.6; t.gear = g + 1; t.gearCount = n; t.clutch = S.c; t.slip = S.slip;
      t.accel_g = S.aF / G; t.distance_m = S.dist; t.shifting = S.shDur > 0;
      t.tcsActive = S.sTcs < 0.99 || S.tcR > 1; t.speedLimited = S.sGov < 0.999; t.launchActive = lcSt === 1;
      var r = t.run;
      if (!r || typeof r !== 'object') r = t.run = {};
      r.armed = armed; r.rolling_kmh = S.roll; r.t_s = S.tRun; r.t60mph_s = S.t60; r.t100_s = S.t100; r.t200_s = S.t200;
      r.t18mile_s = S.t18; r.v18mile_kmh = S.v18; r.t14mile_s = S.t14; r.v14mile_kmh = S.v14;
      r.t12mile_s = S.t12; r.v12mile_kmh = S.v12; r.t1mile_s = S.t1m; r.v1mile_kmh = S.v1m; r.vmax_kmh = S.vmax;
      return t;
    }

    function reconfigure(cf) {
      var oldR = R;
      load(cf);
      setGear(g >= n ? n - 1 : g);
      S.wr = S.wr * oldR / R;
    }

    load(vcfg);
    reset();
    return { setControls: setControls, step: step, telemetry: telemetry, reconfigure: reconfigure };
  };
}
if (typeof module !== 'undefined') module.exports = esVehicle;
