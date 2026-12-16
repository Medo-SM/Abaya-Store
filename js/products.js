// Product listing page: search, category, sort, pagination (all via API).
(function () {
  var state = { page: 1, perPage: 8, sort: 'default', category: '', q: '' };
  var grid, pagination, metaEl, sortSel, catSel, searchEl;
  var debounce = null;

  function loadCategories() {
    return Store.api('/api/categories')
      .then(function (data) {
        var html = '<option value="">' + I18N.t('all_categories') + '</option>';
        data.categories.forEach(function (c) {
          html += '<option value="' + c.category + '"' + (state.category === c.category ? ' selected' : '') + '>' +
            I18N.t('cat_' + c.category) + ' (' + c.count + ')</option>';
        });
        catSel.innerHTML = html;
      })
      .catch(function () {});
  }

  function load() {
    var qs = 'page=' + state.page + '&perPage=' + state.perPage + '&sort=' + state.sort +
      '&lang=' + I18N.getLang();
    if (state.category) qs += '&category=' + encodeURIComponent(state.category);
    if (state.q) qs += '&q=' + encodeURIComponent(state.q);

    grid.innerHTML = '<p class="no-results">' + I18N.t('loading') + '</p>';
    return Store.api('/api/products?' + qs)
      .then(function (data) {
        if (data.products.length) {
          grid.innerHTML = data.products.map(Store.productCard).join('');
        } else {
          grid.innerHTML = '<p class="no-results">' + I18N.t('no_products') + '</p>';
        }
        metaEl.textContent = I18N.t('showing', { n: data.total });
        renderPagination(data);
      })
      .catch(function () {
        grid.innerHTML = '<p class="no-results">' + I18N.t('no_products') + '</p>';
      });
  }

  function renderPagination(data) {
    var html = '';
    for (var i = 1; i <= data.pages; i++) {
      html += '<span data-page="' + i + '"' + (i === data.page ? ' class="active"' : '') + '>' + i + '</span>';
    }
    if (data.page < data.pages) html += '<span data-page="' + (data.page + 1) + '">&#8594;</span>';
    pagination.innerHTML = html;
    pagination.querySelectorAll('span[data-page]').forEach(function (s) {
      s.addEventListener('click', function () {
        state.page = parseInt(s.getAttribute('data-page'), 10);
        load();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
  }

  function init() {
    grid = document.getElementById('product-grid');
    pagination = document.getElementById('pagination');
    metaEl = document.getElementById('results-count');
    sortSel = document.getElementById('sort-select');
    catSel = document.getElementById('category-select');
    searchEl = document.getElementById('search-input');
    if (!grid) return;

    var params = new URLSearchParams(location.search);
    if (params.get('category')) state.category = params.get('category');
    if (params.get('sort')) { state.sort = params.get('sort'); sortSel.value = state.sort; }
    if (params.get('q')) { state.q = params.get('q'); searchEl.value = state.q; }

    sortSel.addEventListener('change', function () { state.sort = sortSel.value; state.page = 1; load(); });
    catSel.addEventListener('change', function () { state.category = catSel.value; state.page = 1; load(); });
    searchEl.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () { state.q = searchEl.value.trim(); state.page = 1; load(); }, 300);
    });

    loadCategories().then(load);
  }

  document.addEventListener('DOMContentLoaded', init);
  document.addEventListener('langchange', function () {
    if (!grid) return;
    // re-label built-in <option data-i18n> elements handled by i18n.js; rebuild categories + grid
    loadCategories().then(load);
  });
})();
