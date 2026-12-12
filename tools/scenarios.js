// Demos of the app in different situations, each a static page that runs in the browser with a made-up league
// (nothing is sent anywhere or saved), plus a page that lists them:
//   node tools/scenarios.js <outDir> [edition] [only,these]
// <outDir>/index.html lists the demos; each one is in its own folder (<outDir>/<scenario>/index.html).
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), os = require('os');
const sample = require('./sample');
const out = path.resolve(process.argv[2] || 'scenarios'), product = process.argv[3] || require('../tests/product').id;
const only = (process.argv[4] || '').split(',').filter(Boolean);

// A few moves, so Activity and the Money page have something in them
const moves = (LH, call, T, login) => {
  const st0 = () => LH.league.state();
  const free = call('players', { t: T, show: '', pos: 'WR', limit: 10 }).players.filter(p => p.status === 'free');
  const drop = (team) => st0().rosters[team].filter(e => e.slot === 'BN')[0].id;
  call('settings', { t: T, changes: { 'trades.review': 'none' } });
  try { call('add', { t: login(2), team: 't3', add: free[0].id, drop: drop('t3') }); } catch (e) {}
  try { call('add', { t: login(5), team: 't6', add: free[1].id, drop: drop('t6') }); } catch (e) {}
  try { const a = drop('t4'), b = drop('t5'); const tr = call('trade', { t: login(3), from: 't4', to: 't5', give: [a], get: [b] }).trade; call('tradeRespond', { t: login(4), team: 't5', id: tr.id, accept: true }); } catch (e) {}
};
// Last season's keepers (each team kept one player from its roster), so Keepers and Money show them
const keepers = (LH) => LH.store.locked(() => {
  const lg = LH.league.load(), sd = LH.league.seasonDoc(), st = LH.league.state();
  sd.draftInfo = sd.draftInfo || { rounds: {}, kept: {} }; sd.keepers = [];
  lg.teams.forEach((t, i) => { const e = (st.rosters[t.id] || [])[i % 3]; if (e) sd.keepers.push({ team: t.id, player: e.id, lastRound: [1, 2, 3, 1, 4, null, 2, 1, 5, 3, 1, 2][i % 12], kept: false }); });
  sd.keepersFor = lg.settings.league.season; LH.store.put('season', sd);
});
const setLeague = (LH, fn) => LH.store.locked(() => { const lg = LH.league.load(); fn(lg); LH.store.put('league', lg); });

// [id, title, what it shows, signed out?, set-up, the time it's set at (another time of year)]
const SCENARIOS = [
  ['season', 'Mid-Season', 'The league runs right here: lineups, waivers, trades, messages, and money. Signed in as a manager who is also the commissioner.', false,
    (x) => { keepers(x.LH); moves(x.LH, x.call, x.T, x.login); }],
  ['public', 'The Public Page', 'What anyone with the link sees without signing in: scores, standings, money, and the league’s pages.', true,
    (x) => { keepers(x.LH); moves(x.LH, x.call, x.T, x.login); }],
  ['espn', 'Playing on ESPN', 'The league keeps playing on ESPN. Nobody signs in: the commissioner shares the link, and it shows what ESPN doesn’t, like money, keepers, and league history.', true,
    (x) => { keepers(x.LH); moves(x.LH, x.call, x.T, x.login); setLeague(x.LH, lg => { lg.settings.league.mode = 'espn'; }); }],
  ['playoffs', 'The Playoffs', 'The first week of the playoffs: the bracket, and the bench counts (the best possible lineup is used).', false,
    (x) => { keepers(x.LH); moves(x.LH, x.call, x.T, x.login); setLeague(x.LH, lg => { const cur = x.LH.league.clock(lg, Date.now()).current; lg.settings.schedule.regularWeeks = cur - lg.settings.schedule.startWeek; lg.settings.playoffs.startWeek = cur; lg.settings.lineup.bestBall = 'playoffs'; }); }],
  ['offseason', 'Before the Draft', 'The season is over: keepers are picked, last season is in League History, and the draft is set for late August.', false,
    (x) => {
      keepers(x.LH);
      const st0 = () => x.LH.league.state();
      x.LH.league.load().teams.forEach((t, i) => { const r = st0().rosters[t.id].map(e => e.id); try { x.call('keeperPick', { t: x.T, team: t.id, players: [r[(i + 1) % 4]] }); } catch (e) {} });
      x.call('newSeason', { t: x.T, force: true });
      // (next season's NFL data doesn't exist yet, so it's this season's, as if it were mid-August)
      setLeague(x.LH, lg => { lg.settings = x.LH.settings.apply(lg.settings, { 'league.season': 2026, 'draft.when': Date.UTC(2026, 7, 29, 23, 0) }); });
      x.LH.store.locked(() => { const sd = x.LH.league.seasonDoc(); sd.keepersFor = 2026; x.LH.store.put('season', sd); x.LH.store.del('keepers'); });
    }, Date.UTC(2026, 7, 20, 16, 0)],
  ['draft', 'Draft Day', 'The draft is live: the draft room, the board, and everyone’s picks so far.', false,
    (x) => {
      keepers(x.LH);
      x.call('newSeason', { t: x.T, force: true });
      setLeague(x.LH, lg => { lg.settings = x.LH.settings.apply(lg.settings, { 'league.season': 2026, 'draft.when': Date.UTC(2026, 7, 29, 23, 0), 'draft.clock': 90 }); });
      x.LH.store.locked(() => { const sd = x.LH.league.seasonDoc(); sd.keepersFor = 2026; x.LH.store.put('season', sd); });
      x.LH.store.del('draft');
      const order = x.LH.league.load().teams.map(t => t.id);
      x.call('draftSetup', { t: x.T, order });
      x.call('draftControl', { t: x.T, action: 'start' });
      const ranked = x.call('draftPlayers', { t: x.T }).ranked, uni = x.LH.data.universe(2026).p;
      for (let i = 0; i < 17; i++) {
        const d = x.call('draft', { t: x.T }).draft, cur = x.LH.draft.current(d);
        if (!cur) break;
        x.call('draftPick', { t: x.T, team: cur.team, player: x.LH.draft.choose(d, x.LH.league.load().settings, cur.team, ranked, (id) => { const u = uni[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; }), asCommish: true });
      }
    }, Date.UTC(2026, 7, 29, 23, 40)]
];

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const made = [];
  let port = 8830;
  for (const [id, title, note, visitor, setup, now] of SCENARIOS) {
    if (only.length && only.indexOf(id) < 0) continue;
    const real = Date.now;
    const { s, LH, call, T, tokens } = await sample({ product, port: port++ });
    const login = (n) => tokens['t' + (n + 1)] || (tokens['t' + (n + 1)] = call('login', { login: 'user' + n, password: 'secret' + n + 'x' }).token);
    // (another time of year: the league's clock is set to it before anything happens)
    if (now) { const off = now - real(); Date.now = () => real() + off; }
    try { setup({ LH, call, T, login }); } catch (e) { console.log(id + ': ' + e.message); }
    LH.api.changed();
    // Everything the app asks for while someone looks around, answered now and kept in the page
    const ans = {};
    ['boot', 'logos', 'msgs', 'keepers', 'draft', 'draftPlayers', 'users', 'status', 'trades'].forEach(a => { try { ans[a] = call(a, { t: T }); } catch (e) {} });
    // (signed out: the boot a visitor gets)
    if (visitor) { try { ans.boot = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()); ans.keepers = call('keepers', {}); } catch (e) {} }
    ans.me = call('me', { t: T }); ans.me.me.unread = { board: 2, dms: 1 };
    if (ans.msgs) ans.msgs.boardRead = 0;
    const dms = {}; ((ans.msgs || {}).convos || []).forEach(c => { try { dms[c.with] = call('dm', { t: T, with: c.with }).msgs; } catch (e) {} });
    const players = [], seen = {};
    const keep = (list) => list.forEach(p => { if (!seen[p.id]) { seen[p.id] = 1; players.push(p); } });
    try {
      keep(call('players', { t: T, show: 'all', pos: '', q: '', limit: 80 }).players);
      keep(call('players', { t: T, show: '', pos: '', q: '', limit: 80 }).players);
      ['QB', 'RB', 'WR', 'TE', 'K', 'DST'].forEach(pos => keep(call('players', { t: T, show: '', pos, q: '', limit: 30 }).players));
    } catch (e) {}
    // every week so far, for Past Weeks and My Team's week picker
    const weeks = {}, b = ans.boot || {}, cur = (b.week || {}).current;
    if (cur) for (let w = (b.week.first || 1); w <= cur + 1; w++) { try { weeks[w] = call('week', { t: T, week: w }); } catch (e) {} }
    Date.now = real;
    s.server.close();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-scn-'));
    execFileSync('node', [path.join(__dirname, '..', 'build.js'), product, tmp], { env: Object.assign({}, process.env, { LH_DEMO: '1' }), stdio: 'ignore' });
    const dir = path.join(out, id);
    fs.mkdirSync(dir, { recursive: true });
    ['app.js', 'app.css', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].forEach(f => { if (fs.existsSync(path.join(tmp, 'web', f))) fs.copyFileSync(path.join(tmp, 'web', f), path.join(dir, f)); });
    const data = { answers: ans, dms, players, weeks, at: real(), now: now || undefined, visitor: visitor || undefined, key: id, title };
    // (a scenario at another time of year: the page's clock starts then)
    const clock = now ? '(function () { var off = ' + now + ' - Date.now(), real = Date.now; Date.now = function () { return real() + off; }; })();\n' : '';
    fs.writeFileSync(path.join(dir, 'demo-data.js'), '// ' + title + ': a made-up league (built ' + new Date().toISOString().slice(0, 10) + ')\n' + clock + 'window.LH_DEMO = ' + JSON.stringify(data) + ';\n');
    let html = fs.readFileSync(path.join(tmp, 'web', 'index.html'), 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, '')
      .replace(/<title>[^<]*<\/title>/, '<title>Demo: ' + title + '</title>').replace(/<script src="app\.js/, '<script src="demo-data.js"></script>\n<script src="app.js');
    if (!/<meta name="robots"/.test(html)) html = html.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"');
    fs.writeFileSync(path.join(dir, 'index.html'), html);
    fs.rmSync(tmp, { recursive: true, force: true });
    made.push([id, title, note]);
    console.log('made ' + id);
  }
  // The list of demos (every one built so far, in order)
  made.length = 0; SCENARIOS.forEach(x => { if (fs.existsSync(path.join(out, x[0], 'index.html'))) made.push([x[0], x[1], x[2]]); });
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.writeFileSync(path.join(out, 'index.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Demos</title>' +
    '<style>:root{color-scheme:dark light}body{margin:0;font-family:system-ui,-apple-system,sans-serif;background:#161c23;color:#eef2f5}main{max-width:640px;margin:0 auto;padding:28px 16px}h1{margin:0 0 6px;font-size:30px}p{color:#9dabb8;margin:0 0 18px}' +
    'a.d{display:block;background:#1e262f;border:1px solid #33404c;border-radius:14px;padding:14px 16px;margin:0 0 10px;text-decoration:none;color:inherit}a.d b{display:block;font-size:17px;margin-bottom:3px}a.d span{color:#9dabb8;font-size:14px;line-height:1.4}' +
    '@media (prefers-color-scheme:light){body{background:#eef1f4;color:#141a21}a.d{background:#fff;border-color:#d7dde3}p,a.d span{color:#56636f}}</style></head><body><main><h1>Demos</h1><p>Each one is the app with a made-up league, in a different situation. Nothing you change is saved.</p>' +
    made.map(m => '<a class="d" href="' + m[0] + '/"><b>' + esc(m[1]) + '</b><span>' + esc(m[2]) + '</span></a>').join('') + '</main></body></html>');
  console.log('demos saved to ' + out);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
