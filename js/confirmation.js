// Order confirmation: reads the just-placed order from sessionStorage.
(function () {
  function render() {
    var box = document.getElementById('confirmation-content');
    if (!box) return;
    var data = null;
    try { data = JSON.parse(sessionStorage.getItem('as_order') || 'null'); } catch (e) {}
    if (!data || !data.order) {
      box.innerHTML = '<div class="empty-state">' +
        '<h2>' + I18N.t('order_not_found') + '</h2>' +
        '<p>' + I18N.t('cart_empty_sub') + '</p>' +
        '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + '</a></div>';
      return;
    }
    var ar = I18N.getLang() === 'ar';
    var o = data.order;
    var rows = (o.items || []).map(function (i) {
      return '<div class="summary-row confirmation-item"><span>' + Store.esc(ar ? i.name_ar : i.name_en) +
        ' (' + Store.esc(i.size) + ') ×' + i.quantity + '</span><span>' +
        I18N.formatPrice(i.price * i.quantity) + '</span></div>';
    }).join('');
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
          '<a class="btn whatsapp-btn" href="' + Store.esc(data.whatsappUrl) + '" target="_blank" rel="noopener">' +
            '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> ' + I18N.t('contact_send_whatsapp') + '</a>' +
          '<a class="btn btn-secondary" href="index.html">' + I18N.t('back_home') + '</a>' +
        '</div>' +
      '</div>';
  }
  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
