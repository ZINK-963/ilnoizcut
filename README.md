# JJ CUT

Vanilla JavaScript, responsive Persian RTL barber shop website with a Node.js/Express REST API and MongoDB persistence.

## Run locally

### Front-end demo (no server or database)

Open `public/index.html` with VS Code Live Server, or use the GitHub Pages site. With the default `demoMode: true` in `public/runtime-config.js`, the site runs entirely in the browser: products, accounts, booking, reviews, checkout, order returns, policies, and the admin console use clearly labeled sample data saved to that browser's local storage. No API, MongoDB, SMS, or payment gateway is contacted. The test OTP is `123456`; the demo admin login is `demo@ilnoiz.local` / `ilnoiz-demo`. The demo banner's reset button clears the local demo data, cart, and favorites.

To use the backend on the same origin, set `demoMode: false` in `public/runtime-config.js`. To use an API on another origin, configure its HTTPS origin as `apiBaseUrl`; a configured API URL always disables demo mode.

### Backend mode

1. Install Node.js 20.19+ and run MongoDB locally, or provide a MongoDB connection string.
2. Copy `.env.example` to `.env`. Set `MONGODB_URI`, a long random `SESSION_SECRET`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` before starting.
3. Set `demoMode: false` for same-origin development, then run `npm install` and `npm start`.
4. Open `http://localhost:3000`. The administrator console is at `http://localhost:3000/admin`.

The first configured admin account is created on the initial server startup. To enable online bookings, sign in and configure the shop timezone and weekly hours under **تنظیمات و ساعت کاری**. Empty hours mean closed. Add the actual contact details, prices, inventory, portfolio images, and holiday schedule in their respective management screens. Demo products and gallery images are only used in browser demo mode and are explicitly labeled as samples.

## Customer accounts, checkout, and notifications

- Customers can register and sign in using a mobile number and a password (minimum 10 characters); authenticated password changes and SMS-OTP recovery are supported. Configure HTTPS and a strong `SESSION_SECRET` before production.
- Checkout verifies server-side product prices and stock, reserves inventory for 20 minutes, creates a Zarinpal payment request, and only marks an order paid after the server verifies the gateway callback. Set `ZARINPAL_MERCHANT_ID`; keep `ZARINPAL_SANDBOX=true` for gateway testing and set it to `false` only with a live merchant account.
- Set `KAVENEGAR_API_KEY` (and optionally `KAVENEGAR_SENDER`) to send booking, guest-history, password-recovery OTPs, and payment notifications. Booking requests require a valid phone OTP; missing SMS configuration disables OTP-dependent actions with an explicit error.
- Guests can use SMS verification to view, cancel, or reschedule appointments and view orders for their phone number. Product categories and specifications are managed in the admin console; favorites are stored only in the visitor's browser.
- Order returns can be requested for paid or fulfilled orders only after the real returns policy is entered in settings. Every request requires manual admin review; the system never issues an automatic refund.
- `PUBLIC_BASE_URL` must be the public origin that can receive the Zarinpal callback. For VS Code Live Server, use its origin (for example `http://127.0.0.1:5500`) rather than the Express origin; production must use the HTTPS website origin.
- Actual payments, SMS, bookings, accounts, and catalog data in backend mode require the Express API, MongoDB, and valid service credentials. Browser demo mode uses local-only records and never sends a real SMS, payment, or order.

## Use VS Code Live Server

Open `public/index.html` directly with Live Server for the browser-only demo. If you want to test against the Express backend instead, set `demoMode: false` in `public/runtime-config.js` and open the workspace `index.html` or `public/index.html` with the API available on the same origin.

## Deployment notes

- The GitHub Pages workflow publishes only the static files in `public/`; it does not require an API URL, backend service, or database.
- The deployed site runs in browser demo mode using local storage. Account data, bookings, orders, and admin changes are local to each browser and are not shared or persisted on a server.

## Application structure

- `public/`: semantic HTML, responsive CSS, browser-native ES modules, and the local demo API adapter (`public/js/demo-api.js`).
- `server/`: Express API, Mongoose models, opening-hours logic, and initial database setup.
- Public API: `GET /api/public`, `GET /api/status`, `GET /api/availability`, `POST /api/appointments`, `POST /api/reviews`.
- Customer API: `GET /api/auth/me`, `GET /api/account/activity`, `POST /api/auth/register`, `POST /api/auth/login`, password change/recovery routes, and `POST /api/auth/logout`.
- Booking verification: `POST /api/booking/otp/request` and `POST /api/booking/otp/verify`. Signed-in customers and OTP-verified guests can view and manage eligible future appointments; guest access is session-bound and expires.
- Store API: `POST /api/orders` reserves configured stock and starts payment; `POST /api/orders/:id/returns` creates a manual-review request only when a real returns policy exists; `GET /api/payments/zarinpal/callback` verifies payment before marking an order paid.
- Admin API: session-authenticated endpoints under `/api/admin`; state-changing requests require the session CSRF token. Appointment and order records are paginated in 50-item pages; return requests are reviewed from their associated order.
