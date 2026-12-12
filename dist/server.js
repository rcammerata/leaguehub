/* League Hub server, built 2026-12-12 15:04. Made from core and server; edit those, not this. */
;
/*
 * League engine, part 1: shared helpers.
 * The engine runs in two places with the same code: the league's Google Apps Script (the server) and the
 * web app (the browser). Everything hangs off one global, LH, so the files can simply be joined together.
 * No modern-only syntax (no ?. or ??) so it runs on older phones and in Apps Script.
 */
(function (root) {
  const LH = root.LH = root.LH || {};
  const U = LH.util = {};

  U.round = (x, d) => {
    const m = Math.pow(10, d == null ? 2 : d), n = Number(x) || 0;
    return Math.round(n * m + (n >= 0 ? 1e-7 : -1e-7)) / m;
  };
  // Down to d decimal places, never up (12.38 → 12.3, −2.67 → −2.7); the nudge keeps 12.299999… (how computers add
  // 12.2 + 0.1) from becoming 12.2, and "+ 0" keeps −0 from showing as "−0.0"
  U.floorTo = (x, d) => { const m = Math.pow(10, d == null ? 1 : d), n = Number(x) || 0; return Math.floor(n * m + 1e-6) / m + 0; };
  // Points as shown everywhere: the league's decimal places (1 unless it picked 2), and points scored are never rounded
  // up; projections and averages (near = true) go to the nearest ("103.7", "1,181.3")
  U.pts = (x, d, near) => {
    const dd = d === 2 ? 2 : 1, v = near ? U.round(x, dd) + 0 : U.floorTo(x, dd);
    return v.toLocaleString('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd });
  };
  U.num = (x) => { const n = Number(x); return isFinite(n) ? n : 0; };
  U.clone = (x) => x == null ? x : JSON.parse(JSON.stringify(x));
  U.sum = (list, fn) => (list || []).reduce((s, x) => s + (fn ? fn(x) : x), 0);
  U.byKey = (list, key) => { const o = {}; (list || []).forEach(x => { o[typeof key === 'function' ? key(x) : x[key]] = x; }); return o; };
  U.groupBy = (list, key) => { const o = {}; (list || []).forEach(x => { const k = typeof key === 'function' ? key(x) : x[key]; (o[k] = o[k] || []).push(x); }); return o; };
  U.clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  U.uniq = (list) => list.filter((x, i) => list.indexOf(x) === i);
  U.shuffle = (list, rand) => { const a = list.slice(), r = rand || Math.random; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  // Deterministic random numbers (schedules and coin flips must come out the same every time)
  U.seeded = (seed) => { let s = 0; String(seed).split('').forEach(c => { s = (s * 31 + c.charCodeAt(0)) >>> 0; }); s = s || 1;
    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
  U.id = (prefix) => (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));
  U.money = (n) => (n < 0 ? '−$' : '$') + Math.abs(U.round(n, 2)).toLocaleString('en-US', { minimumFractionDigits: Math.abs(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
  U.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  U.deepGet = (o, path, dflt) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length; i++) { if (x == null) return dflt; x = x[parts[i]]; } return x == null ? dflt : x; };
  U.deepSet = (o, path, v) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length - 1; i++) { if (x[parts[i]] == null || typeof x[parts[i]] !== 'object') x[parts[i]] = {}; x = x[parts[i]]; } x[parts[parts.length - 1]] = v; return o; };
  // Fills in anything missing from `dflt` without touching what's there (settings saved by an older version)
  U.defaults = (o, dflt) => {
    if (o == null) return U.clone(dflt);
    if (typeof dflt !== 'object' || dflt == null || Array.isArray(dflt)) return o;
    Object.keys(dflt).forEach(k => { o[k] = (k in o) ? U.defaults(o[k], dflt[k]) : U.clone(dflt[k]); });
    return o;
  };

  // ---- Eastern time without a time-zone library (the NFL runs on it). DST: 2nd Sunday of March to 1st Sunday of Nov.
  const HOUR = 3600000, DAY = 24 * HOUR;
  U.HOUR = HOUR; U.DAY = DAY; U.MIN = 60000;
  const nthSunday = (y, month, n) => { const d = new Date(Date.UTC(y, month, 1)); const first = (7 - d.getUTCDay()) % 7; return 1 + first + (n - 1) * 7; };
  U.etOffset = (ms) => {   // hours to add to UTC to get Eastern time (−4 in summer, −5 in winter)
    const y = new Date(ms).getUTCFullYear();
    const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7);      // 2 AM EST = 7 UTC
    const end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6);      // 2 AM EDT = 6 UTC
    return ms >= start && ms < end ? -4 : -5;
  };
  U.et = (ms) => {          // { y, m (1-12), d, h, min, dow (0 = Sunday) } in Eastern time
    const t = new Date(ms + U.etOffset(ms) * HOUR);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes(), dow: t.getUTCDay() };
  };
  U.etToMs = (y, m, d, h, min) => {   // Eastern wall-clock time → ms
    const guess = Date.UTC(y, m - 1, d, h, min || 0) + 5 * HOUR;
    const off = U.etOffset(guess);
    return Date.UTC(y, m - 1, d, h, min || 0) - off * HOUR;
  };
  // The next time it's `dow` (0 = Sunday) at `hour` Eastern, at or after ms
  U.nextEt = (ms, dow, hour) => {
    const p = U.et(ms);
    for (let i = 0; i < 8; i++) {
      const day = new Date(Date.UTC(p.y, p.m - 1, p.d + i));
      if (day.getUTCDay() !== dow) continue;
      const t = U.etToMs(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, 0);
      if (t >= ms) return t;
    }
    return ms + 7 * DAY;
  };
  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  U.DOW = DOW;
  U.when = (ms, opts) => {  // "Sun 1:00 PM", or with { date: true } "Sun, Nov 29, 1:00 PM"
    if (!ms) return '';
    const p = U.et(ms), h = p.h % 12 || 12, mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1];
    const time = h + ':' + String(p.min).padStart(2, '0') + ' ' + (p.h < 12 ? 'AM' : 'PM');
    return DOW[p.dow].slice(0, 3) + (opts && opts.date ? ', ' + mon + ' ' + p.d + ',' : '') + ' ' + time;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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

;
/*
 * League engine, part 4: logos and colors. A logo is one of:
 *   { type: 'preset', value: 'trophy' }              a built-in icon on the league's color
 *   { type: 'initials', value: 'NL', color: '#…' }   letters on a colored badge (the default for teams)
 *   { type: 'emoji', value: '🦅', color: '#…' }      an emoji on a colored badge
 *   { type: 'url', value: 'https://…' }              a link to a picture
 * The same description draws the logo in the app, the browser tab, the home-screen icon and notifications.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const B = LH.brand = {};

  // Simple icons on a 64×64 grid (white on the badge color)
  B.ICONS = {
    trophy: '<path d="M20 12h24v8c0 9-5 15-12 16-7-1-12-7-12-16z"/><path d="M20 15h-7c0 8 3 12 9 13M44 15h7c0 8-3 12-9 13" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M28 36h8v8h-8zM22 46h20v6H22z"/>',
    football: '<ellipse cx="32" cy="32" rx="22" ry="13" transform="rotate(-35 32 32)"/><path d="M24 40l16-16M27 31l3 3M30 28l3 3M33 25l3 3M36 34l-3-3" stroke="#BADGE" stroke-width="2.5" stroke-linecap="round"/>',
    helmet: '<path d="M12 36c0-14 10-23 23-23 10 0 17 6 17 15v6H38v9H20c-5 0-8-3-8-7z"/><path d="M38 34h16v4H44v8h-4" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle cx="30" cy="30" r="3" fill="#BADGE"/>',
    shield: '<path d="M32 8l20 7v14c0 13-8 22-20 27-12-5-20-14-20-27V15z"/>',
    star: '<path d="M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16L9 25l16-2z"/>',
    crown: '<path d="M10 22l11 9 11-15 11 15 11-9-5 24H15z"/><path d="M15 50h34v5H15z"/>',
    bolt: '<path d="M36 6L14 36h14l-4 22 22-30H32z"/>',
    flame: '<path d="M32 6c3 10 14 14 14 28a14 14 0 01-28 0c0-7 4-11 7-14 0 5 2 8 5 9-2-8 0-16 2-23z"/>',
    goalpost: '<path d="M18 10v20h28V10M32 30v24" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    target: '<circle cx="32" cy="32" r="22" fill="none" stroke="#fff" stroke-width="5"/><circle cx="32" cy="32" r="12" fill="none" stroke="#fff" stroke-width="5"/><circle cx="32" cy="32" r="4"/>',
    mountain: '<path d="M6 52l18-30 10 15 7-10 17 25z"/>',
    anchor: '<circle cx="32" cy="14" r="5" fill="none" stroke="#fff" stroke-width="4"/><path d="M32 19v34M22 28h20M12 38c2 9 10 15 20 15s18-6 20-15" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
  };
  B.ICON_NAMES = Object.keys(B.ICONS);
  B.EMOJI = ['🦅', '🐻', '🦁', '🐺', '🐯', '🦈', '🐍', '🐝', '🦬', '🐴', '🐶', '🐱', '🔥', '⚡', '💀', '👑', '🍀', '🚀', '🍕', '🍺', '💰', '🎯', '🏆', '🏈'];
  B.COLORS = ['#ffb612', '#e4572e', '#c0392b', '#d81b60', '#8e44ad', '#5e35b1', '#1e88e5', '#00897b', '#2e7d32', '#7cb342', '#6d4c41', '#546e7a'];

  B.rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffb612; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  B.hex = (rgb) => '#' + rgb.map(x => U.clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
  B.mix = (a, b, t) => { const x = B.rgb(a), y = B.rgb(b); return B.hex(x.map((v, i) => v + (y[i] - v) * t)); };
  B.luminance = (hex) => { const c = B.rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  B.contrast = (a, b) => { const x = B.luminance(a), y = B.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // Hue (0-360) and how colorful a color is (0-1)
  B.hsl = (hex) => {
    const [r, g, b] = B.rgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    if (!d) return [0, 0, l];
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
  };
  // 'red' or 'green' when a league color could be mistaken for "down" or "up"
  B.kind = (hex) => {
    const [h, s] = B.hsl(hex);
    if (s < 0.3) return '';
    if (h < 22 || h >= 325) return 'red';
    if (h >= 75 && h < 180) return 'green';
    return '';
  };
  B.textOn = (bg) => B.contrast(bg, '#111111') >= B.contrast(bg, '#ffffff') ? '#111111' : '#ffffff';
  // A version of the color that reads well as text on a dark or light page
  B.readable = (color, pageBg) => {
    let c = color;
    for (let i = 0; i < 10 && B.contrast(c, pageBg) < 4.5; i++) c = B.mix(c, B.luminance(pageBg) < 0.5 ? '#ffffff' : '#000000', 0.15);
    return c;
  };

  B.initials = (name) => {
    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    return (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 3).map(w => /^\d+$/.test(w) ? w : w[0]).join('').slice(0, 3)).toUpperCase();
  };

  // Checks a logo someone picked; throws a plain message when it can't be used
  // An edition's own logo shapes (like a league's own letter), drawn on a 64 by 64 square
  B.marks = () => Object.assign({}, ((root.LH_CONFIG || {}).product || {}).marks, (root.LH.PRODUCT || {}).marks);
  B.cleanImage = (v) => {
    if (!v || typeof v !== 'object') throw new Error('Pick a logo.');
    const color = v.color && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : undefined;
    if (v.type === 'preset') { if (!B.ICONS[v.value]) throw new Error('Pick one of the logos.'); return { type: 'preset', value: v.value, color }; }
    if (v.type === 'mark') { if (!B.marks()[v.value]) throw new Error('Pick one of the logos.'); return { type: 'mark', value: v.value, color }; }
    if (v.type === 'stored') return { type: 'stored', value: String(v.value || '').replace(/[^0-9]/g, '').slice(0, 16), color };
    if (v.type === 'initials') { const t = String(v.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(); if (!t) throw new Error('Type 1 to 3 letters.'); return { type: 'initials', value: t, color }; }
    if (v.type === 'emoji') { const t = String(v.value || '').trim(); if (!t || t.length > 8) throw new Error('Pick an emoji.'); return { type: 'emoji', value: t, color }; }
    if (v.type === 'url') {
      const u = String(v.value || '').trim();
      if (!/^https:\/\/[^\s"'<>]+$/i.test(u) || u.length > 600) throw new Error('Paste a link that starts with https:// (right-click a picture online and choose "Copy image address").');
      return { type: 'url', value: u };
    }
    throw new Error('Pick a logo.');
  };

  // The logo as an SVG picture (not for 'url' logos, which are just the link)
  B.svg = (logo, fallbackColor, size) => {
    const lg = logo || { type: 'preset', value: 'trophy' };
    const bg = lg.color || fallbackColor || '#ffb612', fg = B.textOn(bg);
    const s = size || 64;
    let inner;
    if (lg.type === 'initials') {
      const t = U.esc(lg.value || '?'), fs = t.length >= 3 ? 22 : t.length === 2 ? 28 : 34;
      inner = '<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="Archivo,Arial,Helvetica,sans-serif" font-weight="800" font-size="' + fs + '" fill="' + fg + '">' + t + '</text>';
    } else if (lg.type === 'emoji') {
      inner = '<text x="32" y="35" text-anchor="middle" dominant-baseline="central" font-size="36">' + U.esc(lg.value) + '</text>';
    } else if (lg.type === 'mark' && B.marks()[lg.value]) {
      inner = '<g fill="' + fg + '" stroke="none">' + B.marks()[lg.value] + '</g>';
    } else {
      inner = '<g fill="' + fg + '" stroke="none">' + (B.ICONS[lg.value] || B.ICONS.trophy).replace(/#fff/g, fg).replace(/#BADGE/g, bg) + '</g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + s + '" height="' + s + '"><rect width="64" height="64" rx="14" fill="' + bg + '"/>' + inner + '</svg>';
  };
  B.dataUrl = (logo, fallbackColor) => logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(B.svg(logo && logo.type === 'stored' ? null : logo, fallbackColor));
  B.teamLogo = (team, leagueColor) => team && team.logo ? team.logo : { type: 'initials', value: B.initials(team && team.name), color: leagueColor };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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
      { key: 'display.holdHour', label: 'Time', type: 'choice', options: HOURS, dflt: 17, when: 'display.holdLastWeek=true' }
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
      { key: 'money.keeperFees', label: 'Keeper fee by last year’s round', type: 'fees', dflt: [], when: 'money.enabled=true', help: 'Round 1 first. A player kept last year counts as round 1.' },
      { key: 'money.freeMoves', label: 'Free pickups per team', type: 'number', min: 0, max: 100, dflt: 0, when: 'money.enabled=true' },
      { key: 'money.moveFee', label: 'Fee per pickup after that', type: 'money', dflt: 0, when: 'money.enabled=true' },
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
    playoffs: { startWeek: null },       // worked out from regular season weeks unless set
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
    if (!out.playoffs.startWeek) out.playoffs.startWeek = out.schedule.startWeek + out.schedule.regularWeeks;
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

;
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
        throw new Error(w === 'week' ? 'Lineups locked when this week’s first game started, so ' + nm + ' stays in place until next week.'
          : w === 'over' ? nm + '’s game is over, so they stay in place until next week.' : nm + '’s game has started, so they stay in place until next week.');
      }
      if (!L.fits(p.pos, e.slot)) throw new Error((p.n || 'That player') + ' can’t play ' + S.slotLabel(s, e.slot) + '.');
      if (sl.ir && e.slot !== was && !L.irOk(s, p.inj)) throw new Error((p.n || 'That player') + ' can only go on IR when they’re ' + (s.roster.irWho === 'ir' ? 'on IR' : 'out, on IR, or suspended') + '.');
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

;
/*
 * League engine, part 6: live projections and win probability (checked against ESPN's own numbers).
 *   Offense:  live = points so far + (share of game left × projection)
 *   Defense:  live = (1 − share left) × points so far + share left × projection, plus a small mid-game bump
 *   Team:     the starters' live numbers added up, never below the points already scored (unless a defense is
 *             still playing, since a defense can lose points)
 *   Win %:    each team's final is a bell curve around its live projection that can't go below its floor; the spread
 *             starts wide before anyone plays and narrows to each position's own swing as the games are played.
 * A player row here is { pos, a (points so far), p (projection for the week), r (share of his game left, 0 to 1) }.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const V = LH.live = {};
  V.DST_BIAS = 0.25; V.TAPER = 0.12;
  V.WP_K = 1.15;
  V.SPREAD = { QB: 0.37, RB: 0.6, WR: 0.65, TE: 0.7, K: 0.5, DST: 0.85 };
  V.FLOOR = { QB: -4, RB: -2, WR: -2, TE: -2, K: -1 };

  const plateau = (x, a) => {
    a = U.clamp(a, 0, 0.5); x = U.clamp(x, 0, 1);
    if (a === 0) return x > 0 && x < 1 ? 1 : 0;
    if (x < a) return 0.5 * (1 - Math.cos(Math.PI * (x / a)));
    if (x > 1 - a) return 0.5 * (1 - Math.cos(Math.PI * ((1 - x) / a)));
    return 1;
  };
  const left = (p) => p.r == null ? 1 : U.clamp(U.num(p.r), 0, 1);

  V.player = (p) => {
    const A = U.num(p.a), P = U.num(p.p), r = left(p);
    if (p.pos !== 'DST') return A + r * P;
    let live = (1 - r) * A + r * P;
    if (p.started && r > 0 && r < 1) live += V.DST_BIAS * plateau(1 - r, V.TAPER);
    return live;
  };
  // { actual, proj } for a list of starters
  V.team = (starters) => {
    let actual = 0, proj = 0, defensePlaying = false;
    (starters || []).forEach(p => {
      actual += U.num(p.a); proj += V.player(p);
      if (p.pos === 'DST' && p.started && left(p) > 0) defensePlaying = true;
    });
    return { actual: U.round(actual, 2), proj: U.round(defensePlaying ? proj : Math.max(actual, proj), 2) };
  };

  const normCdf = (z) => {
    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  };
  V.normCdf = normCdf;
  const variance = (starters, w) => U.sum(starters, p => { const c = V.SPREAD[p.pos] || 0.65; return Math.pow((c + (V.WP_K - c) * w * w) * U.num(p.p), 2) * left(p); });
  const floor = (actual, starters) => (starters || []).reduce((f, p) => {
    if (!(left(p) > 0)) return f;
    const lose = p.pos === 'DST' ? null : V.FLOOR[p.pos];
    return lose == null ? -Infinity : f + lose;
  }, U.num(actual));

  // Chance team A beats team B. a and b are { actual, proj, final, starters: [player rows] }.
  V.winProb = (a, b) => {
    if (a.final && b.final) return a.actual > b.actual ? 1 : a.actual < b.actual ? 0 : 0.5;
    const all = U.num(a.proj) + U.num(b.proj);
    const leftPts = U.sum((a.starters || []).concat(b.starters || []), p => U.num(p.p) * left(p));
    const w = all > 0 ? U.clamp(leftPts / all, 0, 1) : 1;
    const A = { m: U.num(a.proj), s: Math.sqrt(variance(a.starters || [], w)), f: floor(a.actual, a.starters) };
    const B = { m: U.num(b.proj), s: Math.sqrt(variance(b.starters || [], w)), f: floor(b.actual, b.starters) };
    const sd = Math.sqrt(A.s * A.s + B.s * B.s), diff = A.m - B.m;
    if (sd < 0.01) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
    const above = (t, x) => {
      if (t.s < 0.01) return t.m > x ? 1 : 0;
      if (x <= t.f) return 1;
      return (1 - normCdf((x - t.m) / t.s)) / Math.max(1e-12, 1 - normCdf((t.f - t.m) / t.s));
    };
    if ((A.f - A.m) / (A.s || 1) < -8 && (B.f - B.m) / (B.s || 1) < -8) return normCdf(diff / sd);
    if (B.s < 0.01) return above(A, B.m);
    if (A.s < 0.01) return 1 - above(B, A.m);
    const lo = Math.max(B.f, B.m - 8 * B.s), hi = B.m + 8 * B.s, n = 400, h = (hi - lo) / n;
    const zb = Math.max(1e-12, 1 - normCdf((lo - B.m) / B.s));
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const t = lo + i * h, z = (t - B.m) / B.s;
      sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * (Math.exp(-z * z / 2) / (2.5066283 * B.s * zb)) * above(A, t);
    }
    return U.clamp(sum * h / 3, 0, 1);
  };
  // The number shown: 1–99 until both teams are done
  V.shownPct = (prob, done) => { const p = Math.round(prob * 100); return done ? p : U.clamp(p, 1, 99); };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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
        if (!a && !b) { next.push(null); continue; }   // (an empty part of the bracket)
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

;
/*
 * League engine, part 8: player moves. Free-agent pickups, drops, waiver claims and processing, trades, pickup limits
 * and fees, and commissioner moves. Everything works on the league's state object:
 *   st.rosters  { teamId: [{ id, slot, at, how }] }
 *   st.waivers  { playerId: { until, from, at, byeDrop: { team, week } } }   (players on waivers)
 *   st.claims   [{ id, team, add, drop, bid, rank, at, status, note }]
 *   st.trades   [{ id, from, to, give, get, dropFrom, dropTo, status, at, … }]
 *   st.tx       [{ id, at, week, type, team, adds, drops, fee, by, note }]   (the transaction log)
 *   st.faab     { teamId: dollars left }    st.order [teamIds] (waiver priority, first = first in line)
 * ctx has info(id) → { n, pos, inj, tm }, locked(id) → game started this week, byeWeek(id), now, week, by (user id).
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup;
  const M = LH.moves = {};

  M.init = (st, s, teams) => {
    st.rosters = st.rosters || {}; st.waivers = st.waivers || {}; st.claims = st.claims || []; st.trades = st.trades || []; st.tx = st.tx || [];
    st.faab = st.faab || {}; st.order = st.order && st.order.length ? st.order : teams.map(t => t.id);
    teams.forEach(t => { st.rosters[t.id] = st.rosters[t.id] || []; if (st.faab[t.id] == null) st.faab[t.id] = s.waivers.budget; });
    return st;
  };
  M.owner = (st, pid) => { const ids = Object.keys(st.rosters); for (let i = 0; i < ids.length; i++) if (st.rosters[ids[i]].some(e => String(e.id) === String(pid))) return ids[i]; return ''; };
  // The next time waivers are processed, at or after `ms` (every day at the league's hour, Eastern time)
  M.nextRun = (s, ms) => { const p = U.et(ms); let t = U.etToMs(p.y, p.m, p.d, s.waivers.hour, 0); if (t < ms) t += U.DAY; return t; };
  // 'free', 'waivers' or the team that has him
  // Waivers by the week, like ESPN (its defaults: a 1-day waiver period, run each morning about 3 AM Eastern): when a
  // week rolls over (Tuesday 3 AM), every player nobody has is on waivers until the first run a waiver period later,
  // Wednesday's 3 AM run with the usual settings, whether or not he played that week (a kicker on his bye too), so
  // every team gets a fair shot at them. And a player whose game has started is on waivers (no picking him up after he
  // scored) until that same run after his week. ctx.rollover(week) comes from the NFL calendar; without it, the next run.
  M.clearsAfter = (s, week, ctx) => {
    const days = Math.max(0, Number(s.waivers.days) || 0), r = ctx.rollover ? ctx.rollover(week) : 0;
    return r ? M.nextRun(s, r + days * U.DAY) : 0;
  };
  M.lockUntil = (s, pid, ctx) => {
    if (s.waivers.gameLock && ctx.locked(pid)) return M.clearsAfter(s, ctx.week, ctx) || M.nextRun(s, ctx.now);
    if (Number(s.waivers.days) > 0 && ctx.week > 1) { const t = M.clearsAfter(s, ctx.week - 1, ctx); if (t > ctx.now) return t; }
    return 0;
  };
  M.status = (st, s, pid, ctx) => {
    const team = M.owner(st, pid);
    if (team) return team;
    if (st.held && st.held[pid]) return 'held';   // a kicker or defense on a bye-week swap: held for his team
    return M.waiverUntil(st, s, pid, ctx) > ctx.now ? 'waivers' : 'free';
  };
  // When a player on waivers can be picked up: the later of his own waiver period (if he was dropped) and the game lock
  M.waiverUntil = (st, s, pid, ctx) => {
    const w = st.waivers[pid], dropped = w && w.until > ctx.now ? w.until : 0, lock = M.lockUntil(s, pid, ctx);
    return Math.max(dropped, lock > ctx.now ? lock : 0);
  };

  // ---- Checks shared by every way of adding a player
  const fail = (msg) => { throw new Error(msg); };
  const name = (ctx, pid) => (ctx.info(pid) || {}).n || 'That player';
  M.checkRoster = (s, roster, ctx) => {
    const active = roster.filter(e => e.slot !== 'IR');
    const max = S.rosterSize(s);
    if (active.length > max) fail('That would put you at ' + active.length + ' players. The most is ' + max + ' (plus IR), so pick someone to drop.');
    const irMax = s.roster.slots.IR || 0;
    if (roster.filter(e => e.slot === 'IR').length > irMax) fail('Your IR spots are full.');
    const count = U.groupBy(active, e => (ctx.info(e.id) || {}).pos);
    S.POSITIONS.forEach(p => { const lim = s.roster.limits[p]; if (lim && (count[p] || []).length > lim) fail('You can have at most ' + lim + ' ' + S.posLabel(s, p) + (lim === 1 ? '' : 's') + '.'); });
  };
  M.addsCount = (st, team, week) => {
    const mine = st.tx.filter(t => t.team === team && (t.type === 'add' || t.type === 'claim') && !t.undone);
    return { week: mine.filter(t => t.week === week).length, season: mine.length };
  };
  const checkLimits = (st, s, team, ctx) => {
    const c = M.addsCount(st, team, ctx.week);
    if (s.waivers.addsPerWeek && c.week >= s.waivers.addsPerWeek) fail('You’ve used all ' + s.waivers.addsPerWeek + ' pickups for this week.');
    if (s.waivers.addsPerSeason && c.season >= s.waivers.addsPerSeason) fail('You’ve used all ' + s.waivers.addsPerSeason + ' pickups for the season.');
  };
  M.moveFee = (st, s, team) => {
    if (!s.money.enabled || !s.money.moveFee) return 0;
    return M.addsCount(st, team).season >= s.money.freeMoves ? s.money.moveFee : 0;
  };
  const checkDrop = (st, team, drop, ctx) => {
    if (!drop) return;
    if (M.owner(st, drop) !== team) fail(name(ctx, drop) + ' isn’t on your team anymore.');
    if (ctx.locked(drop)) fail(name(ctx, drop) + '’s game has started, so they can’t be dropped until next week.');
  };
  const log = (st, ctx, t) => { const tx = Object.assign({ id: U.id('x'), at: ctx.now, week: ctx.week, by: ctx.by || '' }, t); st.tx.push(tx); return tx; };

  // Drops a player: he goes on waivers. If he's a K or D/ST on his bye week and the league uses bye-week protection,
  // his old team gets first dibs on him when he clears.
  const release = (st, s, team, pid, ctx) => {
    st.rosters[team] = st.rosters[team].filter(e => String(e.id) !== String(pid));
    const p = ctx.info(pid) || {};
    const until = s.waivers.days > 0 ? M.nextRun(s, ctx.now + s.waivers.days * U.DAY) : 0;
    const bye = s.waivers.byeDrop && (p.pos === 'K' || p.pos === 'DST') && ctx.byeWeek && ctx.byeWeek(pid) === ctx.week;
    if (until || bye) st.waivers[pid] = { until: Math.max(until, bye ? M.nextRun(s, ctx.now) : 0), from: team, at: ctx.now, byeDrop: bye ? { team, week: ctx.week } : null };
    else delete st.waivers[pid];
  };
  const take = (st, team, pid, how, ctx) => { st.rosters[team].push({ id: Number(pid), slot: 'BN', at: ctx.now, how }); delete st.waivers[pid]; };

  // ---- Free agent pickup (right away). Optionally drops someone in the same move.
  M.addFree = (st, s, team, add, drop, ctx) => {
    const status = M.status(st, s, add, ctx);
    if (status === 'waivers') fail(name(ctx, add) + ' is on waivers. Put in a claim instead.');
    if (status !== 'free') fail(name(ctx, add) + ' is already on a team.');
    checkDrop(st, team, drop, ctx);
    checkLimits(st, s, team, ctx);
    const after = st.rosters[team].filter(e => String(e.id) !== String(drop)).concat([{ id: add, slot: 'BN' }]);
    M.checkRoster(s, after, ctx);
    const fee = M.moveFee(st, s, team);
    if (drop) release(st, s, team, drop, ctx);
    take(st, team, add, 'add', ctx);
    return log(st, ctx, { type: 'add', team, adds: [Number(add)], drops: drop ? [Number(drop)] : [], fee });
  };
  M.drop = (st, s, team, drop, ctx) => {
    checkDrop(st, team, drop, ctx);
    release(st, s, team, drop, ctx);
    return log(st, ctx, { type: 'drop', team, adds: [], drops: [Number(drop)], fee: 0 });
  };

  // ---- Waiver claims
  M.claim = (st, s, team, add, drop, bid, ctx) => {
    if (M.status(st, s, add, ctx) !== 'waivers') fail(name(ctx, add) + ' isn’t on waivers' + (M.owner(st, add) ? '.' : '. You can pick them up right away.'));
    if (drop) checkDrop(st, team, drop, ctx);
    if (st.claims.some(c => c.status === 'pending' && c.team === team && String(c.add) === String(add) && String(c.drop || '') === String(drop || ''))) fail('You already have that claim in.');
    bid = s.waivers.type === 'faab' ? U.round(Number(bid) || 0, 0) : 0;
    if (s.waivers.type === 'faab') {
      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');
      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');
    }
    const mine = st.claims.filter(c => c.team === team && c.status === 'pending');
    const c = { id: U.id('c'), team, add: Number(add), drop: drop ? Number(drop) : null, bid, rank: mine.length + 1, at: ctx.now, status: 'pending', by: ctx.by || '' };
    st.claims.push(c);
    return c;
  };
  // Change a pending claim: who you'd drop, or your bid
  M.editClaim = (st, s, team, id, drop, bid, ctx) => {
    const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0];
    if (!c) fail('That claim already went through or was canceled.');
    if (drop !== undefined) { drop = drop ? Number(drop) : null; if (drop) checkDrop(st, team, drop, ctx); c.drop = drop; }
    if (bid !== undefined && s.waivers.type === 'faab') {
      bid = U.round(Number(bid) || 0, 0);
      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');
      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');
      c.bid = bid;
    }
    return c;
  };
  // A claim that already went through somewhere else (the trial run copying ESPN, whose waivers ran first): put in as
  // the team's claim and decided at once under this app's rules (the drop, pickup limits, the roster, the fee and the
  // waiver order). If this app would have said no, the claim is marked lost and the plain reason is thrown.
  M.claimNow = (st, s, team, add, drop, ctx, why) => {
    const bid = s.waivers.type === 'faab' ? (s.waivers.zeroBids ? 0 : 1) : 0;
    const c = M.claim(st, s, team, add, drop, bid, ctx);
    try {
      checkLimits(st, s, team, ctx);
      M.checkRoster(s, st.rosters[team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);
    } catch (e) { c.status = 'lost'; c.note = e.message; c.doneAt = ctx.now; throw e; }
    const fee = M.moveFee(st, s, team);
    if (c.drop) release(st, s, team, c.drop, ctx);
    take(st, team, c.add, 'claim', ctx);
    if (s.waivers.type === 'faab') st.faab[team] = U.round(U.num(st.faab[team]) - bid, 2);
    else st.order = st.order.filter(t => t !== team).concat([team]);
    c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;
    st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = team; } });
    return log(st, ctx, { type: 'claim', team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid, by: c.by });
  };
  M.cancelClaim = (st, team, id) => { const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!c) fail('That claim already went through or was canceled.'); c.status = 'cancelled'; return c; };
  M.rankClaims = (st, team, ids) => { ids.forEach((id, i) => { const c = st.claims.filter(x => x.id === id && x.team === team)[0]; if (c) c.rank = i + 1; }); };

  // ---- Kicker and defense bye-week swap. Once a season for each, a team whose kicker (or defense) is on a bye that
  // week picks a free stand-in: its own player is held for it (nobody else can take him), and at the first waiver run
  // after the week he comes back and the stand-in goes on waivers. It costs nothing, doesn't count as a pickup, and
  // doesn't move the team in the waiver order. Choices are tried in order (up to 3), then, if the manager said so,
  // the best one left. A choice who's a free agent now is taken right away; one on waivers waits for the waiver run.
  M.SWAP_POS = ['K', 'DST'];
  const swapLabel = (s, pos) => pos === 'K' ? 'kicker' : 'defense';
  M.swapUsed = (st, team, pos) => (st.swaps || []).filter(w => w.team === team && w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0] || null;
  const doSwap = (st, s, w, add, ctx) => {
    const r = st.rosters[w.team], mine = r.filter(e => String(e.id) === String(w.original))[0];
    if (!mine) { w.status = 'failed'; w.note = 'Your ' + swapLabel(s, w.pos) + ' is no longer on your team.'; return null; }
    st.rosters[w.team] = r.filter(e => e !== mine).concat([{ id: Number(add), slot: mine.slot, at: ctx.now, how: 'swap' }]);
    st.held = st.held || {}; st.held[w.original] = { team: w.team, swap: w.id, week: w.week };
    delete st.waivers[add];
    w.temp = Number(add); w.status = 'active'; w.doneAt = ctx.now;
    st.claims.forEach(o => { if (o.status === 'pending' && String(o.add) === String(add) && o.team !== w.team) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = w.team; } });
    return log(st, ctx, { type: 'swap', team: w.team, adds: [Number(add)], drops: [Number(w.original)], fee: 0, note: 'Bye-week swap' });
  };
  // A stand-in has to have his game still ahead of him this week
  const playsLater = (ctx, id) => !(ctx.locked && ctx.locked(id));
  // The first choice that can be taken right now (a free agent), or null; choices already on a team (or whose game has
  // started) are skipped
  const swapNow = (st, s, w, ctx) => {
    for (let i = 0; i < w.choices.length; i++) {
      if (!playsLater(ctx, w.choices[i])) continue;
      const st8 = M.status(st, s, w.choices[i], ctx);
      if (st8 === 'free') return w.choices[i];
      if (st8 === 'waivers') return null;   // the first one still possible is on waivers: wait for the run
    }
    if (w.best && ctx.bestFree) return ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) || null;
    return null;
  };
  M.byeSwap = (st, s, team, pos, original, choices, best, ctx) => {
    if (!s.waivers.byeSwap) fail('This league doesn’t use bye-week swaps.');
    if (M.SWAP_POS.indexOf(pos) < 0) fail('Bye-week swaps are for kickers and defenses.');
    const o = ctx.info(original) || {};
    if (M.owner(st, original) !== team || o.pos !== pos) fail('Pick your own ' + swapLabel(s, pos) + '.');
    if (!ctx.byeWeek || ctx.byeWeek(original) !== ctx.week) fail(o.n + ' isn’t on a bye this week.');
    const used = M.swapUsed(st, team, pos);
    if (used) fail(used.status === 'pending' ? 'Your ' + swapLabel(s, pos) + ' swap is already in.' : 'You’ve already used your ' + swapLabel(s, pos) + ' swap this season.');
    choices = U.uniq((choices || []).map(Number).filter(Boolean)).slice(0, 3);
    choices.forEach(c => {
      const p = ctx.info(c) || {};
      if (p.pos !== pos) fail((p.n || 'That player') + ' isn’t a ' + swapLabel(s, pos) + '.');
      if (M.owner(st, c)) fail(p.n + ' is already on a team.');
      if (!playsLater(ctx, c)) fail(p.n + '’s game has already started. Pick a ' + swapLabel(s, pos) + ' whose game is still to come.');
    });
    if (!choices.length && !best) fail('Pick at least one ' + swapLabel(s, pos) + ', or let the app take the best one left.');
    st.swaps = st.swaps || [];
    const w = { id: U.id('w'), team, pos, week: ctx.week, original: Number(original), choices, best: !!best, status: 'pending', at: ctx.now, by: ctx.by || '' };
    st.swaps.push(w);
    const add = swapNow(st, s, w, ctx);
    if (add) doSwap(st, s, w, add, ctx);
    return w;
  };
  // The trial run copying ESPN: a manager dropped his kicker (or defense) on its bye and picked up another there. Here
  // that's the bye-week swap, put through at once (ESPN's waivers already ran). Throws if the swap isn't allowed.
  M.byeSwapNow = (st, s, team, pos, original, add, ctx) => {
    const w = M.byeSwap(st, s, team, pos, original, [add], false, ctx);
    if (w.status === 'pending') {
      if (M.owner(st, add)) { w.status = 'cancelled'; fail(name(ctx, add) + ' is already on a team.'); }
      doSwap(st, s, w, add, ctx);
    }
    return w;
  };
  M.cancelSwap = (st, team, id) => { const w = (st.swaps || []).filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!w) fail('That swap already went through.'); w.status = 'cancelled'; return w; };
  // A bye-week swap ends with the new week's first waivers (Wednesday's 3 AM run with the usual settings, the run that
  // decides the week's claims), not when the week rolls over: the team's own player comes back then, ahead of the
  // claims. Without a calendar (tests), at the first run after the week.
  M.swapBackAt = (s, w, ctx) => M.clearsAfter(s, w.week, ctx);
  M.swapDue = (s, w, ctx) => w.status === 'active' && ctx.week > w.week && ctx.now >= M.swapBackAt(s, w, ctx);
  // At each waiver run: swaps whose week is over come back first; then pending swaps are tried (see processWaivers)
  M.swapBacks = (st, s, ctx) => {
    const out = [];
    (st.swaps || []).filter(w => M.swapDue(s, w, ctx)).forEach(w => {
      const r = st.rosters[w.team] || [], temp = r.filter(e => String(e.id) === String(w.temp))[0];
      const slot = temp ? temp.slot : 'BN';
      if (temp) release(st, s, w.team, w.temp, ctx);
      if (st.held) delete st.held[w.original];
      if (!M.owner(st, w.original)) st.rosters[w.team].push({ id: Number(w.original), slot, at: ctx.now, how: 'swap' });
      w.status = 'done'; w.backAt = ctx.now;
      out.push(log(st, ctx, { type: 'swap', team: w.team, adds: [Number(w.original)], drops: temp ? [Number(w.temp)] : [], fee: 0, note: 'Bye-week swap: back from the bye' }));
    });
    // a swap still waiting when its week is over didn't happen
    (st.swaps || []).filter(w => w.status === 'pending' && ctx.week > w.week).forEach(w => { w.status = 'failed'; w.note = 'None of your choices could be picked up before the week was over.'; });
    return out;
  };

  // Waiver priority for the weekly types: each week it resets to the reverse of the standings, or by total points (the
  // fewest first; a tie goes to the team lower in the standings)
  M.newWeek = (st, s, standings) => {
    if (!standings || !standings.length) return;
    const back = standings.slice().reverse();
    if (s.waivers.type === 'reverse') st.order = back.map(r => r.id);
    if (s.waivers.type === 'reverseTotal') st.order = back.map((r, i) => [r, i]).sort((a, b) => (U.num(a[0].pf) - U.num(b[0].pf)) || (a[1] - b[1])).map(x => x[0].id);
  };

  // Processes every claim on players whose waiver time is up. Returns what happened, for notifications.
  M.processWaivers = (st, s, ctx) => {
    const swapsBack = M.swapBacks(st, s, ctx);
    // pending bye-week swaps take part as claims (each choice in order, ahead of the team's own claims)
    const swapClaims = [];
    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => w.choices.forEach((pid, i) => {
      if (M.owner(st, pid)) return;
      const c = { id: 'swap-' + w.id + '-' + i, team: w.team, add: Number(pid), drop: w.original, bid: 0, rank: -10 + i, at: w.at, status: 'pending', swap: w.id };
      st.claims.push(c); swapClaims.push(c);
    }));
    const due = {};
    // a claim is decided at the first run once the player is off waivers (his waiver period, and the game lock)
    st.claims.filter(c => c.status === 'pending').forEach(c => {
      if (!M.owner(st, c.add) && M.waiverUntil(st, s, c.add, ctx) <= ctx.now) due[c.add] = true;
    });
    const results = [];
    const order = () => st.order.slice();
    const valid = (c) => {
      if (c.status !== 'pending' || !due[c.add] || M.owner(st, c.add)) return false;
      if (c.swap && !playsLater(ctx, c.add)) { c.status = 'lost'; c.note = 'Their game had already started.'; return false; }
      if (c.drop && M.owner(st, c.drop) !== c.team) { c.status = 'lost'; c.note = 'The player you were dropping is no longer on your team.'; results.push(c); return false; }
      if (s.waivers.type === 'faab' && c.bid > U.num(st.faab[c.team])) { c.status = 'lost'; c.note = 'You no longer have enough left to bid that much.'; results.push(c); return false; }
      try {
        if (!c.swap) checkLimits(st, s, c.team, ctx);
        M.checkRoster(s, st.rosters[c.team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);
      } catch (e) { c.status = 'lost'; c.note = e.message; results.push(c); return false; }
      return true;
    };
    const award = (c, why) => {
      if (c.swap) {
        // a bye-week swap: free, not a pickup, and the team keeps its place in the waiver order
        const w = st.swaps.filter(x => x.id === c.swap)[0];
        doSwap(st, s, w, c.add, ctx);
        c.status = 'won'; c.doneAt = ctx.now;
        st.claims.forEach(o => { if (o !== c && o.status === 'pending' && o.swap === c.swap) { o.status = 'lost'; o.note = 'An earlier choice went through.'; } });
        results.push(c);
        return;
      }
      const fee = M.moveFee(st, s, c.team);
      if (c.drop) release(st, s, c.team, c.drop, ctx);
      take(st, c.team, c.add, 'claim', ctx);
      if (s.waivers.type === 'faab') st.faab[c.team] = U.round(U.num(st.faab[c.team]) - c.bid, 2);
      else { st.order = order().filter(t => t !== c.team).concat([c.team]); }
      c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;
      log(st, ctx, { type: 'claim', team: c.team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid: c.bid, by: c.by });
      st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = c.team; results.push(o); } });
      results.push(c);
    };
    // Bye-week protection first: the team that dropped its K or D/ST on his bye gets him back if it claimed him
    Object.keys(due).forEach(pid => {
      const w = st.waivers[pid], bd = w && w.byeDrop;
      if (!bd) return;
      const mine = st.claims.filter(c => String(c.add) === String(pid) && c.team === bd.team).sort((a, b) => a.rank - b.rank).filter(valid)[0];
      if (mine) award(mine, 'Bye-week protection: you dropped them on their bye.');
    });
    // Then everyone else: FAAB by highest bid (ties to waiver priority), otherwise by waiver priority
    for (let guard = 0; guard < 500; guard++) {
      const open = st.claims.filter(valid);
      if (!open.length) break;
      let pick;
      if (s.waivers.type === 'faab') {
        const rankOf = (t) => order().indexOf(t);
        open.sort((a, b) => (b.bid - a.bid) || (rankOf(a.team) - rankOf(b.team)) || (a.rank - b.rank) || (a.at - b.at));
        // a team's own preference comes first: only its top-ranked open claim is in play
        pick = open.filter(c => open.filter(o => o.team === c.team).sort((x, y) => x.rank - y.rank)[0] === c)[0];
      } else {
        const ord = order();
        for (let i = 0; i < ord.length && !pick; i++) pick = open.filter(c => c.team === ord[i]).sort((a, b) => a.rank - b.rank)[0];
      }
      if (!pick) break;
      award(pick);
    }
    Object.keys(due).forEach(pid => { if (st.waivers[pid] && st.waivers[pid].until <= ctx.now) delete st.waivers[pid]; });
    // swaps whose choices are all gone: the best one left, if the manager said so
    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => {
      if (w.choices.some(pid => !M.owner(st, pid) && M.status(st, s, pid, ctx) === 'waivers')) return;   // one is still coming off waivers
      const add = w.best && ctx.bestFree ? ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) : null;
      if (add) doSwap(st, s, w, add, ctx);
      else { w.status = 'failed'; w.note = w.best ? 'No ' + swapLabel(s, w.pos) + ' was left to pick up.' : 'Other teams got all of your choices.'; }
    });
    // the swap's stand-in claims were only for this run
    st.claims = st.claims.filter(c => swapClaims.indexOf(c) < 0);
    return results.concat(swapsBack.map(tx => ({ swapBack: tx })));
  };

  // ---- Trades
  M.propose = (st, s, from, to, give, get, ctx, opts) => {
    if (!s.trades.allowed) fail('Trades are turned off in this league.');
    if (s.trades.deadlineWeek && ctx.week > s.trades.deadlineWeek) fail('The trade deadline has passed.');
    if (from === to) fail('Pick another team to trade with.');
    give = (give || []).map(Number); get = (get || []).map(Number);
    if (!give.length && !get.length) fail('Add at least one player.');
    give.forEach(p => { if (M.owner(st, p) !== from) fail(name(ctx, p) + ' isn’t on your team.'); });
    get.forEach(p => { if (M.owner(st, p) !== to) fail(name(ctx, p) + ' isn’t on their team.'); });
    const t = { id: U.id('t'), from, to, give, get, dropFrom: (opts && opts.dropFrom) || [], dropTo: [], note: String((opts && opts.note) || '').slice(0, 300), status: 'offered', at: ctx.now, by: ctx.by || '', votes: {} };
    M.tradeRosterCheck(st, s, t, ctx, true);
    st.trades.push(t);
    return t;
  };
  // Would both rosters still be legal? `partial` lets the other team's drops be chosen when they accept.
  M.tradeRosterCheck = (st, s, t, ctx, partial) => {
    const after = (team, out, inn, drops) => st.rosters[team].filter(e => out.indexOf(Number(e.id)) < 0 && drops.indexOf(Number(e.id)) < 0).concat(inn.map(id => ({ id, slot: 'BN' })));
    try { M.checkRoster(s, after(t.from, t.give, t.get, t.dropFrom), ctx); } catch (e) { fail('You’d have too many players. Choose who to drop as part of the trade. (' + e.message + ')'); }
    if (!partial) { try { M.checkRoster(s, after(t.to, t.get, t.give, t.dropTo), ctx); } catch (e) { fail('They’d have too many players and need to choose who to drop. (' + e.message + ')'); } }
  };
  M.respond = (st, s, team, id, accept, ctx, dropTo) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || t.status !== 'offered') fail('That trade offer isn’t open anymore.');
    if (t.to !== team) fail('That offer isn’t yours to answer.');
    if (!accept) { t.status = 'rejected'; t.doneAt = ctx.now; return t; }
    t.dropTo = (dropTo || []).map(Number);
    t.dropTo.forEach(p => checkDrop(st, team, p, ctx));
    M.tradeRosterCheck(st, s, t, ctx, false);
    t.acceptedAt = ctx.now;
    if (s.trades.review === 'commish') t.status = 'review';
    else if (s.trades.review === 'vote') { t.status = 'review'; t.reviewUntil = ctx.now + s.trades.reviewHours * U.HOUR; }
    else return M.processTrade(st, s, t, ctx);
    return t;
  };
  M.cancelTrade = (st, team, id, ctx) => { const t = st.trades.filter(x => x.id === id)[0]; if (!t || t.from !== team || t.status !== 'offered') fail('That offer can’t be canceled now.'); t.status = 'cancelled'; t.doneAt = ctx.now; return t; };
  M.vote = (st, s, team, id, veto, ctx) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || t.status !== 'review' || s.trades.review !== 'vote') fail('That trade isn’t up for a vote.');
    if (team === t.from || team === t.to) fail('Teams in the trade can’t vote on it.');
    t.votes[team] = veto ? 'veto' : 'ok';
    if (Object.keys(t.votes).filter(k => t.votes[k] === 'veto').length >= s.trades.vetoVotes) { t.status = 'vetoed'; t.doneAt = ctx.now; }
    return t;
  };
  M.review = (st, s, id, approve, ctx) => {
    const t = st.trades.filter(x => x.id === id)[0];
    if (!t || (t.status !== 'review' && t.status !== 'waiting')) fail('That trade isn’t waiting for a decision.');
    if (!approve) { t.status = 'vetoed'; t.doneAt = ctx.now; return t; }
    return M.processTrade(st, s, t, ctx);
  };
  // Puts a trade through. A player whose game has already started this week finishes the week with his old team,
  // so the trade waits until the week is over.
  M.processTrade = (st, s, t, ctx) => {
    const all = t.give.concat(t.get, t.dropFrom, t.dropTo);
    if (all.some(p => ctx.locked(p))) { t.status = 'waiting'; t.note2 = 'Goes through when this week’s games are over (a player in it has already played).'; return t; }
    t.give.forEach(p => { if (M.owner(st, p) !== t.from) fail(name(ctx, p) + ' isn’t on ' + t.from + ' anymore.'); });
    t.get.forEach(p => { if (M.owner(st, p) !== t.to) fail(name(ctx, p) + ' isn’t on ' + t.to + ' anymore.'); });
    M.tradeRosterCheck(st, s, t, ctx, false);
    t.dropFrom.forEach(p => release(st, s, t.from, p, ctx));
    t.dropTo.forEach(p => release(st, s, t.to, p, ctx));
    const move = (p, a, b) => { const e = st.rosters[a].filter(x => Number(x.id) === p)[0]; st.rosters[a] = st.rosters[a].filter(x => Number(x.id) !== p); st.rosters[b].push({ id: p, slot: 'BN', at: ctx.now, how: 'trade' }); return e; };
    t.give.forEach(p => move(p, t.from, t.to));
    t.get.forEach(p => move(p, t.to, t.from));
    const fee = s.money.enabled ? s.money.tradeFee : 0;
    log(st, ctx, { type: 'trade', team: t.from, other: t.to, adds: t.get, drops: t.give.concat(t.dropFrom), fee, tradeId: t.id });
    log(st, ctx, { type: 'trade', team: t.to, other: t.from, adds: t.give, drops: t.get.concat(t.dropTo), fee, tradeId: t.id, mirror: true });
    t.status = 'done'; t.doneAt = ctx.now;
    return t;
  };
  // Trades whose vote is over, and trades waiting for the week to end
  M.settleTrades = (st, s, ctx) => {
    const out = [];
    st.trades.forEach(t => {
      try {
        if (t.status === 'review' && t.reviewUntil && t.reviewUntil <= ctx.now) out.push(M.processTrade(st, s, t, ctx));
        else if (t.status === 'waiting') out.push(M.processTrade(st, s, t, ctx));
      } catch (e) { t.status = 'failed'; t.note2 = e.message; out.push(t); }
    });
    return out.filter(t => t.status !== 'waiting' && t.status !== 'review');
  };

  // ---- Commissioner moves: no waivers, limits or fees. Every one is logged with a note.
  M.commishMove = (st, s, team, adds, drops, ctx, note) => {
    (drops || []).forEach(p => { if (M.owner(st, p) !== team) fail(name(ctx, p) + ' isn’t on that team.'); });
    (adds || []).forEach(p => { const o = M.owner(st, p); if (o) st.rosters[o] = st.rosters[o].filter(e => Number(e.id) !== Number(p)); });
    (drops || []).forEach(p => { st.rosters[team] = st.rosters[team].filter(e => Number(e.id) !== Number(p)); delete st.waivers[p]; });
    (adds || []).forEach(p => take(st, team, p, 'commish', ctx));
    return log(st, ctx, { type: 'commish', team, adds: (adds || []).map(Number), drops: (drops || []).map(Number), fee: 0, note: note || '' });
  };
  // Undoes a pickup or claim if the players are still where the move left them
  M.undo = (st, s, txId, ctx) => {
    const t = st.tx.filter(x => x.id === txId)[0];
    if (!t || t.undone) fail('That move can’t be undone.');
    if (t.type === 'trade') fail('To undo a trade, make the reverse trade as the commissioner.');
    t.adds.forEach(p => { if (M.owner(st, p) !== t.team) fail(name(ctx, p) + ' isn’t on that team anymore, so this can’t be undone.'); });
    t.drops.forEach(p => { if (M.owner(st, p)) fail(name(ctx, p) + ' has been picked up since, so this can’t be undone.'); });
    t.adds.forEach(p => { st.rosters[t.team] = st.rosters[t.team].filter(e => Number(e.id) !== Number(p)); });
    t.drops.forEach(p => take(st, t.team, p, 'commish', ctx));
    if (t.type === 'claim' && s.waivers.type === 'faab') st.faab[t.team] = U.round(U.num(st.faab[t.team]) + U.num(t.bid), 2);
    t.undone = true; t.undoneAt = ctx.now;
    return log(st, ctx, { type: 'undo', team: t.team, adds: t.drops, drops: t.adds, fee: 0, note: 'Undid a move from ' + U.when(t.at, { date: true }) });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * League engine, part 9: the draft. Snake, same order every round, snake with a third-round flip, and auction.
 * Keepers fill their team's pick in the round they cost (or are extra). A pick clock with auto-pick from the team's
 * queue or the best player left. "In person" drafts let the commissioner type in every pick.
 *   d = { status: 'setup'|'live'|'paused'|'done', type, order: [teamIds], rounds, picks: [{ n, round, team, player, at,
 *         keeper, auto, price }], deadline, queues: { team: [ids] }, auction: { … } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings;
  const D = LH.draft = {};
  const fail = (msg) => { throw new Error(msg); };

  D.create = (s, teams, order) => {
    const ids = order && order.length ? order.slice() : teams.map(t => t.id);
    // kr: the keeper round (when every keeper goes in one set round); skipKr: the snake picks up after it as if it
    // weren't there, so the team that picks last in the round before it doesn't pick last again in the round after it
    const kr = s.keepers.max > 0 && s.keepers.cost === 'fixed' ? Number(s.keepers.round) || 0 : 0;
    return { status: 'setup', type: s.draft.type, order: ids, rounds: S.rosterSize(s), picks: [], queues: {}, keepers: [], clock: s.draft.clock, kr, skipKr: !!kr && s.draft.keeperSnake !== 'snake',
      auction: s.draft.type === 'auction' ? { budgets: ids.reduce((o, t) => { o[t] = s.draft.budget; return o; }, {}), nominator: 0, player: null, bid: 0, bidder: '', deadline: 0 } : null };
  };
  // Who picks n-th overall (0-based)
  D.teamAt = (d, n) => {
    const k = d.order.length, round = Math.floor(n / k) + 1, i = n % k;
    // after a keeper round that doesn't count in the snake, the order goes on as if that round weren't there
    const rr = d.skipKr && d.kr && round > d.kr ? round - 1 : round;
    let rev = false;
    if (d.type === 'snake') rev = rr % 2 === 0;
    else if (d.type === '3rr') rev = rr === 2 || rr === 3 || (rr > 3 && rr % 2 === 1);
    return { n, round, slot: i + 1, team: d.order[rev ? k - 1 - i : i] };
  };
  D.total = (d) => d.order.length * d.rounds;
  D.taken = (d) => { const o = {}; d.picks.forEach(p => { if (p.player) o[p.player] = p.team; }); (d.keepers || []).forEach(k => { o[k.player] = k.team; }); return o; };
  // The next open pick (keepers already fill theirs)
  D.current = (d) => {
    if (d.type === 'auction') return null;
    const filled = {}; d.picks.forEach(p => { filled[p.n] = true; });
    for (let n = 0; n < D.total(d); n++) if (!filled[n]) return D.teamAt(d, n);
    return null;
  };

  // Keepers: { team, player, round } – the round comes from the keeper rule (or null when keepers are extra)
  D.placeKeepers = (d, s, keepers) => {
    d.keepers = [];
    (keepers || []).forEach(k => {
      if (s.keepers.cost === 'none' || d.type === 'auction') { d.keepers.push(Object.assign({}, k, { extra: true })); return; }
      let round = U.clamp(k.round || s.keepers.undraftedRound, 1, d.rounds);
      // the team's pick in that round, or the next round it still has
      for (; round <= d.rounds; round++) {
        let n = -1;
        for (let x = (round - 1) * d.order.length; x < round * d.order.length; x++) if (D.teamAt(d, x).team === k.team && !d.picks.some(p => p.n === x)) { n = x; break; }
        if (n > -1) { d.picks.push({ n, round, team: k.team, player: Number(k.player), keeper: true, at: 0 }); break; }
      }
    });
    d.picks.sort((a, b) => a.n - b.n);
  };
  // What a keeper costs under the league's rule, from where he went in last year's draft (0 = undrafted)
  D.keeperRound = (s, lastRound, keptLastYear) => {
    const r = lastRound || s.keepers.undraftedRound;
    switch (s.keepers.cost) {
      case 'earlier': return Math.max(1, r - 1);
      case 'first': return 1;
      case 'last': return null;   // filled in as the team's last pick by placeKeepers' caller
      case 'fixed': return Number(s.keepers.round) || s.keepers.undraftedRound;
      case 'none': return null;
      default: return keptLastYear ? 1 : r;
    }
  };

  D.start = (d, now) => { if (d.status === 'done') fail('The draft is over.'); d.status = 'live'; d.startedAt = d.startedAt || now; D.resetClock(d, now); return d; };
  D.pause = (d, now) => { if (d.status !== 'live') fail('The draft isn’t running.'); d.status = 'paused'; d.left = d.deadline ? Math.max(0, d.deadline - now) : 0; d.deadline = 0; return d; };
  D.resume = (d, now) => { if (d.status !== 'paused') fail('The draft isn’t paused.'); d.status = 'live'; d.deadline = d.left ? now + d.left : (d.clock ? now + d.clock * 1000 : 0); d.turnAt = now; return d; };
  D.resetClock = (d, now) => { d.deadline = d.clock ? now + d.clock * 1000 : 0; d.turnAt = now; };
  // More time on the clock (the commissioner's "Add 30 Seconds"), running or paused
  D.addTime = (d, secs, now) => {
    const ms = Math.max(0, Math.min(600, Number(secs) || 0)) * 1000;
    if (d.status === 'live' && d.deadline) d.deadline = Math.max(d.deadline, now) + ms;
    else if (d.status === 'paused') d.left = (d.left || 0) + ms;
    else fail('The clock isn’t running.');
    return d;
  };
  // A team that misses a pick goes on autopick: its picks are made after a few seconds until its manager is back.
  // A manager can turn it on (leaving early) or off (back), and so can the commissioner for any team.
  D.AWAY_MS = 8000;
  D.setAway = (d, team, on, now) => {
    d.away = d.away || {};
    if (on) d.away[team] = true; else delete d.away[team];
    const cur = D.current(d);
    if (cur && cur.team === team) d.turnAt = now;   // the few seconds start now
    return d;
  };
  // When the next pick is due on its own (the clock runs out, or an away team's few seconds are up); 0 = not yet
  D.due = (d) => {
    if (!d || d.status !== 'live' || d.type === 'auction') return d && d.status === 'live' && d.auction && d.auction.deadline ? d.auction.deadline : 0;
    const cur = D.current(d); if (!cur) return 0;
    const away = d.away && d.away[cur.team] ? (d.turnAt || 0) + D.AWAY_MS : 0;
    const times = [d.deadline, away].filter(Boolean);
    return times.length ? Math.min.apply(null, times) : 0;
  };

  // Can this team still add a player at this position? (position limits, and room for every starting spot)
  D.fitsRoster = (s, d, team, pos, info) => {
    const mine = d.picks.filter(p => p.team === team && p.player).map(p => (info(p.player) || {}).pos).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => (info(k.player) || {}).pos));
    const lim = s.roster.limits[pos];
    if (lim && mine.filter(x => x === pos).length >= lim) return false;
    return true;
  };

  D.pick = (d, s, team, player, ctx) => {
    if (d.status !== 'live') fail(d.status === 'paused' ? 'The draft is paused.' : 'The draft isn’t running.');
    const cur = D.current(d);
    if (!cur) fail('Every pick has been made.');
    // a pick made for a certain spot (the app sends it) only counts there: if the clock ran out first, it doesn't
    // slide onto the next pick
    if (ctx.n != null && ctx.n !== '' && Number(ctx.n) !== cur.n) {
      // someone else made that pick first (the commissioner, or the manager himself on another phone), or the clock ran out
      const made = d.picks.filter(p => p.n === Number(ctx.n) && p.player)[0];
      const again = cur.team === team ? ' You’re on the clock again now.' : '';
      if (made && !made.auto) fail('That pick was just made: ' + ((ctx.info(made.player) || {}).n || 'another player') + '.' + again);
      fail('The clock ran out, so that pick was made for you.' + again);
    }
    if (cur.team !== team && !ctx.commish) fail('It isn’t your pick.');
    player = Number(player);
    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');
    if (!ctx.info(player)) fail('That player isn’t in the player list.');
    if (!D.fitsRoster(s, d, cur.team, ctx.info(player).pos, ctx.info)) fail('That team already has the most allowed at that position.');
    d.picks.push({ n: cur.n, round: cur.round, team: cur.team, player, at: ctx.now, by: ctx.by || '', auto: !!ctx.auto });
    if (!ctx.auto && !ctx.commish && d.away && d.away[cur.team]) delete d.away[cur.team];   // picking yourself means you're back
    d.picks.sort((a, b) => a.n - b.n);
    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });
    if (!D.current(d)) { d.status = 'done'; d.doneAt = ctx.now; d.deadline = 0; } else D.resetClock(d, ctx.now);
    return d.picks.filter(p => p.n === cur.n)[0];
  };
  // Starting spots this team still can't fill with the players it has: { RB: 1, K: 1, … } (by position needed)
  D.needs = (s, d, team, info) => {
    const mine = d.picks.filter(p => p.team === team && p.player).map(p => p.player).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => k.player));
    const best = LH.lineup.best(S.starterSlots(s), mine, info, () => 1);
    const open = S.starterSlots(s).slice();
    Object.keys(best).forEach(id => { open.splice(open.indexOf(best[id]), 1); });
    return open;   // the starting spots still empty, like ['QB', 'FLEX', 'K']
  };
  // The best player left for a team: its queue first, then the rankings. Kickers and defenses wait for the last rounds,
  // and once the team has only as many picks left as empty starting spots, it only takes players who fill one.
  D.choose = (d, s, team, ranked, info) => {
    const taken = D.taken(d), cur = D.current(d) || { round: d.rounds };
    const picksLeft = d.rounds - d.picks.filter(p => p.team === team).length;
    const open = D.needs(s, d, team, info);
    const fillsOpen = (pos) => open.some(slot => LH.lineup.fits(pos, slot));
    const must = picksLeft <= open.length;
    const ok = (id) => { const p = info(id); return p && !taken[id] && D.fitsRoster(s, d, team, p.pos, info) && (!must || fillsOpen(p.pos)); };
    const queue = (d.queues[team] || []).filter(ok);
    if (queue.length) return Number(queue[0]);
    const lateRound = picksLeft <= 2 || must;
    for (let i = 0; i < ranked.length; i++) {
      const id = ranked[i], p = info(id);
      if (!ok(id)) continue;
      if ((p.pos === 'K' || p.pos === 'DST') && !(lateRound && fillsOpen(p.pos))) continue;
      return Number(id);
    }
    const any = ranked.filter(ok)[0] || ranked.filter(id => !taken[id] && info(id))[0];
    return any ? Number(any) : null;
  };
  // Called whenever anyone looks at the draft: makes the pick when the clock has run out (the team then stays on
  // autopick until its manager is back), or when an away team's few seconds are up. Each pick is dated when it was
  // due, so a late look still gives every team after it its full clock.
  D.tick = (d, s, ctx, ranked) => {
    const made = [];
    if (d.type === 'auction') { if (d.status === 'live' && d.auction.player && d.auction.deadline && ctx.now >= d.auction.deadline) made.push(D.sell(d, s, ctx)); return made; }
    for (let guard = 0; guard < 400 && d.status === 'live'; guard++) {
      const cur = D.current(d); if (!cur) break;
      const awayAt = d.away && d.away[cur.team] ? (d.turnAt || 0) + D.AWAY_MS : 0;
      const timeUp = !!d.deadline && ctx.now >= d.deadline, awayUp = !!awayAt && ctx.now >= awayAt;
      if (!timeUp && !awayUp) break;
      const when = awayUp && (!timeUp || awayAt <= d.deadline) ? awayAt : d.deadline;
      const p = D.choose(d, s, cur.team, ranked, ctx.info);
      if (p == null) break;
      if (!awayUp) { d.away = d.away || {}; d.away[cur.team] = true; }
      made.push(D.pick(d, s, cur.team, p, Object.assign({}, ctx, { commish: true, auto: true, now: when, n: null })));
    }
    return made;
  };
  // The commissioner fixes an earlier pick (the wrong player was clicked): same spot, another player
  D.fix = (d, s, n, player, ctx) => {
    const pk = d.picks.filter(p => p.n === Number(n))[0];
    if (!pk || !pk.player) fail('That pick hasn’t been made yet.');
    if (pk.keeper) fail('That’s a keeper. Change keepers before the draft starts.');
    player = Number(player);
    if (!ctx.info(player)) fail('That player isn’t in the player list.');
    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');
    pk.was = pk.was || pk.player; pk.player = player; pk.fixed = ctx.now;
    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });
    return pk;
  };
  D.undo = (d, ctx) => {
    const last = d.picks.filter(p => !p.keeper && p.player).sort((a, b) => b.n - a.n)[0];
    if (!last) fail('There’s no pick to undo.');
    d.picks = d.picks.filter(p => p !== last);
    if (d.status === 'done') d.status = 'paused';
    D.resetClock(d, ctx.now);
    return last;
  };

  // ---- Auction: teams take turns nominating; the clock restarts with every bid; the high bid wins when it runs out
  const spotsLeft = (d, team) => d.rounds - d.picks.filter(p => p.team === team).length;
  D.maxBid = (d, team) => { const left = spotsLeft(d, team); return left <= 0 ? 0 : d.auction.budgets[team] - (left - 1); };
  D.nominator = (d) => { const k = d.order.length; for (let i = 0; i < k; i++) { const t = d.order[(d.auction.nominator + i) % k]; if (spotsLeft(d, t) > 0) return t; } return ''; };
  D.nominate = (d, s, team, player, bid, ctx) => {
    if (d.status !== 'live') fail('The draft isn’t running.');
    if (d.auction.player) fail('Finish bidding on the current player first.');
    if (D.nominator(d) !== team && !ctx.commish) fail('It isn’t your turn to nominate.');
    player = Number(player); bid = Math.floor(Number(bid) || 1);
    if (D.taken(d)[player]) fail('That player is already taken.');
    if (bid < 1 || bid > D.maxBid(d, team)) fail('You can bid from $1 to ' + U.money(D.maxBid(d, team)) + '.');
    Object.assign(d.auction, { player, bid, bidder: D.nominator(d), nominatedBy: D.nominator(d), deadline: ctx.now + Math.max(15, d.clock || 30) * 1000 });
    return d.auction;
  };
  D.bid = (d, s, team, amount, ctx) => {
    const a = d.auction;
    if (d.status !== 'live' || !a.player) fail('Nobody is up for bids right now.');
    amount = Math.floor(Number(amount) || 0);
    if (amount <= a.bid) fail('Bid more than ' + U.money(a.bid) + '.');
    if (amount > D.maxBid(d, team)) fail('The most you can bid is ' + U.money(D.maxBid(d, team)) + ' (you need $1 for each spot left).');
    a.bid = amount; a.bidder = team; a.deadline = Math.max(a.deadline, ctx.now + 10000);
    return a;
  };
  D.sell = (d, s, ctx) => {
    const a = d.auction, n = d.picks.length;
    const pick = { n, round: Math.floor(n / d.order.length) + 1, team: a.bidder, player: a.player, price: a.bid, at: ctx.now };
    d.picks.push(pick);
    a.budgets[a.bidder] -= a.bid;
    a.player = null; a.bid = 0; a.bidder = ''; a.deadline = 0;
    a.nominator = (d.order.indexOf(a.nominatedBy) + 1) % d.order.length;
    if (d.order.every(t => spotsLeft(d, t) <= 0)) { d.status = 'done'; d.doneAt = ctx.now; }
    return pick;
  };

  // The rosters the draft made (everyone on the bench; the app then sets each team's best lineup)
  D.rosters = (d) => {
    const out = {};
    d.order.forEach(t => { out[t] = []; });
    d.picks.concat((d.keepers || []).filter(k => k.extra)).forEach(p => { if (p.player && out[p.team]) out[p.team].push({ id: Number(p.player), slot: 'BN', at: p.at || 0, how: p.keeper || p.extra ? 'keeper' : 'draft' }); });
    return out;
  };
  // Draft order from last season: reverse standings or reverse total points
  D.orderFrom = (s, teams, lastSeason) => {
    const ids = teams.map(t => t.id);
    if (s.draft.order === 'random') return U.shuffle(ids, U.seeded('draft' + s.league.season));
    if (!lastSeason) return ids;
    if (s.draft.order === 'reverseStandings' && lastSeason.standings) return lastSeason.standings.slice().reverse().map(r => r.id).filter(id => ids.indexOf(id) > -1).concat(ids.filter(id => !lastSeason.standings.some(r => r.id === id)));
    if (s.draft.order === 'reverseTotal' && lastSeason.points) return ids.slice().sort((a, b) => U.num(lastSeason.points[a]) - U.num(lastSeason.points[b]));
    return ids;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * League engine, part 10: weeks and scores. Which NFL week it is, when each player locks, and a team's score for a
 * week (live during games, final after), including "bench counts" weeks where the best possible lineup counts.
 *   nfl = { weeks: { "13": { TEAM: { opp, home, at (kickoff ms) } } }, byes: { TEAM: week }, live: { TEAM: { s, d, r, sc } } }
 *   rows(id) = { pos, a (points), p (projection), r (share of game left), started, out } for this week
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup, V = LH.live;
  const W = LH.week = {};
  const GAME = 4 * U.HOUR;   // a game is over about 4 hours after kickoff (the scoreboard says for sure)

  // { week: { first, last, rollover, hold } } from the NFL schedule
  W.calendar = (s, nfl) => {
    const out = {};
    Object.keys((nfl && nfl.weeks) || {}).forEach(w => {
      const times = Object.keys(nfl.weeks[w]).map(t => nfl.weeks[w][t].at).filter(Boolean);
      if (!times.length) return;
      const first = Math.min.apply(null, times), last = Math.max.apply(null, times);
      out[w] = { first, last, rollover: U.nextEt(last + GAME, s.league.rolloverDay, s.league.rolloverHour),
        hold: s.display.holdLastWeek ? U.nextEt(last + GAME, s.display.holdDay, s.display.holdHour) : 0 };
    });
    return out;
  };
  // The week the league is in: the first one that hasn't rolled over yet (0 before the season, null after)
  W.current = (cal, now) => {
    const weeks = Object.keys(cal).map(Number).sort((a, b) => a - b);
    for (let i = 0; i < weeks.length; i++) if (now < cal[weeks[i]].rollover) return weeks[i];
    return null;
  };
  // The week This Week shows: the finished week until the hold time, if the league uses it
  W.shown = (cal, now, current, s) => {
    if (!current) return current;
    const prev = cal[current - 1];
    if (s.display.holdLastWeek && prev && prev.hold && now < prev.hold && current - 1 >= s.schedule.startWeek) return current - 1;
    return current;
  };
  W.game = (nfl, week, tm) => ((nfl && nfl.weeks && nfl.weeks[week]) || {})[tm] || null;
  W.onBye = (nfl, week, tm) => !!tm && tm !== 'FA' && !W.game(nfl, week, tm) && !!(nfl && nfl.weeks && nfl.weeks[week]);
  // Whether a player's spot is locked this week
  W.locked = (s, nfl, cal, week, tm, now) => {
    if (s.lineup.lock === 'week') { const c = cal[week]; return !!c && now >= c.first; }
    const g = W.game(nfl, week, tm);
    return !!g && !!g.at && now >= g.at;
  };
  // Share of a team's game left (0 to 1): from the live scoreboard when it's fresh, otherwise by the kickoff time
  W.gameLeft = (nfl, week, tm, now) => {
    const g = W.game(nfl, week, tm);
    if (!g) return 0;                      // bye: nothing left to play
    const live = nfl.live && nfl.live[tm];
    if (live && live.week === week) {
      if (live.s === 'post') return 0;
      if (live.s === 'pre') return 1;
      if (live.r != null) return U.clamp(live.r, 0.01, 1);
    }
    if (!g.at || now < g.at) return 1;
    return U.clamp(1 - (now - g.at) / (3.25 * U.HOUR), 0, 1);
  };

  // A team's score for a week. roster: [{ id, slot }]; rows(id) as above.
  W.teamScore = (s, week, roster, rows) => {
    const bestBall = S.bestBallWeek(s, week);
    const info = (id) => rows(id) || {};
    let starters;
    if (bestBall) starters = L.best(S.starterSlots(s), roster.filter(e => e.slot !== 'IR').map(e => e.id), info, id => V.player(info(id)));
    else starters = L.startersOf(roster);
    const list = (cond) => roster.filter(cond).map(e => Object.assign({ id: e.id, slot: starters[e.id] || e.slot }, info(e.id)));
    const st = list(e => starters[e.id] != null), bench = list(e => starters[e.id] == null);
    const t = V.team(st);
    // (a team with nobody in its lineup, like every team before the draft, isn't done: there's nothing to finish)
    const left = st.some(p => U.num(p.r) > 0);
    return { actual: t.actual, proj: t.proj, done: !left && st.some(p => p && p.id), bestBall, starters: L.ordered(s, starters).map(x => x.id ? Object.assign({}, st.filter(p => p.id === x.id)[0], { slot: x.slot }) : { slot: x.slot, id: null }),
      bench: bench.map(p => Object.assign(p, { slot: p.slot === 'IR' ? 'IR' : 'BN' })), benchPts: U.round(U.sum(bench, p => U.num(p.a)), 2) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * League engine, part 11: money (optional). Entry and keeper fees, pickup and trade fees, weekly high-score prizes,
 * season prizes, payments, and what each team owes or is owed at the end.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const MO = LH.money = {};

  // A keeper's fee: by the round he went in last year's draft (undrafted: the league's undrafted round), or round 1's
  // fee for a player kept last year too (when the league allows that)
  MO.keeperFee = (s, lastRound, keptLastYear) => {
    const r = keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;
    return r ? U.num((s.money.keeperFees || [])[r - 1]) : 0;
  };
  // The round a keeper's fee goes by (shown as "R2" on the Money page)
  MO.keeperRound = (s, lastRound, keptLastYear) => keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;
  // Whole-dollar winnings, the way the commissioner picked (money.rounding): 'cents' exact; 'down' and 'carry' round
  // each amount down (what's left stays with the commissioner, or goes into next season's pot); 'nearest' rounds so the
  // amounts still add up to the same total, to the dollar (the biggest leftovers get the extra dollars). Returns the new amounts.
  MO.roundAll = (amounts, mode) => {
    const raw = amounts.map(v => U.round(U.num(v), 2));
    if (!mode || mode === 'cents') return raw;
    const down = raw.map(v => Math.floor(v + 1e-9));
    if (mode !== 'nearest') return down;
    let extra = Math.floor(U.sum(raw, v => v) + 1e-9) - U.sum(down, v => v);   // (never more than the real total)
    raw.map((v, i) => ({ i, f: v - down[i] })).filter(x => x.f > 1e-9).sort((x, y) => y.f - x.f || x.i - y.i).forEach(x => { if (extra > 0) { down[x.i]++; extra--; } });
    return down;
  };
  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log;
  // keepers: [{ team, player, lastRound, kept }] (this season's keepers: last year's round, and whether he was kept then)
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  // carryIn: what last season's rounding left for this season's pot (money.rounding 'carry')
  MO.summary = (s, teams, results, tx, keepers, places, payments, carryIn) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, keepers: [], moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => {
      const r = row[k.team]; if (!r) return;
      const last = k.lastRound != null ? k.lastRound : k.round, fee = MO.keeperFee(s, last, k.kept);
      r.keeper += fee; r.keepers.push({ id: k.player, round: MO.keeperRound(s, last, k.kept), fee });
    });
    const counted = {};
    (tx || []).filter(t => !t.undone).sort((a, b) => a.at - b.at).forEach(t => {
      const r = row[t.team]; if (!r) return;
      // (moves brought in from ESPN keep the fee they had then)
      if (t.type === 'add' || t.type === 'claim') { r.moves++; counted[t.team] = (counted[t.team] || 0) + 1; r.moveFees += t.imported ? U.num(t.fee) : counted[t.team] > m.freeMoves ? m.moveFee : 0; }
      if (t.type === 'trade') { r.trades++; r.tradeFees += m.tradeFee; }
    });
    // Weekly high score: ties split it
    Object.keys(results || {}).forEach(w => {
      const res = results[w], ids = Object.keys(res); if (!ids.length || !m.weeklyPrize) return;
      const top = Math.max.apply(null, ids.map(id => U.num(res[id])));
      const winners = ids.filter(id => U.num(res[id]) === top);
      winners.forEach(id => { if (row[id]) { row[id].weekly += m.weeklyPrize / winners.length; row[id].weeklyWins.push(Number(w)); } });
    });
    const entries = U.sum(teams, t => row[t.id].entry), keeperFees = U.sum(teams, t => row[t.id].keeper);
    const fees = U.sum(teams, t => row[t.id].moveFees + row[t.id].tradeFees);
    const weekly = U.sum(teams, t => row[t.id].weekly);
    // What the season prizes split: everything left after the weekly prizes, unless fees go straight to the winners
    const feesToWinners = m.feesTo === 'winners';
    const carry = U.round(U.num(carryIn), 2);
    const prizePool = entries - weekly + carry + (feesToWinners ? 0 : keeperFees + fees);
    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });
    // Every prize, rounded together the way the commissioner picked: each team's weekly prizes, then each place's prize
    // (who has it, once the season is over), then the fees' halves when fees go to the winners
    const mode = m.rounding || 'cents', ids = teams.map(t => t.id), items = [];
    ids.forEach(id => items.push({ team: id, weekly: true, amt: row[id].weekly }));
    const placeAmts = {};
    ['champion', 'points'].forEach(k => { placeAmts[k] = []; (m.payouts[k] || []).forEach((p, i) => { if (p) items.push({ team: places && places[k] ? places[k][i] : null, place: k, i, amt: prizePool * p / 100 }); }); });
    if (feesToWinners) ['champion', 'points'].forEach(k => items.push({ team: places && places[k] ? places[k][0] : null, amt: (keeperFees + fees) / 2 }));
    const rounded = MO.roundAll(items.map(x => x.amt), mode);
    let leftover = 0;
    items.forEach((x, n) => {
      if (x.place) placeAmts[x.place][x.i] = rounded[n];
      const r = row[x.team]; if (!r) return;
      leftover += x.amt - rounded[n];
      if (x.weekly) r.weekly = rounded[n]; else r.prizes += rounded[n];
    });
    const list = teams.map(t => {
      const r = row[t.id];
      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);
      r.wins = U.round(r.weekly + r.prizes, 2);
      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe
      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });
      return r;
    });
    // leftover: what rounding kept back (only the commissioner sees it); places, once known, have whole-dollar prizes too
    return { teams: list, pot: U.round(entries + keeperFees + fees + carry, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2),
      places: placeAmts, carryIn: carry || undefined, rounding: mode, leftover: mode === 'cents' ? 0 : Math.max(0, U.round(leftover, 2)) };
  };

  // ---- Payment options: where managers send money ({ id, title, detail, note }, set by the commissioner), and how each
  // team wants to be paid ({ option, title, detail, note }, picked from those options). Both are kept apart from what
  // the app shows everyone: only people signed in see the options, and only a team's own managers and the
  // commissioner see how that team wants to be paid.
  MO.MAX_OPTIONS = 8;
  const text = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, n);
  MO.cleanOptions = (list, old) => {
    const had = U.byKey(old || [], 'id'), out = [];
    (Array.isArray(list) ? list : []).forEach(o => {
      const title = text(o && o.title, 30), detail = text(o && o.detail, 200), note = text(o && o.note, 200);
      if (!title && !detail && !note) return;
      if (!title) throw new Error('Each payment option needs a name, like Venmo.');
      const id = o.id && had[o.id] ? String(o.id) : 'p' + Date.now().toString(36) + out.length;
      if (!out.some(x => x.id === id)) out.push({ id, title, detail, note });
    });
    if (out.length > MO.MAX_OPTIONS) throw new Error('Up to ' + MO.MAX_OPTIONS + ' payment options.');
    return out;
  };
  // a team's payout choice: one of the league's options and the team's own details (null clears it)
  MO.cleanPref = (p, options) => {
    if (!p || !p.option) return null;
    const o = (options || []).filter(x => x.id === p.option)[0];
    if (!o) throw new Error('Pick one of the league’s payment options.');
    const detail = text(p.detail, 200);
    if (!detail) throw new Error('Add where you want the money sent, like a link, phone number, email, or address.');
    return { option: o.id, title: o.title, detail, note: text(p.note, 200) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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
    // Scoring (the stat tables are drawn by the page; these are the extra rules)
    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);
    const scoring = [['Scoring', opt('scoring.preset')]];
    if (yards.length) scoring.push(['Partial Yards', 'Every ' + and(yards) + ' yard counts']);
    if (P.kicking) scoring.push(['Field Goals', 'Distance ÷ 10 (a 45-yarder is 4.5)']);
    if (allowed.length) scoring.push(['Defense Allowed', 'Slides between tiers (' + and(allowed) + ')']);
    if (P.returns) scoring.push(['Returns', 'Every return yard and tackle counts']);
    if (LH.scoring.rounds(s.scoring)) scoring.push(['Decimals', (s.scoring.decimals === 2 ? 'Two' : 'One') + ', never rounded up']);
    tabs.push({ id: 'scoring', title: 'Scoring', rows: scoring });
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

;
/*
 * Server, part 1: saving the league. Each document (settings, rosters, the season's scores, users, …) is JSON kept
 * in its own hidden tab of the league's spreadsheet ("_d_state" and so on, in 45,000-character pieces because a cell
 * holds 50,000), with a copy in Google's script cache for speed. Script Properties only hold a small index
 * (LH_DOC_<name> = { n: pieces, v: version }). Changes happen inside the script lock so two people saving at the
 * same moment can't overwrite each other.
 */
(function (root) {
  const LH = root.LH;
  const ST = LH.store = {};
  const CHUNK = 45000, CACHE_CHUNK = 90000, CACHE_SECS = 21600;
  const memo = {};   // documents already read during this request

  ST.book = () => {
    if (ST._book) return ST._book;
    let ss = null;
    try { ss = SpreadsheetApp.getActive(); } catch (e) {}
    if (!ss) { const id = PropertiesService.getScriptProperties().getProperty('LH_SHEET_ID'); if (id) ss = SpreadsheetApp.openById(id); }
    if (!ss) throw new Error('The league’s spreadsheet can’t be found. Open the spreadsheet and use the League menu to set it up again.');
    return (ST._book = ss);
  };
  const tab = (name, create) => {
    const ss = ST.book(), title = '_d_' + name;
    let sh = ss.getSheetByName(title);
    if (!sh && create) { sh = ss.insertSheet(title); try { sh.hideSheet(); } catch (e) {} }
    return sh;
  };
  // Where a document is (its number of pieces and its version). Script Properties keep it for good, but a personal
  // Google account may only read or write them 50,000 times a day, so every request reads the copy in the script
  // cache instead, and only a missing copy (at most every 6 hours) costs a Script Property read.
  const IX = 'LHI_';
  const index = (name) => {
    let cache = null;
    try { cache = CacheService.getScriptCache(); const hit = cache.get(IX + name); if (hit != null) return JSON.parse(hit); } catch (e) {}
    let ix = null;
    try { ix = JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_DOC_' + name) || 'null'); } catch (e) { ix = null; }
    try { if (cache) cache.put(IX + name, JSON.stringify(ix), CACHE_SECS); } catch (e) {}
    return ix;
  };
  const indexPut = (name, ix) => { try { const c = CacheService.getScriptCache(); if (ix) c.put(IX + name, JSON.stringify(ix), CACHE_SECS); else c.remove(IX + name); } catch (e) {} };

  ST.get = (name, dflt) => {
    if (memo[name] !== undefined) return memo[name] == null ? (dflt === undefined ? null : dflt) : memo[name];
    const ix = index(name);
    if (!ix || !ix.n) { memo[name] = null; return dflt === undefined ? null : dflt; }
    const cache = CacheService.getScriptCache(), base = 'LHD_' + name + '_' + ix.v + '_';
    let text = null;
    try {
      const n = Number(cache.get(base + 'n'));
      if (n) { const parts = cache.getAll(Array.from({ length: n }, (_, i) => base + i)); text = ''; for (let i = 0; i < n; i++) { if (parts[base + i] == null) { text = null; break; } text += parts[base + i]; } }
    } catch (e) { text = null; }
    if (text == null) {
      const sh = tab(name, false);
      if (!sh) { memo[name] = null; return dflt === undefined ? null : dflt; }
      text = sh.getRange(1, 1, ix.n, 1).getValues().map(r => String(r[0])).join('');
      ST._cachePut(base, text);
    }
    let obj = null;
    try { obj = JSON.parse(text); } catch (e) { obj = null; }
    memo[name] = obj;
    return obj == null ? (dflt === undefined ? null : dflt) : obj;
  };
  ST._cachePut = (base, text) => {
    try {
      const o = {}; let n = 0;
      for (let i = 0; i < text.length; i += CACHE_CHUNK) o[base + (n++)] = text.slice(i, i + CACHE_CHUNK);
      o[base + 'n'] = String(n);
      CacheService.getScriptCache().putAll(o, CACHE_SECS);
    } catch (e) { /* the sheet still has it */ }
  };
  ST.put = (name, obj) => {
    const text = JSON.stringify(obj);
    const parts = []; for (let i = 0; i < text.length; i += CHUNK) parts.push([text.slice(i, i + CHUNK)]);
    if (!parts.length) parts.push(['']);
    const sh = tab(name, true);
    const had = sh.getLastRow();
    sh.getRange(1, 1, parts.length, 1).setValues(parts);
    if (had > parts.length) sh.getRange(parts.length + 1, 1, had - parts.length, 1).clearContent();
    const ix = index(name) || { v: 0 };
    const next = { n: parts.length, v: (ix.v || 0) + 1, at: Date.now() };
    PropertiesService.getScriptProperties().setProperty('LH_DOC_' + name, JSON.stringify(next));
    ST._cachePut('LHD_' + name + '_' + next.v + '_', text);
    indexPut(name, next);
    memo[name] = obj;
    return obj;
  };
  ST.del = (name) => {
    const sh = tab(name, false);
    if (sh) ST.book().deleteSheet(sh);
    PropertiesService.getScriptProperties().deleteProperty('LH_DOC_' + name);
    indexPut(name, null);
    memo[name] = null;
  };
  ST.version = (name) => { const ix = index(name); return ix ? ix.v : 0; };
  ST.forget = () => { Object.keys(memo).forEach(k => { delete memo[k]; }); };

  // Runs fn while holding the script lock, with fresh copies of the documents
  ST.locked = (fn) => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(25000)) throw new Error('The league is busy saving something else. Try again in a moment.');
    try { ST.forget(); return fn(); } finally { lock.releaseLock(); }
  };
  // Small secrets (ESPN cookies, the GitHub token) live in Script Properties, never in a document or the website
  ST.secret = (key, value) => {
    const p = PropertiesService.getScriptProperties();
    if (value === undefined) return p.getProperty('LH_SECRET_' + key) || '';
    if (value === null || value === '') p.deleteProperty('LH_SECRET_' + key); else p.setProperty('LH_SECRET_' + key, String(value));
    return value;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 2: logins. Everyone picks their own username and password, can change it, and can reset a forgotten
 * one with a code sent by email (or the commissioner can give them a temporary one). Passwords are stored only as a
 * salted, repeated HMAC-SHA256 fingerprint; sign-ins are a random token kept for 180 days (also only as a fingerprint).
 *   users doc: { users: { uid: { name, username, email, role: 'manager'|'commish', teams: [ids], salt, hash, prefs } },
 *                invites: { code: { team, exp } }, resets: { codeHash: { uid, exp } } }
 *   sessions doc: { tokenHash: { uid, exp } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store;
  const A = LH.auth = {};
  const ROUNDS = 400, SESSION_DAYS = 180;
  const fail = (msg) => { throw new Error(msg); };

  const b64 = (bytes) => Utilities.base64EncodeWebSafe(bytes);
  A.hash = (password, salt) => {
    let h = String(password);
    for (let i = 0; i < ROUNDS; i++) h = b64(Utilities.computeHmacSha256Signature(h, salt + ':' + i));
    return h;
  };
  A.fingerprint = (text) => b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text)));
  A.random = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  A.code = () => String(Math.floor(100000 + Math.random() * 900000));   // 6 digits, easy to type from an email

  A.doc = () => ST.get('users', { users: {}, invites: {}, resets: {} });
  A.cleanName = (u) => String(u || '').trim().toLowerCase();
  A.findByLogin = (doc, login) => {
    const l = A.cleanName(login);
    if (!l) return null;
    const ids = Object.keys(doc.users);
    for (let i = 0; i < ids.length; i++) { const u = doc.users[ids[i]]; if (A.cleanName(u.username) === l || (u.email && A.cleanName(u.email) === l)) return Object.assign({ id: ids[i] }, u); }
    return null;
  };
  A.checkPassword = (pw) => {
    pw = String(pw || '');
    if (pw.length < 6) fail('Passwords need at least 6 characters.');
    if (pw.length > 200) fail('That password is too long.');
    return pw;
  };
  A.checkUsername = (doc, username, uid) => {
    const u = String(username || '').trim();
    if (!/^[A-Za-z0-9._ -]{3,30}$/.test(u)) fail('Usernames are 3 to 30 letters or numbers (dots, dashes, and spaces are fine).');
    const other = A.findByLogin(doc, u);
    if (other && other.id !== uid) fail('Someone already has that username.');
    return u;
  };
  A.checkEmail = (email) => {
    const e = String(email || '').trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail('That email address doesn’t look right.');
    return e;
  };

  // A new account (the first one is the commissioner). Returns { uid }.
  A.create = (doc, fields) => {
    const uid = 'u' + Object.keys(doc.users).length + U.id('').slice(-4);
    const salt = A.random().slice(0, 16);
    doc.users[uid] = { name: String(fields.name || fields.username).trim().slice(0, 40), username: A.checkUsername(doc, fields.username), email: A.checkEmail(fields.email),
      role: fields.role || 'manager', teams: fields.teams || [], salt, hash: A.hash(A.checkPassword(fields.password), salt), created: Date.now(), prefs: fields.prefs || {} };
    return { uid };
  };
  A.setPassword = (doc, uid, pw) => { const u = doc.users[uid]; u.salt = A.random().slice(0, 16); u.hash = A.hash(A.checkPassword(pw), u.salt); u.pwAt = Date.now(); };

  // Too many wrong passwords in a row: wait 15 minutes
  const tries = (login) => { const c = CacheService.getScriptCache(), k = 'LH_TRY_' + A.fingerprint(A.cleanName(login)).slice(0, 20); return { n: Number(c.get(k)) || 0, bump: () => c.put(k, String((Number(c.get(k)) || 0) + 1), 900), clear: () => c.remove(k) }; };
  A.login = (login, password) => {
    const t = tries(login);
    if (t.n >= 10) fail('Too many tries. Wait 15 minutes, or use "Forgot password".');
    const doc = A.doc(), u = A.findByLogin(doc, login);
    if (!u || A.hash(String(password || ''), u.salt) !== u.hash) { t.bump(); fail('That username or password isn’t right.'); }
    t.clear();
    return A.startSession(u.id);
  };
  A.startSession = (uid) => {
    const token = A.random(), s = ST.get('sessions', {});
    const now = Date.now();
    Object.keys(s).forEach(k => { if (s[k].exp < now) delete s[k]; });
    s[A.fingerprint(token)] = { uid, exp: now + SESSION_DAYS * U.DAY, at: now };
    ST.put('sessions', s);
    return { token, uid };
  };
  A.endSession = (token) => { const s = ST.get('sessions', {}); delete s[A.fingerprint(token)]; ST.put('sessions', s); };
  // The signed-in user for a token, or null
  A.who = (token) => {
    if (!token) return null;
    const s = ST.get('sessions', {}), hit = s[A.fingerprint(token)];
    if (!hit || hit.exp < Date.now()) return null;
    const u = A.doc().users[hit.uid];
    return u ? Object.assign({ id: hit.uid }, u) : null;
  };
  A.signOutEverywhere = (uid) => { const s = ST.get('sessions', {}); Object.keys(s).forEach(k => { if (s[k].uid === uid) delete s[k]; }); ST.put('sessions', s); };

  // ---- Invites: the commissioner sends each manager a link to claim a team and make a login
  A.invite = (doc, team) => {
    Object.keys(doc.invites).forEach(c => { if (doc.invites[c].team === team) delete doc.invites[c]; });
    const code = A.random().slice(0, 10);
    doc.invites[code] = { team, exp: Date.now() + 60 * U.DAY };
    return code;
  };
  A.join = (doc, code, fields) => {
    const inv = doc.invites[code];
    if (!inv || inv.exp < Date.now()) fail('That invite link has expired. Ask the commissioner for a new one.');
    const { uid } = A.create(doc, Object.assign({}, fields, { role: 'manager', teams: [inv.team] }));
    delete doc.invites[code];
    return uid;
  };

  // ---- Forgot password: a 6-digit code by email, good for 30 minutes
  A.forgot = (doc, login) => {
    const u = A.findByLogin(doc, login);
    if (!u || !u.email) return null;    // the screen says the same thing either way
    const code = A.code();
    doc.resets[A.fingerprint(code + u.id)] = { uid: u.id, exp: Date.now() + 30 * U.MIN };
    return { user: u, code };
  };
  A.reset = (doc, login, code, password) => {
    const u = A.findByLogin(doc, login);
    const k = u && A.fingerprint(String(code || '').trim() + u.id), hit = k && doc.resets[k];
    if (!hit || hit.exp < Date.now()) fail('That code isn’t right or has expired. Ask for a new one.');
    A.setPassword(doc, u.id, password);
    delete doc.resets[k];
    return u.id;
  };
  // The commissioner can give someone a temporary password (shown once) when email isn't set up
  A.temporary = (doc, uid) => { const pw = 'go' + A.code(); A.setPassword(doc, uid, pw); doc.users[uid].mustChange = true; return pw; };

  // What the app may know about a user (never the password fingerprint)
  A.publicUser = (u) => u && { id: u.id, name: u.name, username: u.username, email: u.email || '', role: u.role, teams: u.teams || [], prefs: u.prefs || {}, mustChange: !!u.mustChange };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 3: NFL data from ESPN's public feeds (no ESPN account needed).
 *   nfl(season)            the NFL schedule: every team's kickoff each week, and bye weeks (saved, refreshed daily)
 *   live(season, week)     the scoreboard: game status, score, clock and share of each game left (every minute or so
 *                          while games are on, hourly otherwise)
 *   universe(season)       every active NFL player: name, position, team, how widely he's rostered (refreshed daily)
 *   stats(season, week, ids, fields)  real stats and ESPN's projection for those players that week
 *   lookup(season, week, ids)          the same, also giving injury status and jersey numbers
 * Sleeper's public data is a backup source for the player list if ESPN's ever stops answering.
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store;
  const D = LH.data = {};
  const FANTASY = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/';
  D.PRO = { 0: 'FA', 1: 'ATL', 2: 'BUF', 3: 'CHI', 4: 'CIN', 5: 'CLE', 6: 'DAL', 7: 'DEN', 8: 'DET', 9: 'GB', 10: 'TEN', 11: 'IND', 12: 'KC', 13: 'LV', 14: 'LAR',
    15: 'MIA', 16: 'MIN', 17: 'NE', 18: 'NO', 19: 'NYG', 20: 'NYJ', 21: 'PHI', 22: 'ARI', 23: 'PIT', 24: 'LAC', 25: 'SF', 26: 'SEA', 27: 'TB', 28: 'WSH', 29: 'CAR', 30: 'JAX', 33: 'BAL', 34: 'HOU' };
  D.TEAM_NAMES = { ATL: 'Atlanta Falcons', BUF: 'Buffalo Bills', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos',
    DET: 'Detroit Lions', GB: 'Green Bay Packers', TEN: 'Tennessee Titans', IND: 'Indianapolis Colts', KC: 'Kansas City Chiefs', LV: 'Las Vegas Raiders', LAR: 'Los Angeles Rams',
    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles',
    ARI: 'Arizona Cardinals', PIT: 'Pittsburgh Steelers', LAC: 'Los Angeles Chargers', SF: 'San Francisco 49ers', SEA: 'Seattle Seahawks', TB: 'Tampa Bay Buccaneers',
    WSH: 'Washington Commanders', CAR: 'Carolina Panthers', JAX: 'Jacksonville Jaguars', BAL: 'Baltimore Ravens', HOU: 'Houston Texans' };
  D.INJ = { QUESTIONABLE: 'Q', DOUBTFUL: 'D', OUT: 'O', INJURY_RESERVE: 'IR', INJURED_RESERVE: 'IR', SUSPENSION: 'SSPD', SUSPENDED: 'SSPD', DAY_TO_DAY: 'DTD' };
  D.injTag = (raw) => D.INJ[String(raw || '').trim().toUpperCase().replace(/[\s-]+/g, '_')] || '';
  // The stat-line numbers kept for each player (passing, rushing, receiving, kicking, defense) – see the web app
  D.LINE_STATS = [0, 1, 3, 4, 20, 23, 24, 25, 42, 43, 53, 58, 83, 84, 86, 87, 95, 96, 99, 120, 127];

  // Google sometimes can't reach ESPN for a moment ("Address unavailable", a timeout): try once more after a short
  // pause, and if it still can't, say so plainly (not ESPN's web address, which a manager would see on the Players page)
  D.fetch = (url, opts) => {
    const o = Object.assign({ method: 'get', muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'application/json' } }, opts || {});
    let r;
    try { r = UrlFetchApp.fetch(url, o); }
    catch (e) {
      console.log('ESPN couldn’t be reached (trying again): ' + (e && e.message || e));
      try { if (typeof Utilities !== 'undefined' && Utilities.sleep) Utilities.sleep(1500); r = UrlFetchApp.fetch(url, o); }
      catch (e2) { throw new Error('ESPN couldn’t be reached just now. Try again in a minute.'); }
    }
    const code = r.getResponseCode();
    if (code !== 200) throw new Error('ESPN answered ' + code + ' for ' + url.replace(/\?.*$/, ''));
    return JSON.parse(r.getContentText());
  };
  const filtered = (url, filter) => D.fetch(url, { headers: { Accept: 'application/json', 'X-Fantasy-Filter': JSON.stringify(filter) } });

  // ---- The NFL schedule: { at, weeks: { "13": { DEN: { opp: 'MIA', home: true, at: ms } } }, byes: { DEN: 10 } }
  D.nfl = (season, force) => {
    const name = 'nfl_' + season, saved = ST.get(name);
    if (saved && !force && Date.now() - saved.at < U.DAY) return saved;
    let d;
    try { d = D.fetch(FANTASY + season + '?view=proTeamSchedules_wl'); } catch (e) { if (saved) return saved; throw e; }
    const out = { at: Date.now(), weeks: {}, byes: {} };
    ((d.settings || {}).proTeams || []).forEach(t => {
      const me = D.PRO[t.id]; if (!me || me === 'FA') return;
      if (t.byeWeek) out.byes[me] = t.byeWeek;
      Object.keys(t.proGamesByScoringPeriod || {}).forEach(w => (t.proGamesByScoringPeriod[w] || []).forEach(g => {
        const home = g.homeProTeamId === t.id, opp = D.PRO[home ? g.awayProTeamId : g.homeProTeamId];
        (out.weeks[w] = out.weeks[w] || {})[me] = { opp, home, at: g.date || 0, tbd: !!g.startTimeTBD, id: g.id };
      }));
    });
    ST.put(name, out);
    return out;
  };

  // ---- The live scoreboard (ESPN's public one)
  const HOSTS = ['site.web.api.espn.com', 'site.api.espn.com'];
  const status = (state, type, st) => {
    const name = String(type.name || '').toUpperCase(), period = Number(st.period) || 0;
    const q = p => p <= 4 ? 'Q' + p : (p === 5 ? 'OT' : (p - 4) + 'OT');
    if (/POSTPONED/.test(name)) return 'Postponed';
    if (/CANCEL/.test(name)) return 'Canceled';
    if (state === 'post') return period > 4 ? 'Final/OT' : 'Final';
    if (/DELAY/.test(name)) return 'Delayed';
    if (state !== 'in') return '';
    if (/HALFTIME/.test(name)) return 'Half';
    if (/END_PERIOD/.test(name)) return 'End ' + q(period);
    return (q(period) + ' ' + String(st.displayClock || '')).trim();
  };
  const secs = (st) => { const m = /^(\d+):(\d{1,2})$/.exec(String((st && st.displayClock) || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  D.live = (season, week, nflWeek) => {
    const cache = CacheService.getScriptCache(), key = 'LH_LIVE_' + season + '_' + week;
    let saved = null; try { saved = JSON.parse(cache.get(key) || 'null'); } catch (e) {}
    const now = Date.now();
    const sched = nflWeek || {};
    const gameOn = Object.keys(sched).some(t => sched[t].at && now >= sched[t].at - 10 * U.MIN && now <= sched[t].at + 5 * U.HOUR && !(saved && saved.teams[t] && saved.teams[t].s === 'post'));
    if (saved && now - saved.at < (gameOn ? 60 * 1000 : U.HOUR)) return saved.teams;
    let d = null;
    for (let i = 0; i < HOSTS.length && !d; i++) { try { d = D.fetch('https://' + HOSTS[i] + '/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=' + week + '&dates=' + season); } catch (e) {} }
    if (!d) return saved ? saved.teams : {};
    const fix = { WAS: 'WSH', JAC: 'JAX', LA: 'LAR' };
    const abbr = (c) => { const t = (c && c.team) || {}; return D.PRO[Number(t.id)] || fix[String(t.abbreviation || '').toUpperCase()] || String(t.abbreviation || '').toUpperCase(); };
    const score = (c) => { const s = c && c.score; return Number(s && typeof s === 'object' ? s.value : s) || 0; };
    const teams = {};
    (d.events || []).forEach(ev => {
      const c = (ev.competitions || [])[0]; if (!c || !c.competitors || c.competitors.length !== 2) return;
      const st = c.status || ev.status || {}, type = st.type || {};
      const state = ['pre', 'in', 'post'].indexOf(type.state) > -1 ? type.state : 'pre';
      const p = Number(st.period) || 0, clock = secs(st);
      let r = state === 'pre' ? 1 : state === 'post' ? (/^Final/.test(status(state, type, st)) ? 0 : null) : null;
      if (state === 'in' && p >= 1) r = p > 4 ? 0.01 : U.clamp(((4 - p) * 900 + U.clamp(clock || 0, 0, 900)) / 3600, 0.01, 1);
      c.competitors.forEach((me, i) => {
        const opp = c.competitors[1 - i];
        teams[abbr(me)] = { s: state, d: status(state, type, st), r, sc: state === 'pre' ? null : [score(me), score(opp)], week };
      });
    });
    cache.put(key, JSON.stringify({ at: now, teams }), 21600);
    return teams;
  };

  // ---- Every active player: { at, p: { id: [name, pos, team, percentRostered] } }
  D.universe = (season, force) => {
    const name = 'players_' + season, saved = ST.get(name);
    if (saved && !force && Date.now() - saved.at < U.DAY) return saved;
    let list;
    try { list = filtered(FANTASY + season + '/players?view=players_wl', { filterActive: { value: true } }); }
    catch (e) { if (saved) return saved; list = D.sleeperUniverse(); }
    const out = { at: Date.now(), p: {} };
    (list || []).forEach(x => {
      const pos = LH.settings.POS_ESPN[x.defaultPositionId];
      if (!pos) return;
      out.p[x.id] = [x.fullName, pos, D.PRO[x.proTeamId] || 'FA', U.round((x.ownership || {}).percentOwned || 0, 1)];
    });
    if (Object.keys(out.p).length < 500 && saved) return saved;
    ST.put(name, out);
    return out;
  };
  // ---- Sleeper's stats for a week, in ESPN's stat numbers (Backup Mode's second source for points). Sleeper's players
  // are matched to ESPN's by ESPN's id when Sleeper has it (it often doesn't), or else by name, position, and team.
  const SL_TEAM = { WAS: 'WSH' }, PRO_ID = {};
  Object.keys(D.PRO).forEach(k => { PRO_ID[D.PRO[k]] = Number(k); });
  const slNorm = (n) => String(n || '').toLowerCase().replace(/[.'’`]/g, '').replace(/\b(jr|sr|ii|iii|iv|v)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  D.sleeperIds = (season) => {
    const saved = ST.get('sleeper_ids');
    if (saved && saved.season === season && Date.now() - saved.at < 7 * U.DAY) return saved.map;
    const d = D.fetch('https://api.sleeper.app/v1/players/nfl'), uni = D.universe(season).p, idx = {}, map = {};
    Object.keys(uni).forEach(id => { const k = slNorm(uni[id][0]) + '|' + uni[id][1]; (idx[k] = idx[k] || []).push(Number(id)); });
    Object.keys(d || {}).forEach(k => {
      const p = d[k]; if (!p || !p.active) return;
      const tm = SL_TEAM[p.team] || p.team;
      if (p.position === 'DEF') { if (PRO_ID[tm]) map[k] = -16000 - PRO_ID[tm]; return; }
      if (p.espn_id && uni[p.espn_id]) { map[k] = Number(p.espn_id); return; }
      const hits = idx[slNorm(p.full_name || (p.first_name + ' ' + p.last_name)) + '|' + p.position] || [];
      const pick = hits.length > 1 ? (hits.filter(id => uni[id][2] === tm)[0] || hits[0]) : hits[0];
      if (pick) map[k] = pick;
    });
    ST.put('sleeper_ids', { at: Date.now(), season, map });
    return map;
  };
  const SL = { pass_att: 0, pass_cmp: 1, pass_inc: 2, pass_yd: 3, pass_td: 4, pass_int: 20, pass_2pt: 19, rush_att: 23, rush_yd: 24, rush_td: 25, rush_2pt: 26,
    rec: 53, rec_yd: 42, rec_td: 43, rec_2pt: 44, rec_tgt: 58, fum: 68, fum_lost: 72, fgm: 83, fga: 84, fgmiss: 85, xpm: 86, xpa: 87, xpmiss: 88, fgm_yds: 214,
    sack: 99, int: 95, fum_rec: 96, blk_kick: 97, safe: 98, ff: 106, pts_allow: 120, yds_allow: 127 };
  D.fromSleeper = (x) => {
    const o = {}, v = (k) => Number((x || {})[k]) || 0, sum = (ks) => ks.reduce((a, k) => a + v(k), 0);
    Object.keys(SL).forEach(k => { if (v(k)) o[SL[k]] = v(k); });
    o[41] = v('rec');
    // the steps ESPN counts (every 5, 10, … yards or catches) and the big-game bonuses
    [[3, [5, 6, 7, 8, 9, 10]], [24, [27, 28, 29, 30, 31, 32]], [42, [47, 48, 49, 50, 51, 52]]].forEach(r => r[1].forEach((id, i) => { o[id] = Math.floor(U.num(o[r[0]]) / [5, 10, 20, 25, 50, 100][i]); }));
    [[11, 'pass_cmp', 5], [12, 'pass_cmp', 10], [13, 'pass_inc', 5], [14, 'pass_inc', 10], [33, 'rush_att', 5], [34, 'rush_att', 10], [54, 'rec', 5], [55, 'rec', 10]].forEach(r => { o[r[0]] = Math.floor(v(r[1]) / r[2]); });
    const big = (n, lo, hi) => n >= lo && (hi == null || n < hi) ? 1 : 0;
    o[17] = big(v('pass_yd'), 300, 400); o[18] = big(v('pass_yd'), 400); o[37] = big(v('rush_yd'), 100, 200); o[38] = big(v('rush_yd'), 200); o[56] = big(v('rec_yd'), 100, 200); o[57] = big(v('rec_yd'), 200);
    // field goals by distance
    o[80] = sum(['fgm_0_19', 'fgm_20_29', 'fgm_30_39']); o[77] = v('fgm_40_49'); o[198] = v('fgm_50_59'); o[201] = v('fgm_60p'); o[74] = v('fgm_50p') || o[198] + o[201];
    o[82] = sum(['fgmiss_0_19', 'fgmiss_20_29', 'fgmiss_30_39']); o[79] = v('fgmiss_40_49'); o[200] = v('fgmiss_50_59'); o[203] = v('fgmiss_60p'); o[76] = v('fgmiss_50p') || o[200] + o[203];
    o[81] = o[80] + o[82]; o[78] = o[77] + o[79]; o[75] = o[74] + o[76]; o[199] = o[198] + o[200]; o[202] = o[201] + o[203];
    // return touchdowns (a player's, and a defense's: Sleeper says which only for fumbles), fumbles recovered on
    // special teams too, and a defense's points and yards allowed tiers
    o[101] = v('kr_td'); o[102] = v('pr_td') + Math.max(0, v('st_td') - v('kr_td') - v('pr_td'));
    if (x && (x.pts_allow != null || x.yds_allow != null)) {
      const fumTd = Math.min(v('def_td'), v('fum_rec_td') + v('fum_rec_ez_tds'));
      o[104] = fumTd; o[103] = v('def_td') - fumTd; o[94] = v('def_td'); o[101] += v('def_st_td'); o[105] = v('def_td') + v('def_st_td'); o[187] = v('pts_allow');
      o[96] = v('fum_rec') + v('def_st_fum_rec');
      LH.scoring.TIERS.forEach(t => { const n = v(t.from === 187 ? 'pts_allow' : t.from === 120 ? 'pts_allow' : 'yds_allow'); t.tiers.forEach(r => { o[r[0]] = n >= r[1] && (r[2] == null || n <= r[2]) ? 1 : 0; }); });
    }
    Object.keys(o).forEach(k => { if (!o[k]) delete o[k]; });
    return o;
  };
  D.sleeperWeek = (season, week) => {
    const map = D.sleeperIds(season), d = D.fetch('https://api.sleeper.app/v1/stats/nfl/regular/' + season + '/' + week), out = {};
    Object.keys(d || {}).forEach(k => { const id = map[k]; if (id) out[id] = D.fromSleeper(d[k]); });
    return out;
  };

  // Backup player list from Sleeper (ids differ, so this only fills in names and teams for display)
  D.sleeperUniverse = () => { try { const d = D.fetch('https://api.sleeper.app/v1/players/nfl'); return Object.keys(d).map(k => d[k]).filter(p => p.espn_id && p.active).map(p => ({ id: Number(p.espn_id), fullName: p.full_name, defaultPositionId: { QB: 1, RB: 2, WR: 3, TE: 4, K: 5, DEF: 16 }[p.position], proTeamId: 0 })); } catch (e) { return []; } };

  // ---- Stats and projections for some players in one week: { id: { a: {stat: n}, p: {stat: n}, inj, tm, j, n, pos } }
  // `keep` lists the stat numbers worth keeping (the league's scoring stats plus the stat line), to stay small.
  D.lookup = (season, week, ids, keep) => {
    const want = {}; (keep || []).forEach(k => { want[k] = true; });
    const slim = (o) => { if (!o) return null; const out = {}; Object.keys(o).forEach(k => { if (!keep || want[k]) { const v = Number(o[k]); if (v) out[k] = U.round(v, 3); } }); return out; };
    const out = {}, list = U.uniq((ids || []).map(Number).filter(Boolean));
    for (let i = 0; i < list.length; i += 200) {
      const chunk = list.slice(i, i + 200);
      const d = filtered(FANTASY + season + '/players?view=kona_player_info&scoringPeriodId=' + week, {
        filterIds: { value: chunk }, filterStatsForSourceIds: { value: [0, 1] }, filterStatsForSplitTypeIds: { value: [1] }, filterStatsForScoringPeriodIds: { value: [Number(week)] } });
      (d || []).forEach(x => {
        let a = null, p = null;
        (x.stats || []).forEach(s => {
          if (Number(s.scoringPeriodId) !== Number(week) || (s.seasonId && Number(s.seasonId) !== Number(season))) return;
          if (Number(s.statSourceId) === 0) a = s.stats; else if (Number(s.statSourceId) === 1) p = s.stats;
        });
        out[x.id] = { n: x.fullName, pos: LH.settings.POS_ESPN[x.defaultPositionId] || '', tm: D.PRO[x.proTeamId] || 'FA', inj: D.injTag(x.injuryStatus),
          j: x.jersey != null && x.jersey !== '' ? String(x.jersey) : '', a: slim(a), p: slim(p) };
      });
    }
    // a player ESPN didn't send back gets an empty line, so he isn't looked up again on every request
    list.forEach(id => { if (!out[id]) out[id] = { none: 1, a: null, p: null }; });
    return out;
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 4: the league. Loads the saved documents, works out the week, keeps scores up to date, rolls over to
 * the next week, and builds what the app shows. Documents:
 *   league   { settings, teams: [{ id, name, abbrev, logo, division }], divisions: [{ id, name }], history, espn }
 *   state    { week, rosters, waivers, claims, trades, tx, faab, order, auto: { teamId: true } }
 *   season   { schedule: { week: [[a, b]] }, results: { week: { team: pts } }, bench: {…}, lineups: { week: { team: roster } },
 *              final: { week: ms }, keepers: [], payments: [] }
 *   stats_<week>  { at, rows: { playerId: { n, pos, tm, inj, j, a: {stats}, p: {stats} } } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, D = LH.data, W = LH.week, M = LH.moves, L = LH.lineup, V = LH.live, SE = LH.season;
  const G = LH.league = {};

  G.load = () => {
    const league = ST.get('league');
    if (!league) return null;
    league.settings = S.normalize(league.settings);
    // (how many divisions have teams, for playoffs by division)
    league.settings.playoffs.divCount = U.uniq((league.teams || []).map(t => t.division || '').filter(Boolean)).length;
    return league;
  };
  G.state = () => ST.get('state', null);
  G.seasonDoc = () => ST.get('season', { schedule: {}, results: {}, bench: {}, lineups: {}, final: {}, keepers: [], payments: [] });

  // ---- Time: which week, and when things lock
  G.clock = (league, now) => {
    const s = league.settings, nfl = D.nfl(s.league.season);
    const cal = W.calendar(s, nfl);
    const current = W.current(cal, now);
    return { nfl, cal, current, shown: W.shown(cal, now, current, s), now };
  };
  // Everything the engine needs to know about players this week
  G.ctx = (league, st, clk, by, week) => {
    const s = league.settings, wk = week || clk.current;
    const uni = D.universe(s.league.season).p;
    const rows = G.rows(league, st, clk, wk);
    const info = (id) => {
      const r = rows[id], u = uni[id];
      if (!r && !u) return null;
      return { n: (r && r.n) || (u && u[0]), pos: (r && r.pos) || (u && u[1]), tm: (r && r.tm) || (u && u[2]), inj: (r && r.inj) || '', j: (r && r.j) || '', out: r && (r.inj === 'O' || r.inj === 'IR' || r.inj === 'SSPD') };
    };
    return { info, now: clk.now, week: wk, by: by || '',
      locked: (id) => { const p = info(id); return !!p && W.locked(s, clk.nfl, clk.cal, wk, p.tm, clk.now); },
      // why a locked player can't move: 'week' (lineups lock for the whole week), 'over' (his game is over), or 'started'
      lockWhy: (id) => { const p = info(id); if (!p) return ''; if (s.lineup.lock === 'week') return 'week'; const l = (D.live.cached || {})[p.tm]; return l && l.s === 'post' ? 'over' : 'started'; },
      byeWeek: (id) => { const p = info(id); return p ? clk.nfl.byes[p.tm] : null; },
      // the best projected player at a position who passes ok(id) (a bye-week swap's "best one left")
      bestFree: (pos, ok) => {
        const ids = Object.keys(uni).filter(id => uni[id][1] === pos && ok(Number(id)));
        if (!ids.length) return null;
        const r = D.lookup(s.league.season, wk, ids, G.keepStats(s)), pts = (id) => LH.scoring.points((r[id] || {}).p, s.scoring, true) || 0;
        ids.sort((a, b) => (pts(b) - pts(a)) || (uni[b][3] - uni[a][3]));
        return Number(ids[0]);
      },
      // when a week rolls over, and whether a player had a game that week (for the game lock's waivers)
      rollover: (w) => { const c = clk.cal[w]; return c ? c.rollover : 0; },
      playedIn: (id, w) => { const p = info(id); return !!p && (s.lineup.lock === 'week' ? !!clk.cal[w] : !!W.game(clk.nfl, w, p.tm)); } };
  };

  // ---- Stats for a week: everyone on a roster (and anyone just moved), refreshed every 2 minutes during games
  G.keepStats = (s) => U.uniq(LH.scoring.needs(s.scoring).concat(D.LINE_STATS));
  G.rows = (league, st, clk, week) => {
    const s = league.settings, name = 'stats_' + week;
    const past = ((ST.get('season') || {}).lineups || {})[week] || {};
    // everyone on a roster now, plus everyone who was in that week's saved lineups
    const ids = U.uniq([].concat.apply([], Object.keys(st.rosters).map(t => st.rosters[t].map(e => Number(e.id))))
      .concat([].concat.apply([], Object.keys(past).map(t => past[t].map(e => Number(e.id))))));
    // the same request reuses what it already looked up (unless someone new joined a roster since)
    const memo = (G._rows = G._rows || {})[week];
    if (memo && Date.now() - memo.t < 60000 && ids.every(id => memo.rows[id])) return memo.rows;
    const saved = ST.get(name);
    const missing = ids.filter(id => !saved || !saved.rows[id]);
    const wk = (clk.nfl.weeks || {})[week] || {};
    const gameOn = Object.keys(wk).some(t => wk[t].at && clk.now >= wk[t].at && clk.now <= wk[t].at + 4.5 * U.HOUR);
    // only the stats the scoring uses are kept, so new scoring (like an added stat) means getting them again
    const sig = G.keepStats(s).sort((a, b) => a - b).join(',');
    const fresh = saved && saved.sig === sig && clk.now - saved.at < (gameOn ? 2 * U.MIN : (week === clk.current ? 30 * U.MIN : 6 * U.HOUR));
    let rows = saved ? saved.rows : {};
    if (!fresh || missing.length) {
      try {
        const got = D.lookup(s.league.season, week, fresh ? missing : ids.concat(Object.keys(rows).map(Number)), G.keepStats(s));
        rows = Object.assign({}, rows, got);
        // Locking it in: a week that's over keeps its last stats (re-checked for ESPN's stat corrections)
        ST.put(name, { at: clk.now, sig, rows });
      } catch (e) { if (!saved) throw e; }
    }
    G._rows[week] = { t: Date.now(), rows };
    return rows;
  };
  // One player's numbers for a week, ready for the engine and the app
  G.row = (league, clk, week, id, rows) => {
    const s = league.settings, r = rows[id] || {}, uni = D.universe(s.league.season).p[id] || [];
    const tm = r.tm || uni[2] || '';
    const g = W.game(clk.nfl, week, tm), live = (D.live.cached || {})[tm];
    const left = week < clk.current ? 0 : W.gameLeft(Object.assign({}, clk.nfl, { live: D.live.cached }), week, tm, clk.now);
    return { id: Number(id), n: r.n || uni[0] || 'Player ' + id, pos: r.pos || uni[1] || '', tm, inj: r.inj || '', j: r.j || '',
      a: LH.scoring.points(r.a, s.scoring), p: LH.scoring.points(r.p, s.scoring, true), r: left,
      started: !!g && clk.now >= g.at, out: r.inj === 'O' || r.inj === 'IR' || r.inj === 'SSPD', bye: !g, sa: r.a || null, sp: r.p || null };
  };

  // ---- Team scores for a week. Before the week rolls over the lineup is the live roster; after, the saved one.
  // (raw: the app's own numbers, without the scores the commissioner typed in Backup Mode)
  G.scores = (league, st, clk, week, sd, raw) => {
    const s = league.settings, rows = G.rows(league, st, clk, week);
    if (week === clk.current || week === clk.shown) D.live.cached = D.live(s.league.season, week, (clk.nfl.weeks || {})[week]);
    const lineups = (sd.lineups || {})[week];
    const out = {};
    league.teams.forEach(t => {
      const roster = (lineups && lineups[t.id]) || st.rosters[t.id] || [];
      const score = W.teamScore(s, week, roster, id => G.row(league, clk, week, id, rows));
      score.final = !!(sd.final || {})[week];
      out[t.id] = score;
    });
    // Backup Mode: a score the commissioner typed in for a team that week counts (and stays)
    const man = raw ? {} : ((sd.manual || {})[week] || {});
    Object.keys(man).forEach(t => { if (out[t] && man[t] != null) Object.assign(out[t], { actual: U.num(man[t]), proj: U.num(man[t]), done: true, manual: true }); });
    return out;
  };

  // ---- The week turns over: save the finished week, settle trades that were waiting, reset the waiver order
  G.rollover = (league, st, sd, clk) => {
    const s = league.settings, changed = [];
    if (!clk.current) return changed;
    const was = st.week || clk.current;
    for (let w = was; w < clk.current; w++) {
      G.finalize(league, st, sd, clk, w, true);
      changed.push(w);
    }
    if (st.week !== clk.current) {
      st.week = clk.current;
      const ctx = G.ctx(league, st, clk, 'system');
      M.settleTrades(st, s, ctx);
      M.newWeek(st, s, G.standings(league, sd, clk.current - 1));
      if (st.plans) G.applyPlans(league, st, clk);
      G.autoLineups(league, st, clk);
    }
    return changed;
  };
  // Saves a week's lineups and final scores (and redoes it for a few days after, for ESPN's stat corrections)
  G.finalize = (league, st, sd, clk, week, snapshot) => {
    const s = league.settings;
    sd.lineups = sd.lineups || {}; sd.results = sd.results || {}; sd.bench = sd.bench || {}; sd.final = sd.final || {};
    if (snapshot || !sd.lineups[week]) { sd.lineups[week] = {}; league.teams.forEach(t => { sd.lineups[week][t.id] = U.clone(st.rosters[t.id] || []); }); }
    if (G._rows) delete G._rows[week];
    const sc = G.scores(league, st, Object.assign({}, clk, { current: Math.max(clk.current || week + 1, week + 1) }), week, sd);
    sd.results[week] = {}; sd.bench[week] = {};
    league.teams.forEach(t => { sd.results[week][t.id] = sc[t.id].actual; sd.bench[week][t.id] = sc[t.id].benchPts; });
    sd.final[week] = clk.now;
    return sd.results[week];
  };
  // Stat corrections: ESPN fixes stats for a few days after the games, so the last week is re-scored daily until Friday
  G.recheck = (league, st, sd, clk) => {
    const w = (clk.current || 0) - 1;
    if (w < league.settings.schedule.startWeek || !sd.final || !sd.final[w]) return false;
    const c = clk.cal[w];
    if (!c || clk.now > c.rollover + 4 * U.DAY || clk.now - sd.final[w] < 12 * U.HOUR) return false;
    G.finalize(league, st, sd, clk, w, false);
    return true;
  };

  G.standings = (league, sd, upTo) => SE.standings(league.settings, league.teams, sd.schedule || {}, sd.results || {}, upTo == null ? 99 : upTo);
  G.bracket = (league, sd, standings) => {
    const s = league.settings;
    const seeds = SE.seeds(s, standings);
    const pts = (team, weeks) => weeks.every(w => sd.results && sd.results[w]) ? U.sum(weeks, w => U.num(sd.results[w][team])) : null;
    return SE.bracket(s, seeds, pts, (weeks) => weeks.every(w => sd.final && sd.final[w]), (team, weeks) => U.sum(weeks, w => U.num(((sd.bench || {})[w] || {})[team])));
  };

  // Automatic lineups for teams that turned them on (only players who haven't played move)
  G.autoLineups = (league, st, clk) => {
    const s = league.settings;
    if (!s.lineup.autoAllowed || S.bestBallWeek(s, clk.current)) return 0;
    const ctx = G.ctx(league, st, clk, 'auto'), rows = G.rows(league, st, clk, clk.current);
    let n = 0;
    Object.keys(st.auto || {}).forEach(team => {
      if (!st.auto[team] || !st.rosters[team]) return;
      const next = L.autoSet(s, st.rosters[team], ctx.info, ctx.locked, id => { const r = G.row(league, clk, clk.current, id, rows); return r.bye ? null : r.p; });
      if (JSON.stringify(next) !== JSON.stringify(st.rosters[team])) { st.rosters[team] = next; n++; }
    });
    return n;
  };

  // ---- What the app loads (everything anyone in the league may see), cached for a minute
  G.boot = (now) => {
    const league = G.load();
    if (!league) return { ok: true, setup: true };
    const s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, now || Date.now());
    const week = clk.shown || clk.current;
    const users = LH.auth.doc().users;
    const espnNames = {};
    ((league.espn || {}).members || []).forEach(m => (m.teams || []).forEach(t => { if (!espnNames[t] && m.name) espnNames[t] = m.name; }));
    // Names from ESPN can be in all capitals or all small letters ("DAVE", "gary"): those get a capital first letter
    const tidy = (w) => w === w.toUpperCase() || w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w;
    const manager = (team) => {
      const names = Object.keys(users).filter(k => (users[k].teams || []).indexOf(team) > -1).map(k => users[k].name);
      const own = names[0], n = String(own || espnNames[team] || '').trim();
      if (s.display.managerNames === 'hidden' || !n) return '';
      const p = n.split(/\s+/).filter(Boolean).map(w => own ? w : tidy(w));
      if (s.display.managerNames === 'short' && p.length > 1) { const last = p[p.length - 1]; return p[0] + ' ' + (/^\d+$/.test(last) ? last : last.charAt(0).toUpperCase() + '.'); }
      return p.join(' ');
    };
    const standings = G.standings(league, sd, (clk.current || 99) - 1);
    const inPlayoffs = week && week >= s.playoffs.startWeek;
    const bracket = inPlayoffs || (clk.current == null && Object.keys(sd.results || {}).length) ? G.bracket(league, sd, standings) : null;
    const scores = week ? G.scores(league, st, clk, week, sd) : {};
    const rows = week ? G.rows(league, st, clk, week) : {};
    const players = {};
    const addP = (id) => { if (!players[id]) { const r = G.row(league, clk, week || 1, id, rows); players[id] = { n: r.n, pos: r.pos, tm: r.tm, inj: r.inj, j: r.j }; } };
    Object.keys(st.rosters).forEach(t => st.rosters[t].forEach(e => addP(e.id)));
    (st.tx || []).slice(-40).forEach(t => (t.adds || []).concat(t.drops || []).forEach(addP));
    (st.trades || []).filter(t => ['offered', 'review', 'waiting'].indexOf(t.status) > -1).forEach(t => t.give.concat(t.get).forEach(addP));
    const games = week ? SE.weekGames(s, week, sd.schedule || {}, bracket, standings) : [];
    const nflWeek = (clk.nfl.weeks || {})[week] || {};
    const live = D.live.cached || {};
    const nflGames = {};
    Object.keys(nflWeek).forEach(tm => { const g = nflWeek[tm], l = live[tm] || {}; nflGames[tm] = { opp: g.opp, home: g.home, at: g.at, tbd: !!g.tbd || undefined, s: l.s || (clk.now >= g.at ? 'in' : 'pre'), d: l.d || '', sc: l.sc || null }; });
    const draft = ST.get('draft');
    return {
      ok: true, v: 2, at: clk.now,
      league: { name: s.league.name, season: s.league.season, mode: s.league.mode }, logoV: league.logoV || 0,
      // when the 10-minute job last ran (so anyone can see the league is being kept up to date)
      ticked: (() => { try { return (JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_JOB_last') || '{}').at) || 0; } catch (e) { return 0; } })(),
      settings: s, divisions: league.divisions || [],
      // (a picture link that only gave a blank picture shows as no picture: the team's initials)
      teams: league.teams.map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev || '', logo: t.logo && !(LH.api && LH.api.blankLink && LH.api.blankLink(t)) ? t.logo : null, division: t.division || '', manager: manager(t.id) })),
      week: { current: clk.current, shown: week, playoff: !!inPlayoffs, bestBall: !!week && S.bestBallWeek(s, week), cal: clk.cal, first: s.schedule.startWeek },
      nfl: { games: nflGames, byes: clk.nfl.byes },
      players, rosters: st.rosters, scores, games, standings, bracket,
      results: sd.results || {}, finals: sd.final || {},
      waivers: Object.keys(st.waivers || {}).reduce((o, k) => { o[k] = st.waivers[k].until; return o; }, {}),
      held: Object.keys(st.held || {}).reduce((o, k) => { o[k] = st.held[k].team; return o; }, {}),
      order: st.order, faab: s.waivers.type === 'faab' ? st.faab : null,
      tx: (st.tx || []).slice(-60).reverse(),
      trades: (st.trades || []).filter(t => ['review', 'waiting'].indexOf(t.status) > -1).map(t => ({ id: t.id, from: t.from, to: t.to, give: t.give, get: t.get, status: t.status, reviewUntil: t.reviewUntil || 0, votes: Object.keys(t.votes || {}).length })),
      draft: draft ? { status: draft.status, type: draft.type, when: s.draft.when } : { status: 'none', when: s.draft.when },
      rules: LH.rulesText(s, league.teams.length),
      backup: LH.backup ? LH.backup.publicInfo() : null,
      money: s.money.enabled ? G.money(league, st, sd, standings, bracket, players, addP) : null,
      history: league.history || []
    };
  };
  // The Money page's numbers, with this season's keepers (and their names, for "Keeper Fee (J. Sample, R2)"). What
  // rounding kept back is shown only in the commissioner's Payments screen.
  G.money = (league, st, sd, standings, bracket, players, addP) => {
    const s = league.settings, keepers = (sd.keepers || []).filter(k => sd.keepersFor == null || sd.keepersFor === s.league.season);
    keepers.forEach(k => { if (k.player) addP(k.player); });
    return LH.money.summary(s, league.teams, sd.results || {}, st.tx || [], keepers, G.places(league, sd, standings, bracket), sd.payments || [], sd.carryIn);
  };
  // ---- Any week of the season, for the Past Weeks pages and My Team's week picker: a week that's begun has its
  // lineups and scores (a finished week the saved ones), a later week only its matchups and NFL games
  G.week = (week, now) => {
    const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, now || Date.now());
    const w = Number(week), first = s.schedule.startWeek, last = S.lastWeek(s);
    if (!w || w < first || w > last) throw new Error('That week isn’t part of this season.');
    const begun = clk.current == null ? true : w <= clk.current;
    const standings = G.standings(league, sd, (clk.current || 99) - 1);
    const bracket = w >= s.playoffs.startWeek ? G.bracket(league, sd, standings) : null;
    const done = !!(sd.final || {})[w] || (clk.current != null && w < clk.current);
    // (a finished week with no saved lineups, like one played before the league came here: just its scores)
    const res = (sd.results || {})[w], noLineups = done && res && !(sd.lineups || {})[w];
    const scores = noLineups ? league.teams.reduce((o, t) => { const v = U.num(res[t.id]); o[t.id] = { actual: v, proj: v, done: true, final: true, starters: [], bench: [], benchPts: 0, noPlayers: true }; return o; }, {})
      : begun ? G.scores(league, st, clk, w, sd) : {};
    const players = {};
    Object.keys(scores).forEach(t => (scores[t].starters || []).concat(scores[t].bench || []).forEach(p => { if (p && p.id) players[p.id] = { n: p.n, pos: p.pos, tm: p.tm, inj: p.inj, j: p.j }; }));
    const nflWeek = (clk.nfl.weeks || {})[w] || {}, live = w === clk.current || w === clk.shown ? (D.live.cached || {}) : {}, nfl = {};
    Object.keys(nflWeek).forEach(tm => { const g = nflWeek[tm], l = live[tm] || {}; nfl[tm] = { opp: g.opp, home: g.home, at: g.at, tbd: !!g.tbd || undefined, s: done ? 'post' : l.s || (clk.now >= g.at ? 'in' : 'pre'), d: done ? '' : l.d || '', sc: l.sc || null }; });
    return { ok: true, week: w, current: clk.current, final: done, playoff: w >= s.playoffs.startWeek, bestBall: S.bestBallWeek(s, w), teams: league.teams.map(t => ({ id: t.id, name: t.name })),
      scores, games: SE.weekGames(s, w, sd.schedule || {}, bracket, standings), nfl, players };
  };
  // A lineup set ahead for a later week takes over when that week begins: each player still on the team goes to his
  // planned spot (anyone added since goes to the bench, or stays on IR); if it no longer fits, the lineup stays as it was
  G.applyPlans = (league, st, clk) => {
    const plans = st.plans || {}, now = plans[clk.current] || {}, s = league.settings, ctx = G.ctx(league, st, clk, 'system');
    Object.keys(now).forEach(team => {
      const cur = st.rosters[team] || [], want = U.byKey(now[team] || [], 'id');
      const next = cur.map(e => ({ id: Number(e.id), slot: want[e.id] ? want[e.id].slot : e.slot === 'IR' ? 'IR' : 'BN' }));
      try { L.check(s, cur, next, ctx.info, () => false); const old = U.byKey(cur, 'id'); st.rosters[team] = next.map(e => Object.assign({}, old[e.id], { slot: e.slot })); } catch (e) {}
    });
    Object.keys(plans).forEach(w => { if (Number(w) <= clk.current) delete plans[w]; });
  };
  // Final places for the money page once the season is over
  G.places = (league, sd, standings, bracket) => {
    if (!bracket || !bracket.champion) return null;
    const totals = league.teams.map(t => ({ id: t.id, pts: U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])) })).sort((a, b) => b.pts - a.pts);
    return { champion: [bracket.champion, bracket.runnerUp, bracket.third].filter(Boolean), points: totals.map(x => x.id) };
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 5: what the app can ask for. One web address answers everything:
 *   GET  ?a=boot                 the league (also as JSONP with &callback=)
 *   POST {"a": "login", …}       everything else, as JSON in the body (sent as text/plain so browsers don't
 *                                need a preflight request). Signed-in requests carry "t": the sign-in token.
 * Every answer is { ok: true, … } or { ok: false, error: "a plain sentence" }.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, A = LH.auth, G = LH.league, M = LH.moves, L = LH.lineup, D = LH.data, DR = LH.draft;
  const API = LH.api = {};
  const fail = (msg) => { throw new Error(msg); };

  const json = (obj, callback) => {
    const text = JSON.stringify(obj);
    if (callback && /^[A-Za-z_$][\w$]{0,60}$/.test(callback)) return ContentService.createTextOutput(callback + '(' + text + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
    return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
  };
  // The league snapshot, cached for 45 seconds (any change clears it)
  API.bootCached = () => {
    const c = CacheService.getScriptCache(), v = c.get('LH_BOOT_V') || '0', key = 'LH_BOOT_' + v;
    try { const n = Number(c.get(key + '_n')); if (n) { const parts = c.getAll(Array.from({ length: n }, (_, i) => key + '_' + i)); let t = ''; for (let i = 0; i < n; i++) { if (parts[key + '_' + i] == null) { t = null; break; } t += parts[key + '_' + i]; } if (t) return t; } } catch (e) {}
    const text = JSON.stringify(G.boot());
    try { const o = {}; let n = 0; for (let i = 0; i < text.length; i += 90000) o[key + '_' + (n++)] = text.slice(i, i + 90000); o[key + '_n'] = String(n); c.putAll(o, 45); } catch (e) {}
    return text;
  };
  // A league that hides managers' names from visitors (display.publicNames off): the snapshot for anyone not signed in
  // has team names only (signed in, the app asks again by POST with the sign-in)
  API.forVisitors = (text) => {
    const lg = G.load();
    if (!lg || lg.settings.display.publicNames !== false) return text;
    const d = JSON.parse(text); d.namesHidden = true;
    (d.teams || []).forEach(t => { t.manager = ''; });
    (d.history || []).forEach(h => ['champion', 'points'].forEach(k => (h[k] || []).forEach(x => { if (x) x.manager = ''; })));
    return JSON.stringify(d);
  };
  // Any week of the season for anyone (kept for 6 hours once it's final, 2 minutes before that)
  API.publicWeek = (w) => {
    const c = CacheService.getScriptCache(), season = G.load().settings.league.season;
    const fin = 'LH_PW_' + season + '_' + Number(w), cur = fin + '_' + (c.get('LH_BOOT_V') || '0');
    try { const hit = c.get(fin) || c.get(cur); if (hit) return JSON.parse(hit); } catch (e) {}
    const d = G.week(Number(w));
    try { const t = JSON.stringify(d); if (t.length < 95000) c.put(d.final ? fin : cur, t, d.final ? 21600 : 120); } catch (e) {}
    return d;
  };
  // The latest 100 pickups, drops and trades, with each player's name (fees only when the league shows them)
  API.publicActivity = () => {
    const league = G.load(), st = G.state(), s = league.settings, uni = LH.data.universe(s.league.season).p;
    const list = (st.tx || []).filter(t => !t.undone && ((t.adds || []).length || (t.drops || []).length)).slice(-100).reverse(), players = {};
    list.forEach(t => (t.adds || []).concat(t.drops || []).forEach(id => { const u = uni[id] || []; players[id] = { n: u[0] || 'Player ' + id, pos: u[1] || '', tm: u[2] || '' }; }));
    return { ok: true, teams: league.teams.map(t => ({ id: t.id, name: t.name })), players,
      tx: list.map(t => ({ at: t.at, type: t.type, team: t.team, adds: t.adds || [], drops: t.drops || [], tradeId: t.tradeId || undefined, fee: s.money.showFees ? t.fee : undefined })) };
  };
  // A picture from the web (ESPN's own pictures need the ESPN codes): { type, bytes }, or an error in plain words
  // A picture's width and height from its first bytes (PNG, GIF, JPEG, WebP; null for anything else, like SVG)
  API.picSize = (bytes) => {
    const b = (i) => ((bytes[i] || 0) + 256) % 256, be16 = (i) => b(i) * 256 + b(i + 1), le16 = (i) => b(i) + b(i + 1) * 256;
    const n = bytes.length;
    if (n > 24 && b(0) === 0x89 && b(1) === 0x50) return { w: be16(16) * 65536 + be16(18), h: be16(20) * 65536 + be16(22) };
    if (n > 10 && b(0) === 0x47 && b(1) === 0x49) return { w: le16(6), h: le16(8) };
    if (n > 30 && b(0) === 0x52 && b(8) === 0x57) {
      const kind = String.fromCharCode(b(12), b(13), b(14), b(15));
      if (kind === 'VP8 ') return { w: le16(26) & 0x3fff, h: le16(28) & 0x3fff };
      if (kind === 'VP8L') return { w: 1 + (((b(22) & 0x3f) << 8) | b(21)), h: 1 + (((b(24) & 0x0f) << 10) | (b(23) << 2) | ((b(22) & 0xc0) >> 6)) };
      if (kind === 'VP8X') return { w: 1 + (b(24) | (b(25) << 8) | (b(26) << 16)), h: 1 + (b(27) | (b(28) << 8) | (b(29) << 16)) };
      return null;
    }
    if (n > 4 && b(0) === 0xff && b(1) === 0xd8) {
      for (let i = 2; i + 9 < n;) {
        if (b(i) !== 0xff) { i++; continue; }
        const m = b(i + 1);
        if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; }
        if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: be16(i + 7), h: be16(i + 5) };
        i += 2 + be16(i + 2);
      }
    }
    return null;
  };
  API.blankPicture = (bytes) => { const z = API.picSize(bytes); return !!z && (z.w <= 8 || z.h <= 8); };
  // a kept picture (a data: link) that's blank
  const blankData = (src) => { const m = /^data:image\/[a-z+.-]+;base64,(.*)$/.exec(String(src || '')); if (!m || src.length > 2000) return false; try { return API.blankPicture(Utilities.base64Decode(m[1])); } catch (e) { return false; } };
  API.fetchPicture = (url) => {
    const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', Accept: 'image/*,*/*;q=0.8' };
    const espn = /^https?:\/\/[^\/]*espn\.com\//.test(url), s2 = espn ? ST.secret('espn_s2') : '', swid = espn ? ST.secret('SWID') : '';
    if (s2 && swid) headers.Cookie = 'espn_s2=' + s2 + '; SWID=' + swid;
    // (redirects are followed by hand, so the ESPN codes only ever go to ESPN)
    const get = (u, h) => {
      for (let hop = 0; hop < 4; hop++) {
        const res = UrlFetchApp.fetch(u, { headers: h, muteHttpExceptions: true, followRedirects: false }), code = res.getResponseCode();
        if (code < 300 || code > 399) return res;
        const hd = res.getHeaders() || {}, loc = String(hd.Location || hd.location || '');
        if (!loc) return res;
        u = /^https?:\/\//.test(loc) ? loc : u.replace(/^(https?:\/\/[^\/]+).*$/, '$1') + (loc.charAt(0) === '/' ? '' : '/') + loc;
        if (!/^https?:\/\/[^\/]*espn\.com\//.test(u)) { h = Object.assign({}, h); delete h.Cookie; }
      }
      fail('That picture’s link goes around in circles.');
    };
    let r = get(url, headers);
    // ESPN's uploaded team pictures: asked the way ESPN's own site asks (signed in, from the fantasy site)
    if ((r.getResponseCode() === 401 || r.getResponseCode() === 403) && s2 && swid) {
      let dec = s2; try { dec = decodeURIComponent(s2); } catch (e) {}
      const h2 = Object.assign({}, headers, { Cookie: 'SWID=' + swid + '; espn_s2=' + dec, Referer: 'https://fantasy.espn.com/', Origin: 'https://fantasy.espn.com', 'X-Fantasy-Source': 'kona', 'X-Fantasy-Platform': 'kona-PROD' });
      const r2 = get(url, h2);
      if (r2.getResponseCode() === 200) r = r2; else fail('That picture’s website answered ' + r.getResponseCode() + ' (and ' + r2.getResponseCode() + ' when asked as ESPN’s site).');
    }
    if (r.getResponseCode() !== 200) fail('That picture’s website answered ' + r.getResponseCode() + (s2 ? '' : espn ? ' (the ESPN codes aren’t saved)' : '') + '.');
    const bytes = r.getContent(), head = bytes.slice(0, 64).map(x => (x + 256) % 256);
    let type = String((r.getHeaders() || {})['Content-Type'] || (r.getHeaders() || {})['content-type'] || '').split(';')[0].trim();
    if (!/^image\//.test(type)) type = head[0] === 0x89 && head[1] === 0x50 ? 'image/png' : head[0] === 0xff && head[1] === 0xd8 ? 'image/jpeg' : head[0] === 0x47 && head[1] === 0x49 ? 'image/gif' :
      head[0] === 0x52 && head[8] === 0x57 ? 'image/webp' : /^\s*<(\?xml|svg)/.test(String.fromCharCode.apply(null, head)) ? 'image/svg+xml' : '';
    if (!type) fail('That link isn’t a picture.');
    if (bytes.length > 4e6) fail('That picture is too big (over 4 MB).');
    if (API.blankPicture(bytes)) { const z = API.picSize(bytes); fail('That link gave a blank picture (' + z.w + ' by ' + z.h + ' pixels), so it wasn’t kept.'); }
    return { type, bytes };
  };
  // The 10-minute job keeps a copy of each team's picture in the league (a few per run), so it shows for everyone
  // without anyone signed in to ESPN. Big pictures are made small later by the commissioner's app. A picture that
  // couldn't be copied is tried again 6 hours later (3 tries), and why it failed shows in the commissioner's screens.
  //   LH_LOGO_TRIED: { team: { u: picture link, n: tries, at, r: 'ok' or why not } }
  const logoTried = () => { try { const t = JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_LOGO_TRIED') || '{}'); return t && typeof t === 'object' ? t : {}; } catch (e) { return {}; } };
  // a team whose picture link gave a blank picture the last time it was copied (shown as no picture until it's fixed)
  API.blankLink = (t) => { const lg = t && t.logo, x = lg && lg.type === 'url' ? logoTried()[t.id] : null; return !!(x && typeof x === 'object' && x.u === lg.value && /blank/.test(x.r || '')); };
  API.logoNotes = () => { const t = logoTried(), out = {}; Object.keys(t).forEach(k => { if (t[k] && typeof t[k] === 'object' && t[k].r !== 'ok') out[k] = t[k].r; }); return out; };
  API.collectLogos = () => ST.locked(() => {
    const league = G.load(); if (!league) return 0;
    const P = PropertiesService.getScriptProperties(), tried = logoTried(), now = Date.now();
    // A copy that turned out blank (ESPN once sent a 1 by 1 picture for a team's new logo): it goes, and the team's
    // picture link is copied again (a blank answer is then refused, and the league's site keeps its own picture)
    const kept = ST.get('logos');
    if (kept && kept.t) {
      let fixed = 0;
      league.teams.forEach(t => {
        if (!t.logo || t.logo.type !== 'stored' || !blankData(kept.t[t.id])) return;
        delete kept.t[t.id]; delete tried[t.id];
        t.logo = t.logoFrom && /^https?:\/\//.test(t.logoFrom) ? { type: 'url', value: t.logoFrom } : null;
        console.log('Logo for ' + t.name + ': the kept copy was blank, so it was taken out'); fixed++;
      });
      if (fixed) { kept.v = now; league.logoV = now; ST.put('logos', kept); ST.put('league', league); P.setProperty('LH_LOGO_TRIED', JSON.stringify(tried)); API.changed(); }
    }
    const due = (t) => { const x = tried[t.id]; if (!x || typeof x !== 'object' || x.u !== t.logo.value) return true; return x.r !== 'ok' && (x.n || 0) < 3 && now - (x.at || 0) > 6 * U.HOUR; };
    const todo = league.teams.filter(t => t.logo && t.logo.type === 'url' && /^https?:\/\//.test(t.logo.value) && due(t)).slice(0, 4);
    if (!todo.length) return 0;
    const d = ST.get('logos') || { v: 0, t: {} }; d.t = d.t || {};
    let made = 0; const v = Date.now();
    todo.forEach(t => {
      const was = tried[t.id] && typeof tried[t.id] === 'object' && tried[t.id].u === t.logo.value ? tried[t.id].n || 0 : 0;
      try {
        const pic = API.fetchPicture(t.logo.value);
        if (pic.bytes.length > 3e6) fail('That picture is too big to keep (over 3 MB).');
        d.t[t.id] = 'data:' + pic.type + ';base64,' + Utilities.base64Encode(pic.bytes);
        tried[t.id] = { u: t.logo.value, n: was + 1, at: now, r: 'ok' };
        t.logoFrom = t.logo.value; t.logo = { type: 'stored', value: String(v) }; made++;
      } catch (e) { tried[t.id] = { u: t.logo.value, n: was + 1, at: now, r: String(e.message || e).slice(0, 160) }; console.log('Logo for ' + t.name + ': ' + e.message); }
    });
    P.setProperty('LH_LOGO_TRIED', JSON.stringify(tried));
    if (made) { d.v = v; league.logoV = v; ST.put('logos', d); ST.put('league', league); API.changed(); }
    return made;
  });
  // Every team's logo by team name (the league's copy, or the picture link when there's no copy), for another page
  // that shows the league's logos (like a league website). "have" is the version that page already has.
  API.publicLogos = (have) => {
    const league = G.load(); if (!league || league.settings.league.public === false) return { ok: true, v: '0', byName: {} };
    const d = ST.get('logos') || { v: 0, t: {} };
    const sig = league.teams.map(t => t.name + '|' + (t.logo ? t.logo.type + ':' + t.logo.value : '')).join('\n');
    let h = 5381; for (let i = 0; i < sig.length; i++) h = ((h * 33) ^ sig.charCodeAt(i)) >>> 0;
    const v = String(d.v || 0) + '-' + h.toString(36);
    if (have != null && String(have) === v) return { ok: true, v, same: true };
    const byName = {};
    league.teams.forEach(t => {
      const lg = t.logo, src = !lg ? '' : lg.type === 'stored' ? (d.t || {})[t.id] || '' : lg.type === 'url' ? lg.value : '';
      if (src && !API.blankLink(t) && !blankData(src)) byName[t.name.toLowerCase()] = src;
    });
    return { ok: true, v, byName };
  };
  API.changed = () => { const c = CacheService.getScriptCache(); c.put('LH_BOOT_V', String(Date.now()), 21600); };

  // The league's own web address (the Google web app's, ending in /exec)
  API.webUrl = () => {
    const saved = PropertiesService.getScriptProperties().getProperty('LH_WEB_URL');
    if (saved) return saved;
    let u = ''; try { u = ScriptApp.getService().getUrl() || ''; } catch (e) {}
    return /\/exec$/.test(u) ? u : '';
  };
  // Editions that serve the app from the league's own Google web app: the page, with what its address asked for
  API.appPage = (p) => {
    const league = G.load(), name = league ? league.settings.league.name : (LH.PRODUCT || {}).name || 'League';
    const start = { setup: String(p.setup || ''), join: String(p.join || ''), go: String(p.go || ''), home: API.webUrl() };
    const page = HtmlService.createHtmlOutput(LH.APP_PAGE.replace('window.LH_START={}', 'window.LH_START=' + JSON.stringify(start).replace(/</g, '\\u003c')))
      .setTitle(name).addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
    try { if ((LH.PRODUCT || {}).iconUrl) page.setFaviconUrl(LH.PRODUCT.iconUrl); } catch (e) {}
    return page;
  };
  // The app served by the Google web app sends its requests straight through Google (google.script.run)
  API.call = (req) => {
    try { return API.handle(req || {}); }
    catch (err) { console.log('API ' + (req && req.a) + ' failed: ' + (err && err.stack || err)); return { ok: false, error: String(err && err.message || err) }; }
  };
  // A league with its public page turned off shows nothing to anyone not signed in: just its name and look, for the
  // sign-in screen (the app asks again with the sign-in, by POST)
  // (kept beside the cached snapshot, so a visitor's request doesn't load the whole league just to ask)
  API.isPrivate = () => {
    let c = null, key = '';
    try { c = CacheService.getScriptCache(); key = 'LH_PRIV_' + (c.get('LH_BOOT_V') || '0'); const hit = c.get(key); if (hit === '1' || hit === '0') return hit === '1'; } catch (e) { c = null; }
    // (a league that plays on ESPN is always open: its link is the league's page, with no sign-ins but the commissioner's)
    const lg = G.load(), shut = !!lg && lg.settings.league.public === false && lg.settings.league.mode !== 'espn';
    try { if (c) c.put(key, shut ? '1' : '0', 600); } catch (e) {}
    return shut;
  };
  API.privateBoot = () => {
    const s = G.load().settings;
    return { ok: true, v: 2, private: true, at: Date.now(), league: { name: s.league.name, season: s.league.season, mode: s.league.mode }, settings: { league: { name: s.league.name, public: false }, brand: s.brand } };
  };
  // The draft's TV board link carries a key while the public page is off, so the TV still needs no sign-in (the key only
  // opens what a visitor to a public league would see, plus the draft)
  API.boardKey = () => {
    const pr = PropertiesService.getScriptProperties();
    let k = pr.getProperty('LH_BOARD_KEY');
    if (!k) { k = Utilities.getUuid().replace(/-/g, '').slice(0, 20); pr.setProperty('LH_BOARD_KEY', k); }
    return k;
  };
  API.boardOk = (k) => { if (!k || !/^[0-9a-f]{20}$/.test(String(k))) return false; const saved = PropertiesService.getScriptProperties().getProperty('LH_BOARD_KEY'); return !!saved && saved === String(k); };
  API.closed = (req) => API.isPrivate() && !A.who(req.t) && !API.boardOk(req.k);
  API.doGet = (e) => {
    const p = (e && e.parameter) || {};
    try {
      if (LH.APP_PAGE && !p.a && !p.callback) return API.appPage(p);
      if (p.a === 'logos') return json(API.publicLogos(p.have), p.callback);
      if (p.a === 'ping') return json({ ok: true, at: Date.now(), version: LH.VERSION || '' }, p.callback);
      if (API.isPrivate() && !API.boardOk(p.k)) return json(API.privateBoot(), p.callback);
      // (a finished week's matchups and scores, and the latest moves: for the league's own website)
      if (p.a === 'week') return json(API.publicWeek(p.w), p.callback);
      if (p.a === 'activity') return json(API.publicActivity(), p.callback);
      const text = API.forVisitors(API.bootCached());
      if (p.callback && /^[A-Za-z_$][\w$]{0,60}$/.test(p.callback)) return ContentService.createTextOutput(p.callback + '(' + text + ');').setMimeType(ContentService.MimeType.JAVASCRIPT);
      return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
    } catch (err) { return json({ ok: false, error: String(err && err.message || err) }, p.callback); }
  };
  API.doPost = (e) => {
    let req = {};
    try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { return json({ ok: false, error: 'That request couldn’t be read.' }); }
    try { return json(API.handle(req)); }
    catch (err) { console.log('API ' + req.a + ' failed: ' + (err && err.stack || err)); return json({ ok: false, error: String(err && err.message || err) }); }
  };

  // ---- Helpers for the handlers
  const me = (req) => { const u = A.who(req.t); if (!u) fail('Please sign in again.'); return u; };
  const commish = (req) => { const u = me(req); if (u.role !== 'commish') fail('Only the commissioner can do that.'); return u; };
  const myTeam = (u, team, league) => {
    if (!league.teams.some(t => t.id === team)) fail('That team doesn’t exist.');
    if (u.role !== 'commish' && (u.teams || []).indexOf(team) < 0) fail('That isn’t your team.');
    return team;
  };
  // Load, change and save the league state inside the lock
  const change = (fn) => ST.locked(() => {
    const league = G.load(); if (!league) fail('The league isn’t set up yet.');
    const st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now());
    G.rollover(league, st, sd, clk);
    const out = fn(league, st, sd, clk);
    ST.put('state', st); ST.put('season', sd);
    API.changed();
    return out;
  });
  const meOut = (u) => {
    const league = G.load(), st = G.state() || {}, pu = A.publicUser(u);
    const teams = u.role === 'commish' ? league.teams.map(t => t.id) : (u.teams || []);
    pu.claims = (st.claims || []).filter(c => teams.indexOf(c.team) > -1 && (c.status === 'pending' || Date.now() - (c.doneAt || c.at) < 7 * U.DAY));
    pu.trades = (st.trades || []).filter(t => teams.indexOf(t.from) > -1 || teams.indexOf(t.to) > -1 || (t.status === 'review' && league.settings.trades.review === 'vote'))
      .filter(t => ['offered', 'review', 'waiting'].indexOf(t.status) > -1 || Date.now() - (t.doneAt || t.at) < 7 * U.DAY);
    pu.auto = (u.teams || []).reduce((o, t) => { o[t] = !!(st.auto || {})[t]; return o; }, {});
    pu.swaps = (st.swaps || []).filter(w => teams.indexOf(w.team) > -1);
    // names for the players in those claims and swaps (one claimed off waivers may be on no roster yet)
    pu.players = {};
    try {
      const uni = D.universe(league.settings.league.season).p || {};
      const add = (id) => { const x = id && uni[id]; if (x && !pu.players[id]) pu.players[id] = { n: x[0], pos: x[1], tm: x[2] || '' }; };
      pu.claims.forEach(c => { add(c.add); add(c.drop); });
      pu.swaps.forEach(w => { add(w.original); add(w.temp); (w.choices || []).forEach(add); });
    } catch (e) { pu.players = {}; }
    pu.myTeams = u.teams || [];
    pu.pushTopic = (u.prefs && u.prefs.push && u.prefs.push.topic) || '';
    return pu;
  };

  API.handle = (req) => {
    const a = String(req.a || '');
    const h = API.HANDLERS[a];
    if (!h) fail('Unknown request.');
    if (ESPN_OFF[a] || (req.t && a !== 'boot') || a === 'login') espnOnly(req, a);
    const out = Object.assign({ ok: true }, h(req) || {});
    if (a === 'login' && out.token && espnLeague()) { const u = A.who(out.token); if (u && u.role !== 'commish') { A.signOutEverywhere(u.id); fail(ESPN_SIGNIN); } }
    return out;
  };
  // A league that keeps playing on ESPN: the commissioner runs this app and shares its link. Nobody else has a login
  // here, so the message board, invites, logins for managers, keeper picks and the like aren't here (they're on ESPN),
  // and a manager's old sign-in just goes back to the league's page.
  const ESPN_OFF = { msgs: 1, post: 1, dm: 1, join: 1, invitedTeam: 1, invite: 1, addUser: 1, announce: 1, keeperPick: 1, keeperLock: 1, lineupPlan: 1 };
  const ESPN_SIGNIN = 'This league plays on ESPN, so only the commissioner signs in here. Everything else is on the league’s link, no sign-in needed.';
  const espnLeague = () => { const lg = G.load(); return !!lg && lg.settings.league.mode === 'espn'; };
  const espnOnly = (req, a) => {
    if (!espnLeague()) return;
    if (ESPN_OFF[a]) fail(a === 'join' || a === 'invitedTeam' ? ESPN_SIGNIN : 'This league plays on ESPN, so that’s done on ESPN. This app is the league’s page, run by the commissioner.');
    const u = req.t ? A.who(req.t) : null;
    if (u && u.role !== 'commish') req.t = '';
  };

  API.HANDLERS = {
    boot: (req) => API.closed(req) ? API.privateBoot() : JSON.parse(req.t && A.who(req.t) ? API.bootCached() : API.forVisitors(API.bootCached())),
    // Any week's matchups, lineups and scores (Past Weeks, My Team's week picker), plus your own lineup set ahead for
    // a later week (req.team)
    week: (req) => {
      if (API.closed(req)) me(req);
      const out = G.week(req.week);
      if (req.team && req.t && !out.scores[req.team]) {
        const u = A.who(req.t), league = G.load();
        // (only the team's own managers and the commissioner see it)
        if (u && (u.role === 'commish' || (u.teams || []).indexOf(req.team) > -1) && league.teams.some(t => t.id === req.team)) out.plan = ((G.state().plans || {})[out.week] || {})[req.team] || null;
      }
      return out;
    },

    // ---- Signing in
    login: (req) => { const s = A.login(req.login, req.password); return { token: s.token, me: meOut(A.who(s.token)) }; },
    logout: (req) => { if (req.t) ST.locked(() => A.endSession(req.t)); return {}; },
    join: (req) => ST.locked(() => {
      const doc = A.doc(), uid = A.join(doc, String(req.code || ''), { username: req.username, password: req.password, name: req.name, email: req.email });
      ST.put('users', doc); API.changed();
      const s = A.startSession(uid); return { token: s.token, me: meOut(A.who(s.token)) };
    }),
    invitedTeam: (req) => { const inv = A.doc().invites[String(req.code || '')]; if (!inv || inv.exp < Date.now()) fail('That invite link has expired. Ask the commissioner for a new one.'); const t = G.load().teams.filter(x => x.id === inv.team)[0]; return { team: t ? t.name : '' }; },
    forgot: (req) => {
      const s = (G.load() || {}).settings;
      ST.locked(() => {
        const doc = A.doc(), hit = A.forgot(doc, req.login);
        if (!hit) return;
        ST.put('users', doc);
        if (s && s.notify.email) LH.notify.email(hit.user, 'Your password reset code', 'Your code is ' + hit.code + '. It works for 30 minutes.\n\nIf you didn’t ask for this, you can ignore this email.', true);
      });
      return { message: s && s.notify.email ? 'If that account has an email address, a code is on its way. It works for 30 minutes.' : 'Email isn’t turned on for this league. Ask your commissioner for a temporary password.' };
    },
    reset: (req) => ST.locked(() => { const doc = A.doc(), uid = A.reset(doc, req.login, req.code, req.password); ST.put('users', doc); A.signOutEverywhere(uid); const s = A.startSession(uid); return { token: s.token, me: meOut(A.who(s.token)) }; }),

    // ---- Your account
    me: (req) => ({ me: meOut(me(req)) }),
    password: (req) => ST.locked(() => {
      const u = me(req), doc = A.doc();
      if (!doc.users[u.id].mustChange && A.hash(String(req.old || ''), doc.users[u.id].salt) !== doc.users[u.id].hash) fail('Your current password isn’t right.');
      A.setPassword(doc, u.id, req.password); delete doc.users[u.id].mustChange; ST.put('users', doc); return {};
    }),
    profile: (req) => ST.locked(() => {
      const u = me(req), doc = A.doc(), x = doc.users[u.id];
      if (req.name != null) { const n = String(req.name).trim(); if (!n) fail('Type your name.'); x.name = n.slice(0, 40); }
      if (req.username != null) x.username = A.checkUsername(doc, req.username, u.id);
      if (req.email != null) x.email = A.checkEmail(req.email);
      ST.put('users', doc); API.changed(); return { me: meOut(Object.assign({ id: u.id }, x)) };
    }),
    prefs: (req) => ST.locked(() => {
      const u = me(req), doc = A.doc(), x = doc.users[u.id];
      x.prefs = Object.assign({}, x.prefs || {}, LH.notify.cleanPrefs(req.prefs || {}, x.prefs || {}));
      ST.put('users', doc); return { me: meOut(Object.assign({ id: u.id }, x)) };
    }),
    testPush: (req) => { const u = me(req); LH.notify.send([u.id], { kind: 'test', title: 'Notifications are working', body: 'This is how league news will show up.', path: '#settings' }, true); return { message: 'Sent. It should show up in a few seconds.' }; },
    team: (req) => change((league) => {
      const u = me(req), team = myTeam(u, req.team, league), t = league.teams.filter(x => x.id === team)[0];
      if (req.name != null) { const n = String(req.name).trim(); if (!n || n.length > 40) fail('Team names are 1 to 40 characters.'); t.name = n; }
      if (req.abbrev != null) t.abbrev = String(req.abbrev).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
      if (req.logo !== undefined) t.logo = req.logo ? LH.brand.cleanImage(req.logo) : null;
      ST.put('league', league); return {};
    }),

    // ---- Lineups
    lineup: (req) => change((league, st, sd, clk) => {
      const u = me(req), team = myTeam(u, req.team, league), s = league.settings;
      if (S.bestBallWeek(s, clk.current)) fail('Lineups set themselves this week: your best possible lineup counts.');
      const ctx = G.ctx(league, st, clk, u.id);
      const next = (req.roster || []).map(e => ({ id: Number(e.id), slot: String(e.slot) }));
      L.check(s, st.rosters[team], next, ctx.info, ctx.locked, ctx.lockWhy);
      const old = U.byKey(st.rosters[team], 'id');
      st.rosters[team] = next.map(e => Object.assign({}, old[e.id], { slot: e.slot }));
      return {};
    }),
    // A lineup for a later week (My Team's week picker): kept until that week begins, then it becomes the lineup
    lineupPlan: (req) => change((league, st, sd, clk) => {
      const u = me(req), team = myTeam(u, req.team, league), s = league.settings, w = Number(req.week);
      if (!w || clk.current == null || w <= clk.current || w > S.lastWeek(s)) fail('Pick a week that hasn’t started yet.');
      if (S.bestBallWeek(s, w)) fail('Lineups set themselves that week: your best possible lineup counts.');
      const ctx = G.ctx(league, st, clk, u.id), next = (req.roster || []).map(e => ({ id: Number(e.id), slot: String(e.slot) }));
      L.check(s, st.rosters[team], next, ctx.info, () => false);
      st.plans = st.plans || {}; (st.plans[w] = st.plans[w] || {})[team] = next;
      return {};
    }),
    autoLineup: (req) => change((league, st, sd, clk) => {
      const u = me(req), team = myTeam(u, req.team, league);
      if (!league.settings.lineup.autoAllowed) fail('Automatic lineups are turned off in this league.');
      st.auto = st.auto || {}; st.auto[team] = !!req.on;
      if (req.on) G.autoLineups(league, st, clk);
      return {};
    }),
    bestLineup: (req) => change((league, st, sd, clk) => {
      const u = me(req), team = myTeam(u, req.team, league), s = league.settings;
      const ctx = G.ctx(league, st, clk, u.id), rows = G.rows(league, st, clk, clk.current);
      st.rosters[team] = L.autoSet(s, st.rosters[team], ctx.info, ctx.locked, id => { const r = G.row(league, clk, clk.current, id, rows); return r.bye ? null : r.p; });
      return {};
    }),

    // ---- Players, pickups and waivers
    players: (req) => {
      if (API.isPrivate()) me(req);
      const league = G.load(), st = G.state(), s = league.settings, clk = G.clock(league, Date.now());
      const uni = D.universe(s.league.season).p, ctx = G.ctx(league, st, clk, '');
      const q = String(req.q || '').trim().toLowerCase(), pos = String(req.pos || '');
      let ids = Object.keys(uni).filter(id => (!pos || uni[id][1] === pos) && (!q || uni[id][0].toLowerCase().indexOf(q) > -1));
      if (req.show !== 'all') ids = ids.filter(id => !M.owner(st, id) && M.status(st, s, id, ctx) !== 'held');
      // best projected first: the 250 most-owned players (anyone who could matter), then sorted by this week's projection
      ids.sort((a, b) => uni[b][3] - uni[a][3]);
      ids = ids.slice(0, 250);
      const rows = D.lookup(s.league.season, clk.current || s.schedule.startWeek, ids, G.keepStats(s));
      const proj = (id) => LH.scoring.points((rows[id] || {}).p, s.scoring, true) || 0;
      ids.sort((a, b) => (proj(b) - proj(a)) || (uni[b][3] - uni[a][3]));
      ids = ids.slice(0, Math.min(80, Number(req.limit) || 50));
      const list = ids.map(id => {
        const r = rows[id] || {}, tm = r.tm || uni[id][2], status = M.status(st, s, id, ctx);
        return { id: Number(id), n: r.n || uni[id][0], pos: uni[id][1], tm, inj: r.inj || '', j: r.j || '', own: uni[id][3], status, until: status === 'waivers' ? M.waiverUntil(st, s, id, ctx) : 0,
          proj: proj(id), pts: LH.scoring.points(r.a, s.scoring), sa: r.a || null, bye: clk.nfl.byes[tm] || null, game: ((clk.nfl.weeks || {})[clk.current] || {})[tm] || null };
      });
      return { players: list, week: clk.current };
    },
    add: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); const tx = M.addFree(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, G.ctx(league, st, clk, u.id)); LH.notify.moveNews(league, tx); return { tx }; }),
    drop: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { tx: M.drop(st, league.settings, team, Number(req.drop), G.ctx(league, st, clk, u.id)) }; }),
    claim: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { claim: M.claim(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, req.bid, G.ctx(league, st, clk, u.id)) }; }),
    cancelClaim: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.cancelClaim(st, team, req.id); return {}; }),
    editClaim: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { claim: M.editClaim(st, league.settings, team, req.id, req.drop, req.bid, G.ctx(league, st, clk, u.id)) }; }),
    // The kicker and defense bye-week swap
    byeSwap: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { swap: M.byeSwap(st, league.settings, team, String(req.pos || ''), Number(req.original), req.choices || [], !!req.best, G.ctx(league, st, clk, u.id)) }; }),
    cancelSwap: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); return { swap: M.cancelSwap(st, team, req.id) }; }),
    rankClaims: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.rankClaims(st, team, req.ids || []); return {}; }),

    // ---- Trades
    trade: (req) => change((league, st, sd, clk) => { const u = me(req), from = myTeam(u, req.from, league); const t = M.propose(st, league.settings, from, req.to, req.give, req.get, G.ctx(league, st, clk, u.id), { dropFrom: req.dropFrom, note: req.note }); LH.notify.tradeNews(league, t, 'offered'); return { trade: t }; }),
    tradeRespond: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); const t = M.respond(st, league.settings, team, req.id, !!req.accept, G.ctx(league, st, clk, u.id), req.dropTo); LH.notify.tradeNews(league, t, t.status); return { trade: t }; }),
    tradeCancel: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { trade: M.cancelTrade(st, team, req.id, G.ctx(league, st, clk, u.id)) }; }),
    tradeVote: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { trade: M.vote(st, league.settings, team, req.id, !!req.veto, G.ctx(league, st, clk, u.id)) }; }),

    // ---- Draft
    // The draft (anyone may look, like the rest of the league's public data: the TV board uses this too). With the
    // version it already has, the answer is just { same: true } until something changes.
    draft: (req) => { if (API.closed(req)) me(req); return LH.drafting.poll(req); },
    draftPick: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); DR.pick(d, s, team, Number(req.player), Object.assign(ctx, { commish: u.role === 'commish' && req.asCommish, n: req.n })); }),
    // Autopick for my team (I'm leaving, or I'm back)
    draftAway: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); DR.setAway(d, team, !!req.on, ctx.now); }),
    draftQueue: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); d.queues[team] = (req.ids || []).map(Number).slice(0, 100); }),
    draftNominate: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); DR.nominate(d, s, team, Number(req.player), req.bid, Object.assign(ctx, { commish: u.role === 'commish' && req.asCommish })); }),
    draftBid: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); DR.bid(d, s, team, req.amount, ctx); }),
    draftPlayers: () => { const league = G.load(); return { ranked: LH.drafting.ranked(league), players: LH.drafting.playerList(league) }; },

    // ---- Commissioner
    settings: (req) => change((league) => { commish(req); league.settings = S.apply(league.settings, req.changes || {}); ST.put('league', league); return { settings: league.settings }; }),
    teams: (req) => change((league) => {
      commish(req);
      const moved = {};
      if (req.divisions) {
        // A division keeps its id, and so its teams, when its name is the same (capitals and spaces at the ends don't
        // count); a renamed one keeps it by its id or its place in the list. Only a new division gets a new id.
        const norm = (x) => String(x == null ? '' : x).trim().toLowerCase(), old = league.divisions || [], used = {};
        const list = (req.divisions || []).map(d => ({ id: String((d && d.id) || ''), name: String((d && d.name) || '').trim().slice(0, 30) })).filter(d => d.name);
        const stays = (o) => list.some(x => norm(x.name) === norm(o.name));
        league.divisions = list.map((d, i) => {
          let hit = old.filter(o => !used[o.id] && norm(o.name) === norm(d.name))[0];
          if (!hit) hit = old.filter(o => !used[o.id] && o.id === d.id && !stays(o))[0];
          if (!hit && list.length === old.length && old[i] && !used[old[i].id] && !stays(old[i])) hit = old[i];
          let id = hit ? hit.id : '';
          for (let k = 1; !id; k++) if (!used['d' + k] && !old.some(o => o.id === 'd' + k)) id = 'd' + k;
          used[id] = 1; if (d.id && d.id !== id) moved[d.id] = id;
          return { id, name: d.name };
        });
      }
      const ok = {}; (league.divisions || []).forEach(d => { ok[d.id] = 1; });
      (req.teams || []).forEach(x => {
        const t = league.teams.filter(y => y.id === x.id)[0]; if (!t) return;
        if (x.name != null) { const n = String(x.name).trim(); if (!n) fail('Every team needs a name.'); t.name = n.slice(0, 40); }
        if (x.abbrev != null) t.abbrev = String(x.abbrev).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase();
        // (a division that isn't in the league is ignored, so a team never ends up in one that doesn't exist)
        if (x.division !== undefined) { const d = String(x.division || ''), to = moved[d] || d; if (!to || ok[to]) t.division = to; }
        if (x.logo !== undefined) t.logo = x.logo ? LH.brand.cleanImage(x.logo) : null;
      });
      // teams in a division that was removed have none
      league.teams.forEach(t => { if (t.division && !ok[t.division]) t.division = ''; });
      ST.put('league', league); return {};
    }),
    users: (req) => { commish(req); const doc = A.doc(); return { users: Object.keys(doc.users).map(k => A.publicUser(Object.assign({ id: k }, doc.users[k]))), invites: Object.keys(doc.invites).map(c => ({ code: c, team: doc.invites[c].team, exp: doc.invites[c].exp })) }; },
    invite: (req) => ST.locked(() => { commish(req); const doc = A.doc(), code = A.invite(doc, req.team); ST.put('users', doc); return { code }; }),
    userSet: (req) => ST.locked(() => {
      const c = commish(req), doc = A.doc(), x = doc.users[req.uid]; if (!x) fail('That person isn’t in the league.');
      if (req.teams) x.teams = req.teams.slice(0, 3);
      if (req.role) { if (req.uid === c.id && req.role !== 'commish') fail('You can’t remove yourself as commissioner.'); x.role = req.role === 'commish' ? 'commish' : 'manager'; }
      if (req.remove) { if (req.uid === c.id) fail('You can’t remove yourself.'); delete doc.users[req.uid]; A.signOutEverywhere(req.uid); }
      ST.put('users', doc); API.changed(); return {};
    }),
    tempPassword: (req) => ST.locked(() => { commish(req); const doc = A.doc(); if (!doc.users[req.uid]) fail('That person isn’t in the league.'); const pw = A.temporary(doc, req.uid); ST.put('users', doc); A.signOutEverywhere(req.uid); return { password: pw }; }),
    commishMove: (req) => change((league, st, sd, clk) => { const u = commish(req); return { tx: M.commishMove(st, league.settings, req.team, req.adds, req.drops, G.ctx(league, st, clk, u.id), req.note || 'Commissioner move') }; }),
    commishLineup: (req) => change((league, st, sd, clk) => {
      const u = commish(req), s = league.settings, ctx = G.ctx(league, st, clk, u.id);
      const next = (req.roster || []).map(e => ({ id: Number(e.id), slot: String(e.slot) }));
      L.check(s, st.rosters[req.team], next, ctx.info, () => false);
      st.rosters[req.team] = next;
      if (req.week && sd.lineups && sd.lineups[req.week]) { sd.lineups[req.week][req.team] = U.clone(next); G.finalize(league, st, sd, clk, Number(req.week), false); }
      M.init(st, s, league.teams); st.tx.push({ id: U.id('x'), at: Date.now(), week: clk.current, type: 'commish', team: req.team, adds: [], drops: [], fee: 0, by: u.id, note: req.note || 'Commissioner changed the lineup' });
      return {};
    }),
    undo: (req) => change((league, st, sd, clk) => { const u = commish(req); return { tx: M.undo(st, league.settings, req.id, G.ctx(league, st, clk, u.id)) }; }),
    tradeReview: (req) => change((league, st, sd, clk) => { const u = commish(req); const t = M.review(st, league.settings, req.id, !!req.approve, G.ctx(league, st, clk, u.id)); LH.notify.tradeNews(league, t, t.status); return { trade: t }; }),
    waiversNow: (req) => change((league, st, sd, clk) => { const u = commish(req); const res = M.processWaivers(st, league.settings, G.ctx(league, st, clk, u.id)); LH.notify.waiverNews(league, res); return { results: res.length }; }),
    schedule: (req) => change((league, st, sd) => {
      commish(req);
      if (req.make) sd.schedule = LH.season.makeSchedule(league.settings, league.teams, String(Date.now()));
      if (req.week && req.games) { const ids = league.teams.map(t => t.id); req.games.forEach(g => { if (ids.indexOf(g[0]) < 0 || ids.indexOf(g[1]) < 0 || g[0] === g[1]) fail('Each game needs two different teams.'); }); sd.schedule[req.week] = req.games; }
      return { schedule: sd.schedule };
    }),
    rescore: (req) => change((league, st, sd, clk) => { commish(req); return { results: G.finalize(league, st, sd, clk, Number(req.week), false) }; }),
    // a payment in (positive) or out to the team (negative), with how it was paid and a note
    payment: (req) => change((league, st, sd) => {
      const u = commish(req), amount = U.round(Number(req.amount) || 0, 2);
      if (!league.teams.some(t => t.id === req.team)) fail('Pick a team.');
      if (!amount) fail('Type the amount.');
      sd.payments = sd.payments || [];
      sd.payments.push({ team: req.team, amount, method: String(req.method || '').trim().slice(0, 30), note: String(req.note || '').trim().slice(0, 100), at: Date.now(), by: u.id });
      return { payments: sd.payments };
    }),
    paymentRemove: (req) => change((league, st, sd) => {
      commish(req);
      const before = (sd.payments || []).length;
      sd.payments = (sd.payments || []).filter(p => !(p.at === Number(req.at) && p.team === req.team));
      if (sd.payments.length === before) fail('That payment was already removed.');
      return { payments: sd.payments };
    }),
    // ---- Payment options and payout choices: their own document, never in what the app loads for everyone
    payInfo: (req) => {
      const u = me(req), league = G.load(), pay = ST.get('pay') || {}, boss = u.role === 'commish';
      const mine = boss ? league.teams.map(t => t.id) : (u.teams || []), prefs = {};
      mine.forEach(t => { if ((pay.prefs || {})[t]) prefs[t] = pay.prefs[t]; });
      return { options: pay.options || [], prefs, payments: boss ? ((G.seasonDoc() || {}).payments || []) : null };
    },
    payOptions: (req) => ST.locked(() => {
      commish(req);
      const pay = ST.get('pay') || {};
      pay.options = LH.money.cleanOptions(req.options, pay.options);
      ST.put('pay', pay);
      return { options: pay.options };
    }),
    payPref: (req) => ST.locked(() => {
      const u = me(req), team = myTeam(u, req.team, G.load()), pay = ST.get('pay') || {};
      pay.prefs = pay.prefs || {};
      const p = LH.money.cleanPref(req, pay.options || []);
      if (p) pay.prefs[team] = Object.assign(p, { at: Date.now(), by: u.id }); else delete pay.prefs[team];
      ST.put('pay', pay);
      return { pref: pay.prefs[team] || null };
    }),
    announce: (req) => { commish(req); const league = G.load(); LH.notify.everyone(league, { kind: 'news', title: league.settings.league.name, body: String(req.text || '').slice(0, 1000), path: '#home' }); return { message: 'Sent.' }; },
    espn: (req) => { commish(req); if (req.leagueId != null) ST.locked(() => { const league = G.load(); league.settings.data.espnLeagueId = String(req.leagueId).replace(/\D/g, ''); ST.put('league', league); }); if (req.s2 != null) ST.secret('espn_s2', String(req.s2).replace(/["'\s]/g, '')); if (req.swid != null) { let w = String(req.swid).replace(/["'\s]/g, ''); if (w && w[0] !== '{') w = '{' + w; if (w && w.slice(-1) !== '}') w += '}'; ST.secret('SWID', w); } return { connected: !!ST.secret('espn_s2') }; },
    espnImport: (req) => { const u = commish(req); const out = LH.espnImport.run(req.parts || ['settings', 'teams', 'schedule', 'rosters', 'results', 'draft', 'history'], u.id); API.changed(); return out; },
    mirror: (req) => { commish(req); if (req.on && !(LH.PRODUCT || {}).espnTrial) fail('Import your league from ESPN instead: it brings in the teams, schedule, rosters, results, and past seasons.'); if (req.on != null) ST.locked(() => { const league = G.load(); league.settings.data.mirror = !!req.on; ST.put('league', league); }); if (req.run) LH.mirror.run(true); return { log: (ST.get('mirror') || { log: [] }).log.slice(-200).reverse() }; },
    // A short link to the app (TinyURL, no account needed), saved for everyone to see in Share the App
    shortLink: (req) => {
      commish(req);
      const league = G.load(), url = String(league.settings.data.appUrl || '');
      if (!/^https:\/\//.test(url)) fail('The app’s address isn’t known yet. Open the app from its link once, then try again.');
      const alias = String(req.alias || '').trim().replace(/[^A-Za-z0-9-]/g, '').slice(0, 30);
      const r = UrlFetchApp.fetch('https://tinyurl.com/api-create.php?url=' + encodeURIComponent(url) + (alias ? '&alias=' + encodeURIComponent(alias) : ''), { muteHttpExceptions: true });
      const t = String(r.getContentText() || '').trim();
      if (r.getResponseCode() !== 200 || !/^https:\/\/tinyurl\.com\/[\w-]+$/.test(t)) fail(alias ? 'That short name is taken (or not allowed). Try another one.' : 'TinyURL didn’t answer. Try again in a minute.');
      ST.locked(() => { const lg = G.load(); lg.settings.data.shortUrl = t; ST.put('league', lg); });
      API.changed();
      return { url: t };
    },
    // Team logos kept in the league itself (pictures from ESPN or other sites that don't show everywhere): the
    // Google side fetches the original (with the ESPN codes for ESPN's own pictures), the commissioner's browser makes
    // a small icon, and the league keeps it. Everyone's app gets them once per change.
    logos: (req) => { if (API.closed(req)) return { v: 0, logos: {}, notes: {} }; const d = ST.get('logos') || { v: 0, t: {} }; return { v: d.v || 0, logos: d.t || {}, notes: API.logoNotes() }; },
    logoFetch: (req) => {
      const u = me(req), league = G.load(), t = league.teams.filter(x => x.id === req.team)[0];
      if (!t) fail('That team doesn’t exist.');
      if (u.role !== 'commish' && (u.teams || []).indexOf(t.id) < 0) fail('That isn’t your team.');
      const url = String((t.logo && t.logo.type === 'url' && t.logo.value) || '');
      if (!/^https?:\/\//.test(url)) fail('That team’s logo isn’t a picture link.');
      const pic = API.fetchPicture(url);
      return { type: pic.type, data: Utilities.base64Encode(pic.bytes) };
    },
    logoStore: (req) => {
      const u = me(req), data = String(req.data || '');
      if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/.test(data) || data.length > 160000) fail('That picture couldn’t be saved.');
      if (blankData(data)) fail('That picture is blank, so it wasn’t saved.');
      // (a smaller icon of a picture the league already keeps is welcome too)
      return ST.locked(() => {
        const league = G.load(), t = league.teams.filter(x => x.id === req.team)[0];
        if (!t) fail('That team doesn’t exist.');
        if (u.role !== 'commish' && (u.teams || []).indexOf(t.id) < 0) fail('That isn’t your team.');
        const d = ST.get('logos') || { v: 0, t: {} }, v = Date.now();
        d.t = d.t || {}; d.t[t.id] = data; d.v = v;
        if (t.logo && t.logo.type === 'url') t.logoFrom = t.logo.value;
        t.logo = { type: 'stored', value: String(v) }; league.logoV = v;
        ST.put('logos', d); ST.put('league', league); API.changed();
        return { v };
      });
    },
    draftSetup: (req) => LH.drafting.setup(req, commish(req)),
    draftControl: (req) => LH.drafting.control(req, commish(req)),
    boardLink: (req) => { commish(req); return { key: API.isPrivate() ? API.boardKey() : '' }; },
    status: (req) => { commish(req); return { status: LH.jobs.status() }; }
  };
  // A league that plays on ESPN makes its moves there (this app copies them in within minutes)
  ['lineup', 'autoLineup', 'bestLineup', 'add', 'drop', 'claim', 'cancelClaim', 'rankClaims', 'trade', 'tradeRespond', 'tradeCancel', 'tradeVote', 'draftPick', 'draftQueue', 'draftNominate', 'draftBid'].forEach(k => {
    const h = API.HANDLERS[k];
    if (h) API.HANDLERS[k] = (req) => { const lg = G.load(); if (lg && lg.settings.league.mode === 'espn') fail('Your league plays on ESPN, so make this change in the ESPN app. It shows up here within a few minutes.'); return h(req); };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 6: notifications. Email (Google's MailApp, about 100 a day on a free account) and phone notifications
 * through the free ntfy app: each person who turns them on gets a private, unguessable topic, and tapping a
 * notification opens the app at the right page. Everyone picks which kinds they want.
 * When the league has email turned off, nothing is emailed (it's still written to the outbox log the commissioner sees).
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store, A = LH.auth;
  const N = LH.notify = {};
  N.KINDS = [
    { id: 'trades', label: 'Trade offers and trade results', email: true, push: true },
    { id: 'waivers', label: 'Your waiver claim results', email: true, push: true },
    { id: 'lineup', label: 'A starter of yours is out or on a bye', email: true, push: true },
    { id: 'draft', label: 'Your draft pick is up', email: false, push: true },
    { id: 'weekly', label: 'Weekly summary (scores, standings, and moves)', email: true, push: false },
    { id: 'news', label: 'Messages from the commissioner', email: true, push: true },
    { id: 'dms', label: 'Direct messages to your team', email: true, push: true },
    { id: 'board', label: 'Message board posts and replies', email: false, push: true },
    { id: 'league', label: 'Every move anyone makes', email: false, push: false }
  ];
  N.cleanPrefs = (p, old) => {
    const out = { email: Object.assign({}, old.email || {}), push: Object.assign({}, old.push || {}) };
    N.KINDS.forEach(k => {
      if (p.email && p.email[k.id] != null) out.email[k.id] = !!p.email[k.id];
      if (p.push && p.push[k.id] != null) out.push[k.id] = !!p.push[k.id];
    });
    if (p.push && p.push.on != null) {
      out.push.on = !!p.push.on;
      if (out.push.on && !out.push.topic) out.push.topic = 'lh-' + A.random().slice(0, 18).toLowerCase();
    }
    if (p.theme) out.theme = ['auto', 'dark', 'light'].indexOf(p.theme) > -1 ? p.theme : 'auto';
    if (p.textSize) out.textSize = ['normal', 'large', 'larger'].indexOf(p.textSize) > -1 ? p.textSize : 'normal';
    return out;
  };
  const wants = (u, channel, kind) => {
    const pref = ((u.prefs || {})[channel] || {})[kind];
    if (pref != null) return !!pref;
    const k = N.KINDS.filter(x => x.id === kind)[0];
    return k ? !!k[channel] : true;
  };
  // The app's address (it may carry "?api=…", the league's Google address); pages are "#…", files are "icon-192.png"
  const appUrl = (league, path) => {
    const raw = String((league && league.settings.data.appUrl) || ''); if (!raw) return '';
    const q = raw.indexOf('?'), base = (q > -1 ? raw.slice(0, q) : raw).replace(/\/*$/, '/'), query = q > -1 ? raw.slice(q) : '';
    path = path || '';
    // the league's own Google web app can't see "#…", so a page goes in the address as ?go=…
    const plain = raw.split('?')[0];
    if (/\/exec$/.test(plain)) return !path ? plain : path.charAt(0) === '#' ? plain + '?go=' + encodeURIComponent(path.slice(1)) : ((LH.PRODUCT || {}).iconUrl || '');
    return !path || path.charAt(0) === '#' ? base + query + path : base + path;
  };
  N.appUrl = appUrl;
  const outbox = (entry) => { try { const o = ST.get('outbox', { log: [] }); o.log.push(entry); o.log = o.log.slice(-300); ST.put('outbox', o); } catch (e) {} };

  N.email = (u, subject, body, force, league) => {
    league = league || LH.league.load();
    const s = league && league.settings;
    if (!s || !s.notify.email) { outbox({ at: Date.now(), to: u.name, via: 'email (off)', subject }); return false; }
    let to = u.email;
    if (s.notify.emailTest) { const c = Object.keys(A.doc().users).map(k => A.doc().users[k]).filter(x => x.role === 'commish' && x.email)[0]; to = c ? c.email : ''; subject = '[Test for ' + u.name + '] ' + subject; }
    if (!to) return false;
    try {
      if (MailApp.getRemainingDailyQuota() < 3) { outbox({ at: Date.now(), to: u.name, via: 'email (Google’s daily limit reached)', subject }); return false; }
      const link = appUrl(league, '');
      MailApp.sendEmail({ to, subject, name: s.league.name, body: body + (link ? '\n\n' + link : '') + '\n\nTo change which emails you get, open the app and go to Settings.' });
      outbox({ at: Date.now(), to: u.name, via: 'email', subject });
      return true;
    } catch (e) { outbox({ at: Date.now(), to: u.name, via: 'email failed', subject, error: String(e.message || e) }); return false; }
  };
  N.push = (u, msg, league) => {
    const s = league.settings, p = (u.prefs || {}).push || {};
    if (!s.notify.push || !p.on || !p.topic) return false;
    const logo = s.brand.logo && s.brand.logo.type === 'url' ? s.brand.logo.value : appUrl(league, 'icon-192.png');
    try {
      UrlFetchApp.fetch(String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, ''), { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        payload: JSON.stringify({ topic: p.topic, title: msg.title || s.league.name, message: msg.body || '', click: appUrl(league, msg.path || ''), icon: logo || undefined, tags: msg.tags || undefined, priority: msg.priority || 3 }) });
      outbox({ at: Date.now(), to: u.name, via: 'phone', subject: msg.title });
      return true;
    } catch (e) { outbox({ at: Date.now(), to: u.name, via: 'phone failed', subject: msg.title, error: String(e.message || e) }); return false; }
  };
  // msg: { kind, title, body, path }. force skips the person's choices (used for the "send a test" button).
  N.send = (uids, msg, force) => {
    const league = LH.league.load(), doc = A.doc();
    uids.forEach(uid => {
      const u = doc.users[uid]; if (!u) return;
      const user = Object.assign({ id: uid }, u);
      if (force || wants(user, 'push', msg.kind)) N.push(user, msg, league);
      if (!force && wants(user, 'email', msg.kind)) N.email(user, msg.title, msg.body, false, league);
    });
  };
  N.teamUsers = (team) => { const doc = A.doc(); return Object.keys(doc.users).filter(k => (doc.users[k].teams || []).indexOf(team) > -1); };
  N.everyone = (league, msg) => N.send(Object.keys(A.doc().users), msg);
  const tname = (league, id) => (league.teams.filter(t => t.id === id)[0] || {}).name || 'A team';
  const pname = (id) => { try { const u = LH.data.universe(LH.league.load().settings.league.season).p[id]; return u ? u[0] : 'a player'; } catch (e) { return 'a player'; } };

  N.moveNews = (league, tx) => {
    const others = Object.keys(A.doc().users).filter(k => N.teamUsers(tx.team).indexOf(k) < 0);
    const body = tname(league, tx.team) + ' added ' + tx.adds.map(pname).join(', ') + (tx.drops.length ? ' and dropped ' + tx.drops.map(pname).join(', ') : '') + '.';
    N.send(others, { kind: 'league', title: 'League move', body, path: '#activity' });
  };
  N.tradeNews = (league, t, status) => {
    const give = t.give.map(pname).join(', ') || 'nothing', get = t.get.map(pname).join(', ') || 'nothing';
    const msgs = {
      offered: [N.teamUsers(t.to), 'New trade offer', tname(league, t.from) + ' offers ' + give + ' for your ' + get + '.'],
      rejected: [N.teamUsers(t.from), 'Trade declined', tname(league, t.to) + ' turned down your offer of ' + give + ' for ' + get + '.'],
      review: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade accepted, waiting for review', tname(league, t.from) + ' and ' + tname(league, t.to) + ' agreed: ' + give + ' for ' + get + '.'],
      waiting: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade accepted', 'It goes through when this week’s games are over.'],
      done: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade done', tname(league, t.from) + ' sent ' + give + ' to ' + tname(league, t.to) + ' for ' + get + '.'],
      vetoed: [N.teamUsers(t.from).concat(N.teamUsers(t.to)), 'Trade vetoed', 'The trade of ' + give + ' for ' + get + ' was vetoed.']
    }[status];
    if (msgs) N.send(msgs[0], { kind: 'trades', title: msgs[1], body: msgs[2], path: '#trades' });
  };
  N.waiverNews = (league, results) => {
    (results || []).forEach(c => {
      if (c.swapBack) { const tx = c.swapBack; N.send(N.teamUsers(tx.team), { kind: 'waivers', title: 'Back from their bye', body: pname(tx.adds[0]) + ' is back on your team' + (tx.drops.length ? ', and ' + pname(tx.drops[0]) + ' went on waivers' : '') + '.', path: '#team' }); return; }
      if (c.swap) { if (c.status === 'won') N.send(N.teamUsers(c.team), { kind: 'waivers', title: 'Bye-week swap done', body: 'You got ' + pname(c.add) + ' for the week.', path: '#team' }); return; }
      if (!c.add) return;
      N.send(N.teamUsers(c.team), { kind: 'waivers', title: c.status === 'won' ? 'Waiver claim won' : 'Waiver claim didn’t go through',
        body: (c.status === 'won' ? 'You got ' : 'You didn’t get ') + pname(c.add) + '.' + (c.note ? ' ' + c.note : ''), path: '#claims' });
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
/*
 * Server, part 7: the job Google runs every 10 minutes. It's kept light (Google allows a free account 90 minutes of
 * scheduled work a day, shared by all its scripts): it rolls the week over, processes waivers when they're due,
 * settles trades, re-checks last week for stat corrections, sets automatic lineups, warns about starters who are out,
 * sends the weekly summary, runs the draft clock, and (when it's on) copies an ESPN league for a trial run.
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
        if (G.rollover(lg, st, sd, clk).length) { dirty = true; done.push('new week ' + clk.current); }
        if (G.recheck(lg, st, sd, clk)) { dirty = true; done.push('stat corrections'); }
        // (in Backup Mode the commissioner makes every move: no waivers, trades, or automatic lineups here)
        const swapCtx = () => G.ctx(lg, st, clk, 'waivers');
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
    const secs = Math.round((Date.now() - started) / 100) / 10;
    prop('last', JSON.stringify({ at: started, secs, done }));
    return done.join(', ') || 'nothing to do';
  };

  // Before the day's games (Thursday 6 PM, Sunday 11 AM, Monday 6 PM Eastern): tell managers about starters who
  // are out or on a bye. Once per team per game day.
  J.lineupWarnings = (league, st, clk) => {
    const p = U.et(clk.now), slot = { 4: 18, 0: 11, 1: 18 }[p.dow];
    if (slot == null || p.h !== slot || S.bestBallWeek(league.settings, clk.current)) return;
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

;
/*
 * Server, part 8: running the draft. Setting it up (order and keepers), starting, pausing, undoing a pick, the pick
 * clock (checked whenever anyone looks at the draft, so it runs on time without extra scheduled work), and turning
 * the finished draft into rosters.
 */
(function (root) {
  const LH = root.LH, U = LH.util, S = LH.settings, ST = LH.store, G = LH.league, DR = LH.draft, D = LH.data;
  const X = LH.drafting = {};
  const fail = (msg) => { throw new Error(msg); };

  X.playerList = (league) => {
    const uni = D.universe(league.settings.league.season).p, nfl = D.nfl(league.settings.league.season);
    return Object.keys(uni).sort((a, b) => uni[b][3] - uni[a][3]).slice(0, 600).map(id => ({ id: Number(id), n: uni[id][0], pos: uni[id][1], tm: uni[id][2], own: uni[id][3], bye: nfl.byes[uni[id][2]] || null }));
  };
  // Best players first: by how widely they're rostered on ESPN (a good stand-in for draft rankings)
  X.ranked = (league) => X.playerList(league).map(p => p.id);
  const info = (league) => { const uni = D.universe(league.settings.league.season).p; return (id) => uni[id] ? { n: uni[id][0], pos: uni[id][1], tm: uni[id][2] } : null; };

  // Everyone's screen checks the draft every 2 seconds while it's live. So that check costs almost nothing, it reads
  // a small "beacon" from the script cache (the draft's version and when the next pick is due); only when the
  // version changed does it send the whole draft, and only when a pick is due does it take the lock to make it.
  const BEACON = 'LH_DRAFT_BEACON';
  X.save = (d) => {
    ST.put('draft', d);
    try { CacheService.getScriptCache().put(BEACON, JSON.stringify({ v: ST.version('draft'), due: DR.due(d), status: d.status }), 21600); } catch (e) {}
    LH.api.changed();
  };
  X.beacon = () => {
    let b = null;
    try { b = JSON.parse(CacheService.getScriptCache().get(BEACON) || 'null'); } catch (e) { b = null; }
    if (b) return b;
    const d = ST.get('draft');
    b = { v: ST.version('draft'), due: d ? DR.due(d) : 0, status: d ? d.status : '' };
    try { CacheService.getScriptCache().put(BEACON, JSON.stringify(b), 21600); } catch (e) {}
    return b;
  };
  X.poll = (req) => {
    let b = X.beacon();
    const now = Date.now();
    if (b.due && now >= b.due) { X.tick(true); ST.forget(); b = X.beacon(); }
    if (req && req.v != null && Number(req.v) === Number(b.v)) return { same: true, v: b.v, now };
    return { draft: ST.get('draft'), v: b.v, now: Date.now() };
  };

  X.setup = (req, u) => ST.locked(() => {
    const league = G.load(), s = league.settings, old = ST.get('draft');
    if (old && old.status === 'live') fail('Pause the draft before changing it.');
    const sd = G.seasonDoc();
    const order = req.order && req.order.length ? req.order : DR.orderFrom(s, league.teams, league.lastSeason || null);
    const d = DR.create(s, league.teams, order);
    if (req.rounds) d.rounds = U.clamp(Number(req.rounds), 1, 40);
    const keepers = (req.keepers || sd.keepers || []).filter(k => k.player && k.team);
    if (keepers.length) {
      DR.placeKeepers(d, s, keepers.map(k => Object.assign({}, k, { round: s.keepers.cost === 'last' ? d.rounds : DR.keeperRound(s, k.lastRound, k.kept) })));
      sd.keepers = keepers; ST.put('season', sd);
    }
    X.save(d);
    return { draft: d, v: ST.version('draft') };
  });
  X.control = (req, u) => ST.locked(() => {
    const league = G.load(), s = league.settings, d = ST.get('draft'), now = Date.now();
    if (!d) fail('Set up the draft first.');
    const ctx = { now, by: u.id, info: info(league) };
    if (req.action === 'start') DR.start(d, now);
    else if (req.action === 'pause') DR.pause(d, now);
    else if (req.action === 'resume') DR.resume(d, now);
    else if (req.action === 'undo') DR.undo(d, ctx);
    else if (req.action === 'clock') { d.clock = U.clamp(Number(req.seconds) || 0, 0, 600); DR.resetClock(d, now); }
    else if (req.action === 'more') DR.addTime(d, Number(req.seconds) || 30, now);
    else if (req.action === 'away') { if (!d.order.some(t => t === req.team)) fail('That team isn’t in the draft.'); DR.setAway(d, req.team, !!req.on, now); }
    else if (req.action === 'fix') DR.fix(d, s, req.n, req.player, ctx);
    else if (req.action === 'finish') X.finish(league, d, now);
    else if (req.action === 'reset') { ST.del('draft'); try { CacheService.getScriptCache().remove(BEACON); } catch (e) {} LH.api.changed(); return { draft: null }; }
    else fail('Unknown draft action.');
    X.save(d);
    return { draft: d, v: ST.version('draft') };
  });
  // Every pick goes through here: the clock is checked first, then the change, then everyone's screens update
  X.act = (req, fn) => ST.locked(() => {
    const u = LH.auth.who(req.t); if (!u) fail('Please sign in again.');
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d) fail('The draft hasn’t been set up yet.');
    const ctx = { now: Date.now(), by: u.id, info: info(league) };
    if (DR.due(d) && ctx.now >= DR.due(d)) DR.tick(d, s, Object.assign({}, ctx, { n: null }), X.ranked(league));
    fn(d, s, ctx, u);
    if (d.status === 'done' && !d.applied) X.finish(league, d, ctx.now);
    X.save(d);
    return { draft: d, v: ST.version('draft'), now: ctx.now };
  });
  // Makes the picks that are due. From a screen's 2-second check (quick = true) it doesn't wait for the lock: if
  // someone else holds it, they're already making the pick, and the next check shows it.
  X.tick = (quick) => {
    const lock = LockService.getScriptLock();
    if (!lock.tryLock(quick ? 200 : 25000)) return 0;
    let made = [], next = null;
    try {
      ST.forget();
      const league = G.load(), s = league.settings, d = ST.get('draft');
      if (!d || d.status !== 'live') return 0;
      made = DR.tick(d, s, { now: Date.now(), by: 'clock', info: info(league) }, X.ranked(league));
      if (made.length) {
        if (d.status === 'done' && !d.applied) X.finish(league, d, Date.now());
        X.save(d);
        next = DR.current(d);
      }
    } finally { lock.releaseLock(); }
    // the "you're on the clock" notice goes out after the lock is free, so nobody waits on it
    if (next) try { LH.notify.send(LH.notify.teamUsers(next.team), { kind: 'draft', title: 'You’re on the clock', body: 'Round ' + next.round + ', pick ' + next.slot + '.', path: '#draft', priority: 4 }); } catch (e) {}
    return made.length;
  };
  // The draft becomes everyone's roster, and the app sets each team's best lineup
  X.finish = (league, d, now) => {
    const s = league.settings, st = G.state() || {};
    LH.moves.init(st, s, league.teams);
    const rosters = DR.rosters(d);
    Object.keys(rosters).forEach(t => { st.rosters[t] = rosters[t]; });
    d.status = 'done'; d.applied = now;
    ST.put('state', st);
    try { const sd = G.seasonDoc(); LH.extras.saveDraftInfo(sd, d.picks, d.keepers); ST.put('season', sd); } catch (e) {}
    try { const clk = G.clock(league, now); if (clk.current) { st.auto = st.auto || {}; const was = Object.assign({}, st.auto); league.teams.forEach(t => { st.auto[t.id] = true; }); G.autoLineups(league, st, clk); st.auto = was; ST.put('state', st); } } catch (e) {}
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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
    const count = {}, free = Number((rule || s.money).freeMoves) || 0, fee = Number((rule || s.money).moveFee) || 0;
    out.forEach(t => { if (t.type !== 'trade' && t.adds.length) { count[t.team] = (count[t.team] || 0) + 1; t.fee = count[t.team] > free ? fee : 0; } });
    return out;
  };
  // ---- Each team's lineup in earlier weeks of this season, from ESPN's box scores: { week: { team: [{ id, slot }] } }
  LH.espnLineups = (league, weeks) => {
    const map = (league.espn || {}).teams || {}, out = {};
    weeks.forEach(w => {
      try {
        const d = espnGet(league, ['mBoxscore'], '&scoringPeriodId=' + w);
        (d.schedule || []).filter(m => Number(m.matchupPeriodId) === Number(w)).forEach(m => [m.home, m.away].forEach(side => {
          const team = side && map[side.teamId], r = side && (side.rosterForCurrentScoringPeriod || side.rosterForMatchupPeriod);
          if (!team || !r || !(r.entries || []).length) return;
          (out[w] = out[w] || {})[team] = r.entries.map(e => ({ id: Number(e.playerId), slot: (S.SLOT_BY_ESPN[e.lineupSlotId] || { key: 'BN' }).key }));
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
        earlier = { list: LH.espnMoves(league0, first, Math.min(18, clk0.current || clk0.shown || 1), (LH.PRODUCT || {}).txRule), before: first };
      } catch (e) { console.log('Earlier moves: ' + e.message); }
      // ...and the lineups of the weeks played before then, for Past Weeks: each week kept only when the scores the
      // app works out from them match ESPN's (so a misread week just shows its scores)
      try {
        const sd1 = G.seasonDoc(), clk1 = G.clock(league0, now), s1 = league0.settings, need = [];
        for (let w = s1.schedule.startWeek; w < (clk1.current || 0); w++) if (!(sd1.lineups || {})[w] && (sd1.results || {})[w]) need.push(w);
        const got = need.length ? LH.espnLineups(league0, need) : {};
        earlier.lineups = {};
        Object.keys(got).forEach(w => {
          const teams = Object.keys(got[w]), ids = U.uniq([].concat.apply([], teams.map(t => got[w][t].map(e => e.id))));
          const rows = D.lookup(s1.league.season, Number(w), ids, G.keepStats(s1));
          const ok = teams.filter(t => Math.abs(LH.week.teamScore(s1, Number(w), got[w][t], id => G.row(league0, clk1, Number(w), id, rows)).actual - U.num(sd1.results[w][t])) < 0.6);
          if (ok.length >= Math.max(2, teams.length - 1)) earlier.lineups[w] = { lineups: got[w], rows };
          else console.log('Week ' + w + ' lineups from ESPN: ' + ok.length + ' of ' + teams.length + ' teams matched, not kept');
        });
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
        PropertiesService.getScriptProperties().setProperty(txKey, String(add.length));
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
        LH.api.changed();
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
      ST.put('state', st); ST.put('season', sd);
      mlog(log);
      const m = ST.get('mirror', { log: [] }); m.compared = Object.assign(m.compared || {}, scoreLog); ST.put('mirror', m);
      LH.api.changed();
      return log.length + ' changes';
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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

;
/*
 * Server, part 11: the message board, direct messages between teams, league history, keepers, and starting the next
 * season.
 *   msgs doc:     { board: [{ id, at, by, team, text, replies: [{ id, at, by, team, text }] }],
 *                   dms: { 'tA|tB': [{ id, at, by, from, text }] } }        ('c' stands for a commissioner without a team)
 *   msgread doc:  { uid: { board: ms, dm: { 'tA|tB': ms } } }
 *   league.history: [{ season, teams, champion: [{ team, manager }], points: [{ team, manager, points }], note }]
 *   season doc:   draftInfo: { rounds: { player: round }, kept: { player: team } }   (this season's draft)
 *   keepers doc:  { season, picks: { team: [player] }, at: { team: ms }, locked }   (picks for next season)
 * Messages are only ever sent to people signed in to the league (never in the public league snapshot).
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store, A = LH.auth, G = LH.league, DR = LH.draft, API = LH.api, N = LH.notify;
  const H = API.HANDLERS;
  const fail = (msg) => { throw new Error(msg); };
  const X = LH.extras = {};
  const me = (req) => { const u = A.who(req.t); if (!u) fail('Please sign in again.'); return u; };
  const commish = (req) => { const u = me(req); if (u.role !== 'commish') fail('Only the commissioner can do that.'); return u; };
  const teamName = (league, id) => id === 'c' ? 'Commissioner' : ((league.teams.filter(t => t.id === id)[0] || {}).name || 'A team');
  const short = (text, n) => { text = String(text).replace(/\s+/g, ' ').trim(); return text.length > n ? text.slice(0, n - 1) + '…' : text; };

  // ---- Messages
  const BOARD_MAX = 300, DM_MAX = 300;
  X.msgs = () => { const d = ST.get('msgs') || {}; d.board = d.board || []; d.dms = d.dms || {}; return d; };
  // Who a person writes as: their team (the first one, for someone with two), or 'c' for a commissioner without one
  const myKey = (u) => (u.teams || [])[0] || (u.role === 'commish' ? 'c' : '');
  const dmKey = (a, b) => [a, b].sort().join('|');
  const keyUsers = (k) => k === 'c' ? Object.keys(A.doc().users).filter(id => A.doc().users[id].role === 'commish') : N.teamUsers(k);
  const unread = (u) => {
    const d = X.msgs(), r = (ST.get('msgread') || {})[u.id] || {}, mine = myKey(u);
    const since = r.board || 0;
    let board = 0;
    d.board.forEach(p => { if (p.at > since && p.by !== u.id) board++; (p.replies || []).forEach(x => { if (x.at > since && x.by !== u.id) board++; }); });
    let dms = 0;
    if (mine) Object.keys(d.dms).forEach(k => { if (k.split('|').indexOf(mine) < 0) return; const s2 = (r.dm || {})[k] || 0; d.dms[k].forEach(m => { if (m.at > s2 && m.by !== u.id) dms++; }); });
    return { board, dms };
  };
  X.unread = unread;
  const markRead = (u, what) => ST.locked(() => {
    const all = ST.get('msgread') || {}, r = all[u.id] = all[u.id] || { board: 0, dm: {} };
    r.dm = r.dm || {};
    if (what === 'board') r.board = Date.now(); else r.dm[what] = Date.now();
    ST.put('msgread', all);
  });
  const person = (league, users, uid, team) => ({ name: (users[uid] || {}).name || 'Someone', team: team || '' });
  const outPost = (league, users, p) => Object.assign({}, p, { who: person(league, users, p.by, p.team), replies: (p.replies || []).map(x => Object.assign({}, x, { who: person(league, users, x.by, x.team) })) });

  H.msgs = (req) => {
    const u = me(req), league = G.load(), d = X.msgs(), users = A.doc().users, mine = myKey(u), r = (ST.get('msgread') || {})[u.id] || {};
    const convos = mine ? Object.keys(d.dms).filter(k => k.split('|').indexOf(mine) > -1 && d.dms[k].length).map(k => {
      const list = d.dms[k], other = k.split('|').filter(x => x !== mine)[0] || mine, last = list[list.length - 1], since = (r.dm || {})[k] || 0;
      return { key: k, with: other, last: { at: last.at, text: short(last.text, 90), mine: last.by === u.id }, unread: list.filter(m => m.at > since && m.by !== u.id).length };
    }).sort((a, b) => b.last.at - a.last.at) : [];
    const out = { board: d.board.slice(-80).reverse().map(p => outPost(league, users, p)), convos, boardRead: r.board || 0, me: mine };
    if (req.read) markRead(u, 'board');
    return out;
  };
  H.dm = (req) => {
    const u = me(req), league = G.load(), mine = myKey(u), other = String(req.with || '');
    if (!mine) fail('You need a team to send direct messages.');
    if (other !== 'c' && !league.teams.some(t => t.id === other)) fail('That team doesn’t exist.');
    const k = dmKey(mine, other), d = X.msgs(), users = A.doc().users;
    const list = (d.dms[k] || []).map(m => Object.assign({}, m, { who: person(league, users, m.by, m.from), mine: m.by === u.id }));
    markRead(u, k);
    return { with: other, msgs: list };
  };
  H.post = (req) => {
    const u = me(req), text = String(req.text || '').replace(/\r/g, '').trim();
    if (!text) fail('Write something first.');
    if (text.length > 2000) fail('That’s too long (2,000 characters at most).');
    const league = G.load(), mine = myKey(u), now = Date.now(), id = 'm' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const who = u.name + (mine && mine !== 'c' ? ' (' + teamName(league, mine) + ')' : '');
    let notify = null;
    ST.locked(() => {
      const d = X.msgs();
      if (req.to) {
        const to = String(req.to);
        if (!mine) fail('You need a team to send direct messages.');
        if (to === mine) fail('That’s your own team.');
        if (to !== 'c' && !league.teams.some(t => t.id === to)) fail('That team doesn’t exist.');
        const k = dmKey(mine, to);
        (d.dms[k] = d.dms[k] || []).push({ id, at: now, by: u.id, from: mine, text });
        d.dms[k] = d.dms[k].slice(-DM_MAX);
        notify = { uids: keyUsers(to).filter(x => x !== u.id), msg: { kind: 'dms', title: 'Message from ' + (mine === 'c' ? 'the commissioner' : teamName(league, mine)), body: u.name + ': ' + short(text, 160), path: '#messages/dm/' + mine } };
      } else if (req.reply) {
        const p = d.board.filter(x => x.id === req.reply)[0];
        if (!p) fail('That post was deleted.');
        p.replies = (p.replies || []).concat([{ id, at: now, by: u.id, team: mine, text }]).slice(-200);
        // the post's writer and everyone who replied hear about it
        const people = U.uniq([p.by].concat(p.replies.map(x => x.by))).filter(x => x !== u.id);
        notify = { uids: people, msg: { kind: 'board', title: who + ' replied', body: short(text, 160), path: '#messages' } };
      } else {
        d.board.push({ id, at: now, by: u.id, team: mine, text, replies: [] });
        d.board = d.board.slice(-BOARD_MAX);
        notify = { uids: Object.keys(A.doc().users).filter(x => x !== u.id), msg: { kind: 'board', title: who + ' posted', body: short(text, 160), path: '#messages' } };
      }
      ST.put('msgs', d);
    });
    try { if (notify && notify.uids.length) N.send(notify.uids, notify.msg); } catch (e) { console.log('Message notification failed: ' + e.message); }
    return { id, message: 'Sent.' };
  };
  H.msgDelete = (req) => {
    const u = me(req);
    return ST.locked(() => {
      const d = X.msgs(), id = String(req.id || '');
      const can = (m) => m.by === u.id || u.role === 'commish';
      let hit = false;
      d.board = d.board.filter(p => { if (p.id === id) { if (!can(p)) fail('You can only delete your own messages.'); hit = true; return false; } return true; });
      d.board.forEach(p => { p.replies = (p.replies || []).filter(x => { if (x.id === id) { if (!can(x)) fail('You can only delete your own messages.'); hit = true; return false; } return true; }); });
      Object.keys(d.dms).forEach(k => { d.dms[k] = d.dms[k].filter(m => { if (m.id === id) { if (m.by !== u.id) fail('You can only delete your own messages.'); hit = true; return false; } return true; }); });
      if (!hit) fail('That message was already deleted.');
      ST.put('msgs', d);
      return { message: 'Deleted.' };
    });
  };
  // The signed-in person's unread count rides along with "me" (the app asks for it on every refresh)
  const meBase = H.me;
  H.me = (req) => { const r = meBase(req); try { r.me.unread = unread(me(req)); } catch (e) {} return r; };

  // ---- League history: past seasons, kept by the commissioner (and the finished season, added on its own)
  const cleanPlace = (x, withPts) => {
    if (!x || !(x.team || x.manager)) return null;
    const o = { team: short(x.team || '', 60), manager: short(x.manager || '', 40) };
    if (withPts && x.points != null && x.points !== '' && isFinite(Number(x.points))) o.points = U.round(Number(x.points), 2);
    return o;
  };
  X.cleanSeason = (h) => {
    const season = Math.round(Number(h.season));
    if (!(season >= 1950 && season <= 2100)) fail('Pick a season year.');
    const champion = (h.champion || h.superBowl || []).map(x => cleanPlace(x)).filter(Boolean).slice(0, 3);
    const points = (h.points || h.totalPoints || []).map(x => cleanPlace(x, true)).filter(Boolean).slice(0, 3);
    if (!champion.length && !points.length && !String(h.note || '').trim()) fail('Fill in at least the champion.');
    const out = { season, champion, points };
    if (Number(h.teams) > 0) out.teams = Math.min(40, Math.round(Number(h.teams)));
    if (String(h.note || '').trim()) out.note = short(h.note, 300);
    return out;
  };
  const putSeason = (league, entry) => {
    league.history = (league.history || []).filter(x => Number(x.season) !== entry.season).concat([entry]).sort((a, b) => b.season - a.season);
  };
  H.historySave = (req) => { commish(req); return ST.locked(() => { const league = G.load(), e = X.cleanSeason(req.season || {}); putSeason(league, e); ST.put('league', league); API.changed(); return { message: 'Saved ' + e.season + '.' }; }); };
  H.historyDelete = (req) => { commish(req); return ST.locked(() => { const league = G.load(), y = Number(req.year); league.history = (league.history || []).filter(x => Number(x.season) !== y); ST.put('league', league); API.changed(); return { message: 'Removed ' + y + '.' }; }); };
  // The finished season, from the bracket and the points race (top three of each)
  X.seasonEntry = (league, sd) => {
    const standings = G.standings(league, sd, 99), br = G.bracket(league, sd, standings);
    if (!br || !br.champion) return null;
    const mgr = (id) => { const users = A.doc().users; const k = Object.keys(users).filter(x => (users[x].teams || []).indexOf(id) > -1)[0]; return k ? users[k].name : ''; };
    const nm = (id) => teamName(league, id);
    const totals = league.teams.map(t => ({ id: t.id, pts: U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])) })).sort((a, b) => b.pts - a.pts);
    return { season: league.settings.league.season, teams: league.teams.length,
      champion: [br.champion, br.runnerUp, br.third].filter(Boolean).map(id => ({ team: nm(id), manager: mgr(id) })),
      points: totals.slice(0, 3).map(x => ({ team: nm(x.id), manager: mgr(x.id), points: U.round(x.pts, 2) })) };
  };
  // Run by the 10-minute job: the edition's own history the first time, then each season once it's over
  X.historyJob = (clk) => {
    const P = PropertiesService.getScriptProperties();
    let made = '';
    ST.locked(() => {
      const league = G.load(); if (!league) return;
      // settings that are new in this version start at the edition's own values (nobody could have changed them yet)
      if (!P.getProperty('LH_NEW_DEFAULTS_1')) {
        const dflt = (LH.PRODUCT || {}).defaults || {}, ch = {};
        ['league.champLabel', 'league.founded'].forEach(k => { if (dflt[k] != null) ch[k] = dflt[k]; });
        if (Object.keys(ch).length) { league.settings = LH.settings.apply(league.settings, ch); ST.put('league', league); API.changed(); }
        P.setProperty('LH_NEW_DEFAULTS_1', '1');
      }
      // the edition's own league name and short name (an ESPN import used to replace the name with ESPN's)
      if (!P.getProperty('LH_NEW_DEFAULTS_2')) {
        const dflt = (LH.PRODUCT || {}).defaults || {}, ch = {}, cur = league.settings;
        if (dflt['league.name'] && cur.league.name !== dflt['league.name']) ch['league.name'] = dflt['league.name'];
        if (dflt['brand.appName'] && !cur.brand.appName) ch['brand.appName'] = dflt['brand.appName'];
        if (Object.keys(ch).length) { league.settings = LH.settings.apply(league.settings, ch); ST.put('league', league); API.changed(); }
        P.setProperty('LH_NEW_DEFAULTS_2', '1');
      }
      // one-time rule changes the edition lists for a league that's already running (each runs once, by its key)
      ((LH.PRODUCT || {}).oneTime || []).forEach(o => {
        if (!o || !o.key || P.getProperty(o.key)) return;
        // (ifEmpty: only settings nobody has filled in yet, like house rules the commissioner may have typed)
        const set = {}; Object.keys(o.set || {}).forEach(k => { if (!o.ifEmpty || !U.deepGet(league.settings, k)) set[k] = o.set[k]; });
        if (Object.keys(set).length) { league.settings = LH.settings.apply(league.settings, set); ST.put('league', league); API.changed(); }
        P.setProperty(o.key, '1');
      });
      const seed = (LH.PRODUCT || {}).history || [];
      if (seed.length && !P.getProperty('LH_HIST_SEEDED')) {
        seed.forEach(h => { if (!(league.history || []).some(x => Number(x.season) === Number(h.season))) putSeason(league, X.cleanSeason(h)); });
        P.setProperty('LH_HIST_SEEDED', '1'); ST.put('league', league); API.changed(); made = 'history added';
      }
      if (clk && clk.current == null) {
        const s = league.settings, sd = G.seasonDoc();
        if (!(league.history || []).some(x => Number(x.season) === s.league.season) && Object.keys(sd.results || {}).length) {
          const e = X.seasonEntry(league, sd);
          if (e) { putSeason(league, e); ST.put('league', league); API.changed(); made = 'season ' + e.season + ' added to history'; }
        }
      }
    });
    return made;
  };

  // ---- Keepers
  // What keeping a player would cost: his tag (K kept this season, R3 drafted in round 3, UD not drafted), the round
  // of the pick he uses next season (or none), and the keeper fee
  X.costOf = (s, info, player) => {
    const pid = String(player), kept = (info.kept || {})[pid], round = Number((info.rounds || {})[pid]) || 0;
    const tag = kept ? 'K' : round ? 'R' + round : 'UD';
    return { tag, round: DR.keeperRound(s, round || null, !!kept), fee: s.money.enabled ? LH.money.keeperFee(s, round, !!kept) : 0, keptBy: kept || '' };
  };
  // This season's keepers with what they cost: by last year's round (sd.keepers, saved at the new season or copied
  // from ESPN with last year's draft), or, without that, only who was kept in this season's draft
  X.seasonKeepers = (s, sd) => {
    const list = (sd.keepers || []).filter(k => k.player && k.team && (sd.keepersFor == null || sd.keepersFor === s.league.season));
    const kept = (sd.draftInfo || {}).kept || {};
    if (list.length) return list.map(k => ({ team: k.team, player: Number(k.player), tag: k.kept ? 'K' : k.lastRound ? 'R' + k.lastRound : 'UD', fee: s.money.enabled ? LH.money.keeperFee(s, k.lastRound, k.kept) : 0, round: DR.keeperRound(s, k.lastRound || null, !!k.kept), known: true }));
    return Object.keys(kept).map(pid => ({ team: kept[pid], player: Number(pid), tag: '', fee: 0, round: null, known: false }));
  };
  const kdoc = (season) => { const d = ST.get('keepers'); return d && d.season === season ? d : { season, picks: {}, at: {}, locked: false }; };
  // Picking opens when the season is over and closes when the commissioner locks it (or the next draft starts)
  const pickState = (league, clk) => {
    const s = league.settings, sd = G.seasonDoc(), over = clk.current == null && Object.keys(sd.results || {}).length > 0, d = kdoc(s.league.season + 1);
    return { over, open: s.keepers.max > 0 && over && !d.locked, doc: d };
  };
  const checkPicks = (league, s, sd, team, players, st) => {
    const roster = (st.rosters[team] || []).map(e => Number(e.id)), info = sd.draftInfo || {};
    players = U.uniq((players || []).map(Number).filter(Boolean));
    if (players.length > s.keepers.max) fail('You can keep ' + U.plural(s.keepers.max, 'player') + ' at most.');
    players.forEach(p => {
      if (roster.indexOf(p) < 0) fail('You can only keep players on your roster.');
      if (s.keepers.noRepeat && (info.kept || {})[String(p)] === team) fail('You kept ' + ((LH.data.universe(s.league.season).p[p] || [])[0] || 'that player') + ' this season, so you can’t keep them again.');
    });
    return players;
  };
  H.keepers = (req) => {
    // (a league on ESPN: anyone sees this season's keepers; they're picked on ESPN. A league with its public page on:
    // anyone not signed in sees this season's keepers too)
    const onEspn = (G.load() || { settings: { league: {} } }).settings.league.mode === 'espn';
    const who = req.t ? A.who(req.t) : null, visitor = !onEspn && !who && !API.isPrivate();
    const u = onEspn || visitor ? (who || { role: '', teams: [] }) : me(req), league = G.load(), s = league.settings, sd = G.seasonDoc(), st = G.state(), clk = G.clock(league, Date.now());
    const info = sd.draftInfo || {}, ps = pickState(league, clk), teams = u.role === 'commish' ? league.teams.map(t => t.id) : (u.teams || []);
    const rows = G.rows(league, st, clk, clk.current || clk.shown || 1);
    const p = (id) => { const r = G.row(league, clk, clk.current || clk.shown || 1, id, rows); return Object.assign({ id: Number(id), n: r.n, pos: r.pos, tm: r.tm }, X.costOf(s, info, id)); };
    // this season's keepers (from the draft), and each of my players' cost for next season
    const current = X.seasonKeepers(s, sd).map(k => ({ team: k.team, player: Object.assign(p(k.player), { tag: k.tag, fee: k.fee, round: k.round, known: k.known }) }));
    const mine = {};
    teams.forEach(t => { mine[t] = (st.rosters[t] || []).map(e => p(e.id)).sort((a, b) => (a.fee - b.fee) || a.n.localeCompare(b.n)); });
    // next season's picks: yours, or everyone's once picking is closed (the commissioner always sees them all)
    const showAll = u.role === 'commish' || !ps.open;
    const picks = {};
    Object.keys(ps.doc.picks || {}).forEach(t => { if (showAll || teams.indexOf(t) > -1) picks[t] = (ps.doc.picks[t] || []).map(p); });
    if (onEspn || visitor) return { season: s.league.season, next: s.league.season + 1, max: s.keepers.max, espn: onEspn || undefined, visitor: visitor || undefined, over: ps.over, open: false, locked: true, current, mine: {}, picks: {}, hidden: true, haveRounds: !!Object.keys(info.rounds || {}).length };
    return { season: s.league.season, next: s.league.season + 1, max: s.keepers.max, over: ps.over, open: ps.open, locked: !!ps.doc.locked, current, mine, picks, hidden: !showAll, haveRounds: !!Object.keys(info.rounds || {}).length };
  };
  H.keeperPick = (req) => {
    const u = me(req);
    return ST.locked(() => {
      const league = G.load(), s = league.settings, sd = G.seasonDoc(), st = G.state(), clk = G.clock(league, Date.now());
      if (!s.keepers.max) fail('This league doesn’t have keepers.');
      const team = String(req.team || '');
      if (!league.teams.some(t => t.id === team)) fail('That team doesn’t exist.');
      const boss = u.role === 'commish';
      if (!boss && (u.teams || []).indexOf(team) < 0) fail('That isn’t your team.');
      const ps = pickState(league, clk);
      if (!boss && !ps.open) fail(ps.doc.locked ? 'Keeper picks are closed.' : 'Keeper picks open when the season is over.');
      const players = checkPicks(league, s, sd, team, req.players, st);
      const d = ps.doc; d.picks[team] = players; d.at[team] = Date.now();
      ST.put('keepers', d);
      return { message: players.length ? 'Saved your keeper.' : 'No keeper for now.' };
    });
  };
  H.keeperLock = (req) => { commish(req); return ST.locked(() => { const league = G.load(), d = kdoc(league.settings.league.season + 1); d.locked = !!req.locked; ST.put('keepers', d); return { message: d.locked ? 'Keeper picks are closed.' : 'Keeper picks are open again.' }; }); };
  // The draft remembers each player's round and who was kept (for next season's keeper costs)
  X.saveDraftInfo = (sd, picks, keepers) => {
    const rounds = {}, kept = {};
    (picks || []).forEach(p => { if (!p.player) return; rounds[String(p.player)] = Number(p.round) || rounds[String(p.player)] || 0; if (p.keeper) kept[String(p.player)] = p.team; });
    (keepers || []).forEach(k => { if (k.player) kept[String(k.player)] = k.team; });
    sd.draftInfo = { rounds, kept, at: Date.now() };
  };

  // ---- The next season: last season's results are saved, rosters empty out (keepers come back in the draft),
  // and everything starts over with a new schedule. The commissioner does this once, before the draft.
  H.newSeason = (req) => {
    commish(req);
    return ST.locked(() => {
      const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now());
      if (clk.current != null && !req.force) fail('The season isn’t over yet.');
      const year = s.league.season, standings = G.standings(league, sd, 99);
      const e = X.seasonEntry(league, sd); if (e && !(league.history || []).some(x => Number(x.season) === year)) putSeason(league, e);
      ST.put('archive_' + year, { at: Date.now(), state: st, season: sd, draft: ST.get('draft') || null });
      const points = {}; league.teams.forEach(t => { points[t.id] = U.round(U.sum(Object.keys(sd.results || {}), w => U.num(sd.results[w][t.id])), 2); });
      league.lastSeason = { season: year, standings: standings.map(r => ({ id: r.id, w: r.w, l: r.l, t: r.t, pf: r.pf })), points };
      const kd = kdoc(year + 1), info = sd.draftInfo || {};
      const keepers = [];
      Object.keys(kd.picks || {}).forEach(t => (kd.picks[t] || []).forEach(pid => keepers.push({ team: t, player: Number(pid), lastRound: Number((info.rounds || {})[String(pid)]) || null, kept: !!(info.kept || {})[String(pid)] })));
      // (whole-dollar prizes with the extra going to next season: what this season's rounding left)
      let carryIn = 0;
      if (s.money.enabled && s.money.rounding === 'carry') {
        try { carryIn = LH.money.summary(s, league.teams, sd.results || {}, st.tx || [], sd.keepers || [], G.places(league, sd, standings, G.bracket(league, sd, standings)), sd.payments || [], sd.carryIn).leftover || 0; } catch (err) { carryIn = 0; }
      }
      league.settings = LH.settings.apply(s, { 'league.season': year + 1, 'draft.when': null });
      const ns = league.settings;
      ST.put('season', { schedule: LH.season.makeSchedule(ns, league.teams), results: {}, bench: {}, lineups: {}, final: {}, keepers, keepersFor: year + 1, payments: [], carryIn: carryIn || undefined });
      const fresh = {}; LH.moves.init(fresh, ns, league.teams);
      fresh.order = DR.orderFrom(ns, league.teams, league.lastSeason);
      ST.put('state', fresh);
      ST.del('draft');
      ST.put('league', league); API.changed();
      return { message: 'The ' + (year + 1) + ' season is ready. ' + (keepers.length ? U.plural(keepers.length, 'keeper') + ' will be placed when you set up the draft.' : 'Set up the draft next.') };
    });
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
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
    'commishMove', 'commishLineup', 'undo', 'tradeReview', 'waiversNow', 'schedule', 'rescore'].forEach(k => {
    const h = H[k];
    if (h) H[k] = (req) => {
      if (B.on()) { const u = LH.auth.who(req.t); fail(u && u.role === 'commish' ? 'Backup Mode is on, so make this change in the league’s spreadsheet (or turn Backup Mode off first).' : 'The league is in Backup Mode, so the commissioner makes all changes for now. Ask them.'); }
      return h(req);
    };
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);

;
(function (root) { root.LH.PRODUCT = {"id":"leaguehub","name":"League Hub","shortName":"League Hub","color":"#2f81f7","logo":{"type":"preset","value":"football","color":"#2f81f7"},"marks":{},"defaults":{"brand.color":"#2f81f7","brand.logo":{"type":"preset","value":"football","color":"#2f81f7"}},"appUrl":"","docsUrl":"https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md","history":[],"publicTabs":null,"espnTrial":false,"txRule":null,"iconUrl":"https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png","oneTime":[],"selfHost":true}; root.LH.VERSION = "2026-12-12 15:04"; root.LH.APP_PAGE = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<title>League Hub</title>\n<meta name=\"description\" content=\"Run your fantasy football league: live scores, lineups, waivers, trades, the draft, and league money.\">\n<meta name=\"theme-color\" content=\"#161c23\">\n<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">\n<meta name=\"mobile-web-app-capable\" content=\"yes\">\n<meta name=\"apple-mobile-web-app-title\" content=\"League Hub\">\n<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">\n\n<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n<link href=\"https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap\" rel=\"stylesheet\">\n<style>\n:root{\n  --bg:#161c23; --panel:#1e262f; --panel2:#27313b; --line:#33404c;\n  --text:#eef2f5; --muted:#9dabb8; --faint:#6f7d8a;\n  --gold:#ffb612; --gold-text:#ffc53d; --on-gold:#1a1405; --gold-edge:#b07c00;\n  /* Winners and favorites use the league color, except a red one (the app sets these then), so red always means down */\n  --win:var(--gold); --win-text:var(--gold-text);\n  /* Claim is the same yellow in every league, so it never looks like another button */\n  --claim:#ffb612; --claim-edge:#b07c00; --on-claim:#1a1405;\n  --plan:var(--up);\n  --up:#66cc92; --down:#f2917a; --on-down:#161c23;\n  --mc-black:#e6e062;\n  --r-lg:14px; --r-sm:8px;\n  --font:\"Archivo\",\"Arial Narrow\",\"Helvetica Neue\",Arial,system-ui,sans-serif;\n  --tabbar-h:64px;\n  color-scheme:dark;\n}\n@media (prefers-color-scheme: light){\n  :root:not([data-theme=\"dark\"]){\n    --bg:#eef1f4; --panel:#ffffff; --panel2:#f4f6f8; --line:#d7dde3;\n    --text:#141a21; --muted:#56636f; --faint:#7f8b96; --gold-text:#8f6200;\n    --up:#1a7a44; --down:#b3432a; --on-down:#ffffff;\n    --mc-black:#2b3440;\n    color-scheme:light;\n  }\n}\n:root[data-theme=\"light\"]{\n  --bg:#eef1f4; --panel:#ffffff; --panel2:#f4f6f8; --line:#d7dde3;\n  --text:#141a21; --muted:#56636f; --faint:#7f8b96; --gold-text:#8f6200;\n  --up:#1a7a44; --down:#b3432a; --on-down:#ffffff;\n  --mc-black:#2b3440;\n  color-scheme:light;\n}\n/* Bigger text for anyone who wants it (My Settings): everything grows together, so nothing gets cramped */\nhtml[data-size=\"large\"] body{zoom:1.12}\nhtml[data-size=\"larger\"] body{zoom:1.25}\n*{box-sizing:border-box}\nhtml{-webkit-text-size-adjust:100%;scroll-padding-top:calc(76px + env(safe-area-inset-top,0px))}\nbody{\n  margin:0;background:var(--bg);color:var(--text);font-family:var(--font);\n  font-size:16px;line-height:1.45;font-variant-numeric:tabular-nums;\n  padding-bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom,0px) + 24px);\n}\na{color:inherit}\nbutton{font:inherit;color:inherit}\n:focus-visible{outline:2px solid var(--gold);outline-offset:2px;border-radius:4px}\n[hidden]{display:none!important}\n\n/* Header */\n.top{position:sticky;top:0;z-index:20;background:var(--bg);padding:calc(env(safe-area-inset-top,0px) + 10px) 16px 10px;border-bottom:1px solid var(--line)}\n.top-in{max-width:1080px;margin:0 auto;display:flex;align-items:center;gap:14px}\n.brand{display:flex;align-items:center;gap:10px;text-decoration:none;min-width:0}\n.brand svg{width:30px;height:30px;flex:none}\n.wordmark{font-weight:900;font-stretch:125%;font-size:19px;letter-spacing:-.01em;line-height:1;white-space:nowrap}\n.wordmark span{display:block;font-weight:500;font-stretch:100%;font-size:12px;letter-spacing:0;color:var(--muted);margin-top:3px}\n.status{margin-left:auto;text-align:right;line-height:1.15;white-space:nowrap}\n.status b{display:block;font-stretch:75%;font-weight:800;font-size:20px;color:var(--gold-text)}\n.status small{color:var(--muted);font-size:12px}\n.refresh{flex:none;width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:transparent;display:grid;place-items:center;cursor:pointer}\n.refresh svg{width:18px;height:18px}\n.refresh.spin svg{animation:spin .9s linear infinite}\n@keyframes spin{to{transform:rotate(360deg)}}\n.desk-nav{display:none}\n\n/* Bottom tab bar (phones) */\n.tabbar{position:fixed;left:0;right:0;bottom:0;z-index:30;background:var(--panel);border-top:1px solid var(--line);display:flex;padding-bottom:env(safe-area-inset-bottom,0px)}\n.tabbar a{flex:1;min-width:0;height:var(--tabbar-h);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-decoration:none;color:var(--muted);font-size:11px;font-weight:600;white-space:nowrap}\n.tabbar svg{width:22px;height:22px}\n.tabbar a[aria-current=\"page\"]{color:var(--gold-text)}\n\n/* Layout */\nmain{max-width:1080px;margin:0 auto;padding:18px 16px 0}\n.banner{max-width:1080px;margin:12px auto 0;padding:0 16px}\n.banner p{margin:0;padding:10px 14px;border-radius:var(--r-sm);background:var(--panel2);border:1px solid var(--line);font-size:14px;color:var(--muted);display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}\n.banner button,.banner a{background:none;border:0;color:var(--gold-text);font-weight:700;cursor:pointer;padding:0;text-decoration:none}\nh1{font-stretch:62%;font-weight:900;font-size:44px;line-height:.95;margin:0;letter-spacing:-.01em}\nh2{font-size:20px;font-weight:800;margin:34px 0 12px;letter-spacing:-.005em}\nh2 + .lede{margin-top:-6px}\n.lede{color:var(--muted);margin:6px 0 16px;font-size:15px;max-width:62ch}\n.sub{color:var(--muted);font-size:13px}\n.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg)}\n\n/* This Week */\n.ticker{position:relative;overflow:hidden;touch-action:pan-y;-webkit-user-select:none;user-select:none}\n.tk-track{display:flex;width:max-content;will-change:transform}\n.tk{display:grid;grid-template-columns:auto auto;column-gap:5px;padding:11px 18px 12px;text-decoration:none;color:inherit;white-space:nowrap;-webkit-user-drag:none;-webkit-tap-highlight-color:transparent}\n.tk-r,.tk-n{font-weight:700;font-size:15px;line-height:1.25}\n.tk-r{color:var(--muted)}\n/* (each team's picture sits beside its rank, so the score line under it starts right under the team's name) */\n.tk-r .tl.xs{margin:0 1px 0 5px}\n.tk-s{grid-column:2;font-size:14px;color:var(--muted);margin-top:3px}\n.tk-s b{font-weight:800;color:var(--text)}\n.crown{display:inline-block;width:24px;height:15px;margin-left:5px;vertical-align:-2px;overflow:visible}\n.crown path{fill:var(--gold)}\n.crown text{fill:var(--on-gold);font-family:var(--font);font-weight:800;font-size:8.5px;font-stretch:75%}\n.matches{display:grid;gap:12px}\n.match{position:relative;overflow:hidden;padding:12px 14px 12px 20px}\n.match::before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--mc,var(--line))}\n.side{display:grid;grid-template-columns:1fr auto;column-gap:12px;align-items:center;min-height:62px}\n.tn{font-weight:700;font-size:17px;line-height:1.2;overflow-wrap:anywhere}\n.mg{color:var(--muted);font-size:13px}\n.score{font-stretch:62%;font-weight:800;font-size:44px;line-height:1;text-align:right;grid-row:span 2;align-self:center}\n.note{font-size:13px;color:var(--muted)}\n.side.fav .note{color:var(--win-text);font-weight:700}\n.side.win .note{color:var(--win-text);font-weight:800}\n.side.lose .score,.side.lose .tn{color:var(--muted)}\n.divider{display:flex;align-items:center;gap:10px;margin:8px 0;color:var(--muted);font-size:12px;font-weight:700}\n.divider i{flex:1;height:1px;background:var(--line)}\n.divider .go{width:16px;height:16px;flex:none;color:var(--faint);margin-right:-4px}\na.match{display:block;text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;transition:border-color .15s}\n@media (hover:hover){a.match:hover{border-color:var(--muted)}}\na.match:active{transform:scale(.995)}\n\n/* Matchup detail */\n.back{display:inline-flex;align-items:center;gap:4px;text-decoration:none;color:var(--muted);font-weight:600;font-size:14px;margin:0 0 12px}\n.back svg{width:18px;height:18px}\n.mh{position:relative;overflow:hidden;padding:16px 16px 14px}\n.mh::before{content:\"\";position:absolute;left:0;right:0;top:0;height:5px;background:var(--mc,var(--line))}\n.mh-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n.mh-side .tn{font-size:16px}\n.mh-side.R{text-align:right}\n.mh-score{font-stretch:62%;font-weight:800;font-size:50px;line-height:1;margin-top:10px}\n.mh-side .note{margin-top:2px}\n.mh-side.fav .note,.mh-side.win .note{color:var(--win-text);font-weight:800}\n.mh-side.lose .mh-score,.mh-side.lose .tn{color:var(--muted)}\n.wp{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;margin-top:16px}\n.wp b{font-stretch:75%;font-weight:800;font-size:18px}\n.wpbar{display:flex;gap:3px;height:8px}\n.wpbar i{display:block;border-radius:4px;background:var(--line)}\n.wpbar i.fav{background:var(--win)}\n.wp b.fav{color:var(--win-text)}\n.wpbar i.me-up{background:var(--up)}.wpbar i.me-down{background:var(--down)}\n.wp b.me-up{color:var(--up)}.wp b.me-down{color:var(--down)}\n.wpl{text-align:center;font-size:12.5px;color:var(--muted);margin-top:6px}\n.lineup{margin-top:12px;overflow:hidden}\n.lr{display:grid;grid-template-columns:minmax(0,1fr) 42px 34px 42px minmax(0,1fr);align-items:stretch;border-bottom:1px solid var(--line)}\n.lr:last-child{border-bottom:0}\n.lr .pl{padding:7px 5px 7px 10px;min-width:0;align-self:center}\n/* Player card: click anything in a player's row */\n.lr [data-pc]{cursor:pointer;-webkit-tap-highlight-color:transparent}\n@media (hover:hover){.lr [data-pc]:hover .pn{text-decoration:underline;text-underline-offset:2px}}\n.pc-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55)}\n.pc{position:fixed;z-index:51;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 24px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:auto;\n  background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.45)}\n.pc-x{position:absolute;right:10px;top:10px;width:36px;height:36px;border-radius:50%;border:0;background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer}\n.pc-x svg{width:20px;height:20px}\n.pc-hd{display:flex;align-items:center;gap:12px}\n.pc-hd img{flex:none;width:104px;height:76px;object-fit:contain}\n.pc-hi{min-width:0}\n.pc-n{font-weight:800;font-size:22px;line-height:1.15;padding-right:36px}\n.pc-n img.pc-nfl{width:24px;height:24px;vertical-align:-4px;margin-left:7px}\n.pc-m{color:var(--muted);font-size:14px;margin-top:3px}\n.pc-t{font-size:14px;margin-top:2px}\n.pc-inj{display:inline-block;margin-left:7px;padding:1px 6px;border-radius:6px;background:var(--down);color:var(--on-down);font-weight:800;font-size:12.5px;line-height:1.35;vertical-align:3px}\n.pc-tiles{display:grid;grid-template-columns:repeat(var(--n,5),minmax(0,1fr));gap:6px;margin-top:14px}\n.pc:focus{outline:none}\n.pc-tile{background:var(--panel2);border-radius:var(--r-sm);padding:7px 3px 6px;min-width:0;text-align:center}\n.pc-tile b{display:block;font-stretch:75%;font-weight:800;font-size:18px;line-height:1.15}\n.pc-tile small{display:block;font-size:10.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-stretch:88%}\n/* The injury report under the tiles: the status in red, the injury, and the estimated return */\n.pc-injr{margin-top:10px;padding:9px 12px;border-radius:var(--r-sm);background:var(--panel2);font-size:14px;line-height:1.4}\n.pc-injr .iw{color:var(--down);font-weight:800}\n.pc-game{margin-top:14px;font-size:14px}\n.pc-game .k{color:var(--muted);margin-right:6px}\n.pc-game .ps2{color:var(--muted);margin-top:2px}\n.pc h3{font-size:15px;font-weight:800;margin:16px 0 6px}\n.pc-tbl{width:100%;border-collapse:collapse;font-size:14px}\n.pc-tbl th{font-size:11.5px;font-weight:700;color:var(--muted);text-align:left;padding:6px 4px;border-bottom:1px solid var(--line)}\n.pc-tbl td{padding:7px 4px;border-bottom:1px solid var(--line)}\n.pc-tbl .num{text-align:right;white-space:nowrap}\n.pc-tbl td.num:last-child{font-weight:700}\n.pc-tbl .neg{color:var(--down)}\n.pc-tbl tfoot td{border-bottom:0;font-weight:800;padding-top:8px}\n.lr .pl.R{text-align:right;padding:7px 10px 7px 5px}\n/* Every player has the same four lines (name, position and team, game, stats), each kept to one line */\n.pl > div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.pn{font-weight:700;font-size:12.5px;line-height:16px}\n.pn .inj{color:var(--down);font-weight:800;font-size:10px;margin-left:3px}\n.pm,.pg,.ps{font-size:10.5px;line-height:14px;color:var(--muted)}\n.pg.on{color:var(--text)}\n.nw{white-space:nowrap}\n.pp{align-self:center;text-align:right;padding-right:5px}\n.pp.R{text-align:left;padding:0 0 0 5px}\n.pp b{display:block;font-stretch:75%;font-weight:800;font-size:15px;line-height:1.15}\n.pp b.dash{color:var(--faint)}\n.pp small{display:block;font-size:10.5px;color:var(--muted)}\n.pl.done .pn,.pp.done b{color:var(--muted)}\n.pl.done .pm,.pl.done .pg,.pl.done .ps,.pp.done small{color:var(--faint)}\n.sl{display:grid;place-items:center;background:var(--panel2);font-size:9.5px;font-weight:800;color:var(--muted);text-align:center;line-height:1.1;padding:0 2px}\n.lsec{padding:8px 14px;font-size:13px;font-weight:700;color:var(--muted);background:var(--panel2);border-bottom:1px solid var(--line)}\n.pl.none .pn{color:var(--faint);font-weight:500}\n.empty{padding:22px 18px}\n.empty p{margin:0 0 6px}\n\n/* Team logos (copied from ESPN) */\n.tl{flex:none;display:block;width:36px;height:36px;border-radius:9px;object-fit:cover;background:var(--panel2)}\n.tl.sm{width:28px;height:28px;border-radius:7px}\n.tl.xs{display:inline-block;width:18px;height:18px;border-radius:5px;vertical-align:-4px;margin-right:6px}\n.tw{display:flex;align-items:center;gap:10px;min-width:0}\n.side.lg{grid-template-columns:auto 1fr auto}\n.side.lg .tl{grid-row:span 2;align-self:center}\n.side.lg .note{grid-column:2}\n.mh-side .tl{width:44px;height:44px;border-radius:11px;margin-bottom:8px}\n.mh-side.R .tl{margin-left:auto}\n.side.lose .tl,.mh-side.lose .tl{opacity:.7}\n.tlx{display:grid;place-items:center;font-weight:800;font-size:13px;letter-spacing:.02em;color:var(--muted)}\n.tl.sm.tlx{font-size:11px}\n.mh-side.R .tlx{margin-left:auto}\n\n/* Segmented control */\n.seg{display:inline-flex;background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:3px;margin:0 0 12px}\n.seg button{border:0;background:transparent;padding:7px 14px;border-radius:999px;font-weight:600;font-size:14px;cursor:pointer;color:var(--muted)}\n.seg button[aria-pressed=\"true\"]{background:var(--gold);color:var(--on-gold)}\n\n/* Tables */\n.tbl{width:100%;border-collapse:collapse}\n.tbl th{font-size:12px;font-weight:600;color:var(--muted);text-align:left;padding:10px 8px;border-bottom:1px solid var(--line)}\n.tbl td{padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:middle}\n.tbl tr:last-child td{border-bottom:0}\n.tbl .num{text-align:right;white-space:nowrap}\n.tbl .rk{width:34px;font-stretch:62%;font-weight:800;font-size:22px;color:var(--muted)}\n.tbl .big{font-stretch:75%;font-weight:800;font-size:19px}\n.tbl .tn{font-size:16px}\n.tbl .kp{white-space:nowrap}\n.tbl-wrap{overflow-x:auto}\n\n/* Points */\n.race-list{padding:4px 0}\n.pr{display:grid;grid-template-columns:34px 1fr auto;column-gap:10px;row-gap:6px;padding:12px 14px;border-bottom:1px solid var(--line);align-items:center}\n.pr:last-child{border-bottom:0}\n.pr .rk{font-stretch:62%;font-weight:800;font-size:22px;color:var(--muted)}\n.pr .tot{font-stretch:75%;font-weight:800;font-size:22px;text-align:right;line-height:1}\n.pr .pb{font-size:12.5px;color:var(--muted);text-align:right}\n.pr .bar{grid-column:2/4;height:6px;border-radius:3px;background:var(--panel2);overflow:hidden}\n.pr .bar i{display:block;height:100%;background:var(--muted);border-radius:3px}\n.pr.paid .bar i{background:var(--gold)}\n.breakdown{grid-column:2/4;font-size:12.5px;color:var(--muted);margin-top:-2px}\n/* A team opens to its score for each week (like the Money page's names) */\n.pr-d{border-bottom:1px solid var(--line)}\n.pr-d:last-child{border-bottom:0}\n.pr-d > summary{list-style:none;cursor:pointer;grid-template-columns:34px 1fr auto 18px;border-bottom:0}\n.pr-d > summary::-webkit-details-marker{display:none}\n.pr-d .chev{width:18px;height:18px;color:var(--faint);transition:transform .15s}\n.pr-d[open] .chev{transform:rotate(90deg)}\n.wkl{padding:0 14px 14px 58px;max-width:720px}\n.wkl-sum{display:flex;flex-wrap:wrap;gap:2px 16px;font-size:13px;color:var(--muted);margin-bottom:6px}\n.wkl-sum b{color:var(--text);font-weight:700}\n.wkr{display:grid;grid-template-columns:56px 1fr 52px 40px;column-gap:8px;align-items:center;min-height:28px;font-size:14px}\n.wkr .wn{color:var(--muted);white-space:nowrap}\n.wkr .wb{height:6px;border-radius:3px;background:var(--panel2);overflow:hidden}\n.wkr .wb i{display:block;height:100%;border-radius:3px;background:var(--muted)}\n.wkr .ws{text-align:right;font-weight:700}\n.wkr .wr{text-align:right;font-size:12.5px;color:var(--muted);white-space:nowrap}\n.wkr.hi .wb i{background:var(--win)}\n.wkr.hi .wr{color:var(--win-text);font-weight:700}\n.wkr.live .wb i{opacity:.55}\n.wsec{font-size:12.5px;font-weight:700;color:var(--muted);margin:10px 0 2px}\n.weeks{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}\n.wk{padding:10px 12px;display:flex;flex-direction:column}\n.wk .k{font-size:12.5px;color:var(--muted)}\n.wk .v{font-weight:700;font-size:15px;line-height:1.25;overflow-wrap:anywhere}\n.wk .s{font-stretch:75%;font-weight:800;font-size:19px;line-height:1.1;margin-top:auto;padding-top:4px;color:var(--gold-text)}\n\n/* Money */\n.pot{padding:16px}\n.pot .big{font-stretch:62%;font-weight:900;font-size:52px;line-height:1}\n.pot .parts{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;font-size:14px;color:var(--muted)}\n.pot .parts b{color:var(--text);font-weight:700}\n.people{overflow:hidden}\n.person{border-bottom:1px solid var(--line)}\n.person:last-child{border-bottom:0}\n.person summary{list-style:none;display:grid;grid-template-columns:1fr auto 18px;gap:10px;align-items:center;padding:12px 14px;cursor:pointer}\n.person summary::-webkit-details-marker{display:none}\n.person summary .chev{width:18px;height:18px;color:var(--faint);transition:transform .15s}\n.person[open] summary .chev{transform:rotate(90deg)}\n.bal{text-align:right;white-space:nowrap}\n.bal b{display:block;font-stretch:75%;font-weight:800;font-size:20px;line-height:1.1}\n.bal small{font-size:12px;color:var(--muted)}\n.owes b{color:var(--down)}\n.owed b{color:var(--up)}\n.lines{margin:0;padding:0 14px 12px 14px;display:grid;gap:4px}\n.lines div{display:flex;justify-content:space-between;gap:12px;font-size:14px;color:var(--muted)}\n.lines div b{color:var(--text);font-weight:600}\n.lines .sum{border-top:1px solid var(--line);padding-top:6px;margin-top:2px;color:var(--text);font-weight:700}\n.payouts{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n/* Payment options at the bottom of the Money page: a heading with a + right after it that opens it (a − once open) */\n.payopts > summary{display:flex;align-items:center;justify-content:flex-start;gap:12px;list-style:none;cursor:pointer}\n.payopts > summary::-webkit-details-marker{display:none}\n.payopts .plus{position:relative;width:30px;height:30px;border-radius:50%;border:1.5px solid var(--line);background:var(--panel);flex:none}\n.payopts .plus::before,.payopts .plus::after{content:'';position:absolute;left:50%;top:50%;width:12px;height:2px;margin:-1px 0 0 -6px;background:var(--text);border-radius:1px}\n.payopts .plus::after{transform:rotate(90deg);transition:transform .15s}\n.payopts[open] .plus::after{transform:rotate(0deg)}\n.po-card{margin:0 0 12px;padding:14px 16px}\n.po-card h3{margin:0 0 6px}\n.po{padding:9px 0;border-top:1px solid var(--line)}\n.po-card h3 + .po{border-top:0;padding-top:2px}\n.po b{display:block;font-size:15.5px}\n.po-d{font-size:14.5px;margin-top:2px;overflow-wrap:anywhere}\n.po-n{font-size:13px;color:var(--muted);margin-top:2px;overflow-wrap:anywhere}\n.po-team .tn{flex:1;min-width:0;font-size:14.5px;font-weight:700}\n.po-ns{font-size:13px;color:var(--faint);white-space:nowrap}\n.po-pref{margin:4px 0 0 38px}\n.po-ed{display:grid;gap:6px;padding:10px 0;border-bottom:1px solid var(--line)}\n.po-ed:first-child{padding-top:2px}\n.po-ed1{display:flex;gap:8px;align-items:center}\n.po-ed1 .input{flex:1;min-width:0}\n#payEd + div{margin-top:10px}\n.ftitle{margin:0 0 10px}\n/* Backup Mode: on or off at a glance */\n.bk-state{display:flex;align-items:center;gap:10px;font-size:17px}\n.bk-dot{width:12px;height:12px;border-radius:50%;background:var(--faint);flex:none}\n.bk-dot.on{background:var(--gold)}\n.bk-log p{margin:0 0 4px}\n.bk-log p:last-child{margin:0}\n.banner.bk p{border-color:var(--gold)}\n.pay-amt{display:grid;gap:5px;justify-items:end;text-align:right}\n.pay-amt b{font-stretch:75%;font-weight:800;font-size:18px;line-height:1.1;white-space:nowrap}\n.payouts .card{padding:14px 16px}\n.payouts h3{margin:0 0 8px;font-size:16px}\n.place{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:baseline;padding:6px 0;border-top:1px solid var(--line)}\n.place:first-of-type{border-top:0}\n.place .p{font-stretch:62%;font-weight:800;font-size:18px;color:var(--muted)}\n.place .amt{font-stretch:75%;font-weight:800;font-size:18px}\n.place .who{font-size:14px;overflow-wrap:anywhere}\n.place .who.tbd{color:var(--faint)}\n\n/* Playoffs */\n.bracket{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(240px,1fr);gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px;-webkit-overflow-scrolling:touch}\n.round{scroll-snap-align:start;display:flex;flex-direction:column;min-width:0}\n.round-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px}\n.round-head b{font-size:15px}\n.round-head span{font-size:12.5px;color:var(--muted)}\n.games{flex:1;display:flex;flex-direction:column;justify-content:space-around;gap:12px}\n.glabel{font-size:12.5px;color:var(--muted);font-weight:700;margin:6px 0 -4px}\n.bgame{padding:6px;display:grid;gap:4px}\n.bgame.champ{border-color:var(--gold)}\n.bteam{display:grid;grid-template-columns:22px 1fr auto;align-items:center;gap:8px;padding:7px 8px;border-radius:9px}\na.bgame{text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;transition:border-color .15s}\n@media (hover:hover){a.bgame:hover{border-color:var(--muted)}}\na.bgame:active{transform:scale(.995)}\n.bteam .sd{font-size:12px;color:var(--muted);font-weight:700;text-align:center}\n.bteam .nm{font-weight:700;font-size:14.5px;line-height:1.2;overflow-wrap:anywhere}\n.bteam .pj{display:block;font-weight:500;font-size:12px;color:var(--muted)}\n.bteam .sc{font-stretch:75%;font-weight:800;font-size:19px}\n.bteam.win .sc,.bteam.win .nm{color:var(--win-text)}\n.bteam.lose{opacity:.55}\n.bteam.tbd .nm{color:var(--faint);font-weight:500}\n.bteam.hl{background:var(--panel2);box-shadow:inset 0 0 0 1.5px var(--gold);opacity:1}\n.bracket.focus .bteam:not(.hl){opacity:.35}\n.status-list{padding:4px 0}\n.st{display:grid;grid-template-columns:28px 1fr auto;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);width:100%;text-align:left;background:transparent;border-left:0;border-right:0;border-top:0;cursor:pointer}\n.st:last-child{border-bottom:0}\n.st .sd{font-stretch:62%;font-weight:800;font-size:20px;color:var(--muted)}\n.st .tag{font-size:13px;font-weight:700;color:var(--muted);white-space:nowrap}\n.st.alive .tag{color:var(--win-text)}\n.st.out .tn{color:var(--muted)}\n.st.hl{background:var(--panel2)}\n\n/* League */\n.rules-card{padding:16px 18px}\n.rules{margin:0;padding:0 0 0 20px;display:grid;gap:10px;max-width:68ch}\n.subhead{font-size:16px;font-weight:800;margin:22px 0 10px}\n.titles{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}\n.title-card{padding:12px 14px}\n.title-card .mgr{font-weight:800;font-size:17px}\n.title-card .yrs{font-size:13.5px;color:var(--muted);margin-top:4px}\n.trophy{color:var(--win-text);font-weight:800}\n.seasons{display:grid;gap:12px}\n.season{padding:14px 16px}\n.season-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px}\n.season-head b{font-stretch:62%;font-weight:900;font-size:32px;line-height:1}\n.season-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}\n.season-cols h4{margin:0 0 4px;font-size:13px;color:var(--muted);font-weight:600}\n.season-cols ol{margin:0;padding-left:18px;display:grid;gap:4px;font-size:14px}\n.season-cols li::marker{color:var(--muted);font-weight:700}\n.season-cols .t{color:var(--muted);font-size:12.5px;display:block}\n.links{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}\n.btn{display:inline-block;border:1px solid var(--line);background:var(--panel2);padding:8px 14px;border-radius:999px;font-weight:700;font-size:14px;cursor:pointer;text-decoration:none}\n.btn.gold{background:color-mix(in srgb,var(--gold) 85%,transparent);border:1.5px solid var(--gold-edge);color:var(--on-gold)}\n.btn[disabled]{opacity:.55;cursor:default}\nfooter{max-width:1080px;margin:40px auto 0;padding:0 16px;color:var(--faint);font-size:13px}\n\n/* Commissioner Tools */\n.cm-form{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px;max-width:460px}\n.cm-in{font:inherit;font-size:16px;padding:8px 10px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel2);color:var(--text);min-width:0}\n.cm-form .cm-in{flex:1 1 180px}\n.cm-bar{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:4px}\n.cm-bar .seg{margin:0}\n.cm-list{overflow:hidden}\n.cm-row{display:grid;grid-template-columns:1fr auto;gap:8px 12px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line)}\n.cm-row:last-child{border-bottom:0}\n.cm-pick{grid-column:1/3;display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.cm-pick .cm-other{flex:1 0 100%}\n.cm-save{margin-top:14px}\n.cm-msg{margin:12px 0 0;font-size:14px;font-weight:600}\n.cm-msg.ok{color:var(--up)}\n.cm-msg.err{color:var(--down)}\n.cm-field{display:grid;gap:4px;font-size:13px;font-weight:700;color:var(--muted);margin-top:12px}\ntextarea.cm-in{min-height:84px;resize:vertical;font-size:14px;word-break:break-all}\n.cm-steps{margin:0;padding-left:20px;display:grid;gap:6px;max-width:68ch;font-size:15px}\n\n/* Wider screens */\n@media (min-width:760px){\n  body{padding-bottom:40px}\n  .tabbar{display:none}\n  .desk-nav{display:flex;gap:4px;margin-left:18px}\n  .desk-nav a{padding:8px 12px;border-radius:999px;text-decoration:none;color:var(--muted);font-weight:600;font-size:15px}\n  .desk-nav a[aria-current=\"page\"]{background:var(--panel2);color:var(--text)}\n  main{padding-top:26px}\n  h1{font-size:56px}\n  .matches{grid-template-columns:1fr 1fr}\n  .lr{grid-template-columns:minmax(0,1fr) 56px 46px 56px minmax(0,1fr)}\n  .lr .pl{padding:8px 8px 8px 14px}\n  .lr .pl.R{padding:8px 14px 8px 8px}\n  .pn{font-size:14.5px;line-height:19px}\n  .pm,.pg,.ps{font-size:12px;line-height:16px}\n  .pp small{font-size:12px}\n  .pp b{font-size:18px}\n  .sl{font-size:11px}\n}\n@media (max-width:420px){\n  .wordmark{font-size:16px}\n  .wordmark span{display:none}\n  .payouts,.season-cols{grid-template-columns:1fr}\n  .score{font-size:40px}\n  .tabbar a{font-size:10.5px}\n}\n@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}\n\n/* ===== The app: everything below adds to the site's own look ===== */\n.wordmark img{display:none}\n.brand img.lg{width:30px;height:30px;border-radius:7px;flex:none;object-fit:cover}\n.status b{color:var(--gold-text)}\n.tabbar .dot,.desk-nav .dot{display:inline-block;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--down);color:var(--on-down);font-size:10.5px;font-weight:800;line-height:16px;text-align:center;margin-left:4px;vertical-align:1px}\n.tabbar a{position:relative}\n.tabbar a .dot{position:absolute;top:6px;left:calc(50% + 6px);margin:0}\nmain{padding-bottom:16px}\nh3{font-size:16px;font-weight:800;margin:22px 0 10px}\n.mt{margin-top:12px}.mb0{margin-bottom:0}\n.muted{color:var(--muted)}.faint{color:var(--faint)}.small{font-size:13px}\n.up{color:var(--up)}.down{color:var(--down)}\n.right{text-align:right}\n.hide{display:none!important}\n/* Logos */\n.tl{flex:none;display:block;width:36px;height:36px;border-radius:9px;object-fit:cover;background:var(--panel2)}\n.tl.sm{width:28px;height:28px;border-radius:7px}\n.tl.xs{display:inline-block;width:18px;height:18px;border-radius:5px;vertical-align:-4px;margin-right:6px}\n.tl.lg{width:56px;height:56px;border-radius:13px}\n.tw{display:flex;align-items:center;gap:10px;min-width:0}\n.tw > div{min-width:0}\n.side.lg{grid-template-columns:auto 1fr auto}\n.side.lg .tl{grid-row:span 2;align-self:center}\n.side.lg .note{grid-column:2}\n.mh-side .tl{width:44px;height:44px;border-radius:11px;margin-bottom:8px}\n.mh-side.R .tl{margin-left:auto}\n.side.lose .tl,.mh-side.lose .tl{opacity:.7}\n.match.mine{box-shadow:inset 0 0 0 1.5px var(--gold)}\n/* Lists (rosters, players, menus) */\n.list{overflow:hidden}\n.item{display:grid;grid-template-columns:auto 1fr auto;gap:10px 12px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);text-decoration:none;color:inherit;width:100%;text-align:left;background:transparent;border-left:0;border-right:0;border-top:0;font:inherit;min-height:56px}\n.item:last-child{border-bottom:0}\nbutton.item,a.item,.item.tap{cursor:pointer;-webkit-tap-highlight-color:transparent}\n@media (hover:hover){button.item:hover,a.item:hover,.item.tap:hover{background:var(--panel2)}}\n.item.two{grid-template-columns:1fr auto}\n.item .tn{font-size:15.5px}\n.item .t2{font-size:13px;color:var(--muted);margin-top:1px}\n.item .t3{font-size:12.5px;color:var(--faint);margin-top:1px}\n.item .go{width:18px;height:18px;color:var(--faint)}\n.item .val{text-align:right;white-space:nowrap}\n.item .val b{display:block;font-stretch:75%;font-weight:800;font-size:18px;line-height:1.1}\n.item .val small{display:block;font-size:12px;color:var(--muted)}\n.item.sel{background:var(--panel2);box-shadow:inset 3px 0 0 var(--gold)}\n.item.target{box-shadow:inset 3px 0 0 var(--up)}\n.slot{display:grid;place-items:center;min-width:46px;height:28px;padding:0 6px;border-radius:7px;background:var(--panel2);font-size:11px;font-weight:800;color:var(--muted)}\n.inj{color:var(--down);font-weight:800;font-size:11px;margin-left:4px}\n.lock{width:13px;height:13px;color:var(--faint);vertical-align:-1px;margin-left:4px}\n.sec{padding:8px 14px;font-size:13px;font-weight:700;color:var(--muted);background:var(--panel2);border-bottom:1px solid var(--line)}\n/* Tiles */\n.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:0 0 14px}\n.tile{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-sm);padding:9px 12px}\n.tile b{display:block;font-stretch:75%;font-weight:800;font-size:22px;line-height:1.1}\n.tile small{font-size:12px;color:var(--muted)}\n/* Notes and messages to the reader */\n.notice{margin:0 0 14px;padding:10px 14px;border-radius:var(--r-sm);background:var(--panel2);border:1px solid var(--line);font-size:14px;color:var(--muted)}\n.notice b{color:var(--text)}\n.err{margin:0 0 14px;padding:10px 14px;border-radius:var(--r-sm);border:1px solid var(--down);color:var(--down);font-size:14px;font-weight:600}\n/* Buttons */\n.btns{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0}\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;color:var(--text)}\n.btn.gold{color:var(--on-gold)}\n.btn.sm{min-height:32px;padding:5px 12px;font-size:13px}\n.btn.block{display:flex;width:100%}\n.btn.danger{border-color:var(--down);color:var(--down);background:transparent}\n.btn:disabled{opacity:.55;cursor:default}\na.link,button.link{color:var(--gold-text);font-weight:700;background:none;border:0;padding:0;cursor:pointer;text-decoration:none;font-size:inherit}\n.iconbtn{flex:none;width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:transparent;display:grid;place-items:center;cursor:pointer;color:var(--text)}\n.iconbtn svg{width:18px;height:18px}\n.spin{width:16px;height:16px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--gold);animation:spin .8s linear infinite;display:inline-block}\n.loading{display:flex;gap:10px;align-items:center;color:var(--muted);padding:28px 4px}\n/* Forms */\n.form{padding:14px 16px}\n.field{display:grid;gap:5px;margin:0 0 14px;font-size:13px;font-weight:700;color:var(--muted)}\n.field > small,.help{font-weight:500;font-size:12.5px;color:var(--faint)}\n.input{font:inherit;font-size:16px;font-weight:500;padding:9px 11px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel2);color:var(--text);width:100%;min-width:0}\ntextarea.input{min-height:90px;resize:vertical;line-height:1.4}\nselect.input{appearance:auto}\n.check{display:flex;gap:10px;align-items:flex-start;margin:0 0 12px;font-size:15px;color:var(--text);font-weight:500;cursor:pointer}\n.check input{width:20px;height:20px;margin:1px 0 0;accent-color:var(--gold);flex:none}\n.check small{display:block;color:var(--muted);font-size:13px;margin-top:2px}\n.choice{display:block;border:1px solid var(--line);border-radius:var(--r-sm);padding:10px 12px;margin:0 0 8px;cursor:pointer;font-size:15px;color:var(--text);font-weight:600;background:var(--panel)}\n.choice input{accent-color:var(--gold);width:18px;height:18px;vertical-align:-3px;margin:0 8px 0 0}\n.choice small{display:block;color:var(--muted);font-weight:500;font-size:13px;margin:3px 0 0 26px}\n.choice:has(input:checked){border-color:var(--gold)}\n.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}\n.chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}\n.chip{border:1px solid var(--line);background:var(--panel);border-radius:999px;padding:6px 12px;font-weight:600;font-size:13.5px;cursor:pointer;color:var(--muted)}\n.chip[aria-pressed=\"true\"]{background:var(--gold);border-color:var(--gold);color:var(--on-gold)}\n.search{margin:0 0 10px}\n/* Dialogs (same look as the player card) */\n.dlg-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55)}\n.dlg{position:fixed;z-index:51;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,calc(100vw - 24px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:auto;\n  background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.45)}\n.dlg h2{margin:0 36px 12px 0;font-size:19px}\n.dlg .pc-x{position:absolute;right:10px;top:10px}\n.toast{position:fixed;left:50%;bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);z-index:60;background:var(--text);color:var(--bg);padding:10px 16px;border-radius:999px;font-size:14px;font-weight:600;max-width:calc(100vw - 32px);box-shadow:0 8px 24px rgba(0,0,0,.35)}\n/* Messages */\n.post{padding:12px 14px;border-bottom:1px solid var(--line)}\n.post:last-child{border-bottom:0}\n.post .txt{margin:6px 0 0;font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere}\n.post .replies{margin:10px 0 0 14px;padding-left:12px;border-left:2px solid var(--line);display:grid;gap:8px}\n.post .reply .txt{font-size:14.5px;margin-top:3px}\n.bubbles{display:grid;gap:8px;padding:14px}\n.bub{max-width:82%;padding:8px 12px;border-radius:14px;background:var(--panel2);font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere}\n.bub.me{justify-self:end;background:var(--gold);color:var(--on-gold)}\n.bub small{display:block;font-size:11.5px;opacity:.75;margin-top:3px}\n.compose{display:flex;gap:8px;align-items:flex-end;padding:10px 14px;border-top:1px solid var(--line)}\n.compose textarea{min-height:64px}\n.unread{width:8px;height:8px;border-radius:50%;background:var(--gold);display:inline-block}\n/* Draft board */\n.board{display:grid;gap:2px;overflow-x:auto}\n.board .cell{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 6px;font-size:11.5px;min-width:92px;min-height:42px}\n.board .cell b{display:block;font-size:12px}\n.board .cell.hd{background:var(--panel2);font-weight:800}\n.board .cell.me{border-color:var(--gold)}\n.clock{font-stretch:62%;font-weight:900;font-size:42px;line-height:1}\n.clock.low{color:var(--down)}\n/* Small type helpers for long tables */\n.tbl.cmp td,.tbl.cmp th{padding:8px 8px}\n.kbd{font-family:ui-monospace,Menlo,monospace;font-size:13px;background:var(--panel2);padding:2px 6px;border-radius:5px}\ncode{font-family:ui-monospace,Menlo,monospace;font-size:.95em;background:var(--panel2);padding:1px 5px;border-radius:4px;user-select:all}\n@media (min-width:760px){\n  .toast{bottom:28px}\n  .grid2.wide{grid-template-columns:1fr 1fr}\n}\n@media (max-width:420px){.grid2{grid-template-columns:1fr}}\n/* Pieces the settings and commissioner screens share */\n.rows{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden;margin:0 0 14px}\n.row{display:flex;gap:12px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);min-height:52px}\n.row:last-child{border-bottom:0}\n.row.tap{cursor:pointer;-webkit-tap-highlight-color:transparent}\n@media (hover:hover){.row.tap:hover{background:var(--panel2)}}\n.row > svg{width:18px;height:18px;color:var(--faint);flex:none}\n.grow{flex:1;min-width:0}\n.name{font-weight:700;font-size:15.5px;overflow-wrap:anywhere}\n.num{text-align:right;white-space:nowrap}\n.big{font-stretch:75%;font-weight:800;font-size:20px}\n.kind{font-size:12px;font-weight:700;color:var(--muted);margin:0 0 6px}\n.tag{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--panel2);font-size:11.5px;font-weight:700;color:var(--muted)}\n.tag.info{background:var(--gold);color:var(--on-gold)}\n.scroll{overflow-x:auto}\n.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}\n.card.form{margin:0 0 14px}\n.card.form > p:first-child{margin-top:0}\n.card.form > :last-child{margin-bottom:0}\n.card.pad{padding:14px 16px}\n.dot{display:inline-block;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--down);color:var(--on-down);font-size:10.5px;font-weight:800;line-height:16px;text-align:center;margin-left:4px;vertical-align:1px}\n@media (min-width:760px) and (max-width:1019px){\n  .wordmark{display:none}\n  .desk-nav{margin-left:6px;gap:2px}\n  .desk-nav a{padding:8px 10px;font-size:14.5px}\n}\n.desk-nav{overflow-x:auto;scrollbar-width:none}\n.desk-nav::-webkit-scrollbar{display:none}\n/* A long league name gets cut short instead of running into the week */\n.brand{min-width:0;flex:0 1 auto}\n.wordmark{min-width:0;overflow:hidden;text-overflow:ellipsis}\n.wordmark span{overflow:hidden;text-overflow:ellipsis}\n.status,.refresh{flex:none}\n.tbl tr.tap{cursor:pointer}\n@media (hover:hover){.tbl tr.tap:hover td{background:var(--panel2)}}\n/* ===== SHARED LAYOUT START (the same in the league's site and in the app: change both together) =====\n   One set of sizes for every page. A page is its title with the note under it, then the selectors side by side, then\n   the cards. Every team or player is a row built the same way: a logo (or a lineup spot), the name over a smaller\n   line, and the numbers at the right. When a list's longest name doesn't fit, all of that list's names get narrower\n   letters together, so rows and cards never change size and never look different from each other. */\n:root{--tabbar-h:60px}\nbody{line-height:1.4}\n.top{padding:calc(env(safe-area-inset-top,0px) + 9px) 14px 9px}\n.top-in{gap:12px}\n.brand{flex:0 1 auto;min-width:0}\n.wordmark{min-width:0;overflow:hidden;font-size:18px}\n.status{flex:none;min-width:100px}\n.status b{font-size:19px}\n.refresh{flex:none;width:34px;height:34px}\n.refresh svg{display:block}\nmain{padding:14px 14px 0}\n.banner{padding:0 14px}\nh1{font-size:38px}\nh2{font-size:19px;margin:24px 0 10px}\n.lede{font-size:14.5px;line-height:1.35;margin:3px 0 12px}\nh2 + .lede{margin-top:-7px}\n/* A page's title with its note under it, and a section heading with its note under it */\n.ph{margin:0 0 12px}\n.ph .lede{margin:3px 0 0}\n.sh{margin:22px 0 9px}\n.sh h2,.sh h3{margin:0}\n.sh .lede{margin:2px 0 0;font-size:13.5px}\n.sub.intro{margin:-4px 0 12px;font-size:13.5px;line-height:1.4;max-width:68ch}\n/* Selectors sit side by side on one line (when the line is full, their letters narrow together) */\n.seg{margin:0 0 12px;max-width:100%}\n.seg button{white-space:nowrap}\n.segs{display:flex;gap:6px;margin:0 0 12px;min-width:0}\n.segs .seg{margin:0;flex:0 0 auto}\n.segs.wrap{flex-wrap:wrap}\n/* Standings | Points beside the division choices: a little tighter, so both fit across a phone */\n.segs.two{flex-wrap:wrap;gap:6px}\n.segs.two .seg button{padding:6px 7px;font-size:13px;font-stretch:88%}\n@media (max-width:380px){.segs.two .seg button{padding:6px 5px}}\n/* My Team's four buttons at the bottom: one row at the normal text size, each as wide as its words */\n.btns.row4{gap:6px}\n.btns.row4 .btn{flex:1 1 auto;padding:7px 8px;font-size:13px;font-stretch:92%;white-space:nowrap}\n.seg + .sh,.segs + .sh{margin-top:4px}\n/* Rows: a logo, the name over a smaller line, numbers at the right */\n.tn{font-size:16px;line-height:20px}\n.mg{font-size:13px;line-height:17px}\n/* (an injury tag and the champion's crown stay inside their line, so that row is the same height as the others) */\n.tn .inj,.pn .inj{line-height:1}\n.mg .crown{width:1.85em;height:1.15em;margin-left:.4em;vertical-align:top;position:relative;top:1px}\n.tl{width:34px;height:34px}\n.tl.sm{width:30px;height:30px;border-radius:8px}\n.tl.tlx{display:grid;place-items:center}\n.tw{gap:10px}\n.tw > div,.tw > span{min-width:0}\n.tw .tn,.tw .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.who{min-width:0}\n.who .tn,.who .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Top Scores: two lines for each team */\n.tk{padding:9px 16px 10px}\n/* A matchup: one team on each line (logo, name over manager, score over its projection or the result) */\n.matches{gap:10px}\n.match{padding:10px 14px 10px 19px}\n.match::before{width:5px}\n.side{grid-template-columns:34px minmax(0,1fr) auto;column-gap:10px;min-height:0}\n.side .pts{text-align:right}\n.side .score{font-size:28px;line-height:28px;grid-row:auto}\n.side .note{font-size:12.5px;line-height:15px;white-space:nowrap}\n.match .vs{height:1px;background:var(--line);margin:6px 0}\n.match .mk{font-size:11.5px;font-weight:700;color:var(--muted);margin:-2px 0 6px}\n/* A matchup's own page: each team's logo beside its score, then its name, its manager and record, and its projection */\n.mh{padding:14px 14px 12px}\n.mh-grid{gap:14px}\n.mh-side{min-width:0}\n.mh-top{display:flex;align-items:center;gap:10px;margin-bottom:6px}\n.mh-side.R .mh-top{flex-direction:row-reverse}\n.mh-side .tl{width:38px;height:38px;border-radius:10px;margin:0}\n.mh-side.R .tl,.mh-side.R .tlx{margin:0}\n.mh-score{font-size:38px;margin:0}\n.mh-side .tn,.mh-side .mg,.mh-side .note{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.mh-side .note{margin-top:1px;line-height:17px}\n.mh-k{text-align:center;font-size:12px;font-weight:700;color:var(--muted);margin:-2px 0 8px}\n/* \"Win Probability\" sits small above its bar */\n.wpl{font-size:11.5px;line-height:14px;margin:12px 0 4px;text-align:center;color:var(--muted)}\n.wp{margin-top:0}\n/* A player's name line: the name, his NFL team's small logo, then any injury tag (all of them red) */\n.pn{display:flex;align-items:center;gap:4px;min-width:0}\n.pl.R .pn{justify-content:flex-end}\n.pn .pnn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}\nimg.nfl{width:16px;height:16px;object-fit:contain;flex:none;vertical-align:-3px}\n.pn .inj{margin-left:0}\n.inj,.inj.q,.pn .inj{color:var(--down)}\n/* A team's projection 10 or more points above (or below) its starters' own projections */\n.trend{font-size:.85em;margin-left:3px;line-height:1}\n.trend.up{color:var(--up)}\n.trend.down{color:var(--down)}\n/* Tables */\n.tbl th,.tbl td{padding:9px 6px}\n.tbl th:first-child,.tbl td:first-child{padding-left:12px}\n.tbl th:last-child,.tbl td:last-child{padding-right:12px}\n.tbl .rk{font-size:20px;width:44px}\n.tbl .big{font-size:18px}\n.tbl .tn{font-size:16px}\n/* The Playoff Line IS the line between two rows: it takes that line's place, edge to edge, and adds no height of its\n   own (so the team under it has the same box as every other team). Its label sits on the line. */\n.tbl tr.cut-above td{border-bottom-color:transparent}\n.tbl .cutline td{padding:0;border:0;height:0;line-height:0;position:relative}\n.tbl .cutline div{position:absolute;left:0;right:0;top:0;height:14px;margin:-7px 0 0;border:0;display:flex;align-items:center;gap:8px;pointer-events:none}\n.tbl .cutline div::before{content:\"\";flex:1 1 auto;border-top:2px dashed var(--gold)}\n.tbl .cutline div::after{content:\"\";flex:0 0 12px;border-top:2px dashed var(--gold)}\n.tbl .cutline span{font-size:11.5px;line-height:14px;font-weight:700;color:var(--gold-text);white-space:nowrap}\n/* The team's cell takes the room that's left over, so a table is never wider than its card */\n.tbl td.tm{width:100%;max-width:0}\n.tbl td.tm .tn,.tbl td.tm .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Total Points: the team's row, with its bar under the name */\n.pr{grid-template-columns:24px 30px minmax(0,1fr) auto;column-gap:10px;row-gap:7px;padding:10px 14px}\n.pr-d > summary.pr{grid-template-columns:24px 30px minmax(0,1fr) auto 16px}\n.pr .rk{font-size:20px}\n.pr-t{text-align:right}\n.pr .tot{font-size:19px}\n.pr .bar{grid-column:3 / 5;height:5px;display:flex}\n.pr .bar i{border-radius:0}\n.pr .bar i.lv{opacity:.45}\n.pr-d .chev{width:16px;height:16px}\n/* Total Points: the column headings, like a table's (the last column leaves room for the arrow) */\n.pr-h{display:grid;grid-template-columns:24px minmax(0,1fr) auto;column-gap:10px;padding:6px 14px 9px;border-bottom:1px solid var(--line);font-size:12px;font-weight:600;color:var(--muted)}\n.pr-h.ch{padding-right:40px}\n.wkl{padding:0 14px 12px 48px}\n.wk .v{overflow-wrap:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Money: the pot beside what's in it, and each balance on one line */\n.pot{padding:14px 16px}\n.pot.split{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:20px;align-items:center}\n.pot.split .big{font-size:42px}\n.pot.split .parts{display:grid;gap:2px;margin:0;font-size:13.5px}\n.pot.split .parts > div{display:flex;justify-content:space-between;gap:10px}\n.person summary{padding:10px 14px;grid-template-columns:minmax(0,1fr) auto 16px}\n.person summary .chev{width:16px;height:16px}\n.bal{display:flex;align-items:baseline;justify-content:flex-end;gap:6px}\n.bal small{font-size:12.5px}\n.bal b{display:inline;font-size:19px}\n.lines{padding:0 14px 12px 54px}\n/* Keepers: a team (or a player) and, at the right, the keeper over the fee */\n.klist{overflow:hidden}\n.kr{display:grid;grid-template-columns:30px minmax(0,1fr) auto;column-gap:10px;align-items:center;padding:9px 14px;border-bottom:1px solid var(--line)}\n.kr:last-child{border-bottom:0}\n.kr-v{text-align:right}\n.kr-v .kp{font-size:15px;line-height:20px;white-space:nowrap}\n.kr-v .kf{font-size:13px;line-height:17px;color:var(--muted);white-space:nowrap}\n.kr-v .kf b{color:var(--text);font-weight:700}\n/* League History: titles as one line for each manager, and each season's two lists side by side */\n.titles-tbl td{white-space:nowrap}\n.titles-tbl .tn{font-size:15px}\n.titles-tbl b{font-stretch:75%;font-weight:800;font-size:18px;vertical-align:middle}\n.titles-tbl .yrs{font-size:13px;color:var(--muted);vertical-align:middle;margin-left:5px}\n.titles-tbl .none{color:var(--faint)}\n.season-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}\n.season-cols ol{grid-template-columns:minmax(0,1fr)}\n.season-cols li{min-width:0}\n.season-cols li .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* \"Nothing here yet\" is the same box wherever it shows */\n.empty{padding:14px}\n.empty p{margin:0 0 3px;font-size:15px}\n.empty p:last-child{margin:0}\n.empty .sub{font-size:14.5px}\n/* Playoffs */\n.bracket{grid-auto-columns:minmax(264px,1fr);gap:12px}\n.bteam .nm{overflow-wrap:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n@media (min-width:760px){\n  main{padding:22px 20px 0}\n  h1{font-size:48px}\n}\n@media (max-width:420px){\n  .wordmark{font-size:16px}\n  .season-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}\n}\n/* ===== SHARED LAYOUT END ===== */\n/* Activity: the team (a little smaller) with the date at the right, then each player added (a green +) over each one dropped (a red −) */\n.acts .act{padding:10px 14px;border-bottom:1px solid var(--line)}\n.acts .act:last-child{border-bottom:0}\n.act-s{display:grid;grid-template-columns:30px minmax(0,1fr);column-gap:10px;align-items:start}\n.act-s + .act-s{margin-top:10px}\n.act-t{display:flex;align-items:baseline;gap:8px;margin:2px 0 3px}\n.act-t .tn{font-size:14px;font-weight:600;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}\n.act-w{margin-left:auto;font-size:12.5px;font-weight:400;letter-spacing:0;text-transform:none;color:var(--faint);white-space:nowrap}\n.act-p{display:flex;align-items:center;gap:7px;font-size:15.5px;line-height:24px;min-width:0;white-space:nowrap}\n.act-p b{font-weight:700;overflow:hidden;text-overflow:ellipsis;min-width:0}\n.act-i{flex:none;width:17px;height:17px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;line-height:1;border:1.5px solid}\n.act-i.in{color:var(--up);border-color:var(--up);background:color-mix(in srgb,var(--up) 15%,transparent)}\n.act-i.out{color:var(--down);border-color:var(--down);background:color-mix(in srgb,var(--down) 15%,transparent)}\n.act-pos{flex:none;font-size:12px;font-weight:700;color:var(--muted);min-width:26px}\n.act-how{flex:none;font-size:13.5px;color:var(--muted)}\n.act-n{font-size:13px;color:var(--muted);margin-top:2px;white-space:normal}\n.act-k{display:flex;align-items:baseline;font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--gold-text);margin-bottom:6px}\n/* Keepers: your players with their pictures (a checkbox at the right once picking opens); a player you can't keep again is faded */\n.kr.kp2{grid-template-columns:38px minmax(0,1fr) auto}\n.kr.kp2.pick{grid-template-columns:38px minmax(0,1fr) auto 24px;cursor:pointer}\n.kr.kp2 .kf{font-size:14.5px}\n.kr.off .who,.kr.off .phc{opacity:.55}\n/* Week pickers (My Team, Past Weeks): grey for a finished week, the league's color for this week, green for a week ahead */\n.shx{display:flex;align-items:flex-end;justify-content:space-between;gap:12px}\n.shx > div{min-width:0}\n.wkpick{--wkc:var(--gold-text);position:relative;display:inline-flex;flex:0 0 auto}\n.wkpick.past{--wkc:var(--muted)}\n.wkpick.next{--wkc:var(--plan)}\n.wkv{font-size:14px;font-weight:700;line-height:20px;color:var(--wkc);background:var(--panel);border:1.5px solid var(--wkc);border-radius:999px;padding:6px 30px 6px 13px;white-space:nowrap}\n.wkpick select{position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px;appearance:none;-webkit-appearance:none}\n.wkpick:focus-within .wkv{outline:2px solid var(--gold);outline-offset:2px}\n.h1-tag{color:var(--muted)}\n.rtbl td:first-child{color:var(--muted);font-weight:600;font-size:14px;width:36%;padding-right:12px;vertical-align:top}\n.rtbl td.v{font-weight:600;font-size:15px;line-height:1.35}\n/* (a choice of a few buttons in a form, like My Settings' text size, is only as wide as its buttons) */\n.field > .seg{display:flex;width:max-content;max-width:100%;justify-self:start;align-self:flex-start}\n.wkpick::after{content:\"\";position:absolute;right:12px;top:50%;width:7px;height:7px;border-right:2px solid var(--wkc);border-bottom:2px solid var(--wkc);transform:translateY(-70%) rotate(45deg);pointer-events:none}\n.wknav{display:flex;align-items:center;gap:8px;margin:0 0 6px}\n.wkstep{width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:var(--panel);display:grid;place-items:center;padding:0;cursor:pointer}\n.wkstep svg{width:18px;height:18px}\n.wkstep.nx svg{transform:rotate(180deg)}\n.wkstep:disabled{opacity:.35;cursor:default}\n/* The public page: Sign In for managers in the empty space at the right of the page's title, on the title's line; the\n   note under the title keeps the whole width. \"Managers\" shows before the button where there's room (not on the\n   narrower phones, where the longest titles need the space). A page that starts with a back link (a matchup, a team)\n   has it beside that link instead. */\n.ph.has-cta{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:14px;align-items:center}\n.ph.has-cta .lede{grid-column:1/-1}\n.cta{flex:none;display:flex;align-items:center;gap:9px}\n.cta span{font-size:12.5px;font-weight:700;color:var(--muted);white-space:nowrap}\n.cta .btn.sm{padding:5px 16px}\n@media (max-width:399px){.cta span{display:none}}\n.backrow{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:0 0 12px}\n.backrow .back{margin:0}\n/* ===== The app's own pieces, at the same sizes ===== */\n.refresh.busy svg{animation:spin .9s linear infinite}\n/* Lists (rosters, players, menus) use the same row as everything else */\n.item{min-height:55px;padding:9px 14px}\n.item > div{min-width:0}\n.item .tn{font-size:16px}\n.item .tn,.item .t2,.item .t3{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.item.two{min-height:48px}\n/* ...except a list that says something in a sentence (a menu, what happened): there the words go onto a second line */\n.list.says .item .tn,.list.says .item .t2{white-space:normal;overflow:visible}\n.item.two .faint{font-size:14.5px;color:var(--muted)}\n/* A lineup spot: every one is the same width, so the names line up */\n.slot{width:50px;min-width:50px;padding:0 2px;font-size:11.5px;font-stretch:80%;letter-spacing:.02em}\n/* A team's own page */\n.tl.md{width:42px;height:42px;border-radius:10px}\n.th{gap:12px;margin:0 0 12px}\n.th h1{font-size:30px}\n.th .lede{margin:2px 0 0}\n/* Keepers: a player's row (no logo), with a box to tick while picking is open */\n.kr.np{grid-template-columns:minmax(0,1fr) auto}\n.kr.np.pick{grid-template-columns:minmax(0,1fr) auto 24px;cursor:pointer}\n.kr.np .kf{font-size:14.5px}\n.kr.on{background:var(--panel2)}\n.kr input[type=checkbox]{width:22px;height:22px;margin:0;accent-color:var(--gold)}\n/* Messages: who wrote it is the same row as everywhere else, with Delete at the right */\n.post-h{display:grid;grid-template-columns:30px minmax(0,1fr) auto;column-gap:10px;align-items:center}\n.post .txt{margin:8px 0 0}\n.post-r{margin-top:8px}\n.post .compose{padding:10px 0 0;border-top:0}\n.compose:first-child{border-top:0}\n/* Commissioner Tools: a team's logo, name, and short name on one line (its division too on a wide screen) */\n.te{display:grid;grid-template-columns:38px minmax(0,1fr) 72px;gap:8px;align-items:center;padding:9px 14px;border-top:1px solid var(--line)}\n.te:first-child{border-top:0}\n.te-h{font-size:12px;font-weight:600;color:var(--muted)}\n.te-h span:nth-child(4){display:none}\n.te .input{min-height:40px;padding:8px 10px}\n.te select{grid-column:2 / 4}\n.te-logo{all:unset;cursor:pointer;display:block;width:38px;height:38px;border-radius:10px}\n.te-logo .tl{display:block;width:38px;height:38px;border-radius:10px}\n.te-logo:focus-visible{outline:2px solid var(--gold);outline-offset:2px}\n/* ...and each team's managers, with their buttons */\n.cmg{padding:10px 14px;border-top:1px solid var(--line)}\n.cmg:first-child{border-top:0}\n.cmg-t,.cmg-u{display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap}\n.cmg-t .tn,.cmg-u .tn{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.cmg-u{padding:6px 0 0 40px;font-size:14px}\n.cmg-u .tn{font-size:14px;font-weight:500}\n.cmg-b{display:flex;gap:6px;flex-shrink:0}\n.cmg-t .cmg-b{width:100%;padding-left:40px}\n.cmg-u .cmg-b{width:100%}\n@media (min-width:760px){\n  .th h1{font-size:38px}\n  .te-list.has-div .te{grid-template-columns:38px minmax(0,1fr) 84px 200px}\n  .te-list.has-div .te select{grid-column:auto}\n  .te-list.has-div .te-h span:nth-child(4){display:block}\n  .cmg-t .cmg-b,.cmg-u .cmg-b{width:auto;padding-left:0}\n}\n\n/* ===== Players, My Team, claims, the bye-week swap, messages, the draft room, and the TV board ===== */\n/* A message: wide, left-aligned, with an icon, just above the tabs (tap to close) */\n.toast{left:12px;right:12px;margin:0 auto;max-width:520px;transform:none;display:flex;gap:10px;align-items:flex-start;background:var(--panel);color:var(--text);border:1px solid var(--line);border-left:4px solid var(--up);border-radius:14px;padding:12px 14px;font-size:15px;font-weight:600;line-height:1.35;box-shadow:0 12px 32px rgba(0,0,0,.35);animation:toastIn .22s ease-out;cursor:pointer;text-align:left}\n.toast.warn{border-left-color:var(--gold)}\n.toast .ti{width:20px;height:20px;flex:none;color:var(--up);margin-top:1px}\n.toast.warn .ti{color:var(--gold-text)}\n@keyframes toastIn{from{transform:translateY(12px);opacity:0}to{transform:none;opacity:1}}\n/* A player's picture in a round frame (a defense shows its team's logo) */\n.phc{width:38px;height:38px;border-radius:50%;background:var(--panel2);overflow:hidden;display:block;flex:none;position:relative}\n.phc img{width:100%;height:100%;object-fit:cover;object-position:center 15%}\n.phc.def img{object-fit:contain;padding:5px}\n/* A player's lines: name (with NFL logo and injury tag), game, stats (My Team's rows keep them together in .who) */\n.rrow .who{min-width:0}\n:is(.prow,.rrow) .tn{display:flex;align-items:center;gap:4px;font-size:15px;font-weight:700;line-height:19px;min-width:0}\n.prow .tn{font-size:14.5px}\n.prow .t2,.prow .t3{font-size:11.5px;line-height:15px}\n:is(.prow,.rrow) .tn .pnn{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}\n:is(.prow,.rrow) .t2,:is(.prow,.rrow) .t3{font-size:12.5px;line-height:16px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}\n:is(.prow,.rrow) .t2{color:var(--muted)}\n:is(.prow,.rrow) .t2.on{color:var(--text)}\n/* Players rows: the game line a little smaller so the opponent fits on standard and small iPhones (anything longer\n   still ends in \"…\", like the stat line under it) */\n.prow .t2{font-size:11px}\n:is(.prow,.rrow) .t3{color:var(--faint)}\n/* Players: position, picture, the player, projection, score, and the button. Every row shares the list's columns, so the\n   numbers line up whatever button a row has; the game and stat lines run on under the numbers. */\n.search{position:relative}\n.search .input{padding-right:44px}\n.search input::-webkit-search-cancel-button{display:none}\n.search .clr{position:absolute;right:8px;top:50%;transform:translateY(-50%);width:30px;height:30px;border:0;background:transparent;color:var(--faint);cursor:pointer;padding:0;display:grid;place-items:center}\n.search .clr svg{width:22px;height:22px}\n.prow-list{display:grid;grid-template-columns:22px 28px minmax(0,1fr) minmax(34px,auto) minmax(34px,auto) auto;column-gap:6px;overflow:hidden}\n.prow-list > *{grid-column:1 / -1}\n.prow,.prow-h{display:grid;grid-template-columns:22px 28px minmax(0,1fr) 36px 36px 76px;grid-template-columns:subgrid;column-gap:6px;align-items:center;padding:7px 10px;border-bottom:1px solid var(--line)}\n/* the projection and the score sit in the middle of the row, centered under their headings */\n.prow{cursor:pointer;row-gap:0;grid-template-areas:\"pos ph tn pj sc act\" \"pos ph t2 pj sc act\" \"pos ph t3 pj sc act\"}\n.prow:last-child{border-bottom:0}\n.prow-h{padding:6px 10px;font-size:11.5px;font-weight:700;color:var(--muted)}\n.prow > .ppos{grid-area:pos}\n.prow > .phc{grid-area:ph}\n.prow > .tn{grid-area:tn}\n.prow > .pnum{grid-area:pj}\n.prow > .pnum.b{grid-area:sc}\n.prow > .pact{grid-area:act}\n.prow > .t2{grid-area:t2}\n.prow > .t3{grid-area:t3}\n.prow .phc{width:28px;height:28px}\n.ppos{font-size:12px;font-weight:800;color:var(--muted);font-stretch:80%;text-align:center;white-space:nowrap}\n.pnum{text-align:center;font-size:16.5px;font-weight:700;font-stretch:75%;color:var(--muted);white-space:nowrap;align-self:center}\n.prow-h .pnum{font-size:11.5px;font-stretch:100%}\n.pnum.b{color:var(--text);font-weight:800}\n.pnum.played{font-weight:400}\n.pact{display:flex;justify-content:flex-end;gap:6px;align-items:center}\n.prow > .pact{margin-left:6px}\n/* one line, a little smaller; a list's buttons are all one width */\n.prow .btn.sm{padding:5px 8px;font-size:11.5px;font-stretch:92%;min-height:28px;white-space:nowrap}\n@media (max-width:380px){.prow .btn.sm{padding:5px 6px;font-size:11px;font-stretch:88%}}\n.prow .ppos{font-size:11px;font-stretch:72%}\n.prow:not(.np) > .pact .btn{width:100%}\n.crow .btn.sm{padding:6px 9px;font-size:12.5px;min-height:30px;white-space:nowrap}\n/* (most of each color, a little softer than solid, with an outline a shade darker so the button has a clear edge) */\n.btn.add{background:color-mix(in srgb,#1f9d55 85%,transparent);border:1.5px solid #11703a;color:#fff}\n.btn.claim{background:color-mix(in srgb,var(--claim) 82%,transparent);border:1.5px solid var(--claim-edge);color:var(--on-claim)}\n.btn.trade{background:color-mix(in srgb,#7e57c2 85%,transparent);border:1.5px solid #583599;color:#fff}\n.btn.drop{background:color-mix(in srgb,#d64545 85%,transparent);border:1.5px solid #9e2a2a;color:#fff}\n.prow.chosen{background:var(--panel2)}\n.prow.chosen .ppos{color:var(--gold-text);font-size:16px}\n/* Rows without the two number columns (the draft room): the name and its line run across them */\n.prow.np{grid-template-areas:\"pos ph tn tn tn act\" \"pos ph t2 t2 t2 act\"}\n/* My Team: the spot (tap to change the lineup), then the player (tap for his card) */\n.rlist{overflow:hidden}\n.rrow{display:grid;grid-template-columns:54px minmax(0,1fr);column-gap:10px;align-items:center;padding:9px 12px;border-bottom:1px solid var(--line);min-height:62px}\n.rrow:last-child{border-bottom:0}\n.rtap{display:grid;grid-template-columns:38px minmax(0,1fr) auto;column-gap:10px;align-items:center;cursor:pointer;min-width:0}\n.rrow.empty{grid-template-columns:54px 38px minmax(0,1fr) auto}\n.rrow.empty .tn{font-weight:500}\n.rrow.dim{opacity:.55}\n.rrow .val{text-align:right;white-space:nowrap}\n.rrow .val b{display:block;font-stretch:75%;font-weight:800;font-size:19px;line-height:1.1}\n.rrow .val small{display:block;font-size:12px;color:var(--muted)}\n.spot{width:54px;height:30px;border-radius:999px;border:1.5px solid var(--gold-text);color:var(--gold-text);background:transparent;font-weight:800;font-size:12px;font-stretch:80%;display:inline-flex;align-items:center;justify-content:center;gap:3px;cursor:pointer;padding:0 4px;white-space:nowrap}\n.spot.lk{border-color:var(--line);color:var(--faint)}\n.spot.on{background:var(--gold);border-color:var(--gold);color:var(--on-gold)}\n.spot .lock{width:11px;height:11px;margin:0}\nspan.spot{cursor:default}\n.th2{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:center;gap:12px;margin:0 0 12px}\n.th2 h1{font-size:28px;line-height:1.05;margin:0}\n.thn{min-width:0}\n.ths{text-align:right}\n.ths b{display:block;font-stretch:75%;font-weight:900;font-size:34px;line-height:1}\n.ths small{display:block;font-size:13px;color:var(--muted);margin-top:3px;white-space:nowrap}\n/* My Team: claims and waiver priority on the left, Set Best Lineup and the automatic switch on the right */\n.tgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:minmax(46px,auto);gap:8px;margin:0 0 14px}\n.tile.sm{display:flex;align-items:center;gap:8px;padding:6px 12px;text-decoration:none;color:inherit;min-width:0}\n.tile.sm b{font-size:20px;flex:none}\n.tile.sm small{font-size:12px;line-height:1.2}\na.tile.sm small{color:var(--text)}\n.btn.tbest{width:100%;min-height:46px;padding:8px 10px;font-size:15px}\n.tsw{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px 6px 12px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--panel);cursor:pointer;min-width:0}\n.tsw span{font-size:12px;font-weight:700;line-height:1.2;font-stretch:92%}\n/* A switch (on or off) */\ninput.sw{appearance:none;-webkit-appearance:none;flex:none;width:42px;height:26px;border-radius:13px;background:var(--line);position:relative;cursor:pointer;margin:0;transition:background .15s}\ninput.sw::after{content:\"\";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.35);transition:transform .15s}\ninput.sw:checked{background:var(--gold)}\ninput.sw:checked::after{transform:translateX(16px)}\ninput.sw:focus-visible{outline:2px solid var(--gold);outline-offset:2px}\n/* The bye-week swap: a short row for each kicker or defense on a bye */\n.swapc{margin:0 0 14px;overflow:hidden}\n.swr{display:grid;grid-template-columns:54px minmax(0,1fr) auto;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid var(--line)}\n.swr:last-child{border-bottom:0}\n.swt{min-width:0}\n.swt b{display:block;font-size:14.5px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.swt small{display:block;font-size:12px;color:var(--muted)}\n.swr .btn.sm{padding:6px 10px;font-size:12.5px;min-height:30px;white-space:nowrap}\n@media (hover:hover){a.tile:hover{border-color:var(--gold)}}\n.tbtns{gap:10px 14px}\n.tbtns .check{margin:0}\n.notice.swap{border-left:4px solid var(--gold);color:var(--text)}\n.notice .btn{display:flex;width:max-content;max-width:100%;margin-top:10px}\n/* Claims: the order, then the buttons under each claim */\n.prow.crow{grid-template-areas:\"pos ph tn tn tn act\" \"pos ph t2 t2 t2 act\" \"pos ph t3 t3 t3 act\";cursor:default}\n.crow .cbtns{display:grid;grid-template-columns:28px auto;gap:5px 6px;align-items:center}\n.crow .cbtns .iconbtn{width:28px;height:28px}\n.crow .cbtns .iconbtn svg{width:15px;height:15px}\n.crow .cbtns .btn.sm{min-height:28px;padding:4px 10px;font-size:12px}\n.prow.crow.done{grid-template-areas:\"pos ph tn tn tn tn\" \"pos ph t2 t2 t2 t2\" \"pos ph t3 t3 t3 t3\"}\n.iconbtn.ghost{visibility:hidden}\n/* The Edit Lineup sheet (from the bottom of the screen on a phone) */\n.sheet-h{font-size:13px;font-weight:700;color:var(--muted);margin:14px 2px 6px}\n.sheet-why{margin:12px 2px 0;font-size:15px}\n.dlg .card.list{margin:0}\n@keyframes sheetUp{from{transform:translateY(40px);opacity:.6}to{transform:none;opacity:1}}\n@media (max-width:759px){\n  .dlg.sheet{left:0;right:0;top:auto;bottom:0;transform:none;width:100%;max-height:86vh;max-height:86dvh;border-radius:18px 18px 0 0;padding:16px 12px calc(16px + env(safe-area-inset-bottom,0px));animation:sheetUp .22s ease-out}\n}\n/* The draft room */\n.dtop{padding:14px 16px;margin:0 0 12px}\n.dtop.mine{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold)}\n.dtop .kind{display:flex;justify-content:space-between;gap:10px}\n.conn{color:var(--down);font-weight:700}\n.dclock{display:flex;justify-content:space-between;align-items:center;gap:12px}\n.dnow{min-width:0}\n.dteam{display:flex;align-items:center;gap:8px;font-weight:800;font-size:20px;min-width:0;margin:2px 0}\n.dteam span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.dlbl{font-size:12px;font-weight:700;color:var(--muted)}\n.dyou{font-size:13px;font-weight:800;color:var(--gold-text)}\n.dnote.away{margin-top:10px;padding:10px 12px;border-radius:10px;background:var(--panel2);font-size:14px}\n.dauto{margin:10px 0 0}\n.dctl{margin:0 0 12px;padding:12px 14px}\n.dctl .btns{margin:6px 0 0}\n.board .cell span{display:block;font-size:11px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.board .cell b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.board .cell.hd{display:flex;align-items:center;gap:6px}\n.board .cell.hd span{font-size:12px;color:var(--text);min-width:0}\n.board .c-top em{font-style:normal;font-weight:800;color:var(--gold-text)}\n.board .c-top{display:flex;justify-content:space-between;gap:6px;font-size:10.5px;color:var(--faint);line-height:1.3}\n.board .c-top span{display:inline;font-size:inherit;color:inherit}\n.board .c-n{font-weight:700}\n.board .c-m{display:flex !important;align-items:center;gap:3px}\n.board .c-m img.nfl{width:13px;height:13px}\n.board .grade{margin-left:auto;font-style:normal;font-weight:900;font-size:12px;padding:1px 6px;border-radius:6px;background:var(--panel);color:var(--text);flex:none}\n.board .grade.gA{background:#1f9d55;color:#fff}\n.board .grade.gB{background:#3d85c6;color:#fff}\n.board .grade.gC{background:var(--gold);color:var(--on-gold)}\n.board .grade.gD,.board .grade.gF{background:var(--down);color:var(--on-down)}\n.board .cell.now{outline:2px solid var(--gold);outline-offset:-2px;background:var(--panel2)}\n.board .cell.pos-qb{border-left:4px solid #e5534b}\n.board .cell.pos-rb{border-left:4px solid #46a758}\n.board .cell.pos-wr{border-left:4px solid #3d85c6}\n.board .cell.pos-te{border-left:4px solid #e69138}\n.board .cell.pos-k{border-left:4px solid #8e7cc3}\n.board .cell.pos-d{border-left:4px solid #7f8b96}\n/* The TV board: the whole screen, sized by the screen so it reads across a room */\nbody.tv-on{padding:0}\n.tv{min-height:100vh;padding:2vh 1.5vw;background:var(--bg);display:flex;flex-direction:column;gap:1.2vh}\n.tv-shut{margin:auto;max-width:640px;text-align:center;display:flex;flex-direction:column;align-items:center;gap:2vh}.tv-shut h1{font-size:clamp(28px,4vw,56px);margin:0}.tv-shut p{font-size:clamp(16px,1.8vw,26px);color:var(--muted);margin:0}\n.tv-top{display:flex;align-items:center;gap:2vw}\n.tv-name{font-weight:900;font-stretch:75%;font-size:3.4vh;flex:1;min-width:0}\n.tv-now{display:flex;align-items:center;gap:1.2vw;font-size:2.4vh;flex-wrap:wrap}\n.tv-now .dteam{font-size:3.2vh}\n.tv-lbl{color:var(--muted);font-weight:700}\n.tv-rp,.tv-deck{color:var(--muted)}\n.tv-clock{font-size:8vh}\n.tv-last{font-size:2.3vh;color:var(--muted)}\n.tv-last b{color:var(--text)}\n/* every round fits on the screen; rows are never taller than they need to be (a short draft doesn't stretch), and the\n   text is sized from the row's height */\n/* a row's height: what fits the screen for the rounds, but never taller than the columns are wide enough for (a short\n   draft's names would get too big to fit), and at most 8.6% of the screen */\n.tv .board{--rh:min(8.6vh,calc(75vh / var(--rows,16) - .4vh),calc(96vw / var(--k,12) * .45));gap:.4vh .3vw;overflow:hidden;grid-template-rows:auto;grid-auto-rows:var(--rh);align-content:start}\n.tv .board .cell{min-width:0;min-height:0;font-size:calc(var(--rh) * .26);padding:calc(var(--rh) * .05) .4vw;overflow:hidden}\n.tv .board .cell.hd{padding:.6vh .35vw;min-height:4.6vh;gap:.35vw}\n.tv .board .cell.hd .tl.xs{width:2.2vh;height:2.2vh}\n.tv .board .cell.hd span{font-size:1.35vh;line-height:1.1;font-stretch:85%;white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}\n.tv .board .grade{font-size:1.35vh;padding:.15vh .35vw}\n/* a pick on the TV: the pick number and bye week across the top, then the picture beside the name and team */\n.tv .board .cell.cph{display:grid;grid-template-columns:auto minmax(0,1fr);grid-template-areas:\"top top\" \"ph nm\" \"ph mt\";column-gap:.45vw;align-content:center}\n.tv .board .cell.cph .c-top{grid-area:top}\n.tv .board .cell.cph .c-ph{grid-area:ph;width:calc(var(--rh) * .52);height:calc(var(--rh) * .52);align-self:center}\n.tv .board .cell.cph b{grid-area:nm}\n.tv .board .cell.cph .c-m{grid-area:mt}\n.tv .board .cell b{font-size:calc(var(--rh) * .29);line-height:1.1;font-stretch:88%}\n.tv .board .cell span{font-size:calc(var(--rh) * .23);line-height:1.15}\n.tv .board .c-top,.tv .board .c-top span{font-size:calc(var(--rh) * .21);line-height:1.15}\n.tv .board .c-m img.nfl{width:calc(var(--rh) * .28);height:calc(var(--rh) * .28)}\n/* the pick that just came in, over the board for 10 seconds */\n.tv-pop{position:fixed;inset:0;display:grid;place-items:center;background:rgba(0,0,0,.45);z-index:60;animation:tvpIn .35s ease-out}\n.tv-pop-in{display:flex;align-items:center;gap:3vw;background:var(--panel);border:2px solid var(--gold);border-radius:3vh;padding:4vh 4vw;box-shadow:0 3vh 8vh rgba(0,0,0,.5);max-width:80vw}\n.tv-pop .tvp-ph{width:26vh;height:26vh;flex:none}\n.tvp-i{min-width:0}\n.tvp-k{font-size:2.4vh;color:var(--gold-text);font-weight:800;text-transform:none}\n.tvp-n{font-size:7vh;font-weight:900;font-stretch:80%;line-height:1.05;margin:.6vh 0}\n.tvp-m{display:flex;align-items:center;gap:1vw;font-size:3vh;color:var(--muted);flex-wrap:wrap}\n.tvp-m img.tvp-nfl{width:4vh;height:4vh}\n.tvp-bye{margin-left:1vw}\n.tvp-r{font-size:2.4vh;color:var(--muted);margin-top:.6vh}\n.tvp-t{margin-top:2vh;font-size:3vh}\n.tvp-t .dteam{font-size:3.4vh}\n@keyframes tvpIn{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}\n.tv .board .tl.xs{width:2.6vh;height:2.6vh}\n.tv-empty{margin:auto;text-align:center}\n\n</style>\n<script>try{var p=JSON.parse(localStorage.getItem('lh2_prefs')||'{}');if(p.theme&&p.theme!=='auto')document.documentElement.setAttribute('data-theme',p.theme);if(p.textSize)document.documentElement.setAttribute('data-size',p.textSize);}catch(e){}</script>\n</head>\n<body>\n<div id=\"app\"><div class=\"loading\"><span class=\"spin\"></span>Loading…</div></div>\n<noscript>This app needs JavaScript turned on.</noscript>\n<script>window.LH_START={};</script>\n<script>\n/* League Hub app, built 2026-12-12 15:04 */\n;\nwindow.LH_CONFIG = {\"api\":\"\",\"product\":{\"id\":\"leaguehub\",\"name\":\"League Hub\",\"shortName\":\"League Hub\",\"color\":\"#2f81f7\",\"logo\":{\"type\":\"preset\",\"value\":\"football\",\"color\":\"#2f81f7\"},\"marks\":{},\"defaults\":{\"brand.color\":\"#2f81f7\",\"brand.logo\":{\"type\":\"preset\",\"value\":\"football\",\"color\":\"#2f81f7\"}},\"appUrl\":\"\",\"docsUrl\":\"https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md\",\"history\":[],\"publicTabs\":null,\"espnTrial\":false,\"txRule\":null,\"iconUrl\":\"https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png\",\"oneTime\":[],\"selfHost\":true},\"version\":\"2026-12-12 15:04\",\"selfHost\":true};\n;\n/*\n * League engine, part 1: shared helpers.\n * The engine runs in two places with the same code: the league's Google Apps Script (the server) and the\n * web app (the browser). Everything hangs off one global, LH, so the files can simply be joined together.\n * No modern-only syntax (no ?. or ??) so it runs on older phones and in Apps Script.\n */\n(function (root) {\n  const LH = root.LH = root.LH || {};\n  const U = LH.util = {};\n\n  U.round = (x, d) => {\n    const m = Math.pow(10, d == null ? 2 : d), n = Number(x) || 0;\n    return Math.round(n * m + (n >= 0 ? 1e-7 : -1e-7)) / m;\n  };\n  // Down to d decimal places, never up (12.38 → 12.3, −2.67 → −2.7); the nudge keeps 12.299999… (how computers add\n  // 12.2 + 0.1) from becoming 12.2, and \"+ 0\" keeps −0 from showing as \"−0.0\"\n  U.floorTo = (x, d) => { const m = Math.pow(10, d == null ? 1 : d), n = Number(x) || 0; return Math.floor(n * m + 1e-6) / m + 0; };\n  // Points as shown everywhere: the league's decimal places (1 unless it picked 2), and points scored are never rounded\n  // up; projections and averages (near = true) go to the nearest (\"103.7\", \"1,181.3\")\n  U.pts = (x, d, near) => {\n    const dd = d === 2 ? 2 : 1, v = near ? U.round(x, dd) + 0 : U.floorTo(x, dd);\n    return v.toLocaleString('en-US', { minimumFractionDigits: dd, maximumFractionDigits: dd });\n  };\n  U.num = (x) => { const n = Number(x); return isFinite(n) ? n : 0; };\n  U.clone = (x) => x == null ? x : JSON.parse(JSON.stringify(x));\n  U.sum = (list, fn) => (list || []).reduce((s, x) => s + (fn ? fn(x) : x), 0);\n  U.byKey = (list, key) => { const o = {}; (list || []).forEach(x => { o[typeof key === 'function' ? key(x) : x[key]] = x; }); return o; };\n  U.groupBy = (list, key) => { const o = {}; (list || []).forEach(x => { const k = typeof key === 'function' ? key(x) : x[key]; (o[k] = o[k] || []).push(x); }); return o; };\n  U.clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));\n  U.uniq = (list) => list.filter((x, i) => list.indexOf(x) === i);\n  U.shuffle = (list, rand) => { const a = list.slice(), r = rand || Math.random; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };\n  // Deterministic random numbers (schedules and coin flips must come out the same every time)\n  U.seeded = (seed) => { let s = 0; String(seed).split('').forEach(c => { s = (s * 31 + c.charCodeAt(0)) >>> 0; }); s = s || 1;\n    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };\n  U.id = (prefix) => (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);\n  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\n  U.plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));\n  U.money = (n) => (n < 0 ? '−$' : '$') + Math.abs(U.round(n, 2)).toLocaleString('en-US', { minimumFractionDigits: Math.abs(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });\n  U.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };\n  U.deepGet = (o, path, dflt) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length; i++) { if (x == null) return dflt; x = x[parts[i]]; } return x == null ? dflt : x; };\n  U.deepSet = (o, path, v) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length - 1; i++) { if (x[parts[i]] == null || typeof x[parts[i]] !== 'object') x[parts[i]] = {}; x = x[parts[i]]; } x[parts[parts.length - 1]] = v; return o; };\n  // Fills in anything missing from `dflt` without touching what's there (settings saved by an older version)\n  U.defaults = (o, dflt) => {\n    if (o == null) return U.clone(dflt);\n    if (typeof dflt !== 'object' || dflt == null || Array.isArray(dflt)) return o;\n    Object.keys(dflt).forEach(k => { o[k] = (k in o) ? U.defaults(o[k], dflt[k]) : U.clone(dflt[k]); });\n    return o;\n  };\n\n  // ---- Eastern time without a time-zone library (the NFL runs on it). DST: 2nd Sunday of March to 1st Sunday of Nov.\n  const HOUR = 3600000, DAY = 24 * HOUR;\n  U.HOUR = HOUR; U.DAY = DAY; U.MIN = 60000;\n  const nthSunday = (y, month, n) => { const d = new Date(Date.UTC(y, month, 1)); const first = (7 - d.getUTCDay()) % 7; return 1 + first + (n - 1) * 7; };\n  U.etOffset = (ms) => {   // hours to add to UTC to get Eastern time (−4 in summer, −5 in winter)\n    const y = new Date(ms).getUTCFullYear();\n    const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7);      // 2 AM EST = 7 UTC\n    const end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6);      // 2 AM EDT = 6 UTC\n    return ms >= start && ms < end ? -4 : -5;\n  };\n  U.et = (ms) => {          // { y, m (1-12), d, h, min, dow (0 = Sunday) } in Eastern time\n    const t = new Date(ms + U.etOffset(ms) * HOUR);\n    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes(), dow: t.getUTCDay() };\n  };\n  U.etToMs = (y, m, d, h, min) => {   // Eastern wall-clock time → ms\n    const guess = Date.UTC(y, m - 1, d, h, min || 0) + 5 * HOUR;\n    const off = U.etOffset(guess);\n    return Date.UTC(y, m - 1, d, h, min || 0) - off * HOUR;\n  };\n  // The next time it's `dow` (0 = Sunday) at `hour` Eastern, at or after ms\n  U.nextEt = (ms, dow, hour) => {\n    const p = U.et(ms);\n    for (let i = 0; i < 8; i++) {\n      const day = new Date(Date.UTC(p.y, p.m - 1, p.d + i));\n      if (day.getUTCDay() !== dow) continue;\n      const t = U.etToMs(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, 0);\n      if (t >= ms) return t;\n    }\n    return ms + 7 * DAY;\n  };\n  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];\n  U.DOW = DOW;\n  U.when = (ms, opts) => {  // \"Sun 1:00 PM\", or with { date: true } \"Sun, Nov 29, 1:00 PM\"\n    if (!ms) return '';\n    const p = U.et(ms), h = p.h % 12 || 12, mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1];\n    const time = h + ':' + String(p.min).padStart(2, '0') + ' ' + (p.h < 12 ? 'AM' : 'PM');\n    return DOW[p.dow].slice(0, 3) + (opts && opts.date ? ', ' + mon + ' ' + p.d + ',' : '') + ' ' + time;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 3: scoring. Points = each stat × the league's points for it, the same way ESPN does it,\n * using ESPN's stat numbers (yardage buckets like \"Every 25 Passing Yards\" and the defense's points-allowed tiers\n * come from ESPN already counted, so nothing is rounded twice).\n * Partial points (each category the league turns on): a stat counted in steps counts every yard instead\n * (251 passing yards at 1 point per 25 is 10.04, not 10), a field goal is worth its distance ÷ 10 (a 45-yarder is\n * 4.5), and a defense's yards or points allowed slide evenly between the tiers instead of jumping.\n * Points scored are never rounded up: each stat's points go down to the league's decimal places (1 or 2), so the\n * points on a player card always add up to his score, and his score to the team's.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const SC = LH.scoring = {};\n  // statId → [label, group]\n  SC.STATS = {\"0\":[\"Each Pass Attempted\",\"Passing\"],\"1\":[\"Each Pass Completed\",\"Passing\"],\"2\":[\"Each Incomplete Pass\",\"Passing\"],\"3\":[\"Passing Yards\",\"Passing\"],\"4\":[\"TD Pass\",\"Passing\"],\"5\":[\"Every 5 Passing Yards\",\"Passing\"],\"6\":[\"Every 10 Passing Yards\",\"Passing\"],\"7\":[\"Every 20 Passing Yards\",\"Passing\"],\"8\":[\"Every 25 Passing Yards\",\"Passing\"],\"9\":[\"Every 50 Passing Yards\",\"Passing\"],\"10\":[\"Every 100 Passing Yards\",\"Passing\"],\"11\":[\"Every 5 Pass Completions\",\"Passing\"],\"12\":[\"Every 10 Pass Completions\",\"Passing\"],\"13\":[\"Every 5 Pass Incompletions\",\"Passing\"],\"14\":[\"Every 10 Pass Incompletions\",\"Passing\"],\"15\":[\"40+ Yard TD Pass Bonus\",\"Passing\"],\"16\":[\"50+ Yard TD Pass Bonus\",\"Passing\"],\"17\":[\"300-399 Yard Passing Game\",\"Passing\"],\"18\":[\"400+ Yard Passing Game\",\"Passing\"],\"19\":[\"2pt Passing Conversion\",\"Passing\"],\"20\":[\"Interceptions Thrown\",\"Passing\"],\"21\":[\"Passing Completion Pct\",\"Passing\"],\"22\":[\"Passing Yards per Game\",\"Passing\"],\"23\":[\"Rushing Attempts\",\"Rushing\"],\"24\":[\"Rushing Yards\",\"Rushing\"],\"25\":[\"TD Rush\",\"Rushing\"],\"26\":[\"2pt Rushing Conversion\",\"Rushing\"],\"27\":[\"Every 5 Rushing Yards\",\"Rushing\"],\"28\":[\"Every 10 Rushing Yards\",\"Rushing\"],\"29\":[\"Every 20 Rushing Yards\",\"Rushing\"],\"30\":[\"Every 25 Rushing Yards\",\"Rushing\"],\"31\":[\"Every 50 Rushing Yards\",\"Rushing\"],\"32\":[\"Every 100 Rushing Yards\",\"Rushing\"],\"33\":[\"Every 5 Rush Attempts\",\"Rushing\"],\"34\":[\"Every 10 Rush Attempts\",\"Rushing\"],\"35\":[\"40+ Yard TD Rush Bonus\",\"Rushing\"],\"36\":[\"50+ Yard TD Rush Bonus\",\"Rushing\"],\"37\":[\"100-199 Yard Rushing Game\",\"Rushing\"],\"38\":[\"200+ Yard Rushing Game\",\"Rushing\"],\"39\":[\"Rushing Yards per Attempt\",\"Rushing\"],\"40\":[\"Rushing Yards per Game\",\"Rushing\"],\"41\":[\"Receptions\",\"Receiving\"],\"42\":[\"Receiving Yards\",\"Receiving\"],\"43\":[\"TD Reception\",\"Receiving\"],\"44\":[\"2pt Receiving Conversion\",\"Receiving\"],\"45\":[\"40+ Yard TD Rec Bonus\",\"Receiving\"],\"46\":[\"50+ Yard TD Rec Bonus\",\"Receiving\"],\"47\":[\"Every 5 Receiving Yards\",\"Receiving\"],\"48\":[\"Every 10 Receiving Yards\",\"Receiving\"],\"49\":[\"Every 20 Receiving Yards\",\"Receiving\"],\"50\":[\"Every 25 Receiving Yards\",\"Receiving\"],\"51\":[\"Every 50 Receiving Yards\",\"Receiving\"],\"52\":[\"Every 100 Receiving Yards\",\"Receiving\"],\"53\":[\"Each Reception\",\"Receiving\"],\"54\":[\"Every 5 Receptions\",\"Receiving\"],\"55\":[\"Every 10 Receptions\",\"Receiving\"],\"56\":[\"100-199 Yard Receiving Game\",\"Receiving\"],\"57\":[\"200+ Yard Receiving Game\",\"Receiving\"],\"58\":[\"Receiving Target\",\"Receiving\"],\"59\":[\"Receiving Yards After Catch\",\"Receiving\"],\"60\":[\"Receiving Yards per Catch\",\"Receiving\"],\"61\":[\"Receiving Yards per Game\",\"Receiving\"],\"62\":[\"Total 2pt Conversions\",\"Other\"],\"63\":[\"Fumble Recovered for TD\",\"Other\"],\"64\":[\"Sacked\",\"Other\"],\"65\":[\"Passing Fumbles\",\"Other\"],\"66\":[\"Rushing Fumbles\",\"Other\"],\"67\":[\"Receiving Fumbles\",\"Other\"],\"68\":[\"Total Fumbles\",\"Other\"],\"69\":[\"Passing Fumbles Lost\",\"Other\"],\"70\":[\"Rushing Fumbles Lost\",\"Other\"],\"71\":[\"Receiving Fumbles Lost\",\"Other\"],\"72\":[\"Total Fumbles Lost\",\"Other\"],\"73\":[\"Total Turnovers\",\"Other\"],\"74\":[\"FG Made (50+ Yards)\",\"Kicking\"],\"75\":[\"FG Attempted (50+ Yards)\",\"Kicking\"],\"76\":[\"FG Missed (50+ Yards)\",\"Kicking\"],\"77\":[\"FG Made (40-49 Yards)\",\"Kicking\"],\"78\":[\"FG Attempted (40-49 Yards)\",\"Kicking\"],\"79\":[\"FG Missed (40-49 Yards)\",\"Kicking\"],\"80\":[\"FG Made (0-39 Yards)\",\"Kicking\"],\"81\":[\"FG Attempted (0-39 Yards)\",\"Kicking\"],\"82\":[\"FG Missed (0-39 Yards)\",\"Kicking\"],\"83\":[\"Total FG Made\",\"Kicking\"],\"84\":[\"Total FG Attempted\",\"Kicking\"],\"85\":[\"Total FG Missed\",\"Kicking\"],\"86\":[\"Each PAT Made\",\"Kicking\"],\"87\":[\"Each PAT Attempted\",\"Kicking\"],\"88\":[\"Each PAT Missed\",\"Kicking\"],\"89\":[\"0 Points Allowed\",\"Team Defense\"],\"90\":[\"1-6 Points Allowed\",\"Team Defense\"],\"91\":[\"7-13 Points Allowed\",\"Team Defense\"],\"92\":[\"14-17 Points Allowed\",\"Team Defense\"],\"93\":[\"Blocked Punt or FG Return for TD\",\"Team Defense\"],\"94\":[\"Fumble or INT Return for TD\",\"Team Defense\"],\"95\":[\"Each Interception\",\"Team Defense\"],\"96\":[\"Each Fumble Recovered\",\"Team Defense\"],\"97\":[\"Blocked Punt, PAT or FG\",\"Team Defense\"],\"98\":[\"Each Safety\",\"Team Defense\"],\"99\":[\"Each Sack\",\"Team Defense\"],\"100\":[\"1/2 Sack\",\"Team Defense\"],\"101\":[\"Kickoff Return TD\",\"Team Defense\"],\"102\":[\"Punt Return TD\",\"Team Defense\"],\"103\":[\"Interception Return TD\",\"Team Defense\"],\"104\":[\"Fumble Return TD\",\"Team Defense\"],\"105\":[\"Total Return TD\",\"Team Defense\"],\"106\":[\"Each Fumble Forced\",\"Team Defense\"],\"107\":[\"Assisted Tackles\",\"Team Defense\"],\"108\":[\"Solo Tackles\",\"Team Defense\"],\"109\":[\"Total Tackles\",\"Team Defense\"],\"110\":[\"Every 3 Total Tackles\",\"Team Defense\"],\"111\":[\"Every 5 Total Tackles\",\"Team Defense\"],\"112\":[\"Stuffs\",\"Team Defense\"],\"113\":[\"Passes Defensed\",\"Team Defense\"],\"114\":[\"Kickoff Return Yards\",\"Team Defense\"],\"115\":[\"Punt Return Yards\",\"Team Defense\"],\"116\":[\"Every 10 Kickoff Return Yards\",\"Team Defense\"],\"117\":[\"Every 25 Kickoff Return Yards\",\"Team Defense\"],\"118\":[\"Every 10 Punt Return Yards\",\"Team Defense\"],\"119\":[\"Every 25 Punt Return Yards\",\"Team Defense\"],\"120\":[\"Points Allowed\",\"Team Defense\"],\"121\":[\"18-21 Points Allowed\",\"Team Defense\"],\"122\":[\"22-27 Points Allowed\",\"Team Defense\"],\"123\":[\"28-34 Points Allowed\",\"Team Defense\"],\"124\":[\"35-45 Points Allowed\",\"Team Defense\"],\"125\":[\"46+ Points Allowed\",\"Team Defense\"],\"126\":[\"Points Allowed per Game\",\"Team Defense\"],\"127\":[\"Yards Allowed\",\"Team Defense\"],\"128\":[\"Less Than 100 Total Yards Allowed\",\"Team Defense\"],\"129\":[\"100-199 Total Yards Allowed\",\"Team Defense\"],\"130\":[\"200-299 Total Yards Allowed\",\"Team Defense\"],\"131\":[\"300-349 Total Yards Allowed\",\"Team Defense\"],\"132\":[\"350-399 Total Yards Allowed\",\"Team Defense\"],\"133\":[\"400-449 Total Yards Allowed\",\"Team Defense\"],\"134\":[\"450-499 Total Yards Allowed\",\"Team Defense\"],\"135\":[\"500-549 Total Yards Allowed\",\"Team Defense\"],\"136\":[\"550+ Total Yards Allowed\",\"Team Defense\"],\"137\":[\"Yards Allowed per Game\",\"Team Defense\"],\"138\":[\"Net Punts\",\"Punting\"],\"139\":[\"Punt Yards\",\"Punting\"],\"140\":[\"Punts Inside the 10\",\"Punting\"],\"141\":[\"Punts Inside the 20\",\"Punting\"],\"142\":[\"Blocked Punts\",\"Punting\"],\"143\":[\"Punts Returned\",\"Punting\"],\"144\":[\"Punt Return Yards\",\"Punting\"],\"145\":[\"Touchbacks\",\"Punting\"],\"146\":[\"Fair Catches\",\"Punting\"],\"147\":[\"Punt Average\",\"Punting\"],\"148\":[\"Punt Average 44.0+\",\"Punting\"],\"149\":[\"Punt Average 42.0-43.9\",\"Punting\"],\"150\":[\"Punt Average 40.0-41.9\",\"Punting\"],\"151\":[\"Punt Average 38.0-39.9\",\"Punting\"],\"152\":[\"Punt Average 36.0-37.9\",\"Punting\"],\"153\":[\"Punt Average 34.0-35.9\",\"Punting\"],\"154\":[\"Punt Average 33.9 or Less\",\"Punting\"],\"155\":[\"Team Win\",\"Head Coach\"],\"156\":[\"Team Loss\",\"Head Coach\"],\"157\":[\"Team Tie\",\"Head Coach\"],\"158\":[\"Points Scored\",\"Head Coach\"],\"159\":[\"Points Scored per Game\",\"Head Coach\"],\"160\":[\"Margin of Victory\",\"Head Coach\"],\"161\":[\"25+ Point Win Margin\",\"Head Coach\"],\"162\":[\"20-24 Point Win Margin\",\"Head Coach\"],\"163\":[\"15-19 Point Win Margin\",\"Head Coach\"],\"164\":[\"10-14 Point Win Margin\",\"Head Coach\"],\"165\":[\"5-9 Point Win Margin\",\"Head Coach\"],\"166\":[\"1-4 Point Win Margin\",\"Head Coach\"],\"167\":[\"1-4 Point Loss Margin\",\"Head Coach\"],\"168\":[\"5-9 Point Loss Margin\",\"Head Coach\"],\"169\":[\"10-14 Point Loss Margin\",\"Head Coach\"],\"170\":[\"15-19 Point Loss Margin\",\"Head Coach\"],\"171\":[\"20-24 Point Loss Margin\",\"Head Coach\"],\"172\":[\"25+ Point Loss Margin\",\"Head Coach\"],\"173\":[\"Margin of Victory per Game\",\"Head Coach\"],\"174\":[\"Winning Pct\",\"Head Coach\"],\"175\":[\"0-9 Yd TD Pass Bonus\",\"Passing\"],\"176\":[\"10-19 Yd TD Pass Bonus\",\"Passing\"],\"177\":[\"20-29 Yd TD Pass Bonus\",\"Passing\"],\"178\":[\"30-39 Yd TD Pass Bonus\",\"Passing\"],\"179\":[\"0-9 Yd TD Rush Bonus\",\"Rushing\"],\"180\":[\"10-19 Yd TD Rush Bonus\",\"Rushing\"],\"181\":[\"20-29 Yd TD Rush Bonus\",\"Rushing\"],\"182\":[\"30-39 Yd TD Rush Bonus\",\"Rushing\"],\"183\":[\"0-9 Yd TD Rec Bonus\",\"Receiving\"],\"184\":[\"10-19 Yd TD Rec Bonus\",\"Receiving\"],\"185\":[\"20-29 Yd TD Rec Bonus\",\"Receiving\"],\"186\":[\"30-39 Yd TD Rec Bonus\",\"Receiving\"],\"187\":[\"D/ST Points Allowed\",\"Team Defense\"],\"188\":[\"D/ST 0 Points Allowed\",\"Team Defense\"],\"189\":[\"D/ST 1-6 Points Allowed\",\"Team Defense\"],\"190\":[\"D/ST 7-13 Points Allowed\",\"Team Defense\"],\"191\":[\"D/ST 14-17 Points Allowed\",\"Team Defense\"],\"192\":[\"D/ST 18-21 Points Allowed\",\"Team Defense\"],\"193\":[\"D/ST 22-27 Points Allowed\",\"Team Defense\"],\"194\":[\"D/ST 28-34 Points Allowed\",\"Team Defense\"],\"195\":[\"D/ST 35-45 Points Allowed\",\"Team Defense\"],\"196\":[\"D/ST 46+ Points Allowed\",\"Team Defense\"],\"197\":[\"D/ST Points Allowed per Game\",\"Team Defense\"],\"198\":[\"FG Made (50-59 Yards)\",\"Kicking\"],\"199\":[\"FG Attempted (50-59 Yards)\",\"Kicking\"],\"200\":[\"FG Missed (50-59 Yards)\",\"Kicking\"],\"201\":[\"FG Made (60+ Yards)\",\"Kicking\"],\"202\":[\"FG Attempted (60+ Yards)\",\"Kicking\"],\"203\":[\"FG Missed (60+ Yards)\",\"Kicking\"],\"204\":[\"Offensive 2pt Return\",\"Other\"],\"205\":[\"Defensive 2pt Return\",\"Other\"],\"206\":[\"2pt Return\",\"Other\"],\"207\":[\"Offensive 1pt Safety\",\"Other\"],\"208\":[\"Defensive 1pt Safety\",\"Other\"],\"209\":[\"1pt Safety\",\"Other\"],\"210\":[\"Games Played\",\"Other\"],\"211\":[\"Passing First Down\",\"Passing\"],\"212\":[\"Rushing First Down\",\"Rushing\"],\"213\":[\"Receiving First Down\",\"Receiving\"],\"214\":[\"FG Made Yards\",\"Kicking\"],\"215\":[\"FG Missed Yards\",\"Kicking\"],\"216\":[\"FG Attempt Yards\",\"Kicking\"],\"217\":[\"Every 5 FG Made Yards\",\"Kicking\"],\"218\":[\"Every 10 FG Made Yards\",\"Kicking\"],\"219\":[\"Every 20 FG Made Yards\",\"Kicking\"],\"220\":[\"Every 25 FG Made Yards\",\"Kicking\"],\"221\":[\"Every 50 FG Made Yards\",\"Kicking\"],\"222\":[\"Every 100 FG Made Yards\",\"Kicking\"],\"223\":[\"Every 5 FG Missed Yards\",\"Kicking\"],\"224\":[\"Every 10 FG Missed Yards\",\"Kicking\"],\"225\":[\"Every 20 FG Missed Yards\",\"Kicking\"],\"226\":[\"Every 25 FG Missed Yards\",\"Kicking\"],\"227\":[\"Every 50 FG Missed Yards\",\"Kicking\"],\"228\":[\"Every 100 FG Missed Yards\",\"Kicking\"],\"229\":[\"Every 5 FG Attempt Yards\",\"Kicking\"],\"230\":[\"Every 10 FG Attempt Yards\",\"Kicking\"],\"231\":[\"Every 20 FG Attempt Yards\",\"Kicking\"],\"232\":[\"Every 25 FG Attempt Yards\",\"Kicking\"],\"233\":[\"Every 50 FG Attempt Yards\",\"Kicking\"],\"234\":[\"Every 100 FG Attempt Yards\",\"Kicking\"]};\n  SC.GROUPS = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Other', 'Punting', 'Head Coach'];\n\n  const base = {\n    3: 0.04, 4: 4, 20: -2, 19: 2,                  // passing: yards, TD, interception, 2-pt\n    24: 0.1, 25: 6, 26: 2,                         // rushing\n    42: 0.1, 43: 6, 44: 2,                         // receiving\n    72: -2, 63: 6,                                 // fumbles lost, fumble recovered for a TD\n    80: 3, 77: 4, 198: 5, 201: 5, 85: -1, 86: 1,   // kicking: FG 0-39, 40-49, 50-59, 60+, missed FG, PAT\n    99: 1, 95: 2, 96: 2, 97: 2, 98: 2,             // defense: sack, interception, fumble recovery, blocked kick, safety\n    93: 6, 101: 6, 102: 6, 103: 6, 104: 6,         // defense TDs: blocked kick return, kickoff, punt, interception, fumble\n    89: 5, 90: 4, 91: 3, 92: 1, 121: 0, 122: -1, 123: -3, 124: -5, 125: -5,               // points allowed\n    128: 5, 129: 3, 130: 2, 131: 0, 132: -1, 133: -3, 134: -5, 135: -6, 136: -7           // yards allowed\n  };\n  const strip = (o) => { const out = {}; Object.keys(o).forEach(k => { if (o[k]) out[k] = o[k]; }); return out; };\n  SC.PRESETS = {\n    standard: strip(base),\n    half: strip(Object.assign({}, base, { 53: 0.5 })),\n    ppr: strip(Object.assign({}, base, { 53: 1 }))\n  };\n\n  // ---- Partial points, by category. A stat counted in steps → [the stat it's counted from, the step]\n  SC.STEPS = { 5: [3, 5], 6: [3, 10], 7: [3, 20], 8: [3, 25], 9: [3, 50], 10: [3, 100], 11: [1, 5], 12: [1, 10], 13: [2, 5], 14: [2, 10],\n    27: [24, 5], 28: [24, 10], 29: [24, 20], 30: [24, 25], 31: [24, 50], 32: [24, 100], 33: [23, 5], 34: [23, 10],\n    47: [42, 5], 48: [42, 10], 49: [42, 20], 50: [42, 25], 51: [42, 50], 52: [42, 100], 54: [53, 5], 55: [53, 10],\n    110: [109, 3], 111: [109, 5], 116: [114, 10], 117: [114, 25], 118: [115, 10], 119: [115, 25],\n    217: [214, 5], 218: [214, 10], 219: [214, 20], 220: [214, 25], 221: [214, 50], 222: [214, 100],\n    223: [215, 5], 224: [215, 10], 225: [215, 20], 226: [215, 25], 227: [215, 50], 228: [215, 100],\n    229: [216, 5], 230: [216, 10], 231: [216, 20], 232: [216, 25], 233: [216, 50], 234: [216, 100] };\n  // Field goals made by distance (0-39, 40-49, 50+, 50-59, 60+): with partial points, FG Made Yards ÷ 10 instead\n  SC.FG_MADE = [80, 77, 74, 198, 201];\n  // A defense's tiers: [statId, lowest, highest] (null: and up), and the stat they're counted from\n  SC.TIERS = [\n    { cat: 'yardsAllowed', from: 127, tiers: [[128, 0, 99], [129, 100, 199], [130, 200, 299], [131, 300, 349], [132, 350, 399], [133, 400, 449], [134, 450, 499], [135, 500, 549], [136, 550, null]] },\n    { cat: 'pointsAllowed', from: 120, tiers: [[89, 0, 0], [90, 1, 6], [91, 7, 13], [92, 14, 17], [121, 18, 21], [122, 22, 27], [123, 28, 34], [124, 35, 45], [125, 46, null]] },\n    { cat: 'pointsAllowed', from: 187, tiers: [[188, 0, 0], [189, 1, 6], [190, 7, 13], [191, 14, 17], [192, 18, 21], [193, 22, 27], [194, 28, 34], [195, 35, 45], [196, 46, null]] }\n  ];\n  // The checkboxes, in order\n  SC.PARTIAL = [\n    { key: 'passing', label: 'Passing', yards: 3, steps: [5, 6, 7, 8, 9, 10] },\n    { key: 'rushing', label: 'Rushing', yards: 24, steps: [27, 28, 29, 30, 31, 32] },\n    { key: 'receiving', label: 'Receiving', yards: 42, steps: [47, 48, 49, 50, 51, 52] },\n    { key: 'kicking', label: 'Kicking' },\n    { key: 'yardsAllowed', label: 'Defense yards allowed' },\n    { key: 'pointsAllowed', label: 'Defense points allowed' },\n    { key: 'returns', label: 'Defense returns and tackles', steps: [116, 117, 118, 119] }\n  ];\n  const CAT = {};\n  [[5, 14, 'passing'], [27, 34, 'rushing'], [47, 55, 'receiving'], [110, 119, 'returns'], [217, 234, 'kicking']].forEach(r => { for (let k = r[0]; k <= r[1]; k++) if (SC.STEPS[k]) CAT[k] = r[2]; });\n  const TIER_CAT = {};\n  SC.TIERS.forEach(t => t.tiers.forEach(x => { TIER_CAT[x[0]] = t.cat; }));\n  const FG = U.byKey(SC.FG_MADE, x => x);\n  // Points along a defense's tiers: each tier's points count at its middle, and in between they slide evenly\n  const slide = (t, items, v) => {\n    const pts = t.tiers.map((x, i) => {\n      const prev = t.tiers[i - 1], mid = x[2] != null ? (x[1] + x[2]) / 2 : x[1] + (prev ? (prev[2] - prev[1]) / 2 : 0);\n      return [mid, Number(items[x[0]]) || 0];\n    });\n    if (v <= pts[0][0]) return pts[0][1];\n    for (let i = 1; i < pts.length; i++) if (v <= pts[i][0]) { const a = pts[i - 1], b = pts[i]; return a[1] + (b[1] - a[1]) * (v - a[0]) / (b[0] - a[0]); }\n    return pts[pts.length - 1][1];\n  };\n  // Each scoring stat's [statId, count, points] for one player's week, with partial points worked in (a stat counted in\n  // steps shows as the stat it's counted from: 251 Passing Yards, 10.04 points). A projection keeps the tiers: ESPN\n  // projects the chance of each one, and since each tier's points sit at its middle, that already is the slide's average.\n  const parts = (stats, items, partial, proj) => {\n    const P = U.clone(partial || {}), val = (k) => stats ? Number(stats[k]) || 0 : 0, out = [], row = {};\n    const add = (id, count, pts, slid) => { if (row[id]) row[id][2] += pts; else { row[id] = slid ? [id, count, pts, 1] : [id, count, pts]; out.push(row[id]); } };\n    if (proj) P.yardsAllowed = P.pointsAllowed = false;\n    Object.keys(items || {}).map(Number).sort((a, b) => a - b).forEach(k => {\n      const per = Number(items[k]) || 0;\n      if (!per) return;\n      if (SC.STEPS[k] && P[CAT[k]]) { const b = SC.STEPS[k][0]; add(b, val(b), val(b) / SC.STEPS[k][1] * per); return; }\n      if ((FG[k] && P.kicking) || (TIER_CAT[k] && P[TIER_CAT[k]])) return;   // counted below\n      add(k, val(k), val(k) * per);\n    });\n    if (P.kicking && SC.FG_MADE.some(k => Number((items || {})[k]))) add(214, val(214), val(214) / 10);\n    // only for a defense that played (ESPN marks its tier, or the yards it allowed); a shutout's 0 points allowed is real\n    SC.TIERS.forEach(t => { if (P[t.cat] && t.tiers.some(x => Number((items || {})[x[0]])) && (t.tiers.some(x => val(x[0]) > 0) || val(t.from) > 0)) add(t.from, val(t.from), slide(t, items, val(t.from)), true); });\n    return out;\n  };\n  // The league's scoring settings ({ items, partial, decimals }), or just its points per stat\n  const unpack = (sc) => sc && sc.items ? sc : { items: sc || {}, partial: null, decimals: null };\n\n  // Fantasy points from one player's stats for one week ({ statId: value }) and the league's scoring. Points scored go\n  // down to the league's decimal places, stat by stat; a projection (proj = true) keeps 2 decimals for adding up.\n  SC.points = (stats, sc, proj) => {\n    const c = unpack(sc), list = parts(stats, c.items, c.partial, proj);\n    if (proj || !c.decimals) return U.round(U.sum(list, r => r[2]), 2);\n    return U.round(U.sum(list, r => U.floorTo(r[2], c.decimals)), c.decimals);\n  };\n  // What each scoring stat was worth: [[statId, count, points], …], non-zero only, in ESPN's order (a fourth item, 1,\n  // marks a defense's points slid between tiers, where points per yard means nothing)\n  SC.breakdown = (stats, sc) => {\n    const c = unpack(sc);\n    return parts(stats, c.items, c.partial).map(r => [r[0], U.round(r[1], 2), c.decimals ? U.floorTo(r[2], c.decimals) : U.round(r[2], 2)].concat(r[3] ? [1] : [])).filter(r => r[2] !== 0);\n  };\n  // The stats a league's scoring reads (the ones it scores, plus what partial points count from)\n  SC.needs = (sc) => {\n    const items = unpack(sc).items, out = Object.keys(items).map(Number);\n    out.forEach(k => { if (SC.STEPS[k]) out.push(SC.STEPS[k][0]); });\n    if (SC.FG_MADE.some(k => items[k])) out.push(214);\n    SC.TIERS.forEach(t => { if (t.tiers.some(x => items[x[0]])) { out.push(t.from); t.tiers.forEach(x => out.push(x[0])); } });\n    return U.uniq(out);\n  };\n  // Whether points can come out with more decimal places than the league shows (so they're rounded down to them)\n  SC.rounds = (sc) => {\n    const c = unpack(sc), m = Math.pow(10, c.decimals || 2), P = c.partial || {};\n    return SC.PARTIAL.some(x => P[x.key]) || Object.keys(c.items).some(k => Math.abs(c.items[k] * m - Math.round(c.items[k] * m)) > 1e-9);\n  };\n  // The short note beside each partial-points checkbox, from the league's own scoring\n  SC.partialNote = (key, items) => {\n    const c = SC.PARTIAL.filter(x => x.key === key)[0], it = items || {};\n    if (key === 'kicking') return 'A 45-yard field goal is worth 4.5' + (it[77] && it[77] !== 4.5 ? ', not ' + it[77] : '');\n    if (key === 'yardsAllowed' || key === 'pointsAllowed') return 'Points slide between the tiers instead of jumping';\n    if (key === 'returns') return 'Every return yard and tackle counts';\n    if (c.yards && it[c.yards] && !c.steps.some(k => it[k])) return 'Already counts every yard';\n    const step = c.steps.filter(k => it[k])[0];\n    return 'Every yard counts' + (step ? ', not just every ' + SC.STEPS[step][1] : '');\n  };\n  SC.label = (id) => (SC.STATS[id] || ['Stat ' + id])[0];\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 4: logos and colors. A logo is one of:\n *   { type: 'preset', value: 'trophy' }              a built-in icon on the league's color\n *   { type: 'initials', value: 'NL', color: '#…' }   letters on a colored badge (the default for teams)\n *   { type: 'emoji', value: '🦅', color: '#…' }      an emoji on a colored badge\n *   { type: 'url', value: 'https://…' }              a link to a picture\n * The same description draws the logo in the app, the browser tab, the home-screen icon and notifications.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const B = LH.brand = {};\n\n  // Simple icons on a 64×64 grid (white on the badge color)\n  B.ICONS = {\n    trophy: '<path d=\"M20 12h24v8c0 9-5 15-12 16-7-1-12-7-12-16z\"/><path d=\"M20 15h-7c0 8 3 12 9 13M44 15h7c0 8-3 12-9 13\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3.5\" stroke-linecap=\"round\"/><path d=\"M28 36h8v8h-8zM22 46h20v6H22z\"/>',\n    football: '<ellipse cx=\"32\" cy=\"32\" rx=\"22\" ry=\"13\" transform=\"rotate(-35 32 32)\"/><path d=\"M24 40l16-16M27 31l3 3M30 28l3 3M33 25l3 3M36 34l-3-3\" stroke=\"#BADGE\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>',\n    helmet: '<path d=\"M12 36c0-14 10-23 23-23 10 0 17 6 17 15v6H38v9H20c-5 0-8-3-8-7z\"/><path d=\"M38 34h16v4H44v8h-4\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\" stroke-linejoin=\"round\"/><circle cx=\"30\" cy=\"30\" r=\"3\" fill=\"#BADGE\"/>',\n    shield: '<path d=\"M32 8l20 7v14c0 13-8 22-20 27-12-5-20-14-20-27V15z\"/>',\n    star: '<path d=\"M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16L9 25l16-2z\"/>',\n    crown: '<path d=\"M10 22l11 9 11-15 11 15 11-9-5 24H15z\"/><path d=\"M15 50h34v5H15z\"/>',\n    bolt: '<path d=\"M36 6L14 36h14l-4 22 22-30H32z\"/>',\n    flame: '<path d=\"M32 6c3 10 14 14 14 28a14 14 0 01-28 0c0-7 4-11 7-14 0 5 2 8 5 9-2-8 0-16 2-23z\"/>',\n    goalpost: '<path d=\"M18 10v20h28V10M32 30v24\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>',\n    target: '<circle cx=\"32\" cy=\"32\" r=\"22\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\"/><circle cx=\"32\" cy=\"32\" r=\"12\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\"/><circle cx=\"32\" cy=\"32\" r=\"4\"/>',\n    mountain: '<path d=\"M6 52l18-30 10 15 7-10 17 25z\"/>',\n    anchor: '<circle cx=\"32\" cy=\"14\" r=\"5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"4\"/><path d=\"M32 19v34M22 28h20M12 38c2 9 10 15 20 15s18-6 20-15\" fill=\"none\" stroke=\"#fff\" stroke-width=\"4\" stroke-linecap=\"round\"/>'\n  };\n  B.ICON_NAMES = Object.keys(B.ICONS);\n  B.EMOJI = ['🦅', '🐻', '🦁', '🐺', '🐯', '🦈', '🐍', '🐝', '🦬', '🐴', '🐶', '🐱', '🔥', '⚡', '💀', '👑', '🍀', '🚀', '🍕', '🍺', '💰', '🎯', '🏆', '🏈'];\n  B.COLORS = ['#ffb612', '#e4572e', '#c0392b', '#d81b60', '#8e44ad', '#5e35b1', '#1e88e5', '#00897b', '#2e7d32', '#7cb342', '#6d4c41', '#546e7a'];\n\n  B.rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffb612; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };\n  B.hex = (rgb) => '#' + rgb.map(x => U.clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');\n  B.mix = (a, b, t) => { const x = B.rgb(a), y = B.rgb(b); return B.hex(x.map((v, i) => v + (y[i] - v) * t)); };\n  B.luminance = (hex) => { const c = B.rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };\n  B.contrast = (a, b) => { const x = B.luminance(a), y = B.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };\n  // Hue (0-360) and how colorful a color is (0-1)\n  B.hsl = (hex) => {\n    const [r, g, b] = B.rgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;\n    if (!d) return [0, 0, l];\n    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;\n    return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];\n  };\n  // 'red' or 'green' when a league color could be mistaken for \"down\" or \"up\"\n  B.kind = (hex) => {\n    const [h, s] = B.hsl(hex);\n    if (s < 0.3) return '';\n    if (h < 22 || h >= 325) return 'red';\n    if (h >= 75 && h < 180) return 'green';\n    return '';\n  };\n  B.textOn = (bg) => B.contrast(bg, '#111111') >= B.contrast(bg, '#ffffff') ? '#111111' : '#ffffff';\n  // A version of the color that reads well as text on a dark or light page\n  B.readable = (color, pageBg) => {\n    let c = color;\n    for (let i = 0; i < 10 && B.contrast(c, pageBg) < 4.5; i++) c = B.mix(c, B.luminance(pageBg) < 0.5 ? '#ffffff' : '#000000', 0.15);\n    return c;\n  };\n\n  B.initials = (name) => {\n    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\\s+/).filter(Boolean);\n    if (!words.length) return '?';\n    return (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 3).map(w => /^\\d+$/.test(w) ? w : w[0]).join('').slice(0, 3)).toUpperCase();\n  };\n\n  // Checks a logo someone picked; throws a plain message when it can't be used\n  // An edition's own logo shapes (like a league's own letter), drawn on a 64 by 64 square\n  B.marks = () => Object.assign({}, ((root.LH_CONFIG || {}).product || {}).marks, (root.LH.PRODUCT || {}).marks);\n  B.cleanImage = (v) => {\n    if (!v || typeof v !== 'object') throw new Error('Pick a logo.');\n    const color = v.color && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : undefined;\n    if (v.type === 'preset') { if (!B.ICONS[v.value]) throw new Error('Pick one of the logos.'); return { type: 'preset', value: v.value, color }; }\n    if (v.type === 'mark') { if (!B.marks()[v.value]) throw new Error('Pick one of the logos.'); return { type: 'mark', value: v.value, color }; }\n    if (v.type === 'stored') return { type: 'stored', value: String(v.value || '').replace(/[^0-9]/g, '').slice(0, 16), color };\n    if (v.type === 'initials') { const t = String(v.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(); if (!t) throw new Error('Type 1 to 3 letters.'); return { type: 'initials', value: t, color }; }\n    if (v.type === 'emoji') { const t = String(v.value || '').trim(); if (!t || t.length > 8) throw new Error('Pick an emoji.'); return { type: 'emoji', value: t, color }; }\n    if (v.type === 'url') {\n      const u = String(v.value || '').trim();\n      if (!/^https:\\/\\/[^\\s\"'<>]+$/i.test(u) || u.length > 600) throw new Error('Paste a link that starts with https:// (right-click a picture online and choose \"Copy image address\").');\n      return { type: 'url', value: u };\n    }\n    throw new Error('Pick a logo.');\n  };\n\n  // The logo as an SVG picture (not for 'url' logos, which are just the link)\n  B.svg = (logo, fallbackColor, size) => {\n    const lg = logo || { type: 'preset', value: 'trophy' };\n    const bg = lg.color || fallbackColor || '#ffb612', fg = B.textOn(bg);\n    const s = size || 64;\n    let inner;\n    if (lg.type === 'initials') {\n      const t = U.esc(lg.value || '?'), fs = t.length >= 3 ? 22 : t.length === 2 ? 28 : 34;\n      inner = '<text x=\"32\" y=\"33\" text-anchor=\"middle\" dominant-baseline=\"central\" font-family=\"Archivo,Arial,Helvetica,sans-serif\" font-weight=\"800\" font-size=\"' + fs + '\" fill=\"' + fg + '\">' + t + '</text>';\n    } else if (lg.type === 'emoji') {\n      inner = '<text x=\"32\" y=\"35\" text-anchor=\"middle\" dominant-baseline=\"central\" font-size=\"36\">' + U.esc(lg.value) + '</text>';\n    } else if (lg.type === 'mark' && B.marks()[lg.value]) {\n      inner = '<g fill=\"' + fg + '\" stroke=\"none\">' + B.marks()[lg.value] + '</g>';\n    } else {\n      inner = '<g fill=\"' + fg + '\" stroke=\"none\">' + (B.ICONS[lg.value] || B.ICONS.trophy).replace(/#fff/g, fg).replace(/#BADGE/g, bg) + '</g>';\n    }\n    return '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"' + s + '\" height=\"' + s + '\"><rect width=\"64\" height=\"64\" rx=\"14\" fill=\"' + bg + '\"/>' + inner + '</svg>';\n  };\n  B.dataUrl = (logo, fallbackColor) => logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(B.svg(logo && logo.type === 'stored' ? null : logo, fallbackColor));\n  B.teamLogo = (team, leagueColor) => team && team.logo ? team.logo : { type: 'initials', value: B.initials(team && team.name), color: leagueColor };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 2: every league setting in one place.\n * The commissioner screens are drawn from SECTIONS (labels and help in plain words), the engine reads the same\n * settings, and the rules page is written from them, so the three never disagree. Nothing about any one league\n * is hard-coded: a league is just a set of values, and PRESETS are starting points (Standard, PPR, Half PPR, Superflex, Best Ball).\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const S = LH.settings = {};\n\n  // Positions (ESPN's ids, since that's where the player data comes from)\n  S.POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];\n  S.POS_ESPN = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DST' };\n  S.POS_NAME = { QB: 'Quarterback', RB: 'Running Back', WR: 'Wide Receiver', TE: 'Tight End', K: 'Kicker', DST: 'Team Defense' };\n  // Lineup spots: who can play there. `espn` is ESPN's lineupSlotId (used when importing a league from ESPN).\n  S.SLOTS = [\n    { key: 'QB', espn: 0, label: 'QB', fits: ['QB'] },\n    { key: 'RB', espn: 2, label: 'RB', fits: ['RB'] },\n    { key: 'RBWR', espn: 3, label: 'RB/WR', fits: ['RB', 'WR'] },\n    { key: 'WR', espn: 4, label: 'WR', fits: ['WR'] },\n    { key: 'WRTE', espn: 5, label: 'WR/TE', fits: ['WR', 'TE'] },\n    { key: 'TE', espn: 6, label: 'TE', fits: ['TE'] },\n    { key: 'FLEX', espn: 23, label: 'FLEX', fits: ['RB', 'WR', 'TE'] },\n    { key: 'OP', espn: 7, label: 'OP', fits: ['QB', 'RB', 'WR', 'TE'] },\n    { key: 'DST', espn: 16, label: 'D/ST', fits: ['DST'] },\n    { key: 'K', espn: 17, label: 'K', fits: ['K'] },\n    { key: 'BN', espn: 20, label: 'Bench', bench: true },\n    { key: 'IR', espn: 21, label: 'IR', ir: true }\n  ];\n  S.SLOT = U.byKey(S.SLOTS, 'key');\n  S.SLOT_BY_ESPN = U.byKey(S.SLOTS, 'espn');\n\n  // ---- Every setting. type: text | longtext | number | money | toggle | choice | color | image | slots | scoring |\n  // payouts | fees | partial | dayhour. `when` shows a field only when another setting has a value (\"waivers.type=faab\").\n  const DOW_OPTS = U.DOW.map((d, i) => [i, d]);\n  const HOURS = Array.from({ length: 24 }, (_, h) => [h, (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM')]);\n  S.SECTIONS = [\n    { id: 'league', title: 'League', help: 'Name, season, and when each week starts', fields: [\n      { key: 'league.name', label: 'League name', type: 'text', max: 40, dflt: 'My League' },\n      { key: 'league.mode', label: 'Where your league plays', type: 'choice', dflt: 'standalone', options: [\n        ['standalone', 'Right here', 'The draft, lineups, waivers, trades, and scoring all happen in this app. NFL stats come from ESPN, but nobody needs an ESPN account.'],\n        ['espn', 'On ESPN, with this app alongside', 'Your league keeps playing on ESPN. You run this app and share its link: everyone sees scores, standings, and extras like money and history, with no sign-in. Only you sign in here.']] },\n      { key: 'league.season', label: 'Season', type: 'number', min: 2020, max: 2100, dflt: new Date().getFullYear() },\n      { key: 'league.rolloverDay', label: 'New week starts on', type: 'choice', options: DOW_OPTS, dflt: 2, help: 'After the last game of the week. Waivers and lineups move to the next week then.' },\n      { key: 'league.rolloverHour', label: 'At', type: 'choice', options: HOURS, dflt: 3 },\n      { key: 'league.champLabel', label: 'The title game is called', type: 'text', max: 24, dflt: 'Championship', help: 'Shown in League History, like “Super Bowl” or “Championship.”' },\n      { key: 'league.founded', label: 'Year the league started', type: 'number', min: 0, max: 2100, dflt: 0, help: 'For League History. Leave 0 if you’d rather not say.' },\n      { key: 'league.public', label: 'Public page', type: 'toggle', dflt: true, when: 'league.mode=standalone',\n        help: 'Anyone with the link can see scores, standings, and the league’s pages without signing in. Managers sign in to see their team and make moves. Off: everyone has to sign in to see anything.' }\n    ]},\n    { id: 'look', title: 'Look & Branding', help: 'Logo, colors, and how names and scores show', fields: [\n      { key: 'brand.logo', label: 'League logo', type: 'image', dflt: { type: 'preset', value: 'trophy' }, help: 'It shows in the app, on the browser tab, on the home screen, and in notifications. Square pictures look best.' },\n      { key: 'brand.appName', label: 'Short name', type: 'text', max: 14, dflt: '', help: 'Used under the icon on phones, and at the top of the app when the full name doesn’t fit. Leave it blank to use the league name.' },\n      { key: 'brand.color', label: 'Main color', type: 'color', dflt: '#ffb612' },\n      { key: 'brand.theme', label: 'Light or dark', type: 'choice', dflt: 'auto', options: [['auto', 'Match the phone or computer'], ['dark', 'Always dark'], ['light', 'Always light']], help: 'Each person can change this for themselves.' },\n      { key: 'brand.textSize', label: 'Text size', type: 'choice', dflt: 'normal', options: [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']], help: 'The starting size. Each person can change this for themselves.' },\n      { key: 'display.dstLabel', label: 'Team defense is called', type: 'choice', dflt: 'D/ST', options: [['D/ST', 'D/ST'], ['DEF', 'DEF']] },\n      { key: 'display.managerNames', label: 'Show managers as', type: 'choice', dflt: 'short', options: [['full', 'Full names'], ['short', 'First name and last initial'], ['hidden', 'Team names only']] },\n      { key: 'display.publicNames', label: 'Show managers’ names to people not signed in', type: 'toggle', dflt: true, help: 'Off: anyone not signed in sees team names only.' },\n      { key: 'display.winProb', label: 'Show win probability', type: 'toggle', dflt: true },\n      { key: 'display.holdLastWeek', label: 'Keep showing last week until', type: 'toggle', dflt: false, help: 'After the week ends, This Week keeps showing the finished week for a while so everyone can see the results.' },\n      { key: 'display.holdDay', label: 'Day', type: 'choice', options: DOW_OPTS, dflt: 2, when: 'display.holdLastWeek=true' },\n      { key: 'display.holdHour', label: 'Time', type: 'choice', options: HOURS, dflt: 17, when: 'display.holdLastWeek=true' }\n    ]},\n    { id: 'roster', title: 'Rosters & Lineups', help: 'Lineup spots, position limits, IR, and locks', fields: [\n      { key: 'roster.slots', label: 'Lineup spots', type: 'slots', dflt: { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 0, DST: 1, K: 1, BN: 7, IR: 1 },\n        help: 'FLEX takes an RB, WR, or TE. OP (sometimes called Superflex) takes a QB, RB, WR, or TE.' },\n      { key: 'roster.limits', label: 'Most players allowed at each position', type: 'limits', dflt: { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DST: 0 }, help: '0 means no limit.' },\n      { key: 'roster.irWho', label: 'Who can go on IR', type: 'choice', dflt: 'out', options: [['out', 'Players marked Out, IR, or Suspended'], ['ir', 'Only players on IR']] },\n      { key: 'lineup.lock', label: 'When players lock', type: 'choice', dflt: 'player', options: [\n        ['player', 'Each player locks when their own game starts'], ['week', 'Everyone locks when the week’s first game starts']] },\n      { key: 'lineup.autoAllowed', label: 'Let managers turn on automatic lineups', type: 'toggle', dflt: true, help: 'The app sets their best lineup by projection before each game, skipping players who are out or on a bye.' },\n      { key: 'lineup.bestBall', label: 'Bench counts (best possible lineup)', type: 'choice', dflt: 'off', options: [\n        ['off', 'Never: the lineup you set is what counts'], ['playoffs', 'In the playoffs'], ['all', 'All season']],\n        help: 'In those weeks lineups set themselves: during the week by projection, and at the end the best possible lineup counts, so a bench player who outscores a starter at a spot they can fill takes that spot.' }\n    ]},\n    { id: 'scoring', title: 'Scoring', help: 'Points for each stat', fields: [\n      { key: 'scoring.preset', label: 'Scoring', type: 'choice', dflt: 'standard', options: [\n        ['standard', 'Standard', 'No points for catches.'], ['half', 'Half PPR', 'Half a point per catch.'], ['ppr', 'PPR', 'A point per catch.'], ['custom', 'Custom', 'Set every number yourself.']] },\n      { key: 'scoring.items', label: 'Points for each stat', type: 'scoring', dflt: null, help: 'Every stat ESPN tracks. Leave a stat at 0 to ignore it.' },\n      { key: 'scoring.partial', label: 'Partial points', type: 'partial', dflt: { passing: false, rushing: false, receiving: false, kicking: false, yardsAllowed: false, pointsAllowed: false, returns: false },\n        help: 'For stats scored in steps, like every 25 yards' },\n      { key: 'scoring.decimals', label: 'Decimal places', type: 'choice', dflt: 1, options: [[1, 'One (like 12.3)'], [2, 'Two (like 12.34)']],\n        help: 'Points scored are never rounded up. Projections round to the nearest.' }\n    ]},\n    { id: 'schedule', title: 'Schedule & Playoffs', help: 'Regular season, playoffs, and tiebreakers', fields: [\n      { key: 'schedule.regularWeeks', label: 'Regular season weeks', type: 'number', min: 1, max: 17, dflt: 14 },\n      { key: 'schedule.startWeek', label: 'First week (NFL week)', type: 'number', min: 1, max: 17, dflt: 1 },\n      { key: 'schedule.type', label: 'Matchups', type: 'choice', dflt: 'random', options: [['random', 'Everyone plays everyone, in a random order'], ['division', 'Play your division twice']] },\n      { key: 'schedule.median', label: 'Extra game against the league median', type: 'toggle', dflt: false, help: 'Each week you also get a win if you beat half the league’s scores.' },\n      { key: 'schedule.tiebreak', label: 'Standings ties are broken by', type: 'choice', dflt: 'points', options: [['points', 'Total points'], ['h2h', 'Head-to-head record, then total points'], ['division', 'Division record, then total points']] },\n      { key: 'playoffs.teams', label: 'Playoff teams', type: 'number', min: 2, max: 16, dflt: 6 },\n      { key: 'playoffs.weeksPerRound', label: 'Weeks per playoff round', type: 'choice', dflt: 1, options: [[1, 'One'], [2, 'Two (scores add up)']] },\n      { key: 'playoffs.byes', label: 'Top seeds get a bye', type: 'toggle', dflt: true, help: 'Only matters when the number of playoff teams isn’t 2, 4, 8, or 16.' },\n      { key: 'playoffs.reseed', label: 'Re-seed after each round', type: 'toggle', dflt: false, help: 'The best remaining seed always plays the worst.' },\n      { key: 'playoffs.divisionWinners', label: 'Division winners get the top seeds', type: 'toggle', dflt: false },\n      { key: 'playoffs.byDivision', label: 'Playoffs by division', type: 'toggle', dflt: false,\n        help: 'The playoff teams split evenly among the divisions: the top teams in each division make it, each division has its own bracket, and the division champions meet for the title. Works with any number of divisions.' },\n      { key: 'playoffs.thirdPlace', label: 'Third-place game', type: 'toggle', dflt: true },\n      { key: 'playoffs.consolation', label: 'Teams out of the playoffs still get a matchup', type: 'toggle', dflt: true, help: 'Just for fun. Points still count toward total points either way.' },\n      { key: 'playoffs.tie', label: 'A tied playoff game goes to', type: 'choice', dflt: 'seed', options: [['seed', 'The higher seed'], ['bench', 'The team with more bench points']] }\n    ]},\n    { id: 'waivers', title: 'Waivers & Free Agents', help: 'Waiver order, bidding, and pickup limits', fields: [\n      { key: 'waivers.type', label: 'Who gets a player when two teams want them', type: 'choice', dflt: 'rolling', options: [\n        ['rolling', 'Waiver order', 'Starts in reverse draft order. Whoever gets a player moves to the back of the line.'],\n        ['reverse', 'Reverse standings each week', 'Each week the order resets to the reverse of the standings. Whoever gets a player moves to the back for the rest of the week.'],\n        ['reverseTotal', 'Reverse total points each week', 'Each week the order resets so the team with the fewest total points goes first. Whoever gets a player moves to the back for the rest of the week.'],\n        ['faab', 'Blind bidding (FAAB)', 'Each team has a budget for the season. The highest bid wins.']] },\n      { key: 'waivers.budget', label: 'Bidding budget for the season', type: 'money', dflt: 100, when: 'waivers.type=faab' },\n      { key: 'waivers.zeroBids', label: 'Allow $0 bids', type: 'toggle', dflt: true, when: 'waivers.type=faab' },\n      { key: 'waivers.days', label: 'Days a dropped player stays on waivers', type: 'number', min: 0, max: 7, dflt: 1,\n        help: 'Also how long every player nobody has stays on waivers after each week ends. 1 day (ESPN’s default): players clear at Wednesday’s waiver run; 2 days: Thursday’s. 0: no waivers.' },\n      { key: 'waivers.hour', label: 'Waivers are processed at', type: 'choice', options: HOURS, dflt: 3, help: 'Eastern time.' },\n      { key: 'waivers.gameLock', label: 'Free agents go on waivers once their game starts', type: 'toggle', dflt: true, help: 'So nobody can pick up a player after they’ve already scored. They stay on waivers until the first waiver run a waiver period after the week ends (Wednesday with the usual settings).' },\n      { key: 'waivers.byeSwap', label: 'Kicker and defense bye-week swap', type: 'toggle', dflt: false,\n        help: 'Once a season each, a team whose kicker or defense is on a bye picks up a stand-in for free. Its own player is held for it (nobody else can take them) and comes back automatically with the first waivers after that week (Wednesday’s run with the usual settings), ahead of the claims. It doesn’t count as a pickup, costs nothing, and doesn’t change the waiver order.' },\n      { key: 'waivers.byeDrop', label: 'Bye-week drop protection for K and D/ST', type: 'toggle', dflt: false,\n        help: 'If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.' },\n      { key: 'waivers.addsPerWeek', label: 'Most pickups per week', type: 'number', min: 0, max: 50, dflt: 0, help: '0 means no limit.' },\n      { key: 'waivers.addsPerSeason', label: 'Most pickups per season', type: 'number', min: 0, max: 200, dflt: 0, help: '0 means no limit.' }\n    ]},\n    { id: 'trades', title: 'Trades', help: 'Approvals, vetoes, and the deadline', fields: [\n      { key: 'trades.allowed', label: 'Allow trades', type: 'toggle', dflt: true },\n      { key: 'trades.review', label: 'After a trade is accepted', type: 'choice', dflt: 'none', when: 'trades.allowed=true', options: [\n        ['none', 'It goes through right away'], ['commish', 'The commissioner approves it'], ['vote', 'The league can vote to veto it']] },\n      { key: 'trades.reviewHours', label: 'Hours to vote', type: 'number', min: 1, max: 96, dflt: 24, when: 'trades.review=vote' },\n      { key: 'trades.vetoVotes', label: 'Votes needed to veto', type: 'number', min: 1, max: 15, dflt: 4, when: 'trades.review=vote' },\n      { key: 'trades.deadlineWeek', label: 'Trade deadline (last week trades are allowed)', type: 'number', min: 0, max: 17, dflt: 0, help: '0 means no deadline.', when: 'trades.allowed=true' }\n    ]},\n    { id: 'draft', title: 'Draft & Keepers', help: 'Draft type, order, clock, and keepers', fields: [\n      { key: 'draft.type', label: 'Draft type', type: 'choice', dflt: 'snake', options: [\n        ['snake', 'Snake', 'The order flips every round.'], ['linear', 'Same order every round'],\n        ['3rr', 'Snake with a third-round flip', 'Like snake, but round 3 goes in the same order as round 2.'], ['auction', 'Auction', 'Everyone bids on players with a budget.']] },\n      { key: 'draft.when', label: 'Draft date and time', type: 'datetime', dflt: null },\n      { key: 'draft.style', label: 'How you draft', type: 'choice', dflt: 'live', options: [\n        ['live', 'Live in the app', 'Everyone picks from their phone or computer.'], ['offline', 'In person', 'The commissioner types in each pick.']] },\n      { key: 'draft.clock', label: 'Seconds per pick', type: 'number', min: 0, max: 600, dflt: 90, help: '0 means no clock. When the clock runs out, the app picks the best available player.' },\n      { key: 'draft.budget', label: 'Auction budget', type: 'money', dflt: 200, when: 'draft.type=auction' },\n      { key: 'draft.order', label: 'Draft order', type: 'choice', dflt: 'random', options: [['random', 'Random'], ['manual', 'Set by the commissioner'],\n        ['reverseStandings', 'Reverse of last season’s standings'], ['reverseTotal', 'Reverse of last season’s total points']] },\n      { key: 'keepers.max', label: 'Keepers per team', type: 'number', min: 0, max: 10, dflt: 0, help: '0 means no keepers.' },\n      { key: 'keepers.cost', label: 'A keeper uses the team’s pick in', type: 'choice', dflt: 'round', when: 'keepers.max>0', options: [\n        ['round', 'The round they were drafted in last year'], ['earlier', 'One round earlier than last year'], ['first', 'The first round'], ['last', 'The last round'],\n        ['fixed', 'One set round for every keeper'], ['none', 'No pick: keepers are extra']] },\n      { key: 'keepers.round', label: 'Keeper round', type: 'number', min: 1, max: 30, dflt: 8, when: 'keepers.max>0&keepers.cost=fixed' },\n      { key: 'draft.keeperSnake', label: 'The keeper round in the snake', type: 'choice', dflt: 'skip', when: 'keepers.max>0&keepers.cost=fixed', options: [\n        ['skip', 'Skipped: the snake picks up after it', 'So the team that picks last before it doesn’t pick last again after it.'], ['snake', 'Snakes like any other round']] },\n      { key: 'keepers.undraftedRound', label: 'Undrafted keepers count as round', type: 'number', min: 1, max: 30, dflt: 10, when: 'keepers.max>0&keepers.cost=round|earlier' },\n      { key: 'keepers.noRepeat', label: 'A team can’t keep the same player two years in a row', type: 'toggle', dflt: false, when: 'keepers.max>0', help: 'Another team can still keep them (as if they went in round 1).' }\n    ]},\n    { id: 'money', title: 'Money', help: 'Fees, prizes, and payment options', fields: [\n      { key: 'money.enabled', label: 'Track money', type: 'toggle', dflt: false },\n      { key: 'money.entry', label: 'Entry fee', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.keeperFees', label: 'Keeper fee by last year’s round', type: 'fees', dflt: [], when: 'money.enabled=true', help: 'Round 1 first. A player kept last year counts as round 1.' },\n      { key: 'money.freeMoves', label: 'Free pickups per team', type: 'number', min: 0, max: 100, dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.moveFee', label: 'Fee per pickup after that', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.showFees', label: 'Show each pickup’s fee on Activity', type: 'toggle', dflt: false, when: 'money.enabled=true', help: 'In parentheses after the team’s name.' },\n      { key: 'money.tradeFee', label: 'Fee per trade (each team)', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.weeklyPrize', label: 'Weekly high score prize', type: 'money', dflt: 0, when: 'money.enabled=true', help: 'Ties split it.' },\n      { key: 'money.feesTo', label: 'Keeper, pickup, and trade fees go to', type: 'choice', dflt: 'pot', when: 'money.enabled=true', options: [\n        ['pot', 'The prize pot', 'Split by the prize percentages below.'], ['winners', 'The two winners', 'Half to the champion and half to the total points winner.']] },\n      { key: 'money.payouts', label: 'Prizes', type: 'payouts', dflt: { champion: [60, 30, 10], points: [] }, when: 'money.enabled=true',\n        help: 'Percent of what’s left after weekly prizes.' },\n      { key: 'money.rounding', label: 'Cents in prizes', type: 'choice', dflt: 'cents', when: 'money.enabled=true', options: [\n        ['cents', 'Keep the cents', 'Prizes are exact, like $517.50.'],\n        ['down', 'Whole dollars, extra to the commissioner', 'Each prize rounds down, and what’s left stays with you.'],\n        ['carry', 'Whole dollars, extra to next season', 'Each prize rounds down, and what’s left goes into next season’s pot.'],\n        ['nearest', 'Whole dollars, rounded evenly', 'Prizes round up or down and still add up to the pot. Anything under a dollar stays with you.']],\n        help: 'For weekly prizes (including ties) and place prizes.' },\n      { key: 'money.payOptions', label: 'Payment options', type: 'toggle', dflt: false, when: 'money.enabled=true',\n        help: 'Where managers send money, and how each one wants to be paid. Only people signed in see them.' }\n    ]},\n    { id: 'notify', title: 'Notifications', help: 'Emails and phone notifications', fields: [\n      { key: 'notify.email', label: 'Send emails', type: 'toggle', dflt: true, help: 'Each person picks which emails they want. Google allows about 100 emails a day.' },\n      { key: 'notify.emailTest', label: 'Test mode: send every email to the commissioner instead', type: 'toggle', dflt: false, when: 'notify.email=true' },\n      { key: 'notify.push', label: 'Offer phone notifications (ntfy app)', type: 'toggle', dflt: true, help: 'Free. Each person turns them on in their settings.' },\n      { key: 'notify.ntfyServer', label: 'ntfy server', type: 'text', dflt: 'https://ntfy.sh', when: 'notify.push=true', advanced: true }\n    ]},\n    { id: 'rules', title: 'House Rules', help: 'Your own rules, first on the League Rules page', fields: [\n      { key: 'rules.notes', label: 'House rules', type: 'longtext', dflt: '', help: 'Optional. One rule per line: each is a bullet on its own House Rules tab. Everything else on League Rules comes from your settings.' }\n    ]}\n  ];\n  S.FIELDS = [];\n  S.SECTIONS.forEach(sec => sec.fields.forEach(f => { f.section = sec.id; S.FIELDS.push(f); }));\n  S.FIELD = U.byKey(S.FIELDS, 'key');\n\n  // Settings that aren't on the commissioner screens (filled in by the app)\n  const HIDDEN = {\n    data: { source: 'espn', espnLeagueId: '', mirror: false },\n    schedule: { weeks: null },           // { \"1\": [[\"t1\",\"t2\"], …], … } once made\n    playoffs: { startWeek: null },       // worked out from regular season weeks unless set\n    version: 1\n  };\n\n  S.defaults = () => {\n    const out = U.clone(HIDDEN);\n    S.FIELDS.forEach(f => U.deepSet(out, f.key, U.clone(f.dflt)));\n    out.scoring.items = U.clone(LH.scoring.PRESETS.standard);\n    return out;\n  };\n\n  // A league's settings, with anything missing filled in (settings saved by an older version keep working)\n  // Settings that are a whole list or table (the scoring table, the lineup spots, a logo…) are kept exactly as saved:\n  // filling them in from the defaults would add stats a league chose not to score\n  const WHOLE = { scoring: 1, slots: 1, limits: 1, payouts: 1, fees: 1, image: 1 };\n  S.normalize = (s) => {\n    const out = U.defaults(U.clone(s || {}), S.defaults());\n    if (s) Object.keys(S.FIELD).forEach(k => { const f = S.FIELD[k]; if (WHOLE[f.type]) { const v = U.deepGet(s, k); if (v != null) U.deepSet(out, k, U.clone(v)); } });\n    if (out.scoring.preset !== 'custom' && LH.scoring.PRESETS[out.scoring.preset]) out.scoring.items = U.clone(LH.scoring.PRESETS[out.scoring.preset]);\n    if (!out.playoffs.startWeek) out.playoffs.startWeek = out.schedule.startWeek + out.schedule.regularWeeks;\n    return out;\n  };\n\n  // Teams in each division's bracket, and how many divisions, when the playoffs go by division (divCount: the app\n  // fills it in from the league's divisions); otherwise null\n  S.divPlayoffs = (s) => {\n    const d = s.playoffs.byDivision ? Number(s.playoffs.divCount) || 0 : 0;\n    return d > 1 ? { divs: d, per: Math.max(1, Math.floor(s.playoffs.teams / d)) } : null;\n  };\n  // How many bracket spots there are (byes fill the rest)\n  S.bracketSize = (s) => {\n    const p2 = (n) => Math.pow(2, Math.ceil(Math.log2(Math.max(1, n)))), dp = S.divPlayoffs(s);\n    return dp ? p2(dp.per) * p2(dp.divs) : p2(Math.max(2, s.playoffs.teams));\n  };\n  S.playoffWeeks = (s) => {\n    const rounds = Math.round(Math.log2(S.bracketSize(s)));\n    const out = [];\n    for (let i = 0; i < rounds * s.playoffs.weeksPerRound; i++) out.push(s.playoffs.startWeek + i);\n    return out;\n  };\n  S.lastWeek = (s) => { const w = S.playoffWeeks(s); return w[w.length - 1]; };\n  S.isPlayoffWeek = (s, week) => week >= s.playoffs.startWeek && week <= S.lastWeek(s);\n  S.bestBallWeek = (s, week) => s.lineup.bestBall === 'all' || (s.lineup.bestBall === 'playoffs' && S.isPlayoffWeek(s, week));\n  S.starterSlots = (s) => { const out = []; S.SLOTS.forEach(sl => { if (sl.bench || sl.ir) return; for (let i = 0; i < (s.roster.slots[sl.key] || 0); i++) out.push(sl.key); }); return out; };\n  S.rosterSize = (s) => S.starterSlots(s).length + (s.roster.slots.BN || 0);   // IR spots are extra\n  S.slotLabel = (s, key) => key === 'DST' ? s.display.dstLabel : S.SLOT[key].label;\n  S.posLabel = (s, pos) => pos === 'DST' ? s.display.dstLabel : pos;\n\n  // Whether a field is showing, given the other settings (\"waivers.type=faab\", \"keepers.max>0\")\n  // A field's \"when\": one or more conditions joined by \"&\", each \"key>number\", \"key=value\", or \"key=a|b\" (one of them)\n  S.visible = (s, f) => !f.when || f.when.split('&').every(w => {\n    const m = /^([\\w.]+)(=|>)(.*)$/.exec(w.trim());\n    if (!m) return true;\n    const v = U.deepGet(s, m[1]);\n    return m[2] === '>' ? Number(v) > Number(m[3]) : m[3].split('|').indexOf(String(v)) >= 0;\n  });\n\n  // Checks and cleans one change from the commissioner screens; returns the value to save or throws a plain message\n  S.clean = (f, v) => {\n    switch (f.type) {\n      case 'text': case 'longtext': { const t = String(v == null ? '' : v).trim(); if (f.max && t.length > f.max) throw new Error(f.label + ' can be at most ' + f.max + ' characters.'); if (f.key === 'league.name' && !t) throw new Error('The league needs a name.'); return t; }\n      case 'number': case 'money': { const n = Number(v); if (!isFinite(n)) throw new Error(f.label + ' needs a number.'); if (f.min != null && n < f.min) throw new Error(f.label + ' can’t be less than ' + f.min + '.'); if (f.max != null && n > f.max) throw new Error(f.label + ' can’t be more than ' + f.max + '.'); return f.type === 'money' ? U.round(n, 2) : n; }\n      case 'toggle': return v === true || v === 'true';\n      case 'choice': { const hit = f.options.filter(o => String(o[0]) === String(v))[0]; if (!hit) throw new Error('Pick one of the choices for ' + f.label + '.'); return hit[0]; }\n      case 'color': if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error('Colors look like #ffb612.'); return String(v).toLowerCase();\n      case 'image': return LH.brand.cleanImage(v);\n      case 'datetime': return v ? Number(v) || null : null;\n      case 'slots': { const out = {}; S.SLOTS.forEach(sl => { const n = Math.floor(Number((v || {})[sl.key]) || 0); if (n < 0 || n > 10) throw new Error('Each lineup spot can have 0 to 10.'); out[sl.key] = n; });\n        if (!S.SLOTS.some(sl => !sl.bench && !sl.ir && out[sl.key] > 0)) throw new Error('A lineup needs at least one spot.'); return out; }\n      case 'limits': { const out = {}; S.POSITIONS.forEach(p => { out[p] = Math.max(0, Math.floor(Number((v || {})[p]) || 0)); }); return out; }\n      case 'scoring': { const out = {}; Object.keys(v || {}).forEach(k => { const n = Number(v[k]); if (isFinite(n) && n !== 0 && LH.scoring.STATS[k]) out[k] = U.round(n, 4); }); return out; }\n      case 'fees': return (Array.isArray(v) ? v : []).map(x => Math.max(0, U.round(Number(x) || 0, 2))).slice(0, 30);\n      case 'partial': { const out = {}; LH.scoring.PARTIAL.forEach(c => { out[c.key] = !!(v && (v[c.key] === true || v[c.key] === 'true')); }); return out; }\n      case 'payouts': { const clean = (a) => (Array.isArray(a) ? a : []).map(x => Math.max(0, Number(x) || 0)).slice(0, 10);\n        const out = { champion: clean(v && v.champion), points: clean(v && v.points) };\n        const total = U.sum(out.champion) + U.sum(out.points); if (total && Math.abs(total - 100) > 0.01) throw new Error('Prizes need to add up to 100% (they add up to ' + U.round(total, 2) + '%).'); return out; }\n    }\n    return v;\n  };\n\n  // Applies a batch of changes { \"waivers.type\": \"faab\", … } and returns the new settings (or throws a plain message)\n  S.apply = (s, changes) => {\n    const out = S.normalize(s);\n    Object.keys(changes || {}).forEach(k => {\n      const f = S.FIELD[k];\n      if (!f) throw new Error('Unknown setting: ' + k);\n      U.deepSet(out, k, S.clean(f, changes[k]));\n      if (k === 'scoring.items') out.scoring.preset = 'custom';\n    });\n    return S.normalize(out);\n  };\n\n  // ---- Presets: starting points the commissioner can pick, then change anything\n  S.PRESETS = {\n    standard: { label: 'Standard ESPN-style league', values: {} },\n    ppr: { label: 'PPR league', values: { 'scoring.preset': 'ppr' } },\n    half: { label: 'Half PPR league', values: { 'scoring.preset': 'half' } },\n    superflex: { label: 'Superflex league', values: { 'scoring.preset': 'ppr', 'roster.slots': { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 1, DST: 1, K: 1, BN: 7, IR: 1 } } },\n    bestball: { label: 'Best ball (lineups set themselves all season)', values: { 'lineup.bestBall': 'all', 'scoring.preset': 'half' } }\n  };\n  S.fromPreset = (name, extra) => {\n    const p = S.PRESETS[name] || S.PRESETS.standard;\n    return S.apply(S.defaults(), Object.assign({}, p.values, extra || {}));\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 5: lineups. Who fits each spot, checking a lineup someone sets, players locking when their\n * game starts, the best lineup for a set of numbers (used for automatic lineups and for \"bench counts\" weeks).\n *\n * A roster is a list of { id, slot } (slot is a key from LH.settings.SLOTS: 'QB', 'FLEX', 'BN', 'IR', …).\n * `info(id)` gives a player's { pos, inj, tm } and `locked(id)` says whether his game has started.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const L = LH.lineup = {};\n\n  L.fits = (pos, slotKey) => { const sl = S.SLOT[slotKey]; return !!sl && (sl.bench || sl.ir || (sl.fits || []).indexOf(pos) > -1); };\n  L.irOk = (s, inj) => s.roster.irWho === 'ir' ? inj === 'IR' : ['O', 'IR', 'SSPD'].indexOf(inj) > -1;\n  L.isStarter = (slotKey) => !!S.SLOT[slotKey] && !S.SLOT[slotKey].bench && !S.SLOT[slotKey].ir;\n\n  // Checks a lineup change. `next` is the whole roster with new slots. Throws a plain-language message.\n  // why(id), when given, says why a player can't move: 'over' (his game is over), 'week' (lineups locked for the week)\n  L.check = (s, prev, next, info, locked, why) => {\n    const prevSlot = U.byKey(prev, 'id');\n    const counts = {};\n    if (prev.length !== next.length || next.some(e => !prevSlot[e.id])) throw new Error('Your roster changed. Refresh and try again.');\n    next.forEach(e => {\n      const p = info(e.id) || {}, sl = S.SLOT[e.slot], was = prevSlot[e.id].slot;\n      if (!sl) throw new Error('That isn’t a lineup spot.');\n      if (e.slot !== was && locked(e.id)) {\n        const nm = p.n || 'That player', w = why ? why(e.id) : '';\n        throw new Error(w === 'week' ? 'Lineups locked when this week’s first game started, so ' + nm + ' stays in place until next week.'\n          : w === 'over' ? nm + '’s game is over, so they stay in place until next week.' : nm + '’s game has started, so they stay in place until next week.');\n      }\n      if (!L.fits(p.pos, e.slot)) throw new Error((p.n || 'That player') + ' can’t play ' + S.slotLabel(s, e.slot) + '.');\n      if (sl.ir && e.slot !== was && !L.irOk(s, p.inj)) throw new Error((p.n || 'That player') + ' can only go on IR when they’re ' + (s.roster.irWho === 'ir' ? 'on IR' : 'out, on IR, or suspended') + '.');\n      counts[e.slot] = (counts[e.slot] || 0) + 1;\n    });\n    S.SLOTS.forEach(sl => {\n      const max = sl.bench ? Infinity : (s.roster.slots[sl.key] || 0);\n      if ((counts[sl.key] || 0) > max) throw new Error(max ? 'You can only have ' + U.plural(max, 'player') + ' at ' + S.slotLabel(s, sl.key) + '.' : 'Your league doesn’t use ' + S.slotLabel(s, sl.key) + '.');\n    });\n    // Someone who's locked keeps his spot, so nobody can take it\n    return next;\n  };\n\n  // ---- Best assignment of players to the starting spots (the Hungarian method, so FLEX and friends come out right)\n  const hungarian = (cost) => {   // rows ≤ columns; returns the column for each row, lowest total cost\n    const n = cost.length, m = cost[0].length, INF = 1e18;\n    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);\n    for (let i = 1; i <= n; i++) {\n      p[0] = i; let j0 = 0;\n      const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);\n      do {\n        used[j0] = true;\n        const i0 = p[j0]; let delta = INF, j1 = 0;\n        for (let j = 1; j <= m; j++) {\n          if (used[j]) continue;\n          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];\n          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }\n          if (minv[j] < delta) { delta = minv[j]; j1 = j; }\n        }\n        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }\n        j0 = j1;\n      } while (p[j0] !== 0);\n      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);\n    }\n    const out = new Array(n).fill(-1);\n    for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;\n    return out;\n  };\n\n  // Puts the players with the highest values into `slots` (starter keys, repeats allowed). Returns { id: slot } for\n  // the players who start; everyone else sits. value(id) may return null for \"don't start him\".\n  L.best = (slots, ids, info, value) => {\n    if (!slots.length || !ids.length) return {};\n    const BIG = 1e6, NO = 1e9;\n    const cols = slots.length + ids.length;    // every starter spot, plus a bench seat for each player\n    const cost = ids.map(id => {\n      const p = info(id) || {}, val = value(id);\n      const row = [];\n      for (let j = 0; j < cols; j++) {\n        if (j >= slots.length) { row.push(BIG); continue; }\n        row.push(val == null || !L.fits(p.pos, slots[j]) ? NO : BIG - val - 1e-6);   // a hair better than sitting\n      }\n      return row;\n    });\n    const pick = hungarian(cost), out = {};\n    pick.forEach((j, i) => { if (j > -1 && j < slots.length && cost[i][j] < NO) out[ids[i]] = slots[j]; });\n    // Equal totals can come out more than one way: put the better player in the narrower spot (RB over FLEX)\n    const width = (k) => (S.SLOT[k].fits || []).length, starters = Object.keys(out);\n    for (let pass = 0; pass < 5; pass++) {\n      let swapped = false;\n      starters.forEach(x => starters.forEach(y => {\n        const sx = out[x], sy = out[y];\n        if (x === y || width(sx) >= width(sy)) return;\n        const px = info(x) || {}, py = info(y) || {};\n        if (L.fits(px.pos, sy) && L.fits(py.pos, sx) && U.num(value(y)) > U.num(value(x))) { out[x] = sy; out[y] = sx; swapped = true; }\n      }));\n      if (!swapped) break;\n    }\n    return out;\n  };\n\n  // Sets the best lineup by `value` without moving anyone who's locked. Returns the new roster.\n  L.autoSet = (s, roster, info, locked, value) => {\n    const open = S.starterSlots(s).slice();\n    const out = roster.map(e => Object.assign({}, e));\n    out.forEach(e => { if (locked(e.id) && L.isStarter(e.slot)) open.splice(open.indexOf(e.slot), 1); });\n    const free = out.filter(e => !locked(e.id) && e.slot !== 'IR');\n    const best = L.best(open, free.map(e => e.id), info, id => { const p = info(id) || {}; return p.out ? null : value(id); });\n    free.forEach(e => { e.slot = best[e.id] || 'BN'; });\n    return out;\n  };\n\n  // \"Bench counts\" weeks: the best possible lineup from everyone not on IR. Returns { starters: { id: slot }, total }.\n  L.bestBall = (s, roster, info, points) => {\n    const ids = roster.filter(e => e.slot !== 'IR').map(e => e.id);\n    const best = L.best(S.starterSlots(s), ids, info, id => U.num(points(id)));\n    return { starters: best, total: U.round(U.sum(Object.keys(best), id => U.num(points(id))), 2) };\n  };\n\n  // The starters as a list in lineup order, with empty spots: [{ slot, id|null }]\n  L.ordered = (s, starters) => {\n    const left = Object.keys(starters).slice();\n    return S.starterSlots(s).map(slot => {\n      const i = left.findIndex(id => starters[id] === slot);\n      const id = i > -1 ? Number(left.splice(i, 1)[0]) : null;\n      return { slot, id };\n    });\n  };\n  L.startersOf = (roster) => { const o = {}; roster.forEach(e => { if (L.isStarter(e.slot)) o[e.id] = e.slot; }); return o; };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 6: live projections and win probability (checked against ESPN's own numbers).\n *   Offense:  live = points so far + (share of game left × projection)\n *   Defense:  live = (1 − share left) × points so far + share left × projection, plus a small mid-game bump\n *   Team:     the starters' live numbers added up, never below the points already scored (unless a defense is\n *             still playing, since a defense can lose points)\n *   Win %:    each team's final is a bell curve around its live projection that can't go below its floor; the spread\n *             starts wide before anyone plays and narrows to each position's own swing as the games are played.\n * A player row here is { pos, a (points so far), p (projection for the week), r (share of his game left, 0 to 1) }.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const V = LH.live = {};\n  V.DST_BIAS = 0.25; V.TAPER = 0.12;\n  V.WP_K = 1.15;\n  V.SPREAD = { QB: 0.37, RB: 0.6, WR: 0.65, TE: 0.7, K: 0.5, DST: 0.85 };\n  V.FLOOR = { QB: -4, RB: -2, WR: -2, TE: -2, K: -1 };\n\n  const plateau = (x, a) => {\n    a = U.clamp(a, 0, 0.5); x = U.clamp(x, 0, 1);\n    if (a === 0) return x > 0 && x < 1 ? 1 : 0;\n    if (x < a) return 0.5 * (1 - Math.cos(Math.PI * (x / a)));\n    if (x > 1 - a) return 0.5 * (1 - Math.cos(Math.PI * ((1 - x) / a)));\n    return 1;\n  };\n  const left = (p) => p.r == null ? 1 : U.clamp(U.num(p.r), 0, 1);\n\n  V.player = (p) => {\n    const A = U.num(p.a), P = U.num(p.p), r = left(p);\n    if (p.pos !== 'DST') return A + r * P;\n    let live = (1 - r) * A + r * P;\n    if (p.started && r > 0 && r < 1) live += V.DST_BIAS * plateau(1 - r, V.TAPER);\n    return live;\n  };\n  // { actual, proj } for a list of starters\n  V.team = (starters) => {\n    let actual = 0, proj = 0, defensePlaying = false;\n    (starters || []).forEach(p => {\n      actual += U.num(p.a); proj += V.player(p);\n      if (p.pos === 'DST' && p.started && left(p) > 0) defensePlaying = true;\n    });\n    return { actual: U.round(actual, 2), proj: U.round(defensePlaying ? proj : Math.max(actual, proj), 2) };\n  };\n\n  const normCdf = (z) => {\n    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);\n    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));\n    return z > 0 ? 1 - p : p;\n  };\n  V.normCdf = normCdf;\n  const variance = (starters, w) => U.sum(starters, p => { const c = V.SPREAD[p.pos] || 0.65; return Math.pow((c + (V.WP_K - c) * w * w) * U.num(p.p), 2) * left(p); });\n  const floor = (actual, starters) => (starters || []).reduce((f, p) => {\n    if (!(left(p) > 0)) return f;\n    const lose = p.pos === 'DST' ? null : V.FLOOR[p.pos];\n    return lose == null ? -Infinity : f + lose;\n  }, U.num(actual));\n\n  // Chance team A beats team B. a and b are { actual, proj, final, starters: [player rows] }.\n  V.winProb = (a, b) => {\n    if (a.final && b.final) return a.actual > b.actual ? 1 : a.actual < b.actual ? 0 : 0.5;\n    const all = U.num(a.proj) + U.num(b.proj);\n    const leftPts = U.sum((a.starters || []).concat(b.starters || []), p => U.num(p.p) * left(p));\n    const w = all > 0 ? U.clamp(leftPts / all, 0, 1) : 1;\n    const A = { m: U.num(a.proj), s: Math.sqrt(variance(a.starters || [], w)), f: floor(a.actual, a.starters) };\n    const B = { m: U.num(b.proj), s: Math.sqrt(variance(b.starters || [], w)), f: floor(b.actual, b.starters) };\n    const sd = Math.sqrt(A.s * A.s + B.s * B.s), diff = A.m - B.m;\n    if (sd < 0.01) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;\n    const above = (t, x) => {\n      if (t.s < 0.01) return t.m > x ? 1 : 0;\n      if (x <= t.f) return 1;\n      return (1 - normCdf((x - t.m) / t.s)) / Math.max(1e-12, 1 - normCdf((t.f - t.m) / t.s));\n    };\n    if ((A.f - A.m) / (A.s || 1) < -8 && (B.f - B.m) / (B.s || 1) < -8) return normCdf(diff / sd);\n    if (B.s < 0.01) return above(A, B.m);\n    if (A.s < 0.01) return 1 - above(B, A.m);\n    const lo = Math.max(B.f, B.m - 8 * B.s), hi = B.m + 8 * B.s, n = 400, h = (hi - lo) / n;\n    const zb = Math.max(1e-12, 1 - normCdf((lo - B.m) / B.s));\n    let sum = 0;\n    for (let i = 0; i <= n; i++) {\n      const t = lo + i * h, z = (t - B.m) / B.s;\n      sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * (Math.exp(-z * z / 2) / (2.5066283 * B.s * zb)) * above(A, t);\n    }\n    return U.clamp(sum * h / 3, 0, 1);\n  };\n  // The number shown: 1–99 until both teams are done\n  V.shownPct = (prob, done) => { const p = Math.round(prob * 100); return done ? p : U.clamp(p, 1, 99); };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 7: the season. Making a schedule, standings with tiebreakers, and the playoff bracket.\n * Teams are ids ('t1', 't2', …). A week's results are { teamId: points }.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const SE = LH.season = {};\n\n  // ---- Schedule. Returns { \"1\": [[a, b], …], … } for the regular season weeks.\n  // Round robins by the circle method, so every team plays exactly once a week and everyone meets as evenly as\n  // possible. \"Play your division twice\" (two divisions of the same even size): each division plays a double round\n  // robin and the other weeks are games against the other division.\n  const circle = (ids) => {   // one full round robin: n − 1 weeks (a 'BYE' sits out if the count is odd)\n    const list = ids.length % 2 ? ids.concat(['BYE']) : ids.slice(), n = list.length, weeks = [];\n    for (let r = 0; r < n - 1; r++) {\n      const games = [];\n      for (let i = 0; i < n / 2; i++) { const a = list[i], b = list[n - 1 - i]; if (a !== 'BYE' && b !== 'BYE') games.push(r % 2 ? [b, a] : [a, b]); }\n      weeks.push(games);\n      list.splice(1, 0, list.pop());\n    }\n    return weeks;\n  };\n  SE.makeSchedule = (s, teams, seed) => {\n    const rand = U.seeded(seed || ('schedule' + s.league.season + teams.map(t => t.id).join(',')));\n    const weeks = s.schedule.regularWeeks, first = s.schedule.startWeek;\n    const ids = U.shuffle(teams.map(t => t.id), rand);\n    const divs = U.groupBy(teams.filter(t => t.division), 'division'), names = Object.keys(divs);\n    let pool;\n    if (s.schedule.type === 'division' && names.length === 2 && divs[names[0]].length === divs[names[1]].length && divs[names[0]].length % 2 === 0\n        && divs[names[0]].length + divs[names[1]].length === teams.length) {\n      const A = U.shuffle(divs[names[0]].map(t => t.id), rand), B = U.shuffle(divs[names[1]].map(t => t.id), rand), n = A.length;\n      const ra = circle(A), rb = circle(B);\n      const divWeeks = ra.map((g, i) => g.concat(rb[i]));\n      const divDouble = divWeeks.concat(divWeeks.map(w => w.map(g => [g[1], g[0]])));\n      const cross = []; for (let r = 0; r < n; r++) cross.push(A.map((a, i) => r % 2 ? [B[(i + r) % n], a] : [a, B[(i + r) % n]]));\n      // Spread the cross-division weeks through the season; the division rematches come in the second half\n      const take = Math.max(0, weeks - divDouble.length), crossUsed = U.shuffle(cross, rand).slice(0, take);\n      pool = []; let ci = 0;\n      const gap = take ? Math.max(1, Math.floor(divDouble.length / take)) : Infinity;\n      divDouble.forEach((w, i) => { pool.push(w); if (ci < crossUsed.length && (i + 1) % gap === 0) pool.push(crossUsed[ci++]); });\n      while (ci < crossUsed.length) pool.push(crossUsed[ci++]);\n      while (pool.length < weeks) pool = pool.concat(divDouble);\n    } else {\n      const once = circle(ids);\n      pool = [];\n      for (let k = 0; pool.length < weeks; k++) pool = pool.concat(k % 2 ? once.map(w => w.map(g => [g[1], g[0]])) : once);\n    }\n    const out = {};\n    for (let w = 0; w < weeks; w++) out[first + w] = pool[w];\n    return out;\n  };\n\n  // ---- Standings from finished weeks. results: { week: { teamId: points } }, schedule: { week: [[a, b]] }\n  SE.standings = (s, teams, schedule, results, upToWeek) => {\n    const row = {}, div = U.byKey(teams, 'id');\n    teams.forEach(t => { row[t.id] = { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, dt: 0, h2h: {}, streak: '', games: 0 }; });\n    const add = (r, res, opp, pf, pa) => {\n      r[res]++; r.games++;\n      if (opp) {\n        r.h2h[opp] = r.h2h[opp] || { w: 0, l: 0, t: 0 }; r.h2h[opp][res]++;\n        if (div[r.id].division && div[r.id].division === div[opp].division) r['d' + res]++;\n      }\n      const last = r.streak.charAt(0).toLowerCase();\n      r.streak = last === res ? res.toUpperCase() + (Number(r.streak.slice(1)) + 1) : res.toUpperCase() + 1;\n    };\n    Object.keys(schedule || {}).map(Number).sort((a, b) => a - b).forEach(week => {\n      if (week > upToWeek || week >= s.playoffs.startWeek) return;\n      const res = results[week];\n      if (!res) return;\n      Object.keys(res).forEach(id => { if (row[id]) row[id].pf += U.num(res[id]); });\n      schedule[week].forEach(g => {\n        const a = row[g[0]], b = row[g[1]];\n        if (!a || !b) return;\n        const pa = U.num(res[g[0]]), pb = U.num(res[g[1]]);\n        a.pa += pb; b.pa += pa;\n        if (pa > pb) { add(a, 'w', b.id); add(b, 'l', a.id); } else if (pb > pa) { add(a, 'l', b.id); add(b, 'w', a.id); } else { add(a, 't', b.id); add(b, 't', a.id); }\n      });\n      if (s.schedule.median) {\n        const vals = Object.keys(res).map(k => U.num(res[k])).sort((x, y) => x - y);\n        const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;\n        Object.keys(res).forEach(id => { if (row[id]) add(row[id], U.num(res[id]) > mid ? 'w' : U.num(res[id]) < mid ? 'l' : 't', null); });\n      }\n    });\n    const list = teams.map(t => { const r = row[t.id]; r.pf = U.round(r.pf, 2); r.pa = U.round(r.pa, 2); r.pct = r.games ? (r.w + 0.5 * r.t) / r.games : 0; r.division = t.division || ''; return r; });\n    return SE.sort(s, list);\n  };\n  SE.sort = (s, list) => {\n    const coin = (id) => U.seeded('coin' + id)();\n    const h2hPct = (r, group) => { let w = 0, g = 0; group.forEach(o => { const x = r.h2h[o.id]; if (x) { w += x.w + 0.5 * x.t; g += x.w + x.l + x.t; } }); return g ? w / g : 0.5; };\n    const divPct = (r) => { const g = r.dw + r.dl + r.dt; return g ? (r.dw + 0.5 * r.dt) / g : 0; };\n    const byPct = U.groupBy(list, r => r.pct.toFixed(6));\n    const out = [];\n    Object.keys(byPct).sort((a, b) => Number(b) - Number(a)).forEach(k => {\n      const group = byPct[k];\n      group.sort((a, b) => {\n        if (s.schedule.tiebreak === 'h2h' && group.length > 1) { const d = h2hPct(b, group) - h2hPct(a, group); if (d) return d; }\n        if (s.schedule.tiebreak === 'division') { const d = divPct(b) - divPct(a); if (d) return d; }\n        return (b.pf - a.pf) || (coin(a.id) - coin(b.id));\n      });\n      group.forEach(r => out.push(r));\n    });\n    out.forEach((r, i) => { r.rank = i + 1; });\n    return out;\n  };\n\n  // ---- Playoff seeds: the top teams in the standings (division winners first if the league says so)\n  // (playoffs by division: the top teams of each division, seeded division winners first, then the second places…)\n  SE.seeds = (s, standings) => {\n    const dp = S.divPlayoffs(s);\n    if (dp) {\n      const byDiv = {}, tiers = [];\n      standings.forEach(r => { const d = r.division || ''; const list = byDiv[d] = byDiv[d] || []; if (list.length < dp.per) { (tiers[list.length] = tiers[list.length] || []).push(r); list.push(r); } });\n      let n = 0;\n      return [].concat.apply([], tiers.filter(Boolean)).map(r => ({ team: r.id, seed: ++n, division: r.division || '' }));\n    }\n    let order = standings.slice();\n    if (s.playoffs.divisionWinners) {\n      const winners = [], seen = {};\n      order.forEach(r => { if (r.division && !seen[r.division]) { seen[r.division] = 1; winners.push(r); } });\n      order = winners.concat(order.filter(r => winners.indexOf(r) < 0));\n    }\n    return order.slice(0, s.playoffs.teams).map((r, i) => ({ team: r.id, seed: i + 1 }));\n  };\n\n  // The usual bracket order so the top two seeds can only meet in the final: 8 → [1,8,4,5,2,7,3,6]\n  const order = (n) => { let o = [1]; while (o.length < n) { const m = o.length * 2; o = [].concat.apply([], o.map(x => [x, m + 1 - x])); } return o; };\n\n  // ---- The bracket. points(team, weeks) gives a team's total over those weeks (or null if not played yet);\n  // done(weeks) says whether those weeks are finished; benchPts(team, weeks) is used for ties if the league says so.\n  SE.bracket = (s, seeds, points, done, benchPts) => {\n    const n = seeds.length;\n    if (n < 2) return null;\n    const dp = S.divPlayoffs(s), wpr = s.playoffs.weeksPerRound;\n    const bySeed = U.byKey(seeds, 'seed'), TBD = { tbd: true };\n    const rounds = [];\n    let R = Math.ceil(Math.log2(n)), alive = order(Math.pow(2, R)).map(x => bySeed[x] || null);   // null = a bye\n    // By division: each division's own bracket, side by side, so the division champions meet in the last rounds\n    // (the divisions in the order of their winners' seeds)\n    let divRounds = 0;\n    if (dp) {\n      const p2 = (x) => Math.pow(2, Math.ceil(Math.log2(Math.max(1, x)))), P = p2(dp.per), C = p2(dp.divs);\n      const divs = U.uniq(seeds.map(x => x.division));\n      alive = [];\n      order(C).forEach(ci => { const ds = seeds.filter(x => x.division === divs[ci - 1]); order(P).forEach(pi => alive.push(ds[pi - 1] || null)); });\n      R = Math.round(Math.log2(P * C)); divRounds = Math.round(Math.log2(P));\n    }\n    let thirdPair = null;\n    for (let r = 0; r < R; r++) {\n      const weeks = []; for (let i = 0; i < wpr; i++) weeks.push(s.playoffs.startWeek + r * wpr + i);\n      if (r > 0 && s.playoffs.reseed && !dp) {\n        const left = alive.filter(Boolean).sort((a, b) => a.seed - b.seed);\n        alive = []; for (let i = 0; i < left.length / 2; i++) alive.push(left[i], left[left.length - 1 - i]);\n      }\n      const games = [], next = [];\n      const final = r === R - 1;\n      const side = (x) => x === TBD ? { team: '', seed: null, tbd: true } : x ? { team: x.team, seed: x.seed } : null;\n      for (let i = 0; i < alive.length; i += 2) {\n        const a = alive[i], b = alive[i + 1];\n        if (!a && !b) { next.push(null); continue; }   // (an empty part of the bracket)\n        const g = { kind: final ? 'final' : 'bracket', a: side(a), b: side(b), weeks, winner: '' };\n        if (a === TBD || b === TBD) { next.push(TBD); games.push(g); continue; }\n        if (!a || !b) { g.winner = a ? 'a' : 'b'; g.bye = true; next.push(a || b); games.push(g); continue; }\n        if (done(weeks)) {\n          const pa = U.num(points(a.team, weeks)), pb = U.num(points(b.team, weeks));\n          g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);\n          let w = pa > pb ? 'a' : pb > pa ? 'b' : '';\n          if (!w && s.playoffs.tie === 'bench' && benchPts) { const ba = U.num(benchPts(a.team, weeks)), bb = U.num(benchPts(b.team, weeks)); w = ba > bb ? 'a' : bb > ba ? 'b' : ''; }\n          if (!w) w = a.seed < b.seed ? 'a' : 'b';\n          g.winner = w;\n          next.push(w === 'a' ? a : b);\n        } else {\n          const pa = points(a.team, weeks), pb = points(b.team, weeks);\n          if (pa != null) g.a.score = U.round(pa, 2);\n          if (pb != null) g.b.score = U.round(pb, 2);\n          next.push(TBD);\n        }\n        games.push(g);\n      }\n      if (final && thirdPair && s.playoffs.thirdPlace) {\n        const g = { kind: 'third', a: thirdPair[0] ? { team: thirdPair[0].team, seed: thirdPair[0].seed } : { team: '', seed: null, tbd: true }, b: thirdPair[1] ? { team: thirdPair[1].team, seed: thirdPair[1].seed } : { team: '', seed: null, tbd: true }, weeks, winner: '' };\n        if (g.a.tbd || g.b.tbd) games.push(g);\n        else {\n          if (done(weeks)) {\n            const pa = U.num(points(g.a.team, weeks)), pb = U.num(points(g.b.team, weeks));\n            g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);\n            g.winner = pa > pb ? 'a' : pb > pa ? 'b' : (g.a.seed < g.b.seed ? 'a' : 'b');\n          } else { const pa = points(g.a.team, weeks), pb = points(g.b.team, weeks); if (pa != null) g.a.score = U.round(pa, 2); if (pb != null) g.b.score = U.round(pb, 2); }\n          games.push(g);\n        }\n      }\n      // The semifinal losers meet for third place\n      if (r === R - 2) thirdPair = games.filter(g => !g.bye).map(g => g.winner ? (g.winner === 'a' ? g.b : g.a) : null).map(x => x && x.seed ? bySeed[x.seed] : null);\n      const dn = r < divRounds ? (r === divRounds - 1 ? 'Division Finals' : 'Division Round ' + (r + 1)) : '';\n      rounds.push({ round: r + 1, weeks, name: final ? 'Championship' : dn || (r === R - 2 ? 'Semifinals' : r === R - 3 ? 'Quarterfinals' : 'Round ' + (r + 1)), games });\n      alive = next;\n    }\n    const fin = rounds[R - 1].games.filter(g => g.kind === 'final')[0];\n    const champion = fin && fin.winner ? (fin[fin.winner] || {}).team : '';\n    const runnerUp = fin && fin.winner ? (fin[fin.winner === 'a' ? 'b' : 'a'] || {}).team : '';\n    const third = (rounds[R - 1].games.filter(g => g.kind === 'third')[0] || {});\n    return { rounds, champion, runnerUp, third: third.winner ? (third[third.winner] || {}).team : '' };\n  };\n\n  // Who plays whom in a week: regular season from the schedule, playoff weeks from the bracket, and everyone who\n  // isn't in a bracket game paired up by standings (just for fun; points count for total points either way)\n  SE.weekGames = (s, week, schedule, bracket, standings) => {\n    if (week < s.playoffs.startWeek) return ((schedule || {})[week] || []).map(g => ({ a: g[0], b: g[1], kind: 'regular' }));\n    const out = [], busy = {};\n    ((bracket && bracket.rounds) || []).forEach(r => {\n      if (r.weeks.indexOf(week) < 0) return;\n      r.games.forEach(g => {\n        if (g.a && g.b && g.a.team && g.b.team) { out.push({ a: g.a.team, b: g.b.team, kind: g.kind, round: r.name }); busy[g.a.team] = busy[g.b.team] = 1; }\n        else [g.a, g.b].forEach(x => { if (x && x.team) busy[x.team] = 1; });\n      });\n    });\n    if (s.playoffs.consolation !== false) {\n      const rest = (standings || []).filter(r => !busy[r.id]).map(r => r.id);\n      for (let i = 0; i + 1 < rest.length; i += 2) out.push({ a: rest[i], b: rest[i + 1], kind: 'consolation' });\n    }\n    return out;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 8: player moves. Free-agent pickups, drops, waiver claims and processing, trades, pickup limits\n * and fees, and commissioner moves. Everything works on the league's state object:\n *   st.rosters  { teamId: [{ id, slot, at, how }] }\n *   st.waivers  { playerId: { until, from, at, byeDrop: { team, week } } }   (players on waivers)\n *   st.claims   [{ id, team, add, drop, bid, rank, at, status, note }]\n *   st.trades   [{ id, from, to, give, get, dropFrom, dropTo, status, at, … }]\n *   st.tx       [{ id, at, week, type, team, adds, drops, fee, by, note }]   (the transaction log)\n *   st.faab     { teamId: dollars left }    st.order [teamIds] (waiver priority, first = first in line)\n * ctx has info(id) → { n, pos, inj, tm }, locked(id) → game started this week, byeWeek(id), now, week, by (user id).\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup;\n  const M = LH.moves = {};\n\n  M.init = (st, s, teams) => {\n    st.rosters = st.rosters || {}; st.waivers = st.waivers || {}; st.claims = st.claims || []; st.trades = st.trades || []; st.tx = st.tx || [];\n    st.faab = st.faab || {}; st.order = st.order && st.order.length ? st.order : teams.map(t => t.id);\n    teams.forEach(t => { st.rosters[t.id] = st.rosters[t.id] || []; if (st.faab[t.id] == null) st.faab[t.id] = s.waivers.budget; });\n    return st;\n  };\n  M.owner = (st, pid) => { const ids = Object.keys(st.rosters); for (let i = 0; i < ids.length; i++) if (st.rosters[ids[i]].some(e => String(e.id) === String(pid))) return ids[i]; return ''; };\n  // The next time waivers are processed, at or after `ms` (every day at the league's hour, Eastern time)\n  M.nextRun = (s, ms) => { const p = U.et(ms); let t = U.etToMs(p.y, p.m, p.d, s.waivers.hour, 0); if (t < ms) t += U.DAY; return t; };\n  // 'free', 'waivers' or the team that has him\n  // Waivers by the week, like ESPN (its defaults: a 1-day waiver period, run each morning about 3 AM Eastern): when a\n  // week rolls over (Tuesday 3 AM), every player nobody has is on waivers until the first run a waiver period later,\n  // Wednesday's 3 AM run with the usual settings, whether or not he played that week (a kicker on his bye too), so\n  // every team gets a fair shot at them. And a player whose game has started is on waivers (no picking him up after he\n  // scored) until that same run after his week. ctx.rollover(week) comes from the NFL calendar; without it, the next run.\n  M.clearsAfter = (s, week, ctx) => {\n    const days = Math.max(0, Number(s.waivers.days) || 0), r = ctx.rollover ? ctx.rollover(week) : 0;\n    return r ? M.nextRun(s, r + days * U.DAY) : 0;\n  };\n  M.lockUntil = (s, pid, ctx) => {\n    if (s.waivers.gameLock && ctx.locked(pid)) return M.clearsAfter(s, ctx.week, ctx) || M.nextRun(s, ctx.now);\n    if (Number(s.waivers.days) > 0 && ctx.week > 1) { const t = M.clearsAfter(s, ctx.week - 1, ctx); if (t > ctx.now) return t; }\n    return 0;\n  };\n  M.status = (st, s, pid, ctx) => {\n    const team = M.owner(st, pid);\n    if (team) return team;\n    if (st.held && st.held[pid]) return 'held';   // a kicker or defense on a bye-week swap: held for his team\n    return M.waiverUntil(st, s, pid, ctx) > ctx.now ? 'waivers' : 'free';\n  };\n  // When a player on waivers can be picked up: the later of his own waiver period (if he was dropped) and the game lock\n  M.waiverUntil = (st, s, pid, ctx) => {\n    const w = st.waivers[pid], dropped = w && w.until > ctx.now ? w.until : 0, lock = M.lockUntil(s, pid, ctx);\n    return Math.max(dropped, lock > ctx.now ? lock : 0);\n  };\n\n  // ---- Checks shared by every way of adding a player\n  const fail = (msg) => { throw new Error(msg); };\n  const name = (ctx, pid) => (ctx.info(pid) || {}).n || 'That player';\n  M.checkRoster = (s, roster, ctx) => {\n    const active = roster.filter(e => e.slot !== 'IR');\n    const max = S.rosterSize(s);\n    if (active.length > max) fail('That would put you at ' + active.length + ' players. The most is ' + max + ' (plus IR), so pick someone to drop.');\n    const irMax = s.roster.slots.IR || 0;\n    if (roster.filter(e => e.slot === 'IR').length > irMax) fail('Your IR spots are full.');\n    const count = U.groupBy(active, e => (ctx.info(e.id) || {}).pos);\n    S.POSITIONS.forEach(p => { const lim = s.roster.limits[p]; if (lim && (count[p] || []).length > lim) fail('You can have at most ' + lim + ' ' + S.posLabel(s, p) + (lim === 1 ? '' : 's') + '.'); });\n  };\n  M.addsCount = (st, team, week) => {\n    const mine = st.tx.filter(t => t.team === team && (t.type === 'add' || t.type === 'claim') && !t.undone);\n    return { week: mine.filter(t => t.week === week).length, season: mine.length };\n  };\n  const checkLimits = (st, s, team, ctx) => {\n    const c = M.addsCount(st, team, ctx.week);\n    if (s.waivers.addsPerWeek && c.week >= s.waivers.addsPerWeek) fail('You’ve used all ' + s.waivers.addsPerWeek + ' pickups for this week.');\n    if (s.waivers.addsPerSeason && c.season >= s.waivers.addsPerSeason) fail('You’ve used all ' + s.waivers.addsPerSeason + ' pickups for the season.');\n  };\n  M.moveFee = (st, s, team) => {\n    if (!s.money.enabled || !s.money.moveFee) return 0;\n    return M.addsCount(st, team).season >= s.money.freeMoves ? s.money.moveFee : 0;\n  };\n  const checkDrop = (st, team, drop, ctx) => {\n    if (!drop) return;\n    if (M.owner(st, drop) !== team) fail(name(ctx, drop) + ' isn’t on your team anymore.');\n    if (ctx.locked(drop)) fail(name(ctx, drop) + '’s game has started, so they can’t be dropped until next week.');\n  };\n  const log = (st, ctx, t) => { const tx = Object.assign({ id: U.id('x'), at: ctx.now, week: ctx.week, by: ctx.by || '' }, t); st.tx.push(tx); return tx; };\n\n  // Drops a player: he goes on waivers. If he's a K or D/ST on his bye week and the league uses bye-week protection,\n  // his old team gets first dibs on him when he clears.\n  const release = (st, s, team, pid, ctx) => {\n    st.rosters[team] = st.rosters[team].filter(e => String(e.id) !== String(pid));\n    const p = ctx.info(pid) || {};\n    const until = s.waivers.days > 0 ? M.nextRun(s, ctx.now + s.waivers.days * U.DAY) : 0;\n    const bye = s.waivers.byeDrop && (p.pos === 'K' || p.pos === 'DST') && ctx.byeWeek && ctx.byeWeek(pid) === ctx.week;\n    if (until || bye) st.waivers[pid] = { until: Math.max(until, bye ? M.nextRun(s, ctx.now) : 0), from: team, at: ctx.now, byeDrop: bye ? { team, week: ctx.week } : null };\n    else delete st.waivers[pid];\n  };\n  const take = (st, team, pid, how, ctx) => { st.rosters[team].push({ id: Number(pid), slot: 'BN', at: ctx.now, how }); delete st.waivers[pid]; };\n\n  // ---- Free agent pickup (right away). Optionally drops someone in the same move.\n  M.addFree = (st, s, team, add, drop, ctx) => {\n    const status = M.status(st, s, add, ctx);\n    if (status === 'waivers') fail(name(ctx, add) + ' is on waivers. Put in a claim instead.');\n    if (status !== 'free') fail(name(ctx, add) + ' is already on a team.');\n    checkDrop(st, team, drop, ctx);\n    checkLimits(st, s, team, ctx);\n    const after = st.rosters[team].filter(e => String(e.id) !== String(drop)).concat([{ id: add, slot: 'BN' }]);\n    M.checkRoster(s, after, ctx);\n    const fee = M.moveFee(st, s, team);\n    if (drop) release(st, s, team, drop, ctx);\n    take(st, team, add, 'add', ctx);\n    return log(st, ctx, { type: 'add', team, adds: [Number(add)], drops: drop ? [Number(drop)] : [], fee });\n  };\n  M.drop = (st, s, team, drop, ctx) => {\n    checkDrop(st, team, drop, ctx);\n    release(st, s, team, drop, ctx);\n    return log(st, ctx, { type: 'drop', team, adds: [], drops: [Number(drop)], fee: 0 });\n  };\n\n  // ---- Waiver claims\n  M.claim = (st, s, team, add, drop, bid, ctx) => {\n    if (M.status(st, s, add, ctx) !== 'waivers') fail(name(ctx, add) + ' isn’t on waivers' + (M.owner(st, add) ? '.' : '. You can pick them up right away.'));\n    if (drop) checkDrop(st, team, drop, ctx);\n    if (st.claims.some(c => c.status === 'pending' && c.team === team && String(c.add) === String(add) && String(c.drop || '') === String(drop || ''))) fail('You already have that claim in.');\n    bid = s.waivers.type === 'faab' ? U.round(Number(bid) || 0, 0) : 0;\n    if (s.waivers.type === 'faab') {\n      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');\n      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');\n    }\n    const mine = st.claims.filter(c => c.team === team && c.status === 'pending');\n    const c = { id: U.id('c'), team, add: Number(add), drop: drop ? Number(drop) : null, bid, rank: mine.length + 1, at: ctx.now, status: 'pending', by: ctx.by || '' };\n    st.claims.push(c);\n    return c;\n  };\n  // Change a pending claim: who you'd drop, or your bid\n  M.editClaim = (st, s, team, id, drop, bid, ctx) => {\n    const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0];\n    if (!c) fail('That claim already went through or was canceled.');\n    if (drop !== undefined) { drop = drop ? Number(drop) : null; if (drop) checkDrop(st, team, drop, ctx); c.drop = drop; }\n    if (bid !== undefined && s.waivers.type === 'faab') {\n      bid = U.round(Number(bid) || 0, 0);\n      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');\n      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');\n      c.bid = bid;\n    }\n    return c;\n  };\n  // A claim that already went through somewhere else (the trial run copying ESPN, whose waivers ran first): put in as\n  // the team's claim and decided at once under this app's rules (the drop, pickup limits, the roster, the fee and the\n  // waiver order). If this app would have said no, the claim is marked lost and the plain reason is thrown.\n  M.claimNow = (st, s, team, add, drop, ctx, why) => {\n    const bid = s.waivers.type === 'faab' ? (s.waivers.zeroBids ? 0 : 1) : 0;\n    const c = M.claim(st, s, team, add, drop, bid, ctx);\n    try {\n      checkLimits(st, s, team, ctx);\n      M.checkRoster(s, st.rosters[team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);\n    } catch (e) { c.status = 'lost'; c.note = e.message; c.doneAt = ctx.now; throw e; }\n    const fee = M.moveFee(st, s, team);\n    if (c.drop) release(st, s, team, c.drop, ctx);\n    take(st, team, c.add, 'claim', ctx);\n    if (s.waivers.type === 'faab') st.faab[team] = U.round(U.num(st.faab[team]) - bid, 2);\n    else st.order = st.order.filter(t => t !== team).concat([team]);\n    c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;\n    st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = team; } });\n    return log(st, ctx, { type: 'claim', team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid, by: c.by });\n  };\n  M.cancelClaim = (st, team, id) => { const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!c) fail('That claim already went through or was canceled.'); c.status = 'cancelled'; return c; };\n  M.rankClaims = (st, team, ids) => { ids.forEach((id, i) => { const c = st.claims.filter(x => x.id === id && x.team === team)[0]; if (c) c.rank = i + 1; }); };\n\n  // ---- Kicker and defense bye-week swap. Once a season for each, a team whose kicker (or defense) is on a bye that\n  // week picks a free stand-in: its own player is held for it (nobody else can take him), and at the first waiver run\n  // after the week he comes back and the stand-in goes on waivers. It costs nothing, doesn't count as a pickup, and\n  // doesn't move the team in the waiver order. Choices are tried in order (up to 3), then, if the manager said so,\n  // the best one left. A choice who's a free agent now is taken right away; one on waivers waits for the waiver run.\n  M.SWAP_POS = ['K', 'DST'];\n  const swapLabel = (s, pos) => pos === 'K' ? 'kicker' : 'defense';\n  M.swapUsed = (st, team, pos) => (st.swaps || []).filter(w => w.team === team && w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0] || null;\n  const doSwap = (st, s, w, add, ctx) => {\n    const r = st.rosters[w.team], mine = r.filter(e => String(e.id) === String(w.original))[0];\n    if (!mine) { w.status = 'failed'; w.note = 'Your ' + swapLabel(s, w.pos) + ' is no longer on your team.'; return null; }\n    st.rosters[w.team] = r.filter(e => e !== mine).concat([{ id: Number(add), slot: mine.slot, at: ctx.now, how: 'swap' }]);\n    st.held = st.held || {}; st.held[w.original] = { team: w.team, swap: w.id, week: w.week };\n    delete st.waivers[add];\n    w.temp = Number(add); w.status = 'active'; w.doneAt = ctx.now;\n    st.claims.forEach(o => { if (o.status === 'pending' && String(o.add) === String(add) && o.team !== w.team) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = w.team; } });\n    return log(st, ctx, { type: 'swap', team: w.team, adds: [Number(add)], drops: [Number(w.original)], fee: 0, note: 'Bye-week swap' });\n  };\n  // A stand-in has to have his game still ahead of him this week\n  const playsLater = (ctx, id) => !(ctx.locked && ctx.locked(id));\n  // The first choice that can be taken right now (a free agent), or null; choices already on a team (or whose game has\n  // started) are skipped\n  const swapNow = (st, s, w, ctx) => {\n    for (let i = 0; i < w.choices.length; i++) {\n      if (!playsLater(ctx, w.choices[i])) continue;\n      const st8 = M.status(st, s, w.choices[i], ctx);\n      if (st8 === 'free') return w.choices[i];\n      if (st8 === 'waivers') return null;   // the first one still possible is on waivers: wait for the run\n    }\n    if (w.best && ctx.bestFree) return ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) || null;\n    return null;\n  };\n  M.byeSwap = (st, s, team, pos, original, choices, best, ctx) => {\n    if (!s.waivers.byeSwap) fail('This league doesn’t use bye-week swaps.');\n    if (M.SWAP_POS.indexOf(pos) < 0) fail('Bye-week swaps are for kickers and defenses.');\n    const o = ctx.info(original) || {};\n    if (M.owner(st, original) !== team || o.pos !== pos) fail('Pick your own ' + swapLabel(s, pos) + '.');\n    if (!ctx.byeWeek || ctx.byeWeek(original) !== ctx.week) fail(o.n + ' isn’t on a bye this week.');\n    const used = M.swapUsed(st, team, pos);\n    if (used) fail(used.status === 'pending' ? 'Your ' + swapLabel(s, pos) + ' swap is already in.' : 'You’ve already used your ' + swapLabel(s, pos) + ' swap this season.');\n    choices = U.uniq((choices || []).map(Number).filter(Boolean)).slice(0, 3);\n    choices.forEach(c => {\n      const p = ctx.info(c) || {};\n      if (p.pos !== pos) fail((p.n || 'That player') + ' isn’t a ' + swapLabel(s, pos) + '.');\n      if (M.owner(st, c)) fail(p.n + ' is already on a team.');\n      if (!playsLater(ctx, c)) fail(p.n + '’s game has already started. Pick a ' + swapLabel(s, pos) + ' whose game is still to come.');\n    });\n    if (!choices.length && !best) fail('Pick at least one ' + swapLabel(s, pos) + ', or let the app take the best one left.');\n    st.swaps = st.swaps || [];\n    const w = { id: U.id('w'), team, pos, week: ctx.week, original: Number(original), choices, best: !!best, status: 'pending', at: ctx.now, by: ctx.by || '' };\n    st.swaps.push(w);\n    const add = swapNow(st, s, w, ctx);\n    if (add) doSwap(st, s, w, add, ctx);\n    return w;\n  };\n  // The trial run copying ESPN: a manager dropped his kicker (or defense) on its bye and picked up another there. Here\n  // that's the bye-week swap, put through at once (ESPN's waivers already ran). Throws if the swap isn't allowed.\n  M.byeSwapNow = (st, s, team, pos, original, add, ctx) => {\n    const w = M.byeSwap(st, s, team, pos, original, [add], false, ctx);\n    if (w.status === 'pending') {\n      if (M.owner(st, add)) { w.status = 'cancelled'; fail(name(ctx, add) + ' is already on a team.'); }\n      doSwap(st, s, w, add, ctx);\n    }\n    return w;\n  };\n  M.cancelSwap = (st, team, id) => { const w = (st.swaps || []).filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!w) fail('That swap already went through.'); w.status = 'cancelled'; return w; };\n  // A bye-week swap ends with the new week's first waivers (Wednesday's 3 AM run with the usual settings, the run that\n  // decides the week's claims), not when the week rolls over: the team's own player comes back then, ahead of the\n  // claims. Without a calendar (tests), at the first run after the week.\n  M.swapBackAt = (s, w, ctx) => M.clearsAfter(s, w.week, ctx);\n  M.swapDue = (s, w, ctx) => w.status === 'active' && ctx.week > w.week && ctx.now >= M.swapBackAt(s, w, ctx);\n  // At each waiver run: swaps whose week is over come back first; then pending swaps are tried (see processWaivers)\n  M.swapBacks = (st, s, ctx) => {\n    const out = [];\n    (st.swaps || []).filter(w => M.swapDue(s, w, ctx)).forEach(w => {\n      const r = st.rosters[w.team] || [], temp = r.filter(e => String(e.id) === String(w.temp))[0];\n      const slot = temp ? temp.slot : 'BN';\n      if (temp) release(st, s, w.team, w.temp, ctx);\n      if (st.held) delete st.held[w.original];\n      if (!M.owner(st, w.original)) st.rosters[w.team].push({ id: Number(w.original), slot, at: ctx.now, how: 'swap' });\n      w.status = 'done'; w.backAt = ctx.now;\n      out.push(log(st, ctx, { type: 'swap', team: w.team, adds: [Number(w.original)], drops: temp ? [Number(w.temp)] : [], fee: 0, note: 'Bye-week swap: back from the bye' }));\n    });\n    // a swap still waiting when its week is over didn't happen\n    (st.swaps || []).filter(w => w.status === 'pending' && ctx.week > w.week).forEach(w => { w.status = 'failed'; w.note = 'None of your choices could be picked up before the week was over.'; });\n    return out;\n  };\n\n  // Waiver priority for the weekly types: each week it resets to the reverse of the standings, or by total points (the\n  // fewest first; a tie goes to the team lower in the standings)\n  M.newWeek = (st, s, standings) => {\n    if (!standings || !standings.length) return;\n    const back = standings.slice().reverse();\n    if (s.waivers.type === 'reverse') st.order = back.map(r => r.id);\n    if (s.waivers.type === 'reverseTotal') st.order = back.map((r, i) => [r, i]).sort((a, b) => (U.num(a[0].pf) - U.num(b[0].pf)) || (a[1] - b[1])).map(x => x[0].id);\n  };\n\n  // Processes every claim on players whose waiver time is up. Returns what happened, for notifications.\n  M.processWaivers = (st, s, ctx) => {\n    const swapsBack = M.swapBacks(st, s, ctx);\n    // pending bye-week swaps take part as claims (each choice in order, ahead of the team's own claims)\n    const swapClaims = [];\n    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => w.choices.forEach((pid, i) => {\n      if (M.owner(st, pid)) return;\n      const c = { id: 'swap-' + w.id + '-' + i, team: w.team, add: Number(pid), drop: w.original, bid: 0, rank: -10 + i, at: w.at, status: 'pending', swap: w.id };\n      st.claims.push(c); swapClaims.push(c);\n    }));\n    const due = {};\n    // a claim is decided at the first run once the player is off waivers (his waiver period, and the game lock)\n    st.claims.filter(c => c.status === 'pending').forEach(c => {\n      if (!M.owner(st, c.add) && M.waiverUntil(st, s, c.add, ctx) <= ctx.now) due[c.add] = true;\n    });\n    const results = [];\n    const order = () => st.order.slice();\n    const valid = (c) => {\n      if (c.status !== 'pending' || !due[c.add] || M.owner(st, c.add)) return false;\n      if (c.swap && !playsLater(ctx, c.add)) { c.status = 'lost'; c.note = 'Their game had already started.'; return false; }\n      if (c.drop && M.owner(st, c.drop) !== c.team) { c.status = 'lost'; c.note = 'The player you were dropping is no longer on your team.'; results.push(c); return false; }\n      if (s.waivers.type === 'faab' && c.bid > U.num(st.faab[c.team])) { c.status = 'lost'; c.note = 'You no longer have enough left to bid that much.'; results.push(c); return false; }\n      try {\n        if (!c.swap) checkLimits(st, s, c.team, ctx);\n        M.checkRoster(s, st.rosters[c.team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);\n      } catch (e) { c.status = 'lost'; c.note = e.message; results.push(c); return false; }\n      return true;\n    };\n    const award = (c, why) => {\n      if (c.swap) {\n        // a bye-week swap: free, not a pickup, and the team keeps its place in the waiver order\n        const w = st.swaps.filter(x => x.id === c.swap)[0];\n        doSwap(st, s, w, c.add, ctx);\n        c.status = 'won'; c.doneAt = ctx.now;\n        st.claims.forEach(o => { if (o !== c && o.status === 'pending' && o.swap === c.swap) { o.status = 'lost'; o.note = 'An earlier choice went through.'; } });\n        results.push(c);\n        return;\n      }\n      const fee = M.moveFee(st, s, c.team);\n      if (c.drop) release(st, s, c.team, c.drop, ctx);\n      take(st, c.team, c.add, 'claim', ctx);\n      if (s.waivers.type === 'faab') st.faab[c.team] = U.round(U.num(st.faab[c.team]) - c.bid, 2);\n      else { st.order = order().filter(t => t !== c.team).concat([c.team]); }\n      c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;\n      log(st, ctx, { type: 'claim', team: c.team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid: c.bid, by: c.by });\n      st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got them.'; o.wonBy = c.team; results.push(o); } });\n      results.push(c);\n    };\n    // Bye-week protection first: the team that dropped its K or D/ST on his bye gets him back if it claimed him\n    Object.keys(due).forEach(pid => {\n      const w = st.waivers[pid], bd = w && w.byeDrop;\n      if (!bd) return;\n      const mine = st.claims.filter(c => String(c.add) === String(pid) && c.team === bd.team).sort((a, b) => a.rank - b.rank).filter(valid)[0];\n      if (mine) award(mine, 'Bye-week protection: you dropped them on their bye.');\n    });\n    // Then everyone else: FAAB by highest bid (ties to waiver priority), otherwise by waiver priority\n    for (let guard = 0; guard < 500; guard++) {\n      const open = st.claims.filter(valid);\n      if (!open.length) break;\n      let pick;\n      if (s.waivers.type === 'faab') {\n        const rankOf = (t) => order().indexOf(t);\n        open.sort((a, b) => (b.bid - a.bid) || (rankOf(a.team) - rankOf(b.team)) || (a.rank - b.rank) || (a.at - b.at));\n        // a team's own preference comes first: only its top-ranked open claim is in play\n        pick = open.filter(c => open.filter(o => o.team === c.team).sort((x, y) => x.rank - y.rank)[0] === c)[0];\n      } else {\n        const ord = order();\n        for (let i = 0; i < ord.length && !pick; i++) pick = open.filter(c => c.team === ord[i]).sort((a, b) => a.rank - b.rank)[0];\n      }\n      if (!pick) break;\n      award(pick);\n    }\n    Object.keys(due).forEach(pid => { if (st.waivers[pid] && st.waivers[pid].until <= ctx.now) delete st.waivers[pid]; });\n    // swaps whose choices are all gone: the best one left, if the manager said so\n    (st.swaps || []).filter(w => w.status === 'pending' && w.week === ctx.week).forEach(w => {\n      if (w.choices.some(pid => !M.owner(st, pid) && M.status(st, s, pid, ctx) === 'waivers')) return;   // one is still coming off waivers\n      const add = w.best && ctx.bestFree ? ctx.bestFree(w.pos, (id) => M.status(st, s, id, ctx) === 'free' && playsLater(ctx, id)) : null;\n      if (add) doSwap(st, s, w, add, ctx);\n      else { w.status = 'failed'; w.note = w.best ? 'No ' + swapLabel(s, w.pos) + ' was left to pick up.' : 'Other teams got all of your choices.'; }\n    });\n    // the swap's stand-in claims were only for this run\n    st.claims = st.claims.filter(c => swapClaims.indexOf(c) < 0);\n    return results.concat(swapsBack.map(tx => ({ swapBack: tx })));\n  };\n\n  // ---- Trades\n  M.propose = (st, s, from, to, give, get, ctx, opts) => {\n    if (!s.trades.allowed) fail('Trades are turned off in this league.');\n    if (s.trades.deadlineWeek && ctx.week > s.trades.deadlineWeek) fail('The trade deadline has passed.');\n    if (from === to) fail('Pick another team to trade with.');\n    give = (give || []).map(Number); get = (get || []).map(Number);\n    if (!give.length && !get.length) fail('Add at least one player.');\n    give.forEach(p => { if (M.owner(st, p) !== from) fail(name(ctx, p) + ' isn’t on your team.'); });\n    get.forEach(p => { if (M.owner(st, p) !== to) fail(name(ctx, p) + ' isn’t on their team.'); });\n    const t = { id: U.id('t'), from, to, give, get, dropFrom: (opts && opts.dropFrom) || [], dropTo: [], note: String((opts && opts.note) || '').slice(0, 300), status: 'offered', at: ctx.now, by: ctx.by || '', votes: {} };\n    M.tradeRosterCheck(st, s, t, ctx, true);\n    st.trades.push(t);\n    return t;\n  };\n  // Would both rosters still be legal? `partial` lets the other team's drops be chosen when they accept.\n  M.tradeRosterCheck = (st, s, t, ctx, partial) => {\n    const after = (team, out, inn, drops) => st.rosters[team].filter(e => out.indexOf(Number(e.id)) < 0 && drops.indexOf(Number(e.id)) < 0).concat(inn.map(id => ({ id, slot: 'BN' })));\n    try { M.checkRoster(s, after(t.from, t.give, t.get, t.dropFrom), ctx); } catch (e) { fail('You’d have too many players. Choose who to drop as part of the trade. (' + e.message + ')'); }\n    if (!partial) { try { M.checkRoster(s, after(t.to, t.get, t.give, t.dropTo), ctx); } catch (e) { fail('They’d have too many players and need to choose who to drop. (' + e.message + ')'); } }\n  };\n  M.respond = (st, s, team, id, accept, ctx, dropTo) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || t.status !== 'offered') fail('That trade offer isn’t open anymore.');\n    if (t.to !== team) fail('That offer isn’t yours to answer.');\n    if (!accept) { t.status = 'rejected'; t.doneAt = ctx.now; return t; }\n    t.dropTo = (dropTo || []).map(Number);\n    t.dropTo.forEach(p => checkDrop(st, team, p, ctx));\n    M.tradeRosterCheck(st, s, t, ctx, false);\n    t.acceptedAt = ctx.now;\n    if (s.trades.review === 'commish') t.status = 'review';\n    else if (s.trades.review === 'vote') { t.status = 'review'; t.reviewUntil = ctx.now + s.trades.reviewHours * U.HOUR; }\n    else return M.processTrade(st, s, t, ctx);\n    return t;\n  };\n  M.cancelTrade = (st, team, id, ctx) => { const t = st.trades.filter(x => x.id === id)[0]; if (!t || t.from !== team || t.status !== 'offered') fail('That offer can’t be canceled now.'); t.status = 'cancelled'; t.doneAt = ctx.now; return t; };\n  M.vote = (st, s, team, id, veto, ctx) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || t.status !== 'review' || s.trades.review !== 'vote') fail('That trade isn’t up for a vote.');\n    if (team === t.from || team === t.to) fail('Teams in the trade can’t vote on it.');\n    t.votes[team] = veto ? 'veto' : 'ok';\n    if (Object.keys(t.votes).filter(k => t.votes[k] === 'veto').length >= s.trades.vetoVotes) { t.status = 'vetoed'; t.doneAt = ctx.now; }\n    return t;\n  };\n  M.review = (st, s, id, approve, ctx) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || (t.status !== 'review' && t.status !== 'waiting')) fail('That trade isn’t waiting for a decision.');\n    if (!approve) { t.status = 'vetoed'; t.doneAt = ctx.now; return t; }\n    return M.processTrade(st, s, t, ctx);\n  };\n  // Puts a trade through. A player whose game has already started this week finishes the week with his old team,\n  // so the trade waits until the week is over.\n  M.processTrade = (st, s, t, ctx) => {\n    const all = t.give.concat(t.get, t.dropFrom, t.dropTo);\n    if (all.some(p => ctx.locked(p))) { t.status = 'waiting'; t.note2 = 'Goes through when this week’s games are over (a player in it has already played).'; return t; }\n    t.give.forEach(p => { if (M.owner(st, p) !== t.from) fail(name(ctx, p) + ' isn’t on ' + t.from + ' anymore.'); });\n    t.get.forEach(p => { if (M.owner(st, p) !== t.to) fail(name(ctx, p) + ' isn’t on ' + t.to + ' anymore.'); });\n    M.tradeRosterCheck(st, s, t, ctx, false);\n    t.dropFrom.forEach(p => release(st, s, t.from, p, ctx));\n    t.dropTo.forEach(p => release(st, s, t.to, p, ctx));\n    const move = (p, a, b) => { const e = st.rosters[a].filter(x => Number(x.id) === p)[0]; st.rosters[a] = st.rosters[a].filter(x => Number(x.id) !== p); st.rosters[b].push({ id: p, slot: 'BN', at: ctx.now, how: 'trade' }); return e; };\n    t.give.forEach(p => move(p, t.from, t.to));\n    t.get.forEach(p => move(p, t.to, t.from));\n    const fee = s.money.enabled ? s.money.tradeFee : 0;\n    log(st, ctx, { type: 'trade', team: t.from, other: t.to, adds: t.get, drops: t.give.concat(t.dropFrom), fee, tradeId: t.id });\n    log(st, ctx, { type: 'trade', team: t.to, other: t.from, adds: t.give, drops: t.get.concat(t.dropTo), fee, tradeId: t.id, mirror: true });\n    t.status = 'done'; t.doneAt = ctx.now;\n    return t;\n  };\n  // Trades whose vote is over, and trades waiting for the week to end\n  M.settleTrades = (st, s, ctx) => {\n    const out = [];\n    st.trades.forEach(t => {\n      try {\n        if (t.status === 'review' && t.reviewUntil && t.reviewUntil <= ctx.now) out.push(M.processTrade(st, s, t, ctx));\n        else if (t.status === 'waiting') out.push(M.processTrade(st, s, t, ctx));\n      } catch (e) { t.status = 'failed'; t.note2 = e.message; out.push(t); }\n    });\n    return out.filter(t => t.status !== 'waiting' && t.status !== 'review');\n  };\n\n  // ---- Commissioner moves: no waivers, limits or fees. Every one is logged with a note.\n  M.commishMove = (st, s, team, adds, drops, ctx, note) => {\n    (drops || []).forEach(p => { if (M.owner(st, p) !== team) fail(name(ctx, p) + ' isn’t on that team.'); });\n    (adds || []).forEach(p => { const o = M.owner(st, p); if (o) st.rosters[o] = st.rosters[o].filter(e => Number(e.id) !== Number(p)); });\n    (drops || []).forEach(p => { st.rosters[team] = st.rosters[team].filter(e => Number(e.id) !== Number(p)); delete st.waivers[p]; });\n    (adds || []).forEach(p => take(st, team, p, 'commish', ctx));\n    return log(st, ctx, { type: 'commish', team, adds: (adds || []).map(Number), drops: (drops || []).map(Number), fee: 0, note: note || '' });\n  };\n  // Undoes a pickup or claim if the players are still where the move left them\n  M.undo = (st, s, txId, ctx) => {\n    const t = st.tx.filter(x => x.id === txId)[0];\n    if (!t || t.undone) fail('That move can’t be undone.');\n    if (t.type === 'trade') fail('To undo a trade, make the reverse trade as the commissioner.');\n    t.adds.forEach(p => { if (M.owner(st, p) !== t.team) fail(name(ctx, p) + ' isn’t on that team anymore, so this can’t be undone.'); });\n    t.drops.forEach(p => { if (M.owner(st, p)) fail(name(ctx, p) + ' has been picked up since, so this can’t be undone.'); });\n    t.adds.forEach(p => { st.rosters[t.team] = st.rosters[t.team].filter(e => Number(e.id) !== Number(p)); });\n    t.drops.forEach(p => take(st, t.team, p, 'commish', ctx));\n    if (t.type === 'claim' && s.waivers.type === 'faab') st.faab[t.team] = U.round(U.num(st.faab[t.team]) + U.num(t.bid), 2);\n    t.undone = true; t.undoneAt = ctx.now;\n    return log(st, ctx, { type: 'undo', team: t.team, adds: t.drops, drops: t.adds, fee: 0, note: 'Undid a move from ' + U.when(t.at, { date: true }) });\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 9: the draft. Snake, same order every round, snake with a third-round flip, and auction.\n * Keepers fill their team's pick in the round they cost (or are extra). A pick clock with auto-pick from the team's\n * queue or the best player left. \"In person\" drafts let the commissioner type in every pick.\n *   d = { status: 'setup'|'live'|'paused'|'done', type, order: [teamIds], rounds, picks: [{ n, round, team, player, at,\n *         keeper, auto, price }], deadline, queues: { team: [ids] }, auction: { … } }\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const D = LH.draft = {};\n  const fail = (msg) => { throw new Error(msg); };\n\n  D.create = (s, teams, order) => {\n    const ids = order && order.length ? order.slice() : teams.map(t => t.id);\n    // kr: the keeper round (when every keeper goes in one set round); skipKr: the snake picks up after it as if it\n    // weren't there, so the team that picks last in the round before it doesn't pick last again in the round after it\n    const kr = s.keepers.max > 0 && s.keepers.cost === 'fixed' ? Number(s.keepers.round) || 0 : 0;\n    return { status: 'setup', type: s.draft.type, order: ids, rounds: S.rosterSize(s), picks: [], queues: {}, keepers: [], clock: s.draft.clock, kr, skipKr: !!kr && s.draft.keeperSnake !== 'snake',\n      auction: s.draft.type === 'auction' ? { budgets: ids.reduce((o, t) => { o[t] = s.draft.budget; return o; }, {}), nominator: 0, player: null, bid: 0, bidder: '', deadline: 0 } : null };\n  };\n  // Who picks n-th overall (0-based)\n  D.teamAt = (d, n) => {\n    const k = d.order.length, round = Math.floor(n / k) + 1, i = n % k;\n    // after a keeper round that doesn't count in the snake, the order goes on as if that round weren't there\n    const rr = d.skipKr && d.kr && round > d.kr ? round - 1 : round;\n    let rev = false;\n    if (d.type === 'snake') rev = rr % 2 === 0;\n    else if (d.type === '3rr') rev = rr === 2 || rr === 3 || (rr > 3 && rr % 2 === 1);\n    return { n, round, slot: i + 1, team: d.order[rev ? k - 1 - i : i] };\n  };\n  D.total = (d) => d.order.length * d.rounds;\n  D.taken = (d) => { const o = {}; d.picks.forEach(p => { if (p.player) o[p.player] = p.team; }); (d.keepers || []).forEach(k => { o[k.player] = k.team; }); return o; };\n  // The next open pick (keepers already fill theirs)\n  D.current = (d) => {\n    if (d.type === 'auction') return null;\n    const filled = {}; d.picks.forEach(p => { filled[p.n] = true; });\n    for (let n = 0; n < D.total(d); n++) if (!filled[n]) return D.teamAt(d, n);\n    return null;\n  };\n\n  // Keepers: { team, player, round } – the round comes from the keeper rule (or null when keepers are extra)\n  D.placeKeepers = (d, s, keepers) => {\n    d.keepers = [];\n    (keepers || []).forEach(k => {\n      if (s.keepers.cost === 'none' || d.type === 'auction') { d.keepers.push(Object.assign({}, k, { extra: true })); return; }\n      let round = U.clamp(k.round || s.keepers.undraftedRound, 1, d.rounds);\n      // the team's pick in that round, or the next round it still has\n      for (; round <= d.rounds; round++) {\n        let n = -1;\n        for (let x = (round - 1) * d.order.length; x < round * d.order.length; x++) if (D.teamAt(d, x).team === k.team && !d.picks.some(p => p.n === x)) { n = x; break; }\n        if (n > -1) { d.picks.push({ n, round, team: k.team, player: Number(k.player), keeper: true, at: 0 }); break; }\n      }\n    });\n    d.picks.sort((a, b) => a.n - b.n);\n  };\n  // What a keeper costs under the league's rule, from where he went in last year's draft (0 = undrafted)\n  D.keeperRound = (s, lastRound, keptLastYear) => {\n    const r = lastRound || s.keepers.undraftedRound;\n    switch (s.keepers.cost) {\n      case 'earlier': return Math.max(1, r - 1);\n      case 'first': return 1;\n      case 'last': return null;   // filled in as the team's last pick by placeKeepers' caller\n      case 'fixed': return Number(s.keepers.round) || s.keepers.undraftedRound;\n      case 'none': return null;\n      default: return keptLastYear ? 1 : r;\n    }\n  };\n\n  D.start = (d, now) => { if (d.status === 'done') fail('The draft is over.'); d.status = 'live'; d.startedAt = d.startedAt || now; D.resetClock(d, now); return d; };\n  D.pause = (d, now) => { if (d.status !== 'live') fail('The draft isn’t running.'); d.status = 'paused'; d.left = d.deadline ? Math.max(0, d.deadline - now) : 0; d.deadline = 0; return d; };\n  D.resume = (d, now) => { if (d.status !== 'paused') fail('The draft isn’t paused.'); d.status = 'live'; d.deadline = d.left ? now + d.left : (d.clock ? now + d.clock * 1000 : 0); d.turnAt = now; return d; };\n  D.resetClock = (d, now) => { d.deadline = d.clock ? now + d.clock * 1000 : 0; d.turnAt = now; };\n  // More time on the clock (the commissioner's \"Add 30 Seconds\"), running or paused\n  D.addTime = (d, secs, now) => {\n    const ms = Math.max(0, Math.min(600, Number(secs) || 0)) * 1000;\n    if (d.status === 'live' && d.deadline) d.deadline = Math.max(d.deadline, now) + ms;\n    else if (d.status === 'paused') d.left = (d.left || 0) + ms;\n    else fail('The clock isn’t running.');\n    return d;\n  };\n  // A team that misses a pick goes on autopick: its picks are made after a few seconds until its manager is back.\n  // A manager can turn it on (leaving early) or off (back), and so can the commissioner for any team.\n  D.AWAY_MS = 8000;\n  D.setAway = (d, team, on, now) => {\n    d.away = d.away || {};\n    if (on) d.away[team] = true; else delete d.away[team];\n    const cur = D.current(d);\n    if (cur && cur.team === team) d.turnAt = now;   // the few seconds start now\n    return d;\n  };\n  // When the next pick is due on its own (the clock runs out, or an away team's few seconds are up); 0 = not yet\n  D.due = (d) => {\n    if (!d || d.status !== 'live' || d.type === 'auction') return d && d.status === 'live' && d.auction && d.auction.deadline ? d.auction.deadline : 0;\n    const cur = D.current(d); if (!cur) return 0;\n    const away = d.away && d.away[cur.team] ? (d.turnAt || 0) + D.AWAY_MS : 0;\n    const times = [d.deadline, away].filter(Boolean);\n    return times.length ? Math.min.apply(null, times) : 0;\n  };\n\n  // Can this team still add a player at this position? (position limits, and room for every starting spot)\n  D.fitsRoster = (s, d, team, pos, info) => {\n    const mine = d.picks.filter(p => p.team === team && p.player).map(p => (info(p.player) || {}).pos).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => (info(k.player) || {}).pos));\n    const lim = s.roster.limits[pos];\n    if (lim && mine.filter(x => x === pos).length >= lim) return false;\n    return true;\n  };\n\n  D.pick = (d, s, team, player, ctx) => {\n    if (d.status !== 'live') fail(d.status === 'paused' ? 'The draft is paused.' : 'The draft isn’t running.');\n    const cur = D.current(d);\n    if (!cur) fail('Every pick has been made.');\n    // a pick made for a certain spot (the app sends it) only counts there: if the clock ran out first, it doesn't\n    // slide onto the next pick\n    if (ctx.n != null && ctx.n !== '' && Number(ctx.n) !== cur.n) {\n      // someone else made that pick first (the commissioner, or the manager himself on another phone), or the clock ran out\n      const made = d.picks.filter(p => p.n === Number(ctx.n) && p.player)[0];\n      const again = cur.team === team ? ' You’re on the clock again now.' : '';\n      if (made && !made.auto) fail('That pick was just made: ' + ((ctx.info(made.player) || {}).n || 'another player') + '.' + again);\n      fail('The clock ran out, so that pick was made for you.' + again);\n    }\n    if (cur.team !== team && !ctx.commish) fail('It isn’t your pick.');\n    player = Number(player);\n    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');\n    if (!ctx.info(player)) fail('That player isn’t in the player list.');\n    if (!D.fitsRoster(s, d, cur.team, ctx.info(player).pos, ctx.info)) fail('That team already has the most allowed at that position.');\n    d.picks.push({ n: cur.n, round: cur.round, team: cur.team, player, at: ctx.now, by: ctx.by || '', auto: !!ctx.auto });\n    if (!ctx.auto && !ctx.commish && d.away && d.away[cur.team]) delete d.away[cur.team];   // picking yourself means you're back\n    d.picks.sort((a, b) => a.n - b.n);\n    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });\n    if (!D.current(d)) { d.status = 'done'; d.doneAt = ctx.now; d.deadline = 0; } else D.resetClock(d, ctx.now);\n    return d.picks.filter(p => p.n === cur.n)[0];\n  };\n  // Starting spots this team still can't fill with the players it has: { RB: 1, K: 1, … } (by position needed)\n  D.needs = (s, d, team, info) => {\n    const mine = d.picks.filter(p => p.team === team && p.player).map(p => p.player).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => k.player));\n    const best = LH.lineup.best(S.starterSlots(s), mine, info, () => 1);\n    const open = S.starterSlots(s).slice();\n    Object.keys(best).forEach(id => { open.splice(open.indexOf(best[id]), 1); });\n    return open;   // the starting spots still empty, like ['QB', 'FLEX', 'K']\n  };\n  // The best player left for a team: its queue first, then the rankings. Kickers and defenses wait for the last rounds,\n  // and once the team has only as many picks left as empty starting spots, it only takes players who fill one.\n  D.choose = (d, s, team, ranked, info) => {\n    const taken = D.taken(d), cur = D.current(d) || { round: d.rounds };\n    const picksLeft = d.rounds - d.picks.filter(p => p.team === team).length;\n    const open = D.needs(s, d, team, info);\n    const fillsOpen = (pos) => open.some(slot => LH.lineup.fits(pos, slot));\n    const must = picksLeft <= open.length;\n    const ok = (id) => { const p = info(id); return p && !taken[id] && D.fitsRoster(s, d, team, p.pos, info) && (!must || fillsOpen(p.pos)); };\n    const queue = (d.queues[team] || []).filter(ok);\n    if (queue.length) return Number(queue[0]);\n    const lateRound = picksLeft <= 2 || must;\n    for (let i = 0; i < ranked.length; i++) {\n      const id = ranked[i], p = info(id);\n      if (!ok(id)) continue;\n      if ((p.pos === 'K' || p.pos === 'DST') && !(lateRound && fillsOpen(p.pos))) continue;\n      return Number(id);\n    }\n    const any = ranked.filter(ok)[0] || ranked.filter(id => !taken[id] && info(id))[0];\n    return any ? Number(any) : null;\n  };\n  // Called whenever anyone looks at the draft: makes the pick when the clock has run out (the team then stays on\n  // autopick until its manager is back), or when an away team's few seconds are up. Each pick is dated when it was\n  // due, so a late look still gives every team after it its full clock.\n  D.tick = (d, s, ctx, ranked) => {\n    const made = [];\n    if (d.type === 'auction') { if (d.status === 'live' && d.auction.player && d.auction.deadline && ctx.now >= d.auction.deadline) made.push(D.sell(d, s, ctx)); return made; }\n    for (let guard = 0; guard < 400 && d.status === 'live'; guard++) {\n      const cur = D.current(d); if (!cur) break;\n      const awayAt = d.away && d.away[cur.team] ? (d.turnAt || 0) + D.AWAY_MS : 0;\n      const timeUp = !!d.deadline && ctx.now >= d.deadline, awayUp = !!awayAt && ctx.now >= awayAt;\n      if (!timeUp && !awayUp) break;\n      const when = awayUp && (!timeUp || awayAt <= d.deadline) ? awayAt : d.deadline;\n      const p = D.choose(d, s, cur.team, ranked, ctx.info);\n      if (p == null) break;\n      if (!awayUp) { d.away = d.away || {}; d.away[cur.team] = true; }\n      made.push(D.pick(d, s, cur.team, p, Object.assign({}, ctx, { commish: true, auto: true, now: when, n: null })));\n    }\n    return made;\n  };\n  // The commissioner fixes an earlier pick (the wrong player was clicked): same spot, another player\n  D.fix = (d, s, n, player, ctx) => {\n    const pk = d.picks.filter(p => p.n === Number(n))[0];\n    if (!pk || !pk.player) fail('That pick hasn’t been made yet.');\n    if (pk.keeper) fail('That’s a keeper. Change keepers before the draft starts.');\n    player = Number(player);\n    if (!ctx.info(player)) fail('That player isn’t in the player list.');\n    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');\n    pk.was = pk.was || pk.player; pk.player = player; pk.fixed = ctx.now;\n    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });\n    return pk;\n  };\n  D.undo = (d, ctx) => {\n    const last = d.picks.filter(p => !p.keeper && p.player).sort((a, b) => b.n - a.n)[0];\n    if (!last) fail('There’s no pick to undo.');\n    d.picks = d.picks.filter(p => p !== last);\n    if (d.status === 'done') d.status = 'paused';\n    D.resetClock(d, ctx.now);\n    return last;\n  };\n\n  // ---- Auction: teams take turns nominating; the clock restarts with every bid; the high bid wins when it runs out\n  const spotsLeft = (d, team) => d.rounds - d.picks.filter(p => p.team === team).length;\n  D.maxBid = (d, team) => { const left = spotsLeft(d, team); return left <= 0 ? 0 : d.auction.budgets[team] - (left - 1); };\n  D.nominator = (d) => { const k = d.order.length; for (let i = 0; i < k; i++) { const t = d.order[(d.auction.nominator + i) % k]; if (spotsLeft(d, t) > 0) return t; } return ''; };\n  D.nominate = (d, s, team, player, bid, ctx) => {\n    if (d.status !== 'live') fail('The draft isn’t running.');\n    if (d.auction.player) fail('Finish bidding on the current player first.');\n    if (D.nominator(d) !== team && !ctx.commish) fail('It isn’t your turn to nominate.');\n    player = Number(player); bid = Math.floor(Number(bid) || 1);\n    if (D.taken(d)[player]) fail('That player is already taken.');\n    if (bid < 1 || bid > D.maxBid(d, team)) fail('You can bid from $1 to ' + U.money(D.maxBid(d, team)) + '.');\n    Object.assign(d.auction, { player, bid, bidder: D.nominator(d), nominatedBy: D.nominator(d), deadline: ctx.now + Math.max(15, d.clock || 30) * 1000 });\n    return d.auction;\n  };\n  D.bid = (d, s, team, amount, ctx) => {\n    const a = d.auction;\n    if (d.status !== 'live' || !a.player) fail('Nobody is up for bids right now.');\n    amount = Math.floor(Number(amount) || 0);\n    if (amount <= a.bid) fail('Bid more than ' + U.money(a.bid) + '.');\n    if (amount > D.maxBid(d, team)) fail('The most you can bid is ' + U.money(D.maxBid(d, team)) + ' (you need $1 for each spot left).');\n    a.bid = amount; a.bidder = team; a.deadline = Math.max(a.deadline, ctx.now + 10000);\n    return a;\n  };\n  D.sell = (d, s, ctx) => {\n    const a = d.auction, n = d.picks.length;\n    const pick = { n, round: Math.floor(n / d.order.length) + 1, team: a.bidder, player: a.player, price: a.bid, at: ctx.now };\n    d.picks.push(pick);\n    a.budgets[a.bidder] -= a.bid;\n    a.player = null; a.bid = 0; a.bidder = ''; a.deadline = 0;\n    a.nominator = (d.order.indexOf(a.nominatedBy) + 1) % d.order.length;\n    if (d.order.every(t => spotsLeft(d, t) <= 0)) { d.status = 'done'; d.doneAt = ctx.now; }\n    return pick;\n  };\n\n  // The rosters the draft made (everyone on the bench; the app then sets each team's best lineup)\n  D.rosters = (d) => {\n    const out = {};\n    d.order.forEach(t => { out[t] = []; });\n    d.picks.concat((d.keepers || []).filter(k => k.extra)).forEach(p => { if (p.player && out[p.team]) out[p.team].push({ id: Number(p.player), slot: 'BN', at: p.at || 0, how: p.keeper || p.extra ? 'keeper' : 'draft' }); });\n    return out;\n  };\n  // Draft order from last season: reverse standings or reverse total points\n  D.orderFrom = (s, teams, lastSeason) => {\n    const ids = teams.map(t => t.id);\n    if (s.draft.order === 'random') return U.shuffle(ids, U.seeded('draft' + s.league.season));\n    if (!lastSeason) return ids;\n    if (s.draft.order === 'reverseStandings' && lastSeason.standings) return lastSeason.standings.slice().reverse().map(r => r.id).filter(id => ids.indexOf(id) > -1).concat(ids.filter(id => !lastSeason.standings.some(r => r.id === id)));\n    if (s.draft.order === 'reverseTotal' && lastSeason.points) return ids.slice().sort((a, b) => U.num(lastSeason.points[a]) - U.num(lastSeason.points[b]));\n    return ids;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 10: weeks and scores. Which NFL week it is, when each player locks, and a team's score for a\n * week (live during games, final after), including \"bench counts\" weeks where the best possible lineup counts.\n *   nfl = { weeks: { \"13\": { TEAM: { opp, home, at (kickoff ms) } } }, byes: { TEAM: week }, live: { TEAM: { s, d, r, sc } } }\n *   rows(id) = { pos, a (points), p (projection), r (share of game left), started, out } for this week\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup, V = LH.live;\n  const W = LH.week = {};\n  const GAME = 4 * U.HOUR;   // a game is over about 4 hours after kickoff (the scoreboard says for sure)\n\n  // { week: { first, last, rollover, hold } } from the NFL schedule\n  W.calendar = (s, nfl) => {\n    const out = {};\n    Object.keys((nfl && nfl.weeks) || {}).forEach(w => {\n      const times = Object.keys(nfl.weeks[w]).map(t => nfl.weeks[w][t].at).filter(Boolean);\n      if (!times.length) return;\n      const first = Math.min.apply(null, times), last = Math.max.apply(null, times);\n      out[w] = { first, last, rollover: U.nextEt(last + GAME, s.league.rolloverDay, s.league.rolloverHour),\n        hold: s.display.holdLastWeek ? U.nextEt(last + GAME, s.display.holdDay, s.display.holdHour) : 0 };\n    });\n    return out;\n  };\n  // The week the league is in: the first one that hasn't rolled over yet (0 before the season, null after)\n  W.current = (cal, now) => {\n    const weeks = Object.keys(cal).map(Number).sort((a, b) => a - b);\n    for (let i = 0; i < weeks.length; i++) if (now < cal[weeks[i]].rollover) return weeks[i];\n    return null;\n  };\n  // The week This Week shows: the finished week until the hold time, if the league uses it\n  W.shown = (cal, now, current, s) => {\n    if (!current) return current;\n    const prev = cal[current - 1];\n    if (s.display.holdLastWeek && prev && prev.hold && now < prev.hold && current - 1 >= s.schedule.startWeek) return current - 1;\n    return current;\n  };\n  W.game = (nfl, week, tm) => ((nfl && nfl.weeks && nfl.weeks[week]) || {})[tm] || null;\n  W.onBye = (nfl, week, tm) => !!tm && tm !== 'FA' && !W.game(nfl, week, tm) && !!(nfl && nfl.weeks && nfl.weeks[week]);\n  // Whether a player's spot is locked this week\n  W.locked = (s, nfl, cal, week, tm, now) => {\n    if (s.lineup.lock === 'week') { const c = cal[week]; return !!c && now >= c.first; }\n    const g = W.game(nfl, week, tm);\n    return !!g && !!g.at && now >= g.at;\n  };\n  // Share of a team's game left (0 to 1): from the live scoreboard when it's fresh, otherwise by the kickoff time\n  W.gameLeft = (nfl, week, tm, now) => {\n    const g = W.game(nfl, week, tm);\n    if (!g) return 0;                      // bye: nothing left to play\n    const live = nfl.live && nfl.live[tm];\n    if (live && live.week === week) {\n      if (live.s === 'post') return 0;\n      if (live.s === 'pre') return 1;\n      if (live.r != null) return U.clamp(live.r, 0.01, 1);\n    }\n    if (!g.at || now < g.at) return 1;\n    return U.clamp(1 - (now - g.at) / (3.25 * U.HOUR), 0, 1);\n  };\n\n  // A team's score for a week. roster: [{ id, slot }]; rows(id) as above.\n  W.teamScore = (s, week, roster, rows) => {\n    const bestBall = S.bestBallWeek(s, week);\n    const info = (id) => rows(id) || {};\n    let starters;\n    if (bestBall) starters = L.best(S.starterSlots(s), roster.filter(e => e.slot !== 'IR').map(e => e.id), info, id => V.player(info(id)));\n    else starters = L.startersOf(roster);\n    const list = (cond) => roster.filter(cond).map(e => Object.assign({ id: e.id, slot: starters[e.id] || e.slot }, info(e.id)));\n    const st = list(e => starters[e.id] != null), bench = list(e => starters[e.id] == null);\n    const t = V.team(st);\n    // (a team with nobody in its lineup, like every team before the draft, isn't done: there's nothing to finish)\n    const left = st.some(p => U.num(p.r) > 0);\n    return { actual: t.actual, proj: t.proj, done: !left && st.some(p => p && p.id), bestBall, starters: L.ordered(s, starters).map(x => x.id ? Object.assign({}, st.filter(p => p.id === x.id)[0], { slot: x.slot }) : { slot: x.slot, id: null }),\n      bench: bench.map(p => Object.assign(p, { slot: p.slot === 'IR' ? 'IR' : 'BN' })), benchPts: U.round(U.sum(bench, p => U.num(p.a)), 2) };\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 11: money (optional). Entry and keeper fees, pickup and trade fees, weekly high-score prizes,\n * season prizes, payments, and what each team owes or is owed at the end.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const MO = LH.money = {};\n\n  // A keeper's fee: by the round he went in last year's draft (undrafted: the league's undrafted round), or round 1's\n  // fee for a player kept last year too (when the league allows that)\n  MO.keeperFee = (s, lastRound, keptLastYear) => {\n    const r = keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;\n    return r ? U.num((s.money.keeperFees || [])[r - 1]) : 0;\n  };\n  // The round a keeper's fee goes by (shown as \"R2\" on the Money page)\n  MO.keeperRound = (s, lastRound, keptLastYear) => keptLastYear ? 1 : Number(lastRound) || Number(s.keepers.undraftedRound) || 0;\n  // Whole-dollar winnings, the way the commissioner picked (money.rounding): 'cents' exact; 'down' and 'carry' round\n  // each amount down (what's left stays with the commissioner, or goes into next season's pot); 'nearest' rounds so the\n  // amounts still add up to the same total, to the dollar (the biggest leftovers get the extra dollars). Returns the new amounts.\n  MO.roundAll = (amounts, mode) => {\n    const raw = amounts.map(v => U.round(U.num(v), 2));\n    if (!mode || mode === 'cents') return raw;\n    const down = raw.map(v => Math.floor(v + 1e-9));\n    if (mode !== 'nearest') return down;\n    let extra = Math.floor(U.sum(raw, v => v) + 1e-9) - U.sum(down, v => v);   // (never more than the real total)\n    raw.map((v, i) => ({ i, f: v - down[i] })).filter(x => x.f > 1e-9).sort((x, y) => y.f - x.f || x.i - y.i).forEach(x => { if (extra > 0) { down[x.i]++; extra--; } });\n    return down;\n  };\n  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log;\n  // keepers: [{ team, player, lastRound, kept }] (this season's keepers: last year's round, and whether he was kept then)\n  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]\n  // carryIn: what last season's rounding left for this season's pot (money.rounding 'carry')\n  MO.summary = (s, teams, results, tx, keepers, places, payments, carryIn) => {\n    const m = s.money, row = {};\n    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, keepers: [], moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });\n    (keepers || []).forEach(k => {\n      const r = row[k.team]; if (!r) return;\n      const last = k.lastRound != null ? k.lastRound : k.round, fee = MO.keeperFee(s, last, k.kept);\n      r.keeper += fee; r.keepers.push({ id: k.player, round: MO.keeperRound(s, last, k.kept), fee });\n    });\n    const counted = {};\n    (tx || []).filter(t => !t.undone).sort((a, b) => a.at - b.at).forEach(t => {\n      const r = row[t.team]; if (!r) return;\n      // (moves brought in from ESPN keep the fee they had then)\n      if (t.type === 'add' || t.type === 'claim') { r.moves++; counted[t.team] = (counted[t.team] || 0) + 1; r.moveFees += t.imported ? U.num(t.fee) : counted[t.team] > m.freeMoves ? m.moveFee : 0; }\n      if (t.type === 'trade') { r.trades++; r.tradeFees += m.tradeFee; }\n    });\n    // Weekly high score: ties split it\n    Object.keys(results || {}).forEach(w => {\n      const res = results[w], ids = Object.keys(res); if (!ids.length || !m.weeklyPrize) return;\n      const top = Math.max.apply(null, ids.map(id => U.num(res[id])));\n      const winners = ids.filter(id => U.num(res[id]) === top);\n      winners.forEach(id => { if (row[id]) { row[id].weekly += m.weeklyPrize / winners.length; row[id].weeklyWins.push(Number(w)); } });\n    });\n    const entries = U.sum(teams, t => row[t.id].entry), keeperFees = U.sum(teams, t => row[t.id].keeper);\n    const fees = U.sum(teams, t => row[t.id].moveFees + row[t.id].tradeFees);\n    const weekly = U.sum(teams, t => row[t.id].weekly);\n    // What the season prizes split: everything left after the weekly prizes, unless fees go straight to the winners\n    const feesToWinners = m.feesTo === 'winners';\n    const carry = U.round(U.num(carryIn), 2);\n    const prizePool = entries - weekly + carry + (feesToWinners ? 0 : keeperFees + fees);\n    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });\n    // Every prize, rounded together the way the commissioner picked: each team's weekly prizes, then each place's prize\n    // (who has it, once the season is over), then the fees' halves when fees go to the winners\n    const mode = m.rounding || 'cents', ids = teams.map(t => t.id), items = [];\n    ids.forEach(id => items.push({ team: id, weekly: true, amt: row[id].weekly }));\n    const placeAmts = {};\n    ['champion', 'points'].forEach(k => { placeAmts[k] = []; (m.payouts[k] || []).forEach((p, i) => { if (p) items.push({ team: places && places[k] ? places[k][i] : null, place: k, i, amt: prizePool * p / 100 }); }); });\n    if (feesToWinners) ['champion', 'points'].forEach(k => items.push({ team: places && places[k] ? places[k][0] : null, amt: (keeperFees + fees) / 2 }));\n    const rounded = MO.roundAll(items.map(x => x.amt), mode);\n    let leftover = 0;\n    items.forEach((x, n) => {\n      if (x.place) placeAmts[x.place][x.i] = rounded[n];\n      const r = row[x.team]; if (!r) return;\n      leftover += x.amt - rounded[n];\n      if (x.weekly) r.weekly = rounded[n]; else r.prizes += rounded[n];\n    });\n    const list = teams.map(t => {\n      const r = row[t.id];\n      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);\n      r.wins = U.round(r.weekly + r.prizes, 2);\n      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe\n      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });\n      return r;\n    });\n    // leftover: what rounding kept back (only the commissioner sees it); places, once known, have whole-dollar prizes too\n    return { teams: list, pot: U.round(entries + keeperFees + fees + carry, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2),\n      places: placeAmts, carryIn: carry || undefined, rounding: mode, leftover: mode === 'cents' ? 0 : Math.max(0, U.round(leftover, 2)) };\n  };\n\n  // ---- Payment options: where managers send money ({ id, title, detail, note }, set by the commissioner), and how each\n  // team wants to be paid ({ option, title, detail, note }, picked from those options). Both are kept apart from what\n  // the app shows everyone: only people signed in see the options, and only a team's own managers and the\n  // commissioner see how that team wants to be paid.\n  MO.MAX_OPTIONS = 8;\n  const text = (v, n) => String(v == null ? '' : v).replace(/[\\u0000-\\u001f\\u007f]+/g, ' ').trim().slice(0, n);\n  MO.cleanOptions = (list, old) => {\n    const had = U.byKey(old || [], 'id'), out = [];\n    (Array.isArray(list) ? list : []).forEach(o => {\n      const title = text(o && o.title, 30), detail = text(o && o.detail, 200), note = text(o && o.note, 200);\n      if (!title && !detail && !note) return;\n      if (!title) throw new Error('Each payment option needs a name, like Venmo.');\n      const id = o.id && had[o.id] ? String(o.id) : 'p' + Date.now().toString(36) + out.length;\n      if (!out.some(x => x.id === id)) out.push({ id, title, detail, note });\n    });\n    if (out.length > MO.MAX_OPTIONS) throw new Error('Up to ' + MO.MAX_OPTIONS + ' payment options.');\n    return out;\n  };\n  // a team's payout choice: one of the league's options and the team's own details (null clears it)\n  MO.cleanPref = (p, options) => {\n    if (!p || !p.option) return null;\n    const o = (options || []).filter(x => x.id === p.option)[0];\n    if (!o) throw new Error('Pick one of the league’s payment options.');\n    const detail = text(p.detail, 200);\n    if (!detail) throw new Error('Add where you want the money sent, like a link, phone number, email, or address.');\n    return { option: o.id, title: o.title, detail, note: text(p.note, 200) };\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 12: the rules page, written from the settings so it always matches how the app works.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  LH.rulesText = (s, teamCount) => {\n    const out = [], m = s.money;\n    const scoring = { standard: 'standard scoring (no points per reception)', half: 'half PPR scoring (half a point per catch)', ppr: 'PPR scoring (a point per catch)', custom: 'the league’s own scoring' }[s.scoring.preset];\n    out.push(teamCount + ' teams playing in weekly head to head matchups with ' + scoring + (s.schedule.median ? ', plus a weekly game against the league median' : '') + '.');\n    // partial points, and the decimal places when points can have more than that\n    const and = (l) => l.length > 2 ? l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1] : l.join(' and ');\n    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);\n    if (yards.length) out.push('Partial points: every ' + and(yards) + ' yard counts, not just full steps.');\n    if (P.kicking) out.push('A field goal is worth its distance ÷ 10 (a 45-yarder is 4.5).');\n    if (allowed.length) out.push('A defense’s points for ' + and(allowed) + ' allowed slide evenly between the tiers (each tier’s points count at its middle).');\n    if (P.returns) out.push('Every return yard and tackle counts for a defense.');\n    if (LH.scoring.rounds(s.scoring)) out.push('Points are kept to ' + (s.scoring.decimals === 2 ? 'two decimal places' : 'one decimal place') + ' and never rounded up.');\n    const counts = {};\n    S.starterSlots(s).forEach(k => { counts[k] = (counts[k] || 0) + 1; });\n    const parts = Object.keys(counts).map(k => (counts[k] > 1 ? counts[k] + ' ' : '') + S.slotLabel(s, k));\n    const last = parts.length > 1 ? parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1] : parts[0];\n    out.push('Starting lineup: ' + last + ', plus ' + U.plural(s.roster.slots.BN || 0, 'bench spot') + ' and ' + (s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'IR spot') : 'no IR') + '.');\n    const draftName = { snake: 'Snake', linear: 'Straight', '3rr': 'Snake (third-round reversal)', auction: 'Auction' }[s.draft.type];\n    out.push(draftName + ' draft' + (s.keepers.max ? ', and each team can keep ' + U.plural(s.keepers.max, 'player') : '') + '.');\n    const pw = S.playoffWeeks(s);\n    out.push('The regular season is ' + s.schedule.regularWeeks + ' weeks. The top ' + s.playoffs.teams + ' teams make the playoffs, weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + '.');\n    if (s.lineup.bestBall === 'playoffs') out.push('In the playoffs, your bench counts. At the end of each week your best possible lineup is used, so a bench player who outscored a starter at a spot they can fill takes that spot.');\n    if (s.lineup.bestBall === 'all') out.push('Your bench counts every week. Your best possible lineup is used, so you never have to set a lineup.');\n    out.push(s.lineup.lock === 'week' ? 'Lineups lock when the week’s first game starts.' : 'Each player locks when their game starts. Until then you can change your lineup any time.');\n    const order = { rolling: 'Waiver priority starts in reverse draft order, and whoever gets a player moves to the back of the line.',\n      reverse: 'The waiver order resets each week to the reverse of the standings.',\n      reverseTotal: 'The waiver order resets each week by total points, so the team with the fewest goes first.',\n      faab: 'Waivers use blind bidding: each team has ' + U.money(s.waivers.budget) + ' to spend for the season, and the highest bid wins.' }[s.waivers.type];\n    out.push((s.waivers.days ? 'Dropped players are on waivers for ' + U.plural(s.waivers.days, 'day') + '. ' : '') + order);\n    // the day the week's waivers clear: the new week's day plus the waiver period (a day later if waivers run earlier in\n    // the day than the week rolls over)\n    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];\n    const clearDay = DAYS[(Number(s.league.rolloverDay) + (Number(s.waivers.days) || 0) + (Number(s.waivers.hour) < Number(s.league.rolloverHour) ? 1 : 0)) % 7];\n    if (s.waivers.days) out.push('When a week ends, every player not on a team is on waivers until the ' + clearDay + ' waiver run, so every team gets a fair shot at them.');\n    if (s.waivers.gameLock) out.push('Once a player’s game starts, they’re on waivers until the ' + clearDay + ' waiver run after the week.');\n    if (s.waivers.byeDrop) out.push('If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.');\n    if (s.waivers.byeSwap) out.push('Once a season each, while your kicker or defense is on a bye, you can pick up a stand-in for free. Yours is held for you and comes back with the ' + clearDay + ' waivers after the week.');\n    if (s.waivers.addsPerWeek || s.waivers.addsPerSeason) out.push('Pickup limits: ' + [s.waivers.addsPerWeek ? s.waivers.addsPerWeek + ' a week' : '', s.waivers.addsPerSeason ? s.waivers.addsPerSeason + ' a season' : ''].filter(Boolean).join(' and ') + '.');\n    if (s.trades.allowed) out.push('Trades ' + { none: 'go through as soon as they’re accepted', commish: 'go through once the commissioner approves them', vote: 'can be vetoed by the league: ' + s.trades.vetoVotes + ' votes within ' + s.trades.reviewHours + ' hours' }[s.trades.review] + (s.trades.deadlineWeek ? ', and the deadline is week ' + s.trades.deadlineWeek : '') + '.');\n    else out.push('No trades.');\n    if (s.keepers.max && s.keepers.noRepeat) out.push('You can’t keep your own keeper two years in a row.');\n    if (m.enabled) {\n      const fees = m.keeperFees.length ? ' plus a keeper fee: ' + m.keeperFees.map((f, i) => U.money(f) + (i === 0 ? ' for a keeper or 1st-round pick' : ' for ' + U.ordinal(i + 1))).join(', ') : '';\n      if (m.entry) out.push('Entry is ' + U.money(m.entry) + fees + '.');\n      if (m.moveFee) out.push('Pickups are ' + U.money(m.moveFee) + ' each' + (m.freeMoves ? ' after your first ' + m.freeMoves : '') + '.');\n      if (m.tradeFee) out.push('Trades cost ' + U.money(m.tradeFee) + ' per team.');\n      if (m.weeklyPrize) out.push('The top scorer each week wins ' + U.money(m.weeklyPrize) + '. Ties split it.');\n    }\n    out.push('Total points count every week, playoffs included.');\n    return out;\n  };\n\n  // ---- The League Rules page as short tables, one tab each: [{ id, title, rows: [[label, value]], list? }]. House Rules\n  // (the commissioner's own list, one per line) comes first when there are any. Everything else comes from the settings.\n  LH.houseRules = (s) => String((s.rules || {}).notes || '').split(/\\n+/).map(x => x.trim().replace(/^[-•*]\\s*/, '')).filter(Boolean);\n  LH.rulesTables = (s, teamCount, divisions) => {\n    const m = s.money, tabs = [], and = (l) => l.length > 2 ? l.slice(0, -1).join(', ') + ', and ' + l[l.length - 1] : l.join(' and ');\n    const field = (k) => S.FIELDS.filter(f => f.key === k)[0] || {};\n    const opt = (k) => { const v = U.deepGet(s, k), o = (field(k).options || []).filter(x => String(x[0]) === String(v))[0]; return o ? o[1] : String(v == null ? '' : v); };\n    const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];\n    const hour = (h) => ((Number(h) % 12) || 12) + (Number(h) < 12 ? ' AM' : ' PM');\n    const clearDay = DAYS[(Number(s.league.rolloverDay) + (Number(s.waivers.days) || 0) + (Number(s.waivers.hour) < Number(s.league.rolloverHour) ? 1 : 0)) % 7];\n    const house = LH.houseRules(s);\n    if (house.length) tabs.push({ id: 'house', title: 'House Rules', list: house });\n    // League\n    const pw = S.playoffWeeks(s), divs = Number(divisions) || 0;\n    const league = [['Teams', String(teamCount) + (divs > 1 ? ' in ' + divs + ' divisions' : '')],\n      ['Matchups', 'Head to head every week' + (s.schedule.median ? ', plus a game against the league median' : '')],\n      ['Regular Season', U.plural(s.schedule.regularWeeks, 'week')],\n      ['Schedule', opt('schedule.type')],\n      ['Playoffs', s.playoffs.byDivision && divs > 1 ? 'Top ' + Math.max(1, Math.floor(s.playoffs.teams / divs)) + ' in each division, weeks ' + pw[0] + ' to ' + pw[pw.length - 1] : 'Top ' + s.playoffs.teams + ' teams, weeks ' + pw[0] + ' to ' + pw[pw.length - 1]]];\n    if (s.playoffs.byDivision && divs > 1) league.push(['Title Game', 'The division champions meet']);\n    if (Number(s.playoffs.weeksPerRound) === 2) league.push(['Playoff Rounds', 'Two weeks each (scores add up)']);\n    if (s.playoffs.thirdPlace) league.push(['Third Place', 'A third-place game']);\n    league.push(['Standings Ties', opt('schedule.tiebreak')], ['Playoff Ties', opt('playoffs.tie')], ['Total Points', 'Every week counts, playoffs included']);\n    tabs.push({ id: 'league', title: 'League', rows: league });\n    // Lineup\n    const counts = []; S.starterSlots(s).forEach(k => { const lb = S.slotLabel(s, k), last = counts[counts.length - 1]; if (last && last[0] === lb) last[1]++; else counts.push([lb, 1]); });\n    const lineup = [['Starters', counts.map(x => (x[1] > 1 ? x[1] + ' ' : '') + x[0]).join(', ')], ['Bench', U.plural(s.roster.slots.BN || 0, 'spot')], ['IR', s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'spot') + ' (' + opt('roster.irWho').replace(/^Players marked /, '') + ')' : 'None'],\n      ['Lineups Lock', s.lineup.lock === 'week' ? 'When the week’s first game starts' : 'When each player’s game starts'],\n      ['Bench Counts', { off: 'Never', playoffs: 'In the playoffs (best possible lineup)', all: 'Every week (best possible lineup)' }[s.lineup.bestBall] || 'Never']];\n    const lim = Object.keys(s.roster.limits || {}).filter(k => s.roster.limits[k] > 0);\n    if (lim.length) lineup.push(['Position Limits', lim.map(k => (k === 'DST' ? s.display.dstLabel : k) + ' ' + s.roster.limits[k]).join(', ')]);\n    tabs.push({ id: 'lineup', title: 'Lineup', rows: lineup });\n    // Scoring (the stat tables are drawn by the page; these are the extra rules)\n    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);\n    const scoring = [['Scoring', opt('scoring.preset')]];\n    if (yards.length) scoring.push(['Partial Yards', 'Every ' + and(yards) + ' yard counts']);\n    if (P.kicking) scoring.push(['Field Goals', 'Distance ÷ 10 (a 45-yarder is 4.5)']);\n    if (allowed.length) scoring.push(['Defense Allowed', 'Slides between tiers (' + and(allowed) + ')']);\n    if (P.returns) scoring.push(['Returns', 'Every return yard and tackle counts']);\n    if (LH.scoring.rounds(s.scoring)) scoring.push(['Decimals', (s.scoring.decimals === 2 ? 'Two' : 'One') + ', never rounded up']);\n    tabs.push({ id: 'scoring', title: 'Scoring', rows: scoring });\n    // Moves\n    const moves = [['Waiver Order', { rolling: 'Reverse draft order; whoever gets a player goes to the back', reverse: 'Reverse standings, reset weekly', reverseTotal: 'Reverse total points, reset weekly', faab: 'Blind bidding, ' + U.money(s.waivers.budget) + ' for the season' }[s.waivers.type]],\n      ['Waivers Run', 'Every day at ' + hour(s.waivers.hour) + ' Eastern']];\n    if (s.waivers.days) moves.push(['Dropped Players', 'On waivers for ' + U.plural(s.waivers.days, 'day')], ['After Each Week', 'Everyone available is on waivers until ' + clearDay]);\n    else moves.push(['Waivers', 'None: drops are free agents right away']);\n    if (s.waivers.gameLock) moves.push(['Game Started', 'Free agents go on waivers']);\n    if (s.waivers.byeSwap) moves.push(['Bye-Week Swap', 'K and ' + s.display.dstLabel + ', once a season each, free']);\n    if (s.waivers.byeDrop) moves.push(['Bye-Week Drop', 'First dibs on your K or ' + s.display.dstLabel + ' back']);\n    if (s.waivers.addsPerWeek || s.waivers.addsPerSeason) moves.push(['Pickup Limits', [s.waivers.addsPerWeek ? s.waivers.addsPerWeek + ' a week' : '', s.waivers.addsPerSeason ? s.waivers.addsPerSeason + ' a season' : ''].filter(Boolean).join(', ')]);\n    moves.push(['Trades', s.trades.allowed ? { none: 'Go through when accepted', commish: 'The commissioner approves them', vote: 'The league can veto (' + s.trades.vetoVotes + ' votes in ' + s.trades.reviewHours + ' hours)' }[s.trades.review] : 'Not allowed']);\n    if (s.trades.allowed && s.trades.deadlineWeek) moves.push(['Trade Deadline', 'Week ' + s.trades.deadlineWeek]);\n    tabs.push({ id: 'moves', title: 'Moves', rows: moves });\n    // Draft & Keepers\n    const draft = [['Draft', opt('draft.type') + (s.draft.type === 'auction' ? ' (' + U.money(s.draft.budget) + ' budget)' : '')], ['Draft Order', opt('draft.order')]];\n    if (s.draft.clock) draft.push(['Pick Clock', s.draft.clock + ' seconds']);\n    if (s.keepers.max) {\n      draft.push(['Keepers', U.plural(s.keepers.max, 'player') + ' per team']);\n      draft.push(['Keeper Pick', s.keepers.cost === 'fixed' ? 'Round ' + s.keepers.round : opt('keepers.cost').replace(/^The /, 'The ')]);\n      if (s.keepers.noRepeat) draft.push(['Repeat Keepers', 'Not two years in a row']);\n    }\n    tabs.push({ id: 'draft', title: s.keepers.max ? 'Draft & Keepers' : 'Draft', rows: draft });\n    // Money\n    if (m.enabled) {\n      const money = [];\n      if (m.entry) money.push(['Entry', U.money(m.entry)]);\n      (m.keeperFees || []).forEach((f, i) => { if (f) money.push(['Keeper, Round ' + (i + 1), U.money(f)]); });\n      if (m.moveFee) money.push(['Pickups', U.money(m.moveFee) + ' each' + (m.freeMoves ? ' after your first ' + m.freeMoves : '') + (s.waivers.byeSwap ? ' (the bye-week swap is free)' : '')]);\n      if (m.tradeFee) money.push(['Trades', U.money(m.tradeFee) + ' per team']);\n      if (m.weeklyPrize) money.push(['Weekly High Score', U.money(m.weeklyPrize) + ' (ties split it)']);\n      const pct = (l) => (l || []).filter(Boolean).map((x, i) => U.ordinal(i + 1) + ' ' + x + '%').join(', ');\n      if ((m.payouts.champion || []).some(Boolean)) money.push([s.league.champLabel || 'Championship', pct(m.payouts.champion)]);\n      if ((m.payouts.points || []).some(Boolean)) money.push(['Total Points', pct(m.payouts.points)]);\n      money.push(['Fees Go To', m.feesTo === 'winners' ? 'Half to the champion, half to the total points winner' : 'The prize pot']);\n      tabs.push({ id: 'money', title: 'Money', rows: money, note: 'Prize percentages are of what’s left after the weekly prizes' });\n    }\n    return tabs;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * The app, part 1: talking to the league's Google address, remembering who's signed in, the page frame (header and\n * tabs), the league's look (colors, logo, icons), and moving between pages. Pages register themselves in APP.views.\n */\n(function () {\n  const LH = window.LH, U = LH.util, C = window.LH_CONFIG || {};\n  const APP = window.APP = { views: {}, actions: {}, state: { boot: null, me: null, token: '', busy: false } };\n  // (each demo keeps its own things on the device, so one demo never shows another's league)\n  const KEY = 'lh2_' + ((C.product || {}).id || 'app') + '_' + (C.demo && window.LH_DEMO && window.LH_DEMO.key ? window.LH_DEMO.key + '_' : '');\n  APP.C = C;\n\n  // ---- Saved on this device\n  APP.save = (k, v) => { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} };\n  APP.load = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } };\n  APP.prefs = () => { try { return JSON.parse(localStorage.getItem('lh2_prefs') || '{}'); } catch (e) { return {}; } };\n  APP.setPrefs = (p) => { try { localStorage.setItem('lh2_prefs', JSON.stringify(Object.assign(APP.prefs(), p))); } catch (e) {} APP.applyLook(); };\n\n  // How the app reaches its league:\n  //   on a website: the league's Google address (built in, or given once in the link as ?api=… and remembered)\n  //   served by the league's own Google web app: straight through Google (google.script.run), no address needed\n  //   the demo: a made-up league kept in the page, where nothing is saved\n  const START = window.LH_START || {};\n  APP.selfHosted = !!(window.google && google.script && google.script.run);\n  APP.demo = !!C.demo;\n  // A value from the page's address (?setup=…, ?join=…); the Google web app passes them along in LH_START\n  APP.param = (k) => START[k] || new URLSearchParams(location.search).get(k) || '';\n  if (!APP.selfHosted && APP.param('api')) APP.save('api', APP.param('api'));\n  APP.apiUrl = () => APP.selfHosted ? 'google' : APP.demo ? 'demo' : C.api || APP.load('api') || '';\n  // The app's own address (with the league's Google address in it when it isn't built in, so a phone's home-screen\n  // copy of the app, which keeps its own storage, still knows which league to open)\n  APP.homeUrl = () => APP.selfHosted ? START.home || '' : location.origin + location.pathname + (C.api || APP.demo || !APP.apiUrl() ? '' : '?api=' + encodeURIComponent(APP.apiUrl()));\n  // After a sign-up link has done its job, the address goes back to the plain one\n  APP.cleanUrl = (hash) => { delete START.setup; delete START.join; if (APP.selfHosted || APP.demo) { location.hash = hash; return; } try { history.replaceState(null, '', APP.homeUrl() + hash); } catch (e) { location.hash = hash; } APP.render(); };\n  if (START.go && !location.hash) location.hash = '#' + String(START.go).replace(/^#/, '');\n  // A sign-in is kept on this device (\"Keep me signed in\"), or only until the browser closes\n  const sess = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(KEY + k)); if (v == null) sessionStorage.removeItem(KEY + k); else sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { return null; } };\n  APP.state.token = APP.load('token') || sess('token') || '';\n\n  // ---- Talking to the league\n  const offline = () => new Error('Couldn’t reach the league. Check your internet connection and try again.');\n  APP.send = (req) => {\n    if (APP.demo) return APP.demoAnswer(req);\n    if (APP.selfHosted) return new Promise((resolve, reject) => google.script.run.withSuccessHandler(t => { try { resolve(JSON.parse(t)); } catch (e) { reject(offline()); } }).withFailureHandler(() => reject(offline())).lhApi(JSON.stringify(req)));\n    // A phone often drops the first request after the app comes back on screen (or while it offers to save a\n    // password), so a request that never got through is tried again a second later. Signing in and reading are always\n    // safe to repeat; anything else only when it failed right away (Google never saw it).\n    const post = () => fetch(APP.apiUrl(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) });\n    const t0 = Date.now(), again = RETRY[req.a] || /^(get|list|me|boot)/.test(req.a || '');\n    return post().catch(e => (again || Date.now() - t0 < 3000) ? new Promise(r => setTimeout(r, 1000)).then(post) : Promise.reject(e))\n      .then(r => r.json(), () => { throw offline(); });\n  };\n  const RETRY = { login: 1, me: 1, boot: 1, invitedTeam: 1, setupCheck: 1 };\n  APP.api = (a, body) => {\n    if (!APP.apiUrl()) return Promise.reject(new Error('This app isn’t connected to a league yet.'));\n    return APP.send(Object.assign({ a, t: APP.state.token }, APP.boardKey() ? { k: APP.boardKey() } : {}, body || {}))\n      .then(r => { if (!r.ok) { if (/sign in again/.test(r.error || '')) APP.signedOut(); throw new Error(r.error || 'Something went wrong.'); } return r; });\n  };\n  // The league snapshot: fetch, with a JSONP fallback for browsers that block the normal request\n  const jsonp = (url) => new Promise((resolve, reject) => {\n    const cb = 'lhcb' + Date.now(), s = document.createElement('script');\n    window[cb] = (d) => { resolve(d); delete window[cb]; s.remove(); };\n    s.onerror = () => { reject(new Error('Couldn’t reach the league.')); s.remove(); };\n    s.src = url + (url.indexOf('?') > -1 ? '&' : '?') + 'a=boot&callback=' + cb;\n    document.head.appendChild(s);\n  });\n  // The TV board's own link (#board/key) opens the draft without signing in while the league's public page is off\n  APP.boardKey = () => { const m = /^#board\\/([0-9a-f]{20})$/.exec(location.hash); return m ? m[1] : ''; };\n  APP.refresh = (quiet) => {\n    const url = APP.apiUrl(), bk = APP.boardKey(), q = 'a=boot' + (bk ? '&k=' + bk : '');\n    if (!url) { APP.render(); return Promise.resolve(); }\n    APP.state.busy = true; if (!quiet) APP.paintStatus();\n    const get = APP.selfHosted || APP.demo ? APP.send(bk ? { a: 'boot', k: bk } : { a: 'boot' }) : fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + q, { redirect: 'follow' }).then(r => r.json()).catch(() => jsonp(bk ? url + (url.indexOf('?') > -1 ? '&' : '?') + 'k=' + bk : url));\n    return get\n      .then(d => d && (d.private || d.namesHidden) && APP.state.token ? APP.send({ a: 'boot', t: APP.state.token }) : d)\n      .then(d => { if (d && d.ok) { APP.state.boot = d; APP.state.fetched = Date.now(); APP.save('boot', d); APP.state.err = ''; } else if (d && d.error) APP.state.err = d.error; })\n      .catch(e => { APP.state.err = e.message; })\n      .then(() => APP.state.token ? APP.api('me').then(r => { APP.state.me = r.me; APP.save('me', r.me); }).catch(() => {}) : null)\n      .then(() => APP.logos())\n      .then(() => { APP.state.busy = false; APP.render(); APP.schedule(); APP.makeLogos(); });\n  };\n  // Every minute while games are on, every 5 minutes otherwise (and right away when the app comes back on screen)\n  APP.schedule = () => {\n    clearTimeout(APP._timer);\n    const b = APP.state.boot, live = b && Object.keys((b.nfl || {}).games || {}).some(t => b.nfl.games[t].s === 'in');\n    APP._timer = setTimeout(() => APP.refresh(true), live ? 60000 : 300000);\n  };\n  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (APP.state.fetched || 0) > 45000) APP.refresh(true); });\n\n  // Team logos kept in the league: fetched once per change and saved on this device\n  APP.logos = () => {\n    const b = APP.state.boot, have = APP.load('logos') || {};\n    if (have.v) { APP.state.logos = have.logos; APP.fixLogos(); }\n    if (!b || !b.logoV || have.v === b.logoV) return Promise.resolve();\n    return APP.api('logos').then(r => { APP.state.logos = r.logos; APP.save('logos', { v: r.v, logos: r.logos }); APP.fixLogos(); }).catch(() => {});\n  };\n  // On the commissioner's device: logos that are links to pictures become small icons kept in the league (so ESPN's own\n  // pictures, and sites that block other sites, show for everyone). Runs quietly in the background.\n  APP.makeLogos = () => {\n    if (!APP.isCommish() || APP._making) return;\n    const b = APP.state.boot, tried = APP.load('logoTried') || {}, kept = APP.state.logos || {};\n    // pictures the league keeps at full size (the Google side copies them as they are) get made small too\n    const big = (b.teams || []).filter(t => t.logo && t.logo.type === 'stored' && String(kept[t.id] || '').length > 40000 && tried[t.id] !== 'big' + t.logo.value);\n    const todo = (b.teams || []).filter(t => t.logo && t.logo.type === 'url' && /^https?:/.test(t.logo.value) && tried[t.id] !== t.logo.value);\n    if (!todo.length && !big.length) return;\n    APP._making = true;\n    const icon = (type, b64) => new Promise(resolve => {\n      const img = new Image();\n      img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);\n        c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };\n      img.onerror = () => resolve(null);\n      img.src = 'data:' + type + ';base64,' + b64;\n    });\n    let chain = Promise.resolve(), made = 0;\n    big.forEach(t => { chain = chain.then(() => { const m = String(kept[t.id]).match(/^data:([^;]+);base64,(.*)$/); return m ? icon(m[1], m[2]) : null; })\n      .then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null).catch(() => {}).then(() => { tried[t.id] = 'big' + t.logo.value; APP.save('logoTried', tried); }); });\n    todo.forEach(t => { chain = chain.then(() => APP.api('logoFetch', { team: t.id }).then(r => icon(r.type, r.data)).then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null)\n      .catch(() => {}).then(() => { tried[t.id] = t.logo.value; APP.save('logoTried', tried); })); });\n    chain.then(() => { APP._making = false; if (made) APP.refresh(true); });\n  };\n  APP.signedIn = (r, keep) => {\n    APP.state.token = r.token; APP.state.me = r.me;\n    if (keep === false) { sess('token', r.token); APP.save('token', null); } else { APP.save('token', r.token); sess('token', null); }\n    APP.save('me', r.me);\n  };\n  APP.signedOut = () => { APP.state.token = ''; APP.state.me = null; APP.save('token', null); sess('token', null); APP.save('me', null); };\n\n  // ---- Who am I, and which team am I looking at\n  APP.me = () => APP.state.me;\n  APP.isCommish = () => !!(APP.state.me && APP.state.me.role === 'commish');\n  APP.myTeam = () => {\n    const me = APP.state.me, b = APP.state.boot;\n    if (!me || !b) return null;\n    const pick = APP.load('team');\n    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);\n    return mine.indexOf(pick) > -1 ? pick : mine[0] || null;\n  };\n  APP.team = (id) => (APP.state.boot.teams || []).filter(t => t.id === id)[0] || { id, name: 'Team', logo: null };\n  APP.settings = () => LH.settings.normalize((APP.state.boot || {}).settings);\n  // A league that plays on ESPN: this app shows everything, and moves are made in the ESPN app\n  APP.onEspn = () => APP.settings().league.mode === 'espn';\n  APP.espnNote = (what) => '<div class=\"notice\">Your league plays on ESPN, so ' + what + ' in the ESPN Fantasy app. Changes show up here within a few minutes.</div>';\n\n  // ---- The league's look: colors, light/dark, text size, and its logo as the tab icon and home-screen icon\n  APP.applyLook = () => {\n    const b = APP.state.boot, p = APP.prefs(), root = document.documentElement;\n    const s = b && b.settings ? b.settings : { brand: { color: (C.product || {}).color || '#ffb612', theme: 'auto', textSize: 'normal' } };\n    const theme = p.theme || s.brand.theme || 'auto';\n    if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);\n    if (APP.swapLogos) APP.swapLogos();\n    root.setAttribute('data-size', p.textSize || s.brand.textSize || 'normal');\n    const dark = theme === 'dark' || (theme === 'auto' && !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches));\n    const color = s.brand.color || '#ffb612', bg = dark ? '#161c23' : '#eef1f4';\n    root.style.setProperty('--brand', color);\n    root.style.setProperty('--brand-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));\n    root.style.setProperty('--on-brand', LH.brand.textOn(color));\n    // The league's own color in place of the gold (the gold itself keeps the league site's exact shades)\n    ['--gold', '--gold-text', '--on-gold', '--gold-edge', '--win', '--win-text', '--plan'].forEach(k => root.style.removeProperty(k));\n    if (String(color).toLowerCase() !== '#ffb612') {\n      root.style.setProperty('--gold', color);\n      root.style.setProperty('--gold-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));\n      root.style.setProperty('--on-gold', LH.brand.textOn(color));\n      root.style.setProperty('--gold-edge', LH.brand.mix(color, '#000000', 0.3));\n      // a red league color would make winners look like losers, and a green one would look like \"next week\" on My Team\n      const kind = LH.brand.kind(color);\n      if (kind === 'red') { root.style.setProperty('--win', '#ffb612'); root.style.setProperty('--win-text', dark ? '#ffc53d' : '#8f6200'); }\n      if (kind === 'green') root.style.setProperty('--plan', dark ? '#7fb0f5' : '#2f6fc8');\n    }\n    const meta = document.querySelector('meta[name=\"theme-color\"]'); if (meta) meta.setAttribute('content', bg);\n    if (!b || !b.settings) return;\n    const name = s.league.name, logo = s.brand.logo, short = s.brand.appName || name;\n    document.title = (APP.state.title ? APP.state.title + ' – ' : '') + name;\n    // the built-in icons already show the edition's own logo; only a league with its own logo needs new ones\n    const P = C.product || {};\n    if (C.api && JSON.stringify(logo) === JSON.stringify(P.logo) && color === P.color) return;\n    const href = LH.brand.dataUrl(logo, color);\n    const setLink = (rel, h) => { let l = document.querySelector('link[rel=\"' + rel + '\"]'); if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); } if (l.href !== h) l.href = h; };\n    if (APP._logoFor !== href) {\n      APP._logoFor = href;\n      setLink('icon', href);\n      APP.pngIcon(logo, color, 180).then(png => { if (png) setLink('apple-touch-icon', png); });\n      APP.pngIcon(logo, color, 512).then(png => {\n        const m = { name, short_name: short, start_url: APP.homeUrl(), display: 'standalone', background_color: bg, theme_color: bg, icons: png ? [{ src: png, sizes: '512x512', type: 'image/png' }] : [] };\n        setLink('manifest', URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' })));\n      });\n      const t = document.querySelector('meta[name=\"apple-mobile-web-app-title\"]'); if (t) t.setAttribute('content', short);\n    }\n  };\n  // The logo as a PNG (phones want PNG home-screen icons)\n  APP.pngIcon = (logo, color, size) => new Promise(resolve => {\n    try {\n      const img = new Image(); img.crossOrigin = 'anonymous';\n      img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, size, size); x.drawImage(img, 0, 0, size, size); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };\n      img.onerror = () => resolve(null);\n      img.src = logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(LH.brand.svg(logo, color, size).replace('rx=\"14\"', 'rx=\"0\"'));\n    } catch (e) { resolve(null); }\n  });\n\n  // ---- Pages\n  // Phones: a tab bar at the bottom. Computers: the same pages in the header (no bottom bar), like the league site.\n  const TABS = [['home', 'This Week', 'week'], ['team', 'My Team', 'team'], ['players', 'Players', 'players'], ['standings', 'Standings', 'standings'], ['more', 'More', 'more']];\n  const DESK = [['home', 'This Week'], ['team', 'My Team'], ['players', 'Players'], ['standings', 'Standings'], ['messages', 'Messages'], ['more', 'More']];\n  const OPEN = { login: 1, join: 1, forgot: 1, setup: 1, connect: 1, install: 1, board: 1 };\n  APP.MORE = ['more', 'week', 'wm', 'trades', 'draft', 'activity', 'money', 'settings', 'commish', 'install', 'history', 'rules', 'keepers', 'league'];\n  const SECTION = { m: 'home', teamview: 'standings', points: 'standings', playoffs: 'standings', claims: 'team' };\n  // The public page: anyone not signed in sees these pages (when the league's public page is on), with their own tabs\n  // and a Sign In prompt. An edition can give them its own tabs (publicTabs in its products file).\n  const PUBLIC = { home: 1, m: 1, week: 1, wm: 1, standings: 1, points: 1, playoffs: 1, teamview: 1, money: 1, history: 1, rules: 1, activity: 1, league: 1, keepers: 1 };\n  // (a league on ESPN is always open: its link is the league's page, and only the commissioner signs in)\n  APP.publicOn = () => { const b = APP.state.boot; return !!(b && !b.setup && !b.private && (U.deepGet(b, 'settings.league.public') !== false || U.deepGet(b, 'settings.league.mode') === 'espn')); };\n  APP.visitor = () => !APP.state.token && APP.publicOn();\n  APP.visitorTabs = () => {\n    const b = APP.state.boot || {}, own = (C.product || {}).publicTabs;\n    if (own) return own.filter(t => t[0] !== 'money' || b.money);\n    return [['home', 'This Week', 'week'], ['standings', 'Standings', 'standings']].concat(b.money ? [['money', 'Money', 'money']] : [], [['league', 'League', 'league']]);\n  };\n  const visitorSection = (name) => {\n    const tabs = APP.visitorTabs().map(t => t[0]);\n    if (tabs.indexOf(name) > -1) return name;\n    return { m: 'home', teamview: 'standings', playoffs: 'standings', points: 'standings', week: 'league', wm: 'league', keepers: 'league', money: 'league', history: 'league', rules: 'league', activity: 'league', install: 'league' }[name] || name;\n  };\n  // A back link at the top of each page opened from More (or, for visitors, League). A page opened from a button on\n  // My Team (Add a Player, Trades) goes back to My Team instead, for as long as you stay on it.\n  const backFor = (r, html) => {\n    if (/^<a class=\"back\"/.test(html)) return '';\n    const from = APP.state.from;\n    if (from && from.page === r.name) return APP.back(from.href, from.label);\n    if (APP.visitor()) return r.name !== 'league' && visitorSection(r.name) === 'league' && APP.visitorTabs().every(t => t[0] !== r.name) ? APP.back('#league', 'League') : '';\n    if (!APP.state.token) return '';\n    return r.name !== 'more' && (APP.MORE.indexOf(r.name) > -1 || r.name === 'messages') && !(r.name === 'trades' && r.args[0]) ? APP.back('#more', 'More') : '';\n  };\n  APP.route = () => { const h = location.hash.replace(/^#/, ''); const parts = h.split('/'); return { name: parts[0] || 'home', args: parts.slice(1).map(decodeURIComponent) }; };\n  APP.go = (hash) => { if (location.hash === hash) APP.render(); else location.hash = hash; };\n  // A new page starts at the top; switching between the standings' divisions stays where you are\n  let lastPage = APP.route().name;\n  window.addEventListener('hashchange', () => {\n    APP.closeDialog && APP.closeDialog(); APP.closeCard && APP.closeCard();\n    if (APP.state.from && APP.route().name !== APP.state.from.page) APP.state.from = null;\n    APP.render();\n    // (the TV board's own link opened while the app is already open: load the league again with its key)\n    if (APP.boardKey() && APP.state.boot && APP.state.boot.private) APP.refresh(true);\n    const page = APP.route().name;\n    if (!(page === 'standings' && lastPage === 'standings')) window.scrollTo(0, 0);\n    lastPage = page;\n  });\n  // Things a page does once it's on screen (the Top Scores strip starts moving, long lines get fitted…)\n  APP.after = [];\n  APP.onScreen = (fn) => { APP.after.push(fn); };\n\n  APP.render = () => {\n    const b = APP.state.boot, r = APP.route();\n    APP.applyLook();\n    const el = document.getElementById('app');\n    // what's being typed survives a redraw (a pick arriving while someone searches, a score update…)\n    const typing = (() => { const a = document.activeElement; if (!a || !/^(INPUT|TEXTAREA)$/.test(a.tagName) || !a.name || /checkbox|radio/.test(a.type)) return null; const f = a.form && a.form.getAttribute('data-form'); return { f, name: a.name, value: a.value, s: a.selectionStart, e: a.selectionEnd }; })();\n    const show = (html, tab) => {\n      APP.after = APP.after || []; el.innerHTML = APP.frame(html, tab); const list = APP.after; APP.after = []; list.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (APP.fitAll) APP.fitAll();\n      if (typing) { const box = el.querySelector((typing.f ? 'form[data-form=\"' + typing.f + '\"] ' : '') + '[name=\"' + typing.name + '\"]'); if (box) { box.value = typing.value; try { box.focus({ preventScroll: true }); box.setSelectionRange(typing.s, typing.e); } catch (e) {} } }\n    };\n    const qsSetup = APP.param('setup');\n    if (qsSetup && r.name !== 'setup') { location.hash = '#setup/' + qsSetup; return; }\n    APP.after = [];\n    if (!APP.apiUrl() && r.name !== 'setup') return show(APP.views.connect());\n    // the draft's TV board: the whole screen, no header or tabs, nobody signed in\n    if (r.name === 'board') {\n      document.body.classList.add('tv-on');\n      // (a league with its public page off: the board needs its own link from the draft room, or a sign-in on this screen)\n      if (b && b.private && !APP.state.token) APP.state.afterLogin = location.hash;\n      el.innerHTML = b && b.private ? '<div class=\"tv\"><div class=\"tv-shut\"><h1>' + U.esc(U.deepGet(b, 'settings.league.name') || 'The League') + '</h1><p>This league’s page is only for its members. Open the TV Board Link from the commissioner’s draft room, or sign in on this screen.</p><a class=\"btn gold\" href=\"#login\">Sign In</a></div></div>'\n        : b ? APP.views.board() : '<div class=\"tv\"><div class=\"loading\"><span class=\"spin\"></span>Loading the league…</div></div>';\n      if (APP.fitAll) APP.fitAll(); return;\n    }\n    document.body.classList.remove('tv-on');\n    if (!b && !OPEN[r.name]) return show(APP.state.err ? '<div class=\"err\">' + U.esc(APP.state.err) + '</div><button class=\"btn gold\" data-act=\"reload\">Try Again</button>' : '<div class=\"loading\"><span class=\"spin\"></span>Loading the league…</div>');\n    if (b && b.setup && r.name !== 'setup') return show(APP.title('Almost Ready') + '<p class=\"sub intro\">This league hasn’t been created yet. In the spreadsheet, click League, then Set Up, to create it.</p>');\n    APP.state.loginShown = false;\n    if (!APP.state.token && !OPEN[r.name] && !(APP.publicOn() && PUBLIC[r.name])) {\n      if (r.name !== 'login') APP.state.afterLogin = location.hash;\n      APP.state.loginShown = true;\n      return show(APP.views.login(r.name));\n    }\n    if (b && b.private) return show('<div class=\"loading\"><span class=\"spin\"></span>Loading the league…</div>');\n    if (APP.state.me && APP.state.me.mustChange && r.name !== 'settings') return show(APP.views.mustChange());\n    // Backup Mode with the app turned off: a note (and the public sheet, when there is one) instead, except for the\n    // commissioner, who keeps the app to manage it\n    if (b && b.backup && b.backup.on && !b.backup.app && !APP.isCommish() && !OPEN[r.name]) return show(APP.views.backupNote());\n    const view = APP.views[r.name] || APP.views.home;\n    let html;\n    APP.state.title = ''; APP.state.pastWk = 0;\n    APP.state.cta = APP.visitor() && !!PUBLIC[r.name] && !APP.onEspn();\n    try { html = view.apply(null, r.args); html = backFor(r, html) + html; } catch (e) { console.error(e); html = '<div class=\"err\">This page had a problem: ' + U.esc(e.message) + '</div>'; }\n    // (a page that starts with a back link instead, like a matchup or a team: the Sign In goes beside that link)\n    if (APP.state.cta) { const m = /^<a class=\"back\"[^>]*>[\\s\\S]*?<\\/a>/.exec(html); if (m) html = '<div class=\"backrow\">' + m[0] + ctaHtml() + '</div>' + html.slice(m[0].length); }\n    APP.state.cta = false;\n    show(html, APP.visitor() ? visitorSection(r.name) : SECTION[r.name] || (APP.MORE.indexOf(r.name) > -1 ? 'more' : r.name));\n  };\n  const unreadCount = () => { const u = (APP.state.me || {}).unread || {}; return (u.board || 0) + (u.dms || 0); };\n  const dot = (n) => n ? '<span class=\"dot\" aria-label=\"' + n + ' new\">' + (n > 99 ? '99+' : n) + '</span>' : '';\n  APP.frame = (inner, tab) => {\n    const b = APP.state.boot, s = b && b.settings, P = C.product || {};\n    const color = s ? s.brand.color : P.color;\n    const logo = s ? s.brand.logo : P.logo;\n    const name = s ? s.league.name : P.name || 'League';\n    const signed = !!(APP.state.token && b && !b.setup && !b.private), visitor = !signed && APP.visitor(), VT = visitor ? APP.visitorTabs() : null;\n    const n = signed && !(s && s.league.mode === 'espn') ? unreadCount() : 0;\n    const wk = b && b.week, draftLive = b && b.draft && b.draft.status === 'live';\n    // (a league with its public page off shows only its name until someone signs in, so no week either)\n    const title = !b || b.setup || b.private ? '' : draftLive ? 'Draft' : wk && wk.shown ? 'Week ' + wk.shown : 'Offseason';\n    const updated = b && b.at && !b.private ? 'Updated ' + APP.ago(b.at) : '';\n    const cur = (t) => tab === t ? ' aria-current=\"page\"' : '';\n    const desk = signed ? '<nav class=\"desk-nav\" aria-label=\"Pages\">' + DESK.map(t => '<a href=\"#' + t[0] + '\"' + cur(t[0]) + '>' + t[1] + (t[0] === 'messages' ? dot(n) : '') + '</a>').join('') + '</nav>'\n      : visitor ? '<nav class=\"desk-nav\" aria-label=\"Pages\">' + VT.map(t => '<a href=\"#' + t[0] + '\"' + cur(t[0]) + '>' + t[1] + '</a>').join('') + '</nav>' : '';\n    const bar = visitor ? '<nav class=\"tabbar\" aria-label=\"Pages\">' + VT.map(t => '<a href=\"#' + t[0] + '\"' + (tab === t[0] ? ' aria-current=\"page\"' : '') + '>' + APP.icon(t[2]) + t[1] + '</a>').join('') + '</nav>'\n      : signed ? '<nav class=\"tabbar\" aria-label=\"Pages\">' + TABS.map(t => '<a href=\"#' + t[0] + '\"' + (tab === t[0] || (t[0] === 'more' && tab === 'messages') ? ' aria-current=\"page\"' : '') + '>' + APP.icon(t[2]) + t[1] + (t[0] === 'more' ? dot(n) : '') + '</a>').join('') + '</nav>' : '';\n    const bk = b && b.backup, boss = APP.isCommish();\n    const banner = APP.demo ? '<div class=\"banner\"><p><span>A demo with a made-up league. Nothing you change is saved.</span>' + (P.docsUrl ? '<a href=\"' + U.esc(P.docsUrl) + '\" target=\"_blank\" rel=\"noopener\">Set Up Your Own League</a>' : '') + '</p></div>'\n      : APP.state.err && b ? '<div class=\"banner\"><p><span>Couldn’t reach the league. Showing the scores from ' + U.esc(U.when(b.at)) + '.' + (boss && !APP.onEspn() ? ' If this lasts, you can run the league from your spreadsheet’s Backup Mode tab.' : '') + '</span><button type=\"button\" data-act=\"reload\">Try Again</button></p></div>'\n      // the public page in Backup Mode, with the app still running (turned off, the Backup Mode note says it all)\n      : visitor && bk && bk.on && bk.app && !APP.state.loginShown ? '<div class=\"banner bk\"><p><span>Backup Mode: the commissioner is running the league from a spreadsheet for now, so moves are paused.</span></p></div>'\n      // Backup Mode: everyone sees that moves are paused; the commissioner gets a way to it\n      : bk && bk.on && signed && (bk.app || boss) && !(boss && /^#commish\\/backup/.test(location.hash)) ? '<div class=\"banner bk\"><p><span>' + (boss ? 'Backup Mode is on: you’re running the league from the spreadsheet.' : 'Backup Mode: the commissioner is running the league from a spreadsheet for now, so moves are paused.') + '</span>' +\n        (boss ? '<a href=\"#commish/backup\">Backup Mode</a>' : bk.url ? '<a href=\"' + U.esc(bk.url) + '\" target=\"_blank\" rel=\"noopener\">Public Sheet</a>' : '') + '</p></div>' : '';\n    const short = (s && s.brand.appName) || P.shortName || name;\n    APP.onScreen(APP.fitBrand);\n    return '<header class=\"top\"><div class=\"top-in\"><a class=\"brand\" href=\"#home\" aria-label=\"' + U.esc(name) + ' home\"><img class=\"lg\" alt=\"\" src=\"' + U.esc(LH.brand.dataUrl(logo, color)) + '\">' +\n      '<div class=\"wordmark\" data-full=\"' + U.esc(name) + '\" data-short=\"' + U.esc(short) + '\">' + U.esc(name) + '<span>Fantasy Football' + (s && s.league.season ? ' ’' + String(s.league.season).slice(-2) : '') + '</span></div></a>' + desk +\n      (title ? '<div class=\"status\" id=\"status\" aria-live=\"polite\"><b>' + U.esc(title) + '</b><small>' + U.esc(updated) + '</small></div>' : '<div class=\"status\"></div>') +\n      (b && !b.setup ? '<button class=\"refresh' + (APP.state.busy ? ' busy' : '') + '\" type=\"button\" data-act=\"reload\" aria-label=\"Refresh\">' + APP.icon('refresh') + '</button>' : '') + '</div></header>' +\n      banner + '<main id=\"main\">' + inner + '</main>' + bar;\n  };\n  APP.paintStatus = () => { const btn = document.querySelector('.refresh'); if (btn) btn.classList.add('busy'); };\n  // The league's name fits the header: narrower letters, then smaller ones, then the short name\n  APP.fitBrand = () => {\n    const w = document.querySelector('.wordmark'); if (!w || !w.firstChild) return;\n    const full = w.getAttribute('data-full') || '', short = w.getAttribute('data-short') || full;\n    w.firstChild.nodeValue = full; w.style.fontSize = ''; w.style.fontStretch = '';\n    // measured exactly: a name that's part of a pixel too wide already loses its last letters to \"...\"\n    const fits = () => { const r = document.createRange(); r.selectNodeContents(w.firstChild); return r.getBoundingClientRect().width <= w.getBoundingClientRect().width + 0.05; };\n    if (fits()) return;\n    let stretch = 125, size = parseFloat(getComputedStyle(w).fontSize);\n    while (!fits() && stretch > 80) { stretch -= 3; w.style.fontStretch = stretch + '%'; }\n    while (!fits() && size > 14) { size -= 0.5; w.style.fontSize = size + 'px'; }\n    if (!fits() && short !== full) { w.firstChild.nodeValue = short; w.style.fontSize = ''; w.style.fontStretch = ''; }\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fitB); APP._fitB = setTimeout(APP.fitBrand, 120); });\n  // A page's title with its note under it, and a section heading with its note under it (a list of notes is a line each)\n  // A list in plain English, with the Oxford comma: \"a\", \"a and b\", \"a, b, and c\"\n  APP.and = (list) => { const a = (list || []).filter(Boolean).map(String); return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]; };\n  // The public page's Sign In: the button, with a small \"Managers\" before it where there's room\n  const ctaHtml = () => '<div class=\"cta\"><span>Managers</span><a class=\"btn sm gold\" href=\"#login\">Sign In</a></div>';\n  const cta = () => { if (!APP.state.cta) return ''; APP.state.cta = false; return ctaHtml(); };\n  const notes = (note) => { const n = [].concat(note || []).filter(Boolean).map(U.esc).join('<br>'); return n ? '<p class=\"lede\">' + n + '</p>' : ''; };\n  // (on the public page, the first title also gets the Sign In for managers, in the empty space at its right)\n  APP.title = (h, note) => { const c = cta(); return '<div class=\"ph' + (c ? ' has-cta' : '') + '\"><h1>' + U.esc(h) + '</h1>' + c + notes(note) + '</div>'; };\n  // A team's own page starts with its logo beside its name, with a note under the name\n  // (its Sign In, on the public page, goes beside the back link above it, so a long team name keeps the whole line)\n  APP.head = (logo, h, note) => '<div class=\"tw th\">' + logo + '<div><h1>' + U.esc(h) + '</h1>' + notes(note) + '</div></div>';\n  APP.section = (h, note, tag) => '<div class=\"sh\"><' + (tag || 'h2') + (tag === 'h3' ? ' class=\"subhead\"' : '') + '>' + U.esc(h) + '</' + (tag || 'h2') + '>' + notes(note) + '</div>';\n\n  // ---- Clicks: data-go=\"#page\" moves, data-act=\"name\" runs APP.actions[name](element)\n  document.addEventListener('click', (e) => {\n    const go = e.target.closest('[data-go]');\n    // (data-from=\"#team|My Team\": the page it opens gets a back link to where you came from)\n    if (go) {\n      e.preventDefault();\n      const to = go.getAttribute('data-go'), from = go.getAttribute('data-from');\n      if (from) { const f = from.split('|'); APP.state.from = { page: to.replace(/^#/, '').split('/')[0], href: f[0], label: f[1] }; }\n      APP.go(to); return;\n    }\n    const act = e.target.closest('[data-act]');\n    if (act && APP.actions[act.getAttribute('data-act')]) { e.preventDefault(); APP.actions[act.getAttribute('data-act')](act, e); }\n  });\n  document.addEventListener('submit', (e) => {\n    const f = e.target.closest('form[data-form]');\n    if (f && APP.forms[f.getAttribute('data-form')]) { e.preventDefault(); APP.forms[f.getAttribute('data-form')](f); }\n  });\n  document.addEventListener('change', (e) => { const c = e.target.closest('[data-change]'); if (c && APP.actions[c.getAttribute('data-change')]) APP.actions[c.getAttribute('data-change')](c, e); });\n  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && APP.closeDialog) APP.closeDialog(); });\n  APP.forms = {};\n  APP.actions.reload = () => APP.refresh();\n\n  // ---- The demo: answers from the made-up league kept in the page (demo-data.js); changes aren't saved\n  APP.demoAnswer = (req) => {\n    const D = window.LH_DEMO || { answers: {} }, A = D.answers || {}, a = req.a, copy = (x) => JSON.parse(JSON.stringify(x));\n    const ok = (x) => Promise.resolve(Object.assign({ ok: true }, copy(x)));\n    if (a === 'boot') return ok(Object.assign({}, A.boot, { at: Date.now() }));\n    if (a === 'login' || a === 'me') return ok({ token: 'demo', me: (A.me || {}).me });\n    if (a === 'dm') return ok({ with: req.with, msgs: (D.dms || {})[req.with] || [] });\n    if (a === 'week') return (D.weeks || {})[req.week] ? ok(D.weeks[req.week]) : Promise.resolve({ ok: false, error: 'That week isn’t in this demo.' });\n    if (a === 'players') {\n      let list = D.players || [];\n      if (req.pos) list = list.filter(p => p.pos === req.pos);\n      if (req.q) list = list.filter(p => p.n.toLowerCase().indexOf(String(req.q).toLowerCase()) > -1);\n      if (req.show !== 'all') list = list.filter(p => p.status === 'free' || p.status === 'waivers');\n      list = list.slice().sort((x, y) => (U.num(y.proj) - U.num(x.proj)) || (U.num(y.own) - U.num(x.own)));\n      return ok({ players: list.slice(0, 80) });\n    }\n    if (a === 'logout') return ok({});\n    if (A[a]) return ok(A[a]);\n    return Promise.resolve({ ok: false, error: 'This is a demo, so changes aren’t saved. Set up your own league to try everything for real.' });\n  };\n\n  // ---- Start\n  APP.start = () => {\n    if (APP.demo && !APP.state.token && !(window.LH_DEMO || {}).visitor) { APP.state.token = 'demo'; APP.state.me = ((window.LH_DEMO || {}).answers || {}).me ? window.LH_DEMO.answers.me.me : null; }\n    const saved = APP.load('boot');\n    if (saved && saved.ok) { APP.state.boot = saved; APP.state.me = APP.load('me'); }\n    APP.render();\n    APP.refresh(true);\n    if ('serviceWorker' in navigator && (location.protocol === 'https:' || window.LH_TEST_SW) && !APP.selfHosted && !APP.demo) {\n      const sw = navigator.serviceWorker, had = !!sw.controller;\n      // A new version of the app shows up the first time it's opened: when it takes over, the page loads again, once\n      // (not while someone is typing or has a box open: then it shows the next time the app is opened)\n      sw.addEventListener('controllerchange', () => {\n        if (!had || APP._swReloaded) return;\n        const el = document.activeElement, typing = el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el.value || '').length;\n        if (typing || document.querySelector('.dlg')) return;\n        APP._swReloaded = true; location.reload();\n      });\n      // ...and an app left open on a phone looks for a new version each time it comes back to the front\n      sw.register('sw.js').then(reg => { document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }); }).catch(() => {});\n    }\n  };\n  const once = () => { if (APP._started) return; APP._started = true; APP.start(); };\n  document.addEventListener('DOMContentLoaded', once);\n  if (document.readyState !== 'loading') setTimeout(once, 0);\n})();\n\n;\n/*\n * The app, part 2: shared pieces, in the same look as the league site. Icons, dialogs, short messages, team logos,\n * manager names, player lines (\"245 YDS, 2 TD\"), game lines (\"@JAX 17-24 Q3 4:12\"), injury tags, and buttons that show\n * they're working.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP;\n  const esc = U.esc;\n  APP.esc = esc;\n\n  const S = 'fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"';\n  const I = {\n    week: '<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\" ' + S + '/><path d=\"M12 5v14M3 12h4M17 12h4\" ' + S + '/>',\n    team: '<circle cx=\"12\" cy=\"8\" r=\"4\" ' + S + '/><path d=\"M4 21c1-4 4-6 8-6s7 2 8 6\" ' + S + '/>',\n    players: '<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\" ' + S + '/><path d=\"M15.5 15.5L21 21\" ' + S + '/>',\n    standings: '<path d=\"M8 6h13M8 12h13M8 18h13\" ' + S + '/><path d=\"M3.5 6h.01M3.5 12h.01M3.5 18h.01\" ' + S + '/>',\n    points: '<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\" ' + S + '/>',\n    playoffs: '<path d=\"M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5\" ' + S + '/>',\n    money: '<path d=\"M12 2v20\" ' + S + '/><path d=\"M17 6.5c0-1.9-2.2-3-5-3s-5 1.3-5 3.3c0 4.7 10 2.4 10 7.3 0 2-2.2 3.4-5 3.4s-5.2-1.2-5.2-3.2\" ' + S + '/>',\n    league: '<path d=\"M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z\" ' + S + '/><path d=\"M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3\" ' + S + '/>',\n    messages: '<path d=\"M4 5h16v11H8l-4 4z\" ' + S + '/>',\n    more: '<circle cx=\"5\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/><circle cx=\"19\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/>',\n    draft: '<rect x=\"5\" y=\"4\" width=\"14\" height=\"17\" rx=\"2\" ' + S + '/><path d=\"M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3\" ' + S + '/>',\n    refresh: '<path d=\"M20 12a8 8 0 1 1-2.34-5.66\" ' + S + '/><path d=\"M20 4v5h-5\" ' + S + '/>',\n    close: '<path d=\"M6 6l12 12M18 6L6 18\" ' + S + '/>',\n    back: '<path d=\"M15 6l-6 6 6 6\" ' + S + '/>',\n    chev: '<path d=\"M9 6l6 6-6 6\" ' + S + ' stroke-width=\"2.2\"/>',\n    lock: '<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\" fill=\"currentColor\"/><path d=\"M8 11V8a4 4 0 0 1 8 0v3\" ' + S + '/>',\n    up: '<path d=\"M6 15l6-6 6 6\" ' + S + ' stroke-width=\"2.4\"/>',\n    down: '<path d=\"M6 9l6 6 6-6\" ' + S + ' stroke-width=\"2.4\"/>',\n    send: '<path d=\"M4 12l16-8-6 16-3-7z\" ' + S + '/>',\n    check: '<circle cx=\"12\" cy=\"12\" r=\"9\" ' + S + '/><path d=\"M8 12.5l2.6 2.6L16 9.5\" ' + S + '/>',\n    info: '<circle cx=\"12\" cy=\"12\" r=\"9\" ' + S + '/><path d=\"M12 11v5M12 7.6v.01\" ' + S + ' stroke-width=\"2.4\"/>',\n    clear: '<circle cx=\"12\" cy=\"12\" r=\"10\" fill=\"currentColor\"/><path d=\"M8.5 8.5l7 7M15.5 8.5l-7 7\" fill=\"none\" stroke=\"var(--panel)\" stroke-width=\"2.2\" stroke-linecap=\"round\"/>',\n    tv: '<rect x=\"3\" y=\"5\" width=\"18\" height=\"12\" rx=\"2\" ' + S + '/><path d=\"M8 21h8M12 17v4\" ' + S + '/>'\n  };\n  APP.icon = (n, cls) => '<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"' + (cls ? ' class=\"' + cls + '\"' : '') + '>' + (I[n] || '') + '</svg>';\n  APP.back = (href, label) => '<a class=\"back\" href=\"' + href + '\">' + APP.icon('back') + esc(label) + '</a>';\n\n  // ---- Numbers, like the league site: \"103.7\", \"1,181.3\", \"$250\"\n  // Points use the league's decimal places (1 unless it picked 2). Points scored are never rounded up; projections and\n  // averages go to the nearest. A projection that has caught up with the points scored (his game is over) shows the\n  // same number, so a finished 12.38 never reads \"Proj. 12.4\" beside \"12.3\".\n  let decOf = null, dec = 1;\n  APP.dec = () => { const b = APP.state.boot; if (b !== decOf) { decOf = b; dec = Number(U.deepGet(b, 'settings.scoring.decimals')) === 2 ? 2 : 1; } return dec; };\n  APP.pts = (x) => U.pts(x, APP.dec());\n  APP.projPts = (x, actual) => actual != null && Math.abs(U.num(x) - U.num(actual)) < 1e-6 ? APP.pts(actual) : U.pts(x, APP.dec(), true);\n  // how far apart two scores are, from the numbers as shown\n  APP.ptsGap = (a, b) => U.pts(U.floorTo(a, APP.dec()) - U.floorTo(b, APP.dec()), APP.dec(), true);\n  APP.money = (x, signed) => {\n    const n = Math.round((Number(x) || 0) * 100) / 100, a = Math.abs(n);\n    const s = '$' + a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });\n    if (signed) return (n < 0 ? '−' : n > 0 ? '+' : '') + s;\n    return (n < 0 ? '−' : '') + s;\n  };\n  APP.plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);\n  APP.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };\n  APP.ago = (ms) => {\n    if (!ms) return '';\n    const s = Math.max(0, (Date.now() - ms) / 1000);\n    if (s < 60) return 'just now';\n    if (s < 3600) return Math.floor(s / 60) + ' min ago';\n    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';\n    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });\n  };\n\n  // ---- Messages and dialogs\n  // A message that slides up from the bottom (above the tabs): wide enough to read, left-aligned, with an icon.\n  // It stays longer when it says more; tapping it closes it.\n  APP.toast = (msg, kind) => {\n    document.querySelectorAll('.toast').forEach(t => t.remove());\n    const text = String(msg || ''), bad = kind === 'error' || (!kind && /n’t|not |can’t|isn’t|wasn’t|couldn’t|only |already|too many|try again|stays put|until next week/i.test(text));\n    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' warn' : ''); t.setAttribute('role', bad ? 'alert' : 'status');\n    t.innerHTML = APP.icon(bad ? 'info' : 'check', 'ti') + '<span>' + esc(text) + '</span>';\n    t.addEventListener('click', () => t.remove());\n    document.body.appendChild(t);\n    setTimeout(() => t.remove(), Math.min(9000, 3200 + text.length * 45));\n  };\n  APP.dialog = (title, body, opts) => {\n    APP.closeDialog();\n    const d = document.createElement('div'); d.id = 'dlg';\n    d.innerHTML = '<div class=\"dlg-bg\" data-act=\"closeDialog\"></div><div class=\"dlg' + (opts && opts.cls ? ' ' + opts.cls : '') + '\" role=\"dialog\" aria-modal=\"true\" aria-label=\"' + esc(title) + '\" tabindex=\"-1\">' +\n      '<button class=\"pc-x\" type=\"button\" data-act=\"closeDialog\" aria-label=\"Close\">' + APP.icon('close') + '</button><h2>' + esc(title) + '</h2>' + body + '</div>';\n    document.body.appendChild(d); document.body.style.overflow = 'hidden';\n    const f = d.querySelector('input:not([type=hidden]),select,textarea');\n    if (f && !(opts && opts.noFocus)) setTimeout(() => f.focus(), 30); else d.querySelector('.dlg').focus({ preventScroll: true });\n    return d.querySelector('.dlg');\n  };\n  APP.closeDialog = () => { const d = document.getElementById('dlg'); if (d) d.remove(); document.body.style.overflow = ''; };\n  APP.actions.closeDialog = () => APP.closeDialog();\n  // \"Are you sure?\" in plain words; resolves true or false\n  APP.confirm = (title, text, yes, danger) => new Promise(resolve => {\n    APP.dialog(title, '<p>' + text + '</p><div class=\"btns\"><button class=\"btn ' + (danger ? 'danger' : 'gold') + '\" id=\"dlgYes\">' + esc(yes || 'Yes') + '</button><button class=\"btn\" id=\"dlgNo\">Cancel</button></div>', { noFocus: true });\n    document.getElementById('dlgYes').onclick = () => { APP.closeDialog(); resolve(true); };\n    document.getElementById('dlgNo').onclick = () => { APP.closeDialog(); resolve(false); };\n  });\n  // Runs a request with the button showing it's working; shows the result (or the plain error) and refreshes\n  APP.run = (btn, a, body, ok) => {\n    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class=\"spin\"></span>'; }\n    return APP.api(a, body).then(r => { if (ok !== false) APP.toast(typeof ok === 'string' ? ok : (r.message || 'Done.')); return APP.refresh(true).then(() => r); })\n      .catch(e => { APP.toast(e.message); throw e; })\n      .finally(() => { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } });\n  };\n  APP.formData = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = v; }); return o; };\n\n  // ---- Teams, managers and logos\n  // A team's logo; without one (or if its picture doesn't load) its initials fill the same space, so names line up\n  APP.logo = (team, cls) => {\n    const b = APP.state.boot, s = b.settings, B = LH.brand, t = typeof team === 'string' ? APP.team(team) : (team || {});\n    const c = 'tl' + (cls ? ' ' + cls : ''), lg = t.logo;\n    const initials = '<span class=\"' + c + ' tlx\" aria-hidden=\"true\">' + esc(B.initials(t.name)) + '</span>';\n    if (!lg) return cls === 'xs' ? '' : initials;\n    let src = '';\n    if (lg.type === 'stored') src = darkSrc(t.id, (APP.state.logos || {})[t.id] || '');\n    else src = B.dataUrl(lg, s.brand.color);\n    if (!src) return cls === 'xs' ? '' : initials;\n    const fb = cls === 'xs' ? 'this.remove()' : 'var s=document.createElement(\\'span\\');s.className=\\'' + c + ' tlx\\';s.setAttribute(\\'aria-hidden\\',\\'true\\');s.textContent=this.getAttribute(\\'data-i\\');this.replaceWith(s)';\n    return '<img class=\"' + c + '\" src=\"' + esc(src) + '\" alt=\"\" loading=\"lazy\" data-i=\"' + esc(B.initials(t.name)) + '\"' + (lg.type === 'stored' ? ' data-lg=\"' + esc(t.id) + '\"' : '') + ' onerror=\"' + fb + '\">';\n  };\n  // ---- Logos on a plain white square: in dark mode the white square would stand out, so it comes out. The near-white\n  // reached from the logo's edges turns clear, and the light pixels at the logo's own edge keep only the part that\n  // isn't white. Only logos whose edges are nearly all white change, and only if what's left shows up on a dark page.\n  // Kept on this device, so the right one shows at once.\n  const DARK_KEY = 'lh_logos_dark_v1', sig = (src) => src.length + ':' + src.slice(-48), darkDone = {};\n  let darkSaved = {};\n  try { darkSaved = JSON.parse(localStorage.getItem(DARK_KEY) || '{}') || {}; } catch (e) { darkSaved = {}; }\n  APP.isDark = () => { const t = document.documentElement.getAttribute('data-theme'); return t ? t === 'dark' : !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches); };\n  const darkSrc = (id, src) => { if (!src || !APP.isDark()) return src; const d = darkDone[id] || darkSaved[id]; return d && d.sig === sig(src) && d.url ? d.url : src; };\n  const unwhite = (src, cb) => {\n    const img = new Image();\n    img.onload = () => {\n      let out = '';\n      try {\n        const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;\n        const cx = cv.getContext('2d');\n        cx.drawImage(img, 0, 0, N, N);\n        const im = cx.getImageData(0, 0, N, N), a = im.data;\n        const light = (q, t) => a[q + 3] > 128 && a[q] >= t && a[q + 1] >= t && a[q + 2] >= t;\n        const edge = [];\n        for (let k = 0; k < N; k++) edge.push(k, (N - 1) * N + k, k * N, k * N + N - 1);\n        if (edge.filter(e => light(e * 4, 236)).length / edge.length >= 0.7) {\n          const bg = new Uint8Array(N * N), st = edge.slice();\n          let cut = 0;\n          while (st.length) {\n            const p = st.pop(); if (bg[p] || !light(p * 4, 250)) continue;\n            bg[p] = 1; cut++;\n            const x = p % N, y = (p / N) | 0;\n            if (x) st.push(p - 1); if (x < N - 1) st.push(p + 1); if (y) st.push(p - N); if (y < N - 1) st.push(p + N);\n          }\n          for (let p = 0; p < N * N; p++) {\n            const q = p * 4, x = p % N, y = (p / N) | 0;\n            if (bg[p]) { a[q + 3] = 0; continue; }\n            if (!((x && bg[p - 1]) || (x < N - 1 && bg[p + 1]) || (y && bg[p - N]) || (y < N - 1 && bg[p + N])) || !light(q, 150)) continue;\n            const al = Math.min(1, 1.6 * Math.max(255 - a[q], 255 - a[q + 1], 255 - a[q + 2]) / 255);\n            for (let i = 0; i < 3; i++) a[q + i] = Math.max(0, Math.min(255, Math.round((a[q + i] - (1 - al) * 255) / Math.max(al, 0.01))));\n            a[q + 3] = Math.round(a[q + 3] * al);\n          }\n          let vis = 0, tot = 0;\n          for (let p = 0; p < N * N; p++) { const q = p * 4; if (a[q + 3] < 128) continue; tot++; if (0.2126 * a[q] + 0.7152 * a[q + 1] + 0.0722 * a[q + 2] > 70) vis++; }\n          if (cut > N * N * 0.08 && tot && vis / tot > 0.3) { cx.putImageData(im, 0, 0); out = cv.toDataURL('image/png'); }\n        }\n      } catch (e) { out = ''; }\n      cb(out);\n    };\n    img.onerror = () => cb('');\n    img.src = src;\n  };\n  APP.fixLogos = () => Object.keys(APP.state.logos || {}).forEach(id => {\n    const src = APP.state.logos[id], sg = src && sig(src);\n    if (!src || (darkDone[id] && darkDone[id].sig === sg)) return;\n    darkDone[id] = { sig: sg, url: '' };\n    unwhite(src, url => {\n      darkDone[id] = { sig: sg, url };\n      try { const keep = {}; Object.keys(darkDone).forEach(k => { if (darkDone[k].url) keep[k] = darkDone[k]; }); localStorage.setItem(DARK_KEY, JSON.stringify(keep)); } catch (e) {}\n      APP.swapLogos();\n    });\n  });\n  // Every team logo on the page shows the right picture for light or dark mode\n  APP.swapLogos = () => {\n    document.querySelectorAll('img[data-lg]').forEach(im => {\n      const id = im.getAttribute('data-lg'), u = darkSrc(id, (APP.state.logos || {})[id] || '');\n      if (u && im.getAttribute('src') !== u) im.setAttribute('src', u);\n    });\n    document.querySelectorAll('img[data-nfl]').forEach(im => { const u = APP.nflSrc(im.getAttribute('data-nfl')); if (im.getAttribute('src') !== u) im.setAttribute('src', u); });\n  };\n  if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: light)'); if (mq.addEventListener) mq.addEventListener('change', () => APP.swapLogos()); }\n  APP.mname = (n) => esc(n || '');\n  APP.mgr = (team) => { const t = APP.team(team); return t.manager ? '<div class=\"mg\">' + esc(t.manager) + '</div>' : ''; };\n  APP.manager = APP.mgr;\n  APP.teamCell = (team, cls) => '<div class=\"tw\">' + APP.logo(team, cls || 'sm') + '<div><div class=\"tn\">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div>';\n\n  // ---- Players\n  APP.player = (id) => (APP.state.boot.players || {})[id] || (APP.state.extraPlayers && APP.state.extraPlayers[id]) || ((APP.state.me || {}).players || {})[id] || { n: 'Player ' + id, pos: '', tm: '' };\n  // The same, with its id (for pictures)\n  APP.playerWithId = (id) => Object.assign({ id: Number(id) }, APP.player(id));\n  APP.pos = (pos) => LH.settings.posLabel(APP.settings(), pos);\n  APP.slot = (key) => LH.settings.slotLabel(APP.settings(), key);\n  APP.isDef = (p) => p && (p.pos === 'DST' || p.pos === 'DEF' || /D\\/ST$/.test(String(p.n || '')));\n  const INJ = { O: 'Out', D: 'Doubtful', Q: 'Questionable', IR: 'Injured Reserve', SSPD: 'Suspended', DTD: 'Day to Day' };\n  // Every injury tag is red (Q, D, O, IR, SSPD alike)\n  APP.injTag = (inj) => inj ? '<span class=\"inj\" title=\"' + esc(INJ[inj] || inj) + '\">' + esc(inj === 'SSPD' ? 'SUSP' : inj) + '</span>' : '';\n  // A player's picture in a round frame (his NFL team's logo for a defense); ESPN's pictures have no background\n  // big: true for the player card's picture, 'xl' for the TV pick pop-up's\n  APP.photoUrl = (p, big) => {\n    if (!p) return '';\n    const xl = big === 'xl';\n    if (APP.isDef(p)) return p.tm ? APP.nflSrc(p.tm, xl ? 300 : big ? 152 : 80) : '';\n    return Number(p.id) > 0 ? 'https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/' + Number(p.id) + '.png&w=' + (xl ? 350 : big ? 208 : 110) + '&h=' + (xl ? 254 : big ? 152 : 80) : '';\n  };\n  APP.photo = (p, cls, big) => { const u = APP.photoUrl(p, big); return '<span class=\"phc' + (APP.isDef(p) ? ' def' : '') + (cls ? ' ' + cls : '') + '\" aria-hidden=\"true\">' + (u ? '<img src=\"' + esc(u) + '\" alt=\"\" loading=\"lazy\" referrerpolicy=\"no-referrer\" onerror=\"this.remove()\">' : '') + '</span>'; };\n  // An NFL team's logo from ESPN's image server (ESPN's dark-page versions in dark mode, so the Giants and Jets show up)\n  APP.nflSrc = (tm, px) => 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/' + (APP.isDark() ? '500-dark' : '500') + '/' + String(tm).toLowerCase() + '.png&w=' + (px || 40) + '&h=' + (px || 40);\n  // The small one after a player's name\n  APP.nflLogo = (tm, cls) => { if (!tm || tm === 'FA') return ''; return '<img class=\"nfl' + (cls ? ' ' + cls : '') + '\" src=\"' + esc(APP.nflSrc(tm)) + '\" data-nfl=\"' + esc(tm) + '\" alt=\"' + esc(tm) + '\" title=\"' + esc(tm) + '\" loading=\"lazy\" referrerpolicy=\"no-referrer\" onerror=\"this.remove()\">'; };\n  APP.injName = (inj) => INJ[inj] || inj;\n  APP.injShort = (inj) => inj === 'SSPD' ? 'SUSP' : inj;\n  // A player's injury report from ESPN (status, injury, estimated return), read straight from ESPN by the browser\n  const injAsk = {};\n  APP.injuryReport = (id) => injAsk[id] || (injAsk[id] = fetch('https://site.api.espn.com/apis/common/v3/sports/football/nfl/athletes/' + Number(id))\n    .then(r => r.ok ? r.json() : null).then(d => {\n      const i = d && d.athlete && (d.athlete.injuries || [])[0], x = (i && i.details) || {};\n      return i && i.status && i.status !== 'Active' ? { status: i.status, type: x.type && x.type !== 'Not Specified' ? x.type : '', back: x.returnDate || '' } : null;\n    }).catch(() => null));\n  // A player's season so far: ESPN's actual stats added up, in this league's scoring, and his average a game\n  const seaAsk = {};\n  APP.seasonLine = (id) => {\n    if (seaAsk[id]) return seaAsk[id];\n    const s = APP.settings(), yr = Number(s.league.season);\n    const filter = { filterIds: { value: [Number(id)] }, filterStatsForSourceIds: { value: [0] }, filterStatsForSplitTypeIds: { value: [0] }, filterStatsForExternalIds: { value: [yr] } };\n    return (seaAsk[id] = fetch('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + yr + '/players?view=kona_player_info', { headers: { 'X-Fantasy-Filter': JSON.stringify(filter) } })\n      .then(r => r.ok ? r.json() : null).then(d => {\n        const x = (d || [])[0], st = x && (x.stats || []).filter(z => Number(z.statSourceId) === 0 && Number(z.statSplitTypeId) === 0 && Number(z.seasonId) === yr)[0];\n        if (!st || !st.stats) return null;\n        // the season's stats added up (a defense's tiers as ESPN counts them: games in each tier)\n        const pts = LH.scoring.points(st.stats, s.scoring, true), gp = Number(st.stats[210]) || 0;\n        return { sp: pts, sa: gp ? U.round(pts / gp, 2) : null };\n      }).catch(() => null));\n  };\n  APP.short = (n, pos) => { n = String(n || ''); if (pos === 'DST') return n.replace(/\\s*D\\/ST$/, ''); const p = n.split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : n; };\n  // The player's NFL game this week, like the league site: { o: '@JAX', t: 'Sun 1:00 PM', s: 'pre'|'in'|'post', d: 'Q3 4:12', sc: [17, 24] }, 'BYE', or null\n  APP.nflGame = (tm) => {\n    const b = APP.state.boot, games = (b.nfl || {}).games || {};\n    if (!tm || tm === 'FA') return null;\n    const g = games[tm];\n    if (!g) return 'BYE';\n    // (a game the NFL hasn't given a time yet: its day, then TBD)\n    return { o: (g.home ? 'vs ' : '@') + g.opp, t: g.tbd ? U.when(g.at).replace(/,?\\s*\\d{1,2}:\\d\\d\\s*[AP]M$/, '') + ' TBD' : U.when(g.at), s: g.s, d: g.s === 'post' && !g.d ? 'Final' : g.d, sc: g.sc };\n  };\n  const units = (list, sep) => list.filter(Boolean).map(u => '<span class=\"nw\">' + esc(u) + '</span>').join(sep);\n  // \"Sun 1:00 PM @JAX\" before the game, \"17-24 Q3 4:12 @JAX\" during it, \"17-24 Final @JAX\" after it (his team's\n  // score first)\n  APP.gameLine = (g) => {\n    if (typeof g === 'string' && g !== 'BYE') g = APP.nflGame(g);\n    if (!g || g === 'BYE') return g ? 'Bye' : '';\n    if (g.s === 'pre') return units([g.t, g.o], ' ');\n    const score = g.sc && (g.s === 'in' || /^Final/.test(g.d || '')) ? g.sc[0] + '-' + g.sc[1] : '';\n    return units([score, g.d, g.o], ' ');\n  };\n  // The stat line once a player has played: QB \"245 YDS, 2 TD, 1 INT\"; RB/WR/TE \"82 YDS, 1 TD\"; K \"3/3 FG, 2/2 XP\"; DEF \"245 YA, 2 SACK, 1 INT\"\n  APP.statLine = (pos, x) => {\n    if (!x) return '';\n    const v = (id) => Number(x[id]) || 0;\n    const yds = (n, unit) => { n = Math.round(n * 10) / 10; return (n < 0 ? '−' + Math.abs(n) : n) + ' ' + (unit || 'YDS'); };\n    const out = [];\n    if (pos === 'DST') { if (x[127] != null) out.push(yds(v(127), 'YA')); if (v(99)) out.push(v(99) + ' SACK'); if (v(95)) out.push(v(95) + ' INT'); if (v(96)) out.push(v(96) + ' FR'); if (x[120] != null && v(120) === 0) out.push('0 PA'); }\n    else if (pos === 'K') { if (v(84)) out.push(v(83) + '/' + v(84) + ' FG'); if (v(87)) out.push(v(86) + '/' + v(87) + ' XP'); }\n    else if (pos === 'QB') { out.push(yds(v(3))); if (v(4)) out.push(v(4) + ' TD'); if (v(20)) out.push(v(20) + ' INT'); if (v(25)) out.push(v(25) + ' RUSH TD'); }\n    else { out.push(yds(v(24) + v(42))); if (v(25) + v(43)) out.push((v(25) + v(43)) + ' TD'); }\n    return units(out, ', ');\n  };\n  // Under a player's points: his projection before the game, the live projection during it, \"Final\" after it\n  APP.projNum = (p) => p.started && Number(p.r) > 0 ? LH.live.player(p) : U.num(p.p);\n  // Joins a line's pieces with commas, but never right after a period (\"Sam T. 4-7, 9th\", not \"Sam T., 4-7, 9th\")\n  APP.joinLine = (parts) => parts.filter(Boolean).reduce((out, x, i) => out + (i ? (/\\.$/.test(out) ? ' ' : ', ') : '') + x, '');\n  APP.projLine = (p) => p.started ? (Number(p.r) > 0 ? 'Proj. ' + APP.projPts(LH.live.player(p), p.a) : 'Final') : 'Proj. ' + APP.projPts(p.p || 0);\n})();\n\n;\n/*\n * The app, part 3: This Week (Top Scores and every matchup, in the league site's own look), a matchup with both\n * lineups side by side and the win probability, the player card, and another team's roster.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, V = LH.live, esc = U.esc;\n  const NFL = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears',\n    CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans',\n    IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders',\n    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets',\n    PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans',\n    WSH: 'Washington Commanders', FA: 'Free Agent' };\n  APP.NFL = NFL;\n  // Matchup colors, the same six as the league site: your own matchup is first and black (yellow in dark mode),\n  // then the rest in schedule order\n  const COLORS = ['var(--mc-black)', '#cc0000', '#3d85c6', '#6aa84f', '#8e7cc3', '#e69138'];\n  const ordered = () => {\n    const my = APP.myTeam(), games = (APP.state.boot.games || []).slice();\n    return games.sort((x, y) => ((y.a === my || y.b === my) - (x.a === my || x.b === my)));\n  };\n  const KIND = { final: 'Championship', third: 'Third Place', bracket: 'Playoffs', consolation: 'Consolation' };\n  const NBSP = ' ';\n\n  const score = (id) => (APP.state.boot.scores || {})[id] || { actual: 0, proj: 0, starters: [], bench: [] };\n  // A matchup's link: this week's, or (on a past week's page) that week's\n  const mHref = (a, b) => (APP.state.pastWk ? '#wm/' + APP.state.pastWk + '/' : '#m/') + esc(a) + (b ? '/' + esc(b) : '');\n  // A team is final once every starter's game is over (or the week has been closed)\n  const isDone = (sc) => !!sc.final || !!sc.done;\n  APP.scoreOf = score;\n  // (a score the commissioner typed in during Backup Mode is settled: its players don't move it)\n  APP.winProb = (a, b) => V.winProb({ actual: a.actual, proj: a.proj, final: isDone(a), starters: a.manual ? [] : (a.starters || []).filter(p => p.id) }, { actual: b.actual, proj: b.proj, final: isDone(b), starters: b.manual ? [] : (b.starters || []).filter(p => p.id) });\n  const record = (id) => { const r = (APP.state.boot.standings || []).filter(x => x.id === id)[0]; return r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') : ''; };\n  const results = (A, B) => {\n    if (isDone(A) && isDone(B)) { const ra = A.actual > B.actual ? 'win' : A.actual < B.actual ? 'lose' : 'tie'; return [ra, ra === 'win' ? 'lose' : ra === 'lose' ? 'win' : 'tie', true]; }\n    return [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];\n  };\n  // A green up arrow (or red down arrow) beside a team's projection when its starters, as played so far, are 10 or\n  // more points above (or below) the projections they started the week with. Lineup changes don't move it: each\n  // starter is compared with his own original projection.\n  const liveOf = (p) => { const g = APP.nflGame(p.tm); if (g && g !== 'BYE' ? g.s === 'post' : p.started && Number(p.r) === 0) return U.num(p.a); return (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p); };\n  APP.trendOf = (sc) => (sc && sc.starters || []).filter(p => p && p.id).reduce((t, p) => t + liveOf(p) - U.num(p.p), 0);\n  APP.trend = (sc) => { const d = APP.trendOf(sc); return d >= 10 ? '<span class=\"trend up\" title=\"' + APP.projPts(d) + ' above the starters’ projections\">▲</span>' : d <= -10 ? '<span class=\"trend down\" title=\"' + APP.projPts(-d) + ' below the starters’ projections\">▼</span>' : ''; };\n  const noteFor = (sc, r) => r === 'win' ? 'Win' : r === 'lose' ? 'Loss' : r === 'tie' ? 'Tie' : isDone(sc) ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual);\n  const noteHtml = (sc, r) => esc(noteFor(sc, r)) + (/^(win|lose|tie)$/.test(r) || isDone(sc) ? '' : APP.trend(sc));\n  const gameLabel = (g) => g.kind && g.kind !== 'regular' ? (g.kind === 'bracket' && g.round ? g.round : KIND[g.kind] || g.round || '') : '';\n  const colorOf = (g) => COLORS[Math.max(0, ordered().indexOf(g)) % COLORS.length];\n\n  // ---- This Week\n  // One team's line in a matchup: its logo, its name over the manager, and its score over its projection (or the result)\n  const sideRow = (id, sc, res) => {\n    const t = APP.team(id);\n    return '<div class=\"side ' + res + '\">' + APP.logo(id) + '<div class=\"who\"><div class=\"tn\">' + esc(t.name) + '</div><div class=\"mg\">' + (esc(t.manager) || NBSP) + '</div></div>' +\n      '<div class=\"pts\"><div class=\"score\">' + APP.pts(sc.actual) + '</div><div class=\"note\">' + noteHtml(sc, res) + '</div></div></div>';\n  };\n  const matchCard = (g) => {\n    const A = score(g.a), B = score(g.b), r = results(A, B), k = gameLabel(g);\n    return '<a class=\"card match\" href=\"' + mHref(g.a, g.b) + '\" style=\"--mc:' + colorOf(g) + '\" aria-label=\"Matchup details for ' + esc(APP.team(g.a).name + ' vs ' + APP.team(g.b).name) + '\">' +\n      (k ? '<div class=\"mk\">' + esc(k) + '</div>' : '') + sideRow(g.a, A, r[0]) + '<div class=\"vs\"></div>' + sideRow(g.b, B, r[1]) + '</a>';\n  };\n  // When a list's longest name doesn't fit, every name in that list gets narrower letters (then smaller ones)\n  // together, so rows keep one size and one look. (Measured exactly: part of a pixel over still shows \"...\")\n  const over = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05; };\n  APP.fitGroup = (els, minStretch, minScale, lastStretch) => {\n    els = els.filter(el => el.clientWidth > 0);\n    els.forEach(el => { el.style.fontSize = el.style.fontStretch = ''; });\n    if (!els.some(over)) return;\n    let stretch = 100, size = parseFloat(getComputedStyle(els[0]).fontSize);\n    const floor = size * minScale, set = () => els.forEach(el => { el.style.fontStretch = stretch + '%'; el.style.fontSize = size + 'px'; });\n    while (els.some(over) && stretch > minStretch) { stretch -= 3; set(); }\n    while (els.some(over) && size > floor) { size -= 0.5; set(); }\n    // a small phone and a very long name: narrower still, before anything is cut off\n    while (els.some(over) && stretch > (lastStretch || minStretch)) { stretch -= 2; set(); }\n  };\n  // Each list on the page is fitted on its own: [the list, the lines in it]\n  const FIT = [['.matches', '.side .tn'], ['.matches', '.side .mg'], ['.mh', '.mh-side .tn'], ['.mh', '.mh-side .mg'], ['.mh', '.mh-side .note'], ['.tbl', '.tn'], ['.tbl', '.mg'],\n    ['.race-list', '.who .tn'], ['.klist', '.who .tn'], ['.klist', '.who .mg'], ['.people', '.tw .tn'], ['.people', '.tw .mg'], ['.status-list', '.tn'], ['.weeks', '.wk .v'], ['.bracket', '.bteam .nm'], ['.seasons', '.season-cols li .t'],\n    ['.list:not(.says)', '.item .tn'], ['.list:not(.says)', '.item .t2'], ['.cmg-list', '.tn']];\n  // Selectors on one line: when they don't fit, their buttons get less padding, then narrower letters, then smaller\n  // ones (all of them together); only if that isn't enough do they go onto a second line\n  const fitSegs = (root) => root.querySelectorAll('.segs').forEach(row => {\n    const btns = [].slice.call(row.querySelectorAll('button')), fits = () => row.scrollWidth <= row.clientWidth + 1;\n    const clear = () => btns.forEach(b => { b.style.padding = b.style.fontStretch = b.style.fontSize = ''; });\n    row.classList.remove('wrap'); clear();\n    if (fits()) return;\n    let pad = 14, stretch = 100, size = 14;\n    const set = () => btns.forEach(b => { b.style.padding = '7px ' + pad + 'px'; b.style.fontStretch = stretch + '%'; b.style.fontSize = size + 'px'; });\n    while (!fits() && pad > 7) { pad -= 1; set(); }\n    while (!fits() && stretch > 76) { stretch -= 3; set(); }\n    while (!fits() && pad > 5) { pad -= 1; set(); }\n    while (!fits() && size > 13) { size -= 0.5; set(); }\n    while (!fits() && stretch > 64) { stretch -= 2; set(); }\n    if (!fits()) { clear(); row.classList.add('wrap'); }\n  });\n  // after every page draw\n  APP.fitAll = () => {\n    const root = document.getElementById('main'); if (!root) return;\n    FIT.forEach(f => root.querySelectorAll(f[0]).forEach(box => APP.fitGroup([].slice.call(box.querySelectorAll(f[1])), 80, 0.86, 64)));\n    fitSegs(root);\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fitC); APP._fitC = setTimeout(APP.fitAll, 150); });\n  // the league's font arrives after the first draw: fit again with it\n  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { APP.fitAll(); if (APP.fitBrand) APP.fitBrand(); });\n  // Top Scores: every team in a strip that slides on its own, by projection (by score once every team is final)\n  const topScores = (ids) => {\n    const all = ids.every(id => isDone(score(id)));\n    const order = ids.slice().sort((x, y) => all ? score(y).actual - score(x).actual : score(y).proj - score(x).proj);\n    const copy = (hidden) => order.map((id, i) => '<a class=\"tk\" draggable=\"false\" href=\"' + mHref(id) + '\"' + (hidden ? ' tabindex=\"-1\" aria-hidden=\"true\"' : '') + '>' +\n      '<span class=\"tk-r\">' + (i + 1) + '.' + APP.logo(id, 'xs') + '</span><span class=\"tk-n\">' + esc(APP.team(id).name) + '</span><span class=\"tk-s\"><b>' + APP.pts(score(id).actual) + '</b>' +\n      (isDone(score(id)) ? '' : ' (Proj: ' + APP.projPts(score(id).proj, score(id).actual) + APP.trend(score(id)) + ')') + '</span></a>').join('');\n    APP.onScreen(APP.tickerStart);\n    return APP.section('Top Scores', all ? 'Sorted by score' : 'Sorted by projection') + '<div class=\"card ticker\" id=\"ticker\"><div class=\"tk-track\">' + copy(false) + copy(true) + '</div></div>';\n  };\n  const offseason = () => {\n    const b = APP.state.boot, br = b.bracket, h = (b.history || [])[0], d = b.draft || {};\n    const parts = [];\n    if (br && br.champion) parts.push('<div class=\"card empty\"><p><b>' + esc(b.league.season) + ' Champion: ' + esc(APP.team(br.champion).name) + '</b></p>' + (APP.team(br.champion).manager ? '<p class=\"sub\">' + esc(APP.team(br.champion).manager) + '</p>' : '') + '</div>');\n    else if (h && (h.champion || [])[0]) parts.push('<div class=\"card empty\"><p><b>' + esc(h.season) + ' Champion: ' + esc(h.champion[0].manager || h.champion[0].team) + '</b></p>' + (h.champion[0].manager ? '<p class=\"sub\">' + esc(h.champion[0].team) + '</p>' : '') + '</div>');\n    if (d.when) parts.push('<div class=\"card empty\"><p><b>Draft: ' + esc(U.when(d.when, { date: true })) + '</b></p><p class=\"sub\"><a class=\"link\" href=\"#draft\">Go to the Draft</a></p></div>');\n    if (!parts.length) parts.push('<div class=\"card empty\"><p><b>No games this week.</b></p><p class=\"sub\">Scores and matchups show up here when the season starts.</p></div>');\n    return '<div class=\"matches\">' + parts.join('') + '</div>';\n  };\n  APP.views.home = () => {\n    const b = APP.state.boot, wk = b.week, s = APP.settings();\n    if (!wk.shown) return APP.title(wk.current === null && Object.keys(b.results || {}).length ? 'Season Over' : 'Offseason', b.league.season + ' Season') + offseason();\n    const held = wk.current && wk.shown !== wk.current;\n    let html = APP.title('Week ' + wk.shown, wk.playoff ? 'Playoffs' : 'Regular Season');\n    // before the draft (nobody has players yet): when it is, and the way in\n    const d = b.draft || {}, drafted = Object.keys(b.rosters || {}).some(t => (b.rosters[t] || []).length);\n    if (!drafted && d.status !== 'done') html += '<div class=\"card empty\" style=\"margin-bottom:14px\"><p><b>' + (d.status === 'live' ? 'The draft is on now' : d.when ? 'Draft: ' + esc(U.when(d.when, { date: true })) : 'The draft hasn’t been scheduled yet') + '</b></p><p class=\"sub\"><a class=\"link\" href=\"#draft\">' + (d.status === 'live' ? 'Join the Draft' : 'Go to the Draft') + '</a></p></div>';\n    if (held && s.display.holdLastWeek) html += '<div class=\"notice\">Final scores. Week ' + wk.current + ' shows here ' + U.DOW[s.display.holdDay] + ' at ' + ((s.display.holdHour % 12) || 12) + ' ' + (s.display.holdHour < 12 ? 'AM' : 'PM') + '.</div>';\n    if (wk.bestBall) html += '<div class=\"notice\">Your bench counts this week. At the end of the week, your best possible lineup is used.</div>';\n    const games = ordered();\n    const ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));\n    if (ids.some(id => score(id).actual > 0 || score(id).proj > 0)) html += topScores(ids);\n    if (games.length) html += APP.section('Matchups', 'Click matchup for further details') + '<div class=\"matches\">' + games.map(matchCard).join('') + '</div>';\n    else html += '<div class=\"card empty\"><p><b>No matchups this week.</b></p></div>';\n    return html;\n  };\n\n  // ---- Any week of the season (Past Weeks, and My Team's week picker), asked for when it's needed. A finished week\n  // never changes, so it's kept; any other is asked for again after a minute.\n  APP.state.weeks = APP.state.weeks || {};\n  APP.weekData = (w, team) => {\n    const k = w + ':' + (team || ''), have = APP.state.weeks[k];\n    if (have && have.d && !have.d.error && (have.d.final || Date.now() - have.at < 60000)) return have.d;\n    if (have && have.d && have.d.error) return have.d;\n    if (!have || !have.asking) {\n      APP.state.weeks[k] = Object.assign({}, have || {}, { asking: true });\n      APP.api('week', team ? { week: w, team } : { week: w })\n        .then(d => { APP.state.weeks[k] = { d, at: Date.now() }; Object.assign(APP.state.boot.players || {}, d.players || {}); APP.render(); })\n        .catch(e => { APP.state.weeks[k] = { d: { error: e.message }, at: Date.now() }; APP.render(); });\n    }\n    return (have && have.d) || null;\n  };\n  // Draws a page as if that week were the one on This Week: its lineups, scores, matchups and NFL games\n  APP.withWeek = (d, fn) => {\n    const b = APP.state.boot, outer = !APP.state.realBoot;\n    if (outer) APP.state.realBoot = b;\n    APP.state.boot = Object.assign({}, b, { scores: d.scores || {}, games: d.games || [], nfl: Object.assign({}, b.nfl, { games: d.nfl || {} }),\n      week: Object.assign({}, b.week, { shown: d.week, playoff: d.playoff, bestBall: d.bestBall }), players: Object.assign({}, b.players, d.players) });\n    try { return fn(); } finally { APP.state.boot = b; if (outer) APP.state.realBoot = null; }\n  };\n  // The week the page on screen shows (for a player card opened from it)\n  APP.inShownWeek = (fn) => {\n    const r = APP.route(), w = r.name === 'week' || r.name === 'wm' ? APP.state.pastWk : r.name === 'team' ? APP.state.teamWk : 0;\n    const d = w && (APP.state.weeks[w + ':'] || APP.state.weeks[w + ':' + APP.myTeam()] || {}).d;\n    return d && d.scores ? APP.withWeek(d, fn) : fn();\n  };\n  const finishedWeeks = () => Object.keys(APP.state.boot.results || {}).map(Number).filter(w => (APP.state.boot.finals || {})[w] || w < (APP.state.boot.week.current || 99)).sort((a, b) => a - b);\n  const loading = '<div class=\"loading\"><span class=\"spin\"></span>Loading the week…</div>';\n  const failed = (d) => '<div class=\"err\">' + esc(d.error) + '</div><button class=\"btn\" data-act=\"weekRetry\">Try Again</button>';\n  APP.actions.weekRetry = () => { Object.keys(APP.state.weeks).forEach(k => { if (APP.state.weeks[k].d && APP.state.weeks[k].d.error) delete APP.state.weeks[k]; }); APP.render(); };\n  // ---- Past Weeks: a finished week's Top Scores and matchups, like This Week, marked Final\n  APP.views.week = (wArg) => {\n    const weeks = finishedWeeks(), s = APP.settings();\n    APP.state.pastWk = 0;\n    if (!weeks.length) return APP.title('Past Weeks') + '<div class=\"card empty\"><p><b>No finished weeks yet.</b></p><p class=\"sub\">Each week shows up here once it’s final.</p></div>';\n    const w = weeks.indexOf(Number(wArg)) > -1 ? Number(wArg) : weeks[weeks.length - 1], i = weeks.indexOf(w);\n    const nav = '<div class=\"wknav\"><button type=\"button\" class=\"wkstep\" data-go=\"#week/' + (weeks[i - 1] || w) + '\"' + (i ? '' : ' disabled') + ' aria-label=\"Earlier week\">' + APP.icon('back') + '</button>' +\n      '<label class=\"wkpick past\"><span class=\"wkv\" aria-hidden=\"true\">Week ' + w + '</span><select data-change=\"weekGo\" aria-label=\"Week\">' + weeks.slice().reverse().map(x => '<option value=\"' + x + '\"' + (x === w ? ' selected' : '') + '>Week ' + x + '</option>').join('') + '</select></label>' +\n      '<button type=\"button\" class=\"wkstep nx\" data-go=\"#week/' + (weeks[i + 1] || w) + '\"' + (i < weeks.length - 1 ? '' : ' disabled') + ' aria-label=\"Later week\">' + APP.icon('back') + '</button></div>';\n    // \"Week 13 Final\" in the heading, Final in grey at the same size\n    const head = APP.title('Week ' + w, w > s.schedule.regularWeeks ? 'Playoffs' : 'Regular Season').replace('<h1>Week ' + w + '</h1>', '<h1>Week ' + w + ' <span class=\"h1-tag\">Final</span></h1>') + nav;\n    const d = APP.weekData(w);\n    if (!d) return head + loading;\n    if (d.error) return head + failed(d);\n    APP.state.pastWk = w;\n    return head + APP.withWeek(d, () => {\n      const games = ordered(), ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));\n      return (ids.length ? topScores(ids) : '') + (games.length ? APP.section('Matchups', 'Click matchup for further details') + '<div class=\"matches\">' + games.map(matchCard).join('') + '</div>' : '<div class=\"card empty\"><p><b>No matchups that week.</b></p></div>');\n    });\n  };\n  APP.actions.weekGo = (el) => APP.go('#week/' + el.value);\n  // A past week's matchup (or a team's lineup that week)\n  APP.views.wm = (wArg, a, bId) => {\n    const w = Number(wArg), d = APP.weekData(w);\n    APP.state.pastWk = 0;\n    if (!d) return APP.back('#week/' + w, 'Week ' + w) + loading;\n    if (d.error) return APP.back('#week/' + w, 'Week ' + w) + failed(d);\n    APP.state.pastWk = w;\n    return APP.withWeek(d, () => APP.views.m(a, bId));\n  };\n\n  // ---- Ticker motion: slides on its own and pauses while touched (phones) or while the mouse is over it (computers),\n  // then resumes a few seconds later. Phones swipe it; computers scroll it sideways. With reduced motion it only moves by hand.\n  const SPEED = 30, RESUME = 3000;\n  const tk = { el: null, track: null, w: 0, pos: 0, vel: 0, last: 0, raf: 0, drag: null, hover: false, focus: false, resumeAt: 0, noClick: false };\n  const reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);\n  APP.tickerStart = () => {\n    const el = document.getElementById('ticker');\n    if (!el) { tk.el = null; return; }\n    if (el !== tk.el) { tk.el = el; tk.track = el.firstChild; bind(el); }\n    tk.drag = null; tk.hover = false; tk.focus = false; tk.vel = 0;\n    const items = tk.track.children, half = items.length / 2;\n    tk.w = half ? items[half].offsetLeft - items[0].offsetLeft : 0;\n    el.scrollLeft = 0; paint();\n    if (!tk.raf) { tk.last = 0; tk.raf = requestAnimationFrame(frame); }\n  };\n  const paint = () => { if (!tk.w || !tk.track) return; const x = ((tk.pos % tk.w) + tk.w) % tk.w; tk.track.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)'; };\n  const frame = (t) => {\n    tk.raf = 0;\n    if (!tk.el || !tk.el.isConnected) return;\n    const dt = tk.last ? Math.min(0.05, (t - tk.last) / 1000) : 0;\n    tk.last = t;\n    if (!tk.drag) {\n      if (Math.abs(tk.vel) > 20) { tk.pos += tk.vel * dt; tk.vel *= Math.pow(0.04, dt); }\n      else if (!reduced && !APP.prefs().still && !tk.hover && !tk.focus && Date.now() >= tk.resumeAt) tk.pos += SPEED * dt;\n    }\n    paint();\n    tk.raf = requestAnimationFrame(frame);\n  };\n  const bind = (el) => {\n    const hold = () => { tk.resumeAt = Date.now() + RESUME; };\n    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; tk.drag = { id: e.pointerId, x: e.clientX, pos: tk.pos, lastX: e.clientX, lastT: e.timeStamp, moved: 0 }; tk.vel = 0; tk.noClick = false; });\n    el.addEventListener('pointermove', (e) => {\n      const g = tk.drag; if (!g || e.pointerId !== g.id) return;\n      const dx = e.clientX - g.x;\n      if (!g.captured && Math.abs(dx) > 5) { g.captured = true; try { el.setPointerCapture(e.pointerId); } catch (err) {} }\n      if (!g.captured) return;\n      g.moved = Math.max(g.moved, Math.abs(dx));\n      const dtm = e.timeStamp - g.lastT;\n      if (dtm > 0) tk.vel = 0.8 * (-(e.clientX - g.lastX) / dtm * 1000) + 0.2 * tk.vel;\n      g.lastX = e.clientX; g.lastT = e.timeStamp; tk.pos = g.pos - dx; paint();\n    });\n    const end = (e) => { const g = tk.drag; if (!g || e.pointerId !== g.id) return; tk.drag = null; tk.noClick = g.moved > 5; if (e.type === 'pointercancel' || e.timeStamp - g.lastT > 90) tk.vel = 0; hold(); };\n    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);\n    el.addEventListener('click', (e) => { if (tk.noClick) { e.preventDefault(); e.stopPropagation(); tk.noClick = false; } }, true);\n    el.addEventListener('wheel', (e) => {\n      let dx = e.deltaX, dy = e.deltaY;\n      if (e.shiftKey && !dx) { dx = dy; dy = 0; }\n      if (Math.abs(dx) <= Math.abs(dy)) return;\n      e.preventDefault(); tk.vel = 0; tk.pos += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1); paint(); hold();\n    }, { passive: false });\n    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tk.hover = true; });\n    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tk.hover = false; hold(); } });\n    el.addEventListener('focusin', (e) => { let kb = false; try { kb = e.target.matches(':focus-visible'); } catch (err) {} const a = kb && e.target.closest('.tk'); if (a) { tk.focus = true; el.scrollLeft = 0; tk.pos = a.offsetLeft - 12; paint(); } });\n    el.addEventListener('focusout', () => { if (tk.focus) { tk.focus = false; hold(); } });\n  };\n\n  // ---- A matchup: both lineups side by side, spot by spot\n  APP.PCARDS = [];\n  const gameOf = (p) => APP.nflGame(p.tm);\n  const doneOf = (p, g) => g && g !== 'BYE' ? g.s === 'post' : !!p.started && Number(p.r) === 0;\n  // Under the points: the projection before kickoff and after the game, the live projection during it\n  const projOf = (p, g) => (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p);\n  const cells = (p, sideCls, team) => {\n    if (!p || !p.id) return { who: '<div class=\"pl none ' + sideCls + '\"><div class=\"pn\">Empty</div><div class=\"pg\">' + NBSP + '</div><div class=\"ps\">' + NBSP + '</div></div>',\n      pts: '<div class=\"pp ' + sideCls + '\"><b class=\"dash\">–</b><small>' + NBSP + '</small></div>' };\n    const g = gameOf(p), line = APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '';\n    const cls = sideCls + (doneOf(p, g) ? ' done' : '');\n    const i = APP.PCARDS.push({ id: p.id, p, team }) - 1;\n    // the name, then his NFL team's logo, then any injury tag; the position is already in the middle column\n    return {\n      who: '<div class=\"pl ' + cls + '\" data-pc=\"' + i + '\" role=\"button\" tabindex=\"0\" aria-label=\"' + esc(p.n) + ': player details\"><div class=\"pn\"><span class=\"pnn\">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +\n        '<div class=\"pg' + (g && g.s === 'in' ? ' on' : '') + '\">' + (line || NBSP) + '</div><div class=\"ps\">' + (stats || '–') + '</div></div>',\n      pts: '<div class=\"pp ' + cls + '\" data-pc=\"' + i + '\">' + (p.started ? '<b>' + APP.pts(p.a) + '</b>' : '<b class=\"dash\">–</b>') + '<small>' + APP.projPts(projOf(p, g), p.started ? p.a : null) + '</small></div>'\n    };\n  };\n  const rows = (listA, listB, ta, tb) => {\n    let out = '';\n    for (let i = 0; i < Math.max(listA.length, listB.length); i++) {\n      const a = listA[i], b = listB[i], L = cells(a, 'L', ta), R = cells(b, 'R', tb);\n      const sk = (a && a.slot) || (b && b.slot) || 'BN';\n      out += '<div class=\"lr\">' + L.who + L.pts + '<div class=\"sl\">' + esc(sk === 'BN' ? 'BE' : APP.slot(sk)) + '</div>' + R.pts + R.who + '</div>';\n    }\n    return out;\n  };\n  // Shrinks any line that doesn't fit its column, then narrows its letters, so every player keeps exactly four lines\n  APP.fitLines = () => {\n    document.querySelectorAll('.lr .pl > div').forEach(el => {\n      el.style.fontSize = el.style.fontStretch = '';\n      if (!el.clientWidth || !over(el)) return;\n      let size = parseFloat(getComputedStyle(el).fontSize), stretch = 100;\n      const floor = size * 0.8;\n      while (over(el) && size > floor) { size -= 0.5; el.style.fontSize = size + 'px'; }\n      while (over(el) && stretch > 80) { stretch -= 5; el.style.fontStretch = stretch + '%'; }\n    });\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fit); APP._fit = setTimeout(APP.fitLines, 150); });\n  APP.views.m = (aId, bId) => {\n    const b = APP.state.boot, games = b.games || [];\n    let g = games.filter(x => (x.a === aId && (!bId || x.b === bId)) || (x.b === aId && (!bId || x.a === bId)))[0];\n    if (!g) { if (!bId) return APP.views.teamview(aId); g = { a: aId, b: bId, kind: 'regular' }; }\n    const A = score(g.a), B = score(g.b), r = results(A, B), wk = b.week.shown;\n    APP.state.title = APP.team(g.a).name + ' vs ' + APP.team(g.b).name;\n    APP.PCARDS = [];\n    const head = (id, sc, res, cls) => '<div class=\"mh-side ' + cls + ' ' + res + '\"><div class=\"mh-top\">' + APP.logo(id) + '<div class=\"mh-score\">' + APP.pts(sc.actual) + '</div></div>' +\n      '<div class=\"tn\">' + esc(APP.team(id).name) + '</div><div class=\"mg\">' + (esc([APP.team(id).manager, record(id)].filter(Boolean).join(' ')) || NBSP) + '</div><div class=\"note\">' + noteHtml(sc, res) + '</div>' + (sc.manual ? '<div class=\"mg\">Score entered by the commissioner</div>' : '') + '</div>';\n    const past = APP.state.pastWk;\n    let html = (past ? APP.back('#week/' + past, 'Week ' + past) : APP.back('#home', 'This Week')) + '<div class=\"card mh\" style=\"--mc:' + colorOf(g) + '\">' +\n      (past ? '<div class=\"mh-k\">' + esc((gameLabel(g) ? gameLabel(g) + ', ' : '') + 'Week ' + wk + ', Final') + '</div>' : gameLabel(g) ? '<div class=\"mh-k\">' + esc(gameLabel(g)) + ' (Week ' + wk + ')</div>' : '') + '<div class=\"mh-grid\">' + head(g.a, A, r[0], 'L') + head(g.b, B, r[1], 'R') + '</div>';\n    if (APP.settings().display.winProb && (A.starters.length || B.starters.length)) {\n      const pa = V.shownPct(APP.winProb(A, B), r[2]), my = APP.state.token ? APP.myTeam() : '';\n      // your own matchup: your side green when you're favored, red when you're not (the other side plain)\n      const side = (mine, pct) => mine ? (pct > 50 ? ' class=\"me-up\"' : pct < 50 ? ' class=\"me-down\"' : '') : my === g.a || my === g.b ? '' : pct > 50 ? ' class=\"fav\"' : '';\n      const fa = side(my === g.a, pa), fb = side(my === g.b, 100 - pa);\n      html += '<div class=\"wpl\">Win Probability</div><div class=\"wp\"><b' + fa + '>' + pa + '%</b><div class=\"wpbar\" role=\"img\" aria-label=\"Win probability ' + pa + ' to ' + (100 - pa) + ' percent\"><i' + fa + ' style=\"width:' + pa + '%\"></i><i' + fb + ' style=\"width:' + (100 - pa) + '%\"></i></div><b' + fb + '>' + (100 - pa) + '%</b></div>';\n    }\n    html += '</div>';\n    if (A.bestBall) html += '<div class=\"notice\" style=\"margin-top:12px\">Your bench counts this week. Players move between starter and bench by their projection, and at the end the best possible lineup counts.</div>';\n    const ta = APP.team(g.a).name, tb = APP.team(g.b).name;\n    if (!A.starters.length && !B.starters.length) html += '<div class=\"card empty\" style=\"margin-top:12px\"><p class=\"sub\">' + (A.noPlayers ? 'Only the final scores are kept for this week.' : 'Player scores show up here after the next score update.') + '</p></div>';\n    else html += '<div class=\"card lineup\">' + rows(A.starters, B.starters, ta, tb) + (A.bench.length || B.bench.length ? '<div class=\"lsec\">Bench' + (A.benchPts || B.benchPts ? ': ' + APP.pts(A.benchPts) + ' to ' + APP.pts(B.benchPts) : '') + '</div>' + rows(A.bench, B.bench, ta, tb) : '') + '</div>';\n    APP.onScreen(APP.fitLines);\n    APP.onScreen(APP.refreshCard);\n    return html;\n  };\n\n  // ---- Player card (click a player anywhere)\n  const plain = (n) => { n = Math.round(U.num(n) * 100) / 100; return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };\n  APP.findPlayer = (id) => {\n    const b = APP.state.boot;\n    for (const t of Object.keys(b.scores || {})) {\n      const sc = b.scores[t], hit = sc.starters.concat(sc.bench).filter(p => p && Number(p.id) === Number(id))[0];\n      if (hit) return Object.assign({ team: t, bench: sc.bench.indexOf(hit) > -1 }, hit);\n    }\n    const p = APP.player(id), owner = Object.keys(b.rosters || {}).filter(t => b.rosters[t].some(e => Number(e.id) === Number(id)))[0];\n    return Object.assign({ id: Number(id), team: owner || '' }, p, withProj(id));\n  };\n  // A player on nobody's lineup (a free agent, or someone on waivers): this week's projection and score from the\n  // Players list, or looked up when the card opens\n  const withProj = (id) => {\n    const x = (APP.state.extraPlayers || {})[id]; if (!x || x.proj == null) return {};\n    const g = ((APP.state.boot.nfl || {}).games || {})[x.tm];\n    return { p: x.proj, a: x.pts || 0, sa: x.sa || null, started: !!(g && g.s && g.s !== 'pre' && x.sa) };\n  };\n  const cardHtml = (p) => {\n    const b = APP.state.boot, s = APP.settings(), g = gameOf(p), def = APP.isDef(p), wk = b.week.shown || b.week.current || '';\n    const meta = [p.j ? '#' + p.j : '', APP.pos(p.pos), NFL[p.tm] || p.tm].filter(Boolean).join(', ');\n    const team = p.team ? APP.team(p.team).name + (p.bench ? ', Bench' : '') : (b.waivers || {})[p.id] ? 'On waivers until ' + U.when(b.waivers[p.id]) : 'Free agent';\n    // one row of small tiles: this week, the projection, the bye week, and the season so far (from ESPN)\n    const sea = (APP.state.pseason || {})[p.id], bye = ((b.nfl || {}).byes || {})[p.tm];\n    const tiles = [['Week ' + wk, p.started ? APP.pts(p.a) : '–'], ['Projected', APP.projPts(projOf(p, g), p.started ? p.a : null)]];\n    if (bye) tiles.push(['Bye Week', esc(bye)]);\n    tiles.push([esc(s.league.season) + ' Points', sea ? APP.pts(sea.sp) : '–'], ['Average', sea && sea.sa != null ? APP.projPts(sea.sa) : '–']);\n    const game = g === 'BYE' ? 'Bye Week' : APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '', photo = APP.photoUrl(p, true);\n    const list = LH.scoring.breakdown(p.sa, s.scoring) || [];\n    const trs = list.map(r => '<tr><td>' + esc(LH.scoring.label(r[0])) + '</td><td class=\"num\">' + (r[1] && !r[3] ? plain(r[2] / r[1]) : '–') + '</td><td class=\"num\">' + plain(r[1]) + '</td>' +\n      '<td class=\"num' + (r[2] < 0 ? ' neg' : '') + '\">' + (r[2] < 0 ? '−' + APP.pts(-r[2]) : APP.pts(r[2])) + '</td></tr>').join('');\n    const details = trs ? '<table class=\"pc-tbl\"><thead><tr><th>Scoring Category</th><th class=\"num\">Points Per</th><th class=\"num\">#</th><th class=\"num\">Score</th></tr></thead><tbody>' + trs +\n      '</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class=\"num\">' + APP.pts(p.a) + '</td></tr></tfoot></table>' : '<p class=\"sub\">' + (p.started ? 'No scoring plays yet' : g === 'BYE' ? 'On a bye this week' : 'Hasn’t played yet this week') + '</p>';\n    const my = APP.myTeam(), free = !p.team, onEspn = APP.onEspn();\n    const acts = !onEspn && my && wk ? (free ? '<div class=\"btns\"><button class=\"btn gold\" data-act=\"addPlayer\" data-id=\"' + p.id + '\">' + ((b.waivers || {})[p.id] ? 'Claim' : 'Add') + '</button></div>'\n      : p.team !== my ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#trades/new/' + esc(p.team) + '/' + p.id + '\">Propose a Trade</button></div>' : '') : '';\n    return '<div class=\"pc-bg\" data-pc-close></div><div class=\"pc\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"pc-name\" tabindex=\"-1\">' +\n      '<button type=\"button\" class=\"pc-x\" data-pc-close aria-label=\"Close\">' + APP.icon('close') + '</button>' +\n      '<div class=\"pc-hd\">' + (photo ? '<img src=\"' + esc(photo) + '\" alt=\"\" referrerpolicy=\"no-referrer\" onerror=\"this.remove()\">' : '') +\n      '<div class=\"pc-hi\"><div class=\"pc-n\" id=\"pc-name\">' + cardName(def ? APP.short(p.n, 'DST') : p.n, p) + '</div><div class=\"pc-m\">' + esc(meta) + '</div><div class=\"pc-t\">' + esc(team) + '</div>' +\n      '</div></div>' +\n      '<div class=\"pc-tiles\" style=\"--n:' + tiles.length + '\">' + tiles.map(t => '<div class=\"pc-tile\"><b>' + t[1] + '</b><small>' + t[0] + '</small></div>').join('') + '</div>' + (p.inj && !def ? injReport(p) : '') +\n      (game ? '<div class=\"pc-game\"><span class=\"k\">Week ' + esc(wk) + '</span>' + game + (stats ? '<div class=\"ps2\">' + stats + '</div>' : '') + '</div>' : '') + acts +\n      '<h3>Score Details</h3>' + details + '</div>';\n  };\n  // The card's name line: the name, then his NFL team's logo and any injury tag, which stay with the last word\n  const cardName = (n, p) => {\n    const w = String(n || '').split(' '), last = w.pop();\n    const tag = p.inj ? '<span class=\"pc-inj\" title=\"' + esc(APP.injName(p.inj)) + '\">' + esc(APP.injShort(p.inj)) + '</span>' : '';\n    return (w.length ? esc(w.join(' ')) + ' ' : '') + '<span class=\"nw\">' + esc(last) + APP.nflLogo(p.tm, 'pc-nfl') + tag + '</span>';\n  };\n  // Under the tiles for an injured player: \"Injury Report: Out (Ankle), estimated return Sun, Dec 6\" (from ESPN)\n  const injReport = (p) => {\n    const r = (APP.state.pinj || {})[p.id] || {}, back = r.back ? new Date(r.back) : null;\n    const when = back && !isNaN(back) ? back.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';\n    return '<div class=\"pc-injr\"><b>Injury Report:</b> <span class=\"iw\">' + esc(r.status || APP.injName(p.inj)) + '</span>' + (r.type ? ' (' + esc(r.type) + ')' : '') + (when ? ', estimated return <span class=\"nw\">' + esc(when) + '</span>' : '') + '</div>';\n  };\n  // The season so far and the injury report come from ESPN when a card opens (once per player)\n  const cardExtras = (p) => {\n    const id = Number(p.id), st = APP.state, asks = [];\n    st.pseason = st.pseason || {}; st.pinj = st.pinj || {};\n    if (!(id in st.pseason)) asks.push(APP.seasonLine(id).then(v => { st.pseason[id] = v; }));\n    if (p.inj && !APP.isDef(p) && !(id in st.pinj)) asks.push(APP.injuryReport(id).then(v => { st.pinj[id] = v; }));\n    // (a free agent opened from somewhere other than the Players page: find their projection)\n    if (!p.team && p.p == null && p.n && !/^Player \\d/.test(p.n) && APP.state.boot.week.current != null) {\n      asks.push(APP.api('players', { q: p.n, show: 'all', limit: 10 }).then(r => {\n        const hit = (r.players || []).filter(x => Number(x.id) === id)[0];\n        if (hit) { st.extraPlayers = st.extraPlayers || {}; st.extraPlayers[id] = Object.assign({}, st.extraPlayers[id], hit); }\n      }).catch(() => {}));\n    }\n    if (asks.length) Promise.all(asks).then(() => { if (pcOpen && pcOpen.id === id) APP.refreshCard(); });\n  };\n  let pcOpen = null;\n  APP.openCard = (id, from) => {\n    const p = APP.inShownWeek(() => APP.findPlayer(id));\n    pcOpen = { id: Number(id), from: from || null };\n    let el = document.getElementById('pcard');\n    if (!el) { el = document.createElement('div'); el.id = 'pcard'; document.body.appendChild(el); }\n    el.innerHTML = APP.inShownWeek(() => cardHtml(p));\n    cardExtras(p);\n    document.body.style.overflow = 'hidden';\n    const box = el.querySelector('.pc'); if (box) box.focus({ preventScroll: true });\n  };\n  APP.closeCard = () => {\n    const el = document.getElementById('pcard'); if (!el || !el.innerHTML) return;\n    el.innerHTML = ''; document.body.style.overflow = '';\n    if (pcOpen && pcOpen.from && document.body.contains(pcOpen.from)) pcOpen.from.focus();\n    pcOpen = null;\n  };\n  // After new scores: the open card shows the same player's new numbers\n  APP.refreshCard = () => { if (pcOpen) { const el = document.getElementById('pcard'); if (el && el.innerHTML) { const box = el.querySelector('.pc'), y = box ? box.scrollTop : 0; el.innerHTML = APP.inShownWeek(() => cardHtml(APP.findPlayer(pcOpen.id))); const nb = el.querySelector('.pc'); if (nb) nb.scrollTop = y; } } };\n  document.addEventListener('click', (e) => {\n    if (e.target.closest('[data-pc-close]')) { APP.closeCard(); return; }\n    const c = e.target.closest('[data-pc]');\n    if (c) { const x = APP.PCARDS[Number(c.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, c); }\n  });\n  document.addEventListener('keydown', (e) => {\n    if (e.key === 'Escape') APP.closeCard();\n    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-pc][role=\"button\"]')) { e.preventDefault(); const x = APP.PCARDS[Number(e.target.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, e.target); }\n  });\n  APP.actions.card = (el) => APP.openCard(el.getAttribute('data-id'), el);\n\n  // ---- Another team: its lineup this week\n  APP.views.teamview = (id) => {\n    const b = APP.state.boot, sc = score(id), t = APP.team(id);\n    APP.state.title = t.name;\n    const row = (p) => {\n      if (!p || !p.id) return '<div class=\"item\"><span class=\"slot\">' + esc(APP.slot(p && p.slot)) + '</span><div><div class=\"tn faint\" style=\"font-weight:500\">Empty</div><div class=\"t2\">' + NBSP + '</div><div class=\"t3\">' + NBSP + '</div></div><div></div></div>';\n      const g = gameOf(p);\n      return '<div class=\"item tap\" data-act=\"card\" data-id=\"' + p.id + '\"><span class=\"slot\">' + esc(APP.slot(p.slot)) + '</span><div><div class=\"tn\">' + esc(p.n) + APP.injTag(p.inj) + '</div>' +\n        '<div class=\"t2\">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (g ? ' ' + APP.gameLine(g) : '') + '</div><div class=\"t3\">' + ((p.started ? APP.statLine(p.pos, p.sa) : '') || '–') + '</div></div>' +\n        '<div class=\"val\"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + APP.projLine(p) + '</small></div></div>';\n    };\n    const r = (b.standings || []).filter(x => x.id === id)[0];\n    return APP.back('#standings', 'Standings') + APP.head(APP.logo(id, 'md'), t.name, APP.joinLine([t.manager, r ? record(id) + ', ' + APP.ordinal(r.rank) : ''])) +\n      (b.week.shown ? '<div class=\"tiles\"><div class=\"tile\"><b>' + APP.pts(sc.actual) + '</b><small>Week ' + b.week.shown + ' Points</small></div><div class=\"tile\"><b>' + APP.projPts(sc.proj, sc.actual) + '</b><small>Proj.' + APP.trend(sc) + '</small></div></div>' : '') +\n      APP.section('Starters') + '<div class=\"card list\">' + (sc.starters.map(row).join('') || '<div class=\"item two\"><div class=\"faint\">No lineup yet.</div><div></div></div>') + '</div>' +\n      (sc.bench.length ? APP.section('Bench') + '<div class=\"card list\">' + sc.bench.map(row).join('') + '</div>' : '') +\n      (APP.myTeam() && APP.myTeam() !== id && !APP.onEspn() ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#trades/new/' + esc(id) + '\">Propose a Trade</button><button class=\"btn\" data-go=\"#messages/dm/' + esc(id) + '\">Send a Message</button></div>' : APP.myTeam() && APP.myTeam() !== id ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#messages/dm/' + esc(id) + '\">Send a Message</button></div>' : '');\n  };\n})();\n\n;\n/*\n * The app, part 4: My Team. Your score and projection at the top, then each starter, the bench, and IR: the spot\n * (tap it to change your lineup: a sheet shows every move that spot can make), the player's picture, his name with\n * his NFL team's logo, his game, his stats, and his points over his projection (tap the player for his card).\n * \"Set Best Lineup\", automatic lineups, the kicker and defense bye-week swap, and links to your claims.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;\n\n  // My Team's week picker: the week on This Week by default; a finished week shows its final lineup, a later week\n  // the lineup you've set for it (it becomes your lineup when that week begins)\n  const nowWeek = () => { const b = APP.state.realBoot || APP.state.boot; return b.week.shown || b.week.current || 0; };\n  const planning = () => { const w = APP.state.teamWk; return w && w > nowWeek() && !APP.onEspn() ? w : 0; };\n  const planData = (team) => { const w = planning(); return w ? APP.weekData(w, team) : null; };\n  const rosterRows = (team) => {\n    const b = APP.state.boot, w = planning();\n    if (w) {\n      // a later week: everyone on the team now, in the spot set for that week (anyone added since: the bench)\n      const d = planData(team) || {}, plan = d.plan ? U.byKey(d.plan, 'id') : null;\n      return (b.rosters[team] || []).map(e => Object.assign({}, APP.player(e.id), { id: Number(e.id), slot: plan ? (plan[e.id] ? plan[e.id].slot : e.slot === 'IR' ? 'IR' : 'BN') : e.slot }));\n    }\n    const sc = (b.scores || {})[team] || { starters: [], bench: [] };\n    const byId = {}; sc.starters.concat(sc.bench).forEach(p => { if (p && p.id) byId[p.id] = p; });\n    return (b.rosters[team] || []).map(e => Object.assign({ slot: e.slot }, APP.player(e.id), byId[e.id] || {}, { id: Number(e.id), slot: e.slot }));\n  };\n  APP.rosterRows = rosterRows;\n  const locked = (p) => {\n    if (planning()) return false;\n    const b = APP.state.boot, s = APP.settings(), g = ((b.nfl || {}).games || {})[p.tm];\n    if (s.lineup.lock === 'week') { const c = (b.week.cal || {})[b.week.current]; return !!c && Date.now() >= c.first; }\n    return !!g && Date.now() >= g.at && b.week.shown === b.week.current;\n  };\n  APP.lockedPlayer = locked;\n  // Why a player can't move, in plain words: his game is over, or it has started\n  const lockWhy = (p) => {\n    const g = APP.nflGame(p.tm), s = APP.settings();\n    if (s.lineup.lock === 'week') return 'Lineups locked when this week’s first game started, so ' + p.n + ' stays in place until next week.';\n    return g && g !== 'BYE' && g.s === 'post' ? p.n + '’s game is over, so they stay in place until next week.' : p.n + '’s game has started, so they stay in place until next week.';\n  };\n  const slotName = (k) => k === 'BN' ? 'BE' : APP.slot(k);\n  // One roster row: the spot (a button), the picture, the name with the NFL logo and injury tag, the game, the stats,\n  // and the points over the projection\n  const row = (p, slotKey, opts) => {\n    opts = opts || {};\n    const k = slotKey || (p && p.slot), espn = APP.onEspn() || opts.ro;\n    const pill = (lk) => espn ? '<span class=\"spot\">' + esc(slotName(k)) + '</span>'\n      : '<button type=\"button\" class=\"spot' + (lk ? ' lk' : '') + (opts.on ? ' on' : '') + '\" data-act=\"' + (opts.act || 'spotTap') + '\" data-slot=\"' + esc(k) + '\"' + (p ? ' data-id=\"' + p.id + '\"' : '') + ' aria-label=\"' + esc(slotName(k)) + (p ? ': change ' + esc(p.n) + '’s spot' : ': fill this spot') + '\">' + (lk ? APP.icon('lock', 'lock') : '') + esc(slotName(k)) + '</button>';\n    if (!p) return '<div class=\"rrow empty\">' + pill(false) + '<span class=\"phc\"></span><div class=\"who\"><div class=\"tn faint\">Empty</div><div class=\"t2\">' + (k === 'BN' ? 'An open bench spot' : 'Nobody in this spot') + '</div><div class=\"t3\">–</div></div><div class=\"val\"><b>–</b><small>&nbsp;</small></div></div>';\n    const lk = locked(p), g = APP.nflGame(p.tm), stats = p.started ? APP.statLine(p.pos, p.sa) : '';\n    return '<div class=\"rrow' + (opts.dim ? ' dim' : '') + '\">' + pill(lk) +\n      '<div class=\"rtap\" data-act=\"' + (opts.pick ? 'sheetPick' : 'card') + '\" data-id=\"' + p.id + '\"' + (opts.pick ? ' data-slot=\"' + esc(k) + '\"' : '') + ' role=\"button\" tabindex=\"0\" aria-label=\"' + esc(p.n) + (opts.pick ? ': move here' : ': player details') + '\">' + APP.photo(p) +\n      '<div class=\"who\"><div class=\"tn\"><span class=\"pnn\">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +\n      '<div class=\"t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '\">' + (APP.gameLine(g) || '–') + '</div><div class=\"t3\">' + (opts.why ? esc(opts.why) : stats || '–') + '</div></div>' +\n      '<div class=\"val\"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + (planning() ? '&nbsp;' : APP.projPts(APP.projNum(p), p.started ? p.a : null)) + '</small></div></div></div>';\n  };\n  // The picker: grey for a finished week, the league's color for this week, green for a week ahead\n  const weekPicker = (cur, w) => {\n    const b = APP.state.realBoot || APP.state.boot, s = APP.settings(), first = s.schedule.startWeek || 1, last = S.lastWeek(s), done = b.results || {};\n    const opts = [], label = (x) => 'Week ' + x + (x < cur ? ' (Final)' : x === cur ? '' : ' (Upcoming)');\n    for (let x = first; x <= last; x++) {\n      if (x < cur && done[x] == null) continue;\n      if (x > cur && (APP.onEspn() || b.week.current == null)) continue;\n      opts.push('<option value=\"' + x + '\"' + (x === w ? ' selected' : '') + '>' + label(x) + '</option>');\n    }\n    if (opts.length < 2) return '';\n    // (the week shows in the pill; the list itself opens over it, so the pill is only as wide as its words)\n    return '<label class=\"wkpick ' + (w < cur ? 'past' : w > cur ? 'next' : 'now') + '\"><span class=\"wkv\" aria-hidden=\"true\">' + label(w) + '</span><select data-change=\"teamWeek\" aria-label=\"Week\">' + opts.join('') + '</select></label>';\n  };\n  APP.actions.teamWeek = (el) => { const w = Number(el.value); APP.state.teamWk = w === nowWeek() ? 0 : w; APP.render(); };\n  const startersHead = (note, picker) => picker ? '<div class=\"sh shx\"><div><h2>Starters</h2>' + (note ? '<p class=\"lede\">' + esc(note) + '</p>' : '') + '</div>' + picker + '</div>' : APP.section('Starters', note);\n  // A finished week: the lineup and points as the week ended (nothing to change)\n  const pastWeek = (team, w, picker) => {\n    const d = APP.weekData(w);\n    if (!d) return startersHead('', picker) + '<div class=\"loading\"><span class=\"spin\"></span>Loading the week…</div>';\n    if (d.error) return startersHead('', picker) + '<div class=\"err\">' + esc(d.error) + '</div><button class=\"btn\" data-act=\"weekRetry\">Try Again</button>';\n    return APP.withWeek(d, () => {\n      const sc = (d.scores || {})[team] || { starters: [], bench: [] };\n      if (sc.noPlayers) return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class=\"card empty\"><p class=\"sub\">Only the final score is kept for this week.</p></div>';\n      const st = sc.starters.map(p => row(p && p.id ? p : null, p.slot, { ro: true })).join(''), bench = sc.bench.filter(p => p.slot !== 'IR').map(p => row(p, 'BN', { ro: true })).join('');\n      return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class=\"card list rlist\">' + (st || '<div class=\"item two\"><div class=\"faint\">No lineup that week.</div><div></div></div>') + '</div>' +\n        APP.section('Bench') + '<div class=\"card list rlist\">' + (bench || '<div class=\"item two\"><div class=\"faint\">Nobody on the bench.</div><div></div></div>') + '</div>';\n    });\n  };\n\n  APP.views.team = (pick) => {\n    const b = APP.state.boot, me = APP.state.me, s = APP.settings();\n    if (pick) APP.save('team', pick);\n    const team = APP.myTeam();\n    if (!team) return APP.title('My Team') + '<div class=\"card empty\"><p><b>You don’t have a team in this league yet.</b></p><p class=\"sub\">Ask the commissioner to add you to one.</p></div>';\n    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);\n    const switcher = mine.length > 1 ? '<label class=\"field\" style=\"margin:0 0 12px;max-width:340px\"><span>Showing</span><select class=\"input\" data-change=\"pickTeam\">' + mine.map(id => '<option value=\"' + id + '\"' + (id === team ? ' selected' : '') + '>' + esc(APP.team(id).name) + '</option>').join('') + '</select></label>' : '';\n    const cur = nowWeek();\n    if (APP.state.teamWk && (APP.state.teamWk === cur || (APP.state.teamWk > cur && (APP.onEspn() || b.week.current == null)))) APP.state.teamWk = 0;\n    const wSel = APP.state.teamWk || cur, picker = cur ? weekPicker(cur, wSel) : '', plan = planning();\n    const roster = rosterRows(team);\n    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));\n    const byId = U.byKey(roster, 'id');\n    const bestBall = b.week.bestBall && b.week.shown === b.week.current, espn = APP.onEspn();\n    const sc = (b.scores || {})[team] || {}, prio = (b.order || []).indexOf(team) + 1, r = (b.standings || []).filter(x => x.id === team)[0];\n    const t = APP.team(team);\n    const info = APP.joinLine([t.manager, r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ', ' + APP.ordinal(r.rank) : '']);\n    const claims = ((me || {}).claims || []).filter(c => c.team === team && c.status === 'pending');\n    const head = '<div class=\"th th2\">' + APP.logo(team, 'md') + '<div class=\"thn\"><h1>' + esc(t.name) + '</h1>' + (info ? '<p class=\"lede\">' + esc(info) + '</p>' : '') + '</div>' +\n      (b.week.shown && wSel === cur ? '<div class=\"ths\"><b>' + APP.pts(sc.actual) + '</b><small>' + (sc.final ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual) + (APP.trend ? APP.trend(sc) : '')) + '</small></div>' : '') + '</div>';\n    // Left: claims and waiver priority (small cards). Right: Set Best Lineup, and the switch to set it automatically.\n    const claimsCard = '<a class=\"tile sm\" href=\"#claims\"><b>' + claims.length + '</b><small>Pending Claims</small></a>';\n    const prioCard = b.faab ? '<div class=\"tile sm\"><b>' + U.money(b.faab[team]) + '</b><small>Bidding Budget</small></div>' : '<div class=\"tile sm\"><b>' + (prio ? prio + ' of ' + b.teams.length : '–') + '</b><small>Waiver Priority</small></div>';\n    const best = bestBall ? '<span></span>' : '<button class=\"btn gold tbest\" data-act=\"bestLineup\">Set Best Lineup</button>';\n    const auto = !bestBall && s.lineup.autoAllowed ? '<label class=\"tsw\"><span>Set Automatically Every Week</span><input type=\"checkbox\" class=\"sw\" data-change=\"autoLineup\"' + ((me.auto || {})[team] ? ' checked' : '') + ' aria-label=\"Set my best lineup automatically every week\"></label>' : '<span></span>';\n    const tiles = espn ? '' : '<div class=\"tgrid\">' + claimsCard + best + prioCard + auto + '</div>';\n    if (wSel < cur) return head + switcher + pastWeek(team, wSel, picker);\n    if (plan) {\n      const d = planData(team);\n      if (!d || d.error) return head + switcher + startersHead('', picker) + (d ? '<div class=\"err\">' + esc(d.error) + '</div><button class=\"btn\" data-act=\"weekRetry\">Try Again</button>' : '<div class=\"loading\"><span class=\"spin\"></span>Loading the week…</div>');\n    }\n    const st = (plan ? (fn) => APP.withWeek(planData(team), fn) : (fn) => fn())(() => starters.map(x => row(x.id ? byId[x.id] : null, x.slot)).join('') + '\\u0000' + roster.filter(p => p.slot === 'BN').map(p => row(p, 'BN')).join('') + '\\u0000' + roster.filter(p => p.slot === 'IR').map(p => row(p, 'IR')).join('')).split('\\u0000');\n    if (plan) return head + switcher + startersHead(S.bestBallWeek(s, plan) ? 'Your bench counts that week' : 'Tap a spot to plan ahead', picker) + '<div class=\"card list rlist\">' + st[0] + '</div>' +\n      APP.section('Bench') + '<div class=\"card list rlist\">' + (st[1] || '<div class=\"item two\"><div class=\"faint\">Nobody on the bench.</div><div></div></div>') + '</div>' +\n      (s.roster.slots.IR ? APP.section('IR') + '<div class=\"card list rlist\">' + (st[2] || '<div class=\"item two\"><div class=\"faint\">Nobody on IR.</div><div></div></div>') + '</div>' : '');\n    const bench = st[1], ir = st[2];\n    return head + switcher + tiles +\n      (espn ? APP.espnNote('set your lineup') : bestBall ? '<div class=\"notice\">Your bench counts this week, so there’s no lineup to set: your best possible lineup is what counts.</div>' : '') +\n      (APP.byeSwapCard ? APP.byeSwapCard(team) : '') +\n      startersHead(espn || bestBall ? '' : 'Tap a spot to change your lineup', picker) + '<div class=\"card list rlist\">' + st[0] + '</div>' + APP.section('Bench') + '<div class=\"card list rlist\">' + (bench || '<div class=\"item two\"><div class=\"faint\">Nobody on the bench.</div><div></div></div>') + '</div>' +\n      (s.roster.slots.IR ? APP.section('IR') + '<div class=\"card list rlist\">' + (ir || '<div class=\"item two\"><div class=\"faint\">Nobody on IR.</div><div></div></div>') + '</div>' : '') +\n      (espn ? '' : '<div class=\"btns row4\" style=\"margin-top:12px\"><button class=\"btn\" data-go=\"#players\" data-from=\"#team|My Team\">Add a Player</button><button class=\"btn\" data-act=\"dropPick\">Drop a Player</button><button class=\"btn\" data-go=\"#claims\">My Claims</button><button class=\"btn\" data-go=\"#trades\" data-from=\"#team|My Team\">Trades</button></div>');\n  };\n  APP.actions.pickTeam = (el) => { APP.save('team', el.value); APP.render(); };\n\n  // ---- Edit Lineup: tap a spot, and a sheet shows every move it can make\n  // (a later week's sheet shows that week's games)\n  APP.actions.spotTap = (el) => { const d = planning() && planData(APP.myTeam()); return d && !d.error ? APP.withWeek(d, () => spotTap(el)) : spotTap(el); };\n  const spotTap = (el) => {\n    const team = APP.myTeam(), roster = rosterRows(team), s = APP.settings();\n    const id = Number(el.getAttribute('data-id')) || 0, slot = el.getAttribute('data-slot'), p = roster.filter(x => x.id === id)[0] || null;\n    if (p && locked(p)) return APP.dialog('Edit Lineup', '<div class=\"card list rlist\">' + row(p, p.slot, { on: true, act: 'noop', why: 'Locked' }) + '</div><p class=\"sheet-why\">' + esc(lockWhy(p)) + '</p>', { cls: 'sheet', noFocus: true });\n    // Who can take this spot, and where the player here would go: a starter swaps with a starter or a bench player who\n    // can play his spot; a bench player swaps into any starting spot he can play (or an empty one), or onto IR\n    // (two players in the same kind of spot would change nothing, so that isn't offered; a starter in a spot one of them\n    // could fill but the other can't, like an RB in FLEX for a WR/TE, shows greyed out with why)\n    const options = [];\n    roster.forEach(q => {\n      if (p && q.id === p.id) return;\n      if (p && q.slot === p.slot) return;\n      const ok = p ? LH.lineup.fits(q.pos, p.slot) && (q.slot === 'BN' || q.slot === 'IR' ? true : LH.lineup.fits(p.pos, q.slot)) && !(q.slot === 'IR' && p.slot !== 'BN' && !LH.lineup.fits(p.pos, 'IR'))\n        : LH.lineup.fits(q.pos, slot);\n      if (!ok && p && LH.lineup.isStarter(p.slot) && LH.lineup.isStarter(q.slot)) {\n        const qIn = LH.lineup.fits(q.pos, p.slot), pIn = LH.lineup.fits(p.pos, q.slot);\n        if (qIn !== pIn) options.push({ q, lk: false, cant: qIn ? APP.short(p.n, p.pos) + ' can’t play ' + APP.slot(q.slot) : 'Can’t play ' + APP.slot(p.slot) });\n        return;\n      }\n      if (!ok || q.slot === 'IR' && !p) return;\n      options.push({ q, lk: locked(q) });\n    });\n    // a starter can always go to the bench, even a full one (the spot stays open), and a bench player to an empty starting spot\n    const starters = LH.lineup.ordered(s, roster.reduce((o, x) => { if (LH.lineup.isStarter(x.slot)) o[x.id] = x.slot; return o; }, {}));\n    const emptyStarts = p && p.slot === 'BN' ? starters.filter(x => !x.id && LH.lineup.fits(p.pos, x.slot)) : [];\n    const groups = { start: options.filter(o => LH.lineup.isStarter(o.q.slot)), bench: options.filter(o => o.q.slot === 'BN' || o.q.slot === 'IR') };\n    const opt = (o) => row(o.q, o.q.slot, { pick: !o.lk && !o.cant, dim: o.lk || !!o.cant, why: o.cant || (o.lk ? (APP.nflGame(o.q.tm) && APP.nflGame(o.q.tm).s === 'post' ? 'Game over, can’t move' : 'Game started, can’t move') : '') });\n    const html = '<div class=\"card list rlist\">' + (p ? row(p, p.slot, { on: true, act: 'noop' }) : row(null, slot, { on: true, act: 'noop' })) + '</div>' +\n      (groups.start.length || emptyStarts.length ? '<div class=\"sheet-h\">' + (p && p.slot === 'BN' ? 'Start Instead Of' : 'Swap With a Starter') + '</div><div class=\"card list rlist\">' + groups.start.map(opt).join('') + emptyStarts.map(x => '<div class=\"rrow empty\" data-act=\"sheetPick\" data-slot=\"' + esc(x.slot) + '\" role=\"button\" tabindex=\"0\"><span class=\"spot\">' + esc(APP.slot(x.slot)) + '</span><span class=\"phc\"></span><div class=\"who\"><div class=\"tn\">Start at ' + esc(APP.slot(x.slot)) + '</div><div class=\"t2\">That spot is open</div><div class=\"t3\">–</div></div><div class=\"val\"></div></div>').join('') + '</div>' : '') +\n      (groups.bench.length || (p && LH.lineup.isStarter(p.slot)) ? '<div class=\"sheet-h\">' + (p ? 'Bench' : 'From the Bench') + '</div><div class=\"card list rlist\">' + groups.bench.map(opt).join('') +\n        (p && LH.lineup.isStarter(p.slot) ? '<div class=\"rrow empty\" data-act=\"sheetPick\" data-slot=\"BN\" role=\"button\" tabindex=\"0\"><span class=\"spot\">BE</span><span class=\"phc\"></span><div class=\"who\"><div class=\"tn\">Move to the Bench</div><div class=\"t2\">The spot stays open</div><div class=\"t3\">–</div></div><div class=\"val\"></div></div>' : '') + '</div>' : '') +\n      (!options.length && !emptyStarts.length && !(p && LH.lineup.isStarter(p.slot)) ? '<p class=\"sheet-why\">Nobody else on your roster can play this spot.</p>' : '');\n    APP.state.sheet = { team, id, slot };\n    APP.dialog('Edit Lineup', html, { cls: 'sheet', noFocus: true });\n  };\n  APP.actions.noop = () => {};\n  // A choice in the sheet: swap the two players (or move him to the open spot) and save\n  APP.actions.sheetPick = (el) => {\n    const sh = APP.state.sheet; if (!sh) return;\n    const team = sh.team, roster = rosterRows(team);\n    const mover = roster.filter(p => p.id === sh.id)[0] || null, otherId = Number(el.getAttribute('data-id')) || 0, other = roster.filter(p => p.id === otherId)[0] || null;\n    const toSlot = other ? other.slot : el.getAttribute('data-slot');\n    let next;\n    if (mover && other) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? other.slot : p.id === other.id ? mover.slot : p.slot }));\n    else if (mover) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? toSlot : p.slot }));\n    else if (other) next = roster.map(p => ({ id: p.id, slot: p.id === other.id ? sh.slot : p.slot }));\n    else return;\n    APP.closeDialog(); APP.state.sheet = null;\n    const w = planning();\n    if (w) {\n      const k = w + ':' + team, have = APP.state.weeks[k];\n      return APP.api('lineupPlan', { team, week: w, roster: next }).then(() => { if (have && have.d) have.d.plan = next; APP.toast('Week ' + w + ' lineup saved.'); APP.render(); }).catch(e => APP.toast(e.message));\n    }\n    APP.run(null, 'lineup', { team, roster: next }, 'Lineup saved.').catch(() => APP.render());\n  };\n  APP.actions.bestLineup = (el) => APP.run(el, 'bestLineup', { team: APP.myTeam() }, 'Your best lineup is set.');\n  APP.actions.autoLineup = (el) => APP.run(null, 'autoLineup', { team: APP.myTeam(), on: el.checked }, el.checked ? 'Your lineup will be set automatically before every game.' : 'Automatic lineups are off.');\n  // ---- Waiver claims: tried in your order when waivers run. Change the order, who you'd drop, or your bid.\n  const hourText = (h) => { const x = Number(h) || 0; return (x % 12 || 12) + ' ' + (x < 12 ? 'AM' : 'PM'); };\n  APP.views.claims = () => {\n    const b = APP.state.boot, s = APP.settings(), me = APP.state.me || {}, team = APP.myTeam();\n    if (!team) return APP.title('Waiver Claims') + '<div class=\"card empty\"><p class=\"sub\">You need a team first.</p></div>';\n    const all = (me.claims || []).filter(c => c.team === team);\n    const pending = all.filter(c => c.status === 'pending').sort((x, y) => x.rank - y.rank), done = all.filter(c => c.status !== 'pending' && c.status !== 'cancelled').sort((x, y) => (y.doneAt || y.at) - (x.doneAt || x.at));\n    const p = (id) => APP.playerWithId(id);\n    const line = (c, i, n) => '<div class=\"prow crow\"><span class=\"ppos\">' + (i + 1) + '</span>' + APP.photo(p(c.add)) +\n      '<div class=\"tn\"><span class=\"pnn\">Add ' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + APP.injTag(p(c.add).inj) + '</div>' +\n      '<div class=\"t2\">' + (c.drop ? 'Drop ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : 'No drop') + (b.faab ? ', bid ' + U.money(c.bid) : '') + '</div><div class=\"t3\">' + esc(APP.pos(p(c.add).pos) + (p(c.add).tm ? ', ' + p(c.add).tm : '')) + ((b.waivers || {})[c.add] ? ', clears ' + esc(U.when(b.waivers[c.add])) : '') + '</div>' +\n      // on the right: up and Change, then down and Cancel\n      '<div class=\"pact cbtns\">' + (i ? '<button class=\"iconbtn\" data-act=\"claimMove\" data-id=\"' + c.id + '\" data-d=\"-1\" aria-label=\"Move up\">' + APP.icon('up') + '</button>' : '<span class=\"iconbtn ghost\"></span>') +\n      '<button class=\"btn sm\" data-act=\"claimEdit\" data-id=\"' + c.id + '\">Change</button>' +\n      (i < n - 1 ? '<button class=\"iconbtn\" data-act=\"claimMove\" data-id=\"' + c.id + '\" data-d=\"1\" aria-label=\"Move down\">' + APP.icon('down') + '</button>' : '<span class=\"iconbtn ghost\"></span>') +\n      '<button class=\"btn sm drop\" data-act=\"claimCancel\" data-id=\"' + c.id + '\">Cancel</button></div></div>';\n    const res = (c) => '<div class=\"prow crow done\"><span class=\"ppos\">' + (c.status === 'won' ? '✓' : '–') + '</span>' + APP.photo(p(c.add)) + '<div class=\"tn\"><span class=\"pnn\">' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + '</div>' +\n      '<div class=\"t2\">' + (c.status === 'won' ? 'Got them' + (c.drop ? ', dropped ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : '') : 'Didn’t get them') + '</div><div class=\"t3\">' + esc(c.note || U.when(c.doneAt || c.at)) + '</div></div>';\n    return APP.back('#team', 'My Team') + APP.title('Waiver Claims', 'Tried in this order when waivers run (' + hourText(s.waivers.hour) + ' Eastern)') +\n      '<div class=\"notice\">If a claim goes through, later claims that drop the same player are skipped.</div>' +\n      (pending.length ? '<div class=\"card list prow-list\">' + pending.map((c, i) => line(c, i, pending.length)).join('') + '</div>' : '<div class=\"card empty\"><p class=\"sub\">No claims right now. Claim a player on waivers from the Players page.</p></div>') +\n      '<div class=\"btns\"><button class=\"btn gold\" data-go=\"#players\">Add a Claim</button></div>' +\n      (done.length ? APP.section('Recent Results') + '<div class=\"card list prow-list\">' + done.slice(0, 12).map(res).join('') + '</div>' : '');\n  };\n  APP.actions.claimMove = (el) => {\n    const team = APP.myTeam(), ids = (APP.state.me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank).map(c => c.id);\n    const i = ids.indexOf(el.getAttribute('data-id')), j = i + Number(el.getAttribute('data-d'));\n    if (i < 0 || j < 0 || j >= ids.length) return;\n    ids.splice(j, 0, ids.splice(i, 1)[0]);\n    APP.run(el, 'rankClaims', { team, ids }, 'Order saved.');\n  };\n  APP.actions.claimCancel = (el) => APP.run(el, 'cancelClaim', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Claim canceled.');\n  APP.actions.claimEdit = (el) => {\n    const team = APP.myTeam(), c = (APP.state.me.claims || []).filter(x => x.id === el.getAttribute('data-id'))[0], b = APP.state.boot, s = APP.settings();\n    if (!c) return;\n    const roster = rosterRows(team).filter(x => x.slot !== 'IR' && !locked(x)), full = roster.length >= S.rosterSize(s);\n    APP.dialog('Change Your Claim', '<form data-form=\"claimSave\"><input type=\"hidden\" name=\"id\" value=\"' + esc(c.id) + '\"><p class=\"muted\">Add ' + esc(APP.player(c.add).n) + '.</p>' +\n      '<label class=\"field\"><span>Drop</span><select class=\"input\" name=\"drop\">' + (full ? '' : '<option value=\"\">Nobody</option>') + roster.map(x => '<option value=\"' + x.id + '\"' + (Number(c.drop) === x.id ? ' selected' : '') + '>' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select></label>' +\n      (b.faab ? '<label class=\"field\"><span>Your bid</span><input class=\"input\" name=\"bid\" type=\"number\" inputmode=\"numeric\" min=\"0\" value=\"' + Number(c.bid || 0) + '\"></label>' : '') +\n      '<div class=\"btns\"><button class=\"btn gold\" type=\"submit\">Save</button></div></form>', { noFocus: true });\n  };\n  APP.forms.claimSave = (f) => { const d = APP.formData(f); APP.run(f.querySelector('button'), 'editClaim', { team: APP.myTeam(), id: d.id, drop: d.drop ? Number(d.drop) : null, bid: d.bid }, 'Claim saved.').then(() => APP.closeDialog()).catch(() => {}); };\n\n  // ---- The kicker and defense bye-week swap, on My Team when it applies\n  APP.byeSwapCard = (team) => {\n    const b = APP.state.boot, s = APP.settings();\n    if (!s.waivers.byeSwap || APP.onEspn() || !b.week.current) return '';\n    const wk = b.week.current, byes = (b.nfl || {}).byes || {}, swaps = ((APP.state.me || {}).swaps || []).filter(w => w.team === team);\n    const out = [];\n    ['K', 'DST'].forEach(pos => {\n      const used = swaps.filter(w => w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0];\n      const nm = (id) => esc(APP.short(APP.player(id).n, APP.player(id).pos));\n      const line = (main, sub, btn) => '<div class=\"swr\"><span class=\"spot lk\">' + esc(APP.pos(pos)) + '</span><div class=\"swt\"><b>' + main + '</b><small>' + sub + '</small></div>' + (btn || '') + '</div>';\n      if (used && used.status === 'active' && used.week === wk) out.push(line(nm(used.temp) + ' fills in for ' + nm(used.original), 'Back after the week'));\n      else if (used && used.status === 'pending') out.push(line('Stand-in: ' + used.choices.map(nm).join(', ') + (used.best ? ', or the best left' : ''), 'At the waiver run (' + hourText(s.waivers.hour) + ')', '<button class=\"btn sm\" data-act=\"swapCancel\" data-id=\"' + esc(used.id) + '\">Cancel</button>'));\n      else if (!used) {\n        const p = APP.rosterRows(team).filter(x => x.pos === pos && Number(byes[x.tm]) === Number(wk))[0];\n        if (p) out.push(line(esc(APP.short(p.n, p.pos)), 'On a bye, free stand-in', '<button class=\"btn sm gold\" data-act=\"swapStart\" data-pos=\"' + pos + '\" data-id=\"' + p.id + '\">Pick Stand-In</button>'));\n      }\n    });\n    return out.length ? '<div class=\"card swapc\">' + out.join('') + '</div>' : '';\n  };\n  APP.actions.swapCancel = (el) => APP.run(el, 'cancelSwap', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Swap canceled.');\n  // Choosing the stand-in: tap up to 3 in the order you want them, and say whether the best one left is fine\n  APP.actions.swapStart = (el) => {\n    const pos = el.getAttribute('data-pos'), original = Number(el.getAttribute('data-id')), lbl = pos === 'K' ? 'Kicker' : 'Defense';\n    APP.state.swapPick = { pos, original, choices: [] };\n    APP.dialog('Pick a Stand-In ' + lbl, '<div class=\"loading\"><span class=\"spin\"></span>Finding who’s available…</div>', { cls: 'sheet', noFocus: true });\n    // only players whose game is still to come this week can fill in\n    APP.api('players', { pos, show: 'available', limit: 60 }).then(r => { APP.state.swapList = (r.players || []).filter(p => { const g = APP.nflGame(p.tm); return g && g !== 'BYE' && g.s === 'pre'; }); drawSwap(); }).catch(e => { APP.closeDialog(); APP.toast(e.message); });\n  };\n  const drawSwap = () => {\n    const sp = APP.state.swapPick, list = APP.state.swapList || [], lbl = sp.pos === 'K' ? 'Kicker' : 'Defense';\n    const rows = list.map(p => { const k = sp.choices.indexOf(p.id); return '<div class=\"prow' + (k > -1 ? ' chosen' : '') + '\" data-act=\"swapToggle\" data-id=\"' + p.id + '\" role=\"button\" tabindex=\"0\"><span class=\"ppos\">' + (k > -1 ? (k + 1) : '') + '</span>' + APP.photo(p) +\n      '<div class=\"tn\"><span class=\"pnn\">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + '</div><div class=\"pnum\">' + APP.projPts(p.proj || 0) + '</div>' +\n      '<div class=\"t2\">' + (APP.gameLine(APP.nflGame(p.tm)) || '–') + '</div><div class=\"t3\">' + (p.status === 'waivers' ? 'On waivers until ' + esc(U.when(p.until)) : 'Free agent: right away') + '</div></div>'; }).join('');\n    APP.dialog('Pick a Stand-In ' + lbl, '<p class=\"muted\">Tap up to 3, in order. A free agent is picked up right away, one on waivers at the waiver run.</p>' +\n      '<div class=\"card list prow-list\">' + (rows ? '<div class=\"prow-h\"><span></span><span></span><span>Player</span><span class=\"pnum\">Proj.</span><span></span><span></span></div>' + rows : '<div class=\"item two\"><div class=\"faint\">Nobody whose game is still to come is available right now.</div><div></div></div>') + '</div>' +\n      '<label class=\"check\"><input type=\"checkbox\" id=\"swapBest\" checked><span>If none of them are left, take the best one left (highest projected)</span></label>' +\n      '<div class=\"btns\"><button class=\"btn gold\" data-act=\"swapGo\">Put In My Swap</button></div>', { cls: 'sheet', noFocus: true });\n  };\n  APP.actions.swapToggle = (el) => { const sp = APP.state.swapPick, id = Number(el.getAttribute('data-id')), k = sp.choices.indexOf(id); if (k > -1) sp.choices.splice(k, 1); else if (sp.choices.length < 3) sp.choices.push(id); else return APP.toast('You can pick up to 3.'); drawSwap(); };\n  APP.actions.swapGo = (el) => {\n    const sp = APP.state.swapPick, best = (document.getElementById('swapBest') || {}).checked;\n    APP.run(el, 'byeSwap', { team: APP.myTeam(), pos: sp.pos, original: sp.original, choices: sp.choices, best }, false).then(r => {\n      APP.closeDialog(); const w = r.swap || {};\n      APP.toast(w.status === 'active' ? 'Done: ' + APP.player(w.temp).n + ' is filling in this week.' : 'Your swap is in. It’s tried when waivers run.', 'ok');\n    }).catch(() => {});\n  };\n\n  APP.actions.dropPick = () => {\n    const team = APP.myTeam(), roster = rosterRows(team).filter(p => !locked(p));\n    APP.dialog('Drop a Player', '<p class=\"muted\">They go on waivers. Players whose game has started this week can’t be dropped until it’s over.</p><div class=\"card list\">' +\n      roster.map(p => '<button class=\"item two drop-p\" type=\"button\" data-act=\"dropOne\" data-id=\"' + p.id + '\"><div class=\"tw\">' + APP.photo(p) + '<div><div class=\"tn\">' + esc(p.n) + '</div><div class=\"t2\">' + esc(APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</div></div></div>' + APP.icon('chev', 'go') + '</button>').join('') + '</div>');\n  };\n})();\n\n;\n/*\n * The app, part 5: Players. Search by name and filter by position, see who's available (or everyone), best\n * projected first, and add a free agent (\"Add (Now)\"), put in a waiver claim (\"Claim (Wed)\"), offer a trade for\n * another team's player, or drop one of your own. Each row: position, picture, the name with his NFL team's logo,\n * his game, his stats so far, then his projection and score.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;\n  const st = APP.state;\n  // The day a waiver claim goes through, like \"Wed\" (league time)\n  const day = (ms) => { try { return new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' }); } catch (e) { return ''; } };\n  // One player row, the same on the Players page and anywhere else a list of players needs one\n  APP.playerRow = (p, button) => {\n    const g = APP.nflGame(p.tm), started = g && g !== 'BYE' && g.s !== 'pre';\n    const stats = started ? APP.statLine(p.pos, p.sa) : '';\n    return '<div class=\"prow\" data-act=\"pcard\" data-id=\"' + p.id + '\" role=\"button\" tabindex=\"0\" aria-label=\"' + esc(p.n) + ': player details\">' +\n      '<span class=\"ppos\">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) +\n      '<div class=\"tn\"><span class=\"pnn\">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +\n      // the projection is bold until his game starts; then his actual points are the number to look at\n      '<div class=\"pnum' + (started ? ' played' : '') + '\">' + (p.proj != null ? APP.projPts(p.proj) : '–') + '</div><div class=\"pnum b\">' + (started ? APP.pts(p.pts || 0) : '–') + '</div>' +\n      '<div class=\"pact\">' + (button || '') + '</div>' +\n      '<div class=\"t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '\">' + (APP.gameLine(g === undefined ? null : g) || '–') + '</div><div class=\"t3\">' + (stats || '–') + '</div></div>';\n  };\n\n  APP.views.players = () => {\n    const f = st.pf || (st.pf = { pos: '', q: '', show: 'available' });\n    const list = st.plist, my = APP.myTeam(), espn = APP.onEspn();\n    if (!list && st.ploading !== pkey()) APP.actions.playersLoad();\n    const btn = (p) => {\n      if (espn) return '';\n      if (p.status === 'free') return '<button class=\"btn sm add\" data-act=\"addStart\" data-id=\"' + p.id + '\">Add (Now)</button>';\n      if (p.status === 'waivers') return '<button class=\"btn sm claim\" data-act=\"addStart\" data-id=\"' + p.id + '\">Claim' + (p.until ? ' (' + esc(day(p.until)) + ')' : '') + '</button>';\n      if (p.status === my) return '<button class=\"btn sm drop\" data-act=\"dropOne\" data-id=\"' + p.id + '\">Drop</button>';\n      if (p.status && p.status !== 'held' && APP.state.boot.teams.some(t => t.id === p.status)) return '<button class=\"btn sm trade\" data-go=\"#trades/new/' + esc(p.status) + '/' + p.id + '\">Trade</button>';\n      return '';\n    };\n    const rows = (list || []).map(p => APP.playerRow(p, btn(p))).join('');\n    const pos = '<div class=\"seg\" role=\"group\" aria-label=\"Position\">' + [['', 'All']].concat(S.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type=\"button\" aria-pressed=\"' + (f.pos === c[0]) + '\" data-act=\"pfPos\" data-v=\"' + c[0] + '\">' + esc(c[1]) + '</button>').join('') + '</div>';\n    const show = '<div class=\"seg\" role=\"group\" aria-label=\"Which players\"><button type=\"button\" aria-pressed=\"' + (f.show === 'available') + '\" data-act=\"pfShow\" data-v=\"available\">Available</button><button type=\"button\" aria-pressed=\"' + (f.show === 'all') + '\" data-act=\"pfShow\" data-v=\"all\">All</button></div>';\n    return APP.title('Players', espn ? '' : 'Best projected first') + (espn ? APP.espnNote('add and drop players') : '') +\n      '<form data-form=\"psearch\" class=\"search\"><input class=\"input\" name=\"q\" type=\"search\" placeholder=\"Search\" aria-label=\"Search\" value=\"' + esc(f.q) + '\" autocomplete=\"off\" enterkeyhint=\"search\">' +\n      (f.q ? '<button type=\"button\" class=\"clr\" data-act=\"pfClear\" aria-label=\"Clear the search\">' + APP.icon('clear') + '</button>' : '') + '</form>' +\n      '<div class=\"segs\">' + show + pos + '</div>' +\n      (st.ploading ? '<div class=\"loading\"><span class=\"spin\"></span>Looking up players…</div>' :\n        '<div class=\"card list prow-list\"><div class=\"prow-h\"><span>Pos</span><span></span><span>Player</span><span class=\"pnum\">Proj.</span><span class=\"pnum\">Score</span><span></span></div>' + (rows || '<div class=\"item two\"><div class=\"faint\">No players found.</div><div></div></div>') + '</div>');\n  };\n  // Which players the page asks for (position, search, Available or All). A tap on another tab while a list is loading\n  // starts that tab's list; the earlier answer is thrown away when it comes, so the list always matches the tabs.\n  const pkey = () => JSON.stringify([st.pf.pos, st.pf.q, st.pf.show]);\n  APP.actions.playersLoad = () => {\n    const key = pkey();\n    st.ploading = key;\n    APP.api('players', Object.assign({}, st.pf)).then(r => {\n      if (key !== pkey()) return;\n      st.plist = r.players; st.extraPlayers = Object.assign(st.extraPlayers || {}, U.byKey(r.players, 'id'));\n    }).catch(e => { if (key === pkey()) APP.toast(e.message); }).then(() => {\n      if (st.ploading === key) st.ploading = false;\n      if (APP.route().name === 'players') APP.render();\n    });\n  };\n  APP.actions.pfPos = (el) => { st.pf.pos = el.getAttribute('data-v'); st.plist = null; APP.render(); };\n  APP.actions.pfShow = (el) => { st.pf.show = el.getAttribute('data-v'); st.plist = null; APP.render(); };\n  APP.actions.pfClear = () => { st.pf.q = ''; st.plist = null; APP.render(); };\n  APP.forms.psearch = (f) => { st.pf.q = f.q.value.trim(); st.plist = null; APP.render(); };\n  APP.actions.pcard = (el, e) => { if (e && e.target && e.target.closest('button, a')) return; APP.openCard(Number(el.getAttribute('data-id')), el); };\n  // Drop one of your own players (from the All list)\n  APP.actions.dropOne = (el) => {\n    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam();\n    APP.closeDialog();\n    APP.confirm('Drop ' + p.n + '?', 'They go on waivers, and any team can claim them.', 'Drop', true).then(y => {\n      if (y) APP.run(null, 'drop', { team, drop: id }, 'Dropped ' + p.n + '.').then(() => { st.plist = null; APP.render(); }).catch(() => {});\n    });\n  };\n\n  // Adding a player: choose who to drop if the roster is full, a bid if the league bids, then confirm in plain words\n  APP.actions.addStart = (el) => {\n    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam(), b = APP.state.boot, s = APP.settings();\n    if (!team) return APP.toast('You need a team first.');\n    const roster = (b.rosters[team] || []).filter(e => e.slot !== 'IR');\n    const full = roster.length >= S.rosterSize(s);\n    const claim = p.status === 'waivers';\n    const dropList = roster.map(e => Object.assign({ id: Number(e.id) }, APP.player(e.id))).filter(x => !APP.lockedPlayer(x));\n    const pending = ((APP.state.me || {}).claims || []).filter(c => c.team === team && c.status === 'pending').length;\n    APP.dialog((claim ? 'Claim ' : 'Add ') + p.n,\n      '<form data-form=\"addGo\"><input type=\"hidden\" name=\"add\" value=\"' + id + '\"><input type=\"hidden\" name=\"claim\" value=\"' + (claim ? 1 : 0) + '\">' +\n      (claim ? '<p class=\"muted\">' + esc(p.n) + ' is on waivers until ' + esc(U.when(p.until, { date: true })) + '. If more than one team claims them, ' + ({ faab: 'the highest bid wins', rolling: 'the team highest in the waiver order gets them', reverse: 'the team highest in this week’s waiver order gets them', reverseTotal: 'the team highest in this week’s waiver order gets them' }[s.waivers.type]) + '.' +\n        (pending ? ' This will be claim ' + (pending + 1) + ' on your Claims page, where you can change the order.' : '') + '</p>' : '') +\n      '<label class=\"field\"><span>' + (full ? 'Who do you want to drop?' : 'Drop someone? (optional)') + '</span><select class=\"input\" name=\"drop\"' + (full ? ' required' : '') + '>' + (full ? '<option value=\"\">Pick a player</option>' : '<option value=\"\">Nobody</option>') +\n      dropList.map(x => '<option value=\"' + x.id + '\">' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select>' + (full ? '<small>Your roster is full, so someone has to go.</small>' : '') + '</label>' +\n      (claim && b.faab ? '<label class=\"field\"><span>Your bid</span><input class=\"input\" name=\"bid\" type=\"number\" inputmode=\"numeric\" min=\"' + (s.waivers.zeroBids ? 0 : 1) + '\" max=\"' + b.faab[team] + '\" value=\"' + (s.waivers.zeroBids ? 0 : 1) + '\"><small>You have ' + U.money(b.faab[team]) + ' left.</small></label>' : '') +\n      '<button class=\"btn ' + (claim ? 'claim' : 'add') + ' block\" type=\"submit\">' + (claim ? 'Put In My Claim' : 'Add ' + esc(p.n)) + '</button></form>');\n  };\n  APP.forms.addGo = (f) => {\n    const d = APP.formData(f), team = APP.myTeam(), btn = f.querySelector('button[type=submit]');\n    const body = { team, add: Number(d.add), drop: d.drop ? Number(d.drop) : null, bid: d.bid };\n    APP.run(btn, d.claim === '1' ? 'claim' : 'add', body, d.claim === '1' ? 'Claim saved. It’s on your Claims page, where you can change the order.' : 'Added to your bench.')\n      .then(() => { APP.closeDialog(); st.plist = null; if (APP.route().name === 'players') APP.render(); }).catch(() => {});\n  };\n})();\n\n;\n/*\n * The app, part 6: Trades. Offers you've received and sent, making an offer (pick a team, then the players each side\n * gives), accepting or declining, and league votes when the league reviews trades.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP;\n  const names = (ids) => APP.joinLine(ids.map(id => APP.player(id).n)) || 'nothing';\n  const STATUS = { offered: 'Waiting for an answer', review: 'Accepted, waiting for review', waiting: 'Accepted, goes through when this week’s games are over', done: 'Done', rejected: 'Declined', cancelled: 'Canceled', vetoed: 'Vetoed', failed: 'Couldn’t go through' };\n\n  APP.views.trades = (mode, other) => {\n    if (APP.onEspn()) return APP.title('Trades') + APP.espnNote('trades happen');\n    if (mode === 'new') return APP.views.tradeNew(other);\n    const me = APP.state.me, team = APP.myTeam(), s = APP.settings();\n    if (!s.trades.allowed) return APP.title('Trades') + '<div class=\"card empty\"><p class=\"sub\">Trades are turned off in this league.</p></div>';\n    const list = (me.trades || []).slice().sort((a, b) => b.at - a.at);\n    const card = (t) => {\n      const mine = t.from === team, theirs = t.to === team;\n      const btns = t.status === 'offered' && theirs ? '<button class=\"btn gold\" data-act=\"tradeYes\" data-id=\"' + t.id + '\">Accept</button><button class=\"btn\" data-act=\"tradeNo\" data-id=\"' + t.id + '\">Decline</button>' :\n        t.status === 'offered' && mine ? '<button class=\"btn\" data-act=\"tradeCancel\" data-id=\"' + t.id + '\">Cancel My Offer</button>' :\n        t.status === 'review' && s.trades.review === 'vote' && !mine && !theirs ? '<button class=\"btn danger\" data-act=\"tradeVeto\" data-id=\"' + t.id + '\">Vote to Veto</button><button class=\"btn\" data-act=\"tradeOk\" data-id=\"' + t.id + '\">It’s Fair</button>' :\n        t.status === 'review' && APP.isCommish() && s.trades.review === 'commish' ? '<button class=\"btn gold\" data-act=\"tradeApprove\" data-id=\"' + t.id + '\">Approve</button><button class=\"btn danger\" data-act=\"tradeReject\" data-id=\"' + t.id + '\">Veto</button>' : '';\n      return '<div class=\"card form\"><div class=\"kind\">' + U.esc(STATUS[t.status] || t.status) + '</div>' +\n        '<p><b>' + U.esc(APP.team(t.from).name) + '</b> gives: ' + U.esc(names(t.give)) + '</p><p><b>' + U.esc(APP.team(t.to).name) + '</b> gives: ' + U.esc(names(t.get)) + '</p>' +\n        (t.dropFrom && t.dropFrom.length ? '<p class=\"muted\">' + U.esc(APP.team(t.from).name) + ' also drops ' + U.esc(names(t.dropFrom)) + '</p>' : '') + (t.note ? '<p class=\"muted\">“' + U.esc(t.note) + '”</p>' : '') +\n        (t.note2 ? '<p class=\"muted\">' + U.esc(t.note2) + '</p>' : '') + (btns ? '<div class=\"btns\">' + btns + '</div>' : '') + '</div>';\n    };\n    const how = { none: 'Accepted trades go through right away', commish: 'The commissioner approves accepted trades', vote: 'The league can veto accepted trades (' + s.trades.vetoVotes + ' votes)' }[s.trades.review];\n    return APP.title('Trades', how + (s.trades.deadlineWeek ? ' (deadline: week ' + s.trades.deadlineWeek + ')' : '')) +\n      '<div class=\"btns\" style=\"margin-top:0\"><button class=\"btn gold\" data-go=\"#trades/new\">Make an Offer</button></div>' + (list.length ? APP.section('Offers') + list.map(card).join('') : '<div class=\"card empty\"><p class=\"sub\">No trade offers right now.</p></div>');\n  };\n  APP.views.tradeNew = (other) => {\n    const b = APP.state.boot, team = APP.myTeam(), t = APP.state.tdraft || (APP.state.tdraft = { to: other || '', give: [], get: [], note: '' });\n    if (other && t.to !== other) Object.assign(t, { to: other, get: [] });\n    const others = b.teams.filter(x => x.id !== team);\n    const list = (tm, picked, act) => (b.rosters[tm] || []).map(e => { const p = APP.player(e.id); return '<label class=\"check\"><input type=\"checkbox\" data-change=\"' + act + '\" value=\"' + e.id + '\"' + (picked.indexOf(Number(e.id)) > -1 ? ' checked' : '') + '><span><b>' + U.esc(p.n) + '</b> <span class=\"muted small\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</span></span></label>'; }).join('');\n    return APP.back('#trades', 'Trades') + APP.title('Make an Offer') +\n      '<label class=\"field\"><span>Trade with</span><select class=\"input\" data-change=\"tradeTo\"><option value=\"\">Pick a team</option>' + others.map(x => '<option value=\"' + x.id + '\"' + (x.id === t.to ? ' selected' : '') + '>' + U.esc(x.name) + '</option>').join('') + '</select></label>' +\n      (t.to ? APP.section('You Give') + '<div class=\"card form\">' + list(team, t.give, 'tradeGive') + '</div>' + APP.section('You Get') + '<div class=\"card form\">' + list(t.to, t.get, 'tradeGet') + '</div>' +\n        '<label class=\"field\"><span>A note (optional)</span><input class=\"input\" data-change=\"tradeNote\" value=\"' + U.esc(t.note) + '\" maxlength=\"300\"></label>' +\n        (t.give.length || t.get.length ? '<p class=\"muted\">You give ' + U.esc(names(t.give)) + ' and get ' + U.esc(names(t.get)) + '.</p>' : '') + '<button class=\"btn gold block\" data-act=\"tradeSend\"' + (t.give.length || t.get.length ? '' : ' disabled') + '>Send the Offer</button>' : '');\n  };\n  const tog = (arr, v, on) => { v = Number(v); const i = arr.indexOf(v); if (on && i < 0) arr.push(v); if (!on && i > -1) arr.splice(i, 1); };\n  APP.actions.tradeTo = (el) => { APP.state.tdraft = { to: el.value, give: (APP.state.tdraft || {}).give || [], get: [], note: '' }; APP.render(); };\n  APP.actions.tradeGive = (el) => { tog(APP.state.tdraft.give, el.value, el.checked); APP.render(); };\n  APP.actions.tradeGet = (el) => { tog(APP.state.tdraft.get, el.value, el.checked); APP.render(); };\n  APP.actions.tradeNote = (el) => { APP.state.tdraft.note = el.value; };\n  APP.actions.tradeSend = (el) => {\n    const t = APP.state.tdraft;\n    APP.run(el, 'trade', { from: APP.myTeam(), to: t.to, give: t.give, get: t.get, note: t.note }, 'Offer sent.').then(() => { APP.state.tdraft = null; APP.go('#trades'); }).catch(() => {});\n  };\n  const pickDrops = (t) => new Promise(resolve => {\n    // If accepting would put you over the roster limit, choose who to drop first\n    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam();\n    const after = (b.rosters[team] || []).filter(e => e.slot !== 'IR').length - t.get.length + t.give.length;\n    const over = after - LH.settings.rosterSize(s);\n    if (over <= 0) return resolve([]);\n    const keep = (b.rosters[team] || []).filter(e => t.get.indexOf(Number(e.id)) < 0);\n    APP.dialog('Choose Who to Drop', '<p>This trade gives you ' + after + ' players, and the most is ' + LH.settings.rosterSize(s) + '. Pick ' + U.plural(over, 'player') + ' to drop.</p><form id=\"dropsF\">' +\n      keep.map(e => '<label class=\"check\"><input type=\"checkbox\" name=\"d\" value=\"' + e.id + '\"><span>' + U.esc(APP.player(e.id).n) + '</span></label>').join('') + '<button class=\"btn gold block\" type=\"submit\">Accept the Trade</button></form>');\n    document.getElementById('dropsF').onsubmit = (ev) => { ev.preventDefault(); const ids = [].slice.call(ev.target.querySelectorAll('input:checked')).map(x => Number(x.value)); if (ids.length < over) return APP.toast('Pick ' + over + '.'); APP.closeDialog(); resolve(ids); };\n  });\n  const find = (id) => (APP.state.me.trades || []).filter(t => t.id === id)[0];\n  APP.actions.tradeYes = (el) => { const t = find(el.getAttribute('data-id')); pickDrops(t).then(drops => APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: t.id, accept: true, dropTo: drops }, 'Trade accepted.')); };\n  APP.actions.tradeNo = (el) => APP.confirm('Decline This Offer?', 'The other team will be told you said no.', 'Decline').then(y => { if (y) APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: el.getAttribute('data-id'), accept: false }, 'Declined.'); });\n  APP.actions.tradeCancel = (el) => APP.run(el, 'tradeCancel', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Offer canceled.');\n  APP.actions.tradeVeto = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: true }, 'Your veto vote is in.');\n  APP.actions.tradeOk = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: false }, 'Thanks for voting.');\n  APP.actions.tradeApprove = (el) => APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: true }, 'Approved.');\n  APP.actions.tradeReject = (el) => APP.confirm('Veto This Trade?', 'Both teams will be told.', 'Veto It', true).then(y => { if (y) APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: false }, 'Vetoed.'); });\n})();\n\n;\n/*\n * The app, part 7: the league, in the league site's own look. Standings (overall and by division), Total Points with\n * every week's scores and the weekly high scores, the playoff bracket, Money, Activity, League History (with the\n * commissioner's editor), League Rules (with the full scoring table), and the More menu.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc, st = APP.state;\n  const chev = () => APP.icon('chev', 'chev');\n  // Standings and Points, the same size on both pages (a page's own choices go on the next line)\n  // Standings | Points, and the divisions beside it on the same row (they wrap only on the narrowest phones)\n  const sub = (cur, more) => '<div class=\"segs ' + (more ? 'two' : 'one') + '\"><div class=\"seg\" role=\"group\" aria-label=\"Standings pages\">' + [['standings', 'Standings'], ['points', 'Points']]\n    .map(x => '<button type=\"button\" data-go=\"#' + x[0] + '\" aria-pressed=\"' + (cur === x[0]) + '\">' + x[1] + '</button>').join('') + '</div>' + (more || '') + '</div>';\n  const nameCell = (id) => '<div class=\"tw\">' + APP.logo(id, 'sm') + '<div><div class=\"tn\">' + esc(APP.team(id).name) + '</div>' + APP.mgr(id) + '</div></div>';\n  const finished = () => Object.keys(APP.state.boot.results || {}).map(Number).sort((a, b) => a - b);\n  const seasonTotal = (id) => U.sum(finished(), w => U.num(APP.state.boot.results[w][id]));\n\n  // ---- Standings\n  // The space a division's missing teams would take, so the page stays the same height (and Safari's bars don't jump)\n  const padStand = () => document.querySelectorAll('.stand-pad').forEach(el => {\n    const row = el.parentNode.querySelector('.tbl tbody tr:not(.cutline)');\n    el.style.height = row ? Math.round(Number(el.getAttribute('data-rows')) * row.getBoundingClientRect().height) + 'px' : '0';\n  });\n  APP.views.standings = (mode) => {\n    const b = APP.state.boot, s = APP.settings(), rows = b.standings || [], divs = b.divisions || [];\n    mode = mode || 'overall';\n    const started = rows.some(r => r.w + r.l + r.t > 0);\n    let list = rows.slice();\n    if (mode !== 'overall') list = list.filter(r => APP.team(r.id).division === mode);\n    const ties = rows.some(r => r.t);\n    const divSeg = divs.length ? '<div class=\"seg\" role=\"group\" aria-label=\"Choose standings\">' + [['overall', 'Overall']].concat(divs.map(d => [d.id, d.name]))\n      .map(x => '<button type=\"button\" data-go=\"#standings/' + esc(x[0]) + '\" aria-pressed=\"' + (mode === x[0]) + '\">' + esc(x[1]) + '</button>').join('') + '</div>' : '';\n    const dp = LH.settings.divPlayoffs(s);\n    let html = APP.title('Standings', dp ? 'The top ' + dp.per + ' in each division make the playoffs' : 'The top ' + s.playoffs.teams + ' make the playoffs') + sub('standings', divSeg);\n    html += '<div class=\"card tbl-wrap\"><table class=\"tbl\"><thead><tr><th>#</th><th>Team</th><th class=\"num\">Record</th><th class=\"num\">Points</th></tr></thead><tbody>';\n    // The Playoff Line takes the place of the line between the last team in and the first team out\n    // (playoffs by division: the line is in each division's own standings)\n    const cut = dp ? (mode !== 'overall' ? dp.per : 0) : mode === 'overall' ? s.playoffs.teams : 0;\n    const cutAt = cut && started && list.length > cut ? cut : -1;\n    list.forEach((r, i) => {\n      if (i === cutAt) html += '<tr class=\"cutline\" aria-hidden=\"true\"><td colspan=\"4\"><div><span>Playoff Line</span></div></td></tr>';\n      html += '<tr class=\"tap' + (i === cutAt - 1 ? ' cut-above' : '') + '\" data-go=\"#teamview/' + esc(r.id) + '\"><td class=\"rk\">' + (mode === 'overall' ? r.rank : i + 1) + '</td><td class=\"tm\">' + nameCell(r.id) + '</td><td class=\"num big\">' + r.w + '-' + r.l + (ties ? '-' + r.t : '') + '</td><td class=\"num\">' + APP.pts(r.pf) + '</td></tr>';\n    });\n    html += '</tbody></table></div>';\n    const tb = { points: 'total points', h2h: 'head-to-head record, then total points', division: 'division record, then total points' }[s.schedule.tiebreak];\n    if (tb) html += '<p class=\"sub\" style=\"margin-top:10px\">Ties in the standings are broken by ' + tb + '.</p>';\n    // once the playoffs start, the bracket is here too\n    if (b.bracket) html += APP.views.playoffs(true);\n    // a division shows fewer teams; the space the others would take stays, so the page doesn't get shorter\n    if (list.length < rows.length) { html += '<div class=\"stand-pad\" data-rows=\"' + (rows.length - list.length) + '\" aria-hidden=\"true\"></div>'; APP.onScreen(padStand); }\n    return html;\n  };\n\n  // ---- Total Points\n  // Every team's score for each week: finished weeks, and this week so far\n  const weekly = () => {\n    const b = APP.state.boot, out = { max: 0, weeks: [] }, cur = b.week.shown && !(b.results || {})[b.week.shown] ? b.week.shown : 0;\n    finished().forEach(w => { const sc = b.results[w]; Object.keys(sc).forEach(k => { out.max = Math.max(out.max, U.num(sc[k])); }); out.weeks.push({ n: w, live: false, scores: sc }); });\n    if (cur) { const sc = {}; let any = false; Object.keys(b.scores || {}).forEach(id => { const a = U.num(b.scores[id].actual); if (a > 0) any = true; sc[id] = a; out.max = Math.max(out.max, a); }); if (any) out.weeks.push({ n: cur, live: true, scores: sc }); }\n    return out;\n  };\n  // Weekly high scores (ties split the prize)\n  const highs = () => finished().map(w => {\n    const sc = APP.state.boot.results[w], ids = Object.keys(sc); if (!ids.length) return null;\n    const top = Math.max.apply(null, ids.map(id => U.num(sc[id])));\n    return { n: w, score: top, teams: ids.filter(id => U.num(sc[id]) === top) };\n  }).filter(Boolean);\n  const weekList = (id, W, hi, extra) => {\n    const s = APP.settings(), fin = [];\n    let rows = '', po = false;\n    W.weeks.forEach(w => {\n      const v = w.scores[id]; if (v == null) return;\n      let rank = 1; Object.keys(w.scores).forEach(k => { if (U.num(w.scores[k]) > U.num(v)) rank++; });\n      if (!w.live) fin.push({ n: w.n, v: U.num(v) });\n      const high = !w.live && hi.some(h => h.n === w.n && h.teams.indexOf(id) > -1);\n      if (w.n > s.schedule.regularWeeks && !po) { po = true; rows += '<div class=\"wsec\">Playoffs</div>'; }\n      rows += '<div class=\"wkr' + (high ? ' hi' : '') + (w.live ? ' live' : '') + '\"><span class=\"wn\">Week ' + w.n + '</span><span class=\"wb\"><i style=\"width:' + (W.max > 0 ? Math.max(2, Math.round(U.num(v) / W.max * 100)) : 0) + '%\"></i></span>' +\n        '<b class=\"ws\">' + APP.pts(v) + '</b><span class=\"wr\">' + (w.live ? 'So Far' : APP.ordinal(rank)) + '</span></div>';\n    });\n    if (!rows) return '<div class=\"wkl\"><p class=\"sub\">No weekly scores yet.</p></div>';\n    const more = (extra || []).map(x => '<span>' + x[0] + ': <b>' + x[1] + '</b></span>').join('');\n    let sum = more ? '<div class=\"wkl-sum\">' + more + '</div>' : '';\n    if (fin.length > 1) sum = '<div class=\"wkl-sum\">' + more + '<span>Average: <b>' + APP.projPts(U.sum(fin, x => x.v) / fin.length) + '</b></span></div>';\n    return '<div class=\"wkl\">' + sum + rows + '</div>';\n  };\n  APP.views.points = () => {\n    const b = APP.state.boot, s = APP.settings(), W = weekly(), hi = highs(), open = APP.state.ptOpen || (APP.state.ptOpen = {});\n    const reg = s.schedule.regularWeeks;\n    const list = b.teams.map(t => {\n      const regular = U.sum(finished().filter(w => w <= reg), w => U.num(b.results[w][t.id])), playoffs = U.sum(finished().filter(w => w > reg), w => U.num(b.results[w][t.id]));\n      const live = W.weeks.filter(w => w.live)[0];\n      return { id: t.id, total: U.round(regular + playoffs, 2), regular, playoffs, running: live ? U.round(regular + playoffs + U.num(live.scores[t.id]), 2) : 0 };\n    }).sort((x, y) => y.total - x.total || y.running - x.running);\n    const top = list.length ? list[0].total : 0, paid = (s.money.enabled ? (s.money.payouts.points || []).filter(x => x > 0).length : 3) || 3;\n    let html = APP.title('Total Points', 'Every point from week 1 through the playoffs') + sub('points') + '<div class=\"card race-list\"><div class=\"pr-h ch\"><span>#</span><span>Team</span><span>Points</span></div>';\n    // the bars leave room for this week's points so far (the lighter part of each bar)\n    const scale = list.reduce((m, t) => Math.max(m, t.total, t.running), 0);\n    list.forEach((t, i) => {\n      const width = scale > 0 ? Math.max(2, Math.round(t.total / scale * 100)) : 0, more = t.running > t.total && scale > 0 ? Math.round((t.running - t.total) / scale * 100) : 0;\n      const row = '<div class=\"rk\">' + (i + 1) + '</div>' + APP.logo(t.id, 'sm') + '<div class=\"who\"><div class=\"tn\">' + esc(APP.team(t.id).name) + '</div>' + APP.mgr(t.id) + '</div>' +\n        '<div class=\"pr-t\"><div class=\"tot\">' + APP.pts(t.total) + '</div><div class=\"pb\">' + (i === 0 ? 'Leader' : '−' + APP.ptsGap(top, t.total)) + '</div></div>' + chev() +\n        '<div class=\"bar\"><i style=\"width:' + width + '%\"></i>' + (more ? '<i class=\"lv\" style=\"width:' + more + '%\"></i>' : '') + '</div>';\n      const extra = (t.playoffs > 0 ? [['Regular Season', APP.pts(t.regular)], ['Playoffs', APP.pts(t.playoffs)]] : []).concat(t.running > t.total ? [['Including This Week', APP.pts(t.running)]] : []);\n      html += '<details class=\"pr-d\" data-act=\"ptToggle\" data-id=\"' + esc(t.id) + '\"' + (open[t.id] ? ' open' : '') + '><summary class=\"pr' + (i < paid && top > 0 ? ' paid' : '') + '\">' + row + '</summary>' + weekList(t.id, W, hi, extra) + '</details>';\n    });\n    html += '</div>';\n    if (s.money.enabled && s.money.weeklyPrize) {\n      html += APP.section('Weekly High Score', 'Each week’s top scorer wins ' + APP.money(s.money.weeklyPrize));\n      if (!hi.length) html += '<div class=\"card empty\"><p class=\"sub\">No weekly winners yet. Each week’s winner shows here once the week is final.</p></div>';\n      else {\n        html += '<div class=\"weeks\">' + hi.map(h => '<div class=\"card wk\"><div class=\"k\">Week ' + h.n + '</div>' + h.teams.map(id => '<div class=\"v\">' + esc(APP.team(id).name) + (h.teams.length > 1 ? ' <span class=\"sub\">(1/' + h.teams.length + ')</span>' : '') + '</div>').join('') + '<div class=\"s\">' + APP.pts(h.score) + '</div></div>').join('') + '</div>';\n        const tally = {};\n        hi.forEach(h => h.teams.forEach(id => { const t = tally[id] = tally[id] || { wins: 0, won: 0 }; t.wins += 1 / h.teams.length; t.won += s.money.weeklyPrize / h.teams.length; }));\n        html += '<div class=\"card\" style=\"margin-top:12px\"><table class=\"tbl\"><thead><tr><th>Team</th><th class=\"num\">Wins</th><th class=\"num\">Won</th></tr></thead><tbody>' +\n          Object.keys(tally).sort((x, y) => tally[y].wins - tally[x].wins || tally[y].won - tally[x].won).map(id => '<tr><td class=\"tm\">' + nameCell(id) + '</td><td class=\"num big\">' + U.round(tally[id].wins, 2) + '</td><td class=\"num\">' + APP.money(tally[id].won) + '</td></tr>').join('') + '</tbody></table></div>';\n      }\n    }\n    return html;\n  };\n  // A tap on a team opens its weekly scores (the app's click handler stops the browser's own toggle, so it's done here)\n  APP.actions.ptToggle = (el, e) => {\n    const sm = e && e.target.closest('summary');\n    if (!sm || sm.parentNode !== el) return;\n    el.open = !el.open; APP.state.ptOpen[el.getAttribute('data-id')] = el.open;\n  };\n\n  // ---- Playoffs\n  // The bracket: its own page (for links), and part of the Standings page once the playoffs start\n  APP.views.playoffs = (inStandings) => {\n    const b = APP.state.boot, s = APP.settings(), br = b.bracket, wk = b.week.shown || 0;\n    let html = '';\n    if (!br) {\n      const byId = U.byKey(b.standings || [], 'id'), rows = LH.season.seeds(s, b.standings || []).map(x => byId[x.team]).filter(Boolean), pw = LH.settings.playoffWeeks(s);\n      return html + APP.title('Playoffs', 'If the season ended today (weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + ')') + sub('standings') +\n        '<div class=\"card status-list\">' + rows.map((r, i) => '<div class=\"st alive\"><span class=\"sd\">' + (i + 1) + '</span>' + nameCell(r.id) + '<span class=\"tag\">' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + '</span></div>').join('') + '</div>';\n    }\n    const hl = APP.state.hlTeam || '', status = {};\n    const view = (x, g, r) => {\n      if (!x || x.tbd || !x.team) return { team: '', seed: x && x.seed, score: null, proj: null, done: false };\n      const live = r.weeks.indexOf(wk) > -1 && r.weeks.length === 1, sc = (b.scores || {})[x.team];\n      if (live && sc) return { team: x.team, seed: x.seed, score: sc.actual, proj: sc.proj, done: !!(sc.final || sc.done) };\n      return { team: x.team, seed: x.seed, score: x.score != null ? x.score : null, proj: null, done: !!g.winner };\n    };\n    const rounds = br.rounds.map((r, i) => {\n      const future = r.weeks[0] > wk && wk, games = r.games.slice().sort((x, y) => (x.kind === 'third') - (y.kind === 'third'));\n      const cell = (g) => {\n        if (g.bye) return '';\n        const A = view(g.a, g, r), B = view(g.b, g, r);\n        let w = g.winner;\n        if (!w && A.team && B.team && A.done && B.done && A.score != null) w = A.score > B.score ? 'a' : B.score > A.score ? 'b' : '';\n        if (w === 'a' || w === 'b') {\n          const Wt = w === 'a' ? A : B, Lt = w === 'a' ? B : A;\n          if (g.kind === 'final') { status[Wt.team] = { label: 'Champion' }; status[Lt.team] = { label: 'Runner-Up', out: true }; }\n          else if (g.kind === 'third') { status[Wt.team] = { label: 'Third Place', out: true }; status[Lt.team] = { label: 'Fourth Place', out: true }; }\n          else status[Lt.team] = { label: 'Lost in ' + r.name, out: true };\n        }\n        const row = (S, win, lose) => {\n          if (!S.team) return '<div class=\"bteam tbd\"><span class=\"sd\">' + esc(S.seed || '') + '</span><span class=\"nm\">TBD</span><span class=\"sc\"></span></div>';\n          const pj = !S.done && S.proj != null ? '<span class=\"pj\">Proj. ' + APP.projPts(S.proj, S.score) + '</span>' : '';\n          return '<div class=\"bteam' + (win ? ' win' : '') + (lose ? ' lose' : '') + (hl === S.team ? ' hl' : '') + '\"><span class=\"sd\">' + esc(S.seed || '') + '</span><span class=\"nm\">' + APP.logo(S.team, 'xs') + esc(APP.team(S.team).name) + pj + '</span><span class=\"sc\">' + (future || S.score == null ? '' : APP.pts(S.score)) + '</span></div>';\n        };\n        const inner = row(A, w === 'a', w === 'b') + row(B, w === 'b', w === 'a'), cls = 'card bgame' + (g.kind === 'final' && w ? ' champ' : '');\n        return !future && A.team && B.team && r.weeks.indexOf(wk) > -1 ? '<a class=\"' + cls + '\" href=\"#m/' + esc(A.team) + '/' + esc(B.team) + '\" aria-label=\"Matchup details for ' + esc(APP.team(A.team).name + ' vs ' + APP.team(B.team).name) + '\">' + inner + '</a>' : '<div class=\"' + cls + '\">' + inner + '</div>';\n      };\n      const main = games.filter(g => g.kind !== 'third'), third = games.filter(g => g.kind === 'third')[0];\n      return '<div class=\"round\"><div class=\"round-head\"><b>' + esc(r.name) + '</b><span>Week ' + r.weeks.join(' and ') + '</span></div><div class=\"games\">' + main.map(cell).join('') +\n        (third ? '<div class=\"glabel\">Third Place Game</div>' + cell(third) : '') + '</div></div>';\n    }).join('');\n    const seeds = LH.season.seeds(s, b.standings || []);\n    const list = seeds.map(x => { const st = status[x.team] || { label: 'Alive' }; return '<button type=\"button\" class=\"st ' + (st.out ? 'out' : 'alive') + (hl === x.team ? ' hl' : '') + '\" data-act=\"hlTeam\" data-id=\"' + esc(x.team) + '\"><span class=\"sd\">' + x.seed + '</span>' + nameCell(x.team) + '<span class=\"tag\">' + esc(st.label) + '</span></button>'; }).join('');\n    return html + (inStandings === true ? APP.section('Playoffs', 'Click matchup for further details') : APP.title('Playoffs', 'Click matchup for further details') + sub('standings')) + '<div class=\"bracket' + (hl ? ' focus' : '') + '\">' + rounds + '</div>' +\n      (list ? APP.section('Playoff Teams', 'Click team to follow its path') + '<div class=\"card status-list\">' + list + '</div>' : '');\n  };\n  APP.actions.hlTeam = (el) => { const id = el.getAttribute('data-id'); APP.state.hlTeam = APP.state.hlTeam === id ? '' : id; APP.render(); };\n\n  // ---- Activity\n  // Each move: the team (smaller), then each player added (a green +) over each player dropped (a red −), with how\n  // he came: (Waiver), (Free Agent), (Trade), and so on. A trade shows once, both teams' sides together. A claim that\n  // didn't go through isn't here: each manager sees his own under My Claims, Recent Results.\n  const HOW = { add: 'Free Agent', claim: 'Waiver', swap: 'Bye-Week Swap', commish: 'Commissioner', undo: 'Commissioner' };\n  const pRow = (id, plus, how) => { const p = APP.player(id); return '<div class=\"act-p\"><span class=\"act-i ' + (plus ? 'in' : 'out') + '\" aria-label=\"' + (plus ? 'Added' : 'Dropped') + '\">' + (plus ? '+' : '−') + '</span><span class=\"act-pos\">' + esc(APP.pos(p.pos)) + '</span><b>' + esc(p.n) + '</b>' + (how ? ' <span class=\"act-how\">(' + esc(how) + ')</span>' : '') + '</div>'; };\n  const side = (team, adds, drops, how, gave, fee, extra, tail) => '<div class=\"act-s\">' + APP.logo(team, 'sm') + '<div class=\"act-b\"><div class=\"act-t\"><span class=\"tn\">' + esc(APP.team(team).name) + (fee ? ' (' + APP.money(fee) + ')' : '') + '</span>' + (extra || '') + '</div>' +\n    (adds || []).map(id => pRow(id, true, how)).join('') + (drops || []).map(id => pRow(id, false, gave && gave.indexOf(id) > -1 ? 'Trade' : '')).join('') + (tail || '') + '</div></div>';\n  APP.views.activity = () => {\n    const b = APP.state.boot, s = APP.settings(), showFee = s.money.enabled && s.money.showFees;\n    // (a commissioner's lineup change moves nobody on or off a team, so it isn't here)\n    const all = (b.tx || []).filter(t => !t.undone && ((t.adds || []).length || (t.drops || []).length)), byTrade = {};\n    all.filter(t => t.type === 'trade').forEach(t => { (byTrade[t.tradeId] = byTrade[t.tradeId] || []).push(t); });\n    const items = all.filter(t => !(t.type === 'trade' && t.mirror && (byTrade[t.tradeId] || []).length > 1)).map(t => {\n      const when = '<span class=\"act-w\">' + esc(U.when(t.at, { date: true }).replace(/,[^,]*$/, '')) + '</span>';\n      if (t.type === 'trade') {\n        const other = (byTrade[t.tradeId] || []).filter(x => x !== t)[0];\n        const gaveA = other ? other.adds : t.drops, gaveB = other ? t.adds : [];\n        return '<div class=\"act trade\"><div class=\"act-k\">Trade' + when + '</div>' + side(t.team, t.adds, t.drops, 'Trade', gaveA, showFee && t.fee) + (other ? side(other.team, other.adds, other.drops, 'Trade', gaveB, showFee && other.fee) : '') + '</div>';\n      }\n      const note = (t.type === 'commish' || t.type === 'undo') && t.note && !/^(Commissioner move|Commissioner changed the lineup)$/.test(t.note) ? '<div class=\"act-n\">' + esc(t.note) + '</div>' : '';\n      return '<div class=\"act\">' + side(t.team, t.adds, t.drops, HOW[t.type] || '', null, showFee && t.fee, when, note) + '</div>';\n    }).join('');\n    return APP.title('Activity', 'Every pickup, drop, and trade') + '<div class=\"card list acts\">' + (items || '<div class=\"item two\"><div class=\"faint\">Nothing yet.</div><div></div></div>') + '</div>';\n  };\n\n  // ---- Money\n  APP.views.money = () => {\n    const b = APP.state.boot, m = b.money, s = APP.settings();\n    if (!m) return APP.title('Money') + '<div class=\"card empty\"><p class=\"sub\">This league doesn’t track money in the app.</p></div>';\n    const paidIn = U.sum(m.teams, r => r.paid);\n    let html = APP.title('Money', 'Dues, fees, and winnings for every manager') +\n      '<div class=\"card pot split\"><div><div class=\"sub\">Total Pot</div><div class=\"big\">' + APP.money(m.pot) + '</div></div><div class=\"parts\"><div><span>Entry Fees</span><b>' + APP.money(m.entries) + '</b></div><div><span>Keeper Fees</span><b>' + APP.money(m.keeperFees) + '</b></div>' +\n      '<div><span>Transaction Fees</span><b>' + APP.money(m.fees) + '</b></div><div><span>Paid In So Far</span><b>' + APP.money(paidIn) + '</b></div></div></div>';\n    const line = (label, v) => '<div><span>' + esc(label) + '</span><b>' + APP.money(v, true) + '</b></div>';\n    const count = (n) => n ? ' (' + n + ')' : '';\n    // one line per keeper: \"Keeper Fee (J. Sample, R2)\"\n    const keeperLines = (r) => (r.keepers && r.keepers.length ? r.keepers : r.keeper ? [{ fee: r.keeper }] : []).map(k => {\n      const p = k.id ? APP.player(k.id) : null, who = p && !/^Player \\d/.test(p.n) ? APP.short(p.n, p.pos) : '';\n      return line('Keeper Fee' + (who || k.round ? ' (' + [who, k.round ? 'R' + k.round : ''].filter(Boolean).join(', ') + ')' : ''), -k.fee);\n    }).join('');\n    html += APP.section('Balances', 'Click name for further details') + '<div class=\"card people\">' + m.teams.slice().sort((x, y) => (x.balance - y.balance) || APP.team(x.team).name.localeCompare(APP.team(y.team).name)).map(r => {\n      const cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', t = APP.team(r.team);\n      return '<details class=\"person\"><summary><div class=\"tw\">' + APP.logo(r.team, 'sm') + '<div><div class=\"tn\">' + esc(t.manager || t.name) + '</div><div class=\"mg\">' + esc(t.manager ? t.name : '') + '</div></div></div>' +\n        '<div class=\"bal ' + cls + '\"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div>' + chev() + '</summary>' +\n        '<div class=\"lines\">' + line('Entry Fee', -r.entry) + keeperLines(r) + line('Transactions' + count((r.moves || 0) + (r.trades || 0)), -(r.moveFees + r.tradeFees)) +\n        line('Paid In', r.paid) + line('Weekly High Scores' + count((r.weeklyWins || []).length), r.weekly) + line('Place Winnings', r.prizes) + '<div class=\"sum\"><span>Balance</span><span>' + APP.money(r.balance, true) + '</span></div></div></details>';\n    }).join('') + '</div>';\n    // Place winnings: what each place is worth (and who has it, once the season is over)\n    const pool = m.prizePool, br = b.bracket, label = s.league.champLabel || 'Championship';\n    const places = (pcts, who, k) => (pcts || []).map((p, i) => p ? '<div class=\"place\"><span class=\"p\">' + (i + 1) + '</span><span class=\"who' + (who[i] ? '' : ' tbd') + '\">' + esc(who[i] ? APP.team(who[i]).name : 'TBD') + '</span><span class=\"amt\">' + APP.money(m.places && m.places[k] && m.places[k][i] != null ? m.places[k][i] : pool * p / 100) + '</span></div>' : '').join('');\n    const champs = br && br.champion ? [br.champion, br.runnerUp, br.third] : [];\n    const pts = b.week.current == null ? b.teams.map(t => ({ id: t.id, v: seasonTotal(t.id) })).sort((x, y) => y.v - x.v).map(x => x.id) : [];\n    const cards = [[label, s.money.payouts.champion, champs, 'champion'], ['Total Points', s.money.payouts.points, pts, 'points']].filter(c => (c[1] || []).some(Boolean));\n    if (cards.length) html += APP.section('Place Winnings') + '<div class=\"payouts\">' + cards.map(c => '<div class=\"card\"><h3>' + esc(c[0]) + '</h3>' + places(c[1], c[2], c[3]) + '</div>').join('') + '</div>';\n    // Payment options, for people signed in: where to send money, and how each manager wants to be paid\n    if (s.money.payOptions && APP.me()) html += payOptions();\n    return html;\n  };\n\n  // ---- Backup Mode with the app turned off: what everyone sees instead\n  APP.views.backupNote = () => {\n    const b = APP.state.boot, bk = b.backup || {};\n    return APP.title(b.league.name + ' Is in Backup Mode') + '<div class=\"card form\"><p>The commissioner is running the league from a spreadsheet for now. Moves are paused until it’s back.</p>' +\n      (bk.url ? '<div class=\"btns\"><a class=\"btn gold\" href=\"' + esc(bk.url) + '\" target=\"_blank\" rel=\"noopener\">See Standings, Scores, and Rosters</a></div>' : '') + '</div>' +\n      (!APP.state.token ? '<p class=\"sub\">Commissioner: <a href=\"#login\">sign in</a> to manage the league here.</p>' : '');\n  };\n\n  // ---- Payment options and payout choices (from the Google side, only for people signed in; never in what the app\n  // loads for everyone). APP.payInfo() is { options, prefs: { team: choice }, payments (commissioner only) } once loaded.\n  // (when it arrives the page redraws, or onLoad fills in just its own part so nothing typed is lost)\n  APP.payInfo = (onLoad) => {\n    const me = APP.me(), pi = st.payInfo;\n    if (!me) return null;\n    if (pi && pi.uid === me.id) return pi;\n    if (st.payAsk !== me.id) {\n      st.payAsk = me.id;\n      APP.api('payInfo').then(r => { st.payInfo = Object.assign(r, { uid: me.id }); if (onLoad) onLoad(st.payInfo); else APP.render(); }).catch(e => { st.payAsk = null; APP.toast(e.message); });\n    }\n    return null;\n  };\n  // a link, email, or phone number you can tap; anything else (a handle, an address) as written\n  APP.payLink = (d) => {\n    const v = String(d || '').trim();\n    if (/^https?:\\/\\/\\S+$/i.test(v)) return '<a class=\"link\" href=\"' + esc(v) + '\" target=\"_blank\" rel=\"noopener\">' + esc(v.replace(/^https?:\\/\\/(www\\.)?/i, '').replace(/\\/$/, '')) + '</a>';\n    if (/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v)) return '<a class=\"link\" href=\"mailto:' + esc(v) + '\">' + esc(v) + '</a>';\n    if (/^\\+?[\\d\\s().-]{7,}$/.test(v) && v.replace(/\\D/g, '').length >= 7) return '<a class=\"link\" href=\"tel:' + esc(v.replace(/[^\\d+]/g, '')) + '\">' + esc(v) + '</a>';\n    return esc(v);\n  };\n  APP.payLines = (x) => '<b>' + esc(x.title) + '</b>' + (x.detail ? '<div class=\"po-d\">' + APP.payLink(x.detail) + '</div>' : '') + (x.note ? '<div class=\"po-n\">' + esc(x.note) + '</div>' : '');\n  // \"Payment Options\" with a + to open it, at the bottom of the Money page\n  const payOptions = () => {\n    const pi = APP.payInfo(), me = APP.me(), boss = APP.isCommish(), b = APP.state.boot;\n    let body = '<div class=\"loading\"><span class=\"spin\"></span>Loading…</div>';\n    if (pi) {\n      const opts = pi.options || [];\n      body = '<div class=\"card po-card\"><h3>Where to Send Money</h3>' + (opts.length ? opts.map(o => '<div class=\"po\">' + APP.payLines(o) + '</div>').join('')\n        : '<p class=\"sub\">' + (boss ? 'None yet. Add them in <a class=\"link\" href=\"#commish/money\">Money Settings</a>.' : 'The commissioner hasn’t added any yet.') + '</p>') + '</div>';\n      // how I want to be paid (each team I manage)\n      body += (me.teams || []).filter(t => b.teams.some(x => x.id === t)).map(t => {\n        const p = (pi.prefs || {})[t], many = (me.teams || []).length > 1, head = '<h3>' + esc(many ? 'How ' + APP.team(t).name + ' Wants to Be Paid' : 'How You Want to Be Paid') + '</h3>';\n        if (!opts.length) return '';\n        if (p && !(st.payEdit || {})[t]) return '<div class=\"card po-card\">' + head + '<div class=\"po\">' + APP.payLines(p) + '</div><div class=\"btns\"><button class=\"btn sm\" data-act=\"payPrefEdit\" data-team=\"' + esc(t) + '\">Change</button></div></div>';\n        return '<form class=\"card form po-card\" data-form=\"payPref\" data-team=\"' + esc(t) + '\">' + head +\n          '<label class=\"field\"><span>Way to pay you</span><select class=\"input\" name=\"option\"><option value=\"\">Choose one</option>' + opts.map(o => '<option value=\"' + esc(o.id) + '\"' + (p && p.option === o.id ? ' selected' : '') + '>' + esc(o.title) + '</option>').join('') + '</select></label>' +\n          '<label class=\"field\"><span>Where to send it</span><input class=\"input\" name=\"detail\" maxlength=\"200\" placeholder=\"Your link, phone number, email, or address\" value=\"' + esc(p ? p.detail : '') + '\"></label>' +\n          '<label class=\"field\"><span>Note (optional)</span><input class=\"input\" name=\"note\" maxlength=\"200\" value=\"' + esc(p ? p.note : '') + '\"></label>' +\n          '<div class=\"btns\">' + (p ? '<button type=\"button\" class=\"btn\" data-act=\"payPrefClear\" data-team=\"' + esc(t) + '\">Remove</button>' : '') + '<button class=\"btn gold\" type=\"submit\">Save</button></div></form>';\n      }).join('');\n      // the commissioner sees everyone's\n      if (boss) body += '<div class=\"card po-card\"><h3>How Each Team Wants to Be Paid</h3>' + b.teams.map(t => { const p = (pi.prefs || {})[t.id];\n        return '<div class=\"po po-team\"><div class=\"tw\">' + APP.logo(t.id, 'sm') + '<div class=\"tn\">' + esc(t.name) + '</div>' + (p ? '' : '<span class=\"po-ns\">Not set yet</span>') + '</div>' + (p ? '<div class=\"po-pref\">' + APP.payLines(p) + '</div>' : '') + '</div>'; }).join('') + '</div>';\n    }\n    return '<details class=\"payopts\"' + (st.payOpen ? ' open' : '') + '><summary class=\"sh\"><h2>Payment Options</h2><span class=\"plus\" aria-hidden=\"true\"></span></summary>' + body + '</details>';\n  };\n  // keep it open while the page redraws\n  document.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('payopts')) st.payOpen = e.target.open; }, true);\n  APP.actions.payPrefEdit = (el) => { st.payEdit = st.payEdit || {}; st.payEdit[el.getAttribute('data-team')] = true; APP.render(); };\n  const savePref = (btn, team, body) => APP.run(btn, 'payPref', Object.assign({ team }, body), body.option ? 'Saved.' : 'Removed.').then(r => {\n    const pi = st.payInfo; if (pi) { pi.prefs = pi.prefs || {}; if (r.pref) pi.prefs[team] = r.pref; else delete pi.prefs[team]; }\n    if (st.payEdit) delete st.payEdit[team]; APP.render();\n  }).catch(() => {});\n  APP.forms.payPref = (f) => savePref(f.querySelector('button[type=submit]'), f.getAttribute('data-team'), APP.formData(f));\n  APP.actions.payPrefClear = (el) => savePref(el, el.getAttribute('data-team'), { option: '' });\n\n  // ---- League History\n  APP.views.history = () => {\n    const b = APP.state.boot, s = APP.settings(), seasons = (b.history || []).slice().sort((x, y) => y.season - x.season), label = s.league.champLabel || 'Championship';\n    const earliest = seasons.length ? seasons[seasons.length - 1].season : '';\n    const about = [s.league.founded ? esc(s.league.name) + ' has been running since ' + s.league.founded + '.' : '',\n      earliest ? 'Stats here start in ' + earliest + (s.league.founded && s.league.founded < earliest ? ', the earliest season we have records for.' : '.') : ''].filter(Boolean).join(' ');\n    let html = APP.title('League History') + (about ? '<p class=\"sub intro\">' + about + '</p>' : '');\n    if (APP.isCommish()) html += '<div class=\"btns\"><button class=\"btn gold\" data-act=\"histEdit\">Add a Season</button></div>';\n    if (!seasons.length) return html + '<div class=\"card empty\"><p><b>No seasons yet.</b></p><p class=\"sub\">Each season is added here when it’s over.</p></div>';\n    const titles = {};\n    seasons.forEach(x => {\n      const c = (x.champion || [])[0], p = (x.points || [])[0];\n      if (c && (c.manager || c.team)) (titles[c.manager || c.team] = titles[c.manager || c.team] || { sb: [], tp: [] }).sb.push(x.season);\n      if (p && (p.manager || p.team)) (titles[p.manager || p.team] = titles[p.manager || p.team] || { sb: [], tp: [] }).tp.push(x.season);\n    });\n    const board = Object.keys(titles).map(k => ({ name: k, sb: titles[k].sb, tp: titles[k].tp })).sort((x, y) => (y.sb.length - x.sb.length) || (y.tp.length - x.tp.length) || x.name.localeCompare(y.name));\n    // Titles: one line for each manager (championships, then total points titles), so nothing is stacked or uneven\n    const yy = (y) => '’' + String(y).slice(-2);\n    const won = (list, gold) => list.length ? '<b' + (gold ? ' class=\"trophy\"' : '') + '>' + list.length + '</b> <span class=\"yrs\">(' + list.slice().sort().map(yy).join(', ') + ')</span>' : '<span class=\"none\">–</span>';\n    // each manager's team now, for the logo beside the name\n    // (by the manager's name, or else by the team he had most recently, if it still goes by that name)\n    const nowTeam = {}, byName = {}, lastTeam = {};\n    b.teams.forEach(t => { if (t.manager) nowTeam[t.manager] = t.id; byName[t.name.toLowerCase()] = t.id; });\n    seasons.forEach(x => (x.champion || []).concat(x.points || []).forEach(e => { if (e && e.manager && e.team && !lastTeam[e.manager]) lastTeam[e.manager] = e.team; }));\n    Object.keys(lastTeam).forEach(m => { if (!nowTeam[m] && byName[lastTeam[m].toLowerCase()]) nowTeam[m] = byName[lastTeam[m].toLowerCase()]; });\n    html += APP.section('Leaderboard', '', 'h3') + '<div class=\"card tbl-wrap\"><table class=\"tbl titles-tbl\"><thead><tr><th>Manager</th><th>' + esc(label + 's') + '</th><th>Total Points</th></tr></thead><tbody>' +\n      board.map(x => '<tr><td><div class=\"tw\">' + (nowTeam[x.name] ? APP.logo(nowTeam[x.name], 'sm') : '<span class=\"tl sm tlx\" style=\"visibility:hidden\" aria-hidden=\"true\"></span>') + '<div class=\"tn\">' + esc(x.name) + '</div></div></td><td>' + won(x.sb, true) + '</td><td>' + won(x.tp) + '</td></tr>').join('') + '</tbody></table></div>';\n    const li = (x) => '<li>' + esc(x.manager || x.team) + (x.points ? ' <span class=\"sub\">' + APP.pts(x.points) + '</span>' : '') + (x.manager && x.team ? '<span class=\"t\">' + esc(x.team) + '</span>' : '') + '</li>';\n    html += APP.section('Season by Season', '', 'h3') + '<div class=\"seasons\">' + seasons.map(x => '<div class=\"card season\"><div class=\"season-head\"><b>' + esc(x.season) + '</b><span class=\"sub\">' + (x.teams ? esc(x.teams) + ' Teams' : '') +\n      (APP.isCommish() ? ' <button class=\"link\" data-act=\"histEdit\" data-year=\"' + x.season + '\">Edit</button>' : '') + '</span></div>' +\n      '<div class=\"season-cols\"><div><h4>' + esc(label) + '</h4><ol>' + (x.champion || []).map(li).join('') + '</ol></div><div><h4>Total Points</h4><ol>' + (x.points || []).map(li).join('') + '</ol></div></div>' +\n      (x.note ? '<p class=\"sub\" style=\"margin:10px 0 0\">' + esc(x.note) + '</p>' : '') + '</div>').join('') + '</div>';\n    return html;\n  };\n  APP.actions.histEdit = (el) => {\n    const b = APP.state.boot, s = APP.settings(), year = Number(el.getAttribute('data-year')) || 0;\n    const h = (b.history || []).filter(x => Number(x.season) === year)[0] || { season: '', teams: b.teams.length, champion: [], points: [] };\n    const label = s.league.champLabel || 'Championship', place = ['1st', '2nd', '3rd'];\n    const rows = (key, withPts) => [0, 1, 2].map(i => { const x = (h[key] || [])[i] || {}; return '<div class=\"grid2\" style=\"grid-template-columns:' + (withPts ? '1fr 1fr 90px' : '1fr 1fr') + ';margin:0 0 8px\">' +\n      '<input class=\"input\" name=\"' + key + i + 't\" placeholder=\"' + place[i] + ': team\" value=\"' + esc(x.team || '') + '\" aria-label=\"' + place[i] + ' place team\"><input class=\"input\" name=\"' + key + i + 'm\" placeholder=\"Manager\" value=\"' + esc(x.manager || '') + '\" aria-label=\"' + place[i] + ' place manager\">' +\n      (withPts ? '<input class=\"input\" name=\"' + key + i + 'p\" inputmode=\"decimal\" placeholder=\"Points\" value=\"' + esc(x.points == null ? '' : x.points) + '\" aria-label=\"' + place[i] + ' place points\">' : '') + '</div>'; }).join('');\n    APP.dialog(year ? 'Edit ' + year : 'Add a Season', '<form data-form=\"histSave\"><input type=\"hidden\" name=\"old\" value=\"' + (year || '') + '\"><div class=\"grid2\"><label class=\"field\"><span>Season</span><input class=\"input\" name=\"season\" type=\"number\" min=\"1950\" max=\"2100\" required value=\"' + esc(h.season) + '\"></label>' +\n      '<label class=\"field\"><span>Teams</span><input class=\"input\" name=\"teams\" type=\"number\" min=\"2\" max=\"40\" value=\"' + esc(h.teams || '') + '\"></label></div>' +\n      '<div class=\"field\"><span>' + esc(label) + ' (1st, 2nd, 3rd)</span></div>' + rows('champion') + '<div class=\"field\"><span>Total Points (1st, 2nd, 3rd)</span></div>' + rows('points', true) +\n      '<label class=\"field\"><span>Note (optional)</span><input class=\"input\" name=\"note\" maxlength=\"300\" value=\"' + esc(h.note || '') + '\"></label>' +\n      '<div class=\"btns\"><button class=\"btn gold\" type=\"submit\">Save</button>' + (year ? '<button class=\"btn danger\" type=\"button\" data-act=\"histDelete\" data-year=\"' + year + '\">Remove This Season</button>' : '') + '</div></form>');\n  };\n  APP.forms.histSave = (f) => {\n    const d = APP.formData(f), pick = (key, withPts) => [0, 1, 2].map(i => ({ team: d[key + i + 't'], manager: d[key + i + 'm'], points: withPts ? d[key + i + 'p'] : null })).filter(x => x.team || x.manager);\n    const season = { season: d.season, teams: d.teams, champion: pick('champion'), points: pick('points', true), note: d.note };\n    const go = () => APP.run(f.querySelector('button[type=submit]'), 'historySave', { season }).then(() => APP.closeDialog()).catch(() => {});\n    if (d.old && Number(d.old) !== Number(d.season)) APP.api('historyDelete', { year: Number(d.old) }).then(go).catch(e => APP.toast(e.message)); else go();\n  };\n  APP.actions.histDelete = (el) => { const y = el.getAttribute('data-year'); APP.confirm('Remove ' + y + '?', 'The ' + y + ' season comes off League History.', 'Remove', true).then(yes => { if (yes) APP.run(null, 'historyDelete', { year: Number(y) }); }); };\n\n  // ---- League Rules: how the league works, written from its settings, and what every stat is worth\n  APP.views.rules = (part) => {\n    const b = APP.state.boot, s = APP.settings(), items = s.scoring.items || {};\n    const byGroup = {};\n    Object.keys(items).map(Number).sort((x, y) => x - y).forEach(id => { const name = (LH.scoring.STATS[id] || [])[1] || 'Other'; (byGroup[name] = byGroup[name] || []).push(id); });\n    const order = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Punting', 'Head Coach', 'Other'];\n    const val = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 4 });\n    // per-yard stats read better as \"1 point every 10 yards\"\n    const nice = (id, v) => (id === 3 || id === 24 || id === 42) && Math.abs(v) < 1 && v ? val(v) + ' (' + APP.plural(Math.round(1 / Math.abs(v)), 'yard', 'yards').replace(/^1 yard$/, 'each yard') + ' per point)' : val(v);\n    // ...and when a point takes a whole number of yards, they read like ESPN's own \"Every 25 Passing Yards\": \"Every 10 Rushing Yards, +1\"\n    const every = (id, v) => { const n = v ? 1 / Math.abs(v) : 0; return (id === 3 || id === 24 || id === 42) && n > 1 && Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : 0; };\n    const line = (id) => { const v = Number(items[id]), n = every(id, v); return '<tr><td>' + esc((n ? 'Every ' + n + ' ' : '') + LH.scoring.label(id)) + '</td><td class=\"num big\">' + (n ? val(v > 0 ? 1 : -1) : nice(id, v)) + '</td></tr>'; };\n    const tables = order.filter(g => byGroup[g]).map(g => APP.section(g, '', 'h3') + '<div class=\"card\"><table class=\"tbl\"><tbody>' + byGroup[g].map(line).join('') + '</tbody></table></div>').join('');\n    // one short table per tab (House Rules, the commissioner's own list, first when there is one)\n    const tabs = LH.rulesTables(s, b.teams.length, (b.divisions || []).length);\n    const tid = tabs.some(t => t.id === part) ? part : tabs[0].id, tab = tabs.filter(t => t.id === tid)[0];\n    const rowsHtml = (rows) => '<div class=\"card\"><table class=\"tbl rtbl\"><tbody>' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td class=\"v\">' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table></div>';\n    const body = tab.list ? '<div class=\"card rules-card\"><ul class=\"rules\">' + tab.list.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>'\n      : rowsHtml(tab.rows) + (tab.note ? '<p class=\"sub\" style=\"margin-top:8px\">' + esc(tab.note) + '</p>' : '') +\n        (tid === 'scoring' ? APP.section('Points for Each Stat') + (tables || '<div class=\"card empty\"><p class=\"sub\">No scoring set yet.</p></div>') : '');\n    return APP.title('League Rules') + '<div class=\"chips\" role=\"group\" aria-label=\"Choose a part\">' + tabs\n      .map(x => '<button type=\"button\" class=\"chip\" data-go=\"#rules/' + x.id + '\" aria-pressed=\"' + (x.id === tid) + '\">' + esc(x.title) + '</button>').join('') + '</div>' + body;\n  };\n  // League: for anyone not signed in, the league's other pages (its history, rules, and moves); signed in, More\n  APP.views.league = () => {\n    if (!APP.visitor()) return APP.views.more();\n    const b = APP.state.boot, s = APP.settings(), tabs = APP.visitorTabs().map(t => t[0]);\n    const items = [['#week', 'Past Weeks', 'Every finished week’s matchups and scores'], s.keepers.max ? ['#keepers', 'Keepers', 'This season’s keepers and what each cost'] : null, ['#history', 'League History', 'Champions, past seasons, and the leaderboard'], ['#rules', 'League Rules', 'How the league works, and what every stat is worth'], ['#activity', 'Activity', 'Every pickup, drop, and trade'],\n      b.bracket ? ['#playoffs', 'Playoffs', 'The bracket'] : null, b.money && tabs.indexOf('money') < 0 ? ['#money', 'Money', 'Dues, fees, and winnings'] : null,\n      b.draft && b.draft.status === 'live' ? ['#board', 'Draft Board', 'Every pick, live'] : null, ['#install', 'Put the App on Your Phone', 'It opens like any other app']].filter(Boolean);\n    return APP.title('League', s.league.name) + '<div class=\"card list\">' + items.map(i => '<a class=\"item two\" href=\"' + i[0] + '\"><div class=\"tn\">' + esc(i[1]) + '</div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>' +\n      // (a league on ESPN has no Sign In prompts: the commissioner signs in here)\n      (APP.onEspn() ? '<p class=\"sub\" style=\"margin-top:14px\"><a class=\"link\" href=\"#login\">Commissioner Sign In</a></p>' : '');\n  };\n\n  // ---- More\n  APP.views.more = () => {\n    const b = APP.state.boot, s = APP.settings(), espn = APP.onEspn(), me = APP.state.me || {}, u = me.unread || {};\n    const n = (u.board || 0) + (u.dms || 0);\n    const items = [['#week', 'Past Weeks'], espn ? null : ['#messages', 'Messages', n], espn ? null : ['#trades', 'Trades'],\n      s.keepers.max ? ['#keepers', 'Keepers'] : null, ['#activity', 'Activity'], b.money ? ['#money', 'Money'] : null, ['#history', 'League History'], ['#rules', 'League Rules'],\n      ['#draft', b.draft && b.draft.status === 'live' ? 'Draft (Live Now)' : 'Draft'], ['#settings', 'My Settings'], ['#install', 'Put the App on Your Phone'], APP.isCommish() ? ['#commish', 'Commissioner Tools'] : null].filter(Boolean);\n    return APP.title('More') + '<div class=\"card list\">' + items.map(i => '<a class=\"item two\" href=\"' + i[0] + '\"><div class=\"tn\">' + esc(i[1]) + (i[2] ? '<span class=\"dot\">' + i[2] + '</span>' : '') + '</div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>' +\n      '<p class=\"sub\" style=\"margin-top:12px\">Signed in as ' + esc(me.name || '') + '. <button class=\"link\" data-act=\"signOut\">Sign Out</button></p>';\n  };\n})();\n\n;\n/*\n * The app, part 9: the draft room. Who's on the clock (and on deck) with a countdown, the player list with search,\n * your queue, picks as they happen, the board, auctions (nominate and bid), autopick for a manager who has to leave,\n * and the commissioner's controls. A TV board (#board) shows the whole draft on a big screen without signing in.\n *\n * Live updates: while the draft room or the TV board is open, the screen asks the league every 2 seconds (every 5\n * when the draft isn't running) whether anything changed. That check is tiny: the league only sends the whole draft\n * again when something changed, and it makes any pick that's due (a clock that ran out, or an away team's turn).\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, DR = LH.draft, esc = U.esc;\n  const st = APP.state;\n  const onDraft = () => { const n = APP.route().name; return n === 'draft' || n === 'board'; };\n  // The draft from the league: only redraws when it changed (typing in the search box isn't interrupted otherwise)\n  let inFlight = false;\n  const notePick = (was, now) => {\n    if (!was || !now) return;\n    const had = {}; (was.picks || []).forEach(p => { if (p.player) had[p.n + ':' + p.player] = 1; });\n    const fresh = (now.picks || []).filter(p => p.player && !p.keeper && !had[p.n + ':' + p.player]).sort((a, b) => (b.at || 0) - (a.at || 0) || b.n - a.n)[0];\n    if (fresh) { st.tvPop = { n: fresh.n, player: fresh.player, until: Date.now() + 10000 }; setTimeout(() => { if (APP.route().name === 'board') APP.render(); }, 10100); }\n  };\n  const load = (full) => {\n    if (inFlight) return Promise.resolve();\n    inFlight = true;\n    return APP.api('draft', full || !st.draftV ? {} : { v: st.draftV }).then(r => {\n      st.draftOkAt = Date.now(); st.draftSkew = r.now ? r.now - Date.now() : 0;\n      if (r.same) return;\n      notePick(st.draft, r.draft);\n      st.draft = r.draft; st.draftV = r.v;\n      if (onDraft()) APP.render();\n    }).catch(e => { if (full) APP.toast(e.message); }).finally(() => { inFlight = false; });\n  };\n  const loadPlayers = () => APP.api('draftPlayers').then(r => { st.dplayers = r.players; st.dranked = r.ranked; st.dinfo = null; if (onDraft()) APP.render(); }).catch(() => {});\n  // Every second: the clock, the \"reconnecting\" note, and (every 2 or 5 seconds) a check with the league\n  setInterval(() => {\n    if (!onDraft() || document.hidden) return;\n    const d = st.draft, live = d && d.status === 'live', every = live ? 2000 : 5000;\n    if (!st._dpoll || Date.now() - st._dpoll >= every) { st._dpoll = Date.now(); load(); }\n    document.querySelectorAll('[data-clock]').forEach(c => { const t = clock(d); c.textContent = t.text; c.classList.toggle('low', t.low); });\n    const stale = st.draftOkAt && Date.now() - st.draftOkAt > 8000;\n    document.querySelectorAll('[data-conn]').forEach(c => { c.hidden = !stale; });\n  }, 1000);\n  document.addEventListener('visibilitychange', () => { if (!document.hidden && onDraft()) load(); });\n  // When it turns to your pick: the tab's title says so, a short tone plays (once you've tapped anything in the draft\n  // room, which phones require before a page can make a sound), and phones that can buzz do\n  let audio = null, wasMine = false, baseTitle = '';\n  document.addEventListener('click', () => { if (!onDraft()) return; try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } }, true);\n  const ding = () => {\n    try {\n      if (!audio) return;\n      [0, 0.18].forEach((at, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.frequency.value = i ? 1046 : 784; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.18); });\n    } catch (e) {}\n    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}\n  };\n  const yourTurn = () => {\n    const d = st.draft, cur = d && d.status === 'live' && d.type !== 'auction' ? DR.current(d) : null, mine = !!(cur && cur.team === APP.myTeam() && APP.route().name === 'draft');\n    if (mine && !wasMine) { baseTitle = document.title; document.title = 'Your pick! ' + baseTitle; ding(); }\n    if (!mine && wasMine && baseTitle) document.title = baseTitle;\n    wasMine = mine;\n  };\n  setInterval(yourTurn, 500);\n  const clock = (d) => {\n    if (!d) return { text: '', low: false };\n    const end = d.type === 'auction' ? (d.auction || {}).deadline : d.deadline;\n    if (d.status === 'paused') { const left = Math.round((d.left || 0) / 1000); return { text: d.left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Paused', low: false }; }\n    if (!end) return { text: d.status === 'live' ? 'No Clock' : '', low: false };\n    const left = Math.max(0, Math.round((end - (Date.now() + (st.draftSkew || 0))) / 1000));\n    return { text: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), low: left <= 10 };\n  };\n  // A player's name, position and NFL team, from the draft's player list (or the league's own list)\n  const info = (id) => {\n    if (!st.dinfo && st.dplayers) { st.dinfo = {}; st.dplayers.forEach(p => { st.dinfo[p.id] = p; }); }\n    return (st.dinfo && st.dinfo[Number(id)]) || APP.player(id);\n  };\n  const ord = (n) => APP.ordinal ? APP.ordinal(n) : n;\n  const teamLine = (t, small) => '<span class=\"dteam\">' + APP.logo(t, small ? 'xs' : 'sm') + '<span>' + esc(APP.team(t).name) + '</span></span>';\n\n  APP.views.draft = (tab) => {\n    if (APP.onEspn()) return APP.title('Draft') + APP.espnNote('the draft happens');\n    if (st.draft === undefined) { load(true); return APP.title('Draft') + '<div class=\"loading\"><span class=\"spin\"></span></div>'; }\n    if (!st.dplayers) loadPlayers();\n    const d = st.draft, s = APP.settings(), team = APP.myTeam(), commish = APP.isCommish();\n    if (!d) return APP.title('Draft') + '<div class=\"card form\">' + (s.draft.when ? 'The draft is ' + esc(U.when(s.draft.when, { date: true })) + '. ' : '') + 'The draft room opens once the commissioner sets it up.' + (commish ? '<div class=\"btns\"><button class=\"btn gold\" data-act=\"draftSetup\">Set Up the Draft</button></div>' : '') + '</div>';\n    const over = d.status === 'done';\n    if (over && (!tab || tab === 'queue')) tab = 'picks';\n    const taken = DR.taken(d), cur = DR.current(d), mine = cur && cur.team === team;\n    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;\n    const status = { setup: 'Ready to Start', live: 'Live', paused: 'Paused', done: 'Done' }[d.status];\n    const kind = ({ snake: 'Snake', linear: 'Same Order Every Round', '3rr': 'Snake With a Third-Round Flip', auction: 'Auction' }[d.type]);\n    const away = (d.away || {})[team];\n    let top = '<div class=\"card dtop' + (mine && d.status === 'live' ? ' mine' : '') + '\"><div class=\"kind\">' + status + ', ' + kind + '<span class=\"conn\" data-conn hidden>Reconnecting…</span></div>';\n    if (d.type === 'auction') {\n      const a = d.auction || {};\n      top += a.player ? '<div class=\"dclock\"><div><b class=\"big\">' + esc(info(a.player).n) + '</b><div class=\"muted\">High bid ' + U.money(a.bid) + ' by ' + esc(APP.team(a.bidder).name) + '</div></div><div class=\"clock\" data-clock>' + clock(d).text + '</div></div>' +\n        (team && d.status === 'live' ? '<div class=\"btns\">' + [1, 5, 10].map(n => '<button class=\"btn\" data-act=\"dBid\" data-v=\"' + (a.bid + n) + '\">' + U.money(a.bid + n) + '</button>').join('') + '<button class=\"btn\" data-act=\"dBidAsk\">Other Amount</button></div><p class=\"muted small\">You can bid up to ' + U.money(DR.maxBid(d, team)) + '.</p>' : '') :\n        '<p>' + (d.status === 'live' ? esc(APP.team(DR.nominator(d)).name) + ' nominates next.' : '') + '</p>';\n    } else if (cur) {\n      top += '<div class=\"dclock\"><div class=\"dnow\">' + (mine && d.status === 'live' ? '<div class=\"dyou\">You’re on the clock!</div>' : '<div class=\"dlbl\">On the clock</div>') + teamLine(cur.team) +\n        '<div class=\"muted small\">Round ' + cur.round + ', Pick ' + cur.slot + ' (' + ord(cur.n + 1) + ' overall)' + ((d.away || {})[cur.team] ? ', on autopick' : '') + '</div>' +\n        (deck ? '<div class=\"muted small\">On deck: ' + esc(APP.team(deck.team).name) + '</div>' : '') + '</div>' +\n        (d.status !== 'setup' ? '<div class=\"clock\" data-clock>' + clock(d).text + '</div>' : '') + '</div>';\n    } else top += '<p>Every pick has been made. Rosters are set.</p>';\n    if (team && !over && d.type !== 'auction') top += away\n      ? '<div class=\"dnote away\">You’re on autopick: your picks are made for you a few seconds into your turn. <button class=\"btn sm gold\" data-act=\"dAway\" data-v=\"0\">I’m Back</button></div>'\n      : '<label class=\"check dauto\"><input type=\"checkbox\" data-change=\"dAwayBox\"><span>Autopick for me (if I have to leave)</span></label>';\n    top += '</div>';\n    const ctl = commish && !over ? '<div class=\"card dctl\"><div class=\"kind\">Commissioner</div><div class=\"btns\">' +\n      (d.status === 'setup' || d.status === 'paused' ? '<button class=\"btn gold\" data-act=\"dCtl\" data-v=\"' + (d.status === 'setup' ? 'start' : 'resume') + '\">' + (d.status === 'setup' ? 'Start the Draft' : 'Resume') + '</button>' : '') +\n      (d.status === 'live' ? '<button class=\"btn\" data-act=\"dCtl\" data-v=\"pause\">Pause</button>' : '') +\n      (d.status !== 'setup' && (d.deadline || d.left) ? '<button class=\"btn\" data-act=\"dCtl\" data-v=\"more\">Add 30 Seconds</button>' : '') +\n      (d.picks.some(p => !p.keeper && p.player) ? '<button class=\"btn\" data-act=\"dCtl\" data-v=\"undo\">Undo the Last Pick</button>' : '') +\n      '<button class=\"btn\" data-act=\"dAwayPick\">Autopick a Team</button>' +\n      (d.status !== 'live' ? '<button class=\"btn\" data-act=\"draftSetup\">Change the Setup</button>' : '') +\n      '<button class=\"btn\" data-act=\"dTv\">TV Board Link</button></div></div>' : '';\n    const seg = '<div class=\"segs\"><div class=\"seg\">' + (over ? [['picks', 'Picks'], ['board', 'Board']] : [['', 'Players'], ['queue', 'My Queue'], ['picks', 'Picks'], ['board', 'Board']]).map(t => '<button data-go=\"#draft' + (t[0] ? '/' + t[0] : '') + '\" aria-pressed=\"' + ((tab || '') === t[0]) + '\">' + t[1] + '</button>').join('') + '</div></div>';\n    let body = '';\n    if (!tab) {\n      const f = st.dfilter || (st.dfilter = { q: '', pos: '' });\n      const list = (st.dplayers || []).filter(p => !taken[p.id] && (!f.pos || p.pos === f.pos) && (!f.q || p.n.toLowerCase().indexOf(f.q.toLowerCase()) > -1)).slice(0, 80);\n      const canPick = d.status === 'live' && cur && d.type !== 'auction' && (mine || commish);\n      const forWho = canPick && !mine ? APP.team(cur.team).abbrev || APP.team(cur.team).name : '';\n      const canNom = d.status === 'live' && d.type === 'auction' && !d.auction.player && (DR.nominator(d) === team || commish);\n      const q = (d.queues[team] || []).map(Number);\n      body = '<form data-form=\"dsearch\" class=\"search\"><input class=\"input\" name=\"q\" placeholder=\"Search\" value=\"' + esc(f.q) + '\" autocomplete=\"off\">' + (f.q ? '<button type=\"button\" class=\"clr\" data-act=\"dClear\" aria-label=\"Clear the search\">' + APP.icon('clear') + '</button>' : '') + '</form>' +\n        '<div class=\"segs\"><div class=\"seg\" role=\"group\" aria-label=\"Position\">' + [['', 'All']].concat(LH.settings.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type=\"button\" data-act=\"dPos\" data-v=\"' + c[0] + '\" aria-pressed=\"' + (f.pos === c[0]) + '\">' + esc(c[1]) + '</button>').join('') + '</div></div>' +\n        '<div class=\"card list prow-list\">' + (list.map(p => '<div class=\"prow np\"><span class=\"ppos\">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) + '<div class=\"tn\"><span class=\"pnn\">' + esc(p.n) + '</span>' + APP.nflLogo(p.tm) + '</div><div class=\"t2\">' + esc((p.tm || 'FA') + (p.bye ? ', bye week ' + p.bye : '')) + '</div>' +\n          '<div class=\"pact\">' + (canPick ? '<button class=\"btn sm gold\" data-act=\"dPick\" data-id=\"' + p.id + '\">' + (forWho ? 'Draft (' + esc(forWho) + ')' : 'Draft') + '</button>' : canNom ? '<button class=\"btn sm gold\" data-act=\"dNom\" data-id=\"' + p.id + '\">Nominate</button>' : '') +\n          (team && q.indexOf(p.id) < 0 ? '<button class=\"btn sm\" data-act=\"dQueue\" data-id=\"' + p.id + '\">Queue</button>' : team ? '<span class=\"muted small\">Queued</span>' : '') + '</div></div>').join('') || '<div class=\"item two\"><div class=\"faint\">No players found.</div><div></div></div>') + '</div>';\n    } else if (tab === 'queue') {\n      const q = (d.queues || {})[team] || [], canPickQ = d.status === 'live' && cur && d.type !== 'auction' && mine;\n      body = '<p class=\"sub\" style=\"margin:0 0 8px\">When you’re on autopick or your clock runs out, the app takes the first player here who’s still available.</p><div class=\"card list prow-list\">' + (q.filter(id => !taken[id]).map((id, i) => '<div class=\"prow np\"><span class=\"ppos\">' + (i + 1) + '</span>' + APP.photo(info(id)) + '<div class=\"tn\"><span class=\"pnn\">' + esc(info(id).n) + '</span>' + APP.nflLogo(info(id).tm) + '</div><div class=\"t2\">' + esc(APP.pos(info(id).pos) + ', ' + (info(id).tm || 'FA')) + '</div><div class=\"pact\">' + (canPickQ ? '<button class=\"btn sm gold\" data-act=\"dPick\" data-id=\"' + id + '\">Draft</button>' : '') + '<button class=\"btn sm\" data-act=\"dUnqueue\" data-id=\"' + id + '\">Remove</button></div></div>').join('') || '<div class=\"item two\"><div class=\"faint\">Your queue is empty. Tap Queue next to a player to add them.</div><div></div></div>') + '</div>';\n    } else if (tab === 'picks') {\n      body = '<div class=\"card list prow-list\">' + (d.picks.filter(p => p.player).slice().reverse().map(p => '<div class=\"prow np\"><span class=\"ppos\">' + p.round + '.' + String(p.n % d.order.length + 1).padStart(2, '0') + '</span>' + APP.photo(info(p.player)) + '<div class=\"tn\"><span class=\"pnn\">' + esc(info(p.player).n) + '</span>' + APP.nflLogo(info(p.player).tm) + '</div><div class=\"t2\">' + esc(APP.pos(info(p.player).pos) + ', ' + APP.team(p.team).name + (p.price ? ', ' + U.money(p.price) : '')) + '</div>' +\n        '<div class=\"pact\">' + (p.keeper ? '<span class=\"tag info\">Keeper</span>' : p.auto ? '<span class=\"tag info\">Auto</span>' : '') + (commish && !p.keeper && !over ? '<button class=\"btn sm\" data-act=\"dFix\" data-n=\"' + p.n + '\">Change</button>' : '') + '</div></div>').join('') || '<div class=\"item two\"><div class=\"faint\">No picks yet.</div><div></div></div>') + '</div>';\n    } else if (tab === 'board') body = '<div class=\"scroll\">' + boardGrid(d, cur, team) + '</div>';\n    return APP.title('Draft') + top + ctl + seg + body;\n  };\n  // The board: a column for each team in draft order, a row for each round; the pick on the clock is outlined. Every\n  // cell shows its pick number; a pick shows the player, his position and NFL team (with its logo), and his bye week.\n  // The TV board adds his picture, and each team's draft grade in its column heading.\n  const POSCLS = { QB: 'pos-qb', RB: 'pos-rb', WR: 'pos-wr', TE: 'pos-te', K: 'pos-k', DST: 'pos-d' };\n  // the TV board's cells are narrow: the last name (\"St. Brown\", \"Walker III\"), or the team for a defense\n  const lastName = (pl) => APP.isDef(pl) ? APP.short(pl.n, 'DST') : String(pl.n || '').split(' ').slice(1).join(' ') || pl.n;\n  const pickNo = (d, n) => Math.floor(n / d.order.length) + 1 + '.' + String(n % d.order.length + 1).padStart(2, '0');\n  const boardGrid = (d, cur, me, tv) => {\n    const k = d.order.length, grades = tv ? APP.draftGrades(d) : {};\n    // which overall pick a team has in a round\n    const spot = (t, r) => { for (let x = (r - 1) * k; x < r * k; x++) if (DR.teamAt(d, x).team === t) return x; return -1; };\n    let grid = '<div class=\"board' + (tv ? ' tvb' : '') + '\" style=\"grid-template-columns:repeat(' + k + ',minmax(' + (tv ? 0 : 104) + 'px,1fr));--rows:' + d.rounds + ';--k:' + k + '\">' +\n      d.order.map(t => '<div class=\"cell hd' + (t === me ? ' me' : '') + '\">' + APP.logo(t, 'xs') + '<span>' + esc(APP.team(t).name) + '</span>' + (grades[t] ? '<i class=\"grade g' + grades[t].charAt(0) + '\" title=\"Draft grade\">' + grades[t] + '</i>' : '') + '</div>').join('');\n    for (let r = 1; r <= d.rounds; r++) d.order.forEach(t => {\n      const n = spot(t, r), p = d.picks.filter(x => x.n === n)[0], now = cur && cur.n === n && d.status !== 'done', pl = p && p.player ? Object.assign({ id: p.player }, info(p.player)) : null;\n      // the top line: the pick number (and Keeper), and the bye week; then the picture (TV), the name, and the position and team\n      const top = '<div class=\"c-top\"><span class=\"c-n\">' + pickNo(d, n) + '</span>' + (p && p.keeper ? '<span class=\"c-bye\"><em>Keeper</em></span>' : pl && pl.bye ? '<span class=\"c-bye\">Bye ' + esc(pl.bye) + '</span>' : '') + '</div>';\n      grid += '<div class=\"cell' + (now ? ' now' : '') + (pl ? ' ' + (POSCLS[pl.pos] || '') : '') + (tv && pl ? ' cph' : '') + '\">' + top + (tv && pl ? APP.photo(pl, 'c-ph') : '') +\n        (pl ? '<b>' + esc(tv ? lastName(pl) : APP.short(pl.n, pl.pos)) + '</b><span class=\"c-m\">' + esc(APP.pos(pl.pos) + (pl.tm ? ', ' + pl.tm : '')) + APP.nflLogo(pl.tm) + '</span>' : '') + '</div>';\n    });\n    return grid + '</div>';\n  };\n  // Draft grades, A+ to F, keepers included: each pick is worth more the higher the player is ranked, compared with\n  // what that spot in the draft is usually worth; each team's total is graded against the other teams'\n  APP.draftGrades = (d) => {\n    const ranked = st.dranked || [], rank = {}, tot = {};\n    if (!ranked.length || !d.picks.some(p => p.player)) return {};\n    ranked.forEach((id, i) => { rank[id] = i + 1; });\n    const val = (r) => 100 * Math.exp(-(r - 1) / 60);\n    d.order.forEach(t => { tot[t] = 0; });\n    d.picks.forEach(p => { if (p.player && p.team in tot) tot[p.team] += val(rank[p.player] || ranked.length + 1) - val(p.n + 1); });\n    const v = d.order.map(t => tot[t]), mean = v.reduce((a, b) => a + b, 0) / v.length;\n    // (at least 8 points, so early in a draft a one-spot reach doesn't swing a team from A+ to F)\n    const sd = Math.max(8, Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length));\n    const L = [[1.5, 'A+'], [1, 'A'], [0.5, 'A-'], [0.2, 'B+'], [-0.2, 'B'], [-0.5, 'B-'], [-0.8, 'C+'], [-1.1, 'C'], [-1.4, 'C-'], [-1.8, 'D']];\n    const out = {};\n    d.order.forEach(t => { const z = (tot[t] - mean) / sd; out[t] = (L.filter(x => z >= x[0])[0] || [0, 'F'])[1]; });\n    return out;\n  };\n\n  // A pick that just came in fills the TV for 10 seconds: the player's picture, name, position, NFL team and bye week,\n  // the pick, and the team that made it\n  const tvPop = (d) => {\n    const pp = st.tvPop;\n    if (!pp || Date.now() > pp.until) return '';\n    const p = d.picks.filter(x => x.n === pp.n && x.player === pp.player)[0];\n    if (!p) return '';\n    const pl = Object.assign({ id: p.player }, info(p.player)), r = DR.teamAt(d, p.n);\n    const rk = (st.dranked || []).indexOf(p.player);\n    return '<div class=\"tv-pop\"><div class=\"tv-pop-in\">' + APP.photo(pl, 'tvp-ph', 'xl') + '<div class=\"tvp-i\">' +\n      '<div class=\"tvp-k\">Round ' + r.round + ', Pick ' + r.slot + ' (' + ord(p.n + 1) + ' overall)</div>' +\n      '<div class=\"tvp-n\">' + esc(pl.n) + '</div>' +\n      '<div class=\"tvp-m\">' + esc(APP.pos(pl.pos)) + (pl.tm ? ', ' + esc(NFLN[pl.tm] || pl.tm) : '') + APP.nflLogo(pl.tm, 'tvp-nfl') + (pl.bye ? '<span class=\"tvp-bye\">Bye Week ' + esc(pl.bye) + '</span>' : '') + '</div>' +\n      (rk > -1 ? '<div class=\"tvp-r\">Ranked ' + ord(rk + 1) + '</div>' : '') +\n      '<div class=\"tvp-t\">' + teamLine(p.team) + '</div></div></div></div>';\n  };\n  const NFLN = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals',\n    CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans', IND: 'Indianapolis Colts',\n    JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders', MIA: 'Miami Dolphins',\n    MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles',\n    PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans', WSH: 'Washington Commanders' };\n\n  // ---- The TV board: everything on one screen, big enough to read across the room, no sign-in\n  APP.views.board = () => {\n    if (st.draft === undefined) { load(true); return '<div class=\"tv\"><div class=\"loading\"><span class=\"spin\"></span>Loading the draft…</div></div>'; }\n    if (!st.dplayers) loadPlayers();\n    const d = st.draft, b = APP.state.boot, name = b && b.settings ? b.settings.league.name : 'Draft';\n    if (!d) return '<div class=\"tv\"><div class=\"tv-empty\"><h1>' + esc(name) + ' Draft</h1><p>The board shows up here when the commissioner sets up the draft.</p></div></div>';\n    const cur = DR.current(d), last = d.picks.filter(p => p.player && !p.keeper).sort((x, y) => (y.at || 0) - (x.at || 0) || y.n - x.n)[0];\n    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;\n    const head = '<div class=\"tv-top\"><div class=\"tv-name\">' + esc(name) + ' Draft</div>' +\n      (cur && d.status !== 'done' ? '<div class=\"tv-now\"><span class=\"tv-lbl\">' + (d.status === 'paused' ? 'Paused' : d.status === 'setup' ? 'Starting Soon' : 'On the Clock') + '</span>' + teamLine(cur.team) + '<span class=\"tv-rp\">Round ' + cur.round + ', Pick ' + cur.slot + '</span>' + (deck ? '<span class=\"tv-deck\">On deck: ' + esc(APP.team(deck.team).name) + '</span>' : '') + '</div>' +\n        '<div class=\"clock tv-clock\" data-clock>' + clock(d).text + '</div>' : '<div class=\"tv-now\"><span class=\"tv-lbl\">The draft is done</span></div>') + '</div>' +\n      (last ? '<div class=\"tv-last\">Last pick: <b>' + esc(info(last.player).n) + '</b> (' + esc(APP.pos(info(last.player).pos) + (info(last.player).tm ? ', ' + info(last.player).tm : '')) + ') to ' + esc(APP.team(last.team).name) + '<span class=\"conn\" data-conn hidden>Reconnecting…</span></div>' : '');\n    return '<div class=\"tv\">' + head + boardGrid(d, cur, '', true) + tvPop(d) + '</div>';\n  };\n\n  APP.forms.dsearch = (f) => { st.dfilter.q = f.q.value.trim(); APP.render(); };\n  APP.actions.dClear = () => { st.dfilter.q = ''; APP.render(); };\n  APP.actions.dPos = (el) => { st.dfilter.pos = el.getAttribute('data-v'); APP.render(); };\n  const act = (a, body, ok, btn) => {\n    if (btn) { btn.disabled = true; }\n    return APP.api(a, body).then(r => { if (r.draft !== undefined) { st.draft = r.draft; st.draftV = r.v; } if (ok) APP.toast(ok); APP.render(); })\n      .catch(e => { APP.toast(e.message); load(true); }).finally(() => { if (btn && document.body.contains(btn)) btn.disabled = false; });\n  };\n  APP.actions.dPick = (el) => {\n    const id = Number(el.getAttribute('data-id')), p = info(id), cur = DR.current(st.draft), me = cur && cur.team === APP.myTeam();\n    APP.confirm('Draft ' + p.n + '?', me ? 'Round ' + cur.round + ', pick ' + cur.slot + '.' : 'For ' + esc(APP.team(cur.team).name) + ', round ' + cur.round + '.', 'Draft')\n      .then(y => { if (y) act('draftPick', { team: cur.team, player: id, n: cur.n, asCommish: !me }, 'Drafted ' + p.n + '.'); });\n  };\n  APP.actions.dQueue = (el) => { const team = APP.myTeam(), q = ((st.draft.queues || {})[team] || []).slice(); const id = Number(el.getAttribute('data-id')); if (q.indexOf(id) < 0) q.push(id); act('draftQueue', { team, ids: q }, 'Added to your queue.', el); };\n  APP.actions.dUnqueue = (el) => { const team = APP.myTeam(); act('draftQueue', { team, ids: ((st.draft.queues || {})[team] || []).filter(x => x !== Number(el.getAttribute('data-id'))) }, '', el); };\n  APP.actions.dAway = (el) => act('draftAway', { team: APP.myTeam(), on: el.getAttribute('data-v') === '1' }, el.getAttribute('data-v') === '1' ? 'You’re on autopick.' : 'Welcome back. Autopick is off.', el);\n  APP.actions.dAwayBox = (el) => act('draftAway', { team: APP.myTeam(), on: el.checked }, el.checked ? 'You’re on autopick.' : 'Autopick is off.');\n  APP.actions.dNom = (el) => { const id = Number(el.getAttribute('data-id')); const amt = prompt('Starting bid (dollars):', '1'); if (amt) act('draftNominate', { team: APP.myTeam(), player: id, bid: Number(amt), asCommish: DR.nominator(st.draft) !== APP.myTeam() }); };\n  APP.actions.dBid = (el) => act('draftBid', { team: APP.myTeam(), amount: Number(el.getAttribute('data-v')) }, '', el);\n  APP.actions.dBidAsk = () => { const amt = prompt('Your bid (dollars):', String((st.draft.auction.bid || 0) + 1)); if (amt) act('draftBid', { team: APP.myTeam(), amount: Number(amt) }); };\n  APP.actions.dCtl = (el) => {\n    const v = el.getAttribute('data-v'), msg = { start: 'The draft has started.', pause: 'Paused.', resume: 'Back on.', undo: 'The last pick was undone.', more: '30 more seconds.' }[v];\n    const go = () => act('draftControl', { action: v, seconds: 30 }, msg, el);\n    if (v === 'undo') APP.confirm('Undo the Last Pick?', 'The player goes back on the board and that team is on the clock again.', 'Undo It', true).then(y => { if (y) go(); }); else go();\n  };\n  // The commissioner turns autopick on or off for any team (someone left, or they're back)\n  APP.actions.dAwayPick = () => {\n    const d = st.draft, away = d.away || {};\n    APP.dialog('Autopick a Team', '<p class=\"muted\">A team on autopick gets its picks made for it a few seconds into its turn: its queue first, then the best player left.</p><div class=\"card list\">' +\n      d.order.map(t => '<label class=\"item two\"><div class=\"tw\">' + APP.logo(t, 'sm') + '<div class=\"tn\">' + esc(APP.team(t).name) + '</div></div><input type=\"checkbox\" data-change=\"dAwayTeam\" data-team=\"' + esc(t) + '\"' + (away[t] ? ' checked' : '') + '></label>').join('') + '</div>', { noFocus: true });\n  };\n  APP.actions.dAwayTeam = (el) => act('draftControl', { action: 'away', team: el.getAttribute('data-team'), on: el.checked }, (el.checked ? 'Autopick is on for ' : 'Autopick is off for ') + APP.team(el.getAttribute('data-team')).name + '.');\n  // The commissioner fixes a pick: the same spot, another player\n  APP.actions.dFix = (el) => {\n    const n = Number(el.getAttribute('data-n')), pk = st.draft.picks.filter(p => p.n === n)[0], taken = DR.taken(st.draft);\n    const opts = (st.dplayers || []).filter(p => !taken[p.id]).slice(0, 300);\n    APP.dialog('Change a Pick', '<p class=\"muted\">Round ' + pk.round + ': ' + esc(APP.team(pk.team).name) + ' took ' + esc(info(pk.player).n) + '. Pick the player it should have been.</p><form data-form=\"dFixSave\"><input type=\"hidden\" name=\"n\" value=\"' + n + '\"><select class=\"input\" name=\"player\" required><option value=\"\">Pick a player</option>' +\n      opts.map(p => '<option value=\"' + p.id + '\">' + esc(p.n + ', ' + APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</option>').join('') + '</select><div class=\"btns\"><button class=\"btn gold\" type=\"submit\">Change the Pick</button></div></form>');\n  };\n  APP.forms.dFixSave = (f) => { APP.closeDialog(); act('draftControl', { action: 'fix', n: Number(f.n.value), player: Number(f.player.value) }, 'The pick was changed.'); };\n  // The board for the TV: a link that opens it full screen, no sign-in needed (with the league's public page off, the\n  // link carries a key that opens the board)\n  APP.actions.dTv = () => {\n    const shut = U.deepGet(APP.state.boot, 'settings.league.public') === false;\n    (shut ? APP.api('boardLink') : Promise.resolve({})).then(r => {\n      const hash = '#board' + (r.key ? '/' + r.key : ''), url = location.href.split('#')[0] + hash;\n      APP.dialog('TV Board Link', '<p class=\"muted\">Open this on the TV (or any computer connected to it). It shows the whole board, who’s on the clock, and the countdown, and it keeps itself up to date. Nobody needs to sign in.' +\n        (r.key ? ' Your league’s public page is off, so share this link only with the league: anyone who has it can see the draft.' : '') + '</p><input class=\"input\" readonly value=\"' + esc(url) + '\" onclick=\"this.select()\"><div class=\"btns\"><button class=\"btn gold\" data-act=\"dTvCopy\" data-url=\"' + esc(url) + '\">Copy the Link</button><a class=\"btn\" href=\"' + esc(hash) + '\" target=\"_blank\" rel=\"noopener\">Open It</a></div>', { noFocus: true });\n    }).catch(e => APP.toast(e.message));\n  };\n  APP.actions.dTvCopy = (el) => { const u = el.getAttribute('data-url'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Select the link and copy it.')); };\n  // Setting up: the order (drag-free: move teams up), then start\n  APP.actions.draftSetup = () => {\n    const b = APP.state.boot, order = (st.draft && st.draft.order) || b.teams.map(t => t.id);\n    st.dorder = order.slice();\n    const draw = () => APP.dialog('Set Up the Draft', '<p class=\"muted\">The pick order for round 1. Use the arrows to move a team up. The draft type, clock, and keepers are in Commissioner Tools, Draft & Keepers.</p><div class=\"rows\">' +\n      st.dorder.map((t, i) => '<div class=\"row\"><b style=\"width:22px\">' + (i + 1) + '</b><div class=\"grow\">' + esc(APP.team(t).name) + '</div>' + (i ? '<button class=\"iconbtn\" data-act=\"dOrderUp\" data-i=\"' + i + '\" aria-label=\"Move up\">' + APP.icon('up') + '</button>' : '') + '</div>').join('') +\n      '</div><div class=\"btns\"><button class=\"btn\" data-act=\"dShuffle\">Shuffle</button><button class=\"btn gold\" data-act=\"dSave\">Save the Order</button></div>', { noFocus: true });\n    APP.actions.dOrderUp = (el) => { const i = Number(el.getAttribute('data-i')); st.dorder.splice(i - 1, 0, st.dorder.splice(i, 1)[0]); draw(); };\n    APP.actions.dShuffle = () => { st.dorder = U.shuffle(st.dorder); draw(); };\n    APP.actions.dSave = () => { APP.closeDialog(); act('draftSetup', { order: st.dorder }, 'The draft is set up.'); };\n    draw();\n  };\n})();\n\n;\n/*\n * The app, part 9: Messages. The league's message board (posts and replies, everyone in the league sees them) and\n * direct messages between teams. Each person picks in My Settings whether they hear about new ones on their phone\n * (or by email). Messages only ever come from the league to people who are signed in.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;\n  const st = APP.state;\n  const tabs = (cur) => '<div class=\"segs\"><div class=\"seg\" role=\"group\" aria-label=\"Messages\"><button type=\"button\" data-go=\"#messages\" aria-pressed=\"' + (cur === 'board') + '\">Message Board</button>' +\n    '<button type=\"button\" data-go=\"#messages/dm\" aria-pressed=\"' + (cur === 'dm') + '\">Direct Messages' + (((st.me || {}).unread || {}).dms ? '<span class=\"dot\">' + st.me.unread.dms + '</span>' : '') + '</button></div></div>';\n  const face = (team) => team && team !== 'c' ? APP.logo(team, 'sm') : '<span class=\"tl sm tlx\" aria-hidden=\"true\">C</span>';\n  const canDelete = (m) => m.by === (st.me || {}).id || APP.isCommish();\n  const del = (m) => canDelete(m) ? '<button class=\"link small\" data-act=\"msgDelete\" data-id=\"' + esc(m.id) + '\">Delete</button>' : '';\n  // Who wrote it: the same row as everywhere else (logo, the name over the team and when), with Delete at the right\n  const head = (m, isNew) => '<div class=\"post-h\">' + face(m.team) + '<div class=\"who\"><div class=\"tn\">' + esc(m.who.name) + (isNew ? ' <span class=\"unread\" aria-label=\"New\"></span>' : '') + '</div>' +\n    '<div class=\"mg\">' + esc(APP.joinLine([m.who.team === 'c' ? 'Commissioner' : m.who.team ? APP.team(m.who.team).name : '', APP.ago(m.at)])) + '</div></div>' + del(m) + '</div>';\n  // links in messages are clickable; everything else is plain text\n  const text = (t) => esc(t).replace(/(https?:\\/\\/[^\\s<]+)/g, '<a href=\"$1\" target=\"_blank\" rel=\"noopener\">$1</a>');\n  const compose = (form, placeholder, extra) => '<form class=\"compose\" data-form=\"' + form + '\">' + (extra || '') + '<textarea class=\"input\" name=\"text\" rows=\"2\" maxlength=\"2000\" placeholder=\"' + esc(placeholder) + '\" aria-label=\"' + esc(placeholder) + '\" required></textarea>' +\n    '<button class=\"btn gold\" type=\"submit\">' + APP.icon('send') + 'Send</button></form>';\n  // While a messages page is open it checks for new ones every 20 seconds\n  const poll = () => { clearTimeout(st._msgPoll); st._msgPoll = setTimeout(() => { if (APP.route().name !== 'messages') return; if (document.hidden) poll(); else load(true); }, 20000); };\n  const load = (quiet) => {\n    const r = APP.route(), dm = r.args[0] === 'dm' && r.args[1];\n    st._msgAt = Date.now(); st._msgFor = location.hash;\n    const done = () => { poll(); if (APP.route().name === 'messages' && !(document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.value)) APP.render(); };\n    if (dm) return APP.api('dm', { with: dm }).then(res => { (st.dms = st.dms || {})[dm] = res.msgs; if (st.me && st.me.unread && st.msgs) { const c = (st.msgs.convos || []).filter(x => x.with === dm)[0]; if (c) { st.me.unread.dms = Math.max(0, (st.me.unread.dms || 0) - c.unread); c.unread = 0; } } }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);\n    return APP.api('msgs', { read: r.args[0] !== 'dm' }).then(res => { st.msgs = res; if (st.me && st.me.unread && r.args[0] !== 'dm') st.me.unread.board = 0; }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);\n  };\n\n  APP.views.messages = (part, other) => {\n    if (st._msgFor !== location.hash || Date.now() - (st._msgAt || 0) > 15000) { st._msgFor = location.hash; st._msgAt = Date.now(); setTimeout(() => load(), 0); }\n    if (part === 'dm' && other) return APP.views.dmThread(other);\n    if (part === 'dm') return APP.views.dmList();\n    const m = st.msgs;\n    let html = APP.title('Messages') + tabs('board') +\n      '<div class=\"card\">' + compose('postBoard', 'Message the whole league') + '</div>';\n    if (!m) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading messages…</div>';\n    if (!m.board.length) return html + '<div class=\"card empty\" style=\"margin-top:12px\"><p><b>No posts yet.</b></p><p class=\"sub\">Be the first to say something.</p></div>';\n    const open = st.replyTo || '';\n    html += '<div class=\"card\" style=\"margin-top:12px\">' + m.board.map(p => {\n      const isNew = p.at > (m.boardRead || 0) && p.by !== st.me.id;\n      return '<div class=\"post\">' + head(p, isNew) + '<p class=\"txt\">' + text(p.text) + '</p>' +\n        ((p.replies || []).length ? '<div class=\"replies\">' + p.replies.map(x => '<div class=\"reply\">' + head(x) + '<p class=\"txt\">' + text(x.text) + '</p></div>').join('') + '</div>' : '') +\n        (open === p.id ? compose('postReply', 'Reply', '<input type=\"hidden\" name=\"reply\" value=\"' + esc(p.id) + '\">') : '<div class=\"post-r\"><button class=\"link small\" data-act=\"replyTo\" data-id=\"' + esc(p.id) + '\">Reply</button></div>') + '</div>';\n    }).join('') + '</div>';\n    return html;\n  };\n  APP.views.dmList = () => {\n    const m = st.msgs, mine = m && m.me, b = APP.state.boot;\n    let html = APP.title('Messages') + tabs('dm');\n    if (!m) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading messages…</div>';\n    if (!mine) return html + '<div class=\"card empty\"><p class=\"sub\">You need a team to send direct messages.</p></div>';\n    const others = b.teams.filter(t => t.id !== mine);\n    html += '<form class=\"card form\" data-form=\"dmNew\"><label class=\"field\" style=\"margin:0 0 10px\"><span>Message a team (only the two teams see it)</span><select class=\"input\" name=\"to\" required><option value=\"\">Pick a team</option>' +\n      others.map(t => '<option value=\"' + esc(t.id) + '\">' + esc(t.name + (t.manager ? ' (' + t.manager + ')' : '')) + '</option>').join('') + (mine !== 'c' ? '<option value=\"c\">The commissioner</option>' : '') + '</select></label><button class=\"btn gold\" type=\"submit\">Start a Message</button></form>';\n    if (!m.convos.length) return html + '<div class=\"card empty\"><p class=\"sub\">No direct messages yet.</p></div>';\n    return html + '<div class=\"card list\">' + m.convos.map(c => '<a class=\"item\" href=\"#messages/dm/' + esc(c.with) + '\">' + face(c.with) + '<div><div class=\"tn\">' + esc(c.with === 'c' ? 'Commissioner' : APP.team(c.with).name) + (c.unread ? '<span class=\"dot\">' + c.unread + '</span>' : '') + '</div>' +\n      '<div class=\"t2\">' + (c.last.mine ? 'You: ' : '') + esc(c.last.text) + '</div></div><div class=\"small muted right\">' + esc(APP.ago(c.last.at)) + '</div></a>').join('') + '</div>';\n  };\n  APP.views.dmThread = (other) => {\n    const list = (st.dms || {})[other], name = other === 'c' ? 'The Commissioner' : APP.team(other).name;\n    APP.state.title = name;\n    let html = APP.back('#messages/dm', 'Direct Messages') + APP.head(other !== 'c' ? APP.logo(other, 'md') : '<span class=\"tl md tlx\" aria-hidden=\"true\">C</span>', name, other !== 'c' ? APP.team(other).manager : '');\n    html += '<div class=\"card\">';\n    if (!list) html += '<div class=\"loading\" style=\"padding:20px 16px\"><span class=\"spin\"></span>Loading…</div>';\n    else if (!list.length) html += '<div class=\"empty\"><p class=\"sub\">No messages yet.</p></div>';\n    else html += '<div class=\"bubbles\">' + list.map(x => '<div class=\"bub' + (x.mine ? ' me' : '') + '\">' + text(x.text) + '<small>' + (x.mine ? '' : esc(x.who.name) + ', ') + esc(APP.ago(x.at)) + (x.mine ? ' <button class=\"link small\" style=\"color:inherit\" data-act=\"msgDelete\" data-id=\"' + esc(x.id) + '\">Delete</button>' : '') + '</small></div>').join('') + '</div>';\n    html += compose('postDm', 'Message', '<input type=\"hidden\" name=\"to\" value=\"' + esc(other) + '\">') + '</div>';\n    APP.onScreen(() => { const bs = document.querySelector('.bubbles'); if (bs && !st._dmScrolled) { st._dmScrolled = true; window.scrollTo(0, document.body.scrollHeight); } });\n    return html;\n  };\n  const send = (f, body) => {\n    const btn = f.querySelector('button[type=submit]');\n    body.text = f.text.value;\n    return APP.run(btn, 'post', body, false).then(() => { f.reset(); st.replyTo = ''; st._dmScrolled = false; return load(true); }).catch(() => {});\n  };\n  APP.forms.postBoard = (f) => send(f, {});\n  APP.forms.postReply = (f) => send(f, { reply: f.reply.value });\n  APP.forms.postDm = (f) => send(f, { to: f.to.value });\n  APP.forms.dmNew = (f) => { if (f.to.value) APP.go('#messages/dm/' + encodeURIComponent(f.to.value)); };\n  APP.actions.replyTo = (el) => { st.replyTo = el.getAttribute('data-id'); APP.render(); const t = document.querySelector('form[data-form=\"postReply\"] textarea'); if (t) t.focus(); };\n  APP.actions.msgDelete = (el) => APP.confirm('Delete This Message?', 'It’s removed for everyone.', 'Delete', true).then(yes => { if (yes) APP.api('msgDelete', { id: el.getAttribute('data-id') }).then(() => { APP.toast('Deleted.'); return load(true); }).catch(e => APP.toast(e.message)); });\n  // Ctrl or Command + Enter sends\n  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches && e.target.matches('.compose textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });\n})();\n\n;\n/*\n * The app, part 10: Keepers. A selector at the top: your keeper for next season (each of your players with his picture\n * and what keeping him would cost; picking opens when the season is over), this season's keepers (each with the round\n * he went in last year's draft and his fee), and everyone's picks once picking closes. Commissioner Tools, Keepers:\n * everyone's picks, setting a team's keeper, and closing picking before the draft.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;\n  const st = APP.state;\n  const load = () => APP.api('keepers').then(r => { st.keep = r; st.keepAt = Date.now(); }).catch(e => { st.keep = { error: e.message }; }).then(() => { if (APP.route().name === 'keepers' || APP.route().name === 'commish') APP.render(); });\n  const tag = (p) => p.tag;\n  const feeText = (p) => APP.settings().money.enabled ? (p.fee ? APP.money(p.fee) : 'Free') : (p.round ? 'Round ' + p.round : 'Extra');\n  // What the tags on next season's list mean\n  const tagHelp = (s, k) => 'R1 to R' + Math.max(5, (s.money.keeperFees || []).length) + ': the round they went in the ' + k.season + ' draft. UD: not drafted. K: kept in ' + k.season +\n    (s.keepers.noRepeat ? ', so the same team can’t keep them again.' : ', so they cost a round 1 keeper.');\n  const ask = () => { if (!st.keep || Date.now() - (st.keepAt || 0) > 60000) { if (!st.keepLoading) { st.keepLoading = true; setTimeout(() => load().then(() => { st.keepLoading = false; }), 0); } } };\n  // One row design for every list on this page: a picture (the player's, or the team's logo), the name over a smaller\n  // line, and what it costs at the right\n  const fee = (p) => APP.settings().money.enabled ? (p.fee ? 'Fee <b>' + APP.money(p.fee) + '</b>' : '<b>Free</b>') : '<b>' + (p.round ? 'Round ' + p.round : 'No Pick') + '</b>';\n  const teamRow = (team, p) => '<div class=\"kr\">' + APP.logo(team, 'sm') + '<div class=\"who\"><div class=\"tn\">' + esc(APP.team(team).name) + '</div>' + (APP.mgr(team) || '<div class=\"mg\"> </div>') + '</div>' +\n    '<div class=\"kr-v\"><div class=\"kp\">' + (p ? esc(APP.short(p.n, p.pos)) + (p.tag ? ' (' + esc(p.tag) + ')' : '') : 'None') + '</div><div class=\"kf\">' + (p && p.known !== false ? fee(p) : ' ') + '</div></div></div>';\n  const list = (rows) => '<div class=\"card klist\">' + rows + '</div>';\n  const byTeam = (rows) => { const out = {}; rows.forEach(x => { (out[x.team] = out[x.team] || []).push(x.player); }); return out; };\n  const teamsAz = () => APP.state.boot.teams.slice().sort((x, y) => x.name.localeCompare(y.name));\n  // Everyone's keepers for one season, team by team (with the team's logo)\n  const seasonList = (got) => list(teamsAz().map(t => (got[t.id] || [null]).map(p => teamRow(t.id, p)).join('')).join(''));\n\n  APP.views.keepers = (tabArg) => {\n    const s = APP.settings(), k = st.keep;\n    ask();\n    let html = APP.title('Keepers', s.keepers.max ? (s.keepers.max === 1 ? 'Each team keeps 1 player' : 'Each team keeps up to ' + s.keepers.max + ' players') : 'This league doesn’t have keepers');\n    if (!k) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading keepers…</div>';\n    if (k.error) return html + '<div class=\"err\">' + esc(k.error) + '</div>';\n    const my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);\n    const everyone = !k.hidden && Object.keys(k.picks || {}).length;\n    // a selector at the top: your pick for next season, this season's keepers, and everyone's picks once they show\n    // (a league on ESPN picks keepers on ESPN: just this season's list here)\n    const tabs = k.espn ? [['season', k.season + ' Keepers']] : [my ? ['mine', k.next + ' Keeper'] : null, ['season', k.season + ' Keepers'], everyone ? ['next', 'Everyone’s ' + k.next] : null].filter(Boolean);\n    let tab = tabArg || st.keepTab || (my && k.open ? 'mine' : 'season');\n    if (!tabs.some(x => x[0] === tab)) tab = tabs[0][0];\n    st.keepTab = tab;\n    if (tabs.length > 1) html += '<div class=\"segs one\"><div class=\"seg\" role=\"group\" aria-label=\"Choose keepers\">' + tabs.map(x => '<button type=\"button\" data-act=\"keepTab\" data-v=\"' + x[0] + '\" aria-pressed=\"' + (tab === x[0]) + '\">' + esc(x[1]) + '</button>').join('') + '</div></div>';\n    if (tab === 'season') {\n      const cur = k.current || [];\n      if (!cur.length) return html + '<div class=\"card empty\"><p class=\"sub\">No keepers this season.</p></div>';\n      return html + seasonList(byTeam(cur)) + (cur.some(x => x.player.known === false) ? '' : '<p class=\"sub\" style=\"margin:8px 0 0\">The round each went in the ' + (k.season - 1) + ' draft (UD: not drafted), and what keeping them cost.</p>');\n    }\n    if (tab === 'next') return html + seasonList((k.picks || {}));\n    // Your pick for next season: each of your players with his picture and what keeping him would cost\n    html += APP.section(k.next + ' Keeper', k.open ? 'Pick yours (you can change it until picking closes)' : k.locked ? 'Picking is closed' : 'Picking opens when the ' + k.season + ' season ends');\n    if (!k.haveRounds) html += '<div class=\"notice\">This season’s draft rounds aren’t in the app yet, so every player shows as undrafted for now.</div>';\n    if (!mine.length) return html + '<div class=\"card empty\"><p class=\"sub\">Nobody on your roster right now.</p></div>';\n    html += list(mine.map(p => {\n      const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;\n      return '<label class=\"kr kp2' + (k.open ? ' pick' : '') + (on ? ' on' : '') + (blocked ? ' off' : '') + '\">' + APP.photo(p) + '<div class=\"who\"><div class=\"tn\">' + esc(p.n) + ' (' + esc(tag(p)) + ')</div><div class=\"mg\">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', kept in ' + k.season : '') + '</div></div>' +\n        '<div class=\"kr-v\"><div class=\"kf\">' + (blocked ? 'Can’t keep' : fee(p)) + '</div></div>' + (k.open ? '<input type=\"checkbox\" data-change=\"keepPick\" data-id=\"' + p.id + '\"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label=\"Keep ' + esc(p.n) + '\">' : '') + '</label>';\n    }).join('')) + '<p class=\"sub\" style=\"margin:8px 0 0\">' + esc(tagHelp(s, k)) + '</p>';\n    if (k.hidden && k.open) html += '<p class=\"sub\" style=\"margin:8px 0 0\">Everyone’s keepers show here once picking closes.</p>';\n    return html;\n  };\n  APP.actions.keepTab = (el) => { st.keepTab = el.getAttribute('data-v'); APP.render(); };\n  // Commissioner Tools, Keepers: everyone's picks, setting a team's keeper, and closing picking\n  APP.views.c_keepers = () => {\n    const k = st.keep;\n    ask();\n    let html = APP.back('#commish', 'Commissioner Tools') + APP.title('Keepers', 'Everyone’s picks, setting a team’s keeper, and closing picking');\n    if (!k) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading keepers…</div>';\n    if (k.error) return html + '<div class=\"err\">' + esc(k.error) + '</div>';\n    html += '<div class=\"card form\"><p style=\"margin:0 0 10px\">' + (k.locked ? 'Keeper picks are closed.' : k.open ? 'Keeper picks are open.' : 'Keeper picks open when the ' + k.season + ' season ends.') + '</p><div class=\"btns\" style=\"margin:0\">' +\n      (k.locked ? '<button class=\"btn\" data-act=\"keepLock\" data-v=\"0\">Open Keeper Picks Again</button>' : '<button class=\"btn\" data-act=\"keepLock\" data-v=\"1\">Close Keeper Picks</button>') + '<button class=\"btn\" data-act=\"keepSet\">Set a Team’s Keeper</button></div></div>';\n    return html + APP.section('Everyone’s ' + k.next + ' Keepers') + seasonList(k.picks || {});\n  };\n  APP.actions.keepPick = (el) => {\n    const k = st.keep, my = APP.myTeam(), s = APP.settings(), id = Number(el.getAttribute('data-id'));\n    let list = ((k.picks || {})[my] || []).map(p => p.id).filter(x => x !== id);\n    if (el.checked) list.push(id);\n    if (list.length > s.keepers.max) { if (s.keepers.max === 1) list = [id]; else { el.checked = false; return APP.toast('You can keep ' + APP.plural(s.keepers.max, 'player', 'players') + ' at most.'); } }\n    APP.api('keeperPick', { team: my, players: list }).then(r => { APP.toast(r.message); return load(); }).catch(e => { APP.toast(e.message); load(); });\n  };\n  APP.actions.keepLock = (el) => APP.run(el, 'keeperLock', { locked: el.getAttribute('data-v') === '1' }).then(load).catch(() => {});\n  APP.actions.keepSet = () => {\n    const b = APP.state.boot, k = st.keep || {};\n    APP.dialog('Set a Team’s Keeper', '<form data-form=\"keepSet\"><label class=\"field\"><span>Team</span><select class=\"input\" name=\"team\" data-change=\"keepSetTeam\" required><option value=\"\">Pick a team</option>' + b.teams.map(t => '<option value=\"' + esc(t.id) + '\">' + esc(t.name) + '</option>').join('') + '</select></label><div id=\"keepSetList\"></div><button class=\"btn gold block\" type=\"submit\">Save</button></form>');\n  };\n  APP.actions.keepSetTeam = (el) => {\n    const k = st.keep || {}, list = (k.mine || {})[el.value] || [], picked = (((k.picks || {})[el.value]) || []).map(p => p.id);\n    document.getElementById('keepSetList').innerHTML = list.length ? '<div class=\"field\"><span>Keep</span></div>' + list.map(p => '<label class=\"check\"><input type=\"checkbox\" name=\"p' + p.id + '\" value=\"' + p.id + '\"' + (picked.indexOf(p.id) > -1 ? ' checked' : '') + '><span>' + esc(p.n + ' (' + tag(p) + ', ' + feeText(p) + ')') + '</span></label>').join('') : '<p class=\"muted\">Nobody on that roster.</p>';\n  };\n  APP.forms.keepSet = (f) => {\n    const team = f.team.value, players = Array.from(f.querySelectorAll('input[type=checkbox]:checked')).map(x => Number(x.value));\n    APP.api('keeperPick', { team, players }).then(r => { APP.toast(r.message); APP.closeDialog(); return load(); }).catch(e => APP.toast(e.message));\n  };\n})();\n\n;\n/*\n * The app, part 8: getting in and your settings. Signing in, joining with an invite link, forgotten passwords,\n * creating the league the first time, your own settings (name, password, team name and logo, light/dark, text size,\n * notifications) and how to put the app on your phone's home screen.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, B = LH.brand;\n  const field = (name, label, type, extra) => '<label class=\"field\"><span>' + label + '</span><input class=\"input\" name=\"' + name + '\" type=\"' + (type || 'text') + '\"' + (extra || '') + '></label>';\n\n  APP.views.connect = () => APP.title('Welcome') + '<p class=\"sub intro\">This app isn’t connected to a league yet. Open the link your commissioner sent you.</p>' +\n    ((APP.C.product || {}).docsUrl ? '<div class=\"card form\"><p><b>Starting a league?</b> It’s free and takes about 10 minutes with a Google account.</p><a class=\"btn gold\" href=\"' + U.esc(APP.C.product.docsUrl) + '\">How to Set it Up</a></div>' : '');\n  // (page: a members-only page someone tried to open; with the public page on, a way back to it)\n  const FOR = { team: 'your team', claims: 'your claims', players: 'the players', trades: 'trades', messages: 'messages', settings: 'your settings', commish: 'Commissioner Tools', draft: 'the draft room', keepers: 'keepers', more: 'everything' };\n  APP.views.login = (page) => {\n    if (APP.param('join')) return APP.views.join(APP.param('join'));\n    const pub = APP.publicOn && APP.publicOn(), b = APP.state.boot, espn = APP.onEspn && b && b.settings && APP.onEspn();\n    // (a league on ESPN: only the commissioner signs in; everyone else just uses the link)\n    return (pub ? APP.back('#home', b.league.name) : '') + APP.title(espn ? 'Commissioner Sign In' : 'Sign In') + '<p class=\"sub intro\">' + (espn ? 'This league plays on ESPN, so everything is on this link with no sign-in needed. Only the commissioner signs in here.' :\n      (FOR[page] ? 'Sign in to see ' + FOR[page] + '. ' : '') + 'Use the username and password you made. New here? Open the invite link from your commissioner.') + '</p>' +\n      '<form data-form=\"login\" class=\"card form\">' + field('login', 'Username or email', 'text', ' autocomplete=\"username\" autocapitalize=\"none\" required') + field('password', 'Password', 'password', ' autocomplete=\"current-password\" required') +\n      '<label class=\"check\"><input type=\"checkbox\" name=\"keep\" value=\"1\" checked><span>Keep me signed in on this device<small>Turn this off on a shared or public computer.</small></span></label>' +\n      '<button class=\"btn gold block\" type=\"submit\">Sign In</button></form><p><a class=\"link\" href=\"#forgot\">Forgot your password?</a></p>';\n  };\n  // signed in: back to the page they were trying to open (or This Week)\n  APP.forms.login = (f) => { const btn = f.querySelector('button'), d = APP.formData(f); btn.disabled = true; APP.api('login', { login: d.login, password: d.password }).then(r => { APP.signedIn(r, !!d.keep); APP.refresh(); const to = APP.state.afterLogin; APP.state.afterLogin = ''; APP.go(to && to !== '#login' ? to : '#home'); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };\n  APP.views.join = (code) => {\n    code = code || APP.route().args[0] || APP.param('join');\n    if (!APP.state.joinTeam && !APP.state.joinAsked) { APP.state.joinAsked = true; APP.api('invitedTeam', { code }).then(r => { APP.state.joinTeam = r.team; APP.render(); }).catch(e => { APP.state.joinTeam = '!' + e.message; APP.render(); }); }\n    const t = APP.state.joinTeam || '';\n    if (t[0] === '!') return APP.title('Join the League') + '<div class=\"err\">' + U.esc(t.slice(1)) + '</div>';\n    return APP.title('Join the League') + '<p class=\"sub intro\">' + (t ? 'You’re taking over <b>' + U.esc(t) + '</b>. ' : '') + 'Make a login you’ll remember.</p><form data-form=\"join\" class=\"card form\"><input type=\"hidden\" name=\"code\" value=\"' + U.esc(code) + '\">' +\n      field('name', 'Your name', 'text', ' autocomplete=\"name\" required') + field('username', 'Pick a username', 'text', ' autocomplete=\"username\" autocapitalize=\"none\" required minlength=\"3\"') +\n      field('password', 'Pick a password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') +\n      '<label class=\"field\"><span>Email (optional)</span><input class=\"input\" name=\"email\" type=\"email\" autocomplete=\"email\"><small>Only used for a forgotten password and the emails you choose.</small></label>' +\n      '<button class=\"btn gold block\" type=\"submit\">Join</button></form>';\n  };\n  APP.forms.join = (f) => { const btn = f.querySelector('button'); btn.disabled = true; APP.api('join', APP.formData(f)).then(r => { APP.signedIn(r); APP.cleanUrl('#home'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };\n  APP.views.forgot = () => APP.state.resetFor ?\n    APP.title('Reset Your Password') + '<p class=\"sub intro\">Type the 6-digit code from the email and a new password.</p><form data-form=\"reset\" class=\"card form\"><input type=\"hidden\" name=\"login\" value=\"' + U.esc(APP.state.resetFor) + '\">' + field('code', 'Code', 'text', ' inputmode=\"numeric\" required') + field('password', 'New password', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold block\" type=\"submit\">Save and Sign In</button></form>' :\n    APP.title('Forgot Your Password?') + '<p class=\"sub intro\">If your account has an email address, we’ll send you a code. If not, your commissioner can give you a temporary password.</p><form data-form=\"forgot\" class=\"card form\">' + field('login', 'Username or email', 'text', ' autocapitalize=\"none\" required') + '<button class=\"btn gold block\" type=\"submit\">Send Me a Code</button></form><p><a class=\"link\" href=\"#login\">Back to Sign In</a></p>';\n  APP.forms.forgot = (f) => APP.api('forgot', APP.formData(f)).then(r => { APP.toast(r.message); if (/on its way/.test(r.message)) { APP.state.resetFor = f.login.value; APP.render(); } }).catch(e => APP.toast(e.message));\n  APP.forms.reset = (f) => APP.api('reset', APP.formData(f)).then(r => { APP.signedIn(r); APP.state.resetFor = null; APP.refresh(); APP.go('#home'); }).catch(e => APP.toast(e.message));\n  APP.views.mustChange = () => APP.title('Pick a New Password') + '<p class=\"sub intro\">You signed in with a temporary password. Pick one only you know.</p><form data-form=\"newpw\" class=\"card form\">' + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold block\" type=\"submit\">Save</button></form>';\n  APP.forms.newpw = (f) => APP.api('password', { password: f.password.value }).then(() => { APP.state.me.mustChange = false; APP.save('me', APP.state.me); APP.toast('Saved.'); APP.render(); }).catch(e => APP.toast(e.message));\n  APP.actions.signOut = () => { APP.api('logout').catch(() => {}); APP.signedOut(); APP.go('#login'); };\n\n  // ---- Creating the league (the link from the spreadsheet's League menu)\n  APP.views.setup = (code) => {\n    const P = (APP.C.product || {});\n    if (!APP.state.setupInfo) { APP.api('setupCheck', { code }).then(r => { APP.state.setupInfo = r; APP.render(); }).catch(e => { APP.state.setupInfo = { error: e.message }; APP.render(); }); return '<div class=\"loading\"><span class=\"spin\"></span>Checking the setup link…</div>'; }\n    const i = APP.state.setupInfo;\n    if (i.error) return APP.title('Set Up') + '<div class=\"err\">' + U.esc(i.error) + '</div>' + (/reach the league|isn.t connected/.test(i.error) ? APP.views.apiFix() : '');\n    if (i.ready) return APP.title('All Set') + '<p class=\"sub intro\">This league is already created.</p><a class=\"btn gold\" href=\"' + location.pathname + '#login\">Sign In</a>';\n    if (!i.codeOk) return APP.title('Set Up') + '<div class=\"err\">This setup link has expired. In the spreadsheet, click League, then Set Up, to make a new one.</div>';\n    return APP.title('Create Your League') + '<p class=\"sub intro\">Just the basics. Everything else (rules, scoring, teams, and managers) is in Commissioner Tools afterward. And if anything ever breaks, Backup Mode (in Commissioner Tools, and on the spreadsheet’s Backup Mode tab) lets you run the league from your Google Sheet.</p><form data-form=\"setup\" class=\"card form\"><input type=\"hidden\" name=\"code\" value=\"' + U.esc(code) + '\">' +\n      '<label class=\"field\"><span>League name</span><input class=\"input\" name=\"leagueName\" value=\"' + U.esc(((P.defaults || {})['league.name']) || '') + '\" required maxlength=\"40\"></label>' +\n      '<label class=\"field\"><span>Number of teams</span><input class=\"input\" name=\"teams\" type=\"number\" min=\"2\" max=\"20\" value=\"12\" required></label>' +\n      '<div class=\"field\"><span>Where does your league play?</span>' + [['standalone', 'Right here, in this app', 'The draft, lineups, pickups, waivers, and trades all happen in this app. Nobody needs an ESPN account.'], ['espn', 'On ESPN, with this app alongside', 'Keep playing on ESPN. This app copies your ESPN league and adds live scores, win chances, money, history, and more.']]\n        .map(o => '<label class=\"choice\"><input type=\"radio\" name=\"mode\" value=\"' + o[0] + '\" required' + ((((P.defaults || {})['league.mode']) || '') === o[0] ? ' checked' : '') + '>' + o[1] + '<small>' + o[2] + '</small></label>').join('') + '</div>' +\n      '<label class=\"field\"><span>Start from</span><select class=\"input\" name=\"preset\">' + (i.presets || []).map(p => '<option value=\"' + p.id + '\">' + U.esc(p.label) + '</option>').join('') + '</select><small>You can change every rule afterward.</small></label>' +\n      '<h3>You, the Commissioner</h3>' + field('name', 'Your name', 'text', ' required autocomplete=\"name\"') + field('username', 'Pick a username', 'text', ' required minlength=\"3\" autocapitalize=\"none\" autocomplete=\"username\"') +\n      field('password', 'Pick a password (at least 6 characters)', 'password', ' required minlength=\"6\" autocomplete=\"new-password\"') + field('email', 'Email (for password resets)', 'email', ' autocomplete=\"email\"') +\n      '<button class=\"btn gold block\" type=\"submit\">Create the League</button></form>';\n  };\n  // When the link's Google address doesn't answer: paste the web app address (the one that ends in /exec)\n  APP.views.apiFix = () => '<form data-form=\"apiFix\" class=\"card form\"><p><b>Let’s fix the league’s Google address.</b> In Apps Script, click <b>Deploy</b>, then <b>Manage deployments</b>, and copy the <b>Web app</b> URL (it ends in <b>/exec</b>). Make sure “Who has access” says <b>Anyone</b>.</p>' +\n    '<label class=\"field\"><span>Web app URL</span><input class=\"input\" name=\"api\" placeholder=\"https://script.google.com/macros/s/…/exec\" autocapitalize=\"none\" autocomplete=\"off\" required></label><button class=\"btn gold block\" type=\"submit\">Try Again</button></form>';\n  APP.forms.apiFix = (f) => {\n    const u = f.api.value.trim();\n    if (!/^https:\\/\\/script\\.google\\.com\\/.+\\/exec$/.test(u)) return APP.toast('That should start with https://script.google.com/ and end with /exec.');\n    if (APP.C.api) return APP.toast('This app already has its Google address built in. Tell whoever set it up.');\n    APP.save('api', u); APP.state.setupInfo = null; APP.state.err = ''; APP.render(); APP.refresh(true);\n  };\n  APP.forms.setup = (f) => {\n    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;\n    const d = APP.formData(f); d.appUrl = APP.homeUrl();\n    APP.api('setup', d).then(r => { APP.signedIn(r); APP.state.setupInfo = null; APP.cleanUrl(d.mode === 'espn' ? '#commish/espn' : '#commish'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; });\n  };\n\n  // ---- My settings\n  APP.views.settings = () => {\n    const me = APP.state.me, team = APP.myTeam(), b = APP.state.boot, s = APP.settings(), p = APP.prefs(), np = me.prefs || {};\n    const kinds = [['trades', 'Trade offers and results'], ['waivers', 'My waiver claim results'], ['lineup', 'A starter of mine is out or on a bye'], ['draft', 'My draft pick is up'], ['weekly', 'Weekly summary'], ['news', 'Announcements from the commissioner'], ['dms', 'Direct messages to my team'], ['board', 'Message board posts and replies'], ['league', 'Every move anyone makes']];\n    const dflt = { trades: [1, 1], waivers: [1, 1], lineup: [1, 1], draft: [0, 1], weekly: [1, 0], news: [1, 1], dms: [1, 1], board: [0, 1], league: [0, 0] };\n    const on = (ch, k) => { const v = (np[ch] || {})[k]; return v == null ? !!dflt[k][ch === 'email' ? 0 : 1] : !!v; };\n    const pushOn = !!(np.push && np.push.on);\n    const look = APP.section('Text Size and Look') + '<div class=\"card form\"><div class=\"field\"><span>Text size</span><div class=\"seg\">' + [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']].map(o => '<button type=\"button\" data-act=\"setSize\" data-v=\"' + o[0] + '\" aria-pressed=\"' + ((p.textSize || s.brand.textSize || 'normal') === o[0]) + '\">' + o[1] + '</button>').join('') + '</div><small>Changes the text size on this device only.</small></div>' +\n      '<div class=\"field\"><span>Light or dark</span><div class=\"seg\">' + [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(o => '<button type=\"button\" data-act=\"setTheme\" data-v=\"' + o[0] + '\" aria-pressed=\"' + ((p.theme || 'auto') === o[0]) + '\">' + o[1] + '</button>').join('') + '</div></div>' +\n      '<label class=\"check\" style=\"margin:4px 0 0\"><input type=\"checkbox\" data-change=\"setMotion\"' + (p.still ? ' checked' : '') + '><span>Keep Top Scores from moving on its own</span></label></div>';\n    return APP.title('My Settings', 'Signed in as ' + me.name) + look +\n      (team ? APP.section('My Team') + '<div class=\"card form\"><div style=\"display:flex;gap:14px;align-items:center;margin-bottom:12px\">' + APP.logo(team, 'lg') + '<button class=\"btn\" data-act=\"teamLogo\">Change Logo</button></div>' +\n        '<form data-form=\"teamName\"><label class=\"field\"><span>Team name</span><input class=\"input\" name=\"name\" value=\"' + U.esc(APP.team(team).name) + '\" maxlength=\"40\" required></label><button class=\"btn gold\" type=\"submit\">Save Name</button></form></div>' : '') +\n      APP.section('Notifications') + '<div class=\"card form\">' + (s.notify.email ? '<h3 style=\"margin-top:0\">Email Me About</h3>' + (me.email ? '' : '<p class=\"muted\">Add your email address below to get emails.</p>') + kinds.map(k => '<label class=\"check\"><input type=\"checkbox\" data-change=\"pref\" data-ch=\"email\" data-k=\"' + k[0] + '\"' + (on('email', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') : '<p class=\"muted\">This league doesn’t send emails right now.</p>') +\n      (s.notify.push ? '<h3>Phone Notifications</h3><label class=\"check\"><input type=\"checkbox\" data-change=\"pushOn\"' + (pushOn ? ' checked' : '') + '><span><b>Send notifications to my phone</b><br><span class=\"muted small\">Uses the free ntfy app. No account is needed.</span></span></label>' +\n        (pushOn ? APP.ntfySteps(np.push.topic, s) + kinds.map(k => '<label class=\"check\"><input type=\"checkbox\" data-change=\"pref\" data-ch=\"push\" data-k=\"' + k[0] + '\"' + (on('push', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '<button class=\"btn\" data-act=\"testPush\">Send a Test</button>' : '') : '') + '</div>' +\n      APP.section('Profile') + '<form data-form=\"profile\" class=\"card form\">' + '<label class=\"field\"><span>Name</span><input class=\"input\" name=\"name\" value=\"' + U.esc(me.name) + '\" required></label><label class=\"field\"><span>Username</span><input class=\"input\" name=\"username\" value=\"' + U.esc(me.username) + '\" required autocapitalize=\"none\"></label>' +\n      '<label class=\"field\"><span>Email</span><input class=\"input\" name=\"email\" type=\"email\" value=\"' + U.esc(me.email) + '\"><small>Used for a forgotten password and the emails you pick.</small></label><button class=\"btn gold\" type=\"submit\">Save</button></form>' +\n      APP.section('Password') + '<form data-form=\"pw\" class=\"card form\">' + field('old', 'Current password', 'password', ' autocomplete=\"current-password\" required') + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold\" type=\"submit\">Change Password</button></form>' +\n      '<div class=\"btns\" style=\"margin-top:20px\"><a class=\"btn\" href=\"#install\">Put the App on Your Phone</a><button class=\"btn\" data-act=\"signOut\">Sign Out</button></div>';\n  };\n  // How to set up ntfy, with links that open the app on the phone\n  APP.ntfySteps = (topic, s) => {\n    const server = String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\\/+$/, ''), web = server + '/' + topic;\n    return '<div class=\"notice\"><b>Two steps:</b><ol style=\"margin:8px 0 0;padding-left:20px\"><li>Install the free <b>ntfy</b> app: <a href=\"https://apps.apple.com/app/ntfy/id1625396347\" target=\"_blank\" rel=\"noopener\">iPhone</a> or <a href=\"https://play.google.com/store/apps/details?id=io.heckel.ntfy\" target=\"_blank\" rel=\"noopener\">Android</a>.</li>' +\n      '<li>Open ntfy, tap <b>+</b>, and type this exactly (it’s private to you): <br><code style=\"font-size:1.05rem;user-select:all\">' + U.esc(topic) + '</code>' + (server !== 'https://ntfy.sh' ? '<br>Use the server ' + U.esc(server) : '') + '</li></ol><p class=\"small muted\">On a computer you can also open <a href=\"' + U.esc(web) + '\" target=\"_blank\" rel=\"noopener\">this page</a> to get notifications in the browser. Tapping a notification opens this app.</p></div>';\n  };\n  APP.actions.setTheme = (el) => APP.setPrefs({ theme: el.getAttribute('data-v') }) || APP.render();\n  APP.actions.setSize = (el) => APP.setPrefs({ textSize: el.getAttribute('data-v') }) || APP.render();\n  APP.actions.setMotion = (el) => APP.setPrefs({ still: el.checked }) || APP.render();\n  APP.actions.pref = (el) => { const pr = {}; pr[el.getAttribute('data-ch')] = {}; pr[el.getAttribute('data-ch')][el.getAttribute('data-k')] = el.checked; APP.api('prefs', { prefs: pr }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); }).catch(e => APP.toast(e.message)); };\n  APP.actions.pushOn = (el) => APP.api('prefs', { prefs: { push: { on: el.checked } } }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.render(); }).catch(e => APP.toast(e.message));\n  APP.actions.testPush = (el) => APP.run(el, 'testPush', {}, false).then(r => APP.toast(r.message)).catch(() => {});\n  APP.forms.profile = (f) => APP.api('profile', APP.formData(f)).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); APP.refresh(true); }).catch(e => APP.toast(e.message));\n  APP.forms.pw = (f) => APP.api('password', APP.formData(f)).then(() => { APP.toast('Password changed.'); f.reset(); }).catch(e => APP.toast(e.message));\n  APP.forms.teamName = (f) => APP.run(f.querySelector('button'), 'team', { team: APP.myTeam(), name: f.name.value }, 'Saved.');\n  APP.actions.teamLogo = () => APP.logoPicker(APP.team(APP.myTeam()).logo, APP.team(APP.myTeam()).name, (logo) => APP.run(null, 'team', { team: APP.myTeam(), logo }, 'Logo saved.'), APP.myTeam());\n\n  // ---- Picking a logo: letters, an emoji, one of the icons, a picture from the phone or computer, or a link to a picture.\n  // An uploaded picture becomes a small square icon the league keeps, so it shows the same on every device and site.\n  APP.logoPicker = (current, name, save, team) => {\n    const s = APP.settings(), lg = Object.assign({ type: 'initials', value: B.initials(name), color: s.brand.color }, current || {});\n    const draw = () => {\n      const prev = '<img class=\"tl lg\" id=\"lgPrev\" alt=\"\" src=\"' + U.esc(lg.type === 'upload' ? (lg.data || B.dataUrl(null, s.brand.color)) : B.dataUrl(lg, s.brand.color)) + '\">';\n      const colors = '<div class=\"chips\">' + B.COLORS.map(c => '<button class=\"chip\" style=\"background:' + c + ';border-color:' + c + ';width:40px\" aria-label=\"Color ' + c + '\" data-c=\"' + c + '\"' + (lg.color === c ? ' aria-pressed=\"true\"' : '') + '></button>').join('') + '</div>';\n      const tabs = '<div class=\"seg\" style=\"margin-bottom:10px\">' + [['initials', 'Letters'], ['emoji', 'Emoji'], ['preset', 'Icons']].concat(team ? [['upload', 'Upload']] : []).concat([['url', 'Link']]).map(t => '<button data-t=\"' + t[0] + '\" aria-pressed=\"' + (lg.type === t[0] || (lg.type === 'mark' && t[0] === 'preset')) + '\">' + t[1] + '</button>').join('') + '</div>';\n      let body = '';\n      if (lg.type === 'initials') body = '<label class=\"field\"><span>Letters (1 to 3)</span><input class=\"input\" id=\"lgText\" maxlength=\"3\" value=\"' + U.esc(lg.value) + '\"></label>' + colors;\n      if (lg.type === 'emoji') body = '<div class=\"chips\" style=\"flex-wrap:wrap\">' + B.EMOJI.map(e => '<button class=\"chip\" data-e=\"' + e + '\" aria-pressed=\"' + (lg.value === e) + '\" style=\"font-size:1.4rem\">' + e + '</button>').join('') + '</div>' + colors;\n      if (lg.type === 'preset' || lg.type === 'mark') body = '<div class=\"chips\" style=\"flex-wrap:wrap\">' + Object.keys(B.marks()).map(n => ['mark', n]).concat(B.ICON_NAMES.map(n => ['preset', n])).map(x => '<button class=\"chip\" data-i=\"' + x[1] + '\" data-k=\"' + x[0] + '\" aria-pressed=\"' + (lg.value === x[1]) + '\" style=\"padding:4px\"><img alt=\"' + x[1] + '\" width=\"40\" height=\"40\" src=\"' + U.esc(B.dataUrl({ type: x[0], value: x[1], color: lg.color || s.brand.color })) + '\"></button>').join('') + '</div>' + colors;\n      if (lg.type === 'upload') body = '<label class=\"field\"><span>Picture from your phone or computer</span><input class=\"input\" id=\"lgFile\" type=\"file\" accept=\"image/*\"><small>Square pictures look best. To get a team’s ESPN logo, open the team on ESPN, press and hold the logo, and save it to your photos first.</small></label>';\n      if (lg.type === 'url') body = '<label class=\"field\"><span>Link to a picture</span><input class=\"input\" id=\"lgUrl\" placeholder=\"https://\" value=\"' + U.esc(lg.value && /^https/.test(lg.value) ? lg.value : '') + '\"><small>Find a picture online, right-click (or press and hold) it, choose \"Copy image address\", and paste it here. Square pictures look best.</small></label>';\n      const d = APP.dialog('Pick a Logo', '<div style=\"display:flex;justify-content:center;margin:0 0 12px\">' + prev + '</div>' + tabs + body + '<button class=\"btn gold block\" id=\"lgSave\">Save</button>', { noFocus: true });\n      d.querySelectorAll('[data-t]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-t'); lg.value = lg.type === 'initials' ? B.initials(name) : lg.type === 'emoji' ? B.EMOJI[0] : lg.type === 'preset' ? 'trophy' : ''; lg.data = ''; draw(); }; });\n      d.querySelectorAll('[data-c]').forEach(x => { x.onclick = () => { lg.color = x.getAttribute('data-c'); draw(); }; });\n      d.querySelectorAll('[data-e]').forEach(x => { x.onclick = () => { lg.value = x.getAttribute('data-e'); draw(); }; });\n      d.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-k'); lg.value = x.getAttribute('data-i'); draw(); }; });\n      const t = d.querySelector('#lgText'); if (t) t.oninput = () => { lg.value = t.value.toUpperCase(); d.querySelector('#lgPrev').src = B.dataUrl(lg, s.brand.color); };\n      const u = d.querySelector('#lgUrl'); if (u) u.oninput = () => { lg.value = u.value.trim(); if (/^https:\\/\\//.test(lg.value)) d.querySelector('#lgPrev').src = lg.value; };\n      const f = d.querySelector('#lgFile'); if (f) f.onchange = () => { const file = f.files && f.files[0]; if (!file) return; APP.squareIcon(file).then(data => { lg.data = data; d.querySelector('#lgPrev').src = data; }).catch(e => APP.toast(e.message)); };\n      d.querySelector('#lgSave').onclick = () => {\n        if (lg.type === 'upload') {\n          if (!lg.data) return APP.toast('Pick a picture first.');\n          const btn = d.querySelector('#lgSave'); btn.disabled = true;\n          return APP.api('logoStore', { team, data: lg.data }).then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); }).catch(e => { btn.disabled = false; APP.toast(e.message); });\n        }\n        try { const clean = B.cleanImage(lg); APP.closeDialog(); save(clean); } catch (e) { APP.toast(e.message); }\n      };\n    };\n    draw();\n  };\n  // A picture file made into a 128 by 128 PNG (the whole picture fits, centered, on a clear square)\n  APP.squareIcon = (file) => new Promise((resolve, reject) => {\n    if (!/^image\\//.test(file.type || '')) return reject(new Error('That file isn’t a picture.'));\n    const url = URL.createObjectURL(file), img = new Image();\n    img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);\n      c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); URL.revokeObjectURL(url); resolve(c.toDataURL('image/png')); } catch (e) { reject(new Error('That picture couldn’t be used.')); } };\n    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened. Try a PNG or JPG.')); };\n    img.src = url;\n  });\n\n  // ---- Putting the app on the home screen\n  APP.views.install = () => {\n    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);\n    const iosSteps = APP.section('iPhone or iPad') + '<ol class=\"card form\" style=\"padding-left:34px\"><li>Open this page in <b>Safari</b> (the compass icon).</li><li>Tap the <b>Share</b> button (a square with an arrow pointing up) at the bottom of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Make sure <b>Open as Web App</b> is turned on.</li><li>Tap <b>Add</b> in the top right corner.</li></ol>';\n    const andSteps = APP.section('Android') + '<ol class=\"card form\" style=\"padding-left:34px\"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>three dots</b> in the top right corner.</li><li>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</li><li>Tap <b>Add</b> or <b>Install</b>.</li></ol>';\n    return APP.title('Put the App on Your Phone') + '<p class=\"sub intro\">It takes about 10 seconds. Then the app opens from your home screen like any other app.</p>' +\n      (ios ? iosSteps + andSteps : android ? andSteps + iosSteps : iosSteps + andSteps) +\n      APP.section('Computer') + '<p class=\"card form\">Bookmark this page. In Chrome or Edge you can also click the install icon at the right end of the address bar.</p>';\n  };\n})();\n\n;\n/*\n * The app, part 10: the commissioner. Every league setting (drawn from the settings list, so new settings appear\n * here on their own), teams and divisions, managers (invite links, making logins, temporary passwords), fix-it tools\n * (moves for any team, lineups after the fact, undo, waivers now, re-score a week, the schedule), money payments,\n * a message to everyone, ESPN (import a league and the trial-run mirror), and how the league is running.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;\n  const st = APP.state;\n\n  APP.views.commish = (sec) => {\n    if (!APP.isCommish()) return APP.title('Commissioner Tools') + '<div class=\"card form\">Only the commissioner can see this.</div>';\n    const s = APP.settings();\n    if (sec && S.SECTIONS.some(x => x.id === sec)) return APP.views.commishSection(sec);\n    if (sec && APP.views['c_' + sec]) return APP.views['c_' + sec]();\n    const item = (go, title, sub) => '<a class=\"item two\" href=\"' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '\"><div><div class=\"tn\">' + U.esc(title) + '</div><div class=\"t2\">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';\n    return APP.title('Commissioner Tools', 'Everything about how ' + s.league.name + ' works') +\n      APP.section('League Settings') + '<div class=\"card list says\">' + S.SECTIONS.map(x => item(x.id, x.title, x.help || '')).join('') + '</div>' +\n      APP.section('People and Teams') + '<div class=\"card list says\">' + item('share', 'Share the App', 'Your league’s link, and a short one') + item('teams', 'Teams & Divisions', 'Names, logos, and divisions') + (APP.onEspn() ? '' : item('managers', 'Managers', 'Invite links, logins, and passwords')) + '</div>' +\n      APP.section('Tools') + '<div class=\"card list says\">' + item('moves', 'Fix a Roster or Lineup', 'Add, drop, change a lineup, or undo a move') + item('process', 'Waivers & Trades', 'Process claims now, or approve trades') +\n      item('games', 'Schedule & Scores', 'Make a new schedule, or re-score a week') + (s.money.enabled ? item('payments', 'Payments', 'Who has paid, and record a payment') : '') + (APP.onEspn() ? '' : item('announce', 'Message Everyone', 'Sends to each person’s phone or email')) +\n      item('#history', 'League History', 'Add or fix past seasons') + (s.keepers.max && !APP.onEspn() ? item('keepers', 'Keepers', 'See picks, set a team’s keeper, or close picking') : '') + item('season', 'Start the Next Season', 'Save this season and get ready for the draft') + '</div>' +\n      APP.section('Data') + '<div class=\"card list says\">' + (APP.onEspn() ? '' : item('backup', 'Backup Mode', s && APP.state.boot.backup && APP.state.boot.backup.on ? 'On: you’re running the league from the spreadsheet' : 'If something breaks, run the league from your Google Sheet')) +\n      item('espn', 'ESPN', 'Import a league, or copy one for a trial run') + item('status', 'App Status', 'Last update, emails left today, and version') + '</div>';\n  };\n\n  // ---- A settings section, drawn from the settings list\n  const input = (f, v, s) => {\n    const id = 'f_' + f.key.replace(/\\./g, '_');\n    const label = '<span>' + U.esc(f.label) + '</span>', help = f.help ? '<small>' + U.esc(f.help) + '</small>' : '';\n    switch (f.type) {\n      case 'text': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" value=\"' + U.esc(v) + '\"' + (f.max ? ' maxlength=\"' + f.max + '\"' : '') + '>' + help + '</label>';\n      case 'longtext': return '<label class=\"field\">' + label + '<textarea class=\"input\" name=\"' + f.key + '\">' + U.esc(v) + '</textarea>' + help + '</label>';\n      case 'number': case 'money': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" type=\"number\" inputmode=\"decimal\" step=\"' + (f.type === 'money' ? '0.01' : '1') + '\" value=\"' + U.esc(v) + '\"' + (f.min != null ? ' min=\"' + f.min + '\"' : '') + (f.max != null ? ' max=\"' + f.max + '\"' : '') + '>' + help + '</label>';\n      case 'toggle': return '<label class=\"check\"><input type=\"checkbox\" name=\"' + f.key + '\"' + (v ? ' checked' : '') + '><span><b>' + U.esc(f.label) + '</b>' + (f.help ? '<br><span class=\"muted small\">' + U.esc(f.help) + '</span>' : '') + '</span></label>';\n      case 'choice':\n        if (f.options.length > 4) return '<label class=\"field\">' + label + '<select class=\"input\" name=\"' + f.key + '\">' + f.options.map(o => '<option value=\"' + U.esc(o[0]) + '\"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>').join('') + '</select>' + help + '</label>';\n        return '<div class=\"field\">' + label + f.options.map(o => '<label class=\"choice\"><input type=\"radio\" name=\"' + f.key + '\" value=\"' + U.esc(o[0]) + '\"' + (String(o[0]) === String(v) ? ' checked' : '') + '>' + U.esc(o[1]) + (o[2] ? '<small>' + U.esc(o[2]) + '</small>' : '') + '</label>').join('') + help + '</div>';\n      case 'color': return '<label class=\"field\">' + label + '<div style=\"display:flex;gap:10px;align-items:center\"><input type=\"color\" name=\"' + f.key + '\" value=\"' + U.esc(v) + '\" style=\"width:64px;height:50px;border:0;background:none\"><div class=\"chips\" style=\"margin:0\">' + LH.brand.COLORS.map(c => '<button type=\"button\" class=\"chip\" style=\"background:' + c + ';width:36px;border-color:' + c + '\" data-act=\"pickColor\" data-k=\"' + f.key + '\" data-c=\"' + c + '\" aria-label=\"' + c + '\"></button>').join('') + '</div></div>' + help + '</label>';\n      case 'image': return '<div class=\"field\">' + label + '<div style=\"display:flex;gap:12px;align-items:center\"><img class=\"tl lg\" alt=\"\" src=\"' + U.esc(LH.brand.dataUrl(v, s.brand.color)) + '\"><button type=\"button\" class=\"btn\" data-act=\"leagueLogo\">Change</button></div>' + help + '</div>';\n      case 'datetime': { const d = v ? new Date(v) : null, val = d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; return '<label class=\"field\">' + label + '<input class=\"input\" type=\"datetime-local\" name=\"' + f.key + '\" value=\"' + val + '\">' + help + '</label>'; }\n      case 'slots': return '<div class=\"field\">' + label + '<div class=\"tiles\">' + S.SLOTS.map(sl => '<label class=\"tile\"><small>' + U.esc(S.slotLabel(s, sl.key)) + '</small><input class=\"input\" type=\"number\" min=\"0\" max=\"10\" name=\"' + f.key + '.' + sl.key + '\" value=\"' + (v[sl.key] || 0) + '\"></label>').join('') + '</div>' + help + '</div>';\n      case 'limits': return '<div class=\"field\">' + label + '<div class=\"tiles\">' + S.POSITIONS.map(p => '<label class=\"tile\"><small>' + U.esc(S.posLabel(s, p)) + '</small><input class=\"input\" type=\"number\" min=\"0\" max=\"20\" name=\"' + f.key + '.' + p + '\" value=\"' + (v[p] || 0) + '\"></label>').join('') + '</div>' + help + '</div>';\n      case 'fees': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" value=\"' + U.esc((v || []).join(', ')) + '\" placeholder=\"50, 40, 30, 20, 10\"><small>Dollar amounts separated by commas, round 1 first. ' + U.esc(f.help || '') + '</small></label>';\n      case 'payouts': return '<div class=\"field\">' + label + '<label class=\"field\"><small>' + U.esc((s.league.champLabel || 'Championship') + ': percent for each place, separated by commas, 1st place first.') + '</small><input class=\"input\" name=\"' + f.key + '.champion\" value=\"' + U.esc((v.champion || []).join(', ')) + '\"></label><label class=\"field\"><small>Total Points: percent for each place, the same way.</small><input class=\"input\" name=\"' + f.key + '.points\" value=\"' + U.esc((v.points || []).join(', ')) + '\"></label>' + help + '</div>';\n      case 'scoring': return '<div class=\"field\">' + label + '<button type=\"button\" class=\"btn\" data-act=\"scoringEdit\">Edit Points for Each Stat</button>' + help + '</div>';\n      // one checkbox per category, each with a short note from the league's own scoring (\"not just every 25\")\n      case 'partial': return '<div class=\"field\">' + label + help + LH.scoring.PARTIAL.map(c => '<label class=\"check\"><input type=\"checkbox\" name=\"' + f.key + '.' + c.key + '\"' + (v && v[c.key] ? ' checked' : '') + '><span><b>' + U.esc(c.label) + '</b><br><span class=\"muted small\">' + U.esc(LH.scoring.partialNote(c.key, s.scoring.items)) + '</span></span></label>').join('') + '</div>';\n    }\n    return '';\n  };\n  APP.views.commishSection = (id) => {\n    const s = APP.settings(), sec = S.SECTIONS.filter(x => x.id === id)[0];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title(sec.title, sec.help) +\n      '<form data-form=\"settings\" class=\"card form\" data-sec=\"' + id + '\">' + sec.fields.filter(f => !f.advanced || st.showAdvanced).map(f => '<div data-when=\"' + U.esc(f.when || '') + '\"' + (S.visible(s, f) ? '' : ' class=\"hide\"') + '>' + input(f, U.deepGet(s, f.key), s) + '</div>').join('') +\n      (id === 'money' ? payEditor(s) : '') + '<button class=\"btn gold block\" type=\"submit\">Save</button></form>' +\n      (id === 'money' && s.money.enabled ? '<div class=\"card list says\" style=\"margin-top:12px\">' + link('payments', 'Payments', 'Who has paid, and record a payment') + '</div>' : '');\n  };\n  const link = (go, title, sub) => '<a class=\"item two\" href=\"' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '\"><div><div class=\"tn\">' + U.esc(title) + '</div><div class=\"t2\">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';\n  // ---- The league's payment options (kept on the Google side, away from what everyone loads), edited with the Money\n  // settings: a name (like Venmo), where to send it (a link, phone number, email, or address), and a note\n  const payRow = (o) => '<div class=\"po-ed\" data-id=\"' + U.esc(o.id || '') + '\"><div class=\"po-ed1\"><input class=\"input\" name=\"po_title\" maxlength=\"30\" placeholder=\"Name, like Venmo\" value=\"' + U.esc(o.title || '') + '\" aria-label=\"Name\">' +\n    '<button type=\"button\" class=\"btn sm\" data-act=\"payRowDel\">Remove</button></div><input class=\"input\" name=\"po_detail\" maxlength=\"200\" placeholder=\"Link, phone number, email, or address\" value=\"' + U.esc(o.detail || '') + '\" aria-label=\"Where to send it\">' +\n    '<input class=\"input\" name=\"po_note\" maxlength=\"200\" placeholder=\"Note (optional)\" value=\"' + U.esc(o.note || '') + '\" aria-label=\"Note\"></div>';\n  const payRowsHtml = (pi) => (pi.options.length ? pi.options : [{}]).map(payRow).join('');\n  const payEditor = (s) => {\n    const pi = APP.payInfo((x) => { const ed = document.getElementById('payEd'); if (!ed) return APP.render(); ed.innerHTML = payRowsHtml(x); ed.setAttribute('data-ready', '1'); });\n    const rows = pi ? payRowsHtml(pi) : '<div class=\"loading\"><span class=\"spin\"></span>Loading…</div>';\n    return '<div data-when=\"money.enabled=true&money.payOptions=true\"' + (s.money.enabled && s.money.payOptions ? '' : ' class=\"hide\"') + '><div class=\"field\"><span>Ways to pay the league</span><small>A name (like Venmo), where to send it, and a note. Managers pick from these for how they want to be paid, too.</small>' +\n      '<div id=\"payEd\"' + (pi ? ' data-ready=\"1\"' : '') + '>' + rows + '</div><div><button type=\"button\" class=\"btn sm\" data-act=\"payRowAdd\">Add Another</button></div></div></div>';\n  };\n  APP.actions.payRowAdd = () => { const ed = document.getElementById('payEd'); if (!ed || !ed.getAttribute('data-ready')) return; if (ed.querySelectorAll('.po-ed').length >= LH.money.MAX_OPTIONS) return APP.toast('Up to ' + LH.money.MAX_OPTIONS + ' payment options.'); ed.insertAdjacentHTML('beforeend', payRow({})); };\n  APP.actions.payRowDel = (el) => { const row = el.closest('.po-ed'), ed = document.getElementById('payEd'); if (ed.querySelectorAll('.po-ed').length > 1) row.remove(); else row.querySelectorAll('input').forEach(i => { i.value = ''; }); };\n  const payRows = () => [].map.call(document.querySelectorAll('#payEd .po-ed'), r => ({ id: r.getAttribute('data-id'), title: r.querySelector('[name=po_title]').value, detail: r.querySelector('[name=po_detail]').value, note: r.querySelector('[name=po_note]').value }));\n  const readForm = (f, secId) => {\n    const sec = S.SECTIONS.filter(x => x.id === secId)[0], s = APP.settings(), changes = {};\n    sec.fields.forEach(fl => {\n      const el = f.elements[fl.key];\n      if (fl.type === 'toggle') changes[fl.key] = !!(el && el.checked);\n      else if (fl.type === 'choice') { const c = f.querySelector('[name=\"' + fl.key + '\"]:checked') || el; if (c) changes[fl.key] = c.value; }\n      else if (fl.type === 'slots') { const o = {}; S.SLOTS.forEach(sl => { o[sl.key] = Number(f.elements[fl.key + '.' + sl.key].value) || 0; }); changes[fl.key] = o; }\n      else if (fl.type === 'limits') { const o = {}; S.POSITIONS.forEach(p => { o[p] = Number(f.elements[fl.key + '.' + p].value) || 0; }); changes[fl.key] = o; }\n      else if (fl.type === 'partial') { const o = {}; LH.scoring.PARTIAL.forEach(c => { const box = f.elements[fl.key + '.' + c.key]; o[c.key] = !!(box && box.checked); }); changes[fl.key] = o; }\n      else if (fl.type === 'fees') changes[fl.key] = String(el.value).split(/[,\\s]+/).filter(Boolean).map(Number);\n      else if (fl.type === 'payouts') changes[fl.key] = { champion: String(f.elements[fl.key + '.champion'].value).split(/[,\\s]+/).filter(Boolean).map(Number), points: String(f.elements[fl.key + '.points'].value).split(/[,\\s]+/).filter(Boolean).map(Number) };\n      else if (fl.type === 'datetime') changes[fl.key] = el.value ? new Date(el.value).getTime() : null;\n      else if (fl.type === 'image' || fl.type === 'scoring') return;\n      else if (el) changes[fl.key] = el.value;\n    });\n    return changes;\n  };\n  APP.forms.settings = (f) => {\n    const btn = f.querySelector('button[type=submit]'), ed = f.querySelector('#payEd[data-ready]'), shown = ed && !ed.closest('.hide');\n    // the payment options go to their own private place first (so a problem with them is said before anything saves)\n    const first = shown ? APP.api('payOptions', { options: payRows() }).then(r => { const pi = st.payInfo; if (pi) pi.options = r.options; }).catch(e => { APP.toast(e.message); throw e; }) : Promise.resolve();\n    return first.then(() => APP.run(btn, 'settings', { changes: readForm(f, f.getAttribute('data-sec')) }, 'Saved.')).catch(() => {});\n  };\n  // Show or hide fields as choices change (\"Hours to vote\" only when votes are on)\n  document.addEventListener('change', (e) => {\n    const f = e.target.closest('form[data-form=\"settings\"]'); if (!f) return;\n    const changes = readForm(f, f.getAttribute('data-sec')), s = U.clone(APP.settings());\n    Object.keys(changes).forEach(k => U.deepSet(s, k, changes[k]));\n    f.querySelectorAll('[data-when]').forEach(div => { const w = div.getAttribute('data-when'); div.classList.toggle('hide', !!w && !S.visible(s, { when: w })); });\n  });\n  APP.actions.pickColor = (el) => { const inp = document.querySelector('input[name=\"' + el.getAttribute('data-k') + '\"]'); if (inp) inp.value = el.getAttribute('data-c'); };\n  APP.actions.leagueLogo = () => APP.logoPicker(APP.settings().brand.logo, APP.settings().league.name, (logo) => APP.run(null, 'settings', { changes: { 'brand.logo': logo } }, 'Logo saved. It shows in the app, on the browser tab, and on the home screen.'));\n  APP.actions.scoringEdit = () => {\n    const s = APP.settings(), items = s.scoring.items, groups = U.groupBy(Object.keys(LH.scoring.STATS).map(k => ({ id: k, label: LH.scoring.STATS[k][0], group: LH.scoring.STATS[k][1] })), 'group');\n    APP.dialog('Points for Each Stat', '<p class=\"muted\">Leave a stat at 0 to ignore it. Negative numbers take points away.</p><form id=\"scF\">' + LH.scoring.GROUPS.filter(g => groups[g]).map(g => '<h3>' + g + '</h3>' + groups[g].map(x =>\n      '<label style=\"display:flex;gap:10px;align-items:center;margin:6px 0\"><span style=\"flex:1\">' + U.esc(x.label) + '</span><input class=\"input\" style=\"width:110px;min-height:42px\" type=\"number\" step=\"0.01\" name=\"' + x.id + '\" value=\"' + (items[x.id] || 0) + '\"></label>').join('')).join('') +\n      '<button class=\"btn gold block\" type=\"submit\">Save Scoring</button></form>', { noFocus: true });\n    document.getElementById('scF').onsubmit = (e) => { e.preventDefault(); const o = {}; [].forEach.call(e.target.elements, el => { if (el.name && Number(el.value)) o[el.name] = Number(el.value); }); APP.closeDialog(); APP.run(null, 'settings', { changes: { 'scoring.items': o } }, 'Scoring saved. New scores use it from now on.'); };\n  };\n\n  // ---- Share the app: the full link (with the league's Google address in it), a short TinyURL, and how to install\n  APP.views.c_share = () => {\n    const s = APP.settings(), full = APP.homeUrl(), short = s.data.shortUrl || '';\n    const box = (url, label) => '<div class=\"card form\"><h3 style=\"margin:0 0 8px\">' + label + '</h3><input class=\"input\" readonly value=\"' + U.esc(url) + '\" onclick=\"this.select()\"><div class=\"btns\"><button class=\"btn sm\" data-act=\"cCopy\" data-v=\"' + U.esc(url) + '\">Copy</button></div></div>';\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Share the App') + '<p class=\"sub intro\">' + (s.league.public !== false ? 'Anyone with the link can see scores, standings, and the league’s pages without signing in. Managers sign in to see their team and make moves, so send each manager their invite link from Managers.' : 'Everyone has to sign in to see the league (the public page is off in League Settings, League). Send each manager their invite link from Managers.') + '</p>' +\n      box(full, 'Your League’s Link') + (short ? box(short, 'Short Link') : '') +\n      '<form data-form=\"cShort\" class=\"card form\"><h3 style=\"margin:0 0 4px\">' + (short ? 'Make a Different Short Link' : 'Make a Short Link') + '</h3><p class=\"muted small\" style=\"margin:0 0 8px\">Uses TinyURL, which is free and needs no account. Pick a name, or leave it blank for random letters.</p><label class=\"field\"><span>tinyurl.com/</span><input class=\"input\" name=\"alias\" placeholder=\"ourleague\" autocapitalize=\"none\" maxlength=\"30\"></label><button class=\"btn gold\" type=\"submit\">Make the Short Link</button></form>' +\n      '<p><a class=\"link\" href=\"#install\">How to Put the App on a Phone</a></p>';\n  };\n  APP.actions.cCopy = (el) => { const v = el.getAttribute('data-v'); (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Press and hold the link to copy it.')); };\n  APP.forms.cShort = (f) => APP.run(f.querySelector('button'), 'shortLink', { alias: f.alias.value }, false).then(r => { APP.toast('Short link made: ' + r.url); return APP.refresh(true); }).catch(() => {});\n\n  // ---- Teams and divisions\n  APP.views.c_teams = () => {\n    const b = APP.state.boot, divs = b.divisions || [];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Teams & Divisions', 'Tap a logo to change it') + '<form data-form=\"teams\">' +\n      '<div class=\"card list te-list' + (divs.length ? ' has-div' : '') + '\"><div class=\"te te-h\"><span>Logo</span><span>Name</span><span>Short</span>' + (divs.length ? '<span>Division</span>' : '') + '</div>' +\n      b.teams.map(t => '<div class=\"te\"><button type=\"button\" class=\"te-logo\" data-act=\"cTeamLogo\" data-id=\"' + t.id + '\" aria-label=\"Change the logo for ' + U.esc(t.name) + '\">' + APP.logo(t.id, 'md') + '</button>' +\n        '<input class=\"input\" name=\"name_' + t.id + '\" value=\"' + U.esc(t.name) + '\" maxlength=\"40\" aria-label=\"Team name\">' +\n        '<input class=\"input\" name=\"abbrev_' + t.id + '\" value=\"' + U.esc(t.abbrev) + '\" maxlength=\"4\" aria-label=\"Short name, up to 4 letters\">' +\n        (divs.length ? '<select class=\"input\" name=\"div_' + t.id + '\" aria-label=\"Division\"><option value=\"\">None</option>' + divs.map(d => '<option value=\"' + d.id + '\"' + (t.division === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>').join('') + '</select>' : '') + '</div>').join('') + '</div>' +\n      APP.section('Divisions') + '<div class=\"card form\"><label class=\"field\" style=\"margin:0\"><span>Division names, separated by commas</span><input class=\"input\" name=\"divs\" value=\"' + U.esc(divs.map(d => d.name).join(', ')) + '\"><small>Leave it blank for no divisions.</small></label></div>' +\n      '<button class=\"btn gold block\" type=\"submit\" style=\"margin-top:12px\">Save</button></form>';\n  };\n  APP.forms.teams = (f) => {\n    const b = APP.state.boot, names = String(f.divs.value).split(',').map(x => x.trim()).filter(Boolean);\n    // a division keeps its id (and its teams) by its name, whatever the capitals or spaces at the ends; the Google side\n    // works out the rest (a renamed division keeps its place, a new one gets a new id)\n    const norm = (x) => String(x || '').trim().toLowerCase();\n    const divs = names.map(n => { const old = (b.divisions || []).filter(d => norm(d.name) === norm(n))[0]; return old ? { id: old.id, name: n } : { name: n }; });\n    const teams = b.teams.map(t => ({ id: t.id, name: f['name_' + t.id].value, abbrev: f['abbrev_' + t.id].value, division: f['div_' + t.id] ? f['div_' + t.id].value : t.division }));\n    APP.run(f.querySelector('button[type=submit]'), 'teams', { divisions: divs, teams }, 'Saved.');\n  };\n  APP.actions.cTeamLogo = (el) => { const id = el.getAttribute('data-id'); APP.logoPicker(APP.team(id).logo, APP.team(id).name, (logo) => APP.run(null, 'teams', { teams: [{ id, logo }] }, 'Logo saved.'), id); };\n\n  // ---- Managers\n  APP.views.c_managers = () => {\n    if (!st.users) { APP.api('users').then(r => { st.users = r; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers') + '<div class=\"loading\"><span class=\"spin\"></span>Loading managers…</div>'; }\n    const b = APP.state.boot, users = st.users.users;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers', 'Send each manager an invite link, or make a login for them') + '<div class=\"card list cmg-list\">' +\n      b.teams.map(t => { const us = users.filter(u => u.teams.indexOf(t.id) > -1);\n        return '<div class=\"cmg\"><div class=\"cmg-t\">' + APP.logo(t.id, 'sm') + '<b class=\"tn\">' + U.esc(t.name) + '</b><span class=\"cmg-b\"><button class=\"btn sm\" data-act=\"cInvite\" data-team=\"' + t.id + '\">Invite Link</button><button class=\"btn sm\" data-act=\"cAddUser\" data-team=\"' + t.id + '\">Make a Login</button></span></div>' +\n          (us.length ? us.map(u => '<div class=\"cmg-u\"><span class=\"tn\">' + U.esc(u.name) + ' <span class=\"muted\">(' + U.esc(u.username) + (u.role === 'commish' ? ', commissioner' : '') + ')</span></span><span class=\"cmg-b\"><button class=\"btn sm\" data-act=\"cTemp\" data-id=\"' + u.id + '\">Temporary Password</button>' + (u.role !== 'commish' ? '<button class=\"btn sm\" data-act=\"cRemove\" data-id=\"' + u.id + '\">Remove</button>' : '') + '</span></div>').join('') : '<div class=\"cmg-u muted\">No manager yet</div>') + '</div>'; }).join('') + '</div>';\n  };\n  APP.actions.cInvite = (el) => APP.api('invite', { team: el.getAttribute('data-team') }).then(r => {\n    const home = APP.homeUrl(), link = home + (home.indexOf('?') > -1 ? '&' : '?') + 'join=' + r.code;\n    APP.dialog('Invite Link', '<p>Send this to the manager of <b>' + U.esc(APP.team(el.getAttribute('data-team')).name) + '</b>. It works once, for 60 days.</p><input class=\"input\" readonly value=\"' + U.esc(link) + '\" onclick=\"this.select()\"><div class=\"btns\"><button class=\"btn gold\" id=\"cpy\">Copy the Link</button></div>');\n    document.getElementById('cpy').onclick = () => { navigator.clipboard.writeText(link).then(() => APP.toast('Copied.')); };\n  }).catch(e => APP.toast(e.message));\n  APP.actions.cAddUser = (el) => {\n    const team = el.getAttribute('data-team');\n    APP.dialog('Make a Login', '<form id=\"auF\"><p class=\"muted\">For ' + U.esc(APP.team(team).name) + '. You’ll get a temporary password to give them, and they pick their own when they first sign in.</p><label class=\"field\"><span>Their name</span><input class=\"input\" name=\"name\" required></label><label class=\"field\"><span>Username</span><input class=\"input\" name=\"username\" required minlength=\"3\" autocapitalize=\"none\"></label><label class=\"field\"><span>Email (optional)</span><input class=\"input\" name=\"email\" type=\"email\"></label><button class=\"btn gold block\" type=\"submit\">Make the Login</button></form>');\n    document.getElementById('auF').onsubmit = (e) => { e.preventDefault(); const d = APP.formData(e.target); d.team = team; APP.api('addUser', d).then(r => { st.users = null; APP.dialog('Login Made', '<p>Username: <b>' + U.esc(d.username) + '</b><br>Temporary password: <b style=\"font-size:1.3rem;user-select:all\">' + U.esc(r.password) + '</b></p><p class=\"muted\">Give these to ' + U.esc(d.name) + '. They’ll pick their own password when they sign in.</p>'); APP.render(); }).catch(er => APP.toast(er.message)); };\n  };\n  APP.actions.cTemp = (el) => APP.confirm('Give a Temporary Password?', 'Their current password stops working, and they’ll pick a new one when they sign in.', 'Yes').then(y => { if (y) APP.api('tempPassword', { uid: el.getAttribute('data-id') }).then(r => APP.dialog('Temporary Password', '<p>Give them this: <b style=\"font-size:1.4rem;user-select:all\">' + U.esc(r.password) + '</b></p>')).catch(e => APP.toast(e.message)); });\n  APP.actions.cRemove = (el) => APP.confirm('Remove This Manager?', 'They’ll be signed out and can’t sign in again. Their team stays.', 'Remove', true).then(y => { if (y) APP.api('userSet', { uid: el.getAttribute('data-id'), remove: true }).then(() => { st.users = null; APP.render(); }).catch(e => APP.toast(e.message)); });\n\n  // ---- Fix a roster or lineup\n  APP.views.c_moves = () => {\n    const b = APP.state.boot, team = st.cteam || b.teams[0].id, roster = b.rosters[team] || [];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Fix a Roster or Lineup') + '<p class=\"sub intro\">These skip waivers, limits, and locks. Every change shows in Activity.</p>' +\n      '<label class=\"field\"><span>Team</span><select class=\"input\" data-change=\"cTeam\">' + b.teams.map(t => '<option value=\"' + t.id + '\"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>' +\n      APP.section('Roster') + '<div class=\"rows\">' + roster.map(e => { const p = APP.player(e.id); return '<div class=\"row\"><span class=\"slot\">' + U.esc(APP.slot(e.slot)) + '</span><div class=\"grow\"><div class=\"name\">' + U.esc(p.n) + '</div><div class=\"sub\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</div></div><select class=\"input\" style=\"width:auto;min-height:40px\" data-change=\"cSlot\" data-id=\"' + e.id + '\">' +\n        S.SLOTS.filter(sl => sl.bench || sl.ir || (APP.settings().roster.slots[sl.key] && LH.lineup.fits(p.pos, sl.key))).map(sl => '<option value=\"' + sl.key + '\"' + (sl.key === e.slot ? ' selected' : '') + '>' + U.esc(APP.slot(sl.key)) + '</option>').join('') + '</select><button class=\"btn sm\" data-act=\"cDrop\" data-id=\"' + e.id + '\">Drop</button></div>'; }).join('') + '</div>' +\n      '<form data-form=\"cAdd\" class=\"card form\"><label class=\"field\"><span>Add a player (type a name, then pick)</span><input class=\"input\" name=\"q\" placeholder=\"Player name\"></label><button class=\"btn\" type=\"submit\">Find</button></form>' +\n      APP.section('Undo a Move') + '<div class=\"rows\">' + (b.tx || []).filter(t => (t.type === 'add' || t.type === 'claim') && !t.undone).slice(0, 15).map(t => '<div class=\"row\"><div class=\"grow\"><div class=\"name\">' + U.esc(APP.team(t.team).name) + '</div><div class=\"sub\">Added ' + U.esc(t.adds.map(id => APP.player(id).n).join(', ')) + (t.drops.length ? ', dropped ' + U.esc(t.drops.map(id => APP.player(id).n).join(', ')) : '') + '</div></div><button class=\"btn sm\" data-act=\"cUndo\" data-id=\"' + t.id + '\">Undo</button></div>').join('') + '</div>';\n  };\n  APP.actions.cTeam = (el) => { st.cteam = el.value; APP.render(); };\n  APP.actions.cSlot = (el) => { const b = APP.state.boot, team = st.cteam || b.teams[0].id; const roster = b.rosters[team].map(e => ({ id: e.id, slot: Number(e.id) === Number(el.getAttribute('data-id')) ? el.value : e.slot })); APP.run(null, 'commishLineup', { team, roster, note: 'Commissioner changed the lineup' }, 'Lineup changed.'); };\n  APP.actions.cDrop = (el) => { const team = st.cteam || APP.state.boot.teams[0].id, id = Number(el.getAttribute('data-id')); APP.confirm('Drop ' + APP.player(id).n + '?', 'They’ll be a free agent right away.', 'Drop', true).then(y => { if (y) APP.run(null, 'commishMove', { team, adds: [], drops: [id] }, 'Dropped.'); }); };\n  APP.forms.cAdd = (f) => APP.api('players', { q: f.q.value, show: 'all', limit: 10 }).then(r => {\n    const team = st.cteam || APP.state.boot.teams[0].id;\n    APP.dialog('Add to ' + APP.team(team).name, '<div class=\"rows\">' + r.players.map(p => '<div class=\"row tap\" data-act=\"cAddOne\" data-id=\"' + p.id + '\"><div class=\"grow\"><div class=\"name\">' + U.esc(p.n) + '</div><div class=\"sub\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.status !== 'free' && p.status !== 'waivers' ? ', on ' + APP.team(p.status).name : '')) + '</div></div></div>').join('') + '</div>');\n  }).catch(e => APP.toast(e.message));\n  APP.actions.cAddOne = (el) => { APP.closeDialog(); APP.run(null, 'commishMove', { team: st.cteam || APP.state.boot.teams[0].id, adds: [Number(el.getAttribute('data-id'))], drops: [] }, 'Added.'); };\n  APP.actions.cUndo = (el) => APP.run(el, 'undo', { id: el.getAttribute('data-id') }, 'Undone.');\n\n  APP.views.c_process = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Waivers & Trades') + '<div class=\"card form\"><p>Waivers run by themselves every day at ' + ((APP.settings().waivers.hour % 12) || 12) + (APP.settings().waivers.hour < 12 ? ' AM' : ' PM') + ' Eastern. You can run them now.</p><button class=\"btn gold\" data-act=\"cWaivers\">Process Waiver Claims Now</button></div>' +\n    '<p>Trades waiting for you are on the <a href=\"#trades\">Trades</a> page.</p>';\n  APP.actions.cWaivers = (el) => APP.run(el, 'waiversNow', {}, false).then(r => APP.toast(r.results ? U.plural(r.results, 'claim') + ' processed.' : 'No claims were due.')).catch(() => {});\n\n  APP.views.c_games = () => {\n    const b = APP.state.boot;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Schedule & Scores') + '<div class=\"card form\"><p>Make a new regular season schedule from the settings in Schedule & Playoffs. This replaces the current one.</p><button class=\"btn\" data-act=\"cSched\">Make a New Schedule</button></div>' +\n      '<div class=\"card form\"><p>Re-score a finished week, for example after ESPN corrects a stat.</p><form data-form=\"cRescore\" style=\"display:flex;gap:10px\"><input class=\"input\" name=\"week\" type=\"number\" min=\"1\" max=\"18\" value=\"' + Math.max(1, (b.week.current || 2) - 1) + '\" style=\"width:100px\"><button class=\"btn\" type=\"submit\">Re-Score</button></form></div>';\n  };\n  APP.actions.cSched = (el) => APP.confirm('Make a New Schedule?', 'This replaces the whole regular season schedule.', 'Make It', true).then(y => { if (y) APP.run(el, 'schedule', { make: true }, 'New schedule made.'); });\n  APP.forms.cRescore = (f) => APP.run(f.querySelector('button'), 'rescore', { week: Number(f.week.value) }, 'Week re-scored.');\n\n  // ---- Payments: who has paid, and recording one. The form starts at what the team owes (or is owed, paid out to\n  // them), with how it was paid when the league has payment options (a payout starts at the way they want to be paid)\n  const payFor = (team) => {\n    const m = APP.state.boot.money, r = m && m.teams.filter(x => x.team === team)[0], bal = r ? r.balance : 0, pi = st.payInfo, pref = pi && (pi.prefs || {})[team];\n    return { dir: bal > 0 ? 'out' : 'in', amount: bal ? Math.abs(bal) : '', owe: bal < 0 ? 'Owes ' + APP.money(-bal) : bal > 0 ? 'Is owed ' + APP.money(bal) : 'All square', pref: pref ? pref.title : '' };\n  };\n  const shortDay = (ms) => { const p = U.et(ms); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1] + ' ' + p.d; };\n  APP.views.c_payments = () => {\n    const b = APP.state.boot, m = b.money, s = APP.settings();\n    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Payments', 'Who has paid, and record a payment');\n    const links = '<div class=\"card list says\" style=\"margin-top:12px\">' + link('money', 'Money Settings', 'Fees, prizes, and payment options') + link('#money', 'Money Page', 'What everyone owes and has won') + '</div>';\n    if (!m) return head + '<div class=\"card empty\"><p class=\"sub\">Turn on Track money in Money Settings first.</p></div>' + links;\n    const pi = APP.payInfo(), opts = s.money.payOptions && pi ? pi.options : [];\n    const team = st.payTeam && m.teams.some(r => r.team === st.payTeam) ? st.payTeam : (m.teams.filter(r => r.balance < 0)[0] || m.teams[0] || {}).team, d = payFor(team);\n    const method = d.dir === 'out' ? d.pref : (opts.length === 1 ? opts[0].title : '');\n    const form = '<form data-form=\"cPay\" id=\"payF\" class=\"card form\"><h3 class=\"ftitle\">Record a Payment</h3>' +\n      '<label class=\"field\"><span>Team</span><select class=\"input\" name=\"team\">' + b.teams.map(t => '<option value=\"' + t.id + '\"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>' +\n      '<div class=\"field\"><span>Which way</span>' + [['in', 'They paid the league'], ['out', 'The league paid them']].map(x => '<label class=\"choice\"><input type=\"radio\" name=\"dir\" value=\"' + x[0] + '\"' + (d.dir === x[0] ? ' checked' : '') + '>' + x[1] + '</label>').join('') + '</div>' +\n      '<label class=\"field\"><span>Amount</span><input class=\"input\" name=\"amount\" type=\"number\" inputmode=\"decimal\" step=\"0.01\" min=\"0\" required value=\"' + d.amount + '\"><small id=\"payOwe\">' + U.esc(d.owe) + '</small></label>' +\n      (opts.length ? '<label class=\"field\"><span>How it was paid</span><select class=\"input\" name=\"method\"><option value=\"\">Choose one</option>' + opts.map(o => o.title).concat(['Other']).map(t => '<option' + (t === method ? ' selected' : '') + '>' + U.esc(t) + '</option>').join('') + '</select></label>' : '') +\n      '<label class=\"field\"><span>Note (optional)</span><input class=\"input\" name=\"note\" maxlength=\"100\"></label><button class=\"btn gold block\" type=\"submit\">Record It</button></form>';\n    // who has paid: each team's dues, what's come in (and gone out), and where it stands; tap one to record for it\n    const paid = {}; ((pi && pi.payments) || []).forEach(p => { const x = paid[p.team] = paid[p.team] || { in: 0, out: 0 }; if (p.amount > 0) x.in += p.amount; else x.out -= p.amount; });\n    const who = APP.section('Who Has Paid', 'Tap a team to record a payment for it') + '<div class=\"card list\">' + m.teams.map(r => {\n      const t = APP.team(r.team), cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', x = paid[r.team];\n      const line = 'Dues ' + APP.money(r.owes) + ', paid ' + APP.money(x ? x.in : Math.max(0, r.paid)) + (x && x.out ? ', paid out ' + APP.money(x.out) : '');\n      return '<button type=\"button\" class=\"item two pay-who\" data-act=\"payPick\" data-team=\"' + U.esc(r.team) + '\"><div class=\"tw\">' + APP.logo(r.team, 'sm') + '<div><div class=\"tn\">' + U.esc(t.name) + '</div><div class=\"t2\">' + U.esc(line) + '</div></div></div>' +\n        '<div class=\"bal ' + cls + '\"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div></button>';\n    }).join('') + '</div>';\n    // every payment recorded this season, newest first (a mistake can be removed)\n    const list = ((pi && pi.payments) || []).slice().sort((x, y) => y.at - x.at);\n    const hist = !pi ? '<div class=\"loading\"><span class=\"spin\"></span>Loading payments…</div>' : list.length ? APP.section('Payments So Far') + '<div class=\"card list\">' + list.map(p =>\n      '<div class=\"item two pay-h\"><div><div class=\"tn\">' + U.esc(APP.team(p.team).name) + '</div><div class=\"t2\">' + U.esc(APP.joinLine([shortDay(p.at), p.method, p.note])) + '</div></div>' +\n      '<div class=\"pay-amt\"><b class=\"' + (p.amount < 0 ? 'neg' : '') + '\">' + (p.amount < 0 ? 'Paid out ' + APP.money(-p.amount) : APP.money(p.amount)) + '</b><button type=\"button\" class=\"btn sm\" data-act=\"payDel\" data-team=\"' + U.esc(p.team) + '\" data-at=\"' + p.at + '\">Remove</button></div></div>').join('') + '</div>' : '';\n    // what whole-dollar prizes kept back (only here: managers just see whole dollars)\n    const left = m.leftover ? '<p class=\"sub\" style=\"margin-top:12px\">Left over from rounding prizes to whole dollars: <b>' + APP.money(m.leftover) + '</b> (' + (m.rounding === 'carry' ? 'goes into next season’s pot' : 'stays with you') + ').' + (m.carryIn ? ' Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.' : '') + '</p>' : m.carryIn ? '<p class=\"sub\" style=\"margin-top:12px\">Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.</p>' : '';\n    return head + form + who + left + hist + links;\n  };\n  const fillPay = (f, all) => {\n    const d = payFor(f.team.value), dir = all ? d.dir : (f.querySelector('[name=dir]:checked') || {}).value;\n    if (all) { f.querySelector('[name=dir][value=\"' + d.dir + '\"]').checked = true; f.amount.value = d.amount; }\n    const owe = document.getElementById('payOwe'); if (owe) owe.textContent = d.owe;\n    if (f.method) { const opts = [].map.call(f.method.options, o => o.value); f.method.value = dir === 'out' && opts.indexOf(d.pref) > -1 ? d.pref : (opts.length === 3 && dir === 'in' ? opts[1] : ''); }\n  };\n  document.addEventListener('change', (e) => { const f = e.target.closest && e.target.closest('#payF'); if (!f) return; if (e.target.name === 'team') { st.payTeam = e.target.value; fillPay(f, true); } if (e.target.name === 'dir') fillPay(f, false); });\n  APP.actions.payPick = (el) => { const f = document.getElementById('payF'); if (!f) return; f.team.value = el.getAttribute('data-team'); st.payTeam = f.team.value; fillPay(f, true); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };\n  APP.forms.cPay = (f) => {\n    const d = APP.formData(f), amt = Math.abs(Number(d.amount) || 0);\n    if (!amt) return APP.toast('Type the amount.');\n    st.payTeam = d.team;\n    return APP.run(f.querySelector('button[type=submit]'), 'payment', { team: d.team, amount: d.dir === 'out' ? -amt : amt, method: d.method || '', note: d.note || '' }, 'Recorded.')\n      .then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});\n  };\n  APP.actions.payDel = (el) => APP.confirm('Remove This Payment?', 'It comes off ' + APP.team(el.getAttribute('data-team')).name + '’s balance.', 'Remove', true).then(yes => {\n    if (yes) APP.run(null, 'paymentRemove', { team: el.getAttribute('data-team'), at: Number(el.getAttribute('data-at')) }, 'Removed.').then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});\n  });\n  APP.views.c_announce = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Message Everyone') + '<form data-form=\"cAnn\" class=\"card form\"><label class=\"field\"><span>Message</span><textarea class=\"input\" name=\"text\" required maxlength=\"1000\"></textarea><small>Goes by email or phone notification, whichever each person turned on.</small></label><button class=\"btn gold block\" type=\"submit\">Send</button></form>';\n  APP.forms.cAnn = (f) => APP.run(f.querySelector('button'), 'announce', { text: f.text.value }, 'Sent.').then(() => f.reset()).catch(() => {});\n\n  // ---- ESPN: import a league, and the trial-run mirror\n  APP.views.c_espn = () => {\n    const s = APP.settings();\n    if (!st.mlog) { APP.api('mirror', {}).then(r => { st.mlog = r.log; APP.render(); }).catch(() => { st.mlog = []; }); }\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('ESPN') + '<p class=\"sub intro\">Bring in a league from ESPN: its settings, exact scoring, teams, schedule, rosters, results so far, the draft and keepers, and its past seasons for League History.</p>' +\n      '<form data-form=\"cEspn\" class=\"card form\"><label class=\"field\"><span>ESPN league number</span><input class=\"input\" name=\"leagueId\" inputmode=\"numeric\" value=\"' + U.esc(s.data.espnLeagueId) + '\"><small>In your ESPN league’s web address, the number after <b>leagueId=</b>.</small></label>' +\n      '<details><summary style=\"cursor:pointer;font-weight:750;margin:6px 0 12px\">For a Private League: Your ESPN Cookies</summary><p class=\"muted small\">On a computer, sign in to ESPN Fantasy in Chrome. Open the developer tools (View, then Developer, then Developer Tools), then click Application, Cookies, and fantasy.espn.com. Copy <b>espn_s2</b> and <b>SWID</b>, including the curly brackets. They’re kept private in the league’s Google account and never shown on the site.</p>' +\n      '<label class=\"field\"><span>espn_s2</span><input class=\"input\" name=\"s2\" autocomplete=\"off\"></label><label class=\"field\"><span>SWID</span><input class=\"input\" name=\"swid\" autocomplete=\"off\"></label></details>' +\n      '<button class=\"btn\" type=\"submit\">Save</button></form>' +\n      '<div class=\"card form\"><p>Importing replaces this app’s settings, teams, schedule, and rosters with the ESPN league’s, and adds its past seasons to League History.</p><button class=\"btn gold\" data-act=\"cImport\">Import from ESPN</button></div>' +\n      (APP.onEspn() ? APP.section('Copying ESPN') + '<div class=\"card form\"><p>Your league plays on ESPN, so this app copies it by itself: every 10 minutes from 3 hours before each kickoff until the game ends, and every hour otherwise.</p><button class=\"btn\" data-act=\"cMirrorNow\">Copy Now</button></div>' :\n      !((window.LH_CONFIG || {}).product || {}).espnTrial ? '' : APP.section('Trial Run') + '<div class=\"card form\"><label class=\"check\"><input type=\"checkbox\" data-change=\"cMirror\"' + (s.data.mirror ? ' checked' : '') + '><span><b>Copy the ESPN league as it happens</b><br><span class=\"muted small\">Every 10 minutes from 3 hours before each kickoff until the game ends, and hourly otherwise. Roster moves and lineups are copied in, anything this app would have done differently is noted, and final scores are compared with ESPN’s.</span></span></label><button class=\"btn\" data-act=\"cMirrorNow\">Copy Now</button></div>') +\n      (st.mlog && st.mlog.length ? '<div class=\"rows\">' + st.mlog.slice(0, 80).map(l => '<div class=\"row\"><div class=\"grow\"><div class=\"name' + (/diff|blocked|differs/.test(l.kind) ? ' down' : '') + '\">' + U.esc(APP.team(l.team).name) + '</div><div class=\"sub\" style=\"white-space:normal\">' + U.esc(l.text) + '</div></div><span class=\"muted small\">' + U.esc(U.when(l.at)) + '</span></div>').join('') + '</div>' : '');\n  };\n  APP.forms.cEspn = (f) => { const d = APP.formData(f); const body = { leagueId: d.leagueId }; if (d.s2) body.s2 = d.s2; if (d.swid) body.swid = d.swid; APP.run(f.querySelector('button'), 'espn', body, 'Saved.'); };\n  APP.actions.cImport = (el) => APP.confirm('Import from ESPN?', 'This replaces the settings, teams, schedule, and rosters here with the ESPN league’s, and adds its past seasons to League History.', 'Import').then(y => { if (y) APP.run(el, 'espnImport', {}, false).then(r => APP.toast('Imported ' + APP.and(r.done) + '.')).catch(() => {}); });\n  APP.actions.cMirror = (el) => APP.run(null, 'mirror', { on: el.checked }, el.checked ? 'The trial run is on.' : 'The trial run is off.');\n  APP.actions.cMirrorNow = (el) => APP.run(el, 'mirror', { run: true }, false).then(r => { st.mlog = r.log; APP.render(); }).catch(() => {});\n\n  APP.views.c_season = () => {\n    const b = APP.state.boot, s = APP.settings(), over = b.week.current == null && Object.keys(b.results || {}).length > 0;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Start the ' + (s.league.season + 1) + ' Season', 'Do this once, after the ' + s.league.season + ' season ends and before the draft') +\n      '<div class=\"card form\"><ol class=\"cm-steps\"><li>The ' + s.league.season + ' season is saved. League History gets its champion and points winners, and everything is kept in the spreadsheet.</li>' +\n      '<li>Rosters empty out. Keepers that teams picked come back when you set up the draft.</li><li>The waiver order, trades, and moves start over, and a new schedule is made.</li>' +\n      '<li>The draft order comes from the ' + s.league.season + ' season (' + ({ reverseTotal: 'reverse of total points', reverseStandings: 'reverse of the standings', random: 'random', manual: 'set by you' }[s.draft.order] || s.draft.order) + ').</li></ol>' +\n      (over ? '' : '<p class=\"err\" style=\"margin-top:12px\">The ' + s.league.season + ' season isn’t over yet.</p>') +\n      '<div class=\"btns\"><button class=\"btn gold\" data-act=\"cNewSeason\"' + (over ? '' : ' disabled') + '>Start the ' + (s.league.season + 1) + ' Season</button></div></div>';\n  };\n  APP.actions.cNewSeason = (el) => {\n    const s = APP.settings();\n    APP.confirm('Start the ' + (s.league.season + 1) + ' Season?', 'Rosters empty out and a new season begins. The ' + s.league.season + ' season is saved first. This can’t be undone from the app.', 'Start It', true)\n      .then(yes => { if (yes) APP.run(el, 'newSeason', {}).then(() => APP.go('#draft')).catch(() => {}); });\n  };\n  // ---- Backup Mode: run the league from the spreadsheet's tabs if the app, Google's script, or ESPN has a problem\n  APP.views.c_backup = () => {\n    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Backup Mode', 'If something breaks, run the league from your Google Sheet');\n    if (APP.onEspn()) return head + '<div class=\"card form\"><p>Your league plays on ESPN, so it doesn’t need Backup Mode: ESPN keeps running it.</p></div>';\n    if (!st.backup) { if (!st.backupAsk) { st.backupAsk = 1; APP.api('backupInfo').then(r => { st.backup = r.backup; APP.render(); }).catch(e => { st.backupAsk = 0; APP.toast(e.message); }); } return head + '<div class=\"loading\"><span class=\"spin\"></span>Loading…</div>'; }\n    const x = st.backup, s = APP.settings(), cur = APP.state.boot.week.current || '', first = s.schedule.startWeek, last = LH.settings.lastWeek(s);\n    const about = '<div class=\"card form bk-about\"><p>If the app, Google’s script, or ESPN ever has a problem, turn on Backup Mode and run the league from the tabs in your league’s spreadsheet: type in each team’s points, and move players by editing rows. What you enter there counts, and it stays after you turn Backup Mode off.</p>' +\n      '<p class=\"muted small\">The same switches are on the spreadsheet’s Backup Mode tab, so they work even when this app doesn’t.</p>' + (x.sheet ? '<div class=\"btns\"><a class=\"btn\" href=\"' + U.esc(x.sheet) + '\" target=\"_blank\" rel=\"noopener\">Open the Spreadsheet</a></div>' : '') + '</div>';\n    const sw = '<div class=\"card form\"><div class=\"bk-state\"><span class=\"bk-dot' + (x.on ? ' on' : '') + '\"></span><b>' + (x.on ? 'Backup Mode is on' : 'Backup Mode is off') + '</b></div>' +\n      '<p class=\"muted small\">' + (x.on ? 'Managers can’t make moves, and the app’s own changes (waivers, trades, and automatic lineups) are paused. Changes in the spreadsheet are saved every 10 minutes.' : 'The app keeps the spreadsheet’s tabs up to date, so they’re ready if you ever need them.') + '</p>' +\n      '<div class=\"btns\">' + (x.on ? '<button class=\"btn\" data-act=\"bkSave\">Save the Spreadsheet Now</button><button class=\"btn\" data-act=\"bkOn\" data-v=\"0\">Turn Off Backup Mode</button>' : '<button class=\"btn gold\" data-act=\"bkOn\" data-v=\"1\">Turn On Backup Mode</button>') + '</div></div>';\n    const opts = '<form class=\"card form\" data-form=\"bkOpts\">' +\n      '<label class=\"check\"><input type=\"checkbox\" name=\"app\"' + (x.app ? ' checked' : '') + '><span><b>Keep the app running</b><br><span class=\"muted small\">While Backup Mode is on, everyone can still use the app, and it shows what you enter in the spreadsheet. Off: managers see a note (with the public sheet link, when it’s on) instead.</span></span></label>' +\n      '<label class=\"check\"><input type=\"checkbox\" name=\"pub\"' + (x.pub ? ' checked' : '') + '><span><b>Public sheet</b><br><span class=\"muted small\">The Public View tab shows standings, scores, and rosters, nothing private.</span></span></label>' +\n      '<label class=\"field\"><span>Public sheet link</span><input class=\"input\" name=\"link\" value=\"' + U.esc(x.link || '') + '\" placeholder=\"https://docs.google.com/spreadsheets/d/e/…/pubhtml\"><small>To make it: in the spreadsheet, click File, then Share, then Publish to web. Pick Public View, click Publish, and paste the link here.</small></label>' +\n      '<button class=\"btn gold block\" type=\"submit\">Save</button></form>';\n    const weeks = []; for (let w = first; w <= last; w++) weeks.push(w);\n    const fill = x.on ? '<form class=\"card form\" id=\"bkFill\"><h3 class=\"ftitle\">Fill In a Week’s Points</h3><p class=\"muted small\" style=\"margin-top:0\">From each team’s lineup that week. You can change any number in the spreadsheet after.</p>' +\n      '<label class=\"field\"><span>Week</span><select class=\"input\" name=\"week\">' + weeks.map(w => '<option' + (w === cur ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></label>' +\n      '<div class=\"btns\"><button type=\"button\" class=\"btn gold\" data-act=\"bkFill\" data-from=\"espn\">From ESPN</button><button type=\"button\" class=\"btn\" data-act=\"bkFill\" data-from=\"sleeper\">From Sleeper</button></div></form>' : '';\n    const lines = [x.status, x.copied, x.saved].filter(Boolean);\n    const log = lines.length ? '<div class=\"card form bk-log\">' + lines.map(l => '<p class=\"muted small\">' + U.esc(l) + '</p>').join('') + '</div>' : '';\n    // off: what it is comes first; on: what to do\n    return head + (x.on ? sw + log + fill + opts + about : about + sw + log + opts);\n  };\n  const bkDone = (r) => { if (r && r.backup) st.backup = r.backup; APP.render(); };\n  APP.actions.bkOn = (el) => {\n    const on = el.getAttribute('data-v') === '1';\n    const go = () => APP.run(el, 'backupSet', { on }, on ? 'Backup Mode is on. Make your changes in the spreadsheet.' : 'Backup Mode is off. What you entered was saved.').then(bkDone).catch(() => {});\n    if (!on) return go();\n    APP.confirm('Turn On Backup Mode?', 'Managers can’t make moves until you turn it off, and you run the league from the spreadsheet.', 'Turn It On').then(yes => { if (yes) go(); });\n  };\n  APP.actions.bkSave = (el) => APP.run(el, 'backupSave', {}, false).then(r => { APP.toast(r.message || 'Saved.'); bkDone(r); }).catch(() => {});\n  APP.forms.bkOpts = (f) => APP.run(f.querySelector('button[type=submit]'), 'backupSet', { app: f.app.checked, pub: f.pub.checked, link: f.link.value.trim() }, 'Saved.').then(bkDone).catch(() => {});\n  APP.actions.bkFill = (el) => {\n    const f = document.getElementById('bkFill'), from = el.getAttribute('data-from');\n    return APP.run(el, 'backupFill', { week: Number(f.week.value), from }, false).then(r => { APP.toast(r.message); bkDone(r); }).catch(() => {});\n  };\n\n  APP.views.c_status = () => {\n    if (!st.cstatus) { APP.api('status').then(r => { st.cstatus = r.status; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class=\"loading\"><span class=\"spin\"></span>Loading…</div>'; }\n    const x = st.cstatus, last = x.last || {};\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class=\"tiles\"><div class=\"tile\"><b>' + (last.at ? U.esc(U.when(last.at)) : 'Never') + '</b><small>Last automatic update</small></div><div class=\"tile\"><b>' + (last.secs != null ? last.secs + 's' : '–') + '</b><small>How long it took</small></div><div class=\"tile\"><b>' + (x.emailsLeftToday == null ? '–' : x.emailsLeftToday) + '</b><small>Emails left today</small></div></div>' +\n      '<div class=\"card form\"><p><b>Last update did:</b> ' + U.esc((last.done || []).join(', ') || 'nothing') + '</p><p><b>Automatic updates:</b> ' + (x.scheduled ? 'On, every 10 minutes' : 'Off. In the spreadsheet, click League, then Set Up.') + '</p><p><b>Version:</b> ' + U.esc(x.version) + '</p><p class=\"muted small\">Code last loaded from GitHub: ' + U.esc(x.codeFrom || 'not yet') + '</p></div>';\n  };\n})();\n\n</script>\n</body>\n</html>\n"; })(typeof globalThis !== 'undefined' ? globalThis : this);