/* Serangan ke TokoAPI Store (API lokal, DB tes terpisah):
   1. Bypass guard nav: admin klik tombol "Pesanan saya" yang tersembunyi
      -> harus mendarat di Dashboard, bukan Pesanan saya. User biasa klik
      tombol "Dashboard" yang tersembunyi -> harus mendarat di Katalog.
   2. XSS nama produk: admin buat produk bernama <img onerror=alert(1)>
      -> pembeli melihatnya sebagai TEKS, tidak ada dialog alert.
   3. XSS nama user: daftar dengan nama <script>alert(1)</script>
      -> chip nama di header tampil sebagai TEKS, tidak ada alert.
   Dijalankan via: pw run --script probe-attack-nav-xss.mjs --url http://127.0.0.1:8002/toko/ --viewport desktop
*/
export default async ({ page, expect, shot, log }) => {
  const results = {};
  let dialogFired = false;
  page.on('dialog', async (d) => { dialogFired = true; await d.dismiss(); });
  const XSS_NAME = '<img src=x onerror=alert(1)>';
  const XSS_USER = '<script>alert(1)</script>';

  // 1a. Admin: klik tombol Pesanan saya yang tersembunyi
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('#login-email').fill('admin@test.local');
  await page.locator('#login-password').fill('TestAdmin123');
  await page.locator('#login-form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-orders')).toBeHidden();
  await page.evaluate(() => document.getElementById('nav-orders').click());
  await expect(page.locator('#dashboard-section')).toBeVisible();
  await expect(page.locator('#orders-section')).toBeHidden();
  results.guard_admin = 'admin klik nav-orders tersembunyi -> mendarat di Dashboard';

  // 1b. Admin buat produk XSS
  await page.getByRole('tab', { name: 'Produk' }).click();
  await page.getByRole('button', { name: 'Tambah produk' }).click();
  await page.locator('#pf-sku').fill('XSS-1');
  await page.locator('#pf-name').fill(XSS_NAME);
  await page.locator('#pf-category').fill('tes');
  await page.locator('#pf-price').fill('10000');
  await page.locator('#pf-stock').fill('5');
  await page.locator('#pf-desc').fill('produk uji xss');
  await page.locator('#product-form button[type="submit"]').click();
  await expect(page.locator('#dash-products-list').getByText('XSS-1')).toBeVisible();
  results.xss_product_created = 'produk XSS-1 dibuat admin, tampil di daftar dashboard';
  await page.getByRole('button', { name: 'Keluar' }).click();

  // 2. User biasa: klik tombol Dashboard yang tersembunyi -> Katalog
  const email = 'xss' + Date.now() + '@test.local';
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByRole('tab', { name: 'Daftar' }).click();
  await page.locator('#reg-name').fill(XSS_USER);
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('PembeliKuat123');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  await page.evaluate(() => document.getElementById('nav-dashboard').click());
  await expect(page.locator('#catalog-section')).toBeVisible();
  await expect(page.locator('#dashboard-section')).toBeHidden();
  results.guard_user = 'user biasa klik nav-dashboard tersembunyi -> mendarat di Katalog';

  // 3. Nama user XSS tampil sebagai teks di header, tidak ada alert
  const chip = page.locator('.user-name');
  await expect(chip).toHaveText(XSS_USER);
  results.xss_username = 'nama <script>alert(1)</script> tampil sebagai teks di header';

  // 4. Nama produk XSS tampil sebagai teks di katalog + detail, tidak ada img suntikan
  await expect(page.locator('.product-name', { hasText: XSS_NAME })).toBeVisible();
  await expect(page.locator('img[src="x"]')).toHaveCount(0);
  await page.locator('.product-name', { hasText: XSS_NAME }).click();
  await expect(page.locator('#pd-name')).toHaveText(XSS_NAME);
  results.xss_product_render = 'nama produk XSS tampil sebagai teks di katalog + detail';
  await expect(dialogFired).toBe(false);
  results.no_dialog = 'tidak ada dialog alert yang menyala selama tes';

  // 5. Bersihkan: hapus produk XSS-1 sebagai admin (coba via UI; DB dibersihkan juga dari shell)
  try {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Keluar' }).click();
    await page.getByRole('button', { name: 'Masuk', exact: true }).click();
    await page.locator('#login-email').fill('admin@test.local');
    await page.locator('#login-password').fill('TestAdmin123');
    await page.locator('#login-form button[type="submit"]').click();
    await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
    await page.getByRole('tab', { name: 'Produk' }).click();
    const row = page.locator('.dash-row', { hasText: 'XSS-1' });
    await row.getByRole('button', { name: 'Hapus' }).click();
    await row.getByRole('button', { name: /Yakin hapus/ }).click();
    results.cleanup = 'produk XSS-1 dihapus via UI admin';
  } catch (e) {
    results.cleanup = 'hapus via UI gagal, bersihkan lewat DB di shell';
  }

  log(JSON.stringify(results, null, 2));
  return results;
};
