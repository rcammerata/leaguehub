// The league engine on made-up leagues: lineups, schedules, standings, playoffs, waivers, trades and the draft.
//   node tests/engine_test.js        -> exits 1 on a failed check
const assert = require('assert'), LH = require('./load')();
const U = LH.util, S = LH.settings;
let failed = 0;
const check = (label, fn) => { try { fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + (e.stack || e.message).split('\n').slice(0, 3).join('\n     ')); } };

// ---- Settings
const s = S.fromPreset('standard');
check('defaults: every section has values, standard scoring', () => { assert.strictEqual(s.scoring.items[4], 4); assert.strictEqual(s.roster.slots.FLEX, 1); assert.strictEqual(s.playoffs.startWeek, 15); });
check('a change is checked and saved', () => { const t = S.apply(s, { 'waivers.type': 'faab', 'waivers.budget': 250 }); assert.strictEqual(t.waivers.type, 'faab'); assert.strictEqual(t.waivers.budget, 250); });
check('a bad change gets a plain message', () => assert.throws(() => S.apply(s, { 'playoffs.teams': 40 }), /can.t be more than 16/));
check('editing scoring switches it to custom', () => { const t = S.apply(s, { 'scoring.items': { 53: 1, 4: 6 } }); assert.strictEqual(t.scoring.preset, 'custom'); assert.strictEqual(t.scoring.items[4], 6); });
check('presets: PPR gives a point per catch', () => assert.strictEqual(S.fromPreset('ppr').scoring.items[53], 1));
check('rules page lines come from the settings', () => { const r = LH.rulesText(S.apply(s, { 'lineup.bestBall': 'playoffs', 'waivers.byeDrop': true }), 12); assert.ok(r.some(x => /your bench counts/.test(x))); assert.ok(r.some(x => /first priority to pick them back up/.test(x))); });

// ---- Scoring: decimal places and partial points
check('points scored are never rounded up; projections go to the nearest', () => {
  assert.strictEqual(U.pts(12.38, 1), '12.3'); assert.strictEqual(U.pts(12.38, 1, true), '12.4'); assert.strictEqual(U.pts(12.2 + 0.1, 1), '12.3', '12.299999… is 12.3');
  assert.strictEqual(U.pts(-2.67, 1), '-2.7'); assert.strictEqual(U.pts(-0.04, 1, true), '0.0', 'no minus zero'); assert.strictEqual(U.pts(1181.25, 2), '1,181.25');
  const sc = { items: { 3: 0.04, 4: 4, 24: 0.1 }, partial: {}, decimals: 1 }, qb = { 3: 251, 4: 2, 24: 23 };
  assert.strictEqual(LH.scoring.points(qb, sc), 20.3, '10.04 + 8 + 2.3 goes down to 20.3');
  assert.strictEqual(LH.scoring.points(qb, Object.assign({}, sc, { decimals: 2 })), 20.34);
  assert.strictEqual(LH.scoring.points(qb, sc, true), 20.34, 'a projection keeps 2 decimals for adding up');
  assert.strictEqual(U.round(U.sum(LH.scoring.breakdown(qb, sc), r => r[2]), 1), LH.scoring.points(qb, sc), 'the player card adds up to his score');
  assert.strictEqual(LH.scoring.points(qb, sc.items), 20.34, 'just the points per stat: 2 decimals, as before');
});
check('partial points: every yard, a field goal by its distance, and a defense sliding between tiers', () => {
  const items = { 8: 1, 4: 4, 77: 4, 80: 3, 198: 5, 89: 5, 128: 12, 129: 9, 130: 6, 131: 3, 133: -3, 134: -6, 135: -9, 136: -12 };
  const off = { items, partial: {}, decimals: 1 }, all = {}; LH.scoring.PARTIAL.forEach(c => { all[c.key] = true; });
  const on = { items, partial: all, decimals: 2 };
  assert.strictEqual(LH.scoring.points({ 3: 251, 8: 10 }, off), 10); assert.strictEqual(LH.scoring.points({ 3: 251, 8: 10 }, on), 10.04, '251 yards at 1 per 25');
  assert.strictEqual(LH.scoring.points({ 77: 1, 214: 45 }, off), 4); assert.strictEqual(LH.scoring.points({ 77: 1, 214: 45 }, on), 4.5, 'a 45-yard field goal is 4.5');
  assert.strictEqual(LH.scoring.points({ 77: 1, 80: 2, 214: 111 }, on), 11.1, 'three field goals, 111 yards');
  assert.strictEqual(LH.scoring.points({ 127: 162, 129: 1, 120: 3, 90: 1 }, off), 9);
  assert.strictEqual(LH.scoring.points({ 127: 162, 129: 1, 120: 3, 90: 1 }, on), 9.33, '162 yards slides from 9 toward 6; 3 points allowed from 5 toward 0');
  assert.strictEqual(LH.scoring.points({ 127: 419, 133: 1, 120: 26 }, on), -2.67);
  assert.strictEqual(LH.scoring.points({ 127: 210, 130: 1, 89: 1 }, on), 12.18, 'a shutout (0 points allowed, which ESPN leaves out) still counts');
  assert.strictEqual(LH.scoring.points({ 3: 300, 8: 12 }, on), 12, 'a quarterback gets nothing from the defense tiers');
  const proj = { 127: 287.75, 129: 0.04, 130: 0.33, 131: 0.25, 133: 0.11, 134: 0.04, 135: 0.01, 89: 0.02 };
  assert.strictEqual(LH.scoring.points(proj, on, true), LH.scoring.points(proj, off, true), 'a projection keeps ESPN’s odds of each tier');
  assert.deepStrictEqual(LH.scoring.breakdown({ 127: 419, 133: 1 }, on), [[127, 419, -2.67, 1]], 'shown as Yards Allowed, marked as slid');
  assert.ok(LH.scoring.needs(off).indexOf(214) > -1 && LH.scoring.needs(off).indexOf(127) > -1 && LH.scoring.needs(off).indexOf(3) > -1, 'the stats partial points count from are kept');
  assert.strictEqual(LH.scoring.partialNote('passing', items), 'Every yard counts, not just every 25');
  assert.strictEqual(LH.scoring.partialNote('rushing', { 24: 0.1 }), 'Already counts every yard');
  assert.strictEqual(LH.scoring.partialNote('kicking', items), 'A 45-yard field goal is worth 4.5, not 4');
  const t = S.apply(s, { 'scoring.partial': { kicking: true, passing: 'true', made: true } });
  assert.deepStrictEqual(t.scoring.partial, { passing: true, rushing: false, receiving: false, kicking: true, yardsAllowed: false, pointsAllowed: false, returns: false });
  assert.ok(LH.rulesText(t, 10).some(x => /45-yarder is 4\.5/.test(x)) && LH.rulesText(t, 10).some(x => /never rounded up/.test(x)));
  assert.strictEqual(s.scoring.decimals, 1, 'one decimal place unless the league picks two');
});
check('waivers in reverse total points: fewest points first, a tie to the team lower in the standings', () => {
  const st = { order: ['a', 'b', 'c', 'd'] }, rows = [{ id: 'a', pf: 900 }, { id: 'b', pf: 700 }, { id: 'c', pf: 800 }, { id: 'd', pf: 700 }];
  LH.moves.newWeek(st, S.apply(s, { 'waivers.type': 'reverseTotal' }), rows);
  assert.deepStrictEqual(st.order, ['d', 'b', 'c', 'a']);
  LH.moves.newWeek(st, S.apply(s, { 'waivers.type': 'reverse' }), rows);
  assert.deepStrictEqual(st.order, ['d', 'c', 'b', 'a']);
  assert.ok(LH.rulesText(S.apply(s, { 'waivers.type': 'reverseTotal' }), 10).some(x => /fewest goes first/.test(x)));
});

// ---- Lineups
check('settings: a custom scoring table keeps only its own stats (nothing added from the defaults)', () => {
  const c = S.normalize(S.fromPreset('standard', { 'scoring.items': { 4: 4, 8: 1, 25: 6 } }));
  assert.deepStrictEqual(Object.keys(c.scoring.items).sort(), ['25', '4', '8']);
  assert.strictEqual(c.scoring.preset, 'custom');
  const again = S.apply(c, { 'league.name': 'Renamed' });
  assert.deepStrictEqual(Object.keys(again.scoring.items).sort(), ['25', '4', '8'], 'still the same after another change');
});
const P = { 1: { n: 'QB One', pos: 'QB' }, 2: { n: 'QB Two', pos: 'QB' }, 3: { n: 'RB A', pos: 'RB' }, 4: { n: 'RB B', pos: 'RB' }, 5: { n: 'RB C', pos: 'RB' },
  6: { n: 'WR A', pos: 'WR' }, 7: { n: 'WR B', pos: 'WR' }, 8: { n: 'WR C', pos: 'WR' }, 9: { n: 'TE A', pos: 'TE' }, 10: { n: 'TE B', pos: 'TE' }, 11: { n: 'K A', pos: 'K' }, 12: { n: 'D A', pos: 'DST' }, 13: { n: 'RB Out', pos: 'RB', inj: 'O', out: true } };
const info = (id) => P[id];
const roster = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(id => ({ id, slot: 'BN' }));
const proj = { 1: 20, 2: 25, 3: 15, 4: 9, 5: 12, 6: 14, 7: 7, 8: 11, 9: 6, 10: 9, 11: 8, 12: 7, 13: 30 };
check('best lineup: right players in each spot, FLEX gets the best one left', () => {
  const best = LH.lineup.best(S.starterSlots(s), Object.keys(P).map(Number), info, id => P[id].out ? null : proj[id]);
  assert.strictEqual(best[2], 'QB'); assert.strictEqual(best[3], 'RB'); assert.strictEqual(best[5], 'RB');
  assert.strictEqual(best[6], 'WR'); assert.strictEqual(best[8], 'WR'); assert.strictEqual(best[10], 'TE');
  assert.strictEqual(best[4], 'FLEX'); assert.strictEqual(best[13], undefined, 'a player who is out sits');
});
check('automatic lineup leaves a locked starter where he is', () => {
  const r = roster.map(e => Object.assign({}, e)); r[0].slot = 'QB';   // QB One started and already played
  const out = LH.lineup.autoSet(s, r, info, id => id === 1, id => proj[id]);
  assert.strictEqual(out.filter(e => e.id === 1)[0].slot, 'QB'); assert.strictEqual(out.filter(e => e.id === 2)[0].slot, 'BN');
});
check('setting a lineup: a player who doesn’t fit is refused in plain words', () => {
  const next = roster.map(e => Object.assign({}, e, { slot: e.id === 11 ? 'QB' : e.slot }));
  assert.throws(() => LH.lineup.check(s, roster, next, info, () => false), /K A can.t play QB/);
});
check('setting a lineup: a locked player can’t move', () => {
  const next = roster.map(e => Object.assign({}, e, { slot: e.id === 1 ? 'QB' : e.slot }));
  assert.throws(() => LH.lineup.check(s, roster, next, info, id => id === 1), /game has started/);
});
check('bench counts: the bench QB who outscored the starter takes the spot', () => {
  const pts = { 1: 8, 2: 22, 3: 10, 4: 5, 5: 12, 6: 9, 7: 3, 8: 15, 9: 2, 10: 7, 11: 9, 12: 4, 13: 0 };
  const bb = LH.lineup.bestBall(s, roster, info, id => pts[id]);
  assert.strictEqual(bb.starters[2], 'QB'); assert.strictEqual(bb.starters[1], undefined);
  assert.strictEqual(bb.total, 22 + 12 + 10 + 15 + 9 + 7 + 5 + 9 + 4);
});

// ---- Schedule, standings, playoffs
const teams = Array.from({ length: 12 }, (_, i) => ({ id: 't' + (i + 1), name: 'Team ' + (i + 1), division: i < 6 ? 'A' : 'B' }));
check('schedule: every team plays once a week, nobody plays itself', () => {
  const sch = LH.season.makeSchedule(s, teams);
  assert.strictEqual(Object.keys(sch).length, 14);
  Object.keys(sch).forEach(w => { const seen = {}; assert.strictEqual(sch[w].length, 6); sch[w].forEach(g => { assert.notStrictEqual(g[0], g[1]); assert.ok(!seen[g[0]] && !seen[g[1]]); seen[g[0]] = seen[g[1]] = 1; }); });
});
check('playoffs start the week after the regular season, and move with it (a longer or shorter season, a later first week)', () => {
  assert.strictEqual(S.apply(s, { 'schedule.regularWeeks': 13 }).playoffs.startWeek, 14);
  assert.strictEqual(S.apply(S.apply(s, { 'schedule.regularWeeks': 13 }), { 'schedule.regularWeeks': 15 }).playoffs.startWeek, 16);
  assert.strictEqual(S.apply(s, { 'schedule.startWeek': 2 }).playoffs.startWeek, 16);
  assert.strictEqual(S.lastWeek(S.apply(s, { 'schedule.regularWeeks': 10, 'playoffs.teams': 8 })), 13);
});
check('schedule: play your division twice', () => {
  const t = S.apply(s, { 'schedule.type': 'division' }), sch = LH.season.makeSchedule(t, teams), count = {};
  Object.keys(sch).forEach(w => sch[w].forEach(g => { const k = g.slice().sort().join('|'); count[k] = (count[k] || 0) + 1; }));
  const divGames = Object.keys(count).filter(k => { const [a, b] = k.split('|'); return (Number(a.slice(1)) <= 6) === (Number(b.slice(1)) <= 6); });
  assert.strictEqual(divGames.length, 30, 'every division pair meets'); assert.ok(divGames.every(k => count[k] === 2), 'exactly twice');
  const cross = Object.keys(count).filter(k => divGames.indexOf(k) < 0);
  assert.strictEqual(cross.length, 24); assert.ok(cross.every(k => count[k] === 1));
});
check('standings and tiebreak on total points', () => {
  const sch = { 1: [['t1', 't2']], 2: [['t1', 't2']] };
  const res = { 1: { t1: 100, t2: 90 }, 2: { t1: 80, t2: 95 } };
  const st = LH.season.standings(s, teams.slice(0, 2), sch, res, 2);
  assert.strictEqual(st[0].id, 't2'); assert.strictEqual(st[0].w, 1); assert.strictEqual(st[0].pf, 185);
});
check('playoffs: 6 teams, top 2 get byes, third-place game, champion comes out', () => {
  const six = S.apply(s, { 'playoffs.teams': 6 });
  const seeds = [1, 2, 3, 4, 5, 6].map(n => ({ team: 't' + n, seed: n }));
  const pts = (team) => 200 - Number(team.slice(1)) * 10;     // the better seed always wins
  const b = LH.season.bracket(six, seeds, (team, weeks) => pts(team) * weeks.length, () => true);
  assert.strictEqual(b.rounds.length, 3); assert.strictEqual(b.rounds[0].games.filter(g => g.bye).length, 2);
  assert.strictEqual(b.champion, 't1'); assert.strictEqual(b.runnerUp, 't2');
  assert.ok(b.rounds[2].games.some(g => g.kind === 'third'));
});
check('playoffs: unplayed rounds show TBD, not byes', () => {
  const eight = S.apply(s, { 'playoffs.teams': 8 });
  const seeds = [1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ team: 't' + n, seed: n }));
  const b = LH.season.bracket(eight, seeds, () => null, () => false);
  assert.strictEqual(b.rounds[0].games.length, 4); assert.ok(b.rounds[1].games.every(g => g.a.tbd && g.b.tbd && !g.bye));
});

// ---- Waivers and free agents
const ws = S.apply(s, { 'waivers.type': 'rolling', 'waivers.days': 1, 'waivers.byeDrop': true });
const pl = { 1: { n: 'Kicker', pos: 'K', tm: 'DEN' }, 2: { n: 'Runner', pos: 'RB', tm: 'KC' }, 3: { n: 'Catcher', pos: 'WR', tm: 'KC' }, 4: { n: 'Other K', pos: 'K', tm: 'NYJ' }, 5: { n: 'Free RB', pos: 'RB', tm: 'BUF' } };
const now0 = U.etToMs(2026, 12, 2, 12, 0);   // a Wednesday at noon
const ctx = (extra) => Object.assign({ info: id => pl[id], locked: () => false, byeWeek: id => (pl[id] || {}).tm === 'DEN' ? 13 : 9, now: now0, week: 13, by: 'u' }, extra || {});
const fresh = () => LH.moves.init({}, ws, teams.slice(0, 3));
check('free agent pickup goes on the bench and is logged', () => {
  const st = fresh(); const tx = LH.moves.addFree(st, ws, 't1', 5, null, ctx());
  assert.strictEqual(LH.moves.owner(st, 5), 't1'); assert.strictEqual(tx.type, 'add');
});
check('a dropped player is on waivers until the next run after a day', () => {
  const st = fresh(); st.rosters.t1.push({ id: 2, slot: 'BN' });
  LH.moves.drop(st, ws, 't1', 2, ctx());
  assert.strictEqual(LH.moves.status(st, ws, 2, ctx()), 'waivers');
  assert.throws(() => LH.moves.addFree(st, ws, 't2', 2, null, ctx()), /on waivers/);
});
check('waivers: priority order wins, and the winner moves to the back', () => {
  const st = fresh(); st.rosters.t3.push({ id: 2, slot: 'BN' }); LH.moves.drop(st, ws, 't3', 2, ctx());
  LH.moves.claim(st, ws, 't2', 2, null, 0, ctx()); LH.moves.claim(st, ws, 't1', 2, null, 0, ctx());
  LH.moves.processWaivers(st, ws, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 2), 't1'); assert.deepStrictEqual(st.order, ['t2', 't3', 't1']);
});
check('bye-week protection: the team that dropped its kicker on his bye gets him back first', () => {
  const st = fresh(); st.order = ['t2', 't3', 't1']; st.rosters.t1.push({ id: 1, slot: 'K' });
  LH.moves.drop(st, ws, 't1', 1, ctx());   // Kicker's team (DEN) is on its bye in week 13
  assert.ok(st.waivers[1].byeDrop);
  LH.moves.claim(st, ws, 't2', 1, null, 0, ctx()); LH.moves.claim(st, ws, 't1', 1, null, 0, ctx());
  const res = LH.moves.processWaivers(st, ws, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 1), 't1'); assert.ok(res.some(c => /Bye-week protection/.test(c.note)));
});
check('no bye-week protection for a kicker who isn’t on his bye', () => {
  const st = fresh(); st.rosters.t1.push({ id: 4, slot: 'K' }); LH.moves.drop(st, ws, 't1', 4, ctx());
  assert.ok(!st.waivers[4].byeDrop);
});
check('FAAB: highest bid wins and pays', () => {
  const fs = S.apply(s, { 'waivers.type': 'faab', 'waivers.budget': 100, 'waivers.days': 1 });
  const st = LH.moves.init({}, fs, teams.slice(0, 3)); st.rosters.t3.push({ id: 2, slot: 'BN' }); LH.moves.drop(st, fs, 't3', 2, ctx());
  LH.moves.claim(st, fs, 't1', 2, null, 12, ctx()); LH.moves.claim(st, fs, 't2', 2, null, 30, ctx());
  LH.moves.processWaivers(st, fs, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 2), 't2'); assert.strictEqual(st.faab.t2, 70); assert.strictEqual(st.faab.t1, 100);
});
check('a free agent whose game started is on waivers', () => {
  const st = fresh(); assert.strictEqual(LH.moves.status(st, ws, 5, ctx({ locked: id => id === 5 })), 'waivers');
});
check('waivers by the week, like ESPN: everyone nobody has is on waivers from Tuesday’s rollover until Wednesday’s 3 AM run, then free', () => {
  // week 13 rolls over Tuesday Dec 1 at 3 AM Eastern; waivers run at 3 AM with a 1-day period
  const lw = S.apply(ws, { 'waivers.gameLock': true, 'waivers.hour': 3 }), roll = U.etToMs(2026, 12, 1, 3, 0), wed = U.etToMs(2026, 12, 2, 3, 0);
  const cal = (more) => ctx(Object.assign({ rollover: w => (w === 13 ? roll : 0), playedIn: (id, w) => w === 13 && id === 5 }, more));
  const st = fresh();
  const sunday = cal({ now: U.etToMs(2026, 11, 29, 15, 0), week: 13, locked: id => id === 5 });
  assert.strictEqual(LH.moves.waiverUntil(st, lw, 5, sunday), wed, 'Sunday: until Wednesday 3 AM, not Monday');
  const tuesday = cal({ now: U.etToMs(2026, 12, 1, 10, 0), week: 14 });
  assert.strictEqual(LH.moves.status(st, lw, 5, tuesday), 'waivers', 'Tuesday after the rollover: still on waivers');
  assert.strictEqual(LH.moves.waiverUntil(st, lw, 5, tuesday), wed);
  assert.strictEqual(LH.moves.status(st, lw, 2, tuesday), 'waivers', 'a player who didn’t play that week (a bye) is on waivers too (like ESPN: until Wednesday’s run)');
  assert.strictEqual(LH.moves.waiverUntil(st, lw, 2, tuesday), wed);
  assert.throws(() => LH.moves.addFree(st, lw, 't1', 2, null, tuesday), /waivers/i, 'no free pickups on Tuesday');
  assert.strictEqual(LH.moves.status(st, lw, 2, cal({ now: U.etToMs(2026, 12, 1, 2, 0), week: 13 })), 'free', 'before the rollover he was free');
  assert.strictEqual(LH.moves.status(st, S.apply(lw, { 'waivers.days': 0 }), 2, tuesday), 'free', 'a league with no waivers: free');
  assert.strictEqual(LH.moves.status(st, lw, 5, cal({ now: wed + 5 * U.MIN, week: 14 })), 'free', 'free after Wednesday’s run');
  // a claim put in on Sunday waits for Wednesday's run (Monday's and Tuesday's runs leave it)
  LH.moves.claim(st, lw, 't1', 5, null, 0, sunday);
  LH.moves.processWaivers(st, lw, cal({ now: U.etToMs(2026, 11, 30, 3, 5), week: 13, locked: id => id === 5 }));
  LH.moves.processWaivers(st, lw, cal({ now: U.etToMs(2026, 12, 1, 3, 5), week: 14 }));
  assert.strictEqual(LH.moves.owner(st, 5), '', 'not before Wednesday');
  LH.moves.processWaivers(st, lw, cal({ now: wed + 5 * U.MIN, week: 14 }));
  assert.strictEqual(LH.moves.owner(st, 5), 't1', 'Wednesday’s run');
});
// ---- Claims in a chain: the first that can go through does; a later one that drops the same player is skipped
pl[6] = { n: 'Spare', pos: 'WR', tm: 'MIA' }; pl[7] = { n: 'Second RB', pos: 'RB', tm: 'LV' };
check('claims: lose your first choice to a team ahead of you, get your second (same drop)', () => {
  const st = fresh(); st.order = ['t2', 't1', 't3'];
  st.rosters.t3.push({ id: 2, slot: 'BN' }, { id: 7, slot: 'BN' }); LH.moves.drop(st, ws, 't3', 2, ctx()); LH.moves.drop(st, ws, 't3', 7, ctx());
  st.rosters.t1.push({ id: 6, slot: 'BN' });
  LH.moves.claim(st, ws, 't1', 2, 6, 0, ctx()); LH.moves.claim(st, ws, 't1', 7, 6, 0, ctx());
  LH.moves.claim(st, ws, 't2', 2, null, 0, ctx());
  const res = LH.moves.processWaivers(st, ws, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 2), 't2'); assert.strictEqual(LH.moves.owner(st, 7), 't1'); assert.ok(!LH.moves.owner(st, 6));
  assert.ok(res.some(c => c.team === 't1' && c.add === 2 && c.status === 'lost'));
});
check('claims: when the first goes through, a later claim dropping the same player is skipped', () => {
  const st = fresh(); st.order = ['t1', 't2', 't3'];
  st.rosters.t3.push({ id: 2, slot: 'BN' }, { id: 7, slot: 'BN' }); LH.moves.drop(st, ws, 't3', 2, ctx()); LH.moves.drop(st, ws, 't3', 7, ctx());
  st.rosters.t1.push({ id: 6, slot: 'BN' });
  LH.moves.claim(st, ws, 't1', 2, 6, 0, ctx()); const second = LH.moves.claim(st, ws, 't1', 7, 6, 0, ctx());
  LH.moves.processWaivers(st, ws, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 2), 't1'); assert.ok(!LH.moves.owner(st, 7));
  assert.strictEqual(second.status, 'lost'); assert.ok(/no longer on your team/.test(second.note));
});
check('claims: the order can be changed, and a claim’s drop changed', () => {
  const st = fresh(); st.rosters.t3.push({ id: 2, slot: 'BN' }, { id: 7, slot: 'BN' }); LH.moves.drop(st, ws, 't3', 2, ctx()); LH.moves.drop(st, ws, 't3', 7, ctx());
  st.rosters.t1.push({ id: 6, slot: 'BN' }, { id: 3, slot: 'BN' });
  const a = LH.moves.claim(st, ws, 't1', 2, 6, 0, ctx()), b = LH.moves.claim(st, ws, 't1', 7, 6, 0, ctx());
  LH.moves.rankClaims(st, 't1', [b.id, a.id]); assert.strictEqual(b.rank, 1); assert.strictEqual(a.rank, 2);
  LH.moves.editClaim(st, ws, 't1', a.id, 3, undefined, ctx()); assert.strictEqual(a.drop, 3);
  LH.moves.processWaivers(st, ws, ctx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 7), 't1'); assert.strictEqual(LH.moves.owner(st, 2), 't1'); assert.ok(!LH.moves.owner(st, 6)); assert.ok(!LH.moves.owner(st, 3));
});

// ---- The kicker and defense bye-week swap (Kicker is on DEN, whose bye is week 13)
const sw = S.apply(ws, { 'waivers.byeSwap': true, 'waivers.byeDrop': false });
pl[8] = { n: 'Thursday K', pos: 'K', tm: 'DAL' }; pl[9] = { n: 'Best K', pos: 'K', tm: 'SEA' };
const swCtx = (extra) => ctx(Object.assign({ bestFree: (pos, ok) => [9, 4, 8].filter(id => pl[id].pos === pos && ok(id))[0] || null }, extra || {}));
const swapTeam = () => { const st = LH.moves.init({}, sw, teams.slice(0, 3)); st.rosters.t1.push({ id: 1, slot: 'K' }); st.order = ['t2', 't3', 't1']; return st; };
check('bye swap: a free agent fills in right away, in the same spot, free, and the team keeps its waiver place', () => {
  const st = swapTeam();
  const w = LH.moves.byeSwap(st, sw, 't1', 'K', 1, [4], false, swCtx());
  assert.strictEqual(w.status, 'active'); assert.strictEqual(w.temp, 4);
  assert.deepStrictEqual(st.rosters.t1.map(e => [e.id, e.slot]), [[4, 'K']]);
  assert.strictEqual(LH.moves.status(st, sw, 1, swCtx()), 'held');
  assert.throws(() => LH.moves.addFree(st, sw, 't2', 1, null, swCtx()));
  const tx = st.tx[st.tx.length - 1]; assert.strictEqual(tx.type, 'swap'); assert.strictEqual(tx.fee, 0);
  assert.deepStrictEqual(st.order, ['t2', 't3', 't1']);
});
check('bye swap: once a season per position, and only while he’s on his bye', () => {
  const st = swapTeam();
  LH.moves.byeSwap(st, sw, 't1', 'K', 1, [4], false, swCtx());
  assert.throws(() => LH.moves.byeSwap(st, sw, 't1', 'K', 4, [9], false, swCtx()), /isn’t on a bye|already used/);
  const st2 = swapTeam(); st2.rosters.t1 = [{ id: 4, slot: 'K' }];
  assert.throws(() => LH.moves.byeSwap(st2, sw, 't1', 'K', 4, [9], false, swCtx()), /isn’t on a bye/);
  const off = S.apply(sw, { 'waivers.byeSwap': false });
  assert.throws(() => LH.moves.byeSwap(swapTeam(), off, 't1', 'K', 1, [4], false, swCtx()), /doesn’t use/);
});
check('bye swap: a stand-in whose game has started is refused, and skipped by "the best one left"', () => {
  const st = swapTeam();
  assert.throws(() => LH.moves.byeSwap(st, sw, 't1', 'K', 1, [8], false, swCtx({ locked: id => id === 8 })), /game has already started/);
  const w = LH.moves.byeSwap(st, sw, 't1', 'K', 1, [], true, swCtx({ locked: id => id === 9 }));
  assert.strictEqual(w.temp, 4);
});
check('bye swap: a choice on waivers waits for the run; another team ahead of you can take him, then your next choice', () => {
  const st = swapTeam(); st.rosters.t3.push({ id: 4, slot: 'BN' }); LH.moves.drop(st, sw, 't3', 4, swCtx());
  const w = LH.moves.byeSwap(st, sw, 't1', 'K', 1, [4, 9], false, swCtx());
  assert.strictEqual(w.status, 'pending');   // 4 is on waivers, so nothing happens until the run (9 waits behind him)
  LH.moves.claim(st, sw, 't2', 4, null, 0, swCtx());
  LH.moves.processWaivers(st, sw, swCtx({ now: now0 + 3 * U.DAY }));
  assert.strictEqual(LH.moves.owner(st, 4), 't2'); assert.strictEqual(w.status, 'active'); assert.strictEqual(w.temp, 9);
  assert.ok(!st.claims.some(c => c.swap));   // the swap's stand-in claims were only for that run
});
check('bye swap: at the first waiver run after the week the kicker comes back and the stand-in goes on waivers', () => {
  const st = swapTeam(); LH.moves.byeSwap(st, sw, 't1', 'K', 1, [4], false, swCtx());
  const res = LH.moves.processWaivers(st, sw, swCtx({ week: 14, now: now0 + 5 * U.DAY }));
  assert.deepStrictEqual(st.rosters.t1.map(e => [e.id, e.slot]), [[1, 'K']]);
  assert.strictEqual(LH.moves.status(st, sw, 4, swCtx({ week: 14, now: now0 + 5 * U.DAY })), 'waivers');
  assert.ok(!(st.held || {})[1]); assert.ok(res.some(r => r.swapBack));
  assert.strictEqual(st.swaps[0].status, 'done');
  assert.ok(st.tx.filter(t => t.type === 'swap').every(t => t.fee === 0));
});
check('bye swap: it ends with the new week’s first waivers (Wednesday’s 3 AM run), not when the week rolls over Tuesday', () => {
  const roll = U.etToMs(2026, 12, 1, 3, 0), wed = U.etToMs(2026, 12, 2, 3, 0);
  const cal = (more) => swCtx(Object.assign({ rollover: w => (w === 13 ? roll : 0) }, more));
  const st = swapTeam(); LH.moves.byeSwap(st, sw, 't1', 'K', 1, [4], false, cal({ week: 13, now: U.etToMs(2026, 11, 28, 12, 0) }));
  assert.strictEqual(st.swaps[0].status, 'active');
  assert.strictEqual(LH.moves.swapBackAt(sw, st.swaps[0], cal({ week: 14 })), wed);
  LH.moves.processWaivers(st, sw, cal({ week: 14, now: roll + 5 * U.MIN }));
  assert.strictEqual(st.swaps[0].status, 'active', 'Tuesday 3:05 AM: still the stand-in');
  assert.ok(st.rosters.t1.some(e => e.id === 4) && (st.held || {})[1], 'the stand-in plays on, his own kicker still held');
  const res = LH.moves.processWaivers(st, sw, cal({ week: 14, now: wed + 5 * U.MIN }));
  assert.strictEqual(st.swaps[0].status, 'done', 'Wednesday 3:05 AM: back');
  assert.ok(res.some(r => r.swapBack)); assert.deepStrictEqual(st.rosters.t1.map(e => e.id), [1]);
});
check('roster limit: adding without a drop when full is refused in plain words', () => {
  const small = S.apply(ws, { 'roster.slots': { QB: 1, RB: 0, RBWR: 0, WR: 0, WRTE: 0, TE: 0, FLEX: 0, OP: 0, DST: 0, K: 0, BN: 0, IR: 0 } });
  const st = LH.moves.init({}, small, teams.slice(0, 2)); st.rosters.t1.push({ id: 2, slot: 'BN' });
  assert.throws(() => LH.moves.addFree(st, small, 't1', 5, null, ctx()), /pick someone to drop/);
});
check('pickup fees after the free ones', () => {
  const ms = S.apply(ws, { 'money.enabled': true, 'money.freeMoves': 1, 'money.moveFee': 5 });
  const st = LH.moves.init({}, ms, teams.slice(0, 2));
  assert.strictEqual(LH.moves.addFree(st, ms, 't1', 5, null, ctx()).fee, 0);
  assert.strictEqual(LH.moves.addFree(st, ms, 't1', 3, null, ctx()).fee, 5);
});

// ---- Trades
check('trade: offer, accept, players swap', () => {
  const st = fresh(); st.rosters.t1.push({ id: 2, slot: 'RB' }); st.rosters.t2.push({ id: 3, slot: 'WR' });
  const t = LH.moves.propose(st, ws, 't1', 't2', [2], [3], ctx());
  LH.moves.respond(st, ws, 't2', t.id, true, ctx());
  assert.strictEqual(LH.moves.owner(st, 2), 't2'); assert.strictEqual(LH.moves.owner(st, 3), 't1'); assert.strictEqual(t.status, 'done');
});
check('trade: a player who already played waits for the week to end', () => {
  const st = fresh(); st.rosters.t1.push({ id: 2, slot: 'RB' }); st.rosters.t2.push({ id: 3, slot: 'WR' });
  const t = LH.moves.propose(st, ws, 't1', 't2', [2], [3], ctx());
  LH.moves.respond(st, ws, 't2', t.id, true, ctx({ locked: id => id === 2 }));
  assert.strictEqual(t.status, 'waiting'); assert.strictEqual(LH.moves.owner(st, 2), 't1');
  LH.moves.settleTrades(st, ws, ctx({ now: now0 + 6 * U.DAY }));
  assert.strictEqual(t.status, 'done');
});
check('trade: league vote can veto', () => {
  const vs = S.apply(ws, { 'trades.review': 'vote', 'trades.vetoVotes': 1 });
  const st = LH.moves.init({}, vs, teams.slice(0, 3)); st.rosters.t1.push({ id: 2, slot: 'RB' }); st.rosters.t2.push({ id: 3, slot: 'WR' });
  const t = LH.moves.propose(st, vs, 't1', 't2', [2], [3], ctx()); LH.moves.respond(st, vs, 't2', t.id, true, ctx());
  assert.throws(() => LH.moves.vote(st, vs, 't1', t.id, true, ctx()), /can.t vote/);
  LH.moves.vote(st, vs, 't3', t.id, true, ctx()); assert.strictEqual(t.status, 'vetoed'); assert.strictEqual(LH.moves.owner(st, 2), 't1');
});
check('commissioner can undo a pickup (it stays in the log, marked undone, with the note)', () => {
  const st = fresh(); st.rosters.t1.push({ id: 2, slot: 'BN' });
  const tx = LH.moves.addFree(st, ws, 't1', 5, 2, ctx());
  const u = LH.moves.undo(st, ws, tx.id, ctx(), { note: 'Picked up by mistake' });
  assert.strictEqual(LH.moves.owner(st, 5), ''); assert.strictEqual(LH.moves.owner(st, 2), 't1', 'the player dropped comes back');
  assert.ok(tx.undone && !tx.keepCount && tx.undoId); assert.strictEqual(u.type, 'undo'); assert.strictEqual(u.undid, tx.id); assert.strictEqual(u.note, 'Picked up by mistake');
  assert.throws(() => LH.moves.undo(st, ws, tx.id, ctx()), /can.t be undone/, 'only once');
});
check('commissioner can undo a trade (both teams), keeping it in their counts, unless a player has moved on since', () => {
  const st = fresh(); st.rosters.t1.push({ id: 2, slot: 'RB' }); st.rosters.t2.push({ id: 3, slot: 'WR' });
  const t = LH.moves.propose(st, ws, 't1', 't2', [2], [3], ctx()); LH.moves.respond(st, ws, 't2', t.id, true, ctx());
  const side = st.tx.filter(x => x.type === 'trade')[0];
  LH.moves.undo(st, ws, side.id, ctx(), { keep: true });
  assert.strictEqual(LH.moves.owner(st, 2), 't1'); assert.strictEqual(LH.moves.owner(st, 3), 't2');
  assert.ok(st.tx.filter(x => x.type === 'trade').every(x => x.undone && x.keepCount), 'both sides undone, still counting');
  assert.strictEqual(st.tx.filter(x => x.type === 'undo').length, 2);
  // another trade, then one of its players is dropped: it can't be undone
  const st2 = fresh(); st2.rosters.t1.push({ id: 2, slot: 'RB' }); st2.rosters.t2.push({ id: 3, slot: 'WR' });
  const t2 = LH.moves.propose(st2, ws, 't1', 't2', [2], [3], ctx()); LH.moves.respond(st2, ws, 't2', t2.id, true, ctx());
  LH.moves.drop(st2, ws, 't2', 2, ctx());
  assert.throws(() => LH.moves.undo(st2, ws, st2.tx.filter(x => x.type === 'trade')[0].id, ctx()), /isn.t on .* anymore/);
});

// ---- Draft
check('snake order flips every round; third-round flip repeats round 2', () => {
  const d = LH.draft.create(s, teams.slice(0, 3));
  assert.deepStrictEqual([0, 1, 2, 3, 4, 5].map(n => LH.draft.teamAt(d, n).team), ['t1', 't2', 't3', 't3', 't2', 't1']);
  d.type = '3rr'; assert.deepStrictEqual([6, 7, 8, 9, 10, 11].map(n => LH.draft.teamAt(d, n).team), ['t3', 't2', 't1', 't1', 't2', 't3']);
});
check('draft: picks, wrong team refused, clock runs out and the app picks', () => {
  const d = LH.draft.create(S.apply(s, { 'draft.clock': 60 }), teams.slice(0, 2));
  const dctx = (extra) => Object.assign({ info: id => pl[id], now: 1000 }, extra || {});
  LH.draft.start(d, 1000);
  assert.throws(() => LH.draft.pick(d, s, 't2', 2, dctx()), /isn.t your pick/);
  LH.draft.pick(d, s, 't1', 2, dctx());
  const auto = LH.draft.tick(d, s, dctx({ now: 1000 + 61000 }), [2, 3, 5, 1, 4]);
  assert.strictEqual(auto.length, 1); assert.strictEqual(auto[0].player, 3); assert.ok(auto[0].auto);
});
check('draft: keepers fill their round’s pick', () => {
  const ks = S.apply(s, { 'keepers.max': 1, 'keepers.cost': 'round' });
  const d = LH.draft.create(ks, teams.slice(0, 2));
  LH.draft.placeKeepers(d, ks, [{ team: 't2', player: 5, round: 2 }]);
  assert.strictEqual(d.picks[0].round, 2); assert.strictEqual(d.picks[0].team, 't2'); assert.strictEqual(LH.draft.taken(d)[5], 't2');
});
check('draft: a set keeper round; the snake can skip it so nobody picks last on both sides of it', () => {
  const twelve = Array.from({ length: 12 }, (_, i) => ({ id: 't' + (i + 1), name: 'Team ' + (i + 1) }));
  const first = (d, round) => LH.draft.teamAt(d, (round - 1) * 12).team, last = (d, round) => LH.draft.teamAt(d, round * 12 - 1).team;
  const skip = S.apply(s, { 'keepers.max': 1, 'keepers.cost': 'fixed', 'keepers.round': 8, 'draft.keeperSnake': 'skip' });
  const d = LH.draft.create(skip, twelve);
  assert.strictEqual(last(d, 7), 't12'); assert.strictEqual(first(d, 9), 't12', 'round 9 starts where round 7 ended');
  assert.strictEqual(last(d, 9), 't1'); assert.strictEqual(first(d, 10), 't1');
  LH.draft.placeKeepers(d, skip, [{ team: 't3', player: 5, round: LH.draft.keeperRound(skip, 2, false) }]);
  assert.strictEqual(d.picks[0].round, 8); assert.strictEqual(d.picks[0].team, 't3');
  const plain = S.apply(skip, { 'draft.keeperSnake': 'snake' }), d2 = LH.draft.create(plain, twelve);
  assert.strictEqual(last(d2, 7), 't12'); assert.strictEqual(last(d2, 9), 't12', 'like any other round: last in 7 and 9');
  const none = LH.draft.create(S.apply(s, { 'keepers.max': 1, 'keepers.cost': 'round' }), twelve);
  assert.strictEqual(first(none, 9), 't1', 'without a keeper round, nothing changes');
});
check('auction: nominate, bid, sold to the high bidder', () => {
  const as = S.apply(s, { 'draft.type': 'auction', 'draft.budget': 200 });
  const d = LH.draft.create(as, teams.slice(0, 2)); LH.draft.start(d, 0);
  LH.draft.nominate(d, as, 't1', 2, 5, { now: 0 }); LH.draft.bid(d, as, 't2', 40, { now: 1000 });
  assert.throws(() => LH.draft.bid(d, as, 't1', 40, { now: 2000 }), /Bid more than/);
  LH.draft.tick(d, as, { now: 999999, info: id => pl[id] }, []);
  assert.strictEqual(d.picks[0].team, 't2'); assert.strictEqual(d.auction.budgets.t2, 160);
});

// ---- Weeks and scores
check('the week rolls over on Tuesday after the last game; This Week can hold until 5 PM', () => {
  const hs = S.apply(s, { 'display.holdLastWeek': true });
  const nfl = { weeks: { 12: { DEN: { at: U.etToMs(2026, 11, 29, 13, 0) }, KC: { at: U.etToMs(2026, 11, 30, 20, 15) } },
                         13: { DEN: { at: U.etToMs(2026, 12, 6, 13, 0) }, KC: { at: U.etToMs(2026, 12, 3, 20, 15) } } } };
  const cal = LH.week.calendar(hs, nfl);
  const tueMorning = U.etToMs(2026, 12, 1, 10, 0), tueNight = U.etToMs(2026, 12, 1, 18, 0), monNight = U.etToMs(2026, 11, 30, 22, 0);
  assert.strictEqual(LH.week.current(cal, monNight), 12); assert.strictEqual(LH.week.current(cal, tueMorning), 13);
  assert.strictEqual(LH.week.shown(cal, tueMorning, 13, hs), 12); assert.strictEqual(LH.week.shown(cal, tueNight, 13, hs), 13);
});
check('team score: live projection, bench, and bench counts in the playoffs', () => {
  const bs = S.apply(s, { 'lineup.bestBall': 'playoffs' });
  const rows = { 1: { pos: 'QB', a: 10, p: 20, r: 0 }, 2: { pos: 'QB', a: 25, p: 18, r: 0 }, 3: { pos: 'RB', a: 5, p: 10, r: 0.5 } };
  const r = [{ id: 1, slot: 'QB' }, { id: 2, slot: 'BN' }, { id: 3, slot: 'RB' }];
  const reg = LH.week.teamScore(bs, 10, r, id => rows[id]);
  assert.strictEqual(reg.actual, 15); assert.strictEqual(reg.proj, 20); assert.strictEqual(reg.benchPts, 25);
  const po = LH.week.teamScore(bs, 15, r, id => rows[id]);
  assert.ok(po.bestBall); assert.strictEqual(po.actual, 30, 'the bench QB counts in the playoffs');
});
check('Eastern time: daylight saving handled', () => {
  assert.strictEqual(U.et(Date.UTC(2026, 6, 4, 16, 0)).h, 12); assert.strictEqual(U.et(Date.UTC(2026, 11, 4, 17, 0)).h, 12);
  assert.strictEqual(U.when(U.etToMs(2026, 11, 29, 13, 0)), 'Sun 1:00 PM');
});
check('playoffs by division: each division has its own bracket, and the division champions meet', () => {
  const dv = Object.assign(S.apply(s, { 'playoffs.teams': 8, 'playoffs.byDivision': true }), {});
  dv.playoffs.divCount = 2;
  const standings = teams.map((t, i) => ({ id: t.id, division: t.division, rank: i + 1 })).sort((a, b) => (Number(b.id.slice(1)) % 2) - (Number(a.id.slice(1)) % 2) || Number(a.id.slice(1)) - Number(b.id.slice(1)));
  const seeds = LH.season.seeds(dv, standings);
  assert.strictEqual(seeds.length, 8); assert.strictEqual(seeds.filter(x => x.division === 'A').length, 4);
  const pts = (team) => 200 - Number(team.slice(1)) * 10;
  const b = LH.season.bracket(dv, seeds, (team, weeks) => pts(team) * weeks.length, () => true);
  assert.strictEqual(b.rounds.length, 3); assert.strictEqual(b.rounds[1].name, 'Division Finals');
  // every game before the title game is between teams of the same division
  const div = U.byKey(teams, 'id');
  b.rounds.slice(0, 2).forEach(r => r.games.filter(g => g.kind !== 'third').forEach(g => assert.strictEqual(div[g.a.team].division, div[g.b.team].division)));
  const fin = b.rounds[2].games.filter(g => g.kind === 'final')[0];
  assert.notStrictEqual(div[fin.a.team].division, div[fin.b.team].division);
  assert.strictEqual(b.champion, 't1');
  // three divisions of 2: three division finals (and an empty spot where a fourth division would be, so every game keeps
  // its place in the bracket), then the champions (one of them with a bye)
  const three = S.apply(s, { 'playoffs.teams': 6, 'playoffs.byDivision': true }); three.playoffs.divCount = 3;
  const t3 = teams.slice(0, 6).map((t, i) => ({ id: t.id, division: ['X', 'Y', 'Z'][i % 3] }));
  const b3 = LH.season.bracket(three, LH.season.seeds(three, t3), (team, weeks) => pts(team) * weeks.length, () => true);
  assert.strictEqual(b3.rounds.length, S.playoffWeeks(three).length); assert.strictEqual(b3.rounds[0].games.filter(g => !g.bye).length, 3); assert.strictEqual(b3.rounds[0].games.length, 4);
  assert.ok(b3.champion);
});

// ---- Money
check('money: weekly prize split on a tie, fees after the free ones, balances', () => {
  const ms = S.apply(s, { 'money.enabled': true, 'money.entry': 100, 'money.weeklyPrize': 20, 'money.freeMoves': 0, 'money.moveFee': 5, 'money.payouts': { champion: [100], points: [] } });
  const two = teams.slice(0, 2);
  const out = LH.money.summary(ms, two, { 1: { t1: 90, t2: 90 } }, [{ type: 'add', team: 't1', at: 1 }], [], { champion: ['t2'], points: [] }, [{ team: 't1', amount: 100 }]);
  const t1 = out.teams[0], t2 = out.teams[1];
  // the pot: 200 in entries + 5 in fees − 20 in weekly prizes = 185, all to the champion
  assert.strictEqual(t1.weekly, 10); assert.strictEqual(t1.moveFees, 5); assert.strictEqual(t2.prizes, 185);
  assert.strictEqual(t1.balance, 10 - 105 + 100); assert.strictEqual(t2.balance, 195 - 100);
  const win = LH.money.summary(LH.settings.apply(ms, { 'money.feesTo': 'winners' }), two, { 1: { t1: 90, t2: 90 } }, [{ type: 'add', team: 't1', at: 1 }], [], { champion: ['t2'], points: ['t1'] }, []);
  assert.strictEqual(win.teams[1].prizes, 180 + 2.5, 'fees split between the champion and the points winner');
});
check('money: moves before the first game are free unless the league counts everything after the draft', () => {
  const ms = S.apply(s, { 'money.enabled': true, 'money.freeMoves': 1, 'money.moveFee': 5, 'money.tradeFee': 2 });
  const two = teams.slice(0, 2), start = 1000;
  // t1: a pickup and a trade before the first game, then three pickups (one undone); t2: two moves from ESPN from before
  // the app (stored at the fee they came in with) and one of its own
  const tx = [{ type: 'add', team: 't1', at: 10 }, { type: 'trade', team: 't1', at: 20 }, { type: 'add', team: 't1', at: 1100 },
    { type: 'claim', team: 't1', at: 1200 }, { type: 'add', team: 't1', at: 1300, undone: true }, { type: 'add', team: 't1', at: 1400 },
    { type: 'add', team: 't2', at: 30, imported: true, fee: 0 }, { type: 'add', team: 't2', at: 1050, imported: true, fee: 7 }, { type: 'add', team: 't2', at: 1500 }];
  const on = LH.money.summary(ms, two, {}, tx, [], null, [], 0, { seasonStart: start, importRule: { freeMoves: 1, moveFee: 7 } });
  assert.deepStrictEqual([on.teams[0].moves, on.teams[0].moveFees, on.teams[0].trades, on.teams[0].tradeFees], [3, 10, 0, 0]);
  // (t2's ESPN pickup after the first game is its first that counts: free by the rule then, whatever it came in with)
  assert.deepStrictEqual([on.teams[1].moves, on.teams[1].moveFees], [2, 5]);
  const off = LH.money.summary(S.apply(ms, { 'money.freeBeforeSeason': false }), two, {}, tx, [], null, [], 0, { seasonStart: start, importRule: { freeMoves: 1, moveFee: 7 } });
  assert.deepStrictEqual([off.teams[0].moves, off.teams[0].moveFees, off.teams[0].trades, off.teams[0].tradeFees], [4, 15, 1, 2]);
  assert.deepStrictEqual([off.teams[1].moves, off.teams[1].moveFees], [3, 12]);
  // (with no first game to go by, or no rule for the ESPN moves, nothing changes from before)
  const none = LH.money.summary(ms, two, {}, tx, [], null, []);
  assert.deepStrictEqual([none.teams[0].moves, none.teams[1].moves, none.teams[1].moveFees], [4, 3, 12]);
  assert.strictEqual(S.apply(s, {}).money.freeBeforeSeason, true, 'on unless the league turns it off');
  const rules = LH.rulesTables(ms, 12, 2).filter(x => x.id === 'money')[0].rows;
  assert.ok(rules.some(r => r[0] === 'Before the First Game' && r[1] === 'Pickups and trades are free'));
});
check('money: the commissioner changes a team’s transaction count, or undoes a move and keeps it in the count', () => {
  const ms = S.apply(s, { 'money.enabled': true, 'money.freeMoves': 1, 'money.moveFee': 5, 'money.tradeFee': 2 });
  const two = teams.slice(0, 2), fix = (team, at, delta) => ({ type: 'fix', team, at, fix: { kind: 'count', delta } });
  // t1: four pickups ($15: the first is free), then 2 fewer (back to 2 and $5), then a pickup (its 3rd: $5 more)
  const tx = [{ type: 'add', team: 't1', at: 10 }, { type: 'add', team: 't1', at: 20 }, { type: 'claim', team: 't1', at: 30 }, { type: 'add', team: 't1', at: 40 },
    fix('t1', 50, -2), { type: 'add', team: 't1', at: 60 },
    // t2: a pickup undone but kept in the count, one undone and not kept, then 3 more from the commissioner, then 10 fewer
    { type: 'add', team: 't2', at: 10, undone: true, keepCount: true }, { type: 'add', team: 't2', at: 20, undone: true }, fix('t2', 30, 3), fix('t2', 40, -10)];
  const m = LH.money.summary(ms, two, {}, tx, [], null, []);
  assert.deepStrictEqual([m.teams[0].moves, m.teams[0].moveFees], [3, 10]);
  assert.deepStrictEqual([m.teams[1].moves, m.teams[1].moveFees], [0, 0], 'never below zero');
  assert.deepStrictEqual(LH.money.txCounts(ms, two, tx).t1, { moves: 3, trades: 0, fees: 10 });
  assert.deepStrictEqual(LH.money.txCounts(ms, two, tx.slice(6, 9)).t2, { moves: 4, trades: 0, fees: 15 }, 'the kept one (free) and 3 more');
  // pickup limits go by the same count
  assert.strictEqual(LH.moves.addsCount({ tx }, 't1', 1).season, 3);
  assert.strictEqual(LH.moves.addsCount({ tx: tx.slice(6, 9) }, 't2', 1).season, 4);
  // a pickup the commissioner made for a team counts only when the commissioner said so (a drop never does)
  const cm = [{ type: 'commish', team: 't1', at: 10, adds: [5], drops: [], counts: true }, { type: 'commish', team: 't1', at: 20, adds: [6], drops: [] },
    { type: 'commish', team: 't1', at: 30, adds: [], drops: [7], counts: true }, { type: 'add', team: 't1', at: 40, adds: [8], drops: [] }];
  assert.deepStrictEqual(LH.money.txCounts(ms, two, cm).t1, { moves: 2, trades: 0, fees: 5 }, 'the counted one (free: the first) and the pickup after it ($5)');
  assert.strictEqual(LH.moves.addsCount({ tx: cm }, 't1', 1).season, 2);
});
check('money: whole-dollar prizes the way the commissioner picks, and it all still adds up', () => {
  const ms = S.apply(s, { 'money.enabled': true, 'money.entry': 100, 'money.weeklyPrize': 50, 'money.payouts': { champion: [55, 45], points: [] } });
  const three = teams.slice(0, 3), res = { 1: { t1: 90, t2: 90, t3: 90 } }, places = { champion: ['t1', 't2'], points: [] };
  const cents = LH.money.summary(ms, three, res, [], [], places, []);
  assert.strictEqual(cents.teams[0].weekly, 16.67); assert.strictEqual(cents.leftover, 0);
  const down = LH.money.summary(S.apply(ms, { 'money.rounding': 'down' }), three, res, [], [], places, []);
  // pot 300 − 50 weekly = 250: 137.50 and 112.50, rounded down; the weekly 16.67s become 16s
  assert.deepStrictEqual(down.teams.map(t => t.weekly), [16, 16, 16]); assert.strictEqual(down.teams[0].prizes, 137); assert.strictEqual(down.teams[1].prizes, 112);
  assert.strictEqual(down.leftover, 3);
  const near = LH.money.summary(S.apply(ms, { 'money.rounding': 'nearest' }), three, res, [], [], places, []);
  assert.strictEqual(U.sum(near.teams, t => t.weekly + t.prizes), 300, 'nearest still pays out the whole pot');
  assert.ok(near.teams.every(t => t.weekly % 1 === 0 && t.prizes % 1 === 0)); assert.strictEqual(near.leftover, 0);
  assert.deepStrictEqual(near.places.champion, [near.teams[0].prizes, near.teams[1].prizes]);
  const carry = LH.money.summary(S.apply(ms, { 'money.rounding': 'carry' }), three, res, [], [], places, [], 4);
  assert.strictEqual(carry.pot, 304); assert.strictEqual(carry.prizePool, 254);
});
check('money: a keeper fee line knows the player and the round', () => {
  const ms = S.apply(s, { 'money.enabled': true, 'money.keeperFees': [50, 40, 30], 'keepers.max': 1 });
  const out = LH.money.summary(ms, teams.slice(0, 2), {}, [], [{ team: 't1', player: 99, lastRound: 2 }], null, []);
  assert.deepStrictEqual(out.teams[0].keepers, [{ id: 99, round: 2, fee: 40 }]);
});
check('rules tables: house rules first, then tables from the settings', () => {
  const t = S.apply(s, { 'rules.notes': '- Be nice\nPay on time', 'money.enabled': true, 'money.entry': 100, 'waivers.byeSwap': true });
  const tabs = LH.rulesTables(t, 12, 2);
  assert.deepStrictEqual(tabs.map(x => x.id), ['house', 'league', 'lineup', 'scoring', 'moves', 'draft', 'money']);
  assert.deepStrictEqual(tabs[0].list, ['Be nice', 'Pay on time']);
  assert.ok(tabs.filter(x => x.id === 'moves')[0].rows.some(r => r[0] === 'Bye-Week Swap'));
  assert.ok(!LH.rulesTables(s, 10).some(x => x.id === 'house' || x.id === 'money'));
});

console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
process.exit(failed ? 1 : 0);
