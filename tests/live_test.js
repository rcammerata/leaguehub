// The live demos in a real browser (Chromium): each demo opens with no script errors as the commissioner, a manager,
// and nobody, and the main things work right in the page: a lineup change, a pickup typed into the search, payment
// options, a message, a trade offer accepted, a question for the commissioner, a payout choice, waivers run by the
// commissioner, the bracket, the season's end, a keeper, and a pick in the live draft (searched by typing).
//   node tests/live_test.js <demosDir> [shotsDir]    (<demosDir> is a folder tools/live-demos.js made)
const assert = require('assert'), fs = require('fs'), path = require('path'), http = require('http');
const { chromium } = require('playwright');
const dir = path.resolve(process.argv[2] || ''), SHOTS = process.argv[3] || '';
if (!fs.existsSync(path.join(dir, 'demos.json'))) { console.log('node tests/live_test.js <demosDir> [shotsDir]'); process.exit(1); }
let failed = 0;
const check = async (label, fn) => { try { await fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + String(e.stack || e.message).split('\n').slice(0, 6).join('\n     ')); } };

// The demos' folder and the one above it (the shared pictures), served as a website
const root = path.dirname(dir), edition = path.basename(dir);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const f = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f));
});

(async () => {
  await new Promise(r => server.listen(8897, '127.0.0.1', r));
  const base = 'http://127.0.0.1:8897/' + edition + '/';
  const demos = JSON.parse(fs.readFileSync(path.join(dir, 'demos.json'), 'utf8')).map(d => d.id);
  const browser = await chromium.launch();
  const errors = [];
  const open = async (id, desk) => {
    const ctx = await browser.newContext(desk ? { viewport: { width: 1280, height: 900 } } : { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(id + ' ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errors.push(id + ' console: ' + m.text()); });
    await page.goto(base + id + '/index.html');
    await page.waitForSelector('.banner.demo', { timeout: 30000 });
    await settle(page);
    return page;
  };
  const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, edition + '-' + name + '.png') }); } };
  const settle = (p) => p.waitForFunction(() => !document.querySelector('#main .loading') && !document.querySelector('[data-act="reload"].busy'), null, { timeout: 30000 }).catch(() => {});
  const visit = async (p, hash) => {
    await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(200); await settle(p);
    const info = await p.evaluate(() => ({ problem: (document.querySelector('#main .err') || {}).textContent || '', wide: document.documentElement.scrollWidth - window.innerWidth }));
    assert.ok(!/had a problem/.test(info.problem), hash + ': ' + info.problem);
    assert.ok(info.wide <= 1, hash + ' is ' + info.wide + 'px wider than the screen');
  };
  const as = async (p, who) => { await p.click('[data-act=demoAs][data-who=' + who + ']'); await p.waitForTimeout(300); await settle(p); };
  // the league itself, in the page
  const league = (p, fn, arg) => p.evaluate(([f, a]) => { const LH = window.LH_ENGINE.LH; return new Function('LH', 'a', 'return (' + f + ')(LH, a)')(LH, a); }, [String(fn), arg]);
  // (a page's name without its unread count)
  const moreItems = (p) => p.$$eval('#main .list .tn', x => x.map(e => { const c = e.cloneNode(true); c.querySelectorAll('.dot').forEach(d => d.remove()); return c.textContent.trim(); }));

  for (const id of demos) {
    await check(id + ': every page opens as everyone (commissioner, manager, visitor), phone and computer', async () => {
      const p = await open(id);
      const roles = await p.$$eval('[data-act=demoAs]', b => b.map(x => x.getAttribute('data-who')));
      for (const who of roles) {
        await as(p, who);
        const pages = who === 'visitor' ? ['#home', '#standings', '#points', '#money', '#league'] : ['#home', '#team', '#players', '#standings', '#more', '#money', '#messages', '#keepers', '#league/rules'];
        if (who === 'commish') pages.push('#commish');
        for (const h of pages) await visit(p, h);
        await visit(p, '#home'); await shot(p, id + '-' + who);
      }
      await p.context().close();
      const d = await open(id, true);
      for (const h of ['#home', '#team', '#players', '#standings']) await visit(d, h);
      await shot(d, id + '-desk'); await d.context().close();
    });
  }

  if (demos.indexOf('season') > -1) {
    const p = await open('season');
    // (an edition can have a Questions, Problems, & Feature Requests page for managers)
    const feedback = await p.evaluate(() => !!(APP.C.product || {}).feedback);
    await check('season: More menu order for the commissioner, a manager, and a visitor', async () => {
      await visit(p, '#more');
      assert.deepStrictEqual((await moreItems(p)).filter(x => !/^Playoff/.test(x)), ['Insights', 'Past Weeks', 'Messages', 'Activity', 'Trades', 'Keepers', 'Money', 'Draft', 'League Rules', 'League History', 'My Settings', 'Commissioner Tools', 'Put the App on Your Phone']);
      await as(p, 'manager'); await visit(p, '#more');
      const mgr = await moreItems(p), ask = feedback ? ['Questions, Problems, & Feature Requests'] : [];
      assert.deepStrictEqual(mgr, ['Insights', 'Past Weeks', 'Messages', 'Activity', 'Trades', 'Keepers', 'Money', 'Draft', 'League Rules', 'League History', 'My Settings', 'Put the App on Your Phone'].concat(ask));
      await as(p, 'visitor'); await visit(p, '#league');
      assert.deepStrictEqual(await moreItems(p), ['Insights', 'Past Weeks', 'Activity', 'Keepers', 'Draft', 'League Rules', 'League History', 'Add the App to Your Phone']);
      // (the Draft page, to watch: no queue, and a way to sign in)
      await visit(p, '#draft');
      assert.ok(!(await p.$('#main [data-go="#draft/queue"]')), 'no My Queue for someone not signed in');
      await as(p, 'commish');
    });
    await check('season: a lineup change (tap a spot, then the player to put there)', async () => {
      await as(p, 'commish');
      await visit(p, '#team');
      const before = await league(p, (LH) => JSON.stringify(LH.league.state().rosters.t1));
      const spots = p.locator('#main button.spot[data-act="spotTap"]:not(.lk)');
      assert.ok(await spots.count(), 'a spot to change');
      await spots.first().click(); await p.waitForSelector('[data-act="sheetPick"]', { timeout: 5000 });
      await p.locator('[data-act="sheetPick"]').first().click(); await p.waitForTimeout(1200); await settle(p);
      assert.notStrictEqual(await league(p, (LH) => JSON.stringify(LH.league.state().rosters.t1)), before, 'the lineup changed');
    });
    await check('season: typing a name into the Players search keeps every letter, then adding a player', async () => {
      await as(p, 'commish');
      await visit(p, '#players');
      const box = '#main form[data-form="psearch"] [name=q]';
      await p.click(box);
      for (const ch of 'son') { await p.keyboard.type(ch); await p.evaluate(() => APP.refresh(true)); await p.waitForTimeout(150); }
      assert.strictEqual(await p.inputValue(box), 'son');
      await p.keyboard.press('Enter'); await p.waitForTimeout(500); await settle(p);
      await p.waitForSelector('#main [data-act="addStart"]', { timeout: 20000 });
      const id = Number(await p.getAttribute('#main [data-act="addStart"] >> nth=0', 'data-id'));
      await p.click('#main [data-act="addStart"] >> nth=0'); await p.waitForSelector('form[data-form="addGo"]');
      const opts = await p.$$eval('form[data-form="addGo"] select[name=drop] option', o => o.map(x => x.value).filter(Boolean));
      await p.selectOption('form[data-form="addGo"] select[name=drop]', opts[opts.length - 1]);
      await p.click('form[data-form="addGo"] button[type=submit]'); await p.waitForTimeout(1000); await settle(p);
      const on = await league(p, (LH, a) => LH.league.state().rosters.t1.some(e => Number(e.id) === a) || LH.league.state().claims.some(c => Number(c.add) === a && c.status === 'pending'), id);
      assert.ok(on, 'added (or claimed) player ' + id);
    });
    await check('season: payment options: add one, type in it while the page redraws, save', async () => {
      await as(p, 'commish');
      await visit(p, '#commish/money');
      await p.waitForSelector('#payEd .po-ed', { state: 'visible', timeout: 10000 });
      await p.click('[data-act=payRowAdd]'); await p.keyboard.type('Pay');
      await p.evaluate(() => APP.refresh(true)); await p.waitForTimeout(300);
      await p.keyboard.type('Pal');
      const rows = await p.$$eval('#payEd .po-ed', r => r.map(x => x.querySelector('[name=po_title]').value));
      assert.deepStrictEqual(rows.slice(-1), ['PayPal']);
      await p.fill('#payEd .po-ed >> nth=-1 >> [name=po_detail]', 'paypal.me/demo');
      await p.click('form[data-form=settings] button[type=submit]');
      await p.waitForFunction(() => !document.querySelector('#app [data-dirty]'), null, { timeout: 20000 });
      assert.deepStrictEqual(await league(p, (LH) => (LH.store.get('pay') || {}).options.map(o => o.title)), ['Venmo', 'Check', 'PayPal']);
    });
    await check('season: a message on the board', async () => {
      await as(p, 'commish');
      await visit(p, '#messages');
      await p.fill('form[data-form="postBoard"] textarea', 'Good luck this week, everyone.');
      await p.click('form[data-form="postBoard"] button[type=submit]'); await p.waitForTimeout(800); await settle(p);
      assert.ok(await league(p, (LH) => JSON.stringify(LH.store.get('msgs')).indexOf('Good luck this week') > -1));
    });
    await check('season: the manager accepts the trade offer waiting for them', async () => {
      await as(p, 'manager'); await visit(p, '#trades');
      await p.waitForSelector('[data-act=tradeYes]', { timeout: 10000 });
      await p.click('[data-act=tradeYes] >> nth=0'); await p.waitForTimeout(600);
      if (await p.$('form[data-form] select, #dlgYes')) { const sel = await p.$('.dlg select'); if (sel) { const v = await sel.$$eval('option', o => o.map(x => x.value).filter(Boolean)); if (v.length) await sel.selectOption(v[0]); } const y = await p.$('#dlgYes, .dlg button[type=submit]'); if (y) await y.click(); }
      await p.waitForTimeout(1200); await settle(p);
      assert.ok(await league(p, (LH) => LH.league.state().trades.some(t => t.to === 't10' && t.status !== 'offered')), 'the offer was answered');
    });
    await check('season: the manager picks how they want to be paid', async () => {
      await as(p, 'manager'); await visit(p, '#money');
      await p.click('details.payopts summary'); await p.waitForSelector('form[data-form="payPref"]');
      const o = await p.$$eval('form[data-form="payPref"] select[name=option] option', x => x.map(e => e.value).filter(Boolean));
      await p.selectOption('form[data-form="payPref"] select[name=option]', o[0]);
      await p.fill('form[data-form="payPref"] [name=detail]', '@waiver-wizards');
      await p.click('form[data-form="payPref"] button[type=submit]'); await p.waitForTimeout(800);
      assert.strictEqual(await league(p, (LH) => ((LH.store.get('pay') || {}).prefs || {}).t10.detail), '@waiver-wizards');
    });
    if (feedback) await check('season: a manager sends a question to the commissioner', async () => {
      await as(p, 'manager'); await visit(p, '#feedback');
      await p.click('[data-act=askKind][data-v=problem]');
      await p.fill('form[data-form="askSend"] textarea', 'The scores page froze on my phone.');
      await p.click('form[data-form="askSend"] button[type=submit]');
      await p.waitForFunction(() => location.hash === '#messages/dm/c', null, { timeout: 10000 });
      assert.ok(await league(p, (LH) => JSON.stringify(LH.store.get('msgs')).indexOf('Problem: The scores page froze') > -1));
    });
    await check('season: the commissioner runs waivers (a claim waits for its player’s waiver period and game lock)', async () => {
      await as(p, 'commish');
      // (claims are decided once their player is off waivers: the ones due now, if any)
      const due = await league(p, (LH) => { const lg = LH.league.load(), st = LH.league.state(), clk = LH.league.clock(lg, Date.now()), ctx = LH.league.ctx(lg, st, clk, ''); return st.claims.filter(c => c.status === 'pending' && LH.moves.waiverUntil(st, lg.settings, c.add, ctx) <= Date.now()).length; });
      await visit(p, '#commish/process');
      const btn = await p.waitForSelector('#main [data-act=cWaivers]', { timeout: 10000 }).catch(() => null);
      assert.ok(btn, 'the Process Waiver Claims Now button, on: ' + (await p.evaluate(() => location.hash + ' ' + document.querySelector('#main').textContent.slice(0, 200))));
      await btn.click();
      await p.waitForFunction((want) => [].some.call(document.querySelectorAll('.toast'), t => new RegExp(want).test(t.textContent)), due ? 'processed' : 'No claims were due', { timeout: 10000 });
    });
    // ---- The commissioner's edits, each one in Activity with the note
    const toast = (re) => p.waitForFunction((src) => [].some.call(document.querySelectorAll('.toast'), t => new RegExp(src).test(t.textContent)), re.source, { timeout: 10000 });
    const lastWeek = () => league(p, (LH) => { const lg = LH.league.load(); return LH.league.clock(lg, Date.now()).current - 1; });
    const result = (w, team) => league(p, (LH, a) => LH.league.seasonDoc().results[a.w][a.team], { w, team });
    const count = (team) => league(p, (LH, team) => { const lg = LH.league.load(), c = LH.money.txCounts(lg.settings, lg.teams, LH.league.state().tx, LH.league.moneyOpts(lg))[team]; return c.moves + c.trades; }, team);
    await check('season: the commissioner changes a finished week’s score with a note; Activity shows it, and tapping it shows the note', async () => {
      await as(p, 'commish');
      const w = await lastWeek();
      await visit(p, '#commish/scores');
      await p.selectOption('#main select[data-change=csWeek]', String(w)); await p.waitForTimeout(300); await settle(p);
      const team = await p.getAttribute('#main [data-act=csTeam]', 'data-team');
      await p.click('#main [data-act=csTeam]');
      await p.fill('#dlg [name=score]', '123.4'); await p.fill('#dlg [name=note]', 'Typed in from the stat sheet');
      await p.click('#dlg button[type=submit]'); await toast(/Score saved/);
      assert.strictEqual(await result(w, team), 123.4);
      await visit(p, '#activity');
      const first = await p.textContent('#main .acts .act');
      assert.match(first, /Changed a Score/i); assert.match(first, /123\.4/); assert.match(first, /Typed in from the stat sheet/);
      await p.click('#main .acts .act'); await p.waitForSelector('#dlg .act-note');
      assert.match(await p.textContent('#dlg .act-note'), /Note from the commissioner\s*Typed in from the stat sheet/);
      await shot(p, 'season-fix-note'); await p.click('#dlg .pc-x');
    });
    await check('season: the commissioner undoes a pickup from Activity, keeping it in the count; it stays there, marked Undone', async () => {
      await visit(p, '#activity');
      const i = await p.evaluate(() => (APP.state.actList || []).findIndex(t => (t.type === 'add' || t.type === 'claim') && !t.undone));
      assert.ok(i > -1, 'a pickup to undo');
      const t = await p.evaluate((i) => APP.state.actList[i], i), n0 = await count(t.team);
      await p.click('#main .acts .act[data-i="' + i + '"]'); await p.click('#dlg [data-act=undoAsk]');
      await p.check('#dlg [name=keep]'); await p.fill('#dlg [name=note]', 'Added the wrong player');
      await p.click('#dlg button[type=submit]'); await toast(/Undone/); await settle(p);
      const tx = await league(p, (LH, id) => LH.league.state().tx.filter(x => x.id === id)[0], t.id);
      assert.ok(tx.undone && tx.keepCount, 'undone, still counting'); assert.strictEqual(await count(t.team), n0, 'the count stays');
      assert.ok(await league(p, (LH, a) => !LH.league.state().rosters[a.team].some(e => e.id === a.p), { team: t.team, p: t.adds[0] }), 'the player is gone from the team');
      // (the list comes again once the league has the change)
      await p.waitForFunction(() => /Undid a Move/i.test((document.querySelector('#main .acts .act') || {}).textContent || ''), null, { timeout: 15000 });
      assert.match(await p.textContent('#main .acts'), /Undone \(still counts\)/i);
    });
    await check('season: the commissioner changes a team’s transaction count; the moves stay, and Activity says so', async () => {
      await visit(p, '#commish/moves');
      await p.waitForSelector('#main [data-act=cCount]:not([disabled])', { timeout: 10000 });
      const team = await p.$eval('#main select[data-change=cTeam]', x => x.value), n0 = await count(team);
      await p.click('#main [data-act=cCount]');
      await p.fill('#dlg [name=count]', String(n0 + 2)); await p.fill('#dlg [name=note]', 'Two moves made by text');
      await p.click('#dlg button[type=submit]'); await toast(/Saved/);
      assert.strictEqual(await count(team), n0 + 2);
      await visit(p, '#activity');
      assert.match(await p.textContent('#main .acts .act'), new RegExp('Transactions: ' + n0 + ' to ' + (n0 + 2)));
    });
    await check('season: the commissioner swaps a starter and a bench player in a finished week; its score and Activity follow', async () => {
      const w = await lastWeek();
      await visit(p, '#commish/lineups');
      await p.selectOption('#main select[data-change=clWeek]', String(w)); await p.waitForTimeout(300); await settle(p);
      const team = await p.$eval('#main select[data-change=cTeam]', x => x.value), before = await result(w, team);
      // (a bench player into a starter's spot, one that fits them, and that starter to the bench)
      const swap = await p.evaluate(() => {
        const sels = [...document.querySelectorAll('#main select.cm-slot')];
        for (const b of sels.filter(x => x.value === 'BN')) for (const o of [...b.options].map(y => y.value).filter(v => v !== 'BN' && v !== 'IR' && v !== 'FLEX')) {
          const st = sels.filter(x => x !== b && x.value === o && [...x.options].some(y => y.value === 'BN'))[0];
          if (st) { b.value = o; st.value = 'BN'; [b, st].forEach(x => x.dispatchEvent(new Event('change', { bubbles: true }))); return { bench: Number(b.name.slice(5)), starter: Number(st.name.slice(5)), slot: o, total: document.getElementById('clTotal').textContent }; }
        }
        return null;
      });
      assert.ok(swap, 'a bench player and a starter to swap');
      await p.fill('#main form[data-form=cLineup] [name=note]', 'Their lineup didn’t save');
      await p.click('#main form[data-form=cLineup] button[type=submit]'); await toast(/Lineup saved/);
      const lw = await league(p, (LH, a) => LH.league.seasonDoc().lineups[a.w][a.team], { w, team });
      assert.strictEqual(lw.filter(e => e.id === swap.bench)[0].slot, swap.slot); assert.strictEqual(lw.filter(e => e.id === swap.starter)[0].slot, 'BN');
      const after = await result(w, team);
      assert.ok(Math.abs(after - parseFloat(swap.total)) < 0.11, 'the score the page showed: ' + swap.total + ', saved: ' + after + ' (was ' + before + ')');
      await visit(p, '#activity');
      assert.match(await p.textContent('#main .acts .act'), /Changed a Lineup/i);
    });
    await check('season: the commissioner sets a player’s points for a finished week; their team’s score follows', async () => {
      const w = await lastWeek();
      await visit(p, '#commish/scores');
      await p.selectOption('#main select[data-change=csWeek]', String(w)); await p.waitForTimeout(300); await settle(p);
      const pl = await league(p, (LH, w) => { const sd = LH.league.seasonDoc(), t = Object.keys(sd.lineups[w])[2], e = sd.lineups[w][t].filter(x => LH.lineup.isStarter(x.slot))[0]; return { team: t, id: e.id, n: LH.data.universe(LH.league.load().settings.league.season).p[e.id][0] }; }, w);
      await p.fill('#csQ', pl.n.slice(0, 5));
      await p.waitForSelector('#csList [data-act=csPlayer][data-id="' + pl.id + '"]', { timeout: 10000 });
      await p.click('#csList [data-act=csPlayer][data-id="' + pl.id + '"]');
      const before = await result(w, pl.team), pts0 = parseFloat(await p.textContent('#csPts'));
      await p.fill('#dlg [name=pts]', String(pts0 + 7)); await p.fill('#dlg [name=note]', 'Stat correction');
      assert.strictEqual(parseFloat(await p.textContent('#csPts')), pts0 + 7, 'the points as they’re typed');
      await p.click('#dlg button[type=submit]'); await toast(/Saved/);
      assert.ok(Math.abs((await result(w, pl.team)) - before - 7) < 0.11, 'the team’s score is 7 more');
      await visit(p, '#activity');
      assert.match(await p.textContent('#main .acts .act'), /Changed a Player.s Stats/i);
      await shot(p, 'season-fix-activity');
    });
    await p.context().close();
  }
  if (demos.indexOf('playoffs') > -1) await check('playoffs: the round, the Playoff Bracket button, the bracket, and a matchup that goes back to it', async () => {
    const p = await open('playoffs');
    assert.match(await p.textContent('#main .ph'), /Quarterfinals|Round 1|Semifinals/);
    await p.click('#main .sh-btn'); await p.waitForFunction(() => location.hash === '#playoffs'); await settle(p); await shot(p, 'playoffs-bracket');
    await p.click('#main .bk a >> nth=0'); await settle(p);
    await p.waitForFunction(() => /Playoff Bracket/.test((document.querySelector('#main .back') || {}).textContent || ''), null, { timeout: 10000 });
    await p.context().close();
  });
  if (demos.indexOf('over') > -1) await check('over: Season Over in the header, a read-only My Team, and no pickups', async () => {
    const p = await open('over');
    assert.match(await p.textContent('#status b'), /Season Over/);
    await visit(p, '#team'); assert.ok(!(await p.$('#main [data-act="moveStart"]:not(.ro)')) || !(await p.$('#main .tgrid')), 'no lineup buttons');
    assert.ok(!/Tap a spot/.test(await p.textContent('#main')), 'no "Tap a spot"');
    await visit(p, '#players'); assert.ok(!(await p.$('[data-act=addStart]')), 'no Add buttons');
    await p.context().close();
  });
  if (demos.indexOf('offseason') > -1) await check('offseason: Offseason in the header, with the champion and the Total Points winners still on This Week', async () => {
    const p = await open('offseason');
    assert.match(await p.textContent('#status b'), /Offseason/);
    assert.strictEqual((await p.textContent('#main h1')).trim(), 'Offseason');
    assert.ok(await p.$('#main .so-champ'), 'the champion card'); assert.match(await p.textContent('#main'), /Total Points/);
    assert.match(await p.textContent('#main .ph'), /season starts in September/);
    await p.context().close();
  });
  if (demos.indexOf('preseason') > -1) await check('preseason: Preseason page, Join the Draft on, a keeper picked by the manager, last season’s team', async () => {
    const p = await open('preseason');
    assert.strictEqual((await p.textContent('#main h1')).trim(), 'Preseason');
    assert.ok(await p.$('a.pre-join[href="#draft"]'), 'Join the Draft is on (half an hour before)');
    await as(p, 'manager'); await visit(p, '#home');
    await p.click('[data-act=preTab][data-v=keepers]'); await p.waitForSelector('.kr.kp2 input[data-change=keepPick]', { timeout: 20000 });
    const pick = await p.$('.kr.kp2:not(.off) input[data-change=keepPick]'); await pick.check(); await p.waitForTimeout(1200);
    assert.ok(await league(p, (LH) => { const sd = LH.league.seasonDoc(); return JSON.stringify(sd).indexOf('"t10"') > -1; }), 'the keeper was saved');
    await visit(p, '#team'); assert.ok((await p.$$('#main .rrow.pre')).length > 5, 'last season’s team');
    await visit(p, '#more'); assert.deepStrictEqual((await moreItems(p)).slice(0, 2), ['Draft', 'Keepers']);
    // (nothing from the new season yet: no Past Weeks or Activity until it starts)
    assert.ok(!(await moreItems(p)).some(x => x === 'Past Weeks' || x === 'Activity'), 'no Past Weeks or Activity in the preseason');
    await p.context().close();
  });
  if (demos.indexOf('draft') > -1) await check('draft: the other teams pick on their own; you search by typing and draft when you’re up', async () => {
    const p = await open('draft');
    await visit(p, '#draft');
    const made0 = await league(p, (LH) => LH.store.get('draft').picks.filter(x => x.player).length);
    // wait for our turn (the other teams take about 3 seconds each)
    await p.waitForFunction(() => { const LH = window.LH_ENGINE.LH, cur = LH.draft.current(LH.store.get('draft')); return cur && cur.team === 't1' && document.querySelector('#main [data-act=dPick]') && !/\(/.test(document.querySelector('#main [data-act=dPick]').textContent); }, null, { timeout: 120000 });
    const box = '#main form[data-form="dsearch"] [name=q]';
    await p.click(box); for (const ch of 'ar') { await p.keyboard.type(ch); await p.waitForTimeout(250); }
    assert.strictEqual(await p.inputValue(box), 'ar');
    const id = Number(await p.getAttribute('#main [data-act=dPick] >> nth=0', 'data-id'));
    await p.click('#main [data-act=dPick] >> nth=0'); await p.click('#dlgYes'); await p.waitForTimeout(1200);
    assert.ok(await league(p, (LH, a) => LH.store.get('draft').picks.some(x => Number(x.player) === a && x.team === 't1'), id), 'our pick is on the board');
    // ...and the teams after us pick on their own, a few seconds each
    const made1 = await league(p, (LH) => LH.store.get('draft').picks.filter(x => x.player).length);
    await p.waitForFunction((n) => window.LH_ENGINE.LH.store.get('draft').picks.filter(x => x.player).length > n, made1, { timeout: 20000 });
    assert.ok(made1 > made0, 'picks were made');
    await shot(p, 'draft-picked');
    await p.context().close();
  });
  await check('no script errors anywhere', () => assert.deepStrictEqual(errors, []));
  await browser.close(); server.close();
  console.log(failed ? failed + ' check(s) failed' : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
