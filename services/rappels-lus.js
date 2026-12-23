/*
 * services/rappels-lus.js
 * Enregistre l'ouverture d'une fiche de rappel sans jamais modifier la
 * progression ni le déblocage des modules.
 *
 * Pourquoi seulement les dates : le cahier parle de « rappel de cours terminé »
 * pour les points et évoque une règle de déblocage à confirmer ([À clarifier]).
 * Comme cette étape ne traite ni points ni classement et qu'aucune règle de
 * lecture validée n'est définie, on ne fait que garder une trace honnête de la
 * première et de la dernière ouverture. Le déblocage reste fondé uniquement
 * sur le quiz du module précédent (voir services/progression.js).
 */

function dateUtc(maintenant) {
  const ms = maintenant || Date.now();
  return new Date(ms).toISOString().replace("T", " ").slice(0, 19);
}

/*
 * Une seule ligne par couple étudiant/module grâce à UNIQUE :
 *  - premiere_ouverture reste figée (preuve de la première lecture) ;
 *  - derniere_ouverture est mise à jour à chaque ouverture.
 * ON CONFLICT évite les doublons même si l'étudiant ouvre deux onglets.
 */
function enregistrerOuverture(base, utilisateurId, moduleId, maintenant) {
  const date = dateUtc(maintenant);
  base
    .prepare(
      `INSERT INTO rappels_lus (utilisateur_id, module_id, premiere_ouverture, derniere_ouverture)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (utilisateur_id, module_id)
       DO UPDATE SET derniere_ouverture = excluded.derniere_ouverture`
    )
    .run(utilisateurId, moduleId, date, date);

  return base
    .prepare(
      `SELECT premiere_ouverture, derniere_ouverture
       FROM rappels_lus
       WHERE utilisateur_id = ? AND module_id = ?`
    )
    .get(utilisateurId, moduleId);
}

module.exports = { enregistrerOuverture };
