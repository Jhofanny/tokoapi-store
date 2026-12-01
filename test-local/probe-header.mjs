/* Ukur elemen header di viewport mobile (diagnosis tombol Masuk). */
export default async ({ page, expect, shot, log }) => {
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  const ids = ['#login-btn', '#cart-btn', '.brand', '#search-input', '.header-inner', '#auth-area', '.header-nav'];
  const out = {};
  for (const sel of ids) {
    const box = await page.locator(sel).first().boundingBox();
    out[sel] = box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.width), h: Math.round(box.height) } : null;
  }
  const vw = page.viewportSize();
  out.viewport = vw;
  log(JSON.stringify(out, null, 2));
  return out;
};
