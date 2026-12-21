// Insights and the new look inside the app. The pages: #league/insights (and /<tab>/<team> to open a tab with a team
// marked), #league/ti/<team>, #league/rank/<what>/<team>, #league/pi/<player>. The ways in: More (League when signed
// out), My Team and a team's page, a matchup's teams, and the player card. The numbers come from the league's server
// (insights, player, trending: worked out there and kept a while); a page draws again when they arrive.
(function () {
  'use strict';
  const APP = window.APP, INS = window.INS;
  if (!APP || !INS) return;
  const esc = INS.esc, svg = INS.svg, chip = INS.chip;
  const R = (route) => String(route || '').replace(/^#(insights|ti|rank|pi)(?=\/|$)/, '#league/$1');
  const fromAttr = (from) => { if (!from) return ''; const i = from.indexOf('|'); return ' data-from="' + esc(R(from.slice(0, i)) + from.slice(i)) + '"'; };

  // ---- The numbers, from the league's server: the last ones stay on the page while newer ones come (a league that
  // changes gets new ones), and a failed try waits a minute before the next
  const store = { ins: null, key: '', busy: false, done: false, errAt: 0, players: {}, pbusy: {}, trend: null, tbusy: false, terrAt: 0 };
  const keyNow = () => { const b = APP.state.boot; return b ? b.at + ':' + ((b.week || {}).current || '') : ''; };
  // (Insights is on while the season is: once its first week is over, until the season ends)
  const insOn = () => { const b = APP.state.boot || {}; return !!(b.week && b.week.shown) && Object.keys(b.finals || {}).some(w => b.finals[w]); };
  APP.insightsOn = insOn;
  const data = () => {
    if (!insOn()) return null;
    const k = keyNow();
    if ((!store.done || store.key !== k) && !store.busy && Date.now() - store.errAt > 60000) {
      store.busy = true;
      APP.api('insights').then(r => { store.ins = r.ins || null; store.key = k; store.done = true; })
        .catch(() => { store.errAt = Date.now(); }).then(() => { store.busy = false; APP.render(); });
    }
    return store.ins;
  };
  // one player's page: { d } once it's here (d is null when there's nothing for them), { err } when it couldn't load
  // (tried again 15 seconds later, keeping any older numbers meanwhile), nothing while it's on its way
  const playerData = (pid) => {
    const k = keyNow(), p = store.players[pid];
    if ((!p || p.key !== k) && !store.pbusy[pid] && !(p && p.err && Date.now() - p.at < 15000)) {
      store.pbusy[pid] = true;
      APP.api('player', { id: Number(pid) }).then(r => { store.players[pid] = { d: r.player || null, key: k }; })
        .catch(() => { store.players[pid] = { d: p ? p.d : undefined, key: p ? p.key : '', err: true, at: Date.now() };
          setTimeout(() => { if (/^#league\/pi\//.test(location.hash)) APP.render(); }, 15500); })
        .then(() => { delete store.pbusy[pid]; APP.render(); });
    }
    return store.players[pid];
  };

  // ---- Trending: Sleeper's most-added players in the last day (the server matches them to the league's players);
  // each row says whose team has them
  const trendRows = () => {
    if (!store.trend && !store.tbusy && Date.now() - store.terrAt > 60000) {
      store.tbusy = true;
      APP.api('trending').then(r => { store.trend = r.trend || []; }).catch(() => { store.terrAt = Date.now(); }).then(() => { store.tbusy = false; APP.render(); });
    }
    const owner = {}, ro = (APP.state.boot || {}).rosters || {}; Object.keys(ro).forEach(t => (ro[t] || []).forEach(e => { owner[e.id] = t; }));
    return (store.trend || []).slice(0, 15).map(x => Object.assign({}, x, { def: x.pos === 'DEF', owner: x.id ? owner[x.id] || owner[Number(x.id)] || null : null }));
  };

  // (Sleeper's injury words as the app's tags)
  const TINJ = { Questionable: 'Q', Doubtful: 'D', Out: 'O', 'Injured Reserve': 'IR', IR: 'IR', Suspended: 'SSPD', PUP: 'O' };
  // ---- This site, for the pages
  const gameRoute = (k) => { const g = ((APP.state.boot || {}).games || []).filter(x => x.a === k || x.b === k)[0]; return g ? '#m/' + g.a + '/' + g.b : ''; };
  const host = () => ({
    app: true, me: APP.myTeam() || '', dst: (APP.settings().display || {}).dstLabel || 'D/ST',
    logo: (t, size) => size === 'lg' ? APP.logo(t.id).replace(/class="tl( md)?/, 'class="tl lg') : APP.logo(t.id, 'sm'),
    photo: (id) => APP.photoUrl({ id: Number(id), pos: '', tm: '' }) || '',
    nfl: (tm) => APP.nflSrc(tm),
    go: (route, from) => ' data-go="' + esc(R(route)) + '"' + fromAttr(from),
    back: (href, label) => APP.back(R(href), label),
    home: APP.visitor() ? ['#league', 'League'] : ['#more', 'More'],
    game: gameRoute, trend: trendRows, trendBusy: () => !store.trend && store.tbusy,
    // (a Trending player opens their player card, signed in or not; the card leads to their insights. Someone the app
    // hasn't seen yet, like a free agent, shows their name, position, and NFL team while the card looks up the rest.)
    card: (x) => {
      const id = Number(x.id), b = APP.state.boot || {};
      // (a defense as ESPN names it, like "Commanders D/ST")
      if (id && !(b.players || {})[id]) { const xp = APP.state.extraPlayers = APP.state.extraPlayers || {}; xp[id] = Object.assign({ n: x.def ? String(x.name || '').replace(/^.* /, '') + ' D/ST' : x.name, pos: x.def ? 'DST' : x.pos, tm: x.team || 'FA', inj: TINJ[x.inj] || '' }, xp[id] || {}); }
      return ' data-act="card" data-id="' + esc(x.id) + '" role="button" tabindex="0"';
    },
    // a team's roster: every player, by position, best first (points per game this season)
    roster: (k) => { const ppg = (data() || {}).ppg || {}, ORD = { QB: 0, RB: 1, WR: 2, TE: 3, K: 4 }, dst = (APP.settings().display || {}).dstLabel || 'D/ST';
      return (((APP.state.boot || {}).rosters || {})[k] || []).map(e => { const pl = APP.player(e.id), def = /D\/ST|DEF|DST/.test(pl.pos || '');
        return { id: e.id, def, name: String(pl.n || '').replace(/D\/ST/g, dst), pos: def ? dst : pl.pos, tm: pl.tm, inj: e.slot === 'IR' ? '' : pl.inj, ppg: ppg[e.id] != null ? ppg[e.id] : null, where: e.slot === 'IR' ? 'IR' : '' }; })
        .sort((a, b) => (a.def ? 5 : a.pos in ORD ? ORD[a.pos] : 9) - (b.def ? 5 : b.pos in ORD ? ORD[b.pos] : 9) || (b.ppg || 0) - (a.ppg || 0)); },
    // (a player's page needs their games: anyone on a roster, or a Trending player the league has stats for)
    hasPlayer: (id) => { const ro = (APP.state.boot || {}).rosters || {}, k = String(id);
      return !!id && (Object.keys(ro).some(t => (ro[t] || []).some(e => String(e.id) === k)) || (store.trend || []).some(x => String(x.id) === k && x.has)); },
    playerBack: (P) => '<a class="back" href="#" data-act="insCardBack" data-id="' + esc(P.id) + '">' + APP.icon('back') + 'Player Card</a>'
  });
  // (while the numbers are on their way, or when there aren't any yet: a line saying so, under the way back)
  const note = (back, what) => back + '<div class="card"><p class="faint" style="padding:16px 14px;margin:0">' + esc(what) + '</p></div>';
  const page = (fn, back) => {
    const I = data();
    if (!I) return note(back || APP.back(R('#insights'), 'Insights'), !insOn() ? (((APP.state.boot || {}).week || {}).shown || (APP.state.boot || {}).preseason ? 'Insights start once the first week is played.' : 'Insights are back once next season’s first week is played.') :
      store.done ? 'Insights start once the first week is played.' : store.errAt ? 'Insights couldn’t load just now. Try again in a minute.' : 'Working out the numbers…');
    try { const P = INS.build(I, host()); INS.panelFor = P.panel; return fn(P); }
    catch (e) { console.error(e); return '<div class="err">Insights had a problem: ' + esc(e.message) + '</div>'; }
  };
  const views = {
    insights: (tab, mark) => page(P => P.insights(tab, mark), APP.back(host().home[0], host().home[1])),
    ti: (k) => page(P => P.team(k) || '<div class="err">There’s no team like that.</div>'),
    rank: (metric, mark) => page(P => P.rank(metric, mark)),
    pi: (pid) => { const x = playerData(pid), d = x && x.d, back = INS.trail.back() ? APP.back('#', '') : '<a class="back" href="#" data-act="insCardBack" data-id="' + esc(pid) + '">' + APP.icon('back') + 'Player Card</a>';
      if (d) return page(P => P.player(d));
      if (x && x.err) return note(back, 'Insights couldn’t load just now. Trying again in a few seconds.');
      if (!x || d === undefined) return note(back, 'Working out the numbers…');
      return note(back, 'No insights for this player yet.'); }
  };
  // ---- The way back (INS.trail): every back link goes to the page you were just on, along the trail of pages that led
  // here. A link that says where it's from adds to it; a back link along it, or the browser's back button, steps back.
  document.addEventListener('click', (e) => {
    const g = e.target.closest && e.target.closest('[data-go]');
    if (g) { INS.trail.forward(g.getAttribute('data-go'), g.getAttribute('data-from')); return; }
    const bk = e.target.closest && e.target.closest('a.back');
    if (bk) INS.trail.backClick(bk.getAttribute('href'));
  }, true);
  window.addEventListener('hashchange', () => { if (INS.trail.arrived()) INS.trail.patch(document.querySelector('main#main')); });
  const back0 = APP.back;
  APP.back = (href, label) => { const t = INS.trail.back(); return t ? back0(t.h, t.l) : back0(href, label); };
  const leagueView = APP.views.league;
  APP.views.league = function (sub) { const v = views[sub]; return v ? v.apply(null, [].slice.call(arguments, 1)) : leagueView.apply(null, arguments); };
  // back from a player's insights: the page you were on, with the player card open again
  APP.actions.insCardBack = (el) => {
    const id = el.getAttribute('data-id');
    const reopen = () => { window.removeEventListener('hashchange', reopen); setTimeout(() => APP.openCard(id), 40); };
    window.addEventListener('hashchange', reopen); history.back();
  };

  // ---- The player card: a way into the player's insights
  let pcId = null;
  const cardButton = () => {
    const el = document.getElementById('pcard'), tiles = el && el.querySelector('.pc-tiles');
    // (only while Insights are on, and for a player who has a page: anyone on a roster, or a Trending player the league
    // has games for)
    if (!tiles || el.querySelector('.pc-ins') || pcId == null || !insOn() || !host().hasPlayer(pcId)) return;
    tiles.insertAdjacentHTML('afterend', '<button type="button" class="pc-ins" data-go="#league/pi/' + esc(pcId) + '">' + svg('insights') + '<span>Insights<br><small>Trends, boom and bust weeks, and value</small></span>' + APP.icon('chev', 'go') + '</button>');
  };
  const openCard = APP.openCard, refreshCard = APP.refreshCard;
  APP.openCard = (id, from) => { pcId = Number(id); openCard(id, from); cardButton(); };
  APP.refreshCard = () => { refreshCard(); cardButton(); };

  // ---- The new look on every page: icons for menus, headings, tiles, and buttons; a color for each position; and the
  // ways into Insights
  const HUE = ['var(--gold)', '#2bb3a0', '#4f8ef7', '#9b7cf2', '#ef7b62', '#3fbf7f', '#8a9bb0', '#e86fa4'];
  // (each menu item's icon and color: the Playoff Bracket purple like League History, Keepers yellow)
  const MENU = [[/insights/, 'insights', 0], [/past|#week$/, 'week', 2], [/messages/, 'messages', 1], [/activity/, 'activity', 4], [/trades/, 'trades', 3], [/keepers/, 'keep', 0],
    [/money/, 'money', 5], [/draft/, 'draft', 6], [/rules/, 'rules', 2], [/history/, 'history', 3], [/settings/, 'gear', 6], [/install/, 'phone', 1], [/feedback/, 'question', 7], [/commish/, 'shield', 4], [/playoffs/, 'bracket', 3]];
  const SH = [[/^Starters/, 'spots', 0], [/^Bench/, 'bench', 6], [/^Top Scores/, 'flame', 4], [/^Matchups?$/, 'week', 2], [/^Score Details/, 'bars', 1], [/^Injur/, 'facts', 4]];
  const HINT = /^(Tap a spot|Sorted by|Click matchup|Tap a matchup|Tap a team)/i;
  const POS = (t) => { t = t.trim().toUpperCase(); return /^QB/.test(t) ? 'QB' : /^RB/.test(t) ? 'RB' : /^WR/.test(t) ? 'WR' : /^TE/.test(t) ? 'TE' : /FLEX|^OP|W\/R|R\/W/.test(t) ? 'FLEX' : /^K$/.test(t) ? 'K' : /DEF|D\/ST|DST/.test(t) ? 'DEF' : ''; };
  const insLink = (team) => '<a class="ins-link" data-ins-link href="#league/ti/' + esc(team) + '" data-go="#league/ti/' + esc(team) + '" data-from="' + esc(location.hash || '#team') + '|' + esc(APP.route().name === 'team' ? 'My Team' : APP.team(team).name) + '">' +
    chip('insights', HUE[0]) + '<span class="il-t"><b>Team Insights</b><small>Power rank, odds, and how the roster stacks up</small></span>' + APP.icon('chev', 'go') + '</a>';
  const enhance = () => {
    const main = document.querySelector('main#main'); if (!main) return;
    const r = APP.route(), sub = r.name === 'league' ? r.args[0] || '' : '';
    // the menu: an icon for every page
    if (r.name === 'more' || (r.name === 'league' && !sub)) {
      main.querySelectorAll('.card.list a.item:not(.has-mi)').forEach(a => { const h = a.getAttribute('href') || ''; const m = MENU.filter(x => x[0].test(h))[0] || [0, 'chev', 6]; a.classList.add('has-mi'); a.insertAdjacentHTML('afterbegin', chip(m[1], HUE[m[2]], 'mi')); });
    }
    // My Team and a team's own page: Team Insights under the team's tiles (or its name)
    if ((r.name === 'team' || r.name === 'teamview') && !main.querySelector('[data-ins-link]')) {
      const team = r.name === 'team' ? APP.myTeam() : r.args[0];
      const at = main.querySelector('.tgrid') || main.querySelector('.th2, .th');
      if (team && at && insOn()) at.insertAdjacentHTML('afterend', insLink(team));
    }
    // (a week with no lineup to set has nothing beside the tiles: the two tiles sit side by side)
    main.querySelectorAll('.tgrid > span:empty').forEach(x => x.remove());
    // My Team's tiles and buttons get icons
    main.querySelectorAll('.tgrid .tile:not(.has-ti)').forEach(t => { const x = t.textContent; const n = /Claim/i.test(x) ? 'inbox' : /Priority|Budget/i.test(x) ? 'order' : null; if (n) { t.classList.add('has-ti'); t.insertAdjacentHTML('afterbegin', chip(n, /Claim/i.test(x) ? HUE[1] : HUE[2], 'ti-ic')); } });
    main.querySelectorAll('.btn:not([data-bi])').forEach(b => { b.setAttribute('data-bi', ''); if (/Best Lineup/.test(b.textContent)) b.insertAdjacentHTML('afterbegin', svg('wand', 'bi')); else if (/Stand-In/.test(b.textContent)) b.insertAdjacentHTML('afterbegin', svg('person', 'bi')); });
    // every position its own color, everywhere a position is shown as a pill (the bench has none)
    document.querySelectorAll('.spot:not([data-pc-done])').forEach(s => { s.setAttribute('data-pc-done', ''); const p = POS(s.textContent); if (p) s.classList.add('p-' + p); });
    // headings get a small icon; how-to lines go (the icon carries it)
    main.querySelectorAll('h2, h3').forEach(h => { if (h.querySelector('.ic') || h.closest('.ins')) return; const m = SH.filter(x => x[0].test(h.textContent.trim()))[0]; if (m) { h.insertAdjacentHTML('afterbegin', chip(m[1], HUE[m[2]], 'shi')); h.classList.add('has-shi'); } });
    main.querySelectorAll('p.sub, .sub, .lede').forEach(p => { if (HINT.test(p.textContent.trim())) p.classList.add('hint'); });
    // a matchup: each team's picture and name open its insights
    if ((r.name === 'm' || r.name === 'wm') && insOn()) {
      const ids = r.name === 'm' ? r.args.slice(0, 2) : r.args.slice(1, 3);
      main.querySelectorAll('.mh-side').forEach((sd, i) => { const k = ids[i]; if (!k) return; [sd.querySelector('.tl'), sd.querySelector('.tn')].forEach(el => { if (el && !el.hasAttribute('data-go')) { el.setAttribute('data-go', '#league/ti/' + k); el.setAttribute('data-from', location.hash + '|Matchup'); el.classList.add('ins-tap'); } }); });
    }
    // (on a computer, the side column stays in view only when it fits the window)
    INS.desk.fit(document.querySelector('.dk-side'));
    // Insights opened on a tab with a team: that team's row is marked
    if (sub === 'insights' && r.args[2]) main.querySelectorAll('.ins-row[data-team="' + CSS.escape(r.args[2]) + '"]').forEach(x => x.classList.add('me'));
  };
  // ---- On a computer: the page with a column of smaller cards beside it (INS.desk), drawn with the page. This Week:
  // your game, the title odds (the standings before the playoffs), and Total Points. My Team: the team's insights at a
  // glance, the waiver order, and the team's latest moves. Players: Trending and your roster. Standings: Total Points,
  // the Power Rankings, and the odds. Total Points: the standings, the Total Points odds (or the odds), and the Power
  // Rankings. The bracket: the odds, Total Points, and the Power Rankings, beside the list under the bracket (the
  // bracket itself takes the whole width). A matchup: the week's games and Total Points. (Insights' own pages already
  // use the width.)
  const LHC = window.LH, U = LHC && LHC.util;
  const deskLink = (route, from) => { const r = R(route); return ' href="' + esc(r) + '" data-go="' + esc(r) + '"' + fromAttr(from); };
  const pts = (x) => APP.pts(Number(x) || 0);
  const gamesCard = (from) => {
    const B = APP.state.boot, wk = (B.week || {}).shown || (B.week || {}).current, r = APP.route(), open = r.name === 'm' ? r.args.slice(0, 2) : [];
    const side = (t) => { const x = (B.scores || {})[t] || {}, a = Number(x.actual) || 0;
      return '<span class="dk-gt"><span class="dk-pic">' + APP.logo(t, 'sm') + '</span><b>' + esc(APP.team(t).name) + '</b><em>' + (a > 0 || x.done ? pts(a) : '<small>Proj.</small> ' + pts(x.proj)) + '</em></span>'; };
    return INS.desk.card({ id: 'games', icon: 'week', color: HUE[2], title: 'Week ' + wk + ' Games', all: deskLink('#home', from), allLabel: 'This Week',
      rows: (APP.orderedGames ? APP.orderedGames() : (B.games || [])).map(g => '<a class="dk-game' + (open.indexOf(g.a) > -1 && open.indexOf(g.b) > -1 ? ' cur' : '') + '"' + deskLink('#m/' + g.a + '/' + g.b, from) + '>' + side(g.a) + side(g.b) + '</a>') });
  };
  // (your matchup: both teams, each opening the matchup)
  const myGameCard = (from) => {
    const B = APP.state.boot, me = APP.myTeam(), g = (B.games || []).filter(x => x.a === me || x.b === me)[0], to = g ? deskLink('#m/' + g.a + '/' + g.b, from) : '';
    const line = (t) => { const x = (B.scores || {})[t] || {}; return INS.desk.row({ link: to, pic: APP.logo(t, 'sm'), name: APP.team(t).name, sub: 'Proj. ' + pts(x.proj), val: pts(x.actual) }); };
    return INS.desk.card({ id: 'mine', icon: 'week', color: HUE[2], title: 'Your Matchup', none: 'No game for your team this week', rows: g ? [line(me), line(g.a === me ? g.b : g.a)] : [] });
  };
  const glanceCard = (I, from) => {
    const me = APP.myTeam(), t = I.teams.filter(x => String(x.id) === String(me))[0]; if (!t) return '';
    const L = I.league, PO = !!L.po, CH = L.champ || 'Championship', ic = (n, c) => INS.chip(n, c), to = deskLink('#ti/' + encodeURIComponent(me), from);
    const rows = [INS.desk.row({ link: to, pic: ic('power', HUE[0]), name: 'Power Rank', val: INS.ordinal(t.power) }),
      INS.desk.row({ link: to, pic: ic('odds', HUE[5]), name: PO ? CH + ' Odds' : 'Playoff Odds', val: INS.pct(PO ? t.champ : t.odds) }),
      PO && L.tp ? INS.desk.row({ link: to, pic: ic('bars', HUE[2]), name: 'Total Points Odds', val: INS.pct(t.tp) }) : INS.desk.row({ link: to, pic: ic('clover', HUE[3]), name: 'Luck', val: INS.sgn(t.luck), vsub: 'wins' }),
      INS.desk.row({ link: to, pic: ic('target', HUE[1]), name: 'Best Lineups', val: t.eff + '%' })];
    return INS.desk.card({ id: 'glance', icon: 'insights', color: HUE[0], title: 'Team Insights', all: to, allLabel: 'See All', rows });
  };
  const waiversCard = (from) => {
    const B = APP.state.boot, s = APP.settings(), ids = (B.order || []).filter(id => APP.team(id));
    if (B.faab || !ids.length || APP.onEspn()) return '';
    const p = U.et(LHC.moves.nextRun(s, Date.now())), h = s.waivers.hour, hr = (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
    return INS.desk.card({ id: 'waivers', icon: 'order', color: HUE[2], title: 'Waiver Order', note: 'Next run ' + U.DOW[p.dow] + ' at ' + hr + ' Eastern',
      rows: ids.map((id, i) => INS.desk.row({ link: deskLink('#ti/' + encodeURIComponent(id), from), rank: i + 1, pic: APP.logo(id, 'sm'), name: APP.team(id).name })) });
  };
  // (each player added, then each dropped, a line each with a green + or a red −, like Activity; your own moves without
  // your team's name, the logo still there; a team defense by the league's own name for it)
  const activityCard = (from, team) => {
    const B = APP.state.boot, list = (B.tx || []).filter(x => !team || x.team === team).slice().sort((a, b) => b.at - a.at).slice(0, 4), dst = (APP.settings().display || {}).dstLabel || 'D/ST';
    const who = (ids, plus) => (ids || []).map(id => '<span class="dk-mv"><i class="' + (plus ? 'in' : 'out') + '">' + (plus ? '+' : '−') + '</i>' + esc(String((APP.player(id) || {}).n || '').replace(/D\/ST/g, dst)) + '</span>').join('');
    return INS.desk.card({ id: 'activity', icon: 'activity', color: HUE[4], title: team ? 'Your Latest Moves' : 'Latest Moves', all: deskLink('#activity', from), allLabel: 'Activity', none: 'No moves yet',
      rows: list.map(x => INS.desk.row({ cls: 'dk-act', pic: APP.logo(x.team, 'sm'), name: team ? '' : APP.team(x.team).name, sub: who(x.adds, true) + who(x.drops, false), vsub: U.when(x.at, { date: true }).replace(/,[^,]*$/, '').replace(/^\w+, /, '') })) });
  };
  const rosterCard = (from) => {
    const me = APP.myTeam(), H = host(); if (!me) return '';
    return INS.desk.card({ id: 'roster', icon: 'rosters', color: HUE[1], title: 'Roster', head: 'PPG',
      rows: H.roster(me).map(p => { const pic = p.def ? H.nfl(p.tm) : p.id ? H.photo(p.id) : '';
        return INS.desk.row({ link: !p.def && p.id ? deskLink('#pi/' + p.id, from) : '', pic: pic ? '<img class="dk-ph' + (p.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="dk-ph"></span>', name: p.name, sub: INS.ptag(p.pos) + ' ' + esc(p.tm || 'FA'), val: p.ppg != null ? INS.r1(p.ppg) : '–' }); }) });
  };
  // the Standings page in the playoffs: the playoff teams, each with how it's doing (a tap marks its path in the bracket)
  const poTeamsCard = () => {
    const L = (APP.state.boot || {}).bracket ? APP.state.poList : null; if (!L || !L.length) return '';
    return INS.desk.card({ id: 'poteams', icon: 'bracket', color: HUE[3], title: 'Playoff Teams', rows: L.map(x => INS.desk.row({ cls: 'dk-po' + (x.out ? ' out' : '') + (APP.state.hlTeam === x.team ? ' hl' : ''),
      link: ' data-act="hlTeam" data-id="' + esc(x.team) + '" role="button" tabindex="0"', rank: x.seed, pic: APP.logo(x.team, 'sm'), name: APP.team(x.team).name, sub: APP.team(x.team).manager || '',
      val: '<span class="dk-tag' + (x.out ? '' : ' on') + '">' + esc(x.label) + '</span>' })) });
  };
  const deskSide = () => {
    const b = APP.state.boot; if (!b || b.setup || b.private || b.preseason) return '';
    const r = APP.route(), signed = !!(APP.state.token && APP.myTeam()), LBL = { home: (APP.homeTab() || ['This Week'])[0], team: 'My Team', players: 'Players', standings: 'Standings', points: 'Total Points', playoffs: 'Playoff Bracket', m: 'Matchup' };
    if (r.name === 'playoffs' && !b.bracket) return '';
    if (!LBL[r.name] || ((r.name === 'team' || r.name === 'players') && !signed)) return '';
    const from = (r.name === 'm' || r.name === 'standings' ? location.hash || '#' + r.name : '#' + r.name) + '|' + LBL[r.name];
    const I = data(), H = Object.assign(host(), { link: deskLink, pages: { points: '#points', standings: '#standings', power: '#insights/power', odds: '#insights/odds', trend: '#insights/trend' } });
    // (until the numbers come, the cards that need them wait; the rest show)
    const C = I ? INS.desk.cards(I, H, from) : null, PO = !!(I && I.league.po), c = (f) => C ? C[f]() : '';
    const list = {
      home: () => [signed ? myGameCard(from) : '', PO ? c('odds') : c('standings'), c('points')],
      team: () => [I ? glanceCard(I, from) : '', waiversCard(from), activityCard(from, APP.myTeam())],
      players: () => [INS.desk.cards({ league: { weeks: [] }, teams: [] }, H, from).trend(), rosterCard(from)],
      standings: () => [c('points'), c('power'), c('odds'), poTeamsCard()],
      points: () => [c('standings'), PO && I.league.tp ? c('tpOdds') : c('odds'), c('power')],
      playoffs: () => [c('odds'), c('points'), c('power')],
      m: () => [gamesCard(from), c('points')]
    }[r.name]();
    return list.filter(Boolean).join('');
  };
  const frame0 = APP.frame;
  APP.frame = (inner, tab) => {
    const html = frame0(inner, tab); let side = '';
    if (INS.desk.on()) { try { side = deskSide(); } catch (e) { console.error(e); } }
    document.body.classList.toggle('dk-rail', !!side);
    return side ? html.replace(/<main\b[\s\S]*<\/main>/, m => '<div class="dk-frame">' + m + '<aside class="dk-side" aria-label="More for this page">' + side + '</aside></div>') : html;
  };
  if (INS.desk.mq && INS.desk.mq.addEventListener) INS.desk.mq.addEventListener('change', () => APP.render());
  window.addEventListener('resize', () => INS.desk.fit(document.querySelector('.dk-side')));
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { enhance(); } catch (e) { console.error(e); } }); };
  const watch = () => { const el = document.getElementById('app'); if (!el) return setTimeout(watch, 50); new MutationObserver(later).observe(el, { childList: true, subtree: true }); later(); };
  watch();
  // a redraw while an Insights page is open keeps the tab it's on
  INS.onTab = () => {};
})();
