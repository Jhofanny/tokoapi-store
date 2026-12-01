# Laporan Audit Keamanan — TokoAPI Store (pemindahan tab + serangan)

**Tanggal:** 2026-12-01 (19:36–19:45 WIB)
**Ruang lingkup:** TokoAPI Store — pemisahan tab user vs admin (commit `1a8805eb`), plus permukaan API yang dipakai storefront. Bukan scan seluruh kode TokoAPI (sudah ada di `tokoapi/docs/LAPORAN-PENTEST-2026-11-30.md`).
**Metode:** skill `claude-security` (audit + verifikasi tiap temuan) dan `trailofbits-insecure-defaults` (sweep default tidak aman). Semua temuan diuji langsung, bukan dari pola saja.
**Hasil: 0 temuan CRITICAL / HIGH / MEDIUM.** 0 LOW baru. 2 catatan lama yang masih berlaku (di bawah).

## Yang diuji dan hasilnya

### 1. Pemisahan tab user vs admin — aman (UI saja, penegakan di server)

Perubahan di `app.js` hanya menyembunyikan/menampilkan tombol dan mengarahkan tampilan (`showView`, `renderAdminNav`). Itu **bukan** pengaman — pengaman sebenarnya ada di server, dan server sudah benar:

| Jalur | Penegakan (server) | Uji |
|---|---|---|
| `GET /api/admin/orders`, `/api/admin/reports/sales`, `/api/admin/audit-logs` | `@admin_required` — JWT HS256 diverifikasi pakai secret server, `role` dibaca dari **database** (bukan dari klaim token, jadi tidak bisa dipalsukan) | Live, tanpa login → **401**; sebagai pembeli biasa → **403** |
| `GET /api/orders` (Pesanan saya) | `@login_required`, difilter `user_id = g.user.id` | Live, sebagai pembeli → **200** hanya pesanannya sendiri |
| `GET /api/orders/<id>`, `POST .../pay`, `GET .../payment-status` | `@login_required` + `order.user_id != g.user.id and role != admin` → **403** | Live, pesanan #1 dan #8 milik orang lain → **403** |
| Guard nav (serangan) | Admin klik tombol "Pesanan saya" yang tersembunyi → mendarat di **Dashboard**; user biasa klik "Dashboard" tersembunyi → mendarat di **Katalog** | Lokal (Playwright), lolos |

Catatan: akun admin tetap bisa memanggil `GET /api/orders` (pesanannya sendiri) — itu by design, karena akun admin juga akun pembeli. Bukan celah.

### 2. XSS — ditolak (rendering teks)

`app.js` tidak memakai `innerHTML` sama sekali (0 kemunculan di luar komentar). Semua data API dirender lewat helper `el()` yang memakai `textContent`, termasuk nama produk (`product-name`, `pd-name`) dan nama user (chip `.user-name`).

Uji serangan (lokal, Playwright, DB tes):
- Produk bernama `<img src=x onerror=alert(1)>` dibuat admin → di katalog dan dialog detail tampil sebagai **teks literal**, tidak ada elemen `img` suntikan, tidak ada dialog `alert` yang menyala.
- Akun baru bernama `<script>alert(1)</script>` → chip nama di header tampil sebagai **teks literal**, tidak ada `alert`.
- Produk uji dihapus sesudahnya; DB tes kembali 8 produk.

### 3. Insecure defaults — bersih

- `create_app()` **gagal start** (`RuntimeError`) bila `JWT_SECRET_KEY`/`SECRET_KEY` tidak di-set — tidak ada secret fallback. Panjang minimum 32 karakter ditegakkan.
- Tidak ada `debug=True`, tidak ada CORS (API hanya same-origin `/toko/`), `.env.example` berisi placeholder, bukan secret asli.
- Tidak ada `pickle.loads` / `yaml.load` tidak aman / `shell=True` di jalur yang memakai input user (sweep pola, tidak ditemukan).

## Temuan lama yang masih berlaku (bukan dari audit ini)

1. **Refresh token di `localStorage`** (bukan cookie HttpOnly) — API tidak menyediakan opsi cookie. Kompensasi: tanpa `innerHTML`, refresh token dirotasi + bisa dicabut server via logout. Sudah dicatat sejak milestone 1.
2. **Expiry Tripay 60 menit vs kunci stok 30 menit** — pembayaran menit ke-31..60 tiba setelah pesanan final dan diabaikan; perlu rekonsiliasi manual di dashboard Tripay. Sudah dicatat sejak milestone 2.

## Yang TIDAK diperiksa dalam audit ini

- Seluruh kode TokoAPI di luar endpoint yang dipakai storefront (sudah di `LAPORAN-PENTEST-2026-11-30.md`: 0 CRITICAL/HIGH/MEDIUM, 5 LOW — user menolak perbaikan).
- Verifikasi signature webhook Tripay (sudah dibuktikan live 2026-12-01: order #14, HMAC terverifikasi, idempotent).
- Dependency scanning (pip audit) — tidak dijalankan.
- Kekuatan password admin live — password dipilih user sendiri (direset 2026-12-01 atas permintaannya).

## Kandidat yang dibantah (refuted)

- "Role admin bisa dipalsukan dengan mengedit token" — dibantah: `role` dibaca dari DB setelah JWT diverifikasi (`auth.py:148`, `current_user_from_token`).
- "User bisa melihat pesanan orang lain lewat `/api/orders`" — dibantah: query difilter `user_id` (`routes.py:622`).
- "Guard nav bisa di-bypass untuk mengakses data admin" — dibantah: tombol tersembunyi tetap memicu redirect, dan API mengembalikan 403.
- "XSS lewat nama produk / nama user" — dibantah: `textContent` + uji browser langsung.

## Bukti uji

- Live API (2026-12-01 ~19:38 WIB): tanpa login 3× 401; pembeli tes `audit1796128678@test.local` (id 11) 3× 403 di endpoint admin, 2× 403 di pesanan orang lain, 200 di pesanan sendiri.
- Lokal (Playwright, desktop): `test-local/probe-attack-nav-xss.mjs` — 7/7 asersi lolos, 0 console/page/HTTP error. Probe pemisahan tab `probe-nav-split.mjs` — 5/5 asersi lolos (mobile + desktop).

## Lanjutan — audit mendalam webhook Tripay + manajemen token (2026-12-01 ~19:55 WIB)

Ruang lingkup lanjutan ini (atas permintaan user, "oke coba"): menelusuri alur
webhook Tripay dan manajemen token dari ujung ke ujung di kode, tanpa payload
serangan ke live. Metode: baca kode (`routes.py`, `auth.py`, `app.js`),
bukan pola saja.

### Webhook Tripay — BERSIH, 0 temuan

- **Signature** dihitung dari body MENTAH (`request.get_data()`), `hmac.compare_digest`,
  HMAC-SHA256 dengan private key — bukan `json.dumps` ulang (perangkap klasik ini
  sudah dihindari, ada komentarnya di kode). Event harus `payment_status`.
- **Jumlah dicek**: `total_amount` harus sama dengan `total pesanan + fee_customer`
  (Decimal), jadi callback dengan jumlah yang diubah ditolak 400.
- **Idempotensi**: pesanan yang sudah final dibalas `{"success": true}` agar Tripay
  berhenti retry; transisi status memakai `_claim_order_status` (compare-and-swap
  satu statement SQL) sehingga dua notifikasi bersamaan tidak mengembalikan stok 2x.
- **merchant_ref** diurai ketat (`TOKO-<id>-<ts>`, 3 segmen, id harus integer).
- **Fail-secure**: key belum di-set → 503; rate limit 30/900 per IP sebelum signature
  diperiksa. Reference callback memang TIDAK harus sama dengan `payment_ref`
  tersimpan (retry bayar membuat reference baru) — yang mengikat adalah
  merchant_ref + jumlah + signature, dan signature butuh private key.
- Catatan (bukan temuan): kalau pembeli membayar dua reference berbeda untuk
  pesanan yang sama, yang kedua diabaikan setelah pesanan dibayar — uangnya tetap
  masuk Tripay dan perlu rekonsiliasi manual di dashboard Tripay.

### Manajemen token — 1 temuan LOW + 1 observasi

**[LOW] Balapan refresh bisa membuat user ter-logout sendiri** — `app.js` tidak
mengunci refresh: dua request yang bersamaan mendapat 401 "token kedaluwarsa"
(paling mungkin saat access token 15 menit baru saja habis) masing-masing memanggil
`refreshAccess()` dengan refresh token yang sama. Refresh pertama berhasil dan
merotasi token; refresh kedua memakai token lama yang sudah dicabut → server
menganggapnya **reuse (indikasi pencurian)** dan mencabut SEMUA refresh token user
(`routes.py:refresh`, `revoke_all_refresh_tokens`) → sesi hilang, user harus login
ulang. Ini gagal aman (bukan celah keamanan), dampaknya hanya kenyamanan.
**Perbaikan ada di `refresh-lock.patch`** (satu promise refresh yang dipakai bersama
semua pemanggil, `node --check` lolos) — patch HANYA ditawarkan untuk direview,
belum diterapkan.

**[Info] Tampilan tab Dashboard mengikuti role yang di-cache di `localStorage`.**
`isAdmin()` membaca `currentUser.role` dari `LS_USER`, jadi user biasa bisa
memunculkan tab Dashboard dengan mengedit localStorage. Bukan eskalasi hak:
semua data dashboard diambil dari endpoint admin yang ditegakkan server
(`@admin_required`, role dari DB — live 403 sudah dibuktikan). Tidak perlu
perbaikan; penguatan opsional: cek ulang role lewat `/api/me` saat dashboard dibuka.

**Yang terverifikasi aman di alur token:**
- Access 15 menit, refresh 7 hari, HS256; refresh dirotasi tiap pemakaian dan
  jti-nya tercatat di DB (tanpa baris DB, refresh ditolak).
- Reuse detection: refresh token yang sudah dicabut dipakai lagi → semua token
  user dicabut.
- Logout mencabut refresh token yang bersangkutan (idempotent, 200 walau sudah
  dicabut) dan storefront selalu membersihkan local storage walau panggilan
  logout gagal jaringan.
- Klaim `role` di dalam token TIDAK pernah dipakai untuk otorisasi — `admin_required`
  membaca role dari DB.
- Login memakai hash dummy untuk email yang tidak ada (timing tidak membocorkan
  keberadaan email); refresh di-rate-limit 30/900 per IP; auth memakai header
  Bearer, bukan cookie (tidak ada vektor CSRF).
- Batasan yang diterima (sudah dicatat): access token tetap berlaku sampai
  15 menit setelah logout (tanpa denylist — sifat JWT stateless); logout hanya
  mencabut token perangkat itu, bukan semua perangkat.

> Audit bersih bukan bukti tidak ada celah sama sekali — ini satu putaran pemeriksaan atas ruang lingkup di atas, bukan jaminan mutlak.
