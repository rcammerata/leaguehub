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
  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log;
  // keepers: [{ team, player, lastRound, kept }] (this season's keepers: last year's round, and whether he was kept then)
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  MO.summary = (s, teams, results, tx, keepers, places, payments) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => { const r = row[k.team]; if (r) r.keeper += MO.keeperFee(s, k.lastRound != null ? k.lastRound : k.round, k.kept); });
    const counted = {};
    (tx || []).filter(t => !t.undone).sort((a, b) => a.at - b.at).forEach(t => {
      const r = row[t.team]; if (!r) return;
      if (t.type === 'add' || t.type === 'claim') { r.moves++; counted[t.team] = (counted[t.team] || 0) + 1; if (counted[t.team] > m.freeMoves) r.moveFees += m.moveFee; }
      if (t.type === 'trade') { r.trades++; r.tradeFees += m.tradeFee; }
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
    const prizePool = entries - weekly + (feesToWinners ? 0 : keeperFees + fees);
    const give = (ids, pcts) => (ids || []).forEach((id, i) => { if (row[id] && pcts[i]) row[id].prizes += prizePool * pcts[i] / 100; });
    if (places) {
      give(places.champion, m.payouts.champion);
      give(places.points, m.payouts.points);
      if (feesToWinners) [places.champion && places.champion[0], places.points && places.points[0]].forEach(id => { if (row[id]) row[id].prizes += (keeperFees + fees) / 2; });
    }
    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });
    const list = teams.map(t => {
      const r = row[t.id];
      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);
      r.wins = U.round(r.weekly + r.prizes, 2);
      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe
      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });
      return r;
    });
    return { teams: list, pot: U.round(entries + keeperFees + fees, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2) };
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
