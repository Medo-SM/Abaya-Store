// Account page: login/register toggle (tutorial style), profile + order history.
(function () {
  var LoginForm, RegForm, Indicator, errEl;
  function fmtDate(v) {
    var d = new Date(String(v).replace(' ', 'T') + 'Z');
    if (isNaN(d)) return v;
    var loc = I18N.getLang() === 'ar' ? 'ar-YE-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(d);
  }

  function showError(msg) { if (errEl) errEl.textContent = msg || ''; }

  function showAuthView() {
    document.getElementById('auth-view').style.display = '';
    document.getElementById('profile-view').style.display = 'none';
  }
  function showProfile(user) {
    document.getElementById('auth-view').style.display = 'none';
    var view = document.getElementById('profile-view');
    view.style.display = '';
    document.getElementById('welcome-text').textContent = I18N.t('welcome', { name: user.name });
    document.getElementById('admin-link').style.display = user.role === 'admin' ? '' : 'none';
    loadOrders(user);
  }

  function loadOrders(user) {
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
            return (ar ? i.name_ar : i.name_en) + ' (' + i.size + ') x' + i.quantity;
          }).join(', ');
          return '<div class="order-card"><strong>#' + o.id + '</strong> — ' +
            I18N.t('status_' + o.status) + '<br>' + Store.esc(items) +
            '<br>' + I18N.formatPrice(o.subtotal) + ' &middot; ' + fmtDate(o.created_at) + '</div>';
        }).join('');
      })
      .catch(function () { box.innerHTML = '<p>' + I18N.t('no_orders') + '</p>'; });
  }

  function refresh() {
    return Store.api('/api/auth/me').then(function (data) {
      if (data.user) showProfile(data.user); else showAuthView();
    }).catch(showAuthView);
  }

  function handleForm(form, url, after) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      showError('');
      var body = {};
      new FormData(form).forEach(function (v, k) { body[k] = v; });
      Store.api(url, { method: 'POST', body: body })
        .then(function (data) {
          Store.updateCartBadge();
          if (after) after(data);
          refresh();
        })
        .catch(function (err) { showError(err.message); });
    });
  }

  function dirSign() { return document.documentElement.dir === 'rtl' ? -1 : 1; }
  function login() { var d = dirSign(); RegForm.style.transform = 'translateX(' + (300 * d) + 'px)'; LoginForm.style.transform = 'translateX(' + (300 * d) + 'px)'; Indicator.style.transform = 'translateX(0px)'; }
  function register() { var d = dirSign(); RegForm.style.transform = 'translateX(0px)'; LoginForm.style.transform = 'translateX(' + (-300 * d) + 'px)'; Indicator.style.transform = 'translateX(' + (100 * d) + 'px)'; }

  document.addEventListener('DOMContentLoaded', function () {
    LoginForm = document.getElementById('login-form');
    RegForm = document.getElementById('register-form');
    Indicator = document.getElementById('indicator');
    errEl = document.getElementById('auth-error');
    if (!LoginForm) return;
    document.getElementById('login-tab').addEventListener('click', login);
    document.getElementById('register-tab').addEventListener('click', register);
    login();
    handleForm(LoginForm, '/api/auth/login');
    handleForm(RegForm, '/api/auth/register');
    document.getElementById('logout-btn').addEventListener('click', function () {
      Store.api('/api/auth/logout', { method: 'POST', body: {} }).then(function () {
        Store.updateCartBadge();
        showAuthView();
      });
    });
    refresh();
  });
  document.addEventListener('langchange', refresh);
})();
