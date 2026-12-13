/*
 * Server, part 12: Backup Mode. If Google's script, ESPN, or the app ever has a problem, the commissioner runs the
 * league from tabs in the league's own spreadsheet: Scores (each team's points), Rosters (adds, drops, trades, and
 * lineups, by editing rows), and Waivers (the order). Standings and Public View add themselves up with formulas, so
 * they keep working even when this script can't run. The switches are checkboxes on the Backup Mode tab.
 *   Off: the 10-minute job keeps the tabs up to date with the league, so they're ready the moment they're needed
 *        (and puts back anything changed in them by mistake).
 *   On:  managers can't make moves in the app, and the app's own changes stop (waivers, trades, automatic lineups).
 *        Every 10 minutes (or right away from Commissioner Tools) what the commissioner changed in the tabs is saved
 *        to the league. Only what changed in the sheet is taken, so nothing the league had is lost, and what the
 *        commissioner enters wins and stays after Backup Mode is off: a score typed in stays that team's score for
 *        that week (clear the cell to go back to the app's own number).
 * The script may only open this one spreadsheet (Loader: @OnlyCurrentDoc), so it can't make or share a second one:
 * the public view is the Public View tab, which the commissioner publishes once (File, Share, Publish to web). Its
 * checkbox shows or hides what's on it.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, D = LH.data, W = LH.week, SE = LH.season, M = LH.moves;
  const B = LH.backup = {};
  const fail = (m) => { throw new Error(m); };
  const T = B.TABS = { home: 'Backup Mode', scores: 'Scores', standings: 'Standings', rosters: 'Rosters', waivers: 'Waivers', moves: 'Moves', pub: 'Public View' };
  const ORDER = ['home', 'scores', 'standings', 'rosters', 'waivers', 'moves', 'pub'];
  const LAYOUT = '1';         // bump when the tabs' layout changes, so they're drawn again
  const FIRST = 3;            // data starts on row 3 (row 1: what the tab is for, row 2: column names)
  const MAXROWS = 700;
  const P = () => PropertiesService.getScriptProperties();
  const q = (name) => "'" + String(name).replace(/'/g, "''") + "'";
  // The cells on the Backup Mode tab
  const CELL = { on: [4, 1], app: [6, 1], pub: [8, 1], link: [11, 2], fill: [13, 1], fillWeek: [14, 2], status: [17, 2], copied: [18, 2], saved: [19, 2], week: [21, 2], lastReg: [22, 2] };
  const A1 = (k) => String.fromCharCode(64 + CELL[k][1]) + CELL[k][0];
  const ABS = (k) => '$' + String.fromCharCode(64 + CELL[k][1]) + '$' + CELL[k][0];
  const HOME = q(T.home) + '!';

  const book = () => ST.book();
  const tab = (key) => book().getSheetByName(T[key]);
  const when = (ms) => U.when(ms, { date: true });

  // ---- The switches, read from the sheet (kept for a minute, since the app asks often)
  B.flags = (fresh) => {
    const c = CacheService.getScriptCache();
    if (!fresh) { try { const hit = c.get('LH_BK_FLAGS'); if (hit) return JSON.parse(hit); } catch (e) {} }
    let out = { on: false, app: true, pub: false, link: '', fill: false, fillWeek: 0 };
    try {
      const sh = tab('home');
      if (sh) {
        const v = sh.getRange(1, 1, 24, 2).getValues(), cell = (k) => v[CELL[k][0] - 1][CELL[k][1] - 1];
        const link = String(cell('link') || '').trim();
        out = { on: cell('on') === true, app: cell('app') === true, pub: cell('pub') === true, link: /^https:\/\/docs\.google\.com\/spreadsheets\//.test(link) ? link : '',
          fill: cell('fill') === true, fillWeek: Math.floor(Number(cell('fillWeek')) || 0) };
      }
    } catch (e) { console.log('Backup switches couldn’t be read: ' + e.message); }
    try { c.put('LH_BK_FLAGS', JSON.stringify(out), 60); } catch (e) {}
    return out;
  };
  // (a league that plays on ESPN doesn't need it: ESPN is its backup)
  const standalone = () => { const lg = G.load(); return !!lg && lg.settings.league.mode !== 'espn'; };
  B.on = () => standalone() && B.flags().on;
  // What everyone's app needs to know (the public link only when the public view is on)
  B.publicInfo = () => { if (!standalone()) return null; const f = B.flags(); return { on: f.on, app: f.app, url: f.pub ? f.link : '' }; };
  const setCell = (k, v) => { const sh = tab('home'); if (sh) sh.getRange(CELL[k][0], CELL[k][1]).setValue(v); };
  const status = (text) => { try { setCell('status', text); } catch (e) {} };

  // ---- Names: teams, lineup spots, positions, and players (as the sheet shows them)
  const names = (league) => {
    const s = league.settings, byName = {}, spots = [], spotKey = {};
    league.teams.forEach(t => { byName[String(t.name).trim().toLowerCase()] = t.id; });
    S.SLOTS.forEach(sl => {
      if (!sl.bench && !sl.ir && !(s.roster.slots[sl.key] > 0)) return;
      const label = sl.bench ? 'Bench' : S.slotLabel(s, sl.key);
      spots.push(label); spotKey[label.toLowerCase()] = sl.key; spotKey[sl.key.toLowerCase()] = sl.key;
    });
    spotKey.bn = 'BN'; spotKey['d/st'] = spotKey.def = spotKey.dst = 'DST';
    return { team: (n) => byName[String(n || '').trim().toLowerCase()] || '', teamName: (id) => (league.teams.filter(t => t.id === id)[0] || {}).name || '',
      spots, spot: (label) => spotKey[String(label || '').trim().toLowerCase()] || '', spotLabel: (key) => key === 'BN' ? 'Bench' : S.slotLabel(s, key) };
  };
  const norm = (n) => String(n || '').toLowerCase().replace(/d\/st$/, '').replace(/[.'’`]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // Finds a player by ESPN id, or by name (and position and NFL team, when given)
  B.finder = (season) => {
    const uni = D.universe(season).p, idx = {};
    Object.keys(uni).forEach(id => { const k = norm(uni[id][0]); (idx[k] = idx[k] || []).push(Number(id)); if (uni[id][1] === 'DST') { const t = uni[id][2].toLowerCase(); (idx[t] = idx[t] || []).push(Number(id)); } });
    return (id, name, pos, tm) => {
      if (id && uni[id]) return Number(id);
      let list = idx[norm(name)] || [];
      const P2 = String(pos || '').toUpperCase().replace('D/ST', 'DST').replace('DEF', 'DST'), TM = String(tm || '').toUpperCase();
      if (P2 === 'DST' && TM && !list.length) list = idx[TM.toLowerCase()] || [];
      if (P2) { const f = list.filter(x => uni[x][1] === P2); if (f.length) list = f; }
      if (TM && list.length > 1) { const f = list.filter(x => uni[x][2] === TM); if (f.length) list = f; }
      list = list.slice().sort((a, b) => (uni[b][3] || 0) - (uni[a][3] || 0));
      return list[0] || (id && Number(id)) || 0;
    };
  };

  // ---- The tabs: made the first time (and when their layout or the teams change), with a short note on each
  const note = (on, off) => '=IF(' + HOME + ABS('on') + ', "' + on + '", "' + off + '")';
  const dv = () => SpreadsheetApp.newDataValidation();
  B.ensure = (league) => {
    const ss = book(), s = league.settings, n = league.teams.length, nm = names(league);
    const sig = LAYOUT + '|' + league.teams.map(t => t.name).join('|') + '|' + nm.spots.join(',') + '|' + s.scoring.decimals + '|' + s.league.name;
    const all = ORDER.every(k => tab(k));
    if (all && P().getProperty('LH_BK_LAYOUT') === sig) return false;
    // each tab in its place, after Start Here
    let at = ss.getSheetByName('Start Here') ? 1 : 0;
    ORDER.forEach(k => { if (!tab(k)) ss.insertSheet(T[k], at); at++; });
    const teamList = league.teams.map(t => t.name), dec = s.scoring.decimals === 2 ? '0.00' : '0.0';
    const head = (sh, cols, widths) => {
      sh.getRange(2, 1, 1, cols.length).setValues([cols]).setFontWeight('bold').setBackground('#eef1f4');
      sh.setFrozenRows(2); (widths || []).forEach((w, i) => sh.setColumnWidth(i + 1, w));
      sh.getRange(1, 1).setFontColor('#5b6672').setFontStyle('italic');
    };
    // Backup Mode: the switches
    const h = tab('home'), was = (k) => { try { return h.getRange(CELL[k][0], CELL[k][1]).getValue(); } catch (e) { return ''; } };
    const keep = { on: was('on') === true, app: P().getProperty('LH_BK_LAYOUT') ? was('app') === true : true, pub: was('pub') === true, link: was('link') || '', fill: was('fill') === true, fillWeek: was('fillWeek') || '' };
    const homeRows = [
      ['Backup Mode', ''],
      ['If the app, Google’s script, or ESPN ever has a problem, run the league from this spreadsheet. What you enter here counts, and it stays when you turn Backup Mode off.', ''],
      ['', ''],
      [keep.on, 'Backup Mode'],
      ['', 'You run the league from the Scores, Rosters, and Waivers tabs. Managers can’t make moves in the app, and the app’s own changes stop (waivers, trades, and automatic lineups) until you turn it off.'],
      [keep.app, 'Keep the app running'],
      ['', 'Everyone can still use the app, and it shows what you enter here. Off: the app shows a note (with the public sheet link, when it’s on) instead.'],
      [keep.pub, 'Public sheet'],
      ['', 'The Public View tab shows standings, scores, and rosters, nothing private. To share it: File, then Share, then Publish to web. Pick Public View, click Publish, and paste the link below.'],
      ['', 'Public sheet link (paste it here):'],
      ['', keep.link],
      ['', ''],
      [keep.fill, 'Fill in a week’s points from ESPN'],
      ['Week', keep.fillWeek],
      ['', 'Check the box and within 10 minutes the Scores tab gets that week’s points, from each team’s lineup (if ESPN isn’t answering, from Sleeper). Change any number after if you need to.'],
      ['', ''],
      ['Status', ''],
      ['', ''],
      ['', ''],
      ['', ''],
      ['This week', ''],
      ['Last regular season week', ''],
      ['', 'If the app isn’t running, change This week each week (the Public View tab uses it).'],
      ['', ''],
      ['The tabs', ''],
      ['', 'Scores: each team’s points, week by week. Type them in, or fill a week in above.'],
      ['', 'Standings: adds itself up from Scores (the regular season). Ties go to total points.'],
      ['', 'Rosters: one row per player. To trade, change the team. To pick someone up, add a row. To drop, delete the row. To set a lineup, change Spot.'],
      ['', 'Waivers: the waiver order (the top team goes first).'],
      ['', 'Moves: every add, drop, and trade.'],
      ['', 'Public View: what everyone sees once you publish it.']];
    const st0 = was('status'), copied0 = was('copied'), saved0 = was('saved');
    h.getRange(1, 1, homeRows.length, 2).setValues(homeRows);
    if (st0) h.getRange(CELL.status[0], CELL.status[1]).setValue(st0);
    if (copied0) h.getRange(CELL.copied[0], CELL.copied[1]).setValue(copied0);
    if (saved0) h.getRange(CELL.saved[0], CELL.saved[1]).setValue(saved0);
    h.setColumnWidth(1, 170); h.setColumnWidth(2, 720);
    h.getRange(1, 1).setFontSize(18).setFontWeight('bold');
    h.getRange(2, 1, 1, 2).merge().setWrap(true);
    [4, 6, 8, 13, 17, 21, 22, 25].forEach(r => h.getRange(r, r === 21 || r === 22 || r === 17 || r === 25 ? 1 : 2).setFontWeight('bold'));
    [5, 7, 9, 15, 23, 26, 27, 28, 29, 30, 31].forEach(r => h.getRange(r, 2).setWrap(true).setFontColor('#5b6672'));
    ['on', 'app', 'pub', 'fill'].forEach(k => h.getRange(CELL[k][0], CELL[k][1]).setDataValidation(dv().requireCheckbox().build()));
    ['fillWeek', 'week', 'lastReg'].forEach(k => h.getRange(CELL[k][0], CELL[k][1]).setDataValidation(dv().requireNumberBetween(1, 18).setAllowInvalid(false).build()).setHorizontalAlignment('left'));
    h.getRange(CELL.link[0], CELL.link[1]).setBackground('#fff8e1');
    // Scores
    const sc = tab('scores');
    sc.getRange(1, 1).setValue(note('Backup Mode is on: type each team’s points. A blank keeps the app’s own number.', 'Backup Mode is off: the app keeps this tab up to date.'));
    head(sc, ['Week', 'Team', 'Points', 'Team', 'Points', 'Note'], [70, 230, 90, 230, 90, 160]);
    sc.getRange(FIRST, 1, MAXROWS, 1).setDataValidation(dv().requireNumberBetween(1, 18).build());
    [2, 4].forEach(c => sc.getRange(FIRST, c, MAXROWS, 1).setDataValidation(dv().requireValueInList(teamList, true).setAllowInvalid(false).build()));
    [3, 5].forEach(c => sc.getRange(FIRST, c, MAXROWS, 1).setNumberFormat(dec).setDataValidation(dv().requireNumberBetween(-100, 500).build()));
    // Standings: formulas only, so it adds up even when the script can't run
    const sd2 = tab('standings'), R = (c) => 'Scores!$' + c + '$' + FIRST + ':$' + c + '$' + MAXROWS, reg = '(' + R('A') + '<=' + HOME + ABS('lastReg') + ')', both = '(' + R('C') + '<>"")*(' + R('E') + '<>"")';
    sd2.clear();
    sd2.getRange(1, 1).setValue('=IF(' + HOME + ABS('lastReg') + '="", "Adds itself up from the Scores tab.", "Adds itself up from the Scores tab, weeks 1 through "&' + HOME + ABS('lastReg') + '&". Ties go to total points.")');
    head(sd2, ['Rank', 'Team', 'W', 'L', 'T', 'Points For', 'Points Against'], [60, 230, 50, 50, 50, 110, 130]);
    const last = FIRST + n - 1, rows = [];
    league.teams.forEach((t, i) => {
      const r = FIRST + i, me = '$J' + r;
      const side = (mine, theirs, cmp) => 'SUMPRODUCT(' + reg + '*(' + R(mine) + '=' + me + ')*' + both + '*(' + R(mine === 'B' ? 'C' : 'E') + cmp + R(mine === 'B' ? 'E' : 'C') + '))';
      rows.push([t.name,
        '=' + side('B', 'D', '>') + '+' + side('D', 'B', '>'),
        '=' + side('B', 'D', '<') + '+' + side('D', 'B', '<'),
        '=' + side('B', 'D', '=') + '+' + side('D', 'B', '='),
        '=SUMIFS(' + R('C') + ',' + R('B') + ',' + me + ',' + R('A') + ',"<="&' + HOME + ABS('lastReg') + ')+SUMIFS(' + R('E') + ',' + R('D') + ',' + me + ',' + R('A') + ',"<="&' + HOME + ABS('lastReg') + ')',
        '=SUMIFS(' + R('E') + ',' + R('B') + ',' + me + ',' + R('A') + ',"<="&' + HOME + ABS('lastReg') + ')+SUMIFS(' + R('C') + ',' + R('D') + ',' + me + ',' + R('A') + ',"<="&' + HOME + ABS('lastReg') + ')']);
    });
    sd2.getRange(2, 10, 1, 6).setValues([['Team', 'W', 'L', 'T', 'For', 'Against']]).setFontColor('#9aa4ae');
    sd2.getRange(FIRST, 10, n, 6).setValues(rows).setFontColor('#9aa4ae');
    sd2.getRange(FIRST, 1).setValue('=ARRAYFORMULA(IF(LEN(B' + FIRST + ':B' + last + '), ROW(B' + FIRST + ':B' + last + ')-' + (FIRST - 1) + ', ""))');
    sd2.getRange(FIRST, 2).setValue('=SORT(J' + FIRST + ':O' + last + ', ARRAYFORMULA(K' + FIRST + ':K' + last + '+M' + FIRST + ':M' + last + '/2), FALSE, N' + FIRST + ':N' + last + ', FALSE)');
    sd2.getRange(FIRST, 6, n, 2).setNumberFormat(dec);
    sd2.getRange(1, 9).setValue('Behind the scenes:');
    try { sd2.hideColumns(9, 7); } catch (e) {}
    // Rosters
    const ro = tab('rosters');
    ro.getRange(1, 1).setValue(note('Backup Mode is on: to trade, change the team. To pick someone up, add a row (the Player ID fills in). To drop, delete the row. To set a lineup, change Spot.', 'Backup Mode is off: the app keeps this tab up to date.'));
    head(ro, ['Team', 'Spot', 'Player', 'Position', 'NFL Team', 'Player ID'], [230, 90, 230, 90, 90, 110]);
    ro.getRange(FIRST, 1, MAXROWS, 1).setDataValidation(dv().requireValueInList(teamList, true).setAllowInvalid(false).build());
    ro.getRange(FIRST, 2, MAXROWS, 1).setDataValidation(dv().requireValueInList(nm.spots, true).setAllowInvalid(false).build());
    ro.getRange(FIRST, 6, MAXROWS, 1).setFontColor('#9aa4ae');
    // Waivers
    const wv = tab('waivers');
    wv.getRange(1, 1).setValue(note('Backup Mode is on: change the order here. Claims made in the app before are on the right.', 'Backup Mode is off: the app keeps this tab up to date.'));
    head(wv, ['Order', 'Team', s.waivers.type === 'faab' ? 'Budget Left' : ''], [70, 230, 110]);
    wv.getRange(FIRST, 2, MAXROWS, 1).setDataValidation(dv().requireValueInList(teamList, true).setAllowInvalid(false).build());
    wv.getRange(2, 5, 1, 4).setValues([['Claims Waiting in the App', 'Add', 'Drop', 'Their Order']]).setFontWeight('bold').setBackground('#eef1f4');
    [5, 6, 7, 8].forEach(c => wv.setColumnWidth(c, c === 8 ? 100 : 210));
    // Moves
    const mv = tab('moves');
    mv.getRange(1, 1).setValue('Every add, drop, and trade, newest first. The app fills this in.');
    head(mv, ['When', 'Team', 'Move'], [170, 230, 560]);
    mv.getRange(FIRST, 1, MAXROWS, 1).setNumberFormat('@');
    // Public View: formulas, and only when its checkbox is on
    const pv = tab('pub'), on = HOME + ABS('pub'), wk = HOME + ABS('week');
    pv.clear();
    const r1 = 5 + n + 2, r2 = r1 + Math.ceil(n / 2) + 4;
    pv.getRange(1, 1).setValue('=IF(' + on + ', "' + String(s.league.name).replace(/"/g, '""') + '", "The public view is off.")');
    pv.getRange(2, 1).setValue('=IF(' + on + ', IF(' + wk + '="", "Standings, scores, and rosters.", "Week "&' + wk + '&". Standings, scores, and rosters."), "")');
    pv.getRange(4, 1).setValue('=IF(' + on + ', "Standings", "")');
    pv.getRange(5, 1).setValue('=ARRAYFORMULA(IF(' + on + ', Standings!A2:G' + last + ', ""))');
    pv.getRange(r1, 1).setValue('=IF(' + on + ', IF(' + wk + '="", "Scores", "Week "&' + wk + '&" Scores"), "")');
    // (each part lines up with the others: team names always in a wide column)
    pv.getRange(r1 + 1, 1).setValue('=IF(' + on + ', IFERROR(QUERY(Scores!A2:E' + MAXROWS + ', "select A, B, C, D, E where A = "&' + wk + ', 1), "No games that week."), "")');
    pv.getRange(r2, 1).setValue('=IF(' + on + ', "Rosters", "")');
    pv.getRange(r2 + 1, 2).setValue('=ARRAYFORMULA(IF(' + on + ', Rosters!A2:E' + MAXROWS + ', ""))');
    pv.getRange(1, 1).setFontSize(18).setFontWeight('bold');
    [4, r1, r2].forEach(r => pv.getRange(r, 1).setFontSize(13).setFontWeight('bold'));
    [5, r1 + 1, r2 + 1].forEach(r => pv.getRange(r, 1, 1, 7).setFontWeight('bold'));
    [60, 220, 80, 190, 80, 100, 120].forEach((w, i) => pv.setColumnWidth(i + 1, w));
    // the tabs the app fills in (and the formulas) warn before anyone types over them
    ['standings', 'moves', 'pub'].forEach(k => { try { const sh = tab(k); if (sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).length) return; const pr = sh.protect(); pr.setDescription('Filled in by the app or by formulas'); pr.setWarningOnly(true); } catch (e) {} });
    P().setProperty('LH_BK_LAYOUT', sig);
    return true;
  };

  // ---- What the tabs should say, from the league
  const fmtMove = (league, t, info) => {
    const nm = (id) => { const p = info(id); return p ? APPname(p) : 'Player ' + id; };
    const adds = (t.adds || []).map(nm), drops = (t.drops || []).map(nm);
    const other = t.other ? (league.teams.filter(x => x.id === t.other)[0] || {}).name : '';
    const what = t.type === 'trade' ? 'Traded with ' + other + ': got ' + (adds.join(', ') || 'nothing') + (drops.length ? ', gave ' + drops.join(', ') : '')
      : [adds.length ? 'Added ' + adds.join(', ') : '', drops.length ? 'Dropped ' + drops.join(', ') : ''].filter(Boolean).join('. ');
    return what + (t.note ? ' (' + t.note + ')' : '');
  };
  const APPname = (p) => p.n + (p.pos ? ' (' + (p.pos === 'DST' ? 'D/ST' : p.pos) + (p.tm && p.tm !== 'FA' ? ', ' + p.tm : '') + ')' : '');
  B.content = (league, st, sd, clk) => {
    const s = league.settings, nm = names(league), uni = D.universe(s.league.season).p;
    const info = (id) => { const u = uni[id]; return u ? { n: u[0], pos: u[1], tm: u[2] } : null; };
    // Scores: every regular season game, and playoff games once the teams are known
    const standings = G.standings(league, sd, (clk.current || 99) - 1), bracket = G.bracket(league, sd, standings);
    const scores = [], last = (sd.final || {})[s.playoffs.startWeek - 1] ? S.lastWeek(s) : s.playoffs.startWeek - 1;
    for (let w = s.schedule.startWeek; w <= last; w++) {
      const games = SE.weekGames(s, w, sd.schedule || {}, w >= s.playoffs.startWeek ? bracket : null, G.standings(league, sd, w - 1));
      // a finished week's points, and any the commissioner typed in (those show even before the week is over)
      const fin = !!(sd.final || {})[w], res = (sd.results || {})[w] || {}, man = (sd.manual || {})[w] || {};
      const pts = (t) => man[t] != null ? U.num(man[t]) : fin && res[t] != null ? U.num(res[t]) : '';
      games.forEach(g => scores.push([w, nm.teamName(g.a), pts(g.a), nm.teamName(g.b), pts(g.b),
        g.kind === 'regular' ? '' : g.kind === 'consolation' ? 'Consolation' : (g.round || 'Playoffs')]));
    }
    // Rosters: each team's lineup in order, then the bench and IR
    const rosters = [];
    league.teams.forEach(t => {
      const list = (st.rosters[t.id] || []).slice(), rank = (e) => { const i = S.SLOTS.map(x => x.key).indexOf(e.slot); return i < 0 ? 99 : i; };
      list.sort((a, b) => rank(a) - rank(b));
      list.forEach(e => { const p = info(e.id) || {}; rosters.push([t.name, nm.spotLabel(e.slot), p.n || 'Player ' + e.id, p.pos ? S.posLabel(s, p.pos) : '', p.tm || '', Number(e.id)]); });
    });
    const order = (st.order || []).map((id, i) => s.waivers.type === 'faab' ? [i + 1, nm.teamName(id), U.num((st.faab || {})[id])] : [i + 1, nm.teamName(id), '']);
    const claims = (st.claims || []).filter(c => c.status === 'pending').sort((a, b) => (a.team > b.team ? 1 : a.team < b.team ? -1 : a.rank - b.rank))
      .map(c => [nm.teamName(c.team), c.add ? APPname(info(c.add) || { n: 'Player ' + c.add }) : '', c.drop ? APPname(info(c.drop) || { n: 'Player ' + c.drop }) : '', c.rank || '']);
    const moves = (st.tx || []).filter(t => !t.undone && !t.mirror).slice(-300).reverse().map(t => [when(t.at), nm.teamName(t.team), fmtMove(league, t, info)]);
    return { scores, rosters, order, claims, moves, week: clk.current || '', lastReg: s.playoffs.startWeek - 1 };
  };
  // the parts the 3-way merge compares, from the tabs' rows
  const snap = (league, c) => {
    const nm = names(league), out = { scores: {}, roster: {}, order: [] };
    c.scores.forEach(r => { [[r[1], r[2]], [r[3], r[4]]].forEach(x => { const t = nm.team(x[0]); if (t && r[0]) out.scores[r[0] + '|' + t] = x[1] === '' || x[1] == null ? null : U.num(x[1]); }); });
    c.rosters.forEach(r => { const t = nm.team(r[0]); if (t && r[5]) out.roster[Number(r[5])] = t + '|' + (nm.spot(r[1]) || 'BN'); });
    c.order.forEach(r => { const t = nm.team(r[1]); if (t) out.order.push(t); });
    return out;
  };

  // ---- Reading and writing the tabs
  const rowsOf = (key, cols) => {
    const sh = tab(key); if (!sh) return [];
    const n = Math.max(0, sh.getLastRow() - FIRST + 1);
    return n ? sh.getRange(FIRST, 1, n, cols).getValues().filter(r => r.some(v => v !== '' && v != null)) : [];
  };
  const put = (key, rows, cols, keepRows) => {
    const sh = tab(key), n = Math.max(0, sh.getLastRow() - FIRST + 1);
    if (n) sh.getRange(FIRST, 1, Math.max(n, keepRows || 0), cols).clearContent();
    if (rows.length) sh.getRange(FIRST, 1, rows.length, cols).setValues(rows);
  };
  const same = (a, b) => JSON.stringify(a.map(r => r.map(v => (v === null ? '' : v)))) === JSON.stringify(b);

  // Off: the tabs match the league (only what differs is written)
  B.write = (league, st, sd, clk, why) => {
    B.ensure(league);
    const c = B.content(league, st, sd, clk);
    let wrote = 0;
    const sync = (key, rows, cols) => { if (!same(rowsOf(key, cols), rows)) { put(key, rows, cols); wrote++; } };
    sync('scores', c.scores, 6); sync('rosters', c.rosters, 6); sync('waivers', c.order, 3); sync('moves', c.moves, 3);
    const wv = tab('waivers'), n = Math.max(0, wv.getLastRow() - FIRST + 1);
    const claimsNow = n ? wv.getRange(FIRST, 5, n, 4).getValues().filter(r => r.some(v => v !== '')) : [];
    if (!same(claimsNow, c.claims)) { if (n) wv.getRange(FIRST, 5, n, 4).clearContent(); if (c.claims.length) wv.getRange(FIRST, 5, c.claims.length, 4).setValues(c.claims); wrote++; }
    setCell('week', c.week); setCell('lastReg', c.lastReg);
    ST.put('backup', Object.assign(snap(league, c), { at: Date.now() }));
    if (wrote || why) { setCell('copied', 'Copied from the app: ' + when(Date.now()) + '.'); status(why || 'Backup Mode is off. These tabs are up to date with the app.'); }
    return wrote;
  };

  // On: what the commissioner changed in the tabs is saved to the league (a 3-way merge: the sheet against the last
  // copy, so only real changes count, and they win over the league's own)
  B.read = (league, st, sd, clk) => {
    B.ensure(league);
    const s = league.settings, nm = names(league), find = B.finder(s.league.season), was = ST.get('backup') || { scores: {}, roster: {}, order: [] };
    const errs = [], fixes = [];
    // the sheet as it is
    const sheet = { scores: {}, roster: {}, order: [] };
    rowsOf('scores', 6).forEach((r, i) => {
      const w = Math.floor(Number(r[0]) || 0); if (!w) return;
      [[r[1], r[2]], [r[3], r[4]]].forEach(x => {
        const t = nm.team(x[0]); if (!t) { if (String(x[0]).trim()) errs.push('Scores row ' + (FIRST + i) + ': no team named “' + x[0] + '”'); return; }
        const v = x[1] === '' || x[1] == null ? null : Number(x[1]);
        if (v != null && !isFinite(v)) { errs.push('Scores row ' + (FIRST + i) + ': “' + x[1] + '” isn’t a number'); return; }
        sheet.scores[w + '|' + t] = v == null ? null : U.round(v, 2);
      });
    });
    const seen = {};
    rowsOf('rosters', 6).forEach((r, i) => {
      const row = FIRST + i, t = nm.team(r[0]);
      if (!t) { errs.push('Rosters row ' + row + ': no team named “' + r[0] + '”'); return; }
      const id = find(Number(r[5]) || 0, r[2], r[3], r[4]);
      if (!id) { errs.push('Rosters row ' + row + ': no NFL player named “' + r[2] + '”'); return; }
      if (seen[id]) { errs.push('Rosters row ' + row + ': ' + r[2] + ' is on two teams (row ' + seen[id] + ' too)'); return; }
      seen[id] = row;
      sheet.roster[id] = t + '|' + (nm.spot(r[1]) || 'BN');
      if (Number(r[5]) !== id) fixes.push([row, id]);
    });
    rowsOf('waivers', 2).forEach(r => { const t = nm.team(r[1]); if (t && sheet.order.indexOf(t) < 0) sheet.order.push(t); });
    if (errs.length) { status('Couldn’t save yet: ' + errs.slice(0, 3).join('; ') + (errs.length > 3 ? ' (and ' + (errs.length - 3) + ' more)' : '') + '. Fix it and it saves within 10 minutes.'); return { errors: errs }; }

    // scores: a changed cell is the commissioner's number (a blank: back to the app's own)
    const changed = { scores: 0, players: 0, order: false }, weeks = {};
    sd.manual = sd.manual || {};
    Object.keys(Object.assign({}, was.scores, sheet.scores)).forEach(k => {
      const a = was.scores[k] === undefined ? null : was.scores[k], b = sheet.scores[k] === undefined ? null : sheet.scores[k];
      if (a === b) return;
      const w = Number(k.split('|')[0]), t = k.split('|')[1];
      if (b == null) { if (sd.manual[w]) delete sd.manual[w][t]; } else (sd.manual[w] = sd.manual[w] || {})[t] = b;
      if (sd.manual[w] && !Object.keys(sd.manual[w]).length) delete sd.manual[w];
      weeks[w] = 1; changed.scores++;
    });
    Object.keys(weeks).forEach(w => {
      if (!(sd.final || {})[w]) return;
      try { G.finalize(league, st, sd, clk, Number(w), false); }
      catch (e) { const man = sd.manual[w] || {}; Object.keys(man).forEach(t => { sd.results[w][t] = man[t]; }); }
    });

    // rosters: a player the commissioner moved (or added, dropped, or put in another spot) goes where the sheet says;
    // everyone else stays where the league has him
    const cur = {};
    Object.keys(st.rosters).forEach(t => (st.rosters[t] || []).forEach(e => { cur[Number(e.id)] = t + '|' + e.slot; }));
    const result = Object.assign({}, cur);
    Object.keys(Object.assign({}, was.roster, sheet.roster)).forEach(id => {
      const a = was.roster[id], b = sheet.roster[id];
      if (a === b) return;
      if (b) result[id] = b; else delete result[id];
    });
    const next = {}, entry = {};
    Object.keys(st.rosters).forEach(t => (st.rosters[t] || []).forEach(e => { entry[Number(e.id)] = e; }));
    league.teams.forEach(t => { next[t.id] = []; });
    Object.keys(result).forEach(id => { const p = result[id].split('|'); if (!next[p[0]]) return; next[p[0]].push(Object.assign({}, entry[id] || { id: Number(id), at: clk.now, how: 'backup' }, { id: Number(id), slot: p[1] })); });
    // the moves, for Activity, the money page, and waivers: adds, drops, and trades (by pairs of teams)
    const team = (id, map) => (map[id] || '').split('|')[0];
    const moved = {};
    Object.keys(Object.assign({}, cur, result)).forEach(id => { const a = team(id, cur), b = team(id, result); if (a !== b) moved[id] = [a, b]; });
    if (Object.keys(moved).length) {
      const per = {}, trades = {};
      const add = (t, k, id) => { const x = per[t] = per[t] || { adds: [], drops: [] }; x[k].push(Number(id)); };
      Object.keys(moved).forEach(id => {
        const a = moved[id][0], b = moved[id][1];
        if (a && b) { const key = [a, b].sort().join('|'); (trades[key] = trades[key] || []).push(id); }
        else if (b) add(b, 'adds', id); else add(a, 'drops', id);
      });
      const tx = (t) => Object.assign({ id: U.id('x'), at: clk.now, week: clk.current, by: 'backup', fee: 0, note: 'Backup Mode' }, t);
      Object.keys(trades).forEach(key => {
        const pair = key.split('|'), ids = trades[key];
        const getsA = ids.filter(id => moved[id][1] === pair[0]).map(Number), getsB = ids.filter(id => moved[id][1] === pair[1]).map(Number);
        st.tx.push(tx({ type: 'trade', team: pair[0], other: pair[1], adds: getsA, drops: getsB }), tx({ type: 'trade', team: pair[1], other: pair[0], adds: getsB, drops: getsA, mirror: true }));
      });
      Object.keys(per).forEach(t => {
        const x = per[t];
        st.tx.push(tx({ type: x.adds.length ? 'add' : 'drop', team: t, adds: x.adds, drops: x.drops }));
        // a dropped player goes on waivers, the league's usual way; an added one comes off them
        x.drops.forEach(id => { if (s.waivers.days > 0) st.waivers[id] = { until: M.nextRun(s, clk.now + s.waivers.days * U.DAY), from: t, at: clk.now }; });
        x.adds.forEach(id => { delete st.waivers[id]; });
      });
      changed.players = Object.keys(moved).length;
    }
    const slots = Object.keys(result).filter(id => cur[id] && cur[id] !== result[id] && team(id, cur) === team(id, result)).length;
    st.rosters = next;
    // waiver order
    if (JSON.stringify(sheet.order) !== JSON.stringify(was.order) && sheet.order.length) {
      const all = sheet.order.concat(league.teams.map(t => t.id).filter(t => sheet.order.indexOf(t) < 0));
      if (JSON.stringify(all) !== JSON.stringify(st.order)) { st.order = all; changed.order = true; }
    }
    // the player IDs found by name go into the sheet; if the league had moved on where the sheet wasn't changed (a move
    // made in the app just before Backup Mode went on), those tabs are drawn again from the league
    if (fixes.length) { const ro = tab('rosters'); fixes.forEach(f => { const u = (D.universe(s.league.season).p || {})[f[1]] || []; ro.getRange(f[0], 4, 1, 3).setValues([[u[1] ? S.posLabel(s, u[1]) : '', u[2] || '', f[1]]]); }); }
    const stale = { roster: JSON.stringify(sheet.roster) !== JSON.stringify(result), order: JSON.stringify(sheet.order) !== JSON.stringify(st.order) };
    if (stale.roster || stale.order) {
      const c = B.content(league, st, sd, clk), now = snap(league, c);
      if (stale.roster) { put('rosters', c.rosters, 6); sheet.roster = now.roster; }
      if (stale.order) { put('waivers', c.order, 3); sheet.order = now.order; }
    }
    ST.put('backup', Object.assign(sheet, { at: Date.now() }));
    const parts = [changed.scores ? U.plural(changed.scores, 'score') : '', changed.players ? U.plural(changed.players, 'player') + ' moved' : '', slots ? U.plural(slots, 'lineup change') : '', changed.order ? 'the waiver order' : ''].filter(Boolean);
    setCell('saved', 'Saved to the league: ' + when(Date.now()) + '.');
    status('Backup Mode is on. ' + (parts.length ? 'Saved: ' + parts.join(', ') + '.' : 'Nothing new to save.') + ' Changes here are saved every 10 minutes.');
    return { changed: !!(changed.scores || changed.players || slots || changed.order), parts };
  };

  // ---- A week's points into the Scores tab: from ESPN (the app's own numbers), or from Sleeper if ESPN won't answer
  B.points = (league, st, sd, clk, week, from) => {
    const s = league.settings, lineup = (t) => ((sd.lineups || {})[week] || {})[t] || st.rosters[t] || [];
    if (from !== 'sleeper') {
      try {
        const sc = G.scores(league, st, Object.assign({}, clk, { current: Math.max(clk.current || week, week) }), week, sd, true), out = {};
        league.teams.forEach(t => { out[t.id] = sc[t.id].actual; });
        if (league.teams.some(t => out[t.id])) return { from: 'ESPN', pts: out };
      } catch (e) { console.log('Backup fill from ESPN: ' + e.message); }
    }
    const rows = D.sleeperWeek(s.league.season, week), out = {};
    league.teams.forEach(t => {
      const sc = W.teamScore(s, week, lineup(t.id), (id) => { const r = rows[id]; const u = (D.universe(s.league.season).p || {})[id] || []; return { pos: u[1] || '', a: r ? LH.scoring.points(r, s.scoring) : 0, p: 0, r: 0, started: true }; });
      out[t.id] = sc.actual;
    });
    return { from: 'Sleeper', pts: out };
  };
  B.fill = (week, from) => ST.locked(() => {
    const league = G.load(), st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now()), nm = names(league);
    week = Math.floor(Number(week) || 0);
    if (week < league.settings.schedule.startWeek || week > S.lastWeek(league.settings)) fail('Pick a week from ' + league.settings.schedule.startWeek + ' to ' + S.lastWeek(league.settings) + '.');
    B.ensure(league);
    const got = B.points(league, st, sd, clk, week, from), sh = tab('scores'), n = Math.max(0, sh.getLastRow() - FIRST + 1);
    const vals = n ? sh.getRange(FIRST, 1, n, 5).getValues() : [], snapNow = ST.get('backup') || { scores: {} };
    let filled = 0;
    vals.forEach((r, i) => {
      if (Number(r[0]) !== week) return;
      const a = nm.team(r[1]), b = nm.team(r[3]);
      if (a && got.pts[a] != null) { r[2] = got.pts[a]; filled++; if (got.from === 'ESPN') snapNow.scores[week + '|' + a] = got.pts[a]; }
      if (b && got.pts[b] != null) { r[4] = got.pts[b]; filled++; if (got.from === 'ESPN') snapNow.scores[week + '|' + b] = got.pts[b]; }
      sh.getRange(FIRST + i, 1, 1, 5).setValues([r]);
    });
    // ESPN's numbers are the app's own (they don't need to win over it); Sleeper's do
    if (got.from === 'ESPN') ST.put('backup', snapNow);
    status('Week ' + week + ' points filled in from ' + got.from + ' (' + U.plural(filled, 'team') + '). ' + (got.from === 'ESPN' ? 'They’re the app’s own numbers.' : 'They count as yours once saved.'));
    return { from: got.from, filled };
  });

  // ---- Every 10 minutes (and from Commissioner Tools): turned on, save the sheet; off, keep it up to date
  B.sync = (force) => {
    if (!standalone()) return '';
    const f = B.flags(true), active = P().getProperty('LH_BK_ACTIVE') === '1';
    // off: the tabs are checked when the league changed, and at least hourly (Google allows a free account only so much
    // scheduled work a day, so a quiet 10 minutes costs nothing)
    if (!f.on && !active) return ST.locked(() => {
      const lg = G.load(), st = G.state(), sd = G.seasonDoc(), clk = G.clock(lg, Date.now());
      const text = JSON.stringify([clk.current, lg.teams.map(t => t.name), st.rosters, st.order, st.faab, (st.tx || []).length, (st.claims || []).filter(c => c.status === 'pending').map(c => c.id + ':' + c.rank), sd.results, sd.final, sd.manual, sd.schedule]);
      let h = 5381; for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
      let last = {}; try { last = JSON.parse(P().getProperty('LH_BK_SIG') || '{}'); } catch (e) {}
      if (!force && last.sig === h && Date.now() - (last.at || 0) < U.HOUR) return '';
      const n = B.write(lg, st, sd, clk);
      P().setProperty('LH_BK_SIG', JSON.stringify({ sig: h, at: Date.now() }));
      return n ? 'backup tabs updated' : '';
    });
    // on (or just turned off: one last save first)
    let msg = '';
    if (f.on && f.fill) { try { const r = B.fill(f.fillWeek || G.clock(G.load(), Date.now()).current, ''); msg = 'filled week ' + (f.fillWeek || '') + ' from ' + r.from; } catch (e) { status('Couldn’t fill that week: ' + e.message); } setCell('fill', false); }
    const r = ST.locked(() => {
      const lg = G.load(), st = G.state(), sd = G.seasonDoc(), clk = G.clock(lg, Date.now());
      const out = B.read(lg, st, sd, clk);
      if (out.changed) { ST.put('state', st); ST.put('season', sd); LH.api.changed(); }
      if (!f.on) { P().deleteProperty('LH_BK_ACTIVE'); B.write(lg, st, sd, clk, 'Backup Mode is off. What you entered was saved, and the app runs the league again.'); }
      else if (!active) P().setProperty('LH_BK_ACTIVE', '1');
      return out;
    });
    if (f.on !== active) { try { CacheService.getScriptCache().remove('LH_BK_FLAGS'); } catch (e) {} LH.api.changed(); }
    return [msg, r.errors ? 'backup save waiting on fixes' : r.changed ? 'backup saved: ' + r.parts.join(', ') : force ? 'backup: nothing new' : ''].filter(Boolean).join(', ');
  };

  // ---- Commissioner Tools: the switches, and save or fill right away
  const H = LH.api.HANDLERS;
  const boss = (req) => { const u = LH.auth.who(req.t); if (!u) fail('Please sign in again.'); if (u.role !== 'commish') fail('Only the commissioner can do that.'); return u; };
  const info = () => {
    const f = B.flags(true), h = tab('home'), cell = (k) => { try { return h ? String(h.getRange(CELL[k][0], CELL[k][1]).getValue() || '') : ''; } catch (e) { return ''; } };
    let url = ''; try { url = book().getUrl(); } catch (e) {}
    return { on: f.on, app: f.app, pub: f.pub, link: f.link, sheet: url, status: cell('status'), copied: cell('copied'), saved: cell('saved'), ready: !!h };
  };
  H.backupInfo = (req) => { boss(req); return { backup: info() }; };
  H.backupSet = (req) => {
    boss(req);
    const lg = G.load(); if (!lg) fail('The league isn’t set up yet.');
    if (!standalone()) fail('Your league plays on ESPN, so it doesn’t need Backup Mode: ESPN keeps running it.');
    ST.locked(() => { B.ensure(lg); });
    const f = B.flags(true);
    if (req.link != null) { const l = String(req.link).trim(); if (l && !/^https:\/\/docs\.google\.com\/spreadsheets\//.test(l)) fail('That link doesn’t look like a Google Sheets “Publish to web” link.'); setCell('link', l); }
    if (req.app != null) setCell('app', !!req.app);
    if (req.pub != null) setCell('pub', !!req.pub);
    if (req.on != null && !!req.on !== f.on) {
      if (req.on) { ST.locked(() => { const st = G.state(), sd = G.seasonDoc(); B.write(lg, st, sd, G.clock(lg, Date.now()), 'Backup Mode is on. Make your changes in these tabs; they’re saved every 10 minutes.'); }); setCell('on', true); P().setProperty('LH_BK_ACTIVE', '1'); }
      else { setCell('on', false); try { CacheService.getScriptCache().remove('LH_BK_FLAGS'); } catch (e) {} B.sync(true); }
    }
    try { CacheService.getScriptCache().remove('LH_BK_FLAGS'); } catch (e) {}
    LH.api.changed();
    return { backup: info() };
  };
  H.backupSave = (req) => { boss(req); if (!B.flags(true).on) fail('Backup Mode is off, so there’s nothing to save from the sheet.'); const m = B.sync(true); return { message: m.indexOf('waiting on fixes') > -1 ? 'The sheet has something to fix first. See the status below.' : 'Saved.', backup: info() }; };
  H.backupFill = (req) => {
    boss(req);
    if (!B.flags(true).on) fail('Turn Backup Mode on first.');
    const r = B.fill(req.week, req.from === 'sleeper' ? 'sleeper' : '');
    B.sync(true);
    return { message: 'Week ' + Math.floor(Number(req.week)) + ' filled in from ' + r.from + '.', backup: info() };
  };

  // ---- While it's on, the league changes only from the sheet
  ['lineup', 'autoLineup', 'bestLineup', 'add', 'drop', 'claim', 'cancelClaim', 'editClaim', 'byeSwap', 'cancelSwap', 'rankClaims', 'trade', 'tradeRespond', 'tradeCancel', 'tradeVote',
    'commishMove', 'commishLineup', 'undo', 'tradeReview', 'waiversNow', 'schedule', 'rescore', 'txCount', 'fixScore', 'fixStats', 'waiverOrder', 'faab'].forEach(k => {
    const h = H[k];
    if (h) H[k] = (req) => {
      if (B.on()) { const u = LH.auth.who(req.t); fail(u && u.role === 'commish' ? 'Backup Mode is on, so make this change in the league’s spreadsheet (or turn Backup Mode off first).' : 'The league is in Backup Mode, so the commissioner makes all changes for now. Ask them.'); }
      return h(req);
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
