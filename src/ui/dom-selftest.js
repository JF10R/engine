// Node smoke test of the page scripts against a tiny fake DOM (not a browser: proves no exceptions on the main paths).
const vm = require('vm'), fs = require('fs');
const reg = {};
class E {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.attrs = {}; this.listeners = {}; this.value = ''; this.checked = false; this.hidden = false; this.className = ''; this.firstChild = null; this.style = {}; this.type = ''; this._cls = new Set();
    this.classList = { toggle: (c, on) => (on ? this._cls.add(c) : this._cls.delete(c)), add: (c) => this._cls.add(c), remove: (c) => this._cls.delete(c), contains: (c) => this._cls.has(c) }; }
  set textContent(v) { this.children = []; this.firstChild = null; this._t = v; } get textContent() { return this._t || ''; }
  setAttribute(k, v) { this.attrs[k] = v; if (k === 'id') reg[v] = this; if (k === 'type') this.type = v; } getAttribute(k) { return this.attrs[k]; } removeAttribute(k) { delete this.attrs[k]; }
  appendChild(c) { this.children.push(c); if (!this.firstChild) this.firstChild = c; c.parentNode = this; return c; }
  insertBefore(c, ref) { this.children.push(c); c.parentNode = this; return c; }
  addEventListener(t, f) { (this.listeners[t] = this.listeners[t] || []).push(f); }
  fire(t, ev) { (this.listeners[t] || []).forEach((f) => f(Object.assign({ target: this, preventDefault() {}, pointerId: 1 }, ev))); }
  getBoundingClientRect() { return { width: 320, height: 240 }; } setPointerCapture() {} select() {} focus() { doc.activeElement = this; } blur() { if (doc.activeElement === this) doc.activeElement = null; }
  getContext() { return new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } }); }
  get width() { return this._w || 300; } set width(v) { this._w = v; } get height() { return this._h || 150; } set height(v) { this._h = v; }
  observe() {}
}
const html = fs.readFileSync('index.html', 'utf8');
for (const m of html.matchAll(/id="([^"]+)"/g)) { const e = new E('div'); e.attrs.id = m[1]; reg[m[1]] = e; }
reg['pedal-hold'].value = '0'; reg['volume'].value = '60';
// static ids are plain DIVs: mirror the picker markup (text field, closed panel, aria-expanded)
reg['engine-input'].tagName = 'INPUT'; reg['engine-input'].type = 'text'; reg['engine-panel'].hidden = true;
reg['engine-pick'].attrs['aria-expanded'] = 'false'; reg['engine-input'].attrs['aria-expanded'] = 'false';
for (const id of ['engine-pick', 'engine-panel']) reg[id].parentNode = reg['engine-picker']; for (const id of ['engine-input', 'engine-list']) reg[id].parentNode = reg['engine-panel'];
let scrolls = 0; reg['h-bench'].scrollIntoView = () => { scrolls++; };
const rafs = [];
const doc = { readyState: 'complete', hidden: false, createElement: (t) => new E(t), createTextNode: (t) => ({ nodeType: 3, nodeValue: t }), getElementById: (id) => reg[id] || null,
  addEventListener(t, f) { (this.l = this.l || {})[t] = f; }, documentElement: {}, fonts: { ready: Promise.resolve() } };
const w = { document: doc, console, Promise, setTimeout, clearTimeout, setInterval, clearInterval, Float32Array, Math, JSON, Array, Object, String, Number, isFinite, parseFloat, parseInt, RegExp, Error,
  getComputedStyle: () => ({ getPropertyValue: () => '' }), requestAnimationFrame: (f) => rafs.push(f), devicePixelRatio: 1,
  matchMedia: () => ({ matches: false }), localStorage: { getItem: () => null, setItem() {} }, addEventListener() {}, encodeURIComponent, URL, Blob };
w.window = w; vm.createContext(w);
function load(f) { vm.runInContext(fs.readFileSync(f, 'utf8').replace(/if \(typeof module[^\n]*/, ''), w, { filename: f }); }
['data/layouts.js', 'src/ui/sample-engines.js', 'src/ui/test-vehicles.js', 'src/audio/stub-core.js', 'src/audio/host.js', 'src/ui/gauges.js'].forEach(load);
// Spy on the host: keep the telemetry callback (to inject contract telemetry) and every control sent.
let telCb = null; const sent = [];
const realHost = w.createEngineHost;
w.createEngineHost = (o) => { telCb = o.onTelemetry; const h = realHost(o), sc = h.setControls; h.setControls = (p) => { sent.push(p); return sc(p); }; return h; };
// race-like entry (idle 2500, redline 14 000): the tuning sliders must not clamp it
w.SAMPLE_ENGINES.push(Object.assign({}, w.SAMPLE_ENGINES[0], { id: 'test-course', make: 'Test', model: 'Course', code: 'T-14', label: 'Course test · 4 en ligne 2,0 L', layoutKey: 'i4', cylinders: 4, displacement_cc: 1998, induction: [], idle: 2500, redline: 14000 }));
const NCAT = w.SAMPLE_ENGINES.length;
load('src/ui/app.js');
let fails = 0;
function ok(c, msg) { if (!c) { fails++; console.log('FAIL:', msg); } }
const N = ' ', lastSent = (k) => { for (let i = sent.length - 1; i >= 0; i--) if (k in sent[i]) return sent[i][k]; };
function feed(extra) { telCb(Object.assign({ rpm: 3000, map_kPa: 90, torque_Nm: 300, power_kW: 90, lambda: 1, egt_K: 900, turbo_rpm: [], boost_kPa: 0, running: true }, extra)); }
const run = (n) => { for (let i = 0; i < n; i++) { const f = rafs.shift(); if (f) f(i * 16); } };
run(3);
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
  I.value = ''; I.fire('input'); I.fire('keydown', { key: 'ArrowDown' }); I.fire('keydown', { key: 'ArrowDown' }); I.fire('keydown', { key: 'ArrowUp' });
  ok(A(I, 'aria-activedescendant') === 'engine-opt-1' && A(reg['engine-opt-0'], 'aria-selected') === 'false', 'arrows move the active row: ' + A(I, 'aria-activedescendant'));
  I.fire('keydown', { key: 'Enter' });
  ok(/Mustang/.test(reg['engine-name'].textContent) && /Mustang/.test(reg['engine-pick-name'].textContent), 'Enter chooses the active row');
  ok(P.hidden === true && doc.activeElement === B && A(B, 'aria-expanded') === 'false' && reg['engine-hint'].textContent === '', 'after a choice: panel closed, focus on the button');
  key('keydown', ' ', 'Space'); run(1);
  ok(pressed() === 'true', 'Space reaches the gas right after a choice');
  key('keyup', ' ', 'Space'); run(1);
  ok(pressed() === 'false', 'gas released on keyup');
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
ok(reg['brake'].hidden === true && reg['drive-console'].hidden === true, 'brake and console hidden outside drive mode');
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
    ok(reg['pedal'].parentNode === reg['drive-console'] && reg['bench'].classList.contains('driving'), 'pedal block moved into the console');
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
    ok(reg['pedal'].parentNode === reg['bench'] && reg['brake'].hidden === true && !reg['bench'].classList.contains('driving'), 'pedal back home outside drive');
    pick('v8');
    ok(lastSent('launch') === false && reg['launch'].checked === false && reg['launch-row'].hidden === true, 'engine change resets launch');
    pick('stinger');
    reg['loadmode-drive'].checked = true; reg['loadmode-drive'].fire('change'); run(2);
    reg['gas'].fire('pointerdown'); run(5);
    reg['start'].fire('click'); run(2);
    setTimeout(() => { run(5); console.log('start text:', reg['start'].textContent, '| path:', reg['audio-path-val'].textContent, '| status:', JSON.stringify(reg['status'].textContent));
      ok(scrolls === 2, 'scroll to console on each entry into drive mode only (2 entries), got ' + scrolls);
      console.log(fails ? fails + ' assertion(s) failed' : 'assertions: all passed'); process.exit(fails ? 1 : 0); }, 300);
  }, 300);
}, 300);
