/*
 * League engine, part 7: the season. Making a schedule, standings with tiebreakers, and the playoff bracket.
 * Teams are ids ('t1', 't2', …). A week's results are { teamId: points }.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings;
  const SE = LH.season = {};

  // ---- Schedule. Returns { "1": [[a, b], …], … } for the regular season weeks.
  // Round robins by the circle method, so every team plays exactly once a week and everyone meets as evenly as
  // possible. "Play your division twice" (two divisions of the same even size): each division plays a double round
  // robin and the other weeks are games against the other division.
  const circle = (ids) => {   // one full round robin: n − 1 weeks (a 'BYE' sits out if the count is odd)
    const list = ids.length % 2 ? ids.concat(['BYE']) : ids.slice(), n = list.length, weeks = [];
    for (let r = 0; r < n - 1; r++) {
      const games = [];
      for (let i = 0; i < n / 2; i++) { const a = list[i], b = list[n - 1 - i]; if (a !== 'BYE' && b !== 'BYE') games.push(r % 2 ? [b, a] : [a, b]); }
      weeks.push(games);
      list.splice(1, 0, list.pop());
    }
    return weeks;
  };
  SE.makeSchedule = (s, teams, seed) => {
    const rand = U.seeded(seed || ('schedule' + s.league.season + teams.map(t => t.id).join(',')));
    const weeks = s.schedule.regularWeeks, first = s.schedule.startWeek;
    const ids = U.shuffle(teams.map(t => t.id), rand);
    const divs = U.groupBy(teams.filter(t => t.division), 'division'), names = Object.keys(divs);
    let pool;
    if (s.schedule.type === 'division' && names.length === 2 && divs[names[0]].length === divs[names[1]].length && divs[names[0]].length % 2 === 0
        && divs[names[0]].length + divs[names[1]].length === teams.length) {
      const A = U.shuffle(divs[names[0]].map(t => t.id), rand), B = U.shuffle(divs[names[1]].map(t => t.id), rand), n = A.length;
      const ra = circle(A), rb = circle(B);
      const divWeeks = ra.map((g, i) => g.concat(rb[i]));
      const divDouble = divWeeks.concat(divWeeks.map(w => w.map(g => [g[1], g[0]])));
      const cross = []; for (let r = 0; r < n; r++) cross.push(A.map((a, i) => r % 2 ? [B[(i + r) % n], a] : [a, B[(i + r) % n]]));
      // Spread the cross-division weeks through the season; the division rematches come in the second half
      const take = Math.max(0, weeks - divDouble.length), crossUsed = U.shuffle(cross, rand).slice(0, take);
      pool = []; let ci = 0;
      const gap = take ? Math.max(1, Math.floor(divDouble.length / take)) : Infinity;
      divDouble.forEach((w, i) => { pool.push(w); if (ci < crossUsed.length && (i + 1) % gap === 0) pool.push(crossUsed[ci++]); });
      while (ci < crossUsed.length) pool.push(crossUsed[ci++]);
      while (pool.length < weeks) pool = pool.concat(divDouble);
    } else {
      const once = circle(ids);
      pool = [];
      for (let k = 0; pool.length < weeks; k++) pool = pool.concat(k % 2 ? once.map(w => w.map(g => [g[1], g[0]])) : once);
    }
    const out = {};
    for (let w = 0; w < weeks; w++) out[first + w] = pool[w];
    return out;
  };

  // ---- Standings from finished weeks. results: { week: { teamId: points } }, schedule: { week: [[a, b]] }
  SE.standings = (s, teams, schedule, results, upToWeek) => {
    const row = {}, div = U.byKey(teams, 'id');
    teams.forEach(t => { row[t.id] = { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, dt: 0, h2h: {}, streak: '', games: 0 }; });
    const add = (r, res, opp, pf, pa) => {
      r[res]++; r.games++;
      if (opp) {
        r.h2h[opp] = r.h2h[opp] || { w: 0, l: 0, t: 0 }; r.h2h[opp][res]++;
        if (div[r.id].division && div[r.id].division === div[opp].division) r['d' + res]++;
      }
      const last = r.streak.charAt(0).toLowerCase();
      r.streak = last === res ? res.toUpperCase() + (Number(r.streak.slice(1)) + 1) : res.toUpperCase() + 1;
    };
    Object.keys(schedule || {}).map(Number).sort((a, b) => a - b).forEach(week => {
      if (week > upToWeek || week >= s.playoffs.startWeek) return;
      const res = results[week];
      if (!res) return;
      Object.keys(res).forEach(id => { if (row[id]) row[id].pf += U.num(res[id]); });
      schedule[week].forEach(g => {
        const a = row[g[0]], b = row[g[1]];
        if (!a || !b) return;
        const pa = U.num(res[g[0]]), pb = U.num(res[g[1]]);
        a.pa += pb; b.pa += pa;
        if (pa > pb) { add(a, 'w', b.id); add(b, 'l', a.id); } else if (pb > pa) { add(a, 'l', b.id); add(b, 'w', a.id); } else { add(a, 't', b.id); add(b, 't', a.id); }
      });
      if (s.schedule.median) {
        const vals = Object.keys(res).map(k => U.num(res[k])).sort((x, y) => x - y);
        const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;
        Object.keys(res).forEach(id => { if (row[id]) add(row[id], U.num(res[id]) > mid ? 'w' : U.num(res[id]) < mid ? 'l' : 't', null); });
      }
    });
    const list = teams.map(t => { const r = row[t.id]; r.pf = U.round(r.pf, 2); r.pa = U.round(r.pa, 2); r.pct = r.games ? (r.w + 0.5 * r.t) / r.games : 0; r.division = t.division || ''; return r; });
    return SE.sort(s, list);
  };
  SE.sort = (s, list) => {
    const coin = (id) => U.seeded('coin' + id)();
    const h2hPct = (r, group) => { let w = 0, g = 0; group.forEach(o => { const x = r.h2h[o.id]; if (x) { w += x.w + 0.5 * x.t; g += x.w + x.l + x.t; } }); return g ? w / g : 0.5; };
    const divPct = (r) => { const g = r.dw + r.dl + r.dt; return g ? (r.dw + 0.5 * r.dt) / g : 0; };
    const byPct = U.groupBy(list, r => r.pct.toFixed(6));
    const out = [];
    Object.keys(byPct).sort((a, b) => Number(b) - Number(a)).forEach(k => {
      const group = byPct[k];
      group.sort((a, b) => {
        if (s.schedule.tiebreak === 'h2h' && group.length > 1) { const d = h2hPct(b, group) - h2hPct(a, group); if (d) return d; }
        if (s.schedule.tiebreak === 'division') { const d = divPct(b) - divPct(a); if (d) return d; }
        return (b.pf - a.pf) || (coin(a.id) - coin(b.id));
      });
      group.forEach(r => out.push(r));
    });
    out.forEach((r, i) => { r.rank = i + 1; });
    return out;
  };

  // ---- Playoff seeds: the top teams in the standings (division winners first if the league says so)
  // (playoffs by division: the top teams of each division, seeded division winners first, then the second places…)
  SE.seeds = (s, standings) => {
    const dp = S.divPlayoffs(s);
    if (dp) {
      const byDiv = {}, tiers = [];
      standings.forEach(r => { const d = r.division || ''; const list = byDiv[d] = byDiv[d] || []; if (list.length < dp.per) { (tiers[list.length] = tiers[list.length] || []).push(r); list.push(r); } });
      let n = 0;
      return [].concat.apply([], tiers.filter(Boolean)).map(r => ({ team: r.id, seed: ++n, division: r.division || '' }));
    }
    let order = standings.slice();
    if (s.playoffs.divisionWinners) {
      const winners = [], seen = {};
      order.forEach(r => { if (r.division && !seen[r.division]) { seen[r.division] = 1; winners.push(r); } });
      order = winners.concat(order.filter(r => winners.indexOf(r) < 0));
    }
    return order.slice(0, s.playoffs.teams).map((r, i) => ({ team: r.id, seed: i + 1 }));
  };

  // ---- The seed each team shows. With playoffs by division every division has its own 1 seed (its winner), 2 seed, and
  // so on, like the NFL's two conferences; otherwise the seed is the bracket's. shownSeeds: the seeded teams' (the same
  // numbers the bracket shows); seedOrder: every team's, playoff spot or not, as if the season ended today.
  SE.shownSeeds = (s, seeds) => {
    const out = {}, n = {}, dp = S.divPlayoffs(s);
    seeds.slice().sort((a, b) => a.seed - b.seed).forEach(x => { if (dp) { const d = x.division || ''; n[d] = (n[d] || 0) + 1; out[x.team] = n[d]; } else out[x.team] = x.seed; });
    return out;
  };
  SE.seedOrder = (s, standings) => {
    const out = {}, n = {};
    if (S.divPlayoffs(s)) { standings.forEach(r => { const d = r.division || ''; n[d] = (n[d] || 0) + 1; out[r.id] = n[d]; }); return out; }
    let order = standings.slice();
    if (s.playoffs.divisionWinners) {
      const winners = [], seen = {};
      order.forEach(r => { if (r.division && !seen[r.division]) { seen[r.division] = 1; winners.push(r); } });
      order = winners.concat(order.filter(r => winners.indexOf(r) < 0));
    }
    order.forEach((r, i) => { out[r.id] = i + 1; });
    return out;
  };

  // The usual bracket order so the top two seeds can only meet in the final: 8 → [1,8,4,5,2,7,3,6]
  const order = (n) => { let o = [1]; while (o.length < n) { const m = o.length * 2; o = [].concat.apply([], o.map(x => [x, m + 1 - x])); } return o; };

  // ---- The bracket. points(team, weeks) gives a team's total over those weeks (or null if not played yet);
  // done(weeks) says whether those weeks are finished; benchPts(team, weeks) is used for ties if the league says so.
  SE.bracket = (s, seeds, points, done, benchPts) => {
    const n = seeds.length;
    if (n < 2) return null;
    const dp = S.divPlayoffs(s), wpr = s.playoffs.weeksPerRound;
    const bySeed = U.byKey(seeds, 'seed'), TBD = { tbd: true };
    const rounds = [];
    let R = Math.ceil(Math.log2(n)), alive = order(Math.pow(2, R)).map(x => bySeed[x] || null);   // null = a bye
    // By division: each division's own bracket, side by side, so the division champions meet in the last rounds
    // (the divisions in the order of their winners' seeds)
    let divRounds = 0;
    if (dp) {
      const p2 = (x) => Math.pow(2, Math.ceil(Math.log2(Math.max(1, x)))), P = p2(dp.per), C = p2(dp.divs);
      const divs = U.uniq(seeds.map(x => x.division));
      alive = [];
      order(C).forEach(ci => { const ds = seeds.filter(x => x.division === divs[ci - 1]); order(P).forEach(pi => alive.push(ds[pi - 1] || null)); });
      R = Math.round(Math.log2(P * C)); divRounds = Math.round(Math.log2(P));
    }
    let thirdPair = null;
    for (let r = 0; r < R; r++) {
      const weeks = []; for (let i = 0; i < wpr; i++) weeks.push(s.playoffs.startWeek + r * wpr + i);
      if (r > 0 && s.playoffs.reseed && !dp) {
        const left = alive.filter(Boolean).sort((a, b) => a.seed - b.seed);
        alive = []; for (let i = 0; i < left.length / 2; i++) alive.push(left[i], left[left.length - 1 - i]);
      }
      const games = [], next = [];
      const final = r === R - 1;
      const side = (x) => x === TBD ? { team: '', seed: null, tbd: true } : x ? { team: x.team, seed: x.seed } : null;
      for (let i = 0; i < alive.length; i += 2) {
        const a = alive[i], b = alive[i + 1];
        // (an empty part of the bracket, like the missing fourth of three divisions: an empty bye, so every game keeps its
        // place and each round has half the games of the one before)
        if (!a && !b) { next.push(null); games.push({ kind: final ? 'final' : 'bracket', a: null, b: null, weeks, winner: '', bye: true }); continue; }
        const g = { kind: final ? 'final' : 'bracket', a: side(a), b: side(b), weeks, winner: '' };
        if (a === TBD || b === TBD) { next.push(TBD); games.push(g); continue; }
        if (!a || !b) { g.winner = a ? 'a' : 'b'; g.bye = true; next.push(a || b); games.push(g); continue; }
        if (done(weeks)) {
          const pa = U.num(points(a.team, weeks)), pb = U.num(points(b.team, weeks));
          g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);
          let w = pa > pb ? 'a' : pb > pa ? 'b' : '';
          if (!w && s.playoffs.tie === 'bench' && benchPts) { const ba = U.num(benchPts(a.team, weeks)), bb = U.num(benchPts(b.team, weeks)); w = ba > bb ? 'a' : bb > ba ? 'b' : ''; }
          if (!w) w = a.seed < b.seed ? 'a' : 'b';
          g.winner = w;
          next.push(w === 'a' ? a : b);
        } else {
          const pa = points(a.team, weeks), pb = points(b.team, weeks);
          if (pa != null) g.a.score = U.round(pa, 2);
          if (pb != null) g.b.score = U.round(pb, 2);
          next.push(TBD);
        }
        games.push(g);
      }
      if (final && thirdPair && s.playoffs.thirdPlace) {
        const g = { kind: 'third', a: thirdPair[0] ? { team: thirdPair[0].team, seed: thirdPair[0].seed } : { team: '', seed: null, tbd: true }, b: thirdPair[1] ? { team: thirdPair[1].team, seed: thirdPair[1].seed } : { team: '', seed: null, tbd: true }, weeks, winner: '' };
        if (g.a.tbd || g.b.tbd) games.push(g);
        else {
          if (done(weeks)) {
            const pa = U.num(points(g.a.team, weeks)), pb = U.num(points(g.b.team, weeks));
            g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);
            g.winner = pa > pb ? 'a' : pb > pa ? 'b' : (g.a.seed < g.b.seed ? 'a' : 'b');
          } else { const pa = points(g.a.team, weeks), pb = points(g.b.team, weeks); if (pa != null) g.a.score = U.round(pa, 2); if (pb != null) g.b.score = U.round(pb, 2); }
          games.push(g);
        }
      }
      // The semifinal losers meet for third place
      if (r === R - 2) thirdPair = games.filter(g => !g.bye).map(g => g.winner ? (g.winner === 'a' ? g.b : g.a) : null).map(x => x && x.seed ? bySeed[x.seed] : null);
      const dn = r < divRounds ? (r === divRounds - 1 ? 'Division Finals' : 'Division Round ' + (r + 1)) : '';
      rounds.push({ round: r + 1, weeks, name: final ? 'Championship' : dn || (r === R - 2 ? 'Semifinals' : r === R - 3 ? 'Quarterfinals' : 'Round ' + (r + 1)), games });
      alive = next;
    }
    const fin = rounds[R - 1].games.filter(g => g.kind === 'final')[0];
    const champion = fin && fin.winner ? (fin[fin.winner] || {}).team : '';
    const runnerUp = fin && fin.winner ? (fin[fin.winner === 'a' ? 'b' : 'a'] || {}).team : '';
    const third = (rounds[R - 1].games.filter(g => g.kind === 'third')[0] || {});
    return { rounds, champion, runnerUp, third: third.winner ? (third[third.winner] || {}).team : '' };
  };

  // Who plays whom in a week: regular season from the schedule, playoff weeks from the bracket, and everyone who
  // isn't in a bracket game paired up by standings (just for fun; points count for total points either way)
  SE.weekGames = (s, week, schedule, bracket, standings) => {
    if (week < s.playoffs.startWeek) return ((schedule || {})[week] || []).map(g => ({ a: g[0], b: g[1], kind: 'regular' }));
    const out = [], busy = {};
    ((bracket && bracket.rounds) || []).forEach(r => {
      if (r.weeks.indexOf(week) < 0) return;
      r.games.forEach(g => {
        if (g.a && g.b && g.a.team && g.b.team) { out.push({ a: g.a.team, b: g.b.team, kind: g.kind, round: r.name }); busy[g.a.team] = busy[g.b.team] = 1; }
        else [g.a, g.b].forEach(x => { if (x && x.team) busy[x.team] = 1; });
      });
    });
    if (s.playoffs.consolation !== false) {
      const rest = (standings || []).filter(r => !busy[r.id]).map(r => r.id);
      for (let i = 0; i + 1 < rest.length; i += 2) out.push({ a: rest[i], b: rest[i + 1], kind: 'consolation' });
    }
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
