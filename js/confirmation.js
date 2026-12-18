// Order confirmation: reads the just-placed order from sessionStorage and lets
// the customer record that they sent the WhatsApp order message.
(function () {
  var state = { initialized: false, sentAt: null, saving: false, error: false };

  function readData() {
    try { return JSON.parse(sessionStorage.getItem('as_order') || 'null'); } catch (e) { return null; }
  }
  function saveData(data) {
    try { sessionStorage.setItem('as_order', JSON.stringify(data)); } catch (e) {}
  }

  function render() {
    var box = document.getElementById('confirmation-content');
    if (!box) return;
    var data = readData();
    if (!data || !data.order) {
      box.innerHTML = '<div class="empty-state">' +
        '<h1>' + I18N.t('order_not_found') + '</h1>' +
        '<p>' + I18N.t('cart_empty_sub') + '</p>' +
        '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + '</a></div>';
      return;
    }
    if (!state.initialized) {
      state.sentAt = data.order.whatsapp_sent_at || null;
      state.initialized = true;
    }
    var ar = I18N.getLang() === 'ar';
    var o = data.order;
    var sent = !!state.sentAt;
    var hasToken = typeof data.whatsappToken === 'string' && data.whatsappToken.length > 0;
    var rows = (o.items || []).map(function (i) {
      return '<div class="summary-row confirmation-item"><span>' + Store.esc(ar ? i.name_ar : i.name_en) +
        ' (' + Store.esc(i.size) + ') ×' + i.quantity + '</span><span>' +
        I18N.formatPrice(i.price * i.quantity) + '</span></div>';
    }).join('');

    var waAction = '';
    var waNote = '';
    if (sent) {
      waNote = '<p class="confirmation-wa-status" id="confirmation-wa-status" role="status" tabindex="-1">' +
        '<i class="fa-solid fa-check" aria-hidden="true"></i> ' + I18N.t('wa_sent_done') + '</p>';
    } else if (hasToken) {
      waAction = '<button type="button" class="btn btn-secondary" id="confirmation-wa-confirm"' +
        (state.saving ? ' disabled aria-busy="true"' : '') + '>' +
        I18N.t(state.saving ? 'wa_sent_saving' : 'wa_sent_button') + '</button>';
    } else {
      waNote = '<p class="confirmation-wa-status confirmation-wa-status--muted" id="confirmation-wa-status">' +
        I18N.t('wa_sent_unavailable') + '</p>';
    }

    box.innerHTML =
      '<div class="confirmation-box">' +
        '<span class="confirmation-mark" aria-hidden="true"><i class="fa-solid fa-check"></i></span>' +
        '<h1>' + I18N.t('order_placed_title') + '</h1>' +
        '<p class="confirmation-order">' + I18N.t('order_number') + ': <strong>#' + o.id + '</strong></p>' +
        '<p class="confirmation-sub">' + I18N.t('order_placed_sub') + '</p>' +
        '<div class="confirmation-items">' + rows + '</div>' +
        '<div class="summary-row summary-total"><span>' + I18N.t('cart_total_label') + '</span><span>' +
          I18N.formatPrice(o.subtotal) + '</span></div>' +
        '<p class="cart-note">' + I18N.t('cart_note') + '</p>' +
        '<div class="confirmation-actions">' +
          '<a class="btn whatsapp-btn" id="confirmation-wa-link" href="' + Store.esc(data.whatsappUrl) + '" target="_blank" rel="noopener">' +
            '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> ' + I18N.t('contact_send_whatsapp') + '</a>' +
          waAction +
          '<a class="btn btn-secondary" href="index.html">' + I18N.t('back_home') + '</a>' +
        '</div>' +
        waNote +
        (state.error ? '<p class="form-error confirmation-wa-error" id="confirmation-wa-error" role="alert" tabindex="-1">' +
          I18N.t('wa_sent_error') + '</p>' : '') +
      '</div>';

    var confirmBtn = document.getElementById('confirmation-wa-confirm');
    if (confirmBtn) confirmBtn.addEventListener('click', function () { markSent(data); });
  }

  function markSent(data) {
    if (state.saving) return;
    state.saving = true;
    state.error = false;
    var btn = document.getElementById('confirmation-wa-confirm');
    if (btn) {
      btn.disabled = true;
      btn.setAttribute('aria-busy', 'true');
      btn.textContent = I18N.t('wa_sent_saving');
    }
    var previousError = document.getElementById('confirmation-wa-error');
    if (previousError) previousError.remove();
    Store.api('/api/orders/' + encodeURIComponent(data.order.id) + '/whatsapp-sent', {
      method: 'POST',
      body: { token: data.whatsappToken },
    }).then(function (res) {
      state.saving = false;
      state.sentAt = res.whatsapp_sent_at || new Date().toISOString();
      data.order.whatsapp_sent_at = state.sentAt;
      saveData(data);
      render();
      var status = document.getElementById('confirmation-wa-status');
      if (status && status.focus) status.focus();
    }).catch(function () {
      state.saving = false;
      state.error = true;
      render();
      var err = document.getElementById('confirmation-wa-error');
      if (err && err.focus) err.focus();
    });
  }

  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
