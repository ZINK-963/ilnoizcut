import test from 'node:test';
import assert from 'node:assert/strict';
import { demoProducts, demoReviews } from '../public/js/demo-content.js';

test('provides a 50-item unpriced barber catalog without pretending stock exists', () => {
  assert.equal(demoProducts.length, 50);
  assert.equal(new Set(demoProducts.map(({ name }) => name)).size, 50);
  assert.ok(demoProducts.every((product) => product.price === 0 && product.stock === 0 && product.isDemo));
});

test('marks every sample review as a display-only placeholder', () => {
  assert.equal(demoReviews.length, 20);
  assert.ok(demoReviews.every((review) => review.isDemo && review.text.startsWith('نمونه‌ی نمایشی')));
});
