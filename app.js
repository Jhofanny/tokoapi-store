/* TokoAPI Store — etalase statis di atas TokoAPI (Flask + JWT).
   Keamanan: semua data dari API dirender sebagai TEKS (textContent), tidak
   pernah innerHTML. Access token hanya di memori JS; refresh token di
   localStorage (API tidak menyediakan cookie HttpOnly — trade-off ini
   dicatat di laporan; kompensasi: tanpa innerHTML, tanpa eval, dan
   refresh token dirotasi + bisa dicabut server via logout). */
(function () {
  'use strict';

  /* ---------- Konfigurasi ---------- */
  var params = new URLSearchParams(location.search);
  var SAME_ORIGIN = location.hostname === 'tokoapi.meyzel.my.id' || location.hostname === '127.0.0.1';
  var API_BASE = params.get('api') || (SAME_ORIGIN ? '' : 'https://tokoapi.meyzel.my.id');
  var LS_REFRESH = 'tas_refresh';
  var LS_USER = 'tas_user';
  var PER_PAGE = 12;

  /* Tripay (Sandbox): semua pembayaran lewat server (POST /pay),
     TIDAK ADA key Tripay di file ini — merchant code, API key, dan
     private key hanya di .env server. OVO + GoPay DIHAPUS 2026-12-01
     (terbukti gagal live: OVO butuh nomor HP, GOPAY tidak ada di
     Tripay); pengguna OVO tetap bisa bayar lewat QRIS. QRIS yang
     dipakai = QRIS2 (QRIS standar, sudah aktif di dashboard). */
  var TRIPAY_METHODS = [
    { code: 'QRIS2', name: 'QRIS', group: 'QR', hint: 'Scan kode QR dari aplikasi apa saja' },
    { code: 'BCAVA', name: 'BCA Virtual Account', group: 'Virtual Account', hint: 'Nomor VA BCA' },
    { code: 'BRIVA', name: 'BRI Virtual Account', group: 'Virtual Account', hint: 'Nomor VA BRI (BRIVA)' },
    { code: 'BNIVA', name: 'BNI Virtual Account', group: 'Virtual Account', hint: 'Nomor VA BNI' },
    { code: 'MANDIRIVA', name: 'Mandiri Virtual Account', group: 'Virtual Account', hint: 'Nomor VA Mandiri' },
    { code: 'PERMATAVA', name: 'Permata Virtual Account', group: 'Virtual Account', hint: 'Nomor VA Permata' },
    { code: 'DANA', name: 'DANA', group: 'E-Wallet', hint: 'Lanjutkan di aplikasi DANA' },
    { code: 'SHOPEEPAY', name: 'ShopeePay', group: 'E-Wallet', hint: 'Lanjutkan di aplikasi ShopeePay' },
    { code: 'ALFAMART', name: 'Alfamart', group: 'Retail', hint: 'Bayar tunai di kasir Alfamart' },
    { code: 'INDOMARET', name: 'Indomaret', group: 'Retail', hint: 'Bayar tunai di kasir Indomaret' }
  ];
  function methodSpec(code) {
    for (var i = 0; i < TRIPAY_METHODS.length; i++) {
      if (TRIPAY_METHODS[i].code === code) return TRIPAY_METHODS[i];
    }
    return null;
  }
  /* Langkah instruksi Tripay mengandung tag <b> — tampilkan sebagai
     teks polos (tanpa innerHTML, sesuai aturan keamanan file ini). */
  function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, ''); }

  /* ---------- Util ---------- */
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function rp(n) { return 'Rp' + new Intl.NumberFormat('id-ID').format(n); }
  // API mengembalikan ISO tanpa zona waktu (waktu server = UTC).
  // Tanpa 'Z', new Date() membacanya sebagai waktu lokal — di WIB
  // hasilnya 7 jam lebih awal (hitung mundur langsung 00:00, tanggal
  // tampil 11.26 padahal 18.26). Jadi anggap string naif sebagai UTC.
  function parseUTC(iso) {
    if (!iso) return new Date(NaN);
    var s = String(iso);
    if (/^\d{4}-\d{2}-\d{2}T/.test(s) && s.indexOf('Z') === -1 && !/[+-]\d{2}:\d{2}$/.test(s)) s += 'Z';
    return new Date(s);
  }
  function fmtDate(iso) {
    if (!iso) return '';
    return parseUTC(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  }
  function fmtDay(iso) {
    if (!iso) return '';
    return parseUTC(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function initials(name) {
    var words = String(name || '?').trim().split(/\s+/);
    var s = words.slice(0, 2).map(function (w) { return w.charAt(0); }).join('');
    return s.toUpperCase() || '?';
  }
  function tileClass(id) { return 't' + (Number(id) % 4); }

  /* Gambar produk: diambil dari web (HD), disimpan lokal di images/ dan
     dipetakan per SKU — API belum punya field gambar. Kalau gambar gagal
     dimuat, ubin kembali menampilkan inisial nama produk. */
  var PRODUCT_IMAGES = {
    'KPI-001': 'images/KPI-001.jpg',
    'KPI-002': 'images/KPI-002.jpg',
    'TEH-001': 'images/TEH-001.jpg',
    'GLA-001': 'images/GLA-001.jpg',
    'BRS-001': 'images/BRS-001.jpg',
    'MNY-001': 'images/MNY-001.jpg',
    'MDU-001': 'images/MDU-001.jpg',
    'KRP-001': 'images/KRP-001.jpg'
  };
  var skuCache = {};
  function productImage(p) {
    if (!p) return null;
    if (p.sku && PRODUCT_IMAGES[p.sku]) return PRODUCT_IMAGES[p.sku];
    if (p.id && skuCache[p.id] && PRODUCT_IMAGES[skuCache[p.id]]) return PRODUCT_IMAGES[skuCache[p.id]];
    return null;
  }
  function fillTile(tile, p) {
    var src = productImage(p);
    tile.textContent = '';
    if (src) {
      var img = document.createElement('img');
      img.src = src;
      img.alt = '';
      img.addEventListener('error', function () { tile.textContent = initials(p.name); });
      tile.appendChild(img);
    } else {
      tile.textContent = initials(p.name);
    }
  }
  function show(node, on) { node.hidden = !on; }
  var toastTimer = null;
  function toast(msg, isError) {
    var t = $('toast');
    t.textContent = msg;
    t.style.background = isError ? 'var(--danger)' : 'var(--text)';
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, isError ? 8000 : 4000);
  }

  var STATUS_LABEL = {
    menunggu_bayar: 'Menunggu bayar', dibayar: 'Dibayar', dikirim: 'Dikirim',
    selesai: 'Selesai', gagal: 'Gagal', kedaluwarsa: 'Kedaluwarsa', dibatalkan: 'Dibatalkan'
  };
  function statusLabel(s) { return STATUS_LABEL[s] || s; }

  /* ---------- Sesi / token ---------- */
  var accessToken = null;
  var currentUser = null;
  try {
    var savedUser = localStorage.getItem(LS_USER);
    if (savedUser) currentUser = JSON.parse(savedUser);
  } catch (e) { currentUser = null; }

  function getRefresh() { try { return localStorage.getItem(LS_REFRESH); } catch (e) { return null; } }
  function saveSession(tokens, user) {
    accessToken = tokens.access_token;
    try {
      localStorage.setItem(LS_REFRESH, tokens.refresh_token);
      if (user) localStorage.setItem(LS_USER, JSON.stringify(user));
    } catch (e) { /* storage penuh/diblokir: sesi hanya di memori */ }
    if (user) currentUser = user;
  }
  function clearSession() {
    accessToken = null; currentUser = null;
    try { localStorage.removeItem(LS_REFRESH); localStorage.removeItem(LS_USER); } catch (e) {}
  }
  function isLoggedIn() { return !!accessToken; }

  /* ---------- API ---------- */
  function apiErrorMessage(data, status) {
    if (data && data.error) return data.error;
    if (status === 0) return 'Tidak bisa terhubung ke API.';
    return 'Terjadi kesalahan (HTTP ' + status + ').';
  }
  async function rawFetch(path, opts) {
    var headers = { 'Content-Type': 'application/json' };
    if (accessToken) headers.Authorization = 'Bearer ' + accessToken;
    var res = await fetch(API_BASE + path, {
      method: (opts && opts.method) || 'GET',
      headers: headers,
      body: opts && opts.body ? JSON.stringify(opts.body) : undefined
    });
    var data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    return { status: res.status, ok: res.ok, data: data };
  }
  async function refreshAccess() {
    var rt = getRefresh();
    if (!rt) return false;
    try {
      var res = await fetch(API_BASE + '/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: rt })
      });
      if (!res.ok) return false;
      var data = await res.json();
      accessToken = data.access_token;
      try { localStorage.setItem(LS_REFRESH, data.refresh_token); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }
  async function api(path, opts) {
    var r;
    try {
      r = await rawFetch(path, opts);
    } catch (e) {
      return { status: 0, ok: false, data: null, networkError: true };
    }
    if (r.status === 401 && r.data && r.data.error === 'token kedaluwarsa' && getRefresh()) {
      if (await refreshAccess()) {
        try { r = await rawFetch(path, opts); } catch (e) { return { status: 0, ok: false, data: null, networkError: true }; }
      }
    }
    if (r.status === 401 && !r.ok) {
      // Token ditolak (kedaluwarsa tanpa refresh, atau dicabut): paksa login ulang.
      if (accessToken) { clearSession(); renderAuthArea(); }
    }
    return r;
  }

  /* ---------- State katalog ---------- */
  var state = {
    products: [], total: 0, page: 1, pages: 1,
    q: '', category: '', sort: 'terbaru', categories: []
  };

  function sortedItems(items) {
    var arr = items.slice();
    if (state.sort === 'termurah') arr.sort(function (a, b) { return a.price - b.price; });
    else if (state.sort === 'termahal') arr.sort(function (a, b) { return b.price - a.price; });
    else arr.sort(function (a, b) { return b.id - a.id; });
    return arr;
  }

  async function loadCategories() {
    var r = await api('/api/products?per_page=50');
    if (r.ok && r.data) {
      var cats = [];
      r.data.items.forEach(function (p) {
        if (p.category && cats.indexOf(p.category) === -1) cats.push(p.category);
      });
      state.categories = cats.sort();
      renderChips();
    }
  }
  function renderChips() {
    var row = $('category-chips');
    row.textContent = '';
    var all = el('button', 'chip' + (state.category === '' ? ' is-active' : ''), 'Semua');
    all.type = 'button';
    all.addEventListener('click', function () { state.category = ''; state.page = 1; renderChips(); loadProducts(); });
    row.appendChild(all);
    state.categories.forEach(function (c) {
      var b = el('button', 'chip' + (state.category === c ? ' is-active' : ''), c);
      b.type = 'button';
      b.addEventListener('click', function () { state.category = c; state.page = 1; renderChips(); loadProducts(); });
      row.appendChild(b);
    });
  }

  async function loadProducts() {
    show($('catalog-loading'), true);
    show($('catalog-empty'), false);
    show($('catalog-error'), false);
    var qs = new URLSearchParams({ page: state.page, per_page: PER_PAGE });
    if (state.q) qs.set('q', state.q);
    if (state.category) qs.set('category', state.category);
    var r = await api('/api/products?' + qs.toString());
    show($('catalog-loading'), false);
    if (!r.ok) {
      show($('catalog-error'), true);
      var msg = r.networkError
        ? (API_BASE !== ''
          ? 'Browser memblokir akses ke API dari halaman ini (CORS): API TokoAPI belum mengizinkan origin lain. Etalase ini bekerja saat disajikan dari origin yang sama dengan API (tokoapi.meyzel.my.id).'
          : 'Periksa koneksi internet, lalu coba lagi.')
        : apiErrorMessage(r.data, r.status);
      $('catalog-error-text').textContent = msg;
      // Jangan tampilkan state "kosong" bersamaan dengan state error.
      $('catalog-grid').textContent = '';
      $('result-count').textContent = '';
      $('page-info').textContent = '';
      $('prev-page').disabled = true;
      $('next-page').disabled = true;
      show($('catalog-empty'), false);
      return;
    }
    state.products = r.data.items || [];
    state.products.forEach(function (p) { if (p.id && p.sku) skuCache[p.id] = p.sku; });
    state.total = r.data.total || 0;
    state.pages = r.data.pages || 1;
    renderProducts(sortedItems(state.products));
  }
  function renderProducts(items) {
    var grid = $('catalog-grid');
    grid.textContent = '';
    $('result-count').textContent = state.total > 0
      ? state.total + ' produk' + (state.q ? ' untuk "' + state.q + '"' : '')
      : '';
    $('page-info').textContent = 'Halaman ' + state.page + ' dari ' + Math.max(state.pages, 1);
    $('prev-page').disabled = state.page <= 1;
    $('next-page').disabled = state.page >= state.pages;
    show($('catalog-empty'), items.length === 0 && state.total === 0);
    items.forEach(function (p) {
      var card = el('button', 'product-card');
      card.type = 'button';
      card.setAttribute('aria-label', p.name + ', ' + rp(p.price));
      var tile = el('span', 'product-tile ' + tileClass(p.id));
      tile.setAttribute('aria-hidden', 'true');
      fillTile(tile, p);
      card.appendChild(tile);
      var badge = el('span', 'product-cat-badge', p.category || 'Umum');
      badge.setAttribute('aria-hidden', 'true');
      card.appendChild(badge);
      card.appendChild(el('span', 'product-name', p.name));
      var meta = el('span', 'product-meta');
      meta.appendChild(document.createTextNode((p.category || 'Umum') + ' · '));
      var stockEl = el('span', 'product-stock', p.stock > 0 ? 'Stok ' + p.stock : 'Stok habis');
      if (p.stock <= 0) stockEl.classList.add('stock-out');
      meta.appendChild(stockEl);
      card.appendChild(meta);
      var foot = el('span', 'product-foot');
      foot.appendChild(el('span', 'product-price', rp(p.price)));
      var add = el('span', 'btn ' + (p.stock > 0 ? 'btn-primary' : 'is-disabled'), p.stock > 0 ? 'Tambah' : 'Stok habis');
      add.style.minHeight = '40px';
      foot.appendChild(add);
      card.appendChild(foot);
      card.addEventListener('click', function () { openProduct(p); });
      grid.appendChild(card);
    });
  }

  /* ---------- Detail produk ---------- */
  var currentProduct = null;
  var pdQty = 1;
  function openProduct(p) {
    currentProduct = p; pdQty = 1;
    var pdTile = $('pd-tile');
    pdTile.className = 'pd-tile ' + tileClass(p.id);
    fillTile(pdTile, p);
    $('pd-name').textContent = p.name;
    $('pd-category').textContent = p.category || 'Umum';
    $('pd-stock').textContent = p.stock > 0 ? 'Stok ' + p.stock : 'Stok habis';
    $('pd-price').textContent = rp(p.price);
    $('pd-desc').textContent = p.description || 'Tidak ada deskripsi untuk produk ini.';
    $('pd-qty-value').textContent = '1';
    $('pd-qty-minus').disabled = true;
    $('pd-qty-plus').disabled = p.stock <= 1;
    $('pd-add').disabled = p.stock <= 0;
    $('pd-add').textContent = p.stock > 0 ? 'Tambah ke keranjang' : 'Stok habis';
    show($('pd-error'), false);
    var dlg = $('product-dialog');
    if (!dlg.open) dlg.showModal();
  }
  function setPdQty(n) {
    if (!currentProduct) return;
    pdQty = Math.max(1, Math.min(currentProduct.stock, n));
    $('pd-qty-value').textContent = String(pdQty);
    $('pd-qty-minus').disabled = pdQty <= 1;
    $('pd-qty-plus').disabled = pdQty >= currentProduct.stock;
  }
  async function addToCart(productId, qty) {
    if (!isLoggedIn()) { openAuth('login', 'Masuk dulu untuk menambah ke keranjang.'); return false; }
    var r = await api('/api/cart', { method: 'POST', body: { product_id: Number(productId), qty: Number(qty) } });
    if (!r.ok) {
      toast(apiErrorMessage(r.data, r.status), true);
      return false;
    }
    await loadCartBadge();
    return true;
  }

  /* ---------- Keranjang ---------- */
  var cart = { items: [], total: 0 };
  async function loadCartBadge() {
    if (!isLoggedIn()) { $('cart-count').hidden = true; return; }
    var r = await api('/api/cart');
    if (r.ok && r.data) {
      cart = r.data;
      var count = cart.items.reduce(function (s, it) { return s + it.qty; }, 0);
      $('cart-count').textContent = String(count);
      $('cart-count').hidden = count === 0;
    }
  }
  async function loadCart() {
    show($('cart-loading'), true);
    show($('cart-empty'), false);
    show($('cart-error'), false);
    var r = await api('/api/cart');
    show($('cart-loading'), false);
    if (!r.ok) { show($('cart-error'), true); return; }
    cart = r.data;
    renderCart();
  }
  function renderCart() {
    var list = $('cart-items');
    list.textContent = '';
    var empty = !cart.items || cart.items.length === 0;
    show($('cart-empty'), empty);
    show($('cart-foot'), !empty);
    if (empty) { $('cart-total').textContent = 'Rp0'; return; }
    cart.items.forEach(function (it) {
      var li = el('li', 'cart-item');
      var tile = el('div', 'cart-item-tile ' + tileClass(it.product_id));
      tile.setAttribute('aria-hidden', 'true');
      fillTile(tile, { id: it.product_id, name: it.product_name });
      li.appendChild(tile);
      var mid = el('div');
      mid.appendChild(el('div', 'cart-item-name', it.product_name));
      mid.appendChild(el('div', 'cart-item-price', rp(it.price) + ' / item'));
      var row = el('div', 'cart-item-row');
      var stepper = el('div', 'stepper');
      var minus = el('button', 'btn btn-ghost stepper-btn', '−');
      minus.type = 'button'; minus.setAttribute('aria-label', 'Kurangi jumlah ' + it.product_name);
      var val = el('span', 'stepper-value', String(it.qty));
      var plus = el('button', 'btn btn-ghost stepper-btn', '+');
      plus.type = 'button'; plus.setAttribute('aria-label', 'Tambah jumlah ' + it.product_name);
      minus.addEventListener('click', function () { changeQty(it.product_id, it.qty - 1); });
      plus.addEventListener('click', function () { changeQty(it.product_id, it.qty + 1); });
      stepper.appendChild(minus); stepper.appendChild(val); stepper.appendChild(plus);
      row.appendChild(stepper);
      row.appendChild(el('span', 'cart-item-subtotal', rp(it.subtotal)));
      var rm = el('button', 'cart-item-remove', 'Hapus');
      rm.type = 'button';
      rm.addEventListener('click', function () { removeItem(it.product_id); });
      row.appendChild(rm);
      mid.appendChild(row);
      li.appendChild(mid);
      list.appendChild(li);
    });
    $('cart-total').textContent = rp(cart.total || 0);
  }
  async function changeQty(productId, qty) {
    if (qty < 1) { await removeItem(productId); return; }
    var r = await api('/api/cart/' + productId, { method: 'PUT', body: { qty: qty } });
    if (!r.ok) { toast(apiErrorMessage(r.data, r.status), true); return; }
    cart = r.data; renderCart(); loadCartBadge();
  }
  async function removeItem(productId) {
    var r = await api('/api/cart/' + productId, { method: 'DELETE' });
    if (!r.ok) { toast(apiErrorMessage(r.data, r.status), true); return; }
    cart = r.data; renderCart(); loadCartBadge();
  }
  function openCart() {
    if (!isLoggedIn()) { openAuth('login', 'Masuk dulu untuk melihat keranjang.'); return; }
    loadCart();
    $('cart-drawer').classList.add('is-open');
    $('cart-drawer').setAttribute('aria-hidden', 'false');
    $('cart-drawer').inert = false;
    $('drawer-overlay').hidden = false;
  }
  function closeCart() {
    $('cart-drawer').classList.remove('is-open');
    $('cart-drawer').setAttribute('aria-hidden', 'true');
    $('cart-drawer').inert = true;
    $('drawer-overlay').hidden = true;
  }

  /* ---------- Auth ---------- */
  function renderAuthArea() {
    var area = $('auth-area');
    area.textContent = '';
    if (isLoggedIn() && currentUser) {
      var chip = el('span', 'user-chip');
      chip.appendChild(el('span', 'user-name', currentUser.name || currentUser.email));
      var out = el('button', 'btn btn-ghost', 'Keluar');
      out.type = 'button';
      out.addEventListener('click', logout);
      chip.appendChild(out);
      area.appendChild(chip);
    } else {
      var btn = el('button', 'btn btn-primary', 'Masuk');
      btn.type = 'button'; btn.id = 'login-btn';
      btn.addEventListener('click', function () { openAuth('login'); });
      area.appendChild(btn);
    }
    renderAdminNav();
  }
  function openAuth(tab, leadMsg) {
    if (leadMsg) $('auth-lead').textContent = leadMsg;
    else $('auth-lead').textContent = 'Masuk untuk berbelanja, atau daftar akun baru.';
    switchTab(tab || 'login');
    show($('login-error'), false);
    show($('register-error'), false);
    var dlg = $('auth-dialog');
    if (!dlg.open) dlg.showModal();
  }
  function switchTab(tab) {
    var isLogin = tab === 'login';
    $('tab-login').classList.toggle('is-active', isLogin);
    $('tab-register').classList.toggle('is-active', !isLogin);
    $('tab-login').setAttribute('aria-selected', String(isLogin));
    $('tab-register').setAttribute('aria-selected', String(!isLogin));
    $('login-form').hidden = !isLogin;
    $('register-form').hidden = isLogin;
  }
  async function doLogin(email, password) {
    var r = await api('/api/auth/login', { method: 'POST', body: { email: email, password: password } });
    if (!r.ok) return { ok: false, error: apiErrorMessage(r.data, r.status) };
    saveSession(r.data, r.data.user);
    return { ok: true };
  }
  async function logout() {
    var rt = getRefresh();
    if (rt) { try { await api('/api/auth/logout', { method: 'POST', body: { refresh_token: rt } }); } catch (e) {} }
    clearSession();
    renderAuthArea();
    await loadCartBadge();
    toast('Kamu sudah keluar.');
  }

  /* ---------- Checkout & pesanan ---------- */
  var countdownTimer = null;
  function stopCountdown() { if (countdownTimer) { clearInterval(countdownTimer); countdownTimer = null; } }
  function startCountdown(expiresAt) {
    stopCountdown();
    var target = parseUTC(expiresAt).getTime();
    var tick = function () {
      var left = target - Date.now();
      if (left <= 0) {
        $('od-countdown').textContent = '00:00';
        stopCountdown();
        return;
      }
      var m = Math.floor(left / 60000);
      var s = Math.floor((left % 60000) / 1000);
      $('od-countdown').textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
  }
  function openOrderDialog(order) {
    stopCountdown();
    $('od-title').textContent = 'Pesanan #' + order.id;
    var badge = $('od-status');
    badge.textContent = statusLabel(order.status);
    badge.className = 'status-badge st-' + order.status;
    $('od-date').textContent = fmtDate(order.created_at);
    var items = $('od-items');
    items.textContent = '';
    (order.items || []).forEach(function (it) {
      var li = el('li');
      li.appendChild(el('span', null, it.product_name + ' × ' + it.qty));
      li.appendChild(el('span', 'od-item-sub', rp(it.subtotal)));
      items.appendChild(li);
    });
    $('od-total').textContent = rp(order.total);
    var waiting = order.status === 'menunggu_bayar';
    show($('od-expiry'), waiting && !!order.expires_at);
    show($('od-pay'), waiting);
    if (waiting && order.expires_at) startCountdown(order.expires_at);
    show($('od-error'), false);
    resetPayArea(order);
    var dlg = $('order-dialog');
    dlg.dataset.orderId = String(order.id);
    if (!dlg.open) dlg.showModal();
    if (waiting) startPaymentPolling(order.id);
    else stopPaymentPolling();
  }
  async function refreshOrderDialog(orderId) {
    var r = await api('/api/orders/' + orderId);
    if (r.ok && r.data) openOrderDialog(r.data);
  }
  async function checkout() {
    var btn = $('checkout-btn');
    btn.disabled = true;
    var r = await api('/api/checkout', { method: 'POST', body: {} });
    btn.disabled = false;
    if (!r.ok) { toast(apiErrorMessage(r.data, r.status), true); await loadCart(); return; }
    closeCart();
    await loadCartBadge();
    openOrderDialog(r.data);
    toast('Pesanan #' + r.data.id + ' dibuat. Selesaikan pembayaran via Tripay sebelum ' + fmtDate(r.data.expires_at) + '.');
  }
  /* ---------- Bayar via Tripay ---------- */
  var selectedMethod = null;
  var lastPayment = null; // {orderId, data} instruksi bayar terakhir
  var paymentPollTimer = null;
  function stopPaymentPolling() {
    if (paymentPollTimer) { clearInterval(paymentPollTimer); paymentPollTimer = null; }
  }
  function renderMethodPicker() {
    var box = $('od-methods');
    box.textContent = '';
    var groups = [];
    TRIPAY_METHODS.forEach(function (m) {
      if (groups.indexOf(m.group) < 0) groups.push(m.group);
    });
    groups.forEach(function (g) {
      box.appendChild(el('p', 'od-method-group', g));
      TRIPAY_METHODS.forEach(function (m) {
        if (m.group !== g) return;
        var b = el('button', 'od-method');
        b.type = 'button';
        b.dataset.method = m.code;
        b.setAttribute('aria-pressed', selectedMethod === m.code ? 'true' : 'false');
        if (selectedMethod === m.code) b.classList.add('is-selected');
        b.appendChild(el('span', 'od-method-name', m.name));
        b.appendChild(el('span', 'od-method-hint', m.hint));
        b.addEventListener('click', function () {
          selectedMethod = m.code;
          renderMethodPicker();
          $('od-pay-create').disabled = false;
        });
        box.appendChild(b);
      });
    });
  }
  function resetPayArea(order) {
    selectedMethod = null;
    renderMethodPicker();
    $('od-pay-create').disabled = true;
    show($('od-payinfo'), false);
    show($('od-methods'), true);
    show($('od-pay-create'), true);
    // Bila dialog dibuka ulang untuk pesanan yang sama dan instruksi
    // bayarnya masih ada di memori, tampilkan lagi (tanpa membuat
    // transaksi Tripay baru).
    if (lastPayment && lastPayment.orderId === order.id) {
      renderPayInfo(lastPayment.data);
    }
  }
  function backToPicker() {
    show($('od-payinfo'), false);
    show($('od-methods'), true);
    show($('od-pay-create'), true);
  }
  function renderPayInfo(data) {
    var spec = methodSpec(data.method) || { name: data.payment_name || data.method };
    var group = spec.group || '';
    var kind = group === 'QR' ? 'qris' : (group === 'E-Wallet' ? 'redirect' : 'code');
    show($('od-methods'), false);
    show($('od-pay-create'), false);
    show($('od-payinfo'), true);
    $('od-pi-method').textContent = spec.name;
    $('od-pi-amount').textContent = rp(data.amount);
    show($('od-pi-qr'), kind === 'qris' && !!data.qr_url);
    show($('od-pi-code'), kind === 'code' && !!data.pay_code);
    show($('od-pi-redirect'), kind === 'redirect' && !!data.checkout_url);
    if (data.qr_url) $('od-qr-img').src = data.qr_url;
    if (data.pay_code) {
      $('od-pi-code-label').textContent = group === 'Retail'
        ? 'Kode bayar (tunjukkan ke kasir)' : 'Nomor Virtual Account';
      $('od-paycode').textContent = data.pay_code;
    }
    if (data.checkout_url) $('od-checkout-link').href = data.checkout_url;
    var steps = $('od-steps');
    steps.textContent = '';
    (data.instructions || []).forEach(function (ins) {
      (ins.steps || []).forEach(function (s) {
        steps.appendChild(el('li', null, stripTags(s)));
      });
    });
    show(steps, steps.childNodes.length > 0);
    $('od-pi-expiry').textContent = data.expired_at
      ? 'Kode berlaku sampai ' + fmtDate(new Date(data.expired_at * 1000).toISOString()) + '.'
      : '';
  }
  async function createTripayPayment() {
    var orderId = $('order-dialog').dataset.orderId;
    if (!orderId || !selectedMethod) return;
    var btn = $('od-pay-create');
    btn.disabled = true;
    show($('od-error'), false);
    var r = await api('/api/orders/' + orderId + '/pay', { method: 'POST', body: { method: selectedMethod } });
    if (!r.ok) {
      show($('od-error'), true);
      $('od-error').textContent = apiErrorMessage(r.data, r.status) + (r.status === 410 ? ' Stok sudah dikembalikan.' : '');
      btn.disabled = false;
      return;
    }
    lastPayment = { orderId: Number(orderId), data: r.data };
    renderPayInfo(r.data);
  }
  async function checkPaymentStatus(manual) {
    var orderId = $('order-dialog').dataset.orderId;
    if (!orderId) return;
    var r = await api('/api/orders/' + orderId + '/payment-status');
    if (!r.ok) {
      if (manual) toast(apiErrorMessage(r.data, r.status), true);
      return;
    }
    var order = r.data && r.data.order;
    if (!order) return;
    if (order.status === 'dibayar') {
      stopPaymentPolling();
      lastPayment = null;
      openOrderDialog(order);
      toast('Pembayaran berhasil. Pesanan dibayar.');
    } else if (manual) {
      toast('Belum dibayar. Coba lagi sebentar lagi.');
    }
  }
  function startPaymentPolling(orderId) {
    stopPaymentPolling();
    paymentPollTimer = setInterval(function () { checkPaymentStatus(false); }, 10000);
  }
  async function copyPayCode() {
    var code = $('od-paycode').textContent;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      toast('Kode disalin.');
    } catch (e) {
      toast('Gagal menyalin otomatis, salin manual: ' + code, true);
    }
  }

  /* ---------- Daftar pesanan ---------- */
  var currentView = 'catalog';
  function showView(name) {
    if (name === 'dashboard' && !isAdmin()) name = 'catalog';
    if (name === 'orders' && isAdmin()) name = 'dashboard';
    currentView = name;
    show($('catalog-section'), name === 'catalog');
    show($('orders-section'), name === 'orders');
    show($('dashboard-section'), name === 'dashboard');
    $('nav-catalog').classList.toggle('is-active', name === 'catalog');
    $('nav-orders').classList.toggle('is-active', name === 'orders');
    $('nav-dashboard').classList.toggle('is-active', name === 'dashboard');
    if (name === 'orders') loadOrders();
    if (name === 'dashboard') switchDashTab(dash.tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  async function loadOrders() {
    if (!isLoggedIn()) { openAuth('login', 'Masuk dulu untuk melihat pesanan.'); return; }
    show($('orders-loading'), true);
    show($('orders-empty'), false);
    show($('orders-error'), false);
    var r = await api('/api/orders?per_page=20');
    show($('orders-loading'), false);
    if (!r.ok) { show($('orders-error'), true); return; }
    var list = $('orders-list');
    list.textContent = '';
    var items = r.data.items || [];
    show($('orders-empty'), items.length === 0);
    items.forEach(function (o) {
      var row = el('button', 'order-row');
      row.type = 'button';
      row.appendChild(el('span', 'order-id', 'Pesanan #' + o.id));
      var badge = el('span', 'status-badge st-' + o.status, statusLabel(o.status));
      row.appendChild(badge);
      row.appendChild(el('span', 'order-date', fmtDate(o.created_at)));
      row.appendChild(el('span', 'order-total', rp(o.total)));
      row.addEventListener('click', function () { refreshOrderDialog(o.id); });
      list.appendChild(row);
    });
  }

  /* ---------- Dashboard admin ---------- */
  function isAdmin() { return !!(currentUser && currentUser.role === 'admin'); }
  var dash = { tab: 'report', orderStatus: '', orderPage: 1, orderPages: 1 };
  var DASH_TABS = ['report', 'products', 'orders', 'audit'];
  var ORDER_STATUSES = ['', 'menunggu_bayar', 'dibayar', 'dikirim', 'selesai', 'gagal', 'kedaluwarsa', 'dibatalkan'];
  var NEXT_STATUS = { menunggu_bayar: 'dibatalkan', dibayar: 'dikirim', dikirim: 'selesai' };
  var NEXT_LABEL = { dibatalkan: 'Batalkan pesanan', dikirim: 'Tandai dikirim', selesai: 'Tandai selesai' };

  function renderAdminNav() {
    show($('nav-dashboard'), isAdmin());
    show($('nav-orders'), !isAdmin());
    if (!isAdmin() && currentView === 'dashboard') showView('catalog');
    if (isAdmin() && currentView === 'orders') showView('dashboard');
  }
  function switchDashTab(tab) {
    if (!isAdmin()) return;
    dash.tab = tab;
    DASH_TABS.forEach(function (t) {
      var active = t === tab;
      $('dash-tab-' + t).classList.toggle('is-active', active);
      $('dash-tab-' + t).setAttribute('aria-selected', String(active));
      show($('dash-panel-' + t), active);
    });
    if (tab === 'report') loadReport();
    else if (tab === 'products') loadDashProducts();
    else if (tab === 'orders') loadDashOrders();
    else if (tab === 'audit') loadAudit();
  }

  /* Laporan penjualan (endpoint baru GET /api/admin/reports/sales). */
  async function loadReport() {
    show($('dash-report-loading'), true);
    show($('dash-report-error'), false);
    var r = await api('/api/admin/reports/sales');
    show($('dash-report-loading'), false);
    if (!r.ok) { show($('dash-report-error'), true); return; }
    var d = r.data;
    var stats = $('dash-stats');
    stats.textContent = '';
    var top = (d.top_products && d.top_products[0]) || null;
    var cards = [
      { value: rp(d.revenue_total || 0), label: 'Pendapatan (dibayar)' },
      { value: String(d.paid_orders || 0), label: 'Pesanan dibayar' },
      { value: String((d.orders_by_status || {}).menunggu_bayar || 0), label: 'Menunggu bayar' },
      { value: top ? top.product_name : '—', label: top ? 'Terlaris ×' + top.qty : 'Produk terlaris' }
    ];
    cards.forEach(function (c) {
      var card = el('div', 'stat-card');
      card.appendChild(el('div', 'stat-value', c.value));
      card.appendChild(el('div', 'stat-label', c.label));
      stats.appendChild(card);
    });
    var perDay = $('dash-per-day');
    perDay.textContent = '';
    var days = d.revenue_by_day || [];
    show($('dash-per-day-empty'), days.length === 0);
    days.forEach(function (row) {
      var kv = el('div', 'kv-row');
      kv.appendChild(el('span', null, fmtDay(row.day + 'T00:00:00')));
      var right = el('span');
      right.appendChild(el('strong', null, rp(row.revenue)));
      right.appendChild(document.createTextNode(' · ' + row.orders + ' pesanan'));
      kv.appendChild(right);
      perDay.appendChild(kv);
    });
    var topList = $('dash-top-products');
    topList.textContent = '';
    var tops = d.top_products || [];
    show($('dash-top-empty'), tops.length === 0);
    tops.forEach(function (t) {
      var kv = el('div', 'kv-row');
      kv.appendChild(el('span', null, t.product_name));
      var right = el('span');
      right.appendChild(el('strong', null, rp(t.revenue)));
      right.appendChild(document.createTextNode(' · ×' + t.qty));
      kv.appendChild(right);
      topList.appendChild(kv);
    });
  }

  /* Kelola produk: daftar + stok cepat + tambah/edit/hapus. */
  async function loadDashProducts() {
    show($('dash-products-loading'), true);
    show($('dash-products-error'), false);
    var r = await api('/api/products?per_page=50');
    show($('dash-products-loading'), false);
    if (!r.ok) { show($('dash-products-error'), true); return; }
    var list = $('dash-products-list');
    list.textContent = '';
    var items = r.data.items || [];
    show($('dash-products-empty'), items.length === 0);
    items.forEach(function (p) { list.appendChild(dashProductRow(p)); });
  }
  function dashProductRow(p) {
    var row = el('div', 'dash-row');
    var main = el('div', 'dash-row-main');
    main.appendChild(el('div', 'dash-row-title', p.name));
    main.appendChild(el('div', 'dash-row-meta', p.sku + ' · ' + (p.category || 'Umum')));
    row.appendChild(main);
    row.appendChild(el('span', 'dash-row-price', rp(p.price)));
    var stepper = el('div', 'stepper');
    var minus = el('button', 'btn btn-ghost stepper-btn', '−');
    minus.type = 'button';
    minus.setAttribute('aria-label', 'Kurangi stok ' + p.name);
    var val = el('span', 'stepper-value', String(p.stock));
    var plus = el('button', 'btn btn-ghost stepper-btn', '+');
    plus.type = 'button';
    plus.setAttribute('aria-label', 'Tambah stok ' + p.name);
    minus.disabled = p.stock <= 0;
    minus.addEventListener('click', function () { setProductStock(p, p.stock - 1, val, minus, plus); });
    plus.addEventListener('click', function () { setProductStock(p, p.stock + 1, val, minus, plus); });
    stepper.appendChild(minus); stepper.appendChild(val); stepper.appendChild(plus);
    row.appendChild(stepper);
    var actions = el('div', 'dash-row-actions');
    var edit = el('button', 'btn btn-ghost', 'Edit');
    edit.type = 'button';
    edit.addEventListener('click', function () { openProductForm(p); });
    var del = el('button', 'btn btn-danger', 'Hapus');
    del.type = 'button';
    del.addEventListener('click', function () { armDanger(del, 'Yakin hapus?', 'Hapus', function () { deleteProduct(p); }); });
    actions.appendChild(edit); actions.appendChild(del);
    row.appendChild(actions);
    return row;
  }
  async function setProductStock(p, newStock, valEl, minusBtn, plusBtn) {
    if (newStock < 0) return;
    minusBtn.disabled = true; plusBtn.disabled = true;
    var r = await api('/api/products/' + p.id, { method: 'PUT', body: { stock: newStock } });
    if (!r.ok) {
      toast(apiErrorMessage(r.data, r.status), true);
      minusBtn.disabled = p.stock <= 0; plusBtn.disabled = false;
      return;
    }
    p.stock = newStock;
    valEl.textContent = String(newStock);
    minusBtn.disabled = newStock <= 0;
    plusBtn.disabled = false;
    loadProducts(); // katalog pembeli ikut segar
  }
  /* Konfirmasi dua langkah (bukan confirm() native — tidak bisa dites
     Playwright karena dialog browser auto-dismiss). */
  function armDanger(btn, armedLabel, idleLabel, onConfirm) {
    if (btn.dataset.armed) {
      delete btn.dataset.armed;
      btn.classList.remove('is-armed');
      btn.textContent = idleLabel;
      onConfirm();
      return;
    }
    btn.dataset.armed = '1';
    btn.classList.add('is-armed');
    btn.textContent = armedLabel;
    setTimeout(function () {
      if (btn.isConnected && btn.dataset.armed) {
        delete btn.dataset.armed;
        btn.classList.remove('is-armed');
        btn.textContent = idleLabel;
      }
    }, 4000);
  }
  async function deleteProduct(p) {
    var r = await api('/api/products/' + p.id, { method: 'DELETE' });
    if (!r.ok) { toast(apiErrorMessage(r.data, r.status), true); loadDashProducts(); return; }
    toast('Produk dihapus.');
    loadDashProducts();
    loadProducts();
  }
  var editingProduct = null;
  function openProductForm(p) {
    editingProduct = p || null;
    $('pf-title').textContent = p ? 'Edit produk' : 'Tambah produk';
    $('pf-sku').value = p ? p.sku : '';
    $('pf-name').value = p ? p.name : '';
    $('pf-category').value = p ? p.category : '';
    $('pf-price').value = p ? String(p.price) : '';
    $('pf-stock').value = p ? String(p.stock) : '';
    $('pf-desc').value = p ? p.description : '';
    show($('pf-error'), false);
    var dlg = $('product-form-dialog');
    if (!dlg.open) dlg.showModal();
  }

  /* Kelola pesanan: filter status + detail + ubah status. */
  function renderDashOrderChips() {
    var row = $('dash-order-chips');
    row.textContent = '';
    ORDER_STATUSES.forEach(function (s) {
      var b = el('button', 'chip' + (dash.orderStatus === s ? ' is-active' : ''), s === '' ? 'Semua' : statusLabel(s));
      b.type = 'button';
      b.addEventListener('click', function () {
        dash.orderStatus = s; dash.orderPage = 1;
        renderDashOrderChips(); loadDashOrders();
      });
      row.appendChild(b);
    });
  }
  async function loadDashOrders() {
    show($('dash-orders-loading'), true);
    show($('dash-orders-error'), false);
    var qs = new URLSearchParams({ page: dash.orderPage, per_page: 20 });
    if (dash.orderStatus) qs.set('status', dash.orderStatus);
    var r = await api('/api/admin/orders?' + qs.toString());
    show($('dash-orders-loading'), false);
    if (!r.ok) { show($('dash-orders-error'), true); return; }
    dash.orderPages = r.data.pages || 1;
    var list = $('dash-orders-list');
    list.textContent = '';
    var items = r.data.items || [];
    show($('dash-orders-empty'), items.length === 0);
    items.forEach(function (o) {
      var row = el('button', 'order-row');
      row.type = 'button';
      row.appendChild(el('span', 'order-id', 'Pesanan #' + o.id));
      row.appendChild(el('span', 'status-badge st-' + o.status, statusLabel(o.status)));
      row.appendChild(el('span', 'order-date', fmtDate(o.created_at)));
      row.appendChild(el('span', 'order-total', rp(o.total)));
      row.addEventListener('click', function () { openAdminOrder(o.id); });
      list.appendChild(row);
    });
    $('dash-orders-page-info').textContent = 'Halaman ' + dash.orderPage + ' dari ' + Math.max(dash.orderPages, 1);
    $('dash-orders-prev').disabled = dash.orderPage <= 1;
    $('dash-orders-next').disabled = dash.orderPage >= dash.orderPages;
  }
  async function openAdminOrder(orderId) {
    var r = await api('/api/orders/' + orderId);
    if (!r.ok) { toast(apiErrorMessage(r.data, r.status), true); return; }
    var o = r.data;
    $('ao-title').textContent = 'Pesanan #' + o.id;
    var badge = $('ao-status');
    badge.textContent = statusLabel(o.status);
    badge.className = 'status-badge st-' + o.status;
    $('ao-date').textContent = fmtDate(o.created_at);
    $('ao-buyer').textContent = 'Pembeli #' + o.user_id;
    var spec = o.payment_method ? (methodSpec(o.payment_method) || { name: o.payment_method }) : null;
    $('ao-payment').textContent = spec ? spec.name : 'Belum ada pembayaran';
    var items = $('ao-items');
    items.textContent = '';
    (o.items || []).forEach(function (it) {
      var li = el('li');
      li.appendChild(el('span', null, it.product_name + ' × ' + it.qty));
      li.appendChild(el('span', 'od-item-sub', rp(it.subtotal)));
      items.appendChild(li);
    });
    $('ao-total').textContent = rp(o.total);
    $('ao-ref').textContent = o.payment_ref ? 'Ref Tripay: ' + o.payment_ref : '';
    show($('ao-error'), false);
    var actions = $('ao-actions');
    actions.textContent = '';
    var next = NEXT_STATUS[o.status];
    if (next) {
      var btn = el('button', 'btn btn-primary', NEXT_LABEL[next]);
      btn.type = 'button';
      btn.addEventListener('click', function () { adminChangeStatus(o.id, next, btn); });
      actions.appendChild(btn);
    } else {
      actions.appendChild(el('span', 'od-note', 'Status ini sudah final — tidak ada aksi lanjutan.'));
    }
    var dlg = $('admin-order-dialog');
    if (!dlg.open) dlg.showModal();
  }
  async function adminChangeStatus(orderId, next, btn) {
    var doIt = async function () {
      btn.disabled = true;
      var r = await api('/api/admin/orders/' + orderId, { method: 'PUT', body: { status: next } });
      if (!r.ok) {
        show($('ao-error'), true);
        $('ao-error').textContent = apiErrorMessage(r.data, r.status);
        btn.disabled = false;
        return;
      }
      $('admin-order-dialog').close();
      toast('Pesanan #' + orderId + ' jadi ' + statusLabel(next) + '.');
      loadDashOrders();
    };
    if (next === 'dibatalkan') {
      armDanger(btn, 'Yakin batalkan? Stok kembali.', NEXT_LABEL[next], doIt);
      return;
    }
    doIt();
  }

  /* Audit log: 100 aktivitas terbaru. */
  async function loadAudit() {
    show($('dash-audit-loading'), true);
    show($('dash-audit-error'), false);
    var r = await api('/api/admin/audit-logs');
    show($('dash-audit-loading'), false);
    if (!r.ok) { show($('dash-audit-error'), true); return; }
    var list = $('dash-audit-list');
    list.textContent = '';
    var items = r.data.items || [];
    show($('dash-audit-empty'), items.length === 0);
    items.forEach(function (l) {
      var row = el('div', 'dash-row');
      var main = el('div', 'dash-row-main');
      main.appendChild(el('div', 'dash-row-title', l.action));
      var parts = [];
      if (l.entity_type && l.entity_id !== null && l.entity_id !== undefined) parts.push(l.entity_type + ' #' + l.entity_id);
      if (l.detail) parts.push(l.detail);
      main.appendChild(el('div', 'dash-row-meta', parts.length ? parts.join(' — ') : '—'));
      row.appendChild(main);
      var right = el('div', 'dash-row-actions');
      right.appendChild(el('span', 'dash-row-meta', l.user_id ? 'Pengguna #' + l.user_id : 'Sistem'));
      right.appendChild(el('span', 'dash-row-meta', fmtDate(l.created_at)));
      row.appendChild(right);
      list.appendChild(row);
    });
  }

  /* ---------- Event wiring ---------- */
  $('search-form').addEventListener('submit', function (e) {
    e.preventDefault();
    state.q = $('search-input').value.trim();
    state.page = 1;
    showView('catalog');
    loadProducts();
  });
  $('catalog-retry-btn').addEventListener('click', loadProducts);
  $('reset-filter-btn').addEventListener('click', function () {
    state.q = ''; state.category = ''; state.page = 1;
    $('search-input').value = '';
    renderChips(); loadProducts();
  });
  $('sort-select').addEventListener('change', function (e) {
    state.sort = e.target.value;
    renderProducts(sortedItems(state.products));
  });
  $('prev-page').addEventListener('click', function () {
    if (state.page > 1) { state.page -= 1; loadProducts(); }
  });
  $('next-page').addEventListener('click', function () {
    if (state.page < state.pages) { state.page += 1; loadProducts(); }
  });
  $('hero-cta').addEventListener('click', function () {
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('catalog-section').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  });
  $('brand-link').addEventListener('click', function (e) { e.preventDefault(); showView('catalog'); });
  $('nav-catalog').addEventListener('click', function () { showView('catalog'); });
  $('nav-orders').addEventListener('click', function () { showView('orders'); });
  $('nav-dashboard').addEventListener('click', function () { showView('dashboard'); });
  $('dash-tab-report').addEventListener('click', function () { switchDashTab('report'); });
  $('dash-tab-products').addEventListener('click', function () { switchDashTab('products'); });
  $('dash-tab-orders').addEventListener('click', function () { switchDashTab('orders'); });
  $('dash-tab-audit').addEventListener('click', function () { switchDashTab('audit'); });
  $('dash-add-product-btn').addEventListener('click', function () { openProductForm(null); });
  $('dash-report-retry-btn').addEventListener('click', loadReport);
  $('dash-products-retry-btn').addEventListener('click', loadDashProducts);
  $('dash-orders-retry-btn').addEventListener('click', loadDashOrders);
  $('dash-audit-retry-btn').addEventListener('click', loadAudit);
  $('dash-orders-prev').addEventListener('click', function () {
    if (dash.orderPage > 1) { dash.orderPage -= 1; loadDashOrders(); }
  });
  $('dash-orders-next').addEventListener('click', function () {
    if (dash.orderPage < dash.orderPages) { dash.orderPage += 1; loadDashOrders(); }
  });
  $('product-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var sku = $('pf-sku').value.trim();
    var name = $('pf-name').value.trim();
    var price = Number($('pf-price').value);
    var stock = Number($('pf-stock').value);
    var errEl = $('pf-error');
    var msg = '';
    if (!sku) msg = 'Isi SKU.';
    else if (!name) msg = 'Isi nama produk.';
    else if (!Number.isInteger(price) || price <= 0) msg = 'Harga harus bilangan bulat lebih dari 0.';
    else if (!Number.isInteger(stock) || stock < 0) msg = 'Stok harus bilangan bulat 0 atau lebih.';
    if (msg) { show(errEl, true); errEl.textContent = msg; return; }
    var body = { sku: sku, name: name, price: price, stock: stock,
      category: $('pf-category').value.trim(), description: $('pf-desc').value.trim() };
    var btn = $('pf-submit');
    btn.disabled = true;
    var r = editingProduct
      ? await api('/api/products/' + editingProduct.id, { method: 'PUT', body: body })
      : await api('/api/products', { method: 'POST', body: body });
    btn.disabled = false;
    if (!r.ok) { show(errEl, true); errEl.textContent = apiErrorMessage(r.data, r.status); return; }
    $('product-form-dialog').close();
    toast(editingProduct ? 'Produk diperbarui.' : 'Produk ditambahkan.');
    loadDashProducts();
    loadProducts();
    loadCategories();
  });
  $('back-to-catalog').addEventListener('click', function () { showView('catalog'); });
  $('orders-shop-btn').addEventListener('click', function () { showView('catalog'); });
  $('orders-retry-btn').addEventListener('click', loadOrders);

  $('cart-btn').addEventListener('click', openCart);
  $('cart-close').addEventListener('click', closeCart);
  $('drawer-overlay').addEventListener('click', closeCart);
  $('cart-shop-btn').addEventListener('click', function () { closeCart(); showView('catalog'); });
  $('cart-retry-btn').addEventListener('click', loadCart);
  $('checkout-btn').addEventListener('click', checkout);

  $('pd-qty-minus').addEventListener('click', function () { setPdQty(pdQty - 1); });
  $('pd-qty-plus').addEventListener('click', function () { setPdQty(pdQty + 1); });
  $('pd-add').addEventListener('click', async function () {
    if (!currentProduct) return;
    var ok = await addToCart(currentProduct.id, pdQty);
    if (ok) {
      $('product-dialog').close();
      toast('Ditambahkan ke keranjang.');
    } else if (!isLoggedIn()) {
      $('product-dialog').close();
    } else {
      show($('pd-error'), true);
      $('pd-error').textContent = 'Gagal menambah ke keranjang. Coba lagi.';
    }
  });

  $('tab-login').addEventListener('click', function () { switchTab('login'); });
  $('tab-register').addEventListener('click', function () { switchTab('register'); });
  $('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = $('login-email').value.trim();
    var password = $('login-password').value;
    if (!email || !password) {
      show($('login-error'), true);
      $('login-error').textContent = 'Isi email dan password.';
      return;
    }
    var res = await doLogin(email, password);
    if (!res.ok) {
      show($('login-error'), true);
      $('login-error').textContent = res.error;
      return;
    }
    $('auth-dialog').close();
    renderAuthArea();
    await loadCartBadge();
    toast('Selamat datang, ' + (currentUser && currentUser.name ? currentUser.name : '') + '.');
  });
  $('register-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var name = $('reg-name').value.trim();
    var email = $('reg-email').value.trim();
    var password = $('reg-password').value;
    if (!name || !email || !password) {
      show($('register-error'), true);
      $('register-error').textContent = 'Isi nama, email, dan password.';
      return;
    }
    if (password.length < 8) {
      show($('register-error'), true);
      $('register-error').textContent = 'Password minimal 8 karakter.';
      return;
    }
    var r = await api('/api/auth/register', { method: 'POST', body: { name: name, email: email, password: password } });
    if (!r.ok) {
      show($('register-error'), true);
      $('register-error').textContent = apiErrorMessage(r.data, r.status);
      return;
    }
    var login = await doLogin(email, password);
    if (!login.ok) {
      switchTab('login');
      show($('login-error'), true);
      $('login-error').textContent = 'Akun dibuat. Silakan masuk dengan email dan password kamu.';
      return;
    }
    $('auth-dialog').close();
    renderAuthArea();
    await loadCartBadge();
    toast('Akun dibuat. Selamat datang, ' + name + '.');
  });

  $('od-pay-create').addEventListener('click', createTripayPayment);
  $('od-check-status').addEventListener('click', function () { checkPaymentStatus(true); });
  $('od-change-method').addEventListener('click', backToPicker);
  $('od-copy-code').addEventListener('click', copyPayCode);
  $('od-view-orders').addEventListener('click', function () { $('order-dialog').close(); showView('orders'); });
  $('od-continue').addEventListener('click', function () { $('order-dialog').close(); showView('catalog'); });
  document.querySelectorAll('[data-close]').forEach(function (b) {
    b.addEventListener('click', function () { b.closest('dialog').close(); });
  });
  $('order-dialog').addEventListener('close', function () { stopCountdown(); stopPaymentPolling(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeCart();
  });

  /* ---------- Init ---------- */
  renderAuthArea();
  renderChips();
  renderDashOrderChips();
  loadProducts();
  loadCategories();
  (async function restoreSession() {
    if (!getRefresh() || accessToken) return;
    if (await refreshAccess()) {
      var me = await api('/api/me');
      if (me.ok && me.data) {
        currentUser = me.data;
        try { localStorage.setItem(LS_USER, JSON.stringify(me.data)); } catch (e) {}
        renderAuthArea();
        await loadCartBadge();
      }
    } else {
      clearSession();
      renderAuthArea();
    }
  })();
})();

/* Animasi rombak v8 — reveal saat scroll, header shadow, badge pop.
   Terpisah dari logika toko; tanpa JS konten tetap utuh (.rv hanya
   disembunyikan bila kelas .js terpasang). */
(function () {
  'use strict';
  document.documentElement.classList.add('js');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var items = document.querySelectorAll('.rv');
  if (reduced || !('IntersectionObserver' in window)) {
    items.forEach(function (n) { n.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    items.forEach(function (n) { io.observe(n); });
    /* Pengaman: apa pun yang belum terlihat setelah 2,5 dtk ditampilkan. */
    setTimeout(function () { items.forEach(function (n) { n.classList.add('in'); }); }, 2500);
  }
  var header = document.querySelector('.site-header');
  if (header) {
    var onScroll = function () { header.classList.toggle('scrolled', window.scrollY > 8); };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
  var badge = document.getElementById('cart-count');
  if (badge && 'MutationObserver' in window && !reduced) {
    new MutationObserver(function () {
      badge.classList.remove('pop');
      void badge.offsetWidth;
      badge.classList.add('pop');
    }).observe(badge, { childList: true, characterData: true, subtree: true });
  }
})();
