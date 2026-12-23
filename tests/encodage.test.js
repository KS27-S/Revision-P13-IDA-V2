/*
 * tests/encodage.test.js
 * Empêche le retour des accents cassés dans les fichiers texte du projet.
 *
 * Pourquoi ce test : un fichier UTF-8 relu comme du Windows-1252 casse les
 * accents et affiche des caractères parasites. Autre cas rencontré : une
 * mauvaise conversion a remplacé certains accents par un simple "?" (ex.
 * "génération" écrit "g" + "?" + "n" + ...), ce qui perd l'information. Le contrôle lit tous
 * les fichiers texte et échoue dès qu'une séquence de double encodage, un BOM
 * ou un accent remplacé par "?" réapparaît.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const RACINE = path.resolve(__dirname, "..");
const EXTENSIONS = new Set([
  ".html",
  ".css",
  ".js",
  ".json",
  ".md",
  ".markdown",
  ".sql",
  ".txt",
  ".yml",
  ".yaml",
  ".xml",
  ".csv",
  ".example",
]);
const NOMS_SPECIAUX = new Set([".editorconfig", ".gitignore", ".env.example"]);

// Dossiers ignorés : dépendances, historique git, et bibliothèques tierces copiées
// telles quelles (minifiées). On ne les a pas écrites : notre contrôle d'encodage
// cible NOS fichiers (textes utilisateur/commentaires), pas le code minifié tiers.
const DOSSIERS_IGNORES = new Set(["node_modules", ".git", "vendor"]);

// Les séquences sont écrites avec des échappements Unicode pour que ce fichier
// de test ne se signale pas lui-même pendant le balayage.
const MOTIF_ENCODAGE =
  /[\u00c3\u00c2][\u0080-\u00bf]|\u00c3\u0192|\u00c5[\u2018-\u201d\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u00a1\u00a9]|\u00e2[\u20ac\u2039][\s\S]|\ufeff|\ufffd/g;

// Détecte un accent perdu remplacé par "?" dans du texte français destiné à
// l'utilisateur (ex. le mot "génération" abîmé). On cherche : une lettre, puis "?", puis une
// lettre. Des exceptions évitent les vrais usages du point d'interrogation.
const MOTIF_ACCENT_PERDU = /[A-Za-zÀ-ÿ]\?[A-Za-zÀ-ÿ]/g;

// Lignes où le "?" est normal (et pas un accent cassé).
const EXCEPTIONS_ACCENT_PERDU = [
  /https?:\/\//i,   // adresses web / URL
  /url\(/i,         // url(...) en CSS
  /\?v=\d/,        // paramètre de version (?v=2)
  /\.html\?/,      // liens de page avec paramètres
  /\.php\?/,       // liens PHP avec paramètres
  /\?\./,          // opérateur chaînage optionnel (?.)
  /\?\?/,          // opérateur de coalescence (??)
  /statut=/,       // chaîne de requête
  /\bcharset\s*=/i, // meta charset
];

function fichiersTexte(dossier, resultat = []) {
  for (const entree of fs.readdirSync(dossier, { withFileTypes: true })) {
    if (DOSSIERS_IGNORES.has(entree.name)) {
      continue;
    }
    const chemin = path.join(dossier, entree.name);
    if (entree.isDirectory()) {
      fichiersTexte(chemin, resultat);
      continue;
    }
    if (!EXTENSIONS.has(path.extname(entree.name)) && !NOMS_SPECIAUX.has(entree.name)) {
      continue;
    }
    resultat.push(chemin);
  }
  return resultat;
}

test("les fichiers texte restent en UTF-8 sans BOM et sans accents doubles", () => {
  const defauts = [];

  for (const fichier of fichiersTexte(RACINE)) {
    const octets = fs.readFileSync(fichier);
    const texte = octets.toString("utf8");
    const sequences = texte.match(new RegExp(MOTIF_ENCODAGE.source, "g")) || [];
    const bom =
      octets.length >= 3 &&
      octets[0] === 0xef &&
      octets[1] === 0xbb &&
      octets[2] === 0xbf;

    // Repère les "?" qui remplacent un accent (lettre + ? + lettre), ligne par ligne,
    // en ignorant les cas où "?" est normal (URL, opérateurs, etc.).
    const accentsPerdus = [];
    const lignes = texte.split(/\r?\n/);
    for (let i = 0; i < lignes.length; i++) {
      const ligne = lignes[i];
      if (!new RegExp(MOTIF_ACCENT_PERDU.source).test(ligne)) {
        continue;
      }
      const estException = EXCEPTIONS_ACCENT_PERDU.some((motif) => motif.test(ligne));
      if (!estException) {
        accentsPerdus.push(`ligne ${i + 1} : ${ligne.trim().slice(0, 120)}`);
      }
    }

    if (sequences.length > 0 || bom || accentsPerdus.length > 0) {
      const details = [];
      if (sequences.length > 0) {
        details.push(`${sequences.length} séquence(s) de double encodage`);
      }
      if (bom) {
        details.push("BOM en tête de fichier");
      }
      if (accentsPerdus.length > 0) {
        details.push(`accent(s) remplacé(s) par "?" : ${accentsPerdus.join(" | ")}`);
      }
      defauts.push(`${path.relative(RACINE, fichier)} : ${details.join(", ")}`);
    }
  }

  assert.deepEqual(
    defauts,
    [],
    `Encodage à corriger :\n- ${defauts.join("\n- ")}`
  );
});
