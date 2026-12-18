# Kernel physics (lead decision, 2026-12-16)

SI units inside the kernel. `fs`: sample rate (48 000 default, 44 100 accepted), `dt = 1/fs`.
Values marked ⚙ are starting points: tune them to meet the targets in §15 and record every deviation in the report.
All constants live in `ES.K` (`src/core/const.js`).
Stage 1: everything except §11. Stage 2: §11. Stage 1 already provides the nodes where §11 connects.

## 1. Constants

`P0 = 101325`, `T0 = 293.15`, `R = 287`. γ: cold air 1.40; exhaust 1.33; cylinder 1.36 (fresh) to 1.27 (burned), linear in burned fraction. `cv = R/(γ-1)`, `cp = cv + R`.
Gasoline: `q_air = 2.95e6` J per kg of air for λ ≤ 1. Diesel: `LHV = 42.8e6` J/kg, `AFRs = 14.5`.

## 2. Orifice: one function for every restriction

Valves, throttle, turbine, wastegate, catalytic converter, baffles, volume inlets and outlets.
An orifice connects two ports. Port = `(a, Z, T)`: `a` zero-flow absolute pressure, `Z` pressure change per kg/s, `T` temperature.

| Port | a | Z | After solving |
|---|---|---|---|
| Pipe end | `P0 + 2·p_in` | `c/A` | `p_out = p_in − Z·ṁ` if flow leaves the pipe, `p_in + Z·ṁ` if it enters |
| Cylinder | `P` | `dt·γ·R·T/V` | accumulates mass and enthalpy, integrated at end of sample |
| Isothermal volume | `P` | `dt·R·T/V` | accumulates mass |

`orifice(a1, Z1, T1, a2, Z2, T2, CdA)` returns signed `ṁ` (1 to 2). If `a1 < a2`, swap sides and negate the sign. If `CdA < 1e-9`, return 0. Otherwise, upstream side = 1:

```
K  = 0.6847·CdA / sqrt(R·T1)          b = 0.528
u0 = (a2 − b·a1)/(1−b)                u1 = (Z2 + b·Z1)/(1−b)
A  = 1/K² − Z1² + u1²                 B = 2·(a1·Z1 + u0·u1)          C = u0² − a1²
ṁ  = −2·C / (B + sqrt(B² − 4·A·C))                    // subsonic flow, ellipse law
if u0 + u1·ṁ < 0:  ṁ = K·a1 / (1 + K·Z1)              // choked (sonic) flow
```
This is the exact solution to `(ṁ/K)² = P1² − ((P2 − b·P1)/(1−b))²` with `P1 = a1 − Z1·ṁ`, `P2 = a2 + Z2·ṁ`. It is implicit: no oscillation when pressures equalize. Do not replace it with an explicit form.

Turbulence noise: where §13 requests it, multiply `CdA` by `(1 + n·noise)` before the call; the hiss then propagates through the pipes like everything else.

## 3. Pipe: bidirectional waveguide

Two delay lines (A to B, B to A) carrying pressure waves relative to `P0`. `c = sqrt(γ·R·T)`, `Z = c/A`, delay `D = L/c·fs` samples, read with linear interpolation, clamped to `[1.5, size−2]`. Buffers sized for `c = 330`.
Mass flow at a point, A to B: `ṁ = (p⁺ − p⁻)/Z`. Pressure: `p⁺ + p⁻`.
Read losses: gain `exp(−α·L)`, `α = 0.02 + 0.5·f·M/D` per meter, `f = 0.03` ⚙, `M` = 20 ms moving average of `|v|/c` in the pipe (turbulent friction: a flowing pipe resonates less); one-pole low-pass `fc = 9000/(1+L)` Hz ⚙.
Evidence (test at fixed `α = 0.10`, inline-4, straight pipe): off-order energy −9.3 → −24.0 dB with ±1.5% primary spread; largest level jump between adjacent rpms 5.2 → 1.3 dB. Does not cover: the `M` law itself. An absorptive pipe (§10) receives its own values.
`T` comes from §12; `D` tracks its target at most 0.002 sample per sample.
Per-sample order: all nodes read incoming waves, compute, and write outgoing waves; then pipes advance.

## 4. Lossless nodes

N-pipe junction, optional external injection `ṁ_ext`: `p_J = (2·Σ p_in,i/Z_i + ṁ_ext) / Σ(1/Z_i)`, then `p_out,i = p_J − p_in,i`.
Used for the collector, Y, X (4 pipes), H (two 3-pipe junctions joined by a short pipe), and any cross-section change (2 pipes).

Open end of radius `r`: `p_out = −ρ_M·LP1(p_in)` with `fc = c/(2π·r)` and `ρ_M = (1 − M)/(1 + M)`, `M = |ṁ_end|/(ρ·A·c)` smoothed over 20 ms, capped at 0.5: a flowing end reflects less. Outgoing flow `ṁ_end = (p_in − p_out)/Z`. Radiated source: `S = d(ṁ_end)/dt`.

## 5. Isothermal volume

Plenum, airbox, muffler chambers, charge volume. State: mass `m`. `P = m·R·T/V`, `T` prescribed (§9, §12). Connected to the rest only through orifices; a pipe connects via an orifice of `CdA = 0.9·A_pipe`.

## 6. Cylinder

Angle `φ` in crank degrees from firing TDC: 0 expansion, 180 BDC, 360 overlap TDC, 540 BDC, 720.
`V(φ) = Vc + (π·B²/4)·x`, `x = r·(1−cos φ) + l − sqrt(l² − r²·sin² φ)`, `r = S/2`, `Vc = Vd/(CR−1)`. Lookup tables for `V`, `dV/dφ`, and valve `CdA` at 0.25° steps.

State: mass `m`, temperature `T`, burned mass `mb`. `P = m·R·T/V`.

Valves (§2): exhaust between the cylinder and the end of its primary; intake between the end of its runner and the cylinder.
`CdA(φ) = Cd·n·min(π·Dv·L(φ), 0.85·π·Dv²/4)`, `L = Lmax·sin(π·x)^1.5` ⚙ across opening, `Cd` = 0.62 intake, 0.68 exhaust ⚙.

Per-sample balance:
```
m·cv·dT = −P·dV + Σ ṁ_in·(cp·T_in − cv·T)·dt − Σ ṁ_out·R·T·dt + dQ_comb − dQ_wall
dm = Σ ṁ_in·dt − Σ ṁ_out·dt
```
Backflow from exhaust: burned gas, at the port temperature (20 ms moving average of outgoing exhaust).
Backflow into intake: stored in a per-cylinder "bag" (mass, burned fraction); the intake draws it back first, at intake air temperature. This produces the rough idle of aggressive cams.

Wall heat transfer: `h = Cw·3.26·B^−0.2·(P/1000)^0.8·T^−0.55·w^0.8`, `w = 2.28·(2·S·N/60) + 3` m/s, area `π·B²/2 + π·B·x`, `T_wall = 450`, `Cw = 1` ⚙. `h` may be recomputed every 4 samples.

Combustion, decided at intake valve closing for the upcoming cycle:
- `m_air = m − mb`, residuals `xr = mb/m`, load `load = m_air/(ρ0·Vd)` with `ρ0 = P0/(R·T0)`.
- Gasoline: `Q = η·m_air·q_air·min(1, 1/λ)`. Diesel: `m_f = pedal·m_air/(1.25·AFRs)`, `Q = η·m_f·LHV`.
- `η = 0.93 ⚙ · (1 − 0.5·smoothstep(0.25, 0.50, xr))`, full misfire with probability `smoothstep(0.38, 0.55, xr)` ⚙: a real engine holds idle with 20 to 30% residuals.
- Duration `Δθ = 42°·(1 + 2.2·xr)·(0.8 + 0.2·N/3000)·(1 + 0.3·(1−min(load,1)))` ⚙, clamped to [30, 110].
- Wiebe `x(θ) = 1 − exp(−5·((θ−θ0)/Δθ)³)`, `θ0 = CA50 − 0.517·Δθ`. `CA50` comes from §8.
- Cycle-to-cycle variation, `v = clamp(0.08 + 2·xr + 0.25·(1−load), 0, 1.5)` ⚙: `CA50 += 5°·v·g`, `Δθ ×= 1 + 0.12·v·g`, `η ×= 1 + 0.03·v·g`, independent Gaussian `g`.
- Diesel: dual Wiebe, premixed fraction `0.4 − 0.2·pedal` over 6°, remainder over 45°, start at −4°.
- `dQ_comb = Q·dx`. `mb` tracks `x` up to `m` (everything is burned at end of combustion). Without fuel: no `dQ`, `mb` unchanged.

Cylinder indicated torque: `(P − P0)·dV/dθ` per radian.

## 6b. Wankel rotary (`layout: 'R'`, `r2` / `r3` / `r4`)

Dedicated rotary path inside the same 1D wave-guide network (`src/core/geometry.js`, `config.js`, `engine.js`, `sim.js`); piston engines bypass it completely and stay bit-identical.

- **Kinematics and cycle**: Each rotor turns at `1/3` eccentric-shaft speed inside a 2-lobe epitrochoid housing of generating radius `R`, eccentricity `e`, and housing width `b`. One working chamber completes a full 4-phase cycle every `1080°` of eccentric-shaft rotation (`4320` lookup entries at `0.25°` step). Three chambers ride on each rotor at `360°` spacing (`nChambers = 3·N_rotors`), so each rotor fires once per `360°` shaft revolution (`f_fire = N_rotors·N/60`, twice a 4-stroke piston cylinder of the same count).
- **Epitrochoid volume law**: Swept volume per chamber `Vd = 3·√3·e·R·b`, clearance `Vc = Vd/(ε − 1)`:
  ```
  V(θ) = Vc + (Vd/2)·(1 − cos(2θ/3))
  dV/dθ = (Vd/3)·sin(2θ/3)     [m³/rad of eccentric shaft]
  ```
  `θ = 0°` firing TDC, `270°` power BDC, `540°` scavenging TDC, `810°` intake BDC. Nominal displacement is `N_rotors·Vd`; air consumed per `720°` shaft turn is `2·N_rotors·Vd` (used for plenum, throttle, friction, and induction sizing).
- **Port area laws** (no poppet valves): raised-cosine `CdA(θ)` on `0..1080°` (`Cd_in = 0.78`, `Cd_ex = 0.80` ⚙). One port set per car:
  - a **peripheral** port sits on the housing; the three apexes pass it once per `1080°` each, `360°` apart, so it is open to one face for `360° + w` (`w` = port width in shaft degrees, ramps = `w`) and never closed to all three: the closing ramp of one face is the opening ramp of the next, their areas sum to the full port.
  - a **side** port can be shorter than `360°` and serves one face at a time.
  - `peripheral` (787B, parked): exhaust `192.5°–587.5°`, intake `482.5°–877.5°` (`w = 35°` ⚙, centres `390°` and `680°` ⚙, no R26B timing found).
  - `side-peripheral` (RX-7 13B-REW, parked): peripheral exhaust `195°–588°` (75° BBDC to 48° ATDC, so `w = 33°`), side primary intake `585°–860°` (45° ATDC to 50° ABDC), from a 13B-REW build article (motoiq.com); the secondary intake port is not modelled.
  - `side` (RX-8 Renesis, high power): intake `543°–875°` (primary, 3° ATDC to 65° ABDC), exhaust `220°–537°` (50° BBDC to 3° BTDC), Mazda's service manual table.
  Port areas and side-port ramps stay estimates ⚙ (`rotary.ports` is in each entry's `estimated`).
  All 3 faces of rotor `r` share the runner end `runEnd[r]` and the primary end `priEnd[r]`; their flows sum there. While two faces are open to one peripheral port, each face's orifice sees the pipe end raised (exhaust) or lowered (intake) by `Z·ṁ` of the other face, taken from the same sample if already solved, else from the previous one (Gauss-Seidel over samples; exact with one face open).
- **Apex-seal inter-chamber gas leakage**: Three apex seals per rotor connect adjacent chambers `(k, (k+1)%3)` via compressible orifice flow (`orificeB`, `CdA_leak = 0.65·b·h_gap`, `h_gap = 18 µm` ⚙), strictly conserving total mass `m` and burned mass `mb` between neighbors.
- **Heat transfer, combustion, friction**: Effective surface area `0.55·A_chamber + 2·b·x_eff` with rotary Woschni factor `0.65` ⚙; elongated combustion chamber uses `Δθ × 1.25` and `CA50 = 10°` ⚙; mean rubbing speed `Sp = 6·e·N/30` (m/s) in the §7 friction law.
- **Not modelled**: sourced port timings for the 787B, variable intake runners, the apex seal bridging a peripheral port (the leak and the port are separate paths), seal friction (the §7 piston law runs on `6·e·N/30` ⚙), rotor oil cooling, an idle term for a rotary.
- **Catalogue**: the RX-8 only (breath 0.65, 169 of 170 kW). Parked in `data/parked/rotary.js`, with their measured figures: the 787B makes 445 of 515 kW at 9000 rpm and 328 of 608 N·m at 6500 (at most 447 kW at any breath, so no fit; its apex leak costs 15 % with peripheral ports against 6 % with side ports, not explained); the RX-7 makes its 206 kW at breath 0.81 but its idle hunts between about 500 and 2000 rpm (residual fraction 0.41, in the misfire band, from the peripheral exhaust closing 48° ATDC).

## 7. Crankshaft and load

`J·dω/dt = Σ indicated torque − friction torque − load torque + starter`.
Friction: `fmep = 1.0 + 0.0244·Sp + 0.00243·Sp²` bar ⚙, `Sp = 2·stroke·N/60` (mean piston speed, m/s); torque `fmep·Vd_total/(4π)`. Matches the old `N`-based law at 86 mm stroke. At rated power rpm, the entire catalog runs at 19–24 m/s; the old `N` law gave 5.6 bar on the R1 (rated BMEP 13.2).
  Constant term 1.0 (originally 0.4): raised in stage 1 to bring idle MAP into the §15 range and pass gate 2.
`J = 0.06 + 0.04·Vd_liters` kg·m² ⚙.
Loads: `neutral` none; `hold` speed-controlled dyno brake (can also motor the engine), mean rpm within ±1% of setpoint; `gear` added inertia 2.5 / 5 / 9 kg·m² ⚙ for 2nd / 3rd / 4th, plus an `ω²` torque that balances rated torque near redline.
Starter: `90·max(0, 1 − N/400)` N·m ⚙ when `engineOn` becomes true while `N < 500`, 3 s at most. Below 150 rpm without starter: stalled.

## 8. ECU

- Throttle: `CdA = CdA_idle + pedal^1.5·(CdA_full − CdA_idle)`, `CdA_full = 0.85·π·D_th²/4`. Diesel: always wide open, the idle controller meters fuel.
- Idle (issue #9): PI on `CdA_idle` when `pedal < 0.02`, clamped to [0.2%, 8%] of `CdA_full`. Cascade: speed error → target MAP (PI) → throttle (PI on log `CdA`). No plenum (ITB): the speed error drives the throttle directly.
  Judged on: the filtered speed `rpmF` (one pole, 10 Hz), also for the stall latch (`rpmF < 150`). Accuracy is checked on the mean over whole 720° cycles (`test/acceptance/idle.test.js`), not on instantaneous speed. Measured 2026-12-18 (seeds 1–3, 4–6 s and after a blip): all 63 within 5%, worst held 458 −4.2%, C8 Z06 −4.1%.
  Start: MAP integrator at 28 kPa ⚙; plenum engines whose idle overlap (net of VVT) exceeds 25° start at `28 + 0.65·(ovl − 25)` kPa, at most 50 (boosted engines idling at 1500 rpm or more keep 28). Overlap above 32°: MAP target floored at `28 + (ovl − 32)` kPa, at most 44; the floor fades in around idle, whole at `idle − 50`, gone at `idle + 50` ⚙ (held up to `idle + 250`, it parked the Jesko and the Agera RS 21–25 % above idle: the engine came down from its start flare, met the floor at the band edge and stayed there). The throttle holds its start value for 1 s unless `rpmF < 0.9·idle`.
  Loop rate (2026-12-18): the speed → MAP P gain is `idleMapKp·kpN`, `kpN = (Vd/J)_ref/(Vd/J) / (1 + 0.007·(ovl − 10°)) · idle/750` (ref: 2.0 L at default J; the overlap term off when a MAP floor applies). Unloaded only: under a clutch or converter load the gain stays `idleMapKp` (the load adds speed damping; with `kpN` there, the test-v8 launch chop of gate 8o rose from 6.49 to 7.78 dB, 5 seeds). Torque per kPa ∝ Vd and steepens with overlap; the loop delay ∝ 1/idle. Without it the C6 Z06 and Viper hunted (0.7 s, 330–1270 rpm). The 0.007 is an estimate, the low end of the slopes measured on the dyno (0.007–0.038 per degree; 0.02 left the Z06 integrator-dominated, about 4% low). Margin: the Z06 and the Viper hold at 1.4× this P gain and hunt at 1.7× (seeds 1–3).
  Gains: the speed P term below idle is ×3 (`idleKpUp`) only beyond 4% below idle when unloaded (deadband, a control choice), always under driveline load. Inside the band only the MAP integrator closes the error: engines whose idle needs more than the 28 kPa start MAP sit about 1.5 points low at 4–6 s (458 −4.2%, C8 Z06 −4.1%) and reach idle by about 10–12 s. MAP integrator ×2 when unloaded and >5% above idle, ×1.5 when >5% below. Above `idle + 200` the integrators may not wind down until `rpmF` has stayed in `idle + 200..600` for 1.5 s (`main`'s law; the PR's shorter timers sent the S 1000 RR to −7.8%).
  Load path: clutch or converter torque, referred to idle by `(idle/rpmF)²`, feeds the MAP target forward; it is followed 5× faster rising than falling. Manifold fill (throttle wide on a MAP deficit over 10%) only under that load.
  Sag path (spark torque reserve): idle CA50 14° moves toward 8° by `sag/max(0.12·idle, 60 rpm) + load/max(0.12·T_rated, 20 N·m)` (capped at 1), active under load or below `0.94·idle`.
  Light crank (`inertia_kgm2` below 0.7× the default `J`): on ITB the integrator gain below idle is scaled by that ratio `jR`; decel-cut resume at `idle + 250/√jR`, cut entry at least 300 rpm above it. Below `1.8·idle`, exhaust backflow into the cylinder carries the port's burned fraction instead of 1 (also on engines with a MAP floor above 30 kPa).
  Tip-in: below `1.6·idle` the pedal filter of a light-crank twin (`n ≤ 2`) runs at 0.05× its 25 Hz. A control heuristic for light twins, not physics: it reaches the Panigale 1199 (`jR` 0.32) and the Milwaukee-Eight (0.56) today. Without `n ≤ 2` it also reaches the four-cylinder bikes and gate 8p (Ninja H2, seed 1) gains a 4→3 stray of 5.4 dB and its 2→1 stray grows from 5.2 to 8.4 dB.
  Every number above except 28 kPa, 10 Hz and 150 rpm is an estimate set on catalogue runs (`src/core/const.js`, §8 idle block); none has a source.
- Gasoline λ: 0.88 if `pedal > 0.8` or boost > 20 kPa, otherwise 1.
- `CA50 = 8° − tune.ignition.advance + 0.06°/kPa·max(0, MAP − 110 kPa)`; 14° at idle (less on sag or load, see Idle).
- Rev limiter: full cut above `redline`, resumes below `redline − 120` ⚙, in every mode. In gear the rev governor of §16 acts first.
- Deceleration fuel cut: `pedal < 0.02` and `N > idle + 600`; resumes below `idle + 250` (light crank: see Idle).
- Overrun pops (`tune.ignition.pops`): on overrun above `idle + 900`, no cut; throttle held at 6%; each cycle fires with probability 0.35, `CA50 = 60° + 40°·rand`, λ 0.8.
- Variable valve timing (`spec.vvt`): `w = clamp((MAP − 45 kPa)/40 kPa, 0, 1)`. At `w = 0`, phasers reduce overlap back to 10° ⚙: total shift `clamp(overlap − 10°, 0, 70°)·(1−w)`, 4/7 on intake (retard), 3/7 on exhaust (advance).
- Deceleration air: during fuel cut, the throttle holds the manifold at 22 kPa ⚙ (PI on log `CdA`, idle gains; not used on individual throttles, which lack a usable MAP).
  Measured (inline-4, 3000 rpm, gate 3b): margin 0.9 dB(A) at 22 kPa, 0.7 at 25, 0.0 at 28, −0.5 at 30; unthrottled (11 kPa) −0.9.
- `engineOn` false: fuel cut, throttle closed.

## 9. Intake

Air temperature: `T0` (§11 modifies it).
`stock`: radiating open end, then snorkel pipe, airbox, duct pipe, throttle (orifice), plenum (chamber, below), runners (pipes), valves.
Airbox: waveguide expansion chamber (§10), 0.30 m pipe whose cross-section gives the airbox volume; filter: orifice, gain 0.8 and 2.5 kHz low-pass per pass ⚙. Full-load targets at 60% redline: ITBs 8 to 30 dB above stock intake (26.5 measured), and at most 5 dB above straight pipe (6.6 measured: out of target, gate 4d; 24.2 and 4.3 before the in-runner throttle law below).
The plenum follows the §10 rule: waveguide chamber (length = bore spacing × cylinders per bank, spacing `1.1·bore` ⚙, area = volume / length), throttle at one end, opposite end closed. Each runner joins at its cylinder position via a lossless junction, with no orifice. MAP = average of junction pressures.
Rationale: the valve sees the static pressure at the runner end (`sim.js`, linear port `P0 + 2·p_in`), without ½ρu². With a lossless junction, the valve sees plenum pressure, roughly the total pressure of a real runner. A Bernoulli orifice would remove an extra full dynamic head (1/Cd²), which starved the lumped model at high rpm. Real bellmouth loss (~0.05 dynamic head) is neglected.
Measured (2026-12-16), full-load torque at 6000 rpm, inline-4, vs dynamic heads removed: 1.23 → 172.8 N·m (lumped, Cd 0.9); 1.0 → 176.8 (lumped, Cd 1); 1.11 → 176.9 (chamber + orifice Cd 0.95); 0 → 199.7 (chamber only).
`open`: radiating open end, 0.3 m pipe, throttle, plenum, runners. With individual throttles, only the airbox is removed: never a single-throttle plenum.
`itb`: per cylinder, radiating open end, 0.12 m trumpet, throttle (orifice between two pipes), 0.15 m runner, valve. No plenum; `MAP` = average of runner pressures.
Individual throttles (`spec.throttles: 'individual'`, `stock` and `open` intakes): the duct outlet splits losslessly among the runners; each runner is split by its throttle at 35% ⚙ of its length from the airbox, at runner diameter. No plenum; `MAP` as in `itb`.
Forced induction: snorkel → compressor → charge volume → filter → airbox → duct → throttles. In `open`: open pipe → compressor → volume → orifice `0.85·A_pipe` → duct → throttles. Roots or twin-screw: single throttle ahead of the blower, hence plenum.
In-runner throttle law: between two equal-section pipes (individual throttles, `itb`), `CdA_full = 3·A_runner` ⚙, i.e. 1/9 ≈ 0.11 dynamic head lost, on the order of an edge-on butterfly plate. Rationale: this throttle does not discharge into a chamber, so there is no reason to lose more than a dynamic head. A single throttle ahead of a plenum keeps `0.85·A_throttle`, since the jet expands there anyway. `itb` downstream of a blower (volume → runner) keeps it too.
Idle bounds remain fractions of a stock throttle body, computed on `0.85·A` throttles and scaled to actual full area: the law does not alter idle air or cause a jump when switching intakes while running.
Measured (2026-12-16), full load, individual throttles vs plenum (overlap cap off): R1 13500 rpm +7.7%, H2 11000 +1.5%, S54 +4.9%; Panigale 10750 −15.8%: neither the throttle (0.7%) nor the airbox (`open` identical), root cause not isolated. Details: `docs/rapports/noyau-papillons.md`.

## 10. Exhaust: a chain of elements

`cfg.exhaust = { groups, branches, merge, tail, tips }`.
- `groups`: lists of cylinders sharing a collector. One primary pipe per cylinder, then a junction, then the collector pipe.
- `branches[g]`: elements after group `g`'s collector, before the merge.
- `merge`: `none` (each branch keeps its own line and tip), `y` (junction into a single shared line), `x` or `h` (§4, lines stay separate).
- `tail`: elements after the merge, ending at `{ t: 'tip' }` (open end). With `merge` `none`, `x`, or `h`, each branch gets its own copy of `tail`.

| Element | Realization |
|---|---|
| `pipe` `{len, dia}` | waveguide pipe |
| `cat` `{flow}` | orifice `CdA = flow·A` between two pipes; downstream pipe loses 1.5 dB and 3 kHz low-pass ⚙ |
| `resonator` | expansion chamber: 0.35 m pipe with diameter 2.2× the line (both area changes are junctions) |
| `muffler` `chambered` | 2 waveguide expansion chambers: diameter `3.4·d`, lengths 0.45 and 0.28 m × `clamp((Vd/2 L)^(1/3), 0.8, 1.5)`, gain 0.88 and 3.5 kHz low-pass per pass; between them a 0.10 m pipe at line diameter ⚙ |
| `muffler` `absorptive` | 0.5 m pipe, gain 0.8 and 2.5 kHz low-pass per pass ⚙ |
| `turbine` (§11) | orifice, with wastegate in parallel |
| `tip` | open end, radiated source |

Rule (2026-12-16): no lumped volume on a radiating path. An isothermal volume is an unbounded low-pass filter: the measured stock line sat 52 dB below straight pipe and lost 17 dB from 2000 to 6000 rpm. An expansion chamber has bounded attenuation (at most 15 dB for this area ratio) while preserving the low-frequency chamber + tailpipe low-pass behavior.
Evidence: transfer-matrix calculation, firing harmonics from 800 to 7000 rpm: volumes −36 to −61 dB, chambers −20 to −30 dB with no rpm slope. Does not cover: mean flow, non-planar waves.
Targets, in dB(A) (the ear is insensitive to idle lows, unweighted level does not rank loudness): stock line 12 to 32 dB(A) below straight pipe at 30, 60, and 85% redline; gains at least 4 dB(A) between 30 and 85% at full load. Measured (inline-4, throttle hiss at 0.01): 27, 27, and 27 dB(A) below straight pipe, +10 dB(A) from 30 to 85%. At `2.6·d` and gain 0.93: 20 and 24 dB(A), +6: rejected. Series linear resistance is abandoned.

Stock vs straight pipe: two different chains on the same engine. `sim.reconfigure` rebuilds only what changed whenever possible.

## 11. Forced induction (stage 2)

Isothermal charge volume between compressor and throttle; intercooler: `T = T0 + 0.3·(T_out − T0)`.
Exception to the §10 rule: this volume remains lumped. An intercooler is a heavily damped bundle of small tubes, and a real turbo damps intake pulsations.
Target boost: the tuning value if supplied by the user; else the catalog value; else, if `boost_kPa` is in `spec.estimated`, derived from rated torque: `PR = clamp(1.08·BMEP_rated/12.5 bar, 1.2, 3.5)` ⚙, target `(PR − 1)·P0`. The resolved target is capped at 250 kPa and at what the compressor can hold at zero flow (`PR_max` at the shaft cap); the page displays the resolved value (`cfg.induction`), not the requested one. A small turbo falling off target at high rpm is intentional.
`arrangement`: `twin-scroll` is simulated as `single`; `sequential` (2 or 4 turbos) runs genuine two-stage staging.

Turbocharger, one state per turbo: shaft speed `ωt`.
- Turbine: orifice of area `A_t` in the exhaust line; wastegate in parallel (`A_wg`), flow fraction through turbine `A_t/(A_t + A_wg)`.
- Turbine power `P_t = 0.65·ṁ_t·cp·T_up·(1 − (P_down/P_up)^0.248)`, computed every sample: captures exhaust pulses.
- Compressor: `PR_max(ωt) = 1 + (PR_ref − 1)·(ωt/ω_ref)²`, `ṁ_c = ṁ_ref·(ωt/ω_ref)·sqrt(max(0, 1 − ((PR − 1)/(PR_max − 1))²))`. Power `P_c = ṁ_c·cp·T0·(PR^0.286 − 1)/0.7`.
- Shaft: `J_t·ωt·dωt/dt = P_t − P_c − friction`. `J_t` from 1.2e-5 (small) to 6e-5 kg·m² (large) by `size` ⚙.
- References ⚙ (Garrett rates a G25-660 at 165 000 rpm max, a GTX4294R at 118 000): `PR_ref = 2.5` at `N_ref = (185 − 85·size)·1000 rpm`, shaft capped at `1.30·N_ref` ⚙ (`PR_max` 3.54).
- Nominal flow `ṁ_nom = (P0 + target)/(R·320 K)·Vd·N_max/120·0.9`, split across turbos. `ṁ_ref = (1.4 + 0.8·size)·ṁ_nom/count`: a small turbo chokes at high rpm.
- `A_t`: area at which, with wastegate closed and gas at 1100 K, the turbine balances the compressor at target boost from fraction `x = 0.18 + 0.6·size` of nominal flow. A small turbo spools early and restricts exhaust; a large one spools late. Batch 2: `x` multiplied by `atK` 0.65 (gasoline) or `atKD` 0.52 (diesel) ⚙: at bare `x`, boost at torque peak stayed well short of target (GTI 39 kPa for 93). Wastegate: PI followed by actuator lag `wgTau` 10 ms ⚙ (without it the modulated orifice created noise, 9j). Diesel estimated target uses `bmepRefD` 10.2 bar ⚙. Roots and twin-screw: outlet-to-inlet relief valve, same PI and lag on outlet pressure, full opening = swept flow at redline at target boost. Measurements: `docs/rapports/noyau-pression.md`.
- Absent `size` (catalog): `size = clamp((torque_rpm/N_max − 0.18)/0.6, 0, 1)`, so boost arrives where the manufacturer places peak torque. `cfg.induction` carries resolved values (`size`, `boost_kPa`).
- Wastegate: PI on error to `boost_kPa × ramp(pedal)`, ramp 0 at `0.4` and full at `0.9` ⚙ (`reqLo`, `reqHi`): the ECU requests boost only under load. Without it, the shaft already spun at 1150 Hz at half pedal (9d); with it, 665 → 1207 Hz.
- Parallel twin-turbo: one turbo per bank (V, flat) or per half of the cylinders (inline); turbines sit before line merges; both compressors feed the same charge volume; the two turbos differ by ±2%.
- Single turbo on a V: banks join (Y) before the turbine.
- Three or four turbos (`count` 1 to 4; other values read as 1): in parallel, each bank's cylinders, in firing order, are dealt in turn to its turbos (W16: 4 groups of 4, intervals 180-225-180-135°, the best split); a bank that does not divide evenly is refused. On a dual exhaust, 4 parallel downpipes merge in pairs by bank (0+2, 1+3) right after their turbines into 2 rear lines. Turbine areas spread evenly over ±2.5%. 3- and 4-turbo configs also spread their reference shaft speeds over ±2.2% (`detune` ⚙, an estimate of the shaft-speed spread between the turbos of one engine, not a production tolerance; inertia scaled as `×d⁵`) so every whistle voice stays distinct (> 0.2% apart, gate 9c). Wheels are scaled from a pair's to the air each turbo moves: diameter `d = √(2/count)`, reference speed `/d`, inertia `×d⁵`.
- Two-stage sequential (`arrangement: 'sequential'`, `count` 2 or 4): `count/2` primary turbos run from idle while the `count/2` secondaries sit behind closed exhaust staging flaps (`CdA = 0`) and intake check valves. Each stage-pair shares one manifold collector split into two parallel short stubs (primary + secondary turbine orifices) rejoining immediately after the turbines into the rear line (1 line for twin sequential, 2 bank lines for quad sequential). Above `stage_rpm` (the entry's, clamped to 0.25 to 0.85·`N_max`, e.g. about 3800 rpm on the Bugatti Chiron per the maker's release; without one `0.55·N_max` ⚙, as on the Supra), a smoothstep ramp over `±min(350, 0.06·N_max)` rpm ⚙ smoothed with `stageTau = 80 ms` ⚙ opens the secondary exhaust orifice, compressor flow, and whistle smoothly from 0 to 1 without acoustic clicks; absent `size` accounts for the 2× exhaust flow per primary below `stage_rpm`.
- Blow-off valve on lift-off: `recirc` back to intake duct, `atmo` to open air (its own radiated source, jet noise), `none` nothing (a valveless centrifugal blower surges instead, see Supercharger). Orifice `0.25·A_throttle` ⚙, opening in 10 ms ⚙; `atmo`: 5 cm pipe ⚙ and turbulence noise `n = 0.015` ⚙ (at 0.3 the GTI vent exceeded full load by 22 dB(A), 9m; above ~0.03 level saturates). Measured (9e, I4 5000 rpm, front mic, 1.5 to 9 kHz): `atmo` +28.5 dB over `recirc`, +15.4 dB over `none`.
- Whistle: two phase-accumulator sines injected into the intake pipe: blade-pass `N_blades·ωt/2π` (`N_blades` = the entry's `blades`, 3 to 24, default 6 ⚙), full under 8 kHz and zero at 10 kHz (no aliasing); shaft line `ωt/2π` (1 to 3 kHz under load). Unmeasured levels ⚙ tuned on 9l/9m: shaft line `wS·m_ref·(PR − 1)`, `wS = 0.0022`; blades `wB·m_ref·(PR − 1)·(ωt/ω_ref)²`, `wB = 0.0065` (speed factor silences them at idle); hiss `wH = 0.0014`. Tight margins (~1 dB) between 9d (line visible at 3000 rpm, 35 kPa) and 9m (GTI chase ≤ −18 dB). With no valve, a turbo's shaft line remains at zero flow (no turbo surge model). Broadband hiss tied to `ṁ_c·(ωt/ω_ref)²` (tip speed), centered 2 to 5 kHz (two-pole bandpass at 3.5 kHz ⚙). Tied to `ṁ_c` alone, the Golf GTI sat at −6.5 dB in 4–10 kHz at idle, front mic (gate 3c: −15); with `(ωt/ω_ref)²`: −22.1 at idle, −18.7 on lift-off. Nothing is locked to the crankshaft.
- On the exhaust side, the turbine is an orifice in the line: it damps blowdown pulses. At equal airflow, a turbo engine is quieter and less raspy than a naturally aspirated one: this must emerge from the network, not an added filter.

Supercharger: speed = drive ratio × engine speed.
- Target → sizing: `roots`, `twinscrew`: swept volume per crank rev `V_c·r = 0.57·Vd·(1 + target/P0)/(1 − leak)` ⚙, `r = 2`; `centrifugal`: `PR_ref = 1 + 1.25·(target/P0)/sqrt(1 − (ṁ_nom/ṁ_ref)²)` ⚙ (`ṁ_ref = 1.8·ṁ_nom`, the turbo law at `size` 0.5), holding target at redline at nominal flow; the 1.25 (`centriMargin`) covers inlet depression and throttle drop. Measured, test V8, 60 kPa target: at 0.55 without leak compensation, Roots 38 and twin-screw 46 kPa; with this rule, Roots 59.8 and twin-screw 61.5 at 4000 rpm; centrifugal 41 (zero flow), 48.5 (nominal flow), 59.2 (×1.25) at 6900 rpm. The UI boost slider therefore changes pulley ratio, as in real life.
- `roots`, `twinscrew`: before plenum, after throttle. `ṁ = ρ_up·disp_per_rev·N_c/60·0.9 − leak·(P_down − P_up)`, pulsed at lobe-pass frequency (6 per rev Roots, 8 per rev twin-screw ⚙), deeper pulsation for Roots. Bypass open at light pedal: orifice of `1·A_throttle` ⚙ between outlet and inlet, open below 0.25 pedal, closed above 0.55, 50 ms ⚙. Measured (V8 Roots 60 kPa, 4000 rpm): bypass open at half pedal, no boost and 5 to 19 N·m drawn; closed, 55 to 60 kPa and 63 to 84 N·m.
- `centrifugal`: turbo compressor law, impeller speed = `driveRatio` × engine speed (entry value, clamped 1 to 25; without it the impeller reaches 60 000 rpm ⚙ at the redline). Ninja H2: 9.2:1, so about 129 000 rpm at 14 000 rpm.
- Splitter impeller (`splitter: true`, even `blades` ≥ 6): inducer pass at `blades/2` and exit pass at `blades` per shaft turn, faded 12 to 16 kHz; shaft line `×6.0`, inducer `×0.20`, exit `×0.28`, hiss `×0.35` (`IK.split*`). Valveless (`bov: 'none'`) lift-off under boost: backflow `0.25·ṁ_ref` pulsed at 28 Hz and a chirp (`IK.chirp*`, `IK.surgeHz`). All these levels and the 28 Hz are estimates, to be set against a reference recording (#16).
- Drive torque taken from the crankshaft. Gear whine at `teeth × N_c/60`. Everything is locked to the crankshaft: that is what distinguishes it from a turbo by ear.

Unmeasured constants ⚙: shaft friction 500 W at `N_ref` (∝ ω²), turbo idle `0.15·N_ref`, wastegate up to `3·A_t`, centrifugal impeller at 60 000 rpm at the redline when the entry gives no `driveRatio`, leakage 0.15 (Roots) / 0.08 (twin-screw), pulsation depth 0.3 / 0.1, Roots efficiency 0.85, 30 gear teeth.

Warm start: `createSim(cfg, { warm: true })` starts with turbo shafts at `1.1` times equilibrium speed for target boost and the charge volume at target pressure. `ES.calibrate` uses it, then waits until boost is within 10% of target (at most 2 s extra): never measuring mid-spool.
Hot reconfigure: `reconfigure` allows switching between naturally aspirated, turbo, supercharger, and back while running; shafts restart from turbo idle without clicking.

Wiring (stage 2, `src/core/sim.js` `inductionStep`, after orifices):
- The compressor is an external pipe end (same wave convention as ports) feeding the charge volume, `1.5·Vd` ⚙ (`chargeVol`). Its upstream pressure is smoothed at 500 Hz ⚙ (`pinHz`): without smoothing, the single-sample loop through `Z` oscillates near `PR_max`.
- Roots, twin-screw: flow solved implicitly between both ports (linear, exact).
- Intercooler: `T_charge = T0 + 0.3·(T_out − T0)` ⚙ (`icK`), `T_out` smoothed over 0.3 s ⚙. Side 2 of the network (charge volume, plenum, runners) at `T_charge`. Measured: 308 to 316 K for 340 to 372 K compressor outlet.
- Rich mixture above 20 kPa boost ⚙ (`richKPa`).
- Cylinder: mechanical supercharger work is subtracted from crank torque; turbo shaft receives `P_t − P_c`.
- Launch control (stage 1b, ignition cut) on a turbo: nothing added (no anti-lag). GT-R, RS3, Stinger, 3 s hold then launch: no NaN, EGT 438 to 570 K on hold and 1168 to 1246 K after.
- Cost, gate 5 (NA V8, min of 5 runs, 5 alternating series): 2.67 to 3.03 µs before, 2.79 to 2.89 after (+2% median, +4.5% min-to-min; series-to-series scatter ±6%). Boosted: I4 turbo 2.61, V8 twin-turbo 4.33, V8 Roots 4.08 µs (NA I4 2.29).

### 11.1 Stock torque ceiling (`cfg.tqCap`, `sim.js` `inductionStep`)

The factory ECU limits a stock boosted engine's torque by trimming its boost request. Every constant below is an estimate ⚙ in `ES.IK` (name in brackets).
- Ceiling: `tqCap = max(T_ref, P_rated/ω_rated)`, for a stock engine (no `tune.induction`) whose reference rests on a published torque or power. `T_ref` (`ES.torqueRef`, const.js) is the rated torque, else `1.15·P_rated/ω_rated` at `0.7·N_rated` (`K.tqPerPow`, `K.tqRpmPow`); the same reference gives `tRated`, the derived target boost, the turbo `size` and the vehicle thrust curve. An entry without a torque figure must say why in `rated.torque_unpublished`.
- Feed-forward: share of the target boost `ff0 = clamp((P0·BMEP_cap/BMEP_ref − P0)/boost, 0.15, 1)` (`tqFFMin`). Unlike the target it omits `prFactor`, so it aims under the cap and the trim lifts it; with the factor the pulls overshot more (seed 1: Hellcat 944 → 973 N·m, WRX 370 → 390). `ff` ramps from `ff0` to 1 between `0.88` and `1.02·N_rated` (`tqHiLo`, `tqHiHi`) so that rated power is still reached.
- Torque read: the larger of the cycle torque and an estimate updated at each intake closing, `T_est += 0.5·(k·n·Q/4π − T_est)` (`tqEstEma`; `Q` the heat of that charge, `n` cylinders). `k` starts at 0.42 (`tqEff0`) and moves by `0.25·(k_read − k)` at each cycle end, `k_read = T/(Q_cycle/4π)`, only for `k_read` in 0.15–0.65, `T > 0.3·tqCap` and `Q_cycle > 100 J` (`tqEff*`). Off the load request `T_est` decays at 10/s (`tqEstDecay`).
- Trim while the load request `rq > 0.1` (`tqRqMin`), with `e = (tqCap − T)/tqCap`: over the cap, integral `L += 6·e·dt` (`tqKiDown`) and proportional `p = max(0.15, 1 + 1·e)` (`tqKp`, `tqTrimMin`; at 4.5 the boost hunted under the ceiling, Jesko ±35 kPa at 6 Hz, gate `9o`); under it, `L += 3.5·e·dt` (`tqKiUp`) only with the pedal above 0.75 and the boost at 0.85 of its request or more (`tqPedUp`, `tqTrack`: anti-windup). `L` stays in `[0.25, 1/ff]` (`tqLimMin`). Boost request `rq·clamp(ff·L·p, 0.1, 1)` (`tqReqMin`). Off the request `L > 1` returns to 1 at 6/s (`tqRelax`).
- Measured (test 9n: 12 s standing start, auto, seeds 1–5): samples above 1.10 × rated 0.0 % for the Hellcat, ZL1 and WRX, peaks +3.0 to +7.5 %; before this law (main 457109a) 23.6–24.7 %, 0.0 %, 16.3–17.6 %.

## 12. Temperatures

`T_port`: moving average (0.3 s) of gas temperature leaving the cylinders, weighted by mass flow; starts at 700 K.
Section: `T = T0 + (T_port − T0)·k` with `k` = 0.92 primaries, 0.85 collector, 0.72 after turbine or cat, 0.60 mid-pipe, 0.50 muffler, 0.42 tip ⚙. Updated every 64 samples.

## 13. Radiation and mixing

Turbulence noise (§2), 300 Hz high-pass: exhaust valve `n = 0.03` ⚙ (4 kHz low-pass noise, per cylinder); intake valve 0.015; throttle `0.01·smoothstep(0.5, 1, (1 − P_down/P_up)/0.47)` ⚙, 4 kHz low-pass noise ⚙.
Measured at 0.3 on the throttle: intake stem at 88 dB SPL at idle and 102 at light load, louder than stock exhaust (a hiss). At 0.03: 68 and 82, and front mic stays at −11.9 dB in 4–10 kHz at idle (target −15).

Stems, in pascals at 1 m:
- Exhaust, one per tip: `2·S/(4π)` plus jet noise of amplitude `k·(|v|/100 m/s)⁴` (Lighthill: v⁸ power), `v = ṁ_end/(ρ·A)`, `k = 0.03 Pa` ⚙, 0.5 to 5 kHz band: ~63 dB SPL at 88 m/s, audible only near redline. The bite of a straight pipe comes from blowdown pulses, not jet noise.
- No noise source without at least a 2nd-order low-pass: nothing above 10 kHz louder than −30 dB relative to total.
- Intake: sum of intake open ends, same formula.
- Mechanical: `Σ dP_cyl/dt` into three block resonators (700, 1400, 2600 Hz × 86 mm/bore, Q 4 to 6 ⚙); valve-closing click of amplitude `clickGain·(0.35 + 0.65·N/6000)`, `clickGain` ⚙ tuned for a mechanical stem of 58 to 72 dB SPL at idle (45 measured earlier; 104 at 5950 rpm full load, keep within ±3 dB); injector click each cycle if `injection` is `direct` or `dual`. Diesel clatter comes from the `dP/dt` of premixed combustion.
- Sheet metal / header ping: collector pressure, 1.2 kHz high-pass, low level.

Mics (gains ⚙):

| Mic | Exhaust | Intake | Mechanical | Header |
|---|---|---|---|---|
| `rear` | 1 | 0.15 (800 Hz LP) | 0.10 (1.5 kHz LP) | 0 |
| `front` | 0.12 (600 Hz LP) | 0.55 | 0.3 (2 kHz LP) | 0.25 |
| `cabin` | 0.30 (250 Hz LP) | 0.35 (700 Hz LP) | 0.20 (900 Hz LP) | 0 |
| `chase` | 0.8 | 0.4 | 0.2 | 0.1 |

Stereo: dual exhaust tips panned left and right (±0.5, constant power); everything else centered.
Location: `open` ground reflection (1.2 ms left, 1.6 ms right, −7 dB, 3.5 kHz LP); `garage` reflections 8 to 45 ms and 0.6 s tail; `tunnel` 1.8 s tail. Small 4-line delay network ⚙.
Leveling (v2, 2026-12-16: a stock exhaust is 20 to 35 dB below a straight pipe, which does not fit in the digital dynamic range without a level law):
- `env`: square root of moving average of `mix²` (mid channel, in pascals, before any gain), 60 ms attack, 300 ms release ⚙.
- `gain = refGain·(refLevel/max(env, refLevel·10^(−50/20)))^dynamics`, smoothed over 20 ms. `out = gain·mix·volume`, 12 Hz high-pass.
- Ceiling: `gain ≤ 0.25/env` (−12 dBFS rms, 3 dB above the reference straight pipe). Anything louder (open headers: 5.5 dB above straight pipe; boost added in tuning) is pulled back to the ceiling instead of clipping; `spl_dB` preserves physical level.
- Safety limiter: transparent below 0.8; above, `0.8 + 0.2·tanh((|x| − 0.8)/0.2)`. No more `tanh` across the full signal; it only catches transients.
- `dynamics = 0`: full physical ratios. `0.5`: every dB spread is halved. Loudness order never reverses.
- Telemetry `spl_dB = 20·log10(env/20 µPa)`: physical level at the mic, untouched by leveling.
`ES.calibrate`: stock engine with `straight` variant (the loudest), 60% redline, wide-open throttle, `hold`, `rear`, `open`, `dynamics 0`; 0.5 s settle then 0.5 s measurement. `refLevel` = rms of `mix` (Pa), `refGain = 0.18/refLevel` (−15 dBFS). Returns `{ refGain, refLevel }`.

## 14. Derivation rules (`buildConfig`)

Anything missing from the catalog is derived here. `P_est` = rated power, else `55·Vd_liters` (NA) or `95·Vd_liters` kW. `N_pp` = rated power rpm, else `0.85·redline`.

| Quantity | Rule ⚙ |
|---|---|
| Connecting rod | `1.65·stroke` |
| Valves | 4 per cyl: `Dvi = 0.37·B`, `Dve = 0.31·B`; 2 per cyl: `0.45·B`, `0.38·B` |
| Cam sportiness `sc` | NA: `clamp((N_pp − 5200)/3800, 0, 1)`; boosted: ×0.6; diesel: 0 |
| Durations | intake `236 + 60·sc + cam.duration`, exhaust `232 + 56·sc + cam.duration` (diesel: −14) |
| Centerlines | intake `112 − 8·sc − cam.overlap/2` ATDC, exhaust `112 − 6·sc − cam.overlap/2` BTDC |
| Events | `IVO = 360 + ax_i − dur_i/2`, `IVC = IVO + dur_i`, `EVO = 360 − ax_e − dur_e/2`, `EVC = EVO + dur_e` |
| Max lift | `(0.26 + 0.08·sc)·Dv·(1 + 0.5·cam.duration/240)`: longer cam lifts higher |
| Breathing `spec.breath` | multiplies effective valve area (intake and exhaust), default 1, bounds 0.5 to 1.6. Fitted per engine to rated power by `tools/fit-breath.js` (`data/breath.js`): actual ports and cams are unknown, so this is the single fitted coefficient. Tuning does not touch it. |
| Intake runner | `L = clamp(0.30·6000/N_pp, 0.18, 0.50)`, `D = 0.80·sqrt(n_vi)·Dvi` |
| Plenum | `1.2·Vd` (NA), `0.9·Vd` (boosted) |
| Throttle | `D = clamp(0.060·sqrt(P_est/150), 0.034, 0.105)` |
| Air intake | 0.45 m duct of `1.1·D_th`; airbox `max(4 L, 3·Vd)`; filter `CdA = 1.5·A_pipe`; 0.30 m snorkel of `0.9·D_th` |
| Primary diameter | `clamp(0.038·(Vd_cyl/0.0005)^0.4, 0.024, 0.056)` |
| `log` primaries | `0.12 + 0.09·j`, `j` = cylinder rank in bank from outlet; ×0.8 if turbo |
| `equal` primaries | `clamp(0.62·6500/N_pp, 0.30, 0.95)`, ±1.5% spread |
| `unequal` primaries | 0.30 m; then branch 0 is 0.05 m and branch 1 is 0.60 m before Y-merge |
| `tri-y` primaries | inline-4: groups [1,4] and [2,3], primaries 0.38 m, secondaries 0.30 m, Y |
| Default groups | inline: one group (inline-6: [1,2,3] and [4,5,6] Y-merged at 0.3 m); V, flat: one group per bank |
| Line area | `0.17 cm²/kW·P_est` total, ×1.2 in `sport` and `straight`, × `diameterScale²`; diameter clamped to [35, 95] mm. Boosted with tuned boost differing from stock: `P_est × PR_tune/PR_stock` (stage 2: a 110 kW NA I4 line left 28.5 kPa after the turbine and 71 kPa boost for 100; resized: 96). Changing boost therefore rebuilds the line. |
| Collector-to-tip length | `front` 3.4 m, `mid` 1.3 m, `rear` 0.9 m |
| `stock` | 12% pipe, `cat` 0.55, 28% pipe, `resonator`, 30% pipe, `muffler chambered`, 12% pipe at 0.9× diameter, `tip` |
| `sport` | 15% pipe, `cat` 0.85, 55% pipe, `muffler absorptive`, 15% pipe, `tip` |
| `straight` | one full-length pipe, `tip` |
| `open` | 0.25 m collector pipe, `tip`, per group |
| Merge | `single`: Y at 15% of length; `dual`: none; `crossover` `x` or `h` at 40% |

Changing `layoutKey` changes `fire` and `bank`, hence groups. Switching to `f4` defaults `headers` to `unequal`; `i4` to `log`.

## 15. Verification targets (checked independently by lead)

| Measurement | Expected range |
|---|---|
| End-of-compression pressure, motored, WOT, CR 10 | 17 to 22 bar |
| Peak cylinder pressure, NA, WOT | 55 to 90 bar |
| BMEP at peak torque, NA | 10.5 to 13.5 bar |
| Volumetric efficiency at peak torque, NA | 0.82 to 1.05 |
| Exhaust gas temperature, WOT | 950 to 1250 K |
| Plenum pressure, gasoline idle | 22 to 45 kPa (measured 2026-12-16: 22 to 25 for most catalog engines, 33 to 40 for big cams without VVT) |
| Idle residuals, mild cam | 8 to 20% |
| Exhaust port blowdown pulse peak, WOT | 0.5 to 2.5 bar |
| Cost, NA V8, 48 kHz | at most 6 µs per sample |
| Output | finite, zero DC offset, peak ≤ 1 |

## 16. Vehicle and driveline (stage 1b, `loadMode: 'drive'`)

One additional `src/core` part. Replaces the load torque of §7: the engine is coupled to the car through a clutch torque rather than an imposed rpm. No reverse gear, no grades, dry asphalt only.

States, integrated every sample: `ω_e` crankshaft (already present), `ω_r` driven wheels, `v` vehicle (≥ 0), gear, clutch engagement `c` (0 to 1), shift timer.

Quantities derived by `buildConfig`:
- Mass `m = mass_kg + 75` (driver). Radius `R = 0.97·(rim_in·12.7 + width·aspect/100)/1000` m, parsed from `tire` (`'225/40R19'`).
- Overall ratio `i = ratios[gear]·final`. Efficiency `η`: 0.95 direct drive (no gear mesh but the final drive), 0.92 manual, dual-clutch and sequential, 0.90 automatic, −0.03 for AWD ⚙.
- Driven-wheel inertia `J_r`: 1.0 kg·m² per car wheel, 0.6 for a motorcycle rear wheel ⚙. Undriven wheels: added to effective mass as `J/R²`.
- Grip `μ` (peak longitudinal): `street` 1.0; `sport` 1.3; `track` 1.45; `slick` 1.7 ⚙ (estimate: warm dry racing slick, no measured source retained).

Equations:
- Clutch, saturated viscous (no state switching): `T_c = clamp(k_c·(ω_e − ω_r·i), ±c·T_cap)`, `T_cap = 1.6·rated torque`, `k_c = 2·T_cap` N·m·s/rad ⚙.
- Engine: `J·dω_e/dt = indicated torque − friction − T_c`. The vehicle module uses `spec.inertia_kgm2` when provided, otherwise the `J` law of §7.
- Driven wheels: `J_r·dω_r/dt = T_c·i·η − F_x·R` (without `η` when `T_c < 0`: engine braking).
- Tire: slip `κ = (ω_r·R − v)/max(v, 2 m/s)`, `F_x = F_max·clamp(κ/0.08, −1, 1)` ⚙.
- Traction limit `F_max`, with longitudinal load transfer (`L` wheelbase, `h` CG height, `a` front weight share): RWD `μ·m·g·(1−a)/(1 − μ·h/L)`; FWD `μ·m·g·a/(1 + μ·h/L)`; AWD `μ·m·g`. RWD: never above `m·g·a·L/h` (front wheel lift: what limits a motorcycle).
- Downforce (`downforce_m2` = Cl·A, 0 to 8, absent = 0): `F_d = ½·ρ·Cl·A·v²`, split `aeroFront` to the front axle (absent = `a`). Added to axle loads in the limits above: RWD `μ·(m·g·(1−a) + F_d·(1−aeroFront))/(1 − μ·h/L)` and `(m·g·a + F_d·aeroFront)·L/h`; FWD `μ·(m·g·a + F_d·aeroFront)/(1 + μ·h/L)`; AWD `μ·(m·g + F_d)`. Brakes: `brake·μ·(m·g + F_d)`. No extra drag: `Cd` and `A` in the spec already include wings.
- Body: `m·dv/dt = F_x − ½·ρ·Cd·A·v² − Crr·m·g − brake·μ·m·g`, `ρ = 1.2`, `Crr = 0.013` ⚙; resistance and brakes never reverse motion. At rest, a driven wheel turns only if its torque exceeds `(brake·μ·m·g + F_max)·R`: its brake plus its tire on the road.

Launch:
- Manual, sequential and dual-clutch: clutch open below `1.1·idle` on the gearbox side; on throttle, `c` is regulated (PI) to hold the engine at `N_L = idle + 300 + pedal²·(0.45·redline − idle)` ⚙ until the gearbox catches up, then locked. Never stalls.
- Brake and throttle together at rest: clutch open, engine held at `N_L` by ignition cut. Releasing the brake launches the car.
- Lift-off (pedal < 2%) while a clutch is slipping with engine above 1.03× gearbox speed: clutch no longer pushes the car until the engine drops back down.
- Automatic, brake released at full throttle (pedal ≥ 0.5, engine > 1.2·idle, TCS or launch control): for 0.6 s ⚙, an rpm floor starts at release speed, follows the engine up (`0.97·rpm` ⚙), and decays 10% per 0.15 s ⚙. Below this floor, slip is ignored and the throttle integral opens (gain 10 ⚙); TCS never cuts more than 65% ⚙ of pedal, spark retard takes the rest. Wheels spin ~0.5 s (measured: test-v8 0.51 s, Hellcat with induction 0.55 s), then slip < 0.25.
- Launch control (`launch: true`, only when `vehicle.launchControl` exists): at rest, brake ≥ 0.5 ⚙ and pedal ≥ 0.9 ⚙, engine is held at `launchControl.rpm` (clamped to [idle + 300, redline − 300]) by ignition cut, wheels held by brakes; `launchActive` is true. Manual and dual-clutch: clutch open; on release, the launch PI targets this rpm instead of `N_L`, clutch capped at grip. Automatic: brake-torque start with loaded converter; engine climbs to stall speed, cut only above `launchControl.rpm`; on release, the rpm floor above applies. Traction control forced on until the first shift or a pedal lift (below 0.5 ⚙).
- Automatic: torque converter. `T_pump = T_cap·(ω_e/ω_stall)²·(1 − sr⁴)`, `sr = ω_r·i/ω_e`, `ω_stall` = 2400 rpm ⚙; turbine torque `T_pump·(1.8 − 0.8·sr/0.85)` for `sr < 0.85`, equal above. Lock-up (clutch closed) from 2nd gear or `sr > 0.9`. Creeps at idle when brake is released.
- Single-speed direct drive (`gearbox.type: 'direct'`, one ratio): no gear shift. Hydraulic coupling: the converter law above with `0.25·cvK` and `k_t = 1` (no torque multiplication) ⚙ (estimate, the value PR #39's runs used; it serves test/core/vehicle.test.js "direct drive", engine above the wheels at 10 to 40 km/h). Open with the brake held at rest or the pedal under 2 % (no idle drag). Lock-up above 14 m/s and 1.2·idle, closing over 0.35 s; opens below 1.05·idle ⚙ (estimates). Above lock-up the engine speed follows road speed through the single ratio. Not modelled: tyre growth at speed. The rolling radius stays 0.97 of nominal and the rev governor holds 60 rpm under the redline, so one ratio pins the top speed at the geared speed there less slip (Regera: 388.9 km/h geared, 384 km/h measured, where Koenigsegg states 400 km/h in 20 s).
- Electric drive (`vehicle.electric`, optional): all motors lumped as one wheel torque on the driven wheels; the traction limit is the car's `drive`. Battery at steady full charge. `T_e = pedal·s·min(maxTorque_Nm, maxPower_kW·1000/max(ω_r, 1))`, `s` the lowest of the traction, speed and rev governor scales of the previous sample, falling linearly to 0 over the last 6 % below `maxSpeed_kmh` (absent = 450) ⚙; zero with brake ≥ 0.05 or pedal < 0.02. Added to the driven-wheel equation inside the same `F_max`. Not modelled: per-motor and per-axle limits, state of charge, regeneration, motor efficiency, motor sound.

Shifts (`shiftMode: 'auto'`):
- Upshift at `N_up = idle + (redline − 150 − idle)·(lo + (1 − lo)·pedal^exp)` ⚙, with three per-class `shiftProfile` curves (`'economy'`: `lo = 0.15, exp = 1.44`, solved so the Camry 2.5 (idle 650, redline 6800) upshifts at 2050 rpm at 20 % pedal and 2450 rpm at 30 %, inside a 2000–2500 rpm band at 20–30 % pedal that is an **estimate**: SAE 2020-01-1286 (U.S. EPA, [PDF](https://www.epa.gov/sites/default/files/2020-05/documents/sae-2020-01-1286-benchmark-2018-toyota-camry-ub80e-eight-speed-auto-trans.pdf)) was opened (text, and figures 15–16: gear over time, input speed against torque) and gives no upshift speed by pedal, only that 99 % of its UDDS and HWFET operation stays under 2500 rpm transmission input speed and 125 Nm; `down = 0.16` estimate. `'sport'`: `lo = 0.35, exp = 0.70, down = 0.22`, the law of every car before the profiles. `'race'`: `lo = 0.45, exp = 0.55, down = 0.28`, estimate). Auto-derived from grip/downforce/power-to-weight (`slick` or `Cl·A ≥ 2` → `'race'`; `street` with `< 180 W/kg` (rated power over mass + 75 kg driver) and `redline < 7500` → `'economy'`; else `'sport'`), or overridden via `spec.vehicle.shiftProfile` / `tune.vehicle.shiftProfile`. It applies to every gearbox in `shiftMode: 'auto'`, manuals included. Catalogue (pinned in `test/core/vehicle.test.js`): economy = Camry A25A, Ram 2500 Cummins, F-150 3.5 EcoBoost, Wrangler 3.6 Pentastar (automatics), Golf TDI EA288, Harley Milwaukee-Eight 114, Civic Si L15B7, WRX FA24F (manuals); race = F2 V634T, F3 V634, AMG GT3 M159, 911 GT3 R 992, Abarth F4 T421, Oreca 07 GK428, Porsche 963, Cadillac V-Series.R, Ferrari 296 GT3 (all sequential); the other 50 are sport. All profiles meet at `redline − 150` at 100% pedal, exactly main's full-throttle law (test: every automatic and dual clutch, each class). No upshift if the next gear cannot sustain the speed (estimated thrust below resistance): the box holds at the limiter instead of hunting. Estimated thrust: three-point curve from `spec.rated` (peak torque, torque at rated power, 90% of that at redline). Throttle lifted (pedal < 5%): no upshift, gear is held and engine brakes (before 2026-12-16 the box shifted up to top gear in under a second); kept at 5 % for every class, so sport and race cars hold their gear at 2–5 % pedal as before the profiles (test: Stinger at 3 %), and the Camry's lightest upshift is at about 1620 rpm (5 % pedal) against 3230 rpm before. Downshift below `N_down = N_coast + brake·(0.4·redline − N_coast)` ⚙, `N_coast = max(1.4·idle, down·redline)` (`1.4·idle` into 1st), provided the lower gear stays below `0.85·redline`: under braking the box downshifts early and audibly. Kickdown: if pedal crosses 0.8, selects the lowest gear that stays under `0.9·redline`. At least 0.6 s between shifts.
- `shiftMode: 'manual'`: follows `gearReq`; any gear that would exceed `redline` is refused.
- Shift duration ⚙: manual 0.35 s with thrust interruption (throttle cut, clutch open, then closed over 0.15 s; on upshift, clutch passes at most pre-shift acceleration torque during the 0.05 s lift, then at most +0.1 g ⚙ while closing); automatic 0.25 s and dual-clutch 0.09 s under load: next gear's clutch takes torque while spark is retarded 20° (auto) or 60° ⚙ (DCT: a full ignition cut on a full manifold banged +4 to 6 dB), no thrust hole. Manual: throttle restored over 0.12 s ⚙ after shift, lift before clutch. Recorded module deviations: `docs/rapports/vehicule.md`.
- Quickshifter (`gearbox.quickshift`, manual only, in both `auto` and `manual` shift modes): `'up'` upshifts under throttle (pedal ≥ 5%) clutch closed: 45° spark retard for the first 18 ms ⚙, then ignition cut until `t_kill` from the request and the engine within ±1% of the gear (at most 0.4 s ⚙). `t_kill` = 85 ms ⚙ up to 35 % of the redline, falling linearly to 55 ms ⚙ at the redline (rpm at the request), so the cut proper lasts 67 to 37 ms on a light engine; transmitted torque capped at pre-shift acceleration. With `vehicle.rideByWire: true` (the ECU drives the throttle; absent = false) the throttle is scaled to 0.10 ⚙ for the whole shift; otherwise it is held. The dip itself is a modelling estimate: no opened source states that a factory quickshifter closes the throttle on an upshift. Every number here is an **estimate**. Opened sources give the shape and range only: Starlane Ionic NRG ([page](https://www.sportsbikeshop.co.uk/motorcycle_parts/content_prod/207639)) cuts "typically 40-50 milliseconds" and adjusts the cut-off time with rpm ("smoothness at low revs", "speed at high revs"); the PQ8 instruction ([PDF](https://alphatechnik.de/media/32/5d/0f/1651070818/PQ8%20Instruction_244348.pdf)) sets the kill time at max rpm to 40-80 ms, default 80, "our test bikes are set up around 65ms"; the PowerTRONIC quickshifter manual ([PDF](https://powertronicecu.com/wp-content/uploads/2019/10/PowerTRONIC-Quick-shifter-Installation-Manual.pdf)) says "lower RPMs need higher cut times and higher RPMs need lower cut times". No opened source gives the retard lead, the 35 % knee or the dip depth. On the dip, KTM's Quickshifter+ page ([page](https://www.ktm.com/en-be/tech-guide/quickshifter.html)) states only that the second sensor "reapplies the injection and opens the butterfly valve" after the gear engages, which implies a closed throttle during the shift on that ride-by-wire bike but gives no depth. Catalogue bikes with `rideByWire` (sources in `data/vehicles.js`): Panigale 1199, R1, Ninja H2, ZX-10R 2021, Hayabusa Gen 3, i.e. every quickshift bike. `'updown'` also downshifts clutch closed: ECU throttle blip up to full, integral gain 300 ⚙ so it does not stall under engine friction, drag capped as below, lock-in only between −0.3% and +1% of target speed. With catalog `J_e` (0.10 kg·m² on a 1 L), the R1 takes 0.20 to 0.26 s up and 0.20 s down because of the inertia to decelerate; with 0.035 kg·m², 0.07 to 0.10 s.
- Sequential (`gearbox.type: 'sequential'`, dog-ring race box, paddles): a manual box with `quickshift: 'updown'` forced, so every upshift under throttle (pedal ≥ 5%) and every downshift above `1.2·idle` keeps the clutch closed; the clutch is used from rest, and for an upshift with the throttle lifted (the closed-clutch cut, tried there, waited out its 0.4 s without locking). Upshift: the quickshifter law above, `t_kill` included (no race-box cut time was looked up); never the ride-by-wire dip (a race box cuts the spark with the throttle held). Measured at full throttle on the nine race cars (test rig, 1 ms rows): 56 to 94 ms per upshift, wheel acceleration kept.
- Downshift: throttle blip to target gear speed for automatic and dual-clutch; manual: clutch pulls the engine up.
- Coasting or braking downshift (automatic, dual-clutch; pedal < 5%, target gear above 1.2·idle): target gear clutch preserves pre-shift wheel drag and never pushes; blip aims at 0.97 of target speed with 60 ms speed lead ⚙; ignition cut once projected speed passes target (within 15% ⚙: the kernel responds to throttle 15 to 20 ms late and in pulses), then while on the gear; when coasting, the clutch never pushes (engine friction follows the car alone); closes over 0.1 s ⚙ from −6% ⚙, added braking capped at 0.05 g ⚙ and push at 0.03 g ⚙ until synchronized (±1%). Under braking into a short gear, reflected engine inertia (`J_e·i²/R²`) lowers steady deceleration: a step, not a lurch.

ECU additions to §8:
- Traction control (`tcs`, true by default; `CONTRAT.md` §4b): a regulator, not a switch. Spark retard `300·(κ − 0.12)` ⚙ (max 30° ⚙, acts within the cycle); throttle integral `15·(κ − 0.12 + 0.08·dκ/dt)` ⚙ at max 6/s ⚙ closing, 18/s opening. While the foot is down, `pedal × pedalScale ≥ 0.03` ⚙: never triggers kernel decel fuel cut. A slipping clutch under power (launch, shift) passes at most 0.98 ⚙ of what the tire can take; a launch reaching that cap seeds the integral at the throttle producing that torque, then the engine (not the clutch) holds `1.04·N_L`; an automatic likewise holds the rpm where the turbine reaches grip. Boosted engine (non-empty `induction`): integral reopens half as fast ⚙ (9/s max), since boost lags throttle; closing rate unchanged. Launch control routes through this loop. With TCS off, wheels spin and engine hits the limiter.
- Speed governor (`limiter_kmh`): PI on throttle. `tune.vehicle.limiter: false` removes it.
- Rev governor (`!spec.hardCut`, `spec.limiter !== 'hard'`): PI on the log pedal scale, `s_rev = exp(−z)`, `z = I + k·e`, `e = ω_w·i − ω_set` (the driven wheels' speed times the gear: the engine speed with no filter lag and with the tyre slip, which falls when the throttle closes), `ω_set = redline − 60` rpm ⚙. `k = 4 rad/s ⚙ · J/(1.5·T_op)` with `J = J_e + m_eff·R²/i²` (the engaged gear's reflected inertia), `T_op = (F_aero + F_roll)·R/(i·η) + 0.08·T_max` ⚙ (the torque the throttle sets at the hold; 1.5: throttle area ∝ pedal^1.5, §8). A boosted engine held above half its peak torque (`T_op > 0.5·T_max` ⚙) has the boost lag in the loop: `k` is halved and `İ` quartered ⚙ there (without it the Ram 2500 hunts at top speed, throttle 0.72–0.92, level straying 8.3 dB for 2.3). `İ = 2 rad/s ⚙ · k·e`, at least `0.12·e` ⚙ while `e > 0` and `I < ln 2` (above half throttle the torque barely follows the throttle); `I` clamped to `[0, −ln 0.03]` (the pedal floor), seeded at `ln(T_max/T_op)` when the engine first passes `ω_set`, reset on a shift, in neutral, with the pedal up. It acts only with the driveline on the road and no automatic upshift due (during the 0.6 s shift dwell the full cut holds the engine, so the upshift comes at the end of the dwell): clutch or lock-up closed, no shift, tyre under its force peak (κ < 0.08). Elsewhere (launch, shift, wheelspin, open converter, neutral) the full cut of §8 is the limiter. Measured (`limiter.sh` survey): 1st gear in manual, GT-R 7014–7038 rpm at 0.05 throttle, no cut (main: 70 % cut); top speed, Panigale, Oreca 07, 911 GT3 R: no cut (main: 11 to 20 %). Not held inside gate 8q's 80 rpm band: Panigale in 6th, 11406–11464 rpm at a constant 0.31 throttle (a sawtooth the governor does not cause).

Timers (`run`, `CONTRAT.md` §4), inside the kernel: armed at rest (under 0.5 km/h) or creeping with no throttle (under 10 km/h, pedal under 5%); starts at the first instant, while armed, that pedal ≥ 0.2 and brake < 0.1; stops on returning under 0.5 km/h, or if pedal drops before the car moves. Results persist until the next run; `runReset` stops the car and clears everything.

Out of v1 scope: rolling, wind, and tire noise; other surfaces; CVT; reverse gear.

Targets: in a locked gear, `N = v·i/R` within ±2%; 0–100 km/h within ±15% and top speed within ±7% of rated on naturally aspirated engines; same run within ±10% (0–100) and ±3% (top speed) of a quasi-static integration of the kernel torque curve (`tools/lib/quasistatic.js`).
