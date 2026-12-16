# Rapport conduite, 2e tour : antipatinage (E), quickshifter (D), décisions du lead, suites de C
Vrai moteur (`tools/lib/bench.js`). Scripts dans `C:\Users\jhf\AppData\Local\Temp\claude\s\636837113307\scratchpad\conduite\` : `e8o.js` (mesures de 8o + 0-100, `SEED=n`, `TCSOFF=1`, `ORIG=1`), `qs.js`, `qsdown.js`, `clock.js` (`TYPE=`), `f458.js`, `conv.js`. Le noyau a changé pendant le travail (R1 : 100 km/h en 4,31 puis 3,52 s avec le même `vehicle.js`) : chaque avant/après est mesuré dans la même session, l'« avant » avec `ORIG=1`.

## E. Antipatinage régulateur (`node e8o.js v8 dct man i4 i4auto gov`, `SEED=0` et `1`)
- Régulateur, plancher 0,03, embrayage plafonné à 0,98 de l'adhérence, gaz rendus en 0,12 s : règles et ⚙ au §16.
- Départ, avant → après : aller-retours du papillon 14 à 36 → 2 ; chute de régime 35 % (auto), 66 % (DCT) → 9 à 14 % (seuil 15 %, système chaotique) ; lignes coupées pied au plancher 13 à 41 → 0.
- Passages : glissement au plus +0,02. Auto et DCT gardent le gaz, sans coupure. Bouffées : DCT 1,0 à 1,4 dB, auto 1,9 à 2,5, manuelle V8 0,5 à 5,0, I4 0,2 à 1,1. Bride à 110 km/h : 110,4 à 111,7 km/h, sans coupure ni pompage.
- 0-100 depuis le mouvement, avant → après : V8 auto 4,06 → 4,07–4,09 s ; DCT 4,05 → 3,91–3,93 ; manuelle 4,64 → 4,31 ; I4 8,99 → 8,54–8,55 ; I4 auto 7,72 → 7,84–7,87.
- 8o passe au dernier passage, mais le départ des V8 reste près de la borne : écarts de 5,2 à 7,6 dB selon la graine, pour 6 permis (`DUMP=5`).
  - V8 auto, −7,0 dB à 0,19 s : c'est le régulateur. Le convertisseur s'emballe (glissement 0,53) et le papillon tombe à 0,01.
  - DCT et manuelle : +5 à +7,6 dB, commandes stables. Antipatinage coupé, papillon à 1, des lignes isolées atteignent aussi 5,2 à 6,8 dB : je l'attribue au son ou au noyau.
- Point 5 (test-i4 allumé 91 %) : la 1re dépasse vraiment l'adhérence (poussée 6653 à 8290 N, `F_max` 6814 N). `tcsActive` vaut « échelle < 0,99 ou avance retirée > 1° ».
- **Changement de comportement, DCT** : la montée retire 60° d'avance au lieu de couper l'allumage. Bouffée +5,6 → 1,0–1,4 dB, mais le passage dure 0,13 à 0,16 s au lieu de 0,09. L'assertion unitaire exige maintenant l'avance.

## Décisions du lead
- **Launch control des automatiques** : départ frein-couple, convertisseur en charge. Au lâcher, l'antipatinage agit sur le glissement seul (`node clock.js <id> lc`).
  - Tenue au calage : C63 S 1321–1377 tr/min, Hellcat 1486–1539, Stinger 1394–1488.
  - Changement nécessaire : une roue motrice à l'arrêt tient tant que son couple ne dépasse pas son frein plus son pneu (§16). Avant, elle tournait contre le frein et l'antipatinage tirait le régime vers le bas.
  - Plus bas régime dans les 0,5 s après le lâcher : 91 / 87 / 87 % du régime au lâcher ; glissement maxi 0,18 / 0,55 / 0,11. 0-100 : 5,31 / 4,68 / 5,96 s, contre 5,38 / 4,82 / 6,02 frein tenu sans launch control.
  - Test unitaire : tenue entre 0,9 × min(launch, calage) et 1,08 × launch. Au lâcher, seuil de 70 % seulement : le faux moteur perd 2 % de couple par degré d'avance, la C63 507 y tombe à 74 % (1259 pour 1692).
- Camry `limiter_kmh: 210` (reste dans `estimated`) : 8f vert, 7,43 s et 211 km/h.
- Tes chiffres, frein tenu (catalogue, avant → maintenant) : GT3 3,34 → 3,18 s ; 458 3,66 → 3,29 ; Aventador 2,85 → 2,74 ; C63 507 3,89 → 3,88 ; M3 4,77 → 4,76 ; LT6 3,36 → 3,16 ; R1 3,49 → 2,86 (publié 3,1) ; Panigale 3,44 → 2,85. Vitesses maxi : 458 325, M3 251, C63 283 km/h. Rien ne recule ; le noyau a changé aussi, gains non attribués.
- MCT des C63 : `dct` décrit mieux leur départ (embrayage humide), pour un effet mesuré faible (`TYPE=dct`, frein tenu) : 507 3,88 → 3,83 s ; C63 S 5,38 → 5,13 s. L'écart de la C63 S à 3,9 s ne vient donc pas de la boîte. Donnée non changée.

## D. Quickshifter (`gearbox.quickshift`, R1, Panigale 1199 et H2 en `'up'`, tous `estimated`)
- R1, 2→3 à pleine charge (`node qs.js yamaha-yzf-r1-crossplane up|none`) : 0,352 → 0,203 s ; accélération pendant le passage 0,194 → 0,461 g (0,467 avant) ; à-coup +0,043 g ; embrayage 1,00. 150 km/h 5,72 → 5,58 s ; 200 km/h 8,94 → 8,55 s.
- `'updown'` 3→2 à 140 km/h (`node qsdown.js … updown 140 0|0.5`) : 0,203 s, embrayage 1,00, décélération au plus −0,04 g sous l'établie.
- **0,12 s n'est pas tenable avec `J_e` = 0,10 kg·m²** (`J_e·Δω` ≈ 30 à 36 N·m·s à retirer sous +0,08 g). Avec 0,035, les tests unitaires donnent 0,07 à 0,10 s ; avec la loi actuelle, 0,18 à 0,25 s, et un gain de 0,57 s sur deux montées.

## C, suites
- 8l vert ; `test-v8-dct` en roue libre 2→1 : −0,13 → −0,08 g, soit +0,05 pour 0,08 permis (copie de 8l qui affiche ses mesures), sans traitement propre à la 1re. Causes au §16 : le gaz du noyau arrive 15 à 20 ms tard ; il faut couper à −15 % ; en roue libre, l'embrayage ne pousse plus.
- Convertisseur au ralenti, en prise à l'arrêt (`node conv.js`) : ZL1 119,9 N·m à 700 tr/min ; Giulia 150,4 N·m à 950 tr/min.
- 458, freinage 3→2 (`node f458.js 0.7`) : −0,938 g avant ; −0,905 g à 0,3–0,4 s (moteur −69 N·m) ; −0,771 g à 0,8–1,0 s (−25 N·m), mais déjà en 1re. Couple négatif, donc pas de poussée : c'est un palier.

## Tests
- `drive.test.js` 8e à 8o tous verts ; `vehicle.test.js` 30 sur 30. Suite complète : 120 passent, 7 échouent. Hors véhicule : 2, 3d (échoue pareil avec l'origine), 4d, 4e, catalogue moteurs. La tenue au frein échoue pareil avec le `vehicle.js` d'origine (Giulia 736 tr/min, C6 Z06 514). Reste le coût, à 166,7 ns sous la charge de la suite.
- **Coût** (`cost.js`, en alternance) : 72 à 76 ns par `step` contre 55 à 60 à l'origine. Dans la suite complète, l'origine fait 108 ns : la limite de 150 ns ne tient plus sous charge.

## Non fait, hors de mes fichiers
- Non testés : `'updown'` sous gaz, montée en mode `manual`. Pas touchés : la loi `J_e` des motos ; la bouffée au rallumage après la coupure de décélération en manuelle (5,0 dB sur une graine) ; les à-coups des passages manuels sans quickshifter (+0,30 à +0,39 g en montée).
