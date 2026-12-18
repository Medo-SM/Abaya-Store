# Abaya Store

A bilingual (English / Arabic with RTL) abaya shop with a cash-on-delivery
checkout, WhatsApp order handoff, customer accounts, admin-managed categories,
product comments with customer reports, and a built-in admin panel.

The storefront is plain HTML/CSS/JavaScript. The backend is Node.js + Express
with a single SQLite database, so there is no build step and no separate
database server to maintain.

**Stack:** Node.js 18+, Express, better-sqlite3, bcryptjs, multer

The HTTP JSON API is documented in [API.md](API.md). Step-by-step production
setup is in [DEPLOYMENT.md](DEPLOYMENT.md).

---

## Quick start

```bash
npm install
npm start
```

Open **http://127.0.0.1:3000**.

On first run the server creates `data/shop.db` and seeds:

- the 8-product catalogue from `data/products.json`
- the default categories (`Embroidered`, `Classic`, `Belted` shown on the home
  page; `Wrap` hidden)
- the first admin account from `ADMIN_EMAIL` / `ADMIN_PASSWORD`
- the shop settings (`shop_name`, `whatsapp_number`)

There is no build step. Edit HTML, CSS or JS and reload the page.

### Default admin login

| Field | Default |
|---|---|
| Admin page | `/admin.html` (sign in through `/account.html` first) |
| Email | `admin@abayastore.local` |
| Password | `admin123` |

These defaults are only used when the database has **no admin account yet**.
Change them before the site goes live — see [Security checklist](#security-checklist).

---

## Configuration

The app reads configuration from environment variables. `.env.example` is a
reference file only; the server does **not** load `.env` automatically. Export
the variables in your shell, or set them in your process manager / hosting
panel.

```bash
export PORT=3000
export HOST=0.0.0.0
export ADMIN_EMAIL=owner@example.com
export ADMIN_PASSWORD='a-long-unique-password'
export WHATSAPP_NUMBER=967771234567
npm start
```

If you prefer a local file, load it explicitly before starting:

```bash
set -a
. ./.env
set +a
npm start
```

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` | Bind address. Use `0.0.0.0` behind a reverse proxy or in a container |
| `TRUST_PROXY` | unset | Set to `1` behind one reverse proxy so `req.ip` and `req.protocol` use `X-Forwarded-*` headers |
| `DB_PATH` | `data/shop.db` | SQLite file location (relative paths resolve from the project root) |
| `UPLOAD_DIR` | `images/uploads` | Directory for admin-uploaded images (relative paths resolve from the project root) |
| `ADMIN_NAME` | `Store Admin` | Name for the first seeded admin |
| `ADMIN_EMAIL` | `admin@abayastore.local` | Email for the first seeded admin |
| `ADMIN_PASSWORD` | `admin123` | Password for the first seeded admin |
| `WHATSAPP_NUMBER` | `967700000000` | Initial shop WhatsApp number (digits only) |
| `COOKIE_SECURE` | `0` | Set to `1` behind HTTPS to mark session cookies `Secure` |
| `NODE_ENV` | unset | `production` also enables secure cookies |
| `OAUTH_BASE_URL` | request host | Public HTTPS origin used to build social login callback URLs |
| `GOOGLE_CLIENT_ID` | unset | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | unset | Google OAuth client secret |
| `APPLE_CLIENT_ID` | unset | Apple Service ID (`client_id` for Sign in with Apple) |
| `APPLE_TEAM_ID` | unset | Apple Developer Team ID |
| `APPLE_KEY_ID` | unset | Key ID for the Sign in with Apple private key |
| `APPLE_PRIVATE_KEY` | unset | Contents of the `.p8` private key (newlines may be literal `\n`) |

`ADMIN_*` and `WHATSAPP_NUMBER` only seed an empty database. After that, manage
the shop from the admin panel.

### Social login (optional)

Google and Apple sign-in buttons appear on the account page and in the saved
favorites prompt only when the matching environment variables are configured.
Register these callback URLs with each provider (replace the origin with your
public HTTPS origin):

- Google: `https://your-shop.example/api/auth/oauth/google/callback`
- Apple: `https://your-shop.example/api/auth/oauth/apple/callback`

Existing accounts are linked by verified email the first time a customer uses a
provider; new social customers get a normal customer account. If no provider is
configured, email/password sign-in remains the only option.

---

## Using the storefront

| Page | What it does |
|---|---|
| `index.html` | Home: hero, categories, featured and latest products, offer, testimonials |
| `product.html` | Full catalogue with search, category filter, sorting and pagination |
| `product-details.html?id=1` | Product details, size and quantity, add to cart, customer comments, related items |
| `cart.html` | Cart with quantity controls and subtotal |
| `checkout.html` | Cash-on-delivery form (name, phone, governorate, city, address, notes) |
| `confirmation.html` | Order confirmation and the WhatsApp order button |
| `account.html` | Register / log in, profile, order history |
| `favorites.html` | Saved favorites for signed-in customers |
| `about.html` | About the atelier |
| `contact.html` | WhatsApp and email contact |
| `admin.html` | Admin panel (admins only) |

### Customer flow

1. Browse the catalogue and open a product.
2. Choose a size and quantity, then add it to the cart.
3. Open the cart and continue to checkout.
4. Fill in the delivery details and place the order.
5. The order is stored in the database and an **Arabic** WhatsApp message is
   prepared for the shop, whichever language was used on the site.
6. The customer opens the WhatsApp link, sends the message, then taps
   **“I've sent the message on WhatsApp”** on the confirmation page. Opening
   WhatsApp alone does not mark it sent.
7. The shop confirms the order once the WhatsApp message has been marked sent.
   Delivery fee is agreed in that WhatsApp conversation; it is **not** added
   in the cart. Payment is cash on delivery.

Carts work for guests and signed-in customers. A guest cart is merged into the
account cart on login. Cart contents and prices are validated again on the
server when the order is placed.

### Favorites

Favorites are account-only: signed-in customers can tap the heart on a product
card or product page to save it, see the count in the header, and manage saved
items on `favorites.html`.

Guests who tap a heart stay on the same page: a centered **“Save this item to
your wishlist”** dialog opens over the product (a bottom sheet on mobile) with
quick **Continue with Google** / **Continue with Apple** options when configured,
plus **Log in**, **Create account** and **Cancel** for email sign-in. After
signing in they return to the page they were on and the intended product is
saved automatically, with the heart filled. Favorites stay with the account
across sign-ins, and deleting a product removes it from every customer’s
favorites.

### Product comments

Signed-in customers can leave one active comment per product, edit or delete
their own comment, and report another customer's comment. Comments show a
masked author name (first name and last initial) and a **Verified purchase**
badge with the purchased size when the author has a non-cancelled order
containing the product. There are no star ratings. Deleted or admin-removed
comments disappear from the product page.

Guests can read comments but are prompted to sign in before posting or
reporting. After a comment is deleted or removed, the customer can post a new
one on the same product.

### Language

The `العربية / English` button in the navbar switches the whole site between
English and Arabic, including RTL layout, translated labels and Yemeni Rial
formatting (`34,000 YER` / `34,000 ر.ي.`). The choice is stored in the browser.

---

## Using the admin panel

Go to `/account.html`, sign in with an admin account, then open `/admin.html`.
A signed-out visitor is redirected to the account page.

### Products tab

- **Add product** opens the product form.
- **Edit** loads an existing product into the same form.
- **Delete** asks for confirmation and removes the product permanently.
- Every product needs an English name, Arabic name, positive YER price and an
  image. Description, compare-at price, stock, category and the
  `Featured` / `Latest` flags are optional or have defaults.
- The category dropdown is populated from **Admin → Categories**; add a
  category there before assigning products to it.
- `Featured` products appear on the home page’s featured row.
- `Latest` products appear on the home page’s latest row.
- Set a **compare-at price** higher than the price to show a sale price.
- **Photos**: paste a cover image path such as `images/Products/prod1.jpg`, or
  upload up to 8 photos at once. The first photo is the cover shown in listings
  and product cards; use **Make cover** and **Remove** to reorder the gallery.
  Uploads are saved to `UPLOAD_DIR` (default `images/uploads/`), limited to 5 MB
  per file, JPG / PNG / GIF / WebP. The server checks the real file contents,
  not just the file extension.
- Stock `0` shows as out of stock; low stock is highlighted in the table.

### Categories tab

- **Add Category** / **Edit** creates or updates a category with English and
  Arabic names (required), English and Arabic descriptions, an image, sort
  order and the **Show on homepage** toggle.
- Category images accept a pasted `images/...` path or an upload using the same
  size and file-type checks as product images.
- **Show on homepage** and **Sort order** control the home page category grid;
  the catalogue page lists all categories for filtering.
- Slugs are generated from the English name on creation and never change, so
  existing product links stay stable after renames.
- **Delete** asks for confirmation and is blocked while any product still uses
  the category; move or delete those products first.

### Orders tab

Orders are newest first. Each card shows the customer, phone, delivery address,
notes, items, total and whether the WhatsApp message has been marked as sent.
Use the status dropdown to move an order through:

| Status | Meaning |
|---|---|
| `New` | Order received, not confirmed yet |
| `Confirmed` | Customer confirmed on WhatsApp |
| `Shipped` | Handed to delivery |
| `Delivered` | Completed |
| `Cancelled` | Cancelled |

**WhatsApp confirmation gate:** an order cannot be changed to `Confirmed`,
`Shipped` or `Delivered` until its WhatsApp message is marked as sent. The
confirmation page records this when the customer taps **“I've sent the message
on WhatsApp”**. If the customer sent the message without tapping the button,
an admin can use **Mark WhatsApp message as sent** on the order card. The
action is idempotent and does not change the status by itself. `New` and
`Cancelled` remain available while the message is unmarked.

**Stock behaviour:** placing an order deducts stock and increases `sold`.
Changing an order to `Cancelled` returns the items to stock. Reopening a
cancelled order deducts stock again; if there is not enough stock the change is
refused and the order stays cancelled. Keep this in mind when editing stock
manually.

The filter at the top narrows the list by status. Totals exclude delivery,
which is agreed with the customer separately.

### Comments tab

- Comments are listed newest first with author name/email, a product link,
  comment text, report count and full report details (reporter name/email,
  reason, optional details, timestamp).
- **Reported** (default) shows active comments with open reports. **All** shows
  every comment, including removed ones. **Removed** shows soft-deleted
  comments with who removed them and when.
- **Dismiss reports** resolves the open reports without removing the comment.
- **Remove comment** asks for confirmation, hides the comment from customers,
  and resolves its open reports. The author can post again afterwards.
- Resolved report history stays visible so moderators can see what was
  reported.

### Homepage Offer tab

Controls the highlighted offer section on the home page (`index.html`).

- **Show this offer on the homepage** — untick to hide the section completely.
- **Prefill from a product** — choose a product to copy its English/Arabic
  names and descriptions, image and link into the offer fields; review the
  result before saving.
- **Offer image** — paste an existing path such as `images/exclusive2.png`, or
  upload a file with the same size and file-type checks as product uploads. A
  live preview updates as you edit.
- **Product link** — pick a catalogue product from the dropdown, or enter a
  custom URL (a safe relative path or `http(s)` address) in the field below.
- **Kicker, Title, Description, Button label** and **Image alt text** — fill in
  both English and Arabic. Titles and button labels are required; empty alt
  text falls back to the title.
- **Save** publishes the change immediately. The storefront fetches
  `/api/offer` and renders the matching language; switching
  `English / العربية` reloads the offer in that language.

New databases seed the section with the Goldina Hairpin content. Existing
databases receive the defaults only for missing offer settings, so admin edits
are preserved.

### Settings tab

- **WhatsApp number** — digits only, including country code (9–15 digits). This
  is used by the contact page and by the WhatsApp button on order confirmation.
- **Contact email** — the address shown on the contact page email link and
  updated by the contact page from `/api/settings`.
- **Shop name** — shown where the shop name is rendered from settings.

Changes are saved in the database and appear on the storefront immediately.

---

## Daily and weekly maintenance

### Every day

- Open **Admin → Orders** and check new orders.
- Send the Arabic WhatsApp details and confirm each order with the customer on
  WhatsApp, then update its status. Use **Mark WhatsApp message as sent** if a
  customer sent the message without tapping the confirmation button.
- Check stock for products that are running low.

### Every week

- Review the catalogue: prices, descriptions, photos and `Featured` / `Latest`
  flags.
- Review the homepage offer in **Admin → Homepage Offer**, especially if a
  linked product is changing.
- Review reported comments in **Admin → Comments** and dismiss or remove them.
- Check that the WhatsApp number in **Admin → Settings** is still correct.
- Confirm that backups are running (see below).
- Run `npm test` if you changed code.

### When adding or changing products

1. Prepare one or more photos, ideally portrait (4:5) and under 5 MB each.
2. Add or edit the product in the admin panel and upload the photos; the first
   photo is the cover.
3. Fill in both English and Arabic names and descriptions — the site shows one
   or the other depending on the visitor’s language.
4. Set price and stock. Use a compare-at price only for a real discount.
5. Tick `Featured` or `Latest` if the product should appear on the home page.
6. Save and check the product on `product.html` and its detail page.

### When an order is cancelled

Set the status to `Cancelled` in the admin panel so the items return to stock.
Do not only edit stock manually; that can make stock disagree with order
history.

---

## Database, uploads and backups

Everything persistent lives in two places:

| Path | Contents |
|---|---|
| `data/shop.db` | Products, users, sessions, carts, favorites, orders, settings |
| `images/uploads/` (or `UPLOAD_DIR`) | Product images uploaded through the admin panel |

`data/shop.db` uses SQLite WAL mode, so `shop.db-wal` and `shop.db-shm` may also
exist while the server is running.

On startup, `db.js` upgrades older databases in place: it adds the
`orders.whatsapp_sent_at` and `orders.order_token_hash` columns if missing and
backfills confirmed, shipped or delivered orders with their `created_at` time
as the WhatsApp sent timestamp so existing orders remain editable.

### Backup

Safest option — stop the server, then copy the database and uploads
(use your `UPLOAD_DIR` path if you changed it from the default `images/uploads/`):

```bash
# stop the server first
cp data/shop.db data/shop.db-wal data/shop.db-shm /path/to/backups/ 2>/dev/null
cp -r images/uploads /path/to/backups/uploads
```

Online backup without stopping the server:

```bash
mkdir -p data/backups
sqlite3 data/shop.db ".backup 'data/backups/shop-$(date +%F).db'"
```

Then copy `images/uploads/` separately. A database backup without the uploads
folder will restore product records but not uploaded photos.

### Restore

1. Stop the server.
2. Replace `data/shop.db` (and remove stale `shop.db-wal` / `shop.db-shm`).
3. Restore `images/uploads/` if needed.
4. Start the server and check **Admin → Products** and **Admin → Orders**.

### Reset the shop (destructive)

Only for a fresh demo or a deliberate reset:

1. Stop the server.
2. Delete `data/shop.db`, `data/shop.db-wal`, `data/shop.db-shm`.
3. Optionally delete `images/uploads/`.
4. Start the server. The catalogue, admin account and settings are seeded
   again from `data/products.json` and the environment variables.

This deletes all orders, users and settings. Back up first.

### Seed catalogue

`data/products.json` is only read when the products table is empty. Editing it
does **not** update an existing shop — use the admin panel for live changes.
It is the reference for a fresh install or a reset.

On startup, `db.js` also creates the `categories`, `favorites`, `product_comments` and
`comment_reports` tables if they are missing, removes legacy `rating` /
`reviews` columns from existing product tables, and seeds missing homepage
offer settings with the Goldina Hairpin defaults without overwriting existing
values. Categories are seeded once per database using the `categories_seeded`
setting marker, so admin edits or deletions are not restored on restart.

---

## Running tests

```bash
npm test
```

The test suite starts the server on port `3199` with a temporary SQLite
database, runs 298 checks covering the catalogue, categories and category CRUD,
auth, favorites, OAuth provider configuration, cart, checkout, order stock
handling, WhatsApp confirmation gate, product comments and report moderation,
admin CRUD, multi-photo uploads, homepage offer, settings and i18n symmetry,
then removes the temporary database. It does not touch your production database.

Useful health check for monitoring:

```bash
curl http://127.0.0.1:3000/api/health
# {"ok":true,"service":"abaya-store"}
```

---

## Customising the site

| What | Where |
|---|---|
| Colours, spacing, type scale, radii | `css/style.css` `:root` tokens at the top |
| Page styles | `css/style.css` (sections are grouped by phase/page) |
| English / Arabic text | `js/i18n.js` — keep both dictionaries in sync |
| Static page content | the relevant `.html` file (`about.html`, `contact.html`, etc.) |
| Product catalogue | admin panel (or `data/products.json` for a fresh install) |
| Product categories | admin panel → Categories |
| Shop name / WhatsApp / contact email | admin panel → Settings |
| Homepage offer | admin panel → Homepage Offer |
| Customer comments | product page / admin panel → Comments |
| Logo and static images | `images/` |

The test suite checks that every key in the English dictionary also exists in
Arabic. When adding a label, add it to both dictionaries and use the same
`data-i18n` key in the HTML.

---

## Deployment

The site needs a host that runs Node.js and can keep a persistent disk. Static
hosting alone will not work because checkout, accounts and admin need the
backend and database.

For the complete production setup guide — environment variables, systemd,
Nginx/Caddy, first-run configuration, backups, upgrades, security, and
troubleshooting — see **[DEPLOYMENT.md](DEPLOYMENT.md)**.

1. Install Node.js 18+ (Node 22 or 24 LTS recommended) and run
   `npm ci --omit=dev`.
2. Set `HOST`, `PORT`, `DB_PATH`, `UPLOAD_DIR`, `ADMIN_*`, `WHATSAPP_NUMBER`
   and `COOKIE_SECURE=1` (or `NODE_ENV=production`) in the service environment.
   Set `TRUST_PROXY=1` when running behind Nginx/Caddy so rate limiting uses the
   real client IP and OAuth callback URLs use HTTPS. Add `OAUTH_BASE_URL` and
   the Google/Apple OAuth variables if you enable social sign-in.
3. Run `npm start` under a process manager (systemd, pm2, Docker, or your
   host’s Node runner) so it restarts after crashes and reboots.
4. Put Nginx/Caddy in front for HTTPS and proxy requests to the Node port.
5. Keep the database directory (`DB_PATH`) and upload directory (`UPLOAD_DIR`)
   as persistent volumes and include them in backups.
6. Restrict access to the server and keep `.env`, `data/`, and uploaded files
   out of git (they are already in `.gitignore`).

Ready-to-adapt examples live in `deploy/`:

- `deploy/abaya-store.service` — systemd unit for `/opt/abaya-store`
- `deploy/abaya-store.env.example` — `/etc/abaya-store.env` with production settings
- `deploy/nginx.conf.example` — HTTPS reverse proxy with `X-Forwarded-*` headers
- `deploy/Caddyfile.example` — minimal automatic-HTTPS Caddy config

Example `/etc/abaya-store.env` for systemd:

```ini
PORT=3000
HOST=127.0.0.1
DB_PATH=/var/lib/abaya-store/shop.db
UPLOAD_DIR=/var/lib/abaya-store/uploads
TRUST_PROXY=1
NODE_ENV=production
COOKIE_SECURE=1
ADMIN_EMAIL=owner@example.com
ADMIN_PASSWORD=change-me-before-first-run
WHATSAPP_NUMBER=967771234567
```

Start the server once with that environment so the admin is seeded, then change
the password as described below. The database path must be writable by the
service user; the parent directory is created automatically. Keep uploaded
files under `UPLOAD_DIR` on the persistent volume too (`images/uploads` by
default when `UPLOAD_DIR` is unset).

---

## Security checklist

- [ ] Change the seeded admin password before launch.
- [ ] Set a real WhatsApp number in **Admin → Settings**.
- [ ] Set a real contact email in **Admin → Settings**.
- [ ] Serve the site over HTTPS and set `COOKIE_SECURE=1` or
      `NODE_ENV=production`.
- [ ] Keep `.env`, `data/shop.db` and the upload directory (`UPLOAD_DIR`, default `images/uploads/`) private and backed up.
- [ ] Do not commit real passwords, phone numbers, OAuth secrets/keys or customer data.
- [ ] Keep Node.js and `npm` dependencies updated; run `npm audit` periodically.
- [ ] Review the admin account list if you add staff accounts.

### Change the admin password

The admin panel does not expose a password-change form. Update the bcrypt hash
directly while the server is stopped:

```bash
node -e "
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');
const db = new Database(process.env.DB_PATH || 'data/shop.db');
const [email, password] = process.argv.slice(1);
db.prepare(\"UPDATE users SET password_hash=? WHERE email=? AND role='admin'\")
  .run(bcrypt.hashSync(password, 12), email);
console.log('password updated');
" admin@abayastore.local 'new-long-password'
```

Restart the server and sign in with the new password. The seeded
`ADMIN_PASSWORD` is ignored once an admin already exists.

### Create another admin account

Register a normal account through `account.html`, then promote it while the
server is stopped:

```bash
sqlite3 data/shop.db "UPDATE users SET role='admin' WHERE email='staff@example.com';"
```

---

## Troubleshooting

| Problem | Check |
|---|---|
| `EADDRINUSE` on start | Another process is using the port. Change `PORT` or stop the old process. |
| Admin login fails | Confirm the email/password, and remember the seeded admin is only created on first run. After 10 failed attempts per 15 minutes, wait and try again. |
| Products or orders look stale | Hard-reload the page (`Ctrl+Shift+R`). Static files have no cache-busting version. |
| Uploaded image does not show | Confirm the file is under `UPLOAD_DIR` (default `images/uploads/`), the product image field starts with `images/`, and the upload was JPG/PNG/GIF/WebP under 5 MB. |
| WhatsApp button opens the wrong number | Update **Admin → Settings** and save; the contact page fetches the number from the API. |
| Cannot reopen a cancelled order | There is not enough stock for one of its items. Raise the stock first, then change the status. |
| Database is locked | Another process is writing to the same `data/shop.db`. Stop duplicate server instances and retry. |
| Orders disappeared after reset | The database was deleted or replaced. Restore the latest backup. |
| Arabic text is missing | Add the key to both dictionaries in `js/i18n.js`; `npm test` reports missing or asymmetric keys. |

---

## Project structure

```
API.md                  HTTP API reference and backend compatibility notes
DEPLOYMENT.md           Production deployment guide
server.js               Express app: pages, JSON API, auth, cart, orders, admin
db.js                   SQLite schema, seeding, settings helpers
data/products.json      Seed catalogue (bilingual, 8 products)
data/shop.db            Live SQLite database (gitignored, created on first run)
index.html              Home
product.html            Catalogue with search / filter / sort / pagination
product-details.html    Single product, comments and related products
cart.html               Cart
checkout.html           Cash-on-delivery checkout
confirmation.html       Order confirmation + WhatsApp handoff
account.html            Login / register / order history
favorites.html          Saved favorites page
admin.html              Admin panel shell
about.html              About page
contact.html            Contact page
css/style.css           All styles and design tokens
js/i18n.js              EN/AR dictionaries and language toggle
js/store.js             Shared API, rendering, favorites, cart badge, mobile menu
js/main.js              Home page
js/products.js          Catalogue page
js/product.js           Product detail page and comments
js/cart.js              Cart page
js/checkout.js          Checkout form
js/confirmation.js      Confirmation page
js/account.js           Account and order history
js/favorites.js         Saved favorites page
js/admin.js             Admin products / categories / orders / comments / homepage offer / settings
js/contact.js           Contact page WhatsApp and email links
test/e2e.js             End-to-end test suite (`npm test`)
deploy/                 systemd unit, env file, Nginx and Caddy examples
images/                 Logos, static photos, category images
images/uploads/         Default admin-uploaded image directory (gitignored)
```

---

## Before launching

1. Set a real admin email and password **before** the first start, or change the
   password with the script above.
2. In **Admin → Settings**, replace the placeholder WhatsApp number with the
   shop’s real number.
3. Set the contact email in **Admin → Settings**.
4. Review every seeded product: names, Arabic translations, photos, prices,
   stock, and the `Featured` / `Latest` flags.
5. Place a test order end-to-end (including the WhatsApp message) and then
   cancel it so the stock returns.
6. Set up HTTPS, backups, and uptime monitoring against `/api/health`.
