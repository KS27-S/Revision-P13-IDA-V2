/*
 * scripts/init-bd.js
 * Crée une base SQLite VIDE à partir du schéma de référence db/schema.sql.
 *
 * Pourquoi refuser d'écraser : ce script ne doit jamais détruire les comptes,
 * abonnements, tentatives ou rendus de donnees/revision-p13.db. Pour faire
 * évoluer une base existante, on passe par db/migrations.js (automatique au
 * démarrage), qui commence par une sauvegarde datée.
 */

const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });

const Database = require("better-sqlite3");

const cheminRelatif =
  process.env.DB_PATH ||
  (process.env.VERCEL === "1" ? "/tmp/revision-p13.db" : "./donnees/revision-p13.db");
const cheminBase = path.resolve(__dirname, "..", cheminRelatif);

if (fs.existsSync(cheminBase)) {
  console.error(`Refus d'écraser une base existante : ${cheminBase}`);
  console.error("Supprime ou déplace d'abord ce fichier si tu veux vraiment repartir de zéro.");
  process.exitCode = 1;
} else {
  fs.mkdirSync(path.dirname(cheminBase), { recursive: true });
  const base = new Database(cheminBase);
  base.pragma("foreign_keys = ON");
  base.pragma("journal_mode = WAL");
  base.exec(fs.readFileSync(path.join(__dirname, "..", "db", "schema.sql"), "utf8"));
  const totalTables = base
    .prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .get().n;
  const totalVues = base.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'view'").get().n;
  base.close();
  console.log(`Base vide créée : ${cheminBase}`);
  console.log(`${totalTables} tables et ${totalVues} vues. Lance npm run init-contenu pour remplir le catalogue.`);
}
