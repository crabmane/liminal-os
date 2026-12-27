// Drive the actual first-run dialog using normal keyboard controls. No
// preference injection or application shortcuts to bypass the experience.
async function completeFirstArrival(page, check) {
  const arrival = page.locator('#cinematic-overlay[data-mode="arrival"]');
  await arrival.waitFor({ state: 'visible', timeout: 20000 });
  const entrance = arrival.getByRole('button', { name: /^(Skip arrival|Begin employee orientation)$/ }).first();
  await entrance.waitFor({ state: 'visible', timeout: 10000 });
  const observed = () => page.evaluate(() => {
    const dialog = document.getElementById('cinematic-overlay');
    const map = document.getElementById('mall-map').getBoundingClientRect();
    const hit = document.elementFromPoint(map.left + map.width / 2, map.top + map.height / 2);
    return { active: dialog.contains(document.activeElement), pointerBlocked: !!hit && dialog.contains(hit),
      inert: [...document.querySelectorAll('.mast, main.station, footer.hud')].every(el => el.inert),
      selected: document.querySelector('#mall-map .district.selected')?.getAttribute('data-district'),
      stage: document.querySelector('#mall-map [data-colony="stage"]')?.getAttribute('transform') };
  });
  const before = await observed();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Tab');
  const after = await observed();
  check('First arrival holds keyboard focus and isolates the underlying colony map',
    before.active && before.inert && before.pointerBlocked && after.active && after.inert && after.pointerBlocked &&
    before.selected === after.selected && before.stage === after.stage, { before, after });
  await entrance.press('Enter');
  const tutorial = page.locator('#cinematic-overlay[data-mode="tutorial"]');
  await tutorial.waitFor({ state: 'visible', timeout: 10000 });
  const validate = tutorial.getByRole('button', { name: 'Validate objective', exact: true });
  await validate.press('Enter');
  await tutorial.getByRole('heading', { name: 'EMPLOYEE ORIENTATION · 2/8' }).waitFor({ timeout: 10000 });
  await tutorial.getByRole('button', { name: 'Skip orientation', exact: true }).press('Enter');
  await page.locator('#cinematic-overlay').waitFor({ state: 'hidden', timeout: 10000 });
  const restored = await page.evaluate(async () => ({
    prefs: await window.mall.call('cinematicGet'),
    inert: [...document.querySelectorAll('.mast, main.station, footer.hud')].some(el => el.inert)
  }));
  check('Keyboard arrival and orientation exit restore the workspace and persist only reviewed progress',
    !restored.inert && restored.prefs.openingSeen === true &&
    restored.prefs.tutorialChapter === 1 && restored.prefs.tutorialCompleted === false, restored);
}
async function confirmArrivalDoesNotReplay(page, check) {
  // Wait for initialization, not a hidden element which is hidden before start.
  await page.waitForSelector('#mall-map[data-mode="colony"] [data-district="nexus"]', { timeout: 20000 });
  const result = await page.evaluate(async () => ({
    prefs: await window.mall.call('cinematicGet'),
    hidden: document.getElementById('cinematic-overlay').hidden
  }));
  check('Arrival remains dismissed after relaunch', result.hidden && result.prefs.openingSeen === true &&
    result.prefs.tutorialChapter === 1 && !result.prefs.tutorialCompleted, result);
}
module.exports = { completeFirstArrival, confirmArrivalDoesNotReplay };
