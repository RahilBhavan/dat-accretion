// Run against the integrated public artifact with DAT_SITE set.
const { chromium } = require(process.env.DAT_PLAYWRIGHT || 'playwright-core');
const path = require('node:path'),
  fs = require('node:fs'),
  assert = require('node:assert/strict');
const base = process.env.DAT_SITE,
  host = 'https://rahilbhavan.github.io';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
  try {
    for (const width of [1280, 375, 320]) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        colorScheme: width === 320 ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      const errors = [];
      page.on('pageerror', (e) => {console.error(e);errors.push(e.message)});
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text());
      });
      page.setDefaultTimeout(4000);
      await page.route('**/*', (r) => {
        const url = new URL(r.request().url());
        assert.equal(url.origin, host);
        const asset=url.pathname.slice('/dat-accretion/'.length);
        return r.fulfill({ path: path.join(base, asset) });
      });
      await page.goto(host + '/dat-accretion/fundamentals.html');
      for (const id of ['valuation', 'allocation', 'credit', 'preferred', 'markets', 'report']) {
        await page.click('#research-nav a[href*="view=' + id + '"]');
        await page.waitForSelector('#r-output .r-stats');
        await page.evaluate(() => document.fonts.ready);
        assert.equal(await page.locator('h1:visible').count(), 1);
        assert.doesNotMatch(await page.innerText('#r-output'), /NaN|undefined|Infinity/);
        assert.ok(
          await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          id + ' overflow at ' + width,
        );
        assert.deepEqual(errors, []);
        if (process.env.QA)
          await page.screenshot({ path: path.join(process.env.QA, width + id + '.png'), fullPage: true });
        if (['valuation', 'allocation', 'credit', 'preferred'].includes(id)) {
          const panel = page.locator('.r-map');
          const tile = panel.locator('[data-cell="0"]');
          const pinnedAxis = await panel.locator('.r-pan').evaluate((pan) => {
            pan.scrollLeft = pan.scrollWidth;
            const axis = pan.querySelector('.r-tiles span').getBoundingClientRect();
            const left = pan.getBoundingClientRect().left;
            pan.scrollLeft = 0;
            return axis.left >= left - 1 && axis.left <= left + 6;
          });
          assert.ok(pinnedAxis, id + ' scrolled the row labels away');
          await tile.click();
          await panel.locator('[data-pin]').click();
          await tile.press('ArrowRight');
          assert.equal(await panel.locator('[data-cell="1"]').getAttribute('aria-pressed'), 'true');
          assert.match(await panel.locator('small').innerText(), /Pinned/);
          if (id === 'credit' || id === 'preferred') {
            await panel.locator('[data-apply]').click();
            const field = id === 'credit' ? 'move' : 'vol';
            assert.equal(
              await page.inputValue('#r-form [name=' + field + ']'),
              id === 'credit' ? '-65' : '50',
            );
          }
        }
        if (id === 'valuation') {
          const selected = await page.selectOption('#r-form select[name=start]', { index: 3 });
          await page.reload();
          assert.equal(await page.inputValue('#r-form select[name=start]'), selected[0]);
        }
        if (id === 'allocation') {
          await page.selectOption('#r-form select[name=ticker]', 'BMNR');
          await page.waitForURL(/ticker=BMNR/);
          await page.waitForSelector('#r-output .r-stats');
          assert.match(await page.innerText('#r-output'), /Estimated issuance/);
        }
        if (id === 'credit') {
          await page.selectOption('#r-form select[name=ticker]', 'MSTR');
          await page.waitForSelector('[name=roll]');
          await page.fill('[name=roll]', '100');
          await page.selectOption('[name=calendar]', 'maturity');
          assert.match(await page.innerText('#r-output'), /2032-06-15/);
          await page.fill('[name=stock]', '1010');
          assert.match(await page.innerText('#r-output'), /No remaining modeled/);
        }
        if (id === 'preferred') {
          await page.fill('[name=required]', '0');
          assert.equal(await page.innerText('#r-output'), '');
          await page.fill('[name=required]', '10');
          assert.match(await page.innerText('#r-output'), /\$80.00/);
        }
        if (id === 'markets') {
          const surface = page.locator('mstr-surface');
          assert.equal(await surface.locator('.cell:enabled').count(), 492);
          await surface
            .locator('[data-j="4"][data-i="23"]')
            .dragTo(surface.locator('[data-j="4"][data-i="24"]'));
          assert.match(await surface.locator('#trade').innerText(), /spread/);
          assert.ok(await surface.locator('#transfer').isHidden());
          await surface.locator('#strategy').selectOption({ index: 0 });
          await surface.locator('#transfer').click();
          assert.equal(await page.inputValue('#r-form [name=k]'), '65');
          assert.equal(await page.inputValue('#r-form [name=days]'), '31');
          assert.ok(Number(await page.inputValue('#r-form [name=premium]'))>0);
          assert.match(await page.innerText('#call-basis'), /Synthetic scenario/);
          await page.selectOption('[name=instrument]', 'SBET');
          await page.selectOption('[name=window]', '126');
          await page.click('button[data-term="1"]');
          assert.ok(Number(await page.inputValue('[name=days]')) > 0);
          await page.fill('[name=k]', '860');
          assert.match(await page.innerText('#r-output'), /SBET versus ETH/);
          assert.match(await page.innerText('#r-output'), /860.00/);
        }
        if (id === 'markets') {
          const upload = async (value) =>
            page.setInputFiles('#r-upload', {
              name: 'synthetic.json',
              mimeType: 'application/json',
              buffer: Buffer.from(JSON.stringify(value)),
            });
          await page.click('#r-import summary');
          await upload({
            symbol: 'MSTR',
            spot: 100,
            asof: '2026-12-29',
            quotes: [['2027-02-02', 100, 'C', 30, 1, 2]],
          });
          await page.waitForFunction(() =>
            document.querySelector('#r-status').textContent.includes('Local import'),
          );
          assert.equal(await page.inputValue('[name=k]'), '100');
          await upload({ symbol: 'OTHER' });
          await page.waitForFunction(() =>
            document.querySelector('#r-status').textContent.includes('retained'),
          );
          assert.equal(await page.inputValue('[name=k]'), '100');
        }
        if (id === 'report') {
          if (width === 1280 && process.env.QA)
            await page.pdf({
              path: path.join(process.env.QA, 'report.pdf'),
              format: 'A4',
              margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' },
            });
          for (const ticker of await page
            .locator('#r-form [name=ticker] option')
            .evaluateAll((os) => os.map((o) => o.value))) {
            await page.selectOption('#r-form select[name=ticker]', ticker);
            await page.waitForURL(new RegExp('ticker=' + ticker));
            await page.waitForSelector('.r-report');
            assert.equal(await page.locator('.r-report article').count(), 7);
            assert.doesNotMatch(await page.innerText('#r-output'), /undefined|NaN/);
          }
        }
        assert.deepEqual(errors, []);
      }
      console.log('Six issuer views passed at', width);
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
