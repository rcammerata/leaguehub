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

  // Google sometimes can't reach ESPN for a moment ("Address unavailable", a timeout): try once more after a short
  // pause, and if it still can't, say so plainly (not ESPN's web address, which a manager would see on the Players page)
  D.fetch = (url, opts) => {
    const o = Object.assign({ method: 'get', muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'application/json' } }, opts || {});
    let r;
    try { r = UrlFetchApp.fetch(url, o); }
    catch (e) {
      console.log('ESPN couldn’t be reached (trying again): ' + (e && e.message || e));
      try { if (typeof Utilities !== 'undefined' && Utilities.sleep) Utilities.sleep(1500); r = UrlFetchApp.fetch(url, o); }
      catch (e2) { throw new Error('ESPN couldn’t be reached just now. Try again in a minute.'); }
    }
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
    try { d = D.fetch(FANTASY + season + '?view=proTeamSchedules_wl'); }
    catch (e) {
      if (saved) return saved;
      // (a season ESPN doesn't have yet, like next season in the spring: no games for now, and another look in 6 hours)
      if (/answered 404/.test(e.message)) { const none = { at: Date.now() - U.DAY + 6 * U.HOUR, weeks: {}, byes: {}, notYet: true }; ST.put(name, none); return none; }
      throw e;
    }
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
    catch (e) {
      if (saved) return saved;
      // (a season ESPN doesn't have yet: last season's players, kept for now)
      const prev = /answered 404/.test(e.message) && ST.get('players_' + (season - 1));
      if (prev) return prev;
      list = D.sleeperUniverse();
    }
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
  // ---- ESPN's draft rankings for a season: { at, r: { id: [pprRank, standardRank] } }, refreshed daily (the top 600;
  // an empty list when ESPN doesn't have them yet, and the draft goes by who's most rostered instead)
  D.draftRanks = (season, force) => {
    const name = 'ranks_' + season, saved = ST.get(name);
    if (saved && !force && Date.now() - saved.at < U.DAY) return saved;
    const out = { at: Date.now(), r: {} };
    try {
      const d = filtered(FANTASY + season + '/segments/0/leaguedefaults/3?view=kona_player_info', { players: { limit: 600, sortDraftRanks: { sortPriority: 100, sortAsc: true, value: 'PPR' } } });
      ((d && d.players) || []).forEach(x => {
        const p = x.player || {}, r = p.draftRanksByRankType || {}, ppr = (r.PPR || {}).rank, std = (r.STANDARD || {}).rank;
        if (p.id && (ppr || std)) out.r[p.id] = [Number(ppr) || 0, Number(std) || 0];
      });
    } catch (e) { if (saved) return saved; }
    if (!Object.keys(out.r).length && saved) return saved;
    ST.put(name, out);
    return out;
  };
  // ---- Sleeper's stats for a week, in ESPN's stat numbers (Backup Mode's second source for points). Sleeper's players
  // are matched to ESPN's by ESPN's id when Sleeper has it (it often doesn't), or else by name, position, and team.
  const SL_TEAM = { WAS: 'WSH' }, PRO_ID = {};
  Object.keys(D.PRO).forEach(k => { PRO_ID[D.PRO[k]] = Number(k); });
  const slNorm = (n) => String(n || '').toLowerCase().replace(/[.'’`]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  D.sleeperIds = (season) => {
    const saved = ST.get('sleeper_ids');
    if (saved && saved.season === season && Date.now() - saved.at < 7 * U.DAY) return saved.map;
    const d = D.fetch('https://api.sleeper.app/v1/players/nfl'), uni = D.universe(season).p, idx = {}, map = {};
    Object.keys(uni).forEach(id => { const k = slNorm(uni[id][0]) + '|' + uni[id][1]; (idx[k] = idx[k] || []).push(Number(id)); });
    Object.keys(d || {}).forEach(k => {
      const p = d[k]; if (!p || !p.active) return;
      const tm = SL_TEAM[p.team] || p.team;
      if (p.position === 'DEF') { if (PRO_ID[tm]) map[k] = -16000 - PRO_ID[tm]; return; }
      if (p.espn_id && uni[p.espn_id]) { map[k] = Number(p.espn_id); return; }
      const hits = idx[slNorm(p.full_name || (p.first_name + ' ' + p.last_name)) + '|' + p.position] || [];
      const pick = hits.length > 1 ? (hits.filter(id => uni[id][2] === tm)[0] || hits[0]) : hits[0];
      if (pick) map[k] = pick;
    });
    ST.put('sleeper_ids', { at: Date.now(), season, map });
    return map;
  };
  const SL = { pass_att: 0, pass_cmp: 1, pass_inc: 2, pass_yd: 3, pass_td: 4, pass_int: 20, pass_2pt: 19, rush_att: 23, rush_yd: 24, rush_td: 25, rush_2pt: 26,
    rec: 53, rec_yd: 42, rec_td: 43, rec_2pt: 44, rec_tgt: 58, fum: 68, fum_lost: 72, fgm: 83, fga: 84, fgmiss: 85, xpm: 86, xpa: 87, xpmiss: 88, fgm_yds: 214,
    sack: 99, int: 95, fum_rec: 96, blk_kick: 97, safe: 98, ff: 106, pts_allow: 120, yds_allow: 127 };
  D.fromSleeper = (x) => {
    const o = {}, v = (k) => Number((x || {})[k]) || 0, sum = (ks) => ks.reduce((a, k) => a + v(k), 0);
    Object.keys(SL).forEach(k => { if (v(k)) o[SL[k]] = v(k); });
    o[41] = v('rec');
    // the steps ESPN counts (every 5, 10, … yards or catches) and the big-game bonuses
    [[3, [5, 6, 7, 8, 9, 10]], [24, [27, 28, 29, 30, 31, 32]], [42, [47, 48, 49, 50, 51, 52]]].forEach(r => r[1].forEach((id, i) => { o[id] = Math.floor(U.num(o[r[0]]) / [5, 10, 20, 25, 50, 100][i]); }));
    [[11, 'pass_cmp', 5], [12, 'pass_cmp', 10], [13, 'pass_inc', 5], [14, 'pass_inc', 10], [33, 'rush_att', 5], [34, 'rush_att', 10], [54, 'rec', 5], [55, 'rec', 10]].forEach(r => { o[r[0]] = Math.floor(v(r[1]) / r[2]); });
    const big = (n, lo, hi) => n >= lo && (hi == null || n < hi) ? 1 : 0;
    o[17] = big(v('pass_yd'), 300, 400); o[18] = big(v('pass_yd'), 400); o[37] = big(v('rush_yd'), 100, 200); o[38] = big(v('rush_yd'), 200); o[56] = big(v('rec_yd'), 100, 200); o[57] = big(v('rec_yd'), 200);
    // field goals by distance
    o[80] = sum(['fgm_0_19', 'fgm_20_29', 'fgm_30_39']); o[77] = v('fgm_40_49'); o[198] = v('fgm_50_59'); o[201] = v('fgm_60p'); o[74] = v('fgm_50p') || o[198] + o[201];
    o[82] = sum(['fgmiss_0_19', 'fgmiss_20_29', 'fgmiss_30_39']); o[79] = v('fgmiss_40_49'); o[200] = v('fgmiss_50_59'); o[203] = v('fgmiss_60p'); o[76] = v('fgmiss_50p') || o[200] + o[203];
    o[81] = o[80] + o[82]; o[78] = o[77] + o[79]; o[75] = o[74] + o[76]; o[199] = o[198] + o[200]; o[202] = o[201] + o[203];
    // return touchdowns (a player's, and a defense's: Sleeper says which only for fumbles), fumbles recovered on
    // special teams too, and a defense's points and yards allowed tiers
    o[101] = v('kr_td'); o[102] = v('pr_td') + Math.max(0, v('st_td') - v('kr_td') - v('pr_td'));
    if (x && (x.pts_allow != null || x.yds_allow != null)) {
      const fumTd = Math.min(v('def_td'), v('fum_rec_td') + v('fum_rec_ez_tds'));
      o[104] = fumTd; o[103] = v('def_td') - fumTd; o[94] = v('def_td'); o[101] += v('def_st_td'); o[105] = v('def_td') + v('def_st_td'); o[187] = v('pts_allow');
      o[96] = v('fum_rec') + v('def_st_fum_rec');
      LH.scoring.TIERS.forEach(t => { const n = v(t.from === 187 ? 'pts_allow' : t.from === 120 ? 'pts_allow' : 'yds_allow'); t.tiers.forEach(r => { o[r[0]] = n >= r[1] && (r[2] == null || n <= r[2]) ? 1 : 0; }); });
    }
    Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; });
    return o;
  };
  D.sleeperWeek = (season, week) => {
    const map = D.sleeperIds(season), d = D.fetch('https://api.sleeper.app/v1/stats/nfl/regular/' + season + '/' + week), out = {};
    Object.keys(d || {}).forEach(k => { const id = map[k]; if (id) out[id] = D.fromSleeper(d[k]); });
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
      let d;
      // (a season ESPN doesn't have yet, like next season in the spring: no stats, so names come from the player list)
      try { d = filtered(FANTASY + season + '/players?view=kona_player_info&scoringPeriodId=' + week, {
        filterIds: { value: chunk }, filterStatsForSourceIds: { value: [0, 1] }, filterStatsForSplitTypeIds: { value: [1] }, filterStatsForScoringPeriodIds: { value: [Number(week)] } }); }
      catch (e) { if (/answered 404/.test(e.message)) break; throw e; }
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
  // ---- The same for several weeks at once, in one request per 200 players: { week: { id: line } } (Insights' Trending
  // players the league has never had, whose games this season it has no stats for)
  D.lookupWeeks = (season, weeks, ids, keep) => {
    const want = {}; (keep || []).forEach(k => { want[k] = true; });
    const slim = (o) => { if (!o) return null; const out = {}; Object.keys(o).forEach(k => { if (!keep || want[k]) { const v = Number(o[k]); if (v) out[k] = U.round(v, 3); } }); return out; };
    const out = {}, list = U.uniq((ids || []).map(Number).filter(Boolean)), wks = U.uniq((weeks || []).map(Number).filter(Boolean));
    wks.forEach(w => { out[w] = {}; });
    if (!wks.length) return out;
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      let d;
      try { d = filtered(FANTASY + season + '/players?view=kona_player_info&scoringPeriodId=' + Math.max.apply(null, wks), {
        filterIds: { value: chunk }, filterStatsForSourceIds: { value: [0, 1] }, filterStatsForSplitTypeIds: { value: [1] }, filterStatsForScoringPeriodIds: { value: wks } }); }
      catch (e) { if (/answered 404/.test(e.message)) break; throw e; }
      (d || []).forEach(x => {
        const by = {};
        (x.stats || []).forEach(st => {
          const w = Number(st.scoringPeriodId);
          if (!(w in out) || (st.seasonId && Number(st.seasonId) !== Number(season))) return;
          const r = by[w] = by[w] || {};
          if (Number(st.statSourceId) === 0) r.a = st.stats; else if (Number(st.statSourceId) === 1) r.p = st.stats;
        });
        const base = { n: x.fullName, pos: LH.settings.POS_ESPN[x.defaultPositionId] || '', tm: D.PRO[x.proTeamId] || 'FA', inj: D.injTag(x.injuryStatus), j: x.jersey != null && x.jersey !== '' ? String(x.jersey) : '' };
        wks.forEach(w => { const r = by[w] || {}; out[w][x.id] = Object.assign({}, base, { a: slim(r.a), p: slim(r.p) }); });
      });
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
