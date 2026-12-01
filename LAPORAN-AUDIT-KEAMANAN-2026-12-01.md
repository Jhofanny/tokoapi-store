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

> Audit bersih bukan bukti tidak ada celah sama sekali — ini satu putaran pemeriksaan atas ruang lingkup di atas, bukan jaminan mutlak.
