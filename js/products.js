// Product listing page: search, category, sort, pagination (all via API).
(function () {
  var SORT_VALUES = ['default', 'price-asc', 'price-desc', 'popularity', 'rating', 'sale'];
  var state = { page: 1, perPage: 8, sort: 'default', category: '', q: '' };
  var grid, pagination, metaEl, sortSel, catSel, searchEl;
  var debounce = null;

  function loadCategories() {
    return Store.api('/api/categories')
      .then(function (data) {
        var html = '<option value="">' + I18N.t('all_categories') + '</option>';
        data.categories.forEach(function (c) {
          html += '<option value="' + Store.esc(c.category) + '"' + (state.category === c.category ? ' selected' : '') + '>' +
            I18N.t('cat_' + c.category) + ' (' + c.count + ')</option>';
        });
        catSel.innerHTML = html;
      })
      .catch(function () {});
  }

  function syncUrl() {
    var params = new URLSearchParams();
    if (state.category) params.set('category', state.category);
    if (state.sort && state.sort !== 'default') params.set('sort', state.sort);
    if (state.q) params.set('q', state.q);
    if (state.page > 1) params.set('page', state.page);
    var qs = params.toString();
    if (window.history && history.replaceState) {
      history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
    }
  }

  function load() {
    var qs = 'page=' + state.page + '&perPage=' + state.perPage + '&sort=' + encodeURIComponent(state.sort) +
      '&lang=' + I18N.getLang();
    if (state.category) qs += '&category=' + encodeURIComponent(state.category);
    if (state.q) qs += '&q=' + encodeURIComponent(state.q);

    syncUrl();
    grid.setAttribute('aria-busy', 'true');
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
        grid.innerHTML = '<p class="no-results">' + I18N.t('error_generic') + '</p>';
      })
      .then(function () {
        grid.setAttribute('aria-busy', 'false');
      });
  }

  function pageButton(page, label, text, active) {
    return '<button type="button" data-page="' + page + '"' +
      (active ? ' class="active" aria-current="page"' : '') +
      ' aria-label="' + Store.esc(label) + '">' + text + '</button>';
  }

  function renderPagination(data) {
    if (data.pages <= 1) {
      pagination.innerHTML = '';
      return;
    }
    var html = '';
    if (data.page > 1) {
      html += pageButton(data.page - 1, I18N.t('prev_page'), '<span class="arrow" aria-hidden="true">&#8592;</span>', false);
    }
    for (var i = 1; i <= data.pages; i++) {
      html += pageButton(i, I18N.t('page_n', { n: i }), String(i), i === data.page);
    }
    if (data.page < data.pages) {
      html += pageButton(data.page + 1, I18N.t('next_page'), '<span class="arrow" aria-hidden="true">&#8594;</span>', false);
    }
    pagination.innerHTML = html;
  }

  function goToPage(page) {
    state.page = page;
    load();
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  }

  function readUrl() {
    var params = new URLSearchParams(location.search);
    state.category = params.get('category') || '';
    var sort = params.get('sort') || 'default';
    state.sort = SORT_VALUES.indexOf(sort) >= 0 ? sort : 'default';
    state.q = params.get('q') || '';
    var page = parseInt(params.get('page'), 10);
    state.page = Number.isInteger(page) && page > 1 ? page : 1;
  }

  function init() {
    grid = document.getElementById('product-grid');
    pagination = document.getElementById('pagination');
    metaEl = document.getElementById('results-count');
    sortSel = document.getElementById('sort-select');
    catSel = document.getElementById('category-select');
    searchEl = document.getElementById('search-input');
    if (!grid) return;

    readUrl();
    sortSel.value = state.sort;
    searchEl.value = state.q;

    sortSel.addEventListener('change', function () {
      state.sort = SORT_VALUES.indexOf(sortSel.value) >= 0 ? sortSel.value : 'default';
      state.page = 1;
      load();
    });
    catSel.addEventListener('change', function () { state.category = catSel.value; state.page = 1; load(); });
    searchEl.addEventListener('input', function () {
      clearTimeout(debounce);
      debounce = setTimeout(function () { state.q = searchEl.value.trim(); state.page = 1; load(); }, 300);
    });
    pagination.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-page]');
      if (!btn) return;
      goToPage(parseInt(btn.getAttribute('data-page'), 10));
    });
    window.addEventListener('popstate', function () {
      readUrl();
      sortSel.value = state.sort;
      searchEl.value = state.q;
      loadCategories().then(load);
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
