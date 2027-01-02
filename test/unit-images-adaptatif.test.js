import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// ── Tests unitaires — résolution d'image adaptative (écran + connexion) ──
// images.js est importable côté node : le watchdog ne démarre que si
// `document` existe (garde typeof document !== 'undefined').

import {
    MODAL_WIDTH_TIERS,
    CARD_WIDTH_TIERS,
    MODAL_SIZES,
    CARD_SIZES,
    getConnection,
    connectionCap,
    adaptiveWidths,
    pickAdaptiveWidth,
    modalSrcset,
    cardSrcset,
    modalVariantFor,
    thumb,
} from '../src/js/utils/images.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

// ── 1. Plafond connexion (fonction pure, connection en paramètre) ──

test('connectionCap : API absente (Safari) → aucun plafond', () => {
    assert.equal(connectionCap(null), null);
    assert.equal(connectionCap(undefined), null);
});

test('connectionCap : saveData → plafond 600', () => {
    assert.equal(connectionCap({ saveData: true, effectiveType: '4g' }), 600);
});

test('connectionCap : slow-2g / 2g / 3g → plafond 600', () => {
    assert.equal(connectionCap({ effectiveType: 'slow-2g' }), 600);
    assert.equal(connectionCap({ effectiveType: '2g' }), 600);
    assert.equal(connectionCap({ effectiveType: '3g' }), 600);
});

test('connectionCap : 4g ou type inconnu → aucun plafond', () => {
    assert.equal(connectionCap({ effectiveType: '4g' }), null);
    assert.equal(connectionCap({ effectiveType: '10g' }), null);
    assert.equal(connectionCap({}), null);
});

// ── 2. Paliers adaptatifs (srcset plafonné) ──

test('adaptiveWidths : sans plafond, tous les paliers fiche sont proposés', () => {
    assert.deepEqual(adaptiveWidths(MODAL_WIDTH_TIERS, null), [400, 600, 800, 1200]);
    assert.deepEqual(adaptiveWidths(MODAL_WIDTH_TIERS, { effectiveType: '4g' }), [400, 600, 800, 1200]);
});

test('adaptiveWidths : 3g plafonne la fiche à 600 (800 et 1200 retirés)', () => {
    assert.deepEqual(adaptiveWidths(MODAL_WIDTH_TIERS, { effectiveType: '3g' }), [400, 600]);
    assert.deepEqual(adaptiveWidths(MODAL_WIDTH_TIERS, { saveData: true }), [400, 600]);
});

test('adaptiveWidths : les cartes (≤ 600) ne sont pas affectées par le plafond fiche', () => {
    assert.deepEqual(adaptiveWidths(CARD_WIDTH_TIERS, { effectiveType: '2g' }), [300, 400, 600]);
});

// ── 3. Sélection de variante (émulation du choix navigateur) ──

test('pickAdaptiveWidth : plus petit palier ≥ boîte physique, sinon le plus grand', () => {
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 350), 400);
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 400), 400);
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 560), 600);
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 780), 800);
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 1170), 1200);
    assert.equal(pickAdaptiveWidth([400, 600, 800, 1200], 2400), 1200);
    assert.equal(pickAdaptiveWidth([300, 400, 600], 354), 400);
});

test('modalVariantFor : cohérence w/h (2:3) et URL proxy exacte', () => {
    const url = 'https://example.com/photo.jpg';
    const v = modalVariantFor(url, null);
    assert.equal(v.h, Math.round(v.w * 1.5));
    assert.ok(MODAL_WIDTH_TIERS.includes(v.w));
    // URL identique à thumb() exact → même entrée de cache que le srcset
    assert.equal(v.url, thumb(url, v.w, v.h, 'contain', { exact: true }));
    assert.match(v.url, /w=\d+&h=\d+/);
});

test('modalVariantFor : connexion lente → variante ≤ 600', () => {
    const url = 'https://example.com/photo.jpg';
    const v = modalVariantFor(url, { effectiveType: '3g' });
    assert.ok(v.w <= 600);
});

// ── 4. Génération srcset ──

test('modalSrcset : un candidat `URL Ww` par palier, ratio 2:3 exact (h = w × 1.5)', () => {
    const url = 'https://example.com/photo.jpg';
    const srcset = modalSrcset(url, null);
    const candidates = srcset.split(', ');
    assert.equal(candidates.length, 4);
    for (const c of candidates) {
        const m = c.match(/^(.*) (\d+)w$/);
        assert.ok(m, `candidat srcset mal formé : ${c}`);
        const [, src, w] = m;
        assert.match(src, new RegExp(`w=${w}&h=${Math.round(Number(w) * 1.5)}`));
    }
    assert.match(srcset, /w=800&h=1200&\S* 800w/);
    assert.match(srcset, /w=1200&h=1800&\S* 1200w/);
});

test('modalSrcset : connexion 3g → pas de candidats au-dessus de 600w', () => {
    const srcset = modalSrcset('https://example.com/photo.jpg', { effectiveType: '3g' });
    assert.match(srcset, /600w/);
    assert.ok(!srcset.includes('800w'));
    assert.ok(!srcset.includes('1200w'));
});

test('cardSrcset : paliers 300/400/600 cover ratio 3:4', () => {
    const url = 'https://example.com/photo.jpg';
    const srcset = cardSrcset(url, null);
    const candidates = srcset.split(', ');
    assert.equal(candidates.length, 3);
    for (const c of candidates) {
        const m = c.match(/^(.*) (\d+)w$/);
        assert.ok(m, `candidat srcset mal formé : ${c}`);
        const [, src, w] = m;
        assert.match(src, new RegExp(`w=${w}&h=${Math.round(Number(w) * 4 / 3)}`));
    }
    assert.match(srcset, /w=300&h=400&\S* 300w/);
    assert.match(srcset, /w=600&h=800&\S* 600w/);
});

test('thumb : exact=true ignore la normalisation (srcset à ratio imposé)', () => {
    const url = 'https://example.com/photo.jpg';
    assert.match(thumb(url, 600, 900, 'contain', { exact: true }), /w=600&h=900/);
    // Sans exact : normalisation historique (900 → 1200)
    assert.match(thumb(url, 600, 900, 'contain'), /w=600&h=1200/);
});

test('thumb exact : variante 300w des cartes identique au src historique (cache partagé)', () => {
    const url = 'https://example.com/photo.jpg';
    assert.equal(thumb(url, 300, 400, 'cover', { exact: true }), thumb(url, 300, 400, 'cover'));
});

// ── 5. Alignement preload ↔ choix navigateur ──

test('alignement : la variante préchargée au pointerdown est un candidat du srcset fiche', () => {
    const url = 'https://example.com/photo.jpg';
    for (const connection of [null, { effectiveType: '4g' }, { effectiveType: '3g' }, { saveData: true }]) {
        const srcset = modalSrcset(url, connection);
        const variant = modalVariantFor(url, connection);
        assert.match(srcset, new RegExp(`${variant.url.replace(/[.?]/g, '\\$&')} ${variant.w}w`));
    }
});

// ── 6. Source : attributs et replis anti-régression ──

test('images.js : exports adaptatifs présents', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /export const MODAL_WIDTH_TIERS = \[400, 600, 800, 1200\];/);
    assert.match(img, /export const CARD_WIDTH_TIERS = \[300, 400, 600\];/);
    assert.match(img, /export function connectionCap\(connection = getConnection\(\)\)/);
    assert.match(img, /export function adaptiveWidths\(tiers, connection = getConnection\(\)\)/);
    assert.match(img, /export function pickAdaptiveWidth\(tiers, boxPx\)/);
    assert.match(img, /export function modalVariantFor\(url, connection = getConnection\(\)\)/);
});

test('images.js : handler erreur proxy retire srcset/sizes avant repli data-full', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /this\.removeAttribute\('srcset'\);this\.removeAttribute\('sizes'\);this\.src=this\.dataset\.full/);
});

test('images.js : watchdog retire srcset/sizes avant repli URL origine', async () => {
    const img = await read('../src/js/utils/images.js');
    const watchdog = img.slice(img.indexOf('function startImgWatchdog'));
    assert.match(watchdog, /img\.removeAttribute\('srcset'\);\s*img\.removeAttribute\('sizes'\);/);
});

test('images.js : modalImg pose srcset + sizes fiche ; thumbImg srcset opt-in', async () => {
    const img = await read('../src/js/utils/images.js');
    assert.match(img, /const srcset = modalSrcset\(url\);/);
    assert.match(img, /sizes="\$\{MODAL_SIZES\}"/);
    assert.match(img, /const srcsetAttr = opts\.srcset \? ` srcset="\$\{escapeHtml\(opts\.srcset\)\}"` : '';/);
});

test('images.js : sizes reflètent la grille et la modale réelles', async () => {
    const img = await read('../src/js/utils/images.js');
    // Fiche : 560px max ≥768px (product-modal.css), 100vw mobile
    assert.match(img, /MODAL_SIZES = '\(min-width: 768px\) 560px, 100vw'/);
    // Cartes : 2 col mobile, 3 col ≥768, 4 col ≥1024 (product-card.css)
    assert.match(img, /CARD_SIZES = '\(min-width: 1024px\) calc\(25vw - 0\.85rem\), \(min-width: 768px\) calc\(33\.33vw - 0\.94rem\), calc\(50vw - 1\.1rem\)'/);
});

test('cartes : srcset + sizes posés sur catalogue, recherche, recommandations', async () => {
    const card = await read('../src/js/features/catalogue/render-product-card.js');
    assert.match(card, /cardSrcset\(p\.image\)/);
    assert.match(card, /sizes: CARD_SIZES/);
    const search = await read('../src/js/features/search/search-view.js');
    assert.match(search, /cardSrcset\(p\.image\)/);
    const rec = await read('../src/js/features/product/modal-recommendations.js');
    assert.match(rec, /cardSrcset\(r\.image\)/);
    const visual = await read('../src/js/services/visual-search.js');
    assert.match(visual, /cardSrcset\(r\.image\)/);
});

test('carousel : upgrade héro vise modalVariantFor (pas un 800 forcé), repli srcset retiré', async () => {
    const carousel = await read('../src/js/features/product/modal-carousel.js');
    assert.match(carousel, /const modalThumbUrl = modalVariantFor\(u\)\.url;/);
    assert.match(carousel, /const pendingVariant = modalVariantFor\(pendingUpgrade\.dataset\.upgradeOriginal\);/);
    assert.match(carousel, /this\.removeAttribute\('srcset'\);this\.removeAttribute\('sizes'\);this\.src=this\.dataset\.full/);
});

test('click-delegation : connexion lente → préchargements carrousel non critiques différés', async () => {
    const click = await read('../src/js/features/app/click-delegation.js');
    assert.match(click, /const capped = connectionCap\(getConnection\(\)\) !== null;/);
    assert.match(click, /if \(capped && idx > 0\) return;/);
});

test('getConnection : null hors navigateur (importable dans les tests node)', () => {
    assert.equal(getConnection(), null);
});
