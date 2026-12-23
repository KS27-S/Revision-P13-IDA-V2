/*
 * tests/progression.test.js
 * Vérifie /api/progression : la route personnelle utilisée par revision.html
 * et par l'espace étudiant.
 *
 * La base et le serveur sont temporaires, comme dans les autres tests. On
 * contrôle les cas demandés : aucun historique, progression partielle, matière
 * terminée, contenu non publié ignoré, isolation entre deux étudiants et
 * visiteur refusé.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcrypt");
const { once } = require("node:events");

const dossierTemporaire = fs.mkdtempSync(
  path.join(os.tmpdir(), "p13-progression-")
);
process.env.DB_PATH = path.join(dossierTemporaire, "progression.db");
process.env.SESSION_SECRET = "cle-de-test-progression-123456789";

const base = require("../db/connexion");
const { initialiserContenu } = require("../scripts/init-contenu");
const app = require("../server");

const MOT_DE_PASSE = "motdepasse123";
const WHATSAPP_SANS_HISTORIQUE = "+221770003001";
const WHATSAPP_PARTIEL = "+221770003002";
const WHATSAPP_TERMINE = "+221770003003";
const WHATSAPP_SANS_ABO = "+221770003004";
const WHATSAPP_TD_REFUSE = "+221770003005";

let serveur;
let url;
let cookieSansHistorique;
let cookiePartiel;
let cookieTermine;
let cookieSansAbo;
let cookieTdRefuse;

let m1;
let m2;
let m3;

async function connecter(whatsapp) {
  const reponse = await fetch(`${url}/api/connexion`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ whatsapp, mot_de_passe: MOT_DE_PASSE }),
  });
  assert.equal(reponse.status, 200, "connexion de test impossible");
  return reponse.headers.getSetCookie()[0].split(";")[0];
}

async function api(chemin, options = {}) {
  const enTetes = { Accept: "application/json" };
  if (options.cookie) {
    enTetes.Cookie = options.cookie;
  }
  const reponse = await fetch(`${url}${chemin}`, {
    method: options.method || "GET",
    headers: enTetes,
  });
  const donnees = await reponse.json().catch(() => ({}));
  return { reponse, donnees };
}

function ecrireContenu(module, type, statut) {
  base
    .prepare(
      `INSERT INTO contenus (module_id, type, statut)
       VALUES (?, ?, ?)
       ON CONFLICT(module_id, type) DO UPDATE SET statut = excluded.statut`
    )
    .run(module.id, type, statut);

  if (type === "quiz") {
    base
      .prepare("INSERT OR IGNORE INTO quiz (module_id, titre) VALUES (?, ?)")
      .run(module.id, `Quiz ${module.titre}`);
  } else {
    base
      .prepare("INSERT OR IGNORE INTO td (module_id, titre) VALUES (?, ?)")
      .run(module.id, `TD ${module.titre}`);
  }
}

function ajouterTentative(utilisateurId, moduleId, score, dateFin) {
  base
    .prepare(
      `INSERT INTO tentatives_quiz
         (utilisateur_id, module_id, numero_tentative, questions_json,
          score, total, reussi, valide_module, date_debut, date_fin)
       VALUES (?, ?, 1, '[]', ?, 20, ?, ?, ?, ?)`
    )
    .run(
      utilisateurId,
      moduleId,
      score,
      score >= 14 ? 1 : 0,
      score >= 10 ? 1 : 0,
      dateFin,
      dateFin
    );
}

function ajouterRendu(utilisateurId, moduleId, dateEnvoi, statut = "non_evalue") {
  base
    .prepare(
      `INSERT INTO rendus_td
         (utilisateur_id, module_id, exercice_ref, contenu, date_envoi,
          statut_validation)
       VALUES (?, ?, 'exercice-test', 'Travail de test.', ?, ?)`
    )
    .run(utilisateurId, moduleId, dateEnvoi, statut);
}

function creerUtilisateur(whatsapp) {
  const hache = bcrypt.hashSync(MOT_DE_PASSE, 4);
  base
    .prepare(
      `INSERT INTO users (pseudo, whatsapp, mot_de_passe_hache, statut, role)
       VALUES (?, ?, ?, 'valide', 'etudiant')`
    )
    .run(`Eleve${whatsapp.slice(-3)}`, whatsapp, hache);
  return base.prepare("SELECT * FROM users WHERE whatsapp = ?").get(whatsapp);
}

function abonner(utilisateurId) {
  const offre = base.prepare("SELECT id FROM offres WHERE prix_fcfa = 1000").get();
  base
    .prepare(
      `INSERT INTO abonnements
         (utilisateur_id, offre_id, date_debut, date_fin, statut)
       VALUES (?, ?, '2026-01-01', '2030-01-01', 'actif')`
    )
    .run(utilisateurId, offre.id);
}

function trouverMatiere(donnees, slug) {
  const matiere = donnees.matieres.find((element) => element.slug === slug);
  assert.ok(matiere, `matière ${slug} absente`);
  return matiere;
}

test.before(async function () {
  initialiserContenu(base);

  const matiere = base
    .prepare("SELECT id FROM matieres WHERE slug = 'algorithmique'")
    .get();
  const modules = base
    .prepare(
      "SELECT * FROM modules WHERE matiere_id = ? ORDER BY ordre_affichage"
    )
    .all(matiere.id);

  m1 = modules[0];
  m2 = modules[1];
  m3 = modules[2];

  // m1 et m2 sont publiés. m3 a bien un quiz et un TD en base, mais en
  // brouillon : il ne doit apparaître ni dans les totaux ni dans la suite.
  ecrireContenu(m1, "quiz", "publie");
  ecrireContenu(m1, "td", "publie");
  ecrireContenu(m2, "quiz", "publie");
  ecrireContenu(m2, "td", "publie");
  ecrireContenu(m3, "quiz", "brouillon");
  ecrireContenu(m3, "td", "brouillon");

  const sansHistorique = creerUtilisateur(WHATSAPP_SANS_HISTORIQUE);
  const partiel = creerUtilisateur(WHATSAPP_PARTIEL);
  const termine = creerUtilisateur(WHATSAPP_TERMINE);
  const sansAbo = creerUtilisateur(WHATSAPP_SANS_ABO);
  const tdRefuse = creerUtilisateur(WHATSAPP_TD_REFUSE);

  abonner(partiel.id);
  abonner(termine.id);

  // Partiel : quiz de m1 réussi (15/20), TD de m1 pas encore déposé.
  ajouterTentative(partiel.id, m1.id, 15, "2026-12-02 10:00:00");

  // Terminé : tout m1 et tout m2, avec des dates différentes pour vérifier
  // le meilleur score et la dernière activité.
  ajouterTentative(termine.id, m1.id, 16, "2026-12-01 09:00:00");
  ajouterRendu(termine.id, m1.id, "2026-12-01 12:00:00");
  ajouterTentative(termine.id, m2.id, 15, "2026-12-03 11:00:00");
  ajouterRendu(termine.id, m2.id, "2026-12-04 12:00:00");

  // Sans abonnement : m1 est offert et terminé, mais m2 est réservé.
  ajouterTentative(sansAbo.id, m1.id, 15, "2026-12-02 10:00:00");
  ajouterRendu(sansAbo.id, m1.id, "2026-12-03 10:00:00");

  // TD refusé : il ne doit jamais compter comme validé.
  ajouterTentative(tdRefuse.id, m1.id, 15, "2026-12-02 10:00:00");
  ajouterRendu(tdRefuse.id, m1.id, "2026-12-03 10:00:00", "refuse");

  serveur = app.listen(0);
  await once(serveur, "listening");
  url = `http://127.0.0.1:${serveur.address().port}`;

  cookieSansHistorique = await connecter(WHATSAPP_SANS_HISTORIQUE);
  cookiePartiel = await connecter(WHATSAPP_PARTIEL);
  cookieTermine = await connecter(WHATSAPP_TERMINE);
  cookieSansAbo = await connecter(WHATSAPP_SANS_ABO);
  cookieTdRefuse = await connecter(WHATSAPP_TD_REFUSE);

  assert.equal(sansHistorique.statut, "valide");
});

test.after(async function () {
  if (serveur) {
    await new Promise((resoudre) => serveur.close(resoudre));
  }
  base.close();
  fs.rmSync(dossierTemporaire, { recursive: true, force: true });
});

test("un visiteur ne peut pas lire la progression", async function () {
  const { reponse, donnees } = await api("/api/progression");
  assert.equal(reponse.status, 401);
  assert.match(donnees.erreur, /Connectez-vous/);
});

test("un étudiant sans historique voit 0 % et le premier module", async function () {
  const { reponse, donnees } = await api("/api/progression", {
    cookie: cookieSansHistorique,
  });
  assert.equal(reponse.status, 200);
  assert.equal(donnees.matieres.length, 8);

  const algorithmique = trouverMatiere(donnees, "algorithmique");
  assert.equal(algorithmique.quizPublies, 2);
  assert.equal(algorithmique.tdPublies, 2);
  assert.equal(algorithmique.quizReussis, 0);
  assert.equal(algorithmique.tdValides, 0);
  assert.equal(algorithmique.pourcentage, 0);
  assert.equal(algorithmique.meilleurScore, null);
  assert.equal(algorithmique.derniereActivite, null);
  assert.equal(algorithmique.commence, false);
  assert.equal(algorithmique.termine, false);
  assert.equal(algorithmique.prochainModule.slug, m1.slug);
  assert.equal(algorithmique.prochainModule.type, "quiz");

  // La réponse ne doit jamais contenir le contenu protégé des quiz ou des TD.
  const brut = JSON.stringify(donnees);
  assert.equal(brut.includes("questions_json"), false);
  assert.equal(brut.includes("solution"), false);
  assert.equal(brut.includes("correction"), false);
});

test("une progression partielle compte le quiz et propose le TD du module", async function () {
  const { reponse, donnees } = await api("/api/progression", {
    cookie: cookiePartiel,
  });
  assert.equal(reponse.status, 200);

  const algorithmique = trouverMatiere(donnees, "algorithmique");
  assert.equal(algorithmique.quizPublies, 2);
  assert.equal(algorithmique.tdPublies, 2);
  assert.equal(algorithmique.quizReussis, 1);
  assert.equal(algorithmique.tdValides, 0);
  assert.equal(algorithmique.pourcentage, 25);
  assert.equal(algorithmique.meilleurScore, 15);
  assert.equal(algorithmique.derniereActivite, "2026-12-02 10:00:00");
  assert.equal(algorithmique.commence, true);
  assert.equal(algorithmique.termine, false);
  assert.equal(algorithmique.prochainModule.slug, m1.slug);
  assert.equal(algorithmique.prochainModule.type, "td");
});

test("un TD refusé ne compte pas comme validé", async function () {
  const { reponse, donnees } = await api("/api/progression", {
    cookie: cookieTdRefuse,
  });
  assert.equal(reponse.status, 200);

  const algorithmique = trouverMatiere(donnees, "algorithmique");
  assert.equal(algorithmique.quizReussis, 1);
  assert.equal(algorithmique.tdValides, 0);
  assert.equal(algorithmique.pourcentage, 25);
  assert.equal(algorithmique.prochainModule.slug, m1.slug);
  assert.equal(algorithmique.prochainModule.type, "td");
});

test("une matière terminée ignore le contenu non publié", async function () {
  const { reponse, donnees } = await api("/api/progression", {
    cookie: cookieTermine,
  });
  assert.equal(reponse.status, 200);

  const algorithmique = trouverMatiere(donnees, "algorithmique");
  assert.equal(algorithmique.quizPublies, 2);
  assert.equal(algorithmique.tdPublies, 2);
  assert.equal(algorithmique.quizReussis, 2);
  assert.equal(algorithmique.tdValides, 2);
  assert.equal(algorithmique.pourcentage, 100);
  assert.equal(algorithmique.meilleurScore, 16);
  assert.equal(algorithmique.derniereActivite, "2026-12-04 12:00:00");
  assert.equal(algorithmique.commence, true);
  assert.equal(algorithmique.termine, true);
  assert.equal(algorithmique.prochainModule, null);
});

test("les modules réservés comptent mais ne sont jamais proposés", async function () {
  const { reponse, donnees } = await api("/api/progression", {
    cookie: cookieSansAbo,
  });
  assert.equal(reponse.status, 200);

  const algorithmique = trouverMatiere(donnees, "algorithmique");
  assert.equal(algorithmique.quizPublies, 2);
  assert.equal(algorithmique.tdPublies, 2);
  assert.equal(algorithmique.quizReussis, 1);
  assert.equal(algorithmique.tdValides, 1);
  assert.equal(algorithmique.pourcentage, 50);
  assert.equal(algorithmique.termine, false);
  assert.equal(algorithmique.prochainModule, null);
});

test("chaque étudiant ne voit que sa propre progression", async function () {
  const sansHistorique = await api("/api/progression", {
    cookie: cookieSansHistorique,
  });
  const termine = await api("/api/progression", {
    cookie: cookieTermine,
  });

  assert.equal(
    trouverMatiere(sansHistorique.donnees, "algorithmique").pourcentage,
    0
  );
  assert.equal(
    trouverMatiere(termine.donnees, "algorithmique").pourcentage,
    100
  );
});
