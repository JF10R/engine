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
