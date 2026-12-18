// Home page: render Featured/Latest products and the admin-managed offer.
(function () {
  var offerSeq = 0;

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
    renderInto('featured-products', 'featured=1&sort=featured');
    renderInto('latest-products', 'latest=1&sort=latest');
    renderOffer();
  }
  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
