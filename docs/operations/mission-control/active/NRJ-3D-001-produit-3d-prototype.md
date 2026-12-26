# NRJ-3D-001 — Prototype fiche produit 3D

- **Statut** : prototype sur branche dédiée, en attente de validation d'Exaucé.
  Ni fusionné, ni déployé en production.
- **Branche** : `feat/produit-3d-prototype` (depuis `main` @ c35e887)
- **Date** : 2026-12-26

## Idée

Fiches produits en 3D interactive sur NRJ Marketplace : le client fait
tourner le produit, zoome et change la couleur, au lieu d'une photo plate.

Pipeline démontré par ce prototype :

1. **Sculta** (moteur 3D Rust headless pour agents IA, open source GPL-3.0,
   https://github.com/wrong-nebula/sculta) génère le modèle du produit
   depuis un script paramétrique, en ~0,23 s pour le smartphone de démo,
   exporté en GLB de 53 Ko.
2. **Three.js / WebGL** affiche le modèle en 3D web dans le navigateur :
   rotation, zoom, éclairage studio, changement de couleur en direct.

## Ce que contient le prototype

- `produit-3d.html` : page autonome de démonstration (fiche produit fictive,
  prix en FCFA, bouton WhatsApp), accessible depuis un lien discret dans le
  footer de `index.html`.
- `src/js/features/product3d/produit-3d.js` : visionneuse Three.js +
  sélecteur de couleur (matériaux `corps` du modèle Sculta).
- `src/js/features/product3d/smartphone-model.js` : GLB du smartphone
  encodé en base64 (prototype uniquement).
- `src/css/components/produit-3d.css` : styles de la page.
- `vite.config.js` : entrée `produit3d` ajoutée ; `three` marqué externe
  car chargé via CDN (importmap) pour ne pas toucher `package.json` /
  `package-lock.json`.

Aucun impact sur le catalogue, le panier, Supabase ou les paiements.

## Vérifications

- Syntaxe JS vérifiée (`node --check`).
- Build Vite 8.3.4 testé localement sur la page prototype : OK,
  JS de la page 74 Ko (14,4 Ko gzip), chargé uniquement sur cette page.
- Non vérifié : rendu réel sur téléphone d'entrée de gamme, preview Vercel
  de la branche (à contrôler après ouverture de la PR).

## Limites assumées / suite si validé

1. Remplacer le CDN par la dépendance npm `three`, en import dynamique
   uniquement sur les fiches qui ont un modèle 3D.
2. Héberger les `.glb` dans Supabase Storage (un par template produit),
   au lieu du base64 dans le bundle.
3. Templates Sculta paramétriques par famille de produits (smartphones,
   chaussures, montres, meubles, électroménager…) plutôt qu'un modèle par
   produit ; photo classique en secours pour les produits uniques et les
   appareils faibles.
4. Pilote sur une catégorie, mesurer l'usage (rotations, clics WhatsApp)
   avant d'étendre.

## Coordination

- Notion : non mis à jour dans cette session (à faire par Exaucé ou une
  session avec accès Notion).
- Décision attendue : valider le concept sur la preview, puis choisir la
  catégorie pilote — ou abandonner la branche sans risque pour `main`.
