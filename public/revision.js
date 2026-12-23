/*
 * revision.js
 * Pilote la page revision.html sans recharger le navigateur.
 *
 * Les quatre niveaux :
 *   1. #/                                  -> la grille des matières ;
 *   2. #/matiere/algorithmique             -> le choix Quiz ou TD ;
 *   3. #/matiere/algorithmique/quiz        -> la liste des modules ;
 *   4. quiz.html?matiere=...&module=...    -> le moteur de quiz existant
 *      (ou td.html pour un TD).
 *
 * Pourquoi des adresses (#/...) : le bouton « Précédent » du navigateur et le
 * partage d'un lien fonctionnent naturellement. Le dernier niveau utilise les
 * pages quiz.html et td.html déjà écrites : on ne réécrit pas le moteur.
 *
 * Règle importante : ce fichier n'a AUCUNE règle d'accès. Il affiche seulement
 * les états renvoyés par /api/revision. C'est le serveur qui décide si un module
 * est ouvert, verrouillé, réservé aux abonnés ou déjà réussi.
 */

// Repères fixes dans le HTML (voir revision.html).
const zoneRevision = document.getElementById("zone-revision");
const filAriane = document.getElementById("fil-ariane");
const ficheProgression = document.getElementById("fiche-progression");

// Ces variables sont remplies au démarrage par chargerDonnees().
let catalogue = null;
let imagesParNom = {};
let progressionParMatiere = new Map();
let progressionErreur = null;

// Bouton de la carte qui a ouvert la fiche, pour remettre aria-expanded à faux.
let boutonProgressionActif = null;

// Couleurs de secours quand une matière n'a pas d'image : on réutilise la
// palette du site, sans dépendre d'un fichier supplémentaire.
const COULEURS_SECOURS = [
  "#0788d9",
  "#204050",
  "#e08020",
  "#10a040",
  "#0b9fd6",
  "#a85a0b",
  "#056aa8",
  "#176b3a",
];

// Retient le menu de raccourcis actuellement ouvert, pour pouvoir le fermer.
let menuActif = null;

/* --------------------------------------------------------------------------
 * Petites fabriques d'éléments : elles évitent de répéter createElement.
 * ------------------------------------------------------------------------ */

function creer(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) {
    element.className = classe;
  }
  if (texte !== undefined) {
    element.textContent = texte;
  }
  return element;
}

function creerLien(texte, href, classe) {
  const lien = creer("a", classe, texte);
  lien.href = href;
  return lien;
}

// Décode un morceau d'adresse sans casser la page si le lien est mal encodé.
function decoderMorceau(morceau) {
  try {
    return decodeURIComponent(morceau);
  } catch (erreur) {
    return morceau;
  }
}

/* --------------------------------------------------------------------------
 * Images des matières : une image si le fichier public/images-matieres.json la
 * cite, sinon un fond coloré avec l'initiale.
 * ------------------------------------------------------------------------ */

function creerInitiale(matiere) {
  const initiale = creer(
    "span",
    "visuel-matiere__initiale",
    (matiere.nom || "?").trim().charAt(0).toUpperCase()
  );
  initiale.setAttribute("aria-hidden", "true");
  return initiale;
}

// Renvoie la progression déjà chargée, ou un résumé vide pour un visiteur.
function progressionDe(matiere) {
  return (
    progressionParMatiere.get(matiere.slug) || {
      pourcentage: 0,
      quizReussis: 0,
      quizPublies: 0,
      tdValides: 0,
      tdPublies: 0,
      meilleurScore: null,
      derniereActivite: null,
      commence: false,
      termine: false,
      prochainModule: null,
    }
  );
}

/*
 * La pastille de la carte devient un anneau de progression.
 * On garde exactement la place et la taille de l'ancien engrenage. Le chiffre
 * est décoratif pour l'œil, mais le nom accessible du bouton donne le détail.
 */
function creerPastilleProgression(matiere) {
  const donnees = progressionDe(matiere);
  const pourcentage = donnees.pourcentage;
  const bouton = creer("button", "carte-matiere__progression");
  bouton.type = "button";
  bouton.style.setProperty("--progression", `${pourcentage}%`);
  bouton.setAttribute("aria-haspopup", "dialog");
  bouton.setAttribute("aria-controls", "fiche-progression");
  bouton.setAttribute("aria-expanded", "false");
  bouton.setAttribute(
    "aria-label",
    `Ma progression en ${matiere.nom} : ${pourcentage} %`
  );

  const valeur = creer(
    "span",
    "carte-matiere__progression-valeur",
    `${pourcentage}%`
  );
  // Le libellé du bouton contient déjà le pourcentage : on évite de le lire deux fois.
  valeur.setAttribute("aria-hidden", "true");
  bouton.appendChild(valeur);

  bouton.addEventListener("click", function (evenement) {
    // Sans ces deux lignes, le lien étiré de la carte ouvrirait aussi la matière.
    evenement.preventDefault();
    evenement.stopPropagation();
    ouvrirFicheProgression(matiere, bouton);
  });

  return bouton;
}

/*
 * Construit le visuel d'une matière.
 * classeConteneur  : "carte-matiere__media" (grande image) ou
 *                    "entete-matiere__media" (petite image du niveau 2).
 * avecProgression  : vrai seulement pour les cartes du niveau 1.
 */
function creerVisuel(matiere, index, classeConteneur, avecProgression) {
  const conteneur = creer("div", `visuel-matiere ${classeConteneur}`);
  conteneur.style.backgroundColor =
    COULEURS_SECOURS[index % COULEURS_SECOURS.length];

  const fichier = imagesParNom[matiere.nom];
  if (fichier) {
    const image = creer("img", "visuel-matiere__image");
    // encodeURI gère les espaces et les accents des noms de fichiers.
    image.src = encodeURI(`image/${fichier}`);
    image.alt = `Illustration de la matière ${matiere.nom}`;
    image.loading = "lazy";
    // Si le fichier est introuvable, on remplace l'image par l'initiale.
    image.addEventListener("error", function () {
      image.remove();
      conteneur.appendChild(creerInitiale(matiere));
    });
    conteneur.appendChild(image);
  } else {
    conteneur.appendChild(creerInitiale(matiere));
  }

  if (avecProgression) {
    conteneur.appendChild(creerPastilleProgression(matiere));
  }
  return conteneur;
}

/* --------------------------------------------------------------------------
 * Niveau 1 : la grille des cartes de matières.
 * ------------------------------------------------------------------------ */

function fermerMenus() {
  if (!menuActif) {
    return;
  }
  menuActif.liste.hidden = true;
  menuActif.bouton.setAttribute("aria-expanded", "false");
  menuActif = null;
}

function basculerMenu(bouton, liste) {
  const doitOuvrir = liste.hidden;
  // Une fiche de progression et un menu ⋮ ne doivent jamais rester ouverts ensemble.
  fermerFicheProgression();
  fermerMenus();

  if (!doitOuvrir) {
    return;
  }

  liste.hidden = false;
  bouton.setAttribute("aria-expanded", "true");
  menuActif = { bouton, liste };

  // On place le focus sur le premier raccourci : au clavier, on peut ensuite
  // passer de « Quiz » à « TD » avec Tab, puis fermer avec Échap.
  const premierLien = liste.querySelector("a");
  if (premierLien) {
    premierLien.focus();
  }
}

function creerMenuRaccourcis(matiere) {
  const conteneur = creer("div", "carte-matiere__menu");
  const idMenu = `menu-raccourcis-${matiere.slug}`;

  const bouton = creer("button", "bouton-raccourcis", "⋮");
  bouton.type = "button";
  bouton.setAttribute("aria-expanded", "false");
  bouton.setAttribute("aria-controls", idMenu);
  bouton.setAttribute(
    "aria-label",
    `Afficher les raccourcis Quiz et TD de ${matiere.nom}`
  );

  const liste = creer("ul", "menu-raccourcis");
  liste.id = idMenu;
  liste.hidden = true;

  const slug = encodeURIComponent(matiere.slug);
  const itemQuiz = creer("li");
  const lienQuiz = creerLien("Quiz", `#/matiere/${slug}/quiz`);
  itemQuiz.appendChild(lienQuiz);

  const itemTd = creer("li");
  const lienTd = creerLien("TD", `#/matiere/${slug}/td`);
  itemTd.appendChild(lienTd);

  liste.appendChild(itemQuiz);
  liste.appendChild(itemTd);

  bouton.addEventListener("click", function (evenement) {
    // On empêche le clic de remonter jusqu'au lien invisible qui couvre la
    // carte : sans cela, cliquer sur ⋮ ouvrirait aussi la page de la matière.
    evenement.preventDefault();
    evenement.stopPropagation();
    basculerMenu(bouton, liste);
  });

  conteneur.appendChild(bouton);
  conteneur.appendChild(liste);
  return conteneur;
}

/* --------------------------------------------------------------------------
 * Fiche « Ma progression » : une seule boîte pour toutes les cartes.
 * ------------------------------------------------------------------------ */

// "2026-12-15 10:30:00" -> "15/12/2026" en français.
function formaterDate(texteDate) {
  if (!texteDate) {
    return "date inconnue";
  }
  const date = new Date(texteDate.replace(" ", "T") + "Z");
  if (Number.isNaN(date.getTime())) {
    return "date inconnue";
  }
  return date.toLocaleDateString("fr-FR");
}

function creerLigneStatistique(libelle, valeur) {
  const bloc = creer("div", "fiche-progression__stat");
  bloc.appendChild(creer("dt", "", libelle));
  bloc.appendChild(creer("dd", "", valeur));
  return bloc;
}

function creerBoutonFermerFiche() {
  const bouton = creer("button", "fiche-progression__fermer", "×");
  bouton.type = "button";
  bouton.setAttribute("aria-label", "Fermer ma progression");
  bouton.addEventListener("click", fermerFicheProgression);
  return bouton;
}

function construireFicheProgression(matiere) {
  if (!ficheProgression) {
    return;
  }

  const donnees = progressionDe(matiere);
  ficheProgression.replaceChildren();

  const entete = creer("div", "fiche-progression__entete");
  const textes = creer("div");
  textes.appendChild(
    creer("p", "fiche-progression__surtitre", "Ma progression")
  );
  const titre = creer("h2", "fiche-progression__titre", matiere.nom);
  titre.id = "fiche-progression-titre";
  textes.appendChild(titre);
  entete.appendChild(textes);
  entete.appendChild(creerBoutonFermerFiche());
  ficheProgression.appendChild(entete);

  const corps = creer("div", "fiche-progression__corps");

  // Si l'API a refusé la requête, on affiche son message sans inventer de chiffres.
  if (progressionErreur) {
    corps.appendChild(
      creer("p", "fiche-progression__message", progressionErreur)
    );
    ficheProgression.appendChild(corps);
    return;
  }

  const total = donnees.quizPublies + donnees.tdPublies;

  // La barre reprend les styles de l'espace étudiant et la variable --progression.
  const ligneProgression = creer("div", "progression-ligne");
  ligneProgression.style.setProperty("--progression", `${donnees.pourcentage}%`);
  const enteteProgression = creer("div", "progression-entete");
  enteteProgression.appendChild(creer("span", "", "Progression"));
  enteteProgression.appendChild(
    creer("span", "", `${donnees.pourcentage} %`)
  );
  ligneProgression.appendChild(enteteProgression);

  const barre = creer("div", "barre-progression");
  barre.setAttribute("role", "progressbar");
  barre.setAttribute("aria-valuemin", "0");
  barre.setAttribute("aria-valuemax", "100");
  barre.setAttribute("aria-valuenow", String(donnees.pourcentage));
  barre.setAttribute("aria-label", `Progression en ${matiere.nom}`);
  const remplissage = creer("span");
  remplissage.setAttribute("aria-hidden", "true");
  barre.appendChild(remplissage);
  ligneProgression.appendChild(barre);
  corps.appendChild(ligneProgression);

  const stats = creer("dl", "fiche-progression__stats");
  stats.appendChild(
    creerLigneStatistique(
      "Quiz",
      `${donnees.quizReussis} sur ${donnees.quizPublies} réussis`
    )
  );
  stats.appendChild(
    creerLigneStatistique(
      "TD",
      `${donnees.tdValides} sur ${donnees.tdPublies} validés`
    )
  );
  stats.appendChild(
    creerLigneStatistique(
      "Meilleur score",
      donnees.meilleurScore === null
        ? "Aucun score"
        : `${donnees.meilleurScore}/20`
    )
  );
  stats.appendChild(
    creerLigneStatistique(
      "Dernière activité",
      donnees.derniereActivite
        ? formaterDate(donnees.derniereActivite)
        : "Aucune activité"
    )
  );
  corps.appendChild(stats);

  let messageEtat = "";
  if (total === 0) {
    messageEtat = "Aucun module n'est encore publié pour cette matière.";
  } else if (donnees.termine) {
    messageEtat =
      "Matière terminée. Bravo, vous avez validé tous les contenus publiés.";
  } else if (!donnees.commence) {
    messageEtat = "Pas encore commencé.";
  } else if (!donnees.prochainModule) {
    messageEtat =
      "Aucun module accessible pour le moment. Vérifiez votre abonnement.";
  }

  if (messageEtat) {
    corps.appendChild(creer("p", "fiche-progression__etat", messageEtat));
  }

  if (donnees.prochainModule) {
    const prochain = donnees.prochainModule;
    corps.appendChild(
      creer(
        "p",
        "fiche-progression__prochain",
        `Prochain module : ${prochain.titre}`
      )
    );

    const page = prochain.type === "quiz" ? "quiz.html" : "td.html";
    const href =
      `${page}?matiere=${encodeURIComponent(matiere.slug)}` +
      `&module=${encodeURIComponent(prochain.slug)}`;
    corps.appendChild(
      creerLien(
        donnees.commence ? "Continuer" : "Commencer",
        href,
        "btn fiche-progression__action"
      )
    );
  } else if (total > 0 && !donnees.termine) {
    // Il reste des modules réservés : on propose le chemin vers l'abonnement.
    corps.appendChild(
      creerLien(
        "Voir mon abonnement",
        "espace-etudiant.html#abonnement-contenu",
        "btn fiche-progression__action"
      )
    );
  }

  ficheProgression.appendChild(corps);
}

function ouvrirFicheProgression(matiere, bouton) {
  if (!ficheProgression) {
    return;
  }

  fermerMenus();

  if (boutonProgressionActif && boutonProgressionActif !== bouton) {
    boutonProgressionActif.setAttribute("aria-expanded", "false");
  }
  boutonProgressionActif = bouton;
  bouton.setAttribute("aria-expanded", "true");

  construireFicheProgression(matiere);

  if (!ficheProgression.open) {
    ficheProgression.showModal();
  }

  const boutonFermer = ficheProgression.querySelector(
    ".fiche-progression__fermer"
  );
  if (boutonFermer) {
    boutonFermer.focus();
  }
}

function fermerFicheProgression() {
  if (ficheProgression && ficheProgression.open) {
    ficheProgression.close();
  }
}

function creerCarteMatiere(matiere, index) {
  const carte = creer("article", "carte-matiere");
  carte.dataset.matiere = matiere.slug;

  carte.appendChild(
    creerVisuel(matiere, index, "carte-matiere__media", true)
  );

  const corps = creer("div", "carte-matiere__corps");
  const titre = creer("h2", "carte-matiere__titre");
  const lienTitre = creerLien(
    matiere.nom,
    `#/matiere/${encodeURIComponent(matiere.slug)}`,
    "carte-matiere__lien"
  );
  // Grâce au CSS, ce lien s'étend sur toute la carte : on peut cliquer
  // n'importe où, et le clavier s'arrête une seule fois sur la carte.
  titre.appendChild(lienTitre);
  corps.appendChild(titre);

  const nombre = matiere.compteurs.total;
  const mot = nombre > 1 ? "modules" : "module";
  corps.appendChild(
    creer(
      "p",
      "carte-matiere__meta",
      `${nombre} ${mot} · Quiz et TD`
    )
  );

  corps.appendChild(creerMenuRaccourcis(matiere));
  carte.appendChild(corps);
  return carte;
}

function rendreAccueil() {
  fermerMenus();
  zoneRevision.replaceChildren();

  const entete = creer("div", "terms-header");
  entete.appendChild(creer("h1", "", "Révision P13 IDA"));
  entete.appendChild(
    creer(
      "p",
      "terms-intro",
      "Choisissez une matière, puis un quiz ou un TD. Les modules s'ouvrent " +
        "au fur et à mesure de votre progression."
    )
  );
  zoneRevision.appendChild(entete);

  const grille = creer("div", "grille-cartes-matieres");
  catalogue.matieres.forEach(function (matiere, index) {
    grille.appendChild(creerCarteMatiere(matiere, index));
  });
  zoneRevision.appendChild(grille);

  construireFilAriane(filAriane, [{ texte: "Révision" }]);
}

/* --------------------------------------------------------------------------
 * Niveau 2 : choix du type (Quiz ou TD) pour une matière.
 * ------------------------------------------------------------------------ */

function creerBoutonRetour(href, texte) {
  return creerLien(texte, href, "bouton-retour");
}

function creerBlocType(matiere, type, libelle, nombre) {
  const bloc = creer("a", `bloc-type bloc-type--${type}`);
  bloc.href = `#/matiere/${encodeURIComponent(matiere.slug)}/${type}`;

  const pastille = creer(
    "span",
    "bloc-type__pastille",
    type === "quiz" ? "Q" : "TD"
  );
  pastille.setAttribute("aria-hidden", "true");
  bloc.appendChild(pastille);

  bloc.appendChild(creer("h2", "bloc-type__titre", libelle));
  bloc.appendChild(
    creer(
      "p",
      "bloc-type__compteur",
      `${nombre} module${nombre > 1 ? "s" : ""} disponible${nombre > 1 ? "s" : ""}`
    )
  );
  bloc.appendChild(creer("span", "bloc-type__action", "Voir les modules →"));
  return bloc;
}

function rendreMatiere(matiere, index) {
  fermerMenus();
  zoneRevision.replaceChildren();

  zoneRevision.appendChild(
    creerBoutonRetour("#/", "← Toutes les matières")
  );

  const entete = creer("div", "entete-matiere");
  entete.appendChild(
    creerVisuel(matiere, index, "entete-matiere__media", false)
  );

  const infos = creer("div", "entete-matiere__infos");
  infos.appendChild(creer("h1", "entete-matiere__titre", matiere.nom));
  infos.appendChild(
    creer(
      "p",
      "entete-matiere__texte",
      "Choisissez le type d'activité à réviser pour cette matière."
    )
  );
  entete.appendChild(infos);
  zoneRevision.appendChild(entete);

  const grille = creer("div", "choix-types");
  grille.appendChild(
    creerBlocType(matiere, "quiz", "Quiz", matiere.compteurs.quiz)
  );
  grille.appendChild(
    creerBlocType(matiere, "td", "TD", matiere.compteurs.td)
  );
  zoneRevision.appendChild(grille);

  construireFilAriane(filAriane, [
    { texte: "Révision", href: "#/" },
    { texte: matiere.nom },
  ]);
}

/* --------------------------------------------------------------------------
 * Niveau 3 : liste des modules d'une matière, avec l'état renvoyé par l'API.
 * ------------------------------------------------------------------------ */

// Associe un état du serveur à un texte lisible.
function libelleEtat(etatType) {
  if (etatType.motif === "non_connecte") {
    return "Connexion requise";
  }
  if (etatType.motif === "attente") {
    return "Compte en attente";
  }
  if (etatType.motif === "refuse") {
    return "Accès refusé";
  }

  const libelles = {
    reussi: "Réussi",
    disponible: "Disponible",
    verrouille: "Verrouillé",
    reserve: "Réservé aux abonnés",
    a_venir: "Bientôt disponible",
  };
  return libelles[etatType.etat] || "Indisponible";
}

// Associe un état du serveur à une classe de badge déjà stylée dans style.css.
function classeBadgeEtat(etatType) {
  if (etatType.etat === "reussi") {
    return "etat-badge etat-badge--reussi";
  }
  if (etatType.etat === "disponible") {
    return "etat-badge etat-badge--disponible";
  }
  if (etatType.etat === "a_venir") {
    return "etat-badge etat-badge--a-venir";
  }
  if (etatType.etat === "reserve") {
    return "etat-badge etat-badge--reserve";
  }
  return "etat-badge etat-badge--verrouille";
}

function creerBadgeOffert() {
  return creer("span", "offert-badge offert-badge--liste", "Offert");
}

// Détail affiché sous un module non cliquable : on explique toujours pourquoi.
function ajouterExplication(refus, etatType) {
  const ligne = creer("p", "module-carte__detail");

  if (etatType.motif === "offre") {
    ligne.appendChild(
      document.createTextNode("Réservé aux abonnés. ")
    );
    ligne.appendChild(
      creerLien(
        "Voir mon abonnement",
        "espace-etudiant.html#abonnement-contenu",
        "lien-abonnement"
      )
    );
  } else if (etatType.motif === "non_connecte") {
    ligne.appendChild(document.createTextNode("Connectez-vous pour accéder à ce contenu. "));
    ligne.appendChild(
      creerLien("Se connecter", "connexion.html", "lien-abonnement")
    );
  } else if (etatType.motif === "attente") {
    ligne.appendChild(
      document.createTextNode(
        "Votre compte doit être validé avant d'ouvrir les contenus. "
      )
    );
    ligne.appendChild(
      creerLien("Voir l'attente", "en-attente.html", "lien-abonnement")
    );
  } else if (etatType.motif === "refuse") {
    ligne.textContent = "Votre compte ne permet pas d'accéder à ce contenu.";
  } else {
    // Progression ou contenu non publié : la raison vient déjà du serveur.
    ligne.textContent = etatType.raison || "Ce module n'est pas encore ouvert.";
  }

  refus.appendChild(ligne);
}

function creerLigneModule(matiere, type, module) {
  const etatType = module[type];
  const ouvert = Boolean(etatType && etatType.accessible);

  const item = creer("li", "module-item");

  // Un module ouvert est un lien direct vers quiz.html ou td.html : c'est le
  // niveau 4 et l'adresse reste partageable.
  let carte;
  if (ouvert) {
    carte = creer("a", "module-carte module-carte--ouvert");
    const page = type === "quiz" ? "quiz.html" : "td.html";
    carte.href =
      `${page}?matiere=${encodeURIComponent(matiere.slug)}` +
      `&module=${encodeURIComponent(module.slug)}`;
  } else {
    carte = creer("div", "module-carte module-carte--ferme");
  }

  const entete = creer("div", "module-carte__entete");
  entete.appendChild(creer("h3", "module-carte__titre", module.titre));

  const badges = creer("div", "module-carte__badges");
  badges.appendChild(
    creer("span", classeBadgeEtat(etatType), libelleEtat(etatType))
  );
  if (module.offert) {
    badges.appendChild(creerBadgeOffert());
  }
  entete.appendChild(badges);
  carte.appendChild(entete);

  // Un quiz déjà réussi affiche le meilleur score renvoyé par le serveur.
  if (etatType.etat === "reussi" && etatType.meilleurScore !== null) {
    carte.appendChild(
      creer(
        "p",
        "module-carte__detail",
        `Meilleur score : ${etatType.meilleurScore} / 20`
      )
    );
  }

  if (ouvert) {
    carte.appendChild(
      creer(
        "span",
        "module-carte__ouvrir",
        type === "quiz" ? "Ouvrir le quiz →" : "Ouvrir le TD →"
      )
    );
  } else {
    ajouterExplication(carte, etatType);
  }

  item.appendChild(carte);
  return item;
}

function rendreModules(matiere, type, index) {
  fermerMenus();
  zoneRevision.replaceChildren();

  zoneRevision.appendChild(
    creerBoutonRetour(
      `#/matiere/${encodeURIComponent(matiere.slug)}`,
      "← Retour à la matière"
    )
  );

  const libelleType = type === "quiz" ? "Quiz" : "TD";

  const entete = creer("div", "entete-niveau");
  const texteEntete = creer("div", "entete-niveau__texte");
  texteEntete.appendChild(
    creer("h1", "entete-niveau__titre", `${libelleType} — ${matiere.nom}`)
  );
  texteEntete.appendChild(
    creer(
      "p",
      "entete-niveau__compteur",
      `${
        type === "quiz" ? matiere.compteurs.quiz : matiere.compteurs.td
      } module(s) avec ${type === "quiz" ? "un quiz" : "un TD"}`
    )
  );
  entete.appendChild(
    creerVisuel(matiere, index, "entete-niveau__media", false)
  );
  entete.appendChild(texteEntete);
  zoneRevision.appendChild(entete);

  if (matiere.modules.length === 0) {
    zoneRevision.appendChild(
      creer(
        "p",
        "message-erreur",
        "Aucun module n'est encore enregistré pour cette matière."
      )
    );
  } else {
    const liste = creer("ol", "liste-modules");
    matiere.modules.forEach(function (module) {
      liste.appendChild(creerLigneModule(matiere, type, module));
    });
    zoneRevision.appendChild(liste);
  }

  construireFilAriane(filAriane, [
    { texte: "Révision", href: "#/" },
    {
      texte: matiere.nom,
      href: `#/matiere/${encodeURIComponent(matiere.slug)}`,
    },
    { texte: libelleType },
  ]);
}

/* --------------------------------------------------------------------------
 * Lecture de l'adresse et dessin du bon niveau.
 * ------------------------------------------------------------------------ */

function lireRoute() {
  // On enlève le "#" et un éventuel "/" de début, puis on découpe.
  const brut = window.location.hash.replace(/^#\/?/, "");
  const morceaux = brut.split("/").filter(Boolean).map(decoderMorceau);

  if (morceaux[0] !== "matiere" || !morceaux[1]) {
    return { niveau: 1 };
  }

  const matiereSlug = morceaux[1];
  const type = morceaux[2] === "quiz" || morceaux[2] === "td" ? morceaux[2] : null;

  if (!type) {
    return { niveau: 2, matiereSlug };
  }

  // Le 4e morceau (le module) n'est pas dessiné ici : le niveau 4 est la page
  // quiz.html ou td.html. On reste donc au niveau 3 dans revision.html.
  return { niveau: 3, matiereSlug, type };
}

function rendreIntrouvable() {
  fermerMenus();
  zoneRevision.replaceChildren();
  const message = creer("div", "message-erreur");
  message.appendChild(
    document.createTextNode("Cette matière ou ce type d'activité n'existe pas. ")
  );
  message.appendChild(creerLien("Revenir à toutes les matières", "#/"));
  zoneRevision.appendChild(message);
  construireFilAriane(filAriane, [
    { texte: "Révision", href: "#/" },
    { texte: "Page introuvable" },
  ]);
}

function dessiner() {
  // Les menus et la fiche appartiennent à l'ancien affichage : on les ferme.
  fermerFicheProgression();
  fermerMenus();
  menuActif = null;

  if (!catalogue) {
    return; // Le chargement initial affiche encore son message.
  }

  const route = lireRoute();

  if (route.niveau === 1) {
    rendreAccueil();
    return;
  }

  const index = catalogue.matieres.findIndex(function (matiere) {
    return matiere.slug === route.matiereSlug;
  });

  if (index === -1) {
    rendreIntrouvable();
    return;
  }

  const matiere = catalogue.matieres[index];

  if (route.niveau === 2) {
    rendreMatiere(matiere, index);
    return;
  }

  rendreModules(matiere, route.type, index);
}

/* --------------------------------------------------------------------------
 * Chargement des données et démarrage.
 * ------------------------------------------------------------------------ */

function afficherErreurChargement() {
  zoneRevision.replaceChildren();
  const message = creer("div", "message-erreur");
  message.appendChild(
    document.createTextNode(
      "Impossible de charger les matières pour le moment. Vérifiez votre connexion puis réessayez. "
    )
  );
  const bouton = creer("button", "btn", "Réessayer");
  bouton.type = "button";
  bouton.addEventListener("click", chargerDonnees);
  message.appendChild(bouton);
  zoneRevision.appendChild(message);
}

// La progression est personnelle : un visiteur reçoit 401, un compte en attente
// 403. On garde le message du serveur pour l'afficher dans la fiche.
async function chargerProgression() {
  try {
    const reponse = await fetch("/api/progression", {
      headers: { Accept: "application/json" },
    });
    const donnees = await reponse.json().catch(() => ({}));

    if (!reponse.ok) {
      return {
        erreur: donnees.erreur || "Progression indisponible.",
      };
    }
    return donnees;
  } catch (erreur) {
    return { erreur: "Le serveur est indisponible." };
  }
}

async function chargerDonnees() {
  zoneRevision.replaceChildren();
  zoneRevision.appendChild(
    creer("p", "chargement-revision", "Chargement des matières…")
  );

  // Les trois requêtes partent ensemble : la page est prête plus vite.
  const [reponseApi, reponseImages, reponseProgression] =
    await Promise.allSettled([
      fetch("/api/revision", {
        headers: { Accept: "application/json" },
      }).then(function (reponse) {
        if (!reponse.ok) {
          throw new Error("API indisponible");
        }
        return reponse.json();
      }),
      fetch("images-matieres.json", {
        headers: { Accept: "application/json" },
      }).then(function (reponse) {
        return reponse.ok ? reponse.json() : {};
      }),
      chargerProgression(),
    ]);

  if (reponseApi.status === "rejected" || !reponseApi.value.matieres) {
    afficherErreurChargement();
    return;
  }

  // Le JSON d'images est facultatif : s'il manque, chaque carte affichera
  // simplement un fond de couleur avec l'initiale de la matière.
  imagesParNom =
    reponseImages.status === "fulfilled" && reponseImages.value
      ? reponseImages.value
      : {};

  progressionParMatiere = new Map();
  progressionErreur = null;

  if (
    reponseProgression.status === "fulfilled" &&
    Array.isArray(reponseProgression.value.matieres)
  ) {
    progressionParMatiere = new Map(
      reponseProgression.value.matieres.map(function (matiere) {
        return [matiere.slug, matiere];
      })
    );
  } else if (reponseProgression.status === "fulfilled") {
    progressionErreur =
      reponseProgression.value.erreur || "Progression indisponible.";
  } else {
    progressionErreur = "Le serveur est indisponible.";
  }

  catalogue = reponseApi.value;
  dessiner();
}

if (ficheProgression) {
  // Un clic sur le fond du <dialog> (et non sur son contenu) ferme la fiche.
  ficheProgression.addEventListener("click", function (evenement) {
    if (evenement.target === ficheProgression) {
      fermerFicheProgression();
    }
  });

  // La fermeture peut venir du bouton, de Échap ou du fond : on remet toujours
  // le bouton de la carte dans son état fermé.
  ficheProgression.addEventListener("close", function () {
    if (boutonProgressionActif) {
      boutonProgressionActif.setAttribute("aria-expanded", "false");
      boutonProgressionActif = null;
    }
  });
}

// Ferme un menu de raccourcis quand on clique ailleurs dans la page.
document.addEventListener("click", function (evenement) {
  if (
    menuActif &&
    evenement.target instanceof Element &&
    !evenement.target.closest(".carte-matiere__menu")
  ) {
    fermerMenus();
  }
});

// Échap ferme le menu et rend le focus au bouton ⋮ : indispensable au clavier.
document.addEventListener("keydown", function (evenement) {
  if (evenement.key === "Escape" && menuActif) {
    const bouton = menuActif.bouton;
    fermerMenus();
    bouton.focus();
  }
});

// Le bouton « Précédent » et un lien partagé passent tous par hashchange.
window.addEventListener("hashchange", dessiner);

// Premier chargement de la page.
chargerDonnees();

