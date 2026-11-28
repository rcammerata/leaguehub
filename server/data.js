/*
 * Server, part 3: NFL data from ESPN's public feeds (no ESPN account needed).
 *   nfl(season)            the NFL schedule: every team's kickoff each week, and bye weeks (saved, refreshed daily)
 *   live(season, week)     the scoreboard: game status, score, clock and share of each game left (every minute or so
 *                          while games are on, hourly otherwise)
 *   universe(season)       every active NFL player: name, position, team, how widely he's rostered (refreshed daily)
 *   stats(season, week, ids, fields)  real stats and ESPN's projection for those players that week
 *   lookup(season, week, ids)          the same, also giving injury status and jersey numbers
 * Sleeper's public data is a backup source for the player list if ESPN's ever stops answering.
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store;
  const D = LH.data = {};
  const FANTASY = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/';
  D.PRO = { 0: 'FA', 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR',
    15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WSH', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
  D.TEAM_NAMES = { ATL: 'Atlanta Falcons', BUF: 'Buffalo Bills', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos',
    DET: 'Detroit Lions', GB: 'Green Bay Packers', TEN: 'Tennessee Titans', IND: 'Indianapolis Colts', KC: 'Kansas City Chiefs', LV: 'Las Vegas Raiders', LAR: 'Los Angeles Rams',
    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles',
    ARI: 'Arizona Cardinals', PIT: 'Pittsburgh Steelers', LAC: 'Los Angeles Chargers', SF: 'San Francisco 49ers', SEA: 'Seattle Seahawks', TB: 'Tampa Bay Buccaneers',
    WSH: 'Washington Commanders', CAR: 'Carolina Panthers', JAX: 'Jacksonville Jaguars', BAL: 'Baltimore Ravens', HOU: 'Houston Texans' };
  D.INJ = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'O', INJURY_RESERVE: 'IR', INJURED_RESERVE: 'IR', SUSPENSION: 'SSPD', SUSPENDED: 'SSPD', DAY_TO_DAY: 'DTD' };
  D.injTag = (raw) => D.INJ[String(raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_')] || '';
  // The stat-line numbers kept for each player (passing, rushing, receiving, kicking, defense) – see the web app
  D.LINE_STATS = [0, 1, 3, 4, 20, 23, 24, 25, 42, 43, 53, 58, 83, 84, 86, 87, 95, 96, 99, 120, 127];

  D.fetch = (url, opts) => {
    const r = UrlFetchApp.fetch(url, Object.assign({ method: 'get', muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'application/json' } }, opts || {}));
    const code = r.getResponseCode();
    if (code !== 200) throw new Error('ESPN answered ' + code + ' for ' + url.replace(/\?.*$/, ''));
    return JSON.parse(r.getContentText());
  };
  const filtered = (url, filter) => D.fetch(url, { headers: { Accept: 'application/json', 'X-Fantasy-Filter': JSON.stringify(filter) } });

  // ---- The NFL schedule: { at, weeks: { "13": { DEN: { opp: 'MIA', home: true, at: ms } } }, byes: { DEN: 10 } }
  D.nfl = (season, force) => {
    const name = 'nfl_' + season, saved = ST.get(name);
    if (saved && !force && Date.now() - saved.at < U.DAY) return saved;
    let d;
    try { d = D.fetch(FANTASY + season + '?view=proTeamSchedules_wl'); } catch (e) { if (saved) return saved; throw e; }
    const out = { at: Date.now(), weeks: {}, byes: {} };
    ((d.settings || {}).proTeams || []).forEach(t => {
      const me = D.PRO[t.id]; if (!me || me === 'FA') return;
      if (t.byeWeek) out.byes[me] = t.byeWeek;
      Object.keys(t.proGamesByScoringPeriod || {}).forEach(w => (t.proGamesByScoringPeriod[w] || []).forEach(g => {
        const home = g.homeProTeamId === t.id, opp = D.PRO[home ? g.awayProTeamId : g.homeProTeamId];
        (out.weeks[w] = out.weeks[w] || {})[me] = { opp, home, at: g.date || 0, tbd: !!g.startTimeTBD, id: g.id };
      }));
    });
    ST.put(name, out);
    return out;
  };

  // ---- The live scoreboard (ESPN's public one)
  const HOSTS = ['site.web.api.espn.com', 'site.api.espn.com'];
  const status = (state, type, st) => {
    const name = String(type.name || '').toUpperCase(), period = Number(st.period) || 0;
    const q = p => p <= 4 ? 'Q' + p : (p === 5 ? 'OT' : (p - 4) + 'OT');
    if (/POSTPONED/.test(name)) return 'Postponed';
    if (/CANCEL/.test(name)) return 'Canceled';
    if (state === 'post') return period > 4 ? 'Final/OT' : 'Final';
    if (/DELAY/.test(name)) return 'Delayed';
    if (state !== 'in') return '';
    if (/HALFTIME/.test(name)) return 'Half';
    if (/END_PERIOD/.test(name)) return 'End ' + q(period);
    return (q(period) + ' ' + String(st.displayClock || '')).trim();
  };
  const secs = (st) => { const m = /^(\d+):(\d{1,2})$/.exec(String((st && st.displayClock) || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  D.live = (season, week, nflWeek) => {
    const cache = CacheService.getScriptCache(), key = 'LH_LIVE_' + season + '_' + week;
    let saved = null; try { saved = JSON.parse(cache.get(key) || 'null'); } catch (e) {}
    const now = Date.now();
    const sched = nflWeek || {};
    const gameOn = Object.keys(sched).some(t => sched[t].at && now >= sched[t].at - 10 * U.MIN && now <= sched[t].at + 5 * U.HOUR && !(saved && saved.teams[t] && saved.teams[t].s === 'post'));
    if (saved && now - saved.at < (gameOn ? 60 * 1000 : U.HOUR)) return saved.teams;
    let d = null;
    for (let i = 0; i < HOSTS.length && !d; i++) { try { d = D.fetch('https://' + HOSTS[i] + '/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=' + week + '&dates=' + season); } catch (e) {} }
    if (!d) return saved ? saved.teams : {};
    const fix = { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' };
    const abbr = (c) => { const t = (c && c.team) || {}; return D.PRO[Number(t.id)] || fix[String(t.abbreviation || '').toUpperCase()] || String(t.abbreviation || '').toUpperCase(); };
    const score = (c) => { const s = c && c.score; return Number(s && typeof s === 'object' ? s.value : s) || 0; };
    const teams = {};
    (d.events || []).forEach(ev => {
      const c = (ev.competitions || [])[0]; if (!c || !c.competitors || c.competitors.length !== 2) return;
      const st = c.status || ev.status || {}, type = st.type || {};
      const state = ['pre', 'in', 'post'].indexOf(type.state) > -1 ? type.state : 'pre';
      const p = Number(st.period) || 0, clock = secs(st);
      let r = state === 'pre' ? 1 : state === 'post' ? (/^Final/.test(status(state, type, st)) ? 0 : null) : null;
      if (state === 'in' && p >= 1) r = p > 4 ? 0.01 : U.clamp(((4 - p) * 900 + U.clamp(clock || 0, 0, 900)) / 3600, 0.01, 1);
      c.competitors.forEach((me, i) => {
        const opp = c.competitors[1 - i];
        teams[abbr(me)] = { s: state, d: status(state, type, st), r, sc: state === 'pre' ? null : [score(me), score(opp)], week };
      });
    });
    cache.put(key, JSON.stringify({ at: now, teams }), 21600);
    return teams;
  };

  // ---- Every active player: { at, p: { id: [name, pos, team, percentRostered] } }
  D.universe = (season, force) => {
    const name = 'players_' + season, saved = ST.get(name);
    if (saved && !force && Date.now() - saved.at < U.DAY) return saved;
    let list;
    try { list = filtered(FANTASY + season + '/players?view=players_wl', { filterActive: { value: true } }); }
    catch (e) { if (saved) return saved; list = D.sleeperUniverse(); }
    const out = { at: Date.now(), p: {} };
    (list || []).forEach(x => {
      const pos = LH.settings.POS_ESPN[x.defaultPositionId];
      if (!pos) return;
      out.p[x.id] = [x.fullName, pos, D.PRO[x.proTeamId] || 'FA', U.round((x.ownership || {}).percentOwned || 0, 1)];
    });
    if (Object.keys(out.p).length < 500 && saved) return saved;
    ST.put(name, out);
    return out;
  };
  // Backup player list from Sleeper (ids differ, so this only fills in names and teams for display)
  D.sleeperUniverse = () => { try { const d = D.fetch('https://api.sleeper.app/v1/players/nfl'); return Object.keys(d).map(k => d[k]).filter(p => p.espn_id && p.active).map(p => ({ id: Number(p.espn_id), fullName: p.full_name, defaultPositionId: { QB: 1, RB: 2, WR: 3, TE: 4, K: 5, DEF: 16 }[p.position], proTeamId: 0 })); } catch (e) { return []; } };

  // ---- Stats and projections for some players in one week: { id: { a: {stat: n}, p: {stat: n}, inj, tm, j, n, pos } }
  // `keep` lists the stat numbers worth keeping (the league's scoring stats plus the stat line), to stay small.
  D.lookup = (season, week, ids, keep) => {
    const want = {}; (keep || []).forEach(k => { want[k] = true; });
    const slim = (o) => { if (!o) return null; const out = {}; Object.keys(o).forEach(k => { if (!keep || want[k]) { const v = Number(o[k]); if (v) out[k] = U.round(v, 3); } }); return out; };
    const out = {}, list = U.uniq((ids || []).map(Number).filter(Boolean));
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      const d = filtered(FANTASY + season + '/players?view=kona_player_info&scoringPeriodId=' + week, {
        filterIds: { value: chunk }, filterStatsForSourceIds: { value: [0, 1] }, filterStatsForSplitTypeIds: { value: [1] }, filterStatsForScoringPeriodIds: { value: [Number(week)] } });
      (d || []).forEach(x => {
        let a = null, p = null;
        (x.stats || []).forEach(s => {
          if (Number(s.scoringPeriodId) !== Number(week) || (s.seasonId && Number(s.seasonId) !== Number(season))) return;
          if (Number(s.statSourceId) === 0) a = s.stats; else if (Number(s.statSourceId) === 1) p = s.stats;
        });
        out[x.id] = { n: x.fullName, pos: LH.settings.POS_ESPN[x.defaultPositionId] || '', tm: D.PRO[x.proTeamId] || 'FA', inj: D.injTag(x.injuryStatus),
          j: x.jersey != null && x.jersey !== '' ? String(x.jersey) : '', a: slim(a), p: slim(p) };
      });
    }
    // a player ESPN didn't send back gets an empty line, so he isn't looked up again on every request
    list.forEach(id => { if (!out[id]) out[id] = { none: 1, a: null, p: null }; });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
