/*
 * rappel.js
 *
 * Ce script présente les rappels de cours par matière. Chaque matière est
 * représentée par une carte dont l'illustration, tirée du dossier public/image
 * d'après la table images-matieres.json, porte le nom de la matière en bas du
 * bloc. Un clic sur cette carte ouvre une fenêtre distincte où figurent les
 * modules de la matière ; un clic sur l'un de ces modules ouvre un nouvel onglet
 * consacré à ce module.
 *
 * Aucun texte de cours ne figure dans la page : la liste des fiches est d'abord
 * demandée à /api/rappels, puis le contenu de chacune d'elles à
 * /api/rappels/:id, au moment où l'étudiant ouvre le module. Ce chargement à la
 * demande convient aux téléphones, où la connexion est souvent lente.
 *
 * La décision d'accès appartient uniquement au serveur. Lorsque celui-ci
 * répond 403, la page se borne à afficher le motif et les offres transmis :
 * elle ne cherche jamais à deviner, par elle-même, les droits de l'étudiant.
 */

const listeRappels = document.getElementById("liste-rappels");
const messageRappels = document.getElementById("message-rappels");

// Les fiches déjà obtenues : une seule requête suffit par fiche, quel que soit
// le nombre d'ouvertures.
const fichesChargees = new Set();

// Correspondance entre le nom d'une matière et le fichier de son illustration.
const imagesParMatiere = {};

/*
 * Fabrique un élément du document afin d'éviter la répétition de
 * document.createElement.
 */
function creerElement(balise, classe, texte) {
  const element = document.createElement(balise);
  if (classe) {
    element.className = classe;
  }
  if (texte !== undefined) {
    element.textContent = texte;
  }
  return element;
}

/*
 * Affiche un message d'état ou d'erreur, ou masque la zone lorsque le contenu
 * est disponible.
 */
function afficherMessage(texte) {
  if (!messageRappels) {
    return;
  }
  messageRappels.textContent = texte;
  messageRappels.style.display = texte ? "block" : "none";
}

/*
 * Applique les réglages de présentation d'un bouton discret, destiné à fermer
 * une fenêtre ou un onglet sans détourner l'attention du cours.
 */
function stylerBoutonSecondaire(bouton) {
  bouton.style.cssText =
    "appearance:none; cursor:pointer; font:inherit; font-size:.9rem; font-weight:800; " +
    "padding:10px 18px; border:1px solid #bfe0f5; border-radius:999px; " +
    "background:var(--color-white); color:var(--color-blue-dark); " +
    "transition:background .18s ease,border-color .18s ease;";
  bouton.addEventListener("mouseenter", function () {
    bouton.style.background = "#eaf6ff";
    bouton.style.borderColor = "#0788d9";
  });
  bouton.addEventListener("mouseleave", function () {
    bouton.style.background = "var(--color-white)";
    bouton.style.borderColor = "#bfe0f5";
  });
  bouton.addEventListener("focus", function () {
    bouton.style.outline = "3px solid var(--color-orange)";
    bouton.style.outlineOffset = "2px";
  });
  bouton.addEventListener("blur", function () {
    bouton.style.outline = "";
    bouton.style.outlineOffset = "";
  });
}

/*
 * Lit la table des illustrations des matières. Si cette ressource décorative
 * fait défaut, les cartes s'affichent simplement avec l'initiale de la matière :
 * l'accès au cours n'en dépend point.
 */
async function chargerImagesMatieres() {
  try {
    const reponse = await fetch("images-matieres.json", {
      headers: { Accept: "application/json" },
    });
    if (reponse.ok) {
      Object.assign(imagesParMatiere, await reponse.json());
    }
  } catch (erreur) {
    return;
  }
}

/*
 * Composes le visuel d'une matière à partir de son illustration. encodeURI
 * traite les espaces et les accents du nom de fichier ; si l'image ne charge
 * pas, l'initiale de la matière prend sa place. Le cadrage conserve l'image
 * entière, sans rognage.
 */
function creerVisuelMatiere(matiere) {
  const visuel = creerElement("div", "carte-matiere__media visuel-matiere");
  visuel.style.cssText =
    "aspect-ratio:4 / 5; background:linear-gradient(150deg,#062b47 0%,#0a5488 58%,#0788d9 100%);";
  const fichier = imagesParMatiere[matiere];

  const ajouterInitiale = function () {
    const initiale = creerElement(
      "span",
      "visuel-matiere__initiale",
      matiere.trim().charAt(0).toUpperCase()
    );
    initiale.setAttribute("aria-hidden", "true");
    visuel.appendChild(initiale);
  };

  if (!fichier) {
    ajouterInitiale();
    return visuel;
  }

  const image = creerElement("img", "visuel-matiere__image");
  image.src = encodeURI(`image/${fichier}`);
  image.alt = `Illustration de la matière ${matiere}`;
  image.loading = "lazy";
  image.style.cssText = "object-fit:contain; padding:14px;";
  image.addEventListener("error", function () {
    image.remove();
    ajouterInitiale();
  });
  visuel.appendChild(image);
  return visuel;
}

/*
 * Retire du titre complet le nom de la matière afin de n'afficher que le nom
 * du module (par exemple « Introduction à l'algorithmique »).
 */
function titreModuleDe(rappel) {
  const titre = rappel.titre || "";
  const separateur = " — ";
  const prefixe = `${rappel.matiere}${separateur}`;
  if (titre.startsWith(prefixe)) {
    return titre.slice(prefixe.length);
  }
  return titre.includes(separateur)
    ? titre.split(separateur).slice(1).join(separateur)
    : titre;
}

/*
 * Présente les offres communiquées par le serveur lorsque l'accès est refusé.
 */
function afficherOffres(conteneur, offres) {
  if (!Array.isArray(offres) || offres.length === 0) {
    return;
  }
  conteneur.appendChild(creerElement("p", "", "Offres qui donnent accès à ce cours :"));
  const liste = creerElement("ul");
  offres.forEach(function (offre) {
    liste.appendChild(
      creerElement(
        "li",
        "",
        `${offre.nom} — ${offre.prix_fcfa} F / mois`
      )
    );
  });
  conteneur.appendChild(liste);
}

/*
 * Charge le texte d'une fiche dans la zone prévue à cet effet, c'est-à-dire le
 * <div class="rappel"> intérieur. La structure de la page et les règles de
 * présentation demeurent ainsi intactes.
 */
async function chargerFiche(rappel, zone) {
  if (fichesChargees.has(rappel.id)) {
    return;
  }
  fichesChargees.add(rappel.id);
  zone.appendChild(creerElement("p", "", "Chargement du cours…"));

  try {
    const reponse = await fetch(`/api/rappels/${rappel.id}`, {
      headers: { Accept: "application/json" },
    });
    const resultat = await reponse.json();
    zone.replaceChildren();

    if (!reponse.ok) {
      // Réponse 403 : le serveur ne transmet aucun cours, seulement le motif
      // du refus et, le cas échéant, les offres qui y donnent accès.
      zone.appendChild(
        creerElement("p", "message-erreur", resultat.erreur || "Accès refusé.")
      );
      afficherOffres(zone, resultat.offres);
      return;
    }

    /*
     * L'emploi de innerHTML est volontaire et limité à cet endroit : le cours
     * est un document HTML enrichi (tableaux, exemples de code) issu de
     * l'import éditorial, et non d'une saisie d'étudiant.
     */
    const cours = creerElement("div");
    cours.innerHTML = resultat.contenuHtml;
    zone.replaceChildren(cours);
  } catch (erreur) {
    zone.replaceChildren(
      creerElement("p", "message-erreur", "Le serveur est indisponible.")
    );
  }
}

/*
 * Compose le lien d'un module : une ligne numérotée, sobre et claire, qui ouvre
 * un nouvel onglet de cette page identifié par le nom du module dans l'adresse.
 */
function creerModule(rappel, index) {
  const adresse = `rappel.html#module-${encodeURIComponent(rappel.moduleSlug)}`;
  const nom = titreModuleDe(rappel);
  const lien = creerElement("a");
  lien.href = adresse;
  lien.target = "_blank";
  lien.setAttribute("aria-label", `Ouvrir le rappel : ${nom}`);
  lien.style.cssText =
    "display:flex; align-items:center; gap:14px; width:100%; margin-bottom:10px; " +
    "padding:13px 16px; border:1px solid #d8ecfa; border-radius:12px; " +
    "background:var(--color-white); color:var(--color-blue-dark); " +
    "font-size:.96rem; font-weight:700; text-decoration:none; " +
    "transition:background .18s ease,border-color .18s ease," +
    "transform .18s ease,box-shadow .18s ease;";

  const numero = creerElement("span", "", String(index + 1).padStart(2, "0"));
  numero.setAttribute("aria-hidden", "true");
  numero.style.cssText =
    "display:grid; place-items:center; flex:0 0 auto; width:34px; height:34px; " +
    "border-radius:9px; background:#eaf6ff; color:var(--color-primary); " +
    "font-size:.78rem; font-weight:800;";

  const texte = creerElement("span", "", nom);
  texte.style.cssText = "flex:1; min-width:0; line-height:1.35;";

  const chevron = creerElement("span", "", "↗");
  chevron.setAttribute("aria-hidden", "true");
  chevron.style.cssText =
    "flex:0 0 auto; color:var(--color-primary); font-size:1.15rem;";

  lien.append(numero, texte, chevron);

  lien.addEventListener("mouseenter", function () {
    lien.style.background = "#f5fbff";
    lien.style.borderColor = "#9fd0f0";
    lien.style.transform = "translateY(-1px)";
    lien.style.boxShadow = "0 6px 16px rgba(7,136,217,.12)";
  });
  lien.addEventListener("mouseleave", function () {
    lien.style.background = "var(--color-white)";
    lien.style.borderColor = "#d8ecfa";
    lien.style.transform = "";
    lien.style.boxShadow = "";
  });
  lien.addEventListener("focus", function () {
    lien.style.outline = "3px solid var(--color-orange)";
    lien.style.outlineOffset = "2px";
  });
  lien.addEventListener("blur", function () {
    lien.style.outline = "";
    lien.style.outlineOffset = "";
  });
  lien.addEventListener("click", function (evenement) {
    evenement.preventDefault();
    // L'ouverture par le script permet à l'onglet nouveau de se fermer seul.
    window.open(adresse, "_blank");
  });
  return lien;
}

/*
 * Ouvre la fenêtre des modules d'une matière. L'en-tête et le pied restent
 * fixes pendant le défilement : l'étudiant dispose toujours d'un moyen de
 * fermer la fenêtre sans remonter. La touche Échap et un clic sur le fond
 * assurent aussi cette fermeture.
 */
function ouvrirFenetreMatiere(matiere, modules) {
  const fenetre = creerElement("dialog", "fiche-progression");
  fenetre.setAttribute("aria-labelledby", "rappels-matiere-titre");
  fenetre.style.cssText =
    "width:min(680px,calc(100vw - 24px)); padding:0; " +
    "border:1px solid #d8ecfa; border-radius:20px; " +
    "box-shadow:0 24px 60px rgba(15,30,40,.35);";

  const fermer = function () {
    fenetre.close();
  };

  const entete = creerElement("div", "fiche-progression__entete");
  entete.style.cssText =
    "position:sticky; top:0; z-index:2; align-items:center; " +
    "padding:20px 22px 16px; background:rgba(255,255,255,.96); " +
    "backdrop-filter:blur(8px); border-bottom:1px solid #eaf4fb;";

  const titrage = creerElement("div");
  titrage.appendChild(
    creerElement("p", "fiche-progression__surtitre", "Rappel de cours")
  );
  const titre = creerElement("h2", "fiche-progression__titre", matiere);
  titre.id = "rappels-matiere-titre";
  titrage.appendChild(titre);

  const boutonHaut = creerElement("button", "fiche-progression__fermer", "×");
  boutonHaut.type = "button";
  boutonHaut.title = "Fermer la fenêtre";
  boutonHaut.setAttribute("aria-label", "Fermer la fenêtre");
  boutonHaut.addEventListener("click", fermer);

  entete.append(titrage, boutonHaut);
  fenetre.appendChild(entete);

  const corps = creerElement("div", "fiche-progression__corps");
  corps.style.cssText = "padding:18px 22px 12px;";

  const consigne = creerElement(
    "p",
    "",
    "Choisissez un module pour ouvrir son rappel de cours dans un nouvel onglet."
  );
  consigne.style.cssText =
    "margin:0 0 16px; color:#64748b; font-size:.9rem; line-height:1.5;";
  corps.appendChild(consigne);

  modules.forEach(function (rappel, index) {
    corps.appendChild(creerModule(rappel, index));
  });

  // Pied fixe en bas de la fenêtre : le raccourci de fermeture reste visible.
  const pied = creerElement("div");
  pied.style.cssText =
    "position:sticky; bottom:0; z-index:2; display:flex; align-items:center; " +
    "justify-content:space-between; gap:12px; margin:8px -22px 0; " +
    "padding:14px 22px; background:rgba(255,255,255,.96); " +
    "backdrop-filter:blur(8px); border-top:1px solid #eaf4fb;";

  const indication = creerElement("p", "", "Touche Échap pour fermer");
  indication.style.cssText = "margin:0; color:#64748b; font-size:.82rem;";

  const boutonBas = creerElement("button", "", "Fermer la fenêtre");
  boutonBas.type = "button";
  stylerBoutonSecondaire(boutonBas);
  boutonBas.addEventListener("click", fermer);

  pied.append(indication, boutonBas);
  corps.appendChild(pied);
  fenetre.appendChild(corps);

  fenetre.addEventListener("click", function (evenement) {
    if (evenement.target === fenetre) {
      fermer();
    }
  });

  document.body.appendChild(fenetre);
  fenetre.addEventListener(
    "close",
    function () {
      fenetre.remove();
    },
    { once: true }
  );
  fenetre.showModal();
}

/*
 * Compose la carte d'une matière : l'image constitue le bloc, et le nom de la
 * matière le titre en bas de celui-ci, accompagné du nombre de modules. Le clic
 * ouvre la fenêtre des modules.
 */
function creerCarteMatiere(matiere, modules) {
  const carte = creerElement("button", "carte-matiere");
  carte.type = "button";
  carte.style.cssText =
    "appearance:none; padding:0; cursor:pointer; font:inherit; " +
    "text-align:left; color:inherit;";
  carte.setAttribute("aria-haspopup", "dialog");
  carte.setAttribute("aria-label", `Ouvrir les rappels de ${matiere}`);

  carte.appendChild(creerVisuelMatiere(matiere));

  const corps = creerElement("div", "carte-matiere__corps");
  corps.style.cssText = "padding:16px 18px 18px; gap:4px;";

  const surtitre = creerElement("p", "fiche-progression__surtitre", "Rappel de cours");
  surtitre.style.cssText = "margin:0 0 2px; font-size:.7rem;";

  const titre = creerElement("h4", "carte-matiere__titre", matiere);
  titre.style.cssText =
    "margin:0; font-size:1.15rem; font-weight:800; color:var(--color-blue-dark);";

  const pied = creerElement(
    "p",
    "",
    `${modules.length} module${modules.length > 1 ? "s" : ""} · Ouvrir →`
  );
  pied.style.cssText =
    "margin:6px 0 0; color:var(--color-primary); font-size:.82rem; font-weight:700;";

  corps.append(surtitre, titre, pied);
  carte.appendChild(corps);

  carte.addEventListener("click", function () {
    ouvrirFenetreMatiere(matiere, modules);
  });
  return carte;
}

/*
 * Regroupe les fiches par matière dans l'ordre transmis par le serveur, puis
 * affiche une carte par matière dans la grille.
 */
function afficherMatieres(rappels) {
  const groupes = new Map();
  rappels.forEach(function (rappel) {
    if (!groupes.has(rappel.matiere)) {
      groupes.set(rappel.matiere, []);
    }
    groupes.get(rappel.matiere).push(rappel);
  });

  listeRappels.className = "grille-cartes-matieres";
  listeRappels.style.cssText =
    "grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:22px; margin-top:24px;";
  listeRappels.replaceChildren();
  groupes.forEach(function (modules, matiere) {
    listeRappels.appendChild(creerCarteMatiere(matiere, modules));
  });
}

/*
 * Recherche le nom du module indiqué dans l'adresse de l'onglet, lorsqu'un
 * module a été ouvert dans un onglet nouveau.
 */
function moduleDemandeDansAdresse() {
  const correspondance = /^#module-(.+)$/.exec(window.location.hash || "");
  return correspondance ? decodeURIComponent(correspondance[1]) : null;
}

/*
 * Affiche le rappel d'un seul module dans l'onglet qui lui est consacré, dans
 * un panneau encadré avec un bouton pour fermer l'onglet ou revenir à la liste.
 */
async function afficherModuleSeul(slug) {
  try {
    const reponse = await fetch("/api/rappels", {
      headers: { Accept: "application/json" },
    });
    const resultat = await reponse.json();

    if (!reponse.ok) {
      afficherMessage(resultat.erreur || "Impossible de charger le rappel.");
      return;
    }

    const rappel = resultat.rappels.find(function (element) {
      return element.moduleSlug === slug;
    });
    if (!rappel) {
      afficherMessage("Ce module est introuvable.");
      return;
    }

    afficherMessage("");
    const panneau = creerElement("section");
    panneau.style.cssText =
      "max-width:900px; margin:24px auto; border:1px solid #d8ecfa; " +
      "border-radius:18px; background:var(--color-white); " +
      "box-shadow:0 12px 32px rgba(32,64,80,.08); overflow:hidden;";

    const entete = creerElement("div");
    entete.style.cssText =
      "display:flex; align-items:center; justify-content:space-between; " +
      "gap:16px; padding:20px 24px; " +
      "background:linear-gradient(120deg,#f5fbff,#eaf6ff); " +
      "border-bottom:1px solid #d8ecfa;";

    const titrage = creerElement("div");
    titrage.appendChild(
      creerElement("p", "fiche-progression__surtitre", rappel.matiere)
    );
    const titre = creerElement("h2", "fiche-progression__titre", titreModuleDe(rappel));
    titre.style.cssText =
      "margin:0; font-size:clamp(1.15rem,2.4vw,1.5rem); line-height:1.3; " +
      "color:var(--color-blue-dark);";
    titrage.appendChild(titre);

    const boutonFermer = creerElement("button", "", "Fermer cet onglet");
    boutonFermer.type = "button";
    stylerBoutonSecondaire(boutonFermer);
    boutonFermer.addEventListener("click", function () {
      window.close();
      window.location.href = "rappel.html";
    });

    entete.append(titrage, boutonFermer);
    panneau.appendChild(entete);

    const zone = creerElement("div", "rappel");
    zone.style.cssText = "margin:0; padding:24px 28px 28px;";
    if (!rappel.accessible) {
      zone.appendChild(
        creerElement("p", "message-erreur", rappel.raison || "Accès refusé.")
      );
      afficherOffres(zone, resultat.offres);
    }
    panneau.appendChild(zone);

    listeRappels.className = "";
    listeRappels.style.cssText = "";
    listeRappels.replaceChildren(panneau);

    if (rappel.accessible) {
      chargerFiche(rappel, zone);
    }
  } catch (erreur) {
    afficherMessage("Le serveur est indisponible.");
  }
}

// Demande la liste des fiches et les illustrations avant de les afficher.
async function chargerListe() {
  if (!listeRappels) {
    return;
  }

  try {
    const reponse = await fetch("/api/rappels", {
      headers: { Accept: "application/json" },
    });
    const resultat = await reponse.json();

    if (!reponse.ok) {
      afficherMessage(resultat.erreur || "Impossible de charger les rappels.");
      return;
    }

    afficherMessage("");
    afficherMatieres(resultat.rappels);
  } catch (erreur) {
    afficherMessage("Le serveur est indisponible.");
  }
}

if (messageRappels) {
  messageRappels.style.cssText =
    "display:block; max-width:900px; margin:16px auto; padding:14px 18px; " +
    "border:1px solid #d8ecfa; border-radius:12px; background:#f5fbff; " +
    "color:#475569; font-size:.92rem;";
}

const slugModule = moduleDemandeDansAdresse();
if (slugModule) {
  afficherModuleSeul(slugModule);
} else {
  chargerImagesMatieres().then(chargerListe);
}
