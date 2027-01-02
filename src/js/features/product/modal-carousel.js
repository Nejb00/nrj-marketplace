// ═══ Fiche produit — carrousel (images + vidéo + points) ═══
// Éclaté de product-modal.js (refacto-archi) — logique strictement identique.
import { escapeHtml } from '../../utils/escape-html.js';
import { modalImg, preloadImage, upgradeImage, getModalGeneration, thumb, modalVariantFor } from '../../utils/images.js';
import { modalCtx } from './modal-state.js';

export function updateCarouselDots(sc, dc, index) {
    dc.querySelectorAll('.carousel-dot').forEach((d, i) => d.classList.toggle('active', i === index));
}

export function pauseModalVideos() {
    document.querySelectorAll('#modalCarouselScroll video').forEach(v => {
        try { v.pause(); } catch {}
    });
}

export function buildModalVideoSlide(videoUrl, posterUrl, alt) {
    const src = escapeHtml(videoUrl.trim());
    const poster = posterUrl ? escapeHtml(posterUrl.trim()) : '';
    const posterAttr = poster ? ` poster="${poster}"` : '';
    const label = escapeHtml(alt || 'Vidéo produit');
    return `<div class="carousel-item carousel-item--video">` +
        `<video class="modal-product-video" controls playsinline preload="metadata"${posterAttr} src="${src}" title="${label}" aria-label="${label}"></video>` +
        `</div>`;
}

export function goToImageForColor(colorIdx) {
    const { sc, dc, imageSlideOffset, imgs } = modalCtx;
    const slideIdx = imageSlideOffset + Math.min(colorIdx, Math.max(0, imgs.length - 1));
    sc.scrollTo({ left: sc.offsetWidth * slideIdx, behavior: 'smooth' });
    updateCarouselDots(sc, dc, slideIdx);
}

/**
 * Calcule une signature de galerie (URLs images + vidéo) pour détecter les changements.
 * @param {string} videoUrl
 * @param {string[]} imgs
 * @returns {string}
 */
function computeGallerySignature(videoUrl, imgs) {
    return `v:${videoUrl || ''}|i:${imgs.join(',')}`;
}

/**
 * Construit le HTML d'une slide image.
 * Si firstSlideUpgrade est fourni, la première slide utilise l'URL carte (cover)
 * et planifie l'upgrade vers l'URL modal (contain) après decode().
 * @param {string} url URL image originale
 * @param {string} alt texte alt
 * @param {object} opts { firstSlideUpgrade?: { cardUrl: string, modalUrl: string, slideIndex: number } }
 * @returns {string}
 */
function buildImageSlideHTML(url, alt, opts = {}) {
    const { firstSlideUpgrade } = opts;
    if (firstSlideUpgrade) {
        // Première slide : src = URL carte (300x400 cover) déjà en cache navigateur
        // data-upgrade-src = URL modal (800x1200 contain) pour upgrade asynchrone
        const cardThumbUrl = firstSlideUpgrade.cardUrl;
        const modalThumbUrl = firstSlideUpgrade.modalUrl;
        // Repli data-full : srcset/sizes retirés d'abord, sinon le navigateur
        // re-choisit une variante proxy cassée depuis le srcset restant.
        const onerr = `this.onerror=function(){this.onerror=null;this.classList.add('loaded');};this.removeAttribute('srcset');this.removeAttribute('sizes');this.src=this.dataset.full||this.src;this.removeAttribute('data-full');this.removeAttribute('data-ts');`;
        return `<div class="carousel-item"><img src="${escapeHtml(cardThumbUrl)}" data-full="${escapeHtml(firstSlideUpgrade.originalUrl)}" data-upgrade-src="${escapeHtml(modalThumbUrl)}" data-upgrade-original="${escapeHtml(firstSlideUpgrade.originalUrl)}" data-slide-index="${firstSlideUpgrade.slideIndex}" alt="${escapeHtml(alt)}" loading="eager" decoding="async" onload="this.classList.add('loaded')" onerror="${onerr}" style="width:100%;height:100%;object-fit:cover;"></div>`;
    }
    // Comportement standard : modalImg (contain)
    return `<div class="carousel-item">${modalImg(url, alt)}</div>`;
}

/**
 * Construit le carrousel complet (vidéo + images + points + bindings).
 * Réutilise les nœuds existants si la galerie (signature) n'a pas changé.
 * Gère l'upgrade progressif de la première image (carte → modal).
 * @param {object} opts { initialCardImgUrl?: string } — URL de l'image carte (thumb 300x400 cover)
 */
export function buildCarousel(opts = {}) {
    const { initialCardImgUrl, preserveScroll = false } = opts;
    const p = modalCtx.p;
    const sc = modalCtx.sc;
    const dc = modalCtx.dc;
    const videoUrl = modalCtx.videoUrl;
    const imgs = modalCtx.imgs;

    // Signature de la galerie courante
    const newSignature = computeGallerySignature(videoUrl, imgs);
    const oldSignature = sc.dataset.carouselSig || '';

    // Si signature inchangée : réutiliser les nœuds existants, ne reconstruire que les dots si besoin
    if (newSignature === oldSignature && sc.children.length > 0) {
        // Mettre à jour les dots (nombre peut avoir changé si vidéo ajoutée/supprimée)
        dc.innerHTML = '';
        let slideIndex = 0;
        modalCtx.imageSlideOffset = videoUrl ? 1 : 0;
        if (videoUrl) {
            dc.innerHTML += `<span class="carousel-dot active" data-index="${slideIndex}"></span>`;
            slideIndex++;
        }
        imgs.forEach(() => {
            dc.innerHTML += `<span class="carousel-dot" data-index="${slideIndex}"></span>`;
            slideIndex++;
        });
        // Réouverture avant la fin d'un upgrade annulé (fermeture): le
        // re-planifier, sinon la 1re image reste en thumb carte 300x400.
        const pendingUpgrade = sc.querySelector('img[data-upgrade-src]');
        if (pendingUpgrade && pendingUpgrade.src !== pendingUpgrade.dataset.upgradeSrc) {
            const generation = getModalGeneration();
            const slideIdx = parseInt(pendingUpgrade.dataset.slideIndex, 10) || 0;
            const pendingVariant = modalVariantFor(pendingUpgrade.dataset.upgradeOriginal);
            void preloadImage(pendingUpgrade.dataset.upgradeOriginal, pendingVariant.w, pendingVariant.h, 'contain', { priority: 'high' })
                .then(() => upgradeImage(pendingUpgrade, pendingUpgrade.dataset.upgradeSrc, {
                    generation,
                    slideIndex: slideIdx,
                    getCurrentSlideIndex: () => Math.round(sc.scrollLeft / Math.max(sc.offsetWidth, 1)),
                }));
        }
        if (!preserveScroll) sc.scrollLeft = 0;
        const activeIdx = Math.round(sc.scrollLeft / Math.max(sc.offsetWidth, 1));
        dc.querySelectorAll('.carousel-dot').forEach((d, i) => d.classList.toggle('active', i === activeIdx));
        return;
    }

    // Signature changée : reconstruction, mais on garde les anciens <img>
    // déjà peints pour les réinsérer tels quels (zéro re-flash décodage).
    const oldImagesByFull = new Map();
    sc.querySelectorAll('img[data-full]').forEach((img) => {
        if (!oldImagesByFull.has(img.dataset.full)) oldImagesByFull.set(img.dataset.full, img);
    });
    sc.innerHTML = '';
    dc.innerHTML = '';

    let slideIndex = 0;
    modalCtx.imageSlideOffset = videoUrl ? 1 : 0;

    if (videoUrl) {
        const poster = imgs[0] || p.image || '';
        sc.innerHTML += buildModalVideoSlide(videoUrl, poster, p.name);
        dc.innerHTML += `<span class="carousel-dot active" data-index="${slideIndex}"></span>`;
        slideIndex++;
    }

    if (!imgs.length && !videoUrl) {
        sc.innerHTML = '<div class="modal-placeholder">📦</div>';
        dc.innerHTML = '';
    } else {
        imgs.forEach((u, idx) => {
            const slideIdx = slideIndex;
            let slideHTML;

            // Première image galerie == image carte principale ET initialCardImgUrl fournie
            const isFirstGalleryImage = idx === 0;
            const cardImageMatches = initialCardImgUrl && u === p.image;

            if (isFirstGalleryImage && cardImageMatches && initialCardImgUrl) {
                // URL carte : thumb 300x400 cover (déjà affichée dans la carte)
                const cardThumbUrl = initialCardImgUrl;
                // URL modal : variante adaptative (écran + connexion) que le
                // navigateur choisira pour la fiche — pas un 800 forcé. Le
                // pointerdown précharge la même URL (modalVariantFor) → cache
                // partagé, zéro double téléchargement.
                const modalThumbUrl = modalVariantFor(u).url;

                slideHTML = buildImageSlideHTML(u, p.name, {
                    firstSlideUpgrade: {
                        cardUrl: cardThumbUrl,
                        modalUrl: modalThumbUrl,
                        originalUrl: u,
                        slideIndex: slideIdx
                    }
                });

                // Planifier l'upgrade asynchrone (après construction DOM)
                // On utilise requestAnimationFrame pour laisser le DOM se poser
                requestAnimationFrame(() => {
                    const item = sc.querySelector(`.carousel-item:nth-child(${slideIdx + 1})`);
                    if (!item) return;
                    const imgEl = item.querySelector('img[data-upgrade-src]');
                    if (!imgEl) return;

                    // L'image carte est déjà complete (venant du cache navigateur)
                    if (imgEl.complete) {
                        imgEl.classList.add('loaded');
                    }

                    const upgradeSrc = imgEl.dataset.upgradeSrc;
                    const upgradeOriginal = imgEl.dataset.upgradeOriginal;
                    const currentSlideIdx = parseInt(imgEl.dataset.slideIndex, 10);

                    // Génération capturée AVANT l'attente: si la fiche change
                    // pendant le préchargement, l'upgrade doit être abandonné.
                    const generation = getModalGeneration();
                    // Même variante que le préchargement pointerdown (modalVariantFor)
                    const variant = modalVariantFor(upgradeOriginal);
                    preloadImage(upgradeOriginal, variant.w, variant.h, 'contain', { priority: 'high' })
                        .then(() => {
                            return upgradeImage(imgEl, upgradeSrc, {
                                generation,
                                slideIndex: currentSlideIdx,
                                getCurrentSlideIndex: () => {
                                    const scNow = modalCtx.sc;
                                    if (!scNow) return -1;
                                    return Math.round(scNow.scrollLeft / Math.max(scNow.offsetWidth, 1));
                                }
                            });
                        });
                });
            } else {
                // Comportement standard
                slideHTML = buildImageSlideHTML(u, p.name);
            }

            sc.innerHTML += slideHTML;
            dc.innerHTML += `<span class="carousel-dot" data-index="${slideIndex}"></span>`;
            slideIndex++;
        });
        dc.querySelectorAll('.carousel-dot').forEach((d, i) => d.classList.toggle('active', i === 0));
    }

    // Réinsérer les anciens <img> déjà peints quand l'URL source est la
    // même (galerie enrichie partiellement identique): pas de re-flash.
    const reusedOld = new Set();
    sc.querySelectorAll('img[data-full]').forEach((img) => {
        const old = oldImagesByFull.get(img.dataset.full);
        if (old && old !== img && !reusedOld.has(old) && old.classList.contains('loaded') && !img.dataset.upgradeSrc) {
            reusedOld.add(old);
            img.replaceWith(old);
        }
    });

    // Stocker la nouvelle signature pour la prochaine comparaison
    sc.dataset.carouselSig = newSignature;

    sc.scrollLeft = 0;

    if (!sc.dataset.bound) {
        sc.addEventListener('scroll', () => {
            const idx = Math.round(sc.scrollLeft / Math.max(sc.offsetWidth, 1));
            updateCarouselDots(sc, dc, idx);
            const videos = sc.querySelectorAll('video');
            videos.forEach((v, vi) => {
                if (vi !== idx) {
                    try { v.pause(); } catch {}
                }
            });
        });
        sc.dataset.bound = '1';
    }
    if (!dc.dataset.bound) {
        dc.addEventListener('click', e => {
            if (e.target.classList.contains('carousel-dot')) {
                sc.scrollTo({ left: sc.offsetWidth * parseInt(e.target.dataset.index, 10), behavior: 'smooth' });
            }
        });
        dc.dataset.bound = '1';
    }
}