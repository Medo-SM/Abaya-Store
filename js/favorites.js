// Favorites page: signed-in customers see their saved products; guests are prompted to sign in.
(function () {
  var box = document.getElementById('favorites-content');

  function heartIcon() {
    return '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>';
  }

  function accountLink(mode) {
    var next = encodeURIComponent(location.pathname + location.search);
    return 'account.html?mode=' + mode + '&next=' + next;
  }

  function emptyState() {
    box.innerHTML =
      '<div class="empty-state favorites-empty">' +
        '<span class="favorites-empty-icon" aria-hidden="true">' + heartIcon() + '</span>' +
        '<h2>' + I18N.t('favorites_empty_title') + '</h2>' +
        '<p>' + I18N.t('favorites_empty_sub') + '</p>' +
        '<a class="btn" href="product.html">' + I18N.t('favorites_empty_btn') + '</a>' +
      '</div>';
  }

  function guestState() {
    box.innerHTML =
      '<div class="empty-state favorites-empty favorites-signin">' +
        '<span class="favorites-empty-icon" aria-hidden="true">' + heartIcon() + '</span>' +
        '<h2>' + I18N.t('favorites_signin_title') + '</h2>' +
        '<p>' + I18N.t('favorites_signin_sub') + '</p>' +
        '<div class="favorites-actions">' +
          '<a class="btn" href="' + accountLink('login') + '">' + I18N.t('favorites_signin_login') + '</a>' +
          '<a class="btn btn-secondary" href="' + accountLink('register') + '">' + I18N.t('favorites_signin_register') + '</a>' +
        '</div>' +
      '</div>';
  }

  function load() {
    if (!box) return;
    box.innerHTML = '<p class="no-results">' + I18N.t('loading') + '</p>';
    Store.api('/api/favorites?' + Store.langQuery())
      .then(function (data) {
        if (!data.items.length) {
          emptyState();
          return;
        }
        box.innerHTML = '<div class="row product-grid" id="favorites-grid">' +
          data.items.map(Store.productCard).join('') + '</div>';
      })
      .catch(function (err) {
        if (err && err.status === 401) guestState();
        else box.innerHTML = '<div class="empty-state"><p>' + Store.esc(I18N.t('error_generic')) + '</p></div>';
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    box = document.getElementById('favorites-content');
    if (box) load();
  });
  document.addEventListener('langchange', function () {
    if (box) load();
  });
  document.addEventListener('favoritechange', function () {
    if (box) load();
  });
})();
