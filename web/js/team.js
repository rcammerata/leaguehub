/*
 * The app, part 4: My Team. The lineup (tap a player, then tap where he should go), "Set my best lineup", automatic
 * lineups, dropping a player, and your waiver claims in the order you want them.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;

  const rosterRows = (team) => {
    const b = APP.state.boot, sc = (b.scores || {})[team] || { starters: [], bench: [] };
    const byId = {}; sc.starters.concat(sc.bench).forEach(p => { if (p && p.id) byId[p.id] = p; });
    return (b.rosters[team] || []).map(e => Object.assign({ slot: e.slot }, APP.player(e.id), byId[e.id] || {}, { id: Number(e.id), slot: e.slot }));
  };
  const locked = (p) => {
    const b = APP.state.boot, s = APP.settings(), g = ((b.nfl || {}).games || {})[p.tm];
    if (s.lineup.lock === 'week') { const c = (b.week.cal || {})[b.week.current]; return !!c && Date.now() >= c.first; }
    return !!g && Date.now() >= g.at && b.week.shown === b.week.current;
  };
  APP.lockedPlayer = locked;

  APP.views.team = (pick) => {
    const b = APP.state.boot, me = APP.state.me, s = APP.settings(), esc = U.esc;
    if (pick) APP.save('team', pick);
    const team = APP.myTeam();
    if (!team) return APP.title('My Team') + '<div class="card empty"><p><b>You don’t have a team in this league yet.</b></p><p class="sub">Ask the commissioner to add you to one.</p></div>';
    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);
    const switcher = mine.length > 1 ? '<label class="field" style="margin:14px 0 0;max-width:340px"><span>Showing</span><select class="input" data-change="pickTeam">' + mine.map(id => '<option value="' + id + '"' + (id === team ? ' selected' : '') + '>' + esc(APP.team(id).name) + '</option>').join('') + '</select></label>' : '';
    const roster = rosterRows(team), sel = APP.state.moving;
    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));
    const byId = U.byKey(roster, 'id');
    const bestBall = b.week.bestBall && b.week.shown === b.week.current, espn = APP.onEspn();
    const row = (p, slotKey) => {
      if (!p) return '<div class="item' + (sel ? ' tap target' : '') + '"' + (sel ? ' data-act="moveTo" data-slot="' + slotKey + '"' : '') + '><span class="slot">' + esc(APP.slot(slotKey)) + '</span><div class="faint">' + (sel ? 'Tap to move here' : 'Empty') + '</div><div></div></div>';
      const lk = locked(p), isSel = sel === p.id, g = APP.nflGame(p.tm);
      const target = sel && sel !== p.id && !lk && byId[sel] && LH.lineup.fits(byId[sel].pos, p.slot) && LH.lineup.fits(p.pos, byId[sel].slot);
      const stats = p.started ? APP.statLine(p.pos, p.sa) : '';
      return '<div class="item tap' + (isSel ? ' sel' : target ? ' target' : '') + '"' + (espn ? ' data-act="card"' : ' data-act="' + (sel ? (isSel ? 'moveCancel' : 'moveTo') : 'moveStart') + '"') + ' data-id="' + p.id + '" data-slot="' + p.slot + '">' +
        '<span class="slot">' + esc(APP.slot(slotKey || p.slot)) + '</span><div><div class="tn">' + esc(p.n) + APP.injTag(p.inj) + (lk ? APP.icon('lock', 'lock') : '') + '</div>' +
        '<div class="t2">' + esc([APP.pos(p.pos), p.tm || 'FA'].join(', ')) + (g ? ', ' + APP.gameLine(g) : '') + '</div>' + (stats ? '<div class="t3">' + stats + '</div>' : '') + '</div>' +
        '<div class="val"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + APP.projLine(p) + '</small></div></div>';
    };
    const st = starters.map(x => row(x.id ? byId[x.id] : null, x.slot)).join('');
    const bench = roster.filter(p => p.slot === 'BN').map(p => row(p, 'BN')).join('');
    const irList = roster.filter(p => p.slot === 'IR');
    const ir = irList.map(p => row(p, 'IR')).join('') + (s.roster.slots.IR > irList.length && sel ? row(null, 'IR') : '');
    const auto = (me.auto || {})[team], claims = (me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank);
    const sc = (b.scores || {})[team] || {}, prio = (b.order || []).indexOf(team) + 1, r = (b.standings || []).filter(x => x.id === team)[0];
    const t = APP.team(team);
    const info = [t.manager, r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ', ' + APP.ordinal(r.rank) : ''].filter(Boolean).join(', ');
    return '<div class="tw th">' + APP.logo(team, 'md') + '<div><h1>' + esc(t.name) + '</h1>' + (info ? '<p class="lede" style="margin:2px 0 0">' + esc(info) + '</p>' : '') + '</div></div>' + switcher +
      '<div class="tiles" style="margin-top:12px">' + (b.week.shown ? '<div class="tile"><b>' + APP.pts(sc.actual) + '</b><small>Week ' + b.week.shown + ' Points</small></div><div class="tile"><b>' + APP.pts(sc.proj) + '</b><small>Projected</small></div>' : '') +
      (b.faab ? '<div class="tile"><b>' + U.money(b.faab[team]) + '</b><small>Bidding Budget Left</small></div>' : '<div class="tile"><b>' + (prio || '–') + '</b><small>Waiver Priority</small></div>') + '</div>' +
      (espn ? APP.espnNote('set your lineup') : bestBall ? '<div class="notice">Your bench counts this week, so there’s no lineup to set: your best possible lineup is what counts.</div>' :
        '<div class="notice">' + (sel ? 'Now tap where <b>' + esc((byId[sel] || {}).n) + '</b> should go (or tap him again to cancel).' : 'To change your lineup, tap a player, then tap where he should go. A ' + APP.icon('lock', 'lock') + ' means his game has started.') + '</div>' +
        '<div class="btns"><button class="btn gold" data-act="bestLineup">Set My Best Lineup</button>' + (s.lineup.autoAllowed ? '<label class="check" style="margin:0;align-items:center"><input type="checkbox" data-change="autoLineup"' + (auto ? ' checked' : '') + '><span>Set my lineup automatically before every game</span></label>' : '') + '</div>') +
      APP.section('Starters') + '<div class="card list">' + st + '</div>' + APP.section('Bench') + '<div class="card list">' + (bench || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + (sel ? row(null, 'BN') : '') + '</div>' +
      (s.roster.slots.IR ? APP.section('IR') + '<div class="card list">' + (ir || '<div class="item two"><div class="faint">Nobody on IR.</div><div></div></div>') + '</div>' : '') +
      (espn ? '' : '<div class="btns" style="margin-top:12px"><button class="btn" data-go="#players">Add a Player</button><button class="btn" data-act="dropPick">Drop a Player</button><button class="btn" data-go="#trades">Trades</button></div>') +
      (claims.length ? APP.section('My Waiver Claims', 'Tried in this order') + '<div class="card list">' + claims.map((c, i) => '<div class="item"><span class="slot">' + (i + 1) + '</span><div><div class="tn">Add ' + esc(APP.player(c.add).n) + '</div><div class="t2">' + (c.drop ? 'Drop ' + esc(APP.player(c.drop).n) : 'No drop') + (b.faab ? ', bid ' + U.money(c.bid) : '') + '</div></div>' +
        '<div class="btns" style="margin:0">' + (i ? '<button class="iconbtn" data-act="claimUp" data-id="' + c.id + '" aria-label="Move up">' + APP.icon('up') + '</button>' : '') + '<button class="btn sm" data-act="claimCancel" data-id="' + c.id + '">Cancel</button></div></div>').join('') + '</div>' : '');
  };
  APP.actions.pickTeam = (el) => { APP.save('team', el.value); APP.render(); };
  APP.actions.moveStart = (el) => { const id = Number(el.getAttribute('data-id')); const p = rosterRows(APP.myTeam()).filter(x => x.id === id)[0]; if (p && locked(p)) { APP.toast(p.n + '’s game has started, so he stays put until next week.'); return; } APP.state.moving = id; APP.render(); };
  APP.actions.moveCancel = () => { APP.state.moving = null; APP.render(); };
  // Moves the picked player to a spot (swapping with whoever is there, if he fits the picked player's old spot)
  APP.actions.moveTo = (el) => {
    const team = APP.myTeam(), roster = rosterRows(team), s = APP.settings();
    const mover = roster.filter(p => p.id === APP.state.moving)[0];
    if (!mover) return APP.actions.moveCancel();
    const toSlot = el.getAttribute('data-slot'), other = el.getAttribute('data-id') ? roster.filter(p => p.id === Number(el.getAttribute('data-id')))[0] : null;
    if (!LH.lineup.fits(mover.pos, toSlot)) { APP.toast(mover.n + ' can’t play ' + APP.slot(toSlot) + '.'); return; }
    if (other && locked(other)) { APP.toast(other.n + '’s game has started, so he stays put.'); return; }
    if (other && !LH.lineup.fits(other.pos, mover.slot)) { APP.toast(other.n + ' can’t play ' + APP.slot(mover.slot) + ', so they can’t swap.'); return; }
    const next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? toSlot : (other && p.id === other.id ? mover.slot : p.slot) }));
    APP.state.moving = null;
    APP.run(null, 'lineup', { team, roster: next }, 'Lineup saved.').catch(() => APP.render());
  };
  APP.actions.bestLineup = (el) => APP.run(el, 'bestLineup', { team: APP.myTeam() }, 'Your best lineup is set.');
  APP.actions.autoLineup = (el) => APP.run(null, 'autoLineup', { team: APP.myTeam(), on: el.checked }, el.checked ? 'Your lineup will be set automatically before every game.' : 'Automatic lineups are off.');
  APP.actions.claimCancel = (el) => APP.run(el, 'cancelClaim', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Claim canceled.');
  APP.actions.claimUp = (el) => {
    const team = APP.myTeam(), ids = (APP.state.me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank).map(c => c.id);
    const i = ids.indexOf(el.getAttribute('data-id')); if (i < 1) return;
    ids.splice(i - 1, 0, ids.splice(i, 1)[0]);
    APP.run(el, 'rankClaims', { team, ids }, 'Order saved.');
  };
  APP.actions.dropPick = () => {
    const team = APP.myTeam(), roster = rosterRows(team).filter(p => !locked(p));
    APP.dialog('Drop a Player', '<p class="muted">He goes on waivers. Players whose game has started this week can’t be dropped until next week.</p><div class="card list">' +
      roster.map(p => '<button class="item two" type="button" data-act="dropOne" data-id="' + p.id + '"><div><div class="tn">' + U.esc(p.n) + '</div><div class="t2">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</div></div>' + APP.icon('chev', 'go') + '</button>').join('') + '</div>');
  };
  APP.actions.dropOne = (el) => {
    const id = Number(el.getAttribute('data-id')), p = APP.player(id);
    APP.confirm('Drop ' + p.n + '?', p.n + ' will go on waivers, and another team can pick him up.', 'Drop Him', true)
      .then(yes => { if (yes) APP.run(null, 'drop', { team: APP.myTeam(), drop: id }, p.n + ' was dropped.'); });
  };
})();
