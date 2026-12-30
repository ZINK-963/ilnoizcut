let csrfToken = '';

export async function initializeCsrf() {
  const result = await fetch('/api/csrf', { credentials: 'same-origin' });
  if (!result.ok) throw new Error('ارتباط با سرور برقرار نشد.');
  csrfToken = (await result.json()).token;
  return csrfToken;
}

export async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase())) {
    if (!csrfToken) await initializeCsrf();
    headers.set('X-CSRF-Token', csrfToken);
  }
  const response = await fetch(url, { ...options, headers, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'درخواست انجام نشد.');
  if (data.csrfToken) csrfToken = data.csrfToken;
  return data;
}

export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);

export function formatPrice(price) {
  const amount = Number(price);
  return Number.isFinite(amount) && amount >= 0
    ? `${new Intl.NumberFormat('fa-IR').format(amount)} تومان`
    : 'قیمت در پنل تنظیم می‌شود';
}

export function formatDate(date, options = { weekday: 'long', month: 'long', day: 'numeric' }, timezone) {
  return new Intl.DateTimeFormat('fa-IR', { ...options, ...(timezone ? { timeZone: timezone } : {}) }).format(new Date(date));
}
