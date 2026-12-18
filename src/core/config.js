// buildConfig (docs/PHYSIQUE.md §9, §10, §14): spec + tune + ENGINE_LAYOUTS -> plain JSON-able config. Pure; throws on bad input.
// SI units in the config (m, m^3, kW, rpm). Cylinder indices are 0-based.
function esConfig(ES) {
  var K = ES.K, clamp = ES.clamp;
  function pick(t, s) { return t === null || t === undefined ? s : t; }
  function fail(msg) { throw new Error('buildConfig: ' + msg); }
  function numIn(v, lo, hi, what) {
    if (typeof v !== 'number' || !isFinite(v)) fail(what + ' must be a finite number (got ' + JSON.stringify(v) + ')');
    if (v < lo || v > hi) fail(what + ' = ' + v + ' is outside [' + lo + ', ' + hi + ']');
    return v;
  }
  function oneOf(v, list, what) {
    if (list.indexOf(v) < 0) fail(what + " '" + v + "' is not one of " + list.join(', '));
    return v;
  }
  function areaDia(A) { return Math.sqrt(4 * A / Math.PI); }

  ES.buildConfig = function (spec, tune, layouts) {
    if (!spec || typeof spec !== 'object') fail('spec is missing');
    if (!layouts || typeof layouts !== 'object') fail('ENGINE_LAYOUTS is missing');
    tune = tune || {};
    if (typeof tune !== 'object') fail('tune must be an object');
    var key = pick(tune.layoutKey, spec.layoutKey);
    var lay = layouts[key];
    if (!lay) fail("unknown layoutKey '" + key + "'");
    if (!(spec.cylinders >= 1)) fail('spec.cylinders is missing');
    if (lay.cylinders !== spec.cylinders) fail("layoutKey '" + key + "' has " + lay.cylinders + ' cylinders, the engine has ' + spec.cylinders);
    var n = spec.cylinders;
    var isRotary = lay.layout === 'R';
    var fireMax = isRotary ? 360 : 720;
    if (!Array.isArray(lay.fire) || lay.fire.length !== n || !Array.isArray(lay.bank) || lay.bank.length !== n) fail("layout '" + key + "' fire/bank arrays do not match its cylinder count");
    for (var i = 0; i < n; i++) {
      numIn(lay.fire[i], 0, fireMax, "layout '" + key + "' fire[" + i + ']');
      if (lay.bank[i] !== 0 && lay.bank[i] !== 1) fail("layout '" + key + "' bank[" + i + '] must be 0 or 1');
    }
    var fuel = oneOf(spec.fuel || 'gasoline', ['gasoline', 'diesel'], 'fuel');
    var diesel = fuel === 'diesel';
    var bore, stroke, rot = null;
    if (isRotary) {
      var sr = spec.rotary;
      if (!sr || typeof sr !== 'object') fail('rotary layout requires spec.rotary { rotors, R_mm, e_mm, width_mm, ports }');
      var rR = numIn(sr.R_mm, 50, 200, 'rotary.R_mm') / 1000;
      var rE = numIn(sr.e_mm, 5, 40, 'rotary.e_mm') / 1000;
      if (rR / rE < 4 || rR / rE > 12) fail('rotary R/e ratio (' + (rR / rE).toFixed(2) + ') is outside [4, 12]');
      var rB = numIn(sr.width_mm, 30, 150, 'rotary.width_mm') / 1000;
      var rPorts = oneOf(sr.ports || 'side-peripheral', ['peripheral', 'side-peripheral', 'side'], 'rotary.ports');
      // Port sets on the 1080° shaft cycle (0 firing TDC, 270 BDC, 540 overlap TDC, 810 intake BDC), one per car; areas are
      // fractions of R·b and all ramps of side ports are estimates. A peripheral port (centre c, width w in shaft degrees) is
      // passed by the trailing apex 360° after the leading one: open c − (360 + w)/2, close c + (360 + w)/2, ramps = w
      var periph = function (c, w) { return [c - (360 + w) / 2, c + (360 + w) / 2, w]; };
      var pE, pI, pm;
      // 787B: centres 390/680 and w 35 are estimates (no R26B timing found)
      if (rPorts === 'peripheral') { pE = periph(390, 35); pI = periph(680, 35); pm = { aI: 0.36, aE: 0.30 }; }
      // RX-8 high power: IN primary 3° ATDC..65° ABDC, EX 50° BBDC..3° BTDC (Mazda manual, foxed.ca BHE010002000T04)
      else if (rPorts === 'side') { pE = [220, 537, 38]; pI = [543, 875, 40]; pm = { aI: 0.20, aE: 0.18 }; }
      // RX-7 13B-REW: EX 75° BBDC..48° ATDC (393° = 360 + w, w 33), IN primary 45° ATDC..50° ABDC (motoiq.com
      // project FD part 13); the secondary port (32° ATDC, shut at low load on the car) is not modelled
      else { pE = periph(391.5, 33); pI = [585, 860, 38]; pm = { aI: 0.14, aE: 0.14 }; }
      pm.eo = pE[0]; pm.ec = pE[1]; pm.rampE = pE[2]; pm.io = pI[0]; pm.ic = pI[1]; pm.rampI = pI[2];
      rot = { rotors: n, R: rR, e: rE, width: rB, ports: rPorts,
        eo: pm.eo, ec: pm.ec, rampE: pm.rampE, io: pm.io, ic: pm.ic, rampI: pm.rampI,
        areaI: pm.aI * rR * rB, areaE: pm.aE * rR * rB,
        leakCda: K.rotaryLeakCd * rB * K.rotaryLeakH };
      bore = rB; stroke = 6 * rE;   // characteristic housing width (m) for acoustics/wall/plenum spacing
    } else {
      bore = numIn(pick(tune.bore, spec.bore), 40, 200, 'bore (mm)') / 1000;
      stroke = numIn(pick(tune.stroke, spec.stroke), 30, 200, 'stroke (mm)') / 1000;
    }
    var cr = numIn(pick(tune.compression, spec.compression), 6, 25, 'compression ratio');
    var idle = numIn(pick(tune.idle, spec.idle), 300, 6000, 'idle (rpm)');
    var redline = numIn(pick(tune.redline, spec.redline), 1500, 20000, 'redline (rpm)');
    if (redline < idle + 1000) fail('redline (' + redline + ') must exceed idle (' + idle + ') by at least 1000 rpm');
    var valves = isRotary ? 0 : (spec.valvesPerCyl === undefined ? 4 : numIn(spec.valvesPerCyl, 2, 5, 'valvesPerCyl'));
    var injection = oneOf(spec.injection || 'port', ['port', 'direct', 'dual'], 'injection');
    var position = oneOf(spec.position || 'front', ['front', 'mid', 'rear'], 'position');
    var induction = pick(tune.induction, spec.induction || []);
    if (!Array.isArray(induction)) fail('induction must be an array');
    for (i = 0; i < induction.length; i++) oneOf(induction[i] && induction[i].type, ['turbo', 'supercharger'], 'induction[' + i + '].type');
    // without simulated induction a boosted spec builds exactly like an unboosted one (CONTRAT §4)
    var boosted = induction.length > 0 && ES.features.induction === true && typeof ES.buildInduction === 'function';
    if (boosted && induction.length > 1) fail('induction: one entry only is simulated (got ' + induction.length + ')');
    var turbo = boosted && induction.some(function (x) { return x.type === 'turbo'; });

    var cam = tune.cam || {}, ign = tune.ignition || {}, tex = tune.exhaust || {}, sex = spec.exhaust || {};
    var camDur = numIn(pick(cam.duration, 0), -20, 60, 'cam.duration');
    var camOvl = numIn(pick(cam.overlap, 0), -20, 40, 'cam.overlap');
    var advance = numIn(pick(ign.advance, 0), -10, 10, 'ignition.advance');
    var intakeVariant = oneOf(pick(tune.intake, 'stock'), ['stock', 'open', 'itb'], 'intake');
    var variant = oneOf(pick(tex.variant, 'stock'), ['stock', 'sport', 'straight', 'open'], 'exhaust.variant');
    var dScale = numIn(pick(tex.diameterScale, 1), 0.5, 2, 'exhaust.diameterScale');
    var exLayout = oneOf(pick(tex.layout, sex.layout || 'single'), ['single', 'dual'], 'exhaust.layout');
    var crossover = oneOf(pick(tex.crossover, sex.crossover || 'none'), ['none', 'h', 'x'], 'exhaust.crossover');
    var headerDefault = sex.headers || 'log';
    if (tune.layoutKey && tune.layoutKey !== spec.layoutKey) { if (key === 'f4') headerDefault = 'unequal'; else if (key === 'i4') headerDefault = 'log'; }
    var headers = oneOf(pick(tex.headers, headerDefault), ['log', 'equal', 'unequal', 'tri-y'], 'exhaust.headers');

    // ---- displacement, ratings (§14)
    // Rotary: one face displaces 3√3·e·R·b per 1080°, firing once per 360° per rotor -> air swept per 720° is 2·n·vdCyl.
    var vdCyl = isRotary ? 3 * Math.sqrt(3) * rot.e * rot.R * rot.width : Math.PI * bore * bore / 4 * stroke;
    var vdNominal = vdCyl * n, vdTotal = isRotary ? 2 * vdNominal : vdNominal, vdL = vdTotal * 1000;
    var rated = spec.rated || {};
    var pEst = rated.power_kW > 0 ? rated.power_kW : (boosted ? 95 : 55) * vdL;
    var npp = rated.power_rpm > 0 ? rated.power_rpm : 0.85 * redline;
    var tRated = ES.torqueRef(rated, pEst, npp);
    var tPub = ES.torqueRef(rated, rated.power_kW, rated.power_rpm) > 0;   // the reference rests on a published torque or power
    // §11 resolved induction (size, boost_kPa, turbine area...), on the tuned displacement; turbo shafts in order
    var units = null, shafts = [];
    if (boosted) {
      var sp = {}; for (var sk in spec) if (Object.prototype.hasOwnProperty.call(spec, sk)) sp[sk] = spec[sk];
      sp.displacement_cc = vdTotal * 1e6;
      units = ES.buildInduction(sp, tune).units;
      for (i = 0; i < units.length; i++) if (units[i].type === 'turbo') for (var sc2 = 0; sc2 < units[i].count; sc2++) shafts.push(units[i].At);
    }
    var nShaft = shafts.length;
    var seqTurbo = boosted && units[0] && units[0].type === 'turbo' && units[0].arrangement === 'sequential';
    var nPairs = seqTurbo ? nShaft >> 1 : 0;
    // §14 line section on the power the tune asks: a tune that adds boost scales P_est by its charge pressure ratio to the
    // catalogue's (an NA line behind a 100 kPa turbo left 28 kPa of back-pressure after the turbine)
    var pLine = pEst;
    if (boosted && Array.isArray(tune.induction)) {
      var own = ES.buildInduction(sp, {}).units, prOwn = own.length ? 1 + own[0].boost_kPa * 1000 / K.P0 : 1;
      pLine = pEst * (1 + units[0].boost_kPa * 1000 / K.P0) / prOwn;
    }
    function turbine(k) { return { t: 'turbine', unit: k, cda: shafts[k] }; }
    function seqTurbine(p, s) { return { t: 'seqTurbine', primary: p, secondary: s, cdaP: shafts[p], cdaS: 0 }; }

    // ---- valves and cam (§14)
    var nvi = valves <= 2 ? 1 : valves === 5 ? 3 : 2, nve = valves <= 3 ? 1 : 2;
    var dvi = (valves <= 2 ? 0.45 : 0.37) * bore, dve = (valves <= 2 ? 0.38 : 0.31) * bore;
    var sc = diesel ? 0 : clamp((npp - 5200) / 3800, 0, 1) * (boosted ? 0.6 : 1);
    var durI0 = 236 + 60 * sc - (diesel ? 14 : 0), durE0 = 232 + 56 * sc - (diesel ? 14 : 0), axI0 = 112 - 8 * sc, axE0 = 112 - 6 * sc;
    var durI = durI0 + camDur, durE = durE0 + camDur, axI = axI0 - camOvl / 2, axE = axE0 - camOvl / 2;
    // §6 phasers: at light load the overlap comes back to 10 deg, 4/7 by intake retard, 3/7 by exhaust advance
    var overlap = (durI + durE) / 2 - axI - axE, vvtShift = spec.vvt ? clamp(overlap - K.vvtOvl, 0, 70) : 0;
    var ivo = 360 + axI - durI / 2, evo = 360 - axE - durE / 2;

    // ---- intake (§9, §14)
    var thDia = clamp(0.060 * Math.sqrt(pEst / 150), 0.034, 0.105);
    // rotary runner 0.65 m at 6000 rpm (0.38..0.60) and port-area diameter x1.05: estimates for the rated-power check, no page
    var runnerLen = isRotary ? clamp(0.65 * 6000 / npp, 0.38, 0.60) : clamp(0.30 * 6000 / npp, 0.18, 0.50);
    var runnerDia = isRotary ? clamp(Math.sqrt(4 * rot.areaI / Math.PI) * 1.05, 0.032, 0.065) : 0.80 * Math.sqrt(nvi) * dvi;
    // spec.throttles 'individual': one throttle per runner on the stock and open intakes (§9); absent = one throttle body
    var throttles = spec.throttles === undefined ? 'single' : oneOf(spec.throttles, ['individual'], 'spec.throttles');
    var intake = {
      variant: intakeVariant, throttles: throttles, thrPos: K.thrPosIndiv, thDia: thDia, runnerLen: runnerLen, runnerDia: runnerDia,
      plenumVol: (boosted ? 0.9 : 1.2) * vdTotal, boxVol: Math.max(0.004, 3 * vdTotal),
      snorkel: { len: 0.30, dia: 0.9 * thDia }, duct: { len: 0.45, dia: 1.1 * thDia },
      filterCda: 1.5 * Math.PI * Math.pow(0.9 * thDia, 2) / 4,
      openPipe: { len: 0.30, dia: 1.1 * thDia },
      itb: { hornLen: 0.12, runnerLen: 0.15, dia: runnerDia }
    };

    // ---- exhaust (§10, §14)
    var banks = [[], []];
    for (i = 0; i < n; i++) banks[lay.bank[i]].push(i);
    var twoBanks = banks[1].length > 0 && banks[0].length > 0;
    if (headers === 'tri-y' && (twoBanks || n !== 4)) headers = 'equal';   // tri-y is defined for the inline-4 only
    var groups;
    if (twoBanks) groups = [banks[0], banks[1]];
    else if (headers === 'tri-y') groups = [[0, 3], [1, 2]];
    else if (n === 6) groups = [[0, 1, 2], [3, 4, 5]];
    else if (headers === 'unequal' && n >= 2) groups = [banks[0].slice(0, n >> 1), banks[0].slice(n >> 1)];
    else groups = [banks[0].slice()];
    // §11 parallel twin turbos on a single group (inline): one turbo per half of the cylinders
    if (nShaft === 2 && !seqTurbo && groups.length === 1 && n >= 2) groups = [banks[0].slice(0, n >> 1), banks[0].slice(n >> 1)];
    // §11 four-turbo sequential: two stage-pairs (one per bank on V/F/W, or two equal halves on inline)
    if (seqTurbo && nPairs === 2) {
      if (twoBanks) {
        if (banks[0].length !== banks[1].length) fail('induction: ' + nShaft + ' turbos need each bank to split into equal groups (' + n + ' cylinders on two banks)');
        groups = [banks[0], banks[1]];
      } else {
        if (n % 2 !== 0) fail('induction: ' + nShaft + ' turbos need each bank to split into equal groups (' + n + ' cylinders)');
        groups = [banks[0].slice(0, n >> 1), banks[0].slice(n >> 1)];
      }
    }
    // §11 three or four parallel turbos: a bank's cylinders, in firing order, dealt in turn to its turbos (evenest firing per group);
    // group order alternates the banks so the tips pan bank 0 left, bank 1 right
    if (nShaft >= 3 && !seqTurbo) {
      var nb = twoBanks ? 2 : 1, per = nShaft / nb;
      if (per % 1 || banks[0].length % per || banks[1].length % per) fail('induction: ' + nShaft + ' turbos need each bank to split into equal groups (' + n + ' cylinders' + (twoBanks ? ' on two banks)' : ')'));
      groups = [];
      for (var bi = 0; bi < nb; bi++) {
        var fo = banks[bi].slice().sort(function (x, y) { return lay.fire[x] - lay.fire[y]; });
        for (var gq = 0; gq < per; gq++) groups[gq * nb + bi] = fo.filter(function (c, q) { return q % per === gq; }).sort(function (x, y) { return x - y; });
      }
    }
    var nG = groups.length;
    if (headers === 'unequal' && nG !== 2) headers = 'equal';

    var lineLen = { front: 3.4, mid: 1.3, rear: 0.9 }[position];
    var aTot = 0.17e-4 * pLine * (variant === 'sport' || variant === 'straight' ? 1.2 : 1) * dScale * dScale;
    function lineDia(lines) { return clamp(areaDia(aTot / lines), 0.035, 0.095); }

    // rotary: one housing port carries 2·vdCyl per 720° (two firings per rotor per cycle), 55.9 mm for 654 cc faces
    var priDia = clamp(0.038 * Math.pow((isRotary ? 2 * vdCyl : vdCyl) / 0.0005, 0.4), 0.024, 0.056);
    // rotary primary 0.80 m at 6500 rpm (0.42..1.05): estimate for the rated-power check, no page
    var eqLen = isRotary ? clamp(0.80 * 6500 / npp, 0.42, 1.05) : clamp(0.62 * 6500 / npp, 0.30, 0.95);
    var primaries = [];
    for (i = 0; i < n; i++) primaries.push({ len: 0, dia: priDia });
    for (var g = 0; g < nG; g++) {
      var grp = groups[g];
      for (var j = 0; j < grp.length; j++) {
        var c = grp[j], len;
        if (headers === 'log') len = (0.12 + 0.09 * (grp.length - 1 - j)) * (turbo ? 0.8 : 1);   // outlet at the group's last cylinder
        else if (headers === 'equal') len = eqLen * (1 + 0.015 * Math.sin(2.39996 * (c + 1)));
        else if (headers === 'unequal') len = 0.30;
        else len = 0.38;
        primaries[c].len = len;
      }
    }

    // merge decision
    var merge = 'none', mergeAt = 0, headerBranch = null, collLen = headers === 'tri-y' ? 0.30 : K.collectorLen;
    if (variant === 'open' || nG === 1) merge = 'none';
    else if (headers === 'unequal') { merge = 'y'; headerBranch = [0.05, 0.60]; }
    else if (headers === 'tri-y') merge = 'y';
    else if (!twoBanks && n === 6 && nG === 2 && exLayout === 'single') { merge = 'y'; headerBranch = [0.3, 0.3]; }
    else if (exLayout === 'single') { merge = 'y'; mergeAt = 0.15 * lineLen; }
    else if (crossover === 'none') merge = 'none';
    else { merge = crossover; mergeAt = 0.40 * lineLen; }
    if ((merge === 'x' || merge === 'h') && nG !== 2) merge = 'y';   // crossovers join two lines (engine.js does the same)
    // §11 one turbo (or one 2-turbo sequential pair) on two groups: the groups join (Y) before the turbine(s), the whole line after
    var turbineFirst = (nShaft === 1 || (seqTurbo && nPairs === 1)) && nG > 1;
    if (turbineFirst) { merge = 'y'; mergeAt = 0; }
    // §11 four parallel turbos on a dual exhaust: merge each bank's two downpipes (0+2, 1+3) right after the turbines into 2 rear lines
    if (nShaft === 4 && !seqTurbo && variant !== 'open' && exLayout === 'dual') { merge = 'pair'; mergeAt = 0; }

    var tailLines = merge === 'y' ? 1 : merge === 'pair' ? 2 : nG;
    var dBranch = lineDia(nG), dTail = lineDia(tailLines);
    var collectors = [], branches = [], tail = [], tips;
    for (g = 0; g < nG; g++) collectors.push({ len: collLen, dia: dBranch });

    function branchTurbine(g) {
      if (seqTurbo) return seqTurbine(g, g + nPairs);
      return turbine(g < nShaft ? g : 0);
    }
    if (variant === 'open' && turbineFirst) {
      for (g = 0; g < nG; g++) branches.push([]);
      tail = [seqTurbo ? seqTurbine(0, 1) : turbine(0), { t: 'tip', dia: dTail }];
      tips = 1;
    } else if (variant === 'open') {
      for (g = 0; g < nG; g++) branches.push(nShaft > 0 ? [branchTurbine(g), { t: 'tip', dia: dBranch }] : [{ t: 'tip', dia: dBranch }]);
      tips = nG;
    } else {
      var tmpl = template(variant);
      var split = splitAt(tmpl, lineLen, mergeAt);
      for (g = 0; g < nG; g++) {
        var br = nShaft > 0 && !turbineFirst ? [branchTurbine(g)] : [];   // §11 turbine(s) right after the collector
        if (headerBranch) br.push({ t: 'pipe', len: headerBranch[g], dia: dBranch, k: K.kCollector });
        br = br.concat(finish(split.pre, dBranch, nG));
        branches.push(br);
      }
      tail = finish(split.post, dTail, tailLines);
      if (turbineFirst) tail.unshift(seqTurbo ? seqTurbine(0, 1) : turbine(0));
      tips = tailLines;
    }

    function template(v) {
      if (v === 'stock') return [{ t: 'pipe', f: 0.12, k: K.kCollector }, { t: 'cat', flow: 0.55 }, { t: 'pipe', f: 0.28, k: K.kAfterCat },
        { t: 'resonator', k: K.kMid }, { t: 'pipe', f: 0.30, k: K.kMid }, { t: 'muffler', kind: 'chambered', k: K.kMuffler },
        { t: 'pipe', f: 0.12, d: 0.9, k: K.kTip }, { t: 'tip' }];
      if (v === 'sport') return [{ t: 'pipe', f: 0.15, k: K.kCollector }, { t: 'cat', flow: 0.85 }, { t: 'pipe', f: 0.55, k: K.kAfterCat },
        { t: 'muffler', kind: 'absorptive', k: K.kMuffler }, { t: 'pipe', f: 0.15, k: K.kTip }, { t: 'tip' }];
      return [{ t: 'pipe', f: 1, k: K.kMid }, { t: 'tip' }];
    }
    // Elements before position x (m along the line) go to the branches, the rest to the tail; a pipe across x is cut in two.
    function splitAt(list, L, x) {
      var pre = [], post = [], pos = 0;
      for (var q = 0; q < list.length; q++) {
        var e = list[q];
        if (e.t !== 'pipe') { (pos < x ? pre : post).push(e); continue; }
        var len = e.f * L;
        if (pos + len <= x + 1e-9) pre.push(copyLen(e, len));
        else if (pos >= x - 1e-9) post.push(copyLen(e, len));
        else { pre.push(copyLen(e, x - pos)); post.push(copyLen(e, pos + len - x)); }
        pos += len;
      }
      return { pre: pre, post: post };
    }
    function copyLen(e, len) { return { t: 'pipe', len: len, d: e.d || 1, k: e.k }; }
    function finish(list, d, lines) {
      var out = [], last = d;
      for (var q = 0; q < list.length; q++) {
        var e = list[q], A = Math.PI * d * d / 4;
        if (e.t === 'pipe') { last = d * (e.d || 1); out.push({ t: 'pipe', len: e.len, dia: last, k: e.k }); }
        else if (e.t === 'cat') out.push({ t: 'cat', flow: e.flow, dia: last });
        else if (e.t === 'resonator') out.push({ t: 'resonator', len: K.resLen, dia: K.resDia * d, k: e.k });
        else if (e.t === 'muffler' && e.kind === 'chambered') {
          var ms = clamp(Math.pow(vdL / 2, 1 / 3), 0.8, 1.5);   // §10: chamber lengths scale with displacement
          out.push({ t: 'muffler', kind: 'chambered', len1: K.mufLen1 * ms, len2: K.mufLen2 * ms, cdia: K.mufDia * d, blen: K.baffleLen, cda: K.baffleCd * A, gain: K.mufGain, fc: K.mufFc, dia: d, k: e.k });
        }
        else if (e.t === 'muffler') out.push({ t: 'muffler', kind: 'absorptive', len: K.absLen, dia: d, gain: K.absGain, fc: K.absFc, k: e.k });
        else if (e.t === 'tip') out.push({ t: 'tip', dia: last });
      }
      return out;
    }

      var jRef = K.jBase + K.jPerL * vdL;
      var inertia = spec.inertia_kgm2 !== undefined ? numIn(spec.inertia_kgm2, 0.005, 2, 'spec.inertia_kgm2') : jRef;
      var idleJr = spec.inertia_kgm2 !== undefined ? clamp(inertia / jRef, 0.15, 2) : 1;
    return {
      kind: 'es-config', version: 1,
      id: spec.id || '', label: spec.label || '', layoutKey: key, layout: lay.layout || 'I',
      isRotary: isRotary, cycleDeg: isRotary ? 1080 : 720, rotors: isRotary ? n : 0, nChambers: isRotary ? 3 * n : n, rotary: rot,
      fuel: fuel, injection: injection, position: position, vvt: !isRotary && !!spec.vvt,
      breath: numIn(pick(spec.breath, 1), 0.5, 1.6, 'spec.breath'),   // §14 valve-flow coefficient, fitted per engine; tune never sets it
      n: n, bore: bore, stroke: stroke, rod: 1.65 * stroke, cr: cr, vdCyl: vdCyl, vdNominal: vdNominal, vdTotal: vdTotal,
      fire: lay.fire.slice(), bank: lay.bank.slice(),
      idle: idle, redline: redline, npp: npp, pEst: pEst, tRated: tRated,
      // factory ECU mid-range torque ceiling for stock boosted calibrations (never below torque at rated power; lifted on tune.induction)
      tqCap: boosted && !Array.isArray(tune.induction) && tPub ? Math.max(tRated, pEst * 1000 / (npp * Math.PI / 30)) : 0,
      inertia: inertia, idleJr: idleJr,   // crank+flywheel+clutch at the crank; idle gain ratio (1 exact when default)
      cam: { sc: sc, durI: durI, durE: durE, ivo: ivo, ivc: ivo + durI, evo: evo, evc: evo + durE, overlap: overlap, vvtI: vvtShift * 4 / 7, vvtE: vvtShift * 3 / 7,
        nvi: nvi, nve: nve, dvi: dvi, dve: dve, liftI: (0.26 + 0.08 * sc) * dvi * (1 + 0.5 * camDur / 240), liftE: (0.26 + 0.08 * sc) * dve * (1 + 0.5 * camDur / 240) },
      ignition: { advance: advance, pops: !!ign.pops },
      intake: intake,
      exhaust: { variant: variant, layout: exLayout, headers: headers, crossover: crossover, length: lineLen, diameterScale: dScale,
        primaries: primaries, groups: groups, collectors: collectors, branches: branches, merge: merge, mergeAt: mergeAt,
        hPipe: { len: K.hLen, dia: dTail }, tail: tail, tips: tips },
      // §11: resolved units when simulated (the page shows these), else the list as given (accepted and ignored)
      induction: boosted ? units : JSON.parse(JSON.stringify(induction)), boosted: boosted,
      vehicle: ES.features.drive && ES.buildVehicle ? ES.buildVehicle(spec, tune) : undefined,   // §16; spec.vehicle or the generic saloon
      refGain: null, refLevel: null
    };
  };
}
if (typeof module !== 'undefined') module.exports = esConfig;
