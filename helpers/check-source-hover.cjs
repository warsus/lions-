const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.LIONS_PLAYWRIGHT_MODULE || 'playwright-core');

const root = path.resolve(__dirname, '..');
const probe = process.argv.includes('--probe');
const server = http.createServer((request, response) => {
  const file = path.resolve(root, '.' + decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
  if (path.relative(root, file).startsWith('..') || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404).end(); return;
  }
  const mime = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml' };
  response.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: process.env.LIONS_CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined),
    headless: true,
  });
  try {
    for (const [mode, url] of [
      ['file', pathToFileURL(path.join(root, 'index.html')).href],
      ['http', `http://127.0.0.1:${server.address().port}/index.html`],
    ]) {
      const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
      await page.route('**/*', route => {
        const target = new URL(route.request().url());
        return ['file:', 'data:'].includes(target.protocol) || target.hostname === '127.0.0.1' ? route.continue() : route.abort();
      });
      await page.goto(url, { waitUntil: 'load' });
      const book = page.frame({ name: 'commentary' });
      const source = page.frame({ name: 'source' });
      assert.ok(book && source, 'both frames must exist');
      await book.goto(new URL('sect0008.html', book.url()).href, { waitUntil: 'load' });
      const access = await book.evaluate(() => {
        try { return Boolean(parent.frames.source.document); } catch (error) { return error.name; }
      });
      const reference = book.locator('h2 .line-reference').filter({ hasText: /^1550$/ }).first();
      const startingScroll = await source.evaluate(() => scrollY);
      await reference.hover();
      if (probe) {
        await page.waitForTimeout(200);
        console.log(`${mode}: sibling DOM access=${access}, highlight count=${await source.locator('.lions-source-hover').count()}`);
      } else {
        const overlay = source.locator('.lions-source-hover');
        await overlay.waitFor({ state: 'attached', timeout: 5000 });
        assert.equal(await source.evaluate(() => scrollY), startingScroll, 'hover must not scroll an offscreen line into view');
        assert.equal(await overlay.isVisible(), false, 'an offscreen line must not highlight an unrelated visible row');
        assert.equal(new URL(source.url()).hash, '', 'hover must not change the source URL');
        await page.mouse.move(1390, 5);
        await overlay.waitFor({ state: 'detached' });

        // Put the target in view as test setup, then check hover in place.
        await source.locator('a[name="line1550"]').scrollIntoViewIfNeeded();
        const visibleScroll = await source.evaluate(() => scrollY);
        await reference.hover();
        await overlay.waitFor({ state: 'visible', timeout: 5000 });
        assert.equal(await source.evaluate(() => scrollY), visibleScroll, 'hover must preserve the visible source position');
        const correctPosition = await source.evaluate(() => {
          const anchor = document.getElementsByName('line1550')[0].getBoundingClientRect();
          const preview = document.querySelector('.lions-source-hover').getBoundingClientRect();
          return Math.abs(anchor.top - preview.top) < 1 && preview.height >= anchor.height && anchor.top >= 0 && anchor.bottom <= innerHeight;
        });
        assert.ok(correctPosition, 'the highlight must cover the actual 1550 line');
        assert.equal(new URL(source.url()).hash, '', 'hover must not change the source URL');
        assert.equal(await source.locator('a[name="line1550"][href]').count(), 0, 'source line numbers must not be linkified');
        if (mode === 'file') await page.screenshot({ path: path.join(root, 'lionc/hover-preview.png') });
        await page.mouse.move(1390, 5);
        await overlay.waitFor({ state: 'detached' });
        await reference.focus();
        await overlay.waitFor({ state: 'visible' });
        assert.equal(await source.evaluate(() => scrollY), visibleScroll, 'keyboard focus must not scroll the source');
        await book.locator('a[href="index.html"]').last().focus();
        await overlay.waitFor({ state: 'detached' });
        assert.equal(await book.locator('pre .line-reference, .verbatim .line-reference, .Verbatim .line-reference, .lstlisting .line-reference').count(), 0);
        await reference.click();
        await source.waitForURL(/#line1550$/);
        const centered = () => source.evaluate(() => {
          const bounds = document.getElementsByName('line1550')[0].getBoundingClientRect();
          return Math.abs(bounds.top + bounds.height / 2 - innerHeight / 2) <= 2;
        });
        assert.ok(await centered(), 'click must center the source row');
        await source.evaluate(() => scrollTo(0, 0));
        await reference.click();
        await source.waitForFunction(() => {
          const bounds = document.getElementsByName('line1550')[0].getBoundingClientRect();
          return Math.abs(bounds.top + bounds.height / 2 - innerHeight / 2) <= 2;
        });
        await source.waitForFunction(() => {
          const highlight = document.querySelector('.lions-source-hover');
          if (!highlight) return false;
          const opacity = Number(getComputedStyle(highlight).opacity);
          return opacity > 0 && opacity < 1;
        }, undefined, { timeout: 5000 });
        await overlay.waitFor({ state: 'detached', timeout: 2500 });
        assert.ok(await centered(), 'fading must not move the centered source row');
        await reference.click();
        await overlay.waitFor({ state: 'visible' });
        assert.ok(await overlay.evaluate(element => Number(getComputedStyle(element).opacity) > 0.9), 'clicking again must restart the highlight');
        await book.locator('dt .line-reference').filter({ hasText: /^1559$/ }).first().hover();
        await source.waitForFunction(() => {
          const highlight = document.querySelector('.lions-source-hover');
          const row = document.getElementsByName('line1559')[0];
          return highlight && Math.abs(highlight.getBoundingClientRect().top - row.getBoundingClientRect().top) < 1;
        }, undefined, { timeout: 1500 });
        await page.mouse.move(1390, 5);
        await overlay.waitFor({ state: 'detached', timeout: 1000 });
        assert.ok(await centered(), 'leaving 1559 must not move the clicked line');
        console.log(`PASS ${mode}: hover, centering, fade, restart, and no stale highlight after mouse-out`);
      }
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.close());
