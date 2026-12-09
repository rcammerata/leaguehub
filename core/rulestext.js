/*
 * League engine, part 12: the rules page, written from the settings so it always matches how the app works.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings;
  LH.rulesText = (s, teamCount) => {
    const out = [], m = s.money;
    const scoring = { standard: 'standard scoring (no points per reception)', half: 'half PPR scoring (half a point per catch)', ppr: 'PPR scoring (a point per catch)', custom: 'the league’s own scoring' }[s.scoring.preset];
    out.push(teamCount + ' teams playing in weekly head to head matchups with ' + scoring + (s.schedule.median ? ', plus a weekly game against the league median' : '') + '.');
    // partial points, and the decimal places when points can have more than that
    const and = (l) => l.length > 2 ? l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1] : l.join(' and ');
    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);
    if (yards.length) out.push('Partial points: every ' + and(yards) + ' yard counts, not just full steps.');
    if (P.kicking) out.push('A field goal is worth its distance ÷ 10 (a 45-yarder is 4.5).');
    if (allowed.length) out.push('A defense’s points for ' + and(allowed) + ' allowed slide evenly between the tiers (each tier’s points count at its middle).');
    if (P.returns) out.push('Every return yard and tackle counts for a defense.');
    if (LH.scoring.rounds(s.scoring)) out.push('Points are kept to ' + (s.scoring.decimals === 2 ? 'two decimal places' : 'one decimal place') + ' and never rounded up.');
    const counts = {};
    S.starterSlots(s).forEach(k => { counts[k] = (counts[k] || 0) + 1; });
    const parts = Object.keys(counts).map(k => (counts[k] > 1 ? counts[k] + ' ' : '') + S.slotLabel(s, k));
    const last = parts.length > 1 ? parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1] : parts[0];
    out.push('Starting lineup: ' + last + ', plus ' + U.plural(s.roster.slots.BN || 0, 'bench spot') + ' and ' + (s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'IR spot') : 'no IR') + '.');
    const draftName = { snake: 'Snake', linear: 'Straight', '3rr': 'Snake (third-round reversal)', auction: 'Auction' }[s.draft.type];
    out.push(draftName + ' draft' + (s.keepers.max ? ', and each team can keep ' + U.plural(s.keepers.max, 'player') : '') + '.');
    const pw = S.playoffWeeks(s);
    out.push('The regular season is ' + s.schedule.regularWeeks + ' weeks. The top ' + s.playoffs.teams + ' teams make the playoffs, weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + '.');
    if (s.lineup.bestBall === 'playoffs') out.push('In the playoffs, your bench counts. At the end of each week your best possible lineup is used, so a bench player who outscored a starter at a spot he can fill takes that spot.');
    if (s.lineup.bestBall === 'all') out.push('Your bench counts every week. Your best possible lineup is used, so you never have to set a lineup.');
    out.push(s.lineup.lock === 'week' ? 'Lineups lock when the week’s first game starts.' : 'Each player locks when his game starts. Until then you can change your lineup any time.');
    const order = { rolling: 'Waiver priority starts in reverse draft order, and whoever gets a player moves to the back of the line.',
      reverse: 'The waiver order resets each week to the reverse of the standings.',
      reverseTotal: 'The waiver order resets each week by total points, so the team with the fewest goes first.',
      faab: 'Waivers use blind bidding: each team has ' + U.money(s.waivers.budget) + ' to spend for the season, and the highest bid wins.' }[s.waivers.type];
    out.push((s.waivers.days ? 'Dropped players are on waivers for ' + U.plural(s.waivers.days, 'day') + '. ' : '') + order);
    // the day the week's waivers clear: the new week's day plus the waiver period (a day later if waivers run earlier in
    // the day than the week rolls over)
    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const clearDay = DAYS[(Number(s.league.rolloverDay) + (Number(s.waivers.days) || 0) + (Number(s.waivers.hour) < Number(s.league.rolloverHour) ? 1 : 0)) % 7];
    if (s.waivers.days) out.push('When a week ends, every player not on a team is on waivers until the ' + clearDay + ' waiver run, so every team gets a fair shot at them.');
    if (s.waivers.gameLock) out.push('Once a player’s game starts, he’s on waivers until the ' + clearDay + ' waiver run after the week.');
    if (s.waivers.byeDrop) out.push('If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.');
    if (s.waivers.byeSwap) out.push('Once a season each, while your kicker or defense is on a bye, you can pick up a stand-in for free. Yours is held for you and comes back with the ' + clearDay + ' waivers after the week.');
    if (s.waivers.addsPerWeek || s.waivers.addsPerSeason) out.push('Pickup limits: ' + [s.waivers.addsPerWeek ? s.waivers.addsPerWeek + ' a week' : '', s.waivers.addsPerSeason ? s.waivers.addsPerSeason + ' a season' : ''].filter(Boolean).join(' and ') + '.');
    if (s.trades.allowed) out.push('Trades ' + { none: 'go through as soon as they’re accepted', commish: 'go through once the commissioner approves them', vote: 'can be vetoed by the league: ' + s.trades.vetoVotes + ' votes within ' + s.trades.reviewHours + ' hours' }[s.trades.review] + (s.trades.deadlineWeek ? ', and the deadline is week ' + s.trades.deadlineWeek : '') + '.');
    else out.push('No trades.');
    if (s.keepers.max && s.keepers.noRepeat) out.push('You can’t keep your own keeper two years in a row.');
    if (m.enabled) {
      const fees = m.keeperFees.length ? ' plus a keeper fee: ' + m.keeperFees.map((f, i) => U.money(f) + (i === 0 ? ' for a keeper or 1st-round pick' : ' for ' + U.ordinal(i + 1))).join(', ') : '';
      if (m.entry) out.push('Entry is ' + U.money(m.entry) + fees + '.');
      if (m.moveFee) out.push('Pickups are ' + U.money(m.moveFee) + ' each' + (m.freeMoves ? ' after your first ' + m.freeMoves : '') + '.');
      if (m.tradeFee) out.push('Trades cost ' + U.money(m.tradeFee) + ' per team.');
      if (m.weeklyPrize) out.push('The top scorer each week wins ' + U.money(m.weeklyPrize) + '. Ties split it.');
    }
    out.push('Total points count every week, playoffs included.');
    String(s.rules.notes || '').split(/\n+/).map(x => x.trim()).filter(Boolean).forEach(x => out.push(x));
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
