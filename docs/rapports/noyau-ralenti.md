# Noyau : boucle de ralenti et inertie (lot noyau-ralenti, 2026-12-16)

Copie : scratchpad/pidle (flag induction true). Scripts : scratchpad/pidlechk/chk.js (critères 1-2 ; `node chk.js <racine> [1|p<exp>]`, 1 = ancienne loi), fix2.js (papillon figé), blip3.js (instant du coup de gaz).

**Fichiers.** `src/core/config.js:243-244` champ `idleJr` ; `src/core/sim.js:66` (lecture `jR`), `:122` (`K.idleItbGain * jR`). Seule la branche sans plenum (papillons individuels) est mise à l'échelle.

**Loi.** Gain vitesse→papillon ITB × r, r = J / (jBase + jPerL·Vd[L]) si `spec.inertia_kgm2` est fourni, sinon r = 1 littéral (x·1 exact : bit-identique).

**Critère 1 (seed 1, 4 s puis fenêtre 3 s ; inst = télémétrie tous les 4 blocs ; cycle = moyenne glissante 720°)**
| moteur, J (cible) | ancien inst / cycle | nouveau inst / cycle | papillon figé inst / cycle |
|---|---|---|---|
| H2 0,025 (1300) | 1216/1370 / 1269/1334 | 1233/1371 (−5,1/+5,5 %) / 1281/1338 | 1253/1377 / 1303/1336 |
| R1 0,025 (1300) | 1080/1624 / 1174/1567 | 1067/1507 (−17,9/+15,9 %) / 1155/1459 | 1073/1439 / 1176/1376 |
| Panigale 0,022 (1250) | 1119/1700 / 1334/1614 | 963/1517 (−22,9/+21,4 %) / 1221/1360 | 959/1530 / 1225/1377 |

**Critère 2 (pédale 1 pendant 0,5 s puis 0 ; min pendant+après ; retour = moyenne-cycle dans ±4 %)**
| moteur | ancien | nouveau |
|---|---|---|
| H2 | 612 (0,47×), jamais | 847 (0,65×), 3,39 s |
| R1 | 971 (0,75×), 5,98 s | 938 (0,72×), jamais en 6 s (dérive de fond ±11 %, pas un défaut du coup de gaz) |
| Panigale | 425 (0,34×), 5,93 s | calage à l'ouverture (1300→0 en ~40 ms) |
| test-i4, J défaut | 603 (0,80×), 2,55 s | identique |

**Verdict : critères 1 et 2 ROUGES ; 3 et 4 verts.**
- Critère 1 (±4 % instantané) hors de portée de la boucle : papillon figé, la plante seule fait R1 −17/+11 %, Panigale −23/+22 % (ondulation par cycle + dispersion de combustion à J faible). En moyenne par cycle seul le H2 passe.
- Exposants r^0,5 / r^0,75, seeds 1-3 : aucun ne fait passer le R1 (cycle ±8-17 %) ; r^0,5 fait osciller le Panigale (cycle −26/+32 %). r^1 = meilleur compromis mesuré.
- Panigale, coup de gaz selon l'instant (blip3.js, t = 5…7,5 s) : ancienne loi 1 calage sur 6 ; nouvelle loi 4 sur 6 (les 2 autres : 257 et 272 tr/min). La loi AGGRAVE ce cas. Hypothèse non vérifiée : ralenti plus bas/plus calme = moins d'énergie cinétique à l'ouverture ; le trou à l'ouverture existe déjà sans la loi.
- Plenum (test-i4 forcé J 0,07, r 0,5) : mettre aussi idleMapKp/Ki à l'échelle donnait cycle 749/856 (+14,1 %) contre 735/794 (+5,9 %) sans, mais un meilleur retour après coup de gaz (666 / 1,35 s contre 510 / jamais). Retiré (ralenti prioritaire), ainsi que le gouverneur diesel (non mesuré). J 0,035 cale au démarrage avec les deux lois.
- Mes chiffres « ancienne loi » ne reproduisent pas ceux du lead (R1 1080/1624 contre 961/1790 ; Panigale 1119/1700 contre 363/1996) : autre trace ou autre copie.

**Tests.** na-reference 1/1 vert, fixture non régénérée. induction+sim+net+orifice+na-reference 28/28. vehicle.test.js (autre agent) 32/32 (avant le retrait plenum/diesel). catalogue.test.js ROUGE sur 2 lignes « on the brake » (alfa-giulia 736/950, corvette-c6-z06 494/650) ; les 53 moteurs ont `idleJr === 1` (buildConfig sur B.CATALOG), donc noyau bit-identique pour eux : rouges hors de ce lot, A/B de base non lancé.

**Non vérifié.** Le brief dit que le H2 porte 0,025 au catalogue : 0 occurrence de `inertia_kgm2` dans data/engines.js (pidle et live). Pas de charge véhicule à J faible ; pas de r > 1 ; une fenêtre de 3 s par seed.

**Proposition PHYSIQUE.md §8 (non écrite) :**
> Sans plenum, le gain vitesse→papillon (idleItbGain) est multiplié par J / J_ref, J_ref = jBase + jPerL·Vd, pour garder la bande passante de la boucle ; facteur 1 exact sans `inertia_kgm2`. L'ondulation par cycle d'un moteur léger (±20 % sur un bicylindre à 0,022 kg·m²) n'est pas du ressort de la boucle.
