// ═══ Fiche produit — orchestrateur d'ouverture ═══
// Éclaté de product-modal.js (refacto-archi). openProductModal remplit
// modalCtx puis délègue aux modules carousel/options/actions/recommendations.
// Les importateurs historiques importent openProductModal/closeProductModal ici.
import { state, trackViewedItem, trackViewedProduct } from '../../core/state.js';
import { formatPrice } from '../../utils/format.js';
import { escapeHtml } from '../../utils/escape-html.js';
import { generateBadgesHTML } from '../../utils/badges.js';
import { trackPopularity, trackView } from '../../api/api.js';
import { signalView } from '../../services/reco.js';
import {
    productDetailsCache,
    modalCtx,
    nextModalGeneration,
    currentModalGeneration,
    fetchProductDetailsShared,
    setModalHistoryPushed,
} from './modal-state.js';
import { buildCarousel } from './modal-carousel.js';
import { updateTotal } from './modal-total.js';
import { runHeroOpen, rememberOrigin, HERO_NAME } from './modal-hero-transition.js';
import { initOptionsPanel, ensureOptionsPanelListeners, setStickyAddedState } from './modal-options-sheet.js';
import { bindHeaderActions, bindStickyActions } from './modal-actions.js';
import { renderRecommendations } from './modal-recommendations.js';
import {
    getProductGalleryForSelection,
    getVariantCommercials,
    getVariantOptionValues,
    getActiveProductVariants,
    resolveProductVariant,
} from '../../services/product-variants-media.js';

export { closeProductModal } from './modal-actions.js';

/**
 * Rendu de la fiche : facteur commun de l'ouverture optimiste et de
 * l'enrichissement réseau — même code, pas de duplication divergente.
 *
 * @param {Object} p produit à afficher (catalogue ou détail enrichi)
 * @param {Object} opts
 * @param {boolean} opts.showSkeleton affiche un skeleton dans la zone
 *   description au lieu du texte (chargement détail en cours)
 * @param {boolean} opts.preserveSelection garde la sélection utilisateur en
 *   cours (couleur/taille/quantités) si elle reste valide, au lieu de
 *   réinitialiser brutalement
 */
function renderProduct(p, { initialSelection = null, showSkeleton = false, preserveSelection = false, deferOptionsPanel = false, initialCardImgUrl = null } = {}) {
    // ── Sélection ──
    // À l'ouverture : sélection issue de l'appelant (panier, fiche liée…).
    // En enrichissement à chaud : on préserve sT/sC de l'utilisateur s'ils
    // existent encore dans les données enrichies ; sinon on réinitialise
    // proprement à vide (le panneau d'options ré-choisit alors une variante
    // populaire par son comportement habituel). Aucun écrasement brutal.
    // Valeurs d'options du produit affiché : la validité d'une sélection
    // préservée se juge contre CES données (enrichies), pas contre l'ancien
    // contexte optimiste.
    const optionValues = getVariantOptionValues(p);
    const activeVariants = getActiveProductVariants(p);
    let initialColor, initialSize, requestedVariant = null;
    if (preserveSelection) {
        initialColor = modalCtx.sC;
        initialSize = modalCtx.sT;
        if (initialColor && !optionValues.colors.includes(initialColor)) initialColor = '';
        if (initialSize && !optionValues.sizes.includes(initialSize)) initialSize = '';
    } else {
        requestedVariant = initialSelection?.variantId
            ? activeVariants.find((variant) => String(variant.id) === String(initialSelection.variantId))
            : null;
        initialColor = String(
            initialSelection?.couleur || initialSelection?.color || requestedVariant?.color || ''
        ).trim();
        initialSize = String(
            initialSelection?.taille || initialSelection?.size || requestedVariant?.size || ''
        ).trim();
    }

    // ── Contexte partagé (anciennes closures) ──
    modalCtx.p = p;
    modalCtx.variants = activeVariants;
    modalCtx.tailles = optionValues.sizes;
    modalCtx.couleurs = optionValues.colors;

    modalCtx.sT = initialSize;
    modalCtx.sC = initialColor;
    // La variante explicitement demandée par l'appelant prime sur la
    // résolution couleur/taille (comportement historique).
    const initialVariant = requestedVariant || resolveProductVariant(p, initialColor, initialSize);
    modalCtx.sVariantId = initialVariant?.id || null;
    const commercial = getVariantCommercials(p, initialColor, initialSize);
    modalCtx.moq = commercial.moq;
    modalCtx.uPrice = commercial.price;

    // Quantités/MOQ/total cohérents dès l'ouverture optimiste avec les
    // données connues. En enrichissement, on préserve colorQtys/currentQty
    // de l'interaction utilisateur (nettoyés des couleurs disparues, sans
    // saut de quantité : le MOQ est appliqué par le panneau d'options à
    // l'ajout, comme avant) ; sinon on repart à zéro.
    if (preserveSelection) {
        const keptQtys = {};
        for (const [color, qty] of Object.entries(modalCtx.colorQtys)) {
            if (modalCtx.couleurs.includes(color)) keptQtys[color] = Math.max(Number(qty) || 0, 0);
        }
        modalCtx.colorQtys = keptQtys;
        modalCtx.currentQty = Math.max(Number(modalCtx.currentQty) || 1, 1);
    } else {
        modalCtx.colorQtys = {};
        modalCtx.currentQty = 1;
        modalCtx.stickyAddedQty = 0;
        modalCtx.stickyAddedVariant = null;
    }
    modalCtx.imageSlideOffset = 0;
    modalCtx.videoUrl = (p.video_url || '').trim();
    modalCtx.imgs = getProductGalleryForSelection(p, modalCtx.sC, modalCtx.sT).map((media) => media.url);
    modalCtx.sc = document.getElementById('modalCarouselScroll');
    modalCtx.dc = document.getElementById('modalCarouselDots');

    // ── En-tête (titre, prix, MOQ, total, badges, actions header) ──
    document.getElementById('modalProductName').textContent = p.name || '';
    document.getElementById('modalPrice').textContent = formatPrice(modalCtx.uPrice);
    document.getElementById('modalMoq').textContent = `Minimum d'achat : ${modalCtx.moq} pièce(s)`;
    document.getElementById('modalTotal').textContent = `Total minimum : ${formatPrice(modalCtx.uPrice * modalCtx.moq)}`;
    document.getElementById('modalProductIdBadge').textContent = `[ID: ${p.id}]`;
    document.getElementById('modalBadges').innerHTML = generateBadgesHTML(p, true);
    bindHeaderActions(p, modalCtx.uPrice, modalCtx.moq);

    // ── Description : texte réel si disponible, sinon skeleton pendant le chargement ──
    const descEl = document.getElementById('modalDesc');
    if (showSkeleton) {
        descEl.innerHTML =
            '<div class="modal-desc-skeleton" aria-busy="true" role="status">' +
            '<span class="modal-desc-skeleton-line modal-desc-skeleton-line--long" aria-hidden="true"></span>' +
            '<span class="modal-desc-skeleton-line modal-desc-skeleton-line--short" aria-hidden="true"></span>' +
            '</div>';
    } else if (p.description && String(p.description).trim()) {
        descEl.innerHTML = `<p class="modal-desc-text">${escapeHtml(p.description)}</p>`;
    } else {
        descEl.innerHTML = '';
    }

    // En enrichissement, ne pas faire sauter le carrousel si l'utilisateur
    // a déjà fait défiler les images pendant le chargement.
    const prevScrollLeft = preserveSelection && modalCtx.sc ? modalCtx.sc.scrollLeft : 0;
    buildCarousel({ initialCardImgUrl, preserveScroll: preserveSelection });
    if (prevScrollLeft > 0 && modalCtx.sc) modalCtx.sc.scrollLeft = prevScrollLeft;
    updateTotal();
    if (deferOptionsPanel) {
        // Ouverture optimiste : écouteurs branchés (le CTA panier répond dès
        // le premier tap, openOptionsPanel rend le panneau à la demande),
        // rendu du panneau différé à l'enrichissement pour ouvrir vite
        // même sur téléphone lent. État sticky remis à zéro comme avant.
        ensureOptionsPanelListeners();
        setStickyAddedState(0);
        bindStickyActions({ initPanel: false });
    } else {
        initOptionsPanel();
        // initOptionsPanel réinitialise l'état sticky « ajouté » : en
        // enrichissement, restaurer celui de l'interaction déjà faite.
        if (preserveSelection && Number(modalCtx.stickyAddedQty) > 0) {
            setStickyAddedState(modalCtx.stickyAddedQty);
        }
        bindStickyActions();
    }
}

function openModalUI(p, isDeepLink = false) {
    document.getElementById('productModal').classList.add('open');
    document.getElementById('productModal').setAttribute('aria-hidden', 'false');
    document.getElementById('stickyBottomBar').classList.add('visible');
    
    const modalAlreadyOpen = state.modalOpen;
    const isSameProduct = state.currentProductId === p.id;
    
    // Historique : pushState unique par session, replaceState si déjà ouvert sur ce produit
    // Deep link (boot depuis ?id=) : on n'ajoute pas d'entrée historique, le retour
    // navigateur standard fonctionnera (pas de piège)
    if (!modalAlreadyOpen) {
        // Première ouverture : push une entrée d'historique (sauf deep link)
        if (!isDeepLink) {
            history.pushState({ modalOpen: true, productId: p.id }, '', `?id=${p.id}`);
            setModalHistoryPushed(true);
        } else {
            // Deep link : pas d'entrée ajoutée, le retour sort normalement ;
            // la fermeture manuelle nettoiera l'URL en replaceState.
            setModalHistoryPushed(false);
        }
        state.modalOpen = true;
        state.currentProductId = p.id;
    } else if (!isSameProduct) {
        // Ouverture d'un autre produit pendant que la fiche est déjà ouverte
        // replaceState pour ne pas empiler d'entrées fantômes
        history.replaceState({ modalOpen: true, productId: p.id }, '', `?id=${p.id}`);
        state.currentProductId = p.id;
    }
    // Si même produit, on garde l'entrée existante (pas de push/replace)
}

/**
 * Détails indisponibles (fetchProductDetails a renvoyé null) : la fiche
 * reste ouverte et utilisable avec les données catalogue. Message discret
 * dans la zone description + bouton « Réessayer » (même garde anti-course).
 * Pas de fiche cassée, pas de fermeture forcée.
 */
function showDescriptionError(pid, generation) {
    const descEl = document.getElementById('modalDesc');
    descEl.innerHTML =
        '<div class="modal-desc-error" role="alert">' +
        '<span>Description indisponible pour le moment.</span>' +
        '<button type="button" class="modal-desc-retry">Réessayer</button>' +
        '</div>';
    const retryBtn = descEl.querySelector('.modal-desc-retry');
    if (!retryBtn) return;
    retryBtn.addEventListener('click', async () => {
        if (generation !== currentModalGeneration()) return;
        retryBtn.disabled = true;
        retryBtn.textContent = 'Chargement…';
        const fullProduct = await fetchProductDetailsShared(pid);
        if (generation !== currentModalGeneration()) return;
        if (fullProduct) {
            renderProduct(fullProduct, { preserveSelection: true });
        } else {
            showDescriptionError(pid, generation);
        }
    }, { once: true });
}

export async function openProductModal(pid, initialSelection = null, originEl = null, isDeepLink = false) {
    let p = state.products.find((pr) => pr.id === pid);
    if (!p) return;

    // Nouvelle génération d'ouverture : tout rendu réseau lancé plus tôt
    // (autre produit, fermeture, recommandation en cours) est abandonné.
    const generation = nextModalGeneration();

    state.currentProductId = pid;

    // Mémoriser l'origine héros si une carte a été tapée (product-card /
    // rec-card). click-delegation passe l'élément carte ; sans origine →
    // repli feuille (ouverture depuis panier, historique, etc.).
    if (originEl) rememberOrigin(pid, originEl);

    // Données complètes déjà en cache → ouverture directe sans skeleton.
    const fullProductCached = productDetailsCache.get(pid);
    const displayProduct = fullProductCached || p;
    const showSkeleton = !fullProductCached;

    // Première slide vidéo ? → repli (pas de héros sur une vidéo, fondu/feuille).
    const isVideoFirst = !!(p.video_url && String(p.video_url).trim());

    const originImg = originEl
        ? originEl.tagName === 'IMG'
            ? originEl
            : originEl.querySelector('img')
        : null;

    // URL de l'image carte (thumb 300x400 cover) pour peinture instantanée première slide
    // Seulement si la première image galerie == image principale du produit
    // currentSrc d'abord : avec srcset sur les cartes, l'URL réellement
    // téléchargée (variante choisie par le navigateur) peut différer de
    // l'attribut src. Peindre depuis currentSrc = cache hit garanti.
    const cardImgUrl = originImg ? (originImg.currentSrc || originImg.src) : null;

    const useHero = !!originEl && !!originImg && !isVideoFirst;
    const modal = document.getElementById('productModal');
    const findTargetImg = () => {
        const sc = document.getElementById('modalCarouselScroll');
        const first = sc ? sc.querySelector('.carousel-item') : null;
        if (!first || first.classList.contains('carousel-item--video')) return null;
        return first.querySelector('img') || null;
    };

    // Rendu complet de la fiche : exécuté dans le callback de la View
    // Transition si héros, sinon directement (repli).
    const applyUpdate = () => {
        renderProduct(displayProduct, { initialSelection, showSkeleton, deferOptionsPanel: !fullProductCached, initialCardImgUrl: cardImgUrl });
        openModalUI(p, isDeepLink);
        // Le nom 'nrj-hero' quitte l'image source et rejoint l'image cible
        // (première image du carrousel fiche) dans ce même callback :
        // jamais deux éléments nommés dans le nouvel état.
        if (originImg) originImg.style.viewTransitionName = '';
        const targetImg = findTargetImg();
        if (targetImg) targetImg.style.viewTransitionName = HERO_NAME;
        // Transition héros en cours : la feuille est déjà à sa position
        // finale, elle ne joue pas sa translation 0.28s.
        modal.classList.add('hero-transition');
    };

    let heroLaunched = false;
    if (useHero) {
        try {
            heroLaunched = runHeroOpen({ originImg, applyUpdate, findTargetImg });
        } catch {
            heroLaunched = false;
        }
    }

    if (!heroLaunched) {
        // Repli (pas de startViewTransition, prefers-reduced-motion, source
        // absente / non chargée / hors viewport, slide vidéo, transition déjà
        // en cours) : comportement actuel, feuille et modale raccourcies
        // à 280 ms en base CSS.
        renderProduct(displayProduct, { initialSelection, showSkeleton, deferOptionsPanel: !fullProductCached, initialCardImgUrl: cardImgUrl });
        openModalUI(p, isDeepLink);
    }

    // 2. Tracking et recommandations hors chemin critique, après la
    // première frame : l'ouverture et le premier paint passent avant.
    // Tracking inchangé (mêmes appels), recommandations ignorées si la
    // fiche a fermé ou changé entre-temps (garde anti-course).
    const defer = typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame
        : (cb) => setTimeout(cb, 0);
    defer(() => {
        trackPopularity(pid, 1);
        trackViewedItem(p.name);
        trackViewedProduct(pid);
        signalView(p);
        trackView(pid);
        renderRecommendations(displayProduct, () => currentModalGeneration() === generation);
    });

    // 3. Enrichissement détail (n'attend pas l'ouverture, déjà effective).
    if (!fullProductCached) {
        const fullProduct = await fetchProductDetailsShared(pid);

        // Garde anti-course : fermeture ou nouvel tap entre-temps → on ignore.
        if (generation !== currentModalGeneration()) return;

        if (fullProduct) {
            // Enrichissement : pas d'initialCardImgUrl (le carrousel réutilise les nœuds si galerie inchangée)
            renderProduct(fullProduct, { preserveSelection: true });
        } else {
            // Détail indisponible : rendre le panneau d'options avec les
            // données catalogue, la fiche reste pleinement utilisable.
            initOptionsPanel();
            if (Number(modalCtx.stickyAddedQty) > 0) setStickyAddedState(modalCtx.stickyAddedQty);
            showDescriptionError(pid, generation);
        }
    }
}
