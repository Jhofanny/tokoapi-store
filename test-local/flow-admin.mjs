/* Alur dashboard admin TokoAPI Store (API lokal, DB tes terpisah).
   Akun admin TES lokal saja (sama seperti seed_products.py):
   admin@test.local / TestAdmin123 — BUKAN kredensial live.
   Dijalankan via: pw run --script flow-admin.mjs --url http://127.0.0.1:8002/toko/ --viewport mobile|desktop
*/
export default async ({ page, expect, shot, log }) => {
  const sku = 'TST-' + String(Date.now()).slice(-6);
  const results = {};

  // 1. Katalog termuat, tab Dashboard belum terlihat (belum login)
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  results.gating_awal = 'tab Dashboard tersembunyi sebelum login';

  // 2. Login sebagai admin tes
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('#login-email').fill('admin@test.local');
  await page.locator('#login-password').fill('TestAdmin123');
  await page.locator('#login-form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeVisible();
  results.login_admin = 'admin@test.local masuk, tab Dashboard muncul';
  await shot('01-dashboard-tab-muncul');

  // 3. Buka Dashboard -> Ringkasan (default): kartu statistik + daftar
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard penjual' })).toBeVisible();
  await expect(page.getByText('Pendapatan (dibayar)')).toBeVisible();
  await expect(page.locator('#dash-stats .stat-card')).toHaveCount(4);
  await expect(page.locator('#dash-per-day .kv-row').first()).toBeVisible();
  await shot('02-ringkasan');
  results.ringkasan = '4 kartu statistik + pendapatan per hari tampil';

  // 4. Produk: tambah produk baru
  await page.getByRole('tab', { name: 'Produk' }).click();
  await page.getByRole('button', { name: 'Tambah produk' }).click();
  await expect(page.getByRole('heading', { name: 'Tambah produk' })).toBeVisible();
  await page.locator('#pf-sku').fill(sku);
  await page.locator('#pf-name').fill('Produk Tes Dashboard');
  await page.locator('#pf-category').fill('tes');
  await page.locator('#pf-price').fill('10000');
  await page.locator('#pf-stock').fill('5');
  await page.locator('#pf-desc').fill('Produk tes milestone 3');
  await page.locator('#product-form button[type="submit"]').click();
  await expect(page.locator('#dash-products-list').getByText(sku)).toBeVisible();
  await shot('03-produk-ditambah');
  results.tambah_produk = sku + ' -> Produk Tes Dashboard tampil di daftar';

  // 5. Ubah stok produk baru: 5 -> 6 via stepper (cari baris lewat SKU unik)
  const row = page.locator('.dash-row', { hasText: sku });
  await row.getByRole('button', { name: 'Tambah stok Produk Tes Dashboard' }).click();
  await expect(row.locator('.stepper-value')).toHaveText('6');
  await shot('04-stok-diubah');
  results.ubah_stok = 'stok 5 -> 6 via stepper';

  // 6. Pesanan: filter Dibayar, ubah status satu pesanan -> Dikirim.
  // Tunggu sampai daftar benar-benar terfilter (klik chip memicu reload
  // async; membaca baris pertama sebelum selesai adalah race).
  await page.getByRole('tab', { name: 'Pesanan' }).click();
  await page.locator('#dash-order-chips').getByRole('button', { name: 'Dibayar', exact: true }).click();
  await expect(page.locator('#dash-orders-list .order-row').first().locator('.status-badge')).toHaveText('Dibayar');
  const firstRow = page.locator('#dash-orders-list .order-row').first();
  const orderText = await firstRow.locator('.order-id').textContent();
  const orderId = orderText.match(/#(\d+)/)[1];
  await firstRow.click();
  await expect(page.getByRole('heading', { name: 'Pesanan #' + orderId })).toBeVisible();
  await expect(page.getByText('Pembeli #')).toBeVisible();
  await shot('05-detail-pesanan-admin');
  await page.getByRole('button', { name: 'Tandai dikirim' }).click();
  await expect(page.getByText('jadi Dikirim')).toBeVisible();
  // Pesanan kini berstatus Dikirim: cek lewat filter Dikirim
  await page.locator('#dash-order-chips').getByRole('button', { name: 'Dikirim', exact: true }).click();
  await expect(page.getByText('Pesanan #' + orderId).first()).toBeVisible();
  await shot('06-pesanan-dikirim');
  results.ubah_status = 'Pesanan #' + orderId + ' Dibayar -> Dikirim';

  // 7. Audit log: aksi barusan tercatat
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.getByText('product.create').first()).toBeVisible();
  await expect(page.getByText('order.status').first()).toBeVisible();
  await shot('07-audit-log');
  results.audit = 'product.create + order.status tercatat';

  // 8. Gating: logout -> daftar akun biasa -> tab Dashboard hilang
  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  const email = `pembeli${Date.now()}@test.local`;
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByRole('tab', { name: 'Daftar' }).click();
  await page.locator('#reg-name').fill('Pembeli Tes');
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('PembeliKuat123');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  await shot('08-tanpa-dashboard-untuk-user-biasa');
  results.gating_user = 'akun biasa tidak melihat tab Dashboard';

  log(JSON.stringify(results, null, 2));
  return results;
};
