/*
 * tests/assistant.test.js
 * Vérifie la route relais /api/assistant/revision.
 * Un faux serveur HTTP local simule l'assistant : aucun appel IA réel.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const bcrypt = require("bcrypt");
const { once } = require("node:events");

const dossierTemporaire = fs.mkdtempSync(path.join(os.tmpdir(), "p13-assistant-"));
process.env.DB_PATH = path.join(dossierTemporaire, "assistant.db");
process.env.SESSION_SECRET = "cle-de-test-assistant-123456789";

const base = require("../db/connexion");
const { initialiserContenu } = require("../scripts/init-contenu");
const { MESSAGE_ATTENTE } = require("../middleware/authentification");
const app = require("../server");

const MOT_DE_PASSE = "motdepasse123";
const WHATSAPP_VALIDE = "+221770009001";
const WHATSAPP_ATTENTE = "+221770009002";
const CORPS_VALIDE = { subject: "Les boucles", level: "L1" };

let serveur;
let url;
let cookieValide;
let cookieAttente;
let fauxAssistant;
let fauxAssistantUrl;
let comportementAssistant;

function demarrerFauxAssistant(handler) {
  const srv = http.createServer(handler);
  return new Promise((resolve) => {
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      resolve({ srv, url: `http://127.0.0.1:${port}` });
    });
  });
}

async function fermerServeur(srv) {
  if (!srv) return;
  await new Promise((resolve) => srv.close(resolve));
}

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
  if (options.cookie) enTetes.Cookie = options.cookie;
  if (options.corps !== undefined) enTetes["Content-Type"] = "application/json";
  const reponse = await fetch(`${url}${chemin}`, {
    method: options.method || "POST",
    headers: enTetes,
    body: options.corps !== undefined ? JSON.stringify(options.corps) : undefined,
  });
  const texte = await reponse.text();
  let donnees = null;
  try {
    donnees = JSON.parse(texte);
  } catch (erreur) {
    donnees = null;
  }
  return { reponse, donnees, texte };
}

test.before(async () => {
  initialiserContenu(base);
  const hache = bcrypt.hashSync(MOT_DE_PASSE, 4);
  base
    .prepare(
      `INSERT INTO users (pseudo, whatsapp, mot_de_passe_hache, statut, role)
       VALUES (?, ?, ?, 'valide', 'etudiant')`
    )
    .run("Valide", WHATSAPP_VALIDE, hache);
  base
    .prepare(
      `INSERT INTO users (pseudo, whatsapp, mot_de_passe_hache, statut, role)
       VALUES (?, ?, ?, 'valide', 'etudiant')`
    )
    .run("Attente", WHATSAPP_ATTENTE, hache);

  serveur = app.listen(0);
  await once(serveur, "listening");
  url = `http://127.0.0.1:${serveur.address().port}`;

  cookieValide = await connecter(WHATSAPP_VALIDE);
  cookieAttente = await connecter(WHATSAPP_ATTENTE);
  base
    .prepare("UPDATE users SET statut = 'en_attente' WHERE whatsapp = ?")
    .run(WHATSAPP_ATTENTE);

  comportementAssistant = async (req, res) => {
    let corps = "";
    for await (const chunk of req) corps += chunk;
    const json = JSON.parse(corps || "{}");
    if (req.method !== "POST" || req.url !== "/api/v1/revision/generate") {
      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ erreur: "introuvable" }));
      return;
    }
    if (json.subject === "declenche-erreur-brute") {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ erreur: "SECRET_INTERNE", stack: "/srv/app.js" }));
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ fiche: "Fiche de revision generee" }));
  };

  const faux = await demarrerFauxAssistant((req, res) => comportementAssistant(req, res));
  fauxAssistant = faux.srv;
  fauxAssistantUrl = faux.url;
  process.env.ASSISTANT_BASE_URL = fauxAssistantUrl;
  process.env.ASSISTANT_TIMEOUT_MS = "1000";
});

test.after(async () => {
  await fermerServeur(fauxAssistant);
  if (serveur) {
    await new Promise((resolve) => serveur.close(resolve));
  }
  base.close();
  fs.rmSync(dossierTemporaire, { recursive: true, force: true });
  delete process.env.ASSISTANT_BASE_URL;
  delete process.env.ASSISTANT_TIMEOUT_MS;
});

test("POST /api/assistant/revision - protections et relais", async (t) => {
  await t.test("refuse un utilisateur non connecté", async () => {
    const { reponse, donnees } = await api("/api/assistant/revision", {
      corps: CORPS_VALIDE,
    });
    assert.equal(reponse.status, 401);
    assert.equal(donnees.erreur, "Connectez-vous pour accéder à cette page.");
  });

  await t.test("refuse un utilisateur en attente", async () => {
    const { reponse, donnees } = await api("/api/assistant/revision", {
      cookie: cookieAttente,
      corps: CORPS_VALIDE,
    });
    assert.equal(reponse.status, 403);
    assert.equal(donnees.erreur, MESSAGE_ATTENTE);
  });

  await t.test("refuse les données invalides", async () => {
    const cas = [
      {},
      { subject: "", document: "" },
      { subject: "a".repeat(301) },
      { level: "a".repeat(61), subject: "ok" },
      { document: "a".repeat(20001) },
      { subject: 42 },
    ];
    for (const corps of cas) {
      const { reponse, donnees } = await api("/api/assistant/revision", {
        cookie: cookieValide,
        corps,
      });
      assert.equal(reponse.status, 400);
      assert.equal(donnees.erreur, "Données de génération invalides.");
      assert.equal(Object.hasOwn(donnees, "fiche"), false);
    }
  });

  await t.test("génère une fiche pour un utilisateur autorisé", async () => {
    let recu = null;
    comportementAssistant = async (req, res) => {
      let corps = "";
      for await (const chunk of req) corps += chunk;
      recu = { method: req.method, url: req.url, body: JSON.parse(corps) };
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ fiche: "## Fiche\nContenu" }));
    };

    const { reponse, donnees } = await api("/api/assistant/revision", {
      cookie: cookieValide,
      corps: { subject: "  Les boucles  ", level: " L1 ", document: "  " },
    });

    assert.equal(reponse.status, 200);
    assert.deepEqual(donnees, { fiche: "## Fiche\nContenu" });
    assert.deepEqual(recu, {
      method: "POST",
      url: "/api/v1/revision/generate",
      body: { subject: "Les boucles", level: "L1", document: "" },
    });
  });

  await t.test("renvoie 502 quand l'assistant est inaccessible", async () => {
    process.env.ASSISTANT_BASE_URL = "http://127.0.0.1:1";
    const { reponse, donnees, texte } = await api("/api/assistant/revision", {
      cookie: cookieValide,
      corps: CORPS_VALIDE,
    });
    assert.equal(reponse.status, 502);
    assert.equal(donnees.erreur, "Le service de génération est indisponible.");
    assert.equal(texte.includes("ECONNREFUSED"), false);
    process.env.ASSISTANT_BASE_URL = fauxAssistantUrl;
  });

  await t.test("renvoie 504 en cas de dépassement du délai", async () => {
    process.env.ASSISTANT_TIMEOUT_MS = "50";
    comportementAssistant = async (_req, res) => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ fiche: "trop tard" }));
    };

    const { reponse, donnees } = await api("/api/assistant/revision", {
      cookie: cookieValide,
      corps: CORPS_VALIDE,
    });
    assert.equal(reponse.status, 504);
    assert.equal(donnees.erreur, "Le service de génération met trop de temps à répondre.");
    process.env.ASSISTANT_TIMEOUT_MS = "1000";
  });

  await t.test("renvoie 502 pour une réponse invalide de l'assistant", async () => {
    const reponsesInvalides = [
      { status: 200, body: { fiche: "" } },
      { status: 200, body: { fiche: "   " } },
      { status: 200, body: { autre: "x" } },
      { status: 200, body: "pas-un-objet" },
      { status: 200, raw: "pas du json" },
      { status: 500, body: { fiche: "ok" } },
    ];

    for (const cas of reponsesInvalides) {
      comportementAssistant = async (_req, res) => {
        res.writeHead(cas.status, { "Content-Type": "application/json" });
        res.end(cas.raw || JSON.stringify(cas.body));
      };
      const { reponse, donnees, texte } = await api("/api/assistant/revision", {
        cookie: cookieValide,
        corps: CORPS_VALIDE,
      });
      assert.equal(reponse.status, 502);
      assert.equal(donnees.erreur, "Le service de génération est indisponible.");
      assert.equal(texte.includes("stack"), false);
    }
  });

  await t.test("ne fuit jamais les détails internes de l'assistant", async () => {
    comportementAssistant = async (_req, res) => {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          erreur: "SECRET_INTERNE",
          stack: "/srv/app.js:1",
          token: "abc",
        })
      );
    };

    const { reponse, donnees, texte } = await api("/api/assistant/revision", {
      cookie: cookieValide,
      corps: CORPS_VALIDE,
    });

    assert.equal(reponse.status, 502);
    assert.deepEqual(donnees, {
      erreur: "Le service de génération est indisponible.",
    });
    assert.equal(texte.includes("SECRET_INTERNE"), false);
    assert.equal(texte.includes("/srv/app.js"), false);
    assert.equal(texte.includes("token"), false);
  });
});
