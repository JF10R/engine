// STUB kernel: same globals (ES_PARTS, esLoad) and same API as the real core (docs/CONTRAT.md §4).
// Crude on purpose: a resonated pulse train at the firing angles of the layout, fake but plausible telemetry.
// Replace by the real src/core files in index.html (one commented block). Not physics.
function esStubCore(ES) {
  ES.features = { induction: true, drive: true }; // the stub fakes both
  var VARIANT = {
    stock:    { gain: 0.35, lp: 650,  res: 1.0 },
    sport:    { gain: 0.55, lp: 1300, res: 1.0 },
    straight: { gain: 1.0,  lp: 3200, res: 0.8 },
    open:     { gain: 1.25, lp: 5200, res: 0.7 }
  };
  var MIC = { rear: 1.0, front: 0.7, cabin: 0.45, chase: 0.85 };
  var MICLP = { rear: 1.0, front: 0.8, cabin: 0.35, chase: 0.6 };

  function num(v, d) { return (typeof v === 'number' && isFinite(v)) ? v : d; }
  function nz2(v) { return (v === undefined) ? null : v; }
  function pick(v, d) { return (v === null || v === undefined) ? d : v; }

  ES.buildConfig = function (spec, tune, layouts) {
    tune = tune || {};
    if (!spec || !layouts) throw new Error('Engine spec or layouts missing.');
    var key = pick(tune.layoutKey, spec.layoutKey);
    var L = layouts[key];
    if (!L) throw new Error('Unknown layout: ' + key);
    if (L.cylinders !== spec.cylinders) throw new Error('Layout has ' + L.cylinders + ' cylinders, engine has ' + spec.cylinders + '.');
    var bore = pick(tune.bore, spec.bore), stroke = pick(tune.stroke, spec.stroke);
    var comp = pick(tune.compression, spec.compression);
    var idle = pick(tune.idle, spec.idle), redline = pick(tune.redline, spec.redline);
    if (!(bore >= 30 && bore <= 150)) throw new Error('Bore out of range (30 to 150 mm).');
    if (!(stroke >= 30 && stroke <= 150)) throw new Error('Stroke out of range (30 to 150 mm).');
    if (!(comp >= 5 && comp <= 25)) throw new Error('Compression ratio out of range (5 to 25).');
    if (!(idle >= 300 && idle <= 6000)) throw new Error('Idle out of range (300 to 6000 rpm).');
    if (!(redline >= idle + 1000)) throw new Error('Redline must exceed idle by at least 1000 rpm.');
    var ind = tune.induction === null || tune.induction === undefined ? (spec.induction || []) : tune.induction;
    var boost = 0, turbos = 0, blower = null;
    for (var i = 0; i < ind.length; i++) {
      var b = num(ind[i].boost_kPa, 0);
      if (b < 0 || b > 400) throw new Error('Boost pressure out of range (0 to 400 kPa).');
      if (b > boost) boost = b;
      if (ind[i].type === 'turbo') turbos += (ind[i].count === 2 ? 2 : 1);
      else blower = ind[i].kind || 'roots';
    }
    var ex = tune.exhaust || {};
    var variant = ex.variant || 'stock';
    if (!VARIANT[variant]) throw new Error('Unknown exhaust variant: ' + variant);
    var dscale = num(ex.diameterScale, 1);
    if (!(dscale >= 0.5 && dscale <= 2)) throw new Error('Exhaust diameter scale out of range.');
    var cam = tune.cam || {}, ign = tune.ignition || {};
    var rated = spec.rated || {};
    var dispCc = Math.PI / 4 * bore * bore * stroke * L.cylinders / 1000;
    var specCc = num(spec.displacement_cc, dispCc);
    var sv = spec.vehicle || null, tv = tune.vehicle || {};
    var sg = sv && sv.gearbox ? sv.gearbox : {};
    var tire = pick(tv.tire, sv ? sv.tire : '205/55R16');
    var tm = /(\d+)\/(\d+)R(\d+)/.exec(tire);
    if (!tm) throw new Error('Unreadable tire: ' + tire);
    var veh = {
      generic: !sv,
      mass: pick(tv.mass_kg, sv ? sv.mass_kg : 1500),
      drive: pick(tv.drive, sv ? sv.drive : 'fwd'),
      gearboxType: pick(tv.gearboxType, sg.type || 'manual'),
      ratios: (pick(tv.ratios, sg.ratios || [3.6, 2.1, 1.4, 1.05, 0.85, 0.7])).slice(),
      final: pick(tv.final, num(sg.final, 3.7)),
      tire: tire, radius: 0.97 * (Number(tm[3]) * 12.7 + Number(tm[1]) * Number(tm[2]) / 100) / 1000,
      grip: pick(tv.grip, sv ? sv.grip : 'street'),
      cd: pick(tv.cd, sv ? sv.cd : 0.32), area: pick(tv.frontalArea_m2, sv ? sv.frontalArea_m2 : 2.2),
      limiter_kmh: tv.limiter === false ? null : (sv ? nz2(sv.limiter_kmh) : null)
    };
    if (!(veh.mass >= 150 && veh.mass <= 6000)) throw new Error('Mass out of range (150 to 6000 kg).');
    if (!(veh.final >= 1 && veh.final <= 10)) throw new Error('Final drive out of range (1 to 10).');
    var ecuMode = pick(tune.ecu, 'stock');
    if (['stock', 'piggyback', 'stage1', 'stage2'].indexOf(ecuMode) < 0) throw new Error('Unknown ECU tune: ' + ecuMode);
    var ecuScale = ecuMode === 'piggyback' ? (boost > 0 ? 1.12 : 1.01) : ecuMode === 'stage1' ? (boost > 0 ? 1.18 : 1.04) : ecuMode === 'stage2' ? (boost > 0 ? 1.26 : 1.06) : 1;
    var boostOut = boost > 0 ? Math.min(250, boost * (ecuMode === 'piggyback' ? 1.2 : ecuMode === 'stage1' ? 1.28 : ecuMode === 'stage2' ? 1.42 : 1)) : 0;
    var pBase = num(rated.power_kW, 100), tBase = num(rated.torque_Nm, 200) * (dispCc / specCc);
    var exFactor = variant === 'open' ? 1.04 : variant === 'straight' ? 1.03 : variant === 'sport' ? 1.015 : 1;
    var inFactor = (tune.intake || 'stock') === 'itb' ? 1.02 : (tune.intake || 'stock') === 'open' ? 1.01 : 1;
    return {
      vehicle: veh,
      stub: true,
      specId: spec.id, layoutKey: key, cylinders: L.cylinders,
      fire: L.fire.slice(), bank: L.bank.slice(),
      fuel: spec.fuel || 'gasoline',
      idle: idle, redline: redline,
      boost_kPa: boostOut, turbos: turbos, blower: blower, turboSize: num(ind[0] && ind[0].size, 0.5),
      ecu: { mode: ecuMode, stockPower_kW: pBase, stockTorque_Nm: tBase, estPower_kW: pBase * ecuScale * exFactor * inFactor, estTorque_Nm: tBase * ecuScale * exFactor * inFactor },
      variant: variant, diameterScale: dscale,
      headers: pick(ex.headers, spec.exhaust && spec.exhaust.headers),
      overlap: num(cam.overlap, 0), duration: num(cam.duration, 0),
      advance: num(ign.advance, 0), pops: !!ign.pops, intake: tune.intake || 'stock',
      comp: comp,
      power_kW: pBase * ecuScale * exFactor * inFactor, power_rpm: num(rated.power_rpm, redline * 0.9),
      torque_Nm: tBase * ecuScale * exFactor * inFactor, torque_rpm: num(rated.torque_rpm, redline * 0.5),
      refGain: 1, refLevel: 1
    };
  };

  ES.calibrate = function (spec, layouts) {
    if (!spec || !layouts) throw new Error('Engine spec or layouts missing.');
    // deterministic: the real one renders the stock config; here a constant is enough
    return { refGain: 0.55, refLevel: 1 };
  };

  ES.createSim = function (cfg, opts) {
    var sr = (opts && opts.sampleRate) || 48000;
    var seed = ((opts && opts.seed) | 0) || 1;
    var ctl = { pedal: 0, engineOn: false, loadMode: 'neutral', holdRpm: 2500, gear: 2, mic: 'rear', room: 'open', dynamics: 0.3, volume: 1 };
    var fire = new Float64Array(16), nCyl = 0;
    var turboRpm = [];
    var rpm = 0, phase = 0, crank = 0, spool = 0, egt = 500, load = 0;
    var fuelCut = false, cutTimer = 0, running = false, limiter = false;
    var y1 = 0, y2 = 0, z1 = 0, z2 = 0, lp = 0, lp2 = 0, yPrev = 0;
    var env = 0, popEnv = 0, mechEnv = 0, intakeEnv = 0;
    var noise = seed >>> 0;
    var DMAX = Math.floor(sr * 0.1) + 1, dbuf = new Float32Array(DMAX), dpos = 0;
    var fade = 1;
    var v = 0, gear = 1, shiftT = 0, sinceShift = 9, dist = 0, lastReset = 0, tcsAct = false, limAct = false, clutchV = 1, slipV = 0, accG = 0;
    var run = { t_s: 0, t100_s: 0, t200_s: 0, t400m_s: 0, vmax_kmh: 0 };
    var tel = { rpm: 0, pedal: 0, throttle: 0, map_kPa: 30, boost_kPa: 0, torque_Nm: 0, power_kW: 0, airflow_gps: 0, lambda: 1,
      egt_K: 500, ve: 0.8, residual: 0.05, pmax_bar: 0, backpressure_kPa: 0, turbo_rpm: turboRpm, fuelCut: false, limiter: false,
      running: false, stemRms: { exhaust: 0, intake: 0, mech: 0 },
      speed_kmh: 0, gear: 0, gearCount: 0, clutch: 1, slip: 0, accel_g: 0, distance_m: 0, shifting: false, tcsActive: false, speedLimited: false, run: run };
    var c = null;

    function apply(newCfg, first) {
      c = newCfg;
      nCyl = Math.min(16, c.fire.length);
      for (var i = 0; i < nCyl; i++) fire[i] = c.fire[i];
      turboRpm.length = c.turbos || 0;
      for (var j = 0; j < turboRpm.length; j++) turboRpm[j] = 0;
      if (!first) fade = 0;
      if (c.vehicle && gear > c.vehicle.ratios.length) gear = c.vehicle.ratios.length;
    }
    apply(cfg, true);

    var MU = { street: 1.0, sport: 1.1, track: 1.25 };
    // Crude point-mass drive model: not physics, only enough to exercise the page.
    function driveStep(dt, pedal) {
      var V = c.vehicle, n = V.ratios.length, m = V.mass + 75, R = V.radius, idle = c.idle, redline = c.redline;
      var manual = ctl.shiftMode === 'manual', i;
      if (ctl.runReset !== lastReset) {
        lastReset = ctl.runReset; v = 0; dist = 0; gear = 1; shiftT = 0; sinceShift = 9;
        run.t_s = 0; run.t100_s = 0; run.t200_s = 0; run.t400m_s = 0; run.vmax_kmh = 0;
      }
      sinceShift += dt; if (shiftT > 0) shiftT -= dt;
      var wheelRpm = v / R * 9.5493, want = gear;
      if (manual) want = Math.max(0, Math.min(n, ctl.gearReq | 0));
      else if (gear === 0) want = 1;
      else {
        var rn = wheelRpm * V.ratios[gear - 1] * V.final;
        var nhigh = idle + (redline - 150 - idle) * (0.35 + 0.65 * Math.pow(pedal, 0.7));
        if (rn > nhigh && gear < n && sinceShift > 0.6) want = gear + 1;
        else if (gear > 1 && rn < 1.3 * idle && sinceShift > 0.6) want = gear - 1;
      }
      if (want !== gear && want > 0 && wheelRpm * V.ratios[want - 1] * V.final > redline) want = gear; // refused: would over-rev
      if (want !== gear) { gear = want; shiftT = V.gearboxType === 'dct' ? 0.09 : V.gearboxType === 'auto' ? 0.25 : 0.35; sinceShift = 0; }
      var ratio = gear > 0 ? V.ratios[gear - 1] * V.final : 0;
      var locked = ratio * wheelRpm, NL = idle + 300 + pedal * pedal * (0.45 * redline - idle), target;
      var brake = Math.max(0, Math.min(1, ctl.brake || 0));
      var launch = gear > 0 && locked < NL && v < 8;
      if (gear === 0) target = idle + pedal * (redline - idle);
      else target = Math.max(idle, launch ? (pedal > 0.02 ? NL : idle) : locked);
      var eta = V.gearboxType === 'auto' ? 0.90 : 0.92;
      var mu = (MU[V.grip] || 1) * 9.81 * m * (V.drive === 'awd' ? 1 : V.drive === 'rwd' ? 0.65 : 0.6);
      var shape = 0.5 + 0.5 * Math.exp(-Math.pow((rpm - c.torque_rpm) / (0.45 * redline), 2));
      var tq = c.torque_Nm * shape * (0.08 + 0.92 * pedal);
      var Fx = (gear > 0 && shiftT <= 0 && !fuelCut) ? tq * ratio * eta / R : 0;
      if (brake > 0.05 && pedal > 0.02 && v < 0.5) Fx = 0; // launch hold: engine held at NL, brake keeps the car
      tcsAct = false;
      if (Fx > mu) {
        if (ctl.tcs !== false) { Fx = mu; tcsAct = true; }
        else { Fx = mu * 0.85; target = redline; }
      }
      var vlim = V.limiter_kmh ? V.limiter_kmh / 3.6 : 0;
      limAct = false;
      if (vlim && v >= vlim) { Fx = 0; limAct = true; }
      var Fd = (v > 0 ? 0.5 * 1.2 * V.cd * V.area * v * v + 0.013 * m * 9.81 + brake * mu / (V.drive === 'awd' ? 1 : (V.drive === 'rwd' ? 0.65 : 0.6)) * 0.6 : 0);
      var a = (Fx - Fd) / m;
      if (v <= 0 && a < 0) a = 0;
      v = Math.max(0, v + a * dt); accG = a / 9.81; dist += v * dt;
      if (gear > 0 && !launch && target > 0) clutchV = 1; else clutchV = launch ? 0.5 : 0;
      slipV = Fx > mu * 0.99 ? 0.1 : 0;
      var kmh = v * 3.6;
      if (kmh > 0.3 || run.t_s > 0) {
        run.t_s += dt;
        if (!run.t100_s && kmh >= 100) run.t100_s = run.t_s;
        if (!run.t200_s && kmh >= 200) run.t200_s = run.t_s;
        if (!run.t400m_s && dist >= 400) run.t400m_s = run.t_s;
        if (kmh > run.vmax_kmh) run.vmax_kmh = kmh;
      }
      rpm += (target - rpm) * Math.min(1, dt * 12);
      return (pedal > 0.5 && rpm >= redline - 20) ? redline : 0;
    }

    var sim = {};
    sim.setControls = function (p) { for (var k in p) if (k !== 'type') ctl[k] = p[k]; };
    sim.reconfigure = function (newCfg) { apply(newCfg, false); };
    sim.telemetry = function () { return tel; };

    sim.process = function (outL, outR) {
      var n = outL.length, dt = n / sr, i, k;
      var redline = c.redline, idle = c.idle;
      var pedal = Math.max(0, Math.min(1, ctl.pedal));
      // --- engine state machine (per block)
      if (ctl.engineOn) {
        if (!running) {
          crank += dt;
          rpm += (230 - rpm) * Math.min(1, dt * 8);
          if (crank > 0.9) { running = true; crank = 0; }
        }
      } else { running = false; crank = 0; }
      var target;
      if (!running) {
        target = ctl.engineOn ? rpm : 0;
        if (!ctl.engineOn) rpm *= Math.exp(-dt * 1.6);
        if (v > 0) { v *= Math.exp(-dt * 0.05); }
        if (rpm < 5) rpm = 0;
      } else {
        var rate = 3.2;
        if (ctl.loadMode === 'drive' && c.vehicle) { target = driveStep(dt, pedal); load = pedal; rate = 0; }
        else if (ctl.loadMode === 'hold') { target = Math.max(idle, Math.min(redline * 1.02, ctl.holdRpm)); rate = 5; load = 0.5; }
        else if (ctl.loadMode === 'gear') { target = idle + pedal * (redline * 1.03 - idle); rate = 4.5 / Math.max(1, ctl.gear - 1); load = pedal; }
        else { target = idle + pedal * (redline * 1.03 - idle); rate = pedal > 0.02 ? 4.5 : 2.2; load = pedal * 0.3; }
        if (rate > 0) rpm += (target - rpm) * Math.min(1, dt * rate);
        // limiter: alternating fuel cuts just under the redline
        if (rpm >= redline - 20 && target >= redline) { cutTimer -= dt; if (cutTimer <= 0) { fuelCut = !fuelCut; cutTimer = fuelCut ? 0.045 : 0.07; } limiter = true; }
        else { fuelCut = false; limiter = false; cutTimer = 0; }
        // overrun cut when coasting down with pedal released
        if (pedal < 0.02 && ctl.loadMode !== 'hold' && rpm > idle * 1.4 && target < rpm - 300) fuelCut = true;
        if (rpm > redline * 1.04) rpm = redline * 1.04;
      }
      // --- derived tones
      var V = VARIANT[c.variant] || VARIANT.stock;
      var dsc = Math.max(0.6, Math.min(1.6, c.diameterScale));
      var lpHz = V.lp * MICLP[ctl.mic] * (0.8 + 0.2 * dsc) * (c.intake === 'open' ? 1.1 : c.intake === 'itb' ? 1.4 : 1);
      var lpA = 1 - Math.exp(-2 * Math.PI * Math.min(lpHz, sr * 0.4) / sr);
      var f1 = 95 / dsc, f2 = 210 * V.res;
      var r1 = 0.9985, r2 = 0.996;
      var a1 = 2 * r1 * Math.cos(2 * Math.PI * f1 / sr), b1 = r1 * r1;
      var a2 = 2 * r2 * Math.cos(2 * Math.PI * f2 / sr), b2 = r2 * r2;
      var amp = 0.012 * V.gain * MIC[ctl.mic] * (0.4 + 0.9 * Math.max(load, 0.15)) * (1 + 0.6 * (c.cylinders <= 4 ? 1 : 0.5) * 0);
      amp *= 0.5 + 0.5 * Math.min(1, rpm / Math.max(1, redline));
      var dyn = 0.6 + 0.8 * (ctl.dynamics / 0.7);
      var degPer = rpm * 6 / sr;
      var gain = c.refGain * (ctl.volume === undefined ? 1 : ctl.volume);
      var room = ctl.room, dly = 0, fb = 0;
      if (room === 'garage') { dly = Math.floor(sr * 0.031); fb = 0.28; } else if (room === 'tunnel') { dly = Math.floor(sr * 0.083); fb = 0.42; }
      var fadeStep = 1 / (0.06 * sr);
      var energy = 0;
      var emit = running && !fuelCut;
      var ph = phase;
      for (i = 0; i < n; i++) {
        var x = 0;
        if (rpm > 20) {
          var b = ph + degPer;
          for (k = 0; k < nCyl; k++) {
            var f = fire[k];
            if ((ph <= f && f < b) || (b >= 720 && f < b - 720)) {
              if (emit) {
                noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
                x += amp * dyn * (0.85 + 0.3 * (noise / 4294967296));
              } else if (c.pops && running && pedal < 0.02 && rpm > idle * 1.3) {
                noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
                if (noise > 3500000000) x += amp * 3.0;
              }
            }
          }
          ph = b >= 720 ? b - 720 : b;
        }
        var s1 = x + a1 * y1 - b1 * y2; y2 = y1; y1 = s1;
        var s2 = x * 0.7 + a2 * z1 - b2 * z2; z2 = z1; z1 = s2;
        var raw = s1 * 0.5 + s2 * 0.5;
        lp += (raw - lp) * lpA; lp2 += (lp - lp2) * lpA;
        // mechanical + intake hiss, seeded
        noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
        var nz = (noise / 2147483648 - 1);
        var m = lp2 + nz * 0.0015 * (rpm / redline) * (running ? 1 : 0);
        var w = 0;
        if (dly) { w = dbuf[(dpos + DMAX - dly) % DMAX]; }
        var o = m + w * fb;
        dbuf[dpos] = o; dpos = (dpos + 1) % DMAX;
        if (fade < 1) { fade += fadeStep; if (fade > 1) fade = 1; }
        var sc = gain * fade;
        var yl = Math.tanh(o * sc * 6) * 0.9;
        var yr = Math.tanh(0.5 * (o + yPrev) * sc * 6) * 0.9;
        yPrev = o;
        outL[i] = yl; outR[i] = yr;
        energy += yl * yl;
      }
      phase = ph;
      // --- fake telemetry
      var rms = Math.sqrt(energy / n);
      var thr = running ? Math.max(pedal, ctl.loadMode === 'hold' ? 0.35 : 0.06) : 0;
      var spoolT = (c.turbos || c.blower) ? thr * Math.max(0, Math.min(1, (rpm - 0.3 * redline) / (0.25 * redline))) : 0;
      if (c.blower) spoolT = thr * Math.min(1, rpm / (0.5 * redline));
      spool += (spoolT - spool) * Math.min(1, dt * (c.blower ? 6 : 2.2));
      var boost = c.boost_kPa * spool;
      var shape = 0.5 + 0.5 * Math.exp(-Math.pow((rpm - c.torque_rpm) / (0.45 * redline), 2));
      var tq = running ? c.torque_Nm * shape * (0.08 + 0.92 * (thr > 0.06 || ctl.loadMode === 'hold' ? Math.min(1, thr * 1.1) : 0.05)) * (fuelCut ? 0 : 1) : 0;
      if (rpm < idle * 0.6) tq = 0;
      var pw = tq * rpm * 2 * Math.PI / 60 / 1000;
      var egtT = 560 + 430 * (thr * (0.4 + 0.6 * rpm / redline)) + (c.variant === 'open' ? -40 : 0) + (c.fuel === 'diesel' ? -100 : 0);
      egt += ((running ? egtT : 300) - egt) * Math.min(1, dt * 0.6);
      tel.rpm = rpm; tel.pedal = pedal; tel.throttle = thr;
      tel.map_kPa = running ? 28 + 73 * thr * (0.8 + 0.2 * rpm / redline) + boost : 101.3;
      tel.boost_kPa = boost; tel.torque_Nm = tq; tel.power_kW = pw;
      tel.airflow_gps = pw * 0.8 + rpm * 0.002; tel.lambda = fuelCut ? 9.99 : (thr > 0.85 && c.boost_kPa > 0 ? 0.86 : 1.0);
      tel.egt_K = egt; tel.ve = 0.75 + 0.2 * shape; tel.residual = 0.04; tel.pmax_bar = 15 + 55 * thr;
      tel.backpressure_kPa = 3 + 25 * (rpm / redline) * thr * (c.variant === 'stock' ? 1.0 : 0.3);
      for (k = 0; k < turboRpm.length; k++) turboRpm[k] = 20000 + 130000 * spool;
      tel.fuelCut = fuelCut; tel.limiter = limiter; tel.running = running;
      tel.speed_kmh = v * 3.6; tel.gear = (ctl.loadMode === 'drive' && c.vehicle) ? gear : 0; tel.gearCount = c.vehicle ? c.vehicle.ratios.length : 0;
      tel.clutch = clutchV; tel.slip = slipV; tel.accel_g = accG; tel.distance_m = dist;
      tel.shifting = shiftT > 0; tel.tcsActive = tcsAct; tel.speedLimited = limAct;
      mechEnv += (rpm / redline - mechEnv) * 0.3;
      tel.stemRms.exhaust = rms; tel.stemRms.intake = rms * 0.3 * thr; tel.stemRms.mech = mechEnv * 0.05;
    };
    return sim;
  };
}
var ES_PARTS = [esStubCore];
function esLoad() { var ES = {}; for (var i = 0; i < ES_PARTS.length; i++) ES_PARTS[i](ES); return ES; }
if (typeof module !== 'undefined') module.exports = esLoad();
