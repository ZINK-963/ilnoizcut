import { escapeHtml, formatDate, formatPrice, initializeCsrf, request } from './api.js';
import { formatPersianDate, getPersianDateParts, persianDateToIso, persianMonthStart } from './persian-calendar.js';
import { demoProducts, demoReviews } from './demo-content.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const categories = { hair: 'کوتاهی مو', beard: 'اصلاح ریش', style: 'استایل خاص' };
const sampleServices = [
  { _id: 'sample-haircut', name: 'اصلاح سر', description: 'اصلاح دقیق متناسب با فرم چهره و سلیقه شما.', duration: 45, price: 500000 },
  { _id: 'sample-beard', name: 'اصلاح ریش', description: 'فرم‌دهی ظریف و مرتب‌سازی با تیغ و حوله گرم.', duration: 30, price: 300000 },
  { _id: 'sample-buzz', name: 'کوتاهی صفر سر', description: 'کوتاهی یکدست و دقیق با ماشین اصلاح.', duration: 30, price: 200000 },
  { _id: 'sample-cleanse', name: 'پاکسازی صورت', description: 'پاکسازی و رسیدگی تخصصی برای پوستی شاداب‌تر.', duration: 60, price: 800000 },
  { _id: 'sample-keratin', name: 'کراتین مو', description: 'احیا و صافی مو با کراتین حرفه‌ای.', duration: 120, price: 2000000 },
  { _id: 'sample-perm', name: 'فر مو', description: 'حالت‌دهی و فر مو متناسب با استایل شما.', duration: 120, price: 2200000 },
  { _id: 'sample-groom', name: 'خدمات کامل داماد', description: 'پکیج کامل آراستگی برای روز ویژه شما.', duration: 180, price: 3000000 },
  { _id: 'sample-trim', name: 'مرتب سازی مو', description: 'مرتب‌سازی و پرداخت نهایی مو.', duration: 30, price: 400000 },
  { _id: 'sample-low-fade', name: 'فید پایین (Low Fade)', description: 'فید تمیز و ظریف با محوشدن تدریجی از پایین سر.', duration: 45, price: 0 },
  { _id: 'sample-mid-fade', name: 'فید میانی (Mid Fade)', description: 'فید متعادل و ترند با اتصال نرم به حجم بالای مو.', duration: 50, price: 0 },
  { _id: 'sample-skin-fade', name: 'اسکین فید (Skin Fade)', description: 'فید پوست با جزئیات دقیق و پرداخت تمیز.', duration: 60, price: 0 },
  { _id: 'sample-beard-fade', name: 'فید ریش', description: 'اتصال یکدست و محوشده‌ی ریش به خط مو.', duration: 35, price: 0 },
  { _id: 'sample-box-beard', name: 'فرم‌دهی ریش باکس', description: 'خط‌گیری و فرم‌دهی ریش باکس متناسب با چهره.', duration: 30, price: 0 },
  { _id: 'sample-classic-beard', name: 'ریش کلاسیک کوتاه', description: 'مرتب‌سازی و پرداخت ریش کوتاه با خطوط طبیعی.', duration: 25, price: 0 }
];
const samplePortfolio = [
  { title: 'فید کلاسیک', category: 'hair', image: 'https://images.unsplash.com/photo-1621605815971-fbc98d665033?auto=format&fit=crop&w=900&q=85' },
  { title: 'کوتاهی مدرن', category: 'hair', image: 'https://images.unsplash.com/photo-1622296089863-eb7fc530daa8?auto=format&fit=crop&w=900&q=85' },
  { title: 'استایل روز', category: 'style', image: 'https://images.unsplash.com/photo-1503951914875-452162b0f3f1?auto=format&fit=crop&w=900&q=85' },
  { title: 'فرم‌دهی ریش', category: 'beard', image: 'https://images.unsplash.com/photo-1599351431202-1e0f0137899a?auto=format&fit=crop&w=900&q=85' }
];
const dayLabels = { sun: 'یکشنبه', mon: 'دوشنبه', tue: 'سه‌شنبه', wed: 'چهارشنبه', thu: 'پنجشنبه', fri: 'جمعه', sat: 'شنبه' };
const cartKey = 'jjcut-cart';
const calendarTimeZone = 'Asia/Tehran';
const weekDays = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
let shopData = null;
let bookingStep = 1;
let selectedSlot = '';
const selectedServices = new Set();
let bookingEnabled = false;
let productCatalog = [];
let visibleProductCount = 12;
let customerAccount = null;
let authMode = 'login';
let visibleMonth;
let slotRequestId = 0;
let toastTimer;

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
  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  setTimeout(() => $('input,select,button', modal)?.focus(), 80);
}
function closeModal(modal) {
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  if (!$('.modal-backdrop.is-open')) document.body.classList.remove('modal-open');
}
function moneyOrQuote(value) { return Number(value) > 0 ? toman(value) : 'قیمت با استعلام'; }

function renderServices(services, canBook = true) {
  const markup = services.length ? services.map((service) => `
    <article class="service-row">
      <div><h3>${escapeHtml(service.name)}</h3><p>${escapeHtml(service.description)}</p></div>
      <span class="service-duration">${new Intl.NumberFormat('fa-IR').format(service.duration)} دقیقه</span>
      <strong class="service-price">${moneyOrQuote(service.price)}</strong>
    </article>`).join('') : '<p class="empty-state">خدمات از پنل مدیریت به‌زودی معرفی می‌شوند.</p>';
  $('#service-list').innerHTML = markup;
  $('#booking-services').innerHTML = `${canBook ? '' : '<p class="booking-offline-note" role="status">برای دیدن زمان‌های واقعی، اتصال سرور رزرو لازم است. این فهرست فقط نمایشی است.</p>'}${services.length ? services.map((service) => `
    <button class="booking-service-option" type="button" data-service-id="${escapeHtml(service._id)}" aria-pressed="false" ${canBook ? '' : 'disabled'}>
      <span class="service-check" aria-hidden="true"></span>
      <span class="service-option-copy"><strong>${escapeHtml(service.name)}</strong><small>${new Intl.NumberFormat('fa-IR').format(service.duration)} دقیقه</small></span>
      <strong class="service-option-price">${escapeHtml(moneyOrQuote(service.price))}</strong>
    </button>`).join('') : '<p class="empty-state">فعلاً خدمتی برای رزرو وجود ندارد.</p>'}`;
  renderBookingSelection();
}

function renderPortfolio(items) {
  const grid = $('#portfolio-grid');
  const portfolioItems = items.length ? items : samplePortfolio;
  grid.innerHTML = portfolioItems.map((item, index) => `
    <figure class="portfolio-card" data-category="${escapeHtml(item.category)}" style="animation-delay:${Math.min(index, 6) * 55}ms">
      <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy">
      <figcaption><span>${escapeHtml(item.title)}<small>${escapeHtml(categories[item.category] || 'ILNOIZ /CUT')}</small></span><span aria-hidden="true">↙</span></figcaption>
    </figure>`).join('');
}

function renderProducts(products, reset = true) {
  if (reset) {
    productCatalog = products;
    visibleProductCount = 12;
  }
  shopData = { ...(shopData || {}), products: productCatalog };
  const visibleProducts = productCatalog.slice(0, visibleProductCount);
  $('#product-grid').innerHTML = visibleProducts.length ? visibleProducts.map((product) => `
    <article class="product-card" data-product-id="${escapeHtml(product._id)}">
      <a class="product-card-main" href="./product.html?id=${encodeURIComponent(product._id)}" aria-label="جزئیات ${escapeHtml(product.name)}">
        <div class="product-visual">${product.image ? `<img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.name)}" loading="lazy">` : ''}
          <span class="product-stock ${product.stock > 0 ? '' : 'is-unavailable'}">${product.stock > 0 ? 'موجود' : product.price > 0 ? 'ناموجود' : 'به‌زودی'}</span>
          <span class="product-edition">ILNOIZ /CUT <i>SELECTED</i></span>
          <span class="product-visual-link" aria-hidden="true">↗</span>
        </div>
        <div class="product-info">
          <span class="product-category">BARBER ESSENTIALS <i>—</i> ${new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2 }).format(productCatalog.indexOf(product) + 1)}</span>
          <h3>${escapeHtml(product.name)}</h3>
          <p>${escapeHtml(product.description)}</p>
        </div>
      </a>
      <div class="product-bottom"><strong class="product-price">${moneyOrQuote(product.price)}</strong>
        <button class="product-add" type="button" data-add-product="${escapeHtml(product._id)}" aria-label="افزودن ${escapeHtml(product.name)} به سبد" ${product.stock < 1 || product.price < 1 ? 'disabled' : ''}>
          <span>افزودن</span><b aria-hidden="true">+</b>
        </button>
      </div>
    </article>`).join('') : '<div class="empty-state">محصولی برای نمایش وجود ندارد.</div>';
  const unconfiguredCount = productCatalog.filter((product) => Number(product.price) < 1).length;
  const note = $('#catalog-note');
  note.hidden = unconfiguredCount === 0;
  note.textContent = unconfiguredCount
    ? `${new Intl.NumberFormat('fa-IR').format(unconfiguredCount)} محصول کاتالوگ اولیه است؛ قیمت و موجودی واقعی را پیش از فروش در پنل مدیریت وارد کنید.`
    : '';
  const more = $('#product-more');
  more.hidden = visibleProductCount >= productCatalog.length;
  more.textContent = `نمایش ${new Intl.NumberFormat('fa-IR').format(Math.min(12, productCatalog.length - visibleProductCount))} محصول دیگر ↓`;
}

function renderReviews(reviews) {
  $('#review-grid').innerHTML = reviews.length ? reviews.slice(0, 20).map((review) => `
    <article class="review-card">${review.isDemo ? '<span class="review-demo-label">نمونه نمایشی</span>' : ''}<div class="review-stars" aria-label="${review.rating} از ۵ ستاره">${'★'.repeat(review.rating)}${'☆'.repeat(5 - review.rating)}</div>
      <blockquote>«${escapeHtml(review.text)}»</blockquote><div class="review-author">${review.avatar ? `<img src="${escapeHtml(review.avatar)}" alt="" loading="lazy">` : `<span class="review-avatar" aria-hidden="true">${escapeHtml(review.name.slice(0, 1))}</span>`}<span>${escapeHtml(review.name)}</span></div></article>`).join('') :
    '<div class="review-empty">اولین تجربه‌تان را با ما به اشتراک بگذارید.</div>';
}

function showPublicLoadFailure() {
  const message = 'اتصال به سامانه برقرار نشد؛ اجرای سرور و اتصال پایگاه‌داده را بررسی کنید.';
  shopData = { ...(shopData || {}), services: sampleServices, products: demoProducts };
  bookingEnabled = false;
  renderServices(sampleServices, false);
  renderPortfolio(samplePortfolio);
  renderProducts(demoProducts);
  renderReviews(demoReviews);
  $('.status-value', $('#hero-status')).textContent = 'وضعیت نامشخص';
  $('.status-hours', $('#hero-status')).textContent = 'اتصال سرور بررسی شود';
  $('#footer-hours').innerHTML = `<span role="status">${escapeHtml(message)}</span>`;
}

function renderShop(shop, status) {
  shopData = { ...(shopData || {}), shop };
  const statusCard = $('#hero-status');
  statusCard.classList.toggle('is-open', status.isOpen);
  $('.status-value', statusCard).textContent = status.manualStatus === 'closed'
    ? 'امروز تعطیل هستیم' : status.isOpen ? 'باز هستیم' : 'بسته هستیم';
  $('.status-hours', statusCard).textContent = status.isOpen
    ? `امروز تا ${status.closesAt || 'پایان ساعت کاری'}`
    : status.nextOpen ? `بازگشایی ${formatDate(status.nextOpen, { weekday: 'long', hour: '2-digit', minute: '2-digit' }, shop.timezone)}`
      : 'ساعت کاری ثبت نشده';
  const phone = shop.phone || '09903976906';
  $('#footer-phone').textContent = phone;
  $('#footer-phone').href = `tel:${phone.replace(/[^\d+]/g, '')}`;
  $('#footer-address').textContent = shop.address || 'ایوان، خیابان شهید باهنر، بالاتر از چهارراه اول';
  const instagramValue = shop.instagram || 'ilnoiz.jr';
  const instagramUsername = (instagramValue.match(/instagram\.com\/([^/?#]+)/i)?.[1] || instagramValue).replace(/^@/, '');
  const instagramUrl = /^https?:\/\//i.test(instagramValue)
    ? safeExternal(instagramValue)
    : `https://www.instagram.com/${encodeURIComponent(instagramUsername)}/`;
  $('#footer-instagram').href = instagramUrl;
  $('#footer-instagram').textContent = `اینستاگرام: @${instagramUsername} ↗`;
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
    return `<article class="cart-item">${product.image ? `<img src="${escapeHtml(product.image)}" alt="">` : '<span></span>'}
      <div><h3>${escapeHtml(product.name)}</h3><small>${toman(product.price)}</small></div>
      <div class="quantity-control"><button type="button" data-quantity="-1" data-id="${escapeHtml(entry.id)}" aria-label="کم کردن تعداد">−</button><span>${new Intl.NumberFormat('fa-IR').format(entry.quantity)}</span><button type="button" data-quantity="1" data-id="${escapeHtml(entry.id)}" aria-label="زیاد کردن تعداد">+</button></div>
    </article>`;
  }).join('') : '<p class="empty-state">سبد خرید شما خالی است.</p>';
  $('#cart-total').textContent = toman(total);
  const phone = shopData?.shop?.phone || '';
  $('#cart-contact').href = phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : '#contact';
  const configured = resolvedCart.length === cart.length
    && cart.every((entry) => {
      const product = products.find((item) => item._id === entry.id);
      return product && product.price > 0 && product.stock >= entry.quantity;
    });
  $('#cart-note').textContent = cart.length && !configured
    ? 'برای پرداخت، موجودی و قیمت محصولات باید در پنل مدیریت تکمیل شود.'
    : 'پرداخت پس از تأیید موجودی از طریق درگاه امن زرین‌پال انجام می‌شود.';
  $('#cart-checkout-form').hidden = !cart.length || !configured;
  if (customerAccount) {
    $('#checkout-name').value = customerAccount.name;
    $('#checkout-phone').value = customerAccount.phone;
  }
}

function setBookingStep(step) {
  bookingStep = step;
  $$('.step').forEach((item, index) => item.classList.toggle('is-current', index + 1 === step));
  $('.booking-service-fieldset').hidden = step !== 1;
  $('#booking-selection-total').hidden = step === 1;
  $('#persian-calendar').hidden = step !== 1;
  $('#selected-date').hidden = step < 2;
  $('.slot-fieldset').hidden = step === 1;
  $('.booking-customer').hidden = step !== 3;
  $('#customer-name').required = step === 3;
  $('#customer-phone').required = step === 3;
  $('[data-booking-back]').hidden = step === 1;
  if (step === 2) $('[data-booking-back]').textContent = 'ویرایش خدمات و تاریخ';
  if (step === 3) $('[data-booking-back]').textContent = 'تغییر زمان نوبت';
  $('#booking-form button[type="submit"]').innerHTML = step === 3 ? 'ثبت درخواست نوبت <span>←</span>'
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
  if (authenticated) {
    $('#account-user-name').textContent = customerAccount.name;
    $('#account-user-phone').textContent = customerAccount.phone;
    $('.account-label', $('[data-account-open]')).textContent = 'حساب من';
    $('#checkout-name').value = customerAccount.name;
    $('#checkout-phone').value = customerAccount.phone;
  } else {
    $('.account-label', $('[data-account-open]')).textContent = 'حساب کاربری';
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
    const percentage = Math.min(100, Math.max(0, Math.round((window.scrollY / scrollable) * 100)));
    header.classList.toggle('is-scrolled', window.scrollY > 24);
    progress?.setAttribute('aria-valuenow', String(percentage));
    headerProgress?.setAttribute('aria-valuenow', String(percentage));
    if (progressFill) progressFill.style.width = `${percentage}%`;
    if (headerProgressFill) headerProgressFill.style.width = `${percentage}%`;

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
    const dockSection = sections
      .filter((section) => dockNavigationIds.has(section.id) && section.getBoundingClientRect().top <= activeLine)
      .pop()?.id || 'top';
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
  setBookingStep(1);
  menuToggle.addEventListener('click', () => {
    const expanded = menuToggle.getAttribute('aria-expanded') === 'true';
    menuToggle.setAttribute('aria-expanded', String(!expanded));
    $('.main-nav').classList.toggle('is-open', !expanded);
  });
  $$('.main-nav a').forEach((link) => link.addEventListener('click', () => {
    $('.main-nav').classList.remove('is-open');
    menuToggle.setAttribute('aria-expanded', 'false');
  }));
  $$('.dock-link').forEach((link) => link.addEventListener('click', () => {
    scheduleScrollState();
  }));
  $$('[data-booking-open]').forEach((button) => button.addEventListener('click', () => {
    setBookingStep(1);
    setMessage($('#booking-form'), '');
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
      $('#lightbox').classList.remove('is-open');
    }
  });

  $$('.filter-chip').forEach((button) => button.addEventListener('click', () => {
    $$('.filter-chip').forEach((chip) => chip.classList.toggle('is-selected', chip === button));
    $$('.portfolio-card').forEach((card) => { card.hidden = button.dataset.filter !== 'all' && card.dataset.category !== button.dataset.filter; });
  }));
  $('#portfolio-grid').addEventListener('click', (event) => {
    const card = event.target.closest('.portfolio-card');
    if (!card) return;
    const lightbox = $('#lightbox');
    $('img', lightbox).src = $('img', card).src;
    $('img', lightbox).alt = $('img', card).alt;
    $('p', lightbox).textContent = $('figcaption span', card).textContent;
    lightbox.classList.add('is-open');
    lightbox.setAttribute('aria-hidden', 'false');
  });
  $('#lightbox').addEventListener('click', (event) => {
    if (event.target === $('#lightbox') || event.target.closest('.lightbox-close')) {
      $('#lightbox').classList.remove('is-open');
      $('#lightbox').setAttribute('aria-hidden', 'true');
    }
  });

  $('#product-grid').addEventListener('click', (event) => {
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
    setBookingStep(1);
    setMessage($('#booking-form'), '');
    loadSlots();
  });
  $('[data-booking-back]').addEventListener('click', () => {
    setBookingStep(bookingStep === 3 ? 2 : 1);
    if (bookingStep === 1) loadSlots();
  });
  $('#time-slots').addEventListener('click', (event) => {
    const button = event.target.closest('[data-slot]');
    if (!button) return;
    $$('.time-slot').forEach((slot) => slot.classList.toggle('is-selected', slot === button));
    selectedSlot = button.dataset.slot;
    $('#booking-form [name="startsAt"]').value = selectedSlot;
    setBookingStep(2);
    setMessage($('#booking-form'), '');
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
    if (!selectedSlot) { setBookingStep(2); return setMessage(form, 'این زمان را دوباره انتخاب کنید.', 'error'); }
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
  document.body.classList.add('welcome-active');
  const paymentResult = new URLSearchParams(location.search).get('payment');
  if (paymentResult === 'success') {
    localStorage.removeItem(cartKey);
    toast('پرداخت با موفقیت تأیید شد.');
  }
  if (paymentResult === 'failed') toast('پرداخت تأیید نشد؛ در صورت کسر وجه با پشتیبانی تماس بگیرید.');
  if (paymentResult === 'pending') toast('تأیید پرداخت از درگاه در دسترس نبود؛ وضعیت سفارش را از پشتیبانی پیگیری کنید.');
  if (paymentResult) history.replaceState(null, '', `${location.pathname}${location.hash}`);
  setTimeout(() => {
    welcome.classList.add('is-leaving');
    const finishWelcome = () => {
      welcome.remove();
      document.body.classList.remove('welcome-active');
      openRequestedCart();
    };
    welcome.addEventListener('animationend', finishWelcome, { once: true });
    setTimeout(finishWelcome, 900);
  }, 1850);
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
