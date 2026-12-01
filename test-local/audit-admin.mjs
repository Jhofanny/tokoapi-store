/* Audit dashboard admin: overflow horizontal + gambar rusak + error,
   di semua tab dashboard (Ringkasan/Produk/Pesanan/Audit log) + katalog.
   Akun admin TES lokal saja (sama seperti seed_products.py).
   Dijalankan via: pw run --script audit-admin.mjs --url http://127.0.0.1:8002/toko/ --viewport desktop|tablet|mobile
*/
export default async ({ page, expect, shot, log }) => {
  const findings = {};

  async function measure(label) {
    const m = await page.evaluate(() => {
      const de = document.documentElement;
      const broken = [...document.images]
        .filter((img) => img.getAttribute('src') && (!img.complete || img.naturalWidth === 0))
        .map((img) => img.getAttribute('src'));
      const wide = [];
      document.querySelectorAll('body *').forEach((el) => {
        if (el.closest('.cart-drawer')) return; // drawer off-canvas by design
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') return;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > de.clientWidth + 1) {
          wide.push(el.tagName + '.' + String(el.className).split(' ')[0] + ' right=' + Math.round(r.right));
        }
      });
      return {
        overflowX: de.scrollWidth - de.clientWidth,
        scrollWidth: de.scrollWidth,
        clientWidth: de.clientWidth,
        brokenImages: broken,
        wideElements: [...new Set(wide)].slice(0, 8),
      };
    });
    findings[label] = m;
    if (m.overflowX > 0) log(`OVERFLOW ${label}: ${m.overflowX}px — ${m.wideElements.join(' | ')}`);
    if (m.brokenImages.length) log(`GAMBAR RUSAK ${label}: ${m.brokenImages.join(', ')}`);
    return m;
  }

  // Login admin
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('#login-email').fill('admin@test.local');
  await page.locator('#login-password').fill('TestAdmin123');
  await page.locator('#login-form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();

  // Katalog (sebagai admin, katalog tetap tampil)
  await measure('katalog');
  await shot('audit-katalog');

  // Dashboard: semua 4 tab
  await page.getByRole('button', { name: 'Dashboard', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard penjual' })).toBeVisible();
  await measure('dashboard-ringkasan');
  await shot('audit-dash-ringkasan');

  await page.getByRole('tab', { name: 'Produk' }).click();
  await expect(page.locator('#dash-products-list .dash-row').first()).toBeVisible();
  await measure('dashboard-produk');
  await shot('audit-dash-produk');

  await page.getByRole('tab', { name: 'Pesanan' }).click();
  await expect(page.locator('#dash-orders-list .order-row').first()).toBeVisible();
  await measure('dashboard-pesanan');
  await shot('audit-dash-pesanan');

  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.locator('#dash-audit-list .dash-row').first()).toBeVisible();
  await measure('dashboard-audit');
  await shot('audit-dash-audit');

  // Pemisahan tab (2026-12-01): admin TIDAK melihat "Pesanan saya"
  // (hanya Katalog + Dashboard); tombolnya harus tersembunyi.
  await expect(page.getByRole('button', { name: 'Pesanan saya', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Dashboard', exact: true })).toBeVisible();

  const bad = Object.entries(findings).filter(([, m]) => m.overflowX > 0 || m.brokenImages.length > 0);
  log(JSON.stringify({ findings, overflowAtauGambarRusak: bad.length }, null, 2));
  return { findings, masalah: bad.length };
};
