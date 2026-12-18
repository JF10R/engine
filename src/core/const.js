// Physical constants, tunables (docs/PHYSIQUE.md) and small pure helpers. Every tunable lives in ES.K.
function esConst(ES) {
  // CONTRAT §4: what this kernel really simulates; the page labels the rest "not simulated yet"
  ES.features = { induction: true, drive: false };   // drive: set by esLoad when the vehicle part is loaded
  ES.K = {
    // §1 gas
    P0: 101325, T0: 293.15, R: 287,
    gAir: 1.40, gExh: 1.33, gCylFresh: 1.36, gCylBurned: 1.27,
    qAir: 2.95e6, LHV: 42.8e6, AFRs: 14.5, afrGas: 14.7,
    // §2 orifice
    orK: 0.6847, orB: 0.528, cdaMin: 1e-9,
    // §3 pipes
    pipeLossPerM: 0.02, pipeFricF: 0.03, flowMTau: 0.02, oeMmax: 0.5, pipeFcNum: 9000, pipeDcHz: 2, delaySlew: 0.002, cBuffer: 330, delayMin: 1.5,
    // §5 volume <-> pipe connection
    boreSpacing: 1.1,
    // §6 cylinder
    cdIn: 0.62, cdEx: 0.68, liftExp: 1.5, curtainMax: 0.85,
    wallCw: 3.5, wallT: 450, wallEvery: 4,
    eta: 0.93, wiebeA: 5, burnBase: 42, burnXr: 2.2, burnLoad: 0.3, burnMin: 30, burnMax: 110,
    cycVar: 0.08, ca50Spread: 5, burnSpread: 0.12, etaSpread: 0.03,
    dieselPreDur: 6, dieselDiffDur: 45, dieselSoc: -4,
    // §6b rotary (Wankel), all estimates, none sourced; each serves the rated-power check of the rotaries (RX-8 in the catalogue, 787B and RX-7 parked)
    rotaryCdIn: 0.78, rotaryCdEx: 0.80,   // port discharge coefficients: estimate, sharp-edged port next to cdIn/cdEx of valves
    rotaryLeakH: 1.8e-5,                  // apex-seal gap (m): estimate; costs the 787B 78 kW at 9000 rpm, breath 1 (A/B vs gap 0)
    rotaryLeakCd: 0.65,                   // apex-seal gap discharge coefficient: estimate
    rotaryBurnScale: 1.25,                // burn duration x1.25 for the long, thin chamber: estimate (shaft degrees)
    rotaryCa50: 10,                       // CA50 at load (deg after TDC): estimate, the piston ca50Base role
    rotaryWallK: 0.65,                    // Woschni factor on the chamber: estimate
    // §7 crank and load
    fmepA: 1.0, fmepB: 0.0244, fmepC: 0.00243, jBase: 0.06, jPerL: 0.04,
    gearJ: [0, 0, 2.5, 5, 9], starterT: 90, starterFade: 400, starterOff: 500, starterTime: 3, stallRpm: 150,
    holdBw: 4, holdIw: 0.8,
    // §8 ECU
    idleCdaMin: 0.002, idleCdaMax: 0.08, idleMapKp: 0.04, idleMapKi: 0.02, idleItbGain: 0.25, idleHoldoff: 1, idleSoftWind: 1, idleBandT: 1.5, idleMapI0: 28, idleUKp: 4, idleUKi: 6, idleRpmHz: 10, mapHz: 20, lambdaRich: 0.88, ca50Base: 8, ca50Idle: 14, ca50PerKPa: 0.06,
    limiterHyst: 120, decelCutAbove: 600, decelMap: 22, decelResume: 250, popsAbove: 900, popsThrottle: 0.06, popsProb: 0.35,
    vvtOvl: 10, dieselGovKp: 0.5, dieselGovKi: 1,
    // §14 torque reference when the maker publishes none (ES.torqueRef): peak = 1.15 x the torque at rated power, at 0.7 x
    // rated-power speed. Estimates, the values config.js and vehicle.js used before they shared them
    tqPerPow: 1.15, tqRpmPow: 0.7,
    // tunables: idle load feed-forward (indicated efficiency x VE), P gain multiplier below the setpoint, manifold fill (MAP deficit threshold, gain)
    idleFfEta: 0.38, idleKpUp: 3, idleFillE: 0.1, idleFillK: 300,
    // §8 idle law of issue #9; "estimate" = set by catalogue runs, no source
    idleDeadband: 0.04,     // unloaded, idleKpUp acts only below 1 - 0.04 of idle: the per-cycle band issue #9 judges
    idleSagAdv: 0.94,       // spark torque reserve starts below 0.94 x idle (a 6 % sag): estimate
    idleAdvSag: 0.12,       // ... full reserve at a sag of 0.12 x idle (at least idleAdvSagMin rpm): estimate
    idleAdvSagMin: 60,      // rpm: estimate
    idleAdvLoad: 0.12,      // ... or at a driveline load of 0.12 x rated torque (at least idleAdvLoadMin N.m): estimate
    idleAdvLoadMin: 20,     // N.m: estimate
    idleLoadRise: 5,        // driveline load seen 5x faster rising (50 Hz) than falling (idleRpmHz): estimate
    idleRefVd: 2.0,         // L: idleMapKp holds for a 2.0 L at default inertia (stage-1 test-i4); engine.js S.kpN scales it
    idleRefRpm: 750,        // rpm: idle of that reference engine (test-i4)
    idleKpOvl: 0.007,       // per degree of idle overlap above vvtOvl: rise of the local torque/MAP slope; low end of 0.007..0.038 measured (9 plenum engines): estimate
    idleHoldoffSag: 0.9,   // the after-start hold ends early below 0.9 x idle: estimate
    idleKiBand: 0.05,       // integrator speeds up beyond a 5 % speed error (the band issue #9 accepts) ...
    idleKiOver: 2.0,        // ... x2.0 above idle when unloaded: estimate
    idleKiUnder: 1.5,       // ... x1.5 below idle: estimate
    idleStartT: 4,          // s after start before idle is judged (test/acceptance/idle.test.js): estimate
    // start MAP and MAP floor for plenum engines whose idle overlap dilutes the charge (overlap net of VVT, degrees)
    idleOvlStart: 25,       // overlap above which the start MAP rises: estimate
    idleMapPerOvl: 0.65,    // kPa per degree beyond idleOvlStart: estimate ...
    idleMapAddMax: 22,      // ... at most +22 kPa, i.e. start MAP <= 50 kPa: estimate
    idleOvlFloor: 32,       // overlap above which a MAP floor holds near idle: estimate
    idleFloorBase: 28,      // kPa at idleOvlFloor: = idleMapI0, the start MAP of a mild cam
    idleFloorPerOvl: 1.0,   // kPa per degree: estimate
    idleFloorMax: 44,       // ... at most 44 kPa: estimate
    idleFloorBand: 50,      // rpm: the floor is whole at idle - 50 and gone at idle + 50 (estimate; held up to idle + 250, the Jesko and Agera RS sat 21-25 % high)
    idleFloorIdleMax: 1500, // rpm: race idles above this keep 28 kPa (boosted F2, 963 held within 1 % there): estimate
    // light crank: inertia_kgm2 below 0.7 x the default (jBase + jPerL x Vd); a control heuristic, not physics
    idleLightJr: 0.7,       // estimate
    tipInBand: 1.6,         // light twin tip-in below 1.6 x idle: pedal filter x tipInFilter (25 Hz -> 1.25 Hz): estimate
    tipInFilter: 0.05,      // estimate
    backflowBand: 1.8,      // below 1.8 x idle, exhaust backflow carries the port's burned fraction, not 1: estimate
    backflowFloor: 30,      // kPa: ... also on engines whose MAP floor exceeds 30 kPa (big overlap): estimate
    decelCutGap: 300,       // rpm between decel-cut entry and its (inertia-raised) resume speed: estimate
    // §12 temperatures
    tPortStart: 700, tPortTau: 0.3, tCylPortTau: 0.02,
    kPrimary: 0.92, kCollector: 0.85, kAfterCat: 0.72, kMid: 0.60, kMuffler: 0.50, kTip: 0.42,
    // §10 elements
    catLossDb: 1.5, catFc: 3000, resLen: 0.35, resDia: 2.2, mufLen1: 0.45, mufLen2: 0.28, mufDia: 3.4, mufGain: 0.88, mufFc: 3500, baffleLen: 0.10, baffleCd: 1.0,
    boxLen: 0.30, filterGain: 0.8, filterFc: 2500, absLen: 0.5, absGain: 0.8, absFc: 2500,
    // §9 throttle in a runner (between two pipes of one section): full-open CdA = thrRunFull x runner area; position of the
    // individual throttles along the runner, fraction of its length from the box; open trumpet lip/shaft damping per pass
    thrRunFull: 3, thrPosIndiv: 0.35, hornGain: 0.85,
    collectorLen: 0.25, hLen: 0.15, shortPipe: 0.1,
    // §13 noise and radiation
    nzEx: 0.03, nzIn: 0.015, nzThrottle: 0.01, nzFc: 4000, nzThrottleFc: 4000, nzHp: 300,
    jetK: 0.03, jetLo: 500, jetHi: 5000,
    mechGain: 2e-9, mechF: [700, 1400, 2600], mechQ: [4, 5, 6], clickGain: 10, injGain: 6.7, sheetGain: 0.0005, sheetFc: 1200,
    outHp: 12, fadeOut: 0.03, fadeIn: 0.06, swapSettle: 0.04, flowTau: 0.3, rmsTau: 0.1, envAtt: 0.06, envRel: 0.3, gainSmooth: 0.02
  };

  // mulberry32: seeded, deterministic, returns a function giving floats in [0, 1).
  ES.rng = function (seed) {
    var s = (seed >>> 0) || 0x9E3779B9;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // Standard normal from a uniform source (Box-Muller, one value per call).
  ES.gauss = function (rnd) {
    var u = rnd(); if (u < 1e-12) u = 1e-12;
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * rnd());
  };
  // §14 torque reference (N.m) and its speed: the rated figures, else from the power pKW (kW) at nP (rpm); 0 with neither.
  // The one fallback for config.js (tRated, tqCap), induction.js (boost target, turbo size) and vehicle.js (thrust curve).
  ES.torqueRef = function (rated, pKW, nP) { return rated.torque_Nm > 0 ? rated.torque_Nm : pKW > 0 && nP > 0 ? ES.K.tqPerPow * pKW * 1000 / (nP * Math.PI / 30) : 0; };
  ES.torqueRefRpm = function (rated, nP) { return rated.torque_rpm > 0 ? rated.torque_rpm : nP > 0 ? ES.K.tqRpmPow * nP : 0; };
  ES.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  ES.smoothstep = function (a, b, x) {
    var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
}
if (typeof module !== 'undefined') module.exports = esConst;
