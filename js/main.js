// Home page: render Featured and Latest products from the API.
(function () {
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
  function render() {
    renderInto('featured-products', 'featured=1&sort=featured');
    renderInto('latest-products', 'latest=1&sort=latest');
  }
  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
