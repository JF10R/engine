# Lot 2 : pression de suralimentation au régime de couple (copie p2, drapeau induction actif)

Seul `p2/src/core/induction.js` a changé (copie de la version finale : `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/induction-l2-final.js`) ; `config.js` est intact. Toutes les valeurs viennent de mes propres exécutions (16/12, 18:20 à 18:54).

**Cibles.** `p2meas.js` affiche comme « res » le chiffre du catalogue, parce que `cfg.induction` est un tableau. La cible appliquée est recalculée depuis le couple quand `boost_kPa` est estimé : Cummins 150 → 77 (117 après ce lot), TDI 130 → 78 (118), GR Yaris 90 → 164, Civic R 100 → 119, GT-R 70 → 82, ZL1 69 → 56. Les dépassements signalés pour la GR Yaris, la Civic R et la GT-R étaient sur leur cible. J'ai jugé contre la cible appliquée, avec `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/p2meas2.js` (`p2meas.js` corrigé).

## Ce qui change
- La turbine équilibre la cible dès `x·atK·ṁ_nom` : `u.x` porte le facteur, `atK` 0,65 (essence), `atKD` 0,52 (diesel). Avec le seul `x`, l'équilibre est neutre et l'arbre reste en bas (GTI 39 kPa pour 93 à 1500 tr/min). Mesuré en réduisant la section : ×0,8 suffit pour la GTI (91 kPa) ; à ×0,65 et cible 117, Cummins 108 et TDI 87 pour 118 ; à ×0,52, TDI 117 et Cummins 117. Le facteur sur le débit donne les mêmes couples à 0,6 % près.
- Retard d'actionneur de wastegate `wgTau` 10 ms (avant : nouvelle ouverture à chaque échantillon, l'orifice modulé faisait du bruit). 9j : 2,0 dB de moins par unité d'air que l'atmo sans retard, 11,2 avec. À 30 ms, le lever de pied sans soupape de la GTI montait à +0,2 dB(A) (9m rouge).
- Cible diesel estimée : `bmepRefD` 10,2 bar au lieu de 12,5. À 12,5 bar, le Cummins faisait 902/1084 N·m et le TDI 256/320 sur cible ; 10,2 vient du couple ∝ (P0 + pression).
- Roots et vis : soupape de décharge dans `blower()`, fuite sortie → entrée de conductance `ouverture × relK` (`relK` = débit balayé au régime maxi ÷ cible). PI aux gains de la wastegate (`wgKp`, `wgKi`, `wgTau`) sur la pression de sortie lissée 10 ms, contre la cible pleine (sans ce lissage : ZL1 47 kPa pour 56 au régime de couple). `st` passe à 5 cases ; `copyFrom` marche toujours.
- Poulie inchangée (`blowerSwept` 0,57), ce qui s'écarte de la consigne (« cible au régime de puissance »). Mesuré : à 0,52, Hellcat 71 kPa et +16,6 %, ZL1 48 kPa, V8 d'essai 49 kPa ; à 0,50, Hellcat 65 kPa et +13,2 %, V8 44 à 45 (9f exige au moins 45). Aucune valeur ne règle le Hellcat sans casser 9f.
- Sifflement : `fadeHi` 16 000 → 10 000 Hz (pas une constante de niveau). Le turbo de test tient maintenant sa cible à 3000 tr/min : arbre à 1986 Hz, passage des pales à 11,9 kHz. 9d : −19,4 dB entre 10 et 23 kHz (limite −25), −39,1 maintenant.
- `spread` 0,02 → 0,025. Avec les deux wastegates sur la même cible, les arbres du V8 biturbo n'étaient plus qu'à 0,19 % l'un de l'autre (9c exige plus de 0,2) ; 0,31 % maintenant. Rapport des sections 1,051 (test unitaire : 1,02 à 1,06).
- `wgMax` inchangé à 3. Ouverture à N_maxi − 300 : de 0,14 (Cummins) à 0,67 (Stinger), pression 64 à 162, toujours ≤ cible (GTI, B58, RS3, C63S, Stinger, Civic R, GR Yaris, Cummins).
- Non mesurés physiquement, seulement calés sur ces portes : `atK`, `atKD`, `wgTau`, `bmepRefD`, `relK`.

## Avant / après (maintien 5 s pleine charge ; kPa relatifs)
« Avant » : `induction.js` de D:/GitHub/engine réinstallé dans p2, qui reproduit `p2-base.txt`.

| moteur | cible | p@couple | couple | p@puissance |
|---|---|---|---|---|
| Stinger | 67 | 48→66 | −10,8→−2,8 % | 65→65 |
| GT-R R35 | 82 | 82→82 | +5,9→+2,0 % | 81→81 |
| Civic R | 119 | 57→119 | −25,4→−2,1 % | 117→117 |
| GTI | 93 | 39→93 | −28,8→−4,7 % | 91→91 |
| WRX STI | 75 | 71→74 | +4,2→+3,5 % | 73→73 |
| GR Yaris | 164 | 86→163 | −22,8→+0,3 % | 162→162 |
| RS3 | 105 | 39→105 | −32,6→−4,9 % | 104→104 |
| Supra 2JZ | 58 | 57→57 | +10,6→+7,5 % | 55→55 |
| B58 | 82 | 37→82 | −22,5→−0,2 % | 81→81 |
| R34 | 69 | 68→68 | +10,6→+7,5 % | 67→67 |
| Giulia | 140 | 92→140 | −12,4→+2,3 % | 139→139 |
| 992 | 94 | 55→94 | −14,8→+1,1 % | 93→93 |
| C63S | 92 | 63→92 | −13,6→−1,9 % | 91→91 |
| Evo IX | 115 | 78→114 | −13,8→−1,1 % | 112→112 |
| Cummins | 77→117 | 22→117 | −41,5→−1,0 % | 75→115 |
| TDI | 78→118 | 20→117 | −43,7→−4,3 % | 76→116 |
| Hellcat (vis) | 80 | 85→80 | +24,7→+21,8 % | 138→80 |
| ZL1 (Roots) | 56 | 58→56 | +10,2→+8,8 % | 110→56 |
| H2 (centrifuge) | 46 | 29→29 | −11,6→−11,6 % | 32→32 |

Turbos : délai jusqu'à ±8 % du couple de 0,48 à 1,97 s ; avant, jamais pour 12 d'entre eux. H2 : toujours jamais.

## Vérifications de fin (après la dernière modification)
1. `catalogue.test.js`, sortie 1. Couple : tout moteur suralimenté à ±10 %, sauf Hellcat 122 % et H2 88 %. Aucune ligne de ralenti en échec. Puissance en échec : S2000, WRX 263/227, GR Yaris 239/206, RS3 237/270, R34 288/206, 992 365/331, Hellcat 440/527, ZL1 354/485, Huracán, Aventador, Evo IX 231/206, Cummins 324/276, Ducati, R1, H2 130/150. Freiné : Giulia 737/950, préexistant (747 avec l'`induction.js` d'origine) ; Corvette C6 514/650 (atmo).
2. Pression : aucun moteur au-dessus de cible + 10 % au régime de couple ni de puissance ; le maximum est 82/82 (GT-R).
3. Portes 9a à 9m : 13/13. 9m, marges minces : pleine charge avant −18,9 dB et poursuite −18,8, plafond −18. 9j : 11,2 dB de moins par unité d'air (exigé : plus de 3) ; rasp −9,4 pour une limite de −7,8.
4. `test/core/*.test.js` : 55 réussis, 4 en échec sur 59 ; `na-reference` vert. Les rouges : « telemetry reuses its array » (connu) et 3 dans `vehicle.test.js` (quickshifter, thrust interruption, traction : autre agent). Le test « turbine area » reste vert parce que `u.x` porte le facteur.

## Écarts restants
- Hellcat : +21,8 % de couple et −16,7 % de puissance, cible du catalogue (80) tenue. Les deux écarts sont de signes opposés : un seul facteur de souffle ne les corrige pas tous les deux.
- ZL1 : −27,1 % de puissance. R34 : +39,6 %.
- H2 : 29 kPa pour 46 à 10 500 tr/min, pas forcée.

## Non vérifié
Coût par échantillon (porte 5) ; son des volumétriques avec la décharge active ; puissance d'entraînement de la vis avec la décharge (calculée sur le débit net) ; charge partielle ; autres suites d'acceptation que 9a à 9m et le catalogue ; PHYSIQUE §11 pas mis à jour (loi de `x`, décharge, `fadeHi`, `spread`).
