/*
 * assistant.js
 * Connecte l'interface de l'assistant à la route backend /api/assistant/revision.
 * Aucun appel direct à l'assistant : tout passe par le backend du site.
 */

(function () {
  const formulaire = document.getElementById("formulaire-assistant");
  const champSujet = document.getElementById("sujet-assistant");
  const bouton = document.getElementById("bouton-assistant");
  const zoneMessages = document.getElementById("assistant-messages");
  const zoneEtat = document.getElementById("assistant-etat");
  // Bloc d'introduction au-dessus du chat (titre + texte). Il disparaît au 1er envoi.
  const intro = document.getElementById("assistant-intro");

  if (!formulaire || !champSujet || !bouton || !zoneMessages || !zoneEtat) {
    return;
  }

  // Au chargement : on montre l'introduction seulement si aucun message n'a été envoyé.
  // Pourquoi : si la page est rechargée (conversation vide d'envois), l'intro revient.
  if (window.AssistantUI && intro) {
    window.AssistantUI.actualiserIntro(intro, zoneMessages);
  }

  let enCours = false;

  function afficherEtat(message) {
    zoneEtat.textContent = message || "";
  }

  function definirChargement(actif) {
    enCours = actif;
    champSujet.disabled = actif;
    bouton.disabled = actif;
    bouton.textContent = actif ? "Génération..." : "Envoyer";
  }

  /*
   * Ajoute une bulle dans la conversation.
   * - texteBrut : texte de l'utilisateur (toujours affiché en texte simple).
   * - htmlSûr : HTML déjà nettoyé (uniquement pour les réponses de l'assistant).
   * Pourquoi deux chemins : le message étudiant vient de la saisie locale et doit
   * rester du texte (textContent). La réponse assistant vient du serveur (contenu
   * non maîtrisé) : on la convertit en Markdown puis on la nettoie avant insertion.
   */
  function ajouterMessage(auteur, texteBrut, htmlSur, variante) {
    const article = document.createElement("article");
    article.className = "chat-message " + variante;

    const etiquette = document.createElement("span");
    etiquette.className = "chat-auteur";
    etiquette.textContent = auteur;

    const corps = document.createElement("div");
    corps.className = "chat-texte";
    if (htmlSur !== null) {
      // HTML déjà passé par DOMPurify (rendu Markdown sûr) : insertion contrôlée.
      corps.innerHTML = htmlSur;
    } else {
      // Texte simple : textContent empêche toute exécution de code.
      corps.textContent = texteBrut;
      corps.style.whiteSpace = "pre-wrap";
    }

    article.appendChild(etiquette);
    article.appendChild(corps);
    zoneMessages.appendChild(article);
    article.scrollIntoView({ block: "nearest" });
    return article;
  }

  function messageErreurStatut(statut, donnees) {
    if (statut === 400) {
      return (donnees && donnees.erreur) || "Données de génération invalides.";
    }
    if (statut === 403) {
      return (donnees && donnees.erreur) || "Accès refusé.";
    }
    if (statut === 502) {
      return "Le service de génération est indisponible. Réessayez plus tard.";
    }
    if (statut === 504) {
      return "Le service de génération met trop de temps à répondre. Réessayez.";
    }
    return "Une erreur est survenue. Réessayez.";
  }

  async function lireJson(reponse) {
    try {
      return await reponse.json();
    } catch (erreur) {
      return null;
    }
  }

  formulaire.addEventListener("submit", async function (evenement) {
    evenement.preventDefault();
    afficherEtat("");

    if (enCours) {
      return;
    }

    const subject = champSujet.value.trim();
    if (!subject) {
      afficherEtat("Veuillez saisir un sujet de révision.");
      champSujet.focus();
      return;
    }
    if (subject.length > 300) {
      afficherEtat("Le sujet ne doit pas dépasser 300 caractères.");
      champSujet.focus();
      return;
    }

    // Dès l'envoi (avant la réponse) : on marque la conversation comme démarrée,
    // on masque l'introduction et on affiche tout de suite le message de l'étudiant.
    // Pourquoi "dès l'envoi" : l'étudiant voit sa question et la place est libérée
    // sans attendre la réponse du serveur.
    if (window.AssistantUI) {
      window.AssistantUI.marquerConversationDemarree(zoneMessages);
      if (intro) {
        window.AssistantUI.actualiserIntro(intro, zoneMessages);
      }
    }
    // Message étudiant : texte simple (jamais interprété comme du HTML).
    ajouterMessage("Vous", subject, null, "chat-message--etudiant");
    // On marque ce message comme "envoyé" pour que la règle "intro masquée" tienne
    // même après un rechargement/réaffichage basé sur les messages réels.
    var dernier = zoneMessages.lastElementChild;
    if (dernier) {
      dernier.setAttribute("data-message-envoye", "true");
    }

    definirChargement(true);
    afficherEtat("Génération en cours...");

    try {
      const reponse = await fetch("/api/assistant/revision", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ subject: subject, level: "", document: "" }),
      });

      if (reponse.status === 401) {
        window.location.replace("connexion.html");
        return;
      }

      const donnees = await lireJson(reponse);

      if (!reponse.ok) {
        afficherEtat(messageErreurStatut(reponse.status, donnees));
        return;
      }

      if (!donnees || typeof donnees.fiche !== "string" || !donnees.fiche.trim()) {
        afficherEtat("La réponse reçue est invalide. Réessayez.");
        return;
      }

      // Réponse assistant : Markdown -> HTML puis nettoyage DOMPurify avant insertion.
      // Pourquoi DOMPurify : la réponse vient d'une IA (contenu non maîtrisé) ; on
      // retire scripts/attributs dangereux pour éviter qu'un contenu malveillant
      // ne s'exécute dans la page (attaque XSS).
      var htmlSûr = window.RenduAssistant
        ? window.RenduAssistant.rendreMarkdown(donnees.fiche)
        : null;
      if (htmlSûr === null) {
        // Secours si le module de rendu n'est pas chargé : texte échappé, jamais brut.
        var secours = document.createElement("div");
        secours.textContent = donnees.fiche;
        htmlSûr = "<p style=\"white-space:pre-wrap\">" + secours.innerHTML + "</p>";
      }
      ajouterMessage("Assistant", null, htmlSûr, "chat-message--assistant");
      champSujet.value = "";
      afficherEtat("");
    } catch (erreur) {
      afficherEtat("Impossible de contacter le serveur. Vérifiez votre connexion.");
    } finally {
      definirChargement(false);
    }
  });

  // Copie le code d'un bloc quand on clique sur "Copier".
  // Délégation d'événement : un seul écouteur pour tous les blocs (même futurs).
  zoneMessages.addEventListener("click", function (evenement) {
    var boutonCopier = evenement.target.closest(".bloc-code__copier");
    if (!boutonCopier) {
      return;
    }
    var texte = boutonCopier.getAttribute("data-code") || "";
    // API moderne du presse-papier ; sinon on ne fait rien (bouton reste utilisable).
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(texte).then(function () {
        boutonCopier.textContent = "Copié !";
        setTimeout(function () {
          boutonCopier.textContent = "Copier";
        }, 1500);
      });
    }
  });
})();
