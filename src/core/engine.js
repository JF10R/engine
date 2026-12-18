// Compiles a config into the simulation state: acoustic network (intake §9, exhaust chain §10) plus cylinder arrays (§6).
// Allocates; called by createSim and reconfigure only.
function esEngine(ES) {
  var K = ES.K;
  var CH = 64;   // samples per engine chunk (stem buffers)
  ES.CHUNK = CH;

  function keyOf(prefix, o) { return prefix + ':' + (o.len || 0).toFixed(4) + ':' + (o.dia || 0).toFixed(4); }

  // §9 spec.throttles 'individual': the stock and open intakes keep one throttle per runner, no plenum; a Roots or
  // twin-screw needs one throttle in front of it, so that case keeps the plenum
  function indivThr(cfg) {
    var I = cfg.intake, u = cfg.boosted ? cfg.induction : [];
    if (I.throttles !== 'individual' || I.variant === 'itb') return false;
    for (var k = 0; k < u.length; k++) if (!(u[k].type === 'turbo' || u[k].kind === 'centrifugal')) return false;
    return true;
  }

  function buildIntake(B, cfg, S, initP) {
    var I = cfg.intake, n = cfg.n, i;
    var thr = [], runEnds = [], thrFull = [], ref = 0;   // ref: summed throttle area at the throttle-body law (idle bounds)
    var area = function (d) { return Math.PI * d * d / 4; };
    S.plenum = -1; S.plenJ = new Int32Array(0); S.plenLines = [];
    // §11: a compressor (turbo, centrifugal) feeds a charge volume before the throttle; Roots and twin-screw sit after the
    // throttle, before the plenum. Everything after the compressor is side 2 (charge temperature).
    var units = cfg.boosted ? cfg.induction : [], comp = false, pump = false, bov = 'recirc', IK = ES.IK;
    for (i = 0; i < units.length; i++) {
      if (units[i].type === 'turbo' || units[i].kind === 'centrifugal') { comp = true; bov = units[i].bov || 'recirc'; } else pump = true;
    }
    var side = comp || pump ? 2 : 0;
    S.compIn = -1; S.chargeVol = -1; S.bovOrf = -1; S.bovKind = 0; S.bovA = 0; S.blIn = -1; S.blOut = -1; S.bpA = 0;
    function compressor(up) {
      B.external(up, 'compressor inlet'); S.compIn = up;
      var V = IK.chargeVol * cfg.vdTotal, cv = B.volume({ V: V, side: 2, key: 'in:charge:' + V.toFixed(7), P: S.initCharge });
      S.chargeVol = cv; S.bovKind = bov === 'atmo' ? 2 : bov === 'none' ? 0 : 1;
      S.bovA = IK.bovArea * K.curtainMax * area(I.thDia);
      if (S.bovKind === 2) {
        // atmospheric blow-off valve: vent pipe with its own radiating end (intake stem), turbulent orifice
        var bd = Math.sqrt(4 * S.bovA / Math.PI), bo = { len: IK.bovLen, dia: bd };
        var bp = B.pipe({ len: bo.len, dia: bo.dia, side: 0, key: keyOf('in:bov', bo) });
        S.bovOrf = B.orifice({ vol: cv }, { end: B.A(bp) }, { cda: 0, noise: 2, n: IK.bovNoise, fc: K.nzFc, key: 'in:bovv' });
        B.openEnd({ end: B.B(bp), radius: bd / 2, stem: 0 });
      }
      return cv;
    }
    if (I.variant === 'itb' && comp) {
      // ITB behind a compressor: the throttles draw from the charge volume (no horns)
      var ip = B.pipe({ len: I.openPipe.len, dia: I.openPipe.dia, side: 0, key: keyOf('in:open', I.openPipe) });
      B.openEnd({ end: B.A(ip), radius: I.openPipe.dia / 2, stem: 0 });
      var icv = compressor(B.B(ip)), rl = { len: I.itb.hornLen + I.itb.runnerLen, dia: I.itb.dia };
      for (i = 0; i < n; i++) {
        var br = B.pipe({ len: rl.len, dia: rl.dia, side: 2, key: keyOf('in:itbrunc' + i, rl) });
        thr.push(B.orifice({ vol: icv }, { end: B.A(br) }, { cda: 0.01 * area(I.itb.dia), full: K.curtainMax * area(I.itb.dia), noise: 1, fc: K.nzThrottleFc, key: 'in:thr' + i }));
        thrFull.push(K.curtainMax * area(I.itb.dia)); ref += K.curtainMax * area(I.itb.dia);
        runEnds.push(B.B(br)); B.external(B.B(br), 'intake valve');
      }
    } else if (I.variant === 'itb' && !pump) {
      // §9 open trumpets: the throttle sits between two pipes of the runner section, full-open CdA = thrRunFull x A
      for (i = 0; i < n; i++) {
        var hn = B.pipe({ len: I.itb.hornLen, dia: I.itb.dia, side: 0, gain: K.hornGain, key: keyOf('in:horn' + i, { len: I.itb.hornLen, dia: I.itb.dia }) });
        B.openEnd({ end: B.A(hn), radius: I.itb.dia / 2, stem: 0 });
        var rr = B.pipe({ len: I.itb.runnerLen, dia: I.itb.dia, side: 0, key: keyOf('in:itbrun' + i, { len: I.itb.runnerLen, dia: I.itb.dia }) });
        thr.push(B.orifice({ end: B.B(hn) }, { end: B.A(rr) }, { cda: 0.01 * area(I.itb.dia), full: K.thrRunFull * area(I.itb.dia), noise: 1, fc: K.nzThrottleFc, key: 'in:thr' + i }));
        thrFull.push(K.thrRunFull * area(I.itb.dia)); ref += K.curtainMax * area(I.itb.dia);
        runEnds.push(B.B(rr)); B.external(B.B(rr), 'intake valve');
      }
    } else {
      // ind: individual throttles; pre: behind a compressor, which then sits before the box (compressor -> charge volume ->
      // box -> throttles, §9); pipes after the compressor start at the boost on a warm start
      var up, ind = indivThr(cfg), pre = ind && comp, ps = pre ? 2 : 0, warmPre = pre && S.initCharge > K.P0;
      if (I.variant === 'stock') {
        var sn = B.pipe({ len: I.snorkel.len, dia: I.snorkel.dia, side: 0, key: keyOf('in:snorkel', I.snorkel) });
        B.openEnd({ end: B.A(sn), radius: I.snorkel.dia / 2, stem: 0 });
        // §9 airbox: a waveguide expansion chamber whose section gives the box volume; filter = orifice + loss per pass
        var bx = { len: K.boxLen, dia: Math.sqrt(4 * I.boxVol / (Math.PI * K.boxLen)), gain: K.filterGain, fc: K.filterFc };
        var bxIn = pre ? { vol: compressor(B.B(sn)) } : { end: B.B(sn) };
        var box = B.pipe({ len: bx.len, dia: bx.dia, side: ps, gain: bx.gain, fc: bx.fc, key: keyOf('in:box', bx) });
        B.orifice(bxIn, { end: B.A(box) }, { cda: I.filterCda, key: 'in:filter' });
        var du = B.pipe({ len: I.duct.len, dia: I.duct.dia, side: ps, key: keyOf('in:duct', I.duct) });
        B.junction([B.B(box), B.A(du)]);
        up = B.B(du);
        if (warmPre) S.plenLines.push(box, du);
      } else {
        var op = B.pipe({ len: I.openPipe.len, dia: I.openPipe.dia, side: 0, key: keyOf('in:open', I.openPipe) });
        B.openEnd({ end: B.A(op), radius: I.openPipe.dia / 2, stem: 0 });
        up = B.B(op);
        if (pre) {
          // open intake, individual throttles, compressor: no box, a duct feeds the split from the charge volume
          var fd = B.pipe({ len: I.duct.len, dia: I.duct.dia, side: 2, key: keyOf('in:duct', I.duct) });
          B.orifice({ vol: compressor(up) }, { end: B.A(fd) }, { cda: K.curtainMax * area(I.duct.dia), key: 'in:feed' });
          up = B.B(fd);
          if (warmPre) S.plenLines.push(fd);
        }
      }
      if (ind) {
        // §9 individual throttles: `up` splits into the runners by one lossless junction; each runner is cut by its own
        // throttle (orifice between two pipes of the runner section) at thrPos of its length from the box. No plenum.
        var rd = I.runnerDia, ra = { len: I.thrPos * I.runnerLen, dia: rd }, rb = { len: (1 - I.thrPos) * I.runnerLen, dia: rd }, split = [up];
        for (i = 0; i < n; i++) {
          var rba = B.pipe({ len: ra.len, dia: rd, side: ps, key: keyOf('in:runbox' + i, ra) });
          var rva = B.pipe({ len: rb.len, dia: rd, side: ps, key: keyOf('in:runvalve' + i, rb) });
          split.push(B.A(rba));
          thr.push(B.orifice({ end: B.B(rba) }, { end: B.A(rva) }, { cda: 0.01 * area(rd), full: K.thrRunFull * area(rd), noise: 1, fc: K.nzThrottleFc, key: 'in:thr' + i }));
          thrFull.push(K.thrRunFull * area(rd)); ref += K.curtainMax * area(rd);
          runEnds.push(B.B(rva)); B.external(B.B(rva), 'intake valve');
          if (warmPre) S.plenLines.push(rba);
        }
        B.junction(split, 'in:split');
      } else {
        // §11: a compressor node and a charge volume are inserted here, between `up` and the throttle
        var thrFrom = comp ? { vol: compressor(up) } : { end: up };
        // §9 plenum: a waveguide chamber (bore spacing x cylinders of a bank long, section = volume / length), throttle at one
        // end, far end closed; each runner joins at its cylinder's place by a lossless junction (no entry orifice, §9)
        var bank = cfg.bank, pos = new Int32Array(n), cnt = [0, 0];
        for (i = 0; i < n; i++) { var bk = bank && bank[i] === 1 ? 1 : 0; pos[i] = cnt[bk]++; }
        var m = Math.max(cnt[0], cnt[1]), pitch = K.boreSpacing * cfg.bore, chL = pitch * m;
        var ch = { dia: Math.sqrt(4 * I.plenumVol / (Math.PI * chL)) }, seg = [], js = [], at = [];
        for (i = 0; i <= m; i++) {
          ch.len = i === 0 || i === m ? pitch / 2 : pitch;
          seg.push(B.pipe({ len: ch.len, dia: ch.dia, side: side, key: keyOf('in:plch' + i, ch) }));
        }
        S.plenum = 0; S.plenLines = seg.slice();
        if (pump) {
          // §11 Roots / twin-screw: throttle -> blower inlet pipe -> blower (sim) -> plenum; bypass solved at the blower
          var bi = { len: K.shortPipe, dia: I.thDia }, bip = B.pipe({ len: bi.len, dia: bi.dia, side: 0, key: keyOf('in:blin', bi) });
          thr.push(B.orifice(thrFrom, { end: B.A(bip) }, { cda: 0.01 * area(I.thDia), full: K.curtainMax * area(I.thDia), noise: 1, fc: K.nzThrottleFc, key: 'in:thr' }));
          S.blIn = B.B(bip); S.blOut = B.A(seg[0]); B.external(S.blIn, 'blower inlet'); B.external(S.blOut, 'blower outlet');
          S.bpA = IK.bpArea * K.curtainMax * area(I.thDia);
        } else thr.push(B.orifice(thrFrom, { end: B.A(seg[0]) }, { cda: 0.01 * area(I.thDia), full: K.curtainMax * area(I.thDia), noise: 1, fc: K.nzThrottleFc, key: 'in:thr' }));
        thrFull.push(K.curtainMax * area(I.thDia)); ref += K.curtainMax * area(I.thDia);
        B.closedEnd(B.B(seg[m]));
        for (i = 0; i < m; i++) at.push([B.B(seg[i]), B.A(seg[i + 1])]);
        for (i = 0; i < n; i++) {
          var r = B.pipe({ len: I.runnerLen, dia: I.runnerDia, side: side, key: keyOf('in:runner' + i, { len: I.runnerLen, dia: I.runnerDia }) });
          at[pos[i]].push(B.A(r));
          runEnds.push(B.B(r)); B.external(B.B(r), 'intake valve');
        }
        for (i = 0; i < m; i++) js.push(B.junction(at[i], 'in:plj' + i));
        S.plenJ = new Int32Array(js);
      }
    }
    S.thr = new Int32Array(thr); S.thrFull = new Float64Array(thrFull); S.runEnd = new Int32Array(runEnds); S.thrRef = ref;
  }

  function buildExhaust(B, cfg, S) {
    var E = cfg.exhaust, n = cfg.n, i, g;
    var priEnd = new Int32Array(n), priB = [];
    var tipIdx = 0, jColl = [], turbOrf = [], turbDone = false;
    for (i = 0; i < n; i++) {
      var pr = E.primaries[i];
      var p = B.pipe({ len: pr.len, dia: pr.dia, side: 1, k: K.kPrimary, key: keyOf('ex:pri' + i, pr) });
      priEnd[i] = B.A(p); B.external(B.A(p), 'exhaust valve'); priB.push(B.B(p));
    }
    S.priEnd = priEnd;
    function shortPipe(cur, tag) {
      var p = B.pipe({ len: K.shortPipe, dia: cur.dia, side: 1, k: cur.k || K.kMid, key: keyOf(tag + ':short', { len: K.shortPipe, dia: cur.dia }) });
      connect(cur, p);
      return { kind: 'end', end: B.B(p), dia: cur.dia, k: cur.k };
    }
    function toEnd(cur, tag) { return cur.kind === 'end' ? cur : shortPipe(cur, tag); }
    function connect(cur, p) {
      if (cur.kind === 'end') B.junction([cur.end, B.A(p)]);
      else if (cur.kind === 'multi') B.junction(cur.ends.concat([B.A(p)]));
      else {   // orifice between two pipes (cat, muffler baffle, §11 turbine)
        var o = B.orifice({ end: cur.end }, { end: B.A(p) }, { cda: cur.cda, key: cur.key });
        if (cur.turbine !== undefined) turbOrf[cur.turbine] = o;
      }
    }
    function pipeAfter(cur, o, tag) {
      if (cur.cat) { o.extraGain = Math.pow(10, -K.catLossDb / 20); o.maxFc = K.catFc; }
      if (turbDone && o.k > K.kAfterCat) o.k = K.kAfterCat;   // §12: 0.72 after the turbine
      o.side = 1; o.key = keyOf(tag, o);
      var p = B.pipe(o); connect(cur, p);
      return { kind: 'end', end: B.B(p), dia: o.dia, k: o.k };
    }
    function chain(list, cur, tag) {
      for (var q = 0; q < list.length; q++) {
        var e = list[q], t = tag + ':' + q + e.t;
        if (e.t === 'pipe') cur = pipeAfter(cur, { len: e.len, dia: e.dia, k: e.k }, t);
        else if (e.t === 'resonator') cur = pipeAfter(cur, { len: e.len, dia: e.dia, k: e.k }, t);
        else if (e.t === 'muffler' && e.kind === 'absorptive') cur = pipeAfter(cur, { len: e.len, dia: e.dia, k: e.k, gain: e.gain, fc: e.fc }, t);
        else if (e.t === 'cat') { cur = toEnd(cur, t); cur = { kind: 'orf', cat: true, key: t, end: cur.end, cda: e.flow * Math.PI * cur.dia * cur.dia / 4, dia: cur.dia, k: K.kAfterCat }; }
        else if (e.t === 'muffler') {
          // §10: chamber 1, baffle tube + orifice, chamber 2 (waveguide expansion chambers, no lumped volume)
          cur = pipeAfter(cur, { len: e.len1, dia: e.cdia, k: e.k, gain: e.gain, fc: e.fc }, t + ':c1');
          cur = pipeAfter(cur, { len: e.blen, dia: e.dia, k: e.k }, t + ':bt');
          cur = { kind: 'orf', key: t + ':baffle', end: cur.end, cda: e.cda, dia: e.dia, k: e.k };
          cur = pipeAfter(cur, { len: e.len2, dia: e.cdia, k: e.k, gain: e.gain, fc: e.fc }, t + ':c2');
          cur.dia = e.dia; cur.k = K.kTip;
        } else if (e.t === 'tip') {
          cur = toEnd(cur, t);
          B.openEnd({ end: cur.end, radius: cur.dia / 2, stem: 1 + tipIdx++ });
          cur = null;
        } else if (e.t === 'turbine') {
          // §11: turbine (+ wastegate) as one orifice in the line, area driven by the induction part every sample
          cur = toEnd(cur, t); cur = { kind: 'orf', turbine: e.unit, key: t, end: cur.end, cda: e.cda, dia: cur.dia, k: K.kAfterCat }; turbDone = true;
        } else if (e.t === 'seqTurbine') {
          // §11: two-stage sequential pair: collector splits into two short parallel stubs (primary + secondary turbine
          // orifices) then rejoins into the rear line; secondary orifice starts shut (cda = 0) and opens smoothly above stage_rpm
          cur = toEnd(cur, t);
          var dSub = cur.dia * 0.7071067811865475;   // 1/sqrt(2): the two stubs together keep the collector's area
          var upP = B.pipe({ len: K.shortPipe, dia: dSub, side: 1, k: K.kCollector, key: keyOf(t + ':upP', { len: K.shortPipe, dia: dSub }) });
          var upS = B.pipe({ len: K.shortPipe, dia: dSub, side: 1, k: K.kCollector, key: keyOf(t + ':upS', { len: K.shortPipe, dia: dSub }) });
          B.junction([cur.end, B.A(upP), B.A(upS)]);
          var dnP = B.pipe({ len: K.shortPipe, dia: dSub, side: 1, k: K.kAfterCat, key: keyOf(t + ':dnP', { len: K.shortPipe, dia: dSub }) });
          var dnS = B.pipe({ len: K.shortPipe, dia: dSub, side: 1, k: K.kAfterCat, key: keyOf(t + ':dnS', { len: K.shortPipe, dia: dSub }) });
          turbOrf[e.primary] = B.orifice({ end: B.B(upP) }, { end: B.A(dnP) }, { cda: e.cdaP, key: t + ':p' });
          turbOrf[e.secondary] = B.orifice({ end: B.B(upS) }, { end: B.A(dnS) }, { cda: e.cdaS, key: t + ':s' });
          cur = { kind: 'multi', ends: [B.B(dnP), B.B(dnS)], dia: cur.dia, k: K.kAfterCat };
          turbDone = true;
        }
        if (cur === null) break;
      }
      return cur;
    }
    var ends = [];
    for (g = 0; g < E.groups.length; g++) {
      var co = E.collectors[g];
      var cp = B.pipe({ len: co.len, dia: co.dia, side: 1, k: K.kCollector, key: keyOf('ex:coll' + g, co) });
      var je = E.groups[g].map(function (c) { return priB[c]; });
      je.push(B.A(cp));
      jColl.push(B.junction(je));
      ends.push(chain(E.branches[g], { kind: 'end', end: B.B(cp), dia: co.dia, k: K.kCollector }, 'ex:b' + g));
    }
    var m = E.merge;
    if ((m === 'x' || m === 'h') && ends.length !== 2) m = 'y';
    if (m === 'none') {
      for (g = 0; g < ends.length; g++) if (ends[g]) chain(E.tail, ends[g], 'ex:t' + g);
    } else if (m === 'pair') {
      // 4 parallel turbo groups (bank 0: 0 & 2, bank 1: 1 & 3) merge by bank right after their turbines into 2 rear lines
      for (g = 0; g < 2; g++) {
        var pe = [toEnd(ends[g], 'ex:p' + g + 'a').end, toEnd(ends[g + 2], 'ex:p' + g + 'b').end];
        chain(E.tail, { kind: 'multi', ends: pe, dia: E.hPipe.dia, k: K.kAfterCat }, 'ex:t' + g);
      }
    } else if (m === 'y') {
      var es = [];
      for (g = 0; g < ends.length; g++) es.push(toEnd(ends[g], 'ex:y' + g).end);
      chain(E.tail, { kind: 'multi', ends: es, dia: E.hPipe.dia, k: K.kCollector }, 'ex:t');
    } else {
      var first = E.tail.length && E.tail[0].t === 'pipe' ? E.tail[0] : null, rest = first ? E.tail.slice(1) : E.tail;
      var hp = m === 'h' ? B.pipe({ len: E.hPipe.len, dia: E.hPipe.dia, side: 1, k: K.kAfterCat, key: keyOf('ex:h', E.hPipe) }) : -1;
      var tp = [], be = [];
      for (g = 0; g < 2; g++) {
        be.push(toEnd(ends[g], 'ex:m' + g).end);
        var fo = first || { len: K.shortPipe, dia: E.hPipe.dia, k: K.kAfterCat };
        tp.push(B.pipe({ len: fo.len, dia: fo.dia, side: 1, k: fo.k, key: keyOf('ex:t' + g + ':first', fo) }));
      }
      if (m === 'x') B.junction([be[0], be[1], B.A(tp[0]), B.A(tp[1])]);
      else { B.junction([be[0], B.A(tp[0]), B.A(hp)]); B.junction([be[1], B.A(tp[1]), B.B(hp)]); }
      for (g = 0; g < 2; g++) chain(rest, { kind: 'end', end: B.B(tp[g]), dia: E.hPipe.dia, k: K.kAfterCat }, 'ex:t' + g);
    }
    S.nTips = tipIdx; S.jColl = new Int32Array(jColl);
    S.turbOrf = new Int32Array(turbOrf.length); for (i = 0; i < turbOrf.length; i++) S.turbOrf[i] = turbOrf[i] === undefined ? -1 : turbOrf[i];
  }

  // §11 induction state: the part (shafts, blower) and the per-sample node state read by sim.js inductionStep
  function buildInduction(S, cfg, fs, seed, rpm0, warm) {
    S.ind = null; S.tauB = 0;
    if (!cfg.boosted) return;
    var IK = ES.IK, ind = ES.createInduction({ units: cfg.induction }, seed, fs), u0 = cfg.induction[0];
    S.ind = ind; S.boostKPa = u0.boost_kPa; S.boostReq = 1; S.tqLim = 1; S.tqEst = 0; S.tqK = IK.tqEff0; S.richMap = K.P0 / 1000 + IK.richKPa;
    S.isSeq = u0.type === 'turbo' && u0.arrangement === 'sequential';
    S.stageLo = S.isSeq ? u0.stageLo : 0; S.stageHi = S.isSeq ? u0.stageHi : 0;
    S.stageU = S.isSeq ? ES.smoothstep(S.stageLo, S.stageHi, rpm0) : 1;
    S.aStage = 1 - Math.exp(-1 / (IK.stageTau * fs));
    if (cfg.tqCap > 0 && u0.boost_kPa > 0) {
      var bmepCap = 4 * Math.PI * cfg.tqCap / cfg.vdTotal, bmepRef = cfg.fuel === 'diesel' ? IK.bmepRefD : IK.bmepRef;
      // no IK.prFactor (the target has it): the feed-forward aims under the cap and the trim lifts it; with the factor
      // full-throttle pulls overshot more (seed 1: Hellcat 944 -> 973 N.m, WRX 370 -> 390; docs/PHYSIQUE.md §11.1)
      var ff = (K.P0 * (bmepCap / bmepRef) - K.P0) / (u0.boost_kPa * 1000);
      S.tqFF0 = ff < IK.tqFFMin ? IK.tqFFMin : ff > 1 ? 1 : ff;
    } else S.tqFF0 = 1;
    S.pinF = K.P0; S.mPrev = 0; S.bovU = 0; S.bpU = 1; S.tOutF = K.T0; S.Tchg = K.T0;
    S.aPin = ES.onePoleA(IK.pinHz, fs); S.aBov = 1 / (IK.bovTau * fs); S.aBp = 1 / (IK.bpTau * fs); S.aTout = 1 / (IK.tOutTau * fs);
    if (!warm || ind.turbos === 0) return;
    // turbos at 1.1 x the equilibrium speed of the target at this engine speed, wastegate balanced there (§11)
    var PR = 1 + u0.boost_kPa * 1000 / K.P0, Tout = K.T0 * (1 + (Math.pow(PR, IK.expC) - 1) / IK.etaC), Tic = K.T0 + IK.icK * (Tout - K.T0);
    var nAct = S.isSeq ? (ind.turbos >> 1) * (1 + S.stageU) : ind.turbos;
    var mAir = (K.P0 * PR) / (K.R * Tic) * cfg.vdTotal * rpm0 / 120 * IK.fillNom / nAct, Tgas = K.T0 + (S.Tport - K.T0) * K.kCollector;
    for (var k = 0; k < ind.turbos; k++) {
      var cda;
      // 0.05: estimate, below it a secondary starts shut (flap closed)
      if (S.isSeq && ind.isSecondary(k)) cda = S.stageU > 0.05 ? ind.warm(k, PR, mAir, Tgas) * S.stageU : 0;
      else cda = ind.warm(k, PR, mAir, Tgas);
      if (S.turbOrf[k] >= 0) S.N.oCda[S.turbOrf[k]] = cda;
    }
    S.tOutF = Tout; S.Tchg = Tic; ES.netSetTemps(S.N, K.T0, S.Tport, true, Tic);
  }

  ES.engineBuild = function (cfg, fs, seed, init) {
    if (!cfg || cfg.kind !== 'es-config') throw new Error('createSim: cfg must come from ES.buildConfig');
    init = init || {};
    var n = cfg.n, i, S = { cfg: cfg, fs: fs, dt: 1 / fs, n: n };
    var rpm0 = init.rpm >= 0 ? init.rpm : cfg.idle;
    var B = ES.netBuilder(fs);
    var initP = rpm0 > 1.5 * cfg.idle || cfg.fuel === 'diesel' ? K.P0 : (cfg.intake.variant === 'itb' || indivThr(cfg) ? 0.6 : 0.35) * K.P0;
    // §11 warm start: charge volume, plenum and runners at the boost target
    var boost = cfg.boosted && cfg.induction.length ? cfg.induction[0].boost_kPa * 1000 : 0;
    S.initCharge = init.warm && boost > 0 ? K.P0 + boost : K.P0;
    if (init.warm && boost > 0) initP = K.P0 + boost;
    buildIntake(B, cfg, S, initP);
    buildExhaust(B, cfg, S);
    var N = ES.netBuild(B, seed);
    S.N = N;
    // runners start at the plenum pressure (waves are relative to P0)
    var startPipes = []; for (i = 0; i < n; i++) startPipes.push(S.runEnd[i] >> 1);
    for (i = 0; i < S.plenLines.length; i++) startPipes.push(S.plenLines[i]);
    for (i = 0; i < startPipes.length; i++) {
      var rp = startPipes[i], w0 = (initP - K.P0) / 2;
      for (var ln = 2 * rp; ln <= 2 * rp + 1; ln++) {
        for (var bi = 0; bi < N.lSize[ln]; bi++) N.buf[N.lOff[ln] + bi] = w0;
        N.lLp[ln] = w0; N.lDc[ln] = w0; N.pin[ln] = w0; N.pout[ln] = w0;
      }
    }
    // intake stem open ends vs exhaust tips
    S.oeIn = []; S.oeTip = [];
    for (i = 0; i < N.nop; i++) (N.oeStem[i] === 0 ? S.oeIn : S.oeTip).push(i);
    S.oeIn = new Int32Array(S.oeIn); S.oeTip = new Int32Array(S.oeTip);
    S.tab = ES.cylTables(cfg);
    // cylinder / rotary chamber state: n housings (priEnd/runEnd), nCh working chambers (3 per rotor for Wankel, n for piston)
    var isRot = !!cfg.isRotary, nCh = cfg.nChambers || n, cyc = cfg.cycleDeg || 720;
    S.nCh = nCh; S.isRotary = isRot;
    var f64 = function () { return new Float64Array(nCh); };
    S.fire = new Float64Array(nCh);
    S.cPort = new Int32Array(nCh);
    if (isRot) {
      for (var ri = 0; ri < n; ri++) for (var fk = 0; fk < 3; fk++) {
        S.fire[3 * ri + fk] = (cfg.fire[ri] + fk * 360) % 1080;
        S.cPort[3 * ri + fk] = ri;
      }
      S.portMe = new Float64Array(n); S.portMi = new Float64Array(n);
      S.rMe = new Float64Array(nCh); S.rMi = new Float64Array(nCh);   // last port flow of each face (shared-port coupling, sim.js)
    } else {
      for (i = 0; i < n; i++) { S.fire[i] = cfg.fire[i]; S.cPort[i] = i; }
    }
    S.cm = f64(); S.cT = f64(); S.cmb = f64(); S.cV = f64(); S.cP = f64(); S.cPhi = f64(); S.cH = f64();
    S.bagM = f64(); S.bagB = f64(); S.tpN = f64(); S.tpD = f64(); S.tpB = f64(); S.nzE = f64(); S.nzI = f64(); S.nzE2 = f64(); S.nzI2 = f64(); S.nzE3 = f64(); S.nzI3 = f64();
    S.cQ1 = f64(); S.cA1 = f64(); S.cD1 = f64(); S.cX1 = f64(); S.cQ2 = f64(); S.cA2 = f64(); S.cD2 = f64(); S.cX2 = f64();
    S.cFb0 = f64(); S.cOn = new Int32Array(nCh); S.cIvc = new Int32Array(nCh); S.cVe = f64(); S.cXr = f64();
    S.theta = 0; S.omega = rpm0 * Math.PI / 30;
    var tabN = S.tab.N || ES.TAB_N;
    for (i = 0; i < nCh; i++) {
      var ph = -S.fire[i]; ph -= cyc * Math.floor(ph / cyc);
      var V = S.tab.V[Math.round(ph * 4) % tabN];
      S.cPhi[i] = ph; S.cV[i] = V; S.cT[i] = K.T0; S.cm[i] = initP * V / (K.R * K.T0); S.cmb[i] = 0.05 * S.cm[i];
      S.cP[i] = initP; S.tpN[i] = 0; S.tpD[i] = 0; S.tpB[i] = 0;
    }
    // chunk stems
    S.stTip = new Float64Array(Math.max(1, S.nTips) * CH); S.stIn = new Float64Array(CH); S.stMech = new Float64Array(CH);
    S.stSheet = new Float64Array(CH); S.stClick = new Float64Array(CH);
    var aE = ES.onePoleA(K.nzFc, fs);
    S.coef = new Float64Array([aE, ES.noiseNorm2(aE), ES.onePoleA(K.idleRpmHz, fs), ES.onePoleA(K.mapHz, fs), ES.onePoleA(25, fs),
      ES.onePoleA(K.jetHi, fs), ES.onePoleA(K.jetLo, fs), ES.noiseNorm2(ES.onePoleA(K.jetHi, fs)), ES.onePoleA(K.nzHp, fs)]);
    S.jetHp = new Float64Array(N.nop); S.jetLp = new Float64Array(N.nop); S.jetLp2 = new Float64Array(N.nop); S.jetX = new Float64Array(N.nop);
    // controller and crank state (carried by reconfigure)
    S.rpmF = rpm0; S.mapF = (S.plenum >= 0 ? initP : K.P0) / 1000; S.pedalS = 0;
    var wIvc0 = cfg.vvt ? Math.max(0, Math.min(1, (S.mapF - 45) / 40)) : 1;
    var ivc0 = cfg.cam.ivc + (cfg.vvt ? cfg.cam.vvtI * (1 - wIvc0) : 0);
    for (i = 0; i < n; i++) S.cIvc[i] = S.cPhi[i] >= ivc0 ? 1 : 0;
    if (isRot) for (i = 0; i < nCh; i++) S.cIvc[i] = S.cPhi[i] >= cfg.rotary.ic ? 1 : 0;   // rotary: latch on intake port closing, all 3 faces
    // idle throttle guess: choked flow that feeds the displacement at map0 (28 kPa, raised for high-overlap non-boosted/low-idle plenums), VE 0.75
    // rotary: its cfg.cam is a placeholder (no valves), so no overlap term; map0 40 kPa is an estimate (start point the idle loop corrects)
    var ovlIdle = isRot ? 0 : cfg.vvt ? Math.max(0, cfg.cam.overlap - cfg.cam.vvtI - cfg.cam.vvtE) : Math.max(0, cfg.cam.overlap);
    var map0 = isRot ? 40 : K.idleMapI0 + (S.plenum >= 0 && ovlIdle > K.idleOvlStart && (!cfg.boosted || cfg.idle < K.idleFloorIdleMax) ? Math.min(K.idleMapAddMax, K.idleMapPerOvl * (ovlIdle - K.idleOvlStart)) : 0);
    S.mapFloor = S.plenum >= 0 && ovlIdle > K.idleOvlFloor && cfg.idle < K.idleFloorIdleMax ? Math.min(K.idleFloorMax, K.idleFloorBase + K.idleFloorPerOvl * (ovlIdle - K.idleOvlFloor)) : 12;
    // speed -> MAP gain at a constant loop rate: 1 / (torque per kPa over crank inertia), against the engine the gains were set
    // on (idleRefVd, default inertia, 10° overlap). Torque per kPa: ∝ Vd (sim.js ffMap), steeper with overlap (residual dilution)
    // and x idle/idleRefRpm: the loop delay (one cycle, and the manifold filling time) scales as 1/idle
    S.kpN = (K.idleRefVd / (K.jBase + K.jPerL * K.idleRefVd)) / (cfg.vdTotal * 1000 / cfg.inertia) / (1 + (S.mapFloor > 12 ? 0 : K.idleKpOvl * Math.max(0, ovlIdle - K.vvtOvl))) * cfg.idle / K.idleRefRpm;
    var thrA = 0, ti; for (ti = 0; ti < S.thrFull.length; ti++) thrA += S.thrFull[ti];
    var uIdle = (map0 * 1000 / (K.R * K.T0)) * cfg.vdTotal * cfg.idle / 120 * 0.75 / (K.orK * K.P0 / Math.sqrt(K.R * K.T0) * thrA);
    // idle bounds are fractions of one stock throttle body; no plenum (ITB, individual): rescaled to the summed throttle area
    // counted at the throttle-body law (thrRef), then to the real full area, so the runner law (§9) leaves idle air unchanged
    var sc = S.plenum >= 0 ? 1 : K.curtainMax * Math.PI * cfg.intake.thDia * cfg.intake.thDia / 4 / S.thrRef;
    S.uMin = K.idleCdaMin * Math.max(sc, 0.5); S.uMax = K.idleCdaMax;
    S.uRef = S.plenum >= 0 ? 1 : S.thrRef / thrA;   // sim.js transfer rescales the carried fractions by it
    if (S.plenum < 0) { S.uMin *= S.uRef; S.uMax *= S.uRef; }
    uIdle = Math.min(S.uMax, Math.max(S.uMin, uIdle));
    S.lnU = Math.log(uIdle); S.lnD = S.lnU; S.idleU = uIdle; S.mapI = map0; S.govI = 0.2; S.gov = 0.2; S.holdI = 0; S.limiter = false; S.decelCut = false; S.cutArmed = true; S.pops = false;
    S.running = true; S.stalled = false; S.starterT = 0; S.engineOnPrev = true;
    S.Tport = K.tPortStart; S.gN = 0; S.gD = 0; S.slow = 0; S.wallCnt = 0;
    // fuelFrac 0.5: diesel start fuel, the cylinders fired at open must carry a stall-speed converter load
    S.flowF = 0; S.lambda = 1; S.fuelOn = true; S.airInst = 0; S.blow = 0; S.fuelFrac = 0.5; S.omAvg = 0; S.throttle = 0; S.tRun = 0; S.bandT = 0; S.tLoad = 0;
    // cycle accumulators -> telemetry
    S.acT = 0; S.acTq = 0; S.acAir = 0; S.acBp = 0; S.acPmax = 0; S.acOm = 0;
    S.tq = 0; S.pw = 0; S.air = 0; S.bp = 0; S.pmax = 0; S.ve = 0; S.xr = 0;
    S.blowPk = 0; S.acBlow = 0; S.acQ = 0; S.acWi = 0; S.acWall = 0; S.dQ = 0; S.dWi = 0; S.dWall = 0; S.acMap = 0; S.mapCyc = S.mapF;
    buildInduction(S, cfg, fs, seed, rpm0, init.warm && boost > 0);
    // per-part keys for reconfigure transfer
    S.pipeKeys = N.pKey; S.volKeys = N.vKey;
    return S;
  };
}
if (typeof module !== 'undefined') module.exports = esEngine;
