/*
 * The app, part 10: the commissioner. Every league setting (drawn from the settings list, so new settings appear
 * here on their own), teams and divisions, managers (invite links, making logins, temporary passwords), fix-it tools
 * (moves for any team, lineups after the fact, undo, waivers now, re-score a week, the schedule), money payments,
 * a message to everyone, ESPN (import a league and the trial-run mirror), and how the league is running.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;
  const st = APP.state;

  APP.views.commish = (sec) => {
    if (!APP.isCommish()) return APP.title('Commissioner Tools') + '<div class="card form">Only the commissioner can see this.</div>';
    const s = APP.settings();
    if (sec && S.SECTIONS.some(x => x.id === sec)) return APP.views.commishSection(sec);
    if (sec && APP.views['c_' + sec]) return APP.views['c_' + sec]();
    const item = (go, title, sub) => '<a class="item two" href="' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '"><div><div class="tn">' + U.esc(title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';
    return APP.title('Commissioner Tools', 'Everything about how ' + s.league.name + ' works') +
      APP.section('League Settings') + '<div class="card list says">' + S.SECTIONS.map(x => item(x.id, x.title, x.help || '')).join('') + '</div>' +
      APP.section('People and Teams') + '<div class="card list says">' + item('share', 'Share the App', 'Your league’s link, and a short one') + item('teams', 'Teams & Divisions', 'Names, logos, and divisions') + (APP.onEspn() ? '' : item('managers', 'Managers', 'Invite links, logins, and passwords')) + '</div>' +
      APP.section('Edits', 'Every change shows in Activity, with your note') + '<div class="card list says">' + item('moves', 'Rosters & Transactions', APP.onEspn() || s.data.mirror ? 'Add or drop for any team, or change a team’s transaction count' : 'Add or drop for any team, undo a move, or change a team’s transaction count') +
      item('lineups', 'Lineups', 'Change any week’s lineup, and its score with it') + item('scores', 'Scores & Stats', 'Change a team’s score or a player’s stats for any week') +
      item('process', 'Waivers & Trades', 'Process claims now, set the waiver order, or approve trades') + '</div>' +
      APP.section('Tools') + '<div class="card list says">' + item('games', 'Schedule', 'Make a new schedule') + (s.money.enabled ? item('payments', 'Payments', 'Who has paid, and record a payment') : '') + (APP.onEspn() ? '' : item('announce', 'Message Everyone', 'Sends to each person’s phone or email')) +
      item('#history', 'League History', 'Add or fix past seasons') + (s.keepers.max && !APP.onEspn() ? item('keepers', 'Keepers', 'See picks, set a team’s keeper, or close picking') : '') + item('season', 'Start the Next Season', 'Save this season and get ready for the draft') + '</div>' +
      APP.section('Data') + '<div class="card list says">' + (APP.onEspn() ? '' : item('backup', 'Backup Mode', s && APP.state.boot.backup && APP.state.boot.backup.on ? 'On: you’re running the league from the spreadsheet' : 'If something breaks, run the league from your Google Sheet')) +
      item('espn', 'ESPN', 'Import a league, or copy one for a trial run') + item('status', 'App Status', 'Last update, emails left today, and version') + '</div>';
  };

  // ---- A settings section, drawn from the settings list
  const input = (f, v, s) => {
    const id = 'f_' + f.key.replace(/\./g, '_');
    // (the league's own name for a team defense, like DEF, in place of D/ST)
    const nm = (t) => String(t || '').replace(/D\/ST/g, APP.settings().display.dstLabel || 'D/ST');
    f = Object.assign({}, f, { label: nm(f.label), help: f.help ? nm(f.help) : f.help });
    const label = '<span>' + U.esc(f.label) + '</span>', help = f.help ? '<small>' + U.esc(f.help) + '</small>' : '';
    switch (f.type) {
      case 'text': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" value="' + U.esc(v) + '"' + (f.max ? ' maxlength="' + f.max + '"' : '') + '>' + help + '</label>';
      case 'longtext': return '<label class="field">' + label + '<textarea class="input" name="' + f.key + '">' + U.esc(v) + '</textarea>' + help + '</label>';
      case 'number': case 'money': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" type="number" inputmode="decimal" step="' + (f.type === 'money' ? '0.01' : '1') + '" value="' + U.esc(v) + '"' + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + '>' + help + '</label>';
      case 'toggle': return '<label class="check"><input type="checkbox" name="' + f.key + '"' + (v ? ' checked' : '') + '><span><b>' + U.esc(f.label) + '</b>' + (f.help ? '<br><span class="muted small">' + U.esc(f.help) + '</span>' : '') + '</span></label>';
      case 'choice':
        if (f.options.length > 4) return '<label class="field">' + label + '<select class="input" name="' + f.key + '">' + f.options.map(o => '<option value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>').join('') + '</select>' + help + '</label>';
        return '<div class="field">' + label + f.options.map(o => '<label class="choice"><input type="radio" name="' + f.key + '" value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' checked' : '') + '>' + U.esc(o[1]) + (o[2] ? '<small>' + U.esc(o[2]) + '</small>' : '') + '</label>').join('') + help + '</div>';
      case 'color': return '<label class="field">' + label + '<div style="display:flex;gap:10px;align-items:center"><input type="color" name="' + f.key + '" value="' + U.esc(v) + '" style="width:64px;height:50px;border:0;background:none"><div class="chips" style="margin:0">' + LH.brand.COLORS.map(c => '<button type="button" class="chip" style="background:' + c + ';width:36px;border-color:' + c + '" data-act="pickColor" data-k="' + f.key + '" data-c="' + c + '" aria-label="' + c + '"></button>').join('') + '</div></div>' + help + '</label>';
      case 'image': return '<div class="field">' + label + '<div style="display:flex;gap:12px;align-items:center"><img class="tl lg" alt="" src="' + U.esc(LH.brand.dataUrl(v, s.brand.color)) + '"><button type="button" class="btn" data-act="leagueLogo">Change</button></div>' + help + '</div>';
      case 'datetime': { const d = v ? new Date(v) : null, val = d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; return '<label class="field">' + label + '<input class="input" type="datetime-local" name="' + f.key + '" value="' + val + '">' + help + '</label>'; }
      case 'slots': return '<div class="field">' + label + '<div class="tiles">' + S.SLOTS.map(sl => '<label class="tile"><small>' + U.esc(S.slotLabel(s, sl.key)) + '</small><input class="input" type="number" min="0" max="10" name="' + f.key + '.' + sl.key + '" value="' + (v[sl.key] || 0) + '"></label>').join('') + '</div>' + help + '</div>';
      case 'limits': return '<div class="field">' + label + '<div class="tiles">' + S.POSITIONS.map(p => '<label class="tile"><small>' + U.esc(S.posLabel(s, p)) + '</small><input class="input" type="number" min="0" max="20" name="' + f.key + '.' + p + '" value="' + (v[p] || 0) + '"></label>').join('') + '</div>' + help + '</div>';
      case 'fees': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" value="' + U.esc((v || []).join(', ')) + '" placeholder="50, 40, 30, 20, 10"><small>Dollar amounts separated by commas, round 1 first. ' + U.esc(f.help || '') + '</small></label>';
      case 'payouts': return '<div class="field">' + label + '<label class="field"><small>' + U.esc((s.league.champLabel || 'Championship') + ': percent for each place, separated by commas, 1st place first.') + '</small><input class="input" name="' + f.key + '.champion" value="' + U.esc((v.champion || []).join(', ')) + '"></label><label class="field"><small>Total Points: percent for each place, the same way.</small><input class="input" name="' + f.key + '.points" value="' + U.esc((v.points || []).join(', ')) + '"></label>' + help + '</div>';
      case 'scoring': return '<div class="field">' + label + '<button type="button" class="btn" data-act="scoringEdit">Edit Points for Each Stat</button>' + help + '</div>';
      // one checkbox per category, each with a short note from the league's own scoring ("not just every 25")
      case 'partial': return '<div class="field">' + label + help + LH.scoring.PARTIAL.map(c => '<label class="check"><input type="checkbox" name="' + f.key + '.' + c.key + '"' + (v && v[c.key] ? ' checked' : '') + '><span><b>' + U.esc(c.label) + '</b><br><span class="muted small">' + U.esc(LH.scoring.partialNote(c.key, s.scoring.items)) + '</span></span></label>').join('') + '</div>';
    }
    return '';
  };
  APP.views.commishSection = (id) => {
    const s = APP.settings(), sec = S.SECTIONS.filter(x => x.id === id)[0];
    return APP.back('#commish', 'Commissioner Tools') + APP.title(sec.title, sec.help) +
      '<form data-form="settings" class="card form" data-sec="' + id + '">' + sec.fields.filter(f => !f.advanced || st.showAdvanced).map(f => '<div data-when="' + U.esc(f.when || '') + '"' + (S.visible(s, f) ? '' : ' class="hide"') + '>' + input(f, U.deepGet(s, f.key), s) + '</div>').join('') +
      (id === 'money' ? payEditor(s) : '') + '<button class="btn gold block" type="submit">Save</button></form>' +
      (id === 'money' && s.money.enabled ? '<div class="card list says" style="margin-top:12px">' + link('payments', 'Payments', 'Who has paid, and record a payment') + '</div>' : '');
  };
  const link = (go, title, sub) => '<a class="item two" href="' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '"><div><div class="tn">' + U.esc(title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';
  // ---- The league's payment options (kept on the Google side, away from what everyone loads), edited with the Money
  // settings: a name (like Venmo), where to send it (a link, phone number, email, or address), and a note
  const payRow = (o) => '<div class="po-ed" data-id="' + U.esc(o.id || '') + '"><div class="po-ed1"><input class="input" name="po_title" maxlength="30" placeholder="Name, like Venmo" value="' + U.esc(o.title || '') + '" aria-label="Name">' +
    '<button type="button" class="btn sm" data-act="payRowDel">Remove</button></div><input class="input" name="po_detail" maxlength="200" placeholder="Link, phone number, email, or address" value="' + U.esc(o.detail || '') + '" aria-label="Where to send it">' +
    '<input class="input" name="po_note" maxlength="200" placeholder="Note (optional)" value="' + U.esc(o.note || '') + '" aria-label="Note"></div>';
  // (what's typed here is kept as it's typed, rows added or removed included, until it's saved or the page is left, so
  // the page redrawing itself never loses any of it)
  const payRowsHtml = (rows) => (rows.length ? rows : [{}]).map(payRow).join('');
  const payEditor = (s) => {
    const pi = APP.payInfo(), rows = st.payDraft || (pi && pi.options);
    return '<div data-when="money.enabled=true&money.payOptions=true"' + (s.money.enabled && s.money.payOptions ? '' : ' class="hide"') + '><div class="field"><span>Ways to pay the league</span><small>A name (like Venmo), where to send it, and a note. Managers pick from these for how they want to be paid, too.</small>' +
      (rows ? '<div id="payEd" data-ready="1">' + payRowsHtml(rows) + '</div><div><button type="button" class="btn sm" data-act="payRowAdd">Add Another</button></div>' : APP.payWait()) + '</div></div>';
  };
  const payRows = () => [].map.call(document.querySelectorAll('#payEd .po-ed'), r => ({ id: r.getAttribute('data-id'), title: r.querySelector('[name=po_title]').value, detail: r.querySelector('[name=po_detail]').value, note: r.querySelector('[name=po_note]').value }));
  const payKeep = () => { st.payDraft = payRows(); st.payDraftAt = location.hash; };
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#payEd')) payKeep(); });
  window.addEventListener('hashchange', () => { if (st.payDraft && st.payDraftAt !== location.hash) st.payDraft = null; });
  APP.actions.payRowAdd = () => { const ed = document.getElementById('payEd'); if (!ed) return; if (ed.querySelectorAll('.po-ed').length >= LH.money.MAX_OPTIONS) return APP.toast('Up to ' + LH.money.MAX_OPTIONS + ' payment options.'); ed.insertAdjacentHTML('beforeend', payRow({})); payKeep(); const t = ed.querySelectorAll('.po-ed [name=po_title]'); if (t.length) t[t.length - 1].focus(); };
  APP.actions.payRowDel = (el) => { const row = el.closest('.po-ed'), ed = document.getElementById('payEd'); if (ed.querySelectorAll('.po-ed').length > 1) row.remove(); else row.querySelectorAll('input').forEach(i => { i.value = ''; }); payKeep(); };
  const readForm = (f, secId) => {
    const sec = S.SECTIONS.filter(x => x.id === secId)[0], s = APP.settings(), changes = {};
    sec.fields.forEach(fl => {
      const el = f.elements[fl.key];
      if (fl.type === 'toggle') changes[fl.key] = !!(el && el.checked);
      else if (fl.type === 'choice') { const c = f.querySelector('[name="' + fl.key + '"]:checked') || el; if (c) changes[fl.key] = c.value; }
      else if (fl.type === 'slots') { const o = {}; S.SLOTS.forEach(sl => { o[sl.key] = Number(f.elements[fl.key + '.' + sl.key].value) || 0; }); changes[fl.key] = o; }
      else if (fl.type === 'limits') { const o = {}; S.POSITIONS.forEach(p => { o[p] = Number(f.elements[fl.key + '.' + p].value) || 0; }); changes[fl.key] = o; }
      else if (fl.type === 'partial') { const o = {}; LH.scoring.PARTIAL.forEach(c => { const box = f.elements[fl.key + '.' + c.key]; o[c.key] = !!(box && box.checked); }); changes[fl.key] = o; }
      else if (fl.type === 'fees') changes[fl.key] = String(el.value).split(/[,\s]+/).filter(Boolean).map(Number);
      else if (fl.type === 'payouts') changes[fl.key] = { champion: String(f.elements[fl.key + '.champion'].value).split(/[,\s]+/).filter(Boolean).map(Number), points: String(f.elements[fl.key + '.points'].value).split(/[,\s]+/).filter(Boolean).map(Number) };
      else if (fl.type === 'datetime') changes[fl.key] = el.value ? new Date(el.value).getTime() : null;
      else if (fl.type === 'image' || fl.type === 'scoring') return;
      else if (el) changes[fl.key] = el.value;
    });
    return changes;
  };
  APP.forms.settings = (f) => {
    const btn = f.querySelector('button[type=submit]'), ed = f.querySelector('#payEd[data-ready]'), shown = ed && !ed.closest('.hide');
    if (btn.disabled) return;
    // the payment options go to their own private place first (so a problem with them is said before anything saves)
    const first = shown ? (btn.disabled = true, APP.api('payOptions', { options: payRows() }).then(r => { const pi = st.payInfo; if (pi) pi.options = r.options; st.payDraft = null; })
      .catch(e => { APP.toast(e.message); throw e; }).finally(() => { btn.disabled = false; })) : Promise.resolve();
    return first.then(() => APP.run(btn, 'settings', { changes: readForm(f, f.getAttribute('data-sec')) }, 'Saved.')).catch(() => {});
  };
  // Show or hide fields as choices change ("Hours to vote" only when votes are on), and again after the page redraws
  // with someone's unsaved choices put back
  const showWhen = (f) => {
    const changes = readForm(f, f.getAttribute('data-sec')), s = U.clone(APP.settings());
    Object.keys(changes).forEach(k => U.deepSet(s, k, changes[k]));
    f.querySelectorAll('[data-when]').forEach(div => { const w = div.getAttribute('data-when'); div.classList.toggle('hide', !!w && !S.visible(s, { when: w })); });
  };
  const whenFor = (e) => { const f = e.target.closest && e.target.closest('form[data-form="settings"]'); if (f) showWhen(f); };
  document.addEventListener('change', whenFor);
  document.addEventListener('lh-restored', whenFor);
  APP.actions.pickColor = (el) => { const inp = document.querySelector('input[name="' + el.getAttribute('data-k') + '"]'); if (inp) inp.value = el.getAttribute('data-c'); };
  APP.actions.leagueLogo = () => APP.logoPicker(APP.settings().brand.logo, APP.settings().league.name, (logo) => APP.run(null, 'settings', { changes: { 'brand.logo': logo } }, 'Logo saved. It shows in the app, on the browser tab, and on the home screen.'));
  APP.actions.scoringEdit = () => {
    const s = APP.settings(), items = s.scoring.items, groups = U.groupBy(Object.keys(LH.scoring.STATS).map(k => ({ id: k, label: LH.scoring.STATS[k][0], group: LH.scoring.STATS[k][1] })), 'group');
    APP.dialog('Points for Each Stat', '<p class="muted">Leave a stat at 0 to ignore it. Negative numbers take points away.</p><form id="scF">' + LH.scoring.GROUPS.filter(g => groups[g]).map(g => '<h3>' + g + '</h3>' + groups[g].map(x =>
      '<label style="display:flex;gap:10px;align-items:center;margin:6px 0"><span style="flex:1">' + U.esc(x.label) + '</span><input class="input" style="width:110px;min-height:42px" type="number" step="0.01" name="' + x.id + '" value="' + (items[x.id] || 0) + '"></label>').join('')).join('') +
      '<button class="btn gold block" type="submit">Save Scoring</button></form>', { noFocus: true });
    document.getElementById('scF').onsubmit = (e) => { e.preventDefault(); const o = {}; [].forEach.call(e.target.elements, el => { if (el.name && Number(el.value)) o[el.name] = Number(el.value); }); APP.closeDialog(); APP.run(null, 'settings', { changes: { 'scoring.items': o } }, 'Scoring saved. New scores use it from now on.'); };
  };

  // ---- Share the app: the full link (with the league's Google address in it), a short TinyURL, and how to install
  APP.views.c_share = () => {
    const s = APP.settings(), full = APP.homeUrl(), short = s.data.shortUrl || '';
    const box = (url, label) => '<div class="card form"><h3 style="margin:0 0 8px">' + label + '</h3><input class="input" readonly value="' + U.esc(url) + '" onclick="this.select()"><div class="btns"><button class="btn sm" data-act="cCopy" data-v="' + U.esc(url) + '">Copy</button></div></div>';
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Share the App') + '<p class="sub intro">' + (s.league.public !== false ? 'Anyone with the link can see scores, standings, and the league’s pages without signing in. Managers sign in to see their team and make moves, so send each manager their invite link from Managers.' : 'Everyone has to sign in to see the league (the public page is off in League Settings, League). Send each manager their invite link from Managers.') + '</p>' +
      box(full, 'Your League’s Link') + (short ? box(short, 'Short Link') : '') +
      '<form data-form="cShort" class="card form"><h3 style="margin:0 0 4px">' + (short ? 'Make a Different Short Link' : 'Make a Short Link') + '</h3><p class="muted small" style="margin:0 0 8px">Uses TinyURL, which is free and needs no account. Pick a name, or leave it blank for random letters.</p><label class="field"><span>tinyurl.com/</span><input class="input" name="alias" placeholder="ourleague" autocapitalize="none" maxlength="30"></label><button class="btn gold" type="submit">Make the Short Link</button></form>' +
      '<p><a class="link" href="#install">How to Put the App on a Phone</a></p>';
  };
  APP.actions.cCopy = (el) => { const v = el.getAttribute('data-v'); (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Press and hold the link to copy it.')); };
  APP.forms.cShort = (f) => APP.run(f.querySelector('button'), 'shortLink', { alias: f.alias.value }, false).then(r => { APP.toast('Short link made: ' + r.url); return APP.refresh(true); }).catch(() => {});

  // ---- Teams and divisions
  APP.views.c_teams = () => {
    const b = APP.state.boot, divs = b.divisions || [];
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Teams & Divisions', 'Tap a logo to change it') + '<form data-form="teams">' +
      '<div class="card list te-list' + (divs.length ? ' has-div' : '') + '"><div class="te te-h"><span>Logo</span><span>Name</span><span>Short</span>' + (divs.length ? '<span>Division</span>' : '') + '</div>' +
      b.teams.map(t => '<div class="te"><button type="button" class="te-logo" data-act="cTeamLogo" data-id="' + t.id + '" aria-label="Change the logo for ' + U.esc(t.name) + '">' + APP.logo(t.id, 'md') + '</button>' +
        '<input class="input" name="name_' + t.id + '" value="' + U.esc(t.name) + '" maxlength="40" aria-label="Team name">' +
        '<input class="input" name="abbrev_' + t.id + '" value="' + U.esc(t.abbrev) + '" maxlength="4" aria-label="Short name, up to 4 letters">' +
        (divs.length ? '<select class="input" name="div_' + t.id + '" aria-label="Division"><option value="">None</option>' + divs.map(d => '<option value="' + d.id + '"' + (t.division === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>').join('') + '</select>' : '') + '</div>').join('') + '</div>' +
      APP.section('Divisions') + '<div class="card form"><label class="field" style="margin:0"><span>Division names, separated by commas</span><input class="input" name="divs" value="' + U.esc(divs.map(d => d.name).join(', ')) + '"><small>Leave it blank for no divisions.</small></label></div>' +
      '<button class="btn gold block" type="submit" style="margin-top:12px">Save</button></form>';
  };
  APP.forms.teams = (f) => {
    const b = APP.state.boot, names = String(f.divs.value).split(',').map(x => x.trim()).filter(Boolean);
    // a division keeps its id (and its teams) by its name, whatever the capitals or spaces at the ends; the Google side
    // works out the rest (a renamed division keeps its place, a new one gets a new id)
    const norm = (x) => String(x || '').trim().toLowerCase();
    const divs = names.map(n => { const old = (b.divisions || []).filter(d => norm(d.name) === norm(n))[0]; return old ? { id: old.id, name: n } : { name: n }; });
    const teams = b.teams.map(t => ({ id: t.id, name: f['name_' + t.id].value, abbrev: f['abbrev_' + t.id].value, division: f['div_' + t.id] ? f['div_' + t.id].value : t.division }));
    APP.run(f.querySelector('button[type=submit]'), 'teams', { divisions: divs, teams }, 'Saved.');
  };
  APP.actions.cTeamLogo = (el) => { const id = el.getAttribute('data-id'); APP.logoPicker(APP.team(id).logo, APP.team(id).name, (logo) => APP.run(null, 'teams', { teams: [{ id, logo }] }, 'Logo saved.'), id); };

  // ---- Managers
  APP.views.c_managers = () => {
    if (!st.users) { APP.api('users').then(r => { st.users = r; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers') + '<div class="loading"><span class="spin"></span>Loading managers…</div>'; }
    const b = APP.state.boot, users = st.users.users;
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers', 'Send each manager an invite link, or make a login for them') + '<div class="card list cmg-list">' +
      b.teams.map(t => { const us = users.filter(u => u.teams.indexOf(t.id) > -1);
        return '<div class="cmg"><div class="cmg-t">' + APP.logo(t.id, 'sm') + '<b class="tn">' + U.esc(t.name) + '</b><span class="cmg-b"><button class="btn sm" data-act="cInvite" data-team="' + t.id + '">Invite Link</button><button class="btn sm" data-act="cAddUser" data-team="' + t.id + '">Make a Login</button></span></div>' +
          (us.length ? us.map(u => '<div class="cmg-u"><span class="tn">' + U.esc(u.name) + ' <span class="muted">(' + U.esc(u.username) + (u.role === 'commish' ? ', commissioner' : '') + ')</span></span><span class="cmg-b"><button class="btn sm" data-act="cTemp" data-id="' + u.id + '">Temporary Password</button>' + (u.role !== 'commish' ? '<button class="btn sm" data-act="cRemove" data-id="' + u.id + '">Remove</button>' : '') + '</span></div>').join('') : '<div class="cmg-u muted">No manager yet</div>') + '</div>'; }).join('') + '</div>';
  };
  APP.actions.cInvite = (el) => APP.api('invite', { team: el.getAttribute('data-team') }).then(r => {
    const home = APP.homeUrl(), link = home + (home.indexOf('?') > -1 ? '&' : '?') + 'join=' + r.code;
    APP.dialog('Invite Link', '<p>Send this to the manager of <b>' + U.esc(APP.team(el.getAttribute('data-team')).name) + '</b>. It works once, for 60 days.</p><input class="input" readonly value="' + U.esc(link) + '" onclick="this.select()"><div class="btns"><button class="btn gold" id="cpy">Copy the Link</button></div>');
    document.getElementById('cpy').onclick = () => { navigator.clipboard.writeText(link).then(() => APP.toast('Copied.')); };
  }).catch(e => APP.toast(e.message));
  APP.actions.cAddUser = (el) => {
    const team = el.getAttribute('data-team');
    APP.dialog('Make a Login', '<form id="auF"><p class="muted">For ' + U.esc(APP.team(team).name) + '. You’ll get a temporary password to give them, and they pick their own when they first sign in.</p><label class="field"><span>Their name</span><input class="input" name="name" required></label><label class="field"><span>Username</span><input class="input" name="username" required minlength="3" autocapitalize="none"></label><label class="field"><span>Email (optional)</span><input class="input" name="email" type="email"></label><button class="btn gold block" type="submit">Make the Login</button></form>');
    document.getElementById('auF').onsubmit = (e) => { e.preventDefault(); const d = APP.formData(e.target); d.team = team; APP.api('addUser', d).then(r => { st.users = null; APP.dialog('Login Made', '<p>Username: <b>' + U.esc(d.username) + '</b><br>Temporary password: <b style="font-size:1.3rem;user-select:all">' + U.esc(r.password) + '</b></p><p class="muted">Give these to ' + U.esc(d.name) + '. They’ll pick their own password when they sign in.</p>'); APP.render(); }).catch(er => APP.toast(er.message)); };
  };
  APP.actions.cTemp = (el) => APP.confirm('Give a Temporary Password?', 'Their current password stops working, and they’ll pick a new one when they sign in.', 'Yes').then(y => { if (y) APP.api('tempPassword', { uid: el.getAttribute('data-id') }).then(r => APP.dialog('Temporary Password', '<p>Give them this: <b style="font-size:1.4rem;user-select:all">' + U.esc(r.password) + '</b></p>')).catch(e => APP.toast(e.message)); });
  APP.actions.cRemove = (el) => APP.confirm('Remove This Manager?', 'They’ll be signed out and can’t sign in again. Their team stays.', 'Remove', true).then(y => { if (y) APP.api('userSet', { uid: el.getAttribute('data-id'), remove: true }).then(() => { st.users = null; APP.render(); }).catch(e => APP.toast(e.message)); });

  // ---- The commissioner's fixes. Every one shows in Activity (with the note, for everyone to see), skips waivers,
  // limits, and locks, and can reach back to any week that's been played.
  const fromEspn = () => APP.onEspn() || !!APP.settings().data.mirror;
  const toolHead = (title, sub) => APP.back('#commish', 'Commissioner Tools') + APP.title(title, sub);
  const noteBox = (ph) => '<label class="field"><span>Note for the league (optional)</span><textarea class="input" name="note" maxlength="300" placeholder="' + U.esc(ph || 'Why you made this change') + '"></textarea><small>Everyone sees it in Activity.</small></label>';
  const curTeam = () => { const b = APP.state.boot; return st.cteam && b.teams.some(t => t.id === st.cteam) ? st.cteam : b.teams[0].id; };
  const teamPick = (team) => '<label class="field"><span>Team</span><select class="input" data-change="cTeam">' + APP.state.boot.teams.map(t => '<option value="' + t.id + '"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>';
  APP.actions.cTeam = (el) => { st.cteam = el.value; APP.render(); };
  const fixed = (msg) => () => { APP.closeDialog(); APP.afterFix(); APP.toast(msg); APP.render(); };
  // the weeks that have been played (finished ones, and this one)
  const playedWeeks = () => {
    const b = APP.state.boot, s = APP.settings(), out = [], cur = b.week.current, last = LH.settings.lastWeek(s);
    for (let w = s.schedule.startWeek; w <= last; w++) if (cur != null ? w <= cur : (b.results || {})[w] || (b.finals || {})[w]) out.push(w);
    return b.preseason ? [] : out;
  };
  const weekPick = (weeks, w, act) => '<label class="field"><span>Week</span><select class="input" data-change="' + act + '">' + weeks.slice().reverse().map(x => '<option value="' + x + '"' + (x === w ? ' selected' : '') + '>Week ' + x + (x === APP.state.boot.week.current ? ' (This Week)' : '') + '</option>').join('') + '</select></label>';
  // a week's lineups and scores: this week's from what the app has, a finished week's asked for (null while it comes)
  const weekOf = (w) => {
    const b = APP.state.boot;
    if (w === b.week.current && (b.week.shown === w || !b.week.shown)) return { week: w, scores: b.scores || {}, live: true };
    return APP.weekData(w);
  };
  const loading = (what) => '<div class="loading"><span class="spin"></span>' + U.esc(what || 'Loading…') + '</div>';
  const pName = (p) => U.esc(p.n) + ' <span class="muted">(' + U.esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + ')</span>';

  // ---- Rosters & Transactions: add or drop for any team, change its transaction count, undo a move
  APP.views.c_moves = () => {
    const b = APP.state.boot, s = APP.settings(), team = curTeam(), espn = fromEspn();
    const order = S.SLOTS.map(x => x.key), roster = (b.rosters[team] || []).slice().sort((x, y) => order.indexOf(x.slot) - order.indexOf(y.slot));
    if (!st.txCounts && !st.txAsk) { st.txAsk = 1; APP.api('txCounts').then(r => { st.txCounts = r.counts; }).catch(e => APP.toast(e.message)).then(() => { st.txAsk = 0; APP.render(); }); }
    const moves = (st.teamMoves || {})[team];
    if (!espn && !moves && !(st.tmAsk || {})[team]) {
      (st.tmAsk = st.tmAsk || {})[team] = 1;
      APP.api('activity', { team, page: 1 }).then(r => { st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players || {}); (st.teamMoves = st.teamMoves || {})[team] = r.tx || []; })
        .catch(e => APP.toast(e.message)).then(() => { delete st.tmAsk[team]; APP.render(); });
    }
    const c = (st.txCounts || {})[team];
    const rows = roster.map(e => { const p = APP.player(e.id); return '<div class="row"><span class="slot">' + U.esc(APP.slot(e.slot)) + '</span><div class="grow"><div class="name">' + U.esc(p.n) + '</div><div class="sub">' + U.esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + '</div></div><button class="btn sm" data-act="cDrop" data-id="' + e.id + '">Drop</button></div>'; }).join('');
    const count = '<div class="card form"><p>' + (c ? '<b>' + (c.moves + c.trades) + '</b> this season: ' + U.plural(c.moves, 'pickup') + ' and ' + U.plural(c.trades, 'trade') + (s.money.enabled ? ', with ' + APP.money(c.fees) + ' in fees' : '') + '.' : 'Loading the count…') + '</p>' +
      '<p class="muted small">Changing the count leaves the moves in Activity as they are' + (s.money.enabled ? '. The fees follow the new count' : '') + '.</p><div class="btns"><button class="btn" data-act="cCount"' + (c ? '' : ' disabled') + '>Change the Count</button></div></div>';
    let undo;
    if (espn) undo = '<div class="card form"><p class="muted small" style="margin:0">Your league’s moves come from ESPN, so undo a move there. You can still change a team’s count here.</p></div>';
    else if (!moves) undo = loading('Loading the moves…');
    else {
      const list = moves.filter(t => APP.canUndo(t) || (t.undone && ['add', 'claim', 'drop', 'trade'].indexOf(t.type) > -1)).filter(t => t.type !== 'trade' || t.team === team).slice(0, 25);
      undo = list.length ? '<div class="card list acts">' + list.map(t => {
        const how = { add: 'Free Agent', claim: 'Waiver', drop: 'Drop', trade: 'Trade' }[t.type];
        const desc = [(t.adds || []).length ? 'Added ' + APP.and(t.adds.map(id => APP.player(id).n)) : '', (t.drops || []).length ? 'dropped ' + APP.and(t.drops.map(id => APP.player(id).n)) : ''].filter(Boolean).join(', ');
        return '<div class="item two cm-mv"><div><div class="tn">' + U.esc(desc.charAt(0).toUpperCase() + desc.slice(1) || 'Move') + '</div><div class="t2">' + U.esc(how + ', ' + U.when(t.at, { date: true }).replace(/,[^,]*$/, '')) + (t.type === 'trade' && t.other ? U.esc(', with ' + APP.team(t.other).name) : '') + '</div></div>' +
          (t.undone ? '<span class="act-tag off">Undone</span>' : '<button class="btn sm" data-act="cUndo" data-id="' + U.esc(t.id) + '">Undo</button>') + '</div>';
      }).join('') + '</div>' : '<div class="card empty"><p class="sub">No moves to undo yet.</p></div>';
    }
    return toolHead('Rosters & Transactions', 'Every change shows in Activity, with your note') + teamPick(team) +
      APP.section('Roster', 'Drop a player, or add one (from free agents or another team)') + '<div class="rows">' + (rows || '<div class="row"><div class="grow faint">Nobody on this team yet.</div></div>') + '</div>' +
      '<form data-form="cAdd" data-live class="card form"><label class="field"><span>Add a player (type a name, then pick)</span><input class="input" name="q" placeholder="Player name"></label><button class="btn" type="submit">Find</button></form>' +
      APP.section('Transactions', 'Pickups and trades this season') + count +
      APP.section('Undo a Move', espn ? '' : 'The players go back where they were') + undo;
  };
  APP.actions.cDrop = (el) => {
    const team = curTeam(), id = Number(el.getAttribute('data-id')), p = APP.player(id);
    APP.dialog('Drop ' + p.n + '?', '<form data-form="cMoveF" data-drop="' + id + '"><p>' + U.esc(p.n) + ' leaves ' + U.esc(APP.team(team).name) + ' and is a free agent right away.</p>' + noteBox('Why you’re dropping them') + '<button class="btn danger block" type="submit">Drop Them</button></form>', { noFocus: true });
  };
  APP.forms.cAdd = (f) => APP.api('players', { q: f.q.value, show: 'all', limit: 10 }).then(r => {
    const team = curTeam();
    st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players.reduce((o, p) => { o[p.id] = { n: p.n, pos: p.pos, tm: p.tm }; return o; }, {}));
    APP.dialog('Add to ' + APP.team(team).name, r.players.length ? '<div class="rows">' + r.players.map(p => '<div class="row tap" data-act="cAddOne" data-id="' + p.id + '" role="button" tabindex="0"><div class="grow"><div class="name">' + U.esc(p.n) + '</div><div class="sub">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.status !== 'free' && p.status !== 'waivers' ? ', on ' + APP.team(p.status).name : '')) + '</div></div></div>').join('') + '</div>' : '<p class="sub">Nobody by that name.</p>');
  }).catch(e => APP.toast(e.message));
  APP.actions.cAddOne = (el) => {
    const team = curTeam(), id = Number(el.getAttribute('data-id')), p = APP.player(id);
    const money = APP.settings().money.enabled;
    APP.dialog('Add ' + p.n + '?', '<form data-form="cMoveF" data-add="' + id + '"><p>' + U.esc(p.n) + ' joins ' + U.esc(APP.team(team).name) + ' on the bench (from another team, if one has them). Drop someone after if the roster is too big.</p>' +
      '<label class="check"><input type="checkbox" name="count"><span><b>Count it toward ' + U.esc(APP.team(team).name) + '’s transactions</b><br><span class="muted small">Like a pickup they made themselves' + (money ? ', with its fee' : '') + '. Leave this off for a fix that shouldn’t count.</span></span></label>' +
      noteBox('Why you’re adding them') + '<button class="btn gold block" type="submit">Add Them</button></form>', { noFocus: true });
  };
  APP.forms.cMoveF = (f) => {
    const add = f.getAttribute('data-add'), drop = f.getAttribute('data-drop');
    return APP.run(f.querySelector('button[type=submit]'), 'commishMove', { team: curTeam(), adds: add ? [Number(add)] : [], drops: drop ? [Number(drop)] : [], note: f.note.value, count: !!(f.count && f.count.checked) }, false).then(fixed(add ? 'Added. It’s in Activity.' : 'Dropped. It’s in Activity.')).catch(() => {});
  };
  APP.actions.cUndo = (el) => {
    const list = (st.teamMoves || {})[curTeam()] || [], t = list.filter(x => x.id === el.getAttribute('data-id'))[0];
    if (!t) return;
    APP.state.actOpen = { t, list };
    APP.dialog(t.type === 'trade' ? 'Undo This Trade?' : 'Undo This Move?', APP.undoForm(t, list), { noFocus: true });
  };
  APP.actions.cCount = () => {
    const team = curTeam(), c = (st.txCounts || {})[team], s = APP.settings();
    if (!c) return;
    APP.dialog('Change ' + APP.team(team).name + '’s Transactions', '<form data-form="cCountF"><p>They have <b>' + (c.moves + c.trades) + '</b> this season (' + U.plural(c.moves, 'pickup') + ' and ' + U.plural(c.trades, 'trade') + ')' + (s.money.enabled ? ', with ' + APP.money(c.fees) + ' in fees' : '') + '.</p>' +
      '<label class="field"><span>New count</span><input class="input" name="count" type="number" inputmode="numeric" min="' + c.trades + '" step="1" value="' + (c.moves + c.trades) + '" required></label>' +
      '<p class="muted small">The moves stay in Activity as they are. ' + (s.money.enabled ? 'Fewer takes back the fees of their latest pickups; more adds fees like new pickups would.' : 'The count is what pickup limits go by.') + '</p>' +
      noteBox('Why the count changes') + '<button class="btn gold block" type="submit">Save the Count</button></form>');
  };
  APP.forms.cCountF = (f) => APP.run(f.querySelector('button[type=submit]'), 'txCount', { team: curTeam(), count: f.count.value === '' ? '' : Number(f.count.value), note: f.note.value }, false).then(fixed('Saved. It’s in Activity.')).catch(() => {});

  // ---- Lineups: any week's, this week's or a finished one's (that week's score changes with it)
  APP.views.c_lineups = () => {
    const s = APP.settings(), team = curTeam(), weeks = playedWeeks();
    const head = toolHead('Lineups', 'Change any week’s lineup. A finished week’s score changes with it, and it shows in Activity.');
    if (!weeks.length) return head + '<div class="card empty"><p class="sub">No weeks have been played yet.</p></div>';
    const w = st.clWeek && weeks.indexOf(st.clWeek) > -1 ? st.clWeek : weeks[weeks.length - 1], cur = w === APP.state.boot.week.current;
    const picks = '<div class="cm-picks">' + weekPick(weeks, w, 'clWeek') + teamPick(team) + '</div>';
    if (cur && fromEspn()) return head + picks + '<div class="card form"><p>This week’s lineups come from ESPN, so change this one there. Pick a finished week to change it here.</p></div>';
    if (LH.settings.bestBallWeek(s, w)) return head + picks + '<div class="card form"><p>Lineups set themselves in week ' + w + ': each team’s best possible lineup counts, so there’s nothing to change.</p></div>';
    const d = weekOf(w);
    if (!d) return head + picks + loading('Loading the week…');
    if (d.error) return head + picks + '<div class="err">' + U.esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    const sc = (d.scores || {})[team];
    if (!sc || sc.noPlayers) return head + picks + '<div class="card form"><p>Only the final scores were kept for week ' + w + '.</p><p><a class="link" href="#commish/scores">Change a team’s score instead</a></p></div>';
    const players = (sc.starters || []).filter(p => p && p.id).concat(sc.bench || []);
    Object.assign(APP.state.boot.players, d.players || {});
    const opts = (p) => S.SLOTS.filter(sl => sl.bench || (sl.ir && s.roster.slots.IR) || (s.roster.slots[sl.key] && LH.lineup.fits(p.pos, sl.key)))
      .map(sl => '<option value="' + sl.key + '"' + (sl.key === p.slot ? ' selected' : '') + '>' + U.esc(sl.bench ? 'Bench' : APP.slot(sl.key)) + '</option>').join('');
    const rows = players.map(p => '<div class="row"><div class="grow"><div class="name">' + pName(p) + '</div><div class="sub">' + (p.started || !cur ? APP.pts(p.a) + ' points' : 'Hasn’t played yet') + '</div></div>' +
      '<select class="input cm-slot" name="slot_' + p.id + '" data-pts="' + U.num(p.a) + '" aria-label="Spot for ' + U.esc(p.n) + '">' + opts(p) + '</select></div>').join('');
    const manual = sc.manual ? '<p class="notice">You set this team’s week ' + w + ' score (' + APP.pts(sc.actual) + '), so a new lineup won’t change it until you go back to the players’ points in Scores & Stats.</p>' : '';
    return head + picks + manual + '<form data-form="cLineup" data-team="' + team + '" data-week="' + w + '"><div class="rows">' + rows + '</div>' +
      '<p class="cm-total">Score: <b id="clTotal">' + APP.pts(sc.actual) + '</b>' + (cur ? ' <span class="muted small">(so far)</span>' : '') + '</p>' +
      noteBox('Why the lineup changes') + '<button class="btn gold block" type="submit">Save the Lineup</button></form>';
  };
  APP.actions.clWeek = (el) => { st.clWeek = Number(el.value); APP.render(); };
  // the score as the spots are changed (the starters' points)
  const lineupTotal = (f) => {
    const out = document.getElementById('clTotal'); if (!f || !out) return;
    let sum = 0; f.querySelectorAll('select.cm-slot').forEach(x => { if (LH.lineup.isStarter(x.value)) sum += Number(x.getAttribute('data-pts')) || 0; });
    out.textContent = APP.pts(Math.round(sum * 100) / 100);
  };
  const lineupForm = (e) => { const f = e.target && e.target.closest && e.target.closest('form[data-form="cLineup"]'); if (f) lineupTotal(f); };
  document.addEventListener('change', lineupForm);
  document.addEventListener('lh-restored', () => lineupTotal(document.querySelector('form[data-form="cLineup"]')));
  APP.forms.cLineup = (f) => {
    const w = Number(f.getAttribute('data-week')), team = f.getAttribute('data-team'), cur = w === APP.state.boot.week.current;
    const roster = [].map.call(f.querySelectorAll('select.cm-slot'), x => ({ id: Number(x.name.slice(5)), slot: x.value }));
    return APP.run(f.querySelector('button[type=submit]'), 'commishLineup', Object.assign({ team, roster, note: f.note.value }, cur ? {} : { week: w }), false)
      .then(() => { APP.afterFix(); APP.toast('Lineup saved. It’s in Activity.'); f.reset(); APP.render(); }).catch(() => {});
  };

  // ---- Scores & Stats: a team's score for a week, a player's stats (or points), or a week scored again
  APP.views.c_scores = () => {
    const b = APP.state.boot, s = APP.settings(), weeks = playedWeeks();
    const head = toolHead('Scores & Stats', 'Change a team’s score or a player’s stats for any week played. Standings, Total Points, and money follow, and it shows in Activity.');
    if (!weeks.length) return head + '<div class="card empty"><p class="sub">No weeks have been played yet.</p></div>';
    const w = st.csWeek && weeks.indexOf(st.csWeek) > -1 ? st.csWeek : weeks[weeks.length - 1], d = weekOf(w);
    const picks = '<div class="cm-picks">' + weekPick(weeks, w, 'csWeek') + '</div>';
    if (!d) return head + picks + loading('Loading the week…');
    if (d.error) return head + picks + '<div class="err">' + U.esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    Object.assign(APP.state.boot.players, d.players || {});
    const scores = d.scores || {}, onlyFinals = b.teams.some(t => (scores[t.id] || {}).noPlayers);
    const teamRows = b.teams.slice().sort((x, y) => U.num((scores[y.id] || {}).actual) - U.num((scores[x.id] || {}).actual)).map(t => {
      const sc = scores[t.id] || {};
      return '<div class="item two"><div class="tw">' + APP.logo(t.id, 'sm') + '<div><div class="tn">' + U.esc(t.name) + '</div><div class="t2">' + (sc.manual ? 'Set by you' : sc.noPlayers ? 'Final score' : 'Players’ points') + '</div></div></div>' +
        '<div class="cm-sc"><b>' + APP.pts(sc.actual) + '</b><button class="btn sm" data-act="csTeam" data-team="' + t.id + '">Change</button></div></div>';
    }).join('');
    const final = !!(b.finals || {})[w] || (b.week.current != null && w < b.week.current);
    const find = onlyFinals ? '<div class="card form"><p class="muted small" style="margin:0">Only the final scores were kept for week ' + w + ', so there are no player stats to change.</p></div>' :
      '<div class="card form"><label class="field" style="margin:0"><span>Find a player in a week ' + w + ' lineup</span><input class="input" id="csQ" placeholder="Player name" autocomplete="off" value="' + U.esc(st.csQ || '') + '"></label><div id="csList">' + playerHits(d, st.csQ) + '</div></div>';
    const again = final && !onlyFinals ? APP.section('Score the Week Again', 'From the latest stats, for example after ESPN corrects one') + '<div class="card form"><p class="muted small">Teams whose scores change show in Activity. Scores and stats you set stay as you set them.</p><div class="btns"><button class="btn" data-act="csRescore" data-week="' + w + '">Score Week ' + w + ' Again</button></div></div>' : '';
    return head + picks + APP.section('Team Scores', 'Week ' + w + (final ? ', final' : ', so far')) + '<div class="card list cm-scores">' + teamRows + '</div>' +
      APP.section('Player Stats', 'Change a player’s stats, or set their points') + find + again;
  };
  APP.actions.csWeek = (el) => { st.csWeek = Number(el.value); st.csQ = ''; APP.render(); };
  // everyone in that week's lineups whose name has what's typed (2 letters or more), best scores first
  const weekPlayers = (d) => {
    const out = [];
    Object.keys(d.scores || {}).forEach(team => { const sc = d.scores[team]; (sc.starters || []).filter(p => p && p.id).forEach(p => out.push(Object.assign({}, p, { team, bench: false }))); (sc.bench || []).forEach(p => out.push(Object.assign({}, p, { team, bench: true }))); });
    return out;
  };
  const playerHits = (d, q) => {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return '<p class="muted small" style="margin:8px 0 0">Type at least 2 letters of their name.</p>';
    const hits = weekPlayers(d).filter(p => String(p.n || '').toLowerCase().indexOf(q) > -1).sort((x, y) => U.num(y.a) - U.num(x.a)).slice(0, 12);
    if (!hits.length) return '<p class="muted small" style="margin:8px 0 0">Nobody by that name in a lineup that week.</p>';
    return '<div class="rows" style="margin-top:8px">' + hits.map(p => '<div class="row tap" data-act="csPlayer" data-id="' + p.id + '" data-team="' + U.esc(p.team) + '" role="button" tabindex="0"><div class="grow"><div class="name">' + pName(p) + '</div><div class="sub">' + U.esc(APP.team(p.team).name + (p.bench ? ', Bench' : '')) + (p.fx ? ', changed by you' : '') + '</div></div><b>' + APP.pts(p.a) + '</b></div>').join('') + '</div>';
  };
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'csQ') { st.csQ = e.target.value; const d = weekOf(shownWeek()); const el = document.getElementById('csList'); if (el && d && !d.error) el.innerHTML = playerHits(d, st.csQ); }
    const f = e.target && e.target.closest && e.target.closest('form[data-form="csStatsF"]'); if (f) statsTotal(f);
  });
  // (the week whose players the search looks through: the one on screen)
  const shownWeek = () => { const weeks = playedWeeks(); return st.csWeek && weeks.indexOf(st.csWeek) > -1 ? st.csWeek : weeks[weeks.length - 1]; };
  APP.actions.csTeam = (el) => {
    const w = shownWeek(), d = weekOf(w), team = el.getAttribute('data-team'), sc = ((d || {}).scores || {})[team];
    if (!sc) return;
    const players = U.round(U.sum((sc.starters || []).filter(p => p && p.id), p => U.num(p.a)), 2);
    const now = sc.manual ? 'Now ' + APP.pts(sc.actual) + ', set by you (its players’ points add up to ' + APP.pts(players) + ').' : sc.noPlayers ? 'Now ' + APP.pts(sc.actual) + '. Only the final scores were kept for this week.' : 'Now ' + APP.pts(sc.actual) + ', from its players’ points.';
    APP.dialog('Change ' + APP.team(team).name + '’s Week ' + w + ' Score', '<form data-form="csScoreF" data-team="' + U.esc(team) + '" data-week="' + w + '"><p>' + U.esc(now) + '</p>' +
      '<label class="field"><span>New score</span><input class="input" name="score" type="number" inputmode="decimal" step="0.01" value="' + U.num(sc.actual) + '" required></label>' +
      '<p class="muted small">It stays this way, even if the players’ stats change later' + (sc.noPlayers ? '' : ', until you go back to the players’ points') + '. Matchups, standings, and money follow it.</p>' +
      noteBox('Why the score changes') + '<button class="btn gold block" type="submit">Save the Score</button>' +
      (sc.manual ? '<button type="button" class="btn block" style="margin-top:8px" data-act="csScoreBack" data-team="' + U.esc(team) + '" data-week="' + w + '">Go Back to the Players’ Points</button>' : '') + '</form>');
  };
  APP.forms.csScoreF = (f) => APP.run(f.querySelector('button[type=submit]'), 'fixScore', { team: f.getAttribute('data-team'), week: Number(f.getAttribute('data-week')), score: f.score.value === '' ? '' : Number(f.score.value), note: f.note.value }, false).then(fixed('Score saved. It’s in Activity.')).catch(() => {});
  APP.actions.csScoreBack = (el) => { const f = el.closest('form'); APP.run(el, 'fixScore', { team: el.getAttribute('data-team'), week: Number(el.getAttribute('data-week')), clear: true, note: f && f.note ? f.note.value : '' }, false).then(fixed('Back to the players’ points. It’s in Activity.')).catch(() => {}); };
  // A player's stats for the week: each stat that scored (and any other the league scores, added from the list), the
  // points as they're changed, or the points set outright
  const statRow = (k, v, s) => '<label class="cm-stat"><span>' + U.esc(LH.scoring.label(k)) + '<small>' + U.esc(String(Math.round(U.num(s.scoring.items[k]) * 100) / 100) + ' each') + '</small></span><input class="input" name="s_' + k + '" type="number" inputmode="decimal" step="any" value="' + U.num(v) + '"></label>';
  APP.actions.csPlayer = (el) => {
    const s = APP.settings(), w = shownWeek(), d = weekOf(w), id = Number(el.getAttribute('data-id')), team = el.getAttribute('data-team');
    const p = d && weekPlayers(d).filter(x => Number(x.id) === id && x.team === team)[0];
    if (!p) return;
    const sa = p.sa || {}, listed = (LH.scoring.breakdown(sa, s.scoring) || []).map(r => String(r[0])), others = Object.keys(s.scoring.items).filter(k => s.scoring.items[k] && listed.indexOf(k) < 0);
    st.csStats = { p, team, w, sa };
    APP.dialog(p.n + ', Week ' + w, '<form data-form="csStatsF" data-id="' + id + '" data-week="' + w + '"><p class="sub" style="margin-top:0">' + U.esc(APP.team(team).name + (p.bench ? ', Bench' : ', ' + APP.slot(p.slot))) + '</p>' +
      '<p>Points: <b id="csPts">' + APP.pts(p.a) + '</b>' + (p.fx ? ' <span class="muted small">(changed by you)</span>' : '') + '</p>' +
      '<div id="csRows">' + (listed.length ? listed.map(k => statRow(k, sa[k], s)).join('') : '<p class="muted small" id="csNone">No stats that score yet.</p>') + '</div>' +
      (others.length ? '<label class="field"><span>Add a stat</span><select class="input" data-change="csAddStat"><option value="">Choose one</option>' + others.map(k => '<option value="' + k + '">' + U.esc(LH.scoring.label(k)) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>Or set the points</span><input class="input" name="pts" type="number" inputmode="decimal" step="0.01" value="' + (p.fx === 'pts' ? U.num(p.a) : '') + '" placeholder="Leave blank to go by the stats"></label>' +
      noteBox('Why the stats change') + '<button class="btn gold block" type="submit">Save</button>' +
      (p.fx ? '<button type="button" class="btn block" style="margin-top:8px" data-act="csStatsBack" data-id="' + id + '" data-week="' + w + '">Go Back to ESPN’s Stats</button>' : '') + '</form>', { noFocus: true });
  };
  APP.actions.csAddStat = (el) => {
    const k = el.value, rows = document.getElementById('csRows'); if (!k || !rows) return;
    const none = document.getElementById('csNone'); if (none) none.remove();
    if (!rows.querySelector('[name="s_' + k + '"]')) rows.insertAdjacentHTML('beforeend', statRow(k, 0, APP.settings()));
    el.querySelector('option[value="' + k + '"]').remove(); el.value = '';
    const inp = rows.querySelector('[name="s_' + k + '"]'); if (inp) inp.focus();
  };
  // the stat line as it will be saved: the player's whole line, with the stats changed here
  const statsOf = (f) => { const x = Object.assign({}, (st.csStats || {}).sa || {}); [].forEach.call(f.querySelectorAll('input[name^="s_"]'), i => { const k = i.name.slice(2), v = Number(i.value); if (isFinite(v) && v) x[k] = v; else delete x[k]; }); return x; };
  const statsTotal = (f) => {
    const out = document.getElementById('csPts'); if (!out) return;
    const set = f.pts && f.pts.value !== '' ? Number(f.pts.value) : null;
    out.textContent = APP.pts(set != null && isFinite(set) ? set : LH.scoring.points(statsOf(f), APP.settings().scoring));
  };
  APP.forms.csStatsF = (f) => APP.run(f.querySelector('button[type=submit]'), 'fixStats', { week: Number(f.getAttribute('data-week')), player: Number(f.getAttribute('data-id')), stats: statsOf(f), pts: f.pts.value === '' ? '' : Number(f.pts.value), note: f.note.value }, false)
    .then(fixed('Saved. Their teams’ scores follow, and it’s in Activity.')).catch(() => {});
  APP.actions.csStatsBack = (el) => { const f = el.closest('form'); APP.run(el, 'fixStats', { week: Number(el.getAttribute('data-week')), player: Number(el.getAttribute('data-id')), clear: true, note: f && f.note ? f.note.value : '' }, false).then(fixed('Back to ESPN’s stats. It’s in Activity.')).catch(() => {}); };
  APP.actions.csRescore = (el) => APP.run(el, 'rescore', { week: Number(el.getAttribute('data-week')) }, false).then(r => { APP.afterFix(); APP.toast(r.changed ? (r.changed === 1 ? '1 team’s score changed' : r.changed + ' teams’ scores changed') + '. It’s in Activity.' : 'No scores changed.'); APP.render(); }).catch(() => {});

  // ---- Waivers & Trades: claims now, the waiver order, bidding budgets, and trades waiting
  APP.views.c_process = () => {
    const b = APP.state.boot, s = APP.settings(), espn = fromEspn();
    // (the order as it's being changed here, until it's saved or the league's own order changes)
    const sig = (b.order || []).join();
    if (!st.cOrder || st.cOrderSig !== sig || st.cOrder.length !== b.teams.length) { st.cOrder = (b.order && b.order.length === b.teams.length ? b.order : b.teams.map(t => t.id)).slice(); st.cOrderSig = sig; }
    const head = toolHead('Waivers & Trades');
    if (espn) return head + '<div class="card form"><p>Your league’s waivers and trades happen on ESPN, so change them there.</p></div>';
    const run = '<div class="card form"><p>Waivers run by themselves every day at ' + ((s.waivers.hour % 12) || 12) + (s.waivers.hour < 12 ? ' AM' : ' PM') + ' Eastern. You can run them now.</p><button class="btn gold" data-act="cWaivers">Process Waiver Claims Now</button></div>';
    const order = '<form data-form="cOrder" class="card form"><div class="rows cm-order">' + st.cOrder.map((id, i) => '<div class="row"><span class="slot">' + (i + 1) + '</span><div class="grow"><div class="name">' + U.esc(APP.team(id).name) + '</div></div>' +
      '<button type="button" class="btn sm" data-act="cOrdMove" data-i="' + i + '" data-d="-1"' + (i ? '' : ' disabled') + ' aria-label="Move up">Up</button><button type="button" class="btn sm" data-act="cOrdMove" data-i="' + i + '" data-d="1"' + (i < st.cOrder.length - 1 ? '' : ' disabled') + ' aria-label="Move down">Down</button></div>').join('') + '</div>' +
      noteBox('Why the order changes') + '<button class="btn gold block" type="submit"' + (st.cOrder.join() === (b.order || []).join() ? ' disabled' : '') + '>Save the Order</button></form>';
    const faab = s.waivers.type === 'faab' && b.faab ? APP.section('Waiver Budgets', 'What each team has left to bid') + '<form data-form="cFaab" class="card form">' + b.teams.map(t => '<label class="field cm-faab"><span>' + U.esc(t.name) + '</span><input class="input" name="f_' + t.id + '" type="number" inputmode="decimal" min="0" step="1" value="' + U.num(b.faab[t.id]) + '"></label>').join('') +
      noteBox('Why the budgets change') + '<button class="btn gold block" type="submit">Save the Budgets</button></form>' : '';
    return head + run + APP.section('Waiver Order', 'First in line first') + order + faab + '<p>Trades waiting for you are on the <a href="#trades">Trades</a> page.</p>';
  };
  APP.actions.cWaivers = (el) => APP.run(el, 'waiversNow', {}, false).then(r => APP.toast(r.results ? U.plural(r.results, 'claim') + ' processed.' : 'No claims were due.')).catch(() => {});
  APP.actions.cOrdMove = (el) => { const i = Number(el.getAttribute('data-i')), j = i + Number(el.getAttribute('data-d')), o = st.cOrder; if (j < 0 || j >= o.length) return; const x = o[i]; o[i] = o[j]; o[j] = x; APP.render(); };
  APP.forms.cOrder = (f) => APP.run(f.querySelector('button[type=submit]'), 'waiverOrder', { order: st.cOrder, note: f.note.value }, false).then(() => { st.cOrder = null; fixed('Waiver order saved. It’s in Activity.')(); }).catch(() => {});
  APP.forms.cFaab = (f) => {
    const b = APP.state.boot, budgets = {};
    b.teams.forEach(t => { const v = f['f_' + t.id].value; if (v !== '' && Number(v) !== U.num(b.faab[t.id])) budgets[t.id] = Number(v); });
    if (!Object.keys(budgets).length) return APP.toast('Nothing changed.');
    return APP.run(f.querySelector('button[type=submit]'), 'faab', { budgets, note: f.note.value }, false).then(fixed('Budgets saved. It’s in Activity.')).catch(() => {});
  };

  // ---- Schedule
  APP.views.c_games = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Schedule') + '<div class="card form"><p>Make a new regular season schedule from the settings in Schedule & Playoffs. This replaces the current one.</p><button class="btn" data-act="cSched">Make a New Schedule</button></div>' +
    '<p class="sub">To change a score, go to <a class="link" href="#commish/scores">Scores & Stats</a>.</p>';
  APP.actions.cSched = (el) => APP.confirm('Make a New Schedule?', 'This replaces the whole regular season schedule.', 'Make It', true).then(y => { if (y) APP.run(el, 'schedule', { make: true }, 'New schedule made.'); });

  // ---- Payments: who has paid, and recording one. The form starts at what the team owes (or is owed, paid out to
  // them), with how it was paid when the league has payment options (a payout starts at the way they want to be paid)
  const payFor = (team) => {
    const m = APP.state.boot.money, r = m && m.teams.filter(x => x.team === team)[0], bal = r ? r.balance : 0, pi = st.payInfo, pref = pi && (pi.prefs || {})[team];
    return { dir: bal > 0 ? 'out' : 'in', amount: bal ? Math.abs(bal) : '', owe: bal < 0 ? 'Owes ' + APP.money(-bal) : bal > 0 ? 'Is owed ' + APP.money(bal) : 'All square', pref: pref ? pref.title : '' };
  };
  const shortDay = (ms) => { const p = U.et(ms); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1] + ' ' + p.d; };
  APP.views.c_payments = () => {
    const b = APP.state.boot, m = b.money, s = APP.settings();
    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Payments', 'Who has paid, and record a payment');
    const links = '<div class="card list says" style="margin-top:12px">' + link('money', 'Money Settings', 'Fees, prizes, and payment options') + link('#money', 'Money Page', 'What everyone owes and has won') + '</div>';
    if (!m) return head + '<div class="card empty"><p class="sub">Turn on Track money in Money Settings first.</p></div>' + links;
    const pi = APP.payInfo(), opts = s.money.payOptions && pi ? pi.options : [];
    const team = st.payTeam && m.teams.some(r => r.team === st.payTeam) ? st.payTeam : (m.teams.filter(r => r.balance < 0)[0] || m.teams[0] || {}).team, d = payFor(team);
    const method = d.dir === 'out' ? d.pref : (opts.length === 1 ? opts[0].title : '');
    const form = '<form data-form="cPay" id="payF" class="card form"><h3 class="ftitle">Record a Payment</h3>' +
      '<label class="field"><span>Team</span><select class="input" name="team">' + b.teams.map(t => '<option value="' + t.id + '"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>' +
      '<div class="field"><span>Which way</span>' + [['in', 'They paid the league'], ['out', 'The league paid them']].map(x => '<label class="choice"><input type="radio" name="dir" value="' + x[0] + '"' + (d.dir === x[0] ? ' checked' : '') + '>' + x[1] + '</label>').join('') + '</div>' +
      '<label class="field"><span>Amount</span><input class="input" name="amount" type="number" inputmode="decimal" step="0.01" min="0" required value="' + d.amount + '"><small id="payOwe">' + U.esc(d.owe) + '</small></label>' +
      (opts.length ? '<label class="field"><span>How it was paid</span><select class="input" name="method"><option value="">Choose one</option>' + opts.map(o => o.title).concat(['Other']).map(t => '<option' + (t === method ? ' selected' : '') + '>' + U.esc(t) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="100"></label><button class="btn gold block" type="submit">Record It</button></form>';
    // who has paid: each team's dues, what's come in (and gone out), and where it stands; tap one to record for it
    const paid = {}; ((pi && pi.payments) || []).forEach(p => { const x = paid[p.team] = paid[p.team] || { in: 0, out: 0 }; if (p.amount > 0) x.in += p.amount; else x.out -= p.amount; });
    const who = APP.section('Who Has Paid', 'Tap a team to record a payment for it') + '<div class="card list">' + m.teams.map(r => {
      const t = APP.team(r.team), cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', x = paid[r.team];
      const line = 'Dues ' + APP.money(r.owes) + ', paid ' + APP.money(x ? x.in : Math.max(0, r.paid)) + (x && x.out ? ', paid out ' + APP.money(x.out) : '');
      return '<button type="button" class="item two pay-who" data-act="payPick" data-team="' + U.esc(r.team) + '"><div class="tw">' + APP.logo(r.team, 'sm') + '<div><div class="tn">' + U.esc(t.name) + '</div><div class="t2">' + U.esc(line) + '</div></div></div>' +
        '<div class="bal ' + cls + '"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div></button>';
    }).join('') + '</div>';
    // every payment recorded this season, newest first (a mistake can be removed)
    const list = ((pi && pi.payments) || []).slice().sort((x, y) => y.at - x.at);
    const hist = !pi ? APP.payWait('Loading payments…') : list.length ? APP.section('Payments So Far') + '<div class="card list">' + list.map(p =>
      '<div class="item two pay-h"><div><div class="tn">' + U.esc(APP.team(p.team).name) + '</div><div class="t2">' + U.esc(APP.joinLine([shortDay(p.at), p.method, p.note])) + '</div></div>' +
      '<div class="pay-amt"><b class="' + (p.amount < 0 ? 'neg' : '') + '">' + (p.amount < 0 ? 'Paid out ' + APP.money(-p.amount) : APP.money(p.amount)) + '</b><button type="button" class="btn sm" data-act="payDel" data-team="' + U.esc(p.team) + '" data-at="' + p.at + '">Remove</button></div></div>').join('') + '</div>' : '';
    // what whole-dollar prizes kept back (only here: managers just see whole dollars)
    const left = m.leftover ? '<p class="sub" style="margin-top:12px">Left over from rounding prizes to whole dollars: <b>' + APP.money(m.leftover) + '</b> (' + (m.rounding === 'carry' ? 'goes into next season’s pot' : 'stays with you') + ').' + (m.carryIn ? ' Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.' : '') + '</p>' : m.carryIn ? '<p class="sub" style="margin-top:12px">Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.</p>' : '';
    return head + form + who + left + hist + links;
  };
  const fillPay = (f, all) => {
    const d = payFor(f.team.value), dir = all ? d.dir : (f.querySelector('[name=dir]:checked') || {}).value;
    if (all) { f.querySelector('[name=dir][value="' + d.dir + '"]').checked = true; f.amount.value = d.amount; }
    const owe = document.getElementById('payOwe'); if (owe) owe.textContent = d.owe;
    if (f.method) { const opts = [].map.call(f.method.options, o => o.value); f.method.value = dir === 'out' && opts.indexOf(d.pref) > -1 ? d.pref : (opts.length === 3 && dir === 'in' ? opts[1] : ''); }
  };
  document.addEventListener('change', (e) => { const f = e.target.closest && e.target.closest('#payF'); if (!f) return; if (e.target.name === 'team') { st.payTeam = e.target.value; fillPay(f, true); } if (e.target.name === 'dir') fillPay(f, false); });
  APP.actions.payPick = (el) => { const f = document.getElementById('payF'); if (!f) return; f.team.value = el.getAttribute('data-team'); st.payTeam = f.team.value; fillPay(f, true); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  APP.forms.cPay = (f) => {
    const d = APP.formData(f), amt = Math.abs(Number(d.amount) || 0);
    if (!amt) return APP.toast('Type the amount.');
    st.payTeam = d.team;
    return APP.run(f.querySelector('button[type=submit]'), 'payment', { team: d.team, amount: d.dir === 'out' ? -amt : amt, method: d.method || '', note: d.note || '' }, 'Recorded.')
      .then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});
  };
  APP.actions.payDel = (el) => APP.confirm('Remove This Payment?', 'It comes off ' + APP.team(el.getAttribute('data-team')).name + '’s balance.', 'Remove', true).then(yes => {
    if (yes) APP.run(null, 'paymentRemove', { team: el.getAttribute('data-team'), at: Number(el.getAttribute('data-at')) }, 'Removed.').then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});
  });
  APP.views.c_announce = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Message Everyone') + '<form data-form="cAnn" class="card form"><label class="field"><span>Message</span><textarea class="input" name="text" required maxlength="1000"></textarea><small>Goes by email or phone notification, whichever each person turned on.</small></label><button class="btn gold block" type="submit">Send</button></form>';
  APP.forms.cAnn = (f) => APP.run(f.querySelector('button'), 'announce', { text: f.text.value }, 'Sent.').then(() => f.reset()).catch(() => {});

  // ---- ESPN: import a league, and the trial-run mirror
  APP.views.c_espn = () => {
    const s = APP.settings();
    if (!st.mlog) { APP.api('mirror', {}).then(r => { st.mlog = r.log; APP.render(); }).catch(() => { st.mlog = []; }); }
    return APP.back('#commish', 'Commissioner Tools') + APP.title('ESPN') + '<p class="sub intro">Bring in a league from ESPN: its settings, exact scoring, teams, schedule, rosters, results so far, the draft and keepers, and its past seasons for League History.</p>' +
      '<form data-form="cEspn" class="card form"><label class="field"><span>ESPN league number</span><input class="input" name="leagueId" inputmode="numeric" value="' + U.esc(s.data.espnLeagueId) + '"><small>In your ESPN league’s web address, the number after <b>leagueId=</b>.</small></label>' +
      '<details><summary style="cursor:pointer;font-weight:750;margin:6px 0 12px">For a Private League: Your ESPN Cookies</summary><p class="muted small">On a computer, sign in to ESPN Fantasy in Chrome. Open the developer tools (View, then Developer, then Developer Tools), then click Application, Cookies, and fantasy.espn.com. Copy <b>espn_s2</b> and <b>SWID</b>, including the curly brackets. They’re kept private in the league’s Google account and never shown on the site.</p>' +
      '<label class="field"><span>espn_s2</span><input class="input" name="s2" autocomplete="off"></label><label class="field"><span>SWID</span><input class="input" name="swid" autocomplete="off"></label></details>' +
      '<button class="btn" type="submit">Save</button></form>' +
      '<div class="card form"><p>Importing replaces this app’s settings, teams, schedule, and rosters with the ESPN league’s, and adds its past seasons to League History.</p><button class="btn gold" data-act="cImport">Import from ESPN</button></div>' +
      (APP.onEspn() ? APP.section('Copying ESPN') + '<div class="card form"><p>Your league plays on ESPN, so this app copies it by itself: every 10 minutes from 3 hours before each kickoff until the game ends, and every hour otherwise.</p><button class="btn" data-act="cMirrorNow">Copy Now</button></div>' :
      !((window.LH_CONFIG || {}).product || {}).espnTrial ? '' : APP.section('Trial Run') + '<div class="card form"><label class="check"><input type="checkbox" data-change="cMirror"' + (s.data.mirror ? ' checked' : '') + '><span><b>Copy the ESPN league as it happens</b><br><span class="muted small">Every 10 minutes from 3 hours before each kickoff until the game ends, and hourly otherwise. Roster moves and lineups are copied in, anything this app would have done differently is noted, and final scores are compared with ESPN’s.</span></span></label><button class="btn" data-act="cMirrorNow">Copy Now</button></div>') +
      (st.mlog && st.mlog.length ? '<div class="rows">' + st.mlog.slice(0, 80).map(l => '<div class="row"><div class="grow"><div class="name' + (/diff|blocked|differs/.test(l.kind) ? ' down' : '') + '">' + U.esc(APP.team(l.team).name) + '</div><div class="sub" style="white-space:normal">' + U.esc(l.text) + '</div></div><span class="muted small">' + U.esc(U.when(l.at)) + '</span></div>').join('') + '</div>' : '');
  };
  APP.forms.cEspn = (f) => { const d = APP.formData(f); const body = { leagueId: d.leagueId }; if (d.s2) body.s2 = d.s2; if (d.swid) body.swid = d.swid; APP.run(f.querySelector('button'), 'espn', body, 'Saved.'); };
  APP.actions.cImport = (el) => APP.confirm('Import from ESPN?', 'This replaces the settings, teams, schedule, and rosters here with the ESPN league’s, and adds its past seasons to League History.', 'Import').then(y => { if (y) APP.run(el, 'espnImport', {}, false).then(r => APP.toast('Imported ' + APP.and(r.done) + '.')).catch(() => {}); });
  APP.actions.cMirror = (el) => APP.run(null, 'mirror', { on: el.checked }, el.checked ? 'The trial run is on.' : 'The trial run is off.');
  APP.actions.cMirrorNow = (el) => APP.run(el, 'mirror', { run: true }, false).then(r => { st.mlog = r.log; APP.render(); }).catch(() => {});

  APP.views.c_season = () => {
    const b = APP.state.boot, s = APP.settings(), over = b.week.current == null && Object.keys(b.results || {}).length > 0;
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Start the ' + (s.league.season + 1) + ' Season', 'Do this once, after the ' + s.league.season + ' season ends and before the draft') +
      '<div class="card form"><ol class="cm-steps"><li>The ' + s.league.season + ' season is saved. League History gets its champion and points winners, and everything is kept in the spreadsheet.</li>' +
      '<li>Rosters empty out. Keepers that teams picked come back when you set up the draft.</li><li>The waiver order, trades, and moves start over, and a new schedule is made.</li>' +
      '<li>The draft order comes from the ' + s.league.season + ' season (' + ({ reverseTotal: 'reverse of total points', reverseStandings: 'reverse of the standings', random: 'random', manual: 'set by you' }[s.draft.order] || s.draft.order) + ').</li></ol>' +
      (over ? '' : '<p class="err" style="margin-top:12px">The ' + s.league.season + ' season isn’t over yet.</p>') +
      '<div class="btns"><button class="btn gold" data-act="cNewSeason"' + (over ? '' : ' disabled') + '>Start the ' + (s.league.season + 1) + ' Season</button></div></div>';
  };
  APP.actions.cNewSeason = (el) => {
    const s = APP.settings();
    APP.confirm('Start the ' + (s.league.season + 1) + ' Season?', 'Rosters empty out and a new season begins. The ' + s.league.season + ' season is saved first. This can’t be undone from the app.', 'Start It', true)
      .then(yes => { if (yes) APP.run(el, 'newSeason', {}).then(() => APP.go('#draft')).catch(() => {}); });
  };
  // ---- Backup Mode: run the league from the spreadsheet's tabs if the app, Google's script, or ESPN has a problem
  APP.views.c_backup = () => {
    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Backup Mode', 'If something breaks, run the league from your Google Sheet');
    if (APP.onEspn()) return head + '<div class="card form"><p>Your league plays on ESPN, so it doesn’t need Backup Mode: ESPN keeps running it.</p></div>';
    if (!st.backup) { if (!st.backupAsk) { st.backupAsk = 1; APP.api('backupInfo').then(r => { st.backup = r.backup; APP.render(); }).catch(e => { st.backupAsk = 0; APP.toast(e.message); }); } return head + '<div class="loading"><span class="spin"></span>Loading…</div>'; }
    const x = st.backup, s = APP.settings(), cur = APP.state.boot.week.current || '', first = s.schedule.startWeek, last = LH.settings.lastWeek(s);
    const about = '<div class="card form bk-about"><p>If the app, Google’s script, or ESPN ever has a problem, turn on Backup Mode and run the league from the tabs in your league’s spreadsheet: type in each team’s points, and move players by editing rows. What you enter there counts, and it stays after you turn Backup Mode off.</p>' +
      '<p class="muted small">The same switches are on the spreadsheet’s Backup Mode tab, so they work even when this app doesn’t.</p>' + (x.sheet ? '<div class="btns"><a class="btn" href="' + U.esc(x.sheet) + '" target="_blank" rel="noopener">Open the Spreadsheet</a></div>' : '') + '</div>';
    const sw = '<div class="card form"><div class="bk-state"><span class="bk-dot' + (x.on ? ' on' : '') + '"></span><b>' + (x.on ? 'Backup Mode is on' : 'Backup Mode is off') + '</b></div>' +
      '<p class="muted small">' + (x.on ? 'Managers can’t make moves, and the app’s own changes (waivers, trades, and automatic lineups) are paused. Changes in the spreadsheet are saved every 10 minutes.' : 'The app keeps the spreadsheet’s tabs up to date, so they’re ready if you ever need them.') + '</p>' +
      '<div class="btns">' + (x.on ? '<button class="btn" data-act="bkSave">Save the Spreadsheet Now</button><button class="btn" data-act="bkOn" data-v="0">Turn Off Backup Mode</button>' : '<button class="btn gold" data-act="bkOn" data-v="1">Turn On Backup Mode</button>') + '</div></div>';
    const opts = '<form class="card form" data-form="bkOpts">' +
      '<label class="check"><input type="checkbox" name="app"' + (x.app ? ' checked' : '') + '><span><b>Keep the app running</b><br><span class="muted small">While Backup Mode is on, everyone can still use the app, and it shows what you enter in the spreadsheet. Off: managers see a note (with the public sheet link, when it’s on) instead.</span></span></label>' +
      '<label class="check"><input type="checkbox" name="pub"' + (x.pub ? ' checked' : '') + '><span><b>Public sheet</b><br><span class="muted small">The Public View tab shows standings, scores, and rosters, nothing private.</span></span></label>' +
      '<label class="field"><span>Public sheet link</span><input class="input" name="link" value="' + U.esc(x.link || '') + '" placeholder="https://docs.google.com/spreadsheets/d/e/…/pubhtml"><small>To make it: in the spreadsheet, click File, then Share, then Publish to web. Pick Public View, click Publish, and paste the link here.</small></label>' +
      '<button class="btn gold block" type="submit">Save</button></form>';
    const weeks = []; for (let w = first; w <= last; w++) weeks.push(w);
    const fill = x.on ? '<form class="card form" id="bkFill"><h3 class="ftitle">Fill In a Week’s Points</h3><p class="muted small" style="margin-top:0">From each team’s lineup that week. You can change any number in the spreadsheet after.</p>' +
      '<label class="field"><span>Week</span><select class="input" name="week">' + weeks.map(w => '<option' + (w === cur ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></label>' +
      '<div class="btns"><button type="button" class="btn gold" data-act="bkFill" data-from="espn">From ESPN</button><button type="button" class="btn" data-act="bkFill" data-from="sleeper">From Sleeper</button></div></form>' : '';
    const lines = [x.status, x.copied, x.saved].filter(Boolean);
    const log = lines.length ? '<div class="card form bk-log">' + lines.map(l => '<p class="muted small">' + U.esc(l) + '</p>').join('') + '</div>' : '';
    // off: what it is comes first; on: what to do
    return head + (x.on ? sw + log + fill + opts + about : about + sw + log + opts);
  };
  const bkDone = (r) => { if (r && r.backup) st.backup = r.backup; APP.render(); };
  APP.actions.bkOn = (el) => {
    const on = el.getAttribute('data-v') === '1';
    const go = () => APP.run(el, 'backupSet', { on }, on ? 'Backup Mode is on. Make your changes in the spreadsheet.' : 'Backup Mode is off. What you entered was saved.').then(bkDone).catch(() => {});
    if (!on) return go();
    APP.confirm('Turn On Backup Mode?', 'Managers can’t make moves until you turn it off, and you run the league from the spreadsheet.', 'Turn It On').then(yes => { if (yes) go(); });
  };
  APP.actions.bkSave = (el) => APP.run(el, 'backupSave', {}, false).then(r => { APP.toast(r.message || 'Saved.'); bkDone(r); }).catch(() => {});
  APP.forms.bkOpts = (f) => APP.run(f.querySelector('button[type=submit]'), 'backupSet', { app: f.app.checked, pub: f.pub.checked, link: f.link.value.trim() }, 'Saved.').then(bkDone).catch(() => {});
  APP.actions.bkFill = (el) => {
    const f = document.getElementById('bkFill'), from = el.getAttribute('data-from');
    return APP.run(el, 'backupFill', { week: Number(f.week.value), from }, false).then(r => { APP.toast(r.message); bkDone(r); }).catch(() => {});
  };

  APP.views.c_status = () => {
    if (!st.cstatus) { APP.api('status').then(r => { st.cstatus = r.status; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class="loading"><span class="spin"></span>Loading…</div>'; }
    const x = st.cstatus, last = x.last || {};
    return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class="tiles"><div class="tile"><b>' + (last.at ? U.esc(U.when(last.at)) : 'Never') + '</b><small>Last automatic update</small></div><div class="tile"><b>' + (last.secs != null ? last.secs + 's' : '–') + '</b><small>How long it took</small></div><div class="tile"><b>' + (x.emailsLeftToday == null ? '–' : x.emailsLeftToday) + '</b><small>Emails left today</small></div></div>' +
      '<div class="card form"><p><b>Last update did:</b> ' + U.esc((last.done || []).join(', ') || 'nothing') + '</p><p><b>Automatic updates:</b> ' + (x.scheduled ? 'On, every 10 minutes' : 'Off. In the spreadsheet, click League, then Set Up.') + '</p><p><b>Version:</b> ' + U.esc(x.version) + '</p><p class="muted small">Code last loaded from GitHub: ' + U.esc(x.codeFrom || 'not yet') + '</p></div>';
  };
})();
