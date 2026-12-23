/*
 * services/progression-matieres.js
 * Calcule le résumé de progression d'un étudiant, matière par matière.
 *
 * Pourquoi ce service est séparé de la route : le calcul doit rester le même
 * partout. La page Révision et l'espace étudiant lisent tous les deux cette
 * réponse, sans refaire les règles chacun de leur côté.
 *
 * Depuis la migration, les compteurs viennent des VUES SQL
 * (v_progression_modules et v_progression_matieres) : une seule source de
 * vérité, aucune donnée dupliquée. Ce service ne fait qu'assembler les vues
 * avec le catalogue (titres, ordre) et les barrières d'accès (offres,
 * déblocage) pour construire le JSON attendu par l'interface.
 *
 * On ne renvoie que des compteurs, un score, une date et des titres de modules.
 * Aucune question de quiz, aucune solution de TD ne sort d'ici.
 */

const { peutAcceder } = require("./acces");
const { verifierProgression } = require("./progression");

// Un TD est validé dès qu'un rendu non refusé existe : c'est la définition de
// la vue v_progression_modules (statut_validation 'non_evalue' ou 'accepte').
function tdValide(base, utilisateurId, moduleId) {
  const ligne = base
    .prepare(
      `SELECT td_valide FROM v_progression_modules
       WHERE utilisateur_id = ? AND module_id = ?`
    )
    .get(utilisateurId, moduleId);
  return Boolean(ligne && ligne.td_valide);
}

// Reprend exactement l'ordre des barrières des routes quiz et TD.
function moduleAccessible(base, utilisateur, module, type) {
  const acces = peutAcceder(utilisateur, module, type);
  if (!acces.autorise) {
    return false;
  }
  return verifierProgression(base, utilisateur, module).autorise;
}

function construireProgressionMatieres(base, utilisateur) {
  // 1. Le catalogue donne les noms, slugs et ordres d'affichage.
  const lignes = base
    .prepare(
      `SELECT mat.slug AS matiere_slug,
              mat.nom AS matiere_nom,
              mat.ordre_affichage AS matiere_ordre,
              mat.id AS matiere_id,
              m.id AS module_id,
              m.slug AS module_slug,
              m.titre AS module_titre,
              m.ordre_affichage,
              m.offert,
              cq.statut AS quiz_statut,
              ct.statut AS td_statut,
              (SELECT COUNT(*) FROM quiz q WHERE q.module_id = m.id) AS a_quiz,
              (SELECT COUNT(*) FROM td t WHERE t.module_id = m.id) AS a_td
       FROM matieres mat
       LEFT JOIN modules m ON m.matiere_id = mat.id
       LEFT JOIN contenus cq ON cq.module_id = m.id AND cq.type = 'quiz'
       LEFT JOIN contenus ct ON ct.module_id = m.id AND ct.type = 'td'
       ORDER BY mat.ordre_affichage, m.ordre_affichage`
    )
    .all();

  // 2. Les deux vues calculent toute la progression, uniquement pour ce
  // compte, et excluent déjà le contenu non publié.
  const parModule = new Map();
  for (const ligne of base
    .prepare(
      `SELECT module_id, quiz_publie, td_publie, quiz_reussi,
              meilleur_score_quiz, td_valide, derniere_activite
       FROM v_progression_modules
       WHERE utilisateur_id = ?`
    )
    .all(utilisateur.id)) {
    parModule.set(ligne.module_id, ligne);
  }

  const parMatiere = new Map();
  for (const ligne of base
    .prepare(
      `SELECT matiere_id, quiz_publies, td_publies, quiz_reussis,
              td_valides, meilleur_score, derniere_activite
       FROM v_progression_matieres
       WHERE utilisateur_id = ?`
    )
    .all(utilisateur.id)) {
    parMatiere.set(ligne.matiere_id, ligne);
  }

  const matieres = [];
  let matiere = null;

  lignes.forEach(function (ligne) {
    if (!matiere || matiere.slug !== ligne.matiere_slug) {
      const agg = parMatiere.get(ligne.matiere_id);
      matiere = {
        slug: ligne.matiere_slug,
        nom: ligne.matiere_nom,
        quizReussis: agg ? agg.quiz_reussis : 0,
        quizPublies: agg ? agg.quiz_publies : 0,
        tdValides: agg ? agg.td_valides : 0,
        tdPublies: agg ? agg.td_publies : 0,
        meilleurScore: agg ? agg.meilleur_score : null,
        derniereActivite: agg ? agg.derniere_activite : null,
        pourcentage: 0,
        commence: false,
        termine: false,
        prochainModule: null,
      };
      matieres.push(matiere);
    }

    // Une matière sans module produit une ligne vide à cause du LEFT JOIN.
    if (!ligne.module_id) {
      return;
    }

    const vue = parModule.get(ligne.module_id) || {};
    const quizPublie = Boolean(vue.quiz_publie);
    const tdPublie = Boolean(vue.td_publie);
    const quizReussi = Boolean(vue.quiz_reussi);
    const tdOk = Boolean(vue.td_valide);

    /*
     * Prochain module : le premier module, dans l'ordre, qui a encore un
     * contenu publié à faire ET que l'étudiant peut réellement ouvrir.
     * On teste le quiz avant le TD dans un même module.
     */
    if (!matiere.prochainModule) {
      if (
        quizPublie &&
        !quizReussi &&
        moduleAccessible(base, utilisateur, ligne, "quiz")
      ) {
        matiere.prochainModule = {
          slug: ligne.module_slug,
          titre: ligne.module_titre,
          type: "quiz",
        };
      } else if (
        tdPublie &&
        !tdOk &&
        moduleAccessible(base, utilisateur, ligne, "td")
      ) {
        matiere.prochainModule = {
          slug: ligne.module_slug,
          titre: ligne.module_titre,
          type: "td",
        };
      }
    }
  });

  matieres.forEach(function (element) {
    const total = element.quizPublies + element.tdPublies;
    const faits = element.quizReussis + element.tdValides;

    element.pourcentage =
      total === 0 ? 0 : Math.round((faits / total) * 100);
    element.commence = element.derniereActivite !== null;
    element.termine = total > 0 && faits === total;
  });

  return matieres;
}

module.exports = { construireProgressionMatieres, tdValide };
