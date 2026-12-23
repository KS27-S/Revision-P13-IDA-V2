/*
 * scripts/sauvegarde-bd.js
 * Écrit une sauvegarde datée de la base réelle, avec son export SQL lisible.
 *
 * Utilise db.backup() (API de sauvegarde en ligne de SQLite) : le fichier est
 * cohérent même si le serveur tourne pendant la copie. Les 14 derniers groupes
 * sont gardés dans sauvegardes-bd/ (dossier ignoré par Git).
 */

const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const Database = require("better-sqlite3");
const { creerSauvegarde, exporterSql, horodatage } = require("../db/sauvegarde");

const cheminRelatif =
  process.env.DB_PATH ||
  (process.env.VERCEL === "1" ? "/tmp/revision-p13.db" : "./donnees/revision-p13.db");
const cheminBase = path.resolve(__dirname, "..", cheminRelatif);

if (!fs.existsSync(cheminBase)) {
  console.error(`Base introuvable : ${cheminBase}`);
  process.exitCode = 1;
} else {
  const base = new Database(cheminBase, { fileMustExist: true });
  base.pragma("foreign_keys = ON");
  const prefixe = horodatage();

  creerSauvegarde(base, { prefixe })
    .then(async (cheminDb) => {
      const exportSql = exporterSql(base, { prefixe });
      console.log(`Sauvegarde binaire : ${cheminDb}`);
      console.log(`Export SQL        : ${exportSql.chemin} (${exportSql.compteurLignes} lignes)`);
      base.close();
    })
    .catch((erreur) => {
      base.close();
      console.error("Échec de la sauvegarde :", erreur.message);
      process.exitCode = 1;
    });
}
