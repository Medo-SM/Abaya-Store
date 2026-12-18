const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const { db, getSetting, setSetting, seedCategories, seedProducts, seedAdmin, DEFAULT_OFFER } = require('./db');
seedCategories();
seedProducts();
seedAdmin();

const app = express();
const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';
const TRUST_PROXY = String(process.env.TRUST_PROXY || '').trim();
const COOKIE_SECURE = process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === '1';
const DEFAULT_CONTACT_EMAIL = 'admin@abayastore.local';
const uploadDir = process.env.UPLOAD_DIR
  ? (path.isAbsolute(process.env.UPLOAD_DIR) ? process.env.UPLOAD_DIR : path.join(ROOT, process.env.UPLOAD_DIR))
  : path.join(ROOT, 'images', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const OAUTH_BASE_URL = (process.env.OAUTH_BASE_URL || '').replace(/\/+$/, '');
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '';
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || '';
const APPLE_CLIENT_ID = process.env.APPLE_CLIENT_ID || '';
const APPLE_TEAM_ID = process.env.APPLE_TEAM_ID || '';
const APPLE_KEY_ID = process.env.APPLE_KEY_ID || '';
const APPLE_PRIVATE_KEY = (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n');
const GOOGLE_ENABLED = !!(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET);
const APPLE_ENABLED = !!(APPLE_CLIENT_ID && APPLE_TEAM_ID && APPLE_KEY_ID && APPLE_PRIVATE_KEY);

app.disable('x-powered-by');
if (TRUST_PROXY && TRUST_PROXY !== '0') {
  if (TRUST_PROXY === 'true') app.set('trust proxy', true);
  else if (/^\d+$/.test(TRUST_PROXY)) app.set('trust proxy', Number(TRUST_PROXY));
  else app.set('trust proxy', TRUST_PROXY);
}
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
    "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com data:",
    "img-src 'self' data: https:",
    "connect-src 'self'",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '));
  next();
});

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// --- cookies, guest identity, sessions -------------------------------------
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) {
      const raw = part.slice(i + 1).trim();
      try { out[part.slice(0, i).trim()] = decodeURIComponent(raw); } catch (e) { out[part.slice(0, i).trim()] = raw; }
    }
  });
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  res.append('Set-Cookie',
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${COOKIE_SECURE ? '; Secure' : ''}`);
}
function setOAuthCookie(res, name, value, maxAgeSec, sameSite) {
  const secure = sameSite === 'None' || COOKIE_SECURE;
  res.append('Set-Cookie',
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=${sameSite || 'Lax'}; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`);
}
function clearOAuthCookie(res, name, sameSite) {
  const secure = sameSite === 'None' || COOKIE_SECURE;
  res.append('Set-Cookie',
    `${name}=; Path=/; HttpOnly; SameSite=${sameSite || 'Lax'}; Max-Age=0${secure ? '; Secure' : ''}`);
}
function encodeOAuthTx(tx) {
  return Buffer.from(JSON.stringify(tx)).toString('base64url');
}
function decodeOAuthTx(raw) {
  if (!raw) return null;
  try {
    const tx = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    return tx && typeof tx === 'object' ? tx : null;
  } catch (e) {
    return null;
  }
}
function oauthRedirectUri(req, provider) {
  return `${oauthBaseUrl(req)}/api/auth/oauth/${provider}/callback`;
}
function oauthBaseUrl(req) {
  return OAUTH_BASE_URL || `${req.protocol}://${req.get('host')}`;
}
function safeNextPath(raw) {
  if (!raw) return null;
  const value = String(raw);
  if (value.length > 500 || /[\u0000-\u001f\\]/.test(value)) return null;
  try {
    const url = new URL(value, 'http://localhost');
    if (url.origin !== 'http://localhost') return null;
    return url.pathname + url.search + url.hash;
  } catch (e) {
    return null;
  }
}

// --- small helpers ----------------------------------------------------------
function intId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function cleanText(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

// Simple in-memory attempt limiter for auth endpoints (single-process deploy).
const AUTH_WINDOW_MS = 15 * 60 * 1000;
const AUTH_MAX_ATTEMPTS = 10;
const authAttempts = new Map();
function authRateLimit(req, res, next) {
  const now = Date.now();
  if (authAttempts.size > 2000) {
    for (const [k, v] of authAttempts) if (v.resetAt <= now) authAttempts.delete(k);
  }
  const key = `${req.ip}|${req.path}`;
  let entry = authAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + AUTH_WINDOW_MS };
    authAttempts.set(key, entry);
  }
  if (entry.count >= AUTH_MAX_ATTEMPTS) {
    res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
    return res.status(429).json({ error: 'Too many attempts. Please try again later.' });
  }
  entry.count += 1;
  next();
}
function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

app.use((req, res, next) => {
  const cookies = parseCookies(req);
  let guestId = cookies.as_guest;
  if (!guestId) {
    guestId = crypto.randomUUID();
    setCookie(res, 'as_guest', guestId, 60 * 60 * 24 * 30);
  }
  req.guestId = guestId;
  req.user = null;
  const token = cookies.as_session;
  if (token) {
    const row = db.prepare(`
      SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > datetime('now')
    `).get(tokenHash(token));
    if (row) req.user = row;
  }
  next();
});

function cartOwner(req) {
  return req.user
    ? { type: 'user', id: String(req.user.id) }
    : { type: 'guest', id: req.guestId };
}

// Static assets only (never expose data/, server files, or the database)
app.use('/css', express.static(path.join(ROOT, 'css')));
app.use('/js', express.static(path.join(ROOT, 'js')));
app.use('/images/uploads', express.static(uploadDir));
app.use('/images', express.static(path.join(ROOT, 'images')));

// Pages
const pages = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/product.html': 'product.html',
  '/product-details.html': 'product-details.html',
  '/cart.html': 'cart.html',
  '/checkout.html': 'checkout.html',
  '/confirmation.html': 'confirmation.html',
  '/account.html': 'account.html',
  '/admin.html': 'admin.html',
  '/about.html': 'about.html',
  '/contact.html': 'contact.html',
  '/favorites.html': 'favorites.html',
};
for (const [route, file] of Object.entries(pages)) {
  app.get(route, (req, res) => res.sendFile(path.join(ROOT, file)));
}

app.get('/api/health', (req, res) => res.json({ ok: true, service: 'abaya-store' }));

const SIZES = ['XS', 'S', 'M', 'L', 'XL'];
const SORTS = {
  default: 'p.id ASC',
  featured: 'p.featured DESC, p.id ASC',
  latest: 'p.latest DESC, p.id DESC',
  'price-asc': 'p.price ASC',
  'price-desc': 'p.price DESC',
  price: 'p.price ASC',
  popularity: 'p.sold DESC, p.id DESC',
  sale: '(p.compare_at IS NULL) ASC, (p.compare_at - p.price) DESC',
  newest: 'p.id DESC',
  name: 'p.name_en ASC',
};

function favoriteIdSet(req) {
  if (!req.user) return new Set();
  return new Set(
    db.prepare('SELECT product_id FROM favorites WHERE user_id = ?').all(req.user.id).map((r) => r.product_id)
  );
}

function categoryNameMap() {
  const map = new Map();
  db.prepare('SELECT slug, name_en, name_ar FROM categories').all()
    .forEach((c) => map.set(c.slug, c));
  return map;
}

function localizeProduct(row, lang, favoriteIds, catNames) {
  const ar = lang === 'ar';
  const names = catNames || categoryNameMap();
  const cat = names.get(row.category);
  const categoryName = cat ? (ar ? cat.name_ar : cat.name_en) : row.category;
  return {
    id: row.id,
    name: ar ? row.name_ar : row.name_en,
    name_en: row.name_en,
    name_ar: row.name_ar,
    description: ar ? row.description_ar : row.description_en,
    description_en: row.description_en,
    description_ar: row.description_ar,
    price: row.price,
    compareAt: row.compare_at,
    onSale: !!row.compare_at && row.compare_at > row.price,
    category: row.category,
    categoryName,
    image: row.image,
    images: parseImages(row.images, row.image),
    stock: row.stock,
    sold: row.sold,
    featured: !!row.featured,
    latest: !!row.latest,
    favorite: favoriteIds ? favoriteIds.has(row.id) : false,
    sizes: SIZES,
  };
}

function langOf(req) {
  return req.query.lang === 'ar' || req.headers['x-lang'] === 'ar' ? 'ar' : 'en';
}

app.get('/api/products', (req, res) => {
  const lang = langOf(req);
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const perPage = Math.min(48, Math.max(1, parseInt(req.query.perPage, 10) || 8));
  const sort = SORTS[req.query.sort] ? req.query.sort : 'default';
  const where = [];
  const params = {};

  if (req.query.category) {
    where.push('p.category = @category');
    params.category = String(req.query.category);
  }
  if (req.query.featured === '1' || req.query.featured === 'true') where.push('p.featured = 1');
  if (req.query.latest === '1' || req.query.latest === 'true') where.push('p.latest = 1');
  if (req.query.q) {
    const term = '%' + String(req.query.q).replace(/[%_]/g, '\\$&') + '%';
    where.push("(p.name_en LIKE @q ESCAPE '\\' OR p.name_ar LIKE @q ESCAPE '\\' OR p.description_en LIKE @q ESCAPE '\\' OR p.description_ar LIKE @q ESCAPE '\\')");
    params.q = term;
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS c FROM products p ${whereSql}`).get(params).c;
  const rows = db
    .prepare(
      `SELECT p.* FROM products p ${whereSql} ORDER BY ${SORTS[sort]} LIMIT @limit OFFSET @offset`
    )
    .all({ ...params, limit: perPage, offset: (page - 1) * perPage });
  const favoriteIds = favoriteIdSet(req);
  const catNames = categoryNameMap();
  res.json({
    products: rows.map((r) => localizeProduct(r, lang, favoriteIds, catNames)),
    total,
    page,
    perPage,
    pages: Math.max(1, Math.ceil(total / perPage)),
    sort,
    category: req.query.category || null,
    q: req.query.q || '',
    lang,
  });
});

app.get('/api/products/:id', (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Product not found' });
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!row) return res.status(404).json({ error: 'Product not found' });
  const related = db
    .prepare('SELECT * FROM products WHERE category = ? AND id != ? ORDER BY sold DESC LIMIT 4')
    .all(row.category, row.id);
  const fallback = db
    .prepare('SELECT * FROM products WHERE id != ? ORDER BY sold DESC LIMIT 4')
    .all(row.id);
  const favoriteIds = favoriteIdSet(req);
  const lang = langOf(req);
  const catNames = categoryNameMap();
  res.json({
    product: localizeProduct(row, lang, favoriteIds, catNames),
    related: (related.length >= 4 ? related : fallback).slice(0, 4).map((r) => localizeProduct(r, lang, favoriteIds, catNames)),
  });
});

// --- product comments -------------------------------------------------------
const REPORT_REASONS = ['spam', 'offensive', 'misleading', 'other'];
const COMMENT_MIN_LENGTH = 2;
const COMMENT_MAX_LENGTH = 1000;

function validateComment(raw) {
  const value = cleanText(raw, COMMENT_MAX_LENGTH + 1);
  if (value.length < COMMENT_MIN_LENGTH) return { error: `Comment must be at least ${COMMENT_MIN_LENGTH} characters` };
  if (value.length > COMMENT_MAX_LENGTH) return { error: `Comment must be at most ${COMMENT_MAX_LENGTH} characters` };
  return { value };
}

function maskReviewerName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Customer';
  if (parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[parts.length - 1].charAt(0).toUpperCase() + '.';
}

function purchaseInfo(userId, productId) {
  const row = db.prepare(`
    SELECT oi.size FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    WHERE o.user_id = ? AND oi.product_id = ? AND o.status != 'cancelled'
    ORDER BY o.id DESC, oi.id DESC LIMIT 1
  `).get(userId, productId);
  return row ? { verified: true, size: row.size } : { verified: false, size: null };
}

function publicCommentView(row, req, reportedSet) {
  const info = purchaseInfo(row.user_id, row.product_id);
  return {
    id: row.id,
    text: row.body,
    userName: maskReviewerName(row.author_name),
    createdAt: row.created_at,
    updatedAt: row.updated_at || null,
    verifiedPurchase: info.verified,
    size: info.size,
    mine: !!(req.user && req.user.id === row.user_id),
    reportedByMe: !!(reportedSet && reportedSet.has(row.id)),
  };
}

app.get('/api/products/:id/comments', (req, res) => {
  const productId = intId(req.params.id);
  if (!productId) return res.status(404).json({ error: 'Product not found' });
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(productId)) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const perPage = Math.min(20, Math.max(1, parseInt(req.query.perPage, 10) || 5));
  const total = db.prepare(
    'SELECT COUNT(*) AS c FROM product_comments WHERE product_id = ? AND deleted_at IS NULL'
  ).get(productId).c;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, pages);
  const rows = db.prepare(`
    SELECT c.*, u.name AS author_name
    FROM product_comments c JOIN users u ON u.id = c.user_id
    WHERE c.product_id = ? AND c.deleted_at IS NULL
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ? OFFSET ?
  `).all(productId, perPage, (safePage - 1) * perPage);
  const reportedSet = new Set();
  if (req.user && rows.length) {
    const marks = rows.map(() => '?').join(',');
    db.prepare(`SELECT comment_id FROM comment_reports WHERE reporter_user_id = ? AND comment_id IN (${marks})`)
      .all(req.user.id, ...rows.map((r) => r.id))
      .forEach((r) => reportedSet.add(r.comment_id));
  }
  let myComment = null;
  if (req.user) {
    const mine = db.prepare(`
      SELECT id, body, created_at, updated_at FROM product_comments
      WHERE product_id = ? AND user_id = ? AND deleted_at IS NULL
    `).get(productId, req.user.id);
    if (mine) myComment = { id: mine.id, text: mine.body, createdAt: mine.created_at, updatedAt: mine.updated_at || null };
  }
  res.json({
    comments: rows.map((row) => publicCommentView(row, req, reportedSet)),
    total, page: safePage, perPage, pages,
    signedIn: !!req.user,
    myComment,
  });
});

app.post('/api/products/:id/comments', requireAuth, (req, res) => {
  const productId = intId(req.params.id);
  if (!productId) return res.status(404).json({ error: 'Product not found' });
  if (!db.prepare('SELECT id FROM products WHERE id = ?').get(productId)) {
    return res.status(404).json({ error: 'Product not found' });
  }
  const { value: text, error } = validateComment(req.body && req.body.text);
  if (error) return res.status(400).json({ error });
  const existing = db.prepare(
    'SELECT id FROM product_comments WHERE product_id = ? AND user_id = ? AND deleted_at IS NULL'
  ).get(productId, req.user.id);
  if (existing) return res.status(409).json({ error: 'You already commented on this product', code: 'COMMENT_EXISTS' });
  const info = db.prepare(
    'INSERT INTO product_comments(product_id, user_id, body) VALUES(?,?,?)'
  ).run(productId, req.user.id, text);
  const row = db.prepare(`
    SELECT c.*, u.name AS author_name FROM product_comments c
    JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).get(info.lastInsertRowid);
  res.status(201).json({ comment: publicCommentView(row, req, new Set()) });
});

app.put('/api/comments/:id', requireAuth, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Comment not found' });
  const existing = db.prepare('SELECT * FROM product_comments WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!existing) return res.status(404).json({ error: 'Comment not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'You can only edit your own comment' });
  const { value: text, error } = validateComment(req.body && req.body.text);
  if (error) return res.status(400).json({ error });
  db.prepare("UPDATE product_comments SET body = ?, updated_at = datetime('now') WHERE id = ?").run(text, id);
  const row = db.prepare(`
    SELECT c.*, u.name AS author_name FROM product_comments c
    JOIN users u ON u.id = c.user_id WHERE c.id = ?
  `).get(id);
  res.json({ comment: publicCommentView(row, req, new Set()) });
});

app.delete('/api/comments/:id', requireAuth, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Comment not found' });
  const existing = db.prepare('SELECT * FROM product_comments WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!existing) return res.status(404).json({ error: 'Comment not found' });
  if (existing.user_id !== req.user.id) return res.status(403).json({ error: 'You can only delete your own comment' });
  const remove = db.transaction(() => {
    db.prepare("UPDATE product_comments SET deleted_at = datetime('now'), deleted_by = ? WHERE id = ?").run(req.user.id, id);
    db.prepare("UPDATE comment_reports SET status = 'resolved', resolved_at = datetime('now') WHERE comment_id = ? AND status = 'open'").run(id);
  });
  remove();
  res.json({ ok: true });
});

app.post('/api/comments/:id/report', requireAuth, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Comment not found' });
  const comment = db.prepare('SELECT * FROM product_comments WHERE id = ? AND deleted_at IS NULL').get(id);
  if (!comment) return res.status(404).json({ error: 'Comment not found' });
  if (comment.user_id === req.user.id) return res.status(400).json({ error: 'You cannot report your own comment' });
  const reason = cleanText(req.body && req.body.reason, 40);
  if (!REPORT_REASONS.includes(reason)) return res.status(400).json({ error: 'Invalid report reason' });
  const details = cleanText(req.body && req.body.details, 300);
  if (reason === 'other' && !details) return res.status(400).json({ error: 'Please describe the issue' });
  const existing = db.prepare(
    'SELECT id FROM comment_reports WHERE comment_id = ? AND reporter_user_id = ?'
  ).get(id, req.user.id);
  if (existing) return res.status(409).json({ error: 'You already reported this comment', code: 'ALREADY_REPORTED' });
  db.prepare(
    'INSERT INTO comment_reports(comment_id, reporter_user_id, reason, details) VALUES(?,?,?,?)'
  ).run(id, req.user.id, reason, details);
  res.status(201).json({ ok: true, reported: true });
});

function categoryView(row, lang, count) {
  const ar = lang === 'ar';
  return {
    id: row.id,
    slug: row.slug,
    category: row.slug,
    name: ar ? row.name_ar : row.name_en,
    name_en: row.name_en,
    name_ar: row.name_ar,
    description: ar ? row.description_ar : row.description_en,
    description_en: row.description_en,
    description_ar: row.description_ar,
    image: row.image,
    showOnHome: !!row.show_on_home,
    sortOrder: row.sort_order,
    count: Math.max(0, Number(count != null ? count : row.product_count) || 0),
  };
}

function listCategories(lang) {
  const rows = db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.slug) AS product_count
    FROM categories c
    ORDER BY c.sort_order ASC, c.id ASC
  `).all();
  return rows.map((row) => categoryView(row, lang, row.product_count));
}

app.get('/api/categories', (req, res) => {
  res.json({ categories: listCategories(langOf(req)) });
});

app.get('/api/settings', (req, res) => {
  res.json({
    whatsapp_number: (getSetting('whatsapp_number', '') || '').replace(/\D/g, ''),
    whatsapp_placeholder: ((getSetting('whatsapp_number', '') || '').replace(/\D/g, '') === '967700000000'),
    contact_email: getSetting('contact_email', DEFAULT_CONTACT_EMAIL),
    shop_name: getSetting('shop_name', 'Abaya Store'),
    currency: 'YER',
  });
});

// --- homepage offer ---------------------------------------------------------
function offerSettings() {
  const read = (key) => getSetting(key, DEFAULT_OFFER[key]);
  return {
    enabled: read('offer_enabled') !== '0',
    image: read('offer_image'),
    link: read('offer_link'),
    kicker_en: read('offer_kicker_en'),
    kicker_ar: read('offer_kicker_ar'),
    title_en: read('offer_title_en'),
    title_ar: read('offer_title_ar'),
    desc_en: read('offer_desc_en'),
    desc_ar: read('offer_desc_ar'),
    cta_en: read('offer_cta_en'),
    cta_ar: read('offer_cta_ar'),
    alt_en: read('offer_alt_en'),
    alt_ar: read('offer_alt_ar'),
  };
}

function validateOfferLink(raw) {
  const link = cleanText(raw, 500);
  if (!link) return { error: 'Offer link is required' };
  if (/[\u0000-\u001f\u007f\\]/.test(link) || /\s/.test(link)) return { error: 'Offer link is not valid' };
  let url;
  try {
    url = new URL(link, 'http://localhost');
  } catch (e) {
    return { error: 'Offer link is not valid' };
  }
  const isAbsolute = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(link);
  if (isAbsolute) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return { error: 'Offer link must be a web address' };
  } else if (url.origin !== 'http://localhost') {
    return { error: 'Offer link must be a web address' };
  }
  if (!isAbsolute && url.pathname === '/product-details.html') {
    const id = intId(url.searchParams.get('id'));
    if (!id || !db.prepare('SELECT id FROM products WHERE id = ?').get(id)) {
      return { error: 'Offer link must point to an existing product' };
    }
  }
  return { value: link };
}

function validateOffer(body, existing) {
  const p = { ...(existing || {}), ...(body || {}) };
  const rawEnabled = body && body.enabled !== undefined ? body.enabled : existing ? existing.enabled : true;
  const enabled = rawEnabled === true || rawEnabled === 1 || rawEnabled === '1' || rawEnabled === 'true' || rawEnabled === 'on';
  const image = cleanText(p.image, 500);
  if (!image || image.includes('..') || !/^(images\/[A-Za-z0-9_./-]+|https?:\/\/[^\s"'<>]+)$/.test(image)) {
    return { error: 'A valid offer image is required' };
  }
  const link = validateOfferLink(p.link);
  if (link.error) return link;
  const value = {
    enabled, image, link: link.value,
    kicker_en: cleanText(p.kicker_en, 120), kicker_ar: cleanText(p.kicker_ar, 120),
    title_en: cleanText(p.title_en, 120), title_ar: cleanText(p.title_ar, 120),
    desc_en: cleanText(p.desc_en, 1200), desc_ar: cleanText(p.desc_ar, 1200),
    cta_en: cleanText(p.cta_en, 80), cta_ar: cleanText(p.cta_ar, 80),
    alt_en: cleanText(p.alt_en, 240), alt_ar: cleanText(p.alt_ar, 240),
  };
  if (!value.title_en || !value.title_ar) return { error: 'English and Arabic titles are required' };
  if (!value.cta_en || !value.cta_ar) return { error: 'English and Arabic button labels are required' };
  return { value };
}

app.get('/api/offer', (req, res) => {
  const offer = offerSettings();
  if (!offer.enabled) return res.json({ enabled: false, offer: null });
  const ar = langOf(req) === 'ar';
  const title = ar ? offer.title_ar : offer.title_en;
  res.json({
    enabled: true,
    offer: {
      image: offer.image,
      link: offer.link,
      kicker: ar ? offer.kicker_ar : offer.kicker_en,
      title,
      description: ar ? offer.desc_ar : offer.desc_en,
      cta: ar ? offer.cta_ar : offer.cta_en,
      alt: (ar ? offer.alt_ar : offer.alt_en) || title,
    },
  });
});

// --- cart -------------------------------------------------------------------
function cartPayload(req) {
  const owner = cartOwner(req);
  const lang = langOf(req);
  const rows = db.prepare(`
    SELECT ci.id AS cart_id, ci.size, ci.quantity, p.*
    FROM cart_items ci JOIN products p ON p.id = ci.product_id
    WHERE ci.owner_type = ? AND ci.owner_id = ?
    ORDER BY ci.id ASC
  `).all(owner.type, owner.id);
  const catNames = categoryNameMap();
  const items = rows.map((r) => {
    const p = localizeProduct(r, lang, null, catNames);
    return {
      cartId: r.cart_id, productId: r.id, name: p.name, name_en: p.name_en, name_ar: p.name_ar,
      image: p.image, price: r.price, size: r.size, quantity: r.quantity,
      lineTotal: r.price * r.quantity, stock: r.stock,
    };
  });
  return {
    items,
    subtotal: items.reduce((s, i) => s + i.lineTotal, 0),
    count: items.reduce((s, i) => s + i.quantity, 0),
  };
}

app.get('/api/cart', (req, res) => res.json(cartPayload(req)));
app.get('/api/cart/count', (req, res) => res.json({ count: cartPayload(req).count }));

app.post('/api/cart', (req, res) => {
  const productId = intId(req.body.productId);
  const size = String(req.body.size || 'M').toUpperCase();
  const quantity = parseInt(req.body.quantity, 10);
  if (!productId) return res.status(404).json({ error: 'Product not found' });
  const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (!SIZES.includes(size)) return res.status(400).json({ error: 'Invalid size' });
  if (Number.isNaN(quantity) || quantity < 1 || quantity > 99) return res.status(400).json({ error: 'Invalid quantity' });
  if (product.stock < 1) return res.status(400).json({ error: 'Out of stock' });
  const owner = cartOwner(req);
  const existing = db.prepare(
    'SELECT * FROM cart_items WHERE owner_type=? AND owner_id=? AND product_id=? AND size=?'
  ).get(owner.type, owner.id, productId, size);
  const newQty = Math.min(product.stock, (existing ? existing.quantity : 0) + quantity);
  if (existing) {
    db.prepare('UPDATE cart_items SET quantity=? WHERE id=?').run(newQty, existing.id);
  } else {
    db.prepare(
      'INSERT INTO cart_items(owner_type,owner_id,product_id,size,quantity) VALUES(?,?,?,?,?)'
    ).run(owner.type, owner.id, productId, size, newQty);
  }
  res.json(cartPayload(req));
});

app.patch('/api/cart/items/:id', (req, res) => {
  const owner = cartOwner(req);
  const itemId = intId(req.params.id);
  if (!itemId) return res.status(404).json({ error: 'Item not found' });
  const item = db.prepare(
    'SELECT ci.*, p.stock FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.id=? AND ci.owner_type=? AND ci.owner_id=?'
  ).get(itemId, owner.type, owner.id);
  if (!item) return res.status(404).json({ error: 'Item not found' });
  const quantity = parseInt(req.body.quantity, 10);
  if (Number.isNaN(quantity) || quantity < 0 || quantity > 99) {
    return res.status(400).json({ error: 'Invalid quantity' });
  }
  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE id=?').run(item.id);
  } else {
    db.prepare('UPDATE cart_items SET quantity=? WHERE id=?').run(Math.min(item.stock, quantity), item.id);
  }
  res.json(cartPayload(req));
});

app.delete('/api/cart/items/:id', (req, res) => {
  const owner = cartOwner(req);
  const itemId = intId(req.params.id);
  if (!itemId) return res.status(404).json({ error: 'Item not found' });
  const info = db.prepare(
    'DELETE FROM cart_items WHERE id=? AND owner_type=? AND owner_id=?'
  ).run(itemId, owner.type, owner.id);
  if (!info.changes) return res.status(404).json({ error: 'Item not found' });
  res.json(cartPayload(req));
});

app.delete('/api/cart', (req, res) => {
  const owner = cartOwner(req);
  db.prepare('DELETE FROM cart_items WHERE owner_type=? AND owner_id=?').run(owner.type, owner.id);
  res.json(cartPayload(req));
});

// --- auth -------------------------------------------------------------------
function publicUser(u) {
  return u ? { id: u.id, name: u.name, email: u.email, phone: u.phone || '', role: u.role } : null;
}
function startSession(req, res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString().slice(0, 19).replace('T', ' ');
  db.prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES(?,?,?)')
    .run(tokenHash(token), user.id, expires);
  setCookie(res, 'as_session', token, 60 * 60 * 24 * 30);
  req.user = user;
}
function mergeGuestCart(req) {
  const rows = db.prepare(
    "SELECT * FROM cart_items WHERE owner_type='guest' AND owner_id=?"
  ).all(req.guestId);
  const upsert = db.prepare(`
    INSERT INTO cart_items(owner_type,owner_id,product_id,size,quantity) VALUES('user',?,?,?,?)
    ON CONFLICT(owner_type,owner_id,product_id,size)
    DO UPDATE SET quantity = MIN(quantity + excluded.quantity, 99)
  `);
  const tx = db.transaction(() => {
    rows.forEach((r) => upsert.run(String(req.user.id), r.product_id, r.size, r.quantity));
    db.prepare("DELETE FROM cart_items WHERE owner_type='guest' AND owner_id=?").run(req.guestId);
  });
  tx();
}
function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Please log in' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}

const BCRYPT_ROUNDS = 12;

app.post('/api/auth/register', authRateLimit, (req, res) => {
  const name = cleanText(req.body.name, 100);
  const email = cleanText(req.body.email, 254).toLowerCase();
  const password = String(req.body.password || '');
  const phone = cleanText(req.body.phone, 30);
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  if (password.length > 200) return res.status(400).json({ error: 'Password is too long' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'An account with this email already exists' });
  const info = db.prepare(
    'INSERT INTO users(name,email,phone,password_hash) VALUES(?,?,?,?)'
  ).run(name, email, phone, bcrypt.hashSync(password, BCRYPT_ROUNDS));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  startSession(req, res, user);
  mergeGuestCart(req);
  res.json({ user: publicUser(user), cart: cartPayload(req) });
});

app.post('/api/auth/login', authRateLimit, (req, res) => {
  const email = cleanText(req.body.email, 254).toLowerCase();
  const password = String(req.body.password || '');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  startSession(req, res, user);
  mergeGuestCart(req);
  res.json({ user: publicUser(user), cart: cartPayload(req) });
});

app.post('/api/auth/logout', (req, res) => {
  const cookies = parseCookies(req);
  if (cookies.as_session) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(cookies.as_session));
  }
  res.append('Set-Cookie', `as_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${COOKIE_SECURE ? '; Secure' : ''}`);
  req.user = null;
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ user: publicUser(req.user) }));

// --- OAuth sign-in (Google / Apple, enabled through environment config) -----
app.get('/api/auth/providers', (req, res) => {
  res.json({ google: GOOGLE_ENABLED, apple: APPLE_ENABLED });
});

function oauthEnabled(provider) {
  return provider === 'google' ? GOOGLE_ENABLED : provider === 'apple' ? APPLE_ENABLED : false;
}
function oauthErrorRedirect(res, code, next) {
  const q = new URLSearchParams({ oauth_error: code });
  if (next) q.set('next', next);
  return res.redirect(302, '/account.html?' + q.toString());
}

app.get('/api/auth/oauth/:provider/start', (req, res) => {
  const provider = String(req.params.provider || '').toLowerCase();
  const next = safeNextPath(req.query.next) || '';
  if (!oauthEnabled(provider)) return oauthErrorRedirect(res, 'unavailable', next);
  const state = crypto.randomBytes(18).toString('hex');
  const nonce = crypto.randomBytes(18).toString('hex');
  const verifier = provider === 'google' ? crypto.randomBytes(32).toString('base64url') : '';
  const tx = { provider, state, nonce, verifier, next, ts: Date.now() };
  const sameSite = provider === 'apple' ? 'None' : 'Lax';
  setOAuthCookie(res, 'as_oauth_tx', encodeOAuthTx(tx), 600, sameSite);

  const redirectUri = oauthRedirectUri(req, provider);
  const url = new URL(provider === 'google'
    ? 'https://accounts.google.com/o/oauth2/v2/auth'
    : 'https://appleid.apple.com/auth/authorize');
  url.searchParams.set('client_id', provider === 'google' ? GOOGLE_CLIENT_ID : APPLE_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', provider === 'google' ? 'openid email profile' : 'name email');
  url.searchParams.set('state', state);
  url.searchParams.set('nonce', nonce);
  if (provider === 'google') {
    url.searchParams.set('code_challenge', crypto.createHash('sha256').update(verifier).digest('base64url'));
    url.searchParams.set('code_challenge_method', 'S256');
    url.searchParams.set('prompt', 'select_account');
  } else {
    url.searchParams.set('response_mode', 'form_post');
  }
  res.redirect(302, url.toString());
});

function fetchWithTimeout(url, options, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms || 10000);
  return fetch(url, { ...(options || {}), signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

async function googleProfileFromCode(code, req, tx) {
  const body = new URLSearchParams({
    code,
    client_id: GOOGLE_CLIENT_ID,
    client_secret: GOOGLE_CLIENT_SECRET,
    redirect_uri: oauthRedirectUri(req, 'google'),
    grant_type: 'authorization_code',
  });
  if (tx.verifier) body.set('code_verifier', tx.verifier);
  const tokenRes = await fetchWithTimeout('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.access_token) throw new Error('Google token exchange failed');
  const infoRes = await fetchWithTimeout('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: 'Bearer ' + tokenData.access_token },
  });
  const info = await infoRes.json().catch(() => ({}));
  if (!infoRes.ok || !info.sub || !info.email || info.email_verified === false) {
    throw new Error('Google profile unavailable');
  }
  return {
    subject: String(info.sub),
    email: String(info.email).toLowerCase(),
    name: info.name || String(info.email).split('@')[0],
  };
}

function appleClientSecret() {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: APPLE_KEY_ID, typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({
    iss: APPLE_TEAM_ID,
    iat: now,
    exp: now + 300,
    aud: 'https://appleid.apple.com',
    sub: APPLE_CLIENT_ID,
  })).toString('base64url');
  const signingInput = header + '.' + payload;
  const signature = crypto.sign('sha256', Buffer.from(signingInput), {
    key: APPLE_PRIVATE_KEY,
    dsaEncoding: 'ieee-p1363',
  });
  return signingInput + '.' + signature.toString('base64url');
}

async function verifyAppleIdToken(idToken, expectedNonce) {
  const parts = String(idToken || '').split('.');
  if (parts.length !== 3) throw new Error('Apple token malformed');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (header.alg !== 'RS256' || !header.kid) throw new Error('Apple token algorithm');
  const keysRes = await fetchWithTimeout('https://appleid.apple.com/auth/keys');
  const keysData = await keysRes.json().catch(() => ({}));
  const jwk = (keysData.keys || []).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Apple signing key not found');
  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const valid = crypto.verify(
    'RSA-SHA256',
    Buffer.from(parts[0] + '.' + parts[1]),
    publicKey,
    Buffer.from(parts[2], 'base64url')
  );
  if (!valid) throw new Error('Apple token signature invalid');
  if (payload.iss !== 'https://appleid.apple.com') throw new Error('Apple token issuer');
  if (payload.aud !== APPLE_CLIENT_ID) throw new Error('Apple token audience');
  if (typeof payload.exp !== 'number' || payload.exp * 1000 < Date.now()) throw new Error('Apple token expired');
  if (expectedNonce && payload.nonce !== expectedNonce) throw new Error('Apple token nonce mismatch');
  return payload;
}

async function appleProfileFromCode(code, req, tx, userJson) {
  const body = new URLSearchParams({
    code,
    client_id: APPLE_CLIENT_ID,
    client_secret: appleClientSecret(),
    redirect_uri: oauthRedirectUri(req, 'apple'),
    grant_type: 'authorization_code',
  });
  const tokenRes = await fetchWithTimeout('https://appleid.apple.com/auth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !tokenData.id_token) throw new Error('Apple token exchange failed');
  const payload = await verifyAppleIdToken(tokenData.id_token, tx.nonce);
  if (!payload.sub) throw new Error('Apple subject missing');
  const email = payload.email ? String(payload.email).toLowerCase() : '';
  if (payload.email_verified === false || payload.email_verified === 'false') throw new Error('Apple email unverified');
  let name = '';
  if (userJson) {
    try {
      const u = JSON.parse(String(userJson));
      if (u && u.name) name = [u.name.firstName, u.name.lastName].filter(Boolean).join(' ');
    } catch (e) {}
  }
  return { subject: String(payload.sub), email, name };
}

function resolveOAuthUser(provider, profile) {
  const linked = db.prepare(`
    SELECT u.* FROM oauth_accounts o JOIN users u ON u.id = o.user_id
    WHERE o.provider = ? AND o.subject = ?
  `).get(provider, profile.subject);
  if (linked) return linked;
  if (!profile.email) throw new Error('OAuth account has no email');
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(profile.email);
  if (!user) {
    const name = cleanText(profile.name || profile.email.split('@')[0], 100) || 'Customer';
    const randomPassword = crypto.randomBytes(32).toString('hex');
    const info = db.prepare(
      'INSERT INTO users(name,email,phone,password_hash) VALUES(?,?,?,?)'
    ).run(name, profile.email, '', bcrypt.hashSync(randomPassword, BCRYPT_ROUNDS));
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  }
  db.prepare('INSERT OR IGNORE INTO oauth_accounts(provider,subject,user_id) VALUES(?,?,?)')
    .run(provider, profile.subject, user.id);
  return user;
}

async function handleOAuthCallback(req, res) {
  const provider = String(req.params.provider || '').toLowerCase();
  const sameSite = provider === 'apple' ? 'None' : 'Lax';
  const cookies = parseCookies(req);
  const tx = decodeOAuthTx(cookies.as_oauth_tx);
  clearOAuthCookie(res, 'as_oauth_tx', sameSite);
  const next = tx && tx.provider === provider ? safeNextPath(tx.next) : null;
  const body = req.body || {};
  if (!oauthEnabled(provider)) return oauthErrorRedirect(res, 'unavailable', next);
  if (req.query.error || body.error) return oauthErrorRedirect(res, 'cancelled', next);
  const state = String((req.method === 'POST' ? body.state : req.query.state) || '');
  const code = String((req.method === 'POST' ? body.code : req.query.code) || '');
  if (!tx || tx.provider !== provider || !tx.state || state !== tx.state ||
      !tx.ts || Date.now() - tx.ts > 10 * 60 * 1000) {
    return oauthErrorRedirect(res, 'state', next);
  }
  if (!code) return oauthErrorRedirect(res, 'failed', next);
  let user;
  try {
    const profile = provider === 'google'
      ? await googleProfileFromCode(code, req, tx)
      : await appleProfileFromCode(code, req, tx, body.user);
    user = resolveOAuthUser(provider, profile);
  } catch (err) {
    console.error(`OAuth ${provider} sign-in failed:`, err.message);
    return oauthErrorRedirect(res, 'failed', next);
  }
  startSession(req, res, user);
  mergeGuestCart(req);
  res.redirect(302, next || '/account.html');
}

app.get('/api/auth/oauth/:provider/callback', handleOAuthCallback);
app.post('/api/auth/oauth/:provider/callback', handleOAuthCallback);

// --- favorites (signed-in customers only) ----------------------------------
function favoriteCount(userId) {
  return db.prepare('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?').get(userId).c;
}

app.get('/api/favorites/count', (req, res) => {
  res.json({ count: req.user ? favoriteCount(req.user.id) : 0 });
});

app.get('/api/favorites', requireAuth, (req, res) => {
  const lang = langOf(req);
  const rows = db.prepare(`
    SELECT p.* FROM favorites f JOIN products p ON p.id = f.product_id
    WHERE f.user_id = ? ORDER BY f.created_at DESC, p.id ASC
  `).all(req.user.id);
  const favoriteIds = new Set(rows.map((r) => r.id));
  const catNames = categoryNameMap();
  const items = rows.map((r) => localizeProduct(r, lang, favoriteIds, catNames));
  res.json({ items, count: items.length });
});

app.put('/api/favorites/:productId', requireAuth, (req, res) => {
  const productId = intId(req.params.productId);
  if (!productId) return res.status(404).json({ error: 'Product not found' });
  const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  db.prepare('INSERT OR IGNORE INTO favorites(user_id, product_id) VALUES(?, ?)').run(req.user.id, productId);
  res.json({ favorited: true, count: favoriteCount(req.user.id) });
});

app.delete('/api/favorites/:productId', requireAuth, (req, res) => {
  const productId = intId(req.params.productId);
  if (!productId) return res.status(404).json({ error: 'Product not found' });
  const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  db.prepare('DELETE FROM favorites WHERE user_id = ? AND product_id = ?').run(req.user.id, productId);
  res.json({ favorited: false, count: favoriteCount(req.user.id) });
});

function orderView(row) {
  if (!row) return row;
  const { order_token_hash, ...order } = row;
  return order;
}
function hashOrderToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

app.get('/api/orders/mine', requireAuth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const itemStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json({
    orders: orders.map((o) => ({ ...orderView(o), items: itemStmt.all(o.id) })),
  });
});

// --- orders (cash on delivery via WhatsApp) ---------------------------------
const GOVERNORATES_AR = {
  "Sana'a City": 'مدينة صنعاء', "Sana'a": 'محافظة صنعاء', 'Aden': 'عدن', 'Taiz': 'تعز',
  'Hodeidah': 'الحديدة', 'Ibb': 'إب', 'Dhamar': 'ذمار', 'Hadhramaut': 'حضرموت',
  'Shabwah': 'شبوة', 'Mahra': 'المهرة', 'Socotra': 'سقطرى', 'Lahij': 'لحج',
  'Abyan': 'أبين', 'Dhale': 'الضالع', 'Bayda': 'البيضاء', 'Hajjah': 'حجة',
  'Amran': 'عمران', "Sa'dah": 'صعدة', 'Marib': 'مأرب', 'Al Jawf': 'الجوف',
  'Raymah': 'ريمة', 'Other': 'أخرى',
};

app.post('/api/orders', (req, res) => {
  const locale = req.body.locale === 'ar' ? 'ar' : 'en';
  const name = cleanText(req.body.name, 100);
  const phoneRaw = cleanText(req.body.phone, 30);
  const phone = phoneRaw.replace(/[\s-]/g, '');
  const governorate = cleanText(req.body.governorate, 60);
  const city = cleanText(req.body.city, 100);
  const address = cleanText(req.body.address, 500);
  const notes = cleanText(req.body.notes, 1000);

  if (name.length < 2) return res.status(400).json({ error: locale === 'ar' ? 'يرجى إدخال الاسم الكامل' : 'Please enter your full name' });
  if (!/^\+?\d{9,15}$/.test(phone)) return res.status(400).json({ error: locale === 'ar' ? 'يرجى إدخال رقم هاتف صحيح' : 'Please enter a valid phone number' });
  if (!governorate || !Object.prototype.hasOwnProperty.call(GOVERNORATES_AR, governorate)) {
    return res.status(400).json({ error: locale === 'ar' ? 'يرجى اختيار المحافظة' : 'Please select your governorate' });
  }
  if (address.length < 5) return res.status(400).json({ error: locale === 'ar' ? 'يرجى إدخال العنوان الكامل' : 'Please enter your full address' });

  // Totals and stock always come from the database, never from the client.
  const cart = cartPayload(req);
  if (!cart.items.length) return res.status(400).json({ error: locale === 'ar' ? 'سلة التسوق فارغة' : 'Your cart is empty' });
  for (const item of cart.items) {
    if (item.quantity > item.stock) {
      return res.status(400).json({
        error: (locale === 'ar' ? 'بعض المنتجات نفدت كميتها: ' : 'Not enough stock for: ') + item.name,
      });
    }
  }

  const owner = cartOwner(req);
  const orderToken = crypto.randomBytes(32).toString('hex');
  const orderTokenHash = hashOrderToken(orderToken);
  let orderId;
  const create = db.transaction(() => {
    for (const item of cart.items) {
      const fresh = db.prepare('SELECT stock, name_en, name_ar FROM products WHERE id = ?').get(item.productId);
      if (!fresh || item.quantity > fresh.stock) {
        const err = new Error((locale === 'ar' ? 'بعض المنتجات نفدت كميتها: ' : 'Not enough stock for: ') +
          (locale === 'ar' ? fresh.name_ar : fresh.name_en));
        err.code = 'OUT_OF_STOCK';
        throw err;
      }
    }
    const info = db.prepare(`
      INSERT INTO orders(user_id,customer_name,phone,governorate,city,address,notes,subtotal,locale,order_token_hash)
      VALUES(?,?,?,?,?,?,?,?,?,?)
    `).run(
      req.user ? req.user.id : null, name, phoneRaw, governorate, city, address, notes,
      cart.subtotal, locale, orderTokenHash
    );
    orderId = info.lastInsertRowid;
    const insItem = db.prepare(
      'INSERT INTO order_items(order_id,product_id,name_en,name_ar,price,size,quantity) VALUES(?,?,?,?,?,?,?)'
    );
    const decStock = db.prepare('UPDATE products SET stock = stock - ?, sold = sold + ? WHERE id = ?');
    cart.items.forEach((item) => {
      insItem.run(orderId, item.productId, item.name_en, item.name_ar, item.price, item.size, item.quantity);
      decStock.run(item.quantity, item.quantity, item.productId);
    });
    db.prepare('DELETE FROM cart_items WHERE owner_type=? AND owner_id=?').run(owner.type, owner.id);
  });
  try {
    create();
  } catch (e) {
    if (e.code === 'OUT_OF_STOCK') return res.status(400).json({ error: e.message });
    throw e;
  }

  const order = orderView(db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId));
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
  const fmt = (n) => Number(n).toLocaleString('en-US');
  // The shop's WhatsApp order notification is always Arabic, whichever
  // language the customer used on the storefront.
  const lines = [
    `طلب جديد #${orderId} - متجر العبايات`,
    `الاسم: ${name}`,
    `الهاتف: ${phoneRaw}`,
    `المحافظة: ${GOVERNORATES_AR[governorate] || governorate}`,
    city ? `المدينة: ${city}` : null,
    `العنوان: ${address}`,
    notes ? `ملاحظات: ${notes}` : null,
    '',
    'المنتجات:',
    ...items.map((i) => `- ${i.name_ar || i.name_en} (${i.size}) ×${i.quantity} = ${fmt(i.price * i.quantity)} ر.ي.`),
    '',
    `المجموع الفرعي: ${fmt(cart.subtotal)} ر.ي.`,
    'رسوم التوصيل: يتم تأكيدها في هذه المحادثة',
    'الدفع: عند الاستلام',
  ].filter(Boolean);

  const whatsappNumber = (getSetting('whatsapp_number', '') || '').replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  res.status(201).json({ order: { ...order, items }, whatsappUrl, whatsappNumber, whatsappToken: orderToken });
});

app.post('/api/orders/:id/whatsapp-sent', (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });
  const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
  if (!token) return res.status(400).json({ error: 'Order token is required' });
  const existing = db.prepare('SELECT id, order_token_hash, whatsapp_sent_at FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  const expected = existing.order_token_hash || '';
  const actual = hashOrderToken(token);
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(actual, 'hex');
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(403).json({ error: 'Invalid order token' });
  }
  if (!existing.whatsapp_sent_at) {
    db.prepare("UPDATE orders SET whatsapp_sent_at = datetime('now') WHERE id = ? AND whatsapp_sent_at IS NULL").run(id);
  }
  const sentAt = db.prepare('SELECT whatsapp_sent_at FROM orders WHERE id = ?').get(id).whatsapp_sent_at;
  res.json({ ok: true, whatsapp_sent_at: sentAt });
});

// --- admin ------------------------------------------------------------------
const ORDER_STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const WHATSAPP_REQUIRED_STATUSES = ['confirmed', 'shipped', 'delivered'];
const MAX_PRODUCT_IMAGES = 8;
const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
};
function isImagePath(value) {
  return !!value && !value.includes('..') && /^(images\/[A-Za-z0-9_./-]+|https?:\/\/[^\s"'<>]+)$/.test(value);
}
function parseImages(raw, cover) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch (e) { /* fall back to the cover image */ }
  }
  const clean = list
    .filter((v) => typeof v === 'string' && v.trim())
    .map((v) => v.trim());
  if (clean.length) return clean;
  return cover ? [cover] : [];
}
function detectImageExt(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  const head6 = buf.slice(0, 6).toString('ascii');
  if (head6 === 'GIF87a' || head6 === 'GIF89a') return 'gif';
  if (buf.length >= 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') return 'webp';
  return null;
}
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_PRODUCT_IMAGES },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) cb(null, true);
    else cb(new Error('Please upload a JPG, PNG, GIF or WebP image'));
  },
});

function validateProduct(body, existing) {
  const p = { ...(existing || {}), ...body };
  const name_en = cleanText(p.name_en, 120);
  const name_ar = cleanText(p.name_ar, 120);
  const price = parseInt(p.price, 10);
  const compareAt = p.compare_at === '' || p.compare_at == null ? null : parseInt(p.compare_at, 10);
  const stock = parseInt(p.stock, 10);
  const image = cleanText(p.image, 500);
  if (name_en.length < 2 || name_ar.length < 2) return { error: 'Both English and Arabic names are required' };
  if (!Number.isInteger(price) || price <= 0) return { error: 'Price must be a positive amount in YER' };
  if (compareAt != null && (!Number.isInteger(compareAt) || compareAt <= 0)) return { error: 'Compare-at price must be a positive amount' };
  if (!Number.isInteger(stock) || stock < 0) return { error: 'Stock must be 0 or more' };
  const category = p.category == null ? '' : String(p.category);
  if (!category || !db.prepare('SELECT slug FROM categories WHERE slug = ?').get(category)) {
    return { error: 'Invalid category' };
  }

  const hasImages = !!body && Object.prototype.hasOwnProperty.call(body, 'images');
  const hasImage = !!body && Object.prototype.hasOwnProperty.call(body, 'image');
  const previousImages = existing ? parseImages(existing.images, existing.image) : [];
  let images;
  if (hasImages) {
    let list = body.images;
    if (typeof list === 'string') {
      try { list = JSON.parse(list); } catch (e) { list = null; }
    }
    if (!Array.isArray(list) || list.length === 0) return { error: 'At least one product image is required' };
    if (list.length > MAX_PRODUCT_IMAGES) return { error: `A product can have at most ${MAX_PRODUCT_IMAGES} images` };
    images = list.map((v) => cleanText(v, 500));
    if (images.some((v) => !isImagePath(v))) return { error: 'A valid product image is required' };
  } else if (hasImage) {
    if (!isImagePath(image)) return { error: 'A valid product image is required' };
    images = [image].concat(previousImages.slice(1).filter((v) => v !== image));
  } else if (previousImages.length) {
    images = previousImages;
  } else if (isImagePath(image)) {
    images = [image];
  } else {
    return { error: 'A valid product image is required' };
  }

  return {
    value: {
      name_en, name_ar,
      description_en: cleanText(p.description_en, 2000),
      description_ar: cleanText(p.description_ar, 2000),
      price, compare_at: compareAt,
      category, image: images[0], images: JSON.stringify(images), stock,
      featured: p.featured ? 1 : 0, latest: p.latest ? 1 : 0,
    },
  };
}

app.post('/api/admin/upload', requireAdmin, upload.array('image', MAX_PRODUCT_IMAGES), (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: 'Please choose at least one image to upload' });
  const exts = [];
  for (const file of files) {
    const actual = detectImageExt(file.buffer);
    if (!actual || actual !== IMAGE_TYPES[file.mimetype]) {
      return res.status(400).json({ error: 'Image content does not match a valid image file' });
    }
    exts.push(actual);
  }
  const images = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const filename = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${exts[i]}`;
      fs.writeFileSync(path.join(uploadDir, filename), files[i].buffer);
      images.push('images/uploads/' + filename);
    }
  } catch (e) {
    return res.status(500).json({ error: 'Could not save the uploaded image' });
  }
  res.json({ image: images[0], images });
});
app.use('/api/admin', (err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message });
  next();
});

function categorySlugBase(name) {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return base || 'category';
}

function uniqueCategorySlug(name) {
  const base = categorySlugBase(name);
  let slug = base;
  let n = 2;
  while (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug)) {
    const suffix = '-' + n++;
    slug = base.slice(0, 60 - suffix.length) + suffix;
  }
  return slug;
}

function categoryFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function validateCategory(body, existing) {
  const c = { ...(existing || {}), ...(body || {}) };
  const name_en = cleanText(c.name_en, 120);
  const name_ar = cleanText(c.name_ar, 120);
  if (name_en.length < 2 || name_ar.length < 2) {
    return { error: 'Both English and Arabic category names are required' };
  }
  const image = cleanText(c.image, 500);
  if (!isImagePath(image)) return { error: 'A valid category image is required' };
  const rawSort = c.sort_order === '' || c.sort_order == null ? 0 : c.sort_order;
  const sort_order = parseInt(rawSort, 10);
  if (!Number.isInteger(sort_order) || sort_order < 0) return { error: 'Sort order must be 0 or more' };
  return {
    value: {
      name_en,
      name_ar,
      description_en: cleanText(c.description_en, 2000),
      description_ar: cleanText(c.description_ar, 2000),
      image,
      show_on_home: categoryFlag(c.show_on_home) ? 1 : 0,
      sort_order,
    },
  };
}

function categoryProductCount(slug) {
  return db.prepare('SELECT COUNT(*) AS c FROM products WHERE category = ?').get(slug).c;
}

app.get('/api/admin/categories', requireAdmin, (req, res) => {
  res.json({ categories: listCategories(langOf(req)) });
});

app.post('/api/admin/categories', requireAdmin, (req, res) => {
  const { value, error } = validateCategory(req.body);
  if (error) return res.status(400).json({ error });
  const create = db.transaction(() => {
    const slug = uniqueCategorySlug(value.name_en);
    const info = db.prepare(`
      INSERT INTO categories(slug,name_en,name_ar,description_en,description_ar,image,show_on_home,sort_order)
      VALUES(@slug,@name_en,@name_ar,@description_en,@description_ar,@image,@show_on_home,@sort_order)
    `).run({ ...value, slug });
    return db.prepare('SELECT * FROM categories WHERE id = ?').get(info.lastInsertRowid);
  });
  const row = create();
  res.status(201).json({ category: categoryView(row, 'en', 0) });
});

app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Category not found' });
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found' });
  const { value, error } = validateCategory(req.body, existing);
  if (error) return res.status(400).json({ error });
  // Slugs are immutable so product links never change after a rename.
  db.prepare(`
    UPDATE categories SET name_en=@name_en,name_ar=@name_ar,description_en=@description_en,
    description_ar=@description_ar,image=@image,show_on_home=@show_on_home,sort_order=@sort_order
    WHERE id=@id
  `).run({ ...value, id: existing.id });
  const row = db.prepare('SELECT * FROM categories WHERE id = ?').get(existing.id);
  res.json({ category: categoryView(row, 'en', categoryProductCount(row.slug)) });
});

app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Category not found' });
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Category not found' });
  if (categoryProductCount(existing.slug) > 0) {
    return res.status(409).json({
      error: 'This category still has products. Move them before deleting it.',
      code: 'CATEGORY_IN_USE',
    });
  }
  db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  res.json({ ok: true });
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const { value, error } = validateProduct(req.body);
  if (error) return res.status(400).json({ error });
  const info = db.prepare(`
    INSERT INTO products(name_en,name_ar,description_en,description_ar,price,compare_at,category,image,images,stock,featured,latest)
    VALUES(@name_en,@name_ar,@description_en,@description_ar,@price,@compare_at,@category,@image,@images,@stock,@featured,@latest)
  `).run(value);
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ product: localizeProduct(row, 'en') });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Product not found' });
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  const { value, error } = validateProduct(req.body, existing);
  if (error) return res.status(400).json({ error });
  db.prepare(`
    UPDATE products SET name_en=@name_en,name_ar=@name_ar,description_en=@description_en,description_ar=@description_ar,
    price=@price,compare_at=@compare_at,category=@category,image=@image,images=@images,stock=@stock,featured=@featured,latest=@latest
    WHERE id=@id
  `).run({ ...value, id: existing.id });
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id);
  res.json({ product: localizeProduct(row, 'en') });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Product not found' });
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  if (!info.changes) return res.status(404).json({ error: 'Product not found' });
  res.json({ ok: true });
});

const COMMENT_FILTERS = ['all', 'reported', 'removed'];

app.get('/api/admin/comments', requireAdmin, (req, res) => {
  const filter = COMMENT_FILTERS.includes(req.query.filter) ? req.query.filter : 'all';
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const perPage = Math.min(50, Math.max(1, parseInt(req.query.perPage, 10) || 20));
  const counts = {
    all: db.prepare('SELECT COUNT(*) AS c FROM product_comments').get().c,
    reported: db.prepare(`
      SELECT COUNT(*) AS c FROM product_comments c
      WHERE c.deleted_at IS NULL AND EXISTS (
        SELECT 1 FROM comment_reports r WHERE r.comment_id = c.id AND r.status = 'open'
      )
    `).get().c,
    removed: db.prepare('SELECT COUNT(*) AS c FROM product_comments WHERE deleted_at IS NOT NULL').get().c,
  };
  let where = '';
  if (filter === 'reported') {
    where = "WHERE c.deleted_at IS NULL AND EXISTS (SELECT 1 FROM comment_reports r WHERE r.comment_id = c.id AND r.status = 'open')";
  } else if (filter === 'removed') {
    where = 'WHERE c.deleted_at IS NOT NULL';
  }
  const total = counts[filter];
  const pages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(page, pages);
  const rows = db.prepare(`
    SELECT c.*, u.name AS author_name, u.email AS author_email,
      p.name_en AS product_name_en, p.name_ar AS product_name_ar,
      d.name AS deleted_by_name
    FROM product_comments c
    JOIN users u ON u.id = c.user_id
    JOIN products p ON p.id = c.product_id
    LEFT JOIN users d ON d.id = c.deleted_by
    ${where}
    ORDER BY c.created_at DESC, c.id DESC
    LIMIT ? OFFSET ?
  `).all(perPage, (safePage - 1) * perPage);
  const reportsByComment = new Map();
  if (rows.length) {
    const marks = rows.map(() => '?').join(',');
    const reports = db.prepare(`
      SELECT r.*, u.name AS reporter_name, u.email AS reporter_email
      FROM comment_reports r JOIN users u ON u.id = r.reporter_user_id
      WHERE r.comment_id IN (${marks})
      ORDER BY r.created_at DESC, r.id DESC
    `).all(...rows.map((r) => r.id));
    for (const r of reports) {
      if (!reportsByComment.has(r.comment_id)) reportsByComment.set(r.comment_id, []);
      reportsByComment.get(r.comment_id).push({
        id: r.id,
        reporterName: r.reporter_name,
        reporterEmail: r.reporter_email,
        reason: r.reason,
        details: r.details,
        status: r.status,
        createdAt: r.created_at,
        resolvedAt: r.resolved_at || null,
      });
    }
  }
  const lang = langOf(req);
  res.json({
    comments: rows.map((r) => {
      const reports = reportsByComment.get(r.id) || [];
      return {
        id: r.id,
        productId: r.product_id,
        productName: lang === 'ar' ? r.product_name_ar : r.product_name_en,
        productNameEn: r.product_name_en,
        productNameAr: r.product_name_ar,
        userName: r.author_name,
        userEmail: r.author_email,
        text: r.body,
        createdAt: r.created_at,
        updatedAt: r.updated_at || null,
        deletedAt: r.deleted_at || null,
        deletedByName: r.deleted_by_name || null,
        reportCount: reports.filter((x) => x.status === 'open').length,
        reports,
      };
    }),
    total, page: safePage, perPage, pages,
    filter, counts,
  });
});

app.delete('/api/admin/comments/:id', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Comment not found' });
  const existing = db.prepare('SELECT * FROM product_comments WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Comment not found' });
  const remove = db.transaction(() => {
    if (!existing.deleted_at) {
      db.prepare("UPDATE product_comments SET deleted_at = datetime('now'), deleted_by = ? WHERE id = ?").run(req.user.id, id);
    }
    db.prepare("UPDATE comment_reports SET status = 'resolved', resolved_at = datetime('now') WHERE comment_id = ? AND status = 'open'").run(id);
  });
  remove();
  res.json({ ok: true });
});

app.post('/api/admin/comments/:id/dismiss-reports', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Comment not found' });
  if (!db.prepare('SELECT id FROM product_comments WHERE id = ?').get(id)) {
    return res.status(404).json({ error: 'Comment not found' });
  }
  const info = db.prepare(
    "UPDATE comment_reports SET status = 'resolved', resolved_at = datetime('now') WHERE comment_id = ? AND status = 'open'"
  ).run(id);
  res.json({ ok: true, dismissed: info.changes });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const where = req.query.status && ORDER_STATUSES.includes(req.query.status)
    ? 'WHERE status = ?' : '';
  const orders = where
    ? db.prepare(`SELECT * FROM orders ${where} ORDER BY id DESC`).all(req.query.status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  const itemStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json({ orders: orders.map((o) => ({ ...orderView(o), items: itemStmt.all(o.id) })) });
});

app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const status = String(req.body.status || '');
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });
  const existing = db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  if (WHATSAPP_REQUIRED_STATUSES.includes(status) && !existing.whatsapp_sent_at) {
    return res.status(409).json({
      error: 'WhatsApp message has not been marked as sent yet',
      code: 'WHATSAPP_NOT_SENT',
    });
  }
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(id);
  const update = db.transaction(() => {
    if (existing.status !== 'cancelled' && status === 'cancelled') {
      const restock = db.prepare('UPDATE products SET stock = stock + ?, sold = MAX(0, sold - ?) WHERE id = ?');
      items.forEach((it) => { if (it.product_id) restock.run(it.quantity, it.quantity, it.product_id); });
    } else if (existing.status === 'cancelled' && status !== 'cancelled') {
      const deduct = db.prepare('UPDATE products SET stock = stock - ?, sold = sold + ? WHERE id = ?');
      for (const it of items) {
        if (!it.product_id) continue;
        const prod = db.prepare('SELECT stock, name_en FROM products WHERE id = ?').get(it.product_id);
        if (!prod) continue;
        if (prod.stock < it.quantity) {
          const e = new Error('Not enough stock to reopen this order for: ' + prod.name_en);
          e.code = 'OUT_OF_STOCK';
          throw e;
        }
      }
      items.forEach((it) => { if (it.product_id) deduct.run(it.quantity, it.quantity, it.product_id); });
    }
    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, id);
  });
  try {
    update();
  } catch (e) {
    if (e.code === 'OUT_OF_STOCK') return res.status(409).json({ error: e.message });
    throw e;
  }
  res.json({ order: orderView(db.prepare('SELECT * FROM orders WHERE id = ?').get(id)) });
});

app.post('/api/admin/orders/:id/whatsapp-sent', requireAdmin, (req, res) => {
  const id = intId(req.params.id);
  if (!id) return res.status(404).json({ error: 'Order not found' });
  const existing = db.prepare('SELECT id, whatsapp_sent_at FROM orders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Order not found' });
  if (!existing.whatsapp_sent_at) {
    db.prepare("UPDATE orders SET whatsapp_sent_at = datetime('now') WHERE id = ? AND whatsapp_sent_at IS NULL").run(id);
  }
  res.json({ order: orderView(db.prepare('SELECT * FROM orders WHERE id = ?').get(id)) });
});

app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.json({
    whatsapp_number: getSetting('whatsapp_number', ''),
    contact_email: getSetting('contact_email', DEFAULT_CONTACT_EMAIL),
    shop_name: getSetting('shop_name', 'Abaya Store'),
  });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const number = String(req.body.whatsapp_number || '').replace(/\D/g, '');
  if (number && (number.length < 9 || number.length > 15)) {
    return res.status(400).json({ error: 'WhatsApp number must be 9-15 digits (country code + number)' });
  }
  if (req.body.contact_email !== undefined) {
    const contactEmail = cleanText(req.body.contact_email, 254);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
      return res.status(400).json({ error: 'Please enter a valid contact email' });
    }
  }
  if (req.body.shop_name !== undefined) {
    const shopName = cleanText(req.body.shop_name, 80);
    if (!shopName) return res.status(400).json({ error: 'Shop name cannot be empty' });
  }
  if (number) setSetting('whatsapp_number', number);
  if (req.body.contact_email !== undefined) setSetting('contact_email', cleanText(req.body.contact_email, 254));
  if (req.body.shop_name !== undefined) setSetting('shop_name', cleanText(req.body.shop_name, 80));
  res.json({
    whatsapp_number: getSetting('whatsapp_number', ''),
    contact_email: getSetting('contact_email', DEFAULT_CONTACT_EMAIL),
    shop_name: getSetting('shop_name', 'Abaya Store'),
  });
});

app.get('/api/admin/offer', requireAdmin, (req, res) => {
  res.json({ offer: offerSettings() });
});

app.put('/api/admin/offer', requireAdmin, (req, res) => {
  const { value, error } = validateOffer(req.body, offerSettings());
  if (error) return res.status(400).json({ error });
  const save = db.transaction(() => {
    setSetting('offer_enabled', value.enabled ? '1' : '0');
    ['image', 'link', 'kicker_en', 'kicker_ar', 'title_en', 'title_ar', 'desc_en', 'desc_ar', 'cta_en', 'cta_ar', 'alt_en', 'alt_ar']
      .forEach((key) => setSetting('offer_' + key, value[key]));
  });
  save();
  res.json({ offer: offerSettings() });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  if (req.path.startsWith('/api')) {
    if (status >= 500) return res.status(status).json({ error: 'Server error' });
    const message = err.type === 'entity.parse.failed' ? 'Invalid JSON' : (err.message || 'Bad request');
    return res.status(status).json({ error: message });
  }
  res.status(status).send(status >= 500 ? 'Server error' : 'Bad request');
});

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Abaya Store running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
