/* Alur beli end-to-end TokoAPI Store (API lokal, DB tes terpisah).
   Dijalankan via: pw run --script flow-buy.mjs --url http://127.0.0.1:8002/toko/ --viewport mobile|desktop
*/
export default async ({ page, expect, shot, log }) => {
  const email = `pembeli${Date.now()}@test.local`;
  const results = {};

  // 1. Katalog termuat
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  await expect(page.getByText('8 produk')).toBeVisible();
  await shot('01-katalog');
  results.katalog = '8 produk tampil';

  // 2. Pencarian "kopi" -> 2 produk
  await page.getByLabel('Cari produk').fill('kopi');
  await page.getByRole('button', { name: 'Cari', exact: true }).click();
  await expect(page.getByText('2 produk')).toBeVisible();
  await shot('02-cari-kopi');
  results.cari = 'kopi -> 2 produk';
  // reset pencarian (kosongkan kata kunci, cari lagi)
  await page.getByLabel('Cari produk').fill('');
  await page.getByRole('button', { name: 'Cari', exact: true }).click();
  await expect(page.getByText('8 produk')).toBeVisible();

  // 3. Daftar akun baru
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByRole('tab', { name: 'Daftar' }).click();
  await page.locator('#reg-name').fill('Pembeli Tes');
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('PembeliKuat123');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await shot('03-setelah-daftar');
  results.daftar = email + ' -> masuk otomatis';

  // 4. Buka detail produk, qty 2, tambah ke keranjang
  await page.getByRole('button', { name: /Kopi Arabika 250g/ }).click();
  await expect(page.getByRole('heading', { name: 'Kopi Arabika 250g' })).toBeVisible();
  await page.getByRole('button', { name: 'Tambah jumlah' }).click();
  await expect(page.locator('#pd-qty-value')).toHaveText('2');
  await shot('04-detail-produk');
  await page.getByRole('button', { name: 'Tambah ke keranjang' }).click();
  await expect(page.locator('#cart-count')).toHaveText('2');
  results.keranjang = 'Kopi Arabika x2 ditambahkan';

  // 5. Buka keranjang, cek total Rp90.000
  await page.getByRole('button', { name: 'Buka keranjang belanja' }).click();
  await expect(page.getByText('Kopi Arabika 250g').first()).toBeVisible();
  await expect(page.locator('#cart-total')).toHaveText('Rp90.000');
  await shot('05-keranjang');
  results.total = 'Rp90.000 (2 x Rp45.000)';

  // 6. Checkout -> pesanan menunggu bayar + hitung mundur
  await page.getByRole('button', { name: 'Checkout' }).click();
  await expect(page.getByRole('heading', { name: /Pesanan #\d+/ })).toBeVisible();
  await expect(page.locator('#order-dialog').getByText('Menunggu bayar')).toBeVisible();
  await expect(page.getByText('Sisa waktu bayar:')).toBeVisible();
  await shot('06-pesanan-menunggu-bayar');
  const orderTitle = await page.locator('#od-title').textContent();
  results.checkout = orderTitle + ' status Menunggu bayar + countdown jalan';

  // 7. Dialog pesanan menampilkan pemilih metode Tripay. Pilih QRIS,
  // buat instruksi bayar -> QR tampil (mock Tripay lokal, key dummy).
  await expect(page.getByRole('button', { name: 'QRIS' })).toBeVisible();
  await expect(page.locator('.od-pay-title')).toHaveText('Bayar via Tripay Sandbox — tanpa uang sungguhan');
  await expect(page.getByRole('button', { name: 'Buat instruksi bayar' })).toBeDisabled();
  await shot('07-dialog-tripay-picker');
  await page.getByRole('button', { name: 'QRIS' }).click();
  await expect(page.getByRole('button', { name: 'Buat instruksi bayar' })).toBeEnabled();
  await page.getByRole('button', { name: 'Buat instruksi bayar' }).click();
  await expect(page.locator('#od-qr-img')).toBeVisible();
  await expect(page.getByText('Kode berlaku sampai')).toBeVisible();
  await expect(page.getByText('Scan kode QR di atas')).toBeVisible();
  await shot('08-instruksi-qris');
  results.bayar = 'pilih QRIS -> instruksi bayar + QR tampil (mock Tripay lokal)';

  // 8. Lihat pesanan saya -> pesanan tercatat (masih Menunggu bayar,
  // karena pembayaran Tripay butuh Sandbox key asli untuk PAID).
  await page.getByRole('button', { name: 'Lihat pesanan saya' }).click();
  await expect(page.getByRole('heading', { name: 'Pesanan saya' })).toBeVisible();
  await expect(page.getByText(orderTitle).first()).toBeVisible();
  await expect(page.locator('#orders-list').getByText('Menunggu bayar').first()).toBeVisible();
  await shot('09-pesanan-saya');
  results.pesanan = orderTitle + ' tercatat di Pesanan saya (Menunggu bayar)';

  log(JSON.stringify(results, null, 2));
  return results;
};
