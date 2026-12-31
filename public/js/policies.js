import { formatPrice, request } from './api.js';

const $ = (selector) => document.querySelector(selector);
const unconfigured = 'این اطلاعات هنوز توسط مدیریت ثبت نشده است.';

async function initialize() {
  try {
    const { shop } = await request('/api/public');
    document.querySelectorAll('[data-policy]').forEach((element) => {
      element.textContent = shop[element.dataset.policy]?.trim() || unconfigured;
    });
    $('#shipping-fee').textContent = shop.shippingConfigured && Number.isSafeInteger(shop.shippingFee)
      ? shop.shippingFee === 0 ? 'رایگان' : formatPrice(shop.shippingFee)
      : unconfigured;
    $('#policy-status').textContent = '';
  } catch (error) {
    const unavailable = 'به‌دلیل قطع ارتباط با سرور، بارگذاری این اطلاعات ممکن نشد.';
    document.querySelectorAll('[data-policy]').forEach((element) => { element.textContent = unavailable; });
    $('#shipping-fee').textContent = unavailable;
    $('#policy-status').textContent = `اطلاعات زنده در دسترس نیست: ${error.message}`;
  }
}

initialize();
