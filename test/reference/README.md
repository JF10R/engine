# Realism Reference Recordings & Listening Checklist

This directory holds reference recordings, metadata, and the human listening sign-off required by Issue #16 before removing the work-in-progress banner (`window.ES_WIP`).

## Benchmark Cars

Five cars cover the core acoustic architectures:

1. **Toyota Camry 2.5 L** (`toyota-camry-a25a`) — naturally aspirated inline-4
2. **Mercedes C 63 AMG Edition 507** (`mercedes-c63-amg-edition-507`) — naturally aspirated cross-plane V8
3. **Ferrari 458 Italia** (`ferrari-458-italia-f136fb`) — naturally aspirated flat-plane V8
4. **Kia Stinger GT 3.3T** (`kia-stinger-33t`) — twin-turbo V6
5. **Yamaha YZF-R1** (`yamaha-yzf-r1-crossplane`) — cross-plane litre bike

For each car, collect three operating states: **idle**, **full-throttle pull**, and **lift-off**.

## Recording & Licence Requirements

- Format: uncompressed WAV (PCM 16-bit, PCM 24-bit, or IEEE float 32-bit; mono or stereo).
- Licence: only store recordings with a compatible open licence (`CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, or original owner recordings). Do not commit unlicensed clips.
- Naming convention: `<carId>-<scenario>-<mic>.wav` paired with `<carId>-<scenario>-<mic>.json`.

## Metadata JSON Schema

Each `.wav` file must be accompanied by a `.json` file with the same base name:

```json
{
  "carId": "mercedes-c63-amg-edition-507",
  "scenario": "hold",
  "rpm": 3000,
  "pedal": 1,
  "mic": "rear",
  "room": "open",
  "variant": "stock",
  "intake": "stock",
  "dynamics": 0.45,
  "start_s": 0.5,
  "duration_s": 1.5,
  "license": "CC-BY-4.0",
  "source": "https://example.org/recording",
  "notes": "Steady 3000 rpm pull slice, rear bumper mic 1 m."
}
```

- `scenario`: `"hold"` (steady dyno rpm/pedal), `"idle"`, `"pull"`, or `"rev"`.
- `rpm`: engine speed of the recording over its window. Required for `hold` (the simulation is held at it); for `idle` it is the recording's own speed, and without it no order is compared. It must be right to 1.5 % (0.12 / 8: beyond that, order 8 leaves its band).
- `start_s` / `duration_s`: analysis window inside the WAV file (seconds). The file must hold the whole window.
- `sim_start_s`: required for `pull` and `rev`: where the simulated slice starts, in seconds on the scenario clock of `tools/render.js` (2 s of idle, then 0.4 s in gear before the pull). It has nothing to do with `start_s`.
- `mic`: `"rear" | "front" | "cabin" | "chase"`.
- `variant`: `"stock" | "sport" | "straight" | "open"`.

## Running the Order Comparison Tool

Compare a single recording:

```sh
node tools/compare-recording.js test/reference/mercedes-c63-amg-edition-507-hold-rear.wav
```

Or batch-compare every `.wav` + `.json` pair in this folder:

```sh
node tools/compare-recording.js --dir test/reference
```

The tool prints total RMS (dBFS), spectral tilt (1–8 kHz vs 50–500 Hz), spectral centroid, and the level difference (dB, both RMS-normalized and raw) for each engine order.

"The first eight engine orders" means crank orders 0.5 to 8 in steps of 0.5 (16 lines; one order = once per crankshaft turn), so the half orders of a four-stroke (cross-plane V8 burble, idle) are included. Each line sums ±0.12 order around its centre.

- `hold` and `idle`: each signal is analysed at its own speed (the recording at `rpm`, the simulation at the dyno speed or at its own measured idle) and lines are paired by order number.
- `pull` and `rev`: the speed changes over the slice and the tool does not follow it, so it prints no order figure, only level, tilt and centroid.
- The order lines use the last power-of-two block of the window (up to 5.5 s at 48 kHz), tilt and centroid the last 65536 samples at most (1.37 s at 48 kHz), while RMS uses the whole window. The tool refuses a window whose block holds fewer than 17 crank turns (a Hann line spans ±2 bins, which must fit in ±0.12 order): at 700 rpm and 48 kHz, a window of 2.73 s.
- A WAV whose data chunk runs past the end of the file (truncated, or streamed with an unknown size) is read up to its last whole frame, with a warning on stderr.

## Human Listening Checklist (`checklist.json`)

Setup per car: mode `Drive`, shift `Auto`, exhaust `Stock`, mic `Rear`, location `Outdoors`, fixed volume on headphones or speakers with bass.

1. **Idle (10 s)**: steady, right pitch, no hiss on top.
2. **Full-throttle pull (rest to top of 3rd gear)**: note rises smoothly, no bump or hole at upshifts.
3. **Lift-off at speed**: sound drops cleanly without vanishing; overrun quieter than pull.
4. **Braking to stop (`F`)**: downshifts without bangs or holes.
5. **Cabin vs Rear mic**: quieter and warmer inside, not muffled.
6. **Stock vs Straight pipe (`B`)**: clearly louder and rawer, same engine character.
7. **Comparison with real recording**: idle and pull share the real car's character.

`window.ES_WIP` stays `true` until licensed recordings are compared and all five cars pass every step in `checklist.json`.
