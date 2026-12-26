/* League Hub app, built 2026-12-26 04:35 */
;
window.LH_CONFIG = {"api":"","product":{"id":"leaguehub","name":"League Hub","shortName":"League Hub","tabTitle":"","color":"#2f81f7","logo":{"type":"mark","value":"leaguehub"},"marks":{"leaguehub":{"bg":["#17305e","#0a1428"],"fit":0.8,"art":"<g fill=\"none\" stroke-width=\"62\"><path d=\"M44 97H138Q164 97 164 123V389Q164 415 138 415H44\" stroke=\"#3b8bff\"/><path d=\"M468 97H374Q348 97 348 123V389Q348 415 374 415H468\" stroke=\"#8ec2ff\"/></g><path d=\"M148 256A125.06 125.06 0 0 1 364 256A125.06 125.06 0 0 1 148 256Z\" fill=\"#GAP\" stroke=\"#GAP\" stroke-width=\"30\" stroke-linejoin=\"round\"/><g transform=\"translate(256 256)\" stroke-linejoin=\"round\"><path d=\"M-100.56 0A119.95 119.95 0 0 1 100.56 0A119.95 119.95 0 0 1 -100.56 0Z\" fill=\"#ffc53d\" stroke=\"#ffc53d\" stroke-width=\"14.88\"/><path d=\"M-36.72 0H36.72M-26.44 -21.08V21.08M0 -21.08V21.08M26.44 -21.08V21.08\" fill=\"none\" stroke=\"#0d1830\" stroke-width=\"11\" stroke-linecap=\"round\"/></g>"}},"defaults":{"brand.color":"#2f81f7","brand.logo":{"type":"mark","value":"leaguehub"}},"appUrl":"","docsUrl":"https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md","history":[],"publicTabs":null,"espnTrial":false,"txRule":null,"feedback":false,"iconUrl":"https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png","logoBase":"https://rcammerata.github.io/leaguehub/logos/","oneTime":[{"key":"LH_LOGO_1","was":{"brand.logo":{"type":"preset","value":"football","color":"#2f81f7"}},"set":{"brand.logo":{"type":"mark","value":"leaguehub"}}}],"selfHost":true},"version":"2026-12-26 04:35","demo":true};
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
  // An edition's own logos: a shape in one color on a 64 by 64 square, or a full-color one that brings its own
  // background: { bg: [top, bottom], fit, art }, the art drawn on 512 by 512 (#GAP in it is the background behind it)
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
    const own = lg.type === 'mark' ? B.marks()[lg.value] : null;
    if (own && own.art) {
      // (the same two colors twice: once for the square, once lined up behind the art; every picture has its own names)
      const id = 'lm' + (B._n = (B._n || 0) + 1), k = 64 / 512 * (own.fit || 0.8), half = 32 / k;
      const stops = '<stop offset="0" stop-color="' + own.bg[0] + '"/><stop offset="1" stop-color="' + own.bg[1] + '"/>';
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + s + '" height="' + s + '"><defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="0" y2="1">' + stops +
        '</linearGradient><linearGradient id="' + id + 'b" gradientUnits="userSpaceOnUse" x1="256" x2="256" y1="' + U.round(256 - half, 2) + '" y2="' + U.round(256 + half, 2) + '">' + stops + '</linearGradient></defs>' +
        '<rect width="64" height="64" rx="14" fill="url(#' + id + 'a)"/><g transform="translate(32 32) scale(' + U.round(k, 5) + ') translate(-256 -256)">' + own.art.replace(/#GAP/g, 'url(#' + id + 'b)') + '</g></svg>';
    }
    if (lg.type === 'initials') {
      const t = U.esc(lg.value || '?'), fs = t.length >= 3 ? 22 : t.length === 2 ? 28 : 34;
      inner = '<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="Archivo,Arial,Helvetica,sans-serif" font-weight="800" font-size="' + fs + '" fill="' + fg + '">' + t + '</text>';
    } else if (lg.type === 'emoji') {
      inner = '<text x="32" y="35" text-anchor="middle" dominant-baseline="central" font-size="36">' + U.esc(lg.value) + '</text>';
    } else if (own) {
      inner = '<g fill="' + fg + '" stroke="none">' + own + '</g>';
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
  // A team's pickups (this week, and the season): undone ones don't count unless the commissioner kept them in the
  // count, and the commissioner's changes to the team's transaction count change the season's number
  M.addsCount = (st, team, week) => {
    const mine = st.tx.filter(t => t.team === team && ((t.type === 'add' || t.type === 'claim') && (!t.undone || t.keepCount) || LH.money.countedCommish(t)));
    const fixed = U.sum(st.tx.filter(t => t.team === team && LH.money.isCountFix(t)), t => Math.round(U.num(t.fix.delta)));
    return { week: mine.filter(t => t.week === week).length, season: Math.max(0, mine.length + fixed) };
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

  // ---- Commissioner moves: no waivers or limits. Every one is logged with a note; one that adds a player counts toward
  // the team's transactions (and fees) only if the commissioner says so (count)
  M.commishMove = (st, s, team, adds, drops, ctx, note, count) => {
    (drops || []).forEach(p => { if (M.owner(st, p) !== team) fail(name(ctx, p) + ' isn’t on that team.'); });
    (adds || []).forEach(p => { const o = M.owner(st, p); if (o) st.rosters[o] = st.rosters[o].filter(e => Number(e.id) !== Number(p)); });
    (drops || []).forEach(p => { st.rosters[team] = st.rosters[team].filter(e => Number(e.id) !== Number(p)); delete st.waivers[p]; });
    (adds || []).forEach(p => take(st, team, p, 'commish', ctx));
    return log(st, ctx, { type: 'commish', team, adds: (adds || []).map(Number), drops: (drops || []).map(Number), fee: 0, note: note || '', counts: count && (adds || []).length ? true : undefined });
  };
  // ---- Undo: a pickup, claim, drop, or trade goes back the way it was, if the players are still where it left them
  // (a trade: both teams). opts.keep: it still counts toward the team's transactions (and fees); opts.note: the
  // commissioner's reason, which everyone sees in Activity. The move stays in Activity, marked undone.
  M.UNDOABLE = ['add', 'claim', 'drop', 'trade'];
  M.undo = (st, s, txId, ctx, opts) => {
    const o = opts || {}, t = st.tx.filter(x => x.id === txId)[0];
    if (!t || t.undone || M.UNDOABLE.indexOf(t.type) < 0) fail('That move can’t be undone.');
    // a trade is both teams' sides; anything else is one team's
    const sides = t.type === 'trade' && t.tradeId ? st.tx.filter(x => x.type === 'trade' && x.tradeId === t.tradeId && !x.undone) : [t];
    const got = {}; sides.forEach(x => (x.adds || []).forEach(p => { got[Number(p)] = x.team; }));
    sides.forEach(x => {
      (x.adds || []).forEach(p => { if (M.owner(st, p) !== x.team) fail(name(ctx, p) + ' isn’t on ' + (ctx.teamName ? ctx.teamName(x.team) : 'that team') + ' anymore, so this can’t be undone.'); });
      // (a player the move let go comes back only if nobody has picked him up since)
      (x.drops || []).forEach(p => { if (got[Number(p)] == null && M.owner(st, p)) fail(name(ctx, p) + ' has been picked up since, so this can’t be undone.'); });
    });
    const undoId = U.id('u'), out = [];
    sides.forEach(x => (x.adds || []).forEach(p => { st.rosters[x.team] = st.rosters[x.team].filter(e => Number(e.id) !== Number(p)); }));
    sides.forEach(x => (x.drops || []).forEach(p => take(st, x.team, p, 'commish', ctx)));
    sides.forEach(x => {
      if (x.type === 'claim' && s.waivers.type === 'faab') st.faab[x.team] = U.round(U.num(st.faab[x.team]) + U.num(x.bid), 2);
      x.undone = true; x.undoneAt = ctx.now; x.keepCount = !!o.keep; x.undoId = undoId;
      out.push(log(st, ctx, { type: 'undo', team: x.team, adds: x.drops || [], drops: x.adds || [], fee: 0, undid: x.id, undoId, keep: !!o.keep, tradeId: x.tradeId || undefined,
        note: String(o.note || '').trim().slice(0, 300) }));
    });
    return out[0];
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
      out[w] = { first, last, end: last + GAME, rollover: U.nextEt(last + GAME, s.league.rolloverDay, s.league.rolloverHour),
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
  // A commissioner's change to a team's transaction count (fix.delta: how many more, or fewer, it has from then on)
  MO.isCountFix = (t) => !!(t && t.type === 'fix' && t.fix && t.fix.kind === 'count');
  // Whether a move counts toward its team's transactions: a pickup, claim, or trade that wasn't undone (or that the
  // commissioner undid but kept in the count), or a pickup the commissioner made for the team and chose to count
  MO.counts = (t) => !!t && ((t.type === 'add' || t.type === 'claim' || t.type === 'trade') && (!t.undone || !!t.keepCount) || MO.countedCommish(t));
  MO.countedCommish = (t) => !!t && t.type === 'commish' && !!t.counts && !!(t.adds || []).length;
  // The pickups and trades that count, each with its fee: a Map of move -> fee, in time order. Undone moves don't count
  // (unless the commissioner kept them in the count), and (money.freeBeforeSeason, on unless the league turns it off)
  // neither does anything before the season's first game. A commissioner's count change is in there too: more moves
  // are charged like new ones; fewer take back the fees of the team's latest ones (the map's .delta has how many it
  // changed the count by, never below zero). opts: { seasonStart: that game's time, importRule: { freeMoves, moveFee }
  // for moves brought in from ESPN (the rule the league went by then; without it they keep the fee they came in with) }.
  MO.moveFees = (s, tx, opts) => {
    const m = s.money, o = opts || {}, rule = o.importRule, start = m.freeBeforeSeason !== false ? Number(o.seasonStart) || 0 : 0;
    const out = new Map(), count = {}, paid = {};
    out.delta = new Map();
    (tx || []).filter(t => MO.isCountFix(t) || (MO.counts(t) && !(start && t.at < start)))
      .sort((a, b) => a.at - b.at).forEach(t => {
        if (t.type === 'trade') { out.set(t, U.num(m.tradeFee)); return; }
        const list = paid[t.team] = paid[t.team] || [];
        if (MO.isCountFix(t)) {
          let d = Math.round(U.num(t.fix.delta)), fee = 0, moved = 0;
          for (; d > 0; d--, moved++) { const n = count[t.team] = (count[t.team] || 0) + 1, f = n > m.freeMoves ? U.num(m.moveFee) : 0; list.push(f); fee += f; }
          for (; d < 0 && list.length; d++, moved--) { fee -= list.pop(); count[t.team]--; }
          out.set(t, U.round(fee, 2)); out.delta.set(t, moved);
          return;
        }
        const n = count[t.team] = (count[t.team] || 0) + 1;
        const fee = !t.imported ? (n > m.freeMoves ? U.num(m.moveFee) : 0) : rule ? (n > (Number(rule.freeMoves) || 0) ? U.num(rule.moveFee) : 0) : U.num(t.fee);
        list.push(fee); out.set(t, fee);
      });
    return out;
  };
  // Each team's transactions this season: { team: { moves, trades, fees } } (pickups and claims, trades, and what
  // they cost), with the commissioner's count changes
  MO.txCounts = (s, teams, tx, opts) => {
    const out = {}, fees = MO.moveFees(s, tx, opts);
    (teams || []).forEach(t => { out[t.id] = { moves: 0, trades: 0, fees: 0 }; });
    fees.forEach((fee, t) => {
      const r = out[t.team]; if (!r) return;
      if (t.type === 'trade') r.trades++; else r.moves += fees.delta.has(t) ? fees.delta.get(t) : 1;
      r.fees = U.round(r.fees + fee, 2);
    });
    return out;
  };
  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log;
  // keepers: [{ team, player, lastRound, kept }] (this season's keepers: last year's round, and whether he was kept then)
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  // carryIn: what last season's rounding left for this season's pot (money.rounding 'carry'); opts: see MO.moveFees
  MO.summary = (s, teams, results, tx, keepers, places, payments, carryIn, opts) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, keepers: [], moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => {
      const r = row[k.team]; if (!r) return;
      const last = k.lastRound != null ? k.lastRound : k.round, fee = MO.keeperFee(s, last, k.kept);
      r.keeper += fee; r.keepers.push({ id: k.player, round: MO.keeperRound(s, last, k.kept), fee });
    });
    const moveFees = MO.moveFees(s, tx, opts);
    moveFees.forEach((fee, t) => {
      const r = row[t.team]; if (!r) return;
      if (t.type === 'trade') { r.trades++; r.tradeFees += fee; } else { r.moves += moveFees.delta.has(t) ? moveFees.delta.get(t) : 1; r.moveFees += fee; }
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
      if ((m.moveFee || m.tradeFee) && m.freeBeforeSeason !== false) out.push((m.moveFee && m.tradeFee ? 'Pickups and trades' : m.moveFee ? 'Pickups' : 'Trades') + ' before the season’s first game are free.');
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
    // Scoring: the page draws the stat tables under "Points for Each Stat", with what a catch is worth under that
    // heading (lede) and the league's other scoring rules in a few sentences (extras), not a table
    const P = s.scoring.partial || {}, yards = ['passing', 'rushing', 'receiving'].filter(k => P[k]), allowed = [P.yardsAllowed ? 'yards' : '', P.pointsAllowed ? 'points' : ''].filter(Boolean);
    // (named the way managers say it: points per reception or not)
    const rec = Number((s.scoring.items || {})[53]) || 0;
    const lede = !rec ? 'Standard Scoring, No PPR' : rec === 1 ? 'PPR Scoring' : rec === 0.5 ? 'Half PPR Scoring' : rec + ' Points Per Catch';
    const extras = [];
    if (yards.length) extras.push('Partial points: every ' + and(yards) + ' yard counts.');
    if (P.kicking) extras.push('Field goals are worth the distance ÷ 10 (a 45-yarder is 4.5).');
    if (allowed.length) extras.push('Defense points for ' + and(allowed) + ' allowed slide between the tiers.');
    if (P.returns) extras.push('Every return yard and tackle counts.');
    if (LH.scoring.rounds(s.scoring)) extras.push('Scores keep ' + (s.scoring.decimals === 2 ? 'two decimal places' : 'one decimal place') + ' and are never rounded up.');
    tabs.push({ id: 'scoring', title: 'Scoring', rows: [], lede, extras });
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
      if ((m.moveFee || m.tradeFee) && m.freeBeforeSeason !== false) money.push(['Before the First Game', (m.moveFee && m.tradeFee ? 'Pickups and trades' : m.moveFee ? 'Pickups' : 'Trades') + ' are free']);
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
 * The app, part 1: talking to the league's Google address, remembering who's signed in, the page frame (header and
 * tabs), the league's look (colors, logo, icons), and moving between pages. Pages register themselves in APP.views.
 */
(function () {
  const LH = window.LH, U = LH.util, C = window.LH_CONFIG || {};
  const APP = window.APP = { views: {}, actions: {}, state: { boot: null, me: null, token: '', busy: false } };
  // (each demo keeps its own things on the device, so one demo never shows another's league)
  const KEY = 'lh2_' + ((C.product || {}).id || 'app') + '_' + (C.demo && window.LH_DEMO && window.LH_DEMO.key ? window.LH_DEMO.key + '_' : '');
  APP.C = C;

  // ---- Saved on this device
  APP.save = (k, v) => { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} };
  APP.load = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } };
  APP.prefs = () => { try { return JSON.parse(localStorage.getItem('lh2_prefs') || '{}'); } catch (e) { return {}; } };
  APP.setPrefs = (p) => { try { localStorage.setItem('lh2_prefs', JSON.stringify(Object.assign(APP.prefs(), p))); } catch (e) {} APP.applyLook(); };

  // How the app reaches its league:
  //   on a website: the league's Google address (built in, or given once in the link as ?api=… and remembered)
  //   served by the league's own Google web app: straight through Google (google.script.run), no address needed
  //   the demo: a made-up league kept in the page, where nothing is saved
  const START = window.LH_START || {};
  APP.selfHosted = !!(window.google && google.script && google.script.run);
  APP.demo = !!C.demo;
  // A value from the page's address (?setup=…, ?join=…); the Google web app passes them along in LH_START
  APP.param = (k) => START[k] || new URLSearchParams(location.search).get(k) || '';
  if (!APP.selfHosted && APP.param('api')) APP.save('api', APP.param('api'));
  APP.apiUrl = () => APP.selfHosted ? 'google' : APP.demo ? 'demo' : C.api || APP.load('api') || '';
  // The app's own address (with the league's Google address in it when it isn't built in, so a phone's home-screen
  // copy of the app, which keeps its own storage, still knows which league to open)
  APP.homeUrl = () => APP.selfHosted ? START.home || '' : location.origin + location.pathname + (C.api || APP.demo || !APP.apiUrl() ? '' : '?api=' + encodeURIComponent(APP.apiUrl()));
  // After a sign-up link has done its job, the address goes back to the plain one
  APP.cleanUrl = (hash) => { delete START.setup; delete START.join; if (APP.selfHosted || APP.demo) { location.hash = hash; return; } try { history.replaceState(null, '', APP.homeUrl() + hash); } catch (e) { location.hash = hash; } APP.render(); };
  if (START.go && !location.hash) location.hash = '#' + String(START.go).replace(/^#/, '');
  // A sign-in is kept on this device ("Keep me signed in"), or only until the browser closes
  const sess = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(KEY + k)); if (v == null) sessionStorage.removeItem(KEY + k); else sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { return null; } };
  APP.state.token = APP.load('token') || sess('token') || '';

  // ---- Talking to the league
  const offline = () => new Error('Couldn’t reach the league. Check your internet connection and try again.');
  APP.send = (req) => {
    // (a live demo answers from the league's own server code, running in the page: tools/live-demos.js)
    if (window.LH_ENGINE) return window.LH_ENGINE.send(req);
    if (APP.demo) return APP.demoAnswer(req);
    if (APP.selfHosted) return new Promise((resolve, reject) => google.script.run.withSuccessHandler(t => { try { resolve(JSON.parse(t)); } catch (e) { reject(offline()); } }).withFailureHandler(() => reject(offline())).lhApi(JSON.stringify(req)));
    // A phone often drops the first request after the app comes back on screen (or while it offers to save a
    // password), so a request that never got through is tried again a second later. Signing in and reading are always
    // safe to repeat; anything else only when it failed right away (Google never saw it).
    const post = () => fetch(APP.apiUrl(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) });
    const t0 = Date.now(), again = RETRY[req.a] || /^(get|list|me|boot)/.test(req.a || '');
    return post().catch(e => (again || Date.now() - t0 < 3000) ? new Promise(r => setTimeout(r, 1000)).then(post) : Promise.reject(e))
      .then(r => r.json(), () => { throw offline(); });
  };
  const RETRY = { login: 1, me: 1, boot: 1, invitedTeam: 1, setupCheck: 1 };
  APP.api = (a, body) => {
    if (!APP.apiUrl()) return Promise.reject(new Error('This app isn’t connected to a league yet.'));
    // (an answer to a request made with an earlier sign-in, like one still on its way when someone signed out and back
    // in, never signs out the sign-in that's here now)
    const t = APP.state.token;
    return APP.send(Object.assign({ a, t }, APP.boardKey() ? { k: APP.boardKey() } : {}, body || {}))
      .then(r => { if (!r.ok) { if (/sign in again/.test(r.error || '') && APP.state.token === t) APP.signedOut(); throw new Error(r.error || 'Something went wrong.'); } return r; });
  };
  // The league snapshot: fetch, with a JSONP fallback for browsers that block the normal request
  const jsonp = (url) => new Promise((resolve, reject) => {
    const cb = 'lhcb' + Date.now(), s = document.createElement('script');
    window[cb] = (d) => { resolve(d); delete window[cb]; s.remove(); };
    s.onerror = () => { reject(new Error('Couldn’t reach the league.')); s.remove(); };
    s.src = url + (url.indexOf('?') > -1 ? '&' : '?') + 'a=boot&callback=' + cb;
    document.head.appendChild(s);
  });
  // The TV board's own link (#board/key) opens the draft without signing in while the league's public page is off
  APP.boardKey = () => { const m = /^#board\/([0-9a-f]{20})$/.exec(location.hash); return m ? m[1] : ''; };
  APP.refresh = (quiet) => {
    const url = APP.apiUrl(), bk = APP.boardKey(), q = 'a=boot' + (bk ? '&k=' + bk : '');
    if (!url) { APP.render(); return Promise.resolve(); }
    APP.state.busy = true; if (!quiet) APP.paintStatus();
    const get = APP.selfHosted || APP.demo ? APP.send(bk ? { a: 'boot', k: bk } : { a: 'boot' }) : fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + q, { redirect: 'follow' }).then(r => r.json()).catch(() => jsonp(bk ? url + (url.indexOf('?') > -1 ? '&' : '?') + 'k=' + bk : url));
    return get
      .then(d => d && (d.private || d.namesHidden) && APP.state.token ? APP.send({ a: 'boot', t: APP.state.token }) : d)
      .then(d => { if (d && d.ok) { APP.state.boot = d; APP.state.fetched = Date.now(); APP.save('boot', d); APP.state.err = ''; } else if (d && d.error) APP.state.err = d.error; })
      .catch(e => { APP.state.err = e.message; })
      .then(() => APP.state.token ? APP.api('me').then(r => { APP.state.me = r.me; APP.save('me', r.me); }).catch(() => {}) : null)
      .then(() => APP.logos())
      .then(() => { APP.state.busy = false; APP.render(); APP.schedule(); APP.makeLogos(); });
  };
  // Every minute while games are on, every 5 minutes otherwise (and right away when the app comes back on screen)
  APP.schedule = () => {
    clearTimeout(APP._timer);
    const b = APP.state.boot, live = b && Object.keys((b.nfl || {}).games || {}).some(t => b.nfl.games[t].s === 'in');
    APP._timer = setTimeout(() => APP.refresh(true), live ? 60000 : 300000);
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (APP.state.fetched || 0) > 45000) APP.refresh(true); });

  // Team logos kept in the league: fetched once per change and saved on this device
  APP.logos = () => {
    const b = APP.state.boot, have = APP.load('logos') || {};
    if (have.v) { APP.state.logos = have.logos; APP.fixLogos(); }
    if (!b || !b.logoV || have.v === b.logoV) return Promise.resolve();
    return APP.api('logos').then(r => { APP.state.logos = r.logos; APP.save('logos', { v: r.v, logos: r.logos }); APP.fixLogos(); }).catch(() => {});
  };
  // On the commissioner's device: logos that are links to pictures become small icons kept in the league (so ESPN's own
  // pictures, and sites that block other sites, show for everyone). Runs quietly in the background.
  APP.makeLogos = () => {
    if (!APP.isCommish() || APP._making) return;
    const b = APP.state.boot, tried = APP.load('logoTried') || {}, kept = APP.state.logos || {};
    // pictures the league keeps at full size (the Google side copies them as they are) get made small too
    const big = (b.teams || []).filter(t => t.logo && t.logo.type === 'stored' && String(kept[t.id] || '').length > 40000 && tried[t.id] !== 'big' + t.logo.value);
    const todo = (b.teams || []).filter(t => t.logo && t.logo.type === 'url' && /^https?:/.test(t.logo.value) && tried[t.id] !== t.logo.value);
    if (!todo.length && !big.length) return;
    APP._making = true;
    const icon = (type, b64) => new Promise(resolve => {
      const img = new Image();
      img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);
        c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };
      img.onerror = () => resolve(null);
      img.src = 'data:' + type + ';base64,' + b64;
    });
    let chain = Promise.resolve(), made = 0;
    big.forEach(t => { chain = chain.then(() => { const m = String(kept[t.id]).match(/^data:([^;]+);base64,(.*)$/); return m ? icon(m[1], m[2]) : null; })
      .then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null).catch(() => {}).then(() => { tried[t.id] = 'big' + t.logo.value; APP.save('logoTried', tried); }); });
    todo.forEach(t => { chain = chain.then(() => APP.api('logoFetch', { team: t.id }).then(r => icon(r.type, r.data)).then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null)
      .catch(() => {}).then(() => { tried[t.id] = t.logo.value; APP.save('logoTried', tried); })); });
    chain.then(() => { APP._making = false; if (made) APP.refresh(true); });
  };
  APP.signedIn = (r, keep) => {
    APP.state.token = r.token; APP.state.me = r.me;
    if (keep === false) { sess('token', r.token); APP.save('token', null); } else { APP.save('token', r.token); sess('token', null); }
    APP.save('me', r.me);
  };
  APP.signedOut = () => { APP.state.token = ''; APP.state.me = null; APP.save('token', null); sess('token', null); APP.save('me', null); };

  // ---- Who am I, and which team am I looking at
  APP.me = () => APP.state.me;
  APP.isCommish = () => !!(APP.state.me && APP.state.me.role === 'commish');
  APP.myTeam = () => {
    const me = APP.state.me, b = APP.state.boot;
    if (!me || !b) return null;
    const pick = APP.load('team');
    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);
    return mine.indexOf(pick) > -1 ? pick : mine[0] || null;
  };
  APP.team = (id) => (APP.state.boot.teams || []).filter(t => t.id === id)[0] || { id, name: 'Team', logo: null };
  APP.settings = () => LH.settings.normalize((APP.state.boot || {}).settings);
  // A league that plays on ESPN: this app shows everything, and moves are made in the ESPN app
  APP.onEspn = () => APP.settings().league.mode === 'espn';
  APP.espnNote = (what) => '<div class="notice">Your league plays on ESPN, so ' + what + ' in the ESPN Fantasy app. Changes show up here within a few minutes.</div>';

  // ---- The league's look: colors, light/dark, text size, and its logo as the tab icon and home-screen icon
  APP.applyLook = () => {
    const b = APP.state.boot, p = APP.prefs(), root = document.documentElement;
    const s = b && b.settings ? b.settings : { brand: { color: (C.product || {}).color || '#ffb612', theme: 'auto', textSize: 'normal' } };
    const theme = p.theme || s.brand.theme || 'auto';
    if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);
    if (APP.swapLogos) APP.swapLogos();
    root.setAttribute('data-size', p.textSize || s.brand.textSize || 'normal');
    const dark = theme === 'dark' || (theme === 'auto' && !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches));
    const color = s.brand.color || '#ffb612', bg = dark ? '#161c23' : '#eef1f4';
    root.style.setProperty('--brand', color);
    root.style.setProperty('--brand-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));
    root.style.setProperty('--on-brand', LH.brand.textOn(color));
    // The league's own color in place of the gold (the gold itself keeps the league site's exact shades)
    ['--gold', '--gold-text', '--on-gold', '--gold-edge', '--win', '--win-text', '--plan'].forEach(k => root.style.removeProperty(k));
    if (String(color).toLowerCase() !== '#ffb612') {
      root.style.setProperty('--gold', color);
      root.style.setProperty('--gold-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));
      root.style.setProperty('--on-gold', LH.brand.textOn(color));
      root.style.setProperty('--gold-edge', LH.brand.mix(color, '#000000', 0.3));
      // a red league color would make winners look like losers, and a green one would look like "next week" on My Team
      const kind = LH.brand.kind(color);
      if (kind === 'red') { root.style.setProperty('--win', '#ffb612'); root.style.setProperty('--win-text', dark ? '#ffc53d' : '#8f6200'); }
      if (kind === 'green') root.style.setProperty('--plan', dark ? '#7fb0f5' : '#2f6fc8');
    }
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', bg);
    if (!b || !b.settings) return;
    const name = s.league.name, logo = s.brand.logo, short = s.brand.appName || name;
    // (an edition can have one name for the browser tab on every page, like its league's website has)
    const P = C.product || {};
    document.title = P.tabTitle || (APP.state.title ? APP.state.title + ' – ' : '') + name;
    // the built-in icons already show the edition's own logo; only a league with its own logo needs new ones
    if (C.api && JSON.stringify(logo) === JSON.stringify(P.logo) && color === P.color) return;
    const href = LH.brand.dataUrl(logo, color);
    const setLink = (rel, h) => { let l = document.querySelector('link[rel="' + rel + '"]'); if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); } if (l.href !== h) l.href = h; };
    if (APP._logoFor !== href) {
      APP._logoFor = href;
      setLink('icon', href);
      APP.pngIcon(logo, color, 180).then(png => { if (png) setLink('apple-touch-icon', png); });
      APP.pngIcon(logo, color, 512).then(png => {
        const m = { name, short_name: short, start_url: APP.homeUrl(), display: 'standalone', background_color: bg, theme_color: bg, icons: png ? [{ src: png, sizes: '512x512', type: 'image/png' }] : [] };
        setLink('manifest', URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' })));
      });
      const t = document.querySelector('meta[name="apple-mobile-web-app-title"]'); if (t) t.setAttribute('content', short);
    }
  };
  // The logo as a PNG (phones want PNG home-screen icons)
  APP.pngIcon = (logo, color, size) => new Promise(resolve => {
    try {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, size, size); x.drawImage(img, 0, 0, size, size); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };
      img.onerror = () => resolve(null);
      img.src = logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(LH.brand.svg(logo, color, size).replace('rx="14"', 'rx="0"'));
    } catch (e) { resolve(null); }
  });

  // ---- Pages
  // Phones: a tab bar at the bottom. Computers: the same pages in the header (no bottom bar), like the league site.
  const TABS = [['home', 'This Week', 'week'], ['team', 'My Team', 'team'], ['players', 'Players', 'players'], ['standings', 'Standings', 'standings'], ['more', 'More', 'more']];
  const DESK = [['home', 'This Week'], ['team', 'My Team'], ['players', 'Players'], ['standings', 'Standings'], ['messages', 'Messages'], ['more', 'More']];
  const OPEN = { login: 1, join: 1, forgot: 1, setup: 1, connect: 1, install: 1, board: 1 };
  // (the pages a tab opens: going to one starts the back links over)
  const TOPS = { home: 1, team: 1, players: 1, standings: 1, more: 1, messages: 1, league: 1, money: 1 };
  APP.MORE = ['more', 'week', 'wm', 'trades', 'draft', 'activity', 'money', 'settings', 'commish', 'install', 'history', 'rules', 'keepers', 'league', 'playoffs', 'feedback'];
  const SECTION = { m: 'home', teamview: 'standings', points: 'standings', claims: 'team' };
  // The public page: anyone not signed in sees these pages (when the league's public page is on), with their own tabs
  // and a Sign In prompt. An edition can give them its own tabs (publicTabs in its products file).
  const PUBLIC = { home: 1, m: 1, week: 1, wm: 1, standings: 1, points: 1, playoffs: 1, teamview: 1, money: 1, history: 1, rules: 1, activity: 1, league: 1, keepers: 1 };
  // (a league on ESPN is always open: its link is the league's page, and only the commissioner signs in)
  APP.publicOn = () => { const b = APP.state.boot; return !!(b && !b.setup && !b.private && (U.deepGet(b, 'settings.league.public') !== false || U.deepGet(b, 'settings.league.mode') === 'espn')); };
  APP.visitor = () => !APP.state.token && APP.publicOn();
  // This Week's name and icon at the times of year it isn't a week: the preseason (keepers and the draft), the season
  // over (its champion), and before a season with no NFL schedule yet. null the rest of the year.
  APP.homeTab = () => {
    const b = APP.state.boot, wk = b && b.week;
    if (!b || b.setup || b.private) return null;
    if (b.preseason) return ['Preseason', 'draft'];
    if (wk && !wk.shown) return APP.seasonOver() ? ['Season Over', 'flag'] : ['Offseason', 'clock'];
    return null;
  };
  // The season is done: after the league's last week, with its scores in (until Start the Next Season)
  APP.seasonDone = () => { const b = APP.state.boot, wk = b && b.week; return !!(wk && wk.current === null && Object.keys(b.results || {}).length); };
  // Season Over: the first day after the championship game (display.seasonOverDays, which the league can change). After
  // that it's the Offseason, with the same results, until Start the Next Season.
  APP.seasonOver = () => {
    if (!APP.seasonDone()) return false;
    const b = APP.state.boot, s = APP.settings(), lw = LH.settings.lastWeek(s), c = ((b.week || {}).cal || {})[lw];
    const end = (c && c.end) || (b.finals || {})[lw] || 0, days = Number(U.deepGet(s, 'display.seasonOverDays'));
    return !end || (b.at || Date.now()) < end + (isFinite(days) ? Math.max(0, days) : 1) * U.DAY;
  };
  APP.visitorTabs = () => {
    const b = APP.state.boot || {}, own = (C.product || {}).publicTabs;
    if (own) return own.filter(t => t[0] !== 'money' || b.money);
    return [['home', 'This Week', 'week'], ['standings', 'Standings', 'standings']].concat(b.money ? [['money', 'Money', 'money']] : [], [['league', 'League', 'league']]);
  };
  const visitorSection = (name) => {
    const tabs = APP.visitorTabs().map(t => t[0]);
    if (tabs.indexOf(name) > -1) return name;
    return { m: 'home', teamview: 'standings', playoffs: 'standings', points: 'standings', week: 'league', wm: 'league', keepers: 'league', money: 'league', history: 'league', rules: 'league', activity: 'league', install: 'league' }[name] || name;
  };
  // A back link at the top of each page opened from More (or, for visitors, League). A page opened by a link that says
  // where it came from (data-from="#team|My Team": Add a Player and Trades from My Team, a matchup from the playoff
  // bracket, the bracket from This Week) goes back there instead, in place of the page's own back link. Each page
  // remembers its own, so the bracket still goes back to This Week after a matchup opened from it; a tab at the bottom
  // (or across the top) starts over.
  const fromFor = (r) => (APP.state.froms || {})[r.name] || null;
  const backFor = (r, html) => {
    const from = fromFor(r);
    if (from) return APP.back(from.href, from.label);
    if (/^<a class="back"/.test(html)) return '';
    if (APP.visitor()) return r.name !== 'league' && visitorSection(r.name) === 'league' && APP.visitorTabs().every(t => t[0] !== r.name) ? APP.back('#league', 'League') : '';
    if (!APP.state.token) return '';
    return r.name !== 'more' && (APP.MORE.indexOf(r.name) > -1 || r.name === 'messages') && !(r.name === 'trades' && r.args[0]) ? APP.back('#more', 'More') : '';
  };
  APP.route = () => { const h = location.hash.replace(/^#/, ''); const parts = h.split('/'); return { name: parts[0] || 'home', args: parts.slice(1).map(decodeURIComponent) }; };
  APP.go = (hash) => { if (location.hash === hash) APP.render(); else location.hash = hash; };
  // A new page starts at the top; switching between the standings' divisions stays where you are
  let lastPage = APP.route().name;
  window.addEventListener('hashchange', () => {
    APP.closeDialog && APP.closeDialog(); APP.closeCard && APP.closeCard();
    { const name = APP.route().name; if (TOPS[name] && APP.state.fromJust !== name) APP.state.froms = {}; APP.state.fromJust = null; }
    APP.render();
    // (the TV board's own link opened while the app is already open: load the league again with its key)
    if (APP.boardKey() && APP.state.boot && APP.state.boot.private) APP.refresh(true);
    const page = APP.route().name;
    if (!(page === 'standings' && lastPage === 'standings')) window.scrollTo(0, 0);
    lastPage = page;
  });
  // Things a page does once it's on screen (the Top Scores strip starts moving, long lines get fitted…)
  APP.after = [];
  APP.onScreen = (fn) => { APP.after.push(fn); };

  // ---- Typing is never lost
  // Pages redraw themselves: scores and the draft as they change, and everything when the app checks with the league
  // (every few minutes, and when it comes back on screen). Whatever someone has changed in a form and not saved stays
  // as they left it: each box or choice they change is marked, and a redraw of the same page puts it back. The box
  // being typed in isn't replaced at all (the page is rebuilt around it), so its cursor, and a phone's keyboard, stay
  // put. A save that works clears the marks (APP.saved), and so does leaving the page. A form whose words are kept by
  // the page itself (a search, data-live) isn't marked.
  const here = () => location.hash || '#';
  const appEl = () => document.getElementById('app');
  const tracked = (el) => !!(el && el.name && el.form && el.form.hasAttribute('data-form') && !el.form.hasAttribute('data-live') && !/^(hidden|submit|button|file|image|reset)$/.test(el.type) && appEl() && appEl().contains(el));
  const mark = (e) => { const el = e.target; if (!tracked(el)) return; el.setAttribute('data-touched', ''); el.form.setAttribute('data-dirty', here()); };
  document.addEventListener('input', mark, true);
  document.addEventListener('change', mark, true);
  APP.saved = (f) => { if (!f || !f.querySelectorAll) return; f.removeAttribute('data-dirty'); f.querySelectorAll('[data-touched]').forEach(x => x.removeAttribute('data-touched')); };
  document.addEventListener('reset', (e) => { if (e.target && e.target.tagName === 'FORM') APP.saved(e.target); }, true);
  // which form (by its name, and its section or team, then its place on the page) and which box in it
  const sub = (f) => f.getAttribute('data-sec') || f.getAttribute('data-team') || '';
  const formsNamed = (root, id) => [].filter.call(root.querySelectorAll('form[data-form]'), f => f.getAttribute('data-form') === id[0] && sub(f) === id[1]);
  const formId = (root, f) => { const id = [f.getAttribute('data-form'), sub(f)]; return id.concat(formsNamed(root, id).indexOf(f)); };
  const findForm = (root, id) => formsNamed(root, id)[id[2]] || null;
  const boxes = (f, name) => [].filter.call(f.elements, x => x.name === name && x.type !== 'radio');
  const fieldId = (f, el) => el.type === 'radio' ? ['r', el.name, el.value] : ['v', el.name, boxes(f, el.name).indexOf(el)];
  const findField = (f, id) => id[0] === 'r' ? [].filter.call(f.elements, x => x.type === 'radio' && x.name === id[1] && x.value === id[2])[0] : boxes(f, id[1])[id[2]];
  const keepEdits = (root) => [].filter.call(root.querySelectorAll('form[data-dirty]'), f => f.getAttribute('data-dirty') === here())
    .map(f => ({ id: formId(root, f), fields: [].map.call(f.querySelectorAll('[data-touched]'), el => ({ id: fieldId(f, el), v: el.value, c: el.checked })) }));
  const putEdits = (root, kept, skip) => kept.forEach(k => {
    const f = findForm(root, k.id); if (!f) return;
    f.setAttribute('data-dirty', here());
    k.fields.forEach(x => {
      const el = findField(f, x.id); if (!el) return;
      el.setAttribute('data-touched', '');
      if (el === skip) return;
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = x.c; else if (el.value !== x.v) el.value = x.v;
    });
    // (a page can show or hide parts of the form by what's chosen: see commish.js)
    f.dispatchEvent(new CustomEvent('lh-restored', { bubbles: true }));
  });
  // The same element in the new page: by its id, its form, or its name, else by its place among elements like it
  const twin = (kids, old) => {
    const same = kids.filter(k => k.tagName === old.tagName), sibs = [].filter.call(old.parentNode.children, k => k.tagName === old.tagName);
    if (old.id) return same.filter(k => k.id === old.id)[0];
    if (old.hasAttribute('data-form')) return same.filter(k => k.getAttribute('data-form') === old.getAttribute('data-form') && sub(k) === sub(old))[0];
    if (old.name) return same.filter(k => k.name === old.name)[sibs.filter(k => k.name === old.name).indexOf(old)];
    const like = sibs.filter(k => k.className === old.className), theirs = same.filter(k => k.className === old.className);
    if (theirs.length === like.length) return theirs[like.indexOf(old)];
    return same.length === sibs.length ? same[sibs.indexOf(old)] : null;
  };
  // Put the new page in place around the box being typed in: everything else is new, the box (and the elements it sits
  // in) never leave the page. False when the new page doesn't have that box (then the whole page is replaced).
  const around = (root, html, keep) => {
    const fresh = document.createElement('div'); fresh.innerHTML = html;
    const chain = []; for (let n = keep; n && n !== root; n = n.parentNode) chain.unshift(n);
    if (!chain.length || chain[0].parentNode !== root) return false;
    const pairs = []; let np = fresh;
    for (let i = 0; i < chain.length; i++) { const nc = twin([].slice.call(np.children), chain[i]); if (!nc) return false; pairs.push([i ? chain[i - 1] : root, np, chain[i], nc]); np = nc; }
    pairs.forEach(p => {
      const op = p[0], nP = p[1], oc = p[2], nc = p[3];
      if (op !== root) {
        [].slice.call(op.attributes).forEach(a => { if (!nP.hasAttribute(a.name)) op.removeAttribute(a.name); });
        [].slice.call(nP.attributes).forEach(a => { if (op.getAttribute(a.name) !== a.value) op.setAttribute(a.name, a.value); });
      }
      const kids = [].slice.call(nP.childNodes), at = kids.indexOf(nc);
      [].slice.call(op.childNodes).forEach(k => { if (k !== oc) op.removeChild(k); });
      kids.slice(0, at).forEach(k => op.insertBefore(k, oc));
      kids.slice(at + 1).forEach(k => op.appendChild(k));
    });
    return true;
  };
  let shownAt = null;

  APP.render = () => {
    const b = APP.state.boot, r = APP.route();
    APP.applyLook();
    const el = document.getElementById('app');
    // what's being typed survives a redraw (a pick arriving while someone searches, a score update…): see above
    const show = (html, tab) => {
      APP.after = APP.after || [];
      const page = APP.frame(html, tab), samePage = shownAt === here(), kept = samePage ? keepEdits(el) : [];
      const a = document.activeElement, keep = samePage && a && a !== document.body && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) ? a : null;
      const where = keep && keep.form && keep.form.hasAttribute('data-form') && keep.name ? { form: formId(el, keep.form), field: fieldId(keep.form, keep), v: keep.value, s: keep.selectionStart, e: keep.selectionEnd } : null;
      const stayed = !!keep && around(el, page, keep);
      if (!stayed) el.innerHTML = page;
      shownAt = here();
      putEdits(el, kept, stayed ? keep : null);
      // (the page changed too much to keep the box itself: the same box in the new page gets the words and the cursor)
      if (!stayed && where) { const f = findForm(el, where.form), box = f && findField(f, where.field); if (box) { if (box.value !== where.v && box.type !== 'checkbox' && box.type !== 'radio') box.value = where.v; try { box.focus({ preventScroll: true }); if (where.s != null) box.setSelectionRange(where.s, where.e); } catch (e) {} } }
      const list = APP.after; APP.after = []; list.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (APP.fitAll) APP.fitAll();
    };
    const qsSetup = APP.param('setup');
    if (qsSetup && r.name !== 'setup') { location.hash = '#setup/' + qsSetup; return; }
    APP.after = [];
    if (!APP.apiUrl() && r.name !== 'setup') return show(APP.views.connect());
    // the draft's TV board: the whole screen, no header or tabs, nobody signed in
    if (r.name === 'board') {
      document.body.classList.add('tv-on');
      // (a league with its public page off: the board needs its own link from the draft room, or a sign-in on this screen)
      if (b && b.private && !APP.state.token) APP.state.afterLogin = location.hash;
      el.innerHTML = b && b.private ? '<div class="tv"><div class="tv-shut"><h1>' + U.esc(U.deepGet(b, 'settings.league.name') || 'The League') + '</h1><p>This league’s page is only for its members. Open the TV Board Link from the commissioner’s draft room, or sign in on this screen.</p><a class="btn gold" href="#login">Sign In</a></div></div>'
        : b ? APP.views.board() : '<div class="tv"><div class="loading"><span class="spin"></span>Loading the league…</div></div>';
      shownAt = null; if (APP.fitAll) APP.fitAll(); return;
    }
    document.body.classList.remove('tv-on');
    if (!b && !OPEN[r.name]) return show(APP.state.err ? '<div class="err">' + U.esc(APP.state.err) + '</div><button class="btn gold" data-act="reload">Try Again</button>' : '<div class="loading"><span class="spin"></span>Loading the league…</div>');
    if (b && b.setup && r.name !== 'setup') return show(APP.title('Almost Ready') + '<p class="sub intro">This league hasn’t been created yet. In the spreadsheet, click League, then Set Up, to create it.</p>');
    APP.state.loginShown = false;
    if (!APP.state.token && !OPEN[r.name] && !(APP.publicOn() && PUBLIC[r.name])) {
      if (r.name !== 'login') APP.state.afterLogin = location.hash;
      APP.state.loginShown = true;
      return show(APP.views.login(r.name));
    }
    if (b && b.private) return show('<div class="loading"><span class="spin"></span>Loading the league…</div>');
    if (APP.state.me && APP.state.me.mustChange && r.name !== 'settings') return show(APP.views.mustChange());
    // Backup Mode with the app turned off: a note (and the public sheet, when there is one) instead, except for the
    // commissioner, who keeps the app to manage it
    if (b && b.backup && b.backup.on && !b.backup.app && !APP.isCommish() && !OPEN[r.name]) return show(APP.views.backupNote());
    const view = APP.views[r.name] || APP.views.home;
    let html;
    APP.state.title = ''; APP.state.pastWk = 0;
    APP.state.cta = APP.visitor() && !!PUBLIC[r.name] && !APP.onEspn();
    try { html = view.apply(null, r.args); if (fromFor(r)) html = html.replace(/^<a class="back"[^>]*>[\s\S]*?<\/a>/, ''); html = backFor(r, html) + html; } catch (e) { console.error(e); html = '<div class="err">This page had a problem: ' + U.esc(e.message) + '</div>'; }
    // (a page that starts with a back link instead, like a matchup or a team: the Sign In goes beside that link)
    if (APP.state.cta) { const m = /^<a class="back"[^>]*>[\s\S]*?<\/a>/.exec(html); if (m) html = '<div class="backrow">' + m[0] + ctaHtml() + '</div>' + html.slice(m[0].length); }
    APP.state.cta = false;
    show(html, APP.visitor() ? visitorSection(r.name) : SECTION[r.name] || (APP.MORE.indexOf(r.name) > -1 ? 'more' : r.name));
  };
  const unreadCount = () => { const u = (APP.state.me || {}).unread || {}; return (u.board || 0) + (u.dms || 0); };
  const dot = (n) => n ? '<span class="dot" aria-label="' + n + ' new">' + (n > 99 ? '99+' : n) + '</span>' : '';
  APP.frame = (inner, tab) => {
    const b = APP.state.boot, s = b && b.settings, P = C.product || {};
    const color = s ? s.brand.color : P.color;
    const logo = s ? s.brand.logo : P.logo;
    const name = s ? s.league.name : P.name || 'League';
    const signed = !!(APP.state.token && b && !b.setup && !b.private), visitor = !signed && APP.visitor(), VT = visitor ? APP.visitorTabs() : null;
    const n = signed && !(s && s.league.mode === 'espn') ? unreadCount() : 0;
    const wk = b && b.week, draftLive = b && b.draft && b.draft.status === 'live';
    // (a league with its public page off shows only its name until someone signs in, so no week either; before the
    // draft it's the preseason, and This Week's tab says so too: see APP.homeTab)
    const title = !b || b.setup || b.private ? '' : draftLive ? 'Draft' : b.preseason ? 'Preseason' : wk && wk.shown ? 'Week ' + wk.shown : APP.seasonOver() ? 'Season Over' : 'Offseason';
    const ht = APP.homeTab(), nameOf = (t) => t[0] === 'home' && ht ? ht[0] : t[1], iconOf = (t) => APP.icon(t[0] === 'home' && ht ? ht[1] : t[2]);
    const updated = b && b.at && !b.private ? 'Updated ' + APP.ago(b.at) : '';
    const cur = (t) => tab === t ? ' aria-current="page"' : '';
    const desk = signed ? '<nav class="desk-nav" aria-label="Pages">' + DESK.map(t => '<a href="#' + t[0] + '"' + cur(t[0]) + '>' + nameOf(t) + (t[0] === 'messages' ? dot(n) : '') + '</a>').join('') + '</nav>'
      : visitor ? '<nav class="desk-nav" aria-label="Pages">' + VT.map(t => '<a href="#' + t[0] + '"' + cur(t[0]) + '>' + nameOf(t) + '</a>').join('') + '</nav>' : '';
    const bar = visitor ? '<nav class="tabbar" aria-label="Pages">' + VT.map(t => '<a href="#' + t[0] + '"' + (tab === t[0] ? ' aria-current="page"' : '') + '>' + iconOf(t) + nameOf(t) + '</a>').join('') + '</nav>'
      : signed ? '<nav class="tabbar" aria-label="Pages">' + TABS.map(t => '<a href="#' + t[0] + '"' + (tab === t[0] || (t[0] === 'more' && tab === 'messages') ? ' aria-current="page"' : '') + '>' + iconOf(t) + nameOf(t) + (t[0] === 'more' ? dot(n) : '') + '</a>').join('') + '</nav>' : '';
    const bk = b && b.backup, boss = APP.isCommish();
    const banner = APP.demo && APP.demoBar ? APP.demoBar() : APP.demo ? '<div class="banner"><p><span>A demo with a made-up league. Nothing you change is saved.</span>' + (P.docsUrl ? '<a href="' + U.esc(P.docsUrl) + '" target="_blank" rel="noopener">Set Up Your Own League</a>' : '') + '</p></div>'
      : APP.state.err && b ? '<div class="banner"><p><span>Couldn’t reach the league. Showing the scores from ' + U.esc(U.when(b.at)) + '.' + (boss && !APP.onEspn() ? ' If this lasts, you can run the league from your spreadsheet’s Backup Mode tab.' : '') + '</span><button type="button" data-act="reload">Try Again</button></p></div>'
      // the public page in Backup Mode, with the app still running (turned off, the Backup Mode note says it all)
      : visitor && bk && bk.on && bk.app && !APP.state.loginShown ? '<div class="banner bk"><p><span>Backup Mode: the commissioner is running the league from a spreadsheet for now, so moves are paused.</span></p></div>'
      // Backup Mode: everyone sees that moves are paused; the commissioner gets a way to it
      : bk && bk.on && signed && (bk.app || boss) && !(boss && /^#commish\/backup/.test(location.hash)) ? '<div class="banner bk"><p><span>' + (boss ? 'Backup Mode is on: you’re running the league from the spreadsheet.' : 'Backup Mode: the commissioner is running the league from a spreadsheet for now, so moves are paused.') + '</span>' +
        (boss ? '<a href="#commish/backup">Backup Mode</a>' : bk.url ? '<a href="' + U.esc(bk.url) + '" target="_blank" rel="noopener">Public Sheet</a>' : '') + '</p></div>' : '';
    const short = (s && s.brand.appName) || P.shortName || name;
    APP.onScreen(APP.fitBrand);
    return '<header class="top"><div class="top-in"><a class="brand" href="#home" aria-label="' + U.esc(name) + ' home"><img class="lg" alt="" src="' + U.esc(LH.brand.dataUrl(logo, color)) + '">' +
      '<div class="wordmark" data-full="' + U.esc(name) + '" data-short="' + U.esc(short) + '">' + U.esc(name) + '<span>Fantasy Football' + (s && s.league.season ? ' ’' + String(s.league.season).slice(-2) : '') + '</span></div></a>' + desk +
      // (a demo on a website says so with a small tag on the week's line)
      (title ? '<div class="status" id="status" aria-live="polite">' + (APP.demoTag ? '<span class="st-row"><span class="demo-tag">' + U.esc(APP.demoTag) + '</span><b>' + U.esc(title) + '</b></span>' : '<b>' + U.esc(title) + '</b>') + '<small>' + U.esc(updated) + '</small></div>' : '<div class="status"></div>') +
      (b && !b.setup ? '<button class="refresh' + (APP.state.busy ? ' busy' : '') + '" type="button" data-act="reload" aria-label="Refresh">' + APP.icon('refresh') + '</button>' : '') + '</div></header>' +
      banner + '<main id="main">' + inner + '</main>' + bar;
  };
  APP.paintStatus = () => { const btn = document.querySelector('.refresh'); if (btn) btn.classList.add('busy'); };
  // The league's name fits the header: narrower letters, then smaller ones, then the short name
  APP.fitBrand = () => {
    const w = document.querySelector('.wordmark'); if (!w || !w.firstChild) return;
    const full = w.getAttribute('data-full') || '', short = w.getAttribute('data-short') || full;
    w.firstChild.nodeValue = full; w.style.fontSize = ''; w.style.fontStretch = '';
    // measured exactly: a name that's part of a pixel too wide already loses its last letters to "..."
    const fits = () => { const r = document.createRange(); r.selectNodeContents(w.firstChild); return r.getBoundingClientRect().width <= w.getBoundingClientRect().width + 0.05; };
    if (fits()) return;
    let stretch = 125, size = parseFloat(getComputedStyle(w).fontSize);
    while (!fits() && stretch > 80) { stretch -= 3; w.style.fontStretch = stretch + '%'; }
    while (!fits() && size > 14) { size -= 0.5; w.style.fontSize = size + 'px'; }
    if (!fits() && short !== full) { w.firstChild.nodeValue = short; w.style.fontSize = ''; w.style.fontStretch = ''; }
  };
  window.addEventListener('resize', () => { clearTimeout(APP._fitB); APP._fitB = setTimeout(APP.fitBrand, 120); });
  // A page's title with its note under it, and a section heading with its note under it (a list of notes is a line each)
  // A list in plain English, with the Oxford comma: "a", "a and b", "a, b, and c"
  APP.and = (list) => { const a = (list || []).filter(Boolean).map(String); return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]; };
  // The public page's Sign In: the button, with a small "Managers" before it where there's room
  const ctaHtml = () => '<div class="cta"><span>Managers</span><a class="btn sm gold" href="#login">Sign In</a></div>';
  const cta = () => { if (!APP.state.cta) return ''; APP.state.cta = false; return ctaHtml(); };
  const notes = (note) => { const n = [].concat(note || []).filter(Boolean).map(U.esc).join('<br>'); return n ? '<p class="lede">' + n + '</p>' : ''; };
  // (on the public page, the first title also gets the Sign In for managers, in the empty space at its right)
  APP.title = (h, note) => { const c = cta(); return '<div class="ph' + (c ? ' has-cta' : '') + '"><h1>' + U.esc(h) + '</h1>' + c + notes(note) + '</div>'; };
  // A team's own page starts with its logo beside its name, with a note under the name
  // (its Sign In, on the public page, goes beside the back link above it, so a long team name keeps the whole line)
  APP.head = (logo, h, note) => '<div class="tw th">' + logo + '<div><h1>' + U.esc(h) + '</h1>' + notes(note) + '</div></div>';
  APP.section = (h, note, tag) => '<div class="sh"><' + (tag || 'h2') + (tag === 'h3' ? ' class="subhead"' : '') + '>' + U.esc(h) + '</' + (tag || 'h2') + '>' + notes(note) + '</div>';

  // ---- Clicks: data-go="#page" moves, data-act="name" runs APP.actions[name](element)
  document.addEventListener('click', (e) => {
    const go = e.target.closest('[data-go]');
    // (data-from="#team|My Team": the page it opens gets a back link to where you came from)
    if (go) {
      e.preventDefault();
      const to = go.getAttribute('data-go'), from = go.getAttribute('data-from');
      if (from) { const f = from.split('|'), page = to.replace(/^#/, '').split('/')[0]; (APP.state.froms = APP.state.froms || {})[page] = { href: f[0], label: f[1] }; APP.state.fromJust = page; }
      APP.go(to); return;
    }
    const act = e.target.closest('[data-act]');
    if (act && APP.actions[act.getAttribute('data-act')]) { e.preventDefault(); APP.actions[act.getAttribute('data-act')](act, e); }
  });
  document.addEventListener('submit', (e) => {
    const f = e.target.closest('form[data-form]');
    if (f && APP.forms[f.getAttribute('data-form')]) { e.preventDefault(); APP.forms[f.getAttribute('data-form')](f); }
  });
  document.addEventListener('change', (e) => { const c = e.target.closest('[data-change]'); if (c && APP.actions[c.getAttribute('data-change')]) APP.actions[c.getAttribute('data-change')](c, e); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && APP.closeDialog) APP.closeDialog(); });
  APP.forms = {};
  APP.actions.reload = () => APP.refresh();

  // ---- The demo: answers from the made-up league kept in the page (demo-data.js); changes aren't saved
  APP.demoAnswer = (req) => {
    const D = window.LH_DEMO || { answers: {} }, A = D.answers || {}, a = req.a, copy = (x) => JSON.parse(JSON.stringify(x));
    const ok = (x) => Promise.resolve(Object.assign({ ok: true }, copy(x)));
    if (a === 'boot') return ok(Object.assign({}, A.boot, { at: Date.now() }));
    if (a === 'login' || a === 'me') return ok({ token: 'demo', me: (A.me || {}).me });
    if (a === 'dm') return ok({ with: req.with, msgs: (D.dms || {})[req.with] || [] });
    // (the demo's moves are the ones it was built with, all on one page)
    if (a === 'activity') return ok({ page: 1, pages: 1, tx: (A.boot || {}).tx || [], players: {} });
    if (a === 'week') return (D.weeks || {})[req.week] ? ok(D.weeks[req.week]) : Promise.resolve({ ok: false, error: 'That week isn’t in this demo.' });
    if (a === 'players') {
      let list = D.players || [];
      if (req.pos) list = list.filter(p => p.pos === req.pos);
      if (req.q) list = list.filter(p => p.n.toLowerCase().indexOf(String(req.q).toLowerCase()) > -1);
      if (req.show !== 'all') list = list.filter(p => p.status === 'free' || p.status === 'waivers');
      list = list.slice().sort((x, y) => (U.num(y.proj) - U.num(x.proj)) || (U.num(y.own) - U.num(x.own)));
      return ok({ players: list.slice(0, 80) });
    }
    if (a === 'logout') return ok({});
    if (A[a]) return ok(A[a]);
    return Promise.resolve({ ok: false, error: 'This is a demo, so changes aren’t saved. Set up your own league to try everything for real.' });
  };

  // ---- Start
  APP.start = () => {
    if (APP.demo && !window.LH_ENGINE && !APP.state.token && !(window.LH_DEMO || {}).visitor) { APP.state.token = 'demo'; APP.state.me = ((window.LH_DEMO || {}).answers || {}).me ? window.LH_DEMO.answers.me.me : null; }
    const saved = APP.load('boot');
    if (saved && saved.ok) { APP.state.boot = saved; APP.state.me = APP.load('me'); }
    APP.render();
    APP.refresh(true);
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || window.LH_TEST_SW) && !APP.selfHosted && !APP.demo) {
      const sw = navigator.serviceWorker, had = !!sw.controller;
      // A new version of the app shows up the first time it's opened: when it takes over, the page loads again, once
      // (not while someone is typing or has a box open: then it shows the next time the app is opened)
      sw.addEventListener('controllerchange', () => {
        if (!had || APP._swReloaded) return;
        const el = document.activeElement, typing = el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el.value || '').length;
        if (typing || document.querySelector('.dlg')) return;
        APP._swReloaded = true; location.reload();
      });
      // ...and an app left open on a phone looks for a new version each time it comes back to the front
      sw.register('sw.js').then(reg => { document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }); }).catch(() => {});
    }
  };
  const once = () => { if (APP._started) return; APP._started = true; APP.start(); };
  document.addEventListener('DOMContentLoaded', once);
  if (document.readyState !== 'loading') setTimeout(once, 0);
})();

;
/*
 * The app, part 2: shared pieces, in the same look as the league site. Icons, dialogs, short messages, team logos,
 * manager names, player lines ("245 YDS, 2 TD"), game lines ("@JAX 17-24 Q3 4:12"), injury tags, and buttons that show
 * they're working.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP;
  const esc = U.esc;
  APP.esc = esc;

  const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const I = {
    week: '<rect x="3" y="5" width="18" height="14" rx="2" ' + S + '/><path d="M12 5v14M3 12h4M17 12h4" ' + S + '/>',
    team: '<circle cx="12" cy="8" r="4" ' + S + '/><path d="M4 21c1-4 4-6 8-6s7 2 8 6" ' + S + '/>',
    players: '<circle cx="10.5" cy="10.5" r="6.5" ' + S + '/><path d="M15.5 15.5L21 21" ' + S + '/>',
    standings: '<path d="M8 6h13M8 12h13M8 18h13" ' + S + '/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" ' + S + '/>',
    points: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" ' + S + '/>',
    playoffs: '<path d="M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5" ' + S + '/>',
    money: '<path d="M12 2v20" ' + S + '/><path d="M17 6.5c0-1.9-2.2-3-5-3s-5 1.3-5 3.3c0 4.7 10 2.4 10 7.3 0 2-2.2 3.4-5 3.4s-5.2-1.2-5.2-3.2" ' + S + '/>',
    league: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" ' + S + '/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" ' + S + '/>',
    messages: '<path d="M4 5h16v11H8l-4 4z" ' + S + '/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
    draft: '<rect x="5" y="4" width="14" height="17" rx="2" ' + S + '/><path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3" ' + S + '/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66" ' + S + '/><path d="M20 4v5h-5" ' + S + '/>',
    close: '<path d="M6 6l12 12M18 6L6 18" ' + S + '/>',
    back: '<path d="M15 6l-6 6 6 6" ' + S + '/>',
    chev: '<path d="M9 6l6 6-6 6" ' + S + ' stroke-width="2.2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" ' + S + '/>',
    up: '<path d="M6 15l6-6 6 6" ' + S + ' stroke-width="2.4"/>',
    down: '<path d="M6 9l6 6 6-6" ' + S + ' stroke-width="2.4"/>',
    send: '<path d="M4 12l16-8-6 16-3-7z" ' + S + '/>',
    check: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M8 12.5l2.6 2.6L16 9.5" ' + S + '/>',
    info: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M12 11v5M12 7.6v.01" ' + S + ' stroke-width="2.4"/>',
    clear: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="var(--panel)" stroke-width="2.2" stroke-linecap="round"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2" ' + S + '/><path d="M8 21h8M12 17v4" ' + S + '/>',
    // (This Week's tab when the season is over, and before the next one starts)
    flag: '<path d="M5 21V3.5" ' + S + '/><path d="M5 4h13l-3 4.5 3 4.5H5" ' + S + '/>',
    clock: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M12 7v5l3.5 2" ' + S + '/>'
  };
  APP.icon = (n, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + (I[n] || '') + '</svg>';
  APP.back = (href, label) => '<a class="back" href="' + href + '">' + APP.icon('back') + esc(label) + '</a>';

  // ---- Numbers, like the league site: "103.7", "1,181.3", "$250"
  // Points use the league's decimal places (1 unless it picked 2). Points scored are never rounded up; projections and
  // averages go to the nearest. A projection that has caught up with the points scored (his game is over) shows the
  // same number, so a finished 12.38 never reads "Proj. 12.4" beside "12.3".
  let decOf = null, dec = 1;
  APP.dec = () => { const b = APP.state.boot; if (b !== decOf) { decOf = b; dec = Number(U.deepGet(b, 'settings.scoring.decimals')) === 2 ? 2 : 1; } return dec; };
  APP.pts = (x) => U.pts(x, APP.dec());
  APP.projPts = (x, actual) => actual != null && Math.abs(U.num(x) - U.num(actual)) < 1e-6 ? APP.pts(actual) : U.pts(x, APP.dec(), true);
  // how far apart two scores are, from the numbers as shown
  APP.ptsGap = (a, b) => U.pts(U.floorTo(a, APP.dec()) - U.floorTo(b, APP.dec()), APP.dec(), true);
  APP.money = (x, signed) => {
    const n = Math.round((Number(x) || 0) * 100) / 100, a = Math.abs(n);
    const s = '$' + a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
    if (signed) return (n < 0 ? '−' : n > 0 ? '+' : '') + s;
    return (n < 0 ? '−' : '') + s;
  };
  APP.plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  APP.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  APP.ago = (ms) => {
    if (!ms) return '';
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';
    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  // ---- Messages and dialogs
  // A message that slides up from the bottom (above the tabs): wide enough to read, left-aligned, with an icon.
  // It stays longer when it says more; tapping it closes it.
  APP.toast = (msg, kind) => {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const text = String(msg || ''), bad = kind === 'error' || (!kind && /n’t|not |can’t|isn’t|wasn’t|couldn’t|only |already|too many|try again|stays put|until next week/i.test(text));
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' warn' : ''); t.setAttribute('role', bad ? 'alert' : 'status');
    t.innerHTML = APP.icon(bad ? 'info' : 'check', 'ti') + '<span>' + esc(text) + '</span>';
    t.addEventListener('click', () => t.remove());
    document.body.appendChild(t);
    setTimeout(() => t.remove(), Math.min(9000, 3200 + text.length * 45));
  };
  APP.dialog = (title, body, opts) => {
    APP.closeDialog();
    const d = document.createElement('div'); d.id = 'dlg';
    d.innerHTML = '<div class="dlg-bg" data-act="closeDialog"></div><div class="dlg' + (opts && opts.cls ? ' ' + opts.cls : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" tabindex="-1">' +
      '<button class="pc-x" type="button" data-act="closeDialog" aria-label="Close">' + APP.icon('close') + '</button><h2>' + esc(title) + '</h2>' + body + '</div>';
    document.body.appendChild(d); document.body.style.overflow = 'hidden';
    const f = d.querySelector('input:not([type=hidden]),select,textarea');
    if (f && !(opts && opts.noFocus)) setTimeout(() => f.focus(), 30); else d.querySelector('.dlg').focus({ preventScroll: true });
    return d.querySelector('.dlg');
  };
  APP.closeDialog = () => { const d = document.getElementById('dlg'); if (d) d.remove(); document.body.style.overflow = ''; };
  APP.actions.closeDialog = () => APP.closeDialog();
  // "Are you sure?" in plain words; resolves true or false
  APP.confirm = (title, text, yes, danger) => new Promise(resolve => {
    APP.dialog(title, '<p>' + text + '</p><div class="btns"><button class="btn ' + (danger ? 'danger' : 'gold') + '" id="dlgYes">' + esc(yes || 'Yes') + '</button><button class="btn" id="dlgNo">Cancel</button></div>', { noFocus: true });
    document.getElementById('dlgYes').onclick = () => { APP.closeDialog(); resolve(true); };
    document.getElementById('dlgNo').onclick = () => { APP.closeDialog(); resolve(false); };
  });
  // Runs a request with the button showing it's working; shows the result (or the plain error) and refreshes
  APP.run = (btn, a, body, ok) => {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; }
    // (a save that worked: the form's changes are saved, so the page can show what the league has now)
    return APP.api(a, body).then(r => { if (btn && btn.form && APP.saved) APP.saved(btn.form); if (ok !== false) APP.toast(typeof ok === 'string' ? ok : (r.message || 'Done.')); return APP.refresh(true).then(() => r); })
      .catch(e => { APP.toast(e.message); throw e; })
      .finally(() => { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } });
  };
  APP.formData = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = v; }); return o; };

  // ---- Teams, managers and logos
  // A team's logo; without one (or if its picture doesn't load) its initials fill the same space, so names line up
  APP.logo = (team, cls) => {
    const b = APP.state.boot, s = b.settings, B = LH.brand, t = typeof team === 'string' ? APP.team(team) : (team || {});
    const c = 'tl' + (cls ? ' ' + cls : ''), lg = t.logo;
    const initials = '<span class="' + c + ' tlx" aria-hidden="true">' + esc(B.initials(t.name)) + '</span>';
    if (!lg) return cls === 'xs' ? '' : initials;
    let src = '';
    if (lg.type === 'stored') src = darkSrc(t.id, (APP.state.logos || {})[t.id] || '');
    else src = B.dataUrl(lg, s.brand.color);
    if (!src) return cls === 'xs' ? '' : initials;
    const fb = cls === 'xs' ? 'this.remove()' : 'var s=document.createElement(\'span\');s.className=\'' + c + ' tlx\';s.setAttribute(\'aria-hidden\',\'true\');s.textContent=this.getAttribute(\'data-i\');this.replaceWith(s)';
    return '<img class="' + c + '" src="' + esc(src) + '" alt="" loading="lazy" data-i="' + esc(B.initials(t.name)) + '"' + (lg.type === 'stored' ? ' data-lg="' + esc(t.id) + '"' : '') + ' onerror="' + fb + '">';
  };
  // ---- Logos on a plain white square: in dark mode the white square would stand out, so it comes out. The near-white
  // reached from the logo's edges turns clear, and the light pixels at the logo's own edge keep only the part that
  // isn't white. Only logos whose edges are nearly all white change, and only if what's left shows up on a dark page.
  // Kept on this device, so the right one shows at once.
  const DARK_KEY = 'lh_logos_dark_v1', sig = (src) => src.length + ':' + src.slice(-48), darkDone = {};
  let darkSaved = {};
  try { darkSaved = JSON.parse(localStorage.getItem(DARK_KEY) || '{}') || {}; } catch (e) { darkSaved = {}; }
  APP.isDark = () => { const t = document.documentElement.getAttribute('data-theme'); return t ? t === 'dark' : !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches); };
  const darkSrc = (id, src) => { if (!src || !APP.isDark()) return src; const d = darkDone[id] || darkSaved[id]; return d && d.sig === sig(src) && d.url ? d.url : src; };
  const unwhite = (src, cb) => {
    const img = new Image();
    img.onload = () => {
      let out = '';
      try {
        const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const cx = cv.getContext('2d');
        cx.drawImage(img, 0, 0, N, N);
        const im = cx.getImageData(0, 0, N, N), a = im.data;
        const light = (q, t) => a[q + 3] > 128 && a[q] >= t && a[q + 1] >= t && a[q + 2] >= t;
        const edge = [];
        for (let k = 0; k < N; k++) edge.push(k, (N - 1) * N + k, k * N, k * N + N - 1);
        if (edge.filter(e => light(e * 4, 236)).length / edge.length >= 0.7) {
          const bg = new Uint8Array(N * N), st = edge.slice();
          let cut = 0;
          while (st.length) {
            const p = st.pop(); if (bg[p] || !light(p * 4, 250)) continue;
            bg[p] = 1; cut++;
            const x = p % N, y = (p / N) | 0;
            if (x) st.push(p - 1); if (x < N - 1) st.push(p + 1); if (y) st.push(p - N); if (y < N - 1) st.push(p + N);
          }
          for (let p = 0; p < N * N; p++) {
            const q = p * 4, x = p % N, y = (p / N) | 0;
            if (bg[p]) { a[q + 3] = 0; continue; }
            if (!((x && bg[p - 1]) || (x < N - 1 && bg[p + 1]) || (y && bg[p - N]) || (y < N - 1 && bg[p + N])) || !light(q, 150)) continue;
            const al = Math.min(1, 1.6 * Math.max(255 - a[q], 255 - a[q + 1], 255 - a[q + 2]) / 255);
            for (let i = 0; i < 3; i++) a[q + i] = Math.max(0, Math.min(255, Math.round((a[q + i] - (1 - al) * 255) / Math.max(al, 0.01))));
            a[q + 3] = Math.round(a[q + 3] * al);
          }
          let vis = 0, tot = 0;
          for (let p = 0; p < N * N; p++) { const q = p * 4; if (a[q + 3] < 128) continue; tot++; if (0.2126 * a[q] + 0.7152 * a[q + 1] + 0.0722 * a[q + 2] > 70) vis++; }
          if (cut > N * N * 0.08 && tot && vis / tot > 0.3) { cx.putImageData(im, 0, 0); out = cv.toDataURL('image/png'); }
        }
      } catch (e) { out = ''; }
      cb(out);
    };
    img.onerror = () => cb('');
    img.src = src;
  };
  APP.fixLogos = () => Object.keys(APP.state.logos || {}).forEach(id => {
    const src = APP.state.logos[id], sg = src && sig(src);
    if (!src || (darkDone[id] && darkDone[id].sig === sg)) return;
    darkDone[id] = { sig: sg, url: '' };
    unwhite(src, url => {
      darkDone[id] = { sig: sg, url };
      try { const keep = {}; Object.keys(darkDone).forEach(k => { if (darkDone[k].url) keep[k] = darkDone[k]; }); localStorage.setItem(DARK_KEY, JSON.stringify(keep)); } catch (e) {}
      APP.swapLogos();
    });
  });
  // Every team logo on the page shows the right picture for light or dark mode
  APP.swapLogos = () => {
    document.querySelectorAll('img[data-lg]').forEach(im => {
      const id = im.getAttribute('data-lg'), u = darkSrc(id, (APP.state.logos || {})[id] || '');
      if (u && im.getAttribute('src') !== u) im.setAttribute('src', u);
    });
    document.querySelectorAll('img[data-nfl]').forEach(im => { const u = APP.nflSrc(im.getAttribute('data-nfl')); if (im.getAttribute('src') !== u) im.setAttribute('src', u); });
  };
  if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: light)'); if (mq.addEventListener) mq.addEventListener('change', () => APP.swapLogos()); }
  APP.mname = (n) => esc(n || '');
  APP.mgr = (team) => { const t = APP.team(team); return t.manager ? '<div class="mg">' + esc(t.manager) + '</div>' : ''; };
  APP.manager = APP.mgr;
  APP.teamCell = (team, cls) => '<div class="tw">' + APP.logo(team, cls || 'sm') + '<div><div class="tn">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div>';

  // ---- Players
  APP.player = (id) => (APP.state.boot.players || {})[id] || (APP.state.extraPlayers && APP.state.extraPlayers[id]) || ((APP.state.me || {}).players || {})[id] || { n: 'Player ' + id, pos: '', tm: '' };
  // The same, with its id (for pictures)
  APP.playerWithId = (id) => Object.assign({ id: Number(id) }, APP.player(id));
  APP.pos = (pos) => LH.settings.posLabel(APP.settings(), pos);
  APP.slot = (key) => LH.settings.slotLabel(APP.settings(), key);
  APP.isDef = (p) => p && (p.pos === 'DST' || p.pos === 'DEF' || /D\/ST$/.test(String(p.n || '')));
  const INJ = { O: 'Out', D: 'Doubtful', Q: 'Questionable', IR: 'Injured Reserve', SSPD: 'Suspended', DTD: 'Day to Day' };
  // Every injury tag is red (Q, D, O, IR, SSPD alike)
  APP.injTag = (inj) => inj ? '<span class="inj" title="' + esc(INJ[inj] || inj) + '">' + esc(inj === 'SSPD' ? 'SUSP' : inj) + '</span>' : '';
  // A player's picture in a round frame (his NFL team's logo for a defense); ESPN's pictures have no background
  // big: true for the player card's picture, 'xl' for the TV pick pop-up's
  APP.photoUrl = (p, big) => {
    if (!p) return '';
    const xl = big === 'xl';
    if (APP.isDef(p)) return p.tm ? APP.nflSrc(p.tm, xl ? 300 : big ? 152 : 80) : '';
    return Number(p.id) > 0 ? 'https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/' + Number(p.id) + '.png&w=' + (xl ? 350 : big ? 208 : 110) + '&h=' + (xl ? 254 : big ? 152 : 80) : '';
  };
  APP.photo = (p, cls, big) => { const u = APP.photoUrl(p, big); return '<span class="phc' + (APP.isDef(p) ? ' def' : '') + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>'; };
  // An NFL team's logo from ESPN's image server (ESPN's dark-page versions in dark mode, so the Giants and Jets show up)
  APP.nflSrc = (tm, px) => 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/' + (APP.isDark() ? '500-dark' : '500') + '/' + String(tm).toLowerCase() + '.png&w=' + (px || 40) + '&h=' + (px || 40);
  // The small one after a player's name
  APP.nflLogo = (tm, cls) => { if (!tm || tm === 'FA') return ''; return '<img class="nfl' + (cls ? ' ' + cls : '') + '" src="' + esc(APP.nflSrc(tm)) + '" data-nfl="' + esc(tm) + '" alt="' + esc(tm) + '" title="' + esc(tm) + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">'; };
  APP.injName = (inj) => INJ[inj] || inj;
  APP.injShort = (inj) => inj === 'SSPD' ? 'SUSP' : inj;
  // A player's injury report from ESPN (status, injury, estimated return), read straight from ESPN by the browser
  const injAsk = {};
  APP.injuryReport = (id) => injAsk[id] || (injAsk[id] = fetch('https://site.api.espn.com/apis/common/v3/sports/football/nfl/athletes/' + Number(id))
    .then(r => r.ok ? r.json() : null).then(d => {
      const i = d && d.athlete && (d.athlete.injuries || [])[0], x = (i && i.details) || {};
      return i && i.status && i.status !== 'Active' ? { status: i.status, type: x.type && x.type !== 'Not Specified' ? x.type : '', back: x.returnDate || '' } : null;
    }).catch(() => null));
  // A player's season so far: ESPN's actual stats added up, in this league's scoring, and his average a game
  const seaAsk = {};
  APP.seasonLine = (id) => {
    if (seaAsk[id]) return seaAsk[id];
    const s = APP.settings(), yr = Number(s.league.season);
    const filter = { filterIds: { value: [Number(id)] }, filterStatsForSourceIds: { value: [0] }, filterStatsForSplitTypeIds: { value: [0] }, filterStatsForExternalIds: { value: [yr] } };
    return (seaAsk[id] = fetch('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + yr + '/players?view=kona_player_info', { headers: { 'X-Fantasy-Filter': JSON.stringify(filter) } })
      .then(r => r.ok ? r.json() : null).then(d => {
        const x = (d || [])[0], st = x && (x.stats || []).filter(z => Number(z.statSourceId) === 0 && Number(z.statSplitTypeId) === 0 && Number(z.seasonId) === yr)[0];
        if (!st || !st.stats) return null;
        // the season's stats added up (a defense's tiers as ESPN counts them: games in each tier)
        const pts = LH.scoring.points(st.stats, s.scoring, true), gp = Number(st.stats[210]) || 0;
        return { sp: pts, sa: gp ? U.round(pts / gp, 2) : null };
      }).catch(() => null));
  };
  APP.short = (n, pos) => { n = String(n || ''); if (pos === 'DST') return n.replace(/\s*D\/ST$/, ''); const p = n.split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : n; };
  // The player's NFL game this week, like the league site: { o: '@JAX', t: 'Sun 1:00 PM', s: 'pre'|'in'|'post', d: 'Q3 4:12', sc: [17, 24] }, 'BYE', or null
  APP.nflGame = (tm) => {
    const b = APP.state.boot, games = (b.nfl || {}).games || {};
    if (!tm || tm === 'FA') return null;
    const g = games[tm];
    // (no week on: the preseason, or after the season, there are no games, so nobody is "on a bye")
    if (!g) return b.week && b.week.shown ? 'BYE' : null;
    // (a game the NFL hasn't given a time yet: its day, then TBD)
    return { o: (g.home ? 'vs ' : '@') + g.opp, t: g.tbd ? U.when(g.at).replace(/,?\s*\d{1,2}:\d\d\s*[AP]M$/, '') + ' TBD' : U.when(g.at), s: g.s, d: g.s === 'post' && !g.d ? 'Final' : g.d, sc: g.sc };
  };
  const units = (list, sep) => list.filter(Boolean).map(u => '<span class="nw">' + esc(u) + '</span>').join(sep);
  // "Sun 1:00 PM @JAX" before the game, "17-24 Q3 4:12 @JAX" during it, "17-24 Final @JAX" after it (his team's
  // score first)
  APP.gameLine = (g) => {
    if (typeof g === 'string' && g !== 'BYE') g = APP.nflGame(g);
    if (!g || g === 'BYE') return g ? 'Bye' : '';
    if (g.s === 'pre') return units([g.t, g.o], ' ');
    const score = g.sc && (g.s === 'in' || /^Final/.test(g.d || '')) ? g.sc[0] + '-' + g.sc[1] : '';
    return units([score, g.d, g.o], ' ');
  };
  // The stat line once a player has played: QB "245 YDS, 2 TD, 1 INT"; RB/WR/TE "82 YDS, 1 TD"; K "3/3 FG, 2/2 XP"; DEF "245 YA, 2 SACK, 1 INT"
  APP.statLine = (pos, x) => {
    if (!x) return '';
    const v = (id) => Number(x[id]) || 0;
    const yds = (n, unit) => { n = Math.round(n * 10) / 10; return (n < 0 ? '−' + Math.abs(n) : n) + ' ' + (unit || 'YDS'); };
    const out = [];
    if (pos === 'DST') { if (x[127] != null) out.push(yds(v(127), 'YA')); if (v(99)) out.push(v(99) + ' SACK'); if (v(95)) out.push(v(95) + ' INT'); if (v(96)) out.push(v(96) + ' FR'); if (x[120] != null && v(120) === 0) out.push('0 PA'); }
    else if (pos === 'K') { if (v(84)) out.push(v(83) + '/' + v(84) + ' FG'); if (v(87)) out.push(v(86) + '/' + v(87) + ' XP'); }
    else if (pos === 'QB') { out.push(yds(v(3))); if (v(4)) out.push(v(4) + ' TD'); if (v(20)) out.push(v(20) + ' INT'); if (v(25)) out.push(v(25) + ' RUSH TD'); }
    else { out.push(yds(v(24) + v(42))); if (v(25) + v(43)) out.push((v(25) + v(43)) + ' TD'); }
    return units(out, ', ');
  };
  // Under a player's points: his projection before the game, the live projection during it, "Final" after it
  APP.projNum = (p) => p.started && Number(p.r) > 0 ? LH.live.player(p) : U.num(p.p);
  // Joins a line's pieces with commas, but never right after a period ("Sam T. 4-7, 9th", not "Sam T., 4-7, 9th")
  APP.joinLine = (parts) => parts.filter(Boolean).reduce((out, x, i) => out + (i ? (/\.$/.test(out) ? ' ' : ', ') : '') + x, '');
  APP.projLine = (p) => p.started ? (Number(p.r) > 0 ? 'Proj. ' + APP.projPts(LH.live.player(p), p.a) : 'Final') : 'Proj. ' + APP.projPts(p.p || 0);
})();

;
/*
 * The app, part 3: This Week (Top Scores and every matchup, in the league site's own look), a matchup with both
 * lineups side by side and the win probability, the player card, and another team's roster.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, V = LH.live, esc = U.esc;
  const NFL = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears',
    CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans',
    IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders',
    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets',
    PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans',
    WSH: 'Washington Commanders', FA: 'Free Agent' };
  APP.NFL = NFL;
  // Matchup colors, the same six as the league site: your own matchup is first and black (yellow in dark mode), then
  // (in the playoffs) the bracket's games, then the rest, each in schedule order; signed out, no matchup is yours
  const COLORS = ['var(--mc-black)', '#cc0000', '#3d85c6', '#6aa84f', '#8e7cc3', '#e69138'];
  const ordered = () => {
    const my = APP.myTeam(), games = (APP.state.boot.games || []).slice();
    const group = (g) => my && (g.a === my || g.b === my) ? 0 : g.kind && g.kind !== 'regular' && g.kind !== 'consolation' ? 1 : 2;
    return games.map((g, i) => ({ g, i })).sort((x, y) => group(x.g) - group(y.g) || x.i - y.i).map(x => x.g);
  };
  APP.orderedGames = ordered;
  const KIND = { final: 'Championship', third: 'Third Place', bracket: 'Playoffs', consolation: 'Consolation' };
  // The playoff round a week is in ("Quarterfinals", "Semifinals"; the last one is the league's own name for its title
  // game, like "Super Bowl"), or '' for a regular season week
  APP.champName = () => APP.settings().league.champLabel || 'Championship';
  // (a round of two weeks says which one: "Semifinals, Week 2 of 2")
  APP.roundOf = (w) => { const b = APP.state.realBoot || APP.state.boot, br = b && b.bracket; return (br && br.rounds.filter(x => x.weeks.indexOf(Number(w)) > -1)[0]) || null; };
  APP.roundName = (w) => {
    const r = APP.roundOf(w), n = r ? r.weeks.length : 0;
    return r ? (r.name === 'Championship' ? APP.champName() : r.name) + (n > 1 ? ', Week ' + (r.weeks.indexOf(Number(w)) + 1) + ' of ' + n : '') : '';
  };
  // "Matchups" with its note, and in the playoffs a Playoff Bracket button at the right, as tall as both lines
  APP.matchupsHead = (playoff, from) => {
    const b = APP.state.realBoot || APP.state.boot, head = APP.section('Matchups', 'Click matchup for further details');
    if (!playoff || !(b && b.bracket)) return head;
    return '<div class="sh-row">' + head + '<a class="btn sh-btn" href="#playoffs" data-go="#playoffs" data-from="' + esc(from) + '">' + APP.icon('playoffs') + 'Playoff Bracket</a></div>';
  };
  const NBSP = ' ';

  const score = (id) => (APP.state.boot.scores || {})[id] || { actual: 0, proj: 0, starters: [], bench: [] };
  // A matchup's link: this week's, or (on a past week's page) that week's
  const mHref = (a, b) => (APP.state.pastWk ? '#wm/' + APP.state.pastWk + '/' : '#m/') + esc(a) + (b ? '/' + esc(b) : '');
  // A team is final once every starter's game is over (or the week has been closed)
  const isDone = (sc) => !!sc.final || !!sc.done;
  APP.scoreOf = score;
  // (a score the commissioner typed in during Backup Mode is settled: its players don't move it)
  APP.winProb = (a, b) => V.winProb({ actual: a.actual, proj: a.proj, final: isDone(a), starters: a.manual ? [] : (a.starters || []).filter(p => p.id) }, { actual: b.actual, proj: b.proj, final: isDone(b), starters: b.manual ? [] : (b.starters || []).filter(p => p.id) });
  const record = (id) => { const r = (APP.state.boot.standings || []).filter(x => x.id === id)[0]; return r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') : ''; };
  const results = (A, B) => {
    if (isDone(A) && isDone(B)) { const ra = A.actual > B.actual ? 'win' : A.actual < B.actual ? 'lose' : 'tie'; return [ra, ra === 'win' ? 'lose' : ra === 'lose' ? 'win' : 'tie', true]; }
    return [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];
  };
  // A green up arrow (or red down arrow) beside a team's projection when its starters, as played so far, are 10 or
  // more points above (or below) the projections they started the week with. Lineup changes don't move it: each
  // starter is compared with their own original projection.
  const liveOf = (p) => { const g = APP.nflGame(p.tm); if (g && g !== 'BYE' ? g.s === 'post' : p.started && Number(p.r) === 0) return U.num(p.a); return (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p); };
  APP.trendOf = (sc) => (sc && sc.starters || []).filter(p => p && p.id).reduce((t, p) => t + liveOf(p) - U.num(p.p), 0);
  // (until the team's score is final: then there's no projection left to move)
  APP.trend = (sc) => { if (!sc || isDone(sc)) return ''; const d = APP.trendOf(sc); return d >= 10 ? '<span class="trend up" title="' + APP.projPts(d) + ' above the starters’ projections">▲</span>' : d <= -10 ? '<span class="trend down" title="' + APP.projPts(-d) + ' below the starters’ projections">▼</span>' : ''; };
  // A player's own arrow, like the team's: their live projection 3 or more points above (or below) what they were
  // projected for the week, only while their game is on (not before it, and not once it's over). In a matchup it sits
  // on the outer side of the number (the team on the left has it on the left, the team on the right on the right); in a
  // column of numbers, before them.
  const playing = (p) => { const g = APP.nflGame(p.tm); return g && g !== 'BYE' ? g.s === 'in' : !!p.started && Number(p.r) > 0; };
  APP.ptrend = (p, before) => {
    if (!p || !p.id || !p.started || !playing(p)) return '';
    const d = liveOf(p) - U.num(p.p), cls = before ? ' pre' : '';
    return d >= 3 ? '<span class="trend up' + cls + '" title="' + APP.projPts(d) + ' above the projection">▲</span>' : d <= -3 ? '<span class="trend down' + cls + '" title="' + APP.projPts(-d) + ' below the projection">▼</span>' : '';
  };
  const noteFor = (sc, r) => r === 'win' ? 'Win' : r === 'lose' ? 'Loss' : r === 'tie' ? 'Tie' : isDone(sc) ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual);
  const noteHtml = (sc, r) => esc(noteFor(sc, r)) + (/^(win|lose|tie)$/.test(r) || isDone(sc) ? '' : APP.trend(sc));
  const gameLabel = (g) => g.kind && g.kind !== 'regular' ? (g.kind === 'final' ? APP.champName() : g.kind === 'bracket' && g.round ? g.round : KIND[g.kind] || g.round || '') : '';
  const colorOf = (g) => COLORS[Math.max(0, ordered().indexOf(g)) % COLORS.length];
  // A playoff round of two weeks (the scores add up): from its second week a game shows the round's total (the week
  // before added in), and its result and win probability go by it; in its first week nothing is decided yet (a
  // finished week just says Final). twoWeek gives null for any other game.
  const twoWeek = (g, wk) => {
    const rd = g.kind && g.kind !== 'regular' && g.kind !== 'consolation' ? APP.roundOf(wk) : null;
    if (!rd || rd.weeks.length < 2) return null;
    const b = APP.state.boot, i = rd.weeks.indexOf(Number(wk)), prior = (id) => rd.weeks.slice(0, i).reduce((a, w) => a + U.num(((b.results || {})[w] || {})[id]), 0);
    return { weeks: rd.weeks, first: i === 0, last: i === rd.weeks.length - 1, total: (sc, id) => Object.assign({}, sc, { actual: U.num(sc.actual) + prior(id), proj: U.num(sc.proj) + prior(id), week: U.num(sc.actual) }) };
  };
  const notYet = (A, B) => [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];
  // ("Semifinals, Week 1 of 2", then "Semifinals, Weeks 14 and 15 Combined")
  const twoLabel = (k, tw) => tw.first ? k + ', Week 1 of ' + tw.weeks.length : k + ', Weeks ' + tw.weeks.join(' and ') + ' Combined';

  // ---- This Week
  // One team's line in a matchup: its logo, its name over the manager, and its score over its projection (or the result)
  const sideRow = (id, sc, res) => {
    const t = APP.team(id);
    return '<div class="side ' + res + '">' + APP.logo(id) + '<div class="who"><div class="tn">' + esc(t.name) + '</div><div class="mg">' + (esc(t.manager) || NBSP) + '</div></div>' +
      '<div class="pts"><div class="score">' + APP.pts(sc.actual) + '</div><div class="note">' + noteHtml(sc, res) + '</div></div></div>';
  };
  const matchCard = (g) => {
    const tw = twoWeek(g, APP.state.boot.week.shown), A0 = score(g.a), B0 = score(g.b), k0 = gameLabel(g), k = tw && k0 ? twoLabel(k0, tw) : k0;
    const A = tw && !tw.first ? tw.total(A0, g.a) : A0, B = tw && !tw.first ? tw.total(B0, g.b) : B0, r = tw && !tw.last ? notYet(A, B) : results(A, B);
    return '<a class="card match" href="' + mHref(g.a, g.b) + '" style="--mc:' + colorOf(g) + '" aria-label="Matchup details for ' + esc(APP.team(g.a).name + ' vs ' + APP.team(g.b).name) + '">' +
      (k ? '<div class="mk">' + esc(k) + '</div>' : '') + sideRow(g.a, A, r[0]) + '<div class="vs"></div>' + sideRow(g.b, B, r[1]) + '</a>';
  };
  // When a list's longest name doesn't fit, every name in that list gets narrower letters (then smaller ones)
  // together, so rows keep one size and one look. (Measured exactly: part of a pixel over still shows "...")
  const over = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05; };
  APP.fitGroup = (els, minStretch, minScale, lastStretch) => {
    els = els.filter(el => el.clientWidth > 0);
    els.forEach(el => { el.style.fontSize = el.style.fontStretch = ''; });
    if (!els.some(over)) return;
    let stretch = 100, size = parseFloat(getComputedStyle(els[0]).fontSize);
    const floor = size * minScale, set = () => els.forEach(el => { el.style.fontStretch = stretch + '%'; el.style.fontSize = size + 'px'; });
    while (els.some(over) && stretch > minStretch) { stretch -= 3; set(); }
    while (els.some(over) && size > floor) { size -= 0.5; set(); }
    // a small phone and a very long name: narrower still, before anything is cut off
    while (els.some(over) && stretch > (lastStretch || minStretch)) { stretch -= 2; set(); }
  };
  // Each list on the page is fitted on its own: [the list, the lines in it]
  const FIT = [['.matches', '.side .tn'], ['.matches', '.side .mg'], ['.mh', '.mh-side .tn'], ['.mh', '.mh-side .mg'], ['.mh', '.mh-side .note'], ['.tbl', '.tn'], ['.tbl', '.mg'],
    ['.race-list', '.who .tn'], ['.klist', '.who .tn'], ['.klist', '.who .mg'], ['.people', '.tw .tn'], ['.people', '.tw .mg'], ['.status-list', '.tn'], ['.weeks', '.wk .v'], ['.bracket', '.bteam .bnm'], ['.seasons', '.season-cols li .t'],
    ['.list:not(.says)', '.item .tn'], ['.list:not(.says)', '.item .t2'], ['.cmg-list', '.tn']];
  // Selectors on one line: when they don't fit, their buttons get less padding, then narrower letters, then smaller
  // ones (all of them together); only if that isn't enough do they go onto a second line. Switches that fill the line
  // (Standings | Points and the divisions) never go onto a second line: every button the same width while a little
  // squeezing does it, then each button as wide as its words plus an even share of what's left, squeezed as needed.
  const fitSegs = (root) => root.querySelectorAll('.segs').forEach(row => {
    // (fits: nothing runs past the row's right edge, the invisible copy on Total Points included)
    const btns = [].slice.call(row.querySelectorAll('button')), fits = () => { const r = row.getBoundingClientRect(), edge = r.right - (parseFloat(getComputedStyle(row).paddingRight) || 0) + 1;
      return row.scrollWidth <= row.clientWidth + 1 && [].every.call(row.children, k => k.getBoundingClientRect().right <= edge); };
    const clear = () => btns.forEach(b => { b.style.padding = b.style.fontStretch = b.style.fontSize = ''; });
    const fill = row.classList.contains('fill');
    row.classList.remove('wrap', 'loose'); clear();
    if (fits() || !btns.length) return;
    const cs = getComputedStyle(btns[0]);
    let pad = parseFloat(cs.paddingLeft) || 14, stretch = parseFloat(cs.fontStretch) || 100, size = parseFloat(cs.fontSize) || 14;
    const set = () => btns.forEach(b => { b.style.padding = '7px ' + pad + 'px'; b.style.fontStretch = stretch + '%'; b.style.fontSize = size + 'px'; });
    if (fill) {
      while (!fits() && pad > 8) { pad -= 1; set(); }
      while (!fits() && stretch > 88) { stretch -= 3; set(); }
      if (fits()) return;
      row.classList.add('loose');
    }
    while (!fits() && pad > 7) { pad -= 1; set(); }
    while (!fits() && stretch > 76) { stretch -= 3; set(); }
    while (!fits() && pad > 5) { pad -= 1; set(); }
    while (!fits() && size > 13) { size -= 0.5; set(); }
    while (!fits() && stretch > 64) { stretch -= 2; set(); }
    if (!fits() && !fill) { clear(); row.classList.add('wrap'); }
  });
  // after every page draw
  APP.fitAll = () => {
    const root = document.getElementById('main'); if (!root) return;
    FIT.forEach(f => root.querySelectorAll(f[0]).forEach(box => APP.fitGroup([].slice.call(box.querySelectorAll(f[1])), 80, 0.86, 64)));
    fitSegs(root);
  };
  window.addEventListener('resize', () => { clearTimeout(APP._fitC); APP._fitC = setTimeout(APP.fitAll, 150); });
  // the league's font arrives after the first draw: fit again with it
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { APP.fitAll(); if (APP.fitBrand) APP.fitBrand(); });
  // Top Scores: every team in a strip that slides on its own, by projection (by score once every team is final)
  const topScores = (ids) => {
    const all = ids.every(id => isDone(score(id)));
    const order = ids.slice().sort((x, y) => all ? score(y).actual - score(x).actual : score(y).proj - score(x).proj);
    const copy = (hidden) => order.map((id, i) => '<a class="tk" draggable="false" href="' + mHref(id) + '"' + (hidden ? ' tabindex="-1" aria-hidden="true"' : '') + '>' +
      '<span class="tk-r">' + (i + 1) + '.' + APP.logo(id, 'xs') + '</span><span class="tk-n">' + esc(APP.team(id).name) + '</span><span class="tk-s"><b>' + APP.pts(score(id).actual) + '</b>' +
      (isDone(score(id)) ? '' : ' (Proj: ' + APP.projPts(score(id).proj, score(id).actual) + APP.trend(score(id)) + ')') + '</span></a>').join('');
    APP.onScreen(APP.tickerStart);
    return APP.section('Top Scores', all ? 'Sorted by score' : 'Sorted by projection') + '<div class="card ticker" id="ticker"><div class="tk-track">' + copy(false) + copy(true) + '</div></div>';
  };
  // After the league's last game (Season Over, then the Offseason): this season's champion (with second and third), the
  // top three in total points, and the way to the bracket, the final standings, and League History. Before a season
  // starts: last season's champion.
  const offseason = () => {
    const b = APP.state.boot, s = APP.settings(), br = b.bracket, h = (b.history || [])[0], d = b.draft || {};
    const parts = [], over = APP.seasonDone();
    if (over && br && br.champion) {
      const label = s.league.champLabel || 'Championship', team = APP.team(br.champion);
      const total = (id) => U.sum(Object.keys(b.results || {}), w => U.num((b.results[w] || {})[id]));
      const place = (n, id, right) => id ? '<div class="place"><span class="p">' + n + '</span><span class="who so-who">' + APP.logo(id, 'xs') + '<span>' + esc(APP.team(id).name) + '</span></span><span class="amt">' + right + '</span></div>' : '';
      parts.push('<div class="payouts so"><div class="card so-champ"><h3>' + esc(b.league.season + ' ' + label + ' Champion') + '</h3>' +
        '<div class="so-team">' + APP.logo(br.champion) + '<div><b>' + esc(team.name) + '</b>' + (team.manager ? '<span class="sub">' + esc(team.manager) + '</span>' : '') + '</div></div>' +
        place(2, br.runnerUp, '<span class="so-l">Runner-Up</span>') + place(3, br.third, '<span class="so-l">Third Place</span>') + '</div>' +
        '<div class="card"><h3>Total Points</h3>' + b.teams.map(t => ({ id: t.id, v: total(t.id) })).sort((x, y) => y.v - x.v).slice(0, 3).map((x, i) => place(i + 1, x.id, APP.pts(x.v))).join('') + '</div></div>' +
        '<div class="btns so-go"><a class="btn" href="#playoffs" data-go="#playoffs" data-from="#home|' + esc((APP.homeTab() || ['Season Over'])[0]) + '">Playoff Bracket</a><a class="btn" href="#standings">Final Standings</a><a class="btn" href="#history">League History</a></div>');
    }
    else if (br && br.champion) parts.push('<div class="card empty"><p><b>' + esc(b.league.season) + ' Champion: ' + esc(APP.team(br.champion).name) + '</b></p>' + (APP.team(br.champion).manager ? '<p class="sub">' + esc(APP.team(br.champion).manager) + '</p>' : '') + '</div>');
    else if (h && (h.champion || [])[0]) parts.push('<div class="card empty"><p><b>' + esc(h.season) + ' Champion: ' + esc(h.champion[0].manager || h.champion[0].team) + '</b></p>' + (h.champion[0].manager ? '<p class="sub">' + esc(h.champion[0].team) + '</p>' : '') + '</div>');
    if (d.when) parts.push('<div class="card empty"><p><b>Draft: ' + esc(U.when(d.when, { date: true })) + '</b></p><p class="sub"><a class="link" href="#draft">Go to the Draft</a></p></div>');
    if (!parts.length) parts.push('<div class="card empty"><p><b>No games this week.</b></p><p class="sub">Scores and matchups show up here when the season starts.</p></div>');
    // (the season's end has its own layout: the two cards side by side on a computer, then the buttons)
    return over && br && br.champion ? parts.join('') : '<div class="matches">' + parts.join('') + '</div>';
  };
  APP.views.home = () => {
    const b = APP.state.boot, wk = b.week, s = APP.settings();
    // (from Start the Next Season until the draft is done, This Week is the Preseason: the draft, keepers, draft order)
    if (b.preseason && APP.views.preseason) return APP.views.preseason();
    if (!wk.shown) return APP.title(APP.seasonOver() ? 'Season Over' : 'Offseason', APP.seasonDone() && !APP.seasonOver() ? 'The ' + (Number(b.league.season) + 1) + ' season starts in September' : b.league.season + ' Season') + offseason();
    const held = wk.current && wk.shown !== wk.current;
    let html = APP.title('Week ' + wk.shown, wk.playoff ? APP.roundName(wk.shown) || 'Playoffs' : 'Regular Season');
    // before the draft (nobody has players yet): when it is, and the way in
    const d = b.draft || {}, drafted = Object.keys(b.rosters || {}).some(t => (b.rosters[t] || []).length);
    if (!drafted && d.status !== 'done') html += '<div class="card empty" style="margin-bottom:14px"><p><b>' + (d.status === 'live' ? 'The draft is on now' : d.when ? 'Draft: ' + esc(U.when(d.when, { date: true })) : 'The draft hasn’t been scheduled yet') + '</b></p><p class="sub"><a class="link" href="#draft">' + (d.status === 'live' ? 'Join the Draft' : 'Go to the Draft') + '</a></p></div>';
    if (held && s.display.holdLastWeek) html += '<div class="notice">Final scores. Week ' + wk.current + ' shows here ' + U.DOW[s.display.holdDay] + ' at ' + ((s.display.holdHour % 12) || 12) + ' ' + (s.display.holdHour < 12 ? 'AM' : 'PM') + '.</div>';
    const games = ordered();
    const ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));
    if (ids.some(id => score(id).actual > 0 || score(id).proj > 0)) html += topScores(ids);
    if (games.length) html += APP.matchupsHead(wk.playoff, '#home|This Week') + '<div class="matches">' + games.map(matchCard).join('') + '</div>';
    else html += '<div class="card empty"><p><b>No matchups this week.</b></p></div>';
    return html;
  };

  // ---- Any week of the season (Past Weeks, and My Team's week picker), asked for when it's needed. A finished week
  // never changes, so it's kept; any other is asked for again after a minute.
  APP.state.weeks = APP.state.weeks || {};
  APP.weekData = (w, team) => {
    const k = w + ':' + (team || ''), have = APP.state.weeks[k];
    if (have && have.d && !have.d.error && (have.d.final || Date.now() - have.at < 60000)) return have.d;
    if (have && have.d && have.d.error) return have.d;
    if (!have || !have.asking) {
      APP.state.weeks[k] = Object.assign({}, have || {}, { asking: true });
      APP.api('week', team ? { week: w, team } : { week: w })
        .then(d => { APP.state.weeks[k] = { d, at: Date.now() }; Object.assign(APP.state.boot.players || {}, d.players || {}); APP.render(); })
        .catch(e => { APP.state.weeks[k] = { d: { error: e.message }, at: Date.now() }; APP.render(); });
    }
    return (have && have.d) || null;
  };
  // Draws a page as if that week were the one on This Week: its lineups, scores, matchups and NFL games
  APP.withWeek = (d, fn) => {
    const b = APP.state.boot, outer = !APP.state.realBoot;
    if (outer) APP.state.realBoot = b;
    APP.state.boot = Object.assign({}, b, { scores: d.scores || {}, games: d.games || [], nfl: Object.assign({}, b.nfl, { games: d.nfl || {} }),
      week: Object.assign({}, b.week, { shown: d.week, playoff: d.playoff, bestBall: d.bestBall }), players: Object.assign({}, b.players, d.players) });
    try { return fn(); } finally { APP.state.boot = b; if (outer) APP.state.realBoot = null; }
  };
  // The week the page on screen shows (for a player card opened from it)
  APP.inShownWeek = (fn) => {
    const r = APP.route(), w = r.name === 'week' || r.name === 'wm' ? APP.state.pastWk : r.name === 'team' ? APP.state.teamWk : 0;
    const d = w && (APP.state.weeks[w + ':'] || APP.state.weeks[w + ':' + APP.myTeam()] || {}).d;
    return d && d.scores ? APP.withWeek(d, fn) : fn();
  };
  const finishedWeeks = () => Object.keys(APP.state.boot.results || {}).map(Number).filter(w => (APP.state.boot.finals || {})[w] || w < (APP.state.boot.week.current || 99)).sort((a, b) => a - b);
  const loading = '<div class="loading"><span class="spin"></span>Loading the week…</div>';
  const failed = (d) => '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
  APP.actions.weekRetry = () => { Object.keys(APP.state.weeks).forEach(k => { if (APP.state.weeks[k].d && APP.state.weeks[k].d.error) delete APP.state.weeks[k]; }); APP.render(); };
  // ---- Past Weeks: a finished week's Top Scores and matchups, like This Week, marked Final
  APP.views.week = (wArg) => {
    const weeks = finishedWeeks(), s = APP.settings();
    APP.state.pastWk = 0;
    if (!weeks.length) return APP.title('Past Weeks') + '<div class="card empty"><p><b>No finished weeks yet.</b></p><p class="sub">Each week shows up here once it’s final.</p></div>';
    const w = weeks.indexOf(Number(wArg)) > -1 ? Number(wArg) : weeks[weeks.length - 1], i = weeks.indexOf(w);
    const nav = '<div class="wknav"><button type="button" class="wkstep" data-go="#week/' + (weeks[i - 1] || w) + '"' + (i ? '' : ' disabled') + ' aria-label="Earlier week">' + APP.icon('back') + '</button>' +
      '<label class="wkpick past"><span class="wkv" aria-hidden="true">Week ' + w + '</span><select data-change="weekGo" aria-label="Week">' + weeks.slice().reverse().map(x => '<option value="' + x + '"' + (x === w ? ' selected' : '') + '>Week ' + x + '</option>').join('') + '</select></label>' +
      '<button type="button" class="wkstep nx" data-go="#week/' + (weeks[i + 1] || w) + '"' + (i < weeks.length - 1 ? '' : ' disabled') + ' aria-label="Later week">' + APP.icon('back') + '</button></div>';
    // "Week 13 Final" in the heading, Final in grey at the same size
    const head = APP.title('Week ' + w, w > s.schedule.regularWeeks ? APP.roundName(w) || 'Playoffs' : 'Regular Season').replace('<h1>Week ' + w + '</h1>', '<h1>Week ' + w + ' <span class="h1-tag">Final</span></h1>') + nav;
    const d = APP.weekData(w);
    if (!d) return head + loading;
    if (d.error) return head + failed(d);
    APP.state.pastWk = w;
    return head + APP.withWeek(d, () => {
      const games = ordered(), ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));
      return (ids.length ? topScores(ids) : '') + (games.length ? APP.matchupsHead(w > s.schedule.regularWeeks, '#week/' + w + '|Week ' + w) + '<div class="matches">' + games.map(matchCard).join('') + '</div>' : '<div class="card empty"><p><b>No matchups that week.</b></p></div>');
    });
  };
  APP.actions.weekGo = (el) => APP.go('#week/' + el.value);
  // A past week's matchup (or a team's lineup that week)
  APP.views.wm = (wArg, a, bId) => {
    const w = Number(wArg), d = APP.weekData(w);
    APP.state.pastWk = 0;
    if (!d) return APP.back('#week/' + w, 'Week ' + w) + loading;
    if (d.error) return APP.back('#week/' + w, 'Week ' + w) + failed(d);
    APP.state.pastWk = w;
    return APP.withWeek(d, () => APP.views.m(a, bId));
  };

  // ---- Ticker motion: slides on its own and pauses while touched (phones) or while the mouse is over it (computers).
  // After a swipe it waits 3 seconds before moving again; once the mouse moves off it, half a second (and a bit over a
  // second after scrolling it sideways). Phones swipe it; computers scroll it sideways. (It slides even with the
  // computer's reduce-motion setting on, which many computers have on to save power; My Settings can keep it still.)
  const SPEED = 30, RESUME = 3000, RESUME_MOUSE = 500, RESUME_WHEEL = 1200;
  const tk = { el: null, track: null, w: 0, pos: 0, vel: 0, last: 0, raf: 0, drag: null, hover: false, focus: false, resumeAt: 0, noClick: false };
  APP.tickerStart = () => {
    const el = document.getElementById('ticker');
    if (!el) { tk.el = null; return; }
    if (el !== tk.el) { tk.el = el; tk.track = el.firstChild; bind(el); }
    tk.drag = null; tk.hover = false; tk.focus = false; tk.vel = 0;
    const items = tk.track.children, half = items.length / 2;
    tk.w = half ? items[half].offsetLeft - items[0].offsetLeft : 0;
    el.scrollLeft = 0; paint();
    if (!tk.raf) { tk.last = 0; tk.raf = requestAnimationFrame(frame); }
  };
  const paint = () => { if (!tk.w || !tk.track) return; const x = ((tk.pos % tk.w) + tk.w) % tk.w; tk.track.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)'; };
  const frame = (t) => {
    tk.raf = 0;
    if (!tk.el || !tk.el.isConnected) return;
    const dt = tk.last ? Math.min(0.05, (t - tk.last) / 1000) : 0;
    tk.last = t;
    if (!tk.drag) {
      if (Math.abs(tk.vel) > 20) { tk.pos += tk.vel * dt; tk.vel *= Math.pow(0.04, dt); }
      else if (!APP.prefs().still && !tk.hover && !tk.focus && Date.now() >= tk.resumeAt) tk.pos += SPEED * dt;
    }
    paint();
    tk.raf = requestAnimationFrame(frame);
  };
  const bind = (el) => {
    const hold = (ms) => { tk.resumeAt = Date.now() + (ms == null ? RESUME : ms); };
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; tk.drag = { id: e.pointerId, x: e.clientX, pos: tk.pos, lastX: e.clientX, lastT: e.timeStamp, moved: 0 }; tk.vel = 0; tk.noClick = false; });
    el.addEventListener('pointermove', (e) => {
      const g = tk.drag; if (!g || e.pointerId !== g.id) return;
      const dx = e.clientX - g.x;
      if (!g.captured && Math.abs(dx) > 5) { g.captured = true; try { el.setPointerCapture(e.pointerId); } catch (err) {} }
      if (!g.captured) return;
      g.moved = Math.max(g.moved, Math.abs(dx));
      const dtm = e.timeStamp - g.lastT;
      if (dtm > 0) tk.vel = 0.8 * (-(e.clientX - g.lastX) / dtm * 1000) + 0.2 * tk.vel;
      g.lastX = e.clientX; g.lastT = e.timeStamp; tk.pos = g.pos - dx; paint();
    });
    const end = (e) => { const g = tk.drag; if (!g || e.pointerId !== g.id) return; tk.drag = null; tk.noClick = g.moved > 5; if (e.type === 'pointercancel' || e.timeStamp - g.lastT > 90) tk.vel = 0; hold(); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => { if (tk.noClick) { e.preventDefault(); e.stopPropagation(); tk.noClick = false; } }, true);
    el.addEventListener('wheel', (e) => {
      let dx = e.deltaX, dy = e.deltaY;
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      if (Math.abs(dx) <= Math.abs(dy)) return;
      e.preventDefault(); tk.vel = 0; tk.pos += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1); paint(); hold(RESUME_WHEEL);
    }, { passive: false });
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tk.hover = true; });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tk.hover = false; hold(RESUME_MOUSE); } });
    el.addEventListener('focusin', (e) => { let kb = false; try { kb = e.target.matches(':focus-visible'); } catch (err) {} const a = kb && e.target.closest('.tk'); if (a) { tk.focus = true; el.scrollLeft = 0; tk.pos = a.offsetLeft - 12; paint(); } });
    el.addEventListener('focusout', () => { if (tk.focus) { tk.focus = false; hold(); } });
  };

  // ---- A matchup: both lineups side by side, spot by spot
  APP.PCARDS = [];
  const gameOf = (p) => APP.nflGame(p.tm);
  const doneOf = (p, g) => g && g !== 'BYE' ? g.s === 'post' : !!p.started && Number(p.r) === 0;
  // Under the points: the projection before kickoff and after the game, the live projection during it
  const projOf = (p, g) => (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p);
  const cells = (p, sideCls, team) => {
    if (!p || !p.id) return { who: '<div class="pl none ' + sideCls + '"><div class="pn">Empty</div><div class="pg">' + NBSP + '</div><div class="ps">' + NBSP + '</div></div>',
      pts: '<div class="pp ' + sideCls + '"><b class="dash">–</b><small>' + NBSP + '</small></div>' };
    const g = gameOf(p), line = APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '';
    const cls = sideCls + (doneOf(p, g) ? ' done' : '');
    const i = APP.PCARDS.push({ id: p.id, p, team }) - 1;
    // the name, then his NFL team's logo, then any injury tag; the position is already in the middle column
    return {
      who: '<div class="pl ' + cls + '" data-pc="' + i + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details"><div class="pn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
        '<div class="pg' + (g && g.s === 'in' ? ' on' : '') + '">' + (line || NBSP) + '</div><div class="ps">' + (stats || '–') + '</div></div>',
      pts: '<div class="pp ' + cls + '" data-pc="' + i + '">' + (p.started ? '<b>' + APP.pts(p.a) + '</b>' : '<b class="dash">–</b>') + '<small>' + (sideCls === 'L' ? APP.ptrend(p, true) : '') + APP.projPts(projOf(p, g), p.started ? p.a : null) + (sideCls === 'R' ? APP.ptrend(p) : '') + '</small></div>'
    };
  };
  const rows = (listA, listB, ta, tb) => {
    let out = '';
    for (let i = 0; i < Math.max(listA.length, listB.length); i++) {
      const a = listA[i], b = listB[i], L = cells(a, 'L', ta), R = cells(b, 'R', tb);
      const sk = (a && a.slot) || (b && b.slot) || 'BN';
      out += '<div class="lr">' + L.who + L.pts + '<div class="sl">' + esc(sk === 'BN' ? 'BE' : APP.slot(sk)) + '</div>' + R.pts + R.who + '</div>';
    }
    return out;
  };
  // Shrinks any line that doesn't fit its column, then narrows its letters, so every player keeps exactly four lines
  APP.fitLines = () => {
    document.querySelectorAll('.lr .pl > div').forEach(el => {
      el.style.fontSize = el.style.fontStretch = '';
      if (!el.clientWidth || !over(el)) return;
      let size = parseFloat(getComputedStyle(el).fontSize), stretch = 100;
      const floor = size * 0.8;
      while (over(el) && size > floor) { size -= 0.5; el.style.fontSize = size + 'px'; }
      while (over(el) && stretch > 80) { stretch -= 5; el.style.fontStretch = stretch + '%'; }
    });
  };
  window.addEventListener('resize', () => { clearTimeout(APP._fit); APP._fit = setTimeout(APP.fitLines, 150); });
  APP.views.m = (aId, bId) => {
    const b = APP.state.boot, games = b.games || [];
    let g = games.filter(x => (x.a === aId && (!bId || x.b === bId)) || (x.b === aId && (!bId || x.a === bId)))[0];
    if (!g) { if (!bId) return APP.views.teamview(aId); g = { a: aId, b: bId, kind: 'regular' }; }
    const wk = b.week.shown, tw = twoWeek(g, wk), A0 = score(g.a), B0 = score(g.b);
    const A = tw && !tw.first ? tw.total(A0, g.a) : A0, B = tw && !tw.first ? tw.total(B0, g.b) : B0, r = tw && !tw.last ? notYet(A, B) : results(A, B);
    APP.state.title = APP.team(g.a).name + ' vs ' + APP.team(g.b).name;
    APP.PCARDS = [];
    const head = (id, sc, res, cls) => '<div class="mh-side ' + cls + ' ' + res + '"><div class="mh-top">' + APP.logo(id) + '<div class="mh-score">' + APP.pts(sc.actual) + '</div></div>' +
      '<div class="tn">' + esc(APP.team(id).name) + '</div><div class="mg">' + (esc([APP.team(id).manager, record(id)].filter(Boolean).join(' ')) || NBSP) + '</div><div class="note">' + noteHtml(sc, res) + '</div>' + (tw && !tw.first ? '<div class="mg">Week ' + esc(wk) + ': ' + APP.pts(sc.week) + '</div>' : '') + (sc.manual ? '<div class="mg">Score entered by the commissioner</div>' : '') + '</div>';
    const past = APP.state.pastWk;
    let html = (past ? APP.back('#week/' + past, 'Week ' + past) : APP.back('#home', (APP.homeTab() || [])[0] || 'This Week')) + '<div class="card mh" style="--mc:' + colorOf(g) + '">' +
      (past ? '<div class="mh-k">' + esc((gameLabel(g) ? gameLabel(g) + ', ' : '') + 'Week ' + wk + ', Final') + '</div>' : gameLabel(g) ? '<div class="mh-k">' + esc(tw ? twoLabel(gameLabel(g), tw) : gameLabel(g) + ' (Week ' + wk + ')') + '</div>' : '') + '<div class="mh-grid">' + head(g.a, A, r[0], 'L') + head(g.b, B, r[1], 'R') + '</div>';
    if (APP.settings().display.winProb && (A.starters.length || B.starters.length)) {
      const wpA = APP.winProb(A, B), pa = V.shownPct(wpA, r[2]), my = APP.state.token ? APP.myTeam() : '';
      // (before it's over, a long shot reads under 1% and the favorite over 99%, never 0% or 100%)
      const lo = !r[2] && wpA * 100 < 0.5, hi = !r[2] && wpA * 100 > 99.5, la = lo ? '<1' : hi ? '>99' : String(pa), lb = hi ? '<1' : lo ? '>99' : String(100 - pa);
      // your own matchup: your side green when you're favored, red when you're not (the other side plain)
      const side = (mine, pct) => mine ? (pct > 50 ? ' class="me-up"' : pct < 50 ? ' class="me-down"' : '') : my === g.a || my === g.b ? '' : pct > 50 ? ' class="fav"' : '';
      const fa = side(my === g.a, pa), fb = side(my === g.b, 100 - pa);
      html += '<div class="wpl">Win Probability' + (tw && !tw.last ? ' (This Week)' : '') + '</div><div class="wp"><b' + fa + '>' + esc(la) + '%</b><div class="wpbar" role="img" aria-label="Win probability ' + esc(la) + ' to ' + esc(lb) + ' percent"><i' + fa + ' style="width:' + pa + '%"></i><i' + fb + ' style="width:' + (100 - pa) + '%"></i></div><b' + fb + '>' + esc(lb) + '%</b></div>';
    }
    html += '</div>';
    const ta = APP.team(g.a).name, tb = APP.team(g.b).name;
    if (!A.starters.length && !B.starters.length) html += '<div class="card empty" style="margin-top:12px"><p class="sub">' + (A.noPlayers ? 'Only the final scores are kept for this week.' : 'Player scores show up here after the next score update.') + '</p></div>';
    else html += '<div class="card lineup">' + rows(A.starters, B.starters, ta, tb) + (A.bench.length || B.bench.length ? '<div class="lsec">Bench' + (A.benchPts || B.benchPts ? ': ' + APP.pts(A.benchPts) + ' to ' + APP.pts(B.benchPts) : '') + '</div>' + rows(A.bench, B.bench, ta, tb) : '') + '</div>';
    APP.onScreen(APP.fitLines);
    APP.onScreen(APP.refreshCard);
    return html;
  };

  // ---- Player card (click a player anywhere)
  const plain = (n) => { n = Math.round(U.num(n) * 100) / 100; return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };
  APP.findPlayer = (id) => {
    const b = APP.state.boot;
    for (const t of Object.keys(b.scores || {})) {
      const sc = b.scores[t], hit = sc.starters.concat(sc.bench).filter(p => p && Number(p.id) === Number(id))[0];
      if (hit) return Object.assign({ team: t, bench: sc.bench.indexOf(hit) > -1 }, hit);
    }
    const p = APP.player(id), owner = Object.keys(b.rosters || {}).filter(t => b.rosters[t].some(e => Number(e.id) === Number(id)))[0];
    return Object.assign({ id: Number(id), team: owner || '' }, p, withProj(id));
  };
  // A player on nobody's lineup (a free agent, or someone on waivers): this week's projection and score from the
  // Players list, or looked up when the card opens
  const withProj = (id) => {
    const x = (APP.state.extraPlayers || {})[id]; if (!x || x.proj == null) return {};
    const g = ((APP.state.boot.nfl || {}).games || {})[x.tm];
    return { p: x.proj, a: x.pts || 0, sa: x.sa || null, started: !!(g && g.s && g.s !== 'pre' && x.sa) };
  };
  const cardHtml = (p) => {
    const b = APP.state.boot, s = APP.settings(), g = gameOf(p), def = APP.isDef(p), wk = b.week.shown || b.week.current || '';
    const meta = [p.j ? '#' + p.j : '', APP.pos(p.pos), NFL[p.tm] || p.tm].filter(Boolean).join(', ');
    // (on waivers only while the waiver period lasts: after that, a free agent)
    // (and from the Players page's list when it has the player: it also knows a player whose game has started)
    const lp = (APP.state.plist || []).filter(x => Number(x.id) === Number(p.id))[0];
    const wUntil = lp && lp.status === 'waivers' ? lp.until : (b.waivers || {})[p.id], onW = !!wUntil && wUntil > Date.now();
    const team = p.team ? APP.team(p.team).name + (p.bench ? ', Bench' : '') : onW ? 'On waivers until ' + U.when(wUntil) : 'Free agent';
    // one row of small tiles: this week, the projection, the bye week, and the season so far (from ESPN)
    const sea = (APP.state.pseason || {})[p.id], bye = ((b.nfl || {}).byes || {})[p.tm];
    const tiles = [['Week ' + wk, p.started ? APP.pts(p.a) : '–'], ['Projected', APP.projPts(projOf(p, g), p.started ? p.a : null) + APP.ptrend(p)]];
    if (bye) tiles.push(['Bye Week', esc(bye)]);
    tiles.push([esc(s.league.season) + ' Points', sea ? APP.pts(sea.sp) : '–'], ['Average', sea && sea.sa != null ? APP.projPts(sea.sa) : '–']);
    const game = g === 'BYE' ? 'Bye Week' : APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '', photo = APP.photoUrl(p, true);
    const list = LH.scoring.breakdown(p.sa, s.scoring) || [];
    const trs = list.map(r => '<tr><td>' + esc(LH.scoring.label(r[0])) + '</td><td class="num">' + (r[1] && !r[3] ? plain(r[2] / r[1]) : '–') + '</td><td class="num">' + plain(r[1]) + '</td>' +
      '<td class="num' + (r[2] < 0 ? ' neg' : '') + '">' + (r[2] < 0 ? '−' + APP.pts(-r[2]) : APP.pts(r[2])) + '</td></tr>').join('');
    const details = trs ? '<table class="pc-tbl"><thead><tr><th>Scoring Category</th><th class="num">Points Per</th><th class="num">#</th><th class="num">Score</th></tr></thead><tbody>' + trs +
      '</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class="num">' + APP.pts(p.a) + '</td></tr></tfoot></table>' : '<p class="sub">' + (p.started ? 'No scoring plays yet' : g === 'BYE' ? 'On a bye this week' : 'Hasn’t played yet this week') + '</p>';
    // (the commissioner changed this player's stats, or set the points, for this week)
    const fixed = p.fx ? '<p class="sub pc-fix">' + (p.fx === 'pts' ? 'The commissioner set this player’s points for week ' + esc(wk) + '.' : 'The commissioner changed this player’s stats for week ' + esc(wk) + '.') + '</p>' : '';
    // (the Players page's buttons, the card's size: Add (Now), Claim (the day it clears), Trade, or Drop for your own)
    const my = APP.myTeam(), free = !p.team, onEspn = APP.onEspn(), held = (b.held || {})[p.id];
    const act = free ? (held ? '' : onW ? '<button class="btn claim" data-act="addStart" data-w="1" data-id="' + p.id + '">Claim (' + esc(APP.waiverDay(wUntil)) + ')</button>' : '<button class="btn add" data-act="addStart" data-id="' + p.id + '">Add (Now)</button>')
      : p.team === my ? '<button class="btn drop" data-act="dropOne" data-id="' + p.id + '">Drop</button>' : '<button class="btn trade" data-go="#trades/new/' + esc(p.team) + '/' + p.id + '">Trade</button>';
    const acts = !onEspn && my && wk && !b.closed && act ? '<div class="btns pc-acts">' + act + '</div>' : '';
    return '<div class="pc-bg" data-pc-close></div><div class="pc" role="dialog" aria-modal="true" aria-labelledby="pc-name" tabindex="-1">' +
      '<button type="button" class="pc-x" data-pc-close aria-label="Close">' + APP.icon('close') + '</button>' +
      '<div class="pc-hd">' + (photo ? '<img src="' + esc(photo) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : '') +
      '<div class="pc-hi"><div class="pc-n" id="pc-name">' + cardName(def ? APP.short(p.n, 'DST') : p.n, p) + '</div><div class="pc-m">' + esc(meta) + '</div><div class="pc-t">' + esc(team) + '</div>' +
      '</div></div>' +
      '<div class="pc-tiles" style="--n:' + tiles.length + '">' + tiles.map(t => '<div class="pc-tile"><b>' + t[1] + '</b><small>' + t[0] + '</small></div>').join('') + '</div>' + (p.inj && !def ? injReport(p) : '') +
      (game ? '<div class="pc-game"><span class="k">Week ' + esc(wk) + '</span>' + game + (stats ? '<div class="ps2">' + stats + '</div>' : '') + '</div>' : '') + acts +
      '<h3>Score Details</h3>' + details + fixed + '</div>';
  };
  // The card's name line: the name, then his NFL team's logo and any injury tag, which stay with the last word
  const cardName = (n, p) => {
    const w = String(n || '').split(' '), last = w.pop();
    const tag = p.inj ? '<span class="pc-inj" title="' + esc(APP.injName(p.inj)) + '">' + esc(APP.injShort(p.inj)) + '</span>' : '';
    return (w.length ? esc(w.join(' ')) + ' ' : '') + '<span class="nw">' + esc(last) + APP.nflLogo(p.tm, 'pc-nfl') + tag + '</span>';
  };
  // Under the tiles for an injured player: "Injury Report: Out (Ankle), estimated return Sun, Dec 6" (from ESPN)
  const injReport = (p) => {
    const r = (APP.state.pinj || {})[p.id] || {}, back = r.back ? new Date(r.back) : null;
    const when = back && !isNaN(back) ? back.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '';
    return '<div class="pc-injr"><b>Injury Report:</b> <span class="iw">' + esc(r.status || APP.injName(p.inj)) + '</span>' + (r.type ? ' (' + esc(r.type) + ')' : '') + (when ? ', estimated return <span class="nw">' + esc(when) + '</span>' : '') + '</div>';
  };
  // The season so far and the injury report come from ESPN when a card opens (once per player)
  const cardExtras = (p) => {
    const id = Number(p.id), st = APP.state, asks = [];
    st.pseason = st.pseason || {}; st.pinj = st.pinj || {};
    if (!(id in st.pseason)) asks.push(APP.seasonLine(id).then(v => { st.pseason[id] = v; }));
    if (p.inj && !APP.isDef(p) && !(id in st.pinj)) asks.push(APP.injuryReport(id).then(v => { st.pinj[id] = v; }));
    // (a free agent opened from somewhere other than the Players page: find their projection)
    if (!p.team && p.p == null && p.n && !/^Player \d/.test(p.n) && APP.state.boot.week.current != null) {
      asks.push(APP.api('players', { q: p.n, show: 'all', limit: 10 }).then(r => {
        const hit = (r.players || []).filter(x => Number(x.id) === id)[0];
        if (hit) { st.extraPlayers = st.extraPlayers || {}; st.extraPlayers[id] = Object.assign({}, st.extraPlayers[id], hit); }
      }).catch(() => {}));
    }
    if (asks.length) Promise.all(asks).then(() => { if (pcOpen && pcOpen.id === id) APP.refreshCard(); });
  };
  let pcOpen = null;
  APP.openCard = (id, from) => {
    const p = APP.inShownWeek(() => APP.findPlayer(id));
    pcOpen = { id: Number(id), from: from || null };
    let el = document.getElementById('pcard');
    if (!el) { el = document.createElement('div'); el.id = 'pcard'; document.body.appendChild(el); }
    el.innerHTML = APP.inShownWeek(() => cardHtml(p));
    cardExtras(p);
    document.body.style.overflow = 'hidden';
    const box = el.querySelector('.pc'); if (box) box.focus({ preventScroll: true });
  };
  APP.closeCard = () => {
    const el = document.getElementById('pcard'); if (!el || !el.innerHTML) return;
    el.innerHTML = ''; document.body.style.overflow = '';
    if (pcOpen && pcOpen.from && document.body.contains(pcOpen.from)) pcOpen.from.focus();
    pcOpen = null;
  };
  // After new scores: the open card shows the same player's new numbers
  APP.refreshCard = () => { if (pcOpen) { const el = document.getElementById('pcard'); if (el && el.innerHTML) { const box = el.querySelector('.pc'), y = box ? box.scrollTop : 0; el.innerHTML = APP.inShownWeek(() => cardHtml(APP.findPlayer(pcOpen.id))); const nb = el.querySelector('.pc'); if (nb) nb.scrollTop = y; } } };
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-pc-close]')) { APP.closeCard(); return; }
    const c = e.target.closest('[data-pc]');
    if (c) { const x = APP.PCARDS[Number(c.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, c); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') APP.closeCard();
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-pc][role="button"]')) { e.preventDefault(); const x = APP.PCARDS[Number(e.target.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, e.target); }
  });
  APP.actions.card = (el) => APP.openCard(el.getAttribute('data-id'), el);

  // ---- Another team's page: like My Team (each player's spot in its position's color, the picture, the name with the NFL
  // logo, the game, the stats, and the points over the projection; tap a player for their card), to look at only
  APP.views.teamview = (id) => {
    const b = APP.state.boot, sc = score(id), t = APP.team(id);
    APP.state.title = t.name;
    const row = (p, k) => APP.rosterRow(p && p.id ? Object.assign({}, APP.player(p.id), p) : null, k);
    const sec = (h) => APP.section(h).replace('<div class="sh">', '<div class="sh tsh">');
    const none = (x) => '<div class="item two"><div class="faint">' + x + '</div><div></div></div>';
    const r = (b.standings || []).filter(x => x.id === id)[0], info = APP.joinLine([t.manager, r ? record(id) + ', ' + APP.ordinal(r.rank) : '']);
    const head = '<div class="th th2">' + APP.logo(id, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (info ? '<p class="lede">' + esc(info) + '</p>' : '') + '</div>' +
      (b.week.shown ? '<div class="ths"><b>' + APP.pts(sc.actual) + '</b><small>' + (sc.final ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual) + APP.trend(sc)) + '</small></div>' : '') + '</div>';
    const bench = sc.bench.filter(p => p.slot !== 'IR'), ir = sc.bench.filter(p => p.slot === 'IR');
    return APP.back('#standings', 'Standings') + head +
      sec('Starters') + '<div class="card list rlist">' + (sc.starters.map(p => row(p, p.slot)).join('') || none('No lineup yet.')) + '</div>' +
      (bench.length ? sec('Bench') + '<div class="card list rlist">' + bench.map(p => row(p, 'BN')).join('') + '</div>' : '') +
      (ir.length ? sec('IR') + '<div class="card list rlist">' + ir.map(p => row(p, 'IR')).join('') + '</div>' : '') +
      (APP.myTeam() && APP.myTeam() !== id && !APP.onEspn() ? '<div class="btns" style="margin-top:12px"><button class="btn" data-go="#trades/new/' + esc(id) + '">Propose a Trade</button><button class="btn" data-go="#messages/dm/' + esc(id) + '">Send a Message</button></div>' : APP.myTeam() && APP.myTeam() !== id ? '<div class="btns" style="margin-top:12px"><button class="btn" data-go="#messages/dm/' + esc(id) + '">Send a Message</button></div>' : '');
  };
})();

;
/*
 * The app, part 4: My Team. Your score and projection at the top, then each starter, the bench, and IR: the spot
 * (tap it to change your lineup: a sheet shows every move that spot can make), the player's picture, his name with
 * his NFL team's logo, his game, his stats, and his points over his projection (tap the player for his card).
 * "Set Best Lineup", automatic lineups, the kicker and defense bye-week swap, and links to your claims.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;

  // My Team's week picker: the week on This Week by default; a finished week shows its final lineup, a later week
  // the lineup you've set for it (it becomes your lineup when that week begins)
  const nowWeek = () => { const b = APP.state.realBoot || APP.state.boot; return b.week.shown || b.week.current || 0; };
  const planning = () => { const w = APP.state.teamWk; return w && w > nowWeek() && !APP.onEspn() ? w : 0; };
  const planData = (team) => { const w = planning(); return w ? APP.weekData(w, team) : null; };
  const rosterRows = (team) => {
    const b = APP.state.boot, w = planning();
    if (w) {
      // a later week: everyone on the team now, in the spot set for that week (anyone added since: the bench)
      const d = planData(team) || {}, plan = d.plan ? U.byKey(d.plan, 'id') : null;
      return (b.rosters[team] || []).map(e => Object.assign({}, APP.player(e.id), { id: Number(e.id), slot: plan ? (plan[e.id] ? plan[e.id].slot : e.slot === 'IR' ? 'IR' : 'BN') : e.slot }));
    }
    const sc = (b.scores || {})[team] || { starters: [], bench: [] };
    const byId = {}; sc.starters.concat(sc.bench).forEach(p => { if (p && p.id) byId[p.id] = p; });
    return (b.rosters[team] || []).map(e => Object.assign({ slot: e.slot }, APP.player(e.id), byId[e.id] || {}, { id: Number(e.id), slot: e.slot }));
  };
  APP.rosterRows = rosterRows;
  const locked = (p) => {
    if (planning()) return false;
    const b = APP.state.boot, s = APP.settings(), g = ((b.nfl || {}).games || {})[p.tm];
    if (s.lineup.lock === 'week') { const c = (b.week.cal || {})[b.week.current]; return !!c && Date.now() >= c.first; }
    return !!g && Date.now() >= g.at && b.week.shown === b.week.current;
  };
  APP.lockedPlayer = locked;
  // Why a player can't move, in plain words: his game is over, or it has started
  const lockWhy = (p) => {
    const g = APP.nflGame(p.tm), s = APP.settings();
    if (s.lineup.lock === 'week') return 'Lineups locked when this week’s first game started, so ' + p.n + ' stays in place until next week.';
    return g && g !== 'BYE' && g.s === 'post' ? p.n + '’s game is over, so they stay in place until next week.' : p.n + '’s game has started, so they stay in place until next week.';
  };
  const slotName = (k) => k === 'BN' ? 'BE' : APP.slot(k);
  // One roster row: the spot (a button), the picture, the name with the NFL logo and injury tag, the game, the stats,
  // and the points over the projection
  const row = (p, slotKey, opts) => {
    opts = opts || {};
    const k = slotKey || (p && p.slot), espn = APP.onEspn() || opts.ro;
    const pill = (lk) => espn ? '<span class="spot">' + esc(slotName(k)) + '</span>'
      : '<button type="button" class="spot' + (lk ? ' lk' : '') + (opts.on ? ' on' : '') + '" data-act="' + (opts.act || 'spotTap') + '" data-slot="' + esc(k) + '"' + (p ? ' data-id="' + p.id + '"' : '') + ' aria-label="' + esc(slotName(k)) + (p ? ': change ' + esc(p.n) + '’s spot' : ': fill this spot') + '">' + (lk ? APP.icon('lock', 'lock') : '') + esc(slotName(k)) + '</button>';
    if (!p) return '<div class="rrow empty">' + pill(false) + '<span class="phc"></span><div class="who"><div class="tn faint">Empty</div><div class="t2">' + (k === 'BN' ? 'An open bench spot' : 'Nobody in this spot') + '</div><div class="t3">–</div></div><div class="val"><b>–</b><small>&nbsp;</small></div></div>';
    const lk = locked(p), g = APP.nflGame(p.tm), stats = p.started ? APP.statLine(p.pos, p.sa) : '';
    return '<div class="rrow' + (opts.dim ? ' dim' : '') + '">' + pill(lk) +
      '<div class="rtap" data-act="' + (opts.pick ? 'sheetPick' : 'card') + '" data-id="' + p.id + '"' + (opts.pick ? ' data-slot="' + esc(k) + '"' : '') + ' role="button" tabindex="0" aria-label="' + esc(p.n) + (opts.pick ? ': move here' : ': player details') + '">' + APP.photo(p) +
      '<div class="who"><div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
      '<div class="t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '">' + (APP.gameLine(g) || '–') + '</div><div class="t3">' + (opts.why ? esc(opts.why) : stats || '–') + '</div></div>' +
      '<div class="val"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + (planning() && !opts.other ? '&nbsp;' : APP.ptrend(p, true) + APP.projPts(APP.projNum(p), p.started ? p.a : null)) + '</small></div></div></div>';
  };
  // (another team's page shows its players the same way, to look at only)
  APP.rosterRow = (p, slotKey) => row(p, slotKey, { ro: true, other: true });
  // The picker: grey for a finished week, the league's color for this week, green for a week ahead
  const weekPicker = (cur, w) => {
    const b = APP.state.realBoot || APP.state.boot, s = APP.settings(), first = s.schedule.startWeek || 1, last = S.lastWeek(s), done = b.results || {};
    const opts = [], label = (x) => 'Week ' + x + (x < cur ? ' (Final)' : x === cur ? '' : ' (Upcoming)');
    for (let x = first; x <= last; x++) {
      if (x < cur && done[x] == null) continue;
      if (x > cur && (APP.onEspn() || b.week.current == null)) continue;
      opts.push('<option value="' + x + '"' + (x === w ? ' selected' : '') + '>' + label(x) + '</option>');
    }
    if (opts.length < 2) return '';
    // (the week shows in the pill; the list itself opens over it, so the pill is only as wide as its words)
    return '<label class="wkpick ' + (w < cur ? 'past' : w > cur ? 'next' : 'now') + '"><span class="wkv" aria-hidden="true">' + label(w) + '</span><select data-change="teamWeek" aria-label="Week">' + opts.join('') + '</select></label>';
  };
  APP.actions.teamWeek = (el) => { const w = Number(el.value); APP.state.teamWk = w === nowWeek() ? 0 : w; APP.render(); };
  // (My Team's own headings, tsh: Starters, Bench, and IR, their icons as tall as the week picker beside Starters)
  const tsec = (h, note) => APP.section(h, note).replace('<div class="sh">', '<div class="sh tsh">');
  const startersHead = (note, picker) => picker ? '<div class="sh shx tsh"><div><h2>Starters</h2>' + (note ? '<p class="lede">' + esc(note) + '</p>' : '') + '</div>' + picker + '</div>' : tsec('Starters', note);
  // A finished week: the lineup and points as the week ended (nothing to change)
  const pastWeek = (team, w, picker) => {
    const d = APP.weekData(w);
    if (!d) return startersHead('', picker) + '<div class="loading"><span class="spin"></span>Loading the week…</div>';
    if (d.error) return startersHead('', picker) + '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    return APP.withWeek(d, () => {
      const sc = (d.scores || {})[team] || { starters: [], bench: [] };
      if (sc.noPlayers) return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class="card empty"><p class="sub">Only the final score is kept for this week.</p></div>';
      const st = sc.starters.map(p => row(p && p.id ? p : null, p.slot, { ro: true })).join(''), bench = sc.bench.filter(p => p.slot !== 'IR').map(p => row(p, 'BN', { ro: true })).join('');
      return startersHead('Final: ' + APP.pts(sc.actual) + ' points', picker) + '<div class="card list rlist">' + (st || '<div class="item two"><div class="faint">No lineup that week.</div><div></div></div>') + '</div>' +
        tsec('Bench') + '<div class="card list rlist">' + (bench || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>';
    });
  };

  // The preseason: last season's team, to look at (and to pick a keeper from), until the draft brings the new one.
  // Nothing moves: no lineup, adds, or drops until then.
  const lastSeasonTeam = (team, switcher) => {
    const b = APP.state.boot, s = APP.settings(), last = (b.preseason || {}).last, t = APP.team(team), roster = rosterRows(team), byId = U.byKey(roster, 'id');
    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));
    const line = (p, k) => !p ? '' : '<div class="rrow pre"><span class="spot">' + esc(slotName(k)) + '</span><div class="rtap" data-act="card" data-id="' + p.id + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details">' + APP.photo(p) +
      '<div class="who"><div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div><div class="t2">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + '</div></div></div></div>';
    const head = '<div class="th th2">' + APP.logo(team, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (t.manager ? '<p class="lede">' + esc(t.manager) + '</p>' : '') + '</div></div>';
    const note = '<div class="notice">' + (last && roster.length ? 'This is your ' + last + ' team. ' : '') + 'Your ' + esc(b.league.season) + ' team comes in once the draft is done. Adds, drops, and lineups open then too.</div>';
    const bench = roster.filter(p => p.slot === 'BN').map(p => line(p, 'BN')).join(''), ir = roster.filter(p => p.slot === 'IR').map(p => line(p, 'IR')).join('');
    const btns = '<div class="btns" style="margin-top:12px"><button class="btn gold" data-go="#draft">Draft Room</button>' + (s.keepers.max ? '<button class="btn" data-go="#keepers" data-from="#team|My Team">Pick Your Keeper</button>' : '') + '</div>';
    if (!roster.length) return head + switcher + note + btns;
    return head + switcher + note + tsec('Starters') + '<div class="card list rlist">' + starters.map(x => line(x.id ? byId[x.id] : null, x.slot)).join('') + '</div>' +
      (bench ? tsec('Bench') + '<div class="card list rlist">' + bench + '</div>' : '') + (ir ? tsec('IR') + '<div class="card list rlist">' + ir + '</div>' : '') + btns;
  };
  APP.views.team = (pick) => {
    const b = APP.state.boot, me = APP.state.me, s = APP.settings();
    if (pick) APP.save('team', pick);
    const team = APP.myTeam();
    if (!team) return APP.title('My Team') + '<div class="card empty"><p><b>You don’t have a team in this league yet.</b></p><p class="sub">Ask the commissioner to add you to one.</p></div>';
    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);
    const switcher = mine.length > 1 ? '<label class="field" style="margin:0 0 12px;max-width:340px"><span>Showing</span><select class="input" data-change="pickTeam">' + mine.map(id => '<option value="' + id + '"' + (id === team ? ' selected' : '') + '>' + esc(APP.team(id).name) + '</option>').join('') + '</select></label>' : '';
    if (b.preseason) return lastSeasonTeam(team, switcher);
    const cur = nowWeek();
    if (APP.state.teamWk && (APP.state.teamWk === cur || (APP.state.teamWk > cur && (APP.onEspn() || b.week.current == null)))) APP.state.teamWk = 0;
    const wSel = APP.state.teamWk || cur, picker = cur ? weekPicker(cur, wSel) : '', plan = planning();
    const roster = rosterRows(team);
    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));
    const byId = U.byKey(roster, 'id');
    const bestBall = b.week.bestBall && b.week.shown === b.week.current, espn = APP.onEspn();
    const sc = (b.scores || {})[team] || {}, prio = (b.order || []).indexOf(team) + 1, r = (b.standings || []).filter(x => x.id === team)[0];
    const t = APP.team(team);
    const info = APP.joinLine([t.manager, r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ', ' + APP.ordinal(r.rank) : '']);
    const claims = ((me || {}).claims || []).filter(c => c.team === team && c.status === 'pending');
    const head = '<div class="th th2">' + APP.logo(team, 'md') + '<div class="thn"><h1>' + esc(t.name) + '</h1>' + (info ? '<p class="lede">' + esc(info) + '</p>' : '') + '</div>' +
      (b.week.shown && wSel === cur ? '<div class="ths"><b>' + APP.pts(sc.actual) + '</b><small>' + (sc.final ? 'Final' : 'Proj. ' + APP.projPts(sc.proj, sc.actual) + (APP.trend ? APP.trend(sc) : '')) + '</small></div>' : '') + '</div>';
    // Left: claims and waiver priority (small cards). Right: Set Best Lineup, and the switch to set it automatically.
    const claimsCard = '<a class="tile sm" href="#claims"><b>' + claims.length + '</b><small>Pending Claims</small></a>';
    const prioCard = b.faab ? '<div class="tile sm"><b>' + U.money(b.faab[team]) + '</b><small>Bidding Budget</small></div>' : '<a class="tile sm" href="#team" role="button" data-act="waiverOrder" aria-label="Waiver priority' + (prio ? ', ' + prio + ' of ' + b.teams.length : '') + ': see the order"><b>' + (prio ? prio + ' of ' + b.teams.length : '–') + '</b><small>Waiver Priority</small></a>';
    const best = bestBall ? '<span></span>' : '<button class="btn gold tbest" data-act="bestLineup">Set Best Lineup</button>';
    const auto = !bestBall && s.lineup.autoAllowed ? '<label class="tsw"><span>Set Automatically Every Week</span><input type="checkbox" class="sw" data-change="autoLineup"' + ((me.auto || {})[team] ? ' checked' : '') + ' aria-label="Set my best lineup automatically every week"></label>' : '<span></span>';
    // (after the league's last game nothing moves: no lineup buttons, and the spots can't be tapped)
    const over = !!b.closed;
    const tiles = espn || over ? '' : '<div class="tgrid">' + claimsCard + best + prioCard + auto + '</div>';
    if (wSel < cur) return head + switcher + pastWeek(team, wSel, picker);
    if (plan) {
      const d = planData(team);
      if (!d || d.error) return head + switcher + startersHead('', picker) + (d ? '<div class="err">' + esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>' : '<div class="loading"><span class="spin"></span>Loading the week…</div>');
    }
    const ro = over && !plan ? { ro: true } : undefined;
    const st = (plan ? (fn) => APP.withWeek(planData(team), fn) : (fn) => fn())(() => starters.map(x => row(x.id ? byId[x.id] : null, x.slot, ro)).join('') + '\u0000' + roster.filter(p => p.slot === 'BN').map(p => row(p, 'BN', ro)).join('') + '\u0000' + roster.filter(p => p.slot === 'IR').map(p => row(p, 'IR', ro)).join('')).split('\u0000');
    if (plan) return head + switcher + startersHead(S.bestBallWeek(s, plan) ? 'Your bench counts that week' : 'Tap a spot to plan ahead', picker) + '<div class="card list rlist">' + st[0] + '</div>' +
      tsec('Bench') + '<div class="card list rlist">' + (st[1] || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>' +
      (s.roster.slots.IR ? tsec('IR') + '<div class="card list rlist">' + (st[2] || '<div class="item two"><div class="faint">Nobody on IR.</div><div></div></div>') + '</div>' : '');
    const bench = st[1], ir = st[2];
    return head + switcher + tiles +
      (espn ? APP.espnNote('set your lineup') : bestBall ? '<div class="notice sm">Your bench counts this week, so there’s no lineup to set. Players move between starter and bench by their projection, and at the end the best possible lineup counts.</div>' : '') +
      (APP.byeSwapCard ? APP.byeSwapCard(team) : '') +
      startersHead(espn || bestBall || over ? '' : 'Tap a spot to change your lineup', picker) + '<div class="card list rlist">' + st[0] + '</div>' + tsec('Bench') + '<div class="card list rlist">' + (bench || '<div class="item two"><div class="faint">Nobody on the bench.</div><div></div></div>') + '</div>' +
      (s.roster.slots.IR ? tsec('IR') + '<div class="card list rlist">' + (ir || '<div class="item two"><div class="faint">Nobody on IR.</div><div></div></div>') + '</div>' : '') +
      (espn ? '' : b.closed ? '<div class="notice" style="margin-top:12px">' + esc(b.closed) + '</div>'
        : '<div class="btns row4" style="margin-top:12px"><button class="btn" data-go="#players" data-from="#team|My Team">Add a Player</button><button class="btn" data-act="dropPick">Drop a Player</button><button class="btn" data-go="#claims">My Claims</button><button class="btn" data-go="#trades" data-from="#team|My Team">Trades</button></div>');
  };
  APP.actions.pickTeam = (el) => { APP.save('team', el.value); APP.render(); };
  // My Team's Waiver Priority: when waivers run next (the league's daily run, Eastern time), then the whole order, first
  // in line first, with this team marked
  APP.actions.waiverOrder = () => {
    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam(), ids = (b.order || []).filter(id => APP.team(id));
    const p = U.et(LH.moves.nextRun(s, Date.now())), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const next = APP.onEspn() ? '' : '<p class="muted" style="margin-top:0">The next waiver run is ' + U.DOW[p.dow] + ', ' + MON[p.m - 1] + ' ' + p.d + ', at ' + hourText(s.waivers.hour) + ' Eastern.</p>';
    APP.dialog('Waiver Order', next + (ids.length
      ? '<div class="card list wo">' + ids.map((id, i) => '<div class="item wo-row' + (id === team ? ' mine' : '') + '"><span class="wo-n">' + (i + 1) + '</span>' + APP.logo(id, 'sm') +
          '<div class="tn">' + esc(APP.team(id).name) + '</div></div>').join('') + '</div>'
      : '<p>The waiver order isn’t set yet.</p>'), { noFocus: true });
  };

  // ---- Edit Lineup: tap a spot, and a sheet shows every move it can make
  // (a later week's sheet shows that week's games)
  APP.actions.spotTap = (el) => { const d = planning() && planData(APP.myTeam()); return d && !d.error ? APP.withWeek(d, () => spotTap(el)) : spotTap(el); };
  const spotTap = (el) => {
    const team = APP.myTeam(), roster = rosterRows(team), s = APP.settings();
    const id = Number(el.getAttribute('data-id')) || 0, slot = el.getAttribute('data-slot'), p = roster.filter(x => x.id === id)[0] || null;
    if (p && locked(p)) return APP.dialog('Edit Lineup', '<div class="card list rlist">' + row(p, p.slot, { on: true, act: 'noop', why: 'Locked' }) + '</div><p class="sheet-why">' + esc(lockWhy(p)) + '</p>', { cls: 'sheet', noFocus: true });
    // Who can take this spot, and where the player here would go: a starter swaps with a starter or a bench player who
    // can play his spot; a bench player swaps into any starting spot he can play (or an empty one), or onto IR
    // (two players in the same kind of spot would change nothing, so that isn't offered; a starter in a spot one of them
    // could fill but the other can't, like an RB in FLEX for a WR/TE, shows greyed out with why)
    const options = [];
    roster.forEach(q => {
      if (p && q.id === p.id) return;
      if (p && q.slot === p.slot) return;
      const ok = p ? LH.lineup.fits(q.pos, p.slot) && (q.slot === 'BN' || q.slot === 'IR' ? true : LH.lineup.fits(p.pos, q.slot)) && !(q.slot === 'IR' && p.slot !== 'BN' && !LH.lineup.fits(p.pos, 'IR'))
        : LH.lineup.fits(q.pos, slot);
      if (!ok && p && LH.lineup.isStarter(p.slot) && LH.lineup.isStarter(q.slot)) {
        const qIn = LH.lineup.fits(q.pos, p.slot), pIn = LH.lineup.fits(p.pos, q.slot);
        if (qIn !== pIn) options.push({ q, lk: false, cant: qIn ? APP.short(p.n, p.pos) + ' can’t play ' + APP.slot(q.slot) : 'Can’t play ' + APP.slot(p.slot) });
        return;
      }
      if (!ok || q.slot === 'IR' && !p) return;
      options.push({ q, lk: locked(q) });
    });
    // a starter can always go to the bench, even a full one (the spot stays open), and a bench player to an empty starting spot
    const starters = LH.lineup.ordered(s, roster.reduce((o, x) => { if (LH.lineup.isStarter(x.slot)) o[x.id] = x.slot; return o; }, {}));
    const emptyStarts = p && p.slot === 'BN' ? starters.filter(x => !x.id && LH.lineup.fits(p.pos, x.slot)) : [];
    const groups = { start: options.filter(o => LH.lineup.isStarter(o.q.slot)), bench: options.filter(o => o.q.slot === 'BN' || o.q.slot === 'IR') };
    const opt = (o) => row(o.q, o.q.slot, { pick: !o.lk && !o.cant, dim: o.lk || !!o.cant, why: o.cant || (o.lk ? (APP.nflGame(o.q.tm) && APP.nflGame(o.q.tm).s === 'post' ? 'Game over, can’t move' : 'Game started, can’t move') : '') });
    const html = '<div class="card list rlist">' + (p ? row(p, p.slot, { on: true, act: 'noop' }) : row(null, slot, { on: true, act: 'noop' })) + '</div>' +
      (groups.start.length || emptyStarts.length ? '<div class="sheet-h">' + (p && p.slot === 'BN' ? 'Start Instead Of' : 'Swap With a Starter') + '</div><div class="card list rlist">' + groups.start.map(opt).join('') + emptyStarts.map(x => '<div class="rrow empty" data-act="sheetPick" data-slot="' + esc(x.slot) + '" role="button" tabindex="0"><span class="spot">' + esc(APP.slot(x.slot)) + '</span><span class="phc"></span><div class="who"><div class="tn">Start at ' + esc(APP.slot(x.slot)) + '</div><div class="t2">That spot is open</div><div class="t3">–</div></div><div class="val"></div></div>').join('') + '</div>' : '') +
      (groups.bench.length || (p && LH.lineup.isStarter(p.slot)) ? '<div class="sheet-h">' + (p ? 'Bench' : 'From the Bench') + '</div><div class="card list rlist">' + groups.bench.map(opt).join('') +
        (p && LH.lineup.isStarter(p.slot) ? '<div class="rrow empty" data-act="sheetPick" data-slot="BN" role="button" tabindex="0"><span class="spot">BE</span><span class="phc"></span><div class="who"><div class="tn">Move to the Bench</div><div class="t2">The spot stays open</div><div class="t3">–</div></div><div class="val"></div></div>' : '') + '</div>' : '') +
      (!options.length && !emptyStarts.length && !(p && LH.lineup.isStarter(p.slot)) ? '<p class="sheet-why">Nobody else on your roster can play this spot.</p>' : '');
    APP.state.sheet = { team, id, slot };
    APP.dialog('Edit Lineup', html, { cls: 'sheet', noFocus: true });
  };
  APP.actions.noop = () => {};
  // A choice in the sheet: swap the two players (or move him to the open spot) and save
  APP.actions.sheetPick = (el) => {
    const sh = APP.state.sheet; if (!sh) return;
    const team = sh.team, roster = rosterRows(team);
    const mover = roster.filter(p => p.id === sh.id)[0] || null, otherId = Number(el.getAttribute('data-id')) || 0, other = roster.filter(p => p.id === otherId)[0] || null;
    const toSlot = other ? other.slot : el.getAttribute('data-slot');
    let next;
    if (mover && other) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? other.slot : p.id === other.id ? mover.slot : p.slot }));
    else if (mover) next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? toSlot : p.slot }));
    else if (other) next = roster.map(p => ({ id: p.id, slot: p.id === other.id ? sh.slot : p.slot }));
    else return;
    APP.closeDialog(); APP.state.sheet = null;
    const w = planning();
    if (w) {
      const k = w + ':' + team, have = APP.state.weeks[k];
      return APP.api('lineupPlan', { team, week: w, roster: next }).then(() => { if (have && have.d) have.d.plan = next; APP.toast('Week ' + w + ' lineup saved.'); APP.render(); }).catch(e => APP.toast(e.message));
    }
    APP.run(null, 'lineup', { team, roster: next }, 'Lineup saved.').catch(() => APP.render());
  };
  APP.actions.bestLineup = (el) => APP.run(el, 'bestLineup', { team: APP.myTeam() }, 'Your best lineup is set.');
  APP.actions.autoLineup = (el) => APP.run(null, 'autoLineup', { team: APP.myTeam(), on: el.checked }, el.checked ? 'Your lineup will be set automatically before every game.' : 'Automatic lineups are off.');
  // ---- Waiver claims: tried in your order when waivers run. Change the order, who you'd drop, or your bid.
  const hourText = (h) => { const x = Number(h) || 0; return (x % 12 || 12) + ' ' + (x < 12 ? 'AM' : 'PM'); };
  APP.views.claims = () => {
    const b = APP.state.boot, s = APP.settings(), me = APP.state.me || {}, team = APP.myTeam();
    if (!team) return APP.title('Waiver Claims') + '<div class="card empty"><p class="sub">You need a team first.</p></div>';
    const all = (me.claims || []).filter(c => c.team === team);
    const pending = all.filter(c => c.status === 'pending').sort((x, y) => x.rank - y.rank), done = all.filter(c => c.status !== 'pending' && c.status !== 'cancelled').sort((x, y) => (y.doneAt || y.at) - (x.doneAt || x.at));
    const p = (id) => APP.playerWithId(id);
    const line = (c, i, n) => '<div class="prow crow"><span class="ppos">' + (i + 1) + '</span>' + APP.photo(p(c.add)) +
      '<div class="tn"><span class="pnn">Add ' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + APP.injTag(p(c.add).inj) + '</div>' +
      '<div class="t2">' + (c.drop ? 'Drop ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : 'No drop') + (b.faab ? ', bid ' + U.money(c.bid) : '') + '</div><div class="t3">' + esc(APP.pos(p(c.add).pos) + (p(c.add).tm ? ', ' + p(c.add).tm : '')) + ((b.waivers || {})[c.add] > Date.now() ? ', clears ' + esc(U.when(b.waivers[c.add])) : '') + '</div>' +
      // on the right: up and Change, then down and Cancel
      '<div class="pact cbtns">' + (i ? '<button class="iconbtn" data-act="claimMove" data-id="' + c.id + '" data-d="-1" aria-label="Move up">' + APP.icon('up') + '</button>' : '<span class="iconbtn ghost"></span>') +
      '<button class="btn sm" data-act="claimEdit" data-id="' + c.id + '">Change</button>' +
      (i < n - 1 ? '<button class="iconbtn" data-act="claimMove" data-id="' + c.id + '" data-d="1" aria-label="Move down">' + APP.icon('down') + '</button>' : '<span class="iconbtn ghost"></span>') +
      '<button class="btn sm drop" data-act="claimCancel" data-id="' + c.id + '">Cancel</button></div></div>';
    const res = (c) => '<div class="prow crow done"><span class="ppos">' + (c.status === 'won' ? '✓' : '–') + '</span>' + APP.photo(p(c.add)) + '<div class="tn"><span class="pnn">' + esc(APP.short(p(c.add).n, p(c.add).pos)) + '</span>' + APP.nflLogo(p(c.add).tm) + '</div>' +
      '<div class="t2">' + (c.status === 'won' ? 'Got them' + (c.drop ? ', dropped ' + esc(APP.short(p(c.drop).n, p(c.drop).pos)) : '') : 'Didn’t get them') + '</div><div class="t3">' + esc(c.note || U.when(c.doneAt || c.at)) + '</div></div>';
    return APP.back('#team', 'My Team') + APP.title('Waiver Claims', 'Tried in this order when waivers run (' + hourText(s.waivers.hour) + ' Eastern)') +
      (pending.length ? '<div class="card list prow-list">' + pending.map((c, i) => line(c, i, pending.length)).join('') + '</div>' : '<div class="card empty"><p class="sub">No claims right now. Claim a player on waivers from the Players page.</p></div>') +
      '<div class="btns"><button class="btn gold" data-go="#players">Add a Claim</button></div>' +
      (done.length ? APP.section('Recent Results') + '<div class="card list prow-list">' + done.slice(0, 12).map(res).join('') + '</div>' : '');
  };
  APP.actions.claimMove = (el) => {
    const team = APP.myTeam(), ids = (APP.state.me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank).map(c => c.id);
    const i = ids.indexOf(el.getAttribute('data-id')), j = i + Number(el.getAttribute('data-d'));
    if (i < 0 || j < 0 || j >= ids.length) return;
    ids.splice(j, 0, ids.splice(i, 1)[0]);
    APP.run(el, 'rankClaims', { team, ids }, 'Order saved.');
  };
  APP.actions.claimCancel = (el) => APP.run(el, 'cancelClaim', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Claim canceled.');
  APP.actions.claimEdit = (el) => {
    const team = APP.myTeam(), c = (APP.state.me.claims || []).filter(x => x.id === el.getAttribute('data-id'))[0], b = APP.state.boot, s = APP.settings();
    if (!c) return;
    const roster = rosterRows(team).filter(x => x.slot !== 'IR' && !locked(x)), full = roster.length >= S.rosterSize(s);
    APP.dialog('Change Your Claim', '<form data-form="claimSave"><input type="hidden" name="id" value="' + esc(c.id) + '"><p class="muted">Add ' + esc(APP.player(c.add).n) + '.</p>' +
      '<label class="field"><span>Drop</span><select class="input" name="drop">' + (full ? '' : '<option value="">Nobody</option>') + roster.map(x => '<option value="' + x.id + '"' + (Number(c.drop) === x.id ? ' selected' : '') + '>' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select></label>' +
      (b.faab ? '<label class="field"><span>Your bid</span><input class="input" name="bid" type="number" inputmode="numeric" min="0" value="' + Number(c.bid || 0) + '"></label>' : '') +
      '<div class="btns"><button class="btn gold" type="submit">Save</button></div></form>', { noFocus: true });
  };
  APP.forms.claimSave = (f) => { const d = APP.formData(f); APP.run(f.querySelector('button'), 'editClaim', { team: APP.myTeam(), id: d.id, drop: d.drop ? Number(d.drop) : null, bid: d.bid }, 'Claim saved.').then(() => APP.closeDialog()).catch(() => {}); };

  // ---- The kicker and defense bye-week swap, on My Team when it applies
  APP.byeSwapCard = (team) => {
    const b = APP.state.boot, s = APP.settings();
    if (!s.waivers.byeSwap || APP.onEspn() || !b.week.current) return '';
    const wk = b.week.current, byes = (b.nfl || {}).byes || {}, swaps = ((APP.state.me || {}).swaps || []).filter(w => w.team === team);
    const out = [];
    ['K', 'DST'].forEach(pos => {
      const used = swaps.filter(w => w.pos === pos && ['pending', 'active', 'done'].indexOf(w.status) > -1)[0];
      const nm = (id) => esc(APP.short(APP.player(id).n, APP.player(id).pos));
      const line = (main, sub, btn) => '<div class="swr"><span class="spot lk">' + esc(APP.pos(pos)) + '</span><div class="swt"><b>' + main + '</b><small>' + sub + '</small></div>' + (btn || '') + '</div>';
      if (used && used.status === 'active' && used.week === wk) out.push(line(nm(used.temp) + ' fills in for ' + nm(used.original), 'Back after the week'));
      else if (used && used.status === 'pending') out.push(line('Stand-in: ' + used.choices.map(nm).join(', ') + (used.best ? ', or the best left' : ''), 'At the waiver run (' + hourText(s.waivers.hour) + ')', '<button class="btn sm" data-act="swapCancel" data-id="' + esc(used.id) + '">Cancel</button>'));
      else if (!used) {
        const p = APP.rosterRows(team).filter(x => x.pos === pos && Number(byes[x.tm]) === Number(wk))[0];
        if (p) out.push(line(esc(APP.short(p.n, p.pos)), 'On a bye, free stand-in', '<button class="btn sm gold" data-act="swapStart" data-pos="' + pos + '" data-id="' + p.id + '">Pick Stand-In</button>'));
      }
    });
    return out.length ? '<div class="card swapc">' + out.join('') + '</div>' : '';
  };
  APP.actions.swapCancel = (el) => APP.run(el, 'cancelSwap', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Swap canceled.');
  // Choosing the stand-in: tap up to 3 in the order you want them, and say whether the best one left is fine
  APP.actions.swapStart = (el) => {
    const pos = el.getAttribute('data-pos'), original = Number(el.getAttribute('data-id')), lbl = pos === 'K' ? 'Kicker' : 'Defense';
    APP.state.swapPick = { pos, original, choices: [] };
    APP.dialog('Pick a Stand-In ' + lbl, '<div class="loading"><span class="spin"></span>Finding who’s available…</div>', { cls: 'sheet', noFocus: true });
    // only players whose game is still to come this week can fill in
    APP.api('players', { pos, show: 'available', limit: 60 }).then(r => { APP.state.swapList = (r.players || []).filter(p => { const g = APP.nflGame(p.tm); return g && g !== 'BYE' && g.s === 'pre'; }); drawSwap(); }).catch(e => { APP.closeDialog(); APP.toast(e.message); });
  };
  const drawSwap = () => {
    const sp = APP.state.swapPick, list = APP.state.swapList || [], lbl = sp.pos === 'K' ? 'Kicker' : 'Defense';
    const rows = list.map(p => { const k = sp.choices.indexOf(p.id); return '<div class="prow' + (k > -1 ? ' chosen' : '') + '" data-act="swapToggle" data-id="' + p.id + '" role="button" tabindex="0"><span class="ppos">' + (k > -1 ? (k + 1) : '') + '</span>' + APP.photo(p) +
      '<div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + '</div><div class="pnum">' + APP.projPts(p.proj || 0) + '</div>' +
      '<div class="t2">' + (APP.gameLine(APP.nflGame(p.tm)) || '–') + '</div><div class="t3">' + (p.status === 'waivers' ? 'On waivers until ' + esc(U.when(p.until)) : 'Free agent: right away') + '</div></div>'; }).join('');
    APP.dialog('Pick a Stand-In ' + lbl, '<p class="muted">Tap up to 3, in order. A free agent is picked up right away, one on waivers at the waiver run.</p>' +
      '<div class="card list prow-list">' + (rows ? '<div class="prow-h"><span></span><span></span><span>Player</span><span class="pnum">Proj.</span><span></span><span></span></div>' + rows : '<div class="item two"><div class="faint">Nobody whose game is still to come is available right now.</div><div></div></div>') + '</div>' +
      '<label class="check"><input type="checkbox" id="swapBest" checked><span>If none of them are left, take the best one left (highest projected)</span></label>' +
      '<div class="btns"><button class="btn gold" data-act="swapGo">Put In My Swap</button></div>', { cls: 'sheet', noFocus: true });
  };
  APP.actions.swapToggle = (el) => { const sp = APP.state.swapPick, id = Number(el.getAttribute('data-id')), k = sp.choices.indexOf(id); if (k > -1) sp.choices.splice(k, 1); else if (sp.choices.length < 3) sp.choices.push(id); else return APP.toast('You can pick up to 3.'); drawSwap(); };
  APP.actions.swapGo = (el) => {
    const sp = APP.state.swapPick, best = (document.getElementById('swapBest') || {}).checked;
    APP.run(el, 'byeSwap', { team: APP.myTeam(), pos: sp.pos, original: sp.original, choices: sp.choices, best }, false).then(r => {
      APP.closeDialog(); const w = r.swap || {};
      APP.toast(w.status === 'active' ? 'Done: ' + APP.player(w.temp).n + ' is filling in this week.' : 'Your swap is in. It’s tried when waivers run.', 'ok');
    }).catch(() => {});
  };

  APP.actions.dropPick = () => {
    const team = APP.myTeam(), roster = rosterRows(team).filter(p => !locked(p));
    APP.dialog('Drop a Player', '<p class="muted">They go on waivers. Players whose game has started this week can’t be dropped until it’s over.</p><div class="card list">' +
      roster.map(p => '<button class="item two drop-p" type="button" data-act="dropOne" data-id="' + p.id + '"><div class="tw">' + APP.photo(p) + '<div><div class="tn">' + esc(p.n) + '</div><div class="t2">' + esc(APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</div></div></div>' + APP.icon('chev', 'go') + '</button>').join('') + '</div>');
  };
})();

;
/*
 * The app, part 5: Players. Search by name and filter by position, see who's available (or everyone), best
 * projected first, and add a free agent ("Add (Now)"), put in a waiver claim ("Claim (Wed)"), offer a trade for
 * another team's player, or drop one of your own. Each row: position, picture, the name with their NFL team's logo,
 * their game, then their projection and score. (A player's card has the same buttons.)
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings, esc = U.esc;
  const st = APP.state;
  // The day a waiver claim goes through, like "Wed" (league time)
  const day = APP.waiverDay = (ms) => { try { return new Date(ms).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'America/New_York' }); } catch (e) { return ''; } };
  // One player row, the same on the Players page and anywhere else a list of players needs one
  APP.playerRow = (p, button) => {
    const g = APP.nflGame(p.tm), started = g && g !== 'BYE' && g.s !== 'pre';
    return '<div class="prow" data-act="pcard" data-id="' + p.id + '" role="button" tabindex="0" aria-label="' + esc(p.n) + ': player details">' +
      '<span class="ppos">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) +
      '<div class="tn"><span class="pnn">' + esc(APP.short(p.n, p.pos)) + '</span>' + APP.nflLogo(p.tm) + APP.injTag(p.inj) + '</div>' +
      // the projection is bold until his game starts; then his actual points are the number to look at
      '<div class="pnum' + (started ? ' played' : '') + '">' + (p.proj != null ? APP.projPts(p.proj) : '–') + '</div><div class="pnum b">' + (started ? APP.pts(p.pts || 0) : '–') + '</div>' +
      '<div class="pact">' + (button || '') + '</div>' +
      '<div class="t2' + (g && g !== 'BYE' && g.s === 'in' ? ' on' : '') + '">' + (APP.gameLine(g === undefined ? null : g) || '–') + '</div></div>';
  };

  APP.views.players = () => {
    const f = st.pf || (st.pf = { pos: '', q: '', show: 'available' });
    const list = st.plist, my = APP.myTeam(), espn = APP.onEspn();
    if (!list && st.ploading !== pkey()) APP.actions.playersLoad();
    const closed = APP.state.boot.closed;
    const btn = (p) => {
      if (espn || closed) return '';
      if (p.status === 'free') return '<button class="btn sm add" data-act="addStart" data-id="' + p.id + '">Add (Now)</button>';
      if (p.status === 'waivers') return '<button class="btn sm claim" data-act="addStart" data-id="' + p.id + '">Claim' + (p.until ? ' (' + esc(day(p.until)) + ')' : '') + '</button>';
      if (p.status === my) return '<button class="btn sm drop" data-act="dropOne" data-id="' + p.id + '">Drop</button>';
      if (p.status && p.status !== 'held' && APP.state.boot.teams.some(t => t.id === p.status)) return '<button class="btn sm trade" data-go="#trades/new/' + esc(p.status) + '/' + p.id + '">Trade</button>';
      return '';
    };
    const rows = (list || []).map(p => APP.playerRow(p, btn(p))).join('');
    const pos = '<div class="seg pos" role="group" aria-label="Position">' + [['', 'All']].concat(S.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type="button" aria-pressed="' + (f.pos === c[0]) + '" data-act="pfPos" data-v="' + c[0] + '">' + esc(c[1]) + '</button>').join('') + '</div>';
    const show = '<div class="seg" role="group" aria-label="Which players"><button type="button" aria-pressed="' + (f.show === 'available') + '" data-act="pfShow" data-v="available">Available</button><button type="button" aria-pressed="' + (f.show === 'all') + '" data-act="pfShow" data-v="all">All</button></div>';
    return APP.title('Players', espn ? '' : 'Best projected first') + (espn ? APP.espnNote('add and drop players') : closed && APP.state.token ? '<div class="notice">' + esc(closed) + '</div>' : '') +
      '<form data-form="psearch" data-live class="search"><input class="input" name="q" type="search" placeholder="Search" aria-label="Search" value="' + esc(f.typed != null ? f.typed : f.q) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">' +
      (f.q ? '<button type="button" class="clr" data-act="pfClear" aria-label="Clear the search">' + APP.icon('clear') + '</button>' : '') + '</form>' +
      '<div class="segs">' + show + pos + '</div>' +
      (st.ploading ? '<div class="loading"><span class="spin"></span>Looking up players…</div>' :
        '<div class="card list prow-list"><div class="prow-h"><span><span class="ph-only">Pos</span><span class="ph-hide">Position</span></span><span></span><span>Player</span><span class="pnum"><span class="ph-only">Proj.</span><span class="ph-hide">Projected</span></span><span class="pnum">Score</span><span></span></div>' + (rows || '<div class="item two"><div class="faint">No players found.</div><div></div></div>') + '</div>');
  };
  // Which players the page asks for (position, search, Available or All). A tap on another tab while a list is loading
  // starts that tab's list; the earlier answer is thrown away when it comes, so the list always matches the tabs.
  const pkey = () => JSON.stringify([st.pf.pos, st.pf.q, st.pf.show]);
  APP.actions.playersLoad = () => {
    const key = pkey();
    st.ploading = key;
    APP.api('players', Object.assign({}, st.pf)).then(r => {
      if (key !== pkey()) return;
      st.plist = r.players; st.extraPlayers = Object.assign(st.extraPlayers || {}, U.byKey(r.players, 'id'));
    }).catch(e => { if (key === pkey()) APP.toast(e.message); }).then(() => {
      if (st.ploading === key) st.ploading = false;
      if (APP.route().name === 'players') APP.render();
    });
  };
  APP.actions.pfPos = (el) => { st.pf.pos = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.actions.pfShow = (el) => { st.pf.show = el.getAttribute('data-v'); st.plist = null; APP.render(); };
  APP.actions.pfClear = () => { st.pf.q = ''; st.pf.typed = null; st.plist = null; APP.render(); };
  // (what's typed is kept as it's typed, so the page redrawing before Search is tapped doesn't lose it)
  document.addEventListener('input', (e) => { if (e.target.name === 'q' && e.target.closest && e.target.closest('form[data-form="psearch"]')) st.pf.typed = e.target.value; });
  APP.forms.psearch = (f) => { st.pf.q = f.q.value.trim(); st.pf.typed = null; st.plist = null; if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); APP.render(); };
  APP.actions.pcard = (el, e) => { if (e && e.target && e.target.closest('button, a')) return; APP.openCard(Number(el.getAttribute('data-id')), el); };
  // Drop one of your own players (from the All list)
  APP.actions.dropOne = (el) => {
    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam();
    if (el.closest && el.closest('.pc')) APP.closeCard();   // (from a player's card)
    APP.closeDialog();
    APP.confirm('Drop ' + p.n + '?', 'They go on waivers, and any team can claim them.', 'Drop', true).then(y => {
      if (y) APP.run(null, 'drop', { team, drop: id }, 'Dropped ' + p.n + '.').then(() => { st.plist = null; APP.render(); }).catch(() => {});
    });
  };

  // Adding a player: choose who to drop if the roster is full, a bid if the league bids, then confirm in plain words
  APP.actions.addStart = (el) => {
    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam(), b = APP.state.boot, s = APP.settings();
    if (!team) return APP.toast('You need a team first.');
    if (el.closest && el.closest('.pc')) APP.closeCard();   // (from a player's card)
    const roster = (b.rosters[team] || []).filter(e => e.slot !== 'IR');
    const full = roster.length >= S.rosterSize(s);
    const claim = p.status === 'waivers' || el.getAttribute('data-w') === '1', until = p.until || (b.waivers || {})[id];
    const dropList = roster.map(e => Object.assign({ id: Number(e.id) }, APP.player(e.id))).filter(x => !APP.lockedPlayer(x));
    const pending = ((APP.state.me || {}).claims || []).filter(c => c.team === team && c.status === 'pending').length;
    APP.dialog((claim ? 'Claim ' : 'Add ') + p.n,
      '<form data-form="addGo"><input type="hidden" name="add" value="' + id + '"><input type="hidden" name="claim" value="' + (claim ? 1 : 0) + '">' +
      (claim ? '<p class="muted">' + esc(p.n) + ' is on waivers until ' + esc(U.when(until, { date: true })) + '. If more than one team claims them, ' + ({ faab: 'the highest bid wins', rolling: 'the team highest in the waiver order gets them', reverse: 'the team highest in this week’s waiver order gets them', reverseTotal: 'the team highest in this week’s waiver order gets them' }[s.waivers.type]) + '.' +
        (pending ? ' This will be claim ' + (pending + 1) + ' on your Claims page, where you can change the order.' : '') + '</p>' : '') +
      '<label class="field"><span>' + (full ? 'Who do you want to drop?' : 'Drop someone? (optional)') + '</span><select class="input" name="drop"' + (full ? ' required' : '') + '>' + (full ? '<option value="">Pick a player</option>' : '<option value="">Nobody</option>') +
      dropList.map(x => '<option value="' + x.id + '">' + esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select>' + (full ? '<small>Your roster is full, so someone has to go.</small>' : '') + '</label>' +
      (claim && b.faab ? '<label class="field"><span>Your bid</span><input class="input" name="bid" type="number" inputmode="numeric" min="' + (s.waivers.zeroBids ? 0 : 1) + '" max="' + b.faab[team] + '" value="' + (s.waivers.zeroBids ? 0 : 1) + '"><small>You have ' + U.money(b.faab[team]) + ' left.</small></label>' : '') +
      '<button class="btn ' + (claim ? 'claim' : 'add') + ' block" type="submit">' + (claim ? 'Put In My Claim' : 'Add ' + esc(p.n)) + '</button></form>');
  };
  APP.forms.addGo = (f) => {
    const d = APP.formData(f), team = APP.myTeam(), btn = f.querySelector('button[type=submit]');
    const body = { team, add: Number(d.add), drop: d.drop ? Number(d.drop) : null, bid: d.bid };
    APP.run(btn, d.claim === '1' ? 'claim' : 'add', body, d.claim === '1' ? 'Claim saved. It’s on your Claims page, where you can change the order.' : 'Added to your bench.')
      .then(() => { APP.closeDialog(); st.plist = null; if (APP.route().name === 'players') APP.render(); }).catch(() => {});
  };
})();

;
/*
 * The app, part 6: Trades. Offers you've received and sent, making an offer (pick a team, then the players each side
 * gives), accepting or declining, and league votes when the league reviews trades.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP;
  const names = (ids) => APP.joinLine(ids.map(id => APP.player(id).n)) || 'nothing';
  const STATUS = { offered: 'Waiting for an answer', review: 'Accepted, waiting for review', waiting: 'Accepted, goes through when this week’s games are over', done: 'Done', rejected: 'Declined', cancelled: 'Canceled', vetoed: 'Vetoed', failed: 'Couldn’t go through' };

  APP.views.trades = (mode, other) => {
    if (APP.onEspn()) return APP.title('Trades') + APP.espnNote('trades happen');
    if (mode === 'new') return APP.views.tradeNew(other);
    const me = APP.state.me, team = APP.myTeam(), s = APP.settings();
    if (!s.trades.allowed) return APP.title('Trades') + '<div class="card empty"><p class="sub">Trades are turned off in this league.</p></div>';
    const list = (me.trades || []).slice().sort((a, b) => b.at - a.at);
    const card = (t) => {
      const mine = t.from === team, theirs = t.to === team;
      const btns = t.status === 'offered' && theirs ? '<button class="btn gold" data-act="tradeYes" data-id="' + t.id + '">Accept</button><button class="btn" data-act="tradeNo" data-id="' + t.id + '">Decline</button>' :
        t.status === 'offered' && mine ? '<button class="btn" data-act="tradeCancel" data-id="' + t.id + '">Cancel My Offer</button>' :
        t.status === 'review' && s.trades.review === 'vote' && !mine && !theirs ? '<button class="btn danger" data-act="tradeVeto" data-id="' + t.id + '">Vote to Veto</button><button class="btn" data-act="tradeOk" data-id="' + t.id + '">It’s Fair</button>' :
        t.status === 'review' && APP.isCommish() && s.trades.review === 'commish' ? '<button class="btn gold" data-act="tradeApprove" data-id="' + t.id + '">Approve</button><button class="btn danger" data-act="tradeReject" data-id="' + t.id + '">Veto</button>' : '';
      return '<div class="card form"><div class="kind">' + U.esc(STATUS[t.status] || t.status) + '</div>' +
        '<p><b>' + U.esc(APP.team(t.from).name) + '</b> gives: ' + U.esc(names(t.give)) + '</p><p><b>' + U.esc(APP.team(t.to).name) + '</b> gives: ' + U.esc(names(t.get)) + '</p>' +
        (t.dropFrom && t.dropFrom.length ? '<p class="muted">' + U.esc(APP.team(t.from).name) + ' also drops ' + U.esc(names(t.dropFrom)) + '</p>' : '') + (t.note ? '<p class="muted">“' + U.esc(t.note) + '”</p>' : '') +
        (t.note2 ? '<p class="muted">' + U.esc(t.note2) + '</p>' : '') + (btns ? '<div class="btns">' + btns + '</div>' : '') + '</div>';
    };
    const how = { none: 'Accepted trades go through right away', commish: 'The commissioner approves accepted trades', vote: 'The league can veto accepted trades (' + s.trades.vetoVotes + ' votes)' }[s.trades.review];
    const closed = APP.state.boot.closed;
    return APP.title('Trades', how + (s.trades.deadlineWeek ? ' (deadline: week ' + s.trades.deadlineWeek + ')' : '')) +
      (closed ? '<div class="notice">' + U.esc(closed) + '</div>' : '<div class="btns" style="margin-top:0"><button class="btn gold" data-go="#trades/new">Make an Offer</button></div>') + (list.length ? APP.section('Offers') + list.map(card).join('') : '<div class="card empty"><p class="sub">No trade offers right now.</p></div>');
  };
  APP.views.tradeNew = (other) => {
    const b = APP.state.boot, team = APP.myTeam(), t = APP.state.tdraft || (APP.state.tdraft = { to: other || '', give: [], get: [], note: '' });
    if (other && t.to !== other) Object.assign(t, { to: other, get: [] });
    const others = b.teams.filter(x => x.id !== team);
    const list = (tm, picked, act) => (b.rosters[tm] || []).map(e => { const p = APP.player(e.id); return '<label class="check"><input type="checkbox" data-change="' + act + '" value="' + e.id + '"' + (picked.indexOf(Number(e.id)) > -1 ? ' checked' : '') + '><span><b>' + U.esc(p.n) + '</b> <span class="muted small">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</span></span></label>'; }).join('');
    return APP.back('#trades', 'Trades') + APP.title('Make an Offer') +
      '<label class="field"><span>Trade with</span><select class="input" data-change="tradeTo"><option value="">Pick a team</option>' + others.map(x => '<option value="' + x.id + '"' + (x.id === t.to ? ' selected' : '') + '>' + U.esc(x.name) + '</option>').join('') + '</select></label>' +
      (t.to ? APP.section('You Give') + '<div class="card form">' + list(team, t.give, 'tradeGive') + '</div>' + APP.section('You Get') + '<div class="card form">' + list(t.to, t.get, 'tradeGet') + '</div>' +
        '<label class="field"><span>A note (optional)</span><input class="input" data-change="tradeNote" value="' + U.esc(t.note) + '" maxlength="300"></label>' +
        (t.give.length || t.get.length ? '<p class="muted">You give ' + U.esc(names(t.give)) + ' and get ' + U.esc(names(t.get)) + '.</p>' : '') + '<button class="btn gold block" data-act="tradeSend"' + (t.give.length || t.get.length ? '' : ' disabled') + '>Send the Offer</button>' : '');
  };
  const tog = (arr, v, on) => { v = Number(v); const i = arr.indexOf(v); if (on && i < 0) arr.push(v); if (!on && i > -1) arr.splice(i, 1); };
  APP.actions.tradeTo = (el) => { APP.state.tdraft = { to: el.value, give: (APP.state.tdraft || {}).give || [], get: [], note: '' }; APP.render(); };
  APP.actions.tradeGive = (el) => { tog(APP.state.tdraft.give, el.value, el.checked); APP.render(); };
  APP.actions.tradeGet = (el) => { tog(APP.state.tdraft.get, el.value, el.checked); APP.render(); };
  APP.actions.tradeNote = (el) => { APP.state.tdraft.note = el.value; };
  APP.actions.tradeSend = (el) => {
    const t = APP.state.tdraft;
    APP.run(el, 'trade', { from: APP.myTeam(), to: t.to, give: t.give, get: t.get, note: t.note }, 'Offer sent.').then(() => { APP.state.tdraft = null; APP.go('#trades'); }).catch(() => {});
  };
  const pickDrops = (t) => new Promise(resolve => {
    // If accepting would put you over the roster limit, choose who to drop first
    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam();
    const after = (b.rosters[team] || []).filter(e => e.slot !== 'IR').length - t.get.length + t.give.length;
    const over = after - LH.settings.rosterSize(s);
    if (over <= 0) return resolve([]);
    const keep = (b.rosters[team] || []).filter(e => t.get.indexOf(Number(e.id)) < 0);
    APP.dialog('Choose Who to Drop', '<p>This trade gives you ' + after + ' players, and the most is ' + LH.settings.rosterSize(s) + '. Pick ' + U.plural(over, 'player') + ' to drop.</p><form id="dropsF">' +
      keep.map(e => '<label class="check"><input type="checkbox" name="d" value="' + e.id + '"><span>' + U.esc(APP.player(e.id).n) + '</span></label>').join('') + '<button class="btn gold block" type="submit">Accept the Trade</button></form>');
    document.getElementById('dropsF').onsubmit = (ev) => { ev.preventDefault(); const ids = [].slice.call(ev.target.querySelectorAll('input:checked')).map(x => Number(x.value)); if (ids.length < over) return APP.toast('Pick ' + over + '.'); APP.closeDialog(); resolve(ids); };
  });
  const find = (id) => (APP.state.me.trades || []).filter(t => t.id === id)[0];
  APP.actions.tradeYes = (el) => { const t = find(el.getAttribute('data-id')); pickDrops(t).then(drops => APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: t.id, accept: true, dropTo: drops }, 'Trade accepted.')); };
  APP.actions.tradeNo = (el) => APP.confirm('Decline This Offer?', 'The other team will be told you said no.', 'Decline').then(y => { if (y) APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: el.getAttribute('data-id'), accept: false }, 'Declined.'); });
  APP.actions.tradeCancel = (el) => APP.run(el, 'tradeCancel', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Offer canceled.');
  APP.actions.tradeVeto = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: true }, 'Your veto vote is in.');
  APP.actions.tradeOk = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: false }, 'Thanks for voting.');
  APP.actions.tradeApprove = (el) => APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: true }, 'Approved.');
  APP.actions.tradeReject = (el) => APP.confirm('Veto This Trade?', 'Both teams will be told.', 'Veto It', true).then(y => { if (y) APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: false }, 'Vetoed.'); });
})();

;
/*
 * The app, part 7: the league, in the league site's own look. Standings (overall and by division), Total Points with
 * every week's scores and the weekly high scores, the playoff bracket, Money, Activity, League History (with the
 * commissioner's editor), League Rules (with the full scoring table), and the More menu.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc, st = APP.state;
  const chev = () => APP.icon('chev', 'chev');
  // Standings and Points, the same size on both pages (a page's own choices go on the next line)
  // Standings | Points, and the divisions beside it on the same row (they wrap only on the narrowest phones)
  // Standings | Points, with the division choices beside it on Standings. Together they run across the line (each
  // button as wide as its words plus an even share of the room left), at the same height as before; Total Points has an
  // invisible copy of the division choices, so Standings | Points is the same size on both pages.
  const divChoices = (mode, ghost) => {
    const divs = APP.state.boot.divisions || [], x = [['overall', 'Overall']].concat(divs.map(d => [d.id, d.name]));
    return divs.length ? '<div class="seg"' + (ghost ? ' aria-hidden="true" data-ghost' : ' role="group" aria-label="Choose standings"') + ' style="flex-grow:' + x.length + '">' +
      x.map(y => '<button type="button"' + (ghost ? ' tabindex="-1"' : ' data-go="#standings/' + esc(y[0]) + '"') + ' aria-pressed="' + (mode === y[0]) + '">' + esc(y[1]) + '</button>').join('') + '</div>' : '';
  };
  const sub = (cur, more) => '<div class="segs fill ' + (more ? 'two' : 'one') + '"><div class="seg" role="group" aria-label="Standings pages" style="flex-grow:2">' + [['standings', 'Standings'], ['points', 'Points']]
    .map(x => '<button type="button" data-go="#' + x[0] + '" aria-pressed="' + (cur === x[0]) + '">' + x[1] + '</button>').join('') + '</div>' + (more || '') + '</div>';
  const nameCell = (id) => '<div class="tw">' + APP.logo(id, 'sm') + '<div><div class="tn">' + esc(APP.team(id).name) + '</div>' + APP.mgr(id) + '</div></div>';
  const finished = () => Object.keys(APP.state.boot.results || {}).map(Number).sort((a, b) => a - b);
  const seasonTotal = (id) => U.sum(finished(), w => U.num(APP.state.boot.results[w][id]));

  // ---- Standings
  // The space a division's missing teams would take, so the page stays the same height (and Safari's bars don't jump)
  const padStand = () => document.querySelectorAll('.stand-pad').forEach(el => {
    const row = el.parentNode.querySelector('.tbl tbody tr:not(.cutline)');
    el.style.height = row ? Math.round(Number(el.getAttribute('data-rows')) * row.getBoundingClientRect().height) + 'px' : '0';
  });
  APP.views.standings = (mode) => {
    const b = APP.state.boot, s = APP.settings(), rows = b.standings || [], divs = b.divisions || [];
    mode = mode || 'overall';
    const started = rows.some(r => r.w + r.l + r.t > 0);
    let list = rows.slice();
    if (mode !== 'overall') list = list.filter(r => APP.team(r.id).division === mode);
    const ties = rows.some(r => r.t);
    const divSeg = divChoices(mode);
    const dp = LH.settings.divPlayoffs(s);
    let html = APP.title('Standings', dp ? 'The top ' + dp.per + ' in each division make the playoffs' : 'The top ' + s.playoffs.teams + ' make the playoffs') + sub('standings', divSeg);
    html += '<div class="card tbl-wrap"><table class="tbl cn stand' + (APP.dec() === 2 ? ' dec2' : '') + '"><colgroup><col class="c-rk"><col><col class="c-rec"><col class="c-pts"></colgroup>' +
      '<thead><tr><th>#</th><th>Team</th><th class="num">Record</th><th class="num">Points</th></tr></thead><tbody>';
    // The Playoff Line takes the place of the line between the last team in and the first team out
    // (playoffs by division: the line is in each division's own standings)
    const cut = dp ? (mode !== 'overall' ? dp.per : 0) : mode === 'overall' ? s.playoffs.teams : 0;
    const cutAt = cut && started && list.length > cut ? cut : -1;
    list.forEach((r, i) => {
      if (i === cutAt) html += '<tr class="cutline" aria-hidden="true"><td colspan="4"><div><span>Playoff Line</span></div></td></tr>';
      html += '<tr class="tap' + (i === cutAt - 1 ? ' cut-above' : '') + '" data-go="#teamview/' + esc(r.id) + '"><td class="rk">' + (mode === 'overall' ? r.rank : i + 1) + '</td><td class="tm">' + nameCell(r.id) + '</td><td class="num big">' + r.w + '-' + r.l + (ties ? '-' + r.t : '') + '</td><td class="num">' + APP.pts(r.pf) + '</td></tr>';
    });
    html += '</tbody></table></div>';
    const tb = { points: 'total points', h2h: 'head-to-head record, then total points', division: 'division record, then total points' }[s.schedule.tiebreak];
    if (tb) html += '<p class="sub" style="margin-top:10px">Ties in the standings are broken by ' + tb + '.</p>';
    // once the playoffs start, the bracket is here too
    if (b.bracket) html += APP.views.playoffs(true);
    // a division shows fewer teams; the space the others would take stays, so the page doesn't get shorter
    if (list.length < rows.length) { html += '<div class="stand-pad" data-rows="' + (rows.length - list.length) + '" aria-hidden="true"></div>'; APP.onScreen(padStand); }
    return html;
  };

  // ---- Total Points
  // Every team's score for each week: finished weeks, and this week so far
  const weekly = () => {
    const b = APP.state.boot, out = { max: 0, weeks: [] }, cur = b.week.shown && !(b.results || {})[b.week.shown] ? b.week.shown : 0;
    finished().forEach(w => { const sc = b.results[w]; Object.keys(sc).forEach(k => { out.max = Math.max(out.max, U.num(sc[k])); }); out.weeks.push({ n: w, live: false, scores: sc }); });
    if (cur) { const sc = {}; let any = false; Object.keys(b.scores || {}).forEach(id => { const a = U.num(b.scores[id].actual); if (a > 0) any = true; sc[id] = a; out.max = Math.max(out.max, a); }); if (any) out.weeks.push({ n: cur, live: true, scores: sc }); }
    return out;
  };
  // Weekly high scores (ties split the prize)
  const highs = () => finished().map(w => {
    const sc = APP.state.boot.results[w], ids = Object.keys(sc); if (!ids.length) return null;
    const top = Math.max.apply(null, ids.map(id => U.num(sc[id])));
    return { n: w, score: top, teams: ids.filter(id => U.num(sc[id]) === top) };
  }).filter(Boolean);
  const weekList = (id, W, hi, extra) => {
    const s = APP.settings(), fin = [];
    let rows = '', po = false;
    W.weeks.forEach(w => {
      const v = w.scores[id]; if (v == null) return;
      let rank = 1; Object.keys(w.scores).forEach(k => { if (U.num(w.scores[k]) > U.num(v)) rank++; });
      if (!w.live) fin.push({ n: w.n, v: U.num(v) });
      const high = !w.live && hi.some(h => h.n === w.n && h.teams.indexOf(id) > -1);
      if (w.n > s.schedule.regularWeeks && !po) { po = true; rows += '<div class="wsec">Playoffs</div>'; }
      rows += '<div class="wkr' + (high ? ' hi' : '') + (w.live ? ' live' : '') + '"><span class="wn">Week ' + w.n + '</span><span class="wb"><i style="width:' + (W.max > 0 ? Math.max(2, Math.round(U.num(v) / W.max * 100)) : 0) + '%"></i></span>' +
        '<b class="ws">' + APP.pts(v) + '</b><span class="wr">' + (w.live ? 'So Far' : APP.ordinal(rank)) + '</span></div>';
    });
    if (!rows) return '<div class="wkl"><p class="sub">No weekly scores yet.</p></div>';
    const more = (extra || []).map(x => '<span>' + x[0] + ': <b>' + x[1] + '</b></span>').join('');
    let sum = more ? '<div class="wkl-sum">' + more + '</div>' : '';
    if (fin.length > 1) sum = '<div class="wkl-sum">' + more + '<span>Average: <b>' + APP.projPts(U.sum(fin, x => x.v) / fin.length) + '</b></span></div>';
    return '<div class="wkl">' + sum + rows + '</div>';
  };
  APP.views.points = () => {
    const b = APP.state.boot, s = APP.settings(), W = weekly(), hi = highs(), open = APP.state.ptOpen || (APP.state.ptOpen = {});
    const reg = s.schedule.regularWeeks;
    const list = b.teams.map(t => {
      const regular = U.sum(finished().filter(w => w <= reg), w => U.num(b.results[w][t.id])), playoffs = U.sum(finished().filter(w => w > reg), w => U.num(b.results[w][t.id]));
      const live = W.weeks.filter(w => w.live)[0];
      return { id: t.id, total: U.round(regular + playoffs, 2), regular, playoffs, running: live ? U.round(regular + playoffs + U.num(live.scores[t.id]), 2) : 0 };
    }).sort((x, y) => y.total - x.total || y.running - x.running);
    const top = list.length ? list[0].total : 0, paid = (s.money.enabled ? (s.money.payouts.points || []).filter(x => x > 0).length : 3) || 3;
    let html = APP.title('Total Points', 'Every point from week 1 through the playoffs') + sub('points', divChoices('overall', true)) + '<div class="card race-list">';
    // the bars leave room for this week's points so far (the lighter part of each bar)
    const scale = list.reduce((m, t) => Math.max(m, t.total, t.running), 0);
    list.forEach((t, i) => {
      const width = scale > 0 ? Math.max(2, Math.round(t.total / scale * 100)) : 0, more = t.running > t.total && scale > 0 ? Math.round((t.running - t.total) / scale * 100) : 0;
      const row = '<div class="rk">' + (i + 1) + '</div>' + APP.logo(t.id, 'sm') + '<div class="who"><div class="tn">' + esc(APP.team(t.id).name) + '</div>' + APP.mgr(t.id) + '</div>' +
        '<div class="pr-t"><div class="tot">' + APP.pts(t.total) + '</div><div class="pb">' + (i === 0 ? 'Leader' : '−' + APP.ptsGap(top, t.total)) + '</div></div>' + chev() +
        '<div class="bar"><i style="width:' + width + '%"></i>' + (more ? '<i class="lv" style="width:' + more + '%"></i>' : '') + '</div>';
      const extra = (t.playoffs > 0 ? [['Regular Season', APP.pts(t.regular)], ['Playoffs', APP.pts(t.playoffs)]] : []).concat(t.running > t.total ? [['Including This Week', APP.pts(t.running)]] : []);
      html += '<details class="pr-d" data-act="ptToggle" data-id="' + esc(t.id) + '"' + (open[t.id] ? ' open' : '') + '><summary class="pr' + (i < paid && top > 0 ? ' paid' : '') + '">' + row + '</summary>' + weekList(t.id, W, hi, extra) + '</details>';
    });
    html += '</div>';
    if (s.money.enabled && s.money.weeklyPrize) {
      html += APP.section('Weekly High Score');
      if (!hi.length) html += '<div class="card empty"><p class="sub">No weekly winners yet. Each week’s winner shows here once the week is final.</p></div>';
      else {
        // (each week's card opens that week's matchups)
        html += '<div class="weeks">' + hi.map(h => '<a class="card wk" href="#week/' + h.n + '" data-go="#week/' + h.n + '" data-from="#points|Total Points"><div class="k">Week ' + h.n + '</div>' + h.teams.map(id => '<div class="v">' + esc(APP.team(id).name) + (h.teams.length > 1 ? ' <span class="sub">(1/' + h.teams.length + ')</span>' : '') + '</div>').join('') + '<div class="s">' + APP.pts(h.score) + '</div></a>').join('') + '</div>';
        // (each team opens its insights, while Insights is on)
        const tally = {}, ins = !!(APP.insightsOn && APP.insightsOn());
        hi.forEach(h => h.teams.forEach(id => { const t = tally[id] = tally[id] || { wins: 0, won: 0 }; t.wins += 1 / h.teams.length; t.won += s.money.weeklyPrize / h.teams.length; }));
        html += '<div class="card" style="margin-top:12px"><table class="tbl cn"><thead><tr><th>Team</th><th class="num">Wins</th></tr></thead><tbody>' +
          Object.keys(tally).sort((x, y) => tally[y].wins - tally[x].wins || tally[y].won - tally[x].won).map(id => '<tr' + (ins ? ' class="tap" data-go="#league/ti/' + esc(id) + '" data-from="#points|Total Points"' : '') + '><td class="tm">' + nameCell(id) + '</td><td class="num big">' + U.round(tally[id].wins, 2) + '</td></tr>').join('') + '</tbody></table></div>';
      }
    }
    return html;
  };
  // A tap on a team opens its weekly scores (the app's click handler stops the browser's own toggle, so it's done here)
  APP.actions.ptToggle = (el, e) => {
    const sm = e && e.target.closest('summary');
    if (!sm || sm.parentNode !== el) return;
    el.open = !el.open; APP.state.ptOpen[el.getAttribute('data-id')] = el.open;
  };

  // ---- Playoffs
  // The bracket: its own page (Playoff Bracket, from More, League, and This Week's Matchups in the playoffs), and part
  // of the Standings page once the playoffs start. On a computer every round shows side by side; on a phone one round
  // at a time, swiped left and right (or with the arrows), starting at this week's round. A matchup opens that week's
  // matchup page (this week's, or a past week's), whose back link comes back to the bracket.
  APP.views.playoffs = (inStandings) => {
    const b = APP.state.boot, s = APP.settings(), br = b.bracket, wk = b.week.shown || 0, cur = b.week.current || wk;
    if (!br) {
      const byId = U.byKey(b.standings || [], 'id'), rows = LH.season.seeds(s, b.standings || []).map(x => byId[x.team]).filter(Boolean), pw = LH.settings.playoffWeeks(s);
      return APP.title('Playoffs', 'If the season ended today (weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + ')') +
        '<div class="card status-list">' + rows.map((r, i) => '<div class="st alive"><span class="sd">' + (i + 1) + '</span>' + nameCell(r.id) + '<span class="tag">' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + '</span></div>').join('') + '</div>';
    }
    const hl = APP.state.hlTeam || '', status = {}, from = inStandings === true ? '#standings|Standings' : '#playoffs|Playoff Bracket';
    const seeds = LH.season.seeds(s, b.standings || []), shown = LH.season.shownSeeds(s, seeds), sd = (x) => (x && x.team && shown[x.team]) || (x && x.seed) || '';
    const rname = (r) => r.name === 'Championship' ? APP.champName() : r.name;
    const glab = (name, week) => '<div class="glab"><b>' + esc(name) + '</b><span>' + esc(week) + '</span></div>';
    const view = (x, g, r) => {
      if (!x || x.tbd || !x.team) return { team: '', seed: '', score: null, proj: null, done: false };
      // (this week's round: the live score; a round of two weeks adds the week before it, and shows its projection only
      // in its last week, when that's the round's total)
      const sc = (b.scores || {})[x.team];
      if (r.weeks.indexOf(wk) > -1 && sc) {
        const before = r.weeks.filter(w => w < wk).reduce((a, w) => a + U.num(((b.results || {})[w] || {})[x.team]), 0), last = wk === r.weeks[r.weeks.length - 1];
        return { team: x.team, seed: sd(x), score: before + U.num(sc.actual), proj: last ? before + U.num(sc.proj) : null, done: last && !!(sc.final || sc.done), sc };
      }
      return { team: x.team, seed: sd(x), score: x.score != null ? x.score : null, proj: null, done: !!g.winner };
    };
    // which round is this week's (the first one not finished once the season's over)
    let at = br.rounds.findIndex(r => r.weeks.indexOf(wk) > -1);
    if (at < 0) at = br.rounds.findIndex(r => r.games.some(g => !g.bye && !g.winner));
    if (at < 0) at = br.rounds.length - 1;
    const rounds = br.rounds.map((r, i) => {
      const future = r.weeks[0] > wk && wk, games = r.games.slice().sort((x, y) => (x.kind === 'third') - (y.kind === 'third'));
      const last = r.weeks[r.weeks.length - 1], past = last < cur && !(r.weeks.indexOf(wk) > -1);
      const cell = (g, copy) => {
        if (g.bye) return '';
        const A = view(g.a, g, r), B = view(g.b, g, r);
        let w = g.winner;
        if (!w && A.team && B.team && A.done && B.done && A.score != null) w = A.score > B.score ? 'a' : B.score > A.score ? 'b' : '';
        if (w === 'a' || w === 'b') {
          const Wt = w === 'a' ? A : B, Lt = w === 'a' ? B : A;
          if (g.kind === 'final') { status[Wt.team] = { label: 'Champion' }; status[Lt.team] = { label: 'Runner-Up', out: true }; }
          else if (g.kind === 'third') { status[Wt.team] = { label: '3rd Place', out: true }; status[Lt.team] = { label: '4th Place', out: true }; }
          else status[Lt.team] = { label: 'Out', out: true };
        }
        // (a game being played: each team's projection under its score, the one projected to win in the win color,
        // like This Week's matchups)
        const fav = !w && A.proj != null && B.proj != null && !(A.done && B.done) ? (A.proj > B.proj ? 'a' : B.proj > A.proj ? 'b' : '') : '';
        const row = (S, win, lose, fv) => {
          if (!S.team) return '<div class="bteam tbd"><span class="sd">' + esc(S.seed || '') + '</span><span class="bnm">TBD</span></div>';
          const pj = !S.done && S.proj != null ? '<span class="pj">Proj. ' + APP.projPts(S.proj, S.score) + APP.trend(S.sc) + '</span>' : '';
          return '<div class="bteam' + (win ? ' win' : '') + (lose ? ' lose' : '') + (fv ? ' fav' : '') + (hl === S.team ? ' hl' : '') + '"><span class="sd">' + esc(S.seed || '') + '</span>' + APP.logo(S.team, 'sm') + '<span class="bnm">' + esc(APP.team(S.team).name) + '</span>' + (future || S.score == null ? '' : '<b class="bsc">' + APP.pts(S.score) + '</b>') + pj + '</div>';
        };
        const inner = row(A, w === 'a', w === 'b', fav === 'a') + row(B, w === 'b', w === 'a', fav === 'b'), cls = 'card bgame' + (g.kind === 'final' && w ? ' champ' : '');
        // this week's game opens this week's matchup; a finished one opens that week's; one still to come opens nothing
        const to = !A.team || !B.team || future ? '' : r.weeks.indexOf(wk) > -1 ? '#m/' + A.team + '/' + B.team : past ? '#wm/' + last + '/' + A.team + '/' + B.team : '';
        return to && !copy ? '<a class="' + cls + '" href="' + esc(to) + '" data-go="' + esc(to) + '" data-from="' + esc(from) + '" aria-label="Matchup details for ' + esc(APP.team(A.team).name + ' vs ' + APP.team(B.team).name) + '">' + inner + '</a>' : '<div class="' + cls + '">' + inner + '</div>';
      };
      // Each game has its own slot, in bracket order (a bye keeps its place, unseen), so on a computer every game sits
      // between the two that lead to it, with lines between them. The round's name and week go over its first game (on
      // a phone, in the row with the arrows instead), and the third place game right under the championship with its
      // own name and week over it (an unseen copy of it above the championship keeps the championship level with the
      // games before it).
      const main = games.filter(g => g.kind !== 'third'), third = games.filter(g => g.kind === 'third')[0];
      const wkName = 'Week ' + r.weeks.join(' and '), firstAt = main.findIndex(g => !g.bye);
      const thirdBox = (copy) => '<div class="gthird' + (copy ? ' ghost" aria-hidden="true' : '') + '">' + glab('Third Place Game', wkName) + cell(third, copy) + '</div>';
      const slot = (g, j) => g.bye ? '<div class="gslot bye"></div>' : '<div class="gslot">' + (third ? thirdBox(true) : '') + '<div class="gbox' + (j === firstAt ? ' gfirst' : '') + '">' + (j === firstAt ? glab(rname(r), wkName) : '') + cell(g) + '</div>' + (third ? thirdBox(false) : '') + '</div>';
      return '<div class="round' + (i === at ? ' now' : '') + (third ? ' fin' : '') + '" data-i="' + i + '" data-rn="' + esc(rname(r)) + '" data-rw="' + esc(wkName) + '"><div class="rhd">' + glab(rname(r), wkName) + '</div><div class="games">' + main.map(slot).join('') + '</div></div>';
    }).join('');
    APP.state.poList = seeds.map(x => { const st0 = status[x.team] || { label: 'Alive' }; return { team: x.team, seed: shown[x.team] || x.seed, label: st0.label, out: !!st0.out }; });
    const list = seeds.map(x => { const st = status[x.team] || { label: 'Alive' }; return '<button type="button" class="st ' + (st.out ? 'out' : 'alive') + (hl === x.team ? ' hl' : '') + '" data-act="hlTeam" data-id="' + esc(x.team) + '"><span class="sd">' + (shown[x.team] || x.seed) + '</span>' + nameCell(x.team) + '<span class="tag">' + esc(st.label) + '</span></button>'; }).join('');
    // (a phone: one row with the arrows, the round on screen, the dots, and its week; a computer shows every round)
    const n = br.rounds.length, nav = '<div class="bk-nav"><button type="button" class="wkstep" data-act="bkStep" data-d="-1" aria-label="Round before">' + APP.icon('back') + '</button>' +
      '<b class="bk-r">' + esc(rname(br.rounds[at])) + '</b><div class="bk-dots" aria-hidden="true">' + br.rounds.map((r, i) => '<i' + (i === at ? ' class="on"' : '') + '></i>').join('') + '</div>' +
      '<span class="bk-w">Week ' + br.rounds[at].weeks.join(' and ') + '</span><button type="button" class="wkstep nx" data-act="bkStep" data-d="1" aria-label="Round after">' + APP.icon('back') + '</button></div>';
    // (a computer, when the whole bracket doesn't fit, and always on the Standings page: two rounds at a time, with the
    // arrows by the heading)
    const arrows = n > 2 ? '<div class="bk-arr"><button type="button" class="wkstep" data-act="bkStep" data-d="-1" aria-label="Rounds before">' + APP.icon('back') + '</button>' +
      '<button type="button" class="wkstep nx" data-act="bkStep" data-d="1" aria-label="Rounds after">' + APP.icon('back') + '</button></div>' : '';
    APP.onScreen(() => bkInit(at));
    const inSt = inStandings === true;
    return (inSt ? '<div class="bk-hd' + (st.bkTwo ? ' two' : '') + '">' + APP.section('Playoff Bracket', 'Click matchup for further details') + arrows + '</div>'
      : APP.title('Playoff Bracket', 'Click matchup for further details').replace('<div class="ph', '<div class="ph bk-ph' + (st.bkTwo ? ' two' : '')).replace('</h1>', '</h1>' + arrows)) +
      '<div class="bk' + (n > 1 ? ' multi' : '') + (inSt ? ' in-st' : '') + (st.bkAll ? ' all' : '') + (st.bkTwo ? ' two' : '') + '">' + (n > 1 ? nav : '') + '<div class="bracket' + (hl ? ' focus' : '') + '" style="--rounds:' + n + '">' + rounds + '</div></div>' +
      (list ? '<div class="po-teams' + (inSt ? ' in-st' : '') + '">' + APP.section('Playoff Teams') + '<div class="card status-list">' + list + '</div></div>' : '');
  };
  // The phone's one-round view: starts at this week's round (or the one already on screen), and the arrows and dots
  // follow the swipe
  const bkScroller = () => document.querySelector('.bk .bracket');
  const bkIndex = (el) => Math.round(el.scrollLeft / Math.max(1, el.clientWidth));
  const bkMark = () => {
    const el = bkScroller(); if (!el) return;
    const i = bkIndex(el), n = el.children.length;
    // (a phone: only as tall as the round on screen, so a round with fewer games doesn't leave a gap under it)
    const r = el.children[i]; el.style.height = r && el.scrollWidth > el.clientWidth + 2 ? r.offsetHeight + 'px' : '';
    document.querySelectorAll('.bk-dots i').forEach((d, j) => d.classList.toggle('on', j === i));
    const rn = document.querySelector('.bk-nav .bk-r'), rw = document.querySelector('.bk-nav .bk-w');
    if (r && rn) rn.textContent = r.getAttribute('data-rn') || ''; if (r && rw) rw.textContent = r.getAttribute('data-rw') || '';
    const btns = document.querySelectorAll('.bk-nav .wkstep'); if (btns.length === 2) { btns[0].disabled = i <= 0; btns[1].disabled = i >= n - 1; }
  };
  // On a computer, the bracket's own page shows the whole bracket when every round gets at least 230 pixels (after the
  // room for the lines between rounds) and every team's name fits its column (its letters narrowed a little at most);
  // the Standings page, or a bracket that doesn't fit, shows two rounds at a time, with arrows by the heading. A phone
  // shows one round at a time.
  const namesFit = (bk, w) => { const c = namesFit.c || (namesFit.c = document.createElement('canvas').getContext('2d')); c.font = '700 14.5px Archivo, Arial, sans-serif';
    return [].every.call(bk.querySelectorAll('.bteam .bnm'), e => c.measureText(e.textContent).width * 0.82 <= w - 145); };
  const bkLayout = () => {
    const bk = document.querySelector('.bk'), el = bkScroller(); if (!bk || !el) return;
    const n = Math.max(1, el.children.length), wide = window.innerWidth >= 760, w = (bk.clientWidth - (n - 1) * 36) / n;
    const all = wide && !bk.classList.contains('in-st') && w >= 230 && namesFit(bk, w), two = wide && !all && n > 1;
    st.bkAll = all || two; st.bkTwo = two;
    bk.classList.toggle('all', all || two); bk.classList.toggle('two', two);
    const hd = document.querySelector('.bk-hd, .bk-ph'); if (hd) hd.classList.toggle('two', two);
    if (two) bkWindow();
  };
  // (two rounds at a time: this week's round and the next, or the last two)
  const bkWindow = () => {
    const el = bkScroller(); if (!el) return;
    const n = el.children.length, k = Math.max(0, Math.min(st.bkK != null && st.bkKFor === location.hash ? st.bkK : st.bkAt0 || 0, n - 2));
    st.bkK = k; st.bkKFor = location.hash;
    [].forEach.call(el.children, (r, i) => { r.classList.toggle('off', i < k || i > k + 1); r.classList.toggle('w0', i === k); r.classList.toggle('w1', i === k + 1); });
    const b = document.querySelectorAll('.bk-arr .wkstep'); if (b.length === 2) { b[0].disabled = k <= 0; b[1].disabled = k >= n - 2; }
  };
  window.addEventListener('resize', () => { if (!document.querySelector('.bk')) return; const was = st.bkAll + ':' + st.bkTwo; bkLayout(); if (was !== st.bkAll + ':' + st.bkTwo) { bkMark(); if (APP.fitAll) APP.fitAll(); } });
  const bkInit = (at) => {
    st.bkAt0 = at;
    bkLayout();
    const el = bkScroller(); if (!el) return;
    const keep = st.bkAt != null && st.bkFor === location.hash ? st.bkAt : at;
    el.scrollLeft = keep * el.clientWidth; st.bkAt = keep; st.bkFor = location.hash;
    if (!el._bk) { el._bk = true; el.addEventListener('scroll', () => { clearTimeout(el._bkT); el._bkT = setTimeout(() => { st.bkAt = bkIndex(el); st.bkFor = location.hash; bkMark(); }, 80); }, { passive: true }); }
    bkMark();
  };
  APP.actions.bkStep = (btn) => { const el = bkScroller(); if (!el) return;
    if (st.bkTwo) { st.bkK = Math.max(0, Math.min(el.children.length - 2, (st.bkK || 0) + Number(btn.getAttribute('data-d')))); st.bkKFor = location.hash; bkWindow(); if (APP.fitAll) APP.fitAll(); return; }
    const i = Math.max(0, Math.min(el.children.length - 1, bkIndex(el) + Number(btn.getAttribute('data-d')))); el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' }); };
  APP.actions.hlTeam = (el) => { const id = el.getAttribute('data-id'); APP.state.hlTeam = APP.state.hlTeam === id ? '' : id; APP.render(); };

  // ---- Activity
  // Each move: the team (smaller), then each player added (a green +) over each player dropped (a red −), with how
  // they came: (Waiver), (Free Agent), (Trade), and so on. A trade shows once, both teams' sides together. A claim that
  // didn't go through isn't here: each manager sees their own under My Claims, Recent Results. Every change the
  // commissioner makes is here too (a move that was undone stays, marked Undone). Tap any of them for the details and
  // the commissioner's note; from there the commissioner can undo a move.
  const HOW = { add: 'Free Agent', claim: 'Waiver', swap: 'Bye-Week Swap', commish: 'Commissioner', undo: 'Commissioner' };
  const pRow = (id, plus, how) => { const p = APP.player(id); return '<div class="act-p"><span class="act-i ' + (plus ? 'in' : 'out') + '" aria-label="' + (plus ? 'Added' : 'Dropped') + '">' + (plus ? '+' : '−') + '</span><span class="act-pos">' + esc(APP.pos(p.pos)) + '</span><b>' + esc(p.n) + '</b>' + (how ? ' <span class="act-how">(' + esc(how) + ')</span>' : '') + '</div>'; };
  const side = (team, adds, drops, how, gave, fee, extra, tail) => '<div class="act-s">' + APP.logo(team, 'sm') + '<div class="act-b"><div class="act-t"><span class="tn">' + esc(APP.team(team).name) + (fee ? ' (' + APP.money(fee) + ')' : '') + '</span>' + (extra || '') + '</div>' +
    (adds || []).map(id => pRow(id, true, how)).join('') + (drops || []).map(id => pRow(id, false, gave && gave.indexOf(id) > -1 ? 'Trade' : '')).join('') + (tail || '') + '</div></div>';
  const tag = (text, cls) => '<span class="act-tag' + (cls ? ' ' + cls : '') + '">' + esc(text) + '</span>';
  const plain = (v) => { const n = U.num(v); return String(Math.round(n * 100) / 100); };
  const keptOf = (t) => t.keep != null ? !!t.keep : !!t.keepCount;
  // What a commissioner's change did, a line at a time (plain words, for the list and the details)
  APP.fixLines = (t) => {
    const f = t.fix || {}, s = APP.settings(), nm = (id) => esc(APP.team(id).name), pn = (id) => esc(APP.player(id).n);
    switch (f.kind) {
      case 'count': return ['Transactions: ' + f.from + ' to ' + f.to + (s.money.enabled && f.fees && f.fees[0] !== f.fees[1] ? ' (fees ' + APP.money(f.fees[0]) + ' to ' + APP.money(f.fees[1]) + ')' : '')];
      case 'score': return ['Week ' + f.week + ' score: ' + APP.pts(f.from) + ' to ' + APP.pts(f.to) + (f.back ? ' (back to the players’ points)' : '')];
      case 'stats': return [pn(f.player) + ', week ' + f.week + ': ' + APP.pts(f.from) + ' to ' + APP.pts(f.to) + ' points' + (f.back ? ' (back to ESPN’s stats)' : f.pts ? ' (points set by the commissioner)' : '')]
        .concat((f.changes || []).length ? [(f.changes || []).slice(0, 4).map(c => esc(LH.scoring.label(c[0])) + ' ' + plain(c[1]) + ' to ' + plain(c[2])).join(', ') + ((f.changes || []).length > 4 ? ', and ' + ((f.changes || []).length - 4) + ' more' : '')] : [])
        .concat((f.teams || []).filter(x => x[1] !== x[2]).map(x => nm(x[0]) + ' week ' + f.week + ' score: ' + APP.pts(x[1]) + ' to ' + APP.pts(x[2])));
      case 'lineup': return ['Week ' + f.week + ' lineup: ' + (f.moves || []).map(m => pn(m[0]) + ' to ' + esc(m[2] === 'BN' ? 'Bench' : APP.slot(m[2]))).join(', '), 'Score: ' + APP.pts(f.from) + ' to ' + APP.pts(f.to)];
      case 'rescore': return ['Week ' + f.week + ' scored again with the latest stats'].concat((f.teams || []).map(x => nm(x[0]) + ': ' + APP.pts(x[1]) + ' to ' + APP.pts(x[2])));
      case 'order': return ['Waiver order: ' + (f.to || []).slice(0, 3).map((id, i) => (i + 1) + '. ' + nm(id)).join(', ') + ((f.to || []).length > 3 ? ', and so on' : '')];
      case 'faab': return ['Waiver budget: ' + APP.money(f.from) + ' to ' + APP.money(f.to)];
    }
    return ['Changed by the commissioner'];
  };
  const fixTitle = { count: 'Changed a Transaction Count', score: 'Changed a Score', stats: 'Changed a Player’s Stats', lineup: 'Changed a Lineup', rescore: 'Scored a Week Again', order: 'Changed the Waiver Order', faab: 'Changed a Waiver Budget' };
  // (a line from the commissioner's note, cut short in the list: the whole note is in the details)
  const notePeek = (note) => note ? '<div class="act-n peek" title="' + esc(note) + '">“' + esc(note) + '”</div>' : '';
  const leagueSide = (body, extra) => { const s = APP.settings(); return '<div class="act-s">' + APP.logo({ name: s.league.name, logo: s.brand.logo }, 'sm') + '<div class="act-b"><div class="act-t"><span class="tn">' + esc(s.league.name) + '</span>' + (extra || '') + '</div>' + body + '</div></div>'; };
  // 30 a page, newest first (#activity/2 is the next 30); each page is asked for once a minute at most
  const actLoad = (page) => {
    const st = APP.state, got = (st.actPages = st.actPages || {});
    if ((got[page] || {}).busy) return;
    got[page] = Object.assign({}, got[page], { busy: true });
    APP.api('activity', { page }).then(r => {
      st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players || {});
      got[page] = { d: r, at: Date.now() };
    }).catch(e => { got[page] = { d: (got[page] || {}).d, err: e.message, at: Date.now() }; })
      .then(() => { if (APP.route().name === 'activity') APP.render(); });
  };
  // after a commissioner's change: Activity, a team's moves, and any finished week the app kept are asked for again
  APP.afterFix = () => { APP.state.actPages = {}; APP.state.teamMoves = {}; APP.state.txCounts = null; APP.state.weeks = {}; };
  // One entry on the list: a move, a trade (both sides), undoing one (both sides of a trade), or a commissioner's change
  APP.actItem = (t, list, i) => {
    const s = APP.settings(), showFee = s.money.enabled && s.money.showFees, when = '<span class="act-w">' + esc(U.when(t.at, { date: true }).replace(/,[^,]*$/, '')) + '</span>';
    const open = ' data-act="actOpen" data-i="' + i + '" role="button" tabindex="0"';
    const undone = t.undone ? tag(keptOf(t) ? 'Undone (still counts)' : 'Undone', 'off') : '';
    if (t.type === 'trade') {
      const other = t.tradeId ? list.filter(x => x !== t && x.type === 'trade' && x.tradeId === t.tradeId)[0] : null;
      const gaveA = other ? other.adds : t.drops, gaveB = other ? t.adds : [];
      return '<div class="act trade' + (t.undone ? ' gone' : '') + '"' + open + '><div class="act-k">Trade' + undone + when + '</div>' + side(t.team, t.adds, t.drops, 'Trade', gaveA, showFee && t.fee) + (other ? side(other.team, other.adds, other.drops, 'Trade', gaveB, showFee && other.fee) : '') + '</div>';
    }
    if (t.type === 'undo') {
      const pair = t.undoId ? list.filter(x => x.type === 'undo' && x.undoId === t.undoId) : [t];
      const head = '<div class="act-k">Commissioner Undid ' + (pair.length > 1 || t.tradeId ? 'a Trade' : 'a Move') + when + '</div>';
      return '<div class="act boss"' + open + '>' + head + pair.map(x => side(x.team, x.adds, x.drops, '')).join('') + (keptOf(t) ? '<div class="act-n">Still counts toward their transactions</div>' : '') + notePeek(t.note) + '</div>';
    }
    if (t.type === 'fix') {
      const lines = APP.fixLines(t).map(l => '<div class="act-fx">' + l + '</div>').join('');
      const head = '<div class="act-k">Commissioner ' + esc(fixTitle[(t.fix || {}).kind] || 'Change') + when + '</div>';
      return '<div class="act boss"' + open + '>' + head + (t.team ? side(t.team, [], [], '', null, 0, '', lines) : leagueSide(lines)) + notePeek(t.note) + '</div>';
    }
    // (a commissioner's lineup change from before these were described just says so)
    const tail = t.type === 'commish' && !(t.adds || []).length && !(t.drops || []).length ? '<div class="act-fx">Changed the lineup</div>' : '';
    const note = (t.type === 'commish' && t.counted ? '<div class="act-n">Counts toward their transactions</div>' : '') +
      ((t.type === 'commish' || t.type === 'undo') && t.note && !/^(Commissioner move|Commissioner changed the lineup)$/.test(t.note) ? notePeek(t.note) : '');
    return '<div class="act' + (t.type === 'commish' ? ' boss' : '') + (t.undone ? ' gone' : '') + '"' + open + '>' + side(t.team, t.adds, t.drops, HOW[t.type] || '', null, showFee && t.fee, undone + when, tail + note) + '</div>';
  };
  // The list, with each trade (and each undone trade) once
  APP.actItems = (list) => list.map((t, i) => {
    const g = t.type === 'trade' && t.tradeId ? list.filter(x => x.type === 'trade' && x.tradeId === t.tradeId) : t.type === 'undo' && t.undoId ? list.filter(x => x.type === 'undo' && x.undoId === t.undoId) : null;
    return g && g[0] !== t ? '' : APP.actItem(t, list, i);
  }).join('');
  APP.views.activity = (pg) => {
    const page = Math.max(1, Math.floor(Number(pg)) || 1);
    const have = (APP.state.actPages || {})[page], head = APP.title('Activity', 'Every pickup, drop, and trade, and every change the commissioner makes');
    if (!have || (!have.busy && Date.now() - have.at > (have.err ? 3000 : 60000))) actLoad(page);
    if (!have || !have.d) return head + (have && have.err ? '<div class="err">' + esc(have.err) + '</div><button class="btn" data-go="#activity/' + page + '">Try Again</button>' : '<div class="loading"><span class="spin"></span>Loading the moves…</div>');
    const d = have.d, last = d.pages || 1, list = d.tx || [];
    APP.state.actList = list;
    const items = APP.actItems(list);
    const pager = last > 1 ? '<div class="pager">' + (d.page > 1 ? '<a class="btn sm" href="#activity/' + (d.page - 1) + '">Previous Page</a>' : '<span></span>') +
      '<span class="pg">Page ' + d.page + ' of ' + last + '</span>' + (d.page < last ? '<a class="btn sm" href="#activity/' + (d.page + 1) + '">Next Page</a>' : '<span></span>') + '</div>' : '';
    return head + '<div class="card list acts">' + (items || '<div class="item two"><div class="faint">Nothing yet.</div><div></div></div>') + '</div>' + pager;
  };
  // ---- One entry's details: what happened and when, whether it was undone, and the commissioner's note. The
  // commissioner can undo a pickup, claim, drop, or trade from here (not in a league whose moves come from ESPN).
  APP.canUndo = (t) => APP.isCommish() && !APP.onEspn() && !APP.settings().data.mirror && !t.undone && ['add', 'claim', 'drop', 'trade'].indexOf(t.type) > -1;
  APP.actDetails = (t, list) => {
    // (a trade copied from ESPN has no trade id: it's just its own team's side)
    const s = APP.settings(), pair = t.type === 'trade' && t.tradeId ? list.filter(x => x.type === 'trade' && x.tradeId === t.tradeId) : t.type === 'undo' && t.undoId ? list.filter(x => x.type === 'undo' && x.undoId === t.undoId) : [t];
    const who = (x) => '<b>' + esc(APP.team(x.team).name) + '</b>';
    const plist = (ids) => APP.and((ids || []).map(id => esc(APP.player(id).n)));
    const moveLines = (x) => [(x.adds || []).length ? (x.type === 'undo' ? 'Got back ' : 'Added ') + plist(x.adds) : '', (x.drops || []).length ? (x.type === 'undo' ? 'Lost ' : 'Dropped ') + plist(x.drops) : ''].filter(Boolean);
    // (each one a sentence: "Added A. Dropped B.")
    const said = (x) => moveLines(x).map(l => l + '.').join(' ');
    let title = 'Move', body = '';
    if (t.type === 'fix') { title = fixTitle[(t.fix || {}).kind] || 'Commissioner Change'; body = (t.team ? '<p>' + who(t) + '</p>' : '') + APP.fixLines(t).map(l => '<p>' + l + '</p>').join(''); }
    else if (t.type === 'trade') { title = 'Trade'; body = pair.map(x => '<p>' + who(x) + ': ' + said(x) + '</p>').join(''); }
    else if (t.type === 'undo') { title = pair.length > 1 || t.tradeId ? 'Undid a Trade' : 'Undid a Move'; body = pair.map(x => '<p>' + who(x) + ': ' + said(x) + '</p>').join('') + '<p>' + (keptOf(t) ? 'It still counts toward their transactions.' : 'It doesn’t count toward their transactions.') + '</p>'; }
    else {
      title = { add: 'Free Agent Pickup', claim: 'Waiver Claim', drop: 'Drop', swap: 'Bye-Week Swap', commish: 'Commissioner Move' }[t.type] || 'Move';
      body = '<p>' + who(t) + ': ' + (said(t) || 'Changed the lineup.') + '</p>' + (t.type === 'commish' && t.counted != null ? '<p>' + (t.counted ? 'It counts toward their transactions.' : 'It doesn’t count toward their transactions.') + '</p>' : '');
    }
    if (t.fee && s.money.enabled && s.money.showFees) body += '<p class="sub">Fee: ' + APP.money(t.fee) + '</p>';
    body += '<p class="sub">' + esc(U.when(t.at, { date: true })) + '</p>';
    if (t.undone) body += '<div class="act-note"><b>Undone by the commissioner' + (t.undoneAt ? ' on ' + esc(U.when(t.undoneAt, { date: true }).replace(/,[^,]*$/, '')) : '') + '.</b> ' + (keptOf(t) ? 'It still counts toward their transactions.' : 'It doesn’t count toward their transactions.') + (t.undoNote ? '<p>“' + esc(t.undoNote) + '”</p>' : '') + '</div>';
    const boss = t.type === 'fix' || t.type === 'undo' || t.type === 'commish';
    if (boss) body += '<div class="act-note"><b>Note from the commissioner</b>' + (t.note && !/^(Commissioner move|Commissioner changed the lineup)$/.test(t.note) ? '<p>' + esc(t.note) + '</p>' : '<p class="sub">No note.</p>') + '</div>';
    if (APP.canUndo(t)) body += '<div class="btns"><button class="btn" data-act="undoAsk" data-id="' + esc(t.id) + '">Undo This ' + (t.type === 'trade' ? 'Trade' : 'Move') + '</button></div>';
    return { title, body };
  };
  APP.actions.actOpen = (el) => {
    const list = APP.state.actList || [], t = list[Number(el.getAttribute('data-i'))];
    if (!t) return;
    APP.state.actOpen = { t, list };
    const d = APP.actDetails(t, list);
    APP.dialog(d.title, d.body, { noFocus: true, cls: 'act-dlg' });
  };
  document.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches && e.target.matches('.act[data-act="actOpen"]')) { e.preventDefault(); APP.actions.actOpen(e.target); } });
  // Undoing a move: what happens, whether it still counts toward the team's transactions, and a note for everyone
  APP.undoForm = (t, list) => {
    const pair = t.type === 'trade' && t.tradeId ? list.filter(x => x.type === 'trade' && x.tradeId === t.tradeId) : [t], names = APP.and(pair.map(x => esc(APP.team(x.team).name)));
    const what = pair.map(x => [(x.adds || []).length ? APP.and(x.adds.map(id => esc(APP.player(id).n))) + ((x.adds || []).length > 1 ? ' leave ' : ' leaves ') + esc(APP.team(x.team).name) : '',
      (x.drops || []).length ? APP.and(x.drops.map(id => esc(APP.player(id).n))) + ((x.drops || []).length > 1 ? ' come back' : ' comes back') : ''].filter(Boolean).join(', and ')).join('. ');
    return '<form data-form="undoMove" data-id="' + esc(t.id) + '"><p>' + what + '.</p>' +
      '<label class="check"><input type="checkbox" name="keep"><span><b>Keep it in ' + names + '’s transaction count' + (pair.length > 1 ? 's' : '') + '</b><br><span class="muted small">Leave this off to take it off the count' + (APP.settings().money.enabled ? ' (and its fee)' : '') + '.</span></span></label>' +
      '<label class="field"><span>Note for the league (optional)</span><textarea class="input" name="note" maxlength="300" placeholder="Why you’re undoing it"></textarea><small>Everyone sees it in Activity.</small></label>' +
      '<button class="btn gold block" type="submit">Undo the ' + (t.type === 'trade' ? 'Trade' : 'Move') + '</button></form>';
  };
  APP.actions.undoAsk = (el) => {
    const id = el.getAttribute('data-id'), o = APP.state.actOpen || {}, list = o.list || [], t = list.filter(x => x.id === id)[0];
    if (!t) return;
    APP.dialog(t.type === 'trade' ? 'Undo This Trade?' : 'Undo This Move?', APP.undoForm(t, list), { noFocus: true });
  };
  APP.forms.undoMove = (f) => {
    const btn = f.querySelector('button[type=submit]');
    return APP.run(btn, 'undo', { id: f.getAttribute('data-id'), keep: f.keep.checked, note: f.note.value }, 'Undone. It’s in Activity.').then(() => { APP.closeDialog(); APP.afterFix(); APP.render(); }).catch(() => {});
  };

  // ---- Money
  APP.views.money = () => {
    const b = APP.state.boot, m = b.money, s = APP.settings();
    if (!m) return APP.title('Money') + '<div class="card empty"><p class="sub">This league doesn’t track money in the app.</p></div>';
    const paidIn = U.sum(m.teams, r => r.paid);
    let html = APP.title('Money', 'Dues, fees, and winnings for every manager') +
      '<div class="card pot split"><div><div class="sub">Total Pot</div><div class="big">' + APP.money(m.pot) + '</div></div><div class="parts"><div><span>Entry Fees</span><b>' + APP.money(m.entries) + '</b></div><div><span>Keeper Fees</span><b>' + APP.money(m.keeperFees) + '</b></div>' +
      '<div><span>Transaction Fees</span><b>' + APP.money(m.fees) + '</b></div><div><span>Paid In So Far</span><b>' + APP.money(paidIn) + '</b></div></div></div>';
    const line = (label, v) => '<div><span>' + esc(label) + '</span><b>' + APP.money(v, true) + '</b></div>';
    const count = (n) => n ? ' (' + n + ')' : '';
    // one line per keeper: "Keeper Fee (J. Sample, R2)"
    const keeperLines = (r) => (r.keepers && r.keepers.length ? r.keepers : r.keeper ? [{ fee: r.keeper }] : []).map(k => {
      const p = k.id ? APP.player(k.id) : null, who = p && !/^Player \d/.test(p.n) ? APP.short(p.n, p.pos) : '';
      return line('Keeper Fee' + (who || k.round ? ' (' + [who, k.round ? 'R' + k.round : ''].filter(Boolean).join(', ') + ')' : ''), -k.fee);
    }).join('');
    html += APP.section('Balances', 'Click name for further details') + '<div class="card people">' + m.teams.slice().sort((x, y) => (x.balance - y.balance) || APP.team(x.team).name.localeCompare(APP.team(y.team).name)).map(r => {
      const cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', t = APP.team(r.team);
      return '<details class="person"><summary><div class="tw">' + APP.logo(r.team, 'sm') + '<div><div class="tn">' + esc(t.manager || t.name) + '</div><div class="mg">' + esc(t.manager ? t.name : '') + '</div></div></div>' +
        '<div class="bal ' + cls + '"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div>' + chev() + '</summary>' +
        '<div class="lines">' + line('Entry Fee', -r.entry) + keeperLines(r) + line('Transactions' + count((r.moves || 0) + (r.trades || 0)), -(r.moveFees + r.tradeFees)) +
        line('Paid In', r.paid) + line('Weekly High Scores' + count((r.weeklyWins || []).length), r.weekly) + line('Place Winnings', r.prizes) + '<div class="sum"><span>Balance</span><span>' + APP.money(r.balance, true) + '</span></div></div></details>';
    }).join('') + '</div>';
    // Place winnings: what each place is worth (and who has it, once the season is over)
    const pool = m.prizePool, br = b.bracket, label = s.league.champLabel || 'Championship';
    const places = (pcts, who, k) => (pcts || []).map((p, i) => p ? '<div class="place"><span class="p">' + (i + 1) + '</span><span class="who' + (who[i] ? '' : ' tbd') + '">' + esc(who[i] ? APP.team(who[i]).name : 'TBD') + '</span><span class="amt">' + APP.money(m.places && m.places[k] && m.places[k][i] != null ? m.places[k][i] : pool * p / 100) + '</span></div>' : '').join('');
    const champs = br && br.champion ? [br.champion, br.runnerUp, br.third] : [];
    const pts = b.week.current == null ? b.teams.map(t => ({ id: t.id, v: seasonTotal(t.id) })).sort((x, y) => y.v - x.v).map(x => x.id) : [];
    const cards = [[label, s.money.payouts.champion, champs, 'champion'], ['Total Points', s.money.payouts.points, pts, 'points']].filter(c => (c[1] || []).some(Boolean));
    if (cards.length) html += APP.section('Place Winnings') + '<div class="payouts">' + cards.map(c => '<div class="card"><h3>' + esc(c[0]) + '</h3>' + places(c[1], c[2], c[3]) + '</div>').join('') + '</div>';
    // Payment options, for people signed in: where to send money, and how each manager wants to be paid
    if (s.money.payOptions && APP.me()) html += payOptions();
    return html;
  };

  // ---- Backup Mode with the app turned off: what everyone sees instead
  APP.views.backupNote = () => {
    const b = APP.state.boot, bk = b.backup || {};
    return APP.title(b.league.name + ' Is in Backup Mode') + '<div class="card form"><p>The commissioner is running the league from a spreadsheet for now. Moves are paused until it’s back.</p>' +
      (bk.url ? '<div class="btns"><a class="btn gold" href="' + esc(bk.url) + '" target="_blank" rel="noopener">See Standings, Scores, and Rosters</a></div>' : '') + '</div>' +
      (!APP.state.token ? '<p class="sub">Commissioner: <a href="#login">sign in</a> to manage the league here.</p>' : '');
  };

  // ---- Payment options and payout choices (from the Google side, only for people signed in; never in what the app
  // loads for everyone). APP.payInfo() is { options, prefs: { team: choice }, payments (commissioner only) } once loaded.
  // (when it arrives the page redraws, or onLoad fills in just its own part so nothing typed is lost)
  // (if it can't be loaded, APP.payWait() says so with a Try Again button, instead of loading forever)
  APP.payInfo = (onLoad) => {
    const me = APP.me(), pi = st.payInfo;
    if (!me) return null;
    if (pi && pi.uid === me.id) return pi;
    if (st.payAsk !== me.id && !st.payErr) {
      st.payAsk = me.id;
      APP.api('payInfo').then(r => { st.payInfo = Object.assign(r, { uid: me.id }); if (onLoad) onLoad(st.payInfo); else APP.render(); })
        .catch(e => { st.payAsk = null; st.payErr = e.message || 'Couldn’t load the payment options.'; APP.render(); });
    }
    return null;
  };
  APP.payWait = (what) => st.payErr ? '<div class="card form po-err"><p>' + esc(st.payErr) + '</p><div class="btns"><button type="button" class="btn sm" data-act="payRetry">Try Again</button></div></div>'
    : '<div class="loading"><span class="spin"></span>' + esc(what || 'Loading…') + '</div>';
  APP.actions.payRetry = () => { st.payErr = ''; APP.render(); };
  // a link, email, or phone number you can tap; anything else (a handle, an address) as written
  APP.payLink = (d) => {
    const v = String(d || '').trim();
    if (/^https?:\/\/\S+$/i.test(v)) return '<a class="link" href="' + esc(v) + '" target="_blank" rel="noopener">' + esc(v.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '')) + '</a>';
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return '<a class="link" href="mailto:' + esc(v) + '">' + esc(v) + '</a>';
    if (/^\+?[\d\s().-]{7,}$/.test(v) && v.replace(/\D/g, '').length >= 7) return '<a class="link" href="tel:' + esc(v.replace(/[^\d+]/g, '')) + '">' + esc(v) + '</a>';
    return esc(v);
  };
  APP.payLines = (x) => '<b>' + esc(x.title) + '</b>' + (x.detail ? '<div class="po-d">' + APP.payLink(x.detail) + '</div>' : '') + (x.note ? '<div class="po-n">' + esc(x.note) + '</div>' : '');
  // "Payment Options" with a + to open it, at the bottom of the Money page
  const payOptions = () => {
    const pi = APP.payInfo(), me = APP.me(), boss = APP.isCommish(), b = APP.state.boot;
    let body = APP.payWait();
    if (pi) {
      const opts = pi.options || [];
      body = '<div class="card po-card"><h3>Where to Send Money</h3>' + (opts.length ? opts.map(o => '<div class="po">' + APP.payLines(o) + '</div>').join('')
        : '<p class="sub">' + (boss ? 'None yet. Add them in <a class="link" href="#commish/money">Money Settings</a>.' : 'The commissioner hasn’t added any yet.') + '</p>') + '</div>';
      // how I want to be paid (each team I manage; not the commissioner, who holds the money and pays themselves)
      body += (boss ? [] : (me.teams || []).filter(t => b.teams.some(x => x.id === t))).map(t => {
        const p = (pi.prefs || {})[t], many = (me.teams || []).length > 1, head = '<h3>' + esc(many ? 'How ' + APP.team(t).name + ' Wants to Be Paid' : 'How You Want to Be Paid') + '</h3>';
        if (!opts.length) return '';
        if (p && !(st.payEdit || {})[t]) return '<div class="card po-card">' + head + '<div class="po">' + APP.payLines(p) + '</div><div class="btns"><button class="btn sm" data-act="payPrefEdit" data-team="' + esc(t) + '">Change</button></div></div>';
        return '<form class="card form po-card" data-form="payPref" data-team="' + esc(t) + '">' + head +
          '<label class="field"><span>Way to pay you</span><select class="input" name="option"><option value="">Choose one</option>' + opts.map(o => '<option value="' + esc(o.id) + '"' + (p && p.option === o.id ? ' selected' : '') + '>' + esc(o.title) + '</option>').join('') + '</select></label>' +
          '<label class="field"><span>Where to send it</span><input class="input" name="detail" maxlength="200" placeholder="Your link, phone number, email, or address" value="' + esc(p ? p.detail : '') + '"></label>' +
          '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="200" value="' + esc(p ? p.note : '') + '"></label>' +
          '<div class="btns">' + (p ? '<button type="button" class="btn" data-act="payPrefClear" data-team="' + esc(t) + '">Remove</button>' : '') + '<button class="btn gold" type="submit">Save</button></div></form>';
      }).join('');
      // the commissioner sees everyone's
      if (boss) body += '<div class="card po-card"><h3>How Each Team Wants to Be Paid</h3>' + b.teams.map(t => { const p = (pi.prefs || {})[t.id], mine = (me.teams || []).indexOf(t.id) > -1;
        return '<div class="po po-team"><div class="tw">' + APP.logo(t.id, 'sm') + '<div class="tn">' + esc(t.name) + '</div>' + (p ? '' : '<span class="po-ns">' + (mine ? 'Commissioner' : 'Not set yet') + '</span>') + '</div>' + (p ? '<div class="po-pref">' + APP.payLines(p) + '</div>' : '') + '</div>'; }).join('') + '</div>';
    }
    return '<details class="payopts"' + (st.payOpen ? ' open' : '') + '><summary class="sh"><h2>Payment Options</h2><span class="plus" aria-hidden="true"></span></summary>' + body + '</details>';
  };
  // keep it open while the page redraws
  document.addEventListener('toggle', (e) => { if (e.target.classList && e.target.classList.contains('payopts')) st.payOpen = e.target.open; }, true);
  APP.actions.payPrefEdit = (el) => { st.payEdit = st.payEdit || {}; st.payEdit[el.getAttribute('data-team')] = true; APP.render(); };
  const savePref = (btn, team, body) => APP.run(btn, 'payPref', Object.assign({ team }, body), body.option ? 'Saved.' : 'Removed.').then(r => {
    const pi = st.payInfo; if (pi) { pi.prefs = pi.prefs || {}; if (r.pref) pi.prefs[team] = r.pref; else delete pi.prefs[team]; }
    if (st.payEdit) delete st.payEdit[team]; APP.render();
  }).catch(() => {});
  APP.forms.payPref = (f) => savePref(f.querySelector('button[type=submit]'), f.getAttribute('data-team'), APP.formData(f));
  APP.actions.payPrefClear = (el) => savePref(el, el.getAttribute('data-team'), { option: '' });

  // ---- League History
  APP.views.history = () => {
    const b = APP.state.boot, s = APP.settings(), seasons = (b.history || []).slice().sort((x, y) => y.season - x.season), label = s.league.champLabel || 'Championship';
    const earliest = seasons.length ? seasons[seasons.length - 1].season : '';
    const about = [s.league.founded ? esc(s.league.name) + ' has been running since ' + s.league.founded + '.' : '',
      earliest ? 'Stats here start in ' + earliest + (s.league.founded && s.league.founded < earliest ? ', the earliest season we have records for.' : '.') : ''].filter(Boolean).join(' ');
    let html = APP.title('League History') + (about ? '<p class="sub intro">' + about + '</p>' : '');
    if (APP.isCommish()) html += '<div class="btns"><button class="btn gold" data-act="histEdit">Add a Season</button></div>';
    if (!seasons.length) return html + '<div class="card empty"><p><b>No seasons yet.</b></p><p class="sub">Each season is added here when it’s over.</p></div>';
    const titles = {};
    seasons.forEach(x => {
      const c = (x.champion || [])[0], p = (x.points || [])[0];
      if (c && (c.manager || c.team)) (titles[c.manager || c.team] = titles[c.manager || c.team] || { sb: [], tp: [] }).sb.push(x.season);
      if (p && (p.manager || p.team)) (titles[p.manager || p.team] = titles[p.manager || p.team] || { sb: [], tp: [] }).tp.push(x.season);
    });
    const board = Object.keys(titles).map(k => ({ name: k, sb: titles[k].sb, tp: titles[k].tp })).sort((x, y) => (y.sb.length - x.sb.length) || (y.tp.length - x.tp.length) || x.name.localeCompare(y.name));
    // Titles: one line for each manager (championships, then total points titles), so nothing is stacked or uneven
    const yy = (y) => '’' + String(y).slice(-2);
    const won = (list, gold) => list.length ? '<b' + (gold ? ' class="trophy"' : '') + '>' + list.length + '</b> <span class="yrs">(' + list.slice().sort().map(yy).join(', ') + ')</span>' : '<span class="none">–</span>';
    // each manager's team now, for the logo beside the name
    // (by the manager's name, or else by the team he had most recently, if it still goes by that name)
    const nowTeam = {}, byName = {}, lastTeam = {};
    b.teams.forEach(t => { if (t.manager) nowTeam[t.manager] = t.id; byName[t.name.toLowerCase()] = t.id; });
    seasons.forEach(x => (x.champion || []).concat(x.points || []).forEach(e => { if (e && e.manager && e.team && !lastTeam[e.manager]) lastTeam[e.manager] = e.team; }));
    Object.keys(lastTeam).forEach(m => { if (!nowTeam[m] && byName[lastTeam[m].toLowerCase()]) nowTeam[m] = byName[lastTeam[m].toLowerCase()]; });
    html += APP.section('Leaderboard', '', 'h3') + '<div class="card tbl-wrap"><table class="tbl titles-tbl"><thead><tr><th>Manager</th><th>' + esc(label + 's') + '</th><th>Total Points</th></tr></thead><tbody>' +
      board.map(x => '<tr><td><div class="tw">' + (nowTeam[x.name] ? APP.logo(nowTeam[x.name], 'sm') : '<span class="tl sm tlx" style="visibility:hidden" aria-hidden="true"></span>') + '<div class="tn">' + esc(x.name) + '</div></div></td><td>' + won(x.sb, true) + '</td><td>' + won(x.tp) + '</td></tr>').join('') + '</tbody></table></div>';
    const li = (x) => '<li>' + esc(x.manager || x.team) + (x.points ? ' <span class="sub">' + APP.pts(x.points) + '</span>' : '') + (x.manager && x.team ? '<span class="t">' + esc(x.team) + '</span>' : '') + '</li>';
    html += APP.section('Season by Season', '', 'h3') + '<div class="seasons">' + seasons.map(x => '<div class="card season"><div class="season-head"><b>' + esc(x.season) + '</b><span class="sub">' + (x.teams ? esc(x.teams) + ' Teams' : '') +
      (APP.isCommish() ? ' <button class="link" data-act="histEdit" data-year="' + x.season + '">Edit</button>' : '') + '</span></div>' +
      '<div class="season-cols"><div><h4>' + esc(label) + '</h4><ol>' + (x.champion || []).map(li).join('') + '</ol></div><div><h4>Total Points</h4><ol>' + (x.points || []).map(li).join('') + '</ol></div></div>' +
      (x.note ? '<p class="sub" style="margin:10px 0 0">' + esc(x.note) + '</p>' : '') + '</div>').join('') + '</div>';
    return html;
  };
  APP.actions.histEdit = (el) => {
    const b = APP.state.boot, s = APP.settings(), year = Number(el.getAttribute('data-year')) || 0;
    const h = (b.history || []).filter(x => Number(x.season) === year)[0] || { season: '', teams: b.teams.length, champion: [], points: [] };
    const label = s.league.champLabel || 'Championship', place = ['1st', '2nd', '3rd'];
    const rows = (key, withPts) => [0, 1, 2].map(i => { const x = (h[key] || [])[i] || {}; return '<div class="grid2" style="grid-template-columns:' + (withPts ? '1fr 1fr 90px' : '1fr 1fr') + ';margin:0 0 8px">' +
      '<input class="input" name="' + key + i + 't" placeholder="' + place[i] + ': team" value="' + esc(x.team || '') + '" aria-label="' + place[i] + ' place team"><input class="input" name="' + key + i + 'm" placeholder="Manager" value="' + esc(x.manager || '') + '" aria-label="' + place[i] + ' place manager">' +
      (withPts ? '<input class="input" name="' + key + i + 'p" inputmode="decimal" placeholder="Points" value="' + esc(x.points == null ? '' : x.points) + '" aria-label="' + place[i] + ' place points">' : '') + '</div>'; }).join('');
    APP.dialog(year ? 'Edit ' + year : 'Add a Season', '<form data-form="histSave"><input type="hidden" name="old" value="' + (year || '') + '"><div class="grid2"><label class="field"><span>Season</span><input class="input" name="season" type="number" min="1950" max="2100" required value="' + esc(h.season) + '"></label>' +
      '<label class="field"><span>Teams</span><input class="input" name="teams" type="number" min="2" max="40" value="' + esc(h.teams || '') + '"></label></div>' +
      '<div class="field"><span>' + esc(label) + ' (1st, 2nd, 3rd)</span></div>' + rows('champion') + '<div class="field"><span>Total Points (1st, 2nd, 3rd)</span></div>' + rows('points', true) +
      '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="300" value="' + esc(h.note || '') + '"></label>' +
      '<div class="btns"><button class="btn gold" type="submit">Save</button>' + (year ? '<button class="btn danger" type="button" data-act="histDelete" data-year="' + year + '">Remove This Season</button>' : '') + '</div></form>');
  };
  APP.forms.histSave = (f) => {
    const d = APP.formData(f), pick = (key, withPts) => [0, 1, 2].map(i => ({ team: d[key + i + 't'], manager: d[key + i + 'm'], points: withPts ? d[key + i + 'p'] : null })).filter(x => x.team || x.manager);
    const season = { season: d.season, teams: d.teams, champion: pick('champion'), points: pick('points', true), note: d.note };
    const go = () => APP.run(f.querySelector('button[type=submit]'), 'historySave', { season }).then(() => APP.closeDialog()).catch(() => {});
    if (d.old && Number(d.old) !== Number(d.season)) APP.api('historyDelete', { year: Number(d.old) }).then(go).catch(e => APP.toast(e.message)); else go();
  };
  APP.actions.histDelete = (el) => { const y = el.getAttribute('data-year'); APP.confirm('Remove ' + y + '?', 'The ' + y + ' season comes off League History.', 'Remove', true).then(yes => { if (yes) APP.run(null, 'historyDelete', { year: Number(y) }); }); };

  // ---- League Rules: how the league works, written from its settings, and what every stat is worth
  APP.views.rules = (part) => {
    const b = APP.state.boot, s = APP.settings(), items = s.scoring.items || {};
    const byGroup = {};
    Object.keys(items).map(Number).sort((x, y) => x - y).forEach(id => { const name = (LH.scoring.STATS[id] || [])[1] || 'Other'; (byGroup[name] = byGroup[name] || []).push(id); });
    // (field goals by distance, shortest first, then extra points)
    const dist = (id) => { const l = LH.scoring.label(id), m = /\((\d+)/.exec(l); return /PAT/.test(l) ? 999 : m ? Number(m[1]) : 500; };
    if (byGroup.Kicking) byGroup.Kicking.sort((x, y) => dist(x) - dist(y) || x - y);
    const order = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Punting', 'Head Coach', 'Other'];
    const val = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 4 });
    // per-yard stats read better as "1 point every 10 yards"
    const nice = (id, v) => (id === 3 || id === 24 || id === 42) && Math.abs(v) < 1 && v ? val(v) + ' (' + APP.plural(Math.round(1 / Math.abs(v)), 'yard', 'yards').replace(/^1 yard$/, 'each yard') + ' per point)' : val(v);
    // ...and when a point takes a whole number of yards, they read like ESPN's own "Every 25 Passing Yards": "Every 10 Rushing Yards, +1"
    const every = (id, v) => { const n = v ? 1 / Math.abs(v) : 0; return (id === 3 || id === 24 || id === 42) && n > 1 && Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : 0; };
    const line = (id) => { const v = Number(items[id]), n = every(id, v); return '<tr><td>' + esc((n ? 'Every ' + n + ' ' : '') + LH.scoring.label(id)) + '</td><td class="num big">' + (n ? val(v > 0 ? 1 : -1) : nice(id, v)) + '</td></tr>'; };
    const tables = order.filter(g => byGroup[g]).map(g => APP.section(g, '', 'h3') + '<div class="card"><table class="tbl"><tbody>' + byGroup[g].map(line).join('') + '</tbody></table></div>').join('');
    // one short table per tab (House Rules, the commissioner's own list, first when there is one)
    const tabs = LH.rulesTables(s, b.teams.length, (b.divisions || []).length);
    const tid = tabs.some(t => t.id === part) ? part : tabs[0].id, tab = tabs.filter(t => t.id === tid)[0];
    const rowsHtml = (rows) => '<div class="card"><table class="tbl rtbl"><tbody>' + rows.map(r => '<tr><td>' + esc(r[0]) + '</td><td class="v">' + esc(r[1]) + '</td></tr>').join('') + '</tbody></table></div>';
    // (Scoring: the stat tables, with what a catch is worth under the heading and any other scoring rules after it)
    const body = tab.list ? '<div class="card rules-card"><ul class="rules">' + tab.list.map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>'
      : tid === 'scoring' ? APP.section('Points for Each Stat', tab.lede) + (tab.extras.length ? '<p class="sub rules-extra">' + esc(tab.extras.join(' ')) + '</p>' : '') +
        (tables || '<div class="card empty"><p class="sub">No scoring set yet.</p></div>')
      : rowsHtml(tab.rows) + (tab.note ? '<p class="sub" style="margin-top:8px">' + esc(tab.note) + '</p>' : '');
    return APP.title('League Rules') + '<div class="chips" role="group" aria-label="Choose a part">' + tabs
      .map(x => '<button type="button" class="chip" data-go="#rules/' + x.id + '" aria-pressed="' + (x.id === tid) + '">' + esc(x.title) + '</button>').join('') + '</div><div class="rules-page">' + body + '</div>';
  };
  // League (anyone not signed in) and More (signed in): the league's other pages, in the same order. In the playoffs
  // the Playoff Bracket comes first; from the preseason through draft day, the Draft and Keepers do (and Past Weeks and
  // Activity wait for the new season's first week and first move). Insights comes next, while the season is on (once
  // its first week is over). Someone not signed in sees the same Draft page, to watch: the draft order, the picks, and
  // the board.
  const draftTime = (b) => !!b.preseason || !!(b.draft && b.draft.status === 'live');
  const insights = (b, from) => !draftTime(b) && b.week && b.week.shown && Object.keys(b.finals || {}).some(w => b.finals[w]) ? ['#league/insights', 'Insights', 0, from] : null;
  const menu = (items) => '<div class="card list">' + items.map(i => '<a class="item two" href="' + i[0] + '"' + (i[3] ? ' data-go="' + i[0] + '" data-from="' + esc(i[3]) + '"' : '') + '><div class="tn">' + esc(i[1]) + (i[2] ? '<span class="dot">' + i[2] + '</span>' : '') + '</div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>';
  APP.views.league = () => {
    if (!APP.visitor()) return APP.views.more();
    const b = APP.state.boot, s = APP.settings(), tabs = APP.visitorTabs().map(t => t[0]), pre = draftTime(b), live = b.draft && b.draft.status === 'live';
    const keep = s.keepers.max ? ['#keepers', 'Keepers'] : null, draft = APP.onEspn() ? null : ['#draft', live ? 'Draft (Live Now)' : 'Draft'];
    const items = [b.bracket && !pre ? ['#playoffs', 'Playoff Bracket', 0, '#league|League'] : null].concat(pre ? [draft, keep] : [],
      [insights(b, '#league|League'), pre ? null : ['#week', 'Past Weeks'], pre ? null : ['#activity', 'Activity'], pre ? null : keep, b.money && tabs.indexOf('money') < 0 ? ['#money', 'Money'] : null,
        pre ? null : draft, ['#rules', 'League Rules'], ['#history', 'League History'], ['#install', 'Add the App to Your Phone']]).filter(Boolean);
    return APP.title('League', s.league.name) + menu(items) +
      // (a league on ESPN has no Sign In prompts: the commissioner signs in here)
      (APP.onEspn() ? '<p class="sub" style="margin-top:14px"><a class="link" href="#login">Commissioner Sign In</a></p>' : '');
  };

  // ---- More
  APP.views.more = () => {
    const b = APP.state.boot, s = APP.settings(), espn = APP.onEspn(), me = APP.state.me || {}, u = me.unread || {}, pre = draftTime(b);
    const n = (u.board || 0) + (u.dms || 0);
    const draft = ['#draft', b.draft && b.draft.status === 'live' ? 'Draft (Live Now)' : 'Draft'], keep = s.keepers.max ? ['#keepers', 'Keepers'] : null;
    // (an edition can give managers a way to send the commissioner a question, a problem, or an idea)
    const ask = (APP.C.product || {}).feedback && !APP.isCommish() && !espn ? ['#feedback', 'Questions, Problems, & Feature Requests'] : null;
    const items = [b.bracket && !pre ? ['#playoffs', 'Playoff Bracket', 0, '#more|More'] : null].concat(pre ? [draft, keep] : [],
      [insights(b, '#more|More'), pre ? null : ['#week', 'Past Weeks'], espn ? null : ['#messages', 'Messages', n], pre ? null : ['#activity', 'Activity'], espn ? null : ['#trades', 'Trades'], pre ? null : keep, b.money ? ['#money', 'Money'] : null,
        pre ? null : draft, ['#rules', 'League Rules'], ['#history', 'League History'], ['#settings', 'My Settings'], APP.isCommish() ? ['#commish', 'Commissioner Tools'] : null,
        ['#install', 'Put the App on Your Phone'], ask]).filter(Boolean);
    return APP.title('More') + menu(items) +
      '<p class="sub" style="margin-top:12px">Signed in as ' + esc(me.name || '') + '. <button class="link" data-act="signOut">Sign Out</button></p>';
  };

  // ---- Questions, Problems, & Feature Requests (an edition that turns it on): a manager writes to the commissioner,
  // and it arrives as a direct message (so the commissioner can answer there, and hears about it the way they chose)
  const ASK = [['question', 'Question'], ['problem', 'Problem'], ['idea', 'Feature Request']];
  APP.views.feedback = () => {
    const f = st.ask || (st.ask = { kind: 'question' });
    return APP.title('Questions, Problems, & Feature Requests', 'Goes to the commissioner') +
      '<form class="card form" data-form="askSend"><div class="field"><span>What is it?</span><div class="seg" role="group" aria-label="What is it?">' +
      ASK.map(k => '<button type="button" data-act="askKind" data-v="' + k[0] + '" aria-pressed="' + (f.kind === k[0]) + '">' + k[1] + '</button>').join('') + '</div></div>' +
      '<label class="field"><span>' + esc({ question: 'Your question', problem: 'What happened (and on which page)', idea: 'Your idea' }[f.kind]) + '</span><textarea class="input" name="text" rows="5" maxlength="1500" required></textarea></label>' +
      '<button class="btn gold block" type="submit">Send to the Commissioner</button></form>' +
      '<p class="sub">The commissioner gets it as a direct message, and their answer shows up in your Messages.</p>';
  };
  APP.actions.askKind = (el) => { (st.ask = st.ask || {}).kind = el.getAttribute('data-v'); APP.render(); };
  APP.forms.askSend = (f) => {
    const kind = ASK.filter(k => k[0] === (st.ask || {}).kind)[0] || ASK[0], text = String(f.text.value || '').trim();
    if (!text) return APP.toast('Type your message first.');
    return APP.run(f.querySelector('button[type=submit]'), 'post', { to: 'c', text: kind[1] + ': ' + text }, 'Sent to the commissioner.').then(() => { f.reset(); APP.go('#messages/dm/c'); }).catch(() => {});
  };
})();

;
/*
 * The app, part 9: the draft room. Who's on the clock (and on deck) with a countdown, the player list with search,
 * your queue, picks as they happen, the board, auctions (nominate and bid), autopick for a manager who has to leave,
 * and the commissioner's controls. A TV board (#board) shows the whole draft on a big screen without signing in.
 *
 * Live updates: while the draft room or the TV board is open, the screen asks the league every 2 seconds (every 5
 * when the draft isn't running) whether anything changed. That check is tiny: the league only sends the whole draft
 * again when something changed, and it makes any pick that's due (a clock that ran out, or an away team's turn).
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, DR = LH.draft, esc = U.esc;
  const st = APP.state;
  const onDraft = () => { const n = APP.route().name; return n === 'draft' || n === 'board'; };
  // The draft from the league: only redraws when it changed (typing in the search box isn't interrupted otherwise)
  let inFlight = false;
  const notePick = (was, now) => {
    if (!was || !now) return;
    const had = {}; (was.picks || []).forEach(p => { if (p.player) had[p.n + ':' + p.player] = 1; });
    const fresh = (now.picks || []).filter(p => p.player && !p.keeper && !had[p.n + ':' + p.player]).sort((a, b) => (b.at || 0) - (a.at || 0) || b.n - a.n)[0];
    if (fresh) { st.tvPop = { n: fresh.n, player: fresh.player, until: Date.now() + 10000 }; setTimeout(() => { if (APP.route().name === 'board') APP.render(); }, 10100); }
  };
  const load = (full) => {
    if (inFlight) return Promise.resolve();
    inFlight = true;
    return APP.api('draft', full || !st.draftV ? {} : { v: st.draftV }).then(r => {
      st.draftOkAt = Date.now(); st.draftSkew = r.now ? r.now - Date.now() : 0;
      if (r.same) return;
      notePick(st.draft, r.draft);
      st.draft = r.draft; st.draftV = r.v;
      if (onDraft()) APP.render();
    }).catch(e => { if (full) APP.toast(e.message); }).finally(() => { inFlight = false; });
  };
  const loadPlayers = () => APP.api('draftPlayers').then(r => { st.dplayers = r.players; st.dranked = r.ranked; st.dinfo = null; if (onDraft()) APP.render(); }).catch(() => {});
  // Every second: the clock, the "reconnecting" note, and (every 2 or 5 seconds) a check with the league
  setInterval(() => {
    if (!onDraft() || document.hidden) return;
    const d = st.draft, live = d && d.status === 'live', every = live ? 2000 : 5000;
    if (!st._dpoll || Date.now() - st._dpoll >= every) { st._dpoll = Date.now(); load(); }
    document.querySelectorAll('[data-clock]').forEach(c => { const t = clock(d); c.textContent = t.text; c.classList.toggle('low', t.low); });
    const stale = st.draftOkAt && Date.now() - st.draftOkAt > 8000;
    document.querySelectorAll('[data-conn]').forEach(c => { c.hidden = !stale; });
  }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && onDraft()) load(); });
  // When it turns to your pick: the tab's title says so, a short tone plays (once you've tapped anything in the draft
  // room, which phones require before a page can make a sound), and phones that can buzz do
  let audio = null, wasMine = false, baseTitle = '';
  document.addEventListener('click', () => { if (!onDraft()) return; try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { audio = null; } }, true);
  const ding = () => {
    try {
      if (!audio) return;
      [0, 0.18].forEach((at, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at; o.frequency.value = i ? 1046 : 784; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16); o.connect(g); g.connect(audio.destination); o.start(t); o.stop(t + 0.18); });
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate([120, 60, 120]); } catch (e) {}
  };
  const yourTurn = () => {
    const d = st.draft, cur = d && d.status === 'live' && d.type !== 'auction' ? DR.current(d) : null, mine = !!(cur && cur.team === APP.myTeam() && APP.route().name === 'draft');
    if (mine && !wasMine) { baseTitle = document.title; document.title = 'Your pick! ' + baseTitle; ding(); }
    if (!mine && wasMine && baseTitle) document.title = baseTitle;
    wasMine = mine;
  };
  setInterval(yourTurn, 500);
  const clock = (d) => {
    if (!d) return { text: '', low: false };
    const end = d.type === 'auction' ? (d.auction || {}).deadline : d.deadline;
    if (d.status === 'paused') { const left = Math.round((d.left || 0) / 1000); return { text: d.left ? Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0') : 'Paused', low: false }; }
    if (!end) return { text: d.status === 'live' ? 'No Clock' : '', low: false };
    const left = Math.max(0, Math.round((end - (Date.now() + (st.draftSkew || 0))) / 1000));
    return { text: Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0'), low: left <= 10 };
  };
  // A player's name, position and NFL team, from the draft's player list (or the league's own list)
  const info = (id) => {
    if (!st.dinfo && st.dplayers) { st.dinfo = {}; st.dplayers.forEach(p => { st.dinfo[p.id] = p; }); }
    return (st.dinfo && st.dinfo[Number(id)]) || APP.player(id);
  };
  const ord = (n) => APP.ordinal ? APP.ordinal(n) : n;
  const teamLine = (t, small) => '<span class="dteam">' + APP.logo(t, small ? 'xs' : 'sm') + '<span>' + esc(APP.team(t).name) + '</span></span>';

  APP.views.draft = (tab) => {
    if (APP.onEspn()) return APP.title('Draft') + APP.espnNote('the draft happens');
    if (st.draft === undefined) { load(true); return APP.title('Draft') + '<div class="loading"><span class="spin"></span></div>'; }
    if (!st.dplayers) loadPlayers();
    const d = st.draft, s = APP.settings(), team = APP.myTeam(), commish = APP.isCommish();
    if (!d) return APP.title('Draft') + '<div class="card form">' + (s.draft.when ? 'The draft is ' + esc(U.when(s.draft.when, { date: true })) + '. ' : '') + 'The draft room opens once the commissioner sets it up.' + (commish ? '<div class="btns"><button class="btn gold" data-act="draftSetup">Set Up the Draft</button></div>' : '') + '</div>';
    const over = d.status === 'done';
    if (over && (!tab || tab === 'queue')) tab = 'picks';
    const taken = DR.taken(d), cur = DR.current(d), mine = cur && cur.team === team;
    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;
    const status = { setup: 'Ready to Start', live: 'Live', paused: 'Paused', done: 'Done' }[d.status];
    const kind = ({ snake: 'Snake', linear: 'Same Order Every Round', '3rr': 'Snake With a Third-Round Flip', auction: 'Auction' }[d.type]);
    const away = (d.away || {})[team];
    let top = '<div class="card dtop' + (mine && d.status === 'live' ? ' mine' : '') + '"><div class="kind">' + status + ', ' + kind + '<span class="conn" data-conn hidden>Reconnecting…</span></div>';
    if (d.type === 'auction') {
      const a = d.auction || {};
      top += a.player ? '<div class="dclock"><div><b class="big">' + esc(info(a.player).n) + '</b><div class="muted">High bid ' + U.money(a.bid) + ' by ' + esc(APP.team(a.bidder).name) + '</div></div><div class="clock" data-clock>' + clock(d).text + '</div></div>' +
        (team && d.status === 'live' ? '<div class="btns">' + [1, 5, 10].map(n => '<button class="btn" data-act="dBid" data-v="' + (a.bid + n) + '">' + U.money(a.bid + n) + '</button>').join('') + '<button class="btn" data-act="dBidAsk">Other Amount</button></div><p class="muted small">You can bid up to ' + U.money(DR.maxBid(d, team)) + '.</p>' : '') :
        '<p>' + (d.status === 'live' ? esc(APP.team(DR.nominator(d)).name) + ' nominates next.' : '') + '</p>';
    } else if (cur) {
      top += '<div class="dclock"><div class="dnow">' + (mine && d.status === 'live' ? '<div class="dyou">You’re on the clock!</div>' : '<div class="dlbl">On the clock</div>') + teamLine(cur.team) +
        '<div class="muted small">Round ' + cur.round + ', Pick ' + cur.slot + ' (' + ord(cur.n + 1) + ' overall)' + ((d.away || {})[cur.team] ? ', on autopick' : '') + '</div>' +
        (deck ? '<div class="muted small">On deck: ' + esc(APP.team(deck.team).name) + '</div>' : '') + '</div>' +
        (d.status !== 'setup' ? '<div class="clock" data-clock>' + clock(d).text + '</div>' : '') + '</div>';
    } else top += '<p>Every pick has been made. Rosters are set.</p>';
    if (team && !over && d.type !== 'auction') top += away
      ? '<div class="dnote away">You’re on autopick: your picks are made for you a few seconds into your turn. <button class="btn sm gold" data-act="dAway" data-v="0">I’m Back</button></div>'
      : '<label class="check dauto"><input type="checkbox" data-change="dAwayBox"><span>Autopick for me (if I have to leave)</span></label>';
    // (someone not signed in watches: the picks and the board, nothing to pick)
    if (!team && !commish && !over) top += '<p class="muted small" style="margin:10px 0 0">You’re watching. <a class="link" href="#login">Sign in</a> to pick for your team.</p>';
    top += '</div>';
    const ctl = commish && !over ? '<div class="card dctl"><div class="kind">Commissioner</div><div class="btns">' +
      (d.status === 'setup' || d.status === 'paused' ? '<button class="btn gold" data-act="dCtl" data-v="' + (d.status === 'setup' ? 'start' : 'resume') + '">' + (d.status === 'setup' ? 'Start the Draft' : 'Resume') + '</button>' : '') +
      (d.status === 'live' ? '<button class="btn" data-act="dCtl" data-v="pause">Pause</button>' : '') +
      (d.status !== 'setup' && (d.deadline || d.left) ? '<button class="btn" data-act="dCtl" data-v="more">Add 30 Seconds</button>' : '') +
      (d.picks.some(p => !p.keeper && p.player) ? '<button class="btn" data-act="dCtl" data-v="undo">Undo the Last Pick</button>' : '') +
      '<button class="btn" data-act="dAwayPick">Autopick a Team</button>' +
      (d.status !== 'live' ? '<button class="btn" data-act="draftSetup">Change the Setup</button>' : '') +
      '<button class="btn" data-act="dTv">TV Board Link</button></div></div>' : '';
    const seg = '<div class="segs"><div class="seg">' + (over ? [['picks', 'Picks'], ['board', 'Board']] : [['', 'Players']].concat(team ? [['queue', 'My Queue']] : [], [['picks', 'Picks'], ['board', 'Board']])).map(t => '<button data-go="#draft' + (t[0] ? '/' + t[0] : '') + '" aria-pressed="' + ((tab || '') === t[0]) + '">' + t[1] + '</button>').join('') + '</div></div>';
    let body = '';
    if (!tab) {
      const f = st.dfilter || (st.dfilter = { q: '', pos: '' });
      const list = (st.dplayers || []).filter(p => !taken[p.id] && (!f.pos || p.pos === f.pos) && (!f.q || p.n.toLowerCase().indexOf(f.q.toLowerCase()) > -1)).slice(0, 80);
      const canPick = d.status === 'live' && cur && d.type !== 'auction' && (mine || commish);
      const forWho = canPick && !mine ? APP.team(cur.team).abbrev || APP.team(cur.team).name : '';
      const canNom = d.status === 'live' && d.type === 'auction' && !d.auction.player && (DR.nominator(d) === team || commish);
      const q = (d.queues[team] || []).map(Number);
      body = '<form data-form="dsearch" data-live class="search"><input class="input" name="q" type="search" placeholder="Search" aria-label="Search players" value="' + esc(f.q) + '" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search">' + (f.q ? '<button type="button" class="clr" data-act="dClear" aria-label="Clear the search">' + APP.icon('clear') + '</button>' : '') + '</form>' +
        '<div class="segs"><div class="seg pos" role="group" aria-label="Position">' + [['', 'All']].concat(LH.settings.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button type="button" data-act="dPos" data-v="' + c[0] + '" aria-pressed="' + (f.pos === c[0]) + '">' + esc(c[1]) + '</button>').join('') + '</div></div>' +
        '<div class="card list prow-list">' + (list.map(p => '<div class="prow np"><span class="ppos">' + esc(APP.pos(p.pos)) + '</span>' + APP.photo(p) + '<div class="tn"><span class="pnn">' + esc(p.n) + '</span>' + APP.nflLogo(p.tm) + '</div><div class="t2">' + esc((p.tm || 'FA') + (p.bye ? ', bye week ' + p.bye : '')) + '</div>' +
          '<div class="pact">' + (canPick ? '<button class="btn sm gold" data-act="dPick" data-id="' + p.id + '">' + (forWho ? 'Draft (' + esc(forWho) + ')' : 'Draft') + '</button>' : canNom ? '<button class="btn sm gold" data-act="dNom" data-id="' + p.id + '">Nominate</button>' : '') +
          (team && q.indexOf(p.id) < 0 ? '<button class="btn sm" data-act="dQueue" data-id="' + p.id + '">Queue</button>' : team ? '<span class="muted small">Queued</span>' : '') + '</div></div>').join('') || '<div class="item two"><div class="faint">No players found.</div><div></div></div>') + '</div>';
    } else if (tab === 'queue') {
      const q = (d.queues || {})[team] || [], canPickQ = d.status === 'live' && cur && d.type !== 'auction' && mine;
      body = '<p class="sub" style="margin:0 0 8px">When you’re on autopick or your clock runs out, the app takes the first player here who’s still available.</p><div class="card list prow-list">' + (q.filter(id => !taken[id]).map((id, i) => '<div class="prow np"><span class="ppos">' + (i + 1) + '</span>' + APP.photo(info(id)) + '<div class="tn"><span class="pnn">' + esc(info(id).n) + '</span>' + APP.nflLogo(info(id).tm) + '</div><div class="t2">' + esc(APP.pos(info(id).pos) + ', ' + (info(id).tm || 'FA')) + '</div><div class="pact">' + (canPickQ ? '<button class="btn sm gold" data-act="dPick" data-id="' + id + '">Draft</button>' : '') + '<button class="btn sm" data-act="dUnqueue" data-id="' + id + '">Remove</button></div></div>').join('') || '<div class="item two"><div class="faint">Your queue is empty. Tap Queue next to a player to add them.</div><div></div></div>') + '</div>';
    } else if (tab === 'picks') {
      // (the newest pick first while the draft is on; once it's over, from the first pick)
      const made = d.picks.filter(p => p.player);
      body = '<div class="card list prow-list">' + ((over ? made : made.slice().reverse()).map(p => '<div class="prow np"><span class="ppos">' + p.round + '.' + String(p.n % d.order.length + 1).padStart(2, '0') + '</span>' + APP.photo(info(p.player)) + '<div class="tn"><span class="pnn">' + esc(info(p.player).n) + '</span>' + APP.nflLogo(info(p.player).tm) + '</div><div class="t2">' + esc(APP.pos(info(p.player).pos) + ', ' + APP.team(p.team).name + (p.price ? ', ' + U.money(p.price) : '')) + '</div>' +
        '<div class="pact">' + (p.keeper ? '<span class="tag info">Keeper</span>' : p.auto ? '<span class="tag info">Auto</span>' : '') + (commish && !p.keeper && !over ? '<button class="btn sm" data-act="dFix" data-n="' + p.n + '">Change</button>' : '') + '</div></div>').join('') || '<div class="item two"><div class="faint">No picks yet.</div><div></div></div>') + '</div>';
    } else if (tab === 'board') body = '<div class="scroll">' + boardGrid(d, cur, team) + '</div>';
    return APP.title('Draft') + top + ctl + seg + body;
  };
  // The board: a column for each team in draft order, a row for each round; the pick on the clock is outlined. Every
  // cell shows its pick number; a pick shows the player, his position and NFL team (with its logo), and his bye week.
  // The TV board adds his picture, and each team's draft grade in its column heading.
  const POSCLS = { QB: 'pos-qb', RB: 'pos-rb', WR: 'pos-wr', TE: 'pos-te', K: 'pos-k', DST: 'pos-d' };
  // the TV board's cells are narrow: the last name ("St. Brown", "Walker III"), or the team for a defense
  const lastName = (pl) => APP.isDef(pl) ? APP.short(pl.n, 'DST') : String(pl.n || '').split(' ').slice(1).join(' ') || pl.n;
  const pickNo = (d, n) => Math.floor(n / d.order.length) + 1 + '.' + String(n % d.order.length + 1).padStart(2, '0');
  const boardGrid = (d, cur, me, tv) => {
    const k = d.order.length, grades = tv ? APP.draftGrades(d) : {};
    // which overall pick a team has in a round
    const spot = (t, r) => { for (let x = (r - 1) * k; x < r * k; x++) if (DR.teamAt(d, x).team === t) return x; return -1; };
    let grid = '<div class="board' + (tv ? ' tvb' : '') + '" style="grid-template-columns:repeat(' + k + ',minmax(' + (tv ? 0 : 104) + 'px,1fr));--rows:' + d.rounds + ';--k:' + k + '">' +
      d.order.map(t => '<div class="cell hd' + (t === me ? ' me' : '') + '">' + APP.logo(t, 'xs') + '<span>' + esc(APP.team(t).name) + '</span>' + (grades[t] ? '<i class="grade g' + grades[t].charAt(0) + '" title="Draft grade">' + grades[t] + '</i>' : '') + '</div>').join('');
    for (let r = 1; r <= d.rounds; r++) d.order.forEach(t => {
      const n = spot(t, r), p = d.picks.filter(x => x.n === n)[0], now = cur && cur.n === n && d.status !== 'done', pl = p && p.player ? Object.assign({ id: p.player }, info(p.player)) : null;
      // the top line: the pick number (and Keeper), and the bye week; then the picture (TV), the name, and the position and team
      const top = '<div class="c-top"><span class="c-n">' + pickNo(d, n) + '</span>' + (p && p.keeper ? '<span class="c-bye"><em>Keeper</em></span>' : pl && pl.bye ? '<span class="c-bye">Bye ' + esc(pl.bye) + '</span>' : '') + '</div>';
      grid += '<div class="cell' + (now ? ' now' : '') + (pl ? ' ' + (POSCLS[pl.pos] || '') : '') + (tv && pl ? ' cph' : '') + '">' + top + (tv && pl ? APP.photo(pl, 'c-ph') : '') +
        (pl ? '<b>' + esc(tv ? lastName(pl) : APP.short(pl.n, pl.pos)) + '</b><span class="c-m">' + esc(APP.pos(pl.pos) + (pl.tm ? ', ' + pl.tm : '')) + APP.nflLogo(pl.tm) + '</span>' : '') + '</div>';
    });
    return grid + '</div>';
  };
  // Draft grades, A+ to F, keepers included: each pick is worth more the higher the player is ranked, compared with
  // what that spot in the draft is usually worth; each team's total is graded against the other teams'
  APP.draftGrades = (d) => {
    const ranked = st.dranked || [], rank = {}, tot = {};
    if (!ranked.length || !d.picks.some(p => p.player)) return {};
    ranked.forEach((id, i) => { rank[id] = i + 1; });
    const val = (r) => 100 * Math.exp(-(r - 1) / 60);
    d.order.forEach(t => { tot[t] = 0; });
    d.picks.forEach(p => { if (p.player && p.team in tot) tot[p.team] += val(rank[p.player] || ranked.length + 1) - val(p.n + 1); });
    const v = d.order.map(t => tot[t]), mean = v.reduce((a, b) => a + b, 0) / v.length;
    // (at least 8 points, so early in a draft a one-spot reach doesn't swing a team from A+ to F)
    const sd = Math.max(8, Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length));
    const L = [[1.5, 'A+'], [1, 'A'], [0.5, 'A-'], [0.2, 'B+'], [-0.2, 'B'], [-0.5, 'B-'], [-0.8, 'C+'], [-1.1, 'C'], [-1.4, 'C-'], [-1.8, 'D']];
    const out = {};
    d.order.forEach(t => { const z = (tot[t] - mean) / sd; out[t] = (L.filter(x => z >= x[0])[0] || [0, 'F'])[1]; });
    return out;
  };

  // A pick that just came in fills the TV for 10 seconds: the player's picture, name, position, NFL team and bye week,
  // the pick, and the team that made it
  const tvPop = (d) => {
    const pp = st.tvPop;
    if (!pp || Date.now() > pp.until) return '';
    const p = d.picks.filter(x => x.n === pp.n && x.player === pp.player)[0];
    if (!p) return '';
    const pl = Object.assign({ id: p.player }, info(p.player)), r = DR.teamAt(d, p.n);
    const rk = (st.dranked || []).indexOf(p.player);
    return '<div class="tv-pop"><div class="tv-pop-in">' + APP.photo(pl, 'tvp-ph', 'xl') + '<div class="tvp-i">' +
      '<div class="tvp-k">Round ' + r.round + ', Pick ' + r.slot + ' (' + ord(p.n + 1) + ' overall)</div>' +
      '<div class="tvp-n">' + esc(pl.n) + '</div>' +
      '<div class="tvp-m">' + esc(APP.pos(pl.pos)) + (pl.tm ? ', ' + esc(NFLN[pl.tm] || pl.tm) : '') + APP.nflLogo(pl.tm, 'tvp-nfl') + (pl.bye ? '<span class="tvp-bye">Bye Week ' + esc(pl.bye) + '</span>' : '') + '</div>' +
      (rk > -1 ? '<div class="tvp-r">Ranked ' + ord(rk + 1) + '</div>' : '') +
      '<div class="tvp-t">' + teamLine(p.team) + '</div></div></div></div>';
  };
  const NFLN = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears', CIN: 'Cincinnati Bengals',
    CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans', IND: 'Indianapolis Colts',
    JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders', MIA: 'Miami Dolphins',
    MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets', PHI: 'Philadelphia Eagles',
    PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans', WSH: 'Washington Commanders' };

  // ---- The TV board: everything on one screen, big enough to read across the room, no sign-in
  APP.views.board = () => {
    if (st.draft === undefined) { load(true); return '<div class="tv"><div class="loading"><span class="spin"></span>Loading the draft…</div></div>'; }
    if (!st.dplayers) loadPlayers();
    const d = st.draft, b = APP.state.boot, name = b && b.settings ? b.settings.league.name : 'Draft';
    if (!d) return '<div class="tv"><div class="tv-empty"><h1>' + esc(name) + ' Draft</h1><p>The board shows up here when the commissioner sets up the draft.</p></div></div>';
    const cur = DR.current(d), last = d.picks.filter(p => p.player && !p.keeper).sort((x, y) => (y.at || 0) - (x.at || 0) || y.n - x.n)[0];
    const next = cur ? DR.teamAt(d, cur.n + 1) : null, deck = next && next.n < DR.total(d) ? next : null;
    const head = '<div class="tv-top"><div class="tv-name">' + esc(name) + ' Draft</div>' +
      (cur && d.status !== 'done' ? '<div class="tv-now"><span class="tv-lbl">' + (d.status === 'paused' ? 'Paused' : d.status === 'setup' ? 'Starting Soon' : 'On the Clock') + '</span>' + teamLine(cur.team) + '<span class="tv-rp">Round ' + cur.round + ', Pick ' + cur.slot + '</span>' + (deck ? '<span class="tv-deck">On deck: ' + esc(APP.team(deck.team).name) + '</span>' : '') + '</div>' +
        '<div class="clock tv-clock" data-clock>' + clock(d).text + '</div>' : '<div class="tv-now"><span class="tv-lbl">The draft is done</span></div>') + '</div>' +
      (last ? '<div class="tv-last">Last pick: <b>' + esc(info(last.player).n) + '</b> (' + esc(APP.pos(info(last.player).pos) + (info(last.player).tm ? ', ' + info(last.player).tm : '')) + ') to ' + esc(APP.team(last.team).name) + '<span class="conn" data-conn hidden>Reconnecting…</span></div>' : '');
    return '<div class="tv">' + head + boardGrid(d, cur, '', true) + tvPop(d) + '</div>';
  };

  // The list narrows as you type (the box stays as it is while the list changes around it); Search on a phone's
  // keyboard closes the keyboard
  let dTyping = 0;
  document.addEventListener('input', (e) => {
    if (!e.target.closest || !e.target.closest('form[data-form="dsearch"]') || e.target.name !== 'q') return;
    st.dfilter = st.dfilter || { q: '', pos: '' }; st.dfilter.q = e.target.value.trim();
    clearTimeout(dTyping); dTyping = setTimeout(() => { if (APP.route().name === 'draft') APP.render(); }, 120);
  });
  APP.forms.dsearch = (f) => { st.dfilter.q = f.q.value.trim(); clearTimeout(dTyping); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); APP.render(); };
  APP.actions.dClear = () => { st.dfilter.q = ''; APP.render(); };
  APP.actions.dPos = (el) => { st.dfilter.pos = el.getAttribute('data-v'); APP.render(); };
  const act = (a, body, ok, btn) => {
    if (btn) { btn.disabled = true; }
    return APP.api(a, body).then(r => { if (r.draft !== undefined) { st.draft = r.draft; st.draftV = r.v; } if (ok) APP.toast(ok); APP.render(); })
      .catch(e => { APP.toast(e.message); load(true); }).finally(() => { if (btn && document.body.contains(btn)) btn.disabled = false; });
  };
  APP.actions.dPick = (el) => {
    const id = Number(el.getAttribute('data-id')), p = info(id), cur = DR.current(st.draft), me = cur && cur.team === APP.myTeam();
    APP.confirm('Draft ' + p.n + '?', me ? 'Round ' + cur.round + ', pick ' + cur.slot + '.' : 'For ' + esc(APP.team(cur.team).name) + ', round ' + cur.round + '.', 'Draft')
      .then(y => { if (y) act('draftPick', { team: cur.team, player: id, n: cur.n, asCommish: !me }, 'Drafted ' + p.n + '.'); });
  };
  APP.actions.dQueue = (el) => { const team = APP.myTeam(), q = ((st.draft.queues || {})[team] || []).slice(); const id = Number(el.getAttribute('data-id')); if (q.indexOf(id) < 0) q.push(id); act('draftQueue', { team, ids: q }, 'Added to your queue.', el); };
  APP.actions.dUnqueue = (el) => { const team = APP.myTeam(); act('draftQueue', { team, ids: ((st.draft.queues || {})[team] || []).filter(x => x !== Number(el.getAttribute('data-id'))) }, '', el); };
  APP.actions.dAway = (el) => act('draftAway', { team: APP.myTeam(), on: el.getAttribute('data-v') === '1' }, el.getAttribute('data-v') === '1' ? 'You’re on autopick.' : 'Welcome back. Autopick is off.', el);
  APP.actions.dAwayBox = (el) => act('draftAway', { team: APP.myTeam(), on: el.checked }, el.checked ? 'You’re on autopick.' : 'Autopick is off.');
  APP.actions.dNom = (el) => { const id = Number(el.getAttribute('data-id')); const amt = prompt('Starting bid (dollars):', '1'); if (amt) act('draftNominate', { team: APP.myTeam(), player: id, bid: Number(amt), asCommish: DR.nominator(st.draft) !== APP.myTeam() }); };
  APP.actions.dBid = (el) => act('draftBid', { team: APP.myTeam(), amount: Number(el.getAttribute('data-v')) }, '', el);
  APP.actions.dBidAsk = () => { const amt = prompt('Your bid (dollars):', String((st.draft.auction.bid || 0) + 1)); if (amt) act('draftBid', { team: APP.myTeam(), amount: Number(amt) }); };
  APP.actions.dCtl = (el) => {
    const v = el.getAttribute('data-v'), msg = { start: 'The draft has started.', pause: 'Paused.', resume: 'Back on.', undo: 'The last pick was undone.', more: '30 more seconds.' }[v];
    const go = () => act('draftControl', { action: v, seconds: 30 }, msg, el);
    if (v === 'undo') APP.confirm('Undo the Last Pick?', 'The player goes back on the board and that team is on the clock again.', 'Undo It', true).then(y => { if (y) go(); }); else go();
  };
  // The commissioner turns autopick on or off for any team (someone left, or they're back)
  APP.actions.dAwayPick = () => {
    const d = st.draft, away = d.away || {};
    APP.dialog('Autopick a Team', '<p class="muted">A team on autopick gets its picks made for it a few seconds into its turn: its queue first, then the best player left.</p><div class="card list">' +
      d.order.map(t => '<label class="item two"><div class="tw">' + APP.logo(t, 'sm') + '<div class="tn">' + esc(APP.team(t).name) + '</div></div><input type="checkbox" data-change="dAwayTeam" data-team="' + esc(t) + '"' + (away[t] ? ' checked' : '') + '></label>').join('') + '</div>', { noFocus: true });
  };
  APP.actions.dAwayTeam = (el) => act('draftControl', { action: 'away', team: el.getAttribute('data-team'), on: el.checked }, (el.checked ? 'Autopick is on for ' : 'Autopick is off for ') + APP.team(el.getAttribute('data-team')).name + '.');
  // The commissioner fixes a pick: the same spot, another player
  APP.actions.dFix = (el) => {
    const n = Number(el.getAttribute('data-n')), pk = st.draft.picks.filter(p => p.n === n)[0], taken = DR.taken(st.draft);
    const opts = (st.dplayers || []).filter(p => !taken[p.id]).slice(0, 300);
    APP.dialog('Change a Pick', '<p class="muted">Round ' + pk.round + ': ' + esc(APP.team(pk.team).name) + ' took ' + esc(info(pk.player).n) + '. Pick the player it should have been.</p><form data-form="dFixSave"><input type="hidden" name="n" value="' + n + '"><select class="input" name="player" required><option value="">Pick a player</option>' +
      opts.map(p => '<option value="' + p.id + '">' + esc(p.n + ', ' + APP.pos(p.pos) + ', ' + (p.tm || 'FA')) + '</option>').join('') + '</select><div class="btns"><button class="btn gold" type="submit">Change the Pick</button></div></form>');
  };
  APP.forms.dFixSave = (f) => { APP.closeDialog(); act('draftControl', { action: 'fix', n: Number(f.n.value), player: Number(f.player.value) }, 'The pick was changed.'); };
  // The board for the TV: a link that opens it full screen, no sign-in needed (with the league's public page off, the
  // link carries a key that opens the board)
  APP.actions.dTv = () => {
    const shut = U.deepGet(APP.state.boot, 'settings.league.public') === false;
    (shut ? APP.api('boardLink') : Promise.resolve({})).then(r => {
      const hash = '#board' + (r.key ? '/' + r.key : ''), url = location.href.split('#')[0] + hash;
      APP.dialog('TV Board Link', '<p class="muted">Open this on the TV (or any computer connected to it). It shows the whole board, who’s on the clock, and the countdown, and it keeps itself up to date. Nobody needs to sign in.' +
        (r.key ? ' Your league’s public page is off, so share this link only with the league: anyone who has it can see the draft.' : '') + '</p><input class="input" readonly value="' + esc(url) + '" onclick="this.select()"><div class="btns"><button class="btn gold" data-act="dTvCopy" data-url="' + esc(url) + '">Copy the Link</button><a class="btn" href="' + esc(hash) + '" target="_blank" rel="noopener">Open It</a></div>', { noFocus: true });
    }).catch(e => APP.toast(e.message));
  };
  APP.actions.dTvCopy = (el) => { const u = el.getAttribute('data-url'); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Select the link and copy it.')); };
  // Setting up: the order (drag-free: move teams up), then start
  APP.actions.draftSetup = () => {
    const b = APP.state.boot, order = (st.draft && st.draft.order) || b.teams.map(t => t.id);
    st.dorder = order.slice();
    const draw = () => APP.dialog('Set Up the Draft', '<p class="muted">The pick order for round 1. Use the arrows to move a team up. The draft type, clock, and keepers are in Commissioner Tools, Draft & Keepers.</p><div class="rows">' +
      st.dorder.map((t, i) => '<div class="row"><b style="width:22px">' + (i + 1) + '</b><div class="grow">' + esc(APP.team(t).name) + '</div>' + (i ? '<button class="iconbtn" data-act="dOrderUp" data-i="' + i + '" aria-label="Move up">' + APP.icon('up') + '</button>' : '') + '</div>').join('') +
      '</div><div class="btns"><button class="btn" data-act="dShuffle">Shuffle</button><button class="btn gold" data-act="dSave">Save the Order</button></div>', { noFocus: true });
    APP.actions.dOrderUp = (el) => { const i = Number(el.getAttribute('data-i')); st.dorder.splice(i - 1, 0, st.dorder.splice(i, 1)[0]); draw(); };
    APP.actions.dShuffle = () => { st.dorder = U.shuffle(st.dorder); draw(); };
    APP.actions.dSave = () => { APP.closeDialog(); act('draftSetup', { order: st.dorder }, 'The draft is set up.'); };
    draw();
  };
})();

;
/*
 * The app, part 9: Messages. The league's message board (posts and replies, everyone in the league sees them) and
 * direct messages between teams. Each person picks in My Settings whether they hear about new ones on their phone
 * (or by email). Messages only ever come from the league to people who are signed in.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const st = APP.state;
  const tabs = (cur) => '<div class="segs"><div class="seg" role="group" aria-label="Messages"><button type="button" data-go="#messages" aria-pressed="' + (cur === 'board') + '">Message Board</button>' +
    '<button type="button" data-go="#messages/dm" aria-pressed="' + (cur === 'dm') + '">Direct Messages' + (((st.me || {}).unread || {}).dms ? '<span class="dot">' + st.me.unread.dms + '</span>' : '') + '</button></div></div>';
  const face = (team) => team && team !== 'c' ? APP.logo(team, 'sm') : '<span class="tl sm tlx" aria-hidden="true">C</span>';
  const canDelete = (m) => m.by === (st.me || {}).id || APP.isCommish();
  const del = (m) => canDelete(m) ? '<button class="link small" data-act="msgDelete" data-id="' + esc(m.id) + '">Delete</button>' : '';
  // Who wrote it: the same row as everywhere else (logo, the name over the team and when), with Delete at the right
  const head = (m, isNew) => '<div class="post-h">' + face(m.team) + '<div class="who"><div class="tn">' + esc(m.who.name) + (isNew ? ' <span class="unread" aria-label="New"></span>' : '') + '</div>' +
    '<div class="mg">' + esc(APP.joinLine([m.who.team === 'c' ? 'Commissioner' : m.who.team ? APP.team(m.who.team).name : '', APP.ago(m.at)])) + '</div></div>' + del(m) + '</div>';
  // links in messages are clickable; everything else is plain text
  const text = (t) => esc(t).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
  const compose = (form, placeholder, extra) => '<form class="compose" data-form="' + form + '">' + (extra || '') + '<textarea class="input" name="text" rows="2" maxlength="2000" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) + '" required></textarea>' +
    '<button class="btn gold" type="submit">' + APP.icon('send') + 'Send</button></form>';
  // While a messages page is open it checks for new ones every 20 seconds
  const poll = () => { clearTimeout(st._msgPoll); st._msgPoll = setTimeout(() => { if (APP.route().name !== 'messages') return; if (document.hidden) poll(); else load(true); }, 20000); };
  const load = (quiet) => {
    const r = APP.route(), dm = r.args[0] === 'dm' && r.args[1];
    st._msgAt = Date.now(); st._msgFor = location.hash;
    const done = () => { poll(); if (APP.route().name === 'messages' && !(document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.value)) APP.render(); };
    if (dm) return APP.api('dm', { with: dm }).then(res => { (st.dms = st.dms || {})[dm] = res.msgs; if (st.me && st.me.unread && st.msgs) { const c = (st.msgs.convos || []).filter(x => x.with === dm)[0]; if (c) { st.me.unread.dms = Math.max(0, (st.me.unread.dms || 0) - c.unread); c.unread = 0; } } }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);
    return APP.api('msgs', { read: r.args[0] !== 'dm' }).then(res => { st.msgs = res; if (st.me && st.me.unread && r.args[0] !== 'dm') st.me.unread.board = 0; }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);
  };

  APP.views.messages = (part, other) => {
    if (st._msgFor !== location.hash || Date.now() - (st._msgAt || 0) > 15000) { st._msgFor = location.hash; st._msgAt = Date.now(); setTimeout(() => load(), 0); }
    if (part === 'dm' && other) return APP.views.dmThread(other);
    if (part === 'dm') return APP.views.dmList();
    const m = st.msgs;
    let html = APP.title('Messages') + tabs('board') +
      '<div class="card">' + compose('postBoard', 'Message the whole league') + '</div>';
    if (!m) return html + '<div class="loading"><span class="spin"></span>Loading messages…</div>';
    if (!m.board.length) return html + '<div class="card empty" style="margin-top:12px"><p><b>No posts yet.</b></p><p class="sub">Be the first to say something.</p></div>';
    const open = st.replyTo || '';
    html += '<div class="card" style="margin-top:12px">' + m.board.map(p => {
      const isNew = p.at > (m.boardRead || 0) && p.by !== st.me.id;
      return '<div class="post">' + head(p, isNew) + '<p class="txt">' + text(p.text) + '</p>' +
        ((p.replies || []).length ? '<div class="replies">' + p.replies.map(x => '<div class="reply">' + head(x) + '<p class="txt">' + text(x.text) + '</p></div>').join('') + '</div>' : '') +
        (open === p.id ? compose('postReply', 'Reply', '<input type="hidden" name="reply" value="' + esc(p.id) + '">') : '<div class="post-r"><button class="link small" data-act="replyTo" data-id="' + esc(p.id) + '">Reply</button></div>') + '</div>';
    }).join('') + '</div>';
    return html;
  };
  APP.views.dmList = () => {
    const m = st.msgs, mine = m && m.me, b = APP.state.boot;
    let html = APP.title('Messages') + tabs('dm');
    if (!m) return html + '<div class="loading"><span class="spin"></span>Loading messages…</div>';
    if (!mine) return html + '<div class="card empty"><p class="sub">You need a team to send direct messages.</p></div>';
    const others = b.teams.filter(t => t.id !== mine);
    html += '<form class="card form" data-form="dmNew"><label class="field" style="margin:0 0 10px"><span>Message a team (only the two teams see it)</span><select class="input" name="to" required><option value="">Pick a team</option>' +
      others.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name + (t.manager ? ' (' + t.manager + ')' : '')) + '</option>').join('') + (mine !== 'c' ? '<option value="c">The commissioner</option>' : '') + '</select></label><button class="btn gold" type="submit">Start a Message</button></form>';
    if (!m.convos.length) return html + '<div class="card empty"><p class="sub">No direct messages yet.</p></div>';
    return html + '<div class="card list">' + m.convos.map(c => '<a class="item" href="#messages/dm/' + esc(c.with) + '">' + face(c.with) + '<div><div class="tn">' + esc(c.with === 'c' ? 'Commissioner' : APP.team(c.with).name) + (c.unread ? '<span class="dot">' + c.unread + '</span>' : '') + '</div>' +
      '<div class="t2">' + (c.last.mine ? 'You: ' : '') + esc(c.last.text) + '</div></div><div class="small muted right">' + esc(APP.ago(c.last.at)) + '</div></a>').join('') + '</div>';
  };
  APP.views.dmThread = (other) => {
    const list = (st.dms || {})[other], name = other === 'c' ? 'The Commissioner' : APP.team(other).name;
    APP.state.title = name;
    let html = APP.back('#messages/dm', 'Direct Messages') + APP.head(other !== 'c' ? APP.logo(other, 'md') : '<span class="tl md tlx" aria-hidden="true">C</span>', name, other !== 'c' ? APP.team(other).manager : '');
    html += '<div class="card">';
    if (!list) html += '<div class="loading" style="padding:20px 16px"><span class="spin"></span>Loading…</div>';
    else if (!list.length) html += '<div class="empty"><p class="sub">No messages yet.</p></div>';
    else html += '<div class="bubbles">' + list.map(x => '<div class="bub' + (x.mine ? ' me' : '') + '">' + text(x.text) + '<small>' + (x.mine ? '' : esc(x.who.name) + ', ') + esc(APP.ago(x.at)) + (x.mine ? ' <button class="link small" style="color:inherit" data-act="msgDelete" data-id="' + esc(x.id) + '">Delete</button>' : '') + '</small></div>').join('') + '</div>';
    html += compose('postDm', 'Message', '<input type="hidden" name="to" value="' + esc(other) + '">') + '</div>';
    APP.onScreen(() => { const bs = document.querySelector('.bubbles'); if (bs && !st._dmScrolled) { st._dmScrolled = true; window.scrollTo(0, document.body.scrollHeight); } });
    return html;
  };
  const send = (f, body) => {
    const btn = f.querySelector('button[type=submit]');
    body.text = f.text.value;
    return APP.run(btn, 'post', body, false).then(() => { f.reset(); st.replyTo = ''; st._dmScrolled = false; return load(true); }).catch(() => {});
  };
  APP.forms.postBoard = (f) => send(f, {});
  APP.forms.postReply = (f) => send(f, { reply: f.reply.value });
  APP.forms.postDm = (f) => send(f, { to: f.to.value });
  APP.forms.dmNew = (f) => { if (f.to.value) APP.go('#messages/dm/' + encodeURIComponent(f.to.value)); };
  APP.actions.replyTo = (el) => { st.replyTo = el.getAttribute('data-id'); APP.render(); const t = document.querySelector('form[data-form="postReply"] textarea'); if (t) t.focus(); };
  APP.actions.msgDelete = (el) => APP.confirm('Delete This Message?', 'It’s removed for everyone.', 'Delete', true).then(yes => { if (yes) APP.api('msgDelete', { id: el.getAttribute('data-id') }).then(() => { APP.toast('Deleted.'); return load(true); }).catch(e => APP.toast(e.message)); });
  // Ctrl or Command + Enter sends
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches && e.target.matches('.compose textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });
})();

;
/*
 * The app, part 10: Keepers. A selector at the top: your keeper for next season (each of your players with his picture
 * and what keeping him would cost; picking opens when the season is over), this season's keepers (each with the round
 * he went in last year's draft and his fee), and everyone's picks once picking closes. Commissioner Tools, Keepers:
 * everyone's picks, setting a team's keeper, and closing picking before the draft.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;
  const st = APP.state;
  const load = () => APP.api('keepers').then(r => { st.keep = r; st.keepAt = Date.now(); }).catch(e => { st.keep = { error: e.message }; }).then(() => { if (['keepers', 'commish', 'home'].indexOf(APP.route().name) > -1) APP.render(); });
  const tag = (p) => p.tag;
  const feeText = (p) => APP.settings().money.enabled ? (p.fee ? APP.money(p.fee) : 'Free') : (p.round ? 'Round ' + p.round : 'Extra');
  // What the tags mean (k.from: the season whose draft sets each player's cost)
  const tagHelp = (s, k) => 'R1 to R' + Math.max(5, (s.money.keeperFees || []).length) + ': the round they went in the ' + k.from + ' draft. UD: not drafted. K: kept in ' + k.from +
    (s.keepers.noRepeat ? ', so the same team can’t keep them again.' : ', so they cost a round 1 keeper.');
  const ask = () => { if (!st.keep || Date.now() - (st.keepAt || 0) > 60000) { if (!st.keepLoading) { st.keepLoading = true; setTimeout(() => load().then(() => { st.keepLoading = false; }), 0); } } };
  // One row design for every list on this page: a picture (the player's, or the team's logo), the name over a smaller
  // line, and what it costs at the right
  const fee = (p) => APP.settings().money.enabled ? (p.fee ? 'Fee <b>' + APP.money(p.fee) + '</b>' : '<b>Free</b>') : '<b>' + (p.round ? 'Round ' + p.round : 'No Pick') + '</b>';
  const teamRow = (team, p) => '<div class="kr">' + APP.logo(team, 'sm') + '<div class="who"><div class="tn">' + esc(APP.team(team).name) + '</div>' + (APP.mgr(team) || '<div class="mg"> </div>') + '</div>' +
    '<div class="kr-v"><div class="kp">' + (p ? esc(APP.short(p.n, p.pos)) + (p.tag ? ' (' + esc(p.tag) + ')' : '') : 'None') + '</div><div class="kf">' + (p && p.known !== false ? fee(p) : ' ') + '</div></div></div>';
  const list = (rows) => '<div class="card klist">' + rows + '</div>';
  const byTeam = (rows) => { const out = {}; rows.forEach(x => { (out[x.team] = out[x.team] || []).push(x.player); }); return out; };
  const teamsAz = () => APP.state.boot.teams.slice().sort((x, y) => x.name.localeCompare(y.name));
  // Everyone's keepers for one season, team by team (with the team's logo)
  const seasonList = (got) => list(teamsAz().map(t => (got[t.id] || [null]).map(p => teamRow(t.id, p)).join('')).join(''));

  APP.views.keepers = (tabArg) => {
    const s = APP.settings(), k = st.keep;
    ask();
    let html = APP.title('Keepers', s.keepers.max ? (s.keepers.max === 1 ? 'Each team keeps 1 player' : 'Each team keeps up to ' + s.keepers.max + ' players') : 'This league doesn’t have keepers');
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    const my = APP.myTeam();
    const everyone = !k.hidden && Object.keys(k.picks || {}).length;
    // a selector at the top: your pick for next season, this season's keepers, and everyone's picks once they show
    // (a league on ESPN picks keepers on ESPN: just this season's list here; in the preseason the picks are this
    // season's, so your pick comes first and this season's list is everyone's once it shows; once the season is
    // over, everyone's picks for next season come before this season's list)
    const nextTab = everyone ? ['next', 'Everyone’s ' + k.next + ' Keepers'] : null, seasonTab = ['season', k.season + ' Keepers'];
    const tabs = k.espn ? [seasonTab] : k.pre ? [my ? ['mine', k.next + ' Keeper'] : null, !k.hidden || !my ? seasonTab : null].filter(Boolean)
      : [my ? ['mine', k.next + ' Keeper'] : null].concat(APP.seasonDone() ? [nextTab, seasonTab] : [seasonTab, nextTab]).filter(Boolean);
    let tab = tabArg || st.keepTab || (my && (k.open || k.pre) ? 'mine' : 'season');
    if (!tabs.some(x => x[0] === tab)) tab = tabs[0][0];
    st.keepTab = tab;
    if (tabs.length > 1) html += '<div class="segs one"><div class="seg" role="group" aria-label="Choose keepers">' + tabs.map(x => '<button type="button" data-act="keepTab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + esc(x[1]) + '</button>').join('') + '</div></div>';
    if (tab === 'season') {
      const cur = k.current || [];
      if (!cur.length) return html + '<div class="card empty"><p class="sub">' + (k.pre && !k.started ? 'Everyone’s keepers show here once picking closes.' : 'No keepers this season.') + '</p></div>';
      return html + seasonList(byTeam(cur)) + (cur.some(x => x.player.known === false) ? '' : '<p class="sub" style="margin:8px 0 0">The round each went in the ' + (k.season - 1) + ' draft (UD: not drafted), and what keeping them ' + (k.pre ? 'costs' : 'cost') + '.</p>');
    }
    if (tab === 'next') return html + seasonList((k.picks || {}));
    return html + APP.keeperPicker(k);
  };
  // Your pick: each player on your team (last season's, in the preseason) with their picture and what keeping them
  // would cost; one you kept last time greyed out when the league doesn't allow keeping a player twice
  APP.keeperPicker = (k) => {
    const s = APP.settings(), my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);
    let html = APP.section(k.next + ' Keeper', k.open ? (k.pre ? 'Pick from your ' + k.from + ' team. You can change it until picking closes' : 'Pick yours (you can change it until picking closes)')
      : k.started ? 'The draft has started, so keepers are set' : k.locked ? 'Picking is closed' : 'Picking opens when the ' + k.season + ' season ends');
    if (!k.haveRounds) html += '<div class="notice">The ' + k.from + ' draft rounds aren’t in the app, so every player shows as undrafted for now.</div>';
    if (!mine.length) return html + '<div class="card empty"><p class="sub">Nobody on your ' + (k.pre ? k.from + ' team' : 'roster right now') + '.</p></div>';
    html += list(mine.map(p => {
      const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;
      return '<label class="kr kp2' + (k.open ? ' pick' : '') + (on ? ' on' : '') + (blocked ? ' off' : '') + '">' + APP.photo(p) + '<div class="who"><div class="tn">' + esc(p.n) + ' (' + esc(tag(p)) + ')</div><div class="mg">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', kept in ' + k.from : '') + '</div></div>' +
        '<div class="kr-v"><div class="kf">' + (blocked ? 'Can’t keep' : fee(p)) + '</div></div>' + (k.open ? '<input type="checkbox" data-change="keepPick" data-id="' + p.id + '"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label="Keep ' + esc(p.n) + '">' : '') + '</label>';
    }).join('')) + '<p class="sub" style="margin:8px 0 0">' + esc(tagHelp(s, k)) + '</p>';
    if (k.hidden && k.open) html += '<p class="sub" style="margin:8px 0 0">Everyone’s keepers show once picking closes.</p>';
    return html;
  };
  APP.keepersData = () => { ask(); return st.keep; };

  // ---- The preseason (This Week, from Start the Next Season until the draft is done). A selector at the top: the
  // draft (its day and time, and a big Join the Draft button from 30 minutes before it starts), your keeper, and the
  // draft order.
  const until = (when, now) => {
    const m = Math.round((when - now) / 60000);
    if (m <= 0) return 'Starting now';
    if (m < 60) return 'In ' + APP.plural(m, 'minute', 'minutes');
    const h = Math.round(m / 60);
    if (h < 36) return 'In ' + APP.plural(h, 'hour', 'hours');
    return 'In ' + APP.plural(Math.round(h / 24), 'day', 'days');
  };
  const draftPart = (b, s, d) => {
    const when = d.when, now = Date.now(), live = d.status === 'live' || d.status === 'paused', open = live || (when && now >= when - 30 * 60000);
    // (the button turns on by itself at 30 minutes before)
    clearTimeout(st._preT);
    if (when && !open && when - 30 * 60000 - now < 6 * 3600000) st._preT = setTimeout(() => { if (APP.route().name === 'home') APP.render(); }, when - 30 * 60000 - now + 500);
    const kind = { snake: 'Snake', linear: 'Same order every round', '3rr': 'Snake with a third-round flip', auction: 'Auction' }[s.draft.type] || '';
    return '<div class="card pre-draft"><div class="pre-k">' + (d.status === 'live' ? 'The Draft Is On Now' : d.status === 'paused' ? 'The Draft Is Paused' : 'The ' + esc(b.league.season) + ' Draft') + '</div>' +
      (when ? '<div class="pre-when">' + esc(U.when(when, { date: true })) + '</div><div class="pre-left">' + esc(live ? (kind ? kind + ' draft' : '') : until(when, now) + (kind ? ', ' + kind.toLowerCase() + ' draft' : '')) + '</div>'
        : '<div class="pre-when">Day and Time Coming Soon</div><div class="pre-left">The commissioner sets them.</div>') +
      (open ? '<a class="btn gold pre-join" href="#draft">Join the Draft</a>' : '<button type="button" class="btn gold pre-join" disabled>Join the Draft</button>') +
      (open ? '' : '<p class="sub pre-note">The button turns on 30 minutes before the draft. Until then, you can <a class="link" href="#draft">look around the draft room</a> and line up your queue.</p>') + '</div>';
  };
  const orderPart = (b, s, d) => {
    const order = d.order || [], my = APP.myTeam();
    if (!order.length) return '<div class="card empty"><p class="sub">The draft order shows here once it’s set.</p></div>';
    const how = d.set ? '' : { reverseTotal: 'Fewest total points last season picks first', reverseStandings: 'Worst record last season picks first', random: 'Picked at random', manual: 'The commissioner sets it' }[s.draft.order] || '';
    const flip = s.draft.type === 'snake' ? 'the order flips every round' : s.draft.type === '3rr' ? 'the order flips every round, and round 3 flips again' : '';
    const note = APP.joinLine([how, flip]).replace(/^./, (c) => c.toUpperCase());
    return APP.section('Draft Order', note) + '<div class="card list do-list">' + order.map((t, i) => '<div class="item two do-row' + (t === my ? ' me' : '') + '"><div class="tw"><span class="do-n">' + (i + 1) + '</span>' + APP.logo(t, 'sm') + '<div><div class="tn">' + esc(APP.team(t).name) + '</div>' + APP.mgr(t) + '</div></div></div>').join('') + '</div>';
  };
  APP.views.preseason = () => {
    const b = APP.state.boot, s = APP.settings(), d = b.draft || {}, my = APP.myTeam();
    const tabs = [['draft', 'Draft'], s.keepers.max && my && !APP.onEspn() ? ['keepers', 'Keepers'] : null, ['order', 'Draft Order']].filter(Boolean);
    const tab = tabs.some(t => t[0] === st.preTab) ? st.preTab : 'draft';
    let html = APP.title('Preseason', b.league.season + ' Season') + '<div class="segs one"><div class="seg" role="group" aria-label="Preseason">' +
      tabs.map(t => '<button type="button" data-act="preTab" data-v="' + t[0] + '" aria-pressed="' + (tab === t[0]) + '">' + t[1] + '</button>').join('') + '</div></div>';
    if (tab === 'draft') return html + draftPart(b, s, d);
    if (tab === 'order') return html + orderPart(b, s, d);
    const k = APP.keepersData();
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    return html + APP.keeperPicker(k);
  };
  APP.actions.preTab = (el) => { st.preTab = el.getAttribute('data-v'); APP.render(); };
  APP.actions.keepTab = (el) => { st.keepTab = el.getAttribute('data-v'); APP.render(); };
  // Commissioner Tools, Keepers: everyone's picks, setting a team's keeper, and closing picking
  APP.views.c_keepers = () => {
    const k = st.keep;
    ask();
    let html = APP.back('#commish', 'Commissioner Tools') + APP.title('Keepers', 'Everyone’s picks, setting a team’s keeper, and closing picking');
    if (!k) return html + '<div class="loading"><span class="spin"></span>Loading keepers…</div>';
    if (k.error) return html + '<div class="err">' + esc(k.error) + '</div>';
    html += '<div class="card form"><p style="margin:0 0 10px">' + (k.started ? 'The draft has started, so keepers are set.' : k.locked ? 'Keeper picks are closed.' : k.open ? 'Keeper picks are open.' : 'Keeper picks open when the ' + k.season + ' season ends.') + '</p><div class="btns" style="margin:0">' +
      (k.locked ? '<button class="btn" data-act="keepLock" data-v="0">Open Keeper Picks Again</button>' : '<button class="btn" data-act="keepLock" data-v="1">Close Keeper Picks</button>') + '<button class="btn" data-act="keepSet">Set a Team’s Keeper</button></div></div>';
    return html + APP.section('Everyone’s ' + k.next + ' Keepers') + seasonList(k.picks || {});
  };
  APP.actions.keepPick = (el) => {
    const k = st.keep, my = APP.myTeam(), s = APP.settings(), id = Number(el.getAttribute('data-id'));
    let list = ((k.picks || {})[my] || []).map(p => p.id).filter(x => x !== id);
    if (el.checked) list.push(id);
    if (list.length > s.keepers.max) { if (s.keepers.max === 1) list = [id]; else { el.checked = false; return APP.toast('You can keep ' + APP.plural(s.keepers.max, 'player', 'players') + ' at most.'); } }
    APP.api('keeperPick', { team: my, players: list }).then(r => { APP.toast(r.message); return load(); }).catch(e => { APP.toast(e.message); load(); });
  };
  APP.actions.keepLock = (el) => APP.run(el, 'keeperLock', { locked: el.getAttribute('data-v') === '1' }).then(load).catch(() => {});
  APP.actions.keepSet = () => {
    const b = APP.state.boot, k = st.keep || {};
    APP.dialog('Set a Team’s Keeper', '<form data-form="keepSet"><label class="field"><span>Team</span><select class="input" name="team" data-change="keepSetTeam" required><option value="">Pick a team</option>' + b.teams.map(t => '<option value="' + esc(t.id) + '">' + esc(t.name) + '</option>').join('') + '</select></label><div id="keepSetList"></div><button class="btn gold block" type="submit">Save</button></form>');
  };
  APP.actions.keepSetTeam = (el) => {
    const k = st.keep || {}, list = (k.mine || {})[el.value] || [], picked = (((k.picks || {})[el.value]) || []).map(p => p.id);
    document.getElementById('keepSetList').innerHTML = list.length ? '<div class="field"><span>Keep</span></div>' + list.map(p => '<label class="check"><input type="checkbox" name="p' + p.id + '" value="' + p.id + '"' + (picked.indexOf(p.id) > -1 ? ' checked' : '') + '><span>' + esc(p.n + ' (' + tag(p) + ', ' + feeText(p) + ')') + '</span></label>').join('') : '<p class="muted">Nobody on that roster.</p>';
  };
  APP.forms.keepSet = (f) => {
    const team = f.team.value, players = Array.from(f.querySelectorAll('input[type=checkbox]:checked')).map(x => Number(x.value));
    APP.api('keeperPick', { team, players }).then(r => { APP.toast(r.message); APP.closeDialog(); return load(); }).catch(e => APP.toast(e.message));
  };
})();

;
/*
 * The app, part 8: getting in and your settings. Signing in, joining with an invite link, forgotten passwords,
 * creating the league the first time, your own settings (name, password, team name and logo, light/dark, text size,
 * notifications) and how to put the app on your phone's home screen.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, B = LH.brand;
  const field = (name, label, type, extra) => '<label class="field"><span>' + label + '</span><input class="input" name="' + name + '" type="' + (type || 'text') + '"' + (extra || '') + '></label>';

  APP.views.connect = () => APP.title('Welcome') + '<p class="sub intro">This app isn’t connected to a league yet. Open the link your commissioner sent you.</p>' +
    ((APP.C.product || {}).docsUrl ? '<div class="card form"><p><b>Starting a league?</b> It’s free and takes about 10 minutes with a Google account.</p><a class="btn gold" href="' + U.esc(APP.C.product.docsUrl) + '">How to Set it Up</a></div>' : '');
  // (page: a members-only page someone tried to open; with the public page on, a way back to it)
  const FOR = { team: 'your team', claims: 'your claims', players: 'the players', trades: 'trades', messages: 'messages', settings: 'your settings', commish: 'Commissioner Tools', draft: 'the draft room', keepers: 'keepers', more: 'everything' };
  APP.views.login = (page) => {
    if (APP.param('join')) return APP.views.join(APP.param('join'));
    const pub = APP.publicOn && APP.publicOn(), b = APP.state.boot, espn = APP.onEspn && b && b.settings && APP.onEspn();
    // (a league on ESPN: only the commissioner signs in; everyone else just uses the link)
    return (pub ? APP.back('#home', b.league.name) : '') + APP.title(espn ? 'Commissioner Sign In' : 'Sign In') + '<p class="sub intro">' + (espn ? 'This league plays on ESPN, so everything is on this link with no sign-in needed. Only the commissioner signs in here.' :
      (FOR[page] ? 'Sign in to see ' + FOR[page] + '. ' : '') + 'Use the username and password you made. New here? Open the invite link from your commissioner.') + '</p>' +
      '<form data-form="login" class="card form">' + field('login', 'Username or email', 'text', ' autocomplete="username" autocapitalize="none" required') + field('password', 'Password', 'password', ' autocomplete="current-password" required') +
      '<label class="check"><input type="checkbox" name="keep" value="1" checked><span>Keep me signed in on this device<small>Turn this off on a shared or public computer.</small></span></label>' +
      '<button class="btn gold block" type="submit">Sign In</button></form><p><a class="link" href="#forgot">Forgot your password?</a></p>';
  };
  // signed in: back to the page they were trying to open (or This Week)
  APP.forms.login = (f) => { const btn = f.querySelector('button'), d = APP.formData(f); btn.disabled = true; APP.api('login', { login: d.login, password: d.password }).then(r => { APP.signedIn(r, !!d.keep); APP.refresh(); const to = APP.state.afterLogin; APP.state.afterLogin = ''; APP.go(to && to !== '#login' ? to : '#home'); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };
  APP.views.join = (code) => {
    code = code || APP.route().args[0] || APP.param('join');
    if (!APP.state.joinTeam && !APP.state.joinAsked) { APP.state.joinAsked = true; APP.api('invitedTeam', { code }).then(r => { APP.state.joinTeam = r.team; APP.render(); }).catch(e => { APP.state.joinTeam = '!' + e.message; APP.render(); }); }
    const t = APP.state.joinTeam || '';
    if (t[0] === '!') return APP.title('Join the League') + '<div class="err">' + U.esc(t.slice(1)) + '</div>';
    return APP.title('Join the League') + '<p class="sub intro">' + (t ? 'You’re taking over <b>' + U.esc(t) + '</b>. ' : '') + 'Make a login you’ll remember.</p><form data-form="join" class="card form"><input type="hidden" name="code" value="' + U.esc(code) + '">' +
      field('name', 'Your name', 'text', ' autocomplete="name" required') + field('username', 'Pick a username', 'text', ' autocomplete="username" autocapitalize="none" required minlength="3"') +
      field('password', 'Pick a password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') +
      '<label class="field"><span>Email (optional)</span><input class="input" name="email" type="email" autocomplete="email"><small>Only used for a forgotten password and the emails you choose.</small></label>' +
      '<button class="btn gold block" type="submit">Join</button></form>';
  };
  APP.forms.join = (f) => { const btn = f.querySelector('button'); btn.disabled = true; APP.api('join', APP.formData(f)).then(r => { APP.signedIn(r); APP.cleanUrl('#home'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };
  APP.views.forgot = () => APP.state.resetFor ?
    APP.title('Reset Your Password') + '<p class="sub intro">Type the 6-digit code from the email and a new password.</p><form data-form="reset" class="card form"><input type="hidden" name="login" value="' + U.esc(APP.state.resetFor) + '">' + field('code', 'Code', 'text', ' inputmode="numeric" required') + field('password', 'New password', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold block" type="submit">Save and Sign In</button></form>' :
    APP.title('Forgot Your Password?') + '<p class="sub intro">If your account has an email address, we’ll send you a code. If not, your commissioner can give you a temporary password.</p><form data-form="forgot" class="card form">' + field('login', 'Username or email', 'text', ' autocapitalize="none" required') + '<button class="btn gold block" type="submit">Send Me a Code</button></form><p><a class="link" href="#login">Back to Sign In</a></p>';
  APP.forms.forgot = (f) => APP.api('forgot', APP.formData(f)).then(r => { APP.toast(r.message); if (/on its way/.test(r.message)) { APP.state.resetFor = f.login.value; APP.render(); } }).catch(e => APP.toast(e.message));
  APP.forms.reset = (f) => APP.api('reset', APP.formData(f)).then(r => { APP.signedIn(r); APP.state.resetFor = null; APP.refresh(); APP.go('#home'); }).catch(e => APP.toast(e.message));
  APP.views.mustChange = () => APP.title('Pick a New Password') + '<p class="sub intro">You signed in with a temporary password. Pick one only you know.</p><form data-form="newpw" class="card form">' + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold block" type="submit">Save</button></form>';
  APP.forms.newpw = (f) => APP.api('password', { password: f.password.value }).then(() => { APP.state.me.mustChange = false; APP.save('me', APP.state.me); APP.toast('Saved.'); APP.render(); }).catch(e => APP.toast(e.message));
  APP.actions.signOut = () => { APP.api('logout').catch(() => {}); APP.signedOut(); APP.go('#login'); };

  // ---- Creating the league (the link from the spreadsheet's League menu)
  APP.views.setup = (code) => {
    const P = (APP.C.product || {});
    if (!APP.state.setupInfo) { APP.api('setupCheck', { code }).then(r => { APP.state.setupInfo = r; APP.render(); }).catch(e => { APP.state.setupInfo = { error: e.message }; APP.render(); }); return '<div class="loading"><span class="spin"></span>Checking the setup link…</div>'; }
    const i = APP.state.setupInfo;
    if (i.error) return APP.title('Set Up') + '<div class="err">' + U.esc(i.error) + '</div>' + (/reach the league|isn.t connected/.test(i.error) ? APP.views.apiFix() : '');
    if (i.ready) return APP.title('All Set') + '<p class="sub intro">This league is already created.</p><a class="btn gold" href="' + location.pathname + '#login">Sign In</a>';
    if (!i.codeOk) return APP.title('Set Up') + '<div class="err">This setup link has expired. In the spreadsheet, click League, then Set Up, to make a new one.</div>';
    return APP.title('Create Your League') + '<p class="sub intro">Just the basics. Everything else (rules, scoring, teams, and managers) is in Commissioner Tools afterward. And if anything ever breaks, Backup Mode (in Commissioner Tools, and on the spreadsheet’s Backup Mode tab) lets you run the league from your Google Sheet.</p><form data-form="setup" class="card form"><input type="hidden" name="code" value="' + U.esc(code) + '">' +
      '<label class="field"><span>League name</span><input class="input" name="leagueName" value="' + U.esc(((P.defaults || {})['league.name']) || '') + '" required maxlength="40"></label>' +
      '<label class="field"><span>Number of teams</span><input class="input" name="teams" type="number" min="2" max="20" value="12" required></label>' +
      '<div class="field"><span>Where does your league play?</span>' + [['standalone', 'Right here, in this app', 'The draft, lineups, pickups, waivers, and trades all happen in this app. Nobody needs an ESPN account.'], ['espn', 'On ESPN, with this app alongside', 'Keep playing on ESPN. This app copies your ESPN league and adds live scores, win chances, money, history, and more.']]
        .map(o => '<label class="choice"><input type="radio" name="mode" value="' + o[0] + '" required' + ((((P.defaults || {})['league.mode']) || '') === o[0] ? ' checked' : '') + '>' + o[1] + '<small>' + o[2] + '</small></label>').join('') + '</div>' +
      '<label class="field"><span>Start from</span><select class="input" name="preset">' + (i.presets || []).map(p => '<option value="' + p.id + '">' + U.esc(p.label) + '</option>').join('') + '</select><small>You can change every rule afterward.</small></label>' +
      '<h3>You, the Commissioner</h3>' + field('name', 'Your name', 'text', ' required autocomplete="name"') + field('username', 'Pick a username', 'text', ' required minlength="3" autocapitalize="none" autocomplete="username"') +
      field('password', 'Pick a password (at least 6 characters)', 'password', ' required minlength="6" autocomplete="new-password"') + field('email', 'Email (for password resets)', 'email', ' autocomplete="email"') +
      '<button class="btn gold block" type="submit">Create the League</button></form>';
  };
  // When the link's Google address doesn't answer: paste the web app address (the one that ends in /exec)
  APP.views.apiFix = () => '<form data-form="apiFix" class="card form"><p><b>Let’s fix the league’s Google address.</b> In Apps Script, click <b>Deploy</b>, then <b>Manage deployments</b>, and copy the <b>Web app</b> URL (it ends in <b>/exec</b>). Make sure “Who has access” says <b>Anyone</b>.</p>' +
    '<label class="field"><span>Web app URL</span><input class="input" name="api" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="none" autocomplete="off" required></label><button class="btn gold block" type="submit">Try Again</button></form>';
  APP.forms.apiFix = (f) => {
    const u = f.api.value.trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) return APP.toast('That should start with https://script.google.com/ and end with /exec.');
    if (APP.C.api) return APP.toast('This app already has its Google address built in. Tell whoever set it up.');
    APP.save('api', u); APP.state.setupInfo = null; APP.state.err = ''; APP.render(); APP.refresh(true);
  };
  APP.forms.setup = (f) => {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const d = APP.formData(f); d.appUrl = APP.homeUrl();
    APP.api('setup', d).then(r => { APP.signedIn(r); APP.state.setupInfo = null; APP.cleanUrl(d.mode === 'espn' ? '#commish/espn' : '#commish'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; });
  };

  // ---- My settings
  APP.views.settings = () => {
    const me = APP.state.me, team = APP.myTeam(), b = APP.state.boot, s = APP.settings(), p = APP.prefs(), np = me.prefs || {};
    const kinds = [['trades', 'Trade offers and results'], ['waivers', 'My waiver claim results'], ['lineup', 'A starter of mine is out or on a bye'], ['draft', 'My draft pick is up'], ['weekly', 'Weekly summary'], ['news', 'Announcements from the commissioner'], ['dms', 'Direct messages to my team'], ['board', 'Message board posts and replies'], ['league', 'Every move anyone makes']];
    const dflt = { trades: [1, 1], waivers: [1, 1], lineup: [1, 1], draft: [0, 1], weekly: [1, 0], news: [1, 1], dms: [1, 1], board: [0, 1], league: [0, 0] };
    const on = (ch, k) => { const v = (np[ch] || {})[k]; return v == null ? !!dflt[k][ch === 'email' ? 0 : 1] : !!v; };
    const pushOn = !!(np.push && np.push.on);
    const look = APP.section('Text Size and Look') + '<div class="card form"><div class="field"><span>Text size</span><div class="seg">' + [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']].map(o => '<button type="button" data-act="setSize" data-v="' + o[0] + '" aria-pressed="' + ((p.textSize || s.brand.textSize || 'normal') === o[0]) + '">' + o[1] + '</button>').join('') + '</div><small>Changes the text size on this device only.</small></div>' +
      '<div class="field"><span>Light or dark</span><div class="seg">' + [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(o => '<button type="button" data-act="setTheme" data-v="' + o[0] + '" aria-pressed="' + ((p.theme || 'auto') === o[0]) + '">' + o[1] + '</button>').join('') + '</div></div>' +
      '<label class="check" style="margin:4px 0 0"><input type="checkbox" data-change="setMotion"' + (p.still ? ' checked' : '') + '><span>Keep Top Scores from moving on its own</span></label></div>';
    return APP.title('My Settings', 'Signed in as ' + me.name) + look +
      (team ? APP.section('My Team') + '<div class="card form"><div style="display:flex;gap:14px;align-items:center;margin-bottom:12px">' + APP.logo(team, 'lg') + '<button class="btn" data-act="teamLogo">Change Logo</button></div>' +
        '<form data-form="teamName"><label class="field"><span>Team name</span><input class="input" name="name" value="' + U.esc(APP.team(team).name) + '" maxlength="40" required></label><button class="btn gold" type="submit">Save Name</button></form></div>' : '') +
      APP.section('Notifications') + '<div class="card form">' + (s.notify.email ? '<h3 style="margin-top:0">Email Me About</h3>' + (me.email ? '' : '<p class="muted">Add your email address below to get emails.</p>') + kinds.map(k => '<label class="check"><input type="checkbox" data-change="pref" data-ch="email" data-k="' + k[0] + '"' + (on('email', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') : '<p class="muted">This league doesn’t send emails right now.</p>') +
      (s.notify.push ? '<h3>Phone Notifications</h3><label class="check"><input type="checkbox" data-change="pushOn"' + (pushOn ? ' checked' : '') + '><span><b>Send notifications to my phone</b><br><span class="muted small">Uses the free ntfy app. No account is needed.</span></span></label>' +
        (pushOn ? APP.ntfySteps(np.push.topic, s) + kinds.map(k => '<label class="check"><input type="checkbox" data-change="pref" data-ch="push" data-k="' + k[0] + '"' + (on('push', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '<button class="btn" data-act="testPush">Send a Test</button>' : '') : '') + '</div>' +
      APP.section('Profile') + '<form data-form="profile" class="card form">' + '<label class="field"><span>Name</span><input class="input" name="name" value="' + U.esc(me.name) + '" required></label><label class="field"><span>Username</span><input class="input" name="username" value="' + U.esc(me.username) + '" required autocapitalize="none"></label>' +
      '<label class="field"><span>Email</span><input class="input" name="email" type="email" value="' + U.esc(me.email) + '"><small>Used for a forgotten password and the emails you pick.</small></label><button class="btn gold" type="submit">Save</button></form>' +
      APP.section('Password') + '<form data-form="pw" class="card form">' + field('old', 'Current password', 'password', ' autocomplete="current-password" required') + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold" type="submit">Change Password</button></form>' +
      '<div class="btns" style="margin-top:20px"><a class="btn" href="#install">Put the App on Your Phone</a><button class="btn" data-act="signOut">Sign Out</button></div>';
  };
  // How to set up ntfy, with links that open the app on the phone
  APP.ntfySteps = (topic, s) => {
    const server = String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, ''), web = server + '/' + topic;
    return '<div class="notice"><b>Two steps:</b><ol style="margin:8px 0 0;padding-left:20px"><li>Install the free <b>ntfy</b> app: <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a> or <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a>.</li>' +
      '<li>Open ntfy, tap <b>+</b>, and type this exactly (it’s private to you): <br><code style="font-size:1.05rem;user-select:all">' + U.esc(topic) + '</code>' + (server !== 'https://ntfy.sh' ? '<br>Use the server ' + U.esc(server) : '') + '</li></ol><p class="small muted">On a computer you can also open <a href="' + U.esc(web) + '" target="_blank" rel="noopener">this page</a> to get notifications in the browser. Tapping a notification opens this app.</p></div>';
  };
  APP.actions.setTheme = (el) => APP.setPrefs({ theme: el.getAttribute('data-v') }) || APP.render();
  APP.actions.setSize = (el) => APP.setPrefs({ textSize: el.getAttribute('data-v') }) || APP.render();
  APP.actions.setMotion = (el) => APP.setPrefs({ still: el.checked }) || APP.render();
  APP.actions.pref = (el) => { const pr = {}; pr[el.getAttribute('data-ch')] = {}; pr[el.getAttribute('data-ch')][el.getAttribute('data-k')] = el.checked; APP.api('prefs', { prefs: pr }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); }).catch(e => APP.toast(e.message)); };
  APP.actions.pushOn = (el) => APP.api('prefs', { prefs: { push: { on: el.checked } } }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.render(); }).catch(e => APP.toast(e.message));
  APP.actions.testPush = (el) => APP.run(el, 'testPush', {}, false).then(r => APP.toast(r.message)).catch(() => {});
  APP.forms.profile = (f) => APP.api('profile', APP.formData(f)).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); APP.refresh(true); }).catch(e => APP.toast(e.message));
  APP.forms.pw = (f) => APP.api('password', APP.formData(f)).then(() => { APP.toast('Password changed.'); f.reset(); }).catch(e => APP.toast(e.message));
  APP.forms.teamName = (f) => APP.run(f.querySelector('button'), 'team', { team: APP.myTeam(), name: f.name.value }, 'Saved.');
  APP.actions.teamLogo = () => APP.logoPicker(APP.team(APP.myTeam()).logo, APP.team(APP.myTeam()).name, (logo) => APP.run(null, 'team', { team: APP.myTeam(), logo }, 'Logo saved.'), APP.myTeam());

  // ---- Picking a logo: a team logo from the edition's set (when it has one), letters, an emoji, one of the icons, a
  // picture from the phone or computer, or a link to a picture. A logo from the set or an uploaded picture becomes a
  // small square icon the league keeps, so it shows the same on every device and site.
  const logoBase = () => (APP.C.product || {}).logoBase || '';
  const logoList = () => APP.state.logoList ? Promise.resolve(APP.state.logoList)
    : fetch(logoBase() + 'logos.json').then(r => { if (!r.ok) throw new Error('no list'); return r.json(); }).then(l => (APP.state.logoList = l));
  const logoData = (id) => fetch(logoBase() + 'small/' + id + '.png').then(r => { if (!r.ok) throw new Error('no logo'); return r.blob(); })
    .then(b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(new Error('no logo')); f.readAsDataURL(b); }));
  APP.logoPicker = (current, name, save, team) => {
    const s = APP.settings(), gallery = !!(team && logoBase()), lg = Object.assign({ type: 'initials', value: B.initials(name), color: s.brand.color }, current || {});
    // (what the team has now, for the preview: the picture the league keeps, or its letters)
    const now = current && current.type === 'stored' ? (APP.state.logos || {})[team] || '' : B.dataUrl(current && current.type !== 'stored' ? current : { type: 'initials', value: B.initials(name), color: s.brand.color }, s.brand.color);
    // (a team with no logo yet, or a picture the league keeps, starts on the set's logos when there are some)
    if (gallery && (!current || current.type === 'stored')) lg.type = 'gallery';
    else if (lg.type === 'stored') lg.type = 'upload';
    lg.data = '';
    let listErr = false;
    const draw = () => {
      const prev = '<img class="tl lg" id="lgPrev" alt="" src="' + U.esc(lg.type === 'upload' || lg.type === 'gallery' ? (lg.data || now) : B.dataUrl(lg, s.brand.color)) + '">';
      const colors = '<div class="chips">' + B.COLORS.map(c => '<button class="chip" style="background:' + c + ';border-color:' + c + ';width:40px" aria-label="Color ' + c + '" data-c="' + c + '"' + (lg.color === c ? ' aria-pressed="true"' : '') + '></button>').join('') + '</div>';
      const tabs = '<div class="seg lg-tabs" style="margin-bottom:10px">' + (gallery ? [['gallery', 'Logos']] : []).concat([['initials', 'Letters'], ['emoji', 'Emoji'], ['preset', 'Icons']]).concat(team ? [['upload', 'Upload']] : []).concat([['url', 'Link']]).map(t => '<button data-t="' + t[0] + '" aria-pressed="' + (lg.type === t[0] || (lg.type === 'mark' && t[0] === 'preset')) + '">' + t[1] + '</button>').join('') + '</div>';
      let body = '';
      if (lg.type === 'gallery') {
        const list = APP.state.logoList;
        body = '<div class="lg-grid" id="lgGrid">' + (list ? list.map(x => '<button type="button" class="lg-pick" data-g="' + U.esc(x.id) + '" aria-pressed="' + (lg.pick === x.id) + '" aria-label="' + U.esc(x.name) + '" title="' + U.esc(x.name) + '"><img alt="" width="56" height="56" loading="lazy" src="' + U.esc(logoBase() + 'small/' + x.id + '.png') + '"></button>').join('')
          : '<p class="faint" style="grid-column:1/-1;margin:8px 0">' + (listErr ? 'The logos didn’t load. Check your connection, then try again.' : 'Loading the logos…') + '</p>') + '</div>' +
          '<p class="muted small lg-credit">Pictures in these logos are from game-icons.net (CC BY 3.0)</p>';
      }
      if (lg.type === 'initials') body = '<label class="field"><span>Letters (1 to 3)</span><input class="input" id="lgText" maxlength="3" value="' + U.esc(lg.value) + '"></label>' + colors;
      if (lg.type === 'emoji') body = '<div class="chips" style="flex-wrap:wrap">' + B.EMOJI.map(e => '<button class="chip" data-e="' + e + '" aria-pressed="' + (lg.value === e) + '" style="font-size:1.4rem">' + e + '</button>').join('') + '</div>' + colors;
      if (lg.type === 'preset' || lg.type === 'mark') body = '<div class="chips" style="flex-wrap:wrap">' + Object.keys(B.marks()).map(n => ['mark', n]).concat(B.ICON_NAMES.map(n => ['preset', n])).map(x => '<button class="chip" data-i="' + x[1] + '" data-k="' + x[0] + '" aria-pressed="' + (lg.value === x[1]) + '" style="padding:4px"><img alt="' + x[1] + '" width="40" height="40" src="' + U.esc(B.dataUrl({ type: x[0], value: x[1], color: lg.color || s.brand.color })) + '"></button>').join('') + '</div>' + colors;
      if (lg.type === 'upload') body = '<label class="field"><span>Picture from your phone or computer</span><input class="input" id="lgFile" type="file" accept="image/*"><small>Square pictures look best. To get a team’s ESPN logo, open the team on ESPN, press and hold the logo, and save it to your photos first.</small></label>';
      if (lg.type === 'url') body = '<label class="field"><span>Link to a picture</span><input class="input" id="lgUrl" placeholder="https://" value="' + U.esc(lg.value && /^https/.test(lg.value) ? lg.value : '') + '"><small>Find a picture online, right-click (or press and hold) it, choose "Copy image address", and paste it here. Square pictures look best.</small></label>';
      const d = APP.dialog('Pick a Logo', '<div style="display:flex;justify-content:center;margin:0 0 12px">' + prev + '</div>' + tabs + body + '<button class="btn gold block" id="lgSave">Save</button>', { noFocus: true });
      d.querySelectorAll('[data-t]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-t'); lg.value = lg.type === 'initials' ? B.initials(name) : lg.type === 'emoji' ? B.EMOJI[0] : lg.type === 'preset' ? 'trophy' : ''; lg.data = ''; lg.pick = ''; lg.loading = null; draw(); }; });
      // the set's logos: the list once, then each one picked is fetched as the small icon the league keeps
      if (lg.type === 'gallery' && !APP.state.logoList && !listErr) logoList().then(() => { if (lg.type === 'gallery' && document.getElementById('lgGrid')) draw(); }).catch(() => { listErr = true; if (lg.type === 'gallery' && document.getElementById('lgGrid')) draw(); });
      d.querySelectorAll('[data-g]').forEach(x => { x.onclick = () => {
        const id = x.getAttribute('data-g');
        lg.pick = id; lg.data = '';
        d.querySelectorAll('[data-g]').forEach(y => y.setAttribute('aria-pressed', String(y === x)));
        d.querySelector('#lgPrev').src = logoBase() + 'small/' + id + '.png';
        const p = lg.loading = logoData(id).then(data => { if (lg.pick === id) lg.data = data; return data; });
        p.catch(() => {});
      }; });
      d.querySelectorAll('[data-c]').forEach(x => { x.onclick = () => { lg.color = x.getAttribute('data-c'); draw(); }; });
      d.querySelectorAll('[data-e]').forEach(x => { x.onclick = () => { lg.value = x.getAttribute('data-e'); draw(); }; });
      d.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-k'); lg.value = x.getAttribute('data-i'); draw(); }; });
      const t = d.querySelector('#lgText'); if (t) t.oninput = () => { lg.value = t.value.toUpperCase(); d.querySelector('#lgPrev').src = B.dataUrl(lg, s.brand.color); };
      const u = d.querySelector('#lgUrl'); if (u) u.oninput = () => { lg.value = u.value.trim(); if (/^https:\/\//.test(lg.value)) d.querySelector('#lgPrev').src = lg.value; };
      const f = d.querySelector('#lgFile'); if (f) f.onchange = () => { const file = f.files && f.files[0]; if (!file) return; APP.squareIcon(file).then(data => { lg.data = data; d.querySelector('#lgPrev').src = data; }).catch(e => APP.toast(e.message)); };
      d.querySelector('#lgSave').onclick = () => {
        if (lg.type === 'gallery') {
          if (!lg.pick) return APP.toast('Pick a logo first.');
          const btn = d.querySelector('#lgSave'); btn.disabled = true;
          return (lg.data ? Promise.resolve(lg.data) : lg.loading || logoData(lg.pick)).then(data => APP.api('logoStore', { team, data }))
            .then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); })
            .catch(e => { btn.disabled = false; APP.toast(e && e.message && e.message !== 'no logo' ? e.message : 'That logo didn’t load. Check your connection, then try again.'); });
        }
        if (lg.type === 'upload') {
          if (!lg.data) return APP.toast('Pick a picture first.');
          const btn = d.querySelector('#lgSave'); btn.disabled = true;
          return APP.api('logoStore', { team, data: lg.data }).then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); }).catch(e => { btn.disabled = false; APP.toast(e.message); });
        }
        try { const clean = B.cleanImage(lg); APP.closeDialog(); save(clean); } catch (e) { APP.toast(e.message); }
      };
    };
    draw();
  };
  // A picture file made into a 128 by 128 PNG (the whole picture fits, centered, on a clear square)
  APP.squareIcon = (file) => new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type || '')) return reject(new Error('That file isn’t a picture.'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);
      c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); URL.revokeObjectURL(url); resolve(c.toDataURL('image/png')); } catch (e) { reject(new Error('That picture couldn’t be used.')); } };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened. Try a PNG or JPG.')); };
    img.src = url;
  });

  // ---- Putting the app on the home screen
  APP.views.install = () => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
    const iosSteps = APP.section('iPhone or iPad') + '<ol class="card form" style="padding-left:34px"><li>Open this page in <b>Safari</b> (the compass icon).</li><li>Tap the <b>Share</b> button (a square with an arrow pointing up) at the bottom of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Make sure <b>Open as Web App</b> is turned on.</li><li>Tap <b>Add</b> in the top right corner.</li></ol>';
    const andSteps = APP.section('Android') + '<ol class="card form" style="padding-left:34px"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>three dots</b> in the top right corner.</li><li>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</li><li>Tap <b>Add</b> or <b>Install</b>.</li></ol>';
    // (named as the menu names it: Add the App to Your Phone on the public page, Put the App on Your Phone signed in)
    return APP.title(APP.visitor() ? 'Add the App to Your Phone' : 'Put the App on Your Phone') + '<p class="sub intro">It takes about 10 seconds. Then the app opens from your home screen like any other app.</p>' +
      (ios ? iosSteps + andSteps : android ? andSteps + iosSteps : iosSteps + andSteps) +
      APP.section('Computer') + '<p class="card form">Bookmark this page. In Chrome or Edge you can also click the install icon at the right end of the address bar.</p>';
  };
})();

;
/*
 * The app, part 10: the commissioner. Every league setting (drawn from the settings list, so new settings appear
 * here on their own), teams and divisions, managers (invite links, making logins, temporary passwords), fix-it tools
 * (moves for any team, lineups after the fact, undo, waivers now, re-score a week, the schedule), money payments,
 * a message to everyone, ESPN (import a league and the trial-run mirror), and how the league is running.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;
  const st = APP.state;

  APP.views.commish = (sec) => {
    if (!APP.isCommish()) return APP.title('Commissioner Tools') + '<div class="card form">Only the commissioner can see this.</div>';
    const s = APP.settings();
    if (sec && S.SECTIONS.some(x => x.id === sec)) return APP.views.commishSection(sec);
    if (sec && APP.views['c_' + sec]) return APP.views['c_' + sec]();
    const item = (go, title, sub) => '<a class="item two" href="' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '"><div><div class="tn">' + U.esc(title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';
    return APP.title('Commissioner Tools', 'Everything about how ' + s.league.name + ' works') +
      APP.section('League Settings') + '<div class="card list says">' + S.SECTIONS.map(x => item(x.id, x.title, x.help || '')).join('') + '</div>' +
      APP.section('People and Teams') + '<div class="card list says">' + item('share', 'Share the App', 'Your league’s link, and a short one') + item('teams', 'Teams & Divisions', 'Names, logos, and divisions') + (APP.onEspn() ? '' : item('managers', 'Managers', 'Invite links, logins, and passwords')) + '</div>' +
      APP.section('Edits', 'Every change shows in Activity, with your note') + '<div class="card list says">' + item('moves', 'Rosters & Transactions', APP.onEspn() || s.data.mirror ? 'Add or drop for any team, or change a team’s transaction count' : 'Add or drop for any team, undo a move, or change a team’s transaction count') +
      item('lineups', 'Lineups', 'Change any week’s lineup, and its score with it') + item('scores', 'Scores & Stats', 'Change a team’s score or a player’s stats for any week') +
      item('process', 'Waivers & Trades', 'Process claims now, set the waiver order, or approve trades') + '</div>' +
      APP.section('Tools') + '<div class="card list says">' + item('games', 'Schedule', 'Make a new schedule') + (s.money.enabled ? item('payments', 'Payments', 'Who has paid, and record a payment') : '') + (APP.onEspn() ? '' : item('announce', 'Message Everyone', 'Sends to each person’s phone or email')) +
      item('#history', 'League History', 'Add or fix past seasons') + (s.keepers.max && !APP.onEspn() ? item('keepers', 'Keepers', 'See picks, set a team’s keeper, or close picking') : '') + item('season', 'Start the Next Season', 'Save this season and get ready for the draft') + '</div>' +
      APP.section('Data') + '<div class="card list says">' + (APP.onEspn() ? '' : item('backup', 'Backup Mode', s && APP.state.boot.backup && APP.state.boot.backup.on ? 'On: you’re running the league from the spreadsheet' : 'If something breaks, run the league from your Google Sheet')) +
      item('espn', 'ESPN', 'Import a league, or copy one for a trial run') + item('status', 'App Status', 'Last update, emails left today, and version') + '</div>';
  };

  // ---- A settings section, drawn from the settings list
  const input = (f, v, s) => {
    const id = 'f_' + f.key.replace(/\./g, '_');
    // (the league's own name for a team defense, like DEF, in place of D/ST)
    const nm = (t) => String(t || '').replace(/D\/ST/g, APP.settings().display.dstLabel || 'D/ST');
    f = Object.assign({}, f, { label: nm(f.label), help: f.help ? nm(f.help) : f.help });
    const label = '<span>' + U.esc(f.label) + '</span>', help = f.help ? '<small>' + U.esc(f.help) + '</small>' : '';
    switch (f.type) {
      case 'text': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" value="' + U.esc(v) + '"' + (f.max ? ' maxlength="' + f.max + '"' : '') + '>' + help + '</label>';
      case 'longtext': return '<label class="field">' + label + '<textarea class="input" name="' + f.key + '">' + U.esc(v) + '</textarea>' + help + '</label>';
      case 'number': case 'money': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" type="number" inputmode="decimal" step="' + (f.type === 'money' ? '0.01' : '1') + '" value="' + U.esc(v) + '"' + (f.min != null ? ' min="' + f.min + '"' : '') + (f.max != null ? ' max="' + f.max + '"' : '') + '>' + help + '</label>';
      case 'toggle': return '<label class="check"><input type="checkbox" name="' + f.key + '"' + (v ? ' checked' : '') + '><span><b>' + U.esc(f.label) + '</b>' + (f.help ? '<br><span class="muted small">' + U.esc(f.help) + '</span>' : '') + '</span></label>';
      case 'choice':
        if (f.options.length > 4) return '<label class="field">' + label + '<select class="input" name="' + f.key + '">' + f.options.map(o => '<option value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>').join('') + '</select>' + help + '</label>';
        return '<div class="field">' + label + f.options.map(o => '<label class="choice"><input type="radio" name="' + f.key + '" value="' + U.esc(o[0]) + '"' + (String(o[0]) === String(v) ? ' checked' : '') + '>' + U.esc(o[1]) + (o[2] ? '<small>' + U.esc(o[2]) + '</small>' : '') + '</label>').join('') + help + '</div>';
      case 'color': return '<label class="field">' + label + '<div style="display:flex;gap:10px;align-items:center"><input type="color" name="' + f.key + '" value="' + U.esc(v) + '" style="width:64px;height:50px;border:0;background:none"><div class="chips" style="margin:0">' + LH.brand.COLORS.map(c => '<button type="button" class="chip" style="background:' + c + ';width:36px;border-color:' + c + '" data-act="pickColor" data-k="' + f.key + '" data-c="' + c + '" aria-label="' + c + '"></button>').join('') + '</div></div>' + help + '</label>';
      case 'image': return '<div class="field">' + label + '<div style="display:flex;gap:12px;align-items:center"><img class="tl lg" alt="" src="' + U.esc(LH.brand.dataUrl(v, s.brand.color)) + '"><button type="button" class="btn" data-act="leagueLogo">Change</button></div>' + help + '</div>';
      case 'datetime': { const d = v ? new Date(v) : null, val = d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; return '<label class="field">' + label + '<input class="input" type="datetime-local" name="' + f.key + '" value="' + val + '">' + help + '</label>'; }
      case 'slots': return '<div class="field">' + label + '<div class="tiles">' + S.SLOTS.map(sl => '<label class="tile"><small>' + U.esc(S.slotLabel(s, sl.key)) + '</small><input class="input" type="number" min="0" max="10" name="' + f.key + '.' + sl.key + '" value="' + (v[sl.key] || 0) + '"></label>').join('') + '</div>' + help + '</div>';
      case 'limits': return '<div class="field">' + label + '<div class="tiles">' + S.POSITIONS.map(p => '<label class="tile"><small>' + U.esc(S.posLabel(s, p)) + '</small><input class="input" type="number" min="0" max="20" name="' + f.key + '.' + p + '" value="' + (v[p] || 0) + '"></label>').join('') + '</div>' + help + '</div>';
      case 'fees': return '<label class="field">' + label + '<input class="input" name="' + f.key + '" value="' + U.esc((v || []).join(', ')) + '" placeholder="50, 40, 30, 20, 10"><small>Dollar amounts separated by commas, round 1 first. ' + U.esc(f.help || '') + '</small></label>';
      case 'payouts': return '<div class="field">' + label + '<label class="field"><small>' + U.esc((s.league.champLabel || 'Championship') + ': percent for each place, separated by commas, 1st place first.') + '</small><input class="input" name="' + f.key + '.champion" value="' + U.esc((v.champion || []).join(', ')) + '"></label><label class="field"><small>Total Points: percent for each place, the same way.</small><input class="input" name="' + f.key + '.points" value="' + U.esc((v.points || []).join(', ')) + '"></label>' + help + '</div>';
      case 'scoring': return '<div class="field">' + label + '<button type="button" class="btn" data-act="scoringEdit">Edit Points for Each Stat</button>' + help + '</div>';
      // one checkbox per category, each with a short note from the league's own scoring ("not just every 25")
      case 'partial': return '<div class="field">' + label + help + LH.scoring.PARTIAL.map(c => '<label class="check"><input type="checkbox" name="' + f.key + '.' + c.key + '"' + (v && v[c.key] ? ' checked' : '') + '><span><b>' + U.esc(c.label) + '</b><br><span class="muted small">' + U.esc(LH.scoring.partialNote(c.key, s.scoring.items)) + '</span></span></label>').join('') + '</div>';
    }
    return '';
  };
  APP.views.commishSection = (id) => {
    const s = APP.settings(), sec = S.SECTIONS.filter(x => x.id === id)[0];
    return APP.back('#commish', 'Commissioner Tools') + APP.title(sec.title, sec.help) +
      '<form data-form="settings" class="card form" data-sec="' + id + '">' + sec.fields.filter(f => !f.advanced || st.showAdvanced).map(f => '<div data-when="' + U.esc(f.when || '') + '"' + (S.visible(s, f) ? '' : ' class="hide"') + '>' + input(f, U.deepGet(s, f.key), s) + '</div>').join('') +
      (id === 'money' ? payEditor(s) : '') + '<button class="btn gold block" type="submit">Save</button></form>' +
      (id === 'money' && s.money.enabled ? '<div class="card list says" style="margin-top:12px">' + link('payments', 'Payments', 'Who has paid, and record a payment') + '</div>' : '');
  };
  const link = (go, title, sub) => '<a class="item two" href="' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '"><div><div class="tn">' + U.esc(title) + '</div><div class="t2">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';
  // ---- The league's payment options (kept on the Google side, away from what everyone loads), edited with the Money
  // settings: a name (like Venmo), where to send it (a link, phone number, email, or address), and a note
  const payRow = (o) => '<div class="po-ed" data-id="' + U.esc(o.id || '') + '"><div class="po-ed1"><input class="input" name="po_title" maxlength="30" placeholder="Name, like Venmo" value="' + U.esc(o.title || '') + '" aria-label="Name">' +
    '<button type="button" class="btn sm" data-act="payRowDel">Remove</button></div><input class="input" name="po_detail" maxlength="200" placeholder="Link, phone number, email, or address" value="' + U.esc(o.detail || '') + '" aria-label="Where to send it">' +
    '<input class="input" name="po_note" maxlength="200" placeholder="Note (optional)" value="' + U.esc(o.note || '') + '" aria-label="Note"></div>';
  // (what's typed here is kept as it's typed, rows added or removed included, until it's saved or the page is left, so
  // the page redrawing itself never loses any of it)
  const payRowsHtml = (rows) => (rows.length ? rows : [{}]).map(payRow).join('');
  const payEditor = (s) => {
    const pi = APP.payInfo(), rows = st.payDraft || (pi && pi.options);
    return '<div data-when="money.enabled=true&money.payOptions=true"' + (s.money.enabled && s.money.payOptions ? '' : ' class="hide"') + '><div class="field"><span>Ways to pay the league</span><small>A name (like Venmo), where to send it, and a note. Managers pick from these for how they want to be paid, too.</small>' +
      (rows ? '<div id="payEd" data-ready="1">' + payRowsHtml(rows) + '</div><div><button type="button" class="btn sm" data-act="payRowAdd">Add Another</button></div>' : APP.payWait()) + '</div></div>';
  };
  const payRows = () => [].map.call(document.querySelectorAll('#payEd .po-ed'), r => ({ id: r.getAttribute('data-id'), title: r.querySelector('[name=po_title]').value, detail: r.querySelector('[name=po_detail]').value, note: r.querySelector('[name=po_note]').value }));
  const payKeep = () => { st.payDraft = payRows(); st.payDraftAt = location.hash; };
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#payEd')) payKeep(); });
  window.addEventListener('hashchange', () => { if (st.payDraft && st.payDraftAt !== location.hash) st.payDraft = null; });
  APP.actions.payRowAdd = () => { const ed = document.getElementById('payEd'); if (!ed) return; if (ed.querySelectorAll('.po-ed').length >= LH.money.MAX_OPTIONS) return APP.toast('Up to ' + LH.money.MAX_OPTIONS + ' payment options.'); ed.insertAdjacentHTML('beforeend', payRow({})); payKeep(); const t = ed.querySelectorAll('.po-ed [name=po_title]'); if (t.length) t[t.length - 1].focus(); };
  APP.actions.payRowDel = (el) => { const row = el.closest('.po-ed'), ed = document.getElementById('payEd'); if (ed.querySelectorAll('.po-ed').length > 1) row.remove(); else row.querySelectorAll('input').forEach(i => { i.value = ''; }); payKeep(); };
  const readForm = (f, secId) => {
    const sec = S.SECTIONS.filter(x => x.id === secId)[0], s = APP.settings(), changes = {};
    sec.fields.forEach(fl => {
      const el = f.elements[fl.key];
      if (fl.type === 'toggle') changes[fl.key] = !!(el && el.checked);
      else if (fl.type === 'choice') { const c = f.querySelector('[name="' + fl.key + '"]:checked') || el; if (c) changes[fl.key] = c.value; }
      else if (fl.type === 'slots') { const o = {}; S.SLOTS.forEach(sl => { o[sl.key] = Number(f.elements[fl.key + '.' + sl.key].value) || 0; }); changes[fl.key] = o; }
      else if (fl.type === 'limits') { const o = {}; S.POSITIONS.forEach(p => { o[p] = Number(f.elements[fl.key + '.' + p].value) || 0; }); changes[fl.key] = o; }
      else if (fl.type === 'partial') { const o = {}; LH.scoring.PARTIAL.forEach(c => { const box = f.elements[fl.key + '.' + c.key]; o[c.key] = !!(box && box.checked); }); changes[fl.key] = o; }
      else if (fl.type === 'fees') changes[fl.key] = String(el.value).split(/[,\s]+/).filter(Boolean).map(Number);
      else if (fl.type === 'payouts') changes[fl.key] = { champion: String(f.elements[fl.key + '.champion'].value).split(/[,\s]+/).filter(Boolean).map(Number), points: String(f.elements[fl.key + '.points'].value).split(/[,\s]+/).filter(Boolean).map(Number) };
      else if (fl.type === 'datetime') changes[fl.key] = el.value ? new Date(el.value).getTime() : null;
      else if (fl.type === 'image' || fl.type === 'scoring') return;
      else if (el) changes[fl.key] = el.value;
    });
    return changes;
  };
  APP.forms.settings = (f) => {
    const btn = f.querySelector('button[type=submit]'), ed = f.querySelector('#payEd[data-ready]'), shown = ed && !ed.closest('.hide');
    if (btn.disabled) return;
    // the payment options go to their own private place first (so a problem with them is said before anything saves)
    const first = shown ? (btn.disabled = true, APP.api('payOptions', { options: payRows() }).then(r => { const pi = st.payInfo; if (pi) pi.options = r.options; st.payDraft = null; })
      .catch(e => { APP.toast(e.message); throw e; }).finally(() => { btn.disabled = false; })) : Promise.resolve();
    return first.then(() => APP.run(btn, 'settings', { changes: readForm(f, f.getAttribute('data-sec')) }, 'Saved.')).catch(() => {});
  };
  // Show or hide fields as choices change ("Hours to vote" only when votes are on), and again after the page redraws
  // with someone's unsaved choices put back
  const showWhen = (f) => {
    const changes = readForm(f, f.getAttribute('data-sec')), s = U.clone(APP.settings());
    Object.keys(changes).forEach(k => U.deepSet(s, k, changes[k]));
    f.querySelectorAll('[data-when]').forEach(div => { const w = div.getAttribute('data-when'); div.classList.toggle('hide', !!w && !S.visible(s, { when: w })); });
  };
  const whenFor = (e) => { const f = e.target.closest && e.target.closest('form[data-form="settings"]'); if (f) showWhen(f); };
  document.addEventListener('change', whenFor);
  document.addEventListener('lh-restored', whenFor);
  APP.actions.pickColor = (el) => { const inp = document.querySelector('input[name="' + el.getAttribute('data-k') + '"]'); if (inp) inp.value = el.getAttribute('data-c'); };
  APP.actions.leagueLogo = () => APP.logoPicker(APP.settings().brand.logo, APP.settings().league.name, (logo) => APP.run(null, 'settings', { changes: { 'brand.logo': logo } }, 'Logo saved. It shows in the app, on the browser tab, and on the home screen.'));
  APP.actions.scoringEdit = () => {
    const s = APP.settings(), items = s.scoring.items, groups = U.groupBy(Object.keys(LH.scoring.STATS).map(k => ({ id: k, label: LH.scoring.STATS[k][0], group: LH.scoring.STATS[k][1] })), 'group');
    APP.dialog('Points for Each Stat', '<p class="muted">Leave a stat at 0 to ignore it. Negative numbers take points away.</p><form id="scF">' + LH.scoring.GROUPS.filter(g => groups[g]).map(g => '<h3>' + g + '</h3>' + groups[g].map(x =>
      '<label style="display:flex;gap:10px;align-items:center;margin:6px 0"><span style="flex:1">' + U.esc(x.label) + '</span><input class="input" style="width:110px;min-height:42px" type="number" step="0.01" name="' + x.id + '" value="' + (items[x.id] || 0) + '"></label>').join('')).join('') +
      '<button class="btn gold block" type="submit">Save Scoring</button></form>', { noFocus: true });
    document.getElementById('scF').onsubmit = (e) => { e.preventDefault(); const o = {}; [].forEach.call(e.target.elements, el => { if (el.name && Number(el.value)) o[el.name] = Number(el.value); }); APP.closeDialog(); APP.run(null, 'settings', { changes: { 'scoring.items': o } }, 'Scoring saved. New scores use it from now on.'); };
  };

  // ---- Share the app: the full link (with the league's Google address in it), a short TinyURL, and how to install
  APP.views.c_share = () => {
    const s = APP.settings(), full = APP.homeUrl(), short = s.data.shortUrl || '';
    const box = (url, label) => '<div class="card form"><h3 style="margin:0 0 8px">' + label + '</h3><input class="input" readonly value="' + U.esc(url) + '" onclick="this.select()"><div class="btns"><button class="btn sm" data-act="cCopy" data-v="' + U.esc(url) + '">Copy</button></div></div>';
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Share the App') + '<p class="sub intro">' + (s.league.public !== false ? 'Anyone with the link can see scores, standings, and the league’s pages without signing in. Managers sign in to see their team and make moves, so send each manager their invite link from Managers.' : 'Everyone has to sign in to see the league (the public page is off in League Settings, League). Send each manager their invite link from Managers.') + '</p>' +
      box(full, 'Your League’s Link') + (short ? box(short, 'Short Link') : '') +
      '<form data-form="cShort" class="card form"><h3 style="margin:0 0 4px">' + (short ? 'Make a Different Short Link' : 'Make a Short Link') + '</h3><p class="muted small" style="margin:0 0 8px">Uses TinyURL, which is free and needs no account. Pick a name, or leave it blank for random letters.</p><label class="field"><span>tinyurl.com/</span><input class="input" name="alias" placeholder="ourleague" autocapitalize="none" maxlength="30"></label><button class="btn gold" type="submit">Make the Short Link</button></form>' +
      '<p><a class="link" href="#install">How to Put the App on a Phone</a></p>';
  };
  APP.actions.cCopy = (el) => { const v = el.getAttribute('data-v'); (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Press and hold the link to copy it.')); };
  APP.forms.cShort = (f) => APP.run(f.querySelector('button'), 'shortLink', { alias: f.alias.value }, false).then(r => { APP.toast('Short link made: ' + r.url); return APP.refresh(true); }).catch(() => {});

  // ---- Teams and divisions
  APP.views.c_teams = () => {
    const b = APP.state.boot, divs = b.divisions || [];
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Teams & Divisions', 'Tap a logo to change it') + '<form data-form="teams">' +
      '<div class="card list te-list' + (divs.length ? ' has-div' : '') + '"><div class="te te-h"><span>Logo</span><span>Name</span><span>Short</span>' + (divs.length ? '<span>Division</span>' : '') + '</div>' +
      b.teams.map(t => '<div class="te"><button type="button" class="te-logo" data-act="cTeamLogo" data-id="' + t.id + '" aria-label="Change the logo for ' + U.esc(t.name) + '">' + APP.logo(t.id, 'md') + '</button>' +
        '<input class="input" name="name_' + t.id + '" value="' + U.esc(t.name) + '" maxlength="40" aria-label="Team name">' +
        '<input class="input" name="abbrev_' + t.id + '" value="' + U.esc(t.abbrev) + '" maxlength="4" aria-label="Short name, up to 4 letters">' +
        (divs.length ? '<select class="input" name="div_' + t.id + '" aria-label="Division"><option value="">None</option>' + divs.map(d => '<option value="' + d.id + '"' + (t.division === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>').join('') + '</select>' : '') + '</div>').join('') + '</div>' +
      APP.section('Divisions') + '<div class="card form"><label class="field" style="margin:0"><span>Division names, separated by commas</span><input class="input" name="divs" value="' + U.esc(divs.map(d => d.name).join(', ')) + '"><small>Leave it blank for no divisions.</small></label></div>' +
      '<button class="btn gold block" type="submit" style="margin-top:12px">Save</button></form>';
  };
  APP.forms.teams = (f) => {
    const b = APP.state.boot, names = String(f.divs.value).split(',').map(x => x.trim()).filter(Boolean);
    // a division keeps its id (and its teams) by its name, whatever the capitals or spaces at the ends; the Google side
    // works out the rest (a renamed division keeps its place, a new one gets a new id)
    const norm = (x) => String(x || '').trim().toLowerCase();
    const divs = names.map(n => { const old = (b.divisions || []).filter(d => norm(d.name) === norm(n))[0]; return old ? { id: old.id, name: n } : { name: n }; });
    const teams = b.teams.map(t => ({ id: t.id, name: f['name_' + t.id].value, abbrev: f['abbrev_' + t.id].value, division: f['div_' + t.id] ? f['div_' + t.id].value : t.division }));
    APP.run(f.querySelector('button[type=submit]'), 'teams', { divisions: divs, teams }, 'Saved.');
  };
  APP.actions.cTeamLogo = (el) => { const id = el.getAttribute('data-id'); APP.logoPicker(APP.team(id).logo, APP.team(id).name, (logo) => APP.run(null, 'teams', { teams: [{ id, logo }] }, 'Logo saved.'), id); };

  // ---- Managers
  APP.views.c_managers = () => {
    if (!st.users) { APP.api('users').then(r => { st.users = r; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers') + '<div class="loading"><span class="spin"></span>Loading managers…</div>'; }
    const b = APP.state.boot, users = st.users.users;
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers', 'Send each manager an invite link, or make a login for them') + '<div class="card list cmg-list">' +
      b.teams.map(t => { const us = users.filter(u => u.teams.indexOf(t.id) > -1);
        return '<div class="cmg"><div class="cmg-t">' + APP.logo(t.id, 'sm') + '<b class="tn">' + U.esc(t.name) + '</b><span class="cmg-b"><button class="btn sm" data-act="cInvite" data-team="' + t.id + '">Invite Link</button><button class="btn sm" data-act="cAddUser" data-team="' + t.id + '">Make a Login</button></span></div>' +
          (us.length ? us.map(u => '<div class="cmg-u"><span class="tn">' + U.esc(u.name) + ' <span class="muted">(' + U.esc(u.username) + (u.role === 'commish' ? ', commissioner' : '') + ')</span></span><span class="cmg-b"><button class="btn sm" data-act="cTemp" data-id="' + u.id + '">Temporary Password</button>' + (u.role !== 'commish' ? '<button class="btn sm" data-act="cRemove" data-id="' + u.id + '">Remove</button>' : '') + '</span></div>').join('') : '<div class="cmg-u muted">No manager yet</div>') + '</div>'; }).join('') + '</div>';
  };
  APP.actions.cInvite = (el) => APP.api('invite', { team: el.getAttribute('data-team') }).then(r => {
    const home = APP.homeUrl(), link = home + (home.indexOf('?') > -1 ? '&' : '?') + 'join=' + r.code;
    APP.dialog('Invite Link', '<p>Send this to the manager of <b>' + U.esc(APP.team(el.getAttribute('data-team')).name) + '</b>. It works once, for 60 days.</p><input class="input" readonly value="' + U.esc(link) + '" onclick="this.select()"><div class="btns"><button class="btn gold" id="cpy">Copy the Link</button></div>');
    document.getElementById('cpy').onclick = () => { navigator.clipboard.writeText(link).then(() => APP.toast('Copied.')); };
  }).catch(e => APP.toast(e.message));
  APP.actions.cAddUser = (el) => {
    const team = el.getAttribute('data-team');
    APP.dialog('Make a Login', '<form id="auF"><p class="muted">For ' + U.esc(APP.team(team).name) + '. You’ll get a temporary password to give them, and they pick their own when they first sign in.</p><label class="field"><span>Their name</span><input class="input" name="name" required></label><label class="field"><span>Username</span><input class="input" name="username" required minlength="3" autocapitalize="none"></label><label class="field"><span>Email (optional)</span><input class="input" name="email" type="email"></label><button class="btn gold block" type="submit">Make the Login</button></form>');
    document.getElementById('auF').onsubmit = (e) => { e.preventDefault(); const d = APP.formData(e.target); d.team = team; APP.api('addUser', d).then(r => { st.users = null; APP.dialog('Login Made', '<p>Username: <b>' + U.esc(d.username) + '</b><br>Temporary password: <b style="font-size:1.3rem;user-select:all">' + U.esc(r.password) + '</b></p><p class="muted">Give these to ' + U.esc(d.name) + '. They’ll pick their own password when they sign in.</p>'); APP.render(); }).catch(er => APP.toast(er.message)); };
  };
  APP.actions.cTemp = (el) => APP.confirm('Give a Temporary Password?', 'Their current password stops working, and they’ll pick a new one when they sign in.', 'Yes').then(y => { if (y) APP.api('tempPassword', { uid: el.getAttribute('data-id') }).then(r => APP.dialog('Temporary Password', '<p>Give them this: <b style="font-size:1.4rem;user-select:all">' + U.esc(r.password) + '</b></p>')).catch(e => APP.toast(e.message)); });
  APP.actions.cRemove = (el) => APP.confirm('Remove This Manager?', 'They’ll be signed out and can’t sign in again. Their team stays.', 'Remove', true).then(y => { if (y) APP.api('userSet', { uid: el.getAttribute('data-id'), remove: true }).then(() => { st.users = null; APP.render(); }).catch(e => APP.toast(e.message)); });

  // ---- The commissioner's fixes. Every one shows in Activity (with the note, for everyone to see), skips waivers,
  // limits, and locks, and can reach back to any week that's been played.
  const fromEspn = () => APP.onEspn() || !!APP.settings().data.mirror;
  const toolHead = (title, sub) => APP.back('#commish', 'Commissioner Tools') + APP.title(title, sub);
  const noteBox = (ph) => '<label class="field"><span>Note for the league (optional)</span><textarea class="input" name="note" maxlength="300" placeholder="' + U.esc(ph || 'Why you made this change') + '"></textarea><small>Everyone sees it in Activity.</small></label>';
  const curTeam = () => { const b = APP.state.boot; return st.cteam && b.teams.some(t => t.id === st.cteam) ? st.cteam : b.teams[0].id; };
  const teamPick = (team) => '<label class="field"><span>Team</span><select class="input" data-change="cTeam">' + APP.state.boot.teams.map(t => '<option value="' + t.id + '"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>';
  APP.actions.cTeam = (el) => { st.cteam = el.value; APP.render(); };
  const fixed = (msg) => () => { APP.closeDialog(); APP.afterFix(); APP.toast(msg); APP.render(); };
  // the weeks that have been played (finished ones, and this one)
  const playedWeeks = () => {
    const b = APP.state.boot, s = APP.settings(), out = [], cur = b.week.current, last = LH.settings.lastWeek(s);
    for (let w = s.schedule.startWeek; w <= last; w++) if (cur != null ? w <= cur : (b.results || {})[w] || (b.finals || {})[w]) out.push(w);
    return b.preseason ? [] : out;
  };
  const weekPick = (weeks, w, act) => '<label class="field"><span>Week</span><select class="input" data-change="' + act + '">' + weeks.slice().reverse().map(x => '<option value="' + x + '"' + (x === w ? ' selected' : '') + '>Week ' + x + (x === APP.state.boot.week.current ? ' (This Week)' : '') + '</option>').join('') + '</select></label>';
  // a week's lineups and scores: this week's from what the app has, a finished week's asked for (null while it comes)
  const weekOf = (w) => {
    const b = APP.state.boot;
    if (w === b.week.current && (b.week.shown === w || !b.week.shown)) return { week: w, scores: b.scores || {}, live: true };
    return APP.weekData(w);
  };
  const loading = (what) => '<div class="loading"><span class="spin"></span>' + U.esc(what || 'Loading…') + '</div>';
  const pName = (p) => U.esc(p.n) + ' <span class="muted">(' + U.esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + ')</span>';

  // ---- Rosters & Transactions: add or drop for any team, change its transaction count, undo a move
  APP.views.c_moves = () => {
    const b = APP.state.boot, s = APP.settings(), team = curTeam(), espn = fromEspn();
    const order = S.SLOTS.map(x => x.key), roster = (b.rosters[team] || []).slice().sort((x, y) => order.indexOf(x.slot) - order.indexOf(y.slot));
    if (!st.txCounts && !st.txAsk) { st.txAsk = 1; APP.api('txCounts').then(r => { st.txCounts = r.counts; }).catch(e => APP.toast(e.message)).then(() => { st.txAsk = 0; APP.render(); }); }
    const moves = (st.teamMoves || {})[team];
    if (!espn && !moves && !(st.tmAsk || {})[team]) {
      (st.tmAsk = st.tmAsk || {})[team] = 1;
      APP.api('activity', { team, page: 1 }).then(r => { st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players || {}); (st.teamMoves = st.teamMoves || {})[team] = r.tx || []; })
        .catch(e => APP.toast(e.message)).then(() => { delete st.tmAsk[team]; APP.render(); });
    }
    const c = (st.txCounts || {})[team];
    const rows = roster.map(e => { const p = APP.player(e.id); return '<div class="row"><span class="slot">' + U.esc(APP.slot(e.slot)) + '</span><div class="grow"><div class="name">' + U.esc(p.n) + '</div><div class="sub">' + U.esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + '</div></div><button class="btn sm" data-act="cDrop" data-id="' + e.id + '">Drop</button></div>'; }).join('');
    const count = '<div class="card form"><p>' + (c ? '<b>' + (c.moves + c.trades) + '</b> this season: ' + U.plural(c.moves, 'pickup') + ' and ' + U.plural(c.trades, 'trade') + (s.money.enabled ? ', with ' + APP.money(c.fees) + ' in fees' : '') + '.' : 'Loading the count…') + '</p>' +
      '<p class="muted small">Changing the count leaves the moves in Activity as they are' + (s.money.enabled ? '. The fees follow the new count' : '') + '.</p><div class="btns"><button class="btn" data-act="cCount"' + (c ? '' : ' disabled') + '>Change the Count</button></div></div>';
    let undo;
    if (espn) undo = '<div class="card form"><p class="muted small" style="margin:0">Your league’s moves come from ESPN, so undo a move there. You can still change a team’s count here.</p></div>';
    else if (!moves) undo = loading('Loading the moves…');
    else {
      const list = moves.filter(t => APP.canUndo(t) || (t.undone && ['add', 'claim', 'drop', 'trade'].indexOf(t.type) > -1)).filter(t => t.type !== 'trade' || t.team === team).slice(0, 25);
      undo = list.length ? '<div class="card list acts">' + list.map(t => {
        const how = { add: 'Free Agent', claim: 'Waiver', drop: 'Drop', trade: 'Trade' }[t.type];
        const desc = [(t.adds || []).length ? 'Added ' + APP.and(t.adds.map(id => APP.player(id).n)) : '', (t.drops || []).length ? 'dropped ' + APP.and(t.drops.map(id => APP.player(id).n)) : ''].filter(Boolean).join(', ');
        return '<div class="item two cm-mv"><div><div class="tn">' + U.esc(desc.charAt(0).toUpperCase() + desc.slice(1) || 'Move') + '</div><div class="t2">' + U.esc(how + ', ' + U.when(t.at, { date: true }).replace(/,[^,]*$/, '')) + (t.type === 'trade' && t.other ? U.esc(', with ' + APP.team(t.other).name) : '') + '</div></div>' +
          (t.undone ? '<span class="act-tag off">Undone</span>' : '<button class="btn sm" data-act="cUndo" data-id="' + U.esc(t.id) + '">Undo</button>') + '</div>';
      }).join('') + '</div>' : '<div class="card empty"><p class="sub">No moves to undo yet.</p></div>';
    }
    return toolHead('Rosters & Transactions', 'Every change shows in Activity, with your note') + teamPick(team) +
      APP.section('Roster', 'Drop a player, or add one (from free agents or another team)') + '<div class="rows">' + (rows || '<div class="row"><div class="grow faint">Nobody on this team yet.</div></div>') + '</div>' +
      '<form data-form="cAdd" data-live class="card form"><label class="field"><span>Add a player (type a name, then pick)</span><input class="input" name="q" placeholder="Player name"></label><button class="btn" type="submit">Find</button></form>' +
      APP.section('Transactions', 'Pickups and trades this season') + count +
      APP.section('Undo a Move', espn ? '' : 'The players go back where they were') + undo;
  };
  APP.actions.cDrop = (el) => {
    const team = curTeam(), id = Number(el.getAttribute('data-id')), p = APP.player(id);
    APP.dialog('Drop ' + p.n + '?', '<form data-form="cMoveF" data-drop="' + id + '"><p>' + U.esc(p.n) + ' leaves ' + U.esc(APP.team(team).name) + ' and is a free agent right away.</p>' + noteBox('Why you’re dropping them') + '<button class="btn danger block" type="submit">Drop Them</button></form>', { noFocus: true });
  };
  APP.forms.cAdd = (f) => APP.api('players', { q: f.q.value, show: 'all', limit: 10 }).then(r => {
    const team = curTeam();
    st.extraPlayers = Object.assign(st.extraPlayers || {}, r.players.reduce((o, p) => { o[p.id] = { n: p.n, pos: p.pos, tm: p.tm }; return o; }, {}));
    APP.dialog('Add to ' + APP.team(team).name, r.players.length ? '<div class="rows">' + r.players.map(p => '<div class="row tap" data-act="cAddOne" data-id="' + p.id + '" role="button" tabindex="0"><div class="grow"><div class="name">' + U.esc(p.n) + '</div><div class="sub">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.status !== 'free' && p.status !== 'waivers' ? ', on ' + APP.team(p.status).name : '')) + '</div></div></div>').join('') + '</div>' : '<p class="sub">Nobody by that name.</p>');
  }).catch(e => APP.toast(e.message));
  APP.actions.cAddOne = (el) => {
    const team = curTeam(), id = Number(el.getAttribute('data-id')), p = APP.player(id);
    const money = APP.settings().money.enabled;
    APP.dialog('Add ' + p.n + '?', '<form data-form="cMoveF" data-add="' + id + '"><p>' + U.esc(p.n) + ' joins ' + U.esc(APP.team(team).name) + ' on the bench (from another team, if one has them). Drop someone after if the roster is too big.</p>' +
      '<label class="check"><input type="checkbox" name="count"><span><b>Count it toward ' + U.esc(APP.team(team).name) + '’s transactions</b><br><span class="muted small">Like a pickup they made themselves' + (money ? ', with its fee' : '') + '. Leave this off for a fix that shouldn’t count.</span></span></label>' +
      noteBox('Why you’re adding them') + '<button class="btn gold block" type="submit">Add Them</button></form>', { noFocus: true });
  };
  APP.forms.cMoveF = (f) => {
    const add = f.getAttribute('data-add'), drop = f.getAttribute('data-drop');
    return APP.run(f.querySelector('button[type=submit]'), 'commishMove', { team: curTeam(), adds: add ? [Number(add)] : [], drops: drop ? [Number(drop)] : [], note: f.note.value, count: !!(f.count && f.count.checked) }, false).then(fixed(add ? 'Added. It’s in Activity.' : 'Dropped. It’s in Activity.')).catch(() => {});
  };
  APP.actions.cUndo = (el) => {
    const list = (st.teamMoves || {})[curTeam()] || [], t = list.filter(x => x.id === el.getAttribute('data-id'))[0];
    if (!t) return;
    APP.state.actOpen = { t, list };
    APP.dialog(t.type === 'trade' ? 'Undo This Trade?' : 'Undo This Move?', APP.undoForm(t, list), { noFocus: true });
  };
  APP.actions.cCount = () => {
    const team = curTeam(), c = (st.txCounts || {})[team], s = APP.settings();
    if (!c) return;
    APP.dialog('Change ' + APP.team(team).name + '’s Transactions', '<form data-form="cCountF"><p>They have <b>' + (c.moves + c.trades) + '</b> this season (' + U.plural(c.moves, 'pickup') + ' and ' + U.plural(c.trades, 'trade') + ')' + (s.money.enabled ? ', with ' + APP.money(c.fees) + ' in fees' : '') + '.</p>' +
      '<label class="field"><span>New count</span><input class="input" name="count" type="number" inputmode="numeric" min="' + c.trades + '" step="1" value="' + (c.moves + c.trades) + '" required></label>' +
      '<p class="muted small">The moves stay in Activity as they are. ' + (s.money.enabled ? 'Fewer takes back the fees of their latest pickups; more adds fees like new pickups would.' : 'The count is what pickup limits go by.') + '</p>' +
      noteBox('Why the count changes') + '<button class="btn gold block" type="submit">Save the Count</button></form>');
  };
  APP.forms.cCountF = (f) => APP.run(f.querySelector('button[type=submit]'), 'txCount', { team: curTeam(), count: f.count.value === '' ? '' : Number(f.count.value), note: f.note.value }, false).then(fixed('Saved. It’s in Activity.')).catch(() => {});

  // ---- Lineups: any week's, this week's or a finished one's (that week's score changes with it)
  APP.views.c_lineups = () => {
    const s = APP.settings(), team = curTeam(), weeks = playedWeeks();
    const head = toolHead('Lineups', 'Change any week’s lineup. A finished week’s score changes with it, and it shows in Activity.');
    if (!weeks.length) return head + '<div class="card empty"><p class="sub">No weeks have been played yet.</p></div>';
    const w = st.clWeek && weeks.indexOf(st.clWeek) > -1 ? st.clWeek : weeks[weeks.length - 1], cur = w === APP.state.boot.week.current;
    const picks = '<div class="cm-picks">' + weekPick(weeks, w, 'clWeek') + teamPick(team) + '</div>';
    if (cur && fromEspn()) return head + picks + '<div class="card form"><p>This week’s lineups come from ESPN, so change this one there. Pick a finished week to change it here.</p></div>';
    if (LH.settings.bestBallWeek(s, w)) return head + picks + '<div class="card form"><p>Lineups set themselves in week ' + w + ': each team’s best possible lineup counts, so there’s nothing to change.</p></div>';
    const d = weekOf(w);
    if (!d) return head + picks + loading('Loading the week…');
    if (d.error) return head + picks + '<div class="err">' + U.esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    const sc = (d.scores || {})[team];
    if (!sc || sc.noPlayers) return head + picks + '<div class="card form"><p>Only the final scores were kept for week ' + w + '.</p><p><a class="link" href="#commish/scores">Change a team’s score instead</a></p></div>';
    const players = (sc.starters || []).filter(p => p && p.id).concat(sc.bench || []);
    Object.assign(APP.state.boot.players, d.players || {});
    const opts = (p) => S.SLOTS.filter(sl => sl.bench || (sl.ir && s.roster.slots.IR) || (s.roster.slots[sl.key] && LH.lineup.fits(p.pos, sl.key)))
      .map(sl => '<option value="' + sl.key + '"' + (sl.key === p.slot ? ' selected' : '') + '>' + U.esc(sl.bench ? 'Bench' : APP.slot(sl.key)) + '</option>').join('');
    const rows = players.map(p => '<div class="row"><div class="grow"><div class="name">' + pName(p) + '</div><div class="sub">' + (p.started || !cur ? APP.pts(p.a) + ' points' : 'Hasn’t played yet') + '</div></div>' +
      '<select class="input cm-slot" name="slot_' + p.id + '" data-pts="' + U.num(p.a) + '" aria-label="Spot for ' + U.esc(p.n) + '">' + opts(p) + '</select></div>').join('');
    const manual = sc.manual ? '<p class="notice">You set this team’s week ' + w + ' score (' + APP.pts(sc.actual) + '), so a new lineup won’t change it until you go back to the players’ points in Scores & Stats.</p>' : '';
    return head + picks + manual + '<form data-form="cLineup" data-team="' + team + '" data-week="' + w + '"><div class="rows">' + rows + '</div>' +
      '<p class="cm-total">Score: <b id="clTotal">' + APP.pts(sc.actual) + '</b>' + (cur ? ' <span class="muted small">(so far)</span>' : '') + '</p>' +
      noteBox('Why the lineup changes') + '<button class="btn gold block" type="submit">Save the Lineup</button></form>';
  };
  APP.actions.clWeek = (el) => { st.clWeek = Number(el.value); APP.render(); };
  // the score as the spots are changed (the starters' points)
  const lineupTotal = (f) => {
    const out = document.getElementById('clTotal'); if (!f || !out) return;
    let sum = 0; f.querySelectorAll('select.cm-slot').forEach(x => { if (LH.lineup.isStarter(x.value)) sum += Number(x.getAttribute('data-pts')) || 0; });
    out.textContent = APP.pts(Math.round(sum * 100) / 100);
  };
  const lineupForm = (e) => { const f = e.target && e.target.closest && e.target.closest('form[data-form="cLineup"]'); if (f) lineupTotal(f); };
  document.addEventListener('change', lineupForm);
  document.addEventListener('lh-restored', () => lineupTotal(document.querySelector('form[data-form="cLineup"]')));
  APP.forms.cLineup = (f) => {
    const w = Number(f.getAttribute('data-week')), team = f.getAttribute('data-team'), cur = w === APP.state.boot.week.current;
    const roster = [].map.call(f.querySelectorAll('select.cm-slot'), x => ({ id: Number(x.name.slice(5)), slot: x.value }));
    return APP.run(f.querySelector('button[type=submit]'), 'commishLineup', Object.assign({ team, roster, note: f.note.value }, cur ? {} : { week: w }), false)
      .then(() => { APP.afterFix(); APP.toast('Lineup saved. It’s in Activity.'); f.reset(); APP.render(); }).catch(() => {});
  };

  // ---- Scores & Stats: a team's score for a week, a player's stats (or points), or a week scored again
  APP.views.c_scores = () => {
    const b = APP.state.boot, s = APP.settings(), weeks = playedWeeks();
    const head = toolHead('Scores & Stats', 'Change a team’s score or a player’s stats for any week played. Standings, Total Points, and money follow, and it shows in Activity.');
    if (!weeks.length) return head + '<div class="card empty"><p class="sub">No weeks have been played yet.</p></div>';
    const w = st.csWeek && weeks.indexOf(st.csWeek) > -1 ? st.csWeek : weeks[weeks.length - 1], d = weekOf(w);
    const picks = '<div class="cm-picks">' + weekPick(weeks, w, 'csWeek') + '</div>';
    if (!d) return head + picks + loading('Loading the week…');
    if (d.error) return head + picks + '<div class="err">' + U.esc(d.error) + '</div><button class="btn" data-act="weekRetry">Try Again</button>';
    Object.assign(APP.state.boot.players, d.players || {});
    const scores = d.scores || {}, onlyFinals = b.teams.some(t => (scores[t.id] || {}).noPlayers);
    const teamRows = b.teams.slice().sort((x, y) => U.num((scores[y.id] || {}).actual) - U.num((scores[x.id] || {}).actual)).map(t => {
      const sc = scores[t.id] || {};
      return '<div class="item two"><div class="tw">' + APP.logo(t.id, 'sm') + '<div><div class="tn">' + U.esc(t.name) + '</div><div class="t2">' + (sc.manual ? 'Set by you' : sc.noPlayers ? 'Final score' : 'Players’ points') + '</div></div></div>' +
        '<div class="cm-sc"><b>' + APP.pts(sc.actual) + '</b><button class="btn sm" data-act="csTeam" data-team="' + t.id + '">Change</button></div></div>';
    }).join('');
    const final = !!(b.finals || {})[w] || (b.week.current != null && w < b.week.current);
    const find = onlyFinals ? '<div class="card form"><p class="muted small" style="margin:0">Only the final scores were kept for week ' + w + ', so there are no player stats to change.</p></div>' :
      '<div class="card form"><label class="field" style="margin:0"><span>Find a player in a week ' + w + ' lineup</span><input class="input" id="csQ" placeholder="Player name" autocomplete="off" value="' + U.esc(st.csQ || '') + '"></label><div id="csList">' + playerHits(d, st.csQ) + '</div></div>';
    const again = final && !onlyFinals ? APP.section('Score the Week Again', 'From the latest stats, for example after ESPN corrects one') + '<div class="card form"><p class="muted small">Teams whose scores change show in Activity. Scores and stats you set stay as you set them.</p><div class="btns"><button class="btn" data-act="csRescore" data-week="' + w + '">Score Week ' + w + ' Again</button></div></div>' : '';
    return head + picks + APP.section('Team Scores', 'Week ' + w + (final ? ', final' : ', so far')) + '<div class="card list cm-scores">' + teamRows + '</div>' +
      APP.section('Player Stats', 'Change a player’s stats, or set their points') + find + again;
  };
  APP.actions.csWeek = (el) => { st.csWeek = Number(el.value); st.csQ = ''; APP.render(); };
  // everyone in that week's lineups whose name has what's typed (2 letters or more), best scores first
  const weekPlayers = (d) => {
    const out = [];
    Object.keys(d.scores || {}).forEach(team => { const sc = d.scores[team]; (sc.starters || []).filter(p => p && p.id).forEach(p => out.push(Object.assign({}, p, { team, bench: false }))); (sc.bench || []).forEach(p => out.push(Object.assign({}, p, { team, bench: true }))); });
    return out;
  };
  const playerHits = (d, q) => {
    q = String(q || '').trim().toLowerCase();
    if (q.length < 2) return '<p class="muted small" style="margin:8px 0 0">Type at least 2 letters of their name.</p>';
    const hits = weekPlayers(d).filter(p => String(p.n || '').toLowerCase().indexOf(q) > -1).sort((x, y) => U.num(y.a) - U.num(x.a)).slice(0, 12);
    if (!hits.length) return '<p class="muted small" style="margin:8px 0 0">Nobody by that name in a lineup that week.</p>';
    return '<div class="rows" style="margin-top:8px">' + hits.map(p => '<div class="row tap" data-act="csPlayer" data-id="' + p.id + '" data-team="' + U.esc(p.team) + '" role="button" tabindex="0"><div class="grow"><div class="name">' + pName(p) + '</div><div class="sub">' + U.esc(APP.team(p.team).name + (p.bench ? ', Bench' : '')) + (p.fx ? ', changed by you' : '') + '</div></div><b>' + APP.pts(p.a) + '</b></div>').join('') + '</div>';
  };
  document.addEventListener('input', (e) => {
    if (e.target && e.target.id === 'csQ') { st.csQ = e.target.value; const d = weekOf(shownWeek()); const el = document.getElementById('csList'); if (el && d && !d.error) el.innerHTML = playerHits(d, st.csQ); }
    const f = e.target && e.target.closest && e.target.closest('form[data-form="csStatsF"]'); if (f) statsTotal(f);
  });
  // (the week whose players the search looks through: the one on screen)
  const shownWeek = () => { const weeks = playedWeeks(); return st.csWeek && weeks.indexOf(st.csWeek) > -1 ? st.csWeek : weeks[weeks.length - 1]; };
  APP.actions.csTeam = (el) => {
    const w = shownWeek(), d = weekOf(w), team = el.getAttribute('data-team'), sc = ((d || {}).scores || {})[team];
    if (!sc) return;
    const players = U.round(U.sum((sc.starters || []).filter(p => p && p.id), p => U.num(p.a)), 2);
    const now = sc.manual ? 'Now ' + APP.pts(sc.actual) + ', set by you (its players’ points add up to ' + APP.pts(players) + ').' : sc.noPlayers ? 'Now ' + APP.pts(sc.actual) + '. Only the final scores were kept for this week.' : 'Now ' + APP.pts(sc.actual) + ', from its players’ points.';
    APP.dialog('Change ' + APP.team(team).name + '’s Week ' + w + ' Score', '<form data-form="csScoreF" data-team="' + U.esc(team) + '" data-week="' + w + '"><p>' + U.esc(now) + '</p>' +
      '<label class="field"><span>New score</span><input class="input" name="score" type="number" inputmode="decimal" step="0.01" value="' + U.num(sc.actual) + '" required></label>' +
      '<p class="muted small">It stays this way, even if the players’ stats change later' + (sc.noPlayers ? '' : ', until you go back to the players’ points') + '. Matchups, standings, and money follow it.</p>' +
      noteBox('Why the score changes') + '<button class="btn gold block" type="submit">Save the Score</button>' +
      (sc.manual ? '<button type="button" class="btn block" style="margin-top:8px" data-act="csScoreBack" data-team="' + U.esc(team) + '" data-week="' + w + '">Go Back to the Players’ Points</button>' : '') + '</form>');
  };
  APP.forms.csScoreF = (f) => APP.run(f.querySelector('button[type=submit]'), 'fixScore', { team: f.getAttribute('data-team'), week: Number(f.getAttribute('data-week')), score: f.score.value === '' ? '' : Number(f.score.value), note: f.note.value }, false).then(fixed('Score saved. It’s in Activity.')).catch(() => {});
  APP.actions.csScoreBack = (el) => { const f = el.closest('form'); APP.run(el, 'fixScore', { team: el.getAttribute('data-team'), week: Number(el.getAttribute('data-week')), clear: true, note: f && f.note ? f.note.value : '' }, false).then(fixed('Back to the players’ points. It’s in Activity.')).catch(() => {}); };
  // A player's stats for the week: each stat that scored (and any other the league scores, added from the list), the
  // points as they're changed, or the points set outright
  const statRow = (k, v, s) => '<label class="cm-stat"><span>' + U.esc(LH.scoring.label(k)) + '<small>' + U.esc(String(Math.round(U.num(s.scoring.items[k]) * 100) / 100) + ' each') + '</small></span><input class="input" name="s_' + k + '" type="number" inputmode="decimal" step="any" value="' + U.num(v) + '"></label>';
  APP.actions.csPlayer = (el) => {
    const s = APP.settings(), w = shownWeek(), d = weekOf(w), id = Number(el.getAttribute('data-id')), team = el.getAttribute('data-team');
    const p = d && weekPlayers(d).filter(x => Number(x.id) === id && x.team === team)[0];
    if (!p) return;
    const sa = p.sa || {}, listed = (LH.scoring.breakdown(sa, s.scoring) || []).map(r => String(r[0])), others = Object.keys(s.scoring.items).filter(k => s.scoring.items[k] && listed.indexOf(k) < 0);
    st.csStats = { p, team, w, sa };
    APP.dialog(p.n + ', Week ' + w, '<form data-form="csStatsF" data-id="' + id + '" data-week="' + w + '"><p class="sub" style="margin-top:0">' + U.esc(APP.team(team).name + (p.bench ? ', Bench' : ', ' + APP.slot(p.slot))) + '</p>' +
      '<p>Points: <b id="csPts">' + APP.pts(p.a) + '</b>' + (p.fx ? ' <span class="muted small">(changed by you)</span>' : '') + '</p>' +
      '<div id="csRows">' + (listed.length ? listed.map(k => statRow(k, sa[k], s)).join('') : '<p class="muted small" id="csNone">No stats that score yet.</p>') + '</div>' +
      (others.length ? '<label class="field"><span>Add a stat</span><select class="input" data-change="csAddStat"><option value="">Choose one</option>' + others.map(k => '<option value="' + k + '">' + U.esc(LH.scoring.label(k)) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>Or set the points</span><input class="input" name="pts" type="number" inputmode="decimal" step="0.01" value="' + (p.fx === 'pts' ? U.num(p.a) : '') + '" placeholder="Leave blank to go by the stats"></label>' +
      noteBox('Why the stats change') + '<button class="btn gold block" type="submit">Save</button>' +
      (p.fx ? '<button type="button" class="btn block" style="margin-top:8px" data-act="csStatsBack" data-id="' + id + '" data-week="' + w + '">Go Back to ESPN’s Stats</button>' : '') + '</form>', { noFocus: true });
  };
  APP.actions.csAddStat = (el) => {
    const k = el.value, rows = document.getElementById('csRows'); if (!k || !rows) return;
    const none = document.getElementById('csNone'); if (none) none.remove();
    if (!rows.querySelector('[name="s_' + k + '"]')) rows.insertAdjacentHTML('beforeend', statRow(k, 0, APP.settings()));
    el.querySelector('option[value="' + k + '"]').remove(); el.value = '';
    const inp = rows.querySelector('[name="s_' + k + '"]'); if (inp) inp.focus();
  };
  // the stat line as it will be saved: the player's whole line, with the stats changed here
  const statsOf = (f) => { const x = Object.assign({}, (st.csStats || {}).sa || {}); [].forEach.call(f.querySelectorAll('input[name^="s_"]'), i => { const k = i.name.slice(2), v = Number(i.value); if (isFinite(v) && v) x[k] = v; else delete x[k]; }); return x; };
  const statsTotal = (f) => {
    const out = document.getElementById('csPts'); if (!out) return;
    const set = f.pts && f.pts.value !== '' ? Number(f.pts.value) : null;
    out.textContent = APP.pts(set != null && isFinite(set) ? set : LH.scoring.points(statsOf(f), APP.settings().scoring));
  };
  APP.forms.csStatsF = (f) => APP.run(f.querySelector('button[type=submit]'), 'fixStats', { week: Number(f.getAttribute('data-week')), player: Number(f.getAttribute('data-id')), stats: statsOf(f), pts: f.pts.value === '' ? '' : Number(f.pts.value), note: f.note.value }, false)
    .then(fixed('Saved. Their teams’ scores follow, and it’s in Activity.')).catch(() => {});
  APP.actions.csStatsBack = (el) => { const f = el.closest('form'); APP.run(el, 'fixStats', { week: Number(el.getAttribute('data-week')), player: Number(el.getAttribute('data-id')), clear: true, note: f && f.note ? f.note.value : '' }, false).then(fixed('Back to ESPN’s stats. It’s in Activity.')).catch(() => {}); };
  APP.actions.csRescore = (el) => APP.run(el, 'rescore', { week: Number(el.getAttribute('data-week')) }, false).then(r => { APP.afterFix(); APP.toast(r.changed ? (r.changed === 1 ? '1 team’s score changed' : r.changed + ' teams’ scores changed') + '. It’s in Activity.' : 'No scores changed.'); APP.render(); }).catch(() => {});

  // ---- Waivers & Trades: claims now, the waiver order, bidding budgets, and trades waiting
  APP.views.c_process = () => {
    const b = APP.state.boot, s = APP.settings(), espn = fromEspn();
    // (the order as it's being changed here, until it's saved or the league's own order changes)
    const sig = (b.order || []).join();
    if (!st.cOrder || st.cOrderSig !== sig || st.cOrder.length !== b.teams.length) { st.cOrder = (b.order && b.order.length === b.teams.length ? b.order : b.teams.map(t => t.id)).slice(); st.cOrderSig = sig; }
    const head = toolHead('Waivers & Trades');
    if (espn) return head + '<div class="card form"><p>Your league’s waivers and trades happen on ESPN, so change them there.</p></div>';
    const run = '<div class="card form"><p>Waivers run by themselves every day at ' + ((s.waivers.hour % 12) || 12) + (s.waivers.hour < 12 ? ' AM' : ' PM') + ' Eastern. You can run them now.</p><button class="btn gold" data-act="cWaivers">Process Waiver Claims Now</button></div>';
    const order = '<form data-form="cOrder" class="card form"><div class="rows cm-order">' + st.cOrder.map((id, i) => '<div class="row"><span class="slot">' + (i + 1) + '</span><div class="grow"><div class="name">' + U.esc(APP.team(id).name) + '</div></div>' +
      '<button type="button" class="btn sm" data-act="cOrdMove" data-i="' + i + '" data-d="-1"' + (i ? '' : ' disabled') + ' aria-label="Move up">Up</button><button type="button" class="btn sm" data-act="cOrdMove" data-i="' + i + '" data-d="1"' + (i < st.cOrder.length - 1 ? '' : ' disabled') + ' aria-label="Move down">Down</button></div>').join('') + '</div>' +
      noteBox('Why the order changes') + '<button class="btn gold block" type="submit"' + (st.cOrder.join() === (b.order || []).join() ? ' disabled' : '') + '>Save the Order</button></form>';
    const faab = s.waivers.type === 'faab' && b.faab ? APP.section('Waiver Budgets', 'What each team has left to bid') + '<form data-form="cFaab" class="card form">' + b.teams.map(t => '<label class="field cm-faab"><span>' + U.esc(t.name) + '</span><input class="input" name="f_' + t.id + '" type="number" inputmode="decimal" min="0" step="1" value="' + U.num(b.faab[t.id]) + '"></label>').join('') +
      noteBox('Why the budgets change') + '<button class="btn gold block" type="submit">Save the Budgets</button></form>' : '';
    return head + run + APP.section('Waiver Order', 'First in line first') + order + faab + '<p>Trades waiting for you are on the <a href="#trades">Trades</a> page.</p>';
  };
  APP.actions.cWaivers = (el) => APP.run(el, 'waiversNow', {}, false).then(r => APP.toast(r.results ? U.plural(r.results, 'claim') + ' processed.' : 'No claims were due.')).catch(() => {});
  APP.actions.cOrdMove = (el) => { const i = Number(el.getAttribute('data-i')), j = i + Number(el.getAttribute('data-d')), o = st.cOrder; if (j < 0 || j >= o.length) return; const x = o[i]; o[i] = o[j]; o[j] = x; APP.render(); };
  APP.forms.cOrder = (f) => APP.run(f.querySelector('button[type=submit]'), 'waiverOrder', { order: st.cOrder, note: f.note.value }, false).then(() => { st.cOrder = null; fixed('Waiver order saved. It’s in Activity.')(); }).catch(() => {});
  APP.forms.cFaab = (f) => {
    const b = APP.state.boot, budgets = {};
    b.teams.forEach(t => { const v = f['f_' + t.id].value; if (v !== '' && Number(v) !== U.num(b.faab[t.id])) budgets[t.id] = Number(v); });
    if (!Object.keys(budgets).length) return APP.toast('Nothing changed.');
    return APP.run(f.querySelector('button[type=submit]'), 'faab', { budgets, note: f.note.value }, false).then(fixed('Budgets saved. It’s in Activity.')).catch(() => {});
  };

  // ---- Schedule
  APP.views.c_games = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Schedule') + '<div class="card form"><p>Make a new regular season schedule from the settings in Schedule & Playoffs. This replaces the current one.</p><button class="btn" data-act="cSched">Make a New Schedule</button></div>' +
    '<p class="sub">To change a score, go to <a class="link" href="#commish/scores">Scores & Stats</a>.</p>';
  APP.actions.cSched = (el) => APP.confirm('Make a New Schedule?', 'This replaces the whole regular season schedule.', 'Make It', true).then(y => { if (y) APP.run(el, 'schedule', { make: true }, 'New schedule made.'); });

  // ---- Payments: who has paid, and recording one. The form starts at what the team owes (or is owed, paid out to
  // them), with how it was paid when the league has payment options (a payout starts at the way they want to be paid)
  const payFor = (team) => {
    const m = APP.state.boot.money, r = m && m.teams.filter(x => x.team === team)[0], bal = r ? r.balance : 0, pi = st.payInfo, pref = pi && (pi.prefs || {})[team];
    return { dir: bal > 0 ? 'out' : 'in', amount: bal ? Math.abs(bal) : '', owe: bal < 0 ? 'Owes ' + APP.money(-bal) : bal > 0 ? 'Is owed ' + APP.money(bal) : 'All square', pref: pref ? pref.title : '' };
  };
  const shortDay = (ms) => { const p = U.et(ms); return ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1] + ' ' + p.d; };
  APP.views.c_payments = () => {
    const b = APP.state.boot, m = b.money, s = APP.settings();
    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Payments', 'Who has paid, and record a payment');
    const links = '<div class="card list says" style="margin-top:12px">' + link('money', 'Money Settings', 'Fees, prizes, and payment options') + link('#money', 'Money Page', 'What everyone owes and has won') + '</div>';
    if (!m) return head + '<div class="card empty"><p class="sub">Turn on Track money in Money Settings first.</p></div>' + links;
    const pi = APP.payInfo(), opts = s.money.payOptions && pi ? pi.options : [];
    const team = st.payTeam && m.teams.some(r => r.team === st.payTeam) ? st.payTeam : (m.teams.filter(r => r.balance < 0)[0] || m.teams[0] || {}).team, d = payFor(team);
    const method = d.dir === 'out' ? d.pref : (opts.length === 1 ? opts[0].title : '');
    const form = '<form data-form="cPay" id="payF" class="card form"><h3 class="ftitle">Record a Payment</h3>' +
      '<label class="field"><span>Team</span><select class="input" name="team">' + b.teams.map(t => '<option value="' + t.id + '"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>' +
      '<div class="field"><span>Which way</span>' + [['in', 'They paid the league'], ['out', 'The league paid them']].map(x => '<label class="choice"><input type="radio" name="dir" value="' + x[0] + '"' + (d.dir === x[0] ? ' checked' : '') + '>' + x[1] + '</label>').join('') + '</div>' +
      '<label class="field"><span>Amount</span><input class="input" name="amount" type="number" inputmode="decimal" step="0.01" min="0" required value="' + d.amount + '"><small id="payOwe">' + U.esc(d.owe) + '</small></label>' +
      (opts.length ? '<label class="field"><span>How it was paid</span><select class="input" name="method"><option value="">Choose one</option>' + opts.map(o => o.title).concat(['Other']).map(t => '<option' + (t === method ? ' selected' : '') + '>' + U.esc(t) + '</option>').join('') + '</select></label>' : '') +
      '<label class="field"><span>Note (optional)</span><input class="input" name="note" maxlength="100"></label><button class="btn gold block" type="submit">Record It</button></form>';
    // who has paid: each team's dues, what's come in (and gone out), and where it stands; tap one to record for it
    const paid = {}; ((pi && pi.payments) || []).forEach(p => { const x = paid[p.team] = paid[p.team] || { in: 0, out: 0 }; if (p.amount > 0) x.in += p.amount; else x.out -= p.amount; });
    const who = APP.section('Who Has Paid', 'Tap a team to record a payment for it') + '<div class="card list">' + m.teams.map(r => {
      const t = APP.team(r.team), cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', x = paid[r.team];
      const line = 'Dues ' + APP.money(r.owes) + ', paid ' + APP.money(x ? x.in : Math.max(0, r.paid)) + (x && x.out ? ', paid out ' + APP.money(x.out) : '');
      return '<button type="button" class="item two pay-who" data-act="payPick" data-team="' + U.esc(r.team) + '"><div class="tw">' + APP.logo(r.team, 'sm') + '<div><div class="tn">' + U.esc(t.name) + '</div><div class="t2">' + U.esc(line) + '</div></div></div>' +
        '<div class="bal ' + cls + '"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div></button>';
    }).join('') + '</div>';
    // every payment recorded this season, newest first (a mistake can be removed)
    const list = ((pi && pi.payments) || []).slice().sort((x, y) => y.at - x.at);
    const hist = !pi ? APP.payWait('Loading payments…') : list.length ? APP.section('Payments So Far') + '<div class="card list">' + list.map(p =>
      '<div class="item two pay-h"><div><div class="tn">' + U.esc(APP.team(p.team).name) + '</div><div class="t2">' + U.esc(APP.joinLine([shortDay(p.at), p.method, p.note])) + '</div></div>' +
      '<div class="pay-amt"><b class="' + (p.amount < 0 ? 'neg' : '') + '">' + (p.amount < 0 ? 'Paid out ' + APP.money(-p.amount) : APP.money(p.amount)) + '</b><button type="button" class="btn sm" data-act="payDel" data-team="' + U.esc(p.team) + '" data-at="' + p.at + '">Remove</button></div></div>').join('') + '</div>' : '';
    // what whole-dollar prizes kept back (only here: managers just see whole dollars)
    const left = m.leftover ? '<p class="sub" style="margin-top:12px">Left over from rounding prizes to whole dollars: <b>' + APP.money(m.leftover) + '</b> (' + (m.rounding === 'carry' ? 'goes into next season’s pot' : 'stays with you') + ').' + (m.carryIn ? ' Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.' : '') + '</p>' : m.carryIn ? '<p class="sub" style="margin-top:12px">Carried in from last season: <b>' + APP.money(m.carryIn) + '</b>.</p>' : '';
    return head + form + who + left + hist + links;
  };
  const fillPay = (f, all) => {
    const d = payFor(f.team.value), dir = all ? d.dir : (f.querySelector('[name=dir]:checked') || {}).value;
    if (all) { f.querySelector('[name=dir][value="' + d.dir + '"]').checked = true; f.amount.value = d.amount; }
    const owe = document.getElementById('payOwe'); if (owe) owe.textContent = d.owe;
    if (f.method) { const opts = [].map.call(f.method.options, o => o.value); f.method.value = dir === 'out' && opts.indexOf(d.pref) > -1 ? d.pref : (opts.length === 3 && dir === 'in' ? opts[1] : ''); }
  };
  document.addEventListener('change', (e) => { const f = e.target.closest && e.target.closest('#payF'); if (!f) return; if (e.target.name === 'team') { st.payTeam = e.target.value; fillPay(f, true); } if (e.target.name === 'dir') fillPay(f, false); });
  APP.actions.payPick = (el) => { const f = document.getElementById('payF'); if (!f) return; f.team.value = el.getAttribute('data-team'); st.payTeam = f.team.value; fillPay(f, true); f.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  APP.forms.cPay = (f) => {
    const d = APP.formData(f), amt = Math.abs(Number(d.amount) || 0);
    if (!amt) return APP.toast('Type the amount.');
    st.payTeam = d.team;
    return APP.run(f.querySelector('button[type=submit]'), 'payment', { team: d.team, amount: d.dir === 'out' ? -amt : amt, method: d.method || '', note: d.note || '' }, 'Recorded.')
      .then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});
  };
  APP.actions.payDel = (el) => APP.confirm('Remove This Payment?', 'It comes off ' + APP.team(el.getAttribute('data-team')).name + '’s balance.', 'Remove', true).then(yes => {
    if (yes) APP.run(null, 'paymentRemove', { team: el.getAttribute('data-team'), at: Number(el.getAttribute('data-at')) }, 'Removed.').then(r => { if (st.payInfo) st.payInfo.payments = r.payments; APP.render(); }).catch(() => {});
  });
  APP.views.c_announce = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Message Everyone') + '<form data-form="cAnn" class="card form"><label class="field"><span>Message</span><textarea class="input" name="text" required maxlength="1000"></textarea><small>Goes by email or phone notification, whichever each person turned on.</small></label><button class="btn gold block" type="submit">Send</button></form>';
  APP.forms.cAnn = (f) => APP.run(f.querySelector('button'), 'announce', { text: f.text.value }, 'Sent.').then(() => f.reset()).catch(() => {});

  // ---- ESPN: import a league, and the trial-run mirror
  APP.views.c_espn = () => {
    const s = APP.settings();
    if (!st.mlog) { APP.api('mirror', {}).then(r => { st.mlog = r.log; APP.render(); }).catch(() => { st.mlog = []; }); }
    return APP.back('#commish', 'Commissioner Tools') + APP.title('ESPN') + '<p class="sub intro">Bring in a league from ESPN: its settings, exact scoring, teams, schedule, rosters, results so far, the draft and keepers, and its past seasons for League History.</p>' +
      '<form data-form="cEspn" class="card form"><label class="field"><span>ESPN league number</span><input class="input" name="leagueId" inputmode="numeric" value="' + U.esc(s.data.espnLeagueId) + '"><small>In your ESPN league’s web address, the number after <b>leagueId=</b>.</small></label>' +
      '<details><summary style="cursor:pointer;font-weight:750;margin:6px 0 12px">For a Private League: Your ESPN Cookies</summary><p class="muted small">On a computer, sign in to ESPN Fantasy in Chrome. Open the developer tools (View, then Developer, then Developer Tools), then click Application, Cookies, and fantasy.espn.com. Copy <b>espn_s2</b> and <b>SWID</b>, including the curly brackets. They’re kept private in the league’s Google account and never shown on the site.</p>' +
      '<label class="field"><span>espn_s2</span><input class="input" name="s2" autocomplete="off"></label><label class="field"><span>SWID</span><input class="input" name="swid" autocomplete="off"></label></details>' +
      '<button class="btn" type="submit">Save</button></form>' +
      '<div class="card form"><p>Importing replaces this app’s settings, teams, schedule, and rosters with the ESPN league’s, and adds its past seasons to League History.</p><button class="btn gold" data-act="cImport">Import from ESPN</button></div>' +
      (APP.onEspn() ? APP.section('Copying ESPN') + '<div class="card form"><p>Your league plays on ESPN, so this app copies it by itself: every 10 minutes from 3 hours before each kickoff until the game ends, and every hour otherwise.</p><button class="btn" data-act="cMirrorNow">Copy Now</button></div>' :
      !((window.LH_CONFIG || {}).product || {}).espnTrial ? '' : APP.section('Trial Run') + '<div class="card form"><label class="check"><input type="checkbox" data-change="cMirror"' + (s.data.mirror ? ' checked' : '') + '><span><b>Copy the ESPN league as it happens</b><br><span class="muted small">Every 10 minutes from 3 hours before each kickoff until the game ends, and hourly otherwise. Roster moves and lineups are copied in, anything this app would have done differently is noted, and final scores are compared with ESPN’s.</span></span></label><button class="btn" data-act="cMirrorNow">Copy Now</button></div>') +
      (st.mlog && st.mlog.length ? '<div class="rows">' + st.mlog.slice(0, 80).map(l => '<div class="row"><div class="grow"><div class="name' + (/diff|blocked|differs/.test(l.kind) ? ' down' : '') + '">' + U.esc(APP.team(l.team).name) + '</div><div class="sub" style="white-space:normal">' + U.esc(l.text) + '</div></div><span class="muted small">' + U.esc(U.when(l.at)) + '</span></div>').join('') + '</div>' : '');
  };
  APP.forms.cEspn = (f) => { const d = APP.formData(f); const body = { leagueId: d.leagueId }; if (d.s2) body.s2 = d.s2; if (d.swid) body.swid = d.swid; APP.run(f.querySelector('button'), 'espn', body, 'Saved.'); };
  APP.actions.cImport = (el) => APP.confirm('Import from ESPN?', 'This replaces the settings, teams, schedule, and rosters here with the ESPN league’s, and adds its past seasons to League History.', 'Import').then(y => { if (y) APP.run(el, 'espnImport', {}, false).then(r => APP.toast('Imported ' + APP.and(r.done) + '.')).catch(() => {}); });
  APP.actions.cMirror = (el) => APP.run(null, 'mirror', { on: el.checked }, el.checked ? 'The trial run is on.' : 'The trial run is off.');
  APP.actions.cMirrorNow = (el) => APP.run(el, 'mirror', { run: true }, false).then(r => { st.mlog = r.log; APP.render(); }).catch(() => {});

  APP.views.c_season = () => {
    const b = APP.state.boot, s = APP.settings(), over = b.week.current == null && Object.keys(b.results || {}).length > 0;
    return APP.back('#commish', 'Commissioner Tools') + APP.title('Start the ' + (s.league.season + 1) + ' Season', 'Do this once, after the ' + s.league.season + ' season ends and before the draft') +
      '<div class="card form"><ol class="cm-steps"><li>The ' + s.league.season + ' season is saved. League History gets its champion and points winners, and everything is kept in the spreadsheet.</li>' +
      '<li>Rosters empty out. Keepers that teams picked come back when you set up the draft.</li><li>The waiver order, trades, and moves start over, and a new schedule is made.</li>' +
      '<li>The draft order comes from the ' + s.league.season + ' season (' + ({ reverseTotal: 'reverse of total points', reverseStandings: 'reverse of the standings', random: 'random', manual: 'set by you' }[s.draft.order] || s.draft.order) + ').</li></ol>' +
      (over ? '' : '<p class="err" style="margin-top:12px">The ' + s.league.season + ' season isn’t over yet.</p>') +
      '<div class="btns"><button class="btn gold" data-act="cNewSeason"' + (over ? '' : ' disabled') + '>Start the ' + (s.league.season + 1) + ' Season</button></div></div>';
  };
  APP.actions.cNewSeason = (el) => {
    const s = APP.settings();
    APP.confirm('Start the ' + (s.league.season + 1) + ' Season?', 'Rosters empty out and a new season begins. The ' + s.league.season + ' season is saved first. This can’t be undone from the app.', 'Start It', true)
      .then(yes => { if (yes) APP.run(el, 'newSeason', {}).then(() => APP.go('#draft')).catch(() => {}); });
  };
  // ---- Backup Mode: run the league from the spreadsheet's tabs if the app, Google's script, or ESPN has a problem
  APP.views.c_backup = () => {
    const head = APP.back('#commish', 'Commissioner Tools') + APP.title('Backup Mode', 'If something breaks, run the league from your Google Sheet');
    if (APP.onEspn()) return head + '<div class="card form"><p>Your league plays on ESPN, so it doesn’t need Backup Mode: ESPN keeps running it.</p></div>';
    if (!st.backup) { if (!st.backupAsk) { st.backupAsk = 1; APP.api('backupInfo').then(r => { st.backup = r.backup; APP.render(); }).catch(e => { st.backupAsk = 0; APP.toast(e.message); }); } return head + '<div class="loading"><span class="spin"></span>Loading…</div>'; }
    const x = st.backup, s = APP.settings(), cur = APP.state.boot.week.current || '', first = s.schedule.startWeek, last = LH.settings.lastWeek(s);
    const about = '<div class="card form bk-about"><p>If the app, Google’s script, or ESPN ever has a problem, turn on Backup Mode and run the league from the tabs in your league’s spreadsheet: type in each team’s points, and move players by editing rows. What you enter there counts, and it stays after you turn Backup Mode off.</p>' +
      '<p class="muted small">The same switches are on the spreadsheet’s Backup Mode tab, so they work even when this app doesn’t.</p>' + (x.sheet ? '<div class="btns"><a class="btn" href="' + U.esc(x.sheet) + '" target="_blank" rel="noopener">Open the Spreadsheet</a></div>' : '') + '</div>';
    const sw = '<div class="card form"><div class="bk-state"><span class="bk-dot' + (x.on ? ' on' : '') + '"></span><b>' + (x.on ? 'Backup Mode is on' : 'Backup Mode is off') + '</b></div>' +
      '<p class="muted small">' + (x.on ? 'Managers can’t make moves, and the app’s own changes (waivers, trades, and automatic lineups) are paused. Changes in the spreadsheet are saved every 10 minutes.' : 'The app keeps the spreadsheet’s tabs up to date, so they’re ready if you ever need them.') + '</p>' +
      '<div class="btns">' + (x.on ? '<button class="btn" data-act="bkSave">Save the Spreadsheet Now</button><button class="btn" data-act="bkOn" data-v="0">Turn Off Backup Mode</button>' : '<button class="btn gold" data-act="bkOn" data-v="1">Turn On Backup Mode</button>') + '</div></div>';
    const opts = '<form class="card form" data-form="bkOpts">' +
      '<label class="check"><input type="checkbox" name="app"' + (x.app ? ' checked' : '') + '><span><b>Keep the app running</b><br><span class="muted small">While Backup Mode is on, everyone can still use the app, and it shows what you enter in the spreadsheet. Off: managers see a note (with the public sheet link, when it’s on) instead.</span></span></label>' +
      '<label class="check"><input type="checkbox" name="pub"' + (x.pub ? ' checked' : '') + '><span><b>Public sheet</b><br><span class="muted small">The Public View tab shows standings, scores, and rosters, nothing private.</span></span></label>' +
      '<label class="field"><span>Public sheet link</span><input class="input" name="link" value="' + U.esc(x.link || '') + '" placeholder="https://docs.google.com/spreadsheets/d/e/…/pubhtml"><small>To make it: in the spreadsheet, click File, then Share, then Publish to web. Pick Public View, click Publish, and paste the link here.</small></label>' +
      '<button class="btn gold block" type="submit">Save</button></form>';
    const weeks = []; for (let w = first; w <= last; w++) weeks.push(w);
    const fill = x.on ? '<form class="card form" id="bkFill"><h3 class="ftitle">Fill In a Week’s Points</h3><p class="muted small" style="margin-top:0">From each team’s lineup that week. You can change any number in the spreadsheet after.</p>' +
      '<label class="field"><span>Week</span><select class="input" name="week">' + weeks.map(w => '<option' + (w === cur ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></label>' +
      '<div class="btns"><button type="button" class="btn gold" data-act="bkFill" data-from="espn">From ESPN</button><button type="button" class="btn" data-act="bkFill" data-from="sleeper">From Sleeper</button></div></form>' : '';
    const lines = [x.status, x.copied, x.saved].filter(Boolean);
    const log = lines.length ? '<div class="card form bk-log">' + lines.map(l => '<p class="muted small">' + U.esc(l) + '</p>').join('') + '</div>' : '';
    // off: what it is comes first; on: what to do
    return head + (x.on ? sw + log + fill + opts + about : about + sw + log + opts);
  };
  const bkDone = (r) => { if (r && r.backup) st.backup = r.backup; APP.render(); };
  APP.actions.bkOn = (el) => {
    const on = el.getAttribute('data-v') === '1';
    const go = () => APP.run(el, 'backupSet', { on }, on ? 'Backup Mode is on. Make your changes in the spreadsheet.' : 'Backup Mode is off. What you entered was saved.').then(bkDone).catch(() => {});
    if (!on) return go();
    APP.confirm('Turn On Backup Mode?', 'Managers can’t make moves until you turn it off, and you run the league from the spreadsheet.', 'Turn It On').then(yes => { if (yes) go(); });
  };
  APP.actions.bkSave = (el) => APP.run(el, 'backupSave', {}, false).then(r => { APP.toast(r.message || 'Saved.'); bkDone(r); }).catch(() => {});
  APP.forms.bkOpts = (f) => APP.run(f.querySelector('button[type=submit]'), 'backupSet', { app: f.app.checked, pub: f.pub.checked, link: f.link.value.trim() }, 'Saved.').then(bkDone).catch(() => {});
  APP.actions.bkFill = (el) => {
    const f = document.getElementById('bkFill'), from = el.getAttribute('data-from');
    return APP.run(el, 'backupFill', { week: Number(f.week.value), from }, false).then(r => { APP.toast(r.message); bkDone(r); }).catch(() => {});
  };

  APP.views.c_status = () => {
    if (!st.cstatus) { APP.api('status').then(r => { st.cstatus = r.status; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class="loading"><span class="spin"></span>Loading…</div>'; }
    const x = st.cstatus, last = x.last || {};
    return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class="tiles"><div class="tile"><b>' + (last.at ? U.esc(U.when(last.at)) : 'Never') + '</b><small>Last automatic update</small></div><div class="tile"><b>' + (last.secs != null ? last.secs + 's' : '–') + '</b><small>How long it took</small></div><div class="tile"><b>' + (x.emailsLeftToday == null ? '–' : x.emailsLeftToday) + '</b><small>Emails left today</small></div></div>' +
      '<div class="card form"><p><b>Last update did:</b> ' + U.esc((last.done || []).join(', ') || 'nothing') + '</p><p><b>Automatic updates:</b> ' + (x.scheduled ? 'On, every 10 minutes' : 'Off. In the spreadsheet, click League, then Set Up.') + '</p><p><b>Version:</b> ' + U.esc(x.version) + '</p><p class="muted small">Code last loaded from GitHub: ' + U.esc(x.codeFrom || 'not yet') + '</p></div>';
  };
})();

;
// Insights: the pages themselves, the same in the app and on the league's own website. Each site gives its own team
// and player pictures and its own links (H, the host), and the numbers (I) from its own data. Also here: the way back
// (INS.trail) and, on a computer, the column of smaller cards beside each main page (INS.desk).
(function () {
  'use strict';
  const SK = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const IC = {
  insights: '<path d="M4 19V5M4 19h16" ' + SK + '/><path d="M8 15l3.5-4 3 2.5L20 7" ' + SK + '/><circle cx="20" cy="7" r="1.4" fill="currentColor"/>',
  power: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" ' + SK + '/>',
  rosters: '<rect x="3.5" y="4" width="17" height="16" rx="2.5" ' + SK + '/><path d="M3.5 9.5h17M9.5 9.5V20" ' + SK + '/>',
  odds: '<rect x="4" y="4" width="16" height="16" rx="3.5" ' + SK + '/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/>',
  luck: '<path d="M12 12c-2.5-4.5-7-3.5-6.5-.5.4 2.7 4 2.6 6.5.5zm0 0c4.5-2.5 3.5-7 .5-6.5-2.7.4-2.6 4-.5 6.5zm0 0c2.5 4.5 7 3.5 6.5.5-.4-2.7-4-2.6-6.5-.5zm0 0c-4.5 2.5-3.5 7-.5 6.5 2.7-.4 2.6-4 .5-6.5z" ' + SK + '/><path d="M12.5 13.5c1 2.5 2.5 4.5 4.5 6" ' + SK + '/>',
  awards: '<circle cx="12" cy="9" r="5.5" ' + SK + '/><path d="M8.6 13.3L7 21l5-2.6 5 2.6-1.6-7.7" ' + SK + '/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6 0-4.2 4.3-6.2 3.8-11 3.4 1.6 5 4.4 4.8 7.2 1-.6 1.7-1.7 2-3 1.6 1.7 2.4 4 2.4 6.3 0 3.6-2.6 6.5-6.5 6.5z" ' + SK + '/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" ' + SK + '/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" ' + SK + '/>',
  hammer: '<path d="M14.5 5.5l4 4-2 2-4-4z" ' + SK + '/><path d="M12.5 7.5l-1.5-1.5 3-3 3.5 1.5M13.5 9.5L4.5 18.5a1.4 1.4 0 0 0 2 2l9-9" ' + SK + '/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14" ' + SK + '/><path d="M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z" ' + SK + '/>',
  target: '<circle cx="12" cy="12" r="8.5" ' + SK + '/><circle cx="12" cy="12" r="4.5" ' + SK + '/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  bench: '<path d="M4 11h16M5.5 11V7.5h13V11M6 11v7M18 11v7M4 15h16" ' + SK + '/>',
  clover: '<path d="M12 12c-2.5-4.5-7-3.5-6.5-.5.4 2.7 4 2.6 6.5.5zm0 0c4.5-2.5 3.5-7 .5-6.5-2.7.4-2.6 4-.5 6.5zm0 0c2.5 4.5 7 3.5 6.5.5-.4-2.7-4-2.6-6.5-.5zm0 0c-4.5 2.5-3.5 7-.5 6.5 2.7-.4 2.6-4 .5-6.5z" ' + SK + '/>',
  cloud: '<path d="M7 17.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 17.5z" ' + SK + '/><path d="M9 20.5l1-1.5M13 20.5l1-1.5" ' + SK + '/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" ' + SK + '/>',
  up: '<path d="M4 16l5.5-5.5 4 4L20 8" ' + SK + '/><path d="M15 8h5v5" ' + SK + '/>',
  down: '<path d="M4 8l5.5 5.5 4-4L20 16" ' + SK + '/><path d="M15 16h5v-5" ' + SK + '/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2.5" ' + SK + '/><path d="M4 10h16M8.5 3v4M15.5 3v4" ' + SK + '/>',
  spots: '<rect x="4" y="4" width="7" height="7" rx="2" ' + SK + '/><rect x="13" y="4" width="7" height="7" rx="2" ' + SK + '/><rect x="4" y="13" width="7" height="7" rx="2" ' + SK + '/><rect x="13" y="13" width="7" height="7" rx="2" ' + SK + '/>',
  bars: '<path d="M5 20v-6M10 20V8M15 20v-9M20 20V4" ' + SK + '/>',
  facts: '<circle cx="12" cy="12" r="8.5" ' + SK + '/><path d="M12 11v5.5M12 7.6v.01" ' + SK + ' stroke-width="2.4"/>',
  pulse: '<path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" ' + SK + '/>',
  meter: '<path d="M4.5 16.5a8 8 0 1 1 15 0" ' + SK + '/><path d="M12 14.5l4-5" ' + SK + '/><circle cx="12" cy="15" r="1.4" fill="currentColor"/>',
  person: '<circle cx="12" cy="8" r="4" ' + SK + '/><path d="M4 21c1-4 4-6 8-6s7 2 8 6" ' + SK + '/>',
  back: '<path d="M15 6l-6 6 6 6" ' + SK + '/>',
  week: '<rect x="3" y="5" width="18" height="14" rx="2" ' + SK + '/><path d="M12 5v14M3 12h4M17 12h4" ' + SK + '/>',
  messages: '<path d="M4 5h16v11H8l-4 4z" ' + SK + '/>',
  activity: '<path d="M7 7h11M7 7l3-3M7 7l3 3M17 17H6M17 17l-3-3M17 17l-3 3" ' + SK + '/>',
  trades: '<path d="M4 8h13l-3-3M20 16H7l3 3" ' + SK + '/>',
  money: '<path d="M12 2.5v19" ' + SK + '/><path d="M16.5 6.5c0-1.9-2-3-4.5-3s-4.5 1.3-4.5 3.3c0 4.7 9 2.4 9 7.3 0 2-2 3.4-4.5 3.4s-4.7-1.2-4.7-3.2" ' + SK + '/>',
  draft: '<rect x="5" y="4" width="14" height="17" rx="2" ' + SK + '/><path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3" ' + SK + '/>',
  rules: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" ' + SK + '/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7.5h6" ' + SK + '/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" ' + SK + '/><path d="M3.5 4v4h4M12 7.5V12l3 2" ' + SK + '/>',
  gear: '<path d="M10 5.2L10.5 2.7L13.5 2.7L14 5.2A7.1 7.1 0 0 1 15.4 5.8L17.5 4.4L19.6 6.5L18.2 8.6A7.1 7.1 0 0 1 18.8 10L21.3 10.5L21.3 13.5L18.8 14A7.1 7.1 0 0 1 18.2 15.4L19.6 17.5L17.5 19.6L15.4 18.2A7.1 7.1 0 0 1 14 18.8L13.5 21.3L10.5 21.3L10 18.8A7.1 7.1 0 0 1 8.6 18.2L6.5 19.6L4.4 17.5L5.8 15.4A7.1 7.1 0 0 1 5.2 14L2.7 13.5L2.7 10.5L5.2 10A7.1 7.1 0 0 1 5.8 8.6L4.4 6.5L6.5 4.4L8.6 5.8A7.1 7.1 0 0 1 10 5.2Z" ' + SK + '/><circle cx="12" cy="12" r="3" ' + SK + '/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5" ' + SK + '/><path d="M11 18.5h2" ' + SK + '/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z" ' + SK + '/><path d="M9 12l2 2 4-4" ' + SK + '/>',
  keep: '<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z" ' + SK + '/>',
  bracket: '<path d="M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5" ' + SK + '/>',
  question: '<path d="M4 5h16v11H8l-4 4z" ' + SK + '/><path d="M10 8.7a2 2 0 1 1 2.7 1.9c-.5.2-.7.6-.7 1.1M12 13.7v.01" ' + SK + '/>',
  wand: '<path d="M4 20L15 9M13 7l4 4" ' + SK + '/><path d="M18 3v3M16.5 4.5h3M20 11v2M19 12h2M11 2.5v2M10 3.5h2" ' + SK + '/>',
  inbox: '<path d="M4 13l2.5-8h11L20 13v6H4z" ' + SK + '/><path d="M4 13h4.5l1 2.5h5l1-2.5H20" ' + SK + '/>',
  order: '<path d="M9 6h11M9 12h11M9 18h11" ' + SK + '/><path d="M4.5 7.5V4.5L3.5 5.5M3.5 13.5c.3-1 2-1.3 2.2 0 .2 1-2.2 2-2.2 3h2.3" ' + SK + '/>',
  auto: '<path d="M20 12a8 8 0 1 1-2.34-5.66" ' + SK + '/><path d="M20 4v5h-5" ' + SK + '/>',
  info: '<circle cx="12" cy="12" r="9" ' + SK + '/><path d="M12 11v5M12 7.6v.01" ' + SK + ' stroke-width="2.4"/>',
  chev: '<path d="M9 6l6 6-6 6" ' + SK + ' stroke-width="2.2"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" ' + SK + '/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" ' + SK + '/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor"/>'
};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const sgn = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x * 10) / 10).toFixed(1);
  const pct = (x) => x >= 100 ? '100%' : x >= 99.5 ? '>99%' : x > 0 && x < 1 ? '<1%' : x === 0 ? '0%' : (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + '%';
  // a game's chance to win, before it's over: never 0% or 100% (under 1% and over 99% instead)
  const chance = (c) => c <= 0 ? '<1%' : c >= 100 ? '>99%' : c + '%';
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const svg = (n, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + (IC[n] || '') + '</svg>';
  const chip = (n, c, cls) => '<span class="ic' + (cls ? ' ' + cls : '') + '" style="--c:' + c + '">' + svg(n) + '</span>';
  // a position's tag, in its color (the same as My Team's lineup spots); anything else (Bench, R.O.S.) is plain text
  const posKey = (t) => { t = String(t || '').trim().toUpperCase(); return /^QB/.test(t) ? 'QB' : /^RB/.test(t) ? 'RB' : /^WR/.test(t) ? 'WR' : /^TE/.test(t) ? 'TE' : /FLEX|^FLX|^OP|W\/R|R\/W/.test(t) ? 'FLEX' : /^K$/.test(t) ? 'K' : /^(DEF|D\/ST|DST)$/.test(t) ? 'DEF' : ''; };
  const ptag = (label) => { const k = posKey(label); return k ? '<span class="ptag p-' + k + '">' + esc(label) + '</span>' : esc(label); };
  const HUE = { gold: 'var(--gold)', teal: '#2bb3a0', blue: '#4f8ef7', violet: '#9b7cf2', coral: '#ef7b62', green: '#3fbf7f', slate: '#8a9bb0', pink: '#e86fa4' };
  const AC = { flame: HUE.coral, snow: HUE.blue, hammer: HUE.slate, scale: HUE.violet, target: HUE.green, bench: HUE.teal, clover: HUE.green, cloud: HUE.slate, up: HUE.coral, down: HUE.blue, bolt: HUE.gold };
  const kfmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
  // the tab the Insights page is on (kept across redraws)
  let TAB = 'power';
  const TABS = [['power', 'Power', 'power'], ['rosters', 'Rosters', 'rosters'], ['odds', 'Odds', 'odds'], ['luck', 'Luck', 'luck'], ['awards', 'Awards', 'awards'], ['trend', 'Trending', 'flame']];

  // ---- The way back. A page keeps the trail of pages that led to it, so its back link goes to the page you were just
  // on, and back again from there, all the way to where you started. A link that says where it's from ("#page|Label")
  // adds to the trail; a back link, or the browser's back button, steps back along it; a link that doesn't say (a side
  // trip, like a player card's Insights, whose back link reopens the card) leaves it as it is; going anywhere else (a
  // tab, a menu) starts over. Like the browser's own back button, it always goes to the page you were just on.
  const TR = { list: [], at: '', pending: null };
  const here = () => location.hash || '#';
  const trail = {
    forward: (to, from) => {
      const h = here(); if (!to || to === h) return;
      if (!from) { if (/^#(league\/)?pi\//.test(to)) TR.pending = { to, side: true }; else { TR.list = []; TR.at = ''; TR.pending = null; } return; }
      const i = from.indexOf('|'), f = { h: i > -1 ? from.slice(0, i) : from, l: i > -1 ? from.slice(i + 1) : '' };
      if (h !== TR.at) TR.list = [];
      const t = TR.list[TR.list.length - 1]; if (!t || t.h !== f.h) TR.list.push(f);
      if (TR.list.length > 60) TR.list.shift();
      TR.at = to; TR.pending = { to };
    },
    // a back link to the last page on the trail steps back along it
    backClick: (href) => { const t = TR.list[TR.list.length - 1]; if (here() === TR.at && t && t.h === href) { TR.list.pop(); TR.at = href; TR.pending = { to: href }; } },
    // once the page has changed: true when the browser's back button stepped back along the trail (the page's back link
    // is then fixed with patch)
    arrived: () => {
      const h = here(), p = TR.pending; TR.pending = null;
      if (h === TR.at || (p && p.to === h)) return false;
      const t = TR.list[TR.list.length - 1];
      if (t && t.h === h) { TR.list.pop(); TR.at = h; return true; }
      TR.list = []; TR.at = ''; return false;
    },
    // this page's way back along the trail, or null (the page's own back link stays)
    back: () => { const t = TR.list[TR.list.length - 1]; return here() === TR.at && t ? t : null; },
    // a page's back link, pointed along the trail
    patch: (root) => {
      const t = trail.back(), a = t && root && root.querySelector('a.back'); if (!a || a.getAttribute('href') === t.h) return;
      a.setAttribute('href', t.h); const tx = [].filter.call(a.childNodes, n => n.nodeType === 3 && n.nodeValue.trim()).pop();
      if (tx) tx.nodeValue = t.l; else a.appendChild(document.createTextNode(t.l));
    }
  };

  // I: the numbers; H: the site (H.app, H.logo(t, size), H.photo(id, def, tm), H.nfl(tm), H.go(route, from), H.back(href, label),
  // H.home [href, label], H.game(teamKey) a route to the team's game this week, H.trend() the Trending rows, H.dst the
  // league's name for a team defense, like DEF)
  const build = (I, H) => {
    const L = I.league, N = L.n, teams = I.teams, byId = {}; teams.forEach(t => { byId[String(t.id)] = t; });
    const PO = !!L.po, TPL = !!L.tp, CH = L.champ || 'Championship', statLast = L.weeks[L.weeks.length - 1], APP = !!H.app;
    const slotCols = I.slotCols, tKey = (t) => String(t.id), short = (t) => t.name, DST = H.dst || 'D/ST';
    const rec = (t) => t.w + '-' + t.l + (t.tie ? '-' + t.tie : '');
    const alive = (t) => !!(t.status && t.status.st === 'alive');
    // a rank's color: about the top 30% green, the bottom 30% red, the rest yellow (with 10 teams: 1 to 3, 4 to 7, 8 to 10)
    const heat = (rank) => { const g = Math.max(1, Math.round(N * 0.3)); return rank <= g ? 'h1' : rank > N - g ? 'h5' : 'h3'; };
    // (a rank's share of a bar: #1 fills it, and each place below takes a tenth off with 10 teams, a twelfth with 12)
    const fillOf = (rank) => Math.round((N - rank + 1) / N * 1000) / 10;
    // how far a team has moved in the power rankings since right after the draft (t.start), up or down
    const moved = (t) => t.start == null ? 0 : t.start - t.power;
    const move = (t) => { const d = moved(t); return d > 0 ? '<span class="mv up" title="Up ' + d + ' since the draft">' + svg('up') + d + '</span>' : d < 0 ? '<span class="mv dn" title="Down ' + (-d) + ' since the draft">' + svg('down') + (-d) + '</span>' : ''; };
    const sh = (icon, title, note) => '<div class="sh ins-sh"><h2>' + chip(icon, HUE.gold) + '<span>' + esc(title) + '</span></h2>' + (note ? '<p class="lede">' + esc(note) + '</p>' : '') + '</div>';
    const logo = (t, size) => H.logo(t, size);
    const go = (route, from) => H.go(route, from);
    const toTeam = (t, from) => go('#ti/' + encodeURIComponent(tKey(t)), from);
    const row = (t, cls, from) => '<button type="button" class="ins-row' + (cls ? ' ' + cls : '') + (H.me && tKey(t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(t)) + '"' + toTeam(t, from) + '>';
    const head = (cols) => '<div class="ins-row hd"><span></span><span></span><span class="ins-tn"></span>' + cols + '</div>';
    const headT = (cols) => '<div class="ins-row hd"><span class="ins-th">Team</span>' + cols + '</div>';
    // (the Insights page links back to itself as it is, tab and marked team included)
    const FROM = (/^#(league\/)?insights(\/|$)/.test(location.hash) ? location.hash : '#insights') + '|Insights';

    // ---- The Insights page: six tabs
    const byPower = teams.slice().sort((a, b) => a.power - b.power);
    const powerPanel = '<div class="card list ins-list">' + byPower.map(t => row(t, '', FROM) +
        '<span class="ins-rk ins-rkc"><b>' + t.power + '</b>' + move(t) + '</span>' + logo(t) +
        '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + r1(t.avg) + ' a week</small></span>' +
        '<span class="ins-chips">' + slotCols.map(c => '<i class="hm ' + heat(t.colRank[c.key]) + '" title="' + esc(c.label) + ': ' + ordinal(t.colRank[c.key]) + '">' + esc(c.label) + '</i>').join('') + '</span>' +
        '<span class="ins-meter"><span class="bar"><i style="width:' + t.cols.power + '%"></i></span><b>' + t.cols.power + '</b></span></button>').join('') + '</div>';
    // Rosters: R.O.S. is each team's best lineup by the players' values for the weeks left; Week # is this week's
    const rcols = [{ key: 'ros', label: 'R.O.S.' }, { key: 'now', label: 'Week ' + L.cur }].concat(slotCols, [{ key: 'bench', label: 'Bench' }]);
    const byRos = teams.slice().sort((a, b) => b.cols.ros - a.cols.ros || a.power - b.power);
    const rostersPanel = '<div class="card tbl-wrap ins-tw"><table class="tbl ins-tbl" style="--cols:' + rcols.length + '"><colgroup><col class="c-team">' + rcols.map(() => '<col>').join('') + '</colgroup><thead><tr><th class="stk">Team</th>' + rcols.map(c => '<th class="num">' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      byRos.map(t => '<tr class="tap' + (H.me && tKey(t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(t)) + '"' + toTeam(t, FROM) + '><td class="stk"><span class="tn">' + esc(short(t)) + '</span></td>' + rcols.map(c => '<td class="num"><span class="hm ' + heat(t.colRank[c.key]) + '">' + t.cols[c.key] + '</span></td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    let oddsPanel;
    if (PO) {
      // the real bracket: the title game, and Total Points (a league that pays it) or reaching the final. (Total Points
      // is a title too: its odds look the same as the title game's, with a bar of its own on a computer)
      const colA = TPL ? 'Total Points' : 'Final', vA = (t) => TPL ? t.tp : t.fin;
      const byT = teams.slice().sort((a, b) => b.champ - a.champ || vA(b) - vA(a) || (a.seed || 99) - (b.seed || 99) || (a.tpRank || 0) - (b.tpRank || 0));
      const sub = (t) => TPL ? (alive(t) ? 'Seed ' + t.seed : 'Out') + ', ' + ordinal(t.tpRank) + ' in points' : rec(t) + ', ' + (alive(t) ? 'Seed ' + t.seed : 'Out');
      const meter = (v) => '<span class="ins-meter"><span class="bar"><i style="width:' + Math.min(100, v) + '%"></i></span><b>' + pct(v) + '</b></span>';
      // (a long one-word name for the title game, like Championship, gets a wider column on a phone)
      oddsPanel = '<div class="card list ins-list two nr' + (TPL ? ' dual' : '') + (!/\s/.test(CH) && CH.length > 10 ? ' wide' : '') + '">' + headT('<span class="ins-c' + (TPL ? ' ins-m' : '') + '">' + esc(colA) + '</span><span class="ins-c ins-m">' + esc(CH) + '</span>') +
        byT.map((t, i) => row(t, t.champ || vA(t) ? '' : 'out', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + esc(sub(t)) + '</small></span>' +
          (TPL ? meter(vA(t)) : '<span class="ins-c">' + pct(vA(t)) + '</span>') + meter(t.champ) + '</button>').join('') + '</div>';
    } else if (APP) {
      const byOdds = teams.slice().sort((a, b) => b.odds - a.odds || b.projW - a.projW);
      oddsPanel = '<div class="card list ins-list two nr">' + headT('<span class="ins-c">Wins</span><span class="ins-c ins-m">Playoffs</span>') +
        byOdds.map((t, i) => row(t, '', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + ordinal(t.stand) + ' place</small></span>' +
          '<span class="ins-c">' + r1(t.projW) + '</span><span class="ins-meter"><span class="bar"><i style="width:' + t.odds + '%"></i></span><b>' + pct(t.odds) + '</b></span></button>').join('') + '</div>';
    } else {
      const byT = teams.slice().sort((a, b) => b.champ - a.champ || b.odds - a.odds);
      oddsPanel = '<div class="card list ins-list two nr">' + headT('<span class="ins-c">Playoffs</span><span class="ins-c ins-m">' + esc(CH) + '</span>') +
        byT.map((t, i) => row(t, t.odds ? '' : 'out', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + ordinal(t.stand) + ' place</small></span>' +
          '<span class="ins-c">' + pct(t.odds) + '</span><span class="ins-meter"><span class="bar"><i style="width:' + Math.min(100, t.champ) + '%"></i></span><b>' + pct(t.champ) + '</b></span></button>').join('') + '</div>';
    }
    const byLuck = teams.slice().sort((a, b) => b.luck - a.luck);
    const maxLuck = Math.max(...teams.map(t => Math.abs(t.luck)), 1);
    const winsOf = (t) => t.tie ? r1(t.w + t.tie / 2) : String(t.w);
    // (Luck centered over the bars; on a computer, the team's wins, then the wins its scores earned)
    const luckPanel = '<div class="card list ins-list lk nr">' + headT('<span class="ins-c ins-w">Wins</span><span class="ins-c">Expected Wins</span><span class="ins-luck"><span class="lk-h"><small>Luck</small></span><b></b></span>') +
      byLuck.map((t, i) => row(t, '', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + '<span class="ph-only">, ' + r1(t.ew) + ' expected wins</span></small></span>' +
        '<span class="ins-c ins-w">' + winsOf(t) + '</span><span class="ins-c">' + r1(t.ew) + '</span>' +
        '<span class="ins-luck"><span class="dv"><i class="' + (t.luck >= 0 ? 'pos' : 'neg') + '" style="width:' + (Math.abs(t.luck) / maxLuck * 50) + '%"></i></span><b class="' + (t.luck >= 0 ? 'pos' : 'neg') + '">' + sgn(t.luck) + '</b></span></button>').join('') + '</div>';
    // (each award: its number, what the number is in, and a line saying what it means: who they beat and when, or when)
    const awardsPanel = '<div class="ins-awards n' + I.awards.length + '">' + I.awards.map(a => { const t = teams.filter(x => x.name === a.name)[0];
        return '<button type="button" class="card ins-aw"' + (t ? toTeam(t, FROM) : '') + '><span class="aw-h">' + chip(a.k, AC[a.k] || HUE.gold) + '<span class="aw-t">' + esc(a.title) + '</span></span>' +
          '<span class="aw-n"><b>' + esc(a.name) + '</b></span><span class="aw-v">' + (a.pre ? '<small>' + esc(a.pre) + '</small>' : '') + '<b>' + esc(a.big) + '</b>' + (a.unit ? '<small>' + esc(a.unit) + '</small>' : '') + '</span>' +
          (a.otherName ? '<span class="aw-o">over ' + esc(a.otherName) + (a.sub ? ' in ' + esc(a.sub) : '') + '</span>' : a.sub ? '<span class="aw-o">' + esc(a.sub) + '</span>' : '') + '</button>'; }).join('') + '</div>';
    // (a Trending player opens their player card, which leads to their insights; without a card, straight to the insights)
    const trendTap = (x) => x.id ? (H.card ? H.card(x) : (!H.hasPlayer || H.hasPlayer(x.id) ? go('#pi/' + encodeURIComponent(x.id), FROM) : '')) : '';
    // Trending: the most-added players in Sleeper leagues today; a free agent says FA, and a player on a team says whose
    // (on a phone, the team's name on its own line under the player's position)
    const trendPanel = () => {
      const rows = H.trend ? H.trend() : [];
      if (!rows.length) return '<div class="card"><p class="faint" style="padding:14px">' + (H.trendBusy && H.trendBusy() ? 'Getting the trending players…' : 'Nothing trending right now.') + '</p></div>';
      return '<div class="card list ins-list tr">' + rows.map((x, i) => {
        const o = x.owner ? byId[x.owner] : null, pic = x.def ? H.nfl(x.team) : x.id ? H.photo(x.id) : '';
        const tap = trendTap(x), open = !!tap;
        return (open ? '<button type="button" class="ins-row tr"' + tap + '>' : '<div class="ins-row tr">') + '<span class="ins-rk"><b>' + (i + 1) + '</b></span>' + (pic ? '<img class="tr-ph' + (x.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="tr-ph none"></span>') +
          '<span class="ins-tn"><b>' + esc(x.def ? x.name.replace(/^.* /, '') + ' ' + DST : x.name) + (x.inj ? ' <i class="tr-inj">' + esc(x.inj === 'Questionable' ? 'Q' : x.inj === 'Out' ? 'O' : x.inj.charAt(0)) + '</i>' : '') + '</b>' +
          '<small>' + ptag(x.def ? DST : x.pos || '') + ' ' + esc(x.team || 'FA') + '</small>' + (o ? '<small class="tr-team ph-only">' + esc(o.name) + '</small>' : '') + '</span>' +
          '<span class="tr-n"><b>' + kfmt(x.count) + '</b><small>adds</small></span>' +
          (o ? '<span class="tr-s own"><span class="ph-hide">' + esc(o.name) + '</span><span class="ph-only">Owned</span></span>' : '<span class="tr-s fa">FA</span>') + (open ? '</button>' : '</div>'); }).join('') + '</div>';
    };
    const insightsPage = (tab, mark) => {
      if (tab && TABS.some(x => x[0] === tab)) TAB = tab;
      const panels = { power: powerPanel, rosters: rostersPanel, odds: oddsPanel, luck: luckPanel, awards: awardsPanel, trend: TAB === 'trend' ? trendPanel() : '' };
      return H.back(H.home[0], H.home[1]) + '<div class="ins" data-mark="' + esc(mark || '') + '"><div class="ph"><h1>Insights</h1></div>' +
        '<div class="ins-tabs" role="tablist">' + TABS.map(t => '<button type="button" role="tab" data-ins-tab="' + t[0] + '" aria-pressed="' + (t[0] === TAB) + '">' + svg(t[2]) + '<span>' + t[1] + '</span></button>').join('') + '</div>' +
        TABS.map(t => '<section class="ins-p" data-panel="' + t[0] + '"' + (t[0] === TAB ? '' : ' hidden') + '>' + (t[0] === 'trend' && TAB !== 'trend' ? '' : panels[t[0]]) + '</section>').join('') + '</div>';
    };
    // (the Trending tab is drawn when it's opened)
    const panel = (name) => name === 'trend' ? trendPanel() : '';

    // ---- A team's insights
    // a bar's number sits on the bar, or above its marker line when that line is just over the bar
    const lab = (bar, mark) => mark != null && mark > bar && mark - bar < 8 ? mark : bar;
    // (each bar is the week's score, green for a win and red for a loss, and its line the team's projection for that
    // week; without the wins and losses, green is above the league's median and red below)
    const weekBars = (t) => { const nums = (a) => (a || []).filter(v => v != null && isFinite(v)), mx = Math.max(...teams.map(x => Math.max(...nums(x.weeks), ...nums(x.proj)))) * 1.04;
      const wl = (t.wl || []).some(Boolean), pr = (i) => t.proj && t.proj[i] != null ? t.proj[i] : null;
      const cols = L.weeks.map((w, i) => ({ w, v: t.weeks[i], pr: pr(i), res: wl ? t.wl[i] : APP ? '' : (t.weeks[i] >= L.medians[i] ? 'W' : 'L') })), anyPr = cols.some(c => c.pr != null);
      // (with Total Points, the playoff weeks still to come too, so the chart runs to the last week; the playoffs sit in a band)
      if (PO && TPL) for (let w = statLast + 1; w <= L.lastWeek; w++) cols.push({ w, next: true });
      const n = cols.length, k = cols.findIndex(c => c.w > L.reg), m = k < 0 ? 0 : n - k;
      const band = PO && TPL && m ? '<span class="wk-po" style="left:calc((100% - ' + (n - 1) * 4 + 'px) / ' + n + ' * ' + k + ' + ' + (k * 4 - 2) + 'px);width:calc((100% - ' + (n - 1) * 4 + 'px) / ' + n + ' * ' + m + ' + ' + ((m - 1) * 4 + 2) + 'px)"></span>' : '';
      return '<div class="card ins-chart"><div class="wk-bars' + (n > 15 ? ' many' : '') + '">' + band + cols.map(c => c.next ? '<div class="wb wnext"><span class="wb-c"></span><span class="wb-x">' + c.w + '</span></div>'
        : '<div class="wb" title="Week ' + c.w + ': ' + r1(c.v) + (c.pr != null ? ', projected ' + r1(c.pr) : '') + '"><span class="wb-c"><i class="' + (c.res === 'W' ? 'w' : c.res === 'L' ? 'l' : 't') + '" style="height:' + (c.v / mx * 100) + '%"></i>' + (c.pr != null ? '<em style="bottom:' + (c.pr / mx * 100) + '%"></em>' : '') + '<span class="wb-v" style="bottom:' + lab(c.v / mx * 100, c.pr != null ? c.pr / mx * 100 : null) + '%">' + Math.round(c.v) + '</span></span><span class="wb-x">' + c.w + '</span></div>').join('') + '</div>' +
        '<div class="ins-key">' + (wl || APP ? '<span><i class="w"></i>Win</span><span><i class="l"></i>Loss</span>' : '<span><i class="w"></i>Above the median</span><span><i class="l"></i>Below</span>') + (anyPr ? '<span><em></em>Projected</span>' : '') + (band ? '<span><i class="ipo"></i>Playoffs</span>' : '') + '</div></div>'; };
    // (a count of weeks: a shared top score counts as a part of one)
    const count = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
    const seedsSet = PO || teams.some(x => x.seed);
    const teamPage = (t) => {
      const k = tKey(t), best = t.weeks.indexOf(Math.max(...t.weeks)), worst = t.weeks.indexOf(Math.min(...t.weeks)), trend = t.last3 - t.avg;
      const me = '#ti/' + encodeURIComponent(k) + '|' + t.name;
      // At a Glance, in this order: the Power Rank (and how far it has moved since the draft), Weekly High Points (in a
      // league that pays them; otherwise Top Scores, the same count of weeks with the league's top score), the title
      // game's odds, and the Total Points odds (in a league that pays Total Points; otherwise the playoff seed: the
      // projected one, by the league's own seeding, until the bracket is set, then the real one). Every tile opens all
      // the teams ranked by its number (Power and the odds open those Insights tabs with this team marked).
      const d = moved(t), oddsTo = '#insights/odds/' + encodeURIComponent(k);
      const powerTile = ['power', 'Power Rank', ordinal(t.power), d > 0 ? '<em class="up">' + svg('up') + d + '</em>' : d < 0 ? '<em class="dn">' + svg('down') + (-d) + '</em>' : '', HUE.gold, '#insights/power/' + encodeURIComponent(k)];
      const highsTile = ['star', L.whp ? 'Weekly High Points' : 'Top Scores', count(t.hs), '', HUE.teal, '#rank/highs/' + encodeURIComponent(k)];
      const seedTile = seedsSet ? ['bracket', 'Seed', t.seed ? ordinal(t.seed) : 'Out', '', HUE.violet, '#rank/seed/' + encodeURIComponent(k)] : ['order', 'Projected Seed', t.pseed ? ordinal(t.pseed) : '–', '', HUE.violet, '#rank/pseed/' + encodeURIComponent(k)];
      const tiles = [powerTile, highsTile, ['odds', CH + ' Odds', pct(t.champ), '', HUE.green, oddsTo], TPL ? ['bars', 'Total Points Odds', pct(t.tp), '', HUE.blue, oddsTo] : seedTile];
      const spots = slotCols.concat([{ key: 'bench', label: 'Bench' }]).map(c => { const r = t.colRank[c.key];
        return '<button type="button" class="sp-row"' + go('#rank/spot-' + encodeURIComponent(c.key) + '/' + encodeURIComponent(k), me) + '><span class="sp-l">' + ptag(c.label) + '</span><span class="bar ' + heat(r) + '"><i style="width:' + fillOf(r) + '%"></i></span><span class="sp-r ' + heat(r) + '">' + ordinal(r) + '</span></button>'; }).join('');
      // this week's game opens its matchup; a later one opens that team's insights
      const gameTo = H.game ? H.game(k) : '';
      const nextRow = (w, o, line, right, cls, to) => '<button type="button" class="item ins-next"' + go(to, me) + '><span class="nx-w">Wk ' + w + '</span><span class="tw">' + logo(o) + '<span class="nx-t"><span class="tn">' + esc(o.name) + '</span><span class="t2">' + esc(line) + '</span></span></span><span class="nx-p ' + (cls || '') + '">' + right + '</span></button>';
      const chanceCls = (c) => c >= 55 ? 'up' : c <= 45 ? 'dn' : '';
      let left, hasGames = false;
      if (PO) {
        const g = APP ? (t.left[0] || null) : t.game, st = t.status || {};
        if (!g) {
          const what = st.st === 'out' ? 'Lost in the ' + st.round : st.st === 'alive' ? 'Bye this week' : 'Missed the playoffs';
          left = '<div class="item ins-next po-st"><span class="nx-w">' + svg('bracket') + '</span><span class="tw"><span class="nx-t"><span class="tn">' + esc(what) + '</span>' + (TPL ? '<span class="t2">Points still count toward Total Points</span>' : '') + '</span></span><span></span></div>';
        } else {
          hasGames = true;
          const o = byId[String(g.opp)] || teams.filter(x => x.name === g.opp)[0], lv = t.live || {}, on = !APP && lv.a + lv.oa > 0, done = on && lv.a === lv.p && lv.oa === lv.op;
          const line = g.round + ', ' + (APP ? rec(o) + ', ' + ordinal(o.power) + ' in power' : (on ? r1(lv.a) + ' to ' + r1(lv.oa) + (done ? ', Final' : ', Proj. ' + r1(lv.p) + ' to ' + r1(lv.op)) : 'Proj. ' + r1(lv.p) + ' to ' + r1(lv.op)));
          left = nextRow(g.w, o, line, done || g.done ? (g.chance >= 50 ? 'Won' : 'Lost') : chance(g.chance), chanceCls(g.chance), g.w === L.cur && gameTo ? gameTo : '#ti/' + encodeURIComponent(tKey(o)));
        }
      } else if (APP) {
        hasGames = t.left.length > 0;
        left = t.left.length ? t.left.map(g => { const o = byId[String(g.opp)]; return nextRow(g.w, o, rec(o) + ', ' + ordinal(o.power) + ' in power', chance(g.chance), chanceCls(g.chance), g.w === L.cur && gameTo ? gameTo : '#ti/' + encodeURIComponent(tKey(o))); }).join('')
          : '<div class="item two"><span class="faint">No regular season games left</span></div>';
      } else {
        const g = t.live || {}, o = teams.filter(x => x.name === g.opp)[0];
        const done = g.a === g.p && g.oa === g.op && g.a + g.oa > 0;
        left = o ? nextRow(L.cur, o, r1(g.a) + ' to ' + r1(g.oa) + (done ? ', Final' : ', Proj. ' + r1(g.p) + ' to ' + r1(g.op)), done ? (g.chance >= 50 ? 'Won' : 'Lost') : chance(g.chance), chanceCls(g.chance), gameTo || '#ti/' + encodeURIComponent(tKey(o))) : '';
      }
      // Quick Facts, in this order (Last 3 Weeks and Week to Week once three weeks are played)
      const facts = [
        ['up', 'Best Week', r1(t.weeks[best]), 'Week ' + L.weeks[best], HUE.green, '#rank/best/' + encodeURIComponent(k)], ['down', 'Worst Week', r1(t.weeks[worst]), 'Week ' + L.weeks[worst], HUE.coral, '#rank/worst/' + encodeURIComponent(k)]
      ].concat(L.weeks.length >= 3 ? [
        ['pulse', 'Last 3 Weeks', r1(t.last3), (trend >= 0 ? '+' : '−') + Math.abs(trend).toFixed(1) + ' vs. average', HUE.gold, '#rank/last3/' + encodeURIComponent(k)],
        ['meter', 'Week to Week', '±' + r1(t.sd), 'Typical swing', HUE.teal, '#rank/sd/' + encodeURIComponent(k)]] : [], [
        ['scale', 'Expected Wins', r1(t.ew), t.w + (t.w === 1 ? ' actual win' : ' actual wins'), HUE.violet, '#rank/xw/' + encodeURIComponent(k)],
        ['clover', 'Luck', sgn(t.luck), 'Wins vs. expected', HUE.violet, '#insights/luck/' + encodeURIComponent(k)]]);
      // the roster, last: every player by position, best first (points per game this season); each opens their insights
      const roster = (H.roster ? H.roster(k) : []).map(p => {
        const open = p.id && (!H.hasPlayer || H.hasPlayer(p.id)), pic = p.def ? H.nfl(p.tm) : p.id ? H.photo(p.id) : '';
        return (open ? '<button type="button" class="ins-row rs"' + go('#pi/' + encodeURIComponent(p.id), me) + '>' : '<div class="ins-row rs">') + '<span class="rs-pos">' + ptag(p.pos) + '</span>' +
          (pic ? '<img class="tr-ph' + (p.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="tr-ph none"></span>') +
          '<span class="ins-tn"><b>' + esc(p.name) + (p.inj ? ' <i class="tr-inj">' + esc(({ Questionable: 'Q', Out: 'O', Doubtful: 'D', 'Injured Reserve': 'IR', Suspended: 'SUSP' })[p.inj] || String(p.inj).slice(0, 4)) + '</i>' : '') + '</b><small>' + esc(p.tm || 'FA') + (p.where ? ', ' + esc(p.where) : '') + '</small></span>' +
          '<span class="tr-n"><b>' + (p.ppg != null ? r1(p.ppg) : '–') + '</b><small>a game</small></span>' + (open ? '</button>' : '</div>'); }).join('');
      return H.back('#insights', 'Insights') + '<div class="ins team-ins">' +
        '<div class="ti-hd">' + logo(t, 'lg') + '<div><h1>' + esc(t.name) + '</h1><p class="lede">' + rec(t) + ', ' + (PO && t.seed ? 'Seed ' + t.seed : ordinal(t.stand) + ' place') + (t.mgr ? ', ' + esc(t.mgr) : '') + '</p></div></div>' +
        '<div class="ti-grid"><div class="ti-a">' + sh('insights', 'At a Glance') +
        '<div class="ti-tiles">' + tiles.map(x => '<button type="button" class="tile ti-tile" style="--c:' + x[4] + '"' + go(x[5], me) + '>' + chip(x[0], x[4]) + '<b>' + x[2] + x[3] + '</b><small>' + esc(x[1]) + '</small></button>').join('') + '</div>' +
        sh('spots', 'Position Ranks') + '<div class="card ins-spots">' + spots + '</div>' +
        sh('facts', 'Quick Facts') + '<div class="ti-facts">' + facts.map(f => '<button type="button" class="tile ti-tile fact" style="--c:' + f[4] + '"' + go(f[5], me) + '>' + chip(f[0], f[4]) + '<b>' + f[2] + '</b><small>' + esc(f[1]) + '</small><span class="t3">' + esc(f[3]) + '</span></button>').join('') + '</div>' +
        '</div><div class="ti-b">' + sh('bars', 'Week by Week') + weekBars(t) +
        sh('cal', APP ? 'Still to Play' : 'This Week', APP && hasGames ? 'Chance to win each game' : '') + '<div class="card list">' + left + '</div>' +
        (roster ? sh('rosters', 'Roster', 'Points per game this season') + '<div class="card list ins-list rs-list">' + roster + '</div>' : '') +
        '</div></div></div>';
    };

    // ---- Rankings: all the teams by one number (each team page tile and Position Ranks row opens one)
    let RK = '';
    const rankPage = (icon, color, title, rows, show, lede, mark) => H.back('#insights', 'Insights') + '<div class="ins rank-pg">' +
      '<div class="rk-hd">' + chip(icon, color) + '<div><h1>' + esc(title) + '</h1><p class="lede">' + esc(lede || 'All ' + N + ' teams, through Week ' + statLast) + '</p></div></div>' +
      '<div class="card list ins-list rk">' + rows.map(x => '<button type="button" class="ins-row' + (mark && tKey(x.t) === mark ? ' me' : '') + (H.me && tKey(x.t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(x.t)) + '"' + toTeam(x.t, RK + '|' + title) + '>' +
        '<span class="ins-rk"><b>' + x.rank + '</b></span>' + logo(x.t) + '<span class="ins-tn"><b>' + esc(short(x.t)) + '</b><small>' + rec(x.t) + '</small></span>' +
        '<span class="rk-v">' + show(x) + '</span></button>').join('') + '</div></div>';
    // highest first; teams with the same number share a place
    const ranked = (f) => { const s = teams.map(t => ({ t, n: f(t) })).sort((a, b) => b.n - a.n); return s.map(x => Object.assign({ rank: 1 + s.filter(y => y.n > x.n).length }, x)); };
    const val = (v, unit) => '<b>' + v + '</b>' + (unit ? '<small>' + esc(unit) + '</small>' : '');
    const rank = (metric, mark) => {
      RK = '#rank/' + encodeURIComponent(metric) + (mark ? '/' + encodeURIComponent(mark) : '');
      if (metric === 'eff') return rankPage('target', HUE.teal, 'Best Lineups', ranked(t => t.eff), x => val(x.n + '%'), '', mark);
      if (metric === 'highs') return rankPage('star', HUE.teal, L.whp ? 'Weekly High Points' : 'Top Scores', ranked(t => Number(t.hs) || 0), x => val(count(x.n), x.n === 1 ? 'week' : 'weeks'), 'Weeks with the league’s top score', mark);
      // (the seeds: the bracket's, or, before it's set, where each team would be seeded if the season ended today)
      if (metric === 'seed' || metric === 'pseed') { const real = metric === 'seed', sd = (t) => real ? t.seed : t.pseed;
        const rows = teams.slice().sort((a, b) => (sd(a) || 99) - (sd(b) || 99) || a.stand - b.stand).map(t => ({ t, n: sd(t), rank: sd(t) || '–' }));
        return rankPage(real ? 'bracket' : 'order', HUE.violet, real ? 'Playoff Seeds' : 'Projected Seeds', rows, x => val(x.n ? ordinal(x.n) : 'Out'), real ? '' : 'If the season ended today', mark); }
      if (metric === 'best') return rankPage('up', HUE.green, 'Best Week', ranked(t => Math.max(...t.weeks)), x => val(r1(x.n), 'Week ' + L.weeks[x.t.weeks.indexOf(x.n)]), '', mark);
      if (metric === 'worst') return rankPage('down', HUE.coral, 'Worst Week', ranked(t => Math.min(...t.weeks)), x => val(r1(x.n), 'Week ' + L.weeks[x.t.weeks.indexOf(x.n)]), '', mark);
      if (metric === 'last3') return rankPage('pulse', HUE.gold, 'Last 3 Weeks', ranked(t => t.last3), x => val(r1(x.n), 'a week'), '', mark);
      if (metric === 'xw') return rankPage('scale', HUE.violet, 'Expected Wins', ranked(t => t.ew), x => val(r1(x.n), x.t.w + (x.t.w === 1 ? ' actual win' : ' actual wins')), '', mark);
      if (metric === 'bench') return rankPage('bench', HUE.teal, 'Left on Bench', ranked(t => t.leftTot), x => val(r1(x.n), 'points'), '', mark);
      if (metric === 'sd') return rankPage('meter', HUE.teal, 'Week to Week', ranked(t => t.sd), x => val('±' + r1(x.n), 'typical swing'), '', mark);
      const c = slotCols.concat([{ key: 'bench', label: 'Bench' }]).filter(x => 'spot-' + x.key === metric)[0];
      if (c) { const rows = teams.slice().sort((a, b) => a.colRank[c.key] - b.colRank[c.key] || b.cols[c.key] - a.cols[c.key]).map(t => ({ t, n: t.cols[c.key], rank: t.colRank[c.key] }));
        return rankPage('spots', HUE.gold, c.label + ' Ranks', rows, x => '<span class="hm ' + heat(x.rank) + '">' + x.n + '</span>', 'All ' + N + ' teams', mark); }
      return '';
    };

    // ---- A player's insights
    const playerPage = (P) => {
      const g = P.weekly, mx = Math.max(1, ...g.map(x => Math.max(x.a || 0, x.p || 0))) * 1.08, trend = P.last3 - P.ppg, ptm = byId[String(P.team)] || teams.filter(x => x.name === P.team)[0];
      // (Best Week: the player's highest score this season)
      const hi = g.filter(x => x.a != null && !x.bye && !x.out).reduce((m, x) => Math.max(m, x.a), -Infinity);
      const tiles = [
        ['pulse', 'Per Game', r1(P.ppg), '', HUE.gold], ['up', 'Last 3 Weeks', r1(P.last3), trend >= 0 ? '<em class="up">' + svg('up') + '</em>' : '<em class="dn">' + svg('down') + '</em>', HUE.coral],
        ['flame', 'Boom Weeks', P.boom + '%', '', HUE.coral], ['snow', 'Bust Weeks', P.bust + '%', '', HUE.blue],
        ['target', 'Beat Projection', P.beat + '%', '', HUE.green], ['star', 'Best Week', isFinite(hi) ? r1(hi) : '–', '', HUE.violet]
      ];
      const bars = '<div class="card ins-chart"><div class="wk-bars pl">' + g.map(x => x.bye || x.out ? '<div class="wb bye"><span class="wb-c"><span class="wb-v" style="bottom:0">' + (x.bye ? 'Bye' : 'Out') + '</span></span><span class="wb-x">' + x.w + '</span></div>'
        : '<div class="wb" title="Week ' + x.w + ': ' + (x.a == null ? '–' : r1(x.a)) + ' (projected ' + (x.p == null ? '–' : r1(x.p)) + ')"><span class="wb-c"><i class="' + (x.a != null && x.p != null && x.a >= x.p ? 'w' : 'l') + '" style="height:' + ((x.a || 0) / mx * 100) + '%"></i>' + (x.p != null ? '<em class="pj" style="bottom:' + (x.p / mx * 100) + '%"></em>' : '') + '<span class="wb-v" style="bottom:' + lab((x.a || 0) / mx * 100, x.p != null ? x.p / mx * 100 : null) + '%">' + (x.a == null ? '–' : Math.round(x.a)) + '</span></span><span class="wb-x">' + x.w + '</span></div>').join('') + '</div>' +
        '<div class="ins-key"><span><i class="w"></i>Beat projection</span><span><i class="l"></i>Missed</span><span><em class="pj"></em>Projected</span></div></div>';
      const cv = Math.max(0, Math.min(100, P.cv / 80 * 100));
      // (the best free agent who can play this week; for a free agent, the best other one)
      const vs = APP ? (P.repl ? 'The best ' + (P.team ? '' : 'other ') + 'free agent ' + P.pos + ', ' + esc(P.repl) + ', scores ' + r1(P.replPpg) + ' a game.' : '') : 'The average starting ' + P.pos + ' in the league scores ' + r1(P.avgStarter) + ' a game.';
      // (a defense: its NFL team's logo for the picture, and the league's own name for defenses)
      const def = /DEF|DST|D\/ST/.test(P.pos || ''), photo = def ? (P.tm ? H.nfl(P.tm) : '') : H.photo(P.id), nfl = !def && P.tm ? H.nfl(P.tm) : '';
      const pname = def ? String(P.name || '').replace(/\s*D\/ST$/, '') + ' ' + DST : P.name;
      return (H.playerBack ? H.playerBack(P) : H.back('#insights', 'Insights')) + '<div class="ins pl-ins">' +
        '<div class="pl-hd">' + (photo ? '<img class="pl-ph' + (def ? ' def' : '') + '" alt="" src="' + esc(photo) + '">' : '') + '<div><h1>' + esc(pname) + (nfl ? '<img class="nfl" alt="" src="' + esc(nfl) + '">' : '') + '</h1><p class="lede">' + ptag(P.pos) + (P.posRank ? ' ' + ordinal(P.posRank) + ' in points per game' : '') + (ptm ? '<br>' + esc(ptm.name) : '') + '</p></div></div>' +
        '<div class="ti-grid"><div class="ti-a">' + sh('insights', 'At a Glance') +
        '<div class="ti-tiles six">' + tiles.map(x => '<div class="tile ti-tile" style="--c:' + x[4] + '">' + chip(x[0], x[4]) + '<b>' + x[2] + x[3] + '</b><small>' + esc(x[1]) + '</small></div>').join('') + '</div>' +
        sh('meter', 'Steady or Streaky') + '<div class="card ins-cv"><div class="cv-track"><i style="left:' + cv + '%"></i></div><div class="cv-l"><span>Steady</span><span>Streaky</span></div><p>Scores swing about ' + P.cv + '% from week to week.</p></div>' +
        sh('cal', 'Rest of Season') + '<div class="card ins-ros"><div class="ros-n"><b>' + r1(P.ros) + '</b><small>' + (APP && !PO ? 'projected points left in the regular season' : 'projected points left this season') + '</small></div>' +
        '<p class="ros-s">' + (P.proj ? 'Projected ' + r1(P.proj) + ' this week.' : '<span class="iw">Out</span> this week.') + ' ' + vs + '</p></div>' +
        '</div><div class="ti-b">' + sh('bars', 'Week by Week') + bars + '</div></div></div>';
    };
    return { insights: insightsPage, team: (k) => byId[String(k)] ? teamPage(byId[String(k)]) : '', rank, player: playerPage, panel, byId };
  };

  // the Insights tabs switch right on the page (the tab is kept for the next time the page is drawn)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ins-tab]');
    if (!b) return;
    const root = b.closest('.ins'), name = b.getAttribute('data-ins-tab');
    if (!root) return;
    TAB = name;
    root.querySelectorAll('[data-ins-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    root.querySelectorAll('.ins-p').forEach(p => { p.hidden = p.getAttribute('data-panel') !== name; });
    const p = root.querySelector('.ins-p[data-panel="' + name + '"]');
    if (p && !p.innerHTML && window.INS.panelFor) p.innerHTML = window.INS.panelFor(name);
    if (window.INS.onTab) window.INS.onTab(root);
  });
  // ---- On a computer (1100 pixels wide or more): the page, with a column of smaller cards beside it, so what goes with
  // the page stays in view and there's less going back and forth. Each site picks the cards for each of its pages;
  // H.link(route, from) makes a card's links (the way back included), H.logo(t) a team's picture, and H.pages names the
  // pages a card's See All opens. A card: an icon and a title, a few rows, and a link to its own page.
  const desk = (() => {
    const mq = window.matchMedia ? window.matchMedia('(min-width:1100px)') : null;
    const n1 = (x) => (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    // (o.head: a heading over the numbers at the right, the numbers centered under it)
    const card = (o) => '<section class="card dk-card' + (o.head ? ' dk-cv' : '') + '"' + (o.id ? ' data-dk="' + esc(o.id) + '"' : '') + '><div class="dk-h">' + chip(o.icon, o.color || HUE.gold) + '<h3>' + esc(o.title) + '</h3>' +
      (o.all ? '<a class="dk-all"' + o.all + '>' + esc(o.allLabel || 'See All') + '</a>' : '') + '</div>' + (o.note ? '<p class="dk-note">' + esc(o.note) + '</p>' : '') +
      (o.head ? '<div class="dk-hd"><span></span><span></span><span>' + esc(o.head) + '</span></div>' : '') +
      '<div class="dk-rows">' + (o.rows && o.rows.filter(Boolean).length ? o.rows.join('') : '<p class="dk-none">' + esc(o.none || 'Nothing yet') + '</p>') + '</div></section>';
    // a row: a rank, a picture, a name over a smaller line, and a number (over a smaller word) at the right
    const row = (o) => { const tag = o.link ? 'a' : 'div', rk = o.rank != null && o.rank !== '';
      return '<' + tag + ' class="dk-row' + (rk ? ' has-rk' : '') + (o.cls ? ' ' + o.cls : '') + '"' + (o.link || '') + '>' + (rk ? '<span class="dk-rk">' + esc(o.rank) + '</span>' : '') +
        '<span class="dk-pic">' + (o.pic || '') + '</span><span class="dk-tn"><b>' + esc(o.name) + '</b>' + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</span>' +
        '<span class="dk-v">' + (o.val != null ? '<b>' + o.val + '</b>' : '') + (o.vsub ? '<small>' + esc(o.vsub) + '</small>' : '') + '</span></' + tag + '>'; };
    // the cards any site can show, from Insights' numbers (I)
    const cards = (I, H, from) => {
      const L = I.league, teams = I.teams, CH = L.champ || 'Championship', PO = !!L.po, TPL = !!L.tp;
      const link = (r) => H.link(r, from), toTeam = (t) => link('#ti/' + encodeURIComponent(String(t.id))), logo = (t) => H.logo(t);
      const rec = (t) => t.w + '-' + t.l + (t.tie ? '-' + t.tie : '');
      // (weeks with the league's top score: the site's own count, or worked out from the weekly scores)
      const highs = (t) => { if (t.hs != null) return t.hs; let c = 0; L.weeks.forEach((w, i) => { const mx = Math.max(...teams.map(x => x.weeks[i] || 0)); if (mx > 0 && t.weeks[i] === mx) c++; }); return c; };
      const move = (t) => { const d = t.start == null ? 0 : t.start - t.power; return d > 0 ? '<span class="mv up" title="Up ' + d + ' since the draft">' + svg('up') + d + '</span>' : d < 0 ? '<span class="mv dn" title="Down ' + (-d) + ' since the draft">' + svg('down') + (-d) + '</span>' : '<span class="mv">–</span>'; };
      return {
        points: (n) => { const s = teams.slice().sort((a, b) => b.tpTotal - a.tpTotal).slice(0, n || 5);
          return card({ id: 'points', icon: 'bars', color: HUE.blue, title: 'Total Points', all: link(H.pages.points), rows: s.map((t, i) => row({ link: toTeam(t), rank: i + 1, pic: logo(t), name: t.name, sub: i ? n1(s[0].tpTotal - t.tpTotal) + ' behind' : 'Leader', val: n1(t.tpTotal) })) }); },
        standings: (n) => { const s = teams.slice().sort((a, b) => a.stand - b.stand).slice(0, n || 8);
          return card({ id: 'standings', icon: 'order', color: HUE.violet, title: 'Standings', all: link(H.pages.standings), rows: s.map(t => row({ link: toTeam(t), rank: t.stand, pic: logo(t), name: t.name, sub: n1(t.pf) + ' points', val: rec(t) })) }); },
        power: (n) => { const s = teams.slice().sort((a, b) => a.power - b.power).slice(0, n || 5);
          return card({ id: 'power', icon: 'power', color: HUE.gold, title: 'Power Rankings', all: link(H.pages.power), rows: s.map(t => row({ link: toTeam(t), rank: t.power, pic: logo(t), name: t.name, sub: rec(t) + ', ' + r1(t.avg) + ' a week', val: move(t) })) }); },
        odds: (n) => {
          if (PO) { const s = teams.filter(t => t.status && t.status.st === 'alive').sort((a, b) => b.champ - a.champ || (a.seed || 99) - (b.seed || 99));
            return card({ id: 'odds', icon: 'odds', color: HUE.green, title: CH + ' Odds', all: link(H.pages.odds), none: 'No team left', rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: 'Seed ' + t.seed, val: pct(t.champ) })) }); }
          const s = teams.slice().sort((a, b) => b.odds - a.odds || b.projW - a.projW).slice(0, n || 8);
          return card({ id: 'odds', icon: 'odds', color: HUE.green, title: 'Playoff Odds', all: link(H.pages.odds), rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: rec(t), val: pct(t.odds) })) }); },
        tpOdds: (n) => { if (!TPL) return ''; const s = teams.slice().sort((a, b) => b.tp - a.tp || b.tpTotal - a.tpTotal).slice(0, n || 5);
          return card({ id: 'tpodds', icon: 'bars', color: HUE.blue, title: 'Total Points Odds', all: link(H.pages.odds), rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: n1(t.tpTotal) + ' points', val: pct(t.tp) })) }); },
        highs: (n) => { const s = teams.map(t => ({ t, c: highs(t) })).filter(x => x.c > 0).sort((a, b) => b.c - a.c || b.t.tpTotal - a.t.tpTotal).slice(0, n || 5);
          return card({ id: 'highs', icon: 'star', color: HUE.teal, title: 'Weekly High Points', note: 'Weeks with the league’s top score', rows: s.map(x => row({ link: toTeam(x.t), pic: logo(x.t), name: x.t.name, sub: rec(x.t), val: String(x.c), vsub: x.c === 1 ? 'week' : 'weeks' })) }); },
        trend: (n) => { const rs = (H.trend ? H.trend() : []).slice(0, n || 5);
          return card({ id: 'trend', icon: 'flame', color: HUE.coral, title: 'Trending', all: link(H.pages.trend), none: 'Nothing trending right now', rows: rs.map((x, i) => {
            const open = x.id && (!H.hasPlayer || H.hasPlayer(x.id)), pic = x.def ? H.nfl(x.team) : x.id ? H.photo(x.id) : '';
            return row({ link: x.id && H.card ? H.card(x) : open ? link('#pi/' + encodeURIComponent(x.id)) : '', rank: i + 1, pic: pic ? '<img class="dk-ph' + (x.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="dk-ph"></span>',
              name: x.def ? x.name.replace(/^.* /, '') + ' ' + (H.dst || 'D/ST') : x.name, sub: ptag(x.def ? H.dst || 'D/ST' : x.pos || '') + ' ' + esc(x.team || 'FA'), val: kfmt(x.count), vsub: 'adds' }); }) }); }
      };
    };
    // the column starts level with the page's first card (not its heading), and stays in view as the page scrolls only
    // when all of it fits in the window (under the header). (Something as wide as the page and the column together,
    // .dk-wide, comes before the column: it starts beside the first card under it.)
    const fit = (side) => {
      if (!side || !side.parentNode) return;
      const main = side.parentNode.querySelector('main'), view = main && (main.querySelector('[data-view]:not([hidden])') || main);
      const first = view ? [].find.call(view.querySelectorAll('.card, .tile, .tbl-wrap'), el => !el.closest('.dk-side') && !el.closest('.dk-wide') && el.getBoundingClientRect().height > 0) : null;
      const off = first ? Math.max(0, Math.round(first.getBoundingClientRect().top - main.getBoundingClientRect().top)) : 22;
      if (side.style.marginTop !== off + 'px') side.style.marginTop = off + 'px';
      side.classList.toggle('stick', side.offsetHeight + 88 <= window.innerHeight);
    };
    return { on: () => !!(mq && mq.matches), mq, card, row, n1, cards, fit };
  })();
  window.INS = { IC, svg, chip, ptag, HUE, esc, r1, sgn, pct, chance, ordinal, build, trail, desk, tab: () => TAB, setTab: (t) => { TAB = t; } };
})();

;
// Insights and the new look inside the app. The pages: #league/insights (and /<tab>/<team> to open a tab with a team
// marked), #league/ti/<team>, #league/rank/<what>/<team>, #league/pi/<player>. The ways in: More (League when signed
// out), My Team and a team's page, a matchup's teams, and the player card. The numbers come from the league's server
// (insights, player, trending: worked out there and kept a while); a page draws again when they arrive.
(function () {
  'use strict';
  const APP = window.APP, INS = window.INS;
  if (!APP || !INS) return;
  const esc = INS.esc, svg = INS.svg, chip = INS.chip;
  const R = (route) => String(route || '').replace(/^#(insights|ti|rank|pi)(?=\/|$)/, '#league/$1');
  const fromAttr = (from) => { if (!from) return ''; const i = from.indexOf('|'); return ' data-from="' + esc(R(from.slice(0, i)) + from.slice(i)) + '"'; };

  // ---- The numbers, from the league's server: the last ones stay on the page while newer ones come (a league that
  // changes gets new ones), and a failed try waits a minute before the next
  const store = { ins: null, key: '', busy: false, done: false, errAt: 0, players: {}, pbusy: {}, trend: null, tbusy: false, terrAt: 0 };
  const keyNow = () => { const b = APP.state.boot; return b ? b.at + ':' + ((b.week || {}).current || '') : ''; };
  // (Insights is on while the season is: once its first week is over, until the season ends)
  const insOn = () => { const b = APP.state.boot || {}; return !!(b.week && b.week.shown) && Object.keys(b.finals || {}).some(w => b.finals[w]); };
  APP.insightsOn = insOn;
  const data = () => {
    if (!insOn()) return null;
    const k = keyNow();
    if ((!store.done || store.key !== k) && !store.busy && Date.now() - store.errAt > 60000) {
      store.busy = true;
      APP.api('insights').then(r => { store.ins = r.ins || null; store.key = k; store.done = true; })
        .catch(() => { store.errAt = Date.now(); }).then(() => { store.busy = false; APP.render(); });
    }
    return store.ins;
  };
  // one player's page: { d } once it's here (d is null when there's nothing for them), { err } when it couldn't load
  // (tried again 15 seconds later, keeping any older numbers meanwhile), nothing while it's on its way
  const playerData = (pid) => {
    const k = keyNow(), p = store.players[pid];
    if ((!p || p.key !== k) && !store.pbusy[pid] && !(p && p.err && Date.now() - p.at < 15000)) {
      store.pbusy[pid] = true;
      APP.api('player', { id: Number(pid) }).then(r => { store.players[pid] = { d: r.player || null, key: k }; })
        .catch(() => { store.players[pid] = { d: p ? p.d : undefined, key: p ? p.key : '', err: true, at: Date.now() };
          setTimeout(() => { if (/^#league\/pi\//.test(location.hash)) APP.render(); }, 15500); })
        .then(() => { delete store.pbusy[pid]; APP.render(); });
    }
    return store.players[pid];
  };

  // ---- Trending: Sleeper's most-added players in the last day (the server matches them to the league's players);
  // each row says whose team has them
  const trendRows = () => {
    if (!store.trend && !store.tbusy && Date.now() - store.terrAt > 60000) {
      store.tbusy = true;
      APP.api('trending').then(r => { store.trend = r.trend || []; }).catch(() => { store.terrAt = Date.now(); }).then(() => { store.tbusy = false; APP.render(); });
    }
    const owner = {}, ro = (APP.state.boot || {}).rosters || {}; Object.keys(ro).forEach(t => (ro[t] || []).forEach(e => { owner[e.id] = t; }));
    return (store.trend || []).slice(0, 15).map(x => Object.assign({}, x, { def: x.pos === 'DEF', owner: x.id ? owner[x.id] || owner[Number(x.id)] || null : null }));
  };

  // (Sleeper's injury words as the app's tags)
  const TINJ = { Questionable: 'Q', Doubtful: 'D', Out: 'O', 'Injured Reserve': 'IR', IR: 'IR', Suspended: 'SSPD', PUP: 'O' };
  // ---- This site, for the pages
  const gameRoute = (k) => { const g = ((APP.state.boot || {}).games || []).filter(x => x.a === k || x.b === k)[0]; return g ? '#m/' + g.a + '/' + g.b : ''; };
  const host = () => ({
    app: true, me: APP.myTeam() || '', dst: (APP.settings().display || {}).dstLabel || 'D/ST',
    logo: (t, size) => size === 'lg' ? APP.logo(t.id).replace(/class="tl( md)?/, 'class="tl lg') : APP.logo(t.id, 'sm'),
    photo: (id) => APP.photoUrl({ id: Number(id), pos: '', tm: '' }) || '',
    nfl: (tm) => APP.nflSrc(tm),
    go: (route, from) => ' data-go="' + esc(R(route)) + '"' + fromAttr(from),
    back: (href, label) => APP.back(R(href), label),
    home: APP.visitor() ? ['#league', 'League'] : ['#more', 'More'],
    game: gameRoute, trend: trendRows, trendBusy: () => !store.trend && store.tbusy,
    // (a Trending player opens their player card, signed in or not; the card leads to their insights. Someone the app
    // hasn't seen yet, like a free agent, shows their name, position, and NFL team while the card looks up the rest.)
    card: (x) => {
      const id = Number(x.id), b = APP.state.boot || {};
      // (a defense as ESPN names it, like "Commanders D/ST")
      if (id && !(b.players || {})[id]) { const xp = APP.state.extraPlayers = APP.state.extraPlayers || {}; xp[id] = Object.assign({ n: x.def ? String(x.name || '').replace(/^.* /, '') + ' D/ST' : x.name, pos: x.def ? 'DST' : x.pos, tm: x.team || 'FA', inj: TINJ[x.inj] || '' }, xp[id] || {}); }
      return ' data-act="card" data-id="' + esc(x.id) + '" role="button" tabindex="0"';
    },
    // a team's roster: every player, by position, best first (points per game this season)
    roster: (k) => { const ppg = (data() || {}).ppg || {}, ORD = { QB: 0, RB: 1, WR: 2, TE: 3, K: 4 }, dst = (APP.settings().display || {}).dstLabel || 'D/ST';
      return (((APP.state.boot || {}).rosters || {})[k] || []).map(e => { const pl = APP.player(e.id), def = /D\/ST|DEF|DST/.test(pl.pos || '');
        return { id: e.id, def, name: String(pl.n || '').replace(/D\/ST/g, dst), pos: def ? dst : pl.pos, tm: pl.tm, inj: e.slot === 'IR' ? '' : pl.inj, ppg: ppg[e.id] != null ? ppg[e.id] : null, where: e.slot === 'IR' ? 'IR' : '' }; })
        .sort((a, b) => (a.def ? 5 : a.pos in ORD ? ORD[a.pos] : 9) - (b.def ? 5 : b.pos in ORD ? ORD[b.pos] : 9) || (b.ppg || 0) - (a.ppg || 0)); },
    // (a player's page needs their games: anyone on a roster, or a Trending player the league has stats for)
    hasPlayer: (id) => { const ro = (APP.state.boot || {}).rosters || {}, k = String(id);
      return !!id && (Object.keys(ro).some(t => (ro[t] || []).some(e => String(e.id) === k)) || (store.trend || []).some(x => String(x.id) === k && x.has)); },
    playerBack: (P) => '<a class="back" href="#" data-act="insCardBack" data-id="' + esc(P.id) + '">' + APP.icon('back') + 'Player Card</a>'
  });
  // (while the numbers are on their way, or when there aren't any yet: a line saying so, under the way back)
  const note = (back, what) => back + '<div class="card"><p class="faint" style="padding:16px 14px;margin:0">' + esc(what) + '</p></div>';
  const page = (fn, back) => {
    const I = data();
    if (!I) return note(back || APP.back(R('#insights'), 'Insights'), !insOn() ? (((APP.state.boot || {}).week || {}).shown || (APP.state.boot || {}).preseason ? 'Insights start once the first week is played.' : 'Insights are back once next season’s first week is played.') :
      store.done ? 'Insights start once the first week is played.' : store.errAt ? 'Insights couldn’t load just now. Try again in a minute.' : 'Working out the numbers…');
    try { const P = INS.build(I, host()); INS.panelFor = P.panel; return fn(P); }
    catch (e) { console.error(e); return '<div class="err">Insights had a problem: ' + esc(e.message) + '</div>'; }
  };
  const views = {
    insights: (tab, mark) => page(P => P.insights(tab, mark), APP.back(host().home[0], host().home[1])),
    ti: (k) => page(P => P.team(k) || '<div class="err">There’s no team like that.</div>'),
    rank: (metric, mark) => page(P => P.rank(metric, mark)),
    pi: (pid) => { const x = playerData(pid), d = x && x.d, back = INS.trail.back() ? APP.back('#', '') : '<a class="back" href="#" data-act="insCardBack" data-id="' + esc(pid) + '">' + APP.icon('back') + 'Player Card</a>';
      if (d) return page(P => P.player(d));
      if (x && x.err) return note(back, 'Insights couldn’t load just now. Trying again in a few seconds.');
      if (!x || d === undefined) return note(back, 'Working out the numbers…');
      return note(back, 'No insights for this player yet.'); }
  };
  // ---- The way back (INS.trail): every back link goes to the page you were just on, along the trail of pages that led
  // here. A link that says where it's from adds to it; a back link along it, or the browser's back button, steps back.
  document.addEventListener('click', (e) => {
    const g = e.target.closest && e.target.closest('[data-go]');
    if (g) { INS.trail.forward(g.getAttribute('data-go'), g.getAttribute('data-from')); return; }
    const bk = e.target.closest && e.target.closest('a.back');
    if (bk) INS.trail.backClick(bk.getAttribute('href'));
  }, true);
  window.addEventListener('hashchange', () => { if (INS.trail.arrived()) INS.trail.patch(document.querySelector('main#main')); });
  const back0 = APP.back;
  APP.back = (href, label) => { const t = INS.trail.back(); return t ? back0(t.h, t.l) : back0(href, label); };
  const leagueView = APP.views.league;
  APP.views.league = function (sub) { const v = views[sub]; return v ? v.apply(null, [].slice.call(arguments, 1)) : leagueView.apply(null, arguments); };
  // back from a player's insights: the page you were on, with the player card open again
  APP.actions.insCardBack = (el) => {
    const id = el.getAttribute('data-id');
    const reopen = () => { window.removeEventListener('hashchange', reopen); setTimeout(() => APP.openCard(id), 40); };
    window.addEventListener('hashchange', reopen); history.back();
  };

  // ---- The player card: a way into the player's insights
  let pcId = null;
  const cardButton = () => {
    const el = document.getElementById('pcard'), tiles = el && el.querySelector('.pc-tiles');
    // (only while Insights are on, and for a player who has a page: anyone on a roster, or a Trending player the league
    // has games for)
    if (!tiles || el.querySelector('.pc-ins') || pcId == null || !insOn() || !host().hasPlayer(pcId)) return;
    tiles.insertAdjacentHTML('afterend', '<button type="button" class="pc-ins" data-go="#league/pi/' + esc(pcId) + '">' + svg('insights') + '<span>Insights<br><small>Trends, boom and bust weeks, and value</small></span>' + APP.icon('chev', 'go') + '</button>');
  };
  const openCard = APP.openCard, refreshCard = APP.refreshCard;
  APP.openCard = (id, from) => { pcId = Number(id); openCard(id, from); cardButton(); };
  APP.refreshCard = () => { refreshCard(); cardButton(); };

  // ---- The new look on every page: icons for menus, headings, tiles, and buttons; a color for each position; and the
  // ways into Insights
  const HUE = ['var(--gold)', '#2bb3a0', '#4f8ef7', '#9b7cf2', '#ef7b62', '#3fbf7f', '#8a9bb0', '#e86fa4'];
  // (each menu item's icon and color: the Playoff Bracket purple like League History, Keepers yellow)
  const MENU = [[/insights/, 'insights', 0], [/past|#week$/, 'week', 2], [/messages/, 'messages', 1], [/activity/, 'activity', 4], [/trades/, 'trades', 3], [/keepers/, 'keep', 0],
    [/money/, 'money', 5], [/draft/, 'draft', 6], [/rules/, 'rules', 2], [/history/, 'history', 3], [/settings/, 'gear', 6], [/install/, 'phone', 1], [/feedback/, 'question', 7], [/commish/, 'shield', 4], [/playoffs/, 'bracket', 3]];
  const SH = [[/^Starters/, 'spots', 0], [/^Bench/, 'bench', 6], [/^Top Scores/, 'flame', 4], [/^Matchups?$/, 'week', 2], [/^Score Details/, 'bars', 1], [/^Injur/, 'facts', 4]];
  const HINT = /^(Tap a spot|Sorted by|Click matchup|Tap a matchup|Tap a team)/i;
  const POS = (t) => { t = t.trim().toUpperCase(); return /^QB/.test(t) ? 'QB' : /^RB/.test(t) ? 'RB' : /^WR/.test(t) ? 'WR' : /^TE/.test(t) ? 'TE' : /FLEX|^OP|W\/R|R\/W/.test(t) ? 'FLEX' : /^K$/.test(t) ? 'K' : /DEF|D\/ST|DST/.test(t) ? 'DEF' : ''; };
  const insLink = (team) => '<a class="ins-link" data-ins-link href="#league/ti/' + esc(team) + '" data-go="#league/ti/' + esc(team) + '" data-from="' + esc(location.hash || '#team') + '|' + esc(APP.route().name === 'team' ? 'My Team' : APP.team(team).name) + '">' +
    chip('insights', HUE[0]) + '<span class="il-t"><b>Team Insights</b><small>Power rank, odds, and how the roster stacks up</small></span>' + APP.icon('chev', 'go') + '</a>';
  const enhance = () => {
    const main = document.querySelector('main#main'); if (!main) return;
    const r = APP.route(), sub = r.name === 'league' ? r.args[0] || '' : '';
    // the menu: an icon for every page
    if (r.name === 'more' || (r.name === 'league' && !sub)) {
      main.querySelectorAll('.card.list a.item:not(.has-mi)').forEach(a => { const h = a.getAttribute('href') || ''; const m = MENU.filter(x => x[0].test(h))[0] || [0, 'chev', 6]; a.classList.add('has-mi'); a.insertAdjacentHTML('afterbegin', chip(m[1], HUE[m[2]], 'mi')); });
    }
    // My Team and a team's own page: Team Insights under the team's tiles (or its name)
    if ((r.name === 'team' || r.name === 'teamview') && !main.querySelector('[data-ins-link]')) {
      const team = r.name === 'team' ? APP.myTeam() : r.args[0];
      const at = main.querySelector('.tgrid') || main.querySelector('.th2, .th');
      if (team && at && insOn()) at.insertAdjacentHTML('afterend', insLink(team));
    }
    // (a week with no lineup to set has nothing beside the tiles: the two tiles sit side by side)
    main.querySelectorAll('.tgrid > span:empty').forEach(x => x.remove());
    // My Team's tiles and buttons get icons
    main.querySelectorAll('.tgrid .tile:not(.has-ti)').forEach(t => { const x = t.textContent; const n = /Claim/i.test(x) ? 'inbox' : /Priority|Budget/i.test(x) ? 'order' : null; if (n) { t.classList.add('has-ti'); t.insertAdjacentHTML('afterbegin', chip(n, /Claim/i.test(x) ? HUE[1] : HUE[2], 'ti-ic')); } });
    main.querySelectorAll('.btn:not([data-bi])').forEach(b => { b.setAttribute('data-bi', ''); if (/Best Lineup/.test(b.textContent)) b.insertAdjacentHTML('afterbegin', svg('wand', 'bi')); else if (/Stand-In/.test(b.textContent)) b.insertAdjacentHTML('afterbegin', svg('person', 'bi')); });
    // every position its own color, everywhere a position is shown as a pill (the bench has none)
    document.querySelectorAll('.spot:not([data-pc-done])').forEach(s => { s.setAttribute('data-pc-done', ''); const p = POS(s.textContent); if (p) s.classList.add('p-' + p); });
    // headings get a small icon; how-to lines go (the icon carries it)
    main.querySelectorAll('h2, h3').forEach(h => { if (h.querySelector('.ic') || h.closest('.ins')) return; const m = SH.filter(x => x[0].test(h.textContent.trim()))[0]; if (m) { h.insertAdjacentHTML('afterbegin', chip(m[1], HUE[m[2]], 'shi')); h.classList.add('has-shi'); } });
    main.querySelectorAll('p.sub, .sub, .lede').forEach(p => { if (HINT.test(p.textContent.trim())) p.classList.add('hint'); });
    // a matchup: each team's picture and name open its insights
    if ((r.name === 'm' || r.name === 'wm') && insOn()) {
      const ids = r.name === 'm' ? r.args.slice(0, 2) : r.args.slice(1, 3);
      main.querySelectorAll('.mh-side').forEach((sd, i) => { const k = ids[i]; if (!k) return; [sd.querySelector('.tl'), sd.querySelector('.tn')].forEach(el => { if (el && !el.hasAttribute('data-go')) { el.setAttribute('data-go', '#league/ti/' + k); el.setAttribute('data-from', location.hash + '|Matchup'); el.classList.add('ins-tap'); } }); });
    }
    // (on a computer, the side column stays in view only when it fits the window)
    INS.desk.fit(document.querySelector('.dk-side'));
    // Insights opened on a tab with a team: that team's row is marked
    if (sub === 'insights' && r.args[2]) main.querySelectorAll('.ins-row[data-team="' + CSS.escape(r.args[2]) + '"]').forEach(x => x.classList.add('me'));
  };
  // ---- On a computer: the page with a column of smaller cards beside it (INS.desk), drawn with the page. This Week:
  // your game, the title odds (the standings before the playoffs), and Total Points. My Team: the team's insights at a
  // glance, the waiver order, and the team's latest moves. Players: Trending and your roster. Standings: Total Points,
  // the Power Rankings, and the odds. Total Points: the standings, the Total Points odds (or the odds), and the Power
  // Rankings. The bracket: the odds, Total Points, and the Power Rankings, beside the list under the bracket (the
  // bracket itself takes the whole width). A matchup: the week's games and Total Points. (Insights' own pages already
  // use the width.)
  const LHC = window.LH, U = LHC && LHC.util;
  const deskLink = (route, from) => { const r = R(route); return ' href="' + esc(r) + '" data-go="' + esc(r) + '"' + fromAttr(from); };
  const pts = (x) => APP.pts(Number(x) || 0);
  const gamesCard = (from) => {
    const B = APP.state.boot, wk = (B.week || {}).shown || (B.week || {}).current, r = APP.route(), open = r.name === 'm' ? r.args.slice(0, 2) : [];
    const side = (t) => { const x = (B.scores || {})[t] || {}, a = Number(x.actual) || 0;
      return '<span class="dk-gt"><span class="dk-pic">' + APP.logo(t, 'sm') + '</span><b>' + esc(APP.team(t).name) + '</b><em>' + (a > 0 || x.done ? pts(a) : '<small>Proj.</small> ' + pts(x.proj)) + '</em></span>'; };
    return INS.desk.card({ id: 'games', icon: 'week', color: HUE[2], title: 'Week ' + wk + ' Games', all: deskLink('#home', from), allLabel: 'This Week',
      rows: (APP.orderedGames ? APP.orderedGames() : (B.games || [])).map(g => '<a class="dk-game' + (open.indexOf(g.a) > -1 && open.indexOf(g.b) > -1 ? ' cur' : '') + '"' + deskLink('#m/' + g.a + '/' + g.b, from) + '>' + side(g.a) + side(g.b) + '</a>') });
  };
  // (your matchup: both teams, each opening the matchup)
  const myGameCard = (from) => {
    const B = APP.state.boot, me = APP.myTeam(), g = (B.games || []).filter(x => x.a === me || x.b === me)[0], to = g ? deskLink('#m/' + g.a + '/' + g.b, from) : '';
    const line = (t) => { const x = (B.scores || {})[t] || {}; return INS.desk.row({ link: to, pic: APP.logo(t, 'sm'), name: APP.team(t).name, sub: 'Proj. ' + pts(x.proj), val: pts(x.actual) }); };
    return INS.desk.card({ id: 'mine', icon: 'week', color: HUE[2], title: 'Your Matchup', none: 'No game for your team this week', rows: g ? [line(me), line(g.a === me ? g.b : g.a)] : [] });
  };
  const glanceCard = (I, from) => {
    const me = APP.myTeam(), t = I.teams.filter(x => String(x.id) === String(me))[0]; if (!t) return '';
    const L = I.league, PO = !!L.po, CH = L.champ || 'Championship', ic = (n, c) => INS.chip(n, c), to = deskLink('#ti/' + encodeURIComponent(me), from);
    const rows = [INS.desk.row({ link: to, pic: ic('power', HUE[0]), name: 'Power Rank', val: INS.ordinal(t.power) }),
      INS.desk.row({ link: to, pic: ic('odds', HUE[5]), name: PO ? CH + ' Odds' : 'Playoff Odds', val: INS.pct(PO ? t.champ : t.odds) }),
      PO && L.tp ? INS.desk.row({ link: to, pic: ic('bars', HUE[2]), name: 'Total Points Odds', val: INS.pct(t.tp) }) : INS.desk.row({ link: to, pic: ic('clover', HUE[3]), name: 'Luck', val: INS.sgn(t.luck), vsub: 'wins' }),
      INS.desk.row({ link: to, pic: ic('target', HUE[1]), name: 'Best Lineups', val: t.eff + '%' })];
    return INS.desk.card({ id: 'glance', icon: 'insights', color: HUE[0], title: 'Team Insights', all: to, allLabel: 'See All', rows });
  };
  const waiversCard = (from) => {
    const B = APP.state.boot, s = APP.settings(), ids = (B.order || []).filter(id => APP.team(id));
    if (B.faab || !ids.length || APP.onEspn()) return '';
    const p = U.et(LHC.moves.nextRun(s, Date.now())), h = s.waivers.hour, hr = (h % 12 || 12) + ' ' + (h < 12 ? 'AM' : 'PM');
    return INS.desk.card({ id: 'waivers', icon: 'order', color: HUE[2], title: 'Waiver Order', note: 'Next run ' + U.DOW[p.dow] + ' at ' + hr + ' Eastern',
      rows: ids.map((id, i) => INS.desk.row({ link: deskLink('#ti/' + encodeURIComponent(id), from), rank: i + 1, pic: APP.logo(id, 'sm'), name: APP.team(id).name })) });
  };
  // (each player added, then each dropped, a line each with a green + or a red −, like Activity; your own moves without
  // your team's name, the logo still there; a team defense by the league's own name for it)
  const activityCard = (from, team) => {
    const B = APP.state.boot, list = (B.tx || []).filter(x => !team || x.team === team).slice().sort((a, b) => b.at - a.at).slice(0, 4), dst = (APP.settings().display || {}).dstLabel || 'D/ST';
    const who = (ids, plus) => (ids || []).map(id => '<span class="dk-mv"><i class="' + (plus ? 'in' : 'out') + '">' + (plus ? '+' : '−') + '</i>' + esc(String((APP.player(id) || {}).n || '').replace(/D\/ST/g, dst)) + '</span>').join('');
    return INS.desk.card({ id: 'activity', icon: 'activity', color: HUE[4], title: team ? 'Your Latest Moves' : 'Latest Moves', all: deskLink('#activity', from), allLabel: 'Activity', none: 'No moves yet',
      rows: list.map(x => INS.desk.row({ cls: 'dk-act', pic: APP.logo(x.team, 'sm'), name: team ? '' : APP.team(x.team).name, sub: who(x.adds, true) + who(x.drops, false), vsub: U.when(x.at, { date: true }).replace(/,[^,]*$/, '').replace(/^\w+, /, '') })) });
  };
  const rosterCard = (from) => {
    const me = APP.myTeam(), H = host(); if (!me) return '';
    return INS.desk.card({ id: 'roster', icon: 'rosters', color: HUE[1], title: 'Roster', head: 'PPG',
      rows: H.roster(me).map(p => { const pic = p.def ? H.nfl(p.tm) : p.id ? H.photo(p.id) : '';
        return INS.desk.row({ link: !p.def && p.id ? deskLink('#pi/' + p.id, from) : '', pic: pic ? '<img class="dk-ph' + (p.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="dk-ph"></span>', name: p.name, sub: INS.ptag(p.pos) + ' ' + esc(p.tm || 'FA'), val: p.ppg != null ? INS.r1(p.ppg) : '–' }); }) });
  };
  // the Standings page in the playoffs: the playoff teams, each with how it's doing (a tap marks its path in the bracket)
  const poTeamsCard = () => {
    const L = (APP.state.boot || {}).bracket ? APP.state.poList : null; if (!L || !L.length) return '';
    return INS.desk.card({ id: 'poteams', icon: 'bracket', color: HUE[3], title: 'Playoff Teams', rows: L.map(x => INS.desk.row({ cls: 'dk-po' + (x.out ? ' out' : '') + (APP.state.hlTeam === x.team ? ' hl' : ''),
      link: ' data-act="hlTeam" data-id="' + esc(x.team) + '" role="button" tabindex="0"', rank: x.seed, pic: APP.logo(x.team, 'sm'), name: APP.team(x.team).name, sub: APP.team(x.team).manager || '',
      val: '<span class="dk-tag' + (x.out ? '' : ' on') + '">' + esc(x.label) + '</span>' })) });
  };
  const deskSide = () => {
    const b = APP.state.boot; if (!b || b.setup || b.private || b.preseason) return '';
    const r = APP.route(), signed = !!(APP.state.token && APP.myTeam()), LBL = { home: (APP.homeTab() || ['This Week'])[0], team: 'My Team', players: 'Players', standings: 'Standings', points: 'Total Points', playoffs: 'Playoff Bracket', m: 'Matchup' };
    if (r.name === 'playoffs' && !b.bracket) return '';
    if (!LBL[r.name] || ((r.name === 'team' || r.name === 'players') && !signed)) return '';
    const from = (r.name === 'm' || r.name === 'standings' ? location.hash || '#' + r.name : '#' + r.name) + '|' + LBL[r.name];
    const I = data(), H = Object.assign(host(), { link: deskLink, pages: { points: '#points', standings: '#standings', power: '#insights/power', odds: '#insights/odds', trend: '#insights/trend' } });
    // (until the numbers come, the cards that need them wait; the rest show)
    const C = I ? INS.desk.cards(I, H, from) : null, PO = !!(I && I.league.po), c = (f) => C ? C[f]() : '';
    const list = {
      home: () => [signed ? myGameCard(from) : '', PO ? c('odds') : c('standings'), c('points')],
      team: () => [I ? glanceCard(I, from) : '', waiversCard(from), activityCard(from, APP.myTeam())],
      players: () => [INS.desk.cards({ league: { weeks: [] }, teams: [] }, H, from).trend(), rosterCard(from)],
      standings: () => [c('points'), c('power'), c('odds'), poTeamsCard()],
      points: () => [c('standings'), PO && I.league.tp ? c('tpOdds') : c('odds'), c('power')],
      playoffs: () => [c('odds'), c('points'), c('power')],
      m: () => [gamesCard(from), c('points')]
    }[r.name]();
    return list.filter(Boolean).join('');
  };
  const frame0 = APP.frame;
  APP.frame = (inner, tab) => {
    const html = frame0(inner, tab); let side = '';
    if (INS.desk.on()) { try { side = deskSide(); } catch (e) { console.error(e); } }
    document.body.classList.toggle('dk-rail', !!side);
    return side ? html.replace(/<main\b[\s\S]*<\/main>/, m => '<div class="dk-frame">' + m + '<aside class="dk-side" aria-label="More for this page">' + side + '</aside></div>') : html;
  };
  if (INS.desk.mq && INS.desk.mq.addEventListener) INS.desk.mq.addEventListener('change', () => APP.render());
  window.addEventListener('resize', () => INS.desk.fit(document.querySelector('.dk-side')));
  let queued = false;
  const later = () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { enhance(); } catch (e) { console.error(e); } }); };
  const watch = () => { const el = document.getElementById('app'); if (!el) return setTimeout(watch, 50); new MutationObserver(later).observe(el, { childList: true, subtree: true }); later(); };
  watch();
  // a redraw while an Insights page is open keeps the tab it's on
  INS.onTab = () => {};
})();
