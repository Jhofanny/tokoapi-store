/* Probe pemisahan tab user vs admin TokoAPI Store (API lokal, DB tes terpisah).
   Admin: Katalog + Dashboard (Pesanan saya tersembunyi).
   User biasa: Katalog + Pesanan saya (Dashboard tersembunyi).
   Belum login: Katalog + Pesanan saya (Dashboard tersembunyi).
   Dijalankan via: pw run --script probe-nav-split.mjs --url http://127.0.0.1:8002/toko/ --viewport mobile|desktop
*/
export default async ({ page, expect, shot, log }) => {
  const results = {};

  // 1. Belum login: Pesanan saya terlihat, Dashboard tersembunyi
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  await expect(page.locator('#nav-orders')).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  results.logged_out = 'belum login: Pesanan saya terlihat, Dashboard tersembunyi';

  // 2. Login admin: Pesanan saya tersembunyi, Dashboard terlihat
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('#login-email').fill('admin@test.local');
  await page.locator('#login-password').fill('TestAdmin123');
  await page.locator('#login-form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-orders')).toBeHidden();
  await expect(page.locator('#nav-dashboard')).toBeVisible();
  results.admin = 'admin: Pesanan saya tersembunyi, Dashboard terlihat';
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard penjual' })).toBeVisible();
  results.admin_dashboard = 'admin bisa buka Dashboard';

  // 3. Keluar, daftar akun pembeli baru: Pesanan saya terlihat, Dashboard tersembunyi
  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page.locator('#nav-orders')).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  const email = 'navsplit' + Date.now() + '@test.local';
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByRole('tab', { name: 'Daftar' }).click();
  await page.locator('#reg-name').fill('Pembeli Nav');
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('PembeliKuat123');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  await expect(page.locator('#nav-orders')).toBeVisible();
  await expect(page.locator('#nav-dashboard')).toBeHidden();
  results.buyer = 'user biasa: Pesanan saya terlihat, Dashboard tersembunyi';
  await page.getByRole('button', { name: 'Pesanan saya', exact: true }).click();
  await expect(page.locator('#orders-section')).toBeVisible();
  results.buyer_orders = 'user biasa bisa buka Pesanan saya';

  log(JSON.stringify(results, null, 2));
  return results;
};
