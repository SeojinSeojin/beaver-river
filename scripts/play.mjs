/**
 * Real-input route for Beaver River: tap/click the sluice gates on the canvas at hook-provided
 * screen positions, press Advance (button tap, or Space on desktop), score clears, reach a game
 * over, read the result card, retry the same river, open help and restart.
 */
const settle = (page) => page.waitForFunction(() => { const s = window.__game.state(); return !s.busy; }, null, { timeout: 20000 });

export async function play({ page, base, shot, check, state, mobile }) {
  const press = async (sel) => { if (mobile) { const b = await page.locator(sel).boundingBox(); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); } else await page.click(sel); };
  const tapAt = async (p) => { if (mobile) await page.touchscreen.tap(p.x, p.y); else await page.mouse.click(p.x, p.y); };
  const junction = (j) => page.evaluate((j) => window.__game.junctionScreen(j), j);
  const advance = async (how = 'button') => {
    const t = (await state()).turn;
    if (how === 'key') await page.keyboard.press('Space'); else await press('#btn-advance');
    await page.waitForFunction((t) => window.__game.state().turn > t, t, { timeout: 5000 });
    await settle(page);
  };

  await page.goto(base + '?test&seed=4242');
  await page.waitForSelector('#play');
  await page.waitForTimeout(1500);
  await shot('01-intro');
  await press('#play');
  await page.waitForTimeout(400);
  let s = await state();
  check('river starts at turn 0 with logs afloat and a two-item preview', s.turn === 0 && s.score === 0 && s.river.filter((w) => w !== null).length === 2 && s.preview.length === 2 && !s.modal);
  await shot('02-start');

  // toggle each gate by tapping its junction on the canvas
  for (let j = 0; j < 3; j++) {
    const before = (await state()).gates[j];
    await tapAt(await junction(j));
    await page.waitForTimeout(120);
    const after = (await state()).gates[j];
    check(`${mobile ? 'tap' : 'click'} on junction ${j + 1} flips its gate`, after === 1 - before, `${before}→${after}`);
  }
  await page.waitForTimeout(400);
  await shot('03-gates-switched');
  // tapping open grass does nothing
  const vp = page.viewportSize();
  const g0 = (await state()).gates.join();
  await tapAt({ x: 12, y: vp.height * 0.5 });
  check('tapping open grass leaves the gates alone', (await state()).gates.join() === g0);

  // advance: Space on desktop, the button on touch
  const r0 = (await state()).river;
  await advance(mobile ? 'button' : 'key');
  s = await state();
  check(`${mobile ? 'Advance button' : 'Space'} moves the river one step`, s.turn === 1 && JSON.stringify(s.river) !== JSON.stringify(r0), `turn=${s.turn}`);

  // play deliberately: set the gates the lookahead planner suggests by tapping them, then Advance
  let turns = 0, clearShot = false;
  const target = 3;
  while (!(await state()).over && (await state()).clears < target && turns < 60) {
    const sug = await page.evaluate(() => window.__game.suggest());
    const gates = (await state()).gates;
    for (let j = 0; j < 3; j++) if (sug[j] !== gates[j]) {
      await tapAt(await junction(j));
      await page.waitForTimeout(60);
    }
    const now = (await state()).gates;
    if (now.join() !== sug.join()) check('gates follow taps during play', false, `${now} vs ${sug}`);
    const before = await state();
    await advance();
    turns++;
    const after = await state();
    if (after.clears > before.clears && !clearShot) { clearShot = true; await page.waitForTimeout(250); await shot('04-first-clear'); }
    if (turns === 10) await page.click('#btn-motion'); // speed the rest of the route up (reduced motion)
  }
  s = await state();
  check('deliberate routing clears pens and scores', s.clears >= target && s.score >= target * 100, `clears=${s.clears} score=${s.score} turn=${s.turn}`);
  check('logs never overlap or vanish from the view', s.logMeshes === s.river.filter((w) => w !== null).length + s.bays.reduce((n, b) => n + b.woods.length, 0) + s.buffer, `meshes=${s.logMeshes}`);
  await page.click('#btn-motion'); // full motion back on for the screenshot
  await page.waitForTimeout(500);
  await shot('05-midgame');

  // now stop steering: just keep advancing until the river overflows or jams
  let guard = 0;
  while (!(await state()).over && guard++ < 80) {
    await advance();
    if ((await state()).buffer >= 2 && guard < 40) { await page.waitForTimeout(200); await shot('06-inlet-danger'); guard = Math.max(guard, 40); }
  }
  s = await state();
  check('neglecting the gates ends the game (overflow or jam)', s.over && (s.reason === 'overflow' || s.reason === 'jam'), `reason=${s.reason} turn=${s.turn}`);
  const advanceDisabled = await page.locator('#btn-advance').isDisabled();
  check('Advance is disabled after game over', advanceDisabled);
  await page.waitForSelector('#btn-retry', { timeout: 6000 });
  await page.waitForTimeout(500);
  await shot('07-result');
  const shown = Number(await page.textContent('#final-score'));
  check('result card shows the final score', shown === s.score, `${shown} vs ${s.score}`);
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('beaver-river:best') || '0'));
  check('best score stored locally', best >= s.score && best > 0, `best=${best}`);

  await press('#btn-retry');
  await page.waitForTimeout(300);
  s = await state();
  check('retry restarts the same river', s.seed === 4242 && s.turn === 0 && s.score === 0 && !s.over && s.logMeshes === 2);
  await advance();
  check('the retried river plays', (await state()).turn === 1);

  await press('#btn-help');
  await page.waitForSelector('#play');
  await page.waitForTimeout(400);
  await shot('08-help');
  await press('#play');
  await press('#btn-restart');
  await page.waitForTimeout(300);
  s = await state();
  check('restart starts a fresh river', s.turn === 0 && s.score === 0 && !s.over);
}
