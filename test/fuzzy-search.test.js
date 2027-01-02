import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeString,
  levenshteinDistance,
  calculateSearchScore,
  fuzzySearch,
} from '../src/js/utils/fuzzy-search.js';
import { state } from '../src/js/core/state.js';

test('normalizeString normalise les accents et espaces', () => {
  assert.equal(normalizeString('  Téléphone   ÉLÉGANT  '), 'telephone elegant');
});

test('levenshteinDistance calcule correctement la distance', () => {
  assert.equal(levenshteinDistance('chat', 'chat'), 0);
  assert.equal(levenshteinDistance('chat', 'chats'), 1);
  assert.equal(levenshteinDistance('chat', 'chien'), 3);
});

test('calculateSearchScore favorise une correspondance exacte du nom', () => {
  const exact = calculateSearchScore('Téléphone', {
    id: 1,
    name: 'Téléphone',
  });
  const partial = calculateSearchScore('phone', {
    id: 2,
    name: 'Téléphone',
  });

  assert.ok(exact > partial);
  assert.ok(exact > 0);
});

test('fuzzySearch trie les résultats et exclut les scores nuls', () => {
  const products = [
    { id: 1, name: 'Chaussures de sport' },
    { id: 2, name: 'Téléphone Android' },
    { id: 3, name: 'Sac à dos' },
  ];

  const results = fuzzySearch('chaussure', products);

  assert.equal(results.length, 1);
  assert.equal(results[0].id, 1);
});

test('un best-seller/nouveau sans rapport ne ressort pas (régression audit 2026-12-24)', () => {
  const horsSujet = {
    id: 99,
    name: 'Sandales mixtes',
    category_name: 'Chaussures',
    popularity_score: 999,
    created_at: new Date().toISOString(),
  };
  assert.equal(calculateSearchScore('lampe', horsSujet), 0);
  const results = fuzzySearch('lampe', [
    horsSujet,
    { id: 100, name: 'Lampe solaire pliable' },
  ]);
  assert.deepEqual(results.map(p => p.id), [100]);
});

test('le bonus best-seller départage toujours les produits pertinents', () => {
  const pertinent = { id: 101, name: 'Lampe solaire' };
  const pertinentPopulaire = { id: 102, name: 'Lampe solaire', popularity_score: 999 };
  assert.ok(
    calculateSearchScore('lampe', pertinentPopulaire) >
    calculateSearchScore('lampe', pertinent)
  );
});

test('le bonus nouveauté (isFresh) est aussi gated par la pertinence', () => {
  // isFresh lit un cache construit depuis state.products : il faut le semer
  // pour exercer réellement le chemin +10 (revue PR #257).
  const nouveauHorsSujet = {
    id: 201,
    name: 'Sandales mixtes',
    category_name: 'Chaussures',
    popularity_score: 0,
    created_at: new Date().toISOString(),
  };
  const nouveauPertinent = {
    id: 202,
    name: 'Lampe solaire',
    popularity_score: 0,
    created_at: new Date().toISOString(),
  };
  const ancienPertinent = { id: 203, name: 'Lampe solaire', popularity_score: 0 };
  state.products = [nouveauHorsSujet, nouveauPertinent, ancienPertinent];
  try {
    assert.equal(calculateSearchScore('lampe', nouveauHorsSujet), 0);
    assert.ok(
      calculateSearchScore('lampe', nouveauPertinent) >
      calculateSearchScore('lampe', ancienPertinent)
    );
  } finally {
    state.products = [];
  }
});

test('fuzzySearch retourne une liste vide pour une requête vide', () => {
  assert.deepEqual(fuzzySearch('   ', [{ id: 1, name: 'Produit' }]), []);
});
