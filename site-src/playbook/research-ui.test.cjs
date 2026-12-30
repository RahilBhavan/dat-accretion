// Optional browser smoke test. Use an existing Playwright installation and a staged public site.
const assert = require('node:assert/strict');
const { chromium } = require(process.env.DAT_PLAYWRIGHT || 'playwright-core');

async function inspect(page, base) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const fits = async () => {
    assert.deepEqual(errors, []);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  };
  await page.goto(base);
  await page.waitForSelector('#trace-plot svg');
  await fits();
  await page.selectOption('#trace-stock', 'BMNR');
  await page.click('[data-field="m"]');
  const latest = await page.inputValue('#week-select');
  await page.locator('#trace-plot').press('ArrowLeft');
  const prior = await page.inputValue('#week-select');
  assert.ok(prior < latest);
  await page.reload();
  await page.waitForSelector('#trace-plot svg');
  assert.equal(await page.inputValue('#week-select'), prior);
  assert.equal(await page.inputValue('#trace-stock'), 'BMNR');
  await page.selectOption('#trace-stock', 'SBET');
  await page.click('[data-field="s"]');
  assert.equal(await page.locator('#trace-plot polyline').count(), 0);
  assert.ok(await page.locator('#trace-plot circle').count() > 1);
  await page.click('#theme');
  if (await page.isVisible('.dat-menu')) await page.click('.dat-menu');
  await page.click('.desk-nav a[href="fundamentals.html"]');
  await page.waitForSelector('#comparison tbody tr');
  const valuation = await page.locator('#comparison tbody tr').count();
  await page.click('[data-view="3"]');
  assert.ok(await page.locator('#comparison tbody tr').count() > valuation);
  await page.selectOption('#asset', 'ETH');
  await page.click('#list [data-firm="SBET"]');
  assert.equal(await page.inputValue('#ticker'), 'SBET');
  await fits();
  if (await page.isVisible('.dat-menu')) await page.click('.dat-menu');
  await page.click('.desk-nav a[href="capital/index.html"]');
  await page.click('.issuer-links a[href="firms/MSTR.html"]');
  await fits();
  if (await page.isVisible('.dat-menu')) await page.click('.dat-menu');
  await page.click('.desk-nav a[href="../../playbook.html"]');
  await page.waitForSelector('#sim-result dl');
  await page.selectOption('#funding select', 'BMNR');
  await page.fill('#funding [name=stake]', '80');
  await page.fill('#funding [name=reward]', '3');
  assert.match(await page.innerText('#funding-result'), /Staking income/);
  await fits();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [375, 768, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: width === 375 ? 667 : 900 }, reducedMotion: 'reduce' });
      await inspect(page, process.argv[2] || 'http://127.0.0.1:8000/');
      await page.close();
      console.log('Research views passed at', width);
    }
  } finally {
    await browser.close();
  }
})();
