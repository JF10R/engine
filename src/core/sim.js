// createSim: crank-angle-resolved engine (§6-§8, §12) driving the acoustic network, then the mixer (§13).
// process() allocates nothing: all state is in typed arrays built by ES.engineBuild / ES.mixCreate.
function esSim(ES) {
  var K = ES.K, TAB = ES.TAB_N, CH = ES.CHUNK;
  var LOADS = { neutral: 0, hold: 1, gear: 2, drive: 3 };

  function smooth(a, b, x) { var t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }

  // Combustion decided at intake valve closing, for the cycle that comes (§6, §8).
  function decide(S, C, i, rnd) {
    var cfg = S.cfg, m = S.cm[i], mb = S.cmb[i], mair = m - mb, xr = mb / m;
    var rho0 = K.P0 / (K.R * K.T0), load = mair / (rho0 * cfg.vdCyl);
    S.cVe[i] = load; S.cXr[i] = xr;
    S.cOn[i] = 0; S.cX1[i] = 0; S.cX2[i] = 0; S.cQ1[i] = 0; S.cQ2[i] = 0; S.cFb0[i] = xr;
    if (!S.fuelOn) return;
    var rpm = S.omega * 30 / Math.PI, eta = K.eta * (1 - 0.5 * smooth(0.25, 0.50, xr));
    var v = 0.08 + 2 * xr + 0.25 * (1 - Math.min(load, 1)); v = v < 0 ? 0 : v > 1.5 ? 1.5 : v;
    var g1 = ES.gauss(rnd), g2 = ES.gauss(rnd), g3 = ES.gauss(rnd);
    eta *= 1 + K.etaSpread * v * g3;
    if (cfg.fuel === 'diesel') {
      var f = S.fuelFrac, mf = f * mair / (1.25 * K.AFRs);
      if (mf <= 0) return;
      var Q = eta * mf * K.LHV, pre = 0.4 - 0.2 * C.pedal;
      S.cm[i] = m + mf; S.cFb0[i] = mb / (m + mf);
      var soc = K.dieselSoc - cfg.ignition.advance + 1.5 * v * g1;
      S.cQ1[i] = pre * Q; S.cA1[i] = soc; S.cD1[i] = K.dieselPreDur;
      S.cQ2[i] = (1 - pre) * Q; S.cA2[i] = soc; S.cD2[i] = K.dieselDiffDur * (1 + K.burnSpread * v * g2);
      S.lambda = mair / (mf * K.AFRs);
      S.cOn[i] = 1;
      if (S.ind !== null && cfg.tqCap > 0) { var tqD = S.tqK * S.n * Q / (4 * Math.PI); S.tqEst += ES.IK.tqEstEma * (tqD - S.tqEst); }
      return;
    }
    if (rnd() < smooth(0.38, 0.55, xr)) return;   // complete misfire (§5)
    var ca50, lam;
    if (S.pops) {
      if (rnd() >= K.popsProb) return;
      ca50 = 60 + 40 * rnd(); lam = 0.8;
    } else {
      lam = C.pedalE > 0.8 || (S.ind !== null && S.mapF > S.richMap) ? K.lambdaRich : 1;   // §8: rich above 20 kPa of boost
      var caBase = cfg.isRotary ? K.rotaryCa50 : K.ca50Base;
      // idle spark torque reserve: advance CA50 immediately toward caBase on driveline load or >6% speed sag
      var idleAdv = 0;
      if (S.pedalS < 0.02 && (S.tLoad > 0 || S.rpmF < cfg.idle * K.idleSagAdv)) {
        var sag = Math.max(0, (cfg.idle - S.rpmF) / Math.max(cfg.idle * K.idleAdvSag, K.idleAdvSagMin));
        var ld = S.tLoad > 0 ? S.tLoad / Math.max(cfg.tRated * K.idleAdvLoad, K.idleAdvLoadMin) : 0;
        var d = sag + ld;
        idleAdv = (K.ca50Idle - caBase) * (d > 1 ? 1 : d);
      }
      ca50 = (S.pedalS < 0.02 ? K.ca50Idle - idleAdv : caBase) - cfg.ignition.advance + K.ca50PerKPa * Math.max(0, S.mapF - 110) + C.retard;
    }
    S.lambda = lam;
    var dth = K.burnBase * (1 + K.burnXr * xr) * (0.8 + 0.2 * rpm / 3000) * (1 + K.burnLoad * (1 - Math.min(load, 1)));
    if (cfg.isRotary) dth *= K.rotaryBurnScale;
    var bMax = cfg.isRotary ? K.burnMax * K.rotaryBurnScale : K.burnMax;
    dth = dth < K.burnMin ? K.burnMin : dth > bMax ? bMax : dth;
    ca50 += K.ca50Spread * v * g1; dth *= 1 + K.burnSpread * v * g2;
    S.cQ1[i] = eta * mair * K.qAir * Math.min(1, 1 / lam);
    S.cD1[i] = dth; S.cA1[i] = ca50 - 0.517 * dth;
    S.cOn[i] = 1;
    // firings per 720°: n for a piston engine, 2 per rotor for a Wankel (one per rotor per shaft turn)
    if (S.ind !== null && cfg.tqCap > 0) { var tqG = S.tqK * S.n * (cfg.isRotary ? 2 : 1) * S.cQ1[i] / (4 * Math.PI); S.tqEst += ES.IK.tqEstEma * (tqG - S.tqEst); }
    // fuel vapour joins the charge (deviation: the doc carries air only); dilutes the burned fraction
    var mfg = mair / (K.afrGas * lam);
    S.cm[i] = m + mfg; S.cFb0[i] = mb / (m + mfg);
  }

  // One chunk of engine physics (len <= CH samples). Fills the stem buffers of S.
  function engineChunk(S, C, len, rnd) {
    var cfg = S.cfg, N = S.N, n = S.n, fs = S.fs, dt = S.dt, P0 = K.P0, R = K.R, T0 = K.T0;
    var tab = S.tab, TV = tab.V, TdV = tab.dV, TX = tab.X, TI = tab.cdaI, TE = tab.cdaE, Vc = tab.Vc, Ap = tab.Ap;
    var pin = N.pin, pout = N.pout, Zend = N.Zend, orificeB = ES.orificeB, ob = N.ob;
    var cm = S.cm, cT = S.cT, cmb = S.cmb, cV = S.cV, cP = S.cP, cPhi = S.cPhi, cH = S.cH, bagM = S.bagM, bagB = S.bagB;
    var tpN = S.tpN, tpD = S.tpD, tpB = S.tpB, nzE = S.nzE, nzI = S.nzI, nzE2 = S.nzE2, nzI2 = S.nzI2, nzE3 = S.nzE3, nzI3 = S.nzI3, aH = S.coef[8], fire = S.fire, priEnd = S.priEnd, runEnd = S.runEnd;
    var cOn = S.cOn, cIvc = S.cIvc, cQ1 = S.cQ1, cA1 = S.cA1, cD1 = S.cD1, cX1 = S.cX1, cQ2 = S.cQ2, cA2 = S.cA2, cD2 = S.cD2, cX2 = S.cX2, cFb0 = S.cFb0;
    var isRotary = !!cfg.isRotary, nCh = S.nCh || n, cPort = S.cPort, portMe = S.portMe, portMi = S.portMi;
    var rot = cfg.rotary, rotIc = isRotary ? rot.ic : 0, rotLeak = isRotary ? rot.leakCda : 0;
    var ivc = cfg.cam.ivc, evc = cfg.cam.evc, bore = cfg.bore, vdTot = cfg.vdTotal, diesel = cfg.fuel === 'diesel';
    var thr = S.thr, thrFull = S.thrFull, oCda = N.oCda, nthr = thr.length;
    var co = S.coef, aE = co[0], nzNorm = co[1];   // per-chunk constants precomputed by engineBuild
    var a20 = 1 / (K.tCylPortTau * fs), aRpm = co[2], aMap = co[3], aPed = co[4];
    var wBase = 2.28 * 2 * cfg.stroke / 60, hK = K.wallCw * 3.26 * Math.pow(bore, -0.2), aWall0 = Math.PI * bore * bore / 2;
    var Jeng = cfg.inertia, jR = cfg.idleJr || 1, fsInv = 1 / fs;
    var oeS = N.oeS, oeFlow = N.oeFlow, oeR = N.oeR, oeIn = S.oeIn, oeTip = S.oeTip, nTip = oeTip.length, nIn = oeIn.length, nop = N.nop;
    var stTip = S.stTip, stIn = S.stIn, stMech = S.stMech, stSheet = S.stSheet, stClick = S.stClick;
    var jetHp = S.jetHp, jetLp = S.jetLp, jetLp2 = S.jetLp2, jetX = S.jetX, aJl = co[5], aJh = co[6], jetNorm = co[7], pT = N.pT, oeEnd = N.oeEnd;
    var jColl = S.jColl, jP = N.jP, nColl = jColl.length, plen = S.plenum, plJ = S.plenJ, nPlJ = plJ.length;
    var idle = cfg.idle, redline = cfg.redline, loadMode = C.load, veh = loadMode === 3 ? C.veh : null, vo = C.vOut;
    if (loadMode === 3 && !veh) loadMode = 0;
    var kGear = cfg.tRated * 0.9 / Math.pow(cfg.redline * Math.PI / 30, 2);
    // idle feed-forward: torque per cycle = eta * heat of the charge / 4pi, charge = MAP*Vd/(R*T0) (petrol, stoich heat qAir per kg air)
    // or fuelFrac * P0*Vd/(R*T0) * LHV/(1.25*AFRs) (diesel); eta = idleFfEta lumps indicated efficiency and VE at idle
    var ffMap = 4 * Math.PI * R * T0 / (K.idleFfEta * K.qAir * vdTot * 1000), ffFuel = 4 * Math.PI * R * T0 * 1.25 * K.AFRs / (K.idleFfEta * K.LHV * P0 * vdTot);
    var omega = S.omega, theta = S.theta;
    for (var s = 0; s < len; s++) {
      var rpm = omega * 9.549296585513721;
      // ---------- ECU (§8)
      S.rpmF += aRpm * (rpm - S.rpmF);
      // drive (§16): the vehicle's requests from the previous sample scale and floor the driver's pedal, cut or retard ignition
      var pedT = C.pedal;
      if (veh) { pedT *= vo.pedalScale; if (pedT < vo.pedalMin) pedT = vo.pedalMin; C.retard = vo.retard_deg; } else C.retard = 0;
      C.pedalE = pedT;
      // light-crank 2-cyl tip-in: progressive throttle opening below 1.6x idle avoids compression-stroke stall
      var aP = (jR < K.idleLightJr && n <= 2 && pedT > S.pedalS && rpm < K.tipInBand * idle) ? K.tipInFilter * aPed : aPed;
      S.pedalS += aP * (pedT - S.pedalS);
      var ped = S.pedalS, rpmF = S.rpmF;
      if (C.engineOn && !S.engineOnPrev) { S.starterT = K.starterTime; S.stalled = false; }
      S.engineOnPrev = C.engineOn;
      var starter = S.starterT > 0 && rpm < K.starterOff;
      if (S.starterT > 0) S.starterT -= dt;
      if (!starter && rpmF < K.stallRpm && S.running) S.stalled = true;
      S.running = C.engineOn && !S.stalled;
      if (rpm > redline) S.limiter = true; else if (rpm < redline - K.limiterHyst) S.limiter = false;
      // decel cut re-arms only after the pedal is pressed again, so a resume overshoot cannot cut twice;
      // light-crank engines resume fuel earlier so rapid deceleration cannot stall before the next combustion stroke
      var decelRes = jR < K.idleLightJr ? K.decelResume / Math.sqrt(jR) : K.decelResume;
      if (ped >= 0.02) S.cutArmed = true;
      if (ped < 0.02 && S.cutArmed && rpm > idle + Math.max(K.decelCutAbove, decelRes + K.decelCutGap)) S.decelCut = true;
      else if (ped >= 0.02 || rpm < idle + decelRes) { if (S.decelCut) S.cutArmed = false; S.decelCut = false; }
      S.pops = cfg.ignition.pops && !diesel && ped < 0.02 && rpm > idle + K.popsAbove && S.running;
      var cutNow = !S.running || C.motored || S.limiter || (veh !== null && vo.ignCut);
      S.fuelOn = !cutNow && !(S.decelCut && !S.pops);
      S.tRun = S.running ? S.tRun + dt : 0;
      // driveline load for the idle feed-forward, referred to the idle speed (converter torque goes as rpm^2)
      var kIdle = rpmF > 1 ? idle * idle / (rpmF * rpmF) : 3; kIdle = kIdle < 0.5 ? 0.5 : kIdle > 3 ? 3 : kIdle;
      var tNow = veh !== null && vo.T_clutch > 0 ? vo.T_clutch * kIdle : 0;
      S.tLoad += (tNow > S.tLoad ? Math.min(1, K.idleLoadRise * aRpm) : aRpm) * (tNow - S.tLoad);
      // after-start phase: the idle air stays at its start value for idleHoldoff s unless speed sags below idleHoldoffSag
      if (ped < 0.02 && S.running && !S.decelCut && !S.pops && (S.tRun > K.idleHoldoff || rpmF < idle * K.idleHoldoffSag || diesel)) {
        var eN = idle - rpmF, upMul = (S.tLoad > 0 || eN > K.idleDeadband * idle) ? K.idleKpUp : 1, eP = eN > 0 ? eN * upMul : eN;
        if (diesel) {
          // governor: PI from speed error to fuel fraction, plus the driveline load as fuel (feed-forward, ffFuel per N.m)
          S.govI += K.dieselGovKi * eN / idle * dt; S.govI = S.govI < 0 ? 0 : S.govI > 0.4 ? 0.4 : S.govI;
          var gff = ffFuel * S.tLoad, gv = S.govI + K.dieselGovKp * eP / idle + gff; S.gov = gv < 0 ? 0 : gv > 0.5 + gff ? 0.5 + gff : gv;
        } else {
          // idle air (§8 PI on CdA_idle), cascaded: speed error -> target MAP (PI), MAP error -> throttle (PI, log scale)
          // anti-windup: above idle+200 the integrators may not wind down (decel and pops resume), unless the engine
          // has sat in idle+200..600 for over idleBandT (a settled overspeed); main's law, see PHYSIQUE §8
          S.bandT = rpmF > idle + 200 && rpmF < idle + 600 ? S.bandT + dt : 0;
          var bandLim = K.idleBandT;
          var hold = rpmF <= idle + 200 ? 1 : S.bandT > bandLim ? K.idleSoftWind : 0;
          var kiB = K.idleKiBand * idle, dI = (S.tLoad === 0 && eN < -kiB ? K.idleKiOver : eN > kiB ? K.idleKiUnder : 1.0) * K.idleMapKi * eN * dt;
          S.mapI += dI < 0 ? hold * dI : dI; S.mapI = S.mapI < 12 ? 12 : S.mapI > 80 ? 80 : S.mapI;
          // the loop-rate law (kpN) holds unloaded; a converter or clutch load adds speed damping (dT/dN = 2T/N), main's gain stays
          var mFF = ffMap * S.tLoad, mapT = S.mapI + K.idleMapKp * (S.tLoad > 0 ? 1 : S.kpN) * eP + mFF;
          var fw = (idle + K.idleFloorBand - rpmF) / (2 * K.idleFloorBand); fw = fw < 0 ? 0 : fw > 1 ? 1 : fw;   // the floor fades in around idle
          var mLo = S.mapFloor > 12 ? 12 + (S.mapFloor - 12) * fw : 12;
          mapT = mapT < mLo ? mLo : mapT > 90 ? 90 : mapT;
          // no plenum (ITB): runner-average pressure is not a usable MAP, so the speed error drives the throttle directly (scaled by inertia ratio below idle)
          var jItb = eN < 0 ? 1 : jR;
          var eM = plen >= 0 ? (mapT - S.mapF) / mapT : K.idleItbGain * jItb * eP / idle;
          var dU = K.idleUKi * eM * dt; S.lnU += dU < 0 ? hold * dU : dU;
          var lmin = Math.log(S.uMin), lmax = Math.log(S.uMax);
          S.lnU = S.lnU < lmin ? lmin : S.lnU > lmax ? lmax : S.lnU;
          var pf = 1 + (plen < 0 ? 0.5 * K.idleUKp : eM > 0 ? K.idleUKp * K.idleKpUp : K.idleUKp) * eM;
          if (plen < 0) pf += mFF / S.mapI;   // ITB: the load feed-forward scales the throttle by the MAP rise it needs
          else if (S.tLoad > 0 && eM > K.idleFillE) pf += K.idleFillK * (eM - K.idleFillE);   // manifold fill: opens wide under driveline load
          var u0 = Math.exp(S.lnU) * (pf < 0.5 ? 0.5 : pf);   // floor keeps an overspeed from shutting the air off
          S.idleU = u0 < S.uMin ? S.uMin : u0 > S.uMax ? S.uMax : u0;
        }
      }
      if (diesel) S.fuelFrac = Math.min(1, Math.max(ped, S.gov));
      var u;
      if (diesel) u = 1;
      else if (!C.engineOn) u = S.uMin;
      else if (S.pops) u = K.popsThrottle;
      else if (S.decelCut && plen >= 0) {
        // §8 decel air: during the cut the throttle holds the manifold near decelMap (PI on log CdA, idle gains)
        var eD = (K.decelMap - S.mapF) / K.decelMap, lmn = Math.log(S.uMin), lmx = Math.log(S.uMax);
        S.lnD += K.idleUKi * eD * dt; S.lnD = S.lnD < lmn ? lmn : S.lnD > lmx ? lmx : S.lnD;
        var pd = 1 + K.idleUKp * eD; u = Math.exp(S.lnD) * (pd < 0.5 ? 0.5 : pd); u = u < S.uMin ? S.uMin : u > S.uMax ? S.uMax : u;
      }
      else u = S.idleU + Math.pow(ped, 1.5) * (1 - S.idleU);
      if (!S.decelCut) S.lnD = Math.log(S.idleU);
      if (C.thrFix >= 0) u = C.thrFix;   // bench-only override
      S.throttle = u;
      for (var t = 0; t < nthr; t++) oCda[thr[t]] = u * thrFull[t];
      var mapNow;
      if (plen >= 0) { mapNow = 0; for (var qj = 0; qj < nPlJ; qj++) mapNow += jP[plJ[qj]]; mapNow = P0 + mapNow / nPlJ; }
      else { mapNow = 0; for (var q = 0; q < n; q++) mapNow += P0 + pin[runEnd[q]] + pout[runEnd[q]]; mapNow /= n; }
      S.mapF += aMap * (mapNow / 1000 - S.mapF);
      var w = 1, shI = 0, shE = 0;
      if (cfg.vvt) { w = (S.mapF - 45) / 40; w = w < 0 ? 0 : w > 1 ? 1 : w; shI = cfg.cam.vvtI * (1 - w); shE = -cfg.cam.vvtE * (1 - w); }

      // ---------- pipes: incoming waves
      ES.netRead(N);

      // ---------- crank angle & cylinders / rotary chambers (§6, §6b)
      var dthDeg = omega * dt * 57.29577951308232, dthRad = omega * dt;
      var cycDeg = isRotary ? 1080 : 720;
      var thNew = theta + dthDeg, wrapped = false;
      if (thNew >= cycDeg) { thNew -= cycDeg; wrapped = true; }
      if (!(thNew >= 0 && thNew < cycDeg)) { thNew = 0; wrapped = true; }   // bad state guard (NaN or runaway speed)

      var tauInd = 0, dPsum = 0, click = 0, wallNow = (S.wallCnt = (S.wallCnt + 1) & 3) === 0;
      var Tair = N.Tchg;
      if (!isRotary) {
      var wpist = wBase * rpm + 3;   // §11: the charge temperature (= N.Tair without a compressor)
      for (var i = 0; i < n; i++) {
        var ph = thNew - fire[i]; if (ph < 0) ph += 720;
        var x4 = ph * 4, k0 = x4 | 0, fr = x4 - k0;
        var Vn = TV[k0] + fr * (TV[k0 + 1] - TV[k0]);
        var xi = (ph - shI) * 4; if (xi < 0) xi += 2880; else if (xi >= 2880) xi -= 2880;
        var ki = xi | 0, fi = xi - ki, cdaI = TI[ki] + fi * (TI[ki + 1] - TI[ki]);
        var xe = (ph - shE) * 4; if (xe < 0) xe += 2880; else if (xe >= 2880) xe -= 2880;
        var ke = xe | 0, fe = xe - ke, cdaE = TE[ke] + fe * (TE[ke + 1] - TE[ke]);
        var m = cm[i], T = cT[i], mb = cmb[i], V = cV[i], fb = mb / m;
        var gam = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * fb, cv = R / (gam - 1), cp = cv + R;
        var P = m * R * T / V, Zc = dt * gam * R * T / V;
        var E = 0, dm = 0, dmb = 0;
        // exhaust valve: cylinder (1) -> primary end (2)
        var e = priEnd[i], pe = pin[e], me = 0;
        var tcp = tpD[i] > 1e-9 ? tpN[i] / tpD[i] : S.Tport;
        var fbp = (jR < K.idleLightJr || S.mapFloor > K.backflowFloor) && rpm < idle * K.backflowBand && tpD[i] > 1e-9 ? tpB[i] / tpD[i] : 1;
        if (cdaE > 1e-9) {
          var z1 = nzE[i]; z1 += aE * ((rnd() - 0.5) * 2 - z1); nzE[i] = z1;
          var z2 = nzE2[i]; z2 += aE * (z1 - z2); nzE2[i] = z2;
          var zh = nzE3[i]; zh += aH * (z2 - zh); nzE3[i] = zh; var zs = z2 - zh;
          var a2 = P0 + 2 * pe; if (a2 < 100) a2 = 100;
          ob[0] = P; ob[1] = Zc; ob[2] = T; ob[3] = a2; ob[4] = Zend[e]; ob[5] = tcp; ob[6] = cdaE * (1 + K.nzEx * zs * nzNorm);
          orificeB(ob); me = ob[7];
        }
        pout[e] = pe + Zend[e] * me;
        S.acBp += pe + pout[e];
        if (pe + pout[e] > S.blowPk) S.blowPk = pe + pout[e];
        // intake valve: runner end (1) -> cylinder (2)
        var r = runEnd[i], pr = pin[r], mi = 0;
        if (cdaI > 1e-9) {
          var y1 = nzI[i]; y1 += aE * ((rnd() - 0.5) * 2 - y1); nzI[i] = y1;
          var y2 = nzI2[i]; y2 += aE * (y1 - y2); nzI2[i] = y2;
          var yh = nzI3[i]; yh += aH * (y2 - yh); nzI3[i] = yh; var zi = y2 - yh;
          var a1 = P0 + 2 * pr; if (a1 < 100) a1 = 100;
          ob[0] = a1; ob[1] = Zend[r]; ob[2] = Tair; ob[3] = P; ob[4] = Zc; ob[5] = T; ob[6] = cdaI * (1 + K.nzIn * zi * nzNorm);
          orificeB(ob); mi = ob[7];
        }
        pout[r] = pr - Zend[r] * mi;
        // mass and enthalpy
        if (me > 0) {
          E -= me * R * T * dt; dm -= me * dt; dmb -= me * dt * fb;
          S.gN += me * T * dt; S.gD += me * dt;
        } else if (me < 0) {
          E -= me * (cp * tcp - cv * T) * dt; dm -= me * dt; dmb -= me * fbp * dt;
        }
        tpN[i] += a20 * ((me > 0 ? me * T : 0) - tpN[i]); tpD[i] += a20 * ((me > 0 ? me : 0) - tpD[i]); tpB[i] += a20 * ((me > 0 ? me * fb : 0) - tpB[i]);
        if (mi > 0) {
          var mm = mi * dt, bm = bagM[i];
          if (bm > 0) { var take = mm < bm ? mm : bm, bb = bagB[i] * take / bm; bagB[i] -= bb; bagM[i] = bm - take; dmb += bb; }
          E += mi * (cp * Tair - cv * T) * dt; dm += mm;
        } else if (mi < 0) {
          var mo = -mi * dt;
          E -= mo * R * T; dm -= mo; bagM[i] += mo; bagB[i] += mo * fb; dmb -= mo * fb;
        }
        S.acAir += mi * dt;
        // combustion (§6): Wiebe on the cylinder angle, -180..540
        var fbT = -1;
        if (cOn[i] === 1) {
          var phs = ph >= 540 ? ph - 720 : ph;
          if (cutNow && cX1[i] === 0 && cX2[i] === 0 && phs < cA1[i]) { cOn[i] = 0; }
          else {
            var u1 = (phs - cA1[i]) / cD1[i], x1 = u1 <= 0 ? 0 : u1 >= 2.2 ? 1 : 1 - Math.exp(-K.wiebeA * u1 * u1 * u1);
            var x2 = 0, q2 = cQ2[i];
            if (q2 > 0) { var u2 = (phs - cA2[i]) / cD2[i]; x2 = u2 <= 0 ? 0 : u2 >= 2.2 ? 1 : 1 - Math.exp(-K.wiebeA * u2 * u2 * u2); }
            var q1 = cQ1[i];
            var dq = q1 * (x1 - cX1[i]) + q2 * (x2 - cX2[i]);
            E += dq; S.acQ += dq;
            cX1[i] = x1; cX2[i] = x2;
            var xt = (q1 * x1 + q2 * x2) / (q1 + q2);
            fbT = cFb0[i] + xt * (1 - cFb0[i]);
            if (x1 >= 1 && (q2 <= 0 || x2 >= 1)) cOn[i] = 0;
          }
        }
        // wall heat (§6), h refreshed every 4 samples
        if (wallNow) cH[i] = hK * Math.pow(P / 1000, 0.8) * Math.pow(T, -0.55) * Math.pow(wpist, 0.8);
        var xp = (V - Vc) / Ap;
        var qw = cH[i] * (aWall0 + Math.PI * bore * xp) * (T - K.wallT) * dt;
        E -= qw; S.acWall += qw;
        // energy: m cv dT = -P dV + E, trapezoidal in T for the P dV term
        var dV = Vn - V, Vm = 0.5 * (Vn + V), kap = (gam - 1) * dV / (2 * Vm);
        var Tn = (T * (1 - kap) + E / (m * cv)) / (1 + kap);
        if (Tn < 150) Tn = 150; else if (Tn > 4000) Tn = 4000;
        var mn = m + dm; if (mn < 1e-8) mn = 1e-8;
        var mbn = mb + dmb; if (fbT >= 0 && mbn < fbT * mn) mbn = fbT * mn;
        mbn = mbn < 0 ? 0 : mbn > mn ? mn : mbn;
        var Pn = mn * R * Tn / Vn;
        // indicated torque, consistent with the work done on the gas
        var Pbar = m * R * (T + Tn) / (2 * Vm);
        S.acWi += Pbar * dV;
        tauInd += (Pbar - P0) * (dthRad > 1e-9 ? dV / dthRad : TdV[k0]);
        dPsum += (Pn - cP[i]) * fs;
        if (Pn > S.acPmax) S.acPmax = Pn;
        // valve events: combustion decision at IVC, closing clicks
        // latch per cycle so moving VVT (ivcE shifting as MAP changes) can neither skip nor double-fire decide()
        var phOld = cPhi[i], ivcE = ivc + shI, evcE = evc + shE;
        if (ph < phOld) cIvc[i] = 0;
        if (cIvc[i] === 0 && ph >= ivcE && ph - ivcE < 90) { cIvc[i] = 1; cm[i] = mn; cmb[i] = mbn; decide(S, C, i, rnd); mbn = cmb[i]; mn = cm[i]; Pn = mn * R * Tn / Vn; click += 1; }
        if (phOld < evcE && ph >= evcE && ph - evcE < 90) click += 1;
        cm[i] = mn; cT[i] = Tn; cmb[i] = mbn; cV[i] = Vn; cP[i] = Pn; cPhi[i] = ph;
      }
      } else {
      // ---------- §6b Wankel rotary chambers (3 faces per rotor on 1080° eccentric-shaft cycle) + apex-seal leakage
      var wApex = 2.28 * (3.141592653589793 * rot.R * rpm / 90) + 3;   // Woschni gas speed on the apex speed 2πR·(rpm/3)/60 (derived)
      for (var rp = 0; rp < n; rp++) { portMe[rp] = 0; portMi[rp] = 0; }
      // a peripheral port is open to two faces while an apex crosses it: each face's orifice sees the pipe end raised by the
      // other face's flow (this sample's if already solved, else the last sample's): Gauss-Seidel over samples, exact for one face
      var rMe = S.rMe, rMi = S.rMi;
      for (var ic = 0; ic < nCh; ic++) {
        var phr = thNew - fire[ic]; if (phr < 0) phr += 1080;
        var xr4 = phr * 4, kr0 = xr4 | 0, frr = xr4 - kr0;
        var Vrn = TV[kr0] + frr * (TV[kr0 + 1] - TV[kr0]);
        var cdaIr = TI[kr0] + frr * (TI[kr0 + 1] - TI[kr0]);
        var cdaEr = TE[kr0] + frr * (TE[kr0 + 1] - TE[kr0]);
        var mr = cm[ic], Tr = cT[ic], mbr = cmb[ic], Vr = cV[ic], fbr = mbr / mr;
        var gamr = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * fbr, cvr = R / (gamr - 1), cpr = cvr + R;
        var Pr = mr * R * Tr / Vr, Zcr = dt * gamr * R * Tr / Vr;
        var Er = 0, dmr = 0, dmbr = 0;
        var hIdx = cPort[ic], er = priEnd[hIdx], per = pin[er], mer = 0, hb = 3 * hIdx;
        var oMe = rMe[hb] + rMe[hb + 1] + rMe[hb + 2] - rMe[ic], oMi = rMi[hb] + rMi[hb + 1] + rMi[hb + 2] - rMi[ic];
        var tcpr = tpD[ic] > 1e-9 ? tpN[ic] / tpD[ic] : S.Tport;
        if (cdaEr > 1e-9) {
          var rz1 = nzE[ic]; rz1 += aE * ((rnd() - 0.5) * 2 - rz1); nzE[ic] = rz1;
          var rz2 = nzE2[ic]; rz2 += aE * (rz1 - rz2); nzE2[ic] = rz2;
          var rzh = nzE3[ic]; rzh += aH * (rz2 - rzh); nzE3[ic] = rzh; var rzs = rz2 - rzh;
          var ra2 = P0 + 2 * per + Zend[er] * oMe; if (ra2 < 100) ra2 = 100;
          ob[0] = Pr; ob[1] = Zcr; ob[2] = Tr; ob[3] = ra2; ob[4] = Zend[er]; ob[5] = tcpr; ob[6] = cdaEr * (1 + K.nzEx * rzs * nzNorm);
          orificeB(ob); mer = ob[7];
        }
        portMe[hIdx] += mer; rMe[ic] = mer;
        var rr = runEnd[hIdx], prr = pin[rr], mir = 0;
        if (cdaIr > 1e-9) {
          var ry1 = nzI[ic]; ry1 += aE * ((rnd() - 0.5) * 2 - ry1); nzI[ic] = ry1;
          var ry2 = nzI2[ic]; ry2 += aE * (ry1 - ry2); nzI2[ic] = ry2;
          var ryh = nzI3[ic]; ryh += aH * (ry2 - ryh); nzI3[ic] = ryh; var rzi = ry2 - ryh;
          var ra1 = P0 + 2 * prr - Zend[rr] * oMi; if (ra1 < 100) ra1 = 100;
          ob[0] = ra1; ob[1] = Zend[rr]; ob[2] = Tair; ob[3] = Pr; ob[4] = Zcr; ob[5] = Tr; ob[6] = cdaIr * (1 + K.nzIn * rzi * nzNorm);
          orificeB(ob); mir = ob[7];
        }
        portMi[hIdx] += mir; rMi[ic] = mir;
        if (mer > 0) {
          Er -= mer * R * Tr * dt; dmr -= mer * dt; dmbr -= mer * dt * fbr;
          S.gN += mer * Tr * dt; S.gD += mer * dt;
        } else if (mer < 0) {
          Er -= mer * (cpr * tcpr - cvr * Tr) * dt; dmr -= mer * dt; dmbr -= mer * dt;
        }
        tpN[ic] += a20 * ((mer > 0 ? mer * Tr : 0) - tpN[ic]); tpD[ic] += a20 * ((mer > 0 ? mer : 0) - tpD[ic]);
        if (mir > 0) {
          var mrm = mir * dt, bmr = bagM[ic];
          if (bmr > 0) { var rtk = mrm < bmr ? mrm : bmr, rbb = bagB[ic] * rtk / bmr; bagB[ic] -= rbb; bagM[ic] = bmr - rtk; dmbr += rbb; }
          Er += mir * (cpr * Tair - cvr * Tr) * dt; dmr += mrm;
        } else if (mir < 0) {
          var rmo = -mir * dt;
          Er -= rmo * R * Tr; dmr -= rmo; bagM[ic] += rmo; bagB[ic] += rmo * fbr; dmbr -= rmo * fbr;
        }
        S.acAir += mir * dt;
        // combustion on 1080° cycle (-270..+810 around TDC = 0°)
        var fbTr = -1;
        if (cOn[ic] === 1) {
          var phsr = phr >= 810 ? phr - 1080 : phr;
          if (cutNow && cX1[ic] === 0 && cX2[ic] === 0 && phsr < cA1[ic]) { cOn[ic] = 0; }
          else {
            var ru1 = (phsr - cA1[ic]) / cD1[ic], rx1 = ru1 <= 0 ? 0 : ru1 >= 2.2 ? 1 : 1 - Math.exp(-K.wiebeA * ru1 * ru1 * ru1);
            var rq1 = cQ1[ic], rdq = rq1 * (rx1 - cX1[ic]);
            Er += rdq; S.acQ += rdq;
            cX1[ic] = rx1;
            fbTr = cFb0[ic] + rx1 * (1 - cFb0[ic]);
            if (rx1 >= 1) cOn[ic] = 0;
          }
        }
        if (wallNow) cH[ic] = K.rotaryWallK * hK * Math.pow(Pr / 1000, 0.8) * Math.pow(Tr, -0.55) * Math.pow(wApex, 0.8);
        var xpr = (Vr - Vc) / Ap;
        // wall area 0.55·Ap + side walls: estimate (geometric TDC area is about 2·Ap + sides; A/B 1·Ap: 787B −28 kW at 9000 rpm, breath 1)
        var qwr = cH[ic] * (0.55 * Ap + 2 * rot.width * xpr) * (Tr - K.wallT) * dt;
        Er -= qwr; S.acWall += qwr;
        var dVr = Vrn - Vr, Vmr = 0.5 * (Vrn + Vr), kapr = (gamr - 1) * dVr / (2 * Vmr);
        var Trn = (Tr * (1 - kapr) + Er / (mr * cvr)) / (1 + kapr);
        if (Trn < 150) Trn = 150; else if (Trn > 4000) Trn = 4000;
        var mrn = mr + dmr; if (mrn < 1e-8) mrn = 1e-8;
        var mbrn = mbr + dmbr; if (fbTr >= 0 && mbrn < fbTr * mrn) mbrn = fbTr * mrn;
        mbrn = mbrn < 0 ? 0 : mbrn > mrn ? mrn : mbrn;
        var Prn = mrn * R * Trn / Vrn;
        var Pbarr = mr * R * (Tr + Trn) / (2 * Vmr);
        S.acWi += Pbarr * dVr;
        tauInd += (Pbarr - P0) * (dthRad > 1e-9 ? dVr / dthRad : TdV[kr0]);
        dPsum += (Prn - cP[ic]) * fs;
        if (Prn > S.acPmax) S.acPmax = Prn;
        // intake port closing event (latched per 1080° cycle; no poppet-valve clicks on rotary)
        var phOldr = cPhi[ic];
        if (phr < phOldr) cIvc[ic] = 0;
        if (!cIvc[ic] && phr >= rotIc && phr - rotIc < 90) { cIvc[ic] = 1; cm[ic] = mrn; cmb[ic] = mbrn; decide(S, C, ic, rnd); mbrn = cmb[ic]; mrn = cm[ic]; Prn = mrn * R * Trn / Vrn; }
        cm[ic] = mrn; cT[ic] = Trn; cmb[ic] = mbrn; cV[ic] = Vrn; cP[ic] = Prn; cPhi[ic] = phr;
      }
      // write summed housing port waves to network
      for (var rh = 0; rh < n; rh++) {
        var eh = priEnd[rh], peh = pin[eh];
        pout[eh] = peh + Zend[eh] * portMe[rh];
        S.acBp += peh + pout[eh];
        if (peh + pout[eh] > S.blowPk) S.blowPk = peh + pout[eh];
        var inh = runEnd[rh];
        pout[inh] = pin[inh] - Zend[inh] * portMi[rh];
      }
      // apex-seal gas leakage between adjacent chambers on each rotor (strictly mass-conserving)
      if (rotLeak > 0) {
        for (var rj = 0; rj < n; rj++) {
          var b0 = 3 * rj;
          for (var sk = 0; sk < 3; sk++) {
            var ia = b0 + sk, ib = b0 + (sk === 2 ? 0 : sk + 1);
            var Pa = cP[ia], Pb = cP[ib], Ta = cT[ia], Tb = cT[ib];
            var Za = dt * 1.32 * R * Ta / cV[ia], Zb = dt * 1.32 * R * Tb / cV[ib];
            ob[0] = Pa; ob[1] = Za; ob[2] = Ta; ob[3] = Pb; ob[4] = Zb; ob[5] = Tb; ob[6] = rotLeak;
            orificeB(ob);
            var ml = ob[7] * dt;
            if (ml > 0) {
              if (ml > 0.25 * cm[ia]) ml = 0.25 * cm[ia];
              var fba = cmb[ia] / cm[ia], dmbL = ml * fba;
              var ga = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * fba, cva = R / (ga - 1), cpa = cva + R;
              var gb = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * (cmb[ib] / cm[ib]), cvb = R / (gb - 1);
              var Tna = Ta - (ml * R * Ta) / (cm[ia] * cva);
              var Tnb = Tb + (ml * (cpa * Ta - cvb * Tb)) / (cm[ib] * cvb);
              cm[ia] -= ml; cmb[ia] -= dmbL; cm[ib] += ml; cmb[ib] += dmbL;
              cT[ia] = Tna < 150 ? 150 : Tna > 4000 ? 4000 : Tna;
              cT[ib] = Tnb < 150 ? 150 : Tnb > 4000 ? 4000 : Tnb;
              cP[ia] = cm[ia] * R * cT[ia] / cV[ia]; cP[ib] = cm[ib] * R * cT[ib] / cV[ib];
            } else if (ml < 0) {
              var ml2 = -ml;
              if (ml2 > 0.25 * cm[ib]) ml2 = 0.25 * cm[ib];
              var fbb = cmb[ib] / cm[ib], dmbL2 = ml2 * fbb;
              var gb2 = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * fbb, cvb2 = R / (gb2 - 1), cpb2 = cvb2 + R;
              var ga2 = K.gCylFresh - (K.gCylFresh - K.gCylBurned) * (cmb[ia] / cm[ia]), cva2 = R / (ga2 - 1);
              var Tnb2 = Tb - (ml2 * R * Tb) / (cm[ib] * cvb2);
              var Tna2 = Ta + (ml2 * (cpb2 * Tb - cva2 * Ta)) / (cm[ia] * cva2);
              cm[ib] -= ml2; cmb[ib] -= dmbL2; cm[ia] += ml2; cmb[ia] += dmbL2;
              cT[ia] = Tna2 < 150 ? 150 : Tna2 > 4000 ? 4000 : Tna2;
              cT[ib] = Tnb2 < 150 ? 150 : Tnb2 > 4000 ? 4000 : Tnb2;
              cP[ia] = cm[ia] * R * cT[ia] / cV[ia]; cP[ib] = cm[ib] * R * cT[ib] / cV[ib];
            }
          }
        }
      }
      }

      // ---------- network nodes, then pipes advance
      ES.netOrifices(N);
      if (S.ind !== null) inductionStep(S, N);   // reads S.pedalS and S.omega (= ped, omega here): double arguments box
      ES.netJunctions(N); ES.netOpenEnds(N); ES.netVolumes(N); ES.netWrite(N);

      // ---------- crank and load (§7)
      // rotary friction speed 6e·rpm/30 in the piston law: estimate, unsourced (A/B ×0.5: 787B +65 kW at 9000 rpm, breath 1)
      var sp = isRotary ? 6 * rot.e * rpm / 30 : cfg.stroke * rpm / 30, fmep = (K.fmepA + K.fmepB * sp + K.fmepC * sp * sp) * 1e5;   // §7: mean piston / rotor-eccentric speed, m/s
      var tauF = fmep * vdTot / (4 * Math.PI) * (omega < 5 ? omega / 5 : 1);
      var tauL = 0, J = Jeng;
      if (loadMode === 1) {
        var we = omega - C.holdW, kp = Jeng * 6.283185307179586 * K.holdBw;
        S.holdI += kp * 6.283185307179586 * K.holdIw * we * dt;
        tauL = kp * we + S.holdI;
      } else if (loadMode === 2) { J += K.gearJ[C.gear]; tauL = kGear * omega * omega; }
      var tauS = starter ? K.starterT * Math.max(0, 1 - rpm / K.starterFade) : 0;
      var tauNet = tauInd - tauF;
      if (S.ind !== null) tauNet -= S.tauB;   // §11 blower drive
      if (veh) { vo = veh.step(dt, omega, tauNet); tauL = vo.T_clutch; }
      omega += (tauNet - tauL + tauS) / J * dt;
      if (!(omega >= 0)) { omega = 0; if (loadMode === 1 && S.holdI < 0) S.holdI = 0; }
      theta = thNew;
      S.omega = omega; S.theta = theta;

      // ---------- telemetry accumulators, cycle end
      S.acT += dt; S.acTq += tauNet * dt; S.acOm += omega * dt; S.acMap += S.mapF * dt;
      if (wrapped || S.acT > 0.25) cycleEnd(S);

      // ---------- slow update (§12): every 64 samples
      if (++S.slow >= 64) {
        S.slow = 0;
        if (S.gD > 1e-9) S.Tport += (64 / (K.tPortTau * fs)) * (S.gN / S.gD - S.Tport);
        else S.Tport += (64 / (30 * fs)) * (T0 - S.Tport);
        S.gN = 0; S.gD = 0;
        if (S.ind !== null) ES.netSetTemps(N, T0, S.Tport, false, S.Tchg); else ES.netSetTemps(N, T0, S.Tport, false);
      }
      S.flowF += (1 / (K.flowTau * fs)) * (Math.max(0, S.airInst || 0) - S.flowF);

      // ---------- stems for the mixer
      // jet noise (§13 v2): amplitude jetK*(|v|/100 m/s)^3, v = m/(rho A); noise band-passed (HP 1st order, LP 2nd order)
      for (var oj = 0; oj < nop; oj++) {
        var rho = P0 / (R * pT[oeEnd[oj] >> 1]), vj = oeFlow[oj] / (rho * Math.PI * oeR[oj] * oeR[oj]) * 0.01;
        if (vj < 0) vj = -vj;
        vj *= vj;   // §13: amplitude k*(|v|/100)^4
        var xj = (rnd() - 0.5) * 2;
        var lj = jetLp[oj]; lj += aJl * (xj - lj); jetLp[oj] = lj;
        var l2 = jetLp2[oj]; l2 += aJl * (lj - l2); jetLp2[oj] = l2;
        var hj = jetHp[oj]; hj += aJh * (l2 - hj); jetHp[oj] = hj;
        jetX[oj] = oeS[oj] + K.jetK * vj * vj * (l2 - hj) * jetNorm;
      }
      for (var kt = 0; kt < nTip; kt++) stTip[kt * CH + s] = jetX[oeTip[kt]];
      var si = 0;
      for (var ki2 = 0; ki2 < nIn; ki2++) si += jetX[oeIn[ki2]];
      stIn[s] = si;
      stMech[s] = dPsum; stClick[s] = click;
      var sh = 0; for (var kc = 0; kc < nColl; kc++) sh += jP[jColl[kc]];
      stSheet[s] = sh;
    }
    C.vOut = vo;
  }

  // §11 one sample of forced induction, between the orifices (turbine flow known) and the volumes (charge mass).
  // Compressor (turbos, centrifugal) at the end S.compIn into the charge volume, with the blow-off valve; Roots and twin-screw
  // between S.blIn and S.blOut, with the bypass; turbine areas for the next sample; whistle and gear whine into the intake.
  function inductionStep(S, N) {
    var ped = S.pedalS, omega = S.omega, ind = S.ind, io = ind.io, IK = ES.IK, P0 = K.P0, pin = N.pin, pout = N.pout, Zend = N.Zend, pT = N.pT, ob = N.ob;
    var oFlow = N.oFlow, oCda = N.oCda, oI1 = N.oI1, oI2 = N.oI2, nt = ind.turbos, tOrf = S.turbOrf, lift = ped < 0.02 ? 1 : 0;
    S.tauB = 0;
    var rq = (ped - IK.reqLo) / (IK.reqHi - IK.reqLo); rq = rq < 0 ? 0 : rq > 1 ? 1 : rq;
    // factory ECU torque ceiling: rpm-shaped feed-forward boost limit from tqCap (ramping only near rated-power rpm)
    // plus fast proportional + anti-windup integral trim on cycle and IVC-predicted torque
    var tCap = S.cfg.tqCap;
    if (tCap > 0) {
      var rpmC = omega * 9.549296585513721, npp = S.cfg.npp;
      var hiW = ES.smoothstep(IK.tqHiLo * npp, IK.tqHiHi * npp, rpmC);
      var rqFF = S.tqFF0 + hiW * (1 - S.tqFF0);
      var tqNow = S.tq > S.tqEst ? S.tq : S.tqEst;
      if (rq > IK.tqRqMin && tqNow > 0) {
        var te = (tCap - tqNow) / tCap;
        var maxLim = 1 / rqFF;
        if (te < 0) {
          S.tqLim += IK.tqKiDown * te * S.dt;
        } else if (ped > IK.tqPedUp && S.tqLim < maxLim) {
          var pAct = (S.compIn >= 0 ? N.vP[S.chargeVol] : (S.blOut >= 0 ? P0 + pin[S.blOut] + pout[S.blOut] : P0)) - P0;
          if (pAct >= IK.tqTrack * S.boostKPa * 1000 * rqFF * S.tqLim) S.tqLim += IK.tqKiUp * te * S.dt;
        }
        if (S.tqLim < IK.tqLimMin) S.tqLim = IK.tqLimMin; else if (S.tqLim > maxLim) S.tqLim = maxLim;
        var pTrim = te < 0 ? 1 + IK.tqKp * te : 1;
        if (pTrim < IK.tqTrimMin) pTrim = IK.tqTrimMin;
        var lim = rqFF * S.tqLim * pTrim;
        if (lim < IK.tqReqMin) lim = IK.tqReqMin; else if (lim > 1) lim = 1;
        S.boostReq = rq * lim;
      } else {
        if (S.tqLim > 1) S.tqLim += IK.tqRelax * (1 - S.tqLim) * S.dt;
        S.tqEst += IK.tqEstDecay * (0 - S.tqEst) * S.dt;
        var lim0 = rqFF * S.tqLim; if (lim0 < IK.tqReqMin) lim0 = IK.tqReqMin; else if (lim0 > 1) lim0 = 1;
        S.boostReq = rq * lim0;
      }
    } else {
      S.boostReq = rq;
    }
    if (S.isSeq) {
      var stgT = ES.smoothstep(S.stageLo, S.stageHi, S.rpmF);
      S.stageU += S.aStage * (stgT - S.stageU);
      io[26] = S.stageU;
    }
    var e = S.compIn;
    if (e >= 0) {
      var cv = S.chargeVol, Z = Zend[e], aIn = P0 + 2 * pin[e], Pv = N.vP[cv];
      // inlet static pressure, low-passed: the map is steep near PR_max and a one-sample loop through Z would chatter
      var pf = S.pinF; pf += S.aPin * (aIn - Z * S.mPrev - pf); S.pinF = pf;
      var mc = 0, tw = 0, wh = 0;
      for (var k = 0; k < nt; k++) {
        var o = tOrf[k];
        io[0] = pf; io[1] = Pv; io[24] = S.boostReq;
        if (o >= 0) { var e1 = oI1[o], e2 = oI2[o]; io[2] = oFlow[o]; io[3] = pT[e1 >> 1]; io[4] = P0 + pin[e1] + pout[e1]; io[5] = P0 + pin[e2] + pout[e2]; }
        else { io[2] = 0; io[3] = K.T0; io[4] = P0; io[5] = P0; }
        ind.turbo(k);
        if (o >= 0) oCda[o] = io[9];
        mc += io[8]; tw += io[8] * io[13];
        ind.whistle(k); wh += io[16];
      }
      if (ind.blowerKind === 'centrifugal') {
        io[0] = pf; io[1] = Pv; io[22] = 0; io[23] = 0; io[6] = omega; io[7] = K.T0; io[25] = lift;
        ind.blower(); mc += io[17]; tw += io[17] * io[13]; S.tauB = io[18];
        ind.whistle(nt); wh += io[16];
      }
      // blow-off valve, open on lift-off: back into the compressor inlet (recirc) or to the air (atmo, own radiating end)
      S.bovU += S.aBov * (lift - S.bovU);
      var mr = 0, bk = S.bovKind;
      if (bk === 1) {
        if (S.bovU > 1e-6) {
          ob[0] = Pv; ob[1] = N.vZ[cv]; ob[2] = N.vT[cv]; ob[3] = aIn - Z * mc; ob[4] = Z; ob[5] = pT[e >> 1]; ob[6] = S.bovU * S.bovA;
          ES.orificeB(ob); mr = ob[7];
        }
      } else if (bk === 2) oCda[S.bovOrf] = S.bovU * S.bovA;
      var mn = mc - mr;
      pout[e] = pin[e] - Z * (mn + wh);
      N.vdm[cv] += mn; S.mPrev = mn;
      if (mc > 1e-6) S.tOutF += S.aTout * (tw / mc - S.tOutF);
    }
    var ei = S.blIn;
    if (ei >= 0) {
      var eo = S.blOut, Zi = Zend[ei], Zo = Zend[eo], ai = P0 + 2 * pin[ei], ao = P0 + 2 * pin[eo], Ti = pT[ei >> 1];
      io[0] = ai; io[1] = ao; io[22] = Zi; io[23] = Zo; io[6] = omega; io[7] = Ti; io[24] = S.boostReq;
      ind.blower();
      var mp = io[17]; S.tauB = io[18];
      if (mp > 1e-6) S.tOutF += S.aTout * (io[13] - S.tOutF);
      // bypass, open at low pedal (§11): outlet back to inlet, solved on the port lines the blower flow leaves
      var bt = ped <= IK.bpLo ? 1 : ped >= IK.bpHi ? 0 : (IK.bpHi - ped) / (IK.bpHi - IK.bpLo);
      S.bpU += S.aBp * (bt - S.bpU);
      ob[0] = ao + Zo * mp; ob[1] = Zo; ob[2] = pT[eo >> 1]; ob[3] = ai - Zi * mp; ob[4] = Zi; ob[5] = Ti; ob[6] = S.bpU * S.bpA;
      ES.orificeB(ob);
      var mq = mp - ob[7];
      ind.gearWhine();
      pout[ei] = pin[ei] - Zi * (mq + io[21]); pout[eo] = pin[eo] + Zo * mq;
    }
    S.Tchg = K.T0 + IK.icK * (S.tOutF - K.T0);   // intercooler; netSetTemps applies it every 64 samples
  }

  function cycleEnd(S) {
    var T = S.acT; if (T <= 0) return;
    var n = S.n;
    S.tq = S.acTq / T; S.omAvg = S.acOm / T; S.pw = S.tq * S.omAvg / 1000;
    S.air = S.acAir / T; S.airInst = S.air;
    var cyc = S.acOm / T * T / (4 * Math.PI);   // cycles in the window
    S.bp = S.acBp / (T * S.fs * n) / 1000;
    S.pmax = S.acPmax / 1e5; S.blow = S.blowPk / 1e5; S.mapCyc = S.acMap / T;
    S.dQ = S.acQ; S.dWi = S.acWi; S.dWall = S.acWall; S.acQ = 0; S.acWi = 0; S.acWall = 0;
    if (S.ind !== null && S.cfg.tqCap > 0 && S.tq > ES.IK.tqEffLoad * S.cfg.tqCap && S.dQ > ES.IK.tqEffHeat) {
      var kNow = S.tq / (S.dQ / ((S.isRotary ? 6 : 4) * Math.PI));   // heat of one window: 720° piston, 1080° rotary
      if (kNow > ES.IK.tqEffLo && kNow < ES.IK.tqEffHi) S.tqK += ES.IK.tqEffRate * (kNow - S.tqK);
    }
    var ve = 0, xr = 0, nCh = S.nCh || n; for (var i = 0; i < nCh; i++) { ve += S.cVe[i]; xr += S.cXr[i]; }
    S.ve = ve / nCh; S.xr = xr / nCh;
    S.acT = 0; S.acTq = 0; S.acAir = 0; S.acBp = 0; S.acPmax = 0; S.acOm = 0; S.blowPk = 0; S.acMap = 0;
    return cyc;
  }

  // State carried across reconfigure: crank, controller, thermal; cylinders and matching pipes/volumes when compatible.
  function transfer(A, Bn, map) {
    var i, j;
    var scal = ['theta', 'omega', 'rpmF', 'mapF', 'pedalS', 'lnU', 'lnD', 'mapI', 'idleU', 'govI', 'gov', 'holdI', 'limiter', 'decelCut', 'cutArmed', 'bandT', 'pops', 'running', 'stalled',
      'starterT', 'tRun', 'engineOnPrev', 'Tport', 'flowF', 'lambda', 'fuelOn', 'tq', 'pw', 'air', 'airInst', 'bp', 'pmax', 've', 'xr', 'blow', 'mapCyc', 'omAvg', 'fuelFrac', 'tLoad'];
    for (i = 0; i < scal.length; i++) if (A[scal[i]] !== undefined) Bn[scal[i]] = A[scal[i]];
    // §9 the carried throttle fractions keep their meaning at the throttle-body law (uRef = thrRef / full area; 1 with a plenum)
    if (A.uRef !== Bn.uRef) { var fu = Bn.uRef / A.uRef; Bn.idleU *= fu; Bn.lnU += Math.log(fu); Bn.lnD += Math.log(fu); }
    // §11: shafts and induction node state carry over when the new config has the same shafts; else turbo idle
    if (A.ind && Bn.ind) {
      var isc = ['pinF', 'mPrev', 'bovU', 'bpU', 'tOutF', 'Tchg', 'tqLim', 'tqEst', 'tqK'];
      for (i = 0; i < isc.length; i++) Bn[isc[i]] = A[isc[i]];
      if (A.isSeq && Bn.isSeq) Bn.stageU = A.stageU;
      Bn.ind.copyFrom(A.ind);
    }
    if ((A.nCh || A.n) === (Bn.nCh || Bn.n) && !!A.isRotary === !!Bn.isRotary) {
      var arr = ['cm', 'cT', 'cmb', 'cPhi', 'cH', 'bagM', 'bagB', 'tpN', 'tpD', 'tpB', 'nzE', 'nzI', 'nzE2', 'nzI2', 'nzE3', 'nzI3', 'cQ1', 'cA1', 'cD1', 'cX1', 'cQ2', 'cA2', 'cD2', 'cX2', 'cFb0', 'cOn', 'cIvc', 'cVe', 'cXr'];
      for (i = 0; i < arr.length; i++) { var a = A[arr[i]], b = Bn[arr[i]]; for (j = 0; j < a.length; j++) b[j] = a[j]; }
      var nChT = Bn.nCh || Bn.n, tabNt = Bn.tab.N || TAB;
      for (j = 0; j < nChT; j++) {
        var ph = Bn.cPhi[j], x4 = ph * 4, k0 = x4 | 0, fr = x4 - k0, TV = Bn.tab.V;
        if (k0 >= tabNt) k0 %= tabNt;
        Bn.cV[j] = TV[k0] + fr * (TV[k0 + 1] - TV[k0]);
        Bn.cP[j] = Bn.cm[j] * K.R * Bn.cT[j] / Bn.cV[j];
      }
    }
    var NA = A.N, NB = Bn.N;
    for (i = 0; i < map.pipe.length; i++) {
      var pa = map.pipe[i]; if (pa < 0) continue;
      for (var e = 0; e < 2; e++) {
        var la = 2 * pa + e, lb = 2 * i + e, sz = NA.lSize[la];
        if (sz !== NB.lSize[lb]) continue;
        var oa = NA.lOff[la], ob = NB.lOff[lb];
        for (j = 0; j < sz; j++) NB.buf[ob + j] = NA.buf[oa + j];
        NB.lW[lb] = NA.lW[la]; NB.lD[lb] = NA.lD[la]; NB.lLp[lb] = NA.lLp[la]; NB.lDc[lb] = NA.lDc[la];
        NB.pin[lb] = NA.pin[la]; NB.pout[lb] = NA.pout[la];
      }
      NB.pM[i] = NA.pM[pa];
    }
    for (i = 0; i < map.vol.length; i++) if (map.vol[i] >= 0) NB.vm[i] = NA.vm[map.vol[i]];
    // open ends on carried pipes keep their radiation filter state (a reset re-converges in a few samples: a click)
    var oeOld = {};
    for (i = 0; i < NA.nop; i++) oeOld[NA.oeEnd[i]] = i;
    var allMapped = NB.nop > 0;
    for (i = 0; i < NB.nop; i++) {
      var eb = NB.oeEnd[i], pb = map.pipe[eb >> 1], io = pb >= 0 ? oeOld[2 * pb + (eb & 1)] : undefined;
      if (io === undefined) { allMapped = false; continue; }
      NB.oeLp[i] = NA.oeLp[io]; NB.oePrev[i] = NA.oePrev[io]; NB.oeM[i] = NA.oeM[io]; NB.oeRho[i] = NA.oeRho[io]; NB.oeDc[i] = NA.oeDc[io];
    }
    if (allMapped) NB.oeInit = 1;
    if (Bn.ind) ES.netSetTemps(NB, K.T0, Bn.Tport, false, Bn.Tchg); else ES.netSetTemps(NB, K.T0, Bn.Tport, false);
    NB.vT.set(NB.vTt);   // transferred masses keep their pressure only at the target temperature
    for (i = 0; i < NB.nv; i++) { NB.vP[i] = NB.vm[i] * K.R * NB.vT[i] / NB.vV[i]; NB.vZ[i] = NB.dt * K.R * NB.vT[i] / NB.vV[i]; }   // orifices read these before netVolumes
  }
  function keyMap(oldKeys, newKeys) {
    var idx = {}, out = new Int32Array(newKeys.length);
    for (var i = 0; i < oldKeys.length; i++) if (oldKeys[i]) idx[oldKeys[i]] = i;
    for (i = 0; i < newKeys.length; i++) out[i] = idx[newKeys[i]] !== undefined ? idx[newKeys[i]] : -1;
    return out;
  }

  ES.createSim = function (cfg, opts) {
    opts = opts || {};
    var fs = opts.sampleRate || 48000, seed = (opts.seed >>> 0) || 1;
    var rnd = ES.rng(seed);
    var S = ES.engineBuild(cfg, fs, seed, { rpm: opts.rpm, warm: !!opts.warm });
    var M = ES.mixCreate(fs, seed, S);
    var C = { pedal: 0, pedalE: 0, retard: 0, engineOn: true, load: 0, holdW: 2500 * Math.PI / 30, gear: 2, motored: false, thrFix: -1,
      veh: cfg.vehicle ? ES.createVehicle(cfg.vehicle) : null, vOut: { T_clutch: 0, pedalScale: 1, pedalMin: 0, ignCut: false, retard_deg: 0, revHold: false } };
    // cylinders / rotary chambers already past intake closing get their combustion now, so the first cycle is fired
    var nCh0 = S.nCh || S.n, ic0 = cfg.isRotary ? cfg.rotary.ic : cfg.cam.ivc, pre0 = cfg.isRotary ? 30 : 20;
    for (var ci = 0; ci < nCh0; ci++) { var p0 = S.cPhi[ci]; if (p0 >= ic0 || p0 < pre0) decide(S, C, ci, rnd); }
    var ctl = { pedal: 0, engineOn: true, loadMode: 'neutral', holdRpm: 2500, gear: 2, mic: 'rear', room: 'open', dynamics: 0.3, volume: 1, motored: false };
    var pending = null, pendMap = null, fadeMode = 0, settle = 0;   // 0 none, 1 fading out to swap, 3 muted settle, 2 fading in
    var tel = { rpm: 0, crank_deg: 0, pedal: 0, throttle: 0, map_kPa: 0, boost_kPa: 0, torque_Nm: 0, power_kW: 0, airflow_gps: 0, lambda: 1, egt_K: 0,
      ve: 0, residual: 0, pmax_bar: 0, backpressure_kPa: 0, spl_dB: 0, turbo_rpm: [], blower_rpm: 0, fuelCut: false, limiter: false, running: true,
      stemRms: { exhaust: 0, intake: 0, mech: 0 } }, noTurbo = tel.turbo_rpm;
    function num(v, lo, hi, d) { return typeof v === 'number' && isFinite(v) ? (v < lo ? lo : v > hi ? hi : v) : d; }
    function applyControls() {
      C.pedal = num(ctl.pedal, 0, 1, 0); C.pedalE = C.pedal; C.engineOn = !!ctl.engineOn; C.motored = !!ctl.motored;
      C.load = LOADS[ctl.loadMode] !== undefined ? LOADS[ctl.loadMode] : 0;
      C.holdW = num(ctl.holdRpm, 0, 25000, 2500) * Math.PI / 30;
      C.gear = ctl.gear === 3 ? 3 : ctl.gear === 4 ? 4 : 2;
      C.thrFix = typeof ctl._throttle === 'number' ? ctl._throttle : -1;
      ES.mixControls(M, S, ctl);
    }
    applyControls();
    var sim = {};
    sim.setControls = function (p) {
      if (!p) return;
      var prevLoad = ctl.loadMode;
      for (var k in p) if (k !== 'type' && Object.prototype.hasOwnProperty.call(p, k)) ctl[k] = p[k];
      if (ctl.loadMode !== prevLoad) S.holdI = 0;
      if (C.veh) C.veh.setControls(p);
      applyControls();
    };
    sim.process = function (outL, outR) {
      var total = outL.length, off = 0;
      while (off < total) {
        if (fadeMode === 1 && M.fade <= 0 && pending) {
          // new pipes/volumes start from rest: let them settle muted before the fade-in (deviation: §13 has no hold)
          transfer(S, pending, pendMap); S = pending; pending = null; pendMap = null; fadeMode = 3; settle = Math.round(K.swapSettle * fs);
          ES.mixRetarget(M, S, ctl);
        }
        var len = total - off; if (len > CH) len = CH;
        engineChunk(S, C, len, rnd);
        ES.mixChunk(M, S, C, outL, outR, off, len, fadeMode, ctl);
        if (fadeMode === 3 && (settle -= len) <= 0) fadeMode = 2;
        if (fadeMode === 2 && M.fade >= 1) fadeMode = 0;
        off += len;
      }
    };
    sim.reconfigure = function (newCfg) {
      var nS = ES.engineBuild(newCfg, fs, seed, { rpm: S.omega * 30 / Math.PI });
      pendMap = { pipe: keyMap(S.pipeKeys, nS.pipeKeys), vol: keyMap(S.volKeys, nS.volKeys) };
      pending = nS; fadeMode = 1;
      // the vehicle is not part of the swap: speed, gear and timers carry on through the fade
      if (newCfg.vehicle) { if (C.veh) C.veh.reconfigure(newCfg.vehicle); else { C.veh = ES.createVehicle(newCfg.vehicle); C.veh.setControls(ctl); } }
      else C.veh = null;
    };
    sim.telemetry = function () {
      var cfgs = S.cfg;
      tel.rpm = S.omega * 30 / Math.PI; tel.crank_deg = S.theta; tel.pedal = C.pedal; tel.throttle = cfgs.fuel === 'diesel' ? S.fuelFrac || 0 : S.throttle || 0;
      tel.map_kPa = S.mapCyc; tel.boost_kPa = Math.max(0, S.mapCyc - K.P0 / 1000);
      tel.torque_Nm = S.tq; tel.power_kW = S.pw; tel.airflow_gps = S.air * 1000;
      tel.lambda = S.fuelOn ? S.lambda : 9.99; tel.egt_K = S.Tport; tel.ve = S.ve; tel.residual = S.xr; tel.pmax_bar = S.pmax;
      tel.backpressure_kPa = S.bp; tel.fuelCut = !S.fuelOn && S.running; tel.limiter = S.limiter || (C.load === 3 && C.vOut.revHold); tel.running = S.running && S.omega > 1;
      tel.spl_dB = 20 * Math.log10(Math.max(Math.sqrt(M.env2), 2e-5) / 2e-5);
      tel.stemRms.exhaust = Math.sqrt(M.msEx); tel.stemRms.intake = Math.sqrt(M.msIn); tel.stemRms.mech = Math.sqrt(M.msMech);
      if (S.ind) S.ind.telemetry(tel); else { if (tel.turbo_rpm.length !== 0) tel.turbo_rpm = noTurbo; tel.blower_rpm = 0; }
      if (C.veh) C.veh.telemetry(tel);
      return tel;
    };
    sim._state = function () { return S; };
    sim._mix = function () { return M; };
    return sim;
  };
}
if (typeof module !== 'undefined') module.exports = esSim;
