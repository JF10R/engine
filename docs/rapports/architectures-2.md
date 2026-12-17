# Architectures 2 : voitures de course et hypercars (R1, 2026-12-16)

**Bloqué : aucun outil d'exécution dans cette session (pas de Bash/PowerShell).** Je n'ai lancé ni `node --test`, ni moteur d'essai, ni mesure de coût W16. À faire par le lead.

Clés ajoutées à `data/layouts.js` (ajouts seulement, 23 clés existantes intactes). Vérification statique : `fire` dans [0,720), `bank` 0/1, longueurs = `cylinders`, `order` = tri de `fire` (calculé à la main, W16 vérifié cylindre par cylindre), `src/core/config.js` `buildConfig` ne montre ni borne de cylindres ni limite de bancs dans les lignes lues (pas lu entièrement).

| clé | statut | source ouverte | non couvert |
|---|---|---|---|
| w16 | ordre confirmé | motor-car.net/vw-engines/item/13795-volkswagen-group-w16-engine : 1-14-9-4-7-12-15-6-13-8-3-16-11-2-5-10, deux VR8 à 90° | 45° régulier (la page ne l'écrit pas ; D : 16 allumages sur 720), répartition en bancs (choix 1-8 / 9-16, numérotation Bugatti introuvable). Une autre page (carscounsel, générique) donne un ordre différent : écartée. whichcar : 403 |
| v6-120 | intervalles confirmés | carexpert.com.au (Ferrari 296) : bancs à 120°, manetons à 120°, tir régulier | ordre et numérotation non publiés (Ferrari, McLaren Artura : carthrottle, 120° régulier). Table déduite (D), identique à `v6-60` sauf `bankAngle` |
| v4-90-70 | intervalles confirmés | en.wikipedia.org/wiki/Big-bang_firing_order : maneton 70°, 90-200-90-340 | quels cylindres : un extrait de recherche Ducati dit que les deux cylindres d'un côté tirent rapprochés (0/90 puis 290/380) ; page Ducati : 403. Numérotation et ordre réels non trouvés |
| v16-90 | non fait | | budget, aucune source cherchée |

## Question CP3 (Yamaha MT-09)
Oui, couvert par `i3`. Big-bang_firing_order (ouvert) : "Four-stroke even-firing I3, crank 120°, 240-240-240, Yamaha MT-09, Triumph Street Triple". `i3` : fire [0,240,480]. Le "T-plane" 90°/180° (180-270-270) est le Triumph Tiger 900, pas le CP3 ; "flat-plane" I3 (180-180-360) est la Laverda Jota. À ne pas confondre : une clé `i3-tplane` serait nécessaire pour le Tiger 900, pas pour le MT-09. Limite : Yamaha n'a pas été ouvert, seulement Wikipedia.

## Retour au lead
- Lancer : `node --test test/acceptance/data.test.js`, puis par clé `B.specById` d'un moteur de cylindrée unitaire proche, `layoutKey`, `cylinders`, `displacement_cc`, `firingOrder` remplacés, `B.open(spec,{})`, `run(4)`, `run(1.5).trace` (`rpm`, `running`).
- W16 : coût = `us` de `gates.test.js` contrôle 5 (µs/échantillon ; % temps réel = us x 48000 / 1e4 ; la limite du test est 8 µs, soit 38 %).
- Observé, non corrigé : `data.test.js` limite `layout` à I, V, F, VR : le W16 est donc noté 'V'.
