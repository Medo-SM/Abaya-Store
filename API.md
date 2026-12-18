# HTTP API Reference

Abaya Store exposes a JSON API from `server.js`, used by the storefront and admin panel. This document describes the current contracts so the frontend can be kept compatible if the backend is rewritten.

## Overview

- **Base URL:** same origin as the storefront, e.g. `http://127.0.0.1:3000`
- **Format:** JSON (`application/json`) except image uploads, which use `multipart/form-data`.
- **Currency:** integer Yemeni Rial (`YER`) values; no decimals.
- **Timestamps:** SQLite UTC strings, usually `YYYY-MM-DD HH:MM:SS`.
- **Localization:** most public read endpoints accept `?lang=ar` or the `X-Lang: ar` header. Anything other than `ar` falls back to `en`. Without `lang`, read endpoints default to English.
- **Unknown API routes:** return `404 { "error": "Not found" }`.
- **CORS:** not enabled; the frontend and API are expected to share an origin.
- **Request size limit:** JSON and URL-encoded bodies are limited to `1mb`.
- **Security headers:** responses include CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy`, `Permissions-Policy`, and HSTS.

### Authentication model

The API uses HttpOnly cookies, not bearer tokens. There is no separate API key or CSRF token.

| Cookie | Purpose | Lifetime | Flags |
|---|---|---|---|
| `as_guest` | Guest cart/favorites identity | 30 days | `HttpOnly; SameSite=Lax; Path=/` |
| `as_session` | Signed-in session token | 30 days | `HttpOnly; SameSite=Lax; Path=/` |
| `as_oauth_tx` | Short-lived OAuth transaction state | 10 minutes | `HttpOnly`, `Lax` for Google / `None` for Apple |

- A random `as_guest` cookie is created automatically when missing.
- Login/register creates a session token, stores only its SHA-256 hash in the database, and sets `as_session`.
- `Secure` is added to cookies when `NODE_ENV=production` or `COOKIE_SECURE=1`.
- Admin endpoints require a signed-in user with `role: "admin"`.
- Auth failures:
  - `401 { "error": "Please log in" }`
  - `403 { "error": "Admins only" }`

### Common error format

Most errors are:

```json
{ "error": "Human-readable message" }
```

Some conflict errors add a stable `code`, notably:

```json
{
  "error": "WhatsApp message has not been marked as sent yet",
  "code": "WHATSAPP_NOT_SENT"
}
```

Common status codes:

| Status | Meaning |
|---|---|
| `200` | Success |
| `201` | Created resource (`POST /api/orders`, `POST /api/admin/products`, `POST /api/products/:id/comments`, `POST /api/comments/:id/report`) |
| `400` | Validation error, invalid JSON, bad upload, empty cart |
| `401` | Login or admin login required |
| `403` | Non-admin accessing admin route, or invalid order token |
| `404` | Resource not found |
| `409` | Duplicate email, duplicate comment/report, WhatsApp gate, or stock conflict |
| `429` | Auth rate limit exceeded; `Retry-After` header is set |
| `500` | `{ "error": "Server error" }` |

---

## Data shapes

### User

```json
{
  "id": 1,
  "name": "Store Admin",
  "email": "admin@abayastore.local",
  "phone": "",
  "role": "admin"
}
```

`role` is `"customer"` or `"admin"`. Password hashes are never returned.

### Product

```json
{
  "id": 1,
  "name": "Silver Mist Pleated Abaya",
  "name_en": "Silver Mist Pleated Abaya",
  "name_ar": "عباية الضباب الفضي المكسّرة",
  "description": "A flowing grey-blue abaya...",
  "description_en": "A flowing grey-blue abaya...",
  "description_ar": "عباية رمادية مزرقة...",
  "price": 34000,
  "compareAt": 38000,
  "onSale": true,
  "category": "embroidered",
  "categoryName": "Embroidered",
  "image": "images/Products/prod1.jpg",
  "images": ["images/Products/prod1.jpg"],
  "stock": 12,
  "sold": 0,
  "featured": true,
  "latest": false,
  "favorite": false,
  "sizes": ["XS", "S", "M", "L", "XL"]
}
```

- `name` and `description` are localized according to `lang`; `name_en`, `name_ar`, `description_en`, and `description_ar` are always present.
- `category` is the category slug stored on the product. `categoryName` is the localized display name from the `categories` table, falling back to the slug if the category row no longer exists.
- `compareAt` is `null` when no compare-at price exists.
- `image` is the cover photo (first entry of `images`), used by product cards, cart and orders.
- `images` is the ordered array of product photo paths (at least one entry; legacy single-image products return `[image]`).
- `favorite` is `true` only when the signed-in customer has favorited the product.
- Product sizes are currently fixed globally to `XS, S, M, L, XL`.

### Comment

```json
{
  "id": 4,
  "text": "Lovely fabric and fast delivery.",
  "userName": "Sara A.",
  "createdAt": "2026-12-18 15:05:00",
  "updatedAt": null,
  "verifiedPurchase": true,
  "size": "M",
  "mine": false,
  "reportedByMe": false
}
```

- `text` is plain text, 2–1000 characters after trimming.
- `userName` is a masked public display name derived from the account name (first name plus last initial).
- `verifiedPurchase` is `true` and `size` is set when the author has a non-cancelled order containing the product; otherwise `verifiedPurchase` is `false` and `size` is `null`.
- `mine` is `true` only when the signed-in viewer is the author.
- `reportedByMe` is `true` when the signed-in viewer has reported the comment.
- `updatedAt` is `null` until the author edits the comment.
- Comments are soft-deleted; removed comments are hidden from public responses.
- There are no star ratings or rating summaries.

### Cart

```json
{
  "items": [
    {
      "cartId": 5,
      "productId": 1,
      "name": "Silver Mist Pleated Abaya",
      "name_en": "Silver Mist Pleated Abaya",
      "name_ar": "عباية الضباب الفضي المكسّرة",
      "image": "images/Products/prod1.jpg",
      "price": 34000,
      "size": "M",
      "quantity": 2,
      "lineTotal": 68000,
      "stock": 12
    }
  ],
  "subtotal": 68000,
  "count": 2
}
```

- `cartId` identifies the cart line for update/remove operations.
- Cart ownership is the signed-in user when authenticated, otherwise the `as_guest` identity.
- `price` and `lineTotal` are recalculated from the current product price.
- Quantities are capped at current product stock.

### Order

Order rows contain:

```json
{
  "id": 10,
  "user_id": null,
  "customer_name": "Customer Name",
  "phone": "770123456",
  "governorate": "Aden",
  "city": "Crater",
  "address": "Street 1, Building 2",
  "notes": "",
  "subtotal": 68000,
  "status": "new",
  "locale": "en",
  "created_at": "2026-12-18 15:00:00",
  "whatsapp_sent_at": null
}
```

`order_token_hash` is never returned by any endpoint.

When an order includes `items`, each item has:

```json
{
  "id": 20,
  "order_id": 10,
  "product_id": 1,
  "name_en": "Silver Mist Pleated Abaya",
  "name_ar": "عباية الضباب الفضي المكسّرة",
  "price": 34000,
  "size": "M",
  "quantity": 2
}
```

Order statuses: `new`, `confirmed`, `shipped`, `delivered`, `cancelled`.

---

## Public endpoints

### Health

`GET /api/health`

Response:

```json
{ "ok": true, "service": "abaya-store" }
```

### Products

`GET /api/products`

Query parameters:

| Parameter | Default | Notes |
|---|---|---|
| `page` | `1` | Minimum `1` |
| `perPage` | `8` | Clamped to `1–48` |
| `sort` | `default` | `default`, `featured`, `latest`, `price-asc`, `price-desc`, `price`, `popularity`, `sale`, `newest`, `name` |
| `category` | unset | Exact category slug match |
| `featured` | unset | `1` or `true` |
| `latest` | unset | `1` or `true` |
| `q` | unset | Searches English/Arabic names and descriptions |
| `lang` | `en` | `ar` for Arabic; `X-Lang: ar` also works |

Unknown `sort` values fall back to `default`.

Response:

```json
{
  "products": [Product],
  "total": 8,
  "page": 1,
  "perPage": 8,
  "pages": 1,
  "sort": "default",
  "category": null,
  "q": "",
  "lang": "en"
}
```

`GET /api/products/:id`

- Returns one product plus related products.
- Related products come from the same category, ordered by `sold DESC`, up to 4. If fewer than 4 exist, the list is filled from other products ordered by `sold DESC`.
- Non-numeric, non-positive, or missing IDs return `404 { "error": "Product not found" }`.

Response:

```json
{
  "product": Product,
  "related": [Product, Product, Product, Product]
}
```

### Product comments

`GET /api/products/:id/comments`

Public. Query parameters: `page` (default `1`), `perPage` (default `5`, clamped to `1–20`). Deleted comments are never included. Missing/non-numeric product IDs return `404 { "error": "Product not found" }`.

Response:

```json
{
  "comments": [Comment],
  "total": 2,
  "page": 1,
  "perPage": 5,
  "pages": 1,
  "signedIn": true,
  "myComment": {
    "id": 4,
    "text": "Lovely fabric and fast delivery.",
    "createdAt": "2026-12-18 15:05:00",
    "updatedAt": null
  }
}
```

- Comments are newest first (`created_at DESC, id DESC`).
- `signedIn` is `true` when the request has a session.
- `myComment` is the signed-in author's active comment on this product, or `null`.

`POST /api/products/:id/comments`

Requires login (`401` signed out). Body:

```json
{ "text": "Lovely fabric and fast delivery." }
```

- `text` is trimmed and must be 2–1000 characters (`400` otherwise).
- Missing/non-numeric product: `404 { "error": "Product not found" }`.
- One active comment per customer per product: a duplicate returns `409` with `code: "COMMENT_EXISTS"`.
- A customer may post a new comment after deleting their own comment or after an admin removes it.
- Success (`201`): `{ "comment": Comment }`.

`PUT /api/comments/:id`

Requires login and ownership of the active comment.

- Body: `{ "text": "..." }` with the same validation as create.
- Missing/deleted/non-numeric comment: `404 { "error": "Comment not found" }`.
- Another customer's comment: `403 { "error": "You can only edit your own comment" }`.
- Updates `text`, sets `updatedAt`, and returns `{ "comment": Comment }`.

`DELETE /api/comments/:id`

Requires login and ownership of the active comment.

- Soft-deletes the comment (`deleted_at`, `deleted_by`) and resolves any open reports on it.
- Missing/deleted/non-numeric comment: `404`.
- Another customer's comment: `403`.
- Success (`200`): `{ "ok": true }`.

`POST /api/comments/:id/report`

Requires login (`401` signed out). Body:

```json
{ "reason": "spam", "details": "" }
```

- `reason` must be one of `spam`, `offensive`, `misleading`, `other` (`400` otherwise).
- `details` is trimmed, optional, max 300 characters. Required when `reason` is `"other"` (`400 { "error": "Please describe the issue" }`).
- Missing/deleted/non-numeric comment: `404`.
- Reporting your own comment: `400`.
- A customer can report a comment only once: duplicate returns `409` with `code: "ALREADY_REPORTED"`.
- Success (`201`): `{ "ok": true, "reported": true }`.

### Categories

`GET /api/categories`

Public read endpoint. Supports `?lang=ar` or `X-Lang: ar`. Returns all admin-managed categories ordered by `sort_order` ascending, then `id` ascending. The homepage renders only categories with `showOnHome: true` (in that same order); the catalogue page lists every category.

```json
{
  "categories": [
    {
      "id": 1,
      "slug": "embroidered",
      "category": "embroidered",
      "name": "Embroidered",
      "name_en": "Embroidered",
      "name_ar": "مطرّزة",
      "description": "Hand-stitched detail",
      "description_en": "Hand-stitched detail",
      "description_ar": "تفاصيل مطرّزة يدوياً",
      "image": "images/Category/category-1.jpeg",
      "showOnHome": true,
      "sortOrder": 1,
      "count": 4
    }
  ]
}
```

- `name` and `description` are localized according to `lang`; `name_en`, `name_ar`, `description_en`, and `description_ar` are always present.
- `category` is an alias of `slug` for clients that used the old `category` field.
- `showOnHome` controls homepage visibility; `sortOrder` controls display order.
- `count` is the number of products currently assigned to the category slug.
- A new database seeds `embroidered`, `classic`, and `belted` (shown on home) and `wrap` (hidden), with the default names, descriptions and category images. Existing databases are seeded once using a `categories_seeded` settings marker, so admin edits and deletions are not overwritten on restart.
- Changing display fields never changes `slug`. Product creation/updates validate `category` against existing category slugs.

### Public settings

`GET /api/settings`

```json
{
  "whatsapp_number": "967700000000",
  "whatsapp_placeholder": true,
  "contact_email": "admin@abayastore.local",
  "shop_name": "Abaya Store",
  "currency": "YER"
}
```

`whatsapp_placeholder` is `true` while the configured number is the default placeholder `967700000000`. `contact_email` is editable in **Admin → Settings** and used by the contact page email link.

### Homepage offer

`GET /api/offer`

- Supports `?lang=ar` or `X-Lang: ar`.
- If the offer is disabled, returns `{ "enabled": false, "offer": null }`.
- If enabled, returns localized fields:

```json
{
  "enabled": true,
  "offer": {
    "image": "images/exclusive2.png",
    "link": "/product-details.html?id=1",
    "kicker": "Limited edition",
    "title": "Goldina Hairpin",
    "description": "A sculpted gold-tone hairpin...",
    "cta": "Discover",
    "alt": "Goldina Hairpin"
  }
}
```

`alt` falls back to the localized title when empty.

### Cart

All cart endpoints work for guests and signed-in customers. Responses use the Cart shape above.

#### `GET /api/cart`

Returns the current cart.

#### `GET /api/cart/count`

```json
{ "count": 2 }
```

#### `POST /api/cart`

Body:

```json
{
  "productId": 1,
  "size": "M",
  "quantity": 1
}
```

- `size` defaults to `M`; must be one of the fixed sizes.
- `quantity` must be an integer from `1` to `99` (if omitted/invalid, rejected).
- Missing product: `404 { "error": "Product not found" }`.
- Out of stock: `400 { "error": "Out of stock" }`.
- If the same product and size already exists, quantities are added and capped at available stock.
- Returns the updated Cart (`200`).

#### `PATCH /api/cart/items/:id`

Body:

```json
{ "quantity": 2 }
```

- `quantity` must be an integer from `0` to `99`.
- `0` removes the line.
- Other values are capped at current stock.
- Invalid/missing line ID returns `404 { "error": "Item not found" }`.
- Returns the updated Cart.

#### `DELETE /api/cart/items/:id`

Removes one line owned by the current guest/user and returns the updated Cart. Missing or foreign line returns `404 { "error": "Item not found" }`.

#### `DELETE /api/cart`

Clears the current cart and returns the empty Cart.

### Authentication

`POST /api/auth/register`

Body:

```json
{
  "name": "Customer Name",
  "email": "customer@example.com",
  "phone": "770123456",
  "password": "secret123"
}
```

Validation:

- `name`: trimmed, minimum 2 characters, max 100.
- `email`: trimmed/lowercased, valid email format, max 254.
- `password`: minimum 6 characters, max 200.
- `phone`: optional, trimmed, max 30.
- Existing email returns `409 { "error": "An account with this email already exists" }`.

Success (`200`):

```json
{ "user": User, "cart": Cart }
```

A session cookie is set and any guest cart is merged into the user cart.

`POST /api/auth/login`

Body:

```json
{ "email": "customer@example.com", "password": "secret123" }
```

Success (`200`): `{ "user": User, "cart": Cart }`. Sets session cookie and merges guest cart.

Invalid credentials: `401 { "error": "Invalid email or password" }`.

`POST /api/auth/logout`

Deletes the current session if present, clears `as_session`, and returns:

```json
{ "ok": true }
```

`GET /api/auth/me`

Returns the signed-in user or `null`:

```json
{ "user": User }
```

`GET /api/auth/providers`

```json
{ "google": false, "apple": false }
```

Booleans reflect whether each provider has complete server configuration.

#### Auth rate limiting

`POST /api/auth/register` and `POST /api/auth/login` share an in-memory limiter keyed by IP and path:

- Limit: 10 attempts per 15-minute window.
- Exceeded response: `429 { "error": "Too many attempts. Please try again later." }`
- Includes `Retry-After` in seconds.
- The limiter is single-process and resets when the server restarts.

#### OAuth sign-in

`GET /api/auth/oauth/:provider/start?next=/relative/path`

- `provider` is `google` or `apple`.
- If the provider is not configured or unknown, redirects `302` to `/account.html?oauth_error=unavailable` (with `next` when safe).
- `next` must be a same-origin relative path; external URLs are ignored.
- Sets an `as_oauth_tx` cookie containing signed/encoded transaction data (provider, state, nonce, PKCE verifier for Google, timestamp, next) for 10 minutes.
- Redirects to Google or Apple authorization endpoint.
- Google: PKCE `S256`, scope `openid email profile`.
- Apple: `response_mode=form_post`, scope `name email`.

`GET /api/auth/oauth/:provider/callback` (Google)

`POST /api/auth/oauth/:provider/callback` (Apple form post)

Callback validates the transaction cookie, provider, state, and 10-minute expiry, exchanges the code for provider profile, links/creates the user by verified email, starts a session, merges the guest cart, and redirects `302` to:

- `next` when provided and safe, otherwise `/account.html`.
- `/account.html?oauth_error=<code>&next=<next>` on failure.

OAuth error codes: `unavailable`, `cancelled`, `state`, `failed`.

### Favorites

Favorites require a signed-in customer.

`GET /api/favorites/count`

Public; returns `{ "count": 0 }` for guests, otherwise the customer count:

```json
{ "count": 3 }
```

`GET /api/favorites`

Supports `?lang=ar` / `X-Lang: ar`.

```json
{
  "items": [Product],
  "count": 3
}
```

`PUT /api/favorites/:productId`

Idempotently favorites a product.

```json
{ "favorited": true, "count": 3 }
```

Missing/non-numeric/nonexistent product returns `404 { "error": "Product not found" }`.

`DELETE /api/favorites/:productId`

Idempotently removes a favorite.

```json
{ "favorited": false, "count": 2 }
```

Missing/non-numeric/nonexistent product returns `404 { "error": "Product not found" }`.

### Orders

#### `POST /api/orders`

Creates an order for the current guest or signed-in customer. Uses the current cart; the client does not send prices or totals.

Body:

```json
{
  "name": "Customer Name",
  "phone": "770123456",
  "governorate": "Aden",
  "city": "Crater",
  "address": "Street 1, Building 2",
  "notes": "",
  "locale": "en"
}
```

Validation:

- `name`: trimmed, min 2, max 100.
- `phone`: spaces and hyphens removed before validation; must match `^\+?\d{9,15}$`. Original trimmed value is stored.
- `governorate`: must exactly match one of:
  - `Sana'a City`, `Sana'a`, `Aden`, `Taiz`, `Hodeidah`, `Ibb`, `Dhamar`, `Hadhramaut`, `Shabwah`, `Mahra`, `Socotra`, `Lahij`, `Abyan`, `Dhale`, `Bayda`, `Hajjah`, `Amran`, `Sa'dah`, `Marib`, `Al Jawf`, `Raymah`, `Other`
- `city`: optional, max 100.
- `address`: trimmed, min 5, max 500.
- `notes`: optional, max 1000.
- `locale`: `"ar"` or anything else as `"en"`; controls stored locale and order validation message language.
- Cart must be non-empty and every line must have enough stock.

Behavior:

- Recalculates subtotal from current database prices.
- In one transaction: inserts the order and item snapshots, decrements product `stock`, increments `sold`, and clears the cart.
- Generates a 64-character hex `whatsappToken`, stores only its SHA-256 hash, and returns the raw token once.
- Builds the WhatsApp handoff message **always in Arabic**, regardless of storefront language. It includes the order number, customer name, phone, Arabic governorate label, optional city/notes, Arabic product names with fallback to English, quantities, `ر.ي.` totals, delivery fee note, and cash-on-delivery note.

Success (`201`):

```json
{
  "order": {
    "id": 10,
    "user_id": null,
    "customer_name": "Customer Name",
    "phone": "770123456",
    "governorate": "Aden",
    "city": "Crater",
    "address": "Street 1, Building 2",
    "notes": "",
    "subtotal": 68000,
    "status": "new",
    "locale": "en",
    "created_at": "2026-12-18 15:00:00",
    "whatsapp_sent_at": null,
    "items": [OrderItem]
  },
  "whatsappUrl": "https://wa.me/967700000000?text=...",
  "whatsappNumber": "967700000000",
  "whatsappToken": "64-character-hex-string"
}
```

Common errors:

- Invalid fields/cart/stock: `400 { "error": "..." }` (localized for `locale: "ar"`).
- `order_token_hash` is never included in any response.

#### `GET /api/orders/mine`

Requires login. Returns the signed-in customer's orders newest first, each with `items`:

```json
{ "orders": [OrderWithItems] }
```

Does not expose `order_token_hash`.

#### `POST /api/orders/:id/whatsapp-sent`

Marks the customer's WhatsApp message as sent.

Body:

```json
{ "token": "raw-whatsappToken-from-order-creation" }
```

- Missing/empty token: `400 { "error": "Order token is required" }`
- Invalid/non-numeric/missing order: `404 { "error": "Order not found" }`
- Wrong token: `403 { "error": "Invalid order token" }`
- Uses constant-time comparison against the stored SHA-256 hash.
- Idempotent: if `whatsapp_sent_at` is already set, it is preserved.
- Does not change order status.
- This is the only customer-authorized way to satisfy the admin WhatsApp confirmation gate.

Success (`200`):

```json
{ "ok": true, "whatsapp_sent_at": "2026-12-18 15:05:00" }
```

---

## Admin endpoints

All routes below require an admin session (`401` if signed out, `403` if non-admin).

### Image upload

`POST /api/admin/upload`

- `multipart/form-data` with one or more file fields named `image` (up to 8 files per request).
- Max file size: `5 MB` per file.
- Allowed MIME types: `image/jpeg`, `image/png`, `image/gif`, `image/webp`.
- Server also verifies magic bytes match the MIME type for every file before saving any.
- Errors return `400 { "error": "..." }`.

Success (`200`):

```json
{
  "image": "images/uploads/1730000000000-abc123def456.png",
  "images": [
    "images/uploads/1730000000000-abc123def456.png",
    "images/uploads/1730000000000-def789abc012.png"
  ]
}
```

`image` equals `images[0]` and is kept for single-file clients; upload multiple photos by appending repeated `image` fields to the same request.

### Categories

Admin category CRUD. List responses accept `?lang=ar` / `X-Lang: ar` for the localized `name` and `description`.

#### `GET /api/admin/categories`

Returns `{ "categories": [Category] }` using the same ordered, localized shape as `GET /api/categories`, including `count`.

#### `POST /api/admin/categories`

Body fields (snake_case):

```json
{
  "name_en": "Evening Wear",
  "name_ar": "فساتين السهرة",
  "description_en": "Special evening pieces",
  "description_ar": "قطع مميزة للمساء",
  "image": "images/Category/category-1.jpeg",
  "sort_order": 5,
  "show_on_home": true
}
```

Validation:

- `name_en`, `name_ar`: trimmed, 2–120 characters required.
- `description_en`, `description_ar`: optional, trimmed, max 2000 characters.
- `image`: required; must be `images/...` path (no `..`) or an `http(s)://` URL (same rule as products). Upload category images with `POST /api/admin/upload`.
- `sort_order`: integer `>= 0`; omitted/empty defaults to `0`.
- `show_on_home`: truthy (`true`, `1`, `"1"`, `"true"`, `"on"`) shows on the homepage; anything else hides it.
- `slug` is ignored if supplied. It is generated from `name_en` (lowercase ASCII letters/digits and hyphens, up to 60 characters, falling back to `category`) and made unique with `-2`, `-3`, ... suffixes when needed. Slugs are immutable after creation so product links never change.

Success (`201`): `{ "category": Category }` (English display fields; `count` is `0`).

#### `PUT /api/admin/categories/:id`

- Accepts the same fields as create. Omitted fields are retained from the existing row; `slug` is never changed even if supplied in the body.
- Returns `404 { "error": "Category not found" }` for invalid/non-numeric/missing IDs.
- Validation failure returns `400 { "error": "..." }`.
- Success (`200`): `{ "category": Category }`.

#### `DELETE /api/admin/categories/:id`

- Returns `404 { "error": "Category not found" }` when missing/non-numeric.
- If any product still uses this category slug, returns `409 { "error": "...", "code": "CATEGORY_IN_USE" }` and deletes nothing. Reassign or delete those products first.
- Success (`200`): `{ "ok": true }`.

### Products

#### `POST /api/admin/products`

Body fields (snake_case):

```json
{
  "name_en": "English name",
  "name_ar": "الاسم بالعربية",
  "description_en": "English description",
  "description_ar": "الوصف بالعربية",
  "price": 34000,
  "compare_at": 38000,
  "category": "classic",
  "image": "images/Products/prod1.jpg",
  "images": ["images/Products/prod1.jpg", "images/Products/prod2.jpg"],
  "stock": 10,
  "featured": true,
  "latest": false
}
```

Validation:

- `name_en`, `name_ar`: trimmed, 2–120 characters required.
- `price`: positive integer.
- `compare_at`: optional positive integer or `null`/empty.
- `stock`: integer `>= 0`.
- `category`: must be a slug that exists in the `categories` table (seeded slugs on a fresh database: `classic`, `embroidered`, `belted`, `wrap`; additional slugs are created through admin category CRUD). Invalid/unknown categories fail with `400`.
- `image`: required; must be `images/...` path (no `..`) or an `http(s)://` URL. Becomes the cover photo.
- `images`: optional ordered array of 1–8 image paths/URLs using the same rule as `image`. When provided it is authoritative and `image` is set to its first entry. If omitted, `image` is used as the full gallery on create, and as the new cover on update while keeping any additional existing photos.
- Descriptions max 2000 characters.
- `featured`/`latest` are stored as `1`/`0` from truthy/falsy input.

Success (`201`): `{ "product": Product }` (product fields returned in English).

#### `PUT /api/admin/products/:id`

- Accepts the same fields as create. Omitted fields are retained from the existing row.
- Returns `404 { "error": "Product not found" }` for invalid/non-numeric/missing IDs.
- Validation failure returns `400 { "error": "..." }`.
- Success (`200`): `{ "product": Product }`.

#### `DELETE /api/admin/products/:id`

- Deletes the product.
- Returns `404` when missing/non-numeric.
- Success (`200`): `{ "ok": true }`.
- Deleting a product removes favorites and cart lines referencing it via foreign keys. Existing order item snapshots are preserved; their `product_id` may point to a product that no longer exists, and later stock changes ignore missing products.

### Comments

#### `GET /api/admin/comments`

Query parameters:

| Parameter | Default | Notes |
|---|---|---|
| `filter` | `all` | `all`, `reported` (active comments with open reports), or `removed` (soft-deleted comments). Unknown values fall back to `all`. |
| `page` | `1` | Minimum `1` |
| `perPage` | `20` | Clamped to `1–50` |
| `lang` | `en` | `ar` localizes `productName` (also accepts `X-Lang: ar`) |

Response:

```json
{
  "comments": [
    {
      "id": 4,
      "productId": 1,
      "productName": "Silver Mist Pleated Abaya",
      "productNameEn": "Silver Mist Pleated Abaya",
      "productNameAr": "عباية الضباب الفضي المكسّرة",
      "userName": "Sara A.",
      "userEmail": "sara@example.com",
      "text": "Great quality abaya, highly recommend.",
      "createdAt": "2026-12-18 15:05:00",
      "updatedAt": null,
      "deletedAt": null,
      "deletedByName": null,
      "reportCount": 1,
      "reports": [
        {
          "id": 1,
          "reporterName": "Noor M.",
          "reporterEmail": "noor@example.com",
          "reason": "spam",
          "details": "",
          "status": "open",
          "createdAt": "2026-12-18 15:06:00",
          "resolvedAt": null
        }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "perPage": 20,
  "pages": 1,
  "filter": "reported",
  "counts": { "all": 2, "reported": 1, "removed": 0 }
}
```

- `counts.all` includes active and removed comments; `counts.reported` counts active comments with open reports; `counts.removed` counts soft-deleted comments.
- Comments are newest first. `reports` includes both open and resolved reports (newest first), with reporter name/email, reason key, submitted details, status (`open`/`resolved`), and timestamps.
- `reportCount` is the number of open reports on the comment.
- `userName`/`userEmail` identify the comment author for moderation.

#### `DELETE /api/admin/comments/:id`

- Soft-deletes the comment (records `deleted_at` and the admin as `deleted_by`; repeated calls keep the original deletion metadata) and resolves all open reports on it.
- Missing/non-numeric comment: `404 { "error": "Comment not found" }`.
- Success (`200`): `{ "ok": true }`.
- Removed comments are hidden from public `/api/products/:id/comments` responses and cannot be edited, deleted, or reported by customers.

#### `POST /api/admin/comments/:id/dismiss-reports`

Marks all open reports on the comment as `resolved` without removing the comment.

- Missing/non-numeric comment: `404 { "error": "Comment not found" }`.
- Success (`200`): `{ "ok": true, "dismissed": <number of resolved reports> }`. Calling it again with no open reports returns `dismissed: 0`.

### Orders

#### `GET /api/admin/orders`

Optional query: `?status=new|confirmed|shipped|delivered|cancelled`. Invalid status values are ignored (returns all orders).

Response:

```json
{ "orders": [OrderWithItems] }
```

Orders are newest first and include `items`. `order_token_hash` is never returned.

#### `PATCH /api/admin/orders/:id`

Body:

```json
{ "status": "confirmed" }
```

Allowed statuses: `new`, `confirmed`, `shipped`, `delivered`, `cancelled`.

Validation and errors:

- Invalid status: `400 { "error": "Invalid status" }`
- Missing/non-numeric/unknown order: `404 { "error": "Order not found" }`
- WhatsApp gate: changing to `confirmed`, `shipped`, or `delivered` while `whatsapp_sent_at` is null returns `409`:

```json
{
  "error": "WhatsApp message has not been marked as sent yet",
  "code": "WHATSAPP_NOT_SENT"
}
```

- `new` and `cancelled` are allowed without a sent timestamp.

Stock transitions:

- `non-cancelled → cancelled`: restores item quantities to stock and decreases `sold` (never below 0).
- `cancelled → non-cancelled`: checks stock for all product-linked items; if insufficient, returns `409 { "error": "Not enough stock to reopen this order for: ..." }`; otherwise deducts stock and increases `sold`.
- Other transitions, including same-status updates, do not change stock.

Success (`200`): `{ "order": Order }` (without `items`).

#### `POST /api/admin/orders/:id/whatsapp-sent`

Admin recovery action. Sets `whatsapp_sent_at` if it is null, is idempotent, and does not change order status.

- Missing/invalid/unknown order: `404 { "error": "Order not found" }`
- Success (`200`): `{ "order": Order }` (without `items`, no hash).

### Settings

#### `GET /api/admin/settings`

```json
{
  "whatsapp_number": "967771234567",
  "contact_email": "owner@example.com",
  "shop_name": "Abaya Store"
}
```

#### `PUT /api/admin/settings`

Body may include any combination of fields:

```json
{
  "whatsapp_number": "967771234567",
  "contact_email": "owner@example.com",
  "shop_name": "Abaya Store"
}
```

- `whatsapp_number`: non-digits stripped; when non-empty must be 9–15 digits. Empty/omitted leaves the current value unchanged.
- `contact_email`: trimmed valid email address, max 254 characters. Invalid values return `400 { "error": "Please enter a valid contact email" }`. Omitted leaves the current value unchanged.
- `shop_name`: trimmed, max 80 characters; cannot be empty when supplied.

Validation for all supplied fields happens before any setting is written, so a rejected request does not partially update other settings.

Success (`200`): updated `{ "whatsapp_number", "contact_email", "shop_name" }`.

### Homepage offer

#### `GET /api/admin/offer`

Returns the full stored offer in snake_case:

```json
{
  "offer": {
    "enabled": true,
    "image": "images/exclusive2.png",
    "link": "/product-details.html?id=1",
    "kicker_en": "Limited edition",
    "kicker_ar": "إصدار محدود",
    "title_en": "Goldina Hairpin",
    "title_ar": "دبوس الشعر غولدينا",
    "desc_en": "A sculpted gold-tone hairpin...",
    "desc_ar": "دبوس شعر ذهبي منحوت...",
    "cta_en": "Discover",
    "cta_ar": "اكتشفي",
    "alt_en": "Goldina Hairpin",
    "alt_ar": "دبوس الشعر غولدينا"
  }
}
```

#### `PUT /api/admin/offer`

- Accepts the same fields; omitted fields are retained from the current offer, and the merged result is validated.
- Required: `image`, `link`, `title_en`, `title_ar`, `cta_en`, `cta_ar`.
- `image`: must be an `images/...` path (no `..`) or an `http(s)://` URL.
- `link`: non-empty, no whitespace/control characters/backslashes. Relative links stay on the same origin; absolute links must be `http:` or `https:`. A relative `/product-details.html?id=...` link must point to an existing product.
- `enabled`: accepts `true`, `1`, `"1"`, `"true"`, or `"on"` as true; anything else as false.
- Optional text limits: kicker 120, title 120, description 1200, CTA 80, alt 240.
- Success (`200`): `{ "offer": <full stored offer> }`.

---

## Backend rewrite compatibility checklist

If the backend is rebuilt, preserving these details avoids breaking the current frontend:

1. **Cookie names and behavior:** keep `as_guest` and `as_session`, `HttpOnly`, `SameSite=Lax`, 30-day lifetime, and session token hashing. Preserve guest cart merging on login/register.
2. **JSON field casing:** public/admin product payloads use camelCase (`compareAt`, `lineTotal`, `whatsapp_sent_at` is snake_case); request bodies for products/settings/offer use snake_case.
3. **Localization:** continue returning both language variants plus localized `name`/`description`, and support `?lang=ar` and `X-Lang: ar`.
4. **Order security:** never return `order_token_hash`; return raw `whatsappToken` only once at order creation; keep constant-time token verification and idempotent WhatsApp marking.
5. **WhatsApp gate:** enforce `whatsapp_sent_at` for `confirmed`, `shipped`, `delivered`; allow `new` and `cancelled`; return `409` with `code: "WHATSAPP_NOT_SENT"`.
6. **Stock rules:** reserve on order creation, restore on cancellation, re-deduct only when reopening a cancelled order, and reject reopening with insufficient stock (`409`).
7. **WhatsApp output:** generate the handoff message in Arabic regardless of customer language; include Arabic governorate labels and `ر.ي.` currency.
8. **Uploads:** enforce the `image` field name, 5 MB limit, MIME allowlist, and magic-byte verification.
9. **Auth limiter:** keep a per-IP/path limit on register/login and `Retry-After` on `429`.
10. **Error shape:** return `{ "error": "..." }` and retain stable `code` values such as `WHATSAPP_NOT_SENT`, `COMMENT_EXISTS`, and `ALREADY_REPORTED`.
11. **Static path safety:** only serve `css/`, `js/`, and `images/`; never expose `data/`, `server.js`, or database files.
12. **Comments and reports:** enforce sign-in for commenting/reporting, one active comment per customer per product (soft delete frees the slot), owner-only edit/delete, masked public author names, dynamic verified-purchase/size badges from non-cancelled orders, one report per customer per comment, hard admin removal resolving open reports, and report dismissal that preserves report history. Comment payloads must never include star ratings.
13. **Categories:** preserve the `categories` table and `categories_seeded` marker, generated immutable slugs, ordered localized category responses with `showOnHome` and `count`, and the `409 { "code": "CATEGORY_IN_USE" }` guard when deleting a category with products.
