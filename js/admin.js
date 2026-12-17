// Admin panel: products CRUD, orders with status, settings (WhatsApp number).
(function () {
  var STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
  var CATS = ['classic', 'embroidered', 'belted', 'wrap'];
  var TABS = ['products', 'orders', 'settings'];
  var root = null;
  var ready = false;
  var activeTab = 'products';
  var orderFilter = '';

  function msg(text, ok) {
    var el = document.getElementById('admin-msg');
    if (!el) return;
    el.textContent = text || '';
    el.className = ok ? 'form-success' : 'form-error';
  }
  function fmtDate(v) {
    var d = new Date(String(v).replace(' ', 'T') + 'Z');
    if (isNaN(d)) return v;
    var loc = I18N.getLang() === 'ar' ? 'ar-YE-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }

  function setActiveTab(tab) {
    activeTab = TABS.indexOf(tab) >= 0 ? tab : 'products';
    msg('');
    root.querySelectorAll('.admin-tab').forEach(function (b) {
      var on = b.getAttribute('data-tab') === activeTab;
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.tabIndex = on ? 0 : -1;
    });
    TABS.forEach(function (t) {
      var panel = document.getElementById('tab-' + t);
      if (panel) panel.hidden = t !== activeTab;
    });
  }

  function renderTabs() {
    root.innerHTML =
      '<p class="form-error" id="admin-msg" role="status" aria-live="polite"></p>' +
      '<div class="admin-tabs" role="tablist" aria-label="' + Store.esc(I18N.t('admin_title')) + '">' +
        '<button type="button" role="tab" id="admin-tab-products" class="admin-tab" data-tab="products" aria-controls="tab-products">' + I18N.t('admin_products') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-orders" class="admin-tab" data-tab="orders" aria-controls="tab-orders">' + I18N.t('admin_orders') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-settings" class="admin-tab" data-tab="settings" aria-controls="tab-settings">' + I18N.t('admin_settings') + '</button>' +
      '</div>' +
      '<section id="tab-products" role="tabpanel" aria-labelledby="admin-tab-products"></section>' +
      '<section id="tab-orders" role="tabpanel" aria-labelledby="admin-tab-orders"></section>' +
      '<section id="tab-settings" role="tabpanel" aria-labelledby="admin-tab-settings"></section>';
    root.querySelectorAll('.admin-tab').forEach(function (btn, idx) {
      btn.addEventListener('click', function () { setActiveTab(btn.getAttribute('data-tab')); });
      btn.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        var dir = e.key === 'ArrowRight' ? 1 : -1;
        var next = root.querySelectorAll('.admin-tab')[(idx + dir + TABS.length) % TABS.length];
        setActiveTab(next.getAttribute('data-tab'));
        next.focus();
      });
    });
    setActiveTab(activeTab);
    loadProducts();
    loadOrders();
    loadSettings();
  }

  // ---- products ----
  function productForm(p) {
    p = p || {};
    var catOpts = CATS.map(function (c) {
      return '<option value="' + c + '"' + (p.category === c ? ' selected' : '') + '>' + I18N.t('cat_' + c) + '</option>';
    }).join('');
    return '<form id="product-form" class="admin-form">' +
      '<input type="hidden" name="id" value="' + (p.id || '') + '">' +
      '<label for="pf-name-en">' + I18N.t('admin_name_en') + '</label><input id="pf-name-en" name="name_en" required value="' + Store.esc(p.name_en || '') + '">' +
      '<label for="pf-name-ar">' + I18N.t('admin_name_ar') + '</label><input id="pf-name-ar" name="name_ar" dir="rtl" required value="' + Store.esc(p.name_ar || '') + '">' +
      '<label for="pf-desc-en">' + I18N.t('admin_desc_en') + '</label><textarea id="pf-desc-en" name="description_en" rows="2">' + Store.esc(p.description_en || '') + '</textarea>' +
      '<label for="pf-desc-ar">' + I18N.t('admin_desc_ar') + '</label><textarea id="pf-desc-ar" name="description_ar" dir="rtl" rows="2">' + Store.esc(p.description_ar || '') + '</textarea>' +
      '<label for="pf-price">' + I18N.t('admin_price_yer') + '</label><input id="pf-price" name="price" type="number" min="1" step="1" required value="' + (p.price || '') + '">' +
      '<label for="pf-compare">' + I18N.t('admin_compare_at') + '</label><input id="pf-compare" name="compare_at" type="number" min="1" step="1" value="' + (p.compareAt || '') + '">' +
      '<label for="pf-rating">' + I18N.t('admin_rating') + '</label><input id="pf-rating" name="rating" type="number" min="0" max="5" step="0.5" value="' + (p.rating != null ? p.rating : 4) + '">' +
      '<label for="pf-reviews">' + I18N.t('admin_reviews') + '</label><input id="pf-reviews" name="reviews" type="number" min="0" step="1" value="' + (p.reviews || 0) + '">' +
      '<label for="pf-category">' + I18N.t('admin_category_label') + '</label><select id="pf-category" name="category">' + catOpts + '</select>' +
      '<label for="pf-image">' + I18N.t('admin_image_url') + '</label><input id="pf-image" name="image" required value="' + Store.esc(p.image || '') + '">' +
      '<label for="pf-upload">' + I18N.t('admin_upload_image') + '</label><input id="pf-upload" type="file" accept="image/jpeg,image/png,image/gif,image/webp">' +
      '<label for="pf-stock">' + I18N.t('admin_stock_label') + '</label><input id="pf-stock" name="stock" type="number" min="0" step="1" required value="' + (p.stock != null ? p.stock : 10) + '">' +
      '<label class="check-label"><input type="checkbox" name="featured" ' + (p.featured ? 'checked' : '') + '> ' + I18N.t('admin_featured_label') + '</label>' +
      '<label class="check-label"><input type="checkbox" name="latest" ' + (p.latest ? 'checked' : '') + '> ' + I18N.t('admin_latest_label') + '</label>' +
      '<div><button type="submit" class="btn">' + I18N.t('admin_save') + '</button> ' +
      '<button type="button" class="btn btn-secondary" id="cancel-edit">' + I18N.t('admin_cancel') + '</button></div>' +
      '</form>';
  }

  function loadProducts(editProduct) {
    var box = document.getElementById('tab-products');
    if (!box) return;
    Store.api('/api/products?perPage=48&lang=en').then(function (data) {
      var rows = data.products.map(function (p) {
        return '<tr><td>' + p.id + '</td><td>' + Store.esc(p.name_en) + '<br><span dir="rtl">' + Store.esc(p.name_ar) + '</span></td>' +
          '<td>' + I18N.formatPrice(p.price) + '</td><td>' + p.stock + '</td>' +
          '<td>' + I18N.t('cat_' + p.category) + (p.featured ? ' ★' : '') + (p.latest ? ' ◆' : '') + '</td>' +
          '<td><button type="button" class="btn btn-small edit-product" data-id="' + p.id + '">' + I18N.t('admin_edit') + '</button> ' +
          '<button type="button" class="btn btn-small btn-danger delete-product" data-id="' + p.id + '" data-name="' + Store.esc(p.name_en) + '">' + I18N.t('admin_delete') + '</button></td></tr>';
      }).join('');
      box.innerHTML =
        '<div class="admin-toolbar"><button type="button" class="btn" id="new-product-btn">' + I18N.t('admin_add_product') + '</button></div>' +
        '<div id="product-form-wrap">' + (editProduct ? productForm(editProduct) : '') + '</div>' +
        (data.products.length
          ? '<div class="table-scroll"><table><thead><tr><th scope="col">ID</th><th scope="col">' + I18N.t('admin_products') + '</th><th scope="col">' + I18N.t('admin_price_yer') + '</th><th scope="col">' + I18N.t('admin_stock_label') + '</th><th scope="col">' + I18N.t('admin_category_label') + '</th><th scope="col">' + I18N.t('admin_actions') + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
          : '<p class="no-results">' + I18N.t('admin_no_products') + '</p>');
      wireProductForm();
      box.querySelectorAll('.edit-product').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var p = data.products.find(function (x) { return x.id === parseInt(btn.getAttribute('data-id'), 10); });
          msg('');
          loadProducts(p);
        });
      });
      box.querySelectorAll('.delete-product').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-name');
          if (!confirm(I18N.t('admin_confirm_delete', { name: name }))) return;
          Store.api('/api/admin/products/' + btn.getAttribute('data-id'), { method: 'DELETE' })
            .then(function () { msg(I18N.t('admin_deleted'), true); loadProducts(); })
            .catch(function (e) { msg(e.message); });
        });
      });
      var newBtn = document.getElementById('new-product-btn');
      if (newBtn) newBtn.addEventListener('click', function () { msg(''); loadProducts({}); });
      if (editProduct) {
        var first = document.getElementById('pf-name-en');
        if (first) first.focus();
      }
    }).catch(function (e) { box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>'; });
  }

  function wireProductForm() {
    var cancel = document.getElementById('cancel-edit');
    if (cancel) cancel.addEventListener('click', function () { msg(''); loadProducts(); });
    var upload = document.getElementById('pf-upload');
    if (upload) upload.addEventListener('change', function () {
      if (!upload.files[0]) return;
      var fd = new FormData();
      fd.append('image', upload.files[0]);
      msg(I18N.t('admin_uploading'), true);
      fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          if (res.ok && res.d.image) {
            document.getElementById('pf-image').value = res.d.image;
            msg('');
          } else {
            msg(res.d.error || I18N.t('error_generic'));
          }
          upload.value = '';
        })
        .catch(function () { msg(I18N.t('error_generic')); upload.value = ''; });
    });
    var form = document.getElementById('product-form');
    if (!form) return;
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = {};
      new FormData(form).forEach(function (v, k) { body[k] = v; });
      body.featured = !!form.querySelector('[name="featured"]').checked;
      body.latest = !!form.querySelector('[name="latest"]').checked;
      var id = body.id;
      delete body.id;
      var req = id
        ? Store.api('/api/admin/products/' + id, { method: 'PUT', body: body })
        : Store.api('/api/admin/products', { method: 'POST', body: body });
      req.then(function () { msg(I18N.t('admin_saved'), true); loadProducts(); })
         .catch(function (err) { msg(err.message); });
    });
  }

  // ---- orders ----
  function loadOrders() {
    var box = document.getElementById('tab-orders');
    if (!box) return;
    var url = '/api/admin/orders' + (orderFilter ? '?status=' + encodeURIComponent(orderFilter) : '');
    Store.api(url).then(function (data) {
      var filterOpts = '<option value="">' + I18N.t('admin_all_statuses') + '</option>' + STATUSES.map(function (s) {
        return '<option value="' + s + '"' + (orderFilter === s ? ' selected' : '') + '>' + I18N.t('status_' + s) + '</option>';
      }).join('');
      var filterHtml = '<div class="admin-toolbar admin-filter">' +
        '<label for="order-status-filter">' + I18N.t('admin_filter_status') + '</label>' +
        '<select id="order-status-filter">' + filterOpts + '</select></div>';
      var listHtml;
      if (!data.orders.length) {
        listHtml = '<p class="no-results">' + I18N.t('admin_no_orders') + '</p>';
      } else {
        listHtml = data.orders.map(function (o) {
          var ar = I18N.getLang() === 'ar';
          var items = o.items.map(function (i) {
            return Store.esc(ar ? i.name_ar : i.name_en) + ' (' + Store.esc(i.size) + ') ×' + i.quantity;
          }).join('<br>');
          var opts = STATUSES.map(function (s) {
            return '<option value="' + s + '"' + (s === o.status ? ' selected' : '') + '>' + I18N.t('status_' + s) + '</option>';
          }).join('');
          return '<div class="order-card admin-order">' +
            '<strong>#' + o.id + '</strong> — ' + Store.esc(o.customer_name) + ' (' + Store.esc(o.phone) + ')<br>' +
            Store.esc(o.governorate) + (o.city ? ' / ' + Store.esc(o.city) : '') + ' — ' + Store.esc(o.address) + '<br>' +
            (o.notes ? '<span class="admin-note"><strong>' + I18N.t('admin_notes') + ':</strong> ' + Store.esc(o.notes) + '</span><br>' : '') +
            items + '<br><strong>' + I18N.formatPrice(o.subtotal) + '</strong> &middot; ' + fmtDate(o.created_at) +
            '<br><label>' + I18N.t('admin_status') + ' <select class="order-status" data-id="' + o.id + '">' + opts + '</select></label></div>';
        }).join('');
      }
      box.innerHTML = filterHtml + listHtml;
      var filterSel = document.getElementById('order-status-filter');
      if (filterSel) filterSel.addEventListener('change', function () {
        orderFilter = filterSel.value;
        loadOrders();
      });
      box.querySelectorAll('.order-status').forEach(function (sel) {
        sel.addEventListener('change', function () {
          Store.api('/api/admin/orders/' + sel.getAttribute('data-id'), { method: 'PATCH', body: { status: sel.value } })
            .then(function () { msg(I18N.t('admin_saved'), true); })
            .catch(function (e) { msg(e.message); loadOrders(); });
        });
      });
    }).catch(function (e) { if (box) box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>'; });
  }

  // ---- settings ----
  function loadSettings() {
    var box = document.getElementById('tab-settings');
    if (!box) return;
    Store.api('/api/admin/settings').then(function (s) {
      box.innerHTML =
        '<form id="settings-form" class="admin-form">' +
          '<label for="set-whatsapp">' + I18N.t('whatsapp_number_label') + '</label>' +
          '<input id="set-whatsapp" name="whatsapp_number" inputmode="tel" value="' + Store.esc(s.whatsapp_number) + '">' +
          '<label for="set-shop">' + I18N.t('shop_name') + '</label>' +
          '<input id="set-shop" name="shop_name" value="' + Store.esc(s.shop_name) + '">' +
          '<button type="submit" class="btn">' + I18N.t('save_settings') + '</button>' +
        '</form>';
      box.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var body = {};
        new FormData(e.target).forEach(function (v, k) { body[k] = v; });
        Store.api('/api/admin/settings', { method: 'PUT', body: body })
          .then(function () { msg(I18N.t('admin_saved'), true); })
          .catch(function (err) { msg(err.message); });
      });
    }).catch(function (e) { if (box) box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>'; });
  }

  function init() {
    root = document.getElementById('admin-content');
    if (!root) return;
    Store.api('/api/auth/me').then(function (data) {
      if (!data.user) { location.href = 'account.html'; return; }
      if (data.user.role !== 'admin') {
        root.innerHTML = '<p class="no-results">' + I18N.t('admin_forbidden') + '</p>';
        return;
      }
      ready = true;
      renderTabs();
    }).catch(function () { location.href = 'account.html'; });
  }

  document.addEventListener('DOMContentLoaded', init);
  document.addEventListener('langchange', function () {
    if (ready) init();
  });
})();
