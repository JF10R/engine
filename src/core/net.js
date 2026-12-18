// §3-§5 Acoustic network: bidirectional pipe waveguides, lossless junctions, orifices, open/closed ends, isothermal volumes.
// Built once (allocates), then stepped with fixed loops over typed arrays (no allocation).
// Pipe p has ends 2p (A) and 2p+1 (B). Line L is written at end L and read at end L^1.
// Per sample: netRead -> nodes write pout -> netVolumes -> netWrite.
function esNet(ES) {
  var K = ES.K;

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
    N.pLen = new Float64Array(np); N.pArea = new Float64Array(np); N.pVol = new Float64Array(np); N.pSide = new Int32Array(np); N.pK = new Float64Array(np);
    N.pT = new Float64Array(np); N.pTeq = new Float64Array(np); N.pShare = new Float64Array(np); N.pC = new Float64Array(np); N.pKey = [];
    var totalUp = 0;
    for (i = 0; i < np; i++) totalUp += B.pipes[i].up ? B.pipes[i].up.length : 0;
    N.pUpOff = new Int32Array(np + 1); N.pUp = new Int32Array(totalUp);
    N.lOff = new Int32Array(nl); N.lSize = new Int32Array(nl); N.lW = new Int32Array(nl);
    N.lD = new Float64Array(nl); N.lDt = new Float64Array(nl); N.lLp = new Float64Array(nl); N.lA = new Float64Array(nl);
    N.lG = new Float64Array(nl); N.lG0 = new Float64Array(nl); N.lDc = new Float64Array(nl);
    N.pM = new Float64Array(np); N.pKf = new Float64Array(np); N.pInvGP = new Float64Array(np); N.aM = 1 / (K.flowMTau * fs);
    N.pin = new Float64Array(nl); N.pout = new Float64Array(nl); N.Zend = new Float64Array(nl);
    var total = 0, upk = 0;
    for (i = 0; i < np; i++) {
      var p = B.pipes[i], len = p.len;
      N.pLen[i] = len; N.pArea[i] = Math.PI * p.dia * p.dia / 4; N.pVol[i] = len * N.pArea[i]; N.pSide[i] = p.side | 0; N.pK[i] = p.k || 0; N.pShare[i] = p.share || 0; N.pKey.push(p.key || '');
      N.pUpOff[i] = upk;
      if (p.up) for (j = 0; j < p.up.length; j++) N.pUp[upk++] = p.up[j];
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
      N.pInvGP[i] = 1 / ((N.pSide[i] !== 1 ? K.gAir : K.gExh) * K.P0);   // side 2: intake air after the compressor
    }
    N.pUpOff[np] = upk;
    N.buf = new Float64Array(total);
    N.adc = ES.onePoleA(K.pipeDcHz, fs);
    // junctions
    var nj = B.juncs.length, ne = 0;
    for (i = 0; i < nj; i++) ne += B.juncs[i].ends.length;
    N.nj = nj; N.jOff = new Int32Array(nj + 1); N.jEnd = new Int32Array(ne); N.jInvZ = new Float64Array(ne);
    N.jSum = new Float64Array(nj); N.jExt = new Float64Array(nj); N.jP = new Float64Array(nj);
    for (i = 0, k = 0; i < nj; i++) {
      N.jOff[i] = k;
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
    N.oNzS = new Float64Array(no); N.oNzS2 = new Float64Array(no); N.oFull = new Float64Array(no); N.oNzH = new Float64Array(no); N.aNzH = ES.onePoleA(K.nzHp, fs); N.oNzNorm = new Float64Array(no); N.oFlow = new Float64Array(no); N.oKey = [];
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
    N.nop = nop; N.oeM = new Float64Array(nop); N.oeRho = new Float64Array(nop).fill(1); N.oeDc = new Float64Array(nop); N.oeEnd = new Int32Array(nop); N.oeR = new Float64Array(nop); N.oeA = new Float64Array(nop); N.oeTk = new Float64Array(nop).fill(1); N.oeLp = new Float64Array(nop);
    N.oePrev = new Float64Array(nop); N.oeInit = 0; N.oeS = new Float64Array(nop); N.oeFlow = new Float64Array(nop); N.oeStem = new Int32Array(nop);
    for (i = 0; i < nop; i++) { N.oeEnd[i] = B.opens[i].end; N.oeR[i] = B.opens[i].radius; N.oeStem[i] = B.opens[i].stem | 0; }
    N.nc = B.closeds.length; N.cEnd = new Int32Array(B.closeds);
    N.rnd = ES.rng((seed >>> 0) ^ 0x51F15EED);
    N.ob = new Float64Array(8);   // orifice argument buffer (no boxing in the hot loop)
    N.Tair = K.T0; N.Tport = K.tPortStart;
    ES.netSetTemps(N, K.T0, K.tPortStart, true);
    return N;
  };

  // Section temperatures (§12): intake side at Tair, exhaust advected section-by-section with transport delay
  // tau_sec = V_sec / Q_sec (when dtStep > 0) toward upstream gas temp, scaled by pK; charge side (2, after a compressor,
  // §11) at Tcharge (Tair if omitted). Updates c, Z, delays, end filters, and tip radiation factor oeTk = T_pipe / tRadRef.
  ES.netSetTemps = function (N, Tair, Tport, snap, Tcharge, mExh, dtStep) {
    var R = K.R, P0 = K.P0, fs = N.fs, i, j, Tc = Tcharge === undefined ? Tair : Tcharge;
    N.Tair = Tair; N.Tport = Tport; N.Tchg = Tc;
    var pUpOff = N.pUpOff, pUp = N.pUp, pTeq = N.pTeq, pVol = N.pVol, pShare = N.pShare;
    var advect = !snap && dtStep > 0, keep = !snap && dtStep === 0;
    for (i = 0; i < N.np; i++) {
      var side = N.pSide[i], T;
      if (side === 0) T = Tair;
      else if (side === 2) T = Tc;
      else {
        var teq;
        if (advect) {
          var ua = pUpOff[i], ub = pUpOff[i + 1], tUp;
          if (ub > ua) {
            tUp = 0;
            for (j = ua; j < ub; j++) tUp += pTeq[pUp[j]];
            tUp /= (ub - ua);
          } else tUp = Tport;
          var sh = pShare[i] > 0 ? pShare[i] : 1;
          var qi = mExh > 0 ? mExh * sh * R * N.pT[i] / P0 : 0;
          var tau = qi > 1e-9 ? pVol[i] / qi : 30;
          if (tau > 30) tau = 30;
          var al = dtStep / (tau + dtStep);
          teq = pTeq[i] + al * (tUp - pTeq[i]);
          pTeq[i] = teq;
        } else if (keep) {
          teq = pTeq[i];
        } else {
          teq = Tport;
          pTeq[i] = teq;
        }
        T = K.T0 + (teq - K.T0) * N.pK[i];
      }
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
      // §4 radiation law: monopole radiates rho0 * dQ/dt = (T_pipe / tRadRef) * dm/dt (exhaust tips only; intake stays at 1)
      N.oeTk[i] = N.oeStem[i] > 0 ? N.pT[e >> 1] / K.tRadRef : 1;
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

  ES.netJunctions = function (N) {
    var nj = N.nj, jOff = N.jOff, jEnd = N.jEnd, jInvZ = N.jInvZ, jSum = N.jSum, jExt = N.jExt, jP = N.jP, pin = N.pin, pout = N.pout;
    for (var i = 0; i < nj; i++) {
      var a = jOff[i], b = jOff[i + 1], s = 0, j;
      for (j = a; j < b; j++) s += pin[jEnd[j]] * jInvZ[j];
      var pj = (2 * s + jExt[i]) / jSum[i];
      jP[i] = pj;
      for (j = a; j < b; j++) { var e = jEnd[j]; pout[e] = pj - pin[e]; }
    }
  };

  ES.netOrifices = function (N) {
    var no = N.no, P0 = K.P0, pin = N.pin, pout = N.pout, Zend = N.Zend, pT = N.pT;
    var vP = N.vP, vZ = N.vZ, vT = N.vT, vdm = N.vdm, orificeB = ES.orificeB, ob = N.ob, rnd = N.rnd;
    var oK1 = N.oK1, oI1 = N.oI1, oK2 = N.oK2, oI2 = N.oI2, oCda = N.oCda, oNzType = N.oNzType, oNzN = N.oNzN;
    var oNzA = N.oNzA, oNzS = N.oNzS, oNzS2 = N.oNzS2, oNzNorm = N.oNzNorm, oFlow = N.oFlow, nzT = K.nzThrottle;
    for (var i = 0; i < no; i++) {
      var i1 = oI1[i], i2 = oI2[i], a1, Z1, T1, a2, Z2, T2;
      if (oK1[i] === 0) { a1 = P0 + 2 * pin[i1]; Z1 = Zend[i1]; T1 = pT[i1 >> 1]; if (a1 < 100) a1 = 100; }
      else { a1 = vP[i1]; Z1 = vZ[i1]; T1 = vT[i1]; }
      if (oK2[i] === 0) { a2 = P0 + 2 * pin[i2]; Z2 = Zend[i2]; T2 = pT[i2 >> 1]; if (a2 < 100) a2 = 100; }
      else { a2 = vP[i2]; Z2 = vZ[i2]; T2 = vT[i2]; }
      var cda = oCda[i], nt = oNzType[i];
      if (nt !== 0) {
        var s1 = oNzS[i]; s1 += oNzA[i] * ((rnd() - 0.5) * 2 - s1); oNzS[i] = s1;
        var s2 = oNzS2[i]; s2 += oNzA[i] * (s1 - s2); oNzS2[i] = s2;
        var hl = N.oNzH[i]; hl += N.aNzH * (s2 - hl); N.oNzH[i] = hl;
        var s = s2 - hl;   // band-limited from below: turbulence must not modulate the mean flow
        var n = oNzN[i];
        if (nt === 1) {
          var hi = a1 > a2 ? a1 : a2, lo = a1 > a2 ? a2 : a1, x = (1 - lo / hi) / 0.47;
          x = (x - 0.5) * 2; x = x < 0 ? 0 : x > 1 ? 1 : x; n = nzT * x * x * (3 - 2 * x);
          var op = cda / N.oFull[i]; n *= op < 1 ? 1 - op : 0;   // hiss needs a closing plate: none at wide open throttle (pulse-driven ratios)
        }
        cda *= 1 + n * s * oNzNorm[i];
        if (cda < 0) cda = 0;
      }
      ob[0] = a1; ob[1] = Z1; ob[2] = T1; ob[3] = a2; ob[4] = Z2; ob[5] = T2; ob[6] = cda; orificeB(ob);
      var m = ob[7];
      oFlow[i] = m;
      if (oK1[i] === 0) pout[i1] = pin[i1] - Z1 * m; else vdm[i1] -= m;
      if (oK2[i] === 0) pout[i2] = pin[i2] + Z2 * m; else vdm[i2] += m;
    }
  };

  // Open end (§4): p_out = -LP1(p_in), fc = c/(2 pi r). oeS = radiated monopole pressure at 1 m: 2*(dm/dt)/(4 pi).
  ES.netOpenEnds = function (N) {
    var nop = N.nop, pin = N.pin, pout = N.pout, Zend = N.Zend, fs = N.fs;
    var oeEnd = N.oeEnd, oeA = N.oeA, oeTk = N.oeTk, oeLp = N.oeLp, oePrev = N.oePrev, oeS = N.oeS, oeFlow = N.oeFlow, k = 2 / (4 * Math.PI);
    var oeM = N.oeM, oeRho = N.oeRho, oeDc = N.oeDc, adc = N.adc, aM = N.aM, pIG = N.pInvGP;
    for (var i = 0; i < nop; i++) {
      var e = oeEnd[i], p = pin[e], y = oeLp[i]; y += oeA[i] * (p - y);
      if (y > -1e-20 && y < 1e-20) y = 0;
      oeLp[i] = y;
      // §4: a flowing end reflects less, p_out = -rho_M*LP1(p_in), rho_M = (1-M)/(1+M), M smoothed 20 ms, <= 0.5;
      // rho_M acts on the deviation from the slow mean, like pipe losses: the end stays at P0 on average (no back-pressure)
      var dc = oeDc[i]; dc += adc * (y - dc); oeDc[i] = dc;
      var rho = oeRho[i], po = -(dc + rho * (y - dc));
      pout[e] = po;
      // dm/dt from the change of (p_in - p_out) at the current Z: Z steps every 64 samples (§12) must not radiate clicks
      var py = p - po, Z = Zend[e];
      var me = (py < 0 ? -py : py) * pIG[e >> 1], mo = oeM[i]; mo += aM * (me - mo); if (mo > K.oeMmax) mo = K.oeMmax; oeM[i] = mo;
      oeRho[i] = (1 - mo) / (1 + mo);
      oeS[i] = N.oeInit ? k * oeTk[i] * (py - oePrev[i]) / Z * fs : 0; oePrev[i] = py; oeFlow[i] = py / Z;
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
