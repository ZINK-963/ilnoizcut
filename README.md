# JJ CUT

Vanilla JavaScript, responsive Persian RTL barber shop website with a Node.js/Express REST API and MongoDB persistence.

## Run locally

1. Install Node.js 20.19+ and run MongoDB locally, or provide a MongoDB connection string.
2. Copy `.env.example` to `.env`. Set `MONGODB_URI`, a long random `SESSION_SECRET`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` before starting.
3. Run `npm install`, then `npm start`.
4. Open `http://localhost:3000`. The administrator console is at `http://localhost:3000/admin`.

The first configured admin account is created on the initial server startup. To enable online bookings, sign in and configure the shop timezone and weekly hours under **تنظیمات و ساعت کاری**. Empty hours mean closed. Add the actual contact details, prices, inventory, portfolio images, and holiday schedule in their respective management screens. The application does not publish sample products, portfolio images, or reviews; only real business content entered by an administrator is shown.

## Customer accounts, checkout, and notifications

- Customers can register and sign in using a mobile number and a password (minimum 10 characters); authenticated password changes and SMS-OTP recovery are supported. Configure HTTPS and a strong `SESSION_SECRET` before production.
- Checkout verifies server-side product prices and stock, reserves inventory for 20 minutes, creates a Zarinpal payment request, and only marks an order paid after the server verifies the gateway callback. Set `ZARINPAL_MERCHANT_ID`; keep `ZARINPAL_SANDBOX=true` for gateway testing and set it to `false` only with a live merchant account.
- Set `KAVENEGAR_API_KEY` (and optionally `KAVENEGAR_SENDER`) to send booking, guest-history, password-recovery OTPs, and payment notifications. Booking requests require a valid phone OTP; missing SMS configuration disables OTP-dependent actions with an explicit error.
- Guests can use SMS verification to view, cancel, or reschedule appointments and view orders for their phone number. Product categories and specifications are managed in the admin console; favorites are stored only in the visitor's browser.
- Order returns can be requested for paid or fulfilled orders only after the real returns policy is entered in settings. Every request requires manual admin review; the system never issues an automatic refund.
- `PUBLIC_BASE_URL` must be the public origin that can receive the Zarinpal callback. For VS Code Live Server, use its origin (for example `http://127.0.0.1:5500`) rather than the Express origin; production must use the HTTPS website origin.
- Actual payments, SMS, bookings, accounts, and catalog data require the Express API, MongoDB, and valid service credentials. The static-only page intentionally disables live time selection.

## Use VS Code Live Server

The workspace Live Server root is the workspace folder and proxies `/api` to the Express server on port 3000. Open the workspace `index.html` (which redirects to `public/index.html`) or open `public/index.html` directly with Live Server. If Live Server was already running when workspace settings changed, stop and start it again. Without the API server and MongoDB, the static page loads but booking and database-backed sections cannot work.

## Deployment notes

- The GitHub Pages workflow requires the repository variable `API_BASE_URL` to be the HTTPS origin of a healthy API (`/api/health` must return HTTP 200). Configure `CORS_ORIGINS` on the API with the exact website origin.
- Cross-site session cookies can be blocked by browser privacy settings when Pages and the API use unrelated domains. Prefer a custom website domain with a same-site API/reverse proxy; otherwise configure `SESSION_COOKIE_SAME_SITE=none`, HTTPS, and test the flow in target browsers.
- Set `NODE_ENV=production` and use HTTPS so the session cookie is secure.
- Set a unique `SESSION_SECRET` of at least 32 characters; production startup rejects shorter/missing secrets. Do not use `.env.example` values in production.
- Set `MONGODB_URI` to a MongoDB deployment with persistent storage and restrict database/network access; production startup rejects a missing URI.
- Uploaded product and portfolio images are stored under `public/uploads`; mount that directory on persistent storage in production.
- Online checkout stays disabled until an administrator configures the real shipping fee and delivery method in **تنظیمات و ساعت کاری**; zero is available only when shipping is genuinely free.
- Privacy, terms, and returns policy text is intentionally blank until the business enters its actual policy in the same settings page. Return requests remain disabled until then. The customer page distinguishes unconfigured information from an API outage.
- The shop timezone uses an IANA timezone name (for example `Asia/Tehran`).

## Application structure

- `public/`: semantic HTML, responsive CSS, and browser-native ES modules.
- `server/`: Express API, Mongoose models, opening-hours logic, and initial database setup.
- Public API: `GET /api/public`, `GET /api/status`, `GET /api/availability`, `POST /api/appointments`, `POST /api/reviews`.
- Customer API: `GET /api/auth/me`, `GET /api/account/activity`, `POST /api/auth/register`, `POST /api/auth/login`, password change/recovery routes, and `POST /api/auth/logout`.
- Booking verification: `POST /api/booking/otp/request` and `POST /api/booking/otp/verify`. Signed-in customers and OTP-verified guests can view and manage eligible future appointments; guest access is session-bound and expires.
- Store API: `POST /api/orders` reserves configured stock and starts payment; `POST /api/orders/:id/returns` creates a manual-review request only when a real returns policy exists; `GET /api/payments/zarinpal/callback` verifies payment before marking an order paid.
- Admin API: session-authenticated endpoints under `/api/admin`; state-changing requests require the session CSRF token. Appointment and order records are paginated in 50-item pages; return requests are reviewed from their associated order.
