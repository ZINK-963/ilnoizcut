import { resolveApiUrl, resolveAssetUrl } from './api-config.js';

let csrfToken = '';
const apiBaseUrl = window.ILNOIZ_CONFIG?.apiBaseUrl || '';

export function assetUrl(value) {
  return resolveAssetUrl(value, apiBaseUrl);
}

export async function initializeCsrf() {
  const result = await fetch(resolveApiUrl('/api/csrf', apiBaseUrl), { credentials: 'include' });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(data.error || `ارتباط با سرور برقرار نشد (${result.status}).`);
  if (typeof data.token !== 'string' || !data.token) throw new Error('پاسخ امنیتی سرور معتبر نیست.');
  csrfToken = data.token;
  return csrfToken;
}

export async function request(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  if (options.method && !['GET', 'HEAD'].includes(options.method.toUpperCase())) {
    if (!csrfToken) await initializeCsrf();
    headers.set('X-CSRF-Token', csrfToken);
  }
  const response = await fetch(resolveApiUrl(url, apiBaseUrl), { ...options, headers, credentials: 'include' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `درخواست انجام نشد (${response.status}).`);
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
