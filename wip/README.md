# Work in progress, not verified

Snapshot of scratch work on top of `main`. Nothing here passed the acceptance suites as a whole.

- `src/core/{config,const,net}.js`, `test/core/fixtures/na-reference.json`: reworked stock exhaust line plus the
  tailpipe radiation fix (issues #2, #3, #4). Known to turn gates `8o`, `8p`, `9m` and "pops" worse.
- `wip/diag/`: one-off measurement scripts and a few of their outputs. Paths named `scratch/` pointed to a local
  folder: pass your own tree instead.
- `wip/conduite/`: two gear-change variants of `src/core/vehicle.js` (issue #5).
- `wip/conduite/damped/`: kernel files of the chamber damping trial, with its outputs in `results/` (issue #4).
- `wip/noyau/`: kernel files of the valve boundary trials, when present (issue #6).
- `wip/probe/`: per-cylinder valve tables at 6000 and 13 000 rpm (issue #6).
