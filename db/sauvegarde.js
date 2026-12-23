/*
 * db/sauvegarde.js
 * Protège la vraie base avant chaque migration et fournit les commandes
 * npm run sauvegarde-bd / npm run exporter-sql.
 *
 * Pourquoi deux formats :
 *   - une copie .db complète et prête à remettre en place (API de sauvegarde
 *     de SQLite, sûre même quand le serveur tourne) ;
 *   - un export .sql lisible en UTF-8 (schéma + données), pratique pour
 *     vérifier ou réparer la base à la main.
 *
 * Les fichiers vont dans sauvegardes-bd/ (ignoré par Git) : ils contiennent
 * les mêmes données personnelles que la base et ne doivent jamais être commités.
 */

const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.resolve(__dirname, "..");
const NOMBRE_SAUVEGARDES = 14;
const MOTIF_GROUPE = /^(\d{4}-\d{2}-\d{2}_\d{2}h\d{2}m\d{2}s)\.(db|sql)$/;

// Quand on travaille sur la vraie base (dans donnees/), les sauvegardes vont
// dans sauvegardes-bd/ à la racine du projet. Pour une base temporaire de test
// (hors du projet), on les met à côté d'elle pour ne pas polluer le dépôt.
function dossierSauvegardesPour(cheminBase) {
  if (process.env.SAUVEGARDES_DIR) {
    return path.resolve(process.env.SAUVEGARDES_DIR);
  }
  const relatif = path.relative(RACINE, cheminBase);
  const dansLeProjet =
    relatif !== "" && !relatif.startsWith("..") && !path.isAbsolute(relatif);
  return dansLeProjet
    ? path.join(RACINE, "sauvegardes-bd")
    : path.join(path.dirname(cheminBase), "sauvegardes-bd");
}

// Horodatage local lisible et sans caractère interdit dans un nom de fichier.
function horodatage(date = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}h${p(date.getMinutes())}m${p(date.getSeconds())}s`;
}

// Échappe une valeur SQL pour l'export : NULL, entier, réel, blob ou texte.
function valeurSql(valeur) {
  if (valeur === null || valeur === undefined) return "NULL";
  if (typeof valeur === "number") return String(valeur);
  if (Buffer.isBuffer(valeur)) return `X'${valeur.toString("hex")}'`;
  return `'${String(valeur).replace(/'/g, "''")}'`;
}

// Échappe un identifiant SQL (nom de table ou de colonne) avec des guillemets.
function identifiantSql(nom) {
  return `"${String(nom).replace(/"/g, '""')}"`;
}

// Chemin libre pour une sauvegarde, même si deux migrations tournent dans la même seconde.
function cheminLibre(dossier, prefixe, extension) {
  const debut = `${prefixe}.${extension}`;
  let candidat = path.join(dossier, debut);
  let compteur = 1;
  while (fs.existsSync(candidat)) {
    candidat = path.join(dossier, `${prefixe}-${compteur}.${extension}`);
    compteur += 1;
  }
  return candidat;
}

// Copie synchrone et cohérente, utilisée juste avant une migration au démarrage.
// VACUUM INTO lit la base et son journal WAL d'un seul coup : pas de fichier
// partiel, même si la base est en mode WAL.
function creerSauvegardeSync(base, { dossier, etiquette = "", prefixe = horodatage() } = {}) {
  const cheminBase = path.resolve(base.name);
  const cibleDossier = dossier || dossierSauvegardesPour(cheminBase);
  fs.mkdirSync(cibleDossier, { recursive: true });
  const prefixeFinal = `${prefixe}${etiquette ? `_${etiquette}` : ""}`;
  const chemin = cheminLibre(cibleDossier, prefixeFinal, "db");
  // Les guillemets simples sont doublés pour éviter toute injection dans le chemin.
  const sql = `VACUUM INTO '${chemin.replace(/'/g, "''")}'`;
  base.exec(sql);
  nettoyerSauvegardes(cibleDossier);
  return chemin;
}

// Copie asynchrone via l'API officielle db.backup() : sûre pendant que le
// serveur répond, utilisée par npm run sauvegarde-bd.
async function creerSauvegarde(base, { dossier, prefixe = horodatage() } = {}) {
  const cheminBase = path.resolve(base.name);
  const cibleDossier = dossier || dossierSauvegardesPour(cheminBase);
  fs.mkdirSync(cibleDossier, { recursive: true });
  const chemin = cheminLibre(cibleDossier, prefixe, "db");
  await base.backup(chemin);
  nettoyerSauvegardes(cibleDossier);
  return chemin;
}

// Écrit un fichier .sql lisible : schéma complet (tables, index, vues) puis
// toutes les lignes, dans l'ordre de création enregistré par SQLite.
function exporterSql(base, { dossier, prefixe = horodatage() } = {}) {
  const cheminBase = path.resolve(base.name);
  const cibleDossier = dossier || dossierSauvegardesPour(cheminBase);
  fs.mkdirSync(cibleDossier, { recursive: true });
  const chemin = cheminLibre(cibleDossier, prefixe, "sql");
  const lignes = [
    "-- Export lisible de la base IDA P13 (schéma + données).",
    "-- Encodé en UTF-8 sans BOM. Contient des données personnelles : ne pas committer.",
    "-- Pour restaurer : recreer une base vide avec npm run init-bd, puis importer ce fichier.",
    "PRAGMA foreign_keys = OFF;",
    "BEGIN TRANSACTION;",
    "",
  ];

  const objets = base
    .prepare("SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name != 'sqlite_sequence' ORDER BY rowid")
    .all();

  let compteurLignes = 0;
  for (const objet of objets) {
    lignes.push(`-- ${objet.type} ${objet.name}`);
    lignes.push(`${objet.sql.replace(/;\s*$/, "")};`);
    lignes.push("");
    if (objet.type === "table") {
      const colonnes = base
        .prepare(`PRAGMA table_info(${identifiantSql(objet.name)})`)
        .all();
      const noms = colonnes.map((colonne) => identifiantSql(colonne.name));
      const donnees = base
        .prepare(`SELECT * FROM ${identifiantSql(objet.name)}`)
        .all();
      for (const ligne of donnees) {
        const valeurs = colonnes.map((colonne) => valeurSql(ligne[colonne.name]));
        lignes.push(
          `INSERT INTO ${identifiantSql(objet.name)} (${noms.join(", ")}) VALUES (${valeurs.join(", ")});`
        );
        compteurLignes += 1;
      }
      lignes.push("");
    }
  }

  // sqlite_sequence garde le dernier identifiant utilisé par chaque table
  // AUTOINCREMENT : sans ces lignes, un import repartirait de 1 après restauration.
  const sequences = base
    .prepare("SELECT name, seq FROM sqlite_sequence ORDER BY name")
    .all();
  for (const sequence of sequences) {
    lignes.push(
      `INSERT INTO sqlite_sequence (name, seq) VALUES (${valeurSql(sequence.name)}, ${valeurSql(sequence.seq)});`
    );
  }
  if (sequences.length > 0) lignes.push("");

  lignes.push("COMMIT;");
  lignes.push("PRAGMA foreign_keys = ON;");
  lignes.push("");
  fs.writeFileSync(chemin, lignes.join("\n"), { encoding: "utf8", flag: "wx" });
  return { chemin, compteurLignes };
}

// Garde seulement les 14 groupes les plus récents (un groupe = même horodatage,
// avec son .db et/ou son .sql) pour éviter de remplir le disque.
function nettoyerSauvegardes(dossier, aConserver = NOMBRE_SAUVEGARDES) {
  if (!fs.existsSync(dossier)) return 0;
  const groupes = new Map();
  for (const entree of fs.readdirSync(dossier)) {
    const correspondance = MOTIF_GROUPE.exec(entree);
    if (!correspondance) continue;
    const [, horodatageGroupe] = correspondance;
    if (!groupes.has(horodatageGroupe)) groupes.set(horodatageGroupe, new Set());
    groupes.get(horodatageGroupe).add(entree);
  }
  const ordre = [...groupes.keys()].sort().reverse();
  let supprimes = 0;
  for (const ancien of ordre.slice(aConserver)) {
    for (const fichier of groupes.get(ancien)) {
      fs.rmSync(path.join(dossier, fichier), { force: true });
      supprimes += 1;
    }
  }
  return supprimes;
}

module.exports = {
  NOMBRE_SAUVEGARDES,
  dossierSauvegardesPour,
  horodatage,
  creerSauvegardeSync,
  creerSauvegarde,
  exporterSql,
  nettoyerSauvegardes,
};
