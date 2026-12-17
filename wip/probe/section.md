## Diagnostic H1/H2 (temperature at the tip in a cut)
- Bed banc-echappement, kawasaki-ninja-h2 held at 13 000 rpm, holdBw x20 (cut rpm 12 870-12 920). Probe scratchpad/bdiag-probe/h1h2.js (Hann-windowed, mean removed; out p3-bed.txt, p3-frozen.txt, p2-*.txt). EVO figures: cutdiag2 (unstiffened, cut at 11 513 rpm).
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
