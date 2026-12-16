# Rapport : page (frein, chronos, launch control)

## Changements
- `index.html` : nouveau bloc `#drive-console` (visible en Conduite seulement), placé juste sous les cadrans : `#speed-val`, `#gear-val`, `#gear-count`, lampes `#drive-flags` (`#flag-shift`, `#flag-tcs`, nouveau `#flag-launch`, `#flag-vlim`), ligne d'état `#run-state`. Le bloc pédale porte `id="pedal"` et contient `#gas`, `#brake` (masqué hors Conduite), `#pedal-hold`. La section Banc porte `id="bench"`.
- `#drive-panel` garde : Boîte, Monter/Rétrograder, Antipatinage, nouvelle case `#launch` (`#launch-row`, `#launch-label`), `#run-reset`, consigne `#start-note`, tableau.
- Tableau : 0–60 mi/h `#tm-t60`, 0–100 `#tm-t100`/`#rt-t100`, 0–200 `#tm-t200`, 100–200 `#tm-t100200` (t200 − t100, seulement si les deux existent), 1/8, 1/4, 1/2 et 1 mille `#tm-m18`/`#tm-m14`/`#tm-m12`/`#tm-m1` (« 12,90 s · 179 km/h »), `#tm-vmax`/`#rt-vmax`. Ligne 400 m retirée.
- `src/ui/app.js` : `syncBenchVisibility` déplace `#pedal` dans la console en Conduite et le remet ailleurs ; à l'entrée en Conduite (seulement à ce moment, pas à chaque rebuild), la colonne remonte en haut (`#h-bench` scrollIntoView), car le sélecteur Charge est bas dans la colonne ; `syncLaunch`/`resetLaunch` (case et lampe visibles si `spec.vehicle.launchControl`, décochée et `launch: false` à chaque changement de moteur ; la case envoie `launch` comme `tcs`) ; `runState` : « prêt », « en cours : 13,2 s », « en attente » + « (dernier) départ lancé à N km/h » si `rolling_kmh > 1` ; `armed` absent : « Chrono : — ». Champs absents = tiret.
- `src/ui/style.css` : `.console`, pédale à 3 colonnes (9em | 9em | reste), sous 560 px gaz et frein côte à côte et curseur dessous ; en Conduite `.gauge` passe à `clamp(180px, 34vh, 300px)` de haut (`dial()` dessine dans min(l, h)) ; `.flags` peut passer à la ligne.
- `src/ui/test-vehicles.js` : `launchControl: { rpm: 4000 }` sur la Stinger de test.

## Vérifié
- `node --check` sur les 3 JS : EXIT=0. `node src/ui/dom-selftest.js` : EXIT=0, « assertions: all passed ».
- Le test intercepte `createEngineHost`, injecte une télémétrie au contrat, puis l'objet `run` du stub, puis aucun `run` : lignes, 100–200, états du chrono, lampe, case montrée/cachée (V8 sans véhicule, Stinger), `launch` envoyé, pédale déplacée et remise, défilement seulement aux 2 entrées en Conduite. Il sort en 1 si une assertion échoue ; une copie cassée exprès donne EXIT=1 (2 FAIL).
- Aucun id en double dans `index.html` ; `data/breath.js` et la recherche « c63 » sont conservés.

## Non vérifié : rendu (calcul seulement, pas de navigateur)
À 1568 × 744 : barre du haut ≈ 62 px sur une ligne, donc colonne ≈ 682 px, supposée défilée en haut. Bas de chaque élément dans la colonne : titre 47 ; cadrans 47 + 253 + 18 = 318 ; puis 10 de marge et vitesse/rapport ≈ 106 → 434 ; 10 + gaz | frein | curseur 64 → 508 ; 10 + lampes 30 → 548 ; 10 + ligne chrono ≈ 18 → 576. Bas des pédales ≈ 508 + 62 = 570 px depuis le haut de l'écran (174 px de marge) ; bas de la console ≈ 638 px (106 px de marge). Barre sur deux lignes (+45 px) : ça tient encore.

## Hook
Aucun blocage. Message reçu sur `app.js` : « [impeccable@1] Suppressing further design hints on src/ui/app.js. More than 6 edits in this session reached. Run /impeccable audit to revisit. »

## Hors de mes fichiers (pas corrigé)
- `src/core/vehicle.js:308` écrit encore `t400m_s` et ni `armed`, ni `launchActive`, ni les distances (travail en cours chez l'autre agent ?). En attendant, la page affiche des tirets.
- `src/audio/stub-core.js` : même ancien objet `run`.
- `data/vehicles.js` : aucune auto n'a `launchControl`, donc la case n'apparaît sur aucun modèle réel.
- Changement non demandé dans mon fichier : 10 lignes existantes de `app.js` (40, 303, 347, 352, 353, 388, 436, 451, 453, 640) avaient `’` ou l'espace fine en caractère brut ; mon script de normalisation les a réécrits en `\u2019`/`\u202f`. Le texte affiché ne change pas.
