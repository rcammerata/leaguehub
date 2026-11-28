/*
 * Server, part 8: running the draft. Setting it up (order and keepers), starting, pausing, undoing a pick, the pick
 * clock (checked whenever anyone looks at the draft, so it runs on time without extra scheduled work), and turning
 * the finished draft into rosters.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, DR = LH.draft, D = LH.data;
  const X = LH.drafting = {};
  const fail = (msg) => { throw new Error(msg); };

  X.playerList = (league) => {
    const uni = D.universe(league.settings.league.season).p, nfl = D.nfl(league.settings.league.season);
    return Object.keys(uni).sort((a, b) => uni[b][3] - uni[a][3]).slice(0, 600).map(id => ({ id: Number(id), n: uni[id][0], pos: uni[id][1], tm: uni[id][2], own: uni[id][3], bye: nfl.byes[uni[id][2]] || null }));
  };
  // Best players first: by how widely they're rostered on ESPN (a good stand-in for draft rankings)
  X.ranked = (league) => X.playerList(league).map(p => p.id);
  const info = (league) => { const uni = D.universe(league.settings.league.season).p; return (id) => uni[id] ? { n: uni[id][0], pos: uni[id][1], tm: uni[id][2] } : null; };

  X.setup = (req, u) => ST.locked(() => {
    const league = G.load(), s = league.settings, old = ST.get('draft');
    if (old && old.status === 'live') fail('Pause the draft before changing it.');
    const sd = G.seasonDoc();
    const order = req.order && req.order.length ? req.order : DR.orderFrom(s, league.teams, league.lastSeason || null);
    const d = DR.create(s, league.teams, order);
    if (req.rounds) d.rounds = U.clamp(Number(req.rounds), 1, 40);
    const keepers = (req.keepers || sd.keepers || []).filter(k => k.player && k.team);
    if (keepers.length) {
      DR.placeKeepers(d, s, keepers.map(k => Object.assign({}, k, { round: s.keepers.cost === 'last' ? d.rounds : DR.keeperRound(s, k.lastRound, k.kept) })));
      sd.keepers = keepers; ST.put('season', sd);
    }
    ST.put('draft', d); LH.api.changed();
    return { draft: d };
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
    else if (req.action === 'finish') X.finish(league, d, now);
    else if (req.action === 'reset') { ST.del('draft'); LH.api.changed(); return { draft: null }; }
    else fail('Unknown draft action.');
    ST.put('draft', d); LH.api.changed();
    return { draft: d };
  });
  // Every pick goes through here: the clock is checked first, then the change, then everyone's screens update
  X.act = (req, fn) => ST.locked(() => {
    const u = LH.auth.who(req.t); if (!u) fail('Please sign in again.');
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d) fail('The draft hasn’t been set up yet.');
    const ctx = { now: Date.now(), by: u.id, info: info(league) };
    DR.tick(d, s, ctx, X.ranked(league));
    fn(d, s, ctx, u);
    if (d.status === 'done' && !d.applied) X.finish(league, d, ctx.now);
    ST.put('draft', d); LH.api.changed();
    return { draft: d, now: ctx.now };
  });
  X.tick = () => ST.locked(() => {
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d || d.status !== 'live') return 0;
    const made = DR.tick(d, s, { now: Date.now(), by: 'clock', info: info(league) }, X.ranked(league));
    if (made.length) {
      if (d.status === 'done' && !d.applied) X.finish(league, d, Date.now());
      ST.put('draft', d); LH.api.changed();
      const next = DR.current(d);
      if (next) LH.notify.send(LH.notify.teamUsers(next.team), { kind: 'draft', title: 'You’re on the clock', body: 'Round ' + next.round + ', pick ' + next.slot + '.', path: '#draft', priority: 4 });
    }
    return made.length;
  });
  // The draft becomes everyone's roster, and the app sets each team's best lineup
  X.finish = (league, d, now) => {
    const s = league.settings, st = G.state() || {};
    LH.moves.init(st, s, league.teams);
    const rosters = DR.rosters(d);
    Object.keys(rosters).forEach(t => { st.rosters[t] = rosters[t]; });
    d.status = 'done'; d.applied = now;
    ST.put('state', st);
    try { const sd = G.seasonDoc(); LH.extras.saveDraftInfo(sd, d.picks, d.keepers); ST.put('season', sd); } catch (e) {}
    try { const clk = G.clock(league, now); if (clk.current) { st.auto = st.auto || {}; const was = Object.assign({}, st.auto); league.teams.forEach(t => { st.auto[t.id] = true; }); G.autoLineups(league, st, clk); st.auto = was; ST.put('state', st); } } catch (e) {}
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
