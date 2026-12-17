# TokoAPI Store

> **Toko online sungguhan di atas REST API — katalog, keranjang, checkout, bayar QRIS, sampai dashboard penjual.**

[![Live](https://img.shields.io/badge/live-tokoapi.meyzel.my.id%2Ftoko-0f766e)](https://tokoapi.meyzel.my.id/toko/)
[![Tests](https://img.shields.io/badge/tests_API-102_passing-0f766e)](https://github.com/Jhofanny/tokoapi)
[![Bayar](https://img.shields.io/badge/bayar-Tripay_Sandbox-0f766e)](#bayar-via-tripay-sandbox)
[![Stack](https://img.shields.io/badge/stack-HTML_%2B_CSS_%2B_JS-blue)](#struktur)

Etalase toko online (statis: HTML + CSS + JS, tanpa framework) yang berjalan di atas [TokoAPI](https://github.com/Jhofanny/tokoapi) — REST API e-commerce Flask + SQLite dengan JWT, keranjang, checkout berkunci stok, dan pembayaran Tripay Sandbox. Bahasa Indonesia, harga rupiah, stok dicek nyata.

**Coba langsung: [tokoapi.meyzel.my.id/toko/](https://tokoapi.meyzel.my.id/toko/)** — daftar akun, beli, bayar pakai QRIS Sandbox (tanpa uang sungguhan), lacak pesanan sampai selesai.

> **Rombak total 2026-12-18 — “Dapur Pilihan”:** ivory + pine + ocher, hero kolase foto, marquee kategori, animasi stagger/marquee/float (hormati `prefers-reduced-motion`), drawer & dialog baru, halaman docs API ikut dirombak. Cache-bust `styles.css?v=11`.

## Fitur

### 🛒 Pembeli

- Katalog 8 produk + cari, filter kategori, urutkan, pagination
- Detail produk + stepper jumlah yang mati di batas stok
- Keranjang server-side, checkout → pesanan `menunggu_bayar` + hitung mundur 30 menit (stok dikunci)
- Bayar via Tripay Sandbox: QRIS, VA (BCA/BRI/BNI/Mandiri/Permata), DANA, ShopeePay, Alfamart, Indomaret
- Instruksi bayar lengkap (gambar QR / kode bayar + tombol salin / tautan checkout) + cek status otomatis tiap 10 detik
- Pesanan saya: daftar, detail, dan badge status sampai selesai

### 📊 Penjual — Dashboard (khusus admin)

Tab **Dashboard** hanya muncul untuk akun `role: admin`. Tab dipisah per peran supaya tidak tercampur: pembeli melihat **Katalog + Pesanan saya**, admin melihat **Katalog + Dashboard** (tanpa Pesanan saya — pesanan pelanggan dikelola lewat Dashboard → Pesanan).

- **Ringkasan** — pendapatan, pesanan dibayar, produk terlaris, pendapatan 14 hari
- **Produk** — tambah/edit/hapus produk, ubah stok cepat (−/+)
- **Pesanan** — semua pesanan, filter status, ubah status (dibayar → dikirim → selesai, atau batalkan)
- **Audit log** — 100 aktivitas terakhir (siapa, kapan, apa)

## Cara kerja

```text
Browser ──► Nginx /toko/ ──► TokoAPI (Flask) ──► Tripay Sandbox
              (same-origin)      │ JWT + stok terkunci 30 menit
                                 └── webhook: Tripay kabari "sudah dibayar"
```

Storefront disajikan **same-origin** dari domain yang sama dengan API (`/toko/`), jadi tidak butuh CORS. Dibuka dari origin lain (mis. link share), katalog menampilkan pesan error CORS yang jujur — bukan bug.

## Struktur

| File | Isi |
| --- | --- |
| `index.html` | Struktur halaman (header, hero, katalog, keranjang, dialog, dashboard) |
| `styles.css` | Semua gaya — warm gray + putih + satu aksen teal `#0f766e` |
| `app.js` | Logika: API client, katalog, keranjang, auth JWT, checkout, bayar, dashboard |
| `images/` | 8 foto produk (satu per SKU) |
| `fonts/` | Plus Jakarta Sans (self-hosted, tanpa CDN) |
| `test-local/` | Pengujian lokal: server + mock Tripay + alur Playwright |

## Bayar via Tripay (Sandbox)

Tanpa uang sungguhan. Pembeli memilih metode di halaman toko → API membuat transaksi Tripay (`merchant_ref` `TOKO-<id>-<unix>`, signature HMAC-SHA256) → toko menampilkan instruksi bayar. Saat pembayaran ditandai di Simulator Tripay, **webhook** (`POST /api/webhooks/tripay`, signature terverifikasi) mengubah pesanan jadi `dibayar` — terbukti live (order #14).

> Catatan: GoPay dan OVO **tidak** tersedia — GoPay ditolak Tripay, OVO butuh nomor HP yang tidak disimpan. Pengguna OVO bisa bayar lewat QRIS.

## Menjalankan lokal

```bash
# 1. API + storefront same-origin di http://127.0.0.1:8002/toko/
cd test-local
JWT_SECRET_KEY=test-jwt-secret-0123456789abcdef0123456789abcdef \
SECRET_KEY=test-flask-secret-0123456789abcdef0123456789abcdef \
SIM_WEBHOOK_SECRET=test-webhook-secret-0123456789abcdef \
DATABASE_URL=sqlite:////home/hatch/workspace/tokoapi-store/test-local/tokoapi-test.db \
  /home/hatch/workspace/tokoapi/venv/bin/python serve.py

# 2. Seed 8 produk tes (butuh server jalan; admin tes: admin@test.local / TestAdmin123)
cd ~/workspace/tokoapi && ./venv/bin/python ~/workspace/tokoapi-store/test-local/seed_products.py

# 3. Alur beli + audit Playwright
export TMPDIR=$HOME/workspace/.tmp
node ~/workspace/custom-skills/playwright-browser/scripts/pw.mjs run \
  --script ~/workspace/tokoapi-store/test-local/flow-buy.mjs \
  --url http://127.0.0.1:8002/toko/ --viewport mobile
```

DB tes terpisah (`test-local/tokoapi-test.db`) — **tidak menyentuh DB live**.

## Keamanan

- Access token hanya di memori JS; refresh token dirotasi tiap dipakai, logout mencabutnya di server
- Semua data API dirender sebagai teks (`textContent`, tanpa `innerHTML`)
- Webhook Tripay diverifikasi lewat HMAC atas body mentah + cek `total_amount`, idempotent
- Jujur: refresh token disimpan di `localStorage` karena API tidak menyediakan cookie `HttpOnly` — jangan klaim toko ini "aman penuh"

## Terbukti (bukan klaim)

- **102/102 tes API hijau** — [Jhofanny/tokoapi](https://github.com/Jhofanny/tokoapi)
- **Audit Playwright 0 masalah** — desktop/tablet/mobile: 0 error, 0 overflow, 0 gambar rusak, a11y 0
- **Live:** QRIS2 berhasil (order #8, Rp45.000, Dibayar), webhook terbukti masuk (order #14)

<details>
<summary>Catatan jujur &amp; batasan</summary>

- Foto produk adalah ilustrasi dari web, bukan foto barang aslinya; API tidak punya field gambar, jadi peta foto per SKU ada di `app.js`.
- API live tidak punya CORS — storefront hanya jalan same-origin di `/toko/`.
- Tripay BRIVA/Mandiri/Permata/Alfamart memberi batas bayar 60 menit, sementara kunci stok 30 menit — bayar di menit 31–60 butuh rekonsiliasi manual.
- Belum ada ongkir/alamat pengiriman di API.
- Data di toko ini demo portofolio, di-reset berkala.

</details>

## Dibangun dengan

HTML + CSS + JS (tanpa framework) · [TokoAPI](https://github.com/Jhofanny/tokoapi) (Flask + SQLite + JWT) · [Tripay Sandbox](https://tripay.co.id/developer) · Playwright

---

Dibuat oleh [Meyzel Jhofany Yuana](https://meyzel.my.id/) — Junior Python / Backend Developer, Yogyakarta.
