// Home page: render homepage categories, Featured/Latest products and the admin-managed offer.
(function () {
  var offerSeq = 0;
  var categorySeq = 0;

  function renderCategories() {
    var grid = document.getElementById('home-category-grid');
    var section = document.getElementById('home-categories');
    if (!grid) return;
    var seq = ++categorySeq;
    Store.api('/api/categories?' + Store.langQuery())
      .then(function (data) {
        if (seq !== categorySeq) return;
        var cats = (data.categories || []).filter(function (c) { return c.showOnHome; });
        if (!cats.length) {
          grid.innerHTML = '';
          if (section) section.hidden = true;
          return;
        }
        if (section) section.hidden = false;
        grid.innerHTML = cats.map(function (c) {
          var media = c.image
            ? '<img src="' + Store.esc(c.image) + '" alt="" width="763" height="756" loading="lazy" decoding="async">'
            : '';
          var desc = c.description
            ? '<span class="category-desc">' + Store.esc(c.description) + '</span>'
            : '';
          return '<a class="category-card" href="product.html?category=' + encodeURIComponent(c.slug) + '">' +
            '<span class="category-media">' + media + '</span>' +
            '<span class="category-caption">' +
              '<span class="category-name">' + Store.esc(c.name) + '</span>' + desc +
            '</span>' +
          '</a>';
        }).join('');
      })
      .catch(function () {
        if (seq !== categorySeq) return;
        grid.innerHTML = '';
        if (section) section.hidden = true;
      });
  }

  function renderInto(id, query) {
    var el = document.getElementById(id);
    if (!el) return;
    Store.api('/api/products?' + query + '&perPage=4&' + Store.langQuery())
      .then(function (data) {
        el.innerHTML = data.products.map(Store.productCard).join('');
      })
      .catch(function () {
        el.innerHTML = '<p class="no-results">' + I18N.t('no_products') + '</p>';
      });
  }

  function renderOffer() {
    var section = document.getElementById('home-offer');
    if (!section) return;
    var seq = ++offerSeq;
    Store.api('/api/offer?' + Store.langQuery())
      .then(function (data) {
        if (seq !== offerSeq) return;
        if (!data || !data.enabled || !data.offer) {
          section.hidden = true;
          return;
        }
        var o = data.offer;
        var img = document.getElementById('offer-image');
        var kicker = document.getElementById('offer-kicker');
        var title = document.getElementById('offer-title');
        var desc = document.getElementById('offer-desc');
        var cta = document.getElementById('offer-cta');
        if (img) {
          img.src = o.image;
          img.alt = o.alt || o.title;
        }
        if (kicker) {
          kicker.textContent = o.kicker || '';
          kicker.hidden = !o.kicker;
        }
        if (title) title.textContent = o.title;
        if (desc) {
          desc.textContent = o.description || '';
          desc.hidden = !o.description;
        }
        if (cta) {
          cta.textContent = o.cta;
          cta.href = o.link;
        }
        section.hidden = false;
      })
      .catch(function () {
        // Keep the fallback markup in index.html if the API is unavailable.
      });
  }

  function render() {
    renderCategories();
    renderInto('featured-products', 'featured=1&sort=featured');
    renderInto('latest-products', 'latest=1&sort=latest');
    renderOffer();
  }
  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
