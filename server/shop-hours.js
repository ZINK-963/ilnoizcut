import { Setting, Appointment } from './models.js';

const workDays = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'];
export const DEFAULT_HOURS = Object.fromEntries(workDays.map((day) => [day, [
  { open: '08:00', close: '13:00' },
  { open: '16:00', close: '20:00' }
]]));

const dateKey = (date, timezone) => new Intl.DateTimeFormat('en-CA', {
  timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
}).format(date);

function localParts(date, timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, weekday: 'short', year: 'numeric', month: '2-digit',
    day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date);
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function localDateTimeToUtc(year, month, day, hour, minute, timezone) {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i += 1) {
    const local = localParts(new Date(guess), timezone);
    const represented = Date.UTC(+local.year, +local.month - 1, +local.day, +local.hour, +local.minute);
    guess += target - represented;
  }
  return new Date(guess);
}

function isHoliday(shop, key) {
  return (shop.holidays || []).some((holiday) => holiday.date === key && holiday.closed !== false);
}

function dayHours(shop, key, weekday) {
  if (isHoliday(shop, key)) return [];
  const hours = shop.hours?.[weekday];
  if (!hours) return [];
  return (Array.isArray(hours) ? hours : [hours]).filter((interval) => interval?.open && interval?.close);
}

export async function getShop() {
  const setting = await Setting.findOne({ key: 'shop' }).lean();
  const shop = setting?.value || {};
  const hasConfiguredHours = shop.scheduleConfigured || Object.keys(shop.hours || {}).length > 0;
  return {
    ...shop,
    name: shop.name || 'ILNOIZ /CUT',
    timezone: shop.timezone || 'Asia/Tehran',
    hours: hasConfiguredHours ? shop.hours || {} : {},
    scheduleConfigured: Boolean(hasConfiguredHours),
    shippingConfigured: Boolean(shop.shippingConfigured),
    shippingFee: Number.isSafeInteger(shop.shippingFee) && shop.shippingFee >= 0 ? shop.shippingFee : null,
    shippingPolicy: typeof shop.shippingPolicy === 'string' ? shop.shippingPolicy : '',
    holidays: shop.holidays || [],
    manualStatus: shop.manualStatus || 'auto'
  };
}

export async function availability(date, duration, shop) {
  if (!shop) shop = await getShop();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('تاریخ انتخاب‌شده معتبر نیست.');
  const timezone = shop.timezone || 'Asia/Tehran';
  const noon = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== date) {
    throw new Error('تاریخ انتخاب‌شده معتبر نیست.');
  }
  const parts = localParts(noon, 'UTC');
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(noon).toLowerCase();
  const intervals = dayHours(shop, date, weekday).map(({ open, close }) => {
    const [openH, openM] = open.split(':').map(Number);
    const [closeH, closeM] = close.split(':').map(Number);
    if (![openH, openM, closeH, closeM].every(Number.isFinite)) return null;
    return {
      open: localDateTimeToUtc(+parts.year, +parts.month, +parts.day, openH, openM, timezone),
      close: localDateTimeToUtc(+parts.year, +parts.month, +parts.day, closeH, closeM, timezone)
    };
  }).filter((interval) => interval && interval.open < interval.close)
    .sort((first, second) => first.open - second.open);
  if (!intervals.length) return [];

  const existing = await Appointment.find({
    status: { $in: ['pending', 'approved'] },
    startsAt: { $lt: intervals[intervals.length - 1].close },
    endsAt: { $gt: intervals[0].open }
  }).select('startsAt endsAt').lean();
  const slots = [];
  for (const interval of intervals) {
    for (let start = interval.open.getTime(); start + duration * 60000 <= interval.close.getTime(); start += 30 * 60000) {
      const end = start + duration * 60000;
      if (start <= Date.now()) continue;
      if (existing.some((booking) => start < booking.endsAt.getTime() && end > booking.startsAt.getTime())) continue;
      slots.push(new Date(start).toISOString());
    }
  }
  return slots.sort();
}

export async function publicShopStatus(shop, now = new Date()) {
  if (!shop) shop = await getShop();
  const timezone = shop.timezone || 'Asia/Tehran';
  const parts = localParts(now, timezone);
  const todayKey = dateKey(now, timezone);
  const todayHours = dayHours(shop, todayKey, parts.weekday.toLowerCase());
  let isOpen = false;
  let closesAt = '';
  for (const interval of todayHours) {
    const [openH, openM] = interval.open.split(':').map(Number);
    const [closeH, closeM] = interval.close.split(':').map(Number);
    const open = localDateTimeToUtc(+parts.year, +parts.month, +parts.day, openH, openM, timezone);
    const close = localDateTimeToUtc(+parts.year, +parts.month, +parts.day, closeH, closeM, timezone);
    if (now >= open && now < close) {
      isOpen = true;
      closesAt = interval.close;
      break;
    }
  }
  if (shop.manualStatus === 'open') isOpen = true;
  if (shop.manualStatus === 'closed') isOpen = false;

  let nextOpen = '';
  if (!isOpen) {
    for (let i = 0; i < 8; i += 1) {
      const day = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day + i, 12));
      const key = dateKey(day, timezone);
      const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: timezone }).format(day).toLowerCase();
      for (const interval of dayHours(shop, key, weekday)) {
        const [h, m] = interval.open.split(':').map(Number);
        const opening = localDateTimeToUtc(+key.slice(0, 4), +key.slice(5, 7), +key.slice(8, 10), h, m, timezone);
        if (opening > now) {
          nextOpen = opening.toISOString();
          break;
        }
      }
      if (nextOpen) break;
    }
  }
  return {
    isOpen, nextOpen, closesAt,
    manualStatus: shop.manualStatus || 'auto',
    timezone,
    todayHours: todayHours[0] || null,
    todayIntervals: todayHours.length ? todayHours : null
  };
}

export { dateKey, localParts, localDateTimeToUtc };
