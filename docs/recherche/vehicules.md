# Véhicules (R2, 2026-12-16)

`data/vehicles.js` : 42 entrées, une par id de `data/engines.js`. Non exécuté (pas de Bash) : à valider par ton contrôle de schéma.

## Limite principale
Seules les 4 voitures d'exemple et quelques autres ont des rapports de boîte lus sur une page ouverte. Pour les autres, rapports et pont viennent de ma mémoire ou sont calés ; `gearbox` est alors dans `estimated`. Les pages Wikipedia donnent presque toujours masse, empattement, dimensions, 0-100, vitesse max, jamais les rapports.
`estimated` = non confirmé par une source citée. `sources: []` = aucune page ouverte pour ce véhicule (tout est en `estimated`).
Règles appliquées : weightFront, cgHeight_m (0,39·h), frontalArea (0,81·l·h), motos 0,50 / 0,60 / 0,60, comme demandé. 0-60 mph ×1,04 quand seul 0-60 existe.

## Les 4 voitures de validation (rapports et pont sourcés)
- **kia-stinger-33t** : RWD, auto 8 rapports. Rapports + pont 3,54 : ultimatecarpage. Masse 1780 kg, 0-100 4,9 s, 270 km/h, Cd 0,30 : auto-data (2017-18). Conflits : masse 1855 (Top Gear, non ouvert) ; 0-100 4,6 s RWD selon Wikipedia (j'ai pris 4,9, valeur de lancement). Pneu 255/35R19 sourcé. Redline top gear : 412 km/h (pub. 270 ; limité).
- **mercedes-c63-amg-edition-507** : MCT 7. Rapports, pont 2,82, pneus 255/30R19, empattement 2765 : auto-motor-und-sport. Masse 1730, 0-100 4,2, 280 km/h : auto-data. Conflit : un extrait de recherche donnait un pont 3,06 (non retenu). Cd estimé. Redline : 422 km/h.
- **nissan-gtr-r35** : GR6 DCT. Rapports, pont 3,700, pneus 285/35R20, 54/46, Cd 0,26 : communiqué Nissan USA 2017 (1ère 4,056 ici ; 4,054 de ma mémoire). Masse 1785 et 2,7 s / 323 km/h (201 mph) : evo + Wikipedia. Redline top gear : 321,6 km/h, soit 0,4 % SOUS les 323 publiés : écart de tolérance (rayon pneu / redline 7100) ; signalé, non corrigé.
- **toyota-camry-a25a** : FWD, UB80E 8 rapports. Rapports + pont 2,80 + empattement : carspecs.us ; masse 1470 : auto-data. Pneu 215/55R17 = une des options listées (non confirmé pour cette version). 0-100 = 7,76 s (0-60) ×1,04 ; vitesse max 210 : estimations (aucune source). Redline : 457 km/h.

## Autres (une ligne : version/boîte, point faible ; V = vitesse à la redline en dernier rapport, km/h, vs publiée)
- honda-civic-type-r-fk8 : 6MT. Tout de mémoire (page 404). V 287 / 272.
- honda-s2000-ap1 : 6MT. Rapports, pont 4,100 × réduction secondaire 1,160 = 4,756 (sourcés, Wikipedia). Vitesse max et 0-100 estimés (6,0 = 0-60 5,8 ×1,04). V 278 / 240.
- mazda-mx5-nd-20 : 6MT 184 ch. Dimensions sourcées ; masse, rapports mémoire. V 360 / 219.
- vw-golf-gti-mk7 : 6MT, 230 ch (0-100 6,2 s, table Wikipedia ; texte dit 6,4). Rapports mémoire (peu sûrs). V 321 / 250.
- subaru-wrx-sti-ej257 : 6MT TY85. Masse/dim. Wikipedia (WRX VA, pas STI). V 280 / 255 (estimée).
- subaru-brz-gr86-fa24 : 6MT. Masse 1280 (plage 1270-1307), 5,4 s, 225 km/h bridés : Wikipedia. V 277 / 225.
- toyota-gr-yaris-g16e : 6MT. Masse, 0-100, 230 km/h bridés sourcés ; rapports mémoire. V 367 / 230.
- audi-rs3-25tfsi : 8V, S tronic 7. Rapports peu sûrs (calés sur le pont 4,056). 0-100 4,3 et 250 km/h : mémoire. V 353 / 250.
- bmw-m3-e46-s54 : 6MT. Masse, empattement, 5,2 s, 250 km/h : Wikipedia. Rapports mémoire. V 332 / 250.
- toyota-supra-a80-2jz : TT 6MT. Masse 1565, empattement, pneus 255/40R17, 53/47 : Wikipedia. 0-100 4,8 et 250 km/h estimés. V 328 / 250.
- bmw-b58-m340i : M340i (pas Supra A90), ZF 8HP. 0-100 4,6 s : Wikipedia. Masse 1620 et rapports mémoire. V 432 / 250.
- nissan-skyline-gtr-r34-rb26 : 6MT Getrag. Masse 1560, 4,4 s, dimensions : Wikipedia. 180 km/h = bridage JDM (mémoire). V 341 / 180.
- nissan-370z-vq37vhr : 6MT. Masse (borne basse de l'infobox 1547), dimensions, Cd 0,30 : Wikipedia. 4,9 = 0-60 4,7 ×1,04. V 343 / 250.
- alfa-giulia-quadrifoglio-690t : ZF 8HP. Masse 1734, 3,9 s, 307 km/h, Cd 0,31, 52,5/47,5 : Wikipedia. Rapports/pont mémoire. V 382 / 307.
- vw-golf-r32-vr6 : DSG 6, 4motion. 6,2 s, 250 km/h bridés, Cd 0,32 : Wikipedia. Masse, rapports mémoire. V 345 / 250.
- porsche-911-gt3-9912 : PDK 7. Masse 1430, 3,4 s, 318 km/h : Wikipedia. Rapports et pont CALÉS pour que V dépasse la vitesse max (non sourcés). V 330 / 318.
- porsche-911-carrera-s-992 : aucune page ouverte, tout mémoire/calé. V 332 / 308.
- ford-mustang-gt-coyote-gen3 : 6MT. Empattement 2720, 4,4 s (0-60), 155 mph : Wikipedia. Masse, rapports mémoire. V 409 / 249.
- ford-mustang-shelby-gt350-voodoo : 6MT TR-3160. 4,2 s (0-60), 172 mph : Wikipedia. Rapports, masse mémoire. V 456 / 277.
- chevrolet-corvette-c6-z06-ls7 : 6MT T56. Masse 1427, empattement, pneus 325/30R19, 0-60 3,6 : Wikipedia. Rapports mémoire ; vitesse max 319 mémoire. V 459 / 319.
- chevrolet-corvette-c8-z06-lt6 : DCT 8. Masse 1663, pont 5,56, pneus 345/25R21, 195 mph : Wikipedia. Rapports mémoire (cohérents : V 327 / 314). 
- dodge-challenger-srt-hellcat : aucune page ouverte ; auto 8 rapports, tout mémoire. V 485 / 320.
- chevrolet-camaro-zl1-lt4 : 10L90 auto. Seule la source de puissance (Wikipedia). Reste mémoire. V 411 / 318.
- mercedes-amg-c63s-w205-m177 : MCT 7. Empattement 2840, 3,9 s, 290 km/h : Wikipedia. Rapports = ceux du W204 (donneur, page AMS) ; pont 3,06 mémoire. V 406 / 290.
- ferrari-458-italia-f136fb : DCT 7. Rapports, pont 5,14, masse 1565, 3,4 s, 325 km/h : Wikipedia. V 342 / 325.
- lexus-lfa-1lr-gue : ASG 6. Masse (1580 infobox ; 1480 tableau constructeur, conflit), empattement, 3,7 s, 326 km/h, Cd 0,31, 49,8/50,2 : Wikipedia. Rapports calés. V 342 / 326.
- lamborghini-huracan-lp610 : DCT 7. Masse 1553, Cd 0,39, 325 km/h : Wikipedia ; 0-100 2,6 = test C&D 2,5 (0-97) ×1,04. Rapports calés. V 342 / 325.
- dodge-viper-84-v10 : 6MT TR6060. 3,5 s, 332 km/h, Cd 0,364, pont 3,55 : Wikipedia. Masse, empattement, pneus, rapports mémoire. V 411 / 332.
- bmw-m5-e60-s85 : SMG III 7 (type 'dct', boîte robotisée mono-embrayage). Masse 1855, empattement, 4,7 s, 250 km/h : Wikipedia. Rapports/pont calés (V 310 / 250 bridés).
- lamborghini-aventador-l539 : ISR 7. Masse 1731 (UE, avec fluides ; sec 1575), 2,9 s, 350 km/h : Wikipedia. Rapports calés. V 361 / 350.
- lexus-lc500-2ur-gse : 10AT. Empattement, 4,4 s (0-60) : Wikipedia. Reste mémoire. V 511 / 270.
- mitsubishi-lancer-evo-ix-4g63t : 5MT JDM. Empattement, dimensions : Wikipedia. Rapports, masse, 4,6 s (0-60 US ×1,04), bridage 180 : mémoire. V 279 / 180.
- ram-2500-cummins-67 : Ram 2500 à puissance standard (276 kW, 1084 N·m), boîte 68RFE (3,23 … 0,63), cabine double longue 4x2 : masse 3321, empattement 4,293, pneu 275/70R18 (auto-data 370 ch + dieselhub 68RFE, ouverts). Conflits ouverts : 800 contre 850 lb·ft ; CR 17,3 contre 19. Pont 3,73, 0-100 et vitesse max estimés. V 216 / 170.
- vw-golf-tdi-ea288 : 6MT 150 ch. 0-100 8,6 et 216 : mémoire (Wikipedia Golf Mk7 ouverte, rien de spécifique). V 287 / 216.
- ducati-panigale-1199-superquadro : masse 193 (S, mesurée), empattement 1437, pneu 200/55R17, 285 km/h mesurés : Wikipedia. Rapports mémoire ; final 5,275 = primaire 1,84 × 15/43 (mémoire). V 301 / 285.
- yamaha-yzf-r1-crossplane : masse 199 (revendiquée), empattement 1,40, pneu 190/55R17, 299 km/h : Wikipedia. Rapports mémoire. V 354 / 299.
- kawasaki-ninja-h2 : masse 240 (à sec en réalité "wet" selon la page), empattement 1450, pneu 200/55R17, 296 km/h, 0-60 2,6 : Wikipedia. Rapports mémoire. V 442 / 296.
- harley-davidson-milwaukee-eight-114 : aucune page ouverte (404), tout estimé, modèle non précisé. V 299 / 180.

## Corrections du second passage (2026-12-16)
Pages ouvertes : carspecs.us (Viper 2013, Supra 1997, Mustang/GT350 2018, 911 Carrera S 2020), corvsport.com (Z06), auto-data.net (Huracán, Camaro ZL1, S2000, MX-5 ND, Camry 2.5 181 ch), Wikipedia Ford-GM 10 vitesses, hondanews (FK8), dieselhub (AS69RC), auto-motor-und-sport (Viper). Les 403/404 : Chevrolet, Dodge, Porsche PDF, Ford PDF, Harley PDF, topgear, caradvice/drive.com.au.
1. 0-100 : Huracán 2,6 → 3,2 s (auto-data, page ouverte ; 1422 kg y est un poids à sec, je garde 1553 kg Wikipedia). Z06 C8 : seul un 0-60 mph de 2,6 s existe (GM, préliminaire ; aucun 0-100 maker) ; 2,7 s reste, `rated.zeroTo100_s` en estimated. Le vrai écart venait des rapports : ceux de CorvSport (2,91 … 0,33, pont 5,56) remplacent les miens (4,56 …), 1ère = 16,2:1 au total. ZL1 : pas de 0-100 maker (GM : 0-60 3,5 s), 3,6 s = ×1,04, estimated. Viper : 3,5 s (Wikipedia, étiqueté 0-62) contre 3,9 (auto-data) et 4,2 (AMS, mesure) ; 3,9 retenu, estimated (extraits de recherche seulement).
2. Autres corrections de données : Viper : rapports 2,26/1,58/1,19/1,00/0,77/0,63 (carspecs ; AMS donne 1ère 2,66, conflit), pneu AR 345/30R19, masse 1521 kg. ZL1 : rapports 10L90 4,696 … 0,636 (Wikipedia), masse 1789 kg, pneu AR 275/35R20 (le 3,27 de pont reste estimé). Carrera S 992 : rapports 4,89 … 0,61, pont 3,39, masse 1534 kg, empattement 2,451 (carspecs). GT350 : rapports 3,25/2,23/1,61/1,24/1,00/0,63, masse 1706 kg, pneu AR 305/35R19 (carspecs) : ma 4ème/5ème étaient fausses. FK8 : masse 1414 kg, 6ème 0,735, 0-100 5,8 (extrait paultan, estimated). MX-5 : masse 1025 kg, 0-100 6,5, 219 km/h (auto-data). S2000 : masse 1270, 0-100 6,2 s, 240 km/h (auto-data ; pneu 16" de Wikipedia gardé, auto-data donne du 17").
3. Supra A80 : pneus 235/45ZR17 AV / 255/40ZR17 AR (carspecs, Goodyear/BFGoodrich fitment) = classe UHP d'été : `grip` 'street' → 'sport'. Rapports/pont confirmés (3,83 … 0,79 ; 3,13). 0-100 4,8 reste (0-60 C&D 4,6 mémoire ×1,04).
4. Vitesses max trop hautes dans le modèle (S2000, MX-5, Camry, Ram, Harley, GT350) : je n'ai trouvé AUCUNE page qui dise « bridée » pour ces voitures, donc `limiter_kmh` reste null. Indices : MX-5 219 (auto-data) contre 233 (fastestlaps, extrait) ; S2000 240-242 partout ; GT350 : Motor1 (extrait) ~173 mph en 5ème près de la redline, donc limitation par rapport/traînée, pas par bride ; Camry : auto-data donne 210 pour la 2.5 de 181 ch (page ouverte), rien pour l'A25A. Je n'ai pas modifié cd/surface faute de source. Décision de modèle (bride ou cd plus haut) à ta charge.
5. Sans source : Hellcat (pages Dodge/Autoblog en 403 ; seul un extrait donne 4449 lb), Harley (pdf illisible). Ram 2500 : corrigé (puissance standard, 68RFE, voir sa ligne ci-dessus ; l'AS69RC n'équipe que le 3500 HO). Harley : extraits de recherche (pas de page ouverte) donnent primaire 34/46, courroie 32/66, rapports totaux 9,311/6,45/4,79/3,88/3,31, empattement 64,2 in, pneu 150/80B16 (Street Bob 114), masse 297-310 kg : intégrés (rapports = total/2,791, `sources: []`, tout estimated). 992, FK8 : maintenant sourcés.
6. `node --test test/acceptance/data.test.js` : NON exécuté (cet agent n'a pas de shell).

## À savoir
- Tous les V ≥ publiés (contrôle fait à la main avec rayon = jante/2 + flanc, régime = redline du catalogue), sauf le R35 (-0,4 %, signalé).
- Les cas "rapports calés" (GT3, LFA, Huracán, Aventador, M5, RS3) ont un pont choisi pour tenir la vitesse max : l'accélération en chaque rapport est donc approximative.
- Aucun conflit de cylindrée ou de limiter n'est résolu ailleurs que dans cette liste.
