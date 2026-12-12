/*
 * League engine, part 10: weeks and scores. Which NFL week it is, when each player locks, and a team's score for a
 * week (live during games, final after), including "bench counts" weeks where the best possible lineup counts.
 *   nfl = { weeks: { "13": { TEAM: { opp, home, at (kickoff ms) } } }, byes: { TEAM: week }, live: { TEAM: { s, d, r, sc } } }
 *   rows(id) = { pos, a (points), p (projection), r (share of game left), started, out } for this week
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup, V = LH.live;
  const W = LH.week = {};
  const GAME = 4 * U.HOUR;   // a game is over about 4 hours after kickoff (the scoreboard says for sure)

  // { week: { first, last, rollover, hold } } from the NFL schedule
  W.calendar = (s, nfl) => {
    const out = {};
    Object.keys((nfl && nfl.weeks) || {}).forEach(w => {
      const times = Object.keys(nfl.weeks[w]).map(t => nfl.weeks[w][t].at).filter(Boolean);
      if (!times.length) return;
      const first = Math.min.apply(null, times), last = Math.max.apply(null, times);
      out[w] = { first, last, end: last + GAME, rollover: U.nextEt(last + GAME, s.league.rolloverDay, s.league.rolloverHour),
        hold: s.display.holdLastWeek ? U.nextEt(last + GAME, s.display.holdDay, s.display.holdHour) : 0 };
    });
    return out;
  };
  // The week the league is in: the first one that hasn't rolled over yet (0 before the season, null after)
  W.current = (cal, now) => {
    const weeks = Object.keys(cal).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < weeks.length; i++) if (now < cal[weeks[i]].rollover) return weeks[i];
    return null;
  };
  // The week This Week shows: the finished week until the hold time, if the league uses it
  W.shown = (cal, now, current, s) => {
    if (!current) return current;
    const prev = cal[current - 1];
    if (s.display.holdLastWeek && prev && prev.hold && now < prev.hold && current - 1 >= s.schedule.startWeek) return current - 1;
    return current;
  };
  W.game = (nfl, week, tm) => ((nfl && nfl.weeks && nfl.weeks[week]) || {})[tm] || null;
  W.onBye = (nfl, week, tm) => !!tm && tm !== 'FA' && !W.game(nfl, week, tm) && !!(nfl && nfl.weeks && nfl.weeks[week]);
  // Whether a player's spot is locked this week
  W.locked = (s, nfl, cal, week, tm, now) => {
    if (s.lineup.lock === 'week') { const c = cal[week]; return !!c && now >= c.first; }
    const g = W.game(nfl, week, tm);
    return !!g && !!g.at && now >= g.at;
  };
  // Share of a team's game left (0 to 1): from the live scoreboard when it's fresh, otherwise by the kickoff time
  W.gameLeft = (nfl, week, tm, now) => {
    const g = W.game(nfl, week, tm);
    if (!g) return 0;                      // bye: nothing left to play
    const live = nfl.live && nfl.live[tm];
    if (live && live.week === week) {
      if (live.s === 'post') return 0;
      if (live.s === 'pre') return 1;
      if (live.r != null) return U.clamp(live.r, 0.01, 1);
    }
    if (!g.at || now < g.at) return 1;
    return U.clamp(1 - (now - g.at) / (3.25 * U.HOUR), 0, 1);
  };

  // A team's score for a week. roster: [{ id, slot }]; rows(id) as above.
  W.teamScore = (s, week, roster, rows) => {
    const bestBall = S.bestBallWeek(s, week);
    const info = (id) => rows(id) || {};
    let starters;
    if (bestBall) starters = L.best(S.starterSlots(s), roster.filter(e => e.slot !== 'IR').map(e => e.id), info, id => V.player(info(id)));
    else starters = L.startersOf(roster);
    const list = (cond) => roster.filter(cond).map(e => Object.assign({ id: e.id, slot: starters[e.id] || e.slot }, info(e.id)));
    const st = list(e => starters[e.id] != null), bench = list(e => starters[e.id] == null);
    const t = V.team(st);
    // (a team with nobody in its lineup, like every team before the draft, isn't done: there's nothing to finish)
    const left = st.some(p => U.num(p.r) > 0);
    return { actual: t.actual, proj: t.proj, done: !left && st.some(p => p && p.id), bestBall, starters: L.ordered(s, starters).map(x => x.id ? Object.assign({}, st.filter(p => p.id === x.id)[0], { slot: x.slot }) : { slot: x.slot, id: null }),
      bench: bench.map(p => Object.assign(p, { slot: p.slot === 'IR' ? 'IR' : 'BN' })), benchPts: U.round(U.sum(bench, p => U.num(p.a)), 2) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
