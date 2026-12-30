// Pass the staged Pages directory. Requests stay inside the local artifact.
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.DAT_PLAYWRIGHT || 'playwright-core');

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium' });
  try {
    for (const width of [320, 390, 768, 1280, 1440]) {
      const page = await browser.newPage({
        viewport: {width, height: 820}, reducedMotion: 'reduce',
        colorScheme: width === 390 || width === 1280 ? 'dark' : 'light'
      });
      page.setDefaultTimeout(6000);
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      const base = 'https://weekly.test/dat-accretion/';
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (!url.href.startsWith(base)) return route.abort();
        return route.fulfill({path: path.join(process.argv[2], url.pathname.slice('/dat-accretion/'.length))});
      });
      const fits = async name => {
        await page.evaluate(() => document.fonts.ready);
        assert.deepEqual(errors, []);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + width);
        if (process.env.CAPTURES) await page.screenshot({path: path.join(process.env.CAPTURES, name + width + '.png')});
      };
      await page.goto(base + 'index.html?firm=BMNR');
      await page.waitForSelector('#trace-plot svg');
      await fits('weekly');
      await page.click('#stock-moves');
      await page.waitForSelector('#tape tbody');
      assert.equal(await page.inputValue('#symbol'), 'BMNR');
      await fits('trader');
      await page.goto(base + 'index.html?firm=BMNR');
      await page.waitForSelector('#trace-plot svg');
      await page.click('#prev');
      const date = await page.inputValue('#week-select');
      await page.click('#week-actions a[href^="financing"]');
      await page.waitForSelector('#comparison .reading');
      assert.equal(await page.inputValue('#firm'), 'BMNR');
      assert.equal(await page.inputValue('#to'), date);
      await fits('finance');
      await page.click('#finance-actions a[href^="index"]');
      await page.waitForSelector('#week-actions strong');
      assert.equal(await page.inputValue('#week-select'), date);
      await page.selectOption('#trace-stock', 'SBET');
      await page.click('#week-actions a[href^="playbook"]');
      await page.waitForSelector('#sim-result dl');
      assert.equal(await page.inputValue('#sim [name=firm]'), 'SBET');
      await page.goto(base + 'fundamentals.html?ticker=SBET#statement');
      await page.waitForSelector('#statement-actions strong');
      assert.equal(await page.inputValue('#ticker'), 'SBET');
      await page.selectOption('#ticker', 'DFDV');
      assert.equal(await page.locator('#statement-actions a[href^="index"]').count(), 0);
      await fits('statement');
      assert.equal(await page.getAttribute('#statement-actions a[href^="trader"]','href'), 'trader.html?ticker=DFDV#risk');
      assert.match(await page.innerText('#research-nav a[href*="view=valuation"]'), /MSTR/);
      assert.match(await page.getAttribute('#research-nav a[href*="view=allocation"]', 'href'), /ticker=DFDV/);
      await page.click('#statement-actions a[href*="view=report"]');
      await page.waitForSelector('#study h1');
      assert.match(await page.innerText('#study h1'), /DFDV/);
      await page.goto(base + 'capital/firms/MSTR.html');
      if (await page.isVisible('.dat-menu')) await page.click('.dat-menu');
      await page.click('#dat-links summary');
      await page.locator('.dat-tools a').first().focus();
      await fits('tools');
      for (const href of await page.locator('#dat-links a').evaluateAll(links => links.map(a => a.href))) {
        if (href.startsWith(base)) assert.ok(fs.existsSync(path.join(process.argv[2], href.slice(base.length))), href);
      }
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('#dat-links summary').evaluate(el => document.activeElement === el));
      await page.click('#dat-links summary');
      await page.click('.dat-tools a[href$="deployment.html"]');
      assert.equal(await page.getAttribute('#dat-links [aria-current]', 'href'), 'deployment.html');
      await fits('deployment');
      await page.close();
      console.log('Research workflows passed at', width);
    }
  } finally {
    await browser.close();
  }
})();
