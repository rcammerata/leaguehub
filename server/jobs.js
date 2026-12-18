/*
 * Server, part 7: the job Google runs every 10 minutes. It's kept light (Google allows a free account 90 minutes of
 * scheduled work a day, shared by all its scripts): it rolls the week over, processes waivers when they're due,
 * settles trades, re-checks last week for stat corrections, sets automatic lineups, warns about starters who are out,
 * sends the weekly summary, runs the draft clock, (when it's on) copies an ESPN league for a trial run, and keeps
 * Insights' players' pages and Trending saved, ready to open.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, M = LH.moves, N = LH.notify;
  const J = LH.jobs = {};
  const prop = (k, v) => { const p = PropertiesService.getScriptProperties(); if (v === undefined) return p.getProperty('LH_JOB_' + k); p.setProperty('LH_JOB_' + k, String(v)); };

  J.install = () => {
    ScriptApp.getProjectTriggers().forEach(t => { if (t.getHandlerFunction() === 'lhTick') ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger('lhTick').timeBased().everyMinutes(10).create();
    if (LH.setup && LH.setup.startTab) LH.setup.startTab();
    return true;
  };

  J.tick = () => {
    const started = Date.now();
    const league = G.load();
    if (!league) return 'not set up';
    try { if (!PropertiesService.getScriptProperties().getProperty('LH_START_TAB')) LH.setup.startTab(); } catch (e) {}
    const done = [];
    // One time: leagues imported before ESPN's defense points were read get their scoring from ESPN again
    try {
      const P = PropertiesService.getScriptProperties();
      if (!P.getProperty('LH_FIX_DST') && league.espn && league.settings.data.espnLeagueId) { LH.espnImport.run(['settings']); P.setProperty('LH_FIX_DST', '1'); LH.api.changed(); done.push('scoring copied from ESPN again'); }
      // once: this season's draft rounds and keepers from ESPN (for next season's keeper costs)
      if (!P.getProperty('LH_DRAFT_INFO') && league.espn && league.settings.data.espnLeagueId) { const r = LH.espnImport.run(['draft']); P.setProperty('LH_DRAFT_INFO', '1'); if (r.done.indexOf('draft') > -1) done.push('draft rounds copied from ESPN'); }
    } catch (e) { done.push('scoring re-import error: ' + e.message); }
    let clk0 = null;
    const backup = !!(LH.backup && LH.backup.on());
    try {
      ST.locked(() => {
        const lg = G.load(), st = G.state(), sd = G.seasonDoc(), clk = clk0 = G.clock(lg, Date.now()), s = lg.settings;
        let dirty = false;
        const rolled = G.rollover(lg, st, sd, clk);
        if (rolled.length) { dirty = true; done.push(clk.current ? 'new week ' + clk.current : 'final scores for week ' + rolled.join(', ')); }
        if (G.recheck(lg, st, sd, clk)) { dirty = true; done.push('stat corrections'); }
        // (in Backup Mode the commissioner makes every move: no waivers, trades, or automatic lineups here)
        const swapCtx = () => G.ctx(lg, st, clk, 'waivers');
        // once the league's last game is over (or in the preseason), claims and trades still waiting don't go through
        const shut = G.closed(lg, st, sd, clk);
        if (shut) {
          let n = 0;
          (st.claims || []).forEach(c => { if (c.status === 'pending') { c.status = 'lost'; c.note = shut; c.doneAt = clk.now; n++; } });
          (st.swaps || []).forEach(w => { if (w.status === 'pending') { w.status = 'failed'; w.note = shut; n++; } });
          (st.trades || []).forEach(t => { if (t.status === 'waiting' || t.status === 'review' || t.status === 'offered') { t.status = 'failed'; t.note = shut; t.doneAt = clk.now; n++; } });
          if (n) { dirty = true; done.push('closed: ' + n + ' waiting moves'); }
        }
        if (!backup && ((st.claims || []).some(c => c.status === 'pending') || (st.swaps || []).some(w => w.status === 'pending' || (w.status === 'active' && clk.current > w.week && M.swapDue(s, w, swapCtx()))))) {
          const res = M.processWaivers(st, s, G.ctx(lg, st, clk, 'waivers'));
          if (res.length) { dirty = true; done.push('waivers: ' + res.length); N.waiverNews(lg, res); }
        }
        if (!backup && (st.trades || []).some(t => t.status === 'waiting' || (t.status === 'review' && t.reviewUntil && t.reviewUntil <= clk.now))) {
          const res = M.settleTrades(st, s, G.ctx(lg, st, clk, 'trades'));
          if (res.length) { dirty = true; done.push('trades: ' + res.length); res.forEach(t => N.tradeNews(lg, t, t.status)); }
        }
        if (!backup && Object.keys(st.auto || {}).some(k => st.auto[k]) && Date.now() - Number(prop('auto') || 0) > 30 * U.MIN) {
          prop('auto', Date.now());
          if (G.autoLineups(lg, st, clk)) { dirty = true; done.push('automatic lineups'); }
        }
        if (dirty) { ST.put('state', st); ST.put('season', sd); LH.api.changed(); }
        if (!backup) J.lineupWarnings(lg, st, clk);
        J.weekly(lg, st, sd, clk);
      });
    } catch (e) { done.push('error: ' + (e.message || e)); console.log('Tick failed: ' + (e.stack || e)); }
    try { if (ST.get('draft') && ST.get('draft').status === 'live') { LH.drafting.tick(); done.push('draft clock'); } } catch (e) { done.push('draft error: ' + e.message); }
    try { const n = LH.api.collectLogos(); if (n) done.push('team logos kept: ' + n); } catch (e) { done.push('logo error: ' + e.message); }
    try { const h = LH.extras.historyJob(clk0); if (h) done.push(h); } catch (e) { done.push('history error: ' + e.message); }
    try { if (LH.backup) { const b = LH.backup.sync(); if (b) done.push(b); } } catch (e) { done.push('backup error: ' + e.message); console.log('Backup Mode sync failed: ' + (e.stack || e)); }
    try { if (!backup && ((league.settings.data.mirror && (LH.PRODUCT || {}).espnTrial) || league.settings.league.mode === 'espn')) { const m = LH.mirror.run(false, clk0); if (m) done.push('mirror: ' + m); } } catch (e) { done.push('mirror error: ' + e.message); console.log('Mirror failed: ' + (e.stack || e)); }
    // Insights: players' pages and Trending, kept in the spreadsheet so they open right away (when this run still has time)
    // (Trending first: its new players' games feed the players' pages)
    try { if (LH.insights && Date.now() - started < 120000) { const t = LH.insights.keepTrending(); if (t) done.push(t); } } catch (e) { done.push('trending error: ' + e.message); }
    try { if (LH.insights && Date.now() - started < 150000) { const p = LH.insights.keepPlayers(); if (p) done.push(p); } } catch (e) { done.push('player pages error: ' + e.message); console.log('Player pages failed: ' + (e.stack || e)); }
    const secs = Math.round((Date.now() - started) / 100) / 10;
    prop('last', JSON.stringify({ at: started, secs, done }));
    return done.join(', ') || 'nothing to do';
  };

  // Before the day's games (Thursday 6 PM, Sunday 11 AM, Monday 6 PM Eastern): tell managers about starters who
  // are out or on a bye. Once per team per game day.
  J.lineupWarnings = (league, st, clk) => {
    const p = U.et(clk.now), slot = { 4: 18, 0: 11, 1: 18 }[p.dow];
    if (slot == null || p.h !== slot || !clk.current || S.bestBallWeek(league.settings, clk.current)) return;
    const key = 'warn_' + p.y + p.m + p.d;
    if (prop(key)) return;
    prop(key, '1');
    const ctx = G.ctx(league, st, clk, 'system'), rows = G.rows(league, st, clk, clk.current);
    league.teams.forEach(t => {
      const bad = (st.rosters[t.id] || []).filter(e => LH.lineup.isStarter(e.slot) && !ctx.locked(e.id)).map(e => G.row(league, clk, clk.current, e.id, rows))
        .filter(r => r.out || r.bye).map(r => r.n + (r.bye ? ' (bye)' : ' (' + ({ O: 'out', IR: 'on IR', SSPD: 'suspended' }[r.inj] || r.inj) + ')'));
      if (bad.length && !(st.auto || {})[t.id]) N.send(N.teamUsers(t.id), { kind: 'lineup', title: 'Check your lineup', body: 'You’re starting ' + bad.join(', ') + '.', path: '#team' });
    });
  };
  // The weekly summary, once the finished week is final (sent at the hold time if the league uses it)
  J.weekly = (league, st, sd, clk) => {
    const s = league.settings, w = (clk.current || 0) - 1, c = clk.cal[w];
    if (!c || !sd.final || !sd.final[w] || prop('weekly') === String(s.league.season * 100 + w)) return;
    const sendAt = s.display.holdLastWeek && c.hold ? c.hold : c.rollover + 6 * U.HOUR;
    if (clk.now < sendAt || clk.now > sendAt + 2 * U.DAY) return;
    prop('weekly', s.league.season * 100 + w);
    const res = sd.results[w] || {}, name = (id) => (league.teams.filter(t => t.id === id)[0] || {}).name;
    const games = LH.season.weekGames(s, w, sd.schedule || {}, null, G.standings(league, sd, w));
    const pts = (x) => U.pts(x, s.scoring.decimals);   // the league's decimal places, as everywhere in the app
    const lines = games.map(g => name(g.a) + ' ' + pts(res[g.a]) + ', ' + name(g.b) + ' ' + pts(res[g.b]));
    const top = Object.keys(res).sort((a, b) => res[b] - res[a])[0];
    const standings = G.standings(league, sd, w).map(r => r.rank + '. ' + name(r.id) + ' (' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ')');
    N.everyone(league, { kind: 'weekly', title: s.league.name + ': Week ' + w + ' results', path: '#home',
      body: 'Week ' + w + ' scores:\n' + lines.join('\n') + '\n\nTop score: ' + name(top) + ' with ' + pts(res[top]) + '.\n\nStandings:\n' + standings.join('\n') });
  };

  J.status = () => {
    let last = null; try { last = JSON.parse(prop('last') || 'null'); } catch (e) {}
    let quota = null; try { quota = MailApp.getRemainingDailyQuota(); } catch (e) {}
    const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'lhTick').length;
    return { last, emailsLeftToday: quota, scheduled: triggers > 0, version: LH.VERSION || '', codeFrom: PropertiesService.getScriptProperties().getProperty('LH_CODE_AT') || '' };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
