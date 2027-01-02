// ═══ Utils — images (proxy wsrv.nl, variantes, watchdog, préchargement, upgrade) ═══
// Éclaté de utils.js (refacto-archi). Le watchdog démarre au chargement
// du module (side-effect historique de utils.js ligne 284).
import { escapeHtml } from './escape-html.js';

const SIZE_TIERS = [100, 150, 200, 300, 400, 500, 600, 800, 1200];

/** Set global pour déduplication du préchargement (module singleton). */
const preloadedSet = new Set();

function normalizeSize(size) {
    for (const tier of SIZE_TIERS) {
        if (size <= tier) return tier;
    }
    return SIZE_TIERS[SIZE_TIERS.length - 1];
}

export function thumb(url, w = 300, h = 400, fit = 'cover', opts = {}) {
    if (!url) return '';
    if (!/^https?:\/\//i.test(url)) return url;

    // wsrv.nl (images.weserv.nl) bloque postimg.* : "Domain or TLD blocked by policy"
    // → 400 JSON, images invisibles (opacity:0 tant que .loaded n'est pas posé).
    // Photon (i0.wp.com), en revanche, accepte ces domaines : resize + crop +
    // strip des métadonnées + WebP négocié via l'en-tête Accept du navigateur.
    // Mesuré le 17/10/2026 : JPEG postimg 283,9 Ko → WebP 21,6 Ko (-92 %).
    // Fallback inchangé : en cas d'échec du proxy, data-full sert l'URL d'origine.
    let parsed;
    try {
        parsed = new URL(url);
    } catch {
        return url;
    }
    const host = parsed.hostname.toLowerCase();

    // exact=true : variantes srcset à ratio imposé (h = w × ratio) — sans
    // normalisation, car les descripteurs `Ww` du srcset doivent correspondre
    // exactement à la largeur réellement servie par le proxy.
    const nw = opts.exact ? w : normalizeSize(w);
    const nh = opts.exact ? h : normalizeSize(h);

    if (host === 'postimg.cc' || host.endsWith('.postimg.cc') ||
        host === 'postimg.org' || host.endsWith('.postimg.org') ||
        host === 'postimages.org' || host.endsWith('.postimages.org')) {
        const crop = fit === 'cover' ? '&crop=1' : '';
        return `https://i0.wp.com/${host}${parsed.pathname}?w=${nw}&h=${nh}${crop}&strip=all&quality=80`;
    }

    const params = new URLSearchParams({
        url,
        w: String(nw),
        h: String(nh),
        fit,
        output: 'webp',
        q: '80'
    });
    return `https://wsrv.nl/?${params.toString()}`;
}

// ═══ Résolution adaptative — écran (srcset/sizes) + connexion ═══
// Le navigateur choisit lui-même la variante (srcset w-descripteurs × sizes ×
// devicePixelRatio) ; la connexion plafonne l'offre. Paliers fiche (contain
// 2:3, h = w × 1.5) et cartes (cover 3:4, h = w × 4/3).
export const MODAL_WIDTH_TIERS = [400, 600, 800, 1200];
export const CARD_WIDTH_TIERS = [300, 400, 600];

// sizes = largeur CSS réelle d'affichage :
// - fiche : feuille pleine largeur mobile, max-width 560px ≥768px (product-modal.css) ;
// - cartes : grille 2 col mobile / 3 col ≥768px / 4 col ≥1024px, padding
//   .products-section 0.8rem, gap 0.6rem (product-card.css).
export const MODAL_SIZES = '(min-width: 768px) 560px, 100vw';
export const CARD_SIZES = '(min-width: 1024px) calc(25vw - 0.85rem), (min-width: 768px) calc(33.33vw - 0.94rem), calc(50vw - 1.1rem)';

/** Objet connexion réel (Network Information API) ou null (Safari, API absente). */
export function getConnection() {
    if (typeof navigator === 'undefined') return null;
    return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

/**
 * Plafond de largeur (px) imposé par la connexion, ou null si aucun plafond.
 * Pur et testable : l'objet connection est passé en paramètre optionnel.
 * saveData ou effectiveType slow-2g/2g/3g → 600 ; 4g+ ou API absente → null.
 */
export function connectionCap(connection = getConnection()) {
    if (!connection) return null;
    if (connection.saveData === true) return 600;
    if (['slow-2g', '2g', '3g'].includes(connection.effectiveType)) return 600;
    return null;
}

/** Paliers autorisés pour un usage donné, une fois le plafond connexion appliqué. */
export function adaptiveWidths(tiers, connection = getConnection()) {
    const cap = connectionCap(connection);
    if (cap === null) return tiers;
    return tiers.filter((w) => w <= cap);
}

/**
 * Palier retenu par le navigateur pour une boîte d'affichage de boxPx pixels
 * physiques : plus petit palier ≥ boxPx, sinon le plus grand palier.
 * Émulation documentée de l'algorithme srcset w-descripteurs (densité
 * minimale couvrante). Sert à l'upgrade héro et au préchargement pointerdown
 * pour viser exactement la variante que le navigateur choisira.
 */
export function pickAdaptiveWidth(tiers, boxPx) {
    for (const tier of tiers) {
        if (tier >= boxPx) return tier;
    }
    return tiers[tiers.length - 1];
}

/** Largeur physique de la zone image de la fiche (100vw mobile, 560px max desktop). */
export function modalBoxPx() {
    if (typeof window === 'undefined') return 800;
    return Math.min(window.innerWidth, 560) * (window.devicePixelRatio || 1);
}

/** srcset fiche produit — contain 2:3 (h = w × 1.5), plafonné connexion. */
export function modalSrcset(url, connection = getConnection()) {
    return adaptiveWidths(MODAL_WIDTH_TIERS, connection)
        .map((w) => `${thumb(url, w, Math.round(w * 1.5), 'contain', { exact: true })} ${w}w`)
        .join(', ');
}

/** srcset cartes catalogue — cover 3:4 (h = w × 4/3), tous les paliers ≤ 600. */
export function cardSrcset(url, connection = getConnection()) {
    return adaptiveWidths(CARD_WIDTH_TIERS, connection)
        .map((w) => `${thumb(url, w, Math.round(w * 4 / 3), 'cover', { exact: true })} ${w}w`)
        .join(', ');
}

/**
 * Variante fiche que le navigateur choisira ici et maintenant (écran +
 * connexion). Même calcul au préchargement pointerdown et à l'upgrade héro →
 * même URL, cache partagé, zéro double téléchargement.
 * @returns {{ w: number, h: number, url: string }}
 */
export function modalVariantFor(url, connection = getConnection()) {
    const tiers = adaptiveWidths(MODAL_WIDTH_TIERS, connection);
    const w = pickAdaptiveWidth(tiers, modalBoxPx());
    const h = Math.round(w * 1.5);
    return { w, h, url: thumb(url, w, h, 'contain', { exact: true }) };
}

function imgErrorHandler(usingProxy) {
    if (usingProxy) {
        // srcset/sizes retirés AVANT de poser l'URL d'origine : sinon le
        // navigateur re-choisit une variante proxy cassée depuis le srcset.
        return `this.onerror=function(){this.onerror=null;this.classList.add('loaded');};this.removeAttribute('srcset');this.removeAttribute('sizes');this.src=this.dataset.full||this.src;this.removeAttribute('data-full');this.removeAttribute('data-ts');`;
    }
    return `this.onerror=null;this.classList.add('loaded');`;
}

export function thumbImg(url, alt = '', w = 300, h = 400, cls = '', opts = {}) {
    if (!url) return '';

    const thumbUrl = thumb(url, w, h);
    const onerr = imgErrorHandler(thumbUrl !== url);
    const clsAttr = cls ? ` class="${escapeHtml(cls)}"` : '';
    const loading = opts.loading || 'lazy';
    const pri = opts.fetchpriority ? ` fetchpriority="${escapeHtml(opts.fetchpriority)}"` : '';
    // srcset/sizes opt-in (cartes catalogue, résultats, reco) : le src 300x400
    // reste le repli (navigateurs sans srcset), le navigateur choisit sinon.
    const srcsetAttr = opts.srcset ? ` srcset="${escapeHtml(opts.srcset)}"` : '';
    const sizesAttr = opts.sizes ? ` sizes="${escapeHtml(opts.sizes)}"` : '';

    return `<img${clsAttr} src="${escapeHtml(thumbUrl)}"${srcsetAttr}${sizesAttr} data-full="${escapeHtml(url)}" data-ts="${Date.now()}" alt="${escapeHtml(alt)}" loading="${loading}"${pri} referrerpolicy="no-referrer" decoding="async" onload="this.classList.add('loaded')" onerror="${onerr}" width="${w}" height="${h}">`;
}

export function modalImg(url, alt = '') {
    if (!url) return '';

    const thumbUrl = thumb(url, 800, 1200, 'contain');
    const onerr = imgErrorHandler(thumbUrl !== url);
    // srcset adaptatif (écran + connexion, plafond inclus) ; le src 800x1200
    // reste le repli pour les navigateurs sans srcset.
    const srcset = modalSrcset(url);
    const srcsetAttr = srcset ? ` srcset="${escapeHtml(srcset)}"` : '';

    return `<img src="${escapeHtml(thumbUrl)}"${srcsetAttr} sizes="${MODAL_SIZES}" data-full="${escapeHtml(url)}" data-ts="${Date.now()}" alt="${escapeHtml(alt)}" loading="eager" decoding="async" onload="this.classList.add('loaded')" onerror="${onerr}" style="width:100%;height:100%;object-fit:contain;">`;
}

export function searchThumbImg(url, alt = '') {
    if (!url) return '';

    const thumbUrl = thumb(url, 100, 100, 'cover');
    const onerr = imgErrorHandler(thumbUrl !== url);

    return `<img src="${escapeHtml(thumbUrl)}" data-full="${escapeHtml(url)}" data-ts="${Date.now()}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async" onload="this.classList.add('loaded')" onerror="${onerr}" style="width:100%;height:100%;object-fit:cover;">`;
}

/**
 * Précharge une image via le proxy (wsrv/Photon) et attend decode().
 * Dédupliqué via preloadedSet module-level.
 * @param {string} url URL originale
 * @param {number} w largeur cible
 * @param {number} h hauteur cible
 * @param {string} fit 'cover' | 'contain'
 * @param {object} opts { priority?: 'high'|'low' }
 * @returns {Promise<void>} résout quand l'image est décodée (prête à l'affichage sans flash)
 */
export function preloadImage(url, w = 800, h = 1200, fit = 'contain', opts = {}) {
    if (!url) return Promise.resolve();
    const key = `${url}@${w}x${h}x${fit}`;
    if (preloadedSet.has(key)) return Promise.resolve();
    preloadedSet.add(key);

    const thumbUrl = thumb(url, w, h, fit);
    return new Promise((resolve) => {
        const img = new Image();
        img.referrerPolicy = 'no-referrer';
        img.decoding = 'async';
        img.fetchPriority = opts.priority || 'low';
        img.onload = () => {
            // decode() natif si dispo (Chrome 65+, Firefox 68+, Safari 14.1+)
            const done = () => { resolve(); }; // clé conservée: dédup durable, cache navigateur en relais
            if (typeof img.decode === 'function') {
                img.decode().then(done, done);
            } else {
                // Fallback : requestAnimationFrame × 2 pour laisser le navigateur décoder
                requestAnimationFrame(() => requestAnimationFrame(done));
            }
        };
        img.onerror = () => { preloadedSet.delete(key); resolve(); }; // ne pas bloquer
        img.src = thumbUrl;
    });
}

/**
 * Upgrade progressif d'une <img> déjà affichée (src = URL carte cover) vers l'URL modal contain.
 * Sans flash : garde .loaded, gère la transition object-fit cover → contain.
 * Garde anti-course : vérifie génération, élément connecté, slide inchangé.
 * @param {HTMLImageElement} imgEl élément image déjà dans le DOM (avec .loaded)
 * @param {string} newSrc nouvelle URL (déjà décodée via preloadImage)
 * @param {object} ctx { generation: number, slideIndex: number, getCurrentSlideIndex: () => number }
 * @returns {Promise<boolean>} true si upgrade effectué, false si annulé (course)
 */
export function upgradeImage(imgEl, newSrc, ctx = {}) {
    const { generation, slideIndex, getCurrentSlideIndex } = ctx;

    // Garde anti-course : génération modale changée ?
    if (typeof generation === 'number' && generation !== window.nrjModalGeneration) {
        return Promise.resolve(false);
    }
    // Élément déconnecté ?
    if (!imgEl.isConnected) {
        return Promise.resolve(false);
    }
    // Slide changé pendant l'attente ?
    if (typeof slideIndex === 'number' && typeof getCurrentSlideIndex === 'function') {
        if (getCurrentSlideIndex() !== slideIndex) {
            return Promise.resolve(false);
        }
    }

    return new Promise((resolve) => {
        // L'image est déjà loaded (opacity:1). On swap le src.
        // Pour éviter un saut de cadrage brutal (cover → contain), on :
        // 1. Garde object-fit:cover le temps du swap (l'image remplit le cadre)
        // 2. Une fois le nouveau src chargé, on passe à contain
        const onLoad = () => {
            imgEl.removeEventListener('load', onLoad);
            imgEl.removeEventListener('error', onError);
            // Transition douce : cover → contain
            imgEl.style.transition = 'object-fit 0.2s ease';
            imgEl.style.objectFit = 'contain';
            // Nettoyer la transition après
            setTimeout(() => { imgEl.style.transition = ''; }, 250);
            resolve(true);
        };
        const onError = () => {
            imgEl.removeEventListener('load', onLoad);
            imgEl.removeEventListener('error', onError);
            // En cas d'erreur, on garde l'image actuelle (déjà loaded)
            resolve(false);
        };
        imgEl.addEventListener('load', onLoad, { once: true });
        imgEl.addEventListener('error', onError, { once: true });
        // Retirer un éventuel srcset/sizes : le src explicite doit gagner,
        // sinon le navigateur re-choisit une variante du srcset.
        imgEl.removeAttribute('srcset');
        imgEl.removeAttribute('sizes');
        imgEl.src = newSrc;
    });
}

// Exposer la génération courante pour les gardes anti-course (lecture seule)
export function getModalGeneration() {
    return window.nrjModalGeneration || 0;
}

let _watchdogStarted = false;
function startImgWatchdog() {
    if (_watchdogStarted) return;
    _watchdogStarted = true;
    setInterval(() => {
        const now = Date.now();
        document.querySelectorAll('img[data-full][data-ts]:not(.loaded)').forEach((img) => {
            if (now - Number(img.dataset.ts) > 2500) {
                const full = img.dataset.full;
                img.removeAttribute('data-ts');
                img.removeAttribute('data-full');
                // srcset/sizes retirés avant le repli : sans ça, le navigateur
                // re-choisit une variante proxy au lieu de l'URL d'origine.
                img.removeAttribute('srcset');
                img.removeAttribute('sizes');
                if (full && img.src !== full) {
                    img.src = full;
                } else {
                    img.classList.add('loaded');
                }
            }
        });
    }, 1000);
}
// Démarrage uniquement en navigateur : permet d'importer le module dans les
// tests node (document/setInterval absents).
if (typeof document !== 'undefined') {
    startImgWatchdog();
}
