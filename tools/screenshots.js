// Pictures of the app for the guides and the README, from a made-up league ("Sunday Funday League") with real NFL
// players and this week's real games: node tools/screenshots.js <outDir> [edition]
// Saves phone-*.png (390 wide, dark mode, sharp) and social-preview.png (1280 by 640).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || 'shots'), product = process.argv[3];
const sample = require('./sample');
(async () => {
  const { s, LH, T } = await sample({ product, port: 8799 });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  const page = await ctx.newPage();
  await page.goto(s.url); await page.evaluate(([k, t]) => { localStorage.setItem(k, JSON.stringify(t)); localStorage.setItem('lh2_prefs', JSON.stringify({ theme: 'dark' })); }, ['lh2_' + LH.PRODUCT.id + '_token', T]);
  await page.reload(); await page.waitForTimeout(2500);
  fs.mkdirSync(out, { recursive: true });
  const game = (LH.season && JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()).games || [])[0] || { a: 't1', b: 't2' };
  const shots = [['week', '#home'], ['matchup', '#m/' + game.a + '/' + game.b], ['team', '#team'], ['players', '#players'], ['standings', '#standings'], ['commish', '#commish'], ['draft', '#draft/board']];
  for (const [name, hash] of shots) {
    await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1500);
    await page.waitForFunction(() => !document.querySelector('#main .loading'), null, { timeout: 30000 }).catch(() => {});
    await page.screenshot({ path: path.join(out, 'phone-' + name + '.png') });
  }
  // The picture shown when someone shares a link to the repository
  const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(out, f)).toString('base64');
  const logo = LH.brand.svg(LH.PRODUCT.logo, LH.PRODUCT.color, 104);
  const big = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await big.setContent(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap" rel="stylesheet"><style>
html,body{margin:0;width:1280px;height:640px;overflow:hidden}body{position:relative;color:#eef2f5;font-family:Archivo,Arial,sans-serif;background:radial-gradient(760px 520px at 88% 18%,rgba(59,142,234,.34),transparent 62%),linear-gradient(135deg,#0d131a 0%,#16202b 58%,#0f1720 100%)}
.left{position:absolute;left:84px;top:96px;width:620px}.brand{display:flex;align-items:center;gap:26px}.brand svg{display:block;flex:none;filter:drop-shadow(0 12px 32px rgba(0,0,0,.35))}
h1{font-weight:900;font-stretch:75%;font-size:104px;line-height:1;margin:0;white-space:nowrap}p{font-size:31px;line-height:1.28;color:#c3cfdb;margin:36px 0 0;font-weight:500}
.chips{display:flex;flex-wrap:wrap;gap:10px;margin-top:30px}.chip{font-size:21px;font-weight:700;padding:7px 16px;border-radius:999px;background:rgba(59,142,234,.15);color:#a3cbf6;border:1px solid rgba(59,142,234,.42)}
.foot{position:absolute;left:84px;bottom:50px;font-size:21px;color:#8a99a8;font-weight:600}
.phone{position:absolute;width:258px;border-radius:32px;overflow:hidden;border:7px solid #2b3844;box-shadow:0 26px 60px rgba(0,0,0,.55);background:#161c23}.phone img{display:block;width:100%}.p1{left:742px;top:92px}.p2{left:1004px;top:44px}
</style></head><body><div class="left"><div class="brand">${logo}<h1>League Hub</h1></div><p>Run your fantasy football league, or add it to your ESPN league.</p>
<div class="chips"><span class="chip">Draft</span><span class="chip">Lineups</span><span class="chip">Waivers &amp; Trades</span><span class="chip">Live Scores</span><span class="chip">Money</span></div></div>
<div class="foot">Free, in your own Google account. No server, no code.</div><div class="phone p1"><img src="${img('phone-week.png')}"></div><div class="phone p2"><img src="${img('phone-matchup.png')}"></div></body></html>`, { waitUntil: 'networkidle' });
  await big.evaluate(() => document.fonts.ready);
  await big.screenshot({ path: path.join(out, 'social-preview.png') });
  await browser.close(); s.server.close();
  console.log('saved pictures to ' + out);
})().catch(e => { console.error(e); process.exit(1); });
