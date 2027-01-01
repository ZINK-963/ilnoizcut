import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceSeed } from '../server/seed.js';

test('seeds the requested service catalog and prices in toman', () => {
  const prices = new Map(serviceSeed.map(([name, , , price]) => [name, price]));

  assert.deepEqual([...prices].slice(0, 8), [
    ['اصلاح سر', 500000],
    ['اصلاح ریش', 300000],
    ['کوتاهی صفر سر', 200000],
    ['پاکسازی صورت', 1000000],
    ['کراتین مو', 2000000],
    ['فر مو', 2200000],
    ['خدمات کامل داماد', 2000000],
    ['مرتب سازی مو', 350000]
  ]);
  assert.equal(serviceSeed.length, 14);
  assert.equal(serviceSeed.slice(8).every(([, , , price]) => price === 0), true);
});
