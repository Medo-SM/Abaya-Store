// Contact page: point the WhatsApp and email links at the configured settings.
document.addEventListener('DOMContentLoaded', function () {
  var link = document.getElementById('wa-link');
  var emailLink = document.getElementById('contact-email-link');
  if ((!link && !emailLink) || !window.Store) return;
  Store.api('/api/settings')
    .then(function (s) {
      if (link && s.whatsapp_number) link.href = 'https://wa.me/' + s.whatsapp_number;
      if (emailLink && s.contact_email) {
        emailLink.href = 'mailto:' + s.contact_email;
        emailLink.textContent = s.contact_email;
      }
    })
    .catch(function () {});
});
