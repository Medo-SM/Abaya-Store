// Admin panel: products CRUD, orders with status, homepage offer, settings.
(function () {
  var STATUSES = ['new', 'confirmed', 'shipped', 'delivered', 'cancelled'];
  var WA_LOCKED = ['confirmed', 'shipped', 'delivered'];
  var TABS = ['products', 'categories', 'orders', 'comments', 'offer', 'settings'];
  var root = null;
  var ready = false;
  var activeTab = 'products';
  var orderFilter = '';
  var commentFilter = 'reported';
  var commentPage = 1;
  var categoriesCache = [];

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
        '<button type="button" role="tab" id="admin-tab-categories" class="admin-tab" data-tab="categories" aria-controls="tab-categories">' + I18N.t('admin_categories') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-orders" class="admin-tab" data-tab="orders" aria-controls="tab-orders">' + I18N.t('admin_orders') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-comments" class="admin-tab" data-tab="comments" aria-controls="tab-comments">' + I18N.t('admin_comments') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-offer" class="admin-tab" data-tab="offer" aria-controls="tab-offer">' + I18N.t('admin_offer') + '</button>' +
        '<button type="button" role="tab" id="admin-tab-settings" class="admin-tab" data-tab="settings" aria-controls="tab-settings">' + I18N.t('admin_settings') + '</button>' +
      '</div>' +
      '<div class="admin-panels">' +
        '<section id="tab-products" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-products"></section>' +
        '<section id="tab-categories" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-categories" hidden></section>' +
        '<section id="tab-orders" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-orders" hidden></section>' +
        '<section id="tab-comments" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-comments" hidden></section>' +
        '<section id="tab-offer" class="admin-panel" role="tabpanel" aria-labelledby="admin-tab-offer" hidden></section>' +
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
    loadCategories();
    loadOrders();
    loadComments();
    loadOffer();
    loadSettings();
  }

  // ---- products ----
  function field(id, labelKey, control) {
    return '<div class="form-field"><label for="' + id + '">' + I18N.t(labelKey) + '</label>' + control + '</div>';
  }

  var MAX_PRODUCT_IMAGES = 8;

  function productImages(p) {
    if (Array.isArray(p.images) && p.images.length) return p.images.slice();
    return p.image ? [p.image] : [];
  }

  function imageItemHtml(src, index) {
    return '<div class="admin-image-item' + (index === 0 ? ' is-cover' : '') + '" data-src="' + Store.esc(src) + '">' +
      '<img class="admin-image-preview" src="' + Store.esc(src) + '" alt="" width="72" height="90" loading="lazy" decoding="async">' +
      '<div class="admin-image-meta">' +
        (index === 0
          ? '<span class="admin-image-cover">' + I18N.t('admin_cover_badge') + '</span>'
          : '<button type="button" class="btn btn-small btn-secondary admin-image-cover-btn">' + I18N.t('admin_make_cover') + '</button>') +
        '<button type="button" class="btn btn-small btn-danger admin-image-remove">' + I18N.t('admin_remove_image') + '</button>' +
      '</div>' +
    '</div>';
  }

  function imageListHtml(images) {
    if (!images.length) return '<p class="admin-images-empty">' + I18N.t('admin_no_images') + '</p>';
    return images.map(imageItemHtml).join('');
  }

  function listImages(listEl) {
    if (!listEl) return [];
    return Array.prototype.map.call(listEl.querySelectorAll('.admin-image-item'), function (el) {
      return el.getAttribute('data-src') || '';
    }).filter(Boolean);
  }

  function productForm(p) {
    p = p || {};
    var editing = !!p.id;
    var initialImages = productImages(p);
    var lang = I18N.getLang();
    var catOpts = categoriesCache.map(function (c) {
      var label = lang === 'ar' ? c.name_ar : c.name_en;
      return '<option value="' + Store.esc(c.slug) + '"' + (p.category === c.slug ? ' selected' : '') + '>' + Store.esc(label) + '</option>';
    }).join('');
    if (p.category && !categoriesCache.some(function (c) { return c.slug === p.category; })) {
      catOpts += '<option value="' + Store.esc(p.category) + '" selected>' + Store.esc(p.categoryName || p.category) + '</option>';
    }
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
      '<div class="form-row">' +
        field('pf-category', 'admin_category_label', '<select id="pf-category" name="category">' + catOpts + '</select>') +
      '</div>' +
      '<div class="form-row">' +
        field('pf-image', 'admin_cover_image', '<input id="pf-image" name="image" required value="' + Store.esc(initialImages[0] || '') + '">') +
        field('pf-upload', 'admin_upload_images', '<input id="pf-upload" type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp">') +
      '</div>' +
      '<div class="form-field">' +
        '<span class="admin-images-label" id="pf-images-label">' + I18N.t('admin_images_label') + '</span>' +
        '<div class="admin-image-list" id="pf-image-list" role="group" aria-labelledby="pf-images-label">' + imageListHtml(initialImages) + '</div>' +
        '<p class="admin-image-hint">' + I18N.t('admin_images_hint', { n: MAX_PRODUCT_IMAGES }) + '</p>' +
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
    Promise.all([
      Store.api('/api/products?perPage=48&lang=' + I18N.getLang()),
      Store.api('/api/admin/categories?lang=' + I18N.getLang()),
    ]).then(function (results) {
      var data = results[0];
      categoriesCache = results[1].categories || [];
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
          '<td>' + Store.esc(p.categoryName || p.category) + '</td>' +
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
    var cover = document.getElementById('pf-image');
    var listEl = document.getElementById('pf-image-list');
    var upload = document.getElementById('pf-upload');

    function renderImages(images) {
      if (listEl) listEl.innerHTML = imageListHtml(images);
      if (cover) cover.value = images[0] || '';
    }

    if (listEl) {
      listEl.addEventListener('click', function (e) {
        var target = e.target;
        var item = target.closest ? target.closest('.admin-image-item') : null;
        if (!item) return;
        if (target.closest('.admin-image-remove')) {
          var removeSrc = item.getAttribute('data-src');
          renderImages(listImages(listEl).filter(function (src) { return src !== removeSrc; }));
          msg('');
        } else if (target.closest('.admin-image-cover-btn')) {
          var coverSrc = item.getAttribute('data-src');
          renderImages([coverSrc].concat(listImages(listEl).filter(function (src) { return src !== coverSrc; })));
          msg('');
        }
      });
    }
    if (cover) cover.addEventListener('change', function () {
      var value = cover.value.trim();
      if (!value) {
        if (listEl) renderImages(listImages(listEl));
        return;
      }
      var others = listImages(listEl).filter(function (src) { return src !== value; });
      if (listEl) listEl.innerHTML = imageListHtml([value].concat(others));
      cover.value = value;
    });
    if (upload) upload.addEventListener('change', function () {
      var files = Array.prototype.slice.call(upload.files || []);
      if (!files.length) return;
      if (listImages(listEl).length + files.length > MAX_PRODUCT_IMAGES) {
        msg(I18N.t('admin_images_max', { n: MAX_PRODUCT_IMAGES }));
        upload.value = '';
        return;
      }
      var fd = new FormData();
      files.forEach(function (file) { fd.append('image', file); });
      msg(I18N.t('admin_uploading'), true);
      fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          var urls = Array.isArray(res.d.images) && res.d.images.length
            ? res.d.images
            : (res.d.image ? [res.d.image] : []);
          if (res.ok && urls.length) {
            renderImages(listImages(listEl).concat(urls));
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
      var images = listImages(listEl);
      var coverUrl = (body.image || '').trim();
      if (coverUrl) {
        images = [coverUrl].concat(images.filter(function (src) { return src !== coverUrl; }));
      }
      if (images.length) body.images = images;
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

  // ---- categories ----
  function categoryForm(c) {
    c = c || {};
    var editing = !!c.id;
    var slugInfo = editing
      ? '<p class="admin-category-note"><strong>' + I18N.t('admin_slug_label') + ':</strong> <code>' + Store.esc(c.slug) + '</code> — ' + I18N.t('admin_slug_hint') + '</p>'
      : '<p class="admin-category-note">' + I18N.t('admin_slug_hint') + '</p>';
    return '<form id="category-form" class="admin-form admin-form-card" novalidate>' +
      '<h3 class="panel-title admin-form-title">' + I18N.t(editing ? 'admin_edit_category' : 'admin_add_category') + '</h3>' +
      '<div class="form-row">' +
        field('cf-name-en', 'admin_name_en', '<input id="cf-name-en" name="name_en" required value="' + Store.esc(c.name_en || '') + '">') +
        field('cf-name-ar', 'admin_name_ar', '<input id="cf-name-ar" name="name_ar" dir="rtl" lang="ar" required value="' + Store.esc(c.name_ar || '') + '">') +
      '</div>' +
      '<div class="form-row">' +
        field('cf-desc-en', 'admin_desc_en', '<textarea id="cf-desc-en" name="description_en" rows="2">' + Store.esc(c.description_en || '') + '</textarea>') +
        field('cf-desc-ar', 'admin_desc_ar', '<textarea id="cf-desc-ar" name="description_ar" dir="rtl" lang="ar" rows="2">' + Store.esc(c.description_ar || '') + '</textarea>') +
      '</div>' +
      '<div class="form-row">' +
        field('cf-image', 'admin_category_image', '<input id="cf-image" name="image" required value="' + Store.esc(c.image || '') + '">') +
        field('cf-upload', 'admin_upload_image', '<input id="cf-upload" type="file" accept="image/jpeg,image/png,image/gif,image/webp">') +
      '</div>' +
      '<div class="form-field admin-category-preview-field">' +
        '<img class="admin-category-preview" id="cf-preview" alt="" width="96" height="96"' +
          (c.image ? ' src="' + Store.esc(c.image) + '"' : ' hidden') + '>' +
      '</div>' +
      '<div class="form-row">' +
        field('cf-sort', 'admin_sort_order', '<input id="cf-sort" name="sort_order" type="number" min="0" step="1" value="' + Store.esc(c.sortOrder != null ? c.sortOrder : 0) + '">') +
      '</div>' +
      slugInfo +
      '<div class="admin-checks">' +
        '<label class="check-label" for="cf-home"><input id="cf-home" type="checkbox" name="show_on_home"' + (c.showOnHome ? ' checked' : '') + '><span>' + I18N.t('admin_show_on_home') + '</span></label>' +
      '</div>' +
      '<div class="admin-form-actions">' +
        '<button type="submit" class="btn">' + I18N.t('admin_save') + '</button>' +
        '<button type="button" class="btn btn-secondary" id="category-cancel">' + I18N.t('admin_cancel') + '</button>' +
      '</div>' +
    '</form>';
  }

  function wireCategoryForm() {
    var form = document.getElementById('category-form');
    if (!form) return;
    var cancel = document.getElementById('category-cancel');
    if (cancel) cancel.addEventListener('click', function () { msg(''); loadCategories(); });

    var imageInput = document.getElementById('cf-image');
    var preview = document.getElementById('cf-preview');
    var upload = document.getElementById('cf-upload');

    function syncPreview() {
      if (!preview || !imageInput) return;
      var value = imageInput.value.trim();
      if (value) {
        preview.src = value;
        preview.hidden = false;
      } else {
        preview.removeAttribute('src');
        preview.hidden = true;
      }
    }
    if (imageInput) imageInput.addEventListener('input', syncPreview);
    if (upload) upload.addEventListener('change', function () {
      if (!upload.files[0]) return;
      var fd = new FormData();
      fd.append('image', upload.files[0]);
      msg(I18N.t('admin_uploading'), true);
      fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
        .then(function (res) {
          var url = res.d.image || (Array.isArray(res.d.images) && res.d.images[0]) || '';
          if (res.ok && url) {
            if (imageInput) imageInput.value = url;
            syncPreview();
            msg('');
          } else {
            msg(res.d.error || I18N.t('error_generic'));
          }
          upload.value = '';
        })
        .catch(function () { msg(I18N.t('error_generic')); upload.value = ''; });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var body = {
        name_en: form.elements.name_en.value.trim(),
        name_ar: form.elements.name_ar.value.trim(),
        description_en: form.elements.description_en.value.trim(),
        description_ar: form.elements.description_ar.value.trim(),
        image: form.elements.image.value.trim(),
        sort_order: form.elements.sort_order.value.trim(),
        show_on_home: !!form.querySelector('[name="show_on_home"]').checked,
      };
      var editingId = form.getAttribute('data-id');
      var submit = form.querySelector('button[type="submit"]');
      if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
      var req = editingId
        ? Store.api('/api/admin/categories/' + editingId, { method: 'PUT', body: body })
        : Store.api('/api/admin/categories', { method: 'POST', body: body });
      req.then(function () {
        msg(I18N.t('admin_saved'), true);
        loadCategories();
        loadProducts();
      }).catch(function (err) {
        msg(err.message);
        if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
      });
    });
  }

  function loadCategories(editCategory) {
    var box = document.getElementById('tab-categories');
    if (!box) return;
    Store.api('/api/admin/categories?lang=' + I18N.getLang()).then(function (data) {
      var cats = data.categories || [];
      categoriesCache = cats;
      var rows = cats.map(function (c) {
        var isAr = I18N.getLang() === 'ar';
        var displayName = isAr ? c.name_ar : c.name_en;
        var thumb = c.image
          ? '<img class="admin-category-thumb" src="' + Store.esc(c.image) + '" alt="" width="56" height="56" loading="lazy" decoding="async">'
          : '';
        return '<tr>' +
          '<td>' + thumb + '</td>' +
          '<td><span class="admin-product-name">' + Store.esc(c.name_en) + '</span></td>' +
          '<td><span class="admin-product-ar" dir="rtl" lang="ar">' + Store.esc(c.name_ar) + '</span></td>' +
          '<td><code class="admin-category-slug">' + Store.esc(c.slug) + '</code></td>' +
          '<td>' + Store.esc(c.sortOrder) + '</td>' +
          '<td>' + I18N.t(c.showOnHome ? 'admin_yes' : 'admin_no') + '</td>' +
          '<td>' + Store.esc(c.count) + '</td>' +
          '<td class="admin-actions-cell">' +
            '<button type="button" class="btn btn-small btn-secondary edit-category" data-id="' + c.id + '" aria-label="' + Store.esc(I18N.t('admin_edit') + ' — ' + displayName) + '">' + I18N.t('admin_edit') + '</button>' +
            '<button type="button" class="btn btn-small btn-danger delete-category" data-id="' + c.id + '" data-name="' + Store.esc(displayName) + '" aria-label="' + Store.esc(I18N.t('admin_delete') + ' — ' + displayName) + '">' + I18N.t('admin_delete') + '</button>' +
          '</td></tr>';
      }).join('');
      var formHtml = editCategory ? categoryForm(editCategory) : '';
      box.innerHTML =
        panelHead('admin_categories', 'admin_categories_desc',
          '<div class="admin-panel-actions">' +
            '<span class="admin-count">' + Store.esc(I18N.t('admin_categories_count', { n: cats.length })) + '</span>' +
            '<button type="button" class="btn" id="new-category-btn"><span aria-hidden="true">+</span> ' + I18N.t('admin_add_category') + '</button>' +
          '</div>') +
        '<div id="category-form-wrap">' + formHtml + '</div>' +
        (cats.length
          ? '<div class="admin-card"><div class="table-scroll"><table class="admin-table">' +
              '<caption class="sr-only">' + I18N.t('admin_categories') + '</caption>' +
              '<thead><tr>' +
                '<th scope="col">' + I18N.t('admin_category_image') + '</th>' +
                '<th scope="col">' + I18N.t('admin_name_en') + '</th>' +
                '<th scope="col">' + I18N.t('admin_name_ar') + '</th>' +
                '<th scope="col">' + I18N.t('admin_slug_label') + '</th>' +
                '<th scope="col">' + I18N.t('admin_sort_order') + '</th>' +
                '<th scope="col">' + I18N.t('admin_homepage') + '</th>' +
                '<th scope="col">' + I18N.t('admin_products') + '</th>' +
                '<th scope="col">' + I18N.t('admin_actions') + '</th>' +
              '</tr></thead>' +
              '<tbody>' + rows + '</tbody></table></div></div>'
          : '<div class="empty-state"><p>' + I18N.t('admin_no_categories') + '</p></div>');
      var form = document.getElementById('category-form');
      if (form && editCategory && editCategory.id) form.setAttribute('data-id', String(editCategory.id));
      wireCategoryForm();
      var newBtn = document.getElementById('new-category-btn');
      if (newBtn) newBtn.addEventListener('click', function () { msg(''); loadCategories({}); });
      box.querySelectorAll('.edit-category').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = parseInt(btn.getAttribute('data-id'), 10);
          var c = cats.find(function (x) { return x.id === id; });
          if (!c) return;
          msg('');
          loadCategories(c);
        });
      });
      box.querySelectorAll('.delete-category').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var name = btn.getAttribute('data-name');
          if (!confirm(I18N.t('admin_confirm_delete_category', { name: name }))) return;
          btn.disabled = true;
          Store.api('/api/admin/categories/' + btn.getAttribute('data-id'), { method: 'DELETE' })
            .then(function () {
              msg(I18N.t('admin_deleted'), true);
              loadCategories();
              loadProducts();
            })
            .catch(function (err) {
              btn.disabled = false;
              msg(err.code === 'CATEGORY_IN_USE' ? I18N.t('admin_category_in_use') : err.message);
            });
        });
      });
      if (editCategory && editCategory.id) {
        var first = document.getElementById('cf-name-en');
        if (first) first.focus();
      }
    }).catch(function (e) {
      box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>';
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
          var waSent = !!o.whatsapp_sent_at;
          var opts = STATUSES.map(function (s) {
            var locked = !waSent && WA_LOCKED.indexOf(s) >= 0 && s !== o.status;
            return '<option value="' + s + '"' + (s === o.status ? ' selected' : '') +
              (locked ? ' disabled' : '') + '>' + I18N.t('status_' + s) + '</option>';
          }).join('');
          var waBlock = '<div class="admin-order-wa' + (waSent ? ' is-sent' : '') + '">' +
            '<span class="admin-wa-pill">' + I18N.t(waSent ? 'admin_wa_sent' : 'admin_wa_not_sent') + '</span>' +
            (waSent
              ? '<span class="admin-wa-date">' + Store.esc(fmtDate(o.whatsapp_sent_at)) + '</span>'
              : '<button type="button" class="btn btn-secondary admin-wa-mark" data-id="' + o.id + '">' + I18N.t('admin_wa_mark_sent') + '</button>') +
            (!waSent ? '<p class="admin-wa-hint" id="wa-hint-' + o.id + '">' + I18N.t('admin_wa_locked_hint') + '</p>' : '') +
            '</div>';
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
            waBlock +
            '<div class="admin-order-foot">' +
              '<div class="admin-order-total"><span>' + I18N.t('admin_total') + '</span><strong>' + I18N.formatPrice(o.subtotal) + '</strong></div>' +
              '<label class="admin-status-control">' + I18N.t('admin_status') +
                ' <select class="order-status-select" data-id="' + o.id + '"' +
                (waSent ? '' : ' aria-describedby="wa-hint-' + o.id + '"') + '>' + opts + '</select>' +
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
              msg(e.code === 'WHATSAPP_NOT_SENT' ? I18N.t('admin_wa_locked_hint') : e.message);
              loadOrders();
            });
        });
      });
      box.querySelectorAll('.admin-wa-mark').forEach(function (btn) {
        btn.addEventListener('click', function () {
          btn.disabled = true;
          btn.setAttribute('aria-busy', 'true');
          Store.api('/api/admin/orders/' + btn.getAttribute('data-id') + '/whatsapp-sent', { method: 'POST' })
            .then(function () {
              msg(I18N.t('admin_wa_marked'), true);
              loadOrders();
            })
            .catch(function (e) {
              btn.disabled = false;
              btn.removeAttribute('aria-busy');
              msg(e.message);
            });
        });
      });
    }).catch(function (e) { if (box) box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>'; });
  }

  // ---- comments ----
  function commentReasonLabel(reason) {
    var keys = ['spam', 'offensive', 'misleading', 'other'];
    return keys.indexOf(reason) >= 0 ? I18N.t('report_reason_' + reason) : reason;
  }

  function loadComments() {
    var box = document.getElementById('tab-comments');
    if (!box) return;
    var url = '/api/admin/comments?filter=' + encodeURIComponent(commentFilter) +
      '&page=' + commentPage + '&lang=' + I18N.getLang();
    Store.api(url).then(function (data) {
      var filterOpts = [
        ['reported', 'admin_comments_filter_reported'],
        ['all', 'admin_comments_filter_all'],
        ['removed', 'admin_comments_filter_removed'],
      ].map(function (f) {
        return '<option value="' + f[0] + '"' + (commentFilter === f[0] ? ' selected' : '') + '>' +
          I18N.t(f[1]) + ' (' + (data.counts[f[0]] || 0) + ')</option>';
      }).join('');
      var cards;
      if (!data.comments.length) {
        cards = '<div class="empty-state"><p>' + I18N.t('admin_comments_empty') + '</p></div>';
      } else {
        cards = '<div class="admin-comment-list">' + data.comments.map(function (c) {
          var badges = '';
          if (c.deletedAt) {
            badges += '<span class="admin-comment-badge admin-comment-badge--removed">' + I18N.t('admin_comment_removed') + '</span>';
          }
          if (c.reportCount > 0) {
            badges += '<span class="admin-comment-badge admin-comment-badge--reported">' +
              Store.esc(I18N.t('admin_comment_open_reports', { n: c.reportCount })) + '</span>';
          }
          var reports = c.reports && c.reports.length
            ? '<div class="admin-comment-reports">' +
                '<h4>' + Store.esc(I18N.t('admin_comment_reports_title', { n: c.reports.length })) + '</h4>' +
                '<ul>' + c.reports.map(function (r) {
                  return '<li class="admin-report' + (r.status === 'resolved' ? ' is-resolved' : '') + '">' +
                    '<div class="admin-report-meta">' +
                      '<span>' + Store.esc(I18N.t('admin_comment_reported_by', { name: r.reporterName, email: r.reporterEmail })) + '</span>' +
                      '<span class="admin-report-reason">' + Store.esc(commentReasonLabel(r.reason)) + '</span>' +
                      (r.status === 'resolved' ? '<span class="admin-report-status">' + I18N.t('admin_comment_report_resolved') + '</span>' : '') +
                      '<time>' + Store.esc(fmtDate(r.createdAt)) + '</time>' +
                    '</div>' +
                    (r.details ? '<p class="admin-report-details">' + Store.esc(r.details) + '</p>' : '') +
                  '</li>';
                }).join('') + '</ul>' +
              '</div>'
            : '';
          var actions = '';
          if (!c.deletedAt) {
            if (c.reportCount > 0) {
              actions += '<button type="button" class="btn btn-small btn-secondary admin-comment-dismiss" data-id="' + c.id + '">' +
                I18N.t('admin_comment_dismiss') + '</button>';
            }
            actions += '<button type="button" class="btn btn-small btn-danger admin-comment-remove" data-id="' + c.id + '">' +
              I18N.t('admin_comment_remove') + '</button>';
          }
          var removedMeta = c.deletedAt
            ? '<p class="admin-comment-removed-meta">' +
                Store.esc(I18N.t('admin_comment_removed_by', { name: c.deletedByName || I18N.t('admin_unknown_user') })) +
                ' · ' + Store.esc(fmtDate(c.deletedAt)) + '</p>'
            : '';
          return '<article class="admin-comment">' +
            '<div class="admin-comment-head">' +
              '<div class="admin-comment-who">' +
                '<strong>' + Store.esc(c.userName) + '</strong>' +
                '<span class="admin-comment-email">' + Store.esc(c.userEmail) + '</span>' +
              '</div>' +
              '<div class="admin-comment-badges">' + badges + '</div>' +
            '</div>' +
            '<p class="admin-comment-meta">' +
              '<a href="product-details.html?id=' + encodeURIComponent(c.productId) + '" target="_blank" rel="noopener">' + Store.esc(c.productName) + '</a>' +
              ' · <time>' + Store.esc(fmtDate(c.createdAt)) + '</time>' +
            '</p>' +
            '<p class="admin-comment-text">' + Store.esc(c.text) + '</p>' +
            removedMeta + reports +
            (actions ? '<div class="admin-comment-actions">' + actions + '</div>' : '') +
          '</article>';
        }).join('') + '</div>';
      }
      var pagination = '';
      if (data.pages > 1) {
        pagination = '<nav class="admin-pagination" aria-label="' + Store.esc(I18N.t('pagination_label')) + '">' +
          '<button type="button" class="btn btn-small btn-secondary admin-comment-prev"' + (data.page <= 1 ? ' disabled' : '') + '>' + I18N.t('prev_page') + '</button>' +
          '<span>' + Store.esc(I18N.t('page_n', { n: data.page })) + ' / ' + data.pages + '</span>' +
          '<button type="button" class="btn btn-small btn-secondary admin-comment-next"' + (data.page >= data.pages ? ' disabled' : '') + '>' + I18N.t('next_page') + '</button>' +
        '</nav>';
      }
      box.innerHTML = panelHead('admin_comments', 'admin_comments_desc',
        '<div class="admin-panel-actions">' +
          '<span class="admin-count">' + Store.esc(I18N.t('admin_comments_count', { n: data.total })) + '</span>' +
          '<label class="admin-filter" for="comment-filter">' + I18N.t('admin_comments_filter_label') +
            '<select id="comment-filter">' + filterOpts + '</select>' +
          '</label>' +
        '</div>') + cards + pagination;
      var filterSel = document.getElementById('comment-filter');
      if (filterSel) filterSel.addEventListener('change', function () {
        commentFilter = filterSel.value;
        commentPage = 1;
        loadComments();
      });
      box.querySelectorAll('.admin-comment-remove').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!confirm(I18N.t('admin_comment_confirm_remove'))) return;
          btn.disabled = true;
          Store.api('/api/admin/comments/' + btn.getAttribute('data-id'), { method: 'DELETE' })
            .then(function () { commentPage = 1; msg(I18N.t('admin_deleted'), true); loadComments(); })
            .catch(function (e) { btn.disabled = false; msg(e.message); });
        });
      });
      box.querySelectorAll('.admin-comment-dismiss').forEach(function (btn) {
        btn.addEventListener('click', function () {
          btn.disabled = true;
          Store.api('/api/admin/comments/' + btn.getAttribute('data-id') + '/dismiss-reports', { method: 'POST', body: {} })
            .then(function () { commentPage = 1; msg(I18N.t('admin_saved'), true); loadComments(); })
            .catch(function (e) { btn.disabled = false; msg(e.message); });
        });
      });
      var prev = box.querySelector('.admin-comment-prev');
      if (prev) prev.addEventListener('click', function () {
        if (commentPage > 1) { commentPage -= 1; loadComments(); }
      });
      var next = box.querySelector('.admin-comment-next');
      if (next) next.addEventListener('click', function () {
        if (commentPage < data.pages) { commentPage += 1; loadComments(); }
      });
    }).catch(function (e) {
      box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>';
    });
  }

  // ---- homepage offer ----
  function offerProductLink(p) {
    return 'product-details.html?id=' + p.id;
  }

  function loadOffer() {
    var box = document.getElementById('tab-offer');
    if (!box) return;
    Promise.all([
      Store.api('/api/admin/offer'),
      Store.api('/api/products?perPage=48&lang=en'),
    ]).then(function (results) {
      var o = results[0].offer || {};
      var products = results[1].products || [];
      var link = o.link || '';
      var linkOptions = products.map(function (p) {
        var href = offerProductLink(p);
        return '<option value="' + Store.esc(href) + '"' + (link === href ? ' selected' : '') + '>#' + p.id + ' — ' + Store.esc(p.name_en) + '</option>';
      }).join('');
      var prefillOptions = '<option value="">' + I18N.t('admin_offer_prefill_none') + '</option>' + products.map(function (p) {
        return '<option value="' + p.id + '">#' + p.id + ' — ' + Store.esc(p.name_en) + '</option>';
      }).join('');
      box.innerHTML =
        panelHead('admin_offer', 'admin_offer_desc') +
        '<form id="offer-form" class="admin-form admin-form-card" novalidate>' +
          '<div class="admin-offer-layout">' +
            '<div class="admin-offer-fields">' +
              '<div class="admin-checks">' +
                '<label class="check-label" for="offer-enabled"><input id="offer-enabled" type="checkbox" name="enabled"' + (o.enabled ? ' checked' : '') + '><span>' + I18N.t('admin_offer_enabled_label') + '</span></label>' +
              '</div>' +
              '<div class="form-row">' +
                field('offer-prefill', 'admin_offer_prefill', '<select id="offer-prefill">' + prefillOptions + '</select>') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-image', 'admin_offer_image', '<input id="offer-image" name="image" required value="' + Store.esc(o.image || '') + '">') +
                field('offer-upload', 'admin_upload_image', '<input id="offer-upload" type="file" accept="image/jpeg,image/png,image/gif,image/webp">') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-link-product', 'admin_offer_link_product', '<select id="offer-link-product"><option value="">' + I18N.t('admin_offer_custom_option') + '</option>' + linkOptions + '</select>') +
                field('offer-link', 'admin_offer_custom_link', '<input id="offer-link" name="link" required value="' + Store.esc(link) + '">') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-kicker-en', 'admin_offer_kicker_en', '<input id="offer-kicker-en" name="kicker_en" value="' + Store.esc(o.kicker_en || '') + '">') +
                field('offer-kicker-ar', 'admin_offer_kicker_ar', '<input id="offer-kicker-ar" name="kicker_ar" dir="rtl" lang="ar" value="' + Store.esc(o.kicker_ar || '') + '">') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-title-en', 'admin_offer_title_en', '<input id="offer-title-en" name="title_en" required value="' + Store.esc(o.title_en || '') + '">') +
                field('offer-title-ar', 'admin_offer_title_ar', '<input id="offer-title-ar" name="title_ar" dir="rtl" lang="ar" required value="' + Store.esc(o.title_ar || '') + '">') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-desc-en', 'admin_offer_desc_en', '<textarea id="offer-desc-en" name="desc_en" rows="3">' + Store.esc(o.desc_en || '') + '</textarea>') +
                field('offer-desc-ar', 'admin_offer_desc_ar', '<textarea id="offer-desc-ar" name="desc_ar" dir="rtl" lang="ar" rows="3">' + Store.esc(o.desc_ar || '') + '</textarea>') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-cta-en', 'admin_offer_cta_en', '<input id="offer-cta-en" name="cta_en" required value="' + Store.esc(o.cta_en || '') + '">') +
                field('offer-cta-ar', 'admin_offer_cta_ar', '<input id="offer-cta-ar" name="cta_ar" dir="rtl" lang="ar" required value="' + Store.esc(o.cta_ar || '') + '">') +
              '</div>' +
              '<div class="form-row">' +
                field('offer-alt-en', 'admin_offer_alt_en', '<input id="offer-alt-en" name="alt_en" value="' + Store.esc(o.alt_en || '') + '">') +
                field('offer-alt-ar', 'admin_offer_alt_ar', '<input id="offer-alt-ar" name="alt_ar" dir="rtl" lang="ar" value="' + Store.esc(o.alt_ar || '') + '">') +
              '</div>' +
              '<div class="admin-form-actions">' +
                '<button type="submit" class="btn">' + I18N.t('admin_save') + '</button>' +
              '</div>' +
            '</div>' +
            '<aside class="admin-offer-preview" aria-labelledby="offer-preview-label">' +
              '<div class="admin-offer-preview-head">' +
                '<p class="admin-offer-preview-label" id="offer-preview-label">' + I18N.t('admin_offer_preview') + '</p>' +
                '<span class="admin-offer-preview-state" id="offer-preview-state" hidden>' + I18N.t('admin_offer_preview_hidden') + '</span>' +
              '</div>' +
              '<div class="offer-preview-card" id="offer-preview-card">' +
                '<div class="offer-preview-media"><img id="offer-preview-img" src="' + Store.esc(o.image || '') + '" alt=""></div>' +
                '<div class="offer-preview-copy">' +
                  '<p class="offer-preview-kicker" id="offer-preview-kicker"></p>' +
                  '<h3 class="offer-preview-title" id="offer-preview-title"></h3>' +
                  '<p class="offer-preview-desc" id="offer-preview-desc"></p>' +
                  '<span class="offer-preview-cta" id="offer-preview-cta"></span>' +
                '</div>' +
              '</div>' +
            '</aside>' +
          '</div>' +
        '</form>';

      var form = document.getElementById('offer-form');
      var linkSelect = document.getElementById('offer-link-product');
      var linkInput = document.getElementById('offer-link');
      var stateEl = document.getElementById('offer-preview-state');
      var previewCard = document.getElementById('offer-preview-card');
      var previewImg = document.getElementById('offer-preview-img');
      var previewKicker = document.getElementById('offer-preview-kicker');
      var previewTitle = document.getElementById('offer-preview-title');
      var previewDesc = document.getElementById('offer-preview-desc');
      var previewCta = document.getElementById('offer-preview-cta');

      function val(name) {
        var el = form.elements[name];
        return el ? el.value.trim() : '';
      }
      function syncLinkSelect() {
        var current = val('link');
        var matched = false;
        for (var i = 0; i < linkSelect.options.length; i++) {
          if (linkSelect.options[i].value && linkSelect.options[i].value === current) { matched = true; break; }
        }
        linkSelect.value = matched ? current : '';
      }
      function updatePreview() {
        var ar = I18N.getLang() === 'ar';
        var suffix = ar ? '_ar' : '_en';
        var kicker = val('kicker' + suffix);
        var title = val('title' + suffix) || val('title' + (ar ? '_en' : '_ar'));
        var desc = val('desc' + suffix);
        var cta = val('cta' + suffix);
        var alt = val('alt' + suffix) || title;
        var image = val('image');
        previewCard.setAttribute('lang', ar ? 'ar' : 'en');
        previewCard.setAttribute('dir', ar ? 'rtl' : 'ltr');
        if (image) previewImg.src = image; else previewImg.removeAttribute('src');
        previewImg.alt = alt;
        previewKicker.textContent = kicker;
        previewKicker.hidden = !kicker;
        previewTitle.textContent = title || '—';
        previewDesc.textContent = desc;
        previewDesc.hidden = !desc;
        previewCta.textContent = cta;
        previewCta.hidden = !cta;
        var enabled = form.querySelector('[name="enabled"]').checked;
        stateEl.hidden = enabled;
        previewCard.classList.toggle('is-hidden', !enabled);
      }

      form.addEventListener('input', updatePreview);
      form.addEventListener('change', updatePreview);
      linkSelect.addEventListener('change', function () {
        if (linkSelect.value) {
          linkInput.value = linkSelect.value;
          updatePreview();
        } else {
          linkInput.focus();
        }
      });
      linkInput.addEventListener('input', syncLinkSelect);

      var prefill = document.getElementById('offer-prefill');
      prefill.addEventListener('change', function () {
        var id = parseInt(prefill.value, 10);
        if (!id) return;
        var p = products.find(function (item) { return item.id === id; });
        if (!p) return;
        var setField = function (name, value) {
          var el = form.elements[name];
          if (el) el.value = value || '';
        };
        setField('title_en', p.name_en);
        setField('title_ar', p.name_ar);
        setField('desc_en', p.description_en);
        setField('desc_ar', p.description_ar);
        setField('alt_en', p.name_en);
        setField('alt_ar', p.name_ar);
        setField('image', p.image);
        setField('link', offerProductLink(p));
        syncLinkSelect();
        updatePreview();
        prefill.value = '';
        msg(I18N.t('admin_offer_prefilled'), true);
      });

      var upload = document.getElementById('offer-upload');
      upload.addEventListener('change', function () {
        if (!upload.files[0]) return;
        var fd = new FormData();
        fd.append('image', upload.files[0]);
        msg(I18N.t('admin_uploading'), true);
        fetch('/api/admin/upload', { method: 'POST', body: fd, credentials: 'same-origin' })
          .then(function (res) { return res.json().catch(function () { return {}; }).then(function (d) { return { ok: res.ok, d: d }; }); })
          .then(function (res) {
            if (res.ok && res.d.image) {
              form.elements.image.value = res.d.image;
              updatePreview();
              msg('');
            } else {
              msg(res.d.error || I18N.t('error_generic'));
            }
            upload.value = '';
          })
          .catch(function () {
            msg(I18N.t('error_generic'));
            upload.value = '';
          });
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var body = {
          enabled: !!form.querySelector('[name="enabled"]').checked,
          image: val('image'),
          link: val('link'),
          kicker_en: val('kicker_en'),
          kicker_ar: val('kicker_ar'),
          title_en: val('title_en'),
          title_ar: val('title_ar'),
          desc_en: val('desc_en'),
          desc_ar: val('desc_ar'),
          cta_en: val('cta_en'),
          cta_ar: val('cta_ar'),
          alt_en: val('alt_en'),
          alt_ar: val('alt_ar'),
        };
        var submit = form.querySelector('button[type="submit"]');
        if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
        Store.api('/api/admin/offer', { method: 'PUT', body: body })
          .then(function () {
            if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
            msg(I18N.t('admin_saved'), true);
          })
          .catch(function (err) {
            if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
            msg(err.message);
          });
      });

      updatePreview();
    }).catch(function (e) {
      if (box) box.innerHTML = '<p class="form-error">' + Store.esc(e.message) + '</p>';
    });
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
          field('set-contact-email', 'contact_email_label', '<input id="set-contact-email" name="contact_email" type="email" autocomplete="email" required value="' + Store.esc(s.contact_email || '') + '">') +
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
