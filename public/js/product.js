import { assetUrl, formatPrice, isDemoMode, request } from './api.js';
import { readFavorites, toggleFavorite } from './favorites.js';

const $ = (selector, root = document) => root.querySelector(selector);
const cartKey = 'jjcut-cart';
const productCategories = {
  haircare: 'مراقبت مو',
  styling: 'حالت‌دهنده',
  beard: 'مراقبت ریش',
  tools: 'ابزار',
  accessories: 'اکسسوری',
  other: 'سایر'
};

function showProduct(product) {
  const description = product.description || 'محصول منتخب برای روتین آراستگی شما.';
  document.title = `${product.name} | ILNOIZ /CUT`;
  $('#product-breadcrumb-name').textContent = product.name;
  $('#product-name').textContent = product.name;
  $('#product-description').textContent = description;
  $('#product-category').textContent = productCategories[product.category] || productCategories.other;
  const specifications = $('#product-specifications');
  specifications.textContent = product.specifications || '';
  specifications.hidden = !product.specifications?.trim();
  $('meta[name="description"]').content = description;
  $('meta[property="og:title"]').content = `${product.name} | ILNOIZ /CUT`;
  $('meta[property="og:description"]').content = description;
  $('#product-price').textContent = Number(product.price) > 0 ? formatPrice(product.price) : 'قیمت با استعلام';
  $('#product-stock').textContent = product.stock > 0
    ? `موجود · ${new Intl.NumberFormat('fa-IR').format(product.stock)} عدد`
    : Number(product.price) > 0 ? 'فعلاً ناموجود' : 'به‌زودی قابل سفارش';
  $('#product-stock').classList.toggle('is-unavailable', product.stock < 1);
  $('#product-note').textContent = product.price > 0 && product.stock > 0
    ? isDemoMode ? 'این محصول فقط برای آزمایش فروشگاه است؛ در حالت دمو خرید و ارسال واقعی انجام نمی‌شود.'
      : 'این محصول برای سفارش آماده است؛ تعداد نهایی پس از تأیید موجودی ثبت می‌شود.'
    : 'قیمت و موجودی این محصول هنوز برای فروش آنلاین تنظیم نشده است.';

  const image = $('#product-image');
  const productImageUrl = assetUrl(product.image);
  if (productImageUrl) {
    image.src = productImageUrl;
    image.alt = product.name;
    $('meta[property="og:image"]').content = productImageUrl;
  } else {
    image.hidden = true;
  }
  const priceInRials = Number(product.price) * 10;
  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description,
    ...(productImageUrl ? { image: productImageUrl } : {}),
    ...(Number.isSafeInteger(priceInRials) && priceInRials > 0 ? {
      offers: {
        '@type': 'Offer',
        price: String(priceInRials),
        priceCurrency: 'IRR',
        availability: Number(product.stock) > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
        url: location.href
      }
    } : {})
  };
  const schema = document.createElement('script');
  schema.type = 'application/ld+json';
  schema.textContent = JSON.stringify(productSchema);
  document.head.append(schema);

  const addButton = $('#product-add');
  const favoriteButton = $('#product-favorite');
  favoriteButton.disabled = false;
  const updateFavoriteButton = () => {
    const favorite = readFavorites().has(product._id);
    favoriteButton.setAttribute('aria-pressed', String(favorite));
    favoriteButton.textContent = favorite ? 'حذف از علاقه‌مندی‌ها ♥' : 'افزودن به علاقه‌مندی‌ها ♡';
  };
  updateFavoriteButton();
  favoriteButton.addEventListener('click', () => {
    if (toggleFavorite(product._id) === null) {
      $('#toast').textContent = 'ذخیره‌ی علاقه‌مندی‌ها در این مرورگر ممکن نشد.';
      $('#toast').classList.add('is-visible');
      setTimeout(() => $('#toast').classList.remove('is-visible'), 3000);
      return;
    }
    updateFavoriteButton();
  });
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
  if (!productId) {
    $('#product-detail').hidden = true;
    $('#product-not-found').hidden = false;
    $('#product-not-found').firstChild.textContent = 'شناسه‌ی محصول در این نشانی وجود ندارد. ';
    return;
  }

  try {
    const data = await request('/api/public');
    const product = data.products.find((item) => String(item._id) === productId);
    if (product) return showProduct(product);
  } catch (error) {
    console.error('Unable to load product details:', error);
    $('#product-detail').hidden = true;
    $('#product-not-found').hidden = false;
    $('#product-not-found').firstChild.textContent = 'جزئیات محصول در دسترس نیست؛ سامانه‌ی فروش را بررسی کنید. ';
    return;
  }
  $('#product-detail').hidden = true;
  $('#product-not-found').hidden = false;
}

initialize();
