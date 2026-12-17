# Abaya Store

A complete e-commerce website for abayas — bilingual (English/Arabic with RTL),
cash-on-delivery ordering via WhatsApp, and a built-in admin panel.
Built in the same style as the original static site (dusty-rose `#ac6060`,
`.btn` pills, `col-2/3/4` grid, radial-gradient header) on a small Node.js backend.

## Run it

```bash
npm install
npm start          # http://127.0.0.1:3000
```

Requires Node.js 18+. No build step and no separate database server:
data lives in a single SQLite file (`data/shop.db`, created on first run
and seeded automatically with the 8-product catalogue).

Configuration is via environment variables — see `.env.example`. The most
important ones:

| Variable | Default | Purpose |
|---|---|---|
| `PORT` / `HOST` | `3000` / `127.0.0.1` | Where the server listens |
| `DB_PATH` | `data/shop.db` | SQLite file location |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` / `ADMIN_NAME` | `admin@abayastore.local` / `admin123` | First admin account, seeded on first run — **change this** |
| `WHATSAPP_NUMBER` | `967700000000` (placeholder) | Shop WhatsApp number orders are sent to. Replace it in the admin panel → Settings |

## Test it

```bash
npm test           # boots the server on a temp DB and runs 113 end-to-end checks
```

## Features

- **Storefront** — home (featured/latest), product listing with search,
  category filter, sorting and pagination, product details with size/quantity.
- **Cart** — persistent for guests and logged-in users (server-side, cookie-based),
  merges into the account cart on login.
- **Checkout** — cash on delivery. The shop receives the order in the database
  *and* as a WhatsApp message; the delivery fee is agreed in that conversation
  (it is not charged in-cart). Prices and stock are always validated server-side.
- **Accounts** — register/login with hashed passwords and sessions, order history.
- **Admin panel** (`admin.html`, admins only) — add/edit/delete products
  (bilingual names/descriptions, YER prices, stock, image upload), manage orders
  (`new → confirmed → shipped → delivered / cancelled`), and shop settings.
- **English/Arabic toggle** in the navbar — full RTL mirroring, Arabic webfont,
  per-locale Yemeni Rial formatting (`34,000 YER` / `34,000 ر.ي.`).
- **Accessibility polish** (better-* skills): skip-to-content link, landmarks,
  visible focus rings, labelled controls, keyboard-operable menu/gallery/tabs,
  `prefers-reduced-motion` support, tabular numbers, and 44px button targets —
  same visual style throughout.
- **Security hardening**: strict CSP and security headers, no inline event
  handlers, HttpOnly/SameSite cookies (optional `Secure`), bcrypt(12), login
  rate limiting, server-side validation, magic-byte image upload checks, and
  transactional stock handling when orders are cancelled/re-confirmed.

## Prices & catalogue

The 8 seeded products use the photos in `images/Products/prod1–8.jpg` with
bilingual names/descriptions, ratings, stock, and prices in Yemeni Rial.
Edit them anytime in the admin panel. Product photos uploaded in admin are
stored under `images/uploads/` (gitignored).

## Project structure

```
server.js          Express app: pages, JSON API (products, auth, cart, orders, admin)
db.js              SQLite schema + seeding (products from data/products.json, first admin)
data/products.json Seed catalogue (bilingual)
index.html         Home (API-rendered featured/latest)
product.html       All products (search/filter/sort/pagination)
product-details.html  Single product + related
cart.html          Shopping cart
checkout.html      COD checkout form
confirmation.html  Order placed + WhatsApp button
account.html       Login/register + order history
admin.html         Admin panel
about.html / contact.html
css/style.css      All styles (original design + appended page sections)
js/i18n.js         EN/AR dictionary + language toggle
js/store.js        Shared API/render helpers, cart badge, mobile menu
js/main.js, js/products.js, js/product.js, js/cart.js, js/checkout.js,
js/confirmation.js, js/account.js, js/admin.js, js/contact.js
test/e2e.js        End-to-end test (`npm test`)
```

## Before launching

1. Set a real `ADMIN_PASSWORD` (or change it after first login via a new admin account).
2. In **Admin → Settings**, replace the placeholder WhatsApp number with the shop's real number.
3. Review the seeded product names, photos, and YER prices in the admin panel.
4. Deploy on any host that runs Node.js (a VPS or Node-friendly PaaS) — static-only
   hosting won't work because the shop needs the backend and database.
