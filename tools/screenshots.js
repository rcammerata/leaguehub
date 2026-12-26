// Pictures of the app for the guides and the README, from a made-up league ("Sunday Funday League") with real NFL
// players and this week's real games: node tools/screenshots.js <outDir> [edition]
// Saves phone-*.png (390 wide, dark mode, sharp) and main-image.jpg (the README's, 1280 by 640 at twice the detail).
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
  // (and the README's main picture, made from them)
  await require('./main-image')(browser, out, LH.PRODUCT);
  await browser.close(); s.server.close();
  console.log('saved pictures to ' + out);
})().catch(e => { console.error(e); process.exit(1); });
