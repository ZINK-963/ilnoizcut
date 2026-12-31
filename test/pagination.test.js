import test from 'node:test';
import assert from 'node:assert/strict';
import { pageWindow } from '../server/pagination.js';

test('pagination clamps invalid and out-of-range pages to a safe result', () => {
  assert.deepEqual(pageWindow('3', 130, 50), { page: 3, pages: 3 });
  assert.deepEqual(pageWindow('99', 130, 50), { page: 3, pages: 3 });
  assert.deepEqual(pageWindow('-1', 0, 50), { page: 1, pages: 1 });
  assert.deepEqual(pageWindow('1.5', 130, 50), { page: 1, pages: 3 });
});
