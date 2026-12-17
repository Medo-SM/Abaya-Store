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

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function stars(rating) {
    var r = Number(rating || 0);
    var full = Math.floor(r);
    var half = r - full >= 0.5 ? 1 : 0;
    var empty = 5 - full - half;
    var out = '';
    var i;
    for (i = 0; i < full; i++) out += '<i class="fa-solid fa-star" aria-hidden="true"></i>';
    if (half) out += '<i class="fa-solid fa-star-half-stroke" aria-hidden="true"></i>';
    for (i = 0; i < empty; i++) out += '<i class="fa-regular fa-star" aria-hidden="true"></i>';
    return out;
  }

  function ratingLabel(p) {
    return window.I18N.t('rating_summary', {
      rating: Number(p.rating || 0).toLocaleString('en-US'),
      reviews: p.reviews || 0,
    });
  }

  function priceHtml(p) {
    var price = window.I18N.formatPrice(p.price);
    if (p.compareAt && p.compareAt > p.price) {
      return '<span class="price-old">' + window.I18N.formatPrice(p.compareAt) + '</span> ' + price;
    }
    return price;
  }

  function productCard(p) {
    var href = 'product-details.html?id=' + encodeURIComponent(p.id);
    var badges = '';
    if (p.compareAt && p.compareAt > p.price) {
      badges += '<span class="product-badge badge-sale">' + window.I18N.t('sale_label') + '</span>';
    }
    if (p.stock != null && p.stock <= 0) {
      badges += '<span class="product-badge badge-out">' + window.I18N.t('out_of_stock') + '</span>';
    }
    return (
      '<article class="col-4 product-card">' +
      '<a class="product-media" href="' + href + '">' +
        '<img src="' + esc(p.image) + '" alt="' + esc(p.name) + '" loading="lazy" decoding="async">' +
        badges +
      '</a>' +
      '<div class="product-info">' +
        '<h4><a href="' + href + '">' + esc(p.name) + '</a></h4>' +
        '<div class="rating" role="img" aria-label="' + esc(ratingLabel(p)) + '">' + stars(p.rating) +
          '<span class="rating-count" aria-hidden="true">(' + Number(p.reviews || 0) + ')</span>' +
        '</div>' +
        '<p class="product-price">' + priceHtml(p) + '</p>' +
      '</div>' +
      '</article>'
    );
  }

  function updateCartBadge() {
    var badge = document.getElementById('cart-count');
    if (!badge) return;
    api('/api/cart/count')
      .then(function (data) {
        badge.textContent = data.count || 0;
        badge.style.display = data.count ? 'inline-flex' : 'none';
      })
      .catch(function () { badge.style.display = 'none'; });
  }

  function initNav() {
    var path = (window.location.pathname.split('/').pop() || 'index.html').toLowerCase();
    if (path === '' || path === 'index.html') path = 'index.html';
    if (path === 'product-details.html') path = 'product.html';
    document.querySelectorAll('nav ul a').forEach(function (a) {
      var href = (a.getAttribute('href') || '').split('?')[0].toLowerCase();
      if (href === path) {
        a.classList.add('is-active');
        a.setAttribute('aria-current', 'page');
      }
    });
  }

  function initMenu() {
    var items = document.getElementById('MenuItems');
    if (!items) return;
    var buttons = document.querySelectorAll('.menu-btn');
    function setOpen(open) {
      items.classList.toggle('open', open);
      buttons.forEach(function (b) {
        b.setAttribute('aria-expanded', open ? 'true' : 'false');
        if (items.id) b.setAttribute('aria-controls', items.id);
      });
    }
    window.menutoggle = function () { setOpen(!items.classList.contains('open')); };
    buttons.forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        window.menutoggle();
      });
    });
    items.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { setOpen(false); });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && items.classList.contains('open')) {
        setOpen(false);
        if (buttons[0]) buttons[0].focus();
      }
    });
    document.addEventListener('click', function (e) {
      if (!items.classList.contains('open')) return;
      if (e.target && e.target.closest && e.target.closest('.menu-btn')) return;
      if (!items.contains(e.target)) setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 800 && items.classList.contains('open')) setOpen(false);
    });
    setOpen(false);
  }

  return {
    api: api, langQuery: langQuery, stars: stars, ratingLabel: ratingLabel, priceHtml: priceHtml,
    productCard: productCard, updateCartBadge: updateCartBadge, initMenu: initMenu, initNav: initNav, esc: esc,
  };
})();

document.addEventListener('DOMContentLoaded', function () {
  window.Store.initMenu();
  window.Store.initNav();
  window.Store.updateCartBadge();
});
document.addEventListener('langchange', function () { window.Store.updateCartBadge(); });
