# AGENTS.md

Core instructions for anyone (human or AI) working on this repository.

Read `README.md`, `API.md`, and `DEPLOYMENT.md` when you need deeper detail.
When this file and the code disagree, follow the existing code patterns and
update this file as part of your change.

## Project snapshot

- Bilingual (English / Arabic with RTL) abaya shop with a plain HTML/CSS/JS
  storefront, a Node.js + Express backend, and a single SQLite database.
- Stack: Node.js 18+ (22 or 24 LTS recommended), Express 4,
  `better-sqlite3`, `bcryptjs`, `multer`.
- **No build step, no bundler, no frontend framework, and no transpiler.**
  Edit files and restart/reload.
- Single Node process only. SQLite and the in-memory auth rate limiter assume
  one process; do not add clustering or multiple replicas against one database.
- Source of truth files:
  - `server.js` — Express app, pages, API, auth, cart, orders, admin endpoints
  - `db.js` — SQLite schema, seeds, idempotent startup migrations, settings
  - `js/` — page scripts and shared `store.js` / `i18n.js`
  - `css/style.css` — all styles and design tokens
  - `test/e2e.js` — end-to-end test suite (`npm test`)
  - `API.md` — HTTP API contract and backend-rewrite compatibility notes
  - `DEPLOYMENT.md`, `deploy/` — production deployment instructions/examples

## Commands

```bash
npm install          # install dependencies
npm start            # run http://127.0.0.1:3000 (creates data/shop.db on first run)
npm test             # run end-to-end suite on a fresh temp SQLite DB
node --check <file>  # quick syntax check for edited JS
git diff --check     # whitespace/conflict check before committing
```

- There is no linter, formatter, build command, or CI pipeline. Keep the tree
  clean by running `npm test` and `git diff --check` yourself.
- The server does **not** load `.env` automatically. Export variables in the
  shell or use a process manager. `.env.example` is a reference only.
- Default admin login on a fresh database is at `/account.html`:
  `admin@abayastore.local` / `admin123` (seeded only when the database has no
  admin yet). Never rely on those defaults in production.

## Architecture and file responsibilities

- `server.js`: all routes. Static assets are mounted only for `/css`, `/js`,
  `/images`, and `/images/uploads`; HTML pages are served from an explicit
  allowlist map. Never expose `data/`, `db.js`, `server.js`, `test/`, or config
  files.
- `db.js`: creates tables with `CREATE TABLE IF NOT EXISTS`, seeds products,
  admin, and default settings, then runs small idempotent migrations using
  `PRAGMA table_info(...)` + `ALTER TABLE` / backfills.
- `js/store.js`: shared frontend helpers (`window.Store`): `api()`, `esc()`,
  `priceHtml()`, product cards, favorites, cart badge, mobile menu, social auth
  dialog. Reuse these rather than adding duplicate fetch/render helpers.
- `js/i18n.js`: `window.I18N` dictionaries (`en`, `ar`), language persistence in
  `localStorage` (`as_lang`), formatting helpers, and translation `t()`. All
  page scripts are plain browser JS wrapped in IIFEs (ES5 style: `var`,
  function declarations, semicolons).
- `js/<page>.js`: one script per page, loaded with a regular `<script src>` tag.
  Admin UI lives in `js/admin.js`; contact settings links in `js/contact.js`.
- `css/style.css`: edit existing sections (grouped by page/phase) and use the
  `:root` CSS custom properties at the top for colors, spacing, radii, shadows,
  and typography. Do not introduce a CSS framework or inline styles.
- `data/products.json`: seed catalogue only; runtime data lives in SQLite.
- `data/shop.db*`, `images/uploads/`, `.env`, and `node_modules/` are
  gitignored. Never commit them or real secrets/customer data.

## Frontend conventions and invariants

- **CSP is strict:** no inline `<script>`, no inline event handlers
  (`onclick=`, `onchange=`, etc.), and no inline JS. Attach listeners with
  `addEventListener` after inserting markup. Keep external origins limited to
  what the CSP in `server.js` allows; update the CSP deliberately if a new
  origin is truly needed.
- **Escape all dynamic HTML:** use `Store.esc()` for any interpolated API/DB
  value in markup strings. Use `textContent` where possible for plain text.
- **i18n:** never hardcode user-facing text. Add new keys to **both** `en` and
  `ar` dictionaries in `js/i18n.js` (tests enforce identical key sets and that
  every statically referenced key exists). Use:
  - `data-i18n`, `data-i18n-html`, `data-i18n-ph`, `data-i18n-alt`,
    `data-i18n-title`, `data-i18n-aria` in HTML
  - `I18N.t('key')` / `I18N.t('key', { vars })` in JS
  - Arabic text inputs/fields get `dir="rtl" lang="ar"` and appropriate labels.
- **Shared page shell:** every HTML page must keep the skip link, header/nav,
  menu button with `aria-expanded` and `aria-controls="MenuItems"`, favorites
  link with count badge, `<main id="main-content">`, and footer. Do not load the
  same script twice on a page. Every `<img>` needs an `alt` (empty for
  decorative images).
- **Accessibility:** preserve keyboard/focus behavior, `:focus-visible` styles,
  labels tied to form controls with `for`/`id`, status messages with
  `role="status"` / `aria-live`, tab roles (`tablist`/`tab`/`tabpanel`) and
  arrow-key navigation in admin, and 44px minimum touch targets on interactive
  controls. Avoid layout patterns that break RTL; use logical properties and
  existing `html[lang="ar"]` adjustments.
- **Design:** keep the existing editorial rose/neutrals design and responsive
  desktop/mobile layouts. Make targeted additions to the existing CSS patterns
  instead of redesigning unrelated areas.
- **API calls:** use `Store.api(path, { method, body })`; it sends JSON with
  same-origin credentials, throws `Error` with `err.status` and optional
  `err.code`. Show localized errors to users and disable/set `aria-busy` on
  submit buttons while requests are in flight.
- **Admin UI (`js/admin.js`):** tabs are registered in both `TABS` and
  `renderTabs()`; each tab has a `<section id="tab-...">` panel and matching
  tab ARIA attributes. Reuse `panelHead()`, `field()`, and the existing admin
  form/table styles. Use `msg()` for admin feedback, localized `confirm()`
  prompts for destructive actions, and refresh the relevant list after saves.

## Backend conventions and invariants

- **API style:** JSON everywhere except multipart uploads. Errors are
  `{ "error": "Human-readable message" }`; conflict errors may include a
  stable `code` (for example `WHATSAPP_NOT_SENT`). Keep request/response
  shapes documented in `API.md`.
- **Field casing:** public/admin response objects use camelCase for product
  fields (`compareAt`, `lineTotal`, etc.) while admin request bodies use
  snake_case (`name_en`, `compare_at`, `whatsapp_number`, `contact_email`,
  `title_en`, ...). Order admin/status payloads use snake_case where already
  established. When adding fields, match the nearest existing endpoint and
  document it.
- **Localization:** public read endpoints use `langOf(req)` supporting `?lang=ar`
  and the `X-Lang: ar` header (anything else defaults to `en`). Return both
  language variants where applicable plus localized fields (`name`,
  `description`, etc.). Order validation messages are localized when the
  request sends `locale: "ar"`.
- **Auth/security:** cookies are `as_guest` and `as_session` (`HttpOnly`,
  `SameSite=Lax`, `Secure` when configured). Passwords use bcrypt; session
  tokens are stored hashed. Never return password hashes, session tokens, or
  `order_token_hash`. Admin routes must use `requireAdmin` and return `401` when
  signed out / `403` for non-admins. Auth endpoints have an in-memory per-IP
  rate limiter (`429` with `Retry-After`). Do not weaken security headers in
  `server.js`.
- **Trust proxy / deployment:** `TRUST_PROXY` is opt-in via env (set `1` behind
  one Nginx/Caddy proxy). `DB_PATH` and `UPLOAD_DIR` are configurable env paths
  with defaults `data/shop.db` and `images/uploads`; keep uploaded files served
  under `/images/uploads/...`.
- **Uploads:** `multer` memory storage, one `image` field, 5 MB max, MIME
  allowlist `image/jpeg|png|gif|webp`, plus server-side magic-byte verification
  before writing into `uploadDir`. Return `images/uploads/<filename>` paths.
  Reject invalid images with a `400` JSON error. Reuse the existing upload
  endpoint/helpers rather than creating a separate implementation.
- **Prices and stock:** prices are integer YER (no decimals). Server recalculates
  cart/order totals from product rows; never trust client-submitted prices or
  stock. Order creation checks stock and updates `stock`/`sold` in a transaction.
  Cancelling an order restores stock; reopening a cancelled order re-checks and
  re-deducts stock (or returns `409`).
- **WhatsApp gate (must not regress):** orders store `whatsapp_sent_at` and the
  admin cannot change status to `confirmed`, `shipped`, or `delivered` until it
  is set; the customer satisfies it via `POST /api/orders/:id/whatsapp-sent`
  with the raw order token, and admins have a recovery action. Keep the
  `409 { code: "WHATSAPP_NOT_SENT" }` response contract and constant-time token
  verification.
- **Settings:** shop settings live in the `settings` table via
  `getSetting`/`setSetting` (`whatsapp_number`, `contact_email`, `shop_name`,
  homepage offer keys). Validate all supplied fields before writing any of
  them so a rejected request does not partially update settings. Public
  `/api/settings` exposes only public values.
- **Database changes:** update the schema in `db.js` and add an idempotent
  migration for existing databases (check columns with `PRAGMA table_info`,
  add missing columns, backfill safely). Preserve existing data and admin
  edits; seed defaults only when absent. Write prepared statements with bound
  parameters; never interpolate user input into SQL.
- **Admin homepage offer:** validated in `server.js`, stored as `offer_*`
  settings, localized via `/api/offer?lang=ar`, and edited in the admin Offer
  tab with live preview and upload reuse. Keep link/image validation safe
  (no `..` paths, no unsafe protocols, existing-product checks for product
  links).
- **Categories:** admin-managed in the `categories` table (`slug`, EN/AR
  names and descriptions, image, `show_on_home`, `sort_order`). Slugs are
  generated from `name_en` on create and immutable so product links stay
  stable; `products.category` stores the slug. Public `GET /api/categories`
  returns localized ordered rows with `showOnHome` and `count`; product
  responses add localized `categoryName`. Deleting a category with products
  returns `409 { code: "CATEGORY_IN_USE" }`. Default categories seed once via
  the `categories_seeded` settings marker so admin edits/deletions survive
  restarts. If changing category behavior, update validation, API docs,
  `js/admin.js`, storefront rendering, EN/AR labels, tests, and docs together.

## Testing and verification

- `npm test` is the single test command. `test/e2e.js` spawns `server.js` on
  port `3199` with a temporary SQLite DB and upload directory (and a second
  server on `3200` for OAuth redirect checks), exercises APIs/auth/cart/orders/
  admin/settings/offers/uploads/i18n, then cleans up. Use `check(name, cond,
  extra)` for new assertions and `Jar` for cookie-aware client requests.
- Add or extend tests for every behavior change: validation and error statuses,
  auth requirements (401/403), persistence/migrations where relevant, and
  static frontend invariants where markup/JS changed. Do not delete, skip, or
  weaken existing checks to make tests pass.
- The suite also enforces static invariants: EN/AR i18n key symmetry and
  presence, no inline event handlers, every image has `alt`, every page has
  skip link + main landmark, no duplicate scripts, menu ARIA wiring, and
  stylesheet/admin hooks checked by string assertions. New UI must satisfy
  these checks.
- When the number of checks changes, update the test count in `README.md`
  (currently stated in "Running tests").
- For UI changes, manual browser verification in English and Arabic at desktop
  and mobile widths is expected when possible (RTL layout, responsive menus,
  focus/keyboard, admin flows). Never commit with failing tests.

## Documentation and configuration sync

- Update `README.md` when behavior, admin workflows, env vars, tests, or
  maintenance instructions change.
- Update `API.md` for every added/changed endpoint, request/response shape,
  validation rule, cookie/auth behavior, error/status contract, or security
  invariant. It is the compatibility reference for backend rewrites.
- Update `.env.example`, `README.md` configuration table, and `DEPLOYMENT.md`
  (plus `deploy/` examples if relevant) whenever a new env var or deployment
  requirement is introduced.
- Keep comments concise and explain non-obvious decisions (migrations, security
  gates, compatibility constraints), not every line.

## Version control and workflow

- Check `git status` before editing. Do not modify, revert, or include unrelated
  uncommitted work from someone else in your commit. Stage only files belonging
  to your task.
- Commit style in this repo is a concise imperative sentence, e.g. `Add ...`,
  `Fix ...`, `Gate ...`, `Document ...`, `Improve ...`. One coherent change per
  commit; avoid vague `wip`/`update` messages. No force pushes or history
  rewrites.
- Before committing: run `npm test` (or explain a justified reason if tests
  cannot run), run `git diff --check`, review `git diff`/`git status`, and
  ensure generated/temporary files (`data/shop.db*`, `images/uploads/*`,
  test uploads) are not staged.
- The user expects finished work committed once verified unless they ask to
  leave it uncommitted. Do not commit real credentials, customer data, or
  local database/uploads.

## Feature checklist

When adding a feature, cover the layers that apply:

1. Schema + idempotent migration and seeds in `db.js` if persistence changes.
2. Input validation, auth, localization, and error contracts in `server.js`.
3. Frontend wiring in page script using `Store.api`, `I18N`, `Store.esc`.
4. Admin UI in `js/admin.js` if admins need to manage it.
5. EN + AR dictionary entries in `js/i18n.js`, with RTL and accessibility.
6. CSS changes in `css/style.css` using existing tokens/patterns.
7. `test/e2e.js` coverage plus static invariant compatibility.
8. Docs: `README.md`, `API.md`, `DEPLOYMENT.md` / env examples as applicable.
9. Verify, clean diff, commit.
