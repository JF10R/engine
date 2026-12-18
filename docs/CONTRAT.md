# Project contract (lead, 2026-12-16)

In-browser combustion engine simulator. The sound is an output of the physical model, not an rpm-driven synthesizer.
Equations: `docs/PHYSIQUE.md`. This file defines the interfaces, file ownership, and acceptance checks.

## 1. Common rules

- Zero dependencies, zero build step. The page opens by double-click (`file://`), over `http://`, and inside a claude.ai artifact.
- Classic scripts, no ES modules. Each file in `src/core/` defines ONE global function `esXxx(ES)` that attaches its members to `ES`,
  followed by `if (typeof module !== 'undefined') module.exports = esXxx;`.
- An `esXxx` function reads nothing outside itself except `ES` and language globals: its source (`toString`) is sent verbatim to the AudioWorklet.
- Seeded randomness only (`ES.rng(seed)`), never `Math.random` in the kernel: two identical renders produce identical samples.
- Zero allocations in `sim.process()`.
- Identifiers, code comments, error messages, and design documents are in English; the UI supports English and French (`src/ui/i18n.js`).
- Tests: `node --test "test/**/*.test.js"` directly (a bare directory is not accepted by Node 24) (no npm script: `cmd` has an empty PATH on this machine).
- No git operations by subagents: each contributor writes only in their assigned files (§2).

## 2. File ownership

| Who | Files |
|---|---|
| Lead | `docs/**`, `tools/**`, `test/acceptance/**`, first version of `data/layouts.js` |
| Kernel (K) | `src/core/**`, `test/core/**`, except the vehicle files |
| Vehicle (V) | `src/core/vehicle.js`, `test/core/vehicle.test.js`, `docs/rapports/vehicule.md`; K wires it in `config.js`, `sim.js`, and `index.js` |
| Page (U) | `index.html`, `src/ui/**`, `src/audio/**` |
| Layout research (R1) | `data/layouts.js` (after lead), `docs/recherche/architectures.md` |
| Catalog research (R2) | `data/engines.js`, `data/vehicles.js`, `docs/recherche/catalogue.md`, `docs/recherche/vehicules.md` |

## 3. Data

### 3.1 `data/layouts.js` — `var ENGINE_LAYOUTS = { [key]: row }`

```js
'f4': { label: '4 à plat (boxer)', labelEn: 'flat-4 (boxer)', layout: 'F', cylinders: 4, bankAngle: 180,
        fire: [0, 360, 180, 540],   // crank angle (deg, 0..720) at which cylinder 1..n fires
        bank: [0, 1, 0, 1],         // bank of cylinder 1..n (0 or 1)
        order: '1-3-2-4', note: '…', source: 'https://…' }
```
`layout`: `I` inline, `V`, `F` flat, `VR`, `W`, `R` Wankel rotary (`cycleDeg: 1080`, `fire` on `0..360`). Keys include `i2-360 i2-180 i2-270 v2-90 v2-45 f2 i3 i4 i4-cross f4 i5 i6 v6-60 v6-90-even v6-90-odd vr6 f6 v8-cross v8-flat v10-72 v10-90-odd v12-60 f12 w16 r2 r3 r4`.

### 3.2 `data/engines.js` — `var ENGINE_CATALOG = [spec, …]`

```js
{ id: 'kia-stinger-33t', make: 'Kia', model: 'Stinger GT', years: '2018-2023', code: 'Lambda II T-GDi',
  label: 'Kia Stinger GT 3.3T · V6 biturbo',
  labelEn: 'Kia Stinger GT 3.3T · V6 twin-turbo',
  layoutKey: 'v6-60', cylinders: 6, bore: 92.0, stroke: 83.8, compression: 10.0, displacement_cc: 3342,
  valvesPerCyl: 4, vvt: true, fuel: 'gasoline',            // or 'diesel'
  // For Wankel rotary layouts ('r2' | 'r3' | 'r4'), omit bore/stroke/valvesPerCyl and provide:
  // rotary: { rotors: 2|3|4, R_mm: 105, e_mm: 15, width_mm: 80, ports: 'peripheral'|'side-peripheral'|'side' }
  // `ports` picks one estimated port set (list 'rotary.ports' in `estimated`). Catalogue: the RX-8 (`side`) only; the 787B (`peripheral`)
  // and RX-7 (`side-peripheral`) are parked in data/parked/rotary.js. Modelled and not: PHYSIQUE.md §6b
  breath: 1,                                               // optional, 0.5 to 1.6: valve-flow coefficient fitted to the rated power (data/breath.js)
  throttles: 'individual',                                 // optional: one throttle per cylinder as stock (sport bikes, S54, S85, LFA, RB26); absent = single throttle
  inertia_kgm2: 0.025,                                     // optional, 0.005 to 2: crank, flywheel and clutch inertia at the crank; absent = estimated from the displacement
  injection: 'direct',                                     // 'port' | 'direct' | 'dual'
  idle: 700, redline: 6500, position: 'front',             // 'front' | 'mid' | 'rear'
  induction: [{ type: 'turbo', count: 2, arrangement: 'parallel', boost_kPa: 90 }],   // [] = naturally aspirated
  // arrangement: 'single' | 'twin-scroll' | 'parallel' | 'sequential' (twin-scroll simulated as single; sequential: 2 or 4 turbos, optional stage_rpm)
  // or { type: 'supercharger', kind: 'roots' | 'twinscrew' | 'centrifugal', boost_kPa: 80 }
  exhaust: { layout: 'dual', headers: 'log', crossover: 'none' },   // layout: single|dual ; headers: log|equal|unequal|tri-y ; crossover: none|h|x
  firingOrder: '1-2-3-4-5-6',
  rated: { power_kW: 272, power_rpm: 6000, torque_Nm: 510, torque_rpm: 1300 },
  sources: ['https://…'],
  estimated: ['idle', 'boost_kPa', 'exhaust'] }            // fields the cited sources do not confirm; a name or a dotted path ('rated.power_rpm')
```
`estimated` means "not confirmed by the cited source", not "invented": the page marks it "unverified" ("non vérifié" in French).
If `boost_kPa` is in `estimated`, the kernel derives the target boost from rated torque (`PHYSIQUE.md` §11).
When the maker publishes no torque, `rated` carries `torque_unpublished: '<the reason>'` in place of `torque_Nm` and `torque_rpm`; the kernel then takes its reference from the rated power (`PHYSIQUE.md` §11.1).
Both files end with `if (typeof module !== 'undefined') module.exports = …;`.

### 3.3 Tuning (`tune`) — any absent or `null` field keeps the catalog value

```js
{ layoutKey: null,                       // another key with the same cylinder count
  bore: null, stroke: null, compression: null, redline: null, idle: null,
  cam: { duration: 0, overlap: 0 },      // deg added: duration -20..+60, overlap -20..+40
  ignition: { advance: 0, pops: false }, // deg -10..+10; pops = overrun pops
  intake: 'stock',                       // 'stock' | 'open' | 'itb'
  induction: null,                       // null = catalog; [] = naturally aspirated; else list:
                                         // { type:'turbo', count:1..4, arrangement:'single'|'parallel'|'sequential', boost_kPa, size:0..1, stage_rpm?, bov:'recirc'|'atmo'|'none' }
                                         // { type:'supercharger', kind:'roots'|'twinscrew'|'centrifugal', boost_kPa, driveRatio?, blades?, splitter?, bov? }  exhaust: { variant: 'stock',           // 'stock' | 'sport' | 'straight' | 'open'
             headers: null, crossover: null, layout: null, diameterScale: 1 },
  vehicle: { mass_kg: null, final: null, ratios: null, gearboxType: null, tire: null, cd: null, frontalArea_m2: null,
             grip: null, drive: null, limiter: true } }   // limiter false = speed limiter removed
```

### 3.4 `data/vehicles.js` — `var VEHICLE_CATALOG = { [engine id]: vehicle }` (stage 1b)

```js
'kia-stinger-33t': {
  mass_kg: 1855,                         // curb mass; the kernel adds a 75 kg driver
  drive: 'rwd',                          // 'fwd' | 'rwd' | 'awd'
  weightFront: 0.52, wheelbase_m: 2.905, cgHeight_m: 0.52,
  gearbox: { type: 'auto',               // 'manual' | 'auto' (torque converter) | 'dct' | 'sequential' (dog-ring race box) | 'direct' (one ratio, hydraulic coupling)
             ratios: [3.665, 2.396, 1.610, 1.190, 1.000, 0.826, 0.643, 0.556], final: 3.538 },   // motorcycle: final = primary × sprockets; 'direct': the first ratio only, never shifts
                                         // gearbox.quickshift: 'up' | 'updown', optional, manual boxes only (sport bikes): clutchless shifts, docs/PHYSIQUE.md §16; 'sequential' implies 'updown'
                                         // rideByWire: true | false, optional (absent = false): the quickshifter dips the throttle on an upshift, §16
                                         // electric: { maxPower_kW, maxTorque_Nm, maxSpeed_kmh? }, optional (absent = no motor): all motors lumped as one torque at the driven wheels, §16
  tire: '255/35R19',                     // driven wheels
  grip: 'street',                        // 'street' | 'sport' | 'track' | 'slick'
  cd: 0.30, frontalArea_m2: 2.30,        // with wings, if any
                                         // downforce_m2: Cl·A, optional, 0..8 (absent = 0); aeroFront: its share on the front axle, optional, 0..1 (absent = weightFront)
  limiter_kmh: 270,                      // null = none
  rated: { zeroTo100_s: 4.9, topSpeed_kmh: 270 },
  sources: ['https://…'], estimated: ['cgHeight_m', 'frontalArea_m2'] }
```
The vehicle is the one named by the engine's source (same trim, same gearbox). The caller attaches it to the engine: `spec.vehicle = VEHICLE_CATALOG[spec.id]`.
Without `spec.vehicle`, `buildConfig` falls back to a generic sedan (1500 kg, FWD, 6-speed manual) so `drive` mode always works.

## 4. Kernel API (`ES = esLoad()`)

```js
cfg = ES.buildConfig(spec, tune, ENGINE_LAYOUTS)  // pure; plain JSON-able object; throws Error with a clear message on invalid input
cal = ES.calibrate(spec, ENGINE_LAYOUTS)          // { refGain, refLevel }; deterministic; the caller merges it: Object.assign(cfg, cal)
sim = ES.createSim(cfg, { sampleRate, seed, warm })  // warm: true = turbos already spinning at the boost target (PHYSIQUE §11)
sim.setControls(partial)                          // see below; merges
sim.process(outL, outR)                           // Float32Array, same length; fills both
sim.reconfigure(cfg)                              // keeps crank, thermal, and turbo state; fades 30 ms out / 60 ms in
t = sim.telemetry()                               // reused plain object
```
Controls: `{ pedal: 0..1, engineOn: bool, loadMode: 'neutral'|'hold'|'gear', holdRpm, gear: 2|3|4, mic: 'rear'|'front'|'cabin'|'chase', room: 'open'|'garage'|'tunnel', dynamics: 0..0.7, volume: 0..1 }`.
Stage 1b additions: `loadMode: 'drive'`, `brake: 0..1`, `shiftMode: 'auto'|'manual'`, `gearReq: 0..n` (0 = neutral, read in `manual`), `tcs: bool` (true by default), `runReset: integer` (any change resets the car to standstill and clears timers), `launch: bool` (false by default; arms launch control if `cfg.vehicle.launchControl` exists, ignored otherwise).
Stage 1b telemetry additions: `speed_kmh, gear (0 = neutral), gearCount, clutch: 0..1, slip, accel_g, distance_m, shifting, tcsActive, speedLimited, launchActive, run` (`launchActive`: launch control is holding rpm). `reconfigure` preserves speed, gear, and timers.

Timer `run` (every field is 0 until reached): `{ armed, rolling_kmh, t_s, t60mph_s, t100_s, t200_s, t18mile_s, v18mile_kmh, t14mile_s, v14mile_kmh, t12mile_s, v12mile_kmh, t1mile_s, v1mile_kmh, vmax_kmh }`.
- `armed`: the car is at rest (under 0.5 km/h) or creeping from rest with no throttle (under 10 km/h, pedal under 5%). Previous run results remain displayed.
- Start: the first instant, while armed, that pedal crosses 20% with brake under 10%: either when flooring the throttle, or on brake release if throttle was already held. At that instant results and distance reset to zero; `rolling_kmh` records the starting speed (0 for a standing start).
- `t_s` runs until the car returns to rest. Distances: 201.168 m, 402.336 m, 804.672 m, 1609.344 m; `v…_kmh` is the trap speed at crossing. `t60mph_s`: 96.56 km/h.
- `spec.vehicle.launchControl: { rpm }` (absent = the car has none); rules in `docs/PHYSIQUE.md` §16.

Additional telemetry: `spl_dB` (physical level at the mic). Stage 2: `blower_rpm` (0 without a supercharger); `turbo_rpm` has one entry per turbo, empty until stage 2 is wired.
`cfg.vehicle` exists if and only if the kernel supports driving: the page uses it to enable Drive mode.
`ES.features = { induction: bool, drive: bool }`: what this kernel actually simulates. While `induction` is false, the `induction` array is accepted and ignored, and the page states this clearly on the Forced induction group and on boosted engine spec sheets. No silent control without a label.
`cfg.induction` carries the values resolved by the kernel (`size`, `boost_kPa`): the page displays those.
Telemetry: `{ rpm, crank_deg, pedal, throttle, map_kPa, boost_kPa, torque_Nm, power_kW, airflow_gps, lambda, egt_K, ve, residual, pmax_bar, backpressure_kPa, turbo_rpm: [], fuelCut, limiter, running, stemRms: { exhaust, intake, mech } }`. `crank_deg`: crank angle in degrees, `0 <= crank_deg < 720`; 0 = cylinder 1 at firing top dead centre (cylinder i fires at `cfg.fire[i]`, `fire[0] = 0`). Like every field, it is the state after the last sample of the last block `process` rendered. `torque_Nm` and `power_kW`: averaged over 720°.

Loading: `src/core/index.js` defines `var ES_PARTS = [esConst, …]` (load order) and `function esLoad() { const ES = {}; for (const f of ES_PARTS) f(ES); return ES; }`.
In Node, `require('./src/core/index.js')` returns an already-loaded `ES`.

## 4b. Vehicle module (`src/core/vehicle.js`, part `esVehicle(ES)`)

No sound, no dependency on the rest of the kernel: tested standalone with a fake engine (a torque curve).
```js
vcfg = ES.buildVehicle(spec, tune)   // pure, plain JSON-able; spec.vehicle or the generic sedan; applies tune.vehicle; throws a clear Error
rpm = ES.upshiftRpm(vcfg, pedal)     // pure: the automatic upshift speed decide() uses (PHYSIQUE.md §16)
veh = ES.createVehicle(vcfg)
veh.setControls(partial)             // { pedal, brake, shiftMode, gearReq, tcs, runReset, launch }
out = veh.step(dt, omega_e, T_net)   // every sample; omega_e crank speed (rad/s); T_net = indicated − friction torque (N·m)
// out, a reused object: { T_clutch,          // N·m taken from the crank: the caller integrates J_e·dω_e/dt = T_net − T_clutch
//                         pedalScale,        // 0..1, multiplies the driver's pedal (traction control, governor, manual-shift lift)
//                                            // the kernel reads pedal × pedalScale under 0.02 as a driver lift (decel fuel cut, pops, idle air):
//                                            // only a real lift (manual shift) may go there; traction control and governor stay at 0.03 or more
//                         pedalMin,          // 0..1, floor on the pedal (downshift blip)
//                         ignCut,            // true: no ignition this cycle (shift cut, launch limiter)
//                         retard_deg,        // ignition retard requested (automatic shift)
//                         revHold }          // true: the rev governor cuts the pedal by more than 1 %, above or below its hold point (telemetry `limiter`, with the full cut)
veh.telemetry(t)                     // writes the stage 1b fields of §4 into t
veh.reconfigure(vcfg)                // keeps speed, gear (clamped), and timers
```
`cfg.vehicle = ES.buildVehicle(spec, tune)` in `buildConfig`; `sim` calls `step` when `loadMode` is `'drive'`.

## 5. Audio host (`src/audio/host.js`)

- AudioWorklet source: `ES_PARTS.map(String).join('\n')`, then `var ES_PARTS=[names]`, `esLoad`, then the bootstrap. Try `Blob`, then `data:`, then fall back to the main thread (scheduled buffers).
- Messages to the worklet: `{ type: 'config', cfg }`, `{ type: 'controls', … }`. To the page: `{ type: 'telemetry', … }` at 30 Hz.
- The host adds `audio_t` to each telemetry message: the `AudioContext` time (s) at which the telemetry's sample (the last one rendered) ends on the render timeline (worklet: block start `currentTime` + block length; main thread: end of the last scheduled chunk). `host.audioLead(audio_t)` gives the seconds until it is heard (`audio_t − ctx.currentTime + baseLatency + outputLatency`; 0 when unknown); the engine view draws `crank_deg − 6 · rpm · lead`.
- `AudioContext` created on click only. No download button.
- Placeholder core: `src/audio/stub-core.js` exposes the same `ES_PARTS` and `esLoad`, with the same API.

## 6. Sound level

Reference gain comes from `ES.calibrate`: the stock catalog engine on straight pipe, placed at −15 dBFS. It does not change with tuning or exhaust variant.
`dynamics = 0` preserves full physical spreads (a stock exhaust is then 20 to 35 dB lower, hence quiet). `dynamics > 0` scales every dB spread by `(1 − dynamics)` without ever reversing order. `spl_dB` in telemetry reports the physical level.
No combination of variant, mic, and location clips at `volume 1`.

## 7. Acceptance checks (lead, `node --test "test/acceptance/*.test.js"`)

1. Stability: random settings, finite outputs, |sample| ≤ 1.
2. Operating points: idle held, torque and power within ±20% of rated, plausible pressures and temperatures.
3. Fixed-rpm order spectrum: matches the firing cadence of each layout.
4. Sensitivity matrix: every exposed control moves at least one measurement in the expected direction. No dead selectors.
5. Real-time performance: measured cost of the largest engine.
8. Driving (1b, `drive.test.js`): engine speed and road speed tied by gear ratio; 0–100 km/h and top speed against a quasi-static integration of the kernel torque curve, then against rated figures (naturally aspirated engines); traction, speed limiter, shifts, stall-free launch; `reconfigure` at full throttle preserves speed and gear.
9. Forced induction (stage 2, `induction.test.js`): boost builds, holds its target, and produces torque; spool lag; whistle tied to the turbo shaft rather than the crank; supercharger tied to the crank; audible blow-off valve.
