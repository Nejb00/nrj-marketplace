// ═══ App — délégation de clics globale + nav + boutons statiques ═══
// Éclaté de main.js (refacto-archi) — logique strictement identique.
// Side-effects au chargement, ordre historique préservé (lignes 639→746
// de l'ancien main.js).
import { state, saveCart, getCategoryName, trackViewedItem } from '../../core/state.js';
import { applyFilter, clearSubcategorySelection } from '../catalogue/category-bubbles.js';
import { switchView } from '../catalogue/categories-page.js';
import { refreshCatalogue } from '../catalogue/catalogue-init.js';
import { addToCart, changeQty } from '../../services/cart-actions.js';
import { openCartPanel, closeCartPanel, removeCartItemAnimated } from '../../services/cart-panel.js';
import { toggleFavorite } from '../../services/favorites.js';
import { openOrderModal, sendWhatsAppOrder } from '../../services/checkout.js';
import { cancelDirectPurchase } from '../../services/direct-purchase.js';
import { startMobileMoneyPayment, initMobileMoneyPaymentUi } from '../../services/payment/mobile-money-checkout.js';
import { openProductModal, closeProductModal } from '../product/modal-render.js';
import { fetchProductDetailsShared } from '../product/modal-state.js';
import { consumeIgnoreNextPopstate } from '../product/modal-state.js';
import { getProductGalleryForSelection } from '../../services/product-variants-media.js';
import { preloadImage, modalVariantFor, connectionCap, getConnection } from '../../utils/images.js';
import { openEditModal } from '../product/product-edit-form.js';
import { updateProduct } from '../product/product-edit-save.js';
import { hideSearchDropdown } from '../../services/search-dropdown.js';
import { showAccountView, hideAccountView, handleAccountAction } from './account-view.js';
import { isFlexOpen } from './view-helpers.js';
import { switchToSearchView, switchFromSearchView } from '../search/search-view.js';

document.addEventListener('nrj:cart-open-product', (event) => {
  const pid = Number(event.detail?.productId);
  if (!Number.isInteger(pid) || pid <= 0) return;

  const selection = {
    variantId: event.detail?.variantId || null,
    couleur: event.detail?.couleur || '',
    taille: event.detail?.taille || ''
  };

  closeCartPanel({ restoreFocus: false });
  openProductModal(pid, selection);
});

document.addEventListener('nrj:close-product-modal', () => {
  if (state.modalOpen) closeProductModal();
});

function syncCatalogueContentMode(nav) {
  const isCatalogue = nav === 'home';
  document.body.classList.toggle('catalogue-content-only', isCatalogue);
}

// Au chargement, la vue par défaut est le catalogue :
// la zone principale démarre directement sur son contenu.
syncCatalogueContentMode('home');

document.addEventListener('click', e => {
  const fb = e.target.closest('.filter-btn'); if (fb) { applyFilter(fb.dataset.category); return; }
  const subBubble = e.target.closest('.subcat-bubble');
  if (subBubble) {
    const subId = subBubble.dataset.subcategoryId;
    if (subId) applyFilter(subId);
    return;
  }
  const addBtn = e.target.closest('[data-action="add-to-cart"]'); if (addBtn) { e.stopPropagation(); addToCart(parseInt(addBtn.dataset.id), '', '', addBtn); return; }
  const favBtn = e.target.closest('[data-action="toggle-favorite"]'); if (favBtn) { e.stopPropagation(); toggleFavorite(parseInt(favBtn.dataset.id)); return; }
  const editBtn = e.target.closest('[data-action="edit-product"]'); if (editBtn) { e.stopPropagation(); openEditModal(parseInt(editBtn.dataset.id)); return; }
  const removeBtn = e.target.closest('[data-action="cart-remove"]'); if (removeBtn) { e.stopPropagation(); removeCartItemAnimated(parseInt(removeBtn.dataset.index), removeBtn.closest('.cart-item')); return; }
  const incBtn = e.target.closest('[data-action="cart-increase"]'); if (incBtn) { changeQty(parseInt(incBtn.dataset.index), 1); return; }
  const decBtn = e.target.closest('[data-action="cart-decrease"]'); if (decBtn) { changeQty(parseInt(decBtn.dataset.index), -1); return; }
  const recCard = e.target.closest('.rec-card'); if (recCard) { recCard.classList.remove('product-card--pressed'); openProductModal(parseInt(recCard.dataset.productId), null, recCard); return; }
  const catCard = e.target.closest('.category-card'); if (catCard) {
    const catId = catCard.dataset.category;
    const label = getCategoryName(catId) || catId;
    trackViewedItem(label);
    applyFilter(catId);
    switchView('home');
    return;
  }
  const acctAction = e.target.closest('[data-account-action]');
  if (acctAction) { handleAccountAction(acctAction.dataset.accountAction); return; }
  const card = e.target.closest('.product-card');
  if (card && !e.target.closest('.product-card-add') && !e.target.closest('.fav-icon') && !e.target.closest('.product-edit-btn')) {
    card.classList.remove('product-card--pressed');
    openProductModal(parseInt(card.dataset.productId), null, card);
  }
});

/* Feedback immédiat + préfetch au tap sur une carte produit ou recommandation
   (couvre tactile et souris). Mêmes exclusions que le handler clic : pas de
   préfetch sur les boutons d'action de la carte. Aucun tracking au
   pointerdown : le suivi (trackPopularity/trackView…) a lieu à l'ouverture.
   Le cache de promesses est partagé avec openProductModal → pas de double
   requête quand le clic suit le tap.
   Préchargement carrousel : dès pointerdown, précharge les URLs modal des
   images galerie connues du catalogue (max 6, dédupliqué via Set module). */
document.addEventListener('pointerdown', (e) => {
    const card = e.target.closest('.product-card, .rec-card');
    if (!card) return;
    if (e.target.closest('[data-action="add-to-cart"], [data-action="toggle-favorite"], [data-action="edit-product"], .product-card-add, .fav-icon, .product-edit-btn')) return;
    const pid = Number(card.dataset.productId);
    if (!Number.isInteger(pid) || pid <= 0) return;
    card.classList.add('product-card--pressed');
    const release = () => card.classList.remove('product-card--pressed');
    card.addEventListener('pointerup', release, { once: true });
    card.addEventListener('pointercancel', release, { once: true });
    card.addEventListener('pointerleave', release, { once: true });

    // 1. Préfetch détail produit (existant)
    void fetchProductDetailsShared(pid);

    // 2. Préchargement carrousel : images galerie du produit catalogue
    const p = state.products.find((pr) => pr.id === pid);
    if (p) {
        // Récupérer la galerie pour la sélection par défaut (couleur/taille non spécifiées)
        const gallery = getProductGalleryForSelection(p);
        const urls = gallery.map((media) => media.url).filter(Boolean);
        // Borné à max 6 images, dédupliqué via preloadImage (Set module-level)
        const limitedUrls = urls.slice(0, 6);
        // Connexion lente (saveData / 2g / 3g) : différer les préchargements
        // non critiques — seule la première image (upgrade héro) part au
        // pointerdown, les suivantes seront chargées à l'ouverture par le srcset.
        const capped = connectionCap(getConnection()) !== null;
        limitedUrls.forEach((url, idx) => {
            if (capped && idx > 0) return;
            // Première image : priorité high (pour l'upgrade héro), autres : low
            const priority = idx === 0 ? 'high' : 'low';
            // Variante adaptative = celle que le carrousel choisira (même
            // calcul modalVariantFor côté fiche) → zéro double téléchargement.
            const variant = modalVariantFor(url);
            void preloadImage(url, variant.w, variant.h, 'contain', { priority });
        });
    }
});

document.getElementById('modalCloseBtn')?.addEventListener('click', () => { if (state.modalOpen) closeProductModal(); });

window.addEventListener('popstate', (e) => {
  // Fermeture manuelle : l'entrée fiche vient d'être consommée par
  // history.back(), ce popstate ne doit rien re-déclencher.
  if (consumeIgnoreNextPopstate()) return;
  if (e.state && e.state.search) switchToSearchView(state.searchViewState.query);
  else if (state.modalOpen) closeProductModal(true);
});

document.getElementById('modalSourcingBtn')?.addEventListener('click', () => window.open(`https://wa.me/242066271882?text=${encodeURIComponent('Bonjour NRJ Marketplace, je recherche un produit. Je peux vous envoyer une photo')}`));
document.getElementById('modalDescSourcingBtn')?.addEventListener('click', () => window.open(`https://wa.me/242066271882?text=${encodeURIComponent('Bonjour NRJ Marketplace, je recherche un produit spécifique...')}`));

document.getElementById('cartCloseBtn')?.addEventListener('click', () => closeCartPanel());
document.getElementById('cartOverlay')?.addEventListener('click', () => closeCartPanel());
document.getElementById('checkoutBtn')?.addEventListener('click', openOrderModal);
document.getElementById('sendWhatsAppBtn')?.addEventListener('click', sendWhatsAppOrder);
document.getElementById('startMobileMoneyBtn')?.addEventListener('click', startMobileMoneyPayment);
initMobileMoneyPaymentUi();
document.getElementById('cancelOrderBtn')?.addEventListener('click', async () => {
  const restored = cancelDirectPurchase();
  if (restored) {
    try {
      await saveCart();
      refreshCartDisplay();
    } catch (error) {
      console.warn('Restauration panier après Buy Now', error);
    }
  }
  document.getElementById('orderModalOverlay').classList.remove('open');
});

document.getElementById('saveEditBtn')?.addEventListener('click', updateProduct);
document.getElementById('cancelEditBtn')?.addEventListener('click', () => document.getElementById('editProductModalOverlay').classList.remove('open'));

document.getElementById('backToHomeBtn')?.addEventListener('click', () => switchView('home'));

document.querySelectorAll('.nav-item').forEach(btn => btn.addEventListener('click', function(e) {
  e.preventDefault();
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  this.classList.add('active');
  const nav = this.dataset.nav;
  syncCatalogueContentMode(nav);

  if (nav === 'home') {
    if (state.modalOpen) closeProductModal();
    if (isFlexOpen('searchView')) switchFromSearchView();
    if (isFlexOpen('accountView')) hideAccountView();
    switchView('home');
    state.currentFilter = 'all';
    state.currentQuickFilter = 'all';
    state.searchQuery = '';
    clearSubcategorySelection();
    const inp = document.getElementById('searchInput');
    if (inp) { 
      inp.value = ''; 
      inp.placeholder = (state.rotationList && state.rotationList[0]) ? state.rotationList[0] : 'Rechercher...'; 
    }
    document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
    document.querySelector('.filter-chip[data-filter="all"]')?.classList.add('active');
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    document.querySelector('.filter-btn[data-category="all"]')?.classList.add('active');
    refreshCatalogue();
    hideSearchDropdown();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (nav === 'categories') {
    if (isFlexOpen('searchView')) switchFromSearchView();
    if (isFlexOpen('accountView')) hideAccountView();
    switchView('categories');
    window.scrollTo(0, 0);
  }
  if (nav === 'cart') {
    openCartPanel(this);
  }
  if (nav === 'favorites') {
    if (isFlexOpen('searchView')) switchFromSearchView();
    if (isFlexOpen('accountView')) hideAccountView();
    switchView('home');
    state.currentFilter = 'favorites';
    clearSubcategorySelection();
    refreshCatalogue();
    window.scrollTo(0, 0);
  }
  if (nav === 'profile') {
    showAccountView();
  }
}));
