
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { actualiserIntro, conversationDemarree } = require('../public/assistant-ui.js');

test("intro visible quand la conversation n'a pas de message envoyé, masquée après le premier envoi", () => {
  // On simule la page : un bloc intro + la zone de messages avec le seul accueil.
  const dom = new JSDOM(`<!doctype html><body>
    <div id="assistant-intro"><h1>Intro</h1></div>
    <div id="assistant-messages">
      <article class="chat-message chat-message--assistant"><p>Bonjour</p></article>
    </div>
  </body>`);
  const doc = dom.window.document;
  const intro = doc.getElementById('assistant-intro');
  const zone = doc.getElementById('assistant-messages');

  // Au départ : aucun message "envoyé" par l'étudiant -> intro visible.
  actualiserIntro(intro, zone);
  assert.equal(conversationDemarree(zone), false);
  assert.equal(intro.hasAttribute('hidden'), false);

  // L'étudiant envoie un message : on marque ce message comme envoyé.
  const msg = doc.createElement('article');
  msg.className = 'chat-message chat-message--etudiant';
  msg.setAttribute('data-message-envoye', 'true');
  msg.textContent = 'Ma question';
  zone.appendChild(msg);

  // Après le premier envoi -> intro masquée.
  actualiserIntro(intro, zone);
  assert.equal(conversationDemarree(zone), true);
  assert.equal(intro.hasAttribute('hidden'), true);

  // Cas "nouvelle conversation / rechargement" : plus aucun message envoyé -> intro revient.
  msg.remove();
  // (le message d'accueil reste, mais sans data-message-envoye)
  actualiserIntro(intro, zone);
  assert.equal(conversationDemarree(zone), false);
  assert.equal(intro.hasAttribute('hidden'), false);
});


test("au chargement de assistant.html, la conversation ne contient que le message d'accueil et aucun message envoyé", () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const dossierTests = path.dirname(fileURLToPath(import.meta.url));
  const html = fs.readFileSync(path.join(dossierTests, '..', 'public', 'assistant.html'), 'utf8');
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const zone = doc.getElementById('assistant-messages');
  const intro = doc.getElementById('assistant-intro');

  const messages = zone.querySelectorAll('.chat-message');
  assert.equal(messages.length, 1, 'un seul message au chargement : le message d\'accueil');
  assert.match(messages[0].textContent, /Bonjour ! Je pourrai vous expliquer une notion/);
  assert.ok(messages[0].classList.contains('chat-message--assistant'));

  // Aucun message marqué comme envoyé -> conversation pas démarrée, intro visible.
  assert.equal(zone.querySelector("[data-message-envoye='true']"), null);
  assert.equal(conversationDemarree(zone), false);
  actualiserIntro(intro, zone);
  assert.equal(intro.hasAttribute('hidden'), false);
});
