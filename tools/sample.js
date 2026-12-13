// A made-up league ("Sunday Funday League") with real NFL players and this week's real games, for the pictures in the
// guides and for the demo: 12 teams with logos, a draft, everyone's best lineup, a few moves and messages.
const dev = require('./dev');
// each team's logo is one of the set's team logos (logos/small/<id>.png, or docs/logos/small in the League Hub
// repository), kept in the league like an uploaded picture
const TEAMS = [['Hail Mary Heroes', 'Avery Brooks', 'wings'], ['Touchdown Turtles', 'Jordan Bell', 'turtle'], ['Blitz Brigade', 'Casey Lin', 'bolt'],
  ['Sack Masters', 'Riley Moore', 'bull'], ['Fourth and Long', 'Morgan Hayes', 'rocket'], ['Pigskin Prophets', 'Jamie Fox', 'crystal'],
  ['Red Zone Rebels', 'Taylor Shaw', 'flame'], ['End Zone Elite', 'Drew Park', 'crown'], ['Gridiron Gurus', 'Quinn Reyes', 'owl'],
  ['Waiver Wire Wizards', 'Sam Kerr', 'wizard'], ['Bye Week Blues', 'Alex Tran', 'sax'], ['Fumble Factory', 'Robin West', 'factory']];
const fs = require('fs'), path = require('path');
const LOGOS = [path.join(__dirname, '..', 'logos', 'small'), path.join(__dirname, '..', 'docs', 'logos', 'small')].filter(d => fs.existsSync(d))[0];
module.exports = async (opts) => {
  opts = opts || {};
  // (opts.now: the league's clock starts then; opts.gas: Google stand-in options, like a fetch that records ESPN)
  const s = await dev.start({ product: opts.product, port: opts.port || 8799, now: opts.now, gas: opts.gas });
  const LH = s.LH;
  const call = (a, body) => { const r = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(Object.assign({ a }, body || {})) } }).getContent()); if (!r.ok) throw new Error(a + ': ' + r.error); return r; };
  const T = call('setup', { code: LH.setup.code(), leagueName: 'Sunday Funday League', name: TEAMS[0][1], username: 'avery', password: 'secret123', teams: 12, mode: 'standalone' }).token;
  call('teams', { t: T, divisions: [{ id: 'd1', name: 'East' }, { id: 'd2', name: 'West' }], teams: TEAMS.map((x, i) => ({ id: 't' + (i + 1), name: x[0], abbrev: x[0].split(' ').map(w => w[0]).join('').slice(0, 4), division: i < 6 ? 'd1' : 'd2' })) });
  if (LOGOS) TEAMS.forEach((x, i) => { const f = path.join(LOGOS, x[2] + '.png'); if (fs.existsSync(f)) call('logoStore', { t: T, team: 't' + (i + 1), data: 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') }); });
  const tokens = { t1: T };
  for (let i = 1; i < 12; i++) { call('addUser', { t: T, name: TEAMS[i][1], username: 'user' + i, team: 't' + (i + 1), password: 'secret' + i + 'x' }); }
  // (opts.editionDefaults: the edition's own scoring and money, instead of the sample's)
  const mine = opts.editionDefaults ? { 'draft.clock': 0, 'league.founded': 2014 } : { 'draft.clock': 0, 'scoring.preset': 'half', 'keepers.max': 1, 'money.enabled': true, 'money.entry': 100, 'money.keeperFees': [30, 20, 10], 'money.weeklyPrize': 20, 'league.founded': 2014 };
  call('settings', { t: T, changes: Object.assign(mine, opts.settings || {}) });
  call('draftSetup', { t: T, order: Array.from({ length: 12 }, (_, i) => 't' + (i + 1)) });
  call('draftControl', { t: T, action: 'start' });
  const ranked = call('draftPlayers', { t: T }).ranked, uni = LH.data.universe(LH.league.load().settings.league.season).p;
  for (let guard = 0; guard < 400; guard++) {
    const d = call('draft', { t: T }).draft; if (d.status === 'done') break;
    const cur = LH.draft.current(d);
    call('draftPick', { t: T, team: cur.team, player: LH.draft.choose(d, LH.league.load().settings, cur.team, ranked, (id) => { const u = uni[id]; return u && { n: u[0], pos: u[1], tm: u[2] }; }), asCommish: true });
  }
  // Everyone's best lineup by projection, as if set before Thursday's game
  // (the league's own clock, which can be set to another time: opts.now)
  const now = () => s.g.Date.now();
  { const league = LH.league.load(), st = LH.league.state(), clk = LH.league.clock(league, now()), ctx = LH.league.ctx(league, st, clk, 'sample'), rows = LH.league.rows(league, st, clk, clk.current);
    league.teams.forEach(t => {
      const ids = st.rosters[t.id].map(e => Number(e.id)), proj = (id) => LH.scoring.points((rows[id] || {}).p, league.settings.scoring.items) || 0;
      const best = LH.lineup.best(LH.settings.starterSlots(league.settings), ids, ctx.info, proj);
      st.rosters[t.id] = st.rosters[t.id].map(e => Object.assign({}, e, { slot: best[e.id] || 'BN' }));
    });
    // (set the way each manager would have: straight into the league, not as a commissioner's change in Activity)
    LH.store.locked(() => { const cur = LH.league.state(); league.teams.forEach(t => { cur.rosters[t.id] = st.rosters[t.id]; }); LH.store.put('state', cur); }); }
  // The weeks already played this season, scored with each week's real NFL stats (as if today's lineups had played
  // all season), so standings, points, money and the playoff picture have something to show
  LH.store.locked(() => {
    const league = LH.league.load(), st = LH.league.state(), sd = LH.league.seasonDoc(), clk = LH.league.clock(league, now());
    for (let w = league.settings.schedule.startWeek || 1; w < (clk.current || 1); w++) LH.league.finalize(league, st, sd, clk, w, true);
    LH.store.put('season', sd);
  });
  // A few seasons of history, and some talk on the message board
  [[2025, 0, 4, 2], [2024, 6, 2, 9], [2023, 3, 6, 0], [2022, 9, 0, 3]].forEach(([y, a, b, c], i) => call('historySave', { t: T, season: { season: y, teams: 12,
    champion: [a, b, c].map(k => ({ team: TEAMS[k][0], manager: TEAMS[k][1].replace(/ (\w)\w*$/, ' $1.') })),
    points: [b, c, a].map((k, j) => ({ team: TEAMS[k][0], manager: TEAMS[k][1].replace(/ (\w)\w*$/, ' $1.'), points: 1820 - j * 41 - i * 17 })) } }));
  const login = (n) => tokens['t' + (n + 1)] || (tokens['t' + (n + 1)] = call('login', { login: 'user' + n, password: 'secret' + n + 'x' }).token);
  call('post', { t: login(3), text: 'Who else is starting a backup QB this week? Asking for a friend.' });
  const first = call('msgs', { t: T }).board[0].id;
  call('post', { t: T, reply: first, text: 'Not me. Good luck!' });
  call('post', { t: login(6), reply: first, text: 'Bold move. I respect it.' });
  call('post', { t: login(9), text: 'Reminder: the trade deadline is after week 11.' });
  call('post', { t: login(2), to: 't1', text: 'Any interest in my backup running back for your kicker?' });
  call('post', { t: T, to: 't3', text: 'Maybe. Which running back?' });
  LH.api.changed();
  return { s, LH, call, T, tokens, TEAMS };
};
module.exports.TEAMS = TEAMS;
