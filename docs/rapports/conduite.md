# Rapport conduite, 3e tour
**Verdict.** `vehicle.js` est figé (= `veh_r3_d.js`). `vehicle.test.js` : 32 sur 32. `drive.test.js` : tout vert sauf 8o, rouge sur 5 lignes. 4 étaient déjà rouges en début de tour et attendent ta décision ; 1 est nouvelle (V8 manuelle 2→3).
Mesures sur le vrai moteur ; scripts dans `C:\Users\jhf\AppData\Local\Temp\claude\s\636837113307\scratchpad\conduite\`. « Avant » = `veh_r3_start.js` (début du tour), chargé par `VEH=` ou `VEHP=` (`preveh.js`). Rapport du 2e tour : `rapport_tour2.md` dans ce dossier.

## Décisions appliquées
- **C63 507 et C63 S en `dct`** (MCT), avec `gearbox.type` en `estimated`. 0-100 frein tenu : 507 3,89 → 3,83 s ; C63 S 5,37 → 5,13 s. 8f vert. Les tests unitaires prennent la Hellcat comme automatique.
- **Launch control automatique** (`node clock.js <id> lc`) : plus bas régime dans les 0,5 s après le lâcher, Hellcat 87 %, Stinger 87 %, ZL1 97 % ; glissement maxi 0,55, 0,11, 1,11.
  - Banc unitaire : Hellcat lancée à 3000 et à 1400 tr/min (sous son calage de 1754 : la coupure est vérifiée), plus bas 70 % et 84 %, pour un seuil de 65 % (faux moteur).
- **Lever en plein départ.** `lcH` est parti avec le départ embrayage des automatiques, mais le défaut existait aussi en embrayage : 458, glissement 1,45 après le lever ; C63 507, 1,86. L'embrayage se refermait sur un moteur à 3900 tr/min.
  - Correction (§16) : pied levé, embrayage qui patine (moteur > 1,03 × boîte), l'embrayage ne pousse plus. Après : 0,073 et 0,074 ; nouveau test, rouge sans la correction.
- **Divers** : `spec.inertia_kgm2` lu s'il existe (`Je`, rien de codé). Coût : limite 250 ns, 87 ns mesuré. Camry `limiter_kmh: 210` : déjà fait.

## Quickshifter en mode `manual` (nouveau test unitaire, R1 plein gaz)
- Montée 2→3 : 0,148 s (0,351 sans), embrayage 1,00, plus bas 0,62 g (−0,11 sans). `'updown'` 3→2 sous gaz : 0,137 s, plus bas −0,14 g (−0,33 sans). `J_e` 0,035 : 0,071 et 0,048 s.

## Montées manuelles sans quickshifter (`node mshift.js <id>`)
- **Cause** : le lever, pas la fermeture. Le nouveau rapport est engagé pendant les 0,05 s où l'embrayage reste fermé, avec un moteur 30 % trop rapide.
- **Correction** : pendant le lever, au plus le couple de l'accélération d'avant le passage ; à la fermeture, au plus ce couple plus 0,1 g.
- **À-coups (g), avant → après** : V8 manuelle 0,15 → ≤ 0 ; S2000 0,25 → 0,03 ; M3 0,13 → ≤ 0 ; R1 0,45 → 0,11.
- **Durées** inchangées, sauf R1 1→2 : 0,352 → 0,395 s. Borne unitaire du trou de poussée : 0,18 → 0,17 s (S2000 à 0,179).
- **8o, V8 manuelle 2→3 : 5,0 dB, vert avant ce tour.** C'est le rallumage après la coupure de décélération, et il est chaotique (`SEED=0..7 node e8o.js man`, 16 passages) :
  - au-dessus de 4 dB : 2 passages avant (5,0 et 6,3), 3 après (5,0, 8,1 et 4,1) ;
  - au rallumage, les commandes sont quasi identiques entre l'avant et l'après.
- **L'arbitrage à trancher** : filet de gaz pendant tout le passage et embrayage qui patine dès 0,15 s (variante `vM8.js`). Bouffées ≤ 2,4 dB, mais trou de poussée de 0,11 s : 8d rouge et 3 tests unitaires rouges.

## 8o, bloc « départ frein tenu » (identique avant ce tour)
- **test-v8** chute de 30 % ; **test-v8-auto-lc** de 34 %, à 9,0 dB. Conflit envoyé en message : convertisseur au calage plus antipatinage, soit la roue patine, soit le régime tombe.
- **Correction à ce message : test-v8-lc (double embrayage), 9,3 dB, n'est pas ce cas** (`DUMP=5 node bh.js v8lc`).
  - Ligne isolée à 1,66 s, en prise, gaz stable 0,23, glissement 0,09. Même valeur en début de tour, 14,1 dB à l'origine ; 4,5 dB sans launch control.

## Convertisseur : loi proposée, pas dans l'arbre
- **Loi** : `cvK = couple maxi / (3,5 × ralenti)²`, soit 8,2 % du couple maxi au ralenti en prise (`node conv2.js`). ZL1 : 119,9 → 71,9 N·m. Giulia : 150,4 → 49,0 N·m.
- **Tenue des 42 voitures** : toutes ≥ 0,8 ralenti, sauf la C6 Z06. La Giulia passe de 736 à 879 tr/min.
- **La C6 Z06 est une manuelle** : embrayage à 0, 407 à 992 tr/min frein serré ou non, pareil avec le fichier d'origine. C'est son ralenti, pas un convertisseur.
- **Pourquoi pas dans l'arbre** : le départ du test-v8 automatique, graines 0 à 3, hache à 14,8 / 6,1 / 7,1 / 11,8 dB, contre 7,0 / 5,2 / 6,0 / 6,6 avec la loi actuelle. Les pics tombent à gaz stable et faible. Le champ `cvK` existe : la loi tient en une ligne.

## Suite complète
- 121 passent, 8 échouent (lancée avant le 32e test unitaire) ; pareil avec le `vehicle.js` d'origine : 2, 3d, 3e, 4d, 4e, catalogue moteurs, tenue au frein (Giulia 736, Z06 514). Reste 8o. Worklet : OK.
- **Tes chiffres** : seule la C63 507 change (3,89 → 3,83 s).
