import test from 'node:test';
import assert from 'node:assert/strict';
import { canTransitionReturn, returnsPolicyConfigured } from '../server/return-workflow.js';

test('return requests follow manual review transitions only', () => {
  assert.equal(canTransitionReturn('requested', 'approved'), true);
  assert.equal(canTransitionReturn('requested', 'rejected'), true);
  assert.equal(canTransitionReturn('approved', 'received'), true);
  assert.equal(canTransitionReturn('received', 'closed'), true);
  assert.equal(canTransitionReturn('requested', 'refunded'), false);
  assert.equal(canTransitionReturn('rejected', 'approved'), false);
  assert.equal(canTransitionReturn('unknown', 'closed'), false);
});

test('return workflow stays disabled without an actual policy', () => {
  assert.equal(returnsPolicyConfigured('  '), false);
  assert.equal(returnsPolicyConfigured('شرایط مرجوعی واقعی'), true);
});
