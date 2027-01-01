import test from 'node:test';
import assert from 'node:assert/strict';
import { createDemoApi } from '../public/js/demo-api.js';

class MemoryStorage {
  values = new Map();
  getItem(key) { return this.values.get(key) ?? null; }
  setItem(key, value) { this.values.set(key, String(value)); }
  removeItem(key) { this.values.delete(key); }
}

const testNow = new Date('2026-12-31T14:30:00.000Z');
const makeApi = () => createDemoApi({ storage: new MemoryStorage(), now: () => new Date(testNow) });
const send = (api, path, method = 'GET', body) => api.request(path, {
  method,
  ...(body === undefined ? {} : { body: JSON.stringify(body) })
});

async function futureSlots(api, serviceIds) {
  for (let offset = 0; offset < 10; offset += 1) {
    const day = new Date(testNow.getTime() + offset * 86400000);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran' }).format(day);
    const { slots } = await send(api, `/api/availability?serviceIds=${serviceIds.join(',')}&date=${date}`);
    if (slots.length) return slots;
  }
  assert.fail('Expected an open demo booking slot.');
}

test('demo mode loads local catalog and returns available time slots', async () => {
  const api = makeApi();
  const { products, services, status } = await send(api, '/api/public');
  assert.equal(products.length, 4);
  assert.match(products[0].image, /^\.\/images\/demo-/);
  assert.equal(services.length, 6);
  assert.deepEqual(
    services.slice(3).map(({ name, price }) => [name, price]),
    [['پاکسازی صورت', 1000000], ['خدمات کامل داماد', 2000000], ['مرتب سازی مو', 350000]]
  );
  assert.deepEqual(
    (await send(api, '/api/public')).portfolio.map(({ image }) => image),
    ['./images/portfolio-cut.jpg', './images/portfolio-beard.jpg', './images/portfolio-style.jpg']
  );
  assert.ok(status.timezone);
  assert.ok((await futureSlots(api, [services[0]._id])).length);
});

test('demo catalog upgrades saved browser data without replacing custom content', async () => {
  const storage = new MemoryStorage();
  const api = createDemoApi({ storage, now: () => new Date(testNow) });
  await send(api, '/api/public');

  const saved = JSON.parse(storage.getItem('ilnoiz-demo-state-v1'));
  saved.catalogVersion = 1;
  saved.services = saved.services.slice(0, 3);
  saved.portfolio[0].image = './images/demo-gallery.svg';
  saved.portfolio[1].image = 'data:image/jpeg;base64,custom-image';
  storage.setItem('ilnoiz-demo-state-v1', JSON.stringify(saved));

  const upgraded = await send(createDemoApi({ storage, now: () => new Date(testNow) }), '/api/public');
  assert.equal(upgraded.services.length, 6);
  assert.equal(upgraded.portfolio[0].image, './images/portfolio-cut.jpg');
  assert.equal(upgraded.portfolio[1].image, 'data:image/jpeg;base64,custom-image');
  assert.equal(JSON.parse(storage.getItem('ilnoiz-demo-state-v1')).users.length, saved.users.length);
});

test('demo accounts can book, view, and cancel appointments without a server', async () => {
  const api = makeApi();
  const { services } = await send(api, '/api/public');
  const phone = '09123334455';
  const user = await send(api, '/api/auth/register', 'POST', { name: 'کاربر آزمایشی', phone, password: 'demo-password-123' });
  assert.equal(user.user.phone, phone);
  await send(api, '/api/booking/otp/request', 'POST', { phone });
  await send(api, '/api/booking/otp/verify', 'POST', { phone, code: '123456' });
  const slot = (await futureSlots(api, [services[0]._id]))[0];
  const booking = await send(api, '/api/appointments', 'POST', {
    name: user.user.name, phone, serviceIds: [services[0]._id], startsAt: slot
  });
  assert.equal(booking.appointment.status, 'pending');
  const activity = await send(api, '/api/account/activity');
  assert.equal(activity.appointments.length, 1);
  await send(api, `/api/account/appointments/${booking.appointment.id}/cancel`, 'PATCH', {});
  assert.equal((await send(api, '/api/account/activity')).appointments[0].status, 'cancelled');
});

test('demo checkout and manual return review work locally', async () => {
  const api = makeApi();
  const product = (await send(api, '/api/public')).products[0];
  const checkout = await send(api, '/api/orders', 'POST', {
    name: 'مشتری آزمایشی', phone: '09120000000', address: 'نشانی کامل برای آزمایش محلی',
    items: [{ productId: product._id, quantity: 1 }]
  });
  assert.match(checkout.paymentUrl, /payment=success/);
  await send(api, '/api/booking/otp/request', 'POST', { phone: '09120000000' });
  await send(api, '/api/booking/otp/verify', 'POST', { phone: '09120000000', code: '123456' });
  const guest = await send(api, '/api/guest/appointments');
  const order = guest.orders.find((item) => item._id === checkout.order.id);
  assert.ok(order);
  const result = await send(api, `/api/orders/${order._id}/returns`, 'POST', { reason: 'آزمایش روند مرجوعی' });
  assert.equal(result.returnRequest.status, 'requested');
  await send(api, '/api/admin/login', 'POST', { email: 'demo@ilnoiz.local', password: 'ilnoiz-demo' });
  const admin = await send(api, '/api/admin/data');
  assert.equal(admin.orders.find((item) => item._id === order._id).returnRequest.status, 'requested');
  await send(api, `/api/admin/return-requests/${result.returnRequest.id}`, 'PATCH', { status: 'rejected' });
  await assert.rejects(
    send(api, `/api/admin/return-requests/${result.returnRequest.id}`, 'PATCH', { status: 'approved' }),
    /گردش کار/
  );
});

test('demo data persists across API instances and admin can edit the catalog', async () => {
  const storage = new MemoryStorage();
  const options = { storage, now: () => new Date(testNow) };
  const api = createDemoApi(options);
  await send(api, '/api/admin/login', 'POST', { email: 'demo@ilnoiz.local', password: 'ilnoiz-demo' });
  const created = await send(api, '/api/admin/products', 'POST', {
    name: 'محصول آزمایشی تازه', category: 'accessories', description: 'تست پنل',
    specifications: 'ساخت داخل مرورگر', price: 100000, stock: 2
  });
  const reloadedApi = createDemoApi(options);
  const { products } = await send(reloadedApi, '/api/public');
  assert.ok(products.some((product) => product._id === created._id));
  await send(reloadedApi, `/api/admin/products/${created._id}`, 'DELETE');
  assert.ok(!(await send(reloadedApi, '/api/admin/data')).products.some((product) => product._id === created._id));
});
