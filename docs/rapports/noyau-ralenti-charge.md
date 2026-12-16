# Noyau : ralenti sous charge du convertisseur

Verdict :

- **A non tenu.** Au test A, le seul moteur calé (Ram) ne cale plus, et les échecs « rpm on the brake » passent de 12 à 5.
  - B58, ZL1 et C63 W205 manquent le seuil de 5 à 13 rpm.
  - Giulia et Ram sont à environ 10 points.
- **B tenu en moyenne par cycle, pas en brut.** L'ondulation à l'allumage suffit à dépasser le ±5 % brut.
- **C non tenu, arbitrage du lead.** Le gate 4 « cam +50° » passe au rouge parce que son ancien vert venait d'un moteur calé (§C).

## Ce qui a changé

- **Feed-forward** : `S.tLoad` = `T_clutch` (> 0) ramené au régime de ralenti (×(idle/rpmF)², borné 0,5..3), filtré 10 Hz.
  - Essence : ΔMAP = T·4π·R·T0/(η·qAir·Vd), ajouté à la cible MAP.
  - Diesel : Δf = T·4π·R·T0·1,25·AFRs/(η·LHV·P0·Vd), ajouté au gouverneur, le plafond monte de Δf.
  - ITB : le débit-papillon est multiplié par (1 + ΔMAP/mapI).
- **Reprise** : le gain P est ×3 sous la consigne, sur la boucle régime→MAP et sur la boucle MAP→papillon.
- **Remplissage collecteur** : si le déficit MAP relatif dépasse 0,1, le papillon s'ouvre fort.
- **Diesel** : carburant de démarrage `fuelFrac` 0,1 → 0,5 (init).
  - Ce qui le prouve : en ne changeant que le carburant des cylindres décidés à l'ouverture, le Ram en drive cale à 0,2 et survit à 0,35 (min 296 rpm) et à 0,5 (min 363 rpm).
  - Ce n'est lu que par le diesel : `decide()`, le gouverneur et la télémétrie, d'après une recherche dans tout le dépôt.
- **Constantes ajoutées** (`ES.K`) : `idleFfEta: 0.38`, `idleKpUp: 3`, `idleFillE: 0.1`, `idleFillK: 300`.

## A. Catalogue « every car holds » (min brut sur 1 s, seuil 75 %)

- **Avant** : 12 échecs, dont Ram moteur calé (chiffres du lead).
- **Après** : 0 calé, 5 échecs.

Sonde (après) : freinage + reset, échantillon par bloc de 128 ; écart et retour en moyenne par cycle.

| Voiture | Test | Sonde brut min | Sonde moy. min | Écart après 1 s | Retour ±5 % |
|---|---|---|---|---|---|
| B58 | 520/700 (74,3 %) | 74,1 % | 85,5 % | 2,3 % | 0,42 s |
| ZL1 | 512/700 (73,1 %) | 71,9 % | 83,1 % | 4,6 % | 0,68 s |
| C63 W205 | 518/700 (74,0 %) | 71,6 % | 83,1 % | 2,8 % | 0,64 s |
| Giulia | 608/950 (64,0 %) | 62,6 % | 77,1 % | 5,4 % | 1,59 s |
| Ram | 495/750 (66,0 %) | 62,1 % | 89,3 % | 0,6 % | 0,32 s |

- **Passent désormais** : C63 617/750, Camry 522/650, Stinger 554/700, Hellcat 557/700, LC500 509/650, R1 1206/1300, H2 1201/1300.
- **Pourquoi ça bute** (estimation, pas une preuve) :
  - Chute libre : 2 500 à 5 300 rpm/s (charge / J ; J = 0,18–0,33 kg·m²).
  - Les 25 % de marge partent en 40 à 70 ms, ce qui est comparable au délai admission → combustion.
  - Des balayages de réglage (η, gain, seuil de remplissage, `idleCdaMax` à 0,15, filtre de charge à 25 Hz) déplacent les voitures d'environ ±2 points. Viser les 3 voitures à < 1 point serait du calage sur la graine 1.
- **Non essayé** : réserve de couple par l'avance (`ca50Idle` → `ca50Base` sous la consigne) ; η par moteur.
- **Hors de mon périmètre** : `Tcap` = 1,6·tMax (`vehicle.js`) prend le couple turbo, alors que le moteur est simulé atmosphérique, d'où une charge de convertisseur lourde pour Giulia, B58, ZL1 et C63 W205. L'inertie du convertisseur n'est pas modélisée.
- **0-100 km/h** (écarts > 30 %, non bloquants), temps mesuré / publié en s :
  - GT-R 5,18/2,7 ; Civic Type R 8,35/5,8 ; Golf GTI 9,08/6,2 ; WRX STI 7,94/5,4.
  - GR Yaris 10,16/5,5 ; RS3 6,96/4,3 ; Supra A80 6,39/4,8 ; B58 6,59/4,6.
  - R34 6,55/4,4 ; Giulia 5,84/3,9 ; 911 992 4,86/3,7 ; C63 W205 5,39/3,9.
  - Evo IX 8,67/4,6 ; Ram 13,31/7,8 ; Golf TDI 13,72/8,6 ; H2 4,12/2,7.

## B. Sonde (scratchpad `probe.js`)

Freinage depuis la marche lente, en brut :

| Voiture | Min avant | Min après | Écart après 1 s, avant | Écart après 1 s, après |
|---|---|---|---|---|
| C63 | 59,7 % | 81,9 % | 24,5 % | 4,7 % |
| Camry | 62,7 % | 79,3 % | 27,4 % | 12,4 % |
| B58 | 50,0 % | 73,0 % | 30,6 % | 7,8 % |
| Ram | calé | 74,0 % | – | 13,1 % |

En moyenne par cycle, après (C63 / Camry / B58 / Ram) :

- **Min** : 88,0 / 93,9 / 85,1 / 91,2 %.
- **Retour à ±5 %** : 0,31 / 0,27 / 0,48 / 0,24 s (avant : > 2 s ou calé).
- **Ondulation seule** : au neutre stable, avant changement, la Camry fait 613..724 rpm brut et le Ram 675..806, alors que leurs moyennes restent à ~1 %. Le ±5 % brut n'est pas atteignable par la commande.

Démarrage (écart à 2,5 s) :

| Moteur | Neutre | Drive | Drive + frein |
|---|---|---|---|
| R1 | −5,7 % (avant −28,6 %) | −5,7 % | −5,7 % |
| H2 | −6,8 % (avant −34,7 %) | −6,8 % | −6,8 % |
| Camry | +8,9 % | +4,1 % | +1,1 % (avant −10,6 % brut, −17,9 % moyenne) |
| Ram | +7,2 % | −8,3 % | −11,4 % brut, +0,2 % moyenne (avant : calé) |

## C. Non-régression (tout lancé en série, constantes finales)

- **core** : 48/48.
- **drive** : 15/16, même échec qu'avant (8f Camry, vitesse max).
- **catalogue « every engine builds »** : 0 ligne de ralenti en échec, écarts de −5,3 à +4,2 %.
- **gates** : 30 réussis / 3 échecs / 1 todo (avant : 31 / 2 / 1).
  - Les 2 échecs déjà présents sont inchangés (2. test-i4 125 vs 110 kW ; 4e).
  - **Nouveau rouge : « 4. cam +50° : plus de résidus »** (0,216 → 0,225, il faut +30 %).
  - Avec la copie de référence (scratchpad `base/`, qui reproduit les chiffres de base de la sonde), le test-i4 cam +50 est à **0 rpm** pendant la mesure, et son résidu de 0,428 est figé. Il tient maintenant 673 rpm à 42 kPa.
  - À arbitrer par le lead : je n'ai pas touché `test/**`.
- **Coût (A/B en série, 3 passes)** :
  - Gate 5 : 2,64–2,79 µs/éch. avant, 2,63–2,75 après.
  - Ralenti en drive : 2,73–2,91 avant, 2,79–2,87 après.
  - Pas de hausse mesurable.

## D. Gates 3b et 3c

Verts.

## Régressions et points non couverts

- **Régression : marche lente (drive, sans frein) juste après la fin du maintien au démarrage.**
  - Moyenne entre 2 et 2,5 s : C63 107,9 %, B58 112,0 %, ZL1 108,1 %, C63 W205 110,6 % (avant 98–105 %).
  - Entre 4,5 et 5 s : 100,3 à 103,1 % (avant 101,4 à 108,5 %). Entre 9,5 et 10 s : identique.
  - Cause non établie.
- **Lâcher de gaz au neutre** (4 000 rpm → ralenti), avant → après :
  - test-i4, C63, Camry et Ram : creux moins profond, retour plus rapide ; Camry 2,21 → 1,63 s.
  - **R1 en régression** : creux 97,0 → 92,4 %, retour 2,03 → 2,48 s.
- **R1 et H2** restent à −5 % de la consigne pendant plus de 4 s (intégrateur lent).
- **ITB en drive** (essayé hors acceptation) : retour à 99–100 % au frein, contre 89–94 % sans les ajouts.

## Lignes modifiées

- `src/core/sim.js` :
  - 74-76 : `ffMap` et `ffFuel`.
  - 103-105 : `kIdle`, `S.tLoad`.
  - 108 : `eP`.
  - 110, 112 : gouverneur diesel.
  - 120 : `mFF`, `mapT`.
  - 122 : `eM`.
  - 126-129 : `pf`, ITB, remplissage.
  - 342 : `'tLoad'` dans `scal`.
- `src/core/const.js` : 30-31.
- `src/core/engine.js` : 210-211.
