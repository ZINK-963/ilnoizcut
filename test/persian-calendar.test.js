import test from 'node:test';
import assert from 'node:assert/strict';
import { getPersianDateParts, persianDateToIso, persianMonthStart } from '../public/js/persian-calendar.js';

test('converts Persian New Year to the matching Gregorian date', () => {
  assert.equal(persianDateToIso(1404, 1, 1), '2025-03-21');
  assert.deepEqual(getPersianDateParts(new Date('2025-03-21T12:00:00.000Z')), {
    year: 1404, month: 1, day: 1
  });
});

test('supports the leap day at the end of a Persian year', () => {
  assert.equal(persianDateToIso(1403, 12, 30), '2025-03-20');
  assert.throws(() => persianDateToIso(1404, 12, 30), RangeError);
});

test('finds month starts across the Persian year boundary', () => {
  assert.equal(persianMonthStart(1404, 1).toISOString().slice(0, 10), '2025-03-21');
  assert.equal(persianMonthStart(1403, 12).toISOString().slice(0, 10), '2025-02-19');
});
