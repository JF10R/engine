# Noyau, étape 1 — rapport (2026-12-16, « Décision étape 1 »)

Fichiers : `src/core/{const,dsp,orifice,net,geometry,config,engine,sim,mix,calibrate,index}.js` ; tests `test/core/{orifice,net,sim}.test.js` (18/18) ; bancs `test/core/bench/`.
Mesures : `node --test test/acceptance/gates.test.js`, sondes jetables dans le bloc-notes (chiffres ci-dessous).

## A. Son
- A1 `nzThrottle` 0,01.
- A2 amortissement selon le débit (§3, §4), `f = 0,03` gardé : gate 3 à −21,1 dB (seuil −10 ; −9,4 avant).
  - `M` de tuyau = |p_in − p_out|/(γ·P0) aux deux bouts, lissé 20 ms ; gain `g0·(1 − 0,5·f·M·L/D)` (exp linéarisé). Les tuyaux à gain propre (boîte, chambres) gardent leur gain.
  - Bout ouvert : `ρ_M` agit sur l'écart à la moyenne lente (2 Hz). Sur le signal entier il créait une contre-pression `(1−ρ)·p_in` : V8 334 → 319 kW, gate 2 en échec.
  - Couple avant/après : I4 201/111 kW → 200/110 ; V8 646/334 → 654/334.
- A3 clic `clickGain·(0,35 + 0,65·N/6000)`, `clickGain` 3e-3 → 10 : mécanique au ralenti 65,2 dB SPL (44,7 avant), 5950 PG 103,2 (103,1).
- A4 plafond `gain ≤ 0,25/env` dans `mix.js`.
- A5 calibrage : le niveau du V8 straight monte encore à 0,5 s (14,6/9,2/12,8/13,8/15,2/15,7/16,0/15,9 Pa par pas de 0,25 s). Attente 0,5 → 1,5 s, 2 s simulées au total.
- A6 gate 7 : saut 0,177 pendant l'échange, 0,132 établi (rapport 1,34, limite 1,5) ; 3502 tr/min.

## B. Véhicule
- `vehicle.js` dans `ES_PART_FILES` ; `cfg.vehicle = ES.buildVehicle(spec, tune)` ; `loadMode 'drive'` : `step(dt, ω, T_net)` à chaque échantillon, vilebrequin intégré avec `T_net − T_clutch`.
- Demandes appliquées à l'échantillon suivant : pédale `max(pedalMin, pédale·pedalScale)`, `ignCut` = pas de combustion, `retard_deg` ajouté au CA50.
- `ES.features.drive` est mis par `esLoad` quand la partie véhicule est chargée : une page sans `vehicle.js` garde un noyau sans conduite.
- `drive.test.js` : 12/16. Échecs en section « Gates ».

## C. Plénum en guide d'onde : arrêté (couple > 3 %), retiré du code
- Avant → après, couple PG (N·m) à 2000/3500/5000/6000/6500 :
  - I4 185,2/197,7/193,8/172,8/162,2 → 187,1/198,4/211,7/199,6/188,6.
  - V8 575,2/640,8/618,8/530,2/473,9 → 582,9/640,3/671,7/615,0/554,2.
- 4d : admission d'origine −10,2 → −2,4 dB re 1 Pa ; ITB − origine 31,9 → 24,2 (passe) ; ITB − tube droit +4,3 → +4,3 (échec). 3c inchangée (−12,3 / −13,1).
- Gate 2 I4 casse (126 kW contre 110) ; gate 6 passe (écart V8 corrigé).
- Cause du gain : la jonction est sans perte et garde la même pression statique dans tous les tuyaux. Le conduit reçoit donc ½ρu² gratuitement à l'entrée, comme un orifice de Cd infini.
  - Dans le modèle localisé, la perte d'entrée vaut 1/Cd² − 1 hauteur dynamique : 0,23 à Cd 0,9, 0 à Cd 1. Une entrée en pavillon réelle perd environ 0,05 hauteur.
  - Couple de l'I4 à 6000 tr/min : Cd 0,9 → 172,8 ; Cd 1,0 → 176,8 (+2,3 %) ; Cd 3 (énergie créée) → 194,3 ; chambre → 199,7.
- Entraxe : la doc ne donne pas de valeur, j'ai pris 1,1·alésage ⚙ (`K.boreSpacing`).

## D. Remplissage à haut régime (constat, rien de corrigé)
Les soupapes limitent. VE à 6500 (I4) / 6800 (V8) :
- soupape ×1,1 : +3,2/+3,9 % ; levée ×1,3 : +2,0/+2,3 % ; RFA +20° : +1,6/+3,3 % ; les trois : +4,7/+7,3 %.
- Ap/Av = 3,65 par règle ; indice de Mach ≈ 0,57/0,66, au-delà du coude vers 0,5–0,6.
Ne limitent pas : l'entrée des conduits (Cd 0,9 → 1 : +2,3 % à 6000), les résidus (0,047/0,058), la chaleur aux parois (Cw 3,5 → 1 : VE +1 %).

## Gates (`gates.test.js`)
29 passent, 4 échouent, 1 à faire. 5 : V8 4,12 µs (limite 6). Écrêtage : le contrôle de la gate 6 passe (I4 collecteurs ouverts + ITB, micro rear : 3,84 % avant A4). Bancs `variants.js all "open|itb"` : au plus 0,01 % (F4 open).
- 3b : au lever de pied à 3000 tr/min, −53,4 dB(A) contre −51,4 à pleine charge. Il faut 3 dB d'écart à dynamics 0 et 1,95 dB à 0,35 (−44,1 contre −42,3).
  - Cause : la coupure en décélération laisse la MAP à 11 kPa. Le cylindre aspire alors l'échappement à l'ouverture de soupape.
  - En tube droit : lever de pied −24,8 dB(A), pédale 0,05 avec combustion −30,5, pleine charge −22,3.
  - Proposition : air minimal en décélération (MAP vers 25 kPa). Non appliqué.
- 3c : micro front, ralenti −12,3 dB et lever de pied −13,0 dB dans 4–10 kHz (il faut −15). Le reste de 3c passe.
  - Deux pistes portent le ralenti à parts égales. Le souffle du papillon seul donne −13,6 dB et lève la piste admission de 47 à 58 dB SPL. Les clics seuls donnent −14,0 dB. Les deux coupés : −26,5.
- 4d : ITB 31,9 dB au-dessus de l'admission d'origine (voir C).
- 6 : V8 à 6120 tr/min, origine 32,1 dB(A) sous le tube droit (limite 32). Écrêtage à 0.
- 4f (à faire) : VE 0,880 → 0,883 à 6500 tr/min.

`drive.test.js` : 12 passent, 4 échouent.
- 8a : aucun échantillon en prise avec |glissement| < 0,03. Le pneu donne κ = 0,08·Fx/Fmax : l'I4 traction en 2e à pleine charge glisse de 0,04 à 0,05.
- 8f 458 et M3 : 0 km/h, le moteur cale au ralenti (voir plus bas). C63 et Camry passent (4,13 s / 281 km/h ; 7,90 s / 232).
- 8h : +400 kg donne 10,76 s contre 9,45 s, soit ×1,139 (il faut ×1,15).
- 8e : I4 9,45 s contre 8,85 en quasi statique, 218 km/h contre 220 ; V8 4,23 s contre 4,10, 282 km/h contre 280.

## Vérifications après le rapport
- Tests rejoués à la suite, rien d'autre en cours : noyau 18/18 ; drive 12/16, mêmes échecs. `perf.js 5` : I4 1,87 µs, V8 3,16 µs, contre 1,57/3,11 au lot précédent (pas un A/B dans la même session).
- 8a et 8h relâchés (copie dans le bloc-notes) : le reste passe.
  - 8a : régime contre vitesse de roue `v·(1+glissement)`, à 3 % près.
  - 8h : `last(tr).limiter` tombe sur un échantillon hors coupure (le rupteur bat). Avec « au moins un échantillon », la 1re tenue, le passage demandé en 3e et le refus de rétrograder passent.
- 3b, air en décélération forcé par `_throttle` : MAP 22,9 kPa → lever de pied −55,1 dB(A), soit 3,7 dB sous la pleine charge. Frein moteur −38,2 → −37,4 N·m. Non monotone : MAP 13,9 kPa → −51,6 dB(A).
- Les portes ont tourné après A1–A5 ensemble, pas après chaque point.
- Restes du retrait de C, sans effet : `plenJ`, `plenLines`, boucle `startPipes` (`engine.js`), `plJ`/`nPlJ` (`sim.js`), `K.boreSpacing`. La version chambre est dans le bloc-notes (volatil).
- A3 a éteint le tic d'injecteur : `clickGain + injGain` passe de ×1,67 à ×1,0002. Proposition : `injGain` 6,7. Non appliqué.

## Étape 2, pièces seules (`src/core/induction.js`, `test/core/induction.test.js` 9/9)
- Le fichier n'est pas encore chargé par `index.js` ni par la page. `ES.features.induction` reste faux.
- Contenu :
  - `ES.buildInduction(spec, tune)` résout la taille, la consigne, N_ref, ṁ_ref, J et A_t (A_t par dichotomie, même loi d'orifice que le réseau).
  - `ES.createInduction(cfg, seed, fs)` fournit le turbo (compresseur, turbine, arbre en énergie, wastegate PI), le sifflement, le compresseur mécanique et le sifflement d'engrenage. Entrées et sorties passent par `ind.io` (Float64Array), comme `orificeB`.
  - Aucune allocation : 0 GC sur 2e6 échantillons, mesuré dans un processus fils. La sonde a vu 2 GC sur une boucle qui alloue : elle est peu sensible.
- Constantes ⚙ non mesurées : frottement d'arbre 500 W à N_ref, ralenti de turbo 0,15·N_ref, wastegate jusqu'à 3·A_t, impulseur centrifuge à 60 000 tr/min, fuites, pulsation, rendements.
- Hors de la pièce : soupape de décharge, by-pass du compresseur mécanique. Le souffle du sifflement est centré vers 6 kHz, à mesurer au branchement.
- Plafond : PR_max(1,18·N_ref) = 3,09, soit 212 kPa à débit nul. Une consigne au-dessus laisse l'arbre en butée (9h demande 250).
- Prévision par une boucle jouet (volume de 2,5 L, VE 0,9, 320 K) :
  - 9a : 100/100 kPa à 4000 et 6700 tr/min.
  - 9b : taille 0,2 → 100 kPa à 2500 ; taille 0,9 → 7.
  - 9k : 100 kPa à 2200 (tôt) ; 6 puis 100 kPa à 2200 et 5200 (tard).
  - 9f à 60 kPa : Roots 61, vis 74 (+23 %), centrifuge 47 à 6900 (−22 %).

## Décision n° 2 (R1–R4, injGain)
Suites rejouées à la suite, rien d'autre en cours. Noyau 48/48. Gates 33 passent, 0 échec, 1 à faire (4f). Drive 15/16 (8f 458). Catalogue : ralenti 42/42 ; échouent 22 puissances et 3 couples (calage `breath`, au chef). `perf.js` : I4 1,84 µs, V8 3,13 µs ; gate 5 : V8 3,69 µs.
- R1 : règles §5/§6 appliquées aux valeurs ⚙ du chef. Ralenti seul, 4,5 s : 16/42 ; le reste tournait 15–25 % trop haut, intégrateur de MAP parti de 35 kPa et bloqué au-dessus de ralenti+200. Départ à 28 kPa (`K.idleMapI0`) : 42/42, aucun calage. « Came +50° : plus de résidus » passe.
- R2 : 22 kPa retenu. Marge 3b (dB(A), dyn 0 / 0,35) : 22 → 0,9/1,3 ; 25 → 0,7/1,1 ; 28 → 0,0/0,4 ; 30 → −0,5/−0,1. Lever de pied / pleine charge : origine −53,3/−51,4 → −55,4/−51,4 ; tube droit −24,8/−22,3 → −26,3/−22,4. Pas en ITB.
- R3 : `nzThrottleFc` 4000. Passe-bas méca front 3 kHz : 3c passe (−16,6/−15,2) mais casse « micro rear → front » (écart 2–8 kHz −0,79 dB, il faut 1). Retenu 2 kHz et gain admission front 0,55 : écart −1,59, 3c −16,8/−15,5. À 3 kHz/0,5 : sensibilité rouge.
- R4 (version Cd 0,95, remplacée) : couple à 3 % du localisé Cd 1 ; tronçon de 0,1 m : I4 −8,6 % à 6500.
- `breath` : agit sur les soupapes (I4 à 6000 : 176,9 → 187,3 N·m de 1,0 à 1,2). `data/breath.js` remis vide après le passage à la jonction sans perte.
- `injGain` 6,7. 8f 458 : ne cale plus ; 0–100 en 3,93 s (publié 3,4), 316 km/h (325) ; puissance catalogue 284/419 kW.
- Reste mort : aucun des restes de C (tous repris par la chambre). `K.volPipeCd` retiré ; plus aucun moteur n'a de nœud volume (`B.volume` sert aux tests réseau et servira à l'étape 2).

## R4 corrigé et ablation R1 (même jour)
Jonction sans perte, sans orifice ; `data/breath.js` vide. Noyau 48/48 ; gates 31/2/1 (2 I4 125 kW contre 110, attend `breath` < 1 ; 4e +1,9 % à 5000, il faut +2 %) ; drive 15/16 (8f Camry 246 km/h contre 210 non confirmés).
- Couple PG 2000…6500 : I4 187,0/198,3/211,6/199,7/188,7 ; V8 582,4/640,2/671,6/615,1/553,9. 4d : 24,2 dB ; +4,3.
- `breath` 1 : I4 127,1 kW / 202,9 N·m ; V8 380,4 kW / 659,5 N·m. V8 à 6800 : 0,7 → 247,1 ; 1,0 → 380,4 ; 1,3 → 443,5 ; 1,6 → 479,8 kW.
- Calages (porte catalogue), copie du bloc-notes : avant 17 ; régulateur (MAP 28 + levée de l'attente après démarrage) 22 ; + calage variable 7 ; + plafond 30° 7 ; + loi adoucie 0. Sans plafond : 4 (S2000, Ducati, R1, H2). Sans la levée d'attente : 0 ; elle n'est pas en production.
- Plafond 30°, couple pleine charge : S2000 −9,7/−2,3/+11,0 % ; motos jusqu'à −19,9 %. Arrêté (> 3 %), décision au chef.

## Observé, non corrigé
- MAP de ralenti 22–25 kPa sur la plupart des moteurs du catalogue ; §15 donne 25–45 kPa.
- §5 (volume) dit encore qu'un tuyau s'y branche par un orifice `0.9·A` : plus aucun volume dans les moteurs.
- `test/core/vehicle.test.js` « cost » : 207 ns/appel (limite 150), lancé seul.
- `src/ui/app.js:43,237` et `src/audio/stub-selftest.js:8` utilisent encore `refFlow`.

## Frottement par vitesse de piston, régulateur sous charge, copie snap-etape1
- §7 : `fmep = 1.0 + 0.0244·Sp + 0.00243·Sp²` bar. kW au régime constructeur, avant → après : R1 74,9 → 106,1 ; Panigale 94,6 → 109,5 ; Harley 74,4 → 70,4 ; Camry 138,8 → 130,5 ; test-i4 127,07 → 127,11 ; test-v8 380,4 → 371,9.
- Régulateur sous charge : voir `noyau-ralenti-charge.md`. Revérifié : « every car holds » 12 → 5 échecs, aucun moteur arrêté.
- Suites (série, breath vide) : noyau 48/48 ; gates 30/3/1 (2 I4, 4e, « came +50° », ce dernier vert à tort avant : moteur calé) ; drive 16/20 (8f Camry, 8l/8m/8n nouveaux) ; catalogue ralenti 42/42.
- Copie `snap-etape1` faite dans le bloc-notes ; branchement de l'étape 2 en attente des décisions du chef.
