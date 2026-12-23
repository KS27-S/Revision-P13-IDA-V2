/*
 * routes/progression.js
 * Route personnelle utilisée par la page Révision et l'espace étudiant.
 *
 * Pourquoi elle est séparée de /api/revision : /api/revision est publique et
 * montre les matières à tout le monde. Ici, on ne répond qu'à l'étudiant
 * connecté, et uniquement avec SA progression. Aucun identifiant d'étudiant
 * n'est accepté dans l'adresse : impossible de demander la progression d'un
 * autre compte en modifiant l'URL.
 */

const express = require("express");
const base = require("../db/connexion");
const {
  exigerConnexion,
  exigerStatutValide,
} = require("../middleware/authentification");
const {
  construireProgressionMatieres,
} = require("../services/progression-matieres");

const router = express.Router();

// Mêmes barrières que les routes quiz et TD : connecté, puis compte validé.
router.use(exigerConnexion, exigerStatutValide);

router.get("/", function (req, res) {
  // Donnée personnelle : le navigateur ne doit pas la garder en cache, sinon
  // un autre utilisateur du même appareil pourrait la revoir après déconnexion.
  res.set("Cache-Control", "no-store");
  try {
    return res.json({
      matieres: construireProgressionMatieres(base, req.utilisateur),
    });
  } catch (erreur) {
    console.error("Lecture de la progression impossible :", erreur.message);
    return res.status(500).json({ erreur: "Erreur interne du serveur." });
  }
});

module.exports = router;
