// Shared storefront helpers: API, star ratings, product cards, cart badge, menu.
window.Store = (function () {
  function api(path, options) {
    options = options || {};
    return fetch(path, {
      credentials: 'same-origin',
      headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {}),
      method: options.method || 'GET',
      body: options.body ? JSON.stringify(options.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
      });
    });
  }

  function langQuery() {
    var lang = window.I18N ? window.I18N.getLang() : 'en';
    return 'lang=' + lang;
  }

  function stars(rating) {
    var r = Number(rating || 0);
    var full = Math.floor(r);
    var half = r - full >= 0.5 ? 1 : 0;
    var empty = 5 - full - half;
    var out = '';
    var i;
    for (i = 0; i < full; i++) out += '<i class="fa-solid fa-star"></i>';
    if (half) out += '<i class="fa-solid fa-star-half-stroke"></i>';
    for (i = 0; i < empty; i++) out += '<i class="fa-regular fa-star"></i>';
    return out;
  }

  function priceHtml(p) {
    var price = window.I18N.formatPrice(p.price);
    if (p.compareAt && p.compareAt > p.price) {
      return '<span class="price-old">' + window.I18N.formatPrice(p.compareAt) + '</span> ' + price;
    }
    return price;
  }

  function productCard(p) {
    return (
      '<div class="col-4">' +
      '<a href="product-details.html?id=' + p.id + '"><img src="' + p.image + '" alt="' + p.name.replace(/"/g, '&quot;') + '"></a>' +
      '<h4><a href="product-details.html?id=' + p.id + '">' + p.name + '</a></h4>' +
      '<div class="rating">' + stars(p.rating) + '</div>' +
      '<p>' + priceHtml(p) + '</p>' +
      '</div>'
    );
  }

  function updateCartBadge() {
    var badge = document.getElementById('cart-count');
    if (!badge) return;
    api('/api/cart/count')
      .then(function (data) {
        badge.textContent = data.count || 0;
        badge.style.display = data.count ? 'inline-block' : 'none';
      })
      .catch(function () { badge.style.display = 'none'; });
  }

  function initMenu() {
    var items = document.getElementById('MenuItems');
    if (!items) return;
    if (!items.style.maxHeight) items.style.maxHeight = '0px';
    window.menutoggle = function () {
      var open = items.style.maxHeight === '0px';
      items.style.maxHeight = open ? '200px' : '0px';
      document.querySelectorAll('.menu-btn').forEach(function (b) {
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  return {
    api: api, langQuery: langQuery, stars: stars, priceHtml: priceHtml,
    productCard: productCard, updateCartBadge: updateCartBadge, initMenu: initMenu, esc: esc,
  };
})();

document.addEventListener('DOMContentLoaded', function () {
  window.Store.initMenu();
  window.Store.updateCartBadge();
});
document.addEventListener('langchange', function () { window.Store.updateCartBadge(); });
