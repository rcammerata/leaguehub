/*
 * League engine, part 11: money (optional). Entry and keeper fees, pickup and trade fees, weekly high-score prizes,
 * season prizes, payments, and what each team owes or is owed at the end.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const MO = LH.money = {};

  // A keeper's fee: by the round he went in last year's draft (undrafted: the league's undrafted round), or round 1's
  // fee for a player kept last year too (when the league allows that)
  MO.keeperFee = (s, lastRound, keptLastYear) => {
    const r = keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;
    return r ? U.num((s.money.keeperFees || [])[r - 1]) : 0;
  };
  // The round a keeper's fee goes by (shown as "R2" on the Money page)
  MO.keeperRound = (s, lastRound, keptLastYear) => keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;
  // Whole-dollar winnings, the way the commissioner picked (money.rounding): 'cents' exact; 'down' and 'carry' round
  // each amount down (what's left stays with the commissioner, or goes into next season's pot); 'nearest' rounds so the
  // amounts still add up to the same total, to the dollar (the biggest leftovers get the extra dollars). Returns the new amounts.
  MO.roundAll = (amounts, mode) => {
    const raw = amounts.map(v => U.round(U.num(v), 2));
    if (!mode || mode === 'cents') return raw;
    const down = raw.map(v => Math.floor(v + 1e-9));
    if (mode !== 'nearest') return down;
    let extra = Math.floor(U.sum(raw, v => v) + 1e-9) - U.sum(down, v => v);   // (never more than the real total)
    raw.map((v, i) => ({ i, f: v - down[i] })).filter(x => x.f > 1e-9).sort((x, y) => y.f - x.f || x.i - y.i).forEach(x => { if (extra > 0) { down[x.i]++; extra--; } });
    return down;
  };
  // A commissioner's change to a team's transaction count (fix.delta: how many more, or fewer, it has from then on)
  MO.isCountFix = (t) => !!(t && t.type === 'fix' && t.fix && t.fix.kind === 'count');
  // Whether a move counts toward its team's transactions: a pickup, claim, or trade that wasn't undone (or that the
  // commissioner undid but kept in the count), or a pickup the commissioner made for the team and chose to count
  MO.counts = (t) => !!t && ((t.type === 'add' || t.type === 'claim' || t.type === 'trade') && (!t.undone || !!t.keepCount) || MO.countedCommish(t));
  MO.countedCommish = (t) => !!t && t.type === 'commish' && !!t.counts && !!(t.adds || []).length;
  // The pickups and trades that count, each with its fee: a Map of move -> fee, in time order. Undone moves don't count
  // (unless the commissioner kept them in the count), and (money.freeBeforeSeason, on unless the league turns it off)
  // neither does anything before the season's first game. A commissioner's count change is in there too: more moves
  // are charged like new ones; fewer take back the fees of the team's latest ones (the map's .delta has how many it
  // changed the count by, never below zero). opts: { seasonStart: that game's time, importRule: { freeMoves, moveFee }
  // for moves brought in from ESPN (the rule the league went by then; without it they keep the fee they came in with) }.
  MO.moveFees = (s, tx, opts) => {
    const m = s.money, o = opts || {}, rule = o.importRule, start = m.freeBeforeSeason !== false ? Number(o.seasonStart) || 0 : 0;
    const out = new Map(), count = {}, paid = {};
    out.delta = new Map();
    (tx || []).filter(t => MO.isCountFix(t) || (MO.counts(t) && !(start && t.at < start)))
      .sort((a, b) => a.at - b.at).forEach(t => {
        if (t.type === 'trade') { out.set(t, U.num(m.tradeFee)); return; }
        const list = paid[t.team] = paid[t.team] || [];
        if (MO.isCountFix(t)) {
          let d = Math.round(U.num(t.fix.delta)), fee = 0, moved = 0;
          for (; d > 0; d--, moved++) { const n = count[t.team] = (count[t.team] || 0) + 1, f = n > m.freeMoves ? U.num(m.moveFee) : 0; list.push(f); fee += f; }
          for (; d < 0 && list.length; d++, moved--) { fee -= list.pop(); count[t.team]--; }
          out.set(t, U.round(fee, 2)); out.delta.set(t, moved);
          return;
        }
        const n = count[t.team] = (count[t.team] || 0) + 1;
        const fee = !t.imported ? (n > m.freeMoves ? U.num(m.moveFee) : 0) : rule ? (n > (Number(rule.freeMoves) || 0) ? U.num(rule.moveFee) : 0) : U.num(t.fee);
        list.push(fee); out.set(t, fee);
      });
    return out;
  };
  // Each team's transactions this season: { team: { moves, trades, fees } } (pickups and claims, trades, and what
  // they cost), with the commissioner's count changes
  MO.txCounts = (s, teams, tx, opts) => {
    const out = {}, fees = MO.moveFees(s, tx, opts);
    (teams || []).forEach(t => { out[t.id] = { moves: 0, trades: 0, fees: 0 }; });
    fees.forEach((fee, t) => {
      const r = out[t.team]; if (!r) return;
      if (t.type === 'trade') r.trades++; else r.moves += fees.delta.has(t) ? fees.delta.get(t) : 1;
      r.fees = U.round(r.fees + fee, 2);
    });
    return out;
  };
  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log;
  // keepers: [{ team, player, lastRound, kept }] (this season's keepers: last year's round, and whether he was kept then)
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  // carryIn: what last season's rounding left for this season's pot (money.rounding 'carry'); opts: see MO.moveFees
  MO.summary = (s, teams, results, tx, keepers, places, payments, carryIn, opts) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, keepers: [], moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => {
      const r = row[k.team]; if (!r) return;
      const last = k.lastRound != null ? k.lastRound : k.round, fee = MO.keeperFee(s, last, k.kept);
      r.keeper += fee; r.keepers.push({ id: k.player, round: MO.keeperRound(s, last, k.kept), fee });
    });
    const moveFees = MO.moveFees(s, tx, opts);
    moveFees.forEach((fee, t) => {
      const r = row[t.team]; if (!r) return;
      if (t.type === 'trade') { r.trades++; r.tradeFees += fee; } else { r.moves += moveFees.delta.has(t) ? moveFees.delta.get(t) : 1; r.moveFees += fee; }
    });
    // Weekly high score: ties split it
    Object.keys(results || {}).forEach(w => {
      const res = results[w], ids = Object.keys(res); if (!ids.length || !m.weeklyPrize) return;
      const top = Math.max.apply(null, ids.map(id => U.num(res[id])));
      const winners = ids.filter(id => U.num(res[id]) === top);
      winners.forEach(id => { if (row[id]) { row[id].weekly += m.weeklyPrize / winners.length; row[id].weeklyWins.push(Number(w)); } });
    });
    const entries = U.sum(teams, t => row[t.id].entry), keeperFees = U.sum(teams, t => row[t.id].keeper);
    const fees = U.sum(teams, t => row[t.id].moveFees + row[t.id].tradeFees);
    const weekly = U.sum(teams, t => row[t.id].weekly);
    // What the season prizes split: everything left after the weekly prizes, unless fees go straight to the winners
    const feesToWinners = m.feesTo === 'winners';
    const carry = U.round(U.num(carryIn), 2);
    const prizePool = entries - weekly + carry + (feesToWinners ? 0 : keeperFees + fees);
    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });
    // Every prize, rounded together the way the commissioner picked: each team's weekly prizes, then each place's prize
    // (who has it, once the season is over), then the fees' halves when fees go to the winners
    const mode = m.rounding || 'cents', ids = teams.map(t => t.id), items = [];
    ids.forEach(id => items.push({ team: id, weekly: true, amt: row[id].weekly }));
    const placeAmts = {};
    ['champion', 'points'].forEach(k => { placeAmts[k] = []; (m.payouts[k] || []).forEach((p, i) => { if (p) items.push({ team: places && places[k] ? places[k][i] : null, place: k, i, amt: prizePool * p / 100 }); }); });
    if (feesToWinners) ['champion', 'points'].forEach(k => items.push({ team: places && places[k] ? places[k][0] : null, amt: (keeperFees + fees) / 2 }));
    const rounded = MO.roundAll(items.map(x => x.amt), mode);
    let leftover = 0;
    items.forEach((x, n) => {
      if (x.place) placeAmts[x.place][x.i] = rounded[n];
      const r = row[x.team]; if (!r) return;
      leftover += x.amt - rounded[n];
      if (x.weekly) r.weekly = rounded[n]; else r.prizes += rounded[n];
    });
    const list = teams.map(t => {
      const r = row[t.id];
      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);
      r.wins = U.round(r.weekly + r.prizes, 2);
      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe
      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });
      return r;
    });
    // leftover: what rounding kept back (only the commissioner sees it); places, once known, have whole-dollar prizes too
    return { teams: list, pot: U.round(entries + keeperFees + fees + carry, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2),
      places: placeAmts, carryIn: carry || undefined, rounding: mode, leftover: mode === 'cents' ? 0 : Math.max(0, U.round(leftover, 2)) };
  };

  // ---- Payment options: where managers send money ({ id, title, detail, note }, set by the commissioner), and how each
  // team wants to be paid ({ option, title, detail, note }, picked from those options). Both are kept apart from what
  // the app shows everyone: only people signed in see the options, and only a team's own managers and the
  // commissioner see how that team wants to be paid.
  MO.MAX_OPTIONS = 8;
  const text = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
  MO.cleanOptions = (list, old) => {
    const had = U.byKey(old || [], 'id'), out = [];
    (Array.isArray(list) ? list : []).forEach(o => {
      const title = text(o && o.title, 30), detail = text(o && o.detail, 200), note = text(o && o.note, 200);
      if (!title && !detail && !note) return;
      if (!title) throw new Error('Each payment option needs a name, like Venmo.');
      const id = o.id && had[o.id] ? String(o.id) : 'p' + Date.now().toString(36) + out.length;
      if (!out.some(x => x.id === id)) out.push({ id, title, detail, note });
    });
    if (out.length > MO.MAX_OPTIONS) throw new Error('Up to ' + MO.MAX_OPTIONS + ' payment options.');
    return out;
  };
  // a team's payout choice: one of the league's options and the team's own details (null clears it)
  MO.cleanPref = (p, options) => {
    if (!p || !p.option) return null;
    const o = (options || []).filter(x => x.id === p.option)[0];
    if (!o) throw new Error('Pick one of the league’s payment options.');
    const detail = text(p.detail, 200);
    if (!detail) throw new Error('Add where you want the money sent, like a link, phone number, email, or address.');
    return { option: o.id, title: o.title, detail, note: text(p.note, 200) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
