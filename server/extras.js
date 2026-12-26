/*
 * Server, part 11: the message board, direct messages between teams, league history, keepers, and starting the next
 * season.
 *   msgs doc:     { board: [{ id, at, by, team, text, replies: [{ id, at, by, team, text }] }],
 *                   dms: { 'tA|tB': [{ id, at, by, from, text }] } }        ('c' stands for a commissioner without a team)
 *   msgread doc:  { uid: { board: ms, dm: { 'tA|tB': ms } } }
 *   league.history: [{ season, teams, champion: [{ team, manager }], points: [{ team, manager, points }], note }]
 *   season doc:   draftInfo: { rounds: { player: round }, kept: { player: team } }   (this season's draft)
 *   keepers doc:  { season, picks: { team: [player] }, at: { team: ms }, locked }   (picks for next season)
 * Messages are only ever sent to people signed in to the league (never in the public league snapshot).
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store, A = LH.auth, G = LH.league, DR = LH.draft, API = LH.api, N = LH.notify;
  const H = API.HANDLERS;
  const fail = (msg) => { throw new Error(msg); };
  const X = LH.extras = {};
  const me = (req) => { const u = A.who(req.t); if (!u) fail('Please sign in again.'); return u; };
  const commish = (req) => { const u = me(req); if (u.role !== 'commish') fail('Only the commissioner can do that.'); return u; };
  const teamName = (league, id) => id === 'c' ? 'Commissioner' : ((league.teams.filter(t => t.id === id)[0] || {}).name || 'A team');
  const short = (text, n) => { text = String(text).replace(/\s+/g, ' ').trim(); return text.length > n ? text.slice(0, n - 1) + '…' : text; };

  // ---- Messages
  const BOARD_MAX = 300, DM_MAX = 300;
  X.msgs = () => { const d = ST.get('msgs') || {}; d.board = d.board || []; d.dms = d.dms || {}; return d; };
  // Who a person writes as: their team (the first one, for someone with two), or 'c' for a commissioner without one
  const myKey = (u) => (u.teams || [])[0] || (u.role === 'commish' ? 'c' : '');
  const dmKey = (a, b) => [a, b].sort().join('|');
  const keyUsers = (k) => k === 'c' ? Object.keys(A.doc().users).filter(id => A.doc().users[id].role === 'commish') : N.teamUsers(k);
  const unread = (u) => {
    const d = X.msgs(), r = (ST.get('msgread') || {})[u.id] || {}, mine = myKey(u);
    const since = r.board || 0;
    let board = 0;
    d.board.forEach(p => { if (p.at > since && p.by !== u.id) board++; (p.replies || []).forEach(x => { if (x.at > since && x.by !== u.id) board++; }); });
    let dms = 0;
    if (mine) Object.keys(d.dms).forEach(k => { if (k.split('|').indexOf(mine) < 0) return; const s2 = (r.dm || {})[k] || 0; d.dms[k].forEach(m => { if (m.at > s2 && m.by !== u.id) dms++; }); });
    return { board, dms };
  };
  X.unread = unread;
  const markRead = (u, what) => ST.locked(() => {
    const all = ST.get('msgread') || {}, r = all[u.id] = all[u.id] || { board: 0, dm: {} };
    r.dm = r.dm || {};
    if (what === 'board') r.board = Date.now(); else r.dm[what] = Date.now();
    ST.put('msgread', all);
  });
  const person = (league, users, uid, team) => ({ name: (users[uid] || {}).name || 'Someone', team: team || '' });
  const outPost = (league, users, p) => Object.assign({}, p, { who: person(league, users, p.by, p.team), replies: (p.replies || []).map(x => Object.assign({}, x, { who: person(league, users, x.by, x.team) })) });

  H.msgs = (req) => {
    const u = me(req), league = G.load(), d = X.msgs(), users = A.doc().users, mine = myKey(u), r = (ST.get('msgread') || {})[u.id] || {};
    const convos = mine ? Object.keys(d.dms).filter(k => k.split('|').indexOf(mine) > -1 && d.dms[k].length).map(k => {
      const list = d.dms[k], other = k.split('|').filter(x => x !== mine)[0] || mine, last = list[list.length - 1], since = (r.dm || {})[k] || 0;
      return { key: k, with: other, last: { at: last.at, text: short(last.text, 90), mine: last.by === u.id }, unread: list.filter(m => m.at > since && m.by !== u.id).length };
    }).sort((a, b) => b.last.at - a.last.at) : [];
    const out = { board: d.board.slice(-80).reverse().map(p => outPost(league, users, p)), convos, boardRead: r.board || 0, me: mine };
    if (req.read) markRead(u, 'board');
    return out;
  };
  H.dm = (req) => {
    const u = me(req), league = G.load(), mine = myKey(u), other = String(req.with || '');
    if (!mine) fail('You need a team to send direct messages.');
    if (other !== 'c' && !league.teams.some(t => t.id === other)) fail('That team doesn’t exist.');
    const k = dmKey(mine, other), d = X.msgs(), users = A.doc().users;
    const list = (d.dms[k] || []).map(m => Object.assign({}, m, { who: person(league, users, m.by, m.from), mine: m.by === u.id }));
    markRead(u, k);
    return { with: other, msgs: list };
  };
  H.post = (req) => {
    const u = me(req), text = String(req.text || '').replace(/\r/g, '').trim();
    if (!text) fail('Write something first.');
    if (text.length > 2000) fail('That’s too long (2,000 characters at most).');
    const league = G.load(), mine = myKey(u), now = Date.now(), id = 'm' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const who = u.name + (mine && mine !== 'c' ? ' (' + teamName(league, mine) + ')' : '');
    let notify = null;
    ST.locked(() => {
      const d = X.msgs();
      if (req.to) {
        const to = String(req.to);
        if (!mine) fail('You need a team to send direct messages.');
        if (to === mine) fail('That’s your own team.');
        if (to !== 'c' && !league.teams.some(t => t.id === to)) fail('That team doesn’t exist.');
        const k = dmKey(mine, to);
        (d.dms[k] = d.dms[k] || []).push({ id, at: now, by: u.id, from: mine, text });
        d.dms[k] = d.dms[k].slice(-DM_MAX);
        notify = { uids: keyUsers(to).filter(x => x !== u.id), msg: { kind: 'dms', title: 'Message from ' + (mine === 'c' ? 'the commissioner' : teamName(league, mine)), body: u.name + ': ' + short(text, 160), path: '#messages/dm/' + mine } };
      } else if (req.reply) {
        const p = d.board.filter(x => x.id === req.reply)[0];
        if (!p) fail('That post was deleted.');
        p.replies = (p.replies || []).concat([{ id, at: now, by: u.id, team: mine, text }]).slice(-200);
        // the post's writer and everyone who replied hear about it
        const people = U.uniq([p.by].concat(p.replies.map(x => x.by))).filter(x => x !== u.id);
        notify = { uids: people, msg: { kind: 'board', title: who + ' replied', body: short(text, 160), path: '#messages' } };
      } else {
        d.board.push({ id, at: now, by: u.id, team: mine, text, replies: [] });
        d.board = d.board.slice(-BOARD_MAX);
        notify = { uids: Object.keys(A.doc().users).filter(x => x !== u.id), msg: { kind: 'board', title: who + ' posted', body: short(text, 160), path: '#messages' } };
      }
      ST.put('msgs', d);
    });
    try { if (notify && notify.uids.length) N.send(notify.uids, notify.msg); } catch (e) { console.log('Message notification failed: ' + e.message); }
    return { id, message: 'Sent.' };
  };
  H.msgDelete = (req) => {
    const u = me(req);
    return ST.locked(() => {
      const d = X.msgs(), id = String(req.id || '');
      const can = (m) => m.by === u.id || u.role === 'commish';
      let hit = false;
      d.board = d.board.filter(p => { if (p.id === id) { if (!can(p)) fail('You can only delete your own messages.'); hit = true; return false; } return true; });
      d.board.forEach(p => { p.replies = (p.replies || []).filter(x => { if (x.id === id) { if (!can(x)) fail('You can only delete your own messages.'); hit = true; return false; } return true; }); });
      Object.keys(d.dms).forEach(k => { d.dms[k] = d.dms[k].filter(m => { if (m.id === id) { if (m.by !== u.id) fail('You can only delete your own messages.'); hit = true; return false; } return true; }); });
      if (!hit) fail('That message was already deleted.');
      ST.put('msgs', d);
      return { message: 'Deleted.' };
    });
  };
  // The signed-in person's unread count rides along with "me" (the app asks for it on every refresh)
  const meBase = H.me;
  H.me = (req) => { const r = meBase(req); try { r.me.unread = unread(me(req)); } catch (e) {} return r; };

  // ---- League history: past seasons, kept by the commissioner (and the finished season, added on its own)
  const cleanPlace = (x, withPts) => {
    if (!x || !(x.team || x.manager)) return null;
    const o = { team: short(x.team || '', 60), manager: short(x.manager || '', 40) };
    if (withPts && x.points != null && x.points !== '' && isFinite(Number(x.points))) o.points = U.round(Number(x.points), 2);
    return o;
  };
  X.cleanSeason = (h) => {
    const season = Math.round(Number(h.season));
    if (!(season >= 1950 && season <= 2100)) fail('Pick a season year.');
    const champion = (h.champion || h.superBowl || []).map(x => cleanPlace(x)).filter(Boolean).slice(0, 3);
    const points = (h.points || h.totalPoints || []).map(x => cleanPlace(x, true)).filter(Boolean).slice(0, 3);
    if (!champion.length && !points.length && !String(h.note || '').trim()) fail('Fill in at least the champion.');
    const out = { season, champion, points };
    if (Number(h.teams) > 0) out.teams = Math.min(40, Math.round(Number(h.teams)));
    if (String(h.note || '').trim()) out.note = short(h.note, 300);
    return out;
  };
  const putSeason = (league, entry) => {
    league.history = (league.history || []).filter(x => Number(x.season) !== entry.season).concat([entry]).sort((a, b) => b.season - a.season);
  };
  H.historySave = (req) => { commish(req); return ST.locked(() => { const league = G.load(), e = X.cleanSeason(req.season || {}); putSeason(league, e); ST.put('league', league); API.changed(); return { message: 'Saved ' + e.season + '.' }; }); };
  H.historyDelete = (req) => { commish(req); return ST.locked(() => { const league = G.load(), y = Number(req.year); league.history = (league.history || []).filter(x => Number(x.season) !== y); ST.put('league', league); API.changed(); return { message: 'Removed ' + y + '.' }; }); };
  // The finished season, from the bracket and the points race (top three of each)
  X.seasonEntry = (league, sd) => {
    const standings = G.standings(league, sd, 99), br = G.bracket(league, sd, standings);
    if (!br || !br.champion) return null;
    const mgr = (id) => { const users = A.doc().users; const k = Object.keys(users).filter(x => (users[x].teams || []).indexOf(id) > -1)[0]; return k ? users[k].name : ''; };
    const nm = (id) => teamName(league, id);
    const totals = league.teams.map(t => ({ id: t.id, pts: U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])) })).sort((a, b) => b.pts - a.pts);
    return { season: league.settings.league.season, teams: league.teams.length,
      champion: [br.champion, br.runnerUp, br.third].filter(Boolean).map(id => ({ team: nm(id), manager: mgr(id) })),
      points: totals.slice(0, 3).map(x => ({ team: nm(x.id), manager: mgr(x.id), points: U.round(x.pts, 2) })) };
  };
  // Run by the 10-minute job: the edition's own history the first time, then each season once it's over
  X.historyJob = (clk) => {
    const P = PropertiesService.getScriptProperties();
    let made = '';
    ST.locked(() => {
      const league = G.load(); if (!league) return;
      // settings that are new in this version start at the edition's own values (nobody could have changed them yet)
      if (!P.getProperty('LH_NEW_DEFAULTS_1')) {
        const dflt = (LH.PRODUCT || {}).defaults || {}, ch = {};
        ['league.champLabel', 'league.founded'].forEach(k => { if (dflt[k] != null) ch[k] = dflt[k]; });
        if (Object.keys(ch).length) { league.settings = LH.settings.apply(league.settings, ch); ST.put('league', league); API.changed(); }
        P.setProperty('LH_NEW_DEFAULTS_1', '1');
      }
      // the edition's own league name and short name (an ESPN import used to replace the name with ESPN's)
      if (!P.getProperty('LH_NEW_DEFAULTS_2')) {
        const dflt = (LH.PRODUCT || {}).defaults || {}, ch = {}, cur = league.settings;
        if (dflt['league.name'] && cur.league.name !== dflt['league.name']) ch['league.name'] = dflt['league.name'];
        if (dflt['brand.appName'] && !cur.brand.appName) ch['brand.appName'] = dflt['brand.appName'];
        if (Object.keys(ch).length) { league.settings = LH.settings.apply(league.settings, ch); ST.put('league', league); API.changed(); }
        P.setProperty('LH_NEW_DEFAULTS_2', '1');
      }
      // one-time rule changes the edition lists for a league that's already running (each runs once, by its key)
      ((LH.PRODUCT || {}).oneTime || []).forEach(o => {
        if (!o || !o.key || P.getProperty(o.key)) return;
        // (was: only while these are still what they were, like a logo nobody has changed)
        if (o.was && Object.keys(o.was).some(k => { const v = U.deepGet(league.settings, k) || {}; return JSON.stringify([v.type, v.value, v.color]) !== JSON.stringify([o.was[k].type, o.was[k].value, o.was[k].color]); })) { P.setProperty(o.key, '1'); return; }
        // (ifEmpty: only settings nobody has filled in yet, like house rules the commissioner may have typed)
        const set = {}; Object.keys(o.set || {}).forEach(k => { if (!o.ifEmpty || !U.deepGet(league.settings, k)) set[k] = o.set[k]; });
        if (Object.keys(set).length) { league.settings = LH.settings.apply(league.settings, set); ST.put('league', league); API.changed(); }
        P.setProperty(o.key, '1');
      });
      const seed = (LH.PRODUCT || {}).history || [];
      if (seed.length && !P.getProperty('LH_HIST_SEEDED')) {
        seed.forEach(h => { if (!(league.history || []).some(x => Number(x.season) === Number(h.season))) putSeason(league, X.cleanSeason(h)); });
        P.setProperty('LH_HIST_SEEDED', '1'); ST.put('league', league); API.changed(); made = 'history added';
      }
      if (clk && clk.current == null) {
        const s = league.settings, sd = G.seasonDoc();
        if (!(league.history || []).some(x => Number(x.season) === s.league.season) && Object.keys(sd.results || {}).length) {
          const e = X.seasonEntry(league, sd);
          if (e) { putSeason(league, e); ST.put('league', league); API.changed(); made = 'season ' + e.season + ' added to history'; }
        }
      }
    });
    return made;
  };

  // ---- Keepers
  // What keeping a player would cost: his tag (K kept this season, R3 drafted in round 3, UD not drafted), the round
  // of the pick he uses next season (or none), and the keeper fee
  X.costOf = (s, info, player) => {
    const pid = String(player), kept = (info.kept || {})[pid], round = Number((info.rounds || {})[pid]) || 0;
    const tag = kept ? 'K' : round ? 'R' + round : 'UD';
    return { tag, round: DR.keeperRound(s, round || null, !!kept), fee: s.money.enabled ? LH.money.keeperFee(s, round, !!kept) : 0, keptBy: kept || '' };
  };
  // This season's keepers with what they cost: by last year's round (sd.keepers, saved at the new season or copied
  // from ESPN with last year's draft), or, without that, only who was kept in this season's draft
  X.seasonKeepers = (s, sd) => {
    const list = (sd.keepers || []).filter(k => k.player && k.team && (sd.keepersFor == null || sd.keepersFor === s.league.season));
    const kept = (sd.draftInfo || {}).kept || {};
    if (list.length) return list.map(k => ({ team: k.team, player: Number(k.player), tag: k.kept ? 'K' : k.lastRound ? 'R' + k.lastRound : 'UD', fee: s.money.enabled ? LH.money.keeperFee(s, k.lastRound, k.kept) : 0, round: DR.keeperRound(s, k.lastRound || null, !!k.kept), known: true }));
    return Object.keys(kept).map(pid => ({ team: kept[pid], player: Number(pid), tag: '', fee: 0, round: null, known: false }));
  };
  const kdoc = (season) => { const d = ST.get('keepers'); return d && d.season === season ? d : { season, picks: {}, at: {}, locked: false }; };
  // Keeper picks are for next season once this one is over, or, in the preseason (after Start the Next Season and
  // until the draft starts), for this season, from last season's teams. Either way a player's cost comes from the
  // draft before (info), and picking closes when the commissioner closes it or the draft starts.
  const pickState = (league, clk, st) => {
    const s = league.settings, sd = G.seasonDoc(), pre = G.preseason(league, st || G.state());
    const over = !pre && clk.current == null && Object.keys(sd.results || {}).length > 0, forSeason = pre ? s.league.season : s.league.season + 1, d = kdoc(forSeason);
    const draft = ST.get('draft'), started = pre && !!draft && ['live', 'paused', 'done'].indexOf(draft.status) > -1;
    return { pre, over, forSeason, started, open: s.keepers.max > 0 && (over || pre) && !d.locked && !started, doc: d, info: (pre ? sd.lastInfo : sd.draftInfo) || {} };
  };
  // Whether everyone's keepers for this season show (in the preseason, once picking is closed or the draft starts)
  X.keepersShown = (league, st) => { if (!G.preseason(league, st)) return true; const ps = pickState(league, G.clock(league, Date.now()), st); return !ps.open; };
  // This season's keepers from the preseason's picks, with last season's rounds; and, when the draft is set up but
  // hasn't started, the draft gets them too
  const syncKeepers = (league, sd, ps) => {
    const s = league.settings, list = [];
    Object.keys(ps.doc.picks || {}).forEach(t => (ps.doc.picks[t] || []).forEach(pid => list.push({ team: t, player: Number(pid), lastRound: Number((ps.info.rounds || {})[String(pid)]) || null, kept: !!(ps.info.kept || {})[String(pid)] })));
    sd.keepers = list; sd.keepersFor = s.league.season;
    const d = ST.get('draft');
    if (d && d.status === 'setup') { LH.drafting.placeKeepers(d, s, list); LH.drafting.save(d); }
  };
  const checkPicks = (league, s, sd, team, players, st, info) => {
    const roster = (st.rosters[team] || []).map(e => Number(e.id));
    info = info || sd.draftInfo || {};
    players = U.uniq((players || []).map(Number).filter(Boolean));
    if (players.length > s.keepers.max) fail('You can keep ' + U.plural(s.keepers.max, 'player') + ' at most.');
    players.forEach(p => {
      if (roster.indexOf(p) < 0) fail('You can only keep players on your roster.');
      if (s.keepers.noRepeat && (info.kept || {})[String(p)] === team) fail('You kept ' + ((LH.data.universe(s.league.season).p[p] || [])[0] || 'that player') + ' last time, so you can’t keep them again.');
    });
    return players;
  };
  H.keepers = (req) => {
    // (a league on ESPN: anyone sees this season's keepers; they're picked on ESPN. A league with its public page on:
    // anyone not signed in sees this season's keepers too)
    const onEspn = (G.load() || { settings: { league: {} } }).settings.league.mode === 'espn';
    const who = req.t ? A.who(req.t) : null, visitor = !onEspn && !who && !API.isPrivate();
    const u = onEspn || visitor ? (who || { role: '', teams: [] }) : me(req), league = G.load(), s = league.settings, sd = G.seasonDoc(), st = G.state(), clk = G.clock(league, Date.now());
    const ps = pickState(league, clk, st), info = ps.info, teams = u.role === 'commish' ? league.teams.map(t => t.id) : (u.teams || []);
    const rows = G.rows(league, st, clk, clk.current || clk.shown || 1);
    const p = (id) => { const r = G.row(league, clk, clk.current || clk.shown || 1, id, rows); return Object.assign({ id: Number(id), n: r.n, pos: r.pos, tm: r.tm }, X.costOf(s, info, id)); };
    // this season's keepers (from the draft, or the preseason's picks once they show), and each of my players' cost
    // for the season the picks are for
    const showAll = u.role === 'commish' || !ps.open;
    const current = X.seasonKeepers(s, sd).filter(k => !ps.pre || showAll || teams.indexOf(k.team) > -1).map(k => ({ team: k.team, player: Object.assign(p(k.player), { tag: k.tag, fee: k.fee, round: k.round, known: k.known }) }));
    const mine = {};
    teams.forEach(t => { mine[t] = (st.rosters[t] || []).map(e => p(e.id)).sort((a, b) => (a.fee - b.fee) || a.n.localeCompare(b.n)); });
    // the picks: yours, or everyone's once picking is closed (the commissioner always sees them all)
    const picks = {};
    Object.keys(ps.doc.picks || {}).forEach(t => { if (showAll || teams.indexOf(t) > -1) picks[t] = (ps.doc.picks[t] || []).map(p); });
    // (next: the season the picks are for; from: the season whose draft sets what each player costs)
    const base = { season: s.league.season, next: ps.forSeason, from: ps.forSeason - 1, pre: ps.pre || undefined, started: ps.started || undefined, max: s.keepers.max, over: ps.over, haveRounds: !!Object.keys(info.rounds || {}).length };
    if (onEspn || visitor) return Object.assign(base, { espn: onEspn || undefined, visitor: visitor || undefined, open: false, locked: true, current: ps.pre && ps.open ? [] : current, mine: {}, picks: {}, hidden: true });
    return Object.assign(base, { open: ps.open, locked: !!ps.doc.locked, current, mine, picks, hidden: !showAll });
  };
  H.keeperPick = (req) => {
    const u = me(req);
    return ST.locked(() => {
      const league = G.load(), s = league.settings, sd = G.seasonDoc(), st = G.state(), clk = G.clock(league, Date.now());
      if (!s.keepers.max) fail('This league doesn’t have keepers.');
      const team = String(req.team || '');
      if (!league.teams.some(t => t.id === team)) fail('That team doesn’t exist.');
      const boss = u.role === 'commish';
      if (!boss && (u.teams || []).indexOf(team) < 0) fail('That isn’t your team.');
      const ps = pickState(league, clk, st);
      if (!boss && !ps.open) fail(ps.started ? 'The draft has started, so keepers are set.' : ps.doc.locked ? 'Keeper picks are closed.' : 'Keeper picks open when the season is over.');
      if (ps.started) fail('The draft has started, so keepers are set. To change one, reset the draft first.');
      const players = checkPicks(league, s, sd, team, req.players, st, ps.info);
      const d = ps.doc; d.picks[team] = players; d.at[team] = Date.now();
      ST.put('keepers', d);
      if (ps.pre) { syncKeepers(league, sd, ps); ST.put('season', sd); API.changed(); }
      return { message: players.length ? (boss && (u.teams || []).indexOf(team) < 0 ? 'Saved their keeper.' : 'Saved your keeper.') : 'No keeper for now.' };
    });
  };
  H.keeperLock = (req) => { commish(req); return ST.locked(() => { const league = G.load(), ps = pickState(league, G.clock(league, Date.now()), G.state()), d = ps.doc; d.locked = !!req.locked; ST.put('keepers', d); API.changed(); return { message: d.locked ? 'Keeper picks are closed.' : 'Keeper picks are open again.' }; }); };
  // The draft remembers each player's round and who was kept (for next season's keeper costs)
  X.saveDraftInfo = (sd, picks, keepers) => {
    const rounds = {}, kept = {};
    (picks || []).forEach(p => { if (!p.player) return; rounds[String(p.player)] = Number(p.round) || rounds[String(p.player)] || 0; if (p.keeper) kept[String(p.player)] = p.team; });
    (keepers || []).forEach(k => { if (k.player) kept[String(k.player)] = k.team; });
    sd.draftInfo = { rounds, kept, at: Date.now() };
  };

  // ---- The next season: last season's results are saved, rosters empty out (keepers come back in the draft),
  // and everything starts over with a new schedule. The commissioner does this once, before the draft.
  H.newSeason = (req) => {
    commish(req);
    return ST.locked(() => {
      const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now());
      if (clk.current != null && !req.force) fail('The season isn’t over yet.');
      const year = s.league.season, standings = G.standings(league, sd, 99);
      const e = X.seasonEntry(league, sd); if (e && !(league.history || []).some(x => Number(x.season) === year)) putSeason(league, e);
      ST.put('archive_' + year, { at: Date.now(), state: st, season: sd, draft: ST.get('draft') || null });
      const points = {}; league.teams.forEach(t => { points[t.id] = U.round(U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])), 2); });
      league.lastSeason = { season: year, standings: standings.map(r => ({ id: r.id, w: r.w, l: r.l, t: r.t, pf: r.pf })), points };
      const kd = kdoc(year + 1), info = sd.draftInfo || {};
      const keepers = [];
      Object.keys(kd.picks || {}).forEach(t => (kd.picks[t] || []).forEach(pid => keepers.push({ team: t, player: Number(pid), lastRound: Number((info.rounds || {})[String(pid)]) || null, kept: !!(info.kept || {})[String(pid)] })));
      // (whole-dollar prizes with the extra going to next season: what this season's rounding left)
      let carryIn = 0;
      if (s.money.enabled && s.money.rounding === 'carry') {
        try { carryIn = LH.money.summary(s, league.teams, sd.results || {}, st.tx || [], sd.keepers || [], G.places(league, sd, standings, G.bracket(league, sd, standings)), sd.payments || [], sd.carryIn, G.moneyOpts(league)).leftover || 0; } catch (err) { carryIn = 0; }
      }
      league.settings = LH.settings.apply(s, { 'league.season': year + 1, 'draft.when': null });
      const ns = league.settings;
      // (lastInfo: last season's draft rounds and keepers, for what keeping each player costs in the preseason)
      ST.put('season', { schedule: LH.season.makeSchedule(ns, league.teams), results: {}, bench: {}, lineups: {}, final: {}, keepers, keepersFor: year + 1, payments: [], carryIn: carryIn || undefined, lastInfo: info });
      const fresh = {}; LH.moves.init(fresh, ns, league.teams);
      fresh.order = DR.orderFrom(ns, league.teams, league.lastSeason);
      // last season's teams stay on My Team (to look at, and to pick keepers from) until the draft is done
      league.teams.forEach(t => { fresh.rosters[t.id] = (st.rosters[t.id] || []).map(e => ({ id: e.id, slot: e.slot })); });
      fresh.lastYear = year;
      ST.put('state', fresh);
      ST.del('draft');
      ST.put('league', league); API.changed();
      return { message: 'The ' + (year + 1) + ' season is ready. ' + (s.keepers.max ? 'Managers can pick their keepers now. ' : '') + 'Set up the draft next.' };
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
