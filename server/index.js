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
  Admin, Appointment, Customer, Order, PortfolioItem, Product, Review, ReturnRequest, Service, Setting, SlotLock
} from './models.js';
import { availability, getShop, publicShopStatus } from './shop-hours.js';
import { pageWindow } from './pagination.js';
import { canTransitionReturn, returnsPolicyConfigured } from './return-workflow.js';
import { initializeData } from './seed.js';
import { sendSms } from './integrations/kavenegar.js';
import {
  BOOKING_OTP_MAX_ATTEMPTS,
  BOOKING_OTP_RESEND_DELAY_MS,
  BOOKING_VERIFICATION_TTL_MS,
  createBookingOtpChallenge,
  generateBookingOtp,
  isBookingOtpValid
} from './booking-otp.js';
import { createZarinpalPayment, isZarinpalConfigured, verifyZarinpalPayment } from './integrations/zarinpal.js';

const app = express();
const port = Number(process.env.PORT) || 3000;
const allowedOrigins = new Set((process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean));
for (const origin of allowedOrigins) {
  let parsed;
  try { parsed = new URL(origin); } catch {
    throw new Error(`Invalid CORS origin: ${origin}`);
  }
  if (parsed.origin !== origin || !['http:', 'https:'].includes(parsed.protocol)
    || (process.env.NODE_ENV === 'production' && parsed.protocol !== 'https:')) {
    throw new Error(`CORS_ORIGINS must contain exact ${process.env.NODE_ENV === 'production' ? 'HTTPS' : 'HTTP(S)'} origins.`);
  }
}
const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.resolve(root, '../public');
const uploadDir = path.join(publicDir, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });

if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.disable('x-powered-by');
if (process.env.NODE_ENV === 'production'
  && (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)) {
  throw new Error('Set a unique SESSION_SECRET with at least 32 characters in production.');
}
if (process.env.NODE_ENV === 'production' && !process.env.MONGODB_URI) {
  throw new Error('Set MONGODB_URI before starting the production server.');
}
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
app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (origin && allowedOrigins.has(origin)) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Access-Control-Allow-Credentials', 'true');
    res.set('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');
    res.set('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token');
    res.vary('Origin');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));
const sameSite = process.env.SESSION_COOKIE_SAME_SITE || 'lax';
if (!['strict', 'lax', 'none'].includes(sameSite)) {
  throw new Error('SESSION_COOKIE_SAME_SITE must be strict, lax, or none.');
}
if (sameSite === 'none' && process.env.NODE_ENV !== 'production') {
  throw new Error('SESSION_COOKIE_SAME_SITE=none requires NODE_ENV=production and HTTPS.');
}
app.use(session({
  name: 'jjcut.sid',
  secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/jj-cut' }),
  cookie: {
    httpOnly: true,
    sameSite,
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
const bookingOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تعداد درخواست‌های کد بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.' }
});

app.get('/api/csrf', (req, res) => res.json({ token: csrfToken(req) }));
app.get('/api/health', (_req, res) => {
  const ready = mongoose.connection.readyState === 1;
  res.status(ready ? 200 : 503).json({ ok: ready });
});

app.get('/api/public', asyncRoute(async (_req, res) => {
  const [services, products, portfolio, reviews, shop] = await Promise.all([
    Service.find({ active: true }).sort({ order: 1, createdAt: 1 }).lean(),
    Product.find({ active: true, price: { $gt: 0 }, isDemo: { $ne: true } }).sort({ createdAt: -1 }).lean(),
    PortfolioItem.find({ active: true }).sort({ order: 1, createdAt: -1 }).lean(),
    Review.find({ approved: true, isDemo: { $ne: true } }).sort({ createdAt: -1 }).limit(20).lean(),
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

app.post('/api/booking/otp/request', bookingOtpLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const phone = normalizePhone(getBody(req).phone);
  if (!validPhone(phone)) return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  const phoneKey = normalizedPhoneKey(phone);
  const lastSentAt = Number(req.session.bookingOtpLastSentAt) || 0;
  if (lastSentAt + BOOKING_OTP_RESEND_DELAY_MS > Date.now()) {
    return res.status(429).json({ error: 'برای ارسال دوباره‌ی کد کمی صبر کنید.' });
  }

  const code = generateBookingOtp();
  const challenge = createBookingOtpChallenge({
    sessionId: req.sessionID,
    phone: phoneKey,
    code,
    secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production'
  });
  req.session.bookingOtp = challenge;
  delete req.session.bookingPhoneVerification;

  let result;
  try {
    result = await sendSms(phoneKey, `کد تأیید رزرو ILNOIZ /CUT: ${code}\nاعتبار: ۵ دقیقه`);
  } catch (error) {
    delete req.session.bookingOtp;
    console.error('Booking OTP delivery failed:', error);
    return res.status(502).json({ error: 'ارسال پیامک انجام نشد؛ لطفاً بعداً دوباره تلاش کنید.' });
  }
  if (!result.sent) {
    delete req.session.bookingOtp;
    return res.status(503).json({ error: 'ارسال پیامک رزرو هنوز پیکربندی نشده است.' });
  }
  req.session.bookingOtpLastSentAt = Date.now();
  res.json({ message: 'کد تأیید برای شماره‌ی شما ارسال شد.' });
}));

app.post('/api/booking/otp/verify', bookingOtpLimiter, requireCsrf, (req, res) => {
  const phone = normalizePhone(getBody(req).phone);
  const phoneKey = normalizedPhoneKey(phone);
  const code = normalizePhone(getBody(req).code);
  const challenge = req.session.bookingOtp;
  if (!validPhone(phone) || !challenge || challenge.phone !== phoneKey) {
    return res.status(400).json({ error: 'ابتدا برای همین شماره کد تأیید درخواست کنید.' });
  }
  if (challenge.expiresAt <= Date.now()) {
    delete req.session.bookingOtp;
    return res.status(410).json({ error: 'اعتبار کد تمام شده است؛ کد تازه درخواست کنید.' });
  }
  if (!/^\d{6}$/.test(code) || !isBookingOtpValid(challenge, {
    sessionId: req.sessionID,
    phone: phoneKey,
    code,
    secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production'
  })) {
    challenge.attempts += 1;
    if (challenge.attempts >= BOOKING_OTP_MAX_ATTEMPTS) delete req.session.bookingOtp;
    return res.status(400).json({
      error: challenge.attempts >= BOOKING_OTP_MAX_ATTEMPTS
        ? 'تعداد تلاش‌ها تمام شد؛ کد تازه درخواست کنید.'
        : 'کد واردشده درست نیست.'
    });
  }
  delete req.session.bookingOtp;
  req.session.bookingPhoneVerification = {
    phone: phoneKey,
    expiresAt: Date.now() + BOOKING_VERIFICATION_TTL_MS
  };
  res.json({ verified: true, message: 'شماره‌ی موبایل تأیید شد.' });
});

app.post('/api/appointments', requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const customerName = cleanText(body.name, 100);
  const phone = normalizePhone(body.phone);
  const startsAt = new Date(body.startsAt);
  if (customerName.length < 2) return res.status(400).json({ error: 'نام را به‌درستی وارد کنید.' });
  if (!validPhone(phone)) return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  const verification = req.session.bookingPhoneVerification;
  if (!verification || verification.phone !== normalizedPhoneKey(phone) || verification.expiresAt <= Date.now()) {
    return res.status(403).json({ error: 'برای ثبت نوبت، ابتدا شماره‌ی موبایل را با پیامک تأیید کنید.' });
  }
  const customerOnSession = req.session.customerId
    ? await Customer.findById(req.session.customerId).select('_id phone').lean()
    : null;
  if (customerOnSession && customerOnSession.phone !== normalizedPhoneKey(phone)) {
    return res.status(400).json({ error: 'شماره‌ی نوبت باید با شماره‌ی حساب کاربری واردشده یکسان باشد.' });
  }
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
    customer: customerOnSession?._id,
    customerName, phone: normalizedPhoneKey(phone), service: services[0]._id, serviceName,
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
  delete req.session.bookingPhoneVerification;
  res.status(201).json({
    message: 'درخواست نوبت شما ثبت شد؛ برای هماهنگی نهایی با شما تماس می‌گیریم.',
    appointment: { id: appointment._id, name: appointment.customerName, service: serviceName, startsAt }
  });
  void notifySms(normalizedPhoneKey(phone), `درخواست نوبت ILNOIZ /CUT ثبت شد. زمان پیشنهادی: ${new Intl.DateTimeFormat('fa-IR', {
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

async function attachReturnRequests(orders) {
  if (!orders.length) return orders;
  const requests = await ReturnRequest.find({ order: { $in: orders.map((order) => order._id) } })
    .select('order status reason createdAt').lean();
  const byOrder = new Map(requests.map((request) => [String(request.order), {
    id: String(request._id),
    status: request.status,
    reason: request.reason,
    createdAt: request.createdAt
  }]));
  return orders.map((order) => ({ ...order, returnRequest: byOrder.get(String(order._id)) || null }));
}

app.get('/api/account/activity', asyncRoute(async (req, res) => {
  if (!req.session.customerId) return res.status(401).json({ error: 'برای دیدن سوابق وارد حساب کاربری شوید.' });
  const [appointments, orders] = await Promise.all([
    Appointment.find({ customer: req.session.customerId }).sort({ startsAt: -1 }).limit(50)
      .select('serviceName servicePrice serviceItems.service startsAt endsAt status createdAt').lean(),
    Order.find({ customer: req.session.customerId }).sort({ createdAt: -1 }).limit(50)
      .select('items totalPrice status referenceId createdAt').lean()
  ]);
  res.json({ appointments, orders: await attachReturnRequests(orders) });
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
app.patch('/api/auth/password', requireCsrf, asyncRoute(async (req, res) => {
  if (!req.session.customerId) return res.status(401).json({ error: 'برای تغییر رمز عبور وارد حساب کاربری شوید.' });
  const body = getBody(req);
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  if (newPassword.length < 10 || newPassword.length > 128 || currentPassword === newPassword) {
    return res.status(400).json({ error: 'رمز جدید باید حداقل ۱۰ نویسه و متفاوت از رمز فعلی باشد.' });
  }
  const customer = await Customer.findById(req.session.customerId);
  if (!customer) return res.status(401).json({ error: 'حساب کاربری پیدا نشد؛ دوباره وارد شوید.' });
  if (!(await bcrypt.compare(currentPassword, customer.passwordHash))) {
    return res.status(400).json({ error: 'رمز فعلی صحیح نیست.' });
  }
  customer.passwordHash = await bcrypt.hash(newPassword, 12);
  await customer.save();
  const customerId = String(customer._id);
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  req.session.customerId = customerId;
  res.json({ message: 'رمز عبور با موفقیت تغییر کرد.', csrfToken: csrfToken(req) });
}));
app.post('/api/auth/password/reset/request', bookingOtpLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const phone = normalizedPhoneKey(normalizePhone(getBody(req).phone));
  if (!validPhone(phone)) return res.status(400).json({ error: 'شماره موبایل معتبر وارد کنید.' });
  const lastSentAt = Number(req.session.passwordResetOtpLastSentAt) || 0;
  if (lastSentAt + BOOKING_OTP_RESEND_DELAY_MS > Date.now()) {
    return res.status(429).json({ error: 'برای ارسال دوباره‌ی کد کمی صبر کنید.' });
  }
  req.session.passwordResetOtpLastSentAt = Date.now();
  const customerExists = await Customer.exists({ phone });
  if (customerExists) {
    const code = generateBookingOtp();
    req.session.passwordResetOtp = createBookingOtpChallenge({
      sessionId: req.sessionID,
      phone,
      code,
      secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production'
    });
    try {
      const result = await sendSms(phone, `کد بازیابی رمز ILNOIZ /CUT: ${code}\nاعتبار: ۵ دقیقه`);
      if (!result.sent) {
        delete req.session.passwordResetOtp;
        return res.status(503).json({ error: 'ارسال پیامک بازیابی هنوز پیکربندی نشده است.' });
      }
    } catch (error) {
      delete req.session.passwordResetOtp;
      console.error('Password reset OTP delivery failed:', error);
      return res.status(502).json({ error: 'ارسال پیامک بازیابی انجام نشد؛ لطفاً بعداً تلاش کنید.' });
    }
  }
  res.json({ message: 'اگر برای این شماره حسابی وجود داشته باشد، کد بازیابی ارسال می‌شود.' });
}));
app.post('/api/auth/password/reset', bookingOtpLimiter, requireCsrf, asyncRoute(async (req, res) => {
  const body = getBody(req);
  const phone = normalizedPhoneKey(normalizePhone(body.phone));
  const code = normalizePhone(body.code);
  const password = typeof body.password === 'string' ? body.password : '';
  const challenge = req.session.passwordResetOtp;
  if (!validPhone(phone) || !challenge || challenge.phone !== phone) {
    return res.status(400).json({ error: 'کد بازیابی معتبر نیست؛ کد تازه درخواست کنید.' });
  }
  if (challenge.expiresAt <= Date.now()) {
    delete req.session.passwordResetOtp;
    return res.status(410).json({ error: 'اعتبار کد بازیابی تمام شده است؛ کد تازه درخواست کنید.' });
  }
  if (!isBookingOtpValid(challenge, {
    sessionId: req.sessionID,
    phone,
    code,
    secret: process.env.SESSION_SECRET || 'development-secret-change-this-before-production'
  })) {
    challenge.attempts += 1;
    if (challenge.attempts >= BOOKING_OTP_MAX_ATTEMPTS) delete req.session.passwordResetOtp;
    return res.status(400).json({
      error: challenge.attempts >= BOOKING_OTP_MAX_ATTEMPTS
        ? 'تعداد تلاش‌ها تمام شد؛ کد تازه درخواست کنید.'
        : 'کد بازیابی واردشده درست نیست.'
    });
  }
  if (password.length < 10 || password.length > 128) {
    return res.status(400).json({ error: 'رمز جدید باید حداقل ۱۰ و حداکثر ۱۲۸ نویسه داشته باشد.' });
  }
  const customer = await Customer.findOne({ phone });
  if (!customer) {
    delete req.session.passwordResetOtp;
    return res.status(400).json({ error: 'بازیابی رمز برای این شماره ممکن نیست؛ اطلاعات را بررسی کنید.' });
  }
  customer.passwordHash = await bcrypt.hash(password, 12);
  await customer.save();
  await new Promise((resolve, reject) => req.session.regenerate((error) => error ? reject(error) : resolve()));
  res.json({ message: 'رمز عبور تغییر کرد؛ اکنون با رمز جدید وارد شوید.', csrfToken: csrfToken(req) });
}));
app.post('/api/auth/logout', requireCsrf, asyncRoute(async (req, res) => {
  delete req.session.customerId;
  delete req.session.csrfToken;
  delete req.session.bookingPhoneVerification;
  delete req.session.bookingOtp;
  req.session.save((error) => {
    if (error) return res.status(500).json({ error: 'خروج از حساب انجام نشد؛ دوباره تلاش کنید.' });
    res.json({ authenticated: false });
  });
}));

app.patch('/api/account/appointments/:id/cancel', requireCsrf, asyncRoute(async (req, res) => {
  if (!req.session.customerId) return res.status(401).json({ error: 'برای لغو نوبت وارد حساب کاربری شوید.' });
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه‌ی نوبت معتبر نیست.' });
  const appointment = await Appointment.findOneAndUpdate({
    _id: req.params.id,
    customer: req.session.customerId,
    status: { $in: ['pending', 'approved'] },
    startsAt: { $gt: new Date() }
  }, { $set: { status: 'cancelled' } }, { new: true });
  if (!appointment) return res.status(409).json({ error: 'این نوبت پیدا نشد یا دیگر امکان لغو آن وجود ندارد.' });
  await SlotLock.deleteMany({ appointment: appointment._id });
  void notifySms(appointment.phone, `نوبت شما در ILNOIZ /CUT لغو شد.`);
  res.json({ message: 'نوبت لغو شد.', appointment: { id: appointment._id, status: appointment.status } });
}));

function verifiedGuestPhone(req) {
  const verification = req.session.bookingPhoneVerification;
  return verification && verification.expiresAt > Date.now() ? verification.phone : '';
}

app.get('/api/guest/appointments', asyncRoute(async (req, res) => {
  const phone = verifiedGuestPhone(req);
  if (!phone) return res.status(401).json({ error: 'برای مشاهده‌ی سوابق، شماره‌ی موبایل را با پیامک تأیید کنید.' });
  const [appointments, orders] = await Promise.all([
    Appointment.find({ phone }).sort({ startsAt: -1 }).limit(50).lean(),
    Order.find({ phone }).sort({ createdAt: -1 }).limit(50)
      .select('items totalPrice status referenceId createdAt').lean()
  ]);
  res.json({ appointments, orders: await attachReturnRequests(orders) });
}));

app.patch('/api/guest/appointments/:id/cancel', requireCsrf, asyncRoute(async (req, res) => {
  const phone = verifiedGuestPhone(req);
  if (!phone) return res.status(401).json({ error: 'برای لغو نوبت، شماره‌ی موبایل را با پیامک تأیید کنید.' });
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه‌ی نوبت معتبر نیست.' });
  const appointment = await Appointment.findOneAndUpdate({
    _id: req.params.id,
    phone,
    status: { $in: ['pending', 'approved'] },
    startsAt: { $gt: new Date() }
  }, { $set: { status: 'cancelled' } }, { new: true });
  if (!appointment) return res.status(409).json({ error: 'این نوبت پیدا نشد یا دیگر امکان لغو آن وجود ندارد.' });
  await SlotLock.deleteMany({ appointment: appointment._id });
  void notifySms(phone, 'نوبت شما در ILNOIZ /CUT لغو شد.');
  res.json({ message: 'نوبت لغو شد.', appointment: { id: appointment._id, status: appointment.status } });
}));

async function rescheduleAppointment(req, res, identity) {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه‌ی نوبت معتبر نیست.' });
  const appointment = await Appointment.findOne({
    _id: req.params.id,
    ...identity,
    status: { $in: ['pending', 'approved'] },
    startsAt: { $gt: new Date() }
  });
  if (!appointment) return res.status(409).json({ error: 'این نوبت پیدا نشد یا دیگر امکان تغییر آن وجود ندارد.' });
  const startsAt = new Date(getBody(req).startsAt);
  if (Number.isNaN(startsAt.getTime()) || startsAt <= new Date()) {
    return res.status(400).json({ error: 'زمان جدید معتبر نیست.' });
  }
  const serviceIds = appointment.serviceItems.map((item) => String(item.service));
  if (!serviceIds.length) return res.status(409).json({ error: 'جزئیات خدمت این نوبت برای تغییر زمان کافی نیست.' });
  const duration = appointment.serviceItems.reduce((total, item) => total + item.duration, 0);
  const shop = await getShop();
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: shop.timezone || 'Asia/Tehran',
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(startsAt);
  const availableSlots = await availability(date, duration, shop);
  if (!availableSlots.includes(startsAt.toISOString())) {
    return res.status(409).json({ error: 'این زمان آزاد نیست؛ زمان دیگری انتخاب کنید.' });
  }

  const lockSlots = (start, end) => {
    const first = Math.floor(start.getTime() / 900000) * 900000;
    const result = [];
    for (let time = first; time < end.getTime(); time += 900000) result.push(new Date(time));
    return result;
  };
  const previousSlots = lockSlots(appointment.startsAt, appointment.endsAt);
  const endsAt = new Date(startsAt.getTime() + duration * 60000);
  const nextSlots = lockSlots(startsAt, endsAt);
  if (nextSlots.some((slot) => previousSlots.some((previous) => previous.getTime() === slot.getTime()))) {
    return res.status(409).json({ error: 'زمان جدید باید با زمان فعلی تداخل نداشته باشد.' });
  }
  try {
    await SlotLock.insertMany(nextSlots.map((slot) => ({ slot, appointment: appointment._id })));
  } catch (error) {
    await SlotLock.deleteMany({ appointment: appointment._id, slot: { $in: nextSlots } });
    if (error.code === 11000 || error.writeErrors?.some((item) => item.code === 11000)) {
      return res.status(409).json({ error: 'این زمان به‌تازگی رزرو شد؛ زمان دیگری انتخاب کنید.' });
    }
    throw error;
  }
  const updated = await Appointment.findOneAndUpdate({
    _id: appointment._id,
    ...identity,
    status: { $in: ['pending', 'approved'] },
    startsAt: appointment.startsAt
  }, { $set: { startsAt, endsAt } }, { new: true });
  if (!updated) {
    await SlotLock.deleteMany({ appointment: appointment._id, slot: { $in: nextSlots } });
    return res.status(409).json({ error: 'وضعیت نوبت تغییر کرد؛ صفحه را تازه کنید.' });
  }
  await SlotLock.deleteMany({ appointment: appointment._id, slot: { $in: previousSlots } });
  void notifySms(updated.phone, `زمان نوبت شما در ILNOIZ /CUT به ${new Intl.DateTimeFormat('fa-IR', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: shop.timezone || 'Asia/Tehran'
  }).format(startsAt)} تغییر کرد.`);
  res.json({ message: 'زمان نوبت تغییر کرد.', appointment: updated });
}

app.patch('/api/account/appointments/:id/reschedule', requireCsrf, asyncRoute(async (req, res) => {
  if (!req.session.customerId) return res.status(401).json({ error: 'برای تغییر زمان نوبت وارد حساب کاربری شوید.' });
  await rescheduleAppointment(req, res, { customer: req.session.customerId });
}));

app.patch('/api/guest/appointments/:id/reschedule', requireCsrf, asyncRoute(async (req, res) => {
  const phone = verifiedGuestPhone(req);
  if (!phone) return res.status(401).json({ error: 'برای تغییر زمان نوبت، شماره‌ی موبایل را با پیامک تأیید کنید.' });
  await rescheduleAppointment(req, res, { phone });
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
  const shop = await getShop();
  if (!shop.shippingConfigured || !Number.isSafeInteger(shop.shippingFee) || shop.shippingFee < 0 || !shop.shippingPolicy.trim()) {
    return res.status(503).json({ error: 'روش و هزینه‌ی ارسال هنوز در تنظیمات فروشگاه تکمیل نشده است.' });
  }
  const phoneOnSession = req.session.customerId
    ? await Customer.findById(req.session.customerId).select('phone').lean()
    : null;
  if (phoneOnSession && phoneOnSession.phone !== phone) {
    return res.status(400).json({ error: 'شماره موبایل سفارش باید با حساب کاربری واردشده یکسان باشد.' });
  }

  const totalPrice = items.reduce((total, item) => total + item.price * item.quantity, shop.shippingFee);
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
      shippingFee: shop.shippingFee,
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

app.post('/api/orders/:id/returns', requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه‌ی سفارش معتبر نیست.' });
  const phone = verifiedGuestPhone(req);
  const identity = req.session.customerId
    ? { customer: req.session.customerId }
    : phone ? { phone } : null;
  if (!identity) return res.status(401).json({ error: 'برای ثبت درخواست، وارد حساب شوید یا شماره‌ی سفارش را با پیامک تأیید کنید.' });
  const order = await Order.findOne({
    _id: req.params.id,
    ...identity,
    status: { $in: ['paid', 'fulfilled'] }
  });
  if (!order) return res.status(404).json({ error: 'سفارش پرداخت‌شده‌ای با این شناسه برای حساب یا شماره‌ی تأییدشده پیدا نشد.' });
  const shop = await getShop();
  if (!returnsPolicyConfigured(shop.returnsPolicy)) {
    return res.status(503).json({ error: 'درخواست مرجوعی تا ثبت سیاست واقعی فروشگاه غیرفعال است.' });
  }
  const reason = cleanText(getBody(req).reason, 800);
  if (reason.length < 8) return res.status(400).json({ error: 'دلیل درخواست را با حداقل ۸ نویسه توضیح دهید.' });
  let returnRequest;
  try {
    returnRequest = await ReturnRequest.create({
      order: order._id,
      customer: order.customer,
      customerName: order.customerName,
      phone: order.phone,
      reason
    });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ error: 'برای این سفارش پیش‌تر درخواست مرجوعی ثبت شده است.' });
    throw error;
  }
  res.status(201).json({
    message: 'درخواست شما برای بررسی مدیریت ثبت شد؛ هیچ بازپرداختی به‌صورت خودکار انجام نمی‌شود.',
    returnRequest: {
      id: String(returnRequest._id),
      status: returnRequest.status,
      reason: returnRequest.reason,
      createdAt: returnRequest.createdAt
    }
  });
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
  const pageSize = 50;
  const [services, products, portfolio, reviews, shop, totals, appointmentCount, orderCount] = await Promise.all([
    Service.find().sort({ order: 1, createdAt: 1 }).lean(),
    Product.find().sort({ createdAt: -1 }).lean(),
    PortfolioItem.find().sort({ order: 1, createdAt: -1 }).lean(),
    Review.find().sort({ createdAt: -1 }).lean(),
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
    ]),
    Appointment.countDocuments(),
    Order.countDocuments()
  ]);
  const appointmentsWindow = pageWindow(_req.query.appointmentsPage, appointmentCount, pageSize);
  const ordersWindow = pageWindow(_req.query.ordersPage, orderCount, pageSize);
  const [appointments, orders, recentAppointments] = await Promise.all([
    Appointment.find().sort({ startsAt: -1, _id: -1 }).skip((appointmentsWindow.page - 1) * pageSize).limit(pageSize).lean(),
    Order.find().sort({ createdAt: -1, _id: -1 }).skip((ordersWindow.page - 1) * pageSize).limit(pageSize).lean(),
    Appointment.find().sort({ startsAt: -1, _id: -1 }).limit(5).lean()
  ]);
  const ordersWithReturns = await attachReturnRequests(orders);
  const stats = totals[0] || { total: 0, pending: 0, revenue: 0 };
  res.json({
    services, products, portfolio, reviews, appointments, orders: ordersWithReturns, recentAppointments, shop,
    pagination: {
      appointments: { ...appointmentsWindow, total: appointmentCount, pageSize },
      orders: { ...ordersWindow, total: orderCount, pageSize }
    },
    stats: {
      appointments: stats.total,
      pending: stats.pending,
      revenue: stats.revenue
    }
  });
}));

const collections = {
  services: { model: Service, fields: ['name', 'description', 'duration', 'price', 'active', 'order'] },
  products: { model: Product, fields: ['name', 'description', 'specifications', 'category', 'price', 'image', 'stock', 'active'] },
  portfolio: { model: PortfolioItem, fields: ['title', 'category', 'image', 'active', 'order'] }
};
function sanitizeRecord(type, body) {
  const { fields } = collections[type];
  const value = {};
  for (const field of fields) {
    if (!(field in body)) continue;
    if (['name', 'description', 'title', 'image', 'category', 'specifications'].includes(field)) {
      value[field] = cleanText(body[field], field === 'specifications' ? 1000 : ['description', 'image'].includes(field) ? 500 : 300);
    } else if (['active'].includes(field)) {
      value[field] = body[field] === true || body[field] === 'true';
    } else {
      value[field] = localToNumbers(body[field]);
    }
  }
  return value;
}
const validProductCategory = (type, value) => type !== 'products' || value.category === undefined
  || ['haircare', 'styling', 'beard', 'tools', 'accessories', 'other'].includes(value.category);
function validImageSource(value) {
  if (!value) return true;
  if (/^\/uploads\/[a-zA-Z0-9-]+\.(?:jpe?g|png|webp)$/i.test(value)) return true;
  return isHttpUrl(value) && /^https:\/\//i.test(value);
}

app.post('/api/admin/:type', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  const collection = collections[req.params.type];
  if (!collection) return res.status(404).json({ error: 'بخش موردنظر پیدا نشد.' });
  const value = sanitizeRecord(req.params.type, getBody(req));
  if (!validProductCategory(req.params.type, value)) return res.status(400).json({ error: 'دسته‌بندی محصول معتبر نیست.' });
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
  if (!validProductCategory(req.params.type, value)) return res.status(400).json({ error: 'دسته‌بندی محصول معتبر نیست.' });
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

function handleImageUpload(req, res, next) {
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
}
app.post('/api/admin/images/upload', requireAdmin, requireCsrf, handleImageUpload);
app.post('/api/admin/portfolio/upload', requireAdmin, requireCsrf, handleImageUpload);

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
  const previousStatus = appointment.status;
  appointment.status = status;
  await appointment.save();
  if (status === 'cancelled') await SlotLock.deleteMany({ appointment: appointment._id });
  if (status !== previousStatus && ['approved', 'cancelled'].includes(status)) {
    const notification = status === 'approved'
      ? `نوبت شما در ILNOIZ /CUT تأیید شد.`
      : `نوبت شما در ILNOIZ /CUT لغو شد.`;
    void notifySms(appointment.phone, notification);
  }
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
app.patch('/api/admin/return-requests/:id', requireAdmin, requireCsrf, asyncRoute(async (req, res) => {
  if (!validId(req.params.id)) return res.status(400).json({ error: 'شناسه‌ی درخواست مرجوعی معتبر نیست.' });
  const request = await ReturnRequest.findById(req.params.id);
  if (!request) return res.status(404).json({ error: 'درخواست مرجوعی پیدا نشد.' });
  const status = getBody(req).status;
  if (!canTransitionReturn(request.status, status)) {
    return res.status(409).json({ error: 'تغییر وضعیت درخواست با گردش کار مرجوعی سازگار نیست.' });
  }
  const updated = await ReturnRequest.findOneAndUpdate(
    { _id: request._id, status: request.status },
    { $set: { status, reviewedAt: new Date() } },
    { new: true, runValidators: true }
  );
  if (!updated) return res.status(409).json({ error: 'وضعیت درخواست تغییر کرده است؛ اطلاعات را تازه کنید.' });
  const statusLabels = { approved: 'تأیید شد', rejected: 'رد شد', received: 'محصول برگشتی دریافت شد', closed: 'بسته شد' };
  void notifySms(updated.phone, `وضعیت درخواست مرجوعی سفارش شما در ILNOIZ /CUT: ${statusLabels[status]}.`);
  res.json({ returnRequest: updated });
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
  const shippingConfigured = body.shippingConfigured === true || body.shippingConfigured === 'on';
  const shippingFee = body.shippingFee === '' || body.shippingFee === null || body.shippingFee === undefined
    ? null : Number(body.shippingFee);
  const shippingPolicy = cleanText(body.shippingPolicy, 500);
  if (shippingConfigured && (!Number.isSafeInteger(shippingFee) || shippingFee < 0 || shippingPolicy.length < 8)) {
    return res.status(400).json({ error: 'برای فعال‌سازی ارسال، هزینه‌ی معتبر و روش ارسال واقعی را ثبت کنید.' });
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
    shippingConfigured,
    shippingFee: shippingConfigured ? shippingFee : null,
    shippingPolicy: shippingConfigured ? shippingPolicy : '',
    privacyPolicy: cleanText(body.privacyPolicy, 5000),
    termsPolicy: cleanText(body.termsPolicy, 5000),
    returnsPolicy: cleanText(body.returnsPolicy, 5000),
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
