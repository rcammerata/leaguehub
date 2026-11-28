// Draws the app's PNG icons (home screen, install, Apple touch icon) from favicon.svg, using the browser that's
// installed with Playwright. Run by build.js; on its own: node tools/icons.js <web folder>
const fs = require('fs'), path = require('path');
const dir = process.argv[2];
(async () => {
  const { chromium } = require('playwright');
  // full-bleed square (phones round the corners themselves)
  const svg = fs.readFileSync(path.join(dir, 'favicon.svg'), 'utf8').replace(/ rx="[\d.]+"/, '');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const [name, size] of [['icon-192.png', 192], ['icon-512.png', 512], ['apple-touch-icon.png', 180]]) {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent('<html><body style="margin:0"><img style="display:block;width:' + size + 'px;height:' + size + 'px" src="data:image/svg+xml,' + encodeURIComponent(svg) + '"></body></html>');
    await page.waitForTimeout(150);
    await page.screenshot({ path: path.join(dir, name) });
  }
  await browser.close();
})().catch(e => { console.error('icons: ' + e.message); process.exit(1); });
