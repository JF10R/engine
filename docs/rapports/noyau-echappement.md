# Noyau — ligne d'échappement d'origine + `spec.exhaust.factory` (copie p1x, 2026-12-16)

Copie : `scratch/p1x`. Fichiers modifiés : `src/core/const.js`, `src/core/config.js`, `test/core/fixtures/na-reference.json` (régénéré). `engine.js` et `geometry.js` inchangés. Sorties brutes : `scratch/r-*.out`, `scratch/p1xchk/`.

## Changements
- Étape 1 (proposition approuvée) : `mufDia` 3,4 → 2,0 ; `absGain` 0,8 → 0,6 ; `mufLen1` 0,45 → 0,7 ; `baffleLen` 0,10 → 0,30 ; section ×1,2 pour toute variante sauf `open` (`config.js:134`) ; sortie au diamètre de la ligne (`d: 0.9` retiré, `config.js:195`).
- Étape 2 : `spec.exhaust.factory` ∈ quiet | standard | sport, absent = standard, validé par `oneOf` (`config.js:61`). Agit seulement sur le silencieux à chambres, donc sur la variante `stock`.
- Table `K.factoryMuf`, facteurs [diamètre de chambre, longueurs de chambre, gain, fc, Cd de chicane] ; le gain est plafonné à 1 :
  quiet [1,2 ; 1,15 ; 0,92 ; 0,8 ; 0,9] · standard [1 ; 1 ; 1 ; 1 ; 1] · sport [0,75 ; 0,85 ; 1,13 ; 1,7 ; 1,25].
- Vérifié (`p1xchk/fac.out`) : les variantes sport/straight/open donnent la même contre-pression avec quiet, standard ou sport ; `factory: 'loud'` lève « exhaust.factory 'loud' is not one of quiet, standard, sport ».

## Portes 3d / 3e (`r-3de.out`, `r-3e-final.out`)
- 3e verte. test-i4, échappement seul, 5950 tr/min : quiet −41,8, standard −35,1, sport −27,5 dB(A), soit sport +7,6 et quiet −6,7. Contre-pression 21 / 20 / 19 kPa. Sans le champ : égal à standard (test passé).
- Arrière, pleine charge, 0,85·redline (`p1xchk/camry.out`) : Camry quiet −38,9, AMG 507 sport −29,2, soit AMG +9,7 (minimum 6).
- 3d, échappement seul, stock / sport / straight en dB(A). Après : test-i4 3000 −38,7/−29,3/−22,2, 5950 −35,1/−24,4/−16,7 ; test-v8 3000 −45,1/−33,8/−26,5, 6120 −37,2/−26,5/−20,2. Avant : I4 −52,9/−26,8/−22,2 et −45,9/−21,9/−16,7 ; V8 −61,3/−31,7/−26,5 et −51,3/−24,1/−20,2.
- 3d : le seul rouge est la montée de test-i4 : −38,7 à 3000, −35,1 à 5950, soit +3,6 pour 4 (rouge accepté). Les autres contrôles passent. Jet +0,0 dB ; 4-10 kHz −30,7 (I4) et −33,9 (V8) ; mécanique −43,4 sous −35,1.

## Statuts gates.test.js qui changent (avant = `p1diag/15-gates-before.out`, après = `r-gates-after.out`)
- 3e : nouvelle, verte. « 4. sensitivity: pops on overrun: louder » passe au rouge : −27,5 → −26,2, soit +1,4 pour 3 (prévu, non poursuivi).
- Inchangés : 2 (test-i4), 3d, 4d et 4e restent rouges ; tout le reste est vert. Bilan : 35 → 36 tests, 29 verts, 4 → 5 rouges, 2 todo.

## Puissance et contre-pression à la puissance max, standard (`p1xchk/12-power-p1x.out` contre `p1diag/12-power-before.out`)
Puissance : de −1,4 % à +2,1 % pour les 20 moteurs, tous dans ±5 %. Contre-pression avant → après (kPa) :
m3-e46 25,6→18,5 · m5-e60 24,8→17,9 · c6-z06 29,0→21,0 · **c8-z06 20,2→14,1** (hors 15-40, accepté) · viper 26,8→19,1 · **458 20,9→15,0** (à 0,05 du plancher, arrondi à une décimale) · mustang-gt 25,2→18,3 · gt350 24,8→17,6 · harley 35,9→27,0 · lc500 22,2→16,0 · lfa 24,8→19,2 · mx5 23,5→16,6 · c63-507 27,6→19,7 · 370z 25,8→18,2 · gt3 25,4→19,6 · brz 31,7→24,9 · camry 23,4→16,6 · r32 25,6→18,1 · test-i4 30,7→21,7 · test-v8 27,5→19,7.
`diff` avec `p1diag/12-power-after.out` (candidat du diagnostic) : identique.

## Catalogue (`r-cat-before.out` = sources d'origine dans p1x ; `r-cat-after.out`)
- Puissance : lamborghini-aventador-l539 sort de la liste des échecs (463 → 472 kW pour 515). Restent en échec : s2000 142→143, huracan 365→370, panigale 105→109, r1 119→120 kW.
- Frein : les mêmes deux échecs, alfa-690t 736→724 tr/min et c6-z06 514→494 tr/min.
- Ralenti et couple : aucun changement de statut. Le ralenti de la c6-z06 passe de 732 à 666 pour une cible de 650.

## Garde NA et tests core
- `na-reference.json` régénéré dans p1x : oui, le fichier a changé. `node --test test/core/*.test.js` : 60/60 verts, aucun rouge dans vehicle.test.js. Relancé après la dernière retouche des commentaires (`r-core2.out`).
- `K.factoryMuf` est le premier objet imbriqué de `ES.K`. Un grep de `Object.entries` / `JSON.stringify` / `structuredClone` sur K dans `src`, `tools` et `test` ne trouve rien. Les autres consommateurs de K, la page par exemple, ne sont pas vérifiés.

## Écarts et points non vérifiés
- Les données n'ont pas de `factory` : sans le champ, la Camry reste plus forte que l'AMG en standard (arrière −33,0 contre −36,6 dB(A)). Il faut renseigner `factory` dans data/, ce qui sort de mon périmètre.
- Non vérifié : écoute réelle ; portes 3d/3e en factory quiet/sport sur V8 ou sur d'autres moteurs que test-i4, Camry et AMG ; le schéma et la doc du champ (CONTRAT, PHYSIQUE.md) ; la page.
- Le facteur de gain sport (1,13) atteint presque le plafond de 1 (0,88 × 1,13 = 0,994).
