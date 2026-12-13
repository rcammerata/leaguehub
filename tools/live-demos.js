// Live demos: the app with the league's own server code running inside the page, so everything works (lineups,
// pickups and drops, waiver claims, trades, keepers, the draft, money, messages, and Commissioner Tools), signed in
// as the commissioner, as a manager, or as nobody (the public page). Each demo is a made-up league at a different
// time of year. ESPN's answers are recorded when the demo is built and kept in the page, so nothing is fetched or
// sent anywhere, nothing is saved, and reloading the page starts it over.
//   node tools/live-demos.js <outDir> [edition] [only,these] [--public]     ("shared" alone: just the code the demos share)
// Each demo is in its own folder, and the code they share is in <outDir>/shared/. The pictures (players and NFL logos)
// are in <outDir>/../pics.js, shared by both editions' demos: made once, kept. With --public (a demo on a website, like
// League Hub's on GitHub Pages) there's no pics.js (the app shows ESPN's pictures, as it always does), and
// <outDir>/index.html is a page to pick a demo from. The set of team logos, for editions that have one, goes in
// <outDir>/../logos/ (the logo picker's Logos tab).
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const sample = require('./sample'), { fakeDate } = require('./dev');
const PUBLIC = process.argv.indexOf('--public') > -1, ARGS = process.argv.slice(2).filter(a => a !== '--public');
const out = path.resolve(ARGS[0] || 'live-demos'), product = ARGS[1] || require('../tests/product').id;
const only = (ARGS[2] || '').split(',').filter(Boolean);
const ROOT = path.join(__dirname, '..'), HOUR = 36e5, DAY = 864e5, REAL_NOW = Date.now();
const P = require('../products/' + product + '.js');

// Who you can be: the commissioner runs the first team; the manager has the tenth
const ROLES = [{ id: 'commish', label: 'Commissioner', login: 'avery', password: 'secret123', team: 't1' },
  { id: 'manager', label: 'Manager', login: 'user9', password: 'secret9x', team: 't10' }, { id: 'visitor', label: 'Not Signed In' }];
const MGR = 9;
// The stats worth keeping from ESPN's answers: every stat a league can score, plus the ones a player's line shows
const KEEP = {};
Object.keys(JSON.parse(/SC\.STATS = (\{.*\});/.exec(fs.readFileSync(path.join(ROOT, 'core', 'scoring.js'), 'utf8'))[1]))
  .concat(JSON.parse(/D\.LINE_STATS = (\[[^\]]*\])/.exec(fs.readFileSync(path.join(ROOT, 'server', 'data.js'), 'utf8'))[1]), [214, 120, 127, 187, 210]).forEach(k => { KEEP[k] = 1; });

// ---- ESPN, recorded: every request passes through here on its way out. Player lookups are kept by season and week
// (the page answers any lookup from them); next season, before ESPN has it, is this season's answers a year later.
const KONA = /\/seasons\/(\d+)\/players\?view=kona_player_info&scoringPeriodId=(\d+)/;
const recorder = (keep) => {
  const exact = {}, kona = {};
  const rec = { exact, kona, shift: null };
  const reply = (code, text) => ({ getResponseCode: () => code, getContentText: () => text, getHeaders: () => ({}), getAllHeaders: () => ({}),
    getContent: () => [...Buffer.from(text)].map(b => (b > 127 ? b - 256 : b)), getBlob: () => ({ getContentType: () => 'application/json' }) });
  const later = (o, ms) => {
    if (Array.isArray(o)) return o.map(x => later(x, ms));
    if (!o || typeof o !== 'object') return o;
    const r = {}; Object.keys(o).forEach(k => { r[k] = k === 'date' && typeof o[k] === 'number' && o[k] > 1e12 ? o[k] + ms : later(o[k], ms); }); return r;
  };
  const slimStats = (st) => { const o = {}; Object.keys(st || {}).forEach(k => { if (keep[k] && st[k]) o[k] = Math.round(st[k] * 1000) / 1000; }); return o; };
  const slim = (x, season, week, noActual) => ({ id: x.id, fullName: x.fullName, defaultPositionId: x.defaultPositionId, proTeamId: x.proTeamId, injuryStatus: x.injuryStatus, jersey: x.jersey,
    stats: (x.stats || []).filter(s => Number(s.scoringPeriodId) === week && Number(s.seasonId) === season && (s.statSourceId === 1 || (s.statSourceId === 0 && !noActual)))
      .map(s => ({ scoringPeriodId: week, seasonId: season, statSourceId: s.statSourceId, statSplitTypeId: 1, stats: slimStats(s.stats) })) });
  rec.fetch = (url, o, real) => {
    o = o || {};
    const filter = (o.headers || {})['X-Fantasy-Filter'] || '', key = String(o.method || 'get').toLowerCase() + ' ' + url + (filter ? ' ' + filter : '');
    const sh = rec.shift, from = sh ? new RegExp('/seasons/' + sh.from + '(?=[/?])') : null;
    if (sh && /scoreboard/.test(url) && url.indexOf('dates=' + sh.from) > -1) { exact[key] = { c: 200, t: '{"events":[]}' }; return reply(200, exact[key].t); }
    const moved = !!(sh && from.test(url));
    const r = real(moved ? url.replace(from, '/seasons/' + sh.to) : url, o), code = r.getResponseCode();
    let text = r.getContentText();
    const m = KONA.exec(url);
    if (m && filter && code === 200) {
      const season = Number(m[1]), week = Number(m[2]), table = kona[season + '/' + week] = kona[season + '/' + week] || {};
      let list = JSON.parse(text);
      if (moved) list = list.map(x => Object.assign({}, x, { stats: (x.stats || []).map(s => Object.assign({}, s, { seasonId: Number(s.seasonId) === sh.to ? season : s.seasonId })) }));
      list.forEach(x => { table[x.id] = slim(x, season, week, moved); });
      return reply(200, JSON.stringify(list.map(x => table[x.id])));
    }
    if (moved && code === 200) text = JSON.stringify(later(JSON.parse(text), sh.days * DAY));
    // (big answers, like every player or the whole schedule, are saved in the league already and asked for again only
    // a day later; a request the page doesn't have fails like a lost connection, and the league uses what it saved)
    if (text.length < 150000) exact[key] = { c: code, t: text };
    return reply(code, text);
  };
  return rec;
};

// ---- What happens in each demo
const st0 = (x) => x.LH.league.state();
const bench = (x, team, n) => st0(x).rosters[team].filter(e => e.slot === 'BN')[n || 0].id;
const tryIt = (what, fn) => { try { return fn(); } catch (e) { console.log('  (' + what + ': ' + e.message + ')'); return null; } };
const setLeague = (x, ch) => x.LH.store.locked(() => { const lg = x.LH.league.load(); lg.settings = x.LH.settings.apply(lg.settings, ch); x.LH.store.put('league', lg); });
// last season's keepers, so Keepers and Money show them (each team kept someone from its roster)
const keptLastYear = (x) => x.LH.store.locked(() => {
  const lg = x.LH.league.load(), sd = x.LH.league.seasonDoc(), st = st0(x);
  sd.draftInfo = sd.draftInfo || { rounds: {}, kept: {} }; sd.draftInfo.kept = sd.draftInfo.kept || {}; sd.keepers = [];
  lg.teams.forEach((t, i) => { const e = (st.rosters[t.id] || [])[i % 3]; if (!e) return; sd.draftInfo.kept[String(e.id)] = t.id; sd.keepers.push({ team: t.id, player: e.id, lastRound: [1, 2, 3, 1, 4, null, 2, 1, 5, 3, 1, 2][i % 12], kept: false }); });
  sd.keepersFor = lg.settings.league.season; x.LH.store.put('season', sd);
});
// The weeks already played, as a real league would have them: pickups and waiver claims spread over the season (each
// swaps a bench player for someone who was a free agent then, in that week's lineup and every week's since, so no score
// changes), a stat correction the commissioner made with a note, and a season of messages on the board.
const seasonSoFar = (x) => {
  const LH = x.LH, U = LH.util, lg = LH.league.load(), s = lg.settings, season = s.league.season, now = x.g.Date.now();
  const cal = LH.week.calendar(s, LH.data.nfl(season)), cur = LH.league.clock(lg, now).current || 0, uni = LH.data.universe(season).p;
  const played = Object.keys(cal).map(Number).filter(w => w >= 2 && w < cur && cal[w - 1]).sort((a, b) => a - b);
  if (played.length < 3) return;
  // [weeks back from the last one played, team, pickup or waiver claim]
  const PLAN = [[11, 't3', 'claim'], [11, 't8', 'add'], [10, 't10', 'claim'], [10, 't5', 'add'], [9, 't2', 'claim'], [9, 't11', 'add'], [8, 't7', 'claim'], [8, 't1', 'add'],
    [7, 't4', 'claim'], [7, 't12', 'add'], [6, 't9', 'claim'], [6, 't6', 'add'], [5, 't3', 'add'], [5, 't10', 'claim'], [4, 't8', 'claim'], [4, 't2', 'add'],
    [3, 't5', 'claim'], [3, 't11', 'add'], [2, 't7', 'add'], [2, 't1', 'claim'], [1, 't12', 'claim'], [1, 't4', 'add'], [0, 't9', 'add'], [0, 't6', 'claim']];
  LH.store.locked(() => {
    const st = LH.league.state(), sd = LH.league.seasonDoc(), owned = {};
    Object.keys(st.rosters).forEach(t => st.rosters[t].forEach(e => { owned[e.id] = t; }));
    const free = Object.keys(uni).filter(id => !owned[id] && !st.waivers[id]).sort((a, b) => uni[b][3] - uni[a][3]).slice(8, 160);
    const made = [];
    PLAN.forEach(([back, team, how], i) => {
      const w = played[Math.max(0, played.length - 1 - back)], later = Object.keys(sd.lineups || {}).map(Number).filter(v => v >= w);
      // someone who sat on the bench that week and every week since, for a free agent who plays the same spot
      const benched = (id) => later.every(v => (((sd.lineups[v] || {})[team]) || []).every(e => String(e.id) !== String(id) || e.slot === 'BN'));
      const out = (st.rosters[team] || []).filter(e => e.slot === 'BN' && benched(e.id) && uni[e.id]).map(e => e.id)[i % 2];
      const pos = out && uni[out][1], add = out && free.filter(id => uni[id][1] === pos && made.indexOf(id) < 0)[i % 3];
      if (!out || !add) return;
      made.push(add);
      // claims go through with Wednesday's 3 AM waivers; pickups come later in the week
      const at = how === 'claim' ? cal[w - 1].rollover + 24 * HOUR : cal[w].first - (6 + (i * 7) % 30) * HOUR - (i * 13 % 50) * 60000;
      const entry = { id: Number(add), slot: 'BN', at, how };
      st.rosters[team] = st.rosters[team].map(e => String(e.id) === String(out) ? entry : e);
      later.forEach(v => { const l = (sd.lineups[v] || {})[team]; if (l) sd.lineups[v][team] = l.map(e => String(e.id) === String(out) ? { id: Number(add), slot: 'BN', at, how } : e); });
      delete st.waivers[add]; delete st.waivers[out];
      const fee = LH.moves.moveFee(st, s, team);
      st.tx.push(Object.assign({ id: U.id('x'), at, week: w, by: '', type: how, team, adds: [Number(add)], drops: [Number(out)], fee }, how === 'claim' ? { bid: 0 } : {}));
    });
    st.tx.sort((a, b) => a.at - b.at);
    LH.store.put('state', st); LH.store.put('season', sd);
  });
  // a stat correction, three weeks back: the commissioner changed a team's score, with a note for the league
  const fw = played[played.length - 3], fixTeam = 't6';
  tryIt('fixScore', () => {
    const had = Number(((LH.league.seasonDoc().results || {})[fw] || {})[fixTeam]);
    if (!isFinite(had)) return;
    x.call('fixScore', { t: x.T, team: fixTeam, week: fw, score: Math.round((had + 2.4) * 10) / 10, note: 'Stat correction from the NFL: a catch on Sunday was changed to a touchdown on Wednesday.' });
    LH.store.locked(() => { const st = LH.league.state(), f = st.tx.filter(t => t.type === 'fix').slice(-1)[0]; if (f) { f.at = cal[fw].rollover + 2 * 24 * HOUR + 5 * HOUR; st.tx.sort((a, b) => a.at - b.at); LH.store.put('state', st); } });
  });
  // the message board over the season (oldest first): [weeks back, team's manager, text, replies]
  const BOARD = [[12, 4, 'Draft night was a blast. Already regretting that kicker in round 12.', [[11, 'Kickers win championships. Ask me in January.']]],
    [10, 8, 'Who keeps putting in waiver claims at 2:59 AM? Asking for a friend.', [[2, 'Guilty.'], [6, 'The waiver wire never sleeps.']]],
    [8, 10, 'Bye weeks are brutal this year. Anyone have a spare tight end?', [[3, 'Depends. How much do you want one?']]],
    [6, 0, 'Reminder: entry fees are due by week 10. Venmo or check, whatever is easiest.', []],
    [5, 6, 'Halfway there and the East is stacked.', [[11, 'The West would like a word.'], [5, 'Check the standings again in three weeks.']]],
    [3, 2, 'Monday night comeback. I will be taking no questions at this time.', [[7, 'That was robbery.']]],
    [1, 9, 'Playoff race is coming down to the wire. Every point counts now.', []]];
  let readTo = 0;
  BOARD.forEach(([back, who, text, replies]) => tryIt('board', () => {
    const w = played[Math.max(0, played.length - 1 - back)], tok = (n) => n === 0 ? x.T : x.login(n);
    const at = cal[w].first - 30 * HOUR + (who * 37 % 300) * 60000, id = x.call('post', { t: tok(who), text }).id;
    const ids = replies.map(r => x.call('post', { t: tok(r[0]), reply: id, text: r[1] }).id);
    LH.store.locked(() => {
      const d = LH.store.get('msgs'), p = (d.board || []).filter(m => m.id === id)[0];
      if (!p) return;
      p.at = at; (p.replies || []).forEach(r => { const k = ids.indexOf(r.id); if (k > -1) r.at = at + (k + 1) * (40 + k * 95) * 60000; readTo = Math.max(readTo, r.at); });
      readTo = Math.max(readTo, at);
      d.board.sort((a, b) => a.at - b.at);
      LH.store.put('msgs', d);
    });
  }));
  // (everyone has read the board's older messages; this week's are new to them)
  if (readTo) LH.store.locked(() => {
    const all = LH.store.get('msgread') || {};
    Object.keys(LH.auth.doc().users || {}).forEach(uid => { all[uid] = Object.assign({ dm: {} }, all[uid], { board: Math.max((all[uid] || {}).board || 0, readTo + 1000) }); });
    LH.store.put('msgread', all);
  });
  LH.api.changed();
};
// the season so far: pickups, a waiver claim that went through, a drop, and a trade; entry fees paid; how to pay
const busySeason = (x) => {
  const { call, T, login } = x;
  // (an edition without a pickup fee of its own: $2 after each team's first two, so Money and Activity show fees)
  if (!(P.defaults || {})['money.moveFee']) setLeague(x, { 'money.moveFee': 2, 'money.freeMoves': 2 });
  seasonSoFar(x);
  call('settings', { t: T, changes: { 'trades.review': 'none' } });
  const free = call('players', { t: T, show: '', pos: 'WR', limit: 12 }).players.filter(p => p.status === 'free');
  let dropped = 0;
  tryIt('add', () => { dropped = bench(x, 't3'); call('add', { t: login(2), team: 't3', add: free[0].id, drop: dropped }); });
  tryIt('add', () => call('add', { t: login(5), team: 't6', add: free[1].id, drop: bench(x, 't6') }));
  tryIt('claim', () => { call('claim', { t: login(6), team: 't7', add: dropped, drop: bench(x, 't7'), bid: 0 }); x.LH.store.locked(() => { const st = st0(x); if (st.waivers[dropped]) st.waivers[dropped].until = x.g.Date.now() - 1000; x.LH.store.put('state', st); }); call('waiversNow', { t: x.T }); });
  // (someone whose game hasn't started)
  tryIt('drop', () => { if (!st0(x).rosters.t9.filter(e => e.slot === 'BN').some(e => { try { call('drop', { t: login(8), team: 't9', drop: e.id }); return true; } catch (err) { return false; } })) throw new Error('nobody on the bench could be dropped'); });
  tryIt('trade', () => { const tr = call('trade', { t: login(3), from: 't4', to: 't5', give: [bench(x, 't4')], get: [bench(x, 't5')] }).trade; call('tradeRespond', { t: login(4), team: 't5', id: tr.id, accept: true }); });
  // money: most teams have paid their entry fee, and the league takes Venmo or a check
  tryIt('payments', () => ['t1', 't2', 't3', 't4', 't5', 't7', 't8', 't9', 't11'].forEach(t => call('payment', { t: T, team: t, amount: x.entry(), method: 'Venmo', note: 'Entry fee' })));
  setLeague(x, { 'money.payOptions': true });
  tryIt('payOptions', () => call('payOptions', { t: T, options: [{ title: 'Venmo', detail: '@demo-league-commish', note: 'Put your team name in the note.' }, { title: 'Check', detail: 'Made out to the commissioner', note: 'Hand it over at the draft.' }] }));
  tryIt('payPref', () => { const o = call('payInfo', { t: T }).options[0]; call('payPref', { t: login(1), team: 't2', option: o.id, detail: '@touchdown-turtles' }); call('payPref', { t: login(4), team: 't5', option: o.id, detail: '@fourth-and-long' }); });
};
// waiting for the manager: a trade offer, a message, and a claim of their own for Wednesday's waivers
const forManager = (x) => {
  const { call, login } = x;
  tryIt('offer', () => call('trade', { t: login(3), from: 't4', to: 't10', give: [bench(x, 't4', 1)], get: [bench(x, 't10')], note: 'Need a running back for the stretch run. Interested?' }));
  tryIt('dm', () => call('post', { t: login(6), to: 't10', text: 'Nice win last week. Any interest in moving your backup tight end?' }));
  // (dropping someone whose game hasn't started yet)
  tryIt('claim', () => {
    const p = call('players', { t: login(MGR), show: '', pos: '', limit: 80 }).players.filter(q => q.status === 'waivers')[0];
    const outs = st0(x).rosters.t10.filter(e => e.slot === 'BN').map(e => e.id);
    if (!p) console.log('  (no one on waivers for the manager to claim)');
    else if (!outs.some(d => { try { call('claim', { t: login(MGR), team: 't10', add: p.id, drop: d, bid: 0 }); return true; } catch (e) { return false; } })) console.log('  (the manager’s claim didn’t go in)');
  });
};
// the season ends: the league was made during its last week (week 13, before Thursday's game), and now it's over
// (every week has its final scores, the champion is crowned, and the season is in League History). By itself: the
// morning after the last week rolls over, while This Week still says Season Over; at: a later day (the Offseason).
const LAST_WEEK = Date.UTC(2026, 11, 3, 16, 0), OFFSEASON = Date.UTC(2027, 1, 16, 17, 0);
const finish = (x, at) => {
  const s = x.LH.league.load().settings, c = x.LH.week.calendar(s, x.LH.data.nfl(s.league.season))[x.LH.settings.lastWeek(s)];
  x.at(at || (c ? c.rollover + 2 * HOUR : REAL_NOW)); x.relogin(); tryIt('jobs', () => x.LH.jobs.tick()); x.LH.api.changed();
};
// next season, in late August: last season's rosters until the draft, keepers to pick, the draft set for tonight
const nextSeason = (x, picked) => {
  x.at(Date.UTC(2027, 7, 26, 22, 35));
  x.rec.shift = { from: 2027, to: 2026, days: 364 };
  // (sign-ins from last season have run out by August)
  x.relogin();
  const mine = { t1: 1, t10: 1 };
  // (most teams picked their keepers before the season rolled over; the commissioner's and the manager's teams haven't yet)
  // (a team can't keep last year's keeper again: the next player on its roster, then)
  x.LH.league.load().teams.forEach((t, i) => {
    if (!picked && mine[t.id]) return;
    const r = st0(x).rosters[t.id].map(e => e.id);
    if (!r.slice(0, 6).some((_, j) => { try { x.call('keeperPick', { t: x.T, team: t.id, players: [r[(i + 1 + j) % r.length]] }); return true; } catch (e) { return false; } })) console.log('  (no keeper for ' + t.id + ')');
  });
  x.call('newSeason', { t: x.T, force: true });
  setLeague(x, { 'schedule.regularWeeks': (P.defaults || {})['schedule.regularWeeks'] || 14, 'draft.when': Date.UTC(2027, 7, 26, 23, 0), 'draft.clock': 90 });
  tryIt('draftSetup', () => x.call('draftSetup', { t: x.T }));
};

// [id, title, what it shows, settings while the sample league is made, what happens after]
const SCENARIOS = [
  ['season', 'Mid-Season', 'A regular-season week: set your lineup, add and drop, put in waiver claims, make and answer trades, message the league, and check the money. A trade offer and a message are waiting for the manager.',
    { 'schedule.regularWeeks': 15 }, (x) => { keptLastYear(x); busySeason(x); forManager(x); }],
  ['playoffs', 'The Playoffs', 'The first round of the playoffs: the bracket, matchups that open from it, and the bench counting (your best possible lineup is used).',
    { 'schedule.regularWeeks': 13, 'lineup.bestBall': 'playoffs' }, (x) => { keptLastYear(x); busySeason(x); }],
  ['over', 'Season Over', 'After the league’s last game: the champion, the final standings and money, and nothing left to add, drop, or trade.',
    { 'schedule.regularWeeks': 10 }, (x) => { keptLastYear(x); busySeason(x); finish(x); }, { madeAt: LAST_WEEK }],
  ['offseason', 'The Offseason', 'Two months after the season: This Week still shows the champion and the Total Points winners, and the final standings, money, and history stay until the next season starts.',
    { 'schedule.regularWeeks': 10 }, (x) => { keptLastYear(x); busySeason(x); finish(x, OFFSEASON); }, { madeAt: LAST_WEEK }],
  ['preseason', 'The Preseason', 'Next season, half an hour before the draft: the Preseason page, keepers to pick (your team from last season until the draft), the draft order, and the button to join the draft.',
    { 'schedule.regularWeeks': 10 }, (x) => { keptLastYear(x); busySeason(x); finish(x); nextSeason(x, false); }, { madeAt: LAST_WEEK }],
  ['draft', 'Draft Day', 'The draft is on: search and pick when you’re up, queue players, and watch the board. The other teams pick on their own after a few seconds.',
    { 'schedule.regularWeeks': 10 }, (x) => {
      keptLastYear(x); busySeason(x); finish(x); nextSeason(x, true);
      const start = Date.UTC(2027, 7, 26, 23, 0);
      x.at(start); x.call('draftControl', { t: x.T, action: 'start' });
      const ranked = x.call('draftPlayers', { t: x.T }).ranked, uni = x.LH.data.universe(2027).p, info = (id) => { const u = uni[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; };
      // the first round and a half, about 40 seconds a pick
      for (let i = 0; i < 18; i++) {
        x.at(start + (i + 1) * 40000);
        const d = x.call('draft', { t: x.T }).draft, cur = x.LH.draft.current(d);
        if (!cur || cur.team === 't1' || cur.team === 't10') { if (cur && i > 12) break; }
        if (!cur) break;
        x.call('draftPick', { t: x.T, team: cur.team, player: x.LH.draft.choose(d, x.LH.league.load().settings, cur.team, ranked, info), asCommish: true });
      }
    }, { quickDraft: true, madeAt: LAST_WEEK }],
  ['espn', 'Playing on ESPN', 'The league keeps playing on ESPN, and this is its home page: money, keepers, league history, and everything ESPN doesn’t do. Nobody else signs in here.',
    { 'schedule.regularWeeks': 15 }, (x) => { keptLastYear(x); busySeason(x); setLeague(x, { 'league.mode': 'espn' }); }, { espn: true, only: 'leaguehub' }],
  // (the same league on ESPN in the playoffs, and after its last game)
  ['espn-playoffs', 'The Playoffs on ESPN', 'A league that plays on ESPN, in the first round of the playoffs: the bracket and matchups on its home page.',
    { 'schedule.regularWeeks': 13, 'lineup.bestBall': 'playoffs' }, (x) => { keptLastYear(x); busySeason(x); setLeague(x, { 'league.mode': 'espn' }); }, { espn: true, only: 'leaguehub' }],
  ['espn-over', 'Season Over on ESPN', 'A league that plays on ESPN, after its last game: the champion, the final standings, and the money.',
    { 'schedule.regularWeeks': 10 }, (x) => { keptLastYear(x); busySeason(x); finish(x); setLeague(x, { 'league.mode': 'espn' }); }, { espn: true, only: 'leaguehub', madeAt: LAST_WEEK }],
  ['espn-offseason', 'The Offseason on ESPN', 'A league that plays on ESPN, two months after its last game: the champion, the Total Points winners, the final standings, and the money.',
    { 'schedule.regularWeeks': 10 }, (x) => { keptLastYear(x); busySeason(x); finish(x, OFFSEASON); setLeague(x, { 'league.mode': 'espn' }); }, { espn: true, only: 'leaguehub', madeAt: LAST_WEEK }]
];

// The page to pick a demo from, on a website (--public): who you are, then the time of year
const chooser = (list) => {
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const espn = (id) => !!((SCENARIOS.filter(x => x[0] === id)[0] || [])[5] || {}).espn;
  return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">\n' +
    '<title>' + esc(P.name) + ' Demo</title><link rel="icon" href="shared/favicon.svg">\n<style>\n' +
    ':root{--bg:#0f1419;--panel:#18202a;--line:#2a3542;--text:#eef2f5;--muted:#9fb0c0;--accent:' + P.color + ';color-scheme:dark}\n' +
    '@media (prefers-color-scheme:light){:root{--bg:#f4f6f9;--panel:#fff;--line:#dde3ea;--text:#17202a;--muted:#5b6b7b;color-scheme:light}}\n' +
    '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}\n' +
    'main{max-width:760px;margin:0 auto;padding:28px 16px 48px}a{color:var(--accent)}.top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:28px;font-weight:600}\n' +
    '.top a{text-decoration:none}h1{font-size:2.1rem;line-height:1.15;margin:0 0 10px}h2{font-size:1.05rem;margin:30px 0 10px}p{margin:0 0 12px;color:var(--muted)}\n' +
    '.roles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.role{border:2px solid var(--line);background:var(--panel);color:var(--text);border-radius:14px;padding:12px;text-align:left;font:inherit;cursor:pointer}\n' +
    '.role b{display:block;margin-bottom:2px}.role span{font-size:13px;color:var(--muted)}.role[aria-pressed="true"]{border-color:var(--accent)}\n' +
    '.cards{display:grid;gap:10px}.card{display:block;border:1px solid var(--line);background:var(--panel);border-radius:14px;padding:14px 16px;text-decoration:none;color:var(--text)}\n' +
    '.card:hover{border-color:var(--accent)}.card b{display:block;font-size:1.05rem;margin-bottom:2px}.card span{color:var(--muted);font-size:14px}.card em{display:block;font-style:normal;font-size:13px;color:var(--muted);margin-top:4px}\n' +
    'footer{margin-top:34px;font-size:14px;color:var(--muted)}@media (max-width:560px){.roles{grid-template-columns:1fr}h1{font-size:1.7rem}}\n' +
    '</style></head><body><main>\n<div class="top"><a href="../">&larr; ' + esc(P.name) + '</a><a href="https://github.com/' + esc(((P.source || {}).repo) || '') + '">GitHub</a></div>\n' +
    '<h1>Try ' + esc(P.name) + '</h1>\n<p>A made-up league with real NFL players and real games, part way through a season of pickups, trades, messages, and money. ' +
    'Everything works: set lineups, add and drop, put in waiver claims, trade, draft, and use Commissioner Tools. Nothing is saved, and Start Over puts the league back.</p>\n' +
    '<h2>Who Are You?</h2>\n<div class="roles">' + [['commish', 'Commissioner', 'Runs the league: settings, money, and every fix'], ['manager', 'Manager', 'Has a team: lineups, pickups, trades, and messages'], ['visitor', 'Not Signed In', 'What anyone with the league’s link sees']]
      .map((r, i) => '<button type="button" class="role" data-as="' + r[0] + '" aria-pressed="' + (i === 0) + '"><b>' + r[1] + '</b><span>' + r[2] + '</span></button>').join('') + '</div>\n' +
    '<h2>Pick a Time of Year</h2>\n<div class="cards">' + list.map(x => '<a class="card" data-id="' + esc(x[0]) + '"' + (espn(x[0]) ? ' data-espn="1"' : '') + ' href="' + esc(x[0]) + '/?as=commish"><b>' + esc(x[1]) + '</b><span>' + esc(x[2]) + '</span>' +
      (espn(x[0]) ? '<em>On ESPN, managers use ESPN, so this one opens as the commissioner or not signed in</em>' : '') + '</a>').join('') + '</div>\n' +
    '<footer>Each demo starts over when it’s opened again. ' + esc(P.name) + ' is free: <a href="../#setup">set up your own league</a>.</footer>\n</main>\n' +
    '<script>(function(){var as="commish";function links(){document.querySelectorAll(".card").forEach(function(a){var r=as;if(a.getAttribute("data-espn")&&r==="manager")r="commish";a.href=a.getAttribute("data-id")+"/?as="+r;});}\n' +
    'document.querySelectorAll(".role").forEach(function(b){b.onclick=function(){as=b.getAttribute("data-as");document.querySelectorAll(".role").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});links();};});links();})();</script>\n</body></html>\n';
};
// Everything the app asks for while someone looks around, asked once here, so any ESPN request it needs is recorded
const warm = (x, tokens) => {
  const ask = (a, body) => { try { return x.call(a, body); } catch (e) { return null; } };
  tokens.forEach(t => {
    const who = t ? { t } : {};
    ['boot', 'me', 'msgs', 'keepers', 'draft', 'draftPlayers', 'logos', 'payInfo', 'users', 'status'].forEach(a => ask(a, who));
    ask('activity', Object.assign({ page: 1 }, who));
    ['', 'QB', 'RB', 'WR', 'TE', 'K', 'DST'].forEach(pos => ['', 'all'].forEach(show => ask('players', Object.assign({ show, pos, q: '', limit: 80 }, who))));
  });
  const lg = x.LH.league.load(), s = lg.settings, first = s.schedule.startWeek || 1, last = x.LH.settings.lastWeek(s);
  for (let w = first; w <= last; w++) ask('week', { t: x.T, week: w });
};

// A player's season so far and injury report, which the app asks ESPN for itself (here they're kept in the page)
const curl = (url, headers) => {
  const args = ['-sS', '-m', '60'];
  Object.entries(headers || {}).forEach(([k, v]) => args.push('-H', k + ': ' + v));
  args.push(url);
  return JSON.parse(execFileSync('curl', args, { maxBuffer: 1e9 }).toString());
};
const extrasCache = {};
const playerExtras = (season, ids, injured, keep) => {
  const key = season + ':' + ids.length;
  if (extrasCache[key]) return extrasCache[key];
  const lines = {}, inj = {};
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200).map(Number);
    const filter = { filterIds: { value: chunk }, filterStatsForSourceIds: { value: [0] }, filterStatsForSplitTypeIds: { value: [0] }, filterStatsForExternalIds: { value: [season] } };
    try {
      curl('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + season + '/players?view=kona_player_info', { 'X-Fantasy-Filter': JSON.stringify(filter), Accept: 'application/json' }).forEach(x => {
        const st = (x.stats || []).filter(z => Number(z.statSourceId) === 0 && Number(z.statSplitTypeId) === 0 && Number(z.seasonId) === season)[0];
        if (!st || !st.stats) return;
        const o = {}; Object.keys(st.stats).forEach(k => { if ((keep[k] || k === '210') && st.stats[k]) o[k] = Math.round(st.stats[k] * 1000) / 1000; });
        lines[x.id] = o;
      });
    } catch (e) { console.log('  (season lines: ' + e.message.split('\n')[0] + ')'); }
  }
  injured.forEach(id => {
    try {
      const d = curl('https://site.api.espn.com/apis/common/v3/sports/football/nfl/athletes/' + Number(id)), i = d && d.athlete && (d.athlete.injuries || [])[0], x = (i && i.details) || {};
      if (i && i.status && i.status !== 'Active') inj[id] = { status: i.status, type: x.type && x.type !== 'Not Specified' ? x.type : '', back: x.returnDate || '' };
    } catch (e) {}
  });
  return (extrasCache[key] = { lines, inj });
};

// The code every demo of an edition shares: the server (its own copy of the engine, apart from the app's), the
// app, and the page's part. The edition's real league history and web address stay out.
const strip = (code) => {
  const hist = JSON.stringify(P.history || []);
  let c = code.split('"history":' + hist).join('"history":[]');
  if (P.appUrl) c = c.split(JSON.stringify(P.appUrl)).join('""');
  return c;
};
const shared = () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-live-'));
  execFileSync('node', [path.join(ROOT, 'build.js'), product, tmp], { env: Object.assign({}, process.env, { LH_DEMO: '1' }), stdio: 'ignore' });
  const dir = path.join(out, 'shared');
  fs.mkdirSync(dir, { recursive: true });
  let server = strip(fs.readFileSync(path.join(tmp, 'server.js'), 'utf8'));
  const n = server.split("typeof globalThis !== 'undefined' ? globalThis : this").length - 1;
  server = 'window.LH_SRV = window.LH_SRV || {};\n' + server.split("typeof globalThis !== 'undefined' ? globalThis : this").join('window.LH_SRV');
  if (n < 20) throw new Error('The server code changed shape (' + n + ' parts found).');
  fs.writeFileSync(path.join(dir, 'engine.js'), '// The league\'s server code, running in the page (its own copy of the engine, on window.LH_SRV)\n' + server);
  fs.writeFileSync(path.join(dir, 'app.js'), strip(fs.readFileSync(path.join(tmp, 'web', 'app.js'), 'utf8')));
  ['app.css', 'favicon.svg', 'apple-touch-icon.png'].forEach(f => { if (fs.existsSync(path.join(tmp, 'web', f))) fs.copyFileSync(path.join(tmp, 'web', f), path.join(dir, f)); });
  fs.copyFileSync(path.join(__dirname, 'live', 'gas.js'), path.join(dir, 'gas.js'));
  fs.copyFileSync(path.join(__dirname, 'live', 'page.js'), path.join(dir, 'live.js'));
  const html = fs.readFileSync(path.join(tmp, 'web', 'index.html'), 'utf8');
  fs.rmSync(tmp, { recursive: true, force: true });
  return html;
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const shell = shared();
  // (only the code the demos share, after a change to the app: their leagues stay as they were made)
  if (only.length === 1 && only[0] === 'shared') { console.log('shared code made in ' + path.join(out, 'shared')); process.exit(0); }
  const made = [], everyone = {};
  let port = 8860 + (product === 'leaguehub' ? 20 : 0);
  for (const [id, title, note, settings, setup, opts0] of SCENARIOS) {
    const opts = opts0 || {};
    if (only.length && only.indexOf(id) < 0) continue;
    if (opts.only && opts.only !== product) continue;
    const t0 = Date.now();
    const rec = recorder(KEEP);
    const sm = await sample({ product, port: port++, editionDefaults: product !== 'leaguehub', settings, now: opts.madeAt, gas: { fetch: rec.fetch } });
    const { s, LH, call, T, tokens } = sm, g = s.g;
    // (no edition history or web address in a made-up league)
    LH.PRODUCT.history = []; LH.PRODUCT.appUrl = '';
    const login = (n) => tokens['t' + (n + 1)] || (tokens['t' + (n + 1)] = call('login', { login: 'user' + n, password: 'secret' + n + 'x' }).token);
    const x = { LH, call, T, login, g, rec, at: (ms) => { g.Date = fakeDate(ms); }, entry: () => LH.league.load().settings.money.entry };
    x.relogin = () => { Object.keys(tokens).forEach(k => { delete tokens[k]; }); x.T = tokens.t1 = call('login', { login: 'avery', password: 'secret123' }).token; };
    // (the weeks already played were finalized while the sample league was made)
    tryIt('jobs', () => LH.jobs.tick());
    try { setup(x); } catch (e) { console.log(id + ': ' + (e.stack || e.message)); }
    LH.api.changed();
    // fresh sign-ins (the commissioner's, the manager's), then every page once as each of them and as a visitor
    const tok = [call('login', { login: 'avery', password: 'secret123' }).token].concat(opts.espn ? [] : [call('login', { login: 'user' + MGR, password: 'secret' + MGR + 'x' }).token], ['']);
    warm(x, tok);
    // every player's numbers for this week (the Players page can list anyone)
    const lg = LH.league.load(), season = lg.settings.league.season, clk = LH.league.clock(lg, g.Date.now()), wk = clk.current || lg.settings.schedule.startWeek || 1;
    const uni = LH.data.universe(season).p, ids = Object.keys(uni);
    tryIt('lookup', () => LH.data.lookup(season, wk, ids, null));
    // the player card's season line and injury report (last season's in the preseason, as ESPN would have them)
    const table = rec.kona[season + '/' + wk] || {}, injured = ids.filter(i => table[i] && table[i].injuryStatus && !/^(ACTIVE|NORMAL)$/.test(table[i].injuryStatus));
    const ex = rec.shift ? { lines: {}, inj: {} } : playerExtras(season, ids.filter(i => (table[i] || {}).stats && table[i].stats.length), injured, KEEP);
    // who needs a picture: everyone on a roster, everyone the Players page lists first, and the draft's top 300
    const st = LH.league.state();
    Object.keys(st.rosters).forEach(t => st.rosters[t].forEach(e => { everyone[e.id] = 1; }));
    ids.sort((a, b) => uni[b][3] - uni[a][3]).slice(0, 300).forEach(i => { everyone[i] = 1; });
    tryIt('ranked', () => (x.call('draftPlayers', { t: x.T }).ranked || []).slice(0, 300).forEach(i => { everyone[i] = 1; }));
    // the league, as it is now: its spreadsheet and properties (the cache keeps only what isn't a copy of them)
    const cache = {}; Object.keys(g.__.cache).forEach(k => { if (!/^LHD_/.test(k)) cache[k] = g.__.cache[k]; });
    const live = { key: id, title, start: g.Date.now(), roles: opts.espn ? [ROLES[0], ROLES[2]] : ROLES, quickDraft: !!opts.quickDraft, awayMs: 3000,
      home: PUBLIC ? '../' : '', logoBase: P.logoBase ? '../../logos/' : '',
      state: { props: g.__.props, sheets: g.__.sheets, cache, net: { exact: rec.exact, kona: rec.kona } }, lines: ex.lines, inj: ex.inj };
    s.server.close();
    const dir = path.join(out, id);
    fs.mkdirSync(dir, { recursive: true });
    // (the page's clock starts at the moment the demo was made, then runs: before anything else on the page)
    const clock = '(function () { var Real = Date, off = ' + live.start + ' - Real.now();\n' +
      '  function D() { var a = Array.prototype.slice.call(arguments); if (!(this instanceof D)) return new Real(Real.now() + off).toString(); return a.length ? new (Function.prototype.bind.apply(Real, [null].concat(a)))() : new Real(Real.now() + off); }\n' +
      '  D.now = function () { return Real.now() + off; }; D.UTC = Real.UTC; D.parse = Real.parse; D.prototype = Real.prototype; Object.setPrototypeOf(D, Real); window.Date = D; })();\n';
    fs.writeFileSync(path.join(dir, 'state.js'), '// ' + title + ': a made-up league (built ' + new Date().toISOString().slice(0, 10) + ')\n' + clock +
      'window.LH_DEMO = { key: ' + JSON.stringify(id) + ' };\nwindow.LH_LIVE = ' + JSON.stringify(live) + ';\n');
    let html = shell.replace(/\s*<link rel="manifest"[^>]*>/, '').replace(/<title>[^<]*<\/title>/, '<title>Demo: ' + title + '</title>')
      .replace('href="favicon.svg"', 'href="../shared/favicon.svg"').replace('href="apple-touch-icon.png"', 'href="../shared/apple-touch-icon.png"')
      .replace(/href="app\.css[^"]*"/, 'href="../shared/app.css"')
      .replace(/<script src="app\.js[^"]*"><\/script>/, '<script src="../shared/gas.js"></script>\n' + (PUBLIC ? '' : '<script src="../../pics.js"></script>\n') + '<script src="state.js"></script>\n<script src="../shared/engine.js"></script>\n<script src="../shared/app.js"></script>\n<script src="../shared/live.js"></script>');
    if (!/<meta name="robots"/.test(html)) html = html.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"');
    fs.writeFileSync(path.join(dir, 'index.html'), html);
    made.push([id, title, note]);
    console.log('made ' + id + ' in ' + Math.round((Date.now() - t0) / 1000) + 's (' + Math.round(fs.statSync(path.join(dir, 'state.js')).size / 1024) + ' KB)');
  }
  // (with the players from demos made earlier, when only some are made again)
  const had = fs.existsSync(path.join(out, 'players.json')) ? JSON.parse(fs.readFileSync(path.join(out, 'players.json'), 'utf8')) : [];
  had.forEach(id => { everyone[id] = 1; });
  fs.writeFileSync(path.join(out, 'players.json'), JSON.stringify(Object.keys(everyone).map(Number)));
  // the list of this edition's demos
  const list = []; SCENARIOS.forEach(x => { if (fs.existsSync(path.join(out, x[0], 'index.html')) && (!x[5] || !x[5].only || x[5].only === product)) list.push(x); });
  fs.writeFileSync(path.join(out, 'demos.json'), JSON.stringify(list.map(x => ({ id: x[0], title: x[1], note: x[2] }))));
  // the set of team logos next to the demos (what the Logos tab needs: the list and the small ones)
  const logos = [path.join(ROOT, 'logos'), path.join(ROOT, 'docs', 'logos')].filter(d => fs.existsSync(path.join(d, 'logos.json')))[0];
  if (P.logoBase && logos && path.resolve(logos) !== path.resolve(out, '..', 'logos')) { const to = path.join(out, '..', 'logos'); fs.mkdirSync(to, { recursive: true }); fs.copyFileSync(path.join(logos, 'logos.json'), path.join(to, 'logos.json')); fs.cpSync(path.join(logos, 'small'), path.join(to, 'small'), { recursive: true }); }
  if (PUBLIC) fs.writeFileSync(path.join(out, 'index.html'), chooser(list));
  console.log('demos saved to ' + out);
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
