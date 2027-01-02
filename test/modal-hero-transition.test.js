import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('module héros autonome : export des helpers attendus par le brief', async () => {
  const hero = await read('../src/js/features/product/modal-hero-transition.js');
  assert.match(hero, /export function canHeroTransition\(\)/);
  assert.match(hero, /export function runHeroOpen\(\{ originImg, applyUpdate, findTargetImg \}\)/);
  assert.match(hero, /export function runHeroClose\(\{ findSourceImg, originImg, applyUpdate \}\)/);
  assert.match(hero, /export function rememberOrigin\(pid, el\)\s*\{/);
  assert.match(hero, /export function findOriginImg\(pid\)/);
  assert.match(hero, /export function setSkipHeroClose\(value\)/);
  assert.match(hero, /export const HERO_NAME = 'nrj-hero'/);
  assert.match(hero, /export function consumeSkipHeroClose\(\)/);
  // Pas d'import depuis les modules de la fiche (pas de cycle).
  assert.ok(!hero.includes("from './modal-render.js'"));
  assert.ok(!hero.includes("from './modal-actions.js'"));
  // Nettoyage après finished et en cas d'erreur.
  assert.match(hero, /vt\.finished\.then\(finish, finish\)/);
  assert.match(hero, /clearNames\(sourceImg, originImg\)/);
});

test('ouverture : 3e paramètre origine + héros dans le callback de mise à jour', async () => {
  const render = await read('../src/js/features/product/modal-render.js');
  assert.match(render, /export async function openProductModal\(pid, initialSelection = null, originEl = null\)/);
  assert.match(render, /if \(originEl\) rememberOrigin\(pid, originEl\);/);
  assert.match(render, /runHeroOpen\(/);
  // Le nom quitte la source et rejoint la cible dans le même callback.
  assert.match(render, /originImg\.style\.viewTransitionName = '';/);
  assert.match(render, /targetImg\.style\.viewTransitionName = HERO_NAME;/);
  assert.match(render, /modal\.classList\.add\('hero-transition'\)/);
  // Repli : pas de classe spéciale, base CSS à 280 ms.
  assert.ok(!render.includes('nrj-fast'));
});

test("fermeture : héros sur la carte d'origine, drag-to-close préservé", async () => {
  const actions = await read('../src/js/features/product/modal-actions.js');
  assert.match(actions, /runHeroClose\(/);
  assert.match(actions, /const doHero = !consumeSkipHeroClose\(\);/);
  assert.match(actions, /setSkipHeroClose\(true\)[\s\S]*?closeProductModal\(\)/);
  // La fermeture héro échange le nom fiche -> carte dans le callback.
  assert.match(actions, /sourceImg\.style\.viewTransitionName = '';/);
  assert.match(actions, /targetImg\.style\.viewTransitionName = HERO_NAME;/);
  assert.ok(!actions.includes('nrj-fast'));
});

test('délégation de clics : la carte tapée est passée comme origine', async () => {
  const click = await read('../src/js/features/app/click-delegation.js');
  assert.match(click, /openProductModal\(parseInt\(recCard\.dataset\.productId\), null, recCard\)/);
  assert.match(click, /openProductModal\(parseInt\(card\.dataset\.productId\), null, card\)/);
});

test('CSS héros : pseudo-éléments, durées, repli 280 ms, réduction de mouvement', async () => {
  const css = await read('../src/css/components/product-modal.css');
  assert.match(css, /::view-transition-group\(nrj-hero\)\s*\{[^}]*animation-duration:\s*280ms[^}]*animation-timing-function:[^}]*\}/s);
  assert.match(css, /::view-transition-old\(nrj-hero\),\s*::view-transition-new\(nrj-hero\)\s*\{[^}]*object-fit:\s*cover[^}]*\}/s);
  assert.match(css, /::view-transition-old\(root\),\s*::view-transition-new\(root\)\s*\{[^}]*animation-duration:\s*150ms[^}]*\}/s);
  assert.match(css, /#productModal\.hero-transition\s*\{[^}]*transition:\s*none\s*!important;\s*\}/s);
  assert.match(css, /#productModal\.hero-transition\s*\.modal-sheet\s*\{[^}]*transform:\s*translateY\(0\)[^}]*\}/s);
  assert.ok(!css.includes('nrj-fast'));
  assert.match(css, /transition: transform 0\.28s/);
  assert.match(css, /transition: opacity 0\.28s ease/);
  const rmBlock = css.split('@media (prefers-reduced-motion: reduce) {')[1]?.split('}')[0] || '';
  assert.ok(rmBlock.includes('.modal-sheet') && rmBlock.includes('.product-modal'));
});
