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
        '<p class="no-results">' + I18N.t('cart_empty') + '<br><br>' +
        '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + ' <span class="arrow" aria-hidden="true">&#8594;</span></a></p>';
      return;
    }
    var rows = data.items.map(function (item) {
      var removeLabel = I18N.t('remove_item', { name: item.name });
      var qtyLabel = I18N.t('cart_quantity') + ' — ' + item.name;
      return '<tr>' +
        '<td><div class="cart-info">' +
          '<img src="' + Store.esc(item.image) + '" alt="' + Store.esc(item.name) + '">' +
          '<div><p>' + Store.esc(item.name) + '</p>' +
          '<small>' + I18N.formatPrice(item.price) + ' &middot; ' + Store.esc(item.size) + '</small><br>' +
          '<button type="button" class="link-button remove-item" data-id="' + item.cartId + '" aria-label="' + Store.esc(removeLabel) + '">' + I18N.t('cart_remove') + '</button></div>' +
        '</div></td>' +
        '<td><input type="number" class="qty-input" data-id="' + item.cartId + '" value="' + item.quantity + '" min="1" max="' + item.stock + '" inputmode="numeric" aria-label="' + Store.esc(qtyLabel) + '"></td>' +
        '<td>' + I18N.formatPrice(item.lineTotal) + '</td>' +
      '</tr>';
    }).join('');

    content.innerHTML =
      '<p class="form-error" id="cart-error" role="alert"></p>' +
      '<table>' +
        '<caption class="sr-only">' + I18N.t('cart_title') + '</caption>' +
        '<thead><tr><th scope="col">' + I18N.t('cart_product') + '</th><th scope="col">' + I18N.t('cart_quantity') + '</th><th scope="col">' + I18N.t('cart_item_subtotal') + '</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '<div class="total-price"><table>' +
        '<tbody>' +
        '<tr><td>' + I18N.t('cart_subtotal_label') + '</td><td>' + I18N.formatPrice(data.subtotal) + '</td></tr>' +
        '<tr><td>' + I18N.t('cart_total_label') + '</td><td>' + I18N.formatPrice(data.subtotal) + '</td></tr>' +
        '</tbody>' +
      '</table>' +
      '<p class="cart-note">' + I18N.t('cart_note') + '</p>' +
      '<a href="checkout.html" class="btn">' + I18N.t('cart_checkout') + ' <span class="arrow" aria-hidden="true">&#8594;</span></a>';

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
