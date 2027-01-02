// ═══ App — header Temu fixe en 2 couches ═══
// Couche 1 : recherche pleine largeur, toujours visible (plus de repli compact).
// Couche 2 : catégories parentes (#filterBar), collée sous la recherche.
// Desktop ≥1024px : au scroll bas franc, la rangée 1 se replie en « bulle »
// (translateY de toute sa hauteur ; le spacer ne bouge pas → zéro saut de
// layout) et les catégories restent collées en haut. Mobile <1024px :
// header fixe en 2 couches, strictement inchangé.
// PROMPT 3B : #subcategoryBubbles est un enfant ABSOLU de #headerFixed
// (top:100%, hors flux) → il ne change PAS la hauteur du header. Le spacer =
// hauteur du header + hauteur de la rangée bulles quand elle n'est pas hidden ;
// il NE change PAS quand la rangée se replie (repli = transform/opacity seuls).
// Les handlers des bulles retirées (logo ☰ 👤 🛒 / loupe compacte) sont conservés
// mais null-safe : ils ne plantent plus si les éléments n'existent plus.

import { switchToSearchView } from '../search/search-view.js';

export function initSmartHeader() {
  const fixed = document.getElementById('headerFixed');
  const spacer = document.getElementById('headerSpacer');
  if (!fixed || !spacer) return;

  const bubblesRow = () => document.getElementById('subcategoryBubbles');

  // Synchronise le spacer (et la variable CSS --header-height) sur la hauteur réelle.
  function syncHeaderHeight() {
    const h = fixed.offsetHeight;
    document.documentElement.style.setProperty('--header-height', h + 'px');
    // Spacer = header + rangée bulles (seulement si elle est affichée ;
    // l'état replié — .is-collapsed — ne change RIEN au spacer).
    let total = h;
    const row = bubblesRow();
    if (row && !row.hidden) {
      const gap = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bubbles-gap')) || 6;
      total += row.offsetHeight + gap;
    }
    spacer.style.height = total + 'px';
  }

  // Plus de --sp : le header ne se replie pas, il reste fixe en 2 couches.
  fixed.style.setProperty('--sp', 0);

  if ('ResizeObserver' in window) {
    new ResizeObserver(syncHeaderHeight).observe(fixed);
    // La hauteur des bulles peut varier (rendu async, wrappement) : on observe
    // aussi la rangée pour garder le spacer exact.
    const row = bubblesRow();
    if (row) new ResizeObserver(syncHeaderHeight).observe(row);
  }
  window.addEventListener('resize', syncHeaderHeight);
  // Rendu async des bulles (fetch sous-catégories) : re-sync à chaque mutation
  // (hidden toggled,innerHTML rempli).
  const row0 = bubblesRow();
  if (row0) {
    new MutationObserver(syncHeaderHeight).observe(row0, {
      attributes: true, attributeFilter: ['hidden'], childList: true,
    });
  }
  // Scroll : seule la rangée enfant (#subcategoryBubbles) se masque — voir
  // subcategory-collapse.js. Ici on garde uniquement le bouton « retour en haut ».
  window.addEventListener('scroll', () => {
    const btn = document.getElementById('scrollToTopBtn');
    if (btn) btn.classList.toggle('visible', window.scrollY > 300);
  }, { passive: true });

  // Header « bulle » desktop (≥1024px) : repli de la rangée 1 au scroll bas.
  initHeaderBubble(fixed);

  syncHeaderHeight();
}

/**
 * Header « bulle » desktop (≥1024px).
 * Au scroll bas franc, #headerFixed remonte en translateY de la hauteur
 * exacte de la rangée 1 (.search-bubble-full) : les catégories (#filterBar)
 * restent collées en haut, le contenu ne saute pas.
 *
 * Pourquoi translateY et non une hauteur animée : le spacer est tenu par un
 * ResizeObserver sur #headerFixed (syncHeaderHeight). Animer la hauteur du
 * header ferait mesurer le spacer à chaque frame et décalerait toute la page
 * (saut de layout). Le translate ne touche à aucune boîte, donc zéro saut de
 * layout. --nrj-header-row1-h donne la distance exacte du translate, mesurée
 * au resize et avant chaque masquage.
 *
 * Repli documenté 1024–1279px : #quickFilters est dans le flux sous les
 * catégories à ces largeurs (le bloc @media 1280px est inactif) ; elle reste
 * donc visible quand la rangée 1 est repliée. ≥1280px elle est absolue sur
 * la rangée 1 et part avec elle.
 */
function initHeaderBubble(fixed) {
  const mq = window.matchMedia('(min-width: 1024px)');
  const mq1280 = window.matchMedia('(min-width: 1280px)');

  // Écouteurs installés dans tous les cas (un redimensionnement mobile ->
  // desktop doit activer la bulle) ; onScroll ne cache jamais sous 1024px.

  let hidden = false;
  let lastY = window.scrollY;
  let downAcc = 0;
  let upAcc = 0;
  let raf = null;

  const row1 = fixed.querySelector('.search-bubble-full');
  const quickFilters = document.getElementById('quickFilters');

  // Hauteur mesurée de la rangée 1, exposée en CSS pour le translate exact.
  function measureRow1() {
    if (!row1) return;
    fixed.style.setProperty('--nrj-header-row1-h', row1.offsetHeight + 'px');
  }

  measureRow1();

  function show() {
    if (!hidden) return;
    hidden = false;
    fixed.classList.remove('header-bubble-hidden');
    if (row1) {
      row1.inert = false;
      row1.removeAttribute('aria-hidden');
    }
    if (quickFilters) {
      // Toujours nettoyer, même si on a redimensionné sous 1280px entre le
      // masquage et le réaffichage (sinon chips visibles mais inertes).
      quickFilters.inert = false;
      quickFilters.removeAttribute('aria-hidden');
    }
  }

  function hide() {
    if (hidden) return;
    hidden = true;
    fixed.classList.add('header-bubble-hidden');
    if (row1) {
      row1.inert = true;
      row1.setAttribute('aria-hidden', 'true');
    }
    if (quickFilters && mq1280.matches) {
      quickFilters.inert = true;
      quickFilters.setAttribute('aria-hidden', 'true');
    }
  }

  // Gardes : on ne masque jamais si un champ est actif ou qu'une surcouche
  // (dropdown recherche, bulles sous-catégories, modale/panneau) est ouverte.
  function guardsOk() {
    const active = document.activeElement;
    if (active && row1 && row1.contains(active)) return false;
    if (active && quickFilters && quickFilters.contains(active)) return false;

    const dropdown = document.getElementById('searchDropdown');
    if (dropdown) {
      const inlineDisplay = dropdown.style.display;
      const computed =
        inlineDisplay || window.getComputedStyle(dropdown).display;
      if (inlineDisplay === 'block' ||
          (dropdown.offsetParent !== null && computed !== 'none')) {
        return false;
      }
    }

    const bubbles = document.getElementById('subcategoryBubbles');
    if (bubbles && !bubbles.hidden &&
        !bubbles.classList.contains('is-collapsed')) {
      return false;
    }

    const modal = document.getElementById('productModal');
    if (modal && modal.classList.contains('open')) return false;

    const bodyClasses = document.body.classList;
    if (bodyClasses.contains('cart-panel-open') ||
        bodyClasses.contains('options-panel-open') ||
        bodyClasses.contains('categories-page-open')) {
      return false;
    }

    return true;
  }

  function onScroll() {
    const y = window.scrollY;

    if (!mq.matches) {
      // Sortie desktop : on réaffiche et on remet les compteurs à zéro.
      if (hidden) show();
      downAcc = 0;
      upAcc = 0;
      lastY = y;
      return;
    }

    if (y < 80) {
      show();
      downAcc = 0;
      upAcc = 0;
      lastY = y;
      return;
    }

    const delta = y - lastY;
    if (delta > 0) {
      downAcc += delta;
      upAcc = 0;
    } else if (delta < 0) {
      upAcc += -delta;
      downAcc = 0;
    }
    lastY = y;

    if (!hidden && y > 160 && downAcc >= 40 && guardsOk()) {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = null;
          // Re-vérifier les gardes dans la frame (un focus a pu arriver).
          if (!hidden && guardsOk()) {
            measureRow1(); // re-mesure avant chaque masquage
            hide();
          }
        });
      }
    } else if (hidden && upAcc >= 60) {
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = null;
          show();
        });
      }
    }
  }

  // Re-mesure de la rangée 1 à chaque redimensionnement (police, zoom).
  window.addEventListener('resize', measureRow1, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });

  // Focus clavier dans la rangée 1 ou les chips alors qu'elles sont cachées
  // → réaffiche immédiatement.
  fixed.addEventListener('focusin', (event) => {
    if (!hidden) return;
    const target = event.target;
    if ((row1 && row1.contains(target)) ||
        (quickFilters && quickFilters.contains(target))) {
      show();
    }
  });

  // Passage sous 1280px pendant le repli : les chips reviennent dans le
  // flux (visibles sous les catégories), elles ne doivent pas rester inertes.
  mq1280.addEventListener('change', (event) => {
    if (!event.matches && quickFilters) {
      quickFilters.inert = false;
      quickFilters.removeAttribute('aria-hidden');
    }
  });

  // Passage sous 1024px : on sort de l'état caché et on reset.
  mq.addEventListener('change', (event) => {
    if (!event.matches) {
      measureRow1();
      if (hidden) show();
      downAcc = 0;
      upAcc = 0;
      lastY = window.scrollY;
    }
  });
}

// Legacy : la loupe compacte n'existe plus dans le header Temu.
// Handler conservé mais null-safe (no-op si l'élément est absent).
export function initHeaderSearchCompact() {
  const searchCompact = document.getElementById('searchCompact');
  if (!searchCompact) return;
  searchCompact.addEventListener('click', () => {
    switchToSearchView('');
  });
}
