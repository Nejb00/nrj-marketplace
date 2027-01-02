// ═══ Fiche produit — transition héros (View Transitions API) ═══
// Animation façon app Photos iPhone : au tap sur une carte produit, l'image
// de la carte grandit depuis sa position exacte vers la grande image de la
// fiche ; à la fermeture, elle retourne dans sa carte. Durée 280 ms, courbe
// douce.
//
// Ce module est autonome : il n'importe ni modal-render ni modal-actions
// (pas de cycle). Le nom 'nrj-hero' est posé UNIQUEMENT sur l'image source
// avant la transition, déplacé sur l'image cible dans le callback de mise
// à jour, et nettoyé après transition.finished — jamais deux éléments nommés
// simultanément, jamais de nom dans la grille au repos.

export const HERO_NAME = 'nrj-hero';
const modal = document.getElementById('productModal');

/* Garde anti-double-transition : une seule héros à la fois. */
let heroRunning = false;

/* Drag-to-close de la poignée : glissement actuel, jamais de héros. */
let skipHeroClose = false;
export function setSkipHeroClose(value) {
    skipHeroClose = !!value;
}

/** Lit et réarme le drapeau drag-to-close (consommé par closeProductModal). */
export function consumeSkipHeroClose() {
    const value = skipHeroClose;
    skipHeroClose = false;
    return value;
}

/* Cartes d'origine mémorisées par pid (ouverture), pour le retour à la
   fermeture même si la carte a été re-rendue entre-temps. */
const origins = new Map();

/**
 * Sans document.startViewTransition ou sous prefers-reduced-motion: reduce,
 * pas de héros du tout.
 */
export function canHeroTransition() {
    return typeof document.startViewTransition === 'function'
        && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Mémorise l'élément carte tapée pour un produit (ouverture).
 * @param {number|string} pid id du produit
 * @param {Element} el élément carte (.product-card ou .rec-card)
 */
export function rememberOrigin(pid, el) {
    origins.set(Number(pid), el);
}

/**
 * Retrouve l'image de la carte d'origine d'un produit : celle mémorisée si
 * elle est encore dans le DOM, sinon la première carte correspondante
 * (.product-card catalogue ou .rec-card recommandations) présente dans le
 * DOM. Retourne null si absente / déconnectée.
 * @param {number|string} pid id du produit
 * @returns {HTMLImageElement|null}
 */
export function findOriginImg(pid) {
    const id = Number(pid);
    let el = origins.get(id);
    if (el && !document.body.contains(el)) el = undefined;
    if (!el) {
        el = document.querySelector(
            `.product-card[data-product-id="${id}"], .rec-card[data-product-id="${id}"]`
        );
        if (el && !el.isConnected) el = undefined;
    }
    if (!el) return null;
    return el.querySelector('img') || null;
}

/**
 * Une image est éligible héros : présente, connectée, chargée (naturelle)
 * et intersectant le viewport.
 * @param {Element|null} el
 * @returns {boolean}
 */
function isHeroImage(el) {
    if (!(el instanceof HTMLImageElement) || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    return el.complete
        && el.naturalWidth > 0
        && r.bottom > 0 && r.right > 0 && r.top < window.innerHeight && r.left < window.innerWidth;
}

function clearNames(...els) {
    els.forEach((el) => { if (el) el.style.viewTransitionName = ''; });
}

/**
 * Ouverture héros : pose le nom sur l'image source avant la transition,
 * exécute applyUpdate (rendu fiche + retrait du nom de la source + pose du
 * nom sur l'image cible par l'appelant), puis nettoie les noms après
 * transition.finished (succès, erreur ou abandon).
 * @param {{originImg: HTMLImageElement, applyUpdate: () => void, findTargetImg: () => HTMLImageElement|null}} opts
 * @returns {boolean} true si la transition héros a été lancée
 */
export function runHeroOpen({ originImg, applyUpdate, findTargetImg }) {
    if (heroRunning || !canHeroTransition() || !isHeroImage(originImg)) return false;

    originImg.style.viewTransitionName = HERO_NAME;
    heroRunning = true;
    let settled = false;

    const finish = () => {
        if (settled) return;
        settled = true;
        heroRunning = false;
        clearNames(originImg, findTargetImg ? findTargetImg() : null);
        if (modal) modal.classList.remove('hero-transition');
    };

    try {
        const vt = document.startViewTransition(applyUpdate);
        vt.finished.then(finish, finish);
    } catch (err) {
        heroRunning = false;
        clearNames(originImg);
        throw err;
    }
    return true;
}

/**
 * Fermeture héros : pose le nom sur l'image de la fiche (source) avant la
 * transition, exécute applyUpdate (fermeture de la modale + retrait du nom
 * de la source + pose du nom sur l'image de la carte d'origine par
 * l'appelant), puis nettoie après finished.
 * @param {{findSourceImg: () => HTMLImageElement|null, originImg: HTMLImageElement|null, applyUpdate: () => void}} opts
 *   - findSourceImg renvoie l'image actuelle de la fiche (source du retour)
 *   - originImg est l'image de la carte d'origine (cible du retour)
 * @returns {boolean} true si la transition héros a été lancée
 */
export function runHeroClose({ findSourceImg, originImg, applyUpdate }) {
    if (heroRunning || !canHeroTransition()) return false;
    const sourceImg = findSourceImg();
    if (!isHeroImage(sourceImg)) return false;
    if (!isHeroImage(originImg)) return false;

    sourceImg.style.viewTransitionName = HERO_NAME;
    heroRunning = true;
    let settled = false;

    const finish = () => {
        if (settled) return;
        settled = true;
        heroRunning = false;
        clearNames(sourceImg, originImg);
        if (modal) modal.classList.remove('hero-transition');
    };

    try {
        const vt = document.startViewTransition(applyUpdate);
        vt.finished.then(finish, finish);
    } catch (err) {
        heroRunning = false;
        clearNames(sourceImg, originImg);
        throw err;
    }
    return true;
}
