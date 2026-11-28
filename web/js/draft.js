/*
 * The app, part 9: the draft room. Who's on the clock with a countdown, the player list with search, your queue,
 * picks as they happen, the board, auctions (nominate and bid), and the commissioner's controls. While the draft is
 * live the screen checks for new picks every 2 seconds.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, DR = LH.draft;
  const st = APP.state;
  const load = () => APP.api('draft').then(r => { st.draft = r.draft; st.draftSkew = r.now ? r.now - Date.now() : 0; if (APP.route().name === 'draft') APP.render(); }).catch(e => APP.toast(e.message));
  const loadPlayers = () => APP.api('draftPlayers').then(r => { st.dplayers = r.players; st.dranked = r.ranked; if (APP.route().name === 'draft') APP.render(); }).catch(() => {});
  // Poll while the draft page is open and the draft is live; tick the clock every second
  setInterval(() => {
    if (APP.route().name !== 'draft' || document.hidden) return;
    const d = st.draft;
    if (d && (d.status === 'live')) { if (!st._dpoll || Date.now() - st._dpoll > 2000) { st._dpoll = Date.now(); load(); } }
    const c = document.getElementById('dclock'); if (c && d) c.textContent = clock(d);
  }, 1000);
  const clock = (d) => {
    const end = d.type === 'auction' ? (d.auction || {}).deadline : d.deadline;
    if (!end) return d.status === 'live' ? 'No clock' : '';
    const left = Math.max(0, Math.round((end - (Date.now() + (st.draftSkew || 0))) / 1000));
    return Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
  };

  APP.views.draft = (tab) => {
    if (APP.onEspn()) return APP.title('Draft') + APP.espnNote('the draft happens');
    if (st.draft === undefined) { load(); return APP.title('Draft') + '<div class="loading"><span class="spin"></span></div>'; }
    if (!st.dplayers) loadPlayers();
    const d = st.draft, s = APP.settings(), team = APP.myTeam(), commish = APP.isCommish();
    if (!d) return APP.title('Draft') + '<div class="card form">' + (s.draft.when ? 'The draft is ' + U.esc(U.when(s.draft.when, { date: true })) + '. ' : '') + 'The draft room opens once the commissioner sets it up.' + (commish ? '<div class="btns"><button class="btn gold" data-act="draftSetup">Set Up the Draft</button></div>' : '') + '</div>';
    const info = (id) => (st.dplayers || []).filter(p => p.id === Number(id))[0] || APP.player(id);
    const over = d.status === 'done';
    if (over && (!tab || tab === 'queue')) tab = 'picks';
    const taken = DR.taken(d), cur = DR.current(d), mine = cur && cur.team === team;
    const status = { setup: 'Ready to Start', live: 'Live', paused: 'Paused', done: 'Done' }[d.status];
    let top = '<div class="card form"><div class="kind">' + status + ', ' + ({ snake: 'Snake', linear: 'Same Order Every Round', '3rr': 'Snake With a Third-Round Flip', auction: 'Auction' }[d.type]) + '</div>';
    if (d.type === 'auction') {
      const a = d.auction || {};
      top += a.player ? '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div><b class="big">' + U.esc(info(a.player).n) + '</b><div class="muted">High bid ' + U.money(a.bid) + ' by ' + U.esc(APP.team(a.bidder).name) + '</div></div><div class="clock" id="dclock">' + clock(d) + '</div></div>' +
        (team && d.status === 'live' ? '<div class="btns">' + [1, 5, 10].map(n => '<button class="btn" data-act="dBid" data-v="' + (a.bid + n) + '">' + U.money(a.bid + n) + '</button>').join('') + '<button class="btn" data-act="dBidAsk">Other Amount</button></div><p class="muted small">You can bid up to ' + U.money(DR.maxBid(d, team)) + '.</p>' : '') :
        '<p>' + (d.status === 'live' ? U.esc(APP.team(DR.nominator(d)).name) + ' nominates next.' : '') + '</p>';
    } else if (cur) {
      top += '<div style="display:flex;justify-content:space-between;gap:10px;align-items:center"><div>' + (mine ? '<b class="big" style="color:var(--brand-text)">You’re on the clock!</b>' : '<b class="big">' + U.esc(APP.team(cur.team).name) + '</b><div class="muted">is on the clock</div>') +
        '<div class="muted">Round ' + cur.round + ', pick ' + cur.slot + '</div></div>' + (d.status === 'live' ? '<div class="clock" id="dclock">' + clock(d) + '</div>' : '') + '</div>';
    } else top += '<p>Every pick has been made. Rosters are set.</p>';
    top += '</div>';
    const ctl = commish && !over ? '<div class="btns">' + (d.status === 'setup' || d.status === 'paused' ? '<button class="btn gold" data-act="dCtl" data-v="' + (d.status === 'setup' ? 'start' : 'resume') + '">' + (d.status === 'setup' ? 'Start the Draft' : 'Resume') + '</button>' : '') +
      (d.status === 'live' ? '<button class="btn" data-act="dCtl" data-v="pause">Pause</button>' : '') + (d.picks.some(p => !p.keeper) ? '<button class="btn" data-act="dCtl" data-v="undo">Undo the Last Pick</button>' : '') +
      (d.status !== 'live' ? '<button class="btn" data-act="draftSetup">Change the Setup</button>' : '') + '</div>' : '';
    const seg = '<div class="segs"><div class="seg">' + (over ? [['picks', 'Picks'], ['board', 'Board']] : [['', 'Players'], ['queue', 'My Queue'], ['picks', 'Picks'], ['board', 'Board']]).map(t => '<button data-go="#draft' + (t[0] ? '/' + t[0] : '') + '" aria-pressed="' + ((tab || '') === t[0]) + '">' + t[1] + '</button>').join('') + '</div></div>';
    let body = '';
    if (!tab) {
      const f = st.dfilter || (st.dfilter = { q: '', pos: '' });
      const list = (st.dplayers || []).filter(p => !taken[p.id] && (!f.pos || p.pos === f.pos) && (!f.q || p.n.toLowerCase().indexOf(f.q.toLowerCase()) > -1)).slice(0, 80);
      const canPick = d.status === 'live' && (mine || (commish && s.draft.style === 'offline')) && d.type !== 'auction';
      const canNom = d.status === 'live' && d.type === 'auction' && !d.auction.player && (DR.nominator(d) === team || commish);
      body = '<form data-form="dsearch" class="field"><input class="input" name="q" placeholder="Search players" value="' + U.esc(f.q) + '"></form><div class="chips">' + [['', 'All']].concat(LH.settings.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button class="chip" data-act="dPos" data-v="' + c[0] + '" aria-pressed="' + (f.pos === c[0]) + '">' + U.esc(c[1]) + '</button>').join('') + '</div>' +
        '<div class="rows">' + list.map(p => '<div class="row"><div class="grow"><div class="name">' + U.esc(p.n) + '</div><div class="sub">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.bye ? ', bye week ' + p.bye : '')) + '</div></div>' +
          (canPick ? '<button class="btn sm gold" data-act="dPick" data-id="' + p.id + '">Draft</button>' : canNom ? '<button class="btn sm gold" data-act="dNom" data-id="' + p.id + '">Nominate</button>' : '') +
          (team ? '<button class="btn sm" data-act="dQueue" data-id="' + p.id + '">Queue</button>' : '') + '</div>').join('') + '</div>';
    } else if (tab === 'queue') {
      const q = (d.queues || {})[team] || [];
      body = '<p class="sub" style="margin:0 0 8px">If your clock runs out, the app picks the first player here who’s still available.</p><div class="rows">' + (q.filter(id => !taken[id]).map((id, i) => '<div class="row"><b style="width:22px">' + (i + 1) + '</b><div class="grow"><div class="name">' + U.esc(info(id).n) + '</div><div class="sub">' + U.esc(APP.pos(info(id).pos) + ', ' + info(id).tm) + '</div></div><button class="btn sm" data-act="dUnqueue" data-id="' + id + '">Remove</button></div>').join('') || '<div class="row muted">Nobody in your queue yet. Tap Queue next to a player.</div>') + '</div>';
    } else if (tab === 'picks') {
      body = '<div class="rows">' + d.picks.filter(p => p.player).slice().reverse().map(p => '<div class="row"><span class="slot">' + p.round + '.' + (p.n % d.order.length + 1) + '</span><div class="grow"><div class="name">' + U.esc(info(p.player).n) + (p.keeper ? ' <span class="tag info">Keeper</span>' : '') + (p.auto ? ' <span class="tag info">Auto</span>' : '') + '</div><div class="sub">' + U.esc(APP.team(p.team).name) + (p.price ? ', ' + U.money(p.price) : '') + '</div></div></div>').join('') + '</div>';
    } else if (tab === 'board') {
      const cols = d.order.length;
      let grid = '<div class="board" style="grid-template-columns:repeat(' + cols + ',minmax(110px,1fr))">' + d.order.map(t => '<div class="cell hd">' + U.esc(APP.team(t).name) + '</div>').join('');
      for (let r = 1; r <= d.rounds; r++) d.order.forEach(t => { const p = d.picks.filter(x => x.team === t && x.round === r)[0]; const now = cur && cur.team === t && cur.round === r; grid += '<div class="cell' + (now ? ' now' : '') + '">' + (p && p.player ? '<b>' + U.esc(APP.short(info(p.player).n, info(p.player).pos)) + '</b><br><span class="muted">' + U.esc(APP.pos(info(p.player).pos)) + '</span>' : '<span class="muted">' + r + '</span>') + '</div>'; });
      body = '<div class="scroll">' + grid + '</div></div>';
    }
    return APP.title('Draft') + top + ctl + seg + body;
  };
  APP.forms.dsearch = (f) => { st.dfilter.q = f.q.value.trim(); APP.render(); };
  APP.actions.dPos = (el) => { st.dfilter.pos = el.getAttribute('data-v'); APP.render(); };
  const act = (a, body, ok) => APP.api(a, body).then(r => { if (r.draft) st.draft = r.draft; if (ok) APP.toast(ok); APP.render(); }).catch(e => APP.toast(e.message));
  APP.actions.dPick = (el) => { const id = Number(el.getAttribute('data-id')), p = (st.dplayers || []).filter(x => x.id === id)[0], cur = DR.current(st.draft);
    APP.confirm('Draft ' + p.n + '?', 'For ' + U.esc(APP.team(cur.team).name) + ', round ' + cur.round + '.', 'Draft Him').then(y => { if (y) act('draftPick', { team: cur.team, player: id, asCommish: cur.team !== APP.myTeam() }, 'Drafted ' + p.n + '.'); }); };
  APP.actions.dQueue = (el) => { const team = APP.myTeam(), q = ((st.draft.queues || {})[team] || []).slice(); const id = Number(el.getAttribute('data-id')); if (q.indexOf(id) < 0) q.push(id); act('draftQueue', { team, ids: q }, 'Added to your queue.'); };
  APP.actions.dUnqueue = (el) => { const team = APP.myTeam(); act('draftQueue', { team, ids: ((st.draft.queues || {})[team] || []).filter(x => x !== Number(el.getAttribute('data-id'))) }); };
  APP.actions.dNom = (el) => { const id = Number(el.getAttribute('data-id')); const amt = prompt('Starting bid (dollars):', '1'); if (amt) act('draftNominate', { team: APP.myTeam(), player: id, bid: Number(amt), asCommish: DR.nominator(st.draft) !== APP.myTeam() }); };
  APP.actions.dBid = (el) => act('draftBid', { team: APP.myTeam(), amount: Number(el.getAttribute('data-v')) });
  APP.actions.dBidAsk = () => { const amt = prompt('Your bid (dollars):', String((st.draft.auction.bid || 0) + 1)); if (amt) act('draftBid', { team: APP.myTeam(), amount: Number(amt) }); };
  APP.actions.dCtl = (el) => act('draftControl', { action: el.getAttribute('data-v') }, { start: 'The draft has started.', pause: 'Paused.', resume: 'Back on.', undo: 'The last pick was undone.' }[el.getAttribute('data-v')]);
  // Setting up: the order (drag-free: move teams up), then start
  APP.actions.draftSetup = () => {
    const b = APP.state.boot, order = (st.draft && st.draft.order) || b.teams.map(t => t.id);
    st.dorder = order.slice();
    const draw = () => APP.dialog('Set Up the Draft', '<p class="muted">The pick order for round 1. Use the arrows to move a team up. The draft type, clock, and keepers are in Commissioner Tools, Draft & Keepers.</p><div class="rows">' +
      st.dorder.map((t, i) => '<div class="row"><b style="width:22px">' + (i + 1) + '</b><div class="grow">' + U.esc(APP.team(t).name) + '</div>' + (i ? '<button class="iconbtn" data-act="dOrderUp" data-i="' + i + '" aria-label="Move up">' + APP.icon('up') + '</button>' : '') + '</div>').join('') +
      '</div><div class="btns"><button class="btn" data-act="dShuffle">Shuffle</button><button class="btn gold" data-act="dSave">Save the Order</button></div>', { noFocus: true });
    APP.actions.dOrderUp = (el) => { const i = Number(el.getAttribute('data-i')); st.dorder.splice(i - 1, 0, st.dorder.splice(i, 1)[0]); draw(); };
    APP.actions.dShuffle = () => { st.dorder = U.shuffle(st.dorder); draw(); };
    APP.actions.dSave = () => { APP.closeDialog(); act('draftSetup', { order: st.dorder }, 'The draft is set up.'); };
    draw();
  };
})();
