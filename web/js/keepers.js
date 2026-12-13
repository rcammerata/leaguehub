/*
 * The app, part 10: Keepers. A selector at the top: your keeper for next season (each of your players with his picture
 * and what keeping him would cost; picking opens when the season is over), this season's keepers (each with the round
 * he went in last year's draft and his fee), and everyone's picks once picking closes. Commissioner Tools, Keepers:
 * everyone's picks, setting a team's keeper, and closing picking before the draft.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const st = APP.state;
  const load = () => APP.api('keepers').then(r => { st.keep = r; st.keepAt = Date.now(); }).catch(e => { st.keep = { error: e.message }; }).then(() => { if (['keepers', 'commish', 'home'].indexOf(APP.route().name) > -1) APP.render(); });
  const tag = (p) => p.tag;
  const feeText = (p) => APP.settings().money.enabled ? (p.fee ? APP.money(p.fee) : 'Free') : (p.round ? 'Round ' + p.round : 'Extra');
  // What the tags mean (k.from: the season whose draft sets each player's cost)
  const tagHelp = (s, k) => 'R1 to R' + Math.max(5, (s.money.keeperFees || []).length) + ': the round they went in the ' + k.from + ' draft. UD: not drafted. K: kept in ' + k.from +
    (s.keepers.noRepeat ? ', so the same team can’t keep them again.' : ', so they cost a round 1 keeper.');
  const ask = () => { if (!st.keep || Date.now() - (st.keepAt || 0) > 60000) { if (!st.keepLoading) { st.keepLoading = true; setTimeout(() => load().then(() => { st.keepLoading = false; }), 0); } } };
  // One row design for every list on this page: a picture (the player's, or the team's logo), the name over a smaller
  // line, and what it costs at the right
  const fee = (p) => APP.settings().money.enabled ? (p.fee ? 'Fee <b>' + APP.money(p.fee) + '</b>' : '<b>Free</b>') : '<b>' + (p.round ? 'Round ' + p.round : 'No Pick') + '</b>';
  const teamRow = (team, p) => '<div class="kr">' + APP.logo(team, 'sm') + '<div class="who"><div class="tn">' + esc(APP.team(team).name) + '</div>' + (APP.mgr(team) || '<div class="mg"> </div>') + '</div>' +
    '<div class="kr-v"><div class="kp">' + (p ? esc(APP.short(p.n, p.pos)) + (p.tag ? ' (' + esc(p.tag) + ')' : '') : 'None') + '</div><div class="kf">' + (p && p.known !== false ? fee(p) : ' ') + '</div></div></div>';
  const list = (rows) => '<div class="card klist">' + rows + '</div>';
  const byTeam = (rows) => { const out = {}; rows.forEach(x => { (out[x.team] = out[x.team] || []).push(x.player); }); return out; };
  const teamsAz = () => APP.state.boot.teams.slice().sort((x, y) => x.name.localeCompare(y.name));
  // Everyone's keepers for one season, team by team (with the team's logo)
  const seasonList = (got) => list(teamsAz().map(t => (got[t.id] || [null]).map(p => teamRow(t.id, p)).join('')).join(''));

  APP.views.keepers = (tabArg) => {
    const s = APP.settings(), k = st.keep;
    ask();
    let html = APP.title('Keepers', s.keepers.max ? (s.keepers.max === 1 ? 'Each team keeps 1 player' : 'Each team keeps up to ' + s.keepers.max + ' players') : 'This league doesn’t have keepers');
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    const my = APP.myTeam();
    const everyone = !k.hidden && Object.keys(k.picks || {}).length;
    // a selector at the top: your pick for next season, this season's keepers, and everyone's picks once they show
    // (a league on ESPN picks keepers on ESPN: just this season's list here; in the preseason the picks are this
    // season's, so your pick comes first and this season's list is everyone's once it shows; once the season is
    // over, everyone's picks for next season come before this season's list)
    const nextTab = everyone ? ['next', 'Everyone’s ' + k.next + ' Keepers'] : null, seasonTab = ['season', k.season + ' Keepers'];
    const tabs = k.espn ? [seasonTab] : k.pre ? [my ? ['mine', k.next + ' Keeper'] : null, !k.hidden || !my ? seasonTab : null].filter(Boolean)
      : [my ? ['mine', k.next + ' Keeper'] : null].concat(APP.seasonDone() ? [nextTab, seasonTab] : [seasonTab, nextTab]).filter(Boolean);
    let tab = tabArg || st.keepTab || (my && (k.open || k.pre) ? 'mine' : 'season');
    if (!tabs.some(x => x[0] === tab)) tab = tabs[0][0];
    st.keepTab = tab;
    if (tabs.length > 1) html += '<div class="segs one"><div class="seg" role="group" aria-label="Choose keepers">' + tabs.map(x => '<button type="button" data-act="keepTab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div></div>';
    if (tab === 'season') {
      const cur = k.current || [];
      if (!cur.length) return html + '<div class="card empty"><p class="sub">' + (k.pre && !k.started ? 'Everyone’s keepers show here once picking closes.' : 'No keepers this season.') + '</p></div>';
      return html + seasonList(byTeam(cur)) + (cur.some(x => x.player.known === false) ? '' : '<p class="sub" style="margin:8px 0 0">The round each went in the ' + (k.season - 1) + ' draft (UD: not drafted), and what keeping them ' + (k.pre ? 'costs' : 'cost') + '.</p>');
    }
    if (tab === 'next') return html + seasonList((k.picks || {}));
    return html + APP.keeperPicker(k);
  };
  // Your pick: each player on your team (last season's, in the preseason) with their picture and what keeping them
  // would cost; one you kept last time greyed out when the league doesn't allow keeping a player twice
  APP.keeperPicker = (k) => {
    const s = APP.settings(), my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);
    let html = APP.section(k.next + ' Keeper', k.open ? (k.pre ? 'Pick from your ' + k.from + ' team. You can change it until picking closes' : 'Pick yours (you can change it until picking closes)')
      : k.started ? 'The draft has started, so keepers are set' : k.locked ? 'Picking is closed' : 'Picking opens when the ' + k.season + ' season ends');
    if (!k.haveRounds) html += '<div class="notice">The ' + k.from + ' draft rounds aren’t in the app, so every player shows as undrafted for now.</div>';
    if (!mine.length) return html + '<div class="card empty"><p class="sub">Nobody on your ' + (k.pre ? k.from + ' team' : 'roster right now') + '.</p></div>';
    html += list(mine.map(p => {
      const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;
      return '<label class="kr kp2' + (k.open ? ' pick' : '') + (on ? ' on' : '') + (blocked ? ' off' : '') + '">' + APP.photo(p) + '<div class="who"><div class="tn">' + esc(p.n) + ' (' + esc(tag(p)) + ')</div><div class="mg">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', kept in ' + k.from : '') + '</div></div>' +
        '<div class="kr-v"><div class="kf">' + (blocked ? 'Can’t keep' : fee(p)) + '</div></div>' + (k.open ? '<input type="checkbox" data-change="keepPick" data-id="' + p.id + '"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label="Keep ' + esc(p.n) + '">' : '') + '</label>';
    }).join('')) + '<p class="sub" style="margin:8px 0 0">' + esc(tagHelp(s, k)) + '</p>';
    if (k.hidden && k.open) html += '<p class="sub" style="margin:8px 0 0">Everyone’s keepers show once picking closes.</p>';
    return html;
  };
  APP.keepersData = () => { ask(); return st.keep; };

  // ---- The preseason (This Week, from Start the Next Season until the draft is done). A selector at the top: the
  // draft (its day and time, and a big Join the Draft button from 30 minutes before it starts), your keeper, and the
  // draft order.
  const until = (when, now) => {
    const m = Math.round((when - now) / 60000);
    if (m <= 0) return 'Starting now';
    if (m < 60) return 'In ' + APP.plural(m, 'minute', 'minutes');
    const h = Math.round(m / 60);
    if (h < 36) return 'In ' + APP.plural(h, 'hour', 'hours');
    return 'In ' + APP.plural(Math.round(h / 24), 'day', 'days');
  };
  const draftPart = (b, s, d) => {
    const when = d.when, now = Date.now(), live = d.status === 'live' || d.status === 'paused', open = live || (when && now >= when - 30 * 60000);
    // (the button turns on by itself at 30 minutes before)
    clearTimeout(st._preT);
    if (when && !open && when - 30 * 60000 - now < 6 * 3600000) st._preT = setTimeout(() => { if (APP.route().name === 'home') APP.render(); }, when - 30 * 60000 - now + 500);
    const kind = { snake: 'Snake', linear: 'Same order every round', '3rr': 'Snake with a third-round flip', auction: 'Auction' }[s.draft.type] || '';
    return '<div class="card pre-draft"><div class="pre-k">' + (d.status === 'live' ? 'The Draft Is On Now' : d.status === 'paused' ? 'The Draft Is Paused' : 'The ' + esc(b.league.season) + ' Draft') + '</div>' +
      (when ? '<div class="pre-when">' + esc(U.when(when, { date: true })) + '</div><div class="pre-left">' + esc(live ? (kind ? kind + ' draft' : '') : until(when, now) + (kind ? ', ' + kind.toLowerCase() + ' draft' : '')) + '</div>'
        : '<div class="pre-when">Day and Time Coming Soon</div><div class="pre-left">The commissioner sets them.</div>') +
      (open ? '<a class="btn gold pre-join" href="#draft">Join the Draft</a>' : '<button type="button" class="btn gold pre-join" disabled>Join the Draft</button>') +
      (open ? '' : '<p class="sub pre-note">The button turns on 30 minutes before the draft. Until then, you can <a class="link" href="#draft">look around the draft room</a> and line up your queue.</p>') + '</div>';
  };
  const orderPart = (b, s, d) => {
    const order = d.order || [], my = APP.myTeam();
    if (!order.length) return '<div class="card empty"><p class="sub">The draft order shows here once it’s set.</p></div>';
    const how = d.set ? '' : { reverseTotal: 'Fewest total points last season picks first', reverseStandings: 'Worst record last season picks first', random: 'Picked at random', manual: 'The commissioner sets it' }[s.draft.order] || '';
    const flip = s.draft.type === 'snake' ? 'the order flips every round' : s.draft.type === '3rr' ? 'the order flips every round, and round 3 flips again' : '';
    const note = APP.joinLine([how, flip]).replace(/^./, (c) => c.toUpperCase());
    return APP.section('Draft Order', note) + '<div class="card list do-list">' + order.map((t, i) => '<div class="item two do-row' + (t === my ? ' me' : '') + '"><div class="tw"><span class="do-n">' + (i + 1) + '</span>' + APP.logo(t, 'sm') + '<div><div class="tn">' + esc(APP.team(t).name) + '</div>' + APP.mgr(t) + '</div></div></div>').join('') + '</div>';
  };
  APP.views.preseason = () => {
    const b = APP.state.boot, s = APP.settings(), d = b.draft || {}, my = APP.myTeam();
    const tabs = [['draft', 'Draft'], s.keepers.max && my && !APP.onEspn() ? ['keepers', 'Keepers'] : null, ['order', 'Draft Order']].filter(Boolean);
    const tab = tabs.some(t => t[0] === st.preTab) ? st.preTab : 'draft';
    let html = APP.title('Preseason', b.league.season + ' Season') + '<div class="segs one"><div class="seg" role="group" aria-label="Preseason">' +
      tabs.map(t => '<button type="button" data-act="preTab" data-v="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>').join('') + '</div></div>';
    if (tab === 'draft') return html + draftPart(b, s, d);
    if (tab === 'order') return html + orderPart(b, s, d);
    const k = APP.keepersData();
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    return html + APP.keeperPicker(k);
  };
  APP.actions.preTab = (el) => { st.preTab = el.getAttribute('data-v'); APP.render(); };
  APP.actions.keepTab = (el) => { st.keepTab = el.getAttribute('data-v'); APP.render(); };
  // Commissioner Tools, Keepers: everyone's picks, setting a team's keeper, and closing picking
  APP.views.c_keepers = () => {
    const k = st.keep;
    ask();
    let html = APP.back('#commish', 'Commissioner Tools') + APP.title('Keepers', 'Everyone’s picks, setting a team’s keeper, and closing picking');
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    html += '<div class="card form"><p style="margin:0 0 10px">' + (k.started ? 'The draft has started, so keepers are set.' : k.locked ? 'Keeper picks are closed.' : k.open ? 'Keeper picks are open.' : 'Keeper picks open when the ' + k.season + ' season ends.') + '</p><div class="btns" style="margin:0">' +
      (k.locked ? '<button class="btn" data-act="keepLock" data-v="0">Open Keeper Picks Again</button>' : '<button class="btn" data-act="keepLock" data-v="1">Close Keeper Picks</button>') + '<button class="btn" data-act="keepSet">Set a Team’s Keeper</button></div></div>';
    return html + APP.section('Everyone’s ' + k.next + ' Keepers') + seasonList(k.picks || {});
  };
  APP.actions.keepPick = (el) => {
    const k = st.keep, my = APP.myTeam(), s = APP.settings(), id = Number(el.getAttribute('data-id'));
    let list = ((k.picks || {})[my] || []).map(p => p.id).filter(x => x !== id);
    if (el.checked) list.push(id);
    if (list.length > s.keepers.max) { if (s.keepers.max === 1) list = [id]; else { el.checked = false; return APP.toast('You can keep ' + APP.plural(s.keepers.max, 'player', 'players') + ' at most.'); } }
    APP.api('keeperPick', { team: my, players: list }).then(r => { APP.toast(r.message); return load(); }).catch(e => { APP.toast(e.message); load(); });
  };
  APP.actions.keepLock = (el) => APP.run(el, 'keeperLock', { locked: el.getAttribute('data-v') === '1' }).then(load).catch(() => {});
  APP.actions.keepSet = () => {
    const b = APP.state.boot, k = st.keep || {};
    APP.dialog('Set a Team’s Keeper', '<form data-form="keepSet"><label class="field"><span>Team</span><select class="input" name="team" data-change="keepSetTeam" required><option value="">Pick a team</option>' + b.teams.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>').join('') + '</select></label><div id="keepSetList"></div><button class="btn gold block" type="submit">Save</button></form>');
  };
  APP.actions.keepSetTeam = (el) => {
    const k = st.keep || {}, list = (k.mine || {})[el.value] || [], picked = (((k.picks || {})[el.value]) || []).map(p => p.id);
    document.getElementById('keepSetList').innerHTML = list.length ? '<div class="field"><span>Keep</span></div>' + list.map(p => '<label class="check"><input type="checkbox" name="p' + p.id + '" value="' + p.id + '"' + (picked.indexOf(p.id) > -1 ? ' checked' : '') + '><span>' + esc(p.n + ' (' + tag(p) + ', ' + feeText(p) + ')') + '</span></label>').join('') : '<p class="muted">Nobody on that roster.</p>';
  };
  APP.forms.keepSet = (f) => {
    const team = f.team.value, players = Array.from(f.querySelectorAll('input[type=checkbox]:checked')).map(x => Number(x.value));
    APP.api('keeperPick', { team, players }).then(r => { APP.toast(r.message); APP.closeDialog(); return load(); }).catch(e => APP.toast(e.message));
  };
})();
