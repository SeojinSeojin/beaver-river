export async function play({ page, base, shot, check, state, mobile }) {
  await page.goto(base + '?test');
  await page.click('#play');
  const before = (await state()).score;
  const vp = page.viewportSize();
  if (mobile) await page.touchscreen.tap(vp.width / 2, vp.height / 2); else await page.mouse.click(vp.width / 2, vp.height / 2);
  await page.waitForTimeout(400);
  check('tap increments score', (await state()).score === before + 1);
  await shot('demo');
}
