# Kernel: a cut cycle is louder than a firing one (tree: scratch/pcut = HEAD + exhaust lot)

**Verdict: partly fixed.** I fixed one real physics error, the tip radiation law, which takes the settled-cut excess away. The main defect is still there: on the H2 the tip source gets +8 dB louder within one cycle of the cut. 8p stays red.

**Fixed cause (a): the tip radiated dm/dt, not rho0·dQ/dt.**
- Proof: the old law misses the factor T/T0. In a cut the tip gas cools from 747 K to 344 K (H2, 1.2 s, cutdiag.js), so the cold cut was over-weighted by 20·log(747/344) = 6.7 dB.
- Fix, in `src/core/net.js`: per-end factor `N.oeTk = T_pipe/K.tRadRef` (exhaust ends only), set in netSetTemps and applied to oeS in netOpenEnds. Intake ends stay at 1.
- New constant in `src/core/const.js`: `tRadRef: 700` K. It keeps the old calibration for a firing tip near wide open.
- Side effect: firing exhaust stem moves +0.5 dB on the H2 at 13000 rpm and -0.1 dB on test-v8 at 5500. Idle tips are colder and fall more: test-i4 NA peak 0.1376 → 0.1134 (-1.7 dB). `na-reference.json` was regenerated.

**cutrepro, exhaust source in the cut vs firing (60-160 ms / settled), and output change:**

| Tree | H2 @13000 source | H2 output | test-v8 @5500 source | test-v8 output |
|---|---|---|---|---|
| pcut-head | +2.1 / -0.5 | -0.5 / -2.3 | -1.9 / +3.0 | -0.9 / +2.9 |
| pcut as given | +2.7 / +1.0 | +5.5 / -2.7 | -3.3 / +3.3 | -4.8 / -1.9 |
| after the fix | +1.6 / -2.5 | +3.5 / -7.7 | -3.6 / -0.7 | -6.4 / -5.6 |

**Not fixed (b): the cold line retunes.** I held the exhaust-line temperature at its firing value during the cut (before the fix). The test-v8 stem after 1.2 s of cut then falls from 21.7 to 10.3 dB (firing is 10.3). The cause: in the 380 Hz band (the firing frequency) the tip rises +26.6 dB while the port falls -6 dB. A cold line puts a weakly damped resonance onto a firing harmonic. The likely fix is a line temperature that follows the wall over seconds, not the port gas (tPortTau 0.3 s). It is not done: when I tried it, it made the H2 worse at 160-660 ms (18.8 vs 13.6 dB).

**Not fixed, the main H2 defect: the motored exhaust stroke itself.**
- Test conditions: speed held stiff (holdBw ×20) and line temperature frozen, so neither the speed sag nor the temperature is involved.
- Result: the H2 tip source goes from 13.0 to 20.9 dB within 10 ms (one cycle) and stays there.
- Ruled out:
  - the speed sag and the line temperature (held fixed above);
  - the open-end and pipe damping: tip Mach only moves 0.257 → 0.246.
- Evidence (cutwave.js):
  - Firing: Pevo is 10.7 bar, and the cylinder at 320° is 1.6 bar.
  - Motored: Pevo is 2.2 bar, but the cylinder at 320° is 3.6 bar. The piston forces a charge 4.7× denser through the closing valve.
  - The port reaches -227 kPa gauge in both firing and cut. That is below absolute zero, so the linear waveguide is out of its range.
- Hot walls in the cut (wallT 1100 K) cut the port peak from 250 to 145 kPa, but the tip is still +5 dB.
- Next lot: the exhaust-stroke pumping pulse and a pressure floor in the waveguide.

**Ending checks (pcut, after the fix):**
- **drive 8p: red.**
  - After: cuts 8.0 / 8.0 / 7.8 dB louder; overrun at 12827 rpm is 3.8 dB above full throttle (needs 6 dB under).
  - pcut before the fix: 8.2 / 8.2 / 8.0, overrun 3.9.
  - pcut-head: 3.5 / 4.1 / 4.8, brake lines 6.4 / 5.5 / 5.6, overrun at 3348 rpm 13.0.
  - Re-measure item 3, braking downshift: the brake lines are green in pcut both before and after the fix. Only pcut-head has them red.
- **drive 8o: red, 8 lines, against 2 at HEAD (v8-manual 2→3 5.0, v8-lc 9.3).** The exhaust lot caused this, not this fix: pcut before the fix already had 8 lines.
  - After: v8 7.7 / 6.8 / 7.7; dct 1→2 4.2, 2→3 10.0, 3→4 8.4; manual 2→3 7.0; i4 launch 7.7.
  - Before the fix: v8 7.4 / 6.5 / 7.3; dct 9.3 / 7.8; manual 8.0; i4 launch 7.8; i4 2→3 4.2.
- **gates: 31/36.** Red only on 2 (test-i4), 4d and 4e. 3d, 3e and "pops on overrun: louder" are green.
- **induction: 12/13.** 9m is still red at -17.7 dB, as it was with the exhaust lot.
- **core: 60/60** after regenerating na-reference.json.

**What this does not cover:** the 8p cut excess (the source onset), the cold-line retune, 8o (caused by the exhaust lot), and 9m.

## Round 2 (tree: scratch/pcut, 2026-12-16)

**Verdict: below-vacuum fixed (floor 1 kPa abs). 8p still red. The cut itself is not quieter; the firing reference rose.** H2 cut 60-160 ms exhaust 14.7 → 14.5 dB, firing 13.1 → 16.9 dB (cutrepro, `diag/cr-r2b.txt`).

**Cause.** No pipe end was held above vacuum. A blowdown pulse reflects at the open tip as an equal rarefaction; the closed valve doubles it.
- Proof (`diag/floorprobe.js`, H2 firing @13000): exhaust-end minimum is -144 kPa abs in snap-coupure (-138 in pcut, read before the floor).
- In pcut, 37.7% of H2 samples (test-v8 @5500: 5.6%) have an exhaust end under 1 kPa abs.
- The `a < 100` clamps in orifice.js and sim.js only shield the flow law; P0+2·pin at port 0 still reaches -308 kPa.

**Fix.**
- `src/core/net.js:177-181` (netWrite) raises pout so that P0+pin+pout >= K.pFloor at every pipe end.
- `src/core/const.js:52` sets `pFloor: 1000`. 1/10/30 kPa give the same H2 result; test-v8 firing drops 3 dB at 30 kPa.
- After the fix, port 0 minimum = 1.0 kPa abs.

**cutrepro, exhaust source in the cut vs firing (60-160 ms / settled) | output (60-160 ms / settled):**
- H2: round 1 +1.6 / -2.5 | +3.5 / -7.7; round 2 -2.5 / -6.7 | -0.5 / -9.6.
- test-v8: round 1 -3.6 / -0.7 | -6.4 / -5.6; round 2 -3.5 / -0.1 | -6.9 / -4.5.

**Firing state moved.**
- H2 @13000: torque 119 → 133, air 183 → 199 g/s, Pevo 10.7 → 11.4 bar. Cause unknown, not measured.
- test-v8 @5500: exhaust 10.2 → 9.8 dB.
- na-reference regenerated: test-v8 peak +0.06 dB; test-i4 and lift-swap hashes unchanged.

**Ending checks.**
- 8p red: cuts 8.4 / 7.8 / 6.7 / 7.5 dB louder (r1 8.0 / 8.0 / 7.8). Overrun -0.6 dB (r1 +3.8, needs -6). New red: 3→2 brake 6.1.
- 8o: 7 lines (r1 8; dct 1→2 gone, manual 2→3 7.0 → 6.1).
- gates 31 pass / 3 fail of 36 (2, 4d, 4e: same as r1). induction 12/13 (9m -17.7). core 60/60.

**Not covered.**
- Why 8p stays +8 dB. I could not rerun the stiff-speed test: cutdiag2 gives the same output as cutdiag, freeze not engaged. Unstiffened cutdiag gives cut 0-160 oeS 15.7 → 13.8 dB.
- Task 2 (whether the motored pulse is physical): not done.
- The floor adds mass at a floored valve or orifice end; it is not mass-consistent with the orifice law.

## Lot A — radiation fix alone on HEAD
- State: HEAD 07229dc + oeTk radiation factor (net.js) + K.tRadRef 700; copy snap-rad. na-reference: test-i4 peak 0.0984->0.0812, test-v8 0.0675->0.0444, lift-swap 0.711->0.661 (all L/R hashes change).
- Core 61/61, induction 13/13. 8o: 1 red (lc off brake 9.1 dB; manual 2->3 now green). 8p red: cuts 3.4/4.0/4.7 dB, downshifts 5.3-6.2, overrun +9.5 dB (was 13.0, need <=6). Gates reds 2, 3d, 3e, 4d, 4e as HEAD.
- cutrepro "=>" h2: source +1.5/-4.0 (HEAD +2.1/-0.5), out -1.0/-2.9; v8: -2.4/-0.9 (HEAD -1.9/+3.0), out -1.1/+2.7.
- WORSE than HEAD: gate 3c (4-10 kHz hiss: idle -14.6, lift-off -14.0 dB; green on HEAD).

## Décision (lead) et limite connue
Plancher de pression rejeté ; correctif de rayonnement T/T0 retenu dans la copie du lot échappement (snap-coupure), livré avec lui, pas seul (lot A annulé). Limite connue : en charge à 13 000 tr/min, 37,7 % des échantillons d'extrémité d'échappement de la H2 sont sous 1 kPa abs (guide d'ondes linéaire hors domaine).

## Diagnostic H1/H2 (temperature at the tip in a cut)
- Bed banc-echappement, kawasaki-ninja-h2 held at 13 000 rpm, holdBw x20 (cut rpm 12 870-12 920). Probe scratch/bdiag-probe/h1h2.js (Hann-windowed, mean removed; out p3-bed.txt, p3-frozen.txt, p2-*.txt). EVO figures: cutdiag2 (unstiffened, cut at 11 513 rpm).
- Model line 20.7 L, all in series (keys t0:0..6): primaries 0.96, collector+pipes 2.35, resonator 5.18, pipe 1.19, muffler 10.5, tip 0.48. Flush V/Q (Q at tip T) 56 ms firing, 64-79 ms in the cut; up to the resonator 3.3 L, ~11 ms.

| cut cycle (9.2 ms) | gas leaving cyl | Tport = egt | tip pT (oeTk) | V/Q | tip source (firing 13.0 dB) |
|---|---|---|---|---|---|
| 0 / 1 / 3 | 786 / 472 / 448 K | 1369 / 1346 / 1300 | 745 (1.06) / 735 / 716 | 69 / 74 / 74 ms | 12.9 / 19.2 / 21.2 dB |
| 6 / 10 (102 ms) | 444 / 447 K | 1234 / 1154 | 688 (0.98) / 655 (0.94) | 72 / 79 ms | 22.6 / 22.1 dB |

- H1: wrong at the tip in the 8p window. Gas leaving is 450 K from cycle 1, but by transport the tip still holds pre-cut gas for ~60-80 ms, so a hot oeTk there is right. Right upstream: primaries/collector flush in ~1 cycle, the line follows a 0.3 s lag.
- H2: premise holds, corollary fails. Trapped mass at EVO equal (10.71 bar/1819 K vs 2.16 bar/369 K: P/T 5.89 vs 5.85e-3). Valve flow (sum of 4) peaks 449 g/s early / 352 settled vs 303 firing; f1-f4 194/53/26/7 and 144/51/10/2 vs 68/20/4/10 g/s.
- Tip flow (f = 433 Hz) firing: peak 209 g/s, f1-f4 8.3/5.1/0.3/1.1 g/s. Cut 100-175 ms: 213, 25.8/9.3/1.7/0.1. Settled 1.2 s: 192, 22.3/7.1/1.1/0.1 (f1 +9.9 / +8.6 dB). Check: src_f1 = 0.159*oeTk*2*pi*f*flow_f1 matches to 0.1 dB.
- Line T frozen (bdiag, tau 1e9): every cut cycle is +7 to +9 dB over firing, settled +8.5. The excess is the motored pumped pulse, not T. A cold tip (oeTk 0.49) buys at most -6.7 dB: settled source -0.8 dB rms on the bed.
- Early cut (100-175 ms): f1-f4 carry 61 % of source power; H5-12, half orders and 750 Hz multiples ~0 %. The rest is smear from the changing level.
- Trial (bdiag, line temps follow the gas leaving, new S.Tline, egt keeps Tport). tau 70 ms: 8p cuts 7.8/8.4/7.9 dB (bed 8.0/8.0/7.8), 8o red. Gates reds 2, 4d, 4e; induction 12/13 (9m); core 60/61, NA bit-identical red, bed not re-run. tau 10 ms (faster than flush, a bound): 8p cuts 3.9/4.0/4.3, overrun +3.3 (bed +3.7).
- Model should: per-section transport T (delay = upstream volume / Q). Physical, but ~0 dB at the tip within 64 ms. 8p needs the motored pulse checked: f1 +9 dB over firing, 449 g/s vs the hand estimate ~300.
- Not covered: per-cylinder valve waveform vs a 1-D reference; wall heat into the cold slug.

## Diagnostic débit de soupape et pression de port
- Setup: bed physics plus one read-only hook after sim.js:191 (copy `bdiag2`). H2, speed held stiff (holdBw x20), pedal 1, cylinder 0. Firing = the cycle after 2.5 s; motored = the cycle starting 0.2 s after `motored:true`. Rows are 20° bin means, ph from cyl-0 firing TDC. a2 = P0+2·pe (sim.js:187), clamped to 100 Pa. port = raw a2 + Z·me, what the network gets. est ch = CdA·P·sqrt(γ/RT)·(2/(γ+1))^((γ+1)/(2(γ-1))). est disp = ρcyl·(−dV/dt). Full tables: scratch/bdiag-probe/valve-{13000,6000}.txt.
- 13 000 rpm. F = firing, M = motored. Columns: g/s | Pcyl bar | a2 raw→used kPa | port kPa abs | p2/p1 | choked % | est ch | est disp (g/s).
  - F 120°: 48 | 9.85 | 88→88 | 140 | 0.14 | 100 | 46 | 0. F 160°: 275 | 6.28 | 48→48 | 345 | 0.57 | 33 | 277 | 0. F 180°: 271 | 4.78 | 72→72 | 364 | 0.78 | 0 | 321 | 17.
  - F 220°: 203 | 3.00 | −64→2 | 155 | 0.76 | 0 | 230 | 80. F 260°: 148 | 2.14 | −283→0.1 | −124 | 0.77 | 0 | 173 | 105. F 300°: 106 | 1.57 | −122→0.1 | −9 | 0.77 | 0 | 128 | 81.
  - M 140°: 101 | 1.62 | −46→0.1 | 44 | 0.56 | 33 | 101 | 0. M 220°: −99 | 1.84 | 279→279 | 192 | 1.04 | 0 | 274 | 169. M 260°: 195 | 2.80 | 84→84 | 257 | 0.93 | 0 | 387 | 384.
  - M 300°: 324 | 3.97 | 52→52 | 339 | 0.88 | 0 | 503 | 473. M 320°: 323 | 4.55 | 44→44 | 331 | 0.77 | 0 | 401 | 371. M 360°: 32 | 1.80 | −87→0.1 | −58 | 0.14 | 100 | 33 | 1.
  - Exhaust-end samples below 1 kPa abs (4 cylinders, one whole cycle): port F 10.6 % (min −135 kPa abs), M 20.8 % (min −229). Raw a2 < 1 kPa: F 15.2 % (valve-open 42.3 %), M 27.1 % (35.7 %). The lead's 37.7 % is not reconciled: its definition was not found.
- 6000 rpm. F peaks at 142 g/s at 160° (est ch 145, choked to 140°). a2 goes negative only at 180-200° (−59/−68 kPa). M peaks at 120 g/s at 300°. Pcyl stays ≤ 1.43 bar and flow ≈ est disp (114 vs 113 at 280°); it never chokes. Samples below 1 kPa: F 0.7 % (min −9 kPa abs), M 0.0 % (min +39).
- How 13 000 differs: during the motored exhaust stroke the valve passes 287-324 g/s while the piston pushes 458-473. Pcyl therefore climbs from 1.5 to 4.55 bar, and the motored peak (324) exceeds the firing peak (275). The cylinder also takes −99 g/s of backflow at 200-220°, when the port wave is at 279 kPa.
- Verdict:
  1. Motored pulse: within both bounds, not inflated by the sub-zero port. At 260-320° a2 is unclamped (31-84 kPa) and the flow is unchoked, at 63-87 % of est disp and 51-81 % of est ch. This is valve-limited piston pumping of a full boosted charge: pedal stays 1 through the cut (Pcyl at EVO 1.62 bar). Net 0.37 g/cycle motored vs 0.46 g firing (rows x 0.256 ms). The firing figure cross-checks with the h1h2 tip mean: 198 g/s → 0.457 g/cyl/cycle. The summed 449 g/s ≈ this 324 plus the 101-116 g/s early pulse of the cylinder 180° behind.
  2. Firing blowdown peak is the right size: 275 g/s at 160° = est ch 277, choked at 120-160°. But that match uses the same CdA and P on both sides, so it checks the law's constant, not the valve area or the cylinder state. me never exceeds mch = k·P/(1+k·Zc) (orifice.js:17). The clamp (sim.js:187) can only lower flow. Even so, the tail is shaped by the sub-zero wave: the clamped rows 220-300° carry 43 % of the cycle mass (758 of 1781 row-sum), at 1.3-2.5x est disp. Also, the orifice solves against clamped a2 + Z·me while the network gets raw a2 + Z·me (sim.js:191). The two differ by up to 283 kPa.
  3. Sub-zero port pressure comes from the linear junction (net.js:190-192: pj = (2Σpin·Y + ext)/ΣY, pout = pj − pin). Measured at the far end of the cyl-0 primary: pri0-3 + coll0 meet there, and each primary has r = −0.773. The blowdown leaves at +263 kPa gauge (180°). The reflection returns after 2·0.37 m / 723 m/s ≈ 1.0 ms ≈ 80° at about −200 kPa, giving a2 = −283 kPa at 260°. Linear superposition has no floor at 0 abs. At 6000 rpm the pulse is +124 kPa gauge, so the dip is shallow.
- Not covered: a 1-D nonlinear reference; whether pedal 1 should keep boost through the cut.

## Frontière de soupape cohérente (option 1)
- Change: sim.js:187 `a2 = P0 + 2*pe` and sim.js:200 `a1 = P0 + 2*pr`, the `< 100 Pa` clamps removed. Law: the orifice solves against the same port pressure the network gets, p2 = P0 + 2·pe + Z·me = P0 + pin + pout, so the gap is zero and mass stays exact. orifice.js unchanged: it tests choked first (p2 ≤ b·p1, which includes p2 ≤ 0), otherwise it takes the larger root in (m*, mch). No NaN, because cylinder P > 0. New test test/core/valve-boundary.test.js: (1) a2 ≤ 0 gives finite flow, antisymmetric under side swap; a sweep a2 −3e5..3e5 × Z2 checks the §2 residual < 1e-9, subsonic cases with a2 < 0 included. (2) pin forced −120 kPa on one primary: over one cycle Σme = Σ(pout−pin)/Z within 1e-9, gap ≤ 1e-6 Pa. On the baseline (2) fails, at the count of a2 ≤ 0 calls (clamped).
- Intake: same flaw (clamped a1 vs raw pout[r] = pr − Z·mi), same one-line fix, done. No torque effect at the rated points (variant with the intake clamp kept: identical to 3 decimals).
- Table. Before → after. a = pvb-a0 → pvb-a, b = banc-echappement → pvb-b. Gap = max |a2 used − (P0 + 2·pe)| over valve-open samples, 4 cylinders.
  | check | before | after |
  |---|---|---|
  | H2 13k firing, cyl 0, a: mass share 220–300° / ṁ÷disp / gap | 36.7 % / 1.71 / 276.6 kPa | 38.0 % / 1.96 / 0 Pa |
  | same, motored, a | 26.3 % / 0.27 / 139.7 kPa | 27.4 % / 0.28 / 0 Pa |
  | same, firing / motored, b (gap) | 36.4 % / 1.70 (295.7 kPa) / 29.4 % (145.6 kPa) | 38.0 % / 2.00 / 29.7 % (0 Pa both) |
  | torque N·m, a: H2@11000, R1@13500, 1199@10750 | 130.13, 96.34, 106.81 | 130.25, 91.44 (−5.1 %), 107.17 |
  | ZX-10R@13200, S1000RR@13500, GT3 R@8400 | 95.98, 101.66, 467.13 | 94.66 (−1.4 %), 100.05 (−1.6 %), 468.26 |
  | test-v8, test-i4, camry (na-reference green) | 520.791, 195.987, 218.696 | identical |
  | a: core / gates / induction / drive | — / reds 2,3d,3e,4d,4e / 13/13 / 20/22 | 63/63 (step 96 ns) / same lines / 13/13 / 20/22 |
  | 8p 1→2, 2→3, 3→4 cuts (dB louder than pull), a / b | 3.5, 4.1, 4.8 / 8.0, 8.0, 7.8 | 3.8, 3.9, 5.1 / 8.0, 7.8, 7.8 (≤ 0.3 dB each) |
  | b: cutrepro exhaust source 13k (60–160 ms / settled) | +1.6 / −2.5 dB | +1.5 / −3.4 dB (6k: −3.7 / −10.4 → −3.7 / −10.5) |
- 8p/8o lines not like for like (the timeline shifts). a 8p: new 4→5 cut 3.4 dB and comeback 4.5 dB, 5→4 brake; 3→2 and 2→1 brake lines gone. a 8o: v8-manual 2→3 (5.0 dB) now passes, lc 9.3 dB stays. b 8p: new 4→5 cut 7.9, 5→4 and 3→2 brake; overrun moved 12827 → 11736 rpm (+3.8 → −0.2 dB, other point). b 8o: 8 lines both, v8-manual 2→3 7.0 → 4.9 dB.
- test-v8 is bit-identical at steady state (na-reference) but not in drive shift transients: a clamp (exhaust or intake, not separated) fired there.
- Not covered: the mass excess at 220–300° stays and grows slightly, because the clamp had been throttling it. Its root is still the linear junction's sub-zero port (previous section). net.js:202/204 (netOrifices) keeps the same clamp: not a valve, not touched. The boundary test covers the exhaust side only.
- Copies: scratch/pvb-a and scratch/pvb-b (same two lines + the test). Probe: scratch/pvb-probe/valve2.js on hooked copies scratch/hk-a0, hk-a, hk-be, hk-b.

## Estimation : variables d'onde d'amplitude finie (Riemann / Benson), sans code
- Ordre de grandeur (γ = 1,4, X = (p/P0)^(1/7)) : pulsation de 3,6 bar réfléchie à −0,773. L'onde réfléchie vaut 0,31 bar abs, contre −1,0 en linéaire. À la soupape fermée (doublement), le port descend à 0,07 bar abs contre −3,0 en linéaire. X ne passe sous 0 qu'au-delà d'une pulsation d'environ 33 bar. D'accord avec le lead : l'écart compte au-dessus de 10 000 tr/min environ et sur les moteurs suralimentés. À faible amplitude, X linéarisé redonne exactement l'acoustique actuelle.
- Fichiers touchés :
  - net.js : conversion aux extrémités des tuyaux, bouts fermés et ouverts, rayonnement (ρ0·dQ/dt à partir de u), jonctions à N branches, volumes, orifices entre tuyaux (catalyseur, chicane, papillon) ;
  - sim.js : soupapes d'échappement et d'admission (orifice en X, Newton, branche sonique) ;
  - orifice.js : loi en X ;
  - induction.js : turbine, compresseur, soupape de décharge, par les pressions d'io.
  Les lignes à retard restent telles quelles, elles portent X au lieu de p.
- Ce qui reste valable : ralenti, charge partielle et atmosphériques à régime modéré (premier ordre identique). À refaire : `breath` de tous les moteurs, niveaux pleine charge, marges 9m et 3d/3e.
- Étapes, chacune testable seule, par lots de 45 min :
  1. Conversions, bouts et jonction à deux tuyaux. Test : petite amplitude égale au linéaire à 1e-3.
  2. Soupapes. Test de masse sur un cycle.
  3. Jonctions N et volumes : jonction à pression commune itérative, conservant la masse.
  4. Orifices entre tuyaux, sortie et rayonnement.
  5. Turbo et compresseur.
  6. Coût par échantillon (pow 1/7 et puissance 7 à chaque extrémité : tables ou exp/log ; porte 5).
- Durée : 6 à 8 lots de 45 min, environ 5 à 6 h, plus le recalage et les portes côté lead. Risques : le coût (porte 5) ; l'interface chaud/froid, puisque le modèle reste homentropique par tuyau, sans niveau d'entropie de Benson.
