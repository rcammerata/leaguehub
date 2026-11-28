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
    let html = '<h1>Keepers</h1><p class="lede">' + (s.keepers.max ? 'Each team can keep ' + APP.plural(s.keepers.max, 'player', 'players') + (s.money.enabled && (s.money.keeperFees || []).some(Boolean) ? '. Keeper fees are based on where the player went in this season’s draft' : '') : 'This league doesn’t have keepers') + '</p>';
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    const row = (team, p) => '<tr><td><div class="tw">' + APP.logo(team, 'sm') + '<div><div class="tn">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div></td><td class="kp">' + (p ? esc(p.n) + ' (' + esc(tag(p)) + ')' : 'None') + '</td><td class="num big">' + (p ? feeText(p) : '–') + '</td></tr>';
    const table = (rows) => '<div class="card tbl-wrap"><table class="tbl"><thead><tr><th>Team</th><th>Keeper</th><th class="num">' + (s.money.enabled ? 'Fee' : 'Round') + '</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
    const teams = b.teams.slice().sort((x, y) => x.name.localeCompare(y.name));
    // Next season's picks
    const my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);
    html += '<h2>' + k.next + ' Keepers</h2>';
    if (k.open) html += '<p class="lede">Pick ' + (s.keepers.max > 1 ? 'up to ' + s.keepers.max + ' players' : 'your keeper') + ' for ' + k.next + '. You can change it until the commissioner closes keeper picks</p>';
    else if (k.locked) html += '<p class="lede">Keeper picks are closed</p>';
    else html += '<p class="lede">Picking opens when the ' + k.season + ' season is over. Here’s what each of your players would cost</p>';
    if (!k.haveRounds) html += '<div class="notice">This season’s draft rounds aren’t in the app yet, so every player shows as undrafted for now.</div>';
    if (my && mine.length) {
      html += '<div class="card list">' + mine.map(p => {
        const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;
        return '<label class="item' + (k.open && !blocked ? ' tap' : '') + (on ? ' sel' : '') + '"><span class="slot">' + esc(tag(p)) + '</span><div><div class="tn">' + esc(p.n) + '</div><div class="t2">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', you kept him this season' : '') + '</div></div>' +
          '<div class="val"><b>' + feeText(p) + '</b>' + (k.open ? '<small><input type="checkbox" data-change="keepPick" data-id="' + p.id + '"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label="Keep ' + esc(p.n) + '" style="width:20px;height:20px;accent-color:var(--gold)"></small>' : '') + '</div></label>';
      }).join('') + '</div><p class="sub">' + esc(tagHelp(s)) + '</p>';
    } else if (my) html += '<div class="card empty"><p class="sub">Nobody on your roster right now.</p></div>';
    if (!k.hidden && Object.keys(k.picks || {}).length) html += '<h3>Everyone’s ' + k.next + ' Keepers</h3>' + table(teams.map(t => { const list = (k.picks || {})[t.id] || []; return list.length ? list.map(p => row(t.id, p)).join('') : row(t.id, null); }).join(''));
    else if (k.hidden && k.open) html += '<p class="sub">Everyone’s keepers show here once picking closes.</p>';
    if (APP.isCommish()) html += '<div class="btns">' + (k.locked ? '<button class="btn" data-act="keepLock" data-v="0">Open Keeper Picks Again</button>' : '<button class="btn" data-act="keepLock" data-v="1">Close Keeper Picks</button>') + '<button class="btn" data-act="keepSet">Set a Team’s Keeper</button></div>';
    // This season's keepers (from the draft)
    if ((k.current || []).length || k.haveRounds) {
      html += '<h2>' + k.season + ' Keepers</h2><p class="lede">Kept going into this season’s draft</p>';
      const byTeam = {}; (k.current || []).forEach(x => { (byTeam[x.team] = byTeam[x.team] || []).push(x.player); });
      html += table(teams.map(t => (byTeam[t.id] || [null]).map(p => row(t.id, p)).join('')).join(''));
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
