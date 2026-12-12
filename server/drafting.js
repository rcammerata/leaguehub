/*
 * Server, part 8: running the draft. Setting it up (order and keepers), starting, pausing, undoing a pick, the pick
 * clock (checked whenever anyone looks at the draft, so it runs on time without extra scheduled work), and turning
 * the finished draft into rosters.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, DR = LH.draft, D = LH.data;
  const X = LH.drafting = {};
  const fail = (msg) => { throw new Error(msg); };

  // Best players first: ESPN's own draft rankings (PPR for a league with points per catch, standard without; half a
  // point per catch goes by the two together), then everyone ESPN doesn't rank, by how widely they're rostered. A
  // kicker or defense comes late, the way ESPN ranks them.
  X.playerList = (league) => {
    const s = league.settings, uni = D.universe(s.league.season).p, nfl = D.nfl(s.league.season), ranks = D.draftRanks(s.league.season).r || {};
    const rec = Number((s.scoring.items || {})[53]) || 0, w = rec >= 1 ? 1 : rec > 0 ? 0.5 : 0;
    const rank = (id) => { const r = ranks[id]; if (!r) return Infinity; return r[0] && r[1] ? w * r[0] + (1 - w) * r[1] : r[0] || r[1]; };
    return Object.keys(uni).sort((a, b) => (rank(a) - rank(b)) || (uni[b][3] - uni[a][3])).slice(0, 600)
      .map(id => ({ id: Number(id), n: uni[id][0], pos: uni[id][1], tm: uni[id][2], own: uni[id][3], bye: nfl.byes[uni[id][2]] || null }));
  };
  X.ranked = (league) => X.playerList(league).map(p => p.id);
  const info = (league) => { const uni = D.universe(league.settings.league.season).p; return (id) => uni[id] ? { n: uni[id][0], pos: uni[id][1], tm: uni[id][2] } : null; };

  // Everyone's screen checks the draft every 2 seconds while it's live. So that check costs almost nothing, it reads
  // a small "beacon" from the script cache (the draft's version and when the next pick is due); only when the
  // version changed does it send the whole draft, and only when a pick is due does it take the lock to make it.
  const BEACON = 'LH_DRAFT_BEACON';
  X.save = (d) => {
    ST.put('draft', d);
    try { CacheService.getScriptCache().put(BEACON, JSON.stringify({ v: ST.version('draft'), due: DR.due(d), status: d.status }), 21600); } catch (e) {}
    LH.api.changed();
  };
  X.beacon = () => {
    let b = null;
    try { b = JSON.parse(CacheService.getScriptCache().get(BEACON) || 'null'); } catch (e) { b = null; }
    if (b) return b;
    const d = ST.get('draft');
    b = { v: ST.version('draft'), due: d ? DR.due(d) : 0, status: d ? d.status : '' };
    try { CacheService.getScriptCache().put(BEACON, JSON.stringify(b), 21600); } catch (e) {}
    return b;
  };
  X.poll = (req) => {
    let b = X.beacon();
    const now = Date.now();
    if (b.due && now >= b.due) { X.tick(true); ST.forget(); b = X.beacon(); }
    if (req && req.v != null && Number(req.v) === Number(b.v)) return { same: true, v: b.v, now };
    return { draft: ST.get('draft'), v: b.v, now: Date.now() };
  };

  X.setup = (req, u) => ST.locked(() => {
    const league = G.load(), s = league.settings, old = ST.get('draft');
    if (old && old.status === 'live') fail('Pause the draft before changing it.');
    const sd = G.seasonDoc();
    const order = req.order && req.order.length ? req.order : DR.orderFrom(s, league.teams, league.lastSeason || null);
    const d = DR.create(s, league.teams, order);
    if (req.rounds) d.rounds = U.clamp(Number(req.rounds), 1, 40);
    const keepers = (req.keepers || sd.keepers || []).filter(k => k.player && k.team);
    if (keepers.length) { X.placeKeepers(d, s, keepers); sd.keepers = keepers; ST.put('season', sd); }
    X.save(d);
    return { draft: d, v: ST.version('draft') };
  });
  X.control = (req, u) => ST.locked(() => {
    const league = G.load(), s = league.settings, d = ST.get('draft'), now = Date.now();
    if (!d) fail('Set up the draft first.');
    const ctx = { now, by: u.id, info: info(league) };
    if (req.action === 'start') DR.start(d, now);
    else if (req.action === 'pause') DR.pause(d, now);
    else if (req.action === 'resume') DR.resume(d, now);
    else if (req.action === 'undo') DR.undo(d, ctx);
    else if (req.action === 'clock') { d.clock = U.clamp(Number(req.seconds) || 0, 0, 600); DR.resetClock(d, now); }
    else if (req.action === 'more') DR.addTime(d, Number(req.seconds) || 30, now);
    else if (req.action === 'away') { if (!d.order.some(t => t === req.team)) fail('That team isn’t in the draft.'); DR.setAway(d, req.team, !!req.on, now); }
    else if (req.action === 'fix') DR.fix(d, s, req.n, req.player, ctx);
    else if (req.action === 'finish') X.finish(league, d, now);
    else if (req.action === 'reset') { ST.del('draft'); try { CacheService.getScriptCache().remove(BEACON); } catch (e) {} LH.api.changed(); return { draft: null }; }
    else fail('Unknown draft action.');
    X.save(d);
    return { draft: d, v: ST.version('draft') };
  });
  // Every pick goes through here: the clock is checked first, then the change, then everyone's screens update
  X.act = (req, fn) => ST.locked(() => {
    const u = LH.auth.who(req.t); if (!u) fail('Please sign in again.');
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d) fail('The draft hasn’t been set up yet.');
    const ctx = { now: Date.now(), by: u.id, info: info(league) };
    if (DR.due(d) && ctx.now >= DR.due(d)) DR.tick(d, s, Object.assign({}, ctx, { n: null }), X.ranked(league));
    fn(d, s, ctx, u);
    if (d.status === 'done' && !d.applied) X.finish(league, d, ctx.now);
    X.save(d);
    return { draft: d, v: ST.version('draft'), now: ctx.now };
  });
  // Makes the picks that are due. From a screen's 2-second check (quick = true) it doesn't wait for the lock: if
  // someone else holds it, they're already making the pick, and the next check shows it.
  X.tick = (quick) => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(quick ? 200 : 25000)) return 0;
    let made = [], next = null;
    try {
      ST.forget();
      const league = G.load(), s = league.settings, d = ST.get('draft');
      if (!d || d.status !== 'live') return 0;
      made = DR.tick(d, s, { now: Date.now(), by: 'clock', info: info(league) }, X.ranked(league));
      if (made.length) {
        if (d.status === 'done' && !d.applied) X.finish(league, d, Date.now());
        X.save(d);
        next = DR.current(d);
      }
    } finally { lock.releaseLock(); }
    // the "you're on the clock" notice goes out after the lock is free, so nobody waits on it
    if (next) try { LH.notify.send(LH.notify.teamUsers(next.team), { kind: 'draft', title: 'You’re on the clock', body: 'Round ' + next.round + ', pick ' + next.slot + '.', path: '#draft', priority: 4 }); } catch (e) {}
    return made.length;
  };
  // Keepers into a draft that hasn't started: each in the round its cost says (or the team's last pick), in place of
  // any placed before
  X.placeKeepers = (d, s, keepers) => {
    d.picks = (d.picks || []).filter(p => !p.keeper);
    DR.placeKeepers(d, s, (keepers || []).filter(k => k.player && k.team).map(k => Object.assign({}, k, { round: s.keepers.cost === 'last' ? d.rounds : DR.keeperRound(s, k.lastRound, k.kept) })));
  };
  // The draft becomes everyone's roster (last season's teams, kept through the preseason, go), and the app sets each
  // team's best lineup
  X.finish = (league, d, now) => {
    const s = league.settings, st = G.state() || {};
    LH.moves.init(st, s, league.teams);
    const rosters = DR.rosters(d);
    league.teams.forEach(t => { st.rosters[t.id] = rosters[t.id] || []; });
    delete st.lastYear;
    d.status = 'done'; d.applied = now;
    ST.put('state', st);
    try { const sd = G.seasonDoc(); LH.extras.saveDraftInfo(sd, d.picks, d.keepers); ST.put('season', sd); } catch (e) {}
    try { const clk = G.clock(league, now); if (clk.current) { st.auto = st.auto || {}; const was = Object.assign({}, st.auto); league.teams.forEach(t => { st.auto[t.id] = true; }); G.autoLineups(league, st, clk); st.auto = was; ST.put('state', st); } } catch (e) {}
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
