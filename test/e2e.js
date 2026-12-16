// End-to-end smoke test: boots the server on a fresh temp database and
// exercises the full shop flow (catalogue -> auth -> cart -> COD order -> admin).
// Run with: npm test
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'abaya-test-'));
const dbPath = path.join(tmpDir, 'test.db');

let passed = 0;
function check(name, cond, extra) {
  if (!cond) throw new Error(`FAIL: ${name}${extra ? ' — ' + extra : ''}`);
  passed += 1;
  console.log(`  ok ${passed}. ${name}`);
}

class Jar {
  constructor() { this.map = new Map(); }
  async fetch(urlPath, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (this.map.size) headers.cookie = [...this.map.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(BASE + urlPath, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    (res.headers.getSetCookie ? res.headers.getSetCookie() : []).forEach((c) => {
      const pair = c.split(';')[0];
      const i = pair.indexOf('=');
      if (i > 0) this.map.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }
}

async function waitForServer(child) {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch (e) { /* not up yet */ }
    if (child.exitCode !== null) throw new Error('server exited early with code ' + child.exitCode);
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('server did not start in time');
}

(async () => {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DB_PATH: dbPath, PORT: String(PORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'testadmin123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  child.stdout.on('data', (d) => { serverLog += d; });
  child.stderr.on('data', (d) => { serverLog += d; });

  try {
    await waitForServer(child);
    const guest = new Jar();
    const user = new Jar();
    const admin = new Jar();

    // --- catalogue ---
    let r = await guest.fetch('/api/products?perPage=48');
    check('catalogue has 8 products', r.data.total === 8, JSON.stringify(r.data.total));
    r = await guest.fetch('/api/products?featured=1&perPage=48');
    check('4 featured products', r.data.total === 4);
    r = await guest.fetch('/api/products?latest=1&perPage=48');
    check('4 latest products', r.data.total === 4);
    r = await guest.fetch('/api/products?sort=price-asc&perPage=1');
    check('price-asc starts at 25,000 YER', r.data.products[0].price === 25000);
    r = await guest.fetch('/api/products?lang=ar&perPage=1');
    check('arabic product name returned', /[\u0600-\u06FF]/.test(r.data.products[0].name), r.data.products[0].name);
    r = await guest.fetch('/api/products/999');
    check('missing product is 404', r.status === 404);
    const home = await (await fetch(BASE + '/')).text();
    check('home page renders product containers', home.includes('featured-products') && home.includes('latest-products'));
    for (const page of ['/product.html', '/about.html', '/contact.html', '/account.html', '/cart.html', '/checkout.html']) {
      const res = await fetch(BASE + page);
      check(`page ${page} serves 200`, res.status === 200);
    }

    // --- guest cart + register merges it ---
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 1, size: 'M', quantity: 2 } });
    check('guest adds to cart (subtotal 68,000)', r.data.subtotal === 68000, JSON.stringify(r.data.subtotal));
    r = await guest.fetch('/api/cart', { method: 'POST', body: { productId: 1, size: 'M', quantity: 0 } });
    check('quantity 0 rejected', r.status === 400);
    r = await guest.fetch('/api/cart/count');
    check('cart count persisted for guest', r.data.count === 2);
    r = await user.fetch('/api/auth/register', { method: 'POST', body: { name: 'E2E User', email: 'e2e@example.com', password: 'secret123' } });
    // register with the *guest* jar to prove merge: use guest jar for login instead
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Second User', email: 'merge@example.com', password: 'secret123' } });
    check('register succeeds', r.status === 200 && r.data.user && r.data.user.role === 'customer', JSON.stringify(r.data));
    check('guest cart merged on register', r.data.cart && r.data.cart.count === 2, JSON.stringify(r.data.cart));
    r = await guest.fetch('/api/auth/register', { method: 'POST', body: { name: 'Dup', email: 'merge@example.com', password: 'secret123' } });
    check('duplicate email rejected with 409', r.status === 409);
    r = await guest.fetch('/api/auth/login', { method: 'POST', body: { email: 'merge@example.com', password: 'wrong-password' } });
    check('wrong password rejected with 401', r.status === 401);

    // --- COD order ---
    const before = (await guest.fetch('/api/products/1')).data.product.stock;
    r = await guest.fetch('/api/orders', {
      method: 'POST',
      body: { name: 'E2E User', phone: '770123456', governorate: 'Aden', city: 'Crater', address: 'Street 1, Building 2', locale: 'en', subtotal: 1 },
    });
    check('order placed with server-side subtotal 68,000', r.status === 201 && r.data.order.subtotal === 68000, JSON.stringify(r.data));
    check('WhatsApp URL contains order', r.data.whatsappUrl && r.data.whatsappUrl.includes('wa.me/') && decodeURIComponent(r.data.whatsappUrl).includes(`#${r.data.order.id}`));
    const after = (await guest.fetch('/api/products/1')).data.product.stock;
    check('stock decremented by order', after === before - 2, `${before} -> ${after}`);
    r = await guest.fetch('/api/cart/count');
    check('cart cleared after order', r.data.count === 0);
    r = await guest.fetch('/api/orders', { method: 'POST', body: { name: 'X Y', phone: '12', governorate: 'Aden', address: 'Some street address' } });
    check('invalid phone rejected', r.status === 400);

    // --- admin ---
    r = await admin.fetch('/api/admin/orders');
    check('anonymous admin API rejected (401)', r.status === 401);
    r = await admin.fetch('/api/auth/login', { method: 'POST', body: { email: 'admin@abayastore.local', password: 'testadmin123' } });
    check('admin login works', r.status === 200 && r.data.user.role === 'admin');
    r = await admin.fetch('/api/admin/orders');
    check('admin sees the order', r.data.orders && r.data.orders.length === 1 && r.data.orders[0].subtotal === 68000);
    const orderId = r.data.orders[0].id;
    r = await admin.fetch(`/api/admin/orders/${orderId}`, { method: 'PATCH', body: { status: 'confirmed' } });
    check('admin updates order status', r.data.order && r.data.order.status === 'confirmed');
    r = await admin.fetch('/api/admin/settings', { method: 'PUT', body: { whatsapp_number: '967770111222' } });
    check('admin sets WhatsApp number', r.data.whatsapp_number === '967770111222');
    r = await guest.fetch('/api/settings');
    check('public settings reflect new number, no longer placeholder', r.data.whatsapp_number === '967770111222' && r.data.whatsapp_placeholder === false, JSON.stringify(r.data));

    console.log(`\nAll ${passed} checks passed.`);
  } catch (e) {
    console.error('\n' + e.message);
    console.error('--- server log ---\n' + serverLog);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
})();
