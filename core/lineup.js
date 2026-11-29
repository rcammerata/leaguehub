/*
 * League engine, part 5: lineups. Who fits each spot, checking a lineup someone sets, players locking when their
 * game starts, the best lineup for a set of numbers (used for automatic lineups and for "bench counts" weeks).
 *
 * A roster is a list of { id, slot } (slot is a key from LH.settings.SLOTS: 'QB', 'FLEX', 'BN', 'IR', …).
 * `info(id)` gives a player's { pos, inj, tm } and `locked(id)` says whether his game has started.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings;
  const L = LH.lineup = {};

  L.fits = (pos, slotKey) => { const sl = S.SLOT[slotKey]; return !!sl && (sl.bench || sl.ir || (sl.fits || []).indexOf(pos) > -1); };
  L.irOk = (s, inj) => s.roster.irWho === 'ir' ? inj === 'IR' : ['O', 'IR', 'SSPD'].indexOf(inj) > -1;
  L.isStarter = (slotKey) => !!S.SLOT[slotKey] && !S.SLOT[slotKey].bench && !S.SLOT[slotKey].ir;

  // Checks a lineup change. `next` is the whole roster with new slots. Throws a plain-language message.
  // why(id), when given, says why a player can't move: 'over' (his game is over), 'week' (lineups locked for the week)
  L.check = (s, prev, next, info, locked, why) => {
    const prevSlot = U.byKey(prev, 'id');
    const counts = {};
    if (prev.length !== next.length || next.some(e => !prevSlot[e.id])) throw new Error('Your roster changed. Refresh and try again.');
    next.forEach(e => {
      const p = info(e.id) || {}, sl = S.SLOT[e.slot], was = prevSlot[e.id].slot;
      if (!sl) throw new Error('That isn’t a lineup spot.');
      if (e.slot !== was && locked(e.id)) {
        const nm = p.n || 'That player', w = why ? why(e.id) : '';
        throw new Error(w === 'week' ? 'Lineups locked when this week’s first game started, so ' + nm + ' stays in his spot until next week.'
          : w === 'over' ? nm + '’s game is over, so he stays in his spot until next week.' : nm + '’s game has started, so he stays in his spot until next week.');
      }
      if (!L.fits(p.pos, e.slot)) throw new Error((p.n || 'That player') + ' can’t play ' + S.slotLabel(s, e.slot) + '.');
      if (sl.ir && e.slot !== was && !L.irOk(s, p.inj)) throw new Error((p.n || 'That player') + ' can only go on IR when he’s ' + (s.roster.irWho === 'ir' ? 'on IR' : 'out, on IR, or suspended') + '.');
      counts[e.slot] = (counts[e.slot] || 0) + 1;
    });
    S.SLOTS.forEach(sl => {
      const max = sl.bench ? Infinity : (s.roster.slots[sl.key] || 0);
      if ((counts[sl.key] || 0) > max) throw new Error(max ? 'You can only have ' + U.plural(max, 'player') + ' at ' + S.slotLabel(s, sl.key) + '.' : 'Your league doesn’t use ' + S.slotLabel(s, sl.key) + '.');
    });
    // Someone who's locked keeps his spot, so nobody can take it
    return next;
  };

  // ---- Best assignment of players to the starting spots (the Hungarian method, so FLEX and friends come out right)
  const hungarian = (cost) => {   // rows ≤ columns; returns the column for each row, lowest total cost
    const n = cost.length, m = cost[0].length, INF = 1e18;
    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);
    for (let i = 1; i <= n; i++) {
      p[0] = i; let j0 = 0;
      const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);
      do {
        used[j0] = true;
        const i0 = p[j0]; let delta = INF, j1 = 0;
        for (let j = 1; j <= m; j++) {
          if (used[j]) continue;
          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }
          if (minv[j] < delta) { delta = minv[j]; j1 = j; }
        }
        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }
        j0 = j1;
      } while (p[j0] !== 0);
      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);
    }
    const out = new Array(n).fill(-1);
    for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;
    return out;
  };

  // Puts the players with the highest values into `slots` (starter keys, repeats allowed). Returns { id: slot } for
  // the players who start; everyone else sits. value(id) may return null for "don't start him".
  L.best = (slots, ids, info, value) => {
    if (!slots.length || !ids.length) return {};
    const BIG = 1e6, NO = 1e9;
    const cols = slots.length + ids.length;    // every starter spot, plus a bench seat for each player
    const cost = ids.map(id => {
      const p = info(id) || {}, val = value(id);
      const row = [];
      for (let j = 0; j < cols; j++) {
        if (j >= slots.length) { row.push(BIG); continue; }
        row.push(val == null || !L.fits(p.pos, slots[j]) ? NO : BIG - val - 1e-6);   // a hair better than sitting
      }
      return row;
    });
    const pick = hungarian(cost), out = {};
    pick.forEach((j, i) => { if (j > -1 && j < slots.length && cost[i][j] < NO) out[ids[i]] = slots[j]; });
    // Equal totals can come out more than one way: put the better player in the narrower spot (RB over FLEX)
    const width = (k) => (S.SLOT[k].fits || []).length, starters = Object.keys(out);
    for (let pass = 0; pass < 5; pass++) {
      let swapped = false;
      starters.forEach(x => starters.forEach(y => {
        const sx = out[x], sy = out[y];
        if (x === y || width(sx) >= width(sy)) return;
        const px = info(x) || {}, py = info(y) || {};
        if (L.fits(px.pos, sy) && L.fits(py.pos, sx) && U.num(value(y)) > U.num(value(x))) { out[x] = sy; out[y] = sx; swapped = true; }
      }));
      if (!swapped) break;
    }
    return out;
  };

  // Sets the best lineup by `value` without moving anyone who's locked. Returns the new roster.
  L.autoSet = (s, roster, info, locked, value) => {
    const open = S.starterSlots(s).slice();
    const out = roster.map(e => Object.assign({}, e));
    out.forEach(e => { if (locked(e.id) && L.isStarter(e.slot)) open.splice(open.indexOf(e.slot), 1); });
    const free = out.filter(e => !locked(e.id) && e.slot !== 'IR');
    const best = L.best(open, free.map(e => e.id), info, id => { const p = info(id) || {}; return p.out ? null : value(id); });
    free.forEach(e => { e.slot = best[e.id] || 'BN'; });
    return out;
  };

  // "Bench counts" weeks: the best possible lineup from everyone not on IR. Returns { starters: { id: slot }, total }.
  L.bestBall = (s, roster, info, points) => {
    const ids = roster.filter(e => e.slot !== 'IR').map(e => e.id);
    const best = L.best(S.starterSlots(s), ids, info, id => U.num(points(id)));
    return { starters: best, total: U.round(U.sum(Object.keys(best), id => U.num(points(id))), 2) };
  };

  // The starters as a list in lineup order, with empty spots: [{ slot, id|null }]
  L.ordered = (s, starters) => {
    const left = Object.keys(starters).slice();
    return S.starterSlots(s).map(slot => {
      const i = left.findIndex(id => starters[id] === slot);
      const id = i > -1 ? Number(left.splice(i, 1)[0]) : null;
      return { slot, id };
    });
  };
  L.startersOf = (roster) => { const o = {}; roster.forEach(e => { if (L.isStarter(e.slot)) o[e.id] = e.slot; }); return o; };
})(typeof globalThis !== 'undefined' ? globalThis : this);
