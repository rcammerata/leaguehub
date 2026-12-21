/*
 * The app, part 3: This Week (Top Scores and every matchup, in the league site's own look), a matchup with both
 * lineups side by side and the win probability, the player card, and another team's roster.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, V = LH.live, esc = U.esc;
  const NFL = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears',
    CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans',
    IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders',
    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets',
    PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans',
    WSH: 'Washington Commanders', FA: 'Free Agent' };
  APP.NFL = NFL;
  // Matchup colors, the same six as the league site: your own matchup is first and black (yellow in dark mode), then
  // (in the playoffs) the bracket's games, then the rest, each in schedule order; signed out, no matchup is yours
  const COLORS = ['var(--mc-black)', '#cc0000', '#3d85c6', '#6aa84f', '#8e7cc3', '#e69138'];
  const ordered = () => {
    const my = APP.myTeam(), games = (APP.state.boot.games || []).slice();
    const group = (g) => my && (g.a === my || g.b === my) ? 0 : g.kind && g.kind !== 'regular' && g.kind !== 'consolation' ? 1 : 2;
    return games.map((g, i) => ({ g, i })).sort((x, y) => group(x.g) - group(y.g) || x.i - y.i).map(x => x.g);
  };
  APP.orderedGames = ordered;
  const KIND = { final: 'Championship', third: 'Third Place', bracket: 'Playoffs', consolation: 'Consolation' };
  // The playoff round a week is in ("Quarterfinals", "Semifinals"; the last one is the league's own name for its title
  // game, like "Super Bowl"), or '' for a regular season week
  APP.champName = () => APP.settings().league.champLabel || 'Championship';
  // (a round of two weeks says which one: "Semifinals, Week 2 of 2")
  APP.roundOf = (w) => { const b = APP.state.realBoot || APP.state.boot, br = b && b.bracket; return (br && br.rounds.filter(x => x.weeks.indexOf(Number(w)) > -1)[0]) || null; };
  APP.roundName = (w) => {
    const r = APP.roundOf(w), n = r ? r.weeks.length : 0;
    return r ? (r.name === 'Championship' ? APP.champName() : r.name) + (n > 1 ? ', Week ' + (r.weeks.indexOf(Number(w)) + 1) + ' of ' + n : '') : '';
  };
  // "Matchups" with its note, and in the playoffs a Playoff Bracket button at the right, as tall as both lines
  APP.matchupsHead = (playoff, from) => {
    const b = APP.state.realBoot || APP.state.boot, head = APP.section('Matchups', 'Click matchup for further details');
    if (!playoff || !(b && b.bracket)) return head;
    return '<div class="sh-row">' + head + '<a class="btn sh-btn" href="#playoffs" data-go="#playoffs" data-from="' + esc(from) + '">' + APP.icon('playoffs') + 'Playoff Bracket</a></div>';
  };
  const NBSP = ' ';

  const score = (id) => (APP.state.boot.scores || {})[id] || { actual: 0, proj: 0, starters: [], bench: [] };
  // A matchup's link: this week's, or (on a past week's page) that week's
  const mHref = (a, b) => (APP.state.pastWk ? '#wm/' + APP.state.pastWk + '/' : '#m/') + esc(a) + (b ? '/' + esc(b) : '');
  // A team is final once every starter's game is over (or the week has been closed)
  const isDone = (sc) => !!sc.final || !!sc.done;
  APP.scoreOf = score;
  // (a score the commissioner typed in during Backup Mode is settled: its players don't move it)
  APP.winProb = (a, b) => V.winProb({ actual: a.actual, proj: a.proj, final: isDone(a), starters: a.manual ? [] : (a.starters || []).filter(p => p.id) }, { actual: b.actual, proj: b.proj, final: isDone(b), starters: b.manual ? [] : (b.starters || []).filter(p => p.id) });
  const record = (id) => { const r = (APP.state.boot.standings || []).filter(x => x.id === id)[0]; return r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') : ''; };
  const results = (A, B) => {
    if (isDone(A) && isDone(B)) { const ra = A.actual > B.actual ? 'win' : A.actual < B.actual ? 'lose' : 'tie'; return [ra, ra === 'win' ? 'lose' : ra === 'lose' ? 'win' : 'tie', true]; }
    return [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];
  };
  // A green up arrow (or red down arrow) beside a team's projection when its starters, as played so far, are 10 or
  // more points above (or below) the projections they started the week with. Lineup changes don't move it: each
  // starter is compared with their own original projection.
  const liveOf = (p) => { const g = APP.nflGame(p.tm); if (g && g !== 'BYE' ? g.s === 'post' : p.started && Number(p.r) === 0) return U.num(p.a); return (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p); };
  APP.trendOf = (sc) => (sc && sc.starters || []).filter(p => p && p.id).reduce((t, p) => t + liveOf(p) - U.num(p.p), 0);
  // (until the team's score is final: then there's no projection left to move)
  APP.trend = (sc) => { if (!sc || isDone(sc)) return ''; const d = APP.trendOf(sc); return d >= 10 ? '<span class="trend up" title="' + APP.projPts(d) + ' above the starters’ projections">▲</span>' : d <= -10 ? '<span class="trend down" title="' + APP.projPts(-d) + ' below the starters’ projections">▼</span>' : ''; };
  // A player's own arrow, like the team's: their live projection 3 or more points above (or below) what they were
  // projected for the week, only while their game is on (not before it, and not once it's over). In a matchup it sits
  // on the outer side of the number (the team on the left has it on the left, the team on the right on the right); in a
  // column of numbers, before them.
  const playing = (p) => { const g = APP.nflGame(p.tm); return g && g !== 'BYE' ? g.s === 'in' : !!p.started && Number(p.r) > 0; };
  APP.ptrend = (p, before) => {
    if (!p || !p.id || !p.started || !playing(p)) return '';
    const d = liveOf(p) - U.num(p.p), cls = before ? ' pre' : '';
    return d >= 3 ? '<span class="trend up' + cls + '" title="' + APP.projPts(d) + ' above the projection">▲</span>' : d <= -3 ? '<span class="trend down' + cls + '" title="' + APP.projPts(-d) + ' below the projection">▼</span>' : '';
  };
  const noteFor = (sc, r) => r === 'win' ? 'Win' : r === 'lose' ? 'Loss' : r === 'tie' ? 'Tie' : isDone(sc) ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual);
  const noteHtml = (sc, r) => esc(noteFor(sc, r)) + (/^(win|lose|tie)$/.test(r) || isDone(sc) ? '' : APP.trend(sc));
  const gameLabel = (g) => g.kind && g.kind !== 'regular' ? (g.kind === 'final' ? APP.champName() : g.kind === 'bracket' && g.round ? g.round : KIND[g.kind] || g.round || '') : '';
  const colorOf = (g) => COLORS[Math.max(0, ordered().indexOf(g)) % COLORS.length];
  // A playoff round of two weeks (the scores add up): from its second week a game shows the round's total (the week
  // before added in), and its result and win probability go by it; in its first week nothing is decided yet (a
  // finished week just says Final). twoWeek gives null for any other game.
  const twoWeek = (g, wk) => {
    const rd = g.kind && g.kind !== 'regular' && g.kind !== 'consolation' ? APP.roundOf(wk) : null;
    if (!rd || rd.weeks.length < 2) return null;
    const b = APP.state.boot, i = rd.weeks.indexOf(Number(wk)), prior = (id) => rd.weeks.slice(0, i).reduce((a, w) => a + U.num(((b.results || {})[w] || {})[id]), 0);
    return { weeks: rd.weeks, first: i === 0, last: i === rd.weeks.length - 1, total: (sc, id) => Object.assign({}, sc, { actual: U.num(sc.actual) + prior(id), proj: U.num(sc.proj) + prior(id), week: U.num(sc.actual) }) };
  };
  const notYet = (A, B) => [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];
  // ("Semifinals, Week 1 of 2", then "Semifinals, Weeks 14 and 15 Combined")
  const twoLabel = (k, tw) => tw.first ? k + ', Week 1 of ' + tw.weeks.length : k + ', Weeks ' + tw.weeks.join(' and ') + ' Combined';

  // ---- This Week
  // One team's line in a matchup: its logo, its name over the manager, and its score over its projection (or the result)
  const sideRow = (id, sc, res) => {
    const t = APP.team(id);
    return '<div class="side ' + res + '">' + APP.logo(id) + '<div class="who"><div class="tn">' + esc(t.name) + '</div><div class="mg">' + (esc(t.manager) || NBSP) + '</div></div>' +
      '<div class="pts"><div class="score">' + APP.pts(sc.actual) + '</div><div class="note">' + noteHtml(sc, res) + '</div></div></div>';
  };
  const matchCard = (g) => {
    const tw = twoWeek(g, APP.state.boot.week.shown), A0 = score(g.a), B0 = score(g.b), k0 = gameLabel(g), k = tw && k0 ? twoLabel(k0, tw) : k0;
    const A = tw && !tw.first ? tw.total(A0, g.a) : A0, B = tw && !tw.first ? tw.total(B0, g.b) : B0, r = tw && !tw.last ? notYet(A, B) : results(A, B);
    return '<a class="card match" href="' + mHref(g.a, g.b) + '" style="--mc:' + colorOf(g) + '" aria-label="Matchup details for ' + esc(APP.team(g.a).name + ' vs ' + APP.team(g.b).name) + '">' +
      (k ? '<div class="mk">' + esc(k) + '</div>' : '') + sideRow(g.a, A, r[0]) + '<div class="vs"></div>' + sideRow(g.b, B, r[1]) + '</a>';
  };
  // When a list's longest name doesn't fit, every name in that list gets narrower letters (then smaller ones)
  // together, so rows keep one size and one look. (Measured exactly: part of a pixel over still shows "...")
  const over = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05; };
  APP.fitGroup = (els, minStretch, minScale, lastStretch) => {
    els = els.filter(el => el.clientWidth > 0);
    els.forEach(el => { el.style.fontSize = el.style.fontStretch = ''; });
    if (!els.some(over)) return;
    let stretch = 100, size = parseFloat(getComputedStyle(els[0]).fontSize);
    const floor = size * minScale, set = () => els.forEach(el => { el.style.fontStretch = stretch + '%'; el.style.fontSize = size + 'px'; });
    while (els.some(over) && stretch > minStretch) { stretch -= 3; set(); }
    while (els.some(over) && size > floor) { size -= 0.5; set(); }
    // a small phone and a very long name: narrower still, before anything is cut off
    while (els.some(over) && stretch > (lastStretch || minStretch)) { stretch -= 2; set(); }
  };
  // Each list on the page is fitted on its own: [the list, the lines in it]
  const FIT = [['.matches', '.side .tn'], ['.matches', '.side .mg'], ['.mh', '.mh-side .tn'], ['.mh', '.mh-side .mg'], ['.mh', '.mh-side .note'], ['.tbl', '.tn'], ['.tbl', '.mg'],
    ['.race-list', '.who .tn'], ['.klist', '.who .tn'], ['.klist', '.who .mg'], ['.people', '.tw .tn'], ['.people', '.tw .mg'], ['.status-list', '.tn'], ['.weeks', '.wk .v'], ['.bracket', '.bteam .bnm'], ['.seasons', '.season-cols li .t'],
    ['.list:not(.says)', '.item .tn'], ['.list:not(.says)', '.item .t2'], ['.cmg-list', '.tn']];
  // Selectors on one line: when they don't fit, their buttons get less padding, then narrower letters, then smaller
  // ones (all of them together); only if that isn't enough do they go onto a second line. Switches that fill the line
  // (Standings | Points and the divisions) never go onto a second line: every button the same width while a little
  // squeezing does it, then each button as wide as its words plus an even share of what's left, squeezed as needed.
  const fitSegs = (root) => root.querySelectorAll('.segs').forEach(row => {
    // (fits: nothing runs past the row's right edge, the invisible copy on Total Points included)
    const btns = [].slice.call(row.querySelectorAll('button')), fits = () => { const r = row.getBoundingClientRect(), edge = r.right - (parseFloat(getComputedStyle(row).paddingRight) || 0) + 1;
      return row.scrollWidth <= row.clientWidth + 1 && [].every.call(row.children, k => k.getBoundingClientRect().right <= edge); };
    const clear = () => btns.forEach(b => { b.style.padding = b.style.fontStretch = b.style.fontSize = ''; });
    const fill = row.classList.contains('fill');
    row.classList.remove('wrap', 'loose'); clear();
    if (fits() || !btns.length) return;
    const cs = getComputedStyle(btns[0]);
    let pad = parseFloat(cs.paddingLeft) || 14, stretch = parseFloat(cs.fontStretch) || 100, size = parseFloat(cs.fontSize) || 14;
    const set = () => btns.forEach(b => { b.style.padding = '7px ' + pad + 'px'; b.style.fontStretch = stretch + '%'; b.style.fontSize = size + 'px'; });
    if (fill) {
      while (!fits() && pad > 8) { pad -= 1; set(); }
      while (!fits() && stretch > 88) { stretch -= 3; set(); }
      if (fits()) return;
      row.classList.add('loose');
    }
    while (!fits() && pad > 7) { pad -= 1; set(); }
    while (!fits() && stretch > 76) { stretch -= 3; set(); }
    while (!fits() && pad > 5) { pad -= 1; set(); }
    while (!fits() && size > 13) { size -= 0.5; set(); }
    while (!fits() && stretch > 64) { stretch -= 2; set(); }
    if (!fits() && !fill) { clear(); row.classList.add('wrap'); }
  });
  // after every page draw
  APP.fitAll = () => {
    const root = document.getElementById('main'); if (!root) return;
    FIT.forEach(f => root.querySelectorAll(f[0]).forEach(box => APP.fitGroup([].slice.call(box.querySelectorAll(f[1])), 80, 0.86, 64)));
    fitSegs(root);
  };
  window.addEventListener('resize', () => { clearTimeout(APP._fitC); APP._fitC = setTimeout(APP.fitAll, 150); });
  // the league's font arrives after the first draw: fit again with it
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { APP.fitAll(); if (APP.fitBrand) APP.fitBrand(); });
  // Top Scores: every team in a strip that slides on its own, by projection (by score once every team is final)
  const topScores = (ids) => {
    const all = ids.every(id => isDone(score(id)));
    const order = ids.slice().sort((x, y) => all ? score(y).actual - score(x).actual : score(y).proj - score(x).proj);
    const copy = (hidden) => order.map((id, i) => '<a class="tk" draggable="false" href="' + mHref(id) + '"' + (hidden ? ' tabindex="-1" aria-hidden="true"' : '') + '>' +
      '<span class="tk-r">' + (i + 1) + '.' + APP.logo(id, 'xs') + '</span><span class="tk-n">' + esc(APP.team(id).name) + '</span><span class="tk-s"><b>' + APP.pts(score(id).actual) + '</b>' +
      (isDone(score(id)) ? '' : ' (Proj: ' + APP.projPts(score(id).proj, score(id).actual) + APP.trend(score(id)) + ')') + '</span></a>').join('');
    APP.onScreen(APP.tickerStart);
    return APP.section('Top Scores', all ? 'Sorted by score' : 'Sorted by projection') + '<div class="card ticker" id="ticker"><div class="tk-track">' + copy(false) + copy(true) + '</div></div>';
  };
  // After the league's last game (Season Over, then the Offseason): this season's champion (with second and third), the
  // top three in total points, and the way to the bracket, the final standings, and League History. Before a season
  // starts: last season's champion.
  const offseason = () => {
    const b = APP.state.boot, s = APP.settings(), br = b.bracket, h = (b.history || [])[0], d = b.draft || {};
    const parts = [], over = APP.seasonDone();
    if (over && br && br.champion) {
      const label = s.league.champLabel || 'Championship', team = APP.team(br.champion);
      const total = (id) => U.sum(Object.keys(b.results || {}), w => U.num((b.results[w] || {})[id]));
      const place = (n, id, right) => id ? '<div class="place"><span class="p">' + n + '</span><span class="who so-who">' + APP.logo(id, 'xs') + '<span>' + esc(APP.team(id).name) + '</span></span><span class="amt">' + right + '</span></div>' : '';
      parts.push('<div class="payouts so"><div class="card so-champ"><h3>' + esc(b.league.season + ' ' + label + ' Champion') + '</h3>' +
        '<div class="so-team">' + APP.logo(br.champion) + '<div><b>' + esc(team.name) + '</b>' + (team.manager ? '<span class="sub">' + esc(team.manager) + '</span>' : '') + '</div></div>' +
        place(2, br.runnerUp, '<span class="so-l">Runner-Up</span>') + place(3, br.third, '<span class="so-l">Third Place</span>') + '</div>' +
        '<div class="card"><h3>Total Points</h3>' + b.teams.map(t => ({ id: t.id, v: total(t.id) })).sort((x, y) => y.v - x.v).slice(0, 3).map((x, i) => place(i + 1, x.id, APP.pts(x.v))).join('') + '</div></div>' +
        '<div class="btns so-go"><a class="btn" href="#playoffs" data-go="#playoffs" data-from="#home|' + esc((APP.homeTab() || ['Season Over'])[0]) + '">Playoff Bracket</a><a class="btn" href="#standings">Final Standings</a><a class="btn" href="#history">League History</a></div>');
    }
    else if (br && br.champion) parts.push('<div class="card empty"><p><b>' + esc(b.league.season) + ' Champion: ' + esc(APP.team(br.champion).name) + '</b></p>' + (APP.team(br.champion).manager ? '<p class="sub">' + esc(APP.team(br.champion).manager) + '</p>' : '') + '</div>');
    else if (h && (h.champion || [])[0]) parts.push('<div class="card empty"><p><b>' + esc(h.season) + ' Champion: ' + esc(h.champion[0].manager || h.champion[0].team) + '</b></p>' + (h.champion[0].manager ? '<p class="sub">' + esc(h.champion[0].team) + '</p>' : '') + '</div>');
    if (d.when) parts.push('<div class="card empty"><p><b>Draft: ' + esc(U.when(d.when, { date: true })) + '</b></p><p class="sub"><a class="link" href="#draft">Go to the Draft</a></p></div>');
    if (!parts.length) parts.push('<div class="card empty"><p><b>No games this week.</b></p><p class="sub">Scores and matchups show up here when the season starts.</p></div>');
    // (the season's end has its own layout: the two cards side by side on a computer, then the buttons)
    return over && br && br.champion ? parts.join('') : '<div class="matches">' + parts.join('') + '</div>';
  };
  APP.views.home = () => {
    const b = APP.state.boot, wk = b.week, s = APP.settings();
    // (from Start the Next Season until the draft is done, This Week is the Preseason: the draft, keepers, draft order)
    if (b.preseason && APP.views.preseason) return APP.views.preseason();
    if (!wk.shown) return APP.title(APP.seasonOver() ? 'Season Over' : 'Offseason', APP.seasonDone() && !APP.seasonOver() ? 'The ' + (Number(b.league.season) + 1) + ' season starts in September' : b.league.season + ' Season') + offseason();
    const held = wk.current && wk.shown !== wk.current;
    let html = APP.title('Week ' + wk.shown, wk.playoff ? APP.roundName(wk.shown) || 'Playoffs' : 'Regular Season');
    // before the draft (nobody has players yet): when it is, and the way in
    const d = b.draft || {}, drafted = Object.keys(b.rosters || {}).some(t => (b.rosters[t] || []).length);
    if (!drafted && d.status !== 'done') html += '<div class="card empty" style="margin-bottom:14px"><p><b>' + (d.status === 'live' ? 'The draft is on now' : d.when ? 'Draft: ' + esc(U.when(d.when, { date: true })) : 'The draft hasn’t been scheduled yet') + '</b></p><p class="sub"><a class="link" href="#draft">' + (d.status === 'live' ? 'Join the Draft' : 'Go to the Draft') + '</a></p></div>';
    if (held && s.display.holdLastWeek) html += '<div class="notice">Final scores. Week ' + wk.current + ' shows here ' + U.DOW[s.display.holdDay] + ' at ' + ((s.display.holdHour % 12) || 12) + ' ' + (s.display.holdHour < 12 ? 'AM' : 'PM') + '.</div>';
    const games = ordered();
    const ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));
    if (ids.some(id => score(id).actual > 0 || score(id).proj > 0)) html += topScores(ids);
    if (games.length) html += APP.matchupsHead(wk.playoff, '#home|This Week') + '<div class="matches">' + games.map(matchCard).join('') + '</div>';
    else html += '<div class="card empty"><p><b>No matchups this week.</b></p></div>';
    return html;
  };

  // ---- Any week of the season (Past Weeks, and My Team's week picker), asked for when it's needed. A finished week
  // never changes, so it's kept; any other is asked for again after a minute.
  APP.state.weeks = APP.state.weeks || {};
  APP.weekData = (w, team) => {
    const k = w + ':' + (team || ''), have = APP.state.weeks[k];
    if (have && have.d && !have.d.error && (have.d.final || Date.now() - have.at < 60000)) return have.d;
    if (have && have.d && have.d.error) return have.d;
    if (!have || !have.asking) {
      APP.state.weeks[k] = Object.assign({}, have || {}, { asking: true });
      APP.api('week', team ? { week: w, team } : { week: w })
        .then(d => { APP.state.weeks[k] = { d, at: Date.now() }; Object.assign(APP.state.boot.players || {}, d.players || {}); APP.render(); })
        .catch(e => { APP.state.weeks[k] = { d: { error: e.message }, at: Date.now() }; APP.render(); });
    }
    return (have && have.d) || null;
  };
  // Draws a page as if that week were the one on This Week: its lineups, scores, matchups and NFL games
  APP.withWeek = (d, fn) => {
    const b = APP.state.boot, outer = !APP.state.realBoot;
    if (outer) APP.state.realBoot = b;
    APP.state.boot = Object.assign({}, b, { scores: d.scores || {}, games: d.games || [], nfl: Object.assign({}, b.nfl, { games: d.nfl || {} }),
      week: Object.assign({}, b.week, { shown: d.week, playoff: d.playoff, bestBall: d.bestBall }), players: Object.assign({}, b.players, d.players) });
    try { return fn(); } finally { APP.state.boot = b; if (outer) APP.state.realBoot = null; }
  };
  // The week the page on screen shows (for a player card opened from it)
  APP.inShownWeek = (fn) => {
    const r = APP.route(), w = r.name === 'week' || r.name === 'wm' ? APP.state.pastWk : r.name === 'team' ? APP.state.teamWk : 0;
    const d = w && (APP.state.weeks[w + ':'] || APP.state.weeks[w + ':' + APP.myTeam()] || {}).d;
    return d && d.scores ? APP.withWeek(d, fn) : fn();
  };
  const finishedWeeks = () => Object.keys(APP.state.boot.results || {}).map(Number).filter(w => (APP.state.boot.finals || {})[w] || w < (APP.state.boot.week.current || 99)).sort((a, b) => a - b);
  const loading = '<div class="loading"><span class="spin"></span>Loading the week…</div>';
  const failed = (d) => '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
  APP.actions.weekRetry = () => { Object.keys(APP.state.weeks).forEach(k => { if (APP.state.weeks[k].d && APP.state.weeks[k].d.error) delete APP.state.weeks[k]; }); APP.render(); };
  // ---- Past Weeks: a finished week's Top Scores and matchups, like This Week, marked Final
  APP.views.week = (wArg) => {
    const weeks = finishedWeeks(), s = APP.settings();
    APP.state.pastWk = 0;
    if (!weeks.length) return APP.title('Past Weeks') + '<div class="card empty"><p><b>No finished weeks yet.</b></p><p class="sub">Each week shows up here once it’s final.</p></div>';
    const w = weeks.indexOf(Number(wArg)) > -1 ? Number(wArg) : weeks[weeks.length - 1], i = weeks.indexOf(w);
    const nav = '<div class="wknav"><button type="button" class="wkstep" data-go="#week/' + (weeks[i - 1] || w) + '"' + (i ? '' : ' disabled') + ' aria-label="Earlier week">' + APP.icon('back') + '</button>' +
      '<label class="wkpick past"><span class="wkv" aria-hidden="true">Week ' + w + '</span><select data-change="weekGo" aria-label="Week">' + weeks.slice().reverse().map(x => '<option value="' + x + '"' + (x === w ? ' selected' : '') + '>Week ' + x + '</option>').join('') + '</select></label>' +
      '<button type="button" class="wkstep nx" data-go="#week/' + (weeks[i + 1] || w) + '"' + (i < weeks.length - 1 ? '' : ' disabled') + ' aria-label="Later week">' + APP.icon('back') + '</button></div>';
    // "Week 13 Final" in the heading, Final in grey at the same size
    const head = APP.title('Week ' + w, w > s.schedule.regularWeeks ? APP.roundName(w) || 'Playoffs' : 'Regular Season').replace('<h1>Week ' + w + '</h1>', '<h1>Week ' + w + ' <span class="h1-tag">Final</span></h1>') + nav;
    const d = APP.weekData(w);
    if (!d) return head + loading;
    if (d.error) return head + failed(d);
    APP.state.pastWk = w;
    return head + APP.withWeek(d, () => {
      const games = ordered(), ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));
      return (ids.length ? topScores(ids) : '') + (games.length ? APP.matchupsHead(w > s.schedule.regularWeeks, '#week/' + w + '|Week ' + w) + '<div class="matches">' + games.map(matchCard).join('') + '</div>' : '<div class="card empty"><p><b>No matchups that week.</b></p></div>');
    });
  };
  APP.actions.weekGo = (el) => APP.go('#week/' + el.value);
  // A past week's matchup (or a team's lineup that week)
  APP.views.wm = (wArg, a, bId) => {
    const w = Number(wArg), d = APP.weekData(w);
    APP.state.pastWk = 0;
    if (!d) return APP.back('#week/' + w, 'Week ' + w) + loading;
    if (d.error) return APP.back('#week/' + w, 'Week ' + w) + failed(d);
    APP.state.pastWk = w;
    return APP.withWeek(d, () => APP.views.m(a, bId));
  };

  // ---- Ticker motion: slides on its own and pauses while touched (phones) or while the mouse is over it (computers).
  // After a swipe it waits 3 seconds before moving again; once the mouse moves off it, half a second (and a bit over a
  // second after scrolling it sideways). Phones swipe it; computers scroll it sideways. (It slides even with the
  // computer's reduce-motion setting on, which many computers have on to save power; My Settings can keep it still.)
  const SPEED = 30, RESUME = 3000, RESUME_MOUSE = 500, RESUME_WHEEL = 1200;
  const tk = { el: null, track: null, w: 0, pos: 0, vel: 0, last: 0, raf: 0, drag: null, hover: false, focus: false, resumeAt: 0, noClick: false };
  APP.tickerStart = () => {
    const el = document.getElementById('ticker');
    if (!el) { tk.el = null; return; }
    if (el !== tk.el) { tk.el = el; tk.track = el.firstChild; bind(el); }
    tk.drag = null; tk.hover = false; tk.focus = false; tk.vel = 0;
    const items = tk.track.children, half = items.length / 2;
    tk.w = half ? items[half].offsetLeft - items[0].offsetLeft : 0;
    el.scrollLeft = 0; paint();
    if (!tk.raf) { tk.last = 0; tk.raf = requestAnimationFrame(frame); }
  };
  const paint = () => { if (!tk.w || !tk.track) return; const x = ((tk.pos % tk.w) + tk.w) % tk.w; tk.track.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)'; };
  const frame = (t) => {
    tk.raf = 0;
    if (!tk.el || !tk.el.isConnected) return;
    const dt = tk.last ? Math.min(0.05, (t - tk.last) / 1000) : 0;
    tk.last = t;
    if (!tk.drag) {
      if (Math.abs(tk.vel) > 20) { tk.pos += tk.vel * dt; tk.vel *= Math.pow(0.04, dt); }
      else if (!APP.prefs().still && !tk.hover && !tk.focus && Date.now() >= tk.resumeAt) tk.pos += SPEED * dt;
    }
    paint();
    tk.raf = requestAnimationFrame(frame);
  };
  const bind = (el) => {
    const hold = (ms) => { tk.resumeAt = Date.now() + (ms == null ? RESUME : ms); };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; tk.drag = { id: e.pointerId, x: e.clientX, pos: tk.pos, lastX: e.clientX, lastT: e.timeStamp, moved: 0 }; tk.vel = 0; tk.noClick = false; });
    el.addEventListener('pointermove', (e) => {
      const g = tk.drag; if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      if (!g.captured && Math.abs(dx) > 5) { g.captured = true; try { el.setPointerCapture(e.pointerId); } catch (err) {} }
      if (!g.captured) return;
      g.moved = Math.max(g.moved, Math.abs(dx));
      const dtm = e.timeStamp - g.lastT;
      if (dtm > 0) tk.vel = 0.8 * (-(e.clientX - g.lastX) / dtm * 1000) + 0.2 * tk.vel;
      g.lastX = e.clientX; g.lastT = e.timeStamp; tk.pos = g.pos - dx; paint();
    });
    const end = (e) => { const g = tk.drag; if (!g || e.pointerId !== g.id) return; tk.drag = null; tk.noClick = g.moved > 5; if (e.type === 'pointercancel' || e.timeStamp - g.lastT > 90) tk.vel = 0; hold(); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => { if (tk.noClick) { e.preventDefault(); e.stopPropagation(); tk.noClick = false; } }, true);
    el.addEventListener('wheel', (e) => {
      let dx = e.deltaX, dy = e.deltaY;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      if (Math.abs(dx) <= Math.abs(dy)) return;
      e.preventDefault(); tk.vel = 0; tk.pos += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1); paint(); hold(RESUME_WHEEL);
    }, { passive: false });
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tk.hover = true; });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tk.hover = false; hold(RESUME_MOUSE); } });
    el.addEventListener('focusin', (e) => { let kb = false; try { kb = e.target.matches(':focus-visible'); } catch (err) {} const a = kb && e.target.closest('.tk'); if (a) { tk.focus = true; el.scrollLeft = 0; tk.pos = a.offsetLeft - 12; paint(); } });
    el.addEventListener('focusout', () => { if (tk.focus) { tk.focus = false; hold(); } });
  };

  // ---- A matchup: both lineups side by side, spot by spot
  APP.PCARDS = [];
  const gameOf = (p) => APP.nflGame(p.tm);
  const doneOf = (p, g) => g && g !== 'BYE' ? g.s === 'post' : !!p.started && Number(p.r) === 0;
  // Under the points: the projection before kickoff and after the game, the live projection during it
  const projOf = (p, g) => (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p);
  const cells = (p, sideCls, team) => {
    if (!p || !p.id) return { who: '<div class="pl none ' + sideCls + '"><div class="pn">Empty</div><div class="pg">' + NBSP + '</div><div class="ps">' + NBSP + '</div></div>',
      pts: '<div class="pp ' + sideCls + '"><b class="dash">–</b><small>' + NBSP + '</small></div>' };
    const g = gameOf(p), line = APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '';
    const cls = sideCls + (doneOf(p, g) ? ' done' : '');
    const i = APP.PCARDS.push({ id: p.id, p, team }) - 1;
    // the name, then his NFL team's logo, then any injury tag; the position is already in the middle column
    return {
      who: '<div class="pl ' + cls + '" data-pc="' + i + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details"><div class="pn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
        '<div class="pg' + (g && g.s === 'in' ? ' on' : '') + '">' + (line || NBSP) + '</div><div class="ps">' + (stats || '–') + '</div></div>',
      pts: '<div class="pp ' + cls + '" data-pc="' + i + '">' + (p.started ? '<b>' + APP.pts(p.a) + '</b>' : '<b class="dash">–</b>') + '<small>' + (sideCls === 'L' ? APP.ptrend(p, true) : '') + APP.projPts(projOf(p, g), p.started ? p.a : null) + (sideCls === 'R' ? APP.ptrend(p) : '') + '</small></div>'
    };
  };
  const rows = (listA, listB, ta, tb) => {
    let out = '';
    for (let i = 0; i < Math.max(listA.length, listB.length); i++) {
      const a = listA[i], b = listB[i], L = cells(a, 'L', ta), R = cells(b, 'R', tb);
      const sk = (a && a.slot) || (b && b.slot) || 'BN';
      out += '<div class="lr">' + L.who + L.pts + '<div class="sl">' + esc(sk === 'BN' ? 'BE' : APP.slot(sk)) + '</div>' + R.pts + R.who + '</div>';
    }
    return out;
  };
  // Shrinks any line that doesn't fit its column, then narrows its letters, so every player keeps exactly four lines
  APP.fitLines = () => {
    document.querySelectorAll('.lr .pl > div').forEach(el => {
      el.style.fontSize = el.style.fontStretch = '';
      if (!el.clientWidth || !over(el)) return;
      let size = parseFloat(getComputedStyle(el).fontSize), stretch = 100;
      const floor = size * 0.8;
      while (over(el) && size > floor) { size -= 0.5; el.style.fontSize = size + 'px'; }
      while (over(el) && stretch > 80) { stretch -= 5; el.style.fontStretch = stretch + '%'; }
    });
  };
  window.addEventListener('resize', () => { clearTimeout(APP._fit); APP._fit = setTimeout(APP.fitLines, 150); });
  APP.views.m = (aId, bId) => {
    const b = APP.state.boot, games = b.games || [];
    let g = games.filter(x => (x.a === aId && (!bId || x.b === bId)) || (x.b === aId && (!bId || x.a === bId)))[0];
    if (!g) { if (!bId) return APP.views.teamview(aId); g = { a: aId, b: bId, kind: 'regular' }; }
    const wk = b.week.shown, tw = twoWeek(g, wk), A0 = score(g.a), B0 = score(g.b);
    const A = tw && !tw.first ? tw.total(A0, g.a) : A0, B = tw && !tw.first ? tw.total(B0, g.b) : B0, r = tw && !tw.last ? notYet(A, B) : results(A, B);
    APP.state.title = APP.team(g.a).name + ' vs ' + APP.team(g.b).name;
    APP.PCARDS = [];
    const head = (id, sc, res, cls) => '<div class="mh-side ' + cls + ' ' + res + '"><div class="mh-top">' + APP.logo(id) + '<div class="mh-score">' + APP.pts(sc.actual) + '</div></div>' +
      '<div class="tn">' + esc(APP.team(id).name) + '</div><div class="mg">' + (esc([APP.team(id).manager, record(id)].filter(Boolean).join(' ')) || NBSP) + '</div><div class="note">' + noteHtml(sc, res) + '</div>' + (tw && !tw.first ? '<div class="mg">Week ' + esc(wk) + ': ' + APP.pts(sc.week) + '</div>' : '') + (sc.manual ? '<div class="mg">Score entered by the commissioner</div>' : '') + '</div>';
    const past = APP.state.pastWk;
    let html = (past ? APP.back('#week/' + past, 'Week ' + past) : APP.back('#home', (APP.homeTab() || [])[0] || 'This Week')) + '<div class="card mh" style="--mc:' + colorOf(g) + '">' +
      (past ? '<div class="mh-k">' + esc((gameLabel(g) ? gameLabel(g) + ', ' : '') + 'Week ' + wk + ', Final') + '</div>' : gameLabel(g) ? '<div class="mh-k">' + esc(tw ? twoLabel(gameLabel(g), tw) : gameLabel(g) + ' (Week ' + wk + ')') + '</div>' : '') + '<div class="mh-grid">' + head(g.a, A, r[0], 'L') + head(g.b, B, r[1], 'R') + '</div>';
    if (APP.settings().display.winProb && (A.starters.length || B.starters.length)) {
      const wpA = APP.winProb(A, B), pa = V.shownPct(wpA, r[2]), my = APP.state.token ? APP.myTeam() : '';
      // (before it's over, a long shot reads under 1% and the favorite over 99%, never 0% or 100%)
      const lo = !r[2] && wpA * 100 < 0.5, hi = !r[2] && wpA * 100 > 99.5, la = lo ? '<1' : hi ? '>99' : String(pa), lb = hi ? '<1' : lo ? '>99' : String(100 - pa);
      // your own matchup: your side green when you're favored, red when you're not (the other side plain)
      const side = (mine, pct) => mine ? (pct > 50 ? ' class="me-up"' : pct < 50 ? ' class="me-down"' : '') : my === g.a || my === g.b ? '' : pct > 50 ? ' class="fav"' : '';
      const fa = side(my === g.a, pa), fb = side(my === g.b, 100 - pa);
      html += '<div class="wpl">Win Probability' + (tw && !tw.last ? ' (This Week)' : '') + '</div><div class="wp"><b' + fa + '>' + esc(la) + '%</b><div class="wpbar" role="img" aria-label="Win probability ' + esc(la) + ' to ' + esc(lb) + ' percent"><i' + fa + ' style="width:' + pa + '%"></i><i' + fb + ' style="width:' + (100 - pa) + '%"></i></div><b' + fb + '>' + esc(lb) + '%</b></div>';
    }
    html += '</div>';
    const ta = APP.team(g.a).name, tb = APP.team(g.b).name;
    if (!A.starters.length && !B.starters.length) html += '<div class="card empty" style="margin-top:12px"><p class="sub">' + (A.noPlayers ? 'Only the final scores are kept for this week.' : 'Player scores show up here after the next score update.') + '</p></div>';
    else html += '<div class="card lineup">' + rows(A.starters, B.starters, ta, tb) + (A.bench.length || B.bench.length ? '<div class="lsec">Bench' + (A.benchPts || B.benchPts ? ': ' + APP.pts(A.benchPts) + ' to ' + APP.pts(B.benchPts) : '') + '</div>' + rows(A.bench, B.bench, ta, tb) : '') + '</div>';
    APP.onScreen(APP.fitLines);
    APP.onScreen(APP.refreshCard);
    return html;
  };

  // ---- Player card (click a player anywhere)
  const plain = (n) => { n = Math.round(U.num(n) * 100) / 100; return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  APP.findPlayer = (id) => {
    const b = APP.state.boot;
    for (const t of Object.keys(b.scores || {})) {
      const sc = b.scores[t], hit = sc.starters.concat(sc.bench).filter(p => p && Number(p.id) === Number(id))[0];
      if (hit) return Object.assign({ team: t, bench: sc.bench.indexOf(hit) > -1 }, hit);
    }
    const p = APP.player(id), owner = Object.keys(b.rosters || {}).filter(t => b.rosters[t].some(e => Number(e.id) === Number(id)))[0];
    return Object.assign({ id: Number(id), team: owner || '' }, p, withProj(id));
  };
  // A player on nobody's lineup (a free agent, or someone on waivers): this week's projection and score from the
  // Players list, or looked up when the card opens
  const withProj = (id) => {
    const x = (APP.state.extraPlayers || {})[id]; if (!x || x.proj == null) return {};
    const g = ((APP.state.boot.nfl || {}).games || {})[x.tm];
    return { p: x.proj, a: x.pts || 0, sa: x.sa || null, started: !!(g && g.s && g.s !== 'pre' && x.sa) };
  };
  const cardHtml = (p) => {
    const b = APP.state.boot, s = APP.settings(), g = gameOf(p), def = APP.isDef(p), wk = b.week.shown || b.week.current || '';
    const meta = [p.j ? '#' + p.j : '', APP.pos(p.pos), NFL[p.tm] || p.tm].filter(Boolean).join(', ');
    // (on waivers only while the waiver period lasts: after that, a free agent)
    // (and from the Players page's list when it has the player: it also knows a player whose game has started)
    const lp = (APP.state.plist || []).filter(x => Number(x.id) === Number(p.id))[0];
    const wUntil = lp && lp.status === 'waivers' ? lp.until : (b.waivers || {})[p.id], onW = !!wUntil && wUntil > Date.now();
    const team = p.team ? APP.team(p.team).name + (p.bench ? ', Bench' : '') : onW ? 'On waivers until ' + U.when(wUntil) : 'Free agent';
    // one row of small tiles: this week, the projection, the bye week, and the season so far (from ESPN)
    const sea = (APP.state.pseason || {})[p.id], bye = ((b.nfl || {}).byes || {})[p.tm];
    const tiles = [['Week ' + wk, p.started ? APP.pts(p.a) : '–'], ['Projected', APP.projPts(projOf(p, g), p.started ? p.a : null) + APP.ptrend(p)]];
    if (bye) tiles.push(['Bye Week', esc(bye)]);
    tiles.push([esc(s.league.season) + ' Points', sea ? APP.pts(sea.sp) : '–'], ['Average', sea && sea.sa != null ? APP.projPts(sea.sa) : '–']);
    const game = g === 'BYE' ? 'Bye Week' : APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '', photo = APP.photoUrl(p, true);
    const list = LH.scoring.breakdown(p.sa, s.scoring) || [];
    const trs = list.map(r => '<tr><td>' + esc(LH.scoring.label(r[0])) + '</td><td class="num">' + (r[1] && !r[3] ? plain(r[2] / r[1]) : '–') + '</td><td class="num">' + plain(r[1]) + '</td>' +
      '<td class="num' + (r[2] < 0 ? ' neg' : '') + '">' + (r[2] < 0 ? '−' + APP.pts(-r[2]) : APP.pts(r[2])) + '</td></tr>').join('');
    const details = trs ? '<table class="pc-tbl"><thead><tr><th>Scoring Category</th><th class="num">Points Per</th><th class="num">#</th><th class="num">Score</th></tr></thead><tbody>' + trs +
      '</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class="num">' + APP.pts(p.a) + '</td></tr></tfoot></table>' : '<p class="sub">' + (p.started ? 'No scoring plays yet' : g === 'BYE' ? 'On a bye this week' : 'Hasn’t played yet this week') + '</p>';
    // (the commissioner changed this player's stats, or set the points, for this week)
    const fixed = p.fx ? '<p class="sub pc-fix">' + (p.fx === 'pts' ? 'The commissioner set this player’s points for week ' + esc(wk) + '.' : 'The commissioner changed this player’s stats for week ' + esc(wk) + '.') + '</p>' : '';
    // (the Players page's buttons, the card's size: Add (Now), Claim (the day it clears), Trade, or Drop for your own)
    const my = APP.myTeam(), free = !p.team, onEspn = APP.onEspn(), held = (b.held || {})[p.id];
    const act = free ? (held ? '' : onW ? '<button class="btn claim" data-act="addStart" data-w="1" data-id="' + p.id + '">Claim (' + esc(APP.waiverDay(wUntil)) + ')</button>' : '<button class="btn add" data-act="addStart" data-id="' + p.id + '">Add (Now)</button>')
      : p.team === my ? '<button class="btn drop" data-act="dropOne" data-id="' + p.id + '">Drop</button>' : '<button class="btn trade" data-go="#trades/new/' + esc(p.team) + '/' + p.id + '">Trade</button>';
    const acts = !onEspn && my && wk && !b.closed && act ? '<div class="btns pc-acts">' + act + '</div>' : '';
    return '<div class="pc-bg" data-pc-close></div><div class="pc" role="dialog" aria-modal="true" aria-labelledby="pc-name" tabindex="-1">' +
      '<button type="button" class="pc-x" data-pc-close aria-label="Close">' + APP.icon('close') + '</button>' +
      '<div class="pc-hd">' + (photo ? '<img src="' + esc(photo) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
      '<div class="pc-hi"><div class="pc-n" id="pc-name">' + cardName(def ? APP.short(p.n, 'DST') : p.n, p) + '</div><div class="pc-m">' + esc(meta) + '</div><div class="pc-t">' + esc(team) + '</div>' +
      '</div></div>' +
      '<div class="pc-tiles" style="--n:' + tiles.length + '">' + tiles.map(t => '<div class="pc-tile"><b>' + t[1] + '</b><small>' + t[0] + '</small></div>').join('') + '</div>' + (p.inj && !def ? injReport(p) : '') +
      (game ? '<div class="pc-game"><span class="k">Week ' + esc(wk) + '</span>' + game + (stats ? '<div class="ps2">' + stats + '</div>' : '') + '</div>' : '') + acts +
      '<h3>Score Details</h3>' + details + fixed + '</div>';
  };
  // The card's name line: the name, then his NFL team's logo and any injury tag, which stay with the last word
  const cardName = (n, p) => {
    const w = String(n || '').split(' '), last = w.pop();
    const tag = p.inj ? '<span class="pc-inj" title="' + esc(APP.injName(p.inj)) + '">' + esc(APP.injShort(p.inj)) + '</span>' : '';
    return (w.length ? esc(w.join(' ')) + ' ' : '') + '<span class="nw">' + esc(last) + APP.nflLogo(p.tm, 'pc-nfl') + tag + '</span>';
  };
  // Under the tiles for an injured player: "Injury Report: Out (Ankle), estimated return Sun, Dec 6" (from ESPN)
  const injReport = (p) => {
    const r = (APP.state.pinj || {})[p.id] || {}, back = r.back ? new Date(r.back) : null;
    const when = back && !isNaN(back) ? back.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
    return '<div class="pc-injr"><b>Injury Report:</b> <span class="iw">' + esc(r.status || APP.injName(p.inj)) + '</span>' + (r.type ? ' (' + esc(r.type) + ')' : '') + (when ? ', estimated return <span class="nw">' + esc(when) + '</span>' : '') + '</div>';
  };
  // The season so far and the injury report come from ESPN when a card opens (once per player)
  const cardExtras = (p) => {
    const id = Number(p.id), st = APP.state, asks = [];
    st.pseason = st.pseason || {}; st.pinj = st.pinj || {};
    if (!(id in st.pseason)) asks.push(APP.seasonLine(id).then(v => { st.pseason[id] = v; }));
    if (p.inj && !APP.isDef(p) && !(id in st.pinj)) asks.push(APP.injuryReport(id).then(v => { st.pinj[id] = v; }));
    // (a free agent opened from somewhere other than the Players page: find their projection)
    if (!p.team && p.p == null && p.n && !/^Player \d/.test(p.n) && APP.state.boot.week.current != null) {
      asks.push(APP.api('players', { q: p.n, show: 'all', limit: 10 }).then(r => {
        const hit = (r.players || []).filter(x => Number(x.id) === id)[0];
        if (hit) { st.extraPlayers = st.extraPlayers || {}; st.extraPlayers[id] = Object.assign({}, st.extraPlayers[id], hit); }
      }).catch(() => {}));
    }
    if (asks.length) Promise.all(asks).then(() => { if (pcOpen && pcOpen.id === id) APP.refreshCard(); });
  };
  let pcOpen = null;
  APP.openCard = (id, from) => {
    const p = APP.inShownWeek(() => APP.findPlayer(id));
    pcOpen = { id: Number(id), from: from || null };
    let el = document.getElementById('pcard');
    if (!el) { el = document.createElement('div'); el.id = 'pcard'; document.body.appendChild(el); }
    el.innerHTML = APP.inShownWeek(() => cardHtml(p));
    cardExtras(p);
    document.body.style.overflow = 'hidden';
    const box = el.querySelector('.pc'); if (box) box.focus({ preventScroll: true });
  };
  APP.closeCard = () => {
    const el = document.getElementById('pcard'); if (!el || !el.innerHTML) return;
    el.innerHTML = ''; document.body.style.overflow = '';
    if (pcOpen && pcOpen.from && document.body.contains(pcOpen.from)) pcOpen.from.focus();
    pcOpen = null;
  };
  // After new scores: the open card shows the same player's new numbers
  APP.refreshCard = () => { if (pcOpen) { const el = document.getElementById('pcard'); if (el && el.innerHTML) { const box = el.querySelector('.pc'), y = box ? box.scrollTop : 0; el.innerHTML = APP.inShownWeek(() => cardHtml(APP.findPlayer(pcOpen.id))); const nb = el.querySelector('.pc'); if (nb) nb.scrollTop = y; } } };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-pc-close]')) { APP.closeCard(); return; }
    const c = e.target.closest('[data-pc]');
    if (c) { const x = APP.PCARDS[Number(c.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, c); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') APP.closeCard();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-pc][role="button"]')) { e.preventDefault(); const x = APP.PCARDS[Number(e.target.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, e.target); }
  });
  APP.actions.card = (el) => APP.openCard(el.getAttribute('data-id'), el);

  // ---- Another team's page: like My Team (each player's spot in its position's color, the picture, the name with the NFL
  // logo, the game, the stats, and the points over the projection; tap a player for their card), to look at only
  APP.views.teamview = (id) => {
    const b = APP.state.boot, sc = score(id), t = APP.team(id);
    APP.state.title = t.name;
    const row = (p, k) => APP.rosterRow(p && p.id ? Object.assign({}, APP.player(p.id), p) : null, k);
    const sec = (h) => APP.section(h).replace('<div class="sh">', '<div class="sh tsh">');
    const none = (x) => '<div class="item two"><div class="faint">' + x + '</div><div></div></div>';
    const r = (b.standings || []).filter(x => x.id === id)[0], info = APP.joinLine([t.manager, r ? record(id) + ', ' + APP.ordinal(r.rank) : '']);
    const head = '<div class="th th2">' + APP.logo(id, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (info ? '<p class="lede">' + esc(info) + '</p>' : '') + '</div>' +
      (b.week.shown ? '<div class="ths"><b>' + APP.pts(sc.actual) + '</b><small>' + (sc.final ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual) + APP.trend(sc)) + '</small></div>' : '') + '</div>';
    const bench = sc.bench.filter(p => p.slot !== 'IR'), ir = sc.bench.filter(p => p.slot === 'IR');
    return APP.back('#standings', 'Standings') + head +
      sec('Starters') + '<div class="card list rlist">' + (sc.starters.map(p => row(p, p.slot)).join('') || none('No lineup yet.')) + '</div>' +
      (bench.length ? sec('Bench') + '<div class="card list rlist">' + bench.map(p => row(p, 'BN')).join('') + '</div>' : '') +
      (ir.length ? sec('IR') + '<div class="card list rlist">' + ir.map(p => row(p, 'IR')).join('') + '</div>' : '') +
      (APP.myTeam() && APP.myTeam() !== id && !APP.onEspn() ? '<div class="btns" style="margin-top:12px"><button class="btn" data-go="#trades/new/' + esc(id) + '">Propose a Trade</button><button class="btn" data-go="#messages/dm/' + esc(id) + '">Send a Message</button></div>' : APP.myTeam() && APP.myTeam() !== id ? '<div class="btns" style="margin-top:12px"><button class="btn" data-go="#messages/dm/' + esc(id) + '">Send a Message</button></div>' : '');
  };
})();
