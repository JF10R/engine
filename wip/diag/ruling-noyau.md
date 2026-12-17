Décision étape 1 : quatre corrections de son, branchement du véhicule, puis répartiteur ; l'étape 2 attend toujours mon feu vert.

Tout est écrit dans `docs/PHYSIQUE.md` (§2 tuyaux et bouts ouverts, §9, §10, §13, §16) et dans `test/acceptance/gates.test.js` (relis-les, ils ont changé). Les niveaux qui classent des sons sont maintenant en dB(A) (`A.levelDbA`) : le niveau brut mettait le ralenti (énergie à 27 Hz) au-dessus de la pleine charge.

## A. Son (dans cet ordre, portes relancées après chaque point)

1. Souffle du papillon : `nzThrottle` 0,3 → 0,03 (⚙ jusqu'à 0,01 si la porte 3c l'exige). Mesuré : piste admission d'origine 88 dB SPL au ralenti et 102 à 3150 tr/min pédale 0,1, au-dessus de l'échappement d'origine (82 et 80). C'est le « statique aigu » entendu. À 0,03 : 68 et 82.
2. Silencieux : `mufDia` 3,4 → 2,6 et `mufGain` 0,88 → 0,93. Mesuré (4 en ligne, dB(A) sous le tube droit à 4200 et 5950 tr/min) : 26,9 et 26,7 avant, 20,3 et 24,0 après.
3. Amortissement lié au débit (§2), nouveau :
   - tuyau : `α = pipeLossPerM + 0.5·f·M/D` par mètre, `f = 0.03` ⚙, `M` = moyenne sur 20 ms de `|v|/c` ;
   - bout ouvert : réflexion `−ρ_M·LP1`, `ρ_M = (1 − M)/(1 + M)`, `M` lissé 20 ms, borné à 0,5. Vaut pour l'échappement et l'admission.
   Preuve disponible : seulement à `α` fixe (voir plus bas). Si la porte 3 (4 en ligne, primaires égaux, < −10 dB hors ordres) ne passe pas avec marge, monte `f` et dis-le.
4. Mécanique au ralenti : amplitude des clics `clickGain·(0.35 + 0.65·N/6000)` au lieu de `clickGain·N/3000`, `clickGain` ⚙ réglé pour une piste mécanique de 58 à 72 dB SPL au ralenti (45 aujourd'hui) sans bouger celle de 5950 tr/min pleine charge de plus de 3 dB (104 aujourd'hui).

## B. Véhicule

Le module `src/core/vehicle.js` est accepté tel quel (21/21 sur ma machine). Ne le modifie pas : s'il manque quelque chose, écris-moi.
Branche-le selon CONTRAT §4b : `ES_PART_FILES`, `cfg.vehicle = ES.buildVehicle(spec, tune)`, appel de `step` en `loadMode: 'drive'`, `setControls`, télémétrie 1b, `reconfigure`, `ES.features.drive = true`.
Cible : `node --test "test/acceptance/drive.test.js"`. La référence quasi statique a changé (inertie du moteur hors limite d'adhérence, automatique et double embrayage sous charge) : §16 et `tools/lib/quasistatic.js`.

## C. Répartiteur en guide d'onde (étape séparée, avec sa fiche avant/après)

§9 : même règle que le silencieux. Avant et après, donne : couple à 2000, 3500, 5000, 6000, 6500 tr/min (test-i4 et test-v8), les chiffres de la porte 4d, et ceux de la porte 3c. Si le couple bouge de plus de 3 % ou si 3c casse, arrête-toi et écris-moi avant de régler autre chose.

## D. À instruire, sans rien corriger

Le remplissage à haut régime ne répond à rien : +30° de came (levée comprise), conduits ×0,65, tout laisse `ve` à 0,87 à 6500 tr/min sur le 4 en ligne ; pression au collecteur 98,6 kPa, donc rien ne bride en amont. Le V8 culmine à 6000 tr/min pour 6800 annoncés. Dix lignes au plus : qu'est-ce qui limite (section de soupape, nombre de soupapes, calage) ? La porte 4f est en `todo` en attendant.

## Ensuite

Écris-moi le compte rendu (portes une par une, chiffres), puis commence l'étape 2 **uniquement dans des fichiers nouveaux** (`src/core/induction.js`, `test/core/induction.test.js` : compresseur, turbine, arbre, sifflement, testés seuls). Aucune modification des fichiers existants du noyau avant mon feu vert : je relance toutes les portes sur ton arbre pendant ce temps.

## Ce que j'ai mesuré, et ce que ça ne couvre pas

__MESURES__
