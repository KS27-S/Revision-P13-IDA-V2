# Base de données de la plateforme IDA P13

Ce document décrit la vraie base SQLite utilisée par le site : `donnees/revision-p13.db`.
Il sert à comprendre **ce qui est enregistré**, **où se trouve la progression** et
**comment protéger les données** (migrations, sauvegardes, restauration).

## 1. Audit de la base actuelle

La base contient 16 tables (plus la table interne `sqlite_sequence` que SQLite crée
tout seul pour les colonnes `INTEGER PRIMARY KEY AUTOINCREMENT`), 6 index explicites
et les index uniques automatiques créés par les contraintes `UNIQUE`.

### Comptes et sécurité

| Table | Rôle en une phrase |
| --- | --- |
| `users` | Un compte par numéro WhatsApp : pseudo, empreinte du mot de passe, statut d'inscription et rôle (étudiant ou admin). |
| `verification_codes` | Les codes WhatsApp envoyés à l'inscription, gardés sous forme d'empreinte avec leur date d'expiration et le nombre d'essais. |
| `tentatives_connexion` | Les compteurs d'échecs de connexion par adresse IP et par numéro, pour bloquer les robots. |
| `sessions` | Les sessions ouvertes côté serveur ; le cookie du navigateur ne contient qu'un identifiant aléatoire. |

#### Colonnes détaillées

**`users`** — un compte par étudiant ou administrateur.
- `id` : identifiant unique du compte, utilisé comme référence par toutes les autres tables de suivi.
- `pseudo` : nom choisi à l'inscription, affiché dans l'interface (et plus tard dans le classement).
- `whatsapp` : numéro de téléphone normalisé `+221...`, unique : c'est l'identifiant de connexion.
- `mot_de_passe_hache` : empreinte bcrypt du mot de passe ; le mot de passe en clair n'est jamais stocké.
- `statut` : `'en_attente'`, `'valide'` ou `'refuse'` ; décision prise à la main par l'administrateur.
- `role` : `'etudiant'` ou `'admin'` ; l'admin a un accès complet et n'est pas soumis au déblocage.
- `date_creation` : date d'inscription (format SQLite `AAAA-MM-JJ HH:MM:SS`, UTC).

**`verification_codes`** — vérification du numéro WhatsApp.
- `id` : identifiant du code.
- `utilisateur_id` : compte auquel appartient le code (`ON DELETE CASCADE`).
- `code_hache` : empreinte du code à 6 chiffres, jamais le code en clair.
- `expire_le` : date d'expiration en millisecondes (comparée à `Date.now()`).
- `tentatives` : nombre de mauvais codes saisis pour ce code.
- `utilise` : `0` ou `1`, indique si le code a déjà servi.
- `date_creation` : date d'envoi du code.

**`tentatives_connexion`** — limitation des essais de connexion.
- `cle` : clé composée « adresse IP + numéro ».
- `tentatives` : nombre d'échecs comptés pour cette clé.
- `bloque_jusqu_a` : date de fin du blocage en millisecondes.

**`sessions`** — sessions serveur (voir `db/sessions.js`).
- `sid` : identifiant aléatoire du cookie.
- `donnees` : contenu JSON de la session (contient `utilisateurId`).
- `expire_le` : date d'expiration en millisecondes.

### Catalogue pédagogique et abonnements

| Table | Rôle en une phrase |
| --- | --- |
| `matieres` | Les 8 matières de la promotion IDA P13, avec leur ordre d'affichage. |
| `modules` | Les 37 modules, chacun rattaché à une matière, avec son ordre et son drapeau « offert ». |
| `rappels` | Le texte HTML de chaque fiche de cours de rappel (une fiche par module). |
| `offres` | Les 3 offres payantes (500, 1 000 et 2 000 F par mois) et ce que chacune inclut. |
| `abonnements` | L'historique des abonnements d'un étudiant : périodes, statut et référence de paiement. |

#### Colonnes détaillées

**`matieres`**
- `id` : identifiant de la matière.
- `slug` : nom court utilisé dans les URL (unique).
- `nom` : nom affiché de la matière.
- `ordre_affichage` : position de la carte sur la page de révision.

**`modules`**
- `id` : identifiant du module.
- `matiere_id` : matière parente (`ON DELETE CASCADE`).
- `slug` : nom court du module, unique à l'intérieur d'une matière.
- `titre` : titre affiché du module.
- `ordre_affichage` : position du module dans sa matière ; sert au déblocage un par un.
- `offert` : `1` pour le premier module de chaque matière (8 modules offerts sur 37), `0` sinon.

**`rappels`**
- `id` : identifiant de la fiche.
- `module_id` : module auquel appartient la fiche (unique, `ON DELETE CASCADE`).
- `titre` : titre de la fiche de cours.
- `contenu_html` : texte HTML de la fiche, protégé par le serveur (jamais dans le HTML public).
- `date_creation` : date d'import de la fiche.

**`offres`**
- `id` : identifiant de l'offre.
- `slug` : nom court unique de l'offre.
- `nom` : libellé affiché.
- `prix_fcfa` : prix mensuel en FCFA.
- `duree_mois` : durée en mois (1 par défaut).
- `inclut_quiz` : `1` si l'offre donne accès aux quiz.
- `inclut_rappel` : `1` si l'offre donne accès aux rappels de cours.
- `inclut_td` : `1` si l'offre donne accès aux TD.
- `messages_ia_par_jour` : quota quotidien de l'assistant IA (10 ou 50).

**`abonnements`**
- `id` : identifiant de la ligne d'abonnement.
- `utilisateur_id` : étudiant abonné (`ON DELETE CASCADE`).
- `offre_id` : offre choisie.
- `date_debut` : début de la période.
- `date_fin` : fin de la période.
- `statut` : `'actif'`, `'expire'` ou `'remplace'` ; conserver toutes les versions permet de garder l'historique.
- `reference_paiement` : référence du paiement Wave vérifié par l'admin (facultative).
- `date_creation` : date d'enregistrement de la ligne.

### Contenu pédagogique (quiz et TD)

| Table | Rôle en une phrase |
| --- | --- |
| `contenus` | Le statut éditorial (`vide`, `brouillon`, `publie`) de chaque type de contenu pour chaque module, et son verrouillage. |
| `quiz` | Les métadonnées du quiz importé d'un module (titre, sources, empreinte du fichier). |
| `questions_quiz` | Les 20 questions d'un quiz, avec choix, bonne réponse et explication gardés côté serveur. |
| `td` | Les métadonnées du TD importé d'un module (titre, empreinte du fichier). |
| `exercices_td` | Les exercices d'un TD dans leur format JSON d'origine (énoncé, indices, solution). |

#### Colonnes détaillées

**`contenus`** — une ligne par module et par type (`rappel`, `quiz`, `td`).
- `id` : identifiant de la ligne de suivi.
- `module_id` : module concerné (`ON DELETE CASCADE`).
- `type` : `'rappel'`, `'quiz'` ou `'td'`.
- `statut` : `'vide'`, `'brouillon'` ou `'publie'` ; seul `'publie'` autorise l'accès étudiant.
- `verrouille` : `1` si l'admin a verrouillé la ligne pour empêcher l'import de l'écraser.
- `source_hash` : empreinte du fichier source, pour détecter les changements à l'import.
- `date_maj` : date de dernière mise à jour.

**`quiz`**
- `id` : identifiant du quiz.
- `module_id` : module auquel il appartient (unique, `ON DELETE CASCADE`).
- `titre` : titre du quiz.
- `sources_json` : liste des fichiers sources, gardée pour information.
- `source_hash` : empreinte du contenu importé.
- `date_creation`, `date_modification` : dates de création et de dernière modification.

**`questions_quiz`**
- `id` : identifiant de la question.
- `quiz_id` : quiz auquel elle appartient (`ON DELETE CASCADE`).
- `question_ref` : identifiant d'origine de la question, unique dans le quiz.
- `niveau` : `'facile'`, `'moyen'` ou `'difficile'`.
- `enonce` : texte de la question.
- `choix_json` : tableau JSON des 4 choix.
- `reponse_index` : position (0 à 3) de la bonne réponse dans `choix_json`.
- `explication` : explication renvoyée après la correction.
- `code_source` : extrait de code éventuel affiché avec l'énoncé.
- `ordre_original` : position d'origine dans le fichier importé.

**`td`**
- `id` : identifiant du TD.
- `module_id` : module auquel il appartient (unique, `ON DELETE CASCADE`).
- `titre` : titre du TD.
- `source_hash` : empreinte du contenu importé.
- `date_creation`, `date_modification` : dates de création et de dernière modification.

**`exercices_td`**
- `id` : identifiant de l'exercice.
- `td_id` : TD auquel il appartient (`ON DELETE CASCADE`).
- `exercice_ref` : identifiant d'origine de l'exercice, unique dans le TD.
- `type` : type d'exercice.
- `donnees_json` : exercice complet en JSON (énoncé simplifié, indices, solution, explication).
- `ordre_original` : position d'origine dans le fichier importé.

### Progression des étudiants

| Table | Rôle en une phrase |
| --- | --- |
| `tentatives_quiz` | Chaque tentative de quiz d'un étudiant : ordre mélangé des questions, réponses, correction, score, réussite et validation du module. |
| `rendus_td` | Chaque travail rendu par un étudiant pour un exercice de TD, avec son statut de validation. |

#### Colonnes détaillées

**`tentatives_quiz`** — l'historique des tentatives est la source de vérité pour la progression quiz.
- `id` : identifiant de la tentative.
- `utilisateur_id` : étudiant qui a passé le quiz (`ON DELETE CASCADE`).
- `module_id` : module du quiz (`ON DELETE CASCADE`).
- `cycle` : `1` pour les 3 premières tentatives, puis `2`, `3`… après chaque attente de 12 h.
- `numero_tentative` : numéro d'ordre de la tentative pour ce couple étudiant/module (unique avec `utilisateur_id` et `module_id`).
- `questions_json` : ordre mélangé des questions et des options, sans les bonnes réponses.
- `reponses_json` : positions choisies par l'étudiant, remplies à la soumission.
- `correction_json` : détail de la correction, rempli à la soumission.
- `score` : nombre de bonnes réponses sur `total`, `NULL` tant que la tentative n'est pas corrigée.
- `total` : nombre total de questions (20).
- `reussi` : `1` si le score atteint 14/20 (70 %), `0` sinon, `NULL` avant correction.
- `valide_module` : `1` si le meilleur score atteint au moins 10/20 (50 %), ce qui débloque le module suivant.
- `date_debut` : date de démarrage de la tentative.
- `date_fin` : date de soumission (texte UTC).
- `date_fin_ms` : date de soumission en millisecondes, pour calculer l'attente de 12 h.

**`rendus_td`** — l'historique des dépôts de TD.
- `id` : identifiant du rendu.
- `utilisateur_id` : étudiant qui a rendu le travail (`ON DELETE CASCADE`).
- `module_id` : module du TD (`ON DELETE CASCADE`).
- `exercice_ref` : référence de l'exercice dans le TD.
- `contenu` : texte ou code collé par l'étudiant.
- `date_envoi` : date du dépôt.
- `statut_validation` : `'non_evalue'`, `'accepte'` ou `'refuse'` ; un rendu `'refuse'` ne compte pas comme validé.
- `message_validation` : court message d'aide laissé lors de la validation (prévu pour la vérification IA).

### Index explicites

| Index | Table et colonnes | Pourquoi |
| --- | --- | --- |
| `index_codes_utilisateur` | `verification_codes(utilisateur_id)` | Retrouver vite les codes d'un compte. |
| `index_sessions_expiration` | `sessions(expire_le)` | Supprimer rapidement les sessions expirées. |
| `index_abonnements_utilisateur` | `abonnements(utilisateur_id)` | Retrouver les abonnements d'un étudiant. |
| `index_abonnements_statut` | `abonnements(statut)` | Lister les abonnements actifs ou expirés. |
| `index_tentatives_utilisateur_module` | `tentatives_quiz(utilisateur_id, module_id)` | Lire les tentatives d'un étudiant pour un module (contrôle du quota). |
| `index_rendus_utilisateur_module` | `rendus_td(utilisateur_id, module_id)` | Savoir si un étudiant a rendu un TD pour un module. |

### Où se trouve la progression aujourd'hui ?

Toute la progression est **déduite** de deux tables, sans copie stockée ailleurs :

1. **`tentatives_quiz`** : le meilleur score donne le seuil de réussite (14/20 pour « réussi »,
   10/20 pour « module validé » qui débloque le module suivant), et le nombre de lignes donne
   le nombre de tentatives utilisées (3, puis 2 après 12 h d'attente).
2. **`rendus_td`** : un dépôt non refusé (`statut_validation` dans `'non_evalue'` ou
   `'accepte'`) compte comme TD validé.

Les règles de calcul vivent dans `services/progression.js` (déblocage),
`services/tentatives.js` (quota de tentatives) et `services/progression-matieres.js`
(résumé affiché sur les cartes). La publication (`contenus.statut = 'publie'`) et l'accès par
offre (`abonnements` + `offres`) sont toujours vérifiés avant de compter un contenu.

Il n'existait **aucune trace de lecture des rappels de cours** dans cette base initiale :
c'est pourquoi la migration ajoute la table `rappels_lus`.

## 2. Schéma de référence et création d'une base vide

Le fichier `db/schema.sql` est le schéma complet et commenté de la base (tables, clés
étrangères, contraintes `UNIQUE` et `CHECK`, index, vues). Il est versionné dans Git.
La base réelle `donnees/revision-p13.db` n'est **jamais** versionnée (voir section 6).

Pour créer une base **vide** à partir de ce schéma :

```bash
npm run init-bd
```

La commande **refuse d'écraser** une base déjà présente : si le fichier cible existe,
elle s'arrête avec un message et ne touche à rien. Pour choisir un autre emplacement :

```bash
DB_PATH=./donnees/essai.db npm run init-bd
```

## 3. Migrations et intégrité

Le site réutilise le mécanisme déjà présent : `db/connexion.js` lit `db/schema.sql` à
chaque démarrage avec `CREATE ... IF NOT EXISTS`, ce qui crée les objets manquants sans
effacer les données. Un mécanisme de migration complète ce socle dans `db/migrations.js` :

- `PRAGMA foreign_keys = ON` est activé à **chaque** connexion ;
- avant toute modification de la base existante, une **sauvegarde automatique** datée est
  écrite dans `sauvegardes-bd/` via `VACUUM INTO` (copie cohérente, même en mode WAL) ;
- les migrations sont enregistrées dans la table `migrations_appliquees` pour ne s'exécuter
  qu'une seule fois ;
- la contrainte `CHECK` sur le score des tentatives est ajoutée par reconstruction de la
  table `tentatives_quiz` **sans perte de lignes** (SQLite ne permet pas d'ajouter un
  `CHECK` à une table existante autrement), suivie d'un `PRAGMA foreign_key_check`.

Garanties d'intégrité vérifiées :
- `UNIQUE (utilisateur_id, module_id, numero_tentative)` : pas deux fois la même tentative
  numérotée pour un étudiant et un module ;
- `CHECK (score IS NULL OR (score >= 0 AND score <= total))` et `CHECK (total = 20)` :
  un score reste entre 0 et le maximum ;
- clés étrangères avec `ON DELETE CASCADE` vers `users` et `modules` : toute la progression
  (tentatives, rendus, rappels lus, abonnements, codes) disparaît avec le compte ;
- index sur `(utilisateur_id, module_id)` pour les tentatives, les rendus et les rappels lus ;
- le démarrage d'une tentative se fait dans une **transaction `BEGIN IMMEDIATE`** qui relit
  le nombre de tentatives restantes avant d'insérer, pour que deux onglets simultanés ne
  contournent pas la limite de 3 puis 2 tentatives.

### Suppression d'un étudiant

`DELETE /api/admin/etudiants/:id` (réservé à l'admin) supprime le compte dans une
transaction : grâce aux clés étrangères `ON DELETE CASCADE`, les codes WhatsApp,
abonnements, tentatives de quiz, rendus de TD et ouvertures de rappels partent
automatiquement, sans ligne orpheline. Les comptes `role = 'admin'` sont protégés.
La réponse indique le nombre de lignes supprimées dans chaque table pour permettre
une vérification.

## 4. Ouverture des rappels

La table `rappels_lus` enregistre, pour chaque couple `(utilisateur_id, module_id)`, la
**première** et la **dernière** ouverture d'une fiche de rappel (une seule ligne grâce à
`UNIQUE`). Les ouvertures sont enregistrées par `POST /api/rappels/:id/ouverture` et lors
de la lecture de la fiche avec `GET /api/rappels/:id`. Ces deux routes sont protégées comme
le reste : compte connecté et validé, accès autorisé par l'offre/l'abonnement, contenu publié.

**Effet sur le déblocage : aucun.** Le cahier des charges évoque des points pour un
« rappel de cours terminé » (barème à définir, hors de cette étape) et une définition de
« terminé » à clarifier (lecture jusqu'au bout avec temps minimum, ou mini-contrôle).
En l'absence de règle confirmée pour la lecture, on se limite à enregistrer les dates
d'ouverture, sans points ni déblocage : le déblocage reste fondé uniquement sur la
validation du quiz du module précédent.

## 5. Vues SQL de progression

Les vues ne stockent **aucune donnée en double** : elles calculent à la volée à partir des
tables réelles.

- `v_progression_modules` : une ligne par couple étudiant/module avec le rappel ouvert,
  le quiz publié/réussi, le meilleur score, le nombre de tentatives, le TD publié/validé,
  le meilleur score du TD (encore `NULL` : aucune note de TD n'existe dans ce moteur) et
  la date de dernière activité. Le contenu non publié est exclu de tous les comptes.
- `v_progression_matieres` : agrégation par étudiant et matière (totaux publiés, quiz
  réussis, TD validés, meilleur score, dernière activité).

`GET /api/progression` lit ces deux vues ; le JSON renvoyé aux cartes reste identique à
celui d'avant la migration.

## 6. Sauvegardes, export SQL et restauration

Les fichiers sont écrits dans `sauvegardes-bd/` (ignoré par Git, tout comme `donnees/`).
Seuls les **14 derniers groupes** de sauvegardes sont conservés.

### Créer une sauvegarde

```bash
npm run sauvegarde-bd
```

Utilise l'API de sauvegarde de SQLite (`db.backup()`), sûre même quand le serveur tourne :
elle produit le même horodatage en **deux fichiers** dans `sauvegardes-bd/` :
`AAAA-MM-DD_HHhMMmSSs.db` (copie complète) et `AAAA-MM-DD_HHhMMmSSs.sql` (export lisible
contenant le schéma : tables, index, vues, et toutes les données en instructions `INSERT`,
encodé en UTF-8 sans BOM).

```bash
npm run exporter-sql
```

Produit uniquement l'export `.sql` lisible, sans la copie `.db`.

### Restaurer pas à pas

1. **Arrêter le serveur** pour éviter qu'il ne réécrive la base pendant la copie :
   `Ctrl+C` dans le terminal où tourne `npm start`.
2. **Garder une copie de la base actuelle** avant de la remplacer (par exemple
   `npm run sauvegarde-bd`, puis copier le fichier produit ailleurs).
3. **Choisir la sauvegarde** à restaurer dans `sauvegardes-bd/` (par exemple
   `sauvegardes-bd/2026-12-23_14h30m00s.db`).
4. **Copier la sauvegarde à la place de la base** :
   - Windows (PowerShell) :
     `Copy-Item -LiteralPath "sauvegardes-bd/2026-12-23_14h30m00s.db" -Destination "donnees/revision-p13.db" -Force`
   - Si la base utilise le mode WAL, supprimer aussi les fichiers `donnees/revision-p13.db-wal`
     et `donnees/revision-p13.db-shm` s'ils existent (la sauvegarde `.db` contient déjà tout).
5. **Variante depuis l'export `.sql`** (si le fichier binaire n'est pas utilisable) :
   le fichier contient déjà le schéma complet : on l'importe dans un **nouveau fichier vide**
   (surtout pas après `npm run init-bd`, qui créerait les tables une seconde fois) :
   - avec `sqlite3` : `sqlite3 donnees/revision-p13.db < sauvegardes-bd/2026-12-23_14h30m00s.sql`
   - ou avec Node : `node -e "const D=require('better-sqlite3'),fs=require('fs'); const b=new D('donnees/revision-p13.db'); b.exec(fs.readFileSync('sauvegardes-bd/2026-12-23_14h30m00s.sql','utf8')); b.close();"`
6. **Relancer le serveur** (`npm start`) : `db/connexion.js` vérifie le schéma et applique
   les migrations manquantes si besoin, sans rien effacer.
7. **Vérifier** avec `npm test` et en se connectant à l'interface.

## 7. Confidentialité et Git

`donnees/` et `sauvegardes-bd/` sont ignorés par `.gitignore` : ils contiennent des numéros
WhatsApp et des mots de passe hachés et **ne doivent jamais être commités**.
`db/schema.sql`, lui, est versionné : il ne contient aucune donnée personnelle.
