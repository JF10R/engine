# Rapport : véhicule et boîte (`src/core/vehicle.js`)

## Ce qui est fait

- `esVehicle(ES)` (script classique, sans dépendance, sans `console`, `toString` utilisable dans un AudioWorklet) ajoute `ES.buildVehicle(spec, tune)` et `ES.createVehicle(vcfg)`.
- `buildVehicle` rend un objet JSON simple : masse + 75 kg, rayon lu dans `tire`, `η`, `J_r` (roues non motrices ajoutées à la masse en `J/R²`), `μ`, `F_max` avec report de charge et plafond de cabrage, `T_cap = 1,6·couple`, `k_c = 2·T_cap`, courbe de poussée à trois points. Erreurs en français préfixées « buildVehicle : » (masse, rapports, pneu, rapport final, type de boîte, fiche moteur, régime maxi). Sans `spec.vehicle` : berline générique (CONTRAT §3.4). `tune.vehicle.limiter: false` donne `limiter_kmh: null`.
- `createVehicle` rend `{ setControls, step(dt, ω_e, T_net), telemetry(t), reconfigure(vcfg) }`. `step` rend toujours le même objet `{ T_clutch, pedalScale, pedalMin, ignCut, retard_deg }` et n'alloue rien. `telemetry` remplit les champs 1b du CONTRAT §4, dont `run{t_s, t100_s, t200_s, t400m_s, vmax_kmh}`.
- Résolution : roue motrice implicite (terme d'embrayage et pente linéaire du pneu), puis saturation du pneu et nouvelle résolution. Convertisseur explicite. Décisions de passage tous les 16 échantillons.

## Écarts au §16 de PHYSIQUE.md

| Point | Spécification | Choix retenu | Raison, chiffrée |
|---|---|---|---|
| Montée en automatique et en double embrayage | `T_cap` disponible, pontage gardé | Couple d'embrayage pendant le passage : celui qui synchronise dans le temps prévu, plafonné au couple roue d'avant le passage | Avec `T_cap` à travers le nouveau rapport, la Camry patinait (glissement 0,69). Résultat : aucun trou de poussée (auto 0 s, double embrayage ≤ 0,012 s). |
| Convertisseur pendant un passage | non précisé | Hors circuit pendant le passage | En parallèle, il ajoutait jusqu'à `T_cap` (pointes de glissement 0,47) et un freinage à −1,19 g sur la Camry (−1,02 g ensuite). |
| Fin d'un passage | durée fixe | Fin à la synchronisation (±3 %) ; au plus 0,5 s en manuelle, 2 × la durée en automatique et en double embrayage | La S2000 passait de 1re en 2e avec un régime 23 % au-dessus de la cible à 0,35 s. |
| Passage manuelle | gaz coupé, embrayage refermé en 0,15 s | Embrayage ouvert 0,20 s puis refermé en 0,15 s ; plafonné au couple d'avant en montée et à 0,2·`T_cap` en descente ; reste ouvert si la boîte tourne sous 1,1·ralenti | La S2000 calait en rétrogradant vers 5 km/h au freinage (0 tr/min à 11,48 s). |
| Descente en manuelle | « l'embrayage ramène le moteur » | Coup de gaz par `pedalMin` jusqu'au régime visé (talon-pointe) | Sans lui, le frein moteur s'ajoute au frein, déjà à `μ·m·g` (§16) : S2000 à −1,50 g pour μ 1,3 ; avec le coup de gaz, −1,28 g. |
| Pontage | « dès la 2e ou sr > 0,9 » | sr > 0,85 dès la 2e (0,9 en 1re) et boîte au-dessus de 1,2·ralenti ; ouverture sous 1,1·ralenti | Ponté dès l'engagement de la 2e, le moteur peinait à 900 tr/min. |
| Durée de descente | non précisée | automatique 0,5 s ; double embrayage 0,35 s ; embrayage ouvert avec coup de gaz `pedalMin` | Laisse au moteur le temps de monter au régime du rapport visé. |
| Régime de montée | régime moteur | Régime calculé sur la vitesse de la route quand le glissement dépasse 0,15 | Sinon la boîte montait en patinage et, sans antipatinage, le rupteur n'était jamais atteint (C63 : 7250 tr/min aujourd'hui). |
| Pas de montée qui ne tient pas la vitesse | poussée estimée à la vitesse actuelle | À pleine charge (> 0,8), évaluée à la vitesse que le rapport actuel atteint au régime maxi | Évite les montées trop tôt près de la vitesse maxi. Aucun changement de rapport en 20 s à vitesse maxi sur les cinq véhicules. |
| Reprise | gaz > 0,8 | Sur front montant ; plus court rapport sous min(0,9·redline, 0,95·N_haut) | Évite qu'elle redescende aussitôt après une montée. |
| Manuelle en mode auto, pied levé | montée à N_haut(0) | Pas de montée sous 2 % de pédale | La R1 montait en roue libre : +0,064 g au lever de pied à 100 km/h (maintenant −0,194 g). |
| Mode manuel | rapport refusé s'il dépasse `redline` | Demande refusée gardée en attente, engagée dès qu'elle est possible ; `gearReq` borné à [0, nombre de rapports] | La 2e demandée à grande vitesse s'engage après le freinage. |
| Frein et gaz en automatique | moteur tenu à N_L | Le convertisseur ne s'ouvre pas : le moteur cale le convertisseur (C63 : 1414 tr/min, N_L 3563) | Une boîte automatique n'a pas d'embrayage à ouvrir. |
| Frein à l'arrêt | « ne fait jamais reculer » | Le frein bloque aussi les roues tant que le couple transmis est plus faible que lui | Une automatique freinée reste à 0,00 km/h. |
| Moto | non précisé | Moto si la masse du catalogue est sous 500 kg (Ducati 193 à Harley 345) ; toujours propulsion | Seul critère disponible dans `spec`. |
| Géométrie absente | non précisée | `weightFront` 0,6 (traction), 0,5 (propulsion), 0,55 (intégrale) et 0,5 (moto) ; empattement 2,7 m (moto 1,4 m) ; centre de gravité à 0,55 m (moto 0,6 m) | Pour que `F_max` reste défini. |
| Bride | PI | PI avec 0,3 s d'accélération en avance de phase | Sans l'avance, la S2000 dépassait nettement 120 km/h ; maintenant pointe à 121,8 km/h (1,5 %). |

## Valeurs ⚙

Aucune valeur ⚙ du §16 n'a été modifiée : η, `J_r`, μ, `k_c = 2·T_cap`, κ 0,08, ρ, `Crr`, N_L, ω_cal 2400, N_haut, N_bas, 0,6 s entre passages, durées de montée 0,35 / 0,25 / 0,09 s.

Réglages ajoutés, qui n'existent pas dans la spécification :
- antipatinage : Kp 5, Ki 30 ;
- bride : Kp 30, Ki 20, avance de 0,3 s ;
- PI de départ : Kp = J_e/0,03, Ki = Kp/0,1 ;
- seuil moto : 500 kg ;
- durées de descente : 0,5 s (automatique), 0,35 s (double embrayage) ;
- embrayage en descente manuelle : au plus 0,2.

## Tests

Commande : `node --test "test/core/vehicle.test.js"`. Résultat : 21 tests, 21 réussis, 0 échec, en 10,7 s.

Ils tournent avec un faux moteur : courbe lisse volontairement différente de l'estimation à trois points, couple multiplié par `1−(1−papillon)²`, retard de collecteur de 40 ms, PI de ralenti, rupteur, coupure en décélération, calage sous 150 tr/min, −2 % de couple par degré de retard. Véhicules : Camry, C63, 458, S2000, R1.

| Véhicule | 0-100 km/h (modèle / quasi-statique) | Vitesse maxi (modèle / quasi-statique) | Accélération de pointe / limite du pneu |
|---|---|---|---|
| Camry | 7,53 / 7,99 s (−5,8 %) | 243,4 / 245,7 km/h (−0,9 %) | 0,489 / 0,508 g |
| C63 | 3,89 / 4,25 s (−8,6 %) | 280,5 / 280,0 km/h (bride) | 0,809 / 0,831 g |
| 458 | 3,26 / 3,61 s (**−9,9 %**) | 324,7 / 331,4 km/h (−2,0 %) | 0,957 / 0,982 g |
| S2000 | 6,08 / 6,12 s (−0,6 %) | 261,9 / 264,6 km/h (−1,0 %) | 0,660 / 0,892 g |
| R1 | 2,91 / 3,00 s (−3,0 %) | 297,6 / 300,2 km/h (−0,9 %) | 1,124 / 1,167 g (limite de cabrage) |

Autres mesures :
- **Rapport engagé :**
  - à pleine charge, le régime moteur suit la roue à 0,07 % près ;
  - en charge légère, il suit la route à 0,41 % à 1,41 % près quand le glissement est sous 0,015 ;
  - avec le filtre de la porte 8a (glissement sous 0,03, tolérance 3 %), l'écart va jusqu'à 2,58 % (R1).

  L'écart à la route est le glissement du pneu : sur l'échantillon le plus éloigné de la R1, 2,59 % pour un glissement de 0,0257. L'ancien 5,37 % de la Camry venait d'un seul échantillon, pris à l'instant où la pédale passe de 1 à 0,12, avec un glissement de 0,053. Le filtre de glissement l'écarte, ce qui remplace l'ancien saut de la première seconde.
- **Montées :**
  - corrigée de la vitesse, la chute de régime suit l'écart de rapport à 7,5 % près au pire (R1) ;
  - en brut, comme dans `drive.test.js` 8d : S2000 sous 10 % ; test-i4 2,7 % et −0,4 % ;
  - la R1 dépasse en brut : **+11,7 %** en 1re→2e (2,5 % et −0,4 % ensuite). Elle gagne 5 km/h pendant les 0,43 s de mesure et patine à 6,4 % avant le passage. Seule la S2000 est contrôlée en brut dans la suite.
- **Antipatinage (C63) :**
  - sans antipatinage : glissement jusqu'à 1,13, rupteur atteint (7250 tr/min) ;
  - avec : glissement maxi 0,44, 0,05 s au-dessus de 0,25, glissement moyen 0,123 quand il agit.
- **Durée des passages, et plus long trou de poussée :**
  - manuelle : 0,35 à 0,36 s, trou de 0,23 s ;
  - automatique : 0,25 s, sans trou ;
  - double embrayage : 0,09 à 0,10 s, trou de 0,012 s au plus.
- **Reprise et freinage (Camry, C63, 458, S2000) :** reprise en 0,01 s ; rétrogradage progressif au freinage de 120 à 15 km/h.
- **À l'arrêt :**
  - rampage en automatique : 5,2 km/h (Camry), 6,9 km/h (C63) ;
  - frein et gaz : N_L tenu exactement (S2000, 458, R1).
- **Bride :** 280,0 (C63), 120,0 (S2000) et 250,0 km/h (R1) sur les 4 dernières secondes. Sans bride, la C63 atteint 326,2 km/h (quasi-statique 328,0).
- **Freins :**
  - lever de pied à 100 km/h : −0,026 à −0,194 g ;
  - freinage à fond : −1,02 g (μ 1,0) ; −1,26 à −1,34 g (μ 1,3) ;
  - jamais de recul, aucun calage.
- **Coût de `step()` :** 73,7 ns par appel dans la suite (meilleur de 7 passes de 960 000 appels rejoués). Seul et répété : 53 à 76 ns. La version précédente, avec ses variables dans la fermeture, mesurait 135 à 181 ns et échouait parfois ; l'état est maintenant dans un objet.

Pourquoi le modèle est plus rapide que la référence quasi-statique sur le 0-100 :
- En 1re limitée par l'adhérence, `quasistatic.js:66` ajoute l'inertie du moteur à la masse : 412 kg sur test-v8, environ 460 kg sur la 458. Le modèle, lui, fournit cette inertie avec le couple en trop.
- Elle compte aussi 1,03·m, contre environ 1,01·m ici.
- Pendant un passage, elle donne à l'automatique la moitié de la poussée du nouveau rapport (`quasistatic.js:67`) et zéro au double embrayage. Le modèle garde davantage (voir plus bas).

Porte 8e, sur ses propres véhicules avec mon faux moteur : test-i4 −1,6 % (9,15 contre 9,30 s), test-v8 −8,9 % (4,02 contre 4,41 s).

Essai écarté : plafonner l'embrayage des montées en automatique et en double embrayage au couple moteur d'avant le passage, sans le facteur de rapport. test-v8 ne passait que de −8,9 % à −8,1 %, et la montée 2→3 ne se refermait plus en 0,8 s. Retour à l'état d'avant.

## Critère non tenu tel qu'écrit

- **Interruption de poussée de l'automatique.** Pendant les 0,25 s, le retard de 20° est appliqué, mais l'embrayage de passage garde le couple roue d'avant. L'énergie d'inertie du moteur remplit donc la poussée, et il n'y a pas de trou : 0,000 s sur la Camry ; sur test-v8, 0,586 g en moyenne pendant les passages contre 0,610 g en 2e. Le §16 dit « durée sans poussée » ; la référence quasi-statique prend 50 % de la poussée du nouveau rapport. Pour tenir ce critère, il faudrait un retard plus fort ou un embrayage de passage plus faible. L'essai ci-dessus montre que ce dernier empêche la synchronisation.
- Double embrayage : trou de 0,012 s au plus, conforme à « pas de trou de plus de 0,09 s ». Manuelle : trou de 0,23 s pour une durée de 0,35 s.

## Non vérifié

- **Intégration au vrai noyau :** `node --test "test/acceptance/drive.test.js"` donne 16 tests sautés, avec le motif « kernel has no drive mode yet (cfg.vehicle missing) ». Aucune porte 8a à 8h n'a tourné sur le noyau.
- **Porte 8d en dehors de test-i4 :** avec mon faux moteur, test-i4 passe ses conditions (écarts de 2,7 % et −0,4 % ; poussée moyenne pendant le passage 0,082 g contre 0,270 g en 2e). Le même critère brut donnerait **12,3 %** sur l'automatique test-v8 (la poussée continue pendant 0,25 s) et 11,7 % sur la R1. La porte actuelle n'utilise que test-i4.
- **Marge sur la 458 :** son 0-100 est à −9,9 % pour une tolérance de 10 %. Une autre courbe moteur, celle du noyau, peut la faire sortir.
- Le coût a été mesuré sur cette machine sous Node 24, pas dans un AudioWorklet.
