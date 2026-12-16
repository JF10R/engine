# Noyau, étape 2 : suralimentation branchée

## Résumé

État : branché. `ES.features.induction = false` dans l'arbre vivant (`src/core/const.js:4`), et les moteurs atmo restent identiques au bit près à `snap-etape1`. Avec le drapeau vrai, 9a à 9l passent tous, 12/12. Copies figées : `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/snap-etape2/` (drapeau faux) et `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/snap-etape2-on/` (drapeau vrai). Sondes et sorties : `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/etape2/`.

**Garde NA.** `test/core/na-reference.test.js` compare au fichier `test/core/fixtures/na-reference.json`, tiré de `snap-etape1`. Il couvre trois cas :
- test-i4 et test-v8, 2 s chacun ;
- test-i4 au maintien plein gaz, puis lever de pied, puis `reconfigure` en `straight`.

Il passe dans l'arbre vivant avec le drapeau faux comme vrai : chaque branche nouvelle est gardée par `S.ind !== null` ou `cfg.boosted`.

Drapeau faux, les 19 moteurs suralimentés du catalogue sont aussi identiques au bit près (`etape2/fp2.js` : 2 s de ralenti puis 1 s pleine charge ; arbre vivant contre arbre vivant avec mes 6 fichiers noyau remis à `snap-etape1`). Après un changement voulu du noyau, régénérer avec `node test/core/bench/na-reference.js`.

**9a à 9l, drapeau vrai dans `const.js` de la copie** (`node --test test/acceptance/induction.test.js` : 12 passent, 0 échec). Marges, mesurées avec `etape2/m9.js` :
- 9a : 96,1 kPa pour 100 ; couple ×2,02 (seuil 1,5) ; consigne 150 kPa ×1,21 (seuil 1,12) ; près du régime maxi, 94,6 kPa et 134 bar.
- 9b : avec la taille 0,2, 80 kPa en 1,73 s. Avec la taille 0,9, jamais 80 kPa à 2500 tr/min : c'est voulu (§11), mais le test passe par ∞.
- 9c : les deux arbres diffèrent de 1,1 %.
- 9d : l'arbre passe de 665 à 1207 Hz (×1,81). Sa raie est à −9,5 dB ; les voisines sont à −35 et −24 dB. Au-dessus de 10 kHz : −41 dB.
- 9e : la décharge `atmo` est à +28,3 dB de `recirc` et +15,6 dB de `none` (seuil 6).
- 9f (consigne 60 kPa) :

  | Compresseur | Pression mesurée | Couple ×, 5000 tr/min |
  |---|---|---|
  | Roots | 59,8 kPa | 1,50 |
  | vis | 61,5 kPa | 1,53 |
  | centrifuge | 59,2 kPa à 6900 tr/min | 1,32 |

  Raie des lobes : 8 dB au-dessus du moteur atmo.
- 9g : 87,8 kPa déduits ; couple +8 %.
- 9h : −14,8 dBFS. À 250 kPa : aucun écrêtage, aucune valeur non finie.
- 9i : pas de clic ; le couple suit (200 → 404 → 323 → 385 → 200 N·m).
- 9j : 3,07 à 3,12 dB plus calme par unité d'air selon la graine (1 à 3), pour un seuil de 3. **Marge mince.** Elle vient de la règle de section de ligne (§14). Sans cette règle, la marge serait de 4,8 dB, mais la pression ne tiendrait que 71 kPa.
- 9k : 97,9 kPa pour le turbo précoce ; le tardif fait 11 puis 94,5.
- 9l (H2) : raie d'ordre 26 ; +16,1 dB à 8000 tr/min, +29,5 dB à 11000 ; rapport d'ordre 1,02.

**Souffle du compresseur** (Golf GTI mk7, micro avant, part de 4 à 10 kHz, cible −15 dB) : −22,1 dB au ralenti, −18,7 au lever de pied. Avant le correctif, il était à −6,5 au ralenti, quand le souffle ne dépendait que de `ṁ_c`. Il dépend maintenant de `ṁ_c·(ωt/ω_ref)²`.
- Tous les micros, ralenti et lever de pied stabilisé : de −18,7 à −48,8 dB.
- À 0,85 du régime maxi, micros avant et cabine : −24,0 et −38,8 dB ; tonal 19,7 et 19,8.
- Lever de pied depuis 92 kPa, premières 0,5 s, micro avant : −6,3 dB. Ce sont les raies du sifflement qui retombent (raies coupées : −16,1). La mesure 3c, qui stabilise le lever de pied, ne voit pas ce cas. Métrique 9d sur la GTI : l'arbre passe de 871 à 2431 Hz ; sa raie est à −1,3 dB, les voisines à −34 dB.

**Launch control** (mode drive, frein plus pédale pleine pendant 3 s, puis départ ; GT-R, RS3, Stinger) :
- Aucun NaN, aucune exception.
- EGT : 438 à 570 K pendant le maintien, 1168 à 1246 K ensuite.
- Arbre : fini partout, de 42k à 167k tr/min.
- Aucun effet ajouté (pas d'anti-lag).

**Décharge, by-pass, échangeur.** La décharge est couverte par 9e. Le by-pass Roots, sur le V8 à 60 kPa et 4000 tr/min :

| Pédale | 0,15 | 0,3 | 0,45 | 0,7 | 1 |
|---|---|---|---|---|---|
| By-pass (1 = ouvert) | 1 | 0,83 | 0,33 | 0 | 0 |
| Pression (kPa) | 0 | 0 | 0 | 55 | 60 |
| Couple prélevé (N·m) | 4 | 5 | 19 | 63 | 84 |

Échangeur : 316 K pour 370 K en sortie de compresseur (Roots), 308 K pour 341 K (turbo).

**Coût** (porte 5, V8 atmo, minimum de 5 essais, 5 séries alternées) :
- avant : 2,67 à 3,03 µs (médiane 2,80) ;
- après : 2,79 à 2,89 µs (médiane 2,86) ;
- écart : +2 % en médiane, +4,5 % mini contre mini. C'est dans la dispersion d'une série à l'autre (±6 %).

Avec suralimentation : I4 turbo 2,61 µs (atmo 2,29), V8 biturbo 4,33, V8 Roots 4,08.

**Allocation.** Les GC ont été comptés sur 12 s de `sim.process` :
- avant : atmo 2, suralimenté 11 ;
- cause : `inductionStep(S, N, ped, omega)` recevait deux réels en arguments, qui s'emboîtent ;
- correctif : la fonction lit `S.pedalS` et `S.omega`, qui ont les mêmes valeurs à cet endroit ;
- après : recompté sur l'arbre final, 1 ou 2 GC partout.

**Catalogue, drapeau vrai** (`etape2/p7.js`). Les 19 moteurs suralimentés construisent et tiennent leur ralenti, sans valeur non finie ; crête maximale 0,09.
- La consigne est tenue, à 6 % près, sur les turbos essence (RB26 : 65 pour 69).
- La H2 fait 41 kPa pour 46 à 0,9 du régime maxi.
- Hellcat et ZL1 dépassent leur consigne au régime maxi (114 kPa pour 80, 91 pour 56). Le compresseur volumétrique n'a pas de régulation, comme en vrai.
- Les diesels font 32 kPa (Cummins) et 75 kPa (TDI) à 0,6 du régime maxi.

**Suites, arbre vivant, drapeau faux, en série :**
- `test/core/*.test.js` : 53 sur 55. Les deux rouges sont dans `vehicle.test.js` (dct « hole 0.000 s », coût `step()` 160 ns). Ils sont aussi rouges avec les fichiers noyau de `snap-etape1` : ce n'est pas de mon fait, et je n'y ai pas touché.
- `gates.test.js` : 30 passent, 2 échouent (2 test-i4, 4e), 2 en `todo`. C'est la référence, et 3c passe.
- `drive.test.js` : 19 sur 21 ; les rouges 8f (Camry) et 8o sont acceptés.

**Constantes ajoutées dans `ES.IK`** (⚙, `src/core/induction.js:7-26`, toutes documentées au §11) :
- volume de suralimentation : `chargeVol 1.5` ;
- lissage : `pinHz 500`, `tOutTau 0.3` ;
- décharge : `bovArea 0.25`, `bovLen 0.05`, `bovTau 0.01`, `bovNoise 0.3` ;
- by-pass : `bpArea 1`, `bpLo 0.25`, `bpHi 0.55`, `bpTau 0.05` ;
- échangeur et mélange : `icK 0.3`, `richKPa 20` ;
- consigne demandée par la pédale : `reqLo 0.4`, `reqHi 0.9` ;
- centrifuge : `centriMargin 1.25`.

Changées : `wB` 0,005 → 0,012 ; `blowerSwept` 0,55 → 0,57, désormais divisé par `(1 − fuite)`. Règles nouvelles :
- centrifuge : `PR_ref` tenu au débit nominal ;
- souffle ∝ `(ωt/ω_ref)²` ;
- section de ligne × `PR_réglage/PR_origine` (§14).

**Ce qui a échoué, et pourquoi** (tout est corrigé et mesuré au §11) :
- La pression était à 71 kPa pour 100 : la ligne d'échappement était dimensionnée pour la puissance atmo.
- 9d : la consigne s'appliquait sans tenir compte de la pédale.
- 9f : les compresseurs étaient dimensionnés à remplissage idéal (Roots 38 kPa, centrifuge 41).
- 9l : la raie des pales était trop faible.
- Le souffle de la GTI au ralenti était à −6,5 dB.
- Il y avait des GC sur le chemin suralimenté.

**À faire côté page.** `index.html` (pas à moi) doit charger `<script src="src/core/induction.js">` après `geometry.js` et avant `index.js`. Sans lui, `esLoad` rend un noyau sans suralimentation.

**Matrice de construction** (drapeau vrai, `etape2/p10.js`) :
- Cas couverts : 2 moteurs d'essai × 4 inductions × 4 variantes d'échappement ; plus 2 moteurs × 4 inductions × admission `itb` ou `open`.
- Aucune exception et aucune valeur non finie. La pression monte partout, `turbOrf` est toujours renseigné, et `blIn ≥ 0` dès qu'il y a un Roots.
- `itb` avec un Roots retombe sur l'admission ouverte, comme prévu.
- Pression changée moteur tournant (I4 turbo, 100 → 120 kPa à 4000 tr/min, ligne reconstruite) : l'arbre est conservé et il n'y a pas de clic (saut 0,0030, contre 0,0036 stabilisé). Le couple tombe de 404 à 244 N·m sur 0,1 s, puis monte à 438.

**Interfaces ajoutées :**
- `cfg.boosted`, et `cfg.induction` qui porte les unités résolues quand le moteur est suralimenté ;
- `createSim(cfg, { warm })` ;
- `tel.blower_rpm` ;
- un cinquième argument `Tcharge` à `ES.netSetTemps` ;
- `ES.IK` étendu.

**Non touché :** `vehicle.js`, `data/**`, `test/acceptance/*`, `src/ui/**`, `index.html`, `src/audio/**`. Le seuil de lever de pied reste à 0,02.

**Observé, non corrigé :**
- **`data/breath.js` ne couvre pas les moteurs suralimentés.** `fit-breath.js` les saute tant que le drapeau est faux. Drapeau vrai, la puissance à 0,9 du régime maxi va de −13 % (B58) à +42 % (RB26) par rapport à la puissance annoncée. Son propriétaire doit relancer l'ajustement, drapeau vrai, avant de basculer le drapeau.
- **Micro arrière, pleine charge, ligne d'origine, GTI à 0,85 du régime maxi.** De 4 à 10 kHz : −11 dB (atmo : −33). Au-dessus de 10 kHz : −17 dB, ce qui ne tient pas la règle du §13. Aucune porte ne mesure ce point.
  - La source n'est ni le sifflement ni la wastegate, mais la piste mécanique (`dP/dt` à plus forte pression).
  - Cette piste est à 105 dB SPL ; l'échappement, après la turbine et la ligne d'origine, est à 84.
  - En atmo, l'écart existe déjà (103 contre 81) : il est antérieur à mes changements.
- La H2 ne fait que 17 kPa à 8000 tr/min et 31 kPa à 11000, pour une consigne de 46. Son couple est de 118 N·m contre 133 annoncés : c'est la loi centrifuge (∝ N²).
- `buildConfig` refuse plus d'une entrée `induction`. Aucune entrée du catalogue n'en a deux, donc ce refus est latent.
- Turbo I4 en réglage sans `size` (taille déduite 0,75) : 44 kPa pour 100 à 4000 tr/min. C'est le gros turbo qui charge tard, comme voulu.

**Fichiers édités :**
- `src/core/induction.js` (1-279, repris en entier).
- `src/core/sim.js` : 38, 167, 268, 282, 299, 329-386 (`inductionStep`), 406-420 (transfert), 463, 472-473, 526.
- `src/core/engine.js` : 17-95 (admission), 111-196 (turbine), 200-215 (`buildInduction`), 223, 284.
- `src/core/config.js` : 48-51, 69-86, 93, 108, 127, 132, 161-186, 247.
- `src/core/net.js` : 69, 119-140.
- `src/core/calibrate.js` : 5-20.
- `src/core/index.js` : 3-9.
- `test/core/induction.test.js` : l'assertion de dimension Roots suit la règle 0,57/(1 − fuite).
- Nouveaux : `test/core/bench/na-reference.js`, `test/core/na-reference.test.js`, `test/core/fixtures/na-reference.json`.
- `docs/PHYSIQUE.md` : §11 (wastegate, décharge, sifflement, dimensionnement, by-pass, bloc « Câblage ») et §14 (section de ligne).

## Notes d'avancement

- Phase 0 (garde) : `test/core/bench/na-reference.js` et `test/core/na-reference.test.js`, avec l'empreinte `test/core/fixtures/na-reference.json` tirée de `snap-etape1` (test-i4, test-v8, 2 s, graine 1). Arbre vivant : vert.
- Phase 1 (branchement) :
  - `induction.js` est chargé par `index.js` ;
  - `config.js` rend les unités résolues dans `cfg.induction` ;
  - la turbine est un orifice de la ligne (`engine.js`) ;
  - le compresseur est un bout externe vers le volume de suralimentation ;
  - Roots et vis sont entre le papillon et le plénum ;
  - `inductionStep` tourne à chaque échantillon dans `sim.js`.

  Garde NA verte, drapeau faux et vrai.
- Mesure 1 (drapeau vrai, 4 en ligne à +100 kPa, taille 0,5, 4000 tr/min) :
  - La ligne d'origine était dimensionnée sur 110 kW. Elle laissait 28,5 kPa de contre-pression en aval de la turbine et 71 kPa de pression ; avec un tube droit, 97 kPa.
  - Correctif : section de ligne sur `P_est × PR réglage / PR catalogue`. Résultat : 96 kPa, 403 N·m.
- Essai 9, premier passage :
  - verts : 9a, 9b, 9c, 9e, 9g, 9h, 9i, 9j, 9k ;
  - 9d rouge : l'arbre passait de 1150 à 1207 Hz entre pédale 0,45 et 1 ;
  - 9f rouge : Roots 38 kPa pour 60 à 4000 tr/min ;
  - 9l rouge : la raie de la H2 n'était qu'à +9,4 dB à 8000, et à −29,7 dB du signal à 11000.
- Phase 2 (réglages mesurés) :
  - Roots et vis : `V_c·r = 0,57·Vd·PR/(1 − fuite)`. C'était 0,55 sans la fuite : Roots 37,6 kPa, vis 45,8 pour 60. Maintenant 59,8 et 61,5 kPa à 4000 tr/min.
  - Centrifuge : consigne tenue au régime maxi au débit nominal. 48,5 kPa pour 60 à 6900 (c'était 40,8).
  - Consigne de wastegate × rampe de pédale de 0,4 à 0,9. Sans elle, 9d échouait (arbre de 1150 à 1207 Hz).
  - Raie de passage des pales `wB` 0,005 → 0,012 : H2 +6,3 dB à 8000.

  Essai 9 : 12/12 avec le drapeau vrai préchargé. Garde NA étendue (lever de pied puis `reconfigure`), verte drapeau faux et vrai.
- Phase 3 (mesures) :
  - GC sur le chemin suralimenté (11 contre 2) corrigés.
  - `centriMargin 1.25` : centrifuge à 59,2 kPa pour 60.
  - Souffle lié à la vitesse d'arbre : GTI au ralenti de −6,5 à −22,1 dB.
  - 9a à 9l passent 12/12 dans `snap-etape2-on`.
  - Balayage du catalogue, launch control, coût A/B, suites finales.
