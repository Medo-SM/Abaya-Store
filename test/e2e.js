// End-to-end smoke test: boots the server on a fresh temp database and
// exercises the full shop flow (catalogue -> auth -> cart -> COD order -> admin).
// Run with: npm test
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const OAUTH_PORT = 3200;
const OAUTH_BASE = `http://127.0.0.1:${OAUTH_PORT}`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abaya-test-'));
const dbPath = path.join(tmpDir, 'test.db');
const uploadDir = path.join(tmpDir, 'uploads');

let passed = 0;
function check(name, cond, extra) {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ' — ' + extra : ''}`);
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

class Jar {
  constructor(base = BASE) { this.base = base; this.map = new Map(); }
  async fetch(urlPath, opts = {}) {
    const isForm = typeof FormData !== 'undefined' && opts.formData instanceof FormData;
    const headers = {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(opts.headers || {}),
    };
    if (this.map.size) headers.cookie = [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(this.base + urlPath, {
      method: opts.method || 'GET',
      headers,
      body: isForm ? opts.formData : (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
      redirect: opts.redirect || 'follow',
    });
    (res.headers.getSetCookie ? res.headers.getSetCookie() : []).forEach((c) => {
      const pair = c.split(';')[0];
      const i = pair.indexOf('=');
      if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data, headers: res.headers };
  }
}

async function waitForServer(child, base = BASE) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${base}/api/health`);
      if (r.ok) return;
    } catch (e) { /* not up yet */ }
    if (child.exitCode !== null) throw new Error('server exited early with code ' + child.exitCode);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not start in time');
}

// 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);

async function testI18n() {
  // Static symmetry check: every key in English exists in Arabic and vice versa.
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'i18n.js'), 'utf8');
  const sandbox = {
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {
      addEventListener: () => {},
      querySelectorAll: () => [],
      querySelector: () => null,
      documentElement: {},
    },
  };
  vm.runInNewContext(code, sandbox);
  const dict = sandbox.window.I18N.dict;
  const en = Object.keys(dict.en).sort();
  const ar = Object.keys(dict.ar).sort();
  check('i18n dictionaries have identical key sets', JSON.stringify(en) === JSON.stringify(ar),
    `en=${en.length} ar=${ar.length}`);
  check('i18n values are non-empty in both languages',
    en.every((k) => dict.en[k] && dict.ar[k]));

  // Every key referenced statically in the HTML and JS must exist.
  const files = [
    'index.html', 'product.html', 'product-details.html', 'cart.html', 'checkout.html',
    'account.html', 'confirmation.html', 'about.html', 'contact.html', 'admin.html', 'favorites.html',
  ];
  const referenced = new Set();
  for (const f of files) {
    const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    for (const m of s.matchAll(/data-i18n(?:-html|-ph|-alt|-title|-aria)?="([a-z0-9_]+)"/g)) {
      referenced.add(m[1]);
    }
  }
  for (const f of fs.readdirSync(path.join(__dirname, '..', 'js'))) {
    if (!f.endsWith('.js') || f === 'i18n.js') continue;
    const s = fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8');
    for (const m of s.matchAll(/I18N\.t\('([a-z0-9_]+)'/g)) referenced.add(m[1]);
  }
  // Keys ending in "_" are prefixes for dynamic lookups (cat_, status_, title_).
  const missing = [...referenced].filter((k) => !k.endsWith('_') && !dict.en[k]);
  check('all statically referenced i18n keys exist', missing.length === 0, missing.join(', '));
}

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DB_PATH: dbPath, UPLOAD_DIR: uploadDir, TRUST_PROXY: '1', PORT: String(PORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'testadmin123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let oauthChild = null;
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  try {
    await waitForServer(child);
    const guest = new Jar();
    const user = new Jar();
    const admin = new Jar();

    // --- static frontend invariants ---
    await testI18n();

    // --- catalogue ---
    let r = await guest.fetch('/api/products?perPage=48');
    check('catalogue has 8 products', r.data.total === 8, JSON.stringify(r.data.total));
    check('product API omits legacy rating fields', !('rating' in r.data.products[0]) && !('reviews' in r.data.products[0]), JSON.stringify(r.data.products[0]));
    check('guest product response is not favorited', r.data.products[0].favorite === false);
    r = await guest.fetch('/api/products?sort=rating&perPage=1');
    check('removed rating sort falls back to default', r.data.sort === 'default' && r.data.products[0].id === 1, JSON.stringify(r.data.sort));
    r = await guest.fetch('/api/products?featured=1&perPage=48');
    check('4 featured products', r.data.total === 4);
    r = await guest.fetch('/api/products?latest=1&perPage=48');
    check('4 latest products', r.data.total === 4);
    r = await guest.fetch('/api/products?sort=price-asc&perPage=1');
    check('price-asc starts at 25,000 YER', r.data.products[0].price === 25000);
    r = await guest.fetch('/api/products?sort=price-desc&perPage=1');
    check('price-desc starts at 38,000 YER', r.data.products[0].price === 38000);
    r = await guest.fetch('/api/products?category=classic&perPage=48');
    check('classic category has 2 products', r.data.total === 2, JSON.stringify(r.data.total));
    r = await guest.fetch('/api/products?perPage=3&page=2');
    check('pagination page 2 returns 3 products', r.data.products.length === 3 && r.data.page === 2 && r.data.pages === 3);
    r = await guest.fetch('/api/products?q=Silver&perPage=48');
    check('search finds Silver Mist abaya', r.data.total === 1 && r.data.products[0].id === 1);
    r = await guest.fetch('/api/products?q=zzz-no-match&perPage=48');
    check('unmatched search returns 0 products', r.data.total === 0);
    r = await guest.fetch('/api/products?lang=ar&perPage=1');
    check('arabic product name returned', /[\u0600-\u06FF]/.test(r.data.products[0].name), r.data.products[0].name);
    r = await guest.fetch('/api/products/999');
    check('missing product is 404', r.status === 404);
    r = await guest.fetch('/api/products/abc');
    check('non-numeric product id is 404', r.status === 404, `got ${r.status}`);
    r = await guest.fetch('/api/categories');
    check('categories endpoint returns 4 categories', r.data.categories.length === 4, JSON.stringify(r.data.categories));
    check('seeded categories keep homepage visibility, order, images and counts',
      r.data.categories.map((c) => c.slug).join(',') === 'embroidered,classic,belted,wrap' &&
      r.data.categories.map((c) => c.showOnHome).join(',') === 'true,true,true,false' &&
      r.data.categories.map((c) => c.sortOrder).join(',') === '1,2,3,4' &&
      r.data.categories.map((c) => c.count).join(',') === '4,2,1,1' &&
      r.data.categories.every((c) => c.name && c.name_en && c.name_ar && c.description && c.image && c.category === c.slug),
      JSON.stringify(r.data.categories));
    r = await guest.fetch('/api/categories?lang=ar');
    check('public categories localize names and descriptions for Arabic',
      r.data.categories.length === 4 && /[\u0600-\u06FF]/.test(r.data.categories[0].name) &&
      /[\u0600-\u06FF]/.test(r.data.categories[0].description) &&
      r.data.categories[0].name !== r.data.categories[0].name_en, JSON.stringify(r.data.categories[0]));
    r = await guest.fetch('/api/products/1?lang=en');
    check('product responses include localized category display name',
      r.data.product.category === 'embroidered' && r.data.product.categoryName === 'Embroidered',
      JSON.stringify(r.data.product));
    r = await guest.fetch('/api/products/1?lang=ar');
    check('product category display name localizes in Arabic',
      r.data.product.category === 'embroidered' && /[\u0600-\u06FF]/.test(r.data.product.categoryName) &&
      r.data.product.categoryName === 'مطرّزة', JSON.stringify(r.data.product));
    const home = await (await fetch(BASE + '/')).text();
    check('home page renders product containers', home.includes('featured-products') && home.includes('latest-products'));
    const pagePaths = ['/', '/product.html', '/about.html', '/contact.html', '/account.html', '/cart.html', '/checkout.html', '/admin.html', '/product-details.html', '/confirmation.html', '/favorites.html'];
    for (const page of pagePaths.slice(1)) {
      const res = await fetch(BASE + page);
      check(`page ${page} serves 200`, res.status === 200);
    }
    // Static HTML accessibility/CSP invariants across every page
    const pagesHtml = {};
    for (const page of pagePaths) {
      pagesHtml[page] = page === '/' ? home : await (await fetch(BASE + page)).text();
    }
    const allHtml = Object.values(pagesHtml);
    check('no inline event handlers remain in HTML', allHtml.every((h) => !/\son[a-z]+\s*=/i.test(h)));
    check('every image has an alt attribute', allHtml.every((h) => (h.match(/<img\b[^>]*>/gi) || []).every((tag) => /\salt\s*=/.test(tag))));
    check('every page has a skip link and main landmark', allHtml.every((h) => h.includes('class="skip-link"') && h.includes('<main id="main-content">')));
    check('no page loads the same script twice', allHtml.every((h) => {
      const srcs = (h.match(/<script\b[^>]*\bsrc="([^"]+)"/gi) || []).map((s) => s.match(/src="([^"]+)"/)[1]);
      return new Set(srcs).size === srcs.length;
    }));
    check('menu button is wired with ARIA controls, not inline JS', allHtml.every((h) => /class="menu-icon menu-btn"[^>]*aria-controls="MenuItems"/.test(h)));
    check('every page has a favorites link with count badge', allHtml.every((h) => h.includes('class="favorites-wrap"') && h.includes('id="favorites-count"')));
    check('product page has no rating sort option', !(await (await fetch(BASE + '/product.html')).text()).includes('sort_rating'));
    const cssText = await (await fetch(BASE + '/css/style.css')).text();
    check('stylesheet supports mobile menu open state', cssText.includes('nav ul.open'));
    check('stylesheet styles pagination buttons and skip link', cssText.includes('.page-btn button') && cssText.includes('.skip-link'));
    const accountHtml = pagesHtml['/account.html'];
    check('account page includes hidden social sign-in controls',
      accountHtml.includes('id="social-auth"') && accountHtml.includes('id="social-google"') && accountHtml.includes('id="social-apple"'));
    check('stylesheet includes social buttons and mobile favorite bottom sheet',
      cssText.includes('.btn-social') && cssText.includes('favorite-dialog-sheet-in') && cssText.includes('inset: auto 0 0 0'));
    check('home page offer section is managed by the API rather than data-i18n',
      home.includes('id="home-offer"') && home.includes('id="offer-image"') && !/data-i18n(?:-[a-z]+)?="offer_/.test(home));
    check('stylesheet includes admin offer editor and preview styles',
      cssText.includes('.admin-offer-layout') && cssText.includes('.offer-preview-card'));
    const confirmationHtml = pagesHtml['/confirmation.html'];
    const confirmationJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'confirmation.js'), 'utf8');
    const adminJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'admin.js'), 'utf8');
    check('confirmation page uses order-received wording and confirms WhatsApp through a token',
      confirmationHtml.includes('Order Received') && confirmationJs.includes('confirmation-wa-confirm') &&
      confirmationJs.includes('whatsappToken') && confirmationJs.includes('/whatsapp-sent'));
    check('admin order UI includes WhatsApp sent lock and recovery action',
      adminJs.includes('admin-order-wa') && adminJs.includes('admin-wa-mark') &&
      adminJs.includes('WA_LOCKED') && adminJs.includes('/whatsapp-sent'));
    check('stylesheet styles WhatsApp confirmation and admin lock states',
      cssText.includes('.confirmation-wa-status') && cssText.includes('.admin-order-wa') &&
      cssText.includes('.admin-wa-hint'));
    const contactHtml = pagesHtml['/contact.html'];
    const contactJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'contact.js'), 'utf8');
    check('contact page email link is populated from settings',
      contactHtml.includes('id="contact-email-link"') && contactJs.includes('contact_email') &&
      contactJs.includes('mailto:'));
    check('admin settings form includes a contact email field',
      adminJs.includes('name="contact_email"') && adminJs.includes('contact_email_label'));
    const productDetailsHtml = pagesHtml['/product-details.html'];
    check('product detail page includes the comments region',
      productDetailsHtml.includes('id="product-comments"') && productDetailsHtml.includes('class="product-comments"'));
    check('admin UI registers the comments moderation tab and panel',
      adminJs.includes("'comments'") && adminJs.includes('id="tab-comments"') && adminJs.includes('loadComments'));
    check('stylesheet includes comment and moderation styles',
      cssText.includes('.product-comments') && cssText.includes('.comment-card') && cssText.includes('.admin-comment-list'));
    const mainJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'main.js'), 'utf8');
    const productsJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'products.js'), 'utf8');
    const productJs = fs.readFileSync(path.join(__dirname, '..', 'js', 'product.js'), 'utf8');
    check('homepage category grid is API-driven and escapes admin content',
      home.includes('id="home-category-grid"') && !/data-i18n="cat_/.test(home) &&
      mainJs.includes('/api/categories') && mainJs.includes('showOnHome') &&
      mainJs.includes('Store.esc(c.name)') && mainJs.includes('Store.esc(c.description)'));
    check('storefront filters and breadcrumbs use admin-managed category names',
      productsJs.includes('Store.esc(c.name)') && !productsJs.includes("I18N.t('cat_") &&
      productJs.includes('p.categoryName') && !productJs.includes("I18N.t('cat_"));
    check('admin UI registers the categories tab and category CRUD',
      adminJs.includes("'categories'") && adminJs.includes('id="tab-categories"') &&
      adminJs.includes('loadCategories') && adminJs.includes('/api/admin/categories') &&
      adminJs.includes('show_on_home') && adminJs.includes('CATEGORY_IN_USE'));
    check('stylesheet includes admin category management styles',
      cssText.includes('.admin-category-thumb') && cssText.includes('.admin-category-preview') &&
      cssText.includes('.admin-category-note'));

    // --- security & hardening ---
    const homeRes = await fetch(BASE + '/');
    check('security header nosniff present', homeRes.headers.get('x-content-type-options') === 'nosniff');
    const csp = homeRes.headers.get('content-security-policy') || '';
    check('security header CSP present', csp.includes("default-src 'self'"));
    check('CSP blocks inline scripts and allows CDN fonts', csp.includes("script-src 'self'") && !csp.includes("script-src 'self' 'unsafe-inline'") && csp.includes('font-src') && csp.includes('https://cdn.jsdelivr.net'));
    check('security header frame options present', homeRes.headers.get('x-frame-options') === 'SAMEORIGIN');
    check('security header referrer policy present', homeRes.headers.get('referrer-policy') === 'strict-origin-when-cross-origin');
    check('x-powered-by header hidden', homeRes.headers.get('x-powered-by') === null);
    for (const blocked of ['/server.js', '/db.js', '/package.json', '/data/products.json', '/data/shop.db', '/test/e2e.js']) {
      const res = await fetch(BASE + blocked);
      check(`private file ${blocked} is not served`, res.status === 404, `got ${res.status}`);
    }

    // --- guest cart + auth validation ---
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 1, size: 'M', quantity: 2 } });
    check('guest adds to cart (subtotal 68,000)', r.data.subtotal === 68000, JSON.stringify(r.data.subtotal));
    const cartItemId = r.data.items[0].cartId;
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 1, size: 'M', quantity: 0 } });
    check('quantity 0 rejected', r.status === 400);
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 1, size: 'XXL', quantity: 1 } });
    check('invalid size rejected', r.status === 400);
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 999, size: 'M', quantity: 1 } });
    check('adding missing product rejected', r.status === 404);
    r = await guest.fetch('/api/cart/count');
    check('cart count persisted for guest', r.data.count === 2);
    r = await guest.fetch(`/api/cart/items/${cartItemId}`, { method: 'PATCH', body: { quantity: 3 } });
    check('cart quantity can be updated (subtotal 102,000)', r.data.subtotal === 102000, JSON.stringify(r.data));
    r = await guest.fetch(`/api/cart/items/${cartItemId}`, { method: 'PATCH', body: { quantity: 2 } });
    check('cart quantity restored (subtotal 68,000)', r.data.subtotal === 68000);
    r = await guest.fetch('/api/cart/items/abc', { method: 'PATCH', body: { quantity: 1 } });
    check('non-numeric cart item id rejected with 404', r.status === 404, `got ${r.status}`);
    r = await guest.fetch('/api/cart/items/9999', { method: 'DELETE' });
    check('deleting missing cart item is 404', r.status === 404);
    r = await guest.fetch('/api/auth/me');
    check('anonymous /api/auth/me returns no user', r.data.user === null);
    r = await user.fetch('/api/auth/register', { method: 'POST', body: { name: 'E2E User', email: 'e2e@example.com', password: 'secret123' } });
    check('register succeeds', r.status === 200 && r.data.user && r.data.user.role === 'customer', JSON.stringify(r.data));
    // register with the *guest* jar to prove merge: use guest jar for login instead
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Second User', email: 'merge@example.com', password: 'secret123' } });
    check('register succeeds (guest merge user)', r.status === 200 && r.data.user && r.data.user.role === 'customer', JSON.stringify(r.data));
    check('guest cart merged on register', r.data.cart && r.data.cart.count === 2, JSON.stringify(r.data.cart));
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Dup', email: 'merge@example.com', password: 'secret123' } });
    check('duplicate email rejected with 409', r.status === 409);
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Weak', email: 'weak@example.com', password: '123' } });
    check('short password rejected with 400', r.status === 400);
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Bad Email', email: 'not-an-email', password: 'secret123' } });
    check('invalid email rejected with 400', r.status === 400);
    r = await guest.fetch('/api/auth/login', { method: 'POST', body: { email: 'merge@example.com', password: 'wrong-password' } });
    check('wrong password rejected with 401', r.status === 401);

    // --- account session lifecycle (separate user jar) ---
    r = await user.fetch('/api/orders/mine');
    check('logged-in user has no orders yet', r.status === 200 && r.data.orders.length === 0);
    r = await user.fetch('/api/auth/logout', { method: 'POST', body: {} });
    check('logout succeeds', r.status === 200 && r.data.ok === true);
    r = await user.fetch('/api/auth/me');
    check('logged-out session is invalid', r.data.user === null, JSON.stringify(r.data));
    r = await user.fetch('/api/auth/login', { method: 'POST', body: { email: 'e2e@example.com', password: 'secret123' } });
    check('login with existing account succeeds', r.status === 200 && r.data.user.email === 'e2e@example.com');

    // --- favorites (signed-in only) ---
    const guestFav = new Jar();
    r = await guestFav.fetch('/api/favorites');
    check('guest favorites list rejected (401)', r.status === 401);
    r = await guestFav.fetch('/api/favorites/1', { method: 'PUT', body: {} });
    check('guest add favorite rejected (401)', r.status === 401);
    r = await guestFav.fetch('/api/favorites/1', { method: 'DELETE' });
    check('guest remove favorite rejected (401)', r.status === 401);
    r = await guestFav.fetch('/api/favorites/count');
    check('guest favorite count is zero', r.status === 200 && r.data.count === 0);
    r = await user.fetch('/api/favorites?lang=en');
    check('new user has no favorites yet', r.status === 200 && r.data.items.length === 0 && r.data.count === 0);
    r = await user.fetch('/api/favorites/1', { method: 'PUT', body: {} });
    check('signed-in user adds favorite', r.status === 200 && r.data.favorited === true && r.data.count === 1);
    r = await user.fetch('/api/favorites/1', { method: 'PUT', body: {} });
    check('adding same favorite is idempotent', r.data.favorited === true && r.data.count === 1);
    r = await user.fetch('/api/products/1?lang=en');
    check('product detail marks favorite for its owner', r.data.product.favorite === true);
    r = await guestFav.fetch('/api/products/1?lang=en');
    check('product detail stays unfavorited for guests', r.data.product.favorite === false);
    r = await user.fetch('/api/favorites?lang=ar');
    check('favorites list localizes Arabic names and marks favorite', r.data.items.length === 1 && /[\u0600-\u06FF]/.test(r.data.items[0].name) && r.data.items[0].favorite === true);
    r = await user.fetch('/api/favorites/count');
    check('favorite count reflects saved item', r.data.count === 1);
    r = await user.fetch('/api/favorites/999', { method: 'PUT', body: {} });
    check('favoriting missing product is 404', r.status === 404);
    r = await user.fetch('/api/favorites/abc', { method: 'PUT', body: {} });
    check('favoriting invalid product id is 404', r.status === 404);
    r = await user.fetch('/api/auth/logout', { method: 'POST', body: {} });
    r = await user.fetch('/api/auth/login', { method: 'POST', body: { email: 'e2e@example.com', password: 'secret123' } });
    r = await user.fetch('/api/favorites/count');
    check('favorites persist across logout and login', r.status === 200 && r.data.count === 1);
    r = await user.fetch('/api/favorites/1', { method: 'DELETE' });
    check('signed-in user removes favorite', r.status === 200 && r.data.favorited === false && r.data.count === 0);
    r = await user.fetch('/api/favorites/1', { method: 'DELETE' });
    check('removing a missing favorite is idempotent', r.status === 200 && r.data.count === 0);

    // --- social sign-in configuration ---
    r = await guest.fetch('/api/auth/providers');
    check('social providers are disabled without config',
      r.status === 200 && r.data.google === false && r.data.apple === false, JSON.stringify(r.data));
    r = await guest.fetch('/api/auth/oauth/google/start?next=%2Findex.html', { redirect: 'manual' });
    check('unconfigured social start returns to account with a clear error',
      r.status === 302 && (r.headers.get('location') || '').includes('/account.html?oauth_error=unavailable'), r.headers.get('location'));
    r = await guest.fetch('/api/auth/oauth/apple/callback', { redirect: 'manual' });
    check('unconfigured social callback returns to account with a clear error',
      r.status === 302 && (r.headers.get('location') || '').includes('/account.html?oauth_error=unavailable'), r.headers.get('location'));

    // --- COD order ---
    const before = (await guest.fetch('/api/products/1')).data.product.stock;
    const beforeSold = (await guest.fetch('/api/products/1')).data.product.sold;
    r = await user.fetch('/api/orders', {
      method: 'POST',
      body: { name: 'E2E User', phone: '770123456', governorate: 'Aden', city: 'Crater', address: 'Street 1, Building 2', locale: 'en' },
    });
    check('order with empty cart rejected', r.status === 400, JSON.stringify(r.data));
    r = await guest.fetch('/api/orders', {
      method: 'POST',
      body: { name: 'E2E User', phone: '770123456', governorate: 'Nowhere', city: 'Crater', address: 'Street 1, Building 2', locale: 'en' },
    });
    check('unknown governorate rejected', r.status === 400, JSON.stringify(r.data));
    r = await guest.fetch('/api/orders', {
      method: 'POST',
      body: { name: 'E2E User', phone: '770123456', governorate: 'Aden', city: 'Crater', address: 'Street 1, Building 2', locale: 'en', subtotal: 1 },
    });
    check('order placed with server-side subtotal 68,000', r.status === 201 && r.data.order.subtotal === 68000, JSON.stringify(r.data));
    const firstOrderId = r.data.order.id;
    const guestOrderToken = r.data.whatsappToken;
    check('WhatsApp URL contains order', r.data.whatsappUrl && r.data.whatsappUrl.includes('wa.me/') && decodeURIComponent(r.data.whatsappUrl).includes(`#${firstOrderId}`));
    check('order response includes a private WhatsApp token but never its hash',
      typeof guestOrderToken === 'string' && /^[0-9a-f]{64}$/.test(guestOrderToken) &&
      !('order_token_hash' in r.data.order) && r.data.order.whatsapp_sent_at === null,
      JSON.stringify(r.data.order));
    const englishWaDecoded = decodeURIComponent(r.data.whatsappUrl);
    check('English order WhatsApp message is sent in Arabic with Arabic labels',
      englishWaDecoded.includes(`طلب جديد #${firstOrderId}`) &&
      englishWaDecoded.includes('المحافظة: عدن') &&
      englishWaDecoded.includes('ر.ي.') &&
      englishWaDecoded.includes('الدفع: عند الاستلام') &&
      !englishWaDecoded.includes('New Order'), englishWaDecoded);
    const after = (await guest.fetch('/api/products/1')).data.product.stock;
    check('stock decremented by order', after === before - 2, `${before} -> ${after}`);
    const afterSold = (await guest.fetch('/api/products/1')).data.product.sold;
    check('sold count incremented by order', afterSold === beforeSold + 2, `${beforeSold} -> ${afterSold}`);
    r = await guest.fetch('/api/cart/count');
    check('cart cleared after order', r.data.count === 0);
    r = await guest.fetch('/api/orders', { method: 'POST', body: { name: 'X Y', phone: '12', governorate: 'Aden', address: 'Some street address' } });
    check('invalid phone rejected', r.status === 400);

    // --- admin ---
    r = await admin.fetch('/api/admin/orders');
    check('anonymous admin API rejected (401)', r.status === 401);
    r = await user.fetch('/api/admin/orders');
    check('non-admin admin API rejected (403)', r.status === 403);
    r = await user.fetch('/api/admin/products', { method: 'POST', body: { name_en: 'Nope', name_ar: 'لا' } });
    check('non-admin product create rejected (403)', r.status === 403);
    r = await admin.fetch('/api/auth/login', { method: 'POST', body: { email: 'admin@abayastore.local', password: 'testadmin123' } });
    check('admin login works', r.status === 200 && r.data.user.role === 'admin');
    r = await admin.fetch('/api/admin/orders');
    check('admin sees the order without the order token hash',
      r.data.orders && r.data.orders.length === 1 && r.data.orders[0].subtotal === 68000 &&
      !('order_token_hash' in r.data.orders[0]) && r.data.orders[0].whatsapp_sent_at === null,
      JSON.stringify(r.data.orders && r.data.orders[0]));
    const orderId = r.data.orders[0].id;
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'bogus' } });
    check('invalid order status rejected', r.status === 400);
    r = await admin.fetch('/api/admin/orders/9999', { method: 'PATCH', body: { status: 'confirmed' } });
    check('updating missing order is 404', r.status === 404);
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'confirmed' } });
    check('admin cannot confirm before WhatsApp message is marked sent',
      r.status === 409 && r.data.code === 'WHATSAPP_NOT_SENT', JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'shipped' } });
    check('admin cannot ship before WhatsApp message is marked sent', r.status === 409, JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'delivered' } });
    check('admin cannot deliver before WhatsApp message is marked sent', r.status === 409, JSON.stringify(r.data));

    // customer marks the WhatsApp message as sent with the order token
    r = await guest.fetch(`/api/orders/${orderId}/whatsapp-sent`, { method: 'POST', body: {} });
    check('WhatsApp confirmation requires an order token', r.status === 400, JSON.stringify(r.data));
    r = await guest.fetch(`/api/orders/${orderId}/whatsapp-sent`, { method: 'POST', body: { token: '0'.repeat(64) } });
    check('WhatsApp confirmation rejects a wrong order token', r.status === 403, JSON.stringify(r.data));
    r = await guest.fetch('/api/orders/abc/whatsapp-sent', { method: 'POST', body: { token: guestOrderToken } });
    check('non-numeric order id rejected on WhatsApp confirmation', r.status === 404, `got ${r.status}`);
    r = await guest.fetch('/api/orders/9999/whatsapp-sent', { method: 'POST', body: { token: guestOrderToken } });
    check('unknown order rejected on WhatsApp confirmation', r.status === 404, `got ${r.status}`);
    r = await guest.fetch(`/api/orders/${orderId}/whatsapp-sent`, { method: 'POST', body: { token: guestOrderToken } });
    const waSentAt = r.data.whatsapp_sent_at;
    check('customer marks WhatsApp message as sent', r.status === 200 && r.data.ok === true &&
      typeof waSentAt === 'string' && waSentAt.length > 0, JSON.stringify(r.data));
    r = await guest.fetch(`/api/orders/${orderId}/whatsapp-sent`, { method: 'POST', body: { token: guestOrderToken } });
    check('marking WhatsApp message as sent is idempotent',
      r.status === 200 && r.data.whatsapp_sent_at === waSentAt, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/orders');
    check('admin sees WhatsApp sent timestamp and still no token hash',
      r.data.orders[0].whatsapp_sent_at === waSentAt && !('order_token_hash' in r.data.orders[0]),
      JSON.stringify(r.data.orders[0]));
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'confirmed' } });
    check('admin updates order status after WhatsApp message is marked sent',
      r.data.order && r.data.order.status === 'confirmed' && !('order_token_hash' in r.data.order), JSON.stringify(r.data));

    // cancellation restores stock/sold, un-cancelling deducts them again
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'cancelled' } });
    check('admin cancels order', r.data.order && r.data.order.status === 'cancelled');
    let prod1 = (await guest.fetch('/api/products/1')).data.product;
    check('cancelling restores stock', prod1.stock === before, `expected ${before}, got ${prod1.stock}`);
    check('cancelling restores sold count', prod1.sold === beforeSold, `expected ${beforeSold}, got ${prod1.sold}`);
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'confirmed' } });
    check('admin re-confirms cancelled order', r.data.order && r.data.order.status === 'confirmed');
    prod1 = (await guest.fetch('/api/products/1')).data.product;
    check('un-cancelling deducts stock again', prod1.stock === before - 2 && prod1.sold === beforeSold + 2,
      `stock=${prod1.stock} sold=${prod1.sold}`);

    // Arabic order + admin status filter
    r = await user.fetch('/api/cart', { method: 'POST', body: { productId: 7, size: 'L', quantity: 1 } });
    check('user adds product 7', r.status === 200 && r.data.count === 1);
    r = await user.fetch('/api/orders', {
      method: 'POST',
      body: { name: 'مستخدم تجريبي', phone: '771234567', governorate: "Sana'a City", city: 'صنعاء', address: 'شارع الزبيري، مبنى 5', locale: 'ar' },
    });
    check('Arabic order placed', r.status === 201 && r.data.order.locale === 'ar' && r.data.order.subtotal === 25000, JSON.stringify(r.data));
    const arabicOrderId = r.data.order.id;
    check('Arabic order also returns a WhatsApp token without its hash',
      typeof r.data.whatsappToken === 'string' && /^[0-9a-f]{64}$/.test(r.data.whatsappToken) &&
      !('order_token_hash' in r.data.order), JSON.stringify(r.data.order));
    const waDecoded = decodeURIComponent(r.data.whatsappUrl);
    check('Arabic WhatsApp message uses Arabic governorate and currency',
      waDecoded.includes('مدينة صنعاء') && waDecoded.includes('ر.ي.') && waDecoded.includes('طلب جديد'), waDecoded);
    r = await admin.fetch('/api/admin/orders?status=new');
    check('admin can filter orders by status', r.data.orders.length === 1 && r.data.orders[0].id === arabicOrderId, JSON.stringify(r.data.orders.map((o) => o.id)));
    r = await admin.fetch('/api/admin/orders?status=delivered');
    check('filtering by a status with no orders returns empty', r.data.orders.length === 0);
    r = await user.fetch('/api/orders/mine');
    check('user order history returns the Arabic order without token hash',
      r.data.orders.length === 1 && r.data.orders[0].id === arabicOrderId &&
      !('order_token_hash' in r.data.orders[0]) && r.data.orders[0].whatsapp_sent_at === null,
      JSON.stringify(r.data.orders[0]));

    // admin recovery: mark the WhatsApp message as sent manually
    const anonMark = new Jar();
    r = await anonMark.fetch(`/api/admin/orders/${arabicOrderId}/whatsapp-sent`, { method: 'POST', body: {} });
    check('anonymous admin WhatsApp mark rejected (401)', r.status === 401, `got ${r.status}`);
    r = await user.fetch(`/api/admin/orders/${arabicOrderId}/whatsapp-sent`, { method: 'POST', body: {} });
    check('non-admin admin WhatsApp mark rejected (403)', r.status === 403);
    r = await admin.fetch('/api/admin/orders/9999/whatsapp-sent', { method: 'POST', body: {} });
    check('marking WhatsApp sent for missing order is 404', r.status === 404);
    r = await admin.fetch(`/api/admin/orders/${arabicOrderId}/whatsapp-sent`, { method: 'POST', body: {} });
    const adminWaSentAt = r.data.order && r.data.order.whatsapp_sent_at;
    check('admin marks WhatsApp message as sent without changing status',
      r.status === 200 && typeof adminWaSentAt === 'string' && adminWaSentAt.length > 0 &&
      r.data.order.status === 'new' && !('order_token_hash' in r.data.order), JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/orders/${arabicOrderId}/whatsapp-sent`, { method: 'POST', body: {} });
    check('admin WhatsApp mark is idempotent',
      r.status === 200 && r.data.order && r.data.order.whatsapp_sent_at === adminWaSentAt, JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/orders/${arabicOrderId}`, { method: 'PATCH', body: { status: 'confirmed' } });
    check('admin confirms an order after marking WhatsApp sent',
      r.status === 200 && r.data.order && r.data.order.status === 'confirmed' &&
      !('order_token_hash' in r.data.order), JSON.stringify(r.data));

    // admin product CRUD
    const newProduct = {
      name_en: 'Test Product <script>alert(1)</script>', name_ar: 'منتج اختبار',
      description_en: 'A test abaya', description_ar: 'عباية تجريبية',
      price: 12345, compare_at: 15000,
      category: 'classic', image: 'images/Products/prod1.jpg', stock: 5,
      featured: true, latest: false,
    };
    r = await admin.fetch('/api/admin/products', { method: 'POST', body: { ...newProduct, name_ar: '' } });
    check('product create validates required fields', r.status === 400);
    r = await admin.fetch('/api/admin/products', { method: 'POST', body: { ...newProduct, image: '../server.js' } });
    check('product create rejects path traversal image', r.status === 400);
    r = await admin.fetch('/api/admin/products', { method: 'POST', body: { ...newProduct, images: ['images/Products/prod1.jpg', '../server.js'] } });
    check('product create rejects path traversal in images', r.status === 400);
    const tooManyImages = Array.from({ length: 9 }, (_, i) => `images/Products/prod${(i % 8) + 1}.jpg`);
    r = await admin.fetch('/api/admin/products', { method: 'POST', body: { ...newProduct, images: tooManyImages } });
    check('product create rejects more than 8 images', r.status === 400);
    r = await admin.fetch('/api/admin/products', {
      method: 'POST',
      body: { ...newProduct, images: ['images/Products/prod1.jpg', 'images/Products/prod2.jpg'] },
    });
    check('product create stores multiple images',
      r.status === 201 && Array.isArray(r.data.product.images) && r.data.product.images.length === 2 &&
      r.data.product.image === 'images/Products/prod1.jpg', JSON.stringify(r.data));
    const multiImageProductId = r.data.product.id;
    r = await guest.fetch(`/api/products/${multiImageProductId}`);
    check('public product returns the full image gallery',
      r.status === 200 && Array.isArray(r.data.product.images) && r.data.product.images.length === 2);
    r = await admin.fetch(`/api/admin/products/${multiImageProductId}`, { method: 'DELETE' });
    check('admin deletes multi-image product', r.status === 200 && r.data.ok === true);
    r = await admin.fetch('/api/admin/products', { method: 'POST', body: newProduct });
    check('admin creates product', r.status === 201 && r.data.product && r.data.product.id > 8, JSON.stringify(r.data));
    const createdProductId = r.data.product.id;
    r = await guest.fetch(`/api/products/${createdProductId}`);
    check('created product is readable publicly', r.status === 200 && r.data.product.price === 12345 && r.data.product.onSale === true);
    check('created product response omits rating fields', !('rating' in r.data.product) && !('reviews' in r.data.product));
    r = await user.fetch(`/api/favorites/${createdProductId}`, { method: 'PUT', body: {} });
    check('user favorites the new product', r.status === 200 && r.data.count === 1);
    r = await admin.fetch(`/api/admin/products/${createdProductId}`, {
      method: 'PUT',
      body: { ...newProduct, price: 13000, stock: 0 },
    });
    check('admin updates product', r.status === 200 && r.data.product.price === 13000 && r.data.product.stock === 0);
    r = await guest.fetch(`/api/products/${createdProductId}`);
    check('product update reflected publicly', r.data.product.price === 13000 && r.data.product.stock === 0);
    r = await admin.fetch(`/api/admin/products/${createdProductId}`, {
      method: 'PUT',
      body: { ...newProduct, price: 13000, stock: 0, images: ['images/Products/prod2.jpg', 'images/Products/prod3.jpg'] },
    });
    check('admin updates product photo gallery',
      r.status === 200 && Array.isArray(r.data.product.images) && r.data.product.images.length === 2 &&
      r.data.product.image === 'images/Products/prod2.jpg', JSON.stringify(r.data));
    r = await guest.fetch(`/api/products/${createdProductId}`);
    check('updated photo gallery is returned publicly',
      Array.isArray(r.data.product.images) && r.data.product.images.length === 2 &&
      r.data.product.image === 'images/Products/prod2.jpg');
    r = await admin.fetch(`/api/admin/products/${createdProductId}`, { method: 'DELETE' });
    check('admin deletes product', r.status === 200 && r.data.ok === true);
    r = await guest.fetch(`/api/products/${createdProductId}`);
    check('deleted product is 404', r.status === 404);
    r = await user.fetch('/api/favorites');
    check('deleting a product removes it from favorites', r.status === 200 && r.data.items.length === 0 && r.data.count === 0);
    r = await admin.fetch('/api/admin/products/abc', { method: 'DELETE' });
    check('non-numeric admin product id is 404', r.status === 404, `got ${r.status}`);

    // --- admin categories ---
    const catAnon = new Jar();
    r = await catAnon.fetch('/api/admin/categories');
    check('anonymous admin categories rejected (401)', r.status === 401, `got ${r.status}`);
    r = await user.fetch('/api/admin/categories');
    check('non-admin admin categories rejected (403)', r.status === 403, `got ${r.status}`);
    r = await admin.fetch('/api/admin/categories');
    check('admin lists categories with visibility and product counts',
      r.status === 200 && r.data.categories.length === 4 &&
      r.data.categories[0].slug === 'embroidered' && r.data.categories[0].count === 4 &&
      r.data.categories[0].showOnHome === true && r.data.categories[3].slug === 'wrap' &&
      r.data.categories[3].showOnHome === false, JSON.stringify(r.data.categories));
    const categoryBase = {
      name_en: 'Evening Wear', name_ar: 'فساتين السهرة',
      description_en: 'Special evening pieces', description_ar: 'قطع مميزة للمساء',
      image: 'images/Category/category-1.jpeg', sort_order: 0, show_on_home: true,
    };
    r = await admin.fetch('/api/admin/categories', { method: 'POST', body: { ...categoryBase, name_ar: '' } });
    check('category create requires both names', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/categories', { method: 'POST', body: { ...categoryBase, image: '../server.js' } });
    check('category create rejects path traversal image', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/categories', { method: 'POST', body: { ...categoryBase, sort_order: -1 } });
    check('category create rejects negative sort order', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/categories', { method: 'POST', body: { ...categoryBase, slug: 'manual-slug' } });
    check('category create auto-generates an immutable slug',
      r.status === 201 && r.data.category && r.data.category.id > 0 &&
      r.data.category.slug === 'evening-wear' && r.data.category.category === 'evening-wear' &&
      r.data.category.name_en === 'Evening Wear' && r.data.category.name_ar === 'فساتين السهرة' &&
      r.data.category.description_en === 'Special evening pieces' &&
      r.data.category.description_ar === 'قطع مميزة للمساء' &&
      r.data.category.showOnHome === true && r.data.category.sortOrder === 0 &&
      r.data.category.count === 0, JSON.stringify(r.data));
    const categoryId = r.data.category.id;
    r = await guest.fetch('/api/categories?lang=ar');
    check('new category appears first on the public localized list',
      r.data.categories[0].slug === 'evening-wear' && r.data.categories[0].name === 'فساتين السهرة' &&
      r.data.categories[0].showOnHome === true && r.data.categories[0].sortOrder === 0,
      JSON.stringify(r.data.categories[0]));
    r = await admin.fetch('/api/admin/categories', { method: 'POST', body: { ...categoryBase, name_ar: 'سهرة ثانية' } });
    check('duplicate English names get a unique slug suffix',
      r.status === 201 && r.data.category.slug === 'evening-wear-2', JSON.stringify(r.data.category));
    const duplicateCategoryId = r.data.category.id;
    r = await admin.fetch(`/api/admin/categories/${duplicateCategoryId}`, { method: 'DELETE' });
    check('unused duplicate category can be deleted', r.status === 200 && r.data.ok === true);
    r = await admin.fetch(`/api/admin/categories/${categoryId}`, {
      method: 'PUT',
      body: {
        name_en: 'Night Elegance', name_ar: 'أناقة الليل',
        description_en: 'Updated evening pieces', description_ar: 'قطع مسائية محدثة',
        image: 'images/Category/category-2.jpeg', sort_order: 9, show_on_home: false,
        slug: 'tampered-slug',
      },
    });
    check('category update keeps slug immutable and edits display fields',
      r.status === 200 && r.data.category.slug === 'evening-wear' &&
      r.data.category.name_en === 'Night Elegance' && r.data.category.name_ar === 'أناقة الليل' &&
      r.data.category.description_en === 'Updated evening pieces' &&
      r.data.category.description_ar === 'قطع مسائية محدثة' &&
      r.data.category.image === 'images/Category/category-2.jpeg' &&
      r.data.category.sortOrder === 9 && r.data.category.showOnHome === false,
      JSON.stringify(r.data.category));
    r = await admin.fetch('/api/admin/categories/9999', { method: 'PUT', body: { name_en: 'Missing' } });
    check('updating a missing category is 404', r.status === 404);
    r = await admin.fetch('/api/admin/categories/9999', { method: 'DELETE' });
    check('deleting a missing category is 404', r.status === 404);
    r = await admin.fetch('/api/admin/categories/abc', { method: 'PUT', body: { name_en: 'Missing' } });
    check('non-numeric category id is 404', r.status === 404);
    r = await admin.fetch('/api/admin/products', {
      method: 'POST',
      body: { name_en: 'Orphan Abaya', name_ar: 'عباية', description_en: '', description_ar: '',
        price: 1000, category: 'does-not-exist', image: 'images/Products/prod1.jpg', stock: 1 },
    });
    check('product create rejects an unknown category', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/products', {
      method: 'POST',
      body: { name_en: 'Evening Abaya', name_ar: 'عباية المساء', description_en: '', description_ar: '',
        price: 20000, category: 'evening-wear', image: 'images/Products/prod1.jpg', stock: 2 },
    });
    check('product create accepts an admin-created category',
      r.status === 201 && r.data.product.category === 'evening-wear' &&
      r.data.product.categoryName === 'Night Elegance', JSON.stringify(r.data));
    const categoryProductId = r.data.product.id;
    r = await guest.fetch(`/api/products/${categoryProductId}?lang=ar`);
    check('product in new category returns localized category name',
      r.status === 200 && r.data.product.category === 'evening-wear' && r.data.product.categoryName === 'أناقة الليل',
      JSON.stringify(r.data.product));
    r = await admin.fetch(`/api/admin/categories/${categoryId}`, { method: 'DELETE' });
    check('deleting a category in use is blocked with CATEGORY_IN_USE',
      r.status === 409 && r.data.code === 'CATEGORY_IN_USE', JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/products/${categoryProductId}`, { method: 'DELETE' });
    check('category test product deleted', r.status === 200 && r.data.ok === true);
    r = await admin.fetch(`/api/admin/categories/${categoryId}`, { method: 'DELETE' });
    check('category can be deleted after its products are gone', r.status === 200 && r.data.ok === true);
    r = await guest.fetch('/api/categories');
    check('deleted category is removed from the public list',
      r.status === 200 && r.data.categories.length === 4 &&
      !r.data.categories.some((c) => c.slug.indexOf('evening-wear') === 0), JSON.stringify(r.data.categories));

    // --- product comments & reports ---
    const cAnon = new Jar();
    r = await cAnon.fetch('/api/products/1/comments');
    check('public comments start empty',
      r.status === 200 && r.data.comments.length === 0 && r.data.total === 0 &&
      r.data.signedIn === false && r.data.myComment === null, JSON.stringify(r.data));
    r = await cAnon.fetch('/api/products/999/comments');
    check('comments for a missing product are 404', r.status === 404);
    r = await cAnon.fetch('/api/products/abc/comments');
    check('comments for a non-numeric product id are 404', r.status === 404);
    r = await cAnon.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'Nice abaya' } });
    check('guests must sign in to comment (401)', r.status === 401);
    r = await cAnon.fetch('/api/comments/1/report', { method: 'POST', body: { reason: 'spam' } });
    check('guests must sign in to report (401)', r.status === 401);
    r = await user.fetch('/api/products/1/comments', { method: 'POST', body: { text: ' ' } });
    check('too-short comment rejected', r.status === 400, JSON.stringify(r.data));
    r = await user.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'x'.repeat(1001) } });
    check('overlong comment rejected', r.status === 400, JSON.stringify(r.data));
    r = await user.fetch('/api/products/999/comments', { method: 'POST', body: { text: 'Valid comment' } });
    check('posting a comment on a missing product is 404', r.status === 404);
    r = await user.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'Lovely fabric and fast delivery.' } });
    check('signed-in customer posts a comment',
      r.status === 201 && r.data.comment && r.data.comment.id > 0 &&
      r.data.comment.text === 'Lovely fabric and fast delivery.' &&
      r.data.comment.userName === 'E2E U.' && r.data.comment.verifiedPurchase === false &&
      r.data.comment.size === null && r.data.comment.mine === true &&
      r.data.comment.reportedByMe === false, JSON.stringify(r.data));
    const userCommentId = r.data.comment.id;
    r = await user.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'Second active comment' } });
    check('one active comment per customer per product (409)',
      r.status === 409 && r.data.code === 'COMMENT_EXISTS', JSON.stringify(r.data));
    r = await guest.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'Great quality abaya, highly recommend.' } });
    check('verified buyer comment includes purchase size badge',
      r.status === 201 && r.data.comment.userName === 'Second U.' &&
      r.data.comment.verifiedPurchase === true && r.data.comment.size === 'M' &&
      r.data.comment.mine === true, JSON.stringify(r.data));
    const guestCommentId = r.data.comment.id;
    r = await user.fetch('/api/products/1/comments');
    check('public comment list masks names and marks ownership',
      r.status === 200 && r.data.total === 2 && r.data.comments.length === 2 &&
      r.data.comments[0].id === guestCommentId && r.data.comments[0].userName === 'Second U.' &&
      r.data.comments[0].verifiedPurchase === true && r.data.comments[0].size === 'M' &&
      r.data.comments[0].mine === false &&
      r.data.comments[1].id === userCommentId && r.data.comments[1].userName === 'E2E U.' &&
      r.data.comments[1].mine === true && r.data.signedIn === true &&
      r.data.myComment && r.data.myComment.id === userCommentId, JSON.stringify(r.data));
    check('comment payloads omit star-rating fields',
      r.data.comments.every((c) => !('rating' in c) && !('stars' in c)) && !('rating' in r.data));
    r = await cAnon.fetch('/api/products/1/comments');
    check('anonymous comment list includes no personal state',
      r.status === 200 && r.data.signedIn === false && r.data.myComment === null &&
      r.data.comments.every((c) => c.mine === false && c.reportedByMe === false),
      JSON.stringify(r.data));
    r = await cAnon.fetch('/api/products/1/comments?perPage=1&page=1');
    check('comment list paginates',
      r.status === 200 && r.data.comments.length === 1 && r.data.total === 2 &&
      r.data.pages === 2 && r.data.page === 1 && r.data.perPage === 1, JSON.stringify(r.data));
    r = await cAnon.fetch('/api/products/1/comments?perPage=1&page=2');
    check('second comment page returns the older comment',
      r.status === 200 && r.data.comments.length === 1 && r.data.comments[0].id === userCommentId);

    r = await cAnon.fetch(`/api/comments/${userCommentId}`, { method: 'PUT', body: { text: 'Anonymous edit' } });
    check('guests cannot edit comments (401)', r.status === 401);
    r = await guest.fetch(`/api/comments/${userCommentId}`, { method: 'PUT', body: { text: 'Not my comment' } });
    check('customers cannot edit another customer comment (403)', r.status === 403);
    r = await user.fetch(`/api/comments/${userCommentId}`, { method: 'PUT', body: { text: 'a' } });
    check('comment edit validates length', r.status === 400);
    r = await user.fetch(`/api/comments/${userCommentId}`, { method: 'PUT', body: { text: 'Updated: lovely fabric.' } });
    check('author edits own comment and updatedAt is set',
      r.status === 200 && r.data.comment && r.data.comment.text === 'Updated: lovely fabric.' &&
      typeof r.data.comment.updatedAt === 'string' && r.data.comment.updatedAt.length > 0 &&
      r.data.comment.mine === true && r.data.comment.verifiedPurchase === false, JSON.stringify(r.data));
    r = await guest.fetch(`/api/comments/${userCommentId}`, { method: 'DELETE' });
    check('customers cannot delete another customer comment (403)', r.status === 403);

    r = await user.fetch(`/api/comments/${userCommentId}/report`, { method: 'POST', body: { reason: 'spam' } });
    check('customers cannot report their own comment', r.status === 400);
    r = await user.fetch(`/api/comments/${guestCommentId}/report`, { method: 'POST', body: { reason: 'bogus' } });
    check('invalid report reason rejected', r.status === 400);
    r = await user.fetch(`/api/comments/${guestCommentId}/report`, { method: 'POST', body: { reason: 'other' } });
    check('report with reason other requires details', r.status === 400);
    r = await user.fetch(`/api/comments/${guestCommentId}/report`, { method: 'POST', body: { reason: 'spam' } });
    check('signed-in customer reports a comment', r.status === 201 && r.data.ok === true && r.data.reported === true, JSON.stringify(r.data));
    r = await user.fetch(`/api/comments/${guestCommentId}/report`, { method: 'POST', body: { reason: 'spam' } });
    check('duplicate report by the same customer is 409',
      r.status === 409 && r.data.code === 'ALREADY_REPORTED', JSON.stringify(r.data));
    r = await user.fetch('/api/products/1/comments');
    check('reported comment is marked for its reporter',
      r.data.comments.find((c) => c.id === guestCommentId).reportedByMe === true &&
      r.data.comments.find((c) => c.id === userCommentId).reportedByMe === false, JSON.stringify(r.data.comments));
    r = await guest.fetch(`/api/comments/${userCommentId}/report`, { method: 'POST', body: { reason: 'other', details: 'Mentions another shop.' } });
    check('report with other reason and details succeeds', r.status === 201 && r.data.reported === true, JSON.stringify(r.data));
    r = await user.fetch('/api/comments/9999/report', { method: 'POST', body: { reason: 'spam' } });
    check('reporting a missing comment is 404', r.status === 404);
    r = await user.fetch('/api/comments/abc/report', { method: 'POST', body: { reason: 'spam' } });
    check('reporting a non-numeric comment id is 404', r.status === 404);

    r = await cAnon.fetch('/api/admin/comments');
    check('anonymous admin comments rejected (401)', r.status === 401);
    r = await user.fetch('/api/admin/comments');
    check('non-admin admin comments rejected (403)', r.status === 403);
    r = await user.fetch(`/api/admin/comments/${userCommentId}`, { method: 'DELETE' });
    check('non-admin comment removal rejected (403)', r.status === 403);
    r = await user.fetch(`/api/admin/comments/${userCommentId}/dismiss-reports`, { method: 'POST', body: {} });
    check('non-admin dismiss reports rejected (403)', r.status === 403);
    r = await admin.fetch('/api/admin/comments?filter=reported');
    check('admin reported filter lists reported comments and counts',
      r.status === 200 && r.data.filter === 'reported' && r.data.total === 2 &&
      r.data.comments.length === 2 && r.data.counts.all === 2 &&
      r.data.counts.reported === 2 && r.data.counts.removed === 0 &&
      r.data.comments.every((c) => c.reportCount === 1 && c.reports.length === 1 &&
        c.reports[0].status === 'open' && c.reports[0].resolvedAt === null),
      JSON.stringify(r.data));
    const guestAdminComment = r.data.comments.find((c) => c.id === guestCommentId);
    const userAdminComment = r.data.comments.find((c) => c.id === userCommentId);
    check('admin comment payload includes reporter, reason, details and product info',
      guestAdminComment && guestAdminComment.userName === 'Second User' &&
      guestAdminComment.userEmail === 'merge@example.com' &&
      guestAdminComment.productId === 1 && !!guestAdminComment.productName &&
      guestAdminComment.reports[0].reporterName === 'E2E User' &&
      guestAdminComment.reports[0].reporterEmail === 'e2e@example.com' &&
      guestAdminComment.reports[0].reason === 'spam' &&
      guestAdminComment.reports[0].details === '' &&
      userAdminComment && userAdminComment.reports[0].reason === 'other' &&
      userAdminComment.reports[0].details === 'Mentions another shop.',
      JSON.stringify(guestAdminComment));
    r = await admin.fetch('/api/admin/comments?filter=all&lang=ar');
    const arAdminComment = r.data.comments.find((c) => c.id === guestCommentId);
    check('admin comments localize the product name',
      r.status === 200 && arAdminComment &&
      arAdminComment.productName === arAdminComment.productNameAr &&
      /[\u0600-\u06FF]/.test(arAdminComment.productName), JSON.stringify(arAdminComment));
    r = await admin.fetch('/api/admin/comments?filter=removed');
    check('admin removed filter starts empty', r.status === 200 && r.data.total === 0 && r.data.comments.length === 0);
    r = await admin.fetch(`/api/admin/comments/${guestCommentId}/dismiss-reports`, { method: 'POST', body: {} });
    check('admin dismisses open reports', r.status === 200 && r.data.ok === true && r.data.dismissed === 1, JSON.stringify(r.data));
    r = await admin.fetch(`/api/admin/comments/${guestCommentId}/dismiss-reports`, { method: 'POST', body: {} });
    check('dismissing with no open reports is a no-op', r.status === 200 && r.data.dismissed === 0, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/comments?filter=reported');
    check('dismissed comment leaves the reported filter',
      r.data.total === 1 && r.data.comments.length === 1 && r.data.comments[0].id === userCommentId &&
      r.data.counts.reported === 1 && r.data.counts.all === 2, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/comments?filter=all');
    const guestAfterDismiss = r.data.comments.find((c) => c.id === guestCommentId);
    check('resolved report history remains visible to admins',
      guestAfterDismiss && guestAfterDismiss.reportCount === 0 &&
      guestAfterDismiss.reports.length === 1 && guestAfterDismiss.reports[0].status === 'resolved' &&
      typeof guestAfterDismiss.reports[0].resolvedAt === 'string', JSON.stringify(guestAfterDismiss));
    r = await admin.fetch('/api/admin/comments/9999/dismiss-reports', { method: 'POST', body: {} });
    check('dismissing reports for a missing comment is 404', r.status === 404);
    r = await admin.fetch(`/api/admin/comments/${userCommentId}`, { method: 'DELETE' });
    check('admin removes a reported comment', r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
    r = await cAnon.fetch('/api/products/1/comments');
    check('removed comment is hidden from the public list',
      r.data.total === 1 && r.data.comments.length === 1 && r.data.comments[0].id === guestCommentId, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/comments?filter=removed');
    check('removed filter shows the removed comment with its resolver and resolved reports',
      r.data.total === 1 && r.data.comments.length === 1 && r.data.comments[0].id === userCommentId &&
      typeof r.data.comments[0].deletedAt === 'string' &&
      !!r.data.comments[0].deletedByName &&
      r.data.comments[0].reports.length === 1 && r.data.comments[0].reports[0].status === 'resolved' &&
      r.data.counts.removed === 1 && r.data.counts.all === 2, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/comments/9999', { method: 'DELETE' });
    check('removing a missing admin comment is 404', r.status === 404);
    r = await user.fetch(`/api/comments/${userCommentId}`, { method: 'PUT', body: { text: 'Edit removed comment' } });
    check('removed comments cannot be edited', r.status === 404);
    r = await user.fetch(`/api/comments/${userCommentId}`, { method: 'DELETE' });
    check('removed comments cannot be deleted again', r.status === 404);
    r = await guest.fetch(`/api/comments/${userCommentId}/report`, { method: 'POST', body: { reason: 'spam' } });
    check('removed comments cannot be reported', r.status === 404);
    r = await user.fetch('/api/products/1/comments');
    check('author whose comment was removed loses myComment and may post again',
      r.data.signedIn === true && r.data.myComment === null, JSON.stringify(r.data));
    r = await user.fetch('/api/products/1/comments', { method: 'POST', body: { text: 'Replacement comment.' } });
    check('customer can post a new comment after moderation removal',
      r.status === 201 && r.data.comment && r.data.comment.text === 'Replacement comment.', JSON.stringify(r.data));
    const newUserCommentId = r.data.comment.id;
    r = await user.fetch(`/api/comments/${newUserCommentId}`, { method: 'DELETE' });
    check('author deletes own comment', r.status === 200 && r.data.ok === true, JSON.stringify(r.data));
    r = await cAnon.fetch('/api/products/1/comments');
    check('author-deleted comment is hidden publicly',
      r.data.total === 1 && r.data.comments.length === 1 && r.data.comments[0].id === guestCommentId, JSON.stringify(r.data));
    r = await user.fetch('/api/comments/9999', { method: 'DELETE' });
    check('deleting a missing own comment is 404', r.status === 404);
    r = await admin.fetch('/api/admin/comments?filter=bogus');
    check('unknown admin comment filter falls back to all',
      r.status === 200 && r.data.filter === 'all' && r.data.total === 3, JSON.stringify(r.data));

    // admin upload validation
    const fdGood = new FormData();
    fdGood.append('image', new Blob([TINY_PNG], { type: 'image/png' }), 'tiny.png');
    r = await admin.fetch('/api/admin/upload', { method: 'POST', formData: fdGood });
    check('admin uploads a valid PNG', r.status === 200 && /^images\/uploads\/.+\.png$/.test(r.data.image || ''), JSON.stringify(r.data));
    const uploadedImage = r.data.image;
    check('uploaded file is stored in the configured UPLOAD_DIR',
      !!uploadedImage && fs.existsSync(path.join(uploadDir, path.basename(uploadedImage))));
    const imgRes = await fetch(BASE + '/' + uploadedImage);
    check('uploaded image is served with image/png', imgRes.status === 200 && (imgRes.headers.get('content-type') || '').startsWith('image/png'));
    check('single upload response also returns an images array',
      Array.isArray(r.data.images) && r.data.images.length === 1 && r.data.images[0] === uploadedImage, JSON.stringify(r.data));

    const fdMulti = new FormData();
    fdMulti.append('image', new Blob([TINY_PNG], { type: 'image/png' }), 'one.png');
    fdMulti.append('image', new Blob([TINY_PNG], { type: 'image/png' }), 'two.png');
    r = await admin.fetch('/api/admin/upload', { method: 'POST', formData: fdMulti });
    check('admin uploads multiple images in one request',
      r.status === 200 && Array.isArray(r.data.images) && r.data.images.length === 2 &&
      r.data.images.every((p) => /^images\/uploads\/.+\.png$/.test(p)) &&
      r.data.images[0] === r.data.image && r.data.images[0] !== r.data.images[1], JSON.stringify(r.data));
    const uploadedImage2 = r.data.images[1];
    check('all uploaded images are stored in the configured UPLOAD_DIR',
      fs.existsSync(path.join(uploadDir, path.basename(uploadedImage2))));
    const fdTooMany = new FormData();
    for (let i = 0; i < 9; i++) {
      fdTooMany.append('image', new Blob([TINY_PNG], { type: 'image/png' }), `many${i}.png`);
    }
    r = await admin.fetch('/api/admin/upload', { method: 'POST', formData: fdTooMany });
    check('upload rejects more than 8 files', r.status === 400, JSON.stringify(r.data));
    const fdSvg = new FormData();
    fdSvg.append('image', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }), 'x.svg');
    r = await admin.fetch('/api/admin/upload', { method: 'POST', formData: fdSvg });
    check('SVG upload rejected', r.status === 400, JSON.stringify(r.data));
    const fdFake = new FormData();
    fdFake.append('image', new Blob(['not really a png'], { type: 'image/png' }), 'fake.png');
    r = await admin.fetch('/api/admin/upload', { method: 'POST', formData: fdFake });
    check('fake PNG (wrong magic bytes) rejected', r.status === 400, JSON.stringify(r.data));
    const fdNonAdmin = new FormData();
    fdNonAdmin.append('image', new Blob([TINY_PNG], { type: 'image/png' }), 'tiny.png');
    r = await guest.fetch('/api/admin/upload', { method: 'POST', formData: fdNonAdmin });
    check('non-admin upload rejected (403)', r.status === 403);
    const anon = new Jar();
    r = await anon.fetch('/api/admin/upload', { method: 'POST', formData: fdNonAdmin });
    check('anonymous upload rejected (401)', r.status === 401);

    // settings
    r = await admin.fetch('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '123' } });
    check('invalid WhatsApp number rejected', r.status === 400);
    r = await admin.fetch('/api/admin/settings', { method: 'PUT', body: { contact_email: 'not-an-email' } });
    check('invalid contact email rejected', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '123', contact_email: 'valid@example.com' } });
    check('invalid WhatsApp number does not partially update contact email', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '967770111222', contact_email: 'owner@example.com', shop_name: 'Abaya Store' } });
    check('admin sets WhatsApp number and contact email',
      r.status === 200 && r.data.whatsapp_number === '967770111222' && r.data.contact_email === 'owner@example.com', JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/settings');
    check('admin settings include contact email', r.status === 200 && r.data.contact_email === 'owner@example.com', JSON.stringify(r.data));
    r = await guest.fetch('/api/settings');
    check('public settings reflect new number, no longer placeholder', r.data.whatsapp_number === '967770111222' && r.data.whatsapp_placeholder === false, JSON.stringify(r.data));
    check('public settings expose the configured contact email', r.data.contact_email === 'owner@example.com', JSON.stringify(r.data));

    // homepage offer (admin-managed)
    r = await guest.fetch('/api/offer?lang=en');
    check('public offer returns seeded hairpin in English',
      r.status === 200 && r.data.enabled === true && r.data.offer &&
      r.data.offer.title === 'Goldenia Hairpin' &&
      r.data.offer.kicker === 'Exclusively on Abaya Store' &&
      r.data.offer.image === 'images/exclusive2.png' &&
      r.data.offer.link === 'product-details.html?id=8' &&
      r.data.offer.cta === 'View the hairpin' &&
      r.data.offer.alt.includes('hairpin'), JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=ar');
    check('public offer returns seeded Arabic hairpin content',
      r.status === 200 && r.data.enabled === true && r.data.offer &&
      r.data.offer.title === 'دبوس شعر جولدنيا' &&
      r.data.offer.cta === 'شاهدي الدبوس' &&
      /[\u0600-\u06FF]/.test(r.data.offer.description) &&
      /[\u0600-\u06FF]/.test(r.data.offer.alt), JSON.stringify(r.data));
    r = await anon.fetch('/api/admin/offer');
    check('anonymous admin offer fetch rejected (401)', r.status === 401);
    r = await user.fetch('/api/admin/offer');
    check('non-admin admin offer fetch rejected (403)', r.status === 403);
    r = await admin.fetch('/api/admin/offer');
    check('admin reads full offer settings in both languages',
      r.status === 200 && r.data.offer.enabled === true &&
      r.data.offer.title_en === 'Goldenia Hairpin' &&
      r.data.offer.title_ar === 'دبوس شعر جولدنيا' &&
      r.data.offer.kicker_en === 'Exclusively on Abaya Store' &&
      /[\u0600-\u06FF]/.test(r.data.offer.kicker_ar), JSON.stringify(r.data));
    const offerBase = r.data.offer;
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...offerBase, title_en: '', title_ar: ' ' } });
    check('offer update requires both titles', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...offerBase, image: 'images/../server.js' } });
    check('offer update rejects invalid image path', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...offerBase, link: 'javascript:alert(1)' } });
    check('offer update rejects unsafe links', r.status === 400, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...offerBase, link: 'product-details.html?id=9999' } });
    check('offer update rejects a link to a missing product', r.status === 400, JSON.stringify(r.data));
    const updatedOffer = {
      ...offerBase,
      enabled: true,
      image: uploadedImage,
      link: 'product-details.html?id=2',
      kicker_en: 'New season pick',
      kicker_ar: 'اختيار الموسم الجديد',
      title_en: 'Test Offer',
      title_ar: 'عرض تجريبي',
      desc_en: 'English description',
      desc_ar: 'وصف عربي',
      cta_en: 'Shop now',
      cta_ar: 'تسوّقي الآن',
      alt_en: 'Alt EN',
      alt_ar: 'Alt AR',
    };
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: updatedOffer });
    check('admin updates homepage offer content',
      r.status === 200 && r.data.offer.title_en === 'Test Offer' &&
      r.data.offer.link === 'product-details.html?id=2' &&
      r.data.offer.image === uploadedImage && r.data.offer.enabled === true, JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=en');
    check('public offer reflects updated English content',
      r.status === 200 && r.data.enabled === true &&
      r.data.offer.title === 'Test Offer' &&
      r.data.offer.kicker === 'New season pick' &&
      r.data.offer.description === 'English description' &&
      r.data.offer.cta === 'Shop now' &&
      r.data.offer.image === uploadedImage &&
      r.data.offer.alt === 'Alt EN' &&
      r.data.offer.link === 'product-details.html?id=2', JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=ar');
    check('public offer reflects updated Arabic content',
      r.status === 200 && r.data.offer.title === 'عرض تجريبي' &&
      r.data.offer.kicker === 'اختيار الموسم الجديد' &&
      r.data.offer.description === 'وصف عربي' &&
      r.data.offer.cta === 'تسوّقي الآن' &&
      r.data.offer.alt === 'Alt AR' &&
      r.data.offer.link === 'product-details.html?id=2', JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', {
      method: 'PUT',
      body: { ...updatedOffer, link: '/product.html?category=classic#top', alt_en: '', alt_ar: '' },
    });
    check('offer accepts a safe custom link and stores empty alt text',
      r.status === 200 && r.data.offer.link === '/product.html?category=classic#top' && r.data.offer.alt_en === '', JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=en');
    check('public offer falls back to the title when alt text is empty',
      r.status === 200 && r.data.offer.alt === 'Test Offer', JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...updatedOffer, link: '/product.html?category=classic#top', enabled: false } });
    check('admin can hide the homepage offer',
      r.status === 200 && r.data.offer.enabled === false, JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=en');
    check('disabled offer is hidden from the public API',
      r.status === 200 && r.data.enabled === false && r.data.offer === null, JSON.stringify(r.data));
    r = await admin.fetch('/api/admin/offer', { method: 'PUT', body: { ...updatedOffer, link: '/product.html?category=classic#top', enabled: true } });
    check('admin can re-enable the homepage offer',
      r.status === 200 && r.data.offer.enabled === true, JSON.stringify(r.data));
    r = await guest.fetch('/api/offer?lang=ar');
    check('re-enabled offer is public again with localized content',
      r.status === 200 && r.data.enabled === true && r.data.offer && r.data.offer.title === 'عرض تجريبي', JSON.stringify(r.data));

    // --- auth rate limit last (shares IP with earlier logins) ---
    const rl = new Jar();
    let saw429 = false;
    for (let i = 0; i < 15; i++) {
      r = await rl.fetch('/api/auth/login', { method: 'POST', body: { email: 'nobody@example.com', password: 'wrong' } });
      if (r.status === 429) { saw429 = true; break; }
    }
    check('repeated failed logins are rate limited (429)', saw429);
    r = await guest.fetch('/api/products?perPage=1');
    check('public API still works after auth rate limit', r.status === 200);
    r = await rl.fetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'nobody@example.com', password: 'wrong' },
      headers: { 'X-Forwarded-For': '203.0.113.50' },
    });
    check('trust proxy rate-limits forwarded client IPs separately', r.status === 401, `got ${r.status}`);

    // --- configured social sign-in (OAuth start redirects + state guard) ---
    oauthChild = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: {
        ...process.env,
        DB_PATH: path.join(tmpDir, 'oauth.db'),
        PORT: String(OAUTH_PORT),
        HOST: '127.0.0.1',
        OAUTH_BASE_URL: OAUTH_BASE,
        GOOGLE_CLIENT_ID: 'test-google-client',
        GOOGLE_CLIENT_SECRET: 'test-google-secret',
        APPLE_CLIENT_ID: 'test.apple.client',
        APPLE_TEAM_ID: 'TEAM123456',
        APPLE_KEY_ID: 'KEY123456',
        APPLE_PRIVATE_KEY: 'not-a-real-key',
      },
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    oauthChild.stderr.on('data', (d) => { serverLog += d; });
    await waitForServer(oauthChild, OAUTH_BASE);
    const social = new Jar(OAUTH_BASE);
    r = await social.fetch('/api/auth/providers');
    check('configured social providers report available',
      r.status === 200 && r.data.google === true && r.data.apple === true, JSON.stringify(r.data));
    r = await social.fetch('/api/auth/oauth/google/start?next=%2Fproduct-details.html%3Fid%3D1', { redirect: 'manual' });
    let location = r.headers.get('location') || '';
    let authUrl = new URL(location);
    check('google start redirects to Google OAuth with PKCE and return state',
      r.status === 302 && authUrl.origin === 'https://accounts.google.com' &&
      authUrl.searchParams.get('client_id') === 'test-google-client' &&
      authUrl.searchParams.get('redirect_uri') === OAUTH_BASE + '/api/auth/oauth/google/callback' &&
      authUrl.searchParams.get('response_type') === 'code' &&
      authUrl.searchParams.get('code_challenge_method') === 'S256' &&
      !!authUrl.searchParams.get('code_challenge') && !!authUrl.searchParams.get('state') && !!authUrl.searchParams.get('nonce'),
      location);
    const googleCookie = (r.headers.getSetCookie() || []).find((c) => c.startsWith('as_oauth_tx=')) || '';
    check('google start stores an HTTP-only state cookie',
      googleCookie.includes('HttpOnly') && googleCookie.includes('SameSite=Lax'), googleCookie);
    r = await social.fetch('/api/auth/oauth/google/callback?code=fake&state=wrong-state', { redirect: 'manual' });
    location = r.headers.get('location') || '';
    check('social callback rejects mismatched state and preserves next page',
      r.status === 302 && location.includes('oauth_error=state') && location.includes('next=%2Fproduct-details.html%3Fid%3D1'), location);
    r = await social.fetch('/api/auth/oauth/apple/start?next=%2Findex.html', { redirect: 'manual' });
    location = r.headers.get('location') || '';
    authUrl = new URL(location);
    check('apple start redirects to Apple with form_post and requested scopes',
      r.status === 302 && authUrl.origin === 'https://appleid.apple.com' &&
      authUrl.searchParams.get('client_id') === 'test.apple.client' &&
      authUrl.searchParams.get('response_mode') === 'form_post' &&
      authUrl.searchParams.get('scope') === 'name email' && !!authUrl.searchParams.get('state'),
      location);
    const appleCookie = (r.headers.getSetCookie() || []).find((c) => c.startsWith('as_oauth_tx=')) || '';
    check('apple start uses SameSite=None; Secure state cookie for cross-site POST callback',
      appleCookie.includes('HttpOnly') && appleCookie.includes('SameSite=None') && appleCookie.includes('Secure'), appleCookie);

    console.log(`\nAll ${passed} checks passed.`);
  } catch (e) {
    console.error('\n' + e.message);
    console.error('--- server log ---\n' + serverLog);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    if (oauthChild) oauthChild.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
