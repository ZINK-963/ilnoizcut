# JJ CUT

Vanilla JavaScript, responsive Persian RTL barber shop website with a Node.js/Express REST API and MongoDB persistence.

## Run locally

1. Install Node.js 20.19+ and run MongoDB locally, or provide a MongoDB connection string.
2. Copy `.env.example` to `.env`. Set `MONGODB_URI`, a long random `SESSION_SECRET`, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` before starting.
3. Run `npm install`, then `npm start`.
4. Open `http://localhost:3000`. The administrator console is at `http://localhost:3000/admin`.

The first configured admin account is created on the initial server startup. To enable online bookings, sign in and configure the shop timezone and weekly hours under **تنظیمات و ساعت کاری**. Empty hours mean closed. Add the actual contact details, prices, inventory, and holiday schedule there or in their respective management screens. The starter catalog creates 50 barber products with zero stock and unconfigured prices: set real prices and stock in the admin before accepting orders. The 20 prominently labeled sample review cards are display-only placeholders; replace them with customer-approved reviews before publishing a production site.

## Customer accounts, checkout, and notifications

- Customers can register and sign in using a mobile number and a password (minimum 10 characters). Configure HTTPS and a strong `SESSION_SECRET` before production.
- Checkout verifies server-side product prices and stock, reserves inventory for 20 minutes, creates a Zarinpal payment request, and only marks an order paid after the server verifies the gateway callback. Set `ZARINPAL_MERCHANT_ID`; keep `ZARINPAL_SANDBOX=true` for gateway testing and set it to `false` only with a live merchant account.
- Set `KAVENEGAR_API_KEY` (and optionally `KAVENEGAR_SENDER`) to send booking and successful-payment notifications. Without the API key, SMS delivery is explicitly logged as not configured; bookings and payments do not pretend an SMS was sent.
- `PUBLIC_BASE_URL` must be the public origin that can receive the Zarinpal callback. For VS Code Live Server, use its origin (for example `http://127.0.0.1:5500`) rather than the Express origin; production must use the HTTPS website origin.
- Actual payments, SMS, bookings, accounts, and catalog data require the Express API, MongoDB, and valid service credentials. The static-only page intentionally disables live time selection.

## Use VS Code Live Server

The workspace Live Server root is the workspace folder and proxies `/api` to the Express server on port 3000. Open the workspace `index.html` (which redirects to `public/index.html`) or open `public/index.html` directly with Live Server. If Live Server was already running when workspace settings changed, stop and start it again. Without the API server and MongoDB, the static page loads but booking and database-backed sections cannot work.

## Deployment notes

- Set `NODE_ENV=production` and use HTTPS so the session cookie is secure.
- Set a unique, high-entropy `SESSION_SECRET`; do not use `.env.example` values in production.
- Use a MongoDB deployment with persistent storage and restrict database/network access.
- Uploaded portfolio images are stored under `public/uploads`; mount that directory on persistent storage in production.
- The shop timezone uses an IANA timezone name (for example `Asia/Tehran`).

## Application structure

- `public/`: semantic HTML, responsive CSS, and browser-native ES modules.
- `server/`: Express API, Mongoose models, opening-hours logic, and initial database setup.
- Public API: `GET /api/public`, `GET /api/status`, `GET /api/availability`, `POST /api/appointments`, `POST /api/reviews`.
- Customer API: `GET /api/auth/me`, `POST /api/auth/register`, `POST /api/auth/login`, and `POST /api/auth/logout`.
- Store API: `POST /api/orders` reserves configured stock and starts payment; `GET /api/payments/zarinpal/callback` verifies the payment before marking an order paid.
- Admin API: session-authenticated endpoints under `/api/admin`; state-changing requests require the session CSRF token.
