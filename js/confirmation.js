// Order confirmation: reads the just-placed order from sessionStorage.
(function () {
  function render() {
    var box = document.getElementById('confirmation-content');
    if (!box) return;
    var data = null;
    try { data = JSON.parse(sessionStorage.getItem('as_order') || 'null'); } catch (e) {}
    if (!data || !data.order) {
      box.innerHTML = '<p class="no-results">' + I18N.t('order_not_found') + '<br><br>' +
        '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + ' &#8594;</a></p>';
      return;
    }
    var ar = I18N.getLang() === 'ar';
    var o = data.order;
    var rows = (o.items || []).map(function (i) {
      return '<div class="summary-row"><span>' + Store.esc(ar ? i.name_ar : i.name_en) +
        ' (' + Store.esc(i.size) + ') ×' + i.quantity + '</span><span>' +
        I18N.formatPrice(i.price * i.quantity) + '</span></div>';
    }).join('');
    box.innerHTML =
      '<div class="confirmation-box">' +
        '<i class="fa-solid fa-circle-check confirmation-icon" aria-hidden="true"></i>' +
        '<h2>' + I18N.t('order_placed_title') + '</h2>' +
        '<p>' + I18N.t('order_number') + ': <strong>#' + o.id + '</strong></p>' +
        '<p>' + I18N.t('order_placed_sub') + '</p>' +
        rows +
        '<div class="summary-row summary-total"><span>' + I18N.t('cart_subtotal_label') + '</span><span>' +
          I18N.formatPrice(o.subtotal) + '</span></div>' +
        '<p class="cart-note">' + I18N.t('cart_note') + '</p>' +
        '<a class="btn whatsapp-btn" href="' + Store.esc(data.whatsappUrl) + '" target="_blank" rel="noopener">' +
          '<i class="fa-brands fa-whatsapp" aria-hidden="true"></i> ' + I18N.t('contact_send_whatsapp') + '</a> ' +
        '<a class="btn btn-secondary" href="index.html">' + I18N.t('back_home') + '</a>' +
      '</div>';
  }
  document.addEventListener('DOMContentLoaded', render);
  document.addEventListener('langchange', render);
})();
