import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_HOURS, availability, publicShopStatus } from '../server/shop-hours.js';
import { Appointment } from '../server/models.js';

const weeklyShop = {
  timezone: 'UTC',
  hours: { mon: { open: '10:00', close: '18:00' } },
  holidays: [],
  manualStatus: 'auto'
};

test('marks a shop open only inside its configured interval', async () => {
  const open = await publicShopStatus(weeklyShop, new Date('2026-01-05T11:00:00.000Z'));
  const atClosing = await publicShopStatus(weeklyShop, new Date('2026-01-05T18:00:00.000Z'));
  assert.equal(open.isOpen, true);
  assert.equal(open.closesAt, '18:00');
  assert.equal(atClosing.isOpen, false);
});

test('returns the next scheduled opening when the shop is closed', async () => {
  const status = await publicShopStatus(weeklyShop, new Date('2026-01-05T09:00:00.000Z'));
  assert.equal(status.isOpen, false);
  assert.equal(status.nextOpen, '2026-01-05T10:00:00.000Z');
});

test('skips holidays and honors a manual closing override', async () => {
  const holidayShop = {
    ...weeklyShop,
    holidays: [{ date: '2026-01-05', closed: true }]
  };
  const holidayStatus = await publicShopStatus(holidayShop, new Date('2026-01-05T11:00:00.000Z'));
  assert.equal(holidayStatus.isOpen, false);
  assert.equal(holidayStatus.nextOpen, '2026-01-12T10:00:00.000Z');

  const manuallyClosed = await publicShopStatus({
    ...weeklyShop,
    manualStatus: 'closed'
  }, new Date('2026-01-05T11:00:00.000Z'));
  assert.equal(manuallyClosed.isOpen, false);
  assert.equal(manuallyClosed.nextOpen, '2026-01-12T10:00:00.000Z');
});

test('respects the configured local timezone for the opening schedule', async () => {
  const tehranShop = {
    ...weeklyShop,
    timezone: 'Asia/Tehran'
  };
  const status = await publicShopStatus(tehranShop, new Date('2026-01-05T06:30:00.000Z'));
  assert.equal(status.isOpen, true);
});

test('respects both daily shifts and reports the next opening after the break', async () => {
  const splitShiftShop = {
    ...weeklyShop,
    hours: { mon: [{ open: '08:00', close: '13:00' }, { open: '16:00', close: '20:00' }] }
  };
  const morning = await publicShopStatus(splitShiftShop, new Date('2026-01-05T12:00:00.000Z'));
  const lunchBreak = await publicShopStatus(splitShiftShop, new Date('2026-01-05T14:00:00.000Z'));
  assert.equal(morning.isOpen, true);
  assert.equal(morning.closesAt, '13:00');
  assert.equal(lunchBreak.isOpen, false);
  assert.equal(lunchBreak.nextOpen, '2026-01-05T16:00:00.000Z');
});

test('keeps Friday closed and resumes the weekly schedule on Saturday', async () => {
  const splitShiftShop = {
    ...weeklyShop,
    hours: {
      sat: [{ open: '08:00', close: '13:00' }, { open: '16:00', close: '20:00' }],
      mon: [{ open: '08:00', close: '13:00' }, { open: '16:00', close: '20:00' }]
    }
  };
  const friday = await publicShopStatus(splitShiftShop, new Date('2026-01-09T10:00:00.000Z'));
  assert.equal(friday.isOpen, false);
  assert.equal(friday.nextOpen, '2026-01-10T08:00:00.000Z');
});

test('uses the requested Tehran workweek and split opening hours by default', async () => {
  assert.deepEqual(Object.keys(DEFAULT_HOURS).sort(), ['mon', 'sat', 'sun', 'thu', 'tue', 'wed']);
  assert.deepEqual(DEFAULT_HOURS.mon, [
    { open: '08:00', close: '13:00' },
    { open: '16:00', close: '20:00' }
  ]);
  const lunchBreak = await publicShopStatus(
    { hours: DEFAULT_HOURS, timezone: 'Asia/Tehran', holidays: [] },
    new Date('2026-01-05T09:45:00.000Z')
  );
  assert.equal(lunchBreak.isOpen, false);
  assert.equal(lunchBreak.nextOpen, '2026-01-05T12:30:00.000Z');
  assert.equal(lunchBreak.todayIntervals.length, 2);
});

test('returns future available slots across a configured split-free interval', async () => {
  const originalFind = Appointment.find;
  Appointment.find = () => ({
    select() { return this; },
    async lean() { return []; }
  });
  try {
    const slots = await availability('2027-01-04', 60, {
      timezone: 'UTC',
      hours: { mon: [{ open: '08:00', close: '10:00' }] },
      holidays: []
    });
    assert.deepEqual(slots, [
      '2027-01-04T08:00:00.000Z',
      '2027-01-04T08:30:00.000Z',
      '2027-01-04T09:00:00.000Z'
    ]);
  } finally {
    Appointment.find = originalFind;
  }
});
