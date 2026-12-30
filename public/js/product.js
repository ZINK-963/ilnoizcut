import { escapeHtml, formatPrice, request } from './api.js';
import { demoProducts } from './demo-content.js';

const $ = (selector, root = document) => root.querySelector(selector);
const cartKey = 'jjcut-cart';

function showProduct(product) {
  document.title = `${product.name} | ILNOIZ /CUT`;
  $('#product-breadcrumb-name').textContent = product.name;
  $('#product-name').textContent = product.name;
  $('#product-description').textContent = product.description || 'محصول منتخب برای روتین آراستگی شما.';
  $('#product-price').textContent = Number(product.price) > 0 ? formatPrice(product.price) : 'قیمت با استعلام';
  $('#product-stock').textContent = product.stock > 0
    ? `موجود · ${new Intl.NumberFormat('fa-IR').format(product.stock)} عدد`
    : Number(product.price) > 0 ? 'فعلاً ناموجود' : 'به‌زودی قابل سفارش';
  $('#product-stock').classList.toggle('is-unavailable', product.stock < 1);
  $('#product-note').textContent = product.price > 0 && product.stock > 0
    ? 'این محصول برای سفارش آماده است؛ تعداد نهایی پس از تأیید موجودی ثبت می‌شود.'
    : 'قیمت و موجودی این محصول هنوز برای فروش آنلاین تنظیم نشده است.';

  const image = $('#product-image');
  if (typeof product.image === 'string'
    && (/^https:\/\//i.test(product.image) || /^\/uploads\/[a-zA-Z0-9-]+\.(?:jpe?g|png|webp)$/i.test(product.image))) {
    image.src = product.image;
    image.alt = product.name;
  } else {
    image.hidden = true;
  }

  const addButton = $('#product-add');
  const available = Number(product.stock) > 0 && Number(product.price) > 0;
  addButton.disabled = !available;
  $('span', addButton).textContent = available ? 'افزودن به سبد خرید' : 'در حال حاضر قابل سفارش نیست';
  addButton.addEventListener('click', () => {
    let cart = [];
    try {
      const saved = JSON.parse(localStorage.getItem(cartKey) || '[]');
      if (Array.isArray(saved)) cart = saved.filter((item) => item && typeof item.id === 'string');
    } catch (error) {
      console.error('Unable to read the saved cart:', error);
    }
    const item = cart.find((entry) => entry.id === product._id);
    if (item) item.quantity = Math.min(Number(product.stock), item.quantity + 1);
    else cart.push({ id: product._id, quantity: 1 });
    try {
      localStorage.setItem(cartKey, JSON.stringify(cart));
      $('#toast').textContent = 'محصول به سبد خرید اضافه شد.';
      $('#toast').classList.add('is-visible');
      setTimeout(() => $('#toast').classList.remove('is-visible'), 3000);
    } catch (error) {
      console.error('Unable to save the cart:', error);
      $('#toast').textContent = 'ذخیره‌ی سبد خرید در این مرورگر ممکن نشد.';
      $('#toast').classList.add('is-visible');
    }
  });
}

async function initialize() {
  const productId = new URLSearchParams(location.search).get('id');
  const localDemo = demoProducts.find((item) => item._id === productId);
  let product = localDemo;
  if (!productId) {
    $('#product-detail').hidden = true;
    $('#product-not-found').hidden = false;
    $('#product-not-found').firstChild.textContent = 'شناسه‌ی محصول در این نشانی وجود ندارد. ';
    return;
  }

  try {
    const data = await request('/api/public');
    product = data.products.find((item) => String(item._id) === productId) || localDemo;
  } catch (error) {
    if (!localDemo) {
      console.error('Unable to load product details:', error);
      $('#product-detail').hidden = true;
      $('#product-not-found').hidden = false;
      $('#product-not-found').firstChild.textContent = 'جزئیات محصول در دسترس نیست؛ اتصال سرور را بررسی کنید. ';
      return;
    }
  }

  if (!product) {
    $('#product-detail').hidden = true;
    $('#product-not-found').hidden = false;
    return;
  }
  showProduct(product);
}

initialize();
