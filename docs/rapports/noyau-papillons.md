# Noyau : papillons par cylindre, plafond de croisement retiré (2026-12-16, 2e tour)

## Verdict (2e tour)
- Le lot est ré-appliqué à la main sur l'arbre de l'étape 2, avec les cinq décisions du lead. `ES.features.induction` reste `false`.
- **C** : R1, H2, S54, S85 et LFA reviennent au niveau du plénum, de −2,2 à +7,9 %.
- **La Panigale reste en dessous, de −6,6 à −15,8 %.**
  - Ce n'est pas le papillon (0,7 %), ni la boîte (`open` donne pareil). La cause n'est pas isolée.
  - `breath` 1,6 donne 120 kW pour 145 publiés : un recalage de `breath` seul ne comble pas l'écart.
- **4d devient rouge** : `itb` est à 6,6 dB du tube droit, pour une borne à 5. Rien n'a été réglé.
- **H2 suralimentée** (drapeau vrai) : le sifflement du compresseur ne traverse plus la boîte. La raie 9l passe de +29,8 à +41,9 dB, soit −3,3 dB du signal, à 11000 tr/min.
- Garde bit à bit tenue. Ralenti du catalogue 42/42. Induction 12/12 avec le drapeau vrai. `drive` 19/21 ; 8f S54 est vert.
- Sorties et scripts : `C:/Users/jhf/AppData/Local/Temp/claude/s/636837113307/scratchpad/papillons2/`. Copie d'avant : `…/papillons2/before/`. Copie drapeau vrai : `…/papillons2/on/`.

## Déroulé
1. **Base.** Copie de l'arbre vivant dans `before/`. Mesures C, P, `breath`, piste admission et empreintes (Camry, test-i4).
2. **Code.** `const.js`, `config.js`, `engine.js` modifiés. Chargement OK. Les 42 moteurs se construisent en `stock`, `open` et `itb`. Validation du champ vérifiée.
3. **Garde.** `na-reference` est vert ; Camry et test-i4 à 0 ; LS7 (plafond coupé) à 0.
4. **Ralenti.** Bornes absolues identiques en `itb`. Les 7 moteurs à papillons par cylindre tiennent leur ralenti.
5. **Mesures.** C, P, `breath`, piste admission, 4d, catalogue, `open` au ralenti.
6. **Drapeau vrai.** Copie `on/`. Induction 12/12 ; H2 et RB26 au ralenti, en pleine charge et en démarrage chaud.
7. **Doc.** `PHYSIQUE.md` mis à jour.
8. **Suites en série.** core, gates, drive.
9. **Suite à la revue.** L'échange d'admission moteur tournant faisait monter test-i4 à 2742 tr/min : corrigé dans `sim.js` (ci-dessous). Puis garde, induction et suites repassées, mesures complémentaires.

## Fichiers modifiés (2e tour)
- `src/core/const.js:29` : `camOvlMax` retiré.
- `src/core/const.js:38-40` : **constantes ajoutées** `thrRunFull: 3` ⚙ et `thrPosIndiv: 0.35` ⚙.
- `src/core/config.js:94-95` : plafond de 30° retiré.
- `src/core/config.js:103-106` : `spec.throttles` validé.
  - Absent → `'single'` ; `'individual'` accepté ; `'bogus'`, `null` et `'single'` rejetés par `fail()`.
  - `cfg.intake` gagne `throttles` et `thrPos`.
- `src/core/engine.js:10-17` : `indivThr(cfg)`. Vrai pour `stock` et `open` ; faux pour `itb` ; faux derrière un Roots ou une vis.
- `src/core/engine.js:57-65` : `itb` passe à `thrRunFull·A` en pleine ouverture.
- `src/core/engine.js:67-108` : papillons par cylindre.
  - Jonction `in:split`, puis par conduit `in:runbox<i>` (0,35·L), `in:thr<i>`, `in:runvalve<i>`.
  - Suralimenté : compresseur et volume entre la prise d'air et le filtre ; en `open`, orifice `in:feed` puis tuyau.
  - Démarrage chaud : les tuyaux en aval du compresseur partent à la consigne.
- `src/core/engine.js:109-140` : branche plénum ré-indentée, ordre de construction inchangé.
- `src/core/engine.js:142, 258, 308-313` : `S.thrRef`, `S.uRef`, `initP` à 0,6·P0, bornes de ralenti.
- `src/core/sim.js:409-410` : `transfer` remet à l'échelle `idleU`, `lnU` et `lnD` portés d'une configuration à l'autre, par `uRef_nouveau/uRef_ancien`.
  - Pourquoi `sim.js` : l'état porté par `reconfigure` n'existe que là.
  - Sans ce correctif, test-i4 `stock` → `itb` au ralenti montait à 2742 tr/min, contre 1293 avant le lot.
  - Ne joue que si `uRef` diffère : plénum ↔ plénum, rien ne change.
- `docs/PHYSIQUE.md` §8 : puce « Sans calage variable… » retirée, avec sa note « (Retrait prévu…) ». Le lead la plaçait au §6 ; elle était au §8.
- `docs/PHYSIQUE.md:117` : chiffres de 4d.
- `docs/PHYSIQUE.md:122-127` : `open` avec papillons par cylindre, nouveau circuit, ordre suralimenté, loi du papillon en conduit et sa raison, ralenti, mesure.
- `induction.js` : non touché.

## Décisions 1 à 5
1. **Plafond retiré.**
   - Changent par là : 2JZ, LS7, Viper, Cummins, TDI, Harley (sans calage variable, sans le champ).
   - Le code d'admission ne les touche pas : LS7 sur 2 s, avant (`camOvlMax = 999`) contre après, max |diff| = 0.
2. **Circuit** : prise d'air → boîte → tuyau → jonction sans perte → conduits coupés à 35 %, papillon au diamètre du conduit. `S.plenum = -1`.
3. **Loi `CdA_plein = 3·A_conduit`** : papillons par cylindre et `itb`.
   - `itb` derrière un compresseur garde `0,85·A` : son papillon va du volume au conduit.
   - Le papillon unique devant un plénum est inchangé.
   - **Ralenti** : `sc` est compté sur la somme à `0,85·A` (`S.thrRef`) ; sans plénum, `uMin` et `uMax` sont ensuite multipliés par `uRef = thrRef/ΣthrFull`.

     | Cas | `uMin·ΣA` (mm²) | `uMax·ΣA` (mm²) | ralenti (tr/min) |
     |---|---|---|---|
     | test-i4 `itb` | 3,52 | 276,9 | 761 → 762 |
     | test-v8 `itb` | 11,95 | 782 | 658 → 657 |

     Identiques avant et après.
   - **Échange moteur tournant**, ralenti, 2 s par étape. Format : min / max / fin, en tr/min.

     | Échange | avant | après |
     |---|---|---|
     | test-i4 → `itb` | 809 / 1293 / 1240 | 809 / 1293 / 1247 |
     | test-i4 → `stock` | 625 / 1559 / 700 | 629 / 1578 / 697 |
     | test-v8 (les deux étapes) | — | identique à l'avant |
     | R1, chaque étape | — | de 1196 à 1394 tr/min |

     - Le R1 suit stock → open → stock → itb → stock. Il n'y a pas de comparaison avant : avant, le R1 avait un plénum et calait plafond coupé.
     - Aucun calage, aucune valeur non finie, saut maxi d'un échantillon 0,0025.
     - Constaté, non corrigé : l'écart de 1293 tr/min sur test-i4 → `itb` existe aussi avant le lot (fraction d'un corps unique portée sur quatre papillons).
   - **Suite de la loi**, non corrigée : la loi de pédale et `popsThrottle` sont des fractions de l'aire pleine. Sous la pleine ouverture, les papillons en conduit passent donc environ 3,5 fois plus d'aire qu'avec `0,85·A`.
4. **`open`** sur un moteur à papillons par cylindre : tuyau ouvert → jonction → papillons, jamais de plénum. R1 `open` : 1308/1300, `plenum = -1`.
   - **Exception** : un Roots ou une vis imposé par `tune.induction` exige un papillon unique, donc un plénum. Cela contredit le « jamais » ; aucun moteur du catalogue n'est concerné. À trancher.
5. **Suralimenté** : prise d'air → compresseur → volume → filtre (`filterCda`) → boîte → tuyau → papillons.
   - `open` sans boîte : volume → orifice `0,85·A_tuyau` (`in:feed`, mon choix) → tuyau.
   - Drapeau vrai, copie `on/` :

     | Moteur | ralenti (tr/min) | couple (N·m) | pression (kPa) | sans le champ (plénum) |
     |---|---|---|---|---|
     | H2 à 11000 | 1301/1300 | 113,1 | 32,3 | 110,2 N·m ; cale au ralenti |
     | RB26 à 6800 | 811/800 | 416,2 | 67,3 | 402,7 N·m |

     `open` : H2 113,5, RB26 415,8 N·m.
   - **Démarrage chaud du RB26**, plus grand saut d'un échantillon au suivant :

     | Période | avec le champ | plénum |
     |---|---|---|
     | 0,1 premières secondes | 0,120 | 0,015 |
     | régime établi | 0,147 | 0,130 |

   - **Son de la H2**, piste admission (dB SPL) :

     | Point | avec le champ | sans (plénum) |
     |---|---|---|
     | 8000 tr/min | 100,8 | 99,0 |
     | 11000 tr/min | 111,0 | 101,3 |

   - **9l**, raie du compresseur à l'ordre 25,5 :

     | Régime | avec le champ | sans |
     |---|---|---|
     | 8000 tr/min | +31,0 dB, −8,2 dB du signal | +19,3 dB, −24,5 dB du signal |
     | 11000 tr/min | +41,9 dB, −3,3 dB du signal | +29,8 dB, −18,4 dB du signal |

     L'entrée du compresseur est maintenant avant la boîte et le filtre. L'ordre de montage est celui du lead : rapporté, non corrigé.

## Mesures (2e tour)
**Bit à bit.**
- `na-reference.test.js` vert, re-vérifié après le correctif de `sim.js`.
- Camry et test-i4, 2 s, avant contre après : max |diff| = 0. La Camry a le calage variable, elle ne voit pas le plafond.

**C, couple pleine charge (N·m)** : `steady`, attente 2,5 s, mesure 0,8 s, drapeau faux. Avant = arbre vivant avec `camOvlMax = 999` et plénum. Aucun point n'est à moins de 120 tr/min du régime maxi.
| Point | avant | après | écart |
|---|---|---|---|
| Panigale 9000 | 119,92 | 111,97 | −6,6 % |
| Panigale 10750 | 110,49 | 93,01 | −15,8 % |
| Panigale 11300 | 105,14 | 92,97 | −11,6 % |
| R1 11500 | 101,03 | 101,10 | +0,1 % |
| R1 13500 | 78,01 | 83,99 | +7,7 % |
| R1 13550 | 77,43 | 83,58 | +7,9 % |
| H2 10500 | 94,69 | 94,17 | −0,5 % |
| H2 11000 | 84,80 | 86,06 | +1,5 % |
| H2 13800 | 56,69 | 55,47 | −2,2 % |

**Puissance au régime nominal (kW)** :
| Moteur | régime (tr/min) | avant | après | écart | publié |
|---|---|---|---|---|---|
| S54 | 7850 | 248,7 | 260,9 | +4,9 % | 252 |
| S85 | 7750 | 370,4 | 374,3 | +1,0 % | 373 |
| LFA | 8700 | 409,6 | 410,6 | +0,3 % | 412 |

Le S54 est mesuré à 7850 : son régime nominal, 7900, est à moins de 120 tr/min du régime maxi (8000).

**Panigale à 10750 tr/min**, couple en N·m :
| Admission | avant | après |
|---|---|---|
| `stock` | 110,49 | 93,01 |
| `open` | 105,66 | 93,34 |
| `itb` | 90,26 | 104,27 |

- Papillon quasi absent (`thrRunFull = 100`) : Panigale 93,67, R1 à 13500 85,77 (au lieu de 83,99).
- Lecture : ni le papillon ni la boîte. Il reste la jonction en bout de tuyau à la place de la chambre du plénum, mais ce n'est pas isolé.

**Panigale à 10750 tr/min selon `breath`** (publié 145 kW) :
| `breath` | avant | après |
|---|---|---|
| 1,0 | 124,4 kW | 104,7 kW |
| 1,6 | 147,8 kW | 120,2 kW |

**4d**, rouge :
| Mesure | avant | après | borne |
|---|---|---|---|
| `itb` − origine | 24,19 dB | 26,46 dB | 8 à 30 |
| `itb` − tube droit | 4,31 dB | 6,58 dB | < 5 |

**Ralenti du catalogue** : 42/42, aucune ligne d'échec « idle ».
- Panigale 1257/1250, R1 1304/1300, H2 1305/1300, RB26 810/800, S54 812/800, S85 767/750, LFA 1077/1000.
- Lignes de puissance rouges : S2000, Huracán, Aventador, Panigale, R1. Les trois premiers ont le calage variable, n'ont pas le champ et n'ont pas de `breath` ajusté : ils sont hors de ce lot.

**Ralenti avec `{ intake: 'open' }`** (3 s puis 1,5 s de mesure). Hors de ±15 % après le lot : **LS7, 751/650 (+15,5 %), à papillon unique**. Non corrigé. A/B propre :
| Code | Plafond | LS7 | Panigale, R1, H2 |
|---|---|---|---|
| ancien | actif | 666/650 | tiennent leur ralenti |
| ancien | coupé | 751/650 | calent |
| nouveau | coupé | 751/650 | tiennent leur ralenti |

L'écart du LS7 vient donc du plafond retiré.

**Piste admission du R1** (dB SPL) :
| Point | avant (production, plafond actif) | après |
|---|---|---|
| Ralenti | 62,55 à 1228 tr/min | 62,71 à 1302 tr/min |
| 13500 tr/min, pleine charge | 123,21 | 117,16 (−6,1 dB) |

**Suites**, arbre vivant, en série, après le correctif de `sim.js` :
| Suite | Résultat | Base |
|---|---|---|
| `test/core/*.test.js` | 58/58, `vehicle.test.js` compris | 56/56 |
| `gates.test.js` | 29 réussis / 3 échecs / 2 à faire / 1 sauté | 30 / 2 / 2 |
| porte 5 | 2,80 µs/éch. | — |
| `drive.test.js` | 19/21 | 19/21 |
| `induction.test.js`, drapeau vrai (copie `on/`) | 12/12 | 12/12 |

- core : le nombre de tests a changé à côté.
- gates : échecs « 2. test-i4 » et 4e, comme la base, plus **4d, nouveau**. Le test sauté a été ajouté à côté.
- drive : rouges 8f Camry et 8o, comme la base. 8f S54 vert : 0-100 en 4,75 s, pour 5,2 publiés.

## Ouvert
- 4d est rouge : la borne est celle du lead.
- Panigale sous le plénum : cause non isolée, et `breath` 1,6 ne suffit pas.
- Sifflement de la H2 beaucoup plus fort quand le compresseur est avant la boîte (9l).
- Roots ou vis sur un moteur à papillons par cylindre : plénum.
- LS7 en `open` à +15,5 % au ralenti (plafond retiré).
- Observé, non corrigé :
  - commentaire « no plenum (ITB) » de `sim.js:121` ;
  - test-i4 `stock` → `itb` monte à 1293 tr/min au ralenti, déjà avant le lot.

---

# Tour précédent (historique, 2026-12-16, sur l'arbre de l'étape 1)

Loi du papillon : `0,85·A_conduit`. Constat : C échoue, de −13 à −23 % ; E échoue sur 8f S54.

## C. Couple pleine charge (N·m), avant (plafond coupé) → après
| Moteur | régime | avant | après | écart |
|---|---|---|---|---|
| Panigale | 9000 | 119,81 | 103,27 | −13,8 % |
| Panigale | 10750 | 110,44 | 85,36 | −22,7 % |
| Panigale | 11300 | 102,58 | 84,51 | −17,6 % |
| R1 | 11500 | 100,91 | 87,69 | −13,1 % |
| R1 | 13500 | 77,30 | 67,25 | −13,0 % |
| R1 | 13550 | 75,46 | 65,92 | −12,6 % |
| H2 | 10500 | 94,58 | 79,93 | −15,5 % |
| H2 | 11000 | 84,45 | 72,01 | −14,7 % |
| H2 | 13800 | 58,01 | 48,08 | −17,1 % |

Ligne du catalogue :
| Moteur | Couple (N·m) | Puissance (kW) |
|---|---|---|
| S54 | 357 → 337 | 191 → 170 |
| S85 | 548 → 510 | 393 → 339 |
| LFA | 518 → 469 | 379 → 314 |
| RB26 | 267 → 260 | — |

Contexte (N·m) :
| Point | stock | `itb` | `open` |
|---|---|---|---|
| Panigale 10750 | 85,4 | 90,2 | 105,6 |
| R1 13500 | 67,3 | 59,4 | 76,5 |
| H2 11000 | 72,0 | 64,9 | 86,0 |

R1 à 13500 tr/min selon `thrPos` : 0,1 → 66,9 ; 0,6 → 68,5 ; 0,9 → 70,7 N·m.

## B. Ralenti
| Moteur | Régime / cible (tr/min) | Résidu | MAP |
|---|---|---|---|
| R1 | 1307/1300 | 0,391 | 62,5 kPa |
| Panigale | 1257/1250 | 0,374 | 58,5 kPa |
| H2 | 1303/1300 | 0,387 | 64,2 kPa |
| S2000 | 883/900 | 0,212 | 30,8 kPa |

- Catalogue : RB26 810/800, S54 815/800, S85 763/750, LFA 1078/1000.
- `uMin` : R1 0,00162, H2 0,00178, RB26 0,00127.

## D. Piste admission du R1 (dB SPL)
| Point | avant (production) | après |
|---|---|---|
| Ralenti, 2-4 s | 62,55 à 1228 tr/min | 62,70 à 1302 tr/min |
| Ralenti, 4-6 s | 61,70 à 1248 tr/min | 62,82 à 1307 tr/min |
| 13500 tr/min, pleine charge | 123,23 | 115,34 |

## E. Tests
- core : 46/48 (les 2 échecs sont dans `vehicle.test.js`).
- gates : 30 réussis / 3 échecs / 1 à faire.
- porte 5 : 2,74 → 2,78 µs/éch.
- drive : 15/21 ; A/B contrôlé sur 8f S54, 0-100 de 5,57 s → 6,02 s.
- data : 5/5.
- Bit à bit : test-i4, test-v8 et Camry à 0 ; R1 `itb` et `open` à 0 contre le code d'avant (plafond coupé).
