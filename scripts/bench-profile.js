'use strict';
// What bench-city.js does for --profile, apart from the window so it can be tested without one.

// The profile is saved through the app's own action, which only writes files: the page is loaded
// again so it starts with them. Returns what the window then shows.
async function applyProfile(page, profile) {
  await page.evaluate((id) => window.mall.call('profileSet', id), profile.id);
  await page.reload();
  await page.waitForFunction((want) => document.documentElement.dataset.effects === want.effects && !!document.body.dataset.map3d,
    profile.display, { timeout: 30000 });
  return page.evaluate(() => ({ effects: document.documentElement.dataset.effects, map3d: document.body.dataset.map3d }));
}

// "Automatic" shows a stand-in while Cinematic is made. Waits until the look has settled and
// returns the preset then drawn, or null if it was still being made at the limit.
async function settledPreset(page, limit = 240000) {
  await page.waitForTimeout(2000); // long enough for the first frames to ask for Cinematic
  try { await page.waitForFunction(() => document.getElementById('city-layer').dataset.look !== 'making', null, { timeout: limit }); }
  catch (e) { if (e.name !== 'TimeoutError') throw e; return null; }
  return page.evaluate(() => document.getElementById('city-layer').dataset.preset);
}
module.exports = { applyProfile, settledPreset };
