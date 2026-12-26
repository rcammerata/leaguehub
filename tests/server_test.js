// The whole server on a stand-in Google, with real ESPN data: create a league, add managers, run a draft, set lineups,
// pick up players, put in claims, trade, run the scheduled job, and check what the app would load.
//   node tests/server_test.js        -> exits 1 on a failed check (needs the internet for ESPN's data)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { loadServer } = require('./gas');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-'));
const PRODUCT = require('./product');
execFileSync('node', [path.join(__dirname, '..', 'build.js'), PRODUCT.id, out]);
const g = loadServer(fs.readFileSync(path.join(out, 'server.js'), 'utf8'), { verbose: !!process.env.VERBOSE });
const LH = g.LH, U = LH.util;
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
check('settings: a longer regular season gets matchups for its new weeks, and the playoffs move back a week', () => {
  const sc0 = LH.league.load().settings.schedule, last = sc0.startWeek + sc0.regularWeeks - 1, before = JSON.stringify(LH.league.seasonDoc().schedule[last]);
  call('settings', { t: T, changes: { 'schedule.regularWeeks': sc0.regularWeeks + 1 } });
  const sd = LH.league.seasonDoc(), s1 = LH.league.load().settings;
  assert.strictEqual((sd.schedule[last + 1] || []).length, LH.league.load().teams.length / 2, 'the new week has a full set of games');
  assert.strictEqual(JSON.stringify(sd.schedule[last]), before, 'the weeks already scheduled stay the same');
  assert.strictEqual(s1.playoffs.startWeek, last + 2);
  call('settings', { t: T, changes: { 'schedule.regularWeeks': sc0.regularWeeks } });
  assert.strictEqual(LH.league.load().settings.playoffs.startWeek, last + 1);
});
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
  // (from the week's rollover, Tuesday 3 AM, until Wednesday's waiver run everyone is on waivers, like ESPN, so this is
  // tried as if outside that time; the engine test checks that time itself)
  const real = LH.league.ctx; LH.league.ctx = function () { return Object.assign(real.apply(null, arguments), { rollover: () => 0 }); };
  try {
    const free = call('players', { t: M2, pos: 'RB' }).players.filter(p => p.status === 'free' && !(p.game && p.game.at < Date.now()))[0];
    assert.match(tryCall('add', { t: M2, team: 't2', add: free.id }).error, /pick someone to drop/);
    const league = LH.league.load(), st = LH.league.state(), ctx = LH.league.ctx(league, st, LH.league.clock(league, Date.now()), 'test');
    const drop = st.rosters.t2.filter(e => !ctx.locked(e.id) && e.slot === 'BN')[0] || st.rosters.t2.filter(e => !ctx.locked(e.id))[0];
    const res = tryCall('add', { t: M2, team: 't2', add: free.id, drop: drop.id });
    assert.ok(res.ok, res.error);
  } finally { LH.league.ctx = real; }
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
check('any week: a finished week’s matchups and scores; a later week only its matchups, plus your own lineup set ahead', () => {
  // (this check sets a lineup for next week, so the bench can't count that week: the setting goes back after)
  const bb = LH.league.load().settings.lineup.bestBall; call('settings', { t: T, changes: { 'lineup.bestBall': 'off' } });
  const league = LH.league.load(), cur = LH.league.clock(league, Date.now()).current, s = league.settings;
  const past = call('week', { week: cur - 1 });
  assert.strictEqual(Object.keys(past.scores).length, 12); assert.strictEqual(past.games.length, 6); assert.ok(past.final, 'a week before this one is final');
  assert.ok(Object.keys(past.nfl).length > 20 && Object.keys(past.nfl).every(tm => past.nfl[tm].s === 'post'), 'its NFL games are over');
  assert.ok(Object.keys(past.players).length > 100, 'names for everyone in its lineups');
  assert.match(tryCall('week', { week: 99 }).error, /isn.t part of this season/);
  const later = call('week', { week: cur + 1, team: 't2', t: M2 });
  assert.deepStrictEqual(later.scores, {}); assert.ok(later.games.length > 0, 'its matchups (a playoff week has fewer)'); assert.strictEqual(later.plan, null); assert.ok(!later.final);
  // a lineup for next week: a bench player swapped with a starter who plays his position
  const roster = LH.league.state().rosters.t2.map(e => ({ id: e.id, slot: e.slot })), info = (id) => LH.data.universe(s.league.season).p[id] || [];
  const bn = roster.filter(e => e.slot === 'BN' && roster.some(x => LH.lineup.isStarter(x.slot) && x.slot !== 'FLEX' && info(x.id)[1] === info(e.id)[1]))[0];
  assert.ok(bn, 'a bench player with a starter at his position');
  const starter = roster.filter(x => LH.lineup.isStarter(x.slot) && x.slot !== 'FLEX' && info(x.id)[1] === info(bn.id)[1])[0];
  const plan = roster.map(e => ({ id: e.id, slot: e.id === bn.id ? starter.slot : e.id === starter.id ? 'BN' : e.slot }));
  call('lineupPlan', { t: M2, team: 't2', week: cur + 1, roster: plan });
  assert.deepStrictEqual(call('week', { week: cur + 1, team: 't2', t: M2 }).plan, plan);
  assert.strictEqual(call('week', { week: cur + 1, team: 't2' }).plan, undefined, 'nobody else sees it');
  assert.match(tryCall('lineupPlan', { t: M2, team: 't2', week: cur, roster: plan }).error, /hasn.t started/);
  assert.match(tryCall('lineupPlan', { t: M2, team: 't3', week: cur + 1, roster: plan }).error, /isn.t your team/);
  // that week begins: the lineup set for it takes over (and the plan is used up)
  const st = LH.league.state(), clk = Object.assign({}, LH.league.clock(league, Date.now()), { current: cur + 1 });
  LH.league.applyPlans(league, st, clk);
  const now = U.byKey(st.rosters.t2, 'id');
  assert.strictEqual(now[bn.id].slot, starter.slot); assert.strictEqual(now[starter.id].slot, 'BN'); assert.ok(!(st.plans || {})[cur + 1]);
  call('settings', { t: T, changes: { 'lineup.bestBall': bb } });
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
check('ESPN out of reach for a moment: tried once more, then a plain message', () => {
  const real = g.UrlFetchApp.fetch; let n = 0;
  g.UrlFetchApp.fetch = () => { n++; if (n === 1) throw new Error('Address unavailable: https://lm-api-reads.fantasy.espn.com/x'); return { getResponseCode: () => 200, getContentText: () => '{"ok":1}' }; };
  try { assert.deepStrictEqual(LH.data.fetch('https://example.com/a'), { ok: 1 }); assert.strictEqual(n, 2, 'answered on the second try'); }
  finally { g.UrlFetchApp.fetch = real; }
  g.UrlFetchApp.fetch = () => { throw new Error('Address unavailable: https://lm-api-reads.fantasy.espn.com/x'); };
  try { assert.throws(() => LH.data.fetch('https://example.com/a'), /^Error: ESPN couldn’t be reached just now\. Try again in a minute\.$/); }
  finally { g.UrlFetchApp.fetch = real; }
});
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
check('one-time changes with "was": a league still on the edition’s first logo gets the new one; a logo it picked stays', () => {
  const was = LH.PRODUCT.oneTime, before = LH.league.load().settings.brand.logo, clk = LH.league.clock(LH.league.load(), Date.now()), now = () => LH.league.load().settings.brand.logo;
  const first = { type: 'preset', value: 'football', color: '#2f81f7' }, next = { type: 'preset', value: 'trophy', color: '#112233' }, job = (key) => { LH.PRODUCT.oneTime = [{ key, was: { 'brand.logo': first }, set: { 'brand.logo': next } }]; LH.extras.historyJob(clk); };
  try {
    call('settings', { t: T, changes: { 'brand.logo': { type: 'preset', value: 'football', color: '#c0392b' } } });
    job('LH_TEST_WAS_1'); assert.strictEqual(now().color, '#c0392b', 'a football in its own color stays');
    call('settings', { t: T, changes: { 'brand.logo': first } });
    job('LH_TEST_WAS_1'); assert.strictEqual(now().value, 'football', 'checked once');
    job('LH_TEST_WAS_2'); assert.strictEqual(now().value, 'trophy');
  } finally { LH.PRODUCT.oneTime = was; call('settings', { t: T, changes: { 'brand.logo': before } }); }
});
check('the edition’s own logo: drawn in full color, the same everywhere, with its own names each time, and it can be saved', () => {
  const B = LH.brand, lg = LH.PRODUCT.logo; assert.strictEqual(lg.type, 'mark');
  const one = B.svg(lg, '#ffffff', 40), two = B.svg(lg, '#000000', 40), ids = (x) => (x.match(/id="[^"]+"/g) || []).join();
  assert.ok(/rx="14"/.test(one) && /width="40"/.test(one) && !/#GAP|undefined|NaN/.test(one), one.slice(0, 200));
  assert.ok(ids(one) && ids(one) !== ids(two), 'two logos on a page don’t share names'); assert.strictEqual(one.replace(/lm\d+/g, ''), two.replace(/lm\d+/g, ''), 'its own colors, whatever the league’s color');
  assert.strictEqual(B.cleanImage(lg).value, lg.value);
});
// ---- Money: payment options and payout choices stay private; payments say how they were paid
check('payment options: only people signed in see them, and only a team’s own managers and the commissioner see how it wants to be paid', () => {
  call('settings', { t: T, changes: { 'money.enabled': true, 'money.entry': 100, 'money.payOptions': true } });
  assert.match(tryCall('payOptions', { t: M2, options: [{ title: 'Venmo', detail: '@x' }] }).error, /Only the commissioner/);
  const o = call('payOptions', { t: T, options: [{ title: 'Venmo', detail: 'https://venmo.com/u/league-pot', note: 'Put your team name in the note' }, { title: 'PayPal', detail: 'pot@example.com' }, { title: '', detail: '', note: '' }] }).options;
  assert.strictEqual(o.length, 2, 'an empty row is skipped');
  assert.match(tryCall('payOptions', { t: T, options: [{ title: '', detail: 'x' }] }).error, /needs a name/);
  call('payPref', { t: M2, team: 't2', option: o[1].id, detail: 'mgr2@example.com', note: 'Thanks' });
  assert.match(tryCall('payPref', { t: M2, team: 't3', option: o[0].id, detail: '@m3' }).error, /isn’t your team/);
  assert.match(tryCall('payPref', { t: M2, team: 't2', option: 'nope', detail: 'x' }).error, /Pick one of the league/);
  assert.match(tryCall('payPref', { t: M2, team: 't2', option: o[0].id, detail: ' ' }).error, /where you want the money sent/);
  const mine = call('payInfo', { t: M2 });
  assert.strictEqual(mine.options.length, 2); assert.deepStrictEqual(Object.keys(mine.prefs), ['t2']); assert.strictEqual(mine.payments, null);
  call('payPref', { t: T, team: 't5', option: o[0].id, detail: '@five' });
  assert.deepStrictEqual(Object.keys(call('payInfo', { t: T }).prefs).sort(), ['t2', 't5'], 'the commissioner sees every team’s');
  assert.deepStrictEqual(Object.keys(call('payInfo', { t: M2 }).prefs), ['t2'], 'a manager only sees his own');
  assert.match(tryCall('payInfo', {}).error, /sign in/);
  LH.api.changed();
  const text = LH.api.doGet({ parameter: { a: 'boot' } }).getContent();
  ['venmo.com', 'pot@example.com', 'mgr2@example.com', '@five', 'Put your team name'].forEach(x => assert.ok(text.indexOf(x) < 0, x + ' isn’t in what everyone loads'));
  const again = call('payOptions', { t: T, options: o.concat([{ title: 'Cash App', detail: '$pot' }]) }).options;
  assert.strictEqual(again[1].id, o[1].id, 'saved again, an option keeps its id'); assert.strictEqual(call('payInfo', { t: M2 }).prefs.t2.option, o[1].id);
  call('payPref', { t: M2, team: 't2', option: '' }); assert.deepStrictEqual(call('payInfo', { t: M2 }).prefs, {}, 'cleared');
});
check('payments: recorded with how they were paid, counted in the balances, and a mistake can be removed', () => {
  const r = call('payment', { t: T, team: 't2', amount: 100, method: 'PayPal', note: 'Entry' }), p = r.payments.filter(x => x.team === 't2').pop();
  assert.strictEqual(p.method, 'PayPal'); assert.strictEqual(p.amount, 100);
  assert.match(tryCall('payment', { t: T, team: 'nope', amount: 5 }).error, /Pick a team/);
  assert.match(tryCall('payment', { t: T, team: 't2', amount: 0 }).error, /amount/);
  assert.match(tryCall('payment', { t: M2, team: 't2', amount: 5 }).error, /Only the commissioner/);
  LH.api.changed();
  let b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.strictEqual(b.money.teams.filter(x => x.team === 't2')[0].paid, 100);
  assert.ok(JSON.stringify(b).indexOf('"Entry"') < 0, 'payment notes aren’t in what everyone loads');
  call('paymentRemove', { t: T, team: 't2', at: p.at });
  assert.strictEqual(call('payInfo', { t: T }).payments.filter(x => x.team === 't2').length, 0);
  LH.api.changed(); b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.strictEqual(b.money.teams.filter(x => x.team === 't2')[0].paid, 0);
});
// ---- Backup Mode: the league from its own spreadsheet
const tabRows = (name, from) => (g.__.sheets[name] ? g.__.sheets[name].rows : []).slice((from || 3) - 1).filter(r => r && r.some(v => v !== '' && v != null));
const setRow = (name, rowNumber, vals) => { const sh = g.__.sheets[name]; sh.rows[rowNumber - 1] = vals; };
const bootNow = () => { LH.api.changed(); return JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()); };
check('team pictures: a blank one (ESPN once sent a 1 by 1 picture) is taken out and never kept again; the league’s site keeps its own', () => {
  const PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  const png = (w, h) => { const b = Buffer.alloc(33); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0); b.writeUInt32BE(13, 8); b.write('IHDR', 12); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; };
  const answers = { 'https://pics.test/blank.png': png(1, 1), 'https://pics.test/new.png': png(96, 96) }, real = g.UrlFetchApp.fetch;
  g.UrlFetchApp.fetch = (url, o) => answers[url] ? { getResponseCode: () => 200, getHeaders: () => ({ 'Content-Type': 'image/png' }), getContent: () => [...answers[url]].map(x => (x > 127 ? x - 256 : x)), getContentText: () => '' } : real(url, o);
  try {
    assert.deepStrictEqual(LH.api.picSize([...png(300, 200)].map(x => (x > 127 ? x - 256 : x))), { w: 300, h: 200 });
    // a team's kept copy is blank (what happened to one team's picture on Dec 5)
    LH.store.locked(() => {
      const lg = LH.league.load(), t = lg.teams[3], d = LH.store.get('logos') || { v: 0, t: {} }; d.t = d.t || {};
      d.t[t.id] = 'data:image/png;base64,' + PX; d.v = 5; t.logo = { type: 'stored', value: '5' }; t.logoFrom = 'https://pics.test/blank.png'; lg.logoV = 5;
      LH.store.put('logos', d); LH.store.put('league', lg); LH.api.changed();
    });
    const id = LH.league.load().teams[3].id, name = LH.league.load().teams[3].name.toLowerCase();
    assert.ok(!(name in LH.api.publicLogos().byName), 'the league’s site never gets the blank picture');
    LH.api.collectLogos();
    assert.ok(!(LH.store.get('logos').t || {})[id], 'the blank copy is gone');
    // copied again, still blank: not kept, the reason is noted, the app shows the team's initials, and the league's site
    // keeps its own picture
    assert.deepStrictEqual(LH.league.load().teams[3].logo, { type: 'url', value: 'https://pics.test/blank.png' });
    assert.match(LH.api.logoNotes()[id] || '', /blank picture \(1 by 1 pixels\)/);
    assert.ok(!(name in LH.api.publicLogos().byName), 'the league’s site keeps its own picture');
    assert.strictEqual(JSON.parse(LH.api.bootCached()).teams.filter(x => x.id === id)[0].logo, null, 'the app shows the team’s initials');
    assert.match(tryCall('logoStore', { t: T, team: id, data: 'data:image/png;base64,' + PX }).error, /blank/, 'a blank upload isn’t saved');
    // ESPN's picture comes through right: it's kept, and the league's site gets it
    LH.store.locked(() => { const lg = LH.league.load(); lg.teams[3].logo = { type: 'url', value: 'https://pics.test/new.png' }; LH.store.put('league', lg); LH.api.changed(); });
    LH.api.collectLogos();
    assert.strictEqual(LH.league.load().teams[3].logo.type, 'stored');
    assert.ok(LH.api.publicLogos().byName[name], 'the league’s site gets the new picture');
  } finally { g.UrlFetchApp.fetch = real; }
});
check('backup mode: the tabs are made, filled in, and kept up to date while it’s off', () => {
  LH.backup.sync();
  ['Backup Mode', 'Scores', 'Standings', 'Rosters', 'Waivers', 'Moves', 'Public View'].forEach(n => assert.ok(g.__.sheets[n], n + ' tab'));
  const lg = LH.league.load(), st = LH.league.state(), n = lg.teams.length;
  const rosterRows = tabRows('Rosters');
  assert.strictEqual(rosterRows.length, Object.keys(st.rosters).reduce((a, t) => a + st.rosters[t].length, 0), 'a row for every player');
  assert.ok(rosterRows.every(r => typeof r[5] === 'number' && lg.teams.some(t => t.name === r[0])), 'team names and player ids');
  const s = lg.settings, regGames = (s.playoffs.startWeek - s.schedule.startWeek) * n / 2;
  assert.strictEqual(tabRows('Scores').length, regGames, 'every regular season game');
  assert.match(String(g.__.sheets.Standings.rows[2][1]), /^=SORT\(/); assert.match(String(g.__.sheets['Public View'].rows[0][0]), /'Backup Mode'!\$A\$8/);
  assert.ok((g.__.sheets.Scores.rules || []).some(x => x.c === 2 && x.rule.list && x.rule.list.length === n), 'team names to pick from');
  assert.ok((g.__.sheets.Rosters.rules || []).some(x => x.c === 2 && x.rule.list && x.rule.list.indexOf('Bench') > -1), 'lineup spots to pick from');
  assert.strictEqual(g.__.sheets['Backup Mode'].rows[3][0], false, 'Backup Mode starts off'); assert.strictEqual(g.__.sheets['Backup Mode'].rows[5][0], true, 'keep the app running starts on');
  // a change made in the sheet while it's off is put back
  const was = g.__.sheets.Rosters.rows[2].slice(); g.__.sheets.Rosters.rows[2][0] = lg.teams[5].name;
  LH.backup.sync(true); assert.deepStrictEqual(g.__.sheets.Rosters.rows[2], was, 'put back (at the latest an hour later)');
  g.__.sheets.Rosters.rows[2][0] = lg.teams[5].name; assert.strictEqual(LH.backup.sync(), '', 'a quiet 10 minutes costs nothing');
  LH.backup.sync(true); assert.deepStrictEqual(g.__.sheets.Rosters.rows[2], was);
  const b = bootNow(); assert.deepStrictEqual(b.backup, { on: false, app: true, url: '' });
  assert.ok(JSON.stringify(b).indexOf('sheet-1/edit') < 0, 'the spreadsheet’s own link isn’t in what everyone loads');
});
let bk = {};
const lg0 = () => LH.league.load();
check('backup mode: on, managers can’t make moves, and what the commissioner changes in the sheet is saved and wins', () => {
  assert.match(tryCall('backupSet', { t: M2, on: true }).error, /Only the commissioner/);
  const r = call('backupSet', { t: T, on: true }); assert.ok(r.backup.on); assert.ok(r.backup.sheet);
  assert.strictEqual(bootNow().backup.on, true);
  // (the week This Week shows: on a Tuesday before 5 PM that's still last week, while the new week has begun)
  const clk0 = LH.league.clock(lg0(), Date.now()), lg = LH.league.load(), st0 = LH.league.state(), name = (id) => lg.teams.filter(t => t.id === id)[0].name, week = clk0.shown || clk0.current;
  assert.match(tryCall('drop', { t: M2, team: 't2', player: st0.rosters.t2[0].id }).error, /Backup Mode/);
  assert.match(tryCall('commishMove', { t: T, team: 't2', drops: [st0.rosters.t2[0].id] }).error, /spreadsheet/);
  // scores: this week's first game, typed in
  const sc = g.__.sheets.Scores.rows, gi = sc.findIndex((x, i) => i >= 2 && x && x[0] === week);
  sc[gi][2] = 101.5; sc[gi][4] = 99.25;
  // rosters: a trade (t2 <-> t3), a pickup by name only (t4), a drop (t5), and a lineup change (t6)
  const ro = g.__.sheets.Rosters.rows, rowOf = (team, k) => ro.map((x, i) => [x, i]).filter(x => x[1] >= 2 && x[0] && x[0][0] === name(team))[k || 0][1];
  const r2 = rowOf('t2', 3), r3 = rowOf('t3', 3), give = ro[r2][5], get = ro[r3][5];
  ro[r2][0] = name('t3'); ro[r3][0] = name('t2');
  const owned = {}; Object.keys(st0.rosters).forEach(t => st0.rosters[t].forEach(e => { owned[e.id] = 1; }));
  const uni = LH.data.universe(lg.settings.league.season).p, free = Object.keys(uni).filter(id => !owned[id] && uni[id][1] === 'WR').sort((a, b) => uni[b][3] - uni[a][3])[0];
  ro.push([name('t4'), 'Bench', uni[free][0], '', '', '']);
  const r5 = rowOf('t5', 4), dropped = ro[r5][5]; ro.splice(r5, 1);
  // (the lineup change: a bench player into a starting spot the league has for his position, swapped with its starter
  // when there is one; on a Monday a team drafted that day has nobody starting, since Sunday's players are locked)
  const t6rows = ro.map((x, i) => [x, i]).filter(x => x[1] >= 2 && x[0] && x[0][0] === name('t6'));
  const spotFor = (pos) => LH.settings.SLOTS.filter(sl => sl.fits && sl.fits.indexOf(pos) > -1 && lg.settings.roster.slots[sl.key] > 0)[0];
  const benchRow = t6rows.filter(x => x[0][1] === 'Bench' && /^(RB|WR)$/.test(x[0][3]) && spotFor(x[0][3]))[0][1], benchId = ro[benchRow][5];
  const spot6 = LH.settings.slotLabel(lg.settings, spotFor(ro[benchRow][3]).key), start6 = t6rows.filter(x => x[0][1] === spot6)[0];
  ro[benchRow][1] = spot6; if (start6) ro[start6[1]][1] = 'Bench';
  // the waiver order: the last team first
  const wv = g.__.sheets.Waivers.rows, lastRow = tabRows('Waivers').length + 1; const top = wv[2][1]; wv[2][1] = wv[lastRow][1]; wv[lastRow][1] = top;
  // and something the league changed after the sheet was copied (a lineup change on t8, not in the sheet): it stays,
  // and the Rosters tab is drawn again to show it
  let moved8 = 0;
  LH.store.locked(() => { const st = LH.league.state(); const e = st.rosters.t8.filter(x => x.slot === 'BN')[0]; e.slot = 'IR'; moved8 = e.id; LH.store.put('state', st); });
  LH.backup.sync();
  assert.strictEqual(LH.league.state().rosters.t8.filter(e => e.id === moved8)[0].slot, 'IR', 'the league’s own change stays');
  assert.strictEqual(g.__.sheets.Rosters.rows.filter(x => x && x[5] === moved8)[0][1], 'IR', 'and the sheet shows it');
  const st = LH.league.state(), sd = LH.league.seasonDoc(), a = lg.teams.filter(t => t.name === sc[gi][1])[0].id, bT = lg.teams.filter(t => t.name === sc[gi][3])[0].id;
  assert.strictEqual(sd.manual[week][a], 101.5); assert.strictEqual(sd.manual[week][bT], 99.25);
  const boot = bootNow(); assert.strictEqual(boot.scores[a].actual, 101.5); assert.ok(boot.scores[a].manual);
  assert.ok(st.rosters.t3.some(e => e.id === give) && st.rosters.t2.some(e => e.id === get), 'traded');
  assert.ok(st.rosters.t4.some(e => e.id === Number(free)), 'picked up by name');
  assert.ok(!st.rosters.t5.some(e => e.id === dropped) && st.waivers[dropped], 'dropped, and on waivers');
  assert.strictEqual(st.rosters.t6.filter(e => e.id === benchId)[0].slot !== 'BN', true, 'lineup changed');
  assert.strictEqual(lg.teams.filter(t => t.id === st.order[0])[0].name, wv[2][1], 'waiver order from the sheet');
  const tx = st.tx.filter(x => x.by === 'backup');
  assert.ok(tx.some(x => x.type === 'trade' && x.team === 't2' || x.type === 'trade' && x.team === 't3'), 'the trade is in Activity');
  assert.ok(tx.some(x => x.type === 'add' && x.team === 't4' && x.adds[0] === Number(free)) && tx.some(x => x.type === 'drop' && x.team === 't5'));
  assert.strictEqual(g.__.sheets.Rosters.rows.filter(x => x && x[2] === uni[free][0])[0][5], Number(free), 'the player id was filled in');
  assert.match(String(g.__.sheets['Backup Mode'].rows[16][1]), /Saved: 2 scores/);
  // a name the app can't find: nothing is saved, and the status says which row
  ro.push([name('t7'), 'Bench', 'Nobody Byname Zzq', '', '', '']);
  LH.backup.sync(); assert.match(String(g.__.sheets['Backup Mode'].rows[16][1]), /no NFL player named “Nobody Byname Zzq”/);
  ro.pop(); LH.backup.sync();
  bk = { week, a, bT, give };
});
check('backup mode: the public view link and keeping the app running are set from Commissioner Tools', () => {
  assert.match(tryCall('backupSet', { t: T, link: 'https://example.com/x' }).error, /Publish to web/);
  call('backupSet', { t: T, pub: true, link: 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml', app: false });
  const b = bootNow(); assert.strictEqual(b.backup.url, 'https://docs.google.com/spreadsheets/d/e/2PACX-abc/pubhtml'); assert.strictEqual(b.backup.app, false);
  call('backupSet', { t: T, pub: false, app: true }); assert.strictEqual(bootNow().backup.url, '');
});
check('backup mode: a week filled in from ESPN (the app’s own numbers) and from Sleeper (they count as the commissioner’s)', () => {
  const lg = LH.league.load(), w = bk.week - 1;
  const r = call('backupFill', { t: T, week: w }); assert.match(r.message, /from (ESPN|Sleeper)/);
  const rows = tabRows('Scores').filter(x => x[0] === w);
  assert.ok(rows.length && rows.every(x => typeof x[2] === 'number' && typeof x[4] === 'number'), 'every game that week has points');
  if (/ESPN/.test(r.message)) assert.ok(!(LH.league.seasonDoc().manual || {})[w], 'ESPN’s numbers aren’t the commissioner’s');
  const byTeam = () => { const o = {}; tabRows('Scores').filter(x => x[0] === w).forEach(x => { o[x[1]] = x[2]; o[x[3]] = x[4]; }); return o; };
  const own = byTeam(), r2 = LH.backup.fill(w, 'sleeper'); assert.strictEqual(r2.from, 'Sleeper');
  const sl = byTeam();
  LH.backup.sync();
  // saved: a team whose Sleeper number differs from the app's own gets Sleeper's, as the commissioner's; the same number
  // needs nothing kept (once ESPN's stat corrections are in, every team's usually matches)
  const man = (LH.league.seasonDoc().manual || {})[w] || {}, idOf = (n) => lg.teams.filter(t => t.name === n)[0].id;
  if (/ESPN/.test(r.message)) Object.keys(sl).forEach(n => {
    if (sl[n] !== own[n]) assert.strictEqual(man[idOf(n)], sl[n], n + ': Sleeper’s number counts once saved');
    else assert.ok(man[idOf(n)] == null, n + ': the same as the app’s own, so nothing is kept');
  });
  else assert.ok(Object.keys(man).length >= 1, 'Sleeper’s numbers count once saved');
  // clear that week again (a blank goes back to the app's own number)
  tabRows('Scores').forEach((x, i) => { if (x[0] === w) { const sh = g.__.sheets.Scores.rows; const k = sh.indexOf(x); sh[k][2] = ''; sh[k][4] = ''; } });
  LH.backup.sync(); assert.ok(!(LH.league.seasonDoc().manual || {})[w], 'cleared');
});
check('backup mode: off again, what the commissioner entered stays', () => {
  call('backupSet', { t: T, on: false });
  assert.strictEqual(bootNow().backup.on, false);
  assert.strictEqual(LH.league.seasonDoc().manual[bk.week][bk.a], 101.5, 'the typed-in score stays');
  assert.ok(LH.league.state().rosters.t3.some(e => e.id === bk.give), 'the trade stays');
  const sc = tabRows('Scores').filter(x => x[0] === bk.week && (x[2] === 101.5 || x[4] === 101.5));
  assert.strictEqual(sc.length, 1, 'the sheet still shows it');
  call('drop', { t: M2, team: 't2', player: LH.league.state().rosters.t2.slice(-1)[0].id });   // moves work again
});
// ---- Keepers
check('public page: a league can hide managers’ names from visitors; signed in, everyone’s names are there', () => {
  call('settings', { t: T, changes: { 'display.publicNames': false } });
  try {
    LH.api.changed();
    const vis = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
    assert.ok(vis.namesHidden && vis.teams.every(t => !t.manager), 'team names only');
    assert.ok((vis.history || []).every(h => (h.champion || []).concat(h.points || []).every(x => !x || !x.manager)), 'League History too');
    const signed = call('boot', { t: T });
    assert.ok(!signed.namesHidden && signed.teams.some(t => t.manager), 'signed in: names');
    assert.ok(tryCall('boot', {}).namesHidden, 'by POST without a sign-in: still hidden');
  } finally { call('settings', { t: T, changes: { 'display.publicNames': true } }); }
});
check('Activity: 30 moves a page, newest first, a trade once with both sides', () => {
  const real = LH.league.state, base = real(), fake = [];
  for (let i = 0; i < 64; i++) fake.push({ at: 1000 + i, type: 'add', team: 't' + (1 + i % 4), adds: [i + 1], drops: [] });
  fake.push({ at: 2000, type: 'trade', team: 't1', adds: [900], drops: [901], tradeId: 'x1' }, { at: 2000, type: 'trade', team: 't2', adds: [901], drops: [900], tradeId: 'x1', mirror: true });
  LH.league.state = () => Object.assign({}, base, { tx: fake });
  try {
    const p1 = call('activity', { page: 1 }), p3 = JSON.parse(LH.api.doGet({ parameter: { a: 'activity', p: '3' } }).getContent());
    assert.strictEqual(p1.pages, 3); assert.strictEqual(p1.total, 65);
    assert.strictEqual(p1.tx[0].type, 'trade'); assert.strictEqual(p1.tx.filter(t => t.tradeId === 'x1').length, 2, 'both sides of the trade');
    assert.strictEqual(p1.tx.length, 31); assert.strictEqual(p3.page, 3); assert.strictEqual(p3.tx.length, 5); assert.strictEqual(p3.tx[4].at, 1000);
    assert.ok(p1.players[900] && p1.players[900].n);
  } finally { LH.league.state = real; }
});
// ---- The commissioner's edits: a finished week's scores, stats, and lineups, a team's transaction count, undoing a
// move, and the waiver order. Each one shows in Activity with the commissioner's note.
let FW = 0;
check('commissioner edits: a finished week’s team score (and back to its players’ points), with the note in Activity', () => {
  const league = LH.league.load(), cur = LH.league.clock(league, Date.now()).current; FW = cur - 1;
  // (this league began this week, so last week is locked in the way the weekly rollover does it: this week's rosters as its lineups)
  LH.store.locked(() => { const lg = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc(); LH.league.finalize(lg, st, sd, LH.league.clock(lg, Date.now()), FW, true); LH.store.put('season', sd); });
  const before = U.num(LH.league.seasonDoc().results[FW].t1), pf = () => U.num(call('boot', {}).standings.filter(r => r.id === 't1')[0].pf), pf0 = pf();
  assert.match(tryCall('fixScore', { t: M2, team: 't1', week: FW, score: 150 }).error, /Only the commissioner/);
  assert.match(tryCall('fixScore', { t: T, team: 't1', week: cur + 2, score: 150 }).error, /been played/);
  assert.match(tryCall('fixScore', { t: T, team: 't1', week: FW, score: 'lots' }).error, /Type a score/);
  call('fixScore', { t: T, team: 't1', week: FW, score: 150.5, note: 'Scoring mistake' });
  assert.strictEqual(LH.league.seasonDoc().results[FW].t1, 150.5);
  const wk = call('week', { week: FW }); assert.strictEqual(wk.scores.t1.actual, 150.5); assert.ok(wk.scores.t1.manual);
  const f1 = call('activity', { page: 1 }).tx.filter(t => t.type === 'fix' && t.fix.kind === 'score')[0];
  assert.ok(f1, 'in Activity'); assert.strictEqual(f1.note, 'Scoring mistake'); assert.deepStrictEqual([f1.team, f1.fix.week, f1.fix.from, f1.fix.to], ['t1', FW, before, 150.5]);
  if ((LH.league.seasonDoc().schedule[FW] || []).length) assert.ok(Math.abs(pf() - pf0 - (150.5 - before)) < 0.011, 'the standings’ points for follow');
  call('fixScore', { t: T, team: 't1', week: FW, clear: true });
  assert.strictEqual(LH.league.seasonDoc().results[FW].t1, before, 'back to its players’ points');
  assert.match(tryCall('fixScore', { t: T, team: 't1', week: FW, clear: true }).error, /already comes from its players/);
});
check('commissioner edits: a player’s points, then their stats; their team’s score follows, and back to ESPN’s', () => {
  const s = LH.league.load().settings, wk = call('week', { week: FW });
  const p = wk.scores.t3.starters.filter(x => x && x.id && x.sa && x.a > 0 && LH.scoring.breakdown(x.sa, s.scoring).some(r => x.sa[r[0]] != null && !r[3]))[0];
  assert.ok(p, 'a starter who scored');
  const team0 = U.num(LH.league.seasonDoc().results[FW].t3), pts = U.round(p.a + 10, 2);
  call('fixStats', { t: T, week: FW, player: p.id, pts, note: 'Stat correction' });
  assert.ok(Math.abs(U.num(LH.league.seasonDoc().results[FW].t3) - (team0 + 10)) < 0.011, 'the team’s score is 10 more');
  const p1 = call('week', { week: FW }).scores.t3.starters.filter(x => x.id === p.id)[0]; assert.strictEqual(p1.a, pts); assert.strictEqual(p1.fx, 'pts');
  // the stats instead: one that scored, doubled (the points go by the stats again)
  const r = LH.scoring.breakdown(p.sa, s.scoring).filter(x => p.sa[x[0]] != null && !x[3])[0], stats = Object.assign({}, p.sa, { [r[0]]: p.sa[r[0]] * 2 });
  const want = LH.scoring.points(stats, s.scoring);
  call('fixStats', { t: T, week: FW, player: p.id, stats, pts: '' });
  const p2 = call('week', { week: FW }).scores.t3.starters.filter(x => x.id === p.id)[0]; assert.strictEqual(p2.a, want); assert.strictEqual(p2.fx, 'stats');
  assert.ok(Math.abs(U.num(LH.league.seasonDoc().results[FW].t3) - (team0 + want - p.a)) < 0.011);
  const f = call('activity', { team: 't3' }).tx.filter(t => t.type === 'fix' && t.fix.kind === 'stats');
  assert.strictEqual(f.length, 2); assert.ok(f.some(t => t.note === 'Stat correction')); assert.ok(f[0].fix.changes.some(c => c[0] === Number(r[0])), 'the stat that changed');
  call('fixStats', { t: T, week: FW, player: p.id, clear: true });
  assert.strictEqual(call('week', { week: FW }).scores.t3.starters.filter(x => x.id === p.id)[0].a, p.a);
  assert.ok(Math.abs(U.num(LH.league.seasonDoc().results[FW].t3) - team0) < 0.011, 'back where it was');
  // (a player nobody had that week counts for no team)
  const lineups = LH.league.seasonDoc().lineups[FW], had = {}; Object.keys(lineups).forEach(t => lineups[t].forEach(e => { had[e.id] = 1; }));
  const nobody = call('players', { t: T, show: 'all' }).players.filter(x => !had[x.id])[0];
  assert.match(tryCall('fixStats', { t: T, week: FW, player: nobody.id, pts: 5 }).error, /so their points don.t count/);
  assert.match(tryCall('fixStats', { t: T, week: FW, player: p.id, pts: 'many' }).error, /Type their points/);
});
check('commissioner edits: a finished week’s lineup (that week’s score changes; this week’s lineup doesn’t)', () => {
  const bb = LH.league.load().settings.lineup.bestBall; call('settings', { t: T, changes: { 'lineup.bestBall': 'off' } });
  try {
    const s = LH.league.load().settings, wk = call('week', { week: FW }), sc = wk.scores.t4, info = (id) => LH.data.universe(s.league.season).p[id] || [];
    const lw = LH.league.seasonDoc().lineups[FW].t4.map(e => ({ id: e.id, slot: e.slot }));
    const bn = lw.filter(e => e.slot === 'BN' && lw.some(x => LH.lineup.isStarter(x.slot) && x.slot !== 'FLEX' && info(x.id)[1] === info(e.id)[1]))[0];
    assert.ok(bn, 'a bench player with a starter at their position');
    const starter = lw.filter(x => LH.lineup.isStarter(x.slot) && x.slot !== 'FLEX' && info(x.id)[1] === info(bn.id)[1])[0];
    const ptsOf = (id) => U.num((sc.starters.concat(sc.bench).filter(x => x && x.id === id)[0] || {}).a);
    const now0 = JSON.stringify(LH.league.state().rosters.t4), team0 = U.num(LH.league.seasonDoc().results[FW].t4);
    const plan = lw.map(e => ({ id: e.id, slot: e.id === bn.id ? starter.slot : e.id === starter.id ? 'BN' : e.slot }));
    call('commishLineup', { t: T, team: 't4', week: FW, roster: plan, note: 'Lineup didn’t save' });
    assert.ok(Math.abs(U.num(LH.league.seasonDoc().results[FW].t4) - (team0 + ptsOf(bn.id) - ptsOf(starter.id))) < 0.011, 'the week’s score changes');
    assert.strictEqual(JSON.stringify(LH.league.state().rosters.t4), now0, 'this week’s lineup is as it was');
    const f = call('activity', { team: 't4' }).tx.filter(t => t.type === 'fix' && t.fix.kind === 'lineup')[0];
    assert.ok(f); assert.strictEqual(f.note, 'Lineup didn’t save'); assert.ok(f.fix.moves.some(m => m[0] === bn.id && m[2] === starter.slot));
    assert.match(tryCall('commishLineup', { t: T, team: 't4', week: FW, roster: plan }).error, /Nothing changed/);
  } finally { call('settings', { t: T, changes: { 'lineup.bestBall': bb } }); }
});
check('commissioner edits: a team’s transaction count (the moves stay in Activity), undoing a pickup and a trade, the waiver order', () => {
  const c0 = call('txCounts', { t: T }).counts.t2, n0 = c0.moves + c0.trades, moves0 = call('activity', { team: 't2' }).tx.length;
  assert.match(tryCall('txCount', { t: T, team: 't2', count: 'x' }).error, /whole number/);
  assert.match(tryCall('txCount', { t: T, team: 't2', count: n0 }).error, /already their count/);
  if (c0.trades) assert.match(tryCall('txCount', { t: T, team: 't2', count: c0.trades - 1 }).error, /can.t be less/);
  call('txCount', { t: T, team: 't2', count: n0 + 2, note: 'Two moves made on paper' });
  const c1 = call('txCounts', { t: T }).counts.t2; assert.strictEqual(c1.moves + c1.trades, n0 + 2);
  const a = call('activity', { team: 't2' }).tx; assert.strictEqual(a.length, moves0 + 1, 'the moves stay; the change is added');
  assert.deepStrictEqual([a[0].fix.kind, a[0].fix.from, a[0].fix.to, a[0].note], ['count', n0, n0 + 2, 'Two moves made on paper']);
  const b = call('boot', {}); if (b.money) assert.strictEqual(b.money.teams.filter(r => r.team === 't2')[0].moves + b.money.teams.filter(r => r.team === 't2')[0].trades, n0 + 2);
  // undo t2's pickup: off the count, and the players go back
  const pick = LH.league.state().tx.filter(t => t.type === 'add' && t.team === 't2' && !t.undone).pop();
  if (pick) {
    const r = tryCall('undo', { t: T, id: pick.id, note: 'Wrong player' });
    assert.ok(r.ok || /picked up since|isn.t on/.test(r.error), r.error);
    if (r.ok) {
      assert.strictEqual(LH.moves.owner(LH.league.state(), pick.adds[0]), '');
      assert.strictEqual(call('txCounts', { t: T }).counts.t2.moves, c1.moves - 1, 'off the count');
      const u = call('activity', { team: 't2' }).tx.filter(t => t.id === pick.id)[0]; assert.ok(u && u.undone && !u.keep && u.undoNote === 'Wrong player', 'still in Activity, marked undone');
    }
  }
  // undo the trade, keeping it in both teams' counts
  const tr = LH.league.state().tx.filter(t => t.type === 'trade' && !t.undone)[0];
  if (tr) {
    const before = call('txCounts', { t: T }).counts, r2 = tryCall('undo', { t: T, id: tr.id, keep: true });
    assert.ok(r2.ok || /picked up since|isn.t on/.test(r2.error), r2.error);
    if (r2.ok) {
      assert.ok(LH.league.state().tx.filter(t => t.tradeId === tr.tradeId && t.type === 'trade').every(t => t.undone && t.keepCount));
      assert.strictEqual(call('txCounts', { t: T }).counts[tr.team].trades, before[tr.team].trades, 'still counted');
      const pg = call('activity', { page: 1 }); assert.strictEqual(pg.tx.filter(t => t.type === 'undo' && t.tradeId === tr.tradeId).length, 2, 'both sides of undoing it');
    }
  }
  // a pickup the commissioner makes for a team counts toward its transactions only if the box is checked
  const before = call('txCounts', { t: T }).counts.t2.moves, fa = call('players', { t: T, pos: 'WR' }).players.filter(x => x.status === 'free');
  call('commishMove', { t: T, team: 't2', adds: [fa[0].id], drops: [], count: true, note: 'Made for them by text' });
  assert.strictEqual(call('txCounts', { t: T }).counts.t2.moves, before + 1, 'counted');
  call('commishMove', { t: T, team: 't2', adds: [fa[1].id], drops: [] });
  assert.strictEqual(call('txCounts', { t: T }).counts.t2.moves, before + 1, 'not counted');
  const cms = call('activity', { team: 't2' }).tx.filter(t => t.type === 'commish');
  assert.ok(cms.some(t => t.counted === true && t.note === 'Made for them by text') && cms.some(t => t.counted === false), 'Activity says which one counts');
  // a league whose moves come from ESPN undoes them there
  LH.store.locked(() => { const lg = LH.league.load(); lg.settings.data.mirror = true; LH.store.put('league', lg); });
  try { assert.match(tryCall('undo', { t: T, id: 'x' }).error, /come from ESPN/); }
  finally { LH.store.locked(() => { const lg = LH.league.load(); lg.settings.data.mirror = false; LH.store.put('league', lg); }); }
  // the waiver order
  const order = LH.league.state().order.slice().reverse();
  assert.match(tryCall('waiverOrder', { t: T, order: order.slice(1) }).error, /every team once/);
  call('waiverOrder', { t: T, order, note: 'Fixed after the waiver mix-up' });
  assert.deepStrictEqual(LH.league.state().order, order);
  assert.ok(call('activity', { page: 1 }).tx.some(t => t.type === 'fix' && t.fix.kind === 'order' && t.note === 'Fixed after the waiver mix-up'));
});
check('public page: anyone can see this season’s keepers (just the list), and the page stays shut when the public page is off', () => {
  const k = call('keepers', {});
  assert.ok(k.visitor && Array.isArray(k.current) && !Object.keys(k.mine).length && !Object.keys(k.picks).length);
  call('settings', { t: T, changes: { 'league.public': false } });
  try { assert.match(tryCall('keepers', {}).error, /sign in/i); } finally { call('settings', { t: T, changes: { 'league.public': true } }); }
});
check('public page: on, anyone sees the league; off, only its name until someone signs in (or opens the TV board link)', () => {
  const open = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.ok(open.teams && !open.private && open.settings.league.public !== false, 'the public page starts on');
  assert.strictEqual(call('boardLink', { t: T }).key, '', 'a public league’s TV link needs no key');
  call('settings', { t: T, changes: { 'league.public': false } });
  try {
    const shut = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
    assert.ok(shut.private && !shut.teams && !shut.scores && !shut.rosters && !shut.standings, Object.keys(shut).join(' '));
    assert.deepStrictEqual(Object.keys(shut.settings).sort(), ['brand', 'league']);
    assert.ok(!/"teams"|"rosters"|"scores"/.test(JSON.stringify(shut)), 'nothing of the league’s in it');
    const viaPost = tryCall('boot', {}); assert.ok(viaPost.private && !viaPost.teams);
    assert.ok(call('boot', { t: T }).teams, 'signed in, it all comes back');
    assert.match(tryCall('players', {}).error, /sign in/i); assert.match(tryCall('draft', {}).error, /sign in/i);
    assert.deepStrictEqual(tryCall('logos', {}).logos, {}); assert.deepStrictEqual(LH.api.publicLogos().byName, {});
    // the TV board's link: a key that opens the snapshot and the draft, and nothing a manager does
    const key = call('boardLink', { t: T }).key; assert.match(key, /^[0-9a-f]{20}$/);
    assert.strictEqual(call('boardLink', { t: T }).key, key, 'the same link every time');
    assert.match(tryCall('boardLink', {}).error || '', /sign in|commissioner/i);
    assert.ok(JSON.parse(LH.api.doGet({ parameter: { a: 'boot', k: key } }).getContent()).teams, 'the board link opens the snapshot');
    assert.ok(call('draft', { k: key }).v != null, 'and the draft');
    assert.ok(JSON.parse(LH.api.doGet({ parameter: { a: 'boot', k: key.replace(/.$/, c => c === 'a' ? 'b' : 'a') } }).getContent()).private, 'a wrong key opens nothing');
    assert.match(tryCall('lineup', { k: key, team: 1, slots: {} }).error, /sign in/i);
  } finally { call('settings', { t: T, changes: { 'league.public': true } }); }
  assert.ok(JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()).teams, 'back on, the public page is back');
});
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
  assert.match(tryCall('keeperPick', { t: T, team: 't2', players: [roster[1]] }).error, /can’t keep them again/);
  assert.match(tryCall('keeperPick', { t: T, team: 't2', players: [roster[0], roster[2]] }).error, /at most/);
  assert.deepStrictEqual(call('keepers', { t: M2 }).picks.t2.map(p => p.id), [roster[0]]);
  // this season's keepers: each by the round he went in last year's draft (not "K"), and their fees count in Money
  const sd2 = LH.league.seasonDoc(); sd2.keepers = [{ team: 't2', player: roster[1], lastRound: 2, kept: false }, { team: 't3', player: LH.league.state().rosters.t3[0].id, lastRound: null, kept: false }]; sd2.keepersFor = LH.league.load().settings.league.season; LH.store.put('season', sd2);
  const cur = call('keepers', { t: M2 }).current, mine2 = cur.filter(x => x.team === 't2')[0].player;
  assert.strictEqual(mine2.tag, 'R2'); assert.strictEqual(mine2.fee, 40); assert.strictEqual(cur.filter(x => x.team === 't3')[0].player.tag, 'UD');
  LH.api.changed(); const money = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()).money;
  assert.strictEqual(money.teams.filter(r => r.team === 't2')[0].keeper, 40, 'the keeper fee is in Money');
});
check('season over: after the league’s last game, no adds, drops, or trades, and claims still waiting don’t go through', () => {
  const lg = LH.league.load(), s = lg.settings, real = Date.now, end = LH.league.clock(lg, real()).cal[LH.settings.lastWeek(s)].end;
  const st = LH.league.state(), mine = st.rosters.t2.map(e => e.id), owned = {};
  Object.keys(st.rosters).forEach(t => st.rosters[t].forEach(e => { owned[e.id] = 1; }));
  const free = Object.keys(LH.data.universe(s.league.season).p).map(Number).filter(id => !owned[id] && !(st.waivers || {})[id])[0];
  try {
    Date.now = () => end - 60000;
    assert.strictEqual(call('boot', { t: M2 }).closed, '', 'open until the last game is over');
    // a claim put in before the end, still waiting when the season ends
    LH.store.locked(() => { const x = LH.league.state(); x.claims.push({ id: 'cX', team: 't2', add: free, drop: mine[mine.length - 1], bid: 0, status: 'pending', at: end - 60000 }); LH.store.put('state', x); });
    Date.now = () => end + 60000;
    LH.api.changed();
    assert.match(call('boot', { t: M2 }).closed, /season is over/);
    assert.match(tryCall('add', { t: M2, team: 't2', add: free, drop: mine[mine.length - 1] }).error, /season is over/);
    assert.match(tryCall('drop', { t: M2, team: 't2', drop: mine[mine.length - 1] }).error, /season is over/);
    LH.jobs.tick();
    const c = LH.league.state().claims.filter(x => x.id === 'cX')[0];
    assert.strictEqual(c.status, 'lost'); assert.match(c.note, /season is over/);
    assert.ok(!LH.league.state().rosters.t2.some(e => e.id === free), 'nobody was added');
    // days later, with no current week: nothing is looked up for a week that doesn't exist
    Date.now = () => end + 3 * 86400000; LH.api.changed();
    assert.strictEqual(LH.league.clock(LH.league.load(), Date.now()).current, null);
    call('boot', { t: M2 }); call('players', { t: M2, show: '', pos: '', limit: 20 }); LH.jobs.tick();
    assert.ok(!LH.store.get('stats_null') && !LH.store.get('stats_undefined'), 'no stat lookups for a week that doesn’t exist');
  } finally { Date.now = real; LH.api.changed(); }
});
let year0 = 0, before = {};
check('new season: refused until the season is over; then last season’s teams stay for the preseason, keepers carry over, history saved', () => {
  assert.match(tryCall('newSeason', { t: T }).error, /isn’t over/);
  const year = year0 = LH.league.load().settings.league.season;
  before = U.clone(LH.league.state().rosters);
  const r = call('newSeason', { t: T, force: true });
  const lg = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc();
  assert.strictEqual(lg.settings.league.season, year + 1);
  assert.deepStrictEqual(Object.keys(st.rosters).sort().map(t => st.rosters[t].map(e => e.id)), Object.keys(before).sort().map(t => before[t].map(e => e.id)), 'last season’s teams stay until the draft');
  assert.strictEqual(st.lastYear, year);
  assert.strictEqual(sd.keepers.length, 1); assert.strictEqual(sd.keepers[0].team, 't2');
  assert.ok(sd.lastInfo && Object.keys(sd.lastInfo.rounds).length > 100, 'last season’s draft rounds are kept for keeper costs');
  assert.ok(LH.store.get('archive_' + year), 'last season is kept');
  assert.ok(lg.lastSeason && lg.lastSeason.points.t1 != null);
  assert.ok(!LH.store.get('draft'), 'a new draft is set up next');
  assert.match(r.message, /pick their keepers/);
});
check('preseason: no moves; keepers from last season’s team (hidden from others until picking closes); the draft places them, and its rosters replace last season’s', () => {
  LH.api.changed();
  const b = call('boot', { t: M2 });
  assert.ok(b.preseason && b.preseason.last === year0, 'the app knows it’s the preseason');
  assert.match(b.closed, /once the draft is done/);
  const mine = before.t2.map(e => e.id), owned = {};
  Object.keys(before).forEach(t => before[t].forEach(e => { owned[e.id] = 1; }));
  const free = Object.keys(LH.data.universe(year0 + 1).p).map(Number).filter(id => !owned[id])[0];
  assert.match(tryCall('add', { t: M2, team: 't2', add: free, drop: mine[0] }).error, /once the draft is done/);
  assert.match(tryCall('lineup', { t: M2, team: 't2', roster: before.t2 }).error, /once the draft is done/);
  assert.match(tryCall('trade', { t: M2, from: 't2', to: 't3', give: [mine[0]], get: [before.t3[0].id] }).error, /once the draft is done/);
  // keeper picks: open now, for this season, from last season's team (the pick made before carries over)
  const k = call('keepers', { t: M2 });
  assert.ok(k.open && k.pre, 'picking is open'); assert.strictEqual(k.next, year0 + 1); assert.strictEqual(k.from, year0);
  assert.strictEqual(k.mine.t2.length, mine.length);
  assert.deepStrictEqual(k.picks.t2.map(p => p.id), [LH.league.seasonDoc().keepers[0].player]);
  assert.match(tryCall('keeperPick', { t: M2, team: 't2', players: [mine[1]] }).error, /can’t keep them again/, 'kept last year');
  call('keeperPick', { t: M2, team: 't2', players: [mine[2]] });
  assert.deepStrictEqual(LH.league.seasonDoc().keepers.filter(x => x.team === 't2').map(x => x.player), [mine[2]]);
  // another manager doesn't see it yet (not in the picks, this season's list, or the Money page)
  const M3 = call('login', { login: 'mgr4', password: 'newpass4' }).token;
  const k3 = call('keepers', { t: M3 });
  assert.ok(!k3.picks.t2 && !k3.current.some(x => x.team === 't2'), 'hidden while picking is open');
  const kept = (bt) => (((bt.money || { teams: [] }).teams.filter(r => r.team === 't2')[0] || {}).keepers || []).length;
  LH.api.changed(); assert.strictEqual(kept(call('boot', { t: M3 })), 0, 'no keeper shows on the Money page while picks are hidden');
  // the draft is set up: the keeper is placed, and a changed pick moves with it
  call('settings', { t: T, changes: { 'draft.clock': 0 } });
  call('draftSetup', { t: T, order: Array.from({ length: 12 }, (_, i) => 't' + (i + 1)), rounds: 3 });
  // (a keeper takes the pick its cost says, or, when keepers don't cost a pick, comes with the team as an extra)
  const inDraft = (dd, id) => dd.picks.some(p => p.keeper && p.team === 't2' && p.player === id) || (dd.keepers || []).some(x => x.team === 't2' && Number(x.player) === id);
  assert.ok(inDraft(LH.store.get('draft'), mine[2]));
  call('keeperPick', { t: M2, team: 't2', players: [mine[3]] });
  let d = LH.store.get('draft');
  assert.ok(inDraft(d, mine[3]) && !inDraft(d, mine[2]), 'the draft has the new pick');
  // the draft starts: keepers are set, and everyone sees them
  call('draftControl', { t: T, action: 'start' });
  assert.match(tryCall('keeperPick', { t: M2, team: 't2', players: [mine[2]] }).error, /draft has started/);
  assert.ok(call('keepers', { t: M3 }).current.some(x => x.team === 't2'), 'everyone sees them now');
  LH.api.changed(); assert.strictEqual(kept(call('boot', { t: M3 })), 1, 'and on the Money page');
  assert.ok(LH.league.state().rosters.t2.some(e => e.id === mine[0]), 'last season’s team is still on My Team during the draft');
  const ranked = call('draftPlayers', { t: T }).ranked, uni = LH.data.universe(year0 + 1).p;
  for (let guard = 0; guard < 100; guard++) {
    d = call('draft', { t: T }).draft; if (d.status === 'done') break;
    const cur = LH.draft.current(d);
    call('draftPick', { t: T, team: cur.team, player: LH.draft.choose(d, LH.league.load().settings, cur.team, ranked, (id) => { const u = uni[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; }), asCommish: true });
  }
  const st = LH.league.state();
  assert.ok(!st.lastYear, 'the preseason is over');
  assert.ok(st.rosters.t2.length >= 3); assert.ok(st.rosters.t2.some(e => e.id === mine[3]), 'the keeper is on the new team');
  assert.ok(!st.rosters.t2.some(e => e.id === mine[0]), 'last season’s team is gone');
  LH.api.changed(); assert.ok(!call('boot', { t: M2 }).preseason);
});
check('draft rankings: ESPN’s draft order when it has one (a kicker or defense isn’t near the top)', () => {
  const list = call('draftPlayers', { t: T }).players, top = list.slice(0, 24);
  assert.ok(top.length === 24 && top.every(p => p.pos !== 'K' && p.pos !== 'DST'), top.map(p => p.pos).join(','));
});

console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
process.exit(failed ? 1 : 0);
