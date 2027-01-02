import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

// ── Tests unitaires pour images fiche instantanées + héros v2 ──

test('images.js : export preloadImage, upgradeImage, getModalGeneration, preloadedSet', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /export function preloadImage\(url, w = 800, h = 1200, fit = 'contain', opts = \{\}\)/);
    assert.match(img, /export function upgradeImage\(imgEl, newSrc, ctx = \{\}\)/);
    assert.match(img, /export function getModalGeneration\(\)/);
    assert.match(img, /const preloadedSet = new Set\(\);/);
    // preloadImage : déduplication via Set, decode() natif, fallback rAF×2
    assert.match(img, /preloadedSet\.has\(key\)/);
    assert.match(img, /preloadedSet\.add\(key\)/);
    assert.match(img, /typeof img\.decode === 'function'/);
    assert.match(img, /requestAnimationFrame\(\(\) => requestAnimationFrame\(done\)\)/);
    // upgradeImage : gardes anti-course (generation, isConnected, slideIndex)
    assert.match(img, /generation !== window\.nrjModalGeneration/);
    assert.match(img, /!imgEl\.isConnected/);
    assert.match(img, /getCurrentSlideIndex\(\) !== slideIndex/);
    // Transition object-fit cover → contain douce
    assert.match(img, /imgEl\.style\.transition = 'object-fit 0\.2s ease'/);
    assert.match(img, /imgEl\.style\.objectFit = 'contain'/);
});

test('modal-carousel.js : buildCarousel accepte initialCardImgUrl, réutilise nœuds si signature inchangée', async () => {
    const carousel = await read('../src/js/features/product/modal-carousel.js');
    // Signature galerie pour réutilisation
    assert.match(carousel, /function computeGallerySignature\(videoUrl, imgs\)/);
    assert.match(carousel, /sc\.dataset\.carouselSig/);
    assert.match(carousel, /newSignature === oldSignature/);
    // Premier paramètre initialCardImgUrl
    assert.match(carousel, /export function buildCarousel\(opts = \{\}\)/);
    assert.match(carousel, /const \{ initialCardImgUrl, preserveScroll = false \} = opts;/);
    // Upgrade première slide : cardUrl (cover) → modalUrl (contain)
    assert.match(carousel, /firstSlideUpgrade/);
    assert.match(carousel, /data-upgrade-src/);
    assert.match(carousel, /data-upgrade-original/);
    assert.match(carousel, /data-slide-index/);
    assert.match(carousel, /object-fit:cover/);
    // Planification upgrade asynchrone avec preloadImage + upgradeImage
    // (variante adaptative modalVariantFor, plus de 800x1200 forcé)
    assert.match(carousel, /preloadImage\(upgradeOriginal, variant\.w, variant\.h, 'contain', \{ priority: 'high' \}\)/);
    assert.match(carousel, /modalVariantFor\(upgradeOriginal\)/);
    assert.match(carousel, /upgradeImage\(imgEl, upgradeSrc/);
    // Gardes anti-course dans l'upgrade (utilise getModalGeneration -> window.nrjModalGeneration)
    assert.match(carousel, /const generation = getModalGeneration\(\);/);
    // Passe getCurrentSlideIndex à upgradeImage (la comparaison se fait dans images.js)
    assert.match(carousel, /getCurrentSlideIndex: \(\) => \{/);
    // Import thumb (dans le même import groupé)
    assert.match(carousel, /thumb.*from.*images\.js/);
});

test('modal-render.js : openProductModal extrait cardImgUrl et le transmet à renderProduct/buildCarousel', async () => {
    const render = await read('../src/js/features/product/modal-render.js');
    // Extraction cardImgUrl depuis originImg (currentSrc : variante srcset réellement en cache)
    assert.match(render, /const cardImgUrl = originImg \? \(originImg\.currentSrc \|\| originImg\.src\) : null;/);
    // Passage à renderProduct dans applyUpdate (héros)
    assert.match(render, /renderProduct\(displayProduct, \{ initialSelection, showSkeleton, deferOptionsPanel: !fullProductCached, initialCardImgUrl: cardImgUrl \}\)/);
    // Passage à renderProduct dans repli (non-héros)
    assert.match(render, /renderProduct\(displayProduct, \{ initialSelection, showSkeleton, deferOptionsPanel: !fullProductCached, initialCardImgUrl: cardImgUrl \}\)/);
    // Enrichissement : PAS d'initialCardImgUrl
    assert.match(render, /Enrichissement : pas d'initialCardImgUrl/);
    assert.match(render, /renderProduct\(fullProduct, \{ preserveSelection: true \}\)/);
});

test('click-delegation.js : pointerdown précharge galerie carousel (max 6, dédupliqué, priorité)', async () => {
    const click = await read('../src/js/features/app/click-delegation.js');
    // Import getProductGalleryForSelection et preloadImage
    assert.match(click, /import \{ getProductGalleryForSelection \} from '\.\.\/\.\.\/services\/product-variants-media\.js';/);
    assert.match(click, /import \{ preloadImage, modalVariantFor, connectionCap, getConnection \} from '\.\.\/\.\.\/utils\/images\.js';/);
    // Logique préchargement dans pointerdown
    assert.match(click, /Préchargement carrousel/);
    assert.match(click, /getProductGalleryForSelection\(p\)/);
    assert.match(click, /slice\(0, 6\)/);
    assert.match(click, /priority = idx === 0 \? 'high' : 'low'/);
    // Préchargement aligné sur la variante adaptative (écran + connexion)
    assert.match(click, /modalVariantFor\(url\)/);
    assert.match(click, /preloadImage\(url, variant\.w, variant\.h, 'contain', \{ priority \}\)/);
});

test('product-modal.css : view-transition-old/new nrj-hero ont border-radius + box-shadow', async () => {
    const css = await read('../src/css/components/product-modal.css');
    assert.match(css, /::view-transition-old\(nrj-hero\),\s*::view-transition-new\(nrj-hero\)\s*\{[^}]*border-radius:\s*var\(--nrj-radius-xl\)\s+var\(--nrj-radius-xl\)\s+0\s+0[^}]*box-shadow:\s*var\(--nrj-shadow-floating\)[^}]*\}/s);
});

test('images.js : preloadImage résout même en cas d\'erreur (ne bloque pas)', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /img\.onerror = \(\) => \{ preloadedSet\.delete\(key\); resolve\(\); \}/);
});

test('modal-carousel.js : réutilisation <img> par URL source si signature changée', async () => {
    const carousel = await read('../src/js/features/product/modal-carousel.js');
    assert.match(carousel, /oldImagesByFull/);
    assert.match(carousel, /oldImagesByFull\.get\(img\.dataset\.full\)/);
    assert.match(carousel, /img\.replaceWith\(old\)/);
});

// Tests d'intégration légers (vérification structure)
test('modal-state.js : modalGeneration exposé pour gardes anti-course', async () => {
    const state = await read('../src/js/features/product/modal-state.js');
    assert.match(state, /export let modalGeneration = 0;/);
    assert.match(state, /export function currentModalGeneration\(\)/);
    assert.match(state, /export function nextModalGeneration\(\)/);
});

test('images.js : thumb() normalise les tailles aux paliers SIZE_TIERS', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /const SIZE_TIERS = \[100, 150, 200, 300, 400, 500, 600, 800, 1200\];/);
    assert.match(img, /function normalizeSize\(size\)/);
});