/*
 * League engine, part 3: scoring. Points = each stat × the league's points for it, the same way ESPN does it,
 * using ESPN's stat numbers (yardage buckets like "Every 25 Passing Yards" and the defense's points-allowed tiers
 * come from ESPN already counted, so nothing is rounded twice).
 * Partial points (each category the league turns on): a stat counted in steps counts every yard instead
 * (251 passing yards at 1 point per 25 is 10.04, not 10), a field goal is worth its distance ÷ 10 (a 45-yarder is
 * 4.5), and a defense's yards or points allowed slide evenly between the tiers instead of jumping.
 * Points scored are never rounded up: each stat's points go down to the league's decimal places (1 or 2), so the
 * points on a player card always add up to his score, and his score to the team's.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const SC = LH.scoring = {};
  // statId → [label, group]
  SC.STATS = {"0":["Each Pass Attempted","Passing"],"1":["Each Pass Completed","Passing"],"2":["Each Incomplete Pass","Passing"],"3":["Passing Yards","Passing"],"4":["TD Pass","Passing"],"5":["Every 5 Passing Yards","Passing"],"6":["Every 10 Passing Yards","Passing"],"7":["Every 20 Passing Yards","Passing"],"8":["Every 25 Passing Yards","Passing"],"9":["Every 50 Passing Yards","Passing"],"10":["Every 100 Passing Yards","Passing"],"11":["Every 5 Pass Completions","Passing"],"12":["Every 10 Pass Completions","Passing"],"13":["Every 5 Pass Incompletions","Passing"],"14":["Every 10 Pass Incompletions","Passing"],"15":["40+ Yard TD Pass Bonus","Passing"],"16":["50+ Yard TD Pass Bonus","Passing"],"17":["300-399 Yard Passing Game","Passing"],"18":["400+ Yard Passing Game","Passing"],"19":["2pt Passing Conversion","Passing"],"20":["Interceptions Thrown","Passing"],"21":["Passing Completion Pct","Passing"],"22":["Passing Yards per Game","Passing"],"23":["Rushing Attempts","Rushing"],"24":["Rushing Yards","Rushing"],"25":["TD Rush","Rushing"],"26":["2pt Rushing Conversion","Rushing"],"27":["Every 5 Rushing Yards","Rushing"],"28":["Every 10 Rushing Yards","Rushing"],"29":["Every 20 Rushing Yards","Rushing"],"30":["Every 25 Rushing Yards","Rushing"],"31":["Every 50 Rushing Yards","Rushing"],"32":["Every 100 Rushing Yards","Rushing"],"33":["Every 5 Rush Attempts","Rushing"],"34":["Every 10 Rush Attempts","Rushing"],"35":["40+ Yard TD Rush Bonus","Rushing"],"36":["50+ Yard TD Rush Bonus","Rushing"],"37":["100-199 Yard Rushing Game","Rushing"],"38":["200+ Yard Rushing Game","Rushing"],"39":["Rushing Yards per Attempt","Rushing"],"40":["Rushing Yards per Game","Rushing"],"41":["Receptions","Receiving"],"42":["Receiving Yards","Receiving"],"43":["TD Reception","Receiving"],"44":["2pt Receiving Conversion","Receiving"],"45":["40+ Yard TD Rec Bonus","Receiving"],"46":["50+ Yard TD Rec Bonus","Receiving"],"47":["Every 5 Receiving Yards","Receiving"],"48":["Every 10 Receiving Yards","Receiving"],"49":["Every 20 Receiving Yards","Receiving"],"50":["Every 25 Receiving Yards","Receiving"],"51":["Every 50 Receiving Yards","Receiving"],"52":["Every 100 Receiving Yards","Receiving"],"53":["Each Reception","Receiving"],"54":["Every 5 Receptions","Receiving"],"55":["Every 10 Receptions","Receiving"],"56":["100-199 Yard Receiving Game","Receiving"],"57":["200+ Yard Receiving Game","Receiving"],"58":["Receiving Target","Receiving"],"59":["Receiving Yards After Catch","Receiving"],"60":["Receiving Yards per Catch","Receiving"],"61":["Receiving Yards per Game","Receiving"],"62":["Total 2pt Conversions","Other"],"63":["Fumble Recovered for TD","Other"],"64":["Sacked","Other"],"65":["Passing Fumbles","Other"],"66":["Rushing Fumbles","Other"],"67":["Receiving Fumbles","Other"],"68":["Total Fumbles","Other"],"69":["Passing Fumbles Lost","Other"],"70":["Rushing Fumbles Lost","Other"],"71":["Receiving Fumbles Lost","Other"],"72":["Total Fumbles Lost","Other"],"73":["Total Turnovers","Other"],"74":["FG Made (50+ Yards)","Kicking"],"75":["FG Attempted (50+ Yards)","Kicking"],"76":["FG Missed (50+ Yards)","Kicking"],"77":["FG Made (40-49 Yards)","Kicking"],"78":["FG Attempted (40-49 Yards)","Kicking"],"79":["FG Missed (40-49 Yards)","Kicking"],"80":["FG Made (0-39 Yards)","Kicking"],"81":["FG Attempted (0-39 Yards)","Kicking"],"82":["FG Missed (0-39 Yards)","Kicking"],"83":["Total FG Made","Kicking"],"84":["Total FG Attempted","Kicking"],"85":["Total FG Missed","Kicking"],"86":["Each PAT Made","Kicking"],"87":["Each PAT Attempted","Kicking"],"88":["Each PAT Missed","Kicking"],"89":["0 Points Allowed","Team Defense"],"90":["1-6 Points Allowed","Team Defense"],"91":["7-13 Points Allowed","Team Defense"],"92":["14-17 Points Allowed","Team Defense"],"93":["Blocked Punt or FG Return for TD","Team Defense"],"94":["Fumble or INT Return for TD","Team Defense"],"95":["Each Interception","Team Defense"],"96":["Each Fumble Recovered","Team Defense"],"97":["Blocked Punt, PAT or FG","Team Defense"],"98":["Each Safety","Team Defense"],"99":["Each Sack","Team Defense"],"100":["1/2 Sack","Team Defense"],"101":["Kickoff Return TD","Team Defense"],"102":["Punt Return TD","Team Defense"],"103":["Interception Return TD","Team Defense"],"104":["Fumble Return TD","Team Defense"],"105":["Total Return TD","Team Defense"],"106":["Each Fumble Forced","Team Defense"],"107":["Assisted Tackles","Team Defense"],"108":["Solo Tackles","Team Defense"],"109":["Total Tackles","Team Defense"],"110":["Every 3 Total Tackles","Team Defense"],"111":["Every 5 Total Tackles","Team Defense"],"112":["Stuffs","Team Defense"],"113":["Passes Defensed","Team Defense"],"114":["Kickoff Return Yards","Team Defense"],"115":["Punt Return Yards","Team Defense"],"116":["Every 10 Kickoff Return Yards","Team Defense"],"117":["Every 25 Kickoff Return Yards","Team Defense"],"118":["Every 10 Punt Return Yards","Team Defense"],"119":["Every 25 Punt Return Yards","Team Defense"],"120":["Points Allowed","Team Defense"],"121":["18-21 Points Allowed","Team Defense"],"122":["22-27 Points Allowed","Team Defense"],"123":["28-34 Points Allowed","Team Defense"],"124":["35-45 Points Allowed","Team Defense"],"125":["46+ Points Allowed","Team Defense"],"126":["Points Allowed per Game","Team Defense"],"127":["Yards Allowed","Team Defense"],"128":["Less Than 100 Total Yards Allowed","Team Defense"],"129":["100-199 Total Yards Allowed","Team Defense"],"130":["200-299 Total Yards Allowed","Team Defense"],"131":["300-349 Total Yards Allowed","Team Defense"],"132":["350-399 Total Yards Allowed","Team Defense"],"133":["400-449 Total Yards Allowed","Team Defense"],"134":["450-499 Total Yards Allowed","Team Defense"],"135":["500-549 Total Yards Allowed","Team Defense"],"136":["550+ Total Yards Allowed","Team Defense"],"137":["Yards Allowed per Game","Team Defense"],"138":["Net Punts","Punting"],"139":["Punt Yards","Punting"],"140":["Punts Inside the 10","Punting"],"141":["Punts Inside the 20","Punting"],"142":["Blocked Punts","Punting"],"143":["Punts Returned","Punting"],"144":["Punt Return Yards","Punting"],"145":["Touchbacks","Punting"],"146":["Fair Catches","Punting"],"147":["Punt Average","Punting"],"148":["Punt Average 44.0+","Punting"],"149":["Punt Average 42.0-43.9","Punting"],"150":["Punt Average 40.0-41.9","Punting"],"151":["Punt Average 38.0-39.9","Punting"],"152":["Punt Average 36.0-37.9","Punting"],"153":["Punt Average 34.0-35.9","Punting"],"154":["Punt Average 33.9 or Less","Punting"],"155":["Team Win","Head Coach"],"156":["Team Loss","Head Coach"],"157":["Team Tie","Head Coach"],"158":["Points Scored","Head Coach"],"159":["Points Scored per Game","Head Coach"],"160":["Margin of Victory","Head Coach"],"161":["25+ Point Win Margin","Head Coach"],"162":["20-24 Point Win Margin","Head Coach"],"163":["15-19 Point Win Margin","Head Coach"],"164":["10-14 Point Win Margin","Head Coach"],"165":["5-9 Point Win Margin","Head Coach"],"166":["1-4 Point Win Margin","Head Coach"],"167":["1-4 Point Loss Margin","Head Coach"],"168":["5-9 Point Loss Margin","Head Coach"],"169":["10-14 Point Loss Margin","Head Coach"],"170":["15-19 Point Loss Margin","Head Coach"],"171":["20-24 Point Loss Margin","Head Coach"],"172":["25+ Point Loss Margin","Head Coach"],"173":["Margin of Victory per Game","Head Coach"],"174":["Winning Pct","Head Coach"],"175":["0-9 Yd TD Pass Bonus","Passing"],"176":["10-19 Yd TD Pass Bonus","Passing"],"177":["20-29 Yd TD Pass Bonus","Passing"],"178":["30-39 Yd TD Pass Bonus","Passing"],"179":["0-9 Yd TD Rush Bonus","Rushing"],"180":["10-19 Yd TD Rush Bonus","Rushing"],"181":["20-29 Yd TD Rush Bonus","Rushing"],"182":["30-39 Yd TD Rush Bonus","Rushing"],"183":["0-9 Yd TD Rec Bonus","Receiving"],"184":["10-19 Yd TD Rec Bonus","Receiving"],"185":["20-29 Yd TD Rec Bonus","Receiving"],"186":["30-39 Yd TD Rec Bonus","Receiving"],"187":["D/ST Points Allowed","Team Defense"],"188":["D/ST 0 Points Allowed","Team Defense"],"189":["D/ST 1-6 Points Allowed","Team Defense"],"190":["D/ST 7-13 Points Allowed","Team Defense"],"191":["D/ST 14-17 Points Allowed","Team Defense"],"192":["D/ST 18-21 Points Allowed","Team Defense"],"193":["D/ST 22-27 Points Allowed","Team Defense"],"194":["D/ST 28-34 Points Allowed","Team Defense"],"195":["D/ST 35-45 Points Allowed","Team Defense"],"196":["D/ST 46+ Points Allowed","Team Defense"],"197":["D/ST Points Allowed per Game","Team Defense"],"198":["FG Made (50-59 Yards)","Kicking"],"199":["FG Attempted (50-59 Yards)","Kicking"],"200":["FG Missed (50-59 Yards)","Kicking"],"201":["FG Made (60+ Yards)","Kicking"],"202":["FG Attempted (60+ Yards)","Kicking"],"203":["FG Missed (60+ Yards)","Kicking"],"204":["Offensive 2pt Return","Other"],"205":["Defensive 2pt Return","Other"],"206":["2pt Return","Other"],"207":["Offensive 1pt Safety","Other"],"208":["Defensive 1pt Safety","Other"],"209":["1pt Safety","Other"],"210":["Games Played","Other"],"211":["Passing First Down","Passing"],"212":["Rushing First Down","Rushing"],"213":["Receiving First Down","Receiving"],"214":["FG Made Yards","Kicking"],"215":["FG Missed Yards","Kicking"],"216":["FG Attempt Yards","Kicking"],"217":["Every 5 FG Made Yards","Kicking"],"218":["Every 10 FG Made Yards","Kicking"],"219":["Every 20 FG Made Yards","Kicking"],"220":["Every 25 FG Made Yards","Kicking"],"221":["Every 50 FG Made Yards","Kicking"],"222":["Every 100 FG Made Yards","Kicking"],"223":["Every 5 FG Missed Yards","Kicking"],"224":["Every 10 FG Missed Yards","Kicking"],"225":["Every 20 FG Missed Yards","Kicking"],"226":["Every 25 FG Missed Yards","Kicking"],"227":["Every 50 FG Missed Yards","Kicking"],"228":["Every 100 FG Missed Yards","Kicking"],"229":["Every 5 FG Attempt Yards","Kicking"],"230":["Every 10 FG Attempt Yards","Kicking"],"231":["Every 20 FG Attempt Yards","Kicking"],"232":["Every 25 FG Attempt Yards","Kicking"],"233":["Every 50 FG Attempt Yards","Kicking"],"234":["Every 100 FG Attempt Yards","Kicking"]};
  SC.GROUPS = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Other', 'Punting', 'Head Coach'];

  const base = {
    3: 0.04, 4: 4, 20: -2, 19: 2,                  // passing: yards, TD, interception, 2-pt
    24: 0.1, 25: 6, 26: 2,                         // rushing
    42: 0.1, 43: 6, 44: 2,                         // receiving
    72: -2, 63: 6,                                 // fumbles lost, fumble recovered for a TD
    80: 3, 77: 4, 198: 5, 201: 5, 85: -1, 86: 1,   // kicking: FG 0-39, 40-49, 50-59, 60+, missed FG, PAT
    99: 1, 95: 2, 96: 2, 97: 2, 98: 2,             // defense: sack, interception, fumble recovery, blocked kick, safety
    93: 6, 101: 6, 102: 6, 103: 6, 104: 6,         // defense TDs: blocked kick return, kickoff, punt, interception, fumble
    89: 5, 90: 4, 91: 3, 92: 1, 121: 0, 122: -1, 123: -3, 124: -5, 125: -5,               // points allowed
    128: 5, 129: 3, 130: 2, 131: 0, 132: -1, 133: -3, 134: -5, 135: -6, 136: -7           // yards allowed
  };
  const strip = (o) => { const out = {}; Object.keys(o).forEach(k => { if (o[k]) out[k] = o[k]; }); return out; };
  SC.PRESETS = {
    standard: strip(base),
    half: strip(Object.assign({}, base, { 53: 0.5 })),
    ppr: strip(Object.assign({}, base, { 53: 1 }))
  };

  // ---- Partial points, by category. A stat counted in steps → [the stat it's counted from, the step]
  SC.STEPS = { 5: [3, 5], 6: [3, 10], 7: [3, 20], 8: [3, 25], 9: [3, 50], 10: [3, 100], 11: [1, 5], 12: [1, 10], 13: [2, 5], 14: [2, 10],
    27: [24, 5], 28: [24, 10], 29: [24, 20], 30: [24, 25], 31: [24, 50], 32: [24, 100], 33: [23, 5], 34: [23, 10],
    47: [42, 5], 48: [42, 10], 49: [42, 20], 50: [42, 25], 51: [42, 50], 52: [42, 100], 54: [53, 5], 55: [53, 10],
    110: [109, 3], 111: [109, 5], 116: [114, 10], 117: [114, 25], 118: [115, 10], 119: [115, 25],
    217: [214, 5], 218: [214, 10], 219: [214, 20], 220: [214, 25], 221: [214, 50], 222: [214, 100],
    223: [215, 5], 224: [215, 10], 225: [215, 20], 226: [215, 25], 227: [215, 50], 228: [215, 100],
    229: [216, 5], 230: [216, 10], 231: [216, 20], 232: [216, 25], 233: [216, 50], 234: [216, 100] };
  // Field goals made by distance (0-39, 40-49, 50+, 50-59, 60+): with partial points, FG Made Yards ÷ 10 instead
  SC.FG_MADE = [80, 77, 74, 198, 201];
  // A defense's tiers: [statId, lowest, highest] (null: and up), and the stat they're counted from
  SC.TIERS = [
    { cat: 'yardsAllowed', from: 127, tiers: [[128, 0, 99], [129, 100, 199], [130, 200, 299], [131, 300, 349], [132, 350, 399], [133, 400, 449], [134, 450, 499], [135, 500, 549], [136, 550, null]] },
    { cat: 'pointsAllowed', from: 120, tiers: [[89, 0, 0], [90, 1, 6], [91, 7, 13], [92, 14, 17], [121, 18, 21], [122, 22, 27], [123, 28, 34], [124, 35, 45], [125, 46, null]] },
    { cat: 'pointsAllowed', from: 187, tiers: [[188, 0, 0], [189, 1, 6], [190, 7, 13], [191, 14, 17], [192, 18, 21], [193, 22, 27], [194, 28, 34], [195, 35, 45], [196, 46, null]] }
  ];
  // The checkboxes, in order
  SC.PARTIAL = [
    { key: 'passing', label: 'Passing', yards: 3, steps: [5, 6, 7, 8, 9, 10] },
    { key: 'rushing', label: 'Rushing', yards: 24, steps: [27, 28, 29, 30, 31, 32] },
    { key: 'receiving', label: 'Receiving', yards: 42, steps: [47, 48, 49, 50, 51, 52] },
    { key: 'kicking', label: 'Kicking' },
    { key: 'yardsAllowed', label: 'Defense yards allowed' },
    { key: 'pointsAllowed', label: 'Defense points allowed' },
    { key: 'returns', label: 'Defense returns and tackles', steps: [116, 117, 118, 119] }
  ];
  const CAT = {};
  [[5, 14, 'passing'], [27, 34, 'rushing'], [47, 55, 'receiving'], [110, 119, 'returns'], [217, 234, 'kicking']].forEach(r => { for (let k = r[0]; k <= r[1]; k++) if (SC.STEPS[k]) CAT[k] = r[2]; });
  const TIER_CAT = {};
  SC.TIERS.forEach(t => t.tiers.forEach(x => { TIER_CAT[x[0]] = t.cat; }));
  const FG = U.byKey(SC.FG_MADE, x => x);
  // Points along a defense's tiers: each tier's points count at its middle, and in between they slide evenly
  const slide = (t, items, v) => {
    const pts = t.tiers.map((x, i) => {
      const prev = t.tiers[i - 1], mid = x[2] != null ? (x[1] + x[2]) / 2 : x[1] + (prev ? (prev[2] - prev[1]) / 2 : 0);
      return [mid, Number(items[x[0]]) || 0];
    });
    if (v <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); }
    return pts[pts.length - 1][1];
  };
  // Each scoring stat's [statId, count, points] for one player's week, with partial points worked in (a stat counted in
  // steps shows as the stat it's counted from: 251 Passing Yards, 10.04 points). A projection keeps the tiers: ESPN
  // projects the chance of each one, and since each tier's points sit at its middle, that already is the slide's average.
  const parts = (stats, items, partial, proj) => {
    const P = U.clone(partial || {}), val = (k) => stats ? Number(stats[k]) || 0 : 0, out = [], row = {};
    const add = (id, count, pts, slid) => { if (row[id]) row[id][2] += pts; else { row[id] = slid ? [id, count, pts, 1] : [id, count, pts]; out.push(row[id]); } };
    if (proj) P.yardsAllowed = P.pointsAllowed = false;
    Object.keys(items || {}).map(Number).sort((a, b) => a - b).forEach(k => {
      const per = Number(items[k]) || 0;
      if (!per) return;
      if (SC.STEPS[k] && P[CAT[k]]) { const b = SC.STEPS[k][0]; add(b, val(b), val(b) / SC.STEPS[k][1] * per); return; }
      if ((FG[k] && P.kicking) || (TIER_CAT[k] && P[TIER_CAT[k]])) return;   // counted below
      add(k, val(k), val(k) * per);
    });
    if (P.kicking && SC.FG_MADE.some(k => Number((items || {})[k]))) add(214, val(214), val(214) / 10);
    // only for a defense that played (ESPN marks its tier, or the yards it allowed); a shutout's 0 points allowed is real
    SC.TIERS.forEach(t => { if (P[t.cat] && t.tiers.some(x => Number((items || {})[x[0]])) && (t.tiers.some(x => val(x[0]) > 0) || val(t.from) > 0)) add(t.from, val(t.from), slide(t, items, val(t.from)), true); });
    return out;
  };
  // The league's scoring settings ({ items, partial, decimals }), or just its points per stat
  const unpack = (sc) => sc && sc.items ? sc : { items: sc || {}, partial: null, decimals: null };

  // Fantasy points from one player's stats for one week ({ statId: value }) and the league's scoring. Points scored go
  // down to the league's decimal places, stat by stat; a projection (proj = true) keeps 2 decimals for adding up.
  SC.points = (stats, sc, proj) => {
    const c = unpack(sc), list = parts(stats, c.items, c.partial, proj);
    if (proj || !c.decimals) return U.round(U.sum(list, r => r[2]), 2);
    return U.round(U.sum(list, r => U.floorTo(r[2], c.decimals)), c.decimals);
  };
  // What each scoring stat was worth: [[statId, count, points], …], non-zero only, in ESPN's order (a fourth item, 1,
  // marks a defense's points slid between tiers, where points per yard means nothing)
  SC.breakdown = (stats, sc) => {
    const c = unpack(sc);
    return parts(stats, c.items, c.partial).map(r => [r[0], U.round(r[1], 2), c.decimals ? U.floorTo(r[2], c.decimals) : U.round(r[2], 2)].concat(r[3] ? [1] : [])).filter(r => r[2] !== 0);
  };
  // The stats a league's scoring reads (the ones it scores, plus what partial points count from)
  SC.needs = (sc) => {
    const items = unpack(sc).items, out = Object.keys(items).map(Number);
    out.forEach(k => { if (SC.STEPS[k]) out.push(SC.STEPS[k][0]); });
    if (SC.FG_MADE.some(k => items[k])) out.push(214);
    SC.TIERS.forEach(t => { if (t.tiers.some(x => items[x[0]])) { out.push(t.from); t.tiers.forEach(x => out.push(x[0])); } });
    return U.uniq(out);
  };
  // Whether points can come out with more decimal places than the league shows (so they're rounded down to them)
  SC.rounds = (sc) => {
    const c = unpack(sc), m = Math.pow(10, c.decimals || 2), P = c.partial || {};
    return SC.PARTIAL.some(x => P[x.key]) || Object.keys(c.items).some(k => Math.abs(c.items[k] * m - Math.round(c.items[k] * m)) > 1e-9);
  };
  // The short note beside each partial-points checkbox, from the league's own scoring
  SC.partialNote = (key, items) => {
    const c = SC.PARTIAL.filter(x => x.key === key)[0], it = items || {};
    if (key === 'kicking') return 'A 45-yard field goal is worth 4.5' + (it[77] && it[77] !== 4.5 ? ', not ' + it[77] : '');
    if (key === 'yardsAllowed' || key === 'pointsAllowed') return 'Points slide between the tiers instead of jumping';
    if (key === 'returns') return 'Every return yard and tackle counts';
    if (c.yards && it[c.yards] && !c.steps.some(k => it[k])) return 'Already counts every yard';
    const step = c.steps.filter(k => it[k])[0];
    return 'Every yard counts' + (step ? ', not just every ' + SC.STEPS[step][1] : '');
  };
  SC.label = (id) => (SC.STATS[id] || ['Stat ' + id])[0];
})(typeof globalThis !== 'undefined' ? globalThis : this);
