/*
 * The app, part 9: Messages. The league's message board (posts and replies, everyone in the league sees them) and
 * direct messages between teams. Each person picks in My Settings whether they hear about new ones on their phone
 * (or by email). Messages only ever come from the league to people who are signed in.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const st = APP.state;
  const tabs = (cur) => '<div class="seg" role="group" aria-label="Messages"><button type="button" data-go="#messages" aria-pressed="' + (cur === 'board') + '">Message Board</button>' +
    '<button type="button" data-go="#messages/dm" aria-pressed="' + (cur === 'dm') + '">Direct Messages' + (((st.me || {}).unread || {}).dms ? '<span class="dot">' + st.me.unread.dms + '</span>' : '') + '</button></div>';
  const who = (w) => esc(w.name) + (w.team && w.team !== 'c' ? ' <span class="muted">' + esc(APP.team(w.team).name) + '</span>' : w.team === 'c' ? ' <span class="muted">Commissioner</span>' : '');
  const face = (team) => team && team !== 'c' ? APP.logo(team, 'sm') : '<span class="tl sm tlx" aria-hidden="true">C</span>';
  const canDelete = (m) => m.by === (st.me || {}).id || APP.isCommish();
  const del = (m) => canDelete(m) ? ' <button class="link small" data-act="msgDelete" data-id="' + esc(m.id) + '">Delete</button>' : '';
  // links in messages are clickable; everything else is plain text
  const text = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  const compose = (form, placeholder, extra) => '<form class="compose" data-form="' + form + '">' + (extra || '') + '<textarea class="input" name="text" rows="2" maxlength="2000" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) + '" required></textarea>' +
    '<button class="btn gold" type="submit">' + APP.icon('send') + 'Send</button></form>';
  // While a messages page is open it checks for new ones every 20 seconds
  const poll = () => { clearTimeout(st._msgPoll); st._msgPoll = setTimeout(() => { if (APP.route().name !== 'messages') return; if (document.hidden) poll(); else load(true); }, 20000); };
  const load = (quiet) => {
    const r = APP.route(), dm = r.args[0] === 'dm' && r.args[1];
    st._msgAt = Date.now(); st._msgFor = location.hash;
    const done = () => { poll(); if (APP.route().name === 'messages' && !(document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.value)) APP.render(); };
    if (dm) return APP.api('dm', { with: dm }).then(res => { (st.dms = st.dms || {})[dm] = res.msgs; if (st.me && st.me.unread && st.msgs) { const c = (st.msgs.convos || []).filter(x => x.with === dm)[0]; if (c) { st.me.unread.dms = Math.max(0, (st.me.unread.dms || 0) - c.unread); c.unread = 0; } } }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);
    return APP.api('msgs', { read: r.args[0] !== 'dm' }).then(res => { st.msgs = res; if (st.me && st.me.unread && r.args[0] !== 'dm') st.me.unread.board = 0; }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);
  };

  APP.views.messages = (part, other) => {
    if (st._msgFor !== location.hash || Date.now() - (st._msgAt || 0) > 15000) { st._msgFor = location.hash; st._msgAt = Date.now(); setTimeout(() => load(), 0); }
    if (part === 'dm' && other) return APP.views.dmThread(other);
    if (part === 'dm') return APP.views.dmList();
    const m = st.msgs;
    let html = '<h1>Messages</h1><p class="lede">Talk with the whole league, or message one team</p>' + tabs('board') +
      '<div class="card">' + compose('postBoard', 'Write something to the whole league') + '</div>';
    if (!m) return html + '<div class="loading"><span class="spin"></span>Loading messages…</div>';
    if (!m.board.length) return html + '<div class="card empty" style="margin-top:12px"><p><b>No posts yet.</b></p><p class="sub">Be the first to say something.</p></div>';
    const open = st.replyTo || '';
    html += '<div class="card" style="margin-top:12px">' + m.board.map(p => {
      const isNew = p.at > (m.boardRead || 0) && p.by !== st.me.id;
      return '<div class="post"><div class="who">' + face(p.team) + '<div><b>' + who(p.who) + '</b><br>' + esc(APP.ago(p.at)) + (isNew ? ' <span class="unread" aria-label="New"></span>' : '') + del(p) + '</div></div>' +
        '<p class="txt">' + text(p.text) + '</p>' +
        ((p.replies || []).length ? '<div class="replies">' + p.replies.map(x => '<div class="reply"><div class="who">' + face(x.team) + '<div><b>' + who(x.who) + '</b> ' + esc(APP.ago(x.at)) + del(x) + '</div></div><p class="txt">' + text(x.text) + '</p></div>').join('') + '</div>' : '') +
        (open === p.id ? compose('postReply', 'Write a reply', '<input type="hidden" name="reply" value="' + esc(p.id) + '">') : '<div style="margin-top:8px"><button class="link small" data-act="replyTo" data-id="' + esc(p.id) + '">Reply</button></div>') + '</div>';
    }).join('') + '</div>';
    return html;
  };
  APP.views.dmList = () => {
    const m = st.msgs, mine = m && m.me, b = APP.state.boot;
    let html = '<h1>Messages</h1><p class="lede">Only you and the other team see these</p>' + tabs('dm');
    if (!m) return html + '<div class="loading"><span class="spin"></span>Loading messages…</div>';
    if (!mine) return html + '<div class="card empty"><p class="sub">You need a team to send direct messages.</p></div>';
    const others = b.teams.filter(t => t.id !== mine);
    html += '<form class="card form" data-form="dmNew"><label class="field" style="margin:0 0 10px"><span>New message to</span><select class="input" name="to" required><option value="">Pick a team</option>' +
      others.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name + (t.manager ? ' (' + t.manager + ')' : '')) + '</option>').join('') + (mine !== 'c' ? '<option value="c">The commissioner</option>' : '') + '</select></label><button class="btn gold" type="submit">Write a Message</button></form>';
    if (!m.convos.length) return html + '<div class="card empty"><p class="sub">No direct messages yet.</p></div>';
    return html + '<div class="card list">' + m.convos.map(c => '<a class="item" href="#messages/dm/' + esc(c.with) + '">' + face(c.with) + '<div><div class="tn">' + esc(c.with === 'c' ? 'Commissioner' : APP.team(c.with).name) + (c.unread ? '<span class="dot">' + c.unread + '</span>' : '') + '</div>' +
      '<div class="t2">' + (c.last.mine ? 'You: ' : '') + esc(c.last.text) + '</div></div><div class="small muted right">' + esc(APP.ago(c.last.at)) + '</div></a>').join('') + '</div>';
  };
  APP.views.dmThread = (other) => {
    const list = (st.dms || {})[other], name = other === 'c' ? 'The Commissioner' : APP.team(other).name;
    APP.state.title = name;
    let html = APP.back('#messages/dm', 'Direct Messages') + '<div class="tw" style="gap:12px;margin-bottom:14px">' + face(other) + '<div><h1 style="font-size:36px">' + esc(name) + '</h1>' + (other !== 'c' && APP.team(other).manager ? '<p class="lede" style="margin:2px 0 0">' + esc(APP.team(other).manager) + '</p>' : '') + '</div></div>';
    html += '<div class="card">';
    if (!list) html += '<div class="loading" style="padding:20px 16px"><span class="spin"></span>Loading…</div>';
    else if (!list.length) html += '<div class="empty"><p class="sub">No messages yet. Say hello.</p></div>';
    else html += '<div class="bubbles">' + list.map(x => '<div class="bub' + (x.mine ? ' me' : '') + '">' + text(x.text) + '<small>' + (x.mine ? '' : esc(x.who.name) + ', ') + esc(APP.ago(x.at)) + (x.mine ? ' <button class="link small" style="color:inherit" data-act="msgDelete" data-id="' + esc(x.id) + '">Delete</button>' : '') + '</small></div>').join('') + '</div>';
    html += compose('postDm', 'Write a message', '<input type="hidden" name="to" value="' + esc(other) + '">') + '</div>';
    APP.onScreen(() => { const bs = document.querySelector('.bubbles'); if (bs && !st._dmScrolled) { st._dmScrolled = true; window.scrollTo(0, document.body.scrollHeight); } });
    return html;
  };
  const send = (f, body) => {
    const btn = f.querySelector('button[type=submit]');
    body.text = f.text.value;
    return APP.run(btn, 'post', body, false).then(() => { f.reset(); st.replyTo = ''; st._dmScrolled = false; return load(true); }).catch(() => {});
  };
  APP.forms.postBoard = (f) => send(f, {});
  APP.forms.postReply = (f) => send(f, { reply: f.reply.value });
  APP.forms.postDm = (f) => send(f, { to: f.to.value });
  APP.forms.dmNew = (f) => { if (f.to.value) APP.go('#messages/dm/' + encodeURIComponent(f.to.value)); };
  APP.actions.replyTo = (el) => { st.replyTo = el.getAttribute('data-id'); APP.render(); const t = document.querySelector('form[data-form="postReply"] textarea'); if (t) t.focus(); };
  APP.actions.msgDelete = (el) => APP.confirm('Delete this message?', 'It’s removed for everyone.', 'Delete', true).then(yes => { if (yes) APP.api('msgDelete', { id: el.getAttribute('data-id') }).then(() => { APP.toast('Deleted.'); return load(true); }).catch(e => APP.toast(e.message)); });
  // Ctrl or Command + Enter sends
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches && e.target.matches('.compose textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });
})();
