// Cart page: list items, change quantities, remove, subtotal/total.
(function () {
  var content = null;

  function showError(message) {
    var el = document.getElementById('cart-error');
    if (el) el.textContent = message || '';
  }

  function render(data) {
    if (!data.items.length) {
      content.innerHTML =
        '<div class="empty-state">' +
          '<h2>' + I18N.t('cart_empty') + '</h2>' +
          '<p>' + I18N.t('cart_empty_sub') + '</p>' +
          '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + '</a>' +
        '</div>';
      return;
    }
    var rows = data.items.map(function (item) {
      var removeLabel = I18N.t('remove_item', { name: item.name });
      var qtyLabel = I18N.t('cart_quantity') + ' — ' + item.name;
      var href = 'product-details.html?id=' + encodeURIComponent(item.productId || item.id || '');
      var qtyId = 'cart-qty-' + item.cartId;
      return '<li class="cart-item">' +
        '<div class="cart-item-media">' +
          '<img src="' + Store.esc(item.image) + '" alt="" loading="lazy" decoding="async">' +
        '</div>' +
        '<div class="cart-item-info">' +
          '<h3><a href="' + href + '">' + Store.esc(item.name) + '</a></h3>' +
          '<p class="cart-item-meta"><span>' + I18N.t('size_label') + ': ' + Store.esc(item.size) + '</span><span>' + I18N.formatPrice(item.price) + '</span></p>' +
          '<button type="button" class="link-button remove-item" data-id="' + item.cartId + '" aria-label="' + Store.esc(removeLabel) + '">' + I18N.t('cart_remove') + '</button>' +
        '</div>' +
        '<div class="cart-item-qty">' +
          '<label class="sr-only" for="' + qtyId + '">' + Store.esc(qtyLabel) + '</label>' +
          '<input id="' + qtyId + '" type="number" class="qty-input" data-id="' + item.cartId + '" value="' + item.quantity + '" min="1" max="' + item.stock + '" inputmode="numeric">' +
        '</div>' +
        '<p class="cart-item-total"><span class="sr-only">' + I18N.t('cart_item_subtotal') + '</span>' + I18N.formatPrice(item.lineTotal) + '</p>' +
      '</li>';
    }).join('');

    content.innerHTML =
      '<p class="form-error" id="cart-error" role="alert"></p>' +
      '<div class="cart-layout">' +
        '<div class="cart-items-col">' +
          '<ul class="cart-list">' + rows + '</ul>' +
        '</div>' +
        '<aside class="cart-summary" aria-labelledby="cart-summary-title">' +
          '<h2 class="panel-title" id="cart-summary-title">' + I18N.t('order_summary') + '</h2>' +
          '<div class="summary-row"><span>' + I18N.t('cart_subtotal_label') + '</span><span>' + I18N.formatPrice(data.subtotal) + '</span></div>' +
          '<div class="summary-row summary-total"><span>' + I18N.t('cart_total_label') + '</span><span>' + I18N.formatPrice(data.subtotal) + '</span></div>' +
          '<p class="cart-note">' + I18N.t('cart_note') + '</p>' +
          '<a href="checkout.html" class="btn cart-checkout-btn">' + I18N.t('cart_checkout') + '</a>' +
          '<a class="text-link cart-continue" href="product.html">' + I18N.t('cart_empty_btn') + '</a>' +
        '</aside>' +
      '</div>';

    content.querySelectorAll('.qty-input').forEach(function (input) {
      input.addEventListener('change', function () {
        var qty = parseInt(input.value, 10);
        if (isNaN(qty) || qty < 1) qty = 1;
        Store.api('/api/cart/items/' + input.getAttribute('data-id'), { method: 'PATCH', body: { quantity: qty } })
          .then(function (d) { render(d); Store.updateCartBadge(); })
          .catch(function (e) {
            load().then(function () { showError(e.message); });
          });
      });
    });
    content.querySelectorAll('.remove-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Store.api('/api/cart/items/' + btn.getAttribute('data-id'), { method: 'DELETE' })
          .then(function (d) { render(d); Store.updateCartBadge(); })
          .catch(function (e) {
            load().then(function () { showError(e.message); });
          });
      });
    });
  }

  function load() {
    return Store.api('/api/cart?' + Store.langQuery())
      .then(render)
      .catch(function () {
        content.innerHTML = '<p class="no-results">' + I18N.t('error_generic') + '</p>';
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    content = document.getElementById('cart-content');
    if (content) load();
  });
  document.addEventListener('langchange', function () { if (content) load(); });
})();
