// Single product page: gallery, size/quantity, add to cart, related products.
(function () {
  var current = null;
  var GALLERY_EXTRA = ['images/beige.jpg', 'images/wavy_blue.jpeg', 'images/embroided_black.jpg'];

  function galleryFor(p) {
    var extras = GALLERY_EXTRA.slice(p.id % 3).concat(GALLERY_EXTRA.slice(0, p.id % 3));
    return [p.image].concat(extras.slice(0, 2));
  }

  function render(data) {
    var p = data.product;
    current = p;
    document.title = p.name + ' - Abaya Store';
    var gallery = galleryFor(p);
    var thumbs = gallery.map(function (src, i) {
      return '<button type="button" class="small-img-col" aria-label="' + Store.esc(I18N.t('view_photo', { n: i + 1 })) + '"' +
        (i === 0 ? ' aria-current="true"' : '') + '><img src="' + Store.esc(src) + '" class="small-img" alt=""></button>';
    }).join('');
    var sizeOptions = p.sizes.map(function (s) {
      return '<option value="' + Store.esc(s) + '"' + (s === 'M' ? ' selected' : '') + '>' + Store.esc(s) + '</option>';
    }).join('');
    var stockHtml = p.stock > 0
      ? '<p class="detail-stock in-stock">' + I18N.t('in_stock') + ' (' + p.stock + ')</p>'
      : '<p class="detail-stock out-of-stock">' + I18N.t('out_of_stock') + '</p>';
    var catHref = 'product.html?category=' + encodeURIComponent(p.category);

    document.getElementById('product-detail').innerHTML =
      '<div class="product-gallery">' +
        '<div class="product-main-media">' +
          '<img src="' + Store.esc(gallery[0]) + '" id="ProductImg" alt="' + Store.esc(p.name) + '">' +
        '</div>' +
        '<div class="small-img-row">' + thumbs + '</div>' +
      '</div>' +
      '<div class="product-summary">' +
        '<nav class="detail-breadcrumb" aria-label="' + Store.esc(I18N.t('breadcrumb_label')) + '">' +
          '<a href="product.html">' + I18N.t('nav_products') + '</a>' +
          ' <span class="crumb-sep" aria-hidden="true">/</span> ' +
          '<a href="' + catHref + '">' + I18N.t('cat_' + p.category) + '</a>' +
        '</nav>' +
        '<h1>' + Store.esc(p.name) + '</h1>' +
        '<div class="detail-rating">' +
          '<div class="rating" role="img" aria-label="' + Store.esc(Store.ratingLabel(p)) + '">' +
            Store.stars(p.rating) +
          '</div>' +
          '<span class="rating-count" aria-hidden="true">(' + Number(p.reviews || 0) + ')</span>' +
        '</div>' +
        '<p class="detail-price">' + Store.priceHtml(p) + '</p>' +
        stockHtml +
        '<div class="detail-purchase">' +
          '<div class="detail-field">' +
            '<label for="size-select">' + I18N.t('select_size') + '</label>' +
            '<select id="size-select">' + sizeOptions + '</select>' +
          '</div>' +
          '<div class="detail-field detail-field--qty">' +
            '<label for="qty-input">' + I18N.t('quantity') + '</label>' +
            '<input type="number" id="qty-input" value="1" min="1" max="' + Math.max(1, p.stock) + '" inputmode="numeric">' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn" id="add-btn"' + (p.stock > 0 ? '' : ' disabled') + '>' + I18N.t('add_to_cart') + '</button>' +
        '<p class="form-error" id="add-error" role="alert"></p>' +
        '<div class="detail-description">' +
          '<h2>' + I18N.t('product_details') + '</h2>' +
          '<p>' + Store.esc(p.description) + '</p>' +
          '<ul class="detail-notes">' +
            '<li>' + I18N.t('detail_cod') + '</li>' +
            '<li>' + I18N.t('detail_whatsapp') + '</li>' +
          '</ul>' +
        '</div>' +
      '</div>';

    document.querySelectorAll('.small-img-col').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var img = btn.querySelector('img');
        if (!img) return;
        document.getElementById('ProductImg').src = img.src;
        document.querySelectorAll('.small-img-col').forEach(function (b) {
          if (b === btn) b.setAttribute('aria-current', 'true');
          else b.removeAttribute('aria-current');
        });
      });
    });

    var btn = document.getElementById('add-btn');
    var errEl = document.getElementById('add-error');
    if (btn && p.stock > 0) {
      btn.addEventListener('click', function () {
        var size = document.getElementById('size-select').value;
        var qty = parseInt(document.getElementById('qty-input').value, 10) || 1;
        errEl.textContent = '';
        btn.disabled = true;
        Store.api('/api/cart', { method: 'POST', body: { productId: p.id, size: size, quantity: qty } })
          .then(function () { location.href = 'cart.html'; })
          .catch(function (e) {
            errEl.textContent = e.message;
            btn.disabled = false;
          });
      });
    }

    document.getElementById('related-products').innerHTML =
      data.related.map(Store.productCard).join('');
  }

  function load() {
    var id = new URLSearchParams(location.search).get('id') || '1';
    Store.api('/api/products/' + encodeURIComponent(id) + '?' + Store.langQuery())
      .then(render)
      .catch(function () {
        document.getElementById('product-detail').innerHTML =
          '<p class="no-results">' + I18N.t('product_not_found') + '</p>';
        var related = document.getElementById('related-products');
        if (related) related.innerHTML = '';
      });
  }

  document.addEventListener('DOMContentLoaded', load);
  document.addEventListener('langchange', load);
})();
