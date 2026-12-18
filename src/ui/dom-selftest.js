// Node smoke test of the page scripts against a tiny fake DOM (not a browser: proves no exceptions on the main paths).
const vm = require('vm'), fs = require('fs');
const reg = {};
class E {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.value = ''; this.checked = false; this.hidden = false; this.className = ''; this.firstChild = null; this.style = {}; this.type = ''; this._cls = new Set();
    this.classList = { toggle: (c, on) => (on ? this._cls.add(c) : this._cls.delete(c)), add: (c) => this._cls.add(c), remove: (c) => this._cls.delete(c), contains: (c) => this._cls.has(c) }; }
  set textContent(v) { this.children = []; this.firstChild = null; this._t = v; } get textContent() { return this._t || ''; }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') reg[v] = this; if (k === 'type') this.type = v; } getAttribute(k) { return this.attrs[k]; } removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { this.children.push(c); if (!this.firstChild) this.firstChild = c; c.parentNode = this; return c; }
  insertBefore(c, ref) {
    if (c.parentNode && c.parentNode.children) { const oi = c.parentNode.children.indexOf(c); if (oi >= 0) c.parentNode.children.splice(oi, 1); }
    const idx = ref ? this.children.indexOf(ref) : -1;
    if (idx >= 0) this.children.splice(idx, 0, c); else this.children.push(c);
    this.firstChild = this.children[0] || null; c.parentNode = this; return c;
  }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  fire(t, ev) { (this.listeners[t] || []).forEach((f) => f(Object.assign({ target: this, preventDefault() {}, pointerId: 1 }, ev))); }
  getBoundingClientRect() { return { width: 320, height: 240 }; } setPointerCapture() {} select() {} focus() { doc.activeElement = this; } blur() { if (doc.activeElement === this) doc.activeElement = null; }
  getContext() {
    if (!this._ctx) {
      const self = this;
      this._draws = 0;
      this._ctx = new Proxy({}, {
        get: (t, k) => {
          if (k in t) return t[k];
          if (k === 'createLinearGradient') return () => ({ addColorStop() {} });
          if (k === 'measureText') return (s) => ({ width: String(s || '').length * 6 });
          if (k === 'clearRect') return () => { self._draws++; };
          return () => {};
        },
        set: (t, k, v) => { t[k] = v; return true; }
      });
    }
    return this._ctx;
  }
  get width() { return this._w || 300; } set width(v) { this._w = v; } get height() { return this._h || 150; } set height(v) { this._h = v; }
  observe() {}
}
const html = fs.readFileSync('index.html', 'utf8');
for (const m of html.matchAll(/id="([^"]+)"/g)) { const e = new E('div'); e.attrs.id = m[1]; reg[m[1]] = e; }
// Elements carrying data-i18n / data-i18n-attr in index.html (English text as shipped), for the i18n checks below.
const statics = [];
for (const m of html.matchAll(/<(\w+)\b([^>]*\bdata-i18n[^>]*)>([^<]*)/g)) {
  const idm = /\bid="([^"]+)"/.exec(m[2]), e = idm ? reg[idm[1]] : new E(m[1]);
  const k1 = /\bdata-i18n="([^"]+)"/.exec(m[2]), k2 = /data-i18n-attr="([^"]+)"/.exec(m[2]);
  if (k1) e.attrs['data-i18n'] = k1[1];
  if (k2) e.attrs['data-i18n-attr'] = k2[1];
  e.enText = m[3]; statics.push(e);
}
reg['pedal-hold'].value = '0'; reg['volume'].value = '60';
// static ids are plain DIVs: mirror the picker markup (text field, closed panel, aria-expanded)
reg['engine-input'].tagName = 'INPUT'; reg['engine-input'].type = 'text'; reg['engine-panel'].hidden = true;
reg['engine-pick'].attrs['aria-expanded'] = 'false'; reg['engine-input'].attrs['aria-expanded'] = 'false';
for (const id of ['engine-pick', 'engine-panel']) reg[id].parentNode = reg['engine-picker']; for (const id of ['engine-input', 'engine-list']) reg[id].parentNode = reg['engine-panel'];
reg['main'].appendChild(reg['col-engine']); reg['main'].appendChild(reg['bench']);
reg['col-engine'].appendChild(reg['times-panel']); reg['col-engine'].appendChild(reg['engine-name']);
reg['bench'].appendChild(reg['readouts']);
const mqs = {};
const rafs = [];
const htmlEl = new E('html'), store = {};
htmlEl.classList.add('i18n-wait');
const doc = { readyState: 'complete', hidden: false, title: '', createElement: (t) => new E(t), createTextNode: (t) => ({ nodeType: 3, nodeValue: t }), getElementById: (id) => reg[id] || null,
  querySelectorAll: (sel) => statics.filter((e) => ('data-i18n' + (sel.indexOf('-attr') > 0 ? '-attr' : '')) in e.attrs),
  addEventListener(t, f) { (this.l = this.l || {})[t] = f; }, documentElement: htmlEl, fonts: { ready: Promise.resolve() } };
const w = { document: doc, console, Promise, setTimeout, clearTimeout, setInterval, clearInterval, Float32Array, Math, JSON, Array, Object, String, Number, isFinite, parseFloat, parseInt, RegExp, Error,
  getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => rafs.push(f), cancelAnimationFrame: () => {}, devicePixelRatio: 1,
  matchMedia: (q) => (mqs[q] = mqs[q] || { matches: false, _l: [], addEventListener(t, f) { if (t === 'change') this._l.push(f); }, fire(m) { this.matches = m; this._l.forEach((f) => f({ matches: m })); } }), navigator: { language: process.env.SELFTEST_LANG || 'fr-FR' }, localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); } }, addEventListener() {}, encodeURIComponent, URL, Blob };
w.window = w; vm.createContext(w);
function load(f) { vm.runInContext(fs.readFileSync(f, 'utf8').replace(/if \(typeof module[^\n]*/, ''), w, { filename: f }); }
['data/layouts.js', 'src/ui/sample-engines.js', 'src/ui/test-vehicles.js', 'src/audio/stub-core.js', 'src/audio/host.js', 'src/ui/i18n.js', 'src/ui/gauges.js', 'src/ui/engine-view.js'].forEach(load);
// Spy on the host: keep the telemetry callback (to inject contract telemetry) and every control sent.
let telCb = null; const sent = [];
const realHost = w.createEngineHost; let configs = 0;
w.createEngineHost = (o) => { telCb = o.onTelemetry; const h = realHost(o), sc = h.setControls, scf = h.setConfig; h.setControls = (p) => { sent.push(p); return sc(p); }; h.setConfig = (c) => { configs++; return scf(c); }; return h; };
// race-like entry (idle 2500, redline 14 000): the tuning sliders must not clamp it
w.SAMPLE_ENGINES.push(Object.assign({}, w.SAMPLE_ENGINES[0], { id: 'test-course', make: 'Test', model: 'Course', code: 'T-14', label: 'Course test · 4 en ligne 2,0 L', labelEn: 'Test Race · 2.0 L inline-4', layoutKey: 'i4', cylinders: 4, displacement_cc: 1998, induction: [], idle: 2500, redline: 14000 }));
const NCAT = w.SAMPLE_ENGINES.length;
load('src/ui/app.js');
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL:', msg); } }
const N = ' ', lastSent = (k) => { for (let i = sent.length - 1; i >= 0; i--) if (k in sent[i]) return sent[i][k]; };
function feed(extra) { telCb(Object.assign({ rpm: 3000, map_kPa: 90, torque_Nm: 300, power_kW: 90, lambda: 1, egt_K: 900, turbo_rpm: [], boost_kPa: 0, running: true }, extra)); }
let clock = 0; const run = (n) => { for (let i = 0; i < n; i++) { const f = rafs.shift(); if (f) f(clock += 16); } };
run(3);
if (process.env.SELFTEST_LANG) { // child run: a first load in another browser language (no saved choice)
  const en = w.I18N.DICT.en, good = w.I18N.lang() === 'en' && reg['start'].textContent === en['start.off'] && htmlEl.attrs.lang === 'en' && !htmlEl.classList.contains('i18n-wait');
  console.log(good ? 'first load en-US: English start button, no i18n-wait' : 'FAIL: first load en-US: lang ' + w.I18N.lang() + ', start ' + JSON.stringify(reg['start'].textContent)); process.exit(good ? 0 : 1);
}
console.log('engine:', reg['engine-name'].textContent, '| sheet rows', reg['sheet'].children.length, '| options', reg['engine-list'].children.length);
// picker: choose through the panel (open, type, Enter), as a user does
function pick(q) { reg['engine-pick'].fire('click'); reg['engine-input'].value = q; reg['engine-input'].fire('input'); reg['engine-input'].fire('keydown', { key: 'Enter' }); }
{
  const P = reg['engine-panel'], I = reg['engine-input'], B = reg['engine-pick'], A = (e, k) => e.attrs[k];
  const vis = () => reg['engine-list'].children.filter((li) => !li.hidden), pressed = () => A(reg['gas'], 'aria-pressed');
  const key = (t, k, code, extra) => doc.l[t](Object.assign({ key: k, code: code, target: doc.activeElement || reg['start'], preventDefault() {} }, extra));
  ok(P.hidden === true && A(B, 'aria-expanded') === 'false', 'picker closed at boot');
  ok(reg['engine-pick-name'].textContent === 'Kia Stinger GT 3.3T · V6 biturbo' && reg['engine-pick-facts'].textContent === 'V6 à 60° · 3,3' + N + 'L · biturbo', 'button label + facts: ' + reg['engine-pick-facts'].textContent);
  ok(reg['engine-list'].children.length === NCAT && A(reg['engine-list'], 'role') === undefined, 'one row per catalogue entry');
  ok(A(reg['engine-opt-1'], 'role') === 'option' && /V8, vilebrequin en croix · 5,0.L · atmo · 466.ch/.test(reg['engine-opt-1'].children[1].textContent), 'row facts: ' + reg['engine-opt-1'].children[1].textContent);
  key('keydown', '/', 'Slash');
  ok(P.hidden === false && doc.activeElement === I && A(B, 'aria-expanded') === 'true' && A(I, 'aria-expanded') === 'true', '"/" opens the panel and focuses the field');
  ok(vis().length === NCAT && A(I, 'aria-activedescendant') === 'engine-opt-0' && A(reg['engine-opt-0'], 'aria-selected') === 'true', 'empty query lists all, current engine active: ' + vis().length + ' ' + A(I, 'aria-activedescendant') + ' ' + A(reg['engine-opt-0'], 'aria-selected'));
  ok(reg['engine-opt-0'].children[0].children[0].hidden === false && reg['engine-opt-1'].children[0].children[0].hidden === true, '"actuel" tag on the current engine only');
  key('keydown', ' ', 'Space'); run(1);
  ok(pressed() === 'false', 'Space typed in the search field does not press the gas');
  key('keyup', ' ', 'Space');
  I.value = 'boxer'; I.fire('input');
  ok(vis().length === 1 && /Subaru/.test(vis()[0].children[0].textContent) && reg['engine-hint'].textContent === '1 résultat', 'layout word "boxer" filters: ' + reg['engine-hint'].textContent);
  I.value = 'zzz'; I.fire('input'); I.fire('keydown', { key: 'Enter' });
  ok(vis().length === 0 && A(I, 'aria-activedescendant') === undefined && /Aucun moteur/.test(reg['engine-hint'].textContent) && P.hidden === false, 'no match: message, Enter does nothing');
  I.value = ''; I.fire('input');
  ok(vis().map((li) => A(li, 'id')).join() === 'engine-opt-3,engine-opt-1,engine-opt-0,engine-opt-2', 'rows are listed in alphabetical order of their name: ' + vis().map((li) => A(li, 'id') + ' ' + li.children[0].textContent).join(' | '));
  I.fire('keydown', { key: 'ArrowDown' }); I.fire('keydown', { key: 'ArrowUp' }); I.fire('keydown', { key: 'ArrowUp' });   // Course, Ford, Kia, Subaru: Kia -> Subaru -> Kia -> Ford
  ok(A(I, 'aria-activedescendant') === 'engine-opt-1' && A(reg['engine-opt-0'], 'aria-selected') === 'false', 'arrows move the active row: ' + A(I, 'aria-activedescendant'));
  I.fire('keydown', { key: 'Enter' });
  ok(/Mustang/.test(reg['engine-name'].textContent) && /Mustang/.test(reg['engine-pick-name'].textContent), 'Enter chooses the active row');
  ok(P.hidden === true && doc.activeElement === B && A(B, 'aria-expanded') === 'false' && reg['engine-hint'].textContent === '', 'after a choice: panel closed, focus on the button');
  key('keydown', ' ', 'Space'); run(1);
  ok(pressed() === 'true', 'Space reaches the gas right after a choice');
  key('keyup', ' ', 'Space'); run(1);
  ok(pressed() === 'false', 'gas released on keyup');
  // partial-throttle keyboard controls (#21): Shift+Space = 30 %, digits 0-9 set pedal hold
  key('keydown', ' ', 'Space', { shiftKey: true }); run(12);
  ok(pressed() === 'true' && Math.abs(lastSent('pedal') - 0.3) < 0.02, 'Shift+Space holds 30 % light throttle: ' + lastSent('pedal'));
  key('keyup', ' ', 'Space'); run(20);
  key('keydown', '3', 'Digit3'); run(12);
  ok(reg['pedal-hold'].value === '30' && Math.abs(lastSent('pedal') - 0.3) < 0.02, 'digit 3 sets pedal hold to 30 %: ' + reg['pedal-hold'].value + ' / ' + lastSent('pedal'));
  ok(reg['pedal-hold-out'].textContent === '30\u202f%', 'digit 3 updates the readout as a slider move does: ' + reg['pedal-hold-out'].textContent);
  I.focus(); key('keydown', '9', 'Digit9'); key('keydown', '1', 'Numpad1'); I.blur();
  ok(reg['pedal-hold'].value === '30', 'digits typed in the search box ("91") leave the pedal hold: ' + reg['pedal-hold'].value);
  key('keydown', '7', 'Digit7', { target: { tagName: 'DIV', isContentEditable: true } }); key('keydown', '7', 'Digit7', { target: { tagName: 'INPUT', type: 'range' } });
  key('keydown', '7', 'Digit7', { ctrlKey: true }); key('keydown', '7', 'Digit7', { altKey: true }); key('keydown', '7', 'Digit7', { metaKey: true });
  ok(reg['pedal-hold'].value === '30', 'no digit hold in a contenteditable element, a slider, or with Ctrl / Alt / Meta: ' + reg['pedal-hold'].value);
  key('keydown', '0', 'Digit0'); run(20);
  ok(reg['pedal-hold'].value === '0' && lastSent('pedal') === 0, 'digit 0 resets pedal hold to 0 %: ' + reg['pedal-hold'].value + ' / ' + lastSent('pedal'));
  key('keydown', 'k', 'KeyK', { ctrlKey: true });
  ok(P.hidden === false && doc.activeElement === I, 'Ctrl+K opens the panel');
  I.value = 'stinger'; I.fire('input'); I.fire('keydown', { key: 'Escape' });
  ok(P.hidden === true && doc.activeElement === B && /Mustang/.test(reg['engine-name'].textContent), 'Escape closes, keeps the engine, focus on the button');
  B.fire('click'); doc.l.click({ target: reg['engine-opt-1'].children[1] });
  ok(P.hidden === false, 'a click inside the picker keeps it open');
  doc.l.click({ target: reg['start'] });
  ok(P.hidden === true && doc.activeElement !== I && A(B, 'aria-expanded') === 'false', 'a click outside closes it and the field loses focus');
  B.fire('click'); reg['engine-opt-2'].fire('click');
  ok(/BRZ/.test(reg['engine-name'].textContent) && P.hidden === true && doc.activeElement === B, 'a click on a row chooses it');
  pick('stinger');
  ok(/Stinger/.test(reg['engine-name'].textContent), 'pick() helper');
}
{ // tuning slider maxima follow the loaded car; the slider shows the car's own idle and redline
  const R = reg['tune-redline'], Id = reg['tune-idle'], M = (e) => +e.attrs.max, sl = () => 'idle ' + Id.value + '/' + Id.attrs.max + ', redline ' + R.value + '/' + R.attrs.max;
  ok(M(Id) === 1500 && M(R) === 12000 && +Id.value === 700 && +R.value === 6500, 'road car: default maxima, ' + sl());
  pick('course');
  ok(/Course test/.test(reg['engine-name'].textContent) && +Id.value === 2500 && +R.value === 14000 && M(Id) >= 2500 && M(R) >= 14000, 'race car not clamped: ' + sl());
  ok(M(Id) === 3300 && M(R) === 15000, 'race maxima: idle x1.3 up to 100, redline +1000 up to 500: ' + sl());
  pick('stinger');
  ok(M(Id) === 1500 && M(R) === 12000 && +Id.value === 700, 'back to an idle-700 car restores the 1500 max: ' + sl());
}
// change engine to V8, tweak controls
pick('v8'); run(2);
console.log('engine:', reg['engine-name'].textContent, '| layout options', reg['tune-layout'].children.length);
ok(reg['launch-row'].hidden === true && reg['flag-launch'].hidden === true, 'no launch toggle/lamp on a car without launchControl');
ok(!/Launch/.test(reg['start-note'].textContent), 'start note without launch control');
pick('stinger'); run(2);
ok(reg['launch-row'].hidden === false && reg['flag-launch'].hidden === false, 'launch toggle + lamp shown for launchControl car');
ok(/4000/.test(reg['launch-label'].textContent) && reg['launch'].checked === false && lastSent('launch') === false, 'launch label rpm, off by default');
ok(reg['loadmode-drive'].checked === true && reg['brake'].hidden === false && reg['drive-console'].hidden === false && reg['times-panel'].hidden === false, 'first engine selected: load mode is Drive, brake / console / times visible (default for a drivable car)');
// auto-hold: the page holds the brake at rest in drive mode, and lets go at once on the first throttle press
run(12);
ok(lastSent('brake') === 1 && reg['flag-hold'].classList.contains('on'), 'at rest in drive mode with no throttle: brake held, lamp on (got ' + lastSent('brake') + ')');
{
  const i0 = sent.length; reg['gas'].fire('pointerdown'); run(6);
  const after = sent.slice(i0), bs = after.filter((c) => 'brake' in c), early = after.slice(0, after.indexOf(bs[0]));
  ok(bs.length === 1 && bs[0].brake === 0 && bs[0].pedal >= 0.2 && early.every((c) => c.pedal < 0.2) && !reg['flag-hold'].classList.contains('on'),
    'first throttle press: one brake message, 0, in the same message as the first pedal >= 0.2: ' + JSON.stringify(after.slice(0, 4)));
  feed({ speed_kmh: 30 }); reg['gas'].fire('pointerup'); run(30);
  ok(lastSent('brake') === 0 && lastSent('pedal') === 0, 'moving with the throttle released: no hold');
  feed({ speed_kmh: 0 }); run(12);
  ok(lastSent('brake') === 1, 'back at rest: held again');
  // "Standing start" pressed while the pedal is still ramping down: pedal 0 and brake 1 go out before the reset
  reg['gas'].fire('pointerdown'); run(12); feed({ speed_kmh: 80 }); reg['gas'].fire('pointerup'); run(2);
  const j0 = sent.length; reg['run-reset'].fire('click');
  const rs = sent.slice(j0), ri = rs.findIndex((c) => 'runReset' in c);
  ok(ri > 0 && rs[0].pedal === 0 && rs[0].brake === 1, 'standing start with the pedal still ramping down: pedal 0 and brake 1 sent before the reset: ' + JSON.stringify(rs));
  feed({ speed_kmh: 0 }); run(12);
  ok(lastSent('brake') === 1 && lastSent('pedal') === 0 && reg['flag-hold'].classList.contains('on'), 'after a standing start: held at rest');
  // Brake-and-throttle launch: releasing the user's brake at rest with the throttle down drops brake to 0 at once
  reg['brake'].fire('pointerdown'); reg['gas'].fire('pointerdown'); run(15);
  ok(lastSent('brake') === 1 && lastSent('pedal') >= 0.9, 'brake and throttle held at rest: brake 1, pedal near 1');
  const k0 = sent.length; reg['brake'].fire('pointerup'); run(1);
  const rel = sent.slice(k0).filter((c) => 'brake' in c);
  ok(rel.length === 1 && rel[0].brake === 0, 'releasing user brake at rest with throttle down drops brake to 0 at once: ' + JSON.stringify(rel));
  reg['gas'].fire('pointerup'); run(30);
}
reg['loadmode-hold'].checked = true; reg['loadmode-hold'].fire('change');
ok(reg['brake'].hidden === true && reg['drive-console'].hidden === true && reg['times-panel'].hidden === true && reg['seg-shift-wrap'].hidden === true && reg['drive-flags'].hidden === true && reg['row-hold'].hidden === false, 'hold mode: drive-only parts hidden, hold slider shown');
run(12); ok(lastSent('brake') === 0, 'outside drive mode the brake is let go (got ' + lastSent('brake') + ')');
reg['loadmode-drive'].checked = true; reg['loadmode-drive'].fire('change');
reg['tune-ind-type'].value = 'centrifugal'; reg['tune-ind-type'].fire('change');
reg['tune-bore'].value = '5'; reg['tune-bore'].fire('input');
setTimeout(() => {
  console.log('bore error shown:', JSON.stringify(reg['tune-bore-err'].textContent));
  reg['tune-bore'].value = '95'; reg['tune-bore'].fire('input');
  reg['variant-straight'].checked = true; reg['variant-straight'].fire('change');
  reg['loadmode-hold'].checked = true; reg['loadmode-hold'].fire('change');
  reg['reset'].fire('click');
  setTimeout(() => {
    console.log('after fix error:', JSON.stringify(reg['tune-bore-err'].textContent), '| status:', JSON.stringify(reg['status'].textContent));
    // driving mode (stub kernel): vehicle sheet, enable, panel, keys, timings
    console.log('vehicle rows', reg['vsheet'].children.length, '| drive disabled:', reg['loadmode-drive'].disabled);
    reg['loadmode-drive'].checked = true; reg['loadmode-drive'].fire('change'); run(2);
    console.log('drive panel hidden:', reg['drive-panel'].hidden, '| manual row hidden:', reg['manual-row'].hidden);
    reg['shiftmode-manual'].checked = true; reg['shiftmode-manual'].fire('change');
    doc.l.keydown({ key: 'm', code: 'KeyM', target: reg['start'], preventDefault() {} });
    doc.l.keydown({ key: 'f', code: 'KeyF', target: reg['start'], preventDefault() {} }); run(3);
    doc.l.keydown({ key: 'f', code: 'KeyF', target: reg['engine-input'], preventDefault() {} });
    console.log('manual row hidden after switch:', reg['manual-row'].hidden, '| speed text:', JSON.stringify(reg['speed-val'].textContent), '| gear:', reg['gear-val'].textContent);
    reg['run-reset'].fire('click'); reg['tcs'].checked = false; reg['tcs'].fire('change');
    reg['tune-final'].value = '3.2'; reg['tune-final'].fire('input'); reg['tune-nolimiter'].checked = true; reg['tune-nolimiter'].fire('change');
    // drive console: gas, brake, slider, speed, gear together
    ok(reg['drive-console'].hidden === false && reg['brake'].hidden === false, 'console and brake shown in drive mode');
    ok(reg['bench'].classList.contains('driving') && reg['times-panel'].hidden === false && reg['seg-shift-wrap'].hidden === false && reg['drive-flags'].hidden === false, 'drive-only parts shown (times panel, gearbox selector, drive lamps)');
    // launch toggle sends the control and rewrites the start note
    reg['launch'].checked = true; reg['launch'].fire('change');
    ok(lastSent('launch') === true && /4000\u202ftr\/min/.test(reg['start-note'].textContent), 'launch on: control sent, note says the held rpm');
    // contract telemetry (docs/CONTRAT.md §4 run)
    feed({ speed_kmh: 120, gear: 3, gearCount: 8, launchActive: true, run: { armed: false, rolling_kmh: 0, t_s: 13.2, t60mph_s: 4.61, t100_s: 4.8, t200_s: 15.9,
      t18mile_s: 8.01, v18mile_kmh: 141.2, t14mile_s: 12.9, v14mile_kmh: 178.6, t12mile_s: 0, v12mile_kmh: 0, t1mile_s: 0, v1mile_kmh: 0, vmax_kmh: 181 } }); run(1);
    const T = (id) => reg[id].textContent;
    ok(T('tm-t60') === '4,61' + N + 's' && T('tm-t100') === '4,80' + N + 's' && T('tm-t200') === '15,90' + N + 's', 'sprint rows: ' + T('tm-t60') + ' ' + T('tm-t100') + ' ' + T('tm-t200'));
    ok(T('tm-t100200') === '11,10' + N + 's', '100-200 = t200 - t100: ' + T('tm-t100200'));
    ok(T('tm-m18') === '8,01' + N + 's · 141' + N + 'km/h' && T('tm-m14') === '12,90' + N + 's · 179' + N + 'km/h', 'distance rows: ' + T('tm-m18') + ' | ' + T('tm-m14'));
    ok(T('tm-m12') === '—' && T('tm-m1') === '—' && T('tm-vmax') === '181' + N + 'km/h', 'unreached = dash, vmax');
    ok(/^Chrono en cours : 13,2/.test(T('run-state')) && !/lancé/.test(T('run-state')), 'clock running: ' + T('run-state'));
    ok(reg['flag-launch'].classList.contains('on') && T('speed-val') === '120' && T('gear-val') === '3', 'launch lamp lit, speed, gear');
    feed({ speed_kmh: 0, gear: 1, launchActive: false, run: { armed: true, rolling_kmh: 12.4, t_s: 9, t60mph_s: 0, t100_s: 0, t200_s: 0, t18mile_s: 0, v18mile_kmh: 0, t14mile_s: 0, v14mile_kmh: 0, t12mile_s: 0, v12mile_kmh: 0, t1mile_s: 0, v1mile_kmh: 0, vmax_kmh: 60 } }); run(1);
    ok(/^Chrono prêt/.test(T('run-state')) && /dernier départ lancé à 12/.test(T('run-state')) && !reg['flag-launch'].classList.contains('on'), 'armed + rolling note: ' + T('run-state'));
    ok(T('tm-t100200') === '—', '100-200 needs both times');
    feed({ speed_kmh: 30, gear: 2, run: { armed: false, rolling_kmh: 0, t_s: 0 } }); run(1);
    ok(/^Chrono en attente/.test(T('run-state')), 'not armed, never started: ' + T('run-state'));
    // older kernel (stub run object, no armed / launchActive): dashes, no clock claim
    feed({ speed_kmh: 40, gear: 2, run: { t_s: 2, t100_s: 0, t200_s: 0, t400m_s: 5, vmax_kmh: 50 } }); run(1);
    ok(T('run-state') === 'Chrono : —' && T('tm-t60') === '—' && T('tm-m14') === '—' && T('tm-t100200') === '—', 'old kernel run object: dashes');
    feed({ speed_kmh: 0, gear: 0 }); run(1);
    ok(T('run-state') === 'Chrono : —' && T('tm-vmax') === '—', 'no run object: dashes');
    // leaving drive mode puts the pedal back; changing engine turns launch off
    reg['loadmode-neutral'].checked = true; reg['loadmode-neutral'].fire('change');
    ok(reg['brake'].hidden === true && reg['times-panel'].hidden === true && reg['manual-row'].hidden === true && !reg['bench'].classList.contains('driving'), 'brake, times and manual row hidden outside drive');
    pick('v8');
    ok(lastSent('launch') === false && reg['launch'].checked === false && reg['launch-row'].hidden === true, 'engine change resets launch');
    pick('stinger');
    reg['loadmode-drive'].checked = true; reg['loadmode-drive'].fire('change'); run(2);
    reg['gas'].fire('pointerdown'); run(5);
    reg['start'].fire('click'); run(2);
    setTimeout(() => { run(5); console.log('start text:', reg['start'].textContent, '| path:', reg['audio-path-val'].textContent, '| status:', JSON.stringify(reg['status'].textContent));
      // ---- i18n: dictionary parity, markup keys, language switch, reversibility, English rendering ----
      const I = w.I18N, FR = I.DICT.fr, EN = I.DICT.en, kf = Object.keys(FR), ke = Object.keys(EN);
      ok(I.lang() === 'fr' && htmlEl.attrs.lang === 'fr', 'default language follows navigator.language (fr-FR): ' + I.lang() + ' ' + htmlEl.attrs.lang);
      ok(kf.filter((k) => !(k in EN)).length === 0 && ke.filter((k) => !(k in FR)).length === 0, 'dictionary keys equal in fr and en: only fr [' + kf.filter((k) => !(k in EN)) + '] only en [' + ke.filter((k) => !(k in FR)) + ']');
      // a text identical in both languages must be on this list (units, proper nouns, loan words), else it is a missing translation
      const SAME = 'volume facts.turbo sources fuel.diesel ind.turbo ind.single ind.kind.roots gauge.mapUnit ro.lambda flag.launch drive.launch tm.t100 tm.t200 tm.t100200 bench.load shift.auto room.garage room.tunnel variant.sport variant.straight f.indType o.ind.turbo o.hdr.tri-y o.grip.sport'.split(' ');
      const same = kf.filter((k) => FR[k] === EN[k]);
      ok(same.length === SAME.length && same.every((k) => SAME.indexOf(k) >= 0), 'English texts left identical to the French ones are only the expected loan words/units: ' + same.filter((k) => SAME.indexOf(k) < 0) + ' / ' + SAME.filter((k) => same.indexOf(k) < 0));
      const ph = (x) => (String(x).match(/\{\w+\}/g) || []).sort().join();
      ok(kf.every((k) => ph(FR[k]) === ph(EN[k])), 'same {placeholders} in both languages: ' + kf.filter((k) => ph(FR[k]) !== ph(EN[k])));
      const used = [];
      for (const e of statics) { if (e.attrs['data-i18n']) used.push(e.attrs['data-i18n']); for (const kv of String(e.attrs['data-i18n-attr'] || '').split(',')) if (kv) used.push(kv.split(':')[1]); }
      ok(used.length > 40 && used.every((k) => k in FR && k in EN), 'every data-i18n key of index.html is in both dictionaries (' + used.length + '): ' + used.filter((k) => !(k in FR && k in EN)));
      const bad = statics.filter((e) => e.attrs['data-i18n'] && e.enText !== '' && EN[e.attrs['data-i18n']] !== e.enText);
      ok(bad.length === 0, 'English dictionary text equals the default English markup: ' + bad.map((e) => e.attrs['data-i18n']));
      ok(/<html lang="en">/.test(html) && /<link rel="icon"[^>]+href="data:image\/svg\+xml,/.test(html), 'index.html defaults to English and embeds an inline SVG favicon');
      ok(!htmlEl.classList.contains('i18n-wait'), 'I18N.apply() removes i18n-wait class');
      const pre = new Set(kf.map((k) => k.split('.')[0])), src = fs.readFileSync('src/ui/app.js', 'utf8') + '\n' + fs.readFileSync('src/ui/engine-view.js', 'utf8'), cited = new Set();
      for (const m of src.matchAll(/'([a-zA-Z]+\.[A-Za-z0-9.\-]*[A-Za-z0-9\-])'/g)) if (pre.has(m[1].split('.')[0])) cited.add(m[1]);
      ok(cited.size > 100 && [...cited].every((k) => k in FR && k in EN), 'every dictionary key cited in app.js / engine-view.js exists in both languages (' + cited.size + '): ' + [...cited].filter((k) => !(k in FR && k in EN)));
      // live nodes only: re-walk from the registered roots each time, since a re-render replaces children
      const live = () => { const all = [], seen = new Set(), walk = (e) => { if (!e || seen.has(e)) return; seen.add(e); all.push(e); (e.children || []).forEach(walk); };
        walk(htmlEl); Object.keys(reg).forEach((id) => walk(reg[id])); statics.forEach(walk); return all; };
      const snap = () => live().map((e) => (e.attrs ? e.attrs.id : '') + '|' + (e.tagName || '') + '|' + (e.textContent || e.nodeValue || '') + '|' + JSON.stringify(e.attrs || {}) + '|' + !!e.hidden).join('\n');
      // the text a user could read; status and per-field errors may hold kernel messages (shown as is), so they are left out
      const textOf = () => live().filter((e) => !/-err$|^status$/.test((e.attrs && e.attrs.id) || '')).map((e) => (e.textContent || e.nodeValue || '') + ' ' + ['title', 'aria-label', 'placeholder', 'content'].map((a) => (e.attrs && e.attrs[a]) || '').join(' ')).join('\n');
      feed({ speed_kmh: 120, gear: 3, gearCount: 8, launchActive: true, run: { armed: false, rolling_kmh: 0, t_s: 13.2, t60mph_s: 4.61, t100_s: 4.8, t200_s: 15.9,
        t18mile_s: 8.01, v18mile_kmh: 141.2, t14mile_s: 12.9, v14mile_kmh: 178.6, t12mile_s: 0, v12mile_kmh: 0, t1mile_s: 0, v1mile_kmh: 0, vmax_kmh: 181 } }); run(3);
      reg['gas'].fire('pointerup'); run(80);   // let the pedal settle: frames send pedal values on their own
      const nonPedal = () => sent.filter((c) => !('pedal' in c) && !('brake' in c)).length;   // the frame loop sends pedal/brake on its own
      const frSnap = snap(), sentN = nonPedal(), cfgN = configs, startTxt = reg['start'].textContent, bar = (id) => reg[id].attrs['aria-pressed'];
      ok(bar('lang-fr') === 'true' && bar('lang-en') === 'false', 'toggle shows FR pressed');
      reg['lang-en'].fire('click'); run(3);
      ok(I.lang() === 'en' && htmlEl.attrs.lang === 'en' && doc.title === EN.title && store['banc-moteur:lang'] === 'en' && bar('lang-en') === 'true' && bar('lang-fr') === 'false', 'switch to en: <html lang>, <title>, saved choice, toggle state');
      ok(nonPedal() === sentN && configs === cfgN, 'switching language sends no control and no config (audio untouched): ' + (nonPedal() - sentN) + ' / ' + (configs - cfgN));
      ok([EN['start.off'], EN['start.on'], EN['start.busy']].indexOf(reg['start'].textContent) >= 0 && reg['start'].textContent !== startTxt, 'start button re-rendered in its current state: ' + startTxt + ' -> ' + reg['start'].textContent);
      const enText = textOf();
      // every French dictionary text that differs from its English text must be gone from the English DOM:
      // a whole text/attribute equal to it, or (for long phrases) found inside one; short words are covered by frWords below
      const enParts = enText.split('\n').map((x) => x.trim());
      const leftovers = kf.filter((k) => FR[k] !== EN[k] && FR[k].indexOf('{') < 0 && FR[k].trim().length >= 3 && (enParts.some((x) => x.split('  ').some((y) => y.trim() === FR[k].trim())) || (FR[k].trim().length >= 15 && enText.indexOf(FR[k].trim()) >= 0)));
      ok(leftovers.length === 0, 'no French-only string left in the English DOM: ' + leftovers.map((k) => k + '=' + FR[k]));
      const frWords = ['tr/min', 'biturbo', 'atmo ', ' à plat', 'en ligne', 'cylindres', 'vilebrequin', 'compresseur', 'Cylindrée', 'non vérifié', 'Chrono', 'résultat', 'Moteur', 'Réglages', 'Véhicule'];
      ok(frWords.every((x) => enText.indexOf(x) < 0), 'no French word fragment in the English DOM: ' + frWords.filter((x) => enText.indexOf(x) >= 0));
      const T2 = (id) => reg[id].textContent;
      ok(T2('tm-t60') === '4.61' + N + 's' && T2('tm-m18') === '8.01' + N + 's · 141' + N + 'km/h' && T2('tm-vmax') === '181' + N + 'km/h', 'en numbers use a decimal point: ' + T2('tm-t60') + ' | ' + T2('tm-m18'));
      ok(/^Timer running: 13\.2/.test(T2('run-state')) && T2('gear-count') === 'of 8', 'en run state: ' + T2('run-state') + ' / ' + T2('gear-count'));
      const rc = reg['readouts'].children, cellsEn = rc.map((c) => c.children[0].textContent + '=' + (c.children[1].children.filter((x) => x.tagName === 'SMALL')[0] || { textContent: '' }).textContent);
      ok(/^Engine speed=rpm$/.test(cellsEn[0]) && cellsEn[3] === 'Power=hp' && cellsEn[6] === 'Turbo speed=k rpm' && cellsEn[8] === 'Mic level=dB SPL' && /0\.7355/.test(rc[3].attrs.title || ''), 'en units rpm / hp / k rpm, metric hp tooltip: ' + cellsEn.join('; ') + ' | ' + rc[3].attrs.title);
      const sheetEn = reg['sheet'].children.map((c) => c.textContent).join(' | ');
      ok(/Power \| \d+ kW \(\d+ hp\) at \d+ rpm/.test(sheetEn) && /Torque \| \d+ N·m at \d+ rpm/.test(sheetEn) && /Compression ratio \| \d+\.\d:1/.test(sheetEn) && !/\d,\d/.test(sheetEn), 'en spec sheet: ' + sheetEn);
      ok(reg['engine-pick-name'].textContent === 'Kia Stinger GT 3.3T · V6 twin-turbo' && reg['engine-pick-facts'].textContent === '60° V6 · 3.3\u202fL · twin-turbo', 'en engine name + facts: ' + reg['engine-pick-name'].textContent + ' | ' + reg['engine-pick-facts'].textContent);
      ok(reg['engine-count'].textContent === NCAT + ' engines in the catalog' || reg['engine-count'].textContent === NCAT + ' engines (fallback sample: catalog missing)', 'en count: ' + reg['engine-count'].textContent);
      const q = (text) => { reg['engine-pick'].fire('click'); reg['engine-input'].value = text; reg['engine-input'].fire('input'); const r = reg['engine-list'].children.filter((li) => !li.hidden).length + ':' + reg['engine-hint'].textContent; reg['engine-input'].fire('keydown', { key: 'Escape' }); return r; };
      const hits = (text) => parseInt(q(text), 10);
      // back to French: the whole DOM is identical to what it was before
      reg['lang-fr'].fire('click'); run(3);
      ok(I.lang() === 'fr' && store['banc-moteur:lang'] === 'fr' && bar('lang-fr') === 'true', 'switch back to fr');
      const frSnap2 = snap(), a1 = frSnap.split('\n'), b1 = frSnap2.split('\n'), di = a1.findIndex((x, i) => x !== b1[i]);
      ok(frSnap === frSnap2, 'fr -> en -> fr leaves the DOM identical (French renders as before): ' + (di < 0 ? a1.length + ' vs ' + b1.length + ' nodes' : JSON.stringify(a1[di]) + ' => ' + JSON.stringify(b1[di])));
      ok(hits('twin-turbo') >= 1 && hits('twin-turbo') === hits('biturbo'), 'search by English form while in French');
      reg['lang-en'].fire('click'); run(2);
      // search finds a car by its French or English form, in either language
      ok(hits('twin-turbo') >= 1 && hits('twin-turbo') === hits('biturbo') && hits('inline') >= 1 && hits('inline') === hits('en ligne'), 'search by English and French form while in English: ' + q('twin-turbo') + ' ' + q('biturbo') + ' ' + q('inline') + ' ' + q('en ligne'));
      ok(/ results?$/.test(q('twin-turbo')) && q('zzz') === '0:No engine matches “zzz”.', 'en picker hint and empty state: ' + q('twin-turbo') + ' / ' + q('zzz'));

      reg['lang-fr'].fire('click'); run(2);
      ok(nonPedal() === sentN && configs === cfgN, 'four language switches: still no control and no config sent: ' + nonPedal() - sentN + ' / ' + (configs - cfgN));
      // host.js strings are English at source and translated to French via I18N.host()
      const hostSrc = fs.readFileSync('src/audio/host.js', 'utf8');
      ok(!/(délai dépassé|indisponible|s’est arrêté|Fil principal|Aucune configuration)/.test(hostSrc), 'host.js contains no French strings');
      ok(I.host('Main thread (scheduled buffers)') === 'Fil principal (tampons programmés)' &&
         I.host('The audio engine (worklet) has stopped.') === 'Le moteur audio (worklet) s’est arrêté.' &&
         I.host('addModule blob: timed out') === 'addModule blob : délai dépassé', 'I18N.host maps English host messages to French in fr mode');
      w.I18N.setLang('en');
      ok(I.host('Main thread (scheduled buffers)') === 'Main thread (scheduled buffers)' &&
         I.host('The audio engine (worklet) has stopped.') === 'The audio engine (worklet) has stopped.' &&
         I.host('addModule blob: timed out') === 'addModule blob: timed out', 'I18N.host keeps English host messages unchanged in en mode');
      w.I18N.setLang('fr');

      // ---- localized turbo-count refusal message in FR and EN ----
      {
        const fullCat = require('../../data/engines.js'), allLayouts = require('../../data/layouts.js'), realES = require('../../src/core/index.js');
        const v8 = fullCat.find((e) => e.layoutKey === 'v8-cross');
        let rawMsg = '';
        try { realES.buildConfig(v8, { induction: [{ type: 'turbo', count: 3, boost_kPa: 80 }] }, allLayouts); } catch (e) { rawMsg = e.message; }
        ok(/3 turbos need each bank to split into equal groups/.test(rawMsg), 'real kernel refuses 3 turbos on V8: ' + rawMsg);
        // Verify dictionary formatting for both single-bank and two-bank refusal messages in FR and EN
        w.I18N.setLang('fr');
        const frMsg = w.I18N.t('err.turboSplitBanks', { t: 3, c: 8 });
        w.I18N.setLang('en');
        const enMsg = w.I18N.t('err.turboSplitBanks', { t: 3, c: 8 });
        ok(/3 turbos exigent.*8 cylindres sur deux bancs/.test(frMsg) && /3 turbos require.*8 cylinders on two banks/.test(enMsg),
          'localized turbo refusal messages: FR=' + frMsg + ' | EN=' + enMsg);
        w.I18N.setLang('fr');
      }

      // ---- engine view: every catalogue entry in EN & FR, all layouts, slow-motion >1800 rpm, reduced motion, hidden tab ----
      {
        const fullCat = require('../../data/engines.js');
        const allLayouts = require('../../data/layouts.js');
        const realES = require('../../src/core/index.js');
        const evCanvas = new E('canvas');
        const ev = w.EngineView.create();
        let catOk = 0, catErr = '';
        for (const langCode of ['fr', 'en']) {
          w.I18N.setLang(langCode);
          for (const entry of fullCat) {
            try {
              const rCfg = realES.buildConfig(entry, {}, allLayouts);
              ev.setConfig(rCfg, entry, allLayouts);
              const tRun = {
                rpm: Math.min(entry.redline * 0.6, 3600), throttle: 0.65, map_kPa: 140, boost_kPa: 40,
                egt_K: 980, fuelCut: false, limiter: false, running: true,
                turbo_rpm: rCfg.induction && rCfg.induction[0] && rCfg.induction[0].type === 'turbo' ? [95000, 92000] : [],
                blower_rpm: rCfg.induction && rCfg.induction[0] && rCfg.induction[0].type === 'supercharger' ? 7500 : 0
              };
              ev.step(0.016, tRun, false);
              ev.draw(evCanvas, tRun, { reduced: false });
              ev.draw(evCanvas, tRun, { reduced: true });
              catOk++;
            } catch (e) {
              catErr = langCode + ':' + entry.id + ': ' + (e && e.message || e);
              break;
            }
          }
        }
        ok(catErr === '' && catOk === fullCat.length * 2, 'engine view builds and renders every catalogue entry in FR and EN (' + catOk + '/' + (fullCat.length * 2) + '): ' + catErr);

        // Exhaust variants + all layouts
        let layOk = 0;
        for (const lk of Object.keys(allLayouts)) {
          const L = allLayouts[lk];
          const synth = L.layout === 'R'
            ? Object.assign({}, fullCat[0], { id: 'lay-' + lk, layoutKey: lk, cylinders: L.cylinders, bore: undefined, stroke: undefined, rotary: { rotors: L.cylinders, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'side-peripheral' } })
            : Object.assign({}, fullCat[0], { id: 'lay-' + lk, layoutKey: lk, cylinders: L.cylinders });
          for (const v of ['stock', 'sport', 'straight', 'open']) {
            const c = realES.buildConfig(synth, { exhaust: { variant: v } }, allLayouts);
            ev.setConfig(c, synth, allLayouts);
            ev.step(0.016, { rpm: 2400, throttle: 0.5, map_kPa: 95, boost_kPa: 0, egt_K: 900, running: true, turbo_rpm: [], blower_rpm: 0 }, false);
            ev.draw(evCanvas, { rpm: 2400, throttle: 0.5, map_kPa: 95, boost_kPa: 0, egt_K: 900, running: true, turbo_rpm: [], blower_rpm: 0 }, { reduced: false });
          }
          layOk++;
        }
        ok(layOk === Object.keys(allLayouts).length, 'engine view renders all ' + layOk + ' layouts across all 4 exhaust variants');

        // Slow-motion factor: 1x <= 1800 rpm, slowed above 1800 rpm and displayed in meta()
        const evSlow = w.EngineView.create();
        evSlow.setConfig(realES.buildConfig(fullCat[0], {}, allLayouts), fullCat[0], allLayouts);
        w.I18N.setLang('en');
        evSlow.step(0.016, { rpm: 1000, running: true }, false);
        const m1 = evSlow.meta({ rpm: 1000, running: true }, false);
        evSlow.step(0.016, { rpm: 3600, running: true }, false);
        const m2 = evSlow.meta({ rpm: 3600, running: true }, false);
        evSlow.step(0.016, { rpm: 7000, running: true }, false);
        const m3 = evSlow.meta({ rpm: 7000, running: true }, false);
        ok(m1.factor === 1 && /1×/.test(m1.text) && m2.factor === 10 && /1\/10×/.test(m2.text) && m3.factor === 20 && /1\/20×/.test(m3.text),
          'slow-motion factor activates above 1800 rpm and displays factor: ' + JSON.stringify([m1, m2, m3]));

        // Reduced motion: crank angle stays static
        const evRed = w.EngineView.create();
        evRed.setConfig(realES.buildConfig(fullCat[0], {}, allLayouts), fullCat[0], allLayouts);
        evRed.step(0.016, { rpm: 4000, running: true }, true);
        const th0 = evRed.getState().theta;
        evRed.step(0.05, { rpm: 4000, running: true }, true);
        const th1 = evRed.getState().theta;
        const mRed = evRed.meta({ rpm: 4000, running: true }, true);
        ok(th0 === th1 && mRed.mode === 'static' && mRed.text === 'Static', 'prefers-reduced-motion keeps crank static: ' + th0 + ' vs ' + th1 + ' ' + JSON.stringify(mRed));

        // Hidden tab: zero drawing work while document.hidden is true
        w.I18N.setLang('fr');
        doc.hidden = true;
        if (doc.l.visibilitychange) doc.l.visibilitychange();
        const drawsBefore = reg['engine-view']._draws || 0;
        run(5);
        const drawsWhileHidden = (reg['engine-view']._draws || 0) - drawsBefore;
        doc.hidden = false;
        if (doc.l.visibilitychange) doc.l.visibilitychange();
        run(2);
        const drawsAfterVisible = (reg['engine-view']._draws || 0) - drawsBefore;
        ok(drawsWhileHidden === 0 && drawsAfterVisible > 0, 'hidden tab skips drawing work and resumes when visible: hidden=' + drawsWhileHidden + ' visible=' + drawsAfterVisible);

        // Crank phase-lock at <=1800 rpm (with mod-720 wrap) + seamless slow-mo switch above 1800 rpm
        const evLock = w.EngineView.create();
        const realSim = realES.createSim(realES.buildConfig(fullCat[0], {}, allLayouts), { sampleRate: 48000, seed: 1 });
        realSim.setControls({ engineOn: true });
        const oL = new Float32Array(128), oR = new Float32Array(128);
        for (let i = 0; i < 60; i++) realSim.process(oL, oR);
        const rTel = realSim.telemetry();
        ok(typeof rTel.crank_deg === 'number' && rTel.crank_deg >= 0 && rTel.crank_deg < 720, 'real kernel telemetry emits crank_deg in [0, 720): ' + rTel.crank_deg);
        evLock.setConfig(realES.buildConfig(fullCat[0], {}, allLayouts), fullCat[0], allLayouts);
        // Simulate 30 Hz telemetry (every 2 frames of 16ms) at 1200 rpm (7200 deg/s -> 115.2 deg/frame) crossing 720->0
        let simCrank = 650;
        let maxErr = 0;
        for (let f = 0; f < 16; f++) {
          const telCrank = (f % 2 === 0) ? (simCrank % 720) : ((simCrank - 115.2 + 720) % 720);
          evLock.step(0.016, { rpm: 1200, running: true, crank_deg: telCrank }, false);
          if (f > 1) {
            let d = Math.abs(evLock.getState().theta - (simCrank % 720));
            if (d > 360) d = 720 - d;
            if (d > maxErr) maxErr = d;
          }
          simCrank += 1200 * 6 * 0.016;
        }
        ok(evLock.getState().phaseLocked === true && maxErr < 5, 'phase-locks smoothly across 720 deg wrap at 1200 rpm: locked=' + evLock.getState().phaseLocked + ' maxErr=' + maxErr.toFixed(2));
        // Switch seamlessly above 1800 rpm to slow-mo (no large angle jump)
        const thBeforeSlow = evLock.getState().theta;
        evLock.step(0.016, { rpm: 3600, running: true, crank_deg: 200 }, false);
        const stSlow = evLock.getState();
        let jumpToSlow = Math.abs(stSlow.theta - thBeforeSlow); if (jumpToSlow > 360) jumpToSlow = 720 - jumpToSlow;
        ok(stSlow.slowFactor === 10 && stSlow.phaseLocked === false && jumpToSlow < 60, 'switches seamlessly to slow-mo above 1800 rpm: factor=' + stSlow.slowFactor + ' jump=' + jumpToSlow.toFixed(1));
        // Drop back <= 1650 rpm and verify smooth re-lock
        for (let f = 0; f < 18; f++) {
          const tc = (300 + f * 900 * 6 * 0.016) % 720;
          evLock.step(0.016, { rpm: 900, running: true, crank_deg: tc }, false);
        }
        const stRelock = evLock.getState();
        ok(stRelock.slowFactor === 1 && stRelock.phaseLocked === true, 're-locks smoothly below 1650 rpm: ' + JSON.stringify({ f: stRelock.slowFactor, lock: stRelock.phaseLocked }));

        // 3-turbo and 4-turbo (Bugatti Veyron quad-turbo) preserve count and render cleanly
        const veyron = fullCat.find((e) => e.id === 'bugatti-veyron-w16');
        const vCfg = realES.buildConfig(veyron, {}, allLayouts);
        const evQuad = w.EngineView.create();
        evQuad.setConfig(vCfg, veyron, allLayouts);
        evQuad.step(0.016, { rpm: 1200, running: true, crank_deg: 45, turbo_rpm: [60000, 61000, 59000, 60500], boost_kPa: 80, egt_K: 950 }, false);
        evQuad.draw(evCanvas, { rpm: 1200, running: true, crank_deg: 45, turbo_rpm: [60000, 61000, 59000, 60500], boost_kPa: 80, egt_K: 950 }, { reduced: false });
        const i6 = fullCat.find((e) => e.layoutKey === 'i6');
        const triCfg = realES.buildConfig(i6, { induction: [{ type: 'turbo', count: 3, boost_kPa: 110 }] }, allLayouts);
        const evTri = w.EngineView.create();
        evTri.setConfig(triCfg, i6, allLayouts);
        evTri.draw(evCanvas, { rpm: 1200, running: true, crank_deg: 45, turbo_rpm: [70000, 71000, 69000], boost_kPa: 90, egt_K: 950 }, { reduced: false });
        ok(evQuad.getState().model.ind.turboCount === 4 && evTri.getState().model.ind.turboCount === 3,
          'engine view preserves 3- and 4-turbo counts: quad=' + evQuad.getState().model.ind.turboCount + ' tri=' + evTri.getState().model.ind.turboCount);

        // Audio lead: the view draws the angle heard now, crank_deg - 6 * rpm * lead (216 deg here, not a multiple of 720)
        const wrap = (a) => { a %= 720; if (a < 0) a += 720; return a > 360 ? a - 720 : a; };
        const cfg0 = realES.buildConfig(fullCat[0], {}, allLayouts);
        const evLead = w.EngineView.create(), evNoLead = w.EngineView.create(), evNaN = w.EngineView.create();
        for (const v of [evLead, evNoLead, evNaN]) v.setConfig(cfg0, fullCat[0], allLayouts);
        const LEAD = 0.03, shift = 1200 * 6 * LEAD;
        let crL = 100, leadErr = 0, nanErr = 0;
        for (let f = 0; f < 16; f++) {
          const tl = { rpm: 1200, running: true, crank_deg: (f % 2 === 0) ? crL % 720 : (crL - 115.2 + 720) % 720 };
          evLead.step(0.016, tl, false, LEAD); evNoLead.step(0.016, tl, false); evNaN.step(0.016, tl, false, NaN);
          leadErr = Math.max(leadErr, Math.abs(wrap(evNoLead.getState().theta - evLead.getState().theta) - shift));
          nanErr = Math.max(nanErr, Math.abs(wrap(evNoLead.getState().theta - evNaN.getState().theta)));
          crL += 115.2;
        }
        ok(leadErr < 1e-6 && nanErr < 1e-9 && evLead.getState().phaseLocked === true,
          'a 30 ms audio lead at 1200 rpm draws the crank 216 deg behind the sample, NaN lead = 0: err=' + leadErr + ' nanErr=' + nanErr);

        // Configuration change: land on the new engine's first sample, not on the old sample the page still holds
        const evCfg = w.EngineView.create();
        evCfg.setConfig(cfg0, fullCat[0], allLayouts);
        let crC = 300, heldTel = null;
        for (let f = 0; f < 8; f++) { heldTel = { rpm: 1200, running: true, crank_deg: crC % 720 }; evCfg.step(0.016, heldTel, false); crC += 115.2; }
        evCfg.setConfig(realES.buildConfig(fullCat[1], {}, allLayouts), fullCat[1], allLayouts);
        evCfg.step(0.016, heldTel, false);   // the old engine's sample, still in the page for up to ~33 ms
        const newCrank = (evCfg.getState().theta + 300) % 720;
        evCfg.step(0.016, { rpm: 1200, running: true, crank_deg: newCrank }, false);
        const cfgErr = Math.abs(wrap(evCfg.getState().theta - newCrank));
        ok(cfgErr < 1e-9, 'after a configuration change the view lands on the first new sample (no slew): err=' + cfgErr.toFixed(3) + ' deg');

        // Telemetry stops while running: free-run on rpm, unlocked, instead of chasing a frozen anchor
        const evStale = w.EngineView.create();
        evStale.setConfig(cfg0, fullCat[0], allLayouts);
        const frozen = { rpm: 1200, running: true, crank_deg: 100 };
        let thPrev = 0, incErr = 0;
        for (let f = 0; f < 40; f++) {
          evStale.step(0.016, frozen, false);
          const th = evStale.getState().theta;
          if (f >= 30) incErr = Math.max(incErr, Math.abs(wrap(th - thPrev) - 115.2));
          thPrev = th;
        }
        ok(evStale.getState().phaseLocked === false && incErr < 1e-6, 'stale telemetry: view free-runs at rpm, unlocked: locked=' + evStale.getState().phaseLocked + ' incErr=' + incErr);

        // 1 and 2 turbos keep main's drawing (457109a): wheel centres, radius floor 7, stroke widths, hub floor 1.8, intercooler
        const recCanvas = (cw, chh) => {
          const ops = [], stack = []; let tx = 0, ty = 0, lw = 1;
          const g = new Proxy({}, {
            get: (tg, k) => {
              if (k === 'lineWidth') return lw;
              if (k in tg) return tg[k];
              if (k === 'save') return () => stack.push([tx, ty, lw]);
              if (k === 'restore') return () => { const s = stack.pop(); tx = s[0]; ty = s[1]; lw = s[2]; };
              if (k === 'translate') return (a, b) => { tx += a; ty += b; };
              if (k === 'arc') return (ax, ay, r) => ops.push({ op: 'arc', x: tx + ax, y: ty + ay, r });
              if (k === 'stroke') return () => ops.push({ op: 'stroke', lw });
              if (k === 'fillText') return (s, ax, ay) => ops.push({ op: 'text', s: String(s), x: tx + ax, y: ty + ay });
              if (k === 'fillRect') return (ax, ay, rw, rh) => ops.push({ op: 'rect', x: tx + ax, y: ty + ay, w: rw, h: rh });
              if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
              if (k === 'measureText') return (s) => ({ width: String(s || '').length * 6 });
              return () => {};
            },
            set: (tg, k, v) => { if (k === 'lineWidth') lw = v; else tg[k] = v; return true; }
          });
          return { ops, el: { width: 0, height: 0, getBoundingClientRect: () => ({ width: cw, height: chh }), getContext: () => g } };
        };
        w.I18N.setLang('en');
        const twin = fullCat.find((e) => e.induction && e.induction[0] && e.induction[0].type === 'turbo' && e.induction[0].count === 2);
        const single = fullCat.find((e) => e.induction && e.induction[0] && e.induction[0].type === 'turbo' && !(e.induction[0].count >= 2));
        const geo = [];
        let geoBad = '', floorBound = 0;
        for (const [entry, cnt] of [[twin, 2], [single, 1]]) {
          for (const [cw, chh] of [[220, 130], [320, 240]]) {
            const ev2 = w.EngineView.create();
            ev2.setConfig(realES.buildConfig(entry, {}, allLayouts), entry, allLayouts);
            const tt = { rpm: 1500, throttle: 0.6, boost_kPa: 40, egt_K: 950, running: true, turbo_rpm: [95000, 92000] };
            ev2.step(0.016, tt, false);
            const rc = recCanvas(cw, chh);
            ev2.draw(rc.el, tt, { reduced: false });
            const label = w.I18N.t(cnt === 2 ? 'ind.biturbo' : 'ind.turbo').toUpperCase();
            const i0 = rc.ops.findIndex((o) => o.op === 'text' && o.s === label);
            const iK = rc.ops.findIndex((o, i) => i > i0 && o.op === 'text' && o.s === '95k');
            const iR = rc.ops.findIndex((o, i) => i > i0 && o.op === 'rect');
            if (i0 < 0 || iK < 0 || iR < 0) { geoBad = entry.id + ' ' + cw + 'x' + chh + ': turbo block not found'; break; }
            // the box (x, y, w, h) from main's own anchors: label at (x, y), rpm at x + w, intercooler centred on y + 0.58 h
            const bx = rc.ops[i0].x, by = rc.ops[i0].y, bw = rc.ops[iK].x - bx, ic = rc.ops[iR];
            const midY = ic.y + ic.h / 2, bh = (midY - by) / 0.58;
            const r = Math.min(15, Math.max(7, Math.min((bh - 14) * 0.42, (bw - 42) / (cnt === 2 ? 4.8 : 2.8))));
            if (r === 7) floorBound++;
            const want = [], got = [];
            for (let i = 0; i < cnt; i++) {
              const cx = cnt === 2 ? (bx + bw * (i === 0 ? 0.24 : 0.62)) : (bx + bw * 0.34), sl = r * 1.15;
              want.push({ x: cx - sl * 0.65, y: midY, r: r * 0.88 }, { x: cx - sl * 0.65, y: midY, r: Math.max(1.8, r * 0.88 * 0.22) },
                { x: cx + sl * 0.65, y: midY, r: r }, { x: cx + sl * 0.65, y: midY, r: Math.max(1.8, r * 0.22) });
            }
            const icW = Math.min(24, bw * 0.16), icH = Math.max(14, r * 1.6);
            for (let i = i0; i < iR; i++) if (rc.ops[i].op === 'arc') got.push(rc.ops[i]);
            const strokes = rc.ops.slice(i0, iR).filter((o) => o.op === 'stroke').map((o) => o.lw);
            const wantStrokes = [];
            for (let i = 0; i < cnt; i++) { wantStrokes.push(2, 1.5); for (let b = 0; b < 6; b++) wantStrokes.push(1.2); wantStrokes.push(1.5); for (let b = 0; b < 7; b++) wantStrokes.push(1.2); }
            const near = (a, b) => Math.abs(a - b) < 1e-9;
            const arcsOk = got.length === want.length && want.every((o, i) => near(o.x, got[i].x) && near(o.y, got[i].y) && near(o.r, got[i].r));
            const icOk = near(ic.w, icW) && near(ic.h, icH) && near(ic.x, bx + bw - icW - 1) && near(ic.y, midY - icH / 2);
            const lwOk = strokes.length === wantStrokes.length && strokes.every((v, i) => v === wantStrokes[i]);
            geo.push(entry.id + '@' + cw + 'x' + chh + ' r=' + r.toFixed(2));
            if (!(arcsOk && icOk && lwOk)) { geoBad = entry.id + ' ' + cw + 'x' + chh + ': arcs=' + arcsOk + ' ic=' + icOk + ' strokes=' + lwOk + ' ' + JSON.stringify({ got: got.slice(0, 4), want: want.slice(0, 4), strokes }); break; }
          }
          if (geoBad) break;
        }
        ok(geoBad === '' && geo.length === 4 && floorBound > 0, '1- and 2-turbo drawing matches main (floor 7 bound in ' + floorBound + '): ' + geo.join(', ') + ' ' + geoBad);
        w.I18N.setLang('fr');
      }

      // ---- responsive DOM order: wide (>=1080px) has engine before bench; narrow (<1080px) moves bench first and times-panel into bench ----
      {
        const mq = mqs['not all and (min-width: 1080px)'];
        ok(!!mq, 'narrow breakpoint matchMedia registered');
        ok(reg['main'].children[0] === reg['col-engine'] && reg['times-panel'].parentNode === reg['col-engine'], 'wide screen keeps col-engine first and times-panel in col-engine');
        // the tree above is built by this test; the shipped order (no JS, wide Tab order) is index.html's
        const cols = Array.from(html.matchAll(/<section class="col (col-[\w-]+)"/g), (m) => m[1]).join(',');
        ok(cols === 'col-engine,col-bench,col-tune', 'index.html source order is engine column, bench, tune column: ' + cols);
        reg['gas'].focus();
        mq.fire(true);
        ok(reg['main'].children[0] === reg['bench'] && reg['times-panel'].parentNode === reg['bench'] &&
           reg['bench'].children.indexOf(reg['times-panel']) < reg['bench'].children.indexOf(reg['readouts']), 'narrow screen moves bench first and times-panel before readouts');
        ok(doc.activeElement === reg['gas'], 'crossing to narrow preserves activeElement focus');
        mq.fire(false);
        ok(reg['main'].children[0] === reg['col-engine'] && reg['times-panel'].parentNode === reg['col-engine'], 'crossing back to wide restores col-engine first and times-panel in col-engine');
        ok(doc.activeElement === reg['gas'], 'crossing back to wide preserves activeElement focus');
      }

      const child = require('child_process').spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { SELFTEST_LANG: 'en-US' }), encoding: 'utf8' });
      ok(child.status === 0, 'first load with navigator.language en-US shows the English start button: ' + (child.stdout || '') + (child.stderr || ''));
      console.log(fails ? fails + ' assertion(s) failed' : 'assertions: all passed'); process.exit(fails ? 1 : 0); }, 300);
  }, 300);
}, 300);
