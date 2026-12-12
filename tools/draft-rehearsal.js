// A full live draft on this machine, the way draft night works: 12 managers signed in on their own phones at once,
// the commissioner's controls, and the TV board, all against a stand-in for the league's Google side. Run it before a
// real draft (or after changing the draft room) to see every screen keep up.
//   node tools/draft-rehearsal.js [--rounds 4] [--clock 20] [--lag 900] [--keepers] [--shots <dir>]
// --lag adds a random delay of up to that many milliseconds to every request (Google answers in about 0.3 to 1.5
// seconds; this machine answers at once). --keepers gives half the teams a keeper in round 3 (the snake skips that
// round). Needs Playwright with Chromium. Exits 1 if a check fails.
//
// The managers: most pick after a few seconds; one never picks (the clock runs out, the app picks for him, and after
// that he's on autopick); one closes the app after his first pick; one drafts from his queue; one taps Draft at the
// same moment the commissioner picks for him. The commissioner pauses and resumes, adds 30 seconds, and undoes a pick.
const path = require('path'), fs = require('fs'), os = require('os');
const { chromium, devices } = require('playwright');
const { start } = require('./dev');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const ROUNDS = Number(arg('rounds', 4)), CLOCK = Number(arg('clock', 20)), LAG = Number(arg('lag', 900)), SHOTS = arg('shots', ''), KEEP = process.argv.indexOf('--keepers') > -1;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
let failed = 0;
const check = (label, ok, more) => { console.log((ok ? 'ok  ' : 'FAIL ') + label + (more ? ' (' + more + ')' : '')); if (!ok) failed++; };

(async () => {
  const product = require('../tests/product').id;
  const dev = await start({ product, port: Number(arg('port', 8795)), out: fs.mkdtempSync(path.join(os.tmpdir(), 'lhdraft-')) });
  const { LH } = dev;
  const call = (a, body) => { const r = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent()); if (!r.ok) throw new Error(a + ': ' + r.error); return r; };

  // ---- The league: a commissioner (team 1) and 11 managers, each with their own sign-in
  const T = call('setup', { code: LH.setup.code(), leagueName: 'Rehearsal League', name: 'Pat Commish', username: 'pat', password: 'secret123', email: 'pat@example.com', teams: 12, mode: 'standalone' }).token;
  const tokens = { t1: T };
  for (let i = 2; i <= 12; i++) {
    const pw = call('addUser', { t: T, name: 'Manager ' + i, username: 'mgr' + i, team: 't' + i }).password;
    const tk = call('login', { login: 'mgr' + i, password: pw }).token;
    call('password', { t: tk, password: 'pass' + i + 'x!' });
    tokens['t' + i] = call('login', { login: 'mgr' + i, password: 'pass' + i + 'x!' }).token;
  }
  call('settings', { t: T, changes: Object.assign({ 'draft.clock': CLOCK }, KEEP ? { 'keepers.max': 1, 'keepers.cost': 'fixed', 'keepers.round': 3, 'draft.keeperSnake': 'skip' } : {}) });
  const order = Array.from({ length: 12 }, (_, i) => 't' + (i + 1));
  // keepers: good players (ranked 20th to 30th) for the even-numbered teams
  const ranked0 = call('draftPlayers', { t: T }).ranked;
  const keepers = KEEP ? order.filter((t, i) => i % 2 === 1).map((team, i) => ({ team, player: ranked0[20 + i * 2] })) : [];
  call('draftSetup', Object.assign({ t: T, order, rounds: ROUNDS }, KEEP ? { keepers } : {}));
  const total = ROUNDS * 12;
  const kept = {}; keepers.forEach(k => { kept[k.player] = k.team; });

  // ---- Everyone opens the draft room (phones), and the TV board (a big screen, nobody signed in)
  const browser = await chromium.launch(), KEY = 'lh2_' + product + '_';
  const errors = [], requests = {};
  const open = async (team, url, device) => {
    const ctx = await browser.newContext(Object.assign({ serviceWorkers: 'block' }, device || devices['iPhone 15']));
    if (team) await ctx.addInitScript(([k, t]) => { localStorage.setItem(k + 'token', JSON.stringify(t)); }, [KEY, tokens[team]]);
    // Google's own answer time, roughly
    if (LAG) await ctx.route('**/api**', async (route) => { await sleep(rand(LAG / 3, LAG)); route.continue(); });
    const page = await ctx.newPage(), who = team || 'tv';
    requests[who] = 0;
    page.on('request', r => { if (/\/api/.test(r.url())) requests[who]++; });
    page.on('pageerror', e => errors.push(who + ': ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|fonts\.g|espncdn/.test(m.text())) errors.push(who + ' console: ' + m.text().slice(0, 160)); });
    await page.goto(dev.url + url);
    // what each screen saw, and when: the number of picks made
    await page.evaluate(() => { window.__seen = {}; setInterval(() => { const d = window.APP && APP.state.draft; if (!d) return; d.picks.forEach(p => { const k = p.n + ':' + p.player; if (p.player && !(k in window.__seen)) window.__seen[k] = Date.now(); }); }, 100); });
    return { team, page, ctx };
  };
  const phones = [];
  for (const t of order) phones.push(await open(t, '#draft'));
  const tv = await open(null, '#board', { viewport: { width: 1920, height: 1080 }, colorScheme: 'dark' });
  await sleep(4000);
  check('every phone shows the draft room before it starts', (await Promise.all(phones.map(p => p.page.evaluate(() => !!document.querySelector('.dtop'))))).every(Boolean));

  // ---- Manager t12 queues three players before the start
  const queued = [];
  {
    const p = phones[11].page;
    for (let i = 0; i < 3; i++) {
      // players a little way down the list, so they're still there at his first pick (12th)
      const btn = (await p.$$('[data-act="dQueue"]'))[24 + i];
      if (btn) { const id = await btn.getAttribute('data-id'); queued.push(Number(id)); await btn.click(); await sleep(LAG + 700); }
    }
  }
  check('a manager can queue players before the draft', queued.length === 3, queued.join(', '));

  // ---- Manager t9 starts typing a search and is still in the box when the first picks come in (the box must never be
  // replaced: on a phone that closes the keyboard mid-word)
  const typer = phones[8].page;
  await typer.click('form[data-form="dsearch"] input').catch(() => {}); await typer.keyboard.type('an');
  await typer.evaluate(() => { window.__box = document.activeElement; });
  let typed = false;
  call('draftControl', { t: T, action: 'start' });
  const t0 = Date.now();
  const SLOW = 't10', LEAVES = 't11', QUEUER = 't12', RACE = 't5';
  let left = false, paused = false, added = false, undone = false, raced = false, shots = false;
  const raceNotes = [];
  // Each phone: when it's my turn, wait a few seconds and tap Draft (the slow one never does)
  const turn = async (ph) => ph.page.evaluate(() => { const d = APP.state.draft; if (!d || d.status !== 'live') return null; const c = LH.draft.current(d); return c ? { team: c.team, n: c.n } : null; }).catch(() => null);
  const busy = {};
  // tap Draft on the first player shown, then "Draft Him"
  const draftFirst = async (page) => { await page.click('[data-act="dPick"]').catch(() => {}); await sleep(250); await page.click('#dlgYes').catch(() => {}); };
  const loop = async () => {
    for (let guard = 0; guard < 4000; guard++) {
      const d = LH.store.get('draft');
      if (d.status === 'done') return d;
      const made = d.picks.filter(p => p.player).length;
      if (!typed && made >= 6) {
        typed = true;
        const r = await typer.evaluate(() => ({ same: document.activeElement === window.__box && document.body.contains(window.__box), v: window.__box.value, rows: document.querySelectorAll('.prow-list .prow').length }));
        check('a manager typing a search keeps typing while picks come in', r.same && r.v === 'an' && r.rows > 0, 'same box: ' + r.same + ', words: ' + r.v + ', players shown: ' + r.rows);
        await typer.evaluate(() => document.activeElement.blur());
      }
      // the commissioner: pause for 6 seconds at pick 8, add 30 seconds at pick 14, undo pick 20 (once each)
      if (!paused && made === 8) {
        paused = true; const cp = phones[0].page;
        await cp.click('[data-act="dCtl"][data-v="pause"]').catch(e => errors.push('pause: ' + e.message.split('\n')[0]));
        await sleep(LAG + 2600);
        await sleep(3000);
        const shown = await phones[3].page.evaluate(() => APP.state.draft.status);
        check('a pause shows on the managers’ phones', shown === 'paused', shown);
        await cp.click('[data-act="dCtl"][data-v="resume"]').catch(e => errors.push('resume: ' + e.message.split('\n')[0]));
      }
      if (!added && made === 14) {
        added = true; const before = LH.store.get('draft').deadline;
        await phones[0].page.click('[data-act="dCtl"][data-v="more"]').catch(e => errors.push('add time: ' + e.message.split('\n')[0]));
        await sleep(LAG + 800);
        const after = LH.store.get('draft').deadline;
        check('Add 30 Seconds gives the team on the clock more time', after - before >= 25000, Math.round((after - before) / 1000) + ' s');
      }
      if (!undone && made === 20) {
        undone = true; const cp = phones[0].page;
        await cp.click('[data-act="dCtl"][data-v="undo"]').catch(e => errors.push('undo: ' + e.message.split('\n')[0]));
        await sleep(400);
        await cp.click('#dlgYes').catch(e => errors.push('undo yes: ' + e.message.split('\n')[0]));
        await sleep(LAG + 800);
        check('Undo takes back the last pick', LH.store.get('draft').picks.filter(p => p.player).length === 19, String(LH.store.get('draft').picks.filter(p => p.player).length));
      }
      if (!shots && SHOTS && made === 26) {
        shots = true; fs.mkdirSync(SHOTS, { recursive: true });
        await tv.page.waitForSelector('.tv-pop', { timeout: 15000 }).catch(() => {});
        await tv.page.screenshot({ path: path.join(SHOTS, 'tv-pick-popup.png') });
        await tv.page.addStyleTag({ content: '.tv-pop{display:none!important}' });
        await tv.page.screenshot({ path: path.join(SHOTS, 'tv-board.png') });
        for (const ph of phones) {
          const tn = await turn(ph);
          if (tn && tn.team === ph.team) { await ph.page.screenshot({ path: path.join(SHOTS, 'phone-on-the-clock.png') }); break; }
        }
        await phones[2].page.screenshot({ path: path.join(SHOTS, 'phone-waiting.png') });
        await phones[0].page.screenshot({ path: path.join(SHOTS, 'phone-commissioner.png') });
        await phones[2].page.click('[data-go="#draft/board"]').catch(() => {});
        await sleep(800);
        await phones[2].page.screenshot({ path: path.join(SHOTS, 'phone-board.png') });
        await phones[2].page.click('[data-go="#draft"]').catch(() => {});
      }
      // the manager who leaves: closes the app after his first pick
      if (!left && d.picks.some(p => p.team === LEAVES && p.player)) { left = true; await phones[10].ctx.close(); }
      for (const ph of phones) {
        if (ph.team === SLOW || (ph.team === LEAVES && left) || busy[ph.team]) continue;
        const tn = await turn(ph);
        if (!tn || tn.team !== ph.team) continue;
        busy[ph.team] = true;
        (async () => {
          await sleep(rand(1500, 5000));
          if (ph.team === RACE && !raced) {
            // the commissioner picks for this team at the same moment the manager taps Draft
            raced = true;
            await Promise.all([phones[0].page, ph.page].map(p => p.click('[data-act="dPick"]').catch(() => {})));
            await sleep(300);
            await Promise.all([phones[0].page, ph.page].map(p => p.click('#dlgYes').catch(() => {})));
            await sleep(LAG + 1500);
            raceNotes.push(...(await Promise.all([phones[0].page, ph.page].map(p => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '))))));
          } else if (ph.team === QUEUER) {
            await ph.page.click('[data-go="#draft/queue"]').catch(() => {});
            await sleep(500);
            await draftFirst(ph.page);
            await ph.page.click('[data-go="#draft"]').catch(() => {});
          } else {
            await draftFirst(ph.page);
          }
          await sleep(LAG + 1200);
          busy[ph.team] = false;
        })();
      }
      await sleep(250);
    }
    return LH.store.get('draft');
  };
  const d = await loop();
  const secs = Math.round((Date.now() - t0) / 1000);
  await sleep(5000);

  // ---- What happened
  const picks = d.picks.filter(p => p.player);
  check('every pick was made', d.status === 'done' && picks.length === total, picks.length + ' of ' + total + ' in ' + secs + ' s');
  check('nobody was drafted twice', new Set(picks.map(p => p.player)).size === picks.length);
  const slow = picks.filter(p => p.team === SLOW && !p.keeper);
  check('the manager who never picked got his picks from the app', slow.length === ROUNDS - (KEEP && order.indexOf(SLOW) % 2 === 1 ? 1 : 0) && slow.every(p => p.auto), slow.map(p => (p.auto ? 'auto' : 'manual')).join(', '));
  const gone = picks.filter(p => p.team === LEAVES && !p.keeper);
  check('the manager who left got the rest of his picks from the app', gone.slice(1).every(p => p.auto), gone.map(p => (p.auto ? 'auto' : 'manual')).join(', '));
  const qp = picks.filter(p => p.team === QUEUER).map(p => p.player);
  check('the queue was drafted from', qp.some(id => queued.indexOf(id) > -1), qp.join(', '));
  check('a pick made at the same moment by the commissioner and the manager counted once', raced && picks.filter(p => p.team === RACE).length === ROUNDS, raceNotes.filter(Boolean).join(' / ') || 'no message');
  const rosters = LH.league.state().rosters;
  check('rosters were made from the draft', order.every(t => (rosters[t] || []).length === ROUNDS));
  if (KEEP) {
    const kp = picks.filter(p => p.keeper);
    check('keepers are in round 3, and the snake skips it', kp.length === keepers.length && kp.every(p => p.round === 3 && kept[p.player] === p.team) && LH.draft.teamAt(d, 3 * 12).team === LH.draft.teamAt(d, 2 * 12 - 1).team,
      'round 4 starts with ' + LH.draft.teamAt(d, 3 * 12).team + ', round 2 ended with ' + LH.draft.teamAt(d, 2 * 12 - 1).team);
  }
  // how long each screen took to show each pick
  const when = {}; picks.forEach(p => { when[p.n + ':' + p.player] = p.at; });
  const lags = [];
  for (const ph of phones.concat([tv])) {
    if (ph.team === LEAVES) continue;
    const seen = await ph.page.evaluate(() => window.__seen).catch(() => ({}));
    Object.keys(seen).forEach(k => { if (when[k]) lags.push(Math.max(0, seen[k] - when[k])); });
  }
  lags.sort((a, b) => a - b);
  const pct = (q) => lags.length ? Math.round(lags[Math.min(lags.length - 1, Math.floor(q * lags.length))] / 100) / 10 : null;
  check('picks showed up on every screen within 5 seconds', lags.length && lags[lags.length - 1] < 5000, 'half within ' + pct(0.5) + ' s, 95% within ' + pct(0.95) + ' s, slowest ' + pct(1) + ' s (' + lags.length + ' sightings)');
  const finalShown = await Promise.all(phones.filter(p => p.team !== LEAVES).concat([tv]).map(p => p.page.evaluate(() => APP.state.draft && APP.state.draft.status).catch(() => '?')));
  check('every screen shows the draft is over', finalShown.every(x => x === 'done'), finalShown.join(','));
  const perMin = Object.keys(requests).map(k => Math.round(requests[k] / (secs / 60)));
  check('requests per screen per minute', true, 'about ' + Math.round(perMin.reduce((a, b) => a + b, 0) / perMin.length) + ' each, ' + perMin.reduce((a, b) => a + b, 0) + ' a minute for all ' + perMin.length + ' screens');
  check('no errors on any screen', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close(); dev.server.close();
  console.log(failed ? failed + ' check(s) failed' : 'all checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
