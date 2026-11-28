/*
 * League engine, part 9: the draft. Snake, same order every round, snake with a third-round flip, and auction.
 * Keepers fill their team's pick in the round they cost (or are extra). A pick clock with auto-pick from the team's
 * queue or the best player left. "In person" drafts let the commissioner type in every pick.
 *   d = { status: 'setup'|'live'|'paused'|'done', type, order: [teamIds], rounds, picks: [{ n, round, team, player, at,
 *         keeper, auto, price }], deadline, queues: { team: [ids] }, auction: { … } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings;
  const D = LH.draft = {};
  const fail = (msg) => { throw new Error(msg); };

  D.create = (s, teams, order) => {
    const ids = order && order.length ? order.slice() : teams.map(t => t.id);
    return { status: 'setup', type: s.draft.type, order: ids, rounds: S.rosterSize(s), picks: [], queues: {}, keepers: [], clock: s.draft.clock,
      auction: s.draft.type === 'auction' ? { budgets: ids.reduce((o, t) => { o[t] = s.draft.budget; return o; }, {}), nominator: 0, player: null, bid: 0, bidder: '', deadline: 0 } : null };
  };
  // Who picks n-th overall (0-based)
  D.teamAt = (d, n) => {
    const k = d.order.length, round = Math.floor(n / k) + 1, i = n % k;
    let rev = false;
    if (d.type === 'snake') rev = round % 2 === 0;
    else if (d.type === '3rr') rev = round === 2 || round === 3 || (round > 3 && round % 2 === 1);
    return { n, round, slot: i + 1, team: d.order[rev ? k - 1 - i : i] };
  };
  D.total = (d) => d.order.length * d.rounds;
  D.taken = (d) => { const o = {}; d.picks.forEach(p => { if (p.player) o[p.player] = p.team; }); (d.keepers || []).forEach(k => { o[k.player] = k.team; }); return o; };
  // The next open pick (keepers already fill theirs)
  D.current = (d) => {
    if (d.type === 'auction') return null;
    const filled = {}; d.picks.forEach(p => { filled[p.n] = true; });
    for (let n = 0; n < D.total(d); n++) if (!filled[n]) return D.teamAt(d, n);
    return null;
  };

  // Keepers: { team, player, round } – the round comes from the keeper rule (or null when keepers are extra)
  D.placeKeepers = (d, s, keepers) => {
    d.keepers = [];
    (keepers || []).forEach(k => {
      if (s.keepers.cost === 'none' || d.type === 'auction') { d.keepers.push(Object.assign({}, k, { extra: true })); return; }
      let round = U.clamp(k.round || s.keepers.undraftedRound, 1, d.rounds);
      // the team's pick in that round, or the next round it still has
      for (; round <= d.rounds; round++) {
        let n = -1;
        for (let x = (round - 1) * d.order.length; x < round * d.order.length; x++) if (D.teamAt(d, x).team === k.team && !d.picks.some(p => p.n === x)) { n = x; break; }
        if (n > -1) { d.picks.push({ n, round, team: k.team, player: Number(k.player), keeper: true, at: 0 }); break; }
      }
    });
    d.picks.sort((a, b) => a.n - b.n);
  };
  // What a keeper costs under the league's rule, from where he went in last year's draft (0 = undrafted)
  D.keeperRound = (s, lastRound, keptLastYear) => {
    const r = lastRound || s.keepers.undraftedRound;
    switch (s.keepers.cost) {
      case 'earlier': return Math.max(1, r - 1);
      case 'first': return 1;
      case 'last': return null;   // filled in as the team's last pick by placeKeepers' caller
      case 'none': return null;
      default: return keptLastYear ? 1 : r;
    }
  };

  D.start = (d, now) => { if (d.status === 'done') fail('The draft is over.'); d.status = 'live'; d.startedAt = d.startedAt || now; D.resetClock(d, now); return d; };
  D.pause = (d, now) => { if (d.status !== 'live') fail('The draft isn’t running.'); d.status = 'paused'; d.left = d.deadline ? Math.max(0, d.deadline - now) : 0; d.deadline = 0; return d; };
  D.resume = (d, now) => { if (d.status !== 'paused') fail('The draft isn’t paused.'); d.status = 'live'; d.deadline = d.left ? now + d.left : (d.clock ? now + d.clock * 1000 : 0); return d; };
  D.resetClock = (d, now) => { d.deadline = d.clock ? now + d.clock * 1000 : 0; };

  // Can this team still add a player at this position? (position limits, and room for every starting spot)
  D.fitsRoster = (s, d, team, pos, info) => {
    const mine = d.picks.filter(p => p.team === team && p.player).map(p => (info(p.player) || {}).pos).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => (info(k.player) || {}).pos));
    const lim = s.roster.limits[pos];
    if (lim && mine.filter(x => x === pos).length >= lim) return false;
    return true;
  };

  D.pick = (d, s, team, player, ctx) => {
    if (d.status !== 'live') fail(d.status === 'paused' ? 'The draft is paused.' : 'The draft isn’t running.');
    const cur = D.current(d);
    if (!cur) fail('Every pick has been made.');
    if (cur.team !== team && !ctx.commish) fail('It isn’t your pick.');
    player = Number(player);
    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');
    if (!ctx.info(player)) fail('That player isn’t in the player list.');
    if (!D.fitsRoster(s, d, cur.team, ctx.info(player).pos, ctx.info)) fail('That team already has the most allowed at that position.');
    d.picks.push({ n: cur.n, round: cur.round, team: cur.team, player, at: ctx.now, by: ctx.by || '', auto: !!ctx.auto });
    d.picks.sort((a, b) => a.n - b.n);
    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });
    if (!D.current(d)) { d.status = 'done'; d.doneAt = ctx.now; d.deadline = 0; } else D.resetClock(d, ctx.now);
    return d.picks.filter(p => p.n === cur.n)[0];
  };
  // Starting spots this team still can't fill with the players it has: { RB: 1, K: 1, … } (by position needed)
  D.needs = (s, d, team, info) => {
    const mine = d.picks.filter(p => p.team === team && p.player).map(p => p.player).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => k.player));
    const best = LH.lineup.best(S.starterSlots(s), mine, info, () => 1);
    const open = S.starterSlots(s).slice();
    Object.keys(best).forEach(id => { open.splice(open.indexOf(best[id]), 1); });
    return open;   // the starting spots still empty, like ['QB', 'FLEX', 'K']
  };
  // The best player left for a team: its queue first, then the rankings. Kickers and defenses wait for the last rounds,
  // and once the team has only as many picks left as empty starting spots, it only takes players who fill one.
  D.choose = (d, s, team, ranked, info) => {
    const taken = D.taken(d), cur = D.current(d) || { round: d.rounds };
    const picksLeft = d.rounds - d.picks.filter(p => p.team === team).length;
    const open = D.needs(s, d, team, info);
    const fillsOpen = (pos) => open.some(slot => LH.lineup.fits(pos, slot));
    const must = picksLeft <= open.length;
    const ok = (id) => { const p = info(id); return p && !taken[id] && D.fitsRoster(s, d, team, p.pos, info) && (!must || fillsOpen(p.pos)); };
    const queue = (d.queues[team] || []).filter(ok);
    if (queue.length) return Number(queue[0]);
    const lateRound = picksLeft <= 2 || must;
    for (let i = 0; i < ranked.length; i++) {
      const id = ranked[i], p = info(id);
      if (!ok(id)) continue;
      if ((p.pos === 'K' || p.pos === 'DST') && !(lateRound && fillsOpen(p.pos))) continue;
      return Number(id);
    }
    const any = ranked.filter(ok)[0] || ranked.filter(id => !taken[id] && info(id))[0];
    return any ? Number(any) : null;
  };
  // Called whenever anyone looks at the draft: makes the pick when the clock has run out
  D.tick = (d, s, ctx, ranked) => {
    const made = [];
    if (d.type === 'auction') { if (d.status === 'live' && d.auction.player && d.auction.deadline && ctx.now >= d.auction.deadline) made.push(D.sell(d, s, ctx)); return made; }
    for (let guard = 0; guard < 400 && d.status === 'live' && d.deadline && ctx.now >= d.deadline; guard++) {
      const cur = D.current(d); if (!cur) break;
      const p = D.choose(d, s, cur.team, ranked, ctx.info);
      if (p == null) break;
      made.push(D.pick(d, s, cur.team, p, Object.assign({}, ctx, { commish: true, auto: true, now: d.deadline })));
    }
    return made;
  };
  D.undo = (d, ctx) => {
    const last = d.picks.filter(p => !p.keeper && p.player).sort((a, b) => b.n - a.n)[0];
    if (!last) fail('There’s no pick to undo.');
    d.picks = d.picks.filter(p => p !== last);
    if (d.status === 'done') d.status = 'paused';
    D.resetClock(d, ctx.now);
    return last;
  };

  // ---- Auction: teams take turns nominating; the clock restarts with every bid; the high bid wins when it runs out
  const spotsLeft = (d, team) => d.rounds - d.picks.filter(p => p.team === team).length;
  D.maxBid = (d, team) => { const left = spotsLeft(d, team); return left <= 0 ? 0 : d.auction.budgets[team] - (left - 1); };
  D.nominator = (d) => { const k = d.order.length; for (let i = 0; i < k; i++) { const t = d.order[(d.auction.nominator + i) % k]; if (spotsLeft(d, t) > 0) return t; } return ''; };
  D.nominate = (d, s, team, player, bid, ctx) => {
    if (d.status !== 'live') fail('The draft isn’t running.');
    if (d.auction.player) fail('Finish bidding on the current player first.');
    if (D.nominator(d) !== team && !ctx.commish) fail('It isn’t your turn to nominate.');
    player = Number(player); bid = Math.floor(Number(bid) || 1);
    if (D.taken(d)[player]) fail('That player is already taken.');
    if (bid < 1 || bid > D.maxBid(d, team)) fail('You can bid from $1 to ' + U.money(D.maxBid(d, team)) + '.');
    Object.assign(d.auction, { player, bid, bidder: D.nominator(d), nominatedBy: D.nominator(d), deadline: ctx.now + Math.max(15, d.clock || 30) * 1000 });
    return d.auction;
  };
  D.bid = (d, s, team, amount, ctx) => {
    const a = d.auction;
    if (d.status !== 'live' || !a.player) fail('Nobody is up for bids right now.');
    amount = Math.floor(Number(amount) || 0);
    if (amount <= a.bid) fail('Bid more than ' + U.money(a.bid) + '.');
    if (amount > D.maxBid(d, team)) fail('The most you can bid is ' + U.money(D.maxBid(d, team)) + ' (you need $1 for each spot left).');
    a.bid = amount; a.bidder = team; a.deadline = Math.max(a.deadline, ctx.now + 10000);
    return a;
  };
  D.sell = (d, s, ctx) => {
    const a = d.auction, n = d.picks.length;
    const pick = { n, round: Math.floor(n / d.order.length) + 1, team: a.bidder, player: a.player, price: a.bid, at: ctx.now };
    d.picks.push(pick);
    a.budgets[a.bidder] -= a.bid;
    a.player = null; a.bid = 0; a.bidder = ''; a.deadline = 0;
    a.nominator = (d.order.indexOf(a.nominatedBy) + 1) % d.order.length;
    if (d.order.every(t => spotsLeft(d, t) <= 0)) { d.status = 'done'; d.doneAt = ctx.now; }
    return pick;
  };

  // The rosters the draft made (everyone on the bench; the app then sets each team's best lineup)
  D.rosters = (d) => {
    const out = {};
    d.order.forEach(t => { out[t] = []; });
    d.picks.concat((d.keepers || []).filter(k => k.extra)).forEach(p => { if (p.player && out[p.team]) out[p.team].push({ id: Number(p.player), slot: 'BN', at: p.at || 0, how: p.keeper || p.extra ? 'keeper' : 'draft' }); });
    return out;
  };
  // Draft order from last season: reverse standings or reverse total points
  D.orderFrom = (s, teams, lastSeason) => {
    const ids = teams.map(t => t.id);
    if (s.draft.order === 'random') return U.shuffle(ids, U.seeded('draft' + s.league.season));
    if (!lastSeason) return ids;
    if (s.draft.order === 'reverseStandings' && lastSeason.standings) return lastSeason.standings.slice().reverse().map(r => r.id).filter(id => ids.indexOf(id) > -1).concat(ids.filter(id => !lastSeason.standings.some(r => r.id === id)));
    if (s.draft.order === 'reverseTotal' && lastSeason.points) return ids.slice().sort((a, b) => U.num(lastSeason.points[a]) - U.num(lastSeason.points[b]));
    return ids;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
