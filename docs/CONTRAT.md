# Contrat du projet (lead, 2026-12-16)

Simulateur de moteur dans le navigateur. Le son est une sortie du modèle physique, pas un synthé piloté par le régime.
Équations : `docs/PHYSIQUE.md`. Ce fichier fixe les interfaces, les propriétaires de fichiers et les contrôles.

## 1. Règles communes

- Zéro dépendance, zéro étape de build. La page s'ouvre en double-clic (`file://`), en `http://` et dans un artefact claude.ai.
- Scripts classiques, pas de modules ES. Chaque fichier de `src/core/` définit UNE fonction globale `esXxx(ES)` qui ajoute ses membres à `ES`,
  suivie de `if (typeof module !== 'undefined') module.exports = esXxx;`.
- Une fonction `esXxx` ne lit rien hors d'elle-même, sauf `ES` et les globales du langage : son texte (`toString`) est envoyé tel quel à l'AudioWorklet.
- Hasard à graine seulement (`ES.rng(seed)`), jamais `Math.random` dans le noyau : deux rendus identiques donnent les mêmes échantillons.
- Aucune allocation dans `sim.process()`.
- Identifiants et commentaires de code en anglais ; textes de la page et docs en français.
- Tests : `node --test "test/**/*.test.js"` directement (un dossier seul n'est pas accepté par Node 24) (pas de script npm : `cmd` a un PATH vide sur ce poste).
- Pas de git ici : personne ne commit. Chacun n'écrit que dans ses fichiers (§2).

## 2. Propriétaires

| Qui | Fichiers |
|---|---|
| Lead | `docs/**`, `tools/**`, `test/acceptance/**`, première version de `data/layouts.js` |
| Noyau (K) | `src/core/**`, `test/core/**`, sauf les fichiers du véhicule |
| Véhicule (V) | `src/core/vehicle.js`, `test/core/vehicle.test.js`, `docs/rapports/vehicule.md` ; K fait le branchement dans `config.js`, `sim.js` et `index.js` |
| Page (U) | `index.html`, `src/ui/**`, `src/audio/**` |
| Recherche architectures (R1) | `data/layouts.js` (après le lead), `docs/recherche/architectures.md` |
| Recherche catalogue (R2) | `data/engines.js`, `data/vehicles.js`, `docs/recherche/catalogue.md`, `docs/recherche/vehicules.md` |

## 3. Données

### 3.1 `data/layouts.js` — `var ENGINE_LAYOUTS = { [key]: row }`

```js
'f4': { label: '4 à plat (boxer)', layout: 'F', cylinders: 4, bankAngle: 180,
        fire: [0, 360, 180, 540],   // crank angle (deg, 0..720) at which cylinder 1..n fires
        bank: [0, 1, 0, 1],         // bank of cylinder 1..n (0 or 1)
        order: '1-3-2-4', note: '…', source: 'https://…' }
```
`layout` : `I` en ligne, `V`, `F` à plat, `VR`. Clés v1 : `i2-360 i2-180 i2-270 v2-90 v2-45 f2 i3 i4 i4-cross f4 i5 i6 v6-60 v6-90-even v6-90-odd vr6 f6 v8-cross v8-flat v10-72 v10-90-odd v12-60 f12`.

### 3.2 `data/engines.js` — `var ENGINE_CATALOG = [spec, …]`

```js
{ id: 'kia-stinger-33t', make: 'Kia', model: 'Stinger GT', years: '2018-2023', code: 'Lambda II T-GDi',
  label: 'Kia Stinger GT 3.3T · V6 biturbo',
  layoutKey: 'v6-60', cylinders: 6, bore: 92.0, stroke: 83.8, compression: 10.0, displacement_cc: 3342,
  valvesPerCyl: 4, vvt: true, fuel: 'gasoline',            // or 'diesel'
  breath: 1,                                               // optional, 0.5 to 1.6: valve-flow coefficient fitted to the rated power (data/breath.js)
  throttles: 'individual',                                 // optional: one throttle per cylinder as stock (sport bikes, S54, S85, LFA, RB26); absent = single throttle
  inertia_kgm2: 0.025,                                     // optional, 0.005 to 2: crank, flywheel and clutch inertia at the crank; absent = estimated from the displacement
  injection: 'direct',                                     // 'port' | 'direct' | 'dual'
  idle: 700, redline: 6500, position: 'front',             // 'front' | 'mid' | 'rear'
  induction: [{ type: 'turbo', count: 2, arrangement: 'parallel', boost_kPa: 90 }],   // [] = atmosphérique
  // arrangement: 'single' | 'twin-scroll' | 'parallel' | 'sequential' (v1 simulates twin-scroll as single, sequential as parallel)
  // or { type: 'supercharger', kind: 'roots' | 'twinscrew' | 'centrifugal', boost_kPa: 80 }
  exhaust: { layout: 'dual', headers: 'log', crossover: 'none' },   // layout: single|dual ; headers: log|equal|unequal|tri-y ; crossover: none|h|x
  // exhaust.factory: 'quiet' | 'standard' | 'sport', optional: how loud the factory line is; absent = standard; acts on the stock variant only
  firingOrder: '1-2-3-4-5-6',
  rated: { power_kW: 272, power_rpm: 6000, torque_Nm: 510, torque_rpm: 1300 },
  sources: ['https://…'],
  estimated: ['idle', 'boost_kPa', 'exhaust'] }            // fields the cited sources do not confirm ; a name or a dotted path ('rated.power_rpm')
```
`estimated` veut dire « non confirmé par la source citée », pas « inventé » : la page l'affiche « non vérifié ».
Si `boost_kPa` est dans `estimated`, le noyau déduit la pression du couple constructeur (PHYSIQUE §11).
Les deux fichiers finissent par `if (typeof module !== 'undefined') module.exports = …;`.

### 3.3 Réglages (`tune`) — tout champ absent ou `null` garde la valeur du catalogue

```js
{ layoutKey: null,                       // another key with the same cylinder count
  bore: null, stroke: null, compression: null, redline: null, idle: null,
  cam: { duration: 0, overlap: 0 },      // deg added: duration -20..+60, overlap -20..+40
  ignition: { advance: 0, pops: false }, // deg -10..+10 ; pops = pétarades en décélération
  intake: 'stock',                       // 'stock' | 'open' | 'itb'
  induction: null,                       // null = catalogue ; [] = atmo ; else list:
                                         // { type:'turbo', count:1|2, boost_kPa, size:0..1, bov:'recirc'|'atmo'|'none' }
                                         // { type:'supercharger', kind:'roots'|'twinscrew'|'centrifugal', boost_kPa }
  exhaust: { variant: 'stock',           // 'stock' | 'sport' | 'straight' | 'open'
             headers: null, crossover: null, layout: null, diameterScale: 1 },
  vehicle: { mass_kg: null, final: null, ratios: null, gearboxType: null, tire: null, cd: null, frontalArea_m2: null,
             grip: null, drive: null, limiter: true } }   // limiter false = bride de vitesse retirée
```

### 3.4 `data/vehicles.js` — `var VEHICLE_CATALOG = { [id du moteur]: vehicle }` (étape 1b)

```js
'kia-stinger-33t': {
  mass_kg: 1855,                         // curb mass ; the kernel adds a 75 kg driver
  drive: 'rwd',                          // 'fwd' | 'rwd' | 'awd'
  weightFront: 0.52, wheelbase_m: 2.905, cgHeight_m: 0.52,
  gearbox: { type: 'auto',               // 'manual' | 'auto' (torque converter) | 'dct'
             ratios: [3.665, 2.396, 1.610, 1.190, 1.000, 0.826, 0.643, 0.556], final: 3.538 },   // motorcycle: final = primary × sprockets
                                         // gearbox.quickshift: 'up' | 'updown', optional, manual boxes only (sport bikes): clutchless shifts, docs/PHYSIQUE.md §16
  tire: '255/35R19',                     // driven wheels
  grip: 'street',                        // 'street' | 'sport' | 'track' | 'slick'
  cd: 0.30, frontalArea_m2: 2.30,        // with the wings, if any
                                         // downforce_m2: Cz·S, optional, 0..8 (absent = 0); aeroFront: its share on the front axle, optional, 0..1 (absent = weightFront)
  limiter_kmh: 270,                      // null = none
  rated: { zeroTo100_s: 4.9, topSpeed_kmh: 270 },
  sources: ['https://…'], estimated: ['cgHeight_m', 'frontalArea_m2'] }
```
Le véhicule est celui que la source du moteur désigne (même version, même boîte). L'appelant le joint au moteur : `spec.vehicle = VEHICLE_CATALOG[spec.id]`.
Sans `spec.vehicle`, `buildConfig` prend une berline type (1500 kg, traction, 6 rapports) pour que `drive` marche toujours.

## 4. API du noyau (`ES = esLoad()`)

```js
cfg = ES.buildConfig(spec, tune, ENGINE_LAYOUTS)  // pure ; plain JSON-able object ; throws Error with a clear message on invalid input
cal = ES.calibrate(spec, ENGINE_LAYOUTS)          // { refGain, refLevel } ; deterministic ; the caller merges it: Object.assign(cfg, cal)
sim = ES.createSim(cfg, { sampleRate, seed, warm })  // warm: true = turbos already spinning at the boost target (PHYSIQUE §11)
sim.setControls(partial)                          // see below ; merges
sim.process(outL, outR)                           // Float32Array, same length ; fills both
sim.reconfigure(cfg)                              // keeps crank, thermal and turbo state ; fades 30 ms out / 60 ms in
t = sim.telemetry()                               // reused plain object
```
Contrôles : `{ pedal: 0..1, engineOn: bool, loadMode: 'neutral'|'hold'|'gear', holdRpm, gear: 2|3|4, mic: 'rear'|'front'|'cabin'|'chase', room: 'open'|'garage'|'tunnel', dynamics: 0..0.7, volume: 0..1 }`.
Étape 1b, en plus : `loadMode: 'drive'`, `brake: 0..1`, `shiftMode: 'auto'|'manual'`, `gearReq: 0..n` (0 = point mort, lu en `manual`), `tcs: bool` (vrai par défaut), `runReset: entier` (tout changement remet l'auto à l'arrêt et les chronos à zéro), `launch: bool` (faux par défaut ; arme le launch control si `cfg.vehicle.launchControl` existe, ignoré sinon).
Télémétrie 1b, en plus : `speed_kmh, gear (0 = point mort), gearCount, clutch: 0..1, slip, accel_g, distance_m, shifting, tcsActive, speedLimited, launchActive, run` (`launchActive` : le launch control tient le régime). `reconfigure` garde la vitesse, le rapport et les chronos.

Chrono `run` (tout vaut 0 tant que non atteint) : `{ armed, rolling_kmh, t_s, t60mph_s, t100_s, t200_s, t18mile_s, v18mile_kmh, t14mile_s, v14mile_kmh, t12mile_s, v12mile_kmh, t1mile_s, v1mile_kmh, vmax_kmh }`.
- `armed` : l'auto est à l'arrêt (moins de 0,5 km/h) ou rampe sans gaz depuis l'arrêt (moins de 10 km/h, pédale sous 5 %). Les résultats du départ précédent restent affichés.
- Départ : premier instant, auto armée, où la pédale passe 20 % avec le frein sous 10 % : le moment où on écrase, ou le lâcher de frein si le gaz était déjà enfoncé. À cet instant les résultats et la distance repartent de zéro ; `rolling_kmh` garde la vitesse du départ (0 pour un départ arrêté).
- `t_s` court jusqu'au retour à l'arrêt. Distances : 201,168 m, 402,336 m, 804,672 m, 1609,344 m ; `v…_kmh` est la vitesse au passage. `t60mph_s` : 96,56 km/h.
- `spec.vehicle.launchControl: { rpm }` (absent = l'auto n'en a pas) ; règles au §16 de `docs/PHYSIQUE.md`.

Télémétrie, en plus : `spl_dB` (niveau physique au micro). Étape 2 : `blower_rpm` (0 sans compresseur mécanique) ; `turbo_rpm` a une entrée par turbo, aucune tant que l'étape 2 n'est pas livrée.
`cfg.vehicle` existe si et seulement si le noyau sait conduire : la page s'en sert pour activer le mode « Conduite ».
`ES.features = { induction: bool, drive: bool }` : ce que ce noyau simule vraiment. Tant que `induction` est faux, la liste `induction` est acceptée et ignorée, et la page l'écrit en clair sur le groupe « Suralimentation » et sur la fiche des moteurs suralimentés. Aucun réglage muet sans étiquette.
`cfg.induction` porte les valeurs résolues par le noyau (`size`, `boost_kPa`) : la page affiche celles-là.
Télémétrie : `{ rpm, pedal, throttle, map_kPa, boost_kPa, torque_Nm, power_kW, airflow_gps, lambda, egt_K, ve, residual, pmax_bar, backpressure_kPa, turbo_rpm: [], fuelCut, limiter, running, stemRms: { exhaust, intake, mech } }`. `torque_Nm` et `power_kW` : moyennes sur 720°.

Chargement : `src/core/index.js` définit `var ES_PARTS = [esConst, …]` (ordre de chargement) et `function esLoad() { const ES = {}; for (const f of ES_PARTS) f(ES); return ES; }`.
Dans Node, `require('./src/core/index.js')` rend `ES` déjà chargé.

## 4b. Module véhicule (`src/core/vehicle.js`, partie `esVehicle(ES)`)

Aucun son, aucune dépendance au reste du noyau : il se teste seul avec un moteur factice (une courbe de couple).
```js
vcfg = ES.buildVehicle(spec, tune)   // pure, plain JSON-able ; spec.vehicle or the generic saloon ; applies tune.vehicle ; throws a clear Error
veh = ES.createVehicle(vcfg)
veh.setControls(partial)             // { pedal, brake, shiftMode, gearReq, tcs, runReset, launch }
out = veh.step(dt, omega_e, T_net)   // every sample ; omega_e crank speed (rad/s) ; T_net = indicated − friction torque (N·m)
// out, a reused object: { T_clutch,          // N·m taken from the crank: the caller integrates J_e·dω_e/dt = T_net − T_clutch
//                         pedalScale,        // 0..1, multiplies the driver's pedal (traction control, governor, manual-shift lift)
//                                            // the kernel reads pedal x pedalScale under 0.02 as a driver lift (decel fuel cut, pops, idle air):
//                                            // only a real lift (manual shift) may go there; traction control and governor stay at 0.03 or more
//                         pedalMin,          // 0..1, floor on the pedal (downshift blip)
//                         ignCut,            // true: no ignition this cycle (shift cut, launch limiter)
//                         retard_deg }       // ignition retard requested (automatic shift)
veh.telemetry(t)                     // writes the stage 1b fields of §4 into t
veh.reconfigure(vcfg)                // keeps speed, gear (clamped) and timers
```
`cfg.vehicle = ES.buildVehicle(spec, tune)` dans `buildConfig` ; `sim` appelle `step` quand `loadMode` vaut `drive`.

## 5. Hôte audio (`src/audio/host.js`)

- Texte de l'AudioWorklet : `ES_PARTS.map(String).join('\n')`, puis `var ES_PARTS=[noms]`, `esLoad`, puis l'amorce. Essayer `Blob`, puis `data:`, puis un repli sur le fil principal (tampons programmés).
- Messages vers le worklet : `{ type: 'config', cfg }`, `{ type: 'controls', … }`. Vers la page : `{ type: 'telemetry', … }` à 30 Hz.
- `AudioContext` créé au clic seulement. Aucun bouton de téléchargement.
- Tant que le noyau n'est pas livré : `src/audio/stub-core.js` expose les mêmes `ES_PARTS` et `esLoad`, avec la même API.

## 6. Niveau sonore

Le gain de référence vient de `ES.calibrate` : le moteur du catalogue en straight pipe, placé à −15 dBFS. Il ne change ni avec les réglages ni avec la variante d'échappement.
`dynamics = 0` rend les écarts physiques entiers (une ligne d'origine est alors 20 à 35 dB plus bas, donc faible). `dynamics > 0` divise tout écart en dB par `1/(1 − dynamics)` sans jamais inverser l'ordre. `spl_dB` dans la télémétrie donne le niveau physique.
Aucune combinaison de variante, de micro et de lieu ne sature à `volume 1`.

## 7. Contrôles d'acceptation (lead, `node --test "test/acceptance/*.test.js"`)

1. Stabilité : réglages au hasard, sorties finies, |échantillon| ≤ 1.
2. Points de fonctionnement : ralenti tenu, couple et puissance à ±20 % du constructeur, pressions et températures plausibles.
3. Spectre d'ordres à régime fixe : conforme à la cadence d'allumage de chaque architecture.
4. Matrice de sensibilité : chaque commande exposée déplace au moins une mesure dans le sens attendu. Aucun sélecteur mort.
5. Temps réel : coût mesuré du plus gros moteur.
8. Conduite (1b, `drive.test.js`) : régime et vitesse liés par le rapport ; 0 à 100 km/h et vitesse maxi contre une intégration quasi statique de la courbe du noyau, puis contre le constructeur (moteurs atmosphériques) ; adhérence, bride, passages, départ sans calage ; `reconfigure` en pleine accélération garde vitesse et rapport.
9. Suralimentation (étape 2, `induction.test.js`) : la pression monte, tient sa consigne et donne du couple ; temps de réponse ; sifflement lié à l'arbre du turbo et non au vilebrequin ; compresseur mécanique lié au vilebrequin ; soupape de décharge audible.
