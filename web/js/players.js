/*
 * The app, part 5: Players. Search by name and filter by position, see who's available (or everyone), best
 * projected first, and add a free agent ("Add (Now)"), put in a waiver claim ("Claim (Wed)"), offer a trade for
 * another team's player, or drop one of your own. Each row: position, picture, the name with their NFL team's logo,
 * their game, then their projection and score. (A player's card has the same buttons.)
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;
  const st = APP.state;
  // The day a waiver claim goes through, like "Wed" (league time)
  const day = APP.waiverDay = (ms) => { try { return new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' }); } catch (e) { return ''; } };
  // One player row, the same on the Players page and anywhere else a list of players needs one
  APP.playerRow = (p, button) => {
    const g = APP.nflGame(p.tm), started = g && g !== 'BYE' && g.s !== 'pre';
    return '<div class="prow" data-act="pcard" data-id="' + p.id + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details">' +
      '<span class="ppos">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) +
      '<div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
      // the projection is bold until his game starts; then his actual points are the number to look at
      '<div class="pnum' + (started ? ' played' : '') + '">' + (p.proj != null ? APP.projPts(p.proj) : '–') + '</div><div class="pnum b">' + (started ? APP.pts(p.pts || 0) : '–') + '</div>' +
      '<div class="pact">' + (button || '') + '</div>' +
      '<div class="t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '">' + (APP.gameLine(g === undefined ? null : g) || '–') + '</div></div>';
  };

  APP.views.players = () => {
    const f = st.pf || (st.pf = { pos: '', q: '', show: 'available' });
    const list = st.plist, my = APP.myTeam(), espn = APP.onEspn();
    if (!list && st.ploading !== pkey()) APP.actions.playersLoad();
    const closed = APP.state.boot.closed;
    const btn = (p) => {
      if (espn || closed) return '';
      if (p.status === 'free') return '<button class="btn sm add" data-act="addStart" data-id="' + p.id + '">Add (Now)</button>';
      if (p.status === 'waivers') return '<button class="btn sm claim" data-act="addStart" data-id="' + p.id + '">Claim' + (p.until ? ' (' + esc(day(p.until)) + ')' : '') + '</button>';
      if (p.status === my) return '<button class="btn sm drop" data-act="dropOne" data-id="' + p.id + '">Drop</button>';
      if (p.status && p.status !== 'held' && APP.state.boot.teams.some(t => t.id === p.status)) return '<button class="btn sm trade" data-go="#trades/new/' + esc(p.status) + '/' + p.id + '">Trade</button>';
      return '';
    };
    const rows = (list || []).map(p => APP.playerRow(p, btn(p))).join('');
    const pos = '<div class="seg pos" role="group" aria-label="Position">' + [['', 'All']].concat(S.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type="button" aria-pressed="' + (f.pos === c[0]) + '" data-act="pfPos" data-v="' + c[0] + '">' + esc(c[1]) + '</button>').join('') + '</div>';
    const show = '<div class="seg" role="group" aria-label="Which players"><button type="button" aria-pressed="' + (f.show === 'available') + '" data-act="pfShow" data-v="available">Available</button><button type="button" aria-pressed="' + (f.show === 'all') + '" data-act="pfShow" data-v="all">All</button></div>';
    return APP.title('Players', espn ? '' : 'Best projected first') + (espn ? APP.espnNote('add and drop players') : closed && APP.state.token ? '<div class="notice">' + esc(closed) + '</div>' : '') +
      '<form data-form="psearch" data-live class="search"><input class="input" name="q" type="search" placeholder="Search" aria-label="Search" value="' + esc(f.typed != null ? f.typed : f.q) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">' +
      (f.q ? '<button type="button" class="clr" data-act="pfClear" aria-label="Clear the search">' + APP.icon('clear') + '</button>' : '') + '</form>' +
      '<div class="segs">' + show + pos + '</div>' +
      (st.ploading ? '<div class="loading"><span class="spin"></span>Looking up players…</div>' :
        '<div class="card list prow-list"><div class="prow-h"><span><span class="ph-only">Pos</span><span class="ph-hide">Position</span></span><span></span><span>Player</span><span class="pnum"><span class="ph-only">Proj.</span><span class="ph-hide">Projected</span></span><span class="pnum">Score</span><span></span></div>' + (rows || '<div class="item two"><div class="faint">No players found.</div><div></div></div>') + '</div>');
  };
  // Which players the page asks for (position, search, Available or All). A tap on another tab while a list is loading
  // starts that tab's list; the earlier answer is thrown away when it comes, so the list always matches the tabs.
  const pkey = () => JSON.stringify([st.pf.pos, st.pf.q, st.pf.show]);
  APP.actions.playersLoad = () => {
    const key = pkey();
    st.ploading = key;
    APP.api('players', Object.assign({}, st.pf)).then(r => {
      if (key !== pkey()) return;
      st.plist = r.players; st.extraPlayers = Object.assign(st.extraPlayers || {}, U.byKey(r.players, 'id'));
    }).catch(e => { if (key === pkey()) APP.toast(e.message); }).then(() => {
      if (st.ploading === key) st.ploading = false;
      if (APP.route().name === 'players') APP.render();
    });
  };
  APP.actions.pfPos = (el) => { st.pf.pos = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.actions.pfShow = (el) => { st.pf.show = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.actions.pfClear = () => { st.pf.q = ''; st.pf.typed = null; st.plist = null; APP.render(); };
  // (what's typed is kept as it's typed, so the page redrawing before Search is tapped doesn't lose it)
  document.addEventListener('input', (e) => { if (e.target.name === 'q' && e.target.closest && e.target.closest('form[data-form="psearch"]')) st.pf.typed = e.target.value; });
  APP.forms.psearch = (f) => { st.pf.q = f.q.value.trim(); st.pf.typed = null; st.plist = null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); APP.render(); };
  APP.actions.pcard = (el, e) => { if (e && e.target && e.target.closest('button, a')) return; APP.openCard(Number(el.getAttribute('data-id')), el); };
  // Drop one of your own players (from the All list)
  APP.actions.dropOne = (el) => {
    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam();
    if (el.closest && el.closest('.pc')) APP.closeCard();   // (from a player's card)
    APP.closeDialog();
    APP.confirm('Drop ' + p.n + '?', 'They go on waivers, and any team can claim them.', 'Drop', true).then(y => {
      if (y) APP.run(null, 'drop', { team, drop: id }, 'Dropped ' + p.n + '.').then(() => { st.plist = null; APP.render(); }).catch(() => {});
    });
  };

  // Adding a player: choose who to drop if the roster is full, a bid if the league bids, then confirm in plain words
  APP.actions.addStart = (el) => {
    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam(), b = APP.state.boot, s = APP.settings();
    if (!team) return APP.toast('You need a team first.');
    if (el.closest && el.closest('.pc')) APP.closeCard();   // (from a player's card)
    const roster = (b.rosters[team] || []).filter(e => e.slot !== 'IR');
    const full = roster.length >= S.rosterSize(s);
    const claim = p.status === 'waivers' || el.getAttribute('data-w') === '1', until = p.until || (b.waivers || {})[id];
    const dropList = roster.map(e => Object.assign({ id: Number(e.id) }, APP.player(e.id))).filter(x => !APP.lockedPlayer(x));
    const pending = ((APP.state.me || {}).claims || []).filter(c => c.team === team && c.status === 'pending').length;
    APP.dialog((claim ? 'Claim ' : 'Add ') + p.n,
      '<form data-form="addGo"><input type="hidden" name="add" value="' + id + '"><input type="hidden" name="claim" value="' + (claim ? 1 : 0) + '">' +
      (claim ? '<p class="muted">' + esc(p.n) + ' is on waivers until ' + esc(U.when(until, { date: true })) + '. If more than one team claims them, ' + ({ faab: 'the highest bid wins', rolling: 'the team highest in the waiver order gets them', reverse: 'the team highest in this week’s waiver order gets them', reverseTotal: 'the team highest in this week’s waiver order gets them' }[s.waivers.type]) + '.' +
        (pending ? ' This will be claim ' + (pending + 1) + ' on your Claims page, where you can change the order.' : '') + '</p>' : '') +
      '<label class="field"><span>' + (full ? 'Who do you want to drop?' : 'Drop someone? (optional)') + '</span><select class="input" name="drop"' + (full ? ' required' : '') + '>' + (full ? '<option value="">Pick a player</option>' : '<option value="">Nobody</option>') +
      dropList.map(x => '<option value="' + x.id + '">' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select>' + (full ? '<small>Your roster is full, so someone has to go.</small>' : '') + '</label>' +
      (claim && b.faab ? '<label class="field"><span>Your bid</span><input class="input" name="bid" type="number" inputmode="numeric" min="' + (s.waivers.zeroBids ? 0 : 1) + '" max="' + b.faab[team] + '" value="' + (s.waivers.zeroBids ? 0 : 1) + '"><small>You have ' + U.money(b.faab[team]) + ' left.</small></label>' : '') +
      '<button class="btn ' + (claim ? 'claim' : 'add') + ' block" type="submit">' + (claim ? 'Put In My Claim' : 'Add ' + esc(p.n)) + '</button></form>');
  };
  APP.forms.addGo = (f) => {
    const d = APP.formData(f), team = APP.myTeam(), btn = f.querySelector('button[type=submit]');
    const body = { team, add: Number(d.add), drop: d.drop ? Number(d.drop) : null, bid: d.bid };
    APP.run(btn, d.claim === '1' ? 'claim' : 'add', body, d.claim === '1' ? 'Claim saved. It’s on your Claims page, where you can change the order.' : 'Added to your bench.')
      .then(() => { APP.closeDialog(); st.plist = null; if (APP.route().name === 'players') APP.render(); }).catch(() => {});
  };
})();
