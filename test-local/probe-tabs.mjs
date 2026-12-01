/* Ukur sumber overflow mobile saat login admin: .view-tabs + header.
   Dijalankan via: pw run --script probe-tabs.mjs --url http://127.0.0.1:8002/toko/ --viewport mobile
*/
export default async ({ page, expect, shot, log }) => {
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.locator('#login-email').fill('admin@test.local');
  await page.locator('#login-password').fill('TestAdmin123');
  await page.locator('#login-form button[type="submit"]').click();
  await expect(page.getByRole('button', { name: 'Keluar' })).toBeVisible();
  const out = await page.evaluate(() => {
    const de = document.documentElement;
    const tabs = document.querySelector('.view-tabs');
    const tr = tabs.getBoundingClientRect();
    const wrap = document.querySelector('main.container');
    const wr = wrap.getBoundingClientRect();
    const auth = document.querySelector('.auth-area');
    const ar = auth ? auth.getBoundingClientRect() : null;
    const over = [];
    document.querySelectorAll('body *:not(.cart-drawer):not(.cart-drawer *)').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > de.clientWidth + 0.5) {
        over.push(el.tagName + '.' + String(el.className).split(' ')[0] + ' right=' + Math.round(r.right) + ' "' + (el.textContent || '').trim().slice(0, 20) + '"');
      }
    });
    return {
      clientWidth: de.clientWidth, scrollWidth: de.scrollWidth,
      tabs: { left: Math.round(tr.left), right: Math.round(tr.right), width: Math.round(tr.width) },
      wrap: { left: Math.round(wr.left), right: Math.round(wr.right), width: Math.round(wr.width) },
      auth: ar ? { left: Math.round(ar.left), right: Math.round(ar.right), width: Math.round(ar.width) } : null,
      over: [...new Set(over)].slice(0, 10),
    };
  });
  log(JSON.stringify(out, null, 2));
  return out;
};
