# UI i18n (EN + FR toggle)

Scheme: `src/ui/i18n.js` (global `I18N`) holds two dictionaries (`fr`, `en`, 257 keys each), `t(key, vars)`, `dec()`, `unit()` and `label()`. Static text uses `data-i18n="key"` and `data-i18n-attr="attr:key"` in index.html. app.js builds dynamic text with `tr(key)` and, on a language change, re-renders from state (sheet, picker, fields, segs, readouts, status, flags, start button) without touching the audio host or `buildConfig`.
Default: saved `banc-moteur:lang`, else French if `navigator.language` starts with "fr", else English. `<html lang>`, `<title>` and the meta description follow. Toggle: two `aria-pressed` buttons (`#lang-en`, `#lang-fr`) in a `role=group` in the header bar.
Catalogue/layout labels (French, data/ untouched) are translated at display time by an ordered phrase map (`I18N.label`); search matches the French and the English form.

Files: index.html, src/ui/app.js, src/ui/gauges.js (`fireLabel` option), src/ui/style.css (`.lang*` only), src/ui/dom-selftest.js, new src/ui/i18n.js.
Phrase map coverage: all 63 catalogue labels and all 26 layout labels translate with no French word left (checked by script; ids like "Mecachrome", "VTEC" stay as names). Untranslated: none. Examples: "6 à plat biturbo 3,0 L" -> "flat-6 twin-turbo 3.0 L"; "V8 4,2 L atmosphérique" -> "V8 4.2 L naturally aspirated"; "atmo" -> "NA".
English mode: decimal point, "rpm", "hp" (tooltip on the Power readout and sheet row: metric PS, 1 hp = 0.7355 kW), metric units kept. French output unchanged (snapshot test below).

Kernel/host messages that stay French (shown as is, not edited): src/core/induction.js (8 `buildInduction :` messages), src/core/vehicle.js (12 `buildVehicle :` messages), src/audio/stub-core.js (bounds errors, `?stub` only). Known French host strings (src/audio/host.js: 5 messages + the audio path "Fil principal (tampons programmés)") are mapped to English at display time in `I18N.HOST`; the "délai dépassé" timeout is mapped by pattern. config.js messages are already English.

Not done / unsure: (1) No picker "group names" exist in app.js as delivered (flat list, empty state = the "No engine matches" hint), so none were translated; if another agent adds groups they need keys. (2) Wording choices to review: "Level spread" (Écarts de niveau), "Aspiration" (sheet row Admission), "Traction ctrl" (flag), "Shifting" (Auto/Manual label), "Manufacturer" (Constructeur column), "Gasoline" over "Petrol", "NA" for "atmo". (3) Before JS runs, the page shows French (static `lang="fr"`, markup text) and then switches: one-frame flash for English users. (4) No browser here: nothing was checked visually (toggle layout in the bar, the new inner spans in the gas/brake/kbd buttons).

Ending check (real output, exit codes read without a pipe):
- `node src/ui/dom-selftest.js` EXIT=0, last line "assertions: all passed" (all earlier French assertions unchanged, plus new i18n ones: key parity fr/en, `{placeholder}` parity, identical-text allowlist, every markup/app.js key present, French markup == French dictionary, fr->en->fr leaves the whole fake DOM identical, no French-only string or fragment in the English DOM, no control/config sent on switch, English numbers/units/search).
- Break tests, each failed as intended then restored byte-identical: en key removed -> 3 FAILs (parity, markup key, leftover); markup key renamed -> 2 FAILs; English text left French -> FAIL (identical-text allowlist); hard-coded French sheet label in app.js -> FAIL (French-only string in English DOM).
- `node src/audio/stub-selftest.js` EXIT=0; `node src/audio/host-selftest.js` EXIT=0.
- `node --check` EXIT=0 on app.js, gauges.js, i18n.js, dom-selftest.js.
