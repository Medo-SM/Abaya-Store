// Shared storefront helpers: API, product cards, favorites, cart badge, menu.
window.Store = (function () {
  var authUser = null;
  var authPromise = null;
  var providersPromise = null;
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
          if (data.code) err.code = data.code;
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

  function googleSvg() {
    return '<svg class="social-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
      '<path fill="#4285F4" d="M21.35 11.1h-9.18v3.5h5.27c-.23 1.48-1.73 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.8 0 3.01.77 3.7 1.43l2.52-2.44C16.72 3.6 14.36 2.5 12.17 2.5 7.03 2.5 2.85 6.67 2.85 11.8s4.18 9.3 9.32 9.3c5.38 0 8.95-3.78 8.95-9.1 0-.61-.07-1.08-.15-1.54z"/>' +
      '<path fill="#34A853" d="M4.1 7.3l3.05 2.24c.83-1.83 2.53-3.13 4.99-3.13 1.8 0 3.01.77 3.7 1.43l2.52-2.44C16.72 3.6 14.36 2.5 12.17 2.5 8.55 2.5 5.44 4.55 4.1 7.3z"/>' +
      '<path fill="#FBBC05" d="M12.17 21.1c2.2 0 4.14-.79 5.53-2.15l-2.83-2.3c-.77.52-1.79.87-2.7.87-2.46 0-4.55-1.59-5.29-3.76l-3.1 2.39c1.37 2.89 4.56 4.95 8.39 4.95z"/>' +
      '<path fill="#EA4335" d="M2.85 11.8c0 .69.09 1.36.25 2l3.1-2.39a5.66 5.66 0 0 1 0-3.87l-3.1-2.39a9.18 9.18 0 0 0-.25 6.65z"/>' +
      '</svg>';
  }

  function appleSvg() {
    return '<svg class="social-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">' +
      '<path fill="currentColor" d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.18-1.73-1.35-.14-2.64.8-3.33.8-.69 0-1.75-.78-2.87-.76-1.48.02-2.84.86-3.6 2.18-1.53 2.66-.39 6.6 1.1 8.76.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.32 0 1.7.71 2.86.69 1.18-.02 1.93-1.07 2.65-2.14.83-1.23 1.17-2.42 1.19-2.48-.03-.01-2.29-.88-2.3-3.5zM14.3 5.98c.6-.73 1.01-1.74.9-2.75-.87.04-1.93.58-2.55 1.31-.56.64-1.05 1.68-.92 2.67.97.08 1.96-.49 2.57-1.23z"/>' +
      '</svg>';
  }

  function getAuthProviders() {
    if (!providersPromise) {
      providersPromise = api('/api/auth/providers')
        .then(function (data) { return { google: !!data.google, apple: !!data.apple }; })
        .catch(function () { return { google: false, apple: false }; });
    }
    return providersPromise;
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
        '<span class="favorite-dialog-handle" aria-hidden="true"></span>' +
        '<button type="button" class="favorite-dialog-close" data-favorite-dialog-close aria-label="">&times;</button>' +
        '<span class="favorite-dialog-icon" aria-hidden="true">' + heartSvg() + '</span>' +
        '<h2 id="favorite-dialog-title"></h2>' +
        '<p id="favorite-dialog-body"></p>' +
        '<div class="favorite-dialog-social" hidden>' +
          '<a class="btn btn-social favorite-dialog-google" href="#" hidden>' + googleSvg() + '<span></span></a>' +
          '<a class="btn btn-social favorite-dialog-apple" href="#" hidden>' + appleSvg() + '<span></span></a>' +
        '</div>' +
        '<p class="social-divider favorite-dialog-divider" hidden><span></span></p>' +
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
    dialogEl.querySelectorAll('.favorite-dialog-social a').forEach(function (link) {
      link.addEventListener('click', function () {
        if (dialogProductId) savePendingFavorite(dialogProductId);
      });
    });
    dialogEl.addEventListener('close', function () {
      if (dialogReturnFocus && document.contains(dialogReturnFocus)) dialogReturnFocus.focus();
      dialogReturnFocus = null;
    });
    return dialogEl;
  }

  function applyDialogTexts() {
    if (!dialogEl) return;
    var next = location.pathname + location.search;
    var nextParam = '?next=' + encodeURIComponent(next);
    dialogEl.querySelector('#favorite-dialog-title').textContent = window.I18N.t('favorites_login_title');
    dialogEl.querySelector('#favorite-dialog-body').textContent = window.I18N.t('favorites_login_body');
    var closeBtn = dialogEl.querySelector('.favorite-dialog-close');
    closeBtn.setAttribute('aria-label', window.I18N.t('dialog_close'));
    var cancelBtn = dialogEl.querySelector('.favorite-dialog-cancel');
    cancelBtn.textContent = window.I18N.t('admin_cancel');
    var login = dialogEl.querySelector('.favorite-dialog-login');
    login.textContent = window.I18N.t('favorites_login_login');
    login.href = 'account.html?mode=login&next=' + encodeURIComponent(next);
    var register = dialogEl.querySelector('.favorite-dialog-register');
    register.textContent = window.I18N.t('favorites_login_register');
    register.href = 'account.html?mode=register&next=' + encodeURIComponent(next);
    var google = dialogEl.querySelector('.favorite-dialog-google');
    google.href = '/api/auth/oauth/google/start' + nextParam;
    google.setAttribute('aria-label', window.I18N.t('auth_continue_google'));
    google.querySelector('span').textContent = window.I18N.t('auth_continue_google');
    var apple = dialogEl.querySelector('.favorite-dialog-apple');
    apple.href = '/api/auth/oauth/apple/start' + nextParam;
    apple.setAttribute('aria-label', window.I18N.t('auth_continue_apple'));
    apple.querySelector('span').textContent = window.I18N.t('auth_continue_apple');
    dialogEl.querySelector('.favorite-dialog-divider span').textContent = window.I18N.t('auth_or_email');
  }

  function applyDialogProviders(providers) {
    if (!dialogEl) return;
    var google = dialogEl.querySelector('.favorite-dialog-google');
    var apple = dialogEl.querySelector('.favorite-dialog-apple');
    var social = dialogEl.querySelector('.favorite-dialog-social');
    var divider = dialogEl.querySelector('.favorite-dialog-divider');
    google.hidden = !providers.google;
    apple.hidden = !providers.apple;
    social.hidden = !(providers.google || providers.apple);
    divider.hidden = social.hidden;
  }

  function showFavoriteLoginDialog(productId, sourceEl) {
    ensureDialog();
    dialogProductId = productId;
    dialogReturnFocus = sourceEl || document.activeElement;
    applyDialogTexts();
    if (dialogEl.open) {
      dialogEl.close();
    }
    if (typeof dialogEl.showModal === 'function') dialogEl.showModal();
    else dialogEl.setAttribute('open', '');
    getAuthProviders().then(applyDialogProviders);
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
    getAuthProviders: getAuthProviders, refreshDialogTexts: applyDialogTexts,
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
  if (window.Store.refreshDialogTexts) window.Store.refreshDialogTexts();
  document.querySelectorAll('.favorite-toggle').forEach(function (btn) {
    var active = btn.getAttribute('aria-pressed') === 'true';
    var label = window.I18N.t(active ? 'remove_favorite' : 'add_favorite');
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    var span = btn.querySelector('.favorite-toggle-label');
    if (span) span.textContent = window.I18N.t(active ? 'saved_favorite' : 'add_favorite');
  });
});
