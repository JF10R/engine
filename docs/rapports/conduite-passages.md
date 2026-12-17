# Rapport conduite — son des passages sur l'échappement corrigé

Verdict : rouge. `vehicle.js` n'est pas livré : l'arbre de travail est inchangé. Toutes les variantes sont dans `scratchpad/conduite/` (`vSA`, `vSB`, `vSC`, `vR2a`, `vR2b`, `vK*`, `vZ`, `vH*`, `vG3`), mesurées par `evS.sh` sur `scratchpad/conduite/banc` (copie du banc).

Constat principal : à durée de passage égale, sans aucun retard d'allumage, la bouffée reste à environ 5,6 dB.
- Cas : test-v8 auto 3→4 en 245 ms (comme aujourd'hui), avance 0, embrayage plafonné à 1,5 × le couple d'avant (`vK1.5`).
- La température des gaz reste plate (1245 K). Pourtant la source échappement monte de 4 à 8 dB re 1 Pa pendant que le régime tombe de 7000 à 5250 tr/min, puis redescend à 5 dB à régime stable.
- Le retard ajoute environ 2 dB (7,7 avec retard, 5,7 sans).
- Le reste vient de la réponse de l'échappement à une chute de régime rapide en pleine charge. Ce n'est pas un levier de `vehicle.js`.

Mesures sur le banc. Bouffée en dB, limite 4 ; durée du passage en ms :
| Variante | v8 1→2 | 2→3 | 3→4 | dct 1→2 | 2→3 | 3→4 | Durées v8 / GT-R |
|---|---|---|---|---|---|---|---|
| aujourd'hui | 7,7 | 6,8 | 7,7 | 4,2 | 10,0 | 8,4 | 363, 245 / 96, 85, 85 |
| avance 0 (`vZ`) | 4,4 | vert | vert | 5,3 (glissement 0,34) | 4,3 | 6,6 | 501, 320 / 160, 181, 171 |
| embrayage d'abord, avance pour le reste (`vH1.3`) | 7,6 | vert | 5,7 | 4,8 | 8,0 | 9,2 | 363, 245 / 128, 107, 85 |
| papillon 0,65 pendant le passage (`vSB`) | 8,1 | vert | 6,7 | 4,8 (glissement 0,18) | 7,6 | 8,6 | 395, 256 / 117, 107, 85 |
- Le 1→2 est limité par l'adhérence : le couple d'embrayage en plus fait patiner au lieu de ralentir le moteur, donc il faut l'avance.
- Manuelle 2→3 : `GAS_T` 0,12 → 0,3 s (gaz rendus plus lentement) donne 7,0 → 5,3 dB. Coût sur le temps de passage et le 0-100 non mesuré.
- Non fait : 8d, 8k, 8l, 8m, 8n et l'arbre HEAD propre, puisque rien n'est livré.

Proposition :
- Côté noyau : pourquoi la source échappement monte de 4 dB quand le régime chute vite, à charge et température égales.
- Puis, de mon côté, `vH` (embrayage d'abord) pour retirer les 2 dB du retard sans allonger les automatiques.

## La bosse de 5500 tr/min (diagnostic, 30 min ; rien de changé dans `src/`)
test-v8, pleine charge stabilisée, micro arrière. Outils `sr.js`, `sr2.js`, `orders.js` et copies `banc`, `banc2` (longueurs réglables), `head` (export de HEAD) dans `scratchpad/conduite/`.
1. **Carte fine 5200 à 6200 tr/min, pas de 50.**
   - Banc : source échappement 3,4 / 11,4 (à 5650) / 5,0 dB re 1 Pa ; largeur à −3 dB : 5370 à 5790 ; sortie +4,3 dB par rapport à 6200.
   - HEAD : −11,7 / −7,4 (à 5450) / −8,9 dB re 1 Pa ; sortie au plus +2,0 dB à 5400, portée par l'admission (14,9 à 15,3 dB sur 5400-5700 contre 11,1 à 6100, sur les deux noyaux).
   - Couple, remplissage et température des gaz restent lisses : la bosse est acoustique.
2. **Elle est portée par l'ordre 8**, 747 Hz au sommet.
   - Banc : 30 dB à 5100, 52 à 5600, 17 à 7000 ; le niveau total suit cet ordre.
   - Échappement droit : sommet à 707 Hz, 54 à 64 dB. HEAD : sommet à 720 Hz, 31 à 37 dB.
   - Primaires ×0,85 : creux de 24 dB à 5800. Primaires ×1,15 : sommet à 5400. Le sommet ne suit pas f × L : c'est une interférence entre les 4 primaires d'un banc.
   - Sans effet : collecteur ×1,5, conduits d'admission ×1,3, boîte d'admission ×1,5.
   - Chambres du silencieux et résonateur (±20-25 %) : la profondeur des creux change, le sommet reste à 5600.
3. **Lecture.** Le réglage des primaires est un effet réel ; c'est l'ampleur qui est fausse : 35 dB de variation de l'ordre 8 entre 4600 et 7000 tr/min, contre 6 à HEAD. Pertes trop faibles dans le modèle :
   - paroi : perte constante en fréquence (`pipeLossPerM` 0,02 Np/m), contre environ 0,05 Np/m à 747 Hz pour une primaire de 45 mm à 1240 K selon Kirchhoff (viscothermique), croissante en √f ;
   - jonctions sans perte (`netJunctions`), alors qu'un collecteur 4 en 1 réel perd.
4. **Essai.** `pipeLossPerM` 0,05 puis 0,1 : l'ordre 8 reste à 52-53 dB, une perte constante ne suffit pas, et 8o n'a pas été relancé. Pas essayées faute de temps : une perte en √f, ou une perte à la jonction. Les deux touchent `net.js`, donc le noyau.

## Amortissement dans les chambres (essai, 30 min ; rien de changé dans `src/`)
test-v8 pleine charge stabilisée, micro arrière, source échappement seule ; copies `scratchpad/conduite/banc4` (balayage) et `banc5` (constantes figées).
1. **Ordre 8**, 4600 5000 5200 5400 5600 5800 6000 6400 7000 tr/min :
   - banc : 37 30 38 50 52 47 45 36 23 (écart 29 dB, 22 sans 7000) ; silencieux + résonateur à fc 1200 Hz : 38 32 37 41 42 39 35 31 14 (28, 11 sans 7000) ;
   - fc 800 : 27 (11). fc 500 : 28 (14). Silencieux seul à 800 : 24 (16). Résonateur seul à 800 : 31 (15).
   - Objectif de 10 dB manqué. Le creux de 7000 (933 Hz) reste 7 dB sous 5000 à tous les réglages : il vient d'amont (les primaires le déplacent), les chambres ne le comblent pas.
2. **Carte stabilisée**, plus grand écart à 7000 sur 5000-7000 : banc 6,2 dB (5500) ; fc 1200 : 2,2 ; fc 800 : 2,6. Objectif tenu.
3. **Coût de fc 1200**, dB à 3000 / 5000 / 7000 tr/min :
   - test-v8 : source −1,7 / −3,6 / +1,8 ; ordre 4 −0,7 / −2,6 / +3,7 ; ordre 8 +2,1 / +1,6 / −8,5 (c'est l'ordre visé) ;
   - test-i4 : ordres 2 et 4 entre −1,9 et +1,3. Camry : ordre 2 −1,1 / −2,2 / +1,6 ; ordre 4 −1,0 / +2,1 / −3,7.
   - fc 800 coûte trop : ordre 4 à 7000, −7,2 (i4) et −8,7 (Camry).
4. **8o sur `banc5`**, `vehicle.js` du jour :
   - passent : test-v8 auto (avant 7,7 / 6,8 / 7,7), double embrayage (avant 4,2 / 10,0 / 8,4), manuel 2→3, départ i4 ;
   - échouent : manuel 1→2 4,2, i4 2→3 4,1 ; nouveau : départs v8-dct et v8-manual 11,4, v8-lc 11,2. Cause : une ligne à +11 dB à 0,853 s, dans la source échappement, papillon lisse, sans pops. Non identifiée ; absente sans amortissement.
   - `vH1.3` : même liste. `vG3` : même liste sans le manuel 1→2.
5. **Changé, copies seulement** (`net.js` intact) : `engine.js` l. 180, le résonateur prend `gain: K.resGain, fc: K.resFc` ; `const.js` l. 38, `mufFc` 3500 → 1200, plus `resGain: 1, resFc: 1200` ; un interrupteur `EXONLY` dans `sim.js` pour la mesure.
   - Par passage à 750 Hz : chambre du silencieux −2,5 dB (avant −1,3), résonateur −1,4 (avant 0).
   - Visé pour un vrai silencieux : 15 à 30 dB de perte de transmission vers 500-1000 Hz, de mémoire (Munjal, *Acoustics of Ducts and Mufflers*), non vérifié. Le modèle reste en dessous, borné par le coût sur les ordres bas.
