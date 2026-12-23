/*
 * espace-etudiant.js
 * Remplit « Ma progression » depuis /api/progression et « Mon abonnement »
 * depuis /api/mon-abonnement.
 *
 * Le navigateur ne calcule rien : les pourcentages, l'offre, la date de fin et
 * les jours restants viennent du serveur. C'est important car ces valeurs
 * doivent être les mêmes pour tout le monde, même si l'horloge du téléphone est
 * fausse.
 */

const zoneAbonnement = document.getElementById("abonnement-contenu");
const zoneProgression = document.getElementById("progression-matieres");

function creerParagraphe(texte) {
  const element = document.createElement("p");
  element.textContent = texte;
  return element;
}

// "2026-12-15 10:30:00" -> "15/12/2026" en français.
function formaterDate(texteDate) {
  if (!texteDate) {
    return "date inconnue";
  }
  const date = new Date(texteDate.replace(" ", "T") + "Z");
  return date.toLocaleDateString("fr-FR");
}

// Une ligne = une matière. Le pourcentage et la largeur de la barre viennent
// tous les deux de /api/progression : le navigateur ne recalcule pas la règle.
function creerLigneProgression(matiere) {
  const ligne = document.createElement("div");
  ligne.className = "progression-ligne";
  ligne.style.setProperty("--progression", `${matiere.pourcentage}%`);

  const entete = document.createElement("div");
  entete.className = "progression-entete";
  const nom = document.createElement("span");
  nom.textContent = matiere.nom;
  const valeur = document.createElement("span");
  valeur.textContent = `${matiere.pourcentage} %`;
  entete.appendChild(nom);
  entete.appendChild(valeur);

  const barre = document.createElement("div");
  barre.className = "barre-progression";
  barre.setAttribute("role", "progressbar");
  barre.setAttribute("aria-valuemin", "0");
  barre.setAttribute("aria-valuemax", "100");
  barre.setAttribute("aria-valuenow", String(matiere.pourcentage));
  barre.setAttribute("aria-label", `Progression en ${matiere.nom}`);
  const remplissage = document.createElement("span");
  remplissage.setAttribute("aria-hidden", "true");
  barre.appendChild(remplissage);

  ligne.appendChild(entete);
  ligne.appendChild(barre);
  return ligne;
}

async function chargerProgression() {
  if (!zoneProgression) {
    return;
  }

  try {
    const reponse = await fetch("/api/progression", {
      headers: { Accept: "application/json" },
    });
    const resultat = await reponse.json();

    if (!reponse.ok) {
      // 401/403 : le serveur a déjà décidé, on affiche son message.
      zoneProgression.replaceChildren(
        creerParagraphe(resultat.erreur || "Progression indisponible.")
      );
      return;
    }

    zoneProgression.replaceChildren();
    const matieres = Array.isArray(resultat.matieres) ? resultat.matieres : [];

    if (matieres.length === 0) {
      zoneProgression.appendChild(
        creerParagraphe("Aucune matière n'est encore disponible.")
      );
      return;
    }

    matieres.forEach(function (matiere) {
      zoneProgression.appendChild(creerLigneProgression(matiere));
    });
  } catch (erreur) {
    zoneProgression.replaceChildren(
      creerParagraphe("Le serveur est indisponible.")
    );
  }
}

async function chargerMonAbonnement() {
  if (!zoneAbonnement) {
    return;
  }

  try {
    const reponse = await fetch("/api/mon-abonnement", {
      headers: { Accept: "application/json" },
    });
    const resultat = await reponse.json();

    if (!reponse.ok) {
      // 401/403 : le serveur a déjà décidé, on affiche simplement son message.
      zoneAbonnement.replaceChildren(
        creerParagraphe(resultat.erreur || "Abonnement indisponible.")
      );
      return;
    }

    zoneAbonnement.replaceChildren();
    const abonnement = resultat.abonnement;

    if (!abonnement) {
      zoneAbonnement.appendChild(creerParagraphe("Aucun abonnement actif."));
      if (Array.isArray(resultat.offres) && resultat.offres.length > 0) {
        zoneAbonnement.appendChild(
          creerParagraphe(
            "Offres disponibles : " +
              resultat.offres.map(function (offre) {
                return `${offre.nom} (${offre.prix_fcfa} F)`;
              }).join(", ") +
              "."
          )
        );
      }
      return;
    }

    const titre = document.createElement("h3");
    titre.textContent = abonnement.offreNom;
    zoneAbonnement.appendChild(titre);
    zoneAbonnement.appendChild(
      creerParagraphe(`Valable jusqu'au ${formaterDate(abonnement.dateFin)}.`)
    );
    zoneAbonnement.appendChild(
      creerParagraphe(`Jours restants : ${abonnement.joursRestants}.`)
    );
    if (abonnement.referencePaiement) {
      zoneAbonnement.appendChild(
        creerParagraphe(`Référence Wave : ${abonnement.referencePaiement}`)
      );
    }
  } catch (erreur) {
    zoneAbonnement.replaceChildren(
      creerParagraphe("Le serveur est indisponible.")
    );
  }
}

chargerMonAbonnement();
chargerProgression();
