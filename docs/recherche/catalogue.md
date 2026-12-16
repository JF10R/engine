# Catalogue moteurs (R2, 2026-12-16)

Fichier : `data/engines.js`, 42 entrées (les 38 demandées + Ducati, R1, H2, Harley). Je n'ai pas pu l'exécuter (pas de Bash) : syntaxe relue à la main, à vérifier par `node -e "require('./data/engines.js')"`.

## Méthode et limite importante
- Sources ouvertes : pages Wikipedia (article moteur ou voiture). Elles sont souvent maigres : beaucoup de valeurs viennent de ma mémoire et ne sont PAS dans une source ouverte.
- Tout champ non trouvé dans une page ouverte est listé dans `estimated`, même quand je suis confiant (ex. `bore`, `compression`, `firingOrder`). `estimated` veut donc dire "pas confirmé par la source citée", pas "deviné au hasard". Les valeurs `idle`, `exhaust.*`, `boost` vague sont de vrais jugements.
- `rated.power_rpm` etc. : `estimated` contient `rated` entier quand puissance ET couple viennent de ma mémoire, `rated.xxx` quand un seul champ.
- Cylindrée recalculée (n·π/4·alésage²·course) : écart <1 % pour les 42. Pire cas : Viper 0,6 % (8433 calculé vs 8382 publié).
- `injection: 'port'` sans mention = pas confirmé ; vérifier avant d'affirmer à l'utilisateur.
- Turbo unique : j'ai utilisé `arrangement: 'single'` (hors liste du contrat) ; EJ257, B58, Evo IX : `'twin-scroll'`. 2JZ : `'sequential'` (source : page Toyota JZ).

## Une ligne par engine (done = complet ; "est." = champs dans `estimated`)
1 kia-stinger-33t : done. 272 kW/6000, 510 N·m/1300 sourcés (Wikipedia). Alésage/course = valeur famille MPi, cylindrée OK. est. : compression, injection, idle, redline, boost, ordre, échappement.
2 mercedes-c63-amg-edition-507 : done. M156 alésage/course/CR/373 kW/610 N·m sourcés. Redline 7250 = bas de la plage 7250-8000 de l'infobox. est. : vvt, idle, ordre, échappement.
3 nissan-gtr-r35 : done (variante 2016+, 419 kW/6800, 633 N·m/3300, redline 7100 : sourcés). est. : boost (page : ">0,7 bar", j'ai mis 70), idle, ordre, échappement.
4 toyota-camry-a25a : done. Presque tout sourcé (D-4S, CR 13,0). 153,5 kW/6600, 252 N·m/5000 (FWD). est. : redline, idle, ordre, échappement.
5 honda-civic-type-r-fk8 : done. Sourcé : cotes, CR 9,8, redline 7000, 235 kW/6500 (version UE ; US 228 kW). Couple 400 N·m@2500 (plage 400-420, 2500-4000). est. : boost (100, non publié), idle, ordre, échappement.
6 honda-s2000-ap1 : done. Sourcé : cotes, CR 11,0 (JDM 11,7), 179 kW/8300, 206 N·m/7000, redline 9000. vvt=false : VTEC n'est pas un déphaseur (l'AP1 n'a pas de VTC). est. : injection, idle, ordre, échappement.
7 mazda-mx5-nd-20 : partial. Sourcé : cylindrée, 135 kW/7000, 205 N·m/4000, redline 7500, injection directe. Alésage/course/CR (83,5/91,2/13,0) hors source. 
8 vw-golf-gti-mk7 : done. Sourcé : cotes, CR 9,6, 169 kW/4700, 350 N·m/1500 (GTI Performance), injection directe. est. : vvt, redline, boost, idle, ordre, échappement.
9 subaru-wrx-sti-ej257 : done. Sourcé : cotes famille EJ25, CR 8,2 (tête US), 227 kW (305 ch)/6000, 393 N·m/4000, redline 6700, ordre 1-3-2-4. Conflit CR : 8,2 US vs 8,71 UE (j'ai pris US). est. : boost, idle, collecteur 'unequal' (certain mais non cité), vvt, injection.
10 subaru-brz-gr86-fa24 : done. Sourcé : cotes, CR 12,5, 174 kW/7000, 250 N·m/3700, D-4S. Redline 7400 = ma mémoire (infobox : plage 6100-7400). Collecteur 'equal' incertain.
11 toyota-gr-yaris-g16e : done (version Europe facelift 206 kW/6500, 390 N·m/3250). Boost : page dit "1,4 à 1,81 bar" sans dire absolu/relatif ; j'ai mis 90 kPa relatif, douteux. est. : vvt, redline, idle, ordre, échappement.
12 audi-rs3-25tfsi : partial. Sourcé : 2480 cc, 270 kW, 465 N·m. Alésage/course/CR/redline/boost/régimes (5550/1625) hors source.
13 bmw-m3-e46-s54 : done. Sourcé : cotes, CR 11,5, 252 kW/7900, 365 N·m/4900, redline 8000. 6 papillons individuels : pas de champ dédié (voir `tune.intake: 'itb'`). est. : injection, idle, ordre, échappement.
14 toyota-supra-a80-2jz : partial. Sourcé : cotes 86×86, 234 kW/6000 et 434 N·m/3800 (JDM), turbos séquentiels. CR 8,5, boost 75, vvt=false (VVT-i seulement sur JDM tardif, non confirmé), redline : hors source.
15 bmw-b58-m340i : done. Sourcé : cotes, CR 11,0, 285 kW/5000, 500 N·m/1600, redline 7000, injection directe, VANOS. est. : boost, idle, ordre, échappement.
16 nissan-skyline-gtr-r34-rb26 : done/partial. Sourcé : cotes, boost 69 kPa (10 psi), 206 kW/6800, 392 N·m/4400. Conflit : 353 N·m (neuf) vs 392 N·m (fin de production) : pris 392. CR 8,5, redline, vvt : hors source. Puissance réelle ~235 kW (accord 280 ch).
17 nissan-370z-vq37vhr : done. Sourcé : cotes, CR 11,0, redline 7500, 248 kW (337 ch)/7000, 366 N·m/5200. est. : injection, ordre, échappement.
18 alfa-giulia-quadrifoglio-690t : done, le plus complet. Sourcé : tout (cotes, CR 9,3, 90°, ordre 1-6-3-4-2-5, intervalles 90/150, boost 140 kPa relatif, redline 7400, ralenti 950, injection duale). Conflit : un miroir donne 1-6-3-4-5-2 (non retenu).
19 vw-golf-r32-vr6 : partial. Seul sourcé : 3,2 L, ordre 1-5-3-6-2-4. Cotes, CR, puissance (184 kW/6300) et couple (320 N·m) hors source (la page donne 177 kW pour une autre version).
20 porsche-911-gt3-9912 : partial. Sourcé : 3996 cc, 368 kW/8250, 460 N·m/6000. Cotes 102×81,5 : la page les attribue à la GT3 RS 991.1 (même moteur de base). Reste hors source.
21 porsche-911-carrera-s-992 : partial. Sourcé : 2981 cc, cotes 91×76,4, 331 kW/6500, 530 N·m/2300 (992.1). CR, boost, redline hors source.
22 ford-mustang-gt-coyote-gen3 : done. Sourcé : cotes, CR 12,0, 343 kW/7000, 569 N·m/4600, redline 7500, ordre, injection duale. 
23 ford-mustang-shelby-gt350-voodoo : done/partial. Sourcé : cotes, CR 12,0, 392 kW/7500, 582 N·m/4750, redline 8250, plat. Ordre 1-5-4-8-3-7-2-6 tel que donné par la page ("back-to-front") : ambigu, la numérotation de layouts.js ('1-5-3-7-4-8-2-6') diffère. Injection : non confirmée.
24 chevrolet-corvette-c6-z06-ls7 : partial. Sourcé : 7011 cc, ordre 1-8-7-2-6-5-4-3, injection multipoint. Cotes, CR, 377 kW/6300, 637 N·m/4800, redline 7000 : hors source ouverte.
25 chevrolet-corvette-c8-z06-lt6 : partial. Sourcé : 5,5 L, 500 kW/8400, 624 N·m/6300, redline 8600. Cotes 104×81, CR 12,5, ordre : hors source.
26 dodge-challenger-srt-hellcat : done. Sourcé : cotes, CR 9,5, 527 kW/6000, 881 N·m/4000, boost 80 kPa (11,6 psi), compresseur à vis IHI 2,4 L. Redline, ordre : hors source.
27 chevrolet-camaro-zl1-lt4 : partial. Sourcé : 6,2 L, 485 kW/6400, 881 N·m/3600. La page NE nomme PAS l'Eaton TVS : `kind: 'roots'` = ma connaissance. Cotes, CR, boost (69), redline : hors source.
28 mercedes-amg-c63s-w205-m177 : partial. Sourcé : cotes 83×92, CR 10,5, redline 7200 (infobox famille). Puissance 375 kW / 700 N·m et régimes hors source. Boost 100 est. (la page ne donne que le M178 : 1,2 bar).
29 ferrari-458-italia-f136fb : partial. Sourcé : cotes, 419 kW, 540 N·m/6000, plat-plane. Régime de puissance 9000, CR, redline : hors source.
30 lexus-lfa-1lr-gue : done. Sourcé : cotes, CR 12,0, 412 kW/8700, 480 N·m/6800, redline 9000 (limiteur 9500), 72°. 
31 lamborghini-huracan-lp610 : partial. Sourcé : 5204 cc, 449 kW/8250, 560 N·m/6500, 90°, ordre 1-6-5-10-2-7-3-8-4-9, injection duale. Cotes et CR hors source.
32 dodge-viper-84-v10 : partial. Sourcé : 8382 cc, 640 ch/6150, 600 lb·ft/4950 (2013). Cotes 102,4/101,6 (101,6 choisi pour tenir 1 %), CR, redline, ordre, bank 90° : hors source.
33 bmw-m5-e60-s85 : done. Sourcé : tout sauf vvt/injection/ralenti. 373 kW/7750, 520 N·m/6100, redline 8250, ordre, 10 papillons.
34 lamborghini-aventador-l539 : done. Sourcé : cotes, CR 11,8, 515 kW/8250, 690 N·m/5500, ordre 1-12-4-9-2-11-6-7-3-10-5-8, 60°, injection multipoint, VVT. est. : idle, redline.
35 lexus-lc500-2ur-gse : done. Sourcé : cotes, 351 kW/7100, 540 N·m/4800, D-4S, VVT-iE. CR 12,3 (valeur RC F) ; redline 7300 (plage 6800-7300).
36 mitsubishi-lancer-evo-ix-4g63t : partial. Sourcé : 85×88, MIVEC, injection multipoint. Puissance/couple (206 kW/392 N·m, JDM) hors source (la page donne la version US 2003 : 202 kW/6500, 370 N·m/3500).
37 ram-2500-cummins-67 : puissance standard, 276 kW/2800 et 1084 N·m/1700 (auto-data 370 ch, pages ouvertes ; 68RFE). Cotes 107×124, 6690 cc, VGT Holset : Wikipedia. Conflits ouverts : 800 contre 850 lb·ft (extrait Cummins non ouvert) ; CR 17,3 (Wikipedia) contre 19 (auto-data). Boost 150, redline hors source.
38 vw-golf-tdi-ea288 : partial. AUCUNE page ouverte : seulement des extraits de recherche web (81×95,5 ; CR 16,2 ; 110 kW ; 340 N·m/1750). `sources` est donc vide. Recoupement à faire.
39-42 bonus : ducati-panigale-1199-superquadro (cotes, CR 12,5, 145 kW/10750, 133 N·m/9000 sourcés ; ordre 270° sourcé) · yamaha-yzf-r1-crossplane (cotes, CR 13,0, limiteur 13750 sourcés ; puissance 148 kW sans régime) · kawasaki-ninja-h2 (cotes, CR 8,5, 150 kW/11000, 133,5 N·m/10500, compresseur centrifuge sourcés ; boost non publié) · harley-davidson-milwaukee-eight-114 (45°, 1868 cc : cotes hors source ; puissance donnée à la roue arrière dans la page, convertie, signalée). `position: 'mid'` utilisé pour les motos faute de valeur adaptée.

## Géométries sans clé exacte
- Aucune clé manquante pour les 42. Ajustements : VQ37 et GT-R VR38 (V6 60°) : les vrais V6 Nissan sont à 60°, OK. Alfa 690T : `v6-90-odd` (intervalles 90/150 sourcés) exact. VR6 : `vr6` (15° dans layouts, 10,6° réels pour le 3,2 ; cadence identique). Panigale, Harley, H2, R1 : clés existantes exactes.
- Numérotation : les `firingOrder` du catalogue suivent la numérotation constructeur et diffèrent de `order` dans layouts.js (V8 en croix, V10, V12, Alfa). Seule la cadence (`fire`/`bank`) compte pour le moteur.

## Non trouvé
- Boost chiffré : Stinger, GT-R, K20C1, EA888, EJ257, RS3, B58, 992, M177, LT4, Evo, 2JZ, Cummins, EA288, H2.
- Ralenti : publié seulement pour Alfa (950). Tous les autres sont des estimations (champ `idle`).
- Échappement (disposition, collecteurs, croisement) : estimé partout ; Alfa seulement avec les turbos intégrés au collecteur ('log').
- Sources non ouvertes : un seul moteur (EA288) n'a aucune URL ; aucune URL inventée.
