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
    el.className = 'form-error admin-msg' + (text && ok ? ' form-success' : '');
  }
  function fmtDate(v) {
    var d = new Date(String(v).replace(' ', 'T') + 'Z');
    if (isNaN(d)) return v;
    var loc = I18N.getLang() === 'ar' ? 'ar-YE-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
  }
  function statusPill(status) {
    return '<span class="order-status status-' + Store.esc(status) + '">' + I18N.t('status_' + status) + '</span>';
  }
  function panelHead(titleKey, subKey, extra) {
    return '<div class="admin-panel-head">' +
      '<div class="admin-panel-heading">' +
        '<h2 class="panel-title">' + I18N.t(titleKey) + '</h2>' +
        '<p class="admin-panel-sub">' + I18N.t(subKey) + '</p>' +
      '</div>' + (extra || '') + '</div>';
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
      '<p class="form-error admin-msg" id="admin-msg" role="status" aria-live="polite"></p>' +
      '<div class="admin-tabs" role="tablist" aria-label="' + Store.esc(I18N.t('admin_title')) + '">' +
        '<button type="button" role="tab" id="admin-tab-products" class="admin-tab" data-tab="products" aria-controls="tab-products">' + I18N.t('admin_products') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-orders" class="admin-tab" data-tab="orders" aria-controls="tab-orders">' + I18N.t('admin_orders') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-settings" class="admin-tab" data-tab="settings" aria-controls="tab-settings">' + I18N.t('admin_settings') + '</button>' +
      '</div>' +
      '<div class="admin-panels">' +
        '<section id="tab-products" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-products"></section>' +
        '<section id="tab-orders" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-orders" hidden></section>' +
        '<section id="tab-settings" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-settings" hidden></section>' +
      '</div>';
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
  function field(id, labelKey, control) {
    return '<div class="form-field"><label for="' + id + '">' + I18N.t(labelKey) + '</label>' + control + '</div>';
  }

  function productForm(p) {
    p = p || {};
    var editing = !!p.id;
    var catOpts = CATS.map(function (c) {
      return '<option value="' + c + '"' + (p.category === c ? ' selected' : '') + '>' + I18N.t('cat_' + c) + '</option>';
    }).join('');
    return '<form id="product-form" class="admin-form admin-form-card">' +
      '<input type="hidden" name="id" value="' + (p.id || '') + '">' +
      '<h3 class="panel-title admin-form-title">' + I18N.t(editing ? 'admin_edit_product' : 'admin_add_product') + '</h3>' +
      '<div class="form-row">' +
        field('pf-name-en', 'admin_name_en', '<input id="pf-name-en" name="name_en" required value="' + Store.esc(p.name_en || '') + '">') +
        field('pf-name-ar', 'admin_name_ar', '<input id="pf-name-ar" name="name_ar" dir="rtl" lang="ar" required value="' + Store.esc(p.name_ar || '') + '">') +
      '</div>' +
      '<div class="form-row">' +
        field('pf-desc-en', 'admin_desc_en', '<textarea id="pf-desc-en" name="description_en" rows="2">' + Store.esc(p.description_en || '') + '</textarea>') +
        field('pf-desc-ar', 'admin_desc_ar', '<textarea id="pf-desc-ar" name="description_ar" dir="rtl" lang="ar" rows="2">' + Store.esc(p.description_ar || '') + '</textarea>') +
      '</div>' +
      '<div class="form-row form-row--3">' +
        field('pf-price', 'admin_price_yer', '<input id="pf-price" name="price" type="number" min="1" step="1" required value="' + (p.price || '') + '">') +
        field('pf-compare', 'admin_compare_at', '<input id="pf-compare" name="compare_at" type="number" min="1" step="1" value="' + (p.compareAt || '') + '">') +
        field('pf-stock', 'admin_stock_label', '<input id="pf-stock" name="stock" type="number" min="0" step="1" required value="' + (p.stock != null ? p.stock : 10) + '">') +
      '</div>' +
      '<div class="form-row form-row--3">' +
        field('pf-rating', 'admin_rating', '<input id="pf-rating" name="rating" type="number" min="0" max="5" step="0.5" value="' + (p.rating != null ? p.rating : 4) + '">') +
        field('pf-reviews', 'admin_reviews', '<input id="pf-reviews" name="reviews" type="number" min="0" step="1" value="' + (p.reviews || 0) + '">') +
        field('pf-category', 'admin_category_label', '<select id="pf-category" name="category">' + catOpts + '</select>') +
      '</div>' +
      '<div class="form-row">' +
        field('pf-image', 'admin_image_url', '<input id="pf-image" name="image" required value="' + Store.esc(p.image || '') + '">') +
        field('pf-upload', 'admin_upload_image', '<input id="pf-upload" type="file" accept="image/jpeg,image/png,image/gif,image/webp">') +
      '</div>' +
      '<div class="admin-checks">' +
        '<label class="check-label" for="pf-featured"><input id="pf-featured" type="checkbox" name="featured" ' + (p.featured ? 'checked' : '') + '><span>' + I18N.t('admin_featured_label') + '</span></label>' +
        '<label class="check-label" for="pf-latest"><input id="pf-latest" type="checkbox" name="latest" ' + (p.latest ? 'checked' : '') + '><span>' + I18N.t('admin_latest_label') + '</span></label>' +
      '</div>' +
      '<div class="admin-form-actions">' +
        '<button type="submit" class="btn">' + I18N.t('admin_save') + '</button>' +
        '<button type="button" class="btn btn-secondary" id="cancel-edit">' + I18N.t('admin_cancel') + '</button>' +
      '</div>' +
      '</form>';
  }

  function loadProducts(editProduct) {
    var box = document.getElementById('tab-products');
    if (!box) return;
    Store.api('/api/products?perPage=48&lang=en').then(function (data) {
      var rows = data.products.map(function (p) {
        var flags = '';
        if (p.featured) flags += '<span class="admin-flag">' + I18N.t('admin_featured_label') + '</span>';
        if (p.latest) flags += '<span class="admin-flag admin-flag--alt">' + I18N.t('admin_latest_label') + '</span>';
        var compare = (p.compareAt && p.compareAt > p.price)
          ? '<span class="admin-compare">' + I18N.formatPrice(p.compareAt) + '</span>' : '';
        var stockClass = p.stock <= 0 ? ' admin-stock--out' : (p.stock <= 3 ? ' admin-stock--low' : '');
        var stockLabel = p.stock <= 0 ? I18N.t('out_of_stock') : String(p.stock);
        return '<tr>' +
          '<td class="admin-id">#' + p.id + '</td>' +
          '<td><div class="admin-product">' +
            '<img class="admin-thumb" src="' + Store.esc(p.image) + '" alt="" width="44" height="55" loading="lazy" decoding="async">' +
            '<div class="admin-product-copy">' +
              '<span class="admin-product-name">' + Store.esc(p.name_en) + '</span>' +
              '<span class="admin-product-ar" dir="rtl" lang="ar">' + Store.esc(p.name_ar) + '</span>' +
              (flags ? '<span class="admin-flags">' + flags + '</span>' : '') +
            '</div></div></td>' +
          '<td class="admin-price">' + I18N.formatPrice(p.price) + compare + '</td>' +
          '<td><span class="admin-stock' + stockClass + '">' + Store.esc(stockLabel) + '</span></td>' +
          '<td>' + I18N.t('cat_' + p.category) + '</td>' +
          '<td class="admin-actions-cell">' +
            '<button type="button" class="btn btn-small btn-secondary edit-product" data-id="' + p.id + '" aria-label="' + Store.esc(I18N.t('admin_edit') + ' — ' + p.name_en) + '">' + I18N.t('admin_edit') + '</button>' +
            '<button type="button" class="btn btn-small btn-danger delete-product" data-id="' + p.id + '" data-name="' + Store.esc(p.name_en) + '" aria-label="' + Store.esc(I18N.t('admin_delete') + ' — ' + p.name_en) + '">' + I18N.t('admin_delete') + '</button>' +
          '</td></tr>';
      }).join('');
      box.innerHTML =
        panelHead('admin_products', 'admin_products_desc',
          '<div class="admin-panel-actions">' +
            '<span class="admin-count">' + Store.esc(I18N.t('admin_products_count', { n: data.products.length })) + '</span>' +
            '<button type="button" class="btn" id="new-product-btn"><span aria-hidden="true">+</span> ' + I18N.t('admin_add_product') + '</button>' +
          '</div>') +
        '<div id="product-form-wrap">' + (editProduct ? productForm(editProduct) : '') + '</div>' +
        (data.products.length
          ? '<div class="admin-card"><div class="table-scroll"><table class="admin-table">' +
              '<caption class="sr-only">' + I18N.t('admin_products') + '</caption>' +
              '<thead><tr><th scope="col">ID</th><th scope="col">' + I18N.t('admin_products') + '</th><th scope="col">' + I18N.t('admin_price_yer') + '</th><th scope="col">' + I18N.t('admin_stock_label') + '</th><th scope="col">' + I18N.t('admin_category_label') + '</th><th scope="col">' + I18N.t('admin_actions') + '</th></tr></thead>' +
              '<tbody>' + rows + '</tbody></table></div></div>'
          : '<div class="empty-state"><p>' + I18N.t('admin_no_products') + '</p></div>');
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
      var submit = form.querySelector('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
      var req = id
        ? Store.api('/api/admin/products/' + id, { method: 'PUT', body: body })
        : Store.api('/api/admin/products', { method: 'POST', body: body });
      req.then(function () {
        msg(I18N.t('admin_saved'), true);
        loadProducts();
      }).catch(function (err) {
        msg(err.message);
        if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
      });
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
      var filterHtml = '<div class="admin-filter">' +
        '<label for="order-status-filter">' + I18N.t('admin_filter_status') + '</label>' +
        '<select id="order-status-filter">' + filterOpts + '</select></div>';
      var listHtml;
      if (!data.orders.length) {
        listHtml = '<div class="empty-state"><h2>' + I18N.t('admin_no_orders') + '</h2></div>';
      } else {
        listHtml = '<div class="admin-orders">' + data.orders.map(function (o) {
          var ar = I18N.getLang() === 'ar';
          var items = o.items.map(function (i) {
            var name = ar ? i.name_ar : i.name_en;
            return '<li>' +
              '<span class="admin-item-name">' + Store.esc(name) + ' <span class="admin-item-meta">(' + Store.esc(i.size) + ') ×' + i.quantity + '</span></span>' +
              '<span class="admin-item-price">' + I18N.formatPrice(i.price * i.quantity) + '</span>' +
            '</li>';
          }).join('');
          var opts = STATUSES.map(function (s) {
            return '<option value="' + s + '"' + (s === o.status ? ' selected' : '') + '>' + I18N.t('status_' + s) + '</option>';
          }).join('');
          return '<article class="admin-order" data-order-id="' + o.id + '">' +
            '<div class="admin-order-head">' +
              '<div class="admin-order-title"><strong>#' + o.id + '</strong>' + statusPill(o.status) + '</div>' +
              '<time class="admin-order-date">' + Store.esc(fmtDate(o.created_at)) + '</time>' +
            '</div>' +
            '<div class="admin-order-meta">' +
              '<div class="admin-order-block">' +
                '<h3>' + I18N.t('admin_customer') + '</h3>' +
                '<p><strong>' + Store.esc(o.customer_name) + '</strong><br>' + Store.esc(o.phone) + '</p>' +
              '</div>' +
              '<div class="admin-order-block">' +
                '<h3>' + I18N.t('admin_delivery') + '</h3>' +
                '<p>' + Store.esc(o.governorate) + (o.city ? ' / ' + Store.esc(o.city) : '') + '<br>' + Store.esc(o.address) + '</p>' +
              '</div>' +
            '</div>' +
            (o.notes ? '<p class="admin-order-notes"><strong>' + I18N.t('admin_notes') + ':</strong> ' + Store.esc(o.notes) + '</p>' : '') +
            '<ul class="admin-order-items">' + items + '</ul>' +
            '<div class="admin-order-foot">' +
              '<div class="admin-order-total"><span>' + I18N.t('admin_total') + '</span><strong>' + I18N.formatPrice(o.subtotal) + '</strong></div>' +
              '<label class="admin-status-control">' + I18N.t('admin_status') +
                ' <select class="order-status-select" data-id="' + o.id + '">' + opts + '</select>' +
              '</label>' +
            '</div>' +
          '</article>';
        }).join('') + '</div>';
      }
      box.innerHTML = panelHead('admin_orders', 'admin_orders_desc',
        '<div class="admin-panel-actions">' +
          '<span class="admin-count">' + Store.esc(I18N.t('admin_orders_count', { n: data.orders.length })) + '</span>' +
          filterHtml +
        '</div>') + listHtml;
      var filterSel = document.getElementById('order-status-filter');
      if (filterSel) filterSel.addEventListener('change', function () {
        orderFilter = filterSel.value;
        loadOrders();
      });
      box.querySelectorAll('.order-status-select').forEach(function (sel) {
        sel.addEventListener('change', function () {
          sel.disabled = true;
          Store.api('/api/admin/orders/' + sel.getAttribute('data-id'), { method: 'PATCH', body: { status: sel.value } })
            .then(function () {
              sel.disabled = false;
              var card = sel.closest('.admin-order');
              var pill = card ? card.querySelector('.order-status') : null;
              if (pill) {
                pill.className = 'order-status status-' + sel.value;
                pill.textContent = I18N.t('status_' + sel.value);
              }
              msg(I18N.t('admin_saved'), true);
            })
            .catch(function (e) {
              sel.disabled = false;
              msg(e.message);
              loadOrders();
            });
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
        panelHead('admin_settings', 'admin_settings_desc') +
        '<form id="settings-form" class="admin-form admin-form-card admin-settings-card">' +
          field('set-whatsapp', 'whatsapp_number_label', '<input id="set-whatsapp" name="whatsapp_number" inputmode="tel" value="' + Store.esc(s.whatsapp_number) + '">') +
          field('set-shop', 'shop_name', '<input id="set-shop" name="shop_name" value="' + Store.esc(s.shop_name) + '">') +
          '<div class="admin-form-actions">' +
            '<button type="submit" class="btn">' + I18N.t('save_settings') + '</button>' +
          '</div>' +
        '</form>';
      box.querySelector('form').addEventListener('submit', function (e) {
        e.preventDefault();
        var body = {};
        new FormData(e.target).forEach(function (v, k) { body[k] = v; });
        var submit = e.target.querySelector('button[type="submit"]');
        if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
        Store.api('/api/admin/settings', { method: 'PUT', body: body })
          .then(function () {
            if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
            msg(I18N.t('admin_saved'), true);
          })
          .catch(function (err) {
            if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
            msg(err.message);
          });
      });
    }).catch(function (e) { if (box) box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>'; });
  }

  function init() {
    root = document.getElementById('admin-content');
    if (!root) return;
    Store.api('/api/auth/me').then(function (data) {
      if (!data.user) { location.href = 'account.html'; return; }
      if (data.user.role !== 'admin') {
        root.innerHTML = '<div class="empty-state"><h2>' + I18N.t('admin_title') + '</h2><p>' + I18N.t('admin_forbidden') + '</p><a class="btn btn-secondary" href="account.html">' + I18N.t('nav_account') + '</a></div>';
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
