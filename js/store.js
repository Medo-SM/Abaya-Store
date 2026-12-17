// Shared storefront helpers: API, product cards, favorites, cart badge, menu.
window.Store = (function () {
  var authUser = null;
  var authPromise = null;
  var dialogEl = null;
  var dialogProductId = null;
  var dialogReturnFocus = null;
  var statusEl = null;
  var PENDING_KEY = 'as_pending_favorite';
  var PENDING_TTL = 15 * 60 * 1000;

  function api(path, options) {
    options = options || {};
    return fetch(path, {
      credentials: 'same-origin',
      headers: Object.assign({ 'Content-Type': 'application/json' }, options.headers || {}),
      method: options.method || 'GET',
      body: options.body ? JSON.stringify(options.body) : undefined,
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || ('HTTP ' + res.status));
          err.status = res.status;
          throw err;
        }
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

  function priceHtml(p) {
    var price = window.I18N.formatPrice(p.price);
    if (p.compareAt && p.compareAt > p.price) {
      return '<span class="price-old">' + window.I18N.formatPrice(p.compareAt) + '</span> ' + price;
    }
    return price;
  }

  function heartSvg() {
    return '<svg class="favorite-icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">' +
      '<path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/>' +
      '</svg>';
  }

  function favoriteButton(p, extraClass, withLabel) {
    var active = !!p.favorite;
    var label = window.I18N.t(active ? 'remove_favorite' : 'add_favorite');
    return '<button type="button" class="favorite-toggle ' + (extraClass || '') + (active ? ' is-active' : '') + '"' +
      ' data-favorite-id="' + esc(p.id) + '" aria-pressed="' + (active ? 'true' : 'false') + '"' +
      ' aria-label="' + esc(label) + '" title="' + esc(label) + '">' +
      heartSvg() +
      (withLabel ? '<span class="favorite-toggle-label">' + esc(window.I18N.t(active ? 'saved_favorite' : 'add_favorite')) + '</span>' : '') +
      '</button>';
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
      favoriteButton(p, 'favorite-card-btn', false) +
      '<div class="product-info">' +
        '<h4><a href="' + href + '">' + esc(p.name) + '</a></h4>' +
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

  function updateFavoritesBadge(count) {
    var badge = document.getElementById('favorites-count');
    if (!badge) return;
    if (typeof count === 'number') {
      badge.textContent = count;
      badge.style.display = count ? 'inline-flex' : 'none';
      return;
    }
    api('/api/favorites/count')
      .then(function (data) {
        badge.textContent = data.count || 0;
        badge.style.display = data.count ? 'inline-flex' : 'none';
      })
      .catch(function () { badge.style.display = 'none'; });
  }

  function announce(message) {
    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.className = 'favorite-status sr-only';
      statusEl.setAttribute('role', 'status');
      statusEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(statusEl);
    }
    statusEl.textContent = '';
    window.setTimeout(function () { statusEl.textContent = message || ''; }, 30);
  }

  function refreshAuth() {
    authPromise = api('/api/auth/me')
      .then(function (data) { authUser = data.user || null; return authUser; })
      .catch(function () { authUser = null; return null; });
    return authPromise;
  }
  function getUser() {
    return authPromise || refreshAuth();
  }
  function setUser(user) {
    authUser = user || null;
    authPromise = Promise.resolve(authUser);
    updateFavoritesBadge();
  }

  function updateFavoriteButtons(productId, favorited) {
    var selector = '.favorite-toggle[data-favorite-id="' + productId + '"]';
    document.querySelectorAll(selector).forEach(function (btn) {
      btn.classList.toggle('is-active', favorited);
      btn.setAttribute('aria-pressed', favorited ? 'true' : 'false');
      var label = window.I18N.t(favorited ? 'remove_favorite' : 'add_favorite');
      btn.setAttribute('aria-label', label);
      btn.setAttribute('title', label);
      var span = btn.querySelector('.favorite-toggle-label');
      if (span) span.textContent = window.I18N.t(favorited ? 'saved_favorite' : 'add_favorite');
    });
  }

  function setFavoriteBusy(productId, busy) {
    document.querySelectorAll('.favorite-toggle[data-favorite-id="' + productId + '"]').forEach(function (btn) {
      btn.disabled = busy;
      if (busy) btn.setAttribute('aria-busy', 'true');
      else btn.removeAttribute('aria-busy');
    });
  }

  function dispatchFavoriteChange(productId, favorited) {
    document.dispatchEvent(new CustomEvent('favoritechange', {
      detail: { productId: productId, favorited: favorited },
    }));
  }

  function toggleFavorite(productId, sourceEl) {
    var activeBtn = sourceEl || document.querySelector('.favorite-toggle[data-favorite-id="' + productId + '"]');
    var currently = activeBtn ? activeBtn.getAttribute('aria-pressed') === 'true' : false;
    setFavoriteBusy(productId, true);
    return api('/api/favorites/' + productId, { method: currently ? 'DELETE' : 'PUT' })
      .then(function (data) {
        var favorited = !!data.favorited;
        updateFavoriteButtons(productId, favorited);
        updateFavoritesBadge(data.count);
        announce(window.I18N.t(favorited ? 'favorite_added' : 'favorite_removed'));
        dispatchFavoriteChange(productId, favorited);
      })
      .catch(function (err) {
        if (err && err.status === 401) {
          authUser = null;
          authPromise = Promise.resolve(null);
          showFavoriteLoginDialog(productId, sourceEl);
        } else {
          announce(err.message || window.I18N.t('error_generic'));
        }
      })
      .then(function () { setFavoriteBusy(productId, false); });
  }

  function savePendingFavorite(productId) {
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ id: productId, ts: Date.now() }));
    } catch (e) {}
  }

  function clearPendingFavorite() {
    try { sessionStorage.removeItem(PENDING_KEY); } catch (e) {}
  }

  function applyPendingFavorite() {
    var raw = null;
    try { raw = sessionStorage.getItem(PENDING_KEY); } catch (e) {}
    if (!raw) return Promise.resolve(false);
    var pending = null;
    try { pending = JSON.parse(raw); } catch (e) {}
    if (!pending || !pending.id || !pending.ts || Date.now() - pending.ts > PENDING_TTL) {
      clearPendingFavorite();
      return Promise.resolve(false);
    }
    if (!authUser) return Promise.resolve(false);
    var productId = parseInt(pending.id, 10);
    if (!productId) { clearPendingFavorite(); return Promise.resolve(false); }
    clearPendingFavorite();
    return api('/api/favorites/' + productId, { method: 'PUT' })
      .then(function (data) {
        updateFavoriteButtons(productId, true);
        updateFavoritesBadge(data.count);
        announce(window.I18N.t('favorite_added'));
        dispatchFavoriteChange(productId, true);
        return true;
      })
      .catch(function () { return false; });
  }

  function ensureDialog() {
    if (dialogEl) return dialogEl;
    dialogEl = document.createElement('dialog');
    dialogEl.className = 'favorite-dialog';
    dialogEl.id = 'favorite-login-dialog';
    dialogEl.setAttribute('aria-labelledby', 'favorite-dialog-title');
    dialogEl.setAttribute('aria-describedby', 'favorite-dialog-body');
    dialogEl.innerHTML =
      '<div class="favorite-dialog-card">' +
        '<button type="button" class="favorite-dialog-close" data-favorite-dialog-close aria-label="">&times;</button>' +
        '<span class="favorite-dialog-icon" aria-hidden="true">' + heartSvg() + '</span>' +
        '<h2 id="favorite-dialog-title"></h2>' +
        '<p id="favorite-dialog-body"></p>' +
        '<div class="favorite-dialog-actions">' +
          '<a class="btn favorite-dialog-login" href="#"></a>' +
          '<a class="btn btn-secondary favorite-dialog-register" href="#"></a>' +
        '</div>' +
        '<button type="button" class="favorite-dialog-cancel" data-favorite-dialog-close></button>' +
      '</div>';
    document.body.appendChild(dialogEl);
    dialogEl.addEventListener('click', function (e) {
      if (e.target === dialogEl) dialogEl.close();
    });
    dialogEl.querySelectorAll('[data-favorite-dialog-close]').forEach(function (btn) {
      btn.addEventListener('click', function () { dialogEl.close(); });
    });
    dialogEl.querySelector('.favorite-dialog-login').addEventListener('click', function () {
      if (dialogProductId) savePendingFavorite(dialogProductId);
    });
    dialogEl.querySelector('.favorite-dialog-register').addEventListener('click', function () {
      if (dialogProductId) savePendingFavorite(dialogProductId);
    });
    dialogEl.addEventListener('close', function () {
      if (dialogReturnFocus && document.contains(dialogReturnFocus)) dialogReturnFocus.focus();
      dialogReturnFocus = null;
    });
    return dialogEl;
  }

  function fillDialog(productId) {
    var next = location.pathname + location.search;
    var loginHref = 'account.html?mode=login&next=' + encodeURIComponent(next);
    var registerHref = 'account.html?mode=register&next=' + encodeURIComponent(next);
    dialogEl.querySelector('#favorite-dialog-title').textContent = window.I18N.t('favorites_login_title');
    dialogEl.querySelector('#favorite-dialog-body').textContent = window.I18N.t('favorites_login_body');
    var closeBtn = dialogEl.querySelector('.favorite-dialog-close');
    closeBtn.setAttribute('aria-label', window.I18N.t('dialog_close'));
    var cancelBtn = dialogEl.querySelector('.favorite-dialog-cancel');
    cancelBtn.textContent = window.I18N.t('admin_cancel');
    var login = dialogEl.querySelector('.favorite-dialog-login');
    login.textContent = window.I18N.t('favorites_login_login');
    login.href = loginHref;
    var register = dialogEl.querySelector('.favorite-dialog-register');
    register.textContent = window.I18N.t('favorites_login_register');
    register.href = registerHref;
  }

  function showFavoriteLoginDialog(productId, sourceEl) {
    ensureDialog();
    dialogProductId = productId;
    dialogReturnFocus = sourceEl || document.activeElement;
    fillDialog(productId);
    if (dialogEl.open) {
      dialogEl.close();
    }
    if (typeof dialogEl.showModal === 'function') dialogEl.showModal();
    else dialogEl.setAttribute('open', '');
    var login = dialogEl.querySelector('.favorite-dialog-login');
    if (login) login.focus();
  }

  function initFavorites() {
    refreshAuth().then(function () {
      applyPendingFavorite().then(function (applied) {
        if (!applied) updateFavoritesBadge();
      });
    });
  }
  document.addEventListener('DOMContentLoaded', initFavorites);

  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.favorite-toggle') : null;
    if (!btn) return;
    e.preventDefault();
    if (btn.disabled) return;
    var productId = parseInt(btn.getAttribute('data-favorite-id'), 10);
    if (!productId) return;
    getUser().then(function (user) {
      if (!user) {
        showFavoriteLoginDialog(productId, btn);
        return;
      }
      toggleFavorite(productId, btn);
    });
  });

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
    api: api, langQuery: langQuery, priceHtml: priceHtml, productCard: productCard, favoriteButton: favoriteButton,
    updateCartBadge: updateCartBadge, updateFavoritesBadge: updateFavoritesBadge,
    setUser: setUser, getUser: getUser, showFavoriteLoginDialog: showFavoriteLoginDialog,
    initMenu: initMenu, initNav: initNav, esc: esc,
  };
})();

document.addEventListener('DOMContentLoaded', function () {
  window.Store.initMenu();
  window.Store.initNav();
  window.Store.updateCartBadge();
});

document.addEventListener('langchange', function () {
  window.Store.updateCartBadge();
  var dialog = document.getElementById('favorite-login-dialog');
  if (dialog) {
    var title = dialog.querySelector('#favorite-dialog-title');
    if (title) title.textContent = window.I18N.t('favorites_login_title');
    var body = dialog.querySelector('#favorite-dialog-body');
    if (body) body.textContent = window.I18N.t('favorites_login_body');
    var closeBtn = dialog.querySelector('.favorite-dialog-close');
    if (closeBtn) closeBtn.setAttribute('aria-label', window.I18N.t('dialog_close'));
    var cancelBtn = dialog.querySelector('.favorite-dialog-cancel');
    if (cancelBtn) cancelBtn.textContent = window.I18N.t('admin_cancel');
    dialog.querySelectorAll('.favorite-dialog-login, .favorite-dialog-register').forEach(function (a) {
      if (a.classList.contains('favorite-dialog-login')) a.textContent = window.I18N.t('favorites_login_login');
      else a.textContent = window.I18N.t('favorites_login_register');
    });
  }
  document.querySelectorAll('.favorite-toggle').forEach(function (btn) {
    var active = btn.getAttribute('aria-pressed') === 'true';
    var label = window.I18N.t(active ? 'remove_favorite' : 'add_favorite');
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    var span = btn.querySelector('.favorite-toggle-label');
    if (span) span.textContent = window.I18N.t(active ? 'saved_favorite' : 'add_favorite');
  });
});
