/*
 * assistant-ui.js
 * Petite aide pour l'affichage de la page assistant.
 *
 * Règle : l'introduction (titre/texte d'accueil au-dessus du chat) est visible
 * seulement quand la conversation n'a pas encore commencé. Dès le premier envoi
 * d'un message par l'étudiant, on la cache pour laisser la place aux messages.
 */
(function (racine, fabrique) {
  // Compatibilité : navigateur -> window.AssistantUI ; Node -> module.exports (tests).
  if (typeof module === "object" && module.exports) {
    module.exports = fabrique();
  } else {
    racine.AssistantUI = fabrique();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  // Indique si la conversation contient au moins un message envoyé par l'étudiant.
  // Pourquoi un marqueur data-message-envoye : au chargement, seul le message
  // d'accueil est présent ; il ne doit pas compter comme "l'étudiant a envoyé".
  function conversationDemarree(zoneMessages) {
    if (!zoneMessages) {
      return false;
    }
    return Boolean(zoneMessages.querySelector("[data-message-envoye='true']"));
  }

  // Cache ou montre l'introduction selon l'état de la conversation.
  // Pourquoi l'attribut hidden : il masque l'élément sans le supprimer du DOM,
  // et le CSS peut garantir qu'il ne prend plus de place.
  function actualiserIntro(intro, zoneMessages) {
    if (!intro) {
      return;
    }
    var demarree = conversationDemarree(zoneMessages);
    if (demarree) {
      intro.setAttribute("hidden", "");
    } else {
      intro.removeAttribute("hidden");
    }
  }

  // Marque la zone comme "conversation démarrée" (appelé au moment de l'envoi).
  // On pose le marqueur sur la zone pour garder une règle simple et testable.
  function marquerConversationDemarree(zoneMessages) {
    if (!zoneMessages) {
      return;
    }
    zoneMessages.setAttribute("data-conversation-demarree", "true");
  }

  return {
    actualiserIntro: actualiserIntro,
    conversationDemarree: conversationDemarree,
    marquerConversationDemarree: marquerConversationDemarree
  };
});
