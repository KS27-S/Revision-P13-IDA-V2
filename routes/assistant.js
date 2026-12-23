/*
 * routes/assistant.js
 * Relais sécurisé entre le frontend du site et l'assistant de révision.
 *
 * Le navigateur appelle ce backend, puis ce backend appelle l'assistant en
 * serveur-à-serveur. L'URL interne et les secrets restent côté serveur.
 */

const express = require("express");
const {
  exigerConnexion,
  exigerStatutValide,
} = require("../middleware/authentification");
const { validerDemandeRevision } = require("../middleware/validation");

const router = express.Router();

const MESSAGE_DONNEES_INVALIDES = "Données de génération invalides.";
const MESSAGE_INDISPONIBLE = "Le service de génération est indisponible.";
const MESSAGE_TIMEOUT = "Le service de génération met trop de temps à répondre.";

router.use(exigerConnexion, exigerStatutValide);

router.use((req, res, suite) => {
  if (req.method === "POST" && !req.is("application/json")) {
    return res.status(415).json({ erreur: "Format de requête non accepté." });
  }
  suite();
});

function lireTimeout() {
  const valeur = Number(process.env.ASSISTANT_TIMEOUT_MS);
  if (Number.isInteger(valeur) && valeur > 0) {
    return valeur;
  }
  return 50000;
}

function normaliserBaseUrl() {
  const base = (process.env.ASSISTANT_BASE_URL || "http://localhost:3001").trim();
  return base.replace(/\/+$/, "");
}

router.post("/revision", async (req, res) => {
  const resultat = validerDemandeRevision(req.body || {});
  if (!resultat.valide) {
    return res.status(400).json({ erreur: MESSAGE_DONNEES_INVALIDES });
  }

  const url = `${normaliserBaseUrl()}/api/v1/revision/generate`;
  const timeoutMs = lireTimeout();

  try {
    const reponse = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(resultat.donnees),
      signal: AbortSignal.timeout(timeoutMs),
    });

    let donnees;
    try {
      donnees = await reponse.json();
    } catch (erreur) {
      // Réponse non JSON : on l'indique en console pour le diagnostic.
      console.error("Assistant IA : réponse invalide (JSON attendu), statut", reponse.status);
      return res.status(502).json({ erreur: MESSAGE_INDISPONIBLE });
    }

    if (!reponse.ok) {
      // On affiche le message d'erreur du service IA côté serveur seulement.
      // On limite la taille et on ne touche jamais aux clés/secrets.
      const detail =
        donnees && typeof donnees.erreur === "string"
          ? donnees.erreur.slice(0, 300)
          : "(aucun message)";
      console.error("Assistant IA : erreur du service (statut", reponse.status + ") :", detail);
      return res.status(502).json({ erreur: MESSAGE_INDISPONIBLE });
    }

    if (!donnees || typeof donnees.fiche !== "string" || !donnees.fiche.trim()) {
      // La forme de réponse est mauvaise : on le trace côté serveur.
      console.error("Assistant IA : réponse sans fiche valide (statut", reponse.status + ").");
      return res.status(502).json({ erreur: MESSAGE_INDISPONIBLE });
    }

    return res.json({ fiche: donnees.fiche });
  } catch (erreur) {
    if (
      erreur &&
      (erreur.name === "AbortError" || erreur.name === "TimeoutError")
    ) {
      // Le délai est dépassé : on le signale côté serveur pour comprendre le blocage.
      console.error("Assistant IA : délai dépassé (timeout).");
      return res.status(504).json({ erreur: MESSAGE_TIMEOUT });
    }
    // On affiche la cause réelle côté serveur (service absent, réseau bloqué, etc.).
    // On ne renvoie jamais ce détail au navigateur, et aucune clé n'est affichée.
    console.error("Assistant IA : erreur de connexion au service :", erreur.message);
    return res.status(502).json({ erreur: MESSAGE_INDISPONIBLE });
  }
});

module.exports = router;
