import bcrypt from 'bcryptjs';
import { Admin, PortfolioItem, Product, Review, Service, Setting } from './models.js';
import { DEFAULT_HOURS } from './shop-hours.js';
import { demoProducts, demoReviews } from '../public/js/demo-content.js';

export const serviceSeed = [
  ['اصلاح سر', 'اصلاح دقیق متناسب با فرم چهره و سلیقه شما.', 45, 500000],
  ['اصلاح ریش', 'فرم‌دهی ظریف و مرتب‌سازی با تیغ و حوله گرم.', 30, 300000],
  ['کوتاهی صفر سر', 'کوتاهی یکدست و دقیق با ماشین اصلاح.', 30, 200000],
  ['پاکسازی صورت', 'پاکسازی و رسیدگی تخصصی برای پوستی شاداب‌تر.', 60, 800000],
  ['کراتین مو', 'احیا و صافی مو با کراتین حرفه‌ای.', 120, 2000000],
  ['فر مو', 'حالت‌دهی و فر مو متناسب با استایل شما.', 120, 2200000],
  ['خدمات کامل داماد', 'پکیج کامل آراستگی برای روز ویژه شما.', 180, 3000000],
  ['مرتب سازی مو', 'مرتب‌سازی و پرداخت نهایی مو.', 30, 400000],
  ['فید پایین (Low Fade)', 'فید تمیز و ظریف با محوشدن تدریجی از پایین سر.', 45, 0],
  ['فید میانی (Mid Fade)', 'فید متعادل و ترند با اتصال نرم به حجم بالای مو.', 50, 0],
  ['اسکین فید (Skin Fade)', 'فید پوست با جزئیات دقیق و پرداخت تمیز.', 60, 0],
  ['فید ریش', 'اتصال یکدست و محوشده‌ی ریش به خط مو.', 35, 0],
  ['فرم‌دهی ریش باکس', 'خط‌گیری و فرم‌دهی ریش باکس متناسب با چهره.', 30, 0],
  ['ریش کلاسیک کوتاه', 'مرتب‌سازی و پرداخت ریش کوتاه با خطوط طبیعی.', 25, 0]
];

const legacyServiceNames = [
  ['اصلاح مو (کوتاه و بلند)', 0],
  ['اصلاح ریش و سبیل', 1],
  ['فیشیال', 3],
  ['پاکسازی', 3],
  ['اصلاح مو مدل‌دار', 7]
];

const retiredServiceNames = ['اصلاح صورت', 'رنگ و مش', 'ماساژ سر و صورت'];
const serviceCatalogMigrationKey = 'service-catalog-v3';
const legacyProductNames = [
  'واکس مو', 'محصول حالت‌دهنده مو', 'شامپو',
  'روغن ریش', 'عطر مو', 'اکسسوری اصلاح'
];

async function initializeServiceCatalog() {
  if (await Setting.exists({ key: serviceCatalogMigrationKey })) return;

  const existingNames = new Set(await Service.distinct('name'));
  for (const [legacyName, seedIndex] of legacyServiceNames) {
    if (!existingNames.has(legacyName)) continue;

    const [name, description, duration, price] = serviceSeed[seedIndex];
    if (existingNames.has(name)) {
      await Service.updateMany({ name: legacyName }, { $set: { active: false } });
    } else {
      await Service.updateMany({ name: legacyName }, {
        $set: { name, description, duration, price, active: true, order: seedIndex }
      });
      existingNames.add(name);
    }
    existingNames.delete(legacyName);
  }

  if (retiredServiceNames.length) {
    await Service.updateMany({ name: { $in: retiredServiceNames } }, { $set: { active: false } });
    for (const name of retiredServiceNames) existingNames.delete(name);
  }

  const missingServices = serviceSeed.filter(([name]) => !existingNames.has(name));
  if (missingServices.length) {
    await Service.insertMany(missingServices.map(([name, description, duration, price], order) => ({
      name, description, duration, price,
      order: serviceSeed.findIndex(([seedName]) => seedName === name)
    })));
  }

  await Setting.updateOne({ key: serviceCatalogMigrationKey }, {
    $setOnInsert: { value: { version: 3 } }
  }, { upsert: true });
}

async function initializeProductCatalog() {
  await Product.updateMany({
    name: { $in: legacyProductNames },
    price: 0,
    stock: 0
  }, { $set: { active: false } });
  await Promise.all(demoProducts.map(({ name, description, image }) => Product.updateOne(
    { name },
    { $setOnInsert: { name, description, image, price: 0, stock: 0, active: true } },
    { upsert: true }
  )));
}

async function initializeDemoReviews() {
  const migrationKey = 'demo-reviews-v1';
  if (await Setting.exists({ key: migrationKey })) return;
  await Review.insertMany(demoReviews.map(({ name, text, rating }) => ({
    name, text, rating, approved: true, isDemo: true
  })));
  await Setting.updateOne({ key: migrationKey }, {
    $setOnInsert: { value: { count: demoReviews.length } }
  }, { upsert: true });
}

export async function initializeData() {
  await initializeServiceCatalog();
  await initializeProductCatalog();
  await initializeDemoReviews();

  if (await PortfolioItem.estimatedDocumentCount() === 0) {
    await PortfolioItem.insertMany([
      ['کلاسیک مدرن', 'hair', 'photo-1621605815971-fbc98d665033'],
      ['فید دقیق', 'style', 'photo-1503951914875-452162b0f3f1'],
      ['استایل شخصی', 'hair', 'photo-1622296089863-eb7fc530daa8'],
      ['جزئیات ریش', 'beard', 'photo-1599351431202-1e0f0137899a']
    ].map(([title, category, image], order) => ({
      title, category, image: `https://images.unsplash.com/${image}?auto=format&fit=crop&w=1200&q=85`, order
    })));
  }

  const timezone = process.env.SHOP_TIMEZONE || 'Asia/Tehran';
  await Setting.updateOne({ key: 'shop' }, {
    $setOnInsert: {
      value: {
        name: process.env.SHOP_NAME || 'ILNOIZ /CUT',
        phone: process.env.SHOP_PHONE || '',
        address: process.env.SHOP_ADDRESS || '',
        instagram: process.env.SHOP_INSTAGRAM || '',
        telegram: '',
        youtube: '',
        mapUrl: process.env.SHOP_MAP_URL || '',
        timezone,
        hours: DEFAULT_HOURS,
        scheduleConfigured: true,
        holidays: [],
        manualStatus: 'auto'
      }
    }
  }, { upsert: true });
  const shopSetting = await Setting.findOne({ key: 'shop' }).lean();
  const savedShop = shopSetting.value || {};
  if (!savedShop.scheduleConfigured) {
    const savedHours = savedShop.hours || {};
    const hasSavedHours = Object.keys(savedHours).length > 0;
    await Setting.updateOne({ key: 'shop' }, {
      $set: { value: {
        ...savedShop,
        hours: hasSavedHours ? savedHours : DEFAULT_HOURS,
        scheduleConfigured: true
      } }
    });
  }

  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const email = process.env.ADMIN_EMAIL.toLowerCase();
    const existing = await Admin.findOne({ email });
    if (!existing) {
      const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
      await Admin.create({ email, passwordHash });
      console.log(`Initial admin account created for ${email}`);
    }
  } else {
    console.warn('Admin account not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env.');
  }
}
