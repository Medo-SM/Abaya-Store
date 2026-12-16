const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const fs = require('fs');
const { db, getSetting, setSetting, seedProducts, seedAdmin } = require('./db');
seedProducts();
seedAdmin();

const app = express();
const ROOT = __dirname;
const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '127.0.0.1';

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// --- cookies, guest identity, sessions -------------------------------------
function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
function setCookie(res, name, value, maxAgeSec) {
  res.append('Set-Cookie',
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}`);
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
    whatsapp_placeholder: ((getSetting('whatsapp_number', '') || '').replace(/\D/g, '') === '967700000000'),
    shop_name: getSetting('shop_name', 'Abaya Store'),
    currency: 'YER',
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
  const items = rows.map((r) => {
    const p = localizeProduct(r, lang);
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
  const productId = parseInt(req.body.productId, 10);
  const size = String(req.body.size || 'M').toUpperCase();
  const quantity = parseInt(req.body.quantity, 10);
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
  const item = db.prepare(
    'SELECT ci.*, p.stock FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.id=? AND ci.owner_type=? AND ci.owner_id=?'
  ).get(parseInt(req.params.id, 10), owner.type, owner.id);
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
  const info = db.prepare(
    'DELETE FROM cart_items WHERE id=? AND owner_type=? AND owner_id=?'
  ).run(parseInt(req.params.id, 10), owner.type, owner.id);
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

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const phone = String(req.body.phone || '').trim();
  if (name.length < 2) return res.status(400).json({ error: 'Please enter your name' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'An account with this email already exists' });
  const info = db.prepare(
    'INSERT INTO users(name,email,phone,password_hash) VALUES(?,?,?,?)'
  ).run(name, email, phone, bcrypt.hashSync(password, 10));
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  startSession(req, res, user);
  mergeGuestCart(req);
  res.json({ user: publicUser(user), cart: cartPayload(req) });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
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
  res.append('Set-Cookie', 'as_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
  req.user = null;
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => res.json({ user: publicUser(req.user) }));

app.get('/api/orders/mine', requireAuth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const itemStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json({
    orders: orders.map((o) => ({ ...o, items: itemStmt.all(o.id) })),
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
  const name = String(req.body.name || '').trim();
  const phoneRaw = String(req.body.phone || '').trim();
  const phone = phoneRaw.replace(/[\s-]/g, '');
  const governorate = String(req.body.governorate || '').trim();
  const city = String(req.body.city || '').trim();
  const address = String(req.body.address || '').trim();
  const notes = String(req.body.notes || '').trim();

  if (name.length < 2) return res.status(400).json({ error: locale === 'ar' ? 'يرجى إدخال الاسم الكامل' : 'Please enter your full name' });
  if (!/^\+?\d{9,15}$/.test(phone)) return res.status(400).json({ error: locale === 'ar' ? 'يرجى إدخال رقم هاتف صحيح' : 'Please enter a valid phone number' });
  if (!governorate) return res.status(400).json({ error: locale === 'ar' ? 'يرجى اختيار المحافظة' : 'Please select your governorate' });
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
  let orderId;
  const create = db.transaction(() => {
    const info = db.prepare(`
      INSERT INTO orders(user_id,customer_name,phone,governorate,city,address,notes,subtotal,locale)
      VALUES(?,?,?,?,?,?,?,?,?)
    `).run(
      req.user ? req.user.id : null, name, phoneRaw, governorate, city, address, notes,
      cart.subtotal, locale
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
  create();

  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(orderId);
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const gov = locale === 'ar' ? (GOVERNORATES_AR[governorate] || governorate) : governorate;
  const curr = locale === 'ar' ? 'ر.ي.' : 'YER';
  const lines = locale === 'ar'
    ? [
        `طلب جديد #${orderId} - متجر العبايات`,
        `الاسم: ${name}`,
        `الهاتف: ${phoneRaw}`,
        `المحافظة: ${gov}`,
        city ? `المدينة: ${city}` : null,
        `العنوان: ${address}`,
        notes ? `ملاحظات: ${notes}` : null,
        '',
        'المنتجات:',
        ...items.map((i) => `- ${i.name_ar} (${i.size}) ×${i.quantity} = ${fmt(i.price * i.quantity)} ${curr}`),
        '',
        `المجموع الفرعي: ${fmt(cart.subtotal)} ${curr}`,
        'رسوم التوصيل: يتم تأكيدها في هذه المحادثة',
        'الدفع: عند الاستلام',
      ].filter(Boolean)
    : [
        `New Order #${orderId} - Abaya Store`,
        `Name: ${name}`,
        `Phone: ${phoneRaw}`,
        `Governorate: ${gov}`,
        city ? `City: ${city}` : null,
        `Address: ${address}`,
        notes ? `Notes: ${notes}` : null,
        '',
        'Items:',
        ...items.map((i) => `- ${i.name_en} (${i.size}) x${i.quantity} = ${fmt(i.price * i.quantity)} ${curr}`),
        '',
        `Subtotal: ${fmt(cart.subtotal)} ${curr}`,
        'Delivery fee: to be confirmed in this chat',
        'Payment: Cash on Delivery',
      ].filter(Boolean);

  const whatsappNumber = (getSetting('whatsapp_number', '') || '').replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;
  res.status(201).json({ order: { ...order, items }, whatsappUrl, whatsappNumber });
});

// --- admin ------------------------------------------------------------------
const CATEGORIES = ['classic', 'embroidered', 'belted', 'wrap'];
const ORDER_STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
const uploadDir = path.join(__dirname, 'images', 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (req, file, cb) => {
      const safe = file.originalname.replace(/[^a-zA-Z0-9.-]/g, '-').toLowerCase();
      cb(null, Date.now() + '-' + safe);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Please upload an image file'));
  },
});

function validateProduct(body, existing) {
  const p = { ...(existing || {}), ...body };
  const name_en = String(p.name_en || '').trim();
  const name_ar = String(p.name_ar || '').trim();
  const price = parseInt(p.price, 10);
  const compareAt = p.compare_at === '' || p.compare_at == null ? null : parseInt(p.compare_at, 10);
  const rating = parseFloat(p.rating);
  const stock = parseInt(p.stock, 10);
  const image = String(p.image || '').trim();
  if (name_en.length < 2 || name_ar.length < 2) return { error: 'Both English and Arabic names are required' };
  if (!Number.isInteger(price) || price <= 0) return { error: 'Price must be a positive amount in YER' };
  if (compareAt != null && (!Number.isInteger(compareAt) || compareAt <= 0)) return { error: 'Compare-at price must be a positive amount' };
  if (Number.isNaN(rating) || rating < 0 || rating > 5) return { error: 'Rating must be between 0 and 5' };
  if (!Number.isInteger(stock) || stock < 0) return { error: 'Stock must be 0 or more' };
  if (!CATEGORIES.includes(p.category)) return { error: 'Invalid category' };
  if (!image || image.includes('..')) return { error: 'A valid product image is required' };
  return {
    value: {
      name_en, name_ar,
      description_en: String(p.description_en || ''),
      description_ar: String(p.description_ar || ''),
      price, compare_at: compareAt, rating,
      reviews: parseInt(p.reviews, 10) || 0,
      category: p.category, image, stock,
      featured: p.featured ? 1 : 0, latest: p.latest ? 1 : 0,
    },
  };
}

app.post('/api/admin/upload', requireAdmin, upload.single('image'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Please choose an image to upload' });
  res.json({ image: 'images/uploads/' + req.file.filename });
});
app.use('/api/admin', (err, req, res, next) => {
  if (err) return res.status(400).json({ error: err.message });
  next();
});

app.post('/api/admin/products', requireAdmin, (req, res) => {
  const { value, error } = validateProduct(req.body);
  if (error) return res.status(400).json({ error });
  const info = db.prepare(`
    INSERT INTO products(name_en,name_ar,description_en,description_ar,price,compare_at,rating,reviews,category,image,stock,featured,latest)
    VALUES(@name_en,@name_ar,@description_en,@description_ar,@price,@compare_at,@rating,@reviews,@category,@image,@stock,@featured,@latest)
  `).run(value);
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid);
  res.status(201).json({ product: localizeProduct(row, 'en') });
});

app.put('/api/admin/products/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(parseInt(req.params.id, 10));
  if (!existing) return res.status(404).json({ error: 'Product not found' });
  const { value, error } = validateProduct(req.body, existing);
  if (error) return res.status(400).json({ error });
  db.prepare(`
    UPDATE products SET name_en=@name_en,name_ar=@name_ar,description_en=@description_en,description_ar=@description_ar,
    price=@price,compare_at=@compare_at,rating=@rating,reviews=@reviews,category=@category,image=@image,stock=@stock,featured=@featured,latest=@latest
    WHERE id=@id
  `).run({ ...value, id: existing.id });
  const row = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.id);
  res.json({ product: localizeProduct(row, 'en') });
});

app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(parseInt(req.params.id, 10));
  if (!info.changes) return res.status(404).json({ error: 'Product not found' });
  res.json({ ok: true });
});

app.get('/api/admin/orders', requireAdmin, (req, res) => {
  const where = req.query.status && ORDER_STATUSES.includes(req.query.status)
    ? 'WHERE status = ?' : '';
  const orders = where
    ? db.prepare(`SELECT * FROM orders ${where} ORDER BY id DESC`).all(req.query.status)
    : db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  const itemStmt = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json({ orders: orders.map((o) => ({ ...o, items: itemStmt.all(o.id) })) });
});

app.patch('/api/admin/orders/:id', requireAdmin, (req, res) => {
  const status = String(req.body.status || '');
  if (!ORDER_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  const info = db.prepare('UPDATE orders SET status = ? WHERE id = ?')
    .run(status, parseInt(req.params.id, 10));
  if (!info.changes) return res.status(404).json({ error: 'Order not found' });
  res.json({ order: db.prepare('SELECT * FROM orders WHERE id = ?').get(parseInt(req.params.id, 10)) });
});

app.get('/api/admin/settings', requireAdmin, (req, res) => {
  res.json({
    whatsapp_number: getSetting('whatsapp_number', ''),
    shop_name: getSetting('shop_name', 'Abaya Store'),
  });
});

app.put('/api/admin/settings', requireAdmin, (req, res) => {
  const number = String(req.body.whatsapp_number || '').replace(/\D/g, '');
  if (number && (number.length < 9 || number.length > 15)) {
    return res.status(400).json({ error: 'WhatsApp number must be 9-15 digits (country code + number)' });
  }
  if (number) setSetting('whatsapp_number', number);
  if (req.body.shop_name) setSetting('shop_name', String(req.body.shop_name).trim());
  res.json({
    whatsapp_number: getSetting('whatsapp_number', ''),
    shop_name: getSetting('shop_name', 'Abaya Store'),
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Abaya Store running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
