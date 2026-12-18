// §13 Radiation stems -> microphone -> room -> level. Stems arrive in pascals at 1 m from the engine chunk.
function esMix(ES) {
  var K = ES.K, CH = ES.CHUNK, MAXTIP = 8;
  // mic: [exhaust gain, lp Hz, intake gain, lp, mech gain, lp, sheet gain, lp, engine-bay delay ms, exhaust delay ms] ; lp 0 = none
  // delays: path difference between the engine bay and the tailpipe (~3.5 m) so intake and exhaust do not cancel at one point
  var MIC = { rear: [1, 0, 0.15, 800, 0.10, 1500, 0, 0, 10, 0], front: [0.12, 600, 0.55, 0, 0.3, 2000, 0.25, 0, 0, 10],
    cabin: [0.30, 250, 0.35, 700, 0.20, 900, 0, 0, 0, 3], chase: [0.8, 0, 0.4, 0, 0.2, 0, 0.1, 0, 8, 0] };
  ES.MIC = MIC;   // test hook: a test may add a microphone that hears one stem alone
  var ROOMS = { open: 0, garage: 1, tunnel: 2 };
  var FDN_MS = [32.5, 39.1, 46.9, 55.6];

  ES.mixCreate = function (fs, seed, S) {
    var M = { fs: fs };
    M.tipLp = new Float64Array(MAXTIP); M.panL = new Float64Array(MAXTIP); M.panR = new Float64Array(MAXTIP);
    M.mic = new Float64Array(10); var dn = 1; while (dn < 0.012 * fs + 2) dn <<= 1;
    M.dN = dn; M.dC = new Float64Array(dn); M.dEL = new Float64Array(dn); M.dER = new Float64Array(dn); M.dW = 0; M.dCd = 0; M.dEd = 0; M.micA = new Float64Array(4); M.lp = new Float64Array(3);
    M.mq = new Float64Array(15); M.ms = new Float64Array(12);         // 3 mech resonators: coefs, states
    M.hq = new Float64Array(5); M.hs = new Float64Array(4);           // sheet high-pass
    var hn = 1; while (hn < 0.09 * fs) hn <<= 1;
    M.hN = hn; M.hL = new Float64Array(hn); M.hR = new Float64Array(hn); M.hW = 0;
    M.gLp = new Float64Array(2); M.gA = ES.onePoleA(3500, fs); M.gDl = Math.round(0.0012 * fs); M.gDr = Math.round(0.0016 * fs);
    M.tapD = new Int32Array(8); M.tapG = new Float64Array(8); M.nTap = 0;
    M.fLen = new Int32Array(4); M.fOff = new Int32Array(4); M.fW = new Int32Array(4); M.fG = new Float64Array(4); M.fLp = new Float64Array(4);
    var tot = 0;
    for (var i = 0; i < 4; i++) { var L = Math.round(FDN_MS[i] * fs / 1000); M.fLen[i] = L; M.fOff[i] = tot; tot += L; }
    M.fBuf = new Float64Array(tot); M.fA = 1; M.fWet = 0; M.room = 0;
    M.hpA = 1 / (1 + 6.283185307179586 * K.outHp / fs); M.hpX = new Float64Array(2); M.hpY = new Float64Array(2);
    M.fade = 0; M.env2 = 0; M.gain = 0; M.msEx = 0; M.msIn = 0; M.msMech = 0; M.aRms = 1 / (K.rmsTau * fs);
    M.ePh = 0; M.ePh2 = 0; M.eAmp = 0;
    M.calOn = false; M.calSum = 0; M.calN = 0;
    M.ms2 = 0; M.aMs2 = 1 / (0.03 * fs); M.aAtt = 1 / (K.envAtt * fs); M.aRel = 1 / (K.envRel * fs); M.aGain = 1 / (K.gainSmooth * fs);
    M.refGain = 0.009; M.refLevel = 20; M.direct = false; M.dyn = 0.3; M.volume = 1;
    ES.mixRetarget(M, S, null);
    M.env2 = M.ms2 = 0.01 * M.refLevel * M.refLevel;   // start-up guess (-20 dB re the reference) so the first gain is not +50 dB
    return M;
  };

  ES.mixRetarget = function (M, S, ctl) {
    var cfg = S.cfg, fs = M.fs, nt = Math.min(S.nTips, MAXTIP);
    for (var k = 0; k < MAXTIP; k++) {
      var pan = nt <= 1 ? 0 : (k % 2 === 0 ? -0.5 : 0.5);   // two tips: left and right, constant power
      M.panL[k] = Math.cos(Math.PI / 4 * (1 + pan)); M.panR[k] = Math.sin(Math.PI / 4 * (1 + pan));
    }
    var sc = 0.086 / cfg.bore;
    for (var r = 0; r < 3; r++) ES.biquad('bp', K.mechF[r] * sc, K.mechQ[r], fs, M.mq, 5 * r);
    ES.biquad('hp', K.sheetFc, 0.707, fs, M.hq, 0);
    // uncalibrated cfg: assume a 20 Pa straight-pipe reference (about 120 dB SPL at 1 m)
    M.refLevel = cfg.refLevel > 0 ? cfg.refLevel : 20;
    M.refGain = cfg.refGain > 0 ? cfg.refGain : 0.18 / M.refLevel;
    M.direct = cfg.injection !== 'port';
    if (ctl) ES.mixControls(M, S, ctl);
  };

  ES.mixControls = function (M, S, ctl) {
    var fs = M.fs, m = MIC[ctl.mic] || MIC.rear, i;
    for (i = 0; i < 10; i++) M.mic[i] = m[i];
    M.dCd = Math.round(m[8] * fs / 1000); M.dEd = Math.round(m[9] * fs / 1000);
    for (i = 0; i < 4; i++) M.micA[i] = m[2 * i + 1] > 0 ? ES.onePoleA(m[2 * i + 1], fs) : 1;
    var room = ROOMS[ctl.room] !== undefined ? ROOMS[ctl.room] : 0;
    M.room = room;
    var taps, gains, rt, wet, damp;
    if (room === 1) { taps = [8, 13, 19, 26, 34, 45]; gains = [0.45, 0.4, 0.35, 0.3, 0.25, 0.2]; rt = 0.6; wet = 0.35; damp = 6000; }
    else if (room === 2) { taps = [15, 28, 42]; gains = [0.5, 0.4, 0.3]; rt = 1.8; wet = 0.5; damp = 3500; }
    else { taps = []; gains = []; rt = 0; wet = 0; damp = 0; }
    M.nTap = taps.length;
    for (i = 0; i < taps.length; i++) { M.tapD[i] = Math.round(taps[i] * fs / 1000); M.tapG[i] = gains[i]; }
    for (i = 0; i < 4; i++) M.fG[i] = rt > 0 ? Math.pow(10, -3 * M.fLen[i] / (fs * rt)) : 0;
    M.fA = damp > 0 ? ES.onePoleA(damp, fs) : 1; M.fWet = wet;
    var dyn = typeof ctl.dynamics === 'number' && isFinite(ctl.dynamics) ? Math.max(0, Math.min(0.7, ctl.dynamics)) : 0.3;
    M.dyn = dyn;
    M.volume = typeof ctl.volume === 'number' && isFinite(ctl.volume) ? Math.max(0, Math.min(1, ctl.volume)) : 1;
  };

  ES.mixChunk = function (M, S, C, outL, outR, off, len, fadeMode, ctl) {
    var nt = Math.min(S.nTips, MAXTIP), stTip = S.stTip, stIn = S.stIn, stMech = S.stMech, stSheet = S.stSheet, stClick = S.stClick;
    var mic = M.mic, micA = M.micA, lp = M.lp, tipLp = M.tipLp, panL = M.panL, panR = M.panR;
    var mq = M.mq, ms = M.ms, hq = M.hq, hs = M.hs, hL = M.hL, hR = M.hR, hN1 = M.hN - 1;
    var fBuf = M.fBuf, fLen = M.fLen, fOff = M.fOff, fW = M.fW, fG = M.fG, fLp = M.fLp, fA = M.fA, fWet = M.fWet;
    var tapD = M.tapD, tapG = M.tapG, nTap = M.nTap, room = M.room;
    var fadeOutStep = 1 / (K.fadeOut * M.fs), fadeInStep = 1 / (K.fadeIn * M.fs), aR = M.aRms;
    var rpm = S.omega * 30 / Math.PI, clickAmp = K.clickGain * (0.35 + 0.65 * rpm / 6000) * (M.direct ? 1 + K.injGain / K.clickGain : 1);
    // level law (§13 v2): gain from the mid-channel envelope, target once per chunk, smoothed per sample
    var envMin = M.refLevel * 0.0031622776601683794, env = Math.sqrt(M.env2);
    var envC = env > envMin ? env : envMin, gT = M.refGain * Math.pow(M.refLevel / envC, M.dyn);
    if (gT > 0.25 / envC) gT = 0.25 / envC;   // §13 ceiling: at most -12 dBFS rms, louder sources are held there
    gT *= M.volume;
    var gain = M.gain, aG = M.aGain, aAtt = M.aAtt, aRel = M.aRel, e2 = M.env2, hpA = M.hpA;
    // swap (§13 reconfigure): envelope frozen while fading out; during the muted settle (mode 3) it tracks the new
    // network fast and the gain snaps to it, so the fade-in starts at the new level instead of overshooting
    var settleMode = fadeMode === 3, aFast = 1 / (0.01 * M.fs);
    if (settleMode) fadeMode = 1;
    var envOn = fadeMode !== 1 || settleMode;
    // subtle electric motor / inverter whine when hybrid electric drive is delivering torque (zero-cost no-op for non-hybrids)
    var eTarget = (S.eLoad > 1e-4 && S.eSpeed > 0.5) ? 0.22 * S.eLoad * (S.eSpeed < 4 ? (S.eSpeed - 0.5) / 3.5 : 1) : 0;
    var eOn = eTarget > 0 || M.eAmp > 1e-6, eInc = 6.283185307179586 * (180 + 3.5 * (S.eSpeed || 0)) / M.fs;
    for (var s = 0; s < len; s++) {
      var exL = 0, exR = 0, exSum = 0;
      for (var k = 0; k < nt; k++) {
        var x = stTip[k * CH + s], y = tipLp[k]; y += micA[0] * (x - y); tipLp[k] = y;
        exL += y * panL[k]; exR += y * panR[k]; exSum += x;
      }
      var xin = stIn[s], yi = lp[0]; yi += micA[1] * (xin - yi); lp[0] = yi;
      // mechanical: sum of dP/dt and valve clicks through three block resonators
      var raw = stMech[s] * K.mechGain + stClick[s] * clickAmp, ym = 0;
      for (var r = 0; r < 3; r++) {
        var o = 5 * r, so = 4 * r;
        var yy = mq[o] * raw + mq[o + 1] * ms[so] + mq[o + 2] * ms[so + 1] - mq[o + 3] * ms[so + 2] - mq[o + 4] * ms[so + 3];
        if (yy > -1e-25 && yy < 1e-25) yy = 0;
        ms[so + 1] = ms[so]; ms[so] = raw; ms[so + 3] = ms[so + 2]; ms[so + 2] = yy; ym += yy;
      }
      var yml = lp[1]; yml += micA[2] * (ym - yml); lp[1] = yml;
      var xs = stSheet[s], ysh = hq[0] * xs + hq[1] * hs[0] + hq[2] * hs[1] - hq[3] * hs[2] - hq[4] * hs[3];
      if (ysh > -1e-25 && ysh < 1e-25) ysh = 0;
      hs[1] = hs[0]; hs[0] = xs; hs[3] = hs[2]; hs[2] = ysh;
      var ysl = lp[2]; ysl += micA[3] * (ysh * K.sheetGain - ysl); lp[2] = ysl;
      M.msEx += aR * (exSum * exSum - M.msEx); M.msIn += aR * (xin * xin - M.msIn); M.msMech += aR * (ym * ym - M.msMech);
      var center = 0.7071067811865476 * (mic[2] * yi + mic[4] * yml + mic[6] * ysl);
      if (eOn) {
        M.eAmp += 0.001 * (eTarget - M.eAmp);
        M.ePh += eInc; if (M.ePh > 6.283185307179586) M.ePh -= 6.283185307179586;
        M.ePh2 += 2.0 * eInc; if (M.ePh2 > 6.283185307179586) M.ePh2 -= 6.283185307179586;
        center += M.eAmp * (Math.sin(M.ePh) + 0.35 * Math.sin(M.ePh2));
      }
      var dW = M.dW, dN1 = M.dN - 1;
      M.dC[dW] = center; M.dEL[dW] = exL; M.dER[dW] = exR; M.dW = (dW + 1) & dN1;
      center = M.dC[(dW - M.dCd) & dN1]; var exLd = M.dEL[(dW - M.dEd) & dN1], exRd = M.dER[(dW - M.dEd) & dN1];
      var L = mic[0] * exLd + center, R = mic[0] * exRd + center;
      // envelope and calibration on the dry mid channel in Pa, before any gain (fade included)
      var cm = 0.5 * (L + R), c2 = cm * cm;
      // env: mean square over ~30 ms first, then attack/release, so a pulsed signal reads as its RMS, not its peaks
      if (envOn) { var q2 = M.ms2; q2 += (settleMode ? aFast : M.aMs2) * (c2 - q2); M.ms2 = q2; e2 += (settleMode ? aFast : q2 > e2 ? aAtt : aRel) * (q2 - e2); }
      if (M.calOn) { M.calSum += c2; M.calN++; }
      // fade for reconfigure (out 30 ms, in 60 ms) and start-up
      if (fadeMode === 1) { M.fade -= fadeOutStep; if (M.fade < 0) M.fade = 0; }
      else if (M.fade < 1) { M.fade += fadeInStep; if (M.fade > 1) M.fade = 1; }
      L *= M.fade; R *= M.fade;
      // room
      var w = M.hW; hL[w] = L; hR[w] = R;
      if (room === 0) {
        var gl = M.gLp[0]; gl += M.gA * (hL[(w - M.gDl) & hN1] - gl); M.gLp[0] = gl;
        var gr = M.gLp[1]; gr += M.gA * (hR[(w - M.gDr) & hN1] - gr); M.gLp[1] = gr;
        L += 0.4467 * gl; R += 0.4467 * gr;
      } else {
        for (var t = 0; t < nTap; t++) {
          var v = 0.5 * (hL[(w - tapD[t]) & hN1] + hR[(w - tapD[t]) & hN1]) * tapG[t];
          if ((t & 1) === 0) L += v; else R += v;
        }
      }
      M.hW = (w + 1) & hN1;
      if (room !== 0 || fG[0] > 0) {
        var d0 = fBuf[fOff[0] + fW[0]], d1 = fBuf[fOff[1] + fW[1]], d2 = fBuf[fOff[2] + fW[2]], d3 = fBuf[fOff[3] + fW[3]];
        var inp = room !== 0 ? 0.25 * (L + R) : 0;
        var h0 = 0.5 * (d0 + d1 + d2 + d3), h1 = 0.5 * (d0 - d1 + d2 - d3), h2 = 0.5 * (d0 + d1 - d2 - d3), h3 = 0.5 * (d0 - d1 - d2 + d3);
        var z;
        z = fLp[0]; z += fA * (h0 * fG[0] - z); if (z > -1e-25 && z < 1e-25) z = 0; fLp[0] = z; fBuf[fOff[0] + fW[0]] = z + inp;
        z = fLp[1]; z += fA * (h1 * fG[1] - z); if (z > -1e-25 && z < 1e-25) z = 0; fLp[1] = z; fBuf[fOff[1] + fW[1]] = z + inp;
        z = fLp[2]; z += fA * (h2 * fG[2] - z); if (z > -1e-25 && z < 1e-25) z = 0; fLp[2] = z; fBuf[fOff[2] + fW[2]] = z + inp;
        z = fLp[3]; z += fA * (h3 * fG[3] - z); if (z > -1e-25 && z < 1e-25) z = 0; fLp[3] = z; fBuf[fOff[3] + fW[3]] = z + inp;
        for (var f = 0; f < 4; f++) { var fw = fW[f] + 1; fW[f] = fw >= fLen[f] ? 0 : fw; }
        L += fWet * (d0 + d2); R += fWet * (d1 + d3);
      }
      // level, 12 Hz high-pass, safety limiter (transparent below 0.8)
      gain += settleMode ? gT - gain : aG * (gT - gain);
      L *= gain; R *= gain;
      var yl = hpA * (M.hpY[0] + L - M.hpX[0]); M.hpX[0] = L; M.hpY[0] = yl;
      var yr = hpA * (M.hpY[1] + R - M.hpX[1]); M.hpX[1] = R; M.hpY[1] = yr;
      var al = yl < 0 ? -yl : yl, ar = yr < 0 ? -yr : yr;
      outL[off + s] = al <= 0.8 ? yl : (yl < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((al - 0.8) * 5));
      outR[off + s] = ar <= 0.8 ? yr : (yr < 0 ? -1 : 1) * (0.8 + 0.2 * Math.tanh((ar - 0.8) * 5));
    }
    M.gain = gain; M.env2 = e2 < 1e-30 ? 0 : e2;
  };
}
if (typeof module !== 'undefined') module.exports = esMix;
