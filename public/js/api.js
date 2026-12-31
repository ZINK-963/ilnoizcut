import { resolveApiUrl, resolveAssetUrl } from './api-config.js';
import { demoRequest, resetDemoData } from './demo-api.js';

let csrfToken = '';
const runtimeConfig = window.ILNOIZ_CONFIG || {};
const apiBaseUrl = runtimeConfig.apiBaseUrl || '';
export const isDemoMode = !apiBaseUrl && runtimeConfig.demoMode !== false;

if (isDemoMode) {
  const addDemoBanner = () => {
    if (document.querySelector('.demo-mode-banner')) return;
    const banner = document.createElement('aside');
    banner.className = 'demo-mode-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML = '<span><strong>حالت آزمایشی فرانت‌اند</strong><small>اطلاعات فقط در همین مرورگر ذخیره می‌شود؛ پرداخت و پیامک واقعی نیست. کد تست: ۱۲۳۴۵۶ · پنل: demo@ilnoiz.local / ilnoiz-demo</small></span><button type="button">بازنشانی داده‌های آزمایشی</button>';
    $('body').prepend(banner);
    $('button', banner).addEventListener('click', () => {
      if (!window.confirm('همه‌ی حساب‌ها، نوبت‌ها، سفارش‌ها و تغییرات آزمایشی این مرورگر پاک شود؟')) return;
      try {
        resetDemoData();
        window.location.reload();
      } catch (error) {
        window.alert(error.message);
      }
    });
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addDemoBanner, { once: true });
  else addDemoBanner();
}

export function assetUrl(value) {
  if (isDemoMode && (
    /^\.\/images\/demo-[a-z-]+\.svg$/i.test(value || '')
    || /^data:image\/(?:jpeg|png|webp);base64,[a-z\d+/]+=*$/i.test(value || '')
  )) return value;
  return resolveAssetUrl(value, apiBaseUrl);
}

export async function initializeCsrf() {
  if (isDemoMode) {
    csrfToken = 'demo-csrf-token';
    return csrfToken;
  }
  const result = await fetch(resolveApiUrl('/api/csrf', apiBaseUrl), { credentials: 'include' });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) throw new Error(data.error || `ارتباط با سرور برقرار نشد (${result.status}).`);
  if (typeof data.token !== 'string' || !data.token) throw new Error('پاسخ امنیتی سرور معتبر نیست.');
  csrfToken = data.token;
  return csrfToken;
}

export async function request(url, options = {}) {
  if (isDemoMode) return demoRequest(url, options);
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
