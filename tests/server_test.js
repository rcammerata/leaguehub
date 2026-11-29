// The whole server on a stand-in Google, with real ESPN data: create a league, add managers, run a draft, set lineups,
// pick up players, put in claims, trade, run the scheduled job, and check what the app would load.
//   node tests/server_test.js        -> exits 1 on a failed check (needs the internet for ESPN's data)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { loadServer } = require('./gas');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'));
const PRODUCT = require('./product');
execFileSync('node', [path.join(__dirname, '..', 'build.js'), PRODUCT.id, out]);
const g = loadServer(fs.readFileSync(path.join(out, 'server.js'), 'utf8'), { verbose: !!process.env.VERBOSE });
const LH = g.LH;
let failed = 0;
const check = (label, fn) => { try { fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const call = (a, body) => { const r = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent()); if (!r.ok) { const e = new Error(r.error); e.answer = r; throw e; } return r; };
const tryCall = (a, body) => JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent());

let T = '';
check('setup: a wrong code is refused', () => { LH.setup.code(); assert.match(tryCall('setup', { code: 'NOPE' }).error, /setup code/); });
check('setup: the league is created and the commissioner is signed in', () => {
  const code = LH.setup.code();
  const r = call('setup', { code, leagueName: PRODUCT.info.defaults['league.name'] || 'Test League', name: 'Pat Commish', username: 'pat', password: 'secret123', email: 'pat@example.com', teams: 12, mode: 'standalone' });
  T = r.token; assert.ok(T); assert.strictEqual(r.me.role, 'commish');
  assert.strictEqual(g.__.triggers.length, 1, 'the 10-minute job is scheduled');
});
check('setup: can’t be done twice', () => assert.match(tryCall('setup', { code: LH.setup.code(), name: 'x', username: 'xyz', password: 'secret123' }).error, /already set up/));
let boot;
check('boot: the app’s data loads with the edition’s settings', () => {
  boot = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.ok(boot.ok); assert.strictEqual(boot.teams.length, 12); if (PRODUCT.info.defaults['display.dstLabel']) assert.strictEqual(boot.settings.display.dstLabel, PRODUCT.info.defaults['display.dstLabel']);
  assert.ok(boot.week.current >= 1 && boot.week.current <= 18, 'week ' + boot.week.current);
  if (PRODUCT.info.defaults['lineup.bestBall'] === 'playoffs') assert.ok(boot.rules.some(x => /bench counts/.test(x)));
});
const managers = {};
check('the commissioner adds managers with temporary passwords', () => {
  for (let i = 2; i <= 12; i++) { const r = call('addUser', { t: T, name: 'Manager ' + i, username: 'mgr' + i, team: 't' + i }); managers['t' + i] = r.password; assert.ok(/^go\d{6}$/.test(r.password)); }
});
let M2 = '';
check('a manager signs in, must change the temporary password, then can', () => {
  const r = call('login', { login: 'mgr2', password: managers.t2 }); M2 = r.token; assert.ok(r.me.mustChange);
  call('password', { t: M2, password: 'newpass2' }); assert.ok(call('login', { login: 'MGR2', password: 'newpass2' }).token);
});
check('wrong password: plain message', () => assert.match(tryCall('login', { login: 'mgr2', password: 'nope' }).error, /isn.t right/));
check('a manager can’t do commissioner things', () => assert.match(tryCall('settings', { t: M2, changes: { 'league.name': 'Hacked' } }).error, /Only the commissioner/));
check('commissioner changes a setting', () => { call('settings', { t: T, changes: { 'trades.review': 'none', 'draft.clock': 0 } }); });

// ---- Draft: the commissioner makes every pick (in person style), then the rosters are made
check('draft: set up, start, every pick made, rosters created', () => {
  const d0 = call('draftSetup', { t: T, order: Array.from({ length: 12 }, (_, i) => 't' + (i + 1)) }).draft;
  const size = LH.settings.rosterSize(LH.league.load().settings);
  assert.strictEqual(d0.rounds, size);
  call('draftControl', { t: T, action: 'start' });
  const ranked = call('draftPlayers', { t: T }).ranked;
  let n = 0;
  for (let guard = 0; guard < 200; guard++) {
    const d = call('draft', { t: T }).draft;
    if (d.status === 'done') break;
    const cur = LH.draft.current(d);
    const pick = LH.draft.choose(d, LH.league.load().settings, cur.team, ranked, (id) => { const u = LH.data.universe(2026).p[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; });
    call('draftPick', { t: T, team: cur.team, player: pick, asCommish: true }); n++;
  }
  assert.strictEqual(n, 12 * size);
  const st = LH.league.state();
  assert.strictEqual(st.rosters.t1.length, size);
  const uni = LH.data.universe(2026).p;
  ['QB', 'K', 'DST'].forEach(pos => assert.ok(Object.keys(st.rosters).every(t => st.rosters[t].some(e => uni[e.id][1] === pos)), 'every team drafted a ' + pos));
  // starters were set: setting every lineup again changes nothing. Before games every team has 3 or more starters;
  // during games, players whose game already started stay where they are (like on ESPN), and players on a bye or out
  // are never started, so a team can have fewer then (this test runs at any hour, Sunday afternoons included)
  const lg = LH.league.load(), clk = LH.league.clock(lg, Date.now()), c = LH.league.ctx(lg, st, clk, 'test');
  const anyLocked = Object.keys(st.rosters).some(t => st.rosters[t].some(e => c.locked(e.id)));
  if (!anyLocked) assert.ok(Object.keys(st.rosters).every(t => st.rosters[t].filter(e => e.slot !== 'BN').length >= 3), 'every team has starters');
  const again = JSON.parse(JSON.stringify(st)); again.auto = {}; Object.keys(again.rosters).forEach(t => { again.auto[t] = true; });
  assert.strictEqual(LH.league.autoLineups(lg, again, clk), 0, 'setting the lineups again changes nothing');
});
let st0;
check('lineup: a manager moves a bench player in (or gets a plain reason why not)', () => {
  st0 = LH.league.state();
  const r = st0.rosters.t2.map(e => ({ id: e.id, slot: e.slot }));
  const bench = r.filter(e => e.slot === 'BN')[0], starter = r.filter(e => e.slot !== 'BN')[0];
  const res = tryCall('lineup', { t: M2, team: 't2', roster: r.map(e => e === bench ? Object.assign({}, e, { slot: 'K' }) : e) });
  assert.ok(res.ok || /can.t play|game has started|game is over|Lineups locked|only have/.test(res.error), res.error);
});
check('lineup: setting someone else’s team is refused', () => assert.match(tryCall('lineup', { t: M2, team: 't3', roster: [] }).error, /isn.t your team/));
check('best lineup and automatic lineups', () => { call('bestLineup', { t: M2, team: 't2' }); call('autoLineup', { t: M2, team: 't2', on: true }); assert.ok(call('me', { t: M2 }).me.auto.t2); });
let fa;
check('players: free agents with status, projection and bye', () => {
  const r = call('players', { t: M2, pos: 'RB' }); fa = r.players;
  assert.ok(fa.length > 10); assert.ok(fa.every(p => p.pos === 'RB' && (p.status === 'free' || p.status === 'waivers')));
});
check('pickup: a free agent (dropping someone, since the roster is full)', () => {
  const free = fa.filter(p => p.status === 'free' && !(p.game && p.game.at < Date.now()))[0];
  assert.match(tryCall('add', { t: M2, team: 't2', add: free.id }).error, /pick someone to drop/);
  const league = LH.league.load(), st = LH.league.state(), ctx = LH.league.ctx(league, st, LH.league.clock(league, Date.now()), 'test');
  const drop = st.rosters.t2.filter(e => !ctx.locked(e.id) && e.slot === 'BN')[0] || st.rosters.t2.filter(e => !ctx.locked(e.id))[0];
  const res = tryCall('add', { t: M2, team: 't2', add: free.id, drop: drop.id });
  assert.ok(res.ok, res.error);
});
check('claim: a player on waivers', () => {
  const st = LH.league.state();
  const onW = Object.keys(st.waivers)[0] || (fa.filter(p => p.status === 'waivers')[0] || {}).id;
  if (!onW) return;   // nobody on waivers right now
  const res = tryCall('claim', { t: T, team: 't1', add: Number(onW), drop: st.rosters.t1.filter(e => e.slot === 'BN')[0].id });
  assert.ok(res.ok || /isn.t on waivers|game has started/.test(res.error), res.error);
});
check('trade: offer and accept', () => {
  const league = LH.league.load(), st = LH.league.state(), ctx = LH.league.ctx(league, st, LH.league.clock(league, Date.now()), 'test');
  const give = st.rosters.t2.filter(e => !ctx.locked(e.id))[0], get = st.rosters.t1.filter(e => !ctx.locked(e.id))[0];
  const off = tryCall('trade', { t: M2, from: 't2', to: 't1', give: [give.id], get: [get.id] });
  assert.ok(off.ok, off.error);
  const acc = call('tradeRespond', { t: T, team: 't1', id: off.trade.id, accept: true });
  assert.strictEqual(acc.trade.status, 'done');
});
check('the scheduled job runs and reports', () => { const res = LH.jobs.tick(); assert.ok(typeof res === 'string'); const s = call('status', { t: T }).status; assert.ok(s.last && s.last.at); });
check('boot after all that: scores for the week, standings, activity', () => {
  LH.api.changed();
  const b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.ok(b.ok, b.error); assert.strictEqual(Object.keys(b.scores).length, 12); assert.ok(b.tx.length > 0);
  const sc = b.scores.t1; assert.strictEqual(sc.starters.length, LH.settings.starterSlots(LH.league.load().settings).length); assert.ok(typeof sc.proj === 'number');
  assert.ok(b.games.length === 6, 'six matchups this week');
});
check('new scoring: the week’s saved stats are fetched again (they only keep the stats the scoring uses)', () => {
  const lg = LH.league.load(), clk = LH.league.clock(lg, Date.now());
  LH.league._rows = null; LH.league.rows(lg, LH.league.state(), clk, clk.current);
  const before = LH.store.get('stats_' + clk.current).sig;
  call('settings', { t: T, changes: { 'scoring.items': Object.assign({}, lg.settings.scoring.items, { 106: 1 }) } });
  LH.league._rows = null; const lg2 = LH.league.load(); LH.league.rows(lg2, LH.league.state(), LH.league.clock(lg2, Date.now()), clk.current);
  const after = LH.store.get('stats_' + clk.current).sig;
  assert.notStrictEqual(before, after); assert.ok(after.split(',').indexOf('106') > -1);
});
check('JSONP works for older browsers', () => assert.match(LH.api.doGet({ parameter: { a: 'ping', callback: 'cb1' } }).getContent(), /^cb1\(/));
check('forgot password: a plain answer (email on or off)', () => assert.match(call('forgot', { login: 'mgr3' }).message, LH.league.load().settings.notify.email ? /code is on its way/ : /Ask your commissioner/));
check('temporary password from the commissioner', () => { const uid = call('users', { t: T }).users.filter(u => u.username === 'mgr3')[0].id; const pw = call('tempPassword', { t: T, uid }).password; assert.ok(call('login', { login: 'mgr3', password: pw }).me.mustChange); });

// ---- Messages: the board (posts and replies) and direct messages, with unread counts
check('messages: a post, a reply and a direct message, with unread counts for the others', () => {
  call('post', { t: T, text: 'Welcome to the season!' });
  const m2 = call('me', { t: M2 }).me; assert.strictEqual(m2.unread.board, 1);
  const id = call('msgs', { t: M2, read: true }).board[0].id;
  assert.strictEqual(call('me', { t: M2 }).me.unread.board, 0, 'reading the board clears it');
  call('post', { t: M2, reply: id, text: 'Thanks!' });
  assert.strictEqual(call('me', { t: T }).me.unread.board, 1, 'the writer hears about the reply');
  call('post', { t: M2, to: 't1', text: 'Trade?' });
  const mine = call('me', { t: T }).me.unread; assert.strictEqual(mine.dms, 1);
  const th = call('dm', { t: T, with: 't2' }); assert.strictEqual(th.msgs.length, 1); assert.strictEqual(th.msgs[0].text, 'Trade?');
  assert.strictEqual(call('me', { t: T }).me.unread.dms, 0);
});
check('messages: nobody else sees a direct message, and the snapshot has no messages', () => {
  const r = call('login', { login: 'mgr4', password: managers.t4 }); call('password', { t: r.token, password: 'newpass4' });
  const t4 = call('login', { login: 'mgr4', password: 'newpass4' }).token;
  assert.strictEqual(call('msgs', { t: t4 }).convos.length, 0);
  assert.strictEqual(call('dm', { t: t4, with: 't2' }).msgs.length, 0);
  assert.ok(!/Trade\?|Welcome to the season/.test(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()), 'messages stay out of the public snapshot');
  assert.match(tryCall('msgDelete', { t: t4, id: call('msgs', { t: T }).board[0].id }).error, /your own/);
  call('msgDelete', { t: T, id: call('msgs', { t: T }).board[0].id }); assert.strictEqual(call('msgs', { t: T }).board.length, 0);
});
// ---- Teams & Divisions
check('divisions: saving the list again, renaming one, or adding one never takes a team out of its division', () => {
  // as an ESPN import can leave it: a name with a space at the end
  LH.store.locked(() => { const lg = LH.league.load(); lg.divisions = [{ id: 'd0', name: 'East' }, { id: 'd1', name: 'West ' }]; lg.teams.forEach((t, i) => { t.division = i < 6 ? 'd0' : 'd1'; }); LH.store.put('league', lg); });
  // what the older screen sent: a new id for "West" (the names didn't match exactly), and the teams still in the old one
  call('teams', { t: T, divisions: [{ id: 'd0', name: 'East' }, { id: 'd2', name: 'West' }], teams: LH.league.load().teams.map(t => ({ id: t.id, division: t.division })) });
  let lg = LH.league.load();
  assert.deepStrictEqual(lg.divisions, [{ id: 'd0', name: 'East' }, { id: 'd1', name: 'West' }]);
  assert.strictEqual(lg.teams.filter(t => t.division === 'd1').length, 6, 'the six teams are still in West');
  // renamed in place
  call('teams', { t: T, divisions: [{ name: 'East' }, { name: 'Wild West' }] });
  lg = LH.league.load(); assert.deepStrictEqual(lg.divisions.map(d => d.id), ['d0', 'd1']); assert.strictEqual(lg.teams.filter(t => t.division === 'd1').length, 6);
  // a third one is new, and a team can't be put in a division that doesn't exist
  call('teams', { t: T, divisions: [{ name: 'East' }, { name: 'Wild West' }, { name: 'North' }], teams: [{ id: lg.teams[0].id, division: 'nope' }] });
  lg = LH.league.load(); assert.strictEqual(lg.divisions.length, 3); assert.strictEqual(new Set(lg.divisions.map(d => d.id)).size, 3);
  assert.strictEqual(lg.teams[0].division, 'd0', 'a division that doesn’t exist is ignored');
  // moving a team works; a removed division's teams have none
  call('teams', { t: T, teams: [{ id: lg.teams[0].id, division: 'd1' }] }); assert.strictEqual(LH.league.load().teams[0].division, 'd1');
  call('teams', { t: T, divisions: [{ name: 'East' }] });
  lg = LH.league.load(); assert.strictEqual(lg.teams.filter(t => t.division === 'd0').length, 5); assert.strictEqual(lg.teams.filter(t => !t.division).length, 7);
  call('teams', { t: T, divisions: [] }); assert.strictEqual(LH.league.load().teams.filter(t => t.division).length, 0);
});

// ---- League History
check('history: the edition’s past seasons are added once, and the commissioner can add and remove one', () => {
  const lg0 = LH.league.load(), clk = LH.league.clock(lg0, Date.now());
  LH.extras.historyJob(clk);
  const n = (PRODUCT.info.history || []).length;
  assert.strictEqual((LH.league.load().history || []).length, n);
  LH.extras.historyJob(clk); assert.strictEqual((LH.league.load().history || []).length, n, 'only once');
  call('historySave', { t: T, season: { season: 2001, teams: 10, champion: [{ team: 'Old Champs', manager: 'Al B.' }], points: [{ team: 'Point Kings', manager: 'Cy D.', points: '1500.5' }] } });
  const h = LH.league.load().history.filter(x => x.season === 2001)[0]; assert.strictEqual(h.points[0].points, 1500.5);
  assert.match(tryCall('historySave', { t: M2, season: { season: 2002, champion: [{ team: 'x' }] } }).error, /Only the commissioner/);
  call('historyDelete', { t: T, year: 2001 }); assert.ok(!LH.league.load().history.some(x => x.season === 2001));
  const b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()); assert.strictEqual(b.history.length, n);
});
check('one-time rule changes: an edition’s change is made once, so the commissioner can change it back', () => {
  const was = LH.PRODUCT.oneTime, before = LH.league.load().settings.waivers.byeSwap, clk = LH.league.clock(LH.league.load(), Date.now());
  LH.PRODUCT.oneTime = [{ key: 'LH_TEST_ONETIME_1', set: { 'waivers.byeSwap': !before } }];
  try {
    LH.extras.historyJob(clk); assert.strictEqual(LH.league.load().settings.waivers.byeSwap, !before);
    call('settings', { t: T, changes: { 'waivers.byeSwap': before } });
    LH.extras.historyJob(clk); assert.strictEqual(LH.league.load().settings.waivers.byeSwap, before, 'only once');
  } finally { LH.PRODUCT.oneTime = was; }
});
// ---- Keepers
check('keepers: costs from this season’s draft, picking waits for the season to end, the commissioner can set one', () => {
  LH.store.locked(() => { const lg = LH.league.load(); lg.settings = LH.settings.apply(lg.settings, { 'keepers.max': 1, 'keepers.noRepeat': true, 'money.enabled': true, 'money.keeperFees': [50, 40, 30, 20, 10] }); LH.store.put('league', lg); });
  const sd = LH.league.seasonDoc(), roster = LH.league.state().rosters.t2.map(e => e.id);
  assert.ok(sd.draftInfo && Object.keys(sd.draftInfo.rounds).length > 100, 'the draft saved every player’s round');
  sd.draftInfo.kept = {}; sd.draftInfo.kept[String(roster[1])] = 't2'; LH.store.put('season', sd);
  const k = call('keepers', { t: M2 });
  const a = k.mine.t2.filter(p => p.id === roster[0])[0], b2 = k.mine.t2.filter(p => p.id === roster[1])[0];
  assert.strictEqual(a.tag, 'R' + sd.draftInfo.rounds[String(roster[0])]); assert.strictEqual(b2.tag, 'K'); assert.strictEqual(b2.fee, 50);
  assert.ok(!k.open, 'not open during the season');
  assert.match(tryCall('keeperPick', { t: M2, team: 't2', players: [roster[0]] }).error, /when the season is over/);
  call('keeperPick', { t: T, team: 't2', players: [roster[0]] });
  assert.match(tryCall('keeperPick', { t: T, team: 't2', players: [roster[1]] }).error, /can’t keep him again/);
  assert.match(tryCall('keeperPick', { t: T, team: 't2', players: [roster[0], roster[2]] }).error, /at most/);
  assert.deepStrictEqual(call('keepers', { t: M2 }).picks.t2.map(p => p.id), [roster[0]]);
});
check('new season: refused until the season is over; then rosters empty, keepers wait for the draft, history saved', () => {
  assert.match(tryCall('newSeason', { t: T }).error, /isn’t over/);
  const year = LH.league.load().settings.league.season;
  const r = call('newSeason', { t: T, force: true });
  const lg = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc();
  assert.strictEqual(lg.settings.league.season, year + 1);
  assert.ok(Object.keys(st.rosters).every(t => st.rosters[t].length === 0));
  assert.strictEqual(sd.keepers.length, 1); assert.strictEqual(sd.keepers[0].team, 't2');
  assert.ok(LH.store.get('archive_' + year), 'last season is kept');
  assert.ok(lg.lastSeason && lg.lastSeason.points.t1 != null);
  assert.ok(!LH.store.get('draft'), 'a new draft is set up next');
  assert.match(r.message, /1 keeper/);
});

console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
process.exit(failed ? 1 : 0);
