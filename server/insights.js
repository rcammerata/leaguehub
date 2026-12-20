/*
 * Server, part 13: Insights. The numbers behind the Insights pages (Power, Rosters, Odds, Luck, and Awards, a team's
 * page, and a player's page), worked out here from the league's own data with the same helpers the rest of the app
 * uses, and Trending (Sleeper's most-added players in the last day, matched to this league's players). The league's
 * numbers are kept a while (until the league changes, at most 10 minutes), so a page full of people asking costs one
 * run; players' pages and Trending are kept in the league's spreadsheet by the 10-minute job, so they open from saved
 * text. The app asks by POST (insights, player, trending); the league's own website asks the same by GET
 * (?a=insights, ?a=player&id=, ?a=trending).
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const INS = LH.insights = {};

  // ---- The numbers: INS.compute({ boot, pid, pids, playerOnly, byes, me, lookup }) (boot: what the app gets; byes: NFL team → week;
  // lookup(week, ids): this week's lines for players the saved stats don't have)
  INS.compute = function (opts) {
    opts = opts || {};
  opts = opts || {};
  const ST = LH.store, L = LH.lineup, SC = LH.scoring;
  const lg = ST.get('league'), sd = ST.get('season'), st = ST.get('state'), s = lg.settings, teams = lg.teams;
  const N = teams.length, ids = teams.map(t => t.id);
  const finals = Object.keys(sd.final || {}).filter(w => sd.final[w]).map(Number).sort((a, b) => a - b);
  const last = finals[finals.length - 1], cur = last + 1, reg = s.schedule.regularWeeks;
  // In the playoffs, a league that pays Total Points winners counts every team's playoff scores (they count toward
  // Total Points); a league that doesn't keeps its season numbers to the regular season. Records, all-play, expected
  // wins, and luck are always the regular season's.
  const lastWk = LH.settings.lastWeek(s), PO = cur >= s.playoffs.startWeek && cur <= lastWk;
  const pay = (s.money && s.money.enabled && s.money.payouts) || {}, TP = (pay.points || []).some(v => Number(v) > 0);
  const CHAMP = s.league.champLabel || 'Championship', isBB = (w) => !!LH.settings.bestBallWeek(s, w);
  const BT = opts.boot || {}, BR = BT.bracket || null, STAND = BT.standings || [];
  // the games of a playoff week: the bracket's, and the "just for fun" ones for everyone else
  const weekGames = (w) => w < s.playoffs.startWeek ? (sd.schedule[w] || []).map(g => ({ a: g[0], b: g[1], kind: 'regular' })) : LH.season.weekGames(s, w, sd.schedule || {}, BR, STAND);
  const BYES = opts.byes || (BT.nfl && BT.nfl.byes) || {};
  // (opts.extra: lines for players the league has never had, by week; the league's own saved stats come first)
  const EXW = opts.extra || {};
  const rowsOf = {}; const rows = (w) => rowsOf[w] || (rowsOf[w] = Object.assign({}, EXW[w] || {}, ((ST.get('stats_' + w) || {}).rows) || {}));
  const pts = (w, id) => { const r = rows(w)[id]; return r && r.a ? SC.points(r.a, s.scoring) : null; };
  const proj = (w, id) => { const r = rows(w)[id]; return r && r.p ? SC.points(r.p, s.scoring, true) : null; };
  const posOf = (id) => { for (let w = cur; w >= 1; w--) { const r = rows(w)[id]; if (r && r.pos) return r.pos; } return ''; };
  const tmOf = (id) => { for (let w = cur; w >= 1; w--) { const r = rows(w)[id]; if (r && r.tm) return r.tm; } return ''; };
  const nameOf = (id) => { for (let w = cur; w >= 1; w--) { const r = rows(w)[id]; if (r && r.n) return r.n; } return ''; };
  const info = (id) => ({ pos: posOf(id) });
  const mean = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const sdev = (a) => { if (a.length < 2) return 0; const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / (a.length - 1)); };
  const r1 = (x) => Math.round(x * 10) / 10;
  const score = (w, t) => Number((sd.results[w] || {})[t]);
  // ---- Player values: projection this week, points per game so far, and a mix for the rest of the season
  const ppg = {}, games = {};
  const allIds = {}; finals.concat([cur]).forEach(w => Object.keys(rows(w)).forEach(id => { allIds[id] = 1; }));
  Object.keys(allIds).forEach(id => { const g = finals.map(w => pts(w, id)).filter(x => x != null); games[id] = g; ppg[id] = g.length ? mean(g) : null; });
  const out = (id) => { const r = rows(cur)[id]; return r && /^(O|IR|D|SUSP)$/.test(r.inj || ''); };
  const pNow = (id) => out(id) ? 0 : (proj(cur, id) || 0);
  const val = (id) => { const a = ppg[id], b = out(id) ? null : proj(cur, id); return a != null && b != null ? (a + b) / 2 : (a != null ? a : (b || 0)); };
  const POS = ['QB', 'RB', 'WR', 'TE', 'K', 'DEF'];
  const SLOTS = LH.settings.starterSlots(s).filter((x, i, a) => a.indexOf(x) === i);
  const slotLabel = (k) => LH.settings.slotLabel(s, k);
  const posKey = (p) => (p === 'D/ST' || p === 'DST' ? 'DEF' : p);
  // (players' pages need only these: one player, or many at once with opts.pids; each week's lines and each position's
  // players are worked out once)
  const memo = {}, once = (k, f) => k in memo ? memo[k] : (memo[k] = f());
  const rosteredBy = () => once('rostered', () => { const r = {}; ids.forEach(t => (st.rosters[t] || []).forEach(e => { r[e.id] = t; })); return r; });
  const poolOf = (ppos) => once('pool' + ppos, () => Object.keys(allIds).filter(id => posKey(posOf(id)) === ppos && ppg[id] != null && (games[id] || []).length >= 3).sort((a, b) => ppg[b] - ppg[a]));
  const weekAll = (w, ppos) => once('w' + w + ppos, () => Object.keys(rows(w)).filter(id => posKey(rows(w)[id].pos) === ppos).map(id => pts(w, id)).filter(x => x != null).sort((x, y) => y - x));
  // the best free agents at a position: ones who can play this week (not out, and projected to score or on a bye), by the
  // same mix of this season and this week as the rest of Insights. The week's saved stats only cover rostered players,
  // so this week's line for everyone else who could be one is looked up once, all together (opts.lookup, the same
  // lookup the Players page uses, along with the asked-for players' own); without it, or if it fails, only the lines
  // already saved count.
  const faLines = () => once('faLines', () => {
    const asked = (opts.pids || [opts.pid]).filter(Boolean).map(String).filter(id => !rows(cur)[id]);
    const need = U.uniq(asked.concat(Object.keys(allIds).filter(id => !rows(cur)[id] && !rosteredBy()[id] && ppg[id] != null && (games[id] || []).length >= 3)));
    if (!opts.lookup || !need.length) return {};
    try { return opts.lookup(cur, need) || {}; } catch (e) { return {}; } });
  const lineNow = (id) => rows(cur)[id] || faLines()[id] || null;
  const outNow = (id) => { const r = lineNow(id); return !!(r && /^(O|IR|D|SUSP)$/.test(r.inj || '')); };
  const projNow = (id) => { const r = lineNow(id); return r && r.p ? SC.points(r.p, s.scoring, true) : null; };
  const valNow = (id) => { const a = ppg[id], b = outNow(id) ? null : projNow(id); return a != null && b != null ? (a + b) / 2 : (a != null ? a : (b || 0)); };
  const canPlay = (id) => !outNow(id) && ((projNow(id) || 0) > 0 || BYES[tmOf(id)] === cur);
  const freeAgents = (ppos) => once('fa' + ppos, () => poolOf(ppos).filter(id => !rosteredBy()[id] && canPlay(id)).sort((a, b) => valNow(b) - valNow(a)));
  if (opts.playerOnly) return opts.pids ? { players: opts.pids.reduce((o, id) => { o[id] = playerOf(id); return o; }, {}) } : { player: playerOf(opts.pid) };
  // ---- Records, all-play, expected wins, luck
  const T = {}; ids.forEach(t => { T[t] = { id: t, w: 0, l: 0, tie: 0, pf: 0, pa: 0, apW: 0, apL: 0, apT: 0, ew: 0, weeks: [], wl: [], opp: [], eff: [], left: [], kind: [] }; });
  const statWks = finals.filter(w => w <= (TP ? lastWk : reg));
  // (a bracket game's winner is the bracket's: a tie goes to the bench, then the better seed)
  const bracketWinner = (w, a, b) => { let won = ''; ((BR && BR.rounds) || []).forEach(r => { if (r.weeks.indexOf(w) < 0) return; r.games.forEach(g => { if (g.a && g.b && ((g.a.team === a && g.b.team === b) || (g.a.team === b && g.b.team === a)) && g.winner) won = g[g.winner].team; }); }); return won; };
  statWks.filter(w => w > reg).forEach(w => weekGames(w).forEach(g => {
    const sa = score(w, g.a), sb = score(w, g.b), bw = g.kind === 'consolation' ? '' : bracketWinner(w, g.a, g.b);
    const wa = bw ? (bw === g.a ? 'W' : 'L') : sa > sb ? 'W' : sa < sb ? 'L' : 'T';
    T[g.a].wl[w] = wa; T[g.b].wl[w] = wa === 'W' ? 'L' : wa === 'L' ? 'W' : 'T'; T[g.a].opp[w] = g.b; T[g.b].opp[w] = g.a; T[g.a].kind[w] = T[g.b].kind[w] = g.kind;
  }));
  finals.filter(w => w <= reg).forEach(w => {
    (sd.schedule[w] || []).forEach(g => {
      const a = g[0], b = g[1], sa = score(w, a), sb = score(w, b);
      T[a].pf += sa; T[a].pa += sb; T[b].pf += sb; T[b].pa += sa; T[a].opp[w] = b; T[b].opp[w] = a;
      if (sa > sb) { T[a].w++; T[b].l++; T[a].wl[w] = 'W'; T[b].wl[w] = 'L'; } else if (sb > sa) { T[b].w++; T[a].l++; T[b].wl[w] = 'W'; T[a].wl[w] = 'L'; } else { T[a].tie++; T[b].tie++; T[a].wl[w] = T[b].wl[w] = 'T'; }
    });
    ids.forEach(t => {
      const mine = score(w, t); let beat = 0, lost = 0, tied = 0;
      ids.forEach(o => { if (o === t) return; const x = score(w, o); if (mine > x) beat++; else if (mine < x) lost++; else tied++; });
      T[t].apW += beat; T[t].apL += lost; T[t].apT += tied; T[t].ew += (beat + tied / 2) / (N - 1);
    });
  });
  statWks.forEach(w => ids.forEach(t => {
    const mine = score(w, t); T[t].weeks[w] = mine;
    // coaching: the best lineup from that week's roster with what everyone actually scored
    const roster = ((sd.lineups[w] || {})[t]) || [];
    if (roster.length && !isBB(w)) { const best = L.bestBall(s, roster, info, id => pts(w, id) || 0).total; if (best > 0) { T[t].eff[w] = Math.min(1, mine / best); T[t].left[w] = Math.max(0, best - mine); } }
  }));
  const played = statWks, n = played.length, regPlayed = finals.filter(w => w <= reg);
  ids.forEach(t => {
    const roster = st.rosters[t] || [], x = T[t];
    const startersV = L.bestBall(s, roster, info, val), startersNow = L.bestBall(s, roster, info, pNow);
    x.now = startersNow.total; x.per = startersV.total; x.pos = {}; SLOTS.forEach(k => { x.pos[k] = 0; });
    Object.keys(startersV.starters).forEach(id => { const k = startersV.starters[id]; if (x.pos[k] != null) x.pos[k] += val(id); });
    x.bench = 0; ['QB', 'RB', 'WR', 'TE'].forEach(p => { const b = roster.filter(e => !startersV.starters[e.id] && posKey(posOf(e.id)) === p).map(e => val(e.id)).sort((a, b) => b - a)[0]; x.bench += b || 0; });
    x.ros = 0; for (let w = cur; w <= (TP || PO ? lastWk : reg); w++) { x.ros += L.bestBall(s, roster, info, id => (BYES[tmOf(id)] === w) ? 0 : (w === cur ? pNow(id) : val(id))).total; }
    x.avg = mean(played.map(w => x.weeks[w])); x.sd = sdev(played.map(w => x.weeks[w]));
    x.effAvg = mean(played.map(w => x.eff[w]).filter(v => v != null)); x.leftTot = played.reduce((a, w) => a + (x.left[w] || 0), 0);
    x.last3 = mean(played.slice(-3).map(w => x.weeks[w]));
  });
  const leagueSd = Math.sqrt(mean(ids.map(t => T[t].sd * T[t].sd)));
  const K = 3;
  ids.forEach(t => { const x = T[t]; x.mu = (n * x.avg + K * x.per) / (n + K); x.sigma = Math.sqrt((n * x.sd * x.sd + K * leagueSd * leagueSd) / (n + K)); });
  // last week's power (to show movement): the same blend with one less week
  const prevMu = {}; ids.forEach(t => { const x = T[t], m = n - 1, avg = mean(played.slice(0, -1).map(w => x.weeks[w])); prevMu[t] = (m * avg + K * x.per) / (m + K); });
  const rankBy = (f, asc) => { const o = ids.slice().sort((a, b) => asc ? f(a) - f(b) : f(b) - f(a)); const r = {}; o.forEach((t, i) => { r[t] = i + 1; }); return r; };
  const powerRank = rankBy(t => T[t].mu), prevRank = rankBy(t => prevMu[t]);
  const idx = (f) => { const mx = Math.max.apply(null, ids.map(f)); const r = {}; ids.forEach(t => { r[t] = mx > 0 ? Math.round(f(t) / mx * 100) : 0; }); return r; };
  // (power, R.O.S., and this week: the best team 100 and the lowest 50, the rest in between, so the differences show;
  // a lineup spot or the bench: its share of the league's best)
  const spread = (f) => { const v = ids.map(f), mx = Math.max.apply(null, v), mn = Math.min.apply(null, v), r = {}; ids.forEach(t => { r[t] = mx <= 0 ? 0 : mx > mn ? Math.round(50 + 50 * (f(t) - mn) / (mx - mn)) : 100; }); return r; };
  const cols = { ros: spread(t => T[t].ros), now: spread(t => T[t].now), bench: idx(t => T[t].bench), power: spread(t => T[t].mu) };
  SLOTS.forEach(k => { cols['s_' + k] = idx(t => T[t].pos[k]); });
  const colRank = {}; Object.keys(cols).forEach(c => { colRank[c] = rankBy(t => cols[c][t] + (c === 'ros' ? T[t].ros / 1e6 : 0)); });
  // ---- Playoff odds: play the rest of the regular season 20,000 times
  const gauss = (() => { let seed = 7; const u = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; return () => Math.sqrt(-2 * Math.log(u() + 1e-12)) * Math.cos(2 * Math.PI * u()); })();
  const SIMS = 20000, spots = s.playoffs.teams, make = {}, first = {}, lastPl = {}, expW = {};
  ids.forEach(t => { make[t] = 0; first[t] = 0; lastPl[t] = 0; expW[t] = 0; });
  const left = []; for (let w = cur; w <= reg; w++) (sd.schedule[w] || []).forEach(g => left.push([g[0], g[1]]));
  for (let i = 0; i < SIMS; i++) {
    const W = {}, P = {}; ids.forEach(t => { W[t] = T[t].w + T[t].tie / 2; P[t] = T[t].pf; });
    left.forEach(g => { const a = T[g[0]].mu + T[g[0]].sigma * gauss(), b = T[g[1]].mu + T[g[1]].sigma * gauss(); P[g[0]] += a; P[g[1]] += b; if (a > b) W[g[0]]++; else W[g[1]]++; });
    const order = ids.slice().sort((a, b) => W[b] - W[a] || P[b] - P[a]);
    order.slice(0, spots).forEach(t => { make[t]++; }); first[order[0]]++; lastPl[order[N - 1]]++; ids.forEach(t => { expW[t] += W[t]; });
  }
  // ---- In the playoffs: the bracket played out 20,000 times with the app's own bracket rules (this week's games from
  // the live scores and projections, later weeks from each team's best lineup when the bench counts), and the Total
  // Points race through the last week
  const champ = {}, fin = {}, tp1 = {}, tp3 = {}, winNow = {}; ids.forEach(t => { champ[t] = 0; fin[t] = 0; tp1[t] = 0; tp3[t] = 0; winNow[t] = 0; });
  const seedsNow = PO ? LH.season.seeds(s, STAND) : [], seedOf = {}; seedsNow.forEach(x => { seedOf[x.team] = x.seed; });
  const shownSeed = LH.season.shownSeeds(s, seedsNow), seedNext = PO ? {} : LH.season.seedOrder(s, STAND);
  const tpSoFar = {}; ids.forEach(t => { tpSoFar[t] = finals.filter(w => w <= lastWk).reduce((a, w) => a + score(w, t), 0); });
  const status = {}, gameNow = {};
  const roundLabel = (r, g) => g.kind === 'third' ? 'Third Place Game' : r.name === 'Championship' ? CHAMP : r.name;
  if (PO && BR) {
    const SC = BT.scores || {};
    const liveFinal = (t) => { const x = SC[t] || {}, a = Number(x.actual) || 0, p = Math.max(a, Number(x.proj) || 0), rem = p - a; return p + (rem > 0 ? 2.4 * Math.sqrt(rem) * gauss() : 0); };
    const later = (t, w) => (isBB(w) ? T[t].per : T[t].mu) + T[t].sigma * gauss();
    const nowGames = weekGames(cur).filter(g => g.kind !== 'consolation');
    // (a playoff round of two weeks is decided by both weeks together)
    const curRound = (BR.rounds || []).filter(r => r.weeks.indexOf(cur) > -1)[0], curWeeks = curRound ? curRound.weeks : [cur];
    for (let i = 0; i < SIMS; i++) {
      const sim = {}; ids.forEach(t => { sim[t] = {}; for (let w = cur; w <= lastWk; w++) sim[t][w] = w === cur ? liveFinal(t) : later(t, w); });
      const ptsOf = (team, weeks) => weeks.reduce((a, w) => a + (sd.final && sd.final[w] ? score(w, team) : sim[team][w]), 0);
      const br = LH.season.bracket(s, seedsNow, ptsOf, () => true, () => 0);
      if (br && br.champion) { champ[br.champion]++; fin[br.champion]++; if (br.runnerUp) fin[br.runnerUp]++; }
      nowGames.forEach(g => { if (ptsOf(g.a, curWeeks) >= ptsOf(g.b, curWeeks)) winNow[g.a]++; else winNow[g.b]++; });
      const tot = ids.map(t => { let v = tpSoFar[t]; for (let w = cur; w <= lastWk; w++) v += sim[t][w]; return [t, v]; }).sort((a, b) => b[1] - a[1]);
      tp1[tot[0][0]]++; tot.slice(0, 3).forEach(x => { tp3[x[0]]++; });
    }
    ids.forEach(t => { make[t] = seedOf[t] ? SIMS : 0; first[t] = seedOf[t] === 1 ? SIMS : 0; status[t] = seedOf[t] ? { st: 'alive', seed: seedOf[t] } : { st: 'missed' }; });
    BR.rounds.forEach(r => r.games.forEach(g => {
      if (!g.a || !g.b || !g.a.team || !g.b.team) return;
      const rn = roundLabel(r, g);
      if (g.winner && g.kind !== 'third') { const lo = g.winner === 'a' ? g.b.team : g.a.team; status[lo] = { st: 'out', seed: seedOf[lo], round: rn }; }
      if (r.weeks.indexOf(cur) > -1) [[g.a.team, g.b.team], [g.b.team, g.a.team]].forEach(x => { gameNow[x[0]] = { w: cur, opp: x[1], round: rn, kind: g.kind, chance: Math.round(winNow[x[0]] / SIMS * 100) }; });
    }));
  }
  // ---- What can still happen, so a chance is 0% only when it can't happen and 100% only when it's certain (a tiny one
  // shows as under 1%): [possible, certain] for each team. Total Points first: possible while the team is still scoring
  // or nobody has passed it, certain once nobody can score any more. The title and the final: possible while the team is
  // still in the bracket, certain once it's won the title or reached the final. The playoffs, in the regular season: out
  // only when enough teams already have more wins than it can reach, in once too few can still reach its wins.
  const can = { odds: {}, fin: {}, champ: {}, tp: {} };
  {
    const SCn = BT.scores || {}, liveNow = cur <= lastWk && !(sd.final && sd.final[cur]);
    const remNow = (t) => { const x = SCn[t] || {}; return Math.max(0, (Number(x.proj) || 0) - (Number(x.actual) || 0)); };
    const more = (t) => cur < lastWk || (cur === lastWk && liveNow && remNow(t) > 0.05);
    const now = (t) => tpSoFar[t] + (liveNow ? Number((SCn[t] || {}).actual) || 0 : 0), anyMore = ids.some(more);
    ids.forEach(t => { can.tp[t] = [more(t) || ids.every(o => o === t || now(t) >= now(o)), !anyMore && ids.every(o => o === t || now(t) > now(o))]; });
    if (PO && BR) {
      const lastR = BR.rounds[BR.rounds.length - 1] || { games: [] }, fg = (lastR.games || []).filter(g => g.kind !== 'third' && g.kind !== 'consolation' && g.a && g.b && g.a.team && g.b.team)[0];
      const won = fg && fg.winner ? (fg.winner === 'a' ? fg.a.team : fg.b.team) : '';
      ids.forEach(t => { const alive = !!(status[t] && status[t].st === 'alive'), inF = !!fg && (fg.a.team === t || fg.b.team === t);
        can.champ[t] = [alive, won === t]; can.fin[t] = [alive || inF, inF]; can.odds[t] = [!!seedOf[t], !!seedOf[t]]; });
      // (a game this week is over once neither team has anything left to score)
      Object.keys(gameNow).forEach(t => { const g = gameNow[t]; g.done = !liveNow || (remNow(t) <= 0.05 && remNow(g.opp) <= 0.05 && (Number((SCn[t] || {}).actual) || 0) + (Number((SCn[g.opp] || {}).actual) || 0) > 0); });
    } else {
      const gl = {}; ids.forEach(t => { gl[t] = 0; }); left.forEach(g => { gl[g[0]]++; gl[g[1]]++; });
      const wins = (t) => T[t].w + T[t].tie / 2, byDiv = !!LH.settings.divPlayoffs(s);
      ids.forEach(t => { const above = ids.filter(o => o !== t && wins(o) > wins(t) + gl[t]).length, reach = ids.filter(o => o !== t && wins(o) + gl[o] >= wins(t)).length;
        const pos = byDiv || above < spots, sure = !byDiv && reach < spots; can.odds[t] = [pos, sure]; can.champ[t] = [pos, false]; can.fin[t] = [pos, false]; });
    }
  }
  const sure = (v, c) => !c ? v : c[1] ? 100 : !c[0] ? 0 : Math.min(99.9, Math.max(0.1, v));
  const tpRank = rankBy(t => tpSoFar[t]);
  const Phi = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
  const winChance = (a, b) => Phi((T[a].mu - T[b].mu) / Math.sqrt(T[a].sigma * T[a].sigma + T[b].sigma * T[b].sigma));
  const standRank = rankBy(t => (T[t].w + T[t].tie / 2) * 1e5 + T[t].pf);
  // ---- Awards for the season so far: every finished week, playoffs included, each saying when it happened
  // (in a playoff week, the bracket's games, the others being just for fun; whose score counts: everyone's in the
  // regular season or with Total Points, otherwise the bracket's teams')
  const roundOf = (w) => { let n = ''; if (w > reg && BR) BR.rounds.forEach(r => { if (r.weeks.indexOf(w) > -1) n = r.name === 'Championship' ? CHAMP : r.name; }); return n; };
  const multiWeek = (w) => !!(BR && BR.rounds.some(r => r.weeks.indexOf(w) > -1 && r.weeks.length > 1));
  const seasonScores = [], seasonGames = [];
  finals.forEach(w => {
    const wgAll = weekGames(w), wgPO = wgAll.filter(g => g.kind !== 'consolation'), wg = w > reg && wgPO.length ? wgPO : wgAll;
    const busy = {}; wg.forEach(g => { busy[g.a] = busy[g.b] = 1; });
    const cnt = (TP || w <= reg ? ids : ids.filter(t => busy[t])).filter(t => isFinite(score(w, t)));
    const place = (t) => cnt.filter(o => o !== t && score(w, o) > score(w, t)).length + 1;
    cnt.forEach(t => seasonScores.push({ w, t, v: score(w, t) }));
    // (a playoff round of two weeks or more is one game over all of them, so it isn't set against one-week games)
    if (multiWeek(w)) return;
    wg.forEach(g => {
      const a = score(w, g.a), b = score(w, g.b), bw = g.kind === 'consolation' || g.kind === 'regular' ? '' : bracketWinner(w, g.a, g.b);
      if (!isFinite(a) || !isFinite(b) || (!bw && a === b)) return;   // (a tie isn't a win or a loss)
      const x = (bw ? bw === g.a : a > b) ? { win: g.a, lose: g.b, ws: a, ls: b } : { win: g.b, lose: g.a, ws: b, ls: a };
      seasonGames.push(Object.assign(x, { w, m: x.ws - x.ls, few: cnt.length < 6, wp: place(x.win), lp: place(x.lose) }));
    });
  });
  // (one decimal place, like everywhere else; a tie goes to the earlier week; no closest game with one game, and the
  // luckiest win and toughest loss only from weeks when most of the league played)
  const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const ord = (n) => { const x = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (x[(v - 20) % 10] || x[v] || x[0]); };
  const nth = (p) => (p > 1 ? ord(p) + '-' : '') + 'highest score', when = (w) => 'Week ' + w + (roundOf(w) ? ', ' + roundOf(w) : '');
  const awFirst = (list, cmp) => list.slice().sort((a, b) => cmp(a, b) || a.w - b.w)[0];
  const awHi = awFirst(seasonScores, (a, b) => b.v - a.v), awLo = awFirst(seasonScores, (a, b) => a.v - b.v);
  const awWon = seasonGames.filter(g => g.m > 0), awMost = seasonGames.filter(g => !g.few);
  const awBlow = awFirst(awWon, (a, b) => b.m - a.m), awClose = awFirst(awWon, (a, b) => a.m - b.m);
  const awLucky = awFirst(awMost, (a, b) => b.wp - a.wp || a.ws - b.ws), awTough = awFirst(awMost, (a, b) => a.lp - b.lp || b.ls - a.ls);
  // each award: its number (big), what it's in (unit), a line saying what it means and when (sub), and who it was
  // against (other)
  const awards = [
    awHi && { k: 'flame', title: 'Top Score', t: awHi.t, big: f1(awHi.v), unit: 'pts', sub: when(awHi.w) },
    awLo && { k: 'snow', title: 'Lowest Score', t: awLo.t, big: f1(awLo.v), unit: 'pts', sub: when(awLo.w) },
    awBlow && { k: 'hammer', title: 'Biggest Blowout', t: awBlow.win, other: awBlow.lose, pre: 'by', big: f1(awBlow.m), unit: 'pts', sub: 'Week ' + awBlow.w },
    awWon.length < 2 ? null : { k: 'scale', title: 'Closest Game', t: awClose.win, other: awClose.lose, pre: 'by', big: f1(awClose.m), unit: 'pts', sub: 'Week ' + awClose.w },
    awLucky && { k: 'clover', title: 'Luckiest Win', t: awLucky.win, big: f1(awLucky.ws), unit: 'pts', sub: 'only the ' + nth(awLucky.wp) + ' in Week ' + awLucky.w },
    awTough && { k: 'cloud', title: 'Toughest Loss', t: awTough.lose, big: f1(awTough.ls), unit: 'pts', sub: 'the ' + nth(awTough.lp) + ' in Week ' + awTough.w }
  ].filter(Boolean);
  // ---- Weeks with the league's top score: every finished week, playoffs included (a shared top score counts as a part
  // of one, the way Money splits the weekly high score); Weekly High Points in a league that pays them, Top Scores otherwise
  const highs = {}; ids.forEach(t => { highs[t] = 0; });
  finals.forEach(w => { const r = sd.results[w] || {}, k = ids.filter(t => r[t] != null); if (!k.length) return; const top = Math.max.apply(null, k.map(t => Number(r[t]) || 0)), who = k.filter(t => (Number(r[t]) || 0) === top); who.forEach(t => { highs[t] += 1 / who.length; }); });
  const whp = !!(s.money && s.money.enabled && Number(s.money.weeklyPrize) > 0);
  // ---- Where each team stood right after the draft: the power ranking before any games, which is each roster's best
  // lineup by the first week's projections (the first week with saved lineups: the drafted teams, plus any moves before
  // it). No arrows when that week's projections aren't there.
  const w1 = finals.filter(w => Object.keys((sd.lineups || {})[w] || {}).length)[0];
  const startPer = {}; ids.forEach(t => { const ro = w1 ? ((sd.lineups[w1] || {})[t] || []) : []; startPer[t] = ro.length ? L.bestBall(s, ro, info, id => proj(w1, id) || 0).total : 0; });
  const startRank = w1 && ids.every(t => startPer[t] > 0) ? rankBy(t => startPer[t]) : null;
  // ---- Each team's projection for each finished week: its starters' projections that week (with the bench counting,
  // its best lineup by projections), the line on its Week by Week chart; none when that week's lineup or projections
  // aren't saved
  const projOf = (w, t) => { const ro = ((sd.lineups || {})[w] || {})[t] || []; if (!ro.length) return null;
    const tot = isBB(w) ? L.bestBall(s, ro, info, id => proj(w, id) || 0).total : ro.filter(e => L.isStarter(e.slot)).reduce((a, e) => a + (proj(w, e.id) || 0), 0);
    return tot > 0 ? r1(tot) : null; };
  // ---- Team list
  const teamOut = ids.map(t => { const x = T[t], tm = teams.filter(y => y.id === t)[0];
    return { id: t, name: tm.name,
      w: x.w, l: x.l, tie: x.tie, pf: r1(x.pf), pa: r1(x.pa), apW: x.apW, apL: x.apL, ew: r1(x.ew), luck: r1(x.w + x.tie / 2 - x.ew),
      avg: r1(x.avg), last3: r1(x.last3), sd: r1(x.sd), eff: Math.round(x.effAvg * 100), leftTot: r1(x.leftTot), mu: r1(x.mu),
      weeks: played.map(w => r1(x.weeks[w])), proj: played.map(w => projOf(w, t)), wl: played.map(w => x.wl[w] || ''), opp: played.map(w => x.opp[w] || ''), kind: played.map(w => x.kind[w] || (w <= reg ? 'regular' : '')),
      seed: shownSeed[t] || null, pseed: seedNext[t] || null, hs: Math.round(highs[t] * 100) / 100, start: startRank ? startRank[t] : null, status: status[t] || null, game: gameNow[t] || null, champ: sure(Math.round(champ[t] / SIMS * 1000) / 10, can.champ[t]), fin: sure(Math.round(fin[t] / SIMS * 1000) / 10, can.fin[t]),
      tp: sure(Math.round(tp1[t] / SIMS * 1000) / 10, can.tp[t]), tp3: Math.round(tp3[t] / SIMS * 1000) / 10, tpRank: tpRank[t], tpTotal: r1(tpSoFar[t]),
      power: powerRank[t], prev: prevRank[t], stand: standRank[t], cols: Object.keys(cols).reduce((o, c) => { o[c] = cols[c][t]; return o; }, {}), colRank: Object.keys(colRank).reduce((o, c) => { o[c] = colRank[c][t]; return o; }, {}),
      ros: r1(x.ros), now: r1(x.now), odds: sure(Math.round(make[t] / SIMS * 1000) / 10, can.odds[t]), first: Math.round(first[t] / SIMS * 1000) / 10, lastPl: Math.round(lastPl[t] / SIMS * 1000) / 10, projW: r1(expW[t] / SIMS),
      left: PO ? (gameNow[t] ? [{ w: cur, opp: gameNow[t].opp, chance: gameNow[t].chance, round: gameNow[t].round, kind: gameNow[t].kind, done: gameNow[t].done }] : []) : (() => { const o = []; for (let w = cur; w <= reg; w++) (sd.schedule[w] || []).forEach(g => { if (g[0] === t || g[1] === t) { const op = g[0] === t ? g[1] : g[0]; o.push({ w, opp: op, chance: Math.round(winChance(t, op) * 100) }); } }); return o; })() }; });
  const medians = played.map(w => { const v = ids.map(t => score(w, t)).sort((a, b) => a - b); return r1((v[N / 2 - 1] + v[N / 2]) / 2); });
  // ---- One player's page (or many: each week's lines and each position's players are worked out once, above)
  const me = opts.me || '';
  function playerOf(pid0) {
  const pid = Number(pid0), ppos = posKey(posOf(pid));
  const two = /RB|WR/.test(ppos), boomAt = two ? N / 2 : N / 4, bustAt = two ? 2 * N : N;
  const starters = () => bustAt;
  const weekly = finals.map(w => { const a = pts(w, pid), p = proj(w, pid), all = weekAll(w, ppos);
    const line = all[Math.min(all.length - 1, bustAt - 1)] || 0, top = all[Math.min(all.length - 1, boomAt - 1)] || 0;
    const bye = BYES[tmOf(pid)] === w, out = !bye && !a && !p;
    return { w, a: a == null ? null : r1(a), p: p == null ? null : r1(p), line: r1(line), top: r1(top), bye, out }; });
  const g = weekly.filter(x => x.a != null && !x.bye && !x.out), av = mean(g.map(x => x.a));
  const rostered = rosteredBy(), posPool = poolOf(ppos);
  // (never the player themselves)
  const fa = freeAgents(ppos).filter(id => String(id) !== String(pid))[0];
  const repl = fa ? ppg[fa] : (posPool.map(id => ppg[id])[starters(ppos)] || 0);
  const posRank = posPool.indexOf(String(pid)) + 1;
  return { id: pid, name: nameOf(pid), pos: ppos, tm: tmOf(pid), team: rostered[pid] || '', weekly, ppg: r1(av), last3: r1(mean(g.slice(-3).map(x => x.a))), cv: av ? Math.round(sdev(g.map(x => x.a)) / av * 100) : 0,
    boom: g.length ? Math.round(g.filter(x => x.a >= x.top).length / g.length * 100) : 0, bust: g.length ? Math.round(g.filter(x => x.a < x.line).length / g.length * 100) : 0,
    beat: Math.round(g.filter(x => x.p != null).filter(x => x.a > x.p).length / Math.max(1, g.filter(x => x.p != null).length) * 100), vor: r1(av - repl), repl: fa ? nameOf(fa) : '', replPpg: r1(repl),
    proj: r1(projNow(pid) || 0), ros: r1((function () { let t = 0; for (let w = cur; w <= (PO ? lastWk : reg); w++) t += BYES[tmOf(pid)] === w ? 0 : (w === cur ? (projNow(pid) || 0) : valNow(pid)); return t; })()), posRank, posCount: posPool.length };
  }
  const player = opts.pid ? playerOf(opts.pid) : null;
  const slotCols = SLOTS.map(k => ({ key: 's_' + k, label: slotLabel(k) }));
  const onRoster = {}; ids.forEach(t => (st.rosters[t] || []).forEach(e => { if (ppg[e.id] != null) onRoster[e.id] = r1(ppg[e.id]); }));
  return { ppg: onRoster, slotCols, league: { name: s.league.name, season: s.league.season, cur, last, reg, lastWeek: lastWk, po: PO, tp: TP, champ: CHAMP, n: N, spots, playoffStart: s.playoffs.startWeek, me, weeks: played, regWeeks: regPlayed, medians, sims: SIMS, K, whp }, teams: teamOut, awards: awards.map(a => Object.assign(a, { name: teams.filter(y => y.id === a.t)[0].name, otherName: a.other ? teams.filter(y => y.id === a.other)[0].name : '' })), player };

  };

  // ---- Kept in the cache (in pieces, since one entry holds about 100 KB)
  const cache = () => { try { return CacheService.getScriptCache(); } catch (e) { return null; } };
  const version = () => { const c = cache(); return (c && c.get('LH_BOOT_V')) || '0'; };
  const kept = (key, secs, make) => {
    const c = cache();
    if (c) { try { const n = Number(c.get(key + '_n')); if (n) { const parts = c.getAll(Array.from({ length: n }, (_, i) => key + '_' + i)); let t = ''; for (let i = 0; i < n; i++) { if (parts[key + '_' + i] == null) { t = null; break; } t += parts[key + '_' + i]; } if (t) return JSON.parse(t); } } catch (e) {} }
    const out = make(), text = JSON.stringify(out);
    if (c) { try { const o = {}; let n = 0; for (let i = 0; i < text.length; i += 90000) o[key + '_' + (n++)] = text.slice(i, i + 90000); o[key + '_n'] = String(n); c.putAll(o, secs); } catch (e) {} }
    return out;
  };
  const boot = () => JSON.parse(LH.api.bootCached());
  // (the league's season has to be under way: before the first finished week there's nothing to work out)
  const ready = () => { const sd = LH.store.get('season'); return !!(sd && Object.keys(sd.final || {}).some(w => sd.final[w])); };
  INS.forLeague = () => {
    if (!ready()) return { ins: null };
    return { ins: kept('LH_INS_' + version(), 600, () => INS.compute({ boot: boot() })) };
  };
  // Players the league has never had (Trending's free agents and defenses): their games this season, looked up from
  // ESPN all at once when Trending is kept ({ season, fin, at, ids, weeks: { week: { id: line } } }), so they have
  // pages too
  const EXTRA = 'ins_extra';
  const extras = () => { const x = LH.store.get(EXTRA), lg = LH.store.get('league') || {}; return x && x.season === ((lg.settings || {}).league || {}).season ? x : null; };
  const inExtra = (pid) => { const x = extras(); return !!(x && x.ids.indexOf(pid) > -1); };
  // A player's page: worked out along with everyone else's at once. The 10-minute job keeps them all in the league's
  // spreadsheet (its hidden "_d_ins_players" tab) and works them out again once a week is finished, or when rosters
  // have changed (at most once an hour), so a page opens from saved text instead of being worked out while someone
  // waits; each one is in the script cache too, for speed.
  const playersKey = () => {
    const sd = LH.store.get('season') || {}, st = LH.store.get('state') || {}, r = JSON.stringify(st.rosters || {});
    let h = 5381; for (let i = 0; i < r.length; i++) h = ((h << 5) + h + r.charCodeAt(i)) | 0;
    const ex = extras();
    return Object.keys(sd.final || {}).filter(w => sd.final[w]).length + '_' + (h >>> 0).toString(36) + (ex && ex.at ? '_' + ex.at.toString(36) : '');
  };
  const PAGES = 'ins_players';
  const finCount = () => { const sd = LH.store.get('season') || {}; return Object.keys(sd.final || {}).filter(w => sd.final[w]).length; };
  const pageKey = (k, p) => 'LH_INSP3_' + p + '_' + k;
  const cachePages = (k, pages) => {
    const c = cache(); if (!c) return;
    try { const o = {}; let n = 0; Object.keys(pages).forEach(p => { o[pageKey(k, p)] = JSON.stringify(pages[p]); if (++n % 100 === 0) { c.putAll(o, 21600); Object.keys(o).forEach(x => delete o[x]); } }); if (Object.keys(o).length) c.putAll(o, 21600); } catch (e) {}
  };
  // (a player with no games this season has no page)
  const page = (P) => P && P.weekly.some(x => x.a != null) ? P : null;
  // (everyone who can have a page: anyone on a roster now, and anyone whose stats the league has saved this season)
  const onRoster = (pid) => { const st = LH.store.get('state') || {}; return Object.keys(st.rosters || {}).some(t => (st.rosters[t] || []).some(e => Number(e.id) === pid)); };
  const pagePids = (extra) => {
    const st = LH.store.get('state') || {}, fin = (LH.store.get('season') || {}).final || {}, ids = {};
    (extra || []).concat((extras() || {}).ids || []).forEach(id => { ids[Number(id)] = 1; });
    Object.keys(st.rosters || {}).forEach(t => (st.rosters[t] || []).forEach(e => { ids[Number(e.id)] = 1; }));
    Object.keys(fin).filter(w => fin[w]).forEach(w => Object.keys((LH.store.get('stats_' + w) || {}).rows || {}).forEach(id => { ids[Number(id)] = 1; }));
    return Object.keys(ids).map(Number).filter(Boolean);
  };
  const workOut = (pids) => {
    const lg = LH.store.get('league') || {}, season = ((lg.settings || {}).league || {}).season;
    const lookup = (w, ids) => LH.data.lookup(season, w, ids, LH.league.keepStats(lg.settings));
    const all = INS.compute({ boot: boot(), pids, playerOnly: true, lookup, extra: (extras() || {}).weeks }).players, out = {};
    Object.keys(all).forEach(p => { out[p] = page(all[p]); });
    return out;
  };
  // (the job: '' when the saved pages are up to date)
  INS.keepPlayers = (force) => {
    if (!ready()) return '';
    const k = playersKey(), saved = LH.store.get(PAGES), ex = extras();
    // (roster changes wait up to an hour; a finished week, or a new Trending player without a page, doesn't wait)
    const newTrend = !!(saved && saved.p && ex && ex.ids.some(id => !(id in saved.p)));
    if (!force && saved && saved.p && (saved.key === k || (saved.fin === finCount() && Date.now() - saved.at < 3600000 && !newTrend))) return '';
    const p = workOut(pagePids());
    LH.store.put(PAGES, { key: k, fin: finCount(), at: Date.now(), p });
    cachePages(k, p);
    return 'player pages kept: ' + Object.keys(p).length;
  };
  INS.forPlayer = (id) => {
    const pid = Number(id);
    if (!pid) throw new Error('Which player?');
    if (!ready()) return { player: null };
    const c = cache(), k = playersKey();
    if (c) { try { const hit = c.get(pageKey(k, pid)); if (hit) return { player: JSON.parse(hit) }; } catch (e) {} }
    // the saved pages (someone added to a roster since they were saved, or a new Trending player, is worked out now,
    // with everyone else)
    const saved = LH.store.get(PAGES);
    if (saved && saved.p && (pid in saved.p || (!onRoster(pid) && !inExtra(pid)))) return { player: saved.p[pid] || null };
    // nothing saved yet: everyone's worked out now, and kept in the cache
    const out = workOut(pagePids([pid]));
    cachePages(k, out);
    return { player: out[pid] || null };
  };

  // ---- Trending: Sleeper's most-added players in the last 24 hours, each matched to this league's player by name (a
  // defense by its team). Sleeper's own list of players is large, so only the ones on the list are read out of it.
  const norm = (x) => String(x || '').toLowerCase().replace(/\b(jr|sr|ii|iii|iv|v)\b\.?/g, '').replace(/[^a-z]/g, '');
  const ESPN_TM = { WAS: 'WSH', LA: 'LAR', JAC: 'JAX' };
  const objectAt = (text, i) => { let depth = 0, inStr = false; for (let j = i; j < text.length; j++) { const ch = text[j]; if (inStr) { if (ch === '\\') j++; else if (ch === '"') inStr = false; continue; } if (ch === '"') inStr = true; else if (ch === '{') depth++; else if (ch === '}') { depth--; if (!depth) return text.slice(i, j + 1); } } return ''; };
  const trendNow = () => {
    const get = (url) => { const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }); if (r.getResponseCode() !== 200) throw new Error('Sleeper answered ' + r.getResponseCode()); return r.getContentText(); };
    const top = JSON.parse(get('https://api.sleeper.app/v1/players/nfl/trending/add?lookback_hours=24&limit=25')) || [];
    const all = get('https://api.sleeper.app/v1/players/nfl');
    const lg = LH.league.load(), season = lg ? lg.settings.league.season : new Date().getFullYear();
    const uni = (LH.data.universe(season) || {}).p || {}, names = {}, defs = {};
    // (a player has a page when the league has their stats: anyone who has been on a roster)
    const seen = {}, fin = (LH.store.get('season') || {}).final || {};
    Object.keys(fin).filter(w => fin[w]).forEach(w => Object.keys((LH.store.get('stats_' + w) || {}).rows || {}).forEach(id => { seen[id] = 1; }));
    Object.keys(uni).forEach(id => { const u = uni[id]; if (/D\/ST|DEF|DST/.test(u[1])) defs[u[2]] = id; else if (!names[norm(u[0])]) names[norm(u[0])] = id; });
    const rows = top.map(x => {
      const i = all.indexOf('"' + x.player_id + '":{'); if (i < 0) return null;
      let p = null; try { p = JSON.parse(objectAt(all, i + String(x.player_id).length + 3)); } catch (e) { return null; }
      const def = p.position === 'DEF', team = ESPN_TM[p.team] || p.team || '', name = def ? (p.first_name + ' ' + p.last_name).trim() : p.full_name || (p.first_name + ' ' + p.last_name).trim();
      const id = def ? defs[team] : (p.espn_id && uni[p.espn_id] ? String(p.espn_id) : names[norm(name)]);
      return name && p.position ? { name, pos: p.position, team, count: x.count, inj: p.injury_status || '', id: id ? Number(id) : null, has: !!(id && seen[id]) } : null;
    }).filter(Boolean);
    return { at: Date.now(), trend: rows };
  };
  // (kept in the league's spreadsheet by the 10-minute job, every 3 hours while Insights are on; worked out on the spot
  // only when nothing is saved)
  const TREND = 'ins_trend';
  INS.keepTrending = (force) => {
    if (!ready()) return '';
    // (every 3 hours; right away when the Trending players the league never had haven't been looked up yet this season)
    const saved = LH.store.get(TREND);
    if (!force && saved && Date.now() - saved.at < 3 * 3600000 && extras()) return '';
    const t = trendNow();
    // (the Trending players the league has no games for: their season from ESPN, in one request; a player kept
    // from before is looked up again only once another week is finished)
    let looked = 0;
    try {
      const lg = LH.store.get('league') || {}, season = lg.settings.league.season, sd = LH.store.get('season') || {};
      const fin = Object.keys(sd.final || {}).filter(w => sd.final[w]).map(Number).sort((a, b) => a - b);
      const need = U.uniq(t.trend.filter(x => x.id && !x.has).map(x => Number(x.id)));
      const old = extras(), prev = old && old.fin === fin.length ? old : null;
      const have = prev ? prev.ids.filter(id => need.indexOf(id) > -1) : [], fresh = need.filter(id => have.indexOf(id) < 0);
      const weeks = {}; fin.forEach(w => { weeks[w] = {}; have.forEach(id => { const r = (prev.weeks[w] || {})[id]; if (r) weeks[w][id] = r; }); });
      if (fresh.length && fin.length) { const got = LH.data.lookupWeeks(season, fin, fresh, LH.league.keepStats(lg.settings)); fin.forEach(w => Object.assign(weeks[w], got[w] || {})); looked = fresh.length; }
      const ids = have.concat(fresh);
      if (!old || looked || ids.length !== old.ids.length || prev !== old) LH.store.put(EXTRA, { season, fin: fin.length, at: Date.now(), ids, weeks });
      t.trend.forEach(x => { if (x.id && ids.indexOf(Number(x.id)) > -1 && fin.some(w => { const r = weeks[w][x.id]; return !!(r && (r.a || r.p)); })) x.has = true; });
    } catch (e) { console.log('Trending players’ games failed: ' + (e.stack || e)); }
    LH.store.put(TREND, t);
    return 'trending kept: ' + t.trend.length + (looked ? ', games looked up for ' + looked : '');
  };
  INS.trending = () => {
    const saved = LH.store.get(TREND);
    if (saved && saved.trend && Date.now() - saved.at < 12 * 3600000) return saved;
    return kept('LH_TREND', 3 * 3600, trendNow);
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
