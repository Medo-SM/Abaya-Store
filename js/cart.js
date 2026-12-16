// Cart page: list items, change quantities, remove, subtotal/total.
(function () {
  var content = null;

  function render(data) {
    if (!data.items.length) {
      content.innerHTML =
        '<p class="no-results">' + I18N.t('cart_empty') + '<br><br>' +
        '<a class="btn" href="product.html">' + I18N.t('cart_empty_btn') + ' <span class="arrow">&#8594;</span></a></p>';
      return;
    }
    var rows = data.items.map(function (item) {
      return '<tr>' +
        '<td><div class="cart-info">' +
          '<img src="' + item.image + '" alt="">' +
          '<div><p>' + Store.esc(item.name) + '</p>' +
          '<small>' + I18N.formatPrice(item.price) + ' &middot; ' + Store.esc(item.size) + '</small><br>' +
          '<a href="#" class="remove-item" data-id="' + item.cartId + '">' + I18N.t('cart_remove') + '</a></div>' +
        '</div></td>' +
        '<td><input type="number" class="qty-input" data-id="' + item.cartId + '" value="' + item.quantity + '" min="0" max="' + item.stock + '"></td>' +
        '<td>' + I18N.formatPrice(item.lineTotal) + '</td>' +
      '</tr>';
    }).join('');

    content.innerHTML =
      '<table>' +
        '<tr><th>' + I18N.t('cart_product') + '</th><th>' + I18N.t('cart_quantity') + '</th><th>' + I18N.t('cart_item_subtotal') + '</th></tr>' +
        rows +
      '</table>' +
      '<div class="total-price"><table>' +
        '<tr><td>' + I18N.t('cart_subtotal_label') + '</td><td>' + I18N.formatPrice(data.subtotal) + '</td></tr>' +
        '<tr><td>' + I18N.t('cart_total_label') + '</td><td>' + I18N.formatPrice(data.subtotal) + '</td></tr>' +
      '</table>' +
      '<p class="cart-note">' + I18N.t('cart_note') + '</p>' +
      '<a href="checkout.html" class="btn">' + I18N.t('cart_checkout') + ' <span class="arrow">&#8594;</span></a></div>';

    content.querySelectorAll('.qty-input').forEach(function (input) {
      input.addEventListener('change', function () {
        var qty = parseInt(input.value, 10);
        if (isNaN(qty) || qty < 0) qty = 0;
        Store.api('/api/cart/items/' + input.getAttribute('data-id'), { method: 'PATCH', body: { quantity: qty } })
          .then(function (d) { render(d); Store.updateCartBadge(); })
          .catch(function () { load(); });
      });
    });
    content.querySelectorAll('.remove-item').forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        Store.api('/api/cart/items/' + a.getAttribute('data-id'), { method: 'DELETE' })
          .then(function (d) { render(d); Store.updateCartBadge(); });
      });
    });
  }

  function load() {
    return Store.api('/api/cart?' + Store.langQuery())
      .then(render)
      .catch(function () {
        content.innerHTML = '<p class="no-results">' + I18N.t('cart_empty') + '</p>';
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    content = document.getElementById('cart-content');
    if (content) load();
  });
  document.addEventListener('langchange', function () { if (content) load(); });
})();
