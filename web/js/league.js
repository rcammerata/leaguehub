/*
 * The app, part 7: the league, in the league site's own look. Standings (overall and by division), Total Points with
 * every week's scores and the weekly high scores, the playoff bracket, Money, Activity, League History (with the
 * commissioner's editor), League Rules (with the full scoring table), and the More menu.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc, st = APP.state;
  const chev = () => APP.icon('chev', 'chev');
  // Standings and Points, the same size on both pages (a page's own choices go on the next line)
  // Standings | Points, and the divisions beside it on the same row (they wrap only on the narrowest phones)
  const sub = (cur, more) => '<div class="segs ' + (more ? 'two' : 'one') + '"><div class="seg" role="group" aria-label="Standings pages">' + [['standings', 'Standings'], ['points', 'Points']]
    .map(x => '<button type="button" data-go="#' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' + (more || '') + '</div>';
  const nameCell = (id) => '<div class="tw">' + APP.logo(id, 'sm') + '<div><div class="tn">' + esc(APP.team(id).name) + '</div>' + APP.mgr(id) + '</div></div>';
  const finished = () => Object.keys(APP.state.boot.results || {}).map(Number).sort((a, b) => a - b);
  const seasonTotal = (id) => U.sum(finished(), w => U.num(APP.state.boot.results[w][id]));

  // ---- Standings
  // The space a division's missing teams would take, so the page stays the same height (and Safari's bars don't jump)
  const padStand = () => document.querySelectorAll('.stand-pad').forEach(el => {
    const row = el.parentNode.querySelector('.tbl tbody tr:not(.cutline)');
    el.style.height = row ? Math.round(Number(el.getAttribute('data-rows')) * row.getBoundingClientRect().height) + 'px' : '0';
  });
  APP.views.standings = (mode) => {
    const b = APP.state.boot, s = APP.settings(), rows = b.standings || [], divs = b.divisions || [];
    mode = mode || 'overall';
    const started = rows.some(r => r.w + r.l + r.t > 0);
    let list = rows.slice();
    if (mode !== 'overall') list = list.filter(r => APP.team(r.id).division === mode);
    const ties = rows.some(r => r.t);
    const divSeg = divs.length ? '<div class="seg" role="group" aria-label="Choose standings">' + [['overall', 'Overall']].concat(divs.map(d => [d.id, d.name]))
      .map(x => '<button type="button" data-go="#standings/' + esc(x[0]) + '" aria-pressed="' + (mode === x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div>' : '';
    const dp = LH.settings.divPlayoffs(s);
    let html = APP.title('Standings', dp ? 'The top ' + dp.per + ' in each division make the playoffs' : 'The top ' + s.playoffs.teams + ' make the playoffs') + sub('standings', divSeg);
    html += '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Team</th><th class="num">Record</th><th class="num">Points</th></tr></thead><tbody>';
    // The Playoff Line takes the place of the line between the last team in and the first team out
    // (playoffs by division: the line is in each division's own standings)
    const cut = dp ? (mode !== 'overall' ? dp.per : 0) : mode === 'overall' ? s.playoffs.teams : 0;
    const cutAt = cut && started && list.length > cut ? cut : -1;
    list.forEach((r, i) => {
      if (i === cutAt) html += '<tr class="cutline" aria-hidden="true"><td colspan="4"><div><span>Playoff Line</span></div></td></tr>';
      html += '<tr class="tap' + (i === cutAt - 1 ? ' cut-above' : '') + '" data-go="#teamview/' + esc(r.id) + '"><td class="rk">' + (mode === 'overall' ? r.rank : i + 1) + '</td><td class="tm">' + nameCell(r.id) + '</td><td class="num big">' + r.w + '-' + r.l + (ties ? '-' + r.t : '') + '</td><td class="num">' + APP.pts(r.pf) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    const tb = { points: 'total points', h2h: 'head-to-head record, then total points', division: 'division record, then total points' }[s.schedule.tiebreak];
    if (tb) html += '<p class="sub" style="margin-top:10px">Ties in the standings are broken by ' + tb + '.</p>';
    // once the playoffs start, the bracket is here too
    if (b.bracket) html += APP.views.playoffs(true);
    // a division shows fewer teams; the space the others would take stays, so the page doesn't get shorter
    if (list.length < rows.length) { html += '<div class="stand-pad" data-rows="' + (rows.length - list.length) + '" aria-hidden="true"></div>'; APP.onScreen(padStand); }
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
  const weekList = (id, W, hi, extra) => {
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
    if (!rows) return '<div class="wkl"><p class="sub">No weekly scores yet.</p></div>';
    const more = (extra || []).map(x => '<span>' + x[0] + ': <b>' + x[1] + '</b></span>').join('');
    let sum = more ? '<div class="wkl-sum">' + more + '</div>' : '';
    if (fin.length > 1) sum = '<div class="wkl-sum">' + more + '<span>Average: <b>' + APP.projPts(U.sum(fin, x => x.v) / fin.length) + '</b></span></div>';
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
    let html = APP.title('Total Points', 'Every point from week 1 through the playoffs') + sub('points') + '<div class="card race-list"><div class="pr-h ch"><span>#</span><span>Team</span><span>Points</span></div>';
    // the bars leave room for this week's points so far (the lighter part of each bar)
    const scale = list.reduce((m, t) => Math.max(m, t.total, t.running), 0);
    list.forEach((t, i) => {
      const width = scale > 0 ? Math.max(2, Math.round(t.total / scale * 100)) : 0, more = t.running > t.total && scale > 0 ? Math.round((t.running - t.total) / scale * 100) : 0;
      const row = '<div class="rk">' + (i + 1) + '</div>' + APP.logo(t.id, 'sm') + '<div class="who"><div class="tn">' + esc(APP.team(t.id).name) + '</div>' + APP.mgr(t.id) + '</div>' +
        '<div class="pr-t"><div class="tot">' + APP.pts(t.total) + '</div><div class="pb">' + (i === 0 ? 'Leader' : '−' + APP.ptsGap(top, t.total)) + '</div></div>' + chev() +
        '<div class="bar"><i style="width:' + width + '%"></i>' + (more ? '<i class="lv" style="width:' + more + '%"></i>' : '') + '</div>';
      const extra = (t.playoffs > 0 ? [['Regular Season', APP.pts(t.regular)], ['Playoffs', APP.pts(t.playoffs)]] : []).concat(t.running > t.total ? [['Including This Week', APP.pts(t.running)]] : []);
      html += '<details class="pr-d" data-act="ptToggle" data-id="' + esc(t.id) + '"' + (open[t.id] ? ' open' : '') + '><summary class="pr' + (i < paid && top > 0 ? ' paid' : '') + '">' + row + '</summary>' + weekList(t.id, W, hi, extra) + '</details>';
    });
    html += '</div>';
    if (s.money.enabled && s.money.weeklyPrize) {
      html += APP.section('Weekly High Score', 'Each week’s top scorer wins ' + APP.money(s.money.weeklyPrize));
      if (!hi.length) html += '<div class="card empty"><p class="sub">No weekly winners yet. Each week’s winner shows here once the week is final.</p></div>';
      else {
        html += '<div class="weeks">' + hi.map(h => '<div class="card wk"><div class="k">Week ' + h.n + '</div>' + h.teams.map(id => '<div class="v">' + esc(APP.team(id).name) + (h.teams.length > 1 ? ' <span class="sub">(1/' + h.teams.length + ')</span>' : '') + '</div>').join('') + '<div class="s">' + APP.pts(h.score) + '</div></div>').join('') + '</div>';
        const tally = {};
        hi.forEach(h => h.teams.forEach(id => { const t = tally[id] = tally[id] || { wins: 0, won: 0 }; t.wins += 1 / h.teams.length; t.won += s.money.weeklyPrize / h.teams.length; }));
        html += '<div class="card" style="margin-top:12px"><table class="tbl"><thead><tr><th>Team</th><th class="num">Wins</th><th class="num">Won</th></tr></thead><tbody>' +
          Object.keys(tally).sort((x, y) => tally[y].wins - tally[x].wins || tally[y].won - tally[x].won).map(id => '<tr><td class="tm">' + nameCell(id) + '</td><td class="num big">' + U.round(tally[id].wins, 2) + '</td><td class="num">' + APP.money(tally[id].won) + '</td></tr>').join('') + '</tbody></table></div>';
      }
    }
    return html;
  };
  // A tap on a team opens its weekly scores (the app's click handler stops the browser's own toggle, so it's done here)
  APP.actions.ptToggle = (el, e) => {
    const sm = e && e.target.closest('summary');
    if (!sm || sm.parentNode !== el) return;
    el.open = !el.open; APP.state.ptOpen[el.getAttribute('data-id')] = el.open;
  };

  // ---- Playoffs
  // The bracket: its own page (Playoff Bracket, from More, League, and This Week's Matchups in the playoffs), and part
  // of the Standings page once the playoffs start. On a computer every round shows side by side; on a phone one round
  // at a time, swiped left and right (or with the arrows), starting at this week's round. A matchup opens that week's
  // matchup page (this week's, or a past week's), whose back link comes back to the bracket.
  APP.views.playoffs = (inStandings) => {
    const b = APP.state.boot, s = APP.settings(), br = b.bracket, wk = b.week.shown || 0, cur = b.week.current || wk;
    if (!br) {
      const byId = U.byKey(b.standings || [], 'id'), rows = LH.season.seeds(s, b.standings || []).map(x => byId[x.team]).filter(Boolean), pw = LH.settings.playoffWeeks(s);
      return APP.title('Playoffs', 'If the season ended today (weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + ')') +
        '<div class="card status-list">' + rows.map((r, i) => '<div class="st alive"><span class="sd">' + (i + 1) + '</span>' + nameCell(r.id) + '<span class="tag">' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + '</span></div>').join('') + '</div>';
    }
    const hl = APP.state.hlTeam || '', status = {}, from = inStandings === true ? '#standings|Standings' : '#playoffs|Playoff Bracket';
    const rname = (r) => r.name === 'Championship' ? APP.champName() : r.name;
    const view = (x, g, r) => {
      if (!x || x.tbd || !x.team) return { team: '', seed: x && x.seed, score: null, proj: null, done: false };
      const live = r.weeks.indexOf(wk) > -1 && r.weeks.length === 1, sc = (b.scores || {})[x.team];
      if (live && sc) return { team: x.team, seed: x.seed, score: sc.actual, proj: sc.proj, done: !!(sc.final || sc.done) };
      return { team: x.team, seed: x.seed, score: x.score != null ? x.score : null, proj: null, done: !!g.winner };
    };
    // which round is this week's (the first one not finished once the season's over)
    let at = br.rounds.findIndex(r => r.weeks.indexOf(wk) > -1);
    if (at < 0) at = br.rounds.findIndex(r => r.games.some(g => !g.bye && !g.winner));
    if (at < 0) at = br.rounds.length - 1;
    const rounds = br.rounds.map((r, i) => {
      const future = r.weeks[0] > wk && wk, games = r.games.slice().sort((x, y) => (x.kind === 'third') - (y.kind === 'third'));
      const last = r.weeks[r.weeks.length - 1], past = last < cur && !(r.weeks.indexOf(wk) > -1);
      const cell = (g) => {
        if (g.bye) return '';
        const A = view(g.a, g, r), B = view(g.b, g, r);
        let w = g.winner;
        if (!w && A.team && B.team && A.done && B.done && A.score != null) w = A.score > B.score ? 'a' : B.score > A.score ? 'b' : '';
        if (w === 'a' || w === 'b') {
          const Wt = w === 'a' ? A : B, Lt = w === 'a' ? B : A;
          if (g.kind === 'final') { status[Wt.team] = { label: 'Champion' }; status[Lt.team] = { label: 'Runner-Up', out: true }; }
          else if (g.kind === 'third') { status[Wt.team] = { label: '3rd Place', out: true }; status[Lt.team] = { label: '4th Place', out: true }; }
          else status[Lt.team] = { label: 'Out', out: true };
        }
        const row = (S, win, lose) => {
          if (!S.team) return '<div class="bteam tbd"><span class="sd">' + esc(S.seed || '') + '</span><span class="nm">TBD</span><span class="sc"></span></div>';
          const pj = !S.done && S.proj != null ? '<span class="pj">Proj. ' + APP.projPts(S.proj, S.score) + '</span>' : '';
          return '<div class="bteam' + (win ? ' win' : '') + (lose ? ' lose' : '') + (hl === S.team ? ' hl' : '') + '"><span class="sd">' + esc(S.seed || '') + '</span><span class="nm">' + APP.logo(S.team, 'xs') + '<span class="bnm">' + esc(APP.team(S.team).name) + '</span>' + pj + '</span><span class="sc">' + (future || S.score == null ? '' : APP.pts(S.score)) + '</span></div>';
        };
        const inner = row(A, w === 'a', w === 'b') + row(B, w === 'b', w === 'a'), cls = 'card bgame' + (g.kind === 'final' && w ? ' champ' : '');
        // this week's game opens this week's matchup; a finished one opens that week's; one still to come opens nothing
        const to = !A.team || !B.team || future ? '' : r.weeks.indexOf(wk) > -1 ? '#m/' + A.team + '/' + B.team : past ? '#wm/' + last + '/' + A.team + '/' + B.team : '';
        return to ? '<a class="' + cls + '" href="' + esc(to) + '" data-go="' + esc(to) + '" data-from="' + esc(from) + '" aria-label="Matchup details for ' + esc(APP.team(A.team).name + ' vs ' + APP.team(B.team).name) + '">' + inner + '</a>' : '<div class="' + cls + '">' + inner + '</div>';
      };
      const main = games.filter(g => g.kind !== 'third'), third = games.filter(g => g.kind === 'third')[0];
      return '<div class="round' + (i === at ? ' now' : '') + '" data-i="' + i + '"><div class="round-head"><b>' + esc(rname(r)) + '</b><span>Week ' + r.weeks.join(' and ') + '</span></div><div class="games">' + main.map(cell).join('') +
        (third ? '<div class="glabel">Third Place Game</div>' + cell(third) : '') + '</div></div>';
    }).join('');
    const seeds = LH.season.seeds(s, b.standings || []);
    const list = seeds.map(x => { const st = status[x.team] || { label: 'Alive' }; return '<button type="button" class="st ' + (st.out ? 'out' : 'alive') + (hl === x.team ? ' hl' : '') + '" data-act="hlTeam" data-id="' + esc(x.team) + '"><span class="sd">' + x.seed + '</span>' + nameCell(x.team) + '<span class="tag">' + esc(st.label) + '</span></button>'; }).join('');
    // (a phone: the round on screen, with arrows to the one before and after; a computer shows them all)
    const n = br.rounds.length, nav = '<div class="bk-nav"><button type="button" class="wkstep" data-act="bkStep" data-d="-1" aria-label="Round before">' + APP.icon('back') + '</button>' +
      '<div class="bk-dots" aria-hidden="true">' + br.rounds.map((r, i) => '<i' + (i === at ? ' class="on"' : '') + '></i>').join('') + '</div>' +
      '<button type="button" class="wkstep nx" data-act="bkStep" data-d="1" aria-label="Round after">' + APP.icon('back') + '</button></div>';
    APP.onScreen(() => bkInit(at));
    return (inStandings === true ? APP.section('Playoff Bracket', 'Click matchup for further details') : APP.title('Playoff Bracket', 'Click matchup for further details')) +
      '<div class="bk' + (n > 1 ? ' multi' : '') + '">' + (n > 1 ? nav : '') + '<div class="bracket' + (hl ? ' focus' : '') + '" style="--rounds:' + n + '">' + rounds + '</div></div>' +
      (list ? APP.section('Playoff Teams', 'Click team to follow its path') + '<div class="card status-list">' + list + '</div>' : '');
  };
  // The phone's one-round view: starts at this week's round (or the one already on screen), and the arrows and dots
  // follow the swipe
  const bkScroller = () => document.querySelector('.bk .bracket');
  const bkIndex = (el) => Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
  const bkMark = () => {
    const el = bkScroller(); if (!el) return;
    const i = bkIndex(el), n = el.children.length;
    // (a phone: only as tall as the round on screen, so a round with fewer games doesn't leave a gap under it)
    const r = el.children[i]; el.style.height = r && el.scrollWidth > el.clientWidth + 2 ? r.offsetHeight + 'px' : '';
    document.querySelectorAll('.bk-dots i').forEach((d, j) => d.classList.toggle('on', j === i));
    const btns = document.querySelectorAll('.bk-nav .wkstep'); if (btns.length === 2) { btns[0].disabled = i <= 0; btns[1].disabled = i >= n - 1; }
  };
  const bkInit = (at) => {
    const el = bkScroller(); if (!el) return;
    const keep = st.bkAt != null && st.bkFor === location.hash ? st.bkAt : at;
    el.scrollLeft = keep * el.clientWidth; st.bkAt = keep; st.bkFor = location.hash;
    if (!el._bk) { el._bk = true; el.addEventListener('scroll', () => { clearTimeout(el._bkT); el._bkT = setTimeout(() => { st.bkAt = bkIndex(el); st.bkFor = location.hash; bkMark(); }, 80); }, { passive: true }); }
    bkMark();
  };
  APP.actions.bkStep = (btn) => { const el = bkScroller(); if (!el) return; const i = Math.max(0, Math.min(el.children.length - 1, bkIndex(el) + Number(btn.getAttribute('data-d')))); el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }); };
  APP.actions.hlTeam = (el) => { const id = el.getAttribute('data-id'); APP.state.hlTeam = APP.state.hlTeam === id ? '' : id; APP.render(); };

  // ---- Activity
  // Each move: the team (smaller), then each player added (a green +) over each player dropped (a red −), with how
  // he came: (Waiver), (Free Agent), (Trade), and so on. A trade shows once, both teams' sides together. A claim that
  // didn't go through isn't here: each manager sees his own under My Claims, Recent Results.
  const HOW = { add: 'Free Agent', claim: 'Waiver', swap: 'Bye-Week Swap', commish: 'Commissioner', undo: 'Commissioner' };
  const pRow = (id, plus, how) => { const p = APP.player(id); return '<div class="act-p"><span class="act-i ' + (plus ? 'in' : 'out') + '" aria-label="' + (plus ? 'Added' : 'Dropped') + '">' + (plus ? '+' : '−') + '</span><span class="act-pos">' + esc(APP.pos(p.pos)) + '</span><b>' + esc(p.n) + '</b>' + (how ? ' <span class="act-how">(' + esc(how) + ')</span>' : '') + '</div>'; };
  const side = (team, adds, drops, how, gave, fee, extra, tail) => '<div class="act-s">' + APP.logo(team, 'sm') + '<div class="act-b"><div class="act-t"><span class="tn">' + esc(APP.team(team).name) + (fee ? ' (' + APP.money(fee) + ')' : '') + '</span>' + (extra || '') + '</div>' +
    (adds || []).map(id => pRow(id, true, how)).join('') + (drops || []).map(id => pRow(id, false, gave && gave.indexOf(id) > -1 ? 'Trade' : '')).join('') + (tail || '') + '</div></div>';
  // 30 moves a page, newest first (#activity/2 is the next 30); each page is asked for once a minute at most
  const actLoad = (page) => {
    const st = APP.state, got = (st.actPages = st.actPages || {});
    if ((got[page] || {}).busy) return;
    got[page] = Object.assign({}, got[page], { busy: true });
    APP.api('activity', { page }).then(r => {
      st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players || {});
      got[page] = { d: r, at: Date.now() };
    }).catch(e => { got[page] = { d: (got[page] || {}).d, err: e.message, at: Date.now() }; })
      .then(() => { if (APP.route().name === 'activity') APP.render(); });
  };
  APP.views.activity = (pg) => {
    const s = APP.settings(), showFee = s.money.enabled && s.money.showFees, page = Math.max(1, Math.floor(Number(pg)) || 1);
    const have = (APP.state.actPages || {})[page], head = APP.title('Activity', 'Every pickup, drop, and trade');
    if (!have || (!have.busy && Date.now() - have.at > (have.err ? 3000 : 60000))) actLoad(page);
    if (!have || !have.d) return head + (have && have.err ? '<div class="err">' + esc(have.err) + '</div><button class="btn" data-go="#activity/' + page + '">Try Again</button>' : '<div class="loading"><span class="spin"></span>Loading the moves…</div>');
    const d = have.d, last = d.pages || 1;
    // (a commissioner's lineup change moves nobody on or off a team, so it isn't here)
    const all = (d.tx || []).filter(t => !t.undone && ((t.adds || []).length || (t.drops || []).length)), byTrade = {};
    all.filter(t => t.type === 'trade').forEach(t => { (byTrade[t.tradeId] = byTrade[t.tradeId] || []).push(t); });
    const items = all.filter(t => !(t.type === 'trade' && t.mirror && (byTrade[t.tradeId] || []).length > 1)).map(t => {
      const when = '<span class="act-w">' + esc(U.when(t.at, { date: true }).replace(/,[^,]*$/, '')) + '</span>';
      if (t.type === 'trade') {
        const other = (byTrade[t.tradeId] || []).filter(x => x !== t)[0];
        const gaveA = other ? other.adds : t.drops, gaveB = other ? t.adds : [];
        return '<div class="act trade"><div class="act-k">Trade' + when + '</div>' + side(t.team, t.adds, t.drops, 'Trade', gaveA, showFee && t.fee) + (other ? side(other.team, other.adds, other.drops, 'Trade', gaveB, showFee && other.fee) : '') + '</div>';
      }
      const note = (t.type === 'commish' || t.type === 'undo') && t.note && !/^(Commissioner move|Commissioner changed the lineup)$/.test(t.note) ? '<div class="act-n">' + esc(t.note) + '</div>' : '';
      return '<div class="act">' + side(t.team, t.adds, t.drops, HOW[t.type] || '', null, showFee && t.fee, when, note) + '</div>';
    }).join('');
    const pager = last > 1 ? '<div class="pager">' + (d.page > 1 ? '<a class="btn sm" href="#activity/' + (d.page - 1) + '">Previous Page</a>' : '<span></span>') +
      '<span class="pg">Page ' + d.page + ' of ' + last + '</span>' + (d.page < last ? '<a class="btn sm" href="#activity/' + (d.page + 1) + '">Next Page</a>' : '<span></span>') + '</div>' : '';
    return head + '<div class="card list acts">' + (items || '<div class="item two"><div class="faint">Nothing yet.</div><div></div></div>') + '</div>' + pager;
  };

  // ---- Money
  APP.views.money = () => {
    const b = APP.state.boot, m = b.money, s = APP.settings();
    if (!m) return APP.title('Money') + '<div class="card empty"><p class="sub">This league doesn’t track money in the app.</p></div>';
    const paidIn = U.sum(m.teams, r => r.paid);
    let html = APP.title('Money', 'Dues, fees, and winnings for every manager') +
      '<div class="card pot split"><div><div class="sub">Total Pot</div><div class="big">' + APP.money(m.pot) + '</div></div><div class="parts"><div><span>Entry Fees</span><b>' + APP.money(m.entries) + '</b></div><div><span>Keeper Fees</span><b>' + APP.money(m.keeperFees) + '</b></div>' +
      '<div><span>Transaction Fees</span><b>' + APP.money(m.fees) + '</b></div><div><span>Paid In So Far</span><b>' + APP.money(paidIn) + '</b></div></div></div>';
    const line = (label, v) => '<div><span>' + esc(label) + '</span><b>' + APP.money(v, true) + '</b></div>';
    const count = (n) => n ? ' (' + n + ')' : '';
    // one line per keeper: "Keeper Fee (J. Sample, R2)"
    const keeperLines = (r) => (r.keepers && r.keepers.length ? r.keepers : r.keeper ? [{ fee: r.keeper }] : []).map(k => {
      const p = k.id ? APP.player(k.id) : null, who = p && !/^Player \d/.test(p.n) ? APP.short(p.n, p.pos) : '';
      return line('Keeper Fee' + (who || k.round ? ' (' + [who, k.round ? 'R' + k.round : ''].filter(Boolean).join(', ') + ')' : ''), -k.fee);
    }).join('');
    html += APP.section('Balances', 'Click name for further details') + '<div class="card people">' + m.teams.slice().sort((x, y) => (x.balance - y.balance) || APP.team(x.team).name.localeCompare(APP.team(y.team).name)).map(r => {
      const cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', t = APP.team(r.team);
      return '<details class="person"><summary><div class="tw">' + APP.logo(r.team, 'sm') + '<div><div class="tn">' + esc(t.manager || t.name) + '</div><div class="mg">' + esc(t.manager ? t.name : '') + '</div></div></div>' +
        '<div class="bal ' + cls + '"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div>' + chev() + '</summary>' +
        '<div class="lines">' + line('Entry Fee', -r.entry) + keeperLines(r) + line('Transactions' + count((r.moves || 0) + (r.trades || 0)), -(r.moveFees + r.tradeFees)) +
        line('Paid In', r.paid) + line('Weekly High Scores' + count((r.weeklyWins || []).length), r.weekly) + line('Place Winnings', r.prizes) + '<div class="sum"><span>Balance</span><span>' + APP.money(r.balance, true) + '</span></div></div></details>';
    }).join('') + '</div>';
    // Place winnings: what each place is worth (and who has it, once the season is over)
    const pool = m.prizePool, br = b.bracket, label = s.league.champLabel || 'Championship';
    const places = (pcts, who, k) => (pcts || []).map((p, i) => p ? '<div class="place"><span class="p">' + (i + 1) + '</span><span class="who' + (who[i] ? '' : ' tbd') + '">' + esc(who[i] ? APP.team(who[i]).name : 'TBD') + '</span><span class="amt">' + APP.money(m.places && m.places[k] && m.places[k][i] != null ? m.places[k][i] : pool * p / 100) + '</span></div>' : '').join('');
    const champs = br && br.champion ? [br.champion, br.runnerUp, br.third] : [];
    const pts = b.week.current == null ? b.teams.map(t => ({ id: t.id, v: seasonTotal(t.id) })).sort((x, y) => y.v - x.v).map(x => x.id) : [];
    const cards = [[label, s.money.payouts.champion, champs, 'champion'], ['Total Points', s.money.payouts.points, pts, 'points']].filter(c => (c[1] || []).some(Boolean));
    if (cards.length) html += APP.section('Place Winnings') + '<div class="payouts">' + cards.map(c => '<div class="card"><h3>' + esc(c[0]) + '</h3>' + places(c[1], c[2], c[3]) + '</div>').join('') + '</div>';
    // Payment options, for people signed in: where to send money, and how each manager wants to be paid
    if (s.money.payOptions && APP.me()) html += payOptions();
    return html;
  };

  // ---- Backup Mode with the app turned off: what everyone sees instead
  APP.views.backupNote = () => {
    const b = APP.state.boot, bk = b.backup || {};
    return APP.title(b.league.name + ' Is in Backup Mode') + '<div class="card form"><p>The commissioner is running the league from a spreadsheet for now. Moves are paused until it’s back.</p>' +
      (bk.url ? '<div class="btns"><a class="btn gold" href="' + esc(bk.url) + '" target="_blank" rel="noopener">See Standings, Scores, and Rosters</a></div>' : '') + '</div>' +
      (!APP.state.token ? '<p class="sub">Commissioner: <a href="#login">sign in</a> to manage the league here.</p>' : '');
  };

  // ---- Payment options and payout choices (from the Google side, only for people signed in; never in what the app
  // loads for everyone). APP.payInfo() is { options, prefs: { team: choice }, payments (commissioner only) } once loaded.
  // (when it arrives the page redraws, or onLoad fills in just its own part so nothing typed is lost)
  // (if it can't be loaded, APP.payWait() says so with a Try Again button, instead of loading forever)
  APP.payInfo = (onLoad) => {
    const me = APP.me(), pi = st.payInfo;
    if (!me) return null;
    if (pi && pi.uid === me.id) return pi;
    if (st.payAsk !== me.id && !st.payErr) {
      st.payAsk = me.id;
      APP.api('payInfo').then(r => { st.payInfo = Object.assign(r, { uid: me.id }); if (onLoad) onLoad(st.payInfo); else APP.render(); })
        .catch(e => { st.payAsk = null; st.payErr = e.message || 'Couldn’t load the payment options.'; APP.render(); });
    }
    return null;
  };
  APP.payWait = (what) => st.payErr ? '<div class="card form po-err"><p>' + esc(st.payErr) + '</p><div class="btns"><button type="button" class="btn sm" data-act="payRetry">Try Again</button></div></div>'
    : '<div class="loading"><span class="spin"></span>' + esc(what || 'Loading…') + '</div>';
  APP.actions.payRetry = () => { st.payErr = ''; APP.render(); };
  // a link, email, or phone number you can tap; anything else (a handle, an address) as written
  APP.payLink = (d) => {
    const v = String(d || '').trim();
    if (/^https?:\/\/\S+$/i.test(v)) return '<a class="link" href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(v.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')) + '</a>';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return '<a class="link" href="mailto:' + esc(v) + '">' + esc(v) + '</a>';
    if (/^\+?[\d\s().-]{7,}$/.test(v) && v.replace(/\D/g, '').length >= 7) return '<a class="link" href="tel:' + esc(v.replace(/[^\d+]/g, '')) + '">' + esc(v) + '</a>';
    return esc(v);
  };
  APP.payLines = (x) => '<b>' + esc(x.title) + '</b>' + (x.detail ? '<div class="po-d">' + APP.payLink(x.detail) + '</div>' : '') + (x.note ? '<div class="po-n">' + esc(x.note) + '</div>' : '');
  // "Payment Options" with a + to open it, at the bottom of the Money page
  const payOptions = () => {
    const pi = APP.payInfo(), me = APP.me(), boss = APP.isCommish(), b = APP.state.boot;
    let body = APP.payWait();
    if (pi) {
      const opts = pi.options || [];
      body = '<div class="card po-card"><h3>Where to Send Money</h3>' + (opts.length ? opts.map(o => '<div class="po">' + APP.payLines(o) + '</div>').join('')
        : '<p class="sub">' + (boss ? 'None yet. Add them in <a class="link" href="#commish/money">Money Settings</a>.' : 'The commissioner hasn’t added any yet.') + '</p>') + '</div>';
      // how I want to be paid (each team I manage)
      body += (me.teams || []).filter(t => b.teams.some(x => x.id === t)).map(t => {
        const p = (pi.prefs || {})[t], many = (me.teams || []).length > 1, head = '<h3>' + esc(many ? 'How ' + APP.team(t).name + ' Wants to Be Paid' : 'How You Want to Be Paid') + '</h3>';
        if (!opts.length) return '';
        if (p && !(st.payEdit || {})[t]) return '<div class="card po-card">' + head + '<div class="po">' + APP.payLines(p) + '</div><div class="btns"><button class="btn sm" data-act="payPrefEdit" data-team="' + esc(t) + '">Change</button></div></div>';
        return '<form class="card form po-card" data-form="payPref" data-team="' + esc(t) + '">' + head +
          '<label class="field"><span>Way to pay you</span><select class="input" name="option"><option value="">Choose one</option>' + opts.map(o => '<option value="' + esc(o.id) + '"' + (p && p.option === o.id ? ' selected' : '') + '>' + esc(o.title) + '</option>').join('') + '</select></label>' +
          '<label class="field"><span>Where to send it</span><input class="input" name="detail" maxlength="200" placeholder="Your link, phone number, email, or address" value="' + esc(p ? p.detail : '') + '"></label>' +
          '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="200" value="' + esc(p ? p.note : '') + '"></label>' +
          '<div class="btns">' + (p ? '<button type="button" class="btn" data-act="payPrefClear" data-team="' + esc(t) + '">Remove</button>' : '') + '<button class="btn gold" type="submit">Save</button></div></form>';
      }).join('');
      // the commissioner sees everyone's
      if (boss) body += '<div class="card po-card"><h3>How Each Team Wants to Be Paid</h3>' + b.teams.map(t => { const p = (pi.prefs || {})[t.id];
        return '<div class="po po-team"><div class="tw">' + APP.logo(t.id, 'sm') + '<div class="tn">' + esc(t.name) + '</div>' + (p ? '' : '<span class="po-ns">Not set yet</span>') + '</div>' + (p ? '<div class="po-pref">' + APP.payLines(p) + '</div>' : '') + '</div>'; }).join('') + '</div>';
    }
    return '<details class="payopts"' + (st.payOpen ? ' open' : '') + '><summary class="sh"><h2>Payment Options</h2><span class="plus" aria-hidden="true"></span></summary>' + body + '</details>';
  };
  // keep it open while the page redraws
  document.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('payopts')) st.payOpen = e.target.open; }, true);
  APP.actions.payPrefEdit = (el) => { st.payEdit = st.payEdit || {}; st.payEdit[el.getAttribute('data-team')] = true; APP.render(); };
  const savePref = (btn, team, body) => APP.run(btn, 'payPref', Object.assign({ team }, body), body.option ? 'Saved.' : 'Removed.').then(r => {
    const pi = st.payInfo; if (pi) { pi.prefs = pi.prefs || {}; if (r.pref) pi.prefs[team] = r.pref; else delete pi.prefs[team]; }
    if (st.payEdit) delete st.payEdit[team]; APP.render();
  }).catch(() => {});
  APP.forms.payPref = (f) => savePref(f.querySelector('button[type=submit]'), f.getAttribute('data-team'), APP.formData(f));
  APP.actions.payPrefClear = (el) => savePref(el, el.getAttribute('data-team'), { option: '' });

  // ---- League History
  APP.views.history = () => {
    const b = APP.state.boot, s = APP.settings(), seasons = (b.history || []).slice().sort((x, y) => y.season - x.season), label = s.league.champLabel || 'Championship';
    const earliest = seasons.length ? seasons[seasons.length - 1].season : '';
    const about = [s.league.founded ? esc(s.league.name) + ' has been running since ' + s.league.founded + '.' : '',
      earliest ? 'Stats here start in ' + earliest + (s.league.founded && s.league.founded < earliest ? ', the earliest season we have records for.' : '.') : ''].filter(Boolean).join(' ');
    let html = APP.title('League History') + (about ? '<p class="sub intro">' + about + '</p>' : '');
    if (APP.isCommish()) html += '<div class="btns"><button class="btn gold" data-act="histEdit">Add a Season</button></div>';
    if (!seasons.length) return html + '<div class="card empty"><p><b>No seasons yet.</b></p><p class="sub">Each season is added here when it’s over.</p></div>';
    const titles = {};
    seasons.forEach(x => {
      const c = (x.champion || [])[0], p = (x.points || [])[0];
      if (c && (c.manager || c.team)) (titles[c.manager || c.team] = titles[c.manager || c.team] || { sb: [], tp: [] }).sb.push(x.season);
      if (p && (p.manager || p.team)) (titles[p.manager || p.team] = titles[p.manager || p.team] || { sb: [], tp: [] }).tp.push(x.season);
    });
    const board = Object.keys(titles).map(k => ({ name: k, sb: titles[k].sb, tp: titles[k].tp })).sort((x, y) => (y.sb.length - x.sb.length) || (y.tp.length - x.tp.length) || x.name.localeCompare(y.name));
    // Titles: one line for each manager (championships, then total points titles), so nothing is stacked or uneven
    const yy = (y) => '’' + String(y).slice(-2);
    const won = (list, gold) => list.length ? '<b' + (gold ? ' class="trophy"' : '') + '>' + list.length + '</b> <span class="yrs">(' + list.slice().sort().map(yy).join(', ') + ')</span>' : '<span class="none">–</span>';
    // each manager's team now, for the logo beside the name
    // (by the manager's name, or else by the team he had most recently, if it still goes by that name)
    const nowTeam = {}, byName = {}, lastTeam = {};
    b.teams.forEach(t => { if (t.manager) nowTeam[t.manager] = t.id; byName[t.name.toLowerCase()] = t.id; });
    seasons.forEach(x => (x.champion || []).concat(x.points || []).forEach(e => { if (e && e.manager && e.team && !lastTeam[e.manager]) lastTeam[e.manager] = e.team; }));
    Object.keys(lastTeam).forEach(m => { if (!nowTeam[m] && byName[lastTeam[m].toLowerCase()]) nowTeam[m] = byName[lastTeam[m].toLowerCase()]; });
    html += APP.section('Leaderboard', '', 'h3') + '<div class="card tbl-wrap"><table class="tbl titles-tbl"><thead><tr><th>Manager</th><th>' + esc(label + 's') + '</th><th>Total Points</th></tr></thead><tbody>' +
      board.map(x => '<tr><td><div class="tw">' + (nowTeam[x.name] ? APP.logo(nowTeam[x.name], 'sm') : '<span class="tl sm tlx" style="visibility:hidden" aria-hidden="true"></span>') + '<div class="tn">' + esc(x.name) + '</div></div></td><td>' + won(x.sb, true) + '</td><td>' + won(x.tp) + '</td></tr>').join('') + '</tbody></table></div>';
    const li = (x) => '<li>' + esc(x.manager || x.team) + (x.points ? ' <span class="sub">' + APP.pts(x.points) + '</span>' : '') + (x.manager && x.team ? '<span class="t">' + esc(x.team) + '</span>' : '') + '</li>';
    html += APP.section('Season by Season', '', 'h3') + '<div class="seasons">' + seasons.map(x => '<div class="card season"><div class="season-head"><b>' + esc(x.season) + '</b><span class="sub">' + (x.teams ? esc(x.teams) + ' Teams' : '') +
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
  APP.views.rules = (part) => {
    const b = APP.state.boot, s = APP.settings(), items = s.scoring.items || {};
    const byGroup = {};
    Object.keys(items).map(Number).sort((x, y) => x - y).forEach(id => { const name = (LH.scoring.STATS[id] || [])[1] || 'Other'; (byGroup[name] = byGroup[name] || []).push(id); });
    // (field goals by distance, shortest first, then extra points)
    const dist = (id) => { const l = LH.scoring.label(id), m = /\((\d+)/.exec(l); return /PAT/.test(l) ? 999 : m ? Number(m[1]) : 500; };
    if (byGroup.Kicking) byGroup.Kicking.sort((x, y) => dist(x) - dist(y) || x - y);
    const order = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Punting', 'Head Coach', 'Other'];
    const val = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 4 });
    // per-yard stats read better as "1 point every 10 yards"
    const nice = (id, v) => (id === 3 || id === 24 || id === 42) && Math.abs(v) < 1 && v ? val(v) + ' (' + APP.plural(Math.round(1 / Math.abs(v)), 'yard', 'yards').replace(/^1 yard$/, 'each yard') + ' per point)' : val(v);
    // ...and when a point takes a whole number of yards, they read like ESPN's own "Every 25 Passing Yards": "Every 10 Rushing Yards, +1"
    const every = (id, v) => { const n = v ? 1 / Math.abs(v) : 0; return (id === 3 || id === 24 || id === 42) && n > 1 && Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : 0; };
    const line = (id) => { const v = Number(items[id]), n = every(id, v); return '<tr><td>' + esc((n ? 'Every ' + n + ' ' : '') + LH.scoring.label(id)) + '</td><td class="num big">' + (n ? val(v > 0 ? 1 : -1) : nice(id, v)) + '</td></tr>'; };
    const tables = order.filter(g => byGroup[g]).map(g => APP.section(g, '', 'h3') + '<div class="card"><table class="tbl"><tbody>' + byGroup[g].map(line).join('') + '</tbody></table></div>').join('');
    // one short table per tab (House Rules, the commissioner's own list, first when there is one)
    const tabs = LH.rulesTables(s, b.teams.length, (b.divisions || []).length);
    const tid = tabs.some(t => t.id === part) ? part : tabs[0].id, tab = tabs.filter(t => t.id === tid)[0];
    const rowsHtml = (rows) => '<div class="card"><table class="tbl rtbl"><tbody>' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td class="v">' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table></div>';
    // (Scoring: the stat tables, with what a catch is worth under the heading and any other scoring rules after it)
    const body = tab.list ? '<div class="card rules-card"><ul class="rules">' + tab.list.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>'
      : tid === 'scoring' ? APP.section('Points for Each Stat', tab.lede) + (tab.extras.length ? '<p class="sub rules-extra">' + esc(tab.extras.join(' ')) + '</p>' : '') +
        (tables || '<div class="card empty"><p class="sub">No scoring set yet.</p></div>')
      : rowsHtml(tab.rows) + (tab.note ? '<p class="sub" style="margin-top:8px">' + esc(tab.note) + '</p>' : '');
    return APP.title('League Rules') + '<div class="chips" role="group" aria-label="Choose a part">' + tabs
      .map(x => '<button type="button" class="chip" data-go="#rules/' + x.id + '" aria-pressed="' + (x.id === tid) + '">' + esc(x.title) + '</button>').join('') + '</div><div class="rules-page">' + body + '</div>';
  };
  // League (anyone not signed in) and More (signed in): the league's other pages, in the same order. In the playoffs
  // the Playoff Bracket comes first; from the preseason through draft day, the Draft and Keepers do (and Past Weeks and
  // Activity wait for the new season's first week and first move).
  const draftTime = (b) => !!b.preseason || !!(b.draft && b.draft.status === 'live');
  const menu = (items) => '<div class="card list">' + items.map(i => '<a class="item two" href="' + i[0] + '"' + (i[3] ? ' data-go="' + i[0] + '" data-from="' + esc(i[3]) + '"' : '') + '><div class="tn">' + esc(i[1]) + (i[2] ? '<span class="dot">' + i[2] + '</span>' : '') + '</div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>';
  APP.views.league = () => {
    if (!APP.visitor()) return APP.views.more();
    const b = APP.state.boot, s = APP.settings(), tabs = APP.visitorTabs().map(t => t[0]), pre = draftTime(b), live = b.draft && b.draft.status === 'live';
    const keep = s.keepers.max ? ['#keepers', 'Keepers'] : null, board = live ? ['#board', 'Draft Board'] : null;
    const items = [b.bracket && !pre ? ['#playoffs', 'Playoff Bracket', 0, '#league|League'] : null].concat(pre ? [board, keep] : [],
      [pre ? null : ['#week', 'Past Weeks'], pre ? null : ['#activity', 'Activity'], pre ? null : keep, ['#rules', 'League Rules'], ['#history', 'League History'],
        b.money && tabs.indexOf('money') < 0 ? ['#money', 'Money'] : null, pre ? null : board, ['#install', 'Add the App to Your Phone']]).filter(Boolean);
    return APP.title('League', s.league.name) + menu(items) +
      // (a league on ESPN has no Sign In prompts: the commissioner signs in here)
      (APP.onEspn() ? '<p class="sub" style="margin-top:14px"><a class="link" href="#login">Commissioner Sign In</a></p>' : '');
  };

  // ---- More
  APP.views.more = () => {
    const b = APP.state.boot, s = APP.settings(), espn = APP.onEspn(), me = APP.state.me || {}, u = me.unread || {}, pre = draftTime(b);
    const n = (u.board || 0) + (u.dms || 0);
    const draft = ['#draft', b.draft && b.draft.status === 'live' ? 'Draft (Live Now)' : 'Draft'], keep = s.keepers.max ? ['#keepers', 'Keepers'] : null;
    // (an edition can give managers a way to send the commissioner a question, a problem, or an idea)
    const ask = (APP.C.product || {}).feedback && !APP.isCommish() && !espn ? ['#feedback', 'Questions, Problems, & Feature Requests'] : null;
    const items = [b.bracket && !pre ? ['#playoffs', 'Playoff Bracket', 0, '#more|More'] : null].concat(pre ? [draft, keep] : [],
      [pre ? null : ['#week', 'Past Weeks'], espn ? null : ['#messages', 'Messages', n], pre ? null : ['#activity', 'Activity'], espn ? null : ['#trades', 'Trades'], pre ? null : keep, b.money ? ['#money', 'Money'] : null,
        pre ? null : draft, ['#rules', 'League Rules'], ['#history', 'League History'], ['#settings', 'My Settings'], ['#install', 'Put the App on Your Phone'], ask,
        APP.isCommish() ? ['#commish', 'Commissioner Tools'] : null]).filter(Boolean);
    return APP.title('More') + menu(items) +
      '<p class="sub" style="margin-top:12px">Signed in as ' + esc(me.name || '') + '. <button class="link" data-act="signOut">Sign Out</button></p>';
  };

  // ---- Questions, Problems, & Feature Requests (an edition that turns it on): a manager writes to the commissioner,
  // and it arrives as a direct message (so the commissioner can answer there, and hears about it the way they chose)
  const ASK = [['question', 'Question'], ['problem', 'Problem'], ['idea', 'Feature Request']];
  APP.views.feedback = () => {
    const f = st.ask || (st.ask = { kind: 'question' });
    return APP.title('Questions, Problems, & Feature Requests', 'Goes to the commissioner') +
      '<form class="card form" data-form="askSend"><div class="field"><span>What is it?</span><div class="seg" role="group" aria-label="What is it?">' +
      ASK.map(k => '<button type="button" data-act="askKind" data-v="' + k[0] + '" aria-pressed="' + (f.kind === k[0]) + '">' + k[1] + '</button>').join('') + '</div></div>' +
      '<label class="field"><span>' + esc({ question: 'Your question', problem: 'What happened (and on which page)', idea: 'Your idea' }[f.kind]) + '</span><textarea class="input" name="text" rows="5" maxlength="1500" required></textarea></label>' +
      '<button class="btn gold block" type="submit">Send to the Commissioner</button></form>' +
      '<p class="sub">The commissioner gets it as a direct message, and their answer shows up in your Messages.</p>';
  };
  APP.actions.askKind = (el) => { (st.ask = st.ask || {}).kind = el.getAttribute('data-v'); APP.render(); };
  APP.forms.askSend = (f) => {
    const kind = ASK.filter(k => k[0] === (st.ask || {}).kind)[0] || ASK[0], text = String(f.text.value || '').trim();
    if (!text) return APP.toast('Type your message first.');
    return APP.run(f.querySelector('button[type=submit]'), 'post', { to: 'c', text: kind[1] + ': ' + text }, 'Sent to the commissioner.').then(() => { f.reset(); APP.go('#messages/dm/c'); }).catch(() => {});
  };
})();
