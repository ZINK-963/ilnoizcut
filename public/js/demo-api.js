const stateKey = 'ilnoiz-demo-state-v1';
const demoOtp = '123456';
const pageSize = 50;
const workDays = ['sat', 'sun', 'mon', 'tue', 'wed', 'thu'];
const demoHours = Object.fromEntries(workDays.map((day) => [day, [
  { open: '09:00', close: '13:00' },
  { open: '15:00', close: '20:00' }
]]));

const serviceSeed = [
  ['100000000000000000000001', 'اصلاح سر', 'کوتاهی دقیق متناسب با فرم چهره و سلیقه‌ی شما.', 45, 500000],
  ['100000000000000000000002', 'اصلاح و فرم‌دهی ریش', 'مرتب‌سازی و فرم‌دهی ریش با پرداخت تمیز.', 30, 300000],
  ['100000000000000000000003', 'استایل و حالت‌دهی مو', 'شست‌وشو و حالت‌دهی برای استایل روزانه یا مهمانی.', 45, 400000],
  ['100000000000000000000004', 'پاکسازی صورت', 'پاکسازی تخصصی و رسیدگی برای پوستی شاداب‌تر.', 60, 1000000],
  ['100000000000000000000005', 'خدمات کامل داماد', 'پکیج کامل آراستگی برای روز ویژه‌ی شما.', 180, 2000000],
  ['100000000000000000000006', 'مرتب سازی مو', 'مرتب‌سازی مو و پرداخت نهایی برای ظاهری آراسته.', 30, 350000]
];

const productSeed = [
  {
    _id: '200000000000000000000001', name: 'شامپو روزانه‌ی نمونه', category: 'haircare',
    description: 'محصول نمایشی برای آزمایش فروشگاه؛ کالای واقعی نیست.',
    specifications: 'حجم: ۲۵۰ میلی‌لیتر\nمناسب استفاده‌ی روزانه', price: 390000, stock: 12,
    image: './images/demo-bottle.svg', isDemo: true, active: true
  },
  {
    _id: '200000000000000000000002', name: 'خمیر حالت‌دهنده‌ی نمونه', category: 'styling',
    description: 'نمایش کارت محصول، جزئیات و سبد خرید.',
    specifications: 'حجم: ۱۰۰ گرم\nحالت‌دهی: متوسط', price: 520000, stock: 8,
    image: './images/demo-pomade.svg', isDemo: true, active: true
  },
  {
    _id: '200000000000000000000003', name: 'روغن ریش نمونه', category: 'beard',
    description: 'داده‌ی آزمایشی قابل ویرایش از پنل مدیریت.',
    specifications: 'حجم: ۳۰ میلی‌لیتر\nرایحه: چوب صندل', price: 460000, stock: 5,
    image: './images/demo-bottle.svg', isDemo: true, active: true
  },
  {
    _id: '200000000000000000000004', name: 'برس آرایشگری نمونه', category: 'tools',
    description: 'برای آزمایش فیلتر دسته‌بندی و موجودی.',
    specifications: 'دسته‌ی چوبی\nالیاف نرم', price: 280000, stock: 0,
    image: './images/demo-brush.svg', isDemo: true, active: true
  }
];

const portfolioSeed = [
  { _id: '300000000000000000000001', title: 'فید کلاسیک · نمونه', category: 'hair', image: './images/portfolio-cut.jpg', active: true },
  { _id: '300000000000000000000002', title: 'فرم‌دهی ریش · نمونه', category: 'beard', image: './images/portfolio-beard.jpg', active: true },
  { _id: '300000000000000000000003', title: 'استایل روزانه · نمونه', category: 'style', image: './images/portfolio-style.jpg', active: true }
];

function nextWorkDay(now) {
  for (let offset = 1; offset <= 8; offset += 1) {
    const date = new Date(now.getTime() + offset * 86400000);
    const key = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(date);
    const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Asia/Tehran' }).format(date).toLowerCase();
    if (workDays.includes(weekday)) return key;
  }
  throw new Error('برای ساخت داده‌ی آزمایشی، تاریخ کاری پیدا نشد.');
}

function initialState(now) {
  const start = new Date(`${nextWorkDay(now)}T10:00:00+03:30`);
  const service = serviceSeed[0];
  const product = productSeed[0];
  const appointment = {
    _id: '400000000000000000000001',
    customerName: 'مشتری آزمایشی',
    phone: '09120000000',
    service: service[0],
    serviceName: service[1],
    servicePrice: service[4],
    serviceItems: [{ service: service[0], name: service[1], price: service[4], duration: service[3] }],
    startsAt: start.toISOString(),
    endsAt: new Date(start.getTime() + service[3] * 60000).toISOString(),
    status: 'pending',
    createdAt: now.toISOString(),
    isDemo: true
  };
  const order = {
    _id: '500000000000000000000001',
    customerName: 'مشتری آزمایشی',
    phone: '09120000000',
    address: 'نشانی نمایشی برای آزمایش گردش سفارش',
    items: [{ product: product._id, name: product.name, price: product.price, quantity: 1 }],
    shippingFee: 50000,
    totalPrice: product.price + 50000,
    status: 'paid',
    referenceId: 'DEMO-0001',
    createdAt: now.toISOString(),
    isDemo: true
  };
  return {
    version: 1,
    catalogVersion: 2,
    counter: 100,
    shop: {
      name: 'ILNOIZ /CUT — حالت آزمایشی',
      phone: '',
      address: 'اطلاعات نمایشی؛ اطلاعات واقعی را در پنل وارد کنید.',
      instagram: '',
      telegram: '',
      youtube: '',
      mapUrl: '',
      timezone: 'Asia/Tehran',
      hours: structuredClone(demoHours),
      scheduleConfigured: true,
      shippingConfigured: true,
      shippingFee: 50000,
      shippingPolicy: 'روش ارسال نمونه است و در حالت آزمایشی هیچ بسته‌ای ارسال نمی‌شود.',
      privacyPolicy: 'متن نمایشی برای آزمایش صفحه‌ی سیاست‌ها؛ این متن سیاست واقعی کسب‌وکار نیست.',
      termsPolicy: 'شرایط نمونه برای آزمایش رابط کاربری؛ هیچ پرداخت واقعی انجام نمی‌شود.',
      returnsPolicy: 'سیاست نمایشی برای آزمایش گردش درخواست مرجوعی؛ این متن معتبر یا واقعی نیست.',
      holidays: [],
      manualStatus: 'auto'
    },
    services: serviceSeed.map(([id, name, description, duration, price], order) => ({
      _id: id, name, description, duration, price, active: true, order, isDemo: true
    })),
    products: structuredClone(productSeed),
    portfolio: structuredClone(portfolioSeed),
    reviews: [
      { _id: '600000000000000000000001', name: 'مهمان آزمایشی', text: 'این نظر نمونه است و فقط برای بررسی نمایش کارت‌ها ثبت شده است.', rating: 5, avatar: '', approved: true, isDemo: true, createdAt: now.toISOString() },
      { _id: '600000000000000000000002', name: 'کاربر نمایشی', text: 'فرم ارسال نظر، تأیید در پنل و نمایش در صفحه را آزمایش کنید.', rating: 4, avatar: '', approved: true, isDemo: true, createdAt: now.toISOString() }
    ],
    appointments: [appointment],
    orders: [order],
    users: [],
    session: { customerId: '', admin: false, guestPhone: '', bookingOtp: null, passwordOtp: null },
    returns: [],
    shopUpdatedAt: now.toISOString()
  };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function parseBody(options) {
  if (!options.body) return {};
  if (options.body instanceof FormData) return options.body;
  try {
    return JSON.parse(options.body);
  } catch {
    throw new Error('اطلاعات ارسالی در حالت آزمایشی معتبر نیست.');
  }
}

function phoneKey(value) {
  return String(value || '').trim().replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/[^\d+]/g, '');
}

function publicUser(user) {
  return user ? { id: user._id, name: user.name, phone: user.phone } : null;
}

function paginate(items, requestedPage) {
  const pages = Math.max(1, Math.ceil(items.length / pageSize));
  const page = Number.isFinite(requestedPage) ? Math.min(pages, Math.max(1, Math.floor(requestedPage))) : 1;
  return {
    items: items.slice((page - 1) * pageSize, page * pageSize),
    pagination: { page, pages, total: items.length, pageSize }
  };
}

function dateTimeParts(date, timezone) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(date).map(({ type, value }) => [type, value]));
}

function intervalsFor(shop, date, weekday) {
  if ((shop.holidays || []).some((holiday) => holiday.date === date && holiday.closed !== false)) return [];
  const intervals = shop.hours?.[weekday];
  return (Array.isArray(intervals) ? intervals : intervals ? [intervals] : [])
    .filter((interval) => interval?.open && interval?.close);
}

function shopStatus(shop, now) {
  const timezone = shop.timezone || 'Asia/Tehran';
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
  const parts = dateTimeParts(now, timezone);
  const todayIntervals = intervalsFor(shop, date, parts.weekday.toLowerCase());
  const current = `${parts.hour}:${parts.minute}`;
  const activeInterval = todayIntervals.find(({ open, close }) => current >= open && current < close);
  const manualStatus = shop.manualStatus || 'auto';
  const isOpen = manualStatus === 'open' || (manualStatus !== 'closed' && Boolean(activeInterval));
  return {
    isOpen,
    closesAt: isOpen ? activeInterval?.close || '' : '',
    nextOpen: '',
    manualStatus,
    timezone,
    todayHours: todayIntervals[0] || null,
    todayIntervals: todayIntervals.length ? todayIntervals : null
  };
}

function makeId(state) {
  state.counter += 1;
  return String(state.counter).padStart(24, '0');
}

function requireAdmin(state) {
  if (!state.session.admin) throw new Error('برای استفاده از پنل، با حساب آزمایشی مدیریت وارد شوید.');
}

function requireAccount(state) {
  const user = state.users.find((item) => item._id === state.session.customerId);
  if (!user) throw new Error('برای مشاهده‌ی این بخش ابتدا وارد حساب کاربری شوید.');
  return user;
}

async function hashPassword(value) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('مرورگر از ذخیره‌ی امن رمز آزمایشی پشتیبانی نمی‌کند.');
  const bytes = new TextEncoder().encode(value);
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function serviceDuration(state, serviceIds) {
  const services = serviceIds.map((id) => state.services.find((service) => service._id === id && service.active));
  if (!services.length || services.some((service) => !service)) throw new Error('خدمت انتخاب‌شده پیدا نشد.');
  return services.reduce((sum, service) => sum + Number(service.duration), 0);
}

function availableSlots(state, date, serviceIds, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('تاریخ انتخاب‌شده معتبر نیست.');
  const day = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date) throw new Error('تاریخ انتخاب‌شده معتبر نیست.');
  const duration = serviceDuration(state, serviceIds);
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(day).toLowerCase();
  const intervals = intervalsFor(state.shop, date, weekday);
  const slots = [];
  for (const interval of intervals) {
    const [openHour, openMinute] = interval.open.split(':').map(Number);
    const [closeHour, closeMinute] = interval.close.split(':').map(Number);
    const open = new Date(`${date}T${String(openHour).padStart(2, '0')}:${String(openMinute).padStart(2, '0')}:00+03:30`).getTime();
    const close = new Date(`${date}T${String(closeHour).padStart(2, '0')}:${String(closeMinute).padStart(2, '0')}:00+03:30`).getTime();
    for (let start = open; start + duration * 60000 <= close; start += 30 * 60000) {
      const end = start + duration * 60000;
      if (start <= now.getTime()) continue;
      const occupied = state.appointments.some((appointment) =>
        ['pending', 'approved'].includes(appointment.status)
        && start < new Date(appointment.endsAt).getTime()
        && end > new Date(appointment.startsAt).getTime());
      if (!occupied) slots.push(new Date(start).toISOString());
    }
  }
  return slots.sort();
}

function attachedOrder(state, order) {
  const request = state.returns.find((item) => item.order === order._id);
  return { ...order, returnRequest: request ? {
    id: request._id, status: request.status, reason: request.reason, createdAt: request.createdAt
  } : null };
}

function canTransitionReturn(from, to) {
  return {
    requested: ['approved', 'rejected'],
    approved: ['received', 'closed'],
    rejected: [],
    received: ['closed'],
    closed: []
  }[from]?.includes(to) || false;
}

function migrateDemoCatalog(state) {
  for (const [id, name, description, duration, price] of serviceSeed.slice(3)) {
    if (state.services.some((service) => service.name === name)) continue;
    state.services.push({
      _id: id, name, description, duration, price, active: true,
      order: state.services.length, isDemo: true
    });
  }

  for (const item of state.portfolio) {
    const seededItem = portfolioSeed.find((seed) => seed._id === item._id);
    if (item.image === './images/demo-gallery.svg' && seededItem) item.image = seededItem.image;
  }

  state.catalogVersion = 2;
}

function createDemoApi({ storage = globalThis.localStorage, now = () => new Date() } = {}) {
  if (!storage) throw new Error('ذخیره‌سازی مرورگر در دسترس نیست.');

  function readState() {
    const saved = storage.getItem(stateKey);
    if (saved === null) {
      const state = initialState(now());
      storage.setItem(stateKey, JSON.stringify(state));
      return state;
    }
    try {
      const state = JSON.parse(saved);
      if (state.version !== 1) throw new Error('نسخه‌ی اطلاعات آزمایشی سازگار نیست.');
      if (state.catalogVersion !== 2) {
        migrateDemoCatalog(state);
        storage.setItem(stateKey, JSON.stringify(state));
      }
      return state;
    } catch (error) {
      throw new Error(`اطلاعات آزمایشی مرورگر خوانده نشد: ${error.message}`);
    }
  }

  function saveState(state) {
    try {
      storage.setItem(stateKey, JSON.stringify(state));
    } catch (error) {
      throw new Error(`ذخیره‌ی اطلاعات در مرورگر ممکن نشد: ${error.message}`);
    }
  }

  async function uploadImage(formData) {
    const file = formData.get('image');
    if (!(file instanceof Blob) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      throw new Error('یک تصویر JPG، PNG یا WebP انتخاب کنید.');
    }
    if (file.size > 8 * 1024 * 1024) throw new Error('حجم تصویر باید کمتر از ۸ مگابایت باشد.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    for (let start = 0; start < bytes.length; start += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
    }
    return `data:${file.type};base64,${btoa(binary)}`;
  }

  async function request(path, options = {}) {
    const url = new URL(path, 'http://demo.local');
    const pathname = url.pathname;
    const method = (options.method || 'GET').toUpperCase();
    const body = parseBody(options);
    const state = readState();
    const persist = (data) => { saveState(state); return data; };
    const currentTime = now();

    if (pathname === '/api/csrf' && method === 'GET') return { token: 'demo-csrf-token' };
    if (pathname === '/api/health' && method === 'GET') return { ok: true, demo: true };
    if (pathname === '/api/public' && method === 'GET') {
      return {
        shop: clone(state.shop),
        status: shopStatus(state.shop, currentTime),
        services: clone(state.services.filter((item) => item.active)),
        products: clone(state.products.filter((item) => item.active && Number(item.price) > 0)),
        portfolio: clone(state.portfolio.filter((item) => item.active)),
        reviews: clone(state.reviews.filter((item) => item.approved).slice(-20).reverse())
      };
    }
    if (pathname === '/api/status' && method === 'GET') return shopStatus(state.shop, currentTime);
    if (pathname === '/api/availability' && method === 'GET') {
      const serviceIds = (url.searchParams.get('serviceIds') || url.searchParams.get('serviceId') || '').split(',').filter(Boolean);
      return { slots: availableSlots(state, url.searchParams.get('date') || '', serviceIds, currentTime) };
    }
    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = state.users.find((item) => item._id === state.session.customerId);
      return { authenticated: Boolean(user), user: publicUser(user) };
    }
    if (pathname === '/api/auth/register' && method === 'POST') {
      const name = String(body.name || '').trim();
      const phone = phoneKey(body.phone);
      const password = String(body.password || '');
      if (name.length < 2 || phone.length < 8 || password.length < 10) throw new Error('نام، شماره‌ی موبایل و رمز حداقل ۱۰ نویسه‌ای را وارد کنید.');
      if (state.users.some((user) => user.phone === phone)) throw new Error('برای این شماره قبلاً حساب آزمایشی ساخته شده است.');
      const user = { _id: makeId(state), name, phone, passwordHash: await hashPassword(password), createdAt: currentTime.toISOString() };
      state.users.push(user);
      state.session.customerId = user._id;
      return persist({ user: publicUser(user), message: 'حساب آزمایشی ساخته شد.' });
    }
    if (pathname === '/api/auth/login' && method === 'POST') {
      const phone = phoneKey(body.phone);
      const passwordHash = await hashPassword(String(body.password || ''));
      const user = state.users.find((item) => item.phone === phone && item.passwordHash === passwordHash);
      if (!user) throw new Error('شماره یا رمز حساب آزمایشی درست نیست؛ ابتدا یک حساب بسازید.');
      state.session.customerId = user._id;
      return persist({ user: publicUser(user), message: 'به حساب آزمایشی خوش آمدید.' });
    }
    if (pathname === '/api/auth/logout' && method === 'POST') {
      state.session.customerId = '';
      state.session.guestPhone = '';
      return persist({ authenticated: false });
    }
    if (pathname === '/api/auth/password/reset/request' && method === 'POST') {
      state.session.passwordOtp = { phone: phoneKey(body.phone), code: demoOtp, expiresAt: currentTime.getTime() + 10 * 60 * 1000 };
      return persist({ message: `کد بازیابی آزمایشی: ${demoOtp}` });
    }
    if (pathname === '/api/auth/password/reset' && method === 'POST') {
      const challenge = state.session.passwordOtp;
      const phone = phoneKey(body.phone);
      if (!challenge || challenge.phone !== phone || challenge.code !== String(body.code) || challenge.expiresAt <= currentTime.getTime()) {
        throw new Error('کد آزمایشی معتبر نیست یا منقضی شده است.');
      }
      const user = state.users.find((item) => item.phone === phone);
      if (!user) throw new Error('حساب آزمایشی با این شماره پیدا نشد.');
      if (String(body.password || '').length < 10) throw new Error('رمز جدید باید حداقل ۱۰ نویسه داشته باشد.');
      user.passwordHash = await hashPassword(String(body.password));
      state.session.passwordOtp = null;
      state.session.customerId = user._id;
      return persist({ message: 'رمز حساب آزمایشی تغییر کرد.' });
    }
    if (pathname === '/api/auth/password' && method === 'PATCH') {
      const user = requireAccount(state);
      if (user.passwordHash !== await hashPassword(String(body.currentPassword || ''))) throw new Error('رمز فعلی درست نیست.');
      if (String(body.newPassword || '').length < 10) throw new Error('رمز جدید باید حداقل ۱۰ نویسه داشته باشد.');
      user.passwordHash = await hashPassword(String(body.newPassword));
      return persist({ message: 'رمز حساب آزمایشی تغییر کرد.' });
    }
    if (pathname === '/api/booking/otp/request' && method === 'POST') {
      const phone = phoneKey(body.phone);
      if (phone.length < 8) throw new Error('شماره موبایل معتبر وارد کنید.');
      state.session.bookingOtp = { phone, code: demoOtp, expiresAt: currentTime.getTime() + 10 * 60 * 1000 };
      return persist({ message: `کد تأیید آزمایشی: ${demoOtp}` });
    }
    if (pathname === '/api/booking/otp/verify' && method === 'POST') {
      const challenge = state.session.bookingOtp;
      const phone = phoneKey(body.phone);
      if (!challenge || challenge.phone !== phone || challenge.code !== String(body.code) || challenge.expiresAt <= currentTime.getTime()) {
        throw new Error('کد تأیید آزمایشی معتبر نیست یا منقضی شده است.');
      }
      state.session.guestPhone = phone;
      state.session.bookingOtp = null;
      return persist({ verified: true, message: 'شماره در حالت آزمایشی تأیید شد.' });
    }
    if (pathname === '/api/account/activity' && method === 'GET') {
      const user = requireAccount(state);
      return {
        appointments: clone(state.appointments.filter((item) => item.customer === user._id).sort((a, b) => b.startsAt.localeCompare(a.startsAt))),
        orders: clone(state.orders.filter((item) => item.customer === user._id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((item) => attachedOrder(state, item)))
      };
    }
    if (pathname === '/api/guest/appointments' && method === 'GET') {
      if (!state.session.guestPhone) throw new Error('برای مشاهده‌ی سوابق، شماره را با کد آزمایشی تأیید کنید.');
      return {
        appointments: clone(state.appointments.filter((item) => phoneKey(item.phone) === state.session.guestPhone)),
        orders: clone(state.orders.filter((item) => phoneKey(item.phone) === state.session.guestPhone).map((item) => attachedOrder(state, item)))
      };
    }
    const appointmentAction = pathname.match(/^\/api\/(account|guest)\/appointments\/([^/]+)\/(cancel|reschedule)$/);
    if (appointmentAction && method === 'PATCH') {
      const [, scope, id, action] = appointmentAction;
      const allowedPhone = scope === 'guest' ? state.session.guestPhone : '';
      const user = scope === 'account' ? requireAccount(state) : null;
      const appointment = state.appointments.find((item) => item._id === id
        && (scope === 'guest' ? phoneKey(item.phone) === allowedPhone : item.customer === user._id));
      if (!appointment || !['pending', 'approved'].includes(appointment.status) || new Date(appointment.startsAt) <= currentTime) {
        throw new Error('این نوبت آزمایشی پیدا نشد یا دیگر قابل تغییر نیست.');
      }
      if (action === 'cancel') {
        appointment.status = 'cancelled';
        return persist({ message: 'نوبت آزمایشی لغو شد.', appointment: { id, status: appointment.status } });
      }
      const startsAt = new Date(body.startsAt);
      const ids = appointment.serviceItems.map((item) => item.service);
      if (!Number.isFinite(startsAt.getTime()) || !availableSlots(state, startsAt.toISOString().slice(0, 10), ids, currentTime).includes(startsAt.toISOString())) {
        throw new Error('زمان جدید در حالت آزمایشی آزاد نیست؛ زمان دیگری انتخاب کنید.');
      }
      appointment.startsAt = startsAt.toISOString();
      appointment.endsAt = new Date(startsAt.getTime() + serviceDuration(state, ids) * 60000).toISOString();
      return persist({ message: 'زمان نوبت آزمایشی تغییر کرد.', appointment: { id, startsAt: appointment.startsAt } });
    }
    if (pathname === '/api/appointments' && method === 'POST') {
      const phone = phoneKey(body.phone);
      if (!state.session.guestPhone || state.session.guestPhone !== phone) throw new Error('ابتدا شماره را با کد آزمایشی تأیید کنید.');
      const name = String(body.name || '').trim();
      const serviceIds = Array.isArray(body.serviceIds) ? [...new Set(body.serviceIds)] : [];
      if (name.length < 2) throw new Error('نام خود را وارد کنید.');
      const duration = serviceDuration(state, serviceIds);
      const startsAt = new Date(body.startsAt);
      if (!Number.isFinite(startsAt.getTime()) || !availableSlots(state, startsAt.toISOString().slice(0, 10), serviceIds, currentTime).includes(startsAt.toISOString())) {
        throw new Error('این زمان آزمایشی دیگر آزاد نیست؛ یک زمان دیگر انتخاب کنید.');
      }
      const services = serviceIds.map((id) => state.services.find((item) => item._id === id));
      const appointment = {
        _id: makeId(state), customerName: name, phone,
        service: serviceIds[0], serviceName: services.map((item) => item.name).join('، '),
        servicePrice: services.reduce((sum, item) => sum + Number(item.price), 0),
        serviceItems: services.map((item) => ({ service: item._id, name: item.name, price: item.price, duration: item.duration })),
        startsAt: startsAt.toISOString(), endsAt: new Date(startsAt.getTime() + duration * 60000).toISOString(),
        status: 'pending', createdAt: currentTime.toISOString(), isDemo: true
      };
      state.appointments.push(appointment);
      const user = state.users.find((item) => item._id === state.session.customerId);
      if (user?.phone === phone) appointment.customer = user._id;
      return persist({ message: 'نوبت آزمایشی ثبت شد؛ پیامک واقعی ارسال نمی‌شود.', appointment: { id: appointment._id, status: appointment.status } });
    }
    if (pathname === '/api/reviews' && method === 'POST') {
      const review = {
        _id: makeId(state), name: String(body.name || '').trim(), avatar: String(body.avatar || ''),
        text: String(body.text || '').trim(), rating: Number(body.rating),
        approved: false, isDemo: true, createdAt: currentTime.toISOString()
      };
      if (review.name.length < 2 || review.text.length < 8 || review.rating < 1 || review.rating > 5) throw new Error('نام، متن و امتیاز نظر را بررسی کنید.');
      state.reviews.push(review);
      return persist({ message: 'نظر آزمایشی ثبت شد و برای نمایش باید در پنل تأیید شود.' });
    }
    if (pathname === '/api/orders' && method === 'POST') {
      const name = String(body.name || '').trim();
      const phone = phoneKey(body.phone);
      const address = String(body.address || '').trim();
      if (name.length < 2 || phone.length < 8 || address.length < 10) throw new Error('نام، شماره‌ی موبایل و نشانی کامل را وارد کنید.');
      if (!state.shop.shippingConfigured) throw new Error('هزینه‌ی ارسال آزمایشی در تنظیمات فعال نیست.');
      if (!Array.isArray(body.items) || !body.items.length) throw new Error('سبد خرید خالی است.');
      const items = body.items.map(({ productId, quantity }) => {
        const product = state.products.find((item) => item._id === productId && item.active);
        const count = Number(quantity);
        if (!product || !Number.isInteger(count) || count < 1 || product.stock < count || product.price < 1) {
          throw new Error('موجودی یا قیمت آزمایشی یکی از محصولات کافی نیست.');
        }
        return { product: product._id, name: product.name, price: product.price, quantity: count };
      });
      for (const item of items) state.products.find((product) => product._id === item.product).stock -= item.quantity;
      const totalPrice = items.reduce((sum, item) => sum + item.price * item.quantity, 0) + Number(state.shop.shippingFee || 0);
      const user = state.users.find((item) => item._id === state.session.customerId);
      const order = {
        _id: makeId(state), ...(user ? { customer: user._id } : {}),
        customerName: name, phone, address, items,
        shippingFee: Number(state.shop.shippingFee || 0), totalPrice,
        status: 'paid', referenceId: `DEMO-${state.counter}`, createdAt: currentTime.toISOString(), isDemo: true
      };
      state.orders.push(order);
      return persist({ paymentUrl: `./index.html?payment=success&demoOrder=${encodeURIComponent(order._id)}`, order: { id: order._id, status: order.status }, message: 'پرداخت آزمایشی انجام شد.' });
    }
    const returnMatch = pathname.match(/^\/api\/orders\/([^/]+)\/returns$/);
    if (returnMatch && method === 'POST') {
      const order = state.orders.find((item) => item._id === returnMatch[1]);
      const user = state.users.find((item) => item._id === state.session.customerId);
      const allowed = order && (user ? order.customer === user._id : state.session.guestPhone && phoneKey(order.phone) === state.session.guestPhone);
      if (!allowed || !['paid', 'fulfilled'].includes(order.status)) throw new Error('سفارش آزمایشی پرداخت‌شده‌ای برای این حساب یا شماره پیدا نشد.');
      if (!state.shop.returnsPolicy?.trim()) throw new Error('سیاست مرجوعی آزمایشی را ابتدا در پنل ثبت کنید.');
      if (state.returns.some((item) => item.order === order._id)) throw new Error('برای این سفارش آزمایشی درخواست مرجوعی ثبت شده است.');
      const reason = String(body.reason || '').trim();
      if (reason.length < 8) throw new Error('دلیل درخواست را با حداقل ۸ نویسه توضیح دهید.');
      const request = {
        _id: makeId(state), order: order._id, customer: order.customer,
        customerName: order.customerName, phone: order.phone, reason,
        status: 'requested', createdAt: currentTime.toISOString(), isDemo: true
      };
      state.returns.push(request);
      return persist({
        message: 'درخواست آزمایشی برای بررسی ثبت شد؛ هیچ بازپرداخت واقعی انجام نمی‌شود.',
        returnRequest: { id: request._id, status: request.status, reason: request.reason, createdAt: request.createdAt }
      });
    }
    if (pathname === '/api/admin/me' && method === 'GET') return { authenticated: state.session.admin };
    if (pathname === '/api/admin/login' && method === 'POST') {
      if (String(body.email || '').trim().toLowerCase() !== 'demo@ilnoiz.local' || String(body.password || '') !== 'ilnoiz-demo') {
        throw new Error('برای ورود آزمایشی از ایمیل و رمز نمایش‌داده‌شده استفاده کنید.');
      }
      state.session.admin = true;
      return persist({ authenticated: true });
    }
    if (pathname === '/api/admin/logout' && method === 'POST') {
      requireAdmin(state);
      state.session.admin = false;
      return persist({ authenticated: false });
    }
    if (pathname === '/api/admin/data' && method === 'GET') {
      requireAdmin(state);
      const appointments = [...state.appointments].sort((a, b) => b.startsAt.localeCompare(a.startsAt));
      const orders = [...state.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((item) => attachedOrder(state, item));
      const appointmentResult = paginate(appointments, Number(url.searchParams.get('appointmentsPage') || 1));
      const orderResult = paginate(orders, Number(url.searchParams.get('ordersPage') || 1));
      const revenue = state.appointments.filter((item) => ['approved', 'completed'].includes(item.status))
        .reduce((sum, item) => sum + Number(item.servicePrice || 0), 0);
      return {
        shop: clone(state.shop),
        stats: {
          appointments: state.appointments.length,
          pending: state.appointments.filter((item) => item.status === 'pending').length,
          revenue
        },
        recentAppointments: clone(appointments.slice(0, 5)),
        appointments: clone(appointmentResult.items),
        orders: clone(orderResult.items),
        pagination: { appointments: appointmentResult.pagination, orders: orderResult.pagination },
        services: clone(state.services),
        products: clone(state.products),
        portfolio: clone(state.portfolio),
        reviews: clone([...state.reviews].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
      };
    }
    if (pathname === '/api/admin/images/upload' && method === 'POST') {
      requireAdmin(state);
      return { image: await uploadImage(body) };
    }
    if (pathname === '/api/admin/settings' && method === 'PUT') {
      requireAdmin(state);
      state.shop = {
        ...state.shop, ...body,
        shippingConfigured: Boolean(body.shippingConfigured),
        shippingFee: body.shippingFee === null ? null : Number(body.shippingFee),
        scheduleConfigured: Object.keys(body.hours || {}).length > 0,
        hours: body.hours || {},
        holidays: body.holidays || []
      };
      state.shopUpdatedAt = currentTime.toISOString();
      return persist({ shop: clone(state.shop) });
    }
    const reviewAction = pathname.match(/^\/api\/admin\/reviews\/([^/]+)$/);
    if (reviewAction && ['PATCH', 'DELETE'].includes(method)) {
      requireAdmin(state);
      const index = state.reviews.findIndex((item) => item._id === reviewAction[1]);
      if (index < 0) throw new Error('نظر آزمایشی پیدا نشد.');
      if (method === 'DELETE') state.reviews.splice(index, 1);
      else state.reviews[index].approved = Boolean(body.approved);
      return persist({ review: state.reviews[index] || null });
    }
    const appointmentAdmin = pathname.match(/^\/api\/admin\/appointments\/([^/]+)$/);
    if (appointmentAdmin && method === 'PATCH') {
      requireAdmin(state);
      const appointment = state.appointments.find((item) => item._id === appointmentAdmin[1]);
      if (!appointment || !['pending', 'approved', 'cancelled', 'completed'].includes(body.status)) throw new Error('تغییر وضعیت نوبت آزمایشی معتبر نیست.');
      appointment.status = body.status;
      return persist({ appointment: clone(appointment) });
    }
    const orderAdmin = pathname.match(/^\/api\/admin\/orders\/([^/]+)$/);
    if (orderAdmin && method === 'PATCH') {
      requireAdmin(state);
      const order = state.orders.find((item) => item._id === orderAdmin[1]);
      if (!order || order.status !== 'paid' || body.status !== 'fulfilled') throw new Error('فقط سفارش آزمایشی پرداخت‌شده را می‌توان تحویل‌شده ثبت کرد.');
      order.status = 'fulfilled';
      return persist({ order: clone(order) });
    }
    const returnAdmin = pathname.match(/^\/api\/admin\/return-requests\/([^/]+)$/);
    if (returnAdmin && method === 'PATCH') {
      requireAdmin(state);
      const request = state.returns.find((item) => item._id === returnAdmin[1]);
      if (!request || !canTransitionReturn(request.status, body.status)) throw new Error('تغییر وضعیت درخواست آزمایشی با گردش کار سازگار نیست.');
      request.status = body.status;
      request.reviewedAt = currentTime.toISOString();
      return persist({ returnRequest: clone(request) });
    }
    const resource = pathname.match(/^\/api\/admin\/(services|products|portfolio)(?:\/([^/]+))?$/);
    if (resource && ['POST', 'PUT', 'DELETE'].includes(method)) {
      requireAdmin(state);
      const [, type, id] = resource;
      const collection = state[type];
      if (method === 'DELETE') {
        const index = collection.findIndex((item) => item._id === id);
        if (index < 0) throw new Error('مورد آزمایشی پیدا نشد.');
        collection.splice(index, 1);
        return persist({ deleted: true });
      }
      const values = { ...body };
      if (type === 'services') {
        values.duration = Number(values.duration);
        values.price = Number(values.price);
      }
      if (type === 'products') {
        values.price = Number(values.price);
        values.stock = Number(values.stock);
      }
      if (type === 'portfolio' && !values.image) values.image = './images/demo-gallery.svg';
      const index = id ? collection.findIndex((item) => item._id === id) : -1;
      if (id && index < 0) throw new Error('مورد آزمایشی پیدا نشد.');
      const record = {
        ...(index >= 0 ? collection[index] : {}),
        ...values,
        _id: id || makeId(state),
        active: values.active === false || values.active === 'false' ? false : true,
        updatedAt: currentTime.toISOString(),
        ...(index < 0 ? { createdAt: currentTime.toISOString(), isDemo: true } : {})
      };
      if (index >= 0) collection[index] = record;
      else collection.push(record);
      return persist(clone(record));
    }
    throw new Error(`این عملیات در حالت آزمایشی تعریف نشده است: ${method} ${pathname}`);
  }

  function reset() {
    storage.removeItem(stateKey);
    storage.removeItem('jjcut-cart');
    storage.removeItem('jjcut-favorites');
  }

  return { request, reset };
}

let demoApi;

function getDemoApi() {
  if (typeof window === 'undefined') throw new Error('حالت آزمایشی فقط در مرورگر در دسترس است.');
  if (!demoApi) demoApi = createDemoApi();
  return demoApi;
}

export const demoRequest = (...args) => getDemoApi().request(...args);

export function resetDemoData() {
  getDemoApi().reset();
}

export { createDemoApi };
