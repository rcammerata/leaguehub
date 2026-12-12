/*
 * Server, part 6: notifications. Email (Google's MailApp, about 100 a day on a free account) and phone notifications
 * through the free ntfy app: each person who turns them on gets a private, unguessable topic, and tapping a
 * notification opens the app at the right page. Everyone picks which kinds they want.
 * When the league has email turned off, nothing is emailed (it's still written to the outbox log the commissioner sees).
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store, A = LH.auth;
  const N = LH.notify = {};
  N.KINDS = [
    { id: 'trades', label: 'Trade offers and trade results', email: true, push: true },
    { id: 'waivers', label: 'Your waiver claim results', email: true, push: true },
    { id: 'lineup', label: 'A starter of yours is out or on a bye', email: true, push: true },
    { id: 'draft', label: 'Your draft pick is up', email: false, push: true },
    { id: 'weekly', label: 'Weekly summary (scores, standings, and moves)', email: true, push: false },
    { id: 'news', label: 'Messages from the commissioner', email: true, push: true },
    { id: 'dms', label: 'Direct messages to your team', email: true, push: true },
    { id: 'board', label: 'Message board posts and replies', email: false, push: true },
    { id: 'league', label: 'Every move anyone makes', email: false, push: false }
  ];
  N.cleanPrefs = (p, old) => {
    const out = { email: Object.assign({}, old.email || {}), push: Object.assign({}, old.push || {}) };
    N.KINDS.forEach(k => {
      if (p.email && p.email[k.id] != null) out.email[k.id] = !!p.email[k.id];
      if (p.push && p.push[k.id] != null) out.push[k.id] = !!p.push[k.id];
    });
    if (p.push && p.push.on != null) {
      out.push.on = !!p.push.on;
      if (out.push.on && !out.push.topic) out.push.topic = 'lh-' + A.random().slice(0, 18).toLowerCase();
    }
    if (p.theme) out.theme = ['auto', 'dark', 'light'].indexOf(p.theme) > -1 ? p.theme : 'auto';
    if (p.textSize) out.textSize = ['normal', 'large', 'larger'].indexOf(p.textSize) > -1 ? p.textSize : 'normal';
    return out;
  };
  const wants = (u, channel, kind) => {
    const pref = ((u.prefs || {})[channel] || {})[kind];
    if (pref != null) return !!pref;
    const k = N.KINDS.filter(x => x.id === kind)[0];
    return k ? !!k[channel] : true;
  };
  // The app's address (it may carry "?api=…", the league's Google address); pages are "#…", files are "icon-192.png"
  const appUrl = (league, path) => {
    const raw = String((league && league.settings.data.appUrl) || ''); if (!raw) return '';
    const q = raw.indexOf('?'), base = (q > -1 ? raw.slice(0, q) : raw).replace(/\/*$/, '/'), query = q > -1 ? raw.slice(q) : '';
    path = path || '';
    // the league's own Google web app can't see "#…", so a page goes in the address as ?go=…
    const plain = raw.split('?')[0];
    if (/\/exec$/.test(plain)) return !path ? plain : path.charAt(0) === '#' ? plain + '?go=' + encodeURIComponent(path.slice(1)) : ((LH.PRODUCT || {}).iconUrl || '');
    return !path || path.charAt(0) === '#' ? base + query + path : base + path;
  };
  N.appUrl = appUrl;
  const outbox = (entry) => { try { const o = ST.get('outbox', { log: [] }); o.log.push(entry); o.log = o.log.slice(-300); ST.put('outbox', o); } catch (e) {} };

  N.email = (u, subject, body, force, league) => {
    league = league || LH.league.load();
    const s = league && league.settings;
    if (!s || !s.notify.email) { outbox({ at: Date.now(), to: u.name, via: 'email (off)', subject }); return false; }
    let to = u.email;
    if (s.notify.emailTest) { const c = Object.keys(A.doc().users).map(k => A.doc().users[k]).filter(x => x.role === 'commish' && x.email)[0]; to = c ? c.email : ''; subject = '[Test for ' + u.name + '] ' + subject; }
    if (!to) return false;
    try {
      if (MailApp.getRemainingDailyQuota() < 3) { outbox({ at: Date.now(), to: u.name, via: 'email (Google’s daily limit reached)', subject }); return false; }
      const link = appUrl(league, '');
      MailApp.sendEmail({ to, subject, name: s.league.name, body: body + (link ? '\n\n' + link : '') + '\n\nTo change which emails you get, open the app and go to Settings.' });
      outbox({ at: Date.now(), to: u.name, via: 'email', subject });
      return true;
    } catch (e) { outbox({ at: Date.now(), to: u.name, via: 'email failed', subject, error: String(e.message || e) }); return false; }
  };
  N.push = (u, msg, league) => {
    const s = league.settings, p = (u.prefs || {}).push || {};
    if (!s.notify.push || !p.on || !p.topic) return false;
    const logo = s.brand.logo && s.brand.logo.type === 'url' ? s.brand.logo.value : appUrl(league, 'icon-192.png');
    try {
      UrlFetchApp.fetch(String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, ''), { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        payload: JSON.stringify({ topic: p.topic, title: msg.title || s.league.name, message: msg.body || '', click: appUrl(league, msg.path || ''), icon: logo || undefined, tags: msg.tags || undefined, priority: msg.priority || 3 }) });
      outbox({ at: Date.now(), to: u.name, via: 'phone', subject: msg.title });
      return true;
    } catch (e) { outbox({ at: Date.now(), to: u.name, via: 'phone failed', subject: msg.title, error: String(e.message || e) }); return false; }
  };
  // msg: { kind, title, body, path }. force skips the person's choices (used for the "send a test" button).
  N.send = (uids, msg, force) => {
    const league = LH.league.load(), doc = A.doc();
    uids.forEach(uid => {
      const u = doc.users[uid]; if (!u) return;
      const user = Object.assign({ id: uid }, u);
      if (force || wants(user, 'push', msg.kind)) N.push(user, msg, league);
      if (!force && wants(user, 'email', msg.kind)) N.email(user, msg.title, msg.body, false, league);
    });
  };
  N.teamUsers = (team) => { const doc = A.doc(); return Object.keys(doc.users).filter(k => (doc.users[k].teams || []).indexOf(team) > -1); };
  N.everyone = (league, msg) => N.send(Object.keys(A.doc().users), msg);
  const tname = (league, id) => (league.teams.filter(t => t.id === id)[0] || {}).name || 'A team';
  const pname = (id) => { try { const u = LH.data.universe(LH.league.load().settings.league.season).p[id]; return u ? u[0] : 'a player'; } catch (e) { return 'a player'; } };

  N.moveNews = (league, tx) => {
    const others = Object.keys(A.doc().users).filter(k => N.teamUsers(tx.team).indexOf(k) < 0);
    const body = tname(league, tx.team) + ' added ' + tx.adds.map(pname).join(', ') + (tx.drops.length ? ' and dropped ' + tx.drops.map(pname).join(', ') : '') + '.';
    N.send(others, { kind: 'league', title: 'League move', body, path: '#activity' });
  };
  N.tradeNews = (league, t, status) => {
    const give = t.give.map(pname).join(', ') || 'nothing', get = t.get.map(pname).join(', ') || 'nothing';
    const msgs = {
      offered: [N.teamUsers(t.to), 'New trade offer', tname(league, t.from) + ' offers ' + give + ' for your ' + get + '.'],
      rejected: [N.teamUsers(t.from), 'Trade declined', tname(league, t.to) + ' turned down your offer of ' + give + ' for ' + get + '.'],
      review: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade accepted, waiting for review', tname(league, t.from) + ' and ' + tname(league, t.to) + ' agreed: ' + give + ' for ' + get + '.'],
      waiting: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade accepted', 'It goes through when this week’s games are over.'],
      done: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade done', tname(league, t.from) + ' sent ' + give + ' to ' + tname(league, t.to) + ' for ' + get + '.'],
      vetoed: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade vetoed', 'The trade of ' + give + ' for ' + get + ' was vetoed.']
    }[status];
    if (msgs) N.send(msgs[0], { kind: 'trades', title: msgs[1], body: msgs[2], path: '#trades' });
  };
  N.waiverNews = (league, results) => {
    (results || []).forEach(c => {
      if (c.swapBack) { const tx = c.swapBack; N.send(N.teamUsers(tx.team), { kind: 'waivers', title: 'Back from their bye', body: pname(tx.adds[0]) + ' is back on your team' + (tx.drops.length ? ', and ' + pname(tx.drops[0]) + ' went on waivers' : '') + '.', path: '#team' }); return; }
      if (c.swap) { if (c.status === 'won') N.send(N.teamUsers(c.team), { kind: 'waivers', title: 'Bye-week swap done', body: 'You got ' + pname(c.add) + ' for the week.', path: '#team' }); return; }
      if (!c.add) return;
      N.send(N.teamUsers(c.team), { kind: 'waivers', title: c.status === 'won' ? 'Waiver claim won' : 'Waiver claim didn’t go through',
        body: (c.status === 'won' ? 'You got ' : 'You didn’t get ') + pname(c.add) + '.' + (c.note ? ' ' + c.note : ''), path: '#claims' });
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
