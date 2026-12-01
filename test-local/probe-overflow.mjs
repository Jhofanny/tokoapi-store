/* Cari sumber overflow 4px di mobile + img tanpa src.
   Dijalankan via: pw run --script probe-overflow.mjs --url http://127.0.0.1:8002/toko/ --viewport mobile
*/
export default async ({ page, expect, shot, log }) => {
  await expect(page.getByRole('heading', { name: 'Katalog' })).toBeVisible();
  const out = await page.evaluate(() => {
    const de = document.documentElement;
    const rows = [];
    document.querySelectorAll('body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > de.clientWidth + 0.5) {
        const cs = getComputedStyle(el);
        rows.push({
          tag: el.tagName,
          cls: String(el.className).split(' ')[0],
          id: el.id || '',
          text: (el.textContent || '').trim().slice(0, 30),
          right: Math.round(r.right),
          left: Math.round(r.left),
          width: Math.round(r.width),
          position: cs.position,
          transform: cs.transform,
          inDrawer: !!el.closest('.cart-drawer'),
          hidden: cs.visibility === 'hidden' || cs.display === 'none',
        });
      }
    });
    const imgs = [...document.images].map((img) => ({
      src: img.getAttribute('src'),
      complete: img.complete,
      naturalWidth: img.naturalWidth,
      loading: img.getAttribute('loading'),
      cls: String(img.className).split(' ')[0],
    }));
    return { clientWidth: de.clientWidth, scrollWidth: de.scrollWidth, rows, imgs };
  });
  log(JSON.stringify(out, null, 2));
  return out;
};
