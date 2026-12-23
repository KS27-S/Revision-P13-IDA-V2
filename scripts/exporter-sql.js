/*
 * scripts/exporter-sql.js
 * Écrit un export .sql lisible (schéma + données) de la base réelle.
 *
 * Pourquoi un export en plus de la copie .db : on peut l'ouvrir dans un
 * éditeur de texte, vérifier les tables ou importer la base avec sqlite3.
 * Le fichier va dans sauvegardes-bd/, ignoré par Git car il contient des
 * données personnelles.
 */

const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const Database = require("better-sqlite3");
const { exporterSql } = require("../db/sauvegarde");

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
  const resultat = exporterSql(base);
  base.close();
  console.log(`Export SQL : ${resultat.chemin} (${resultat.compteurLignes} lignes)`);
}
