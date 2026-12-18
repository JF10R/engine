// Animated engine schematic (page-side only, never in AudioWorklet). Classic script, global `EngineView`.
// Draws: layout cross-section (I / V / F / VR / W16), all-cylinder firing + valves + intake, forced induction + exhaust line.
var EngineView = (function () {
  'use strict';

  var FL = "'Barlow Condensed','Arial Narrow','Roboto Condensed',sans-serif";
  var FM = "'IBM Plex Mono',ui-monospace,Consolas,monospace";
  var TWO_PI = Math.PI * 2;
  var DEG = Math.PI / 180;

  var C = null;
  function colors() {
    if (C) return C;
    var s = typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null;
    function v(n, d) { return (s && s.getPropertyValue(n) || '').trim() || d; }
    C = {
      bench: v('--bench', '#0e1319'),
      ink: v('--ink', '#e9e5d9'),
      steel: v('--steel', '#8794a4'),
      intake: v('--intake', '#5eb0f0'),
      exhaust: v('--exhaust', '#ff8f26'),
      redline: v('--redline', '#ec3d4d'),
      plate: v('--plate', '#1b222a'),
      inset: v('--inset', '#0a0e13'),
      rule: v('--rule', '#2b3541')
    };
    return C;
  }

  function tr(k, vars) { return (typeof I18N !== 'undefined' && I18N.t) ? I18N.t(k, vars) : k; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod720(a) { a %= 720; return a < 0 ? a + 720 : a; }
  function mod1080(a) { a %= 1080; return a < 0 ? a + 1080 : a; }
  // one cycle of the model: 720 for a piston engine, 1080 (eccentric shaft) for a Wankel
  function modCyc(a, cyc) { return cyc === 1080 ? mod1080(a) : mod720(a); }
  function portOpen(ph, open, close) {
    var d = mod1080(ph - open), dur = close - open;
    if (!(dur > 0) || d >= dur) return 0;
    return Math.sin(Math.PI * d / dur);
  }
  // Telemetry comes every ~33 ms (host.js, 30 Hz): 0.25 s is about 7 missed samples (estimate) before the anchor counts as stale.
  var ANCHOR_STALE_S = 0.25;
  function diffCyc(target, current, cyc) { var d = modCyc(target - current, cyc); return d > cyc / 2 ? d - cyc : d; }

  // Valve lift normalized 0..1 over [open, close] on the 720 deg cycle (same curve as src/core/geometry.js).
  function valveLift(ph, open, close) {
    var d = mod720(ph - open), dur = close - open;
    if (!(dur > 0) || d >= dur) return 0;
    return Math.pow(Math.sin(Math.PI * d / dur), 1.5);
  }

  // Combustion flash intensity 0..1 right after firing TDC (0..55 deg).
  function flameIntensity(ph) {
    if (ph < 0 || ph > 58) return 0;
    if (ph < 8) return ph / 8;
    var u = (ph - 8) / 50;
    return (1 - u) * (1 - u);
  }

  // Slow-motion factor with hysteresis: 1x up to 1800 rpm (60 Hz Nyquist = 1800 rpm = 30 rev/s),
  // stepped to clean integer denominators above 1800 rpm so pistons remain smooth and legible.
  function slowFactorFor(rpm, prev) {
    var f = prev || 1;
    if (rpm <= 0) return 1;
    if (f === 1) {
      if (rpm > 10000) return 40;
      if (rpm > 5000) return 20;
      if (rpm > 1800) return 10;
      return 1;
    }
    if (f === 10) {
      if (rpm <= 1650) return 1;
      if (rpm > 10000) return 40;
      if (rpm > 5000) return 20;
      return 10;
    }
    if (f === 20) {
      if (rpm <= 1650) return 1;
      if (rpm <= 4600) return 10;
      if (rpm > 10000) return 40;
      return 20;
    }
    if (rpm <= 1650) return 1;
    if (rpm <= 4600) return 10;
    if (rpm <= 9300) return 20;
    return 40;
  }

  // Exhaust temperature (K) -> stroke color from cool steel through amber exhaust to hot orange-red.
  function egtColor(egtK, running, c) {
    if (!running || !(egtK > 340)) return c.steel;
    var t = clamp((egtK - 450) / 800, 0, 1);
    var r, g, b;
    if (t < 0.65) {
      var u = t / 0.65;
      r = Math.round(135 + (255 - 135) * u);
      g = Math.round(148 + (143 - 148) * u);
      b = Math.round(164 + (38 - 164) * u);
    } else {
      var w = (t - 0.65) / 0.35;
      r = Math.round(255 + (236 - 255) * w);
      g = Math.round(143 + (72 - 143) * w);
      b = Math.round(38 + (58 - 38) * w);
    }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  // Normalize config from either real kernel (src/core/config.js) or stub kernel (src/audio/stub-core.js).
  function normalize(cfg, spec, layouts) {
    cfg = cfg || {};
    spec = spec || {};
    layouts = layouts || (typeof ENGINE_LAYOUTS !== 'undefined' ? ENGINE_LAYOUTS : {});
    var key = cfg.layoutKey || spec.layoutKey || 'i4';
    var lay = layouts[key] || null;
    var n = cfg.n || cfg.cylinders || (cfg.fire && cfg.fire.length) || spec.cylinders || (lay && lay.cylinders) || 4;
    var rawLayout = cfg.layout || (lay && lay.layout) || 'I';
    var isRotary = rawLayout === 'R' || !!(cfg.isRotary || spec.rotary);
    var isW = !isRotary && (key === 'w16' || rawLayout === 'W');
    var layout = isRotary ? 'R' : isW ? 'W' : rawLayout;
    var bankAngle = (lay && typeof lay.bankAngle === 'number') ? lay.bankAngle
      : layout === 'F' ? 180 : layout === 'VR' ? 15 : (layout === 'V' || layout === 'W') ? 90 : 0;

    // Rotary parameters (Wankel epitrochoid R, eccentricity e, housing width, porting)
    var rotary = null;
    if (isRotary) {
      var cr = cfg.rotary || {}, sr = spec.rotary || {};
      var pKind = cr.ports || sr.ports || 'side-peripheral';
      // fallback only when cfg.rotary is absent: the same estimates as src/core/config.js
      var pDef = pKind === 'peripheral' ? { inOpen: 482.5, inClose: 877.5, exOpen: 192.5, exClose: 587.5 }
        : pKind === 'side' ? { inOpen: 543, inClose: 875, exOpen: 220, exClose: 537 }
        : { inOpen: 585, inClose: 860, exOpen: 195, exClose: 588 };
      rotary = {
        rotors: cfg.rotors || sr.rotors || n,
        R_mm: (typeof cr.R === 'number' && cr.R > 0) ? cr.R * 1000 : (sr.R_mm || 105),
        e_mm: (typeof cr.e === 'number' && cr.e > 0) ? cr.e * 1000 : (sr.e_mm || 15),
        width_mm: (typeof cr.width === 'number' && cr.width > 0) ? cr.width * 1000 : (sr.width_mm || 80),
        ports: pKind,
        inOpen: typeof cr.io === 'number' ? cr.io : pDef.inOpen,
        inClose: typeof cr.ic === 'number' ? cr.ic : pDef.inClose,
        exOpen: typeof cr.eo === 'number' ? cr.eo : pDef.exOpen,
        exClose: typeof cr.ec === 'number' ? cr.ec : pDef.exClose
      };
    }

    // Bore, stroke, rod in meters
    var bore = (typeof cfg.bore === 'number' && cfg.bore > 0 && cfg.bore < 1) ? cfg.bore : (spec.bore || 86) / 1000;
    var stroke = (typeof cfg.stroke === 'number' && cfg.stroke > 0 && cfg.stroke < 1) ? cfg.stroke : (spec.stroke || 86) / 1000;
    var rod = (typeof cfg.rod === 'number' && cfg.rod > 0 && cfg.rod < 1) ? cfg.rod : 1.65 * stroke;

    var fire = Array.isArray(cfg.fire) && cfg.fire.length === n ? cfg.fire.slice()
      : (lay && Array.isArray(lay.fire) ? lay.fire.slice() : []);
    var bank = Array.isArray(cfg.bank) && cfg.bank.length === n ? cfg.bank.slice()
      : (lay && Array.isArray(lay.bank) ? lay.bank.slice() : []);
    var fireSpan = isRotary ? 360 : 720;
    while (fire.length < n) fire.push((fireSpan / n) * fire.length);
    while (bank.length < n) bank.push(0);

    // Cam timing
    var cam;
    if (cfg.cam && typeof cfg.cam.ivo === 'number') {
      cam = {
        ivo: cfg.cam.ivo, ivc: cfg.cam.ivc, evo: cfg.cam.evo, evc: cfg.cam.evc,
        nvi: cfg.cam.nvi || 2, nve: cfg.cam.nve || 2,
        durI: cfg.cam.durI || (cfg.cam.ivc - cfg.cam.ivo),
        durE: cfg.cam.durE || (cfg.cam.evc - cfg.cam.evo)
      };
    } else {
      var durI = 248 + (cfg.duration || 0), durE = 244 + (cfg.duration || 0);
      var ovl = cfg.overlap || 0;
      var axI = 110 - ovl / 2, axE = 110 - ovl / 2;
      var ivo = 360 + axI - durI / 2, evo = 360 - axE - durE / 2;
      cam = { ivo: ivo, ivc: ivo + durI, evo: evo, evc: evo + durE, nvi: 2, nve: 2, durI: durI, durE: durE };
    }

    // Intake
    var intakeVariant = (cfg.intake && typeof cfg.intake === 'object') ? (cfg.intake.variant || 'stock')
      : (typeof cfg.intake === 'string' ? cfg.intake : 'stock');
    var throttles = (cfg.intake && typeof cfg.intake === 'object' && cfg.intake.throttles)
      ? cfg.intake.throttles : (spec.throttles === 'individual' ? 'individual' : 'single');

    // Induction
    var indList = Array.isArray(cfg.induction) ? cfg.induction : null;
    var indKind = 'na', turboCount = 0, scKind = null, bov = 'recirc', boostTarget = 0, arrangement = 'single';
    if (indList && indList.length > 0) {
      var u0 = indList[0];
      boostTarget = u0.boost_kPa || 0;
      if (u0.type === 'turbo') {
        indKind = 'turbo';
        turboCount = clamp(Math.round(u0.count || 1), 1, 4);
        bov = u0.bov || 'recirc';
        arrangement = u0.arrangement || (turboCount >= 2 ? 'parallel' : 'single');
      } else if (u0.type === 'supercharger') {
        indKind = 'sc';
        scKind = u0.kind || 'roots';
      }
    } else if (cfg.stub) {
      boostTarget = cfg.boost_kPa || 0;
      if (cfg.turbos > 0) {
        indKind = 'turbo'; turboCount = clamp(Math.round(cfg.turbos), 1, 4);
        arrangement = cfg.turboArrangement || (turboCount >= 2 ? 'parallel' : 'single');
      }
      else if (cfg.blower) { indKind = 'sc'; scKind = cfg.blower; }
    }

    // Exhaust
    var cex = (cfg.exhaust && typeof cfg.exhaust === 'object') ? cfg.exhaust : null;
    var sex = (spec.exhaust && typeof spec.exhaust === 'object') ? spec.exhaust : {};
    var exVariant = (cex && cex.variant) || cfg.variant || 'stock';
    var exHeaders = (cex && cex.headers) || cfg.headers || sex.headers || 'log';
    var exLayout = (cex && cex.layout) || sex.layout || 'single';
    var exCross = (cex && cex.crossover) || sex.crossover || 'none';
    var exScale = (cex && cex.diameterScale) || cfg.diameterScale || 1;
    var groups = (cex && Array.isArray(cex.groups) && cex.groups.length) ? cex.groups : null;
    var b0 = [], b1 = [];
    for (var i = 0; i < n; i++) (bank[i] ? b1 : b0).push(i);
    var twoBanks = b0.length > 0 && b1.length > 0;
    if (!groups) {
      if (twoBanks) groups = [b0, b1];
      else if (exHeaders === 'tri-y' && n === 4) groups = [[0, 3], [1, 2]];
      else if (n === 6) groups = [[0, 1, 2], [3, 4, 5]];
      else if (exHeaders === 'unequal' && n >= 2) groups = [b0.slice(0, n >> 1), b0.slice(n >> 1)];
      else if (turboCount >= 2 && n >= 2) groups = [b0.slice(0, n >> 1), b0.slice(n >> 1)];
      else groups = [b0.slice()];
    }
    var exMerge = (cex && cex.merge) ? cex.merge : (
      exVariant === 'open' || groups.length <= 1 ? 'none'
        : (exHeaders === 'unequal' || exHeaders === 'tri-y' || exLayout === 'single' || (indKind === 'turbo' && turboCount === 1)) ? 'y'
        : exCross !== 'none' ? exCross : 'none'
    );
    var exTips = (cex && typeof cex.tips === 'number') ? cex.tips : (exMerge === 'y' ? 1 : groups.length);

    // Inspect exhaust elements (cat, resonator, muffler) from tail + branches if present
    var hasCat = exVariant === 'stock' || exVariant === 'sport';
    var hasRes = exVariant === 'stock';
    var mufflerKind = exVariant === 'stock' ? 'chambered' : exVariant === 'sport' ? 'absorptive' : null;
    if (cex && (Array.isArray(cex.tail) || Array.isArray(cex.branches))) {
      var elems = (cex.tail || []).slice();
      if (Array.isArray(cex.branches)) for (var bi = 0; bi < cex.branches.length; bi++) elems = elems.concat(cex.branches[bi] || []);
      hasCat = false; hasRes = false; mufflerKind = null;
      for (var ei = 0; ei < elems.length; ei++) {
        if (elems[ei].t === 'cat') hasCat = true;
        else if (elems[ei].t === 'resonator') hasRes = true;
        else if (elems[ei].t === 'muffler') mufflerKind = elems[ei].kind || 'chambered';
      }
    }

    // Representative cylinders for the cross-section end-view
    var sectionCyls = [];
    if (layout === 'I') {
      sectionCyls.push({ idx: 0, ang: 0, ox: 0 });
    } else if (layout === 'VR') {
      var halfVR = (bankAngle / 2) * DEG;
      sectionCyls.push({ idx: 0, ang: -halfVR, ox: -0.44 });
      sectionCyls.push({ idx: Math.min(1, n - 1), ang: halfVR, ox: 0.44 });
    } else if (layout === 'W') {
      // Two VR8 banks at +-46 deg, each with staggered pair (visual spread so all 4 bores stay crisp)
      var halfW = (bankAngle / 2) * DEG, st = 9.5 * DEG;
      var iL0 = b0[0] || 0, iL1 = b0[1] !== undefined ? b0[1] : iL0;
      var iR0 = b1[0] !== undefined ? b1[0] : (n > 1 ? 1 : 0);
      var iR1 = b1[1] !== undefined ? b1[1] : iR0;
      sectionCyls.push({ idx: iL0, ang: -halfW - st, ox: -0.22 });
      sectionCyls.push({ idx: iL1, ang: -halfW + st, ox: 0.22 });
      sectionCyls.push({ idx: iR0, ang: halfW - st, ox: -0.22 });
      sectionCyls.push({ idx: iR1, ang: halfW + st, ox: 0.22 });
    } else {
      // V or F
      var halfA = (bankAngle / 2) * DEG;
      sectionCyls.push({ idx: b0[0] !== undefined ? b0[0] : 0, ang: -halfA, ox: 0 });
      sectionCyls.push({ idx: b1[0] !== undefined ? b1[0] : Math.min(1, n - 1), ang: halfA, ox: 0 });
    }

    return {
      key: key, layout: layout, isRotary: isRotary, cycleDeg: isRotary ? 1080 : 720, rotary: rotary,
      bankAngle: bankAngle, n: n,
      bore: bore, stroke: stroke, rod: rod,
      fire: fire, bank: bank, b0: b0, b1: b1, twoBanks: twoBanks,
      cam: cam,
      intake: { variant: intakeVariant, throttles: throttles },
      ind: { kind: indKind, turboCount: turboCount, scKind: scKind, bov: bov, boost_kPa: boostTarget, arrangement: arrangement },
      ex: { variant: exVariant, headers: exHeaders, layout: exLayout, crossover: exCross, merge: exMerge,
        groups: groups, tips: exTips, scale: exScale, hasCat: hasCat, hasRes: hasRes, mufflerKind: mufflerKind },
      sectionCyls: sectionCyls,
      redline: cfg.redline || spec.redline || 7000
    };
  }

  function fit(canvas) {
    var r = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 320, height: 150 };
    var dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, 2);
    var w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    var g = canvas.getContext('2d');
    if (g && g.setTransform) g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { g: g, w: r.width || 320, h: r.height || 150 };
  }

  function create() {
    var model = normalize({}, {}, {});
    var theta = 24;              // drawn crank angle in degrees (0..720)
    var slowFactor = 1;
    var turboAng = [0, 0, 0, 0]; // radians (up to 4 turbos)
    var blowerAng = 0;           // radians
    var flowPhase = 0;           // 0..1 scrolling phase for gas pulses
    var prevThrottle = 0;
    var bovFlash = 0;            // 0..1 blow-off valve vent puff
    var hasCrankAnchor = false;
    var lastTelCrank = null;
    var anchorCrank = 0;
    var anchorAge = 0;
    var phaseLocked = false;
    var lastTelStamp = null;     // audio_t of the last sample seen
    var snapNext = false;        // set by setConfig: land on the next new sample instead of slewing to it

    function setConfig(cfg, spec, layouts) {
      model = normalize(cfg, spec, layouts);
      // keep the last-seen sample: the old engine's sample still held by the page must not become the snap target
      snapNext = true;
    }

    // lead (s, optional): how long until the newest telemetry sample is heard; missing or non-finite = 0.
    function step(dt, tel, reduced, lead) {
      var t = tel || {};
      var rpm = (typeof t.rpm === 'number' && isFinite(t.rpm) && t.rpm > 0) ? t.rpm : 0;
      var live = !!(t.running || rpm > 30);
      var hasCrank = typeof t.crank_deg === 'number' && isFinite(t.crank_deg);
      var leadS = (typeof lead === 'number' && isFinite(lead)) ? lead : 0;
      var stamp = (typeof t.audio_t === 'number' && isFinite(t.audio_t)) ? t.audio_t : null;
      if (reduced) {
        slowFactor = 1;
        theta = 24;
        bovFlash = 0;
        hasCrankAnchor = false;
        lastTelCrank = null;
        phaseLocked = false;
        return;
      }
      if (!live) {
        slowFactor = 1;
        bovFlash = Math.max(0, bovFlash - dt * 3);
        hasCrankAnchor = false;
        lastTelCrank = null;
        phaseLocked = false;
        return;
      }
      var prevSlow = slowFactor;
      slowFactor = slowFactorFor(rpm, slowFactor);
      // one shaft cycle: 0..1080 for a Wankel (eccentric shaft, telemetry crank_deg too), 0..720 for a 4-stroke piston
      var cyc = model.isRotary ? 1080 : 720;
      // Update the crank anchor whenever a new 30 Hz sample arrives. The anchor is the angle HEARD at that
      // frame: the sample minus the crank travel during its lead (latched here; anchorAge then counts on).
      var justAnchored = false;
      if (hasCrank) {
        var rawCrank = modCyc(t.crank_deg, cyc);
        var isNew = rawCrank !== lastTelCrank || (stamp !== null && stamp !== lastTelStamp);
        if (!hasCrankAnchor || isNew) {
          anchorCrank = modCyc(rawCrank - rpm * 6 * leadS, cyc);
          lastTelCrank = rawCrank;
          lastTelStamp = stamp;
          anchorAge = 0;
          justAnchored = !hasCrankAnchor || snapNext;
          snapNext = false;
          hasCrankAnchor = true;
        } else {
          anchorAge += dt;
        }
      } else {
        hasCrankAnchor = false;
        lastTelCrank = null;
        lastTelStamp = null;
      }

      // Phase-lock smoothly to crank_deg at <= 1800 rpm (slowFactor === 1); switch seamlessly to slow-motion above 1800 rpm.
      // No new sample for ANCHOR_STALE_S: free-run on rpm (unlocked) rather than chase an anchor that no longer moves.
      if (slowFactor === 1 && hasCrank && hasCrankAnchor && anchorAge <= ANCHOR_STALE_S) {
        if (justAnchored) {
          theta = anchorCrank;
        } else {
          var pred = modCyc(theta + rpm * 6 * dt, cyc);
          var target = modCyc(anchorCrank + rpm * 6 * anchorAge, cyc);
          var err = diffCyc(target, pred, cyc);
          var rate = prevSlow > 1 ? 10 : 14;
          var k = 1 - Math.exp(-dt * rate);
          theta = modCyc(pred + err * k, cyc);
        }
        phaseLocked = true;
      } else {
        theta = modCyc(theta + (rpm * 6 / slowFactor) * dt, cyc);
        phaseLocked = false;
      }

      // Turbo wheel integration (scaled proportionally to turbo_rpm so blades spin cleanly without strobing)
      var trpm = Array.isArray(t.turbo_rpm) ? t.turbo_rpm : [];
      for (var i = 0; i < 4; i++) {
        var sp = (trpm[i] !== undefined ? trpm[i] : trpm[0]) || 0;
        if (sp <= 0 && model.ind.kind === 'turbo') sp = rpm * 8; // fallback when stub/idle has 0
        var visRadS = clamp(sp / 4200, 0, 34); // smooth visual spin proportional to shaft speed
        turboAng[i] = (turboAng[i] + visRadS * dt) % TWO_PI;
      }

      // Supercharger rotor integration (belt-driven from crank, scaled by slowFactor)
      var brpm = (typeof t.blower_rpm === 'number' && t.blower_rpm > 0) ? t.blower_rpm : rpm * 1.9;
      blowerAng = (blowerAng + (brpm * TWO_PI / 60 / slowFactor) * dt) % TWO_PI;

      // Exhaust & intake pulse flow phase
      flowPhase = (flowPhase + clamp(rpm / 2200, 0.25, 3.2) * dt) % 1;

      // BOV puff detection on rapid throttle lift under boost
      var thr = typeof t.throttle === 'number' ? t.throttle : (t.pedal || 0);
      var boost = typeof t.boost_kPa === 'number' ? t.boost_kPa : 0;
      if (model.ind.kind === 'turbo' && model.ind.bov !== 'none' && prevThrottle - thr > 0.18 && boost > 12) {
        bovFlash = 1;
      } else {
        bovFlash = Math.max(0, bovFlash - dt * 2.6);
      }
      prevThrottle = thr;
    }

    function meta(tel, reduced) {
      var t = tel || {};
      var rpm = (typeof t.rpm === 'number' && isFinite(t.rpm)) ? t.rpm : 0;
      var live = !!(t.running || rpm > 30);
      if (reduced) return { factor: 1, mode: 'static', text: tr('view.static') };
      if (!live) return { factor: 1, mode: 'stopped', text: tr('view.stopped') };
      if (slowFactor > 1) return { factor: slowFactor, mode: 'slow', text: tr('view.slowmo', { n: slowFactor }) };
      return { factor: 1, mode: 'realtime', text: tr('view.realtime') };
    }

    // ---- Wankel Rotary unit helper (epitrochoid housing + spinning Reuleaux triangular rotor + 3-chamber gas fills) ----
    function drawWankelUnit(g, cx, cy, scale, phDeg, rot, t, live, c, detailed) {
      var R = rot.R_mm, e = rot.e_mm;
      var throttle = typeof t.throttle === 'number' ? t.throttle : (t.pedal || 0);
      var boost = typeof t.boost_kPa === 'number' ? t.boost_kPa : 0;
      var fuelCut = !!t.fuelCut, limiter = !!t.limiter;

      // Exact epitrochoid transform: math (mx, my) -> canvas (cx + my*scale, cy - mx*scale)
      // Orientations: right pinch = Firing TDC (dual spark plugs), bottom lobe = Power, left pinch = Ports, top lobe = Intake.
      function epiPt(a) {
        var mx = R * Math.cos(a) + e * Math.cos(3 * a);
        var my = R * Math.sin(a) + e * Math.sin(3 * a);
        return [cx + my * scale, cy - mx * scale];
      }

      // Eccentric shaft angle phiS = (phDeg + 90) deg; rotor angle phiR = phiS / 3
      var phiS = (phDeg + 90) * DEG;
      var phiR = phiS / 3;
      var rcx = cx + (e * Math.sin(phiS)) * scale;
      var rcy = cy - (e * Math.cos(phiS)) * scale;

      // 3 apexes on the epitrochoid wall
      var alphas = [phiR, phiR + TWO_PI / 3, phiR + 2 * TWO_PI / 3];
      var apex = [epiPt(alphas[0]), epiPt(alphas[1]), epiPt(alphas[2])];

      // 1. Epitrochoid housing interior backdrop
      var nSeg = detailed ? 64 : 36;
      g.beginPath();
      for (var s = 0; s <= nSeg; s++) {
        var pt = epiPt((s / nSeg) * TWO_PI);
        if (s === 0) g.moveTo(pt[0], pt[1]); else g.lineTo(pt[0], pt[1]);
      }
      g.closePath();
      g.fillStyle = c.inset;
      g.fill();

      // 2. Three working chambers between consecutive apexes (each spaced 360 deg on the 1080 deg shaft cycle)
      var maxFlame = 0, inGlow = 0, exGlow = 0;
      var bowFrac = 0.16;
      for (var k = 0; k < 3; k++) {
        var cph = mod1080(phDeg + k * 360);
        var fl = (live && !fuelCut) ? flameIntensity(cph) * (0.45 + 0.55 * clamp(throttle + boost / 160, 0, 1)) : 0;
        if (limiter && (Math.floor(theta / 45) % 2 === 0)) fl *= 0.15;
        if (fl > maxFlame) maxFlame = fl;
        var pIn = portOpen(cph, rot.inOpen, rot.inClose);
        var pEx = portOpen(cph, rot.exOpen, rot.exClose);
        if (pIn > inGlow) inGlow = pIn;
        if (pEx > exGlow) exGlow = pEx;

        var fillCol = null;
        if (fl > 0.03) {
          fillCol = 'rgba(255,155,48,' + (0.82 * fl).toFixed(2) + ')';
        } else if (live && cph >= 540 && cph <= 840) {
          var aIn = 0.14 + 0.18 * clamp((t.map_kPa || 55) / 160, 0.1, 1);
          fillCol = 'rgba(94,176,240,' + aIn.toFixed(2) + ')';
        } else if (live && cph >= 240 && cph <= 540) {
          fillCol = 'rgba(255,143,38,0.16)';
        }
        if (fillCol) {
          var a0 = alphas[k], a1 = alphas[(k + 1) % 3];
          if (a1 < a0) a1 += TWO_PI;
          var p0 = apex[k], p1 = apex[(k + 1) % 3];
          var midX = 0.5 * (p0[0] + p1[0]), midY = 0.5 * (p0[1] + p1[1]);
          var outX = midX - rcx, outY = midY - rcy;
          var outL = Math.hypot(outX, outY) || 1;
          var ctrlX = midX + (outX / outL) * (R * scale * bowFrac);
          var ctrlY = midY + (outY / outL) * (R * scale * bowFrac);
          var arcSteps = detailed ? 12 : 8;
          g.beginPath();
          for (var j = 0; j <= arcSteps; j++) {
            var ap = epiPt(a0 + (a1 - a0) * (j / arcSteps));
            if (j === 0) g.moveTo(ap[0], ap[1]); else g.lineTo(ap[0], ap[1]);
          }
          g.quadraticCurveTo(ctrlX, ctrlY, p0[0], p0[1]);
          g.closePath();
          g.fillStyle = fillCol;
          g.fill();
        }
      }

      // 3. Epitrochoid housing wall outline
      g.beginPath();
      for (var s2 = 0; s2 <= nSeg; s2++) {
        var pt2 = epiPt((s2 / nSeg) * TWO_PI);
        if (s2 === 0) g.moveTo(pt2[0], pt2[1]); else g.lineTo(pt2[0], pt2[1]);
      }
      g.closePath();
      g.strokeStyle = maxFlame > 0.4 ? c.exhaust : c.steel;
      g.lineWidth = detailed ? 1.6 : 1.1;
      g.stroke();

      // 4. Intake (upper-left) & Exhaust (lower-left) ports + dual spark plugs (right waist)
      var pinchR = (R - e) * scale;
      if (detailed) {
        var isSideIn = rot.ports === 'side' || rot.ports === 'side-peripheral';
        var isSideEx = rot.ports === 'side';
        // Intake port (upper-left)
        // the rotor turns clockwise here (apex angle grows with the shaft): a face passes the exhaust port (lower left,
        // after the power lobe) before the overlap pinch, then the intake port (upper left)
        var inPt = epiPt(1.78 * Math.PI);
        var exPt = epiPt(1.22 * Math.PI);
        g.strokeStyle = (live && inGlow > 0.08) ? c.intake : 'rgba(94,176,240,0.45)';
        g.fillStyle = (live && inGlow > 0.08) ? 'rgba(94,176,240,0.55)' : 'rgba(94,176,240,0.16)';
        g.lineWidth = (live && inGlow > 0.08) ? 2.0 : 1.2;
        if (isSideIn) {
          g.beginPath(); g.ellipse ? g.ellipse(inPt[0] + 6, inPt[1] - 2, 3.6, 2.2, 0.4, 0, TWO_PI) : g.arc(inPt[0] + 6, inPt[1] - 2, 2.8, 0, TWO_PI);
          g.fill(); g.stroke();
        } else {
          g.beginPath(); g.moveTo(inPt[0] - 8, inPt[1] + 3); g.lineTo(inPt[0] + 1, inPt[1] - 1); g.stroke();
        }
        // Exhaust port (lower-left)
        g.strokeStyle = (live && exGlow > 0.08) ? c.exhaust : 'rgba(255,143,38,0.45)';
        g.fillStyle = (live && exGlow > 0.08) ? 'rgba(255,143,38,0.55)' : 'rgba(255,143,38,0.16)';
        g.lineWidth = (live && exGlow > 0.08) ? 2.0 : 1.2;
        if (isSideEx) {
          g.beginPath(); g.ellipse ? g.ellipse(exPt[0] + 6, exPt[1] + 2, 3.6, 2.2, -0.4, 0, TWO_PI) : g.arc(exPt[0] + 6, exPt[1] + 2, 2.8, 0, TWO_PI);
          g.fill(); g.stroke();
        } else {
          g.beginPath(); g.moveTo(exPt[0] - 8, exPt[1] - 3); g.lineTo(exPt[0] + 1, exPt[1] + 1); g.stroke();
        }
        // Dual spark plugs on right pinch (leading & trailing)
        var spCol = maxFlame > 0.25 ? '#fff7dc' : c.steel;
        g.strokeStyle = spCol;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(cx + pinchR - 2, cy - 6); g.lineTo(cx + pinchR + 6, cy - 6);
        g.moveTo(cx + pinchR - 2, cy + 6); g.lineTo(cx + pinchR + 6, cy + 6);
        g.stroke();
      }

      // 5. Reuleaux triangular rotor body (curved flanks)
      g.beginPath();
      g.moveTo(apex[0][0], apex[0][1]);
      for (var rk = 0; rk < 3; rk++) {
        var rp0 = apex[rk], rp1 = apex[(rk + 1) % 3];
        var rmx = 0.5 * (rp0[0] + rp1[0]), rmy = 0.5 * (rp0[1] + rp1[1]);
        var rox = rmx - rcx, roy = rmy - rcy;
        var rol = Math.hypot(rox, roy) || 1;
        g.quadraticCurveTo(rmx + (rox / rol) * (R * scale * bowFrac), rmy + (roy / rol) * (R * scale * bowFrac), rp1[0], rp1[1]);
      }
      g.closePath();
      g.fillStyle = c.plate;
      g.fill();
      g.strokeStyle = c.ink;
      g.lineWidth = detailed ? 1.3 : 1.0;
      g.stroke();

      // 6. Apex seals (3 glowing tips)
      var sealR = detailed ? 1.8 : 1.1;
      g.fillStyle = c.exhaust;
      for (var ak = 0; ak < 3; ak++) {
        g.beginPath();
        g.arc(apex[ak][0], apex[ak][1], sealR, 0, TWO_PI);
        g.fill();
      }

      // 7. Rotor internal gear ring + eccentric journal & shaft center
      var gearR = Math.max(3, R * scale * 0.28);
      g.beginPath();
      g.arc(rcx, rcy, gearR, 0, TWO_PI);
      g.fillStyle = c.inset;
      g.fill();
      g.strokeStyle = c.steel;
      g.lineWidth = detailed ? 1.0 : 0.8;
      g.stroke();

      g.beginPath();
      g.arc(cx, cy, Math.max(1.8, e * scale * 0.45), 0, TWO_PI);
      g.fillStyle = c.ink;
      g.fill();

      return { maxFlame: maxFlame, inGlow: inGlow, exGlow: exGlow };
    }

    function drawRotarySection(g, x, y, w, h, t, live, c) {
      var m = model, rot = m.rotary;
      var fuelCut = !!t.fuelCut, limiter = !!t.limiter;
      var cx = x + w * 0.5, cy = y + h * 0.52;
      var maxSpanY = rot.R_mm + rot.e_mm;
      var maxSpanX = rot.R_mm - rot.e_mm + 16;
      var scale = Math.min((h * 0.41) / maxSpanY, (w * 0.40) / maxSpanX);
      var ph0 = mod1080(theta - m.fire[0]);

      drawWankelUnit(g, cx, cy, scale, ph0, rot, t, live, c, true);

      // Layout badge (top-left of zone 1)
      g.fillStyle = c.ink;
      g.font = '600 11px ' + FL;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText('R' + m.n, x + 5, y + 3);
      // R x e x width micro-caption
      g.fillStyle = c.steel;
      g.font = '9px ' + FM;
      g.fillText(Math.round(rot.R_mm) + '×' + Math.round(rot.e_mm) + '×' + Math.round(rot.width_mm), x + 5, y + h - 12);

      if (limiter || fuelCut) {
        g.fillStyle = limiter ? c.redline : c.exhaust;
        g.font = '600 9px ' + FL;
        g.textAlign = 'right';
        g.textBaseline = 'top';
        g.fillText(limiter ? tr('view.lim') : tr('view.cut'), x + w - 4, y + 4);
      }
    }

    // ---- Zone 1: End-view cross-section (crank, rods, pistons, valves, combustion; or Wankel rotary) ----
    function drawSection(g, x, y, w, h, t, live, c, reduced) {
      if (model.isRotary) { drawRotarySection(g, x, y, w, h, t, live, c); return; }
      var m = model, cyls = m.sectionCyls;
      var B = m.bore, S = m.stroke, L = m.rod, R = S * 0.5;
      var maxReach = R + L + B * 0.58; // wrist pin at TDC + crown + chamber + head

      // Determine crank center and scale per layout geometry
      var cx, cy, scale;
      if (m.layout === 'F') {
        cx = x + w * 0.5;
        cy = y + h * 0.54;
        scale = Math.min((w * 0.45) / maxReach, (h * 0.36) / (B * 0.9 + R));
      } else if (m.layout === 'I' || m.layout === 'VR') {
        cx = x + w * 0.5;
        cy = y + h * 0.72;
        var spanY = maxReach + R * 1.35;
        scale = Math.min((h * 0.80) / spanY, (w * 0.48) / (m.layout === 'VR' ? B * 2.4 : B * 1.45));
      } else {
        // V or W
        var maxAng = 0;
        for (var k = 0; k < cyls.length; k++) maxAng = Math.max(maxAng, Math.abs(cyls[k].ang));
        var sinM = Math.sin(maxAng), cosM = Math.cos(maxAng);
        var halfW = Math.max(0.55 * maxReach, maxReach * sinM + B * 0.72);
        var topH = Math.max(0.45 * maxReach, maxReach * cosM + B * 0.72);
        var botH = R * 1.35;
        cx = x + w * 0.5;
        scale = Math.min((w * 0.45) / halfW, (h * 0.80) / (topH + botH));
        cy = y + h * 0.52 + (topH - botH) * 0.44 * scale;
      }

      var rPx = R * scale, lPx = L * scale, bPx = B * scale * (m.layout === 'W' ? 0.68 : m.layout === 'VR' ? 0.84 : 1);
      var halfB = bPx * 0.5;
      var pistonH = Math.max(6, Math.min(bPx * 0.52, rPx * 1.05));
      var tdcPin = rPx + lPx;
      var bdcPin = lPx - rPx;
      var cylTop = tdcPin + pistonH * 0.52 + Math.max(5, rPx * 0.38);
      var cylBot = Math.max(rPx * 1.12, bdcPin - pistonH * 0.45);
      var throttle = typeof t.throttle === 'number' ? t.throttle : (t.pedal || 0);
      var boost = typeof t.boost_kPa === 'number' ? t.boost_kPa : 0;
      var fuelCut = !!t.fuelCut, limiter = !!t.limiter;

      // Crankcase housing circle
      g.beginPath();
      g.arc(cx, cy, Math.max(10, rPx * 1.42), 0, TWO_PI);
      g.fillStyle = 'rgba(255,255,255,0.025)';
      g.fill();
      g.lineWidth = 1;
      g.strokeStyle = c.rule;
      g.stroke();

      // VR6 unified cross-flow head cap
      if (m.layout === 'VR') {
        g.save();
        g.translate(cx, cy);
        var vrW = Math.sin(7.5 * DEG) * cylTop * 2 + bPx * 2.15;
        g.fillStyle = 'rgba(135,148,164,0.08)';
        g.strokeStyle = c.rule;
        g.lineWidth = 1;
        g.fillRect(-vrW * 0.5, -cylTop - 5, vrW, 8);
        g.strokeRect(-vrW * 0.5, -cylTop - 5, vrW, 8);
        g.restore();
      }

      // Draw cylinder bores, chambers, valves, pistons, and rods
      var rodPins = [];
      for (var i = 0; i < cyls.length; i++) {
        var sc = cyls[i], idx = sc.idx, ang = sc.ang, oxPx = (sc.ox || 0) * bPx;
        var ph = mod720(theta - m.fire[idx]);
        var aRad = (ph % 360) * DEG;
        var sinA = Math.sin(aRad), cosA = Math.cos(aRad);
        var pinDist = rPx * cosA + Math.sqrt(Math.max(1, lPx * lPx - rPx * rPx * sinA * sinA));
        var crkLocalX = rPx * sinA, crkLocalY = -rPx * cosA;
        var liftI = valveLift(ph, m.cam.ivo, m.cam.ivc);
        var liftE = valveLift(ph, m.cam.evo, m.cam.evc);
        var fl = (live && !fuelCut) ? flameIntensity(ph) * (0.45 + 0.55 * clamp(throttle + boost / 160, 0, 1)) : 0;
        if (limiter && (Math.floor(theta / 45) % 2 === 0)) fl *= 0.15;
        var isIntakeStroke = ph >= 350 && ph <= 560;
        var isExStroke = ph >= 150 && ph <= 365;

        g.save();
        g.translate(cx, cy);
        g.rotate(ang);

        // Cylinder bore backdrop (offset by oxPx for staggered VR / W banks)
        g.fillStyle = c.inset;
        g.fillRect(oxPx - halfB, -cylTop, bPx, cylTop - cylBot);

        // Chamber gas tint (intake charge / combustion flame / exhaust gas)
        var crownY = -(pinDist + pistonH * 0.48);
        var chamberH = Math.max(2, crownY - (-cylTop));
        if (fl > 0.03) {
          var grad = g.createLinearGradient ? g.createLinearGradient(oxPx, -cylTop, oxPx, crownY) : null;
          if (grad && grad.addColorStop) {
            grad.addColorStop(0, 'rgba(255,244,210,' + (0.85 * fl).toFixed(2) + ')');
            grad.addColorStop(0.55, 'rgba(255,143,38,' + (0.72 * fl).toFixed(2) + ')');
            grad.addColorStop(1, 'rgba(236,61,77,' + (0.25 * fl).toFixed(2) + ')');
            g.fillStyle = grad;
          } else {
            g.fillStyle = 'rgba(255,143,38,' + (0.75 * fl).toFixed(2) + ')';
          }
          g.fillRect(oxPx - halfB + 1, -cylTop + 1, bPx - 2, chamberH - 1);
        } else if (live && isIntakeStroke) {
          var alphaIn = 0.12 + 0.18 * clamp((t.map_kPa || 50) / 160, 0.1, 1);
          g.fillStyle = 'rgba(94,176,240,' + alphaIn.toFixed(2) + ')';
          g.fillRect(oxPx - halfB + 1, -cylTop + 1, bPx - 2, chamberH - 1);
        } else if (live && isExStroke) {
          g.fillStyle = 'rgba(255,143,38,0.14)';
          g.fillRect(oxPx - halfB + 1, -cylTop + 1, bPx - 2, chamberH - 1);
        }

        // Cylinder walls and head roof
        g.strokeStyle = c.steel;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(oxPx - halfB, -cylBot);
        g.lineTo(oxPx - halfB, -cylTop);
        g.lineTo(oxPx + halfB, -cylTop);
        g.lineTo(oxPx + halfB, -cylBot);
        g.stroke();

        // Spark plug / glow tip at chamber center
        g.strokeStyle = fl > 0.25 ? '#fff7dc' : c.steel;
        g.lineWidth = 1.4;
        g.beginPath();
        g.moveTo(oxPx, -cylTop - 4);
        g.lineTo(oxPx, -cylTop + 2.5);
        g.stroke();

        // Intake & exhaust valves (V/W: intake inside the V valley, exhaust outside; I/VR/F: intake left/top, exhaust right/bottom)
        var inSide = (m.layout === 'V' || m.layout === 'W') ? (ang < 0 ? 1 : -1)
          : (m.layout === 'F' ? (ang < 0 ? 1 : -1) : -1);
        var exSide = -inSide;
        var vOff = halfB * 0.46;
        var vMaxLift = Math.max(3, Math.min(7, rPx * 0.28));
        var vHeadW = Math.max(4, bPx * 0.26);

        // Intake port stub + valve
        var ivY = -cylTop + liftI * vMaxLift;
        g.strokeStyle = liftI > 0.05 ? c.intake : c.steel;
        g.lineWidth = liftI > 0.05 ? 1.8 : 1.1;
        g.beginPath();
        g.moveTo(oxPx + inSide * vOff, -cylTop - 5);
        g.lineTo(oxPx + inSide * vOff, ivY);
        g.moveTo(oxPx + inSide * vOff - vHeadW * 0.5, ivY);
        g.lineTo(oxPx + inSide * vOff + vHeadW * 0.5, ivY);
        g.stroke();

        // Exhaust port stub + valve
        var evY = -cylTop + liftE * vMaxLift;
        g.strokeStyle = liftE > 0.05 ? c.exhaust : c.steel;
        g.lineWidth = liftE > 0.05 ? 1.8 : 1.1;
        g.beginPath();
        g.moveTo(oxPx + exSide * vOff, -cylTop - 5);
        g.lineTo(oxPx + exSide * vOff, evY);
        g.moveTo(oxPx + exSide * vOff - vHeadW * 0.5, evY);
        g.lineTo(oxPx + exSide * vOff + vHeadW * 0.5, evY);
        g.stroke();

        // Connecting rod
        g.strokeStyle = c.steel;
        g.lineWidth = Math.max(1.8, bPx * 0.11);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(crkLocalX, crkLocalY);
        g.lineTo(oxPx, -pinDist);
        g.stroke();

        // Piston body + rings + wrist pin
        var pW = Math.max(6, bPx - 2.4);
        g.fillStyle = c.plate;
        g.strokeStyle = c.ink;
        g.lineWidth = 1.2;
        g.fillRect(oxPx - pW * 0.5, crownY, pW, pistonH);
        g.strokeRect(oxPx - pW * 0.5, crownY, pW, pistonH);
        // Compression rings
        g.strokeStyle = c.steel;
        g.lineWidth = 0.8;
        g.beginPath();
        g.moveTo(oxPx - pW * 0.45, crownY + 2.2); g.lineTo(oxPx + pW * 0.45, crownY + 2.2);
        if (pistonH > 8) { g.moveTo(oxPx - pW * 0.45, crownY + 4.2); g.lineTo(oxPx + pW * 0.45, crownY + 4.2); }
        g.stroke();
        // Wrist pin
        g.beginPath();
        g.arc(oxPx, -pinDist, Math.max(1.5, bPx * 0.07), 0, TWO_PI);
        g.fillStyle = c.ink;
        g.fill();

        // Crankpin transformed to world coords for final draw on top
        var cosG = Math.cos(ang), sinG = Math.sin(ang);
        rodPins.push({
          x: cx + crkLocalX * cosG - crkLocalY * sinG,
          y: cy + crkLocalX * sinG + crkLocalY * cosG
        });

        g.restore();
      }

      // Crankshaft web + counterweight + crankpins + main journal
      var baseRad = (theta % 360) * DEG;
      g.save();
      g.translate(cx, cy);
      g.rotate(baseRad);
      // Counterweight opposite throw
      g.beginPath();
      g.arc(0, 0, Math.max(5, rPx * 0.95), Math.PI * 0.22, Math.PI * 0.78);
      g.lineTo(0, 0);
      g.closePath();
      g.fillStyle = 'rgba(135,148,164,0.28)';
      g.fill();
      g.strokeStyle = c.steel;
      g.lineWidth = 1;
      g.stroke();
      g.restore();

      for (var p = 0; p < rodPins.length; p++) {
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(rodPins[p].x, rodPins[p].y);
        g.strokeStyle = c.ink;
        g.lineWidth = Math.max(2, rPx * 0.22);
        g.lineCap = 'round';
        g.stroke();
        g.beginPath();
        g.arc(rodPins[p].x, rodPins[p].y, Math.max(2.2, rPx * 0.24), 0, TWO_PI);
        g.fillStyle = c.exhaust;
        g.fill();
      }
      g.beginPath();
      g.arc(cx, cy, Math.max(2.5, rPx * 0.26), 0, TWO_PI);
      g.fillStyle = c.inset;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = c.ink;
      g.stroke();

      // Layout badge (top-left of zone 1)
      var tag = m.layout === 'W' ? 'W16'
        : m.layout === 'VR' ? 'VR' + m.n
        : m.layout === 'F' ? 'F' + m.n
        : m.layout === 'V' ? 'V' + m.n + ' ' + m.bankAngle + '°'
        : 'I' + m.n;
      g.fillStyle = c.ink;
      g.font = '600 11px ' + FL;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      g.fillText(tag, x + 5, y + 3);
      // Bore x Stroke micro-caption
      g.fillStyle = c.steel;
      g.font = '9px ' + FM;
      g.fillText(Math.round(B * 1000) + '×' + Math.round(S * 1000), x + 5, y + h - 12);

      // Fuel cut / limiter callout in cross-section
      if (limiter || fuelCut) {
        g.fillStyle = limiter ? c.redline : c.exhaust;
        g.font = '600 9px ' + FL;
        g.textAlign = 'right';
        g.textBaseline = 'top';
        g.fillText(limiter ? tr('view.lim') : tr('view.cut'), x + w - 4, y + 4);
      }
    }

    // ---- Zone 2: Intake schematic + All-cylinder bank strip (1..n) ----
    function drawBankAndIntake(g, x, y, w, h, t, live, c) {
      var m = model, n = m.n;
      var throttle = typeof t.throttle === 'number' ? t.throttle : (t.pedal || 0);
      var map = typeof t.map_kPa === 'number' ? t.map_kPa : 101.3;
      var boost = typeof t.boost_kPa === 'number' ? t.boost_kPa : 0;
      var fuelCut = !!t.fuelCut, limiter = !!t.limiter;

      // Top band: intake schematic (26% of height, min 24px max 38px)
      var inH = clamp(h * 0.27, 24, 38);
      var inY = y + 3;
      var bankY = inY + inH + 4;
      var bankH = Math.max(36, y + h - bankY - 4);

      drawIntakeHeader(g, x + 4, inY, w - 8, inH, throttle, map, boost, live, c);

      if (m.isRotary) {
        var rot = m.rotary;
        var padX = 6, gap = n > 3 ? 4 : 8;
        var availW = w - padX * 2;
        var cellW = Math.min(58, (availW - gap * (n - 1)) / n);
        var totalW = n * cellW + (n - 1) * gap;
        var startX = x + (w - totalW) * 0.5;
        var unitH = Math.max(24, bankH - 18);
        var uScale = Math.min((unitH * 0.44) / (rot.R_mm + rot.e_mm), (cellW * 0.44) / (rot.R_mm + rot.e_mm));
        var uCy = bankY + 6 + unitH * 0.5;
        for (var ri = 0; ri < n; ri++) {
          var uCx = startX + ri * (cellW + gap) + cellW * 0.5;
          var rph = mod1080(theta - m.fire[ri]);
          var st = drawWankelUnit(g, uCx, uCy, uScale, rph, rot, t, live, c, false);
          // Port status bars above each rotor (left = intake blue, right = exhaust amber)
          var barW = Math.max(4, cellW * 0.26);
          g.fillStyle = (live && st.inGlow > 0.08) ? c.intake : 'rgba(94,176,240,0.22)';
          g.fillRect(uCx - barW - 1.5, bankY + 1, barW, 3);
          g.fillStyle = (live && st.exGlow > 0.08) ? c.exhaust : 'rgba(255,143,38,0.22)';
          g.fillRect(uCx + 1.5, bankY + 1, barW, 3);
          // Rotor index (1-based)
          g.fillStyle = st.maxFlame > 0.35 ? c.exhaust : c.steel;
          g.font = '9px ' + FM;
          g.textAlign = 'center';
          g.textBaseline = 'top';
          g.fillText('R' + (ri + 1), uCx, bankY + unitH + 6);
        }
        return;
      }

      // Cylinder rows: 1 row for I / VR, 2 rows for V / F / W
      var rows = [];
      if (m.twoBanks) {
        rows.push(m.b0);
        rows.push(m.b1);
      } else {
        var all = [];
        for (var i = 0; i < n; i++) all.push(i);
        rows.push(all);
      }

      var nRows = rows.length;
      var rowGap = nRows > 1 ? 5 : 0;
      var rowH = (bankH - rowGap * (nRows - 1)) / nRows;
      var ratioBS = clamp(m.bore / m.stroke, 0.72, 1.35);

      for (var r = 0; r < nRows; r++) {
        var list = rows[r], cnt = list.length;
        var ry = bankY + r * (rowH + rowGap);
        var padX = 5;
        var availW = w - padX * 2;
        var gap = cnt > 6 ? 2 : 4;
        var cellW = Math.min(34, (availW - gap * (cnt - 1)) / cnt);
        var totalW = cnt * cellW + (cnt - 1) * gap;
        var startX = x + (w - totalW) * 0.5;

        for (var j = 0; j < cnt; j++) {
          var ci = list[j];
          var ph = mod720(theta - m.fire[ci]);
          var aRad = (ph % 360) * DEG;
          var posNorm = 0.5 * (1 - Math.cos(aRad)); // 0 = TDC, 1 = BDC
          var liftI = valveLift(ph, m.cam.ivo, m.cam.ivc);
          var liftE = valveLift(ph, m.cam.evo, m.cam.evc);
          var fl = (live && !fuelCut) ? flameIntensity(ph) * (0.45 + 0.55 * clamp(throttle + boost / 160, 0, 1)) : 0;
          if (limiter && (Math.floor(theta / 45) % 2 === 0)) fl *= 0.15;

          // VR6 and W16 staggered offset (kept compact so cylinder numbers stay inside the canvas)
          var maxStag = (m.layout === 'VR' || m.layout === 'W') ? Math.min(2.5, rowH * 0.06) : 0;
          var stagger = maxStag ? (j % 2 === 0 ? -maxStag : maxStag) : 0;
          var cx0 = startX + j * (cellW + gap);
          var boreW = clamp(cellW * (0.76 + 0.12 * (ratioBS - 1)), Math.min(cellW - 1, 7), cellW - 1);
          var bx = cx0 + (cellW - boreW) * 0.5;
          var topPad = 5 + maxStag;
          var lblPad = 10 + maxStag;
          var by = ry + topPad + stagger;
          var bh = Math.max(14, rowH - topPad - lblPad);

          // Valve indicator bars on top of bore (left = intake blue, right = exhaust amber)
          var vBarW = Math.max(2, boreW * 0.36);
          var vBarH = 3;
          g.fillStyle = liftI > 0.05 ? c.intake : 'rgba(94,176,240,0.22)';
          g.fillRect(bx + 0.5, by - vBarH - 1 + liftI * 2.5, vBarW, vBarH);
          g.fillStyle = liftE > 0.05 ? c.exhaust : 'rgba(255,143,38,0.22)';
          g.fillRect(bx + boreW - vBarW - 0.5, by - vBarH - 1 + liftE * 2.5, vBarW, vBarH);

          // Bore box
          g.fillStyle = c.inset;
          g.fillRect(bx, by, boreW, bh);

          // Piston travel inside mini-bore
          var pH = Math.max(4, bh * 0.26);
          var travel = bh - pH - 4;
          var py = by + 3 + posNorm * travel;

          // Chamber fill
          if (fl > 0.03) {
            g.fillStyle = 'rgba(255,160,55,' + (0.85 * fl).toFixed(2) + ')';
            g.fillRect(bx + 1, by + 1, boreW - 2, Math.max(2, py - by - 1));
          } else if (live && ph >= 350 && ph <= 560) {
            g.fillStyle = 'rgba(94,176,240,0.24)';
            g.fillRect(bx + 1, by + 1, boreW - 2, Math.max(2, py - by - 1));
          } else if (live && ph >= 150 && ph <= 365) {
            g.fillStyle = 'rgba(255,143,38,0.16)';
            g.fillRect(bx + 1, by + 1, boreW - 2, Math.max(2, py - by - 1));
          }

          // Piston block
          g.fillStyle = fl > 0.35 ? c.ink : c.plate;
          g.fillRect(bx + 1, py, boreW - 2, pH);
          g.strokeStyle = c.ink;
          g.lineWidth = 0.9;
          g.strokeRect(bx + 1, py, boreW - 2, pH);

          // Bore outline
          g.strokeStyle = fl > 0.35 ? c.exhaust : c.rule;
          g.lineWidth = fl > 0.35 ? 1.3 : 1;
          g.strokeRect(bx, by, boreW, bh);

          // Cylinder number (1-based)
          if (cellW >= 10) {
            g.fillStyle = fl > 0.35 ? c.exhaust : c.steel;
            g.font = (cnt > 8 ? '8px ' : '9px ') + FM;
            g.textAlign = 'center';
            g.textBaseline = 'top';
            g.fillText(String(ci + 1), cx0 + cellW * 0.5, by + bh + 1);
          }
        }
      }
    }

    function drawIntakeHeader(g, x, y, w, h, throttle, map, boost, live, c) {
      var m = model;
      var inVariant = m.intake.variant;
      var isITB = inVariant === 'itb' || m.intake.throttles === 'individual';
      var airAlpha = live ? clamp(0.28 + (map / 220) * 0.65, 0.25, 0.95) : 0.35;
      var inStroke = boost > 8 ? c.intake : 'rgba(94,176,240,' + airAlpha.toFixed(2) + ')';
      var midY = y + h * 0.55;

      // Label
      g.fillStyle = c.intake;
      g.font = '600 9px ' + FL;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      var lbl = tr('view.in') + ' · ' + tr('o.intake.' + inVariant);
      g.fillText(lbl, x + 2, y);

      if (isITB) {
        // Individual velocity stacks + individual throttle plates rotating with live throttle
        var stacks = Math.min(m.n, 8);
        var sw = Math.min(20, (w - 12) / stacks);
        var sx0 = x + (w - stacks * sw) * 0.5;
        var ang = (1 - clamp(throttle, 0, 1)) * (Math.PI * 0.45);
        for (var i = 0; i < stacks; i++) {
          var sx = sx0 + i * sw + sw * 0.5;
          // Trumpet flare
          g.strokeStyle = inStroke;
          g.lineWidth = 1.2;
          g.beginPath();
          g.moveTo(sx - sw * 0.34, y + 11);
          g.quadraticCurveTo(sx - sw * 0.2, y + 15, sx - sw * 0.2, y + h - 2);
          g.moveTo(sx + sw * 0.34, y + 11);
          g.quadraticCurveTo(sx + sw * 0.2, y + 15, sx + sw * 0.2, y + h - 2);
          g.stroke();
          // Butterfly plate
          var bl = sw * 0.22;
          g.strokeStyle = c.ink;
          g.lineWidth = 1.3;
          g.beginPath();
          g.moveTo(sx - Math.cos(ang) * bl, y + h - 6 - Math.sin(ang) * bl);
          g.lineTo(sx + Math.cos(ang) * bl, y + h - 6 + Math.sin(ang) * bl);
          g.stroke();
        }
        return;
      }

      // Filter / Airbox (left) -> Throttle Body (center-left) -> Plenum + runners (right)
      var fx = x + 4, fy = y + 12, fh = Math.max(10, h - 14);
      var fW = Math.min(26, w * 0.17);
      if (inVariant === 'open') {
        // Conical open filter
        g.beginPath();
        g.moveTo(fx, fy + 2);
        g.lineTo(fx + fW, fy);
        g.lineTo(fx + fW, fy + fh);
        g.lineTo(fx, fy + fh - 2);
        g.closePath();
        g.fillStyle = 'rgba(94,176,240,0.12)';
        g.fill();
        g.strokeStyle = inStroke;
        g.lineWidth = 1.2;
        g.stroke();
        // Pleats
        g.beginPath();
        for (var pl = 0.25; pl < 0.95; pl += 0.25) {
          g.moveTo(fx + fW * pl, fy + 1);
          g.lineTo(fx + fW * pl, fy + fh - 1);
        }
        g.strokeStyle = 'rgba(94,176,240,0.45)';
        g.lineWidth = 0.8;
        g.stroke();
      } else {
        // Stock airbox + snorkel
        g.fillStyle = 'rgba(94,176,240,0.08)';
        g.fillRect(fx, fy, fW, fh);
        g.strokeStyle = inStroke;
        g.lineWidth = 1.1;
        g.strokeRect(fx, fy, fW, fh);
      }

      // Duct + throttle butterfly
      var tbX = fx + fW + 14;
      g.strokeStyle = inStroke;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(fx + fW, fy + fh * 0.5);
      g.lineTo(tbX + 14, fy + fh * 0.5);
      g.stroke();

      // Throttle plate (vertical = closed, horizontal = WOT)
      var tAng = (1 - clamp(throttle, 0, 1)) * (Math.PI * 0.48);
      var tRad = Math.min(6, fh * 0.45);
      g.strokeStyle = c.ink;
      g.lineWidth = 1.8;
      g.beginPath();
      g.moveTo(tbX - Math.cos(tAng) * tRad, fy + fh * 0.5 - Math.sin(tAng) * tRad);
      g.lineTo(tbX + Math.cos(tAng) * tRad, fy + fh * 0.5 + Math.sin(tAng) * tRad);
      g.stroke();

      // Plenum chamber
      var plX = tbX + 14, plW = Math.max(24, x + w - plX - 4);
      g.fillStyle = boost > 10 ? 'rgba(94,176,240,0.18)' : 'rgba(94,176,240,0.08)';
      g.fillRect(plX, fy + 1, plW, fh - 2);
      g.strokeStyle = inStroke;
      g.lineWidth = 1.2;
      g.strokeRect(plX, fy + 1, plW, fh - 2);

      // Moving intake air pulse dots when running
      if (live) {
        g.fillStyle = c.intake;
        for (var d = 0; d < 3; d++) {
          var u = (flowPhase + d / 3) % 1;
          var dx = plX + 3 + u * (plW - 6);
          g.beginPath();
          g.arc(dx, fy + fh * 0.5, 1.4, 0, TWO_PI);
          g.fill();
        }
      }
      // Unused midY reference avoided
      if (midY < 0) g.fillRect(0, 0, 0, 0);
    }

    // ---- Zone 3: Forced Induction + Exhaust Schematic ----
    function drawInductionAndExhaust(g, x, y, w, h, t, live, c, reduced) {
      var m = model;
      var hasInd = m.ind.kind !== 'na';
      var indH = hasInd ? clamp(h * 0.42, 38, 66) : 0;
      var exY = y + (hasInd ? indH + 4 : 4);
      var exH = Math.max(44, y + h - exY - 4);

      if (hasInd) {
        drawInductionUnit(g, x + 4, y + 3, w - 8, indH, t, live, c);
        // Subtle separator
        g.strokeStyle = c.rule;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x + 4, exY - 2);
        g.lineTo(x + w - 4, exY - 2);
        g.stroke();
      }
      drawExhaustSystem(g, x + 4, exY, w - 8, exH, t, live, c, reduced);
    }

    // thin: the small wheels of the 3- and 4-turbo grid; 1 and 2 turbos keep main's strokes and hub.
    function drawImpeller(g, cx, cy, r, ang, blades, strokeCol, fillCol, thin) {
      g.save();
      g.translate(cx, cy);
      // Volute housing
      g.beginPath();
      g.arc(0, 0, r, 0, TWO_PI);
      g.fillStyle = fillCol;
      g.fill();
      g.strokeStyle = strokeCol;
      g.lineWidth = thin && r < 7 ? 1.0 : 1.5;
      g.stroke();
      // Blades
      g.rotate(ang);
      g.strokeStyle = strokeCol;
      g.lineWidth = thin && r < 7 ? 0.9 : 1.2;
      for (var i = 0; i < blades; i++) {
        var a = (i / blades) * TWO_PI;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(Math.cos(a + 0.35) * r * 0.5, Math.sin(a + 0.35) * r * 0.5, Math.cos(a) * r * 0.84, Math.sin(a) * r * 0.84);
        g.stroke();
      }
      // Hub
      g.beginPath();
      g.arc(0, 0, Math.max(thin ? 1.3 : 1.8, r * 0.22), 0, TWO_PI);
      g.fillStyle = strokeCol;
      g.fill();
      g.restore();
    }

    function drawLobeRotor(g, cx, cy, r, ang, col) {
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      g.beginPath();
      for (var i = 0; i <= 36; i++) {
        var a = (i / 36) * TWO_PI;
        var rad = r * (0.68 + 0.30 * Math.cos(3 * a));
        var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath();
      g.fillStyle = 'rgba(94,176,240,0.18)';
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 1.2;
      g.stroke();
      g.restore();
    }

    function drawInductionUnit(g, x, y, w, h, t, live, c) {
      var m = model, ind = m.ind;
      var boost = typeof t.boost_kPa === 'number' ? t.boost_kPa : 0;
      var trpm = Array.isArray(t.turbo_rpm) ? t.turbo_rpm : [];
      var midY = y + h * 0.58;

      if (ind.kind === 'turbo') {
        var cnt = clamp(Math.round(ind.turboCount || 1), 1, 4);
        var label = cnt === 4 ? tr('o.ind.quadturbo') : cnt === 3 ? tr('o.ind.triturbo') : cnt === 2 ? tr('ind.biturbo') : tr('ind.turbo');
        g.fillStyle = c.intake;
        g.font = '600 9px ' + FL;
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.fillText(label.toUpperCase(), x, y);

        // Live turbo rpm on right
        var maxTrpm = trpm.length ? Math.max.apply(null, trpm) : 0;
        if (live && maxTrpm > 100) {
          g.fillStyle = c.steel;
          g.font = '9px ' + FM;
          g.textAlign = 'right';
          g.fillText(Math.round(maxTrpm / 1000) + 'k', x + w, y);
        }

        // 1 or 2 turbos: main's layout (457109a). 3 in one row, 4 as a 2x2 grid, beside the intercooler strip.
        var grid = cnt >= 3;
        var icW = Math.min(24, w * 0.16), icH, icX = x + w - icW - 1, icY;
        var r, rows = 1, cols = cnt, availW = 0, availH = 0, topY = 0;
        if (grid) {
          availW = Math.max(40, w - icW - 6);
          topY = y + 11;
          availH = Math.max(22, h - 12);
          rows = cnt === 4 ? 2 : 1;
          cols = cnt === 4 ? 2 : cnt;
          r = clamp(Math.min((availH / rows) * 0.43, (availW / cols) / 3.8), 4.8, 11);
        } else {
          r = clamp(Math.min((h - 14) * 0.42, (w - 42) / (cnt === 2 ? 4.8 : 2.8)), 7, 15);
        }
        var eCol = egtColor(t.egt_K || 300, live, c);
        var hotCol = live ? eCol : c.exhaust;

        for (var i = 0; i < cnt; i++) {
          var cx, cy;
          if (grid) {
            cx = x + availW * ((i % cols + 0.5) / cols);
            cy = topY + availH * ((Math.floor(i / cols) + 0.5) / rows);
          } else {
            cx = cnt === 2 ? (x + w * (i === 0 ? 0.24 : 0.62)) : (x + w * 0.34);
            cy = midY;
          }
          var shaftLen = r * 1.15;
          // Shaft linking hot turbine (left) and cold compressor (right)
          g.strokeStyle = c.steel;
          g.lineWidth = grid && r < 7 ? 1.4 : 2;
          g.beginPath();
          g.moveTo(cx - shaftLen * 0.5, cy);
          g.lineTo(cx + shaftLen * 0.5, cy);
          g.stroke();
          // Hot turbine wheel (exhaust amber)
          drawImpeller(g, cx - shaftLen * 0.65, cy, r * 0.88, -turboAng[i], 6, hotCol, 'rgba(255,143,38,0.10)', grid);
          // Cold compressor wheel (intake blue)
          drawImpeller(g, cx + shaftLen * 0.65, cy, r, turboAng[i], 7, c.intake, boost > 10 ? 'rgba(94,176,240,0.22)' : 'rgba(94,176,240,0.09)', grid);
        }

        // Intercooler / charge box on right
        if (grid) {
          icH = Math.max(14, Math.min(availH * 0.85, r * (rows > 1 ? 2.8 : 1.6)));
          icY = topY + (availH - icH) * 0.5;
        } else {
          icH = Math.max(14, r * 1.6);
          icY = midY - icH * 0.5;
        }
        g.fillStyle = boost > 15 ? 'rgba(94,176,240,0.22)' : 'rgba(94,176,240,0.08)';
        g.fillRect(icX, icY, icW, icH);
        g.strokeStyle = c.intake;
        g.lineWidth = 1.1;
        g.strokeRect(icX, icY, icW, icH);
        // Cooling fins
        g.strokeStyle = 'rgba(94,176,240,0.45)';
        g.lineWidth = 0.7;
        for (var fy = icY + 3; fy < icY + icH - 2; fy += 3.5) {
          g.beginPath(); g.moveTo(icX + 2, fy); g.lineTo(icX + icW - 2, fy); g.stroke();
        }

        // BOV vent indicator
        if (bovFlash > 0.05 && ind.bov !== 'none') {
          g.fillStyle = 'rgba(94,176,240,' + (0.85 * bovFlash).toFixed(2) + ')';
          g.font = '600 9px ' + FL;
          g.textAlign = 'center';
          g.textBaseline = 'bottom';
          g.fillText(tr('view.bov'), icX + icW * 0.5, icY - 1);
        }
      } else {
        // Supercharger (Roots / twin-screw / centrifugal)
        g.fillStyle = c.intake;
        g.font = '600 9px ' + FL;
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.fillText(tr('view.sc').toUpperCase(), x, y);

        var br = typeof t.blower_rpm === 'number' ? t.blower_rpm : 0;
        if (live && br > 100) {
          g.fillStyle = c.steel;
          g.font = '9px ' + FM;
          g.textAlign = 'right';
          g.fillText((br / 1000).toFixed(1) + 'k', x + w, y);
        }

        var sr = clamp((h - 16) * 0.42, 7, 14);
        var scX = x + w * 0.54;
        // Drive belt pulley (left) connected to blower
        var pulX = x + w * 0.16, pulR = Math.max(5, sr * 0.65);
        g.strokeStyle = c.steel;
        g.lineWidth = 1.2;
        g.beginPath(); g.arc(pulX, midY, pulR, 0, TWO_PI); g.stroke();
        // Belt lines
        g.beginPath();
        g.moveTo(pulX, midY - pulR); g.lineTo(scX - sr, midY - sr * 0.65);
        g.moveTo(pulX, midY + pulR); g.lineTo(scX - sr, midY + sr * 0.65);
        g.strokeStyle = 'rgba(135,148,164,0.6)';
        g.setLineDash([3, 2]);
        g.stroke();
        g.setLineDash([]);

        if (ind.scKind === 'centrifugal') {
          drawImpeller(g, scX, midY, sr * 1.08, blowerAng, 8, c.intake, 'rgba(94,176,240,0.14)');
        } else {
          // Twin meshing Roots / twin-screw rotors in housing
          var sep = sr * 1.15;
          g.fillStyle = 'rgba(94,176,240,0.07)';
          g.strokeStyle = c.intake;
          g.lineWidth = 1.2;
          g.beginPath();
          g.roundRect ? g.roundRect(scX - sep - sr * 0.4, midY - sr * 1.1, (sep + sr * 0.4) * 2, sr * 2.2, sr * 0.9)
            : g.rect(scX - sep - sr * 0.4, midY - sr * 1.1, (sep + sr * 0.4) * 2, sr * 2.2);
          g.fill();
          g.stroke();
          drawLobeRotor(g, scX - sep * 0.52, midY, sr * 0.9, blowerAng, c.intake);
          drawLobeRotor(g, scX + sep * 0.52, midY, sr * 0.9, -blowerAng + Math.PI / 3, c.intake);
        }
      }
    }

    // ---- Exhaust schematic (headers, merge/crossover, cat/res/muffler, tips) ----
    function drawExhaustSystem(g, x, y, w, h, t, live, c, reduced) {
      var m = model, ex = m.ex;
      var pipeCol = egtColor(t.egt_K || 300, live, c);
      var pipeW = clamp(1.6 * ex.scale, 1.2, 3.2);

      // Header caption
      g.fillStyle = c.exhaust;
      g.font = '600 9px ' + FL;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      var exTitle = tr('view.ex') + ' · ' + tr('variant.' + ex.variant);
      g.fillText(exTitle, x, y);

      // Geometry layout horizontally from left (headers) to right (tips)
      var topY = y + 14;
      var bodyH = Math.max(24, h - 16);
      var midY = topY + bodyH * 0.5;
      var twoLines = ex.groups.length >= 2;
      var yA = twoLines ? topY + bodyH * 0.25 : midY;
      var yB = twoLines ? topY + bodyH * 0.75 : midY;

      var x0 = x + 2;
      var xColl = x + w * 0.28;
      var xMerge = x + w * 0.44;
      var xEnd = x + w - 4;

      // 1. Headers (primaries -> collector)
      g.strokeStyle = pipeCol;
      g.lineWidth = Math.max(1.1, pipeW * 0.72);
      g.lineCap = 'round';
      g.lineJoin = 'round';

      var gCount = twoLines ? 2 : 1;
      for (var gi = 0; gi < gCount; gi++) {
        var gy = gi === 0 ? yA : yB;
        var nPri = Math.min(4, Math.max(2, ex.groups[gi] ? ex.groups[gi].length : 2));
        var span = twoLines ? bodyH * 0.34 : bodyH * 0.62;
        if (ex.headers === 'log') {
          // Vertical log manifold rail + short collector stub
          g.beginPath();
          g.moveTo(x0 + 5, gy - span * 0.42);
          g.lineTo(x0 + 5, gy + span * 0.42);
          for (var li = 0; li < nPri; li++) {
            var py = gy - span * 0.42 + (nPri > 1 ? li / (nPri - 1) : 0.5) * span * 0.84;
            g.moveTo(x0, py); g.lineTo(x0 + 5, py);
          }
          g.moveTo(x0 + 5, gy); g.lineTo(xColl, gy);
          g.stroke();
        } else if (ex.headers === 'unequal') {
          // Unequal-length primaries: group 0 short, group 1 long looped bow
          for (var ui = 0; ui < nPri; ui++) {
            var upy = gy - span * 0.4 + (nPri > 1 ? ui / (nPri - 1) : 0.5) * span * 0.8;
            g.beginPath();
            g.moveTo(x0, upy);
            if (gi === 1 || (gCount === 1 && ui >= nPri / 2)) {
              g.bezierCurveTo(x0 + (xColl - x0) * 0.25, upy + span * 0.65, x0 + (xColl - x0) * 0.78, gy + span * 0.55, xColl, gy);
            } else {
              g.quadraticCurveTo((x0 + xColl) * 0.5, upy, xColl, gy);
            }
            g.stroke();
          }
        } else if (ex.headers === 'tri-y') {
          // 4-2-1 paired primaries into 2 secondaries
          var midX = x0 + (xColl - x0) * 0.52;
          for (var ti = 0; ti < nPri; ti++) {
            var tpy = gy - span * 0.38 + (nPri > 1 ? ti / (nPri - 1) : 0.5) * span * 0.76;
            g.beginPath();
            g.moveTo(x0, tpy);
            g.lineTo(midX, gy);
            g.stroke();
          }
          g.beginPath(); g.moveTo(midX, gy); g.lineTo(xColl, gy); g.stroke();
        } else {
          // Equal-length swept tubular primaries
          for (var ei = 0; ei < nPri; ei++) {
            var epy = gy - span * 0.44 + (nPri > 1 ? ei / (nPri - 1) : 0.5) * span * 0.88;
            var bow = (ei - (nPri - 1) * 0.5) * 2.5;
            g.beginPath();
            g.moveTo(x0, epy);
            g.bezierCurveTo(x0 + (xColl - x0) * 0.4, epy - bow, x0 + (xColl - x0) * 0.65, gy + bow * 0.5, xColl, gy);
            g.stroke();
          }
        }
      }

      // 2. Open headers: stop right after collectors with open flare & exhaust pulse cone
      if (ex.variant === 'open') {
        var openX = xColl + (xEnd - xColl) * 0.24;
        g.strokeStyle = pipeCol;
        g.lineWidth = pipeW;
        var openYs = ex.merge === 'y' ? [midY] : (twoLines ? [yA, yB] : [midY]);
        if (ex.merge === 'y' && twoLines) {
          g.beginPath();
          g.moveTo(xColl, yA); g.lineTo(openX - 8, midY);
          g.moveTo(xColl, yB); g.lineTo(openX - 8, midY);
          g.moveTo(openX - 8, midY); g.lineTo(openX, midY);
          g.stroke();
        } else {
          for (var oi = 0; oi < openYs.length; oi++) {
            g.beginPath();
            g.moveTo(xColl, openYs[oi]);
            g.lineTo(openX, openYs[oi]);
            g.stroke();
          }
        }
        // Open header flare & live exhaust pulse cone
        for (var oj = 0; oj < openYs.length; oj++) {
          var oy = openYs[oj];
          g.strokeStyle = pipeCol;
          g.lineWidth = 1.4;
          g.beginPath();
          g.moveTo(openX, oy - 3); g.lineTo(openX + 4, oy - 5);
          g.moveTo(openX, oy + 3); g.lineTo(openX + 4, oy + 5);
          g.stroke();
          if (live && !reduced) {
            var pulse = 0.35 + 0.65 * Math.abs(Math.sin(flowPhase * TWO_PI * 2 + oj));
            var coneL = 10 + 18 * clamp((t.rpm || 0) / m.redline, 0, 1) * pulse;
            g.fillStyle = 'rgba(255,143,38,' + (0.45 * pulse).toFixed(2) + ')';
            g.beginPath();
            g.moveTo(openX + 3, oy - 3);
            g.lineTo(openX + 3 + coneL, oy);
            g.lineTo(openX + 3, oy + 3);
            g.closePath();
            g.fill();
          }
        }
        // Label
        g.fillStyle = c.steel;
        g.font = '9px ' + FM;
        g.textAlign = 'right';
        g.textBaseline = 'bottom';
        g.fillText(tr('view.open'), xEnd, y + h);
        return;
      }

      // 3. Downstream pipes + crossover/merge
      g.strokeStyle = pipeCol;
      g.lineWidth = pipeW;
      var tailYs;
      if (twoLines && ex.merge === 'y') {
        g.beginPath();
        g.moveTo(xColl, yA); g.lineTo(xMerge, midY);
        g.moveTo(xColl, yB); g.lineTo(xMerge, midY);
        g.moveTo(xMerge, midY); g.lineTo(xEnd, midY);
        g.stroke();
        tailYs = [midY];
      } else if (twoLines && ex.merge === 'x') {
        var xm1 = xColl + (xMerge - xColl) * 0.25, xm2 = xMerge + 6;
        g.beginPath();
        g.moveTo(xColl, yA); g.lineTo(xm1, yA); g.lineTo(xm2, yB); g.lineTo(xEnd, yB);
        g.moveTo(xColl, yB); g.lineTo(xm1, yB); g.lineTo(xm2, yA); g.lineTo(xEnd, yA);
        g.stroke();
        tailYs = [yA, yB];
      } else if (twoLines && ex.merge === 'h') {
        g.beginPath();
        g.moveTo(xColl, yA); g.lineTo(xEnd, yA);
        g.moveTo(xColl, yB); g.lineTo(xEnd, yB);
        g.moveTo(xMerge, yA); g.lineTo(xMerge, yB);
        g.stroke();
        tailYs = [yA, yB];
      } else {
        tailYs = twoLines ? [yA, yB] : [midY];
        for (var ti2 = 0; ti2 < tailYs.length; ti2++) {
          g.beginPath();
          g.moveTo(xColl, tailYs[ti2]);
          g.lineTo(xEnd, tailYs[ti2]);
          g.stroke();
        }
      }

      // 4. Exhaust components along tail line(s): cat, resonator, muffler
      var segStart = xMerge + 5, segW = Math.max(24, xEnd - segStart - 8);
      var boxH = tailYs.length > 1 ? Math.min(11, bodyH * 0.34) : Math.min(15, bodyH * 0.48);

      for (var k = 0; k < tailYs.length; k++) {
        var ty = tailYs[k];
        if (ex.hasCat) {
          var cx1 = segStart + segW * 0.04, cw = Math.max(10, segW * 0.20);
          g.fillStyle = c.plate;
          g.fillRect(cx1, ty - boxH * 0.45, cw, boxH * 0.9);
          g.strokeStyle = pipeCol;
          g.lineWidth = 1.1;
          g.strokeRect(cx1, ty - boxH * 0.45, cw, boxH * 0.9);
          // Honeycomb hatch
          g.strokeStyle = 'rgba(255,143,38,0.45)';
          g.lineWidth = 0.7;
          g.beginPath();
          g.moveTo(cx1 + 3, ty - boxH * 0.4); g.lineTo(cx1 + cw - 3, ty + boxH * 0.4);
          g.moveTo(cx1 + cw - 3, ty - boxH * 0.4); g.lineTo(cx1 + 3, ty + boxH * 0.4);
          g.stroke();
        }
        if (ex.hasRes) {
          var rx1 = segStart + segW * 0.33, rw = Math.max(10, segW * 0.20);
          g.fillStyle = c.plate;
          g.fillRect(rx1, ty - boxH * 0.36, rw, boxH * 0.72);
          g.strokeStyle = pipeCol;
          g.lineWidth = 1;
          g.strokeRect(rx1, ty - boxH * 0.36, rw, boxH * 0.72);
        }
        if (ex.mufflerKind) {
          var mx1 = segStart + segW * 0.62, mw = Math.max(14, segW * 0.32);
          g.fillStyle = c.plate;
          g.fillRect(mx1, ty - boxH * 0.55, mw, boxH * 1.1);
          g.strokeStyle = pipeCol;
          g.lineWidth = 1.2;
          g.strokeRect(mx1, ty - boxH * 0.55, mw, boxH * 1.1);
          // Internal baffles (chambered) vs straight perforated core (absorptive)
          g.strokeStyle = c.steel;
          g.lineWidth = 0.8;
          g.beginPath();
          if (ex.mufflerKind === 'chambered') {
            g.moveTo(mx1 + mw * 0.35, ty - boxH * 0.52); g.lineTo(mx1 + mw * 0.35, ty + boxH * 0.18);
            g.moveTo(mx1 + mw * 0.68, ty - boxH * 0.18); g.lineTo(mx1 + mw * 0.68, ty + boxH * 0.52);
          } else {
            g.setLineDash([2, 2]);
            g.moveTo(mx1 + 2, ty); g.lineTo(mx1 + mw - 2, ty);
          }
          g.stroke();
          g.setLineDash([]);
        }
        // Tailpipe tip bevel
        g.strokeStyle = c.ink;
        g.lineWidth = Math.max(1.8, pipeW * 1.05);
        g.beginPath();
        g.moveTo(xEnd - 4, ty - 2.2); g.lineTo(xEnd, ty - 2.2);
        g.moveTo(xEnd - 4, ty + 2.2); g.lineTo(xEnd, ty + 2.2);
        g.stroke();

        // Moving exhaust gas pulses when running
        if (live && !reduced) {
          g.fillStyle = c.exhaust;
          for (var pd = 0; pd < 3; pd++) {
            var pu = (flowPhase + pd / 3 + k * 0.17) % 1;
            var px = xColl + pu * (xEnd - xColl - 4);
            g.beginPath();
            g.arc(px, ty, 1.5, 0, TWO_PI);
            g.fill();
          }
        }
      }

      // Micro-tags below exhaust line (crossover / straight / headers)
      var tags = [];
      if (ex.merge === 'h') tags.push('H');
      else if (ex.merge === 'x') tags.push('X');
      else if (ex.merge === 'y') tags.push('Y');
      if (ex.hasCat) tags.push(tr('view.cat'));
      if (ex.hasRes) tags.push(tr('view.res'));
      if (ex.mufflerKind) tags.push(tr('view.muf'));
      if (ex.variant === 'straight') tags.push(tr('view.straight'));
      g.fillStyle = c.steel;
      g.font = '8.5px ' + FM;
      g.textAlign = 'right';
      g.textBaseline = 'bottom';
      g.fillText(tags.join(' · '), xEnd, y + h);
    }

    function draw(canvas, tel, opts) {
      if (!canvas) return;
      var o = opts || {};
      var reduced = !!o.reduced;
      var c = colors(), f = fit(canvas), g = f.g, w = f.w, h = f.h;
      if (!g || w < 20 || h < 20) return;

      var t = tel || {};
      var rpm = (typeof t.rpm === 'number' && isFinite(t.rpm)) ? t.rpm : 0;
      var live = !!(t.running || rpm > 30);

      g.clearRect(0, 0, w, h);

      // Three responsive horizontal zones: Cross-section | Cylinders + Intake | Induction + Exhaust
      var z1W = Math.round(w * 0.31);
      var z2W = Math.round(w * 0.37);
      var z3W = w - z1W - z2W;

      // Subtle vertical rules separating the zones
      g.strokeStyle = c.rule;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(z1W + 0.5, 4); g.lineTo(z1W + 0.5, h - 4);
      g.moveTo(z1W + z2W + 0.5, 4); g.lineTo(z1W + z2W + 0.5, h - 4);
      g.stroke();

      drawSection(g, 0, 0, z1W, h, t, live, c, reduced);
      drawBankAndIntake(g, z1W, 0, z2W, h, t, live, c);
      drawInductionAndExhaust(g, z1W + z2W, 0, z3W, h, t, live, c, reduced);

      // Slow-motion badge inside canvas when slowed (> 1800 rpm)
      if (!reduced && live && slowFactor > 1) {
        var badge = '1/' + slowFactor + '×';
        g.font = '600 10px ' + FM;
        var mt = g.measureText ? g.measureText(badge) : null;
        var bw = Math.max(36, ((mt && mt.width) || 34) + 8);
        var bx = z1W - bw - 4, by = h - 16;
        g.fillStyle = c.inset;
        g.fillRect(bx, by, bw, 13);
        g.fillStyle = 'rgba(255,143,38,0.20)';
        g.fillRect(bx, by, bw, 13);
        g.strokeStyle = c.exhaust;
        g.lineWidth = 1;
        g.strokeRect(bx, by, bw, 13);
        g.fillStyle = c.exhaust;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(badge, bx + bw * 0.5, by + 6.8);
      }
    }

    return {
      setConfig: setConfig,
      step: step,
      draw: draw,
      meta: meta,
      getState: function () { return { theta: theta, slowFactor: slowFactor, phaseLocked: phaseLocked, model: model }; }
    };
  }

  return { create: create, normalize: normalize, slowFactorFor: slowFactorFor, valveLift: valveLift };
})();
if (typeof module !== 'undefined') module.exports = EngineView;
