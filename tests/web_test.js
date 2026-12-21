// The app in a real browser (Chromium), on a phone-sized screen and a computer-sized one, against the stand-in Google
// side with real ESPN data: create the league, draft, then open every page and try the main buttons. Fails on any
// script error, a page that shows "This page had a problem", or a page wider than the screen.
//   node tests/web_test.js [shotsDir]      (needs the internet for ESPN's data)
const assert = require('assert'), fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const dev = require('../tools/dev');
const SHOTS = process.argv[2] || '';
let failed = 0;
const check = async (label, fn) => { try { await fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + String(e.stack || e.message).split('\n').slice(0, 5).join('\n     ')); } };

(async () => {
  const PRODUCT = require('./product');
  const s = await dev.start({ product: PRODUCT.id, port: 8793 });
  const LH = s.LH;
  const call = (a, body) => { const r = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent()); if (!r.ok) throw new Error(a + ': ' + r.error); return r; };
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page, who) => {
    page.on('pageerror', e => errors.push(who + ' ' + e.message));
    // (ESPN's bot protection turns this headless test browser away from its injury and stats service with a 403, which
    // the browser reports as a CORS error; real browsers get the answer, so that one isn't counted)
    page.on('console', m => { const t = m.text(); if (m.type() === 'error' && !/fonts\.g|favicon|Failed to load resource/.test(t) && !(/blocked by CORS policy/.test(t) && /espn\.com|espncdn\.com/.test(t))) errors.push(who + ' console: ' + t); });
  };
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await phone.newPage(); watch(page, 'phone');
  const shot = async (p, name) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); } };
  const settle = (p) => p.waitForFunction(() => !document.querySelector('#main .loading') && !document.querySelector('[data-act="reload"] .spin'), null, { timeout: 30000 }).catch(() => {});
  const visit = async (p, hash, name) => {
    await p.evaluate(h => { location.hash = h; }, hash); await p.waitForTimeout(150); await settle(p);
    const info = await p.evaluate(() => ({ problem: (document.querySelector('#main .err') || {}).textContent || '', wide: document.documentElement.scrollWidth - window.innerWidth, h1: (document.querySelector('#main h1') || {}).textContent || '' }));
    await shot(p, name);
    assert.ok(!/This page had a problem/.test(info.problem), hash + ': ' + info.problem);
    assert.ok(info.wide <= 1, hash + ' is ' + info.wide + 'px wider than the screen');
    return info;
  };

  await check('setup screen creates the league and signs the commissioner in', async () => {
    await page.goto(s.url + '?setup=' + LH.setup.code());
    await page.waitForSelector('form[data-form="setup"]');
    await shot(page, '00-setup');
    await page.fill('[name=name]', 'Pat Commish'); await page.fill('[name=username]', 'pat'); await page.fill('[name=password]', 'secret123');
    if (!(await page.$('[name=mode]:checked'))) await page.check('[name=mode][value=standalone]');
    if (!(await page.inputValue('[name=leagueName]'))) await page.fill('[name=leagueName]', 'Sunday Funday League');
    await page.click('form[data-form="setup"] button[type=submit]');
    await page.waitForFunction(() => location.hash === '#commish' && document.querySelector('#main h1') && /Commissioner/.test(document.querySelector('#main h1').textContent), null, { timeout: 60000 });
    await settle(page);
    await shot(page, '01-commish');
  });
  const T = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) || '""'), 'lh2_' + PRODUCT.id + '_token');
  const pw = {};
  await check('managers and a full draft (made through the server)', async () => {
    for (let i = 2; i <= 12; i++) pw['t' + i] = call('addUser', { t: T, name: 'Manager ' + i, username: 'mgr' + i, team: 't' + i }).password;
    call('settings', { t: T, changes: { 'draft.clock': 0 } });
    call('draftSetup', { t: T, order: Array.from({ length: 12 }, (_, i) => 't' + (i + 1)) });
    call('draftControl', { t: T, action: 'start' });
    const ranked = call('draftPlayers', { t: T }).ranked, uni = LH.data.universe(LH.league.load().settings.league.season).p;
    for (let guard = 0; guard < 300; guard++) {
      const d = call('draft', { t: T }).draft; if (d.status === 'done') break;
      const cur = LH.draft.current(d);
      call('draftPick', { t: T, team: cur.team, player: LH.draft.choose(d, LH.league.load().settings, cur.team, ranked, (id) => { const u = uni[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; }), asCommish: true });
    }
    LH.api.changed();
  });

  const routes = ['#home', '#team', '#players', '#standings', '#standings/division', '#points', '#playoffs', '#more', '#trades', '#trades/new/t2', '#draft', '#draft/board', '#league', '#activity', '#money', '#settings', '#install', '#teamview/t2', '#history', '#rules', '#keepers', '#messages', '#messages/dm', '#messages/dm/t2', '#commish/season',
    '#commish', ...LH.settings.SECTIONS.map(x => '#commish/' + x.id), '#commish/teams', '#commish/managers', '#commish/moves', '#commish/lineups', '#commish/scores', '#commish/process', '#commish/games', '#commish/payments', '#commish/backup', '#commish/announce', '#commish/espn', '#commish/status'];
  await page.reload(); await settle(page);
  await check('standings: every team has the same size row, and the Playoff Line is the line between two rows (it adds no space)', async () => {
    await visit(page, '#standings', '09-standings');
    const m = await page.evaluate(() => {
      // the line only shows once games have been played: give the test league some results, and draw again
      const b = window.APP.state.boot; const keep = JSON.stringify(b.standings);
      b.standings.forEach((r, i) => { r.w = 4 - (i % 3); r.l = 1 + (i % 3); });
      window.APP.render();
      const out = (() => {
      const cut = document.querySelector('#main tr.cutline'); if (!cut) return null;
      const rows = [...cut.parentNode.children], k = rows.indexOf(cut), h = (r) => r.getBoundingClientRect().height;
      const line = cut.querySelector('div').getBoundingClientRect();
      return { teams: rows.filter(r => r !== cut).map(h), cut: h(cut), gap: rows[k + 1].getBoundingClientRect().top - rows[k - 1].getBoundingClientRect().bottom,
        off: Math.abs((line.top + line.bottom) / 2 - rows[k + 1].getBoundingClientRect().top), above: getComputedStyle(rows[k - 1].children[0]).borderBottomColor };
      })();
      b.standings = JSON.parse(keep); window.APP.render();
      return out;
    });
    assert.ok(m, 'the standings show a Playoff Line');
    assert.ok(Math.max(...m.teams) - Math.min(...m.teams) <= 1, 'team rows are ' + [...new Set(m.teams.map(x => Math.round(x)))].join(' and ') + 'px tall');
    assert.ok(m.cut <= 1 && m.gap <= 1, 'the Playoff Line takes ' + m.gap + 'px between the two teams');
    assert.ok(m.off <= 1.5, 'the Playoff Line is ' + m.off + 'px from the line between the two teams');
    assert.match(m.above, /rgba\(0, 0, 0, 0\)|transparent/, 'the row above gives up its own line');
  });
  await check('a matchup page opens from This Week', async () => {
    await visit(page, '#home', '10-home');
    await page.click('#main a.match'); await settle(page);
    const h = await page.evaluate(() => location.hash); assert.match(h, /^#m\//);
    await visit(page, h, '11-matchup');
  });
  for (const r of routes) await check('phone: ' + r, () => visit(page, r, 'p-' + r.slice(1).replace(/\//g, '_')));

  // ---- Buttons
  await check('player card opens from a matchup', async () => {
    await visit(page, '#home', 'home');
    await page.click('#main a.match'); await settle(page);
    await page.click('#main .lr .pl[data-pc]'); await page.waitForSelector('#pcard .pc', { timeout: 5000 });
    await shot(page, '20-card'); await page.keyboard.press('Escape');
    assert.ok(!(await page.$('#pcard .pc')), 'Escape closes the card');
  });
  await check('lineup: tap a spot, then the player to put there (the lineup changes)', async () => {
    await visit(page, '#team', 'team');
    const team = await page.evaluate(() => APP.myTeam()), before = JSON.stringify(LH.league.state().rosters[team]);
    const spots = page.locator('#main button.spot[data-act="spotTap"]:not(.lk)');
    assert.ok(await spots.count(), 'a spot to change');
    await spots.first().click(); await page.waitForSelector('[data-act="sheetPick"]', { timeout: 5000 });
    await shot(page, '22-moving');
    await page.locator('[data-act="sheetPick"]').first().click(); await page.waitForTimeout(1500); await settle(page);
    assert.notStrictEqual(JSON.stringify(LH.league.state().rosters[team]), before, 'the lineup changed');
    await shot(page, '23-moved');
  });
  await check('Past Weeks, My Team’s week picker, and Total Points opening a team’s weeks', async () => {
    // last week, as if it had been played and saved
    LH.store.locked(() => { const league = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc(), clk = LH.league.clock(league, Date.now()); LH.league.finalize(league, st, sd, clk, clk.current - 1, true); LH.store.put('season', sd); });
    LH.api.changed(); await page.evaluate(() => APP.refresh()); await settle(page);
    await visit(page, '#more', 'more'); assert.ok(await page.$('#main a[href="#week"]'), 'More has Past Weeks');
    await visit(page, '#week', '24-past-week');
    assert.strictEqual(await page.locator('#main a.match').count(), 6); assert.match(await page.textContent('#main h1'), /Week \d+ Final/, 'marked Final in the heading');
    await page.click('#main a.match'); await settle(page); await page.waitForSelector('#main .mh-k', { timeout: 10000 });
    assert.match(await page.evaluate(() => location.hash), /^#wm\/\d+\//); assert.match(await page.textContent('#main .mh-k'), /Final/);
    await shot(page, '25-past-matchup');
    await visit(page, '#team', 'team'); assert.ok(await page.$('#main .wkpick.now'), 'the picker shows this week');
    const cur = await page.evaluate(() => APP.state.boot.week.shown);
    await page.selectOption('#main .wkpick select', String(cur - 1)); await page.waitForTimeout(300); await settle(page);
    await page.waitForSelector('#main .wkpick.past', { timeout: 10000 }); assert.ok(!(await page.$('#main button.spot')), 'a finished week can’t be changed');
    await shot(page, '26-team-past');
    const next = await page.evaluate(() => [].slice.call(document.querySelectorAll('#main .wkpick option')).map(o => Number(o.value)).filter(w => w > APP.state.boot.week.shown)[0]);
    if (next) {
      await page.selectOption('#main .wkpick select', String(next)); await page.waitForTimeout(300); await settle(page);
      await page.waitForSelector('#main .wkpick.next', { timeout: 10000 }); assert.ok(await page.$('#main button.spot'), 'a later week can be set');
      await shot(page, '27-team-next');
    }
    await page.selectOption('#main .wkpick select', String(cur)); await page.waitForTimeout(300);
    await visit(page, '#points', 'points'); await page.click('#main .pr-d summary');
    assert.strictEqual(await page.locator('#main .pr-d[open]').count(), 1, 'a tap opens the team’s weeks'); assert.ok(await page.isVisible('#main .pr-d[open] .wkl'));
    assert.ok(!(await page.$('#main .race-list .pr-h')), 'no chart headings over the list');
  });
  await check('insights: the server works out the numbers, a player’s page, and Trending; More lists Insights; its pages open', async () => {
    // (a week is over now, from the check before)
    const I = call('insights', { t: T }).ins;
    assert.ok(I && I.teams.length === 12, 'the numbers for every team');
    assert.ok(I.teams.every(t => t.odds >= 0 && t.odds <= 100 && t.power >= 1 && t.power <= 12), 'odds and power ranks in range');
    const pid = Number(Object.keys(I.ppg)[0]); assert.ok(pid, 'points per game for the rostered players');
    const P = call('player', { t: T, id: pid }).player;
    assert.ok(P && P.id === pid && P.weekly.some(x => x.a != null), 'a rostered player’s page');
    // (the 10-minute job keeps everyone's page, and Trending, in the spreadsheet; a page then opens from there)
    assert.match(LH.insights.keepPlayers(true), /^player pages kept: \d+$/);
    assert.strictEqual(LH.insights.keepPlayers(), '', 'saved pages up to date: nothing to do');
    const kept = LH.store.get('ins_players'); assert.ok(kept && kept.p[pid] && kept.p[pid].id === pid, 'the player’s page is saved');
    assert.strictEqual(call('player', { t: T, id: 1 }).player, null, 'someone the league has no stats for: no page, right away');
    assert.match(LH.insights.keepTrending(true), /^trending kept: \d+/);
    const tr = call('trending', { t: T }).trend;
    // (a Trending player the league has never had: their games are looked up, so they get a page too)
    const ex = LH.store.get('ins_extra'), fa = tr.filter(x => x.id && x.has && ex && ex.ids.indexOf(Number(x.id)) > -1)[0];
    assert.ok(ex && ex.ids.length, 'Trending players the league never had are looked up');
    if (fa) { const FP = call('player', { t: T, id: fa.id }).player; assert.ok(FP && FP.weekly.length && FP.name, 'a page for ' + fa.name); }
    assert.ok(tr.length && tr.every(x => x.name && x.pos && typeof x.count === 'number'), 'Trending, from Sleeper');
    assert.ok(tr.some(x => x.id), 'Trending players matched to the league’s players');
    await visit(page, '#more', 'ins-more');
    const items = await page.$$eval('#main .list .tn', x => x.map(e => e.textContent.trim()));
    assert.strictEqual(items.indexOf('Insights'), items[0] === 'Playoff Bracket' ? 1 : 0, 'Insights first (after the Playoff Bracket): ' + items.join(', '));
    await page.click('#main a.item[href="#league/insights"]'); await page.waitForSelector('[data-panel="power"] button.ins-row', { timeout: 20000 });
    assert.strictEqual(await page.locator('[data-panel="power"] button.ins-row').count(), 12, 'every team in the Power Rankings');
    await shot(page, 'ins-power');
    await page.click('[data-panel="power"] button.ins-row'); await page.waitForFunction(() => /^#league\/ti\//.test(location.hash)); await page.waitForSelector('.team-ins', { timeout: 20000 });
    assert.match(await page.textContent('#main .back'), /Insights/, 'back to Insights');
    await shot(page, 'ins-team');
    await page.click('#main .back'); await page.waitForFunction(() => location.hash === '#league/insights');
  });
  await check('players: search and the add dialog', async () => {
    await visit(page, '#players', 'players');
    await page.waitForSelector('#main [data-act="addStart"]', { timeout: 60000 });
    await page.click('#main [data-act="addStart"]'); await page.waitForSelector('form[data-form="addGo"]');
    await shot(page, '21-add'); await page.keyboard.press('Escape');
  });
  await check('commissioner: a settings section saves', async () => {
    const before = LH.league.load().settings.waivers.type;
    await visit(page, '#commish/waivers', 'cw');
    await page.click('form[data-form="settings"] button[type=submit]'); await page.waitForTimeout(500);
    assert.strictEqual(LH.league.load().settings.waivers.type, before);
  });
  await check('commissioner: make a login, then that manager signs in and picks a password', async () => {
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p2 = await ctx2.newPage(); watch(p2, 'manager');
    await p2.goto(s.url + '#login'); await p2.waitForSelector('form[data-form="login"]');
    await p2.fill('[name=login]', 'mgr2'); await p2.fill('[name=password]', pw.t2); await p2.click('form[data-form="login"] button');
    await p2.waitForSelector('form[data-form="newpw"]', { timeout: 20000 }); await shot(p2, '30-mustchange');
    await p2.fill('[name=password]', 'newpass2'); await p2.click('form[data-form="newpw"] button'); await p2.waitForTimeout(800); await settle(p2);
    const h1 = await p2.evaluate(() => (document.querySelector('#main h1') || {}).textContent); assert.ok(!/New Password/.test(h1), h1);
    await visit(p2, '#home', '31-mgr-home'); await visit(p2, '#team', '32-mgr-team');
    const more = await visit(p2, '#more', '33-mgr-more'); assert.ok(!(await p2.$('[data-go="#commish"]')), 'a manager should not see the commissioner screen');
    await ctx2.close();
  });

  await check('team logos: a picture link becomes an icon kept in the league (on the commissioner\'s device, by itself)', async () => {
    LH.store.locked(() => { const lg = LH.league.load(); lg.teams[2].logo = { type: 'url', value: 'https://a.espncdn.com/i/teamlogos/nfl/500/pit.png' }; LH.store.put('league', lg); });
    LH.api.changed();
    await page.evaluate(() => { localStorage.removeItem(Object.keys(localStorage).filter(k => /logoTried$/.test(k))[0] || 'x'); });
    await page.reload(); await settle(page);
    for (let i = 0; i < 40 && LH.league.load().teams[2].logo.type !== 'stored'; i++) await page.waitForTimeout(500);
    assert.strictEqual(LH.league.load().teams[2].logo.type, 'stored', 'the logo was kept');
    await page.waitForTimeout(1500); await visit(page, '#standings', 'logos');
    const src = await page.evaluate(() => [...document.querySelectorAll('#main img.tl')].map(i => i.getAttribute('src')).filter(x => /^data:image\/png/.test(x)).length);
    assert.ok(src >= 1, 'the stored icon shows');
  });
  await check('team logos: the Logos tab (editions with a set of logos) picks one, and the league keeps it', async () => {
    // (the set is answered from this repository's logos/, as the edition's website would)
    const base = (LH.PRODUCT || {}).logoBase || '', dir = [path.join(__dirname, '..', 'logos'), path.join(__dirname, '..', 'docs', 'logos')].filter(d => fs.existsSync(d))[0];
    if (base) await page.route(base + '**', r => { const f = path.join(dir, decodeURIComponent(r.request().url().slice(base.length))); return fs.existsSync(f) ? r.fulfill({ path: f, headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, body: '' }); });
    await visit(page, '#commish/teams', 'teams');
    await page.click('[data-act="cTeamLogo"][data-id="t4"]');
    await page.waitForSelector('#lgSave');
    const tabs = await page.$$eval('.lg-tabs [data-t]', b => b.map(x => [x.textContent, x.getAttribute('aria-pressed')]));
    if (!base) { assert.ok(!tabs.some(t => t[0] === 'Logos'), 'no Logos tab without a set'); await page.evaluate(() => APP.closeDialog()); return; }
    assert.deepStrictEqual(tabs[0], ['Logos', 'true'], 'a team with no logo starts on the Logos tab');
    await page.waitForSelector('.lg-pick[data-g="wolf"] img');
    // (the pictures load one by one: wait up to 10 seconds for them)
    await page.waitForFunction(() => [...document.querySelectorAll('.lg-pick img')].filter(i => i.complete && i.naturalWidth > 0).length >= 6, null, { timeout: 10000 }).catch(() => {});
    const shown = await page.$$eval('.lg-pick img', imgs => imgs.filter(i => i.complete && i.naturalWidth > 0).length);
    assert.ok(shown >= 6, 'the logos show (' + shown + ')');
    await page.click('.lg-pick[data-g="wolf"]');
    await page.click('#lgSave');
    for (let i = 0; i < 40 && (LH.league.load().teams[3].logo || {}).type !== 'stored'; i++) await page.waitForTimeout(250);
    assert.strictEqual((LH.league.load().teams[3].logo || {}).type, 'stored', 'the league keeps it');
    assert.strictEqual((LH.store.get('logos') || { t: {} }).t.t4, 'data:image/png;base64,' + fs.readFileSync(path.join(dir, 'small', 'wolf.png')).toString('base64'));
    await page.unroute(base + '**');
  });

  // ---- A computer-sized screen
  // The public page: someone not signed in sees the league's public pages with a Sign In prompt; members-only pages ask
  // them to sign in and come back after; with the public page off, nothing shows until they sign in
  await check('public page: scores and standings without signing in, a Sign In prompt, members-only pages ask to sign in', async () => {
    const cv = await browser.newContext({ viewport: { width: 390, height: 844 } }); const pv = await cv.newPage(); watch(pv, 'visitor');
    await pv.goto(s.url); await settle(pv);
    for (const h of ['#home', '#standings', '#points', '#league', '#history', '#rules', '#activity']) {
      const info = await visit(pv, h, 'visitor-' + h.slice(1));
      assert.ok(!/^Sign In$/.test(info.h1), h + ' is public');
      assert.ok(await pv.$('#main .cta a[href="#login"]'), h + ' has the Sign In prompt');
      // it sits at the right, on the title's line, beside the title (never over it), and the title stays on one line
      assert.ok(await pv.evaluate(() => { const t = document.querySelector('#main .has-cta h1'); return !t || t.getBoundingClientRect().height < parseFloat(getComputedStyle(t).fontSize) * 1.5; }), h + ': the title fits on one line beside the Sign In');
      const geo = await pv.evaluate(() => {
        const c = document.querySelector('#main .cta'), row = c && c.parentElement, title = row && row.querySelector('h1');
        if (!title) return null;
        const a = c.getBoundingClientRect(), t = title.getBoundingClientRect(), m = document.querySelector('#main').getBoundingClientRect();
        return { mid: (a.top + a.bottom) / 2, top: t.top, bottom: t.bottom, gap: a.left - t.right, right: m.right - a.right };
      });
      assert.ok(geo, h + ' has its Sign In beside its title');
      assert.ok(geo.mid >= geo.top && geo.mid <= geo.bottom, h + ': the Sign In is on the title’s line ' + JSON.stringify(geo));
      assert.ok(geo.gap >= 8 && geo.right <= 30, h + ': the Sign In is at the right, clear of the title ' + JSON.stringify(geo));
    }
    // a team's page starts with a back link: the Sign In goes beside it, and the team's name keeps the whole line
    const firstTeam = call('boot', { t: T }).teams[0].id;
    await visit(pv, '#teamview/' + firstTeam, 'visitor-team');
    assert.ok(await pv.$('#main .backrow .back + .cta a[href="#login"]'), 'a team page has the Sign In beside its back link');
    const tabs = await pv.$$eval('.tabbar a', a => a.map(x => x.getAttribute('href')));
    assert.deepStrictEqual(tabs.slice(0, 2), ['#home', '#standings']); assert.strictEqual(tabs[tabs.length - 1], '#league');
    assert.ok(tabs.indexOf('#team') < 0 && tabs.indexOf('#players') < 0, 'no members-only tabs: ' + tabs.join(' '));
    for (const h of ['#team', '#players', '#commish', '#messages']) {
      const info = await visit(pv, h, 'visitor-locked-' + h.slice(1));
      assert.strictEqual(info.h1, 'Sign In', h + ' asks to sign in'); assert.ok(!(await pv.$('.cta')), 'no second prompt on the sign-in page');
    }
    // signing in goes back to the page they tried to open
    await visit(pv, '#players', 'visitor-to-players');
    await pv.fill('[name=login]', 'mgr2'); await pv.fill('[name=password]', 'newpass2'); await pv.click('form[data-form="login"] button');
    await pv.waitForFunction(() => location.hash === '#players' && !document.querySelector('form[data-form="login"]'), null, { timeout: 30000 }); await settle(pv);
    assert.ok(!(await pv.$('.cta')), 'signed in, the Sign In prompt goes away');
    await cv.close();
    // the public page off: nothing until signing in, and the league's data isn't handed out
    call('settings', { t: T, changes: { 'league.public': false } }); LH.api.changed();
    const cp = await browser.newContext({ viewport: { width: 390, height: 844 } }); const pp = await cp.newPage(); watch(pp, 'private');
    await pp.goto(s.url); await settle(pp);
    const info = await visit(pp, '#standings', 'private-standings');
    assert.strictEqual(info.h1, 'Sign In', 'the public page is off');
    const boot = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
    assert.ok(boot.private && !boot.teams && !boot.scores, 'no league data without a sign-in');
    assert.ok(call('boot', { t: T }).teams, 'signed in, it all comes back');
    await cp.close();
    call('settings', { t: T, changes: { 'league.public': true } }); LH.api.changed();
  });
  const desk = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const dp = await desk.newPage(); watch(dp, 'desktop');
  await dp.goto(s.url); await dp.evaluate(([k, t]) => { localStorage.setItem(k, JSON.stringify(t)); }, ['lh2_' + PRODUCT.id + '_token', T]); await dp.reload(); await settle(dp);
  for (const r of ['#home', '#team', '#players', '#standings', '#draft', '#commish', '#settings']) await check('computer: ' + r, () => visit(dp, r, 'd-' + r.slice(1).replace(/\//g, '_')));

  await check('computer: the pages are in the header, with no tab bar at the bottom', async () => {
    await visit(dp, '#home', 'd-home2');
    const v = await dp.evaluate(() => ({ bar: !!document.querySelector('.tabbar') && getComputedStyle(document.querySelector('.tabbar')).display, desk: getComputedStyle(document.querySelector('.desk-nav')).display }));
    assert.strictEqual(v.bar, 'none'); assert.strictEqual(v.desk, 'flex');
  });
  await check('phone: the tab bar shows and the header menu doesn\'t', async () => {
    await visit(page, '#home', 'p-home2');
    const v = await page.evaluate(() => ({ bar: getComputedStyle(document.querySelector('.tabbar')).display, desk: getComputedStyle(document.querySelector('.desk-nav')).display }));
    assert.strictEqual(v.bar, 'flex'); assert.strictEqual(v.desk, 'none');
  });
  await check('messages: post on the board, reply, and message a team', async () => {
    await visit(page, '#messages', 'msg0');
    await page.waitForSelector('form[data-form="postBoard"] textarea');
    await page.fill('form[data-form="postBoard"] textarea', 'Good luck this week, everyone'); await page.click('form[data-form="postBoard"] button[type=submit]');
    await page.waitForSelector('.post .txt', { timeout: 20000 });
    await page.click('[data-act="replyTo"]'); await page.fill('form[data-form="postReply"] textarea', 'Thanks!'); await page.click('form[data-form="postReply"] button[type=submit]');
    await page.waitForSelector('.reply .txt', { timeout: 20000 }); await shot(page, '40-board');
    await visit(page, '#messages/dm/t2', 'msg1');
    await page.waitForSelector('form[data-form="postDm"] textarea'); await page.fill('form[data-form="postDm"] textarea', 'Want to trade?'); await page.click('form[data-form="postDm"] button[type=submit]');
    await page.waitForSelector('.bub.me', { timeout: 20000 }); await shot(page, '41-dm');
    const d = LH.extras.msgs(); assert.strictEqual(d.board.length, 1); assert.strictEqual(d.board[0].replies.length, 1); assert.strictEqual(Object.keys(d.dms).length, 1);
  });
  // The page redraws itself (scores, the draft, a check with the league every few minutes and when the app comes back
  // on screen): nothing typed and not yet saved may be lost, and the box being typed in must stay the same box (on a
  // phone, replacing it closes the keyboard)
  await check('typing: unsaved payment options survive the app redrawing itself, and Save saves them', async () => {
    await visit(page, '#commish/money', 'type0');
    for (const k of ['money.enabled', 'money.payOptions']) if (!(await page.isChecked('[name="' + k + '"]'))) await page.click('label.check:has([name="' + k + '"])');
    await page.waitForSelector('#payEd .po-ed [name=po_title]', { state: 'visible' });
    await page.fill('#payEd .po-ed >> nth=0 >> [name=po_title]', 'Venmo'); await page.fill('#payEd .po-ed >> nth=0 >> [name=po_detail]', '@league');
    await page.click('[data-act=payRowAdd]'); await page.keyboard.type('Pay');
    await page.evaluate(() => { window._box = document.activeElement; return APP.refresh(true); }); await page.waitForTimeout(300);
    assert.ok(await page.evaluate(() => document.activeElement === window._box), 'the box being typed in was replaced');
    await page.keyboard.type('Pal');
    await page.evaluate(() => { document.activeElement.blur(); APP.state.fetched = 0; document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(800);
    const rows = await page.evaluate(() => [].map.call(document.querySelectorAll('#payEd .po-ed'), r => r.querySelector('[name=po_title]').value + '|' + r.querySelector('[name=po_detail]').value));
    assert.deepStrictEqual(rows, ['Venmo|@league', 'PayPal|']);
    assert.ok(await page.isChecked('[name="money.payOptions"]'), 'Payment options switched itself off');
    await page.click('form[data-form=settings] button[type=submit]');
    await page.waitForFunction(() => !document.querySelector('#app [data-dirty]'), null, { timeout: 20000 });
    assert.deepStrictEqual(call('payInfo', { t: T }).options.map(o => o.title), ['Venmo', 'PayPal']);
    assert.strictEqual(LH.league.load().settings.money.payOptions, true);
  });
  await check('typing: a message being written survives a redraw, and the box empties once it\'s sent', async () => {
    await visit(page, '#messages', 'type1');
    await page.fill('form[data-form="postBoard"] textarea', 'Half typed');
    await page.evaluate(() => { document.activeElement.blur(); return APP.refresh(true); }); await page.waitForTimeout(300);
    assert.strictEqual(await page.inputValue('form[data-form="postBoard"] textarea'), 'Half typed');
    await page.click('form[data-form="postBoard"] button[type=submit]'); await page.waitForFunction(() => document.querySelector('form[data-form="postBoard"] textarea').value === '', null, { timeout: 20000 });
    await page.evaluate(() => APP.refresh(true)); await page.waitForTimeout(300);
    assert.strictEqual(await page.inputValue('form[data-form="postBoard"] textarea'), '');
  });
  await check('sign in: "Keep me signed in" off keeps the sign-in only for this visit', async () => {
    const ctx3 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p3 = await ctx3.newPage(); watch(p3, 'keep');
    await p3.goto(s.url + '#login'); await p3.waitForSelector('form[data-form="login"]');
    await p3.fill('[name=login]', 'mgr2'); await p3.fill('[name=password]', 'newpass2'); await p3.uncheck('[name=keep]'); await p3.click('form[data-form="login"] button');
    await p3.waitForTimeout(1500);
    const where = await p3.evaluate((k) => ({ local: localStorage.getItem(k), session: sessionStorage.getItem(k) }), 'lh2_' + PRODUCT.id + '_token');
    assert.ok(!where.local && where.session, JSON.stringify(where));
    await ctx3.close();
  });
  // Editions whose league's own Google web app serves the app: the page works on its own, with requests going
  // through Google (google.script.run) instead of the internet address
  if (LH.APP_PAGE) await check('self-hosted: the page from the league\'s Google web address signs in and shows the league', async () => {
    const ctx4 = await browser.newContext({ viewport: { width: 390, height: 844 } }); const p4 = await ctx4.newPage(); watch(p4, 'selfhost');
    await p4.exposeFunction('__lhApi', (body) => JSON.stringify(LH.api.call(JSON.parse(body))));
    await p4.addInitScript(() => {
      const run = { withSuccessHandler(f) { const r = Object.create(run); r._s = f; r._f = this._f; return r; }, withFailureHandler(f) { const r = Object.create(run); r._f = f; r._s = this._s; return r; }, lhApi(b) { window.__lhApi(b).then(this._s, this._f); } };
      window.google = { script: { run } };
    });
    const html = LH.api.doGet({ parameter: { go: 'standings' } }).getContent();
    await p4.route('https://selfhost.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
    // (the public page is on: the standings show first, with the Sign In prompt)
    await p4.goto('https://selfhost.test/exec'); await p4.waitForSelector('#main .cta a[href="#login"]', { timeout: 20000 });
    assert.ok(await p4.$('#main table, #main .standings, #main .card'), 'the standings show without signing in');
    await p4.click('#main .cta a[href="#login"]'); await p4.waitForSelector('form[data-form="login"]', { timeout: 20000 });
    await p4.fill('[name=login]', 'mgr2'); await p4.fill('[name=password]', 'newpass2'); await p4.click('form[data-form="login"] button');
    await p4.waitForSelector('#main a.match', { timeout: 30000 }); await shot(p4, '50-selfhost');
    assert.ok(await p4.evaluate(() => window.APP.selfHosted), 'it knows it runs inside the Google web app');
    await ctx4.close();
  });
  // ---- The playoffs: the round's name under the week, a Playoff Bracket button beside Matchups, the bracket (one round
  // at a time on a phone), and a matchup from the bracket that goes back to it
  await check('playoffs: round name, Playoff Bracket button, the bracket, and a matchup that goes back to it', async () => {
    LH.store.locked(() => { const lg = LH.league.load(), cur = LH.league.clock(lg, Date.now()).current; lg.settings.schedule.regularWeeks = cur - lg.settings.schedule.startWeek; lg.settings.playoffs.startWeek = cur; LH.store.put('league', lg); });
    LH.api.changed(); await page.evaluate(() => APP.refresh(true)); await page.waitForTimeout(500);
    await visit(page, '#home', 'po-home');
    assert.match(await page.textContent('#main .ph'), /Quarterfinals|Semifinals|Round 1|Championship|Super Bowl/);
    const btn = await page.$('#main .sh-btn'); assert.ok(btn, 'the Playoff Bracket button');
    const hb = await page.evaluate(() => { const r = document.querySelector('.sh-row'), b = document.querySelector('.sh-btn'); return [r.getBoundingClientRect().height, b.getBoundingClientRect().height, b.getBoundingClientRect().right, r.getBoundingClientRect().right]; });
    assert.ok(Math.abs(hb[0] - hb[1]) < 2 && Math.abs(hb[2] - hb[3]) < 2, 'as tall as both lines, at the right: ' + hb.join(', '));
    await btn.click(); await page.waitForFunction(() => location.hash === '#playoffs'); await settle(page); await shot(page, 'po-bracket');
    assert.match(await page.textContent('#main .back'), /This Week/);
    const rounds = await page.evaluate(() => { const el = document.querySelector('.bk .bracket'); return { n: el.children.length, one: el.children[0].getBoundingClientRect().width >= el.clientWidth - 2 }; });
    assert.ok(rounds.n >= 2 && rounds.one, 'one round at a time on a phone');
    // (each page is drawn when its address changes: wait for the page itself, not just the address)
    const backSays = (re) => page.waitForFunction((src) => new RegExp(src).test((document.querySelector('#main .back') || {}).textContent || ''), re.source, { timeout: 15000 });
    await page.click('.bk .bracket a.bgame'); await page.waitForFunction(() => /^#m\//.test(location.hash)); await settle(page);
    await backSays(/Playoff Bracket/);
    await page.click('#main .back'); await page.waitForFunction(() => location.hash === '#playoffs' && document.querySelector('.bk')); await settle(page);
    await backSays(/This Week/);
    await visit(page, '#more', 'po-more');
    assert.match(await page.textContent('#main .list .item:first-child'), /Playoff Bracket/);
    // a computer shows every round side by side
    await dp.evaluate(() => APP.refresh(true)); await visit(dp, '#playoffs', 'd-po-bracket'); await dp.waitForSelector('.bk .bracket .round');
    const side = await dp.evaluate(() => { const r = [].map.call(document.querySelectorAll('.bk .bracket .round'), x => x.getBoundingClientRect()); return r.length > 1 && r.every(x => Math.abs(x.top - r[0].top) < 2) && r[r.length - 1].right <= innerWidth; });
    assert.ok(side, 'every round in a row');
  });
  // ---- The preseason (Start the Next Season, before the draft): last season's team on My Team, no moves, and This
  // Week is the Preseason, with the draft, your keeper, and the draft order
  await check('preseason: This Week is the Preseason, My Team is last season’s team, moves are closed, Draft and Keepers first in More', async () => {
    call('settings', { t: T, changes: { 'keepers.max': 1, 'draft.when': Date.now() + 3 * 86400000 } });
    call('newSeason', { t: T, force: true }); LH.api.changed();
    await page.evaluate(() => APP.refresh(true)); await page.waitForTimeout(500);
    await visit(page, '#home', 'pre-home');
    assert.strictEqual((await page.textContent('#main h1')).trim(), 'Preseason');
    assert.match(await page.textContent('.tabbar'), /Preseason/);
    assert.ok(await page.$('.pre-join[disabled]'), 'Join the Draft waits until 30 minutes before');
    await page.click('[data-act=preTab][data-v=keepers]'); await page.waitForSelector('.kr.kp2', { timeout: 20000 }); await shot(page, 'pre-keepers');
    await page.click('[data-act=preTab][data-v=order]'); await page.waitForSelector('.do-row'); assert.strictEqual((await page.$$('.do-row')).length, 12);
    await visit(page, '#team', 'pre-team');
    assert.match(await page.textContent('#main .notice'), /once the draft is done/);
    assert.ok((await page.$$('#main .rrow.pre')).length > 5, 'last season’s team');
    await visit(page, '#players', 'pre-players');
    assert.match(await page.textContent('#main .notice'), /once the draft is done/); assert.ok(!(await page.$('[data-act=addStart]')), 'no Add buttons');
    await visit(page, '#more', 'pre-more');
    assert.deepStrictEqual((await page.$$eval('#main .list .tn', x => x.slice(0, 2).map(e => e.textContent.trim()))), ['Draft', 'Keepers']);
    // 30 minutes before: the button turns on
    call('settings', { t: T, changes: { 'draft.when': Date.now() + 20 * 60000 } }); LH.api.changed();
    await page.evaluate(() => APP.refresh(true)); await visit(page, '#home', 'pre-home2');
    await page.click('[data-act=preTab][data-v=draft]').catch(() => {});
    assert.ok(await page.$('a.pre-join[href="#draft"]'), 'Join the Draft is on');
  });
  await check('no script errors anywhere', () => assert.deepStrictEqual(errors, []));
  await browser.close(); s.server.close();
  console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
