/*
 * The app, part 5: Players. Search by name or position, see who's available, and add a free agent or put in a
 * waiver claim (choosing who to drop when your roster is full, and a bid if the league uses bidding).
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;
  const st = APP.state;

  APP.views.players = () => {
    const f = st.pf || (st.pf = { pos: '', q: '', show: 'available' }), esc = U.esc;
    const list = st.plist;
    if (!list && !st.ploading) APP.actions.playersLoad();
    const chips = [['', 'All']].concat(S.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button class="chip" type="button" aria-pressed="' + (f.pos === c[0]) + '" data-act="pfPos" data-v="' + c[0] + '">' + esc(c[1]) + '</button>').join('');
    const rows = (list || []).map(p => {
      const owner = p.status !== 'free' && p.status !== 'waivers' ? APP.team(p.status).name : '';
      const status = APP.onEspn() ? '<span class="small muted">' + esc(owner || (p.status === 'waivers' ? 'Waivers' : 'Free agent')) + '</span>' : p.status === 'free' ? '<button class="btn sm gold" data-act="addStart" data-id="' + p.id + '">Add</button>' :
        p.status === 'waivers' ? '<button class="btn sm" data-act="addStart" data-id="' + p.id + '">Claim</button>' : '<span class="small muted">' + esc(owner) + '</span>';
      const g = p.game ? (p.game.home ? 'vs ' : '@') + p.game.opp + ' ' + U.when(p.game.at) : 'Bye';
      return '<div class="item two"><div class="tap" data-act="pcard" data-id="' + p.id + '" style="cursor:pointer;min-width:0"><div class="tn">' + esc(p.n) + APP.injTag(p.inj) + '</div>' +
        '<div class="t2">' + esc(APP.pos(p.pos) + ', ' + p.tm + ', ' + g) + '</div><div class="t3">Projected ' + APP.pts(p.proj) + ', ' + p.own + '% rostered' + (p.status === 'waivers' && p.until ? ', on waivers until ' + esc(U.when(p.until)) : '') + '</div></div>' + status + '</div>';
    }).join('');
    return '<h1>Players</h1><p class="lede">' + (APP.onEspn() ? 'Who’s available and who has whom' : 'Free agents can be added right away. Players on waivers need a claim') + '</p>' + (APP.onEspn() ? APP.espnNote('add and drop players') : '') +
      '<form data-form="psearch" class="search"><input class="input" name="q" type="search" placeholder="Search by name" aria-label="Search by name" value="' + esc(f.q) + '" autocomplete="off" enterkeyhint="search"></form>' +
      '<div class="chips">' + chips + '</div><div class="seg"><button type="button" aria-pressed="' + (f.show === 'available') + '" data-act="pfShow" data-v="available">Available</button><button type="button" aria-pressed="' + (f.show === 'all') + '" data-act="pfShow" data-v="all">Everyone</button></div>' +
      (st.ploading ? '<div class="loading"><span class="spin"></span>Looking up players…</div>' : '<div class="card list">' + (rows || '<div class="item two"><div class="faint">No players found.</div><div></div></div>') + '</div>');
  };
  APP.actions.playersLoad = () => {
    st.ploading = true;
    APP.api('players', st.pf).then(r => { st.plist = r.players; st.extraPlayers = Object.assign(st.extraPlayers || {}, U.byKey(r.players, 'id')); }).catch(e => APP.toast(e.message)).then(() => { st.ploading = false; if (APP.route().name === 'players') APP.render(); });
  };
  APP.actions.pfPos = (el) => { st.pf.pos = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.actions.pfShow = (el) => { st.pf.show = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.forms.psearch = (f) => { st.pf.q = f.q.value.trim(); st.plist = null; APP.render(); };
  APP.actions.pcard = (el) => APP.actions.card(el);

  // Adding a player: choose who to drop if the roster is full, a bid if the league bids, then confirm in plain words
  APP.actions.addStart = (el) => {
    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam(), b = APP.state.boot, s = APP.settings();
    if (!team) return APP.toast('You need a team first.');
    const roster = (b.rosters[team] || []).filter(e => e.slot !== 'IR');
    const full = roster.length >= S.rosterSize(s);
    const claim = p.status === 'waivers';
    const dropList = roster.map(e => Object.assign({ id: Number(e.id) }, APP.player(e.id))).filter(x => !APP.lockedPlayer(x));
    APP.dialog((claim ? 'Claim ' : 'Add ') + p.n,
      '<form data-form="addGo"><input type="hidden" name="add" value="' + id + '"><input type="hidden" name="claim" value="' + (claim ? 1 : 0) + '">' +
      (claim ? '<p class="muted">' + U.esc(p.n) + ' is on waivers until ' + U.esc(U.when(p.until, { date: true })) + '. If more than one team claims him, ' + ({ faab: 'the highest bid wins', rolling: 'the team highest in the waiver order gets him', reverse: 'the team highest in this week’s waiver order gets him' }[s.waivers.type]) + '.</p>' : '') +
      '<label class="field"><span>' + (full ? 'Who do you want to drop?' : 'Drop someone? (optional)') + '</span><select class="input" name="drop"' + (full ? ' required' : '') + '>' + (full ? '<option value="">Pick a player</option>' : '<option value="">Nobody</option>') +
      dropList.map(x => '<option value="' + x.id + '">' + U.esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select>' + (full ? '<small>Your roster is full, so someone has to go.</small>' : '') + '</label>' +
      (claim && b.faab ? '<label class="field"><span>Your bid</span><input class="input" name="bid" type="number" inputmode="numeric" min="' + (s.waivers.zeroBids ? 0 : 1) + '" max="' + b.faab[team] + '" value="' + (s.waivers.zeroBids ? 0 : 1) + '"><small>You have ' + U.money(b.faab[team]) + ' left.</small></label>' : '') +
      '<button class="btn gold block" type="submit">' + (claim ? 'Put In My Claim' : 'Add ' + U.esc(p.n)) + '</button></form>');
  };
  APP.forms.addGo = (f) => {
    const d = APP.formData(f), team = APP.myTeam(), btn = f.querySelector('button[type=submit]');
    const body = { team, add: Number(d.add), drop: d.drop ? Number(d.drop) : null, bid: d.bid };
    APP.run(btn, d.claim === '1' ? 'claim' : 'add', body, d.claim === '1' ? 'Claim saved. You’ll find out when waivers run.' : 'Added. He’s on your bench.')
      .then(() => { APP.closeDialog(); st.plist = null; if (APP.route().name === 'players') APP.render(); }).catch(() => {});
  };
})();
