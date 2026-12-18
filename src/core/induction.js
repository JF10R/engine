// §11 Forced induction parts (docs/PHYSIQUE.md §11): turbocharger (compressor, turbine, shaft, wastegate, whistle) and
// crank-driven blowers. Standalone: pressures (Pa), flows (kg/s) and temperatures (K) come in as arguments; no network.
// Per-sample functions allocate nothing and return reused objects. Needs ES.K, ES.rng (const.js) and ES.orifice (orifice.js).
function esInduction(ES) {
  var K = ES.K, P0 = K.P0, T0 = K.T0, R = K.R, CP = 1005, RPM = Math.PI / 30, TWO_PI = 2 * Math.PI;
  // stage-2 constants ⚙, here until const.js is reopened
  var IK = {
    PRref: 2.5, nRefA: 185000, nRefB: 85000, cap: 1.30, Jsmall: 1.2e-5, Jbig: 6e-5,
    etaT: 0.65, etaC: 0.7, expT: 0.248, expC: 0.286, Tsize: 1100, Tnom: 320, fillNom: 0.9,
    xA: 0.18, xB: 0.6, mrefA: 1.4, mrefB: 0.8, exhPerAir: 1.07,
    // balance flow x atK (lot 2): at the bare x the balance at the target is neutral, the shaft stayed low (GTI 39 kPa for 93
    // at 1500 rpm); turbine area x 0.8 reached it on gasoline, the diesels needed x 0.52 (TDI 87 kPa for 118 at x 0.65)
    atK: 0.65,
    atKD: 0.52,
    idleFrac: 0.15,            // turbo idle speed / N_ref: floor of the shaft
    fricRef: 500,              // bearing loss (W) at N_ref, grows with omega^2 (unmeasured; spool-down tau J*w_ref^2/500 ~ 16 s)
    // spread 0.02 -> 0.025: with both wastegates holding the target the V8 twin shafts sat 0.19 % apart (9c wants > 0.2), 0.34
    // at 0.025; areas 1.051 apart (core test: 1.02 to 1.06). detune: +/-2.2% per-shaft wheel trim on 3- and 4-turbo configs so
    // adjacent shafts stay well above Gate 9c's 0.2% across all layouts and rpms without moving 1- and 2-turbo engines.
    wgMax: 3, wgKp: 4, wgKi: 8, spread: 0.025, detune: 0.022,
    // two-stage sequential staging: default switchover at 0.55 x redline, +/-350 rpm smoothstep (clamped to 6% redline), 80 ms actuator lag
    stageFrac: 0.55, stageHalf: 350, stageTau: 0.08,
    // wastegate actuator lag (s): opening by the PI each sample made the orifice a modulator, test I4 straight pipe
    // 4000 rpm 2.0 dB quieter per unit of air than NA (9j), 11.1 with 10 ms; 30 ms made the GTI no-valve lift-off +0.2 dB(A) (9m)
    wgTau: 0.01,
    prMin: 1.2, prMax: 3.5, bmepRef: 12.5e5, prFactor: 1.08,
    // diesel: at 12.5 bar the Cummins made 902/1084 N.m and the TDI 256/320 on target (lot 2); 10.2 from torque ~ (P0 + boost)
    bmepRefD: 10.2e5,
    // whistle levels, non mesurés: wS 0.01 -> 0.0022 (9m full load vs 9d), wB 0.012 -> 0.0065 (9l), wH 0.005 -> 0.0014 (9l hiss)
    blades: 6, fadeLo: 8000, fadeHi: 10000, wS: 0.0022, wB: 0.0065, wH: 0.0014, hissFc: 3500,
    blowerRatio: 2, blowerSwept: 0.57, blowerFill: 0.9, centriNref: 60000,   // swept 0.55 -> 0.57 and / (1 - leak): stage 2 measurement
    lobes: { roots: 6, twinscrew: 8 }, depth: { roots: 0.3, twinscrew: 0.1 }, leak: { roots: 0.15, twinscrew: 0.08 },
    rootsEta: 0.85, teeth: 30, wGear: 0.002,
    // wiring (stage 2) ⚙: charge volume / Vd, compressor-inlet pressure smoothing (Hz), blow-off valve (area / throttle
    // area, vent pipe length m, opening time s, turbulence n), Roots bypass (area / throttle area, pedal open..shut, time s),
    // intercooler (T = T0 + icK (T_out - T0)), outlet temperature smoothing (s), rich mixture above this boost (kPa)
    // bovNoise 0.3 -> 0.015: at 0.3 the GTI vent sat 22 dB(A) over full load (9m), past where it scales with n
    chargeVol: 1.5, pinHz: 500, bovArea: 0.25, bovLen: 0.05, bovTau: 0.01, bovNoise: 0.015,
    bpArea: 1, bpLo: 0.25, bpHi: 0.55, bpTau: 0.05, icK: 0.3, tOutTau: 0.3, richKPa: 20,
    centriMargin: 1.25,        // centrifugal PR_ref - 1 x this: inlet depression, throttle drop, real filling (measured, V8 6900 rpm)
    reqLo: 0.4, reqHi: 0.9     // wastegate target = boost x ramp of the pedal (0 at reqLo, full at reqHi): the ECU's load request
  };
  ES.IK = IK;

  function fail(msg) { throw new Error('buildInduction: ' + msg); }
  function finite(x) { return typeof x === 'number' && isFinite(x); }
  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

  // Upstream pressure that pushes mdot through an orifice of area A into P_down, same law as the network (§2).
  function upstreamFor(A, mdot, T, Pdown) {
    var lo = Pdown, hi = 50 * Pdown;
    for (var i = 0; i < 80; i++) { var mid = 0.5 * (lo + hi); if (ES.orifice(mid, 0, T, Pdown, 0, T, A) < mdot) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }
  function turbinePower(mdot, Tup, Pup, Pdown) {
    return Pup > Pdown ? IK.etaT * mdot * CP * Tup * (1 - Math.pow(Pdown / Pup, IK.expT)) : 0;
  }
  function compressorPower(mdot, Tin, PR) {
    return PR > 1 && mdot > 0 ? mdot * CP * Tin * (Math.pow(PR, IK.expC) - 1) / IK.etaC : 0;
  }
  // Compressor map (§11): flow at shaft speed w and pressure ratio PR; 0 once PR reaches PR_max(w).
  function compFlow(u, w, PR) {
    var r = w / u.omegaRef, prm = 1 + (u.PRref - 1) * r * r;
    if (prm <= 1) return 0;
    var e = PR > 1 ? (PR - 1) / (prm - 1) : 0;
    return e >= 1 ? 0 : u.mRef * r * Math.sqrt(1 - e * e);
  }
  // Shaft speed at which the compressor delivers mdot at PR (bisection; compFlow rises with w past the surge line).
  function equilibriumOmega(u, PR, mdot) {
    var lo = u.omegaRef * Math.sqrt(Math.max(0, PR - 1) / (u.PRref - 1)), hi = u.omegaCap;
    if (compFlow(u, hi, PR) < mdot) return hi;
    for (var i = 0; i < 80; i++) { var mid = 0.5 * (lo + hi); if (compFlow(u, mid, PR) < mdot) lo = mid; else hi = mid; }
    return 0.5 * (lo + hi);
  }
  ES.inductionLaws = { upstreamFor: upstreamFor, turbinePower: turbinePower, compressorPower: compressorPower, compFlow: compFlow, equilibriumOmega: equilibriumOmega };

  // Turbine area: wastegate shut, gas at 1100 K, the turbine balances the compressor at the target from x*m_nom (§11).
  function sizeTurbine(u) {
    var mAir = u.x * u.mNom / u.count, mT = IK.exhPerAir * mAir;
    var wEq = equilibriumOmega(u, u.PRt, mAir), need = compressorPower(mAir, T0, u.PRt) + u.fric * wEq * wEq;
    var lo = Math.log(1e-6), hi = Math.log(0.05);
    for (var i = 0; i < 60; i++) {
      var mid = 0.5 * (lo + hi), A = Math.exp(mid);
      if (turbinePower(mT, IK.Tsize, upstreamFor(A, mT, IK.Tsize, P0), P0) > need) lo = mid; else hi = mid;
    }
    return Math.exp(0.5 * (lo + hi));
  }

  // Resolves the induction list (tune.induction, else spec.induction) into plain JSON-able values; throws a clear Error.
  ES.buildInduction = function (spec, tune) {
    if (!spec || typeof spec !== 'object') fail('engine spec is missing');
    tune = tune || {};
    var fromTune = Array.isArray(tune.induction), list = fromTune ? tune.induction : spec.induction || [];
    if (!Array.isArray(list)) fail('induction must be an array');
    var vd = spec.displacement_cc > 0 ? spec.displacement_cc * 1e-6
      : spec.bore > 0 && spec.stroke > 0 && spec.cylinders > 0 ? Math.PI / 4 * spec.bore * spec.bore * spec.stroke * spec.cylinders * 1e-9 : 0;
    if (!(vd > 0)) fail('displacement is missing');
    var redline = finite(tune.redline) ? tune.redline : spec.redline;
    if (!(redline > 0)) fail('redline is missing');
    var rated = spec.rated || {}, est = Array.isArray(spec.estimated) ? spec.estimated : [];
    var units = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (!e || typeof e !== 'object') fail('entry ' + i + ' is invalid');
      // target: the tune's, else the catalogue's, else (catalogue figure marked estimated) derived from the rated torque
      var boost = e.boost_kPa;
      if (!(fromTune && finite(boost)) && (est.indexOf('boost_kPa') >= 0 || !finite(boost))) {
        if (rated.torque_Nm > 0) boost = (clamp(IK.prFactor * 4 * Math.PI * rated.torque_Nm / vd / (spec.fuel === 'diesel' ? IK.bmepRefD : IK.bmepRef), IK.prMin, IK.prMax) - 1) * P0 / 1000;
        else if (!finite(boost)) fail('entry ' + i + ': target boost pressure is missing');
      }
      boost = clamp(boost, 5, 250);   // resolved target; the page shows this one, not the request
      var PRt = 1 + boost * 1000 / P0, mNom = (P0 + boost * 1000) / (R * IK.Tnom) * vd * redline / 120 * IK.fillNom;
      if (e.type === 'turbo') {
        var count = e.count === 2 || e.count === 3 || e.count === 4 ? e.count : 1;
        var seq = e.arrangement === 'sequential' && (count === 2 || count === 4);
        var stageRpm = seq ? (finite(e.stage_rpm) ? clamp(e.stage_rpm, 0.25 * redline, 0.85 * redline) : IK.stageFrac * redline) : 0;
        var stageHw = seq ? Math.min(IK.stageHalf, 0.06 * redline) : 0;
        var stageLo = seq ? Math.max(0.2 * redline, stageRpm - stageHw) : 0;
        var stageHi = seq ? Math.min(0.92 * redline, stageRpm + stageHw) : 0;
        // sequential primary receives 2x the exhaust flow below stageRpm, so larger wheels still spool at rated.torque_rpm
        var seqShare = seq && rated.torque_rpm > 0 ? 1 + (1 - ES.smoothstep(stageLo, stageHi, rated.torque_rpm)) : 1;
        var size = finite(e.size) ? clamp(e.size, 0, 1)
          : rated.torque_rpm > 0 ? clamp((seqShare * rated.torque_rpm / redline - IK.xA) / IK.xB, 0, 1) : 0.5;
        // 3 or 4 turbos: wheels scaled down from a pair's to the air each one moves (same tip speed: speed / d, inertia x d^5)
        var dW = count > 2 ? Math.sqrt(2 / count) : 1;
        var nRef = (IK.nRefA - IK.nRefB * size) / dW, omegaRef = nRef * RPM;
        boost = Math.min(boost, (IK.PRref - 1) * IK.cap * IK.cap * P0 / 1000); PRt = 1 + boost * 1000 / P0;   // what the wheel holds at zero flow
        var u = { type: 'turbo', count: count, arrangement: seq ? 'sequential' : (e.arrangement === 'parallel' || count >= 2 ? 'parallel' : 'single'),
          bov: e.bov === 'atmo' || e.bov === 'none' ? e.bov : 'recirc', size: size, boost_kPa: boost, PRt: PRt, PRref: IK.PRref,
          nRef: nRef, omegaRef: omegaRef, omegaCap: IK.cap * omegaRef, omegaIdle: IK.idleFrac * omegaRef,
          J: (IK.Jsmall + (IK.Jbig - IK.Jsmall) * size) * Math.pow(dW, 5), mNom: mNom, mRef: (IK.mrefA + IK.mrefB * size) * mNom / count,
          x: (IK.xA + IK.xB * size) * (spec.fuel === 'diesel' ? IK.atKD : IK.atK), fric: IK.fricRef / (omegaRef * omegaRef), At: 0 };
        if (seq) { u.stageRpm = stageRpm; u.stageLo = stageLo; u.stageHi = stageHi; }
        u.At = sizeTurbine(u);
        units.push(u);
      } else if (e.type === 'supercharger') {
        var kind = e.kind === 'twinscrew' || e.kind === 'centrifugal' ? e.kind : 'roots';
        var b = { type: 'supercharger', kind: kind, boost_kPa: boost, PRt: PRt, teeth: IK.teeth };
        if (kind === 'centrifugal') {
          // PR_ref = 1 + target/P0 reached at the redline: the drive ratio puts the impeller at N_ref there
          // target met at the redline at the nominal flow, x centriMargin (stage 2, V8 60 kPa at 6900 rpm: 41 kPa at zero flow, 48.5 without the margin)
          b.mRef = (IK.mrefA + IK.mrefB * 0.5) * mNom;
          b.PRref = 1 + IK.centriMargin * (PRt - 1) / Math.sqrt(1 - Math.pow(mNom / b.mRef, 2));
          b.nRef = IK.centriNref; b.omegaRef = b.nRef * RPM; b.ratio = b.nRef / redline; b.omegaCap = IK.cap * b.omegaRef; b.bov = 'recirc';
        } else {
          // V_c r = 0.57 Vd (1 + target/P0) / (1 - leak): the leak at half the redline and target is made up for
          b.ratio = IK.blowerRatio; b.Vc = IK.blowerSwept * vd * PRt / (b.ratio * (1 - IK.leak[kind]));
          b.lobes = IK.lobes[kind]; b.depth = IK.depth[kind];
          var rho0 = P0 / (R * T0);
          b.leak = IK.leak[kind] * rho0 * b.Vc * b.ratio * (0.5 * redline / 60) / (boost * 1000);   // kg/s per Pa
          // relief valve, outlet back to inlet (lot 2): fully open, it passes the displacement flow at the redline at the target
          b.relK = rho0 * b.Vc * b.ratio * (redline / 60) / (boost * 1000);
        }
        units.push(b);
      } else fail("entry " + i + ": unknown type '" + e.type + "' (expected turbo or supercharger)");
    }
    return { units: units, vd: vd, redline: redline };
  };

  // Per-sample calls pass doubles through one Float64Array (ind.io), as ES.orificeB does: a double argument or a double
  // closure variable would be boxed on every call. Slots:
  var IO = { Pin: 0, Pout: 1, mExh: 2, Tup: 3, PtUp: 4, PtDown: 5, wCrank: 6, Tin: 7,
    mdotC: 8, cda: 9, frac: 10, PR: 11, omega: 12, Tout: 13, Pc: 14, Pt: 15, whistle: 16,
    bMdot: 17, bTorque: 18, bRpm: 19, bPR: 20, gear: 21, Zin: 22, Zout: 23, boostReq: 24, stage: 25 };
  ES.INDUCTION_IO = IO;

  // fs: sample rate (Hz), 48000 if omitted; dt = 1/fs for every call.
  ES.createInduction = function (icfg, seed, fs) {
    var rnd = ES.rng((seed >>> 0) || 1), units = icfg.units, i, k;
    fs = fs > 0 ? fs : 48000;
    var dt = 1 / fs, tu = [], tsh = [], td = [], tsec = [], bl = null;
    for (i = 0; i < units.length; i++) {
      var u = units[i];
      // turbine areas spread evenly over 1 +/- IK.spread; 3 or 4 shafts also get a +/-IK.detune wheel-diameter trim (same
      // tip-speed scaling: speed / d, inertia x d^5) so no two whistle voices fuse. On 4-turbo configs, detune groups by bank
      // (0, 2 on bank 0; 1, 3 on bank 1) so bank-to-bank pulse asymmetry widens the gap instead of crossing shafts 1 and 2.
      // 1- and 2-turbo keep dk = 1 (bit-identical).
      if (u.type === 'turbo') for (k = 0; k < u.count; k++) {
        var pos = u.count > 1 ? 1 - 2 * k / (u.count - 1) : 0;
        var dkIdx = u.count === 4 ? (k === 1 ? 2 : k === 2 ? 1 : k) : k;
        var dPos = u.count > 2 ? 1 - 2 * dkIdx / (u.count - 1) : 0;
        tu.push(u); tsh.push(1 + IK.spread * pos);
        td.push(u.count > 2 ? 1 + IK.detune * dPos : 1);
        tsec.push(u.arrangement === 'sequential' && k >= (u.count >> 1) ? 1 : 0);
      }
      else if (!bl) bl = u;
    }
    // shafts: one per turbo, then the centrifugal impeller (whistle only: its speed is ratio x crank)
    var nt = tu.length, sh = tu.slice(), centri = !!bl && bl.kind === 'centrifugal';
    if (centri) sh.push(bl);
    var ns = sh.length;
    var om = new Float64Array(ns), wgI = new Float64Array(ns), wgU = new Float64Array(ns), phS = new Float64Array(ns), phB = new Float64Array(ns);
    var hz = new Float64Array(ns), hz2 = new Float64Array(ns), At = new Float64Array(ns);
    var omRef = new Float64Array(ns), omCap = new Float64Array(ns), omIdle = new Float64Array(ns), Jsh = new Float64Array(ns), fricSh = new Float64Array(ns);
    var sec = new Uint8Array(ns);
    for (k = 0; k < nt; k++) {
      var uk = tu[k], dk = td[k];
      if (dk === 1) {
        omRef[k] = uk.omegaRef; omCap[k] = uk.omegaCap; omIdle[k] = uk.omegaIdle; Jsh[k] = uk.J; fricSh[k] = uk.fric;
      } else {
        omRef[k] = uk.omegaRef / dk; omCap[k] = IK.cap * omRef[k]; omIdle[k] = IK.idleFrac * omRef[k];
        Jsh[k] = uk.J * Math.pow(dk, 5); fricSh[k] = IK.fricRef / (omRef[k] * omRef[k]);
      }
      om[k] = omIdle[k]; At[k] = uk.At * tsh[k]; sec[k] = tsec[k];
    }
    if (centri) { omRef[nt] = bl.omegaRef; omCap[nt] = bl.omegaCap; }
    var aH = 1 - Math.exp(-TWO_PI * IK.hissFc / fs), aWg = IK.wgTau > 0 ? 1 - Math.exp(-dt / IK.wgTau) : 1;
    var rpmTel = new Array(nt); for (k = 0; k < nt; k++) rpmTel[k] = 0;
    var io = new Float64Array(26), st = new Float64Array(5);   // st: blower rotor angle, gear phase, relief integrator, relief opening, outlet pressure
    io[IO.frac] = 1; io[IO.PR] = 1; io[IO.Tout] = T0; io[IO.bPR] = 1; io[IO.boostReq] = 1; io[IO.stage] = 1;

    // One sample of turbo k. In: Pin, Pout (compressor inlet, charge), mExh (exhaust flow through turbine + wastegate,
    // whose area is io[cda] from the previous call), Tup, PtUp, PtDown, boostReq (share of the target, 0..1), stage (0..1 for secondaries).
    // Out: mdotC, cda, frac, PR, omega, Tout, Pc, Pt.
    function turbo(k) {
      var u = tu[k], w = om[k], wRef = omRef[k], wCap = omCap[k], wIdl = omIdle[k], Jk = Jsh[k], fk = fricSh[k];
      var isSec = sec[k], stg = isSec ? io[25] : 1;
      var Pin = io[0], Pout = io[1], mExh = io[2], PR = Pin > 0 ? Pout / Pin : 1;
      // compFlow, compressorPower and turbinePower inlined: called with doubles they box when V8 does not inline them
      var r = w / wRef, prm = 1 + (u.PRref - 1) * r * r, ec = PR > 1 ? (PR - 1) / (prm - 1) : 0;
      var mc = prm <= 1 || ec >= 1 ? 0 : u.mRef * r * Math.sqrt(1 - ec * ec);
      if (isSec) mc *= stg;
      var Pc = PR > 1 && mc > 0 ? mc * CP * T0 * (Math.pow(PR, IK.expC) - 1) / IK.etaC : 0;
      var Awg = wgU[k] * IK.wgMax * At[k], frac = At[k] / (At[k] + Awg), mt = mExh > 0 ? mExh * frac : 0, Pu = io[4], Pd = io[5];
      var Pt = Pu > Pd ? IK.etaT * mt * CP * io[3] * (1 - Math.pow(Pd / Pu, IK.expT)) : 0;
      // shaft energy 1/2 J w^2: no division by w near rest; floor at turbo idle, cap at IK.cap N_ref
      var E = 0.5 * Jk * w * w + (Pt - Pc - fk * w * w) * dt;
      w = E > 0 ? Math.sqrt(2 * E / Jk) : 0;
      w = w < wIdl ? wIdl : w > wCap ? wCap : w;
      om[k] = w;
      // wastegate: PI on the boost error (normalised by the full target), output = opening 0..1
      var tg = u.boost_kPa * 1000, e = (Pout - P0 - tg * io[24]) / tg;
      var I = isSec ? (stg < 0.05 ? wgI[k] * (1 - aWg) : wgI[k] + IK.wgKi * e * stg * dt) : wgI[k] + IK.wgKi * e * dt;
      I = I < 0 ? 0 : I > 1 ? 1 : I; wgI[k] = I;
      var g = IK.wgKp * e + I; g = g < 0 ? 0 : g > 1 ? 1 : g;
      if (isSec) g *= stg;
      g = wgU[k] + aWg * (g - wgU[k]); wgU[k] = g;
      var cda = At[k] * (1 + g * IK.wgMax);
      if (isSec) {
        cda *= stg;
        io[8] = mc; io[9] = cda; io[10] = cda > 0 ? stg * At[k] / cda : 1; io[11] = PR; io[12] = w; io[14] = Pc; io[15] = Pt;
      } else {
        io[8] = mc; io[9] = cda; io[10] = At[k] / cda; io[11] = PR; io[12] = w; io[14] = Pc; io[15] = Pt;
      }
      // compressor outlet, before the intercooler (two stores, not a ternary: a phi with the context's T0 boxed a double)
      io[13] = T0; if (PR > 1) io[13] = T0 * (1 + (Math.pow(PR, IK.expC) - 1) / IK.etaC);
    }

    // Whistle of shaft k (§11), after turbo(k) or, for the centrifugal impeller (k = turbos), after blower(): shaft line,
    // blade-pass line (full under 8 kHz, gone at 16 kHz) and broadband hiss. Reads io[PR], io[mdotC]. Out: io[whistle],
    // a mass-flow injection (kg/s).
    function whistle(k) {
      var u = sh[k], f = om[k] / TWO_PI, fb = IK.blades * f, PR = io[11], mc = io[8];
      var s = phS[k] + TWO_PI * f * dt; if (s >= TWO_PI) s -= TWO_PI * Math.floor(s / TWO_PI); phS[k] = s;
      var b = phB[k] + TWO_PI * fb * dt; if (b >= TWO_PI) b -= TWO_PI * Math.floor(b / TWO_PI); phB[k] = b;
      var fade = fb <= IK.fadeLo ? 1 : fb >= IK.fadeHi ? 0 : (IK.fadeHi - fb) / (IK.fadeHi - IK.fadeLo);
      // both lines ~ the loading m_ref (PR - 1) (stage 2); the blade pass also x (w/w_ref)^2: its rotor-locked field radiates
      // better as the tip Mach rises (cut off at low tip speed), so it is gone at idle (exponent non mesuré).
      var rs = om[k] / omRef[k], r2 = rs * rs, ld = PR > 1 ? u.mRef * (PR - 1) : 0;
      var n = (rnd() - 0.5) * 2, h = hz[k]; h += aH * (n - h); hz[k] = h;
      var h2 = hz2[k]; h2 += aH * (h - h2); hz2[k] = h2;
      // hiss: compressor flow x (shaft / reference speed)^2, tip speed (stage 2: flow alone put the GTI idle at -6.5 dB in 4-10 kHz)
      var wOut = ld * (IK.wS * Math.sin(s) + IK.wB * r2 * fade * Math.sin(b)) + IK.wH * (mc > 0 ? mc : 0) * r2 * (h - h2) * 4;
      if (sec[k]) wOut *= io[25];
      io[16] = wOut;
    }

    // Crank-driven blower: speed = ratio x crank. Roots/twin-screw: displacement flow pulsed at lobe pass, minus leakage,
    // solved with the port impedances Zin, Zout (pipe ends: P_in = a_in - Zin m, P_out = a_out + Zout m; 0 = given pressures);
    // centrifugal: the turbo compressor map at the given pressures. In: Pin, Pout (a_in, a_out), Zin, Zout, wCrank, Tin.
    // Out: bMdot, bTorque (taken from the crank), bRpm, bPR, Tout; centrifugal also mdotC and PR for whistle(turbos).
    function blower() {
      var b = bl, aIn = io[0], aOut = io[1], wCrank = io[6], Tin = io[7], Zi = io[22], Zo = io[23];
      var wc = b.ratio * (wCrank > 0 ? wCrank : 0), PR, m, P;
      if (centri) {
        PR = aIn > 0 ? aOut / aIn : 1;
        var r = wc / b.omegaRef, prm = 1 + (b.PRref - 1) * r * r, ec = PR > 1 ? (PR - 1) / (prm - 1) : 0;
        m = prm <= 1 || ec >= 1 ? 0 : b.mRef * r * Math.sqrt(1 - ec * ec);
        P = PR > 1 && m > 0 ? m * CP * Tin * (Math.pow(PR, IK.expC) - 1) / IK.etaC : 0;
        om[nt] = wc; io[8] = m; io[11] = PR;
      } else {
        var th = st[0] + wc * dt; if (th >= TWO_PI) th -= TWO_PI * Math.floor(th / TWO_PI); st[0] = th;
        var vdot = b.Vc * wc / TWO_PI * IK.blowerFill, al = vdot * (1 + b.depth * Math.sin(b.lobes * th)) / (R * Tin), lk = b.leak + st[3] * b.relK;
        m = (al * aIn - lk * (aOut - aIn)) / (1 + al * Zi + lk * (Zi + Zo));
        var Pin = aIn - Zi * m, Pout = aOut + Zo * m;
        // relief: the wastegate's PI and lag on the outlet pressure over the requested target (tg * boostReq); opens the next sample's leak
        var tg = b.boost_kPa * 1000, tReq = tg * io[24]; if (tReq < 0.05 * tg) tReq = 0.05 * tg;
        var pf = st[4] + aWg * (Pout - st[4]), er = (pf - P0 - tReq) / tg, Ir = st[2] + IK.wgKi * er * dt; Ir = Ir < 0 ? 0 : Ir > 1 ? 1 : Ir; st[2] = Ir; st[4] = pf;
        var gr = IK.wgKp * er + Ir; gr = gr < 0 ? 0 : gr > 1 ? 1 : gr; st[3] += aWg * (gr - st[3]);
        PR = Pin > 0 ? Pout / Pin : 1;
        if (b.kind === 'roots') P = Pout > Pin ? vdot * (Pout - Pin) / IK.rootsEta : 0;
        else { var mP = vdot * Pin / (R * Tin); P = PR > 1 && mP > 0 ? mP * CP * Tin * (Math.pow(PR, IK.expC) - 1) / IK.etaC : 0; }
      }
      io[17] = m; io[18] = wCrank > 1 ? P / wCrank : 0; io[19] = wc / RPM; io[20] = PR;
      io[13] = Tin; if (m > 1e-6) io[13] = Tin + P / (m * CP);   // outlet temperature from the drive power
    }
    // Gear whine of the blower drive at teeth x N_c/60, after blower(), faded like the blade pass. Out: io[gear].
    function gearWhine() {
      var f = io[19] / 60 * bl.teeth, PR = io[20];
      var ph = st[1] + TWO_PI * f * dt; if (ph >= TWO_PI) ph -= TWO_PI * Math.floor(ph / TWO_PI); st[1] = ph;
      var fade = f <= IK.fadeLo ? 1 : f >= IK.fadeHi ? 0 : (IK.fadeHi - f) / (IK.fadeHi - IK.fadeLo);
      io[21] = PR > 1 ? IK.wGear * (PR - 1) * fade * Math.sin(ph) : 0;
    }

    function telemetry(t) {
      var arr = t.turbo_rpm;
      if (!Array.isArray(arr) || arr.length !== nt) arr = t.turbo_rpm = rpmTel;
      for (var q = 0; q < nt; q++) arr[q] = om[q] / RPM;
      t.blower_rpm = bl ? io[19] : 0;
      return t;
    }

    var self = {
      io: io, turbos: nt, shafts: ns, hasBlower: !!bl, blowerKind: bl ? bl.kind : '', unit: function (q) { return tu[q]; },
      isSecondary: function (q) { return !!sec[q]; },
      turbo: turbo, whistle: whistle, blower: blower, gearWhine: gearWhine, telemetry: telemetry,
      omega: function (q) { return om[q]; },
      setOmega: function (q, w) { om[q] = w < omIdle[q] ? omIdle[q] : w > omCap[q] ? omCap[q] : w; },
      // warm start: wastegate opening 0..1 (integrator and output), so a pre-spun shaft does not overshoot
      setWastegate: function (q, g) { g = g < 0 ? 0 : g > 1 ? 1 : g; wgI[q] = g; wgU[q] = g; },
      equilibriumOmega: function (q, PR, mdot) { return equilibriumOmega(tu[q], PR, mdot) * (omRef[q] / tu[q].omegaRef); },
      turbineArea: function (q) { return At[q]; },
      // §11 warm start of turbo q: shaft at 1.1 x the speed that delivers mAir at PR, wastegate where the turbine (gas at
      // Tgas, into P0) balances it there. Returns the turbine + wastegate area to start the exhaust orifice with.
      warm: function (q, PR, mAir, Tgas) {
        var u = tu[q], w = self.equilibriumOmega(q, PR, mAir), need = compressorPower(mAir, T0, PR) + fricSh[q] * w * w, mT = IK.exhPerAir * mAir;
        self.setOmega(q, 1.1 * w);
        var lo = 0, hi = 1;
        for (var it = 0; it < 40; it++) {
          var g = 0.5 * (lo + hi), cda = At[q] * (1 + g * IK.wgMax);
          if (turbinePower(mT * At[q] / cda, Tgas, upstreamFor(cda, mT, Tgas, P0), P0) > need) lo = g; else hi = g;
        }
        self.setWastegate(q, 0.5 * (lo + hi));
        return At[q] * (1 + wgU[q] * IK.wgMax);
      },
      // reconfigure: carry shaft, wastegate, whistle and rotor state from another instance with the same shafts
      copyFrom: function (o) {
        if (!o || o.turbos !== nt || o.shafts !== ns || o.blowerKind !== self.blowerKind) return false;
        var s = o._st;
        om.set(s.om); wgI.set(s.wgI); wgU.set(s.wgU); phS.set(s.phS); phB.set(s.phB); hz.set(s.hz); hz2.set(s.hz2); st.set(s.st);
        for (var q = 0; q < nt; q++) self.setOmega(q, om[q]);   // a new size has new bounds
        return true;
      },
      _st: { om: om, wgI: wgI, wgU: wgU, phS: phS, phB: phB, hz: hz, hz2: hz2, st: st }
    };
    return self;
  };
}
if (typeof module !== 'undefined') module.exports = esInduction;
