/*
 * Server, part 4: the league. Loads the saved documents, works out the week, keeps scores up to date, rolls over to
 * the next week, and builds what the app shows. Documents:
 *   league   { settings, teams: [{ id, name, abbrev, logo, division }], divisions: [{ id, name }], history, espn }
 *   state    { week, rosters, waivers, claims, trades, tx, faab, order, auto: { teamId: true } }
 *   season   { schedule: { week: [[a, b]] }, results: { week: { team: pts } }, bench: {…}, lineups: { week: { team: roster } },
 *              final: { week: ms }, keepers: [], payments: [] }
 *   stats_<week>  { at, rows: { playerId: { n, pos, tm, inj, j, a: {stats}, p: {stats} } } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, D = LH.data, W = LH.week, M = LH.moves, L = LH.lineup, V = LH.live, SE = LH.season;
  const G = LH.league = {};

  G.load = () => {
    const league = ST.get('league');
    if (!league) return null;
    league.settings = S.normalize(league.settings);
    // (how many divisions have teams, for playoffs by division)
    league.settings.playoffs.divCount = U.uniq((league.teams || []).map(t => t.division || '').filter(Boolean)).length;
    return league;
  };
  G.state = () => ST.get('state', null);
  G.seasonDoc = () => ST.get('season', { schedule: {}, results: {}, bench: {}, lineups: {}, final: {}, keepers: [], payments: [] });

  // ---- Time: which week, and when things lock
  // (after the league's last week, even when the NFL plays another, the league has no current week: its season is over)
  G.clock = (league, now) => {
    const s = league.settings, nfl = D.nfl(s.league.season);
    const cal = W.calendar(s, nfl);
    let current = W.current(cal, now);
    if (current && current > S.lastWeek(s)) current = null;
    return { nfl, cal, current, shown: W.shown(cal, now, current, s), now };
  };
  // The preseason: after Start the Next Season and until the draft is done, My Team shows last season's team (to look
  // at, and to pick keepers from), and nobody adds, drops, trades, or changes a lineup. A brand-new league is in its
  // preseason until its first draft too. (A league on ESPN, or copying one, follows ESPN instead.)
  G.preseason = (league, st) => {
    const s = league.settings; st = st || {};
    if (s.league.mode === 'espn' || s.data.mirror) return false;
    if (st.lastYear) return true;
    const d = ST.get('draft');
    return !(d && d.status === 'done') && !Object.keys(st.rosters || {}).some(t => (st.rosters[t] || []).length);
  };
  // Why a manager can't add, drop, trade, or change a lineup right now ('' when they can): in the preseason, and once
  // the league's last game is over (even when the NFL has another week)
  G.closed = (league, st, sd, clk) => {
    if (G.preseason(league, st)) return 'Adds, drops, trades, and lineups open once the draft is done.';
    // (by the NFL's schedule for the league's last week: without the schedule, nothing closes)
    const c = clk.cal[S.lastWeek(league.settings)];
    if (c && clk.now >= c.end) return 'The season is over. Adds, drops, and trades open again after next season’s draft.';
    return '';
  };
  // Everything the engine needs to know about players this week
  G.ctx = (league, st, clk, by, week) => {
    const s = league.settings, wk = week || clk.current;
    const uni = D.universe(s.league.season).p;
    const rows = G.rows(league, st, clk, wk);
    const info = (id) => {
      const r = rows[id], u = uni[id];
      if (!r && !u) return null;
      return { n: (r && r.n) || (u && u[0]), pos: (r && r.pos) || (u && u[1]), tm: (r && r.tm) || (u && u[2]), inj: (r && r.inj) || '', j: (r && r.j) || '', out: r && (r.inj === 'O' || r.inj === 'IR' || r.inj === 'SSPD') };
    };
    return { info, now: clk.now, week: wk, by: by || '', teamName: (id) => (league.teams.filter(t => t.id === id)[0] || {}).name || 'that team',
      locked: (id) => { const p = info(id); return !!p && W.locked(s, clk.nfl, clk.cal, wk, p.tm, clk.now); },
      // why a locked player can't move: 'week' (lineups lock for the whole week), 'over' (his game is over), or 'started'
      lockWhy: (id) => { const p = info(id); if (!p) return ''; if (s.lineup.lock === 'week') return 'week'; const l = (D.live.cached || {})[p.tm]; return l && l.s === 'post' ? 'over' : 'started'; },
      byeWeek: (id) => { const p = info(id); return p ? clk.nfl.byes[p.tm] : null; },
      // the best projected player at a position who passes ok(id) (a bye-week swap's "best one left")
      bestFree: (pos, ok) => {
        const ids = Object.keys(uni).filter(id => uni[id][1] === pos && ok(Number(id)));
        if (!ids.length) return null;
        const r = D.lookup(s.league.season, wk, ids, G.keepStats(s)), pts = (id) => LH.scoring.points((r[id] || {}).p, s.scoring, true) || 0;
        ids.sort((a, b) => (pts(b) - pts(a)) || (uni[b][3] - uni[a][3]));
        return Number(ids[0]);
      },
      // when a week rolls over, and whether a player had a game that week (for the game lock's waivers)
      rollover: (w) => { const c = clk.cal[w]; return c ? c.rollover : 0; },
      playedIn: (id, w) => { const p = info(id); return !!p && (s.lineup.lock === 'week' ? !!clk.cal[w] : !!W.game(clk.nfl, w, p.tm)); } };
  };

  // ---- Stats for a week: everyone on a roster (and anyone just moved), refreshed every 2 minutes during games
  G.keepStats = (s) => U.uniq(LH.scoring.needs(s.scoring).concat(D.LINE_STATS));
  G.rows = (league, st, clk, week) => {
    // (no week, like after the league's last game or before its first: nothing to look up)
    if (!week) return {};
    const s = league.settings, name = 'stats_' + week;
    const past = ((ST.get('season') || {}).lineups || {})[week] || {};
    // everyone on a roster now, plus everyone who was in that week's saved lineups
    const ids = U.uniq([].concat.apply([], Object.keys(st.rosters).map(t => st.rosters[t].map(e => Number(e.id))))
      .concat([].concat.apply([], Object.keys(past).map(t => past[t].map(e => Number(e.id))))));
    // the same request reuses what it already looked up (unless someone new joined a roster since)
    const memo = (G._rows = G._rows || {})[week];
    if (memo && Date.now() - memo.t < 60000 && ids.every(id => memo.rows[id])) return memo.rows;
    const saved = ST.get(name);
    const missing = ids.filter(id => !saved || !saved.rows[id]);
    const wk = (clk.nfl.weeks || {})[week] || {};
    const gameOn = Object.keys(wk).some(t => wk[t].at && clk.now >= wk[t].at && clk.now <= wk[t].at + 4.5 * U.HOUR);
    // only the stats the scoring uses are kept, so new scoring (like an added stat) means getting them again
    const sig = G.keepStats(s).sort((a, b) => a - b).join(',');
    const fresh = saved && saved.sig === sig && clk.now - saved.at < (gameOn ? 2 * U.MIN : (week === clk.current ? 30 * U.MIN : 6 * U.HOUR));
    let rows = saved ? saved.rows : {};
    if (!fresh || missing.length) {
      try {
        const got = D.lookup(s.league.season, week, fresh ? missing : ids.concat(Object.keys(rows).map(Number)), G.keepStats(s));
        rows = Object.assign({}, rows, got);
        // Locking it in: a week that's over keeps its last stats (re-checked for ESPN's stat corrections)
        ST.put(name, { at: clk.now, sig, rows });
      } catch (e) { if (!saved) throw e; }
    }
    G._rows[week] = { t: Date.now(), rows };
    return rows;
  };
  // The commissioner's changes to players' stats or points in a week (sd.fixStats[week][player] = { a: his stats,
  // pts: his points, or null to go by the stats }), laid over the stats from ESPN (or Sleeper), which keep coming in
  G.withFixes = (rows, sd, week) => {
    const fx = ((sd && sd.fixStats) || {})[week];
    if (!fx || !Object.keys(fx).length) return rows;
    const out = Object.assign({}, rows);
    Object.keys(fx).forEach(id => { const f = fx[id] || {}; out[id] = Object.assign({}, rows[id] || {}, f.a ? { a: f.a } : {}, { fx: f }); });
    return out;
  };
  // One player's numbers for a week, ready for the engine and the app (fx: the commissioner changed them)
  G.row = (league, clk, week, id, rows) => {
    const s = league.settings, r = rows[id] || {}, uni = D.universe(s.league.season).p[id] || [];
    const tm = r.tm || uni[2] || '';
    const g = W.game(clk.nfl, week, tm), live = (D.live.cached || {})[tm];
    const left = week < clk.current ? 0 : W.gameLeft(Object.assign({}, clk.nfl, { live: D.live.cached }), week, tm, clk.now);
    const fx = r.fx || null, pts = fx && fx.pts != null ? U.round(U.num(fx.pts), 2) : LH.scoring.points(r.a, s.scoring);
    return { id: Number(id), n: r.n || uni[0] || 'Player ' + id, pos: r.pos || uni[1] || '', tm, inj: r.inj || '', j: r.j || '',
      a: pts, p: LH.scoring.points(r.p, s.scoring, true), r: fx ? 0 : left, fx: fx ? (fx.pts != null ? 'pts' : 'stats') : undefined,
      started: !!g && clk.now >= g.at || !!fx, out: r.inj === 'O' || r.inj === 'IR' || r.inj === 'SSPD', bye: !g, sa: r.a || null, sp: r.p || null };
  };

  // ---- Team scores for a week. Before the week rolls over the lineup is the live roster; after, the saved one.
  // (raw: the app's own numbers, without the scores the commissioner typed in Backup Mode)
  G.scores = (league, st, clk, week, sd, raw) => {
    const s = league.settings, rows = raw ? G.rows(league, st, clk, week) : G.withFixes(G.rows(league, st, clk, week), sd, week);
    if (week === clk.current || week === clk.shown) D.live.cached = D.live(s.league.season, week, (clk.nfl.weeks || {})[week]);
    const lineups = (sd.lineups || {})[week];
    const out = {};
    league.teams.forEach(t => {
      const roster = (lineups && lineups[t.id]) || st.rosters[t.id] || [];
      const score = W.teamScore(s, week, roster, id => G.row(league, clk, week, id, rows));
      score.final = !!(sd.final || {})[week];
      // A league that plays on ESPN: a score edit made there (LM Tools, Adjust Scoring) counts too. Not in a week when
      // the bench counts: the app plays each best lineup itself, and an edit there only makes ESPN match it.
      const ea = raw ? 0 : U.num(((sd.espnAdj || {})[week] || {})[t.id]);
      if (ea && !S.bestBallWeek(s, week)) { score.actual = U.round(U.num(score.actual) + ea, 2); score.proj = U.round(U.num(score.proj) + ea, 2); score.espnAdj = ea; }
      out[t.id] = score;
    });
    // Backup Mode: a score the commissioner typed in for a team that week counts (and stays)
    const man = raw ? {} : ((sd.manual || {})[week] || {});
    Object.keys(man).forEach(t => { if (out[t] && man[t] != null) Object.assign(out[t], { actual: U.num(man[t]), proj: U.num(man[t]), done: true, manual: true }); });
    return out;
  };

  // ---- The week turns over: save the finished week, settle trades that were waiting, reset the waiver order
  G.rollover = (league, st, sd, clk) => {
    const s = league.settings, changed = [], lw = S.lastWeek(s);
    // (once the league's last week has rolled over there's no current week, but that week still gets its final scores)
    if (!clk.current) {
      if (st.week && st.week <= lw && clk.cal[lw] && clk.now >= clk.cal[lw].rollover) {
        for (let w = st.week; w <= lw; w++) { G.finalize(league, st, sd, clk, w, true); changed.push(w); }
        st.week = lw + 1;
      }
      return changed;
    }
    const was = st.week || clk.current;
    for (let w = was; w < clk.current; w++) {
      G.finalize(league, st, sd, clk, w, true);
      changed.push(w);
    }
    if (st.week !== clk.current) {
      st.week = clk.current;
      const ctx = G.ctx(league, st, clk, 'system');
      M.settleTrades(st, s, ctx);
      M.newWeek(st, s, G.standings(league, sd, clk.current - 1));
      if (st.plans) G.applyPlans(league, st, clk);
      G.autoLineups(league, st, clk);
    }
    return changed;
  };
  // Saves a week's lineups and final scores (and redoes it for a few days after, for ESPN's stat corrections)
  G.finalize = (league, st, sd, clk, week, snapshot) => {
    const s = league.settings;
    sd.lineups = sd.lineups || {}; sd.results = sd.results || {}; sd.bench = sd.bench || {}; sd.final = sd.final || {};
    if (snapshot || !sd.lineups[week]) { sd.lineups[week] = {}; league.teams.forEach(t => { sd.lineups[week][t.id] = U.clone(st.rosters[t.id] || []); }); }
    if (G._rows) delete G._rows[week];
    const sc = G.scores(league, st, Object.assign({}, clk, { current: Math.max(clk.current || week + 1, week + 1) }), week, sd);
    sd.results[week] = {}; sd.bench[week] = {};
    league.teams.forEach(t => { sd.results[week][t.id] = sc[t.id].actual; sd.bench[week][t.id] = sc[t.id].benchPts; });
    sd.final[week] = clk.now;
    return sd.results[week];
  };
  // Stat corrections: ESPN fixes stats for a few days after the games, so the last week is re-scored daily until Friday
  G.recheck = (league, st, sd, clk) => {
    const lw = S.lastWeek(league.settings), w = clk.current ? clk.current - 1 : st && st.week > lw ? lw : 0;
    if (w < league.settings.schedule.startWeek || !sd.final || !sd.final[w]) return false;
    const c = clk.cal[w];
    if (!c || clk.now > c.rollover + 4 * U.DAY || clk.now - sd.final[w] < 12 * U.HOUR) return false;
    G.finalize(league, st, sd, clk, w, false);
    return true;
  };

  G.standings = (league, sd, upTo) => SE.standings(league.settings, league.teams, sd.schedule || {}, sd.results || {}, upTo == null ? 99 : upTo);
  G.bracket = (league, sd, standings) => {
    const s = league.settings;
    const seeds = SE.seeds(s, standings);
    const pts = (team, weeks) => weeks.every(w => sd.results && sd.results[w]) ? U.sum(weeks, w => U.num(sd.results[w][team])) : null;
    return SE.bracket(s, seeds, pts, (weeks) => weeks.every(w => sd.final && sd.final[w]), (team, weeks) => U.sum(weeks, w => U.num(((sd.bench || {})[w] || {})[team])));
  };

  // Automatic lineups for teams that turned them on (only players who haven't played move)
  G.autoLineups = (league, st, clk) => {
    const s = league.settings;
    if (!s.lineup.autoAllowed || S.bestBallWeek(s, clk.current)) return 0;
    const ctx = G.ctx(league, st, clk, 'auto'), rows = G.rows(league, st, clk, clk.current);
    let n = 0;
    Object.keys(st.auto || {}).forEach(team => {
      if (!st.auto[team] || !st.rosters[team]) return;
      const next = L.autoSet(s, st.rosters[team], ctx.info, ctx.locked, id => { const r = G.row(league, clk, clk.current, id, rows); return r.bye ? null : r.p; });
      if (JSON.stringify(next) !== JSON.stringify(st.rosters[team])) { st.rosters[team] = next; n++; }
    });
    return n;
  };

  // ---- What the app loads (everything anyone in the league may see), cached for a minute
  G.boot = (now) => {
    const league = G.load();
    if (!league) return { ok: true, setup: true };
    const s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, now || Date.now());
    const week = clk.shown || clk.current;
    const users = LH.auth.doc().users;
    const espnNames = {};
    ((league.espn || {}).members || []).forEach(m => (m.teams || []).forEach(t => { if (!espnNames[t] && m.name) espnNames[t] = m.name; }));
    // Names from ESPN can be in all capitals or all small letters ("DAVE", "gary"): those get a capital first letter
    const tidy = (w) => w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
    const manager = (team) => {
      const names = Object.keys(users).filter(k => (users[k].teams || []).indexOf(team) > -1).map(k => users[k].name);
      const own = names[0], n = String(own || espnNames[team] || '').trim();
      if (s.display.managerNames === 'hidden' || !n) return '';
      const p = n.split(/\s+/).filter(Boolean).map(w => own ? w : tidy(w));
      if (s.display.managerNames === 'short' && p.length > 1) { const last = p[p.length - 1]; return p[0] + ' ' + (/^\d+$/.test(last) ? last : last.charAt(0).toUpperCase() + '.'); }
      return p.join(' ');
    };
    const standings = G.standings(league, sd, (clk.current || 99) - 1);
    const inPlayoffs = week && week >= s.playoffs.startWeek;
    const bracket = inPlayoffs || (clk.current == null && Object.keys(sd.results || {}).length) ? G.bracket(league, sd, standings) : null;
    const scores = week ? G.scores(league, st, clk, week, sd) : {};
    const rows = week ? G.rows(league, st, clk, week) : {};
    const players = {};
    const addP = (id) => { if (!players[id]) { const r = G.row(league, clk, week || 1, id, rows); players[id] = { n: r.n, pos: r.pos, tm: r.tm, inj: r.inj, j: r.j }; } };
    Object.keys(st.rosters).forEach(t => st.rosters[t].forEach(e => addP(e.id)));
    (st.tx || []).slice(-40).forEach(t => (t.adds || []).concat(t.drops || []).forEach(addP));
    (st.trades || []).filter(t => ['offered', 'review', 'waiting'].indexOf(t.status) > -1).forEach(t => t.give.concat(t.get).forEach(addP));
    const games = week ? SE.weekGames(s, week, sd.schedule || {}, bracket, standings) : [];
    const nflWeek = (clk.nfl.weeks || {})[week] || {};
    const live = D.live.cached || {};
    const nflGames = {};
    Object.keys(nflWeek).forEach(tm => { const g = nflWeek[tm], l = live[tm] || {}; nflGames[tm] = { opp: g.opp, home: g.home, at: g.at, tbd: !!g.tbd || undefined, s: l.s || (clk.now >= g.at ? 'in' : 'pre'), d: l.d || '', sc: l.sc || null }; });
    const draft = ST.get('draft');
    return {
      ok: true, v: 2, at: clk.now,
      league: { name: s.league.name, season: s.league.season, mode: s.league.mode }, logoV: league.logoV || 0,
      // when the 10-minute job last ran (so anyone can see the league is being kept up to date)
      ticked: (() => { try { return (JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_JOB_last') || '{}').at) || 0; } catch (e) { return 0; } })(),
      settings: s, divisions: league.divisions || [],
      // (a picture link that only gave a blank picture shows as no picture: the team's initials)
      teams: league.teams.map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev || '', logo: t.logo && !(LH.api && LH.api.blankLink && LH.api.blankLink(t)) ? t.logo : null, division: t.division || '', manager: manager(t.id) })),
      week: { current: clk.current, shown: week, playoff: !!inPlayoffs, bestBall: !!week && S.bestBallWeek(s, week), cal: clk.cal, first: s.schedule.startWeek },
      // the preseason (last: the season the teams on My Team are from), and why moves are closed ('' when they're open)
      preseason: G.preseason(league, st) ? { last: st.lastYear || 0 } : null, closed: G.closed(league, st, sd, clk),
      nfl: { games: nflGames, byes: clk.nfl.byes },
      players, rosters: st.rosters, scores, games, standings, bracket,
      results: sd.results || {}, finals: sd.final || {},
      // (players still on waivers: one whose waiver period is over is a free agent again)
      waivers: Object.keys(st.waivers || {}).filter(k => st.waivers[k].until > Date.now()).reduce((o, k) => { o[k] = st.waivers[k].until; return o; }, {}),
      held: Object.keys(st.held || {}).reduce((o, k) => { o[k] = st.held[k].team; return o; }, {}),
      order: st.order, faab: s.waivers.type === 'faab' ? st.faab : null,
      tx: (st.tx || []).slice(-60).reverse(),
      trades: (st.trades || []).filter(t => ['review', 'waiting'].indexOf(t.status) > -1).map(t => ({ id: t.id, from: t.from, to: t.to, give: t.give, get: t.get, status: t.status, reviewUntil: t.reviewUntil || 0, votes: Object.keys(t.votes || {}).length })),
      // (the draft order: the draft's own once it's set up, before that what the league's setting makes it)
      draft: draft ? { status: draft.status, type: draft.type, when: s.draft.when, order: draft.order, set: true } : { status: 'none', when: s.draft.when, order: G.preseason(league, st) ? LH.draft.orderFrom(s, league.teams, league.lastSeason || null) : null },
      rules: LH.rulesText(s, league.teams.length),
      backup: LH.backup ? LH.backup.publicInfo() : null,
      money: s.money.enabled ? G.money(league, st, sd, standings, bracket, players, addP) : null,
      history: league.history || []
    };
  };
  // The Money page's numbers, with this season's keepers (and their names, for "Keeper Fee (J. Sample, R2)"). What
  // rounding kept back is shown only in the commissioner's Payments screen.
  G.money = (league, st, sd, standings, bracket, players, addP) => {
    // (in the preseason, keepers count once everyone's picks show: picking closed, or the draft started)
    const s = league.settings, keepers = (sd.keepers || []).filter(k => (sd.keepersFor == null || sd.keepersFor === s.league.season) && (!LH.extras || LH.extras.keepersShown(league, st)));
    keepers.forEach(k => { if (k.player) addP(k.player); });
    return LH.money.summary(s, league.teams, sd.results || {}, st.tx || [], keepers, G.places(league, sd, standings, bracket), sd.payments || [], sd.carryIn, G.moneyOpts(league));
  };
  // What counting the moves needs beyond the log: when the season's first game starts (moves before it are free, unless
  // the league turns that off) and the pickup rule for moves brought in from ESPN (the edition's rule for that time, or
  // the league's own)
  G.moneyOpts = (league) => {
    const s = league.settings, c = W.calendar(s, D.nfl(s.league.season))[s.schedule.startWeek];
    return { seasonStart: c ? c.first : 0, importRule: (LH.PRODUCT || {}).txRule || s.money };
  };
  // ---- Any week of the season, for the Past Weeks pages and My Team's week picker: a week that's begun has its
  // lineups and scores (a finished week the saved ones), a later week only its matchups and NFL games
  G.week = (week, now) => {
    const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, now || Date.now());
    const w = Number(week), first = s.schedule.startWeek, last = S.lastWeek(s);
    if (!w || w < first || w > last) throw new Error('That week isn’t part of this season.');
    const begun = clk.current == null ? true : w <= clk.current;
    const standings = G.standings(league, sd, (clk.current || 99) - 1);
    const bracket = w >= s.playoffs.startWeek ? G.bracket(league, sd, standings) : null;
    const done = !!(sd.final || {})[w] || (clk.current != null && w < clk.current);
    // (a finished week with no saved lineups, like one played before the league came here: just its scores)
    const res = (sd.results || {})[w], noLineups = done && res && !(sd.lineups || {})[w];
    const scores = noLineups ? league.teams.reduce((o, t) => { const v = U.num(res[t.id]); o[t.id] = { actual: v, proj: v, done: true, final: true, starters: [], bench: [], benchPts: 0, noPlayers: true }; return o; }, {})
      : begun ? G.scores(league, st, clk, w, sd) : {};
    const players = {};
    Object.keys(scores).forEach(t => (scores[t].starters || []).concat(scores[t].bench || []).forEach(p => { if (p && p.id) players[p.id] = { n: p.n, pos: p.pos, tm: p.tm, inj: p.inj, j: p.j }; }));
    const nflWeek = (clk.nfl.weeks || {})[w] || {}, live = w === clk.current || w === clk.shown ? (D.live.cached || {}) : {}, nfl = {};
    Object.keys(nflWeek).forEach(tm => { const g = nflWeek[tm], l = live[tm] || {}; nfl[tm] = { opp: g.opp, home: g.home, at: g.at, tbd: !!g.tbd || undefined, s: done ? 'post' : l.s || (clk.now >= g.at ? 'in' : 'pre'), d: done ? '' : l.d || '', sc: l.sc || null }; });
    return { ok: true, week: w, current: clk.current, final: done, playoff: w >= s.playoffs.startWeek, bestBall: S.bestBallWeek(s, w), teams: league.teams.map(t => ({ id: t.id, name: t.name })),
      scores, games: SE.weekGames(s, w, sd.schedule || {}, bracket, standings), nfl, players };
  };
  // A lineup set ahead for a later week takes over when that week begins: each player still on the team goes to his
  // planned spot (anyone added since goes to the bench, or stays on IR); if it no longer fits, the lineup stays as it was
  G.applyPlans = (league, st, clk) => {
    const plans = st.plans || {}, now = plans[clk.current] || {}, s = league.settings, ctx = G.ctx(league, st, clk, 'system');
    Object.keys(now).forEach(team => {
      const cur = st.rosters[team] || [], want = U.byKey(now[team] || [], 'id');
      const next = cur.map(e => ({ id: Number(e.id), slot: want[e.id] ? want[e.id].slot : e.slot === 'IR' ? 'IR' : 'BN' }));
      try { L.check(s, cur, next, ctx.info, () => false); const old = U.byKey(cur, 'id'); st.rosters[team] = next.map(e => Object.assign({}, old[e.id], { slot: e.slot })); } catch (e) {}
    });
    Object.keys(plans).forEach(w => { if (Number(w) <= clk.current) delete plans[w]; });
  };
  // Final places for the money page once the season is over
  G.places = (league, sd, standings, bracket) => {
    if (!bracket || !bracket.champion) return null;
    const totals = league.teams.map(t => ({ id: t.id, pts: U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])) })).sort((a, b) => b.pts - a.pts);
    return { champion: [bracket.champion, bracket.runnerUp, bracket.third].filter(Boolean), points: totals.map(x => x.id) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
