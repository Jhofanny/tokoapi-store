export default async ({ page, log }) => {
  const small = await page.evaluate(() => [...document.querySelectorAll('a,button,input,select,[role=button]')]
    .filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.width > 0 && (r.width < 24 || r.height < 24); })
    .map((e) => ({ tag: e.tagName, id: e.id || '', cls: String(e.className).slice(0, 40), text: (e.textContent || '').trim().slice(0, 30), w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height) })));
  log(JSON.stringify(small, null, 2));
  return small;
};
