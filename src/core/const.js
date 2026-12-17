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
    // §7 crank and load
    fmepA: 1.0, fmepB: 0.0244, fmepC: 0.00243, jBase: 0.06, jPerL: 0.04,
    gearJ: [0, 0, 2.5, 5, 9], starterT: 90, starterFade: 400, starterOff: 500, starterTime: 3, stallRpm: 150,
    holdBw: 4, holdIw: 0.8,
    // §8 ECU
    idleCdaMin: 0.002, idleCdaMax: 0.08, idleMapKp: 0.04, idleMapKi: 0.02, idleItbGain: 0.25, idleHoldoff: 1, idleSoftWind: 1, idleBandT: 1.5, idleMapI0: 28, idleUKp: 4, idleUKi: 6, idleRpmHz: 10, mapHz: 20, lambdaRich: 0.88, ca50Base: 8, ca50Idle: 14, ca50PerKPa: 0.06,
    limiterHyst: 120, decelCutAbove: 600, decelMap: 22, decelResume: 250, popsAbove: 900, popsThrottle: 0.06, popsProb: 0.35,
    vvtOvl: 10, dieselGovKp: 0.5, dieselGovKi: 1,
    // tunables: idle load feed-forward (indicated efficiency x VE), P gain multiplier below the setpoint, manifold fill (MAP deficit threshold, gain)
    idleFfEta: 0.38, idleKpUp: 3, idleFillE: 0.1, idleFillK: 300,
    // §12 temperatures
    tPortStart: 700, tPortTau: 0.3, tCylPortTau: 0.02,
    kPrimary: 0.92, kCollector: 0.85, kAfterCat: 0.72, kMid: 0.60, kMuffler: 0.50, kTip: 0.42,
    // §10 elements
    // mufDia was 3.4 (3.4·d chamber = low-pass, knee near 100 Hz: stock 31-38 dB under straight); mufLen1 0.45, baffleLen 0.10
    // were raised so the note rises with revs; absGain was 0.8 (sport line too close to straight). docs/rapports/noyau-echappement-diag.md
    // packed stock muffler + resonator chambers: 15-25 dB broadband insertion loss (Munjal, Acoustics of Ducts and Mufflers, §4.5/§8.4;
    // Bies & Hansen, Engineering Noise Control, §9.8); 1400 Hz per-pass low-pass damps the ~750 Hz chamber passband (-2.2 dB/pass in c1/c2,
    // -1.1 dB/pass in resonator) while keeping low-order firing harmonics (<= 467 Hz) within 2.6 dB.
    catLossDb: 1.5, catFc: 3000, resLen: 0.35, resDia: 2.2, resGain: 1, resFc: 1400, mufLen1: 0.7, mufLen2: 0.28, mufDia: 2.0, mufGain: 0.88, mufFc: 1400, baffleLen: 0.30, baffleCd: 1.0,
    boxLen: 0.30, filterGain: 0.8, filterFc: 2500, absLen: 0.5, absGain: 0.6, absFc: 2500,
    // spec.exhaust.factory, stock line only: factors on the chambered muffler's [chamber dia, chamber lengths, gain, fc, baffle Cd]
    factoryMuf: { quiet: [1.2, 1.15, 0.92, 0.8, 0.9], standard: [1, 1, 1, 1, 1], sport: [0.75, 0.85, 1.13, 1.7, 1.25] },
    // §9 throttle in a runner (between two pipes of one section): full-open CdA = thrRunFull x runner area; position of the
    // individual throttles along the runner, fraction of its length from the box
    thrRunFull: 3, thrPosIndiv: 0.35,
    collectorLen: 0.25, hLen: 0.15, shortPipe: 0.1,
    // §13 noise and radiation
    nzEx: 0.03, nzIn: 0.015, nzThrottle: 0.01, nzFc: 4000, nzThrottleFc: 4000, nzHp: 300,
    jetK: 0.03, jetLo: 500, jetHi: 5000,
    // exhaust tip radiates rho0*dQ/dt = (T/T0)*dm/dt; the level stays calibrated at tRadRef (K), a firing tip near wide open
    tRadRef: 700,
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
  ES.clamp = function (x, a, b) { return x < a ? a : x > b ? b : x; };
  ES.smoothstep = function (a, b, x) {
    var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
}
if (typeof module !== 'undefined') module.exports = esConst;
