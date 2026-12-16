// Contact page: point the WhatsApp button at the configured shop number.
document.addEventListener('DOMContentLoaded', function () {
  var link = document.getElementById('wa-link');
  if (!link || !window.Store) return;
  Store.api('/api/settings')
    .then(function (s) {
      if (s.whatsapp_number) link.href = 'https://wa.me/' + s.whatsapp_number;
    })
    .catch(function () {});
});
