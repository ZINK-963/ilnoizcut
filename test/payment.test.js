import test from 'node:test';
import assert from 'node:assert/strict';
import { toRial } from '../server/integrations/zarinpal.js';

test('converts whole toman amounts into Zarinpal rials', () => {
  assert.equal(toRial(125000), 1250000);
});

test('rejects invalid or unsafe gateway amounts', () => {
  for (const amount of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => toRial(amount));
  }
});
