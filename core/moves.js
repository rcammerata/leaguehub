/*
 * League engine, part 8: player moves. Free-agent pickups, drops, waiver claims and processing, trades, pickup limits
 * and fees, and commissioner moves. Everything works on the league's state object:
 *   st.rosters  { teamId: [{ id, slot, at, how }] }
 *   st.waivers  { playerId: { until, from, at, byeDrop: { team, week } } }   (players on waivers)
 *   st.claims   [{ id, team, add, drop, bid, rank, at, status, note }]
 *   st.trades   [{ id, from, to, give, get, dropFrom, dropTo, status, at, … }]
 *   st.tx       [{ id, at, week, type, team, adds, drops, fee, by, note }]   (the transaction log)
 *   st.faab     { teamId: dollars left }    st.order [teamIds] (waiver priority, first = first in line)
 * ctx has info(id) → { n, pos, inj, tm }, locked(id) → game started this week, byeWeek(id), now, week, by (user id).
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup;
  const M = LH.moves = {};

  M.init = (st, s, teams) => {
    st.rosters = st.rosters || {}; st.waivers = st.waivers || {}; st.claims = st.claims || []; st.trades = st.trades || []; st.tx = st.tx || [];
    st.faab = st.faab || {}; st.order = st.order && st.order.length ? st.order : teams.map(t => t.id);
    teams.forEach(t => { st.rosters[t.id] = st.rosters[t.id] || []; if (st.faab[t.id] == null) st.faab[t.id] = s.waivers.budget; });
    return st;
  };
  M.owner = (st, pid) => { const ids = Object.keys(st.rosters); for (let i = 0; i < ids.length; i++) if (st.rosters[ids[i]].some(e => String(e.id) === String(pid))) return ids[i]; return ''; };
  // The next time waivers are processed, at or after `ms` (every day at the league's hour, Eastern time)
  M.nextRun = (s, ms) => { const p = U.et(ms); let t = U.etToMs(p.y, p.m, p.d, s.waivers.hour, 0); if (t < ms) t += U.DAY; return t; };
  // 'free', 'waivers' or the team that has him
  // Waivers by the week, like ESPN (its defaults: a 1-day waiver period, run each morning about 3 AM Eastern): when a
  // week rolls over (Tuesday 3 AM), every player nobody has is on waivers until the first run a waiver period later,
  // Wednesday's 3 AM run with the usual settings, whether or not he played that week (a kicker on his bye too), so
  // every team gets a fair shot at them. And a player whose game has started is on waivers (no picking him up after he
  // scored) until that same run after his week. ctx.rollover(week) comes from the NFL calendar; without it, the next run.
  M.clearsAfter = (s, week, ctx) => {
    const days = Math.max(0, Number(s.waivers.days) || 0), r = ctx.rollover ? ctx.rollover(week) : 0;
    return r ? M.nextRun(s, r + days * U.DAY) : 0;
  };
  M.lockUntil = (s, pid, ctx) => {
    if (s.waivers.gameLock && ctx.locked(pid)) return M.clearsAfter(s, ctx.week, ctx) || M.nextRun(s, ctx.now);
    if (Number(s.waivers.days) > 0 && ctx.week > 1) { const t = M.clearsAfter(s, ctx.week - 1, ctx); if (t > ctx.now) return t; }
    return 0;
  };
  M.status = (st, s, pid, ctx) => {
    const team = M.owner(st, pid);
    if (team) return team;
    if (st.held && st.held[pid]) return 'held';   // a kicker or defense on a bye-week swap: held for his team
    return M.waiverUntil(st, s, pid, ctx) > ctx.now ? 'waivers' : 'free';
  };
  // When a player on waivers can be picked up: the later of his own waiver period (if he was dropped) and the game lock
  M.waiverUntil = (st, s, pid, ctx) => {
    const w = st.waivers[pid], dropped = w && w.until > ctx.now ? w.until : 0, lock = M.lockUntil(s, pid, ctx);
    return Math.max(dropped, lock > ctx.now ? lock : 0);
  };

  // ---- Checks shared by every way of adding a player
  const fail = (msg) => { throw new Error(msg); };
  const name = (ctx, pid) => (ctx.info(pid) || {}).n || 'That player';
  M.checkRoster = (s, roster, ctx) => {
    const active = roster.filter(e => e.slot !== 'IR');
    const max = S.rosterSize(s);
    if (active.length > max) fail('That would put you at ' + active.length + ' players. The most is ' + max + ' (plus IR), so pick someone to drop.');
    const irMax = s.roster.slots.IR || 0;
    if (roster.filter(e => e.slot === 'IR').length > irMax) fail('Your IR spots are full.');
    const count = U.groupBy(active, e => (ctx.info(e.id) || {}).pos);
    S.POSITIONS.forEach(p => { const lim = s.roster.limits[p]; if (lim && (count[p] || []).length > lim) fail('You can have at most ' + lim + ' ' + S.posLabel(s, p) + (lim === 1 ? '' : 's') + '.'); });
  };
  // A team's pickups (this week, and the season): undone ones don't count unless the commissioner kept them in the
  // count, and the commissioner's changes to the team's transaction count change the season's number
  M.addsCount = (st, team, week) => {
    const mine = st.tx.filter(t => t.team === team && ((t.type === 'add' || t.type === 'claim') && (!t.undone || t.keepCount) || LH.money.countedCommish(t)));
    const fixed = U.sum(st.tx.filter(t => t.team === team && LH.money.isCountFix(t)), t => Math.round(U.num(t.fix.delta)));
    return { week: mine.filter(t => t.week === week).length, season: Math.max(0, mine.length + fixed) };
  };
  const checkLimits = (st, s, team, ctx) => {
    const c = M.addsCount(st, team, ctx.week);
    if (s.waivers.addsPerWeek && c.week >= s.waivers.addsPerWeek) fail('You’ve used all ' + s.waivers.addsPerWeek + ' pickups for this week.');
    if (s.waivers.addsPerSeason && c.season >= s.waivers.addsPerSeason) fail('You’ve used all ' + s.waivers.addsPerSeason + ' pickups for the season.');
  };
  M.moveFee = (st, s, team) => {
    if (!s.money.enabled || !s.money.moveFee) return 0;
    return M.addsCount(st, team).season >= s.money.freeMoves ? s.money.moveFee : 0;
  };
  const checkDrop = (st, team, drop, ctx) => {
    if (!drop) return;
    if (M.owner(st, drop) !== team) fail(name(ctx, drop) + ' isn’t on your team anymore.');
    if (ctx.locked(drop)) fail(name(ctx, drop) + '’s game has started, so they can’t be dropped until next week.');
  };
  const log = (st, ctx, t) => { const tx = Object.assign({ id: U.id('x'), at: ctx.now, week: ctx.week, by: ctx.by || '' }, t); st.tx.push(tx); return tx; };

  // Drops a player: he goes on waivers. If he's a K or D/ST on his bye week and the league uses bye-week protection,
  // his old team gets first dibs on him when he clears.
  const release = (st, s, team, pid, ctx) => {
    st.rosters[team] = st.rosters[team].filter(e => String(e.id) !== String(pid));
    const p = ctx.info(pid) || {};
    const until = s.waivers.days > 0 ? M.nextRun(s, ctx.now + s.waivers.days * U.DAY) : 0;
    const bye = s.waivers.byeDrop && (p.pos === 'K' || p.pos === 'DST') && ctx.byeWeek && ctx.byeWeek(pid) === ctx.week;
    if (until || bye) st.waivers[pid] = { until: Math.max(until, bye ? M.nextRun(s, ctx.now) : 0), from: team, at: ctx.now, byeDrop: bye ? { team, week: ctx.week } : null };
    else delete st.waivers[pid];
  };
  const take = (st, team, pid, how, ctx) => { st.rosters[team].push({ id: Number(pid), slot: 'BN', at: ctx.now, how }); delete st.waivers[pid]; };

  // ---- Free agent pickup (right away). Optionally drops someone in the same move.
  M.addFree = (st, s, team, add, drop, ctx) => {
    const status = M.status(st, s, add, ctx);
    if (status === 'waivers') fail(name(ctx, add) + ' is on waivers. Put in a claim instead.');
    if (status !== 'free') fail(name(ctx, add) + ' is already on a team.');
    checkDrop(st, team, drop, ctx);
    checkLimits(st, s, team, ctx);
    const after = st.rosters[team].filter(e => String(e.id) !== String(drop)).concat([{ id: add, slot: 'BN' }]);
    M.checkRoster(s, after, ctx);
    const fee = M.moveFee(st, s, team);
    if (drop) release(st, s, team, drop, ctx);
    take(st, team, add, 'add', ctx);
    return log(st, ctx, { type: 'add', team, adds: [Number(add)], drops: drop ? [Number(drop)] : [], fee });
  };
  M.drop = (st, s, team, drop, ctx) => {
    checkDrop(st, team, drop, ctx);
    release(st, s, team, drop, ctx);
    return log(st, ctx, { type: 'drop', team, adds: [], drops: [Number(drop)], fee: 0 });
  };

  // ---- Waiver claims
  M.claim = (st, s, team, add, drop, bid, ctx) => {
    if (M.status(st, s, add, ctx) !== 'waivers') fail(name(ctx, add) + ' isn’t on waivers' + (M.owner(st, add) ? '.' : '. You can pick them up right away.'));
    if (drop) checkDrop(st, team, drop, ctx);
    if (st.claims.some(c => c.status === 'pending' && c.team === team && String(c.add) === String(add) && String(c.drop || '') === String(drop || ''))) fail('You already have that claim in.');
    bid = s.waivers.type === 'faab' ? U.round(Number(bid) || 0, 0) : 0;
    if (s.waivers.type === 'faab') {
      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');
      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');
    }
    const mine = st.claims.filter(c => c.team === team && c.status === 'pending');
    const c = { id: U.id('c'), team, add: Number(add), drop: drop ? Number(drop) : null, bid, rank: mine.length + 1, at: ctx.now, status: 'pending', by: ctx.by || '' };
    st.claims.push(c);
    return c;
  };
  // Change a pending claim: who you'd drop, or your bid
  M.editClaim = (st, s, team, id, drop, bid, ctx) => {
    const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0];
    if (!c) fail('That claim already went through or was canceled.');
    if (drop !== undefined) { drop = drop ? Number(drop) : null; if (drop) checkDrop(st, team, drop, ctx); c.drop = drop; }
    if (bid !== undefined && s.waivers.type === 'faab') {
      bid = U.round(Number(bid) || 0, 0);
      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');
      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');
      c.bid = bid;
    }
    return c;
  };
  // A claim that already went through somewhere else (the trial run copying ESPN, whose waivers ran first): put in as
  // the team's claim and decided at once under this app's rules (the drop, pickup limits, the roster, the fee and the
  // waiver order). If this app would have said no, the claim is marked lost and the plain reason is thrown.
  M.claimNow = (st, s, team, add, drop, ctx, why) => {
    const bid = s.waivers.type === 'faab' ? (s.waivers.zeroBids ? 0 : 1) : 0;
    const c = M.claim(st, s, team, add, drop, bid, ctx);
    try {
      checkLimits(st, s, team, ctx);
      M.checkRoster(s, st.rosters[team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);
    } catch (e) { c.status = 'lost'; c.note = e.message; c.doneAt = ctx.now; throw e; }
    const fee = M.moveFee(st, s, team);
    if (c.drop) release(st, s, team, c.drop, ctx);
    take(st, team, c.add, 'claim', ctx);
    if (s.waivers.type === 'faab') st.faab[team] = U.round(U.num(st.faab[team]) - bid, 2);
    else st.order = st.order.filter(t => t !== team).concat([team]);
    c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;
    st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = team; } });
    return log(st, ctx, { type: 'claim', team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid, by: c.by });
  };
  M.cancelClaim = (st, team, id) => { const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!c) fail('That claim already went through or was canceled.'); c.status = 'cancelled'; return c; };
  M.rankClaims = (st, team, ids) => { ids.forEach((id, i) => { const c = st.claims.filter(x => x.id === id && x.team === team)[0]; if (c) c.rank = i + 1; }); };

  // ---- Kicker and defense bye-week swap. Once a season for each, a team whose kicker (or defense) is on a bye that
  // week picks a free stand-in: its own player is held for it (nobody else can take him), and at the first waiver run
  // after the week he comes back and the stand-in goes on waivers. It costs nothing, doesn't count as a pickup, and
  // doesn't move the team in the waiver order. Choices are tried in order (up to 3), then, if the manager said so,
  // the best one left. A choice who's a free agent now is taken right away; one on waivers waits for the waiver run.
  M.SWAP_POS = ['K', 'DST'];
  const swapLabel = (s, pos) => pos === 'K' ? 'kicker' : 'defense';
  M.swapUsed = (st, team, pos) => (st.swaps || []).filter(w => w.team === team && w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0] || null;
  const doSwap = (st, s, w, add, ctx) => {
    const r = st.rosters[w.team], mine = r.filter(e => String(e.id) === String(w.original))[0];
    if (!mine) { w.status = 'failed'; w.note = 'Your ' + swapLabel(s, w.pos) + ' is no longer on your team.'; return null; }
    st.rosters[w.team] = r.filter(e => e !== mine).concat([{ id: Number(add), slot: mine.slot, at: ctx.now, how: 'swap' }]);
    st.held = st.held || {}; st.held[w.original] = { team: w.team, swap: w.id, week: w.week };
    delete st.waivers[add];
    w.temp = Number(add); w.status = 'active'; w.doneAt = ctx.now;
    st.claims.forEach(o => { if (o.status === 'pending' && String(o.add) === String(add) && o.team !== w.team) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = w.team; } });
    return log(st, ctx, { type: 'swap', team: w.team, adds: [Number(add)], drops: [Number(w.original)], fee: 0, note: 'Bye-week swap' });
  };
  // A stand-in has to have his game still ahead of him this week
  const playsLater = (ctx, id) => !(ctx.locked && ctx.locked(id));
  // The first choice that can be taken right now (a free agent), or null; choices already on a team (or whose game has
  // started) are skipped
  const swapNow = (st, s, w, ctx) => {
    for (let i = 0; i < w.choices.length; i++) {
      if (!playsLater(ctx, w.choices[i])) continue;
      const st8 = M.status(st, s, w.choices[i], ctx);
      if (st8 === 'free') return w.choices[i];
      if (st8 === 'waivers') return null;   // the first one still possible is on waivers: wait for the run
    }
    if (w.best && ctx.bestFree) return ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) || null;
    return null;
  };
  M.byeSwap = (st, s, team, pos, original, choices, best, ctx) => {
    if (!s.waivers.byeSwap) fail('This league doesn’t use bye-week swaps.');
    if (M.SWAP_POS.indexOf(pos) < 0) fail('Bye-week swaps are for kickers and defenses.');
    const o = ctx.info(original) || {};
    if (M.owner(st, original) !== team || o.pos !== pos) fail('Pick your own ' + swapLabel(s, pos) + '.');
    if (!ctx.byeWeek || ctx.byeWeek(original) !== ctx.week) fail(o.n + ' isn’t on a bye this week.');
    const used = M.swapUsed(st, team, pos);
    if (used) fail(used.status === 'pending' ? 'Your ' + swapLabel(s, pos) + ' swap is already in.' : 'You’ve already used your ' + swapLabel(s, pos) + ' swap this season.');
    choices = U.uniq((choices || []).map(Number).filter(Boolean)).slice(0, 3);
    choices.forEach(c => {
      const p = ctx.info(c) || {};
      if (p.pos !== pos) fail((p.n || 'That player') + ' isn’t a ' + swapLabel(s, pos) + '.');
      if (M.owner(st, c)) fail(p.n + ' is already on a team.');
      if (!playsLater(ctx, c)) fail(p.n + '’s game has already started. Pick a ' + swapLabel(s, pos) + ' whose game is still to come.');
    });
    if (!choices.length && !best) fail('Pick at least one ' + swapLabel(s, pos) + ', or let the app take the best one left.');
    st.swaps = st.swaps || [];
    const w = { id: U.id('w'), team, pos, week: ctx.week, original: Number(original), choices, best: !!best, status: 'pending', at: ctx.now, by: ctx.by || '' };
    st.swaps.push(w);
    const add = swapNow(st, s, w, ctx);
    if (add) doSwap(st, s, w, add, ctx);
    return w;
  };
  // The trial run copying ESPN: a manager dropped his kicker (or defense) on its bye and picked up another there. Here
  // that's the bye-week swap, put through at once (ESPN's waivers already ran). Throws if the swap isn't allowed.
  M.byeSwapNow = (st, s, team, pos, original, add, ctx) => {
    const w = M.byeSwap(st, s, team, pos, original, [add], false, ctx);
    if (w.status === 'pending') {
      if (M.owner(st, add)) { w.status = 'cancelled'; fail(name(ctx, add) + ' is already on a team.'); }
      doSwap(st, s, w, add, ctx);
    }
    return w;
  };
  M.cancelSwap = (st, team, id) => { const w = (st.swaps || []).filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!w) fail('That swap already went through.'); w.status = 'cancelled'; return w; };
  // A bye-week swap ends with the new week's first waivers (Wednesday's 3 AM run with the usual settings, the run that
  // decides the week's claims), not when the week rolls over: the team's own player comes back then, ahead of the
  // claims. Without a calendar (tests), at the first run after the week.
  M.swapBackAt = (s, w, ctx) => M.clearsAfter(s, w.week, ctx);
  M.swapDue = (s, w, ctx) => w.status === 'active' && ctx.week > w.week && ctx.now >= M.swapBackAt(s, w, ctx);
  // At each waiver run: swaps whose week is over come back first; then pending swaps are tried (see processWaivers)
  M.swapBacks = (st, s, ctx) => {
    const out = [];
    (st.swaps || []).filter(w => M.swapDue(s, w, ctx)).forEach(w => {
      const r = st.rosters[w.team] || [], temp = r.filter(e => String(e.id) === String(w.temp))[0];
      const slot = temp ? temp.slot : 'BN';
      if (temp) release(st, s, w.team, w.temp, ctx);
      if (st.held) delete st.held[w.original];
      if (!M.owner(st, w.original)) st.rosters[w.team].push({ id: Number(w.original), slot, at: ctx.now, how: 'swap' });
      w.status = 'done'; w.backAt = ctx.now;
      out.push(log(st, ctx, { type: 'swap', team: w.team, adds: [Number(w.original)], drops: temp ? [Number(w.temp)] : [], fee: 0, note: 'Bye-week swap: back from the bye' }));
    });
    // a swap still waiting when its week is over didn't happen
    (st.swaps || []).filter(w => w.status === 'pending' && ctx.week > w.week).forEach(w => { w.status = 'failed'; w.note = 'None of your choices could be picked up before the week was over.'; });
    return out;
  };

  // Waiver priority for the weekly types: each week it resets to the reverse of the standings, or by total points (the
  // fewest first; a tie goes to the team lower in the standings)
  M.newWeek = (st, s, standings) => {
    if (!standings || !standings.length) return;
    const back = standings.slice().reverse();
    if (s.waivers.type === 'reverse') st.order = back.map(r => r.id);
    if (s.waivers.type === 'reverseTotal') st.order = back.map((r, i) => [r, i]).sort((a, b) => (U.num(a[0].pf) - U.num(b[0].pf)) || (a[1] - b[1])).map(x => x[0].id);
  };

  // Processes every claim on players whose waiver time is up. Returns what happened, for notifications.
  M.processWaivers = (st, s, ctx) => {
    const swapsBack = M.swapBacks(st, s, ctx);
    // pending bye-week swaps take part as claims (each choice in order, ahead of the team's own claims)
    const swapClaims = [];
    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => w.choices.forEach((pid, i) => {
      if (M.owner(st, pid)) return;
      const c = { id: 'swap-' + w.id + '-' + i, team: w.team, add: Number(pid), drop: w.original, bid: 0, rank: -10 + i, at: w.at, status: 'pending', swap: w.id };
      st.claims.push(c); swapClaims.push(c);
    }));
    const due = {};
    // a claim is decided at the first run once the player is off waivers (his waiver period, and the game lock)
    st.claims.filter(c => c.status === 'pending').forEach(c => {
      if (!M.owner(st, c.add) && M.waiverUntil(st, s, c.add, ctx) <= ctx.now) due[c.add] = true;
    });
    const results = [];
    const order = () => st.order.slice();
    const valid = (c) => {
      if (c.status !== 'pending' || !due[c.add] || M.owner(st, c.add)) return false;
      if (c.swap && !playsLater(ctx, c.add)) { c.status = 'lost'; c.note = 'Their game had already started.'; return false; }
      if (c.drop && M.owner(st, c.drop) !== c.team) { c.status = 'lost'; c.note = 'The player you were dropping is no longer on your team.'; results.push(c); return false; }
      if (s.waivers.type === 'faab' && c.bid > U.num(st.faab[c.team])) { c.status = 'lost'; c.note = 'You no longer have enough left to bid that much.'; results.push(c); return false; }
      try {
        if (!c.swap) checkLimits(st, s, c.team, ctx);
        M.checkRoster(s, st.rosters[c.team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);
      } catch (e) { c.status = 'lost'; c.note = e.message; results.push(c); return false; }
      return true;
    };
    const award = (c, why) => {
      if (c.swap) {
        // a bye-week swap: free, not a pickup, and the team keeps its place in the waiver order
        const w = st.swaps.filter(x => x.id === c.swap)[0];
        doSwap(st, s, w, c.add, ctx);
        c.status = 'won'; c.doneAt = ctx.now;
        st.claims.forEach(o => { if (o !== c && o.status === 'pending' && o.swap === c.swap) { o.status = 'lost'; o.note = 'An earlier choice went through.'; } });
        results.push(c);
        return;
      }
      const fee = M.moveFee(st, s, c.team);
      if (c.drop) release(st, s, c.team, c.drop, ctx);
      take(st, c.team, c.add, 'claim', ctx);
      if (s.waivers.type === 'faab') st.faab[c.team] = U.round(U.num(st.faab[c.team]) - c.bid, 2);
      else { st.order = order().filter(t => t !== c.team).concat([c.team]); }
      c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;
      log(st, ctx, { type: 'claim', team: c.team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid: c.bid, by: c.by });
      st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = c.team; results.push(o); } });
      results.push(c);
    };
    // Bye-week protection first: the team that dropped its K or D/ST on his bye gets him back if it claimed him
    Object.keys(due).forEach(pid => {
      const w = st.waivers[pid], bd = w && w.byeDrop;
      if (!bd) return;
      const mine = st.claims.filter(c => String(c.add) === String(pid) && c.team === bd.team).sort((a, b) => a.rank - b.rank).filter(valid)[0];
      if (mine) award(mine, 'Bye-week protection: you dropped them on their bye.');
    });
    // Then everyone else: FAAB by highest bid (ties to waiver priority), otherwise by waiver priority
    for (let guard = 0; guard < 500; guard++) {
      const open = st.claims.filter(valid);
      if (!open.length) break;
      let pick;
      if (s.waivers.type === 'faab') {
        const rankOf = (t) => order().indexOf(t);
        open.sort((a, b) => (b.bid - a.bid) || (rankOf(a.team) - rankOf(b.team)) || (a.rank - b.rank) || (a.at - b.at));
        // a team's own preference comes first: only its top-ranked open claim is in play
        pick = open.filter(c => open.filter(o => o.team === c.team).sort((x, y) => x.rank - y.rank)[0] === c)[0];
      } else {
        const ord = order();
        for (let i = 0; i < ord.length && !pick; i++) pick = open.filter(c => c.team === ord[i]).sort((a, b) => a.rank - b.rank)[0];
      }
      if (!pick) break;
      award(pick);
    }
    Object.keys(due).forEach(pid => { if (st.waivers[pid] && st.waivers[pid].until <= ctx.now) delete st.waivers[pid]; });
    // swaps whose choices are all gone: the best one left, if the manager said so
    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => {
      if (w.choices.some(pid => !M.owner(st, pid) && M.status(st, s, pid, ctx) === 'waivers')) return;   // one is still coming off waivers
      const add = w.best && ctx.bestFree ? ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) : null;
      if (add) doSwap(st, s, w, add, ctx);
      else { w.status = 'failed'; w.note = w.best ? 'No ' + swapLabel(s, w.pos) + ' was left to pick up.' : 'Other teams got all of your choices.'; }
    });
    // the swap's stand-in claims were only for this run
    st.claims = st.claims.filter(c => swapClaims.indexOf(c) < 0);
    return results.concat(swapsBack.map(tx => ({ swapBack: tx })));
  };

  // ---- Trades
  M.propose = (st, s, from, to, give, get, ctx, opts) => {
    if (!s.trades.allowed) fail('Trades are turned off in this league.');
    if (s.trades.deadlineWeek && ctx.week > s.trades.deadlineWeek) fail('The trade deadline has passed.');
    if (from === to) fail('Pick another team to trade with.');
    give = (give || []).map(Number); get = (get || []).map(Number);
    if (!give.length && !get.length) fail('Add at least one player.');
    give.forEach(p => { if (M.owner(st, p) !== from) fail(name(ctx, p) + ' isn’t on your team.'); });
    get.forEach(p => { if (M.owner(st, p) !== to) fail(name(ctx, p) + ' isn’t on their team.'); });
    const t = { id: U.id('t'), from, to, give, get, dropFrom: (opts && opts.dropFrom) || [], dropTo: [], note: String((opts && opts.note) || '').slice(0, 300), status: 'offered', at: ctx.now, by: ctx.by || '', votes: {} };
    M.tradeRosterCheck(st, s, t, ctx, true);
    st.trades.push(t);
    return t;
  };
  // Would both rosters still be legal? `partial` lets the other team's drops be chosen when they accept.
  M.tradeRosterCheck = (st, s, t, ctx, partial) => {
    const after = (team, out, inn, drops) => st.rosters[team].filter(e => out.indexOf(Number(e.id)) < 0 && drops.indexOf(Number(e.id)) < 0).concat(inn.map(id => ({ id, slot: 'BN' })));
    try { M.checkRoster(s, after(t.from, t.give, t.get, t.dropFrom), ctx); } catch (e) { fail('You’d have too many players. Choose who to drop as part of the trade. (' + e.message + ')'); }
    if (!partial) { try { M.checkRoster(s, after(t.to, t.get, t.give, t.dropTo), ctx); } catch (e) { fail('They’d have too many players and need to choose who to drop. (' + e.message + ')'); } }
  };
  M.respond = (st, s, team, id, accept, ctx, dropTo) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || t.status !== 'offered') fail('That trade offer isn’t open anymore.');
    if (t.to !== team) fail('That offer isn’t yours to answer.');
    if (!accept) { t.status = 'rejected'; t.doneAt = ctx.now; return t; }
    t.dropTo = (dropTo || []).map(Number);
    t.dropTo.forEach(p => checkDrop(st, team, p, ctx));
    M.tradeRosterCheck(st, s, t, ctx, false);
    t.acceptedAt = ctx.now;
    if (s.trades.review === 'commish') t.status = 'review';
    else if (s.trades.review === 'vote') { t.status = 'review'; t.reviewUntil = ctx.now + s.trades.reviewHours * U.HOUR; }
    else return M.processTrade(st, s, t, ctx);
    return t;
  };
  M.cancelTrade = (st, team, id, ctx) => { const t = st.trades.filter(x => x.id === id)[0]; if (!t || t.from !== team || t.status !== 'offered') fail('That offer can’t be canceled now.'); t.status = 'cancelled'; t.doneAt = ctx.now; return t; };
  M.vote = (st, s, team, id, veto, ctx) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || t.status !== 'review' || s.trades.review !== 'vote') fail('That trade isn’t up for a vote.');
    if (team === t.from || team === t.to) fail('Teams in the trade can’t vote on it.');
    t.votes[team] = veto ? 'veto' : 'ok';
    if (Object.keys(t.votes).filter(k => t.votes[k] === 'veto').length >= s.trades.vetoVotes) { t.status = 'vetoed'; t.doneAt = ctx.now; }
    return t;
  };
  M.review = (st, s, id, approve, ctx) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || (t.status !== 'review' && t.status !== 'waiting')) fail('That trade isn’t waiting for a decision.');
    if (!approve) { t.status = 'vetoed'; t.doneAt = ctx.now; return t; }
    return M.processTrade(st, s, t, ctx);
  };
  // Puts a trade through. A player whose game has already started this week finishes the week with his old team,
  // so the trade waits until the week is over.
  M.processTrade = (st, s, t, ctx) => {
    const all = t.give.concat(t.get, t.dropFrom, t.dropTo);
    if (all.some(p => ctx.locked(p))) { t.status = 'waiting'; t.note2 = 'Goes through when this week’s games are over (a player in it has already played).'; return t; }
    t.give.forEach(p => { if (M.owner(st, p) !== t.from) fail(name(ctx, p) + ' isn’t on ' + t.from + ' anymore.'); });
    t.get.forEach(p => { if (M.owner(st, p) !== t.to) fail(name(ctx, p) + ' isn’t on ' + t.to + ' anymore.'); });
    M.tradeRosterCheck(st, s, t, ctx, false);
    t.dropFrom.forEach(p => release(st, s, t.from, p, ctx));
    t.dropTo.forEach(p => release(st, s, t.to, p, ctx));
    const move = (p, a, b) => { const e = st.rosters[a].filter(x => Number(x.id) === p)[0]; st.rosters[a] = st.rosters[a].filter(x => Number(x.id) !== p); st.rosters[b].push({ id: p, slot: 'BN', at: ctx.now, how: 'trade' }); return e; };
    t.give.forEach(p => move(p, t.from, t.to));
    t.get.forEach(p => move(p, t.to, t.from));
    const fee = s.money.enabled ? s.money.tradeFee : 0;
    log(st, ctx, { type: 'trade', team: t.from, other: t.to, adds: t.get, drops: t.give.concat(t.dropFrom), fee, tradeId: t.id });
    log(st, ctx, { type: 'trade', team: t.to, other: t.from, adds: t.give, drops: t.get.concat(t.dropTo), fee, tradeId: t.id, mirror: true });
    t.status = 'done'; t.doneAt = ctx.now;
    return t;
  };
  // Trades whose vote is over, and trades waiting for the week to end
  M.settleTrades = (st, s, ctx) => {
    const out = [];
    st.trades.forEach(t => {
      try {
        if (t.status === 'review' && t.reviewUntil && t.reviewUntil <= ctx.now) out.push(M.processTrade(st, s, t, ctx));
        else if (t.status === 'waiting') out.push(M.processTrade(st, s, t, ctx));
      } catch (e) { t.status = 'failed'; t.note2 = e.message; out.push(t); }
    });
    return out.filter(t => t.status !== 'waiting' && t.status !== 'review');
  };

  // ---- Commissioner moves: no waivers or limits. Every one is logged with a note; one that adds a player counts toward
  // the team's transactions (and fees) only if the commissioner says so (count)
  M.commishMove = (st, s, team, adds, drops, ctx, note, count) => {
    (drops || []).forEach(p => { if (M.owner(st, p) !== team) fail(name(ctx, p) + ' isn’t on that team.'); });
    (adds || []).forEach(p => { const o = M.owner(st, p); if (o) st.rosters[o] = st.rosters[o].filter(e => Number(e.id) !== Number(p)); });
    (drops || []).forEach(p => { st.rosters[team] = st.rosters[team].filter(e => Number(e.id) !== Number(p)); delete st.waivers[p]; });
    (adds || []).forEach(p => take(st, team, p, 'commish', ctx));
    return log(st, ctx, { type: 'commish', team, adds: (adds || []).map(Number), drops: (drops || []).map(Number), fee: 0, note: note || '', counts: count && (adds || []).length ? true : undefined });
  };
  // ---- Undo: a pickup, claim, drop, or trade goes back the way it was, if the players are still where it left them
  // (a trade: both teams). opts.keep: it still counts toward the team's transactions (and fees); opts.note: the
  // commissioner's reason, which everyone sees in Activity. The move stays in Activity, marked undone.
  M.UNDOABLE = ['add', 'claim', 'drop', 'trade'];
  M.undo = (st, s, txId, ctx, opts) => {
    const o = opts || {}, t = st.tx.filter(x => x.id === txId)[0];
    if (!t || t.undone || M.UNDOABLE.indexOf(t.type) < 0) fail('That move can’t be undone.');
    // a trade is both teams' sides; anything else is one team's
    const sides = t.type === 'trade' && t.tradeId ? st.tx.filter(x => x.type === 'trade' && x.tradeId === t.tradeId && !x.undone) : [t];
    const got = {}; sides.forEach(x => (x.adds || []).forEach(p => { got[Number(p)] = x.team; }));
    sides.forEach(x => {
      (x.adds || []).forEach(p => { if (M.owner(st, p) !== x.team) fail(name(ctx, p) + ' isn’t on ' + (ctx.teamName ? ctx.teamName(x.team) : 'that team') + ' anymore, so this can’t be undone.'); });
      // (a player the move let go comes back only if nobody has picked him up since)
      (x.drops || []).forEach(p => { if (got[Number(p)] == null && M.owner(st, p)) fail(name(ctx, p) + ' has been picked up since, so this can’t be undone.'); });
    });
    const undoId = U.id('u'), out = [];
    sides.forEach(x => (x.adds || []).forEach(p => { st.rosters[x.team] = st.rosters[x.team].filter(e => Number(e.id) !== Number(p)); }));
    sides.forEach(x => (x.drops || []).forEach(p => take(st, x.team, p, 'commish', ctx)));
    sides.forEach(x => {
      if (x.type === 'claim' && s.waivers.type === 'faab') st.faab[x.team] = U.round(U.num(st.faab[x.team]) + U.num(x.bid), 2);
      x.undone = true; x.undoneAt = ctx.now; x.keepCount = !!o.keep; x.undoId = undoId;
      out.push(log(st, ctx, { type: 'undo', team: x.team, adds: x.drops || [], drops: x.adds || [], fee: 0, undid: x.id, undoId, keep: !!o.keep, tradeId: x.tradeId || undefined,
        note: String(o.note || '').trim().slice(0, 300) }));
    });
    return out[0];
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
