const path = require('path');
const express = require('express');
const { seedProducts, seedAdmin } = require('./db');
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

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (require.main === module) {
  app.listen(PORT, HOST, () => {
    console.log(`Abaya Store running at http://${HOST}:${PORT}`);
  });
}

module.exports = app;
