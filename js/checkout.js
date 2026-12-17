// Checkout: COD form -> POST /api/orders -> confirmation with WhatsApp link.
(function () {
  var GOVERNORATES = [
    ["Sana'a City", 'cat_gov_sanaa_city'], ["Sana'a", 'cat_gov_sanaa'], ['Aden', 'cat_gov_aden'],
    ['Taiz', 'cat_gov_taiz'], ['Hodeidah', 'cat_gov_hodeidah'], ['Ibb', 'cat_gov_ibb'],
    ['Dhamar', 'cat_gov_dhamar'], ['Hadhramaut', 'cat_gov_hadhramaut'], ['Shabwah', 'cat_gov_shabwah'],
    ['Mahra', 'cat_gov_mahra'], ['Socotra', 'cat_gov_socotra'], ['Lahij', 'cat_gov_lahij'],
    ['Abyan', 'cat_gov_abyan'], ['Dhale', 'cat_gov_dhale'], ['Bayda', 'cat_gov_bayda'],
    ['Hajjah', 'cat_gov_hajjah'], ['Amran', 'cat_gov_amran'], ["Sa'dah", 'cat_gov_saadah'],
    ['Marib', 'cat_gov_marib'], ['Al Jawf', 'cat_gov_jawf'], ['Raymah', 'cat_gov_raymah'],
    ['Other', 'cat_gov_other'],
  ];

  function fillGovernorates() {
    var sel = document.getElementById('co-governorate');
    if (!sel) return;
    var prev = sel.value;
    var ar = I18N.getLang() === 'ar';
    var AR = {
      "Sana'a City": 'مدينة صنعاء', "Sana'a": 'محافظة صنعاء', Aden: 'عدن', Taiz: 'تعز', Hodeidah: 'الحديدة',
      Ibb: 'إب', Dhamar: 'ذمار', Hadhramaut: 'حضرموت', Shabwah: 'شبوة', Mahra: 'المهرة', Socotra: 'سقطرى',
      Lahij: 'لحج', Abyan: 'أبين', Dhale: 'الضالع', Bayda: 'البيضاء', Hajjah: 'حجة', Amran: 'عمران',
      "Sa'dah": 'صعدة', Marib: 'مأرب', 'Al Jawf': 'الجوف', Raymah: 'ريمة', Other: 'أخرى',
    };
    sel.innerHTML = '<option value="">' + I18N.t('select_governorate') + '</option>' +
      GOVERNORATES.map(function (g) {
        return '<option value="' + Store.esc(g[0]) + '">' + Store.esc(ar ? AR[g[0]] : g[0]) + '</option>';
      }).join('');
    if (prev) sel.value = prev;
  }

  function loadSummary() {
    var box = document.getElementById('checkout-summary');
    if (!box) return;
    var btn = document.getElementById('place-order-btn');
    Store.api('/api/cart?' + Store.langQuery()).then(function (data) {
      if (!data.items.length) {
        box.innerHTML = '<div class="empty-state empty-state--compact">' +
          '<h2>' + I18N.t('cart_empty') + '</h2>' +
          '<p>' + I18N.t('cart_empty_sub') + '</p>' +
          '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + '</a></div>';
        if (btn) btn.disabled = true;
        return;
      }
      if (btn) btn.disabled = false;
      var rows = data.items.map(function (i) {
        return '<div class="summary-item">' +
          '<div class="summary-item-info">' +
            '<span class="summary-item-name">' + Store.esc(i.name) + '</span>' +
            '<span class="summary-item-meta">' + I18N.t('size_label') + ': ' + Store.esc(i.size) +
              ' &middot; ' + I18N.t('quantity') + ': ' + i.quantity + '</span>' +
          '</div>' +
          '<span class="summary-item-price">' + I18N.formatPrice(i.lineTotal) + '</span>' +
        '</div>';
      }).join('');
      box.innerHTML = rows +
        '<div class="summary-row"><span>' + I18N.t('cart_subtotal_label') + '</span><span>' +
        I18N.formatPrice(data.subtotal) + '</span></div>' +
        '<div class="summary-row summary-total"><span>' + I18N.t('cart_total_label') + '</span><span>' +
        I18N.formatPrice(data.subtotal) + '</span></div>' +
        '<p class="cart-note">' + I18N.t('cart_note') + '</p>';
    }).catch(function () {
      box.innerHTML = '<p class="no-results">' + I18N.t('error_generic') + '</p>';
    });
  }

  function init() {
    fillGovernorates();
    loadSummary();
    var form = document.getElementById('checkout-form');
    var errEl = document.getElementById('checkout-error');
    var btn = document.getElementById('place-order-btn');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      errEl.textContent = '';
      var body = { locale: I18N.getLang() };
      new FormData(form).forEach(function (v, k) { body[k] = v; });
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      Store.api('/api/orders', { method: 'POST', body: body })
        .then(function (data) {
          try { sessionStorage.setItem('as_order', JSON.stringify(data)); } catch (err) {}
          Store.updateCartBadge();
          location.href = 'confirmation.html?order=' + data.order.id;
        })
        .catch(function (err) {
          errEl.textContent = err.message;
          if (errEl.focus) errEl.focus();
          btn.disabled = false;
          btn.removeAttribute('aria-busy');
        });
    });
  }

  document.addEventListener('DOMContentLoaded', init);
  document.addEventListener('langchange', function () {
    fillGovernorates();
    loadSummary();
    var errEl = document.getElementById('checkout-error');
    if (errEl) errEl.textContent = '';
  });
})();
