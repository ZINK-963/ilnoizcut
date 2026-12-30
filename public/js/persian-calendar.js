const calendarTimeZone = 'Asia/Tehran';
const persianPartsFormatter = new Intl.DateTimeFormat('en-US-u-ca-persian-nu-latn', {
  year: 'numeric', month: 'numeric', day: 'numeric', timeZone: calendarTimeZone
});

export function getPersianDateParts(date) {
  const parts = Object.fromEntries(persianPartsFormatter.formatToParts(date)
    .map(({ type, value }) => [type, value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

export function persianMonthStart(year, month) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError('Persian year and month are invalid.');
  }
  const offset = month <= 7 ? (month - 1) * 31 : 186 + (month - 7) * 30;
  const approximate = new Date(Date.UTC(year + 621, 2, 20 + offset, 12));
  for (let adjustment = -3; adjustment <= 3; adjustment += 1) {
    const candidate = new Date(approximate.getTime() + adjustment * 86400000);
    const parts = getPersianDateParts(candidate);
    if (parts.year === year && parts.month === month && parts.day === 1) return candidate;
  }
  throw new RangeError('Unable to resolve the start of the Persian month.');
}

export function persianDateToIso(year, month, day) {
  if (!Number.isInteger(day) || day < 1 || day > 31) throw new RangeError('Persian day is invalid.');
  const start = persianMonthStart(year, month);
  const date = new Date(start.getTime() + (day - 1) * 86400000);
  const parts = getPersianDateParts(date);
  if (parts.year !== year || parts.month !== month || parts.day !== day) {
    throw new RangeError('Persian day does not exist in this month.');
  }
  return date.toISOString().slice(0, 10);
}

export function formatPersianDate(isoDate, options = { year: 'numeric', month: 'long', day: 'numeric' }) {
  return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { ...options, timeZone: calendarTimeZone })
    .format(new Date(`${isoDate}T12:00:00Z`));
}
