/*
 * League engine, part 2: every league setting in one place.
 * The commissioner screens are drawn from SECTIONS (labels and help in plain words), the engine reads the same
 * settings, and the rules page is written from them, so the three never disagree. Nothing about any one league
 * is hard-coded: a league is just a set of values, and PRESETS are starting points (Standard, PPR, Half PPR, Superflex, Best Ball).
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const S = LH.settings = {};

  // Positions (ESPN's ids, since that's where the player data comes from)
  S.POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];
  S.POS_ESPN = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DST' };
  S.POS_NAME = { QB: 'Quarterback', RB: 'Running Back', WR: 'Wide Receiver', TE: 'Tight End', K: 'Kicker', DST: 'Team Defense' };
  // Lineup spots: who can play there. `espn` is ESPN's lineupSlotId (used when importing a league from ESPN).
  S.SLOTS = [
    { key: 'QB', espn: 0, label: 'QB', fits: ['QB'] },
    { key: 'RB', espn: 2, label: 'RB', fits: ['RB'] },
    { key: 'RBWR', espn: 3, label: 'RB/WR', fits: ['RB', 'WR'] },
    { key: 'WR', espn: 4, label: 'WR', fits: ['WR'] },
    { key: 'WRTE', espn: 5, label: 'WR/TE', fits: ['WR', 'TE'] },
    { key: 'TE', espn: 6, label: 'TE', fits: ['TE'] },
    { key: 'FLEX', espn: 23, label: 'FLEX', fits: ['RB', 'WR', 'TE'] },
    { key: 'OP', espn: 7, label: 'OP', fits: ['QB', 'RB', 'WR', 'TE'] },
    { key: 'DST', espn: 16, label: 'D/ST', fits: ['DST'] },
    { key: 'K', espn: 17, label: 'K', fits: ['K'] },
    { key: 'BN', espn: 20, label: 'Bench', bench: true },
    { key: 'IR', espn: 21, label: 'IR', ir: true }
  ];
  S.SLOT = U.byKey(S.SLOTS, 'key');
  S.SLOT_BY_ESPN = U.byKey(S.SLOTS, 'espn');

  // ---- Every setting. type: text | longtext | number | money | toggle | choice | color | image | slots | scoring |
  // payouts | fees | partial | dayhour. `when` shows a field only when another setting has a value ("waivers.type=faab").
  const DOW_OPTS = U.DOW.map((d, i) => [i, d]);
  const HOURS = Array.from({ length: 24 }, (_, h) => [h, (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM')]);
  S.SECTIONS = [
    { id: 'league', title: 'League', help: 'Name, season, and when each week starts', fields: [
      { key: 'league.name', label: 'League name', type: 'text', max: 40, dflt: 'My League' },
      { key: 'league.mode', label: 'Where your league plays', type: 'choice', dflt: 'standalone', options: [
        ['standalone', 'Right here', 'The draft, lineups, waivers, trades, and scoring all happen in this app. NFL stats come from ESPN, but nobody needs an ESPN account.'],
        ['espn', 'On ESPN, with this app alongside', 'Your league keeps playing on ESPN. You run this app and share its link: everyone sees scores, standings, and extras like money and history, with no sign-in. Only you sign in here.']] },
      { key: 'league.season', label: 'Season', type: 'number', min: 2020, max: 2100, dflt: new Date().getFullYear() },
      { key: 'league.rolloverDay', label: 'New week starts on', type: 'choice', options: DOW_OPTS, dflt: 2, help: 'After the last game of the week. Waivers and lineups move to the next week then.' },
      { key: 'league.rolloverHour', label: 'At', type: 'choice', options: HOURS, dflt: 3 },
      { key: 'league.champLabel', label: 'The title game is called', type: 'text', max: 24, dflt: 'Championship', help: 'Shown in League History, like “Super Bowl” or “Championship.”' },
      { key: 'league.founded', label: 'Year the league started', type: 'number', min: 0, max: 2100, dflt: 0, help: 'For League History. Leave 0 if you’d rather not say.' },
      { key: 'league.public', label: 'Public page', type: 'toggle', dflt: true, when: 'league.mode=standalone',
        help: 'Anyone with the link can see scores, standings, and the league’s pages without signing in. Managers sign in to see their team and make moves. Off: everyone has to sign in to see anything.' }
    ]},
    { id: 'look', title: 'Look & Branding', help: 'Logo, colors, and how names and scores show', fields: [
      { key: 'brand.logo', label: 'League logo', type: 'image', dflt: { type: 'preset', value: 'trophy' }, help: 'It shows in the app, on the browser tab, on the home screen, and in notifications. Square pictures look best.' },
      { key: 'brand.appName', label: 'Short name', type: 'text', max: 14, dflt: '', help: 'Used under the icon on phones, and at the top of the app when the full name doesn’t fit. Leave it blank to use the league name.' },
      { key: 'brand.color', label: 'Main color', type: 'color', dflt: '#ffb612' },
      { key: 'brand.theme', label: 'Light or dark', type: 'choice', dflt: 'auto', options: [['auto', 'Match the phone or computer'], ['dark', 'Always dark'], ['light', 'Always light']], help: 'Each person can change this for themselves.' },
      { key: 'brand.textSize', label: 'Text size', type: 'choice', dflt: 'normal', options: [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']], help: 'The starting size. Each person can change this for themselves.' },
      { key: 'display.dstLabel', label: 'Team defense is called', type: 'choice', dflt: 'D/ST', options: [['D/ST', 'D/ST'], ['DEF', 'DEF']] },
      { key: 'display.managerNames', label: 'Show managers as', type: 'choice', dflt: 'short', options: [['full', 'Full names'], ['short', 'First name and last initial'], ['hidden', 'Team names only']] },
      { key: 'display.publicNames', label: 'Show managers’ names to people not signed in', type: 'toggle', dflt: true, help: 'Off: anyone not signed in sees team names only.' },
      { key: 'display.winProb', label: 'Show win probability', type: 'toggle', dflt: true },
      { key: 'display.holdLastWeek', label: 'Keep showing last week until', type: 'toggle', dflt: false, help: 'After the week ends, This Week keeps showing the finished week for a while so everyone can see the results.' },
      { key: 'display.holdDay', label: 'Day', type: 'choice', options: DOW_OPTS, dflt: 2, when: 'display.holdLastWeek=true' },
      { key: 'display.holdHour', label: 'Time', type: 'choice', options: HOURS, dflt: 17, when: 'display.holdLastWeek=true' },
      { key: 'display.seasonOverDays', label: 'Days before the Offseason', type: 'number', min: 0, max: 60, dflt: 1, help: 'After the championship game, This Week says Season Over for this many days, then Offseason until the next season starts. Both show the season’s results.' }
    ]},
    { id: 'roster', title: 'Rosters & Lineups', help: 'Lineup spots, position limits, IR, and locks', fields: [
      { key: 'roster.slots', label: 'Lineup spots', type: 'slots', dflt: { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 0, DST: 1, K: 1, BN: 7, IR: 1 },
        help: 'FLEX takes an RB, WR, or TE. OP (sometimes called Superflex) takes a QB, RB, WR, or TE.' },
      { key: 'roster.limits', label: 'Most players allowed at each position', type: 'limits', dflt: { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DST: 0 }, help: '0 means no limit.' },
      { key: 'roster.irWho', label: 'Who can go on IR', type: 'choice', dflt: 'out', options: [['out', 'Players marked Out, IR, or Suspended'], ['ir', 'Only players on IR']] },
      { key: 'lineup.lock', label: 'When players lock', type: 'choice', dflt: 'player', options: [
        ['player', 'Each player locks when their own game starts'], ['week', 'Everyone locks when the week’s first game starts']] },
      { key: 'lineup.autoAllowed', label: 'Let managers turn on automatic lineups', type: 'toggle', dflt: true, help: 'The app sets their best lineup by projection before each game, skipping players who are out or on a bye.' },
      { key: 'lineup.bestBall', label: 'Bench counts (best possible lineup)', type: 'choice', dflt: 'off', options: [
        ['off', 'Never: the lineup you set is what counts'], ['playoffs', 'In the playoffs'], ['all', 'All season']],
        help: 'In those weeks lineups set themselves: during the week by projection, and at the end the best possible lineup counts, so a bench player who outscores a starter at a spot they can fill takes that spot.' }
    ]},
    { id: 'scoring', title: 'Scoring', help: 'Points for each stat', fields: [
      { key: 'scoring.preset', label: 'Scoring', type: 'choice', dflt: 'standard', options: [
        ['standard', 'Standard', 'No points for catches.'], ['half', 'Half PPR', 'Half a point per catch.'], ['ppr', 'PPR', 'A point per catch.'], ['custom', 'Custom', 'Set every number yourself.']] },
      { key: 'scoring.items', label: 'Points for each stat', type: 'scoring', dflt: null, help: 'Every stat ESPN tracks. Leave a stat at 0 to ignore it.' },
      { key: 'scoring.partial', label: 'Partial points', type: 'partial', dflt: { passing: false, rushing: false, receiving: false, kicking: false, yardsAllowed: false, pointsAllowed: false, returns: false },
        help: 'For stats scored in steps, like every 25 yards' },
      { key: 'scoring.decimals', label: 'Decimal places', type: 'choice', dflt: 1, options: [[1, 'One (like 12.3)'], [2, 'Two (like 12.34)']],
        help: 'Points scored are never rounded up. Projections round to the nearest.' }
    ]},
    { id: 'schedule', title: 'Schedule & Playoffs', help: 'Regular season, playoffs, and tiebreakers', fields: [
      { key: 'schedule.regularWeeks', label: 'Regular season weeks', type: 'number', min: 1, max: 17, dflt: 14 },
      { key: 'schedule.startWeek', label: 'First week (NFL week)', type: 'number', min: 1, max: 17, dflt: 1 },
      { key: 'schedule.type', label: 'Matchups', type: 'choice', dflt: 'random', options: [['random', 'Everyone plays everyone, in a random order'], ['division', 'Play your division twice']] },
      { key: 'schedule.median', label: 'Extra game against the league median', type: 'toggle', dflt: false, help: 'Each week you also get a win if you beat half the league’s scores.' },
      { key: 'schedule.tiebreak', label: 'Standings ties are broken by', type: 'choice', dflt: 'points', options: [['points', 'Total points'], ['h2h', 'Head-to-head record, then total points'], ['division', 'Division record, then total points']] },
      { key: 'playoffs.teams', label: 'Playoff teams', type: 'number', min: 2, max: 16, dflt: 6 },
      { key: 'playoffs.weeksPerRound', label: 'Weeks per playoff round', type: 'choice', dflt: 1, options: [[1, 'One'], [2, 'Two (scores add up)']] },
      { key: 'playoffs.byes', label: 'Top seeds get a bye', type: 'toggle', dflt: true, help: 'Only matters when the number of playoff teams isn’t 2, 4, 8, or 16.' },
      { key: 'playoffs.reseed', label: 'Re-seed after each round', type: 'toggle', dflt: false, help: 'The best remaining seed always plays the worst.' },
      { key: 'playoffs.divisionWinners', label: 'Division winners get the top seeds', type: 'toggle', dflt: false },
      { key: 'playoffs.byDivision', label: 'Playoffs by division', type: 'toggle', dflt: false,
        help: 'The playoff teams split evenly among the divisions: the top teams in each division make it, each division has its own bracket, and the division champions meet for the title. Works with any number of divisions.' },
      { key: 'playoffs.thirdPlace', label: 'Third-place game', type: 'toggle', dflt: true },
      { key: 'playoffs.consolation', label: 'Teams out of the playoffs still get a matchup', type: 'toggle', dflt: true, help: 'Just for fun. Points still count toward total points either way.' },
      { key: 'playoffs.tie', label: 'A tied playoff game goes to', type: 'choice', dflt: 'seed', options: [['seed', 'The higher seed'], ['bench', 'The team with more bench points']] }
    ]},
    { id: 'waivers', title: 'Waivers & Free Agents', help: 'Waiver order, bidding, and pickup limits', fields: [
      { key: 'waivers.type', label: 'Who gets a player when two teams want them', type: 'choice', dflt: 'rolling', options: [
        ['rolling', 'Waiver order', 'Starts in reverse draft order. Whoever gets a player moves to the back of the line.'],
        ['reverse', 'Reverse standings each week', 'Each week the order resets to the reverse of the standings. Whoever gets a player moves to the back for the rest of the week.'],
        ['reverseTotal', 'Reverse total points each week', 'Each week the order resets so the team with the fewest total points goes first. Whoever gets a player moves to the back for the rest of the week.'],
        ['faab', 'Blind bidding (FAAB)', 'Each team has a budget for the season. The highest bid wins.']] },
      { key: 'waivers.budget', label: 'Bidding budget for the season', type: 'money', dflt: 100, when: 'waivers.type=faab' },
      { key: 'waivers.zeroBids', label: 'Allow $0 bids', type: 'toggle', dflt: true, when: 'waivers.type=faab' },
      { key: 'waivers.days', label: 'Days a dropped player stays on waivers', type: 'number', min: 0, max: 7, dflt: 1,
        help: 'Also how long every player nobody has stays on waivers after each week ends. 1 day (ESPN’s default): players clear at Wednesday’s waiver run; 2 days: Thursday’s. 0: no waivers.' },
      { key: 'waivers.hour', label: 'Waivers are processed at', type: 'choice', options: HOURS, dflt: 3, help: 'Eastern time.' },
      { key: 'waivers.gameLock', label: 'Free agents go on waivers once their game starts', type: 'toggle', dflt: true, help: 'So nobody can pick up a player after they’ve already scored. They stay on waivers until the first waiver run a waiver period after the week ends (Wednesday with the usual settings).' },
      { key: 'waivers.byeSwap', label: 'Kicker and defense bye-week swap', type: 'toggle', dflt: false,
        help: 'Once a season each, a team whose kicker or defense is on a bye picks up a stand-in for free. Its own player is held for it (nobody else can take them) and comes back automatically with the first waivers after that week (Wednesday’s run with the usual settings), ahead of the claims. It doesn’t count as a pickup, costs nothing, and doesn’t change the waiver order.' },
      { key: 'waivers.byeDrop', label: 'Bye-week drop protection for K and D/ST', type: 'toggle', dflt: false,
        help: 'If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.' },
      { key: 'waivers.addsPerWeek', label: 'Most pickups per week', type: 'number', min: 0, max: 50, dflt: 0, help: '0 means no limit.' },
      { key: 'waivers.addsPerSeason', label: 'Most pickups per season', type: 'number', min: 0, max: 200, dflt: 0, help: '0 means no limit.' }
    ]},
    { id: 'trades', title: 'Trades', help: 'Approvals, vetoes, and the deadline', fields: [
      { key: 'trades.allowed', label: 'Allow trades', type: 'toggle', dflt: true },
      { key: 'trades.review', label: 'After a trade is accepted', type: 'choice', dflt: 'none', when: 'trades.allowed=true', options: [
        ['none', 'It goes through right away'], ['commish', 'The commissioner approves it'], ['vote', 'The league can vote to veto it']] },
      { key: 'trades.reviewHours', label: 'Hours to vote', type: 'number', min: 1, max: 96, dflt: 24, when: 'trades.review=vote' },
      { key: 'trades.vetoVotes', label: 'Votes needed to veto', type: 'number', min: 1, max: 15, dflt: 4, when: 'trades.review=vote' },
      { key: 'trades.deadlineWeek', label: 'Trade deadline (last week trades are allowed)', type: 'number', min: 0, max: 17, dflt: 0, help: '0 means no deadline.', when: 'trades.allowed=true' }
    ]},
    { id: 'draft', title: 'Draft & Keepers', help: 'Draft type, order, clock, and keepers', fields: [
      { key: 'draft.type', label: 'Draft type', type: 'choice', dflt: 'snake', options: [
        ['snake', 'Snake', 'The order flips every round.'], ['linear', 'Same order every round'],
        ['3rr', 'Snake with a third-round flip', 'Like snake, but round 3 goes in the same order as round 2.'], ['auction', 'Auction', 'Everyone bids on players with a budget.']] },
      { key: 'draft.when', label: 'Draft date and time', type: 'datetime', dflt: null },
      { key: 'draft.style', label: 'How you draft', type: 'choice', dflt: 'live', options: [
        ['live', 'Live in the app', 'Everyone picks from their phone or computer.'], ['offline', 'In person', 'The commissioner types in each pick.']] },
      { key: 'draft.clock', label: 'Seconds per pick', type: 'number', min: 0, max: 600, dflt: 90, help: '0 means no clock. When the clock runs out, the app picks the best available player.' },
      { key: 'draft.budget', label: 'Auction budget', type: 'money', dflt: 200, when: 'draft.type=auction' },
      { key: 'draft.order', label: 'Draft order', type: 'choice', dflt: 'random', options: [['random', 'Random'], ['manual', 'Set by the commissioner'],
        ['reverseStandings', 'Reverse of last season’s standings'], ['reverseTotal', 'Reverse of last season’s total points']] },
      { key: 'keepers.max', label: 'Keepers per team', type: 'number', min: 0, max: 10, dflt: 0, help: '0 means no keepers.' },
      { key: 'keepers.cost', label: 'A keeper uses the team’s pick in', type: 'choice', dflt: 'round', when: 'keepers.max>0', options: [
        ['round', 'The round they were drafted in last year'], ['earlier', 'One round earlier than last year'], ['first', 'The first round'], ['last', 'The last round'],
        ['fixed', 'One set round for every keeper'], ['none', 'No pick: keepers are extra']] },
      { key: 'keepers.round', label: 'Keeper round', type: 'number', min: 1, max: 30, dflt: 8, when: 'keepers.max>0&keepers.cost=fixed' },
      { key: 'draft.keeperSnake', label: 'The keeper round in the snake', type: 'choice', dflt: 'skip', when: 'keepers.max>0&keepers.cost=fixed', options: [
        ['skip', 'Skipped: the snake picks up after it', 'So the team that picks last before it doesn’t pick last again after it.'], ['snake', 'Snakes like any other round']] },
      { key: 'keepers.undraftedRound', label: 'Undrafted keepers count as round', type: 'number', min: 1, max: 30, dflt: 10, when: 'keepers.max>0&keepers.cost=round|earlier' },
      { key: 'keepers.noRepeat', label: 'A team can’t keep the same player two years in a row', type: 'toggle', dflt: false, when: 'keepers.max>0', help: 'Another team can still keep them (as if they went in round 1).' }
    ]},
    { id: 'money', title: 'Money', help: 'Fees, prizes, and payment options', fields: [
      { key: 'money.enabled', label: 'Track money', type: 'toggle', dflt: false },
      { key: 'money.entry', label: 'Entry fee', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.keeperFees', label: 'Keeper fee by last year’s round', type: 'fees', dflt: [], when: 'money.enabled=true', help: 'A player kept last year counts as round 1.' },
      { key: 'money.freeMoves', label: 'Free pickups per team', type: 'number', min: 0, max: 100, dflt: 0, when: 'money.enabled=true' },
      { key: 'money.moveFee', label: 'Fee per pickup after that', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.freeBeforeSeason', label: 'Moves before the season’s first game are free', type: 'toggle', dflt: true, when: 'money.enabled=true',
        help: 'They don’t count toward free pickups or fees. Turn this off to count every move after the draft.' },
      { key: 'money.showFees', label: 'Show each pickup’s fee on Activity', type: 'toggle', dflt: false, when: 'money.enabled=true', help: 'In parentheses after the team’s name.' },
      { key: 'money.tradeFee', label: 'Fee per trade (each team)', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.weeklyPrize', label: 'Weekly high score prize', type: 'money', dflt: 0, when: 'money.enabled=true', help: 'Ties split it.' },
      { key: 'money.feesTo', label: 'Keeper, pickup, and trade fees go to', type: 'choice', dflt: 'pot', when: 'money.enabled=true', options: [
        ['pot', 'The prize pot', 'Split by the prize percentages below.'], ['winners', 'The two winners', 'Half to the champion and half to the total points winner.']] },
      { key: 'money.payouts', label: 'Prizes', type: 'payouts', dflt: { champion: [60, 30, 10], points: [] }, when: 'money.enabled=true',
        help: 'Percent of what’s left after weekly prizes.' },
      { key: 'money.rounding', label: 'Cents in prizes', type: 'choice', dflt: 'cents', when: 'money.enabled=true', options: [
        ['cents', 'Keep the cents', 'Prizes are exact, like $517.50.'],
        ['down', 'Whole dollars, extra to the commissioner', 'Each prize rounds down, and what’s left stays with you.'],
        ['carry', 'Whole dollars, extra to next season', 'Each prize rounds down, and what’s left goes into next season’s pot.'],
        ['nearest', 'Whole dollars, rounded evenly', 'Prizes round up or down and still add up to the pot. Anything under a dollar stays with you.']],
        help: 'For weekly prizes (including ties) and place prizes.' },
      { key: 'money.payOptions', label: 'Payment options', type: 'toggle', dflt: false, when: 'money.enabled=true',
        help: 'Where managers send money, and how each one wants to be paid. Only people signed in see them.' }
    ]},
    { id: 'notify', title: 'Notifications', help: 'Emails and phone notifications', fields: [
      { key: 'notify.email', label: 'Send emails', type: 'toggle', dflt: true, help: 'Each person picks which emails they want. Google allows about 100 emails a day.' },
      { key: 'notify.emailTest', label: 'Test mode: send every email to the commissioner instead', type: 'toggle', dflt: false, when: 'notify.email=true' },
      { key: 'notify.push', label: 'Offer phone notifications (ntfy app)', type: 'toggle', dflt: true, help: 'Free. Each person turns them on in their settings.' },
      { key: 'notify.ntfyServer', label: 'ntfy server', type: 'text', dflt: 'https://ntfy.sh', when: 'notify.push=true', advanced: true }
    ]},
    { id: 'rules', title: 'House Rules', help: 'Your own rules, first on the League Rules page', fields: [
      { key: 'rules.notes', label: 'House rules', type: 'longtext', dflt: '', help: 'Optional. One rule per line: each is a bullet on its own House Rules tab. Everything else on League Rules comes from your settings.' }
    ]}
  ];
  S.FIELDS = [];
  S.SECTIONS.forEach(sec => sec.fields.forEach(f => { f.section = sec.id; S.FIELDS.push(f); }));
  S.FIELD = U.byKey(S.FIELDS, 'key');

  // Settings that aren't on the commissioner screens (filled in by the app)
  const HIDDEN = {
    data: { source: 'espn', espnLeagueId: '', mirror: false },
    schedule: { weeks: null },           // { "1": [["t1","t2"], …], … } once made
    playoffs: { startWeek: null },       // always the week after the regular season (worked out, not set)
    version: 1
  };

  S.defaults = () => {
    const out = U.clone(HIDDEN);
    S.FIELDS.forEach(f => U.deepSet(out, f.key, U.clone(f.dflt)));
    out.scoring.items = U.clone(LH.scoring.PRESETS.standard);
    return out;
  };

  // A league's settings, with anything missing filled in (settings saved by an older version keep working)
  // Settings that are a whole list or table (the scoring table, the lineup spots, a logo…) are kept exactly as saved:
  // filling them in from the defaults would add stats a league chose not to score
  const WHOLE = { scoring: 1, slots: 1, limits: 1, payouts: 1, fees: 1, image: 1 };
  S.normalize = (s) => {
    const out = U.defaults(U.clone(s || {}), S.defaults());
    if (s) Object.keys(S.FIELD).forEach(k => { const f = S.FIELD[k]; if (WHOLE[f.type]) { const v = U.deepGet(s, k); if (v != null) U.deepSet(out, k, U.clone(v)); } });
    if (out.scoring.preset !== 'custom' && LH.scoring.PRESETS[out.scoring.preset]) out.scoring.items = U.clone(LH.scoring.PRESETS[out.scoring.preset]);
    // (worked out every time, so a longer or shorter regular season, or a later first week, moves the playoffs too)
    out.playoffs.startWeek = out.schedule.startWeek + out.schedule.regularWeeks;
    return out;
  };

  // Teams in each division's bracket, and how many divisions, when the playoffs go by division (divCount: the app
  // fills it in from the league's divisions); otherwise null
  S.divPlayoffs = (s) => {
    const d = s.playoffs.byDivision ? Number(s.playoffs.divCount) || 0 : 0;
    return d > 1 ? { divs: d, per: Math.max(1, Math.floor(s.playoffs.teams / d)) } : null;
  };
  // How many bracket spots there are (byes fill the rest)
  S.bracketSize = (s) => {
    const p2 = (n) => Math.pow(2, Math.ceil(Math.log2(Math.max(1, n)))), dp = S.divPlayoffs(s);
    return dp ? p2(dp.per) * p2(dp.divs) : p2(Math.max(2, s.playoffs.teams));
  };
  S.playoffWeeks = (s) => {
    const rounds = Math.round(Math.log2(S.bracketSize(s)));
    const out = [];
    for (let i = 0; i < rounds * s.playoffs.weeksPerRound; i++) out.push(s.playoffs.startWeek + i);
    return out;
  };
  S.lastWeek = (s) => { const w = S.playoffWeeks(s); return w[w.length - 1]; };
  S.isPlayoffWeek = (s, week) => week >= s.playoffs.startWeek && week <= S.lastWeek(s);
  S.bestBallWeek = (s, week) => s.lineup.bestBall === 'all' || (s.lineup.bestBall === 'playoffs' && S.isPlayoffWeek(s, week));
  S.starterSlots = (s) => { const out = []; S.SLOTS.forEach(sl => { if (sl.bench || sl.ir) return; for (let i = 0; i < (s.roster.slots[sl.key] || 0); i++) out.push(sl.key); }); return out; };
  S.rosterSize = (s) => S.starterSlots(s).length + (s.roster.slots.BN || 0);   // IR spots are extra
  S.slotLabel = (s, key) => key === 'DST' ? s.display.dstLabel : S.SLOT[key].label;
  S.posLabel = (s, pos) => pos === 'DST' ? s.display.dstLabel : pos;

  // Whether a field is showing, given the other settings ("waivers.type=faab", "keepers.max>0")
  // A field's "when": one or more conditions joined by "&", each "key>number", "key=value", or "key=a|b" (one of them)
  S.visible = (s, f) => !f.when || f.when.split('&').every(w => {
    const m = /^([\w.]+)(=|>)(.*)$/.exec(w.trim());
    if (!m) return true;
    const v = U.deepGet(s, m[1]);
    return m[2] === '>' ? Number(v) > Number(m[3]) : m[3].split('|').indexOf(String(v)) >= 0;
  });

  // Checks and cleans one change from the commissioner screens; returns the value to save or throws a plain message
  S.clean = (f, v) => {
    switch (f.type) {
      case 'text': case 'longtext': { const t = String(v == null ? '' : v).trim(); if (f.max && t.length > f.max) throw new Error(f.label + ' can be at most ' + f.max + ' characters.'); if (f.key === 'league.name' && !t) throw new Error('The league needs a name.'); return t; }
      case 'number': case 'money': { const n = Number(v); if (!isFinite(n)) throw new Error(f.label + ' needs a number.'); if (f.min != null && n < f.min) throw new Error(f.label + ' can’t be less than ' + f.min + '.'); if (f.max != null && n > f.max) throw new Error(f.label + ' can’t be more than ' + f.max + '.'); return f.type === 'money' ? U.round(n, 2) : n; }
      case 'toggle': return v === true || v === 'true';
      case 'choice': { const hit = f.options.filter(o => String(o[0]) === String(v))[0]; if (!hit) throw new Error('Pick one of the choices for ' + f.label + '.'); return hit[0]; }
      case 'color': if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error('Colors look like #ffb612.'); return String(v).toLowerCase();
      case 'image': return LH.brand.cleanImage(v);
      case 'datetime': return v ? Number(v) || null : null;
      case 'slots': { const out = {}; S.SLOTS.forEach(sl => { const n = Math.floor(Number((v || {})[sl.key]) || 0); if (n < 0 || n > 10) throw new Error('Each lineup spot can have 0 to 10.'); out[sl.key] = n; });
        if (!S.SLOTS.some(sl => !sl.bench && !sl.ir && out[sl.key] > 0)) throw new Error('A lineup needs at least one spot.'); return out; }
      case 'limits': { const out = {}; S.POSITIONS.forEach(p => { out[p] = Math.max(0, Math.floor(Number((v || {})[p]) || 0)); }); return out; }
      case 'scoring': { const out = {}; Object.keys(v || {}).forEach(k => { const n = Number(v[k]); if (isFinite(n) && n !== 0 && LH.scoring.STATS[k]) out[k] = U.round(n, 4); }); return out; }
      case 'fees': return (Array.isArray(v) ? v : []).map(x => Math.max(0, U.round(Number(x) || 0, 2))).slice(0, 30);
      case 'partial': { const out = {}; LH.scoring.PARTIAL.forEach(c => { out[c.key] = !!(v && (v[c.key] === true || v[c.key] === 'true')); }); return out; }
      case 'payouts': { const clean = (a) => (Array.isArray(a) ? a : []).map(x => Math.max(0, Number(x) || 0)).slice(0, 10);
        const out = { champion: clean(v && v.champion), points: clean(v && v.points) };
        const total = U.sum(out.champion) + U.sum(out.points); if (total && Math.abs(total - 100) > 0.01) throw new Error('Prizes need to add up to 100% (they add up to ' + U.round(total, 2) + '%).'); return out; }
    }
    return v;
  };

  // Applies a batch of changes { "waivers.type": "faab", … } and returns the new settings (or throws a plain message)
  S.apply = (s, changes) => {
    const out = S.normalize(s);
    Object.keys(changes || {}).forEach(k => {
      const f = S.FIELD[k];
      if (!f) throw new Error('Unknown setting: ' + k);
      U.deepSet(out, k, S.clean(f, changes[k]));
      if (k === 'scoring.items') out.scoring.preset = 'custom';
    });
    return S.normalize(out);
  };

  // ---- Presets: starting points the commissioner can pick, then change anything
  S.PRESETS = {
    standard: { label: 'Standard ESPN-style league', values: {} },
    ppr: { label: 'PPR league', values: { 'scoring.preset': 'ppr' } },
    half: { label: 'Half PPR league', values: { 'scoring.preset': 'half' } },
    superflex: { label: 'Superflex league', values: { 'scoring.preset': 'ppr', 'roster.slots': { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 1, DST: 1, K: 1, BN: 7, IR: 1 } } },
    bestball: { label: 'Best ball (lineups set themselves all season)', values: { 'lineup.bestBall': 'all', 'scoring.preset': 'half' } }
  };
  S.fromPreset = (name, extra) => {
    const p = S.PRESETS[name] || S.PRESETS.standard;
    return S.apply(S.defaults(), Object.assign({}, p.values, extra || {}));
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
