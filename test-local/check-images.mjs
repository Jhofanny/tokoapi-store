/* Cek gambar produk di katalog + dialog detail + keranjang (API lokal, DB tes).
   Dijalankan via: pw run --script check-images.mjs --url http://127.0.0.1:8002/toko/ --viewport desktop
*/
export default async ({ page, expect, shot, log }) => {
  const email = `cekimg${Date.now()}@test.local`;
  const results = {};

  // 1. Katalog: semua kartu menampilkan <img> yang benar-benar termuat
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  await expect(page.getByText('8 produk')).toBeVisible();
  const imgs = await page.locator('.product-tile img').evaluateAll((els) =>
    els.map((e) => ({ src: e.getAttribute('src'), ok: e.complete && e.naturalWidth > 0 })));
  results.katalog_img = imgs;
  if (imgs.length !== 8 || !imgs.every((i) => i.ok)) throw new Error('gambar katalog bermasalah: ' + JSON.stringify(imgs));

  // 2. Daftar akun baru (supaya bisa tambah ke keranjang)
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByRole('tab', { name: 'Daftar' }).click();
  await page.locator('#reg-name').fill('Cek Gambar');
  await page.locator('#reg-email').fill(email);
  await page.locator('#reg-password').fill('CekGambar123');
  await page.getByRole('button', { name: 'Buat akun' }).click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  results.daftar = email + ' -> masuk otomatis';

  // 3. Detail produk: gambar tampil di dialog
  await page.getByRole('button', { name: /Kopi Arabika 250g/ }).click();
  await expect(page.getByRole('heading', { name: 'Kopi Arabika 250g' })).toBeVisible();
  const pdImg = await page.locator('#pd-tile img').evaluate((e) => ({ src: e.getAttribute('src'), ok: e.complete && e.naturalWidth > 0 }));
  results.detail_img = pdImg;
  if (!pdImg.ok) throw new Error('gambar dialog gagal dimuat: ' + JSON.stringify(pdImg));
  await shot('04-detail-gambar');

  // 4. Tambah ke keranjang, cek gambar di keranjang
  await page.getByRole('button', { name: 'Tambah ke keranjang' }).click();
  await expect(page.locator('#cart-count')).toHaveText('1');
  await page.getByRole('button', { name: 'Buka keranjang belanja' }).click();
  await expect(page.getByText('Kopi Arabika 250g').first()).toBeVisible();
  const cartImg = await page.locator('.cart-item-tile img').evaluate((e) => ({ src: e.getAttribute('src'), ok: e.complete && e.naturalWidth > 0 }));
  results.keranjang_img = cartImg;
  if (!cartImg.ok) throw new Error('gambar keranjang gagal dimuat: ' + JSON.stringify(cartImg));
  await shot('05-keranjang-gambar');

  log(JSON.stringify(results, null, 2));
  return results;
};
