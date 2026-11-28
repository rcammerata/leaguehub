/*
 * The app, part 7: the league, in the league site's own look. Standings (overall and by division), Total Points with
 * every week's scores and the weekly high scores, the playoff bracket, Money, Activity, League History (with the
 * commissioner's editor), League Rules (with the full scoring table), and the More menu.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const chev = () => APP.icon('chev', 'chev');
  const sub = (cur) => '<div class="seg" role="group" aria-label="Standings pages">' + [['standings', 'Standings'], ['points', 'Points'], ['playoffs', 'Playoffs']]
    .map(x => '<button type="button" data-go="#' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>').join('') + '</div>';
  const nameCell = (id) => '<div class="tw">' + APP.logo(id, 'sm') + '<div><div class="tn">' + esc(APP.team(id).name) + '</div>' + APP.mgr(id) + '</div></div>';
  const finished = () => Object.keys(APP.state.boot.results || {}).map(Number).sort((a, b) => a - b);
  const seasonTotal = (id) => U.sum(finished(), w => U.num(APP.state.boot.results[w][id]));

  // ---- Standings
  APP.views.standings = (mode) => {
    const b = APP.state.boot, s = APP.settings(), rows = b.standings || [], divs = b.divisions || [];
    mode = mode || 'overall';
    const started = rows.some(r => r.w + r.l + r.t > 0);
    let list = rows.slice();
    if (mode !== 'overall') list = list.filter(r => APP.team(r.id).division === mode);
    const ties = rows.some(r => r.t);
    let html = '<h1>Standings</h1><p class="lede">The top ' + s.playoffs.teams + ' make the playoffs</p>' + sub('standings');
    if (divs.length) html += '<div class="seg" role="group" aria-label="Choose standings" style="margin-left:8px">' + [['overall', 'Overall']].concat(divs.map(d => [d.id, d.name]))
      .map(x => '<button type="button" data-go="#standings/' + esc(x[0]) + '" aria-pressed="' + (mode === x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>';
    html += '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Team</th><th class="num">Record</th><th class="num">Points</th></tr></thead><tbody>';
    list.forEach((r, i) => {
      if (mode === 'overall' && i === s.playoffs.teams && started) html += '<tr class="cutline" aria-hidden="true"><td colspan="4"><div><span>Playoff Line</span></div></td></tr>';
      html += '<tr class="tap" data-go="#teamview/' + esc(r.id) + '"><td class="rk">' + (mode === 'overall' ? r.rank : i + 1) + '</td><td>' + nameCell(r.id) + '</td><td class="num big">' + r.w + '-' + r.l + (ties ? '-' + r.t : '') + '</td><td class="num">' + APP.pts(r.pf) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    const tb = { points: 'total points', h2h: 'head-to-head record, then total points', division: 'division record, then total points' }[s.schedule.tiebreak];
    if (tb) html += '<p class="sub" style="margin-top:12px">Ties in the standings are broken by ' + tb + '.</p>';
    return html;
  };

  // ---- Total Points
  // Every team's score for each week: finished weeks, and this week so far
  const weekly = () => {
    const b = APP.state.boot, out = { max: 0, weeks: [] }, cur = b.week.shown && !(b.results || {})[b.week.shown] ? b.week.shown : 0;
    finished().forEach(w => { const sc = b.results[w]; Object.keys(sc).forEach(k => { out.max = Math.max(out.max, U.num(sc[k])); }); out.weeks.push({ n: w, live: false, scores: sc }); });
    if (cur) { const sc = {}; let any = false; Object.keys(b.scores || {}).forEach(id => { const a = U.num(b.scores[id].actual); if (a > 0) any = true; sc[id] = a; out.max = Math.max(out.max, a); }); if (any) out.weeks.push({ n: cur, live: true, scores: sc }); }
    return out;
  };
  // Weekly high scores (ties split the prize)
  const highs = () => finished().map(w => {
    const sc = APP.state.boot.results[w], ids = Object.keys(sc); if (!ids.length) return null;
    const top = Math.max.apply(null, ids.map(id => U.num(sc[id])));
    return { n: w, score: top, teams: ids.filter(id => U.num(sc[id]) === top) };
  }).filter(Boolean);
  const weekList = (id, W, hi) => {
    const s = APP.settings(), fin = [];
    let rows = '', po = false;
    W.weeks.forEach(w => {
      const v = w.scores[id]; if (v == null) return;
      let rank = 1; Object.keys(w.scores).forEach(k => { if (U.num(w.scores[k]) > U.num(v)) rank++; });
      if (!w.live) fin.push({ n: w.n, v: U.num(v) });
      const high = !w.live && hi.some(h => h.n === w.n && h.teams.indexOf(id) > -1);
      if (w.n > s.schedule.regularWeeks && !po) { po = true; rows += '<div class="wsec">Playoffs</div>'; }
      rows += '<div class="wkr' + (high ? ' hi' : '') + (w.live ? ' live' : '') + '"><span class="wn">Week ' + w.n + '</span><span class="wb"><i style="width:' + (W.max > 0 ? Math.max(2, Math.round(U.num(v) / W.max * 100)) : 0) + '%"></i></span>' +
        '<b class="ws">' + APP.pts(v) + '</b><span class="wr">' + (w.live ? 'So Far' : APP.ordinal(rank)) + '</span></div>';
    });
    if (!rows) return '<div class="wkl"><p class="sub">No weekly scores yet</p></div>';
    let sum = '';
    if (fin.length > 1) {
      let best = fin[0], low = fin[0], total = 0;
      fin.forEach(x => { total += x.v; if (x.v > best.v) best = x; if (x.v < low.v) low = x; });
      sum = '<div class="wkl-sum"><span>Average <b>' + APP.pts(U.round(total / fin.length, 2)) + '</b></span><span>Best <b>' + APP.pts(best.v) + '</b> (Week ' + best.n + ')</span><span>Lowest <b>' + APP.pts(low.v) + '</b> (Week ' + low.n + ')</span></div>';
    }
    return '<div class="wkl">' + sum + rows + '</div>';
  };
  APP.views.points = () => {
    const b = APP.state.boot, s = APP.settings(), W = weekly(), hi = highs(), open = APP.state.ptOpen || (APP.state.ptOpen = {});
    const reg = s.schedule.regularWeeks;
    const list = b.teams.map(t => {
      const regular = U.sum(finished().filter(w => w <= reg), w => U.num(b.results[w][t.id])), playoffs = U.sum(finished().filter(w => w > reg), w => U.num(b.results[w][t.id]));
      const live = W.weeks.filter(w => w.live)[0];
      return { id: t.id, total: U.round(regular + playoffs, 2), regular, playoffs, running: live ? U.round(regular + playoffs + U.num(live.scores[t.id]), 2) : 0 };
    }).sort((x, y) => y.total - x.total || y.running - x.running);
    const top = list.length ? list[0].total : 0, paid = (s.money.enabled ? (s.money.payouts.points || []).filter(x => x > 0).length : 3) || 3;
    let html = '<h1>Total Points</h1><p class="lede">Every point from week 1 through the playoffs counts<br>Click team for weekly scores</p>' + sub('points') + '<div class="card race-list">';
    list.forEach((t, i) => {
      const width = top > 0 ? Math.max(2, Math.round(t.total / top * 100)) : 0;
      const row = '<div class="rk">' + (i + 1) + '</div>' + nameCell(t.id) + '<div><div class="tot">' + APP.pts(t.total) + '</div><div class="pb">' + (i === 0 ? 'Leader' : '−' + APP.pts(top - t.total)) + '</div></div>' + chev() +
        '<div class="bar"><i style="width:' + width + '%"></i></div>' + (t.playoffs > 0 ? '<div class="breakdown">Regular Season ' + APP.pts(t.regular) + ', Playoffs ' + APP.pts(t.playoffs) + '</div>' : '') +
        (t.running > t.total ? '<div class="breakdown">Including This Week: ' + APP.pts(t.running) + '</div>' : '');
      html += '<details class="pr-d" data-act="ptToggle" data-id="' + esc(t.id) + '"' + (open[t.id] ? ' open' : '') + '><summary class="pr' + (i < paid && top > 0 ? ' paid' : '') + '">' + row + '</summary>' + weekList(t.id, W, hi) + '</details>';
    });
    html += '</div>';
    if (s.money.enabled && s.money.weeklyPrize) {
      html += '<h2>Weekly High Score</h2>';
      if (!hi.length) html += '<div class="card empty"><p class="sub">No weekly winners yet. Week 1’s winner appears once week 1 is final.</p></div>';
      else {
        html += '<div class="weeks">' + hi.map(h => '<div class="card wk"><div class="k">Week ' + h.n + '</div>' + h.teams.map(id => '<div class="v">' + esc(APP.team(id).name) + (h.teams.length > 1 ? ' <span class="sub">(1/' + h.teams.length + ')</span>' : '') + '</div>').join('') + '<div class="s">' + APP.pts(h.score) + '</div></div>').join('') + '</div>';
        const tally = {};
        hi.forEach(h => h.teams.forEach(id => { const t = tally[id] = tally[id] || { wins: 0, won: 0 }; t.wins += 1 / h.teams.length; t.won += s.money.weeklyPrize / h.teams.length; }));
        html += '<div class="card" style="margin-top:12px"><table class="tbl"><thead><tr><th>Team</th><th class="num">Wins</th><th class="num">Won</th></tr></thead><tbody>' +
          Object.keys(tally).sort((x, y) => tally[y].wins - tally[x].wins || tally[y].won - tally[x].won).map(id => '<tr><td>' + nameCell(id) + '</td><td class="num big">' + U.round(tally[id].wins, 2) + '</td><td class="num">' + APP.money(tally[id].won) + '</td></tr>').join('') + '</tbody></table></div>';
      }
    }
    return html;
  };
  APP.actions.ptToggle = (el, e) => { if (e && e.target.closest('summary')) { const o = APP.state.ptOpen; const id = el.getAttribute('data-id'); setTimeout(() => { o[id] = el.open; }, 0); } };

  // ---- Playoffs
  APP.views.playoffs = () => {
    const b = APP.state.boot, s = APP.settings(), br = b.bracket, wk = b.week.shown || 0;
    let html = '<h1>Playoffs</h1>';
    if (!br) {
      const rows = (b.standings || []).slice(0, s.playoffs.teams), pw = LH.settings.playoffWeeks(s);
      return html + '<p class="lede">If the season ended today. The playoffs are weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + '</p>' + sub('playoffs') +
        '<div class="card status-list">' + rows.map((r, i) => '<div class="st alive"><span class="sd">' + (i + 1) + '</span>' + nameCell(r.id) + '<span class="tag">' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + '</span></div>').join('') + '</div>';
    }
    const hl = APP.state.hlTeam || '', status = {};
    const view = (x, g, r) => {
      if (!x || x.tbd || !x.team) return { team: '', seed: x && x.seed, score: null, proj: null, done: false };
      const live = r.weeks.indexOf(wk) > -1 && r.weeks.length === 1, sc = (b.scores || {})[x.team];
      if (live && sc) return { team: x.team, seed: x.seed, score: sc.actual, proj: sc.proj, done: !!(sc.final || sc.done) };
      return { team: x.team, seed: x.seed, score: x.score != null ? x.score : null, proj: null, done: !!g.winner };
    };
    const rounds = br.rounds.map((r, i) => {
      const future = r.weeks[0] > wk && wk, games = r.games.slice().sort((x, y) => (x.kind === 'third') - (y.kind === 'third'));
      const cell = (g) => {
        if (g.bye) return '';
        const A = view(g.a, g, r), B = view(g.b, g, r);
        let w = g.winner;
        if (!w && A.team && B.team && A.done && B.done && A.score != null) w = A.score > B.score ? 'a' : B.score > A.score ? 'b' : '';
        if (w === 'a' || w === 'b') {
          const Wt = w === 'a' ? A : B, Lt = w === 'a' ? B : A;
          if (g.kind === 'final') { status[Wt.team] = { label: 'Champion' }; status[Lt.team] = { label: 'Runner-Up', out: true }; }
          else if (g.kind === 'third') { status[Wt.team] = { label: 'Third Place', out: true }; status[Lt.team] = { label: 'Fourth Place', out: true }; }
          else status[Lt.team] = { label: 'Lost in ' + r.name, out: true };
        }
        const row = (S, win, lose) => {
          if (!S.team) return '<div class="bteam tbd"><span class="sd">' + esc(S.seed || '') + '</span><span class="nm">TBD</span><span class="sc"></span></div>';
          const pj = !S.done && S.proj != null ? '<span class="pj">Projected ' + APP.pts(S.proj) + '</span>' : '';
          return '<div class="bteam' + (win ? ' win' : '') + (lose ? ' lose' : '') + (hl === S.team ? ' hl' : '') + '"><span class="sd">' + esc(S.seed || '') + '</span><span class="nm">' + APP.logo(S.team, 'xs') + esc(APP.team(S.team).name) + pj + '</span><span class="sc">' + (future || S.score == null ? '' : APP.pts(S.score)) + '</span></div>';
        };
        const inner = row(A, w === 'a', w === 'b') + row(B, w === 'b', w === 'a'), cls = 'card bgame' + (g.kind === 'final' && w ? ' champ' : '');
        return !future && A.team && B.team && r.weeks.indexOf(wk) > -1 ? '<a class="' + cls + '" href="#m/' + esc(A.team) + '/' + esc(B.team) + '" aria-label="Matchup details for ' + esc(APP.team(A.team).name + ' vs ' + APP.team(B.team).name) + '">' + inner + '</a>' : '<div class="' + cls + '">' + inner + '</div>';
      };
      const main = games.filter(g => g.kind !== 'third'), third = games.filter(g => g.kind === 'third')[0];
      return '<div class="round"><div class="round-head"><b>' + esc(r.name) + '</b><span>Week ' + r.weeks.join(' and ') + '</span></div><div class="games">' + main.map(cell).join('') +
        (third ? '<div class="glabel">Third Place Game</div>' + cell(third) : '') + '</div></div>';
    }).join('');
    const seeds = LH.season.seeds(s, b.standings || []);
    const list = seeds.map(x => { const st = status[x.team] || { label: 'Alive' }; return '<button type="button" class="st ' + (st.out ? 'out' : 'alive') + (hl === x.team ? ' hl' : '') + '" data-act="hlTeam" data-id="' + esc(x.team) + '"><span class="sd">' + x.seed + '</span>' + nameCell(x.team) + '<span class="tag">' + esc(st.label) + '</span></button>'; }).join('');
    return html + '<p class="lede">Click matchup for further details</p>' + sub('playoffs') + '<div class="bracket' + (hl ? ' focus' : '') + '">' + rounds + '</div>' +
      (list ? '<h2>Playoff Teams</h2><p class="lede">Click team to follow its path</p><div class="card status-list">' + list + '</div>' : '');
  };
  APP.actions.hlTeam = (el) => { const id = el.getAttribute('data-id'); APP.state.hlTeam = APP.state.hlTeam === id ? '' : id; APP.render(); };

  // ---- Activity
  APP.views.activity = () => {
    const b = APP.state.boot;
    const names = (ids) => (ids || []).map(id => APP.player(id).n).join(', ');
    const items = (b.tx || []).filter(t => !t.undone).map(t => {
      const what = t.type === 'trade' ? 'Got ' + names(t.adds) + ' from ' + APP.team(t.other).name + ' for ' + names(t.drops)
        : [t.adds && t.adds.length ? 'Added ' + names(t.adds) : '', t.drops && t.drops.length ? (t.adds && t.adds.length ? 'dropped ' : 'Dropped ') + names(t.drops) : ''].filter(Boolean).join(' and ');
      return '<div class="item"><div>' + APP.logo(t.team, 'sm') + '</div><div><div class="tn">' + esc(APP.team(t.team).name) + '</div><div class="t2">' + esc(what || t.type) + (t.fee ? ', ' + APP.money(t.fee) + ' fee' : '') + '</div></div><div class="small muted right">' + esc(U.when(t.at)) + '</div></div>';
    }).join('');
    return '<h1>Activity</h1><p class="lede">Every pickup, drop and trade</p><div class="card list">' + (items || '<div class="item two"><div class="faint">Nothing yet.</div><div></div></div>') + '</div>';
  };

  // ---- Money
  APP.views.money = () => {
    const b = APP.state.boot, m = b.money, s = APP.settings();
    if (!m) return '<h1>Money</h1><div class="card empty"><p class="sub">This league doesn’t keep track of money in the app.</p></div>';
    const paidIn = U.sum(m.teams, r => r.paid);
    let html = '<h1>Money</h1><p class="lede">Dues, fees and winnings for every manager</p>' +
      '<div class="card pot"><div class="sub">Total Pot</div><div class="big">' + APP.money(m.pot) + '</div><div class="parts"><span>Entry Fees <b>' + APP.money(m.entries) + '</b></span><span>Keeper Fees <b>' + APP.money(m.keeperFees) + '</b></span>' +
      '<span>Transaction Fees <b>' + APP.money(m.fees) + '</b></span><span>Paid In So Far <b>' + APP.money(paidIn) + '</b></span></div></div>';
    const line = (label, v) => '<div><span>' + esc(label) + '</span><b>' + APP.money(v, true) + '</b></div>';
    html += '<h2>Balances</h2><p class="lede">Click name for further details</p><div class="card people">' + m.teams.slice().sort((x, y) => (x.balance - y.balance) || APP.team(x.team).name.localeCompare(APP.team(y.team).name)).map(r => {
      const cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', t = APP.team(r.team);
      return '<details class="person"><summary><div class="tw">' + APP.logo(r.team, 'sm') + '<div><div class="tn">' + esc(t.manager || t.name) + '</div><div class="mg">' + esc(t.manager ? t.name : '') + '</div></div></div>' +
        '<div class="bal ' + cls + '"><small>' + word + '</small><b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div>' + chev() + '</summary>' +
        '<div class="lines">' + line('Entry Fee', -r.entry) + (r.keeper ? line('Keeper Fee', -r.keeper) : '') + line('Transaction Fees' + (r.moves ? ' (' + APP.plural(r.moves, 'move', 'moves') + ')' : ''), -(r.moveFees + r.tradeFees)) +
        line('Paid In', r.paid) + line('Weekly High Scores', r.weekly) + line('Place Winnings', r.prizes) + '<div class="sum"><span>Balance</span><span>' + APP.money(r.balance, true) + '</span></div></div></details>';
    }).join('') + '</div>';
    // Place winnings: what each place is worth (and who has it, once the season is over)
    const pool = m.prizePool, br = b.bracket, label = s.league.champLabel || 'Championship';
    const places = (pcts, who) => (pcts || []).map((p, i) => p ? '<div class="place"><span class="p">' + (i + 1) + '</span><span class="who' + (who[i] ? '' : ' tbd') + '">' + esc(who[i] ? APP.team(who[i]).name : 'TBD') + '</span><span class="amt">' + APP.money(pool * p / 100) + '</span></div>' : '').join('');
    const champs = br && br.champion ? [br.champion, br.runnerUp, br.third] : [];
    const pts = b.week.current == null ? b.teams.map(t => ({ id: t.id, v: seasonTotal(t.id) })).sort((x, y) => y.v - x.v).map(x => x.id) : [];
    const cards = [[label, s.money.payouts.champion, champs], ['Total Points', s.money.payouts.points, pts]].filter(c => (c[1] || []).some(Boolean));
    if (cards.length) html += '<h2>Place Winnings</h2><div class="payouts">' + cards.map(c => '<div class="card"><h3>' + esc(c[0]) + '</h3>' + places(c[1], c[2]) + '</div>').join('') + '</div>';
    return html;
  };

  // ---- League History
  APP.views.history = () => {
    const b = APP.state.boot, s = APP.settings(), seasons = (b.history || []).slice().sort((x, y) => y.season - x.season), label = s.league.champLabel || 'Championship';
    const earliest = seasons.length ? seasons[seasons.length - 1].season : '';
    let html = '<h1>League History</h1><p class="lede">' + esc(s.league.name) + (s.league.founded ? ' has been running since ' + s.league.founded + '.' : '') +
      (earliest ? ' Stats here start in ' + earliest + (s.league.founded && s.league.founded < earliest ? ', the earliest season we still have records for' : '') : '') + '</p>';
    if (APP.isCommish()) html += '<div class="btns"><button class="btn gold" data-act="histEdit">Add a Season</button></div>';
    if (!seasons.length) return html + '<div class="card empty"><p><b>No seasons yet.</b></p><p class="sub">Each season is added here when it’s over' + (APP.isCommish() ? ', and you can add past seasons yourself' : '') + '.</p></div>';
    const titles = {};
    seasons.forEach(x => {
      const c = (x.champion || [])[0], p = (x.points || [])[0];
      if (c && (c.manager || c.team)) (titles[c.manager || c.team] = titles[c.manager || c.team] || { sb: [], tp: [] }).sb.push(x.season);
      if (p && (p.manager || p.team)) (titles[p.manager || p.team] = titles[p.manager || p.team] || { sb: [], tp: [] }).tp.push(x.season);
    });
    const board = Object.keys(titles).map(k => ({ name: k, sb: titles[k].sb, tp: titles[k].tp })).sort((x, y) => (y.sb.length - x.sb.length) || (y.tp.length - x.tp.length) || x.name.localeCompare(y.name));
    html += '<h3 class="subhead">Titles Since ' + esc(earliest) + '</h3><div class="titles">' + board.map(x => {
      const parts = [];
      if (x.sb.length) parts.push('<span class="trophy">' + esc(APP.plural(x.sb.length, label, label + 's')) + '</span> (' + x.sb.slice().sort().join(', ') + ')');
      if (x.tp.length) parts.push(esc(APP.plural(x.tp.length, 'Total Points Title', 'Total Points Titles')) + ' (' + x.tp.slice().sort().join(', ') + ')');
      return '<div class="card title-card"><div class="mgr">' + esc(x.name) + '</div><div class="yrs">' + parts.join('<br>') + '</div></div>';
    }).join('') + '</div>';
    const li = (x) => '<li>' + esc(x.manager || x.team) + (x.points ? ' <span class="sub">' + APP.pts(x.points) + '</span>' : '') + (x.manager && x.team ? '<span class="t">' + esc(x.team) + '</span>' : '') + '</li>';
    html += '<h3 class="subhead">Season by Season</h3><div class="seasons">' + seasons.map(x => '<div class="card season"><div class="season-head"><b>' + esc(x.season) + '</b><span class="sub">' + (x.teams ? esc(x.teams) + ' Teams' : '') +
      (APP.isCommish() ? ' <button class="link" data-act="histEdit" data-year="' + x.season + '">Edit</button>' : '') + '</span></div>' +
      '<div class="season-cols"><div><h4>' + esc(label) + '</h4><ol>' + (x.champion || []).map(li).join('') + '</ol></div><div><h4>Total Points</h4><ol>' + (x.points || []).map(li).join('') + '</ol></div></div>' +
      (x.note ? '<p class="sub" style="margin:10px 0 0">' + esc(x.note) + '</p>' : '') + '</div>').join('') + '</div>';
    return html;
  };
  APP.actions.histEdit = (el) => {
    const b = APP.state.boot, s = APP.settings(), year = Number(el.getAttribute('data-year')) || 0;
    const h = (b.history || []).filter(x => Number(x.season) === year)[0] || { season: '', teams: b.teams.length, champion: [], points: [] };
    const label = s.league.champLabel || 'Championship', place = ['1st', '2nd', '3rd'];
    const rows = (key, withPts) => [0, 1, 2].map(i => { const x = (h[key] || [])[i] || {}; return '<div class="grid2" style="grid-template-columns:' + (withPts ? '1fr 1fr 90px' : '1fr 1fr') + ';margin:0 0 8px">' +
      '<input class="input" name="' + key + i + 't" placeholder="' + place[i] + ': team" value="' + esc(x.team || '') + '" aria-label="' + place[i] + ' place team"><input class="input" name="' + key + i + 'm" placeholder="Manager" value="' + esc(x.manager || '') + '" aria-label="' + place[i] + ' place manager">' +
      (withPts ? '<input class="input" name="' + key + i + 'p" inputmode="decimal" placeholder="Points" value="' + esc(x.points == null ? '' : x.points) + '" aria-label="' + place[i] + ' place points">' : '') + '</div>'; }).join('');
    APP.dialog(year ? 'Edit ' + year : 'Add a Season', '<form data-form="histSave"><input type="hidden" name="old" value="' + (year || '') + '"><div class="grid2"><label class="field"><span>Season</span><input class="input" name="season" type="number" min="1950" max="2100" required value="' + esc(h.season) + '"></label>' +
      '<label class="field"><span>Teams</span><input class="input" name="teams" type="number" min="2" max="40" value="' + esc(h.teams || '') + '"></label></div>' +
      '<div class="field"><span>' + esc(label) + ' (1st, 2nd, 3rd)</span></div>' + rows('champion') + '<div class="field"><span>Total Points (1st, 2nd, 3rd)</span></div>' + rows('points', true) +
      '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="300" value="' + esc(h.note || '') + '"></label>' +
      '<div class="btns"><button class="btn gold" type="submit">Save</button>' + (year ? '<button class="btn danger" type="button" data-act="histDelete" data-year="' + year + '">Remove This Season</button>' : '') + '</div></form>');
  };
  APP.forms.histSave = (f) => {
    const d = APP.formData(f), pick = (key, withPts) => [0, 1, 2].map(i => ({ team: d[key + i + 't'], manager: d[key + i + 'm'], points: withPts ? d[key + i + 'p'] : null })).filter(x => x.team || x.manager);
    const season = { season: d.season, teams: d.teams, champion: pick('champion'), points: pick('points', true), note: d.note };
    const go = () => APP.run(f.querySelector('button[type=submit]'), 'historySave', { season }).then(() => APP.closeDialog()).catch(() => {});
    if (d.old && Number(d.old) !== Number(d.season)) APP.api('historyDelete', { year: Number(d.old) }).then(go).catch(e => APP.toast(e.message)); else go();
  };
  APP.actions.histDelete = (el) => { const y = el.getAttribute('data-year'); APP.confirm('Remove ' + y + '?', 'The ' + y + ' season comes off League History.', 'Remove', true).then(yes => { if (yes) APP.run(null, 'historyDelete', { year: Number(y) }); }); };

  // ---- League Rules: how the league works, written from its settings, and what every stat is worth
  APP.views.rules = () => {
    const b = APP.state.boot, s = APP.settings(), items = s.scoring.items || {};
    const byGroup = {};
    Object.keys(items).map(Number).sort((x, y) => x - y).forEach(id => { const name = (LH.scoring.STATS[id] || [])[1] || 'Other'; (byGroup[name] = byGroup[name] || []).push(id); });
    const order = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Punting', 'Head Coach', 'Other'];
    const val = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 4 });
    // per-yard stats read better as "1 point every 10 yards"
    const nice = (id, v) => (id === 3 || id === 24 || id === 42) && Math.abs(v) < 1 && v ? val(v) + ' (' + APP.plural(Math.round(1 / Math.abs(v)), 'yard', 'yards').replace(/^1 yard$/, 'each yard') + ' per point)' : val(v);
    const tables = order.filter(g => byGroup[g]).map(g => '<h3>' + esc(g) + '</h3><div class="card"><table class="tbl"><tbody>' + byGroup[g].map(id => '<tr><td>' + esc(LH.scoring.label(id)) + '</td><td class="num big">' + nice(id, Number(items[id])) + '</td></tr>').join('') + '</tbody></table></div>').join('');
    const roster = LH.settings.starterSlots(s).map(k => APP.slot(k));
    return '<h1>League Rules</h1><p class="lede">How ' + esc(s.league.name) + ' works</p>' +
      '<h2>How it Works</h2><div class="card rules-card"><ul class="rules">' + (b.rules || []).map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>' +
      '<h2>Scoring</h2><p class="lede">What every stat is worth (points per stat)</p>' + (tables || '<div class="card empty"><p class="sub">No scoring set yet.</p></div>') +
      '<h2>Lineup</h2><div class="card rules-card"><p style="margin:0">' + esc(roster.join(', ')) + (s.roster.slots.BN ? ', plus ' + APP.plural(s.roster.slots.BN, 'bench spot', 'bench spots') : '') + (s.roster.slots.IR ? ' and ' + APP.plural(s.roster.slots.IR, 'IR spot', 'IR spots') : '') + '</p></div>';
  };
  APP.views.league = () => APP.views.rules();

  // ---- More
  APP.views.more = () => {
    const b = APP.state.boot, s = APP.settings(), espn = APP.onEspn(), me = APP.state.me || {}, u = me.unread || {};
    const n = (u.board || 0) + (u.dms || 0);
    const items = [
      ['#messages', 'Messages', n ? APP.plural(n, 'new message', 'new messages') : 'The message board and messages to a team', n],
      espn ? null : ['#trades', 'Trades', 'Offers, and making one'],
      ['#draft', 'Draft', b.draft && b.draft.status === 'live' ? 'Live now!' : 'The draft room and draft order'],
      s.keepers.max ? ['#keepers', 'Keepers', 'This season’s keepers and picking yours for next year'] : null,
      ['#activity', 'Activity', 'Every pickup, drop and trade'],
      b.money ? ['#money', 'Money', 'Dues, fees and winnings'] : null,
      ['#history', 'League History', 'Champions and the total points race, every season'],
      ['#rules', 'League Rules', 'How the league works and what every stat is worth'],
      ['#settings', 'My Settings', 'Your name, password, team, notifications and text size'],
      ['#install', 'Put the App on Your Phone', 'So it opens like any other app'],
      APP.isCommish() ? ['#commish', 'Commissioner Tools', 'League settings, managers and tools'] : null].filter(Boolean);
    return '<h1>More</h1><div class="card list" style="margin-top:16px">' + items.map(i => '<a class="item two" href="' + i[0] + '"><div><div class="tn">' + esc(i[1]) + (i[3] ? '<span class="dot">' + i[3] + '</span>' : '') + '</div><div class="t2">' + esc(i[2]) + '</div></div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>' +
      '<p class="sub" style="margin-top:16px">Signed in as ' + esc(me.name || '') + (/\.$/.test(me.name || '') ? ' ' : '. ') + '<button class="link" data-act="signOut">Sign Out</button></p>';
  };
})();
