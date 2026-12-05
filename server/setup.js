/*
 * Server, part 10: creating the league the first time, and adding managers.
 * The spreadsheet's League menu (Loader.gs) makes a one-time setup code; the app opened with that code shows the
 * "Create your league" screen, so nobody else can claim the league first.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, A = LH.auth, G = LH.league;
  const fail = (msg) => { throw new Error(msg); };
  LH.setup = {};

  LH.setup.code = () => {
    const code = A.random().slice(0, 8).toUpperCase();
    PropertiesService.getScriptProperties().setProperty('LH_SETUP_CODE', JSON.stringify({ code, exp: Date.now() + 3 * U.DAY }));
    return code;
  };
  const codeOk = (code) => {
    let saved = null; try { saved = JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_SETUP_CODE') || 'null'); } catch (e) {}
    return !!saved && saved.exp > Date.now() && String(code || '').trim().toUpperCase() === saved.code;
  };

  // A new league from a preset, with the product's own defaults (League Hub or a league's own edition) on top
  LH.setup.create = (req) => ST.locked(() => {
    if (G.load()) fail('This league is already set up.');
    if (!codeOk(req.code)) fail('That setup code isn’t right or has expired. Make a new one from the spreadsheet’s League menu.');
    const n = U.clamp(Math.floor(Number(req.teams) || 10), 2, 20);
    const product = LH.PRODUCT || {};
    let settings = S.fromPreset(req.preset || 'standard', Object.assign({}, product.defaults || {}));
    settings = S.apply(settings, { 'league.name': String(req.leagueName || (product.defaults || {})['league.name'] || 'My League').trim().slice(0, 40), 'league.season': Number(req.season) || new Date().getFullYear() });
    if (req.mode === 'espn' || req.mode === 'standalone') settings = S.apply(settings, { 'league.mode': req.mode });
    if (req.appUrl) settings.data.appUrl = String(req.appUrl).slice(0, 300);
    const teams = Array.from({ length: n }, (_, i) => ({ id: 't' + (i + 1), name: 'Team ' + (i + 1), abbrev: 'T' + (i + 1), logo: null, division: '' }));
    const league = { settings, teams, divisions: [], created: Date.now(), product: product.id || '' };
    const doc = { users: {}, invites: {}, resets: {} };
    const { uid } = A.create(doc, { name: req.name, username: req.username, password: req.password, email: req.email, role: 'commish', teams: req.myTeam === false ? [] : ['t1'] });
    ST.put('league', league);
    ST.put('users', doc);
    const st = LH.moves.init({ week: null }, settings, teams);
    ST.put('state', st);
    ST.put('season', { schedule: LH.season.makeSchedule(settings, teams), results: {}, bench: {}, lineups: {}, final: {}, keepers: [], payments: [] });
    PropertiesService.getScriptProperties().deleteProperty('LH_SETUP_CODE');
    try { LH.jobs.install(); } catch (e) { console.log('Trigger not installed from the web: ' + e.message); }
    LH.api.changed();
    const s = A.startSession(uid);
    return { token: s.token, me: A.publicUser(A.who(s.token)) };
  });

  // A visible "Start Here" tab, so the spreadsheet doesn't look empty: what it is, and where the league is managed
  LH.setup.startTab = () => {
    try {
      const ss = ST.book(), league = G.load(), P = LH.PRODUCT || {};
      let sh = ss.getSheetByName('Start Here');
      if (!sh) { const first = ss.getSheetByName('Sheet1'); if (first && !first.getLastRow()) { try { first.setName('Start Here'); sh = first; } catch (e) {} } }
      if (!sh) sh = ss.insertSheet('Start Here', 0);
      const app = league ? String(league.settings.data.appUrl || P.appUrl || '') : '';
      const rows = league ? [[league.settings.league.name || P.name || 'Your league'],
        ['This spreadsheet runs your league. Everything (rules, teams, managers, and the draft) is managed in the app, not here.'],
        [app ? 'The app: ' + app : 'The app: click League, then Get the App Link, in the menu above.'],
        ['The League menu above has Get the App Link, Update Now, and Status.'],
        ['Your league is kept in hidden tabs whose names start with an underscore (_). Please don’t delete or rename them.'],
        ['If the app, Google, or ESPN ever has a problem, the Backup Mode tab lets you run the league from this spreadsheet (and keep the app or a public sheet going).']] :
        [[P.name || 'League'], ['Almost done: click League, then Set Up, in the menu above. Then click Create the League in the window that opens.'], [''], [''], [''], ['']];
      sh.getRange(1, 1, rows.length, 1).setValues(rows);
      try { sh.getRange(1, 1).setFontSize(18).setFontWeight('bold'); sh.setColumnWidth(1, 820); ss.setActiveSheet(sh); } catch (e) {}
      PropertiesService.getScriptProperties().setProperty('LH_START_TAB', '1');
    } catch (e) { console.log('Start Here tab: ' + e.message); }
  };

  const H = LH.api.HANDLERS;
  H.setupCheck = (req) => ({ ready: !!G.load(), codeOk: codeOk(req.code), product: (LH.PRODUCT || {}).id || '', presets: Object.keys(S.PRESETS).map(k => ({ id: k, label: S.PRESETS[k].label })) });
  H.setup = (req) => LH.setup.create(req);
  // The commissioner makes a login for someone (handy for people who'd rather not do it themselves)
  H.addUser = (req) => ST.locked(() => {
    const c = A.who(req.t); if (!c || c.role !== 'commish') fail('Only the commissioner can do that.');
    const league = G.load(), doc = A.doc();
    if (req.team && !league.teams.some(t => t.id === req.team)) fail('That team doesn’t exist.');
    const pw = req.password || ('go' + A.code());
    const { uid } = A.create(doc, { name: req.name, username: req.username, email: req.email, password: pw, role: 'manager', teams: req.team ? [req.team] : [] });
    if (!req.password) doc.users[uid].mustChange = true;
    ST.put('users', doc); LH.api.changed();
    return { uid, password: req.password ? '' : pw };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
