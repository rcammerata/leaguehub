// The ESPN import and the trial-run mirror, against a made-up private ESPN league (the real one needs cookies).
// Everything else (ESPN's player data, the NFL schedule) is fetched for real.
//   node tests/espn_test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { loadServer, makeGas } = require('./gas');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-espn-'));
execFileSync('node', [path.join(__dirname, '..', 'build.js'), require('./product').id, out]);
let fake = null, sawCookie = '', espnTx = [], boxScores = false;
const real = makeGas().UrlFetchApp.fetch;
const fetch = (url, o) => {
  if (/mystique-api\.fantasy\.espn\.com\/apis\/v1\/domains\/lm\/images\/abc/.test(url)) {
    // (a 32 by 32 picture: a 1 by 1 one is a blank, which isn't kept)
    const png = Buffer.from('89504e470d0a1a0a0000000d4948445200000020000000200806000000737a7af40000002f4944415478daedce210100000803301a9191d44888713331bfead94b2a01010101010101010101010101018174e001c5389897ea4d67c20000000049454e44ae426082', 'hex');
    const ok = /espn_s2=/.test(((o || {}).headers || {}).Cookie || '');
    return { getResponseCode: () => ok ? 200 : 401, getContentText: () => '', getHeaders: () => ({ 'Content-Type': 'image/png' }), getContent: () => [...png].map(b => (b > 127 ? b - 256 : b)), getBlob: () => ({ getContentType: () => 'image/png' }) };
  }
  // past seasons: 2017 from ESPN's league history (a list), 2025 the usual way
  const past = /leagueHistory\/777\?seasonId=(\d+)/.exec(url) || (/seasons\/(\d+)\/segments\/0\/leagues\/777\?view=mTeam$/.exec(url));
  if (past && Number(past[1]) < season) {
    const yr = Number(past[1]), body = { members: [{ id: '{A}', firstName: 'Pat', lastName: 'Smith' }, { id: '{B}', firstName: 'Lee', lastName: 'Jones' }, { id: '{C}', firstName: 'Kim', lastName: 'Park' }],
      teams: [1, 2, 3, 4].map(i => ({ id: i, location: 'Old', nickname: 'Team ' + i + ' ' + yr, owners: [['{A}', '{B}', '{C}', '{A}'][i - 1]], rankCalculatedFinal: [2, 1, 3, 4][i - 1], record: { overall: { pointsFor: [1500, 1400, 1650, 1200][i - 1] } } })) };
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(yr < 2018 ? [body] : body) };
  }
  if (/\/leagues\/777\b/.test(url)) {
    sawCookie = ((o || {}).headers || {}).Cookie || '';
    if (!sawCookie) return { getResponseCode: () => 401, getContentText: () => '{}' };
    // the draft: this season's (two keepers) and last season's (where those two went)
    // earlier moves: the ones the filter asks for
    if (/view=mTransactions2/.test(url)) {
      const want = ((JSON.parse(((o || {}).headers || {})['x-fantasy-filter'] || '{}').transactions || {}).filterType || {}).value || [];
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ transactions: espnTx.filter(x => want.indexOf(x.type) > -1) }) };
    }
    // a week's box scores: each team's lineup that week, with ESPN's own points (the QB has them all)
    if (/view=mBoxscore/.test(url) && boxScores) {
      const w = Number((/scoringPeriodId=(\d+)/.exec(url) || [])[1]);
      const side = (x) => x && { teamId: x.teamId, totalPoints: x.totalPoints, rosterForCurrentScoringPeriod: { entries: teams[x.teamId - 1].roster.entries.map((e, i) => Object.assign({}, e, { playerPoolEntry: { appliedStatTotal: i === 0 ? x.totalPoints : 0 } })) } };
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ schedule: fake.schedule.filter(m => m.matchupPeriodId === w).map(m => ({ matchupPeriodId: w, home: side(m.home), away: side(m.away) })) }) };
    }
    if (/view=mDraftDetail/.test(url)) { const yr = Number((/seasons\/(\d+)/.exec(url) || [])[1]); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ draftDetail: { picks: yr === season ? draftNow() : draftLast() } }) }; }
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify(fake) };
  }
  return real(url, o);
};
const g = loadServer(fs.readFileSync(path.join(out, 'server.js'), 'utf8'), { fetch });
const LH = g.LH, U = LH.util;
let failed = 0;
const check = (label, fn) => { try { fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const call = (a, body) => { const r = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent()); if (!r.ok) { throw new Error(r.error); } return r; };

const T = call('setup', { code: LH.setup.code(), name: 'Pat Commish', username: 'pat', password: 'secret123', teams: 10, mode: 'standalone' }).token;
const season = LH.league.load().settings.league.season;
const uni = LH.data.universe(season).p;
// 12 ESPN teams with 11 real players each (1 QB, 2 RB, 2 WR, 1 TE, 1 FLEX, 1 D/ST, 1 K, 2 bench)
const byPos = {}; Object.keys(uni).sort((a, b) => (uni[b][3] || 0) - (uni[a][3] || 0)).forEach(id => { (byPos[uni[id][1]] = byPos[uni[id][1]] || []).push(Number(id)); });
const take = (pos) => byPos[pos].shift();
const SLOT = { QB: 0, RB: 2, WR: 4, TE: 6, FLEX: 23, DST: 16, K: 17, BN: 20 };
const SWID = '{ABCDEF12-3456-7890-ABCD-EF1234567890}';
const teams = Array.from({ length: 12 }, (_, i) => {
  const e = [['QB', 'QB'], ['RB', 'RB'], ['RB', 'RB'], ['WR', 'WR'], ['WR', 'WR'], ['TE', 'TE'], ['WR', 'FLEX'], ['DST', 'DST'], ['K', 'K'], ['RB', 'BN'], ['QB', 'BN']]
    .map(([pos, slot]) => ({ playerId: take(pos), lineupSlotId: SLOT[slot], acquisitionDate: 1756000000000 }));
  return { id: i + 1, name: 'ESPN Team ' + (i + 1), abbrev: 'E' + (i + 1), divisionId: i < 6 ? 0 : 1, owners: [i === 4 ? SWID : '{OWNER-' + i + '}'], roster: { entries: e }, logo: i === 0 ? 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/abc' : undefined };
});
const schedule = []; for (let w = 1; w <= 14; w++) for (let k = 0; k < 6; k++) schedule.push({ matchupPeriodId: w, home: { teamId: k + 1, totalPoints: 100 + k + w / 10 }, away: { teamId: 12 - k, totalPoints: 90 + k }, winner: w < 12 ? 'HOME' : 'UNDECIDED' });
fake = {
  status: { currentMatchupPeriod: 12, previousSeasons: [2017, 2025] },
  settings: { name: 'Sample League', rosterSettings: { lineupSlotCounts: { 0: 1, 2: 2, 4: 2, 6: 1, 23: 1, 16: 1, 17: 1, 20: 2 }, positionLimits: {} },
    scoringSettings: { scoringItems: [{ statId: 4, points: 4 }, { statId: 8, points: 1 }, { statId: 20, points: -2 }, { statId: 24, points: 0.1 }, { statId: 25, points: 6 }, { statId: 42, points: 0.1 }, { statId: 43, points: 6 }, { statId: 53, points: 1, pointsOverrides: { 6: 1.5 } }, { statId: 99, points: 0, pointsOverrides: { 16: 2 } }, { statId: 95, points: 0, pointsOverrides: { 16: 2 } }, { statId: 128, points: 0, pointsOverrides: { 16: 12 } }] },
    scheduleSettings: { matchupPeriodCount: 14, playoffTeamCount: 6, playoffMatchupPeriodLength: 1, divisions: [{ id: 0, name: 'East' }, { id: 1, name: 'West' }] },
    acquisitionSettings: { waiverHours: 24, isUsingAcquisitionBudget: false }, tradeSettings: { vetoVotesRequired: 0 }, draftSettings: { type: 'SNAKE', keeperCount: 1 } },
  members: teams.map(t => ({ id: t.owners[0], firstName: 'Owner', lastName: String(t.id) })), teams, schedule
};

const draftNow = () => [{ playerId: teams[0].roster.entries[0].playerId, teamId: 1, roundId: 3, keeper: true }, { playerId: teams[1].roster.entries[1].playerId, teamId: 2, roundId: 5, keeper: true }, { playerId: teams[2].roster.entries[2].playerId, teamId: 3, roundId: 1, keeper: false }];
const draftLast = () => [{ playerId: teams[0].roster.entries[0].playerId, teamId: 4, roundId: 2, keeper: false }, { playerId: teams[1].roster.entries[1].playerId, teamId: 2, roundId: 1, keeper: true }];
check('import without cookies: a plain message', () => { call('espn', { t: T, leagueId: 'leagueId=777' }); assert.throws(() => call('espnImport', { t: T }), /private/); });
check('cookies are saved (SWID gets its curly brackets) and never sent back', () => {
  const r = call('espn', { t: T, s2: ' AEB%2Bxyz ', swid: 'ABCDEF12-3456-7890-ABCD-EF1234567890' }); assert.strictEqual(r.connected, true);
  assert.ok(!JSON.stringify(JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent())).includes('AEB'), 'cookie must not be in the app data');
});
let res;
check('import: settings, teams, divisions, schedule, results and rosters', () => {
  res = call('espnImport', { t: T });
  assert.match(sawCookie, /espn_s2=AEB%2Bxyz; SWID=\{ABCDEF12/);
  const L = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc();
  assert.strictEqual(L.teams.length, 12); assert.strictEqual(L.teams[0].name, 'ESPN Team 1'); assert.strictEqual(L.divisions.length, 2);
  assert.strictEqual(L.settings.roster.slots.WR, 2); assert.strictEqual(L.settings.roster.slots.BN, 2); assert.strictEqual(L.settings.playoffs.teams, 6);
  assert.strictEqual(L.settings.scoring.items[53], 1);
  assert.strictEqual(L.settings.scoring.items[99], 2, 'sacks: ESPN keeps defense points under the D/ST spot');
  assert.strictEqual(L.settings.scoring.items[128], 12, 'yards-allowed tier');
  assert.ok(res.done.some(x => /by position/.test(x)), 'tight-end catch points: noted as not supported');
  assert.strictEqual(Object.keys(sd.schedule).length, 14); assert.strictEqual(sd.schedule[1].length, 6);
  assert.ok(sd.results[11] && !sd.results[12], 'results for finished weeks only');
  assert.strictEqual(st.rosters.t3.length, 11); assert.strictEqual(st.rosters.t3.filter(e => e.slot === 'BN').length, 2);
  assert.ok(!st.rosters.t11 || L.teams.some(t => t.id === 't11'));
  assert.strictEqual(st.order.length, 12);
});
check('import: past seasons go into League History (champion, runner-up, third, and the top three in points)', () => {
  const h = LH.league.load().history || [];
  const y25 = h.filter(x => x.season === 2025)[0], y17 = h.filter(x => x.season === 2017)[0];
  assert.ok(y25 && y17, 'both past seasons, including one only in ESPN’s league history');
  assert.deepStrictEqual(y25.champion.map(c => c.team), ['Old Team 2 2025', 'Old Team 1 2025', 'Old Team 3 2025']);
  assert.strictEqual(y25.champion[0].manager, 'Lee J.'); assert.strictEqual(y25.points[0].team, 'Old Team 3 2025'); assert.strictEqual(y25.points[0].points, 1650);
  assert.strictEqual(y25.teams, 4);
});
check('keepers: this season’s keepers from ESPN’s draft, each by the round he went in last season’s draft (or kept then)', () => {
  const k = LH.espnKeepers(LH.league.load());
  assert.strictEqual(k.length, 2);
  assert.deepStrictEqual([k[0].lastRound, k[0].kept], [2, false]); assert.deepStrictEqual([k[1].lastRound, k[1].kept], [1, true]);
  assert.ok(k.every(x => /^t\d+$/.test(x.team)), 'by this league’s team ids');
});
check('import: the commissioner is linked to their own ESPN team (by SWID)', () => assert.deepStrictEqual(call('me', { t: T }).me.teams, ['t5']));
check('one time: a league imported before the defense fix gets its scoring from ESPN again', () => {
  const lg = LH.league.load(); lg.settings.scoring.items = { 4: 4 }; LH.store.put('league', lg);      // as if imported by the old version
  g.PropertiesService.getScriptProperties().deleteProperty('LH_FIX_DST');
  const r1 = LH.jobs.tick(); assert.match(r1, /scoring copied from ESPN again/, r1);
  assert.strictEqual(LH.league.load().settings.scoring.items[99], 2);
  const r2 = LH.jobs.tick(); assert.ok(!/scoring copied/.test(r2), 'only once: ' + r2);
});
check('team logos: the 10-minute job keeps each ESPN picture (fetched with the ESPN codes) for everyone', () => {
  const MY = 'https://mystique-api.fantasy.espn.com/apis/v1/domains/lm/images/abc';
  LH.jobs.tick();
  const t1 = LH.league.load().teams[0];
  assert.strictEqual(t1.logo.type, 'stored'); assert.strictEqual(t1.logoFrom, MY);
  const kept = call('logos', {}).logos.t1; assert.match(kept, /^data:image\/png;base64,/);
  LH.api.changed(); assert.ok(JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()).logoV > 0);
  // a link set later: the commissioner's app can also fetch it and keep a small icon
  LH.store.locked(() => { const lg = LH.league.load(); lg.teams[1].logo = { type: 'url', value: MY }; LH.store.put('league', lg); });
  const f = call('logoFetch', { t: T, team: 't2' }); assert.strictEqual(f.type, 'image/png');
  const data = 'data:image/png;base64,' + f.data, v = call('logoStore', { t: T, team: 't2', data }).v;
  assert.strictEqual(LH.league.load().teams[1].logo.type, 'stored'); assert.strictEqual(call('logos', {}).logos.t2, data);
  assert.throws(() => call('logoStore', { t: T, team: 't1', data: 'javascript:alert(1)' }), /couldn.t be saved/);
  call('espnImport', { t: T, parts: ['teams'] }); assert.strictEqual(LH.league.load().teams[0].logo.type, 'stored', 'a new import keeps the kept logo');
});
check('the app loads after an import', () => { LH.api.changed(); const b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent()); assert.ok(b.ok, b.error); assert.strictEqual(b.teams.length, 12); });

// ---- The mirror: copy a pickup, a drop-and-add, a trade and a lineup change from "ESPN"
check('mirror: copies moves and lineups, and logs them', () => {
  // (an edition without the trial run refuses turning it on; the copying itself is still tested, turned on directly)
  if ((LH.PRODUCT || {}).espnTrial) call('mirror', { t: T, on: true });
  else { assert.throws(() => call('mirror', { t: T, on: true }), /Import your league from ESPN instead/); LH.store.locked(() => { const l = LH.league.load(); l.settings.data.mirror = true; LH.store.put('league', l); }); }
  const st0 = LH.league.state();
  const freeRB = byPos.RB.shift(), t2 = teams[1].roster.entries, t3 = teams[2].roster.entries, t4 = teams[3].roster.entries;
  const dropped = t2[9].playerId; t2[9] = { playerId: freeRB, lineupSlotId: 20 };                     // team 2 drops a bench RB, adds a free agent
  const tradeA = t3[10].playerId, tradeB = t4[10].playerId; t3[10].playerId = tradeB; t4[10].playerId = tradeA;   // teams 3 and 4 swap bench QBs
  const r = call('mirror', { t: T, run: true });
  const st = LH.league.state();
  assert.ok(st.rosters.t2.some(e => e.id === freeRB) && !st.rosters.t2.some(e => e.id === dropped), 'pickup copied');
  assert.ok(st.rosters.t3.some(e => e.id === tradeB) && st.rosters.t4.some(e => e.id === tradeA), 'trade copied');
  assert.ok(r.log.length >= 2, 'logged');
  assert.ok(st0.rosters.t2.some(e => e.id === dropped));
});
check('mirror: the moves made on ESPN before the copying started come in once, with the fee charged then', () => {
  const P = g.PropertiesService.getScriptProperties(), key = 'LH_TXIMPORT_' + season, map = LH.league.load().espn.teams;
  const appOf = (eid) => map[eid], day = 864e5, old = Date.now() - 30 * day;
  const add = (id, type, team, pid, at, extra) => Object.assign({ id, type, status: 'EXECUTED', scoringPeriodId: 3, processDate: at, items: [{ type: 'ADD', playerId: pid, fromTeamId: 0, toTeamId: team }] }, extra || {});
  const p = () => byPos.WR.shift();
  // (a5 twice: ESPN sometimes lists one move under two ids, a minute apart)
  const p5 = p();
  espnTx = [add('a1', 'FREEAGENT', 5, p(), old), add('a2', 'WAIVER', 5, p(), old + day), add('a3', 'FREEAGENT', 5, p(), old + 2 * day), add('a4', 'FREEAGENT', 5, p(), old + 3 * day), add('a5', 'WAIVER', 5, p5, old + 4 * day),
    add('a5again', 'WAIVER', 5, p5, old + 4 * day + 60000), add('bad', 'WAIVER', 5, p(), old, { status: 'FAILED_INVALIDPLAYERSOURCE' }), add('late', 'FREEAGENT', 5, p(), Date.now() + day)];
  espnTx[0].items.push({ type: 'DROP', playerId: 99999901, fromTeamId: 5, toTeamId: 0 });
  P.deleteProperty(key); P.deleteProperty(key + '_AT');
  call('mirror', { t: T, run: true });
  const mine = LH.league.state().tx.filter(t => t.imported);
  assert.deepStrictEqual(mine.map(t => t.id), ['ea1', 'ea2', 'ea3', 'ea4', 'ea5'], 'only finished moves from before the copying started');
  assert.ok(mine.every(t => t.team === appOf(5))); assert.deepStrictEqual(mine[0].drops, [99999901]); assert.strictEqual(mine[1].type, 'claim');
  const rule = (LH.PRODUCT || {}).txRule;
  if (rule) assert.deepStrictEqual(mine.map(t => t.fee), [0, 0, 0, 0, rule.moveFee], 'the first 4 free, then the fee');
  P.deleteProperty(key); P.deleteProperty(key + '_AT');
  call('mirror', { t: T, run: true });
  assert.strictEqual(LH.league.state().tx.filter(t => t.imported).length, 5, 'never twice');
  espnTx = [];
});
check('mirror: moves that came in twice before that was checked are taken out once, and the fees counted again', () => {
  const P = g.PropertiesService.getScriptProperties();
  LH.store.locked(() => { const st = LH.league.state(), a = st.tx.filter(t => t.imported)[1]; st.tx.push(Object.assign({}, a, { id: a.id + 'x', at: a.at + 30000, fee: 0 })); LH.store.put('state', st); });
  assert.strictEqual(LH.league.state().tx.filter(t => t.imported).length, 6);
  P.deleteProperty('LH_TXDEDUPE_1');
  call('mirror', { t: T, run: true });
  const mine = LH.league.state().tx.filter(t => t.imported).sort((a, b) => a.at - b.at), rule = (LH.PRODUCT || {}).txRule;
  assert.strictEqual(mine.length, 5, 'the copy is gone');
  if (rule) assert.deepStrictEqual(mine.map(t => t.fee), [0, 0, 0, 0, rule.moveFee]);
  assert.strictEqual(P.getProperty('LH_TXDEDUPE_1'), '1');
});
check('mirror: earlier weeks’ lineups come in when they add up to the week’s score by ESPN’s own points, once', () => {
  const P = g.PropertiesService.getScriptProperties(), key = 'LH_LINEUPS_' + season + '_2';
  const sd0 = LH.league.seasonDoc(), w = Object.keys(sd0.results || {}).map(Number).filter(x => !(sd0.lineups || {})[x])[0];
  assert.ok(w, 'a finished week with no lineups yet');
  boxScores = true; P.deleteProperty(key); P.deleteProperty(key + '_AT');
  try { call('mirror', { t: T, run: true }); } finally { boxScores = false; }
  const sd = LH.league.seasonDoc(), t1 = LH.league.load().espn.teams[1];
  assert.ok(sd.lineups[w] && sd.lineups[w][t1] && sd.lineups[w][t1].length === 11, 'week ' + w + ' lineups came in');
  assert.ok(P.getProperty(key), 'once');
  assert.ok((call('mirror', { t: T }).log || []).some(x => /Brought in the lineups/.test(x.text)), 'and the mirror log says so');
});
check('mirror: a score edit on ESPN (Adjust Scoring) counts, comes off again, is left alone where the week already has ESPN’s total, and is left out where the bench counts', () => {
  const sd0 = LH.league.seasonDoc(), map = LH.league.load().espn.teams;
  const weeks = Object.keys(sd0.results || {}).map(Number).filter(x => (sd0.final || {})[x]).sort((x, y) => x - y), w = weeks[0], w2 = weeks[1];
  const game = fake.schedule.filter(m => m.matchupPeriodId === w)[0], t = map[game.home.teamId], other = map[game.away.teamId], before = sd0.results[w][t], otherBefore = sd0.results[w][other];
  const g2 = fake.schedule.filter(m => m.matchupPeriodId === w2)[0], t2 = map[g2.home.teamId], tot1 = game.home.totalPoints, tot2 = g2.home.totalPoints;
  // ESPN adds an edit to its own total; week w2 was brought in after the edit, so it already has ESPN's new total
  game.home.adjustment = 3.5; game.away.adjustment = 0; game.home.totalPoints = tot1 + 3.5;
  g2.home.adjustment = 2; g2.home.totalPoints = tot2 + 2;
  LH.store.locked(() => { const sd = LH.league.seasonDoc(); sd.results[w2][t2] = U.round(tot2 + 2, 2); LH.store.put('season', sd); });
  try {
    call('mirror', { t: T, run: true });
    const sd = LH.league.seasonDoc();
    assert.strictEqual(sd.results[w][t], U.round(before + 3.5, 2), 'week ' + w + ': ' + before + ' + 3.5');
    assert.strictEqual(sd.results[w][other], otherBefore, 'the other team doesn’t move');
    assert.strictEqual(sd.espnAdj[w][t], 3.5);
    assert.strictEqual(sd.results[w2][t2], U.round(tot2 + 2, 2), 'a week that already has ESPN’s total isn’t moved again');
    assert.ok((call('mirror', { t: T }).log || []).some(x => x.kind === 'adjust' && /Week \d+: ESPN score edit \+3\.5/.test(x.text)), 'the mirror log says so');
    call('mirror', { t: T, run: true });
    assert.strictEqual(LH.league.seasonDoc().results[w][t], U.round(before + 3.5, 2), 'a second run changes nothing');
    // the bench counts in every week: the edit is kept but doesn't count in the score
    LH.store.locked(() => { const lg = LH.league.load(); lg.settings.lineup.bestBall = 'all'; LH.store.put('league', lg); });
    const lg = LH.league.load(), bb = LH.league.scores(lg, LH.league.state(), LH.league.clock(lg, Date.now()), w, LH.league.seasonDoc());
    LH.store.locked(() => { const l2 = LH.league.load(); l2.settings.lineup.bestBall = 'off'; LH.store.put('league', l2); });
    assert.ok(!bb[t].espnAdj, 'not counted in a best-ball week');
    // taken off on ESPN
    game.home.adjustment = 0; game.home.totalPoints = tot1; g2.home.adjustment = 0; g2.home.totalPoints = tot2;
    call('mirror', { t: T, run: true });
    const sd2 = LH.league.seasonDoc();
    assert.strictEqual(sd2.results[w][t], before, 'set back to 0 on ESPN: back to ' + before);
    assert.strictEqual(sd2.results[w2][t2], U.round(tot2, 2), 'and the other week back to ESPN’s total');
    assert.ok(!(sd2.espnAdj || {})[w] && !(sd2.espnAdj || {})[w2], 'no edits kept');
  } finally { game.home.totalPoints = tot1; g2.home.totalPoints = tot2; delete game.home.adjustment; delete game.away.adjustment; delete g2.home.adjustment; }
});
// The trial run makes moves the way a manager would here. (Games may be under way while this runs, so nobody's locked.)
// (no game locks, and no week's waivers: from Tuesday's rollover until Wednesday's run everyone is on waivers, which
// would change these checks on a Tuesday)
const unlocked = (more) => { const real = LH.league.ctx; LH.league.ctx = function () { const c = real.apply(null, arguments); return Object.assign(c, { locked: () => false, playedIn: () => false, rollover: () => 0 }, more ? more(c) : {}); }; return () => { LH.league.ctx = real; }; };
check('mirror: a pickup of a player still on waivers here goes in as the manager’s claim, decided at once', () => {
  const done = unlocked();
  try {
    const t9 = teams[8].roster.entries, dropped = t9[9].playerId; t9[9] = { playerId: byPos.RB.shift(), lineupSlotId: 20 };
    call('mirror', { t: T, run: true });
    assert.ok(LH.league.state().waivers[dropped], 'the dropped player is on waivers here');
    const t8 = teams[7].roster.entries, old8 = t8[9].playerId; t8[9] = { playerId: dropped, lineupSlotId: 20 };
    const order0 = LH.league.state().order.slice();
    const r = call('mirror', { t: T, run: true });
    const st = LH.league.state();
    assert.ok(st.rosters.t8.some(e => e.id === dropped) && !st.rosters.t8.some(e => e.id === old8), 'claimed');
    assert.ok(st.claims.some(c => c.team === 't8' && c.add === dropped && c.status === 'won' && /ESPN/.test(c.note)), 'a won claim');
    assert.ok(st.tx.some(x => x.type === 'claim' && x.team === 't8' && x.adds[0] === dropped), 'logged as a claim');
    assert.strictEqual(st.order[st.order.length - 1], 't8', 'the team moved to the back of the waiver order');
    assert.ok(order0.indexOf('t8') < order0.length - 1 || order0.length === 0);
    assert.ok(r.log.some(x => /Claimed/.test(x.text)));
  } finally { done(); }
});
check('mirror: a kicker dropped on his bye for another one is the bye-week swap here (free, once a season)', () => {
  call('settings', { t: T, changes: { 'waivers.byeSwap': true, 'waivers.byeDrop': false } });
  const t10 = teams[9].roster.entries, k = t10.filter(e => e.lineupSlotId === 17)[0], kOut = k.playerId, kIn = byPos.K.shift();
  const done = unlocked((c) => ({ byeWeek: (id) => (Number(id) === kOut ? c.week : 0) }));
  try {
    k.playerId = kIn;
    const r = call('mirror', { t: T, run: true });
    const st = LH.league.state(), w = (st.swaps || []).filter(x => x.team === 't10')[0];
    assert.ok(w && w.status === 'active' && w.temp === kIn && w.original === kOut, JSON.stringify(w));
    assert.ok(st.rosters.t10.some(e => e.id === kIn && e.slot === 'K'), 'the stand-in kicks');
    assert.ok(st.held && st.held[kOut], 'his own kicker is held for him');
    assert.ok(!st.tx.some(x => x.team === 't10' && (x.type === 'add' || x.type === 'claim') && x.adds.indexOf(kIn) > -1), 'not a pickup');
    assert.ok(r.log.some(x => /Bye-week swap/.test(x.text)));
    call('mirror', { t: T, run: true });
    assert.strictEqual(LH.league.state().swaps.filter(x => x.team === 't10')[0].status, 'active', 'the next copy leaves it alone');
  } finally { done(); call('settings', { t: T, changes: { 'waivers.byeSwap': false } }); }
});
check('mirror: after a bye-week swap ends here (with Wednesday’s waivers), a manager who kept the stand-in on ESPN is matched, free, a day later', () => {
  call('settings', { t: T, changes: { 'waivers.byeSwap': true } });
  const done = unlocked();
  try {
    // the swap from the last check (team 10's kicker on its bye) ends here at the waiver run after its week: his own
    // kicker comes back here, but on ESPN the manager keeps the stand-in
    let w;
    LH.store.locked(() => {
      const lg = LH.league.load(), st = LH.league.state(), c = LH.league.ctx(lg, st, LH.league.clock(lg, Date.now()), 'test');
      w = st.swaps.filter(x => x.team === 't10' && x.status === 'active')[0];
      LH.moves.swapBacks(st, lg.settings, Object.assign(c, { week: w.week + 1 }));
      LH.store.put('state', st);
    });
    let st = LH.league.state();
    assert.ok(st.rosters.t10.some(e => e.id === w.original) && !st.rosters.t10.some(e => e.id === w.temp), 'his own kicker is back here');
    const order0 = st.order.slice(), money0 = JSON.stringify(st.tx.filter(x => x.team === 't10').map(x => x.fee || 0));
    // within the day: left alone, so a claim to get his own kicker back on ESPN (the same waiver run) can show up
    call('mirror', { t: T, run: true });
    st = LH.league.state();
    assert.ok(st.rosters.t10.some(e => e.id === w.original), 'left alone during the hold');
    // a day and 3 hours later (Thursday about 6 AM), ESPN still has the stand-in: matched, free (no fee, no waiver-order
    // change), noted, once
    LH.store.locked(() => { const st2 = LH.league.state(); st2.swaps.filter(x => x.id === w.id)[0].backAt -= 27 * 36e5 + 1000; LH.store.put('state', st2); });
    const r = call('mirror', { t: T, run: true });
    st = LH.league.state();
    assert.ok(st.rosters.t10.some(e => e.id === w.temp) && !st.rosters.t10.some(e => e.id === w.original), 'matches ESPN: the stand-in stays, his own kicker goes');
    const fix = st.tx.filter(x => x.team === 't10' && /Matched ESPN after the bye-week swap/.test(x.note || ''))[0];
    assert.ok(fix && fix.type === 'commish' && fix.fee === 0, JSON.stringify(fix));
    assert.deepStrictEqual(st.order, order0, 'no waiver-order change');
    assert.ok(r.log.some(x => /Matched ESPN after the bye-week swap/.test(x.text) && /\(free\)/.test(x.text)));
    assert.ok(st.swaps.filter(x => x.id === w.id)[0].matched);
    call('mirror', { t: T, run: true });
    assert.strictEqual(LH.league.state().tx.filter(x => x.team === 't10' && /Matched ESPN after the bye-week swap/.test(x.note || '')).length, 1, 'only once');
    assert.strictEqual(JSON.stringify(LH.league.state().tx.filter(x => x.team === 't10' && x.type !== 'commish').map(x => x.fee || 0)), money0, 'no fee anywhere');
  } finally { done(); call('settings', { t: T, changes: { 'waivers.byeSwap': false } }); }
});
check('a league that plays on ESPN: copied exactly, and only the commissioner signs in (everyone else just uses the link)', () => {
  // a manager's login from before the switch
  call('addUser', { t: T, name: 'Manager Two', username: 'mgr2', team: 't2', password: 'secret234' });
  const old = call('login', { login: 'mgr2', password: 'secret234' }).token;
  call('settings', { t: T, changes: { 'league.mode': 'espn', 'league.public': false } });
  const t6 = teams[5].roster.entries, t7 = teams[6].roster.entries;
  const rb = t6.filter(e => e.lineupSlotId === 2)[0], bench = t6.filter(e => e.lineupSlotId === 20 && uni[e.playerId][1] === 'RB')[0];
  rb.lineupSlotId = 20; bench.lineupSlotId = 2;                                                          // team 6 swaps two RBs
  const bq = t7.filter(e => e.lineupSlotId === 20 && uni[e.playerId][1] === 'QB')[0], dropped = bq.playerId, freeQB = byPos.QB.shift();
  bq.playerId = freeQB;                                                                                    // team 7 picks up a QB
  call('mirror', { t: T, run: true });
  const st = LH.league.state(), r6 = U.byKey(st.rosters.t6, 'id');
  assert.strictEqual(r6[rb.playerId].slot, 'BN'); assert.strictEqual(r6[bench.playerId].slot, 'RB');
  assert.ok(st.rosters.t7.some(e => e.id === freeQB) && !st.rosters.t7.some(e => e.id === dropped));
  assert.ok(st.tx.some(x => x.team === 't7' && x.note === 'on ESPN' && x.adds.indexOf(freeQB) > -1), 'the pickup is in Activity');
  assert.throws(() => call('login', { login: 'mgr2', password: 'secret234' }), /only the commissioner signs in/);
  assert.throws(() => call('me', { t: old }), /sign in again/, 'an old sign-in is gone');
  assert.throws(() => call('lineup', { t: old, team: 't2', roster: st.rosters.t2 }), /plays on ESPN|sign in again/);
  ['msgs', 'post', 'invite', 'addUser', 'announce', 'keeperPick'].forEach(a => assert.throws(() => call(a, { t: T, team: 't2', text: 'hi' }), /done on ESPN/, a));
  assert.throws(() => call('join', { code: 'x' }), /only the commissioner signs in/);
  LH.api.changed();
  const b = JSON.parse(LH.api.doGet({ parameter: { a: 'boot' } }).getContent());
  assert.ok(b.ok && !b.private && b.teams.length === 12, 'the league’s page is open to anyone with the link (the public page setting doesn’t apply)');
  assert.ok(Array.isArray(call('keepers', {}).current), 'this season’s keepers, without signing in');
  assert.ok(call('me', { t: T }).me, 'the commissioner stays signed in');
  call('settings', { t: T, changes: { 'league.mode': 'standalone', 'league.public': true } });
  assert.ok(call('login', { login: 'mgr2', password: 'secret234' }).token, 'back to playing here: managers sign in again');
});
check('mirror: a team renamed or given a new logo on ESPN gets them here too (a logo picked in this app stays)', () => {
  teams[2].name = 'Renamed Team'; teams[3].logo = 'https://g.espncdn.com/lm-static/logo-packs/ffl/new-logo.svg';
  LH.store.locked(() => { const lg = LH.league.load(); lg.teams.filter(t => t.id === 't6')[0].logo = { type: 'emoji', value: '🐐', color: '#2f81f7' }; LH.store.put('league', lg); });
  teams[5].logo = 'https://g.espncdn.com/lm-static/logo-packs/ffl/other.svg';
  const r = call('mirror', { t: T, run: true });
  const lg = LH.league.load(), t = (id) => lg.teams.filter(x => x.id === id)[0];
  assert.strictEqual(t('t3').name, 'Renamed Team');
  assert.deepStrictEqual(t('t4').logo, { type: 'url', value: 'https://g.espncdn.com/lm-static/logo-packs/ffl/new-logo.svg' });
  assert.strictEqual(t('t6').logo.type, 'emoji', 'a logo picked in this app stays');
  assert.ok(r.log.some(x => /Team name changed on ESPN/.test(x.text)) && r.log.some(x => /New logo on ESPN/.test(x.text)));
  // a copy the league kept follows a later change too
  LH.store.locked(() => { const l2 = LH.league.load(); const x = l2.teams.filter(y => y.id === 't4')[0]; x.logoFrom = x.logo.value; x.logo = { type: 'stored', value: '1' }; LH.store.put('league', l2); });
  call('mirror', { t: T, run: true });
  assert.strictEqual(LH.league.load().teams.filter(y => y.id === 't4')[0].logo.type, 'stored', 'the same picture: the copy stays');
  teams[3].logo = 'https://g.espncdn.com/lm-static/logo-packs/ffl/newer.svg';
  call('mirror', { t: T, run: true });
  assert.deepStrictEqual(LH.league.load().teams.filter(y => y.id === 't4')[0].logo, { type: 'url', value: 'https://g.espncdn.com/lm-static/logo-packs/ffl/newer.svg' });
});
check('every team\'s logo by name, for the league\'s website (and "nothing new" when it has the latest)', () => {
  const a = JSON.parse(LH.api.doGet({ parameter: { a: 'logos' } }).getContent());
  assert.ok(a.ok && a.v); assert.strictEqual(a.byName['espn team 5'] || a.byName['renamed team'] || Object.keys(a.byName).length > 0, a.byName['espn team 5'] || a.byName['renamed team'] || true);
  assert.strictEqual(a.byName[LH.league.load().teams.filter(y => y.id === 't4')[0].name.toLowerCase()], 'https://g.espncdn.com/lm-static/logo-packs/ffl/newer.svg');
  const b = JSON.parse(LH.api.doGet({ parameter: { a: 'logos', have: a.v } }).getContent());
  assert.strictEqual(b.same, true); assert.ok(!b.byName);
  assert.match(LH.api.doGet({ parameter: { a: 'logos', callback: 'cb7' } }).getContent(), /^cb7\(/);
});
check('mirror: every 10 minutes around games, hourly otherwise', () => {
  const at = (x) => new Date(x).getTime(), kick = at('2026-12-06T18:00:00Z');   // a Sunday 1 PM ET game
  const clk = { current: 14, nfl: { weeks: { 14: { BUF: { at: kick }, KC: { at: kick + 3 * 3600e3 } } } } };
  g.PropertiesService.getScriptProperties().setProperty('LH_MIRROR_AT', String(kick - 2 * 3600e3));
  assert.strictEqual(LH.mirror.due(kick - 2 * 3600e3 + 10 * 60e3, clk), true, 'two hours before kickoff: every 10 minutes');
  g.PropertiesService.getScriptProperties().setProperty('LH_MIRROR_AT', String(kick - 10 * 3600e3));
  assert.strictEqual(LH.mirror.due(kick - 10 * 3600e3 + 10 * 60e3, clk), false, 'early morning: hourly');
});
check('mirror: without a schedule, Thursday noon to Monday', () => {
  const at = (s) => new Date(s).getTime();
  g.PropertiesService.getScriptProperties().setProperty('LH_MIRROR_AT', String(at('2026-12-03T17:00:00Z')));   // Thu noon ET
  assert.strictEqual(LH.mirror.due(at('2026-12-03T17:10:00Z')), true);
  g.PropertiesService.getScriptProperties().setProperty('LH_MIRROR_AT', String(at('2026-12-02T15:00:00Z')));   // Wed 10 AM ET
  assert.strictEqual(LH.mirror.due(at('2026-12-02T15:10:00Z')), false); assert.strictEqual(LH.mirror.due(at('2026-12-02T16:00:00Z')), true);
});
check('one time: teams left without a division (an older screen could do that) take their ESPN division again', () => {
  // as it happened: "West" got a new id and its six teams were left with none
  LH.store.locked(() => { const lg = LH.league.load(); lg.divisions = [{ id: 'd0', name: 'East' }, { id: 'd2', name: 'West' }]; lg.teams.forEach(t => { if (t.division !== 'd0') t.division = ''; }); LH.store.put('league', lg); });
  g.PropertiesService.getScriptProperties().deleteProperty('LH_FIX_DIVISIONS_1');
  const r = call('mirror', { t: T, run: true });
  let lg = LH.league.load();
  assert.strictEqual(lg.teams.filter(t => t.division === 'd0').length, 6); assert.strictEqual(lg.teams.filter(t => t.division === 'd2').length, 6);
  assert.ok(r.log.some(x => /Back in the West division/.test(x.text)));
  // only once: a team the commissioner takes out of its division afterward stays out
  LH.store.locked(() => { const l2 = LH.league.load(); l2.teams[11].division = ''; LH.store.put('league', l2); });
  call('mirror', { t: T, run: true });
  assert.strictEqual(LH.league.load().teams[11].division, '');
});
console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
process.exit(failed ? 1 : 0);
