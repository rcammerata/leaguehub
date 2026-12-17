// Pictures of the app for the guides and the README, from a made-up league ("Sunday Funday League") with real NFL
// players and this week's real games: node tools/screenshots.js <outDir> [edition]
// Saves phone-*.png (390 wide, dark mode, sharp) and social-preview.png (1280 by 640).
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const out = path.resolve(process.argv[2] || 'shots'), product = process.argv[3];
const sample = require('./sample');
// (in the offseason there are no games to show, so the pictures are from the middle of the last season then: the
// first Sunday from November 15, during the afternoon games)
const today = new Date(), y = today.getUTCFullYear(), m = today.getUTCMonth(), d = today.getUTCDate();
const inSeason = (m === 8 && d >= 12) || m >= 9 || (m === 0 && d <= 4);
const sunday = (yr) => { const t = new Date(Date.UTC(yr, 10, 15, 20, 30)); t.setUTCDate(15 + (7 - t.getUTCDay()) % 7); return t.getTime(); };
const when = inSeason ? 0 : sunday(m >= 8 ? y : y - 1);
(async () => {
  const { s, LH, T, call } = await sample(Object.assign({ product, port: 8799 }, when ? { now: when } : {}));
  // (some moves for the Activity picture: two pickups, a trade, and a commissioner's pickup with a note)
  const tryIt = (what, fn) => { try { fn(); } catch (e) { console.log('  (' + what + ': ' + e.message + ')'); } };
  const login = (n) => call('login', { login: 'user' + n, password: 'secret' + n + 'x' }).token;
  const bench = (team) => LH.league.state().rosters[team].filter(e => e.slot === 'BN')[0].id;
  const free = () => call('players', { t: T, show: '', pos: 'WR', limit: 12 }).players.filter(p => p.status === 'free')[0].id;
  tryIt('pickup', () => call('add', { t: login(2), team: 't3', add: free(), drop: bench('t3') }));
  tryIt('pickup', () => call('add', { t: login(5), team: 't6', add: free(), drop: bench('t6') }));
  tryIt('trade', () => { const tr = call('trade', { t: login(3), from: 't4', to: 't5', give: [bench('t4')], get: [bench('t5')] }).trade; call('tradeRespond', { t: login(4), team: 't5', id: tr.id, accept: true }); });
  tryIt('commissioner pickup', () => call('commishMove', { t: T, team: 't8', adds: [free()], drops: [bench('t8')], count: true, note: 'Sent me this pickup by text before kickoff.' }));
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark' });
  // (the page's clock is the league's)
  if (when) await ctx.addInitScript((start) => {
    const Real = Date, off = start - Real.now();
    function D(...a) { if (!(this instanceof D)) return new Real(Real.now() + off).toString(); return a.length ? new Real(...a) : new Real(Real.now() + off); }
    D.now = () => Real.now() + off; D.UTC = Real.UTC; D.parse = Real.parse; D.prototype = Real.prototype; Object.setPrototypeOf(D, Real); window.Date = D;
  }, when);
  const page = await ctx.newPage();
  await page.goto(s.url); await page.evaluate(([k, t]) => { localStorage.setItem(k, JSON.stringify(t)); localStorage.setItem('lh2_prefs', JSON.stringify({ theme: 'dark' })); }, ['lh2_' + LH.PRODUCT.id + '_token', T]);
  await page.reload(); await page.waitForTimeout(2500);
  fs.mkdirSync(out, { recursive: true });
  const game = (LH.season && JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()).games || [])[0] || { a: 't1', b: 't2' };
  const shots = [['week', '#home'], ['matchup', '#m/' + game.a + '/' + game.b], ['team', '#team'], ['players', '#players'], ['standings', '#standings'], ['insights', '#league/insights'], ['activity', '#activity'], ['commish', '#commish'], ['draft', '#draft/board']];
  for (const [name, hash] of shots) {
    await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(1500);
    await page.waitForFunction(() => !document.querySelector('#main .loading'), null, { timeout: 30000 }).catch(() => {});
    // (Commissioner Tools: down to its Edits, below the League Settings)
    if (name === 'commish') await page.evaluate(() => { const h = [...document.querySelectorAll('#main .sh h2')].filter(e => e.textContent.trim() === 'Edits')[0]; if (h) window.scrollTo({ top: h.getBoundingClientRect().top + window.scrollY - 310, behavior: 'instant' }); });
    await page.screenshot({ path: path.join(out, 'phone-' + name + '.png') });
    if (name === 'commish') await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  }
  // The picture shown when someone shares a link to the repository: the name and what it does at the left (centered
  // top to bottom), two phones at the right running off the bottom edge (Insights and This Week), on a dark field
  const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(out, f)).toString('base64');
  const logo = LH.brand.svg(LH.PRODUCT.logo, LH.PRODUCT.color, 92);
  const big = await browser.newPage({ viewport: { width: 1280, height: 640 } });
  await big.setContent(`<!doctype html><html><head><meta charset="utf-8"><link href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap" rel="stylesheet"><style>
html,body{margin:0;width:1280px;height:640px;overflow:hidden}
body{position:relative;color:#eef2f5;font-family:Archivo,Arial,sans-serif;background:radial-gradient(560px 440px at 80% 46%,rgba(59,142,234,.40),transparent 70%),radial-gradient(520px 380px at 4% 104%,rgba(59,142,234,.13),transparent 70%),linear-gradient(160deg,#0b1118 0%,#121b25 56%,#0c131b 100%)}
.lines{position:absolute;inset:0;background:repeating-linear-gradient(90deg,rgba(255,255,255,.045) 0 1px,transparent 1px 72px);-webkit-mask-image:linear-gradient(90deg,transparent 46%,#000 78%,#000 100%);mask-image:linear-gradient(90deg,transparent 46%,#000 78%,#000 100%)}
.left{position:absolute;left:80px;top:0;bottom:0;width:590px;display:flex;flex-direction:column;justify-content:center}
.brand{display:flex;align-items:center;gap:22px}.brand svg{display:block;flex:none;filter:drop-shadow(0 12px 28px rgba(0,0,0,.45))}
h1{font-weight:900;font-stretch:75%;font-size:94px;line-height:.95;margin:0;letter-spacing:-.5px}
.tag{font-size:31px;line-height:1.3;color:#c9d5e0;margin:34px 0 0;font-weight:500}
.chips{display:grid;grid-template-columns:repeat(3,max-content);gap:10px;margin-top:32px}
.chip{display:inline-flex;align-items:center;justify-content:center;font-size:20px;font-weight:700;padding:8px 17px;border-radius:999px;background:rgba(59,142,234,.14);color:#b5d4f8;border:1px solid rgba(59,142,234,.42)}
.foot{font-size:21px;color:#8d9cad;font-weight:600;margin-top:44px}
.phone{position:absolute;width:262px;border-radius:34px;overflow:hidden;border:7px solid #2a3643;box-shadow:0 30px 70px rgba(0,0,0,.6);background:#161c23}.phone img{display:block;width:100%}
.p1{left:700px;top:178px}.p2{left:978px;top:96px}
</style></head><body><div class="lines"></div>
<div class="left"><div class="brand">${logo}<h1>League Hub</h1></div><p class="tag">Run your fantasy football league,<br>or add it to your ESPN league.</p>
<div class="chips"><span class="chip">Live Scores</span><span class="chip">Lineups</span><span class="chip">Draft</span><span class="chip">Waivers &amp; Trades</span><span class="chip">Insights</span><span class="chip">Money</span></div>
<div class="foot">Free, in your own Google account. No server, no code.</div></div>
<div class="phone p1"><img src="${img('phone-insights.png')}"></div><div class="phone p2"><img src="${img('phone-week.png')}"></div></body></html>`, { waitUntil: 'networkidle' });
  await big.evaluate(() => document.fonts.ready);
  await big.screenshot({ path: path.join(out, 'social-preview.png') });
  await browser.close(); s.server.close();
  console.log('saved pictures to ' + out);
})().catch(e => { console.error(e); process.exit(1); });
