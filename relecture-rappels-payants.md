# Relecture – Rappels des modules payants (pilote)

Date de consultation des sources web : 2026-12-23.

Périmètre : seul le pilote `environnement-mobile / plateformes-os-mobiles` est rédigé et importé en brouillon. Les 28 autres modules payants restent en gabarit vide (`vide`) dans `donnees/rappels-a-rediger.md`.

Support du pilote : `sources-cours/Environnement mobile/DWMG1142_Séquence 4_Plateformes et Applications mobiles.pdf` (1 755 081 octets, 35 pages ; texte extrait avec `C:\Program Files\Git\mingw64\bin\pdftotext.exe -layout -enc UTF-8`).

## 1. Inventaire des sources des 29 modules payants

Vérification faite à partir du champ `sources` des 37 fichiers `.quiz.json`, en retirant les 8 modules offerts déjà en base (`introduction`, `decouverte-scratch`, `langage-javascript`, `introduction-html-css`, `presentation-reseaux`, `reseau-internet`, `introduction-mobile`, `introduction-technologies-mobiles`).

| Module | Sources citées | État |
|---|---|---|
| algorithmique / sous-programmes | seq2_algo.pdf | Présent |
| algorithmique / structures-controle | Sequence3-structure de controle.pdf, Introduction_à_l_Algorithmique.pptx | Présent |
| algorithmique / tableaux-structures | Sequence4-Tableau.pdf, seq3_algo.pdf | Présent |
| developpement-mobile / android-studio | Sequence 2 Prise de main de androide studio.pdf, ATELIER_ANDROID (1).pdf | Présent (le second est dans `sources-cours\Développement mobile\Mobile Devices\`) |
| developpement-mobile / hybrides-ionic | sequence 4.pdf | Présent |
| developpement-mobile / notions-android | sequence 3 notions essentielle dune application android.pdf | Présent |
| environnement-mobile / approches-developpement | DWMG1142_Séquence 5_Approches de développement pour les environnements mobiles.pdf | Présent |
| environnement-mobile / ide-mobile | DWMG1142_Séquence 6_Environnements de développement intégré pour le mobile.pdf | Présent |
| environnement-mobile / plateformes-os-mobiles | DWMG1142_Séquence 4_Plateformes et Applications mobiles.pdf | Présent (pilote, lisible) |
| html-css / caracteres-metadonnees | Séquence 3-JEUX DE CARACTERES, SYMBOLES ET METADONNEES EN HTML.pdf, TP 03 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent (nom de fichier avec espace final avant `.pdf`) |
| html-css / elements-attributs-html | Séquence 2-LES ELEMENTS ET ATTRIBUTS HTML.pdf, TP 02.pdf | Présent |
| html-css / elements-multimedias | Séquence 6-LES ELEMENTS MULTIMEDIAS EN HTML.pdf, TP 06 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| html-css / feuilles-de-style-css | Séquence 5- LES FEUILLES DE STYLE CSS.pdf, TP 05 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| html-css / formulaires | Séquence 9-FORMULAIRE HTML.pdf, TP 09 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| html-css / mise-en-page | Séquence 8- MISE EN PAGE HTML.pdf, TP 08 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| html-css / styles-couleurs | Séquence 4-LES STYLES ET COULEURS EN HTML.pdf, TP 04 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| html-css / tableaux-listes | Séquence 7 -Tableau et liste.pdf, TP 07 INTRODUCTION AUX LANGAGES HTML ET CSS.pdf | Présent |
| initiation-programmation / programmer-avec-scratch | Sequence2_Programmer avec Scratch2.pdf, TD_Séquence2.pdf | Présent |
| intro-web / langages-du-web | Séquence 5_Les langages du web.pdf | Présent |
| intro-web / noms-de-domaine | Séquence 6_Les noms de domaine.pdf, Séquence 1_Réseau informatique et internet.pdf (références) | Présent (fichier nommé `Séquence 1_Réseau informatiqe et internet.pdf`, faute de frappe) |
| intro-web / site-web-hebergement | Séquence 3_Site Web et hébergement.pdf | Présent |
| intro-web / web-client-serveur | Séquence 2_Le Web et le concept.pdf, Travaux Dirigés_2.pdf | Présent |
| intro-web / webmastering-metiers | Séquence 4_Le webmastering et les autres.pdf, Travaux Dirigés_4.pdf | Présent |
| javascript / javascript-navigateurs | Chapitre3.pdf | Présent |
| javascript / objets-tableaux-fonctions | Chapitre2.pdf, td2.pdf | Présent |
| reseau / aspects-mathematiques | Chapitre2-IntroductionAuxReseaux.pdf, Travaux-Pratiques2-1/2-2/2-3 | Présent (les trois TP séparés existent) |
| reseau / cablage-lan-wan | Chapitre3-InfrastructuresDesReseaux.pdf (diapos en images, lues par OCR), Travaux-Pratiques5-Introduction aux Reseaux.pdf | Présent ; diapos en images (OCR) |
| reseau / medias-reseau | Chapitre4-IntroductionAuxReseaux.pdf (diapos en images, lues par OCR), PriseEnMainPacketTracer.pdf, Travaux-Pratiques4 | Présent ; diapos en images (OCR) |
| reseau / notions-de-base | Chapitre3-IntroductionAuxReseaux.pdf (diapos en images, lues par OCR), Travaux-Pratiques3-1, Travaux-Pratiques3-2 | Présent ; diapos en images (OCR) |

Aucun des 29 modules payants n'a de source citée absente. Deux écarts de nom de fichier sont à connaître (faute de frappe `informatiqe`, espace final avant `.pdf`). Un fichier non référencé est vide : `sources-cours\initiation à la programation\Chapitre 2- Programmer avec Scratch2  P13 STN.pdf` (0 octet). Trois modules `reseau` signalent des diapos en images lues par OCR dans leur champ `sources`.

## 2. Corrections et mises à jour du pilote (traçabilité)

Sources web consultées le 2026-12-23. Aucune adresse web n'apparaît dans le texte étudiant.

| Affirmation corrigée | Extrait du support (page) | Correction retenue | Source officielle | Confiance |
|---|---|---|---|---|
| « Android sur près de 9 smartphones sur 10 » | p. 4 : « Android et iOS règnent », « Android sur près de 9 smartphones sur 10 », « Windows fait naufrage » (lien IDC, données 2014) | Chiffre de 2014 obsolète, non repris ; Android reste le système le plus expédié, sa part a reculé tandis qu'iOS progressait et d'autres systèmes sont apparus ; distinguer expéditions (IDC) et trafic web (StatCounter) | `https://www.idc.com/tech-market-trends/smartphone-market-share/quarterly-market-share/`, `https://gs.statcounter.com/faq` | Élevée sur la tendance ; aucun chiffre actuel précis repris |
| Android, iOS, Windows Phone et BlackBerry OS comme principales plateformes encore actives | p. 5, p. 8, p. 29 | Windows 10 Mobile fin de support le 14 janvier 2020 ; services legacy BlackBerry arrêtés le 4 janvier 2022 et plus de smartphones BlackBerry ; Android et iOS dominent | `https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/what-does-it-mean-if-windows-isn-t-supported`, `https://www.blackberry.com/en/secure-communications/support/end-of-life` | Élevée |
| Windows Phone : « seules des mises à jour de sécurité seront développées » (9 octobre 2017) | p. 8 | L'annonce de 2017 est historiquement exacte, mais le support a pris fin en janvier 2020 | `https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/what-does-it-mean-if-windows-isn-t-supported` | Élevée |
| BlackBerry OS : « en maintenance seulement » | p. 8, p. 29 | Services des anciens systèmes arrêtés le 4 janvier 2022 ; entreprise recentrée sur les logiciels | `https://www.blackberry.com/en/secure-communications/support/end-of-life` | Élevée |
| Magasin d'Android « Android Market » | p. 8, p. 29 | Renommé Google Play le 6 mars 2012 | `https://android.googleblog.com/2012/03/introducing-google-play-all-your.html` | Élevée |
| « plus d'un milliard de dispositifs » (citation android.com de 2014) | p. 9 | Google annonce plus de 3 milliards d'appareils Android actifs dans le monde (2023, 2025) | `https://blog.google/products-and-platforms/platforms/android/android-updates-io-2023/`, `https://blog.google/products-and-platforms/platforms/android/the-android-show-io-2025/` | Élevée |
| Environnement de développement Android « basé sur le langage Java » | p. 11, p. 27 | Java reste pris en charge ; Kotlin recommandé pour les nouvelles applications (« Kotlin-first », 2019) et langage par défaut dans Android Studio | `https://developer.android.com/kotlin/first?authuser=4` | Élevée |
| « L'évolution d'Android est sous la responsabilité de l'Open Handset Alliance » | p. 12 | OHA consortium dirigé par Google à l'origine du projet ; développement et maintenance d'AOSP pilotés par Google | `https://source.android.com/docs/setup/about` | Élevée |
| Nougat 7.0 présenté comme dernière version | p. 15 (diapo en image), confirmé par `envmob-os-td-09` | Android a continué d'évoluer ; la liste des versions à jour est dans la documentation AOSP ; Marshmallow 6.0 et Nougat 7.0 restent exacts historiquement | `https://source.android.com/docs/setup/reference/build-numbers` | Élevée |
| Architecture du framework en 5 couches avec « librairies de classe » et « runtime d'exécution Android » séparés | p. 16, p. 17 (schéma en image) | Architecture AOSP actuelle : bibliothèques et démons natifs, HAL, Android Runtime (ART), services système et framework, sous les applications ; noyau Linux à la base | `https://source.android.com/docs/core/architecture?authuser=00` | Élevée |
| « 25 € à vie » (Play Store) et « 100 € par an » (iOS) | p. 19, p. 27 | Inscription Google Play : 25 dollars US une seule fois ; Apple Developer Program : 99 dollars US par an (ou devise locale) | `https://support.google.com/googleplay/android-developer/answer/6112435?hl=en`, `https://developer.apple.com/programs/whats-included/`, `https://developer.apple.com/programs/enroll/`, `https://developer.apple.com/help/account/membership/program-enrollment/` | Élevée |
| Swift présenté comme simple langage arrivé en 2014 aux côtés d'Objective-C | p. 21 | Swift est le langage privilégié sur les plateformes Apple ; Objective-C reste pris en charge ; Swift annoncé à la WWDC 2014 et ouvert en 2015 | `https://developer.apple.com/swift/get-started/`, `https://developer.apple.com/news/?id=09082014b` | Élevée |
| « La dernière version de MacOS est généralement indispensable » | p. 21 | Xcode n'existe que sur Mac ; chaque version de Xcode impose une version minimale de macOS, pas forcément la dernière disponible | `https://developer.apple.com/xcode/system-requirements/` | Élevée |
| « Windows Phone Store » parmi les moyens de distribution | p. 23 | Plus de distribution active depuis la fin du support Windows Phone en 2020 ; les deux grands magasins sont App Store et Google Play | `https://support.microsoft.com/en-us/windows/deployment/updates-lifecycle/what-does-it-mean-if-windows-isn-t-supported` | Élevée |
| « Le nombre de téléchargements... environ 2,52 milliards de dollars US » (2009) | p. 24 | Unité incohérente (des dollars pour un nombre de téléchargements) ; l'ensemble des chiffres 2009-2016 est dépassé et non repris comme actuel | Contrôle interne du support (aucune source externe pour une valeur corrigée) | Élevée sur l'incohérence ; valeur exacte non vérifiée |
| « Applications vérifiées, contenant moins de virus que les applications Android » | p. 27 | Comparaison de virus non vérifiée, non reprise ; fait vérifié : revue des applications soumises à l'App Store (App Review) | `https://developer.apple.com/app-store/review/guidelines/` | Élevée pour la revue ; comparaison non vérifiée |
| « IDE : Android Studio / Eclipse / NetBeans » et « Langage : HTML5/CSS3/JavaScript ou Java » | p. 27 | Android Studio est l'IDE officiel ; Kotlin est recommandé pour les nouvelles applications, Java restant pris en charge | `https://developer.android.com/kotlin/first?authuser=4` | Élevée |
| « Compatible uniquement avec la marque Lumia » | p. 27 | Samsung, HTC, LG et Dell ont aussi commercialisé des Windows Phone ; Lumia était la gamme la plus connue ; plateforme arrêtée depuis 2020 | `https://learn.microsoft.com/en-us/archive/blogs/jaimer/windows-phones-hardware-reviews` | Élevée |
| « StarCounter » et « première fois que le système de Microsoft est dépassé par un OS concurrent » | p. 28 | Nom correct : StatCounter ; mesure des pages vues / du trafic web, pas le nombre d'ordinateurs ou de systèmes installés ; la comparaison avec Microsoft porte sur le trafic web des ordinateurs, pas sur les smartphones | `https://gs.statcounter.com/faq` | Élevée |

## 3. Points « à vérifier » (formulations neutres, sans chiffre inventé)

- p. 20 : « Le système d'exploitation occupe au maximum 3 Go de la capacité mémoire totale de l'appareil » → remplacé par « la place occupée varie selon l'appareil et la version ». Non confirmé par une documentation officielle Apple.
- p. 21 : « 2.2 millions d'applications », « 140 milliards de téléchargements », « deux tiers des applications gratuites » → chiffres de 2014 non repris comme valeurs actuelles. Non vérifiés.
- p. 22 : « BaseBand », « BootLoader », « Firmware » et « SeckPack » → repris comme vocabulaire du cours avec un encadré `⚠️ Attention`. Aucune documentation officielle Apple ne définit un « SeckPack » ; la source communautaire `https://www.theiphonewiki.com/wiki/Secpack` (consultée le 2026-12-23, non officielle) décrit « secpack » comme un bloc de sécurité du baseband des premiers iPhone (S-Gold 2, fichiers `fls`/`eep`), ce qui ne valide pas la définition du support.
- p. 24 : « 6,8 milliards de dollars » (2010), « 90 milliards de nouvelles applications » et « 35 milliards de dollars de revenus » (2016, App Annie) → cités explicitement comme chiffres historiques du support ; article du Monde non consulté, non vérifiés de façon indépendante.
- p. 27 : comparaison du nombre de virus iOS/Android → non vérifiée, voir section 2.

## 4. Parties du support peu lisibles ou erreurs de diapo

- p. 10 : image Wikipedia « Android » ; p. 15 : diapo « Évolution des versions » (image) ; p. 17 : schéma de l'architecture Android (image) ; p. 18 : « Platform usage » (image) ; p. 25 et p. 26 : graphiques Statista sur le nombre d'applications (images, valeurs non extractibles).
- p. 26 : le lien Statista affiché pour le graphique « App Store » pointe vers la statistique Google Play (erreur du PDF, non reproduite dans le texte étudiant).
- Le rappel s'appuie sur le texte lisible des pages 2-9, 11-12, 14, 16, 19-24, 27-30 et sur le TD (`envmob-os-td-09`) pour la liste historique des versions de la diapo p. 15.

## 5. Conflits quiz / TD du pilote

Questions dont la réponse attendue ou l'explication contredit une correction ou une mise à jour (le quiz et le TD n'ont pas été modifiés, conformément à la consigne) :

`public/quiz-contenu/content/environnement-mobile/plateformes-os-mobiles.quiz.json`
- `envmob-os-05` : « Android équipe près de 9 smartphones sur 10 » → section 2, ligne 1.
- `envmob-os-07` : « environnement de développement basé sur Java » → section 2, ligne 7.
- `envmob-os-09` : « L'Open Handset Alliance (OHA) » responsable de l'évolution d'Android → section 2, ligne 8.
- `envmob-os-10` : « 25 € à vie pour Android, 100 € par an pour iOS » → section 2, ligne 11.
- `envmob-os-11` : explication « la dernière version de macOS est généralement indispensable » → section 2, ligne 13 (la réponse « un Mac » reste exacte).
- `envmob-os-19` : « licence à 25 € à vie » et explication « licence de 100 € par an » → section 2, ligne 11 (le choix Android depuis Windows reste valable).
- `envmob-os-20` : « seules des mises à jour de sécurité » → section 2, lignes 2-3 (l'annonce du 9 octobre 2017 est historiquement exacte, la situation actuelle a changé).
- Sans contradiction directe : `envmob-os-01`, `envmob-os-02`, `envmob-os-03`, `envmob-os-04`, `envmob-os-06`, `envmob-os-08`, `envmob-os-12`, `envmob-os-13`, `envmob-os-14`, `envmob-os-15`, `envmob-os-16`, `envmob-os-17`. `envmob-os-18` porte sur « SeckPack » (point « à vérifier », section 3).

`public/quiz-contenu/content/environnement-mobile/plateformes-os-mobiles.td.json`
- `envmob-os-td-05` : « près de 9 smartphones sur 10 », « OS en maintenance seulement » → section 2, lignes 1 et 4.
- `envmob-os-td-06` : « compatibilité limitée à la marque Lumia » → section 2, ligne 18 (une `attention` signale déjà que l'article ZDNet n'a pas été consulté).
- `envmob-os-td-07` : « Windows Phone Store » → section 2, ligne 14.
- `envmob-os-td-08` : « Son évolution est gérée par l'Open Handset Alliance (OHA) » → section 2, ligne 8.
- `envmob-os-td-09` : « Nougat, Android 7.0 » comme dernière version → section 2, ligne 9 (une `attention` signale déjà que le support date de 2017).
- `envmob-os-td-11` : « moins de virus », « 100 €/an », « 25 € à vie », « Android Studio / Eclipse / NetBeans », « compatible uniquement avec la marque Lumia » → section 2, lignes 11, 16, 17 et 18.
- `envmob-os-td-12` : « 25 € à vie » → section 2, ligne 11.
- `envmob-os-td-13` : « environnement de développement basé sur Java » → section 2, ligne 7.
- Sans contradiction directe : `envmob-os-td-01`, `envmob-os-td-02`, `envmob-os-td-03`, `envmob-os-td-04`, `envmob-os-td-10`.

## 6. Import et visibilité

- `npm run init-contenu` : 8 matières, 37 modules (8 offerts), 3 offres.
- `npm run importer-rappels` : `Rappels : 1 importés, 8 déjà présents sur 9 fiches trouvées.` Le pilote est enregistré dans `rappels` (27 029 caractères HTML, UTF-8 sans BOM).
- `npm run importer-contenu` : `Rappels : 9 déjà en base (inchangés), 28 gabarits vides.` La ligne `contenus` du pilote reste `statut = 'vide'` car `scripts/importer-contenu.js:300` n'insère que si la ligne n'existe pas (`INSERT OR IGNORE`) ; aucun statut n'a été modifié à la main.
- `npm test` : 83 tests, 0 échec.
- Vérification `routes/rappels.js:33` (`estPublie`) : le pilote n'a pas `statut = 'publie'`, donc `accessible = false` avec « Ce rappel n'est pas encore publié. » pour tout compte étudiant. `services/suivi-contenu.js:16` (`estComplet`) renvoie `true` : l'administrateur peut donc le publier depuis `admin.html` après relecture.
