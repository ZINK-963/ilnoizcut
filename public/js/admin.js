import { assetUrl, escapeHtml, formatDate, formatPrice, initializeCsrf, isDemoMode, request } from './api.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dayLabels = { sun: 'یکشنبه', mon: 'دوشنبه', tue: 'سه‌شنبه', wed: 'چهارشنبه', thu: 'پنجشنبه', fri: 'جمعه', sat: 'شنبه' };
const dayOrder = Object.keys(dayLabels);
const productCategoryNames = {
  haircare: 'مراقبت مو', styling: 'حالت‌دهنده', beard: 'مراقبت ریش',
  tools: 'ابزار', accessories: 'اکسسوری', other: 'سایر'
};
const statusNames = { pending: 'در انتظار', approved: 'تأیید شده', cancelled: 'لغو شده', completed: 'تکمیل شده' };
const orderStatusNames = {
  payment_pending: 'در انتظار پرداخت',
  paid: 'پرداخت‌شده',
  fulfilled: 'تحویل‌شده',
  payment_failed: 'پرداخت ناموفق',
  expired: 'مهلت پرداخت تمام‌شده'
};
const returnStatusNames = {
  requested: 'در انتظار بررسی',
  approved: 'در انتظار ارسال برگشت',
  rejected: 'رد شده',
  received: 'محصول برگشتی دریافت شد',
  closed: 'بسته‌شده'
};
let data = null;
let activePage = 'overview';
const pagination = { appointments: 1, orders: 1 };
let toastTimer;

function message(node, text, success = false) {
  node.textContent = text;
  node.classList.toggle('success', success);
}
function notify(text) {
  const toast = $('#admin-toast');
  toast.textContent = text;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 3000);
}
function price(value) { return Number(value) ? formatPrice(value) : 'قیمت تنظیم نشده'; }
function empty(text) { return `<div class="empty-records">${escapeHtml(text)}</div>`; }
function localDate(value, timezone) {
  return formatDate(value, { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }, timezone);
}

function renderAppointments(items, limit = Infinity) {
  if (!items.length) return empty('هنوز نوبتی ثبت نشده است.');
  return items.slice(0, limit).map((appointment) => `
    <article class="admin-row">
      <div><div class="row-title">${escapeHtml(appointment.customerName)} · ${escapeHtml(appointment.serviceName)}</div>
        <div class="row-sub">${escapeHtml(appointment.phone)}</div></div>
      <span class="row-meta">${localDate(appointment.startsAt, data.shop.timezone)}</span>
      <span class="status-pill ${escapeHtml(appointment.status)}">${statusNames[appointment.status]}</span>
      <div class="row-actions">
        ${appointment.status === 'pending' ? `<button class="action-button approve" data-appointment-status="approved" data-id="${appointment._id}">تأیید</button>` : ''}
        ${appointment.status !== 'cancelled' && appointment.status !== 'completed' ? `<button class="action-button danger" data-appointment-status="cancelled" data-id="${appointment._id}">لغو</button>` : ''}
        ${appointment.status === 'approved' ? `<button class="action-button" data-appointment-status="completed" data-id="${appointment._id}">تکمیل</button>` : ''}
        ${appointment.status === 'cancelled' ? `<button class="action-button" data-appointment-status="pending" data-id="${appointment._id}">بازگشایی</button>` : ''}
      </div>
    </article>`).join('');
}

function renderOrders(items) {
  if (!items.length) return empty('هنوز سفارشی ثبت نشده است.');
  return items.map((order) => {
    const request = order.returnRequest;
    const returnActions = request?.status === 'requested'
      ? `<button class="action-button approve" data-return-status="approved" data-id="${request.id}">تأیید درخواست</button><button class="action-button danger" data-return-status="rejected" data-id="${request.id}">رد درخواست</button>`
      : request?.status === 'approved'
        ? `<button class="action-button approve" data-return-status="received" data-id="${request.id}">ثبت دریافت</button><button class="action-button" data-return-status="closed" data-id="${request.id}">بستن درخواست</button>`
        : request?.status === 'received'
          ? `<button class="action-button" data-return-status="closed" data-id="${request.id}">بستن درخواست</button>`
          : '';
    return `<article class="admin-row">
      <div><div class="row-title">${escapeHtml(order.customerName)} · ${escapeHtml(order.phone)}</div>
        <div class="row-sub">${order.items.map((item) => `${escapeHtml(item.name)} × ${new Intl.NumberFormat('fa-IR').format(item.quantity)}`).join('، ')}</div>
        <div class="row-sub">${escapeHtml(order.address)}</div>
        <div class="row-sub">هزینه‌ی ارسال: ${price(order.shippingFee ?? 0)}</div>
        ${order.referenceId ? `<div class="row-sub">کد پیگیری پرداخت: ${escapeHtml(order.referenceId)}</div>` : ''}
      </div>
      <span class="row-price">${price(order.totalPrice)}</span>
      <span class="status-pill ${order.status === 'paid' ? 'approved' : order.status === 'payment_pending' ? 'pending' : ''}">${orderStatusNames[order.status] || 'نامشخص'}</span>
      <span class="row-meta">${localDate(order.createdAt, data.shop.timezone)}</span>
      <div class="row-actions">${order.status === 'paid' ? `<button class="action-button approve" data-order-fulfilled data-id="${order._id}">ثبت تحویل سفارش</button>` : ''}</div>
      ${request ? `<div class="return-request-row"><strong>درخواست مرجوعی · ${returnStatusNames[request.status] || 'نامشخص'}</strong><p>${escapeHtml(request.reason)}</p><div class="row-actions">${returnActions}</div><small>${localDate(request.createdAt, data.shop.timezone)}</small></div>` : ''}
    </article>`;
  }).join('');
}

function renderPagination(collection) {
  const page = data.pagination?.[collection];
  if (!page) return '';
  const label = collection === 'appointments' ? 'نوبت‌ها' : 'سفارش‌ها';
  return `<nav class="admin-pagination" aria-label="صفحه‌بندی ${label}">
    <button type="button" data-admin-page="${collection}" data-page="-1" ${page.page <= 1 ? 'disabled' : ''}>صفحه‌ی قبل</button>
    <span>صفحه‌ی ${new Intl.NumberFormat('fa-IR').format(page.page)} از ${new Intl.NumberFormat('fa-IR').format(page.pages)} · ${new Intl.NumberFormat('fa-IR').format(page.total)} مورد</span>
    <button type="button" data-admin-page="${collection}" data-page="1" ${page.page >= page.pages ? 'disabled' : ''}>صفحه‌ی بعد</button>
  </nav>`;
}

function renderResourceList(kind, items) {
  if (!items.length) return empty('موردی ثبت نشده است.');
  if (kind === 'portfolio') return `<div class="admin-records">${items.map((item) => `
    <article class="record-card">${assetUrl(item.image) ? `<img src="${escapeHtml(assetUrl(item.image))}" alt="${escapeHtml(item.title)}" loading="lazy">` : ''}
      <div class="row-title">${escapeHtml(item.title)}</div><div class="row-sub">${escapeHtml(item.category)}</div>
      <div class="row-actions"><button class="action-button" data-edit="${kind}" data-id="${item._id}">ویرایش</button><button class="action-button danger" data-delete="${kind}" data-id="${item._id}">حذف</button></div>
    </article>`).join('')}</div>`;
  return items.map((item) => {
    const title = kind === 'services' ? item.name : item.name;
    const sub = kind === 'services'
      ? `${new Intl.NumberFormat('fa-IR').format(item.duration)} دقیقه · ${item.description || 'بدون توضیحات'}`
      : `${new Intl.NumberFormat('fa-IR').format(item.stock)} عدد موجود · ${productCategoryNames[item.category] || productCategoryNames.other} · ${item.description || 'بدون توضیحات'}${item.specifications ? ` · ${item.specifications}` : ''}`;
    return `<article class="admin-row"><div><div class="row-title">${escapeHtml(title)}</div><div class="row-sub">${escapeHtml(sub)}</div></div>
      <span class="row-price">${price(item.price)}</span><span class="row-meta">${item.active === false ? 'غیرفعال' : 'فعال'}</span>
      <div class="row-actions"><button class="action-button" data-edit="${kind}" data-id="${item._id}">ویرایش</button><button class="action-button danger" data-delete="${kind}" data-id="${item._id}">حذف</button></div>
    </article>`;
  }).join('');
}

function renderReviews(items) {
  if (!items.length) return empty('هنوز نظری ثبت نشده است.');
  return items.map((review) => `<article class="admin-row">
    <div><div class="row-title">${escapeHtml(review.name)} ${review.isDemo ? '· نمونه نمایشی' : ''} · <span class="row-price">${'★'.repeat(review.rating)}</span></div><div class="row-sub">${escapeHtml(review.text)}</div></div>
    <span class="status-pill ${review.approved ? 'approved' : 'pending'}">${review.approved ? 'منتشرشده' : 'در انتظار بررسی'}</span>
    <span class="row-meta">${localDate(review.createdAt, data.shop.timezone)}</span>
    <div class="row-actions"><button class="action-button ${review.approved ? '' : 'approve'}" data-review-approved="${!review.approved}" data-id="${review._id}">${review.approved ? 'پنهان‌کردن' : 'تأیید و انتشار'}</button><button class="action-button danger" data-delete="reviews" data-id="${review._id}">حذف</button></div>
  </article>`).join('');
}

function renderSettings(shop) {
  $('#hours-grid').innerHTML = dayOrder.map((day) => {
    const rawHours = shop.hours?.[day];
    const intervals = Array.isArray(rawHours) ? rawHours : rawHours?.open ? [rawHours] : [];
    const closed = !intervals.length;
    return `<div class="hour-row" data-day="${day}"><span>${dayLabels[day]}</span>
      ${[0, 1].map((index) => `<div class="shift-times" data-shift><small>${index === 0 ? 'شیفت اول' : 'شیفت دوم'}</small>
        <input type="time" aria-label="شروع ${dayLabels[day]}، شیفت ${index + 1}" name="open" value="${escapeHtml(intervals[index]?.open || '')}" ${closed ? 'disabled' : ''}>
        <input type="time" aria-label="پایان ${dayLabels[day]}، شیفت ${index + 1}" name="close" value="${escapeHtml(intervals[index]?.close || '')}" ${closed ? 'disabled' : ''}>
      </div>`).join('')}
      <label><input type="checkbox" name="closed" ${closed ? 'checked' : ''}> تعطیل</label></div>`;
  }).join('');
  const form = $('#settings-form');
  for (const key of ['name', 'phone', 'address', 'instagram', 'telegram', 'youtube', 'mapUrl', 'timezone', 'manualStatus', 'shippingPolicy', 'privacyPolicy', 'termsPolicy', 'returnsPolicy']) {
    form.elements[key].value = shop[key] || (key === 'timezone' ? 'Asia/Tehran' : key === 'manualStatus' ? 'auto' : '');
  }
  form.elements.shippingConfigured.checked = Boolean(shop.shippingConfigured);
  form.elements.shippingFee.value = shop.shippingFee ?? '';
  form.elements.shippingFee.required = Boolean(shop.shippingConfigured);
  form.elements.shippingPolicy.required = Boolean(shop.shippingConfigured);
  form.elements.holidays.value = (shop.holidays || []).map((holiday) => `${holiday.date} | ${holiday.label || 'تعطیل'}`).join('\n');
}

function render() {
  $('#stat-appointments').textContent = new Intl.NumberFormat('fa-IR').format(data.stats.appointments);
  $('#stat-pending').textContent = new Intl.NumberFormat('fa-IR').format(data.stats.pending);
  $('#stat-revenue').textContent = price(data.stats.revenue);
  const status = data.shop.manualStatus === 'closed' ? 'تعطیل' : data.shop.manualStatus === 'open' ? 'باز (دستی)' : 'خودکار';
  $('#stat-status').textContent = status;
  const todayKey = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: data.shop.timezone }).format(new Date()).toLowerCase();
  const hours = data.shop.hours?.[todayKey];
  const intervals = Array.isArray(hours) ? hours : hours?.open ? [hours] : [];
  $('#stat-hours').textContent = intervals.length
    ? intervals.map(({ open, close }) => `${open} تا ${close}`).join(' · ')
    : 'ساعت کاری امروز تنظیم نشده';
  $('#pending-count').textContent = data.stats.pending ? new Intl.NumberFormat('fa-IR').format(data.stats.pending) : '';
  $('#recent-appointments').innerHTML = renderAppointments(data.recentAppointments || data.appointments, 5);
  $('#appointments-list').innerHTML = `${renderAppointments(data.appointments)}${renderPagination('appointments')}`;
  $('#orders-list').innerHTML = `${renderOrders(data.orders)}${renderPagination('orders')}`;
  $('#services-list').innerHTML = renderResourceList('services', data.services);
  $('#products-list').innerHTML = renderResourceList('products', data.products);
  $('#portfolio-list').innerHTML = renderResourceList('portfolio', data.portfolio);
  $('#reviews-list').innerHTML = renderReviews(data.reviews);
  renderSettings(data.shop);
}

async function loadData() {
  const params = new URLSearchParams({
    appointmentsPage: String(pagination.appointments),
    ordersPage: String(pagination.orders)
  });
  const result = await request(`/api/admin/data?${params}`);
  data = result;
  pagination.appointments = result.pagination.appointments.page;
  pagination.orders = result.pagination.orders.page;
  render();
}
function showPage(page) {
  activePage = page;
  $$('.admin-page').forEach((section) => section.classList.toggle('is-visible', section.id === `page-${page}`));
  $$('.admin-nav button').forEach((button) => button.classList.toggle('is-active', button.dataset.page === page));
  const selected = $(`.admin-nav button[data-page="${page}"] span`);
  $('#page-title').textContent = selected?.textContent || 'پنل مدیریت';
}

async function boot() {
  try {
    await initializeCsrf();
    const me = await request('/api/admin/me');
    $('#login-view').hidden = me.authenticated;
    $('#admin-view').hidden = !me.authenticated;
    if (me.authenticated) await loadData();
  } catch (error) {
    message($('.admin-message', $('#login-form')), error.message);
  }
}

function resetForm(form, title, addTitle) {
  form.reset();
  form.elements.id.value = '';
  $(`#${title}`).textContent = addTitle;
  $('.cancel-edit', form).hidden = true;
  if (form.elements.upload) form.elements.upload.value = '';
}

function bindEditor(formId, kind, titleId, addTitle) {
  const form = document.getElementById(formId);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('button[type="submit"]', form);
    const status = $('.admin-message', form);
    button.disabled = true;
    message(status, 'در حال ذخیره…');
    try {
      const values = Object.fromEntries(new FormData(form));
      delete values.id;
      delete values.upload;
      if (form.elements.upload?.files[0]) {
        const upload = new FormData();
        upload.append('image', form.elements.upload.files[0]);
        const result = await request('/api/admin/images/upload', { method: 'POST', body: upload });
        values.image = result.image;
      }
      if (kind === 'services') {
        values.duration = Number(values.duration);
        values.price = Number(values.price);
      }
      if (kind === 'products') {
        values.price = Number(values.price);
        values.stock = Number(values.stock);
      }
      const id = form.elements.id.value;
      const endpoint = `/api/admin/${kind}${id ? `/${encodeURIComponent(id)}` : ''}`;
      await request(endpoint, { method: id ? 'PUT' : 'POST', body: JSON.stringify(values) });
      message(status, id ? 'تغییرات ذخیره شد.' : 'مورد جدید اضافه شد.', true);
      resetForm(form, titleId, addTitle);
      await loadData();
      notify(id ? 'تغییرات ذخیره شد.' : 'مورد جدید اضافه شد.');
    } catch (error) { message(status, error.message); }
    finally { button.disabled = false; }
  });
  $('.cancel-edit', form).addEventListener('click', () => resetForm(form, titleId, addTitle));
}

function editRecord(kind, id) {
  const record = data[kind].find((item) => item._id === id);
  if (!record) return;
  const config = {
    services: { form: 'service-form', title: 'service-form-title', text: 'ویرایش خدمت', add: 'افزودن خدمت' },
    products: { form: 'product-form', title: 'product-form-title', text: 'ویرایش محصول', add: 'افزودن محصول' },
    portfolio: { form: 'portfolio-form', title: 'portfolio-form-title', text: 'ویرایش نمونه‌کار', add: 'افزودن نمونه‌کار' }
  }[kind];
  showPage(kind);
  const form = document.getElementById(config.form);
  form.elements.id.value = id;
  for (const key of ['name', 'description', 'specifications', 'duration', 'price', 'stock', 'image', 'title', 'category']) {
    if (form.elements[key]) form.elements[key].value = record[key] ?? '';
  }
  $(config.title).textContent = config.text;
  $('.cancel-edit', form).hidden = false;
  form.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function bindEvents() {
  if (isDemoMode) {
    $('#login-form button[type="submit"]').textContent = 'ورود به پنل آزمایشی';
    $('#logout-button').textContent = 'خروج از پنل آزمایشی';
  }
  $('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    button.disabled = true;
    message($('.admin-message', form), 'در حال ورود…');
    try {
      await request('/api/admin/login', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form))) });
      $('#login-view').hidden = true;
      $('#admin-view').hidden = false;
      await loadData();
      showPage('overview');
    } catch (error) { message($('.admin-message', form), error.message); }
    finally { button.disabled = false; }
  });

  $$('.admin-nav button').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.page)));
  $$('[data-goto]').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.goto)));
  $('#refresh-button').addEventListener('click', async () => {
    try { await loadData(); notify('اطلاعات به‌روز شد.'); }
    catch (error) { message($('#global-message'), error.message); }
  });
  $('#logout-button').addEventListener('click', async () => {
    try {
      await request('/api/admin/logout', { method: 'POST', body: '{}' });
      $('#admin-view').hidden = true;
      $('#login-view').hidden = false;
      await initializeCsrf();
    } catch (error) { message($('#global-message'), error.message); }
  });

  bindEditor('service-form', 'services', 'service-form-title', 'افزودن خدمت');
  bindEditor('product-form', 'products', 'product-form-title', 'افزودن محصول');
  bindEditor('portfolio-form', 'portfolio', 'portfolio-form-title', 'افزودن نمونه‌کار');
  document.addEventListener('click', async (event) => {
    const pageButton = event.target.closest('[data-admin-page]');
    if (pageButton) {
      const collection = pageButton.dataset.adminPage;
      if (!['appointments', 'orders'].includes(collection)) return;
      pagination[collection] = Number(data.pagination[collection].page) + Number(pageButton.dataset.page);
      try { await loadData(); }
      catch (error) { message($('#global-message'), error.message); }
      return;
    }
    const edit = event.target.closest('[data-edit]');
    if (edit) { editRecord(edit.dataset.edit, edit.dataset.id); return; }
    const remove = event.target.closest('[data-delete]');
    if (remove) {
      if (!window.confirm('این مورد حذف شود؟')) return;
      try {
        const endpoint = remove.dataset.delete === 'reviews'
          ? `/api/admin/reviews/${encodeURIComponent(remove.dataset.id)}`
          : `/api/admin/${remove.dataset.delete}/${encodeURIComponent(remove.dataset.id)}`;
        await request(endpoint, { method: 'DELETE' });
        await loadData();
        notify('مورد حذف شد.');
      } catch (error) { message($('#global-message'), error.message); }
      return;
    }
    const review = event.target.closest('[data-review-approved]');
    if (review) {
      try {
        await request(`/api/admin/reviews/${encodeURIComponent(review.dataset.id)}`, {
          method: 'PATCH', body: JSON.stringify({ approved: review.dataset.reviewApproved === 'true' })
        });
        await loadData();
        notify('وضعیت نظر به‌روز شد.');
      } catch (error) { message($('#global-message'), error.message); }
      return;
    }
    const appointment = event.target.closest('[data-appointment-status]');
    if (appointment) {
      try {
        await request(`/api/admin/appointments/${encodeURIComponent(appointment.dataset.id)}`, {
          method: 'PATCH', body: JSON.stringify({ status: appointment.dataset.appointmentStatus })
        });
        await loadData();
        notify('وضعیت نوبت به‌روز شد.');
      } catch (error) { message($('#global-message'), error.message); }
      return;
    }
    const returnRequest = event.target.closest('[data-return-status]');
    if (returnRequest) {
      try {
        await request(`/api/admin/return-requests/${encodeURIComponent(returnRequest.dataset.id)}`, {
          method: 'PATCH', body: JSON.stringify({ status: returnRequest.dataset.returnStatus })
        });
        await loadData();
        notify('وضعیت درخواست مرجوعی به‌روز شد.');
      } catch (error) { message($('#global-message'), error.message); }
      return;
    }
    const order = event.target.closest('[data-order-fulfilled]');
    if (order) {
      try {
        await request(`/api/admin/orders/${encodeURIComponent(order.dataset.id)}`, {
          method: 'PATCH', body: JSON.stringify({ status: 'fulfilled' })
        });
        await loadData();
        notify('تحویل سفارش ثبت شد.');
      } catch (error) { message($('#global-message'), error.message); }
    }
  });

  $('#hours-grid').addEventListener('change', (event) => {
    const row = event.target.closest('.hour-row');
    if (!row || event.target.name !== 'closed') return;
    row.querySelectorAll('input[type="time"]').forEach((input) => { input.disabled = event.target.checked; });
  });
  $('#settings-form').elements.shippingConfigured.addEventListener('change', (event) => {
    $('#settings-form').elements.shippingFee.required = event.target.checked;
    $('#settings-form').elements.shippingPolicy.required = event.target.checked;
  });
  $('#settings-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = $('button[type="submit"]', form);
    const status = $('.admin-message', form);
    button.disabled = true;
    message(status, 'در حال ذخیره…');
    try {
      const hours = {};
      $$('.hour-row', $('#hours-grid')).forEach((row) => {
        const closed = $('input[name="closed"]', row).checked;
        if (!closed) {
          const intervals = $$('[data-shift]', row).map((shift) => ({
            open: $('input[name="open"]', shift).value,
            close: $('input[name="close"]', shift).value
          })).filter(({ open, close }) => open || close);
          hours[row.dataset.day] = intervals;
        }
      });
      const holidays = form.elements.holidays.value.split(/\r?\n/).map((line) => {
        const [date, label] = line.split('|');
        return { date: date.trim(), label: (label || '').trim() };
      }).filter(({ date }) => date);
      const body = Object.fromEntries(new FormData(form));
      body.hours = hours;
      body.holidays = holidays;
      body.shippingConfigured = form.elements.shippingConfigured.checked;
      body.shippingFee = form.elements.shippingFee.value === '' ? null : Number(form.elements.shippingFee.value);
      body.shippingPolicy = form.elements.shippingPolicy.value;
      await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(body) });
      message(status, 'تنظیمات ذخیره شد.', true);
      await loadData();
      notify('تنظیمات ذخیره شد.');
    } catch (error) { message(status, error.message); }
    finally { button.disabled = false; }
  });
}

bindEvents();
boot();
