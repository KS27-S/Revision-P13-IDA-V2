/*
 * tests/base-donnees.test.js
 * Vérifie l'infrastructure de données ajoutée au projet :
 *  - schéma UTF-8 sans BOM, tables/contraintes/vues ;
 *  - création d'une base vide sans écrasement (npm run init-bd) ;
 *  - migration conservant les données + sauvegarde automatique ;
 *  - sauvegarde datée, rotation à 14, export SQL réimportable ;
 *  - vues de progression (publication, isolation, rappels lus) ;
 *  - verrouillage transactionnel des tentatives et suppression en cascade.
 *
 * Tout se passe dans un dossier temporaire : donnees/revision-p13.db n'est
 * jamais lu ni modifié par les tests.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { once } = require("node:events");
const bcrypt = require("bcrypt");
const Database = require("better-sqlite3");

const RACINE = path.resolve(__dirname, "..");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "p13-donnees-"));
const cheminBase = path.join(dossier, "base.db");
const dossierSauvegardes = path.join(dossier, "sauvegardes-bd");
process.env.DB_PATH = cheminBase;
process.env.SAUVEGARDES_DIR = dossierSauvegardes;
process.env.SESSION_SECRET = "cle-de-test-base-donnees-123456789";

const base = require("../db/connexion");
const { appliquerMigrations } = require("../db/migrations");
const { creerSauvegardeSync, nettoyerSauvegardes } = require("../db/sauvegarde");
const { initialiserContenu } = require("../scripts/init-contenu");
const { enregistrerOuverture } = require("../services/rappels-lus");
const { demarrerTentative } = require("../services/tentatives");
const app = require("../server");

let serveur;
let url;
const MOT_DE_PASSE = "motdepasse123";

function lancerScript(nomScript, variables = {}) {
  return spawnSync(process.execPath, [path.join(RACINE, "scripts", nomScript)], {
    cwd: RACINE,
    encoding: "utf8",
    env: { ...process.env, ...variables },
  });
}

async function connecter(whatsapp) {
  const reponse = await fetch(`${url}/api/connexion`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ whatsapp, mot_de_passe: MOT_DE_PASSE }),
  });
  assert.equal(reponse.status, 200, `connexion impossible pour ${whatsapp}`);
  return reponse.headers.getSetCookie()[0].split(";")[0];
}

async function api(chemin, options = {}) {
  const enTetes = { Accept: "application/json" };
  if (options.cookie) enTetes.Cookie = options.cookie;
  if (options.json !== undefined || options.method === "POST") {
    enTetes["Content-Type"] = "application/json";
  }
  const reponse = await fetch(`${url}${chemin}`, {
    method: options.method || "GET",
    headers: enTetes,
    body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
  });
  const donnees = await reponse.json().catch(() => ({}));
  return { reponse, donnees };
}

function creerUtilisateur(whatsapp, role = "etudiant") {
  const hache = bcrypt.hashSync(MOT_DE_PASSE, 4);
  base
    .prepare(
      `INSERT INTO users (pseudo, whatsapp, mot_de_passe_hache, statut, role)
       VALUES (?, ?, ?, 'valide', ?)`
    )
    .run(`Eleve${whatsapp.slice(-3)}`, whatsapp, hache, role);
  return base.prepare("SELECT * FROM users WHERE whatsapp = ?").get(whatsapp);
}

function publier(moduleId, type) {
  base
    .prepare(
      `INSERT INTO contenus (module_id, type, statut)
       VALUES (?, ?, 'publie')
       ON CONFLICT(module_id, type) DO UPDATE SET statut = 'publie'`
    )
    .run(moduleId, type);
  if (type === "quiz") {
    base.prepare("INSERT OR IGNORE INTO quiz (module_id, titre) VALUES (?, ?)")
      .run(moduleId, `Quiz ${moduleId}`);
  } else if (type === "td") {
    base.prepare("INSERT OR IGNORE INTO td (module_id, titre) VALUES (?, ?)")
      .run(moduleId, `TD ${moduleId}`);
  } else {
    base
      .prepare(
        "INSERT OR IGNORE INTO rappels (module_id, titre, contenu_html) VALUES (?, ?, ?)"
      )
      .run(moduleId, `Rappel ${moduleId}`, "<p>Contenu de test</p>");
  }
}

test("db/schema.sql est UTF-8 sans BOM et définit toutes les tables et les deux vues", () => {
  const octets = fs.readFileSync(path.join(RACINE, "db", "schema.sql"));
  assert.equal(octets.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), false);
  assert.ok(octets.toString("utf8").includes("étudiant"));

  const tables = base
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((ligne) => ligne.name);
  for (const nom of [
    "users", "verification_codes", "tentatives_connexion", "sessions",
    "matieres", "modules", "rappels", "offres", "abonnements",
    "contenus", "quiz", "questions_quiz", "td", "exercices_td",
    "tentatives_quiz", "rendus_td", "rappels_lus", "migrations_appliquees",
  ]) {
    assert.ok(tables.includes(nom), `table ${nom} absente`);
  }

  const vues = base
    .prepare("SELECT name FROM sqlite_master WHERE type = 'view'")
    .all()
    .map((ligne) => ligne.name);
  assert.deepEqual(vues.sort(), ["v_progression_matieres", "v_progression_modules"]);
  assert.deepEqual(base.pragma("foreign_keys"), [{ foreign_keys: 1 }]);
});

test("init-bd crée une base vide et refuse d'écraser une base existante", () => {
  const neuf = path.join(dossier, "vide.db");
  const resultat = lancerScript("init-bd.js", { DB_PATH: neuf });
  assert.equal(resultat.status, 0, resultat.stderr);
  assert.match(resultat.stdout, /Base vide créée/);

  const b = new Database(neuf, { readonly: true });
  assert.equal(b.prepare("SELECT COUNT(*) AS n FROM users").get().n, 0);
  assert.equal(
    b.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'view'").get().n,
    2
  );
  b.close();

  const avant = fs.readFileSync(cheminBase);
  const refus = lancerScript("init-bd.js", { DB_PATH: cheminBase });
  assert.equal(refus.status, 1);
  assert.match(refus.stderr, /Refus d'écraser/);
  assert.deepEqual(fs.readFileSync(cheminBase), avant, "base existante modifiée !");
});

test("une migration depuis l'ancien schéma conserve les données et ajoute les CHECK", () => {
  const copie = path.join(dossier, "ancienne.db");
  try { fs.unlinkSync(copie); } catch (e) {}
  const ancienne = new Database(copie);
  ancienne.pragma("foreign_keys = ON");
  ancienne.exec(fs.readFileSync(path.join(RACINE, "db", "schema.sql"), "utf8"));

  // On remplace tentatives_quiz par son ancienne définition (sans CHECK),
  // exactement comme dans la base avant migration.
  ancienne.exec("DROP VIEW v_progression_matieres;");
  ancienne.exec("DROP VIEW v_progression_modules;");
  ancienne.exec("DROP TABLE tentatives_quiz;");
  ancienne.exec(`CREATE TABLE tentatives_quiz (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    utilisateur_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
    cycle INTEGER NOT NULL DEFAULT 1,
    numero_tentative INTEGER NOT NULL,
    questions_json TEXT NOT NULL,
    reponses_json TEXT,
    correction_json TEXT,
    score INTEGER,
    total INTEGER NOT NULL DEFAULT 20,
    reussi INTEGER,
    valide_module INTEGER,
    date_debut TEXT NOT NULL DEFAULT (datetime('now')),
    date_fin TEXT,
    date_fin_ms INTEGER,
    UNIQUE (utilisateur_id, module_id, numero_tentative)
  );`);
  initialiserContenu(ancienne);
  const resultatUtilisateur = ancienne
    .prepare(
      `INSERT INTO users (pseudo, whatsapp, mot_de_passe_hache, statut, role)
       VALUES ('Ancien', '+221770009001', 'hache', 'valide', 'etudiant')`
    )
    .run();
  const utilisateur = { id: Number(resultatUtilisateur.lastInsertRowid) };
  const moduleOffert = ancienne
    .prepare("SELECT id FROM modules WHERE offert = 1 ORDER BY id LIMIT 1")
    .get();
  ancienne
    .prepare(
      `INSERT INTO tentatives_quiz
         (utilisateur_id, module_id, numero_tentative, questions_json,
          score, total, reussi, valide_module, date_debut, date_fin)
       VALUES (?, ?, 1, '[]', 15, 20, 1, 1, '2026-12-01 10:00:00', '2026-12-01 10:05:00')`
    )
    .run(utilisateur.id, moduleOffert.id);

  const resultat = appliquerMigrations(ancienne, copie);
  assert.ok(resultat.sauvegarde && fs.existsSync(resultat.sauvegarde));
  assert.equal(resultat.tentativesRenforcees, true);
  assert.equal(
    ancienne.prepare("SELECT COUNT(*) AS n FROM tentatives_quiz").get().n,
    1
  );
  assert.equal(
    ancienne.prepare("SELECT score FROM tentatives_quiz").get().score,
    15
  );

  // Le CHECK interdit maintenant un score au-dessus du maximum.
  assert.throws(() => {
    ancienne
      .prepare(
        `INSERT INTO tentatives_quiz (utilisateur_id, module_id, numero_tentative,
           questions_json, score, total)
         VALUES (?, ?, 2, '[]', 25, 20)`
      )
      .run(utilisateur.id, moduleOffert.id);
  }, /CHECK constraint failed/);

  // La contrainte UNIQUE interdit deux fois la même tentative numérotée.
  assert.throws(() => {
    ancienne
      .prepare(
        `INSERT INTO tentatives_quiz (utilisateur_id, module_id, numero_tentative,
           questions_json, total)
         VALUES (?, ?, 1, '[]', 20)`
      )
      .run(utilisateur.id, moduleOffert.id);
  }, /UNIQUE constraint failed/);

  assert.equal(ancienne.pragma("foreign_key_check").length, 0);
  ancienne.close();
});

test("sauvegarde-bd produit un .db et un .sql réimportable, avec rotation à 14", () => {
  const resultat = lancerScript("sauvegarde-bd.js", {
    DB_PATH: cheminBase,
    SAUVEGARDES_DIR: dossierSauvegardes,
  });
  assert.equal(resultat.status, 0, resultat.stderr);
  const dbCree = resultat.stdout.match(/Sauvegarde binaire : (.+)/)[1].trim();
  const sqlCree = resultat.stdout.match(/Export SQL\s+: (.+?)\s+\(/)[1].trim();
  assert.ok(fs.existsSync(dbCree));
  assert.ok(fs.existsSync(sqlCree));

  const octets = fs.readFileSync(sqlCree);
  assert.equal(octets.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf])), false);
  assert.ok(octets.toString("utf8").includes("INSERT INTO"));

  // Réimport du SQL dans une base totalement vide.
  const reimport = path.join(dossier, "reimport.db");
  const b = new Database(reimport);
  b.exec(octets.toString("utf8"));
  assert.equal(b.pragma("foreign_key_check").length, 0);
  assert.equal(
    b.prepare("SELECT COUNT(*) AS n FROM matieres").get().n,
    base.prepare("SELECT COUNT(*) AS n FROM matieres").get().n
  );
  b.close();

  // Rotation : on fabrique 16 groupes factices, il n'en reste que 14.
  for (let i = 1; i <= 16; i += 1) {
    fs.writeFileSync(path.join(dossierSauvegardes, `2020-01-${String(i).padStart(2, "0")}_00h00m00s.db`), "x");
    fs.writeFileSync(path.join(dossierSauvegardes, `2020-01-${String(i).padStart(2, "0")}_00h00m00s.sql`), "x");
  }
  fs.writeFileSync(path.join(dossierSauvegardes, "autre-fichier.txt"), "x");
  const supprimes = nettoyerSauvegardes(dossierSauvegardes);
  assert.ok(supprimes >= 4);
  const groupes = new Set(
    fs.readdirSync(dossierSauvegardes)
      .filter((nom) => /^\d{4}-\d{2}-\d{2}_\d{2}h\d{2}m\d{2}s\./.test(nom))
      .map((nom) => nom.slice(0, 19))
  );
  assert.equal(groupes.size, 14);
  assert.ok(fs.existsSync(path.join(dossierSauvegardes, "autre-fichier.txt")));
});

test("les vues, rappels_lus, la concurrence et la suppression en cascade", async function () {
  initialiserContenu(base);
  const matiere = base.prepare("SELECT id FROM matieres WHERE slug = 'algorithmique'").get();
  const modules = base
    .prepare("SELECT * FROM modules WHERE matiere_id = ? ORDER BY ordre_affichage")
    .all(matiere.id);
  const m1 = modules[0];
  const m2 = modules[1];

  publier(m1.id, "rappel");
  publier(m1.id, "quiz");
  publier(m1.id, "td");
  publier(m2.id, "quiz");
  base.prepare("UPDATE contenus SET statut = 'brouillon' WHERE module_id = ? AND type = 'quiz'")
    .run(m2.id);

  const etudiant = creerUtilisateur("+221770009002");
  const autre = creerUtilisateur("+221770009003");
  const admin = creerUtilisateur("+221770009004", "admin");
  const offre = base.prepare("SELECT id FROM offres WHERE prix_fcfa = 1000").get();
  for (const id of [etudiant.id, autre.id]) {
    base
      .prepare(
        `INSERT INTO abonnements (utilisateur_id, offre_id, date_debut, date_fin, statut)
         VALUES (?, ?, '2026-01-01', '2030-01-01', 'actif')`
      )
      .run(id, offre.id);
  }

  const rappel = base.prepare("SELECT id FROM rappels WHERE module_id = ?").get(m1.id);

  serveur = app.listen(0);
  await once(serveur, "listening");
  url = `http://127.0.0.1:${serveur.address().port}`;

  const cookie = await connecter("+221770009002");
  const cookieAutre = await connecter("+221770009003");
  const cookieAdmin = await connecter("+221770009004");

  // Ouverture du rappel : 401 pour un anonyme, puis enregistrée pour l'étudiant.
  const anonyme = await api(`/api/rappels/${rappel.id}/ouverture`, {
    method: "POST",
    json: {},
  });
  assert.equal(anonyme.reponse.status, 401);

  const ouverture = await api(`/api/rappels/${rappel.id}/ouverture`, {
    method: "POST",
    cookie,
    json: {},
  });
  assert.equal(ouverture.reponse.status, 200);
  assert.equal(ouverture.donnees.moduleId, m1.id);
  assert.equal(
    base.prepare("SELECT COUNT(*) AS n FROM rappels_lus WHERE utilisateur_id = ?").get(etudiant.id).n,
    1
  );

  // Relire ne duplique pas : seule derniere_ouverture peut avancer.
  const premiere = ouverture.donnees.premiereOuverture;
  enregistrerOuverture(base, etudiant.id, m1.id, Date.now() + 60000);
  const ligne = base
    .prepare("SELECT * FROM rappels_lus WHERE utilisateur_id = ? AND module_id = ?")
    .get(etudiant.id, m1.id);
  assert.equal(ligne.premiere_ouverture, premiere);
  assert.ok(ligne.derniere_ouverture > premiere);

  // La lecture d'une fiche ne débloque aucun module (toujours verrouillé par le quiz).
  const progressionApresLecture = await api("/api/progression", { cookie });
  const algo = progressionApresLecture.donnees.matieres.find((m) => m.slug === "algorithmique");
  assert.equal(algo.quizReussis, 0);

  // v_progression_modules : rappel ouvert, contenu non publié exclu,
  // meilleur_score_td jamais inventé, isolation entre étudiants.
  const vueModule = base
    .prepare("SELECT * FROM v_progression_modules WHERE utilisateur_id = ? AND module_id = ?")
    .get(etudiant.id, m1.id);
  assert.equal(vueModule.rappel_ouvert, 1);
  assert.equal(vueModule.quiz_publie, 1);
  assert.equal(vueModule.td_publie, 1);
  assert.equal(vueModule.meilleur_score_td, null);
  assert.equal(vueModule.derniere_activite, null);

  const vueBrouillon = base
    .prepare("SELECT * FROM v_progression_modules WHERE utilisateur_id = ? AND module_id = ?")
    .get(etudiant.id, m2.id);
  assert.equal(vueBrouillon.quiz_publie, 0);
  assert.equal(vueBrouillon.quiz_reussi, 0);

  const vueAutre = base
    .prepare("SELECT * FROM v_progression_modules WHERE utilisateur_id = ? AND module_id = ?")
    .get(autre.id, m1.id);
  assert.equal(vueAutre.rappel_ouvert, 0);

  const vueMatiere = base
    .prepare("SELECT * FROM v_progression_matieres WHERE utilisateur_id = ? AND matiere_id = ?")
    .get(etudiant.id, matiere.id);
  assert.equal(vueMatiere.rappels_ouverts, 1);
  assert.equal(vueMatiere.quiz_publies, 1);
  assert.equal(vueMatiere.td_publies, 1);

  // Concurrence : deux démarrages « simultanés » ne créent qu'une seule
  // tentative, grâce à la transaction IMMEDIATE + UNIQUE.
  const questions = [];
  for (let i = 1; i <= 20; i += 1) {
    base
      .prepare(
        `INSERT INTO questions_quiz
           (quiz_id, question_ref, niveau, enonce, choix_json, reponse_index,
            explication, ordre_original)
         VALUES (?, ?, 'facile', ?, '["a","b","c","d"]', 0, 'ok', ?)`
      )
      .run(base.prepare("SELECT id FROM quiz WHERE module_id = ?").get(m1.id).id, `q${i}`, `Question ${i}`, i);
  }
  const quizId = base.prepare("SELECT id FROM quiz WHERE module_id = ?").get(m1.id).id;
  const premier = demarrerTentative(base, etudiant.id, m1.id, quizId);
  const second = demarrerTentative(base, etudiant.id, m1.id, quizId);
  assert.equal(premier.tentative.id, second.tentative.id);
  assert.equal(
    base.prepare("SELECT COUNT(*) AS n FROM tentatives_quiz WHERE utilisateur_id = ?").get(etudiant.id).n,
    1
  );

  // Suppression admin : toutes les données liées partent en cascade,
  // mais un compte admin ne peut pas être supprimé.
  const refusAdmin = await api(`/api/admin/etudiants/${admin.id}`, {
    method: "DELETE",
    cookie: cookieAdmin,
  });
  assert.equal(refusAdmin.reponse.status, 400);

  const refusEtudiant = await api(`/api/admin/etudiants/${etudiant.id}`, {
    method: "DELETE",
    cookie,
  });
  assert.equal(refusEtudiant.reponse.status, 403);

  const suppression = await api(`/api/admin/etudiants/${etudiant.id}`, {
    method: "DELETE",
    cookie: cookieAdmin,
  });
  assert.equal(suppression.reponse.status, 200);
  assert.equal(suppression.donnees.supprimes.rappels_lus, 1);
  assert.equal(suppression.donnees.supprimes.tentatives_quiz, 1);
  assert.equal(suppression.donnees.supprimes.abonnements, 1);
  assert.equal(base.prepare("SELECT id FROM users WHERE id = ?").get(etudiant.id), undefined);
  assert.equal(
    base.prepare("SELECT COUNT(*) AS n FROM v_progression_modules WHERE utilisateur_id = ?").get(etudiant.id).n,
    0
  );
  assert.equal(base.pragma("foreign_key_check").length, 0);

  // Une sauvegarde manuelle synchrone fonctionne aussi (utilisée avant migration).
  const copie = creerSauvegardeSync(base, { etiquette: "test" });
  assert.ok(fs.existsSync(copie));
});

test.after(async function () {
  if (serveur) {
    await new Promise((resoudre) => serveur.close(resoudre));
  }
  base.close();
  fs.rmSync(dossier, { recursive: true, force: true });
});
