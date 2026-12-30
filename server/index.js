import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import {
  Admin, Appointment, Customer, Order, PortfolioItem, Product, Review, Service, Setting, SlotLock
} from './models.js';
import { availability, getShop, publicShopStatus } from './shop-hours.js';
import { initializeData } from './seed.js';
import { sendSms } from './integrations/kavenegar.js';
import { createZarinpalPayment, isZarinpalConfigured, verifyZarinpalPayment } from './integrations/zarinpal.js';

const app = express();
const port = Number(process.env.PORT) || 3000;
const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(root, '../public');
const uploadDir = path.join(publicDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      imgSrc: ["'self'", 'data:', 'https:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: null
    }
  }
}));
app.use(express.json({ limit: '1mb' }));
app.use(session({
  name: 'jjcut.sid',
  secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/jj-cut' }),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
const validId = (id) => mongoose.isValidObjectId(id);
const isHttpUrl = (value) => {
  try { return ['http:', 'https:'].includes(new URL(value).protocol); }
  catch { return false; }
};
const cleanText = (value, max = 500) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const normalizePhone = (value) => cleanText(value, 20)
  .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
  .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
const validPhone = (value) => /^\+?[0-9][0-9\s()-]{7,18}$/.test(value);
const normalizedPhoneKey = (value) => value.replace(/[\s()-]/g, '');
const publicBaseUrl = () => {
  const configured = process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${port}`;
  const parsed = new URL(configured);
  if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('PUBLIC_BASE_URL must use HTTP or HTTPS.');
  return parsed.origin;
};
const notifySms = async (phone, message) => {
  try {
    const result = await sendSms(phone, message);
    if (!result.sent && result.reason === 'not_configured') {
      console.warn('SMS not sent: configure KAVENEGAR_API_KEY to enable notifications.');
    }
  } catch (error) {
    console.error('SMS delivery failed:', error);
  }
};
const csrfToken = (req) => {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.csrfToken;
};
const requireCsrf = (req, res, next) => {
  if (req.get('x-csrf-token') && req.get('x-csrf-token') === req.session.csrfToken) return next();
  return res.status(403).json({ error: 'درخواست معتبر نیست؛ صفحه را تازه‌سازی کنید.' });
};
const requireAdmin = (req, res, next) => req.session.adminId
  ? next()
  : res.status(401).json({ error: 'برای ادامه وارد پنل مدیریت شوید.' });
const getBody = (req) => req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
const localToNumbers = (value) => Number.isFinite(Number(value)) ? Number(value) : null;

app.get('/api/csrf', (req, res) => res.json({ token: csrfToken(req) }));

app.get('/api/public', asyncRoute(async (_req, res) => {
  const [services, products, portfolio, reviews, shop] = await Promise.all([
    Service.find({ active: true }).sort({ order: 1, createdAt: 1 }).lean(),
    Product.find({ active: true }).sort({ createdAt: -1 }).lean(),
    PortfolioItem.find({ active: true }).sort({ order: 1, createdAt: -1 }).lean(),
    Review.find({ approved: true }).sort({ isDemo: 1, createdAt: -1 }).limit(20).lean(),
    getShop()
  ]);
  res.json({
    services, products, portfolio, reviews, shop,
    status: await publicShopStatus(shop)
  });
}));

app.get('/api/status', asyncRoute(async (_req, res) => {
  const shop = await getShop();
  res.json(await publicShopStatus(shop));
}));

app.get('/api/availability', asyncRoute(async (req, res) => {
  const { date } = req.query;
  const requestedIds = typeof req.query.serviceIds === 'string'
    ? req.query.serviceIds.split(',')
    : [req.query.serviceId];
  if (!requestedIds.length || requestedIds.length > 20
    || requestedIds.some((id) => !validId(id))
    || new Set(requestedIds).size !== requestedIds.length) {
    return res.status(400).json({ error: 'خدمت‌های انتخاب‌شده معتبر نیستند.' });
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(Date.parse(`${date}T12:00:00Z`))
    || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date) {
    return res.status(400).json({ error: 'تاریخ انتخاب‌شده معتبر نیست.' });
  }
  const foundServices = await Service.find({ _id: { $in: requestedIds }, active: true }).lean();
  if (foundServices.length !== requestedIds.length) return res.status(404).json({ error: 'یکی از خدمت‌های انتخاب‌شده در دسترس نیست.' });
  const services = new Map(foundServices.map((service) => [String(service._id), service]));
  const duration = requestedIds.reduce((total, id) => total + services.get(id).duration, 0);
  res.json({ slots: await availability(date, duration) });
}));

app.post('/api/appointments', requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const customerName = cleanText(body.name, 100);
  const phone = normalizePhone(body.phone);
  const startsAt = new Date(body.startsAt);
  if (customerName.length < 2) return res.status(400).json({ error: 'نام را به‌درستی وارد کنید.' });
  if (!validPhone(phone)) return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  const requestedIds = Array.isArray(body.serviceIds) ? body.serviceIds : [body.serviceId];
  if (!requestedIds.length || requestedIds.length > 20
    || requestedIds.some((id) => typeof id !== 'string' || !validId(id))
    || new Set(requestedIds).size !== requestedIds.length
    || Number.isNaN(startsAt.getTime())) {
    return res.status(400).json({ error: 'اطلاعات نوبت معتبر نیست.' });
  }
  const foundServices = await Service.find({ _id: { $in: requestedIds }, active: true }).lean();
  if (foundServices.length !== requestedIds.length) return res.status(404).json({ error: 'یکی از خدمت‌های انتخاب‌شده در دسترس نیست.' });
  const servicesById = new Map(foundServices.map((service) => [String(service._id), service]));
  const services = requestedIds.map((id) => servicesById.get(id));
  const duration = services.reduce((total, service) => total + service.duration, 0);
  const totalPrice = services.reduce((total, service) => total + service.price, 0);
  const serviceName = services.map((service) => service.name).join('، ');
  const shop = await getShop();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: shop.timezone || 'Asia/Tehran',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(startsAt);
  const availableSlots = await availability(date, duration);
  if (!availableSlots.includes(startsAt.toISOString())) {
    return res.status(409).json({ error: 'این ساعت دیگر در دسترس نیست. لطفاً زمان دیگری انتخاب کنید.' });
  }

  const endsAt = new Date(startsAt.getTime() + duration * 60000);
  const appointment = await Appointment.create({
    customerName, phone, service: services[0]._id, serviceName,
    servicePrice: totalPrice, startsAt, endsAt,
    serviceItems: services.map((service) => ({
      service: service._id, name: service.name, price: service.price, duration: service.duration
    }))
  });
  const firstSlot = Math.floor(startsAt.getTime() / 900000) * 900000;
  const locks = [];
  for (let time = firstSlot; time < endsAt.getTime(); time += 900000) {
    locks.push({ slot: new Date(time), appointment: appointment._id });
  }
  try {
    await SlotLock.insertMany(locks);
  } catch (error) {
    await SlotLock.deleteMany({ appointment: appointment._id });
    await Appointment.deleteOne({ _id: appointment._id });
    if (error.code === 11000 || error.writeErrors?.some((item) => item.code === 11000)) {
      return res.status(409).json({ error: 'این ساعت به‌تازگی رزرو شد. زمان دیگری انتخاب کنید.' });
    }
    throw error;
  }
  res.status(201).json({
    message: 'درخواست نوبت شما ثبت شد؛ برای هماهنگی نهایی با شما تماس می‌گیریم.',
    appointment: { id: appointment._id, name: appointment.customerName, service: serviceName, startsAt }
  });
  void notifySms(phone, `درخواست نوبت ILNOIZ /CUT ثبت شد. زمان پیشنهادی: ${new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: shop.timezone || 'Asia/Tehran'
  }).format(startsAt)}. برای هماهنگی با آرایشگاه تماس بگیرید.`);
}));

app.post('/api/reviews', requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const name = cleanText(body.name, 80);
  const avatar = cleanText(body.avatar, 500);
  const text = cleanText(body.text, 800);
  const rating = Number(body.rating);
  if (name.length < 2 || text.length < 8 || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'نام، متن نظر و امتیاز معتبر وارد کنید.' });
  }
  if (avatar && !/^https:\/\//i.test(avatar)) {
    return res.status(400).json({ error: 'نشانی تصویر باید با https آغاز شود.' });
  }
  await Review.create({ name, avatar, text, rating });
  res.status(201).json({ message: 'نظر شما ثبت شد و پس از بررسی نمایش داده می‌شود.' });
}));

const customerLoginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false,
  message: { error: 'تعداد تلاش‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.' }
});
const publicCustomer = (customer) => ({
  id: String(customer._id),
  name: customer.name,
  phone: customer.phone
});
app.get('/api/auth/me', asyncRoute(async (req, res) => {
  if (!req.session.customerId) return res.json({ authenticated: false });
  const customer = await Customer.findById(req.session.customerId).select('name phone').lean();
  if (!customer) {
    delete req.session.customerId;
    return res.json({ authenticated: false });
  }
  res.json({ authenticated: true, user: publicCustomer(customer) });
}));
app.post('/api/auth/register', customerLoginLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const name = cleanText(body.name, 100);
  const phone = normalizedPhoneKey(normalizePhone(body.phone));
  const password = typeof body.password === 'string' ? body.password : '';
  if (name.length < 2 || !validPhone(phone) || password.length < 10 || password.length > 128) {
    return res.status(400).json({ error: 'نام، شماره موبایل معتبر و رمز عبور حداقل ۱۰ نویسه‌ای وارد کنید.' });
  }
  const customer = await Customer.create({
    name,
    phone,
    passwordHash: await bcrypt.hash(password, 12)
  }).catch((error) => {
    if (error.code === 11000) return null;
    throw error;
  });
  if (!customer) return res.status(409).json({ error: 'برای این شماره موبایل قبلاً حساب ساخته شده است؛ وارد شوید.' });
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.customerId = String(customer._id);
  res.status(201).json({
    authenticated: true,
    user: publicCustomer(customer),
    csrfToken: csrfToken(req),
    message: 'حساب کاربری شما با موفقیت ساخته شد.'
  });
}));
app.post('/api/auth/login', customerLoginLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const phone = normalizedPhoneKey(normalizePhone(body.phone));
  const password = typeof body.password === 'string' ? body.password : '';
  const customer = validPhone(phone) ? await Customer.findOne({ phone }) : null;
  if (!customer || !(await bcrypt.compare(password, customer.passwordHash))) {
    return res.status(401).json({ error: 'شماره موبایل یا رمز عبور صحیح نیست.' });
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.customerId = String(customer._id);
  res.json({
    authenticated: true,
    user: publicCustomer(customer),
    csrfToken: csrfToken(req),
    message: 'با موفقیت وارد حساب کاربری شدید.'
  });
}));
app.post('/api/auth/logout', requireCsrf, asyncRoute(async (req, res) => {
  delete req.session.customerId;
  delete req.session.csrfToken;
  req.session.save((error) => {
    if (error) return res.status(500).json({ error: 'خروج از حساب انجام نشد؛ دوباره تلاش کنید.' });
    res.json({ authenticated: false });
  });
}));

async function releaseOrderReservation(order, status) {
  const result = await Order.updateOne(
    { _id: order._id, status: 'payment_pending' },
    { $set: { status } }
  );
  if (!result.modifiedCount) return false;
  await Promise.all(order.items.map(({ product, quantity }) =>
    Product.updateOne({ _id: product }, { $inc: { stock: quantity } })));
  return true;
}

app.post('/api/orders', requireCsrf, asyncRoute(async (req, res) => {
  if (!isZarinpalConfigured()) {
    return res.status(503).json({ error: 'درگاه پرداخت هنوز پیکربندی نشده است؛ فروش آنلاین موقتاً غیرفعال است.' });
  }
  const expiredOrders = await Order.find({
    status: 'payment_pending',
    reservationExpiresAt: { $lte: new Date() }
  }).limit(50);
  for (const expiredOrder of expiredOrders) {
    await releaseOrderReservation(expiredOrder, 'expired');
  }
  const body = getBody(req);
  const customerName = cleanText(body.name, 100);
  const phone = normalizedPhoneKey(normalizePhone(body.phone));
  const address = cleanText(body.address, 500);
  const requestedItems = Array.isArray(body.items) ? body.items : [];
  if (customerName.length < 2 || !validPhone(phone) || address.length < 10
    || !requestedItems.length || requestedItems.length > 20) {
    return res.status(400).json({ error: 'نام، شماره تماس، نشانی کامل و محصولات سبد را بررسی کنید.' });
  }
  const quantities = new Map();
  for (const item of requestedItems) {
    if (!validId(item?.productId) || !Number.isInteger(Number(item.quantity))
      || Number(item.quantity) < 1 || Number(item.quantity) > 20) {
      return res.status(400).json({ error: 'یکی از محصولات یا تعداد انتخابی معتبر نیست.' });
    }
    const productId = String(item.productId);
    if (quantities.has(productId)) return res.status(400).json({ error: 'محصول تکراری در سبد خرید وجود دارد.' });
    quantities.set(productId, Number(item.quantity));
  }
  const products = await Product.find({ _id: { $in: [...quantities.keys()] }, active: true }).lean();
  if (products.length !== quantities.size) return res.status(409).json({ error: 'یکی از محصولات دیگر برای فروش در دسترس نیست.' });
  const items = products.map((product) => ({
    product: product._id,
    name: product.name,
    price: product.price,
    quantity: quantities.get(String(product._id))
  }));
  if (items.some((item) => !Number.isSafeInteger(item.price) || item.price < 1
    || item.quantity > products.find((product) => String(product._id) === String(item.product)).stock)) {
    return res.status(409).json({ error: 'قیمت یا موجودی یکی از محصولات کامل نیست؛ سبد را به‌روزرسانی کنید.' });
  }
  const phoneOnSession = req.session.customerId
    ? await Customer.findById(req.session.customerId).select('phone').lean()
    : null;
  if (phoneOnSession && phoneOnSession.phone !== phone) {
    return res.status(400).json({ error: 'شماره موبایل سفارش باید با حساب کاربری واردشده یکسان باشد.' });
  }

  const totalPrice = items.reduce((total, item) => total + item.price * item.quantity, 0);
  if (!Number.isSafeInteger(totalPrice) || totalPrice > Math.floor(Number.MAX_SAFE_INTEGER / 10)) {
    return res.status(400).json({ error: 'مبلغ کل سفارش برای پرداخت آنلاین معتبر نیست.' });
  }
  const expiresAt = new Date(Date.now() + 20 * 60 * 1000);
  const reserved = [];
  let orderCreated = false;
  try {
    for (const item of items) {
      const result = await Product.updateOne(
        { _id: item.product, active: true, price: item.price, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } }
      );
      if (!result.modifiedCount) throw new Error('موجودی یکی از محصولات همین حالا تغییر کرده است.');
      reserved.push(item);
    }
    const order = await Order.create({
      customer: phoneOnSession?._id,
      customerName,
      phone,
      address,
      items,
      totalPrice,
      reservationExpiresAt: expiresAt
    });
    orderCreated = true;
    try {
      const payment = await createZarinpalPayment({
        amountToman: order.totalPrice,
        description: `سفارش ILNOIZ /CUT ${order._id}`,
        mobile: phone,
        callbackUrl: `${publicBaseUrl()}/api/payments/zarinpal/callback?order=${encodeURIComponent(order._id)}`
      });
      order.authority = payment.authority;
      await order.save();
      res.status(201).json({ paymentUrl: payment.paymentUrl, orderId: String(order._id) });
    } catch (error) {
      await releaseOrderReservation(order, 'payment_failed');
      console.error('Zarinpal payment request failed:', error);
      return res.status(502).json({ error: 'ایجاد پیوند پرداخت ناموفق بود؛ مبلغی از شما کسر نشده است. دوباره تلاش کنید.' });
    }
  } catch (error) {
    if (reserved.length && !orderCreated) {
      await Promise.all(reserved.map(({ product, quantity }) =>
        Product.updateOne({ _id: product }, { $inc: { stock: quantity } })));
    }
    if (error.message === 'موجودی یکی از محصولات همین حالا تغییر کرده است.') {
      return res.status(409).json({ error: error.message });
    }
    throw error;
  }
}));

app.get('/api/payments/zarinpal/callback', asyncRoute(async (req, res) => {
  const orderId = typeof req.query.order === 'string' ? req.query.order : '';
  const authority = typeof req.query.Authority === 'string' ? req.query.Authority : '';
  const order = validId(orderId) ? await Order.findById(orderId) : null;
  const redirect = (result) => res.redirect(303, `${publicBaseUrl()}/index.html?payment=${result}`);
  if (!order || !authority || order.authority !== authority) return redirect('failed');
  if (order.status === 'paid') return redirect('success');
  if (order.status !== 'payment_pending') return redirect('failed');
  if (req.query.Status !== 'OK') {
    await releaseOrderReservation(order, 'payment_failed');
    return redirect('failed');
  }
  try {
    const verification = await verifyZarinpalPayment({
      authority,
      amountToman: order.totalPrice
    });
    if (!verification.verified) {
      await releaseOrderReservation(order, 'payment_failed');
      return redirect('failed');
    }
    const result = await Order.updateOne(
      { _id: order._id, status: 'payment_pending', authority },
      { $set: { status: 'paid', referenceId: verification.referenceId } }
    );
    if (result.modifiedCount) {
      void notifySms(order.phone, `پرداخت سفارش ${order._id} در ILNOIZ /CUT تأیید شد. کد پیگیری: ${verification.referenceId}`);
      return redirect('success');
    }
    const current = await Order.findById(order._id).select('status').lean();
    return redirect(current?.status === 'paid' ? 'success' : 'failed');
  } catch (error) {
    console.error('Zarinpal verification failed:', error);
    return redirect('pending');
  }
}));

app.get('/api/admin/me', (req, res) => res.json({ authenticated: Boolean(req.session.adminId) }));
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: true, legacyHeaders: false,
  message: { error: 'تعداد تلاش‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.' }
});
app.post('/api/admin/login', loginLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const email = cleanText(getBody(req).email, 254).toLowerCase();
  const password = typeof getBody(req).password === 'string' ? getBody(req).password : '';
  const admin = await Admin.findOne({ email });
  if (!admin || !(await bcrypt.compare(password, admin.passwordHash))) {
    return res.status(401).json({ error: 'ایمیل یا رمز عبور صحیح نیست.' });
  }
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.adminId = String(admin._id);
  res.json({ authenticated: true, csrfToken: csrfToken(req) });
}));
app.post('/api/admin/logout', requireCsrf, requireAdmin, asyncRoute(async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy((error) => error ? reject(error) : resolve()));
  res.clearCookie('jjcut.sid');
  res.json({ authenticated: false });
}));

app.get('/api/admin/data', requireAdmin, asyncRoute(async (_req, res) => {
  const [services, products, portfolio, reviews, appointments, orders, shop, totals] = await Promise.all([
    Service.find().sort({ order: 1, createdAt: 1 }).lean(),
    Product.find().sort({ createdAt: -1 }).lean(),
    PortfolioItem.find().sort({ order: 1, createdAt: -1 }).lean(),
    Review.find().sort({ createdAt: -1 }).lean(),
    Appointment.find().sort({ startsAt: -1 }).limit(200).lean(),
    Order.find().sort({ createdAt: -1 }).limit(200).lean(),
    getShop(),
    Appointment.aggregate([
      { $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
        revenue: {
          $sum: {
            $cond: [{ $in: ['$status', ['approved', 'completed']] }, '$servicePrice', 0]
          }
        }
      } }
    ])
  ]);
  const stats = totals[0] || { total: 0, pending: 0, revenue: 0 };
  res.json({
    services, products, portfolio, reviews, appointments, orders, shop,
    stats: {
      appointments: stats.total,
      pending: stats.pending,
      revenue: stats.revenue
    }
  });
}));

const collections = {
  services: { model: Service, fields: ['name', 'description', 'duration', 'price', 'active', 'order'] },
  products: { model: Product, fields: ['name', 'description', 'price', 'image', 'stock', 'active'] },
  portfolio: { model: PortfolioItem, fields: ['title', 'category', 'image', 'active', 'order'] }
};
function sanitizeRecord(type, body) {
  const { fields } = collections[type];
  const value = {};
  for (const field of fields) {
    if (!(field in body)) continue;
    if (['name', 'description', 'title', 'image', 'category'].includes(field)) {
      value[field] = cleanText(body[field], ['description', 'image'].includes(field) ? 500 : 300);
    } else if (['active'].includes(field)) {
      value[field] = body[field] === true || body[field] === 'true';
    } else {
      value[field] = localToNumbers(body[field]);
    }
  }
  return value;
}
function validImageSource(value) {
  if (!value) return true;
  if (/^\/uploads\/[a-zA-Z0-9-]+\.(?:jpe?g|png|webp)$/i.test(value)) return true;
  return isHttpUrl(value) && /^https:\/\//i.test(value);
}

app.post('/api/admin/:type', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const collection = collections[req.params.type];
  if (!collection) return res.status(404).json({ error: 'بخش موردنظر پیدا نشد.' });
  const value = sanitizeRecord(req.params.type, getBody(req));
  if (value.image !== undefined && !validImageSource(value.image)) {
    return res.status(400).json({ error: 'نشانی تصویر باید HTTPS یا فایل بارگذاری‌شده‌ی فروشگاه باشد.' });
  }
  const record = await collection.model.create(value);
  res.status(201).json(record);
}));
app.put('/api/admin/:type/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const collection = collections[req.params.type];
  if (!collection || !validId(req.params.id)) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const value = sanitizeRecord(req.params.type, getBody(req));
  if (value.image !== undefined && !validImageSource(value.image)) {
    return res.status(400).json({ error: 'نشانی تصویر باید HTTPS یا فایل بارگذاری‌شده‌ی فروشگاه باشد.' });
  }
  const record = await collection.model.findByIdAndUpdate(req.params.id, value, { new: true, runValidators: true });
  if (!record) return res.status(404).json({ error: 'مورد پیدا نشد.' });
  res.json(record);
}));
app.delete('/api/admin/:type/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const collection = collections[req.params.type];
  if (!collection || !validId(req.params.id)) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const record = await collection.model.findByIdAndDelete(req.params.id);
  if (!record) return res.status(404).json({ error: 'مورد پیدا نشد.' });
  res.json({ deleted: true });
}));

app.post('/api/admin/portfolio/upload', requireAdmin, requireCsrf, (req, res, next) => {
  const storage = multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, uploadDir),
    filename: (_req, file, callback) => callback(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
  });
  const upload = multer({
    storage,
    limits: { fileSize: 8 * 1024 * 1024 },
    fileFilter: (_req, file, callback) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
        return callback(new Error('فقط تصاویر JPG، PNG یا WebP پذیرفته می‌شوند.'));
      }
      callback(null, true);
    }
  }).single('image');
  upload(req, res, (error) => {
    if (error) return next(error);
    if (!req.file) return res.status(400).json({ error: 'یک تصویر برای بارگذاری انتخاب کنید.' });
    return res.status(201).json({ image: `/uploads/${req.file.filename}` });
  });
});

app.patch('/api/admin/reviews/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const approved = getBody(req).approved === true;
  const review = await Review.findByIdAndUpdate(req.params.id, { approved }, { new: true, runValidators: true });
  if (!review) return res.status(404).json({ error: 'نظر پیدا نشد.' });
  res.json(review);
}));
app.delete('/api/admin/reviews/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const review = await Review.findByIdAndDelete(req.params.id);
  if (!review) return res.status(404).json({ error: 'نظر پیدا نشد.' });
  res.json({ deleted: true });
}));
app.patch('/api/admin/appointments/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه معتبر نیست.' });
  const { status } = getBody(req);
  if (!['pending', 'approved', 'cancelled', 'completed'].includes(status)) {
    return res.status(400).json({ error: 'وضعیت نوبت معتبر نیست.' });
  }
  const appointment = await Appointment.findById(req.params.id);
  if (!appointment) return res.status(404).json({ error: 'نوبت پیدا نشد.' });
  if (['pending', 'approved'].includes(status) && appointment.status === 'cancelled') {
    const firstSlot = Math.floor(appointment.startsAt.getTime() / 900000) * 900000;
    const locks = [];
    for (let time = firstSlot; time < appointment.endsAt.getTime(); time += 900000) {
      locks.push({ slot: new Date(time), appointment: appointment._id });
    }
    try {
      await SlotLock.insertMany(locks);
    } catch (error) {
      await SlotLock.deleteMany({ appointment: appointment._id });
      if (error.code === 11000 || error.writeErrors?.some((item) => item.code === 11000)) {
        return res.status(409).json({ error: 'این بازه زمانی به نوبت دیگری اختصاص یافته است.' });
      }
      throw error;
    }
  }
  appointment.status = status;
  await appointment.save();
  if (status === 'cancelled') await SlotLock.deleteMany({ appointment: appointment._id });
  res.json(appointment);
}));
app.patch('/api/admin/orders/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه سفارش معتبر نیست.' });
  if (getBody(req).status !== 'fulfilled') {
    return res.status(400).json({ error: 'وضعیت سفارش معتبر نیست.' });
  }
  const order = await Order.findOneAndUpdate(
    { _id: req.params.id, status: 'paid' },
    { $set: { status: 'fulfilled' } },
    { new: true, runValidators: true }
  );
  if (!order) return res.status(409).json({ error: 'فقط سفارش پرداخت‌شده را می‌توان تکمیل کرد.' });
  res.json(order);
}));

app.put('/api/admin/settings', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  if (cleanText(body.name, 100).length < 2) {
    return res.status(400).json({ error: 'نام کسب‌وکار را وارد کنید.' });
  }
  if (body.manualStatus && !['auto', 'open', 'closed'].includes(body.manualStatus)) {
    return res.status(400).json({ error: 'وضعیت دستی فروشگاه معتبر نیست.' });
  }
  const holidaysInput = body.holidays ?? [];
  if (!Array.isArray(holidaysInput) || holidaysInput.length > 100) {
    return res.status(400).json({ error: 'فهرست تعطیلی‌های ویژه معتبر نیست.' });
  }
  const holidays = holidaysInput.map((item) => ({
    date: cleanText(item?.date, 10), closed: item?.closed !== false, label: cleanText(item?.label, 80)
  }));
  if (holidays.some(({ date }) => !/^\d{4}-\d{2}-\d{2}$/.test(date)
    || Number.isNaN(Date.parse(`${date}T12:00:00Z`))
    || new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date)) {
    return res.status(400).json({ error: 'تاریخ یکی از تعطیلی‌ها معتبر نیست.' });
  }
  const shop = {
    name: cleanText(body.name, 100),
    phone: cleanText(body.phone, 40),
    address: cleanText(body.address, 300),
    instagram: cleanText(body.instagram, 160),
    telegram: cleanText(body.telegram, 160),
    youtube: cleanText(body.youtube, 160),
    mapUrl: cleanText(body.mapUrl, 500),
    timezone: cleanText(body.timezone, 80) || 'Asia/Tehran',
    manualStatus: ['auto', 'open', 'closed'].includes(body.manualStatus) ? body.manualStatus : 'auto',
    scheduleConfigured: true,
    hours: {},
    holidays
  };
  if ([shop.instagram, shop.telegram, shop.youtube, shop.mapUrl].some((url) => url && !isHttpUrl(url))) {
    return res.status(400).json({ error: 'نشانی شبکه اجتماعی یا نقشه معتبر نیست.' });
  }
  if (body.hours && typeof body.hours === 'object' && !Array.isArray(body.hours)) {
    for (const day of ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']) {
      const input = body.hours[day];
      if (!input || input.closed) continue;
      const intervals = Array.isArray(input) ? input : [input];
      if (intervals.length > 2) return res.status(400).json({ error: `حداکثر دو بازه‌ی کاری برای ${day} وارد کنید.` });
      const normalized = intervals.map((interval) => ({
        open: cleanText(interval?.open, 5),
        close: cleanText(interval?.close, 5)
      }));
      if (normalized.some(({ open, close }) =>
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(open)
        || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(close)
        || open >= close)) {
        return res.status(400).json({ error: `ساعت کاری ${day} معتبر نیست.` });
      }
      normalized.sort((first, second) => first.open.localeCompare(second.open));
      if (normalized.some((interval, index) => index > 0 && normalized[index - 1].close > interval.open)) {
        return res.status(400).json({ error: `بازه‌های کاری ${day} نباید با هم تداخل داشته باشند.` });
      }
      if (normalized.length) shop.hours[day] = normalized;
    }
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: shop.timezone });
  } catch {
    return res.status(400).json({ error: 'منطقه زمانی معتبر نیست.' });
  }
  await Setting.updateOne({ key: 'shop' }, { $set: { value: shop } }, { upsert: true });
  res.json({ shop });
}));

app.use('/uploads', express.static(uploadDir, { maxAge: '1d', immutable: true }));
app.use(express.static(publicDir, { extensions: ['html'] }));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use((error, _req, res, _next) => {
  console.error(error);
  if (error instanceof multer.MulterError) {
    return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'حداکثر حجم تصویر ۸ مگابایت است.' : 'بارگذاری تصویر ناموفق بود.' });
  }
  if (error.name === 'ValidationError') {
    return res.status(400).json({ error: Object.values(error.errors).map(({ message }) => message).join('، ') });
  }
  if (error.message?.startsWith('فقط تصاویر')) return res.status(400).json({ error: error.message });
  res.status(500).json({ error: 'خطای داخلی سرور؛ لطفاً دوباره تلاش کنید.' });
});

async function start() {
  if (!process.env.SESSION_SECRET && process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be configured in production.');
  }
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/jj-cut');
  await Promise.all([Appointment.init(), SlotLock.init(), Customer.init(), Order.init()]);
  await initializeData();
  app.listen(port, () => console.log(`JJ CUT server is listening on port ${port}`));
}

start().catch((error) => {
  console.error('Unable to start JJ CUT:', error);
  process.exitCode = 1;
});
