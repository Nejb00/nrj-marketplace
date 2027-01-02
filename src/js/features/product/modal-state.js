// ═══ Fiche produit — état partagé de la modale ═══
// Éclaté de product-modal.js (refacto-archi). Les anciennes variables de
// closure d'openProductModal vivent dans modalCtx, importé par tous les
// modules de la fiche. Side-effects DOM historiques conservés ici.
// Importe api.js pour le cache de promesses partagé (prefetch + ouverture) :
// aucun cycle, api.js n'importe pas les modules produit.
import { fetchProductDetails } from '../../api/api.js';

export const productDetailsCache = new Map();

/** Compteur de génération d'ouverture de fiche. Incrémenté à chaque
 *  openProductModal et à chaque fermeture : tout enrichissement ou rendu de
 *  recommandations dont la génération ne correspond plus à l'ouverture
 *  courante est ignoré (pas de rendu fantôme après fermeture, pas de mélange
 *  entre deux taps rapides). */
export let modalGeneration = 0;
export function nextModalGeneration() {
    ++modalGeneration;
    // Miroir fenêtre lu par utils/images.js (garde anti-course upgrade image)
    // sans créer de cycle d'import modal-state <-> images.
    if (typeof window !== 'undefined') window.nrjModalGeneration = modalGeneration;
    return modalGeneration;
}
export function currentModalGeneration() {
    return modalGeneration;
}

// Historique fiche : une entrée pushState par session de fiche (sauf deep
// link au boot). Fermeture manuelle = history.back() gardé par
// ignoreNextPopstate pour consommer l'entrée sans re-fermer ; fermeture
// par retour navigateur = popstate, l'entrée est déjà consommée.
let _modalHistoryPushed = false;
let _ignoreNextPopstate = false;
export function setModalHistoryPushed(value) { _modalHistoryPushed = !!value; }
export function consumeModalHistoryPushed() {
    const val = _modalHistoryPushed;
    _modalHistoryPushed = false;
    return val;
}
export function armIgnoreNextPopstate() { _ignoreNextPopstate = true; }
export function consumeIgnoreNextPopstate() {
    const val = _ignoreNextPopstate;
    _ignoreNextPopstate = false;
    return val;
}

/**
 * Cache de promesses partagé des détails produit.
 * Le prefetch (click-delegation) et l'ouverture (modal-render) réutilisent
 * la même requête pour un même id → pas de double requête. La promesse est
 * retirée dès qu'elle est réglée, échec compris, de sorte qu'un retry reste
 * possible.
 */
export const productDetailsPromises = new Map();

/**
 * Résout les détails d'un produit en réutilisant une requête déjà en cours
 * (préfetch ou autre ouverture) pour le même id.
 * @returns {Promise<Object|null>} le produit hydraté, ou null en cas d'échec.
 */
export async function fetchProductDetailsShared(pid) {
    const cached = productDetailsCache.get(pid);
    if (cached) return cached;

    let promise = productDetailsPromises.get(pid);
    if (!promise) {
        promise = (async () => {
            try {
                const full = await fetchProductDetails(pid);
                if (full) productDetailsCache.set(pid, full);
                return full;
            } finally {
                productDetailsPromises.delete(pid);
            }
        })();
        productDetailsPromises.set(pid, promise);
    }
    return promise;
}

export const modalCtx = {
    p: null,
    tailles: [],
    couleurs: [],
    variants: [],
    sVariantId: null,
    sT: '',
    sC: '',
    moq: 1,
    uPrice: 0,
    colorQtys: {},
    currentQty: 1,
    // Phase 1 — état du bottom sheet d'options et de l'action sticky.
    sheetMode: 'add',
    editCartIndex: null,
    stickyAddedQty: 0,
    stickyAddedVariant: null,
    imageSlideOffset: 0,
    imgs: [],
    videoUrl: '',
    sc: null, // #modalCarouselScroll
    dc: null, // #modalCarouselDots
};

// Sourcing placé avant les recommandations (structure historique)
const _modal = document.getElementById('productModal');
const _rec = _modal ? _modal.querySelector('.recommendations') : null;
const _src = _modal ? _modal.querySelector('.sourcing-section') : null;
if (_modal && _rec && _src) _rec.parentNode.insertBefore(_src, _rec);

// Icônes SVG des boutons retour / partage
const _backBtn = document.getElementById('modalCloseBtn');
if (_backBtn) _backBtn.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>';
const _shareBtn = document.getElementById('modalShareBtn');
if (_shareBtn) _shareBtn.innerHTML = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>';
