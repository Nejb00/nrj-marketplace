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
// Navigation catégories PC (flèches + drag souris) : initCategoryRowNav()
// appelée depuis initSmartHeader() — voir fonction ci-dessous.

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

  // Navigation catégories PC (flèches + drag souris) ≥1024px.
  initCategoryRowNav(fixed);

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

/**
 * Navigation catégories PC (≥1024px) — flèches + glisser souris.
 *
 * Enveloppe #filterBar dans un wrapper .category-row-wrap créé en JS,
 * contenant deux boutons flèches (.category-nav-prev / .category-nav-next)
 * qui vivent HORS de #filterBar → survivent à buildFilterBar().
 * Idempotent : si le wrapper existe déjà, ne pas ré-envelopper.
 *
 * Comportement (activé seulement si mq.matches ≥1024px) :
 * - updateArrows() : calcule maxScroll, bascule .can-scroll-left/right sur le wrapper
 *   et l'état caché des flèches (classe .is-hidden + aria-hidden + tabIndex).
 *   Appelée à l'init, sur scroll barre (passive, rAF), resize, mq change,
 *   et via MutationObserver sur #filterBar (childList) après buildFilterBar().
 * - Clic flèche : scrollBy ±60% de la largeur visible, smooth/auto selon reduced motion.
 * - Drag souris uniquement (pointerType === 'mouse', bouton principal) :
 *   pointerdown → mémorise startX/startScroll, setPointerCapture.
 *   pointermove : si |dx| > 4 → dragging=true, classe .is-dragging, scrollLeft = startScroll - dx.
 *   pointerup/pointercancel : retire .is-dragging ; si dragging, suppressClick=true.
 *   Listener click en capture sur #filterBar : si suppressClick, stopPropagation+preventDefault.
 * - Recentrage catégorie active : MutationObserver sur #filterBar (attributes class + childList).
 *   Quand .filter-btn.active change et mq.matches et pas en drag → centrer en douceur
 *   par calcul manuel (offsetLeft relatif au wrapper position:relative), clampé,
 *   scrollTo smooth/auto selon reduced motion. JAMAIS scrollIntoView.
 * - prefers-reduced-motion : behavior 'auto' au lieu de 'smooth'.
 * - Mobile <1024px : handlers installés mais gardés par mq (aucun effet),
 *   flèches display:none via CSS, wrapper display:contents.
 */
function initCategoryRowNav(fixed) {
  const mq = window.matchMedia('(min-width: 1024px)');

  const bar = fixed.querySelector('#filterBar');
  if (!bar) return;

  // Idempotence : si déjà enveloppé, récupérer les éléments existants.
  let wrap = bar.closest('.category-row-wrap');
  let prevBtn, nextBtn;

  if (!wrap) {
    // Création du wrapper + flèches.
    wrap = document.createElement('div');
    wrap.className = 'category-row-wrap';

    prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'category-nav-btn category-nav-prev is-hidden';
    prevBtn.setAttribute('aria-label', 'Catégories précédentes');
    prevBtn.setAttribute('aria-hidden', 'true');
    prevBtn.tabIndex = -1;
    prevBtn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

    nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'category-nav-btn category-nav-next is-hidden';
    nextBtn.setAttribute('aria-label', 'Catégories suivantes');
    nextBtn.setAttribute('aria-hidden', 'true');
    nextBtn.tabIndex = -1;
    nextBtn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

    // Insérer le wrapper avant la barre, puis y déplacer la barre.
    bar.parentNode.insertBefore(wrap, bar);
    wrap.appendChild(prevBtn);
    wrap.appendChild(bar);
    wrap.appendChild(nextBtn);
  } else {
    prevBtn = wrap.querySelector('.category-nav-prev');
    nextBtn = wrap.querySelector('.category-nav-next');
  }

  if (!prevBtn || !nextBtn) return; // Défense.

  // Détection reduced motion.
  const reducedMotionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
  let reducedMotion = reducedMotionMQ.matches;
  reducedMotionMQ.addEventListener('change', (e) => { reducedMotion = e.matches; });

  // État drag.
  let dragging = false;
  let pointerActive = false;
  let startX = 0;
  let startScroll = 0;
  let suppressClick = false;

  // Mise à jour flèches + masques de bord.
  function updateArrows() {
    if (!mq.matches) return;
    const maxScroll = bar.scrollWidth - bar.clientWidth;
    const canLeft = bar.scrollLeft > 4;
    const canRight = bar.scrollLeft < maxScroll - 4;

    wrap.classList.toggle('can-scroll-left', canLeft);
    wrap.classList.toggle('can-scroll-right', canRight);

    const updateBtn = (btn, show) => {
      if (show) {
        btn.classList.remove('is-hidden');
        btn.removeAttribute('aria-hidden');
        btn.tabIndex = 0;
      } else {
        btn.classList.add('is-hidden');
        btn.setAttribute('aria-hidden', 'true');
        btn.tabIndex = -1;
      }
    };
    updateBtn(prevBtn, canLeft);
    updateBtn(nextBtn, canRight);
  }

  // Scroll par clic flèche.
  function scrollByFraction(fraction) {
    if (!mq.matches) return;
    const amount = Math.round(bar.clientWidth * fraction);
    bar.scrollBy({
      left: amount,
      behavior: reducedMotion ? 'auto' : 'smooth'
    });
  }

  prevBtn.addEventListener('click', () => scrollByFraction(-0.6));
  nextBtn.addEventListener('click', () => scrollByFraction(0.6));

  // Drag souris (pointer events).
  function onPointerDown(e) {
    if (!mq.matches) return;
    if (e.pointerType !== 'mouse') return; // Touch/pencil : laissé au navigateur.
    if (e.button !== 0) return; // Clic principal seulement.
    if (e.target.closest('.category-nav-btn')) return; // Pas sur les flèches.

    dragging = false;
    pointerActive = true;
    startX = e.clientX;
    startScroll = bar.scrollLeft;
    // PAS de setPointerCapture ni de preventDefault ici : capturer dès le
    // pointerdown re-cible le click sur #filterBar (ancêtre commun), la
    // délégation document ne voit plus .filter-btn et le clic catégorie
    // normal meurt (bug mesuré au premier test). La capture ne vient
    // qu'une fois le seuil de drag franchi, quand le click sera supprimé.
  }

  function onPointerMove(e) {
    if (!mq.matches || !pointerActive) return;
    const dx = e.clientX - startX;
    if (!dragging && Math.abs(dx) > 4) {
      dragging = true;
      bar.classList.add('is-dragging'); // cursor:grabbing via CSS.
      try { bar.setPointerCapture(e.pointerId); } catch { /* capture optionnelle */ }
    }
    if (dragging) {
      bar.scrollLeft = startScroll - dx;
      e.preventDefault();
    }
  }

  function onPointerUp(e) {
    if (!pointerActive) return;
    pointerActive = false;
    if (bar.hasPointerCapture(e.pointerId)) bar.releasePointerCapture(e.pointerId);
    bar.classList.remove('is-dragging');
    if (dragging) {
      // suppressClick seulement sur pointerup : après un pointercancel aucun
      // click ne suit, le flag resterait armé et mangerait le prochain clic.
      if (e.type === 'pointerup') suppressClick = true;
      dragging = false;
    }
  }

  bar.addEventListener('pointerdown', onPointerDown);
  bar.addEventListener('pointermove', onPointerMove);
  bar.addEventListener('pointerup', onPointerUp);
  bar.addEventListener('pointercancel', onPointerUp);

  // Supprimer le clic catégorie après un drag (délégation document dans click-delegation.js).
  bar.addEventListener('click', (e) => {
    if (suppressClick) {
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true); // Phase capture pour intercepter avant la délégation document.

  // Scroll barre → maj flèches (passive + rAF pour performance).
  let scrollRaf = null;
  bar.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = null;
      updateArrows();
    });
  }, { passive: true });

  // Resize fenêtre → maj flèches.
  window.addEventListener('resize', updateArrows, { passive: true });

  // Changement media query → maj flèches (activation/désactivation).
  mq.addEventListener('change', (e) => {
    if (e.matches) {
      updateArrows();
    } else {
      // Sous 1024px : nettoyer les classes desktop.
      wrap.classList.remove('can-scroll-left', 'can-scroll-right');
      prevBtn.classList.add('is-hidden');
      nextBtn.classList.add('is-hidden');
      prevBtn.setAttribute('aria-hidden', 'true');
      nextBtn.setAttribute('aria-hidden', 'true');
      prevBtn.tabIndex = -1;
      nextBtn.tabIndex = -1;
      bar.classList.remove('is-dragging');
    }
  });

  // MutationObserver sur #filterBar : childList (buildFilterBar) + attributes class (active).
  let activeBtn = null;
  let recentering = false;

  const mo = new MutationObserver((mutations) => {
    if (!mq.matches) return;

    // childList → rebuild (buildFilterBar) : maj flèches.
    for (const mut of mutations) {
      if (mut.type === 'childList') {
        updateArrows();
        break;
      }
    }

    // attributes class sur .filter-btn → recentrage catégorie active.
    for (const mut of mutations) {
      if (mut.type === 'attributes' && mut.attributeName === 'class') {
        const target = mut.target;
        if (target.classList.contains('filter-btn')) {
          const isActive = target.classList.contains('active');
          if (isActive && target !== activeBtn) {
            activeBtn = target;
            if (!dragging && !recentering) {
              recenterActive(target);
            }
          } else if (!isActive && target === activeBtn) {
            activeBtn = null;
          }
        }
      }
    }
  });

  mo.observe(bar, { childList: true, attributes: true, attributeFilter: ['class'], subtree: true });

  // Recentrage manuel précis (pas scrollIntoView).
  function recenterActive(btn) {
    if (!mq.matches || dragging) return;
    recentering = true; // Garde anti-récursion.
    try {
      // offsetLeft est relatif à l'offsetParent (le wrapper .category-row-wrap en position:relative).
      // Mais la barre peut avoir du padding : on utilise getBoundingClientRect pour être exact.
      const wrapRect = wrap.getBoundingClientRect();
      const btnRect = btn.getBoundingClientRect();
      const barRect = bar.getBoundingClientRect();

      // Position du bouton dans le CONTENU scrollé : l'écart viewport
      // (btnRect.left - barRect.left) doit être augmenté du scrollLeft
      // actuel, sinon la cible est fausse dès que la barre a défilé
      // (bug du premier jet : recentrage qui repartait vers la gauche).
      const btnOffsetInBar = bar.scrollLeft + (btnRect.left - barRect.left);
      const target = btnOffsetInBar - (bar.clientWidth - btn.offsetWidth) / 2;
      const maxScroll = bar.scrollWidth - bar.clientWidth;
      const clamped = Math.max(0, Math.min(target, maxScroll));

      if (Math.abs(clamped - bar.scrollLeft) > 4) {
        bar.scrollTo({
          left: clamped,
          behavior: reducedMotion ? 'auto' : 'smooth'
        });
      }
    } finally {
      recentering = false;
    }
  }

  // Initialisation.
  updateArrows();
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
