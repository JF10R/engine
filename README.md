# Engine Sound Bench

A combustion-engine simulator that runs in the browser and **computes** its sound from physics instead of playing recordings. Pick a real engine, change its hardware, drive the car from a standstill to top speed, and listen to what the model produces.

> **Status: work in progress.** The model is physically based, but its realism has not been validated against recordings yet, and several known defects are open. They are listed under [Known limitations](#known-limitations) and tracked in the [issues](https://github.com/JF10R/engine/issues).

## What it does

- **Sound from a physical model.** Each cylinder is simulated through its cycle (compression, combustion, valve flow). The intake and exhaust are a network of pipes, junctions, chambers and orifices in which pressure waves travel. What comes out of the tailpipe, the intake and the engine block is picked up by a virtual microphone (behind the car, in front, in the cabin) in a room. Nothing is sampled: change the engine and the sound changes because the gas dynamics change.
- **Configuration you can hear.** Cylinder layout and firing order (inline, V, flat, W16, cross-plane or flat-plane crank), bore and stroke, compression, cam, intake (stock airbox, open, individual throttles), exhaust (stock, sport, straight pipe, open headers), turbochargers and superchargers.
- **A catalogue of 70 real engines** with the vehicle they sit in: road cars, race cars and motorcycles, from a Toyota Camry 2.5 to a Bugatti Veyron, a Porsche 963, a Mazda RX-8 rotary or a Kawasaki Ninja H2. Each entry lists its sources, and every figure without a source is flagged as estimated.
- **Driving.** A vehicle model (mass, manual, automatic, dual-clutch, sequential or single-ratio gearbox, electric motors of a hybrid, motorcycle quickshifter, tyres, drag and downforce, launch control, traction control) takes the car from rest to top speed, with timers for 0-60 mph, 0-100 km/h, the 1/8, 1/4, 1/2 and full mile.
- **Instruments.** Tachometer, manifold pressure, torque and power, and the usual readouts of a test bench.

## Run it

Live demo: <https://jf10r.github.io/engine/> (same work-in-progress state as this repository).

To run it locally, there is no build step and no dependency. Serve the folder with any static file server and open the page:

```sh
git clone https://github.com/JF10R/engine.git
cd engine
python -m http.server 8765
# then open http://127.0.0.1:8765/
```

Press the start button: browsers only allow audio after a user action. Developed and checked in Chrome. The sound runs in an AudioWorklet at 48 kHz, with a slower fallback on the main thread.

The page is in English or French: the EN | FR switch is in the header, and the first visit follows the browser language.

## Tests

Node 22 or later, no packages to install.

```sh
node --test "test/core/*.test.js"                 # kernel unit tests
node --test test/acceptance/gates.test.js         # sound: spectrum, level, stability, real-time cost
node --test test/acceptance/induction.test.js     # turbochargers and superchargers
node --test test/acceptance/drive.test.js         # vehicle, gearboxes, launch, gear-change sound
node --test test/acceptance/idle.test.js          # every engine: idle, blip return, tip-in (issue #9)
node --test test/acceptance/instruments.test.js   # readouts
node test/acceptance/data.test.js                 # catalogue schema and consistency
node test/acceptance/catalogue.test.js            # every engine against its rated figures
node src/ui/dom-selftest.js                       # page logic, without a browser
node --test "test/tools/*.test.js"                # recording comparison tool and WAV reader
node --test test/lib/bundle.test.js               # library bundle: API, parity with the kernel, host
```

State on 2026-12-20:

| Suite | Result |
|---|---|
| `test/core` | 85 pass, 3 to do |
| `gates` | 33 pass, 2 fail (`3d`, `3e`), 1 to do |
| `induction` | 16 of 16 |
| `drive` | 22 pass, 1 fail (`8p`) |
| `idle` | 2 of 2 |
| `instruments` | 8 of 8 |
| `data` | 5 of 5 |
| `catalogue` | red, 2 known lines |
| `dom-selftest` | passes |
| `test/tools` | 7 of 7 |
| `test/lib` | 7 of 7 |

The red tests are kept red on purpose: each one encodes a known defect and is referenced from its issue. Please do not loosen a bound to make one pass.

## Command-line tools

```sh
node tools/dyno.js <engine-id> [--exhaust stock|sport|straight|open] [--step 500]
node tools/render.js <engine-id> [--scenario rev|pull|hold] [--rpm 3000] [--exhaust straight] [--mic rear] [--out out/name.wav]
node tools/fit-breath.js [--out file] [engine-id ...]
```

- `dyno.js` prints a full-throttle sweep next to the manufacturer's figures.
- `render.js` writes a WAV file, for listening outside the page and for A/B pairs.
- `fit-breath.js` fits one valve-flow coefficient per engine so that it makes its rated power, and writes `data/breath.js`.

Engine ids are the `id` fields of `data/engines.js`, for example `toyota-camry-a25a` or `kawasaki-ninja-h2`.

## How it is built

```
index.html, src/ui/     the page: engine picker, spec sheet, gauges, tuning panel
src/audio/              audio host (AudioWorklet with fallbacks) and a stub kernel for UI tests
src/core/               the simulation kernel: plain scripts, no dependency, runs in the browser and in Node
data/                   cylinder layouts, engines, vehicles, fitted valve-flow coefficients
tools/                  command-line dyno, WAV renderer, fit
test/                   unit tests (test/core) and acceptance suites (test/acceptance)
docs/                   design contract and physics notes (in French for now), working reports
```

Inside the kernel, one audio sample goes through these steps:

| File | Role |
|---|---|
| `config.js` | turns a catalogue entry and a tune into dimensions: valves, cam, pipe lengths, exhaust line |
| `engine.js` | builds the acoustic network and the cylinder state from that configuration |
| `sim.js` | steps the crank, the cylinders, the valves and the engine controls (idle, limiter, fuel cut) |
| `net.js`, `orifice.js` | pressure waves in pipes, junctions, volumes; compressible flow through valves and throttles |
| `induction.js` | turbocharger (compressor, turbine, shaft, wastegate, whistle) and crank-driven blowers |
| `vehicle.js` | clutch or torque converter, gearbox, tyres, body, launch and traction control |
| `mix.js` | radiation of exhaust, intake and mechanical noise, microphone, room, output level |

`docs/PHYSIQUE.md` holds the equations and `docs/CONTRAT.md` the interfaces between the parts.

## Use it as a library

The simulator also ships as one file, `engine-sound.js`, with no dependency. Get it from the GitHub releases (pushing a `vX.Y.Z` tag builds and attaches it: `.github/workflows/release.yml`), or build it with `node tools/build-lib.js` (writes `dist/engine-sound.js`). After a build, `examples/library.html` is a minimal page that uses it.

```html
<script src="engine-sound.js"></script>
<script>
  var host = EngineSound.createHost({ onTelemetry: function (t) { console.log(t.rpm); } });
  host.setConfig(EngineSound.config('toyota-camry-a25a'));
  host.setControls({ engineOn: true, loadMode: 'neutral', pedal: 0.4 });
  document.querySelector('button').onclick = function () { host.start(); };   // audio needs a user gesture
</script>
```

With Node, `const EngineSound = require('./engine-sound.js')` gives the same object; `EngineSound.kernel.createSim(cfg, { sampleRate: 48000, seed: 1 })` renders samples offline.

- `version`: string.
- `kernel`: the simulator (`buildConfig`, `calibrate`, `createSim`, ...).
- `layouts`: the firing layouts, by key.
- `engines`: the catalogue, an array of engine specs.
- `vehicles`: the vehicle of each engine, by engine id.
- `spec(id)`: a catalogue entry with its vehicle and breath; throws `unknown engine: <id>`.
- `config(specOrId, tune)`: the simulator config for a catalogue id or your own spec object. The first call for an engine calibrates it (0.2 to 0.6 s); the result is kept per id, or per spec object.
- `createHost(opts)`: the browser audio host (`start`, `setConfig`, `setControls`, `setVolume`, `close`).

Controls and telemetry fields are in [docs/CONTRAT.md](docs/CONTRAT.md).

Limits: the model is not validated against real engines. Audio starts only after a user gesture. Copy the file into your static folder and load it with a script tag, not through a bundler or a minifier: the audio worklet is rebuilt from the source text of the kernel functions (`host.getPath()` tells which audio path is live). There is no ESM `import` build.

## Known limitations

- **Realism is not validated.** No test compares the output with a recording of a real engine yet ([#16](https://github.com/JF10R/engine/issues/16)). Most recent changes have not been judged by ear.
- **Motorcycle gear changes.** Downshifts on the brake still make the level jump, by up to 8 dB on the Ninja H2 and the R1 (gate `8p` fails) ([#1](https://github.com/JF10R/engine/issues/1), [#2](https://github.com/JF10R/engine/issues/2)).
- **The stock exhaust is too quiet and hissy**, and every car gets the same one, so an economy saloon is as loud as a sports car (gates `3d` and `3e` fail). A rework exists but is not merged: with it the gear-change gates fail ([#3](https://github.com/JF10R/engine/issues/3), [#4](https://github.com/JF10R/engine/issues/4), [#5](https://github.com/JF10R/engine/issues/5)).
- **High rpm.** The pipe model adds pressure waves linearly, which stops being valid for the strong pulses of an engine above about 10 000 rpm or under boost. High-revving engines also fall short of their rated power: two superbikes miss it by 11 and 17 %, and two Formula 1 engines are parked outside the catalogue for that reason ([#6](https://github.com/JF10R/engine/issues/6), [#7](https://github.com/JF10R/engine/issues/7)).
- **Boosted engines.** A torque ceiling holds a stock boosted engine to its rated torque; how its boost varies with engine speed is not checked against any source ([#8](https://github.com/JF10R/engine/issues/8)). On a gear change with the pedal lifted the turbos lose most of their speed (Huayra: 112 000 to 41 000 rpm in 0.35 s) and the boost takes about 0.4 s to return; this is not checked against a real car.
- **Sequential and four-turbo engines** (Chiron, Veyron, Supra): staging speeds, shaft-speed spread and whistle are estimates ([#10](https://github.com/JF10R/engine/issues/10)).
- **Idle** is held on every engine, the Agera RS on a raised one; motorcycles use a default crank inertia ([#9](https://github.com/JF10R/engine/issues/9)).
- **Rotary engines.** Only the RX-8 is in the catalogue. The 787B and the RX-7 are parked: the first is 12 % short of its power, the second does not hold its idle. The rotary constants are estimates ([#23](https://github.com/JF10R/engine/issues/23)).
- **Hybrid.** The Regera tops out at 384 km/h for 400 and its electric figures are estimates; the Gemera is not entered ([#24](https://github.com/JF10R/engine/issues/24)).
- **Gearboxes.** Motorcycle ratios and every car's shift speeds are estimates ([#12](https://github.com/JF10R/engine/issues/12), [#21](https://github.com/JF10R/engine/issues/21)). On a fast arrival at the rev limiter the engine speed still dips by 100 to 200 rpm ([#22](https://github.com/JF10R/engine/issues/22)).

Also open: the character of the Ninja H2 ([#11](https://github.com/JF10R/engine/issues/11)), aftermarket tuning ([#13](https://github.com/JF10R/engine/issues/13)) and catalogue gaps ([#14](https://github.com/JF10R/engine/issues/14)).

## Data and accuracy

Engine and vehicle figures come from public sources listed in each entry. Where no source was found the value is an estimate and is flagged as such in the entry's `estimated` list. Do not treat the catalogue as reference data.

This project is not affiliated with any vehicle manufacturer. Makes and model names are used only to identify the engines being simulated and belong to their owners.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run the suites above and say which lines changed. Commit messages follow `<type>(<scope>): <subject>` with the types `feat`, `fix`, `docs`, `style`, `refactor`, `test` and `chore`.

## License

[MIT](LICENSE)
