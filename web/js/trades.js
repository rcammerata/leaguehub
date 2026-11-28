/*
 * The app, part 6: Trades. Offers you've received and sent, making an offer (pick a team, then the players each side
 * gives), accepting or declining, and league votes when the league reviews trades.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP;
  const names = (ids) => ids.map(id => APP.player(id).n).join(', ') || 'nothing';
  const STATUS = { offered: 'Waiting for an answer', review: 'Accepted, waiting for review', waiting: 'Accepted, goes through when this week’s games are over', done: 'Done', rejected: 'Declined', cancelled: 'Canceled', vetoed: 'Vetoed', failed: 'Couldn’t go through' };

  APP.views.trades = (mode, other) => {
    if (APP.onEspn()) return '<h1>Trades</h1>' + APP.espnNote('trades happen');
    if (mode === 'new') return APP.views.tradeNew(other);
    const me = APP.state.me, team = APP.myTeam(), s = APP.settings();
    if (!s.trades.allowed) return '<h1>Trades</h1><div class="card form">Trades are turned off in this league.</div>';
    const list = (me.trades || []).slice().sort((a, b) => b.at - a.at);
    const card = (t) => {
      const mine = t.from === team, theirs = t.to === team;
      const btns = t.status === 'offered' && theirs ? '<button class="btn gold" data-act="tradeYes" data-id="' + t.id + '">Accept</button><button class="btn" data-act="tradeNo" data-id="' + t.id + '">Decline</button>' :
        t.status === 'offered' && mine ? '<button class="btn" data-act="tradeCancel" data-id="' + t.id + '">Cancel my offer</button>' :
        t.status === 'review' && s.trades.review === 'vote' && !mine && !theirs ? '<button class="btn danger" data-act="tradeVeto" data-id="' + t.id + '">Vote to veto</button><button class="btn" data-act="tradeOk" data-id="' + t.id + '">It’s fair</button>' :
        t.status === 'review' && APP.isCommish() && s.trades.review === 'commish' ? '<button class="btn gold" data-act="tradeApprove" data-id="' + t.id + '">Approve</button><button class="btn danger" data-act="tradeReject" data-id="' + t.id + '">Veto</button>' : '';
      return '<div class="card form"><div class="kind">' + U.esc(STATUS[t.status] || t.status) + '</div>' +
        '<p><b>' + U.esc(APP.team(t.from).name) + '</b> gives: ' + U.esc(names(t.give)) + '</p><p><b>' + U.esc(APP.team(t.to).name) + '</b> gives: ' + U.esc(names(t.get)) + '</p>' +
        (t.dropFrom && t.dropFrom.length ? '<p class="muted">' + U.esc(APP.team(t.from).name) + ' also drops ' + U.esc(names(t.dropFrom)) + '</p>' : '') + (t.note ? '<p class="muted">“' + U.esc(t.note) + '”</p>' : '') +
        (t.note2 ? '<p class="muted">' + U.esc(t.note2) + '</p>' : '') + (btns ? '<div class="btns">' + btns + '</div>' : '') + '</div>';
    };
    return '<h1>Trades</h1><p class="lede">' + ({ none: 'Accepted trades go through right away', commish: 'The commissioner approves accepted trades', vote: 'The league can vote to veto accepted trades (' + s.trades.vetoVotes + ' votes)' }[s.trades.review]) + (s.trades.deadlineWeek ? '. Deadline: week ' + s.trades.deadlineWeek : '') + '</p>' +
      '<button class="btn gold" data-go="#trades/new">Make an offer</button>' + (list.length ? '<h2>Offers</h2>' + list.map(card).join('') : '<div class="card empty" style="margin-top:14px">No trade offers right now.</div>');
  };
  APP.views.tradeNew = (other) => {
    const b = APP.state.boot, team = APP.myTeam(), t = APP.state.tdraft || (APP.state.tdraft = { to: other || '', give: [], get: [], note: '' });
    if (other && t.to !== other) Object.assign(t, { to: other, get: [] });
    const others = b.teams.filter(x => x.id !== team);
    const list = (tm, picked, act) => (b.rosters[tm] || []).map(e => { const p = APP.player(e.id); return '<label class="check"><input type="checkbox" data-change="' + act + '" value="' + e.id + '"' + (picked.indexOf(Number(e.id)) > -1 ? ' checked' : '') + '><span><b>' + U.esc(p.n) + '</b> <span class="muted small">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</span></span></label>'; }).join('');
    return '<p><a href="#trades">← Trades</a></p><h1>Make an Offer</h1>' +
      '<label class="field"><span>Trade with</span><select class="input" data-change="tradeTo"><option value="">Pick a team</option>' + others.map(x => '<option value="' + x.id + '"' + (x.id === t.to ? ' selected' : '') + '>' + U.esc(x.name) + '</option>').join('') + '</select></label>' +
      (t.to ? '<h2>You give</h2><div class="card form">' + list(team, t.give, 'tradeGive') + '</div><h2>You get</h2><div class="card form">' + list(t.to, t.get, 'tradeGet') + '</div>' +
        '<label class="field"><span>A note (optional)</span><input class="input" data-change="tradeNote" value="' + U.esc(t.note) + '" maxlength="300"></label>' +
        '<p class="muted">You give ' + U.esc(names(t.give)) + ' and get ' + U.esc(names(t.get)) + '.</p><button class="btn gold block" data-act="tradeSend"' + (t.give.length || t.get.length ? '' : ' disabled') + '>Send the offer</button>' : '');
  };
  const tog = (arr, v, on) => { v = Number(v); const i = arr.indexOf(v); if (on && i < 0) arr.push(v); if (!on && i > -1) arr.splice(i, 1); };
  APP.actions.tradeTo = (el) => { APP.state.tdraft = { to: el.value, give: (APP.state.tdraft || {}).give || [], get: [], note: '' }; APP.render(); };
  APP.actions.tradeGive = (el) => { tog(APP.state.tdraft.give, el.value, el.checked); APP.render(); };
  APP.actions.tradeGet = (el) => { tog(APP.state.tdraft.get, el.value, el.checked); APP.render(); };
  APP.actions.tradeNote = (el) => { APP.state.tdraft.note = el.value; };
  APP.actions.tradeSend = (el) => {
    const t = APP.state.tdraft;
    APP.run(el, 'trade', { from: APP.myTeam(), to: t.to, give: t.give, get: t.get, note: t.note }, 'Offer sent.').then(() => { APP.state.tdraft = null; APP.go('#trades'); }).catch(() => {});
  };
  const pickDrops = (t) => new Promise(resolve => {
    // If accepting would put you over the roster limit, choose who to drop first
    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam();
    const after = (b.rosters[team] || []).filter(e => e.slot !== 'IR').length - t.get.length + t.give.length;
    const over = after - LH.settings.rosterSize(s);
    if (over <= 0) return resolve([]);
    const keep = (b.rosters[team] || []).filter(e => t.get.indexOf(Number(e.id)) < 0);
    APP.dialog('Choose who to drop', '<p>This trade gives you ' + after + ' players, and the most is ' + LH.settings.rosterSize(s) + '. Pick ' + U.plural(over, 'player') + ' to drop.</p><form id="dropsF">' +
      keep.map(e => '<label class="check"><input type="checkbox" name="d" value="' + e.id + '"><span>' + U.esc(APP.player(e.id).n) + '</span></label>').join('') + '<button class="btn gold block" type="submit">Accept the trade</button></form>');
    document.getElementById('dropsF').onsubmit = (ev) => { ev.preventDefault(); const ids = [].slice.call(ev.target.querySelectorAll('input:checked')).map(x => Number(x.value)); if (ids.length < over) return APP.toast('Pick ' + over + '.'); APP.closeDialog(); resolve(ids); };
  });
  const find = (id) => (APP.state.me.trades || []).filter(t => t.id === id)[0];
  APP.actions.tradeYes = (el) => { const t = find(el.getAttribute('data-id')); pickDrops(t).then(drops => APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: t.id, accept: true, dropTo: drops }, 'Trade accepted.')); };
  APP.actions.tradeNo = (el) => APP.confirm('Decline this offer?', 'The other team will be told you said no.', 'Decline').then(y => { if (y) APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: el.getAttribute('data-id'), accept: false }, 'Declined.'); });
  APP.actions.tradeCancel = (el) => APP.run(el, 'tradeCancel', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Offer canceled.');
  APP.actions.tradeVeto = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: true }, 'Your veto vote is in.');
  APP.actions.tradeOk = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: false }, 'Thanks for voting.');
  APP.actions.tradeApprove = (el) => APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: true }, 'Approved.');
  APP.actions.tradeReject = (el) => APP.confirm('Veto this trade?', 'Both teams will be told.', 'Veto it', true).then(y => { if (y) APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: false }, 'Vetoed.'); });
})();
