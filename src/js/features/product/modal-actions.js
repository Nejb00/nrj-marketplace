// ═══ Fiche produit — actions (panier, commande directe, chat, partage, favori) ═══
// Éclaté de product-modal.js (refacto-archi) — logique strictement identique.
import { state } from '../../core/state.js';
import { BASE_URL } from '../../core/config.js';
import { formatPrice } from '../../utils/format.js';
import { showToast } from '../../utils/dom-helpers.js';
import { trackPopularity } from '../../api/api.js';
import { toggleFavorite } from '../../services/favorites.js';
import { addToCart } from '../../services/cart-actions.js';
import { openChat } from '../chat/chat-ui.js';
import { modalCtx, nextModalGeneration, consumeModalHistoryPushed, armIgnoreNextPopstate } from './modal-state.js';
import { closeOptionsPanel, initOptionsPanel, openOptionsPanel } from './modal-options-sheet.js';
import { pauseModalVideos } from './modal-carousel.js';
import { runHeroClose, findOriginImg, setSkipHeroClose, consumeSkipHeroClose, HERO_NAME } from './modal-hero-transition.js';

/* Drag-to-dismiss : voir setupSheetDrag en bas de fichier. */

export function bindHeaderActions(p, uPrice, moq) {
    // Favori ❤️
    const modalFavBtn = document.getElementById('modalFavBtn');
    if (modalFavBtn) {
        const favSvg = modalFavBtn.querySelector('.fav-icon-svg');
        if (favSvg) favSvg.classList.toggle('faved', state.favorites.includes(p.id));
        modalFavBtn.onclick = () => toggleFavorite(p.id);
    }

    // Partage 🔗
    document.getElementById('modalShareBtn').onclick = () => {
        const url = BASE_URL + '?id=' + p.id;
        const currentPrice = Number(modalCtx.uPrice) || Number(uPrice) || 0;
        const currentMoq = Number(modalCtx.moq) || Number(moq) || 1;
        const txt = `${formatPrice(currentPrice)}\nMinimum d'achat : ${currentMoq} pièce(s)\nDécouvre "${p.name}" sur NRJ Marketplace ${url}`;
        if (typeof navigator.share === 'function') {
            navigator.share({ title: p.name, text: txt, url }).catch(() => {});
        } else {
            navigator.clipboard.writeText(txt).then(() => showToast('🔗 Copié !'));
        }
    };
}

export function bindStickyActions({ initPanel = true } = {}) {
    const p = modalCtx.p;

    // Le CTA panier ouvre le sélecteur V2 ; "Commander directement" ouvre
    // le même sélecteur en mode Buy Now. En ouverture optimiste, le rendu
    // du panneau est différé à l'enrichissement (initPanel=false) : seuls
    // les écouteurs statiques sont branchés, par l'appelant.
    if (initPanel) initOptionsPanel();
    const directBtn = document.getElementById('directOrderStickyBtn');
    if (directBtn) {
        directBtn.onclick = () => openOptionsPanel(directBtn, 'buy');
    }

    const chatBtn = document.getElementById('chatStickyBtn');
    if (chatBtn) {
        chatBtn.onclick = () => {
            if (!p) return;
            trackPopularity(p.id, 3);
            openChat({
                product: { id: p.id, name: p.name, price: modalCtx.uPrice, image: p.image },
                taille: modalCtx.sT,
                couleur: modalCtx.sC
            });
        };
    }
}
/**
 * Ferme la fiche produit.
 * @param {boolean} fromPopstate - Si true, la fermeture est déclenchée par popstate (retour navigateur).
 *   Dans ce cas, on consomme l'entrée historique sans re-pousser ni replaceState destructeur.
 */
export async function closeProductModal(fromPopstate = false) {
    if (!state.modalOpen) return;
    // Synchronisation historique, une seule fois par fermeture :
    // - retour navigateur (popstate) : l'entrée fiche est déjà dépilée,
    //   l'URL d'avant (accueil/recherche) est restaurée par le navigateur.
    // - fermeture manuelle avec entrée poussée : history.back() gardé
    //   consomme l'entrée, le popstate résultant est ignoré, et le retour
    //   suivant depuis l'accueil quitte normalement (pas de piège).
    // - deep link sans entrée poussée : simple nettoyage d'URL.
    let historySynced = false;
    const syncHistory = () => {
        if (historySynced) return;
        historySynced = true;
        const pushed = consumeModalHistoryPushed();
        if (fromPopstate) return;
        if (pushed) {
            armIgnoreNextPopstate();
            history.back();
        } else {
            history.replaceState({}, '', window.location.pathname);
        }
    };

    const doHero = !consumeSkipHeroClose();

    const modal = document.getElementById('productModal');
    const p = modalCtx.p;
    const pid = p && p.id ? Number(p.id) : null;

    const closePlain = () => {
        closeOptionsPanel();
        pauseModalVideos();
        modal.classList.remove('open');
        modal.setAttribute('aria-hidden', 'true');
        document.getElementById('stickyBottomBar').classList.remove('visible');
        state.modalOpen = false;
        syncHistory();
        nextModalGeneration();
    };

    let heroClosed = false;
    if (doHero && pid) {
        const sc = document.getElementById('modalCarouselScroll');
        const firstItem = sc ? sc.querySelector('.carousel-item') : null;
        const isVideoFirst = firstItem ? firstItem.classList.contains('carousel-item--video') : false;
        // Source du retour = première image de la fiche ; cible = image de
        // la carte d'origine (mémorisée, sinon retrouvée dans le DOM).
        const sourceImg = firstItem ? firstItem.querySelector('img') : null;
        const targetImg = findOriginImg(pid);

        if (sourceImg && !isVideoFirst && targetImg) {
            heroClosed = runHeroClose({
                findSourceImg: () => sourceImg,
                originImg: targetImg,
                applyUpdate: () => {
                    closeOptionsPanel();
                    pauseModalVideos();
                    modal.classList.remove('open');
                    modal.setAttribute('aria-hidden', 'true');
                    document.getElementById('stickyBottomBar').classList.remove('visible');
                    state.modalOpen = false;
                    syncHistory();
                    nextModalGeneration();
                    // Le nom 'nrj-hero' quitte l'image fiche et rejoint
                    // l'image de la carte d'origine dans ce même callback.
                    sourceImg.style.viewTransitionName = '';
                    if (targetImg && targetImg.isConnected) targetImg.style.viewTransitionName = HERO_NAME;
                    // Transition héros en cours : la feuille est déjà à sa
                    // position finale, elle ne joue pas sa translation.
                    modal.classList.add('hero-transition');
                },
            });
        }
    }

    if (!heroClosed) {
        // Repli : comportement actuel (fondu / feuille), raccourci à
        // 280 ms en base CSS. Le drag-to-close garde son glissement.
        closePlain();
    }
}

/* ═══ Drag-to-dismiss façon galerie iOS ═══════════════════════════════
   Attraper la poignée ou l'image (feuille en haut de son scroll), pousser
   vers le bas : la fiche suit le doigt, le fond s'éclaircit, léger scale.
   Au-delà du seuil ou en flick : fermeture (héros inverse si origine
   connue). En dessous : retour élastique en place. Le swipe horizontal
   du carrousel et le scroll du contenu restent natifs : décision de
   direction après ~10 px, touch-action: pan-x sur le carrousel. */
(function setupSheetDrag() {
    const modal = document.getElementById('productModal');
    const sheet = modal ? modal.querySelector('.modal-sheet') : null;
    const handle = document.getElementById('sheetHandle');
    const carousel = document.getElementById('modalCarouselScroll');
    if (!modal || !sheet || !handle) return;

    const CLOSE_DISTANCE = 120;      // px de glissement pour fermer
    const FLICK_VELOCITY = 0.55;     // px/ms, avec au moins 40 px parcourus
    const DIRECTION_LOCK = 10;       // px avant de trancher la direction
    const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let pointerId = null;
    let startX = 0, startY = 0, startTime = 0;
    let dy = 0;
    let mode = 'idle'; // idle | pending | dragging | rejected
    let fromHandle = false;

    function applyDrag(y) {
        const progress = Math.min(1, y / 320);
        const scale = reducedMotion() ? 1 : 1 - progress * 0.04;
        sheet.style.transform = `translateY(${y}px) scale(${scale})`;
        modal.style.backgroundColor = `rgba(8, 8, 14, ${(0.55 * (1 - progress)).toFixed(3)})`;
    }

    function clearDragStyles() {
        sheet.style.transform = '';
        sheet.style.transition = '';
        modal.style.backgroundColor = '';
    }

    function reset() {
        pointerId = null;
        dy = 0;
        mode = 'idle';
        fromHandle = false;
    }

    function onPointerDown(e) {
        if (!state.modalOpen || pointerId !== null) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const inHandle = handle.contains(e.target);
        const inCarousel = carousel && carousel.contains(e.target);
        if (!inHandle && !inCarousel) return;
        // Depuis l'image : seulement si la feuille est en haut de son
        // scroll, sinon le geste appartient au défilement du contenu.
        if (!inHandle && sheet.scrollTop > 0) return;
        pointerId = e.pointerId;
        fromHandle = inHandle;
        startX = e.clientX;
        startY = e.clientY;
        startTime = performance.now();
        dy = 0;
        mode = 'pending';
    }

    function onPointerMove(e) {
        if (e.pointerId !== pointerId || mode === 'idle' || mode === 'rejected') return;
        const dx = e.clientX - startX;
        const deltaY = e.clientY - startY;
        if (mode === 'pending') {
            if (Math.abs(dx) < DIRECTION_LOCK && Math.abs(deltaY) < DIRECTION_LOCK) return;
            if (Math.abs(dx) > Math.abs(deltaY)) { mode = 'rejected'; return; } // carrousel
            if (deltaY <= 0 && !fromHandle) { mode = 'rejected'; return; }      // scroll contenu
            mode = 'dragging';
            sheet.style.transition = 'none';
            try { sheet.setPointerCapture(pointerId); } catch { /* capture optionnelle */ }
        }
        dy = Math.max(0, deltaY);
        if (e.cancelable) e.preventDefault();
        applyDrag(dy);
    }

    function finishDrag(e, cancelled) {
        if (e.pointerId !== pointerId) return;
        const wasDragging = mode === 'dragging';
        const velocity = dy / Math.max(1, performance.now() - startTime);
        const shouldClose = wasDragging && !cancelled &&
            (dy > CLOSE_DISTANCE || (dy > 40 && velocity > FLICK_VELOCITY));
        reset();
        if (!wasDragging) return;
        if (shouldClose) {
            clearDragStyles();
            closeProductModal();
        } else if (reducedMotion()) {
            clearDragStyles();
        } else {
            sheet.style.transition = 'transform 0.32s cubic-bezier(0.22, 1.18, 0.36, 1)';
            sheet.style.transform = 'translateY(0) scale(1)';
            modal.style.transition = 'background-color 0.32s ease';
            modal.style.backgroundColor = '';
            setTimeout(() => { clearDragStyles(); modal.style.transition = ''; }, 340);
        }
    }

    sheet.addEventListener('pointerdown', onPointerDown);
    sheet.addEventListener('pointermove', onPointerMove, { passive: false });
    sheet.addEventListener('pointerup', (e) => finishDrag(e, false));
    sheet.addEventListener('pointercancel', (e) => finishDrag(e, true));

    // Sécurité : fermeture par une autre voie pendant un drag.
    const mo = new MutationObserver(() => {
        if (!modal.classList.contains('open')) { clearDragStyles(); reset(); }
    });
    mo.observe(modal, { attributes: true, attributeFilter: ['class'] });
})();
