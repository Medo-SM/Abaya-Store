// Account page: login/register toggle (tutorial style), profile + order history.
(function () {
  var LoginForm, RegForm, errEl;
  var currentMode = 'login';
  var nextUrl = null;

  function readNextUrl() {
    var raw = new URLSearchParams(location.search).get('next');
    if (!raw) return null;
    try {
      var url = new URL(raw, location.origin);
      if (url.origin !== location.origin) return null;
      return url.pathname + url.search + url.hash;
    } catch (e) {
      return null;
    }
  }

  function fmtDate(v) {
    var d = new Date(String(v).replace(' ', 'T') + 'Z');
    if (isNaN(d)) return v;
    var loc = I18N.getLang() === 'ar' ? 'ar-YE-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(d);
  }

  function showError(msg) { if (errEl) errEl.textContent = msg || ''; }

  function setInactive(form, inactive) {
    form.inert = inactive;
    if (inactive) form.setAttribute('aria-hidden', 'true');
    else form.removeAttribute('aria-hidden');
  }

  function setMode(mode) {
    currentMode = mode === 'register' ? 'register' : 'login';
    var showRegister = currentMode === 'register';
    LoginForm.hidden = showRegister;
    RegForm.hidden = !showRegister;
    setInactive(LoginForm, showRegister);
    setInactive(RegForm, !showRegister);
    var loginTab = document.getElementById('login-tab');
    var registerTab = document.getElementById('register-tab');
    if (loginTab) {
      loginTab.setAttribute('aria-selected', showRegister ? 'false' : 'true');
      loginTab.tabIndex = showRegister ? -1 : 0;
    }
    if (registerTab) {
      registerTab.setAttribute('aria-selected', showRegister ? 'true' : 'false');
      registerTab.tabIndex = showRegister ? 0 : -1;
    }
    showError('');
  }
  function login() { setMode('login'); }
  function register() { setMode('register'); }

  function showAuthView() {
    document.getElementById('auth-view').hidden = false;
    document.getElementById('profile-view').hidden = true;
    setMode(currentMode);
  }
  function showProfile(user) {
    document.getElementById('auth-view').hidden = true;
    document.getElementById('profile-view').hidden = false;
    document.getElementById('welcome-text').textContent = I18N.t('welcome', { name: user.name });
    document.getElementById('admin-link').hidden = user.role !== 'admin';
    loadOrders();
  }

  function loadOrders() {
    var box = document.getElementById('my-orders');
    box.innerHTML = '<p>' + I18N.t('loading') + '</p>';
    Store.api('/api/orders/mine')
      .then(function (data) {
        if (!data.orders.length) {
          box.innerHTML = '<p>' + I18N.t('no_orders') + '</p>';
          return;
        }
        box.innerHTML = data.orders.map(function (o) {
          var ar = I18N.getLang() === 'ar';
          var items = o.items.map(function (i) {
            return Store.esc(ar ? i.name_ar : i.name_en) + ' (' + Store.esc(i.size) + ') ×' + i.quantity;
          }).join(', ');
          return '<article class="order-card">' +
            '<div class="order-card-head"><strong>#' + o.id + '</strong>' +
              '<span class="order-status status-' + Store.esc(o.status) + '">' + I18N.t('status_' + o.status) + '</span></div>' +
            '<p class="order-card-items">' + items + '</p>' +
            '<div class="order-card-foot"><span>' + I18N.formatPrice(o.subtotal) + '</span><span>' + fmtDate(o.created_at) + '</span></div>' +
            '</article>';
        }).join('');
      })
      .catch(function () { box.innerHTML = '<p>' + I18N.t('error_generic') + '</p>'; });
  }

  function refresh() {
    return Store.api('/api/auth/me').then(function (data) {
      Store.setUser(data.user || null);
      if (data.user) showProfile(data.user); else showAuthView();
    }).catch(showAuthView);
  }

  function handleForm(form, url) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      showError('');
      var body = {};
      new FormData(form).forEach(function (v, k) { body[k] = v; });
      var btn = form.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      Store.api(url, { method: 'POST', body: body })
        .then(function (data) {
          Store.setUser(data.user || null);
          Store.updateCartBadge();
          if (btn) btn.disabled = false;
          if (nextUrl) {
            location.href = nextUrl;
            return;
          }
          refresh();
        })
        .catch(function (err) {
          showError(err.message);
          if (btn) btn.disabled = false;
        });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    LoginForm = document.getElementById('login-form');
    RegForm = document.getElementById('register-form');
    errEl = document.getElementById('auth-error');
    if (!LoginForm) return;
    nextUrl = readNextUrl();
    if (new URLSearchParams(location.search).get('mode') === 'register') currentMode = 'register';
    var loginTab = document.getElementById('login-tab');
    var registerTab = document.getElementById('register-tab');
    loginTab.addEventListener('click', login);
    registerTab.addEventListener('click', register);
    [loginTab, registerTab].forEach(function (tab, idx) {
      tab.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        var next = idx === 0 ? registerTab : loginTab;
        if (next === loginTab) login(); else register();
        next.focus();
      });
    });
    setMode(currentMode);
    handleForm(LoginForm, '/api/auth/login');
    handleForm(RegForm, '/api/auth/register');
    document.getElementById('logout-btn').addEventListener('click', function () {
      Store.api('/api/auth/logout', { method: 'POST', body: {} }).then(function () {
        Store.setUser(null);
        Store.updateCartBadge();
        currentMode = 'login';
        showAuthView();
      });
    });
    refresh();
  });
  document.addEventListener('langchange', refresh);
})();
