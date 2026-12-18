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
  stock INTEGER NOT NULL DEFAULT 0,
  featured INTEGER NOT NULL DEFAULT 0,
  latest INTEGER NOT NULL DEFAULT 0,
  sold INTEGER NOT NULL DEFAULT 0,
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
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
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
setSetting('shop_name', getSetting('shop_name', 'Abaya Store'));

// Seed products from data/products.json when the table is empty
function seedProducts() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM products').get().c;
  if (count > 0) return 0;
  const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'products.json'), 'utf8'));
  const insert = db.prepare(`
    INSERT INTO products(id,name_en,name_ar,description_en,description_ar,price,compare_at,category,image,stock,featured,latest,sold)
    VALUES(@id,@name_en,@name_ar,@description_en,@description_ar,@price,@compare_at,@category,@image,@stock,@featured,@latest,@sold)
  `);
  const tx = db.transaction((rows) => rows.forEach((r) => insert.run(r)));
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

module.exports = { db, getSetting, setSetting, seedProducts, seedAdmin, dbPath };
