# Rapport conduite — départ frein tenu, puis moteurs suralimentés (tour 4)

Verdict : les deux chantiers sont livrés dans `vehicle.js`, et toutes les bornes sont tenues. Unités 32/32 ; drive 20/21. Dans 8o, seules restent les 2 lignes que tu as garées (DCT + LC 9,3 dB, rallumage manuel 5,0 dB). Prix : l'accélération des voitures suralimentées baisse un peu (voir plus bas).

## Ce qui est fait (`vehicle.js`)
- Lâcher du frein, automatique, pédale ≥ 0,5, antipatinage ou launch control : plancher de régime qui part du régime au lâcher. Il suit le moteur s'il monte (0,97·régime) et descend de 10 % par 0,15 s, pendant 0,6 s. Sous ce plancher, le glissement est ignoré et le papillon s'ouvre. L'antipatinage ne retire jamais plus de 65 % de la pédale ; l'avance prend le reste.
- Moteur suralimenté (`induction` non vide dans la fiche) : l'intégrale du papillon se rouvre deux fois moins vite (9/s au plus au lieu de 18/s). La fermeture et l'avance ne changent pas. Cause des aller-retours : le papillon rouvrait avant que la pression suive, puis se refermait sur le patinage qui en résultait (période ≈ 0,4 s, papillon 0,66 → 0,23 → 0,45 → 0,25).
- Écarté : ralentir aussi la fermeture. Le Hellcat patine alors jusqu'à 0,65 à 0,74 s, au-delà des 0,6 s.
- Test unitaire du launch control, automatique : glissement < 0,25 à partir de 0,6 s après le lâcher (ta règle).
- §16 : un alinéa sur le lâcher, une phrase sur les moteurs suralimentés dans l'antipatinage.

## Mesures (`diag/brakestart.js`, antipatinage actif ; avant le tour → maintenant)
| Cas | Aller-retours | Chute en 0,15 s | Écart de niveau |
|---|---|---|---|
| test-v8 auto, frein tenu | 4 → 2 | 30 → 3 % | 5,6 → 5,8 dB |
| test-v8 auto + LC, frein tenu | 4 → 2 | 34 → 1 % | 9,0 → 5,8 dB |
| Hellcat + LC, induction, frein tenu | 8 → 4 | 60 → 13 % | 11,3 → 5,4 dB |
| Hellcat + LC, induction, arrêté | 5 → 3 | 13 → 14 % | 5,5 → 6,4 dB |
| Stinger + LC, induction, frein tenu | 6 → 2 | 9 → 11 % | 4,0 → 2,4 dB |
| Stinger + LC, induction, arrêté | 3 → 3 | 11 → 11 % | 2,7 → 2,0 dB |
- Sans induction (arbre vivant) : Hellcat 2 et 3 aller-retours, Stinger 2 et 3, chutes ≤ 14 %.
- Patinage (glissement > 0,25) jusqu'à : test-v8 0,51 s, Hellcat 0,54 s, Stinger 0,28 s.
- Prix, avec induction :
  - Hellcat 0-100 km/h : 3,86 → 3,97 s départ arrêté, 3,67 → 3,72 s frein tenu.
  - Stinger, vitesse à 2 s : 48,0 → 43,5 km/h départ arrêté, 54,8 → 52,8 km/h frein tenu.
  - Accélération médiane du Stinger au départ arrêté : 0,78 → 0,64 g.
  - Avec un facteur 0,35 au lieu de 0,5 : mêmes aller-retours, accélération encore plus basse.
- `step()` : 93 ns avant, 140 ns après la suite drive (sous 250). Ce tour n'ajoute qu'une multiplication ; l'écart vient probablement de la charge de la machine, non vérifié. Worklet OK.
- Copie avec induction : `scratchpad/conduite/tree-on` (`const.js` modifié dans la copie seulement). Fichier figé : `scratchpad/conduite/veh_r5.js`.

## Rouge, avec chiffres
- 8o test-v8-lc, 9,3 dB, et test-v8-manual 2→3, 5,0 dB : garés par toi. Sorties du véhicule stables sur les lignes 148-163 (`ignCut` 0, `retard_deg` 0, `pedalScale` 0,346 → 0,409 en pente douce).

## Non commencé
- Le reste de la liste du tour 2 (parqué) ; pas de git.
