# Rapport conduite — pneus slicks et appui aérodynamique

Verdict : fait, en 12 min environ. Unitaires 61/61 (`test/core/*`), data 5/5. Drive : mêmes lignes rouges avec et sans ce lot (A/B ci-dessous). `step()` 93 ns.

- `grip: 'slick'` → μ = 1,7. C'est une **estimation** (slick de course sec et chaud) : aucune source mesurée retenue. `track` reste à 1,45.
- `downforce_m2` (Cz·S, 0 à 8, absent = 0) et `aeroFront` (0 à 1, absent = `weightFront`), validés par `num` avec message en français. `F_d = ½·ρ·Cz·S·v²` s'ajoute aux charges d'essieu dans les trois limites de traction (avec report de charge et limite de cabrage) et aux freins : `μ·(m·g + F_d)`. Pas de traînée en plus. Formules : PHYSIQUE §16 ; champs : CONTRAT §3.4.
- Coût : le calcul ne tourne que si `downforce_m2 > 0`, aucun changement de calcul sinon.

Contrôle de fin :
- Sans les nouveaux champs, avant → après : test-v8 0-100 4,1280 s et vitesse maxi 282,9404 km/h ; Stinger 5,0027 s et 271,8044 km/h. Identiques au dernier chiffre (`scratchpad/conduite/perf.js`).
- Test unitaire. 458 à couple ×10, limitée par la traction en 7e, Cz·S 3 :
  - accélération +0,601 g à 250 km/h, formule 0,606 g ;
  - freinage +0,736 g à 246 km/h, formule 0,748 g ;
  - à l'arrêt : même état frein tenu, même accélération sur les 10 premières ms ;
  - 458 d'origine après 1 s : slick 35,8 km/h, track 30,3 km/h.
- Drive : 8o et 8p rouges. 8o a 8 lignes, pas 2 : les 8 sont identiques avec le `vehicle.js` d'avant ce lot, sur une copie de l'arbre actuel (`scratchpad/conduite/tree-ab`). Elles viennent donc des modifications non commitées d'autres agents (`config.js`, `const.js`, `engines.js`), pas de ce lot.
- Hors lot, non touché : données, noyau, interface. Pas de git.
