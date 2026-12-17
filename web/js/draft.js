/*
 * The app, part 9: the draft room. Who's on the clock (and on deck) with a countdown, the player list with search,
 * your queue, picks as they happen, the board, auctions (nominate and bid), autopick for a manager who has to leave,
 * and the commissioner's controls. A TV board (#board) shows the whole draft on a big screen without signing in.
 *
 * Live updates: while the draft room or the TV board is open, the screen asks the league every 2 seconds (every 5
 * when the draft isn't running) whether anything changed. That check is tiny: the league only sends the whole draft
 * again when something changed, and it makes any pick that's due (a clock that ran out, or an away team's turn).
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, DR = LH.draft, esc = U.esc;
  const st = APP.state;
  const onDraft = () => { const n = APP.route().name; return n === 'draft' || n === 'board'; };
  // The draft from the league: only redraws when it changed (typing in the search box isn't interrupted otherwise)
  let inFlight = false;
  const notePick = (was, now) => {
    if (!was || !now) return;
    const had = {}; (was.picks || []).forEach(p => { if (p.player) had[p.n + ':' + p.player] = 1; });
    const fresh = (now.picks || []).filter(p => p.player && !p.keeper && !had[p.n + ':' + p.player]).sort((a, b) => (b.at || 0) - (a.at || 0) || b.n - a.n)[0];
    if (fresh) { st.tvPop = { n: fresh.n, player: fresh.player, until: Date.now() + 10000 }; setTimeout(() => { if (APP.route().name === 'board') APP.render(); }, 10100); }
  };
  const load = (full) => {
    if (inFlight) return Promise.resolve();
    inFlight = true;
    return APP.api('draft', full || !st.draftV ? {} : { v: st.draftV }).then(r => {
      st.draftOkAt = Date.now(); st.draftSkew = r.now ? r.now - Date.now() : 0;
      if (r.same) return;
      notePick(st.draft, r.draft);
      st.draft = r.draft; st.draftV = r.v;
      if (onDraft()) APP.render();
    }).catch(e => { if (full) APP.toast(e.message); }).finally(() => { inFlight = false; });
  };
  const loadPlayers = () => APP.api('draftPlayers').then(r => { st.dplayers = r.players; st.dranked = r.ranked; st.dinfo = null; if (onDraft()) APP.render(); }).catch(() => {});
  // Every second: the clock, the "reconnecting" note, and (every 2 or 5 seconds) a check with the league
  setInterval(() => {
    if (!onDraft() || document.hidden) return;
    const d = st.draft, live = d && d.status === 'live', every = live ? 2000 : 5000;
    if (!st._dpoll || Date.now() - st._dpoll >= every) { st._dpoll = Date.now(); load(); }
    document.querySelectorAll('[data-clock]').forEach(c => { const t = clock(d); c.textContent = t.text; c.classList.toggle('low', t.low); });
    const stale = st.draftOkAt && Date.now() - st.draftOkAt > 8000;
    document.querySelectorAll('[data-conn]').forEach(c => { c.hidden = !stale; });
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && onDraft()) load(); });
  // When it turns to your pick: the tab's title says so, a short tone plays (once you've tapped anything in the draft
  // room, which phones require before a page can make a sound), and phones that can buzz do
  let audio = null, wasMine = false, baseTitle = '';
  document.addEventListener('click', () => { if (!onDraft()) return; try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } }, true);
  const ding = () => {
    try {
      if (!audio) return;
      [0, 0.18].forEach((at, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.frequency.value = i ? 1046 : 784; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.18); });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}
  };
  const yourTurn = () => {
    const d = st.draft, cur = d && d.status === 'live' && d.type !== 'auction' ? DR.current(d) : null, mine = !!(cur && cur.team === APP.myTeam() && APP.route().name === 'draft');
    if (mine && !wasMine) { baseTitle = document.title; document.title = 'Your pick! ' + baseTitle; ding(); }
    if (!mine && wasMine && baseTitle) document.title = baseTitle;
    wasMine = mine;
  };
  setInterval(yourTurn, 500);
  const clock = (d) => {
    if (!d) return { text: '', low: false };
    const end = d.type === 'auction' ? (d.auction || {}).deadline : d.deadline;
    if (d.status === 'paused') { const left = Math.round((d.left || 0) / 1000); return { text: d.left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Paused', low: false }; }
    if (!end) return { text: d.status === 'live' ? 'No Clock' : '', low: false };
    const left = Math.max(0, Math.round((end - (Date.now() + (st.draftSkew || 0))) / 1000));
    return { text: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), low: left <= 10 };
  };
  // A player's name, position and NFL team, from the draft's player list (or the league's own list)
  const info = (id) => {
    if (!st.dinfo && st.dplayers) { st.dinfo = {}; st.dplayers.forEach(p => { st.dinfo[p.id] = p; }); }
    return (st.dinfo && st.dinfo[Number(id)]) || APP.player(id);
  };
  const ord = (n) => APP.ordinal ? APP.ordinal(n) : n;
  const teamLine = (t, small) => '<span class="dteam">' + APP.logo(t, small ? 'xs' : 'sm') + '<span>' + esc(APP.team(t).name) + '</span></span>';

  APP.views.draft = (tab) => {
    if (APP.onEspn()) return APP.title('Draft') + APP.espnNote('the draft happens');
    if (st.draft === undefined) { load(true); return APP.title('Draft') + '<div class="loading"><span class="spin"></span></div>'; }
    if (!st.dplayers) loadPlayers();
    const d = st.draft, s = APP.settings(), team = APP.myTeam(), commish = APP.isCommish();
    if (!d) return APP.title('Draft') + '<div class="card form">' + (s.draft.when ? 'The draft is ' + esc(U.when(s.draft.when, { date: true })) + '. ' : '') + 'The draft room opens once the commissioner sets it up.' + (commish ? '<div class="btns"><button class="btn gold" data-act="draftSetup">Set Up the Draft</button></div>' : '') + '</div>';
    const over = d.status === 'done';
    if (over && (!tab || tab === 'queue')) tab = 'picks';
    const taken = DR.taken(d), cur = DR.current(d), mine = cur && cur.team === team;
    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;
    const status = { setup: 'Ready to Start', live: 'Live', paused: 'Paused', done: 'Done' }[d.status];
    const kind = ({ snake: 'Snake', linear: 'Same Order Every Round', '3rr': 'Snake With a Third-Round Flip', auction: 'Auction' }[d.type]);
    const away = (d.away || {})[team];
    let top = '<div class="card dtop' + (mine && d.status === 'live' ? ' mine' : '') + '"><div class="kind">' + status + ', ' + kind + '<span class="conn" data-conn hidden>Reconnecting…</span></div>';
    if (d.type === 'auction') {
      const a = d.auction || {};
      top += a.player ? '<div class="dclock"><div><b class="big">' + esc(info(a.player).n) + '</b><div class="muted">High bid ' + U.money(a.bid) + ' by ' + esc(APP.team(a.bidder).name) + '</div></div><div class="clock" data-clock>' + clock(d).text + '</div></div>' +
        (team && d.status === 'live' ? '<div class="btns">' + [1, 5, 10].map(n => '<button class="btn" data-act="dBid" data-v="' + (a.bid + n) + '">' + U.money(a.bid + n) + '</button>').join('') + '<button class="btn" data-act="dBidAsk">Other Amount</button></div><p class="muted small">You can bid up to ' + U.money(DR.maxBid(d, team)) + '.</p>' : '') :
        '<p>' + (d.status === 'live' ? esc(APP.team(DR.nominator(d)).name) + ' nominates next.' : '') + '</p>';
    } else if (cur) {
      top += '<div class="dclock"><div class="dnow">' + (mine && d.status === 'live' ? '<div class="dyou">You’re on the clock!</div>' : '<div class="dlbl">On the clock</div>') + teamLine(cur.team) +
        '<div class="muted small">Round ' + cur.round + ', Pick ' + cur.slot + ' (' + ord(cur.n + 1) + ' overall)' + ((d.away || {})[cur.team] ? ', on autopick' : '') + '</div>' +
        (deck ? '<div class="muted small">On deck: ' + esc(APP.team(deck.team).name) + '</div>' : '') + '</div>' +
        (d.status !== 'setup' ? '<div class="clock" data-clock>' + clock(d).text + '</div>' : '') + '</div>';
    } else top += '<p>Every pick has been made. Rosters are set.</p>';
    if (team && !over && d.type !== 'auction') top += away
      ? '<div class="dnote away">You’re on autopick: your picks are made for you a few seconds into your turn. <button class="btn sm gold" data-act="dAway" data-v="0">I’m Back</button></div>'
      : '<label class="check dauto"><input type="checkbox" data-change="dAwayBox"><span>Autopick for me (if I have to leave)</span></label>';
    // (someone not signed in watches: the picks and the board, nothing to pick)
    if (!team && !commish && !over) top += '<p class="muted small" style="margin:10px 0 0">You’re watching. <a class="link" href="#login">Sign in</a> to pick for your team.</p>';
    top += '</div>';
    const ctl = commish && !over ? '<div class="card dctl"><div class="kind">Commissioner</div><div class="btns">' +
      (d.status === 'setup' || d.status === 'paused' ? '<button class="btn gold" data-act="dCtl" data-v="' + (d.status === 'setup' ? 'start' : 'resume') + '">' + (d.status === 'setup' ? 'Start the Draft' : 'Resume') + '</button>' : '') +
      (d.status === 'live' ? '<button class="btn" data-act="dCtl" data-v="pause">Pause</button>' : '') +
      (d.status !== 'setup' && (d.deadline || d.left) ? '<button class="btn" data-act="dCtl" data-v="more">Add 30 Seconds</button>' : '') +
      (d.picks.some(p => !p.keeper && p.player) ? '<button class="btn" data-act="dCtl" data-v="undo">Undo the Last Pick</button>' : '') +
      '<button class="btn" data-act="dAwayPick">Autopick a Team</button>' +
      (d.status !== 'live' ? '<button class="btn" data-act="draftSetup">Change the Setup</button>' : '') +
      '<button class="btn" data-act="dTv">TV Board Link</button></div></div>' : '';
    const seg = '<div class="segs"><div class="seg">' + (over ? [['picks', 'Picks'], ['board', 'Board']] : [['', 'Players']].concat(team ? [['queue', 'My Queue']] : [], [['picks', 'Picks'], ['board', 'Board']])).map(t => '<button data-go="#draft' + (t[0] ? '/' + t[0] : '') + '" aria-pressed="' + ((tab || '') === t[0]) + '">' + t[1] + '</button>').join('') + '</div></div>';
    let body = '';
    if (!tab) {
      const f = st.dfilter || (st.dfilter = { q: '', pos: '' });
      const list = (st.dplayers || []).filter(p => !taken[p.id] && (!f.pos || p.pos === f.pos) && (!f.q || p.n.toLowerCase().indexOf(f.q.toLowerCase()) > -1)).slice(0, 80);
      const canPick = d.status === 'live' && cur && d.type !== 'auction' && (mine || commish);
      const forWho = canPick && !mine ? APP.team(cur.team).abbrev || APP.team(cur.team).name : '';
      const canNom = d.status === 'live' && d.type === 'auction' && !d.auction.player && (DR.nominator(d) === team || commish);
      const q = (d.queues[team] || []).map(Number);
      body = '<form data-form="dsearch" data-live class="search"><input class="input" name="q" type="search" placeholder="Search" aria-label="Search players" value="' + esc(f.q) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">' + (f.q ? '<button type="button" class="clr" data-act="dClear" aria-label="Clear the search">' + APP.icon('clear') + '</button>' : '') + '</form>' +
        '<div class="segs"><div class="seg pos" role="group" aria-label="Position">' + [['', 'All']].concat(LH.settings.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type="button" data-act="dPos" data-v="' + c[0] + '" aria-pressed="' + (f.pos === c[0]) + '">' + esc(c[1]) + '</button>').join('') + '</div></div>' +
        '<div class="card list prow-list">' + (list.map(p => '<div class="prow np"><span class="ppos">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) + '<div class="tn"><span class="pnn">' + esc(p.n) + '</span>' + APP.nflLogo(p.tm) + '</div><div class="t2">' + esc((p.tm || 'FA') + (p.bye ? ', bye week ' + p.bye : '')) + '</div>' +
          '<div class="pact">' + (canPick ? '<button class="btn sm gold" data-act="dPick" data-id="' + p.id + '">' + (forWho ? 'Draft (' + esc(forWho) + ')' : 'Draft') + '</button>' : canNom ? '<button class="btn sm gold" data-act="dNom" data-id="' + p.id + '">Nominate</button>' : '') +
          (team && q.indexOf(p.id) < 0 ? '<button class="btn sm" data-act="dQueue" data-id="' + p.id + '">Queue</button>' : team ? '<span class="muted small">Queued</span>' : '') + '</div></div>').join('') || '<div class="item two"><div class="faint">No players found.</div><div></div></div>') + '</div>';
    } else if (tab === 'queue') {
      const q = (d.queues || {})[team] || [], canPickQ = d.status === 'live' && cur && d.type !== 'auction' && mine;
      body = '<p class="sub" style="margin:0 0 8px">When you’re on autopick or your clock runs out, the app takes the first player here who’s still available.</p><div class="card list prow-list">' + (q.filter(id => !taken[id]).map((id, i) => '<div class="prow np"><span class="ppos">' + (i + 1) + '</span>' + APP.photo(info(id)) + '<div class="tn"><span class="pnn">' + esc(info(id).n) + '</span>' + APP.nflLogo(info(id).tm) + '</div><div class="t2">' + esc(APP.pos(info(id).pos) + ', ' + (info(id).tm || 'FA')) + '</div><div class="pact">' + (canPickQ ? '<button class="btn sm gold" data-act="dPick" data-id="' + id + '">Draft</button>' : '') + '<button class="btn sm" data-act="dUnqueue" data-id="' + id + '">Remove</button></div></div>').join('') || '<div class="item two"><div class="faint">Your queue is empty. Tap Queue next to a player to add them.</div><div></div></div>') + '</div>';
    } else if (tab === 'picks') {
      // (the newest pick first while the draft is on; once it's over, from the first pick)
      const made = d.picks.filter(p => p.player);
      body = '<div class="card list prow-list">' + ((over ? made : made.slice().reverse()).map(p => '<div class="prow np"><span class="ppos">' + p.round + '.' + String(p.n % d.order.length + 1).padStart(2, '0') + '</span>' + APP.photo(info(p.player)) + '<div class="tn"><span class="pnn">' + esc(info(p.player).n) + '</span>' + APP.nflLogo(info(p.player).tm) + '</div><div class="t2">' + esc(APP.pos(info(p.player).pos) + ', ' + APP.team(p.team).name + (p.price ? ', ' + U.money(p.price) : '')) + '</div>' +
        '<div class="pact">' + (p.keeper ? '<span class="tag info">Keeper</span>' : p.auto ? '<span class="tag info">Auto</span>' : '') + (commish && !p.keeper && !over ? '<button class="btn sm" data-act="dFix" data-n="' + p.n + '">Change</button>' : '') + '</div></div>').join('') || '<div class="item two"><div class="faint">No picks yet.</div><div></div></div>') + '</div>';
    } else if (tab === 'board') body = '<div class="scroll">' + boardGrid(d, cur, team) + '</div>';
    return APP.title('Draft') + top + ctl + seg + body;
  };
  // The board: a column for each team in draft order, a row for each round; the pick on the clock is outlined. Every
  // cell shows its pick number; a pick shows the player, his position and NFL team (with its logo), and his bye week.
  // The TV board adds his picture, and each team's draft grade in its column heading.
  const POSCLS = { QB: 'pos-qb', RB: 'pos-rb', WR: 'pos-wr', TE: 'pos-te', K: 'pos-k', DST: 'pos-d' };
  // the TV board's cells are narrow: the last name ("St. Brown", "Walker III"), or the team for a defense
  const lastName = (pl) => APP.isDef(pl) ? APP.short(pl.n, 'DST') : String(pl.n || '').split(' ').slice(1).join(' ') || pl.n;
  const pickNo = (d, n) => Math.floor(n / d.order.length) + 1 + '.' + String(n % d.order.length + 1).padStart(2, '0');
  const boardGrid = (d, cur, me, tv) => {
    const k = d.order.length, grades = tv ? APP.draftGrades(d) : {};
    // which overall pick a team has in a round
    const spot = (t, r) => { for (let x = (r - 1) * k; x < r * k; x++) if (DR.teamAt(d, x).team === t) return x; return -1; };
    let grid = '<div class="board' + (tv ? ' tvb' : '') + '" style="grid-template-columns:repeat(' + k + ',minmax(' + (tv ? 0 : 104) + 'px,1fr));--rows:' + d.rounds + ';--k:' + k + '">' +
      d.order.map(t => '<div class="cell hd' + (t === me ? ' me' : '') + '">' + APP.logo(t, 'xs') + '<span>' + esc(APP.team(t).name) + '</span>' + (grades[t] ? '<i class="grade g' + grades[t].charAt(0) + '" title="Draft grade">' + grades[t] + '</i>' : '') + '</div>').join('');
    for (let r = 1; r <= d.rounds; r++) d.order.forEach(t => {
      const n = spot(t, r), p = d.picks.filter(x => x.n === n)[0], now = cur && cur.n === n && d.status !== 'done', pl = p && p.player ? Object.assign({ id: p.player }, info(p.player)) : null;
      // the top line: the pick number (and Keeper), and the bye week; then the picture (TV), the name, and the position and team
      const top = '<div class="c-top"><span class="c-n">' + pickNo(d, n) + '</span>' + (p && p.keeper ? '<span class="c-bye"><em>Keeper</em></span>' : pl && pl.bye ? '<span class="c-bye">Bye ' + esc(pl.bye) + '</span>' : '') + '</div>';
      grid += '<div class="cell' + (now ? ' now' : '') + (pl ? ' ' + (POSCLS[pl.pos] || '') : '') + (tv && pl ? ' cph' : '') + '">' + top + (tv && pl ? APP.photo(pl, 'c-ph') : '') +
        (pl ? '<b>' + esc(tv ? lastName(pl) : APP.short(pl.n, pl.pos)) + '</b><span class="c-m">' + esc(APP.pos(pl.pos) + (pl.tm ? ', ' + pl.tm : '')) + APP.nflLogo(pl.tm) + '</span>' : '') + '</div>';
    });
    return grid + '</div>';
  };
  // Draft grades, A+ to F, keepers included: each pick is worth more the higher the player is ranked, compared with
  // what that spot in the draft is usually worth; each team's total is graded against the other teams'
  APP.draftGrades = (d) => {
    const ranked = st.dranked || [], rank = {}, tot = {};
    if (!ranked.length || !d.picks.some(p => p.player)) return {};
    ranked.forEach((id, i) => { rank[id] = i + 1; });
    const val = (r) => 100 * Math.exp(-(r - 1) / 60);
    d.order.forEach(t => { tot[t] = 0; });
    d.picks.forEach(p => { if (p.player && p.team in tot) tot[p.team] += val(rank[p.player] || ranked.length + 1) - val(p.n + 1); });
    const v = d.order.map(t => tot[t]), mean = v.reduce((a, b) => a + b, 0) / v.length;
    // (at least 8 points, so early in a draft a one-spot reach doesn't swing a team from A+ to F)
    const sd = Math.max(8, Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length));
    const L = [[1.5, 'A+'], [1, 'A'], [0.5, 'A-'], [0.2, 'B+'], [-0.2, 'B'], [-0.5, 'B-'], [-0.8, 'C+'], [-1.1, 'C'], [-1.4, 'C-'], [-1.8, 'D']];
    const out = {};
    d.order.forEach(t => { const z = (tot[t] - mean) / sd; out[t] = (L.filter(x => z >= x[0])[0] || [0, 'F'])[1]; });
    return out;
  };

  // A pick that just came in fills the TV for 10 seconds: the player's picture, name, position, NFL team and bye week,
  // the pick, and the team that made it
  const tvPop = (d) => {
    const pp = st.tvPop;
    if (!pp || Date.now() > pp.until) return '';
    const p = d.picks.filter(x => x.n === pp.n && x.player === pp.player)[0];
    if (!p) return '';
    const pl = Object.assign({ id: p.player }, info(p.player)), r = DR.teamAt(d, p.n);
    const rk = (st.dranked || []).indexOf(p.player);
    return '<div class="tv-pop"><div class="tv-pop-in">' + APP.photo(pl, 'tvp-ph', 'xl') + '<div class="tvp-i">' +
      '<div class="tvp-k">Round ' + r.round + ', Pick ' + r.slot + ' (' + ord(p.n + 1) + ' overall)</div>' +
      '<div class="tvp-n">' + esc(pl.n) + '</div>' +
      '<div class="tvp-m">' + esc(APP.pos(pl.pos)) + (pl.tm ? ', ' + esc(NFLN[pl.tm] || pl.tm) : '') + APP.nflLogo(pl.tm, 'tvp-nfl') + (pl.bye ? '<span class="tvp-bye">Bye Week ' + esc(pl.bye) + '</span>' : '') + '</div>' +
      (rk > -1 ? '<div class="tvp-r">Ranked ' + ord(rk + 1) + '</div>' : '') +
      '<div class="tvp-t">' + teamLine(p.team) + '</div></div></div></div>';
  };
  const NFLN = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals',
    CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans', IND: 'Indianapolis Colts',
    JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders', MIA: 'Miami Dolphins',
    MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles',
    PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans', WSH: 'Washington Commanders' };

  // ---- The TV board: everything on one screen, big enough to read across the room, no sign-in
  APP.views.board = () => {
    if (st.draft === undefined) { load(true); return '<div class="tv"><div class="loading"><span class="spin"></span>Loading the draft…</div></div>'; }
    if (!st.dplayers) loadPlayers();
    const d = st.draft, b = APP.state.boot, name = b && b.settings ? b.settings.league.name : 'Draft';
    if (!d) return '<div class="tv"><div class="tv-empty"><h1>' + esc(name) + ' Draft</h1><p>The board shows up here when the commissioner sets up the draft.</p></div></div>';
    const cur = DR.current(d), last = d.picks.filter(p => p.player && !p.keeper).sort((x, y) => (y.at || 0) - (x.at || 0) || y.n - x.n)[0];
    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;
    const head = '<div class="tv-top"><div class="tv-name">' + esc(name) + ' Draft</div>' +
      (cur && d.status !== 'done' ? '<div class="tv-now"><span class="tv-lbl">' + (d.status === 'paused' ? 'Paused' : d.status === 'setup' ? 'Starting Soon' : 'On the Clock') + '</span>' + teamLine(cur.team) + '<span class="tv-rp">Round ' + cur.round + ', Pick ' + cur.slot + '</span>' + (deck ? '<span class="tv-deck">On deck: ' + esc(APP.team(deck.team).name) + '</span>' : '') + '</div>' +
        '<div class="clock tv-clock" data-clock>' + clock(d).text + '</div>' : '<div class="tv-now"><span class="tv-lbl">The draft is done</span></div>') + '</div>' +
      (last ? '<div class="tv-last">Last pick: <b>' + esc(info(last.player).n) + '</b> (' + esc(APP.pos(info(last.player).pos) + (info(last.player).tm ? ', ' + info(last.player).tm : '')) + ') to ' + esc(APP.team(last.team).name) + '<span class="conn" data-conn hidden>Reconnecting…</span></div>' : '');
    return '<div class="tv">' + head + boardGrid(d, cur, '', true) + tvPop(d) + '</div>';
  };

  // The list narrows as you type (the box stays as it is while the list changes around it); Search on a phone's
  // keyboard closes the keyboard
  let dTyping = 0;
  document.addEventListener('input', (e) => {
    if (!e.target.closest || !e.target.closest('form[data-form="dsearch"]') || e.target.name !== 'q') return;
    st.dfilter = st.dfilter || { q: '', pos: '' }; st.dfilter.q = e.target.value.trim();
    clearTimeout(dTyping); dTyping = setTimeout(() => { if (APP.route().name === 'draft') APP.render(); }, 120);
  });
  APP.forms.dsearch = (f) => { st.dfilter.q = f.q.value.trim(); clearTimeout(dTyping); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); APP.render(); };
  APP.actions.dClear = () => { st.dfilter.q = ''; APP.render(); };
  APP.actions.dPos = (el) => { st.dfilter.pos = el.getAttribute('data-v'); APP.render(); };
  const act = (a, body, ok, btn) => {
    if (btn) { btn.disabled = true; }
    return APP.api(a, body).then(r => { if (r.draft !== undefined) { st.draft = r.draft; st.draftV = r.v; } if (ok) APP.toast(ok); APP.render(); })
      .catch(e => { APP.toast(e.message); load(true); }).finally(() => { if (btn && document.body.contains(btn)) btn.disabled = false; });
  };
  APP.actions.dPick = (el) => {
    const id = Number(el.getAttribute('data-id')), p = info(id), cur = DR.current(st.draft), me = cur && cur.team === APP.myTeam();
    APP.confirm('Draft ' + p.n + '?', me ? 'Round ' + cur.round + ', pick ' + cur.slot + '.' : 'For ' + esc(APP.team(cur.team).name) + ', round ' + cur.round + '.', 'Draft')
      .then(y => { if (y) act('draftPick', { team: cur.team, player: id, n: cur.n, asCommish: !me }, 'Drafted ' + p.n + '.'); });
  };
  APP.actions.dQueue = (el) => { const team = APP.myTeam(), q = ((st.draft.queues || {})[team] || []).slice(); const id = Number(el.getAttribute('data-id')); if (q.indexOf(id) < 0) q.push(id); act('draftQueue', { team, ids: q }, 'Added to your queue.', el); };
  APP.actions.dUnqueue = (el) => { const team = APP.myTeam(); act('draftQueue', { team, ids: ((st.draft.queues || {})[team] || []).filter(x => x !== Number(el.getAttribute('data-id'))) }, '', el); };
  APP.actions.dAway = (el) => act('draftAway', { team: APP.myTeam(), on: el.getAttribute('data-v') === '1' }, el.getAttribute('data-v') === '1' ? 'You’re on autopick.' : 'Welcome back. Autopick is off.', el);
  APP.actions.dAwayBox = (el) => act('draftAway', { team: APP.myTeam(), on: el.checked }, el.checked ? 'You’re on autopick.' : 'Autopick is off.');
  APP.actions.dNom = (el) => { const id = Number(el.getAttribute('data-id')); const amt = prompt('Starting bid (dollars):', '1'); if (amt) act('draftNominate', { team: APP.myTeam(), player: id, bid: Number(amt), asCommish: DR.nominator(st.draft) !== APP.myTeam() }); };
  APP.actions.dBid = (el) => act('draftBid', { team: APP.myTeam(), amount: Number(el.getAttribute('data-v')) }, '', el);
  APP.actions.dBidAsk = () => { const amt = prompt('Your bid (dollars):', String((st.draft.auction.bid || 0) + 1)); if (amt) act('draftBid', { team: APP.myTeam(), amount: Number(amt) }); };
  APP.actions.dCtl = (el) => {
    const v = el.getAttribute('data-v'), msg = { start: 'The draft has started.', pause: 'Paused.', resume: 'Back on.', undo: 'The last pick was undone.', more: '30 more seconds.' }[v];
    const go = () => act('draftControl', { action: v, seconds: 30 }, msg, el);
    if (v === 'undo') APP.confirm('Undo the Last Pick?', 'The player goes back on the board and that team is on the clock again.', 'Undo It', true).then(y => { if (y) go(); }); else go();
  };
  // The commissioner turns autopick on or off for any team (someone left, or they're back)
  APP.actions.dAwayPick = () => {
    const d = st.draft, away = d.away || {};
    APP.dialog('Autopick a Team', '<p class="muted">A team on autopick gets its picks made for it a few seconds into its turn: its queue first, then the best player left.</p><div class="card list">' +
      d.order.map(t => '<label class="item two"><div class="tw">' + APP.logo(t, 'sm') + '<div class="tn">' + esc(APP.team(t).name) + '</div></div><input type="checkbox" data-change="dAwayTeam" data-team="' + esc(t) + '"' + (away[t] ? ' checked' : '') + '></label>').join('') + '</div>', { noFocus: true });
  };
  APP.actions.dAwayTeam = (el) => act('draftControl', { action: 'away', team: el.getAttribute('data-team'), on: el.checked }, (el.checked ? 'Autopick is on for ' : 'Autopick is off for ') + APP.team(el.getAttribute('data-team')).name + '.');
  // The commissioner fixes a pick: the same spot, another player
  APP.actions.dFix = (el) => {
    const n = Number(el.getAttribute('data-n')), pk = st.draft.picks.filter(p => p.n === n)[0], taken = DR.taken(st.draft);
    const opts = (st.dplayers || []).filter(p => !taken[p.id]).slice(0, 300);
    APP.dialog('Change a Pick', '<p class="muted">Round ' + pk.round + ': ' + esc(APP.team(pk.team).name) + ' took ' + esc(info(pk.player).n) + '. Pick the player it should have been.</p><form data-form="dFixSave"><input type="hidden" name="n" value="' + n + '"><select class="input" name="player" required><option value="">Pick a player</option>' +
      opts.map(p => '<option value="' + p.id + '">' + esc(p.n + ', ' + APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</option>').join('') + '</select><div class="btns"><button class="btn gold" type="submit">Change the Pick</button></div></form>');
  };
  APP.forms.dFixSave = (f) => { APP.closeDialog(); act('draftControl', { action: 'fix', n: Number(f.n.value), player: Number(f.player.value) }, 'The pick was changed.'); };
  // The board for the TV: a link that opens it full screen, no sign-in needed (with the league's public page off, the
  // link carries a key that opens the board)
  APP.actions.dTv = () => {
    const shut = U.deepGet(APP.state.boot, 'settings.league.public') === false;
    (shut ? APP.api('boardLink') : Promise.resolve({})).then(r => {
      const hash = '#board' + (r.key ? '/' + r.key : ''), url = location.href.split('#')[0] + hash;
      APP.dialog('TV Board Link', '<p class="muted">Open this on the TV (or any computer connected to it). It shows the whole board, who’s on the clock, and the countdown, and it keeps itself up to date. Nobody needs to sign in.' +
        (r.key ? ' Your league’s public page is off, so share this link only with the league: anyone who has it can see the draft.' : '') + '</p><input class="input" readonly value="' + esc(url) + '" onclick="this.select()"><div class="btns"><button class="btn gold" data-act="dTvCopy" data-url="' + esc(url) + '">Copy the Link</button><a class="btn" href="' + esc(hash) + '" target="_blank" rel="noopener">Open It</a></div>', { noFocus: true });
    }).catch(e => APP.toast(e.message));
  };
  APP.actions.dTvCopy = (el) => { const u = el.getAttribute('data-url'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Select the link and copy it.')); };
  // Setting up: the order (drag-free: move teams up), then start
  APP.actions.draftSetup = () => {
    const b = APP.state.boot, order = (st.draft && st.draft.order) || b.teams.map(t => t.id);
    st.dorder = order.slice();
    const draw = () => APP.dialog('Set Up the Draft', '<p class="muted">The pick order for round 1. Use the arrows to move a team up. The draft type, clock, and keepers are in Commissioner Tools, Draft & Keepers.</p><div class="rows">' +
      st.dorder.map((t, i) => '<div class="row"><b style="width:22px">' + (i + 1) + '</b><div class="grow">' + esc(APP.team(t).name) + '</div>' + (i ? '<button class="iconbtn" data-act="dOrderUp" data-i="' + i + '" aria-label="Move up">' + APP.icon('up') + '</button>' : '') + '</div>').join('') +
      '</div><div class="btns"><button class="btn" data-act="dShuffle">Shuffle</button><button class="btn gold" data-act="dSave">Save the Order</button></div>', { noFocus: true });
    APP.actions.dOrderUp = (el) => { const i = Number(el.getAttribute('data-i')); st.dorder.splice(i - 1, 0, st.dorder.splice(i, 1)[0]); draw(); };
    APP.actions.dShuffle = () => { st.dorder = U.shuffle(st.dorder); draw(); };
    APP.actions.dSave = () => { APP.closeDialog(); act('draftSetup', { order: st.dorder }, 'The draft is set up.'); };
    draw();
  };
})();
