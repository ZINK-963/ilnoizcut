import test from 'node:test';
import assert from 'node:assert/strict';
import { readFavorites, toggleFavorite } from '../public/js/favorites.js';

test('product favorites persist and can be removed', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => values.get(key) || null,
      setItem: (key, value) => values.set(key, value)
    }
  });
  try {
    assert.equal(toggleFavorite('product-1'), true);
    assert.deepEqual([...readFavorites()], ['product-1']);
    assert.equal(toggleFavorite('product-1'), false);
    assert.deepEqual([...readFavorites()], []);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});
