const path = require('path');
const express = require('express');
const { db, getSetting, seedProducts, seedAdmin } = require('./db');
seedProducts();
seedAdmin();

const app = express();
const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Static assets only (never expose data/, server files, or the database)
app.use('/css', express.static(path.join(ROOT, 'css')));
app.use('/js', express.static(path.join(ROOT, 'js')));
app.use('/images', express.static(path.join(ROOT, 'images')));

// Pages
const pages = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/product.html': 'product.html',
  '/product-details.html': 'product-details.html',
  '/cart.html': 'cart.html',
  '/checkout.html': 'checkout.html',
  '/account.html': 'account.html',
  '/admin.html': 'admin.html',
  '/about.html': 'about.html',
  '/contact.html': 'contact.html',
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
  rating: 'p.rating DESC, p.reviews DESC',
  popularity: 'p.sold DESC, p.reviews DESC',
  sale: '(p.compare_at IS NULL) ASC, (p.compare_at - p.price) DESC',
  newest: 'p.id DESC',
  name: 'p.name_en ASC',
};

function localizeProduct(row, lang) {
  const ar = lang === 'ar';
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
    rating: row.rating,
    reviews: row.reviews,
    category: row.category,
    image: row.image,
    stock: row.stock,
    sold: row.sold,
    featured: !!row.featured,
    latest: !!row.latest,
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
  res.json({
    products: rows.map((r) => localizeProduct(r, lang)),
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
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(parseInt(req.params.id, 10));
  if (!row) return res.status(404).json({ error: 'Product not found' });
  const related = db
    .prepare('SELECT * FROM products WHERE category = ? AND id != ? ORDER BY sold DESC LIMIT 4')
    .all(row.category, row.id);
  const fallback = db
    .prepare('SELECT * FROM products WHERE id != ? ORDER BY sold DESC LIMIT 4')
    .all(row.id);
  res.json({
    product: localizeProduct(row, langOf(req)),
    related: (related.length >= 4 ? related : fallback).slice(0, 4).map((r) => localizeProduct(r, langOf(req))),
  });
});

app.get('/api/categories', (req, res) => {
  const rows = db
    .prepare('SELECT category, COUNT(*) AS count FROM products GROUP BY category ORDER BY category')
    .all();
  res.json({ categories: rows });
});

app.get('/api/settings', (req, res) => {
  res.json({
    whatsapp_number: (getSetting('whatsapp_number', '') || '').replace(/\D/g, ''),
    whatsapp_placeholder: true,
    shop_name: getSetting('shop_name', 'Abaya Store'),
    currency: 'YER',
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Abaya Store running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
