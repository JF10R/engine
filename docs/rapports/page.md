# Rapport page + hôte audio

## Fichiers
- `index.html` : page unique, bloc `<!-- KERNEL -->` commenté pour les scripts du noyau.
- `src/ui/style.css` : jetons en tête (`:root`), thème sombre unique, 3 colonnes puis pile sous 1080 px.
- `src/ui/app.js` : sélecteur, fiche, banc (commandes, lectures), réglages `tune`, boucle d'affichage.
- `src/ui/gauges.js` : cadrans (compte-tours, admission) et spectre en canvas.
- `src/ui/sample-engines.js` : 3 moteurs de secours si `ENGINE_CATALOG` est absent ou vide.
- `src/audio/host.js` : hôte audio. `src/audio/stub-core.js` : noyau factice (même API).
- `src/audio/host-selftest.js`, `src/ui/dom-selftest.js` : tests Node (supprimables).

## Surface de l'hôte
`createEngineHost({onTelemetry, onPath, onError})` rend `start()` (promesse, à appeler dans un clic),
`setConfig(cfg)`, `setControls(partiel)`, `setVolume(0..1)`, `close()`, `getAnalyser()`, `getSampleRate()`, `getPath()`, `isStarted()`.
Chemins : AudioWorklet (Blob), AudioWorklet (data:), fil principal (tampons de 1024 échantillons, 0,2 s d'avance). Le chemin actif est affiché en haut.

## Pour brancher le vrai noyau
Dans `index.html`, entre `<!-- KERNEL -->` et `<!-- /KERNEL -->` : supprimer la ligne `src/audio/stub-core.js` et charger les fichiers `src/core/*.js`, `src/core/index.js` en dernier.
Rien d'autre à changer. Le noyau doit définir `ES_PARTS` et `esLoad` en globales ; l'hôte lit `ES_PARTS.map(f => f.name)` pour redéclarer `ES_PARTS` dans le worklet.

## Vérifié (Node seulement)
- `node --check` sur tous les fichiers JS.
- `stub-core.js` : buildConfig / calibrate / createSim, 9 s de rendu, aucun échantillon hors [-1, 1], erreur claire sur alésage invalide.
- `host-selftest.js` : texte du worklet généré, refus Blob simulé puis chemin data:, exécuté dans une portée de worklet factice : enregistre le processeur, rend 3 s, ~29 messages de télémétrie par seconde, config et contrôles reçus.
- `dom-selftest.js` : app.js contre un faux DOM : choix de moteur, reconstruction de cfg, message d'erreur affiché près du contrôle puis effacé, bascule de variante, réinitialisation, clic Démarrer (échoue proprement sans Web Audio).

## Non testé
Tout ce qui touche un navigateur : rendu, polices, canvas, gabarit mobile, focus visible, datalist, AudioContext réel, chemins Blob/data: sous file:// et dans le cadre claude.ai, latence du repli, touche Espace/B, tactile sur Gaz.

## Lacunes connues
- Le repli fil principal a ~0,2 s de latence de commande et se dégrade si l'onglet est en arrière-plan (minuteries ralenties).
- Espace est capté partout sauf champs texte/select ; Entrée active les boutons.
- Pas de remise à zéro de la variante d'échappement par « Revenir à l'origine » (choix d'écoute, pas un réglage).
- Induction composée (plusieurs entrées dans le catalogue) : écrasée par une seule entrée dès qu'on touche un contrôle de suralimentation.
- Si le vrai `buildConfig` rejette une valeur, son message est affiché tel quel (non traduit).

## Mode conduite (étape 1b)
Changé :
- `index.html` : balise `data/vehicles.js`, section Véhicule sous la fiche moteur, panneau Conduite sous la pédale (vitesse, rapport, voyants Passage / Antipatinage / Bridé, frein, Auto/Manuel, Rétrograder / Monter, case Antipatinage, Départ arrêté, tableau des chronos mesurés et constructeur).
- `app.js` : `spec.vehicle = VEHICLE_CATALOG[spec.id]` avant `calibrate` et `buildConfig` ; sans véhicule, la fiche dit « Véhicule type ». « Conduite » dans le sélecteur de charge, grisé avec un motif si `cfg.vehicle` manque (retour au point mort si elle disparaît). Groupe de réglages « Véhicule » (masse, rapport final, boîte, adhérence, transmission, retrait de la bride) écrit `tune.vehicle` ; « Revenir à l'origine » le remet à zéro. « non vérifié » sur les valeurs constructeur selon `vehicle.estimated` (chemins pointés).
- Touches, jamais dans un champ texte ni une liste : Espace gaz, F frein, M monter, D rétrograder (manuel seulement), R départ arrêté, B A/B échappement ; affichées dans les boutons.
- `stub-core.js` : `cfg.vehicle` toujours présent, mode `drive` en masse ponctuelle (rapports, adhérence, antipatinage, bride, chronos, `runReset`), télémétrie 1b. Grossier, non physique.
- `dom-selftest.js` couvre le mode ; `test-vehicles.js` (faux catalogue de test) et `stub-drive-test.js` ajoutés.
Vérifié (Node) : `node --check` de tous les JS ; stub : 0-100 en 6,8 s sur un véhicule d'essai, chronos, bride, `runReset` ; faux DOM : fiche véhicule, activation, panneau, touches M/F/R, réglages véhicule, aucune exception. Les tests précédents passent encore.
Non vérifié : tout rendu navigateur ; le vrai noyau (champs de télémétrie lus : `speed_kmh gear gearCount shifting tcsActive speedLimited run.*`) ; `data/vehicles.js` n'existait pas à l'écriture, seulement testé avec un faux catalogue.
Limites : le rapport demandé en manuel démarre à `max(1, rapport courant)` ; F peut gêner la saisie au clavier dans une liste déroulante (volontairement ignoré dans les champs).

## Niveau physique
- Cellule « Niveau au micro » (`spl_dB`, dB SPL, infobulle « Niveau physique au micro, avant la loi de niveau ») ; tiret si le champ manque (le stub ne l'envoie pas).
- Réglage « Écarts de niveau » (`dynamics`, défaut 0,5) avec l'aide « 0 : réels (origine très faible) · 0,7 : resserrés » et la ligne sur les 20 à 35 dB.
- Gardé tel quel : choix du noyau dans `index.html` (`?stub`), `#stub-flag`, fusion de `cal` dans la config, polices à 12 px minimum. `dom-selftest.js` passe.

## Fonctions du noyau (`ES.features`)
- `induction` faux : note en tête de « Suralimentation », contrôles estompés mais utilisables, étiquette « pas encore simulée » à côté d'Admission, cellules Régime turbo et Surpression en tiret. `drive` faux ou `cfg.vehicle` absent : « Conduite » grisé avec motif. Le stub déclare les deux vrais.
- Taille du turbo : le curseur part de `cfg.induction[0].size` s'il existe (tant qu'on n'a pas touché la suralimentation), sinon 0,5.
- Vérifié en Node seulement (`node --check`, faux DOM avec le stub) ; non vérifié : le noyau réel sans `features`, rendu navigateur.

## Fonctions du noyau (`ES.features`)
- `induction` faux : note en tête de « Suralimentation », contrôles estompés mais utilisables, étiquette « pas encore simulée » à côté d'Admission, cellules Régime turbo et Surpression en tiret. `drive` faux ou `cfg.vehicle` absent : « Conduite » grisé avec motif. Le stub déclare les deux vrais.
- Taille du turbo : le curseur part de `cfg.induction[0].size` s'il existe (tant qu'on n'a pas touché la suralimentation), sinon 0,5.
- Vérifié en Node seulement (`node --check`, faux DOM avec le stub, et sans `features`) ; non vérifié : rendu navigateur.
