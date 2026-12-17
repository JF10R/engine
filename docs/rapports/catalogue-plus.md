# Catalogue plus (2026-12-16)

11 fiches ajoutées (moteur + véhicule), en fin de `data/engines.js` et `data/vehicles.js`. Cible de 15 non atteinte : voir les cars écartées. `breath`, `inertia_kgm2`, `exhaust.factory` non posés.

## Ids et champs en `estimated` (moteur ; véhicule)
- honda-civic-si-fc1-l15b7 : valvesPerCyl, idle, boost_kPa, firingOrder, exhaust ; cgHeight, cd, surface, 0-100, vitesse max.
- subaru-wrx-fa24f : idle, redline, firingOrder, exhaust ; weightFront, cgHeight, cd, surface, rated entier.
- ford-f150-35-ecoboost-gen2 : valvesPerCyl, vvt, idle, redline, boost, firingOrder, exhaust ; masse, weightFront, cgHeight, pont, pneu, cd, surface, rated.
- jeep-wrangler-jl-36-pentastar : vvt, idle, firingOrder, exhaust ; weightFront, cgHeight, cd, surface, rated.
- kawasaki-ninja-zx-10r-2021 : valvesPerCyl, vvt, injection, idle, redline, firingOrder, exhaust ; cd, surface, 0-100, vitesse max, launchControl, quickshift.
- bmw-s-1000-rr-2019 : valvesPerCyl, vvt, injection, idle, firingOrder, exhaust ; cd, surface, rated. Pas de quickshift ni launch (options Race Pack non confirmées).
- suzuki-hayabusa-gen3 : valvesPerCyl, vvt, injection, idle, redline, firingOrder, exhaust ; gearbox entière (une seule source faible), 0-100, launchControl, quickshift.
- chevrolet-corvette-c8-stingray-lt2 : vvt, idle, exhaust, firingOrder ; cgHeight, grip, cd, surface, 0-100, launchControl.
- dodge-challenger-scat-pack-392 : vvt, idle, exhaust, firingOrder ; weightFront, cgHeight, grip, surface, 0-100, vitesse max (175 mph de mémoire).
- bmw-m3-e92-s65 : idle, exhaust, firingOrder, throttles ; cgHeight, grip, surface.
- mclaren-720s-m840t : compression, vvt, idle, boost, exhaust, firingOrder ; weightFront (mémoire), cgHeight, grip, cd, surface, limiter, launchControl.
Motos : final = primaire x couronne/pignon (ZX-10R 1,681x2,294 ; S 1000 RR 1,652x2,647 ; Hayabusa 1,596x2,388).

## Écartées
Aucune source ouverte pour rapports ou pont : Corolla M20A, Elantra N, Golf R Mk8, Silverado, 6.7 Power Stroke, GSX-R1000, CBR1000RR-R, Street Triple 765. MT-09 : pas de clé crossplane-triple (i3 = 120 deg). Non traitées faute de temps : M3 G80, F8/488, 812, Urus, 718 GT4, Integra DC2, Focus RS, RS6 C8, A 45 S, 992 Turbo S, NSX, Silvia S15, Supra A90 (même moteur que le B58 déjà présent).

## Contrôles
`node --test test/acceptance/data.test.js` : 5 réussis, 0 échec (53 moteurs, 53 véhicules).
Ralenti (4 s de chauffe puis 1,5 s) : civic-si 756/750 ok ; wrx 761/750 ok ; f150 655/650 ok ; wrangler 703/700 ok ; zx-10r 1300/1300 ok ; s1000rr 1291/1300 ok ; hayabusa 1202/1200 ok ; c8 708/700 ok ; scat-pack 659/650 ok ; m3-e92 867/850 ok ; 720s 896/900 ok. Aucune erreur, aucun calage.

## Conflits de sources tranchés
Civic stroke 89,5 (Honda) vs 89,4 ; F-150 Ford 375 ch/5000 vs auto-data 400 ch (autre marché), pris Ford ; Wrangler CR 11,3 (fiche 2023) vs 10,2 ; C8 final 5,17 (Z51) vs 4,89, masse 1654 (1530 = à sec) ; M3 2e 2,369 vs 2,396 ; 720S puissance à 7250 vs 7500 ; Hayabusa 140 kW/9700 vs 143,8/9500 ; S 1000 RR CR 13,3 vs 13,0.

## Observé, non corrigé
- Z06 C8 existant : pont 5,56 ; la source Stingray donne 5,17 / 4,89 (autre variante, à vérifier).
- layouts.js i4 'order' 1-3-4-2 contre firingOrder '1-2-4-3' de la H2 ; j'ai suivi la H2 pour les motos i4.
- Pas de top speed ni Cd source pour la plupart des 4x4 et berlines : placeholders listés ci-dessus.
