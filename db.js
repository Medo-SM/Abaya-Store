const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const ROOT = __dirname;
const dbPath = process.env.DB_PATH
  ? path.isAbsolute(process.env.DB_PATH)
    ? process.env.DB_PATH
    : path.join(ROOT, process.env.DB_PATH)
  : path.join(ROOT, 'data', 'shop.db');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

const db = new Database(dbPath);
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  phone TEXT DEFAULT '',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  description_ar TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  compare_at INTEGER,
  category TEXT NOT NULL DEFAULT 'classic',
  image TEXT NOT NULL,
  images TEXT NOT NULL DEFAULT '[]',
  stock INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  latest INTEGER NOT NULL DEFAULT 0,
  sold INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  description_en TEXT NOT NULL DEFAULT '',
  description_ar TEXT NOT NULL DEFAULT '',
  image TEXT NOT NULL DEFAULT '',
  show_on_home INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS cart_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL,
  owner_id TEXT NOT NULL,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  size TEXT NOT NULL DEFAULT 'M',
  quantity INTEGER NOT NULL DEFAULT 1,
  UNIQUE(owner_type, owner_id, product_id, size)
);
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(user_id, product_id)
);
CREATE TABLE IF NOT EXISTS product_comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT,
  deleted_at TEXT,
  deleted_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_comments_active
  ON product_comments(product_id, user_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_product_comments_product
  ON product_comments(product_id, deleted_at);
CREATE TABLE IF NOT EXISTS comment_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  comment_id INTEGER NOT NULL REFERENCES product_comments(id) ON DELETE CASCADE,
  reporter_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  UNIQUE(comment_id, reporter_user_id)
);
CREATE INDEX IF NOT EXISTS idx_comment_reports_comment
  ON comment_reports(comment_id, status);
CREATE TABLE IF NOT EXISTS oauth_accounts (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY(provider, subject)
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  governorate TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  subtotal INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  locale TEXT NOT NULL DEFAULT 'en',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  whatsapp_sent_at TEXT,
  order_token_hash TEXT
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL,
  size TEXT NOT NULL DEFAULT 'M',
  quantity INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cart_owner ON cart_items(owner_type, owner_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_categories_order ON categories(sort_order, id);
CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_oauth_user ON oauth_accounts(user_id);
`);

// Remove legacy product rating columns from databases created before ratings were dropped.
(function migrateRemoveProductRatings() {
  const cols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
  ['rating', 'reviews'].forEach((col) => {
    if (cols.includes(col)) db.exec(`ALTER TABLE products DROP COLUMN ${col}`);
  });
})();

// Product photo galleries: `image` stays the cover/first photo for cards, cart
// and orders, while `images` holds the full JSON array of photo paths.
(function migrateProductImages() {
  const cols = db.prepare('PRAGMA table_info(products)').all().map((c) => c.name);
  if (!cols.includes('images')) {
    db.exec("ALTER TABLE products ADD COLUMN images TEXT NOT NULL DEFAULT '[]'");
  }
  const rows = db.prepare("SELECT id, image FROM products WHERE images IS NULL OR images = '' OR images = '[]'").all();
  const update = db.prepare('UPDATE products SET images = ? WHERE id = ?');
  const tx = db.transaction((items) => items.forEach((r) => update.run(JSON.stringify([r.image]), r.id)));
  tx(rows);
})();

// Track WhatsApp confirmation before an order can be confirmed or fulfilled.
(function migrateOrderWhatsapp() {
  const cols = db.prepare('PRAGMA table_info(orders)').all().map((c) => c.name);
  if (!cols.includes('whatsapp_sent_at')) db.exec('ALTER TABLE orders ADD COLUMN whatsapp_sent_at TEXT');
  if (!cols.includes('order_token_hash')) db.exec('ALTER TABLE orders ADD COLUMN order_token_hash TEXT');
  // Orders already confirmed or fulfilled before this feature remain editable.
  db.prepare(`
    UPDATE orders SET whatsapp_sent_at = COALESCE(created_at, datetime('now'))
    WHERE whatsapp_sent_at IS NULL AND status IN ('confirmed','shipped','delivered')
  `).run();
})();

function getSetting(key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}
function setSetting(key, value) {
  db.prepare(
    'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value'
  ).run(key, String(value));
}

// Defaults (WhatsApp number is a placeholder, editable in admin settings)
setSetting('whatsapp_number', getSetting('whatsapp_number', process.env.WHATSAPP_NUMBER || '967700000000'));
setSetting('contact_email', getSetting('contact_email', 'admin@abayastore.local'));
setSetting('shop_name', getSetting('shop_name', 'Abaya Store'));

// Homepage offer defaults. Individual settings let existing databases pick up
// the offer content without overwriting anything an admin has already edited.
const DEFAULT_OFFER = {
  offer_enabled: '1',
  offer_image: 'images/exclusive2.png',
  offer_link: 'product-details.html?id=8',
  offer_kicker_en: 'Exclusively on Abaya Store',
  offer_kicker_ar: 'متوفر حصرياً في متجر العبايات',
  offer_title_en: 'Goldenia Hairpin',
  offer_title_ar: 'دبوس شعر جولدنيا',
  offer_desc_en: 'A sculpted gold-tone hairpin with a floral filigree head, made to finish an updo for evenings and celebrations.',
  offer_desc_ar: 'دبوس شعر ذهبي منحوت برأس مزخرف بتفاصيل زهرية، يضيف لمسة أنيقة لتسريحة الشعر في المناسبات والأمسيات.',
  offer_cta_en: 'View the hairpin',
  offer_cta_ar: 'شاهدي الدبوس',
  offer_alt_en: 'Goldenia gold-tone hairpin with a floral filigree head',
  offer_alt_ar: 'دبوس شعر جولدنيا الذهبي برأس مزخرف بتفاصيل زهرية',
};
Object.keys(DEFAULT_OFFER).forEach((key) => {
  if (getSetting(key, null) === null) setSetting(key, DEFAULT_OFFER[key]);
});

// Seed the initial editable categories once. A settings marker keeps already
// migrated databases from resurrecting categories an admin later deletes.
const DEFAULT_CATEGORIES = [
  {
    slug: 'embroidered', name_en: 'Embroidered', name_ar: 'مطرّزة',
    description_en: 'Hand-stitched detail', description_ar: 'تفاصيل مطرّزة يدوياً',
    image: 'images/Category/category-1.jpeg', show_on_home: 1, sort_order: 1,
  },
  {
    slug: 'classic', name_en: 'Classic', name_ar: 'كلاسيك',
    description_en: 'Timeless black abayas', description_ar: 'عبايات سوداء خالدة',
    image: 'images/Category/category-2.jpeg', show_on_home: 1, sort_order: 2,
  },
  {
    slug: 'belted', name_en: 'Belted', name_ar: 'بحزام',
    description_en: 'Softly cinched waist', description_ar: 'خصر محزوم بنعومة',
    image: 'images/Category/category-3.jpeg', show_on_home: 1, sort_order: 3,
  },
  {
    slug: 'wrap', name_en: 'Wrap', name_ar: 'ملفوفة',
    description_en: 'Easy layered draping', description_ar: 'لفّ سهل متعدد الطبقات',
    image: 'images/Category/category-1.jpeg', show_on_home: 0, sort_order: 4,
  },
];

function seedCategories() {
  if (getSetting('categories_seeded', null) === '1') return 0;
  const insert = db.prepare(`
    INSERT OR IGNORE INTO categories(slug,name_en,name_ar,description_en,description_ar,image,show_on_home,sort_order)
    VALUES(@slug,@name_en,@name_ar,@description_en,@description_ar,@image,@show_on_home,@sort_order)
  `);
  const seed = db.transaction(() => {
    DEFAULT_CATEGORIES.forEach((row) => insert.run(row));
    setSetting('categories_seeded', '1');
  });
  seed();
  return DEFAULT_CATEGORIES.length;
}

// Seed products from data/products.json when the table is empty
function seedProducts() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  if (count > 0) return 0;
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8'));
  const insert = db.prepare(`
    INSERT INTO products(id,name_en,name_ar,description_en,description_ar,price,compare_at,category,image,images,stock,featured,latest,sold)
    VALUES(@id,@name_en,@name_ar,@description_en,@description_ar,@price,@compare_at,@category,@image,@images,@stock,@featured,@latest,@sold)
  `);
  const tx = db.transaction((rows) => rows.forEach((r) => insert.run({
    ...r,
    images: JSON.stringify(Array.isArray(r.images) && r.images.length ? r.images : [r.image]),
  })));
  tx(seed);
  return seed.length;
}

// Seed the first admin account when no admin exists
function seedAdmin() {
  const existing = db.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").get();
  if (existing) return false;
  const email = process.env.ADMIN_EMAIL || 'admin@abayastore.local';
  const password = process.env.ADMIN_PASSWORD || 'admin123';
  const name = process.env.ADMIN_NAME || 'Store Admin';
  db.prepare(
    "INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')"
  ).run(name, email, bcrypt.hashSync(password, 12));
  return true;
}

module.exports = {
  db, getSetting, setSetting, seedCategories, seedProducts, seedAdmin, dbPath,
  DEFAULT_OFFER, DEFAULT_CATEGORIES,
};
