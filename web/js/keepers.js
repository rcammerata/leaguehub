/*
 * The app, part 10: Keepers. This season's keepers (with each one's tag and fee, like the league site), what each of
 * your players would cost to keep next season, and picking your keeper once the season is over. The commissioner
 * sees everyone's picks, can set any team's, and closes picking before the draft.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const st = APP.state;
  const load = () => APP.api('keepers').then(r => { st.keep = r; st.keepAt = Date.now(); }).catch(e => { st.keep = { error: e.message }; }).then(() => { if (APP.route().name === 'keepers') APP.render(); });
  const tag = (p) => p.tag === 'UD' ? 'UD' : p.tag;
  const feeText = (p) => APP.settings().money.enabled ? (p.fee ? APP.money(p.fee) : 'Free') : (p.round ? 'Round ' + p.round : 'Extra');
  const tagHelp = (s) => 'K: kept this season (counts as round 1). R1 to R' + Math.max(5, (s.money.keeperFees || []).length) + ': the round he was drafted this season. UD: not drafted.';

  APP.views.keepers = () => {
    const s = APP.settings(), b = APP.state.boot, k = st.keep;
    if (!k || Date.now() - (st.keepAt || 0) > 60000) { if (!st.keepLoading) { st.keepLoading = true; setTimeout(() => load().then(() => { st.keepLoading = false; }), 0); } }
    let html = APP.title('Keepers', s.keepers.max ? (s.keepers.max === 1 ? 'Each team keeps 1 player' : 'Each team keeps up to ' + s.keepers.max + ' players') : 'This league doesn’t have keepers');
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    // One row design for every list on this page: the name over a smaller line, and what it costs at the right
    const fee = (p) => s.money.enabled ? (p.fee ? 'Fee <b>' + APP.money(p.fee) + '</b>' : '<b>Free</b>') : '<b>' + (p.round ? 'Round ' + p.round : 'No Pick') + '</b>';
    const teamRow = (team, p) => '<div class="kr">' + APP.logo(team, 'sm') + '<div class="who"><div class="tn">' + esc(APP.team(team).name) + '</div>' + (APP.mgr(team) || '<div class="mg">\u00a0</div>') + '</div>' +
      '<div class="kr-v"><div class="kp">' + (p ? esc(APP.short(p.n, p.pos)) + ' (' + esc(tag(p)) + ')' : 'None') + '</div><div class="kf">' + (p ? fee(p) : '\u00a0') + '</div></div></div>';
    const list = (rows) => '<div class="card klist">' + rows + '</div>';
    const teams = b.teams.slice().sort((x, y) => x.name.localeCompare(y.name));
    // Next season: what each of my players would cost, and my pick once picking is open
    const my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);
    html += APP.section(k.next + ' Keepers', k.open ? 'Pick yours (you can change it until picking closes)' : k.locked ? 'Picking is closed' : 'Picking opens when the ' + k.season + ' season ends');
    if (!k.haveRounds) html += '<div class="notice">This season’s draft rounds aren’t in the app yet, so every player shows as undrafted for now.</div>';
    if (my && mine.length) {
      html += list(mine.map(p => {
        const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;
        return '<label class="kr np' + (k.open ? ' pick' : '') + (on ? ' on' : '') + '"><div class="who"><div class="tn">' + esc(p.n) + ' (' + esc(tag(p)) + ')</div><div class="mg">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', you kept him this season' : '') + '</div></div>' +
          '<div class="kr-v"><div class="kf">' + fee(p) + '</div></div>' + (k.open ? '<input type="checkbox" data-change="keepPick" data-id="' + p.id + '"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label="Keep ' + esc(p.n) + '">' : '') + '</label>';
      }).join('')) + '<p class="sub" style="margin:8px 0 0">' + esc(tagHelp(s)) + '</p>';
    } else if (my) html += '<div class="card empty"><p class="sub">Nobody on your roster right now.</p></div>';
    if (!k.hidden && Object.keys(k.picks || {}).length) html += APP.section('Everyone’s ' + k.next + ' Keepers', '', 'h3') + list(teams.map(t => { const got = (k.picks || {})[t.id] || []; return got.length ? got.map(p => teamRow(t.id, p)).join('') : teamRow(t.id, null); }).join(''));
    else if (k.hidden && k.open) html += '<p class="sub" style="margin:8px 0 0">Everyone’s keepers show here once picking closes.</p>';
    if (APP.isCommish()) html += '<div class="btns">' + (k.locked ? '<button class="btn" data-act="keepLock" data-v="0">Open Keeper Picks Again</button>' : '<button class="btn" data-act="keepLock" data-v="1">Close Keeper Picks</button>') + '<button class="btn" data-act="keepSet">Set a Team’s Keeper</button></div>';
    // This season's keepers (from the draft)
    if ((k.current || []).length || k.haveRounds) {
      const byTeam = {}; (k.current || []).forEach(x => { (byTeam[x.team] = byTeam[x.team] || []).push(x.player); });
      html += APP.section(k.season + ' Keepers', 'From this season’s draft') + list(teams.map(t => (byTeam[t.id] || [null]).map(p => teamRow(t.id, p)).join('')).join(''));
    }
    return html;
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
