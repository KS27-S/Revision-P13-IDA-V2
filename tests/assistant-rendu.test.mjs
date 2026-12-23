
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const { rendreMarkdown } = require('../public/assistant-rendu.js');
const createDOMPurify = require('dompurify');
const { marked } = require('marked');

function rendre(texte) {
  // On crée un faux document de navigateur (jsdom) pour chaque rendu.
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  const window = dom.window;
  const DOMPurify = createDOMPurify(window);
  const html = rendreMarkdown(texte, { marked, DOMPurify, document: window.document });
  const conteneur = window.document.createElement('div');
  conteneur.innerHTML = html;
  return { html, conteneur, window };
}

test('rendu Markdown : titres, gras, listes, tableau', () => {
  const md = [
    '## Titre',
    '',
    'Paragraphe avec **gras** et *italique*.',
    '',
    '- item 1',
    '- item 2',
    '',
    '| Col | Val |',
    '| --- | --- |',
    '| A | B |'
  ].join('\n');
  const { conteneur } = rendre(md);
  const h2 = conteneur.querySelector('h2');
  assert.ok(h2);
  assert.equal(h2.textContent, 'Titre');
  assert.ok(conteneur.querySelector('strong'));
  assert.equal(conteneur.querySelector('strong').textContent, 'gras');
  const items = conteneur.querySelectorAll('li');
  assert.equal(items.length, 2);
  assert.ok(conteneur.querySelector('table'));
  assert.ok(conteneur.querySelector('th'));
  assert.ok(conteneur.querySelector('td'));
});

test('bloc de code HTML : affiché comme texte, jamais exécuté', () => {
  const md = "```html\n<div class=\"x\">&lt;bonjour&gt;</div>\n<script>alert(1)</script>\n```";
  const { html, conteneur } = rendre(md);
  const code = conteneur.querySelector('pre code');
  assert.ok(code, 'un bloc code doit exister');
  // Le code HTML doit être visible comme TEXTE dans le bloc...
  assert.match(code.textContent, /<div class="x">/);
  assert.match(code.textContent, /<script>alert\(1\)<\/script>/);
  // ...mais il ne doit PAS exister de vraie balise script/div injectée.
  assert.equal(conteneur.querySelectorAll('script').length, 0);
  // Le <div> du code ne doit pas être un vrai élément du DOM (seulement du texte).
  assert.equal(conteneur.querySelectorAll('div.x').length, 0);
  // Pas d'accents graves qui traînent.
  assert.equal(html.includes('```'), false);
});

test('attaque XSS : <script> retiré', () => {
  const { html, conteneur } = rendre('Bonjour <script>alert("x")</script> monde');
  assert.equal(conteneur.querySelectorAll('script').length, 0);
  assert.equal(/<script/i.test(html), false);
  assert.match(conteneur.textContent, /Bonjour/);
});

test('attaque XSS : attribut onerror retiré', () => {
  const { html, conteneur } = rendre('<img src=x onerror="alert(1)">');
  // l'image entière est interdite (liste blanche) et l'attribut onerror aussi
  assert.equal(conteneur.querySelectorAll('img').length, 0);
  assert.equal(/onerror/i.test(html), false);
});

test('attaque XSS : lien javascript: neutralisé', () => {
  const { html, conteneur } = rendre('[clique](javascript:alert(1))');
  const lien = conteneur.querySelector('a');
  // soit le lien n'a plus d'href, soit il n'existe pas ; en tout cas pas de javascript:
  assert.equal(/javascript:/i.test(html), false);
  if (lien) {
    const href = (lien.getAttribute('href') || '').toLowerCase();
    assert.equal(href.startsWith('javascript:'), false);
  }
  assert.match(conteneur.textContent, /clique/);
});

test('attaque XSS : attribut onclick retiré', () => {
  const { html, conteneur } = rendre('<p onclick="alert(1)">texte</p>');
  assert.equal(/onclick/i.test(html), false);
  const p = conteneur.querySelector('p');
  assert.ok(p);
  assert.equal(p.getAttribute('onclick'), null);
  assert.equal(p.textContent, 'texte');
});

test('lien http sûr : target blank + rel noopener', () => {
  const { conteneur } = rendre('[doc](https://example.com/page)');
  const lien = conteneur.querySelector('a');
  assert.ok(lien);
  assert.equal(lien.getAttribute('href'), 'https://example.com/page');
  assert.equal(lien.getAttribute('target'), '_blank');
  assert.equal(lien.getAttribute('rel'), 'noopener noreferrer');
});

test('Markdown mal formé / bloc non fermé : pas de crash, texte lisible', () => {
  const md = "## Titre\n\n```html\n<div>pas fermé";
  let html;
  assert.doesNotThrow(() => {
    html = rendre(md).html;
  });
  // Le contenu doit rester lisible (le texte "pas fermé" est présent).
  assert.match(html, /pas ferm/);
  // Toujours aucune balise script injectée.
  assert.equal(/<script/i.test(html), false);
});

test('texte vide : renvoie une chaîne vide', () => {
  assert.equal(rendre('').html, '');
  assert.equal(rendre(null).html, '');
});
