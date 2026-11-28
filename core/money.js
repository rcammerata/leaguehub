/*
 * League engine, part 11: money (optional). Entry and keeper fees, pickup and trade fees, weekly high-score prizes,
 * season prizes, payments, and what each team owes or is owed at the end.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const MO = LH.money = {};

  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log; keepers: [{ team, round, kept }]
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  MO.summary = (s, teams, results, tx, keepers, places, payments) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => { const r = row[k.team]; if (r) r.keeper += U.num(m.keeperFees[Math.max(0, (k.kept ? 1 : (k.round || 99)) - 1)]); });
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
})(typeof globalThis !== 'undefined' ? globalThis : this);
