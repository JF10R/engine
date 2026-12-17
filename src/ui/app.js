// Page logic: engine picker, spec sheet, bench (gauges, readouts, controls), tuning panel.
// Classic script. Needs: ENGINE_LAYOUTS, ENGINE_CATALOG (optional), SAMPLE_ENGINES, esLoad, createEngineHost, Gauges.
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
  function fmt(n, d) { return (typeof n === 'number' && isFinite(n)) ? n.toFixed(d || 0).replace('.', ',') : '—'; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function nz(v, d) { return (v === null || v === undefined) ? d : v; }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  var REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- data ----------
  var LAYOUTS = (typeof ENGINE_LAYOUTS !== 'undefined') ? ENGINE_LAYOUTS : {};
  var usingSamples = !(typeof ENGINE_CATALOG !== 'undefined' && ENGINE_CATALOG && ENGINE_CATALOG.length);
  var CATALOG = usingSamples ? SAMPLE_ENGINES : ENGINE_CATALOG;
  var ES = esLoad();
  var FEAT = ES.features || {};

  var INDUCTION_TYPES = [
    { v: 'atmo', t: 'Atmosphérique' }, { v: 'turbo', t: 'Turbo' }, { v: 'biturbo', t: 'Biturbo' },
    { v: 'roots', t: 'Compresseur Roots' }, { v: 'twinscrew', t: 'Compresseur à vis' }, { v: 'centrifugal', t: 'Compresseur centrifuge' }
  ];
  var KIND_NAME = { roots: 'Roots', twinscrew: 'à vis', centrifugal: 'centrifuge' };
  var HEADERS = [{ v: 'log', t: 'Collecteur commun (log)' }, { v: 'equal', t: 'Longueurs égales' }, { v: 'unequal', t: 'Longueurs inégales' }, { v: 'tri-y', t: 'Tri-Y' }];
  var CROSSOVERS = [{ v: 'none', t: 'Aucun' }, { v: 'h', t: 'Croisement en H' }, { v: 'x', t: 'Croisement en X' }];
  var EXLAYOUTS = [{ v: 'single', t: 'Ligne simple' }, { v: 'dual', t: 'Double ligne' }];
  var INTAKES = [{ v: 'stock', t: 'Origine' }, { v: 'open', t: 'Filtre ouvert' }, { v: 'itb', t: 'Papillons individuels' }];
  var BOVS = [{ v: 'recirc', t: 'Recirculation' }, { v: 'atmo', t: 'À l\u2019atmosphère' }, { v: 'none', t: 'Aucune' }];
  var VARIANTS = [{ v: 'stock', t: 'Origine' }, { v: 'sport', t: 'Sport' }, { v: 'straight', t: 'Straight pipe' }, { v: 'open', t: 'Collecteurs ouverts' }];

  // ---------- state ----------
  var spec = null, cfg = null, cal = { refGain: 1, refLevel: 1 };
  var tune = null, ind = null;
  var curVariant = 'stock', prevVariant = 'straight';
  var lastCtl = null;
  var fields = [];
  var controls = { pedal: 0, engineOn: false, loadMode: 'neutral', holdRpm: 3000, gear: 2, mic: 'rear', room: 'open', dynamics: 0.5, volume: 1,
    brake: 0, shiftMode: 'auto', gearReq: 1, tcs: true, runReset: 0 };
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
    ind = { type: 'atmo', boost: 80, size: 0.5, bov: 'recirc', touched: false };
    if (!s) return;
    if (s.type === 'turbo') { ind.type = s.count === 2 ? 'biturbo' : 'turbo'; ind.boost = nz(s.boost_kPa, 80); ind.size = nz(s.size, 0.5); ind.bov = s.bov || 'recirc'; }
    else { ind.type = s.kind || 'roots'; ind.boost = nz(s.boost_kPa, 60); }
  }
  function buildInduction() {
    if (ind.type === 'atmo') return [];
    if (ind.type === 'turbo' || ind.type === 'biturbo') return [{ type: 'turbo', count: ind.type === 'biturbo' ? 2 : 1, boost_kPa: ind.boost, size: ind.size, bov: ind.bov }];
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
  function setStatus(msg) { $('status').textContent = msg || ''; }
  function clearErrors() { for (var i = 0; i < fields.length; i++) fields[i].err.textContent = ''; setStatus(''); }
  function showError(d, msg) { if (d) d.err.textContent = msg; else setStatus(msg); }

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
    $('stub-flag').textContent = c.stub ? 'Noyau provisoire : son factice, pas le modèle physique' : 'Modèle physique en cours de réglage : non validé';
    clearErrors();
    host.setConfig(c);
    if (loadSeg) syncDrive();
    dirty = true;
    return true;
  }

  // ---------- audio host ----------
  var host = createEngineHost({
    onTelemetry: function (t) { tel = t; },
    onPath: function (p) { $('audio-path-val').textContent = p || '— inactif'; },
    onError: function (m) { setStatus('Audio : ' + m); }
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
  function sheetRow(dl, label, text, keys, list) {
    var dd = el('dd', { text: text });
    if (keys && estimated(keys, list)) dd.appendChild(el('span', { class: 'est', text: 'non vérifié', title: 'Valeur non confirmée par la source citée' }));
    dl.appendChild(el('dt', { text: label }));
    dl.appendChild(dd);
    return dd;
  }
  function describeInduction() {
    var l = spec.induction || [];
    if (!l.length) return 'Atmosphérique';
    return l.map(function (s) {
      var ARR = { single: 'Turbo', 'twin-scroll': 'Turbo à double entrée (simulé comme un turbo simple)', parallel: 'Biturbo parallèle', sequential: 'Biturbo séquentiel (simulé en parallèle)' };
      var p = s.type === 'turbo' ? (ARR[s.arrangement] || (s.count === 2 ? 'Biturbo' : 'Turbo')) : 'Compresseur ' + (KIND_NAME[s.kind] || s.kind || '');
      return p + (s.boost_kPa ? ', ' + fmt(s.boost_kPa) + ' kPa' : '');
    }).join(' + ');
  }
  function renderSheet() {
    var L = LAYOUTS[spec.layoutKey], r = spec.rated || {};
    $('engine-name').textContent = spec.label || (spec.make + ' ' + spec.model);
    var dl = $('sheet'); dl.textContent = '';
    sheetRow(dl, 'Architecture', L ? L.label : String(spec.layoutKey), ['layoutKey', 'layout']);
    sheetRow(dl, 'Cylindrée', nz(spec.displacement_cc, null) === null ? '—' : fmt(spec.displacement_cc / 1000, 1) + ' L (' + fmt(spec.displacement_cc) + ' cm³)', ['displacement_cc', 'displacement']);
    sheetRow(dl, 'Alésage × course', fmt(spec.bore, 1) + ' × ' + fmt(spec.stroke, 1) + ' mm', ['bore', 'stroke']);
    sheetRow(dl, 'Compression', fmt(spec.compression, 1) + ' : 1', ['compression']);
    var ddInd = sheetRow(dl, 'Admission', describeInduction(), ['induction', 'boost_kPa']);
    if (!FEAT.induction && spec.induction && spec.induction.length) ddInd.appendChild(el('span', { class: 'est', text: 'pas encore simulée', title: 'Ce noyau ne simule pas encore la suralimentation.' }));
    var ex = spec.exhaust;
    if (ex) sheetRow(dl, 'Échappement', (ex.layout === 'dual' ? 'Double ligne' : 'Ligne simple') + ' · ' +
      ((HEADERS.filter(function (h) { return h.v === ex.headers; })[0] || { t: ex.headers || '—' }).t.toLowerCase()) +
      (ex.crossover && ex.crossover !== 'none' ? ' · croisement en ' + ex.crossover.toUpperCase() : ''), ['exhaust']);
    sheetRow(dl, 'Allumage', spec.firingOrder || (L && L.order) || '—', ['firingOrder']);
    sheetRow(dl, 'Distribution', nz(spec.valvesPerCyl, '—') + ' soupapes par cylindre' + (spec.vvt ? ' · calage variable' : ''), ['valvesPerCyl', 'vvt']);
    sheetRow(dl, 'Carburant', (spec.fuel === 'diesel' ? 'Diesel' : 'Essence') + (spec.injection ? ' · injection ' + ({ port: 'indirecte', direct: 'directe', dual: 'mixte' }[spec.injection] || spec.injection) : ''), ['fuel', 'injection']);
    sheetRow(dl, 'Puissance', fmt(r.power_kW) + ' kW (' + fmt(r.power_kW * 1.35962) + ' ch) à ' + fmt(r.power_rpm) + ' tr/min', ['rated.power_kW', 'rated.power_rpm', 'power_kW', 'power_rpm']);
    sheetRow(dl, 'Couple', fmt(r.torque_Nm) + ' N·m à ' + fmt(r.torque_rpm) + ' tr/min', ['rated.torque_Nm', 'rated.torque_rpm', 'torque_Nm', 'torque_rpm']);
    sheetRow(dl, 'Rupteur', fmt(spec.redline) + ' tr/min', ['redline']);
    sheetRow(dl, 'Ralenti', fmt(spec.idle) + ' tr/min', ['idle']);
    var ul = $('sources'); ul.textContent = '';
    (spec.sources || []).forEach(function (u) {
      var a = el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: u.replace(/^https?:\/\//, '') });
      ul.appendChild(el('li', null, [a]));
    });
    $('sources-title').hidden = !(spec.sources && spec.sources.length);
  }

  // ---------- vehicle ----------
  var GENERIC_VEHICLE = { mass_kg: 1500, drive: 'fwd', gearbox: { type: 'manual', ratios: [3.6, 2.1, 1.4, 1.05, 0.85, 0.7], final: 3.7 }, grip: 'street' };
  var DRIVES = [{ v: 'fwd', t: 'Traction' }, { v: 'rwd', t: 'Propulsion' }, { v: 'awd', t: 'Intégrale' }];
  var BOXES = [{ v: 'manual', t: 'Manuelle' }, { v: 'auto', t: 'Automatique' }, { v: 'dct', t: 'Double embrayage' }];
  var GRIPS = [{ v: 'street', t: 'Route' }, { v: 'sport', t: 'Sport' }, { v: 'track', t: 'Piste' }];
  function nameOf(list, v) { var r = list.filter(function (o) { return o.v === v; })[0]; return r ? r.t : String(v); }
  function baseVehicle() { return spec.vehicle || GENERIC_VEHICLE; }
  // Launch control: offered only when the car has one (spec.vehicle.launchControl), off after every engine change.
  function launchSpec() { return (spec && spec.vehicle && spec.vehicle.launchControl) || null; }
  function syncLaunch() {
    var lc = launchSpec(), on = !!lc && $('launch').checked;
    $('launch-row').hidden = !lc;
    $('flag-launch').hidden = !lc;
    $('launch-label').textContent = lc && lc.rpm ? 'Launch control, ' + fmt(lc.rpm) + '\u202ftr/min' : 'Launch control';
    $('start-note').textContent = on
      ? 'Départ : garder frein et gaz enfoncés, le moteur tient ' + (lc.rpm ? fmt(lc.rpm) + '\u202ftr/min' : 'son régime de départ') + ', puis relâcher le frein.'
      : 'Départ : garder frein et gaz enfoncés, puis relâcher le frein.' + (lc ? ' Cocher Launch control pour tenir le régime de départ.' : '');
  }
  function resetLaunch() { $('launch').checked = false; sendControls({ launch: false }); syncLaunch(); }
  function renderVehicle() {
    var v = spec.vehicle, dl = $('vsheet'), ul = $('vsources'), note = $('vehicle-note');
    dl.textContent = ''; ul.textContent = '';
    resetLaunch();
    note.hidden = false;
    if (!v) {
      note.textContent = 'Véhicule type : berline de 1500 kg, traction, boîte manuelle à 6 rapports (aucun véhicule au catalogue pour ce moteur).';
      return;
    }
    note.hidden = true;
    var e = v.estimated || [], g = v.gearbox || {};
    sheetRow(dl, 'Masse', fmt(v.mass_kg) + ' kg à vide', ['mass_kg'], e);
    sheetRow(dl, 'Transmission', nameOf(DRIVES, v.drive), ['drive'], e);
    sheetRow(dl, 'Boîte', nameOf(BOXES, g.type) + ' · ' + (g.ratios ? g.ratios.length : '—') + ' rapports', ['gearbox.type', 'gearbox.ratios', 'gearbox'], e);
    sheetRow(dl, 'Rapport final', fmt(g.final, 3), ['gearbox.final', 'gearbox'], e);
    sheetRow(dl, 'Pneus', v.tire || '—', ['tire'], e);
    sheetRow(dl, 'Cx · surface', 'Cx ' + fmt(v.cd, 2) + ' · ' + fmt(v.frontalArea_m2, 2) + ' m²', ['cd', 'frontalArea_m2'], e);
    sheetRow(dl, 'Bridée à', v.limiter_kmh ? fmt(v.limiter_kmh) + ' km/h' : 'aucune bride', ['limiter_kmh'], e);
    (v.sources || []).forEach(function (u) {
      ul.appendChild(el('li', null, [el('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: u.replace(/^https?:\/\//, '') })]));
    });
    var r = v.rated || {}, ve = v.estimated || [];
    function rt(id, val, unit, key, dec) {
      var td = $(id); td.textContent = val ? fmt(val, dec) + '\u202f' + unit : '—';
      if (val && estimated([key], ve)) td.appendChild(el('span', { class: 'est', text: 'non vérifié', title: 'Valeur non confirmée par la source citée' }));
    }
    rt('rt-t100', r.zeroTo100_s, 's', 'rated.zeroTo100_s', 1);
    rt('rt-vmax', r.topSpeed_kmh, 'km/h', 'rated.topSpeed_kmh', 0);
  }
  function driveAvailable() { return !!(cfg && cfg.vehicle && FEAT.drive); }
  function syncDrive() {
    var ok = driveAvailable(), inp = $('loadmode-drive');
    if (inp) inp.disabled = !ok;
    var why = $('drive-reason');
    why.hidden = ok;
    why.textContent = ok ? '' : (FEAT.drive ? 'Conduite indisponible : ce noyau ne fournit pas de véhicule.' : 'Pas encore simulée par ce noyau : la conduite n\u2019est pas disponible.');
    if (!ok && controls.loadMode === 'drive') { sendControls({ loadMode: 'neutral' }); loadSeg.set('neutral'); }
    syncBenchVisibility();
  }

  // ---------- engine selection ----------
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function findEngines(q) {
    var n = norm(q).trim();
    if (!n) return [];
    var exact = CATALOG.filter(function (s) { return norm(s.label || s.id) === n; });
    if (exact.length) return exact;
    var toks = n.split(/\s+/);
    return CATALOG.filter(function (s) {
      var L = LAYOUTS[s.layoutKey];   // layout label: "boxer", "en ligne", "vr6"
      var h = norm((s.label || s.id) + ' ' + (s.make || '') + ' ' + (s.model || '') + ' ' + (s.code || '') + ' ' + (L ? L.label : ''));
      var hc = h.replace(/[^a-z0-9]/g, '');   // "c63" finds "C 63", "gtr" finds "GT-R"
      return toks.every(function (t) { return h.indexOf(t) >= 0 || hc.indexOf(t.replace(/[^a-z0-9]/g, '')) >= 0; });
    });
  }
  function selectEngine(s) {
    spec = s;
    if (typeof VEHICLE_CATALOG !== 'undefined' && VEHICLE_CATALOG && VEHICLE_CATALOG[s.id]) spec.vehicle = VEHICLE_CATALOG[s.id]; else delete spec.vehicle;
    tune = defaultTune();
    initInd();
    $('engine-pick-name').textContent = s.label || s.id;
    $('engine-pick-facts').textContent = factsOf(s, false);
    try { cal = ES.calibrate(spec, LAYOUTS); } catch (e) { cal = { refGain: 1, refLevel: 1 }; setStatus('Calibration : ' + (e && e.message || e)); }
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
    var asp = l.length ? l.map(function (i) { return i.type === 'turbo' ? (i.count === 2 ? 'biturbo' : 'turbo') : 'compresseur'; }).join(' + ') : 'atmo';
    var f = [L ? L.label : (s.cylinders ? s.cylinders + ' cylindres' : null), s.displacement_cc ? fmt(s.displacement_cc / 1000, 1) + ' L' : null, asp];
    if (withPower && r.power_kW) f.push(fmt(r.power_kW * 1.35962) + ' ch');
    return f.filter(Boolean).join(' · ');
  }
  var openPicker = function () {};
  function buildPicker() {
    var root = $('engine-picker'), btn = $('engine-pick'), panel = $('engine-panel'), input = $('engine-input'), list = $('engine-list'), hint = $('engine-hint');
    // Rows are built once; filtering only hides them, so 100 entries stay cheap.
    var opts = CATALOG.map(function (s, i) {
      var cur = el('span', { class: 'est cur', text: 'actuel' });
      var li = el('li', { id: 'engine-opt-' + i, role: 'option', 'aria-selected': 'false' },
        [el('span', { class: 'opt-name', text: s.label || s.id }, [cur]), el('span', { class: 'opt-facts', text: factsOf(s, true) })]);
      li.addEventListener('click', function () { choose(s); });
      list.appendChild(li);
      return { li: li, s: s, cur: cur };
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
      hint.textContent = !typed ? '' : shown.length ? shown.length + (shown.length > 1 ? ' résultats' : ' résultat') : 'Aucun moteur ne correspond à « ' + q.trim() + ' ».';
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
    var lab = el('label', { class: 'lbl', for: d.id, text: d.label });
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
    if (d.hint) row.appendChild(el('p', { class: 'hint', id: d.id + '-hint', text: d.hint }));
    row.appendChild(err);
    parent.appendChild(row);
    d.row = row; d.input = input; d.out = out; d.err = err;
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
    if (d.out) d.out.textContent = fmt(parseFloat(d.input.value), d.digits || 0) + (d.unit ? '\u202f' + d.unit : '');
  }
  function syncVisibility() {
    for (var i = 0; i < fields.length; i++) if (fields[i].visible) fields[i].row.hidden = !fields[i].visible();
  }
  function syncFields() {
    if (!spec) return;
    for (var i = 0; i < fields.length; i++) {
      var d = fields[i];
      if (typeof d.options === 'function') {
        var opts = d.options();
        d.input.textContent = '';
        opts.forEach(function (o) { d.input.appendChild(el('option', { value: o.v, text: o.t })); });
      }
      if (d.range) { var r = d.range(); d.input.setAttribute('min', r[0]); d.input.setAttribute('max', r[1]); }   // bounds before value: the browser clamps to them
      var v = d.read();
      if (d.kind === 'check') d.input.checked = !!v; else d.input.value = v;
      showOut(d);
      d.err.textContent = '';
    }
    syncVisibility();
  }
  function group(parent, title, open) {
    var det = el('details', open ? { open: '' } : null);
    det.appendChild(el('summary', { text: title }));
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
    b = group(root, 'Architecture', true);
    sel(b, 'tune-layout', 'Architecture (ordre d\u2019allumage)', function () {
      return Object.keys(LAYOUTS).filter(function (k) { return LAYOUTS[k].cylinders === spec.cylinders; }).map(function (k) { return { v: k, t: LAYOUTS[k].label }; });
    }, function () { return nz(tune.layoutKey, spec.layoutKey); }, function (v) { tune.layoutKey = v === spec.layoutKey ? null : v; });
    sel(b, 'tune-headers', 'Collecteurs', HEADERS, function () { return nz(tune.exhaust.headers, nz(spec.exhaust && spec.exhaust.headers, 'log')); }, function (v) { tune.exhaust.headers = v; });
    sel(b, 'tune-crossover', 'Croisement', CROSSOVERS, function () { return nz(tune.exhaust.crossover, nz(spec.exhaust && spec.exhaust.crossover, 'none')); }, function (v) { tune.exhaust.crossover = v; });
    sel(b, 'tune-exlayout', 'Ligne d\u2019échappement', EXLAYOUTS, function () { return nz(tune.exhaust.layout, nz(spec.exhaust && spec.exhaust.layout, 'single')); }, function (v) { tune.exhaust.layout = v; });
    rng(b, 'tune-diameter', 'Diamètre d\u2019échappement', 0.7, 1.5, 0.01, '×', 2, function () { return tune.exhaust.diameterScale; }, function (v) { tune.exhaust.diameterScale = v; });
    // Admission
    b = group(root, 'Admission', false);
    sel(b, 'tune-intake', 'Admission', INTAKES, function () { return tune.intake; }, function (v) { tune.intake = v; });
    // Suralimentation
    b = group(root, 'Suralimentation', false);
    if (!FEAT.induction) {
      b.appendChild(el('p', { class: 'note warn', id: 'ind-note', text: 'Pas encore simulée par ce noyau : ces réglages ne changent ni le couple ni le son.' }));
      b.classList.add('subdued');
    }
    function touchInd() { ind.touched = true; tune.induction = buildInduction(); }
    sel(b, 'tune-ind-type', 'Type', INDUCTION_TYPES, function () { return ind.type; }, function (v) {
      ind.type = v; if (v !== 'atmo' && ind.boost <= 0) ind.boost = 80; touchInd();
    }, { sideEffect: function () { $('tune-ind-boost').value = ind.boost; showOut(fields.filter(function (f) { return f.id === 'tune-ind-boost'; })[0]); } });
    rng(b, 'tune-ind-boost', 'Pression de suralimentation', 0, 250, 5, 'kPa', 0, function () { return ind.boost; }, function (v) { ind.boost = v; touchInd(); },
      { visible: function () { return ind.type !== 'atmo'; } });
    rng(b, 'tune-ind-size', 'Taille du turbo', 0, 1, 0.05, '', 2, function () { return ind.size; }, function (v) { ind.size = v; touchInd(); },
      { visible: function () { return ind.type === 'turbo' || ind.type === 'biturbo'; } });
    sel(b, 'tune-ind-bov', 'Soupape de décharge', BOVS, function () { return ind.bov; }, function (v) { ind.bov = v; touchInd(); },
      { visible: function () { return ind.type === 'turbo' || ind.type === 'biturbo'; } });
    // Distribution
    b = group(root, 'Distribution', false);
    rng(b, 'tune-cam-duration', 'Durée de came', -20, 60, 1, '°', 0, function () { return tune.cam.duration; }, function (v) { tune.cam.duration = v; });
    rng(b, 'tune-cam-overlap', 'Croisement des soupapes', -20, 40, 1, '°', 0, function () { return tune.cam.overlap; }, function (v) { tune.cam.overlap = v; });
    // Moteur
    b = group(root, 'Moteur', false);
    rng(b, 'tune-bore', 'Alésage', 50, 120, 0.5, 'mm', 1, function () { return nz(tune.bore, spec.bore); }, function (v) { tune.bore = v; });
    rng(b, 'tune-stroke', 'Course', 40, 120, 0.5, 'mm', 1, function () { return nz(tune.stroke, spec.stroke); }, function (v) { tune.stroke = v; });
    rng(b, 'tune-compression', 'Taux de compression', 6, 22, 0.1, ': 1', 1, function () { return nz(tune.compression, spec.compression); }, function (v) { tune.compression = v; });
    // Maxima follow the loaded car (H2 at 14 000, race idles of 2500+), so the slider never clamps the car's own value.
    rng(b, 'tune-redline', 'Régime maximal', 3000, 12000, 100, 'tr/min', 0, function () { return nz(tune.redline, spec.redline); }, function (v) { tune.redline = v; },
      { sideEffect: function () { updateHoldRange(); }, range: function () { return [3000, Math.max(12000, Math.min(20000, Math.ceil((nz(spec.redline, 0) + 1000) / 500) * 500))]; } });
    rng(b, 'tune-idle', 'Ralenti', 500, 1500, 10, 'tr/min', 0, function () { return nz(tune.idle, spec.idle); }, function (v) { tune.idle = v; },
      { sideEffect: function () { updateHoldRange(); }, range: function () { return [500, Math.max(1500, Math.min(6000, Math.ceil(nz(spec.idle, 0) * 1.3 / 100) * 100))]; } });
    // Allumage
    b = group(root, 'Allumage', false);
    rng(b, 'tune-advance', 'Avance à l\u2019allumage', -10, 10, 0.5, '°', 1, function () { return tune.ignition.advance; }, function (v) { tune.ignition.advance = v; });
    addField(b, { id: 'tune-pops', kind: 'check', label: 'Pétarades en décélération', read: function () { return tune.ignition.pops; }, write: function (v) { tune.ignition.pops = v; } });
    // Véhicule
    b = group(root, 'Véhicule', false);
    var TV = function () { return tune.vehicle; };
    rng(b, 'tune-mass', 'Masse à vide', 300, 3500, 10, 'kg', 0, function () { return nz(TV().mass_kg, baseVehicle().mass_kg); }, function (v) { TV().mass_kg = v; });
    rng(b, 'tune-final', 'Rapport final', 1.5, 7, 0.01, '', 2, function () { return nz(TV().final, (baseVehicle().gearbox || {}).final || 3.7); }, function (v) { TV().final = v; });
    sel(b, 'tune-gearbox', 'Boîte', BOXES, function () { return nz(TV().gearboxType, (baseVehicle().gearbox || {}).type || 'manual'); }, function (v) { TV().gearboxType = v; });
    sel(b, 'tune-grip', 'Adhérence', GRIPS, function () { return nz(TV().grip, baseVehicle().grip || 'street'); }, function (v) { TV().grip = v; });
    sel(b, 'tune-drive', 'Transmission', DRIVES, function () { return nz(TV().drive, baseVehicle().drive || 'fwd'); }, function (v) { TV().drive = v; });
    addField(b, { id: 'tune-nolimiter', kind: 'check', label: 'Retirer la bride de vitesse', read: function () { return TV().limiter === false; }, write: function (v) { TV().limiter = !v; } });
    // Son
    b = group(root, 'Son', false);
    rng(b, 'tune-dynamics', 'Écarts de niveau', 0, 0.7, 0.01, '', 2, function () { return controls.dynamics; },
      function (v) { sendControls({ dynamics: v }); }, { noRebuild: true,
        hint: '0 : réels (origine très faible) · 0,7 : resserrés. À 0, une ligne d\u2019origine joue 20 à 35 dB sous un straight pipe, comme en vrai.' });
  }

  // ---------- segmented controls ----------
  function makeSeg(container, name, options, value, onChange, cls) {
    container.className = 'seg' + (cls ? ' ' + cls : '');
    container.setAttribute('role', 'radiogroup');
    options.forEach(function (o) {
      var id = name + '-' + o.v;
      var inp = el('input', { type: 'radio', name: name, id: id, value: o.v });
      if (o.v === value) inp.checked = true;
      inp.addEventListener('change', function () { if (inp.checked) onChange(o.v); });
      container.appendChild(el('label', { for: id }, [inp, el('span', { text: o.t })]));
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

  function updateHoldRange() {
    if (!spec) return;
    var h = $('hold-rpm'), lo = effIdle(), hi = effRedline();
    h.min = lo; h.max = hi;
    controls.holdRpm = clamp(controls.holdRpm, lo, hi);
    h.value = controls.holdRpm;
    $('hold-rpm-out').textContent = fmt(controls.holdRpm) + '\u202ftr/min';
    sendControls({ holdRpm: controls.holdRpm });
    dirty = true;
  }

  function buildBenchUI() {
    variantSeg = makeSeg($('seg-variant'), 'variant', VARIANTS, curVariant, function (v) { setVariant(v); });
    loadSeg = makeSeg($('seg-load'), 'loadmode', [{ v: 'neutral', t: 'Point mort' }, { v: 'hold', t: 'Régime tenu' }, { v: 'gear', t: 'En charge' }, { v: 'drive', t: 'Conduite' }], controls.loadMode, function (v) {
      sendControls({ loadMode: v }); syncBenchVisibility();
    });
    gearSeg = makeSeg($('seg-gear'), 'gear', [{ v: '2', t: '2e' }, { v: '3', t: '3e' }, { v: '4', t: '4e' }], String(controls.gear), function (v) { sendControls({ gear: parseInt(v, 10) }); });
    makeSeg($('seg-mic'), 'mic', [{ v: 'rear', t: 'Arrière' }, { v: 'front', t: 'Avant' }, { v: 'cabin', t: 'Habitacle' }, { v: 'chase', t: 'Poursuite' }], controls.mic, function (v) { sendControls({ mic: v }); }, 'intake');
    makeSeg($('seg-room'), 'room', [{ v: 'open', t: 'Dehors' }, { v: 'garage', t: 'Garage' }, { v: 'tunnel', t: 'Tunnel' }], controls.room, function (v) { sendControls({ room: v }); }, 'intake');
    $('hold-rpm').addEventListener('input', function (e) {
      var v = parseFloat(e.target.value);
      controls.holdRpm = v; $('hold-rpm-out').textContent = fmt(v) + '\u202ftr/min'; sendControls({ holdRpm: v });
    });
    $('pedal-hold').addEventListener('input', function (e) { $('pedal-hold-out').textContent = fmt(parseFloat(e.target.value)) + '\u202f%'; });
    syncBenchVisibility();
  }
  var brakePtr = false, brakeKey = false, brk = 0, brkSent = 0;
  function gearShift(d) {
    var n = (tel && tel.gearCount) || (cfg && cfg.vehicle ? cfg.vehicle.ratios.length : 6);
    sendControls({ gearReq: clamp(controls.gearReq + d, 0, n) });
  }
  function doRunReset() {
    sendControls({ runReset: controls.runReset + 1 });
    if (controls.shiftMode === 'manual') sendControls({ gearReq: 1 });
  }
  function buildDrive() {
    makeSeg($('seg-shift'), 'shiftmode', [{ v: 'auto', t: 'Auto' }, { v: 'manual', t: 'Manuel' }], controls.shiftMode, function (v) {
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
    var drive = controls.loadMode === 'drive', pedal = $('pedal'), wasDriving = $('bench').classList.contains('driving');
    $('manual-row').hidden = controls.shiftMode !== 'manual';
    $('row-hold').hidden = controls.loadMode !== 'hold';
    $('seg-gear-wrap').hidden = controls.loadMode !== 'gear';
    $('drive-panel').hidden = !drive;
    $('drive-console').hidden = !drive;
    $('brake').hidden = !drive;
    $('bench').classList.toggle('driving', drive);
    // Drive mode: the pedal block joins the console (before the lamps); otherwise it goes back above the drive panel.
    if (drive) { if (pedal.parentNode !== $('drive-console')) $('drive-console').insertBefore(pedal, $('drive-flags')); }
    else if (pedal.parentNode !== $('bench')) $('bench').insertBefore(pedal, $('drive-panel'));
    // Entering drive mode: the Charge selector is far down, so bring the console into view (transition only, not on rebuilds).
    if (drive && !wasDriving && $('h-bench').scrollIntoView) $('h-bench').scrollIntoView({ block: 'start' });
  }

  // ---------- pedal ----------
  var gasPtr = false, gasKey = false, ped = 0, lastSent = 0, lastSendAt = 0;
  function releaseGas() { gasPtr = false; gasKey = false; brakePtr = false; brakeKey = false; }
  function buildPedal() {
    var g = $('gas');
    g.addEventListener('pointerdown', function (e) { gasPtr = true; try { g.setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { g.addEventListener(n, function () { gasPtr = false; }); });
    g.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    function textual(t) { return t && (t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && /^(text|search|number|email|url)$/.test(t.type))); }
    document.addEventListener('keydown', function (e) {
      if (textual(e.target)) return;
      // Picker shortcuts: "/" (e.key, so AZERTY layouts work) or Ctrl+K; only these two keys are taken.
      if ((e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K'))) { e.preventDefault(); openPicker(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.code === 'Space') { gasKey = true; e.preventDefault(); }
      else if (e.repeat) return;
      else if (e.key === 'b' || e.key === 'B') { if (prevVariant !== curVariant) setVariant(prevVariant); }
      else if (controls.loadMode === 'drive') {
        var k = e.key.toLowerCase();
        if (k === 'f') brakeKey = true;
        else if (k === 'm' && controls.shiftMode === 'manual') gearShift(1);
        else if (k === 'd' && controls.shiftMode === 'manual') gearShift(-1);
        else if (k === 'r') doRunReset();
      }
    });
    document.addEventListener('keyup', function (e) { if (e.key === 'f' || e.key === 'F') brakeKey = false; if (e.code === 'Space') { gasKey = false; if (!textual(e.target)) e.preventDefault(); } });
    window.addEventListener('blur', releaseGas);
    document.addEventListener('visibilitychange', function () { if (document.hidden) releaseGas(); });
  }
  function pedalStep(dt, now) {
    var held = gasPtr || gasKey;
    var target = Math.max(held ? 1 : 0, parseFloat($('pedal-hold').value) / 100);
    ped = target > ped ? Math.min(target, ped + dt * 6) : Math.max(target, ped - dt * 8);
    if ((Math.abs(ped - lastSent) > 0.004 || (ped === target && ped !== lastSent)) && now - lastSendAt >= 30) {
      lastSent = ped; lastSendAt = now; sendControls({ pedal: ped });
    }
    var bh = brakePtr || brakeKey;
    brk = bh ? Math.min(1, brk + dt * 8) : Math.max(0, brk - dt * 8);
    if (Math.abs(brk - brkSent) > 0.01 || (brk === (bh ? 1 : 0) && brk !== brkSent)) { brkSent = brk; sendControls({ brake: brk }); }
    $('brake').classList.toggle('down', bh); $('brake').setAttribute('aria-pressed', bh ? 'true' : 'false');
    $('gas').classList.toggle('down', held);
    $('gas').setAttribute('aria-pressed', held ? 'true' : 'false');
  }

  // ---------- render loop ----------
  var cells = {}, shown = { rpm: 0, map: 101.3 }, lastKey = {}, t0 = 0;
  var ZERO = { rpm: 0, torque_Nm: 0, power_kW: 0, lambda: 1, egt_K: 293.15, turbo_rpm: [], boost_kPa: 0, map_kPa: 101.3, fuelCut: false, limiter: false, running: false };
  function setCell(id, text, dim) {
    var c = cells[id];
    if (c.last !== text) { c.val.firstChild.nodeValue = text; c.last = text; }
    if (c.dim !== !!dim) { c.root.classList.toggle('dim', !!dim); c.dim = !!dim; }
  }
  function buildCells() {
    var defs = [
      ['rpm', 'Régime', 'tr/min', ''], ['tq', 'Couple', 'N·m', ''], ['kw', 'Puissance', 'kW', ''], ['ch', 'Puissance', 'ch', ''],
      ['lam', 'Lambda λ', '', ''], ['egt', 'Temp. échappement', '°C', 'ex'], ['turbo', 'Régime turbo', 'k tr/min', 'in'], ['boost', 'Surpression', 'kPa', 'in'], ['spl', 'Niveau au micro', 'dB SPL', '', 'Niveau physique au micro, avant la loi de niveau']
    ];
    var host_ = $('readouts');
    defs.forEach(function (d) {
      var val = el('span', { class: 'val' + (d[3] ? ' ' + d[3] : '') });
      val.appendChild(document.createTextNode('—'));
      if (d[2]) val.appendChild(el('small', { text: d[2] }));
      var root = el('div', d[4] ? { class: 'cell', title: d[4] } : { class: 'cell' }, [el('span', { class: 'lbl', text: d[1] }), val]);
      host_.appendChild(root);
      cells[d[0]] = { root: root, val: val, last: null, dim: false };
    });
  }

  var txtCache = {};
  function txt(id, v) { if (txtCache[id] !== v) { txtCache[id] = v; $(id).textContent = v; } }
  // Clock (docs/CONTRAT.md §4, run): 0 or absent = not reached; an older kernel without these fields shows dashes.
  function secs(s) { return s > 0 ? fmt(s, 2) + '\u202fs' : '—'; }
  function trap(s, v) { return s > 0 ? fmt(s, 2) + '\u202fs · ' + (v > 0 ? fmt(v) + '\u202fkm/h' : '—') : '—'; }
  function runState(run) {
    if (typeof run.armed !== 'boolean') return 'Chrono : —';
    var st = run.armed ? 'Chrono prêt : il part quand on enfonce le gaz'
      : run.t_s > 0 ? 'Chrono en cours : ' + fmt(run.t_s, 1) + '\u202fs'
      : 'Chrono en attente : s\u2019arrêter (ou Départ arrêté) pour le réarmer';
    return st + (run.rolling_kmh > 1 ? (run.armed ? ' · dernier départ lancé à ' : ' · départ lancé à ') + fmt(run.rolling_kmh) + '\u202fkm/h' : '') + '.';
  }
  function frame(now) {
    requestAnimationFrame(frame);
    var dt = Math.min(0.1, (now - t0) / 1000); t0 = now;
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
      txt('gear-count', t.gearCount ? 'sur ' + t.gearCount : '');
      $('flag-shift').classList.toggle('on', !!t.shifting);
      $('flag-tcs').classList.toggle('on', !!t.tcsActive);
      $('flag-vlim').classList.toggle('on', !!t.speedLimited);
      $('flag-launch').classList.toggle('on', !!t.launchActive);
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
        zones: [{ from: Math.min(rl, tmax), to: tmax, color: C.redline }], label: 'RÉGIME', unit: 'tr/min × 1000', readout: fmt(shown.rpm) });
      var wide = mmax > 200;
      Gauges.dial($('mapgauge'), { min: 20, max: mmax, major: wide ? 40 : 20, minor: wide ? 20 : 10, value: shown.map,
        zones: [{ from: 101.3, to: mmax, color: C.intake }], label: 'ADMISSION', unit: 'kPa abs.', readout: fmt(shown.map), needle: C.ink });
    }
    // spectrum
    var started = host.isStarted(), cyl = spec.cylinders || 4;
    if (started || dirty || lastKey.spec !== 'idle') {
      lastKey.spec = started ? 'live' : 'idle';
      Gauges.spectrum($('spectrum'), { analyser: started ? host.getAnalyser() : null, sampleRate: host.getSampleRate(),
        fireHz: live ? t.rpm / 60 * cyl / 2 : 0, idleText: 'Spectre : démarrer le moteur pour l\u2019afficher' });
    }
    dirty = false;
  }

  // ---------- start / stop ----------
  function setStartButton(state) {
    var b = $('start');
    b.disabled = state === 'busy';
    b.setAttribute('aria-pressed', state === 'on' ? 'true' : 'false');
    b.textContent = state === 'on' ? 'Couper le moteur' : state === 'busy' ? 'Initialisation…' : 'Démarrer le moteur';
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
      setStartButton('off'); setStatus('Audio impossible : ' + (e && e.message ? e.message : e));
    });
  }

  // ---------- boot ----------
  function init() {
    cells = {}; buildCells();
    buildTuneUI();
    buildBenchUI();
    buildPedal();
    buildDrive();

    buildPicker();
    $('engine-count').textContent = CATALOG.length + (CATALOG.length > 1 ? ' moteurs' : ' moteur') + (usingSamples ? ' (échantillon de secours : catalogue absent)' : ' au catalogue');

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
    if (window.ResizeObserver) { var ro = new ResizeObserver(function () { dirty = true; lastKey.spec = null; }); ['tach', 'mapgauge', 'spectrum'].forEach(function (id) { ro.observe($(id)); }); }
    else window.addEventListener('resize', function () { dirty = true; });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { dirty = true; });
    requestAnimationFrame(function (n) { t0 = n; frame(n); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
