# Catalogue course (vague 2, 2026-12-16)
8 entrées ajoutées. Total : 61 moteurs, 61 véhicules. `grip: 'track'` partout ; tailles de pneu F1/F2/F3 au format du schéma (largeur/profil%R13), profil déduit du diamètre réglementaire.
## Entrées et sources
- bugatti-veyron-w16 : ultimatespecs, Wikipedia, zeperfs, AMS. 4 turbos : le schéma n'accepte que 1 ou 2, entré avec count 2 (`induction` en estimated, dit dans le label). Pont 2,58 = 3,64 x 0,71 (boîte de transfert, forum non ouvert) : estimé. Bikeshift : 384 km/h pour 407 publiés.
- pagani-zonda-f-m297 : supercarnostalgia, Wikipedia, auto-data. Rapports 2,505...0,691 / 3,54 d'un extrait motormatchup non ouvert : estimé. CR 10,0 contre 10,5 (encycarpedia). Bikeshift : 338 pour 345.
- ferrari-f2004-tipo-053 (V10), ferrari-f2008-tipo-056 (V8) : Wikipedia, f1technical, règlement FIA 2008. Layout V10 : `v10-90-odd`, estimé (90 deg ; pas de clé 90 deg régulière). Boîte 7 rapports estimée (dérivée du régime max).
- mecachrome-v634t-f2, mecachrome-v634-f3 : Wikipedia, FIA, formula1.com. Bloc à 95 deg, clé `v6-90-even` (la plus proche). Bikeshift : F2 315 pour 335, F3 276 pour 300. Couple F3 420 N.m (Wikipedia) donne 15,5 bar de PME : douteux pour un atmo.
- mercedes-amg-gt3-m159, porsche-911-gt3-r-992 : hauptracingteam, Wikipedia, bosshunting, stuttcars. Puissance sous BoP, année non indiquée. Empattement AMG = route (2,630), compressions, boîtes : estimés. Bikeshift : 310 pour 332, 281 pour 295.
## Écartées
Zonda/Huayra complet : Zonda F gardée. Agera RS : rapports/pont contradictoires. Chiron, Jesko, Huayra : pas essayés. F4 : non recherchée. 296 GT3 : cotes d'une autre voiture (296 Challenge), puissance d'extraits non ouverts. Oreca 07/GK428 : alésage et course introuvables. Cadillac V-Series.R : puissance moteur seul non publiée (500 kW est hybride compris).
## Contrôles
Suite data : 5/5. Ralenti : veyron 803/800 ok, zonda 799/800 ok, f2 1978/2000 ok, f3 1998/2000 ok, amg 1003/1000 ok, gt3r 991/1000 ok.
**F2004 et F2008 calent** (idle 0/2000, voiture immobile) : ralenti borné à [300, 2000] par buildConfig ("idle (rpm) = 4500 is outside"), le vrai ralenti F1 est ~4500 ; j'ai mis 2000 (estimé) et le moteur ne tient pas. Données gardées, noyau non touché.
## Tableau pneus et aérodynamique (valeurs à poser ; toutes estimées sauf mention)
id | slick | downforce_m2 | aeroFront
veyron | false | non calculable (3425 N, vitesse inconnue, Wikipedia) | 0,35
zonda-f | false | non sourcé | -
f2004 | true | 4,2 | 0,43
f2008 | true | 4,0 | 0,42
f2 | true | 3,0 | 0,42
f3 | true | 2,4 | 0,42
amg-gt3 / 911 gt3 r | true | 3,4 (1000 kgf à 250 km/h, typique) | 0,40
Agera RS (non entrée) : 485 kg à 250 km/h donne 1,61 m2 (koenigsegg.com).
## Observé, non corrigé
Bornes de ralenti du noyau [300, 2000] excluent les F1. Schéma : `count` turbo limité à 2.
## Après vérification (lead, 2026-12-16)
Entrées retenues : 6. Les deux F1 sont rangées dans `data/parked/formula1.js` (non chargé) : à la borne de l'ajustement elles font 429 kW sur 645 et 354 sur 577.
Posé : slicks et appui du tableau ci-dessus sur F2, F3 et les deux GT3 ; ralenti de la F3 à 2500 (elle cale à 2000 une fois ajustée) ; turbos de la Veyron en parallèle.
Pointe mesurée après ajustement : Veyron 400 (407 publiés), Zonda F 358 (345), F2 317 (335), F3 284 (300), AMG GT3 318 (332), 911 GT3 R 284 (295).

## Vague 2b (4 entrées ; total 63 moteurs, 63 véhicules)
- abarth-f4-t421 (Tatuus F4-T421) : Pirelli press, Wikipedia T421/Fiat FIRE, fiaformula4.com. Estimés : cotes (celles du 1.4 T-Jet de série), CR, redline, boost, couple, régimes, rapports, Cd, appui. Puissance 129/129 kW ; 228 km/h pour 240 (generique FIA), rapport 6 atteint.
- koenigsegg-agera-rs : koenigsegg.com (fiche RS), Wikipedia. Rapports 3,13...0,68 / 3,364 d'un extrait Agera R non ouvert : estimés. Fiche contradictoire (couple 1280 vs 1100 N.m ; redline 8250 vs 7500) : 1280 et 8250 pris. Puissance 869/865 kW ; 437 km/h pour 447 (record), 7e atteint ; 0-100 3,0 s pour 2,8. Ralenti 900 calait (827) : 1100.
- oreca-07-gk428 (LMP2) : Wikipedia GK428/Oreca 07/GL458, lemansultimate. Cotes DÉRIVÉES de 4200 cc avec le rapport alésage/course 1,315 du GL458 (95,8 x 72,8) : estimées. 450 kW = chiffre 2017-20 (536 ch depuis 2021). Puissance 428/450 kW (95,1 %), breath 1,60 = borne : à garder, couple -8 %. 306 km/h pour 320, 6e atteint ; ralenti 2500 calait : 3500 (3424).
- porsche-963-9rd (GTP, thermique seul) : Wikipedia, newsroom Porsche, racing.porsche.com. Cotes publiées 96 x 81 donnent +2,1 % : course 79,3 estimée (4593 cc). Puissance 499/500 kW ; 317 km/h pour >330, 7e atteint. Hybride non modélisé.
- Ralenti tenu à moins de 5 % : f4 1524/1500, 963 2506/2500, oreca 3424/3500 ; Agera 1100 : 1058 (3,8 %). Suite data : 5/5 ; catalogue.test.js : voir le message final.
- Écartées : Cadillac V-Series.R (puissance moteur seul non publiée) ; Chiron et Huayra (non essayés).
- Aéro posée : grip 'slick' + downforce_m2/aeroFront estimés (f4 1,0/0,42 ; oreca 2,7/0,40 ; 963 3,2/0,42) ; Agera 1,61 m2 dérivé de 485 kg à 250 km/h (source), grip 'track' (pneus route Cup2).
### Après vérification (lead, 2026-12-16), sur le noyau committé
- Corrigé : Porsche 963 à 95 x 81 mm (exactement 4593 cc ; 96 x 81 en donne 4690), `bore`, `boost_kPa` et `rated.power_kW` marqués estimés. Agera RS en vilebrequin en croix (`v8-cross`) : le vilebrequin plat a été annoncé comme nouveauté de la Jesko (souvenir, source non rouverte), reste estimé.
- Ajustement : F4 0,84 (131/129 kW), Agera 1,26 (858/865), Oreca 1,60 = borne (422/450, 94 % ; gardée, la limite est le noyau), 963 1,00 (505/500).
- Pointe, dernier rapport atteint : F4 228 (240 publiés), Agera 439 (447), Oreca 306 (320), 963 317 (330). Ralenti au frein tenu pour les quatre.
- Nouvelle ligne rouge du contrôle catalogue : 963, couple 727 N.m à 6500 pour 640, valeur de référence estimée et non sourcée.
