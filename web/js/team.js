/*
 * The app, part 4: My Team. Your score and projection at the top, then each starter, the bench, and IR: the spot
 * (tap it to change your lineup: a sheet shows every move that spot can make), the player's picture, his name with
 * his NFL team's logo, his game, his stats, and his points over his projection (tap the player for his card).
 * "Set Best Lineup", automatic lineups, the kicker and defense bye-week swap, and links to your claims.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;

  // My Team's week picker: the week on This Week by default; a finished week shows its final lineup, a later week
  // the lineup you've set for it (it becomes your lineup when that week begins)
  const nowWeek = () => { const b = APP.state.realBoot || APP.state.boot; return b.week.shown || b.week.current || 0; };
  const planning = () => { const w = APP.state.teamWk; return w && w > nowWeek() && !APP.onEspn() ? w : 0; };
  const planData = (team) => { const w = planning(); return w ? APP.weekData(w, team) : null; };
  const rosterRows = (team) => {
    const b = APP.state.boot, w = planning();
    if (w) {
      // a later week: everyone on the team now, in the spot set for that week (anyone added since: the bench)
      const d = planData(team) || {}, plan = d.plan ? U.byKey(d.plan, 'id') : null;
      return (b.rosters[team] || []).map(e => Object.assign({}, APP.player(e.id), { id: Number(e.id), slot: plan ? (plan[e.id] ? plan[e.id].slot : e.slot === 'IR' ? 'IR' : 'BN') : e.slot }));
    }
    const sc = (b.scores || {})[team] || { starters: [], bench: [] };
    const byId = {}; sc.starters.concat(sc.bench).forEach(p => { if (p && p.id) byId[p.id] = p; });
    return (b.rosters[team] || []).map(e => Object.assign({ slot: e.slot }, APP.player(e.id), byId[e.id] || {}, { id: Number(e.id), slot: e.slot }));
  };
  APP.rosterRows = rosterRows;
  const locked = (p) => {
    if (planning()) return false;
    const b = APP.state.boot, s = APP.settings(), g = ((b.nfl || {}).games || {})[p.tm];
    if (s.lineup.lock === 'week') { const c = (b.week.cal || {})[b.week.current]; return !!c && Date.now() >= c.first; }
    return !!g && Date.now() >= g.at && b.week.shown === b.week.current;
  };
  APP.lockedPlayer = locked;
  // Why a player can't move, in plain words: his game is over, or it has started
  const lockWhy = (p) => {
    const g = APP.nflGame(p.tm), s = APP.settings();
    if (s.lineup.lock === 'week') return 'Lineups locked when this week’s first game started, so ' + p.n + ' stays in place until next week.';
    return g && g !== 'BYE' && g.s === 'post' ? p.n + '’s game is over, so they stay in place until next week.' : p.n + '’s game has started, so they stay in place until next week.';
  };
  const slotName = (k) => k === 'BN' ? 'BE' : APP.slot(k);
  // One roster row: the spot (a button), the picture, the name with the NFL logo and injury tag, the game, the stats,
  // and the points over the projection
  const row = (p, slotKey, opts) => {
    opts = opts || {};
    const k = slotKey || (p && p.slot), espn = APP.onEspn() || opts.ro;
    const pill = (lk) => espn ? '<span class="spot">' + esc(slotName(k)) + '</span>'
      : '<button type="button" class="spot' + (lk ? ' lk' : '') + (opts.on ? ' on' : '') + '" data-act="' + (opts.act || 'spotTap') + '" data-slot="' + esc(k) + '"' + (p ? ' data-id="' + p.id + '"' : '') + ' aria-label="' + esc(slotName(k)) + (p ? ': change ' + esc(p.n) + '’s spot' : ': fill this spot') + '">' + (lk ? APP.icon('lock', 'lock') : '') + esc(slotName(k)) + '</button>';
    if (!p) return '<div class="rrow empty">' + pill(false) + '<span class="phc"></span><div class="who"><div class="tn faint">Empty</div><div class="t2">' + (k === 'BN' ? 'An open bench spot' : 'Nobody in this spot') + '</div><div class="t3">–</div></div><div class="val"><b>–</b><small>&nbsp;</small></div></div>';
    const lk = locked(p), g = APP.nflGame(p.tm), stats = p.started ? APP.statLine(p.pos, p.sa) : '';
    return '<div class="rrow' + (opts.dim ? ' dim' : '') + '">' + pill(lk) +
      '<div class="rtap" data-act="' + (opts.pick ? 'sheetPick' : 'card') + '" data-id="' + p.id + '"' + (opts.pick ? ' data-slot="' + esc(k) + '"' : '') + ' role="button" tabindex="0" aria-label="' + esc(p.n) + (opts.pick ? ': move here' : ': player details') + '">' + APP.photo(p) +
      '<div class="who"><div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
      '<div class="t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '">' + (APP.gameLine(g) || '–') + '</div><div class="t3">' + (opts.why ? esc(opts.why) : stats || '–') + '</div></div>' +
      '<div class="val"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + (planning() && !opts.other ? '&nbsp;' : APP.ptrend(p, true) + APP.projPts(APP.projNum(p), p.started ? p.a : null)) + '</small></div></div></div>';
  };
  // (another team's page shows its players the same way, to look at only)
  APP.rosterRow = (p, slotKey) => row(p, slotKey, { ro: true, other: true });
  // The picker: grey for a finished week, the league's color for this week, green for a week ahead
  const weekPicker = (cur, w) => {
    const b = APP.state.realBoot || APP.state.boot, s = APP.settings(), first = s.schedule.startWeek || 1, last = S.lastWeek(s), done = b.results || {};
    const opts = [], label = (x) => 'Week ' + x + (x < cur ? ' (Final)' : x === cur ? '' : ' (Upcoming)');
    for (let x = first; x <= last; x++) {
      if (x < cur && done[x] == null) continue;
      if (x > cur && (APP.onEspn() || b.week.current == null)) continue;
      opts.push('<option value="' + x + '"' + (x === w ? ' selected' : '') + '>' + label(x) + '</option>');
    }
    if (opts.length < 2) return '';
    // (the week shows in the pill; the list itself opens over it, so the pill is only as wide as its words)
    return '<label class="wkpick ' + (w < cur ? 'past' : w > cur ? 'next' : 'now') + '"><span class="wkv" aria-hidden="true">' + label(w) + '</span><select data-change="teamWeek" aria-label="Week">' + opts.join('') + '</select></label>';
  };
  APP.actions.teamWeek = (el) => { const w = Number(el.value); APP.state.teamWk = w === nowWeek() ? 0 : w; APP.render(); };
  // (My Team's own headings, tsh: Starters, Bench, and IR, their icons as tall as the week picker beside Starters)
  const tsec = (h, note) => APP.section(h, note).replace('<div class="sh">', '<div class="sh tsh">');
  const startersHead = (note, picker) => picker ? '<div class="sh shx tsh"><div><h2>Starters</h2>' + (note ? '<p class="lede">' + esc(note) + '</p>' : '') + '</div>' + picker + '</div>' : tsec('Starters', note);
  // A finished week: the lineup and points as the week ended (nothing to change)
  const pastWeek = (team, w, picker) => {
    const d = APP.weekData(w);
    if (!d) return startersHead('', picker) + '<div class="loading"><span class="spin"></span>Loading the week…</div>';
    if (d.error) return startersHead('', picker) + '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    return APP.withWeek(d, () => {
      const sc = (d.scores || {})[team] || { starters: [], bench: [] };
      if (sc.noPlayers) return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class="card empty"><p class="sub">Only the final score is kept for this week.</p></div>';
      const st = sc.starters.map(p => row(p && p.id ? p : null, p.slot, { ro: true })).join(''), bench = sc.bench.filter(p => p.slot !== 'IR').map(p => row(p, 'BN', { ro: true })).join('');
      return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class="card list rlist">' + (st || '<div class="item two"><div class="faint">No lineup that week.</div><div></div></div>') + '</div>' +
        tsec('Bench') + '<div class="card list rlist">' + (bench || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>';
    });
  };

  // The preseason: last season's team, to look at (and to pick a keeper from), until the draft brings the new one.
  // Nothing moves: no lineup, adds, or drops until then.
  const lastSeasonTeam = (team, switcher) => {
    const b = APP.state.boot, s = APP.settings(), last = (b.preseason || {}).last, t = APP.team(team), roster = rosterRows(team), byId = U.byKey(roster, 'id');
    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));
    const line = (p, k) => !p ? '' : '<div class="rrow pre"><span class="spot">' + esc(slotName(k)) + '</span><div class="rtap" data-act="card" data-id="' + p.id + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details">' + APP.photo(p) +
      '<div class="who"><div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div><div class="t2">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + '</div></div></div></div>';
    const head = '<div class="th th2">' + APP.logo(team, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (t.manager ? '<p class="lede">' + esc(t.manager) + '</p>' : '') + '</div></div>';
    const note = '<div class="notice">' + (last && roster.length ? 'This is your ' + last + ' team. ' : '') + 'Your ' + esc(b.league.season) + ' team comes in once the draft is done. Adds, drops, and lineups open then too.</div>';
    const bench = roster.filter(p => p.slot === 'BN').map(p => line(p, 'BN')).join(''), ir = roster.filter(p => p.slot === 'IR').map(p => line(p, 'IR')).join('');
    const btns = '<div class="btns" style="margin-top:12px"><button class="btn gold" data-go="#draft">Draft Room</button>' + (s.keepers.max ? '<button class="btn" data-go="#keepers" data-from="#team|My Team">Pick Your Keeper</button>' : '') + '</div>';
    if (!roster.length) return head + switcher + note + btns;
    return head + switcher + note + tsec('Starters') + '<div class="card list rlist">' + starters.map(x => line(x.id ? byId[x.id] : null, x.slot)).join('') + '</div>' +
      (bench ? tsec('Bench') + '<div class="card list rlist">' + bench + '</div>' : '') + (ir ? tsec('IR') + '<div class="card list rlist">' + ir + '</div>' : '') + btns;
  };
  APP.views.team = (pick) => {
    const b = APP.state.boot, me = APP.state.me, s = APP.settings();
    if (pick) APP.save('team', pick);
    const team = APP.myTeam();
    if (!team) return APP.title('My Team') + '<div class="card empty"><p><b>You don’t have a team in this league yet.</b></p><p class="sub">Ask the commissioner to add you to one.</p></div>';
    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);
    const switcher = mine.length > 1 ? '<label class="field" style="margin:0 0 12px;max-width:340px"><span>Showing</span><select class="input" data-change="pickTeam">' + mine.map(id => '<option value="' + id + '"' + (id === team ? ' selected' : '') + '>' + esc(APP.team(id).name) + '</option>').join('') + '</select></label>' : '';
    if (b.preseason) return lastSeasonTeam(team, switcher);
    const cur = nowWeek();
    if (APP.state.teamWk && (APP.state.teamWk === cur || (APP.state.teamWk > cur && (APP.onEspn() || b.week.current == null)))) APP.state.teamWk = 0;
    const wSel = APP.state.teamWk || cur, picker = cur ? weekPicker(cur, wSel) : '', plan = planning();
    const roster = rosterRows(team);
    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));
    const byId = U.byKey(roster, 'id');
    const bestBall = b.week.bestBall && b.week.shown === b.week.current, espn = APP.onEspn();
    const sc = (b.scores || {})[team] || {}, prio = (b.order || []).indexOf(team) + 1, r = (b.standings || []).filter(x => x.id === team)[0];
    const t = APP.team(team);
    const info = APP.joinLine([t.manager, r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ', ' + APP.ordinal(r.rank) : '']);
    const claims = ((me || {}).claims || []).filter(c => c.team === team && c.status === 'pending');
    const head = '<div class="th th2">' + APP.logo(team, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (info ? '<p class="lede">' + esc(info) + '</p>' : '') + '</div>' +
      (b.week.shown && wSel === cur ? '<div class="ths"><b>' + APP.pts(sc.actual) + '</b><small>' + (sc.final ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual) + (APP.trend ? APP.trend(sc) : '')) + '</small></div>' : '') + '</div>';
    // Left: claims and waiver priority (small cards). Right: Set Best Lineup, and the switch to set it automatically.
    const claimsCard = '<a class="tile sm" href="#claims"><b>' + claims.length + '</b><small>Pending Claims</small></a>';
    const prioCard = b.faab ? '<div class="tile sm"><b>' + U.money(b.faab[team]) + '</b><small>Bidding Budget</small></div>' : '<a class="tile sm" href="#team" role="button" data-act="waiverOrder" aria-label="Waiver priority' + (prio ? ', ' + prio + ' of ' + b.teams.length : '') + ': see the order"><b>' + (prio ? prio + ' of ' + b.teams.length : '–') + '</b><small>Waiver Priority</small></a>';
    const best = bestBall ? '<span></span>' : '<button class="btn gold tbest" data-act="bestLineup">Set Best Lineup</button>';
    const auto = !bestBall && s.lineup.autoAllowed ? '<label class="tsw"><span>Set Automatically Every Week</span><input type="checkbox" class="sw" data-change="autoLineup"' + ((me.auto || {})[team] ? ' checked' : '') + ' aria-label="Set my best lineup automatically every week"></label>' : '<span></span>';
    // (after the league's last game nothing moves: no lineup buttons, and the spots can't be tapped)
    const over = !!b.closed;
    const tiles = espn || over ? '' : '<div class="tgrid">' + claimsCard + best + prioCard + auto + '</div>';
    if (wSel < cur) return head + switcher + pastWeek(team, wSel, picker);
    if (plan) {
      const d = planData(team);
      if (!d || d.error) return head + switcher + startersHead('', picker) + (d ? '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>' : '<div class="loading"><span class="spin"></span>Loading the week…</div>');
    }
    const ro = over && !plan ? { ro: true } : undefined;
    const st = (plan ? (fn) => APP.withWeek(planData(team), fn) : (fn) => fn())(() => starters.map(x => row(x.id ? byId[x.id] : null, x.slot, ro)).join('') + '\u0000' + roster.filter(p => p.slot === 'BN').map(p => row(p, 'BN', ro)).join('') + '\u0000' + roster.filter(p => p.slot === 'IR').map(p => row(p, 'IR', ro)).join('')).split('\u0000');
    if (plan) return head + switcher + startersHead(S.bestBallWeek(s, plan) ? 'Your bench counts that week' : 'Tap a spot to plan ahead', picker) + '<div class="card list rlist">' + st[0] + '</div>' +
      tsec('Bench') + '<div class="card list rlist">' + (st[1] || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>' +
      (s.roster.slots.IR ? tsec('IR') + '<div class="card list rlist">' + (st[2] || '<div class="item two"><div class="faint">Nobody on IR.</div><div></div></div>') + '</div>' : '');
    const bench = st[1], ir = st[2];
    return head + switcher + tiles +
      (espn ? APP.espnNote('set your lineup') : bestBall ? '<div class="notice sm">Your bench counts this week, so there’s no lineup to set. Players move between starter and bench by their projection, and at the end the best possible lineup counts.</div>' : '') +
      (APP.byeSwapCard ? APP.byeSwapCard(team) : '') +
      startersHead(espn || bestBall || over ? '' : 'Tap a spot to change your lineup', picker) + '<div class="card list rlist">' + st[0] + '</div>' + tsec('Bench') + '<div class="card list rlist">' + (bench || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>' +
      (s.roster.slots.IR ? tsec('IR') + '<div class="card list rlist">' + (ir || '<div class="item two"><div class="faint">Nobody on IR.</div><div></div></div>') + '</div>' : '') +
      (espn ? '' : b.closed ? '<div class="notice" style="margin-top:12px">' + esc(b.closed) + '</div>'
        : '<div class="btns row4" style="margin-top:12px"><button class="btn" data-go="#players" data-from="#team|My Team">Add a Player</button><button class="btn" data-act="dropPick">Drop a Player</button><button class="btn" data-go="#claims">My Claims</button><button class="btn" data-go="#trades" data-from="#team|My Team">Trades</button></div>');
  };
  APP.actions.pickTeam = (el) => { APP.save('team', el.value); APP.render(); };
  // My Team's Waiver Priority: when waivers run next (the league's daily run, Eastern time), then the whole order, first
  // in line first, with this team marked
  APP.actions.waiverOrder = () => {
    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam(), ids = (b.order || []).filter(id => APP.team(id));
    const p = U.et(LH.moves.nextRun(s, Date.now())), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const next = APP.onEspn() ? '' : '<p class="muted" style="margin-top:0">The next waiver run is ' + U.DOW[p.dow] + ', ' + MON[p.m - 1] + ' ' + p.d + ', at ' + hourText(s.waivers.hour) + ' Eastern.</p>';
    APP.dialog('Waiver Order', next + (ids.length
      ? '<div class="card list wo">' + ids.map((id, i) => '<div class="item wo-row' + (id === team ? ' mine' : '') + '"><span class="wo-n">' + (i + 1) + '</span>' + APP.logo(id, 'sm') +
          '<div class="tn">' + esc(APP.team(id).name) + '</div></div>').join('') + '</div>'
      : '<p>The waiver order isn’t set yet.</p>'), { noFocus: true });
  };

  // ---- Edit Lineup: tap a spot, and a sheet shows every move it can make
  // (a later week's sheet shows that week's games)
  APP.actions.spotTap = (el) => { const d = planning() && planData(APP.myTeam()); return d && !d.error ? APP.withWeek(d, () => spotTap(el)) : spotTap(el); };
  const spotTap = (el) => {
    const team = APP.myTeam(), roster = rosterRows(team), s = APP.settings();
    const id = Number(el.getAttribute('data-id')) || 0, slot = el.getAttribute('data-slot'), p = roster.filter(x => x.id === id)[0] || null;
    if (p && locked(p)) return APP.dialog('Edit Lineup', '<div class="card list rlist">' + row(p, p.slot, { on: true, act: 'noop', why: 'Locked' }) + '</div><p class="sheet-why">' + esc(lockWhy(p)) + '</p>', { cls: 'sheet', noFocus: true });
    // Who can take this spot, and where the player here would go: a starter swaps with a starter or a bench player who
    // can play his spot; a bench player swaps into any starting spot he can play (or an empty one), or onto IR
    // (two players in the same kind of spot would change nothing, so that isn't offered; a starter in a spot one of them
    // could fill but the other can't, like an RB in FLEX for a WR/TE, shows greyed out with why)
    const options = [];
    roster.forEach(q => {
      if (p && q.id === p.id) return;
      if (p && q.slot === p.slot) return;
      const ok = p ? LH.lineup.fits(q.pos, p.slot) && (q.slot === 'BN' || q.slot === 'IR' ? true : LH.lineup.fits(p.pos, q.slot)) && !(q.slot === 'IR' && p.slot !== 'BN' && !LH.lineup.fits(p.pos, 'IR'))
        : LH.lineup.fits(q.pos, slot);
      if (!ok && p && LH.lineup.isStarter(p.slot) && LH.lineup.isStarter(q.slot)) {
        const qIn = LH.lineup.fits(q.pos, p.slot), pIn = LH.lineup.fits(p.pos, q.slot);
        if (qIn !== pIn) options.push({ q, lk: false, cant: qIn ? APP.short(p.n, p.pos) + ' can’t play ' + APP.slot(q.slot) : 'Can’t play ' + APP.slot(p.slot) });
        return;
      }
      if (!ok || q.slot === 'IR' && !p) return;
      options.push({ q, lk: locked(q) });
    });
    // a starter can always go to the bench, even a full one (the spot stays open), and a bench player to an empty starting spot
    const starters = LH.lineup.ordered(s, roster.reduce((o, x) => { if (LH.lineup.isStarter(x.slot)) o[x.id] = x.slot; return o; }, {}));
    const emptyStarts = p && p.slot === 'BN' ? starters.filter(x => !x.id && LH.lineup.fits(p.pos, x.slot)) : [];
    const groups = { start: options.filter(o => LH.lineup.isStarter(o.q.slot)), bench: options.filter(o => o.q.slot === 'BN' || o.q.slot === 'IR') };
    const opt = (o) => row(o.q, o.q.slot, { pick: !o.lk && !o.cant, dim: o.lk || !!o.cant, why: o.cant || (o.lk ? (APP.nflGame(o.q.tm) && APP.nflGame(o.q.tm).s === 'post' ? 'Game over, can’t move' : 'Game started, can’t move') : '') });
    const html = '<div class="card list rlist">' + (p ? row(p, p.slot, { on: true, act: 'noop' }) : row(null, slot, { on: true, act: 'noop' })) + '</div>' +
      (groups.start.length || emptyStarts.length ? '<div class="sheet-h">' + (p && p.slot === 'BN' ? 'Start Instead Of' : 'Swap With a Starter') + '</div><div class="card list rlist">' + groups.start.map(opt).join('') + emptyStarts.map(x => '<div class="rrow empty" data-act="sheetPick" data-slot="' + esc(x.slot) + '" role="button" tabindex="0"><span class="spot">' + esc(APP.slot(x.slot)) + '</span><span class="phc"></span><div class="who"><div class="tn">Start at ' + esc(APP.slot(x.slot)) + '</div><div class="t2">That spot is open</div><div class="t3">–</div></div><div class="val"></div></div>').join('') + '</div>' : '') +
      (groups.bench.length || (p && LH.lineup.isStarter(p.slot)) ? '<div class="sheet-h">' + (p ? 'Bench' : 'From the Bench') + '</div><div class="card list rlist">' + groups.bench.map(opt).join('') +
        (p && LH.lineup.isStarter(p.slot) ? '<div class="rrow empty" data-act="sheetPick" data-slot="BN" role="button" tabindex="0"><span class="spot">BE</span><span class="phc"></span><div class="who"><div class="tn">Move to the Bench</div><div class="t2">The spot stays open</div><div class="t3">–</div></div><div class="val"></div></div>' : '') + '</div>' : '') +
      (!options.length && !emptyStarts.length && !(p && LH.lineup.isStarter(p.slot)) ? '<p class="sheet-why">Nobody else on your roster can play this spot.</p>' : '');
    APP.state.sheet = { team, id, slot };
    APP.dialog('Edit Lineup', html, { cls: 'sheet', noFocus: true });
  };
  APP.actions.noop = () => {};
  // A choice in the sheet: swap the two players (or move him to the open spot) and save
  APP.actions.sheetPick = (el) => {
    const sh = APP.state.sheet; if (!sh) return;
    const team = sh.team, roster = rosterRows(team);
    const mover = roster.filter(p => p.id === sh.id)[0] || null, otherId = Number(el.getAttribute('data-id')) || 0, other = roster.filter(p => p.id === otherId)[0] || null;
    const toSlot = other ? other.slot : el.getAttribute('data-slot');
    let next;
    if (mover && other) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? other.slot : p.id === other.id ? mover.slot : p.slot }));
    else if (mover) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? toSlot : p.slot }));
    else if (other) next = roster.map(p => ({ id: p.id, slot: p.id === other.id ? sh.slot : p.slot }));
    else return;
    APP.closeDialog(); APP.state.sheet = null;
    const w = planning();
    if (w) {
      const k = w + ':' + team, have = APP.state.weeks[k];
      return APP.api('lineupPlan', { team, week: w, roster: next }).then(() => { if (have && have.d) have.d.plan = next; APP.toast('Week ' + w + ' lineup saved.'); APP.render(); }).catch(e => APP.toast(e.message));
    }
    APP.run(null, 'lineup', { team, roster: next }, 'Lineup saved.').catch(() => APP.render());
  };
  APP.actions.bestLineup = (el) => APP.run(el, 'bestLineup', { team: APP.myTeam() }, 'Your best lineup is set.');
  APP.actions.autoLineup = (el) => APP.run(null, 'autoLineup', { team: APP.myTeam(), on: el.checked }, el.checked ? 'Your lineup will be set automatically before every game.' : 'Automatic lineups are off.');
  // ---- Waiver claims: tried in your order when waivers run. Change the order, who you'd drop, or your bid.
  const hourText = (h) => { const x = Number(h) || 0; return (x % 12 || 12) + ' ' + (x < 12 ? 'AM' : 'PM'); };
  APP.views.claims = () => {
    const b = APP.state.boot, s = APP.settings(), me = APP.state.me || {}, team = APP.myTeam();
    if (!team) return APP.title('Waiver Claims') + '<div class="card empty"><p class="sub">You need a team first.</p></div>';
    const all = (me.claims || []).filter(c => c.team === team);
    const pending = all.filter(c => c.status === 'pending').sort((x, y) => x.rank - y.rank), done = all.filter(c => c.status !== 'pending' && c.status !== 'cancelled').sort((x, y) => (y.doneAt || y.at) - (x.doneAt || x.at));
    const p = (id) => APP.playerWithId(id);
    const line = (c, i, n) => '<div class="prow crow"><span class="ppos">' + (i + 1) + '</span>' + APP.photo(p(c.add)) +
      '<div class="tn"><span class="pnn">Add ' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + APP.injTag(p(c.add).inj) + '</div>' +
      '<div class="t2">' + (c.drop ? 'Drop ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : 'No drop') + (b.faab ? ', bid ' + U.money(c.bid) : '') + '</div><div class="t3">' + esc(APP.pos(p(c.add).pos) + (p(c.add).tm ? ', ' + p(c.add).tm : '')) + ((b.waivers || {})[c.add] > Date.now() ? ', clears ' + esc(U.when(b.waivers[c.add])) : '') + '</div>' +
      // on the right: up and Change, then down and Cancel
      '<div class="pact cbtns">' + (i ? '<button class="iconbtn" data-act="claimMove" data-id="' + c.id + '" data-d="-1" aria-label="Move up">' + APP.icon('up') + '</button>' : '<span class="iconbtn ghost"></span>') +
      '<button class="btn sm" data-act="claimEdit" data-id="' + c.id + '">Change</button>' +
      (i < n - 1 ? '<button class="iconbtn" data-act="claimMove" data-id="' + c.id + '" data-d="1" aria-label="Move down">' + APP.icon('down') + '</button>' : '<span class="iconbtn ghost"></span>') +
      '<button class="btn sm drop" data-act="claimCancel" data-id="' + c.id + '">Cancel</button></div></div>';
    const res = (c) => '<div class="prow crow done"><span class="ppos">' + (c.status === 'won' ? '✓' : '–') + '</span>' + APP.photo(p(c.add)) + '<div class="tn"><span class="pnn">' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + '</div>' +
      '<div class="t2">' + (c.status === 'won' ? 'Got them' + (c.drop ? ', dropped ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : '') : 'Didn’t get them') + '</div><div class="t3">' + esc(c.note || U.when(c.doneAt || c.at)) + '</div></div>';
    return APP.back('#team', 'My Team') + APP.title('Waiver Claims', 'Tried in this order when waivers run (' + hourText(s.waivers.hour) + ' Eastern)') +
      (pending.length ? '<div class="card list prow-list">' + pending.map((c, i) => line(c, i, pending.length)).join('') + '</div>' : '<div class="card empty"><p class="sub">No claims right now. Claim a player on waivers from the Players page.</p></div>') +
      '<div class="btns"><button class="btn gold" data-go="#players">Add a Claim</button></div>' +
      (done.length ? APP.section('Recent Results') + '<div class="card list prow-list">' + done.slice(0, 12).map(res).join('') + '</div>' : '');
  };
  APP.actions.claimMove = (el) => {
    const team = APP.myTeam(), ids = (APP.state.me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank).map(c => c.id);
    const i = ids.indexOf(el.getAttribute('data-id')), j = i + Number(el.getAttribute('data-d'));
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    APP.run(el, 'rankClaims', { team, ids }, 'Order saved.');
  };
  APP.actions.claimCancel = (el) => APP.run(el, 'cancelClaim', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Claim canceled.');
  APP.actions.claimEdit = (el) => {
    const team = APP.myTeam(), c = (APP.state.me.claims || []).filter(x => x.id === el.getAttribute('data-id'))[0], b = APP.state.boot, s = APP.settings();
    if (!c) return;
    const roster = rosterRows(team).filter(x => x.slot !== 'IR' && !locked(x)), full = roster.length >= S.rosterSize(s);
    APP.dialog('Change Your Claim', '<form data-form="claimSave"><input type="hidden" name="id" value="' + esc(c.id) + '"><p class="muted">Add ' + esc(APP.player(c.add).n) + '.</p>' +
      '<label class="field"><span>Drop</span><select class="input" name="drop">' + (full ? '' : '<option value="">Nobody</option>') + roster.map(x => '<option value="' + x.id + '"' + (Number(c.drop) === x.id ? ' selected' : '') + '>' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select></label>' +
      (b.faab ? '<label class="field"><span>Your bid</span><input class="input" name="bid" type="number" inputmode="numeric" min="0" value="' + Number(c.bid || 0) + '"></label>' : '') +
      '<div class="btns"><button class="btn gold" type="submit">Save</button></div></form>', { noFocus: true });
  };
  APP.forms.claimSave = (f) => { const d = APP.formData(f); APP.run(f.querySelector('button'), 'editClaim', { team: APP.myTeam(), id: d.id, drop: d.drop ? Number(d.drop) : null, bid: d.bid }, 'Claim saved.').then(() => APP.closeDialog()).catch(() => {}); };

  // ---- The kicker and defense bye-week swap, on My Team when it applies
  APP.byeSwapCard = (team) => {
    const b = APP.state.boot, s = APP.settings();
    if (!s.waivers.byeSwap || APP.onEspn() || !b.week.current) return '';
    const wk = b.week.current, byes = (b.nfl || {}).byes || {}, swaps = ((APP.state.me || {}).swaps || []).filter(w => w.team === team);
    const out = [];
    ['K', 'DST'].forEach(pos => {
      const used = swaps.filter(w => w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0];
      const nm = (id) => esc(APP.short(APP.player(id).n, APP.player(id).pos));
      const line = (main, sub, btn) => '<div class="swr"><span class="spot lk">' + esc(APP.pos(pos)) + '</span><div class="swt"><b>' + main + '</b><small>' + sub + '</small></div>' + (btn || '') + '</div>';
      if (used && used.status === 'active' && used.week === wk) out.push(line(nm(used.temp) + ' fills in for ' + nm(used.original), 'Back after the week'));
      else if (used && used.status === 'pending') out.push(line('Stand-in: ' + used.choices.map(nm).join(', ') + (used.best ? ', or the best left' : ''), 'At the waiver run (' + hourText(s.waivers.hour) + ')', '<button class="btn sm" data-act="swapCancel" data-id="' + esc(used.id) + '">Cancel</button>'));
      else if (!used) {
        const p = APP.rosterRows(team).filter(x => x.pos === pos && Number(byes[x.tm]) === Number(wk))[0];
        if (p) out.push(line(esc(APP.short(p.n, p.pos)), 'On a bye, free stand-in', '<button class="btn sm gold" data-act="swapStart" data-pos="' + pos + '" data-id="' + p.id + '">Pick Stand-In</button>'));
      }
    });
    return out.length ? '<div class="card swapc">' + out.join('') + '</div>' : '';
  };
  APP.actions.swapCancel = (el) => APP.run(el, 'cancelSwap', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Swap canceled.');
  // Choosing the stand-in: tap up to 3 in the order you want them, and say whether the best one left is fine
  APP.actions.swapStart = (el) => {
    const pos = el.getAttribute('data-pos'), original = Number(el.getAttribute('data-id')), lbl = pos === 'K' ? 'Kicker' : 'Defense';
    APP.state.swapPick = { pos, original, choices: [] };
    APP.dialog('Pick a Stand-In ' + lbl, '<div class="loading"><span class="spin"></span>Finding who’s available…</div>', { cls: 'sheet', noFocus: true });
    // only players whose game is still to come this week can fill in
    APP.api('players', { pos, show: 'available', limit: 60 }).then(r => { APP.state.swapList = (r.players || []).filter(p => { const g = APP.nflGame(p.tm); return g && g !== 'BYE' && g.s === 'pre'; }); drawSwap(); }).catch(e => { APP.closeDialog(); APP.toast(e.message); });
  };
  const drawSwap = () => {
    const sp = APP.state.swapPick, list = APP.state.swapList || [], lbl = sp.pos === 'K' ? 'Kicker' : 'Defense';
    const rows = list.map(p => { const k = sp.choices.indexOf(p.id); return '<div class="prow' + (k > -1 ? ' chosen' : '') + '" data-act="swapToggle" data-id="' + p.id + '" role="button" tabindex="0"><span class="ppos">' + (k > -1 ? (k + 1) : '') + '</span>' + APP.photo(p) +
      '<div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + '</div><div class="pnum">' + APP.projPts(p.proj || 0) + '</div>' +
      '<div class="t2">' + (APP.gameLine(APP.nflGame(p.tm)) || '–') + '</div><div class="t3">' + (p.status === 'waivers' ? 'On waivers until ' + esc(U.when(p.until)) : 'Free agent: right away') + '</div></div>'; }).join('');
    APP.dialog('Pick a Stand-In ' + lbl, '<p class="muted">Tap up to 3, in order. A free agent is picked up right away, one on waivers at the waiver run.</p>' +
      '<div class="card list prow-list">' + (rows ? '<div class="prow-h"><span></span><span></span><span>Player</span><span class="pnum">Proj.</span><span></span><span></span></div>' + rows : '<div class="item two"><div class="faint">Nobody whose game is still to come is available right now.</div><div></div></div>') + '</div>' +
      '<label class="check"><input type="checkbox" id="swapBest" checked><span>If none of them are left, take the best one left (highest projected)</span></label>' +
      '<div class="btns"><button class="btn gold" data-act="swapGo">Put In My Swap</button></div>', { cls: 'sheet', noFocus: true });
  };
  APP.actions.swapToggle = (el) => { const sp = APP.state.swapPick, id = Number(el.getAttribute('data-id')), k = sp.choices.indexOf(id); if (k > -1) sp.choices.splice(k, 1); else if (sp.choices.length < 3) sp.choices.push(id); else return APP.toast('You can pick up to 3.'); drawSwap(); };
  APP.actions.swapGo = (el) => {
    const sp = APP.state.swapPick, best = (document.getElementById('swapBest') || {}).checked;
    APP.run(el, 'byeSwap', { team: APP.myTeam(), pos: sp.pos, original: sp.original, choices: sp.choices, best }, false).then(r => {
      APP.closeDialog(); const w = r.swap || {};
      APP.toast(w.status === 'active' ? 'Done: ' + APP.player(w.temp).n + ' is filling in this week.' : 'Your swap is in. It’s tried when waivers run.', 'ok');
    }).catch(() => {});
  };

  APP.actions.dropPick = () => {
    const team = APP.myTeam(), roster = rosterRows(team).filter(p => !locked(p));
    APP.dialog('Drop a Player', '<p class="muted">They go on waivers. Players whose game has started this week can’t be dropped until it’s over.</p><div class="card list">' +
      roster.map(p => '<button class="item two drop-p" type="button" data-act="dropOne" data-id="' + p.id + '"><div class="tw">' + APP.photo(p) + '<div><div class="tn">' + esc(p.n) + '</div><div class="t2">' + esc(APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</div></div></div>' + APP.icon('chev', 'go') + '</button>').join('') + '</div>');
  };
})();
