// Bilingual EN/AR support. Language persists in localStorage ('as_lang').
// Static text: data-i18n="key" (text), data-i18n-html="key" (innerHTML),
// data-i18n-ph="key" (placeholder). Dynamic code uses I18N.t(key).
(function () {
  var DICT = {
    en: {
      nav_home: 'Home', nav_products: 'Products', nav_about: 'About', nav_contact: 'Contact', nav_account: 'Account', nav_admin: 'Admin',
      hero_title: 'Make Your Day With <br>A Special Style',
      hero_sub: "Stay Strong, Don't Let others steal Your light",
      explore_now: 'Explore Now',
      featured_products: 'Featured Products',
      latest_products: 'Latest Products',
      all_products: 'All Products',
      offer_kicker: 'Exclusively Available on Abaya Store',
      offer_title: 'Goldenia Hairpin',
      offer_desc: 'A timeless accessory crafted from premium gold-tone metal, this elegant hairpin adds a touch of luxury to any hairstyle. Perfect for special occasions or everyday sophistication, it combines refined design with lasting shine.',
      buy_now: 'Buy Now',
      footer_download: 'Download Our App',
      footer_download_sub: 'Download App for Android and ios mobile phone',
      footer_about: 'Empowering elegance - crafting timeless abayas that blend tradition with modern style',
      footer_links: 'Useful Links', footer_coupons: 'Coupons', footer_blog: 'Blog Post', footer_return: 'Return Policy',
      footer_follow: 'Follow us',
      footer_rights: 'Copyright {year} - Mohammed Alsmawi. All rights reserved.',
      sort_default: 'Default Sorting',
      sort_price_asc: 'Sort by Price: Low to High',
      sort_price_desc: 'Sort by Price: High to Low',
      sort_popularity: 'Sort by popularity',
      sort_rating: 'Sort by Rating',
      sort_sale: 'Sort by Sale',
      search_ph: 'Search abayas...',
      all_categories: 'All Categories',
      cat_all: 'All',
      cat_classic: 'Classic',
      cat_embroidered: 'Embroidered',
      cat_belted: 'Belted',
      cat_wrap: 'Wrap',
      no_products: 'No products found. Try a different search.',
      loading: 'Loading...',
      add_to_cart: 'Add To Cart',
      home: 'Home',
      title_home: 'Abaya Store || Ecommerce Website',
      title_products: 'All Products - Abaya Store',
      title_product: 'Product Details - Abaya Store',
      title_cart: 'Cart - Abaya Store',
      title_checkout: 'Checkout - Abaya Store',
      title_account: 'Account - Abaya Store',
      title_confirmation: 'Order Confirmed - Abaya Store',
      title_about: 'About Us - Abaya Store',
      title_contact: 'Contact Us - Abaya Store',
      title_admin: 'Admin Panel - Abaya Store',
      status_new: 'New', status_confirmed: 'Confirmed', status_shipped: 'Shipped', status_delivered: 'Delivered', status_cancelled: 'Cancelled',
      view_photo: 'View photo {n}',
      currency: 'YER',
      // product details
      select_size: 'Select Size',
      quantity: 'Quantity',
      related_products: 'Related Products',
      in_stock: 'In Stock',
      out_of_stock: 'Out of Stock',
      product_details: 'Product Details',
      // cart
      cart_title: 'Shopping Cart',
      cart_empty: 'Your cart is empty.',
      cart_empty_btn: 'Continue Shopping',
      cart_product: 'Product',
      cart_quantity: 'Quantity',
      cart_subtotal_label: 'Subtotal',
      cart_total_label: 'Total',
      cart_remove: 'Remove',
      cart_checkout: 'Proceed to Checkout',
      cart_note: 'Delivery fee is confirmed in the WhatsApp conversation.',
      cart_item_subtotal: 'Subtotal',
      // checkout
      checkout_title: 'Checkout',
      delivery_details: 'Delivery Details',
      full_name: 'Full Name',
      phone: 'Phone Number',
      governorate: 'Governorate',
      city: 'City / District',
      address: 'Full Address',
      notes_optional: 'Notes (optional)',
      place_order: 'Place Order (Cash on Delivery)',
      order_summary: 'Order Summary',
      select_governorate: 'Select governorate',
      order_placed_title: 'Thank you! Your order has been placed.',
      order_placed_sub: 'We sent your order details to WhatsApp. Please confirm there to complete your order.',
      order_number: 'Order number',
      back_home: 'Back to Home',
      // account
      account_title: 'My Account',
      login_title: 'Login',
      register_title: 'Register',
      name: 'Name',
      email: 'Email',
      password: 'Password',
      login_btn: 'Login',
      register_btn: 'Register',
      logout: 'Logout',
      my_orders: 'My Orders',
      no_orders: 'You have no orders yet.',
      welcome: 'Welcome, {name}',
      // admin
      admin_title: 'Admin Panel',
      admin_forbidden: 'Admins only. Please log in with an admin account.',
      admin_saved: 'Saved.',
      admin_deleted: 'Deleted.',
      admin_confirm_delete: "Delete product '{name}'? This cannot be undone.",
      admin_no_orders: 'No orders yet.',
      admin_no_products: 'No products yet.',
      admin_image_url: 'Image URL',
      admin_upload_image: 'Upload image',
      admin_price_yer: 'Price (YER)',
      admin_compare_at: 'Compare-at price (optional)',
      admin_rating: 'Rating (0-5)',
      admin_reviews: 'Reviews count',
      admin_stock_label: 'Stock',
      admin_category_label: 'Category',
      admin_featured_label: 'Featured',
      admin_latest_label: 'Latest',
      admin_name_en: 'Name (English)',
      admin_name_ar: 'Name (Arabic)',
      admin_desc_en: 'Description (English)',
      admin_desc_ar: 'Description (Arabic)',
      admin_actions: 'Actions',
      admin_new_product: 'New Product',
      admin_products: 'Products',
      admin_orders: 'Orders',
      admin_settings: 'Settings',
      admin_add_product: 'Add Product',
      admin_edit: 'Edit',
      admin_delete: 'Delete',
      admin_save: 'Save',
      admin_cancel: 'Cancel',
      admin_status: 'Status',
      admin_customer: 'Customer',
      admin_total: 'Total',
      whatsapp_number_label: 'WhatsApp Number (orders go here)',
      shop_name: 'Shop Name',
      save_settings: 'Save Settings',
      // about / contact
      about_title: 'About Us',
      contact_title: 'Contact Us',
      contact_send_whatsapp: 'Chat on WhatsApp',
      send_message: 'Send Message',
      message: 'Message',
      // generic
      back: 'Back',
      showing: '{n} product(s)',
      // testimonials
      testimonial_1: 'Beautiful quality and the fit is perfect. The fabric feels premium and delivery was fast.',
      testimonial_2: 'I ordered two abayas and both are gorgeous. The embroidery work is even better in person.',
      testimonial_3: 'Elegant, modest, and comfortable all day. This is now my favourite abaya shop.',
    },
    ar: {
      nav_home: 'الرئيسية', nav_products: 'المنتجات', nav_about: 'من نحن', nav_contact: 'تواصل معنا', nav_account: 'حسابي', nav_admin: 'الإدارة',
      hero_title: 'اجعل يومكِ<br>بأسلوبٍ مميز',
      hero_sub: 'ابقَي قوية، لا تدعي أحداً يسرق نوركِ',
      explore_now: 'تسوّقي الآن',
      featured_products: 'منتجات مميزة',
      latest_products: 'أحدث المنتجات',
      all_products: 'جميع المنتجات',
      offer_kicker: 'متوفر حصرياً في متجر العبايات',
      offer_title: 'دبوس شعر جولدنيا',
      offer_desc: 'إكسسوار خالد مصنوع من معدن ذهبي فاخر، يضيف هذا الدبوس الأنيق لمسة فخامة لأي تسريحة شعر. مثالي للمناسبات الخاصة أو الأناقة اليومية، يجمع بين التصميم الراقي واللمعان الدائم.',
      buy_now: 'اشتري الآن',
      footer_download: 'حمّل تطبيقنا',
      footer_download_sub: 'حمّل التطبيق لهواتف أندرويد و iOS',
      footer_about: 'تمكين الأناقة — صناعة عبايات خالدة تمزج بين الأصالة والأسلوب العصري',
      footer_links: 'روابط مفيدة', footer_coupons: 'الكوبونات', footer_blog: 'المدونة', footer_return: 'سياسة الإرجاع',
      footer_follow: 'تابعينا',
      footer_rights: 'حقوق النشر {year} - Mohammed Alsmawi. جميع الحقوق محفوظة.',
      sort_default: 'الترتيب الافتراضي',
      sort_price_asc: 'السعر: من الأقل إلى الأعلى',
      sort_price_desc: 'السعر: من الأعلى إلى الأقل',
      sort_popularity: 'الترتيب حسب الشعبية',
      sort_rating: 'الترتيب حسب التقييم',
      sort_sale: 'الترتيب حسب التخفيضات',
      search_ph: 'ابحثي عن عباية...',
      all_categories: 'كل الفئات',
      cat_all: 'الكل',
      cat_classic: 'كلاسيك',
      cat_embroidered: 'مطرّزة',
      cat_belted: 'بحزام',
      cat_wrap: 'ملفوفة',
      no_products: 'لا توجد منتجات مطابقة. جرّبي بحثاً آخر.',
      loading: 'جارٍ التحميل...',
      add_to_cart: 'أضيفي إلى السلة',
      home: 'الرئيسية',
      title_home: 'متجر العبايات || موقع تسوق',
      title_products: 'جميع المنتجات - متجر العبايات',
      title_product: 'تفاصيل المنتج - متجر العبايات',
      title_cart: 'سلة التسوق - متجر العبايات',
      title_checkout: 'إتمام الطلب - متجر العبايات',
      title_account: 'حسابي - متجر العبايات',
      title_confirmation: 'تم تأكيد الطلب - متجر العبايات',
      title_about: 'من نحن - متجر العبايات',
      title_contact: 'تواصل معنا - متجر العبايات',
      title_admin: 'لوحة التحكم - متجر العبايات',
      status_new: 'جديد', status_confirmed: 'تم التأكيد', status_shipped: 'تم الشحن', status_delivered: 'تم التوصيل', status_cancelled: 'ملغي',
      view_photo: 'عرض الصورة {n}',
      currency: 'ر.ي.',
      select_size: 'اختاري المقاس',
      quantity: 'الكمية',
      related_products: 'منتجات ذات صلة',
      in_stock: 'متوفر',
      out_of_stock: 'نفد من المخزون',
      product_details: 'تفاصيل المنتج',
      cart_title: 'سلة التسوق',
      cart_empty: 'سلة التسوق فارغة.',
      cart_empty_btn: 'متابعة التسوق',
      cart_product: 'المنتج',
      cart_quantity: 'الكمية',
      cart_subtotal_label: 'المجموع الفرعي',
      cart_total_label: 'الإجمالي',
      cart_remove: 'إزالة',
      cart_checkout: 'إتمام الطلب',
      cart_note: 'يتم تأكيد رسوم التوصيل في محادثة واتساب.',
      cart_item_subtotal: 'المجموع الفرعي',
      checkout_title: 'إتمام الطلب',
      delivery_details: 'بيانات التوصيل',
      full_name: 'الاسم الكامل',
      phone: 'رقم الهاتف',
      governorate: 'المحافظة',
      city: 'المدينة / الحي',
      address: 'العنوان الكامل',
      notes_optional: 'ملاحظات (اختياري)',
      place_order: 'تأكيد الطلب (الدفع عند الاستلام)',
      order_summary: 'ملخص الطلب',
      select_governorate: 'اختاري المحافظة',
      order_placed_title: 'شكراً لكِ! تم استلام طلبكِ.',
      order_placed_sub: 'لقد أرسلنا تفاصيل طلبكِ إلى واتساب. يرجى التأكيد هناك لإتمام الطلب.',
      order_number: 'رقم الطلب',
      back_home: 'العودة إلى الرئيسية',
      account_title: 'حسابي',
      login_title: 'تسجيل الدخول',
      register_title: 'إنشاء حساب',
      name: 'الاسم',
      email: 'البريد الإلكتروني',
      password: 'كلمة المرور',
      login_btn: 'دخول',
      register_btn: 'إنشاء حساب',
      logout: 'تسجيل الخروج',
      my_orders: 'طلباتي',
      no_orders: 'ليس لديكِ طلبات بعد.',
      welcome: 'أهلاً بكِ، {name}',
      admin_title: 'لوحة التحكم',
      admin_forbidden: 'للمدراء فقط. يرجى تسجيل الدخول بحساب مدير.',
      admin_saved: 'تم الحفظ.',
      admin_deleted: 'تم الحذف.',
      admin_confirm_delete: "حذف المنتج '{name}'؟ لا يمكن التراجع عن هذا الإجراء.",
      admin_no_orders: 'لا توجد طلبات بعد.',
      admin_no_products: 'لا توجد منتجات بعد.',
      admin_image_url: 'رابط الصورة',
      admin_upload_image: 'رفع صورة',
      admin_price_yer: 'السعر (ر.ي.)',
      admin_compare_at: 'السعر قبل التخفيض (اختياري)',
      admin_rating: 'التقييم (0-5)',
      admin_reviews: 'عدد التقييمات',
      admin_stock_label: 'المخزون',
      admin_category_label: 'الفئة',
      admin_featured_label: 'مميز',
      admin_latest_label: 'الأحدث',
      admin_name_en: 'الاسم (بالإنجليزية)',
      admin_name_ar: 'الاسم (بالعربية)',
      admin_desc_en: 'الوصف (بالإنجليزية)',
      admin_desc_ar: 'الوصف (بالعربية)',
      admin_actions: 'إجراءات',
      admin_new_product: 'منتج جديد',
      admin_products: 'المنتجات',
      admin_orders: 'الطلبات',
      admin_settings: 'الإعدادات',
      admin_add_product: 'إضافة منتج',
      admin_edit: 'تعديل',
      admin_delete: 'حذف',
      admin_save: 'حفظ',
      admin_cancel: 'إلغاء',
      admin_status: 'الحالة',
      admin_customer: 'الزبون',
      admin_total: 'الإجمالي',
      whatsapp_number_label: 'رقم واتساب (تصل إليه الطلبات)',
      shop_name: 'اسم المتجر',
      save_settings: 'حفظ الإعدادات',
      about_title: 'من نحن',
      contact_title: 'تواصل معنا',
      contact_send_whatsapp: 'محادثة واتساب',
      send_message: 'إرسال الرسالة',
      message: 'الرسالة',
      back: 'رجوع',
      showing: '{n} منتج',
      testimonial_1: 'جودة رائعة والمقاس مثالي. القماش فاخر والتوصيل كان سريعاً.',
      testimonial_2: 'طلبت عبايتين وكانتا رائعتين. شغل التطريز أجمل على الطبيعة.',
      testimonial_3: 'أنيقة ومحتشمة ومريحة طوال اليوم. أصبح هذا متجري المفضل للعبايات.',
    },
  };

  function getLang() {
    var v = null;
    try { v = localStorage.getItem('as_lang'); } catch (e) {}
    return v === 'ar' ? 'ar' : 'en';
  }
  function t(key, vars) {
    var lang = getLang();
    var s = (DICT[lang] && DICT[lang][key]) || DICT.en[key] || key;
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  function apply() {
    var lang = getLang();
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var vars = el.getAttribute('data-i18n-vars');
      el.textContent = t(el.getAttribute('data-i18n'), vars ? JSON.parse(vars) : null);
    });
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
      el.placeholder = t(el.getAttribute('data-i18n-ph'));
    });
    document.querySelectorAll('[data-i18n-alt]').forEach(function (el) {
      el.alt = t(el.getAttribute('data-i18n-alt'));
    });
    document.querySelectorAll('.lang-toggle').forEach(function (btn) {
      btn.textContent = lang === 'ar' ? 'English' : 'العربية';
    });
    var titleEl = document.querySelector('[data-i18n-title]');
    if (titleEl) document.title = t(titleEl.getAttribute('data-i18n-title'));
  }
  function setLang(lang) {
    try { localStorage.setItem('as_lang', lang); } catch (e) {}
    apply();
    document.dispatchEvent(new CustomEvent('langchange', { detail: { lang: lang } }));
  }
  function toggle() { setLang(getLang() === 'ar' ? 'en' : 'ar'); }

  function formatPrice(amount) {
    var n = Number(amount || 0).toLocaleString('en-US');
    return n + ' ' + t('currency');
  }

  document.addEventListener('DOMContentLoaded', function () {
    apply();
    document.querySelectorAll('.lang-toggle').forEach(function (btn) {
      btn.addEventListener('click', function (e) { e.preventDefault(); toggle(); });
    });
  });

  window.I18N = { getLang: getLang, setLang: setLang, toggle: toggle, t: t, formatPrice: formatPrice, dict: DICT };
})();
