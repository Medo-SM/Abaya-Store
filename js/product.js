// Single product page: gallery, size/quantity, add to cart, comments, related products.
(function () {
  var current = null;
  var comments = null;

  function freshComments(productId) {
    return {
      productId: productId,
      items: [],
      page: 0,
      pages: 1,
      total: 0,
      signedIn: false,
      myComment: null,
      loading: false,
      loaded: false,
      error: '',
      editingId: null,
      editingText: '',
      reportingId: null,
      statusMessage: '',
      statusIsError: false,
      focusTarget: '',
    };
  }

  function galleryFor(p) {
    if (Array.isArray(p.images) && p.images.length) return p.images;
    return p.image ? [p.image] : [];
  }

  function formatCommentDate(v) {
    var d = new Date(String(v || '').replace(' ', 'T') + 'Z');
    if (isNaN(d)) return v || '';
    var loc = I18N.getLang() === 'ar' ? 'ar-YE-u-nu-latn' : 'en-GB';
    return new Intl.DateTimeFormat(loc, { dateStyle: 'medium' }).format(d);
  }

  function render(data) {
    var p = data.product;
    current = p;
    document.title = p.name + ' - Abaya Store';
    var gallery = galleryFor(p);
    var thumbs = gallery.length > 1
      ? '<div class="small-img-row">' + gallery.map(function (src, i) {
          return '<button type="button" class="small-img-col" aria-label="' + Store.esc(I18N.t('view_photo', { n: i + 1 })) + '"' +
            (i === 0 ? ' aria-current="true"' : '') + '><img src="' + Store.esc(src) + '" class="small-img" alt=""></button>';
        }).join('') + '</div>'
      : '';
    var sizeOptions = p.sizes.map(function (s) {
      return '<option value="' + Store.esc(s) + '"' + (s === 'M' ? ' selected' : '') + '>' + Store.esc(s) + '</option>';
    }).join('');
    var stockHtml = p.stock > 0
      ? '<p class="detail-stock in-stock">' + I18N.t('in_stock') + ' (' + p.stock + ')</p>'
      : '<p class="detail-stock out-of-stock">' + I18N.t('out_of_stock') + '</p>';
    var catHref = 'product.html?category=' + encodeURIComponent(p.category);

    document.getElementById('product-detail').innerHTML =
      '<div class="product-gallery">' +
        '<div class="product-main-media">' +
          '<img src="' + Store.esc(gallery[0]) + '" id="ProductImg" alt="' + Store.esc(p.name) + '">' +
        '</div>' +
        thumbs +
      '</div>' +
      '<div class="product-summary">' +
        '<nav class="detail-breadcrumb" aria-label="' + Store.esc(I18N.t('breadcrumb_label')) + '">' +
          '<a href="product.html">' + I18N.t('nav_products') + '</a>' +
          ' <span class="crumb-sep" aria-hidden="true">/</span> ' +
          '<a href="' + catHref + '">' + Store.esc(p.categoryName || p.category) + '</a>' +
        '</nav>' +
        '<h1>' + Store.esc(p.name) + '</h1>' +
        '<p class="detail-price">' + Store.priceHtml(p) + '</p>' +
        stockHtml +
        '<div class="detail-purchase">' +
          '<div class="detail-field">' +
            '<label for="size-select">' + I18N.t('select_size') + '</label>' +
            '<select id="size-select">' + sizeOptions + '</select>' +
          '</div>' +
          '<div class="detail-field detail-field--qty">' +
            '<label for="qty-input">' + I18N.t('quantity') + '</label>' +
            '<input type="number" id="qty-input" value="1" min="1" max="' + Math.max(1, p.stock) + '" inputmode="numeric">' +
          '</div>' +
        '</div>' +
        '<button type="button" class="btn" id="add-btn"' + (p.stock > 0 ? '' : ' disabled') + '>' + I18N.t('add_to_cart') + '</button>' +
        Store.favoriteButton(p, 'btn btn-secondary detail-favorite-btn', true) +
        '<p class="form-error" id="add-error" role="alert"></p>' +
        '<div class="detail-description">' +
          '<h2>' + I18N.t('product_details') + '</h2>' +
          '<p>' + Store.esc(p.description) + '</p>' +
          '<ul class="detail-notes">' +
            '<li>' + I18N.t('detail_cod') + '</li>' +
            '<li>' + I18N.t('detail_whatsapp') + '</li>' +
          '</ul>' +
        '</div>' +
      '</div>';

    document.querySelectorAll('.small-img-col').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var img = btn.querySelector('img');
        if (!img) return;
        document.getElementById('ProductImg').src = img.src;
        document.querySelectorAll('.small-img-col').forEach(function (b) {
          if (b === btn) b.setAttribute('aria-current', 'true');
          else b.removeAttribute('aria-current');
        });
      });
    });

    var btn = document.getElementById('add-btn');
    var errEl = document.getElementById('add-error');
    if (btn && p.stock > 0) {
      btn.addEventListener('click', function () {
        var size = document.getElementById('size-select').value;
        var qty = parseInt(document.getElementById('qty-input').value, 10) || 1;
        errEl.textContent = '';
        btn.disabled = true;
        Store.api('/api/cart', { method: 'POST', body: { productId: p.id, size: size, quantity: qty } })
          .then(function () { location.href = 'cart.html'; })
          .catch(function (e) {
            errEl.textContent = e.message;
            btn.disabled = false;
          });
      });
    }

    document.getElementById('related-products').innerHTML =
      data.related.map(Store.productCard).join('');
  }

  // ---- comments ----
  function renderCommentForm(mode, value) {
    var editing = mode === 'edit';
    return '<form id="' + (editing ? 'comment-edit-form' : 'comment-new-form') + '" class="comment-form">' +
      '<label for="comment-input">' + I18N.t(editing ? 'comment_edit_label' : 'comment_write_label') + '</label>' +
      '<textarea id="comment-input" name="text" rows="3" maxlength="1000" required placeholder="' + Store.esc(I18N.t('comment_placeholder')) + '">' +
        Store.esc(value || '') +
      '</textarea>' +
      '<p class="form-error" id="comment-form-error" role="alert"></p>' +
      '<div class="comment-form-actions">' +
        '<button type="submit" class="btn">' + I18N.t(editing ? 'comment_save' : 'comment_post') + '</button>' +
        (editing ? '<button type="button" class="btn btn-secondary" id="comment-cancel-edit">' + I18N.t('comment_cancel') + '</button>' : '') +
      '</div>' +
    '</form>';
  }

  function renderReportForm(commentId) {
    var reasons = ['spam', 'offensive', 'misleading', 'other'].map(function (r) {
      return '<option value="' + r + '">' + I18N.t('report_reason_' + r) + '</option>';
    }).join('');
    return '<form class="comment-report-form" data-comment-id="' + Store.esc(commentId) + '">' +
      '<fieldset>' +
        '<legend>' + I18N.t('comment_report_title') + '</legend>' +
        '<label for="report-reason-' + commentId + '">' + I18N.t('comment_report_reason') + '</label>' +
        '<select id="report-reason-' + commentId + '" name="reason" required>' + reasons + '</select>' +
        '<label for="report-details-' + commentId + '">' + I18N.t('comment_report_details') + '</label>' +
        '<textarea id="report-details-' + commentId + '" name="details" rows="2" maxlength="300"></textarea>' +
        '<p class="form-error" role="alert"></p>' +
        '<div class="comment-form-actions">' +
          '<button type="submit" class="btn btn-small">' + I18N.t('comment_report_submit') + '</button>' +
          '<button type="button" class="btn btn-secondary btn-small comment-report-cancel">' + I18N.t('comment_cancel') + '</button>' +
        '</div>' +
      '</fieldset>' +
    '</form>';
  }

  function renderCommentCard(c) {
    var badges = '';
    if (c.verifiedPurchase) badges += '<span class="comment-badge comment-badge--verified">' + I18N.t('comment_verified') + '</span>';
    if (c.size) badges += '<span class="comment-badge">' + Store.esc(I18N.t('comment_size', { size: c.size })) + '</span>';
    if (c.mine) badges += '<span class="comment-badge comment-badge--mine">' + I18N.t('comment_yours') + '</span>';
    var edited = c.updatedAt ? ' <span class="comment-edited">' + I18N.t('comment_edited') + '</span>' : '';
    var actions = '';
    if (c.mine) {
      actions = '<div class="comment-actions">' +
        '<button type="button" class="comment-action comment-edit-btn" data-id="' + c.id + '">' + I18N.t('comment_edit') + '</button>' +
        '<button type="button" class="comment-action comment-delete-btn" data-id="' + c.id + '">' + I18N.t('comment_delete') + '</button>' +
      '</div>';
    } else if (comments.signedIn) {
      actions = c.reportedByMe
        ? '<div class="comment-actions"><span class="comment-reported">' + I18N.t('comment_reported') + '</span></div>'
        : '<div class="comment-actions"><button type="button" class="comment-action comment-report-btn" data-id="' + c.id + '">' + I18N.t('comment_report') + '</button></div>';
    }
    var reportForm = comments.reportingId === c.id ? renderReportForm(c.id) : '';
    return '<article class="comment-card' + (c.mine ? ' is-mine' : '') + '" data-comment-id="' + c.id + '">' +
      '<header class="comment-card-head">' +
        '<div class="comment-author">' +
          '<strong>' + Store.esc(c.userName) + '</strong>' + badges +
        '</div>' +
        '<span class="comment-date">' + Store.esc(formatCommentDate(c.createdAt)) + edited + '</span>' +
      '</header>' +
      '<p class="comment-text">' + Store.esc(c.text) + '</p>' +
      actions +
      reportForm +
    '</article>';
  }

  function renderComments() {
    var box = document.getElementById('product-comments');
    if (!box || !current || !comments) return;
    var html = '<div class="comments-head">' +
      '<h2 class="comments-title" id="comments-title">' + I18N.t('comments_title') + '</h2>' +
      '<p class="comments-sub" id="comments-sub">' + Store.esc(I18N.t('comments_count', { n: comments.total })) + '</p>' +
    '</div>';
    if (comments.statusMessage) {
      html += '<p class="' + (comments.statusIsError ? 'form-error' : 'form-success') + ' comments-notice" role="status" aria-live="polite">' +
        Store.esc(comments.statusMessage) + '</p>';
    }
    if (comments.loaded) {
      if (!comments.signedIn) {
        html += '<div class="comment-login-prompt">' +
          '<p>' + I18N.t('comments_login_prompt') + '</p>' +
          '<a class="btn btn-secondary" href="account.html">' + I18N.t('comments_sign_in') + '</a>' +
        '</div>';
      } else if (comments.editingId) {
        html += renderCommentForm('edit', comments.editingText);
      } else if (!comments.myComment) {
        html += renderCommentForm('new', '');
      }
    }
    if (comments.error) {
      html += '<p class="form-error">' + Store.esc(comments.error) + '</p>';
    }
    if (!comments.loaded && comments.loading) {
      html += '<p class="comments-empty">' + I18N.t('loading') + '</p>';
    } else if (comments.loaded && !comments.items.length) {
      html += '<p class="comments-empty">' + I18N.t('comments_empty') + '</p>';
    } else if (comments.items.length) {
      html += '<div class="comment-list">' + comments.items.map(renderCommentCard).join('') + '</div>';
      if (comments.page < comments.pages) {
        html += '<button type="button" class="btn btn-secondary comments-more" id="comments-more"' +
          (comments.loading ? ' disabled aria-busy="true"' : '') + '>' +
          I18N.t(comments.loading ? 'loading' : 'comments_show_more') + '</button>';
      }
    }
    box.innerHTML = html;
    wireCommentEvents(box);
    if (comments.focusTarget) {
      var target = document.getElementById(comments.focusTarget);
      comments.focusTarget = '';
      if (target) target.focus();
    }
  }

  function findComment(id) {
    if (!comments) return null;
    for (var i = 0; i < comments.items.length; i++) {
      if (comments.items[i].id === id) return comments.items[i];
    }
    return null;
  }

  function loadComments(productId, opts) {
    if (!comments || !comments.productId) return;
    var append = !!(opts && opts.append);
    if (comments.loading) return;
    var page = append ? comments.page + 1 : 1;
    comments.loading = true;
    comments.error = '';
    if (append) renderComments();
    else {
      comments.loaded = false;
      renderComments();
    }
    Store.api('/api/products/' + encodeURIComponent(comments.productId) + '/comments?page=' + page + '&perPage=5')
      .then(function (data) {
        comments.loading = false;
        comments.loaded = true;
        comments.signedIn = !!data.signedIn;
        comments.myComment = data.myComment || null;
        comments.total = data.total || 0;
        comments.page = data.page || 1;
        comments.pages = data.pages || 1;
        comments.items = (append ? comments.items : []).concat(data.comments || []);
        renderComments();
      })
      .catch(function (e) {
        comments.loading = false;
        comments.loaded = true;
        comments.error = e.message || I18N.t('error_generic');
        renderComments();
      });
  }

  function reloadComments(message, isError) {
    if (!comments) return;
    comments.statusMessage = message || '';
    comments.statusIsError = !!isError;
    comments.reportingId = null;
    loadComments(comments.productId, {});
  }

  function wireCommentEvents(box) {
    var form = box.querySelector('#comment-new-form, #comment-edit-form');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var textarea = form.querySelector('#comment-input');
        var errEl = form.querySelector('#comment-form-error');
        var text = (textarea && textarea.value || '').trim();
        if (text.length < 2) {
          if (errEl) errEl.textContent = I18N.t('comment_too_short');
          return;
        }
        if (text.length > 1000) {
          if (errEl) errEl.textContent = I18N.t('comment_too_long');
          return;
        }
        var editingId = comments.editingId;
        var submit = form.querySelector('button[type="submit"]');
        if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
        var req = editingId
          ? Store.api('/api/comments/' + editingId, { method: 'PUT', body: { text: text } })
          : Store.api('/api/products/' + comments.productId + '/comments', { method: 'POST', body: { text: text } });
        req.then(function () {
          comments.editingId = null;
          comments.editingText = '';
          reloadComments(I18N.t(editingId ? 'comment_updated' : 'comment_posted'), false);
        }).catch(function (err) {
          if (errEl) errEl.textContent = err.message;
          if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
        });
      });
    }
    var cancelEdit = box.querySelector('#comment-cancel-edit');
    if (cancelEdit) cancelEdit.addEventListener('click', function () {
      comments.editingId = null;
      comments.editingText = '';
      renderComments();
    });
    box.querySelectorAll('.comment-edit-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = parseInt(btn.getAttribute('data-id'), 10);
        var c = findComment(id);
        if (!c) return;
        comments.editingId = id;
        comments.editingText = c.text;
        comments.reportingId = null;
        comments.focusTarget = 'comment-input';
        renderComments();
      });
    });
    box.querySelectorAll('.comment-delete-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = parseInt(btn.getAttribute('data-id'), 10);
        if (!confirm(I18N.t('comment_delete_confirm'))) return;
        btn.disabled = true;
        Store.api('/api/comments/' + id, { method: 'DELETE' })
          .then(function () {
            if (comments.editingId === id) { comments.editingId = null; comments.editingText = ''; }
            reloadComments(I18N.t('comment_deleted'), false);
          })
          .catch(function (err) {
            btn.disabled = false;
            reloadComments(err.message, true);
          });
      });
    });
    box.querySelectorAll('.comment-report-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var id = parseInt(btn.getAttribute('data-id'), 10);
        comments.reportingId = id;
        comments.focusTarget = 'report-reason-' + id;
        renderComments();
      });
    });
    var reportForm = box.querySelector('.comment-report-form');
    if (reportForm) {
      reportForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var id = reportForm.getAttribute('data-comment-id');
        var reason = reportForm.querySelector('[name="reason"]').value;
        var details = reportForm.querySelector('[name="details"]').value;
        var errEl = reportForm.querySelector('.form-error');
        var submit = reportForm.querySelector('button[type="submit"]');
        if (submit) { submit.disabled = true; submit.setAttribute('aria-busy', 'true'); }
        Store.api('/api/comments/' + encodeURIComponent(id) + '/report', {
          method: 'POST',
          body: { reason: reason, details: details },
        }).then(function () {
          reloadComments(I18N.t('comment_report_sent'), false);
        }).catch(function (err) {
          if (errEl) errEl.textContent = err.message;
          if (submit) { submit.disabled = false; submit.removeAttribute('aria-busy'); }
        });
      });
    }
    var reportCancel = box.querySelector('.comment-report-cancel');
    if (reportCancel) reportCancel.addEventListener('click', function () {
      comments.reportingId = null;
      renderComments();
    });
    var more = box.querySelector('#comments-more');
    if (more) more.addEventListener('click', function () {
      loadComments(comments.productId, { append: true });
    });
  }

  function load() {
    var id = new URLSearchParams(location.search).get('id') || '1';
    comments = freshComments(null);
    var commentsBox = document.getElementById('product-comments');
    if (commentsBox) commentsBox.innerHTML = '';
    Store.api('/api/products/' + encodeURIComponent(id) + '?' + Store.langQuery())
      .then(function (data) {
        render(data);
        comments = freshComments(data.product.id);
        loadComments(data.product.id, {});
      })
      .catch(function () {
        current = null;
        document.getElementById('product-detail').innerHTML =
          '<p class="no-results">' + I18N.t('product_not_found') + '</p>';
        var related = document.getElementById('related-products');
        if (related) related.innerHTML = '';
      });
  }

  document.addEventListener('DOMContentLoaded', load);
  document.addEventListener('langchange', load);
})();
