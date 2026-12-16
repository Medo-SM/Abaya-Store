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
      return '<button type="button" class="small-img-col" aria-label="' + I18N.t('view_photo', { n: i + 1 }) + '"><img src="' + src + '" class="small-img" alt=""></button>';
    }).join('');
    var sizeOptions = p.sizes.map(function (s) {
      return '<option value="' + s + '"' + (s === 'M' ? ' selected' : '') + '>' + s + '</option>';
    }).join('');
    var stockHtml = p.stock > 0
      ? '<p class="in-stock">' + I18N.t('in_stock') + ' (' + p.stock + ')</p>'
      : '<p class="out-of-stock">' + I18N.t('out_of_stock') + '</p>';

    document.getElementById('product-detail').innerHTML =
      '<div class="col-2">' +
        '<img src="' + gallery[0] + '" id="ProductImg" alt="' + Store.esc(p.name) + '">' +
        '<div class="small-img-row">' + thumbs + '</div>' +
      '</div>' +
      '<div class="col-2">' +
        '<p><a href="product.html">' + I18N.t('home') + '</a> / ' + I18N.t('cat_' + p.category) + '</p>' +
        '<h1>' + Store.esc(p.name) + '</h1>' +
        '<div class="rating">' + Store.stars(p.rating) + ' <span>(' + p.reviews + ')</span></div>' +
        '<p class="detail-price">' + Store.priceHtml(p) + '</p>' +
        stockHtml +
        '<select id="size-select" aria-label="' + I18N.t('select_size') + '">' + sizeOptions + '</select>' +
        '<input type="number" id="qty-input" value="1" min="1" max="' + Math.max(1, p.stock) + '" aria-label="' + I18N.t('quantity') + '">' +
        '<button class="btn" id="add-btn"' + (p.stock > 0 ? '' : ' disabled') + '>' + I18N.t('add_to_cart') + ' <span class="arrow">&#8594;</span></button>' +
        '<h3>' + I18N.t('product_details') + ' <i class="fa-solid fa-indent"></i></h3>' +
        '<p>' + Store.esc(p.description) + '</p>' +
      '</div>';

    document.querySelectorAll('.small-img').forEach(function (img) {
      img.addEventListener('click', function () {
        document.getElementById('ProductImg').src = img.src;
      });
    });

    var btn = document.getElementById('add-btn');
    if (btn && p.stock > 0) {
      btn.addEventListener('click', function () {
        var size = document.getElementById('size-select').value;
        var qty = parseInt(document.getElementById('qty-input').value, 10) || 1;
        Store.api('/api/cart', { method: 'POST', body: { productId: p.id, size: size, quantity: qty } })
          .then(function () { location.href = 'cart.html'; })
          .catch(function (e) { alert(e.message); });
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
          '<p class="no-results">' + I18N.t('no_products') + '</p>';
      });
  }

  document.addEventListener('DOMContentLoaded', load);
  document.addEventListener('langchange', load);
})();
