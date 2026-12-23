/*
 * db/migrations.js
 * Fait évoluer une base déjà remplie sans jamais perdre une ligne.
 *
 * Pourquoi ce fichier : CREATE ... IF NOT EXISTS suffit pour ajouter des
 * tables, mais ne sait pas modifier une table existante (ajouter un CHECK)
 * ni mettre à jour une vue. On procède donc en trois temps :
 *   1. sauvegarde automatique datée de la base avant toute modification ;
 *   2. exécution du schéma de référence (crée tables/index/vues manquants) ;
 *   3. migrations numérotées, enregistrées dans migrations_appliquees.
 */

const path = require("node:path");
const { creerSauvegardeSync, dossierSauvegardesPour } = require("./sauvegarde");

const MIGRATION_CHECK_TENTATIVES = "2026-12-23_controles_tentatives_quiz";

// Lit une définition complète (CREATE TABLE / INDEX / VIEW ...) dans schema.sql.
// On s'arrête à la première ligne qui se termine par « ; » : nos définitions
// sont écrites une par instruction, sans « ; » au milieu.
function extraireDefinition(schema, type, nom) {
  const lignes = schema.split(/\r?\n/);
  const debut = lignes.findIndex((ligne) =>
    new RegExp(`^CREATE\\s+${type}\\s+IF\\s+NOT\\s+EXISTS\\s+${nom}\\b`, "i").test(ligne)
  );
  if (debut === -1) {
    throw new Error(`Définition introuvable dans schema.sql : ${type} ${nom}`);
  }
  const fin = lignes.findIndex((ligne, index) => index >= debut && ligne.trimEnd().endsWith(";"));
  if (fin === -1) {
    throw new Error(`Fin de définition introuvable dans schema.sql : ${type} ${nom}`);
  }
  return lignes.slice(debut, fin + 1).join("\n");
}

// Compare deux définitions SQL sans tenir compte des espaces ni de
// « IF NOT EXISTS », que SQLite retire de sqlite_master lors de l'enregistrement.
function memeSql(a, b) {
  const nettoyer = (sql) =>
    sql
      .replace(/CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?/gi, "CREATE VIEW ")
      .replace(/CREATE\s+(TABLE|INDEX)\s+IF\s+NOT\s+EXISTS\s+/gi, "CREATE $1 ")
      .replace(/\s+/g, " ")
      .trim();
  return nettoyer(a) === nettoyer(b);
}

function identifiantSql(nom) {
  return `"${String(nom).replace(/"/g, '""')}"`;
}

// Recrée les vues seulement si leur SQL a changé : CREATE VIEW IF NOT EXISTS
// ne modifierait pas une vieille définition, et une vue ne contient aucune
// donnée, donc la remplacer est sans risque pour les comptes et la progression.
function synchroniserVues(base, schema) {
  const noms = [...schema.matchAll(/^CREATE VIEW IF NOT EXISTS (\w+) AS$/gm)].map((m) => m[1]);
  let recreees = 0;
  for (const nom of noms) {
    const definition = extraireDefinition(schema, "VIEW", nom);
    const cible = definition.replace(/^CREATE VIEW IF NOT EXISTS /i, "CREATE VIEW ");
    const actuelle = base
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'view' AND name = ?")
      .get(nom);
    if (!actuelle || !memeSql(actuelle.sql, cible)) {
      base.exec(`DROP VIEW IF EXISTS ${identifiantSql(nom)};`);
      base.exec(cible);
      recreees += 1;
    }
  }
  return recreees;
}

// Reconstruit tentatives_quiz avec les CHECK demandés (score entre 0 et total,
// total = 20, indicateurs booléens, cycle >= 1) en copiant TOUTES les lignes.
// SQLite ne permet pas d'ajouter un CHECK avec ALTER TABLE : on crée donc une
// table temporaire, on copie, on supprime l'ancienne, on renomme, puis on
// recrée l'index. Tout se passe dans une transaction : en cas d'erreur, la base
// revient exactement à son état initial.
function renforcerTentativesQuiz(base, schema) {
  const definition = extraireDefinition(schema, "TABLE", "tentatives_quiz");
  const definitionIndex = extraireDefinition(schema, "INDEX", "index_tentatives_utilisateur_module");
  const actuelle = base
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tentatives_quiz'")
    .get();
  if (actuelle && actuelle.sql.includes("CHECK (score IS NULL OR (score >= 0 AND score <= total))")) {
    return false;
  }

  // Avant de toucher à la table, on vérifie que les données existantes
  // respectent les futures contraintes (message clair plutôt qu'erreur SQL).
  const invalides = base
    .prepare(
      `SELECT COUNT(*) AS n FROM tentatives_quiz
       WHERE total != 20
          OR (score IS NOT NULL AND (score < 0 OR score > total))
          OR (reussi IS NOT NULL AND reussi NOT IN (0, 1))
          OR (valide_module IS NOT NULL AND valide_module NOT IN (0, 1))
          OR cycle < 1
          OR numero_tentative < 1`
    )
    .get().n;
  if (invalides > 0) {
    throw new Error(
      `Migration impossible : ${invalides} tentative(s) ne respectent pas les contraintes de score.`
    );
  }

  const colonnes = base
    .prepare("PRAGMA table_info(tentatives_quiz)")
    .all()
    .map((colonne) => colonne.name);
  const liste = colonnes.map(identifiantSql).join(", ");
  // On renomme l'ANCIENNE table puis on crée la nouvelle avec le nom définitif :
  // ainsi le SQL enregistré par SQLite correspond exactement à db/schema.sql
  // (un ALTER TABLE ... RENAME TO ajouterait des guillemets autour du nom).
  const creation = definition.replace(/^CREATE TABLE IF NOT EXISTS\s+/i, "CREATE TABLE ");
  const index = definitionIndex.replace(/\bIF NOT EXISTS\s+/i, "");

  // SQLite vérifie les vues quand on supprime une table : on retire donc
  // temporairement les deux vues (qui ne stockent aucune donnée) avant la
  // reconstruction, puis on les recrée à l'identique à la fin.
  const vues = ["v_progression_modules", "v_progression_matieres"].map((nom) =>
    extraireDefinition(schema, "VIEW", nom).replace(/^CREATE VIEW IF NOT EXISTS /i, "CREATE VIEW ")
  );

  const transaction = base.transaction(() => {
    base.exec("DROP VIEW IF EXISTS v_progression_matieres;");
    base.exec("DROP VIEW IF EXISTS v_progression_modules;");
    base.exec("ALTER TABLE tentatives_quiz RENAME TO tentatives_quiz_ancienne;");
    base.exec(creation);
    base.exec(
      `INSERT INTO tentatives_quiz (${liste}) SELECT ${liste} FROM tentatives_quiz_ancienne`
    );
    base.exec("DROP TABLE tentatives_quiz_ancienne;");
    base.exec(index);
    for (const vue of vues) base.exec(vue);
  });
  transaction.immediate();
  return true;
}

function appliquerMigrations(base, cheminBase) {
  const schema = require("node:fs").readFileSync(path.join(__dirname, "schema.sql"), "utf8");

  // foreign_keys doit être ON à chaque connexion : sans cela, ON DELETE CASCADE
  // ne fonctionne pas et des orphelins pourraient apparaître.
  base.pragma("foreign_keys = ON");

  // On regarde l'état AVANT d'exécuter le schéma pour savoir s'il y a des
  // données réelles à protéger par une sauvegarde.
  const etaitPeuplee =
    base
      .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
      .get().n > 0;
  const tableMigrationsExiste = Boolean(
    base
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'migrations_appliquees'")
      .get()
  );
  const migrationDejaFaite = etaitPeuplee && tableMigrationsExiste
    ? Boolean(
        base
          .prepare("SELECT 1 FROM migrations_appliquees WHERE nom = ?")
          .get(MIGRATION_CHECK_TENTATIVES)
      )
    : false;
  const vueActuelle = base
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'view' AND name = 'v_progression_modules'")
    .get();
  const vuesADefaire =
    !vueActuelle || !vueActuelle.sql.includes("-- Aucune note numérique");
  const aTravail = !migrationDejaFaite || vuesADefaire;

  let sauvegarde = null;
  if (etaitPeuplee && aTravail) {
    sauvegarde = creerSauvegardeSync(base, {
      dossier: dossierSauvegardesPour(cheminBase || path.resolve(base.name)),
      etiquette: "avant-migration",
    });
  }

  // Étape 2 : crée tout ce qui manque (y compris rappels_lus et les vues),
  // sans jamais effacer une ligne existante.
  base.exec(schema);

  // Étape 3 : met les vues à jour si leur définition a évolué.
  const vuesRecreees = synchroniserVues(base, schema);

  // Étape 4 : renforce tentatives_quiz une seule fois.
  let tentativesRenforcees = false;
  if (!migrationDejaFaite) {
    tentativesRenforcees = renforcerTentativesQuiz(base, schema);
    base
      .prepare("INSERT OR IGNORE INTO migrations_appliquees (nom) VALUES (?)")
      .run(MIGRATION_CHECK_TENTATIVES);
  }

  // Vérification finale d'intégrité : aucune clé étrangère cassée.
  const orphelins = base.pragma("foreign_key_check");
  if (orphelins.length > 0) {
    throw new Error(
      `Intégrité des clés étrangères cassée sur ${orphelins.length} ligne(s) : migration annulée.`
    );
  }

  return { sauvegarde, vuesRecreees, tentativesRenforcees };
}

module.exports = { appliquerMigrations, synchroniserVues, extraireDefinition };
