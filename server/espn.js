/*
 * Server, part 9: an ESPN league. Importing one (settings, scoring, teams, schedule, rosters and results so far), and
 * the mirror used for a trial run: it copies every roster move and lineup from the ESPN league into this app, acting as
 * each manager through the same checks a manager's own change goes through, notes anything this app's rules would
 * have done differently, and compares the final scores with ESPN's.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, M = LH.moves, L = LH.lineup, D = LH.data;
  const fail = (msg) => { throw new Error(msg); };

  // (a season before 2018 is only in ESPN's league history, which answers with a list)
  const espnGet = (league, views, extra, season, more) => {
    const s = league.settings, id = s.data.espnLeagueId;
    if (!id) fail('Add your ESPN league’s number first (it’s in the league’s web address after leagueId=).');
    const s2 = ST.secret('espn_s2'), swid = ST.secret('SWID');
    const headers = { Accept: 'application/json', 'X-Fantasy-Source': 'kona', 'User-Agent': 'Mozilla/5.0' };
    if (s2 && swid) headers.Cookie = 'espn_s2=' + s2 + '; SWID=' + swid;
    Object.assign(headers, more || {});
    const old = season && season < 2018;
    const url = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/' + (old ? 'leagueHistory/' + id + '?seasonId=' + season + '&' : 'seasons/' + (season || s.league.season) + '/segments/0/leagues/' + id + '?') + views.map(v => 'view=' + v).join('&') + (extra || '');
    const r = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true, followRedirects: true, headers });
    if (r.getResponseCode() === 401) fail('ESPN says this league is private. Paste your ESPN cookies (espn_s2 and SWID) first.');
    if (r.getResponseCode() !== 200) fail('ESPN answered ' + r.getResponseCode() + '. Check the league number.');
    const out = JSON.parse(r.getContentText());
    return old && Array.isArray(out) ? out[0] || {} : out;
  };
  // ---- This season's pickups, drops and trades on ESPN from before a time (moves made before the app started copying
  // the league), for Activity and the Money page: one entry per team per move, oldest first. Pickups keep the fee they
  // had then: freeMoves free for each team, then moveFee each (the rule the league used then).
  LH.espnMoves = (league, before, weeks, rule) => {
    const map = (league.espn || {}).teams || {}, s = league.settings, out = [], seen = {};
    const get = (w, types) => (espnGet(league, ['mTransactions2'], '&scoringPeriodId=' + w, null, { 'x-fantasy-filter': JSON.stringify({ transactions: { filterType: { value: types } } }) }).transactions || []);
    for (let w = 1; w <= weeks; w++) {
      let list = get(w, ['FREEAGENT', 'WAIVER']);
      try { list = list.concat(get(w, ['TRADE_ACCEPT'])); } catch (e) { /* trades: skipped if ESPN won't list them */ }
      list.forEach(x => {
        if (x.status !== 'EXECUTED' || seen[x.id]) return;
        const at = Number(x.processDate || x.proposedDate) || 0;
        if (!at || at >= before) return;
        seen[x.id] = 1;
        const per = {};
        (x.items || []).forEach(it => {
          const pid = Number(it.playerId); if (!pid) return;
          const to = map[it.toTeamId], from = map[it.fromTeamId];
          if (to) (per[to] = per[to] || { adds: [], drops: [] }).adds.push(pid);
          if (from) (per[from] = per[from] || { adds: [], drops: [] }).drops.push(pid);
        });
        const teams = Object.keys(per); if (!teams.length) return;
        const trade = /^TRADE/.test(x.type), type = trade ? 'trade' : x.type === 'WAIVER' ? 'claim' : 'add', tradeId = trade ? 'e' + x.id : undefined;
        // (a trade: one entry per team, the second marked as the other side, as the app's own trades are)
        teams.forEach((t, i) => out.push({ id: 'e' + x.id + (trade ? '_' + t : ''), at, week: Number(x.scoringPeriodId) || w, type, team: t, adds: per[t].adds, drops: per[t].drops, fee: 0, by: 'espn', imported: true, tradeId, mirror: trade && i > 0 ? true : undefined, note: 'on ESPN' }));
      });
    }
    out.sort((a, b) => a.at - b.at);
    // (ESPN sometimes lists one move twice, under two ids: the same team, players, and time)
    const kept = LH.espnMoves.dedupe(out);
    LH.espnMoves.fees(kept, rule || s.money);
    return kept;
  };
  const moveSig = (t) => t.team + '|' + (t.adds || []).slice().sort().join(',') + '|' + (t.drops || []).slice().sort().join(',');
  LH.espnMoves.dedupe = (list) => {
    const out = [];
    list.forEach(t => { if (t.type === 'trade' || !out.some(o => o.type !== 'trade' && moveSig(o) === moveSig(t) && Math.abs(o.at - t.at) < 10 * U.MIN)) out.push(t); });
    return out;
  };
  // pickup fees in order, team by team: the first ones free, then the fee for each
  LH.espnMoves.fees = (list, rule) => {
    const count = {}, free = Number(rule.freeMoves) || 0, fee = Number(rule.moveFee) || 0;
    list.slice().sort((a, b) => a.at - b.at).forEach(t => { if (t.type !== 'trade' && (t.adds || []).length) { count[t.team] = (count[t.team] || 0) + 1; t.fee = count[t.team] > free ? fee : 0; } });
    return list;
  };
  // ---- Each team's lineup in earlier weeks of this season, from ESPN's box scores: { week: { team: [{ id, slot, pts }] } }
  // (pts: ESPN's own points for the player that week, to check the lineup against the week's score)
  const espnPts = (e, w) => {
    const pe = e.playerPoolEntry || {};
    if (pe.appliedStatTotal != null) return Number(pe.appliedStatTotal);
    const stat = (((pe.player || {}).stats) || []).filter(x => Number(x.scoringPeriodId) === Number(w) && Number(x.statSourceId) === 0)[0];
    return stat && stat.appliedTotal != null ? Number(stat.appliedTotal) : null;
  };
  LH.espnLineups = (league, weeks) => {
    const map = (league.espn || {}).teams || {}, out = {};
    weeks.forEach(w => {
      try {
        const d = espnGet(league, ['mBoxscore'], '&scoringPeriodId=' + w);
        (d.schedule || []).filter(m => Number(m.matchupPeriodId) === Number(w)).forEach(m => [m.home, m.away].forEach(side => {
          const team = side && map[side.teamId], r = side && (side.rosterForCurrentScoringPeriod || side.rosterForMatchupPeriod);
          if (!team || !r || !(r.entries || []).length) return;
          (out[w] = out[w] || {})[team] = r.entries.map(e => ({ id: Number(e.playerId), slot: (S.SLOT_BY_ESPN[e.lineupSlotId] || { key: 'BN' }).key, pts: espnPts(e, w) }));
        }));
      } catch (e) { /* that week: scores only */ }
    });
    return out;
  };
  // ---- Past seasons for League History: for each season the ESPN league played before this one, its champion,
  // runner-up and third place (ESPN's final ranks) and the top three in points, with each manager as "First L."
  LH.espnHistory = (league, years) => {
    const out = [];
    (years || []).filter(y => Number(y) < league.settings.league.season).sort((a, b) => b - a).forEach(y => {
      try {
        const d = espnGet(league, ['mTeam'], '', Number(y)), teams = d.teams || [], members = U.byKey(d.members || [], 'id');
        const name = (t) => String(t.name || [t.location, t.nickname].filter(Boolean).join(' ') || 'Team ' + t.id).trim();
        const mgr = (t) => { const m = members[(t.owners || [])[0]] || {}; const last = String(m.lastName || '').trim(); return [String(m.firstName || '').trim(), last ? last.charAt(0).toUpperCase() + '.' : ''].filter(Boolean).join(' '); };
        const pts = (t) => Number((((t.record || {}).overall) || {}).pointsFor) || Number(t.points) || 0;
        const ranked = teams.filter(t => Number(t.rankCalculatedFinal) > 0).sort((a, b) => a.rankCalculatedFinal - b.rankCalculatedFinal).slice(0, 3);
        const top = teams.slice().sort((a, b) => pts(b) - pts(a)).slice(0, 3).filter(t => pts(t) > 0);
        if (!ranked.length && !top.length) return;
        out.push({ season: Number(y), teams: teams.length, champion: ranked.map(t => ({ team: name(t), manager: mgr(t) })), points: top.map(t => ({ team: name(t), manager: mgr(t), points: U.round(pts(t), 2) })) });
      } catch (e) { /* a season ESPN no longer has: skipped */ }
    });
    return out;
  };

  // This season's keepers and what each costs: who was kept in this season's ESPN draft, and the round each went in
  // last season's draft (a keeper's fee is by that round; one kept last season too counts as round 1)
  LH.espnKeepers = (league) => {
    const map = (league.espn || {}).teams || {}, year = league.settings.league.season;
    const now = ((espnGet(league, ['mDraftDetail']).draftDetail || {}).picks || []).filter(p => p.keeper && Number(p.playerId) > 0);
    if (!now.length) return [];
    const last = {}; ((espnGet(league, ['mDraftDetail'], '', year - 1).draftDetail || {}).picks || []).forEach(p => { if (Number(p.playerId) > 0) last[Number(p.playerId)] = p; });
    return now.filter(p => map[p.teamId]).map(p => { const l = last[Number(p.playerId)]; return { team: map[p.teamId], player: Number(p.playerId), lastRound: l ? Number(l.roundId) || null : null, kept: !!(l && l.keeper) }; });
  };

  // ---- Import
  LH.espnImport = {};
  LH.espnImport.run = (parts, uid) => ST.locked(() => {
    const league = G.load(), s = league.settings, want = U.byKey(parts, x => x);
    const d = espnGet(league, ['mSettings', 'mTeam', 'mRoster', 'mMatchupScore', 'mStatus']);
    const st = G.state() || {}, sd = G.seasonDoc(), done = [];
    const set = d.settings || {}, rs = set.rosterSettings || {}, sc = set.scoringSettings || {}, ss = set.scheduleSettings || {}, acq = set.acquisitionSettings || {}, tr = set.tradeSettings || {}, ds = set.draftSettings || {};
    const changes = {};
    if (want.settings) {
      // an edition with its own league name keeps it; other leagues take the name from ESPN
      if (set.name && !((LH.PRODUCT || {}).defaults || {})['league.name']) changes['league.name'] = String(set.name).slice(0, 40);
      const slots = { QB: 0, RB: 0, RBWR: 0, WR: 0, WRTE: 0, TE: 0, FLEX: 0, OP: 0, DST: 0, K: 0, BN: 0, IR: 0 };
      Object.keys(rs.lineupSlotCounts || {}).forEach(k => { const sl = S.SLOT_BY_ESPN[k]; if (sl) slots[sl.key] += Number(rs.lineupSlotCounts[k]) || 0; });
      changes['roster.slots'] = slots;
      const lim = {}; S.POSITIONS.forEach(p => { lim[p] = 0; });
      Object.keys(rs.positionLimits || {}).forEach(k => { const p = S.POS_ESPN[k]; if (p) lim[p] = Number(rs.positionLimits[k]) || 0; });
      changes['roster.limits'] = lim;
      // ESPN keeps defense points under the D/ST lineup spot (16) instead of the main number; a few leagues also give
      // one position different points for a stat (like 1.5 per catch for tight ends), which isn't supported yet
      const items = {}, byPosition = [];
      (sc.scoringItems || []).forEach(it => {
        if (!LH.scoring.STATS[it.statId]) return;
        const ov = it.pointsOverrides || {}, base = Number(it.points) || 0;
        const v = base || Number(ov['16']) || 0;
        if (v) items[it.statId] = U.round(v, 4);
        if (Object.keys(ov).some(k => k !== '16' && Number(ov[k]) !== base)) byPosition.push(LH.scoring.label(it.statId));
      });
      if (Object.keys(items).length) changes['scoring.items'] = items;
      // a league whose points can have two decimal places on ESPN (like 0.04 a passing yard) shows two here as well
      if (Object.keys(items).length && LH.scoring.rounds({ items, partial: {}, decimals: 1 })) changes['scoring.decimals'] = 2;
      if (byPosition.length) done.push('note: different points by position aren’t supported yet (' + U.uniq(byPosition).join(', ') + ')');
      if (ss.matchupPeriodCount) changes['schedule.regularWeeks'] = Number(ss.matchupPeriodCount);
      if (ss.playoffTeamCount) changes['playoffs.teams'] = Number(ss.playoffTeamCount);
      if (ss.playoffMatchupPeriodLength) changes['playoffs.weeksPerRound'] = Number(ss.playoffMatchupPeriodLength) > 1 ? 2 : 1;
      if (acq.waiverHours != null) changes['waivers.days'] = U.clamp(Math.round(Number(acq.waiverHours) / 24), 0, 7);
      if (acq.isUsingAcquisitionBudget) { changes['waivers.type'] = 'faab'; changes['waivers.budget'] = Number(acq.acquisitionBudget) || 100; }
      if (tr.vetoVotesRequired != null) { changes['trades.review'] = Number(tr.vetoVotesRequired) > 0 ? 'vote' : 'none'; if (Number(tr.vetoVotesRequired) > 0) changes['trades.vetoVotes'] = Number(tr.vetoVotesRequired); }
      if (ds.type) changes['draft.type'] = String(ds.type).toUpperCase() === 'AUCTION' ? 'auction' : 'snake';
      if (ds.keeperCount != null) changes['keepers.max'] = Number(ds.keeperCount) || 0;
      if (ds.date) changes['draft.when'] = Number(ds.date);
      league.settings = S.apply(s, changes);
      done.push('settings');
    }
    if (want.teams) {
      league.divisions = (ss.divisions || []).map(x => ({ id: 'd' + x.id, name: String(x.name || 'Division ' + x.id).trim() }));
      const map = {};
      league.teams = (d.teams || []).map(t => {
        const id = 't' + t.id; map[t.id] = id;
        const name = String(t.name || [t.location, t.nickname].filter(Boolean).join(' ')).trim();
        const old = (league.teams || []).filter(x => x.id === id)[0] || {};
        const espnLogo = /^https?:\/\//.test(t.logo || '') ? String(t.logo) : '';
        // a logo picked in this app stays; a kept copy stays while ESPN's picture is the same one
        const keep = old.logo && (old.logo.type === 'url' ? old.logo.value === espnLogo : old.logo.type !== 'stored' || !espnLogo || old.logoFrom === espnLogo) ? old.logo : null;
        return { id, name, abbrev: String(t.abbrev || '').slice(0, 4), logo: keep || (espnLogo ? { type: 'url', value: espnLogo } : null), division: t.divisionId != null ? 'd' + t.divisionId : '', espnId: t.id, logoFrom: old.logoFrom };
      });
      league.espn = Object.assign({}, league.espn, { teams: map, members: (d.members || []).map(m => ({ id: m.id, name: [m.firstName, m.lastName].filter(Boolean).join(' '), teams: (d.teams || []).filter(t => (t.owners || []).indexOf(m.id) > -1).map(t => 't' + t.id) })) });
      // The person importing gets their own ESPN team (the SWID cookie is their ESPN account's id)
      const swid = String(ST.secret('SWID') || '').toUpperCase();
      const mine = swid ? (d.teams || []).filter(t => (t.owners || []).some(o => String(o).toUpperCase() === swid)).map(t => 't' + t.id) : [];
      const ud = LH.auth.doc();
      Object.keys(ud.users).forEach(k => {
        const u = ud.users[k];
        if (k === uid && mine.length) u.teams = mine;
        else u.teams = (u.teams || []).filter(t => league.teams.some(x => x.id === t));
      });
      ST.put('users', ud);
      done.push('teams');
    }
    const map = (league.espn || {}).teams || {};
    LH.moves.init(st, league.settings, league.teams);
    if (st.order.length !== league.teams.length || !st.order.every(t => league.teams.some(x => x.id === t))) st.order = league.teams.map(t => t.id);
    if (want.schedule) {
      sd.schedule = {};
      (d.schedule || []).forEach(g => {
        const w = Number(g.matchupPeriodId);
        if (!g.home || !g.away || w > league.settings.schedule.regularWeeks) return;
        (sd.schedule[w] = sd.schedule[w] || []).push([map[g.home.teamId], map[g.away.teamId]]);
      });
      done.push('schedule');
    }
    if (want.results) {
      sd.results = sd.results || {}; sd.final = sd.final || {};
      (d.schedule || []).forEach(g => {
        const w = Number(g.matchupPeriodId);
        if (!g.home || !g.away || g.winner === 'UNDECIDED' || w >= (d.status || {}).currentMatchupPeriod) return;
        (sd.results[w] = sd.results[w] || {})[map[g.home.teamId]] = U.round(g.home.totalPoints, 2);
        sd.results[w][map[g.away.teamId]] = U.round(g.away.totalPoints, 2);
        sd.final[w] = sd.final[w] || Date.now();
      });
      done.push('results');
    }
    if (want.rosters) {
      (d.teams || []).forEach(t => {
        st.rosters[map[t.id]] = ((t.roster || {}).entries || []).map(e => ({ id: Number(e.playerId), slot: (S.SLOT_BY_ESPN[e.lineupSlotId] || { key: 'BN' }).key, at: Number(e.acquisitionDate) || Date.now(), how: 'import' }));
      });
      done.push('rosters');
    }
    // The draft: each player's round and who was kept (next season's keeper costs come from these)
    if (want.draft) {
      try {
        const picks = ((espnGet(league, ['mDraftDetail']).draftDetail || {}).picks || []).filter(p => Number(p.playerId) > 0);
        if (picks.length) {
          LH.extras.saveDraftInfo(sd, picks.map(p => ({ player: Number(p.playerId), round: Number(p.roundId) || 0 })), picks.filter(p => p.keeper).map(p => ({ player: Number(p.playerId), team: map[p.teamId] })));
          done.push('draft');
          try { const k = LH.espnKeepers(league); if (k.length) { sd.keepers = k; sd.keepersFor = s.league.season; done.push('keepers'); } } catch (e) { done.push('note: last season’s draft couldn’t be read for the keepers’ costs (' + e.message + ')'); }
        }
      } catch (e) { done.push('note: the draft couldn’t be read (' + e.message + ')'); }
    }
    // past seasons, for League History (a season the commissioner already filled in is kept as it is)
    if (want.history) {
      try {
        const got = LH.espnHistory(league, (d.status || {}).previousSeasons || []), have = U.byKey(league.history || [], x => String(x.season));
        const fresh = got.filter(h => !have[String(h.season)]).map(h => LH.extras.cleanSeason(h));
        if (fresh.length) { league.history = (league.history || []).concat(fresh).sort((a, b) => b.season - a.season); done.push(U.plural(fresh.length, 'past season')); }
      } catch (e) { done.push('note: past seasons couldn’t be read (' + e.message + ')'); }
    }
    // rosters of teams that no longer exist go away
    Object.keys(st.rosters || {}).forEach(t => { if (!league.teams.some(x => x.id === t)) delete st.rosters[t]; });
    ST.put('league', league); ST.put('state', st); ST.put('season', sd);
    return { done, teams: league.teams.length, week: (d.status || {}).currentMatchupPeriod };
  });

  // ---- Mirror (trial run): every 10 minutes from Thursday noon to Monday night, hourly otherwise
  LH.mirror = {};
  const mlog = (entries) => { if (!entries.length) return; const m = ST.get('mirror', { log: [] }); m.log = m.log.concat(entries).slice(-600); ST.put('mirror', m); };
  // Every 10 minutes from 3 hours before a kickoff until the game is over (that's when lineups change and lock),
  // hourly otherwise. Without this week's schedule: Thursday noon through Monday.
  LH.mirror.due = (now, clk) => {
    let busy;
    const wk = clk && clk.current && ((clk.nfl || {}).weeks || {})[clk.current];
    if (wk) busy = Object.keys(wk).some(t => wk[t] && wk[t].at && now >= wk[t].at - 3 * U.HOUR && now <= wk[t].at + 4 * U.HOUR);
    else { const p = U.et(now); busy = (p.dow === 4 && p.h >= 12) || p.dow === 5 || p.dow === 6 || p.dow === 0 || p.dow === 1; }
    const last = Number(PropertiesService.getScriptProperties().getProperty('LH_MIRROR_AT') || 0);
    return now - last >= (busy ? 9 * U.MIN : 55 * U.MIN);
  };
  // A team's name and logo as ESPN has them now: a logo that came from ESPN (a picture link, or the league's copy of
  // one) is replaced when ESPN's changes; a logo picked in this app stays. Returns true when something changed.
  LH.mirror.teams = (league, espnTeams, map, log, now) => {
    let changed = false;
    espnTeams.forEach(t => {
      const cur = league.teams.filter(x => x.id === map[t.id])[0];
      if (!cur || (t.name == null && t.location == null && t.logo == null)) return;
      const name = String(t.name || [t.location, t.nickname].filter(Boolean).join(' ')).trim().slice(0, 40);
      if (name && name !== cur.name) { log.push({ at: now, team: cur.id, kind: 'team', text: 'Team name changed on ESPN from ' + cur.name + ' to ' + name }); cur.name = name; changed = true; }
      const espnLogo = /^https?:\/\//.test(t.logo || '') ? String(t.logo) : '';
      const fromEspn = !cur.logo || cur.logo.type === 'url' || cur.logo.type === 'stored';
      const now2 = !cur.logo ? '' : cur.logo.type === 'url' ? cur.logo.value : cur.logo.type === 'stored' ? cur.logoFrom || '' : null;
      if (fromEspn && now2 !== espnLogo) {
        cur.logo = espnLogo ? { type: 'url', value: espnLogo } : null;
        log.push({ at: now, team: cur.id, kind: 'team', text: espnLogo ? 'New logo on ESPN' : 'Logo removed on ESPN' });
        changed = true;
      }
    });
    if (changed) { league.logoV = Date.now(); LH.api.changed(); }
    return changed;
  };
  // Teams left without a division take their ESPN division. Each ESPN division is matched to one of this league's
  // through the teams that still have one; when one ESPN division and one division here are left over, they pair up.
  // (Run once: an older Teams & Divisions screen could leave a whole division's teams without one.)
  LH.mirror.divisions = (league, espnTeams, map, log, now) => {
    const divs = league.divisions || [], valid = {}, votes = {}, lost = [];
    divs.forEach(d => { valid[d.id] = 1; });
    if (!divs.length) return false;
    espnTeams.forEach(t => {
      const cur = league.teams.filter(x => x.id === map[t.id])[0];
      if (!cur || t.divisionId == null) return;
      const e = String(t.divisionId);
      if (cur.division && valid[cur.division]) { votes[e] = votes[e] || {}; votes[e][cur.division] = (votes[e][cur.division] || 0) + 1; }
      else lost.push([cur, e]);
    });
    if (!lost.length) return false;
    const to = {}, taken = {};
    Object.keys(votes).forEach(e => { const best = Object.keys(votes[e]).sort((x, y) => votes[e][y] - votes[e][x])[0]; to[e] = best; taken[best] = 1; });
    const espnLeft = lost.map(x => x[1]).filter((e, i, list) => to[e] == null && list.indexOf(e) === i), hereLeft = divs.filter(d => !taken[d.id]);
    if (espnLeft.length === 1 && hereLeft.length === 1) to[espnLeft[0]] = hereLeft[0].id;
    let changed = false;
    lost.forEach(x => {
      const id = to[x[1]] || (valid['d' + x[1]] && !taken['d' + x[1]] ? 'd' + x[1] : '');
      if (!id) return;
      x[0].division = id; changed = true;
      log.push({ at: now, team: x[0].id, kind: 'team', text: 'Back in the ' + (divs.filter(d => d.id === id)[0] || {}).name + ' division (from ESPN)' });
    });
    if (changed) LH.api.changed();
    return changed;
  };
  LH.mirror.run = (force, clk) => {
    const now = Date.now();
    if (!force && !LH.mirror.due(now, clk)) return '';
    PropertiesService.getScriptProperties().setProperty('LH_MIRROR_AT', String(now));
    const league0 = G.load();
    const d = espnGet(league0, ['mTeam', 'mRoster', 'mMatchupScore', 'mStatus']);
    // once a season (tried again daily until it works): this season's keepers and their costs, for the Keepers and
    // Money pages
    let keepers = null;
    const sd0 = G.seasonDoc(), props0 = PropertiesService.getScriptProperties(), tried = Number(props0.getProperty('LH_KEEPCOST_AT')) || 0;
    if (league0.settings.keepers.max && sd0.keepersFor !== league0.settings.league.season && now - tried > U.DAY) {
      props0.setProperty('LH_KEEPCOST_AT', String(now));
      try { keepers = LH.espnKeepers(league0); } catch (e) { console.log('Keeper costs: ' + e.message); }
    }
    // once a season: the moves made on ESPN before this app started copying them (everything before the first move it
    // has), so Activity and the Money page have the whole season. Pickups then went by the edition's own rule for that
    // time (txRule), or the league's settings.
    let earlier = null;
    const txKey = 'LH_TXIMPORT_' + league0.settings.league.season;
    if (!props0.getProperty(txKey) && Number(props0.getProperty(txKey + '_AT') || 0) < now - U.DAY) {
      props0.setProperty(txKey + '_AT', String(now));
      try {
        // (the first move this app copied: the trial run's, or on a league that plays on ESPN, the first copied there)
        const st0 = G.state(), copied = (st0.tx || []).filter(t => !t.imported && (/^mirror/.test(t.by || '') || t.by === 'espn'));
        const first = (copied.length ? copied : []).reduce((m, t) => Math.min(m, t.at), now), clk0 = G.clock(league0, now);
        earlier = { list: LH.espnMoves(league0, first, Math.min(18, clk0.current || clk0.shown || 1), (LH.PRODUCT || {}).txRule), before: first, movesRan: true };
      } catch (e) { console.log('Earlier moves: ' + e.message); }
    }
    // ...and the lineups of the weeks played before then, for Past Weeks (once a season, by their own key: tried again
    // daily until a run finishes): each week kept only when its lineups add up to the week's score, by ESPN's own
    // points for each player or the app's from the stats (so a misread week just shows its scores). What happened goes
    // in the mirror log either way.
    const luKey = 'LH_LINEUPS_' + league0.settings.league.season + '_2';
    if (!props0.getProperty(luKey) && Number(props0.getProperty(luKey + '_AT') || 0) < now - U.DAY) {
      props0.setProperty(luKey + '_AT', String(now));
      earlier = earlier || { list: [], before: 0 };
      try {
        const sd1 = G.seasonDoc(), clk1 = G.clock(league0, now), s1 = league0.settings, need = [];
        const starter = (e) => e.slot !== 'BN' && e.slot !== 'IR';
        for (let w = s1.schedule.startWeek; w < (clk1.current || 0); w++) if (!(sd1.lineups || {})[w] && (sd1.results || {})[w]) need.push(w);
        const got = need.length ? LH.espnLineups(league0, need) : {}, lineups = {}, notes = need.filter(w => !got[w]).map(w => 'week ' + w + ' (ESPN didn’t send it)');
        Object.keys(got).forEach(w => {
          const teams = Object.keys(got[w]), ids = U.uniq([].concat.apply([], teams.map(t => got[w][t].map(e => e.id))));
          const rows = D.lookup(s1.league.season, Number(w), ids, G.keepStats(s1));
          const want = (t) => U.num(sd1.results[w][t]);
          const espnOk = (t) => { const st = got[w][t].filter(starter); return st.length && st.every(e => e.pts != null) && Math.abs(U.sum(st, e => e.pts) - want(t)) < 0.6; };
          const appOk = (t) => Math.abs(LH.week.teamScore(s1, Number(w), got[w][t], id => G.row(league0, clk1, Number(w), id, rows)).actual - want(t)) < 0.6;
          const ok = teams.filter(t => espnOk(t) || appOk(t));
          if (ok.length >= Math.max(2, teams.length - 1)) lineups[w] = { lineups: teams.reduce((o, t) => { o[t] = got[w][t].map(e => ({ id: e.id, slot: e.slot })); return o; }, {}), rows };
          else notes.push('week ' + w + ' (' + ok.length + ' of ' + teams.length + ' teams added up)');
        });
        Object.assign(earlier, { lineups, lineupNotes: notes, lineupsRan: true });
      } catch (e) { console.log('Earlier lineups: ' + e.message); }
    }
    return ST.locked(() => {
      const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now());
      G.rollover(league, st, sd, clk);
      if (keepers && keepers.length) { sd.keepers = keepers; sd.keepersFor = s.league.season; ST.put('season', sd); LH.api.changed(); }
      if (earlier) {
        // (a move the app already copied, a little after ESPN made it, isn't brought in again)
        const have = {}, sig = (t) => t.team + '|' + (t.adds || []).slice().sort().join(',') + '|' + (t.drops || []).slice().sort().join(',');
        (st.tx || []).forEach(t => { have[t.id] = 1; });
        const copied = (st.tx || []).filter(t => !t.imported);
        const add = earlier.list.filter(t => !have[t.id] && t.at < earlier.before && !copied.some(c => sig(c) === sig(t) && c.at >= t.at && c.at - t.at < 4 * U.DAY));
        st.tx = add.concat(st.tx || []).sort((a, b) => a.at - b.at);
        if (st.tx.length > 2000) st.tx = st.tx.slice(-2000);
        if (earlier.movesRan) PropertiesService.getScriptProperties().setProperty(txKey, String(add.length));
        if (add.length) mlog([{ at: clk.now, team: '', kind: 'move', text: 'Brought in ' + U.plural(add.length, 'earlier move') + ' from ESPN' }]);
        const lw = Object.keys(earlier.lineups || {});
        if (lw.length) {
          sd.lineups = sd.lineups || {};
          lw.forEach(w => {
            if (sd.lineups[w]) return;
            sd.lineups[w] = earlier.lineups[w].lineups;
            const name = 'stats_' + w, kept = ST.get(name);
            ST.put(name, { at: clk.now, sig: kept ? kept.sig : G.keepStats(s).sort((a, b) => a - b).join(','), rows: Object.assign({}, kept ? kept.rows : {}, earlier.lineups[w].rows) });
          });
          ST.put('season', sd);
          mlog([{ at: clk.now, team: '', kind: 'lineup', text: 'Brought in the lineups for week' + (lw.length > 1 ? 's ' : ' ') + lw.join(', ') + ' from ESPN' }]);
        }
        if ((earlier.lineupNotes || []).length) mlog([{ at: clk.now, team: '', kind: 'lineup', text: 'Lineups not brought in from ESPN: ' + earlier.lineupNotes.join(', ') + '. Those weeks show their scores only.' }]);
        if (earlier.lineupsRan) PropertiesService.getScriptProperties().setProperty(luKey, String(lw.length));
        LH.api.changed();
      }
      // (once: moves ESPN listed twice and that came in twice before that was checked; pickup fees counted again)
      const props1 = PropertiesService.getScriptProperties();
      if (!props1.getProperty('LH_TXDEDUPE_1')) {
        const imp = (st.tx || []).filter(t => t.imported), keep = LH.espnMoves.dedupe(imp.slice().sort((a, b) => a.at - b.at)), gone = imp.length - keep.length;
        if (gone) { const ok = U.byKey(keep, 'id'); st.tx = (st.tx || []).filter(t => !t.imported || ok[t.id]); LH.espnMoves.fees(keep, (LH.PRODUCT || {}).txRule || league.settings.money); mlog([{ at: clk.now, team: '', kind: 'move', text: 'Removed ' + U.plural(gone, 'earlier move') + ' ESPN listed twice' }]); LH.api.changed(); }
        props1.setProperty('LH_TXDEDUPE_1', String(gone));
      }
      const map = (league.espn || {}).teams || {}, log = [], tname = (id) => (league.teams.filter(t => t.id === id)[0] || {}).name || id;
      // 0. Team names and logos follow ESPN (managers change them any time)
      let teamsChanged = LH.mirror.teams(league, d.teams || [], map, log, clk.now);
      const props = PropertiesService.getScriptProperties();
      if (!props.getProperty('LH_FIX_DIVISIONS_1')) { if (LH.mirror.divisions(league, d.teams || [], map, log, clk.now)) teamsChanged = true; props.setProperty('LH_FIX_DIVISIONS_1', '1'); }
      if (teamsChanged) ST.put('league', league);
      const espnRoster = {};
      (d.teams || []).forEach(t => { espnRoster[map[t.id]] = ((t.roster || {}).entries || []).map(e => ({ id: Number(e.playerId), slot: (S.SLOT_BY_ESPN[e.lineupSlotId] || { key: 'BN' }).key })); });
      const ctx = (who) => G.ctx(league, st, clk, 'mirror:' + who);
      const nm = (id) => ((ctx('x').info(id)) || {}).n || ('player ' + id);
      if (s.league.mode === 'espn') {
        // The league plays on ESPN: its rosters and lineups are copied exactly, and each pickup, drop and trade is
        // added to Activity
        const was = {}; Object.keys(st.rosters).forEach(t => (st.rosters[t] || []).forEach(e => { was[e.id] = t; }));
        Object.keys(espnRoster).forEach(team => {
          if (!team || team === 'undefined') return;
          const have = U.byKey(st.rosters[team] || [], 'id'), want = U.byKey(espnRoster[team], 'id');
          const adds = espnRoster[team].filter(e => !have[e.id]).map(e => e.id), drops = (st.rosters[team] || []).filter(e => !want[e.id]).map(e => Number(e.id));
          const lineup = espnRoster[team].some(e => have[e.id] && have[e.id].slot !== e.slot);
          st.rosters[team] = espnRoster[team].map(e => Object.assign({}, have[e.id] || { at: clk.now, how: 'espn' }, { id: e.id, slot: e.slot }));
          const fromTrade = adds.filter(id => was[id] && was[id] !== team);
          if (adds.length || drops.length) {
            st.tx.push({ id: U.id('x'), at: clk.now, week: clk.current, type: fromTrade.length ? 'trade' : 'add', team, other: fromTrade.length ? was[fromTrade[0]] : undefined, adds, drops, fee: 0, note: 'on ESPN', by: 'espn' });
            log.push({ at: clk.now, team, kind: 'move', text: [adds.length ? 'Added ' + adds.map(nm).join(', ') : '', drops.length ? 'dropped ' + drops.map(nm).join(', ') : ''].filter(Boolean).join(', ') });
          }
          if (lineup) log.push({ at: clk.now, team, kind: 'lineup', text: 'Lineup changed' });
        });
        if (st.tx.length > 2000) st.tx = st.tx.slice(-2000);
      } else {
      // Players in a bye-week swap are left alone while it's on and for a day and 3 hours after this app brought the
      // kicker (or defense) back with Wednesday's 3 AM waivers (ESPN runs its waivers between 3 and 5 AM, so a claim to
      // get him back there shows up first), until Thursday about 6 AM, before the week's games; after that ESPN's roster
      // wins (see 1b)
      const swapHold = {}, HOLD = U.DAY + 3 * U.HOUR;
      (st.swaps || []).forEach(w => { if (w.status === 'active' || (w.status === 'done' && clk.now - (w.backAt || 0) < HOLD)) [w.original, w.temp].forEach(id => { if (id) swapHold[w.team + ':' + id] = true; }); });
      const held = (team, id) => !!swapHold[team + ':' + id];
      // 1. Players who changed teams on ESPN (trades), as commissioner moves so both sides stay in step
      Object.keys(espnRoster).forEach(team => espnRoster[team].forEach(e => {
        const owner = M.owner(st, e.id);
        if (owner && (held(owner, e.id) || held(team, e.id))) return;
        if (owner && owner !== team) { M.commishMove(st, s, team, [e.id], [], ctx(team), 'Copied from ESPN (trade with ' + tname(owner) + ')'); log.push({ at: clk.now, team, kind: 'move', text: nm(e.id) + ' moved from ' + tname(owner) + ' (trade on ESPN)' }); }
      }));
      // 1b. A bye-week swap that ended here while the manager kept the stand-in on ESPN (he didn't pick his own kicker back
      // up, or hasn't yet; many managers had used their kicker/defense move before this trial began): once the hold is
      // over (a day after Wednesday's waivers), this app matches ESPN, free (no fee, no waiver-order change), the way the
      // commissioner would fix it by hand.
      // If he picks his own kicker back up later, that's copied as an ordinary move.
      (st.swaps || []).filter(w => w.status === 'done' && !w.matched && clk.now - (w.backAt || 0) >= HOLD).forEach(w => {
        const onEspn = U.byKey(espnRoster[w.team] || [], 'id'), temp = Number(w.temp), orig = Number(w.original);
        if (!espnRoster[w.team] || !onEspn[temp] || onEspn[orig]) { w.matched = true; return; }
        const owner = M.owner(st, temp);
        if (owner && owner !== w.team) { w.matched = true; return; }
        const drops = M.owner(st, orig) === w.team ? [orig] : [];
        M.commishMove(st, s, w.team, owner === w.team ? [] : [temp], drops, ctx(w.team), 'Matched ESPN after the bye-week swap: ' + tname(w.team) + ' kept ' + nm(temp) + ' there');
        w.matched = true;
        log.push({ at: clk.now, team: w.team, kind: 'move', text: 'Matched ESPN after the bye-week swap: kept ' + nm(temp) + (drops.length ? ', dropped ' + nm(orig) : '') + ' (free)' });
      });
      // 2. Adds and drops, made the way the manager would make them here: a kicker (or defense) dropped on its bye for
      // another one is this app's bye-week swap; a player still on waivers here is the manager's claim, decided at once
      // (ESPN's waivers already ran); anyone else is a free-agent pickup. If this app's rules say no, it's noted and
      // done as a commissioner move.
      Object.keys(espnRoster).forEach(team => {
        const want = U.byKey(espnRoster[team], 'id'), have = U.byKey(st.rosters[team] || [], 'id');
        const adds = espnRoster[team].filter(e => !have[e.id] && !held(team, e.id)).map(e => e.id), drops = (st.rosters[team] || []).filter(e => !want[e.id] && !held(team, e.id)).map(e => Number(e.id));
        if (s.waivers.byeSwap) M.SWAP_POS.forEach(pos => {
          const c = ctx(team), pos0 = (id) => (c.info(id) || {}).pos;
          const out = drops.filter(id => pos0(id) === pos && c.byeWeek(id) === clk.current)[0], inn = adds.filter(id => pos0(id) === pos)[0];
          if (!out || !inn || M.swapUsed(st, team, pos)) return;
          try {
            M.byeSwapNow(st, s, team, pos, out, inn, c);
            drops.splice(drops.indexOf(out), 1); adds.splice(adds.indexOf(inn), 1);
            log.push({ at: clk.now, team, kind: 'move', text: 'Bye-week swap: ' + nm(inn) + ' fills in for ' + nm(out) });
          } catch (e) { log.push({ at: clk.now, team, kind: 'note', text: 'Not a bye-week swap here (' + e.message + '), so it’s copied as a pickup' }); }
        });
        adds.forEach((add, i) => {
          const drop = drops[i] || null, c = ctx(team);
          if (M.status(st, s, add, c) === 'waivers') {
            try { M.claimNow(st, s, team, add, drop, c, 'Waivers ran on ESPN'); log.push({ at: clk.now, team, kind: 'move', text: 'Claimed ' + nm(add) + ' off waivers' + (drop ? ', dropped ' + nm(drop) : '') }); }
            catch (e) { M.commishMove(st, s, team, [add], drop ? [drop] : [], c, 'Copied from ESPN'); log.push({ at: clk.now, team, kind: 'blocked', text: 'Claimed ' + nm(add) + (drop ? ', dropped ' + nm(drop) : '') + '. This app would have said: ' + e.message }); }
            return;
          }
          try { M.addFree(st, s, team, add, drop, c); log.push({ at: clk.now, team, kind: 'move', text: 'Added ' + nm(add) + (drop ? ', dropped ' + nm(drop) : '') }); }
          catch (e) { M.commishMove(st, s, team, [add], drop ? [drop] : [], ctx(team), 'Copied from ESPN'); log.push({ at: clk.now, team, kind: 'blocked', text: 'Added ' + nm(add) + (drop ? ', dropped ' + nm(drop) : '') + '. This app would have said: ' + e.message }); }
        });
        drops.slice(adds.length).forEach(drop => {
          try { M.drop(st, s, team, drop, ctx(team)); log.push({ at: clk.now, team, kind: 'move', text: 'Dropped ' + nm(drop) }); }
          catch (e) { M.commishMove(st, s, team, [], [drop], ctx(team), 'Copied from ESPN'); log.push({ at: clk.now, team, kind: 'blocked', text: 'Dropped ' + nm(drop) + '. This app would have said: ' + e.message }); }
        });
      });
      // 3. Lineups (not in "bench counts" weeks, when lineups set themselves)
      if (!S.bestBallWeek(s, clk.current)) Object.keys(espnRoster).forEach(team => {
        const c = ctx(team), want = U.byKey(espnRoster[team], 'id');
        const next = (st.rosters[team] || []).map(e => Object.assign({}, e, { slot: want[e.id] && !c.locked(e.id) ? want[e.id].slot : e.slot }));
        if (JSON.stringify(next.map(e => e.slot)) !== JSON.stringify(st.rosters[team].map(e => e.slot))) {
          try { L.check(s, st.rosters[team], next, c.info, c.locked); st.rosters[team] = next; log.push({ at: clk.now, team, kind: 'lineup', text: 'Lineup changed' }); }
          catch (e) { log.push({ at: clk.now, team, kind: 'blocked', text: 'Lineup change refused: ' + e.message }); }
        }
        // A change made on ESPN just before a game, that this copy saw only after kickoff: copied anyway (as a
        // commissioner fix) so the scores can still be compared, and noted
        const late = (st.rosters[team] || []).filter(e => want[e.id] && want[e.id].slot !== e.slot && c.locked(e.id));
        if (late.length) {
          st.rosters[team] = st.rosters[team].map(e => want[e.id] ? Object.assign({}, e, { slot: want[e.id].slot }) : e);
          log.push({ at: clk.now, team, kind: 'late', text: 'Copied ESPN’s spots for players whose games had already started (seen after kickoff): ' + late.map(e => nm(e.id) + ' to ' + S.slotLabel(s, want[e.id].slot)).join(', ') });
        }
      });
      }
      // 4. Final scores compared with ESPN's
      const scoreLog = ST.get('mirror', { log: [], compared: {} }).compared || {};
      (d.schedule || []).forEach(g => {
        const w = Number(g.matchupPeriodId);
        if (!g.home || !g.away || g.winner === 'UNDECIDED' || !(sd.results || {})[w] || scoreLog[w]) return;
        [g.home, g.away].forEach(side => {
          const team = map[side.teamId], mine = U.num(sd.results[w][team]), theirs = U.round(side.totalPoints, 2);
          log.push({ at: clk.now, team, kind: Math.abs(mine - theirs) < 0.01 ? 'score' : 'score-diff', text: 'Week ' + w + ': this app ' + mine + ', ESPN ' + theirs });
        });
        scoreLog[w] = clk.now;
      });
      // 5. Score edits made on ESPN (LM Tools, Adjust Scoring), every week ESPN lists: kept (sd.espnAdj) and counted in
      // the team's score (not in a week when the bench counts: the app plays the best lineup there, and an edit only
      // makes ESPN match it; see G.scores). A finished week's score moves by the change in the edit, unless it's
      // already ESPN's own total (a week brought in from ESPN's final scores has the edit in it).
      const adjNow = {}, adjSeen = {}, espnTot = {};
      (d.schedule || []).forEach(g => [g.home, g.away].forEach(side => {
        if (!side || !map[side.teamId]) return;
        const w = Number(g.matchupPeriodId);
        if (side.totalPoints != null && g.winner !== 'UNDECIDED') (espnTot[w] = espnTot[w] || {})[map[side.teamId]] = U.round(Number(side.totalPoints) || 0, 2);
        if (side.adjustment == null) return;
        const v = U.round(Number(side.adjustment) || 0, 2);
        adjSeen[w] = true;
        if (Math.abs(v) >= 0.01) (adjNow[w] = adjNow[w] || {})[map[side.teamId]] = v;
      }));
      const adjWas = sd.espnAdj || {};
      Object.keys(adjSeen).map(Number).forEach(w => {
        const a = adjWas[w] || {}, b = adjNow[w] || {}, moved = U.uniq(Object.keys(a).concat(Object.keys(b))).filter(t => U.num(a[t]) !== U.num(b[t]));
        if (!moved.length) return;
        sd.espnAdj = sd.espnAdj || {};
        if (Object.keys(b).length) sd.espnAdj[w] = b; else delete sd.espnAdj[w];
        const bb = S.bestBallWeek(s, w);
        moved.forEach(t => log.push({ at: clk.now, team: t, kind: 'adjust', text: 'Week ' + w + ': ESPN score edit ' + (U.num(b[t]) > 0 ? '+' : '') + U.num(b[t]) + (bb ? ' (not counted: the bench counts that week, and the app plays the best lineup)' : '') }));
        if (bb || !(sd.final || {})[w] || !(sd.results || {})[w]) return;
        moved.forEach(t => {
          const r = sd.results[w][t], tot = (espnTot[w] || {})[t];
          if (r == null || (tot != null && Math.abs(U.num(r) - tot) < 0.01)) return;
          sd.results[w][t] = U.round(U.num(r) + U.num(b[t]) - U.num(a[t]), 2);
        });
        LH.api.weekChanged(league, w);
      });
      ST.put('state', st); ST.put('season', sd);
      mlog(log);
      const m = ST.get('mirror', { log: [] }); m.compared = Object.assign(m.compared || {}, scoreLog); ST.put('mirror', m);
      LH.api.changed();
      return log.length + ' changes';
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
