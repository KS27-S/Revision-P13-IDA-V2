/*
 * assistant-rendu.js
 * Transforme la réponse Markdown de l'assistant en HTML sûr, prêt à afficher.
 *
 * Pourquoi un fichier à part : la même fonction sert dans la page (navigateur)
 * et dans les tests (Node). On peut ainsi vérifier la sécurité sans lancer le site.
 */
(function (racine, fabrique) {
  // Compatibilité simple : navigateur -> window.RenduAssistant ; Node -> module.exports.
  if (typeof module === "object" && module.exports) {
    module.exports = fabrique();
  } else {
    racine.RenduAssistant = fabrique();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Liste blanche : seules ces balises sont autorisées dans la réponse affichée.
  // Tout le reste (script, img, iframe, form, svg, etc.) est supprimé par DOMPurify.
  var BALISES_AUTORISEES = [
    "p", "br", "strong", "em", "ul", "ol", "li",
    "h1", "h2", "h3", "h4",
    "code", "pre", "blockquote", "hr",
    "table", "thead", "tbody", "tr", "th", "td", "a"
  ];

  // Attributs autorisés. Pas de "style", pas d'attributs on* (onclick, onerror...).
  // "class" sert au nom du langage sur les blocs de code ; "href/target/rel" aux liens.
  var ATTRIBUTS_AUTORISES = ["href", "target", "rel", "class"];

  // Vérifie qu'un lien ne pointe que vers http ou https.
  // Pourquoi : un lien "javascript:..." exécuterait du code au clic. On le bloque.
  function lienSecurise(href) {
    if (typeof href !== "string") {
      return false;
    }
    var valeur = href.trim().toLowerCase();
    return valeur.indexOf("http://") === 0 || valeur.indexOf("https://") === 0;
  }

  // Échappe le texte brut pour l'afficher tel quel (fallback si le Markdown casse).
  // Pourquoi : textContent/échappement garantit qu'aucune balise ne s'exécute.
  function echapperHtml(texte) {
    return String(texte)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // Applique les règles de sécurité sur les liens APRÈS le nettoyage DOMPurify.
  // Pourquoi après : DOMPurify a déjà retiré les balises interdites ; ici on force
  // target/rel sur les liens sûrs et on neutralise les liens de schéma dangereux.
  function securiserLiens(conteneur) {
    var liens = conteneur.querySelectorAll("a");
    for (var i = 0; i < liens.length; i++) {
      var lien = liens[i];
      var href = lien.getAttribute("href") || "";
      if (lienSecurise(href)) {
        // Ouvre dans un nouvel onglet, sans donner accès à notre page (noopener).
        lien.setAttribute("target", "_blank");
        lien.setAttribute("rel", "noopener noreferrer");
      } else {
        // Lien dangereux (javascript:, data:, etc.) : on enlève l'adresse.
        lien.removeAttribute("href");
        lien.removeAttribute("target");
        lien.removeAttribute("rel");
      }
    }
  }

  // Ajoute le nom du langage et un bouton "Copier" sur chaque bloc de code.
  // Pourquoi : aide la lecture (HTML/CSS/JS) et permet de copier sans sélectionner.
  function enrichirBlocsCode(conteneur, doc) {
    var blocs = conteneur.querySelectorAll("pre");
    for (var i = 0; i < blocs.length; i++) {
      var pre = blocs[i];
      if (pre.parentElement && pre.parentElement.classList.contains("bloc-code")) {
        continue; // déjà traité
      }
      var code = pre.querySelector("code");
      var classe = code ? (code.getAttribute("class") || "") : "";
      var match = classe.match(/language-([a-z0-9_-]+)/i);
      var langage = match ? match[1].toLowerCase() : "";

      // Enveloppe <div class="bloc-code"> autour du <pre> pour placer la barre d'outils.
      var enveloppe = doc.createElement("div");
      enveloppe.className = "bloc-code";

      var barre = doc.createElement("div");
      barre.className = "bloc-code__barre";

      var etiquette = doc.createElement("span");
      etiquette.className = "bloc-code__langage";
      etiquette.textContent = langage || "code";
      barre.appendChild(etiquette);

      var bouton = doc.createElement("button");
      bouton.type = "button";
      bouton.className = "bloc-code__copier";
      bouton.textContent = "Copier";
      bouton.setAttribute("aria-label", "Copier le code");
      // Le texte à copier est le texte brut du code (pas le HTML).
      bouton.setAttribute("data-code", code ? code.textContent : pre.textContent);
      barre.appendChild(bouton);

      pre.parentNode.insertBefore(enveloppe, pre);
      enveloppe.appendChild(barre);
      enveloppe.appendChild(pre);
    }
  }

  /*
   * Convertit un texte Markdown en HTML sûr.
   * - texte : la réponse de l'assistant (Markdown).
   * - options.marked : la bibliothèque marked (ou window.marked).
   * - options.DOMPurify : la bibliothèque DOMPurify (ou window.DOMPurify).
   * - options.document : le document (utile en test avec jsdom).
   * Retourne une chaîne HTML sûre (jamais de script exécutable).
   */
  function rendreMarkdown(texte, options) {
    options = options || {};
    var markedLib = options.marked || (typeof marked !== "undefined" ? marked : null);
    var purify = options.DOMPurify || (typeof DOMPurify !== "undefined" ? DOMPurify : null);
    var doc = options.document || (typeof document !== "undefined" ? document : null);

    // Si le texte est vide ou non texte, on renvoie une chaîne vide.
    if (typeof texte !== "string" || texte === "") {
      return "";
    }

    // Si les bibliothèques manquent, on affiche le texte échappé (jamais du HTML brut).
    // Pourquoi : mieux vaut du texte simple que d'insérer du contenu non nettoyé.
    if (!markedLib || !purify || !doc) {
      return "<p>" + echapperHtml(texte) + "</p>";
    }

    try {
      // 1) Markdown -> HTML (marked). breaks:true garde les retours à la ligne simples.
      var htmlBrut = markedLib.parse(texte, { breaks: true, gfm: true });

      // 2) Nettoyage de sécurité (DOMPurify) AVANT toute insertion dans la page.
      // C'est l'étape qui retire <script>, onerror, javascript:, etc.
      var htmlPropre = purify.sanitize(htmlBrut, {
        ALLOWED_TAGS: BALISES_AUTORISEES,
        ALLOWED_ATTR: ATTRIBUTS_AUTORISES,
        ALLOW_DATA_ATTR: false
      });

      // 3) Post-traitement dans un conteneur détaché (pas encore dans la page).
      var conteneur = doc.createElement("div");
      conteneur.innerHTML = htmlPropre;
      securiserLiens(conteneur);
      enrichirBlocsCode(conteneur, doc);
      return conteneur.innerHTML;
    } catch (e) {
      // Markdown mal formé ou erreur inattendue : on affiche le texte brut échappé.
      // Pourquoi : la page ne doit jamais casser à cause d'une réponse bizarre.
      return "<p>" + echapperHtml(texte) + "</p>";
    }
  }

  return {
    rendreMarkdown: rendreMarkdown,
    BALISES_AUTORISEES: BALISES_AUTORISEES,
    ATTRIBUTS_AUTORISES: ATTRIBUTS_AUTORISES
  };
});
