# Noyau : niveaux du sifflement (9l, 9m) — 2026-12-16

Fichier touché : `src/core/induction.js` seul, dans la copie `scratchpad/p3` (features.induction = true). Chiffres : mes runs, scripts dans `scratchpad/diag/` (all.js, wh.js, bov.js, h2.js, d9.js, costi.js).

## Lois
- Raie d'arbre : `wS · m_ref · (PR − 1)` (loi de l'étape 2 gardée, constante seule changée).
- Passage des pales : `wB · m_ref · (PR − 1) · (ω/ω_ref)²` : le champ tournant rayonne mieux quand le Mach en bout de pale monte (coupé à basse vitesse). Exposant non mesuré.
- Souffle : loi inchangée (`wH · ṁ_c · (ω/ω_ref)²`), constante seule.
- Soupape `atmo` : seul levier dans ce fichier, `bovNoise` (bruit de turbulence de l'orifice, net.js).

## Constantes (ES.IK)
`wS` 0,01 → 0,0022 · `wB` 0,012 → 0,0065 · `wH` 0,005 → 0,0014 · `bovNoise` 0,3 → 0,015. Aucun champ ajouté, retiré ni renommé.
Toutes non mesurées, réglées sur les portes. Elles sont lues à chaque échantillon et seules les quatre `w` correspondent à /^w[A-Z]/.

## Avant / après (Golf GTI, micro avant sauf mention ; part de la raie dans le signal)
| contrôle | limite | avant | après |
|---|---|---|---|
| ralenti avant / chase / cabine | ≤ −25 dB, ≤ +1 dB(A) | −3,5/+5,7 · −19,4/+3,2 · −24,1/+1,5 | −99/0,0 partout |
| charge légère 3000, pédale 0,2 | ≤ −25, ≤ +1 | −99/+0,1 | −99/0,0 |
| pleine charge avant / chase | −35 à −18 | −7,2 / −7,1 | −19,4 / −19,1 |
| pleine charge cabine / arrière | ≤ −18 | −17,1 / −18,2 | −29,9 / −99 |
| admission ouverte, avant | −30 à −8 | −3,9 | −13,7 |
| lever de pied recirc, 4–10 kHz | ≤ −12 | −6,5 | −17,8 |
| lever de pied atmo, saut dB(A) | ≤ 10 | +21,9 | +6,3 |
| lever de pied sans soupape | ≤ 0 | +2,3 | −11,8 |
| 9l H2 11000 tr/min, part | −25 à −8 | −3,3 (4675 Hz) | −10,1 (4675 Hz, +32,3 dB) |
| 9l H2 8000 tr/min, gain | > 10, même ordre | +31,0 (3400 Hz) | +16,0 (3400 Hz), ordre 25,5 aux deux |

9a–9m : 13/13 (avant 11/13). 9d passe : raie −20,7 dB, plancher −21,9 (lo + 6). 9e : atmo +28,5 dB sur recirc, +15,4 sur none (I4 5000 tr/min).

## Coût (µs/échantillon, maintien 4000 tr/min, pédale 0,7, meilleur de 3)
Turbo I4 : 2,070 et 2,026 avant, 1,959 et 1,926 après. V8 biturbo : 3,441 et 3,457 avant, 3,115 et 3,110 après.
Pas de hausse. Le Roots V8, dont le chemin n'a pas changé, a aussi baissé (3,061 → 2,811) : la baisse est du bruit de mesure.

## Suite core (`node --test test/core/*.test.js` ; `test/core/` seul ne trouve aucun fichier sous Node 24)
57/58 avant et après. Seul échec, le même : « telemetry reuses its array; induction not declared yet », dû au drapeau induction = true de la copie. « launch control » passe ici.

## Non atteint, tensions
- **9d contre 9m, marges d'environ 1 dB.** La raie d'arbre doit sortir de 6 dB au-dessus de l'I4 de test à 3000 tr/min et 35 kPa, alors que la GTI à pleine charge doit rester sous −18 dB au chase. Marges : 9d −20,7 pour un plancher de −21,9, chase −19,1 pour un plafond de −18.
  Une loi d'arbre plus raide que `(PR − 1)` casse 9d : avec `(ω/ω_ref)²`, 9d mesurait −23,0 et le chase −19,8. Toute retouche du bruit moteur de l'un des deux cas peut faire basculer l'une ou l'autre porte.
- **Sans soupape (pompage) : une raie pure reste. Décision à prendre.** PR 2,09 et débit compresseur quasi nul. La raie d'arbre à 2,5 kHz tient −3,5 dB du signal après le lever de pied et ajoute 5,4 dB(A) (−53,7 contre −59,1 en muet). Son amplitude est environ 2 dB au-dessus de la pleine charge (PR − 1 : 1,09 contre 0,88).
  La porte ne passe (−11,8 dB(A)) que parce que wS a baissé de 13 dB. La loi d'arbre est donc inchangée : 9m pleine charge passe sur la seule constante.
  Variante essayée une fois puis retirée : raie d'arbre × min(1, ṁ_c / (0,05 m_ref)). Résultat : 9a–9m 13/13 avec les mêmes chiffres 9d et pleine charge, et sans soupape −17,0 dB(A) (raie −17,2 dB, ajout 0,2 dB(A)).
  Elle casse le test unitaire `test/core/induction.test.js:126`, qui appelle le sifflement avec ṁ_c = 0 et fixe l'amplitude d'arbre à `wS·m_ref·(PR−1)`. Ce test fige la loi : c'est lui qui bloque, pas 9d. Il n'y a pas de modèle de pompage (bouffées basse fréquence).
- **Soupape atmo.** Le niveau sature à n grand : 0,3 → 0,1 ne retire que 2,6 dB, alors que la pente est d'environ 9,5 dB par facteur 3 sous 0,03.
  La loi de l'évent (suivre la charge stockée) se trouve dans net.js et engine.js, hors périmètre. Seul n a été réglé.
- **Essai écarté.** Une loi de pales `sqrt(m_ref ṁ_c (PR−1) r⁵)` passait 9a–9m, mais cassait le test unitaire core « blade pass present under 8 kHz », qui appelle le sifflement avec ṁ_c = 0.
- **À mettre à jour par le responsable de la doc.** PHYSIQUE.md §11 cite encore `wB = 0.012`, `n = 0.3` et les marges 9e +28 / +16.
