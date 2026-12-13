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
    if (s.lineup.bestBall === 'playoffs') out.push('In the playoffs, your bench counts. At the end of each week your best possible lineup is used, so a bench player who outscored a starter at a spot they can fill takes that spot.');
    if (s.lineup.bestBall === 'all') out.push('Your bench counts every week. Your best possible lineup is used, so you never have to set a lineup.');
    out.push(s.lineup.lock === 'week' ? 'Lineups lock when the week’s first game starts.' : 'Each player locks when their game starts. Until then you can change your lineup any time.');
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
    if (s.waivers.gameLock) out.push('Once a player’s game starts, they’re on waivers until the ' + clearDay + ' waiver run after the week.');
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
      if ((m.moveFee || m.tradeFee) && m.freeBeforeSeason !== false) out.push((m.moveFee && m.tradeFee ? 'Pickups and trades' : m.moveFee ? 'Pickups' : 'Trades') + ' before the season’s first game are free.');
      if (m.weeklyPrize) out.push('The top scorer each week wins ' + U.money(m.weeklyPrize) + '. Ties split it.');
    }
    out.push('Total points count every week, playoffs included.');
    return out;
  };

  // ---- The League Rules page as short tables, one tab each: [{ id, title, rows: [[label, value]], list? }]. House Rules
  // (the commissioner's own list, one per line) comes first when there are any. Everything else comes from the settings.
  LH.houseRules = (s) => String((s.rules || {}).notes || '').split(/\n+/).map(x => x.trim().replace(/^[-•*]\s*/, '')).filter(Boolean);
  LH.rulesTables = (s, teamCount, divisions) => {
    const m = s.money, tabs = [], and = (l) => l.length > 2 ? l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1] : l.join(' and ');
    const field = (k) => S.FIELDS.filter(f => f.key === k)[0] || {};
    const opt = (k) => { const v = U.deepGet(s, k), o = (field(k).options || []).filter(x => String(x[0]) === String(v))[0]; return o ? o[1] : String(v == null ? '' : v); };
    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const hour = (h) => ((Number(h) % 12) || 12) + (Number(h) < 12 ? ' AM' : ' PM');
    const clearDay = DAYS[(Number(s.league.rolloverDay) + (Number(s.waivers.days) || 0) + (Number(s.waivers.hour) < Number(s.league.rolloverHour) ? 1 : 0)) % 7];
    const house = LH.houseRules(s);
    if (house.length) tabs.push({ id: 'house', title: 'House Rules', list: house });
    // League
    const pw = S.playoffWeeks(s), divs = Number(divisions) || 0;
    const league = [['Teams', String(teamCount) + (divs > 1 ? ' in ' + divs + ' divisions' : '')],
      ['Matchups', 'Head to head every week' + (s.schedule.median ? ', plus a game against the league median' : '')],
      ['Regular Season', U.plural(s.schedule.regularWeeks, 'week')],
      ['Schedule', opt('schedule.type')],
      ['Playoffs', s.playoffs.byDivision && divs > 1 ? 'Top ' + Math.max(1, Math.floor(s.playoffs.teams / divs)) + ' in each division, weeks ' + pw[0] + ' to ' + pw[pw.length - 1] : 'Top ' + s.playoffs.teams + ' teams, weeks ' + pw[0] + ' to ' + pw[pw.length - 1]]];
    if (s.playoffs.byDivision && divs > 1) league.push(['Title Game', 'The division champions meet']);
    if (Number(s.playoffs.weeksPerRound) === 2) league.push(['Playoff Rounds', 'Two weeks each (scores add up)']);
    if (s.playoffs.thirdPlace) league.push(['Third Place', 'A third-place game']);
    league.push(['Standings Ties', opt('schedule.tiebreak')], ['Playoff Ties', opt('playoffs.tie')], ['Total Points', 'Every week counts, playoffs included']);
    tabs.push({ id: 'league', title: 'League', rows: league });
    // Lineup
    const counts = []; S.starterSlots(s).forEach(k => { const lb = S.slotLabel(s, k), last = counts[counts.length - 1]; if (last && last[0] === lb) last[1]++; else counts.push([lb, 1]); });
    const lineup = [['Starters', counts.map(x => (x[1] > 1 ? x[1] + ' ' : '') + x[0]).join(', ')], ['Bench', U.plural(s.roster.slots.BN || 0, 'spot')], ['IR', s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'spot') + ' (' + opt('roster.irWho').replace(/^Players marked /, '') + ')' : 'None'],
      ['Lineups Lock', s.lineup.lock === 'week' ? 'When the week’s first game starts' : 'When each player’s game starts'],
      ['Bench Counts', { off: 'Never', playoffs: 'In the playoffs (best possible lineup)', all: 'Every week (best possible lineup)' }[s.lineup.bestBall] || 'Never']];
    const lim = Object.keys(s.roster.limits || {}).filter(k => s.roster.limits[k] > 0);
    if (lim.length) lineup.push(['Position Limits', lim.map(k => (k === 'DST' ? s.display.dstLabel : k) + ' ' + s.roster.limits[k]).join(', ')]);
    tabs.push({ id: 'lineup', title: 'Lineup', rows: lineup });
    // Scoring: the page draws the stat tables under "Points for Each Stat", with what a catch is worth under that
    // heading (lede) and the league's other scoring rules in a few sentences (extras), not a table
    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);
    const rec = Number((s.scoring.items || {})[53]) || 0, preset = s.scoring.preset !== 'custom' ? opt('scoring.preset') + ': ' : '';
    const catches = !rec ? 'no points for catches' : rec === 1 ? 'a point per catch' : rec === 0.5 ? 'half a point per catch' : U.plural(rec, 'point') + ' per catch';
    const extras = [];
    if (yards.length) extras.push('Partial points: every ' + and(yards) + ' yard counts.');
    if (P.kicking) extras.push('Field goals are worth the distance ÷ 10 (a 45-yarder is 4.5).');
    if (allowed.length) extras.push('Defense points for ' + and(allowed) + ' allowed slide between the tiers.');
    if (P.returns) extras.push('Every return yard and tackle counts.');
    if (LH.scoring.rounds(s.scoring)) extras.push('Scores keep ' + (s.scoring.decimals === 2 ? 'two decimal places' : 'one decimal place') + ' and are never rounded up.');
    tabs.push({ id: 'scoring', title: 'Scoring', rows: [], lede: preset ? preset + catches : catches[0].toUpperCase() + catches.slice(1), extras });
    // Moves
    const moves = [['Waiver Order', { rolling: 'Reverse draft order; whoever gets a player goes to the back', reverse: 'Reverse standings, reset weekly', reverseTotal: 'Reverse total points, reset weekly', faab: 'Blind bidding, ' + U.money(s.waivers.budget) + ' for the season' }[s.waivers.type]],
      ['Waivers Run', 'Every day at ' + hour(s.waivers.hour) + ' Eastern']];
    if (s.waivers.days) moves.push(['Dropped Players', 'On waivers for ' + U.plural(s.waivers.days, 'day')], ['After Each Week', 'Everyone available is on waivers until ' + clearDay]);
    else moves.push(['Waivers', 'None: drops are free agents right away']);
    if (s.waivers.gameLock) moves.push(['Game Started', 'Free agents go on waivers']);
    if (s.waivers.byeSwap) moves.push(['Bye-Week Swap', 'K and ' + s.display.dstLabel + ', once a season each, free']);
    if (s.waivers.byeDrop) moves.push(['Bye-Week Drop', 'First dibs on your K or ' + s.display.dstLabel + ' back']);
    if (s.waivers.addsPerWeek || s.waivers.addsPerSeason) moves.push(['Pickup Limits', [s.waivers.addsPerWeek ? s.waivers.addsPerWeek + ' a week' : '', s.waivers.addsPerSeason ? s.waivers.addsPerSeason + ' a season' : ''].filter(Boolean).join(', ')]);
    moves.push(['Trades', s.trades.allowed ? { none: 'Go through when accepted', commish: 'The commissioner approves them', vote: 'The league can veto (' + s.trades.vetoVotes + ' votes in ' + s.trades.reviewHours + ' hours)' }[s.trades.review] : 'Not allowed']);
    if (s.trades.allowed && s.trades.deadlineWeek) moves.push(['Trade Deadline', 'Week ' + s.trades.deadlineWeek]);
    tabs.push({ id: 'moves', title: 'Moves', rows: moves });
    // Draft & Keepers
    const draft = [['Draft', opt('draft.type') + (s.draft.type === 'auction' ? ' (' + U.money(s.draft.budget) + ' budget)' : '')], ['Draft Order', opt('draft.order')]];
    if (s.draft.clock) draft.push(['Pick Clock', s.draft.clock + ' seconds']);
    if (s.keepers.max) {
      draft.push(['Keepers', U.plural(s.keepers.max, 'player') + ' per team']);
      draft.push(['Keeper Pick', s.keepers.cost === 'fixed' ? 'Round ' + s.keepers.round : opt('keepers.cost').replace(/^The /, 'The ')]);
      if (s.keepers.noRepeat) draft.push(['Repeat Keepers', 'Not two years in a row']);
    }
    tabs.push({ id: 'draft', title: s.keepers.max ? 'Draft & Keepers' : 'Draft', rows: draft });
    // Money
    if (m.enabled) {
      const money = [];
      if (m.entry) money.push(['Entry', U.money(m.entry)]);
      (m.keeperFees || []).forEach((f, i) => { if (f) money.push(['Keeper, Round ' + (i + 1), U.money(f)]); });
      if (m.moveFee) money.push(['Pickups', U.money(m.moveFee) + ' each' + (m.freeMoves ? ' after your first ' + m.freeMoves : '') + (s.waivers.byeSwap ? ' (the bye-week swap is free)' : '')]);
      if (m.tradeFee) money.push(['Trades', U.money(m.tradeFee) + ' per team']);
      if ((m.moveFee || m.tradeFee) && m.freeBeforeSeason !== false) money.push(['Before the First Game', (m.moveFee && m.tradeFee ? 'Pickups and trades' : m.moveFee ? 'Pickups' : 'Trades') + ' are free']);
      if (m.weeklyPrize) money.push(['Weekly High Score', U.money(m.weeklyPrize) + ' (ties split it)']);
      const pct = (l) => (l || []).filter(Boolean).map((x, i) => U.ordinal(i + 1) + ' ' + x + '%').join(', ');
      if ((m.payouts.champion || []).some(Boolean)) money.push([s.league.champLabel || 'Championship', pct(m.payouts.champion)]);
      if ((m.payouts.points || []).some(Boolean)) money.push(['Total Points', pct(m.payouts.points)]);
      money.push(['Fees Go To', m.feesTo === 'winners' ? 'Half to the champion, half to the total points winner' : 'The prize pot']);
      tabs.push({ id: 'money', title: 'Money', rows: money, note: 'Prize percentages are of what’s left after the weekly prizes' });
    }
    return tabs;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
