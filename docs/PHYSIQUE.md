# Physique du noyau (décision du lead, 2026-12-16)

Unités SI dans le noyau. `fs` : fréquence d'échantillonnage (48 000 par défaut, 44 100 accepté), `dt = 1/fs`.
Les valeurs marquées ⚙ sont des départs : les régler pour atteindre les cibles du §15 et noter chaque écart dans le rapport.
Toutes les constantes vivent dans `ES.K` (`src/core/const.js`).
Étape 1 : tout sauf le §11. Étape 2 : le §11. L'étape 1 prévoit déjà les nœuds où le §11 se branche.

## 1. Constantes

`P0 = 101325`, `T0 = 293.15`, `R = 287`. γ : air froid 1,40 ; échappement 1,33 ; cylindre 1,36 (frais) à 1,27 (brûlé), linéaire en fraction brûlée. `cv = R/(γ-1)`, `cp = cv + R`.
Essence : `q_air = 2.95e6` J par kg d'air pour λ ≤ 1. Diesel : `LHV = 42.8e6` J/kg, `AFRs = 14.5`.

## 2. Orifice : une seule fonction pour toute restriction

Soupapes, papillon, turbine, wastegate, catalyseur, chicanes, entrées et sorties de volume.
Un orifice relie deux ports. Port = `(a, Z, T)` : `a` pression absolue à débit nul, `Z` variation de pression par kg/s, `T` température.

| Port | a | Z | Après résolution |
|---|---|---|---|
| Bout de tuyau | `P0 + 2·p_in` | `c/A` | `p_out = p_in − Z·ṁ` si le débit quitte le tuyau, `p_in + Z·ṁ` s'il y entre |
| Cylindre | `P` | `dt·γ·R·T/V` | cumule masse et enthalpie, intégrées en fin d'échantillon |
| Volume isotherme | `P` | `dt·R·T/V` | cumule la masse |

`orifice(a1, Z1, T1, a2, Z2, T2, CdA)` rend `ṁ` signé (1 vers 2). Si `a1 < a2`, échanger les côtés et changer le signe. Si `CdA < 1e-9`, rendre 0. Sinon, côté amont = 1 :

```
K  = 0.6847·CdA / sqrt(R·T1)          b = 0.528
u0 = (a2 − b·a1)/(1−b)                u1 = (Z2 + b·Z1)/(1−b)
A  = 1/K² − Z1² + u1²                 B = 2·(a1·Z1 + u0·u1)          C = u0² − a1²
ṁ  = −2·C / (B + sqrt(B² − 4·A·C))                    // débit subsonique, loi en ellipse
si u0 + u1·ṁ < 0 :  ṁ = K·a1 / (1 + K·Z1)             // col sonique
```
C'est la solution exacte de `(ṁ/K)² = P1² − ((P2 − b·P1)/(1−b))²` avec `P1 = a1 − Z1·ṁ`, `P2 = a2 + Z2·ṁ`. Elle est implicite : aucune oscillation quand les pressions s'égalisent. Ne pas la remplacer par une forme explicite.

Bruit de turbulence : là où le §13 le demande, multiplier `CdA` par `(1 + n·bruit)` avant l'appel ; le souffle se propage ensuite dans les tuyaux comme le reste.

## 3. Tuyau : guide d'ondes à deux sens

Deux lignes à retard (A vers B, B vers A) en ondes de pression relatives à `P0`. `c = sqrt(γ·R·T)`, `Z = c/A`, retard `D = L/c·fs` échantillons, lu en interpolation linéaire, borné à `[1.5, taille−2]`. Tampons dimensionnés pour `c = 330`.
Débit en un point, de A vers B : `ṁ = (p⁺ − p⁻)/Z`. Pression : `p⁺ + p⁻`.
Pertes à la lecture : gain `exp(−α·L)`, `α = 0.02 + 0.5·f·M/D` par mètre, `f = 0.03` ⚙, `M` = moyenne sur 20 ms de `|v|/c` dans le tuyau (frottement turbulent : un tuyau qui débite résonne moins) ; passe-bas un pôle `fc = 9000/(1+L)` Hz ⚙.
Preuve (essai à `α = 0.10` fixe, 4 en ligne, tube droit) : énergie hors ordres d'allumage −9,3 → −24,0 dB avec des primaires à ±1,5 % ; plus grand saut de niveau entre régimes voisins 5,2 → 1,3 dB. Ne couvre pas : la loi en `M` elle-même. Un tuyau absorbant (§10) reçoit ses propres valeurs.
`T` vient du §12 ; `D` suit sa cible à 0,002 échantillon par échantillon au plus.
Ordre d'un échantillon : tous les nœuds lisent les ondes entrantes, calculent, écrivent les ondes sortantes ; puis les tuyaux avancent.

## 4. Nœuds sans perte

Jonction à N tuyaux, injection `ṁ_ext` facultative : `p_J = (2·Σ p_in,i/Z_i + ṁ_ext) / Σ(1/Z_i)`, puis `p_out,i = p_J − p_in,i`.
Sert au collecteur, au Y, au X (4 tuyaux), au H (deux jonctions à 3 reliées par un tuyau court) et à tout changement de section (2 tuyaux).

Bout ouvert de rayon `r` : `p_out = −ρ_M·LP1(p_in)` avec `fc = c/(2π·r)` et `ρ_M = (1 − M)/(1 + M)`, `M = |ṁ_end|/(ρ·A·c)` lissé sur 20 ms, borné à 0,5 : un bout qui débite réfléchit moins. Débit sortant `ṁ_end = (p_in − p_out)/Z`. Source rayonnée : `S = d(ṁ_end)/dt`.

## 5. Volume isotherme

Plénum, boîte à air, chambres de silencieux, volume de suralimentation. État : masse `m`. `P = m·R·T/V`, `T` imposée (§9, §12). Relié au reste par des orifices seulement ; un tuyau s'y branche par un orifice de `CdA = 0.9·A_tuyau`.

## 6. Cylindre

Angle `φ` en degrés de vilebrequin depuis son PMH d'allumage : 0 détente, 180 PMB, 360 PMH de croisement, 540 PMB, 720.
`V(φ) = Vc + (π·B²/4)·x`, `x = r·(1−cos φ) + l − sqrt(l² − r²·sin² φ)`, `r = S/2`, `Vc = Vd/(CR−1)`. Tables de `V`, `dV/dφ` et des `CdA` de soupapes au pas de 0,25°.

État : masse `m`, température `T`, masse brûlée `mb`. `P = m·R·T/V`.

Soupapes (§2) : échappement entre le cylindre et le bout de son primaire ; admission entre le bout de son conduit et le cylindre.
`CdA(φ) = Cd·n·min(π·Dv·L(φ), 0.85·π·Dv²/4)`, `L = Lmax·sin(π·x)^1.5` ⚙ sur l'ouverture, `Cd` = 0,62 admission, 0,68 échappement ⚙.

Bilan par échantillon :
```
m·cv·dT = −P·dV + Σ ṁ_in·(cp·T_in − cv·T)·dt − Σ ṁ_out·R·T·dt + dQ_comb − dQ_paroi
dm = Σ ṁ_in·dt − Σ ṁ_out·dt
```
Gaz qui rentre par l'échappement : brûlé, à la température du port (moyenne glissante 20 ms de ce qui sort).
Gaz refoulé dans l'admission : mis dans un « sac » par cylindre (masse, part brûlée) ; l'admission le reprend en premier, à la température de l'air d'admission. C'est ce qui donne le ralenti irrégulier des grosses cames.

Paroi : `h = Cw·3.26·B^−0.2·(P/1000)^0.8·T^−0.55·w^0.8`, `w = 2.28·(2·S·N/60) + 3` m/s, surface `π·B²/2 + π·B·x`, `T_paroi = 450`, `Cw = 1` ⚙. `h` peut n'être recalculé que tous les 4 échantillons.

Combustion, décidée à la fermeture de l'admission pour le cycle qui vient :
- `m_air = m − mb`, résidus `xr = mb/m`, charge `load = m_air/(ρ0·Vd)` avec `ρ0 = P0/(R·T0)`.
- Essence : `Q = η·m_air·q_air·min(1, 1/λ)`. Diesel : `m_f = pédale·m_air/(1.25·AFRs)`, `Q = η·m_f·LHV`.
- `η = 0.93 ⚙ · (1 − 0.5·smoothstep(0.25, 0.50, xr))`, raté complet avec probabilité `smoothstep(0.38, 0.55, xr)` ⚙ : un moteur réel tient le ralenti avec 20 à 30 % de résidus.
- Durée `Δθ = 42°·(1 + 2.2·xr)·(0.8 + 0.2·N/3000)·(1 + 0.3·(1−min(load,1)))` ⚙, bornée à [30, 110].
- Wiebe `x(θ) = 1 − exp(−5·((θ−θ0)/Δθ)³)`, `θ0 = CA50 − 0.517·Δθ`. `CA50` vient du §8.
- Dispersion cycle à cycle, `v = clamp(0.08 + 2·xr + 0.25·(1−load), 0, 1.5)` ⚙ : `CA50 += 5°·v·g`, `Δθ ×= 1 + 0.12·v·g`, `η ×= 1 + 0.03·v·g`, `g` gaussiennes indépendantes.
- Diesel : deux Wiebe, part prémélangée `0.4 − 0.2·pédale` sur 6°, le reste sur 45°, début à −4°.
- `dQ_comb = Q·dx`. `mb` suit `x` jusqu'à `m` (tout est brûlé en fin de combustion). Sans carburant : pas de `dQ`, `mb` inchangé.

Couple indiqué du cylindre : `(P − P0)·dV/dθ` par radian.

## 7. Vilebrequin et charge

`J·dω/dt = Σ couple indiqué − couple de frottement − couple de charge + démarreur`.
Frottement : `fmep = 1.0 + 0.0244·Sp + 0.00243·Sp²` bar ⚙, `Sp = 2·course·N/60` (vitesse moyenne de piston, m/s) ; couple `fmep·Vd_total/(4π)`. Égale l'ancienne loi en `N` pour une course de 86 mm. Au régime de puissance, tout le catalogue tourne à 19–24 m/s ; la loi en `N` donnait 5,6 bar à la R1 (PME constructeur 13,2).
  Terme constant 1,0 (0,4 au départ) : relevé à l'étape 1 pour porter la MAP de ralenti vers la plage du §15 et tenir la porte 2.
`J = 0.06 + 0.04·Vd_litres` kg·m² ⚙.
Charges : `neutral` rien ; `hold` frein de banc régulé en vitesse (peut aussi entraîner le moteur), régime moyen à ±1 % de la consigne ; `gear` inertie ajoutée 2,5 / 5 / 9 kg·m² ⚙ pour 2e / 3e / 4e, plus un couple en `ω²` qui équilibre le couple nominal vers le régime maxi.
Démarreur : `90·max(0, 1 − N/400)` N·m ⚙ quand `engineOn` passe à vrai et tant que `N < 500`, 3 s au plus. Sous 150 tr/min sans démarreur : calé.

## 8. Calculateur

- Papillon : `CdA = CdA_ralenti + pédale^1.5·(CdA_plein − CdA_ralenti)`, `CdA_plein = 0.85·π·D_th²/4`. Diesel : toujours plein, le régulateur de ralenti dose le carburant.
- Ralenti : PI sur `CdA_ralenti` quand `pédale < 0.02`, borné à [0,2 %, 8 %] de `CdA_plein`. Tenue : moyenne à ±40 tr/min pour une came douce.
  Cascade régime → MAP de consigne → papillon ; l'intégrateur de MAP part de 28 kPa ⚙. À 35 kPa, 25 moteurs du catalogue restaient 15 à 25 % au-dessus de leur ralenti après 4,5 s (mesuré 2026-12-16, nouvelle loi de dilution).
- λ essence : 0,88 si `pédale > 0.8` ou suralimentation > 20 kPa, sinon 1.
- `CA50 = 8° − tune.ignition.advance + 0.06°/kPa·max(0, MAP − 110 kPa)` ; 14° au ralenti.
- Coupure au régime maxi : tout coupé au-dessus de `redline`, repris sous `redline − 120` ⚙.
- Coupure en décélération : `pédale < 0.02` et `N > ralenti + 600` ; reprise sous `ralenti + 250`.
- Pétarades (`tune.ignition.pops`) : en décélération au-dessus de `ralenti + 900`, pas de coupure ; papillon tenu à 6 % ; chaque cycle brûle avec probabilité 0,35, `CA50 = 60° + 40°·hasard`, λ 0,8.
- Calage variable (`spec.vvt`) : `w = clamp((MAP − 45 kPa)/40 kPa, 0, 1)`. À `w = 0` les déphaseurs ramènent le croisement à 10° ⚙ : décalage total `clamp(croisement − 10°, 0, 70°)·(1−w)`, 4/7 sur l'admission (retard), 3/7 sur l'échappement (avance).
- Air en décélération : pendant la coupure, le papillon tient le collecteur à 22 kPa ⚙ (PI sur log `CdA`, gains du ralenti ; pas en papillons individuels, faute de MAP utilisable).
  Mesuré (4 en ligne, 3000 tr/min, porte 3b) : marge 0,9 dB(A) à 22 kPa, 0,7 à 25, 0,0 à 28, −0,5 à 30 ; sans papillon (11 kPa) −0,9.
- `engineOn` faux : carburant coupé, papillon fermé.

## 9. Admission

Température de l'air : `T0` (§11 la modifie).
`stock` : bout ouvert rayonnant, puis tuyau de prise d'air, boîte à air, tuyau, papillon (orifice), plénum (chambre, ci-dessous), conduits (tuyaux), soupapes.
Boîte à air : chambre d'expansion en guide d'onde (§10), tuyau de 0,30 m dont la section donne le volume de la boîte ; filtre : orifice, gain 0,8 et passe-bas 2,5 kHz par traversée ⚙. Cibles à pleine charge, 60 % du régime maxi : papillons individuels 8 à 30 dB au-dessus de l'admission d'origine (26,5 mesurés), et pas plus de 5 dB au-dessus du tube droit (6,6 mesurés : hors cible, porte 4d ; 24,2 et 4,3 avant la loi du papillon en conduit, ci-dessous).
Le répartiteur suit la règle du §10 : chambre en guide d'onde (longueur = entraxe × cylindres d'un banc, entraxe `1.1·alésage` ⚙, section = volume / longueur), papillon à un bout, bout opposé fermé. Chaque conduit s'y raccorde à la place de son cylindre par une jonction sans perte, sans orifice. MAP = moyenne des pressions de jonction.
Raison : la soupape prend en amont la pression statique du bout de conduit (`sim.js`, port linéaire `P0 + 2·p_in`), sans ½ρu². Avec la jonction, la soupape voit la pression du répartiteur, soit à peu près la pression totale d'un vrai conduit. Un orifice de Bernoulli lui retirerait en plus une hauteur dynamique entière (1/Cd²) ; c'est ce qui faisait sous-remplir le modèle localisé en haut. La perte réelle du pavillon, environ 0,05 hauteur, est négligée.
Mesuré (2026-12-16), couple pleine charge à 6000 tr/min, 4 en ligne, en fonction des hauteurs retirées : 1,23 → 172,8 N·m (localisé, Cd 0,9) ; 1,0 → 176,8 (localisé, Cd 1) ; 1,11 → 176,9 (chambre et orifice Cd 0,95) ; 0 → 199,7 (chambre seule).
`open` : bout ouvert rayonnant, tuyau de 0,3 m, papillon, plénum, conduits. Avec papillons par cylindre, seule la boîte part : jamais de plénum à papillon unique.
`itb` : par cylindre, bout ouvert rayonnant, cornet de 0,12 m, papillon (orifice entre deux tuyaux), conduit de 0,15 m, soupape. Pas de plénum ; `MAP` = moyenne des pressions de conduit.
Papillons par cylindre (`spec.throttles: 'individual'`, admissions `stock` et `open`) : la sortie du tuyau se répartit sans perte entre les conduits ; chaque conduit est coupé par son papillon à 35 % ⚙ de sa longueur depuis la boîte, diamètre du conduit. Pas de plénum ; `MAP` comme `itb`.
Suralimenté : prise d'air → compresseur → volume de suralimentation → filtre → boîte → tuyau → papillons. En `open` : tuyau ouvert → compresseur → volume → orifice `0.85·A_tuyau` → tuyau → papillons. Roots ou vis : un papillon unique devant le compresseur, donc plénum.
Loi du papillon en conduit : entre deux tuyaux de même section (papillons par cylindre, `itb`), `CdA_plein = 3·A_conduit` ⚙, soit 1/9 ≈ 0,11 hauteur dynamique retirée, l'ordre d'une plaque vue de chant. Raison : ce papillon ne débouche pas dans une chambre, rien ne justifie d'y perdre plus d'une hauteur dynamique. Le papillon unique devant un plénum garde `0.85·A_papillon` : le jet s'y détend de toute façon. `itb` derrière un compresseur (volume → conduit) le garde aussi.
Les bornes de ralenti restent des fractions d'un corps de papillon d'origine, comptées sur les papillons à `0.85·A` puis ramenées à l'aire pleine réelle : la loi ne change pas l'air de ralenti, ni au changement d'admission moteur tournant.
Mesuré (2026-12-16), pleine charge, papillons par cylindre contre plénum (plafond de croisement coupé) : R1 13500 tr/min +7,7 %, H2 11000 +1,5 %, S54 +4,9 % ; Panigale 10750 −15,8 % : ni le papillon (0,7 %) ni la boîte (`open` pareil), cause non isolée. Détail : `docs/rapports/noyau-papillons.md`.

## 10. Échappement : une chaîne d'éléments

`cfg.exhaust = { groups, branches, merge, tail, tips }`.
- `groups` : listes de cylindres qui partagent un collecteur. Un tuyau primaire par cylindre, puis une jonction, puis le tuyau de collecteur.
- `branches[g]` : éléments après le collecteur du groupe `g`, avant la réunion.
- `merge` : `none` (chaque branche garde sa ligne et sa sortie), `y` (jonction vers une ligne commune), `x` ou `h` (§4, les lignes restent séparées).
- `tail` : éléments après la réunion, jusqu'à `{ t: 'tip' }` (bout ouvert). Avec `merge` `none`, `x` ou `h`, chaque branche reçoit sa copie de `tail`.

| Élément | Réalisation |
|---|---|
| `pipe` `{len, dia}` | tuyau |
| `cat` `{flow}` | orifice `CdA = flow·A` entre deux tuyaux ; le tuyau aval perd 1,5 dB et passe-bas 3 kHz ⚙ |
| `resonator` | chambre d'expansion : tuyau de 0,35 m et de diamètre 2,2 fois la ligne (les deux changements de section sont des jonctions) |
| `muffler` `chambered` | 2 chambres d'expansion en guide d'onde : tuyaux de diamètre `2.0·d`, longs de 0,7 et 0,28 m × `clamp((Vd/2 L)^(1/3), 0.8, 1.5)`, gain 0,88 et passe-bas 3,5 kHz par traversée ; entre elles un tube de 0,30 m au diamètre de la ligne ⚙. `spec.exhaust.factory` (`quiet` / `standard` / `sport`, absent = `standard`, variante `stock` seulement) multiplie [diamètre, longueurs, gain ≤ 1, passe-bas, Cd de chicane] par `K.factoryMuf` ⚙ |
| `muffler` `absorptive` | tuyau de 0,5 m, gain 0,6 et passe-bas 2,5 kHz par traversée ⚙ |
| `turbine` (§11) | orifice, avec la wastegate en parallèle |
| `tip` | bout ouvert, source rayonnée |

Règle (2026-12-16) : aucun volume localisé sur un chemin qui rayonne. Un volume isotherme est un passe-bas sans plancher : la ligne d'origine mesurée sortait 52 dB sous le tube droit et perdait 17 dB de 2000 à 6000 tr/min. Une chambre d'expansion a une atténuation bornée (15 dB au plus pour ce rapport de sections) et garde aux basses fréquences le passe-bas chambre + tuyau de sortie.
Preuve : calcul par matrices de transfert, harmoniques d'allumage de 800 à 7000 tr/min : volumes −36 à −61 dB, chambres −20 à −30 dB sans pente avec le régime. Ne couvre pas : l'écoulement moyen, les ondes non planes.
Cibles, en dB(A) (l'oreille entend mal le grave du ralenti, un niveau brut ne classe pas les sons) : ligne d'origine 12 à 32 dB(A) sous le tube droit à 30, 60 et 85 % du régime maxi ; elle gagne au moins 4 dB(A) entre 30 et 85 % à pleine charge. Mesuré (4 en ligne, souffle du papillon à 0,01) : 27, 27 et 27 dB(A) sous le tube droit, +10 dB(A) entre 30 et 85 %. À `2.6·d` et gain 0,93 : 20 et 24 dB(A), +6 : non retenu. La résistance linéaire en série est abandonnée.
Lot échappement (2026-12-16, `docs/rapports/noyau-echappement-diag.md` et `noyau-echappement.md`) : à `3.4·d` (m = 11,6) les deux chambres et le tube de 0,10 m formaient un passe-bas coudé vers 100 Hz ; la ligne d'origine sortait 31 à 38 dB(A) sous le tube droit, la sortie à `0.9·d` d'une ligne 1,2 fois plus étroite soufflait à 169 m/s et le jet dominait. Corrigé : chambres à `2.0·d`, section d'origine ×1,2 comme sport et straight, sortie au diamètre de la ligne, absorbant à 0,6. Mesuré (porte 3d) : I4 stock 16,5 / 18,4 dB(A) sous le tube droit à 3000 / 5950 tr/min, +3,6 avec le régime (borne 4, rouge accepté) ; contre-pression au régime de puissance 14 à 27 kPa sur les 18 moteurs calés. Ne couvre pas : la source, qui ne monte pas avec le régime (tube droit +5,5 dB(A) seulement).

Stock contre straight pipe : deux chaînes différentes sur le même moteur. `sim.reconfigure` ne reconstruit que ce qui a changé quand c'est possible.

## 11. Suralimentation (étape 2)

Volume de suralimentation isotherme entre le compresseur et le papillon ; échangeur : `T = T0 + 0.3·(T_sortie − T0)`.
Exception à la règle du §10 : ce volume reste localisé. L'échangeur est un faisceau de petits tubes très amorti, et un vrai turbo étouffe les pulsations d'admission.
Pression de consigne : celle du réglage si l'utilisateur en donne une ; sinon celle du catalogue ; sinon, si `boost_kPa` figure dans `spec.estimated`, déduite du couple constructeur : `PR = clamp(1.08·PME_nominale/12.5 bar, 1.2, 3.5)` ⚙, consigne `(PR − 1)·P0`. La consigne résolue est bornée à 250 kPa et à ce que le compresseur tient à débit nul (`PR_max` à la butée d'arbre) ; la page affiche la valeur résolue (`cfg.induction`), pas la valeur demandée. Un petit turbo qui ne tient pas sa consigne en haut, c'est voulu.
`arrangement` : `twin-scroll` se simule comme `single`, `sequential` comme `parallel`.

Turbo, un état par turbo : vitesse d'arbre `ωt`.
- Turbine : orifice de section `A_t` dans la ligne ; wastegate en parallèle (`A_wg`), part du débit dans la turbine `A_t/(A_t + A_wg)`.
- Puissance de turbine `P_t = 0.65·ṁ_t·cp·T_amont·(1 − (P_aval/P_amont)^0.248)`, calculée à chaque échantillon : elle capte les bouffées.
- Compresseur : `PR_max(ωt) = 1 + (PR_ref − 1)·(ωt/ω_ref)²`, `ṁ_c = ṁ_ref·(ωt/ω_ref)·sqrt(max(0, 1 − ((PR − 1)/(PR_max − 1))²))`. Puissance `P_c = ṁ_c·cp·T0·(PR^0.286 − 1)/0.7`.
- Arbre : `J_t·ωt·dωt/dt = P_t − P_c − frottement`. `J_t` de 1,2e-5 (petit) à 6e-5 kg·m² (gros) selon `size` ⚙.
- Références ⚙ (Garrett annonce 165 000 tr/min maxi pour un G25-660, 118 000 pour un GTX4294R) : `PR_ref = 2.5` à `N_ref = (185 − 85·size)·1000 tr/min`, arbre borné à `1.30·N_ref` ⚙ (`PR_max` 3,54).
- Débit nominal `ṁ_nom = (P0 + consigne)/(R·320 K)·Vd·N_maxi/120·0.9`, partagé entre les turbos. `ṁ_ref = (1.4 + 0.8·size)·ṁ_nom/count` : un petit turbo s'étouffe en haut.
- `A_t` : section pour laquelle, wastegate fermée et gaz à 1100 K, la turbine équilibre le compresseur à la consigne dès la fraction `x = 0.18 + 0.6·size` du débit nominal. Un petit turbo charge tôt et bouche l'échappement ; un gros charge tard. Lot 2 : `x` multiplié par `atK` 0,65 (essence) ou `atKD` 0,52 (diesel) ⚙ : au `x` seul la pression au régime de couple restait loin de la consigne (GTI 39 kPa pour 93). Wastegate : PI suivi d'un retard d'actionneur `wgTau` 10 ms ⚙ (sans lui l'orifice modulé faisait du bruit, 9j). Consigne diesel estimée sur `bmepRefD` 10,2 bar ⚙. Roots et vis : soupape de décharge sortie → entrée, même PI et même retard sur la pression de sortie, pleine ouverture = débit balayé au régime maxi à la consigne. Mesures : `docs/rapports/noyau-pression.md`.
- `size` absent (catalogue) : `size = clamp((régime de couple maxi/N_maxi − 0.18)/0.6, 0, 1)`, pour que la pression arrive où le constructeur place son couple. `cfg.induction` porte les valeurs résolues (`size`, `boost_kPa`).
- Wastegate : PI sur l'écart à `boost_kPa × rampe(pédale)`, rampe 0 à `0.4` et pleine à `0.9` ⚙ (`reqLo`, `reqHi`) : le calculateur ne demande la pression qu'en charge. Sans elle, l'arbre tournait déjà à 1150 Hz à mi-pédale (9d) ; avec, 665 → 1207 Hz.
- Biturbo parallèle : un turbo par banc (V, à plat) ou par moitié des cylindres (en ligne) ; les turbines sont avant la réunion des lignes ; les deux compresseurs alimentent le même volume ; les deux turbos diffèrent de ±2 %.
- Turbo simple sur un V : les bancs se rejoignent (Y) avant la turbine.
- Soupape de décharge au lever de pied : `recirc` vers le tuyau d'admission, `atmo` vers l'air libre (source rayonnée propre, bruit de jet), `none` rien. Orifice de `0.25·A_papillon` ⚙, ouverture en 10 ms ⚙ ; `atmo` : tuyau de 5 cm ⚙ et bruit de turbulence `n = 0.015` ⚙ (à 0,3 l'évent de la GTI dépassait la pleine charge de 22 dB(A), 9m ; au-delà de ~0,03 le niveau sature). Mesuré (9e, I4 5000 tr/min, micro avant, 1,5 à 9 kHz) : `atmo` +28,5 dB sur `recirc`, +15,4 dB sur `none`.
- Sifflement : deux sinus à accumulateur de phase injectés dans le tuyau d'admission : passage des pales `Npales·ωt/2π` (`Npales = 6` ⚙), plein sous 8 kHz et nul à 16 kHz (rien ne se replie) ; vitesse d'arbre `ωt/2π` (1 à 3 kHz en charge). Niveaux ⚙ non mesurés, réglés sur 9l/9m : raie d'arbre `wS·m_ref·(PR − 1)`, `wS = 0.0022` ; pales `wB·m_ref·(PR − 1)·(ωt/ω_ref)²`, `wB = 0.0065` (le facteur de vitesse les éteint au ralenti) ; souffle `wH = 0.0014`. Marges serrées (~1 dB) entre 9d (raie visible à 3000 tr/min, 35 kPa) et 9m (GTI chase ≤ −18 dB). Sans soupape, la raie d'arbre reste à débit nul (pas de modèle de pompage). Souffle large bande lié à `ṁ_c·(ωt/ω_ref)²` (vitesse en bout de pale), centré entre 2 et 5 kHz (passe-bande, deux pôles à 3,5 kHz ⚙). Lié à `ṁ_c` seul, la Golf GTI avait −6,5 dB de 4 à 10 kHz au ralenti, micro avant (porte 3c : −15) ; avec `(ωt/ω_ref)²` : −22,1 au ralenti, −18,7 au lever de pied. Rien n'est verrouillé au vilebrequin.
- Côté échappement, la turbine est un orifice dans la ligne : elle étouffe les bouffées. À débit d'air égal, un moteur turbo sort moins fort et moins rauque qu'un atmosphérique : cela doit venir du réseau, pas d'un filtre ajouté.

Compresseur mécanique : vitesse = rapport d'entraînement × régime.
- Consigne → dimension : `roots`, `twinscrew` : volume balayé par tour de vilebrequin `V_c·r = 0.57·Vd·(1 + consigne/P0)/(1 − fuite)` ⚙, `r = 2` ; `centrifugal` : `PR_ref = 1 + 1.25·(consigne/P0)/sqrt(1 − (ṁ_nom/ṁ_ref)²)` ⚙ (`ṁ_ref = 1.8·ṁ_nom`, la loi du turbo à `size` 0,5), la consigne tenue au régime maxi au débit nominal ; le 1,25 (`centriMargin`) couvre la dépression d'entrée et la chute au papillon. Mesuré, V8 d'essai, consigne 60 kPa : avec 0,55 sans la fuite, Roots 38 et vis 46 kPa ; avec la règle, Roots 59,8 et vis 61,5 à 4000 tr/min ; centrifuge 41 (à débit nul), 48,5 (débit nominal), 59,2 (×1,25) à 6900 tr/min. Le réglage de pression de la page change donc la poulie, comme en vrai.
- `roots`, `twinscrew` : avant le plénum, après le papillon. `ṁ = ρ_amont·cylindrée_par_tour·N_c/60·0.9 − fuite·(P_aval − P_amont)`, pulsé à la fréquence de passage des lobes (6 par tour Roots, 8 par tour vis ⚙), profondeur plus forte pour Roots. By-pass ouvert à faible pédale : orifice de `1·A_papillon` ⚙ entre sortie et entrée du compresseur, ouvert sous 0,25 de pédale, fermé au-dessus de 0,55, 50 ms ⚙. Mesuré (V8 Roots 60 kPa, 4000 tr/min) : by-pass ouvert à mi-pédale, pas de pression et 5 à 19 N·m prélevés ; fermé, 55 à 60 kPa et 63 à 84 N·m.
- `centrifugal` : loi du compresseur de turbo, vitesse = rapport × régime.
- Couple prélevé au vilebrequin. Sifflement d'engrenage à `dents × N_c/60`. Tout est verrouillé au vilebrequin : c'est ce qui le distingue d'un turbo à l'oreille.

Constantes ⚙ non mesurées : frottement d'arbre 500 W à `N_ref` (∝ ω²), ralenti de turbo `0.15·N_ref`, wastegate jusqu'à `3·A_t`, impulseur centrifuge à 60 000 tr/min, fuites 0,15 (Roots) / 0,08 (vis), profondeur de pulsation 0,3 / 0,1, rendement Roots 0,85, 30 dents d'engrenage.

État chaud : `createSim(cfg, { warm: true })` part avec les arbres de turbo à `1.1` fois la vitesse d'équilibre de la consigne et le volume de suralimentation à la consigne. `ES.calibrate` s'en sert, puis attend que la pression soit à 10 % de la consigne (2 s de plus au maximum) : jamais de mesure en pleine montée en pression.
Changement à chaud : `reconfigure` accepte de passer d'atmosphérique à turbo, à compresseur, et retour, moteur tournant ; les arbres repartent du ralenti de turbo, sans clic.

Câblage (étape 2, `src/core/sim.js` `inductionStep`, après les orifices) :
- Le compresseur est un bout de tuyau externe (même onde que les ports) qui débite dans le volume de suralimentation, `1.5·Vd` ⚙ (`chargeVol`). La pression amont qu'il voit est lissée à 500 Hz ⚙ (`pinHz`) : sans ce lissage, la boucle d'un échantillon par `Z` oscille près de `PR_max`.
- Roots, vis : débit résolu implicitement entre les deux ports (linéaire, exact).
- Échangeur : `T_charge = T0 + 0.3·(T_sortie − T0)` ⚙ (`icK`), `T_sortie` lissée sur 0,3 s ⚙. Côté 2 du réseau (volume, plénum, conduits) à `T_charge`. Mesuré : 308 à 316 K pour 340 à 372 K en sortie de compresseur.
- Mélange riche au-dessus de 20 kPa de pression ⚙ (`richKPa`).
- Cylindre : le travail du compresseur mécanique est retranché du couple ; l'arbre de turbo reçoit `P_t − P_c`.
- Launch control (étape 1b, coupure d'allumage) sur un turbo : rien d'ajouté (pas d'anti-lag). GT-R, RS3, Stinger, 3 s de maintien puis départ : pas de NaN, EGT 438 à 570 K au maintien et 1168 à 1246 K après.
- Coût, porte 5 (V8 atmo, mini de 5 essais, 5 séries alternées) : 2,67 à 3,03 µs avant, 2,79 à 2,89 après (+2 % en médiane, +4,5 % mini contre mini ; dispersion d'une série à l'autre ±6 %). Suralimenté : I4 turbo 2,61, V8 biturbo 4,33, V8 Roots 4,08 µs (I4 atmo 2,29).

## 12. Températures

`T_port` : moyenne glissante (0,3 s) de la température des gaz sortant des cylindres, pondérée par le débit ; départ 700 K.
Section : `T = T0 + (T_port − T0)·k` avec `k` = 0,92 primaires, 0,85 collecteur, 0,72 après turbine ou catalyseur, 0,60 milieu, 0,50 silencieux, 0,42 sortie ⚙. Mise à jour tous les 64 échantillons.

## 13. Rayonnement et mixage

Bruit de turbulence (§2), passe-haut 300 Hz : soupape d'échappement `n = 0.03` ⚙ (bruit passe-bas 4 kHz, propre à chaque cylindre) ; soupape d'admission 0,015 ; papillon `0.01·smoothstep(0.5, 1, (1 − P_aval/P_amont)/0.47)` ⚙, bruit passe-bas 4 kHz ⚙.
Mesuré à 0,3 au papillon : piste admission à 88 dB SPL au ralenti et 102 en charge légère, au-dessus de l'échappement d'origine : un souffle. À 0,03 : 68 et 82, et le micro avant garde −11,9 dB de 4 à 10 kHz au ralenti (cible −15).

Pistes, en pascals à 1 m :
- Échappement, une par sortie : `2·S/(4π)` plus un bruit de jet d'amplitude `k·(|v|/100 m/s)⁴` (Lighthill : puissance en v⁸), `v = ṁ_end/(ρ·A)`, `k = 0.03 Pa` ⚙, bande 0,5 à 5 kHz : environ 63 dB SPL à 88 m/s, audible seulement près du régime maxi. Le mordant d'un tube droit vient des bouffées, pas du jet.
- Aucune source de bruit sans passe-bas d'ordre 2 au moins : rien au-dessus de 10 kHz à plus de −30 dB du total.
- Admission : somme des bouts ouverts d'admission, même formule.
- Mécanique : `Σ dP_cyl/dt` dans trois résonateurs de bloc (700, 1400, 2600 Hz × 86 mm/alésage, Q 4 à 6 ⚙) ; clic de fermeture de soupape, d'amplitude `clickGain·(0.35 + 0.65·N/6000)`, `clickGain` ⚙ réglé pour une piste mécanique de 58 à 72 dB SPL au ralenti (45 mesurés avant ; 104 à 5950 tr/min pleine charge, à garder à ±3 dB) ; clic d'injecteur à chaque cycle si `injection` vaut `direct` ou `dual`. Le claquement du diesel vient du `dP/dt` de la combustion prémélangée.
- Tôle : pression au collecteur, passe-haut 1,2 kHz, faible.

Micros (gains ⚙) :

| Micro | Échappement | Admission | Mécanique | Tôle |
|---|---|---|---|---|
| `rear` | 1 | 0,15 (passe-bas 800 Hz) | 0,10 (passe-bas 1,5 kHz) | 0 |
| `front` | 0,12 (passe-bas 600 Hz) | 0,55 | 0,3 (passe-bas 2 kHz) | 0,25 |
| `cabin` | 0,30 (passe-bas 250 Hz) | 0,35 (passe-bas 700 Hz) | 0,20 (passe-bas 900 Hz) | 0 |
| `chase` | 0,8 | 0,4 | 0,2 | 0,1 |

Stéréo : deux sorties d'échappement à gauche et à droite (±0,5, puissance constante) ; le reste au centre.
Lieu : `open` réflexion du sol (1,2 ms à gauche, 1,6 ms à droite, −7 dB, passe-bas 3,5 kHz) ; `garage` réflexions de 8 à 45 ms et queue de 0,6 s ; `tunnel` queue de 1,8 s. Petit réseau de retards à 4 lignes ⚙.
Niveau (v2, 2026-12-16 : une ligne d'origine est 20 à 35 dB sous un tube droit, ce qui ne tient pas dans la plage numérique sans loi de niveau) :
- `env` : racine de la moyenne glissante de `mix²` (voie milieu, en pascals, avant tout gain), attaque 60 ms, relâchement 300 ms ⚙.
- `gain = refGain·(refLevel/max(env, refLevel·10^(−50/20)))^dynamics`, lissé sur 20 ms. `sortie = gain·mix·volume`, passe-haut 12 Hz.
- Plafond : `gain ≤ 0.25/env` (−12 dBFS efficace, 3 dB au-dessus du tube droit de référence). Ce qui dépasse (collecteurs ouverts : 5,5 dB au-dessus du tube droit ; pression ajoutée au réglage) est ramené au plafond au lieu d'écrêter ; `spl_dB` garde le niveau physique.
- Limiteur de sécurité : transparent sous 0,8 ; au-dessus `0.8 + 0.2·tanh((|x| − 0.8)/0.2)`. Plus de `tanh` sur tout le signal. Il ne voit plus que les transitoires.
- `dynamics = 0` : rapports physiques entiers. `0.5` : tout écart en dB est divisé par deux. L'ordre des niveaux ne s'inverse jamais.
- Télémétrie `spl_dB = 20·log10(env/20 µPa)` : le niveau physique au micro, que la loi de niveau ne touche pas.
`ES.calibrate` : le moteur d'origine avec la variante `straight` (la plus forte), 60 % du régime maxi, plein gaz, `hold`, `rear`, `open`, `dynamics 0` ; 0,5 s d'attente puis 0,5 s de mesure. `refLevel` = rms de `mix` (Pa), `refGain = 0.18/refLevel` (−15 dBFS). Rend `{ refGain, refLevel }`.

## 14. Règles de dérivation (`buildConfig`)

Ce que le catalogue ne donne pas se déduit ici. `P_est` = puissance constructeur, sinon `55·Vd_litres` (atmo) ou `95·Vd_litres` kW. `N_pp` = régime de puissance maxi, sinon `0.85·redline`.

| Grandeur | Règle ⚙ |
|---|---|
| Bielle | `1.65·course` |
| Soupapes | 4 par cylindre : `Dvi = 0.37·B`, `Dve = 0.31·B` ; 2 par cylindre : `0.45·B`, `0.38·B` |
| Caractère de came `sc` | atmo : `clamp((N_pp − 5200)/3800, 0, 1)` ; suralimenté : ×0,6 ; diesel : 0 |
| Durées | admission `236 + 60·sc + cam.duration`, échappement `232 + 56·sc + cam.duration` (diesel : −14) |
| Axes | admission `112 − 8·sc − cam.overlap/2` après PMH, échappement `112 − 6·sc − cam.overlap/2` avant PMH |
| Ouvertures | `IVO = 360 + axe_i − durée_i/2`, `IVC = IVO + durée_i`, `EVO = 360 − axe_e − durée_e/2`, `EVC = EVO + durée_e` |
| Levée maxi | `(0.26 + 0.08·sc)·Dv·(1 + 0.5·cam.duration/240)` : une came plus longue lève plus |
| Soufflage `spec.breath` | multiplie la section efficace des soupapes (admission et échappement), défaut 1, bornes 0,5 à 1,6. Calé par moteur sur la puissance constructeur par `tools/fit-breath.js` (`data/breath.js`) : culasse et cames réelles sont inconnues, c'est le seul coefficient ajusté. Le réglage n'y touche pas. |
| Conduit d'admission | `L = clamp(0.30·6000/N_pp, 0.18, 0.50)`, `D = 0.80·sqrt(n_vi)·Dvi` |
| Plénum | `1.2·Vd` (atmo), `0.9·Vd` (suralimenté) |
| Papillon | `D = clamp(0.060·sqrt(P_est/150), 0.034, 0.105)` |
| Prise d'air | tuyau 0,45 m de `1.1·D_th` ; boîte `max(4 L, 3·Vd)` ; filtre `CdA = 1.5·A_tuyau` ; prise 0,30 m de `0.9·D_th` |
| Primaire, diamètre | `clamp(0.038·(Vd_cyl/0.0005)^0.4, 0.024, 0.056)` |
| Primaires `log` | `0.12 + 0.09·j`, `j` = rang du cylindre dans son banc depuis la sortie ; ×0,8 si turbo |
| Primaires `equal` | `clamp(0.62·6500/N_pp, 0.30, 0.95)`, dispersion ±1,5 % |
| Primaires `unequal` | 0,30 m ; puis la branche 0 fait 0,05 m et la branche 1 0,60 m avant la réunion en Y |
| Primaires `tri-y` | 4 en ligne : groupes [1,4] et [2,3], primaires 0,38 m, secondaires 0,30 m, Y |
| Groupes par défaut | en ligne : un groupe (6 en ligne : [1,2,3] et [4,5,6] réunis en Y à 0,3 m) ; V, à plat : un groupe par banc |
| Section de ligne | `0.17 cm²/kW·P_est` au total, ×1,2 en `sport` et `straight`, × `diameterScale²` ; diamètre borné à [35, 95] mm. Suralimenté, réglage de pression différent du moteur : `P_est × PR_réglage/PR_origine` (étape 2 : la ligne d'un I4 atmo de 110 kW laissait 28,5 kPa après la turbine et 71 kPa de pression pour 100 ; recalculée : 96). Changer la pression reconstruit donc la ligne. |
| Longueur collecteur-sortie | `front` 3,4 m, `mid` 1,3 m, `rear` 0,9 m |
| `stock` | tuyau 12 %, `cat` 0,55, tuyau 28 %, `resonator`, tuyau 30 %, `muffler chambered`, tuyau 12 % à 0,9 du diamètre, `tip` |
| `sport` | tuyau 15 %, `cat` 0,85, tuyau 55 %, `muffler absorptive`, tuyau 15 %, `tip` |
| `straight` | un tuyau de toute la longueur, `tip` |
| `open` | tuyau de collecteur 0,25 m, `tip`, par groupe |
| Réunion | `single` : Y à 15 % de la longueur ; `dual` : aucune ; `crossover` `x` ou `h` à 40 % |

Changer `layoutKey` change `fire` et `bank`, donc les groupes. Passer à `f4` met `headers` à `unequal` par défaut ; `i4` à `log`.

## 15. Cibles de contrôle (le lead les vérifie de son côté)

| Mesure | Plage attendue |
|---|---|
| Pression de fin de compression, entraîné, plein gaz, CR 10 | 17 à 22 bar |
| Pression maxi, atmo, plein gaz | 55 à 90 bar |
| PME au couple maxi, atmo | 10,5 à 13,5 bar |
| Remplissage au couple maxi, atmo | 0,82 à 1,05 |
| Température d'échappement, plein gaz | 950 à 1250 K |
| Pression au plénum, ralenti essence | 22 à 45 kPa (mesuré 2026-12-16 : 22 à 25 pour la plupart des moteurs du catalogue, 33 à 40 pour les grosses cames sans calage variable) |
| Résidus au ralenti, came douce | 8 à 20 % |
| Pression de bouffée au port d'échappement, plein gaz | 0,5 à 2,5 bar de crête |
| Coût, V8 atmo, 48 kHz | 6 µs par échantillon au plus |
| Sortie | finie, sans composante continue, crête ≤ 1 |

## 16. Véhicule et transmission (étape 1b, `loadMode: 'drive'`)

Une partie `src/core` de plus. Elle remplace le couple de charge du §7 : le moteur est couplé à l'auto par un couple d'embrayage, pas par un régime imposé. Pas de marche arrière, pas de pente, asphalte sec seulement.

États, intégrés à chaque échantillon : `ω_e` vilebrequin (déjà là), `ω_r` roues motrices, `v` auto (≥ 0), rapport, engagement d'embrayage `c` (0 à 1), minuterie de passage.

Grandeurs dérivées par `buildConfig` :
- Masse `m = mass_kg + 75` (conducteur). Rayon `R = 0.97·(jante_po·12.7 + largeur·série/100)/1000` m, lu dans `tire` (`'225/40R19'`).
- Démultiplication `i = ratios[rapport]·final`. Rendement `η` : 0,92 manuelle et double embrayage, 0,90 automatique, −0,03 en intégrale ⚙.
- Inertie des roues motrices `J_r` : 1,0 kg·m² par roue d'auto, 0,6 pour la roue arrière d'une moto ⚙. Roues non motrices : ajoutées à la masse, `J/R²`.
- Adhérence `μ` (crête longitudinale) : `street` 1,0 ; `sport` 1,3 ; `track` 1,45 ; `slick` 1,7 ⚙ (estimation : slick de course sec et chaud, aucune source mesurée retenue).

Équations :
- Embrayage, visqueux saturé (pas de commutation d'état) : `T_c = clamp(k_c·(ω_e − ω_r·i), ±c·T_cap)`, `T_cap = 1.6·couple nominal`, `k_c = 2·T_cap` N·m·s/rad ⚙.
- Moteur : `J·dω_e/dt = couple indiqué − frottement − T_c`. Le module véhicule prend `spec.inertia_kgm2` quand la fiche le donne, sinon la loi de `J` du §7.
- Roues motrices : `J_r·dω_r/dt = T_c·i·η − F_x·R` (sans `η` si `T_c < 0` : frein moteur).
- Pneu : glissement `κ = (ω_r·R − v)/max(v, 2 m/s)`, `F_x = F_max·clamp(κ/0.08, −1, 1)` ⚙.
- Limite `F_max`, avec report de charge (`L` empattement, `h` hauteur du centre de gravité, `a` part du poids à l'avant) : propulsion `μ·m·g·(1−a)/(1 − μ·h/L)` ; traction `μ·m·g·a/(1 + μ·h/L)` ; intégrale `μ·m·g`. Propulsion : jamais plus que `m·g·a·L/h` (roue avant qui décolle : c'est ce qui limite une moto).
- Appui (`downforce_m2` = Cz·S, 0 à 8, absent = 0) : `F_d = ½·ρ·Cz·S·v²`, réparti `aeroFront` à l'avant (absent = `a`). Il s'ajoute aux charges des essieux dans les limites ci-dessus : propulsion `μ·(m·g·(1−a) + F_d·(1−aeroFront))/(1 − μ·h/L)` et `(m·g·a + F_d·aeroFront)·L/h` ; traction `μ·(m·g·a + F_d·aeroFront)/(1 + μ·h/L)` ; intégrale `μ·(m·g + F_d)`. Freins : `frein·μ·(m·g + F_d)`. Aucune traînée en plus : `Cd` et `A` de la fiche portent déjà les ailerons.
- Auto : `m·dv/dt = F_x − ½·ρ·Cd·A·v² − Crr·m·g − frein·μ·m·g`, `ρ = 1.2`, `Crr = 0.013` ⚙ ; les résistances et le frein ne font jamais reculer. À l'arrêt, une roue motrice ne tourne que si son couple dépasse `(frein·μ·m·g + F_max)·R` : son frein et son pneu sur la route.

Départ :
- Manuelle et double embrayage : embrayage ouvert sous `ralenti·1.1` côté boîte ; au gaz, `c` est réglé (PI) pour tenir le moteur à `N_L = ralenti + 300 + pédale²·(0.45·redline − ralenti)` ⚙ jusqu'à ce que la boîte rattrape le moteur, puis fermé. Jamais de calage.
- Frein et gaz ensemble à l'arrêt : embrayage ouvert, moteur tenu à `N_L` par coupure d'allumage. Lâcher le frein lance l'auto.
- Pied levé (pédale < 2 %) pendant qu'un embrayage patine, moteur à plus de 1,03 fois le régime boîte : l'embrayage ne pousse plus la voiture jusqu'à ce que le moteur soit redescendu.
- Automatique, frein lâché pied au plancher (pédale ≥ 0,5, moteur > 1,2·ralenti, antipatinage ou launch control) : 0,6 s ⚙ durant, un plancher de régime part du régime au lâcher, suit le moteur s'il monte (0,97·régime ⚙) et descend de 10 % par 0,15 s ⚙. Sous ce plancher, le glissement est ignoré et l'intégrale du papillon s'ouvre (gain 10 ⚙) ; l'antipatinage ne retire jamais plus de 65 % ⚙ de la pédale, l'avance prend le reste. Les roues patinent environ 0,5 s (mesuré : test-v8 0,51 s, Hellcat avec induction 0,55 s), puis glissement < 0,25.
- Launch control (`launch: true`, seulement si `vehicle.launchControl` existe) : à l'arrêt, frein ≥ 0,5 ⚙ et pédale ≥ 0,9 ⚙, le moteur est tenu à `launchControl.rpm` (borné à [ralenti + 300, redline − 300]) par coupure d'allumage, roues tenues par le frein ; `launchActive` vaut vrai. Manuelle et double embrayage : embrayage ouvert ; au lâcher, le PI de départ vise ce régime au lieu de `N_L`, embrayage plafonné à l'adhérence. Automatique : départ frein-couple, convertisseur en charge ; le moteur monte à son régime de calage, coupé seulement au-dessus de `launchControl.rpm` ; au lâcher, le plancher de régime du point suivant. Antipatinage forcé jusqu'au premier passage ou à un lever de pédale (sous 0,5 ⚙).
- Automatique : convertisseur. `T_pompe = T_cap·(ω_e/ω_cal)²·(1 − sr⁴)`, `sr = ω_r·i/ω_e`, `ω_cal` = 2400 tr/min ⚙ ; couple de turbine `T_pompe·(1.8 − 0.8·sr/0.85)` pour `sr < 0.85`, sinon égal. Pontage (embrayage fermé) dès la 2e ou `sr > 0.9`. Il rampe au ralenti, frein lâché.

Passages (`shiftMode: 'auto'`) :
- Montée à `N_haut = ralenti + (redline − 150 − ralenti)·(0.35 + 0.65·pédale^0.7)` ⚙. Pas de montée si le rapport suivant ne peut pas tenir la vitesse (poussée estimée sous la résistance) : la boîte reste au rupteur plutôt que d'osciller. Poussée estimée : courbe à trois points tirée de `spec.rated` (couple maxi, couple à la puissance maxi, 90 % de celui-ci au régime maxi). Gaz lâché (pédale sous 5 %) : aucune montée, le rapport est tenu et le moteur retient (avant le 2026-12-16 la boîte montait jusqu'au dernier rapport en moins d'une seconde). Descente sous `N_bas = N_roue_libre + frein·(0.4·redline − N_roue_libre)` ⚙, `N_roue_libre = max(1.4·ralenti, 0.22·redline)` (`1.4·ralenti` vers la 1re), si le rapport plus court reste sous `0.85·redline` : au freinage la boîte rétrograde tôt, et on l'entend. Reprise : si le gaz passe au-dessus de 0,8, elle prend le rapport le plus court qui reste sous `0.9·redline`. 0,6 s au moins entre deux passages.
- `shiftMode: 'manual'` : la boîte suit `gearReq` ; un rapport qui dépasserait `redline` est refusé.
- Durée du passage ⚙ : manuelle 0,35 s sans poussée (gaz coupé, embrayage ouvert, puis refermé en 0,15 s ; à la montée, l'embrayage passe au plus le couple de l'accélération d'avant le passage pendant les 0,05 s du lever, puis au plus 0,1 g ⚙ de plus à la fermeture) ; automatique 0,25 s et double embrayage 0,09 s sous charge : l'embrayage du rapport suivant prend le couple, avance retirée de 20° (automatique) ou de 60° ⚙ (double embrayage : une coupure d'allumage à pleine admission claquait, +4 à 6 dB), pas de trou de poussée. Manuelle : gaz rendus en 0,12 s ⚙ après le passage, pied levé avant l'embrayage. Écarts retenus du module : `docs/rapports/vehicule.md`.
- Quickshifter (`gearbox.quickshift`, manuelle seulement, en `auto` comme en `manual`) : `'up'` monte sous gaz (pédale ≥ 5 %) embrayage fermé, gaz tenus, allumage coupé au moins 0,07 s ⚙ et jusqu'à ce que le moteur soit à ±1 % du rapport (au plus 0,4 s ⚙) ; le couple transmis est plafonné à celui qui garde l'accélération d'avant le passage. `'updown'` descend aussi embrayage fermé : coup de gaz du calculateur jusqu'à plein, intégrale 300 ⚙ pour ne pas ramper sous le frottement, traînée plafonnée comme ci-dessous, verrouillage seulement de −0,3 % à +1 % du régime cible. Avec `J_e` du catalogue (0,10 kg·m² sur une 1 L), la R1 met 0,20 à 0,26 s à monter, 0,20 s à descendre : c'est l'inertie qu'il faut ralentir ; avec 0,035 kg·m², 0,07 à 0,10 s.
- Descente : coup de gaz jusqu'au régime du rapport visé pour automatique et double embrayage ; manuelle : l'embrayage ramène le moteur.
- Descente en roue libre ou au freinage (automatique, double embrayage ; pédale sous 5 %, rapport visé au-dessus de 1,2·ralenti) : l'embrayage du rapport visé garde le couple roue d'avant le passage et ne pousse pas ; coup de gaz visé à 0,97 du régime cible, régime anticipé de 60 ms ⚙ ; coupure d'allumage dès que ce régime anticipé dépasse la cible (à moins de 15 % ⚙ : le noyau répond au gaz 15 à 20 ms tard et par bouffées), puis tant que le moteur est sur le rapport ; en roue libre, l'embrayage ne pousse jamais (le frottement moteur suit l'auto seule) ; fermeture en 0,1 s ⚙ à partir de −6 % ⚙, freinage ajouté plafonné à 0,05 g ⚙ et poussée à 0,03 g ⚙ jusqu'à la synchronisation (±1 %). Au freinage vers un rapport court, l'inertie du moteur vue aux roues (`J_e·i²/R²`) baisse la décélération établie : c'est un palier, pas un à-coup.

Calculateur, en plus du §8 :
- Antipatinage (`tcs`, vrai par défaut ; CONTRAT §4b) : un régulateur, pas un interrupteur. Avance retirée `300·(κ − 0.12)` ⚙ (au plus 30° ⚙, agit dans le cycle) ; intégrale du papillon `15·(κ − 0.12 + 0.08·dκ/dt)` ⚙ à au plus 6/s ⚙ à la fermeture, 18/s à l'ouverture. Tant que le pied est en bas, `pédale × pedalScale ≥ 0,03` ⚙ : jamais la coupure de décélération du noyau. Un embrayage qui patine sous charge (départ, passage) transmet au plus 0,98 ⚙ de ce que le pneu prend ; un départ arrivé à ce plafond démarre l'intégrale au papillon qui donne ce couple, puis le moteur (pas l'embrayage) tient `1,04·N_L` ; l'automatique tient de même le régime où la turbine atteint l'adhérence. Moteur suralimenté (`induction` non vide) : l'intégrale se rouvre deux fois moins vite ⚙ (9/s au plus), car la pression suit le papillon avec retard ; à la fermeture, rien ne change. Le launch control passe par cette boucle. Sans antipatinage, les roues patinent et le moteur monte au rupteur.
- Bride de vitesse (`limiter_kmh`) : PI sur le papillon. `tune.vehicle.limiter: false` la retire.

Chronos (`run`, CONTRAT §4), dans le noyau : armé à l'arrêt (sous 0,5 km/h) ou en rampage sans gaz (sous 10 km/h, pédale sous 5 %) ; départ au premier instant, armé, où pédale ≥ 0,2 et frein < 0,1 ; arrêt au retour sous 0,5 km/h, ou si la pédale retombe avant que l'auto bouge. Les résultats restent jusqu'au départ suivant ; `runReset` arrête l'auto et efface tout.

Hors v1 : bruits de roulement, de vent et de pneus ; autres sols ; boîte à variation continue ; marche arrière.

Cibles : sur un rapport fermé, `N = v·i/R` à ±2 % ; 0 à 100 km/h à ±15 % et vitesse maxi à ±7 % du constructeur sur les moteurs atmosphériques ; même course à ±10 % (0 à 100) et ±3 % (vitesse maxi) d'une intégration quasi statique de la courbe de couple du noyau (`tools/lib/quasistatic.js`).
