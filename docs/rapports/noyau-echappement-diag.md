# Diagnostic de la porte 3d (ligne d'origine) — 2026-12-16

Diagnostic seul, aucun correctif dans l'arbre vivant. Chiffres mesurés sur la copie p1 ; le candidat y a été appliqué puis retiré (`cmp` identique, 3d relit −52,9). Scripts, sorties et commandes (`runs.sh`) : `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/p1diag/`.
Vitesse de sortie : moyenne de `ṁ_end/(ρ·A)` à la section du bout ouvert, celle que lit la loi du jet. Bandes pondérées A, coupées à 160 / 470 / 960 / 3960 Hz, cases disjointes.

## 1. Ablations (jet coupé ; `02-ablate-v2.out`)
Perte d'insertion en dB(A) (niveau sans l'élément moins niveau avec), à 3000 tr/min puis à 0,85 du régime maxi. Contre-pression et vitesse au régime de puissance maxi.

| élément retiré | I4 3000 / 5950 | V8 3000 / 6120 | contre-pression I4 / V8 (kPa) | vitesse I4 / V8 (m/s) |
|---|---|---|---|---|
| aucun (référence) | — | — | 30,7 / 27,7 | 168,8 / 162,1 |
| silencieux, remplacé par un tuyau | 20,9 / 24,9 | 26,7 / 24,3 | 26,6 / 24,5 | 168,9 / 162,3 |
| gain et passe-bas des chambres | 4,0 / 4,4 | 4,3 / 6,2 | 30,7 / 27,6 | = |
| orifice de chicane (×100) | 1,9 / 3,6 | 1,3 / 1,6 | 26,7 / 23,9 | = |
| catalyseur entier | 5,7 / 6,3 | 4,5 / 5,0 | 5,6 / 5,2 | 169,6 / 163,6 |
| orifice du catalyseur seul | 3,0 / 3,8 | 1,8 / 2,6 | 5,6 / 5,2 | = |
| résonateur | 3,1 / 3,7 | 6,4 / 5,3 | = | = |
| sortie à 0,9·d remise à 1,0·d | 1,9 / 2,4 | 1,5 / 2,1 | = | 136,7 / 131,2 |
| frottement en M (loi globale) | 1,9 / 4,2 | 1,7 / 3,2 | | |
| ρ_M du bout ouvert (loi globale) | 1,7 / 4,9 | 1,6 / 2,5 | | |

Silencieux par bande (<160 / 160-470 / 470-960 / 960-3960 / 3960-10k) : I4 à 3000 14,6 / 24,4 / 21,9 / 22,3 / 31,5 ; V8 à 6120 22,9 / 27,2 / 23,9 / 24,3 / 31,6. Le reste est dans le fichier.

## 2. Mécanismes
**M1. Le silencieux à chambres fait l'essentiel de l'écart.** L'origine est 30,7 à 37,6 dB(A) sous la ligne droite ; le silencieux seul en fait 21 à 27, sur toute la bande.
- Effet de fréquence, pas de débit (`03`) : pédale 0,2 contre 1, 20,1 contre 20,9 à 3000 tr/min et 22,0 contre 24,9 à 5950. Par raie d'allumage de l'I4 : 14,6 dB à 100 Hz, 26,5 à 198 Hz, 34,8 à 397 Hz.
- Cause : une détente de 3,4·d (m = 11,6) et un tube de liaison de 0,10 m forment un passe-bas chambre-tube-chambre, coudé vers 100 Hz.
- Les autres candidats du lead ne font pas le niveau. Le catalyseur porte environ 25 des 30,7 kPa (22,5 des 27,7 sur le V8), mais son orifice ne coûte que 1,8 à 3,8 dB(A). La chicane : 1,3 à 3,6 dB(A), environ 4 kPa.

**M2. Jet, souffle et mécanique.** Le jet ajoute +8,3 dB (I4) et +2,9 (V8) ; le 4-10 kHz pèse −7,1 et −10,0 dB ; la mécanique dépasse l'échappement sur l'I4.
- Ces trois échecs viennent de M1 (la note est à −30 dB) et d'une sortie à 169 et 162 m/s. Cette vitesse ne dépend que de la section (sortie à 0,9·d sur une ligne 1,2 fois plus étroite que sport et straight), pas des restrictions.
- `jetK` n'est pas en cause : le candidat ramène le jet à +0,0 dB sans y toucher.

**M3. Montée avec le régime sur l'I4 : −1,3 dB(A) contre +5,5 pour la ligne droite ; le V8 passe (+7,2).** Le déficit vient de la chaîne réactive.
- Gain de montée, éléments retirés un par un : silencieux +4,0 ; résonateur, catalyseur et sortie +0,5 chacun. En cumul (`05`) : catalyseur +0,5, résonateur +1,7, silencieux +2,6, sortie +0,6, et 1,4 pour la section et la température de la ligne.
- Grave : la raie de 100 Hz (3000 tr/min) tombe sur le flanc du passe-bas, où il atténue peu ; à 5950 elle passe à 198 Hz, qui perd 12 dB de plus. Avec le candidat, sous 470 Hz, l'origine perd 4,5 dB avec le régime (droite +3,1) ; de 470 Hz à 4 kHz, elle gagne 3,3 (droite +6,2).
- Les lois en M ne sont pas propres à l'origine. Coupées toutes deux, la ligne droite passe de 5,5 à 9,9 et le candidat de 1,2 à 4,0 : l'écart s'élargit de 4,3 à 5,9.
- La ligne droite ne monte que de 5,5 : pour atteindre +4, la ligne d'origine ne peut ajouter que 1,5 dB de pertes sur cette plage.

**M4. Sport et straight trop proches (4,0 à 5,2 dB).** Le silencieux absorbant (gain 0,8) laisse trop passer ; défaut distinct de la ligne d'origine.

## 3. Correction proposée (appliquée dans p1, mesurée, retirée ; `13`, `14`, `16`, `12-power-compare.out`)
- `const.js` : `mufDia` 3,4 → 2,0 et `absGain` 0,8 → 0,6. Levier de montée : `mufLen1` 0,45 → 0,7 et `baffleLen` 0,10 → 0,30.
- `config.js:131` : section ×1,2 pour l'origine aussi (`variant === 'open' ? 1 : 1.2`). `config.js:192` : sortie au diamètre de la ligne (`d: 0.9` retiré).

Porte 3d réelle, avec le levier :

| moteur | régime | stock | sport | straight | jet | 4-10 kHz | mécanique |
|---|---|---|---|---|---|---|---|
| I4 | 3000 | −38,7 | −29,3 | −22,2 | | | |
| I4 | 5950 | −35,1 | −24,4 | −16,7 | +0,0 | −30,7 | −43,4 |
| V8 | 3000 | −45,1 | −33,8 | −26,5 | | | |
| V8 | 6120 | −37,2 | −26,5 | −20,2 | +0,0 | −33,9 | −54,3 |

- Tout passe sauf la montée de l'I4 : +3,6 pour 4. Sans le levier (`16`, porte réelle) : −37,8 → −36,4, soit +1,4, seul échec.
- Au régime de puissance maxi : contre-pression I4 30,7 → 21,7 kPa et V8 27,5 → 19,7 ; vitesse de sortie 114 et 110 m/s (banc d'essai).
- Puissance, lue comme l'écart à aujourd'hui (±5 %) : I4 +1,0 %, V8 +0,8 %, les 18 moteurs de `breath.js` entre −1,4 et +2,1 %.
- Contre le nominal, trois moteurs sont déjà hors ±5 % avant le changement : C8 Z06 −11,0 → −12,2 % (il s'éloigne), 458 −8,5 → −7,7 %, LC500 −6,0 → −4,2 %. `catalogue.test.js` (seuil 10 %) n'a pas été lancé.

## 4. Risques (suite `gates.test.js` complète, avant `15` contre après `14`)
- Nouvelle régression : « pops on overrun: louder » donne +1,4 dB avec le levier et +2,3 sans, pour 3 demandés. Cause non isolée.
- Échecs antérieurs inchangés : 2-I4 (puissance 125 → 127 kW pour 110), 4d (trompettes 6,6 → 6,5), 4e.
- La C8 tombe à 14,1 kPa, sous 15, si la fourchette 15-40 vaut aussi pour le catalogue. `PHYSIQUE.md` §10 et §14 sont à mettre à jour : 3,4·d, sortie 0,9, gain absorbant 0,8.

## 5. Montée de l'I4 (décision du lead) et non vérifié
- La géométrie du silencieux ne ferme pas l'écart : 12 essais au banc entre −1,0 et +3,8, sans effet monotone (`06`, `10`, `11`).
- Restent les lois globales (frottement en M, ρ_M, catalyseur en orifice quadratique) : les couper toutes deux donne +4,0, mais straight − stock à 3000 tombe à 13,4 (il en faut 15), et l'étalonnage comme la preuve du §3 bougent. Autre voie : la source, puisque la ligne droite ne monte que de 5,5 dB(A) (non comparé au réel).
- Non vérifié : gain staging de la tige échappement et modèle de rayonnement ; une seule graine ; variante `open` et moteurs suralimentés ; `catalogue.test.js` et essais de conduite ; autres micros que ceux des portes ; réalisme des pertes d'insertion (la fourchette de 85-125 m/s vient du lead).
