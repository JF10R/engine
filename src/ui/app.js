// Page logic: engine picker, spec sheet, bench (gauges, readouts, controls), tuning panel.
// Classic script. Needs: ENGINE_LAYOUTS, ENGINE_CATALOG (optional), SAMPLE_ENGINES, esLoad, createEngineHost, Gauges, I18N.
(function () {
  'use strict';

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag), k;
    if (attrs) for (k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'class') e.className = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (kids) for (var i = 0; i < kids.length; i++) if (kids[i]) e.appendChild(kids[i]);
    return e;
  }
  function fmt(n, d) { return (typeof n === 'number' && isFinite(n)) ? I18N.dec(n.toFixed(d || 0)) : '—'; }
  function tr(k, v) { return I18N.t(k, v); }
  function U(u) { return I18N.unit(u); }
  function optText(o) { return o.k ? tr(o.k) : o.t; }
  function layoutName(key) { var L = LAYOUTS[key]; return L ? I18N.label(L) : String(key); }
  function engineName(s) { return s ? (I18N.label(s) || s.id) : ''; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function nz(v, d) { return (v === null || v === undefined) ? d : v; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  var REDUCED_MQ = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
  var REDUCED = !!(REDUCED_MQ && REDUCED_MQ.matches);
  var engineView = (typeof EngineView !== 'undefined' && EngineView.create) ? EngineView.create() : null;

  // ---------- data ----------
  var LAYOUTS = (typeof ENGINE_LAYOUTS !== 'undefined') ? ENGINE_LAYOUTS : {};
  var usingSamples = !(typeof ENGINE_CATALOG !== 'undefined' && ENGINE_CATALOG && ENGINE_CATALOG.length);
  var CATALOG = usingSamples ? SAMPLE_ENGINES : ENGINE_CATALOG;
  var ES = esLoad();
  var FEAT = ES.features || {};

  // Option lists carry a dictionary key (k); optText() gives the text in the current language.
  var INDUCTION_TYPES = [
    { v: 'atmo', k: 'o.ind.atmo' }, { v: 'turbo', k: 'o.ind.turbo' }, { v: 'biturbo', k: 'o.ind.biturbo' },
    { v: 'biturboSeq', k: 'o.ind.biturboSeq' }, { v: 'triturbo', k: 'o.ind.triturbo' },
    { v: 'quadturbo', k: 'o.ind.quadturbo' }, { v: 'quadturboSeq', k: 'o.ind.quadturboSeq' },
    { v: 'roots', k: 'o.ind.roots' }, { v: 'twinscrew', k: 'o.ind.twinscrew' }, { v: 'centrifugal', k: 'o.ind.centrifugal' }
  ];
  var SC_KINDS = { roots: 1, twinscrew: 1, centrifugal: 1 };
  var TURBOS = { turbo: 1, biturbo: 2, biturboSeq: 2, triturbo: 3, quadturbo: 4, quadturboSeq: 4 };   // induction type -> turbo count
  var SEQ_TURBOS = { biturboSeq: 1, quadturboSeq: 1 };
  var HEADERS = [{ v: 'log', k: 'o.hdr.log' }, { v: 'equal', k: 'o.hdr.equal' }, { v: 'unequal', k: 'o.hdr.unequal' }, { v: 'tri-y', k: 'o.hdr.tri-y' }];
  var CROSSOVERS = [{ v: 'none', k: 'o.cross.none' }, { v: 'h', k: 'o.cross.h' }, { v: 'x', k: 'o.cross.x' }];
  var EXLAYOUTS = [{ v: 'single', k: 'o.exl.single' }, { v: 'dual', k: 'o.exl.dual' }];
  var INTAKES = [{ v: 'stock', k: 'o.intake.stock' }, { v: 'open', k: 'o.intake.open' }, { v: 'itb', k: 'o.intake.itb' }];
  var BOVS = [{ v: 'recirc', k: 'o.bov.recirc' }, { v: 'atmo', k: 'o.bov.atmo' }, { v: 'none', k: 'o.bov.none' }];
  var VARIANTS = [{ v: 'stock', k: 'variant.stock' }, { v: 'sport', k: 'variant.sport' }, { v: 'straight', k: 'variant.straight' }, { v: 'open', k: 'variant.open' }];

  // ---------- state ----------
  var spec = null, cfg = null, cal = { refGain: 1, refLevel: 1 };
  var tune = null, ind = null;
  var curVariant = 'stock', prevVariant = 'straight';
  var lastCtl = null;
  var fields = [];
  var controls = { pedal: 0, engineOn: false, loadMode: 'neutral', holdRpm: 3000, gear: 2, mic: 'rear', room: 'open', dynamics: 0.5, volume: 1,
    brake: 0, shiftMode: 'auto', gearReq: 1, tcs: true, runReset: 0 };
  var prefLoad = 'drive';   // load mode the user wants; drive is the default whenever the car can be driven (syncDrive)
  var tel = null;
  var running = false;
  var dirty = true;

  function defaultTune() {
    return { layoutKey: null, bore: null, stroke: null, compression: null, redline: null, idle: null,
      cam: { duration: 0, overlap: 0 }, ignition: { advance: 0, pops: false }, intake: 'stock', induction: null,
      exhaust: { variant: curVariant, headers: null, crossover: null, layout: null, diameterScale: 1 },
      vehicle: { mass_kg: null, final: null, ratios: null, gearboxType: null, tire: null, cd: null, frontalArea_m2: null, grip: null, drive: null, limiter: true } };
  }
  function initInd() {
    var s = spec.induction && spec.induction[0];
    ind = { type: 'atmo', boost: 80, size: 0.5, bov: 'recirc', stage_rpm: null, touched: false };
    if (!s) return;
    if (s.type === 'turbo') {
      var isSeq = s.arrangement === 'sequential';
      ind.type = s.count === 2 ? (isSeq ? 'biturboSeq' : 'biturbo') : s.count === 3 ? 'triturbo' : s.count === 4 ? (isSeq ? 'quadturboSeq' : 'quadturbo') : 'turbo';
      ind.boost = nz(s.boost_kPa, 80); ind.size = nz(s.size, 0.5); ind.bov = s.bov || 'recirc';
      ind.stage_rpm = typeof s.stage_rpm === 'number' && isFinite(s.stage_rpm) ? s.stage_rpm : null;
    } else { ind.type = s.kind || 'roots'; ind.boost = nz(s.boost_kPa, 60); }
  }
  function buildInduction() {
    if (ind.type === 'atmo') return [];
    if (TURBOS[ind.type]) {
      var u = { type: 'turbo', count: TURBOS[ind.type], arrangement: SEQ_TURBOS[ind.type] ? 'sequential' : (TURBOS[ind.type] >= 2 ? 'parallel' : 'single'), boost_kPa: ind.boost, size: ind.size, bov: ind.bov };
      if (SEQ_TURBOS[ind.type] && ind.stage_rpm > 0) u.stage_rpm = ind.stage_rpm;
      return [u];
    }
    return [{ type: 'supercharger', kind: ind.type, boost_kPa: ind.boost }];
  }
  function effRedline() { return nz(tune.redline, spec.redline); }
  function effIdle() { return nz(tune.idle, spec.idle); }
  function effBoost() {
    var l = nz(tune.induction, spec.induction || []), m = 0;
    for (var i = 0; i < l.length; i++) m = Math.max(m, nz(l[i].boost_kPa, 0));
    return m;
  }

  // ---------- status / errors ----------
  // A status built from a dictionary key is kept so it can be re-rendered when the language changes; kernel/host text is shown as is (host text is mapped where known).
  var statusState = null;
  function setStatus(msg) { statusState = null; $('status').textContent = msg || ''; }
  function setStatusKey(key, m) { statusState = { key: key, m: m }; renderStatus(); }
  function renderStatus() { if (statusState) $('status').textContent = tr(statusState.key, { m: I18N.host(statusState.m) }); }
  var coreFlag = null, audioPath = '';
  function renderFlag() { if (coreFlag) $('stub-flag').textContent = tr(coreFlag); }
  function renderAudioPath() { $('audio-path-val').textContent = audioPath ? I18N.host(audioPath) : tr('audioIdle'); }
  function formatConfigError(msg) {
    var m = /(\d+) turbos need each bank to split into equal groups \((\d+) cylinders( on two banks)?\)/.exec(msg);
    if (m) return tr(m[3] ? 'err.turboSplitBanks' : 'err.turboSplit', { t: m[1], c: m[2] });
    return msg;
  }
  function clearErrors() { for (var i = 0; i < fields.length; i++) { fields[i].rawErr = ''; fields[i].err.textContent = ''; } setStatus(''); }
  function showError(d, msg) { var txt = formatConfigError(msg); if (d) { d.rawErr = msg; d.err.textContent = txt; } else setStatus(txt); }

  // ---------- config rebuild ----------
  var rebuildTimer = 0;
  function scheduleRebuild(ms) { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, ms); }
  function rebuild() {
    var c;
    try {
      c = ES.buildConfig(spec, tune, LAYOUTS);
    } catch (e) {
      showError(lastCtl, e && e.message ? e.message : String(e));
      return false;
    }
    for (var ck in cal) c[ck] = cal[ck];
    cfg = c;
    if (ind && !ind.touched && c.induction && c.induction[0] && typeof c.induction[0].size === 'number') {
      ind.size = c.induction[0].size;
      var sz = $('tune-ind-size'); if (sz) { sz.value = ind.size; var so = $('tune-ind-size-out'); if (so) so.textContent = fmt(ind.size, 2); }
    }
    // Say which core is playing: the placeholder is not the physical model, and the real one is not validated yet.
    $('stub-flag').hidden = !(c.stub || window.ES_WIP);
    coreFlag = c.stub ? 'stub.stub' : 'stub.wip'; renderFlag();
    clearErrors();
    host.setConfig(c);
    if (engineView) engineView.setConfig(c, spec, LAYOUTS);
    if (loadSeg) syncDrive();
    dirty = true; lastKey.view = null;
    return true;
  }

  // ---------- audio host ----------
  var host = createEngineHost({
    onTelemetry: function (t) { tel = t; },
    onPath: function (p) { audioPath = p || ''; renderAudioPath(); },
    onError: function (m) { setStatusKey('status.audio', m); }
  });

  function sendControls(partial) {
    for (var k in partial) controls[k] = partial[k];
    host.setControls(partial);
  }

  // ---------- spec sheet ----------
  function estimated(keys, list) {
    var est = list || spec.estimated || [];
    for (var i = 0; i < keys.length; i++) for (var j = 0; j < est.length; j++) {
      var k = keys[i], e = est[j];
      if (e === k || e.indexOf(k + '.') === 0 || k.indexOf(e + '.') === 0) return true;
    }
    return false;
  }
  function estBadge() { return el('span', { class: 'est', text: tr('est.badge'), title: tr('est.tip') }); }
  function sheetRow(dl, label, text, keys, list) {
    var dd = el('dd', { text: text });
    if (keys && estimated(keys, list)) dd.appendChild(estBadge());
    dl.appendChild(el('dt', { text: label }));
    dl.appendChild(dd);
    return dd;
  }
  function describeInduction() {
    var l = spec.induction || [];
    if (!l.length) return tr('ind.atmo');
    return l.map(function (s) {
      var ARR = { single: 'ind.single', 'twin-scroll': 'ind.twinscroll', parallel: 'ind.parallel', sequential: 'ind.sequential' };
      var p = s.type === 'turbo' ? (s.count === 3 ? tr('ind.triturbo') : s.count === 4 ? tr(s.arrangement === 'sequential' ? 'ind.quadSequential' : 'ind.quadturbo') : ARR[s.arrangement] ? tr(ARR[s.arrangement]) : (s.count === 2 ? tr('ind.biturbo') : tr('ind.turbo')))
        : tr('ind.sc', { k: SC_KINDS[s.kind] ? tr('ind.kind.' + s.kind) : (s.kind || '') }).replace(/^ /, '');
      return p + (s.boost_kPa ? ', ' + fmt(s.boost_kPa) + ' kPa' : '');
    }).join(' + ');
  }
  function renderSheet() {
    var L = LAYOUTS[spec.layoutKey], r = spec.rated || {};
    $('engine-name').textContent = spec.label ? engineName(spec) : (spec.make + ' ' + spec.model);
    var dl = $('sheet'); dl.textContent = '';
    sheetRow(dl, tr('sheet.layout'), L ? layoutName(spec.layoutKey) : String(spec.layoutKey), ['layoutKey', 'layout']);
    sheetRow(dl, tr('sheet.displacement'), nz(spec.displacement_cc, null) === null ? '—' : tr('sheet.displacementVal', { l: fmt(spec.displacement_cc / 1000, 1), cc: fmt(spec.displacement_cc) }), ['displacement_cc', 'displacement']);
    if (spec.rotary) {
      sheetRow(dl, tr('sheet.rotaryGeom'), fmt(spec.rotary.R_mm, 0) + ' × ' + fmt(spec.rotary.e_mm, 0) + ' × ' + fmt(spec.rotary.width_mm, 0) + ' mm', ['rotary']);
    } else {
      sheetRow(dl, tr('sheet.boreStroke'), fmt(spec.bore, 1) + ' × ' + fmt(spec.stroke, 1) + ' mm', ['bore', 'stroke']);
    }
    sheetRow(dl, tr('sheet.compression'), tr('sheet.compressionVal', { v: fmt(spec.compression, 1) }), ['compression']);
    var ddInd = sheetRow(dl, tr('sheet.induction'), describeInduction(), ['induction', 'boost_kPa']);
    if (!FEAT.induction && spec.induction && spec.induction.length) ddInd.appendChild(el('span', { class: 'est', text: tr('est.nosim'), title: tr('est.nosimTip') }));
    var ex = spec.exhaust;
    if (ex) sheetRow(dl, tr('sheet.exhaust'), (ex.layout === 'dual' ? tr('o.exl.dual') : tr('o.exl.single')) + ' · ' +
      (HEADERS.filter(function (h) { return h.v === ex.headers; })[0] ? tr(HEADERS.filter(function (h) { return h.v === ex.headers; })[0].k) : (ex.headers || '—')).toLowerCase() +
      (ex.crossover && ex.crossover !== 'none' ? tr('sheet.exCross', { x: ex.crossover.toUpperCase() }) : ''), ['exhaust']);
    sheetRow(dl, tr('sheet.firing'), spec.firingOrder || (L && L.order) || '—', ['firingOrder']);
    if (spec.rotary) {
      var pk = 'ports.' + (spec.rotary.ports || 'side-peripheral');
      sheetRow(dl, tr('sheet.ports'), tr(pk), ['rotary']);
    } else {
      sheetRow(dl, tr('sheet.valvetrain'), tr('sheet.valves', { n: nz(spec.valvesPerCyl, '—') }) + (spec.vvt ? tr('sheet.vvt') : ''), ['valvesPerCyl', 'vvt']);
    }
    var INJ = { port: 1, direct: 1, dual: 1 };
    sheetRow(dl, tr('sheet.fuel'), (spec.fuel === 'diesel' ? tr('fuel.diesel') : tr('fuel.gasoline')) + (spec.injection ? tr('sheet.injection', { x: INJ[spec.injection] ? tr('inj.' + spec.injection) : spec.injection }) : ''), ['fuel', 'injection']);
    var ddPow = sheetRow(dl, tr('sheet.power'), tr('sheet.powerVal', { kw: fmt(r.power_kW), hp: fmt(r.power_kW * 1.35962), rpm: fmt(r.power_rpm) }), ['rated.power_kW', 'rated.power_rpm', 'power_kW', 'power_rpm']);
    if (tr('sheet.powerTip')) ddPow.setAttribute('title', tr('sheet.powerTip'));
    sheetRow(dl, tr('sheet.torque'), r.torque_Nm > 0 ? tr('sheet.torqueVal', { nm: fmt(r.torque_Nm), rpm: fmt(r.torque_rpm) }) : '—', ['rated.torque_Nm', 'rated.torque_rpm', 'torque_Nm', 'torque_rpm']);
    sheetRow(dl, tr('sheet.redline'), tr('sheet.rpmVal', { v: fmt(spec.redline) }), ['redline']);
    sheetRow(dl, tr('sheet.idle'), tr('sheet.rpmVal', { v: fmt(spec.idle) }), ['idle']);
    var ul = $('sources'); ul.textContent = '';
    (spec.sources || []).forEach(function (u) {
      var a = el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: u.replace(/^https?:\/\//, '') });
      ul.appendChild(el('li', null, [a]));
    });
    $('sources-title').hidden = !(spec.sources && spec.sources.length);
  }

  // ---------- vehicle ----------
  var GENERIC_VEHICLE = { mass_kg: 1500, drive: 'fwd', gearbox: { type: 'manual', ratios: [3.6, 2.1, 1.4, 1.05, 0.85, 0.7], final: 3.7 }, grip: 'street' };
  var DRIVES = [{ v: 'fwd', k: 'o.drive.fwd' }, { v: 'rwd', k: 'o.drive.rwd' }, { v: 'awd', k: 'o.drive.awd' }];
  var BOXES = [{ v: 'manual', k: 'o.box.manual' }, { v: 'auto', k: 'o.box.auto' }, { v: 'dct', k: 'o.box.dct' }, { v: 'sequential', k: 'o.box.sequential' }, { v: 'direct', k: 'o.box.direct' }];
  var GRIPS = [{ v: 'street', k: 'o.grip.street' }, { v: 'sport', k: 'o.grip.sport' }, { v: 'track', k: 'o.grip.track' }];
  function nameOf(list, v) { var r = list.filter(function (o) { return o.v === v; })[0]; return r ? optText(r) : String(v); }
  function baseVehicle() { return spec.vehicle || GENERIC_VEHICLE; }
  // Launch control: offered only when the car has one (spec.vehicle.launchControl), off after every engine change.
  function launchSpec() { return (spec && spec.vehicle && spec.vehicle.launchControl) || null; }
  function syncLaunch() {
    var lc = launchSpec(), on = !!lc && $('launch').checked;
    $('launch-row').hidden = !lc;
    $('flag-launch').hidden = !lc;
    $('launch-label').textContent = lc && lc.rpm ? tr('drive.launchRpm', { rpm: fmt(lc.rpm) }) : tr('drive.launch');
    $('start-note').textContent = on
      ? tr('drive.noteLaunchOn', { rpm: lc.rpm ? tr('drive.noteLaunchRpm', { rpm: fmt(lc.rpm) }) : tr('drive.noteLaunchOwn') })
      : tr('drive.note') + (lc ? tr('drive.noteLaunchOpt') : '');
  }
  function resetLaunch() { $('launch').checked = false; sendControls({ launch: false }); syncLaunch(); }
  function renderVehicle() { resetLaunch(); renderVehicleSheet(); }
  // Sheet only (no launch reset): also what a language change re-runs.
  function renderVehicleSheet() {
    var v = spec.vehicle, dl = $('vsheet'), ul = $('vsources'), note = $('vehicle-note');
    dl.textContent = ''; ul.textContent = '';
    note.hidden = false;
    if (!v) {
      note.textContent = tr('veh.generic');
      return;
    }
    note.hidden = true; note.textContent = '';
    var e = v.estimated || [], g = v.gearbox || {};
    sheetRow(dl, tr('veh.mass'), tr('veh.massVal', { v: fmt(v.mass_kg) }), ['mass_kg'], e);
    sheetRow(dl, tr('veh.drive'), nameOf(DRIVES, v.drive), ['drive'], e);
    sheetRow(dl, tr('veh.gearbox'), tr('veh.gearboxVal', { type: nameOf(BOXES, g.type), n: g.ratios ? g.ratios.length : '—' }), ['gearbox.type', 'gearbox.ratios', 'gearbox'], e);
    sheetRow(dl, tr('veh.final'), fmt(g.final, 3), ['gearbox.final', 'gearbox'], e);
    if (v.electric) sheetRow(dl, tr('veh.electric'), tr('veh.electricVal', { kw: Math.round(v.electric.maxPower_kW), nm: Math.round(v.electric.maxTorque_Nm) }), ['electric', 'electric.maxPower_kW', 'electric.maxTorque_Nm'], e);
    sheetRow(dl, tr('veh.tires'), v.tire || '—', ['tire'], e);
    sheetRow(dl, tr('veh.cd'), tr('veh.cdVal', { cd: fmt(v.cd, 2), a: fmt(v.frontalArea_m2, 2) }), ['cd', 'frontalArea_m2'], e);
    sheetRow(dl, tr('veh.limiter'), v.limiter_kmh ? fmt(v.limiter_kmh) + ' km/h' : tr('veh.noLimiter'), ['limiter_kmh'], e);
    (v.sources || []).forEach(function (u) {
      ul.appendChild(el('li', null, [el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: u.replace(/^https?:\/\//, '') })]));
    });
    var r = v.rated || {}, ve = v.estimated || [];
    function rt(id, val, unit, key, dec) {
      var td = $(id); td.textContent = val ? fmt(val, dec) + '\u202f' + unit : '—';
      if (val && estimated([key], ve)) td.appendChild(estBadge());
    }
    rt('rt-t100', r.zeroTo100_s, 's', 'rated.zeroTo100_s', 1);
    rt('rt-vmax', r.topSpeed_kmh, 'km/h', 'rated.topSpeed_kmh', 0);
  }
  function driveAvailable() { return !!(cfg && cfg.vehicle && FEAT.drive); }
  function renderDriveReason() {
    $('drive-reason').textContent = driveAvailable() ? '' : tr(FEAT.drive ? 'drive.unavailNoVeh' : 'drive.unavailNoDrive');
  }
  function syncDrive() {
    var ok = driveAvailable(), inp = $('loadmode-drive');
    if (inp) inp.disabled = !ok;
    $('drive-reason').hidden = ok;
    renderDriveReason();
    if (!ok && controls.loadMode === 'drive') { sendControls({ loadMode: 'neutral' }); loadSeg.set('neutral'); }
    else if (ok && prefLoad === 'drive' && controls.loadMode !== 'drive') { sendControls({ loadMode: 'drive' }); loadSeg.set('drive'); }
    syncBenchVisibility();
  }

  // ---------- engine selection ----------
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function findEngines(q) {
    var n = norm(q).trim();
    if (!n) return [];
    var exact = CATALOG.filter(function (s) { return norm(s.label || s.id) === n || norm(s.labelEn || s.label || s.id) === n; });
    if (exact.length) return exact;
    var toks = n.split(/\s+/);
    return CATALOG.filter(function (s) {
      var L = LAYOUTS[s.layoutKey];   // layout label: "boxer", "en ligne", "inline", "vr6"
      var h = norm((s.label || s.id) + ' ' + (s.labelEn || '') + ' ' + (s.make || '') + ' ' + (s.model || '') + ' ' + (s.code || '') + ' ' + (L ? (L.label || '') + ' ' + (L.labelEn || '') : ''));   // French and English forms are both searchable
      var hc = h.replace(/[^a-z0-9]/g, '');   // "c63" finds "C 63", "gtr" finds "GT-R"
      return toks.every(function (t) { return h.indexOf(t) >= 0 || hc.indexOf(t.replace(/[^a-z0-9]/g, '')) >= 0; });
    });
  }
  function selectEngine(s) {
    spec = s;
    if (typeof VEHICLE_CATALOG !== 'undefined' && VEHICLE_CATALOG && VEHICLE_CATALOG[s.id]) spec.vehicle = VEHICLE_CATALOG[s.id]; else delete spec.vehicle;
    tune = defaultTune();
    initInd();
    renderPickerButton();
    try { cal = ES.calibrate(spec, LAYOUTS); } catch (e) { cal = { refGain: 1, refLevel: 1 }; setStatusKey('status.calib', e && e.message || e); }
    renderSheet();
    renderVehicle();
    syncFields();
    updateHoldRange();
    lastCtl = null;
    rebuild();
    sendControls({ holdRpm: controls.holdRpm });
    store('banc-moteur:last', s.id);
    dirty = true;
  }

  // ---------- engine picker: a button shows the choice, a combobox panel searches the catalogue ----------
  function factsOf(s, withPower) {
    var L = LAYOUTS[s.layoutKey], l = s.induction || [], r = s.rated || {};
    var asp = l.length ? l.map(function (i) { return i.type === 'turbo' ? tr(i.count === 2 ? 'facts.biturbo' : i.count === 3 ? 'facts.triturbo' : i.count === 4 ? 'facts.quadturbo' : 'facts.turbo') : tr('facts.sc'); }).join(' + ') : tr('facts.na');
    var f = [L ? layoutName(s.layoutKey) : (s.rotary ? tr('facts.rotors', { n: s.rotary.rotors }) : (s.cylinders ? tr('facts.cyl', { n: s.cylinders }) : null)), s.displacement_cc ? fmt(s.displacement_cc / 1000, 1) + '\u202fL' : null, asp];
    if (withPower && r.power_kW) f.push(fmt(r.power_kW * 1.35962) + '\u202f' + U('hp'));
    return f.filter(Boolean).join(' · ');
  }
  function renderPickerButton() {
    $('engine-pick-name').textContent = engineName(spec);
    $('engine-pick-facts').textContent = factsOf(spec, false);
  }
  function renderCount() {
    var n = CATALOG.length;
    $('engine-count').textContent = tr(n > 1 ? 'picker.count.many' : 'picker.count.one', { n: n }) + (usingSamples ? tr('picker.count.sample') : tr('picker.count.cat'));
  }
  var refreshPicker = function () {};
  var openPicker = function () {};
  function buildPicker() {
    var root = $('engine-picker'), btn = $('engine-pick'), panel = $('engine-panel'), input = $('engine-input'), list = $('engine-list'), hint = $('engine-hint');
    // Rows are built once; filtering only hides them, so 100 entries stay cheap.
    // Shown in alphabetical order of the name (it starts with the make, then the model); the row id keeps the catalogue index.
    var byName = CATALOG.map(function (s, i) { return { s: s, i: i, k: norm(engineName(s)) }; });
    byName.sort(function (a, b) { return a.k.localeCompare(b.k, 'en', { numeric: true }) || a.i - b.i; });
    var opts = byName.map(function (e) {
      var s = e.s, i = e.i;
      var cur = el('span', { class: 'est cur', text: tr('picker.current') });
      var nm = el('span', { class: 'opt-name', text: engineName(s) }, [cur]), ft = el('span', { class: 'opt-facts', text: factsOf(s, true) });
      var li = el('li', { id: 'engine-opt-' + i, role: 'option', 'aria-selected': 'false' }, [nm, ft]);
      li.addEventListener('click', function () { choose(s); });
      list.appendChild(li);
      return { li: li, s: s, cur: cur, nm: nm, ft: ft };
    });
    var shown = [], active = -1, activeLi = null;
    function setActive(k) {
      if (activeLi) { activeLi.classList.remove('active'); activeLi.setAttribute('aria-selected', 'false'); activeLi = null; }
      active = shown.length ? clamp(k, 0, shown.length - 1) : -1;
      if (active < 0) { input.removeAttribute('aria-activedescendant'); return; }
      var li = activeLi = shown[active].li;
      li.classList.add('active'); li.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', li.getAttribute('id'));
      if (li.scrollIntoView) li.scrollIntoView({ block: 'nearest' });
    }
    function filter() {
      var q = input.value, typed = !!norm(q).trim(), m = typed ? findEngines(q) : CATALOG, ci = 0;
      shown = [];
      opts.forEach(function (o) { var on = m.indexOf(o.s) >= 0; o.li.hidden = !on; if (on) { if (o.s === spec) ci = shown.length; shown.push(o); } });
      hint.textContent = !typed ? '' : shown.length ? tr(shown.length > 1 ? 'picker.results.many' : 'picker.results.one', { n: shown.length }) : tr('picker.none', { q: q.trim() });
      setActive(typed ? 0 : ci);   // typing: Enter takes the best match; empty: start on the current engine
    }
    function isOpen() { return !panel.hidden; }
    function open() {
      if (!isOpen()) {
        opts.forEach(function (o) { o.cur.hidden = o.s !== spec; });
        panel.hidden = false;
        btn.setAttribute('aria-expanded', 'true'); input.setAttribute('aria-expanded', 'true');
        input.value = '';
        filter();
      }
      input.focus();
    }
    // toButton: focus goes back to the button (choice, Escape), so the driving keys work at once.
    function close(toButton) {
      if (!isOpen()) return;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false'); input.setAttribute('aria-expanded', 'false');
      hint.textContent = '';
      if (toButton) btn.focus(); else if (document.activeElement === input) input.blur();
    }
    function choose(s) { close(true); if (s !== spec) selectEngine(s); }
    function inside(n) { for (; n; n = n.parentNode) if (n === root) return true; return false; }
    openPicker = open;
    // Language change: rewrite the row texts in place (the open/closed state, the query and the active row stay).
    refreshPicker = function () {
      opts.forEach(function (o) {
        o.nm.textContent = engineName(o.s); o.nm.appendChild(o.cur); o.cur.textContent = tr('picker.current');
        o.ft.textContent = factsOf(o.s, true);
      });
      if (isOpen()) { var keep = shown[active]; filter(); if (keep && shown.indexOf(keep) >= 0) setActive(shown.indexOf(keep)); }
    };
    btn.addEventListener('click', function () { if (isOpen()) close(true); else open(); });
    btn.addEventListener('keydown', function (e) { if (e.repeat && e.key === 'Enter') e.preventDefault(); });   // a held Enter must not reopen it
    input.addEventListener('input', filter);
    input.addEventListener('keydown', function (e) {
      if (e.isComposing) return;
      var k = e.key, step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[k];
      if (step) { e.preventDefault(); setActive(active < 0 ? 0 : active + step); }
      else if (k === 'Enter') { e.preventDefault(); if (shown[active]) choose(shown[active].s); }
      else if (k === 'Escape') { e.preventDefault(); close(true); }
      else if (k === 'Tab') setTimeout(function () { if (!inside(document.activeElement)) close(false); }, 0);   // after the focus moved
    });
    // A click on a row must not blur the field first; the list itself (its scrollbar) keeps the default.
    list.addEventListener('mousedown', function (e) { if (e.target !== list) e.preventDefault(); });
    // Outside click closes on "click", not "pointerdown": the in-flow panel collapsing mid-press would move the target under the pointer.
    document.addEventListener('click', function (e) { if (isOpen() && !inside(e.target)) close(false); });
  }

  // ---------- generic field builder (Réglages) ----------
  function addField(parent, d) {
    var row = el('div', { class: 'row' + (d.kind === 'check' ? ' check' : ''), id: 'row-' + d.id });
    var lab = el('label', { class: 'lbl', for: d.id, text: tr(d.label) });   // d.label is a dictionary key
    var err = el('span', { class: 'err', id: d.id + '-err', 'aria-live': 'polite' });
    var out = null, input, ctl = el('div', { class: 'ctl' });
    if (d.kind === 'range') {
      input = el('input', { type: 'range', id: d.id, min: d.min, max: d.max, step: d.step });
      out = el('output', { id: d.id + '-out', for: d.id });
    } else if (d.kind === 'check') {
      input = el('input', { type: 'checkbox', id: d.id });
    } else {
      input = el('select', { id: d.id });
    }
    ctl.appendChild(input);
    if (d.kind === 'check') { row.appendChild(ctl); row.appendChild(lab); } else { row.appendChild(lab); if (out) row.appendChild(out); row.appendChild(ctl); }
    if (d.hint) row.appendChild(d.hintEl = el('p', { class: 'hint', id: d.id + '-hint', text: tr(d.hint) }));
    row.appendChild(err);
    parent.appendChild(row);
    d.row = row; d.input = input; d.out = out; d.err = err; d.labelEl = lab;
    input.addEventListener(d.kind === 'range' ? 'input' : 'change', function () {
      var v = d.kind === 'range' ? parseFloat(input.value) : d.kind === 'check' ? input.checked : input.value;
      lastCtl = d;
      d.write(v);
      showOut(d);
      if (d.sideEffect) d.sideEffect();
      syncVisibility();
      if (!d.noRebuild) scheduleRebuild(d.kind === 'range' ? 120 : 0);
    });
    fields.push(d);
    return d;
  }
  function showOut(d) {
    if (d.out) d.out.textContent = fmt(parseFloat(d.input.value), d.digits || 0) + (d.unit ? '\u202f' + U(d.unit) : '');
  }
  function syncVisibility() {
    for (var i = 0; i < fields.length; i++) if (fields[i].visible) fields[i].row.hidden = !fields[i].visible();
  }
  function fillOptions(d) {
    d.input.textContent = '';
    d.options().forEach(function (o) { d.input.appendChild(el('option', { value: o.v, text: optText(o) })); });
  }
  // Language change: labels, hints, option texts and unit outputs only; values and error messages stay.
  function relabelFields() {
    groupEls.forEach(function (g) { g.el.textContent = tr(g.key); });
    for (var i = 0; i < fields.length; i++) {
      var d = fields[i];
      d.labelEl.textContent = tr(d.label);
      if (d.hintEl) d.hintEl.textContent = tr(d.hint);
      if (typeof d.options === 'function') { var cur = d.input.value; fillOptions(d); d.input.value = cur; }
      showOut(d);
      if (d.rawErr) d.err.textContent = formatConfigError(d.rawErr);
    }
    var note = $('ind-note'); if (note) note.textContent = tr('f.indNote');
  }
  function syncFields() {
    if (!spec) return;
    for (var i = 0; i < fields.length; i++) {
      var d = fields[i];
      if (typeof d.options === 'function') fillOptions(d);
      if (d.range) { var r = d.range(); d.input.setAttribute('min', r[0]); d.input.setAttribute('max', r[1]); }   // bounds before value: the browser clamps to them
      var v = d.read();
      if (d.kind === 'check') d.input.checked = !!v; else d.input.value = v;
      showOut(d);
      d.err.textContent = '';
    }
    syncVisibility();
  }
  var groupEls = [];
  function group(parent, title, open) {
    var det = el('details', open ? { open: '' } : null), sm = el('summary', { text: tr(title) });   // title is a dictionary key
    groupEls.push({ el: sm, key: title });
    det.appendChild(sm);
    var body = el('div', { class: 'body' });
    det.appendChild(body); parent.appendChild(det);
    return body;
  }

  function buildTuneUI() {
    var root = $('tune-groups');
    function sel(body, id, label, list, read, write, extra) {
      var d = addField(body, { id: id, kind: 'select', label: label, options: typeof list === 'function' ? list : function () { return list; }, read: read, write: write });
      if (extra) for (var k in extra) d[k] = extra[k];
      return d;
    }
    function rng(body, id, label, min, max, step, unit, digits, read, write, extra) {
      var d = addField(body, { id: id, kind: 'range', label: label, min: min, max: max, step: step, unit: unit, digits: digits, read: read, write: write });
      if (extra) for (var k in extra) d[k] = extra[k];
      return d;
    }
    var b;
    // Architecture
    b = group(root, 'g.layout', true);
    sel(b, 'tune-layout', 'f.layout', function () {
      var isR = !!spec.rotary;
      return Object.keys(LAYOUTS).filter(function (k) { return (LAYOUTS[k].layout === 'R') === isR && LAYOUTS[k].cylinders === spec.cylinders; }).map(function (k) { return { v: k, t: layoutName(k) }; });
    }, function () { return nz(tune.layoutKey, spec.layoutKey); }, function (v) { tune.layoutKey = v === spec.layoutKey ? null : v; });
    sel(b, 'tune-headers', 'f.headers', HEADERS, function () { return nz(tune.exhaust.headers, nz(spec.exhaust && spec.exhaust.headers, 'log')); }, function (v) { tune.exhaust.headers = v; });
    sel(b, 'tune-crossover', 'f.crossover', CROSSOVERS, function () { return nz(tune.exhaust.crossover, nz(spec.exhaust && spec.exhaust.crossover, 'none')); }, function (v) { tune.exhaust.crossover = v; });
    sel(b, 'tune-exlayout', 'f.exlayout', EXLAYOUTS, function () { return nz(tune.exhaust.layout, nz(spec.exhaust && spec.exhaust.layout, 'single')); }, function (v) { tune.exhaust.layout = v; });
    rng(b, 'tune-diameter', 'f.diameter', 0.7, 1.5, 0.01, '×', 2, function () { return tune.exhaust.diameterScale; }, function (v) { tune.exhaust.diameterScale = v; });
    // Admission
    b = group(root, 'g.intake', false);
    sel(b, 'tune-intake', 'f.intake', INTAKES, function () { return tune.intake; }, function (v) { tune.intake = v; });
    // Suralimentation
    b = group(root, 'g.boost', false);
    if (!FEAT.induction) {
      b.appendChild(el('p', { class: 'note warn', id: 'ind-note', text: tr('f.indNote') }));
      b.classList.add('subdued');
    }
    function touchInd() { ind.touched = true; tune.induction = buildInduction(); }
    sel(b, 'tune-ind-type', 'f.indType', INDUCTION_TYPES, function () { return ind.type; }, function (v) {
      ind.type = v; if (v !== 'atmo' && ind.boost <= 0) ind.boost = 80; touchInd();
    }, { sideEffect: function () { $('tune-ind-boost').value = ind.boost; showOut(fields.filter(function (f) { return f.id === 'tune-ind-boost'; })[0]); } });
    rng(b, 'tune-ind-boost', 'f.indBoost', 0, 250, 5, 'kPa', 0, function () { return ind.boost; }, function (v) { ind.boost = v; touchInd(); },
      { visible: function () { return ind.type !== 'atmo'; } });
    rng(b, 'tune-ind-size', 'f.indSize', 0, 1, 0.05, '', 2, function () { return ind.size; }, function (v) { ind.size = v; touchInd(); },
      { visible: function () { return TURBOS[ind.type] > 0; } });
    sel(b, 'tune-ind-bov', 'f.indBov', BOVS, function () { return ind.bov; }, function (v) { ind.bov = v; touchInd(); },
      { visible: function () { return TURBOS[ind.type] > 0; } });
    // Distribution
    b = group(root, 'g.valvetrain', false);
    rng(b, 'tune-cam-duration', 'f.camDuration', -20, 60, 1, '°', 0, function () { return tune.cam.duration; }, function (v) { tune.cam.duration = v; },
      { visible: function () { return !spec.rotary; } });
    rng(b, 'tune-cam-overlap', 'f.camOverlap', -20, 40, 1, '°', 0, function () { return tune.cam.overlap; }, function (v) { tune.cam.overlap = v; },
      { visible: function () { return !spec.rotary; } });
    // Moteur
    b = group(root, 'g.engine', false);
    rng(b, 'tune-bore', 'f.bore', 50, 120, 0.5, 'mm', 1, function () { return nz(tune.bore, nz(spec.bore, 86)); }, function (v) { tune.bore = v; },
      { visible: function () { return !spec.rotary; } });
    rng(b, 'tune-stroke', 'f.stroke', 40, 120, 0.5, 'mm', 1, function () { return nz(tune.stroke, nz(spec.stroke, 86)); }, function (v) { tune.stroke = v; },
      { visible: function () { return !spec.rotary; } });
    rng(b, 'tune-compression', 'f.compression', 6, 22, 0.1, ': 1', 1, function () { return nz(tune.compression, spec.compression); }, function (v) { tune.compression = v; });
    // Maxima follow the loaded car (H2 at 14 000, race idles of 2500+), so the slider never clamps the car's own value.
    rng(b, 'tune-redline', 'f.redline', 3000, 12000, 100, 'rpm', 0, function () { return nz(tune.redline, spec.redline); }, function (v) { tune.redline = v; },
      { sideEffect: function () { updateHoldRange(); }, range: function () { return [3000, Math.max(12000, Math.min(20000, Math.ceil((nz(spec.redline, 0) + 1000) / 500) * 500))]; } });
    rng(b, 'tune-idle', 'f.idle', 500, 1500, 10, 'rpm', 0, function () { return nz(tune.idle, spec.idle); }, function (v) { tune.idle = v; },
      { sideEffect: function () { updateHoldRange(); }, range: function () { return [500, Math.max(1500, Math.min(6000, Math.ceil(nz(spec.idle, 0) * 1.3 / 100) * 100))]; } });
    // Allumage
    b = group(root, 'g.ignition', false);
    rng(b, 'tune-advance', 'f.advance', -10, 10, 0.5, '°', 1, function () { return tune.ignition.advance; }, function (v) { tune.ignition.advance = v; });
    addField(b, { id: 'tune-pops', kind: 'check', label: 'f.pops', read: function () { return tune.ignition.pops; }, write: function (v) { tune.ignition.pops = v; } });
    // Véhicule
    b = group(root, 'g.vehicle', false);
    var TV = function () { return tune.vehicle; };
    rng(b, 'tune-mass', 'f.mass', 300, 3500, 10, 'kg', 0, function () { return nz(TV().mass_kg, baseVehicle().mass_kg); }, function (v) { TV().mass_kg = v; });
    rng(b, 'tune-final', 'f.final', 1.5, 7, 0.01, '', 2, function () { return nz(TV().final, (baseVehicle().gearbox || {}).final || 3.7); }, function (v) { TV().final = v; });
    sel(b, 'tune-gearbox', 'f.gearbox', BOXES, function () { return nz(TV().gearboxType, (baseVehicle().gearbox || {}).type || 'manual'); }, function (v) { TV().gearboxType = v; });
    sel(b, 'tune-grip', 'f.grip', GRIPS, function () { return nz(TV().grip, baseVehicle().grip || 'street'); }, function (v) { TV().grip = v; });
    sel(b, 'tune-drive', 'f.drive', DRIVES, function () { return nz(TV().drive, baseVehicle().drive || 'fwd'); }, function (v) { TV().drive = v; });
    addField(b, { id: 'tune-nolimiter', kind: 'check', label: 'f.noLimiter', read: function () { return TV().limiter === false; }, write: function (v) { TV().limiter = !v; } });
    // Son
    b = group(root, 'g.sound', false);
    rng(b, 'tune-dynamics', 'f.dynamics', 0, 0.7, 0.01, '', 2, function () { return controls.dynamics; },
      function (v) { sendControls({ dynamics: v }); }, { noRebuild: true,
        hint: 'f.dynamicsHint' });
  }

  // ---------- segmented controls ----------
  var segLabels = [];
  function makeSeg(container, name, options, value, onChange, cls) {
    container.className = 'seg' + (cls ? ' ' + cls : '');
    container.setAttribute('role', 'radiogroup');
    options.forEach(function (o) {
      var id = name + '-' + o.v;
      var inp = el('input', { type: 'radio', name: name, id: id, value: o.v });
      if (o.v === value) inp.checked = true;
      inp.addEventListener('change', function () { if (inp.checked) onChange(o.v); });
      var sp = el('span', { text: optText(o) });
      segLabels.push({ el: sp, o: o });
      container.appendChild(el('label', { for: id }, [inp, sp]));
    });
    return { set: function (v) { var i = $(name + '-' + v); if (i) i.checked = true; } };
  }

  var variantSeg, loadSeg, gearSeg;
  function setVariant(v) {
    if (v === curVariant) return;
    prevVariant = curVariant; curVariant = v;
    tune.exhaust.variant = v;
    variantSeg.set(v);
    lastCtl = null;
    scheduleRebuild(0);
  }

  function showHold() { $('hold-rpm-out').textContent = fmt(controls.holdRpm) + '\u202f' + U('rpm'); }
  function updateHoldRange() {
    if (!spec) return;
    var h = $('hold-rpm'), lo = effIdle(), hi = effRedline();
    h.min = lo; h.max = hi;
    controls.holdRpm = clamp(controls.holdRpm, lo, hi);
    h.value = controls.holdRpm;
    showHold();
    sendControls({ holdRpm: controls.holdRpm });
    dirty = true;
  }

  function buildBenchUI() {
    variantSeg = makeSeg($('seg-variant'), 'variant', VARIANTS, curVariant, function (v) { setVariant(v); });
    loadSeg = makeSeg($('seg-load'), 'loadmode', [{ v: 'drive', k: 'load.drive' }, { v: 'neutral', k: 'load.neutral' }, { v: 'hold', k: 'load.hold' }, { v: 'gear', k: 'load.gear' }], controls.loadMode, function (v) {
      prefLoad = v; sendControls({ loadMode: v }); syncBenchVisibility();
    });
    gearSeg = makeSeg($('seg-gear'), 'gear', [{ v: '2', k: 'gear.2' }, { v: '3', k: 'gear.3' }, { v: '4', k: 'gear.4' }], String(controls.gear), function (v) { sendControls({ gear: parseInt(v, 10) }); });
    makeSeg($('seg-mic'), 'mic', [{ v: 'rear', k: 'mic.rear' }, { v: 'front', k: 'mic.front' }, { v: 'cabin', k: 'mic.cabin' }, { v: 'chase', k: 'mic.chase' }], controls.mic, function (v) { sendControls({ mic: v }); }, 'intake');
    makeSeg($('seg-room'), 'room', [{ v: 'open', k: 'room.open' }, { v: 'garage', k: 'room.garage' }, { v: 'tunnel', k: 'room.tunnel' }], controls.room, function (v) { sendControls({ room: v }); }, 'intake');
    $('hold-rpm').addEventListener('input', function (e) {
      var v = parseFloat(e.target.value);
      controls.holdRpm = v; showHold(); sendControls({ holdRpm: v });
    });
    $('pedal-hold').addEventListener('input', function (e) { setPedalHold(e.target.value); });
    syncBenchVisibility();
  }
  var brakePtr = false, brakeKey = false, brk = 0, brkSent = 0, autoHold = false;
  function gearShift(d) {
    var n = (tel && tel.gearCount) || (cfg && cfg.vehicle ? cfg.vehicle.ratios.length : 6);
    sendControls({ gearReq: clamp(controls.gearReq + d, 0, n) });
  }
  function doRunReset() {
    // put back at rest and held there: without this a pedal still ramping down relaunches the car before the hold sees it stopped
    if (gasTarget() === 0) { ped = lastSent = 0; autoHold = true; brk = brkSent = 1; sendControls({ pedal: 0, brake: 1 }); }
    sendControls({ runReset: controls.runReset + 1 });
    if (controls.shiftMode === 'manual') sendControls({ gearReq: 1 });
  }
  function buildDrive() {
    makeSeg($('seg-shift'), 'shiftmode', [{ v: 'auto', k: 'shift.auto' }, { v: 'manual', k: 'shift.manual' }], controls.shiftMode, function (v) {
      if (v === 'manual') sendControls({ gearReq: Math.max(1, (tel && tel.gear) || 1) });
      sendControls({ shiftMode: v }); syncBenchVisibility();
    });
    var b = $('brake');
    b.addEventListener('pointerdown', function (e) { brakePtr = true; try { b.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { b.addEventListener(n, function () { brakePtr = false; }); });
    b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    $('gear-up').addEventListener('click', function () { gearShift(1); });
    $('gear-down').addEventListener('click', function () { gearShift(-1); });
    $('run-reset').addEventListener('click', doRunReset);
    $('tcs').addEventListener('change', function (e) { sendControls({ tcs: e.target.checked }); });
    $('launch').addEventListener('change', function (e) { sendControls({ launch: !!(e.target.checked && launchSpec()) }); syncLaunch(); });
  }
  function syncBenchVisibility() {
    var drive = controls.loadMode === 'drive';
    $('manual-row').hidden = !drive || controls.shiftMode !== 'manual';
    $('row-hold').hidden = controls.loadMode !== 'hold';
    $('seg-gear-wrap').hidden = controls.loadMode !== 'gear';
    $('drive-panel').hidden = !drive;
    $('drive-flags').hidden = !drive;
    $('times-panel').hidden = !drive;
    $('seg-shift-wrap').hidden = !drive;
    $('drive-console').hidden = !drive;
    $('brake').hidden = !drive;
    $('bench').classList.toggle('driving', drive);
  }

  // ---------- pedal ----------
  var gasPtr = false, gasKey = 0, ped = 0, lastSent = 0, lastSendAt = 0;
  // slider move and digit key: one path
  function setPedalHold(v) { $('pedal-hold').value = String(v); $('pedal-hold-out').textContent = fmt(parseFloat(v)) + '\u202f%'; }
  function releaseGas() { gasPtr = false; gasKey = 0; brakePtr = false; brakeKey = false; }
  function buildPedal() {
    var g = $('gas');
    g.addEventListener('pointerdown', function (e) { gasPtr = true; try { g.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { g.addEventListener(n, function () { gasPtr = false; }); });
    g.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    function typing(t) { return !!t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable === true); }
    function textual(t) { return t && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|number|email|url)$/.test(t.type))); }
    document.addEventListener('keydown', function (e) {
      if (textual(e.target)) return;
      // Picker shortcuts: "/" (e.key, so AZERTY layouts work) or Ctrl+K; only these two keys are taken.
      if ((e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K'))) { e.preventDefault(); openPicker(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') { gasKey = e.shiftKey ? 0.3 : 1; e.preventDefault(); }
      else if (e.repeat) return;
      else if (/^[0-9]$/.test(e.key) || (!e.shiftKey && /^(?:Digit|Numpad)([0-9])$/.test(e.code || ''))) {
        var dm = /^[0-9]$/.test(e.key) ? e.key : /^(?:Digit|Numpad)([0-9])$/.exec(e.code)[1];
        if (!typing(e.target)) setPedalHold(parseInt(dm, 10) * 10);   // never while a field has the focus (search box: "911")
      }
      else if (e.key === 'b' || e.key === 'B') { if (prevVariant !== curVariant) setVariant(prevVariant); }
      else if (controls.loadMode === 'drive') {
        var k = e.key.toLowerCase();
        if (k === 'f') brakeKey = true;
        else if (k === 'm' && controls.shiftMode === 'manual') gearShift(1);
        else if (k === 'd' && controls.shiftMode === 'manual') gearShift(-1);
        else if (k === 'r') doRunReset();
      }
    });
    document.addEventListener('keyup', function (e) { if (e.key === 'f' || e.key === 'F') brakeKey = false; if (e.code === 'Space') { gasKey = 0; if (!textual(e.target)) e.preventDefault(); } });
    window.addEventListener('blur', releaseGas);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        releaseGas();
        if (rafId && typeof cancelAnimationFrame === 'function') { cancelAnimationFrame(rafId); rafId = 0; }
      } else {
        t0 = 0; dirty = true; lastKey.spec = null; lastKey.view = null;
        scheduleFrame();
      }
    });
  }
  function gasTarget() { return Math.max(gasPtr ? 1 : gasKey, parseFloat($('pedal-hold').value) / 100); }
  function pedalStep(dt, now) {
    var held = gasPtr || gasKey > 0, target = gasTarget(), bh = brakePtr || brakeKey, go = false;
    ped = target > ped ? Math.min(target, ped + dt * 6) : Math.max(target, ped - dt * 8);
    // Auto-hold: at rest in drive mode with no throttle the page holds the brake, so nothing creeps and the next press is a standing start.
    // It lets go in the message that carries the pedal past the clock's 0.2 threshold: earlier, a car that creeps leaves rest before the clock starts.
    if (controls.loadMode !== 'drive') autoHold = false;
    else if (target === 0) { if (!(tel && tel.speed_kmh >= 0.5)) autoHold = true; }
    else if (autoHold && ped >= Math.min(0.2, target)) { autoHold = false; go = true; if (!bh) brk = 0; }
    var bOn = bh || autoHold;
    // Brake-and-throttle launch: releasing the brake at rest with the throttle down drops brake to 0 at once,
    // so powerful cars do not push through a fading brake and disarm the clock (vehicle.js).
    if (!bOn && brk > 0 && controls.loadMode === 'drive' && ped >= 0.2 && !(tel && tel.speed_kmh >= 0.5)) brk = 0;
    else brk = bOn ? Math.min(1, brk + dt * 8) : Math.max(0, brk - dt * 8);
    if (go) { brkSent = brk; lastSent = ped; lastSendAt = now; sendControls({ brake: brk, pedal: ped }); }
    else {
      if (Math.abs(brk - brkSent) > 0.01 || (brk === (bOn ? 1 : 0) && brk !== brkSent)) { brkSent = brk; sendControls({ brake: brk }); }
      if ((Math.abs(ped - lastSent) > 0.004 || (ped === target && ped !== lastSent)) && now - lastSendAt >= 30) {
        lastSent = ped; lastSendAt = now; sendControls({ pedal: ped });
      }
    }
    $('brake').classList.toggle('down', bh); $('brake').setAttribute('aria-pressed', bh ? 'true' : 'false');
    $('gas').classList.toggle('down', held);
    $('gas').setAttribute('aria-pressed', held ? 'true' : 'false');
  }

  // ---------- render loop ----------
  var cells = {}, shown = { rpm: 0, map: 101.3 }, lastKey = {}, t0 = 0, rafId = 0;
  function scheduleFrame() {
    if (rafId || document.hidden) return;
    rafId = requestAnimationFrame(frame);
  }
  var ZERO = { rpm: 0, torque_Nm: 0, power_kW: 0, lambda: 1, egt_K: 293.15, turbo_rpm: [], boost_kPa: 0, map_kPa: 101.3, fuelCut: false, limiter: false, running: false };
  function setCell(id, text, dim) {
    var c = cells[id];
    if (c.last !== text) { c.val.firstChild.nodeValue = text; c.last = text; }
    if (c.dim !== !!dim) { c.root.classList.toggle('dim', !!dim); c.dim = !!dim; }
  }
  function buildCells() {
    var defs = [
      ['rpm', 'ro.rpm', 'rpm', ''], ['tq', 'ro.torque', 'N·m', ''], ['kw', 'ro.power', 'kW', ''], ['ch', 'ro.power', 'hp', '', 'ro.hpTip'],
      ['lam', 'ro.lambda', '', ''], ['egt', 'ro.egt', '°C', 'ex'], ['turbo', 'ro.turbo', 'krpm', 'in'], ['boost', 'ro.boost', 'kPa', 'in'], ['spl', 'ro.spl', 'dB SPL', '', 'ro.splTip']
    ];
    var host_ = $('readouts');
    defs.forEach(function (d) {
      var val = el('span', { class: 'val' + (d[3] ? ' ' + d[3] : '') });
      val.appendChild(document.createTextNode('—'));
      var small = d[2] ? el('small', { text: U(d[2]) }) : null;
      if (small) val.appendChild(small);
      var lbl = el('span', { class: 'lbl', text: tr(d[1]) });
      var root = el('div', { class: 'cell' }, [lbl, val]);
      host_.appendChild(root);
      cells[d[0]] = { root: root, val: val, last: null, dim: false, lbl: lbl, small: small, def: d };
      cellTitle(cells[d[0]]);
    });
  }
  function cellTitle(c) {
    var tt = c.def[4] ? tr(c.def[4]) : '';
    if (tt) c.root.setAttribute('title', tt); else c.root.removeAttribute('title');
  }
  function relabelCells() {
    for (var id in cells) {
      var c = cells[id];
      c.lbl.textContent = tr(c.def[1]);
      if (c.small) c.small.textContent = U(c.def[2]);
      cellTitle(c);
      c.last = null;   // numbers are re-written at the next frame (decimal separator)
    }
  }

  var txtCache = {};
  function txt(id, v) { if (txtCache[id] !== v) { txtCache[id] = v; $(id).textContent = v; } }
  // Clock (docs/CONTRAT.md §4, run): 0 or absent = not reached; an older kernel without these fields shows dashes.
  function secs(s) { return s > 0 ? fmt(s, 2) + '\u202fs' : '—'; }
  function trap(s, v) { return s > 0 ? fmt(s, 2) + '\u202fs · ' + (v > 0 ? fmt(v) + '\u202fkm/h' : '—') : '—'; }
  function runState(run) {
    if (typeof run.armed !== 'boolean') return tr('run.none');
    var st = run.armed ? tr('run.armed')
      : run.t_s > 0 ? tr('run.running', { t: fmt(run.t_s, 1) })
      : tr('run.waiting');
    return st + (run.rolling_kmh > 1 ? tr(run.armed ? 'run.rollLast' : 'run.roll', { v: fmt(run.rolling_kmh) }) : '') + '.';
  }
  function frame(now) {
    rafId = 0;
    if (document.hidden) return;
    scheduleFrame();
    var dt = t0 ? Math.min(0.1, Math.max(0, (now - t0) / 1000)) : 0.016; t0 = now;
    if (!spec) return;
    pedalStep(dt, now);
    var t = tel || ZERO;
    var k = REDUCED ? 1 : Math.min(1, dt * 16);
    shown.rpm += (t.rpm - shown.rpm) * k; shown.map += (t.map_kPa - shown.map) * k;
    if (Math.abs(shown.rpm - t.rpm) < 0.5) shown.rpm = t.rpm;

    // readouts
    var live = t.running || t.rpm > 30;
    setCell('rpm', fmt(t.rpm), !live);
    setCell('tq', live ? fmt(t.torque_Nm) : '—', !live);
    setCell('kw', live ? fmt(t.power_kW, 1) : '—', !live);
    setCell('ch', live ? fmt(t.power_kW * 1.35962) : '—', !live);
    setCell('lam', live && t.lambda < 3 ? fmt(t.lambda, 2) : '—', !live || t.lambda >= 3);
    setCell('egt', live ? fmt(t.egt_K - 273.15) : '—', !live);
    var hasTurbo = t.turbo_rpm && t.turbo_rpm.length > 0;
    var indOk = !!FEAT.induction;
    setCell('turbo', indOk && hasTurbo && live ? fmt(Math.max.apply(null, t.turbo_rpm) / 1000) : '—', !(indOk && hasTurbo && live));
    setCell('boost', live && indOk ? fmt(t.boost_kPa) : '—', !live || !indOk || !(effBoost() > 0));
    var hasSpl = typeof t.spl_dB === 'number' && isFinite(t.spl_dB);
    setCell('spl', live && hasSpl ? fmt(t.spl_dB) : '—', !(live && hasSpl));
    $('flag-cut').classList.toggle('on', !!t.fuelCut);
    $('flag-limiter').classList.toggle('on', !!t.limiter);

    // driving panel
    if (controls.loadMode === 'drive') {
      var run = t.run || {}, spd = t.speed_kmh || 0;
      txt('speed-val', fmt(spd));
      txt('gear-val', t.gear > 0 ? String(t.gear) : 'N');
      txt('gear-count', t.gearCount ? tr('drive.gearOf', { n: t.gearCount }) : '');
      $('flag-shift').classList.toggle('on', !!t.shifting);
      $('flag-tcs').classList.toggle('on', !!t.tcsActive);
      $('flag-vlim').classList.toggle('on', !!t.speedLimited);
      $('flag-launch').classList.toggle('on', !!t.launchActive);
      $('flag-hold').classList.toggle('on', autoHold);
      txt('run-state', runState(run));
      txt('tm-t60', secs(run.t60mph_s));
      txt('tm-t100200', run.t100_s && run.t200_s ? secs(run.t200_s - run.t100_s) : '—');
      txt('tm-m18', trap(run.t18mile_s, run.v18mile_kmh));
      txt('tm-m14', trap(run.t14mile_s, run.v14mile_kmh));
      txt('tm-m12', trap(run.t12mile_s, run.v12mile_kmh));
      txt('tm-m1', trap(run.t1mile_s, run.v1mile_kmh));
      txt('tm-t', run.t_s ? fmt(run.t_s, 1) + '\u202fs' : '—');
      txt('tm-t100', run.t100_s ? fmt(run.t100_s, 2) + '\u202fs' : '—');
      txt('tm-t200', run.t200_s ? fmt(run.t200_s, 2) + '\u202fs' : '—');
      txt('tm-vmax', run.vmax_kmh ? fmt(run.vmax_kmh) + '\u202fkm/h' : '—');
    }
    // dials
    var rl = effRedline(), tmax = Math.max(4000, Math.ceil((rl + 400) / 1000) * 1000);
    var mmax = Math.max(120, Math.ceil((101.3 + effBoost() + 15) / 20) * 20);
    var key = Math.round(shown.rpm) + '|' + Math.round(shown.map) + '|' + tmax + '|' + mmax + '|' + rl;
    if (dirty || key !== lastKey.dials) {
      lastKey.dials = key;
      var C = Gauges.colors();
      Gauges.dial($('tach'), { min: 0, max: tmax, major: 1000, minor: 500, scale: 1000, value: shown.rpm,
        zones: [{ from: Math.min(rl, tmax), to: tmax, color: C.redline }], label: tr('gauge.tach'), unit: tr('gauge.tachUnit'), readout: fmt(shown.rpm) });
      var wide = mmax > 200;
      Gauges.dial($('mapgauge'), { min: 20, max: mmax, major: wide ? 40 : 20, minor: wide ? 20 : 10, value: shown.map,
        zones: [{ from: 101.3, to: mmax, color: C.intake }], label: tr('gauge.map'), unit: tr('gauge.mapUnit'), readout: fmt(shown.map), needle: C.ink });
    }
    // spectrum
    var started = host.isStarted(), cyl = spec.cylinders || 4;
    if (started || dirty || lastKey.spec !== 'idle') {
      lastKey.spec = started ? 'live' : 'idle';
      Gauges.spectrum($('spectrum'), { analyser: started ? host.getAnalyser() : null, sampleRate: host.getSampleRate(),
        fireHz: live ? t.rpm / 60 * (spec.rotary ? spec.rotary.rotors : cyl / 2) : 0, idleText: tr('spectrum.idle'), fireLabel: tr('spectrum.fire') });
    }
    // animated engine view (page-side only; static on prefers-reduced-motion; paused when document.hidden)
    if (engineView) {
      engineView.step(dt, t, REDUCED, host.audioLead(t.audio_t));   // lead read this frame: the view draws the angle heard now
      var vm = engineView.meta(t, REDUCED);
      var vmEl = $('view-meta');
      if (vmEl) {
        txt('view-meta', vm.text);
        vmEl.classList.toggle('slow', vm.mode === 'slow');
      }
      var vKey = vm.mode + '|' + vm.factor + '|' + (live ? '1' : '0') + '|' + I18N.lang();
      if (dirty || (live && !REDUCED) || vKey !== lastKey.view) {
        lastKey.view = vKey;
        engineView.draw($('engine-view'), t, { reduced: REDUCED });
      }
    }
    dirty = false;
  }

  // ---------- start / stop ----------
  var startState = 'off';
  function setStartButton(state) {
    var b = $('start'); startState = state;
    b.disabled = state === 'busy';
    b.setAttribute('aria-pressed', state === 'on' ? 'true' : 'false');
    b.textContent = tr(state === 'on' ? 'start.on' : state === 'busy' ? 'start.busy' : 'start.off');
  }
  function onStart() {
    if (running) {
      running = false; sendControls({ engineOn: false }); setStartButton('off'); return;
    }
    setStatus('');
    setStartButton('busy');
    controls.engineOn = true; host.setControls({ engineOn: true });
    var p;
    try { p = host.start(); } catch (e) { p = Promise.reject(e); }
    p.then(function () { running = true; setStartButton('on'); }, function (e) {
      controls.engineOn = false; host.setControls({ engineOn: false });
      setStartButton('off'); setStatusKey('status.audioFail', e && e.message ? e.message : e);
    });
  }

  // ---------- boot ----------
  // Language change: every string is re-rendered from state; nothing here touches the audio host or the kernel config.
  function syncLangButtons() {
    ['en', 'fr'].forEach(function (l) { $('lang-' + l).setAttribute('aria-pressed', I18N.lang() === l ? 'true' : 'false'); });
  }
  function onLanguage() {
    syncLangButtons();
    renderStatus(); renderAudioPath(); renderFlag(); setStartButton(startState); renderCount();
    renderPickerButton(); refreshPicker();
    renderSheet(); renderVehicleSheet(); syncLaunch(); renderDriveReason();
    relabelFields(); segLabels.forEach(function (x) { x.el.textContent = optText(x.o); });
    relabelCells(); showHold();
    txtCache = {}; dirty = true; lastKey.spec = null; lastKey.view = null;
  }
  // ---------- responsive DOM order (Tab order matches visual order on both wide and narrow screens) ----------
  // exact complement of the CSS (min-width: 1080px), so a fractional width such as 1079.5 px is narrow
  var NARROW_MQ = window.matchMedia ? window.matchMedia('not all and (min-width: 1080px)') : null;
  var layoutNarrow = null;
  function syncResponsiveOrder(narrow) {
    var isNarrow = typeof narrow === 'boolean' ? narrow : !!(NARROW_MQ && NARROW_MQ.matches);
    if (isNarrow === layoutNarrow) return;
    if (layoutNarrow === null && !isNarrow) { layoutNarrow = false; return; }
    layoutNarrow = isNarrow;
    var main = $('main'), colEngine = $('col-engine'), colBench = $('bench');
    var times = $('times-panel'), readouts = $('readouts'), engineName = $('engine-name');
    if (!main || !colEngine || !colBench || !main.insertBefore) return;
    var active = document.activeElement;
    if (isNarrow) {
      main.insertBefore(colBench, colEngine);
      if (times && readouts && readouts.parentNode === colBench) colBench.insertBefore(times, readouts);
    } else {
      main.insertBefore(colEngine, colBench);
      if (times && engineName && engineName.parentNode === colEngine) colEngine.insertBefore(times, engineName);
    }
    if (active && active !== document.body && document.activeElement !== active && typeof active.focus === 'function') {
      try { active.focus({ preventScroll: true }); } catch (e) { active.focus(); }
    }
    dirty = true; lastKey.spec = null; lastKey.view = null;
  }

  function init() {
    syncResponsiveOrder();
    if (NARROW_MQ) {
      if (NARROW_MQ.addEventListener) NARROW_MQ.addEventListener('change', function (e) { syncResponsiveOrder(!!e.matches); });
      else if (NARROW_MQ.addListener) NARROW_MQ.addListener(function (e) { syncResponsiveOrder(!!e.matches); });
    }
    I18N.apply(); syncLangButtons(); renderAudioPath(); setStartButton(startState);
    ['en', 'fr'].forEach(function (l) { $('lang-' + l).addEventListener('click', function () { I18N.setLang(l); }); });
    I18N.onChange(onLanguage);
    cells = {}; buildCells();
    buildTuneUI();
    buildBenchUI();
    buildPedal();
    buildDrive();

    buildPicker();
    renderCount();

    $('reset').addEventListener('click', function () {
      tune = defaultTune(); initInd(); lastCtl = null; syncFields(); updateHoldRange(); rebuild();
    });
    $('start').addEventListener('click', onStart);
    $('volume').addEventListener('input', function (e) { host.setVolume(parseFloat(e.target.value) / 100); });
    host.setVolume(parseFloat($('volume').value) / 100);
    sendControls({ volume: 1, dynamics: controls.dynamics });

    var lastId = store('banc-moteur:last');
    var first = CATALOG.filter(function (s) { return s.id === lastId; })[0] || CATALOG.filter(function (s) { return /stinger/i.test(s.label || ''); })[0] || CATALOG[0];
    selectEngine(first);
    if (REDUCED_MQ && REDUCED_MQ.addEventListener) {
      REDUCED_MQ.addEventListener('change', function (e) { REDUCED = !!e.matches; dirty = true; lastKey.view = null; });
    }
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { dirty = true; lastKey.spec = null; lastKey.view = null; }); ['tach', 'mapgauge', 'spectrum', 'engine-view'].forEach(function (id) { if ($(id)) ro.observe($(id)); }); }
    else window.addEventListener('resize', function () { dirty = true; lastKey.view = null; });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { dirty = true; lastKey.view = null; });
    scheduleFrame();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
