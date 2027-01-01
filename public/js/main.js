import { assetUrl, escapeHtml, formatDate, formatPrice, initializeCsrf, isDemoMode, request } from './api.js';
import { formatPersianDate, getPersianDateParts, persianDateToIso, persianMonthStart } from './persian-calendar.js';
import { readFavorites, toggleFavorite } from './favorites.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const categories = { hair: 'کوتاهی مو', beard: 'اصلاح ریش', style: 'استایل خاص' };
const productCategories = {
  haircare: 'مراقبت مو',
  styling: 'حالت‌دهنده',
  beard: 'مراقبت ریش',
  tools: 'ابزار',
  accessories: 'اکسسوری',
  other: 'سایر'
};
const returnStatusLabels = {
  requested: 'در انتظار بررسی مدیریت',
  approved: 'در انتظار ارسال محصول برگشتی',
  rejected: 'درخواست رد شد',
  received: 'محصول برگشتی دریافت شد',
  closed: 'درخواست بسته شد'
};
const dayLabels = { sun: 'یکشنبه', mon: 'دوشنبه', tue: 'سه‌شنبه', wed: 'چهارشنبه', thu: 'پنجشنبه', fri: 'جمعه', sat: 'شنبه' };
const cartKey = 'jjcut-cart';
const calendarTimeZone = 'Asia/Tehran';
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
let shopData = null;
let bookingStep = 1;
let selectedSlot = '';
const selectedServices = new Set();
let bookingEnabled = false;
let verifiedBookingPhone = '';
let productCatalog = [];
let visibleProductCount = 12;
const productFilters = { query: '', stock: 'all', category: 'all', favorites: false, sort: 'newest' };
let customerAccount = null;
let accountActivityRequestId = 0;
let accountAppointments = [];
let accountOrders = [];
let guestAppointments = [];
let guestOrders = [];
let guestVerifiedPhone = '';
let reschedulingAppointmentId = '';
let reschedulingGuest = false;
let returningOrderId = '';
let returningGuest = false;
let authMode = 'login';
let visibleMonth;
let slotRequestId = 0;
let toastTimer;
const modalOpeners = new Map();
let lightboxOpener = null;

const toman = (value) => formatPrice(value);
function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => node.classList.remove('is-visible'), 3500);
}
function setMessage(form, message, kind = '') {
  const element = $('.form-message', form);
  element.textContent = message;
  element.className = `form-message${kind ? ` is-${kind}` : ''}`;
}
function openModal(id) {
  const modal = document.getElementById(id);
  if (!modal) return;
  modalOpeners.set(id, document.activeElement);
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  setTimeout(() => $('.dialog-close', modal)?.focus(), 80);
}
function closeModal(modal) {
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  if (!$('.modal-backdrop.is-open')) document.body.classList.remove('modal-open');
  modalOpeners.get(modal.id)?.focus();
  modalOpeners.delete(modal.id);
}
function closeLightbox() {
  const lightbox = $('#lightbox');
  lightbox.classList.remove('is-open');
  lightbox.setAttribute('aria-hidden', 'true');
  if (!$('.modal-backdrop.is-open')) document.body.classList.remove('modal-open');
  lightboxOpener?.focus();
  lightboxOpener = null;
}
function moneyOrQuote(value) { return Number(value) > 0 ? toman(value) : 'قیمت با استعلام'; }

function renderServices(services, canBook = true) {
  const markup = services.length ? services.map((service) => `
    <article class="service-row">
      <div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p></div>
      <span class="service-duration">${new Intl.NumberFormat('fa-IR').format(service.duration)} دقیقه</span>
      <strong class="service-price">${moneyOrQuote(service.price)}</strong>
    </article>`).join('') : `<p class="empty-state">${canBook ? 'خدماتی برای نمایش ثبت نشده است.' : 'فهرست زنده‌ی خدمات در دسترس نیست.'}</p>`;
  $('#service-list').innerHTML = markup;
  $('#booking-services').innerHTML = `${canBook ? '' : '<p class="booking-offline-note" role="status">برای دریافت خدمات و رزرو نوبت، اتصال سرور لازم است.</p>'}${services.length ? services.map((service) => `
    <button class="booking-service-option" type="button" data-service-id="${escapeHtml(service._id)}" aria-pressed="false" ${canBook ? '' : 'disabled'}>
      <span class="service-check" aria-hidden="true"></span>
      <span class="service-option-copy"><strong>${escapeHtml(service.name)}</strong><small>${new Intl.NumberFormat('fa-IR').format(service.duration)} دقیقه</small></span>
      <strong class="service-option-price">${escapeHtml(moneyOrQuote(service.price))}</strong>
    </button>`).join('') : canBook ? '<p class="empty-state">فعلاً خدمتی برای رزرو وجود ندارد.</p>' : ''}`;
  renderBookingSelection();
}

function renderPortfolio(items) {
  const grid = $('#portfolio-grid');
  const visibleItems = items.filter((item) => assetUrl(item.image));
  grid.innerHTML = visibleItems.length ? visibleItems.map((item, index) => `
    <figure class="portfolio-card" data-category="${escapeHtml(item.category)}" style="animation-delay:${Math.min(index, 6) * 55}ms">
      <button class="portfolio-open" type="button" aria-label="نمایش بزرگ‌تر ${escapeHtml(item.title)}"><img src="${escapeHtml(assetUrl(item.image))}" alt="" loading="lazy"></button>
      <figcaption><span>${escapeHtml(item.title)}<small>${escapeHtml(categories[item.category] || 'ILNOIZ /CUT')}</small></span><span aria-hidden="true">↙</span></figcaption>
    </figure>`).join('') : `<p class="empty-state">${items.length ? 'تصاویر نمونه‌کار در دسترس نیستند.' : 'نمونه‌کار واقعی هنوز ثبت نشده است.'}</p>`;
}

function renderProducts(products, reset = true) {
  if (reset) {
    productCatalog = products;
    visibleProductCount = 12;
  }
  shopData = { ...(shopData || {}), products: productCatalog };
  const favorites = readFavorites();
  const query = productFilters.query.trim().toLocaleLowerCase('fa-IR');
  let filteredProducts = productCatalog.filter((product) => {
    const matchesQuery = !query || `${product.name} ${product.description || ''} ${product.specifications || ''}`.toLocaleLowerCase('fa-IR').includes(query);
    const matchesStock = productFilters.stock === 'all'
      || (productFilters.stock === 'available' ? product.stock > 0 : product.stock < 1);
    const matchesCategory = productFilters.category === 'all' || (product.category || 'other') === productFilters.category;
    const matchesFavorites = !productFilters.favorites || favorites.has(product._id);
    return matchesQuery && matchesStock && matchesCategory && matchesFavorites;
  });
  if (productFilters.sort === 'price-asc') filteredProducts = [...filteredProducts].sort((a, b) => a.price - b.price);
  if (productFilters.sort === 'price-desc') filteredProducts = [...filteredProducts].sort((a, b) => b.price - a.price);
  if (productFilters.sort === 'name') filteredProducts = [...filteredProducts].sort((a, b) => a.name.localeCompare(b.name, 'fa'));
  const visibleProducts = filteredProducts.slice(0, visibleProductCount);
  $('#product-grid').innerHTML = visibleProducts.length ? visibleProducts.map((product) => `
    <article class="product-card" data-product-id="${escapeHtml(product._id)}">
      <a class="product-card-main" href="./product.html?id=${encodeURIComponent(product._id)}" aria-label="جزئیات ${escapeHtml(product.name)}">
        <div class="product-visual">${assetUrl(product.image) ? `<img src="${escapeHtml(assetUrl(product.image))}" alt="${escapeHtml(product.name)}" loading="lazy">` : ''}
          <span class="product-stock ${product.stock > 0 ? '' : 'is-unavailable'}">${product.stock > 0 ? 'موجود' : product.price > 0 ? 'ناموجود' : 'به‌زودی'}</span>
          <span class="product-edition">ILNOIZ /CUT <i>STUDIO EDIT</i></span>
          <span class="product-visual-link" aria-hidden="true">↗</span>
        </div>
        <div class="product-info">
          <span class="product-category">${escapeHtml(productCategories[product.category] || productCategories.other)} <i>—</i> ${new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2 }).format(productCatalog.indexOf(product) + 1)}</span>
          <h3>${escapeHtml(product.name)}</h3>
          <p>${escapeHtml(product.description)}</p>
        </div>
      </a>
      <button class="product-favorite" type="button" data-favorite-product="${escapeHtml(product._id)}" aria-pressed="${favorites.has(product._id)}" aria-label="${favorites.has(product._id) ? 'حذف از علاقه‌مندی‌ها' : 'افزودن به علاقه‌مندی‌ها'}">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 8.7c0 4.1-5.1 8-8.1 10.3a1.1 1.1 0 0 1-1.4 0C8.3 16.7 3.2 12.8 3.2 8.7a4.5 4.5 0 0 1 8.8-1.2 4.5 4.5 0 0 1 8.8 1.2Z"/></svg>
      </button>
      <div class="product-bottom"><strong class="product-price">${moneyOrQuote(product.price)}</strong>
        <button class="product-add" type="button" data-add-product="${escapeHtml(product._id)}" aria-label="${product.stock > 0 && product.price > 0 ? `افزودن ${escapeHtml(product.name)} به سبد` : `محصول ${escapeHtml(product.name)} در حال حاضر موجود نیست`}" ${product.stock < 1 || product.price < 1 ? 'disabled' : ''}>
          <span>${product.stock > 0 ? 'افزودن' : 'ناموجود'}</span><b aria-hidden="true">${product.stock > 0 ? '+' : '−'}</b>
        </button>
      </div>
    </article>`).join('') : '<div class="empty-state">محصولی برای نمایش وجود ندارد.</div>';
  const note = $('#catalog-note');
  note.hidden = true;
  note.textContent = '';
  const more = $('#product-more');
  more.hidden = visibleProductCount >= filteredProducts.length;
  more.textContent = `نمایش ${new Intl.NumberFormat('fa-IR').format(Math.min(12, filteredProducts.length - visibleProductCount))} محصول دیگر ↓`;
  $('#product-favorites-filter').setAttribute('aria-pressed', String(productFilters.favorites));
  $('#product-favorites-filter').textContent = productFilters.favorites ? 'نمایش همه‌ی محصولات ♡' : 'علاقه‌مندی‌ها ♡';
}

function renderReviews(reviews) {
  $('#review-grid').innerHTML = reviews.length ? reviews.slice(0, 20).map((review) => `
    <article class="review-card"><div class="review-stars" aria-label="${review.rating} از ۵ ستاره">${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</div>
      <blockquote>«${escapeHtml(review.text)}»</blockquote><div class="review-author">${assetUrl(review.avatar) ? `<img src="${escapeHtml(assetUrl(review.avatar))}" alt="" loading="lazy">` : `<span class="review-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><circle cx="12" cy="8" r="3.5"></circle><path d="M4.5 20a7.5 7.5 0 0 1 15 0"></path></svg></span>`}<span>${escapeHtml(review.name)}</span></div></article>`).join('') :
    '<div class="review-empty">اولین تجربه‌تان را با ما به اشتراک بگذارید.</div>';
}

function showPublicLoadFailure() {
  const message = 'اطلاعات زنده در دسترس نیست؛ لطفاً بعداً دوباره تلاش کنید.';
  bookingEnabled = false;
  shopData = null;
  renderServices([], false);
  renderPortfolio([]);
  renderProducts([]);
  renderReviews([]);
  $('.status-value', $('#hero-status')).textContent = 'وضعیت نامشخص';
  $('.status-hours', $('#hero-status')).textContent = message;
  $('#footer-hours').innerHTML = `<span role="status">${escapeHtml(message)}</span>`;
  $('#footer-phone').hidden = true;
  $('#footer-address').hidden = true;
  $('#footer-map').hidden = true;
  $('#social-links').innerHTML = `<span role="status">${escapeHtml(message)}</span>`;
  toast(message);
}

function renderShop(shop, status) {
  shopData = { ...(shopData || {}), shop };
  updateBusinessStructuredData(shop);
  const statusCard = $('#hero-status');
  statusCard.classList.toggle('is-open', status.isOpen);
  $('.status-value', statusCard).textContent = status.manualStatus === 'closed'
    ? 'امروز تعطیل هستیم' : status.isOpen ? 'باز هستیم' : 'بسته هستیم';
  $('.status-hours', statusCard).textContent = status.isOpen
    ? `امروز تا ${status.closesAt || 'پایان ساعت کاری'}`
    : status.nextOpen ? `بازگشایی ${formatDate(status.nextOpen, { weekday: 'long', hour: '2-digit', minute: '2-digit' }, shop.timezone)}`
      : 'ساعت کاری ثبت نشده';
  const phone = shop.phone || '';
  $('#footer-phone').textContent = phone;
  $('#footer-phone').href = `tel:${phone.replace(/[^\d+]/g, '')}`;
  $('#footer-phone').hidden = !phone;
  const address = shop.address || '';
  $('#footer-address').textContent = address;
  $('#footer-address').hidden = !address;
  const instagramValue = shop.instagram || '';
  const instagramUsername = (instagramValue.match(/instagram\.com\/([^/?#]+)/i)?.[1] || instagramValue).replace(/^@/, '');
  const instagramUrl = instagramValue
    ? /^https?:\/\//i.test(instagramValue)
      ? safeExternal(instagramValue)
      : `https://www.instagram.com/${encodeURIComponent(instagramUsername)}/`
    : '';
  $('#footer-instagram').href = instagramUrl;
  $('#footer-instagram').textContent = instagramValue ? `اینستاگرام: @${instagramUsername} ↗` : '';
  $('#footer-instagram').hidden = !instagramValue;
  const map = $('#footer-map');
  if (shop.mapUrl) { map.href = shop.mapUrl; map.hidden = false; }
  const socialLinks = [
    ['instagram', 'IG', 'اینستاگرام', instagramUrl],
    ['telegram', 'TG', 'تلگرام', shop.telegram],
    ['youtube', 'YT', 'یوتیوب', shop.youtube]
  ].filter(([, , , url]) => url).map(([, label, title, url]) =>
    `<a href="${escapeHtml(safeExternal(url))}" target="_blank" rel="noopener noreferrer" aria-label="${title} ILNOIZ /CUT">${label}</a>`);
  $('#social-links').innerHTML = socialLinks.length ? socialLinks.join('') : '<span class="field-hint">شبکه اجتماعی ثبت نشده</span>';
  const hoursEntries = Object.entries(shop.hours || {});
  $('#footer-hours').innerHTML = hoursEntries.length ? hoursEntries.map(([day, hours]) => {
    const intervals = Array.isArray(hours) ? hours : hours?.open ? [hours] : [];
    return `<span>${dayLabels[day] || day} <b dir="ltr">${intervals.map(({ open, close }) => `${escapeHtml(open)} — ${escapeHtml(close)}`).join(' · ') || 'تعطیل'}</b></span>`;
  }).join('')
    : '<span>ساعت کاری در پنل مدیریت تکمیل می‌شود</span>';
}

function updateBusinessStructuredData(shop) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BarberShop',
    name: shop.name || 'ILNOIZ /CUT',
    description: 'آرایشگاه مردانه',
    url: 'https://zink-963.github.io/ilnoizcut/',
    logo: 'https://zink-963.github.io/ilnoizcut/images/ilnoiz-favicon.png',
    image: 'https://zink-963.github.io/ilnoizcut/images/ilnoiz-logo.png'
  };
  if (shop.phone) schema.telephone = shop.phone;
  if (shop.address) schema.address = { '@type': 'PostalAddress', streetAddress: shop.address };
  if (shop.mapUrl) schema.hasMap = shop.mapUrl;
  const profiles = [shop.instagram, shop.telegram, shop.youtube].filter((url) => /^https?:\/\//i.test(url || ''));
  if (profiles.length) schema.sameAs = profiles;
  const weekdays = { sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' };
  const openingHours = Object.entries(shop.hours || {}).flatMap(([day, value]) => {
    const intervals = Array.isArray(value) ? value : value?.open ? [value] : [];
    return intervals.filter(({ open, close }) => open && close).map(({ open, close }) => ({
      '@type': 'OpeningHoursSpecification', dayOfWeek: weekdays[day], opens: open, closes: close
    }));
  }).filter((interval) => interval.dayOfWeek);
  if (shop.scheduleConfigured && openingHours.length) schema.openingHoursSpecification = openingHours;
  $('script[type="application/ld+json"]').textContent = JSON.stringify(schema);
}

function safeExternal(url) {
  try {
    const parsed = new URL(url, location.origin);
    return ['https:', 'http:'].includes(parsed.protocol) ? parsed.href : '#';
  } catch { return '#'; }
}

function readCart() {
  try {
    const value = JSON.parse(localStorage.getItem(cartKey) || '[]');
    return Array.isArray(value) ? value.filter((item) => item && typeof item.id === 'string') : [];
  } catch { return []; }
}
function saveCart(cart) {
  localStorage.setItem(cartKey, JSON.stringify(cart));
  renderCart();
}
function renderCart() {
  const cart = readCart();
  const products = shopData?.products || [];
  const resolvedCart = cart.filter((entry) => products.some((product) => product._id === entry.id));
  let total = 0;
  $('#cart-items').innerHTML = cart.length ? cart.map((entry) => {
    const product = products.find((item) => item._id === entry.id);
    if (!product) return '';
    total += product.price * entry.quantity;
    return `<article class="cart-item">${assetUrl(product.image) ? `<img src="${escapeHtml(assetUrl(product.image))}" alt="">` : '<span></span>'}
      <div><h3>${escapeHtml(product.name)}</h3><small>${toman(product.price)}</small></div>
      <div class="quantity-control"><button type="button" data-quantity="-1" data-id="${escapeHtml(entry.id)}" aria-label="کم کردن تعداد">−</button><span>${new Intl.NumberFormat('fa-IR').format(entry.quantity)}</span><button type="button" data-quantity="1" data-id="${escapeHtml(entry.id)}" aria-label="زیاد کردن تعداد">+</button></div>
    </article>`;
  }).join('') : '<p class="empty-state">سبد خرید شما خالی است.</p>';
  const shippingConfigured = Boolean(shopData?.shop?.shippingConfigured)
    && Number.isSafeInteger(shopData?.shop?.shippingFee)
    && shopData.shop.shippingFee >= 0;
  $('#cart-subtotal').textContent = toman(total);
  $('#cart-shipping-fee').textContent = shippingConfigured
    ? shopData.shop.shippingFee === 0 ? 'رایگان' : toman(shopData.shop.shippingFee)
    : 'تنظیم نشده';
  $('#cart-total').textContent = cart.length
    ? shippingConfigured ? toman(total + shopData.shop.shippingFee) : 'پس از تعیین هزینه ارسال'
    : '—';
  const phone = shopData?.shop?.phone || '';
  $('#cart-contact').href = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '#contact';
  const configured = shippingConfigured && resolvedCart.length === cart.length
    && cart.every((entry) => {
      const product = products.find((item) => item._id === entry.id);
      return product && product.price > 0 && product.stock >= entry.quantity;
    });
  $('#cart-note').textContent = cart.length && !shippingConfigured
    ? 'روش و هزینه‌ی ارسال هنوز در تنظیمات فروشگاه ثبت نشده است؛ پرداخت تا تکمیل اطلاعات غیرفعال می‌ماند.'
    : cart.length && !configured
      ? 'برای پرداخت، موجودی و قیمت محصولات باید در پنل مدیریت تکمیل شود.'
      : isDemoMode
        ? 'این یک سفارش کاملاً آزمایشی است؛ هیچ پرداخت یا ارسال واقعی انجام نمی‌شود.'
        : `${shopData?.shop?.shippingPolicy || ''} پرداخت پس از تأیید موجودی از طریق درگاه امن زرین‌پال انجام می‌شود.`;
  $('#cart-checkout-form').hidden = !cart.length || !configured;
  $('button[type="submit"]', $('#cart-checkout-form')).textContent = isDemoMode ? 'ثبت سفارش آزمایشی' : 'پرداخت امن با زرین‌پال';
  if (customerAccount) {
    $('#checkout-name').value = customerAccount.name;
    $('#checkout-phone').value = customerAccount.phone;
  }
}

function setBookingStep(step) {
  bookingStep = step;
  const rescheduling = Boolean(reschedulingAppointmentId);
  $$('.step').forEach((item, index) => {
    item.classList.toggle('is-current', index + 1 === step);
    if (index + 1 === step) item.setAttribute('aria-current', 'step');
    else item.removeAttribute('aria-current');
  });
  $('.booking-steps').hidden = rescheduling;
  $('#booking-reschedule-note').hidden = !rescheduling;
  $('.booking-service-fieldset').hidden = step !== 1 || rescheduling;
  $('#booking-selection-total').hidden = step === 1 && !rescheduling;
  $('#persian-calendar').hidden = step !== 1;
  $('#selected-date').hidden = step < 2;
  $('.slot-fieldset').hidden = step === 1;
  $('.booking-customer').hidden = step !== 3 || rescheduling;
  $('.booking-phone-verification').hidden = step !== 4 || rescheduling;
  $('#customer-name').required = step === 3 && !rescheduling;
  $('#customer-phone').required = step === 3 && !rescheduling;
  $('#booking-otp').required = step === 4 && !rescheduling;
  $('[data-booking-back]').hidden = step <= 1;
  if (step === 2) $('[data-booking-back]').textContent = 'ویرایش خدمات و تاریخ';
  if (step === 3) $('[data-booking-back]').textContent = 'تغییر زمان نوبت';
  if (step === 4) $('[data-booking-back]').textContent = 'ویرایش اطلاعات تماس';
  $('#booking-form button[type="submit"]').innerHTML = rescheduling ? 'تأیید زمان جدید <span>←</span>'
    : step === 4 ? 'ثبت درخواست نوبت <span>←</span>'
    : step === 3 ? 'تأیید شماره با پیامک <span>←</span>'
      : step === 2 ? 'ادامه و ثبت اطلاعات <span>←</span>' : 'بررسی زمان‌های آزاد <span>←</span>';
}
function renderBookingSelection() {
  const selected = [...selectedServices];
  $$('.booking-service-option').forEach((button) => {
    const active = selectedServices.has(button.dataset.serviceId);
    button.setAttribute('aria-pressed', String(active));
    button.classList.toggle('is-selected', active);
  });
  const services = selected.map((id) => shopData?.services.find((service) => service._id === id)).filter(Boolean);
  const total = services.reduce((sum, service) => sum + Number(service.price || 0), 0);
  $('#booking-selection-total').textContent = services.length
    ? `جمع خدمات: ${services.every((service) => service.price > 0) ? toman(total) : 'مبلغ نهایی با استعلام'}`
    : 'خدمتی انتخاب نشده';
}
function renderCalendar() {
  const parts = getPersianDateParts(visibleMonth);
  $('#calendar-month').textContent = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric', month: 'long', timeZone: calendarTimeZone
  }).format(visibleMonth);
  $('#calendar-weekdays').innerHTML = weekDays.map((day) => `<span>${day}</span>`).join('');
  const firstDay = persianMonthStart(parts.year, parts.month);
  const firstWeekday = (firstDay.getUTCDay() + 1) % 7;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: calendarTimeZone }).format(new Date());
  const cells = Array.from({ length: firstWeekday }, () => '<span class="calendar-empty" aria-hidden="true"></span>');
  for (let day = 1; day <= 31; day += 1) {
    const candidate = new Date(firstDay.getTime() + (day - 1) * 86400000);
    const candidateParts = getPersianDateParts(candidate);
    if (candidateParts.year !== parts.year || candidateParts.month !== parts.month) break;
    const isoDate = persianDateToIso(parts.year, parts.month, day);
    const active = $('#booking-date').value === isoDate;
    const disabled = isoDate < today;
    const accessibleDate = formatPersianDate(isoDate, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    cells.push(`<button type="button" class="calendar-day${active ? ' is-selected' : ''}" data-date="${isoDate}" aria-label="${accessibleDate}" aria-pressed="${active}" ${disabled ? 'disabled' : ''}>${new Intl.NumberFormat('fa-IR').format(day)}</button>`);
  }
  $('#calendar-days').innerHTML = cells.join('');
}
function renderSelectedDate() {
  const date = $('#booking-date').value;
  $('#selected-date').textContent = date ? `تاریخ انتخاب‌شده: ${formatPersianDate(date)}` : 'ابتدا یک تاریخ شمسی انتخاب کنید.';
}
async function loadSlots() {
  const requestId = ++slotRequestId;
  selectedSlot = '';
  $('#booking-form [name="startsAt"]').value = '';
  const date = $('#booking-date').value;
  const serviceIds = [...selectedServices];
  const container = $('#time-slots');
  if (!serviceIds.length || !date) { container.innerHTML = '<span class="field-hint">خدمت‌ها و تاریخ را انتخاب کنید.</span>'; return false; }
  if (!bookingEnabled || serviceIds.some((id) => !/^[a-f\d]{24}$/i.test(id))) {
    container.innerHTML = '<span class="form-message is-error">برای بررسی زمان واقعی، سرور رزرو و فهرست خدمات فعال لازم است.</span>';
    return false;
  }
  container.innerHTML = '<span class="field-hint">در حال بررسی زمان‌های آزاد…</span>';
  try {
    const params = new URLSearchParams({ serviceIds: serviceIds.join(','), date });
    const data = await request(`/api/availability?${params}`);
    if (requestId !== slotRequestId) return false;
    container.innerHTML = data.slots.length ? data.slots.map((slot) => {
      const time = new Intl.DateTimeFormat('fa-IR', { hour: '2-digit', minute: '2-digit', timeZone: shopData?.shop?.timezone || calendarTimeZone }).format(new Date(slot));
      return `<button type="button" class="time-slot" data-slot="${escapeHtml(slot)}">${time}</button>`;
    }).join('') : '<span class="field-hint">برای این روز زمان آزادی وجود ندارد.</span>';
    return true;
  } catch (error) {
    if (requestId === slotRequestId) container.innerHTML = `<span class="form-message is-error">${escapeHtml(error.message)}</span>`;
    return false;
  }
}

function renderAccount() {
  const authenticated = Boolean(customerAccount);
  $('#account-guest').hidden = authenticated;
  $('#account-profile').hidden = !authenticated;
  accountActivityRequestId += 1;
  if (authenticated) {
    $('#account-user-name').textContent = customerAccount.name;
    $('#account-user-phone').textContent = customerAccount.phone;
    $('.account-label', $('[data-account-open]')).textContent = 'حساب من';
    $('#checkout-name').value = customerAccount.name;
    $('#checkout-phone').value = customerAccount.phone;
    void loadAccountActivity();
  } else {
    $('.account-label', $('[data-account-open]')).textContent = 'حساب کاربری';
    $('#account-activity').innerHTML = '';
    accountAppointments = [];
    accountOrders = [];
    guestVerifiedPhone = '';
    guestAppointments = [];
    guestOrders = [];
    $('#guest-appointment-list').innerHTML = '';
  }
}

function renderAccountActivity({ appointments, orders }) {
  accountAppointments = appointments;
  accountOrders = orders;
  const appointmentMarkup = appointmentHistoryMarkup(appointments, 'نوبتی به حساب شما پیوند نخورده است.');
  const orderMarkup = orderHistoryMarkup(orders, 'سفارشی ثبت نشده است.');
  $('#account-activity').innerHTML = `<h3>نوبت‌های من</h3>${appointmentMarkup}<h3>سفارش‌های من</h3>${orderMarkup}`;
}

function appointmentHistoryMarkup(appointments, emptyMessage) {
  const appointmentLabels = { pending: 'در انتظار تأیید', approved: 'تأیید شده', cancelled: 'لغو شده', completed: 'انجام شده' };
  return appointments.length ? appointments.map((appointment) => {
    const canCancel = ['pending', 'approved'].includes(appointment.status)
      && new Date(appointment.startsAt).getTime() > Date.now();
    const canReschedule = canCancel && appointment.serviceItems?.length;
    return `<article class="account-history-item">
      <div><strong>${escapeHtml(appointment.serviceName)}</strong><small>${formatDate(appointment.startsAt, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }, shopData?.shop?.timezone)}</small></div>
      <span>${escapeHtml(appointmentLabels[appointment.status] || 'نامشخص')}</span>
      ${canReschedule ? `<button type="button" class="action-button" data-reschedule-appointment="${escapeHtml(appointment._id)}">تغییر زمان</button>` : ''}
      ${canCancel ? `<button type="button" class="action-button danger" data-cancel-appointment="${escapeHtml(appointment._id)}">لغو نوبت</button>` : ''}
    </article>`;
  }).join('') : `<p class="field-hint">${escapeHtml(emptyMessage)}</p>`;
}

function renderGuestAppointments() {
  const appointmentMarkup = appointmentHistoryMarkup(guestAppointments, 'برای این شماره نوبتی ثبت نشده است.');
  const orderMarkup = orderHistoryMarkup(guestOrders, 'سفارشی برای این شماره ثبت نشده است.');
  $('#guest-appointment-list').innerHTML = `<h3>نوبت‌های این شماره</h3>${appointmentMarkup}<h3>سفارش‌های این شماره</h3>${orderMarkup}`;
}

async function loadGuestAppointments() {
  const phone = guestVerifiedPhone;
  const container = $('#guest-appointment-list');
  container.innerHTML = '<p class="field-hint">در حال دریافت سوابق…</p>';
  try {
    const result = await request('/api/guest/appointments');
    if (phone === guestVerifiedPhone) {
      guestAppointments = result.appointments;
      guestOrders = result.orders;
      renderGuestAppointments();
    }
  } catch (error) {
    if (phone === guestVerifiedPhone) {
      container.innerHTML = `<p class="form-message is-error" role="status">${escapeHtml(error.message)}</p>`;
    }
  }
}

function orderHistoryMarkup(orders, emptyMessage) {
  const orderLabels = {
    payment_pending: 'در انتظار پرداخت',
    paid: 'پرداخت‌شده',
    fulfilled: 'تحویل‌شده',
    payment_failed: 'پرداخت ناموفق',
    expired: 'مهلت پرداخت تمام‌شده'
  };
  const eligible = new Set(['paid', 'fulfilled']);
  const returnsConfigured = Boolean(shopData?.shop?.returnsPolicy?.trim());
  return orders.length ? orders.map((order) => {
    const returnMarkup = order.returnRequest
      ? `<small class="return-request-status">مرجوعی: ${escapeHtml(returnStatusLabels[order.returnRequest.status] || 'نامشخص')}</small>`
      : eligible.has(order.status) && returnsConfigured
        ? `<button type="button" class="action-button" data-request-return="${escapeHtml(order._id)}">درخواست مرجوعی</button>`
        : eligible.has(order.status)
          ? '<small class="return-request-status">تا ثبت سیاست واقعی، درخواست مرجوعی غیرفعال است.</small>'
          : '';
    return `<article class="account-history-item">
      <div><strong>${order.items.map((item) => escapeHtml(item.name)).join('، ')}</strong><small>${formatDate(order.createdAt, { year: 'numeric', month: 'long', day: 'numeric' })}</small></div>
      <span>${escapeHtml(orderLabels[order.status] || 'نامشخص')}</span>
      <strong>${toman(order.totalPrice)}</strong>
      ${returnMarkup}
    </article>`;
  }).join('') : `<p class="field-hint">${escapeHtml(emptyMessage)}</p>`;
}

async function loadAccountActivity() {
  const requestId = ++accountActivityRequestId;
  const accountId = customerAccount?.id;
  const container = $('#account-activity');
  container.innerHTML = '<p class="field-hint">در حال دریافت سوابق…</p>';
  try {
    const activity = await request('/api/account/activity');
    if (requestId === accountActivityRequestId && customerAccount?.id === accountId) {
      renderAccountActivity(activity);
    }
  } catch (error) {
    if (requestId === accountActivityRequestId && customerAccount?.id === accountId) {
      container.innerHTML = `<p class="form-message is-error" role="status">${escapeHtml(error.message)}</p>`;
    }
  }
}

function setAuthMode(mode) {
  authMode = mode;
  $('.account-name-field').hidden = mode !== 'register';
  $('#account-name').required = mode === 'register';
  $('#account-password').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  $('[data-auth-mode="login"]').classList.toggle('is-selected', mode === 'login');
  $('[data-auth-mode="register"]').classList.toggle('is-selected', mode === 'register');
  $('button[type="submit"]', $('#account-form')).textContent = mode === 'register' ? 'ساخت حساب کاربری' : 'ورود';
  setMessage($('#account-form'), '');
}

function normalizeDigits(value) {
  return value.replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function beginAppointmentReschedule(appointment, guest) {
  reschedulingAppointmentId = appointment._id;
  reschedulingGuest = guest;
  selectedServices.clear();
  appointment.serviceItems.forEach((item) => selectedServices.add(String(item.service)));
  renderBookingSelection();
  $('#booking-form').reset();
  $('#customer-name').value = guest ? appointment.customerName : customerAccount.name;
  $('#customer-phone').value = guest ? appointment.phone : customerAccount.phone;
  $('#booking-date').value = '';
  $('#booking-form [name="startsAt"]').value = '';
  selectedSlot = '';
  const today = getPersianDateParts(new Date());
  visibleMonth = persianMonthStart(today.year, today.month);
  $('#booking-reschedule-note').textContent = `انتخاب زمان جدید برای ${appointment.serviceName}`;
  setBookingStep(1);
  setMessage($('#booking-form'), '');
  renderCalendar();
  renderSelectedDate();
  $('#time-slots').innerHTML = '<span class="field-hint">ابتدا یک تاریخ جدید انتخاب کنید.</span>';
  openModal('booking-modal');
}

function beginReturnRequest(order, guest) {
  returningOrderId = order._id;
  returningGuest = guest;
  $('#return-policy-copy').textContent = shopData?.shop?.returnsPolicy || '';
  $('#return-order-summary').textContent = `سفارش ${order.items.map((item) => item.name).join('، ')} · ${toman(order.totalPrice)}`;
  const form = $('#return-request-form');
  form.reset();
  setMessage(form, '');
  openModal('return-modal');
}

async function handleAppointmentHistoryAction(event, guest) {
  const returnButton = event.target.closest('[data-request-return]');
  if (returnButton) {
    const orders = guest ? guestOrders : accountOrders;
    const order = orders.find((item) => item._id === returnButton.dataset.requestReturn);
    if (order) beginReturnRequest(order, guest);
    return;
  }
  const appointments = guest ? guestAppointments : accountAppointments;
  const reschedule = event.target.closest('[data-reschedule-appointment]');
  if (reschedule) {
    const appointment = appointments.find((item) => item._id === reschedule.dataset.rescheduleAppointment);
    if (appointment) beginAppointmentReschedule(appointment, guest);
    return;
  }
  const button = event.target.closest('[data-cancel-appointment]');
  if (!button || !window.confirm('این نوبت لغو شود؟')) return;
  button.disabled = true;
  try {
    const prefix = guest ? '/api/guest' : '/api/account';
    const result = await request(`${prefix}/appointments/${encodeURIComponent(button.dataset.cancelAppointment)}/cancel`, { method: 'PATCH' });
    toast(result.message);
    if (guest) await loadGuestAppointments();
    else await loadAccountActivity();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

function bindEvents() {
  const header = $('.site-header');
  const progress = $('.dock-progress');
  const headerProgress = $('.header-progress');
  const progressFill = $('.dock-progress-fill');
  const headerProgressFill = $('.header-progress-fill');
  const navigationTargets = $$('.main-nav a, .dock-link');
  const mainNavigationIds = new Set($$('.main-nav a').map((link) => link.hash.slice(1)));
  const dockNavigationIds = new Set($$('.dock-link').map((link) => link.dataset.dockTarget));
  let scrollFrame = 0;
  const updateScrollState = () => {
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const percentage = Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100));
    header.classList.toggle('is-scrolled', window.scrollY > 24);
    progress?.setAttribute('aria-valuenow', String(Math.round(percentage)));
    headerProgress?.setAttribute('aria-valuenow', String(Math.round(percentage)));
    if (progressFill) progressFill.style.width = `${percentage.toFixed(2)}%`;
    if (headerProgressFill) headerProgressFill.style.width = `${percentage.toFixed(2)}%`;

    const sections = $$('main section[id], footer[id]').filter((section) => mainNavigationIds.has(section.id));
    const activeLine = header.getBoundingClientRect().bottom + 32;
    let activeSection = 'top';
    for (const section of sections) {
      if (section.getBoundingClientRect().top <= activeLine) {
        activeSection = section.id;
      }
    }
    if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2) {
      activeSection = sections[sections.length - 1]?.id || activeSection;
    }
    const dockSection = activeSection === 'top' || dockNavigationIds.has(activeSection)
      ? activeSection
      : '';
    navigationTargets.forEach((link) => {
      const targetSection = link.classList.contains('dock-link') ? dockSection : activeSection;
      const active = link.hash === `#${targetSection}`;
      link.classList.toggle('active', active);
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    scrollFrame = 0;
  };
  const scheduleScrollState = () => {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(updateScrollState);
  };
  window.addEventListener('scroll', scheduleScrollState, { passive: true });
  window.addEventListener('resize', scheduleScrollState, { passive: true });
  window.addEventListener('hashchange', scheduleScrollState);
  window.addEventListener('pageshow', scheduleScrollState);
  scheduleScrollState();

  const menuToggle = $('.menu-toggle');
  const mainNav = $('.main-nav');
  const setMenuExpanded = (expanded) => {
    menuToggle.setAttribute('aria-expanded', String(expanded));
    menuToggle.setAttribute('aria-label', expanded ? 'بستن منو' : 'باز کردن منو');
    mainNav.classList.toggle('is-open', expanded);
  };
  setBookingStep(1);
  menuToggle.addEventListener('click', () => {
    const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
    setMenuExpanded(!expanded);
  });
  $$('.main-nav a').forEach((link) => link.addEventListener('click', () => {
    setMenuExpanded(false);
  }));
  $$('.mobile-account').forEach((button) => button.addEventListener('click', () => {
    setMenuExpanded(false);
  }));
  document.addEventListener('click', (event) => {
    if (!header.contains(event.target)) setMenuExpanded(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setMenuExpanded(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 1080) setMenuExpanded(false);
  }, { passive: true });
  $$('.dock-link').forEach((link) => link.addEventListener('click', () => {
    scheduleScrollState();
  }));
  $$('[data-booking-open]').forEach((button) => button.addEventListener('click', () => {
    reschedulingAppointmentId = '';
    reschedulingGuest = false;
    setBookingStep(1);
    setMessage($('#booking-form'), '');
    if (customerAccount) {
      $('#customer-name').value = customerAccount.name;
      $('#customer-phone').value = customerAccount.phone;
    }
    renderCalendar();
    openModal('booking-modal');
  }));
  $$('[data-review-open]').forEach((button) => button.addEventListener('click', () => openModal('review-modal')));
  $$('[data-account-open]').forEach((button) => button.addEventListener('click', () => {
    setAuthMode('login');
    openModal('account-modal');
  }));
  $$('[data-auth-mode]').forEach((button) => button.addEventListener('click', () => setAuthMode(button.dataset.authMode)));
  $('#product-more').addEventListener('click', () => {
    visibleProductCount = Math.min(productCatalog.length, visibleProductCount + 12);
    renderProducts(productCatalog, false);
  });
  $$('[data-cart-open]').forEach((button) => button.addEventListener('click', () => { renderCart(); openModal('cart-modal'); }));
  $$('[data-close]').forEach((button) => button.addEventListener('click', () => closeModal(button.closest('.modal-backdrop'))));
  $$('.modal-backdrop').forEach((modal) => modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal(modal);
  }));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      $$('.modal-backdrop.is-open').forEach(closeModal);
      closeLightbox();
      setMenuExpanded(false);
      return;
    }
    if (event.key === 'Tab') {
      const modal = $('.modal-backdrop.is-open') || $('#lightbox.is-open');
      if (!modal) return;
      const focusable = $$('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])', modal)
        .filter((node) => !node.hidden && node.getAttribute('aria-hidden') !== 'true' && node.getClientRects().length);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  $$('.filter-chip').forEach((button) => button.addEventListener('click', () => {
    $$('.filter-chip').forEach((chip) => {
      chip.classList.toggle('is-selected', chip === button);
      chip.setAttribute('aria-pressed', String(chip === button));
    });
    $$('.portfolio-card').forEach((card) => { card.hidden = button.dataset.filter !== 'all' && card.dataset.category !== button.dataset.filter; });
  }));
  $('#portfolio-grid').addEventListener('click', (event) => {
    const button = event.target.closest('.portfolio-open');
    const card = button?.closest('.portfolio-card');
    if (!card) return;
    const lightbox = $('#lightbox');
    lightboxOpener = button;
    $('img', lightbox).src = $('img', button).src;
    $('img', lightbox).alt = card.querySelector('figcaption span').textContent;
    $('p', lightbox).textContent = $('figcaption span', card).textContent;
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    $('.lightbox-close', lightbox).focus();
  });
  $('#lightbox').addEventListener('click', (event) => {
    if (event.target === $('#lightbox') || event.target.closest('.lightbox-close')) {
      closeLightbox();
    }
  });

  $('#account-activity').addEventListener('click', (event) => { void handleAppointmentHistoryAction(event, false); });
  $('#guest-appointment-list').addEventListener('click', (event) => { void handleAppointmentHistoryAction(event, true); });

  $('#guest-booking-phone').addEventListener('input', () => {
    if (guestVerifiedPhone && $('#guest-booking-phone').value.trim() !== guestVerifiedPhone) {
      guestVerifiedPhone = '';
      guestAppointments = [];
      guestOrders = [];
      $('#guest-appointment-list').innerHTML = '';
      setMessage($('#guest-booking-verify'), '');
    }
  });
  $('#request-guest-booking-code').addEventListener('click', async () => {
    const form = $('#guest-booking-verify');
    const phone = $('#guest-booking-phone').value.trim();
    const button = $('#request-guest-booking-code');
    if (!phone || !$('#guest-booking-phone').checkValidity()) {
      $('#guest-booking-phone').focus();
      return setMessage(form, 'شماره موبایل معتبر وارد کنید.', 'error');
    }
    button.disabled = true;
    setMessage(form, 'در حال ارسال کد تأیید…');
    try {
      const result = await request('/api/booking/otp/request', { method: 'POST', body: JSON.stringify({ phone }) });
      guestVerifiedPhone = '';
      guestAppointments = [];
      $('#guest-appointment-list').innerHTML = '';
      setMessage(form, result.message, 'success');
      $('#guest-booking-otp').focus();
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#verify-guest-booking-code').addEventListener('click', async () => {
    const form = $('#guest-booking-verify');
    const button = $('#verify-guest-booking-code');
    const phone = $('#guest-booking-phone').value.trim();
    const code = normalizeDigits($('#guest-booking-otp').value.trim());
    if (!phone || !$('#guest-booking-phone').checkValidity()) {
      $('#guest-booking-phone').focus();
      return setMessage(form, 'شماره موبایل معتبر وارد کنید.', 'error');
    }
    if (!/^\d{6}$/.test(code)) {
      $('#guest-booking-otp').focus();
      return setMessage(form, 'کد شش‌رقمی پیامک‌شده را وارد کنید.', 'error');
    }
    button.disabled = true;
    setMessage(form, 'در حال تأیید شماره…');
    try {
      const result = await request('/api/booking/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code }) });
      guestVerifiedPhone = phone;
      setMessage(form, result.message, 'success');
      await loadGuestAppointments();
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });

  $('#product-search').addEventListener('input', (event) => {
    productFilters.query = event.target.value;
    visibleProductCount = 12;
    renderProducts(productCatalog, false);
  });
  $('#product-stock-filter').addEventListener('change', (event) => {
    productFilters.stock = event.target.value;
    visibleProductCount = 12;
    renderProducts(productCatalog, false);
  });
  $('#product-category-filter').addEventListener('change', (event) => {
    productFilters.category = event.target.value;
    visibleProductCount = 12;
    renderProducts(productCatalog, false);
  });
  $('#product-favorites-filter').addEventListener('click', () => {
    productFilters.favorites = !productFilters.favorites;
    visibleProductCount = 12;
    renderProducts(productCatalog, false);
  });
  $('#product-sort').addEventListener('change', (event) => {
    productFilters.sort = event.target.value;
    visibleProductCount = 12;
    renderProducts(productCatalog, false);
  });

  $('#product-grid').addEventListener('click', (event) => {
    const favoriteButton = event.target.closest('[data-favorite-product]');
    if (favoriteButton) {
      if (toggleFavorite(favoriteButton.dataset.favoriteProduct) === null) {
        toast('ذخیره‌ی علاقه‌مندی‌ها در این مرورگر ممکن نشد.');
        return;
      }
      renderProducts(productCatalog, false);
      return;
    }
    const button = event.target.closest('[data-add-product]');
    if (!button) {
      const card = event.target.closest('.product-card');
      if (card && !event.target.closest('a')) {
        location.assign(`./product.html?id=${encodeURIComponent(card.dataset.productId)}`);
      }
      return;
    }
    if (button.disabled) {
      const card = button.closest('.product-card');
      location.assign(`./product.html?id=${encodeURIComponent(card.dataset.productId)}`);
      return;
    }
    const product = shopData.products.find((item) => item._id === button.dataset.addProduct);
    if (!product || product.stock < 1) return;
    const cart = readCart();
    const item = cart.find((entry) => entry.id === product._id);
    if (item) item.quantity = Math.min(product.stock, item.quantity + 1);
    else cart.push({ id: product._id, quantity: 1 });
    saveCart(cart);
    toast('محصول به سبد خرید اضافه شد.');
  });
  $('#cart-items').addEventListener('click', (event) => {
    const button = event.target.closest('[data-quantity]');
    if (!button) return;
    const cart = readCart();
    const item = cart.find((entry) => entry.id === button.dataset.id);
    const product = shopData.products.find((entry) => entry._id === button.dataset.id);
    if (item && product) {
      item.quantity = Math.min(product.stock, item.quantity + Number(button.dataset.quantity));
      saveCart(cart.filter((entry) => entry.quantity > 0));
    }
  });
  $('#account-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    setMessage(form, authMode === 'register' ? 'در حال ساخت حساب…' : 'در حال ورود…');
    try {
      const data = await request(`/api/auth/${authMode}`, {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      customerAccount = data.user;
      renderAccount();
      form.reset();
      toast(data.message || 'با موفقیت وارد حساب شدید.');
      setTimeout(() => closeModal($('#account-modal')), 900);
    } catch (error) {
      setMessage(form, error.message, 'error');
    } finally { button.disabled = false; }
  });
  $('#request-password-reset-code').addEventListener('click', async () => {
    const form = $('#password-reset-form');
    const phoneInput = $('#password-reset-phone');
    const button = $('#request-password-reset-code');
    if (!phoneInput.value.trim() || !phoneInput.checkValidity()) {
      phoneInput.focus();
      return setMessage(form, 'شماره موبایل معتبر وارد کنید.', 'error');
    }
    button.disabled = true;
    setMessage(form, 'در حال ارسال کد بازیابی…');
    try {
      const result = await request('/api/auth/password/reset/request', {
        method: 'POST',
        body: JSON.stringify({ phone: phoneInput.value.trim() })
      });
      setMessage(form, result.message, 'success');
      $('#password-reset-code').focus();
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#password-reset-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    const values = Object.fromEntries(new FormData(form));
    values.code = normalizeDigits(values.code);
    button.disabled = true;
    setMessage(form, 'در حال تغییر رمز عبور…');
    try {
      const result = await request('/api/auth/password/reset', { method: 'POST', body: JSON.stringify(values) });
      const phone = values.phone;
      form.reset();
      $('#password-reset-phone').value = phone;
      setMessage(form, result.message, 'success');
      form.closest('details').open = false;
      setAuthMode('login');
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#change-password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    setMessage(form, 'در حال تغییر رمز عبور…');
    try {
      const result = await request('/api/auth/password', {
        method: 'PATCH',
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      form.reset();
      setMessage(form, result.message, 'success');
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#account-logout').addEventListener('click', async () => {
    const button = $('#account-logout');
    button.disabled = true;
    try {
      await request('/api/auth/logout', { method: 'POST', body: '{}' });
      await initializeCsrf();
      customerAccount = null;
      renderAccount();
      toast('از حساب کاربری خارج شدید.');
    } catch (error) { toast(error.message); }
    finally { button.disabled = false; }
  });
  $('#cart-checkout-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    setMessage(form, 'در حال ایجاد پرداخت امن…');
    try {
      const data = await request('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          ...Object.fromEntries(new FormData(form)),
          items: readCart().map(({ id, quantity }) => ({ productId: id, quantity }))
        })
      });
      location.assign(data.paymentUrl);
    } catch (error) {
      setMessage(form, error.message, 'error');
    } finally { button.disabled = false; }
  });
  $('#return-request-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!returningOrderId) return setMessage(event.currentTarget, 'سفارش برای درخواست مرجوعی مشخص نیست.', 'error');
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    setMessage(form, 'در حال ثبت درخواست…');
    try {
      const result = await request(`/api/orders/${encodeURIComponent(returningOrderId)}/returns`, {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(new FormData(form)))
      });
      setMessage(form, result.message, 'success');
      toast(result.message);
      const wasGuest = returningGuest;
      setTimeout(async () => {
        closeModal($('#return-modal'));
        returningOrderId = '';
        returningGuest = false;
        form.reset();
        if (wasGuest) await loadGuestAppointments();
        else await loadAccountActivity();
      }, 1200);
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });

  $('#booking-services').addEventListener('click', (event) => {
    const button = event.target.closest('[data-service-id]');
    if (!button) return;
    const { serviceId } = button.dataset;
    if (selectedServices.has(serviceId)) selectedServices.delete(serviceId);
    else selectedServices.add(serviceId);
    renderBookingSelection();
    setBookingStep(1);
    setMessage($('#booking-form'), '');
    loadSlots();
  });
  $('#persian-calendar').addEventListener('click', (event) => {
    const step = event.target.closest('[data-calendar-step]');
    if (step) {
      const parts = getPersianDateParts(visibleMonth);
      let month = parts.month + Number(step.dataset.calendarStep);
      let year = parts.year;
      if (month < 1) { month = 12; year -= 1; }
      if (month > 12) { month = 1; year += 1; }
      visibleMonth = persianMonthStart(year, month);
      renderCalendar();
      return;
    }
    const day = event.target.closest('[data-date]');
    if (!day || day.disabled) return;
    $('#booking-date').value = day.dataset.date;
    renderSelectedDate();
    renderCalendar();
    setBookingStep(reschedulingAppointmentId ? 2 : 1);
    setMessage($('#booking-form'), '');
    loadSlots();
  });
  $('[data-booking-back]').addEventListener('click', () => {
    setBookingStep(bookingStep > 2 ? bookingStep - 1 : 1);
    if (bookingStep === 1) loadSlots();
  });
  $('#time-slots').addEventListener('click', (event) => {
    const button = event.target.closest('[data-slot]');
    if (!button) return;
    $$('.time-slot').forEach((slot) => slot.classList.toggle('is-selected', slot === button));
    selectedSlot = button.dataset.slot;
    $('#booking-form [name="startsAt"]').value = selectedSlot;
    setBookingStep(reschedulingAppointmentId ? 3 : 2);
    setMessage($('#booking-form'), '');
  });
  $('#customer-phone').addEventListener('input', () => {
    if (verifiedBookingPhone && $('#customer-phone').value !== verifiedBookingPhone) {
      verifiedBookingPhone = '';
      $('#booking-otp').value = '';
      $('#verify-booking-code').disabled = false;
      setMessage($('#booking-form'), 'شماره تغییر کرد؛ برای ادامه دوباره کد بگیرید.', 'error');
    }
  });
  $('#request-booking-code').addEventListener('click', async () => {
    const form = $('#booking-form');
    const button = $('#request-booking-code');
    const phone = $('#customer-phone').value.trim();
    if (!phone || !$('#customer-phone').checkValidity()) {
      $('#customer-phone').focus();
      return setMessage(form, 'شماره موبایل معتبر وارد کنید.', 'error');
    }
    button.disabled = true;
    setMessage(form, 'در حال ارسال کد تأیید…');
    try {
      const data = await request('/api/booking/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone })
      });
      verifiedBookingPhone = '';
      setMessage(form, data.message, 'success');
      $('#booking-otp').focus();
    } catch (error) {
      setMessage(form, error.message, 'error');
    } finally { button.disabled = false; }
  });
  $('#verify-booking-code').addEventListener('click', async () => {
    const form = $('#booking-form');
    const button = $('#verify-booking-code');
    const phone = $('#customer-phone').value.trim();
    const code = normalizeDigits($('#booking-otp').value.trim());
    if (!/^\d{6}$/.test(code)) {
      $('#booking-otp').focus();
      return setMessage(form, 'کد شش‌رقمی پیامک‌شده را وارد کنید.', 'error');
    }
    button.disabled = true;
    setMessage(form, 'در حال تأیید شماره…');
    try {
      const data = await request('/api/booking/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ phone, code })
      });
      verifiedBookingPhone = phone;
      setMessage(form, data.message, 'success');
      $('#booking-form button[type="submit"]').focus();
    } catch (error) {
      setMessage(form, error.message, 'error');
    } finally { button.disabled = false; }
  });
  $('#booking-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (bookingStep === 1) {
      if (!selectedServices.size) return setMessage(form, 'حداقل یک خدمت انتخاب کنید.', 'error');
      if (!$('#booking-date').value) return setMessage(form, 'تاریخ مراجعه را انتخاب کنید.', 'error');
      if (await loadSlots()) setBookingStep(2);
      else setMessage(form, 'زمان‌های آزاد بازیابی نشدند. اتصال سرور را بررسی و دوباره تلاش کنید.', 'error');
      return;
    }
    if (bookingStep === 2) {
      if (!selectedSlot) return setMessage(form, 'یکی از ساعت‌های آزاد را انتخاب کنید.', 'error');
      setBookingStep(3);
      $('#customer-name').focus();
      return;
    }
    if (bookingStep === 3) {
      if (reschedulingAppointmentId) {
        if (!selectedSlot) {
          setBookingStep(2);
          return setMessage(form, 'یکی از زمان‌های جدید را انتخاب کنید.', 'error');
        }
        const button = $('button[type="submit"]', form);
        button.disabled = true;
        setMessage(form, 'در حال تغییر زمان نوبت…');
        try {
          const prefix = reschedulingGuest ? '/api/guest' : '/api/account';
          const data = await request(`${prefix}/appointments/${encodeURIComponent(reschedulingAppointmentId)}/reschedule`, {
            method: 'PATCH',
            body: JSON.stringify({ startsAt: selectedSlot })
          });
          setMessage(form, data.message, 'success');
          toast(data.message);
          const wasGuest = reschedulingGuest;
          setTimeout(async () => {
            closeModal($('#booking-modal'));
            form.reset();
            reschedulingAppointmentId = '';
            reschedulingGuest = false;
            selectedServices.clear();
            renderBookingSelection();
            setBookingStep(1);
            renderCalendar();
            renderSelectedDate();
            $('#time-slots').innerHTML = '<span class="field-hint">خدمت‌ها و تاریخ را انتخاب کنید.</span>';
            if (wasGuest) await loadGuestAppointments();
            else await loadAccountActivity();
          }, 1600);
        } catch (error) {
          setMessage(form, error.message, 'error');
          if (error.message.includes('زمان')) {
            setBookingStep(2);
            loadSlots();
          }
        } finally { button.disabled = false; }
        return;
      }
      setBookingStep(4);
      $('#request-booking-code').focus();
      return;
    }
    if (!selectedSlot) { setBookingStep(2); return setMessage(form, 'این زمان را دوباره انتخاب کنید.', 'error'); }
    if (!verifiedBookingPhone || verifiedBookingPhone !== $('#customer-phone').value.trim()) {
      return setMessage(form, 'برای ثبت نوبت، ابتدا شماره‌ی موبایل را تأیید کنید.', 'error');
    }
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    setMessage(form, 'در حال ثبت درخواست…');
    try {
      const data = await request('/api/appointments', {
        method: 'POST',
        body: JSON.stringify({
          name: $('#customer-name').value,
          phone: $('#customer-phone').value,
          serviceIds: [...selectedServices],
          startsAt: selectedSlot
        })
      });
      setMessage(form, data.message, 'success');
      toast(data.message);
      setTimeout(() => {
        closeModal($('#booking-modal'));
        form.reset();
        verifiedBookingPhone = '';
        selectedServices.clear();
        renderBookingSelection();
        setBookingStep(1);
        renderCalendar();
        renderSelectedDate();
        $('#time-slots').innerHTML = '<span class="field-hint">خدمت‌ها و تاریخ را انتخاب کنید.</span>';
      }, 2300);
    } catch (error) {
      setMessage(form, error.message, 'error');
      if (error.message.includes('رزرو') || error.message.includes('در دسترس')) loadSlots();
    } finally { button.disabled = false; }
  });
  $('#review-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    try {
      const data = await request('/api/reviews', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      setMessage(form, data.message, 'success');
      form.reset();
    } catch (error) { setMessage(form, error.message, 'error'); }
    finally { button.disabled = false; }
  });
  $('#current-year').textContent = new Date().getFullYear();
}

function enableReveal() {
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
  }), { threshold: .12 });
  $$('.section-heading,.editorial-heading,.editorial-images,.benefits,.service-layout,.service-intro,.portfolio-grid,.product-grid,.review-grid,.about-section,.final-cta').forEach((node) => {
    node.classList.add('reveal');
    observer.observe(node);
  });
}

function openRequestedCart() {
  if (new URLSearchParams(location.search).get('openCart') !== '1' || $('#welcome-screen')) return;
  renderCart();
  openModal('cart-modal');
  history.replaceState(null, '', `${location.pathname}#products`);
}

async function initialize() {
  const welcome = $('#welcome-screen');
  let showWelcome = Boolean(welcome);
  try {
    showWelcome = showWelcome && sessionStorage.getItem('ilnoiz-welcome-seen') !== '1';
    if (showWelcome) sessionStorage.setItem('ilnoiz-welcome-seen', '1');
  } catch (error) {
    console.warn('Unable to remember the welcome screen state:', error);
  }
  showWelcome = showWelcome && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (showWelcome) document.body.classList.add('welcome-active');
  else {
    welcome?.remove();
    document.body.classList.remove('welcome-active');
  }
  const params = new URLSearchParams(location.search);
  const paymentResult = params.get('payment');
  if (paymentResult === 'success') {
    try { localStorage.removeItem(cartKey); }
    catch (error) { console.error('Unable to clear the cart after payment:', error); }
    toast(isDemoMode ? 'سفارش آزمایشی ثبت شد؛ پرداخت واقعی انجام نشده است.' : 'پرداخت با موفقیت تأیید شد.');
  }
  if (paymentResult === 'failed') toast(isDemoMode ? 'پرداخت آزمایشی انجام نشد.' : 'پرداخت تأیید نشد؛ در صورت کسر وجه با پشتیبانی تماس بگیرید.');
  if (paymentResult === 'pending') toast(isDemoMode ? 'وضعیت پرداخت در حالت آزمایشی ثبت نمی‌شود.' : 'تأیید پرداخت از درگاه در دسترس نبود؛ وضعیت سفارش را از پشتیبانی پیگیری کنید.');
  if (paymentResult) history.replaceState(null, '', `${location.pathname}${location.hash}`);
  if (isDemoMode) {
    $('#request-booking-code').textContent = 'نمایش کد آزمایشی';
    $('#request-guest-booking-code').textContent = 'نمایش کد آزمایشی';
    $('#request-password-reset-code').textContent = 'نمایش کد بازیابی آزمایشی';
    $('.booking-phone-verification p').textContent = 'برای آزمایش، کد ثابت ۱۲۳۴۵۶ را وارد کنید؛ پیامک واقعی ارسال نمی‌شود.';
  }
  if (showWelcome) {
    setTimeout(() => {
      welcome.classList.add('is-leaving');
      const finishWelcome = () => {
        welcome.remove();
        document.body.classList.remove('welcome-active');
        openRequestedCart();
      };
      welcome.addEventListener('animationend', finishWelcome, { once: true });
      setTimeout(finishWelcome, 600);
    }, 450);
  }
  const today = getPersianDateParts(new Date());
  visibleMonth = persianMonthStart(today.year, today.month);
  $('#calendar-weekdays').innerHTML = weekDays.map((day) => `<span>${day}</span>`).join('');
  renderCalendar();
  renderSelectedDate();
  bindEvents();
  try {
    await initializeCsrf();
    const data = await request('/api/public');
    shopData = { ...data, shop: data.shop };
    bookingEnabled = true;
    renderServices(data.services, true);
    renderPortfolio(data.portfolio);
    renderProducts(data.products);
    renderReviews(data.reviews);
    renderShop(data.shop, data.status);
    const account = await request('/api/auth/me');
    customerAccount = account.authenticated ? account.user : null;
    renderAccount();
    renderCart();
    window.dispatchEvent(new Event('resize'));
  } catch (error) {
    toast(error.message);
    showPublicLoadFailure();
  }
  openRequestedCart();
  enableReveal();
}

initialize();
