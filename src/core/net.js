// §3-§5 Acoustic network: bidirectional pipe waveguides, lossless junctions, orifices, open/closed ends, isothermal volumes.
// Built once (allocates), then stepped with fixed loops over typed arrays (no allocation).
// Pipe p has ends 2p (A) and 2p+1 (B). Line L is written at end L and read at end L^1.
// Per sample: netRead -> nodes write pout -> netVolumes -> netWrite.
function esNet(ES) {
  var K = ES.K, P0 = K.P0;
  // §3 finite-amplitude homentropic Riemann waves (Benson's method):
  // pin/pout/buf carry pressure-scaled wave deviations w (Pa-equivalent) around ambient P0:
  //   lambda = 1 + w / Sp,  Sp = gamma * P0 / (gamma - 1)
  //   As = c / c0 = (lam_in + lam_out) / 2 = 1 + (win + wout) / (2 * Sp)
  //   P  = P0 * As^(2*gamma/(gamma-1)) > 0   (strictly positive everywhere)
  //   m_out = As^(2/(gamma-1)) * (win - wout) / Z0   (reduces identically to linear (pin - pout) / Z0 as As -> 1)
  var AS_MIN = 0.05;
  var AIR_R = 2 / (K.gAir - 1), AIR_INV_R1 = 1 / (AIR_R + 1), AIR_CHK = AIR_R / (AIR_R + 1);
  var EXH_R = 2 / (K.gExh - 1), EXH_INV_R1 = 1 / (EXH_R + 1), EXH_CHK = EXH_R / (EXH_R + 1);
  var EXH_FRAC2 = 2 * (EXH_R - 6);   // 2 * 0.060606... for fast ln(a) = 2u(1 + u^2/3 + u^4/5)

  // Fast exact-to-5e-6 density ratio a^(2/(g-1)): exact a^5 for air; a^6 * a^(0.0606...) for exhaust (0 Math.pow on [0.25, 3.5])
  // Kept tiny and monomorphic for V8 TurboFan inlining; hot loops also use N.pb (Float64Array) to pass/return doubles unboxed.
  function powR(a, side) {
    var a2 = a * a;
    if (side !== 1) return a2 * a2 * a;
    if (a >= 0.25 && a <= 3.5) {
      var u = (a - 1) / (a + 1), u2 = u * u;
      var x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
      return a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
    }
    return Math.pow(a, EXH_R);
  }
  function powP(a, side) {
    var a2 = a * a;
    if (side !== 1) return a2 * a2 * a2 * a;
    return powR(a, 1) * a2;
  }
  // Zero-boxing Riemann pipe-end solver:
  //   pb[0]=lam, pb[1]=mInto, pb[2]=Z0, pb[3]=Sp, pb[4]=aGuess (<=0 for auto), pb[7]=lamR (<=0 if not yet computed).
  // Writes pb[4]=As, pb[5]=P, pb[6]=mClamped (capped at pipe sonic choking on outflow), pb[7]=lamR.
  function pipeAsForMB(pb, side) {
    var lam = pb[0], mInto = pb[1], Z0 = pb[2], Sp = pb[3], aGuess = pb[4], lamR = pb[7];
    var a2, u, u2, x;
    if (mInto === 0) {
      if (!(lamR > 0)) {
        a2 = lam * lam;
        if (side !== 1) lamR = a2 * a2 * lam;
        else if (lam >= 0.25 && lam <= 3.5) {
          u = (lam - 1) / (lam + 1); u2 = u * u;
          x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
          lamR = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
        } else lamR = Math.pow(lam, EXH_R);
        pb[7] = lamR;
      }
      pb[4] = lam; pb[5] = P0 * lamR * lam * lam; pb[6] = 0; return;
    }
    var r = side === 1 ? EXH_R : AIR_R;
    var q = Z0 * mInto / (2 * Sp), a, i, ar = 1, f, df, da = 0;
    if (q > 0) {
      if (aGuess > lam) {
        a = aGuess;
      } else {
        if (!(lamR > 0)) {
          a2 = lam * lam;
          if (side !== 1) lamR = a2 * a2 * lam;
          else if (lam >= 0.25 && lam <= 3.5) {
            u = (lam - 1) / (lam + 1); u2 = u * u;
            x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
            lamR = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
          } else lamR = Math.pow(lam, EXH_R);
          pb[7] = lamR;
        }
        if (q <= 0.1 * lamR * lam) a = lam + q / lamR;
        else {
          var invR1 = side === 1 ? EXH_INV_R1 : AIR_INV_R1;
          a = Math.pow(q, invR1) + lam * invR1;
          if (a < lam) a = lam;
        }
      }
      for (i = 0; i < 6; i++) {
        a2 = a * a;
        if (side !== 1) ar = a2 * a2 * a;
        else if (a >= 0.25 && a <= 3.5) {
          u = (a - 1) / (a + 1); u2 = u * u;
          x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
          ar = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
        } else ar = Math.pow(a, EXH_R);
        f = ar * (a - lam) - q;
        da = f * a / (ar * ((r + 1) * a - r * lam)); a -= da;
        if (a < lam) a = lam;
        if (da > -1e-7 * a && da < 1e-7 * a) break;
      }
      ar *= 1 - r * da / a;
      pb[4] = a; pb[5] = P0 * ar * a * a; pb[6] = mInto; return;
    }
    var chk = side === 1 ? EXH_CHK : AIR_CHK;
    var aChk = chk * lam, qOut = -q, aLo = aChk + 1e-4 * (lam - aChk);
    if (aGuess > aLo && aGuess < lam) {
      a = aGuess;
    } else {
      if (!(lamR > 0)) {
        a2 = lam * lam;
        if (side !== 1) lamR = a2 * a2 * lam;
        else if (lam >= 0.25 && lam <= 3.5) {
          u = (lam - 1) / (lam + 1); u2 = u * u;
          x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
          lamR = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
        } else lamR = Math.pow(lam, EXH_R);
        pb[7] = lamR;
      }
      a = lam - qOut / lamR;
      if (a < aLo) a = aLo;
    }
    for (i = 0; i < 6; i++) {
      a2 = a * a;
      if (side !== 1) ar = a2 * a2 * a;
      else if (a >= 0.25 && a <= 3.5) {
        u = (a - 1) / (a + 1); u2 = u * u;
        x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
        ar = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
      } else ar = Math.pow(a, EXH_R);
      f = ar * (lam - a) - qOut;
      df = ar * (r * lam - (r + 1) * a);
      if (df >= -1e-12 * a) {
        var c2b = aChk * aChk, cRb = side !== 1 ? c2b * c2b * aChk : Math.pow(aChk, EXH_R);
        pb[4] = aChk; pb[5] = P0 * cRb * c2b; pb[6] = -2 * Sp / Z0 * cRb * (lam - aChk); return;
      }
      da = f * a / df; a -= da;
      if (a <= aChk) {
        // verify if qOut actually exceeds sonic pipe choking qMax
        var c2 = aChk * aChk, cR = side !== 1 ? c2 * c2 * aChk : Math.pow(aChk, EXH_R);
        var qMax = cR * (lam - aChk);
        if (qOut >= qMax) { pb[4] = aChk; pb[5] = P0 * cR * c2; pb[6] = -2 * Sp / Z0 * qMax; return; }
        a = 0.5 * (a + da + aChk);
      } else if (a > lam) a = lam;
      if (da > -1e-7 * a && da < 1e-7 * a) break;
    }
    ar *= 1 - r * da / a;
    pb[4] = a; pb[5] = P0 * ar * a * a; pb[6] = mInto;
  }

  ES.waveForP = function (N, p, P) {
    var r = P > 1 ? P / P0 : 1 / P0;
    return N.pSp[p] * (Math.pow(r, N.pInvExpP[p]) - 1);
  };
  ES.endPressure = function (N, e) {
    var p = e >> 1, a = 1 + (N.pin[e] + N.pout[e]) * N.pInv2Sp[p];
    if (a < AS_MIN) a = AS_MIN;
    return P0 * powP(a, N.pSide[p]);
  };
  // Zero-boxing variants writing to N.ob[3] (pressure) / reading mInto from N.ob[7] (void return -> 0 heap boxing!)
  ES.endPressureB = function (N, e) {
    var p = e >> 1, a = 1 + (N.pin[e] + N.pout[e]) * N.pInv2Sp[p];
    if (a < AS_MIN) a = AS_MIN;
    var a2 = a * a, side = N.pSide[p], ar;
    if (side !== 1) ar = a2 * a2 * a;
    else if (a >= 0.25 && a <= 3.5) {
      var u = (a - 1) / (a + 1), u2 = u * u;
      var x = EXH_FRAC2 * u * (1 + u2 * (0.3333333333333333 + 0.2 * u2));
      ar = a2 * a2 * a2 * (1 + x * (1 + x * (0.5 + x * 0.16666666666666666)));
    } else ar = Math.pow(a, EXH_R);
    N.ob[3] = P0 * ar * a2;
  };
  ES.endFlow = function (N, e) {
    var p = e >> 1, a = 1 + (N.pin[e] + N.pout[e]) * N.pInv2Sp[p];
    if (a < AS_MIN) a = AS_MIN;
    return powR(a, N.pSide[p]) * (N.pin[e] - N.pout[e]) / N.Zend[e];
  };
  ES.pipeOutWaveB = function (N, e) {
    var p = e >> 1, Sp = N.pSp[p], wIn = N.pin[e], lam = 1 + wIn / Sp;
    if (lam < AS_MIN) lam = AS_MIN;
    var pb = N.pb; pb[0] = lam; pb[1] = N.ob[7]; pb[2] = N.Zend[e]; pb[3] = Sp; pb[4] = N.eAs[e]; pb[7] = 0;
    pipeAsForMB(pb, N.pSide[p]);
    N.eAs[e] = pb[4];
    N.pout[e] = 2 * Sp * (pb[4] - 1) - wIn;
    N.ob[3] = pb[5];
  };
  ES.pipeEndPB = function (N, e) {
    var p = e >> 1, Sp = N.pSp[p], lam = 1 + N.pin[e] / Sp;
    if (lam < AS_MIN) lam = AS_MIN;
    var pb = N.pb; pb[0] = lam; pb[1] = N.ob[7]; pb[2] = N.Zend[e]; pb[3] = Sp; pb[4] = N.eAs[e]; pb[7] = 0;
    pipeAsForMB(pb, N.pSide[p]);
    N.eAs[e] = pb[4];
    N.ob[3] = pb[5];
  };
  ES.pipeOutWave = function (N, e, mInto) { N.ob[7] = mInto; ES.pipeOutWaveB(N, e); return N.pout[e]; };
  ES.pipeEndP = function (N, e, mInto) { N.ob[7] = mInto; ES.pipeEndPB(N, e); return N.ob[3]; };
  ES.pipeZeroState = function (N, e, out) {
    var p = e >> 1, Sp = N.pSp[p], lam = 1 + N.pin[e] / Sp;
    if (lam < AS_MIN) lam = AS_MIN;
    var pb = N.pb; pb[0] = lam; pb[1] = 0; pb[2] = N.Zend[e]; pb[3] = Sp; pb[4] = 0; pb[7] = 0;
    pipeAsForMB(pb, N.pSide[p]);
    out[0] = pb[5]; out[1] = N.Zend[e] * lam;
  };

  // Zero-boxing coupled orifice between a linear volume/cylinder port and Riemann pipe end e2.
  // In (N.ob): ob[0]=a1, ob[1]=Z1, ob[2]=T1, ob[5]=T2, ob[6]=cda.
  // Out (N.ob): ob[7]=m (positive 1 -> pipe e2), ob[3]=port pressure P2; writes N.pout[e2] and N.eAs[e2].
  ES.orificeVolPipeB = function (N, e2) {
    var ob = N.ob, pb = N.pb, cda = ob[6];
    var p2i = e2 >> 1, Sp2 = N.pSp[p2i], side2 = N.pSide[p2i], Z0_2 = N.Zend[e2], r2 = side2 === 1 ? EXH_R : AIR_R;
    var wIn2 = N.pin[e2], lam2 = 1 + wIn2 / Sp2;
    if (lam2 < AS_MIN) lam2 = AS_MIN;
    if (cda < K.cdaMin) {
      N.pout[e2] = 2 * Sp2 * (lam2 - 1) - wIn2;
      N.eAs[e2] = lam2;
      ob[3] = P0 * powP(lam2, side2); ob[7] = 0; return;
    }
    var a1 = ob[0], Z1 = ob[1], T1 = ob[2], T2 = ob[5], orificeB = ES.orificeB, orB = K.orB;
    var chk2 = side2 === 1 ? EXH_CHK : AIR_CHK, aChk2 = chk2 * lam2;
    // Warm-start tangent from previous sample's As (0 Newton steps before first orificeB!)
    var As2 = N.eAs[e2];
    if (!(As2 > aChk2 * 1.002 && As2 < lam2 + 0.4)) As2 = lam2;
    var ar2 = powR(As2, side2), p2 = P0 * ar2 * As2 * As2;
    var m = 2 * Sp2 / Z0_2 * ar2 * (As2 - lam2);
    var den = (r2 + 1) * As2 - r2 * lam2; if (den < 1e-4 * As2) den = 1e-4 * As2;
    var z2 = Z0_2 * As2 * As2 / den, a2 = p2 - z2 * m;
    var lamR2 = As2 === lam2 ? ar2 : 0, mNew = m;
    for (var it = 0; it < 5; it++) {
      ob[0] = a1; ob[1] = Z1; ob[2] = T1; ob[3] = a2; ob[4] = z2; ob[5] = T2; ob[6] = cda;
      orificeB(ob); mNew = ob[7];
      if (mNew === 0) {
        As2 = lam2; p2 = lamR2 > 0 ? P0 * lamR2 * lam2 * lam2 : P0 * powP(lam2, side2); break;
      }
      var gAs2 = As2;
      if (it === 0) {
        var dAs2 = (mNew - m) * Z0_2 * As2 / (2 * Sp2 * ar2 * den);
        var pAs2 = As2 + dAs2;
        if (pAs2 > aChk2 * 1.005 && pAs2 < lam2 + 0.5) gAs2 = pAs2;
      }
      pb[0] = lam2; pb[1] = mNew; pb[2] = Z0_2; pb[3] = Sp2; pb[4] = gAs2; pb[7] = lamR2;
      pipeAsForMB(pb, side2);
      As2 = pb[4]; p2 = pb[5]; mNew = pb[6]; lamR2 = pb[7];
      // Exact choked check or tangent-pressure consistency check (p2 is exact P0*As^((2g)/(g-1)), < 1e-2 Pa orifice residual)
      if (mNew > 0 && p2 <= orB * (a1 - Z1 * mNew) && a2 + z2 * mNew <= orB * (a1 - Z1 * mNew)) break;
      var pGap = (a2 + z2 * mNew) - p2;
      if (pGap > -1e-2 && pGap < 1e-2) {
        var dm = mNew - m, tol = 1e-6 * ((mNew < 0 ? -mNew : mNew) + 1e-7);
        if (dm > -tol && dm < tol) break;
      }
      den = (r2 + 1) * As2 - r2 * lam2; if (den < 1e-4 * As2) den = 1e-4 * As2;
      z2 = Z0_2 * As2 * As2 / den;
      a2 = p2 - z2 * mNew;
      m = mNew;
    }
    N.eAs[e2] = As2;
    N.pout[e2] = 2 * Sp2 * (As2 - 1) - wIn2;
    ob[3] = p2; ob[7] = mNew;
  };
  ES.orificeVolPipe = function (N, a1, Z1, T1, e2, T2, cda) {
    var ob = N.ob; ob[0] = a1; ob[1] = Z1; ob[2] = T1; ob[5] = T2; ob[6] = cda;
    ES.orificeVolPipeB(N, e2); return ob[7];
  };
  ES.orificePipeVol = function (N, e1, T1, a2, Z2, T2, cda) {
    var ob = N.ob; ob[0] = a2; ob[1] = Z2; ob[2] = T2; ob[5] = T1; ob[6] = cda;
    ES.orificeVolPipeB(N, e1); return -ob[7];
  };
  // Zero-boxing coupled orifice between two Riemann pipe ends e1 and e2.
  // In (N.ob): ob[2]=T1, ob[5]=T2, ob[6]=cda.
  // Out: ob[7]=m (positive e1 -> e2), ob[0]=P1, ob[3]=P2; writes N.pout[e1], N.pout[e2], N.eAs[e1], N.eAs[e2].
  ES.orificePipePipeB = function (N, e1, e2) {
    var ob = N.ob, pb = N.pb, cda = ob[6];
    var p1i = e1 >> 1, Sp1 = N.pSp[p1i], side1 = N.pSide[p1i], Z0_1 = N.Zend[e1], r1 = side1 === 1 ? EXH_R : AIR_R;
    var p2i = e2 >> 1, Sp2 = N.pSp[p2i], side2 = N.pSide[p2i], Z0_2 = N.Zend[e2], r2 = side2 === 1 ? EXH_R : AIR_R;
    var wIn1 = N.pin[e1], lam1 = 1 + wIn1 / Sp1; if (lam1 < AS_MIN) lam1 = AS_MIN;
    var wIn2 = N.pin[e2], lam2 = 1 + wIn2 / Sp2; if (lam2 < AS_MIN) lam2 = AS_MIN;
    if (cda < K.cdaMin) {
      N.pout[e1] = 2 * Sp1 * (lam1 - 1) - wIn1; N.eAs[e1] = lam1;
      N.pout[e2] = 2 * Sp2 * (lam2 - 1) - wIn2; N.eAs[e2] = lam2;
      ob[0] = P0 * powP(lam1, side1); ob[3] = P0 * powP(lam2, side2); ob[7] = 0; return;
    }
    var T1 = ob[2], T2 = ob[5], orificeB = ES.orificeB;
    var chk1 = side1 === 1 ? EXH_CHK : AIR_CHK, aChk1 = chk1 * lam1;
    var chk2 = side2 === 1 ? EXH_CHK : AIR_CHK, aChk2 = chk2 * lam2;
    // Warm-start tangents from previous sample's As1, As2 (0 Newton steps before first orificeB!)
    var As1 = N.eAs[e1]; if (!(As1 > aChk1 * 1.002 && As1 < lam1 + 0.4)) As1 = lam1;
    var As2 = N.eAs[e2]; if (!(As2 > aChk2 * 1.002 && As2 < lam2 + 0.4)) As2 = lam2;
    var ar1 = powR(As1, side1), p1 = P0 * ar1 * As1 * As1, m1 = 2 * Sp1 / Z0_1 * ar1 * (lam1 - As1);
    var ar2 = powR(As2, side2), p2 = P0 * ar2 * As2 * As2, m2 = 2 * Sp2 / Z0_2 * ar2 * (As2 - lam2);
    var den1 = (r1 + 1) * As1 - r1 * lam1; if (den1 < 1e-4 * As1) den1 = 1e-4 * As1;
    var den2 = (r2 + 1) * As2 - r2 * lam2; if (den2 < 1e-4 * As2) den2 = 1e-4 * As2;
    var z1 = Z0_1 * As1 * As1 / den1, a1 = p1 + z1 * m1;
    var z2 = Z0_2 * As2 * As2 / den2, a2 = p2 - z2 * m2;
    var lamR1 = As1 === lam1 ? ar1 : 0, lamR2 = As2 === lam2 ? ar2 : 0;
    var m = 0.5 * (m1 + m2), mNew = m;
    for (var it = 0; it < 5; it++) {
      ob[0] = a1; ob[1] = z1; ob[2] = T1; ob[3] = a2; ob[4] = z2; ob[5] = T2; ob[6] = cda;
      orificeB(ob); mNew = ob[7];
      if (mNew === 0) {
        As1 = lam1; As2 = lam2;
        p1 = lamR1 > 0 ? P0 * lamR1 * lam1 * lam1 : P0 * powP(lam1, side1);
        p2 = lamR2 > 0 ? P0 * lamR2 * lam2 * lam2 : P0 * powP(lam2, side2);
        break;
      }
      // Fast 1-step direct Newton when warm-start is within 3e-4 of the solution (< 0.25 Pa, < 2e-6 mass error),
      // otherwise feed the Newton-predicted As1/As2 as initial guess so pipeAsForMB converges in 1 iteration.
      var gAs1 = As1, gAs2p = As2;
      if (it === 0) {
        var dAs1 = (m1 - mNew) * Z0_1 * As1 / (2 * Sp1 * ar1 * den1);
        var dAs2p = (mNew - m2) * Z0_2 * As2 / (2 * Sp2 * ar2 * den2);
        var nAs1 = As1 + dAs1, nAs2 = As2 + dAs2p;
        if (dAs1 > -1e-3 && dAs1 < 1e-3 && dAs2p > -1e-3 && dAs2p < 1e-3 && nAs1 > aChk1 * 1.005 && nAs2 > aChk2 * 1.005) {
          As1 = nAs1; As2 = nAs2;
          p1 = a1 - z1 * mNew; p2 = a2 + z2 * mNew;
          break;
        }
        if (nAs1 > aChk1 * 1.005 && nAs1 < lam1 + 0.5) gAs1 = nAs1;
        if (nAs2 > aChk2 * 1.005 && nAs2 < lam2 + 0.5) gAs2p = nAs2;
      }
      pb[0] = lam1; pb[1] = -mNew; pb[2] = Z0_1; pb[3] = Sp1; pb[4] = gAs1; pb[7] = lamR1; pipeAsForMB(pb, side1);
      As1 = pb[4]; p1 = pb[5]; lamR1 = pb[7];
      if (-pb[6] < mNew) mNew = -pb[6];
      pb[0] = lam2; pb[1] = mNew; pb[2] = Z0_2; pb[3] = Sp2; pb[4] = gAs2p; pb[7] = lamR2; pipeAsForMB(pb, side2);
      As2 = pb[4]; p2 = pb[5]; lamR2 = pb[7];
      if (pb[6] > mNew) {
        mNew = pb[6];
        pb[0] = lam1; pb[1] = -mNew; pb[2] = Z0_1; pb[3] = Sp1; pb[4] = As1; pb[7] = lamR1; pipeAsForMB(pb, side1);
        As1 = pb[4]; p1 = pb[5];
      }
      var g1 = (a1 - z1 * mNew) - p1, g2 = (a2 + z2 * mNew) - p2;
      if (g1 > -1e-2 && g1 < 1e-2 && g2 > -1e-2 && g2 < 1e-2) {
        var dm = mNew - m, tol = 1e-6 * ((mNew < 0 ? -mNew : mNew) + 1e-7);
        if (dm > -tol && dm < tol) break;
      }
      den1 = (r1 + 1) * As1 - r1 * lam1; if (den1 < 1e-4 * As1) den1 = 1e-4 * As1;
      den2 = (r2 + 1) * As2 - r2 * lam2; if (den2 < 1e-4 * As2) den2 = 1e-4 * As2;
      z1 = Z0_1 * As1 * As1 / den1; a1 = p1 + z1 * mNew;
      z2 = Z0_2 * As2 * As2 / den2; a2 = p2 - z2 * mNew;
      m = mNew;
    }
    N.eAs[e1] = As1; N.eAs[e2] = As2;
    N.pout[e1] = 2 * Sp1 * (As1 - 1) - wIn1;
    N.pout[e2] = 2 * Sp2 * (As2 - 1) - wIn2;
    ob[0] = p1; ob[3] = p2; ob[7] = mNew;
  };
  ES.orificePipePipe = function (N, e1, T1, e2, T2, cda) {
    var ob = N.ob; ob[2] = T1; ob[5] = T2; ob[6] = cda;
    ES.orificePipePipeB(N, e1, e2); return ob[7];
  };

  // ---- builder (plain JS objects, build time only)
  ES.netBuilder = function (fs) {
    var B = { fs: fs, pipes: [], juncs: [], orfs: [], vols: [], opens: [], closeds: [], owner: {} };
    function own(end, what) {
      if (B.owner[end]) throw new Error('pipe end ' + end + ' connected twice (' + B.owner[end] + ', ' + what + ')');
      B.owner[end] = what;
    }
    // o: { len, dia, side: 0 intake | 1 exhaust, k: temperature factor, gain, fc (override losses), extraGain, maxFc, key }
    B.pipe = function (o) {
      if (!(o.len > 0) || !(o.dia > 0)) throw new Error('bad pipe ' + JSON.stringify(o));
      B.pipes.push(o); return B.pipes.length - 1;
    };
    B.A = function (p) { return 2 * p; };
    B.B = function (p) { return 2 * p + 1; };
    B.junction = function (ends, key) {
      for (var i = 0; i < ends.length; i++) own(ends[i], 'junction');
      B.juncs.push({ ends: ends.slice(), key: key }); return B.juncs.length - 1;
    };
    // o: { V, side, k, key, P (initial pressure) }
    B.volume = function (o) { B.vols.push(o); return B.vols.length - 1; };
    // port: { end: e } or { vol: v }. o: { cda, noise: 0 none | 1 throttle law | 2 fixed n, n, fc, key }
    B.orifice = function (p1, p2, o) {
      if (p1.end !== undefined) own(p1.end, 'orifice');
      if (p2.end !== undefined) own(p2.end, 'orifice');
      B.orfs.push({ p1: p1, p2: p2, o: o }); return B.orfs.length - 1;
    };
    // o: { end, radius, stem }
    B.openEnd = function (o) { own(o.end, 'open'); B.opens.push(o); return B.opens.length - 1; };
    B.closedEnd = function (end) { own(end, 'closed'); B.closeds.push(end); };
    B.external = function (end, what) { own(end, what); };
    return B;
  };

  ES.netBuild = function (B, seed) {
    var fs = B.fs, np = B.pipes.length, nl = 2 * np, i, j, k;
    var N = { fs: fs, dt: 1 / fs, np: np, nl: nl };
    for (i = 0; i < nl; i++) if (!B.owner[i]) throw new Error('pipe end ' + i + ' left unconnected');
    // pipes
    N.pLen = new Float64Array(np); N.pArea = new Float64Array(np); N.pSide = new Int32Array(np); N.pK = new Float64Array(np);
    N.pT = new Float64Array(np); N.pC = new Float64Array(np); N.pKey = [];
    N.lOff = new Int32Array(nl); N.lSize = new Int32Array(nl); N.lW = new Int32Array(nl);
    N.lD = new Float64Array(nl); N.lDt = new Float64Array(nl); N.lLp = new Float64Array(nl); N.lA = new Float64Array(nl);
    N.lG = new Float64Array(nl); N.lG0 = new Float64Array(nl); N.lDc = new Float64Array(nl);
    N.pM = new Float64Array(np); N.pKf = new Float64Array(np); N.pInvGP = new Float64Array(np); N.aM = 1 / (K.flowMTau * fs);
    N.pSp = new Float64Array(np); N.pInv2Sp = new Float64Array(np); N.pInvExpP = new Float64Array(np);
    N.pin = new Float64Array(nl); N.pout = new Float64Array(nl); N.Zend = new Float64Array(nl);
    N.eAs = new Float64Array(nl); N.eAs.fill(1);
    var total = 0;
    for (i = 0; i < np; i++) {
      var p = B.pipes[i], len = p.len;
      N.pLen[i] = len; N.pArea[i] = Math.PI * p.dia * p.dia / 4; N.pSide[i] = p.side | 0; N.pK[i] = p.k || 0; N.pKey.push(p.key || '');
      var gamP = N.pSide[i] !== 1 ? K.gAir : K.gExh;
      N.pSp[i] = gamP * P0 / (gamP - 1);
      N.pInv2Sp[i] = 0.5 / N.pSp[i];
      N.pInvExpP[i] = (gamP - 1) / (2 * gamP);
      var size = Math.ceil(len / K.cBuffer * fs) + 4;
      var g = p.gain !== undefined ? p.gain : Math.exp(-K.pipeLossPerM * len);
      var fc = p.fc !== undefined ? p.fc : K.pipeFcNum / (1 + len);
      if (p.extraGain !== undefined) g *= p.extraGain;
      if (p.maxFc !== undefined) fc = Math.min(fc, p.maxFc);
      for (j = 0; j < 2; j++) {
        var L = 2 * i + j;
        N.lOff[L] = total; N.lSize[L] = size; total += size;
        N.lG[L] = g; N.lG0[L] = g; N.lA[L] = fc > 0 ? ES.onePoleA(fc, fs) : 1;
      }
      // §3 flow loss: alpha += 0.5*f*M/D per metre; linearised exp(-x) ~ 1 - x (x is a few %)
      N.pKf[i] = p.gain !== undefined ? 0 : 0.5 * K.pipeFricF * len / p.dia;   // pipes with their own gain (§10) keep it
      N.pInvGP[i] = 1 / (gamP * P0);   // side 2: intake air after the compressor
    }
    N.buf = new Float64Array(total);
    N.adc = ES.onePoleA(K.pipeDcHz, fs);
    // junctions
    var nj = B.juncs.length, ne = 0;
    for (i = 0; i < nj; i++) ne += B.juncs[i].ends.length;
    N.nj = nj; N.jOff = new Int32Array(nj + 1); N.jEnd = new Int32Array(ne); N.jInvZ = new Float64Array(ne);
    N.jSum = new Float64Array(nj); N.jExt = new Float64Array(nj); N.jP = new Float64Array(nj);
    N.jSide = new Int32Array(nj); N.jSp = new Float64Array(nj); N.jNeedP = new Uint8Array(nj); N.jNeedP.fill(1);
    for (i = 0, k = 0; i < nj; i++) {
      N.jOff[i] = k;
      var p0 = B.juncs[i].ends[0] >> 1;
      N.jSide[i] = N.pSide[p0]; N.jSp[i] = N.pSp[p0];
      for (j = 0; j < B.juncs[i].ends.length; j++) N.jEnd[k++] = B.juncs[i].ends[j];
    }
    N.jOff[nj] = k;
    // volumes
    var nv = B.vols.length;
    N.nv = nv; N.vV = new Float64Array(nv); N.vSide = new Int32Array(nv); N.vK = new Float64Array(nv); N.vT = new Float64Array(nv); N.vTt = new Float64Array(nv);
    N.vm = new Float64Array(nv); N.vP = new Float64Array(nv); N.vZ = new Float64Array(nv); N.vdm = new Float64Array(nv); N.vKey = [];
    for (i = 0; i < nv; i++) {
      var v = B.vols[i];
      N.vV[i] = v.V; N.vSide[i] = v.side | 0; N.vK[i] = v.k || 0; N.vKey.push(v.key || '');
      N.vT[i] = K.T0; N.vTt[i] = K.T0; N.vm[i] = (v.P || K.P0) * v.V / (K.R * K.T0);
    }
    // orifices
    var no = B.orfs.length;
    N.no = no; N.oK1 = new Int32Array(no); N.oI1 = new Int32Array(no); N.oK2 = new Int32Array(no); N.oI2 = new Int32Array(no);
    N.oCda = new Float64Array(no); N.oNzType = new Int32Array(no); N.oNzN = new Float64Array(no); N.oNzA = new Float64Array(no);
    N.oNzS = new Float64Array(no); N.oNzS2 = new Float64Array(no); N.oFull = new Float64Array(no); N.oNzH = new Float64Array(no); N.aNzH = ES.onePoleA(K.nzHp, fs); N.oNzNorm = new Float64Array(no); N.oFlow = new Float64Array(no); N.oP1 = new Float64Array(no); N.oP2 = new Float64Array(no); N.oKey = [];
    for (i = 0; i < no; i++) {
      var r = B.orfs[i], o = r.o;
      if (r.p1.end !== undefined) { N.oK1[i] = 0; N.oI1[i] = r.p1.end; } else { N.oK1[i] = 1; N.oI1[i] = r.p1.vol; }
      if (r.p2.end !== undefined) { N.oK2[i] = 0; N.oI2[i] = r.p2.end; } else { N.oK2[i] = 1; N.oI2[i] = r.p2.vol; }
      N.oCda[i] = o.cda; N.oFull[i] = o.full || 0; N.oNzType[i] = o.noise | 0; N.oNzN[i] = o.n || 0; N.oKey.push(o.key || '');
      var a = ES.onePoleA(o.fc || K.nzFc, fs);
      N.oNzA[i] = a; N.oNzNorm[i] = ES.noiseNorm2(a);   // unit variance after the 2nd-order low-pass
    }
    // open ends
    var nop = B.opens.length;
    N.nop = nop; N.oeM = new Float64Array(nop); N.oeRho = new Float64Array(nop).fill(1); N.oeDc = new Float64Array(nop); N.oeEnd = new Int32Array(nop); N.oeR = new Float64Array(nop); N.oeA = new Float64Array(nop); N.oeLp = new Float64Array(nop);
    N.oePrev = new Float64Array(nop); N.oeInit = 0; N.oeS = new Float64Array(nop); N.oeFlow = new Float64Array(nop); N.oeStem = new Int32Array(nop);
    for (i = 0; i < nop; i++) { N.oeEnd[i] = B.opens[i].end; N.oeR[i] = B.opens[i].radius; N.oeStem[i] = B.opens[i].stem | 0; }
    N.nc = B.closeds.length; N.cEnd = new Int32Array(B.closeds);
    N.rnd = ES.rng((seed >>> 0) ^ 0x51F15EED);
    N.ob = new Float64Array(8);   // orifice argument buffer (no boxing in the hot loop)
    N.pb = new Float64Array(8);   // Riemann pipe-end solver scratch buffer (no boxing in the hot loop)
    N.Tair = K.T0; N.Tport = K.tPortStart;
    ES.netSetTemps(N, K.T0, K.tPortStart, true);
    return N;
  };

  // Section temperatures (§12): intake side at Tair, exhaust at T0 + (Tport - T0)*k, charge side (2, after a compressor,
  // §11) at Tcharge (Tair if omitted). Updates c, Z, delays, end filters.
  ES.netSetTemps = function (N, Tair, Tport, snap, Tcharge) {
    var R = K.R, fs = N.fs, i, j, Tc = Tcharge === undefined ? Tair : Tcharge;
    N.Tair = Tair; N.Tport = Tport; N.Tchg = Tc;
    for (i = 0; i < N.np; i++) {
      var side = N.pSide[i], T = side === 0 ? Tair : side === 2 ? Tc : K.T0 + (Tport - K.T0) * N.pK[i];
      var gam = side === 1 ? K.gExh : K.gAir, c = Math.sqrt(gam * R * T), Z = c / N.pArea[i];
      N.pT[i] = T; N.pC[i] = c; N.Zend[2 * i] = Z; N.Zend[2 * i + 1] = Z;
      var D = N.pLen[i] / c * fs, hi = N.lSize[2 * i] - 2;
      D = D < K.delayMin ? K.delayMin : D > hi ? hi : D;
      N.lDt[2 * i] = D; N.lDt[2 * i + 1] = D;
      if (snap) { N.lD[2 * i] = D; N.lD[2 * i + 1] = D; }
    }
    for (i = 0; i < N.nj; i++) {
      var s = 0;
      for (j = N.jOff[i]; j < N.jOff[i + 1]; j++) { var iz = 1 / N.Zend[N.jEnd[j]]; N.jInvZ[j] = iz; s += iz; }
      N.jSum[i] = s;
    }
    for (i = 0; i < N.nop; i++) {
      var e = N.oeEnd[i], cc = N.pC[e >> 1];
      var fo = cc / (6.283185307179586 * N.oeR[i]);   // onePoleA inlined: this runs every 64 samples
      N.oeA[i] = fo >= 0.49 * fs ? 1 : 1 - Math.exp(-6.283185307179586 * fo / fs);
    }
    for (i = 0; i < N.nv; i++) {
      var Tv = N.vSide[i] === 0 ? Tair : N.vSide[i] === 2 ? Tc : K.T0 + (Tport - K.T0) * N.vK[i];
      // volumes glide to the new temperature (netVolumes): a step would put a 750 Hz pressure buzz into the chambers
      N.vTt[i] = Tv;
      if (snap) { N.vT[i] = Tv; N.vZ[i] = N.dt * R * Tv / N.vV[i]; N.vP[i] = N.vm[i] * R * Tv / N.vV[i]; }
    }
  };

  ES.netRead = function (N) {
    // §3: mean Mach number per pipe from the last sample's end flows, |p_in - p_out| / (gamma P), smoothed 20 ms
    var np = N.np, pM = N.pM, pKf = N.pKf, pIG = N.pInvGP, aM = N.aM, pi0 = N.pin, po0 = N.pout, lG = N.lG, lG0 = N.lG0;
    for (var q = 0; q < np; q++) {
      var a0 = pi0[2 * q] - po0[2 * q], a1 = pi0[2 * q + 1] - po0[2 * q + 1];
      var mq = 0.5 * ((a0 < 0 ? -a0 : a0) + (a1 < 0 ? -a1 : a1)) * pIG[q], mm = pM[q];
      mm += aM * (mq - mm); pM[q] = mm;
      var xg = pKf[q] * mm; xg = xg > 0.5 ? 0.5 : xg;
      lG[2 * q] = lG0[2 * q] * (1 - xg); lG[2 * q + 1] = lG0[2 * q + 1] * (1 - xg);
    }
    var nl = N.nl, buf = N.buf, off = N.lOff, size = N.lSize, w = N.lW, D = N.lD, Dt = N.lDt;
    var lp = N.lLp, la = N.lA, lg = N.lG, dc = N.lDc, adc = N.adc, pin = N.pin, slew = K.delaySlew;
    for (var L = 0; L < nl; L++) {
      var d = D[L], dtg = Dt[L];
      if (d !== dtg) { var dd = dtg - d; d = dd > slew ? d + slew : dd < -slew ? d - slew : dtg; D[L] = d; }
      var sz = size[L], x = w[L] - d; if (x < 0) x += sz;
      var i0 = x | 0, fr = x - i0, i1 = i0 + 1; if (i1 >= sz) i1 = 0;
      var o = off[L], v0 = buf[o + i0], raw = v0 + fr * (buf[o + i1] - v0);
      var y = lp[L]; y += la[L] * (raw - y); lp[L] = y;
      var c = dc[L]; c += adc * (raw - c); dc[L] = c;
      // losses act on the deviation from the slow mean: mean flow and static pressure pass unattenuated (deviation, see report)
      pin[L ^ 1] = c + lg[L] * (y - c);
    }
  };

  ES.netWrite = function (N) {
    var nl = N.nl, buf = N.buf, off = N.lOff, size = N.lSize, w = N.lW, pout = N.pout;
    for (var L = 0; L < nl; L++) {
      var v = pout[L];
      if (v > -1e-20 && v < 1e-20) v = 0;   // flush denormals
      var wi = w[L]; buf[off[L] + wi] = v; wi++; w[L] = wi >= size[L] ? 0 : wi;
    }
  };

  // §4 Constant-pressure homentropic N-way junction (Benson's method):
  // Equal static pressure across all branches => common Aj = 1 + wj / (2 * Sp), Pj = P0 * Aj^(2g/(g-1)) > 0.
  // Exact mass conservation: sum(Aj^r * (win_k - wout_k) / Z0_k) + jExt = 0.
  // When jExt === 0 (every engine junction), Aj^r cancels identically -> exact closed form, zero Math.pow!
  ES.netJunctions = function (N) {
    var nj = N.nj, jOff = N.jOff, jEnd = N.jEnd, jInvZ = N.jInvZ, jSum = N.jSum, jExt = N.jExt, jP = N.jP;
    var jSide = N.jSide, jSp = N.jSp, jNeedP = N.jNeedP, pin = N.pin, pout = N.pout;
    for (var i = 0; i < nj; i++) {
      var a = jOff[i], b = jOff[i + 1], s = 0, j, Sp = jSp[i], side = jSide[i], ext = jExt[i];
      for (j = a; j < b; j++) s += pin[jEnd[j]] * jInvZ[j];
      var wj, Aj, pb = N.pb;
      if (ext === 0) {
        wj = 2 * s / jSum[i];
        Aj = 1 + wj / (2 * Sp);
        if (Aj < AS_MIN) { Aj = AS_MIN; wj = 2 * Sp * (Aj - 1); }
      } else {
        // Newton for Aj^r * (Aj - lamBar) = ext / (2 * Sp * jSum)
        var lamBar = 1 + s / (Sp * jSum[i]); if (lamBar < AS_MIN) lamBar = AS_MIN;
        pb[0] = lamBar; pb[1] = ext; pb[2] = 1 / jSum[i]; pb[3] = Sp; pb[4] = 0; pb[7] = 0;
        pipeAsForMB(pb, side);
        Aj = pb[4];
        if (Aj < AS_MIN) Aj = AS_MIN;
        wj = 2 * Sp * (Aj - 1);
      }
      if (jNeedP[i]) {
        var aj2 = Aj * Aj, ajR;
        if (side !== 1) ajR = aj2 * aj2 * Aj;
        else if (Aj >= 0.25 && Aj <= 3.5) {
          var ju = (Aj - 1) / (Aj + 1), ju2 = ju * ju;
          var jx = EXH_FRAC2 * ju * (1 + ju2 * (0.3333333333333333 + 0.2 * ju2));
          ajR = aj2 * aj2 * aj2 * (1 + jx * (1 + jx * (0.5 + jx * 0.16666666666666666)));
        } else ajR = Math.pow(Aj, EXH_R);
        jP[i] = P0 * (ajR * aj2 - 1);   // exact gauge static pressure (Pa) for MAP and collector sheet
      }
      for (j = a; j < b; j++) { var e = jEnd[j]; pout[e] = wj - pin[e]; }
    }
  };

  ES.netOrifices = function (N) {
    var no = N.no, pT = N.pT, vP = N.vP, vZ = N.vZ, vT = N.vT, vdm = N.vdm, orificeB = ES.orificeB, ob = N.ob, rnd = N.rnd;
    var oK1 = N.oK1, oI1 = N.oI1, oK2 = N.oK2, oI2 = N.oI2, oCda = N.oCda, oNzType = N.oNzType, oNzN = N.oNzN;
    var oNzA = N.oNzA, oNzS = N.oNzS, oNzS2 = N.oNzS2, oNzNorm = N.oNzNorm, oFlow = N.oFlow, nzT = K.nzThrottle;
    var pSp = N.pSp, pSide = N.pSide, pin = N.pin;
    for (var i = 0; i < no; i++) {
      var k1 = oK1[i], i1 = oI1[i], k2 = oK2[i], i2 = oI2[i];
      var T1 = k1 === 0 ? pT[i1 >> 1] : vT[i1];
      var T2 = k2 === 0 ? pT[i2 >> 1] : vT[i2];
      var cda = oCda[i], nt = oNzType[i];
      if (nt !== 0) {
        var s1 = oNzS[i]; s1 += oNzA[i] * ((rnd() - 0.5) * 2 - s1); oNzS[i] = s1;
        var s2 = oNzS2[i]; s2 += oNzA[i] * (s1 - s2); oNzS2[i] = s2;
        var hl = N.oNzH[i]; hl += N.aNzH * (s2 - hl); N.oNzH[i] = hl;
        var s = s2 - hl;   // band-limited from below: turbulence must not modulate the mean flow
        var n = oNzN[i];
        if (nt === 1) {
          var p1z, p2z;
          if (k1 === 0) { var l1 = 1 + pin[i1] / pSp[i1 >> 1]; if (l1 < AS_MIN) l1 = AS_MIN; p1z = P0 * powP(l1, pSide[i1 >> 1]); } else p1z = vP[i1];
          if (k2 === 0) { var l2 = 1 + pin[i2] / pSp[i2 >> 1]; if (l2 < AS_MIN) l2 = AS_MIN; p2z = P0 * powP(l2, pSide[i2 >> 1]); } else p2z = vP[i2];
          var hi = p1z > p2z ? p1z : p2z, lo = p1z > p2z ? p2z : p1z, x = (1 - lo / hi) / 0.47;
          x = (x - 0.5) * 2; x = x < 0 ? 0 : x > 1 ? 1 : x; n = nzT * x * x * (3 - 2 * x);
          var op = cda / N.oFull[i]; n *= op < 1 ? 1 - op : 0;   // hiss needs a closing plate: none at wide open throttle (pulse-driven ratios)
        }
        cda *= 1 + n * s * oNzNorm[i];
        if (cda < 0) cda = 0;
      }
      var m;
      if (k1 === 0 && k2 === 0) {
        ob[2] = T1; ob[5] = T2; ob[6] = cda;
        ES.orificePipePipeB(N, i1, i2); m = ob[7];
        N.oP1[i] = ob[0]; N.oP2[i] = ob[3];
      } else if (k1 === 1 && k2 === 0) {
        ob[0] = vP[i1]; ob[1] = vZ[i1]; ob[2] = T1; ob[5] = T2; ob[6] = cda;
        ES.orificeVolPipeB(N, i2); m = ob[7];
        N.oP1[i] = vP[i1] - vZ[i1] * m; N.oP2[i] = ob[3];
        vdm[i1] -= m;
      } else if (k1 === 0 && k2 === 1) {
        ob[0] = vP[i2]; ob[1] = vZ[i2]; ob[2] = T2; ob[5] = T1; ob[6] = cda;
        ES.orificeVolPipeB(N, i1); m = -ob[7];
        N.oP1[i] = ob[3]; N.oP2[i] = vP[i2] + vZ[i2] * m;
        vdm[i2] += m;
      } else {
        ob[0] = vP[i1]; ob[1] = vZ[i1]; ob[2] = T1; ob[3] = vP[i2]; ob[4] = vZ[i2]; ob[5] = T2; ob[6] = cda;
        orificeB(ob); m = ob[7];
        N.oP1[i] = vP[i1] - vZ[i1] * m; N.oP2[i] = vP[i2] + vZ[i2] * m;
        vdm[i1] -= m; vdm[i2] += m;
      }
      oFlow[i] = m;
    }
  };

  // Open end (§4): w_out = -LP1(w_in), fc = c/(2 pi r), so at low frequency As = 1 (P = P0).
  // Exact homentropic outflow: m = As^(2/(g-1)) * (w_in - w_out) / Z0; monopole radiation 2*(dm/dt)/(4 pi).
  ES.netOpenEnds = function (N) {
    var nop = N.nop, pin = N.pin, pout = N.pout, Zend = N.Zend, fs = N.fs;
    var oeEnd = N.oeEnd, oeA = N.oeA, oeLp = N.oeLp, oePrev = N.oePrev, oeS = N.oeS, oeFlow = N.oeFlow, k = 2 / (4 * Math.PI);
    var oeM = N.oeM, oeRho = N.oeRho, oeDc = N.oeDc, adc = N.adc, aM = N.aM, pIG = N.pInvGP, pInv2Sp = N.pInv2Sp, pSide = N.pSide;
    for (var i = 0; i < nop; i++) {
      var e = oeEnd[i], pi = e >> 1, p = pin[e], y = oeLp[i]; y += oeA[i] * (p - y);
      if (y > -1e-20 && y < 1e-20) y = 0;
      oeLp[i] = y;
      // §4: a flowing end reflects less, w_out = -rho_M*LP1(w_in), rho_M = (1-M)/(1+M), M smoothed 20 ms, <= 0.5;
      // rho_M acts on the deviation from the slow mean, like pipe losses: the end stays at P0 on average (no back-pressure)
      var dc = oeDc[i]; dc += adc * (y - dc); oeDc[i] = dc;
      var rho = oeRho[i], po = -(dc + rho * (y - dc));
      pout[e] = po;
      // dm/dt from the change of As^r * (w_in - w_out) at the current Z: Z steps every 64 samples (§12) must not radiate clicks
      var As = 1 + (p + po) * pInv2Sp[pi]; if (As < AS_MIN) As = AS_MIN;
      var py = p - po, q = powR(As, pSide[pi]) * py, Z = Zend[e];
      var me = (py < 0 ? -py : py) * pIG[pi], mo = oeM[i]; mo += aM * (me - mo); if (mo > K.oeMmax) mo = K.oeMmax; oeM[i] = mo;
      oeRho[i] = (1 - mo) / (1 + mo);
      oeS[i] = N.oeInit ? k * (q - oePrev[i]) / Z * fs : 0; oePrev[i] = q; oeFlow[i] = q / Z;
    }
    N.oeInit = 1;
    var nc = N.nc, cEnd = N.cEnd;
    for (var j = 0; j < nc; j++) pout[cEnd[j]] = pin[cEnd[j]];
  };

  ES.netVolumes = function (N) {
    var nv = N.nv, vm = N.vm, vdm = N.vdm, vP = N.vP, vT = N.vT, vTt = N.vTt, vZ = N.vZ, vV = N.vV, dt = N.dt, R = K.R;
    for (var i = 0; i < nv; i++) {
      var m = vm[i] + vdm[i] * dt; if (m < 1e-9) m = 1e-9;
      var T = vT[i] + 0.015625 * (vTt[i] - vT[i]); vT[i] = T;   // 1/64 per sample
      vm[i] = m; vdm[i] = 0; vP[i] = m * R * T / vV[i]; vZ[i] = dt * R * T / vV[i];
    }
  };
}
if (typeof module !== 'undefined') module.exports = esNet;
