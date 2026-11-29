/* League Hub server, built 2026-11-29 05:46. Made from core and server; edit those, not this. */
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

  // Fantasy points from one player's stats for one week ({ statId: value }) and the league's points per stat
  SC.points = (stats, items) => {
    let total = 0;
    Object.keys(items || {}).forEach(k => { const v = stats ? Number(stats[k]) : 0; if (v) total += v * items[k]; });
    return U.round(total, 2);
  };
  // What each scoring stat was worth: [[statId, count, points], …], non-zero only, in ESPN's order
  SC.breakdown = (stats, items) => Object.keys(items || {}).map(Number).sort((a, b) => a - b)
    .map(k => { const c = stats ? Number(stats[k]) || 0 : 0; return [k, U.round(c, 2), U.round(c * items[k], 2)]; })
    .filter(r => r[2] !== 0);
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
  // payouts | fees | dayhour. `when` shows a field only when another setting has a value ("waivers.type=faab").
  const DOW_OPTS = U.DOW.map((d, i) => [i, d]);
  const HOURS = Array.from({ length: 24 }, (_, h) => [h, (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM')]);
  S.SECTIONS = [
    { id: 'league', title: 'League', help: 'Name, season, and when each week starts', fields: [
      { key: 'league.name', label: 'League name', type: 'text', max: 40, dflt: 'My League' },
      { key: 'league.mode', label: 'Where your league plays', type: 'choice', dflt: 'standalone', options: [
        ['standalone', 'Right here', 'The draft, lineups, waivers, trades, and scoring all happen in this app. NFL stats come from ESPN, but nobody needs an ESPN account.'],
        ['espn', 'On ESPN, with this app alongside', 'Your league keeps playing on ESPN. This app shows scores, standings, and extras like money and history.']] },
      { key: 'league.season', label: 'Season', type: 'number', min: 2020, max: 2100, dflt: new Date().getFullYear() },
      { key: 'league.rolloverDay', label: 'New week starts on', type: 'choice', options: DOW_OPTS, dflt: 2, help: 'After the last game of the week. Waivers and lineups move to the next week then.' },
      { key: 'league.rolloverHour', label: 'At', type: 'choice', options: HOURS, dflt: 3 },
      { key: 'league.champLabel', label: 'The title game is called', type: 'text', max: 24, dflt: 'Championship', help: 'Shown in League History, like “Super Bowl” or “Championship.”' },
      { key: 'league.founded', label: 'Year the league started', type: 'number', min: 0, max: 2100, dflt: 0, help: 'For League History. Leave 0 if you’d rather not say.' }
    ]},
    { id: 'look', title: 'Look & Branding', help: 'Logo, colors, and how names and scores show', fields: [
      { key: 'brand.logo', label: 'League logo', type: 'image', dflt: { type: 'preset', value: 'trophy' }, help: 'It shows in the app, on the browser tab, on the home screen, and in notifications. Square pictures look best.' },
      { key: 'brand.appName', label: 'Short name', type: 'text', max: 14, dflt: '', help: 'Used under the icon on phones, and at the top of the app when the full name doesn’t fit. Leave it blank to use the league name.' },
      { key: 'brand.color', label: 'Main color', type: 'color', dflt: '#ffb612' },
      { key: 'brand.theme', label: 'Light or dark', type: 'choice', dflt: 'auto', options: [['auto', 'Match the phone or computer'], ['dark', 'Always dark'], ['light', 'Always light']], help: 'Each person can change this for themselves.' },
      { key: 'brand.textSize', label: 'Text size', type: 'choice', dflt: 'normal', options: [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']], help: 'The starting size. Each person can change this for themselves.' },
      { key: 'display.dstLabel', label: 'Team defense is called', type: 'choice', dflt: 'D/ST', options: [['D/ST', 'D/ST'], ['DEF', 'DEF']] },
      { key: 'display.managerNames', label: 'Show managers as', type: 'choice', dflt: 'short', options: [['full', 'Full names'], ['short', 'First name and last initial'], ['hidden', 'Team names only']] },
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
        ['player', 'Each player locks when his own game starts'], ['week', 'Everyone locks when the week’s first game starts']] },
      { key: 'lineup.autoAllowed', label: 'Let managers turn on automatic lineups', type: 'toggle', dflt: true, help: 'The app sets their best lineup by projection before each game, skipping players who are out or on a bye.' },
      { key: 'lineup.bestBall', label: 'Bench counts (best possible lineup)', type: 'choice', dflt: 'off', options: [
        ['off', 'Never: the lineup you set is what counts'], ['playoffs', 'In the playoffs'], ['all', 'All season']],
        help: 'In those weeks lineups set themselves: during the week by projection, and at the end the best possible lineup counts, so a bench player who outscores a starter at a spot he can fill takes that spot.' }
    ]},
    { id: 'scoring', title: 'Scoring', help: 'Points for each stat', fields: [
      { key: 'scoring.preset', label: 'Scoring', type: 'choice', dflt: 'standard', options: [
        ['standard', 'Standard', 'No points for catches.'], ['half', 'Half PPR', 'Half a point per catch.'], ['ppr', 'PPR', 'A point per catch.'], ['custom', 'Custom', 'Set every number yourself.']] },
      { key: 'scoring.items', label: 'Points for each stat', type: 'scoring', dflt: null, help: 'Every stat ESPN tracks. Leave a stat at 0 to ignore it.' }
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
      { key: 'playoffs.thirdPlace', label: 'Third-place game', type: 'toggle', dflt: true },
      { key: 'playoffs.consolation', label: 'Teams out of the playoffs still get a matchup', type: 'toggle', dflt: true, help: 'Just for fun. Points still count toward total points either way.' },
      { key: 'playoffs.tie', label: 'A tied playoff game goes to', type: 'choice', dflt: 'seed', options: [['seed', 'The higher seed'], ['bench', 'The team with more bench points']] }
    ]},
    { id: 'waivers', title: 'Waivers & Free Agents', help: 'Waiver order, bidding, and pickup limits', fields: [
      { key: 'waivers.type', label: 'Who gets a player when two teams want him', type: 'choice', dflt: 'rolling', options: [
        ['rolling', 'Waiver order', 'Starts in reverse draft order. Whoever gets a player moves to the back of the line.'],
        ['reverse', 'Reverse standings each week', 'Each week the order resets to the reverse of the standings. Whoever gets a player moves to the back for the rest of the week.'],
        ['faab', 'Blind bidding (FAAB)', 'Each team has a budget for the season. The highest bid wins.']] },
      { key: 'waivers.budget', label: 'Bidding budget for the season', type: 'money', dflt: 100, when: 'waivers.type=faab' },
      { key: 'waivers.zeroBids', label: 'Allow $0 bids', type: 'toggle', dflt: true, when: 'waivers.type=faab' },
      { key: 'waivers.days', label: 'Days a dropped player stays on waivers', type: 'number', min: 0, max: 7, dflt: 2 },
      { key: 'waivers.hour', label: 'Waivers are processed at', type: 'choice', options: HOURS, dflt: 3, help: 'Eastern time.' },
      { key: 'waivers.gameLock', label: 'Free agents go on waivers once their game starts', type: 'toggle', dflt: true, help: 'So nobody can pick up a player after he’s already scored.' },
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
        ['round', 'The round he was drafted in last year'], ['earlier', 'One round earlier than last year'], ['first', 'The first round'], ['last', 'The last round'], ['none', 'No pick: keepers are extra']] },
      { key: 'keepers.undraftedRound', label: 'Undrafted keepers count as round', type: 'number', min: 1, max: 30, dflt: 10, when: 'keepers.max>0' },
      { key: 'keepers.noRepeat', label: 'A team can’t keep the same player two years in a row', type: 'toggle', dflt: false, when: 'keepers.max>0', help: 'Another team can still keep him (as if he went in round 1).' }
    ]},
    { id: 'money', title: 'Money', help: 'Fees, prizes, and who has paid', fields: [
      { key: 'money.enabled', label: 'Track money', type: 'toggle', dflt: false },
      { key: 'money.entry', label: 'Entry fee', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.keeperFees', label: 'Keeper fee by last year’s round', type: 'fees', dflt: [], when: 'money.enabled=true', help: 'Round 1 first. A player kept last year counts as round 1.' },
      { key: 'money.freeMoves', label: 'Free pickups per team', type: 'number', min: 0, max: 100, dflt: 0, when: 'money.enabled=true' },
      { key: 'money.moveFee', label: 'Fee per pickup after that', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.tradeFee', label: 'Fee per trade (each team)', type: 'money', dflt: 0, when: 'money.enabled=true' },
      { key: 'money.weeklyPrize', label: 'Weekly high score prize', type: 'money', dflt: 0, when: 'money.enabled=true', help: 'Ties split it.' },
      { key: 'money.feesTo', label: 'Keeper, pickup, and trade fees go to', type: 'choice', dflt: 'pot', when: 'money.enabled=true', options: [
        ['pot', 'The prize pot', 'Split by the prize percentages below.'], ['winners', 'The two winners', 'Half to the champion and half to the total points winner.']] },
      { key: 'money.payouts', label: 'Prizes', type: 'payouts', dflt: { champion: [60, 30, 10], points: [] }, when: 'money.enabled=true',
        help: 'Percent of what’s left after weekly prizes.' }
    ]},
    { id: 'notify', title: 'Notifications', help: 'Emails and phone notifications', fields: [
      { key: 'notify.email', label: 'Send emails', type: 'toggle', dflt: true, help: 'Each person picks which emails they want. Google allows about 100 emails a day.' },
      { key: 'notify.emailTest', label: 'Test mode: send every email to the commissioner instead', type: 'toggle', dflt: false, when: 'notify.email=true' },
      { key: 'notify.push', label: 'Offer phone notifications (ntfy app)', type: 'toggle', dflt: true, help: 'Free. Each person turns them on in their settings.' },
      { key: 'notify.ntfyServer', label: 'ntfy server', type: 'text', dflt: 'https://ntfy.sh', when: 'notify.push=true', advanced: true }
    ]},
    { id: 'rules', title: 'House Rules', help: 'Anything else for the League Rules page', fields: [
      { key: 'rules.notes', label: 'Anything else', type: 'longtext', dflt: '', help: 'Shown at the end of the rules page. One rule per line.' }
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

  S.playoffWeeks = (s) => {
    const rounds = Math.ceil(Math.log2(Math.max(2, s.playoffs.teams)));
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
  S.visible = (s, f) => {
    if (!f.when) return true;
    const m = /^([\w.]+)(=|>)(.*)$/.exec(f.when);
    if (!m) return true;
    const v = U.deepGet(s, m[1]);
    return m[2] === '>' ? Number(v) > Number(m[3]) : String(v) === m[3];
  };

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
  L.check = (s, prev, next, info, locked) => {
    const prevSlot = U.byKey(prev, 'id');
    const counts = {};
    if (prev.length !== next.length || next.some(e => !prevSlot[e.id])) throw new Error('Your roster changed. Refresh and try again.');
    next.forEach(e => {
      const p = info(e.id) || {}, sl = S.SLOT[e.slot], was = prevSlot[e.id].slot;
      if (!sl) throw new Error('That isn’t a lineup spot.');
      if (e.slot !== was && locked(e.id)) throw new Error((p.n || 'That player') + '’s game has started, so he can’t be moved until next week.');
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
  SE.seeds = (s, standings) => {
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
    const R = Math.ceil(Math.log2(n)), size = Math.pow(2, R), wpr = s.playoffs.weeksPerRound;
    const bySeed = U.byKey(seeds, 'seed'), TBD = { tbd: true };
    const rounds = [];
    let alive = order(size).map(x => bySeed[x] || null);   // null = a bye
    let thirdPair = null;
    for (let r = 0; r < R; r++) {
      const weeks = []; for (let i = 0; i < wpr; i++) weeks.push(s.playoffs.startWeek + r * wpr + i);
      if (r > 0 && s.playoffs.reseed) {
        const left = alive.filter(Boolean).sort((a, b) => a.seed - b.seed);
        alive = []; for (let i = 0; i < left.length / 2; i++) alive.push(left[i], left[left.length - 1 - i]);
      }
      const games = [], next = [];
      const final = r === R - 1;
      const side = (x) => x === TBD ? { team: '', seed: null, tbd: true } : x ? { team: x.team, seed: x.seed } : null;
      for (let i = 0; i < alive.length; i += 2) {
        const a = alive[i], b = alive[i + 1];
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
      rounds.push({ round: r + 1, weeks, name: final ? 'Championship' : (r === R - 2 ? 'Semifinals' : r === R - 3 ? 'Quarterfinals' : 'Round ' + (r + 1)), games });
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
  M.status = (st, s, pid, ctx) => {
    const team = M.owner(st, pid);
    if (team) return team;
    const w = st.waivers[pid];
    if (w && w.until > ctx.now) return 'waivers';
    if (s.waivers.gameLock && ctx.locked(pid)) return 'waivers';   // his game started: no picking him up after he scored
    return 'free';
  };
  M.waiverUntil = (st, s, pid, ctx) => {
    const w = st.waivers[pid];
    if (w && w.until > ctx.now) return w.until;
    return s.waivers.gameLock && ctx.locked(pid) ? M.nextRun(s, ctx.weekEnds || ctx.now) : 0;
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
    if (ctx.locked(drop)) fail(name(ctx, drop) + '’s game has started, so he can’t be dropped until next week.');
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
    if (M.status(st, s, add, ctx) !== 'waivers') fail(name(ctx, add) + ' isn’t on waivers' + (M.owner(st, add) ? '.' : '. You can pick him up right away.'));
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
  M.cancelClaim = (st, team, id) => { const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!c) fail('That claim already went through or was canceled.'); c.status = 'cancelled'; return c; };
  M.rankClaims = (st, team, ids) => { ids.forEach((id, i) => { const c = st.claims.filter(x => x.id === id && x.team === team)[0]; if (c) c.rank = i + 1; }); };

  // Waiver priority for the 'reverse' type: each week it resets to the reverse of the standings
  M.newWeek = (st, s, standings) => {
    if (s.waivers.type === 'reverse' && standings && standings.length) st.order = standings.slice().reverse().map(r => r.id);
  };

  // Processes every claim on players whose waiver time is up. Returns what happened, for notifications.
  M.processWaivers = (st, s, ctx) => {
    const due = {};
    st.claims.filter(c => c.status === 'pending').forEach(c => {
      const w = st.waivers[c.add];
      const locked = !w && s.waivers.gameLock && ctx.locked(c.add);
      if ((w && w.until <= ctx.now) || (!w && !locked && !M.owner(st, c.add))) due[c.add] = true;
    });
    const results = [];
    const order = () => st.order.slice();
    const valid = (c) => {
      if (c.status !== 'pending' || !due[c.add] || M.owner(st, c.add)) return false;
      if (c.drop && M.owner(st, c.drop) !== c.team) { c.status = 'lost'; c.note = 'The player you were dropping is no longer on your team.'; results.push(c); return false; }
      if (s.waivers.type === 'faab' && c.bid > U.num(st.faab[c.team])) { c.status = 'lost'; c.note = 'You no longer have enough left to bid that much.'; results.push(c); return false; }
      try {
        checkLimits(st, s, c.team, ctx);
        M.checkRoster(s, st.rosters[c.team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);
      } catch (e) { c.status = 'lost'; c.note = e.message; results.push(c); return false; }
      return true;
    };
    const award = (c, why) => {
      const fee = M.moveFee(st, s, c.team);
      if (c.drop) release(st, s, c.team, c.drop, ctx);
      take(st, c.team, c.add, 'claim', ctx);
      if (s.waivers.type === 'faab') st.faab[c.team] = U.round(U.num(st.faab[c.team]) - c.bid, 2);
      else { st.order = order().filter(t => t !== c.team).concat([c.team]); }
      c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;
      log(st, ctx, { type: 'claim', team: c.team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid: c.bid, by: c.by });
      st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got him.'; o.wonBy = c.team; results.push(o); } });
      results.push(c);
    };
    // Bye-week protection first: the team that dropped its K or D/ST on his bye gets him back if it claimed him
    Object.keys(due).forEach(pid => {
      const w = st.waivers[pid], bd = w && w.byeDrop;
      if (!bd) return;
      const mine = st.claims.filter(c => String(c.add) === String(pid) && c.team === bd.team).sort((a, b) => a.rank - b.rank).filter(valid)[0];
      if (mine) award(mine, 'Bye-week protection: you dropped him on his bye.');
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
    return results;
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
    return { status: 'setup', type: s.draft.type, order: ids, rounds: S.rosterSize(s), picks: [], queues: {}, keepers: [], clock: s.draft.clock,
      auction: s.draft.type === 'auction' ? { budgets: ids.reduce((o, t) => { o[t] = s.draft.budget; return o; }, {}), nominator: 0, player: null, bid: 0, bidder: '', deadline: 0 } : null };
  };
  // Who picks n-th overall (0-based)
  D.teamAt = (d, n) => {
    const k = d.order.length, round = Math.floor(n / k) + 1, i = n % k;
    let rev = false;
    if (d.type === 'snake') rev = round % 2 === 0;
    else if (d.type === '3rr') rev = round === 2 || round === 3 || (round > 3 && round % 2 === 1);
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
      case 'none': return null;
      default: return keptLastYear ? 1 : r;
    }
  };

  D.start = (d, now) => { if (d.status === 'done') fail('The draft is over.'); d.status = 'live'; d.startedAt = d.startedAt || now; D.resetClock(d, now); return d; };
  D.pause = (d, now) => { if (d.status !== 'live') fail('The draft isn’t running.'); d.status = 'paused'; d.left = d.deadline ? Math.max(0, d.deadline - now) : 0; d.deadline = 0; return d; };
  D.resume = (d, now) => { if (d.status !== 'paused') fail('The draft isn’t paused.'); d.status = 'live'; d.deadline = d.left ? now + d.left : (d.clock ? now + d.clock * 1000 : 0); return d; };
  D.resetClock = (d, now) => { d.deadline = d.clock ? now + d.clock * 1000 : 0; };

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
    if (cur.team !== team && !ctx.commish) fail('It isn’t your pick.');
    player = Number(player);
    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');
    if (!ctx.info(player)) fail('That player isn’t in the player list.');
    if (!D.fitsRoster(s, d, cur.team, ctx.info(player).pos, ctx.info)) fail('That team already has the most allowed at that position.');
    d.picks.push({ n: cur.n, round: cur.round, team: cur.team, player, at: ctx.now, by: ctx.by || '', auto: !!ctx.auto });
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
  // Called whenever anyone looks at the draft: makes the pick when the clock has run out
  D.tick = (d, s, ctx, ranked) => {
    const made = [];
    if (d.type === 'auction') { if (d.status === 'live' && d.auction.player && d.auction.deadline && ctx.now >= d.auction.deadline) made.push(D.sell(d, s, ctx)); return made; }
    for (let guard = 0; guard < 400 && d.status === 'live' && d.deadline && ctx.now >= d.deadline; guard++) {
      const cur = D.current(d); if (!cur) break;
      const p = D.choose(d, s, cur.team, ranked, ctx.info);
      if (p == null) break;
      made.push(D.pick(d, s, cur.team, p, Object.assign({}, ctx, { commish: true, auto: true, now: d.deadline })));
    }
    return made;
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
    const left = st.some(p => U.num(p.r) > 0);
    return { actual: t.actual, proj: t.proj, done: !left, bestBall, starters: L.ordered(s, starters).map(x => x.id ? Object.assign({}, st.filter(p => p.id === x.id)[0], { slot: x.slot }) : { slot: x.slot, id: null }),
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

  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log; keepers: [{ team, round, kept }]
  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]
  MO.summary = (s, teams, results, tx, keepers, places, payments) => {
    const m = s.money, row = {};
    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });
    (keepers || []).forEach(k => { const r = row[k.team]; if (r) r.keeper += U.num(m.keeperFees[Math.max(0, (k.kept ? 1 : (k.round || 99)) - 1)]); });
    const counted = {};
    (tx || []).filter(t => !t.undone).sort((a, b) => a.at - b.at).forEach(t => {
      const r = row[t.team]; if (!r) return;
      if (t.type === 'add' || t.type === 'claim') { r.moves++; counted[t.team] = (counted[t.team] || 0) + 1; if (counted[t.team] > m.freeMoves) r.moveFees += m.moveFee; }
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
    const prizePool = entries - weekly + (feesToWinners ? 0 : keeperFees + fees);
    const give = (ids, pcts) => (ids || []).forEach((id, i) => { if (row[id] && pcts[i]) row[id].prizes += prizePool * pcts[i] / 100; });
    if (places) {
      give(places.champion, m.payouts.champion);
      give(places.points, m.payouts.points);
      if (feesToWinners) [places.champion && places.champion[0], places.points && places.points[0]].forEach(id => { if (row[id]) row[id].prizes += (keeperFees + fees) / 2; });
    }
    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });
    const list = teams.map(t => {
      const r = row[t.id];
      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);
      r.wins = U.round(r.weekly + r.prizes, 2);
      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe
      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });
      return r;
    });
    return { teams: list, pot: U.round(entries + keeperFees + fees, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2) };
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
    const counts = {};
    S.starterSlots(s).forEach(k => { counts[k] = (counts[k] || 0) + 1; });
    const parts = Object.keys(counts).map(k => (counts[k] > 1 ? counts[k] + ' ' : '') + S.slotLabel(s, k));
    const last = parts.length > 1 ? parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1] : parts[0];
    out.push('Starting lineup: ' + last + ', plus ' + U.plural(s.roster.slots.BN || 0, 'bench spot') + ' and ' + (s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'IR spot') : 'no IR') + '.');
    const draftName = { snake: 'Snake', linear: 'Straight', '3rr': 'Snake (third-round reversal)', auction: 'Auction' }[s.draft.type];
    out.push(draftName + ' draft' + (s.keepers.max ? ', and each team can keep ' + U.plural(s.keepers.max, 'player') : '') + '.');
    const pw = S.playoffWeeks(s);
    out.push('The regular season is ' + s.schedule.regularWeeks + ' weeks. The top ' + s.playoffs.teams + ' teams make the playoffs, weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + '.');
    if (s.lineup.bestBall === 'playoffs') out.push('In the playoffs, your bench counts. At the end of each week your best possible lineup is used, so a bench player who outscored a starter at a spot he can fill takes that spot.');
    if (s.lineup.bestBall === 'all') out.push('Your bench counts every week. Your best possible lineup is used, so you never have to set a lineup.');
    out.push(s.lineup.lock === 'week' ? 'Lineups lock when the week’s first game starts.' : 'Each player locks when his game starts. Until then you can change your lineup any time.');
    const order = { rolling: 'Waiver priority starts in reverse draft order, and whoever gets a player moves to the back of the line.',
      reverse: 'The waiver order resets each week to the reverse of the standings.',
      faab: 'Waivers use blind bidding: each team has ' + U.money(s.waivers.budget) + ' to spend for the season, and the highest bid wins.' }[s.waivers.type];
    out.push((s.waivers.days ? 'Dropped players are on waivers for ' + U.plural(s.waivers.days, 'day') + '. ' : '') + order);
    if (s.waivers.byeDrop) out.push('If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.');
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
    String(s.rules.notes || '').split(/\n+/).map(x => x.trim()).filter(Boolean).forEach(x => out.push(x));
    return out;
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
  const index = (name) => { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_DOC_' + name) || 'null'); } catch (e) { return null; } };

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
    memo[name] = obj;
    return obj;
  };
  ST.del = (name) => {
    const sh = tab(name, false);
    if (sh) ST.book().deleteSheet(sh);
    PropertiesService.getScriptProperties().deleteProperty('LH_DOC_' + name);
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

  D.fetch = (url, opts) => {
    const r = UrlFetchApp.fetch(url, Object.assign({ method: 'get', muteHttpExceptions: true, followRedirects: true, headers: { Accept: 'application/json' } }, opts || {}));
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
      byeWeek: (id) => { const p = info(id); return p ? clk.nfl.byes[p.tm] : null; },
      weekEnds: clk.now };
  };

  // ---- Stats for a week: everyone on a roster (and anyone just moved), refreshed every 2 minutes during games
  G.keepStats = (s) => U.uniq(Object.keys(s.scoring.items).map(Number).concat(D.LINE_STATS));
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
      a: LH.scoring.points(r.a, s.scoring.items), p: LH.scoring.points(r.p, s.scoring.items), r: left,
      started: !!g && clk.now >= g.at, out: r.inj === 'O' || r.inj === 'IR' || r.inj === 'SSPD', bye: !g, sa: r.a || null, sp: r.p || null };
  };

  // ---- Team scores for a week. Before the week rolls over the lineup is the live roster; after, the saved one.
  G.scores = (league, st, clk, week, sd) => {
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
    Object.keys(nflWeek).forEach(tm => { const g = nflWeek[tm], l = live[tm] || {}; nflGames[tm] = { opp: g.opp, home: g.home, at: g.at, s: l.s || (clk.now >= g.at ? 'in' : 'pre'), d: l.d || '', sc: l.sc || null }; });
    const draft = ST.get('draft');
    return {
      ok: true, v: 2, at: clk.now,
      league: { name: s.league.name, season: s.league.season, mode: s.league.mode }, logoV: league.logoV || 0,
      // when the 10-minute job last ran (so anyone can see the league is being kept up to date)
      ticked: (() => { try { return (JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_JOB_last') || '{}').at) || 0; } catch (e) { return 0; } })(),
      settings: s, divisions: league.divisions || [],
      teams: league.teams.map(t => ({ id: t.id, name: t.name, abbrev: t.abbrev || '', logo: t.logo || null, division: t.division || '', manager: manager(t.id) })),
      week: { current: clk.current, shown: week, playoff: !!inPlayoffs, bestBall: !!week && S.bestBallWeek(s, week), cal: clk.cal, first: s.schedule.startWeek },
      nfl: { games: nflGames, byes: clk.nfl.byes },
      players, rosters: st.rosters, scores, games, standings, bracket,
      results: sd.results || {}, finals: sd.final || {},
      waivers: Object.keys(st.waivers || {}).reduce((o, k) => { o[k] = st.waivers[k].until; return o; }, {}),
      order: st.order, faab: s.waivers.type === 'faab' ? st.faab : null,
      tx: (st.tx || []).slice(-60).reverse(),
      trades: (st.trades || []).filter(t => ['review', 'waiting'].indexOf(t.status) > -1).map(t => ({ id: t.id, from: t.from, to: t.to, give: t.give, get: t.get, status: t.status, reviewUntil: t.reviewUntil || 0, votes: Object.keys(t.votes || {}).length })),
      draft: draft ? { status: draft.status, type: draft.type, when: s.draft.when } : { status: 'none', when: s.draft.when },
      rules: LH.rulesText(s, league.teams.length),
      money: s.money.enabled ? LH.money.summary(s, league.teams, sd.results || {}, st.tx || [], sd.keepers || [], G.places(league, sd, standings, bracket), sd.payments || []) : null,
      history: league.history || []
    };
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
  // A picture from the web (ESPN's own pictures need the ESPN codes): { type, bytes }, or an error in plain words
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
    return { type, bytes };
  };
  // The 10-minute job keeps a copy of each team's picture in the league (a few per run), so it shows for everyone
  // without anyone signed in to ESPN. Big pictures are made small later by the commissioner's app. A picture that
  // couldn't be copied is tried again 6 hours later (3 tries), and why it failed shows in the commissioner's screens.
  //   LH_LOGO_TRIED: { team: { u: picture link, n: tries, at, r: 'ok' or why not } }
  const logoTried = () => { try { const t = JSON.parse(PropertiesService.getScriptProperties().getProperty('LH_LOGO_TRIED') || '{}'); return t && typeof t === 'object' ? t : {}; } catch (e) { return {}; } };
  API.logoNotes = () => { const t = logoTried(), out = {}; Object.keys(t).forEach(k => { if (t[k] && typeof t[k] === 'object' && t[k].r !== 'ok') out[k] = t[k].r; }); return out; };
  API.collectLogos = () => ST.locked(() => {
    const league = G.load(); if (!league) return 0;
    const P = PropertiesService.getScriptProperties(), tried = logoTried(), now = Date.now();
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
    const league = G.load(); if (!league) return { ok: true, v: '0', byName: {} };
    const d = ST.get('logos') || { v: 0, t: {} };
    const sig = league.teams.map(t => t.name + '|' + (t.logo ? t.logo.type + ':' + t.logo.value : '')).join('\n');
    let h = 5381; for (let i = 0; i < sig.length; i++) h = ((h * 33) ^ sig.charCodeAt(i)) >>> 0;
    const v = String(d.v || 0) + '-' + h.toString(36);
    if (have != null && String(have) === v) return { ok: true, v, same: true };
    const byName = {};
    league.teams.forEach(t => {
      const lg = t.logo, src = !lg ? '' : lg.type === 'stored' ? (d.t || {})[t.id] || '' : lg.type === 'url' ? lg.value : '';
      if (src) byName[t.name.toLowerCase()] = src;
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
  API.doGet = (e) => {
    const p = (e && e.parameter) || {};
    try {
      if (LH.APP_PAGE && !p.a && !p.callback) return API.appPage(p);
      if (p.a === 'logos') return json(API.publicLogos(p.have), p.callback);
      if (p.a === 'ping') return json({ ok: true, at: Date.now(), version: LH.VERSION || '' }, p.callback);
      const text = API.bootCached();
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
    pu.myTeams = u.teams || [];
    pu.pushTopic = (u.prefs && u.prefs.push && u.prefs.push.topic) || '';
    return pu;
  };

  API.handle = (req) => {
    const a = String(req.a || '');
    const h = API.HANDLERS[a];
    if (!h) fail('Unknown request.');
    return Object.assign({ ok: true }, h(req) || {});
  };

  API.HANDLERS = {
    boot: () => JSON.parse(API.bootCached()),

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
      L.check(s, st.rosters[team], next, ctx.info, ctx.locked);
      const old = U.byKey(st.rosters[team], 'id');
      st.rosters[team] = next.map(e => Object.assign({}, old[e.id], { slot: e.slot }));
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
      const league = G.load(), st = G.state(), s = league.settings, clk = G.clock(league, Date.now());
      const uni = D.universe(s.league.season).p, ctx = G.ctx(league, st, clk, '');
      const q = String(req.q || '').trim().toLowerCase(), pos = String(req.pos || '');
      let ids = Object.keys(uni).filter(id => (!pos || uni[id][1] === pos) && (!q || uni[id][0].toLowerCase().indexOf(q) > -1));
      if (req.show !== 'all') ids = ids.filter(id => !M.owner(st, id));
      ids.sort((a, b) => uni[b][3] - uni[a][3]);
      ids = ids.slice(0, Math.min(80, Number(req.limit) || 50));
      const rows = D.lookup(s.league.season, clk.current || s.schedule.startWeek, ids, G.keepStats(s));
      const list = ids.map(id => {
        const r = rows[id] || {}, tm = r.tm || uni[id][2], status = M.status(st, s, id, ctx);
        return { id: Number(id), n: r.n || uni[id][0], pos: uni[id][1], tm, inj: r.inj || '', j: r.j || '', own: uni[id][3], status, until: status === 'waivers' ? M.waiverUntil(st, s, id, ctx) : 0,
          proj: LH.scoring.points(r.p, s.scoring.items), pts: LH.scoring.points(r.a, s.scoring.items), bye: clk.nfl.byes[tm] || null, game: ((clk.nfl.weeks || {})[clk.current] || {})[tm] || null };
      });
      return { players: list, week: clk.current };
    },
    add: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); const tx = M.addFree(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, G.ctx(league, st, clk, u.id)); LH.notify.moveNews(league, tx); return { tx }; }),
    drop: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { tx: M.drop(st, league.settings, team, Number(req.drop), G.ctx(league, st, clk, u.id)) }; }),
    claim: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { claim: M.claim(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, req.bid, G.ctx(league, st, clk, u.id)) }; }),
    cancelClaim: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.cancelClaim(st, team, req.id); return {}; }),
    rankClaims: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.rankClaims(st, team, req.ids || []); return {}; }),

    // ---- Trades
    trade: (req) => change((league, st, sd, clk) => { const u = me(req), from = myTeam(u, req.from, league); const t = M.propose(st, league.settings, from, req.to, req.give, req.get, G.ctx(league, st, clk, u.id), { dropFrom: req.dropFrom, note: req.note }); LH.notify.tradeNews(league, t, 'offered'); return { trade: t }; }),
    tradeRespond: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); const t = M.respond(st, league.settings, team, req.id, !!req.accept, G.ctx(league, st, clk, u.id), req.dropTo); LH.notify.tradeNews(league, t, t.status); return { trade: t }; }),
    tradeCancel: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { trade: M.cancelTrade(st, team, req.id, G.ctx(league, st, clk, u.id)) }; }),
    tradeVote: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); return { trade: M.vote(st, league.settings, team, req.id, !!req.veto, G.ctx(league, st, clk, u.id)) }; }),

    // ---- Draft
    draft: (req) => {
      const d = ST.get('draft');
      if (!d) return { draft: null };
      if (d.status === 'live' && ((d.deadline && Date.now() >= d.deadline) || (d.auction && d.auction.deadline && Date.now() >= d.auction.deadline))) LH.drafting.tick();
      return { draft: ST.get('draft'), now: Date.now() };
    },
    draftPick: (req) => LH.drafting.act(req, (d, s, ctx, u) => { const team = myTeam(u, req.team, G.load()); DR.pick(d, s, team, Number(req.player), Object.assign(ctx, { commish: u.role === 'commish' && req.asCommish })); }),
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
    payment: (req) => change((league, st, sd) => { const u = commish(req); sd.payments = sd.payments || []; sd.payments.push({ team: req.team, amount: U.round(Number(req.amount) || 0, 2), note: String(req.note || '').slice(0, 100), at: Date.now(), by: u.id }); return {}; }),
    announce: (req) => { commish(req); const league = G.load(); LH.notify.everyone(league, { kind: 'news', title: league.settings.league.name, body: String(req.text || '').slice(0, 1000), path: '#home' }); return { message: 'Sent.' }; },
    espn: (req) => { commish(req); if (req.leagueId != null) ST.locked(() => { const league = G.load(); league.settings.data.espnLeagueId = String(req.leagueId).replace(/\D/g, ''); ST.put('league', league); }); if (req.s2 != null) ST.secret('espn_s2', String(req.s2).replace(/["'\s]/g, '')); if (req.swid != null) { let w = String(req.swid).replace(/["'\s]/g, ''); if (w && w[0] !== '{') w = '{' + w; if (w && w.slice(-1) !== '}') w += '}'; ST.secret('SWID', w); } return { connected: !!ST.secret('espn_s2') }; },
    espnImport: (req) => { const u = commish(req); const out = LH.espnImport.run(req.parts || ['settings', 'teams', 'schedule', 'rosters', 'results', 'draft'], u.id); API.changed(); return out; },
    mirror: (req) => { commish(req); if (req.on != null) ST.locked(() => { const league = G.load(); league.settings.data.mirror = !!req.on; ST.put('league', league); }); if (req.run) LH.mirror.run(true); return { log: (ST.get('mirror') || { log: [] }).log.slice(-200).reverse() }; },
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
    logos: () => { const d = ST.get('logos') || { v: 0, t: {} }; return { v: d.v || 0, logos: d.t || {}, notes: API.logoNotes() }; },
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
    (results || []).forEach(c => N.send(N.teamUsers(c.team), { kind: 'waivers', title: c.status === 'won' ? 'Waiver claim won' : 'Waiver claim didn’t go through',
      body: (c.status === 'won' ? 'You got ' : 'You didn’t get ') + pname(c.add) + '.' + (c.note ? ' ' + c.note : ''), path: '#team' }));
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
    try {
      ST.locked(() => {
        const lg = G.load(), st = G.state(), sd = G.seasonDoc(), clk = clk0 = G.clock(lg, Date.now()), s = lg.settings;
        let dirty = false;
        if (G.rollover(lg, st, sd, clk).length) { dirty = true; done.push('new week ' + clk.current); }
        if (G.recheck(lg, st, sd, clk)) { dirty = true; done.push('stat corrections'); }
        if ((st.claims || []).some(c => c.status === 'pending')) {
          const res = M.processWaivers(st, s, G.ctx(lg, st, clk, 'waivers'));
          if (res.length) { dirty = true; done.push('waivers: ' + res.length); N.waiverNews(lg, res); }
        }
        if ((st.trades || []).some(t => t.status === 'waiting' || (t.status === 'review' && t.reviewUntil && t.reviewUntil <= clk.now))) {
          const res = M.settleTrades(st, s, G.ctx(lg, st, clk, 'trades'));
          if (res.length) { dirty = true; done.push('trades: ' + res.length); res.forEach(t => N.tradeNews(lg, t, t.status)); }
        }
        if (Object.keys(st.auto || {}).some(k => st.auto[k]) && Date.now() - Number(prop('auto') || 0) > 30 * U.MIN) {
          prop('auto', Date.now());
          if (G.autoLineups(lg, st, clk)) { dirty = true; done.push('automatic lineups'); }
        }
        if (dirty) { ST.put('state', st); ST.put('season', sd); LH.api.changed(); }
        J.lineupWarnings(lg, st, clk);
        J.weekly(lg, st, sd, clk);
      });
    } catch (e) { done.push('error: ' + (e.message || e)); console.log('Tick failed: ' + (e.stack || e)); }
    try { if (ST.get('draft') && ST.get('draft').status === 'live') { LH.drafting.tick(); done.push('draft clock'); } } catch (e) { done.push('draft error: ' + e.message); }
    try { const n = LH.api.collectLogos(); if (n) done.push('team logos kept: ' + n); } catch (e) { done.push('logo error: ' + e.message); }
    try { const h = LH.extras.historyJob(clk0); if (h) done.push(h); } catch (e) { done.push('history error: ' + e.message); }
    try { if (league.settings.data.mirror || league.settings.league.mode === 'espn') { const m = LH.mirror.run(false, clk0); if (m) done.push('mirror: ' + m); } } catch (e) { done.push('mirror error: ' + e.message); console.log('Mirror failed: ' + (e.stack || e)); }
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
    const lines = games.map(g => name(g.a) + ' ' + U.round(res[g.a], 2) + ', ' + name(g.b) + ' ' + U.round(res[g.b], 2));
    const top = Object.keys(res).sort((a, b) => res[b] - res[a])[0];
    const standings = G.standings(league, sd, w).map(r => r.rank + '. ' + name(r.id) + ' (' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ')');
    N.everyone(league, { kind: 'weekly', title: s.league.name + ': Week ' + w + ' results', path: '#home',
      body: 'Week ' + w + ' scores:\n' + lines.join('\n') + '\n\nTop score: ' + name(top) + ' with ' + U.round(res[top], 2) + '.\n\nStandings:\n' + standings.join('\n') });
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
    ST.put('draft', d); LH.api.changed();
    return { draft: d };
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
    else if (req.action === 'finish') X.finish(league, d, now);
    else if (req.action === 'reset') { ST.del('draft'); LH.api.changed(); return { draft: null }; }
    else fail('Unknown draft action.');
    ST.put('draft', d); LH.api.changed();
    return { draft: d };
  });
  // Every pick goes through here: the clock is checked first, then the change, then everyone's screens update
  X.act = (req, fn) => ST.locked(() => {
    const u = LH.auth.who(req.t); if (!u) fail('Please sign in again.');
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d) fail('The draft hasn’t been set up yet.');
    const ctx = { now: Date.now(), by: u.id, info: info(league) };
    DR.tick(d, s, ctx, X.ranked(league));
    fn(d, s, ctx, u);
    if (d.status === 'done' && !d.applied) X.finish(league, d, ctx.now);
    ST.put('draft', d); LH.api.changed();
    return { draft: d, now: ctx.now };
  });
  X.tick = () => ST.locked(() => {
    const league = G.load(), s = league.settings, d = ST.get('draft');
    if (!d || d.status !== 'live') return 0;
    const made = DR.tick(d, s, { now: Date.now(), by: 'clock', info: info(league) }, X.ranked(league));
    if (made.length) {
      if (d.status === 'done' && !d.applied) X.finish(league, d, Date.now());
      ST.put('draft', d); LH.api.changed();
      const next = DR.current(d);
      if (next) LH.notify.send(LH.notify.teamUsers(next.team), { kind: 'draft', title: 'You’re on the clock', body: 'Round ' + next.round + ', pick ' + next.slot + '.', path: '#draft', priority: 4 });
    }
    return made.length;
  });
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

  const espnGet = (league, views, extra) => {
    const s = league.settings, id = s.data.espnLeagueId;
    if (!id) fail('Add your ESPN league’s number first (it’s in the league’s web address after leagueId=).');
    const s2 = ST.secret('espn_s2'), swid = ST.secret('SWID');
    const headers = { Accept: 'application/json', 'X-Fantasy-Source': 'kona', 'User-Agent': 'Mozilla/5.0' };
    if (s2 && swid) headers.Cookie = 'espn_s2=' + s2 + '; SWID=' + swid;
    const url = 'https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + s.league.season + '/segments/0/leagues/' + id + '?' + views.map(v => 'view=' + v).join('&') + (extra || '');
    const r = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true, followRedirects: true, headers });
    if (r.getResponseCode() === 401) fail('ESPN says this league is private. Paste your ESPN cookies (espn_s2 and SWID) first.');
    if (r.getResponseCode() !== 200) fail('ESPN answered ' + r.getResponseCode() + '. Check the league number.');
    return JSON.parse(r.getContentText());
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
        }
      } catch (e) { done.push('note: the draft couldn’t be read (' + e.message + ')'); }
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
    return ST.locked(() => {
      const league = G.load(), s = league.settings, st = G.state(), sd = G.seasonDoc(), clk = G.clock(league, Date.now());
      G.rollover(league, st, sd, clk);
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
      // 1. Players who changed teams on ESPN (trades), as commissioner moves so both sides stay in step
      Object.keys(espnRoster).forEach(team => espnRoster[team].forEach(e => {
        const owner = M.owner(st, e.id);
        if (owner && owner !== team) { M.commishMove(st, s, team, [e.id], [], ctx(team), 'Copied from ESPN (trade with ' + tname(owner) + ')'); log.push({ at: clk.now, team, kind: 'move', text: nm(e.id) + ' moved from ' + tname(owner) + ' (trade on ESPN)' }); }
      }));
      // 2. Adds and drops, made as the manager; if this app's rules say no, it's noted and done as a commissioner move
      Object.keys(espnRoster).forEach(team => {
        const want = U.byKey(espnRoster[team], 'id'), have = U.byKey(st.rosters[team] || [], 'id');
        const adds = espnRoster[team].filter(e => !have[e.id]).map(e => e.id), drops = (st.rosters[team] || []).filter(e => !want[e.id]).map(e => Number(e.id));
        adds.forEach((add, i) => {
          const drop = drops[i] || null;
          try { M.addFree(st, s, team, add, drop, ctx(team)); log.push({ at: clk.now, team, kind: 'move', text: 'Added ' + nm(add) + (drop ? ', dropped ' + nm(drop) : '') }); }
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
        ['Your league is kept in hidden tabs whose names start with an underscore (_). Please don’t delete or rename them.']] :
        [[P.name || 'League'], ['Almost done: click League, then Set Up, in the menu above. Then click Create the League in the window that opens.'], [''], [''], ['']];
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
    const feeRound = kept ? 1 : round || s.keepers.undraftedRound;
    return { tag, round: DR.keeperRound(s, round || null, !!kept), fee: s.money.enabled ? U.num((s.money.keeperFees || [])[feeRound - 1]) : 0, keptBy: kept || '' };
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
      if (s.keepers.noRepeat && (info.kept || {})[String(p)] === team) fail('You kept ' + ((LH.data.universe(s.league.season).p[p] || [])[0] || 'that player') + ' this season, so you can’t keep him again.');
    });
    return players;
  };
  H.keepers = (req) => {
    const u = me(req), league = G.load(), s = league.settings, sd = G.seasonDoc(), st = G.state(), clk = G.clock(league, Date.now());
    const info = sd.draftInfo || {}, ps = pickState(league, clk), teams = u.role === 'commish' ? league.teams.map(t => t.id) : (u.teams || []);
    const rows = G.rows(league, st, clk, clk.current || clk.shown || 1);
    const p = (id) => { const r = G.row(league, clk, clk.current || clk.shown || 1, id, rows); return Object.assign({ id: Number(id), n: r.n, pos: r.pos, tm: r.tm }, X.costOf(s, info, id)); };
    // this season's keepers (from the draft), and each of my players' cost for next season
    const current = Object.keys(info.kept || {}).map(pid => ({ team: info.kept[pid], player: p(pid) }));
    const mine = {};
    teams.forEach(t => { mine[t] = (st.rosters[t] || []).map(e => p(e.id)).sort((a, b) => (a.fee - b.fee) || a.n.localeCompare(b.n)); });
    // next season's picks: yours, or everyone's once picking is closed (the commissioner always sees them all)
    const showAll = u.role === 'commish' || !ps.open;
    const picks = {};
    Object.keys(ps.doc.picks || {}).forEach(t => { if (showAll || teams.indexOf(t) > -1) picks[t] = (ps.doc.picks[t] || []).map(p); });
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
      league.settings = LH.settings.apply(s, { 'league.season': year + 1, 'draft.when': null });
      const ns = league.settings;
      ST.put('season', { schedule: LH.season.makeSchedule(ns, league.teams), results: {}, bench: {}, lineups: {}, final: {}, keepers, payments: [] });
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
(function (root) { root.LH.PRODUCT = {"id":"leaguehub","name":"League Hub","shortName":"League Hub","color":"#2f81f7","logo":{"type":"preset","value":"football","color":"#2f81f7"},"marks":{},"defaults":{"brand.color":"#2f81f7","brand.logo":{"type":"preset","value":"football","color":"#2f81f7"}},"appUrl":"","docsUrl":"https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md","history":[],"iconUrl":"https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png","selfHost":true}; root.LH.VERSION = "2026-11-29 05:46"; root.LH.APP_PAGE = "<!doctype html>\n<html lang=\"en\">\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1,viewport-fit=cover\">\n<title>League Hub</title>\n<meta name=\"description\" content=\"Run your fantasy football league: live scores, lineups, waivers, trades, the draft, and league money.\">\n<meta name=\"theme-color\" content=\"#161c23\">\n<meta name=\"apple-mobile-web-app-capable\" content=\"yes\">\n<meta name=\"mobile-web-app-capable\" content=\"yes\">\n<meta name=\"apple-mobile-web-app-title\" content=\"League Hub\">\n<meta name=\"apple-mobile-web-app-status-bar-style\" content=\"black-translucent\">\n\n<link rel=\"preconnect\" href=\"https://fonts.googleapis.com\">\n<link rel=\"preconnect\" href=\"https://fonts.gstatic.com\" crossorigin>\n<link href=\"https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..900&display=swap\" rel=\"stylesheet\">\n<style>\n:root{\n  --bg:#161c23; --panel:#1e262f; --panel2:#27313b; --line:#33404c;\n  --text:#eef2f5; --muted:#9dabb8; --faint:#6f7d8a;\n  --gold:#ffb612; --gold-text:#ffc53d; --on-gold:#1a1405;\n  --up:#66cc92; --down:#f2917a; --on-down:#161c23;\n  --mc-black:#e6e062;\n  --r-lg:14px; --r-sm:8px;\n  --font:\"Archivo\",\"Arial Narrow\",\"Helvetica Neue\",Arial,system-ui,sans-serif;\n  --tabbar-h:64px;\n  color-scheme:dark;\n}\n@media (prefers-color-scheme: light){\n  :root:not([data-theme=\"dark\"]){\n    --bg:#eef1f4; --panel:#ffffff; --panel2:#f4f6f8; --line:#d7dde3;\n    --text:#141a21; --muted:#56636f; --faint:#7f8b96; --gold-text:#8f6200;\n    --up:#1a7a44; --down:#b3432a; --on-down:#ffffff;\n    --mc-black:#2b3440;\n    color-scheme:light;\n  }\n}\n:root[data-theme=\"light\"]{\n  --bg:#eef1f4; --panel:#ffffff; --panel2:#f4f6f8; --line:#d7dde3;\n  --text:#141a21; --muted:#56636f; --faint:#7f8b96; --gold-text:#8f6200;\n  --up:#1a7a44; --down:#b3432a; --on-down:#ffffff;\n  --mc-black:#2b3440;\n  color-scheme:light;\n}\n/* Bigger text for anyone who wants it (My Settings): everything grows together, so nothing gets cramped */\nhtml[data-size=\"large\"] body{zoom:1.12}\nhtml[data-size=\"larger\"] body{zoom:1.25}\n*{box-sizing:border-box}\nhtml{-webkit-text-size-adjust:100%;scroll-padding-top:calc(76px + env(safe-area-inset-top,0px))}\nbody{\n  margin:0;background:var(--bg);color:var(--text);font-family:var(--font);\n  font-size:16px;line-height:1.45;font-variant-numeric:tabular-nums;\n  padding-bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom,0px) + 24px);\n}\na{color:inherit}\nbutton{font:inherit;color:inherit}\n:focus-visible{outline:2px solid var(--gold);outline-offset:2px;border-radius:4px}\n[hidden]{display:none!important}\n\n/* Header */\n.top{position:sticky;top:0;z-index:20;background:var(--bg);padding:calc(env(safe-area-inset-top,0px) + 10px) 16px 10px;border-bottom:1px solid var(--line)}\n.top-in{max-width:1080px;margin:0 auto;display:flex;align-items:center;gap:14px}\n.brand{display:flex;align-items:center;gap:10px;text-decoration:none;min-width:0}\n.brand svg{width:30px;height:30px;flex:none}\n.wordmark{font-weight:900;font-stretch:125%;font-size:19px;letter-spacing:-.01em;line-height:1;white-space:nowrap}\n.wordmark span{display:block;font-weight:500;font-stretch:100%;font-size:12px;letter-spacing:0;color:var(--muted);margin-top:3px}\n.status{margin-left:auto;text-align:right;line-height:1.15;white-space:nowrap}\n.status b{display:block;font-stretch:75%;font-weight:800;font-size:20px;color:var(--gold-text)}\n.status small{color:var(--muted);font-size:12px}\n.refresh{flex:none;width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:transparent;display:grid;place-items:center;cursor:pointer}\n.refresh svg{width:18px;height:18px}\n.refresh.spin svg{animation:spin .9s linear infinite}\n@keyframes spin{to{transform:rotate(360deg)}}\n.desk-nav{display:none}\n\n/* Bottom tab bar (phones) */\n.tabbar{position:fixed;left:0;right:0;bottom:0;z-index:30;background:var(--panel);border-top:1px solid var(--line);display:flex;padding-bottom:env(safe-area-inset-bottom,0px)}\n.tabbar a{flex:1;min-width:0;height:var(--tabbar-h);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;text-decoration:none;color:var(--muted);font-size:11px;font-weight:600;white-space:nowrap}\n.tabbar svg{width:22px;height:22px}\n.tabbar a[aria-current=\"page\"]{color:var(--gold-text)}\n\n/* Layout */\nmain{max-width:1080px;margin:0 auto;padding:18px 16px 0}\n.banner{max-width:1080px;margin:12px auto 0;padding:0 16px}\n.banner p{margin:0;padding:10px 14px;border-radius:var(--r-sm);background:var(--panel2);border:1px solid var(--line);font-size:14px;color:var(--muted);display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}\n.banner button,.banner a{background:none;border:0;color:var(--gold-text);font-weight:700;cursor:pointer;padding:0;text-decoration:none}\nh1{font-stretch:62%;font-weight:900;font-size:44px;line-height:.95;margin:0;letter-spacing:-.01em}\nh2{font-size:20px;font-weight:800;margin:34px 0 12px;letter-spacing:-.005em}\nh2 + .lede{margin-top:-6px}\n.lede{color:var(--muted);margin:6px 0 16px;font-size:15px;max-width:62ch}\n.sub{color:var(--muted);font-size:13px}\n.card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg)}\n\n/* This Week */\n.ticker{position:relative;overflow:hidden;touch-action:pan-y;-webkit-user-select:none;user-select:none}\n.tk-track{display:flex;width:max-content;will-change:transform}\n.tk{display:grid;grid-template-columns:auto auto;column-gap:5px;padding:11px 18px 12px;text-decoration:none;color:inherit;white-space:nowrap;-webkit-user-drag:none;-webkit-tap-highlight-color:transparent}\n.tk-r,.tk-n{font-weight:700;font-size:15px;line-height:1.25}\n.tk-r{color:var(--muted)}\n.tk-s{grid-column:2;font-size:14px;color:var(--muted);margin-top:3px}\n.tk-s b{font-weight:800;color:var(--text)}\n.crown{display:inline-block;width:24px;height:15px;margin-left:5px;vertical-align:-2px;overflow:visible}\n.crown path{fill:var(--gold)}\n.crown text{fill:var(--on-gold);font-family:var(--font);font-weight:800;font-size:8.5px;font-stretch:75%}\n.matches{display:grid;gap:12px}\n.match{position:relative;overflow:hidden;padding:12px 14px 12px 20px}\n.match::before{content:\"\";position:absolute;left:0;top:0;bottom:0;width:6px;background:var(--mc,var(--line))}\n.side{display:grid;grid-template-columns:1fr auto;column-gap:12px;align-items:center;min-height:62px}\n.tn{font-weight:700;font-size:17px;line-height:1.2;overflow-wrap:anywhere}\n.mg{color:var(--muted);font-size:13px}\n.score{font-stretch:62%;font-weight:800;font-size:44px;line-height:1;text-align:right;grid-row:span 2;align-self:center}\n.note{font-size:13px;color:var(--muted)}\n.side.fav .note{color:var(--gold-text);font-weight:700}\n.side.win .note{color:var(--gold-text);font-weight:800}\n.side.lose .score,.side.lose .tn{color:var(--muted)}\n.divider{display:flex;align-items:center;gap:10px;margin:8px 0;color:var(--muted);font-size:12px;font-weight:700}\n.divider i{flex:1;height:1px;background:var(--line)}\n.divider .go{width:16px;height:16px;flex:none;color:var(--faint);margin-right:-4px}\na.match{display:block;text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;transition:border-color .15s}\na.match:hover{border-color:var(--muted)}\na.match:active{transform:scale(.995)}\n\n/* Matchup detail */\n.back{display:inline-flex;align-items:center;gap:4px;text-decoration:none;color:var(--muted);font-weight:600;font-size:14px;margin:0 0 12px}\n.back svg{width:18px;height:18px}\n.mh{position:relative;overflow:hidden;padding:16px 16px 14px}\n.mh::before{content:\"\";position:absolute;left:0;right:0;top:0;height:5px;background:var(--mc,var(--line))}\n.mh-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n.mh-side .tn{font-size:16px}\n.mh-side.R{text-align:right}\n.mh-score{font-stretch:62%;font-weight:800;font-size:50px;line-height:1;margin-top:10px}\n.mh-side .note{margin-top:2px}\n.mh-side.fav .note,.mh-side.win .note{color:var(--gold-text);font-weight:800}\n.mh-side.lose .mh-score,.mh-side.lose .tn{color:var(--muted)}\n.wp{display:grid;grid-template-columns:auto 1fr auto;gap:10px;align-items:center;margin-top:16px}\n.wp b{font-stretch:75%;font-weight:800;font-size:18px}\n.wpbar{display:flex;gap:3px;height:8px}\n.wpbar i{display:block;border-radius:4px;background:var(--line)}\n.wpbar i.fav{background:var(--gold)}\n.wp b.fav{color:var(--gold-text)}\n.wpl{text-align:center;font-size:12.5px;color:var(--muted);margin-top:6px}\n.lineup{margin-top:12px;overflow:hidden}\n.lr{display:grid;grid-template-columns:minmax(0,1fr) 42px 34px 42px minmax(0,1fr);align-items:stretch;border-bottom:1px solid var(--line)}\n.lr:last-child{border-bottom:0}\n.lr .pl{padding:7px 5px 7px 10px;min-width:0;align-self:center}\n/* Player card: click anything in a player's row */\n.lr [data-pc]{cursor:pointer;-webkit-tap-highlight-color:transparent}\n.lr [data-pc]:hover .pn{text-decoration:underline;text-underline-offset:2px}\n.pc-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55)}\n.pc{position:fixed;z-index:51;left:50%;top:50%;transform:translate(-50%,-50%);width:min(440px,calc(100vw - 24px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:auto;\n  background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.45)}\n.pc-x{position:absolute;right:10px;top:10px;width:36px;height:36px;border-radius:50%;border:0;background:transparent;color:var(--muted);display:grid;place-items:center;cursor:pointer}\n.pc-x svg{width:20px;height:20px}\n.pc-hd{display:flex;align-items:center;gap:12px}\n.pc-hd img{flex:none;width:104px;height:76px;object-fit:contain}\n.pc-hi{min-width:0}\n.pc-n{font-weight:800;font-size:22px;line-height:1.15;padding-right:36px}\n.pc-m{color:var(--muted);font-size:14px;margin-top:3px}\n.pc-t{font-size:14px;margin-top:2px}\n.pc-inj{display:inline-block;margin-top:8px;padding:2px 8px;border-radius:6px;background:var(--down);color:var(--on-down);font-weight:800;font-size:12.5px}\n.pc-tiles{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px;margin-top:14px}\n.pc:focus{outline:none}\n.pc-tile{background:var(--panel2);border-radius:var(--r-sm);padding:8px 10px;min-width:0}\n.pc-tile b{display:block;font-stretch:75%;font-weight:800;font-size:22px;line-height:1.1}\n.pc-tile small{font-size:12px;color:var(--muted)}\n.pc-game{margin-top:14px;font-size:14px}\n.pc-game .k{color:var(--muted);margin-right:6px}\n.pc-game .ps2{color:var(--muted);margin-top:2px}\n.pc h3{font-size:15px;font-weight:800;margin:16px 0 6px}\n.pc-tbl{width:100%;border-collapse:collapse;font-size:14px}\n.pc-tbl th{font-size:11.5px;font-weight:700;color:var(--muted);text-align:left;padding:6px 4px;border-bottom:1px solid var(--line)}\n.pc-tbl td{padding:7px 4px;border-bottom:1px solid var(--line)}\n.pc-tbl .num{text-align:right;white-space:nowrap}\n.pc-tbl td.num:last-child{font-weight:700}\n.pc-tbl .neg{color:var(--down)}\n.pc-tbl tfoot td{border-bottom:0;font-weight:800;padding-top:8px}\n.lr .pl.R{text-align:right;padding:7px 10px 7px 5px}\n/* Every player has the same four lines (name, position and team, game, stats), each kept to one line */\n.pl > div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.pn{font-weight:700;font-size:12.5px;line-height:16px}\n.pn .inj{color:var(--down);font-weight:800;font-size:10px;margin-left:3px}\n.pm,.pg,.ps{font-size:10.5px;line-height:14px;color:var(--muted)}\n.pg.on{color:var(--text)}\n.nw{white-space:nowrap}\n.pp{align-self:center;text-align:right;padding-right:5px}\n.pp.R{text-align:left;padding:0 0 0 5px}\n.pp b{display:block;font-stretch:75%;font-weight:800;font-size:15px;line-height:1.15}\n.pp b.dash{color:var(--faint)}\n.pp small{display:block;font-size:10.5px;color:var(--muted)}\n.pl.done .pn,.pp.done b{color:var(--muted)}\n.pl.done .pm,.pl.done .pg,.pl.done .ps,.pp.done small{color:var(--faint)}\n.sl{display:grid;place-items:center;background:var(--panel2);font-size:9.5px;font-weight:800;color:var(--muted);text-align:center;line-height:1.1;padding:0 2px}\n.lsec{padding:8px 14px;font-size:13px;font-weight:700;color:var(--muted);background:var(--panel2);border-bottom:1px solid var(--line)}\n.pl.none .pn{color:var(--faint);font-weight:500}\n.empty{padding:22px 18px}\n.empty p{margin:0 0 6px}\n\n/* Team logos (copied from ESPN) */\n.tl{flex:none;display:block;width:36px;height:36px;border-radius:9px;object-fit:cover;background:var(--panel2)}\n.tl.sm{width:28px;height:28px;border-radius:7px}\n.tl.xs{display:inline-block;width:18px;height:18px;border-radius:5px;vertical-align:-4px;margin-right:6px}\n.tw{display:flex;align-items:center;gap:10px;min-width:0}\n.side.lg{grid-template-columns:auto 1fr auto}\n.side.lg .tl{grid-row:span 2;align-self:center}\n.side.lg .note{grid-column:2}\n.mh-side .tl{width:44px;height:44px;border-radius:11px;margin-bottom:8px}\n.mh-side.R .tl{margin-left:auto}\n.side.lose .tl,.mh-side.lose .tl{opacity:.7}\n.tlx{display:grid;place-items:center;font-weight:800;font-size:13px;letter-spacing:.02em;color:var(--muted)}\n.tl.sm.tlx{font-size:11px}\n.mh-side.R .tlx{margin-left:auto}\n\n/* Segmented control */\n.seg{display:inline-flex;background:var(--panel);border:1px solid var(--line);border-radius:999px;padding:3px;margin:0 0 12px}\n.seg button{border:0;background:transparent;padding:7px 14px;border-radius:999px;font-weight:600;font-size:14px;cursor:pointer;color:var(--muted)}\n.seg button[aria-pressed=\"true\"]{background:var(--gold);color:var(--on-gold)}\n\n/* Tables */\n.tbl{width:100%;border-collapse:collapse}\n.tbl th{font-size:12px;font-weight:600;color:var(--muted);text-align:left;padding:10px 8px;border-bottom:1px solid var(--line)}\n.tbl td{padding:11px 8px;border-bottom:1px solid var(--line);vertical-align:middle}\n.tbl tr:last-child td{border-bottom:0}\n.tbl .num{text-align:right;white-space:nowrap}\n.tbl .rk{width:34px;font-stretch:62%;font-weight:800;font-size:22px;color:var(--muted)}\n.tbl .big{font-stretch:75%;font-weight:800;font-size:19px}\n.tbl .tn{font-size:16px}\n.tbl .kp{white-space:nowrap}\n.tbl-wrap{overflow-x:auto}\n\n/* Points */\n.race-list{padding:4px 0}\n.pr{display:grid;grid-template-columns:34px 1fr auto;column-gap:10px;row-gap:6px;padding:12px 14px;border-bottom:1px solid var(--line);align-items:center}\n.pr:last-child{border-bottom:0}\n.pr .rk{font-stretch:62%;font-weight:800;font-size:22px;color:var(--muted)}\n.pr .tot{font-stretch:75%;font-weight:800;font-size:22px;text-align:right;line-height:1}\n.pr .pb{font-size:12.5px;color:var(--muted);text-align:right}\n.pr .bar{grid-column:2/4;height:6px;border-radius:3px;background:var(--panel2);overflow:hidden}\n.pr .bar i{display:block;height:100%;background:var(--muted);border-radius:3px}\n.pr.paid .bar i{background:var(--gold)}\n.breakdown{grid-column:2/4;font-size:12.5px;color:var(--muted);margin-top:-2px}\n/* A team opens to its score for each week (like the Money page's names) */\n.pr-d{border-bottom:1px solid var(--line)}\n.pr-d:last-child{border-bottom:0}\n.pr-d > summary{list-style:none;cursor:pointer;grid-template-columns:34px 1fr auto 18px;border-bottom:0}\n.pr-d > summary::-webkit-details-marker{display:none}\n.pr-d .chev{width:18px;height:18px;color:var(--faint);transition:transform .15s}\n.pr-d[open] .chev{transform:rotate(90deg)}\n.wkl{padding:0 14px 14px 58px;max-width:720px}\n.wkl-sum{display:flex;flex-wrap:wrap;gap:2px 16px;font-size:13px;color:var(--muted);margin-bottom:6px}\n.wkl-sum b{color:var(--text);font-weight:700}\n.wkr{display:grid;grid-template-columns:56px 1fr 52px 40px;column-gap:8px;align-items:center;min-height:28px;font-size:14px}\n.wkr .wn{color:var(--muted);white-space:nowrap}\n.wkr .wb{height:6px;border-radius:3px;background:var(--panel2);overflow:hidden}\n.wkr .wb i{display:block;height:100%;border-radius:3px;background:var(--muted)}\n.wkr .ws{text-align:right;font-weight:700}\n.wkr .wr{text-align:right;font-size:12.5px;color:var(--muted);white-space:nowrap}\n.wkr.hi .wb i{background:var(--gold)}\n.wkr.hi .wr{color:var(--gold-text);font-weight:700}\n.wkr.live .wb i{opacity:.55}\n.wsec{font-size:12.5px;font-weight:700;color:var(--muted);margin:10px 0 2px}\n.weeks{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}\n.wk{padding:10px 12px;display:flex;flex-direction:column}\n.wk .k{font-size:12.5px;color:var(--muted)}\n.wk .v{font-weight:700;font-size:15px;line-height:1.25;overflow-wrap:anywhere}\n.wk .s{font-stretch:75%;font-weight:800;font-size:19px;line-height:1.1;margin-top:auto;padding-top:4px;color:var(--gold-text)}\n\n/* Money */\n.pot{padding:16px}\n.pot .big{font-stretch:62%;font-weight:900;font-size:52px;line-height:1}\n.pot .parts{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;font-size:14px;color:var(--muted)}\n.pot .parts b{color:var(--text);font-weight:700}\n.people{overflow:hidden}\n.person{border-bottom:1px solid var(--line)}\n.person:last-child{border-bottom:0}\n.person summary{list-style:none;display:grid;grid-template-columns:1fr auto 18px;gap:10px;align-items:center;padding:12px 14px;cursor:pointer}\n.person summary::-webkit-details-marker{display:none}\n.person summary .chev{width:18px;height:18px;color:var(--faint);transition:transform .15s}\n.person[open] summary .chev{transform:rotate(90deg)}\n.bal{text-align:right;white-space:nowrap}\n.bal b{display:block;font-stretch:75%;font-weight:800;font-size:20px;line-height:1.1}\n.bal small{font-size:12px;color:var(--muted)}\n.owes b{color:var(--down)}\n.owed b{color:var(--up)}\n.lines{margin:0;padding:0 14px 12px 14px;display:grid;gap:4px}\n.lines div{display:flex;justify-content:space-between;gap:12px;font-size:14px;color:var(--muted)}\n.lines div b{color:var(--text);font-weight:600}\n.lines .sum{border-top:1px solid var(--line);padding-top:6px;margin-top:2px;color:var(--text);font-weight:700}\n.payouts{display:grid;grid-template-columns:1fr 1fr;gap:12px}\n.payouts .card{padding:14px 16px}\n.payouts h3{margin:0 0 8px;font-size:16px}\n.place{display:grid;grid-template-columns:28px 1fr auto;gap:8px;align-items:baseline;padding:6px 0;border-top:1px solid var(--line)}\n.place:first-of-type{border-top:0}\n.place .p{font-stretch:62%;font-weight:800;font-size:18px;color:var(--muted)}\n.place .amt{font-stretch:75%;font-weight:800;font-size:18px}\n.place .who{font-size:14px;overflow-wrap:anywhere}\n.place .who.tbd{color:var(--faint)}\n\n/* Playoffs */\n.bracket{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(240px,1fr);gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px;-webkit-overflow-scrolling:touch}\n.round{scroll-snap-align:start;display:flex;flex-direction:column;min-width:0}\n.round-head{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px}\n.round-head b{font-size:15px}\n.round-head span{font-size:12.5px;color:var(--muted)}\n.games{flex:1;display:flex;flex-direction:column;justify-content:space-around;gap:12px}\n.glabel{font-size:12.5px;color:var(--muted);font-weight:700;margin:6px 0 -4px}\n.bgame{padding:6px;display:grid;gap:4px}\n.bgame.champ{border-color:var(--gold)}\n.bteam{display:grid;grid-template-columns:22px 1fr auto;align-items:center;gap:8px;padding:7px 8px;border-radius:9px}\na.bgame{text-decoration:none;color:inherit;-webkit-tap-highlight-color:transparent;transition:border-color .15s}\na.bgame:hover{border-color:var(--muted)}\na.bgame:active{transform:scale(.995)}\n.bteam .sd{font-size:12px;color:var(--muted);font-weight:700;text-align:center}\n.bteam .nm{font-weight:700;font-size:14.5px;line-height:1.2;overflow-wrap:anywhere}\n.bteam .pj{display:block;font-weight:500;font-size:12px;color:var(--muted)}\n.bteam .sc{font-stretch:75%;font-weight:800;font-size:19px}\n.bteam.win .sc,.bteam.win .nm{color:var(--gold-text)}\n.bteam.lose{opacity:.55}\n.bteam.tbd .nm{color:var(--faint);font-weight:500}\n.bteam.hl{background:var(--panel2);box-shadow:inset 0 0 0 1.5px var(--gold);opacity:1}\n.bracket.focus .bteam:not(.hl){opacity:.35}\n.status-list{padding:4px 0}\n.st{display:grid;grid-template-columns:28px 1fr auto;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);width:100%;text-align:left;background:transparent;border-left:0;border-right:0;border-top:0;cursor:pointer}\n.st:last-child{border-bottom:0}\n.st .sd{font-stretch:62%;font-weight:800;font-size:20px;color:var(--muted)}\n.st .tag{font-size:13px;font-weight:700;color:var(--muted);white-space:nowrap}\n.st.alive .tag{color:var(--gold-text)}\n.st.out .tn{color:var(--muted)}\n.st.hl{background:var(--panel2)}\n\n/* League */\n.rules-card{padding:16px 18px}\n.rules{margin:0;padding:0 0 0 20px;display:grid;gap:10px;max-width:68ch}\n.subhead{font-size:16px;font-weight:800;margin:22px 0 10px}\n.titles{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}\n.title-card{padding:12px 14px}\n.title-card .mgr{font-weight:800;font-size:17px}\n.title-card .yrs{font-size:13.5px;color:var(--muted);margin-top:4px}\n.trophy{color:var(--gold-text);font-weight:800}\n.seasons{display:grid;gap:12px}\n.season{padding:14px 16px}\n.season-head{display:flex;justify-content:space-between;align-items:baseline;gap:12px}\n.season-head b{font-stretch:62%;font-weight:900;font-size:32px;line-height:1}\n.season-cols{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:10px}\n.season-cols h4{margin:0 0 4px;font-size:13px;color:var(--muted);font-weight:600}\n.season-cols ol{margin:0;padding-left:18px;display:grid;gap:4px;font-size:14px}\n.season-cols li::marker{color:var(--muted);font-weight:700}\n.season-cols .t{color:var(--muted);font-size:12.5px;display:block}\n.links{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px}\n.btn{display:inline-block;border:1px solid var(--line);background:var(--panel2);padding:8px 14px;border-radius:999px;font-weight:700;font-size:14px;cursor:pointer;text-decoration:none}\n.btn.gold{background:var(--gold);border-color:var(--gold);color:var(--on-gold)}\n.btn[disabled]{opacity:.55;cursor:default}\nfooter{max-width:1080px;margin:40px auto 0;padding:0 16px;color:var(--faint);font-size:13px}\n\n/* Commissioner Tools */\n.cm-form{display:flex;gap:10px;flex-wrap:wrap;align-items:center;padding:14px;max-width:460px}\n.cm-in{font:inherit;font-size:16px;padding:8px 10px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel2);color:var(--text);min-width:0}\n.cm-form .cm-in{flex:1 1 180px}\n.cm-bar{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:4px}\n.cm-bar .seg{margin:0}\n.cm-list{overflow:hidden}\n.cm-row{display:grid;grid-template-columns:1fr auto;gap:8px 12px;align-items:center;padding:12px 14px;border-bottom:1px solid var(--line)}\n.cm-row:last-child{border-bottom:0}\n.cm-pick{grid-column:1/3;display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.cm-pick .cm-other{flex:1 0 100%}\n.cm-save{margin-top:14px}\n.cm-msg{margin:12px 0 0;font-size:14px;font-weight:600}\n.cm-msg.ok{color:var(--up)}\n.cm-msg.err{color:var(--down)}\n.cm-field{display:grid;gap:4px;font-size:13px;font-weight:700;color:var(--muted);margin-top:12px}\ntextarea.cm-in{min-height:84px;resize:vertical;font-size:14px;word-break:break-all}\n.cm-steps{margin:0;padding-left:20px;display:grid;gap:6px;max-width:68ch;font-size:15px}\n\n/* Wider screens */\n@media (min-width:760px){\n  body{padding-bottom:40px}\n  .tabbar{display:none}\n  .desk-nav{display:flex;gap:4px;margin-left:18px}\n  .desk-nav a{padding:8px 12px;border-radius:999px;text-decoration:none;color:var(--muted);font-weight:600;font-size:15px}\n  .desk-nav a[aria-current=\"page\"]{background:var(--panel2);color:var(--text)}\n  main{padding-top:26px}\n  h1{font-size:56px}\n  .matches{grid-template-columns:1fr 1fr}\n  .lr{grid-template-columns:minmax(0,1fr) 56px 46px 56px minmax(0,1fr)}\n  .lr .pl{padding:8px 8px 8px 14px}\n  .lr .pl.R{padding:8px 14px 8px 8px}\n  .pn{font-size:14.5px;line-height:19px}\n  .pm,.pg,.ps{font-size:12px;line-height:16px}\n  .pp small{font-size:12px}\n  .pp b{font-size:18px}\n  .sl{font-size:11px}\n}\n@media (max-width:420px){\n  .wordmark{font-size:16px}\n  .wordmark span{display:none}\n  .payouts,.season-cols{grid-template-columns:1fr}\n  .score{font-size:40px}\n  .tabbar a{font-size:10.5px}\n}\n@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}\n\n/* ===== The app: everything below adds to the site's own look ===== */\n.wordmark img{display:none}\n.brand img.lg{width:30px;height:30px;border-radius:7px;flex:none;object-fit:cover}\n.status b{color:var(--gold-text)}\n.tabbar .dot,.desk-nav .dot{display:inline-block;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--down);color:var(--on-down);font-size:10.5px;font-weight:800;line-height:16px;text-align:center;margin-left:4px;vertical-align:1px}\n.tabbar a{position:relative}\n.tabbar a .dot{position:absolute;top:6px;left:calc(50% + 6px);margin:0}\nmain{padding-bottom:16px}\nh3{font-size:16px;font-weight:800;margin:22px 0 10px}\n.mt{margin-top:12px}.mb0{margin-bottom:0}\n.muted{color:var(--muted)}.faint{color:var(--faint)}.small{font-size:13px}\n.up{color:var(--up)}.down{color:var(--down)}\n.right{text-align:right}\n.hide{display:none!important}\n/* Logos */\n.tl{flex:none;display:block;width:36px;height:36px;border-radius:9px;object-fit:cover;background:var(--panel2)}\n.tl.sm{width:28px;height:28px;border-radius:7px}\n.tl.xs{display:inline-block;width:18px;height:18px;border-radius:5px;vertical-align:-4px;margin-right:6px}\n.tl.lg{width:56px;height:56px;border-radius:13px}\n.tw{display:flex;align-items:center;gap:10px;min-width:0}\n.tw > div{min-width:0}\n.side.lg{grid-template-columns:auto 1fr auto}\n.side.lg .tl{grid-row:span 2;align-self:center}\n.side.lg .note{grid-column:2}\n.mh-side .tl{width:44px;height:44px;border-radius:11px;margin-bottom:8px}\n.mh-side.R .tl{margin-left:auto}\n.side.lose .tl,.mh-side.lose .tl{opacity:.7}\n.match.mine{box-shadow:inset 0 0 0 1.5px var(--gold)}\n/* Lists (rosters, players, menus) */\n.list{overflow:hidden}\n.item{display:grid;grid-template-columns:auto 1fr auto;gap:10px 12px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);text-decoration:none;color:inherit;width:100%;text-align:left;background:transparent;border-left:0;border-right:0;border-top:0;font:inherit;min-height:56px}\n.item:last-child{border-bottom:0}\nbutton.item,a.item,.item.tap{cursor:pointer;-webkit-tap-highlight-color:transparent}\nbutton.item:hover,a.item:hover,.item.tap:hover{background:var(--panel2)}\n.item.two{grid-template-columns:1fr auto}\n.item .tn{font-size:15.5px}\n.item .t2{font-size:13px;color:var(--muted);margin-top:1px}\n.item .t3{font-size:12.5px;color:var(--faint);margin-top:1px}\n.item .go{width:18px;height:18px;color:var(--faint)}\n.item .val{text-align:right;white-space:nowrap}\n.item .val b{display:block;font-stretch:75%;font-weight:800;font-size:18px;line-height:1.1}\n.item .val small{display:block;font-size:12px;color:var(--muted)}\n.item.sel{background:var(--panel2);box-shadow:inset 3px 0 0 var(--gold)}\n.item.target{box-shadow:inset 3px 0 0 var(--up)}\n.slot{display:grid;place-items:center;min-width:46px;height:28px;padding:0 6px;border-radius:7px;background:var(--panel2);font-size:11px;font-weight:800;color:var(--muted)}\n.inj{color:var(--down);font-weight:800;font-size:11px;margin-left:4px}\n.inj.q{color:var(--gold-text)}\n.lock{width:13px;height:13px;color:var(--faint);vertical-align:-1px;margin-left:4px}\n.sec{padding:8px 14px;font-size:13px;font-weight:700;color:var(--muted);background:var(--panel2);border-bottom:1px solid var(--line)}\n/* Tiles */\n.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:8px;margin:0 0 14px}\n.tile{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-sm);padding:9px 12px}\n.tile b{display:block;font-stretch:75%;font-weight:800;font-size:22px;line-height:1.1}\n.tile small{font-size:12px;color:var(--muted)}\n/* Notes and messages to the reader */\n.notice{margin:0 0 14px;padding:10px 14px;border-radius:var(--r-sm);background:var(--panel2);border:1px solid var(--line);font-size:14px;color:var(--muted)}\n.notice b{color:var(--text)}\n.err{margin:0 0 14px;padding:10px 14px;border-radius:var(--r-sm);border:1px solid var(--down);color:var(--down);font-size:14px;font-weight:600}\n/* Buttons */\n.btns{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0}\n.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:38px;color:var(--text)}\n.btn.gold{color:var(--on-gold)}\n.btn.sm{min-height:32px;padding:5px 12px;font-size:13px}\n.btn.block{display:flex;width:100%}\n.btn.danger{border-color:var(--down);color:var(--down);background:transparent}\n.btn:disabled{opacity:.55;cursor:default}\na.link,button.link{color:var(--gold-text);font-weight:700;background:none;border:0;padding:0;cursor:pointer;text-decoration:none;font-size:inherit}\n.iconbtn{flex:none;width:36px;height:36px;border-radius:50%;border:1px solid var(--line);background:transparent;display:grid;place-items:center;cursor:pointer;color:var(--text)}\n.iconbtn svg{width:18px;height:18px}\n.spin{width:16px;height:16px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--gold);animation:spin .8s linear infinite;display:inline-block}\n.loading{display:flex;gap:10px;align-items:center;color:var(--muted);padding:28px 4px}\n/* Forms */\n.form{padding:14px 16px}\n.field{display:grid;gap:5px;margin:0 0 14px;font-size:13px;font-weight:700;color:var(--muted)}\n.field > small,.help{font-weight:500;font-size:12.5px;color:var(--faint)}\n.input{font:inherit;font-size:16px;font-weight:500;padding:9px 11px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel2);color:var(--text);width:100%;min-width:0}\ntextarea.input{min-height:90px;resize:vertical;line-height:1.4}\nselect.input{appearance:auto}\n.check{display:flex;gap:10px;align-items:flex-start;margin:0 0 12px;font-size:15px;color:var(--text);font-weight:500;cursor:pointer}\n.check input{width:20px;height:20px;margin:1px 0 0;accent-color:var(--gold);flex:none}\n.check small{display:block;color:var(--muted);font-size:13px;margin-top:2px}\n.choice{display:block;border:1px solid var(--line);border-radius:var(--r-sm);padding:10px 12px;margin:0 0 8px;cursor:pointer;font-size:15px;color:var(--text);font-weight:600;background:var(--panel)}\n.choice input{accent-color:var(--gold);width:18px;height:18px;vertical-align:-3px;margin:0 8px 0 0}\n.choice small{display:block;color:var(--muted);font-weight:500;font-size:13px;margin:3px 0 0 26px}\n.choice:has(input:checked){border-color:var(--gold)}\n.grid2{display:grid;grid-template-columns:1fr 1fr;gap:10px}\n.chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}\n.chip{border:1px solid var(--line);background:var(--panel);border-radius:999px;padding:6px 12px;font-weight:600;font-size:13.5px;cursor:pointer;color:var(--muted)}\n.chip[aria-pressed=\"true\"]{background:var(--gold);border-color:var(--gold);color:var(--on-gold)}\n.search{margin:0 0 10px}\n/* Dialogs (same look as the player card) */\n.dlg-bg{position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.55)}\n.dlg{position:fixed;z-index:51;left:50%;top:50%;transform:translate(-50%,-50%);width:min(460px,calc(100vw - 24px));max-height:calc(100vh - 48px);max-height:calc(100dvh - 48px);overflow:auto;\n  background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px 18px 16px;box-shadow:0 18px 50px rgba(0,0,0,.45)}\n.dlg h2{margin:0 36px 12px 0;font-size:19px}\n.dlg .pc-x{position:absolute;right:10px;top:10px}\n.toast{position:fixed;left:50%;bottom:calc(var(--tabbar-h) + env(safe-area-inset-bottom,0px) + 14px);transform:translateX(-50%);z-index:60;background:var(--text);color:var(--bg);padding:10px 16px;border-radius:999px;font-size:14px;font-weight:600;max-width:calc(100vw - 32px);box-shadow:0 8px 24px rgba(0,0,0,.35)}\n/* Messages */\n.post{padding:12px 14px;border-bottom:1px solid var(--line)}\n.post:last-child{border-bottom:0}\n.post .txt{margin:6px 0 0;font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere}\n.post .replies{margin:10px 0 0 14px;padding-left:12px;border-left:2px solid var(--line);display:grid;gap:8px}\n.post .reply .txt{font-size:14.5px;margin-top:3px}\n.bubbles{display:grid;gap:8px;padding:14px}\n.bub{max-width:82%;padding:8px 12px;border-radius:14px;background:var(--panel2);font-size:15px;white-space:pre-wrap;overflow-wrap:anywhere}\n.bub.me{justify-self:end;background:var(--gold);color:var(--on-gold)}\n.bub small{display:block;font-size:11.5px;opacity:.75;margin-top:3px}\n.compose{display:flex;gap:8px;align-items:flex-end;padding:10px 14px;border-top:1px solid var(--line)}\n.compose textarea{min-height:64px}\n.unread{width:8px;height:8px;border-radius:50%;background:var(--gold);display:inline-block}\n/* Draft board */\n.board{display:grid;gap:2px;overflow-x:auto}\n.board .cell{background:var(--panel);border:1px solid var(--line);border-radius:6px;padding:4px 6px;font-size:11.5px;min-width:92px;min-height:42px}\n.board .cell b{display:block;font-size:12px}\n.board .cell.hd{background:var(--panel2);font-weight:800}\n.board .cell.me{border-color:var(--gold)}\n.clock{font-stretch:62%;font-weight:900;font-size:42px;line-height:1}\n.clock.low{color:var(--down)}\n/* Small type helpers for long tables */\n.tbl.cmp td,.tbl.cmp th{padding:8px 8px}\n.kbd{font-family:ui-monospace,Menlo,monospace;font-size:13px;background:var(--panel2);padding:2px 6px;border-radius:5px}\ncode{font-family:ui-monospace,Menlo,monospace;font-size:.95em;background:var(--panel2);padding:1px 5px;border-radius:4px;user-select:all}\n@media (min-width:760px){\n  .toast{bottom:28px}\n  .grid2.wide{grid-template-columns:1fr 1fr}\n}\n@media (max-width:420px){.grid2{grid-template-columns:1fr}}\n/* Pieces the settings and commissioner screens share */\n.rows{background:var(--panel);border:1px solid var(--line);border-radius:var(--r-lg);overflow:hidden;margin:0 0 14px}\n.row{display:flex;gap:12px;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line);min-height:52px}\n.row:last-child{border-bottom:0}\n.row.tap{cursor:pointer;-webkit-tap-highlight-color:transparent}\n.row.tap:hover{background:var(--panel2)}\n.row > svg{width:18px;height:18px;color:var(--faint);flex:none}\n.grow{flex:1;min-width:0}\n.name{font-weight:700;font-size:15.5px;overflow-wrap:anywhere}\n.num{text-align:right;white-space:nowrap}\n.big{font-stretch:75%;font-weight:800;font-size:20px}\n.kind{font-size:12px;font-weight:700;color:var(--muted);margin:0 0 6px}\n.tag{display:inline-block;padding:2px 8px;border-radius:999px;background:var(--panel2);font-size:11.5px;font-weight:700;color:var(--muted)}\n.tag.info{background:var(--gold);color:var(--on-gold)}\n.scroll{overflow-x:auto}\n.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}\n.card.form{margin:0 0 14px}\n.card.form > p:first-child{margin-top:0}\n.card.form > :last-child{margin-bottom:0}\n.card.pad{padding:14px 16px}\n.dot{display:inline-block;min-width:16px;height:16px;padding:0 4px;border-radius:8px;background:var(--down);color:var(--on-down);font-size:10.5px;font-weight:800;line-height:16px;text-align:center;margin-left:4px;vertical-align:1px}\n@media (min-width:760px) and (max-width:1019px){\n  .wordmark{display:none}\n  .desk-nav{margin-left:6px;gap:2px}\n  .desk-nav a{padding:8px 10px;font-size:14.5px}\n}\n.desk-nav{overflow-x:auto;scrollbar-width:none}\n.desk-nav::-webkit-scrollbar{display:none}\n/* A long league name gets cut short instead of running into the week */\n.brand{min-width:0;flex:0 1 auto}\n.wordmark{min-width:0;overflow:hidden;text-overflow:ellipsis}\n.wordmark span{overflow:hidden;text-overflow:ellipsis}\n.status,.refresh{flex:none}\n.tbl tr.tap{cursor:pointer}\n.tbl tr.tap:hover td{background:var(--panel2)}\n/* ===== SHARED LAYOUT START (the same in the league's site and in the app: change both together) =====\n   One set of sizes for every page. A page is its title with the note under it, then the selectors side by side, then\n   the cards. Every team or player is a row built the same way: a logo (or a lineup spot), the name over a smaller\n   line, and the numbers at the right. When a list's longest name doesn't fit, all of that list's names get narrower\n   letters together, so rows and cards never change size and never look different from each other. */\n:root{--tabbar-h:60px}\nbody{line-height:1.4}\n.top{padding:calc(env(safe-area-inset-top,0px) + 9px) 14px 9px}\n.top-in{gap:12px}\n.brand{flex:0 1 auto;min-width:0}\n.wordmark{min-width:0;overflow:hidden;font-size:18px}\n.status{flex:none;min-width:100px}\n.status b{font-size:19px}\n.refresh{flex:none;width:34px;height:34px}\n.refresh svg{display:block}\nmain{padding:14px 14px 0}\n.banner{padding:0 14px}\nh1{font-size:38px}\nh2{font-size:19px;margin:24px 0 10px}\n.lede{font-size:14.5px;line-height:1.35;margin:3px 0 12px}\nh2 + .lede{margin-top:-7px}\n/* A page's title with its note under it, and a section heading with its note under it */\n.ph{margin:0 0 12px}\n.ph .lede{margin:3px 0 0}\n.sh{margin:22px 0 9px}\n.sh h2,.sh h3{margin:0}\n.sh .lede{margin:2px 0 0;font-size:13.5px}\n.sub.intro{margin:-4px 0 12px;font-size:13.5px;line-height:1.4;max-width:68ch}\n/* Selectors sit side by side on one line (when the line is full, their letters narrow together) */\n.seg{margin:0 0 12px;max-width:100%}\n.seg button{white-space:nowrap}\n.segs{display:flex;gap:6px;margin:0 0 12px;min-width:0}\n.segs .seg{margin:0;flex:0 0 auto}\n.segs.wrap{flex-wrap:wrap}\n.seg + .sh,.segs + .sh{margin-top:4px}\n/* Rows: a logo, the name over a smaller line, numbers at the right */\n.tn{font-size:16px;line-height:20px}\n.mg{font-size:13px;line-height:17px}\n/* (an injury tag and the champion's crown stay inside their line, so that row is the same height as the others) */\n.tn .inj,.pn .inj{line-height:1}\n.mg .crown{width:1.85em;height:1.15em;margin-left:.4em;vertical-align:top;position:relative;top:1px}\n.tl{width:34px;height:34px}\n.tl.sm{width:30px;height:30px;border-radius:8px}\n.tl.tlx{display:grid;place-items:center}\n.tw{gap:10px}\n.tw > div,.tw > span{min-width:0}\n.tw .tn,.tw .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.who{min-width:0}\n.who .tn,.who .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Top Scores: two lines for each team */\n.tk{padding:9px 16px 10px}\n/* A matchup: one team on each line (logo, name over manager, score over Projected or the result) */\n.matches{gap:10px}\n.match{padding:10px 14px 10px 19px}\n.match::before{width:5px}\n.side{grid-template-columns:34px minmax(0,1fr) auto;column-gap:10px;min-height:0}\n.side .pts{text-align:right}\n.side .score{font-size:28px;line-height:28px;grid-row:auto}\n.side .note{font-size:12.5px;line-height:15px;white-space:nowrap}\n.match .vs{height:1px;background:var(--line);margin:6px 0}\n.match .mk{font-size:11.5px;font-weight:700;color:var(--muted);margin:-2px 0 6px}\n/* A matchup's own page: each team's logo beside its score, then its name, its manager and record, and Projected */\n.mh{padding:14px 14px 12px}\n.mh-grid{gap:14px}\n.mh-side{min-width:0}\n.mh-top{display:flex;align-items:center;gap:10px;margin-bottom:6px}\n.mh-side.R .mh-top{flex-direction:row-reverse}\n.mh-side .tl{width:38px;height:38px;border-radius:10px;margin:0}\n.mh-side.R .tl,.mh-side.R .tlx{margin:0}\n.mh-score{font-size:38px;margin:0}\n.mh-side .tn,.mh-side .mg,.mh-side .note{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.mh-side .note{margin-top:1px;line-height:17px}\n.mh-k{text-align:center;font-size:12px;font-weight:700;color:var(--muted);margin:-2px 0 8px}\n.wp{margin-top:12px}\n/* Tables */\n.tbl th,.tbl td{padding:9px 6px}\n.tbl th:first-child,.tbl td:first-child{padding-left:12px}\n.tbl th:last-child,.tbl td:last-child{padding-right:12px}\n.tbl .rk{font-size:20px;width:44px}\n.tbl .big{font-size:18px}\n.tbl .tn{font-size:16px}\n/* The Playoff Line IS the line between two rows: it takes that line's place, edge to edge, and adds no height of its\n   own (so the team under it has the same box as every other team). Its label sits on the line. */\n.tbl tr.cut-above td{border-bottom-color:transparent}\n.tbl .cutline td{padding:0;border:0;height:0;line-height:0;position:relative}\n.tbl .cutline div{position:absolute;left:0;right:0;top:0;height:14px;margin:-7px 0 0;border:0;display:flex;align-items:center;gap:8px;pointer-events:none}\n.tbl .cutline div::before{content:\"\";flex:1 1 auto;border-top:2px dashed var(--gold)}\n.tbl .cutline div::after{content:\"\";flex:0 0 12px;border-top:2px dashed var(--gold)}\n.tbl .cutline span{font-size:11.5px;line-height:14px;font-weight:700;color:var(--gold-text);white-space:nowrap}\n/* The team's cell takes the room that's left over, so a table is never wider than its card */\n.tbl td.tm{width:100%;max-width:0}\n.tbl td.tm .tn,.tbl td.tm .mg{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Total Points: the team's row, with its bar under the name */\n.pr{grid-template-columns:24px 30px minmax(0,1fr) auto;column-gap:10px;row-gap:7px;padding:10px 14px}\n.pr-d > summary.pr{grid-template-columns:24px 30px minmax(0,1fr) auto 16px}\n.pr .rk{font-size:20px}\n.pr-t{text-align:right}\n.pr .tot{font-size:19px}\n.pr .bar{grid-column:3 / 5;height:5px;display:flex}\n.pr .bar i{border-radius:0}\n.pr .bar i.lv{opacity:.45}\n.pr-d .chev{width:16px;height:16px}\n.wkl{padding:0 14px 12px 48px}\n.wk .v{overflow-wrap:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* Money: the pot beside what's in it, and each balance on one line */\n.pot{padding:14px 16px}\n.pot.split{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:20px;align-items:center}\n.pot.split .big{font-size:42px}\n.pot.split .parts{display:grid;gap:2px;margin:0;font-size:13.5px}\n.pot.split .parts > div{display:flex;justify-content:space-between;gap:10px}\n.person summary{padding:10px 14px;grid-template-columns:minmax(0,1fr) auto 16px}\n.person summary .chev{width:16px;height:16px}\n.bal{display:flex;align-items:baseline;justify-content:flex-end;gap:6px}\n.bal small{font-size:12.5px}\n.bal b{display:inline;font-size:19px}\n.lines{padding:0 14px 12px 54px}\n/* Keepers: a team (or a player) and, at the right, the keeper over the fee */\n.klist{overflow:hidden}\n.kr{display:grid;grid-template-columns:30px minmax(0,1fr) auto;column-gap:10px;align-items:center;padding:9px 14px;border-bottom:1px solid var(--line)}\n.kr:last-child{border-bottom:0}\n.kr-v{text-align:right}\n.kr-v .kp{font-size:15px;line-height:20px;white-space:nowrap}\n.kr-v .kf{font-size:13px;line-height:17px;color:var(--muted);white-space:nowrap}\n.kr-v .kf b{color:var(--text);font-weight:700}\n/* League History: titles as one line for each manager, and each season's two lists side by side */\n.titles-tbl td{white-space:nowrap}\n.titles-tbl .tn{font-size:15px}\n.titles-tbl b{font-stretch:75%;font-weight:800;font-size:18px}\n.titles-tbl .yrs{font-size:13px;color:var(--muted)}\n.titles-tbl .none{color:var(--faint)}\n.season-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}\n.season-cols ol{grid-template-columns:minmax(0,1fr)}\n.season-cols li{min-width:0}\n.season-cols li .t{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n/* \"Nothing here yet\" is the same box wherever it shows */\n.empty{padding:14px}\n.empty p{margin:0 0 3px;font-size:15px}\n.empty p:last-child{margin:0}\n.empty .sub{font-size:14.5px}\n/* Playoffs */\n.bracket{grid-auto-columns:minmax(264px,1fr);gap:12px}\n.bteam .nm{overflow-wrap:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n@media (min-width:760px){\n  main{padding:22px 20px 0}\n  h1{font-size:48px}\n}\n@media (max-width:420px){\n  .wordmark{font-size:16px}\n  .season-cols{grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px}\n}\n/* ===== SHARED LAYOUT END ===== */\n/* ===== The app's own pieces, at the same sizes ===== */\n.refresh.busy svg{animation:spin .9s linear infinite}\n/* Lists (rosters, players, menus) use the same row as everything else */\n.item{min-height:55px;padding:9px 14px}\n.item > div{min-width:0}\n.item .tn{font-size:16px}\n.item .tn,.item .t2,.item .t3{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.item.two{min-height:48px}\n/* ...except a list that says something in a sentence (a menu, what happened): there the words go onto a second line */\n.list.says .item .tn,.list.says .item .t2{white-space:normal;overflow:visible}\n.item.two .faint{font-size:14.5px;color:var(--muted)}\n/* A lineup spot: every one is the same width, so the names line up */\n.slot{width:50px;min-width:50px;padding:0 2px;font-size:11.5px;font-stretch:80%;letter-spacing:.02em}\n/* A team's own page */\n.tl.md{width:42px;height:42px;border-radius:10px}\n.th{gap:12px;margin:0 0 12px}\n.th h1{font-size:30px}\n.th .lede{margin:2px 0 0}\n/* Keepers: a player's row (no logo), with a box to tick while picking is open */\n.kr.np{grid-template-columns:minmax(0,1fr) auto}\n.kr.np.pick{grid-template-columns:minmax(0,1fr) auto 24px;cursor:pointer}\n.kr.np .kf{font-size:14.5px}\n.kr.on{background:var(--panel2)}\n.kr input[type=checkbox]{width:22px;height:22px;margin:0;accent-color:var(--gold)}\n/* Messages: who wrote it is the same row as everywhere else, with Delete at the right */\n.post-h{display:grid;grid-template-columns:30px minmax(0,1fr) auto;column-gap:10px;align-items:center}\n.post .txt{margin:8px 0 0}\n.post-r{margin-top:8px}\n.post .compose{padding:10px 0 0;border-top:0}\n.compose:first-child{border-top:0}\n/* Commissioner Tools: a team's logo, name, and short name on one line (its division too on a wide screen) */\n.te{display:grid;grid-template-columns:38px minmax(0,1fr) 72px;gap:8px;align-items:center;padding:9px 14px;border-top:1px solid var(--line)}\n.te:first-child{border-top:0}\n.te-h{font-size:12px;font-weight:600;color:var(--muted)}\n.te-h span:nth-child(4){display:none}\n.te .input{min-height:40px;padding:8px 10px}\n.te select{grid-column:2 / 4}\n.te-logo{all:unset;cursor:pointer;display:block;width:38px;height:38px;border-radius:10px}\n.te-logo .tl{display:block;width:38px;height:38px;border-radius:10px}\n.te-logo:focus-visible{outline:2px solid var(--gold);outline-offset:2px}\n/* ...and each team's managers, with their buttons */\n.cmg{padding:10px 14px;border-top:1px solid var(--line)}\n.cmg:first-child{border-top:0}\n.cmg-t,.cmg-u{display:flex;align-items:center;gap:10px;min-width:0;flex-wrap:wrap}\n.cmg-t .tn,.cmg-u .tn{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}\n.cmg-u{padding:6px 0 0 40px;font-size:14px}\n.cmg-u .tn{font-size:14px;font-weight:500}\n.cmg-b{display:flex;gap:6px;flex-shrink:0}\n.cmg-t .cmg-b{width:100%;padding-left:40px}\n.cmg-u .cmg-b{width:100%}\n@media (min-width:760px){\n  .th h1{font-size:38px}\n  .te-list.has-div .te{grid-template-columns:38px minmax(0,1fr) 84px 200px}\n  .te-list.has-div .te select{grid-column:auto}\n  .te-list.has-div .te-h span:nth-child(4){display:block}\n  .cmg-t .cmg-b,.cmg-u .cmg-b{width:auto;padding-left:0}\n}\n\n</style>\n<script>try{var p=JSON.parse(localStorage.getItem('lh2_prefs')||'{}');if(p.theme&&p.theme!=='auto')document.documentElement.setAttribute('data-theme',p.theme);if(p.textSize)document.documentElement.setAttribute('data-size',p.textSize);}catch(e){}</script>\n</head>\n<body>\n<div id=\"app\"><div class=\"loading\"><span class=\"spin\"></span>Loading…</div></div>\n<noscript>This app needs JavaScript turned on.</noscript>\n<script>window.LH_START={};</script>\n<script>\n/* League Hub app, built 2026-11-29 05:46 */\n;\nwindow.LH_CONFIG = {\"api\":\"\",\"product\":{\"id\":\"leaguehub\",\"name\":\"League Hub\",\"shortName\":\"League Hub\",\"color\":\"#2f81f7\",\"logo\":{\"type\":\"preset\",\"value\":\"football\",\"color\":\"#2f81f7\"},\"marks\":{},\"defaults\":{\"brand.color\":\"#2f81f7\",\"brand.logo\":{\"type\":\"preset\",\"value\":\"football\",\"color\":\"#2f81f7\"}},\"appUrl\":\"\",\"docsUrl\":\"https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md\",\"history\":[],\"iconUrl\":\"https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png\",\"selfHost\":true},\"version\":\"2026-11-29 05:46\",\"selfHost\":true};\n;\n/*\n * League engine, part 1: shared helpers.\n * The engine runs in two places with the same code: the league's Google Apps Script (the server) and the\n * web app (the browser). Everything hangs off one global, LH, so the files can simply be joined together.\n * No modern-only syntax (no ?. or ??) so it runs on older phones and in Apps Script.\n */\n(function (root) {\n  const LH = root.LH = root.LH || {};\n  const U = LH.util = {};\n\n  U.round = (x, d) => {\n    const m = Math.pow(10, d == null ? 2 : d), n = Number(x) || 0;\n    return Math.round(n * m + (n >= 0 ? 1e-7 : -1e-7)) / m;\n  };\n  U.num = (x) => { const n = Number(x); return isFinite(n) ? n : 0; };\n  U.clone = (x) => x == null ? x : JSON.parse(JSON.stringify(x));\n  U.sum = (list, fn) => (list || []).reduce((s, x) => s + (fn ? fn(x) : x), 0);\n  U.byKey = (list, key) => { const o = {}; (list || []).forEach(x => { o[typeof key === 'function' ? key(x) : x[key]] = x; }); return o; };\n  U.groupBy = (list, key) => { const o = {}; (list || []).forEach(x => { const k = typeof key === 'function' ? key(x) : x[key]; (o[k] = o[k] || []).push(x); }); return o; };\n  U.clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));\n  U.uniq = (list) => list.filter((x, i) => list.indexOf(x) === i);\n  U.shuffle = (list, rand) => { const a = list.slice(), r = rand || Math.random; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; };\n  // Deterministic random numbers (schedules and coin flips must come out the same every time)\n  U.seeded = (seed) => { let s = 0; String(seed).split('').forEach(c => { s = (s * 31 + c.charCodeAt(0)) >>> 0; }); s = s || 1;\n    return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };\n  U.id = (prefix) => (prefix || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);\n  U.esc = (s) => String(s == null ? '' : s).replace(/[&<>\"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', \"'\": '&#39;' }[c]));\n  U.plural = (n, one, many) => n + ' ' + (n === 1 ? one : (many || one + 's'));\n  U.money = (n) => (n < 0 ? '−$' : '$') + Math.abs(U.round(n, 2)).toLocaleString('en-US', { minimumFractionDigits: Math.abs(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });\n  U.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };\n  U.deepGet = (o, path, dflt) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length; i++) { if (x == null) return dflt; x = x[parts[i]]; } return x == null ? dflt : x; };\n  U.deepSet = (o, path, v) => { const parts = String(path).split('.'); let x = o; for (let i = 0; i < parts.length - 1; i++) { if (x[parts[i]] == null || typeof x[parts[i]] !== 'object') x[parts[i]] = {}; x = x[parts[i]]; } x[parts[parts.length - 1]] = v; return o; };\n  // Fills in anything missing from `dflt` without touching what's there (settings saved by an older version)\n  U.defaults = (o, dflt) => {\n    if (o == null) return U.clone(dflt);\n    if (typeof dflt !== 'object' || dflt == null || Array.isArray(dflt)) return o;\n    Object.keys(dflt).forEach(k => { o[k] = (k in o) ? U.defaults(o[k], dflt[k]) : U.clone(dflt[k]); });\n    return o;\n  };\n\n  // ---- Eastern time without a time-zone library (the NFL runs on it). DST: 2nd Sunday of March to 1st Sunday of Nov.\n  const HOUR = 3600000, DAY = 24 * HOUR;\n  U.HOUR = HOUR; U.DAY = DAY; U.MIN = 60000;\n  const nthSunday = (y, month, n) => { const d = new Date(Date.UTC(y, month, 1)); const first = (7 - d.getUTCDay()) % 7; return 1 + first + (n - 1) * 7; };\n  U.etOffset = (ms) => {   // hours to add to UTC to get Eastern time (−4 in summer, −5 in winter)\n    const y = new Date(ms).getUTCFullYear();\n    const start = Date.UTC(y, 2, nthSunday(y, 2, 2), 7);      // 2 AM EST = 7 UTC\n    const end = Date.UTC(y, 10, nthSunday(y, 10, 1), 6);      // 2 AM EDT = 6 UTC\n    return ms >= start && ms < end ? -4 : -5;\n  };\n  U.et = (ms) => {          // { y, m (1-12), d, h, min, dow (0 = Sunday) } in Eastern time\n    const t = new Date(ms + U.etOffset(ms) * HOUR);\n    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), min: t.getUTCMinutes(), dow: t.getUTCDay() };\n  };\n  U.etToMs = (y, m, d, h, min) => {   // Eastern wall-clock time → ms\n    const guess = Date.UTC(y, m - 1, d, h, min || 0) + 5 * HOUR;\n    const off = U.etOffset(guess);\n    return Date.UTC(y, m - 1, d, h, min || 0) - off * HOUR;\n  };\n  // The next time it's `dow` (0 = Sunday) at `hour` Eastern, at or after ms\n  U.nextEt = (ms, dow, hour) => {\n    const p = U.et(ms);\n    for (let i = 0; i < 8; i++) {\n      const day = new Date(Date.UTC(p.y, p.m - 1, p.d + i));\n      if (day.getUTCDay() !== dow) continue;\n      const t = U.etToMs(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, 0);\n      if (t >= ms) return t;\n    }\n    return ms + 7 * DAY;\n  };\n  const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];\n  U.DOW = DOW;\n  U.when = (ms, opts) => {  // \"Sun 1:00 PM\", or with { date: true } \"Sun, Nov 29, 1:00 PM\"\n    if (!ms) return '';\n    const p = U.et(ms), h = p.h % 12 || 12, mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.m - 1];\n    const time = h + ':' + String(p.min).padStart(2, '0') + ' ' + (p.h < 12 ? 'AM' : 'PM');\n    return DOW[p.dow].slice(0, 3) + (opts && opts.date ? ', ' + mon + ' ' + p.d + ',' : '') + ' ' + time;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 3: scoring. Points = each stat × the league's points for it, the same way ESPN does it,\n * using ESPN's stat numbers (yardage buckets like \"Every 25 Passing Yards\" and the defense's points-allowed tiers\n * come from ESPN already counted, so nothing is rounded twice).\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const SC = LH.scoring = {};\n  // statId → [label, group]\n  SC.STATS = {\"0\":[\"Each Pass Attempted\",\"Passing\"],\"1\":[\"Each Pass Completed\",\"Passing\"],\"2\":[\"Each Incomplete Pass\",\"Passing\"],\"3\":[\"Passing Yards\",\"Passing\"],\"4\":[\"TD Pass\",\"Passing\"],\"5\":[\"Every 5 Passing Yards\",\"Passing\"],\"6\":[\"Every 10 Passing Yards\",\"Passing\"],\"7\":[\"Every 20 Passing Yards\",\"Passing\"],\"8\":[\"Every 25 Passing Yards\",\"Passing\"],\"9\":[\"Every 50 Passing Yards\",\"Passing\"],\"10\":[\"Every 100 Passing Yards\",\"Passing\"],\"11\":[\"Every 5 Pass Completions\",\"Passing\"],\"12\":[\"Every 10 Pass Completions\",\"Passing\"],\"13\":[\"Every 5 Pass Incompletions\",\"Passing\"],\"14\":[\"Every 10 Pass Incompletions\",\"Passing\"],\"15\":[\"40+ Yard TD Pass Bonus\",\"Passing\"],\"16\":[\"50+ Yard TD Pass Bonus\",\"Passing\"],\"17\":[\"300-399 Yard Passing Game\",\"Passing\"],\"18\":[\"400+ Yard Passing Game\",\"Passing\"],\"19\":[\"2pt Passing Conversion\",\"Passing\"],\"20\":[\"Interceptions Thrown\",\"Passing\"],\"21\":[\"Passing Completion Pct\",\"Passing\"],\"22\":[\"Passing Yards per Game\",\"Passing\"],\"23\":[\"Rushing Attempts\",\"Rushing\"],\"24\":[\"Rushing Yards\",\"Rushing\"],\"25\":[\"TD Rush\",\"Rushing\"],\"26\":[\"2pt Rushing Conversion\",\"Rushing\"],\"27\":[\"Every 5 Rushing Yards\",\"Rushing\"],\"28\":[\"Every 10 Rushing Yards\",\"Rushing\"],\"29\":[\"Every 20 Rushing Yards\",\"Rushing\"],\"30\":[\"Every 25 Rushing Yards\",\"Rushing\"],\"31\":[\"Every 50 Rushing Yards\",\"Rushing\"],\"32\":[\"Every 100 Rushing Yards\",\"Rushing\"],\"33\":[\"Every 5 Rush Attempts\",\"Rushing\"],\"34\":[\"Every 10 Rush Attempts\",\"Rushing\"],\"35\":[\"40+ Yard TD Rush Bonus\",\"Rushing\"],\"36\":[\"50+ Yard TD Rush Bonus\",\"Rushing\"],\"37\":[\"100-199 Yard Rushing Game\",\"Rushing\"],\"38\":[\"200+ Yard Rushing Game\",\"Rushing\"],\"39\":[\"Rushing Yards per Attempt\",\"Rushing\"],\"40\":[\"Rushing Yards per Game\",\"Rushing\"],\"41\":[\"Receptions\",\"Receiving\"],\"42\":[\"Receiving Yards\",\"Receiving\"],\"43\":[\"TD Reception\",\"Receiving\"],\"44\":[\"2pt Receiving Conversion\",\"Receiving\"],\"45\":[\"40+ Yard TD Rec Bonus\",\"Receiving\"],\"46\":[\"50+ Yard TD Rec Bonus\",\"Receiving\"],\"47\":[\"Every 5 Receiving Yards\",\"Receiving\"],\"48\":[\"Every 10 Receiving Yards\",\"Receiving\"],\"49\":[\"Every 20 Receiving Yards\",\"Receiving\"],\"50\":[\"Every 25 Receiving Yards\",\"Receiving\"],\"51\":[\"Every 50 Receiving Yards\",\"Receiving\"],\"52\":[\"Every 100 Receiving Yards\",\"Receiving\"],\"53\":[\"Each Reception\",\"Receiving\"],\"54\":[\"Every 5 Receptions\",\"Receiving\"],\"55\":[\"Every 10 Receptions\",\"Receiving\"],\"56\":[\"100-199 Yard Receiving Game\",\"Receiving\"],\"57\":[\"200+ Yard Receiving Game\",\"Receiving\"],\"58\":[\"Receiving Target\",\"Receiving\"],\"59\":[\"Receiving Yards After Catch\",\"Receiving\"],\"60\":[\"Receiving Yards per Catch\",\"Receiving\"],\"61\":[\"Receiving Yards per Game\",\"Receiving\"],\"62\":[\"Total 2pt Conversions\",\"Other\"],\"63\":[\"Fumble Recovered for TD\",\"Other\"],\"64\":[\"Sacked\",\"Other\"],\"65\":[\"Passing Fumbles\",\"Other\"],\"66\":[\"Rushing Fumbles\",\"Other\"],\"67\":[\"Receiving Fumbles\",\"Other\"],\"68\":[\"Total Fumbles\",\"Other\"],\"69\":[\"Passing Fumbles Lost\",\"Other\"],\"70\":[\"Rushing Fumbles Lost\",\"Other\"],\"71\":[\"Receiving Fumbles Lost\",\"Other\"],\"72\":[\"Total Fumbles Lost\",\"Other\"],\"73\":[\"Total Turnovers\",\"Other\"],\"74\":[\"FG Made (50+ Yards)\",\"Kicking\"],\"75\":[\"FG Attempted (50+ Yards)\",\"Kicking\"],\"76\":[\"FG Missed (50+ Yards)\",\"Kicking\"],\"77\":[\"FG Made (40-49 Yards)\",\"Kicking\"],\"78\":[\"FG Attempted (40-49 Yards)\",\"Kicking\"],\"79\":[\"FG Missed (40-49 Yards)\",\"Kicking\"],\"80\":[\"FG Made (0-39 Yards)\",\"Kicking\"],\"81\":[\"FG Attempted (0-39 Yards)\",\"Kicking\"],\"82\":[\"FG Missed (0-39 Yards)\",\"Kicking\"],\"83\":[\"Total FG Made\",\"Kicking\"],\"84\":[\"Total FG Attempted\",\"Kicking\"],\"85\":[\"Total FG Missed\",\"Kicking\"],\"86\":[\"Each PAT Made\",\"Kicking\"],\"87\":[\"Each PAT Attempted\",\"Kicking\"],\"88\":[\"Each PAT Missed\",\"Kicking\"],\"89\":[\"0 Points Allowed\",\"Team Defense\"],\"90\":[\"1-6 Points Allowed\",\"Team Defense\"],\"91\":[\"7-13 Points Allowed\",\"Team Defense\"],\"92\":[\"14-17 Points Allowed\",\"Team Defense\"],\"93\":[\"Blocked Punt or FG Return for TD\",\"Team Defense\"],\"94\":[\"Fumble or INT Return for TD\",\"Team Defense\"],\"95\":[\"Each Interception\",\"Team Defense\"],\"96\":[\"Each Fumble Recovered\",\"Team Defense\"],\"97\":[\"Blocked Punt, PAT or FG\",\"Team Defense\"],\"98\":[\"Each Safety\",\"Team Defense\"],\"99\":[\"Each Sack\",\"Team Defense\"],\"100\":[\"1/2 Sack\",\"Team Defense\"],\"101\":[\"Kickoff Return TD\",\"Team Defense\"],\"102\":[\"Punt Return TD\",\"Team Defense\"],\"103\":[\"Interception Return TD\",\"Team Defense\"],\"104\":[\"Fumble Return TD\",\"Team Defense\"],\"105\":[\"Total Return TD\",\"Team Defense\"],\"106\":[\"Each Fumble Forced\",\"Team Defense\"],\"107\":[\"Assisted Tackles\",\"Team Defense\"],\"108\":[\"Solo Tackles\",\"Team Defense\"],\"109\":[\"Total Tackles\",\"Team Defense\"],\"110\":[\"Every 3 Total Tackles\",\"Team Defense\"],\"111\":[\"Every 5 Total Tackles\",\"Team Defense\"],\"112\":[\"Stuffs\",\"Team Defense\"],\"113\":[\"Passes Defensed\",\"Team Defense\"],\"114\":[\"Kickoff Return Yards\",\"Team Defense\"],\"115\":[\"Punt Return Yards\",\"Team Defense\"],\"116\":[\"Every 10 Kickoff Return Yards\",\"Team Defense\"],\"117\":[\"Every 25 Kickoff Return Yards\",\"Team Defense\"],\"118\":[\"Every 10 Punt Return Yards\",\"Team Defense\"],\"119\":[\"Every 25 Punt Return Yards\",\"Team Defense\"],\"120\":[\"Points Allowed\",\"Team Defense\"],\"121\":[\"18-21 Points Allowed\",\"Team Defense\"],\"122\":[\"22-27 Points Allowed\",\"Team Defense\"],\"123\":[\"28-34 Points Allowed\",\"Team Defense\"],\"124\":[\"35-45 Points Allowed\",\"Team Defense\"],\"125\":[\"46+ Points Allowed\",\"Team Defense\"],\"126\":[\"Points Allowed per Game\",\"Team Defense\"],\"127\":[\"Yards Allowed\",\"Team Defense\"],\"128\":[\"Less Than 100 Total Yards Allowed\",\"Team Defense\"],\"129\":[\"100-199 Total Yards Allowed\",\"Team Defense\"],\"130\":[\"200-299 Total Yards Allowed\",\"Team Defense\"],\"131\":[\"300-349 Total Yards Allowed\",\"Team Defense\"],\"132\":[\"350-399 Total Yards Allowed\",\"Team Defense\"],\"133\":[\"400-449 Total Yards Allowed\",\"Team Defense\"],\"134\":[\"450-499 Total Yards Allowed\",\"Team Defense\"],\"135\":[\"500-549 Total Yards Allowed\",\"Team Defense\"],\"136\":[\"550+ Total Yards Allowed\",\"Team Defense\"],\"137\":[\"Yards Allowed per Game\",\"Team Defense\"],\"138\":[\"Net Punts\",\"Punting\"],\"139\":[\"Punt Yards\",\"Punting\"],\"140\":[\"Punts Inside the 10\",\"Punting\"],\"141\":[\"Punts Inside the 20\",\"Punting\"],\"142\":[\"Blocked Punts\",\"Punting\"],\"143\":[\"Punts Returned\",\"Punting\"],\"144\":[\"Punt Return Yards\",\"Punting\"],\"145\":[\"Touchbacks\",\"Punting\"],\"146\":[\"Fair Catches\",\"Punting\"],\"147\":[\"Punt Average\",\"Punting\"],\"148\":[\"Punt Average 44.0+\",\"Punting\"],\"149\":[\"Punt Average 42.0-43.9\",\"Punting\"],\"150\":[\"Punt Average 40.0-41.9\",\"Punting\"],\"151\":[\"Punt Average 38.0-39.9\",\"Punting\"],\"152\":[\"Punt Average 36.0-37.9\",\"Punting\"],\"153\":[\"Punt Average 34.0-35.9\",\"Punting\"],\"154\":[\"Punt Average 33.9 or Less\",\"Punting\"],\"155\":[\"Team Win\",\"Head Coach\"],\"156\":[\"Team Loss\",\"Head Coach\"],\"157\":[\"Team Tie\",\"Head Coach\"],\"158\":[\"Points Scored\",\"Head Coach\"],\"159\":[\"Points Scored per Game\",\"Head Coach\"],\"160\":[\"Margin of Victory\",\"Head Coach\"],\"161\":[\"25+ Point Win Margin\",\"Head Coach\"],\"162\":[\"20-24 Point Win Margin\",\"Head Coach\"],\"163\":[\"15-19 Point Win Margin\",\"Head Coach\"],\"164\":[\"10-14 Point Win Margin\",\"Head Coach\"],\"165\":[\"5-9 Point Win Margin\",\"Head Coach\"],\"166\":[\"1-4 Point Win Margin\",\"Head Coach\"],\"167\":[\"1-4 Point Loss Margin\",\"Head Coach\"],\"168\":[\"5-9 Point Loss Margin\",\"Head Coach\"],\"169\":[\"10-14 Point Loss Margin\",\"Head Coach\"],\"170\":[\"15-19 Point Loss Margin\",\"Head Coach\"],\"171\":[\"20-24 Point Loss Margin\",\"Head Coach\"],\"172\":[\"25+ Point Loss Margin\",\"Head Coach\"],\"173\":[\"Margin of Victory per Game\",\"Head Coach\"],\"174\":[\"Winning Pct\",\"Head Coach\"],\"175\":[\"0-9 Yd TD Pass Bonus\",\"Passing\"],\"176\":[\"10-19 Yd TD Pass Bonus\",\"Passing\"],\"177\":[\"20-29 Yd TD Pass Bonus\",\"Passing\"],\"178\":[\"30-39 Yd TD Pass Bonus\",\"Passing\"],\"179\":[\"0-9 Yd TD Rush Bonus\",\"Rushing\"],\"180\":[\"10-19 Yd TD Rush Bonus\",\"Rushing\"],\"181\":[\"20-29 Yd TD Rush Bonus\",\"Rushing\"],\"182\":[\"30-39 Yd TD Rush Bonus\",\"Rushing\"],\"183\":[\"0-9 Yd TD Rec Bonus\",\"Receiving\"],\"184\":[\"10-19 Yd TD Rec Bonus\",\"Receiving\"],\"185\":[\"20-29 Yd TD Rec Bonus\",\"Receiving\"],\"186\":[\"30-39 Yd TD Rec Bonus\",\"Receiving\"],\"187\":[\"D/ST Points Allowed\",\"Team Defense\"],\"188\":[\"D/ST 0 Points Allowed\",\"Team Defense\"],\"189\":[\"D/ST 1-6 Points Allowed\",\"Team Defense\"],\"190\":[\"D/ST 7-13 Points Allowed\",\"Team Defense\"],\"191\":[\"D/ST 14-17 Points Allowed\",\"Team Defense\"],\"192\":[\"D/ST 18-21 Points Allowed\",\"Team Defense\"],\"193\":[\"D/ST 22-27 Points Allowed\",\"Team Defense\"],\"194\":[\"D/ST 28-34 Points Allowed\",\"Team Defense\"],\"195\":[\"D/ST 35-45 Points Allowed\",\"Team Defense\"],\"196\":[\"D/ST 46+ Points Allowed\",\"Team Defense\"],\"197\":[\"D/ST Points Allowed per Game\",\"Team Defense\"],\"198\":[\"FG Made (50-59 Yards)\",\"Kicking\"],\"199\":[\"FG Attempted (50-59 Yards)\",\"Kicking\"],\"200\":[\"FG Missed (50-59 Yards)\",\"Kicking\"],\"201\":[\"FG Made (60+ Yards)\",\"Kicking\"],\"202\":[\"FG Attempted (60+ Yards)\",\"Kicking\"],\"203\":[\"FG Missed (60+ Yards)\",\"Kicking\"],\"204\":[\"Offensive 2pt Return\",\"Other\"],\"205\":[\"Defensive 2pt Return\",\"Other\"],\"206\":[\"2pt Return\",\"Other\"],\"207\":[\"Offensive 1pt Safety\",\"Other\"],\"208\":[\"Defensive 1pt Safety\",\"Other\"],\"209\":[\"1pt Safety\",\"Other\"],\"210\":[\"Games Played\",\"Other\"],\"211\":[\"Passing First Down\",\"Passing\"],\"212\":[\"Rushing First Down\",\"Rushing\"],\"213\":[\"Receiving First Down\",\"Receiving\"],\"214\":[\"FG Made Yards\",\"Kicking\"],\"215\":[\"FG Missed Yards\",\"Kicking\"],\"216\":[\"FG Attempt Yards\",\"Kicking\"],\"217\":[\"Every 5 FG Made Yards\",\"Kicking\"],\"218\":[\"Every 10 FG Made Yards\",\"Kicking\"],\"219\":[\"Every 20 FG Made Yards\",\"Kicking\"],\"220\":[\"Every 25 FG Made Yards\",\"Kicking\"],\"221\":[\"Every 50 FG Made Yards\",\"Kicking\"],\"222\":[\"Every 100 FG Made Yards\",\"Kicking\"],\"223\":[\"Every 5 FG Missed Yards\",\"Kicking\"],\"224\":[\"Every 10 FG Missed Yards\",\"Kicking\"],\"225\":[\"Every 20 FG Missed Yards\",\"Kicking\"],\"226\":[\"Every 25 FG Missed Yards\",\"Kicking\"],\"227\":[\"Every 50 FG Missed Yards\",\"Kicking\"],\"228\":[\"Every 100 FG Missed Yards\",\"Kicking\"],\"229\":[\"Every 5 FG Attempt Yards\",\"Kicking\"],\"230\":[\"Every 10 FG Attempt Yards\",\"Kicking\"],\"231\":[\"Every 20 FG Attempt Yards\",\"Kicking\"],\"232\":[\"Every 25 FG Attempt Yards\",\"Kicking\"],\"233\":[\"Every 50 FG Attempt Yards\",\"Kicking\"],\"234\":[\"Every 100 FG Attempt Yards\",\"Kicking\"]};\n  SC.GROUPS = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Other', 'Punting', 'Head Coach'];\n\n  const base = {\n    3: 0.04, 4: 4, 20: -2, 19: 2,                  // passing: yards, TD, interception, 2-pt\n    24: 0.1, 25: 6, 26: 2,                         // rushing\n    42: 0.1, 43: 6, 44: 2,                         // receiving\n    72: -2, 63: 6,                                 // fumbles lost, fumble recovered for a TD\n    80: 3, 77: 4, 198: 5, 201: 5, 85: -1, 86: 1,   // kicking: FG 0-39, 40-49, 50-59, 60+, missed FG, PAT\n    99: 1, 95: 2, 96: 2, 97: 2, 98: 2,             // defense: sack, interception, fumble recovery, blocked kick, safety\n    93: 6, 101: 6, 102: 6, 103: 6, 104: 6,         // defense TDs: blocked kick return, kickoff, punt, interception, fumble\n    89: 5, 90: 4, 91: 3, 92: 1, 121: 0, 122: -1, 123: -3, 124: -5, 125: -5,               // points allowed\n    128: 5, 129: 3, 130: 2, 131: 0, 132: -1, 133: -3, 134: -5, 135: -6, 136: -7           // yards allowed\n  };\n  const strip = (o) => { const out = {}; Object.keys(o).forEach(k => { if (o[k]) out[k] = o[k]; }); return out; };\n  SC.PRESETS = {\n    standard: strip(base),\n    half: strip(Object.assign({}, base, { 53: 0.5 })),\n    ppr: strip(Object.assign({}, base, { 53: 1 }))\n  };\n\n  // Fantasy points from one player's stats for one week ({ statId: value }) and the league's points per stat\n  SC.points = (stats, items) => {\n    let total = 0;\n    Object.keys(items || {}).forEach(k => { const v = stats ? Number(stats[k]) : 0; if (v) total += v * items[k]; });\n    return U.round(total, 2);\n  };\n  // What each scoring stat was worth: [[statId, count, points], …], non-zero only, in ESPN's order\n  SC.breakdown = (stats, items) => Object.keys(items || {}).map(Number).sort((a, b) => a - b)\n    .map(k => { const c = stats ? Number(stats[k]) || 0 : 0; return [k, U.round(c, 2), U.round(c * items[k], 2)]; })\n    .filter(r => r[2] !== 0);\n  SC.label = (id) => (SC.STATS[id] || ['Stat ' + id])[0];\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 4: logos and colors. A logo is one of:\n *   { type: 'preset', value: 'trophy' }              a built-in icon on the league's color\n *   { type: 'initials', value: 'NL', color: '#…' }   letters on a colored badge (the default for teams)\n *   { type: 'emoji', value: '🦅', color: '#…' }      an emoji on a colored badge\n *   { type: 'url', value: 'https://…' }              a link to a picture\n * The same description draws the logo in the app, the browser tab, the home-screen icon and notifications.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const B = LH.brand = {};\n\n  // Simple icons on a 64×64 grid (white on the badge color)\n  B.ICONS = {\n    trophy: '<path d=\"M20 12h24v8c0 9-5 15-12 16-7-1-12-7-12-16z\"/><path d=\"M20 15h-7c0 8 3 12 9 13M44 15h7c0 8-3 12-9 13\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3.5\" stroke-linecap=\"round\"/><path d=\"M28 36h8v8h-8zM22 46h20v6H22z\"/>',\n    football: '<ellipse cx=\"32\" cy=\"32\" rx=\"22\" ry=\"13\" transform=\"rotate(-35 32 32)\"/><path d=\"M24 40l16-16M27 31l3 3M30 28l3 3M33 25l3 3M36 34l-3-3\" stroke=\"#BADGE\" stroke-width=\"2.5\" stroke-linecap=\"round\"/>',\n    helmet: '<path d=\"M12 36c0-14 10-23 23-23 10 0 17 6 17 15v6H38v9H20c-5 0-8-3-8-7z\"/><path d=\"M38 34h16v4H44v8h-4\" fill=\"none\" stroke=\"#fff\" stroke-width=\"3\" stroke-linejoin=\"round\"/><circle cx=\"30\" cy=\"30\" r=\"3\" fill=\"#BADGE\"/>',\n    shield: '<path d=\"M32 8l20 7v14c0 13-8 22-20 27-12-5-20-14-20-27V15z\"/>',\n    star: '<path d=\"M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16L9 25l16-2z\"/>',\n    crown: '<path d=\"M10 22l11 9 11-15 11 15 11-9-5 24H15z\"/><path d=\"M15 50h34v5H15z\"/>',\n    bolt: '<path d=\"M36 6L14 36h14l-4 22 22-30H32z\"/>',\n    flame: '<path d=\"M32 6c3 10 14 14 14 28a14 14 0 01-28 0c0-7 4-11 7-14 0 5 2 8 5 9-2-8 0-16 2-23z\"/>',\n    goalpost: '<path d=\"M18 10v20h28V10M32 30v24\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/>',\n    target: '<circle cx=\"32\" cy=\"32\" r=\"22\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\"/><circle cx=\"32\" cy=\"32\" r=\"12\" fill=\"none\" stroke=\"#fff\" stroke-width=\"5\"/><circle cx=\"32\" cy=\"32\" r=\"4\"/>',\n    mountain: '<path d=\"M6 52l18-30 10 15 7-10 17 25z\"/>',\n    anchor: '<circle cx=\"32\" cy=\"14\" r=\"5\" fill=\"none\" stroke=\"#fff\" stroke-width=\"4\"/><path d=\"M32 19v34M22 28h20M12 38c2 9 10 15 20 15s18-6 20-15\" fill=\"none\" stroke=\"#fff\" stroke-width=\"4\" stroke-linecap=\"round\"/>'\n  };\n  B.ICON_NAMES = Object.keys(B.ICONS);\n  B.EMOJI = ['🦅', '🐻', '🦁', '🐺', '🐯', '🦈', '🐍', '🐝', '🦬', '🐴', '🐶', '🐱', '🔥', '⚡', '💀', '👑', '🍀', '🚀', '🍕', '🍺', '💰', '🎯', '🏆', '🏈'];\n  B.COLORS = ['#ffb612', '#e4572e', '#c0392b', '#d81b60', '#8e44ad', '#5e35b1', '#1e88e5', '#00897b', '#2e7d32', '#7cb342', '#6d4c41', '#546e7a'];\n\n  B.rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffb612; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };\n  B.hex = (rgb) => '#' + rgb.map(x => U.clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');\n  B.mix = (a, b, t) => { const x = B.rgb(a), y = B.rgb(b); return B.hex(x.map((v, i) => v + (y[i] - v) * t)); };\n  B.luminance = (hex) => { const c = B.rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };\n  B.contrast = (a, b) => { const x = B.luminance(a), y = B.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };\n  B.textOn = (bg) => B.contrast(bg, '#111111') >= B.contrast(bg, '#ffffff') ? '#111111' : '#ffffff';\n  // A version of the color that reads well as text on a dark or light page\n  B.readable = (color, pageBg) => {\n    let c = color;\n    for (let i = 0; i < 10 && B.contrast(c, pageBg) < 4.5; i++) c = B.mix(c, B.luminance(pageBg) < 0.5 ? '#ffffff' : '#000000', 0.15);\n    return c;\n  };\n\n  B.initials = (name) => {\n    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\\s+/).filter(Boolean);\n    if (!words.length) return '?';\n    return (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 3).map(w => /^\\d+$/.test(w) ? w : w[0]).join('').slice(0, 3)).toUpperCase();\n  };\n\n  // Checks a logo someone picked; throws a plain message when it can't be used\n  // An edition's own logo shapes (like a league's own letter), drawn on a 64 by 64 square\n  B.marks = () => Object.assign({}, ((root.LH_CONFIG || {}).product || {}).marks, (root.LH.PRODUCT || {}).marks);\n  B.cleanImage = (v) => {\n    if (!v || typeof v !== 'object') throw new Error('Pick a logo.');\n    const color = v.color && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : undefined;\n    if (v.type === 'preset') { if (!B.ICONS[v.value]) throw new Error('Pick one of the logos.'); return { type: 'preset', value: v.value, color }; }\n    if (v.type === 'mark') { if (!B.marks()[v.value]) throw new Error('Pick one of the logos.'); return { type: 'mark', value: v.value, color }; }\n    if (v.type === 'stored') return { type: 'stored', value: String(v.value || '').replace(/[^0-9]/g, '').slice(0, 16), color };\n    if (v.type === 'initials') { const t = String(v.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(); if (!t) throw new Error('Type 1 to 3 letters.'); return { type: 'initials', value: t, color }; }\n    if (v.type === 'emoji') { const t = String(v.value || '').trim(); if (!t || t.length > 8) throw new Error('Pick an emoji.'); return { type: 'emoji', value: t, color }; }\n    if (v.type === 'url') {\n      const u = String(v.value || '').trim();\n      if (!/^https:\\/\\/[^\\s\"'<>]+$/i.test(u) || u.length > 600) throw new Error('Paste a link that starts with https:// (right-click a picture online and choose \"Copy image address\").');\n      return { type: 'url', value: u };\n    }\n    throw new Error('Pick a logo.');\n  };\n\n  // The logo as an SVG picture (not for 'url' logos, which are just the link)\n  B.svg = (logo, fallbackColor, size) => {\n    const lg = logo || { type: 'preset', value: 'trophy' };\n    const bg = lg.color || fallbackColor || '#ffb612', fg = B.textOn(bg);\n    const s = size || 64;\n    let inner;\n    if (lg.type === 'initials') {\n      const t = U.esc(lg.value || '?'), fs = t.length >= 3 ? 22 : t.length === 2 ? 28 : 34;\n      inner = '<text x=\"32\" y=\"33\" text-anchor=\"middle\" dominant-baseline=\"central\" font-family=\"Archivo,Arial,Helvetica,sans-serif\" font-weight=\"800\" font-size=\"' + fs + '\" fill=\"' + fg + '\">' + t + '</text>';\n    } else if (lg.type === 'emoji') {\n      inner = '<text x=\"32\" y=\"35\" text-anchor=\"middle\" dominant-baseline=\"central\" font-size=\"36\">' + U.esc(lg.value) + '</text>';\n    } else if (lg.type === 'mark' && B.marks()[lg.value]) {\n      inner = '<g fill=\"' + fg + '\" stroke=\"none\">' + B.marks()[lg.value] + '</g>';\n    } else {\n      inner = '<g fill=\"' + fg + '\" stroke=\"none\">' + (B.ICONS[lg.value] || B.ICONS.trophy).replace(/#fff/g, fg).replace(/#BADGE/g, bg) + '</g>';\n    }\n    return '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" width=\"' + s + '\" height=\"' + s + '\"><rect width=\"64\" height=\"64\" rx=\"14\" fill=\"' + bg + '\"/>' + inner + '</svg>';\n  };\n  B.dataUrl = (logo, fallbackColor) => logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(B.svg(logo && logo.type === 'stored' ? null : logo, fallbackColor));\n  B.teamLogo = (team, leagueColor) => team && team.logo ? team.logo : { type: 'initials', value: B.initials(team && team.name), color: leagueColor };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 2: every league setting in one place.\n * The commissioner screens are drawn from SECTIONS (labels and help in plain words), the engine reads the same\n * settings, and the rules page is written from them, so the three never disagree. Nothing about any one league\n * is hard-coded: a league is just a set of values, and PRESETS are starting points (Standard, PPR, Half PPR, Superflex, Best Ball).\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const S = LH.settings = {};\n\n  // Positions (ESPN's ids, since that's where the player data comes from)\n  S.POSITIONS = ['QB', 'RB', 'WR', 'TE', 'K', 'DST'];\n  S.POS_ESPN = { 1: 'QB', 2: 'RB', 3: 'WR', 4: 'TE', 5: 'K', 16: 'DST' };\n  S.POS_NAME = { QB: 'Quarterback', RB: 'Running Back', WR: 'Wide Receiver', TE: 'Tight End', K: 'Kicker', DST: 'Team Defense' };\n  // Lineup spots: who can play there. `espn` is ESPN's lineupSlotId (used when importing a league from ESPN).\n  S.SLOTS = [\n    { key: 'QB', espn: 0, label: 'QB', fits: ['QB'] },\n    { key: 'RB', espn: 2, label: 'RB', fits: ['RB'] },\n    { key: 'RBWR', espn: 3, label: 'RB/WR', fits: ['RB', 'WR'] },\n    { key: 'WR', espn: 4, label: 'WR', fits: ['WR'] },\n    { key: 'WRTE', espn: 5, label: 'WR/TE', fits: ['WR', 'TE'] },\n    { key: 'TE', espn: 6, label: 'TE', fits: ['TE'] },\n    { key: 'FLEX', espn: 23, label: 'FLEX', fits: ['RB', 'WR', 'TE'] },\n    { key: 'OP', espn: 7, label: 'OP', fits: ['QB', 'RB', 'WR', 'TE'] },\n    { key: 'DST', espn: 16, label: 'D/ST', fits: ['DST'] },\n    { key: 'K', espn: 17, label: 'K', fits: ['K'] },\n    { key: 'BN', espn: 20, label: 'Bench', bench: true },\n    { key: 'IR', espn: 21, label: 'IR', ir: true }\n  ];\n  S.SLOT = U.byKey(S.SLOTS, 'key');\n  S.SLOT_BY_ESPN = U.byKey(S.SLOTS, 'espn');\n\n  // ---- Every setting. type: text | longtext | number | money | toggle | choice | color | image | slots | scoring |\n  // payouts | fees | dayhour. `when` shows a field only when another setting has a value (\"waivers.type=faab\").\n  const DOW_OPTS = U.DOW.map((d, i) => [i, d]);\n  const HOURS = Array.from({ length: 24 }, (_, h) => [h, (h % 12 || 12) + ':00 ' + (h < 12 ? 'AM' : 'PM')]);\n  S.SECTIONS = [\n    { id: 'league', title: 'League', help: 'Name, season, and when each week starts', fields: [\n      { key: 'league.name', label: 'League name', type: 'text', max: 40, dflt: 'My League' },\n      { key: 'league.mode', label: 'Where your league plays', type: 'choice', dflt: 'standalone', options: [\n        ['standalone', 'Right here', 'The draft, lineups, waivers, trades, and scoring all happen in this app. NFL stats come from ESPN, but nobody needs an ESPN account.'],\n        ['espn', 'On ESPN, with this app alongside', 'Your league keeps playing on ESPN. This app shows scores, standings, and extras like money and history.']] },\n      { key: 'league.season', label: 'Season', type: 'number', min: 2020, max: 2100, dflt: new Date().getFullYear() },\n      { key: 'league.rolloverDay', label: 'New week starts on', type: 'choice', options: DOW_OPTS, dflt: 2, help: 'After the last game of the week. Waivers and lineups move to the next week then.' },\n      { key: 'league.rolloverHour', label: 'At', type: 'choice', options: HOURS, dflt: 3 },\n      { key: 'league.champLabel', label: 'The title game is called', type: 'text', max: 24, dflt: 'Championship', help: 'Shown in League History, like “Super Bowl” or “Championship.”' },\n      { key: 'league.founded', label: 'Year the league started', type: 'number', min: 0, max: 2100, dflt: 0, help: 'For League History. Leave 0 if you’d rather not say.' }\n    ]},\n    { id: 'look', title: 'Look & Branding', help: 'Logo, colors, and how names and scores show', fields: [\n      { key: 'brand.logo', label: 'League logo', type: 'image', dflt: { type: 'preset', value: 'trophy' }, help: 'It shows in the app, on the browser tab, on the home screen, and in notifications. Square pictures look best.' },\n      { key: 'brand.appName', label: 'Short name', type: 'text', max: 14, dflt: '', help: 'Used under the icon on phones, and at the top of the app when the full name doesn’t fit. Leave it blank to use the league name.' },\n      { key: 'brand.color', label: 'Main color', type: 'color', dflt: '#ffb612' },\n      { key: 'brand.theme', label: 'Light or dark', type: 'choice', dflt: 'auto', options: [['auto', 'Match the phone or computer'], ['dark', 'Always dark'], ['light', 'Always light']], help: 'Each person can change this for themselves.' },\n      { key: 'brand.textSize', label: 'Text size', type: 'choice', dflt: 'normal', options: [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']], help: 'The starting size. Each person can change this for themselves.' },\n      { key: 'display.dstLabel', label: 'Team defense is called', type: 'choice', dflt: 'D/ST', options: [['D/ST', 'D/ST'], ['DEF', 'DEF']] },\n      { key: 'display.managerNames', label: 'Show managers as', type: 'choice', dflt: 'short', options: [['full', 'Full names'], ['short', 'First name and last initial'], ['hidden', 'Team names only']] },\n      { key: 'display.winProb', label: 'Show win probability', type: 'toggle', dflt: true },\n      { key: 'display.holdLastWeek', label: 'Keep showing last week until', type: 'toggle', dflt: false, help: 'After the week ends, This Week keeps showing the finished week for a while so everyone can see the results.' },\n      { key: 'display.holdDay', label: 'Day', type: 'choice', options: DOW_OPTS, dflt: 2, when: 'display.holdLastWeek=true' },\n      { key: 'display.holdHour', label: 'Time', type: 'choice', options: HOURS, dflt: 17, when: 'display.holdLastWeek=true' }\n    ]},\n    { id: 'roster', title: 'Rosters & Lineups', help: 'Lineup spots, position limits, IR, and locks', fields: [\n      { key: 'roster.slots', label: 'Lineup spots', type: 'slots', dflt: { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 0, DST: 1, K: 1, BN: 7, IR: 1 },\n        help: 'FLEX takes an RB, WR, or TE. OP (sometimes called Superflex) takes a QB, RB, WR, or TE.' },\n      { key: 'roster.limits', label: 'Most players allowed at each position', type: 'limits', dflt: { QB: 0, RB: 0, WR: 0, TE: 0, K: 0, DST: 0 }, help: '0 means no limit.' },\n      { key: 'roster.irWho', label: 'Who can go on IR', type: 'choice', dflt: 'out', options: [['out', 'Players marked Out, IR, or Suspended'], ['ir', 'Only players on IR']] },\n      { key: 'lineup.lock', label: 'When players lock', type: 'choice', dflt: 'player', options: [\n        ['player', 'Each player locks when his own game starts'], ['week', 'Everyone locks when the week’s first game starts']] },\n      { key: 'lineup.autoAllowed', label: 'Let managers turn on automatic lineups', type: 'toggle', dflt: true, help: 'The app sets their best lineup by projection before each game, skipping players who are out or on a bye.' },\n      { key: 'lineup.bestBall', label: 'Bench counts (best possible lineup)', type: 'choice', dflt: 'off', options: [\n        ['off', 'Never: the lineup you set is what counts'], ['playoffs', 'In the playoffs'], ['all', 'All season']],\n        help: 'In those weeks lineups set themselves: during the week by projection, and at the end the best possible lineup counts, so a bench player who outscores a starter at a spot he can fill takes that spot.' }\n    ]},\n    { id: 'scoring', title: 'Scoring', help: 'Points for each stat', fields: [\n      { key: 'scoring.preset', label: 'Scoring', type: 'choice', dflt: 'standard', options: [\n        ['standard', 'Standard', 'No points for catches.'], ['half', 'Half PPR', 'Half a point per catch.'], ['ppr', 'PPR', 'A point per catch.'], ['custom', 'Custom', 'Set every number yourself.']] },\n      { key: 'scoring.items', label: 'Points for each stat', type: 'scoring', dflt: null, help: 'Every stat ESPN tracks. Leave a stat at 0 to ignore it.' }\n    ]},\n    { id: 'schedule', title: 'Schedule & Playoffs', help: 'Regular season, playoffs, and tiebreakers', fields: [\n      { key: 'schedule.regularWeeks', label: 'Regular season weeks', type: 'number', min: 1, max: 17, dflt: 14 },\n      { key: 'schedule.startWeek', label: 'First week (NFL week)', type: 'number', min: 1, max: 17, dflt: 1 },\n      { key: 'schedule.type', label: 'Matchups', type: 'choice', dflt: 'random', options: [['random', 'Everyone plays everyone, in a random order'], ['division', 'Play your division twice']] },\n      { key: 'schedule.median', label: 'Extra game against the league median', type: 'toggle', dflt: false, help: 'Each week you also get a win if you beat half the league’s scores.' },\n      { key: 'schedule.tiebreak', label: 'Standings ties are broken by', type: 'choice', dflt: 'points', options: [['points', 'Total points'], ['h2h', 'Head-to-head record, then total points'], ['division', 'Division record, then total points']] },\n      { key: 'playoffs.teams', label: 'Playoff teams', type: 'number', min: 2, max: 16, dflt: 6 },\n      { key: 'playoffs.weeksPerRound', label: 'Weeks per playoff round', type: 'choice', dflt: 1, options: [[1, 'One'], [2, 'Two (scores add up)']] },\n      { key: 'playoffs.byes', label: 'Top seeds get a bye', type: 'toggle', dflt: true, help: 'Only matters when the number of playoff teams isn’t 2, 4, 8, or 16.' },\n      { key: 'playoffs.reseed', label: 'Re-seed after each round', type: 'toggle', dflt: false, help: 'The best remaining seed always plays the worst.' },\n      { key: 'playoffs.divisionWinners', label: 'Division winners get the top seeds', type: 'toggle', dflt: false },\n      { key: 'playoffs.thirdPlace', label: 'Third-place game', type: 'toggle', dflt: true },\n      { key: 'playoffs.consolation', label: 'Teams out of the playoffs still get a matchup', type: 'toggle', dflt: true, help: 'Just for fun. Points still count toward total points either way.' },\n      { key: 'playoffs.tie', label: 'A tied playoff game goes to', type: 'choice', dflt: 'seed', options: [['seed', 'The higher seed'], ['bench', 'The team with more bench points']] }\n    ]},\n    { id: 'waivers', title: 'Waivers & Free Agents', help: 'Waiver order, bidding, and pickup limits', fields: [\n      { key: 'waivers.type', label: 'Who gets a player when two teams want him', type: 'choice', dflt: 'rolling', options: [\n        ['rolling', 'Waiver order', 'Starts in reverse draft order. Whoever gets a player moves to the back of the line.'],\n        ['reverse', 'Reverse standings each week', 'Each week the order resets to the reverse of the standings. Whoever gets a player moves to the back for the rest of the week.'],\n        ['faab', 'Blind bidding (FAAB)', 'Each team has a budget for the season. The highest bid wins.']] },\n      { key: 'waivers.budget', label: 'Bidding budget for the season', type: 'money', dflt: 100, when: 'waivers.type=faab' },\n      { key: 'waivers.zeroBids', label: 'Allow $0 bids', type: 'toggle', dflt: true, when: 'waivers.type=faab' },\n      { key: 'waivers.days', label: 'Days a dropped player stays on waivers', type: 'number', min: 0, max: 7, dflt: 2 },\n      { key: 'waivers.hour', label: 'Waivers are processed at', type: 'choice', options: HOURS, dflt: 3, help: 'Eastern time.' },\n      { key: 'waivers.gameLock', label: 'Free agents go on waivers once their game starts', type: 'toggle', dflt: true, help: 'So nobody can pick up a player after he’s already scored.' },\n      { key: 'waivers.byeDrop', label: 'Bye-week drop protection for K and D/ST', type: 'toggle', dflt: false,\n        help: 'If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.' },\n      { key: 'waivers.addsPerWeek', label: 'Most pickups per week', type: 'number', min: 0, max: 50, dflt: 0, help: '0 means no limit.' },\n      { key: 'waivers.addsPerSeason', label: 'Most pickups per season', type: 'number', min: 0, max: 200, dflt: 0, help: '0 means no limit.' }\n    ]},\n    { id: 'trades', title: 'Trades', help: 'Approvals, vetoes, and the deadline', fields: [\n      { key: 'trades.allowed', label: 'Allow trades', type: 'toggle', dflt: true },\n      { key: 'trades.review', label: 'After a trade is accepted', type: 'choice', dflt: 'none', when: 'trades.allowed=true', options: [\n        ['none', 'It goes through right away'], ['commish', 'The commissioner approves it'], ['vote', 'The league can vote to veto it']] },\n      { key: 'trades.reviewHours', label: 'Hours to vote', type: 'number', min: 1, max: 96, dflt: 24, when: 'trades.review=vote' },\n      { key: 'trades.vetoVotes', label: 'Votes needed to veto', type: 'number', min: 1, max: 15, dflt: 4, when: 'trades.review=vote' },\n      { key: 'trades.deadlineWeek', label: 'Trade deadline (last week trades are allowed)', type: 'number', min: 0, max: 17, dflt: 0, help: '0 means no deadline.', when: 'trades.allowed=true' }\n    ]},\n    { id: 'draft', title: 'Draft & Keepers', help: 'Draft type, order, clock, and keepers', fields: [\n      { key: 'draft.type', label: 'Draft type', type: 'choice', dflt: 'snake', options: [\n        ['snake', 'Snake', 'The order flips every round.'], ['linear', 'Same order every round'],\n        ['3rr', 'Snake with a third-round flip', 'Like snake, but round 3 goes in the same order as round 2.'], ['auction', 'Auction', 'Everyone bids on players with a budget.']] },\n      { key: 'draft.when', label: 'Draft date and time', type: 'datetime', dflt: null },\n      { key: 'draft.style', label: 'How you draft', type: 'choice', dflt: 'live', options: [\n        ['live', 'Live in the app', 'Everyone picks from their phone or computer.'], ['offline', 'In person', 'The commissioner types in each pick.']] },\n      { key: 'draft.clock', label: 'Seconds per pick', type: 'number', min: 0, max: 600, dflt: 90, help: '0 means no clock. When the clock runs out, the app picks the best available player.' },\n      { key: 'draft.budget', label: 'Auction budget', type: 'money', dflt: 200, when: 'draft.type=auction' },\n      { key: 'draft.order', label: 'Draft order', type: 'choice', dflt: 'random', options: [['random', 'Random'], ['manual', 'Set by the commissioner'],\n        ['reverseStandings', 'Reverse of last season’s standings'], ['reverseTotal', 'Reverse of last season’s total points']] },\n      { key: 'keepers.max', label: 'Keepers per team', type: 'number', min: 0, max: 10, dflt: 0, help: '0 means no keepers.' },\n      { key: 'keepers.cost', label: 'A keeper uses the team’s pick in', type: 'choice', dflt: 'round', when: 'keepers.max>0', options: [\n        ['round', 'The round he was drafted in last year'], ['earlier', 'One round earlier than last year'], ['first', 'The first round'], ['last', 'The last round'], ['none', 'No pick: keepers are extra']] },\n      { key: 'keepers.undraftedRound', label: 'Undrafted keepers count as round', type: 'number', min: 1, max: 30, dflt: 10, when: 'keepers.max>0' },\n      { key: 'keepers.noRepeat', label: 'A team can’t keep the same player two years in a row', type: 'toggle', dflt: false, when: 'keepers.max>0', help: 'Another team can still keep him (as if he went in round 1).' }\n    ]},\n    { id: 'money', title: 'Money', help: 'Fees, prizes, and who has paid', fields: [\n      { key: 'money.enabled', label: 'Track money', type: 'toggle', dflt: false },\n      { key: 'money.entry', label: 'Entry fee', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.keeperFees', label: 'Keeper fee by last year’s round', type: 'fees', dflt: [], when: 'money.enabled=true', help: 'Round 1 first. A player kept last year counts as round 1.' },\n      { key: 'money.freeMoves', label: 'Free pickups per team', type: 'number', min: 0, max: 100, dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.moveFee', label: 'Fee per pickup after that', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.tradeFee', label: 'Fee per trade (each team)', type: 'money', dflt: 0, when: 'money.enabled=true' },\n      { key: 'money.weeklyPrize', label: 'Weekly high score prize', type: 'money', dflt: 0, when: 'money.enabled=true', help: 'Ties split it.' },\n      { key: 'money.feesTo', label: 'Keeper, pickup, and trade fees go to', type: 'choice', dflt: 'pot', when: 'money.enabled=true', options: [\n        ['pot', 'The prize pot', 'Split by the prize percentages below.'], ['winners', 'The two winners', 'Half to the champion and half to the total points winner.']] },\n      { key: 'money.payouts', label: 'Prizes', type: 'payouts', dflt: { champion: [60, 30, 10], points: [] }, when: 'money.enabled=true',\n        help: 'Percent of what’s left after weekly prizes.' }\n    ]},\n    { id: 'notify', title: 'Notifications', help: 'Emails and phone notifications', fields: [\n      { key: 'notify.email', label: 'Send emails', type: 'toggle', dflt: true, help: 'Each person picks which emails they want. Google allows about 100 emails a day.' },\n      { key: 'notify.emailTest', label: 'Test mode: send every email to the commissioner instead', type: 'toggle', dflt: false, when: 'notify.email=true' },\n      { key: 'notify.push', label: 'Offer phone notifications (ntfy app)', type: 'toggle', dflt: true, help: 'Free. Each person turns them on in their settings.' },\n      { key: 'notify.ntfyServer', label: 'ntfy server', type: 'text', dflt: 'https://ntfy.sh', when: 'notify.push=true', advanced: true }\n    ]},\n    { id: 'rules', title: 'House Rules', help: 'Anything else for the League Rules page', fields: [\n      { key: 'rules.notes', label: 'Anything else', type: 'longtext', dflt: '', help: 'Shown at the end of the rules page. One rule per line.' }\n    ]}\n  ];\n  S.FIELDS = [];\n  S.SECTIONS.forEach(sec => sec.fields.forEach(f => { f.section = sec.id; S.FIELDS.push(f); }));\n  S.FIELD = U.byKey(S.FIELDS, 'key');\n\n  // Settings that aren't on the commissioner screens (filled in by the app)\n  const HIDDEN = {\n    data: { source: 'espn', espnLeagueId: '', mirror: false },\n    schedule: { weeks: null },           // { \"1\": [[\"t1\",\"t2\"], …], … } once made\n    playoffs: { startWeek: null },       // worked out from regular season weeks unless set\n    version: 1\n  };\n\n  S.defaults = () => {\n    const out = U.clone(HIDDEN);\n    S.FIELDS.forEach(f => U.deepSet(out, f.key, U.clone(f.dflt)));\n    out.scoring.items = U.clone(LH.scoring.PRESETS.standard);\n    return out;\n  };\n\n  // A league's settings, with anything missing filled in (settings saved by an older version keep working)\n  // Settings that are a whole list or table (the scoring table, the lineup spots, a logo…) are kept exactly as saved:\n  // filling them in from the defaults would add stats a league chose not to score\n  const WHOLE = { scoring: 1, slots: 1, limits: 1, payouts: 1, fees: 1, image: 1 };\n  S.normalize = (s) => {\n    const out = U.defaults(U.clone(s || {}), S.defaults());\n    if (s) Object.keys(S.FIELD).forEach(k => { const f = S.FIELD[k]; if (WHOLE[f.type]) { const v = U.deepGet(s, k); if (v != null) U.deepSet(out, k, U.clone(v)); } });\n    if (out.scoring.preset !== 'custom' && LH.scoring.PRESETS[out.scoring.preset]) out.scoring.items = U.clone(LH.scoring.PRESETS[out.scoring.preset]);\n    if (!out.playoffs.startWeek) out.playoffs.startWeek = out.schedule.startWeek + out.schedule.regularWeeks;\n    return out;\n  };\n\n  S.playoffWeeks = (s) => {\n    const rounds = Math.ceil(Math.log2(Math.max(2, s.playoffs.teams)));\n    const out = [];\n    for (let i = 0; i < rounds * s.playoffs.weeksPerRound; i++) out.push(s.playoffs.startWeek + i);\n    return out;\n  };\n  S.lastWeek = (s) => { const w = S.playoffWeeks(s); return w[w.length - 1]; };\n  S.isPlayoffWeek = (s, week) => week >= s.playoffs.startWeek && week <= S.lastWeek(s);\n  S.bestBallWeek = (s, week) => s.lineup.bestBall === 'all' || (s.lineup.bestBall === 'playoffs' && S.isPlayoffWeek(s, week));\n  S.starterSlots = (s) => { const out = []; S.SLOTS.forEach(sl => { if (sl.bench || sl.ir) return; for (let i = 0; i < (s.roster.slots[sl.key] || 0); i++) out.push(sl.key); }); return out; };\n  S.rosterSize = (s) => S.starterSlots(s).length + (s.roster.slots.BN || 0);   // IR spots are extra\n  S.slotLabel = (s, key) => key === 'DST' ? s.display.dstLabel : S.SLOT[key].label;\n  S.posLabel = (s, pos) => pos === 'DST' ? s.display.dstLabel : pos;\n\n  // Whether a field is showing, given the other settings (\"waivers.type=faab\", \"keepers.max>0\")\n  S.visible = (s, f) => {\n    if (!f.when) return true;\n    const m = /^([\\w.]+)(=|>)(.*)$/.exec(f.when);\n    if (!m) return true;\n    const v = U.deepGet(s, m[1]);\n    return m[2] === '>' ? Number(v) > Number(m[3]) : String(v) === m[3];\n  };\n\n  // Checks and cleans one change from the commissioner screens; returns the value to save or throws a plain message\n  S.clean = (f, v) => {\n    switch (f.type) {\n      case 'text': case 'longtext': { const t = String(v == null ? '' : v).trim(); if (f.max && t.length > f.max) throw new Error(f.label + ' can be at most ' + f.max + ' characters.'); if (f.key === 'league.name' && !t) throw new Error('The league needs a name.'); return t; }\n      case 'number': case 'money': { const n = Number(v); if (!isFinite(n)) throw new Error(f.label + ' needs a number.'); if (f.min != null && n < f.min) throw new Error(f.label + ' can’t be less than ' + f.min + '.'); if (f.max != null && n > f.max) throw new Error(f.label + ' can’t be more than ' + f.max + '.'); return f.type === 'money' ? U.round(n, 2) : n; }\n      case 'toggle': return v === true || v === 'true';\n      case 'choice': { const hit = f.options.filter(o => String(o[0]) === String(v))[0]; if (!hit) throw new Error('Pick one of the choices for ' + f.label + '.'); return hit[0]; }\n      case 'color': if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error('Colors look like #ffb612.'); return String(v).toLowerCase();\n      case 'image': return LH.brand.cleanImage(v);\n      case 'datetime': return v ? Number(v) || null : null;\n      case 'slots': { const out = {}; S.SLOTS.forEach(sl => { const n = Math.floor(Number((v || {})[sl.key]) || 0); if (n < 0 || n > 10) throw new Error('Each lineup spot can have 0 to 10.'); out[sl.key] = n; });\n        if (!S.SLOTS.some(sl => !sl.bench && !sl.ir && out[sl.key] > 0)) throw new Error('A lineup needs at least one spot.'); return out; }\n      case 'limits': { const out = {}; S.POSITIONS.forEach(p => { out[p] = Math.max(0, Math.floor(Number((v || {})[p]) || 0)); }); return out; }\n      case 'scoring': { const out = {}; Object.keys(v || {}).forEach(k => { const n = Number(v[k]); if (isFinite(n) && n !== 0 && LH.scoring.STATS[k]) out[k] = U.round(n, 4); }); return out; }\n      case 'fees': return (Array.isArray(v) ? v : []).map(x => Math.max(0, U.round(Number(x) || 0, 2))).slice(0, 30);\n      case 'payouts': { const clean = (a) => (Array.isArray(a) ? a : []).map(x => Math.max(0, Number(x) || 0)).slice(0, 10);\n        const out = { champion: clean(v && v.champion), points: clean(v && v.points) };\n        const total = U.sum(out.champion) + U.sum(out.points); if (total && Math.abs(total - 100) > 0.01) throw new Error('Prizes need to add up to 100% (they add up to ' + U.round(total, 2) + '%).'); return out; }\n    }\n    return v;\n  };\n\n  // Applies a batch of changes { \"waivers.type\": \"faab\", … } and returns the new settings (or throws a plain message)\n  S.apply = (s, changes) => {\n    const out = S.normalize(s);\n    Object.keys(changes || {}).forEach(k => {\n      const f = S.FIELD[k];\n      if (!f) throw new Error('Unknown setting: ' + k);\n      U.deepSet(out, k, S.clean(f, changes[k]));\n      if (k === 'scoring.items') out.scoring.preset = 'custom';\n    });\n    return S.normalize(out);\n  };\n\n  // ---- Presets: starting points the commissioner can pick, then change anything\n  S.PRESETS = {\n    standard: { label: 'Standard ESPN-style league', values: {} },\n    ppr: { label: 'PPR league', values: { 'scoring.preset': 'ppr' } },\n    half: { label: 'Half PPR league', values: { 'scoring.preset': 'half' } },\n    superflex: { label: 'Superflex league', values: { 'scoring.preset': 'ppr', 'roster.slots': { QB: 1, RB: 2, RBWR: 0, WR: 2, WRTE: 0, TE: 1, FLEX: 1, OP: 1, DST: 1, K: 1, BN: 7, IR: 1 } } },\n    bestball: { label: 'Best ball (lineups set themselves all season)', values: { 'lineup.bestBall': 'all', 'scoring.preset': 'half' } }\n  };\n  S.fromPreset = (name, extra) => {\n    const p = S.PRESETS[name] || S.PRESETS.standard;\n    return S.apply(S.defaults(), Object.assign({}, p.values, extra || {}));\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 5: lineups. Who fits each spot, checking a lineup someone sets, players locking when their\n * game starts, the best lineup for a set of numbers (used for automatic lineups and for \"bench counts\" weeks).\n *\n * A roster is a list of { id, slot } (slot is a key from LH.settings.SLOTS: 'QB', 'FLEX', 'BN', 'IR', …).\n * `info(id)` gives a player's { pos, inj, tm } and `locked(id)` says whether his game has started.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const L = LH.lineup = {};\n\n  L.fits = (pos, slotKey) => { const sl = S.SLOT[slotKey]; return !!sl && (sl.bench || sl.ir || (sl.fits || []).indexOf(pos) > -1); };\n  L.irOk = (s, inj) => s.roster.irWho === 'ir' ? inj === 'IR' : ['O', 'IR', 'SSPD'].indexOf(inj) > -1;\n  L.isStarter = (slotKey) => !!S.SLOT[slotKey] && !S.SLOT[slotKey].bench && !S.SLOT[slotKey].ir;\n\n  // Checks a lineup change. `next` is the whole roster with new slots. Throws a plain-language message.\n  L.check = (s, prev, next, info, locked) => {\n    const prevSlot = U.byKey(prev, 'id');\n    const counts = {};\n    if (prev.length !== next.length || next.some(e => !prevSlot[e.id])) throw new Error('Your roster changed. Refresh and try again.');\n    next.forEach(e => {\n      const p = info(e.id) || {}, sl = S.SLOT[e.slot], was = prevSlot[e.id].slot;\n      if (!sl) throw new Error('That isn’t a lineup spot.');\n      if (e.slot !== was && locked(e.id)) throw new Error((p.n || 'That player') + '’s game has started, so he can’t be moved until next week.');\n      if (!L.fits(p.pos, e.slot)) throw new Error((p.n || 'That player') + ' can’t play ' + S.slotLabel(s, e.slot) + '.');\n      if (sl.ir && e.slot !== was && !L.irOk(s, p.inj)) throw new Error((p.n || 'That player') + ' can only go on IR when he’s ' + (s.roster.irWho === 'ir' ? 'on IR' : 'out, on IR, or suspended') + '.');\n      counts[e.slot] = (counts[e.slot] || 0) + 1;\n    });\n    S.SLOTS.forEach(sl => {\n      const max = sl.bench ? Infinity : (s.roster.slots[sl.key] || 0);\n      if ((counts[sl.key] || 0) > max) throw new Error(max ? 'You can only have ' + U.plural(max, 'player') + ' at ' + S.slotLabel(s, sl.key) + '.' : 'Your league doesn’t use ' + S.slotLabel(s, sl.key) + '.');\n    });\n    // Someone who's locked keeps his spot, so nobody can take it\n    return next;\n  };\n\n  // ---- Best assignment of players to the starting spots (the Hungarian method, so FLEX and friends come out right)\n  const hungarian = (cost) => {   // rows ≤ columns; returns the column for each row, lowest total cost\n    const n = cost.length, m = cost[0].length, INF = 1e18;\n    const u = new Array(n + 1).fill(0), v = new Array(m + 1).fill(0), p = new Array(m + 1).fill(0), way = new Array(m + 1).fill(0);\n    for (let i = 1; i <= n; i++) {\n      p[0] = i; let j0 = 0;\n      const minv = new Array(m + 1).fill(INF), used = new Array(m + 1).fill(false);\n      do {\n        used[j0] = true;\n        const i0 = p[j0]; let delta = INF, j1 = 0;\n        for (let j = 1; j <= m; j++) {\n          if (used[j]) continue;\n          const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];\n          if (cur < minv[j]) { minv[j] = cur; way[j] = j0; }\n          if (minv[j] < delta) { delta = minv[j]; j1 = j; }\n        }\n        for (let j = 0; j <= m; j++) { if (used[j]) { u[p[j]] += delta; v[j] -= delta; } else minv[j] -= delta; }\n        j0 = j1;\n      } while (p[j0] !== 0);\n      do { const j1 = way[j0]; p[j0] = p[j1]; j0 = j1; } while (j0);\n    }\n    const out = new Array(n).fill(-1);\n    for (let j = 1; j <= m; j++) if (p[j]) out[p[j] - 1] = j - 1;\n    return out;\n  };\n\n  // Puts the players with the highest values into `slots` (starter keys, repeats allowed). Returns { id: slot } for\n  // the players who start; everyone else sits. value(id) may return null for \"don't start him\".\n  L.best = (slots, ids, info, value) => {\n    if (!slots.length || !ids.length) return {};\n    const BIG = 1e6, NO = 1e9;\n    const cols = slots.length + ids.length;    // every starter spot, plus a bench seat for each player\n    const cost = ids.map(id => {\n      const p = info(id) || {}, val = value(id);\n      const row = [];\n      for (let j = 0; j < cols; j++) {\n        if (j >= slots.length) { row.push(BIG); continue; }\n        row.push(val == null || !L.fits(p.pos, slots[j]) ? NO : BIG - val - 1e-6);   // a hair better than sitting\n      }\n      return row;\n    });\n    const pick = hungarian(cost), out = {};\n    pick.forEach((j, i) => { if (j > -1 && j < slots.length && cost[i][j] < NO) out[ids[i]] = slots[j]; });\n    // Equal totals can come out more than one way: put the better player in the narrower spot (RB over FLEX)\n    const width = (k) => (S.SLOT[k].fits || []).length, starters = Object.keys(out);\n    for (let pass = 0; pass < 5; pass++) {\n      let swapped = false;\n      starters.forEach(x => starters.forEach(y => {\n        const sx = out[x], sy = out[y];\n        if (x === y || width(sx) >= width(sy)) return;\n        const px = info(x) || {}, py = info(y) || {};\n        if (L.fits(px.pos, sy) && L.fits(py.pos, sx) && U.num(value(y)) > U.num(value(x))) { out[x] = sy; out[y] = sx; swapped = true; }\n      }));\n      if (!swapped) break;\n    }\n    return out;\n  };\n\n  // Sets the best lineup by `value` without moving anyone who's locked. Returns the new roster.\n  L.autoSet = (s, roster, info, locked, value) => {\n    const open = S.starterSlots(s).slice();\n    const out = roster.map(e => Object.assign({}, e));\n    out.forEach(e => { if (locked(e.id) && L.isStarter(e.slot)) open.splice(open.indexOf(e.slot), 1); });\n    const free = out.filter(e => !locked(e.id) && e.slot !== 'IR');\n    const best = L.best(open, free.map(e => e.id), info, id => { const p = info(id) || {}; return p.out ? null : value(id); });\n    free.forEach(e => { e.slot = best[e.id] || 'BN'; });\n    return out;\n  };\n\n  // \"Bench counts\" weeks: the best possible lineup from everyone not on IR. Returns { starters: { id: slot }, total }.\n  L.bestBall = (s, roster, info, points) => {\n    const ids = roster.filter(e => e.slot !== 'IR').map(e => e.id);\n    const best = L.best(S.starterSlots(s), ids, info, id => U.num(points(id)));\n    return { starters: best, total: U.round(U.sum(Object.keys(best), id => U.num(points(id))), 2) };\n  };\n\n  // The starters as a list in lineup order, with empty spots: [{ slot, id|null }]\n  L.ordered = (s, starters) => {\n    const left = Object.keys(starters).slice();\n    return S.starterSlots(s).map(slot => {\n      const i = left.findIndex(id => starters[id] === slot);\n      const id = i > -1 ? Number(left.splice(i, 1)[0]) : null;\n      return { slot, id };\n    });\n  };\n  L.startersOf = (roster) => { const o = {}; roster.forEach(e => { if (L.isStarter(e.slot)) o[e.id] = e.slot; }); return o; };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 6: live projections and win probability (checked against ESPN's own numbers).\n *   Offense:  live = points so far + (share of game left × projection)\n *   Defense:  live = (1 − share left) × points so far + share left × projection, plus a small mid-game bump\n *   Team:     the starters' live numbers added up, never below the points already scored (unless a defense is\n *             still playing, since a defense can lose points)\n *   Win %:    each team's final is a bell curve around its live projection that can't go below its floor; the spread\n *             starts wide before anyone plays and narrows to each position's own swing as the games are played.\n * A player row here is { pos, a (points so far), p (projection for the week), r (share of his game left, 0 to 1) }.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const V = LH.live = {};\n  V.DST_BIAS = 0.25; V.TAPER = 0.12;\n  V.WP_K = 1.15;\n  V.SPREAD = { QB: 0.37, RB: 0.6, WR: 0.65, TE: 0.7, K: 0.5, DST: 0.85 };\n  V.FLOOR = { QB: -4, RB: -2, WR: -2, TE: -2, K: -1 };\n\n  const plateau = (x, a) => {\n    a = U.clamp(a, 0, 0.5); x = U.clamp(x, 0, 1);\n    if (a === 0) return x > 0 && x < 1 ? 1 : 0;\n    if (x < a) return 0.5 * (1 - Math.cos(Math.PI * (x / a)));\n    if (x > 1 - a) return 0.5 * (1 - Math.cos(Math.PI * ((1 - x) / a)));\n    return 1;\n  };\n  const left = (p) => p.r == null ? 1 : U.clamp(U.num(p.r), 0, 1);\n\n  V.player = (p) => {\n    const A = U.num(p.a), P = U.num(p.p), r = left(p);\n    if (p.pos !== 'DST') return A + r * P;\n    let live = (1 - r) * A + r * P;\n    if (p.started && r > 0 && r < 1) live += V.DST_BIAS * plateau(1 - r, V.TAPER);\n    return live;\n  };\n  // { actual, proj } for a list of starters\n  V.team = (starters) => {\n    let actual = 0, proj = 0, defensePlaying = false;\n    (starters || []).forEach(p => {\n      actual += U.num(p.a); proj += V.player(p);\n      if (p.pos === 'DST' && p.started && left(p) > 0) defensePlaying = true;\n    });\n    return { actual: U.round(actual, 2), proj: U.round(defensePlaying ? proj : Math.max(actual, proj), 2) };\n  };\n\n  const normCdf = (z) => {\n    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);\n    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));\n    return z > 0 ? 1 - p : p;\n  };\n  V.normCdf = normCdf;\n  const variance = (starters, w) => U.sum(starters, p => { const c = V.SPREAD[p.pos] || 0.65; return Math.pow((c + (V.WP_K - c) * w * w) * U.num(p.p), 2) * left(p); });\n  const floor = (actual, starters) => (starters || []).reduce((f, p) => {\n    if (!(left(p) > 0)) return f;\n    const lose = p.pos === 'DST' ? null : V.FLOOR[p.pos];\n    return lose == null ? -Infinity : f + lose;\n  }, U.num(actual));\n\n  // Chance team A beats team B. a and b are { actual, proj, final, starters: [player rows] }.\n  V.winProb = (a, b) => {\n    if (a.final && b.final) return a.actual > b.actual ? 1 : a.actual < b.actual ? 0 : 0.5;\n    const all = U.num(a.proj) + U.num(b.proj);\n    const leftPts = U.sum((a.starters || []).concat(b.starters || []), p => U.num(p.p) * left(p));\n    const w = all > 0 ? U.clamp(leftPts / all, 0, 1) : 1;\n    const A = { m: U.num(a.proj), s: Math.sqrt(variance(a.starters || [], w)), f: floor(a.actual, a.starters) };\n    const B = { m: U.num(b.proj), s: Math.sqrt(variance(b.starters || [], w)), f: floor(b.actual, b.starters) };\n    const sd = Math.sqrt(A.s * A.s + B.s * B.s), diff = A.m - B.m;\n    if (sd < 0.01) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;\n    const above = (t, x) => {\n      if (t.s < 0.01) return t.m > x ? 1 : 0;\n      if (x <= t.f) return 1;\n      return (1 - normCdf((x - t.m) / t.s)) / Math.max(1e-12, 1 - normCdf((t.f - t.m) / t.s));\n    };\n    if ((A.f - A.m) / (A.s || 1) < -8 && (B.f - B.m) / (B.s || 1) < -8) return normCdf(diff / sd);\n    if (B.s < 0.01) return above(A, B.m);\n    if (A.s < 0.01) return 1 - above(B, A.m);\n    const lo = Math.max(B.f, B.m - 8 * B.s), hi = B.m + 8 * B.s, n = 400, h = (hi - lo) / n;\n    const zb = Math.max(1e-12, 1 - normCdf((lo - B.m) / B.s));\n    let sum = 0;\n    for (let i = 0; i <= n; i++) {\n      const t = lo + i * h, z = (t - B.m) / B.s;\n      sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * (Math.exp(-z * z / 2) / (2.5066283 * B.s * zb)) * above(A, t);\n    }\n    return U.clamp(sum * h / 3, 0, 1);\n  };\n  // The number shown: 1–99 until both teams are done\n  V.shownPct = (prob, done) => { const p = Math.round(prob * 100); return done ? p : U.clamp(p, 1, 99); };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 7: the season. Making a schedule, standings with tiebreakers, and the playoff bracket.\n * Teams are ids ('t1', 't2', …). A week's results are { teamId: points }.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const SE = LH.season = {};\n\n  // ---- Schedule. Returns { \"1\": [[a, b], …], … } for the regular season weeks.\n  // Round robins by the circle method, so every team plays exactly once a week and everyone meets as evenly as\n  // possible. \"Play your division twice\" (two divisions of the same even size): each division plays a double round\n  // robin and the other weeks are games against the other division.\n  const circle = (ids) => {   // one full round robin: n − 1 weeks (a 'BYE' sits out if the count is odd)\n    const list = ids.length % 2 ? ids.concat(['BYE']) : ids.slice(), n = list.length, weeks = [];\n    for (let r = 0; r < n - 1; r++) {\n      const games = [];\n      for (let i = 0; i < n / 2; i++) { const a = list[i], b = list[n - 1 - i]; if (a !== 'BYE' && b !== 'BYE') games.push(r % 2 ? [b, a] : [a, b]); }\n      weeks.push(games);\n      list.splice(1, 0, list.pop());\n    }\n    return weeks;\n  };\n  SE.makeSchedule = (s, teams, seed) => {\n    const rand = U.seeded(seed || ('schedule' + s.league.season + teams.map(t => t.id).join(',')));\n    const weeks = s.schedule.regularWeeks, first = s.schedule.startWeek;\n    const ids = U.shuffle(teams.map(t => t.id), rand);\n    const divs = U.groupBy(teams.filter(t => t.division), 'division'), names = Object.keys(divs);\n    let pool;\n    if (s.schedule.type === 'division' && names.length === 2 && divs[names[0]].length === divs[names[1]].length && divs[names[0]].length % 2 === 0\n        && divs[names[0]].length + divs[names[1]].length === teams.length) {\n      const A = U.shuffle(divs[names[0]].map(t => t.id), rand), B = U.shuffle(divs[names[1]].map(t => t.id), rand), n = A.length;\n      const ra = circle(A), rb = circle(B);\n      const divWeeks = ra.map((g, i) => g.concat(rb[i]));\n      const divDouble = divWeeks.concat(divWeeks.map(w => w.map(g => [g[1], g[0]])));\n      const cross = []; for (let r = 0; r < n; r++) cross.push(A.map((a, i) => r % 2 ? [B[(i + r) % n], a] : [a, B[(i + r) % n]]));\n      // Spread the cross-division weeks through the season; the division rematches come in the second half\n      const take = Math.max(0, weeks - divDouble.length), crossUsed = U.shuffle(cross, rand).slice(0, take);\n      pool = []; let ci = 0;\n      const gap = take ? Math.max(1, Math.floor(divDouble.length / take)) : Infinity;\n      divDouble.forEach((w, i) => { pool.push(w); if (ci < crossUsed.length && (i + 1) % gap === 0) pool.push(crossUsed[ci++]); });\n      while (ci < crossUsed.length) pool.push(crossUsed[ci++]);\n      while (pool.length < weeks) pool = pool.concat(divDouble);\n    } else {\n      const once = circle(ids);\n      pool = [];\n      for (let k = 0; pool.length < weeks; k++) pool = pool.concat(k % 2 ? once.map(w => w.map(g => [g[1], g[0]])) : once);\n    }\n    const out = {};\n    for (let w = 0; w < weeks; w++) out[first + w] = pool[w];\n    return out;\n  };\n\n  // ---- Standings from finished weeks. results: { week: { teamId: points } }, schedule: { week: [[a, b]] }\n  SE.standings = (s, teams, schedule, results, upToWeek) => {\n    const row = {}, div = U.byKey(teams, 'id');\n    teams.forEach(t => { row[t.id] = { id: t.id, w: 0, l: 0, t: 0, pf: 0, pa: 0, dw: 0, dl: 0, dt: 0, h2h: {}, streak: '', games: 0 }; });\n    const add = (r, res, opp, pf, pa) => {\n      r[res]++; r.games++;\n      if (opp) {\n        r.h2h[opp] = r.h2h[opp] || { w: 0, l: 0, t: 0 }; r.h2h[opp][res]++;\n        if (div[r.id].division && div[r.id].division === div[opp].division) r['d' + res]++;\n      }\n      const last = r.streak.charAt(0).toLowerCase();\n      r.streak = last === res ? res.toUpperCase() + (Number(r.streak.slice(1)) + 1) : res.toUpperCase() + 1;\n    };\n    Object.keys(schedule || {}).map(Number).sort((a, b) => a - b).forEach(week => {\n      if (week > upToWeek || week >= s.playoffs.startWeek) return;\n      const res = results[week];\n      if (!res) return;\n      Object.keys(res).forEach(id => { if (row[id]) row[id].pf += U.num(res[id]); });\n      schedule[week].forEach(g => {\n        const a = row[g[0]], b = row[g[1]];\n        if (!a || !b) return;\n        const pa = U.num(res[g[0]]), pb = U.num(res[g[1]]);\n        a.pa += pb; b.pa += pa;\n        if (pa > pb) { add(a, 'w', b.id); add(b, 'l', a.id); } else if (pb > pa) { add(a, 'l', b.id); add(b, 'w', a.id); } else { add(a, 't', b.id); add(b, 't', a.id); }\n      });\n      if (s.schedule.median) {\n        const vals = Object.keys(res).map(k => U.num(res[k])).sort((x, y) => x - y);\n        const mid = vals.length % 2 ? vals[(vals.length - 1) / 2] : (vals[vals.length / 2 - 1] + vals[vals.length / 2]) / 2;\n        Object.keys(res).forEach(id => { if (row[id]) add(row[id], U.num(res[id]) > mid ? 'w' : U.num(res[id]) < mid ? 'l' : 't', null); });\n      }\n    });\n    const list = teams.map(t => { const r = row[t.id]; r.pf = U.round(r.pf, 2); r.pa = U.round(r.pa, 2); r.pct = r.games ? (r.w + 0.5 * r.t) / r.games : 0; r.division = t.division || ''; return r; });\n    return SE.sort(s, list);\n  };\n  SE.sort = (s, list) => {\n    const coin = (id) => U.seeded('coin' + id)();\n    const h2hPct = (r, group) => { let w = 0, g = 0; group.forEach(o => { const x = r.h2h[o.id]; if (x) { w += x.w + 0.5 * x.t; g += x.w + x.l + x.t; } }); return g ? w / g : 0.5; };\n    const divPct = (r) => { const g = r.dw + r.dl + r.dt; return g ? (r.dw + 0.5 * r.dt) / g : 0; };\n    const byPct = U.groupBy(list, r => r.pct.toFixed(6));\n    const out = [];\n    Object.keys(byPct).sort((a, b) => Number(b) - Number(a)).forEach(k => {\n      const group = byPct[k];\n      group.sort((a, b) => {\n        if (s.schedule.tiebreak === 'h2h' && group.length > 1) { const d = h2hPct(b, group) - h2hPct(a, group); if (d) return d; }\n        if (s.schedule.tiebreak === 'division') { const d = divPct(b) - divPct(a); if (d) return d; }\n        return (b.pf - a.pf) || (coin(a.id) - coin(b.id));\n      });\n      group.forEach(r => out.push(r));\n    });\n    out.forEach((r, i) => { r.rank = i + 1; });\n    return out;\n  };\n\n  // ---- Playoff seeds: the top teams in the standings (division winners first if the league says so)\n  SE.seeds = (s, standings) => {\n    let order = standings.slice();\n    if (s.playoffs.divisionWinners) {\n      const winners = [], seen = {};\n      order.forEach(r => { if (r.division && !seen[r.division]) { seen[r.division] = 1; winners.push(r); } });\n      order = winners.concat(order.filter(r => winners.indexOf(r) < 0));\n    }\n    return order.slice(0, s.playoffs.teams).map((r, i) => ({ team: r.id, seed: i + 1 }));\n  };\n\n  // The usual bracket order so the top two seeds can only meet in the final: 8 → [1,8,4,5,2,7,3,6]\n  const order = (n) => { let o = [1]; while (o.length < n) { const m = o.length * 2; o = [].concat.apply([], o.map(x => [x, m + 1 - x])); } return o; };\n\n  // ---- The bracket. points(team, weeks) gives a team's total over those weeks (or null if not played yet);\n  // done(weeks) says whether those weeks are finished; benchPts(team, weeks) is used for ties if the league says so.\n  SE.bracket = (s, seeds, points, done, benchPts) => {\n    const n = seeds.length;\n    if (n < 2) return null;\n    const R = Math.ceil(Math.log2(n)), size = Math.pow(2, R), wpr = s.playoffs.weeksPerRound;\n    const bySeed = U.byKey(seeds, 'seed'), TBD = { tbd: true };\n    const rounds = [];\n    let alive = order(size).map(x => bySeed[x] || null);   // null = a bye\n    let thirdPair = null;\n    for (let r = 0; r < R; r++) {\n      const weeks = []; for (let i = 0; i < wpr; i++) weeks.push(s.playoffs.startWeek + r * wpr + i);\n      if (r > 0 && s.playoffs.reseed) {\n        const left = alive.filter(Boolean).sort((a, b) => a.seed - b.seed);\n        alive = []; for (let i = 0; i < left.length / 2; i++) alive.push(left[i], left[left.length - 1 - i]);\n      }\n      const games = [], next = [];\n      const final = r === R - 1;\n      const side = (x) => x === TBD ? { team: '', seed: null, tbd: true } : x ? { team: x.team, seed: x.seed } : null;\n      for (let i = 0; i < alive.length; i += 2) {\n        const a = alive[i], b = alive[i + 1];\n        const g = { kind: final ? 'final' : 'bracket', a: side(a), b: side(b), weeks, winner: '' };\n        if (a === TBD || b === TBD) { next.push(TBD); games.push(g); continue; }\n        if (!a || !b) { g.winner = a ? 'a' : 'b'; g.bye = true; next.push(a || b); games.push(g); continue; }\n        if (done(weeks)) {\n          const pa = U.num(points(a.team, weeks)), pb = U.num(points(b.team, weeks));\n          g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);\n          let w = pa > pb ? 'a' : pb > pa ? 'b' : '';\n          if (!w && s.playoffs.tie === 'bench' && benchPts) { const ba = U.num(benchPts(a.team, weeks)), bb = U.num(benchPts(b.team, weeks)); w = ba > bb ? 'a' : bb > ba ? 'b' : ''; }\n          if (!w) w = a.seed < b.seed ? 'a' : 'b';\n          g.winner = w;\n          next.push(w === 'a' ? a : b);\n        } else {\n          const pa = points(a.team, weeks), pb = points(b.team, weeks);\n          if (pa != null) g.a.score = U.round(pa, 2);\n          if (pb != null) g.b.score = U.round(pb, 2);\n          next.push(TBD);\n        }\n        games.push(g);\n      }\n      if (final && thirdPair && s.playoffs.thirdPlace) {\n        const g = { kind: 'third', a: thirdPair[0] ? { team: thirdPair[0].team, seed: thirdPair[0].seed } : { team: '', seed: null, tbd: true }, b: thirdPair[1] ? { team: thirdPair[1].team, seed: thirdPair[1].seed } : { team: '', seed: null, tbd: true }, weeks, winner: '' };\n        if (g.a.tbd || g.b.tbd) games.push(g);\n        else {\n          if (done(weeks)) {\n            const pa = U.num(points(g.a.team, weeks)), pb = U.num(points(g.b.team, weeks));\n            g.a.score = U.round(pa, 2); g.b.score = U.round(pb, 2);\n            g.winner = pa > pb ? 'a' : pb > pa ? 'b' : (g.a.seed < g.b.seed ? 'a' : 'b');\n          } else { const pa = points(g.a.team, weeks), pb = points(g.b.team, weeks); if (pa != null) g.a.score = U.round(pa, 2); if (pb != null) g.b.score = U.round(pb, 2); }\n          games.push(g);\n        }\n      }\n      // The semifinal losers meet for third place\n      if (r === R - 2) thirdPair = games.filter(g => !g.bye).map(g => g.winner ? (g.winner === 'a' ? g.b : g.a) : null).map(x => x && x.seed ? bySeed[x.seed] : null);\n      rounds.push({ round: r + 1, weeks, name: final ? 'Championship' : (r === R - 2 ? 'Semifinals' : r === R - 3 ? 'Quarterfinals' : 'Round ' + (r + 1)), games });\n      alive = next;\n    }\n    const fin = rounds[R - 1].games.filter(g => g.kind === 'final')[0];\n    const champion = fin && fin.winner ? (fin[fin.winner] || {}).team : '';\n    const runnerUp = fin && fin.winner ? (fin[fin.winner === 'a' ? 'b' : 'a'] || {}).team : '';\n    const third = (rounds[R - 1].games.filter(g => g.kind === 'third')[0] || {});\n    return { rounds, champion, runnerUp, third: third.winner ? (third[third.winner] || {}).team : '' };\n  };\n\n  // Who plays whom in a week: regular season from the schedule, playoff weeks from the bracket, and everyone who\n  // isn't in a bracket game paired up by standings (just for fun; points count for total points either way)\n  SE.weekGames = (s, week, schedule, bracket, standings) => {\n    if (week < s.playoffs.startWeek) return ((schedule || {})[week] || []).map(g => ({ a: g[0], b: g[1], kind: 'regular' }));\n    const out = [], busy = {};\n    ((bracket && bracket.rounds) || []).forEach(r => {\n      if (r.weeks.indexOf(week) < 0) return;\n      r.games.forEach(g => {\n        if (g.a && g.b && g.a.team && g.b.team) { out.push({ a: g.a.team, b: g.b.team, kind: g.kind, round: r.name }); busy[g.a.team] = busy[g.b.team] = 1; }\n        else [g.a, g.b].forEach(x => { if (x && x.team) busy[x.team] = 1; });\n      });\n    });\n    if (s.playoffs.consolation !== false) {\n      const rest = (standings || []).filter(r => !busy[r.id]).map(r => r.id);\n      for (let i = 0; i + 1 < rest.length; i += 2) out.push({ a: rest[i], b: rest[i + 1], kind: 'consolation' });\n    }\n    return out;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 8: player moves. Free-agent pickups, drops, waiver claims and processing, trades, pickup limits\n * and fees, and commissioner moves. Everything works on the league's state object:\n *   st.rosters  { teamId: [{ id, slot, at, how }] }\n *   st.waivers  { playerId: { until, from, at, byeDrop: { team, week } } }   (players on waivers)\n *   st.claims   [{ id, team, add, drop, bid, rank, at, status, note }]\n *   st.trades   [{ id, from, to, give, get, dropFrom, dropTo, status, at, … }]\n *   st.tx       [{ id, at, week, type, team, adds, drops, fee, by, note }]   (the transaction log)\n *   st.faab     { teamId: dollars left }    st.order [teamIds] (waiver priority, first = first in line)\n * ctx has info(id) → { n, pos, inj, tm }, locked(id) → game started this week, byeWeek(id), now, week, by (user id).\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup;\n  const M = LH.moves = {};\n\n  M.init = (st, s, teams) => {\n    st.rosters = st.rosters || {}; st.waivers = st.waivers || {}; st.claims = st.claims || []; st.trades = st.trades || []; st.tx = st.tx || [];\n    st.faab = st.faab || {}; st.order = st.order && st.order.length ? st.order : teams.map(t => t.id);\n    teams.forEach(t => { st.rosters[t.id] = st.rosters[t.id] || []; if (st.faab[t.id] == null) st.faab[t.id] = s.waivers.budget; });\n    return st;\n  };\n  M.owner = (st, pid) => { const ids = Object.keys(st.rosters); for (let i = 0; i < ids.length; i++) if (st.rosters[ids[i]].some(e => String(e.id) === String(pid))) return ids[i]; return ''; };\n  // The next time waivers are processed, at or after `ms` (every day at the league's hour, Eastern time)\n  M.nextRun = (s, ms) => { const p = U.et(ms); let t = U.etToMs(p.y, p.m, p.d, s.waivers.hour, 0); if (t < ms) t += U.DAY; return t; };\n  // 'free', 'waivers' or the team that has him\n  M.status = (st, s, pid, ctx) => {\n    const team = M.owner(st, pid);\n    if (team) return team;\n    const w = st.waivers[pid];\n    if (w && w.until > ctx.now) return 'waivers';\n    if (s.waivers.gameLock && ctx.locked(pid)) return 'waivers';   // his game started: no picking him up after he scored\n    return 'free';\n  };\n  M.waiverUntil = (st, s, pid, ctx) => {\n    const w = st.waivers[pid];\n    if (w && w.until > ctx.now) return w.until;\n    return s.waivers.gameLock && ctx.locked(pid) ? M.nextRun(s, ctx.weekEnds || ctx.now) : 0;\n  };\n\n  // ---- Checks shared by every way of adding a player\n  const fail = (msg) => { throw new Error(msg); };\n  const name = (ctx, pid) => (ctx.info(pid) || {}).n || 'That player';\n  M.checkRoster = (s, roster, ctx) => {\n    const active = roster.filter(e => e.slot !== 'IR');\n    const max = S.rosterSize(s);\n    if (active.length > max) fail('That would put you at ' + active.length + ' players. The most is ' + max + ' (plus IR), so pick someone to drop.');\n    const irMax = s.roster.slots.IR || 0;\n    if (roster.filter(e => e.slot === 'IR').length > irMax) fail('Your IR spots are full.');\n    const count = U.groupBy(active, e => (ctx.info(e.id) || {}).pos);\n    S.POSITIONS.forEach(p => { const lim = s.roster.limits[p]; if (lim && (count[p] || []).length > lim) fail('You can have at most ' + lim + ' ' + S.posLabel(s, p) + (lim === 1 ? '' : 's') + '.'); });\n  };\n  M.addsCount = (st, team, week) => {\n    const mine = st.tx.filter(t => t.team === team && (t.type === 'add' || t.type === 'claim') && !t.undone);\n    return { week: mine.filter(t => t.week === week).length, season: mine.length };\n  };\n  const checkLimits = (st, s, team, ctx) => {\n    const c = M.addsCount(st, team, ctx.week);\n    if (s.waivers.addsPerWeek && c.week >= s.waivers.addsPerWeek) fail('You’ve used all ' + s.waivers.addsPerWeek + ' pickups for this week.');\n    if (s.waivers.addsPerSeason && c.season >= s.waivers.addsPerSeason) fail('You’ve used all ' + s.waivers.addsPerSeason + ' pickups for the season.');\n  };\n  M.moveFee = (st, s, team) => {\n    if (!s.money.enabled || !s.money.moveFee) return 0;\n    return M.addsCount(st, team).season >= s.money.freeMoves ? s.money.moveFee : 0;\n  };\n  const checkDrop = (st, team, drop, ctx) => {\n    if (!drop) return;\n    if (M.owner(st, drop) !== team) fail(name(ctx, drop) + ' isn’t on your team anymore.');\n    if (ctx.locked(drop)) fail(name(ctx, drop) + '’s game has started, so he can’t be dropped until next week.');\n  };\n  const log = (st, ctx, t) => { const tx = Object.assign({ id: U.id('x'), at: ctx.now, week: ctx.week, by: ctx.by || '' }, t); st.tx.push(tx); return tx; };\n\n  // Drops a player: he goes on waivers. If he's a K or D/ST on his bye week and the league uses bye-week protection,\n  // his old team gets first dibs on him when he clears.\n  const release = (st, s, team, pid, ctx) => {\n    st.rosters[team] = st.rosters[team].filter(e => String(e.id) !== String(pid));\n    const p = ctx.info(pid) || {};\n    const until = s.waivers.days > 0 ? M.nextRun(s, ctx.now + s.waivers.days * U.DAY) : 0;\n    const bye = s.waivers.byeDrop && (p.pos === 'K' || p.pos === 'DST') && ctx.byeWeek && ctx.byeWeek(pid) === ctx.week;\n    if (until || bye) st.waivers[pid] = { until: Math.max(until, bye ? M.nextRun(s, ctx.now) : 0), from: team, at: ctx.now, byeDrop: bye ? { team, week: ctx.week } : null };\n    else delete st.waivers[pid];\n  };\n  const take = (st, team, pid, how, ctx) => { st.rosters[team].push({ id: Number(pid), slot: 'BN', at: ctx.now, how }); delete st.waivers[pid]; };\n\n  // ---- Free agent pickup (right away). Optionally drops someone in the same move.\n  M.addFree = (st, s, team, add, drop, ctx) => {\n    const status = M.status(st, s, add, ctx);\n    if (status === 'waivers') fail(name(ctx, add) + ' is on waivers. Put in a claim instead.');\n    if (status !== 'free') fail(name(ctx, add) + ' is already on a team.');\n    checkDrop(st, team, drop, ctx);\n    checkLimits(st, s, team, ctx);\n    const after = st.rosters[team].filter(e => String(e.id) !== String(drop)).concat([{ id: add, slot: 'BN' }]);\n    M.checkRoster(s, after, ctx);\n    const fee = M.moveFee(st, s, team);\n    if (drop) release(st, s, team, drop, ctx);\n    take(st, team, add, 'add', ctx);\n    return log(st, ctx, { type: 'add', team, adds: [Number(add)], drops: drop ? [Number(drop)] : [], fee });\n  };\n  M.drop = (st, s, team, drop, ctx) => {\n    checkDrop(st, team, drop, ctx);\n    release(st, s, team, drop, ctx);\n    return log(st, ctx, { type: 'drop', team, adds: [], drops: [Number(drop)], fee: 0 });\n  };\n\n  // ---- Waiver claims\n  M.claim = (st, s, team, add, drop, bid, ctx) => {\n    if (M.status(st, s, add, ctx) !== 'waivers') fail(name(ctx, add) + ' isn’t on waivers' + (M.owner(st, add) ? '.' : '. You can pick him up right away.'));\n    if (drop) checkDrop(st, team, drop, ctx);\n    if (st.claims.some(c => c.status === 'pending' && c.team === team && String(c.add) === String(add) && String(c.drop || '') === String(drop || ''))) fail('You already have that claim in.');\n    bid = s.waivers.type === 'faab' ? U.round(Number(bid) || 0, 0) : 0;\n    if (s.waivers.type === 'faab') {\n      if (bid < (s.waivers.zeroBids ? 0 : 1)) fail('Bids start at ' + U.money(s.waivers.zeroBids ? 0 : 1) + '.');\n      if (bid > U.num(st.faab[team])) fail('You only have ' + U.money(U.num(st.faab[team])) + ' left to bid.');\n    }\n    const mine = st.claims.filter(c => c.team === team && c.status === 'pending');\n    const c = { id: U.id('c'), team, add: Number(add), drop: drop ? Number(drop) : null, bid, rank: mine.length + 1, at: ctx.now, status: 'pending', by: ctx.by || '' };\n    st.claims.push(c);\n    return c;\n  };\n  M.cancelClaim = (st, team, id) => { const c = st.claims.filter(x => x.id === id && x.team === team && x.status === 'pending')[0]; if (!c) fail('That claim already went through or was canceled.'); c.status = 'cancelled'; return c; };\n  M.rankClaims = (st, team, ids) => { ids.forEach((id, i) => { const c = st.claims.filter(x => x.id === id && x.team === team)[0]; if (c) c.rank = i + 1; }); };\n\n  // Waiver priority for the 'reverse' type: each week it resets to the reverse of the standings\n  M.newWeek = (st, s, standings) => {\n    if (s.waivers.type === 'reverse' && standings && standings.length) st.order = standings.slice().reverse().map(r => r.id);\n  };\n\n  // Processes every claim on players whose waiver time is up. Returns what happened, for notifications.\n  M.processWaivers = (st, s, ctx) => {\n    const due = {};\n    st.claims.filter(c => c.status === 'pending').forEach(c => {\n      const w = st.waivers[c.add];\n      const locked = !w && s.waivers.gameLock && ctx.locked(c.add);\n      if ((w && w.until <= ctx.now) || (!w && !locked && !M.owner(st, c.add))) due[c.add] = true;\n    });\n    const results = [];\n    const order = () => st.order.slice();\n    const valid = (c) => {\n      if (c.status !== 'pending' || !due[c.add] || M.owner(st, c.add)) return false;\n      if (c.drop && M.owner(st, c.drop) !== c.team) { c.status = 'lost'; c.note = 'The player you were dropping is no longer on your team.'; results.push(c); return false; }\n      if (s.waivers.type === 'faab' && c.bid > U.num(st.faab[c.team])) { c.status = 'lost'; c.note = 'You no longer have enough left to bid that much.'; results.push(c); return false; }\n      try {\n        checkLimits(st, s, c.team, ctx);\n        M.checkRoster(s, st.rosters[c.team].filter(e => String(e.id) !== String(c.drop)).concat([{ id: c.add, slot: 'BN' }]), ctx);\n      } catch (e) { c.status = 'lost'; c.note = e.message; results.push(c); return false; }\n      return true;\n    };\n    const award = (c, why) => {\n      const fee = M.moveFee(st, s, c.team);\n      if (c.drop) release(st, s, c.team, c.drop, ctx);\n      take(st, c.team, c.add, 'claim', ctx);\n      if (s.waivers.type === 'faab') st.faab[c.team] = U.round(U.num(st.faab[c.team]) - c.bid, 2);\n      else { st.order = order().filter(t => t !== c.team).concat([c.team]); }\n      c.status = 'won'; c.note = why || ''; c.doneAt = ctx.now;\n      log(st, ctx, { type: 'claim', team: c.team, adds: [c.add], drops: c.drop ? [c.drop] : [], fee, bid: c.bid, by: c.by });\n      st.claims.forEach(o => { if (o !== c && o.status === 'pending' && String(o.add) === String(c.add)) { o.status = 'lost'; o.note = 'Another team got him.'; o.wonBy = c.team; results.push(o); } });\n      results.push(c);\n    };\n    // Bye-week protection first: the team that dropped its K or D/ST on his bye gets him back if it claimed him\n    Object.keys(due).forEach(pid => {\n      const w = st.waivers[pid], bd = w && w.byeDrop;\n      if (!bd) return;\n      const mine = st.claims.filter(c => String(c.add) === String(pid) && c.team === bd.team).sort((a, b) => a.rank - b.rank).filter(valid)[0];\n      if (mine) award(mine, 'Bye-week protection: you dropped him on his bye.');\n    });\n    // Then everyone else: FAAB by highest bid (ties to waiver priority), otherwise by waiver priority\n    for (let guard = 0; guard < 500; guard++) {\n      const open = st.claims.filter(valid);\n      if (!open.length) break;\n      let pick;\n      if (s.waivers.type === 'faab') {\n        const rankOf = (t) => order().indexOf(t);\n        open.sort((a, b) => (b.bid - a.bid) || (rankOf(a.team) - rankOf(b.team)) || (a.rank - b.rank) || (a.at - b.at));\n        // a team's own preference comes first: only its top-ranked open claim is in play\n        pick = open.filter(c => open.filter(o => o.team === c.team).sort((x, y) => x.rank - y.rank)[0] === c)[0];\n      } else {\n        const ord = order();\n        for (let i = 0; i < ord.length && !pick; i++) pick = open.filter(c => c.team === ord[i]).sort((a, b) => a.rank - b.rank)[0];\n      }\n      if (!pick) break;\n      award(pick);\n    }\n    Object.keys(due).forEach(pid => { if (st.waivers[pid] && st.waivers[pid].until <= ctx.now) delete st.waivers[pid]; });\n    return results;\n  };\n\n  // ---- Trades\n  M.propose = (st, s, from, to, give, get, ctx, opts) => {\n    if (!s.trades.allowed) fail('Trades are turned off in this league.');\n    if (s.trades.deadlineWeek && ctx.week > s.trades.deadlineWeek) fail('The trade deadline has passed.');\n    if (from === to) fail('Pick another team to trade with.');\n    give = (give || []).map(Number); get = (get || []).map(Number);\n    if (!give.length && !get.length) fail('Add at least one player.');\n    give.forEach(p => { if (M.owner(st, p) !== from) fail(name(ctx, p) + ' isn’t on your team.'); });\n    get.forEach(p => { if (M.owner(st, p) !== to) fail(name(ctx, p) + ' isn’t on their team.'); });\n    const t = { id: U.id('t'), from, to, give, get, dropFrom: (opts && opts.dropFrom) || [], dropTo: [], note: String((opts && opts.note) || '').slice(0, 300), status: 'offered', at: ctx.now, by: ctx.by || '', votes: {} };\n    M.tradeRosterCheck(st, s, t, ctx, true);\n    st.trades.push(t);\n    return t;\n  };\n  // Would both rosters still be legal? `partial` lets the other team's drops be chosen when they accept.\n  M.tradeRosterCheck = (st, s, t, ctx, partial) => {\n    const after = (team, out, inn, drops) => st.rosters[team].filter(e => out.indexOf(Number(e.id)) < 0 && drops.indexOf(Number(e.id)) < 0).concat(inn.map(id => ({ id, slot: 'BN' })));\n    try { M.checkRoster(s, after(t.from, t.give, t.get, t.dropFrom), ctx); } catch (e) { fail('You’d have too many players. Choose who to drop as part of the trade. (' + e.message + ')'); }\n    if (!partial) { try { M.checkRoster(s, after(t.to, t.get, t.give, t.dropTo), ctx); } catch (e) { fail('They’d have too many players and need to choose who to drop. (' + e.message + ')'); } }\n  };\n  M.respond = (st, s, team, id, accept, ctx, dropTo) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || t.status !== 'offered') fail('That trade offer isn’t open anymore.');\n    if (t.to !== team) fail('That offer isn’t yours to answer.');\n    if (!accept) { t.status = 'rejected'; t.doneAt = ctx.now; return t; }\n    t.dropTo = (dropTo || []).map(Number);\n    t.dropTo.forEach(p => checkDrop(st, team, p, ctx));\n    M.tradeRosterCheck(st, s, t, ctx, false);\n    t.acceptedAt = ctx.now;\n    if (s.trades.review === 'commish') t.status = 'review';\n    else if (s.trades.review === 'vote') { t.status = 'review'; t.reviewUntil = ctx.now + s.trades.reviewHours * U.HOUR; }\n    else return M.processTrade(st, s, t, ctx);\n    return t;\n  };\n  M.cancelTrade = (st, team, id, ctx) => { const t = st.trades.filter(x => x.id === id)[0]; if (!t || t.from !== team || t.status !== 'offered') fail('That offer can’t be canceled now.'); t.status = 'cancelled'; t.doneAt = ctx.now; return t; };\n  M.vote = (st, s, team, id, veto, ctx) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || t.status !== 'review' || s.trades.review !== 'vote') fail('That trade isn’t up for a vote.');\n    if (team === t.from || team === t.to) fail('Teams in the trade can’t vote on it.');\n    t.votes[team] = veto ? 'veto' : 'ok';\n    if (Object.keys(t.votes).filter(k => t.votes[k] === 'veto').length >= s.trades.vetoVotes) { t.status = 'vetoed'; t.doneAt = ctx.now; }\n    return t;\n  };\n  M.review = (st, s, id, approve, ctx) => {\n    const t = st.trades.filter(x => x.id === id)[0];\n    if (!t || (t.status !== 'review' && t.status !== 'waiting')) fail('That trade isn’t waiting for a decision.');\n    if (!approve) { t.status = 'vetoed'; t.doneAt = ctx.now; return t; }\n    return M.processTrade(st, s, t, ctx);\n  };\n  // Puts a trade through. A player whose game has already started this week finishes the week with his old team,\n  // so the trade waits until the week is over.\n  M.processTrade = (st, s, t, ctx) => {\n    const all = t.give.concat(t.get, t.dropFrom, t.dropTo);\n    if (all.some(p => ctx.locked(p))) { t.status = 'waiting'; t.note2 = 'Goes through when this week’s games are over (a player in it has already played).'; return t; }\n    t.give.forEach(p => { if (M.owner(st, p) !== t.from) fail(name(ctx, p) + ' isn’t on ' + t.from + ' anymore.'); });\n    t.get.forEach(p => { if (M.owner(st, p) !== t.to) fail(name(ctx, p) + ' isn’t on ' + t.to + ' anymore.'); });\n    M.tradeRosterCheck(st, s, t, ctx, false);\n    t.dropFrom.forEach(p => release(st, s, t.from, p, ctx));\n    t.dropTo.forEach(p => release(st, s, t.to, p, ctx));\n    const move = (p, a, b) => { const e = st.rosters[a].filter(x => Number(x.id) === p)[0]; st.rosters[a] = st.rosters[a].filter(x => Number(x.id) !== p); st.rosters[b].push({ id: p, slot: 'BN', at: ctx.now, how: 'trade' }); return e; };\n    t.give.forEach(p => move(p, t.from, t.to));\n    t.get.forEach(p => move(p, t.to, t.from));\n    const fee = s.money.enabled ? s.money.tradeFee : 0;\n    log(st, ctx, { type: 'trade', team: t.from, other: t.to, adds: t.get, drops: t.give.concat(t.dropFrom), fee, tradeId: t.id });\n    log(st, ctx, { type: 'trade', team: t.to, other: t.from, adds: t.give, drops: t.get.concat(t.dropTo), fee, tradeId: t.id, mirror: true });\n    t.status = 'done'; t.doneAt = ctx.now;\n    return t;\n  };\n  // Trades whose vote is over, and trades waiting for the week to end\n  M.settleTrades = (st, s, ctx) => {\n    const out = [];\n    st.trades.forEach(t => {\n      try {\n        if (t.status === 'review' && t.reviewUntil && t.reviewUntil <= ctx.now) out.push(M.processTrade(st, s, t, ctx));\n        else if (t.status === 'waiting') out.push(M.processTrade(st, s, t, ctx));\n      } catch (e) { t.status = 'failed'; t.note2 = e.message; out.push(t); }\n    });\n    return out.filter(t => t.status !== 'waiting' && t.status !== 'review');\n  };\n\n  // ---- Commissioner moves: no waivers, limits or fees. Every one is logged with a note.\n  M.commishMove = (st, s, team, adds, drops, ctx, note) => {\n    (drops || []).forEach(p => { if (M.owner(st, p) !== team) fail(name(ctx, p) + ' isn’t on that team.'); });\n    (adds || []).forEach(p => { const o = M.owner(st, p); if (o) st.rosters[o] = st.rosters[o].filter(e => Number(e.id) !== Number(p)); });\n    (drops || []).forEach(p => { st.rosters[team] = st.rosters[team].filter(e => Number(e.id) !== Number(p)); delete st.waivers[p]; });\n    (adds || []).forEach(p => take(st, team, p, 'commish', ctx));\n    return log(st, ctx, { type: 'commish', team, adds: (adds || []).map(Number), drops: (drops || []).map(Number), fee: 0, note: note || '' });\n  };\n  // Undoes a pickup or claim if the players are still where the move left them\n  M.undo = (st, s, txId, ctx) => {\n    const t = st.tx.filter(x => x.id === txId)[0];\n    if (!t || t.undone) fail('That move can’t be undone.');\n    if (t.type === 'trade') fail('To undo a trade, make the reverse trade as the commissioner.');\n    t.adds.forEach(p => { if (M.owner(st, p) !== t.team) fail(name(ctx, p) + ' isn’t on that team anymore, so this can’t be undone.'); });\n    t.drops.forEach(p => { if (M.owner(st, p)) fail(name(ctx, p) + ' has been picked up since, so this can’t be undone.'); });\n    t.adds.forEach(p => { st.rosters[t.team] = st.rosters[t.team].filter(e => Number(e.id) !== Number(p)); });\n    t.drops.forEach(p => take(st, t.team, p, 'commish', ctx));\n    if (t.type === 'claim' && s.waivers.type === 'faab') st.faab[t.team] = U.round(U.num(st.faab[t.team]) + U.num(t.bid), 2);\n    t.undone = true; t.undoneAt = ctx.now;\n    return log(st, ctx, { type: 'undo', team: t.team, adds: t.drops, drops: t.adds, fee: 0, note: 'Undid a move from ' + U.when(t.at, { date: true }) });\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 9: the draft. Snake, same order every round, snake with a third-round flip, and auction.\n * Keepers fill their team's pick in the round they cost (or are extra). A pick clock with auto-pick from the team's\n * queue or the best player left. \"In person\" drafts let the commissioner type in every pick.\n *   d = { status: 'setup'|'live'|'paused'|'done', type, order: [teamIds], rounds, picks: [{ n, round, team, player, at,\n *         keeper, auto, price }], deadline, queues: { team: [ids] }, auction: { … } }\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  const D = LH.draft = {};\n  const fail = (msg) => { throw new Error(msg); };\n\n  D.create = (s, teams, order) => {\n    const ids = order && order.length ? order.slice() : teams.map(t => t.id);\n    return { status: 'setup', type: s.draft.type, order: ids, rounds: S.rosterSize(s), picks: [], queues: {}, keepers: [], clock: s.draft.clock,\n      auction: s.draft.type === 'auction' ? { budgets: ids.reduce((o, t) => { o[t] = s.draft.budget; return o; }, {}), nominator: 0, player: null, bid: 0, bidder: '', deadline: 0 } : null };\n  };\n  // Who picks n-th overall (0-based)\n  D.teamAt = (d, n) => {\n    const k = d.order.length, round = Math.floor(n / k) + 1, i = n % k;\n    let rev = false;\n    if (d.type === 'snake') rev = round % 2 === 0;\n    else if (d.type === '3rr') rev = round === 2 || round === 3 || (round > 3 && round % 2 === 1);\n    return { n, round, slot: i + 1, team: d.order[rev ? k - 1 - i : i] };\n  };\n  D.total = (d) => d.order.length * d.rounds;\n  D.taken = (d) => { const o = {}; d.picks.forEach(p => { if (p.player) o[p.player] = p.team; }); (d.keepers || []).forEach(k => { o[k.player] = k.team; }); return o; };\n  // The next open pick (keepers already fill theirs)\n  D.current = (d) => {\n    if (d.type === 'auction') return null;\n    const filled = {}; d.picks.forEach(p => { filled[p.n] = true; });\n    for (let n = 0; n < D.total(d); n++) if (!filled[n]) return D.teamAt(d, n);\n    return null;\n  };\n\n  // Keepers: { team, player, round } – the round comes from the keeper rule (or null when keepers are extra)\n  D.placeKeepers = (d, s, keepers) => {\n    d.keepers = [];\n    (keepers || []).forEach(k => {\n      if (s.keepers.cost === 'none' || d.type === 'auction') { d.keepers.push(Object.assign({}, k, { extra: true })); return; }\n      let round = U.clamp(k.round || s.keepers.undraftedRound, 1, d.rounds);\n      // the team's pick in that round, or the next round it still has\n      for (; round <= d.rounds; round++) {\n        let n = -1;\n        for (let x = (round - 1) * d.order.length; x < round * d.order.length; x++) if (D.teamAt(d, x).team === k.team && !d.picks.some(p => p.n === x)) { n = x; break; }\n        if (n > -1) { d.picks.push({ n, round, team: k.team, player: Number(k.player), keeper: true, at: 0 }); break; }\n      }\n    });\n    d.picks.sort((a, b) => a.n - b.n);\n  };\n  // What a keeper costs under the league's rule, from where he went in last year's draft (0 = undrafted)\n  D.keeperRound = (s, lastRound, keptLastYear) => {\n    const r = lastRound || s.keepers.undraftedRound;\n    switch (s.keepers.cost) {\n      case 'earlier': return Math.max(1, r - 1);\n      case 'first': return 1;\n      case 'last': return null;   // filled in as the team's last pick by placeKeepers' caller\n      case 'none': return null;\n      default: return keptLastYear ? 1 : r;\n    }\n  };\n\n  D.start = (d, now) => { if (d.status === 'done') fail('The draft is over.'); d.status = 'live'; d.startedAt = d.startedAt || now; D.resetClock(d, now); return d; };\n  D.pause = (d, now) => { if (d.status !== 'live') fail('The draft isn’t running.'); d.status = 'paused'; d.left = d.deadline ? Math.max(0, d.deadline - now) : 0; d.deadline = 0; return d; };\n  D.resume = (d, now) => { if (d.status !== 'paused') fail('The draft isn’t paused.'); d.status = 'live'; d.deadline = d.left ? now + d.left : (d.clock ? now + d.clock * 1000 : 0); return d; };\n  D.resetClock = (d, now) => { d.deadline = d.clock ? now + d.clock * 1000 : 0; };\n\n  // Can this team still add a player at this position? (position limits, and room for every starting spot)\n  D.fitsRoster = (s, d, team, pos, info) => {\n    const mine = d.picks.filter(p => p.team === team && p.player).map(p => (info(p.player) || {}).pos).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => (info(k.player) || {}).pos));\n    const lim = s.roster.limits[pos];\n    if (lim && mine.filter(x => x === pos).length >= lim) return false;\n    return true;\n  };\n\n  D.pick = (d, s, team, player, ctx) => {\n    if (d.status !== 'live') fail(d.status === 'paused' ? 'The draft is paused.' : 'The draft isn’t running.');\n    const cur = D.current(d);\n    if (!cur) fail('Every pick has been made.');\n    if (cur.team !== team && !ctx.commish) fail('It isn’t your pick.');\n    player = Number(player);\n    if (D.taken(d)[player]) fail((ctx.info(player) || {}).n + ' is already taken.');\n    if (!ctx.info(player)) fail('That player isn’t in the player list.');\n    if (!D.fitsRoster(s, d, cur.team, ctx.info(player).pos, ctx.info)) fail('That team already has the most allowed at that position.');\n    d.picks.push({ n: cur.n, round: cur.round, team: cur.team, player, at: ctx.now, by: ctx.by || '', auto: !!ctx.auto });\n    d.picks.sort((a, b) => a.n - b.n);\n    Object.keys(d.queues).forEach(t => { d.queues[t] = (d.queues[t] || []).filter(p => Number(p) !== player); });\n    if (!D.current(d)) { d.status = 'done'; d.doneAt = ctx.now; d.deadline = 0; } else D.resetClock(d, ctx.now);\n    return d.picks.filter(p => p.n === cur.n)[0];\n  };\n  // Starting spots this team still can't fill with the players it has: { RB: 1, K: 1, … } (by position needed)\n  D.needs = (s, d, team, info) => {\n    const mine = d.picks.filter(p => p.team === team && p.player).map(p => p.player).concat((d.keepers || []).filter(k => k.team === team && k.extra).map(k => k.player));\n    const best = LH.lineup.best(S.starterSlots(s), mine, info, () => 1);\n    const open = S.starterSlots(s).slice();\n    Object.keys(best).forEach(id => { open.splice(open.indexOf(best[id]), 1); });\n    return open;   // the starting spots still empty, like ['QB', 'FLEX', 'K']\n  };\n  // The best player left for a team: its queue first, then the rankings. Kickers and defenses wait for the last rounds,\n  // and once the team has only as many picks left as empty starting spots, it only takes players who fill one.\n  D.choose = (d, s, team, ranked, info) => {\n    const taken = D.taken(d), cur = D.current(d) || { round: d.rounds };\n    const picksLeft = d.rounds - d.picks.filter(p => p.team === team).length;\n    const open = D.needs(s, d, team, info);\n    const fillsOpen = (pos) => open.some(slot => LH.lineup.fits(pos, slot));\n    const must = picksLeft <= open.length;\n    const ok = (id) => { const p = info(id); return p && !taken[id] && D.fitsRoster(s, d, team, p.pos, info) && (!must || fillsOpen(p.pos)); };\n    const queue = (d.queues[team] || []).filter(ok);\n    if (queue.length) return Number(queue[0]);\n    const lateRound = picksLeft <= 2 || must;\n    for (let i = 0; i < ranked.length; i++) {\n      const id = ranked[i], p = info(id);\n      if (!ok(id)) continue;\n      if ((p.pos === 'K' || p.pos === 'DST') && !(lateRound && fillsOpen(p.pos))) continue;\n      return Number(id);\n    }\n    const any = ranked.filter(ok)[0] || ranked.filter(id => !taken[id] && info(id))[0];\n    return any ? Number(any) : null;\n  };\n  // Called whenever anyone looks at the draft: makes the pick when the clock has run out\n  D.tick = (d, s, ctx, ranked) => {\n    const made = [];\n    if (d.type === 'auction') { if (d.status === 'live' && d.auction.player && d.auction.deadline && ctx.now >= d.auction.deadline) made.push(D.sell(d, s, ctx)); return made; }\n    for (let guard = 0; guard < 400 && d.status === 'live' && d.deadline && ctx.now >= d.deadline; guard++) {\n      const cur = D.current(d); if (!cur) break;\n      const p = D.choose(d, s, cur.team, ranked, ctx.info);\n      if (p == null) break;\n      made.push(D.pick(d, s, cur.team, p, Object.assign({}, ctx, { commish: true, auto: true, now: d.deadline })));\n    }\n    return made;\n  };\n  D.undo = (d, ctx) => {\n    const last = d.picks.filter(p => !p.keeper && p.player).sort((a, b) => b.n - a.n)[0];\n    if (!last) fail('There’s no pick to undo.');\n    d.picks = d.picks.filter(p => p !== last);\n    if (d.status === 'done') d.status = 'paused';\n    D.resetClock(d, ctx.now);\n    return last;\n  };\n\n  // ---- Auction: teams take turns nominating; the clock restarts with every bid; the high bid wins when it runs out\n  const spotsLeft = (d, team) => d.rounds - d.picks.filter(p => p.team === team).length;\n  D.maxBid = (d, team) => { const left = spotsLeft(d, team); return left <= 0 ? 0 : d.auction.budgets[team] - (left - 1); };\n  D.nominator = (d) => { const k = d.order.length; for (let i = 0; i < k; i++) { const t = d.order[(d.auction.nominator + i) % k]; if (spotsLeft(d, t) > 0) return t; } return ''; };\n  D.nominate = (d, s, team, player, bid, ctx) => {\n    if (d.status !== 'live') fail('The draft isn’t running.');\n    if (d.auction.player) fail('Finish bidding on the current player first.');\n    if (D.nominator(d) !== team && !ctx.commish) fail('It isn’t your turn to nominate.');\n    player = Number(player); bid = Math.floor(Number(bid) || 1);\n    if (D.taken(d)[player]) fail('That player is already taken.');\n    if (bid < 1 || bid > D.maxBid(d, team)) fail('You can bid from $1 to ' + U.money(D.maxBid(d, team)) + '.');\n    Object.assign(d.auction, { player, bid, bidder: D.nominator(d), nominatedBy: D.nominator(d), deadline: ctx.now + Math.max(15, d.clock || 30) * 1000 });\n    return d.auction;\n  };\n  D.bid = (d, s, team, amount, ctx) => {\n    const a = d.auction;\n    if (d.status !== 'live' || !a.player) fail('Nobody is up for bids right now.');\n    amount = Math.floor(Number(amount) || 0);\n    if (amount <= a.bid) fail('Bid more than ' + U.money(a.bid) + '.');\n    if (amount > D.maxBid(d, team)) fail('The most you can bid is ' + U.money(D.maxBid(d, team)) + ' (you need $1 for each spot left).');\n    a.bid = amount; a.bidder = team; a.deadline = Math.max(a.deadline, ctx.now + 10000);\n    return a;\n  };\n  D.sell = (d, s, ctx) => {\n    const a = d.auction, n = d.picks.length;\n    const pick = { n, round: Math.floor(n / d.order.length) + 1, team: a.bidder, player: a.player, price: a.bid, at: ctx.now };\n    d.picks.push(pick);\n    a.budgets[a.bidder] -= a.bid;\n    a.player = null; a.bid = 0; a.bidder = ''; a.deadline = 0;\n    a.nominator = (d.order.indexOf(a.nominatedBy) + 1) % d.order.length;\n    if (d.order.every(t => spotsLeft(d, t) <= 0)) { d.status = 'done'; d.doneAt = ctx.now; }\n    return pick;\n  };\n\n  // The rosters the draft made (everyone on the bench; the app then sets each team's best lineup)\n  D.rosters = (d) => {\n    const out = {};\n    d.order.forEach(t => { out[t] = []; });\n    d.picks.concat((d.keepers || []).filter(k => k.extra)).forEach(p => { if (p.player && out[p.team]) out[p.team].push({ id: Number(p.player), slot: 'BN', at: p.at || 0, how: p.keeper || p.extra ? 'keeper' : 'draft' }); });\n    return out;\n  };\n  // Draft order from last season: reverse standings or reverse total points\n  D.orderFrom = (s, teams, lastSeason) => {\n    const ids = teams.map(t => t.id);\n    if (s.draft.order === 'random') return U.shuffle(ids, U.seeded('draft' + s.league.season));\n    if (!lastSeason) return ids;\n    if (s.draft.order === 'reverseStandings' && lastSeason.standings) return lastSeason.standings.slice().reverse().map(r => r.id).filter(id => ids.indexOf(id) > -1).concat(ids.filter(id => !lastSeason.standings.some(r => r.id === id)));\n    if (s.draft.order === 'reverseTotal' && lastSeason.points) return ids.slice().sort((a, b) => U.num(lastSeason.points[a]) - U.num(lastSeason.points[b]));\n    return ids;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 10: weeks and scores. Which NFL week it is, when each player locks, and a team's score for a\n * week (live during games, final after), including \"bench counts\" weeks where the best possible lineup counts.\n *   nfl = { weeks: { \"13\": { TEAM: { opp, home, at (kickoff ms) } } }, byes: { TEAM: week }, live: { TEAM: { s, d, r, sc } } }\n *   rows(id) = { pos, a (points), p (projection), r (share of game left), started, out } for this week\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings, L = LH.lineup, V = LH.live;\n  const W = LH.week = {};\n  const GAME = 4 * U.HOUR;   // a game is over about 4 hours after kickoff (the scoreboard says for sure)\n\n  // { week: { first, last, rollover, hold } } from the NFL schedule\n  W.calendar = (s, nfl) => {\n    const out = {};\n    Object.keys((nfl && nfl.weeks) || {}).forEach(w => {\n      const times = Object.keys(nfl.weeks[w]).map(t => nfl.weeks[w][t].at).filter(Boolean);\n      if (!times.length) return;\n      const first = Math.min.apply(null, times), last = Math.max.apply(null, times);\n      out[w] = { first, last, rollover: U.nextEt(last + GAME, s.league.rolloverDay, s.league.rolloverHour),\n        hold: s.display.holdLastWeek ? U.nextEt(last + GAME, s.display.holdDay, s.display.holdHour) : 0 };\n    });\n    return out;\n  };\n  // The week the league is in: the first one that hasn't rolled over yet (0 before the season, null after)\n  W.current = (cal, now) => {\n    const weeks = Object.keys(cal).map(Number).sort((a, b) => a - b);\n    for (let i = 0; i < weeks.length; i++) if (now < cal[weeks[i]].rollover) return weeks[i];\n    return null;\n  };\n  // The week This Week shows: the finished week until the hold time, if the league uses it\n  W.shown = (cal, now, current, s) => {\n    if (!current) return current;\n    const prev = cal[current - 1];\n    if (s.display.holdLastWeek && prev && prev.hold && now < prev.hold && current - 1 >= s.schedule.startWeek) return current - 1;\n    return current;\n  };\n  W.game = (nfl, week, tm) => ((nfl && nfl.weeks && nfl.weeks[week]) || {})[tm] || null;\n  W.onBye = (nfl, week, tm) => !!tm && tm !== 'FA' && !W.game(nfl, week, tm) && !!(nfl && nfl.weeks && nfl.weeks[week]);\n  // Whether a player's spot is locked this week\n  W.locked = (s, nfl, cal, week, tm, now) => {\n    if (s.lineup.lock === 'week') { const c = cal[week]; return !!c && now >= c.first; }\n    const g = W.game(nfl, week, tm);\n    return !!g && !!g.at && now >= g.at;\n  };\n  // Share of a team's game left (0 to 1): from the live scoreboard when it's fresh, otherwise by the kickoff time\n  W.gameLeft = (nfl, week, tm, now) => {\n    const g = W.game(nfl, week, tm);\n    if (!g) return 0;                      // bye: nothing left to play\n    const live = nfl.live && nfl.live[tm];\n    if (live && live.week === week) {\n      if (live.s === 'post') return 0;\n      if (live.s === 'pre') return 1;\n      if (live.r != null) return U.clamp(live.r, 0.01, 1);\n    }\n    if (!g.at || now < g.at) return 1;\n    return U.clamp(1 - (now - g.at) / (3.25 * U.HOUR), 0, 1);\n  };\n\n  // A team's score for a week. roster: [{ id, slot }]; rows(id) as above.\n  W.teamScore = (s, week, roster, rows) => {\n    const bestBall = S.bestBallWeek(s, week);\n    const info = (id) => rows(id) || {};\n    let starters;\n    if (bestBall) starters = L.best(S.starterSlots(s), roster.filter(e => e.slot !== 'IR').map(e => e.id), info, id => V.player(info(id)));\n    else starters = L.startersOf(roster);\n    const list = (cond) => roster.filter(cond).map(e => Object.assign({ id: e.id, slot: starters[e.id] || e.slot }, info(e.id)));\n    const st = list(e => starters[e.id] != null), bench = list(e => starters[e.id] == null);\n    const t = V.team(st);\n    const left = st.some(p => U.num(p.r) > 0);\n    return { actual: t.actual, proj: t.proj, done: !left, bestBall, starters: L.ordered(s, starters).map(x => x.id ? Object.assign({}, st.filter(p => p.id === x.id)[0], { slot: x.slot }) : { slot: x.slot, id: null }),\n      bench: bench.map(p => Object.assign(p, { slot: p.slot === 'IR' ? 'IR' : 'BN' })), benchPts: U.round(U.sum(bench, p => U.num(p.a)), 2) };\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 11: money (optional). Entry and keeper fees, pickup and trade fees, weekly high-score prizes,\n * season prizes, payments, and what each team owes or is owed at the end.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util;\n  const MO = LH.money = {};\n\n  // results: { week: { teamId: points } } for finished weeks; tx: the transaction log; keepers: [{ team, round, kept }]\n  // places: { champion: [ids], points: [ids] } (1st, 2nd, 3rd…) once the season is over; payments: [{ team, amount }]\n  MO.summary = (s, teams, results, tx, keepers, places, payments) => {\n    const m = s.money, row = {};\n    teams.forEach(t => { row[t.id] = { team: t.id, entry: m.entry, keeper: 0, moves: 0, moveFees: 0, trades: 0, tradeFees: 0, weekly: 0, weeklyWins: [], prizes: 0, paid: 0 }; });\n    (keepers || []).forEach(k => { const r = row[k.team]; if (r) r.keeper += U.num(m.keeperFees[Math.max(0, (k.kept ? 1 : (k.round || 99)) - 1)]); });\n    const counted = {};\n    (tx || []).filter(t => !t.undone).sort((a, b) => a.at - b.at).forEach(t => {\n      const r = row[t.team]; if (!r) return;\n      if (t.type === 'add' || t.type === 'claim') { r.moves++; counted[t.team] = (counted[t.team] || 0) + 1; if (counted[t.team] > m.freeMoves) r.moveFees += m.moveFee; }\n      if (t.type === 'trade') { r.trades++; r.tradeFees += m.tradeFee; }\n    });\n    // Weekly high score: ties split it\n    Object.keys(results || {}).forEach(w => {\n      const res = results[w], ids = Object.keys(res); if (!ids.length || !m.weeklyPrize) return;\n      const top = Math.max.apply(null, ids.map(id => U.num(res[id])));\n      const winners = ids.filter(id => U.num(res[id]) === top);\n      winners.forEach(id => { if (row[id]) { row[id].weekly += m.weeklyPrize / winners.length; row[id].weeklyWins.push(Number(w)); } });\n    });\n    const entries = U.sum(teams, t => row[t.id].entry), keeperFees = U.sum(teams, t => row[t.id].keeper);\n    const fees = U.sum(teams, t => row[t.id].moveFees + row[t.id].tradeFees);\n    const weekly = U.sum(teams, t => row[t.id].weekly);\n    // What the season prizes split: everything left after the weekly prizes, unless fees go straight to the winners\n    const feesToWinners = m.feesTo === 'winners';\n    const prizePool = entries - weekly + (feesToWinners ? 0 : keeperFees + fees);\n    const give = (ids, pcts) => (ids || []).forEach((id, i) => { if (row[id] && pcts[i]) row[id].prizes += prizePool * pcts[i] / 100; });\n    if (places) {\n      give(places.champion, m.payouts.champion);\n      give(places.points, m.payouts.points);\n      if (feesToWinners) [places.champion && places.champion[0], places.points && places.points[0]].forEach(id => { if (row[id]) row[id].prizes += (keeperFees + fees) / 2; });\n    }\n    (payments || []).forEach(p => { if (row[p.team]) row[p.team].paid += U.num(p.amount); });\n    const list = teams.map(t => {\n      const r = row[t.id];\n      r.owes = U.round(r.entry + r.keeper + r.moveFees + r.tradeFees, 2);\n      r.wins = U.round(r.weekly + r.prizes, 2);\n      r.balance = U.round(r.wins - r.owes + r.paid, 2);   // positive: the league owes them; negative: they owe\n      ['weekly', 'prizes', 'paid', 'moveFees', 'tradeFees', 'keeper'].forEach(k => { r[k] = U.round(r[k], 2); });\n      return r;\n    });\n    return { teams: list, pot: U.round(entries + keeperFees + fees, 2), entries, keeperFees, fees: U.round(fees, 2), weekly: U.round(weekly, 2), prizePool: U.round(prizePool, 2) };\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * League engine, part 12: the rules page, written from the settings so it always matches how the app works.\n */\n(function (root) {\n  const LH = root.LH, U = LH.util, S = LH.settings;\n  LH.rulesText = (s, teamCount) => {\n    const out = [], m = s.money;\n    const scoring = { standard: 'standard scoring (no points per reception)', half: 'half PPR scoring (half a point per catch)', ppr: 'PPR scoring (a point per catch)', custom: 'the league’s own scoring' }[s.scoring.preset];\n    out.push(teamCount + ' teams playing in weekly head to head matchups with ' + scoring + (s.schedule.median ? ', plus a weekly game against the league median' : '') + '.');\n    const counts = {};\n    S.starterSlots(s).forEach(k => { counts[k] = (counts[k] || 0) + 1; });\n    const parts = Object.keys(counts).map(k => (counts[k] > 1 ? counts[k] + ' ' : '') + S.slotLabel(s, k));\n    const last = parts.length > 1 ? parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1] : parts[0];\n    out.push('Starting lineup: ' + last + ', plus ' + U.plural(s.roster.slots.BN || 0, 'bench spot') + ' and ' + (s.roster.slots.IR ? U.plural(s.roster.slots.IR, 'IR spot') : 'no IR') + '.');\n    const draftName = { snake: 'Snake', linear: 'Straight', '3rr': 'Snake (third-round reversal)', auction: 'Auction' }[s.draft.type];\n    out.push(draftName + ' draft' + (s.keepers.max ? ', and each team can keep ' + U.plural(s.keepers.max, 'player') : '') + '.');\n    const pw = S.playoffWeeks(s);\n    out.push('The regular season is ' + s.schedule.regularWeeks + ' weeks. The top ' + s.playoffs.teams + ' teams make the playoffs, weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + '.');\n    if (s.lineup.bestBall === 'playoffs') out.push('In the playoffs, your bench counts. At the end of each week your best possible lineup is used, so a bench player who outscored a starter at a spot he can fill takes that spot.');\n    if (s.lineup.bestBall === 'all') out.push('Your bench counts every week. Your best possible lineup is used, so you never have to set a lineup.');\n    out.push(s.lineup.lock === 'week' ? 'Lineups lock when the week’s first game starts.' : 'Each player locks when his game starts. Until then you can change your lineup any time.');\n    const order = { rolling: 'Waiver priority starts in reverse draft order, and whoever gets a player moves to the back of the line.',\n      reverse: 'The waiver order resets each week to the reverse of the standings.',\n      faab: 'Waivers use blind bidding: each team has ' + U.money(s.waivers.budget) + ' to spend for the season, and the highest bid wins.' }[s.waivers.type];\n    out.push((s.waivers.days ? 'Dropped players are on waivers for ' + U.plural(s.waivers.days, 'day') + '. ' : '') + order);\n    if (s.waivers.byeDrop) out.push('If you drop your kicker or defense during their bye week, you get first priority to pick them back up for the following week.');\n    if (s.waivers.addsPerWeek || s.waivers.addsPerSeason) out.push('Pickup limits: ' + [s.waivers.addsPerWeek ? s.waivers.addsPerWeek + ' a week' : '', s.waivers.addsPerSeason ? s.waivers.addsPerSeason + ' a season' : ''].filter(Boolean).join(' and ') + '.');\n    if (s.trades.allowed) out.push('Trades ' + { none: 'go through as soon as they’re accepted', commish: 'go through once the commissioner approves them', vote: 'can be vetoed by the league: ' + s.trades.vetoVotes + ' votes within ' + s.trades.reviewHours + ' hours' }[s.trades.review] + (s.trades.deadlineWeek ? ', and the deadline is week ' + s.trades.deadlineWeek : '') + '.');\n    else out.push('No trades.');\n    if (s.keepers.max && s.keepers.noRepeat) out.push('You can’t keep your own keeper two years in a row.');\n    if (m.enabled) {\n      const fees = m.keeperFees.length ? ' plus a keeper fee: ' + m.keeperFees.map((f, i) => U.money(f) + (i === 0 ? ' for a keeper or 1st-round pick' : ' for ' + U.ordinal(i + 1))).join(', ') : '';\n      if (m.entry) out.push('Entry is ' + U.money(m.entry) + fees + '.');\n      if (m.moveFee) out.push('Pickups are ' + U.money(m.moveFee) + ' each' + (m.freeMoves ? ' after your first ' + m.freeMoves : '') + '.');\n      if (m.tradeFee) out.push('Trades cost ' + U.money(m.tradeFee) + ' per team.');\n      if (m.weeklyPrize) out.push('The top scorer each week wins ' + U.money(m.weeklyPrize) + '. Ties split it.');\n    }\n    out.push('Total points count every week, playoffs included.');\n    String(s.rules.notes || '').split(/\\n+/).map(x => x.trim()).filter(Boolean).forEach(x => out.push(x));\n    return out;\n  };\n})(typeof globalThis !== 'undefined' ? globalThis : this);\n\n;\n/*\n * The app, part 1: talking to the league's Google address, remembering who's signed in, the page frame (header and\n * tabs), the league's look (colors, logo, icons), and moving between pages. Pages register themselves in APP.views.\n */\n(function () {\n  const LH = window.LH, U = LH.util, C = window.LH_CONFIG || {};\n  const APP = window.APP = { views: {}, actions: {}, state: { boot: null, me: null, token: '', busy: false } };\n  const KEY = 'lh2_' + ((C.product || {}).id || 'app') + '_';\n  APP.C = C;\n\n  // ---- Saved on this device\n  APP.save = (k, v) => { try { if (v == null) localStorage.removeItem(KEY + k); else localStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) {} };\n  APP.load = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (e) { return null; } };\n  APP.prefs = () => { try { return JSON.parse(localStorage.getItem('lh2_prefs') || '{}'); } catch (e) { return {}; } };\n  APP.setPrefs = (p) => { try { localStorage.setItem('lh2_prefs', JSON.stringify(Object.assign(APP.prefs(), p))); } catch (e) {} APP.applyLook(); };\n\n  // How the app reaches its league:\n  //   on a website: the league's Google address (built in, or given once in the link as ?api=… and remembered)\n  //   served by the league's own Google web app: straight through Google (google.script.run), no address needed\n  //   the demo: a made-up league kept in the page, where nothing is saved\n  const START = window.LH_START || {};\n  APP.selfHosted = !!(window.google && google.script && google.script.run);\n  APP.demo = !!C.demo;\n  // A value from the page's address (?setup=…, ?join=…); the Google web app passes them along in LH_START\n  APP.param = (k) => START[k] || new URLSearchParams(location.search).get(k) || '';\n  if (!APP.selfHosted && APP.param('api')) APP.save('api', APP.param('api'));\n  APP.apiUrl = () => APP.selfHosted ? 'google' : APP.demo ? 'demo' : C.api || APP.load('api') || '';\n  // The app's own address (with the league's Google address in it when it isn't built in, so a phone's home-screen\n  // copy of the app, which keeps its own storage, still knows which league to open)\n  APP.homeUrl = () => APP.selfHosted ? START.home || '' : location.origin + location.pathname + (C.api || APP.demo || !APP.apiUrl() ? '' : '?api=' + encodeURIComponent(APP.apiUrl()));\n  // After a sign-up link has done its job, the address goes back to the plain one\n  APP.cleanUrl = (hash) => { delete START.setup; delete START.join; if (APP.selfHosted || APP.demo) { location.hash = hash; return; } try { history.replaceState(null, '', APP.homeUrl() + hash); } catch (e) { location.hash = hash; } APP.render(); };\n  if (START.go && !location.hash) location.hash = '#' + String(START.go).replace(/^#/, '');\n  // A sign-in is kept on this device (\"Keep me signed in\"), or only until the browser closes\n  const sess = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(KEY + k)); if (v == null) sessionStorage.removeItem(KEY + k); else sessionStorage.setItem(KEY + k, JSON.stringify(v)); } catch (e) { return null; } };\n  APP.state.token = APP.load('token') || sess('token') || '';\n\n  // ---- Talking to the league\n  const offline = () => new Error('Couldn’t reach the league. Check your internet connection and try again.');\n  APP.send = (req) => {\n    if (APP.demo) return APP.demoAnswer(req);\n    if (APP.selfHosted) return new Promise((resolve, reject) => google.script.run.withSuccessHandler(t => { try { resolve(JSON.parse(t)); } catch (e) { reject(offline()); } }).withFailureHandler(() => reject(offline())).lhApi(JSON.stringify(req)));\n    return fetch(APP.apiUrl(), { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req) }).then(r => r.json(), () => { throw offline(); });\n  };\n  APP.api = (a, body) => {\n    if (!APP.apiUrl()) return Promise.reject(new Error('This app isn’t connected to a league yet.'));\n    return APP.send(Object.assign({ a, t: APP.state.token }, body || {}))\n      .then(r => { if (!r.ok) { if (/sign in again/.test(r.error || '')) APP.signedOut(); throw new Error(r.error || 'Something went wrong.'); } return r; });\n  };\n  // The league snapshot: fetch, with a JSONP fallback for browsers that block the normal request\n  const jsonp = (url) => new Promise((resolve, reject) => {\n    const cb = 'lhcb' + Date.now(), s = document.createElement('script');\n    window[cb] = (d) => { resolve(d); delete window[cb]; s.remove(); };\n    s.onerror = () => { reject(new Error('Couldn’t reach the league.')); s.remove(); };\n    s.src = url + (url.indexOf('?') > -1 ? '&' : '?') + 'a=boot&callback=' + cb;\n    document.head.appendChild(s);\n  });\n  APP.refresh = (quiet) => {\n    const url = APP.apiUrl();\n    if (!url) { APP.render(); return Promise.resolve(); }\n    APP.state.busy = true; if (!quiet) APP.paintStatus();\n    const get = APP.selfHosted || APP.demo ? APP.send({ a: 'boot' }) : fetch(url + (url.indexOf('?') > -1 ? '&' : '?') + 'a=boot', { redirect: 'follow' }).then(r => r.json()).catch(() => jsonp(url));\n    return get\n      .then(d => { if (d && d.ok) { APP.state.boot = d; APP.state.fetched = Date.now(); APP.save('boot', d); APP.state.err = ''; } else if (d && d.error) APP.state.err = d.error; })\n      .catch(e => { APP.state.err = e.message; })\n      .then(() => APP.state.token ? APP.api('me').then(r => { APP.state.me = r.me; APP.save('me', r.me); }).catch(() => {}) : null)\n      .then(() => APP.logos())\n      .then(() => { APP.state.busy = false; APP.render(); APP.schedule(); APP.makeLogos(); });\n  };\n  // Every minute while games are on, every 5 minutes otherwise (and right away when the app comes back on screen)\n  APP.schedule = () => {\n    clearTimeout(APP._timer);\n    const b = APP.state.boot, live = b && Object.keys((b.nfl || {}).games || {}).some(t => b.nfl.games[t].s === 'in');\n    APP._timer = setTimeout(() => APP.refresh(true), live ? 60000 : 300000);\n  };\n  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (APP.state.fetched || 0) > 45000) APP.refresh(true); });\n\n  // Team logos kept in the league: fetched once per change and saved on this device\n  APP.logos = () => {\n    const b = APP.state.boot, have = APP.load('logos') || {};\n    if (have.v) APP.state.logos = have.logos;\n    if (!b || !b.logoV || have.v === b.logoV) return Promise.resolve();\n    return APP.api('logos').then(r => { APP.state.logos = r.logos; APP.save('logos', { v: r.v, logos: r.logos }); }).catch(() => {});\n  };\n  // On the commissioner's device: logos that are links to pictures become small icons kept in the league (so ESPN's own\n  // pictures, and sites that block other sites, show for everyone). Runs quietly in the background.\n  APP.makeLogos = () => {\n    if (!APP.isCommish() || APP._making) return;\n    const b = APP.state.boot, tried = APP.load('logoTried') || {}, kept = APP.state.logos || {};\n    // pictures the league keeps at full size (the Google side copies them as they are) get made small too\n    const big = (b.teams || []).filter(t => t.logo && t.logo.type === 'stored' && String(kept[t.id] || '').length > 40000 && tried[t.id] !== 'big' + t.logo.value);\n    const todo = (b.teams || []).filter(t => t.logo && t.logo.type === 'url' && /^https?:/.test(t.logo.value) && tried[t.id] !== t.logo.value);\n    if (!todo.length && !big.length) return;\n    APP._making = true;\n    const icon = (type, b64) => new Promise(resolve => {\n      const img = new Image();\n      img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);\n        c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };\n      img.onerror = () => resolve(null);\n      img.src = 'data:' + type + ';base64,' + b64;\n    });\n    let chain = Promise.resolve(), made = 0;\n    big.forEach(t => { chain = chain.then(() => { const m = String(kept[t.id]).match(/^data:([^;]+);base64,(.*)$/); return m ? icon(m[1], m[2]) : null; })\n      .then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null).catch(() => {}).then(() => { tried[t.id] = 'big' + t.logo.value; APP.save('logoTried', tried); }); });\n    todo.forEach(t => { chain = chain.then(() => APP.api('logoFetch', { team: t.id }).then(r => icon(r.type, r.data)).then(data => data ? APP.api('logoStore', { team: t.id, data }).then(() => { made++; }) : null)\n      .catch(() => {}).then(() => { tried[t.id] = t.logo.value; APP.save('logoTried', tried); })); });\n    chain.then(() => { APP._making = false; if (made) APP.refresh(true); });\n  };\n  APP.signedIn = (r, keep) => {\n    APP.state.token = r.token; APP.state.me = r.me;\n    if (keep === false) { sess('token', r.token); APP.save('token', null); } else { APP.save('token', r.token); sess('token', null); }\n    APP.save('me', r.me);\n  };\n  APP.signedOut = () => { APP.state.token = ''; APP.state.me = null; APP.save('token', null); sess('token', null); APP.save('me', null); };\n\n  // ---- Who am I, and which team am I looking at\n  APP.me = () => APP.state.me;\n  APP.isCommish = () => !!(APP.state.me && APP.state.me.role === 'commish');\n  APP.myTeam = () => {\n    const me = APP.state.me, b = APP.state.boot;\n    if (!me || !b) return null;\n    const pick = APP.load('team');\n    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);\n    return mine.indexOf(pick) > -1 ? pick : mine[0] || null;\n  };\n  APP.team = (id) => (APP.state.boot.teams || []).filter(t => t.id === id)[0] || { id, name: 'Team', logo: null };\n  APP.settings = () => LH.settings.normalize((APP.state.boot || {}).settings);\n  // A league that plays on ESPN: this app shows everything, and moves are made in the ESPN app\n  APP.onEspn = () => APP.settings().league.mode === 'espn';\n  APP.espnNote = (what) => '<div class=\"notice\">Your league plays on ESPN, so ' + what + ' in the ESPN Fantasy app. Changes show up here within a few minutes.</div>';\n\n  // ---- The league's look: colors, light/dark, text size, and its logo as the tab icon and home-screen icon\n  APP.applyLook = () => {\n    const b = APP.state.boot, p = APP.prefs(), root = document.documentElement;\n    const s = b && b.settings ? b.settings : { brand: { color: (C.product || {}).color || '#ffb612', theme: 'auto', textSize: 'normal' } };\n    const theme = p.theme || s.brand.theme || 'auto';\n    if (theme === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', theme);\n    root.setAttribute('data-size', p.textSize || s.brand.textSize || 'normal');\n    const dark = theme === 'dark' || (theme === 'auto' && !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches));\n    const color = s.brand.color || '#ffb612', bg = dark ? '#161c23' : '#eef1f4';\n    root.style.setProperty('--brand', color);\n    root.style.setProperty('--brand-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));\n    root.style.setProperty('--on-brand', LH.brand.textOn(color));\n    // The league's own color in place of the gold (the gold itself keeps the league site's exact shades)\n    ['--gold', '--gold-text', '--on-gold'].forEach(k => root.style.removeProperty(k));\n    if (String(color).toLowerCase() !== '#ffb612') {\n      root.style.setProperty('--gold', color);\n      root.style.setProperty('--gold-text', LH.brand.readable(color, dark ? '#1e262f' : '#ffffff'));\n      root.style.setProperty('--on-gold', LH.brand.textOn(color));\n    }\n    const meta = document.querySelector('meta[name=\"theme-color\"]'); if (meta) meta.setAttribute('content', bg);\n    if (!b || !b.settings) return;\n    const name = s.league.name, logo = s.brand.logo, short = s.brand.appName || name;\n    document.title = (APP.state.title ? APP.state.title + ' – ' : '') + name;\n    // the built-in icons already show the edition's own logo; only a league with its own logo needs new ones\n    const P = C.product || {};\n    if (C.api && JSON.stringify(logo) === JSON.stringify(P.logo) && color === P.color) return;\n    const href = LH.brand.dataUrl(logo, color);\n    const setLink = (rel, h) => { let l = document.querySelector('link[rel=\"' + rel + '\"]'); if (!l) { l = document.createElement('link'); l.rel = rel; document.head.appendChild(l); } if (l.href !== h) l.href = h; };\n    if (APP._logoFor !== href) {\n      APP._logoFor = href;\n      setLink('icon', href);\n      APP.pngIcon(logo, color, 180).then(png => { if (png) setLink('apple-touch-icon', png); });\n      APP.pngIcon(logo, color, 512).then(png => {\n        const m = { name, short_name: short, start_url: APP.homeUrl(), display: 'standalone', background_color: bg, theme_color: bg, icons: png ? [{ src: png, sizes: '512x512', type: 'image/png' }] : [] };\n        setLink('manifest', URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' })));\n      });\n      const t = document.querySelector('meta[name=\"apple-mobile-web-app-title\"]'); if (t) t.setAttribute('content', short);\n    }\n  };\n  // The logo as a PNG (phones want PNG home-screen icons)\n  APP.pngIcon = (logo, color, size) => new Promise(resolve => {\n    try {\n      const img = new Image(); img.crossOrigin = 'anonymous';\n      img.onload = () => { try { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.fillStyle = color; x.fillRect(0, 0, size, size); x.drawImage(img, 0, 0, size, size); resolve(c.toDataURL('image/png')); } catch (e) { resolve(null); } };\n      img.onerror = () => resolve(null);\n      img.src = logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(LH.brand.svg(logo, color, size).replace('rx=\"14\"', 'rx=\"0\"'));\n    } catch (e) { resolve(null); }\n  });\n\n  // ---- Pages\n  // Phones: a tab bar at the bottom. Computers: the same pages in the header (no bottom bar), like the league site.\n  const TABS = [['home', 'This Week', 'week'], ['team', 'My Team', 'team'], ['players', 'Players', 'players'], ['standings', 'Standings', 'standings'], ['more', 'More', 'more']];\n  const DESK = [['home', 'This Week'], ['team', 'My Team'], ['players', 'Players'], ['standings', 'Standings'], ['messages', 'Messages'], ['more', 'More']];\n  const OPEN = { login: 1, join: 1, forgot: 1, setup: 1, connect: 1, install: 1 };\n  APP.MORE = ['more', 'trades', 'draft', 'activity', 'money', 'settings', 'commish', 'install', 'history', 'rules', 'keepers', 'league'];\n  const SECTION = { m: 'home', teamview: 'standings', points: 'standings', playoffs: 'standings' };\n  APP.route = () => { const h = location.hash.replace(/^#/, ''); const parts = h.split('/'); return { name: parts[0] || 'home', args: parts.slice(1).map(decodeURIComponent) }; };\n  APP.go = (hash) => { if (location.hash === hash) APP.render(); else location.hash = hash; };\n  window.addEventListener('hashchange', () => { APP.closeDialog && APP.closeDialog(); APP.closeCard && APP.closeCard(); APP.render(); window.scrollTo(0, 0); });\n  // Things a page does once it's on screen (the Top Scores strip starts moving, long lines get fitted…)\n  APP.after = [];\n  APP.onScreen = (fn) => { APP.after.push(fn); };\n\n  APP.render = () => {\n    const b = APP.state.boot, r = APP.route();\n    APP.applyLook();\n    const el = document.getElementById('app');\n    const show = (html, tab) => { APP.after = APP.after || []; el.innerHTML = APP.frame(html, tab); const list = APP.after; APP.after = []; list.forEach(f => { try { f(); } catch (e) { console.error(e); } }); if (APP.fitAll) APP.fitAll(); };\n    const qsSetup = APP.param('setup');\n    if (qsSetup && r.name !== 'setup') { location.hash = '#setup/' + qsSetup; return; }\n    APP.after = [];\n    if (!APP.apiUrl() && r.name !== 'setup') return show(APP.views.connect());\n    if (!b && !OPEN[r.name]) return show(APP.state.err ? '<div class=\"err\">' + U.esc(APP.state.err) + '</div><button class=\"btn gold\" data-act=\"reload\">Try Again</button>' : '<div class=\"loading\"><span class=\"spin\"></span>Loading the league…</div>');\n    if (b && b.setup && r.name !== 'setup') return show(APP.title('Almost Ready') + '<p class=\"sub intro\">This league hasn’t been created yet. In the spreadsheet, click League, then Set Up, to create it.</p>');\n    if (!APP.state.token && !OPEN[r.name]) return show(APP.views.login());\n    if (APP.state.me && APP.state.me.mustChange && r.name !== 'settings') return show(APP.views.mustChange());\n    const view = APP.views[r.name] || APP.views.home;\n    let html;\n    APP.state.title = '';\n    try { html = view.apply(null, r.args); } catch (e) { console.error(e); html = '<div class=\"err\">This page had a problem: ' + U.esc(e.message) + '</div>'; }\n    show(html, SECTION[r.name] || (APP.MORE.indexOf(r.name) > -1 ? 'more' : r.name));\n  };\n  const unreadCount = () => { const u = (APP.state.me || {}).unread || {}; return (u.board || 0) + (u.dms || 0); };\n  const dot = (n) => n ? '<span class=\"dot\" aria-label=\"' + n + ' new\">' + (n > 99 ? '99+' : n) + '</span>' : '';\n  APP.frame = (inner, tab) => {\n    const b = APP.state.boot, s = b && b.settings, P = C.product || {};\n    const color = s ? s.brand.color : P.color;\n    const logo = s ? s.brand.logo : P.logo;\n    const name = s ? s.league.name : P.name || 'League';\n    const signed = !!(APP.state.token && b && !b.setup);\n    const n = signed ? unreadCount() : 0;\n    const wk = b && b.week, draftLive = b && b.draft && b.draft.status === 'live';\n    const title = !b || b.setup ? '' : draftLive ? 'Draft' : wk && wk.shown ? 'Week ' + wk.shown : 'Offseason';\n    const updated = b && b.at ? 'Updated ' + APP.ago(b.at) : '';\n    const cur = (t) => tab === t ? ' aria-current=\"page\"' : '';\n    const desk = signed ? '<nav class=\"desk-nav\" aria-label=\"Pages\">' + DESK.map(t => '<a href=\"#' + t[0] + '\"' + cur(t[0]) + '>' + t[1] + (t[0] === 'messages' ? dot(n) : '') + '</a>').join('') + '</nav>' : '';\n    const bar = signed ? '<nav class=\"tabbar\" aria-label=\"Pages\">' + TABS.map(t => '<a href=\"#' + t[0] + '\"' + (tab === t[0] || (t[0] === 'more' && tab === 'messages') ? ' aria-current=\"page\"' : '') + '>' + APP.icon(t[2]) + t[1] + (t[0] === 'more' ? dot(n) : '') + '</a>').join('') + '</nav>' : '';\n    const banner = APP.demo ? '<div class=\"banner\"><p><span>A demo with a made-up league. Nothing you change is saved.</span>' + (P.docsUrl ? '<a href=\"' + U.esc(P.docsUrl) + '\" target=\"_blank\" rel=\"noopener\">Set Up Your Own League</a>' : '') + '</p></div>' : APP.state.err && b ? '<div class=\"banner\"><p><span>Couldn’t reach the league. Showing the scores from ' + U.esc(U.when(b.at)) + '.</span><button type=\"button\" data-act=\"reload\">Try Again</button></p></div>' : '';\n    const short = (s && s.brand.appName) || P.shortName || name;\n    APP.onScreen(APP.fitBrand);\n    return '<header class=\"top\"><div class=\"top-in\"><a class=\"brand\" href=\"#home\" aria-label=\"' + U.esc(name) + ' home\"><img class=\"lg\" alt=\"\" src=\"' + U.esc(LH.brand.dataUrl(logo, color)) + '\">' +\n      '<div class=\"wordmark\" data-full=\"' + U.esc(name) + '\" data-short=\"' + U.esc(short) + '\">' + U.esc(name) + '<span>Fantasy Football</span></div></a>' + desk +\n      (title ? '<div class=\"status\" id=\"status\" aria-live=\"polite\"><b>' + U.esc(title) + '</b><small>' + U.esc(updated) + '</small></div>' : '<div class=\"status\"></div>') +\n      (b && !b.setup ? '<button class=\"refresh' + (APP.state.busy ? ' busy' : '') + '\" type=\"button\" data-act=\"reload\" aria-label=\"Refresh\">' + APP.icon('refresh') + '</button>' : '') + '</div></header>' +\n      banner + '<main id=\"main\">' + inner + '</main>' + bar;\n  };\n  APP.paintStatus = () => { const btn = document.querySelector('.refresh'); if (btn) btn.classList.add('busy'); };\n  // The league's name fits the header: narrower letters, then smaller ones, then the short name\n  APP.fitBrand = () => {\n    const w = document.querySelector('.wordmark'); if (!w || !w.firstChild) return;\n    const full = w.getAttribute('data-full') || '', short = w.getAttribute('data-short') || full;\n    w.firstChild.nodeValue = full; w.style.fontSize = ''; w.style.fontStretch = '';\n    // measured exactly: a name that's part of a pixel too wide already loses its last letters to \"...\"\n    const fits = () => { const r = document.createRange(); r.selectNodeContents(w.firstChild); return r.getBoundingClientRect().width <= w.getBoundingClientRect().width + 0.05; };\n    if (fits()) return;\n    let stretch = 125, size = parseFloat(getComputedStyle(w).fontSize);\n    while (!fits() && stretch > 80) { stretch -= 3; w.style.fontStretch = stretch + '%'; }\n    while (!fits() && size > 14) { size -= 0.5; w.style.fontSize = size + 'px'; }\n    if (!fits() && short !== full) { w.firstChild.nodeValue = short; w.style.fontSize = ''; w.style.fontStretch = ''; }\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fitB); APP._fitB = setTimeout(APP.fitBrand, 120); });\n  // A page's title with its note under it, and a section heading with its note under it (a list of notes is a line each)\n  // A list in plain English, with the Oxford comma: \"a\", \"a and b\", \"a, b, and c\"\n  APP.and = (list) => { const a = (list || []).filter(Boolean).map(String); return a.length < 3 ? a.join(' and ') : a.slice(0, -1).join(', ') + ', and ' + a[a.length - 1]; };\n  const notes = (note) => { const n = [].concat(note || []).filter(Boolean).map(U.esc).join('<br>'); return n ? '<p class=\"lede\">' + n + '</p>' : ''; };\n  APP.title = (h, note) => '<div class=\"ph\"><h1>' + U.esc(h) + '</h1>' + notes(note) + '</div>';\n  // A team's own page starts with its logo beside its name, with a note under the name\n  APP.head = (logo, h, note) => '<div class=\"tw th\">' + logo + '<div><h1>' + U.esc(h) + '</h1>' + notes(note) + '</div></div>';\n  APP.section = (h, note, tag) => '<div class=\"sh\"><' + (tag || 'h2') + (tag === 'h3' ? ' class=\"subhead\"' : '') + '>' + U.esc(h) + '</' + (tag || 'h2') + '>' + notes(note) + '</div>';\n\n  // ---- Clicks: data-go=\"#page\" moves, data-act=\"name\" runs APP.actions[name](element)\n  document.addEventListener('click', (e) => {\n    const go = e.target.closest('[data-go]');\n    if (go) { e.preventDefault(); APP.go(go.getAttribute('data-go')); return; }\n    const act = e.target.closest('[data-act]');\n    if (act && APP.actions[act.getAttribute('data-act')]) { e.preventDefault(); APP.actions[act.getAttribute('data-act')](act, e); }\n  });\n  document.addEventListener('submit', (e) => {\n    const f = e.target.closest('form[data-form]');\n    if (f && APP.forms[f.getAttribute('data-form')]) { e.preventDefault(); APP.forms[f.getAttribute('data-form')](f); }\n  });\n  document.addEventListener('change', (e) => { const c = e.target.closest('[data-change]'); if (c && APP.actions[c.getAttribute('data-change')]) APP.actions[c.getAttribute('data-change')](c, e); });\n  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && APP.closeDialog) APP.closeDialog(); });\n  APP.forms = {};\n  APP.actions.reload = () => APP.refresh();\n\n  // ---- The demo: answers from the made-up league kept in the page (demo-data.js); changes aren't saved\n  APP.demoAnswer = (req) => {\n    const D = window.LH_DEMO || { answers: {} }, A = D.answers || {}, a = req.a, copy = (x) => JSON.parse(JSON.stringify(x));\n    const ok = (x) => Promise.resolve(Object.assign({ ok: true }, copy(x)));\n    if (a === 'boot') return ok(Object.assign({}, A.boot, { at: Date.now() }));\n    if (a === 'login' || a === 'me') return ok({ token: 'demo', me: (A.me || {}).me });\n    if (a === 'dm') return ok({ with: req.with, msgs: (D.dms || {})[req.with] || [] });\n    if (a === 'players') {\n      let list = D.players || [];\n      if (req.pos) list = list.filter(p => p.pos === req.pos);\n      if (req.q) list = list.filter(p => p.n.toLowerCase().indexOf(String(req.q).toLowerCase()) > -1);\n      if (req.show !== 'all') list = list.filter(p => p.status === 'free' || p.status === 'waivers');\n      return ok({ players: list.slice(0, 100) });\n    }\n    if (a === 'logout') return ok({});\n    if (A[a]) return ok(A[a]);\n    return Promise.resolve({ ok: false, error: 'This is a demo, so changes aren’t saved. Set up your own league to try everything for real.' });\n  };\n\n  // ---- Start\n  APP.start = () => {\n    if (APP.demo && !APP.state.token) { APP.state.token = 'demo'; APP.state.me = ((window.LH_DEMO || {}).answers || {}).me ? window.LH_DEMO.answers.me.me : null; }\n    const saved = APP.load('boot');\n    if (saved && saved.ok) { APP.state.boot = saved; APP.state.me = APP.load('me'); }\n    APP.render();\n    APP.refresh(true);\n    if ('serviceWorker' in navigator && (location.protocol === 'https:' || window.LH_TEST_SW) && !APP.selfHosted && !APP.demo) {\n      const sw = navigator.serviceWorker, had = !!sw.controller;\n      // A new version of the app shows up the first time it's opened: when it takes over, the page loads again, once\n      // (not while someone is typing or has a box open: then it shows the next time the app is opened)\n      sw.addEventListener('controllerchange', () => {\n        if (!had || APP._swReloaded) return;\n        const el = document.activeElement, typing = el && /^(INPUT|TEXTAREA)$/.test(el.tagName) && (el.value || '').length;\n        if (typing || document.querySelector('.dlg')) return;\n        APP._swReloaded = true; location.reload();\n      });\n      // ...and an app left open on a phone looks for a new version each time it comes back to the front\n      sw.register('sw.js').then(reg => { document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); }); }).catch(() => {});\n    }\n  };\n  const once = () => { if (APP._started) return; APP._started = true; APP.start(); };\n  document.addEventListener('DOMContentLoaded', once);\n  if (document.readyState !== 'loading') setTimeout(once, 0);\n})();\n\n;\n/*\n * The app, part 2: shared pieces, in the same look as the league site. Icons, dialogs, short messages, team logos,\n * manager names, player lines (\"245 YDS, 2 TD\"), game lines (\"@JAX 17-24 Q3 4:12\"), injury tags, and buttons that show\n * they're working.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP;\n  const esc = U.esc;\n  APP.esc = esc;\n\n  const S = 'fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"';\n  const I = {\n    week: '<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\" ' + S + '/><path d=\"M12 5v14M3 12h4M17 12h4\" ' + S + '/>',\n    team: '<circle cx=\"12\" cy=\"8\" r=\"4\" ' + S + '/><path d=\"M4 21c1-4 4-6 8-6s7 2 8 6\" ' + S + '/>',\n    players: '<circle cx=\"10.5\" cy=\"10.5\" r=\"6.5\" ' + S + '/><path d=\"M15.5 15.5L21 21\" ' + S + '/>',\n    standings: '<path d=\"M8 6h13M8 12h13M8 18h13\" ' + S + '/><path d=\"M3.5 6h.01M3.5 12h.01M3.5 18h.01\" ' + S + '/>',\n    points: '<path d=\"M4 20V10M10 20V4M16 20v-7M22 20H2\" ' + S + '/>',\n    playoffs: '<path d=\"M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5\" ' + S + '/>',\n    money: '<path d=\"M12 2v20\" ' + S + '/><path d=\"M17 6.5c0-1.9-2.2-3-5-3s-5 1.3-5 3.3c0 4.7 10 2.4 10 7.3 0 2-2.2 3.4-5 3.4s-5.2-1.2-5.2-3.2\" ' + S + '/>',\n    league: '<path d=\"M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z\" ' + S + '/><path d=\"M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3\" ' + S + '/>',\n    messages: '<path d=\"M4 5h16v11H8l-4 4z\" ' + S + '/>',\n    more: '<circle cx=\"5\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/><circle cx=\"12\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/><circle cx=\"19\" cy=\"12\" r=\"1.6\" fill=\"currentColor\"/>',\n    draft: '<rect x=\"5\" y=\"4\" width=\"14\" height=\"17\" rx=\"2\" ' + S + '/><path d=\"M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3\" ' + S + '/>',\n    refresh: '<path d=\"M20 12a8 8 0 1 1-2.34-5.66\" ' + S + '/><path d=\"M20 4v5h-5\" ' + S + '/>',\n    close: '<path d=\"M6 6l12 12M18 6L6 18\" ' + S + '/>',\n    back: '<path d=\"M15 6l-6 6 6 6\" ' + S + '/>',\n    chev: '<path d=\"M9 6l6 6-6 6\" ' + S + ' stroke-width=\"2.2\"/>',\n    lock: '<rect x=\"5\" y=\"11\" width=\"14\" height=\"10\" rx=\"2\" fill=\"currentColor\"/><path d=\"M8 11V8a4 4 0 0 1 8 0v3\" ' + S + '/>',\n    up: '<path d=\"M6 15l6-6 6 6\" ' + S + ' stroke-width=\"2.4\"/>',\n    down: '<path d=\"M6 9l6 6 6-6\" ' + S + ' stroke-width=\"2.4\"/>',\n    send: '<path d=\"M4 12l16-8-6 16-3-7z\" ' + S + '/>'\n  };\n  APP.icon = (n, cls) => '<svg viewBox=\"0 0 24 24\" aria-hidden=\"true\"' + (cls ? ' class=\"' + cls + '\"' : '') + '>' + (I[n] || '') + '</svg>';\n  APP.back = (href, label) => '<a class=\"back\" href=\"' + href + '\">' + APP.icon('back') + esc(label) + '</a>';\n\n  // ---- Numbers, like the league site: \"103.7\", \"1,181.3\", \"$250\"\n  APP.pts = (x) => (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });\n  APP.money = (x, signed) => {\n    const n = Math.round((Number(x) || 0) * 100) / 100, a = Math.abs(n);\n    const s = '$' + a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });\n    if (signed) return (n < 0 ? '−' : n > 0 ? '+' : '') + s;\n    return (n < 0 ? '−' : '') + s;\n  };\n  APP.plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);\n  APP.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };\n  APP.ago = (ms) => {\n    if (!ms) return '';\n    const s = Math.max(0, (Date.now() - ms) / 1000);\n    if (s < 60) return 'just now';\n    if (s < 3600) return Math.floor(s / 60) + ' min ago';\n    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';\n    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });\n  };\n\n  // ---- Messages and dialogs\n  APP.toast = (msg) => {\n    document.querySelectorAll('.toast').forEach(t => t.remove());\n    const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;\n    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);\n  };\n  APP.dialog = (title, body, opts) => {\n    APP.closeDialog();\n    const d = document.createElement('div'); d.id = 'dlg';\n    d.innerHTML = '<div class=\"dlg-bg\" data-act=\"closeDialog\"></div><div class=\"dlg\" role=\"dialog\" aria-modal=\"true\" aria-label=\"' + esc(title) + '\" tabindex=\"-1\">' +\n      '<button class=\"pc-x\" type=\"button\" data-act=\"closeDialog\" aria-label=\"Close\">' + APP.icon('close') + '</button><h2>' + esc(title) + '</h2>' + body + '</div>';\n    document.body.appendChild(d); document.body.style.overflow = 'hidden';\n    const f = d.querySelector('input:not([type=hidden]),select,textarea');\n    if (f && !(opts && opts.noFocus)) setTimeout(() => f.focus(), 30); else d.querySelector('.dlg').focus({ preventScroll: true });\n    return d.querySelector('.dlg');\n  };\n  APP.closeDialog = () => { const d = document.getElementById('dlg'); if (d) d.remove(); document.body.style.overflow = ''; };\n  APP.actions.closeDialog = () => APP.closeDialog();\n  // \"Are you sure?\" in plain words; resolves true or false\n  APP.confirm = (title, text, yes, danger) => new Promise(resolve => {\n    APP.dialog(title, '<p>' + text + '</p><div class=\"btns\"><button class=\"btn ' + (danger ? 'danger' : 'gold') + '\" id=\"dlgYes\">' + esc(yes || 'Yes') + '</button><button class=\"btn\" id=\"dlgNo\">Cancel</button></div>', { noFocus: true });\n    document.getElementById('dlgYes').onclick = () => { APP.closeDialog(); resolve(true); };\n    document.getElementById('dlgNo').onclick = () => { APP.closeDialog(); resolve(false); };\n  });\n  // Runs a request with the button showing it's working; shows the result (or the plain error) and refreshes\n  APP.run = (btn, a, body, ok) => {\n    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class=\"spin\"></span>'; }\n    return APP.api(a, body).then(r => { if (ok !== false) APP.toast(typeof ok === 'string' ? ok : (r.message || 'Done.')); return APP.refresh(true).then(() => r); })\n      .catch(e => { APP.toast(e.message); throw e; })\n      .finally(() => { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } });\n  };\n  APP.formData = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = v; }); return o; };\n\n  // ---- Teams, managers and logos\n  // A team's logo; without one (or if its picture doesn't load) its initials fill the same space, so names line up\n  APP.logo = (team, cls) => {\n    const b = APP.state.boot, s = b.settings, B = LH.brand, t = typeof team === 'string' ? APP.team(team) : (team || {});\n    const c = 'tl' + (cls ? ' ' + cls : ''), lg = t.logo;\n    const initials = '<span class=\"' + c + ' tlx\" aria-hidden=\"true\">' + esc(B.initials(t.name)) + '</span>';\n    if (!lg) return cls === 'xs' ? '' : initials;\n    let src = '';\n    if (lg.type === 'stored') src = (APP.state.logos || {})[t.id] || '';\n    else src = B.dataUrl(lg, s.brand.color);\n    if (!src) return cls === 'xs' ? '' : initials;\n    const fb = cls === 'xs' ? 'this.remove()' : 'var s=document.createElement(\\'span\\');s.className=\\'' + c + ' tlx\\';s.setAttribute(\\'aria-hidden\\',\\'true\\');s.textContent=this.getAttribute(\\'data-i\\');this.replaceWith(s)';\n    return '<img class=\"' + c + '\" src=\"' + esc(src) + '\" alt=\"\" loading=\"lazy\" data-i=\"' + esc(B.initials(t.name)) + '\" onerror=\"' + fb + '\">';\n  };\n  APP.mname = (n) => esc(n || '');\n  APP.mgr = (team) => { const t = APP.team(team); return t.manager ? '<div class=\"mg\">' + esc(t.manager) + '</div>' : ''; };\n  APP.manager = APP.mgr;\n  APP.teamCell = (team, cls) => '<div class=\"tw\">' + APP.logo(team, cls || 'sm') + '<div><div class=\"tn\">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div>';\n\n  // ---- Players\n  APP.player = (id) => (APP.state.boot.players || {})[id] || (APP.state.extraPlayers && APP.state.extraPlayers[id]) || { n: 'Player ' + id, pos: '', tm: '' };\n  APP.pos = (pos) => LH.settings.posLabel(APP.settings(), pos);\n  APP.slot = (key) => LH.settings.slotLabel(APP.settings(), key);\n  APP.isDef = (p) => p && (p.pos === 'DST' || p.pos === 'DEF' || /D\\/ST$/.test(String(p.n || '')));\n  const INJ = { O: 'Out', D: 'Doubtful', Q: 'Questionable', IR: 'Injured Reserve', SSPD: 'Suspended', DTD: 'Day to Day' };\n  APP.injTag = (inj) => inj ? '<span class=\"inj' + (inj === 'Q' || inj === 'DTD' ? ' q' : '') + '\" title=\"' + esc(INJ[inj] || inj) + '\">' + esc(inj) + '</span>' : '';\n  APP.injName = (inj) => INJ[inj] || inj;\n  APP.short = (n, pos) => { n = String(n || ''); if (pos === 'DST') return n.replace(/\\s*D\\/ST$/, ''); const p = n.split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : n; };\n  // The player's NFL game this week, like the league site: { o: '@JAX', t: 'Sun 1:00 PM', s: 'pre'|'in'|'post', d: 'Q3 4:12', sc: [17, 24] }, 'BYE', or null\n  APP.nflGame = (tm) => {\n    const b = APP.state.boot, games = (b.nfl || {}).games || {};\n    if (!tm || tm === 'FA') return null;\n    const g = games[tm];\n    if (!g) return 'BYE';\n    return { o: (g.home ? 'vs ' : '@') + g.opp, t: U.when(g.at), s: g.s, d: g.s === 'post' && !g.d ? 'Final' : g.d, sc: g.sc };\n  };\n  const units = (list, sep) => list.filter(Boolean).map(u => '<span class=\"nw\">' + esc(u) + '</span>').join(sep);\n  // \"@JAX Sun 1:00 PM\" before the game, \"@JAX 17-24 Q3 4:12\" during it, \"@JAX 17-24 Final\" after it\n  APP.gameLine = (g) => {\n    if (typeof g === 'string' && g !== 'BYE') g = APP.nflGame(g);\n    if (!g || g === 'BYE') return g ? 'Bye' : '';\n    if (g.s === 'pre') return units([g.o, g.t], ' ');\n    const score = g.sc && (g.s === 'in' || /^Final/.test(g.d || '')) ? g.sc[0] + '-' + g.sc[1] : '';\n    return units([g.o, score, g.d], ' ');\n  };\n  // The stat line once a player has played: QB \"245 YDS, 2 TD, 1 INT\"; RB/WR/TE \"82 YDS, 1 TD\"; K \"3/3 FG, 2/2 XP\"; DEF \"245 YA, 2 SACK, 1 INT\"\n  APP.statLine = (pos, x) => {\n    if (!x) return '';\n    const v = (id) => Number(x[id]) || 0;\n    const yds = (n, unit) => { n = Math.round(n * 10) / 10; return (n < 0 ? '−' + Math.abs(n) : n) + ' ' + (unit || 'YDS'); };\n    const out = [];\n    if (pos === 'DST') { if (x[127] != null) out.push(yds(v(127), 'YA')); if (v(99)) out.push(v(99) + ' SACK'); if (v(95)) out.push(v(95) + ' INT'); if (v(96)) out.push(v(96) + ' FR'); if (x[120] != null && v(120) === 0) out.push('0 PA'); }\n    else if (pos === 'K') { if (v(84)) out.push(v(83) + '/' + v(84) + ' FG'); if (v(87)) out.push(v(86) + '/' + v(87) + ' XP'); }\n    else if (pos === 'QB') { out.push(yds(v(3))); if (v(4)) out.push(v(4) + ' TD'); if (v(20)) out.push(v(20) + ' INT'); if (v(25)) out.push(v(25) + ' RUSH TD'); }\n    else { out.push(yds(v(24) + v(42))); if (v(25) + v(43)) out.push((v(25) + v(43)) + ' TD'); }\n    return units(out, ', ');\n  };\n  // Under a player's points: his projection before the game, the live projection during it, \"Final\" after it\n  APP.projLine = (p) => p.started ? (Number(p.r) > 0 ? 'Projected ' + APP.pts(LH.live.player(p)) : 'Final') : 'Projected ' + APP.pts(p.p || 0);\n})();\n\n;\n/*\n * The app, part 3: This Week (Top Scores and every matchup, in the league site's own look), a matchup with both\n * lineups side by side and the win probability, the player card, and another team's roster.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, V = LH.live, esc = U.esc;\n  const NFL = { ARI: 'Arizona Cardinals', ATL: 'Atlanta Falcons', BAL: 'Baltimore Ravens', BUF: 'Buffalo Bills', CAR: 'Carolina Panthers', CHI: 'Chicago Bears',\n    CIN: 'Cincinnati Bengals', CLE: 'Cleveland Browns', DAL: 'Dallas Cowboys', DEN: 'Denver Broncos', DET: 'Detroit Lions', GB: 'Green Bay Packers', HOU: 'Houston Texans',\n    IND: 'Indianapolis Colts', JAX: 'Jacksonville Jaguars', KC: 'Kansas City Chiefs', LAC: 'Los Angeles Chargers', LAR: 'Los Angeles Rams', LV: 'Las Vegas Raiders',\n    MIA: 'Miami Dolphins', MIN: 'Minnesota Vikings', NE: 'New England Patriots', NO: 'New Orleans Saints', NYG: 'New York Giants', NYJ: 'New York Jets',\n    PHI: 'Philadelphia Eagles', PIT: 'Pittsburgh Steelers', SEA: 'Seattle Seahawks', SF: 'San Francisco 49ers', TB: 'Tampa Bay Buccaneers', TEN: 'Tennessee Titans',\n    WSH: 'Washington Commanders', FA: 'Free Agent' };\n  APP.NFL = NFL;\n  // Matchup colors, the same six as the league site: your own matchup is first and black (yellow in dark mode),\n  // then the rest in schedule order\n  const COLORS = ['var(--mc-black)', '#cc0000', '#3d85c6', '#6aa84f', '#8e7cc3', '#e69138'];\n  const ordered = () => {\n    const my = APP.myTeam(), games = (APP.state.boot.games || []).slice();\n    return games.sort((x, y) => ((y.a === my || y.b === my) - (x.a === my || x.b === my)));\n  };\n  const KIND = { final: 'Championship', third: 'Third Place', bracket: 'Playoffs', consolation: 'Consolation' };\n  const NBSP = ' ';\n\n  const score = (id) => (APP.state.boot.scores || {})[id] || { actual: 0, proj: 0, starters: [], bench: [] };\n  // A team is final once every starter's game is over (or the week has been closed)\n  const isDone = (sc) => !!sc.final || !!sc.done;\n  APP.scoreOf = score;\n  APP.winProb = (a, b) => V.winProb({ actual: a.actual, proj: a.proj, final: isDone(a), starters: (a.starters || []).filter(p => p.id) }, { actual: b.actual, proj: b.proj, final: isDone(b), starters: (b.starters || []).filter(p => p.id) });\n  const record = (id) => { const r = (APP.state.boot.standings || []).filter(x => x.id === id)[0]; return r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') : ''; };\n  const results = (A, B) => {\n    if (isDone(A) && isDone(B)) { const ra = A.actual > B.actual ? 'win' : A.actual < B.actual ? 'lose' : 'tie'; return [ra, ra === 'win' ? 'lose' : ra === 'lose' ? 'win' : 'tie', true]; }\n    return [A.proj > B.proj ? 'fav' : '', B.proj > A.proj ? 'fav' : '', false];\n  };\n  const noteFor = (sc, r) => r === 'win' ? 'Win' : r === 'lose' ? 'Loss' : r === 'tie' ? 'Tie' : isDone(sc) ? 'Final' : 'Projected ' + APP.pts(sc.proj);\n  const gameLabel = (g) => g.kind && g.kind !== 'regular' ? (g.kind === 'bracket' && g.round ? g.round : KIND[g.kind] || g.round || '') : '';\n  const colorOf = (g) => COLORS[Math.max(0, ordered().indexOf(g)) % COLORS.length];\n\n  // ---- This Week\n  // One team's line in a matchup: its logo, its name over the manager, and its score over Projected (or the result)\n  const sideRow = (id, sc, res) => {\n    const t = APP.team(id);\n    return '<div class=\"side ' + res + '\">' + APP.logo(id) + '<div class=\"who\"><div class=\"tn\">' + esc(t.name) + '</div><div class=\"mg\">' + (esc(t.manager) || NBSP) + '</div></div>' +\n      '<div class=\"pts\"><div class=\"score\">' + APP.pts(sc.actual) + '</div><div class=\"note\">' + esc(noteFor(sc, res)) + '</div></div></div>';\n  };\n  const matchCard = (g) => {\n    const A = score(g.a), B = score(g.b), r = results(A, B), k = gameLabel(g);\n    return '<a class=\"card match\" href=\"#m/' + esc(g.a) + '/' + esc(g.b) + '\" style=\"--mc:' + colorOf(g) + '\" aria-label=\"Matchup details for ' + esc(APP.team(g.a).name + ' vs ' + APP.team(g.b).name) + '\">' +\n      (k ? '<div class=\"mk\">' + esc(k) + '</div>' : '') + sideRow(g.a, A, r[0]) + '<div class=\"vs\"></div>' + sideRow(g.b, B, r[1]) + '</a>';\n  };\n  // When a list's longest name doesn't fit, every name in that list gets narrower letters (then smaller ones)\n  // together, so rows keep one size and one look. (Measured exactly: part of a pixel over still shows \"...\")\n  const over = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05; };\n  APP.fitGroup = (els, minStretch, minScale, lastStretch) => {\n    els = els.filter(el => el.clientWidth > 0);\n    els.forEach(el => { el.style.fontSize = el.style.fontStretch = ''; });\n    if (!els.some(over)) return;\n    let stretch = 100, size = parseFloat(getComputedStyle(els[0]).fontSize);\n    const floor = size * minScale, set = () => els.forEach(el => { el.style.fontStretch = stretch + '%'; el.style.fontSize = size + 'px'; });\n    while (els.some(over) && stretch > minStretch) { stretch -= 3; set(); }\n    while (els.some(over) && size > floor) { size -= 0.5; set(); }\n    // a small phone and a very long name: narrower still, before anything is cut off\n    while (els.some(over) && stretch > (lastStretch || minStretch)) { stretch -= 2; set(); }\n  };\n  // Each list on the page is fitted on its own: [the list, the lines in it]\n  const FIT = [['.matches', '.side .tn'], ['.matches', '.side .mg'], ['.mh', '.mh-side .tn'], ['.mh', '.mh-side .mg'], ['.mh', '.mh-side .note'], ['.tbl', '.tn'], ['.tbl', '.mg'],\n    ['.race-list', '.who .tn'], ['.klist', '.who .tn'], ['.klist', '.who .mg'], ['.people', '.tw .tn'], ['.people', '.tw .mg'], ['.status-list', '.tn'], ['.weeks', '.wk .v'], ['.bracket', '.bteam .nm'], ['.seasons', '.season-cols li .t'],\n    ['.list:not(.says)', '.item .tn'], ['.list:not(.says)', '.item .t2'], ['.cmg-list', '.tn']];\n  // Selectors on one line: when they don't fit, their buttons get less padding, then narrower letters, then smaller\n  // ones (all of them together); only if that isn't enough do they go onto a second line\n  const fitSegs = (root) => root.querySelectorAll('.segs').forEach(row => {\n    const btns = [].slice.call(row.querySelectorAll('button')), fits = () => row.scrollWidth <= row.clientWidth + 1;\n    const clear = () => btns.forEach(b => { b.style.padding = b.style.fontStretch = b.style.fontSize = ''; });\n    row.classList.remove('wrap'); clear();\n    if (fits()) return;\n    let pad = 14, stretch = 100, size = 14;\n    const set = () => btns.forEach(b => { b.style.padding = '7px ' + pad + 'px'; b.style.fontStretch = stretch + '%'; b.style.fontSize = size + 'px'; });\n    while (!fits() && pad > 7) { pad -= 1; set(); }\n    while (!fits() && stretch > 76) { stretch -= 3; set(); }\n    while (!fits() && pad > 5) { pad -= 1; set(); }\n    while (!fits() && size > 13) { size -= 0.5; set(); }\n    while (!fits() && stretch > 64) { stretch -= 2; set(); }\n    if (!fits()) { clear(); row.classList.add('wrap'); }\n  });\n  // after every page draw\n  APP.fitAll = () => {\n    const root = document.getElementById('main'); if (!root) return;\n    FIT.forEach(f => root.querySelectorAll(f[0]).forEach(box => APP.fitGroup([].slice.call(box.querySelectorAll(f[1])), 80, 0.86, 64)));\n    fitSegs(root);\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fitC); APP._fitC = setTimeout(APP.fitAll, 150); });\n  // the league's font arrives after the first draw: fit again with it\n  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { APP.fitAll(); if (APP.fitBrand) APP.fitBrand(); });\n  // Top Scores: every team in a strip that slides on its own, by projection (by score once every team is final)\n  const topScores = (ids) => {\n    const all = ids.every(id => isDone(score(id)));\n    const order = ids.slice().sort((x, y) => all ? score(y).actual - score(x).actual : score(y).proj - score(x).proj);\n    const copy = (hidden) => order.map((id, i) => '<a class=\"tk\" draggable=\"false\" href=\"#m/' + esc(id) + '\"' + (hidden ? ' tabindex=\"-1\" aria-hidden=\"true\"' : '') + '>' +\n      '<span class=\"tk-r\">' + (i + 1) + '.</span><span class=\"tk-n\">' + APP.logo(id, 'xs') + esc(APP.team(id).name) + '</span><span class=\"tk-s\"><b>' + APP.pts(score(id).actual) + '</b>' +\n      (isDone(score(id)) ? '' : ' (Projected: ' + APP.pts(score(id).proj) + ')') + '</span></a>').join('');\n    APP.onScreen(APP.tickerStart);\n    return APP.section('Top Scores', all ? 'Sorted by score' : 'Sorted by projection') + '<div class=\"card ticker\" id=\"ticker\"><div class=\"tk-track\">' + copy(false) + copy(true) + '</div></div>';\n  };\n  const offseason = () => {\n    const b = APP.state.boot, br = b.bracket, h = (b.history || [])[0], d = b.draft || {};\n    const parts = [];\n    if (br && br.champion) parts.push('<div class=\"card empty\"><p><b>' + esc(b.league.season) + ' Champion: ' + esc(APP.team(br.champion).name) + '</b></p>' + (APP.team(br.champion).manager ? '<p class=\"sub\">' + esc(APP.team(br.champion).manager) + '</p>' : '') + '</div>');\n    else if (h && (h.champion || [])[0]) parts.push('<div class=\"card empty\"><p><b>' + esc(h.season) + ' Champion: ' + esc(h.champion[0].manager || h.champion[0].team) + '</b></p>' + (h.champion[0].manager ? '<p class=\"sub\">' + esc(h.champion[0].team) + '</p>' : '') + '</div>');\n    if (d.when) parts.push('<div class=\"card empty\"><p><b>Draft: ' + esc(U.when(d.when, { date: true })) + '</b></p><p class=\"sub\"><a class=\"link\" href=\"#draft\">Go to the Draft</a></p></div>');\n    if (!parts.length) parts.push('<div class=\"card empty\"><p><b>No games this week.</b></p><p class=\"sub\">Scores and matchups show up here when the season starts.</p></div>');\n    return '<div class=\"matches\">' + parts.join('') + '</div>';\n  };\n  APP.views.home = () => {\n    const b = APP.state.boot, wk = b.week, s = APP.settings();\n    if (!wk.shown) return APP.title(wk.current === null && Object.keys(b.results || {}).length ? 'Season Over' : 'Offseason', b.league.season + ' Season') + offseason();\n    const held = wk.current && wk.shown !== wk.current;\n    let html = APP.title('Week ' + wk.shown, wk.playoff ? 'Playoffs' : 'Regular Season');\n    if (held && s.display.holdLastWeek) html += '<div class=\"notice\">Final scores. Week ' + wk.current + ' shows here ' + U.DOW[s.display.holdDay] + ' at ' + ((s.display.holdHour % 12) || 12) + ' ' + (s.display.holdHour < 12 ? 'AM' : 'PM') + '.</div>';\n    if (wk.bestBall) html += '<div class=\"notice\">Your bench counts this week. At the end of the week, your best possible lineup is used.</div>';\n    const games = ordered();\n    const ids = U.uniq([].concat(...games.map(g => [g.a, g.b])));\n    if (ids.some(id => score(id).actual > 0 || score(id).proj > 0)) html += topScores(ids);\n    if (games.length) html += APP.section('Matchups', 'Click matchup for further details') + '<div class=\"matches\">' + games.map(matchCard).join('') + '</div>';\n    else html += '<div class=\"card empty\"><p><b>No matchups this week.</b></p></div>';\n    return html;\n  };\n\n  // ---- Ticker motion: slides on its own and pauses while touched (phones) or while the mouse is over it (computers),\n  // then resumes a few seconds later. Phones swipe it; computers scroll it sideways. With reduced motion it only moves by hand.\n  const SPEED = 30, RESUME = 3000;\n  const tk = { el: null, track: null, w: 0, pos: 0, vel: 0, last: 0, raf: 0, drag: null, hover: false, focus: false, resumeAt: 0, noClick: false };\n  const reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);\n  APP.tickerStart = () => {\n    const el = document.getElementById('ticker');\n    if (!el) { tk.el = null; return; }\n    if (el !== tk.el) { tk.el = el; tk.track = el.firstChild; bind(el); }\n    tk.drag = null; tk.hover = false; tk.focus = false; tk.vel = 0;\n    const items = tk.track.children, half = items.length / 2;\n    tk.w = half ? items[half].offsetLeft - items[0].offsetLeft : 0;\n    el.scrollLeft = 0; paint();\n    if (!tk.raf) { tk.last = 0; tk.raf = requestAnimationFrame(frame); }\n  };\n  const paint = () => { if (!tk.w || !tk.track) return; const x = ((tk.pos % tk.w) + tk.w) % tk.w; tk.track.style.transform = 'translate3d(' + (-x).toFixed(2) + 'px,0,0)'; };\n  const frame = (t) => {\n    tk.raf = 0;\n    if (!tk.el || !tk.el.isConnected) return;\n    const dt = tk.last ? Math.min(0.05, (t - tk.last) / 1000) : 0;\n    tk.last = t;\n    if (!tk.drag) {\n      if (Math.abs(tk.vel) > 20) { tk.pos += tk.vel * dt; tk.vel *= Math.pow(0.04, dt); }\n      else if (!reduced && !APP.prefs().still && !tk.hover && !tk.focus && Date.now() >= tk.resumeAt) tk.pos += SPEED * dt;\n    }\n    paint();\n    tk.raf = requestAnimationFrame(frame);\n  };\n  const bind = (el) => {\n    const hold = () => { tk.resumeAt = Date.now() + RESUME; };\n    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; tk.drag = { id: e.pointerId, x: e.clientX, pos: tk.pos, lastX: e.clientX, lastT: e.timeStamp, moved: 0 }; tk.vel = 0; tk.noClick = false; });\n    el.addEventListener('pointermove', (e) => {\n      const g = tk.drag; if (!g || e.pointerId !== g.id) return;\n      const dx = e.clientX - g.x;\n      if (!g.captured && Math.abs(dx) > 5) { g.captured = true; try { el.setPointerCapture(e.pointerId); } catch (err) {} }\n      if (!g.captured) return;\n      g.moved = Math.max(g.moved, Math.abs(dx));\n      const dtm = e.timeStamp - g.lastT;\n      if (dtm > 0) tk.vel = 0.8 * (-(e.clientX - g.lastX) / dtm * 1000) + 0.2 * tk.vel;\n      g.lastX = e.clientX; g.lastT = e.timeStamp; tk.pos = g.pos - dx; paint();\n    });\n    const end = (e) => { const g = tk.drag; if (!g || e.pointerId !== g.id) return; tk.drag = null; tk.noClick = g.moved > 5; if (e.type === 'pointercancel' || e.timeStamp - g.lastT > 90) tk.vel = 0; hold(); };\n    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);\n    el.addEventListener('click', (e) => { if (tk.noClick) { e.preventDefault(); e.stopPropagation(); tk.noClick = false; } }, true);\n    el.addEventListener('wheel', (e) => {\n      let dx = e.deltaX, dy = e.deltaY;\n      if (e.shiftKey && !dx) { dx = dy; dy = 0; }\n      if (Math.abs(dx) <= Math.abs(dy)) return;\n      e.preventDefault(); tk.vel = 0; tk.pos += dx * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientWidth : 1); paint(); hold();\n    }, { passive: false });\n    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') tk.hover = true; });\n    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { tk.hover = false; hold(); } });\n    el.addEventListener('focusin', (e) => { let kb = false; try { kb = e.target.matches(':focus-visible'); } catch (err) {} const a = kb && e.target.closest('.tk'); if (a) { tk.focus = true; el.scrollLeft = 0; tk.pos = a.offsetLeft - 12; paint(); } });\n    el.addEventListener('focusout', () => { if (tk.focus) { tk.focus = false; hold(); } });\n  };\n\n  // ---- A matchup: both lineups side by side, spot by spot\n  APP.PCARDS = [];\n  const gameOf = (p) => APP.nflGame(p.tm);\n  const doneOf = (p, g) => g && g !== 'BYE' ? g.s === 'post' : !!p.started && Number(p.r) === 0;\n  // Under the points: the projection before kickoff and after the game, the live projection during it\n  const projOf = (p, g) => (g && g !== 'BYE' ? g.s === 'in' : p.started && Number(p.r) > 0) ? V.player(p) : U.num(p.p);\n  const cells = (p, sideCls, team) => {\n    if (!p || !p.id) return { who: '<div class=\"pl none ' + sideCls + '\"><div class=\"pn\">Empty</div><div class=\"pg\">' + NBSP + '</div><div class=\"ps\">' + NBSP + '</div></div>',\n      pts: '<div class=\"pp ' + sideCls + '\"><b class=\"dash\">–</b><small>' + NBSP + '</small></div>' };\n    const g = gameOf(p), line = APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '';\n    const meta = [APP.pos(p.pos), p.tm].filter(Boolean).join(', ');\n    const cls = sideCls + (doneOf(p, g) ? ' done' : '');\n    const i = APP.PCARDS.push({ id: p.id, p, team }) - 1;\n    return {\n      who: '<div class=\"pl ' + cls + '\" data-pc=\"' + i + '\" role=\"button\" tabindex=\"0\" aria-label=\"' + esc(p.n) + ': player details\"><div class=\"pn\">' + esc(APP.short(p.n, p.pos)) + (p.inj ? '<span class=\"inj\">' + esc(p.inj) + '</span>' : '') + '</div>' +\n        '<div class=\"pg' + (g && g.s === 'in' ? ' on' : '') + '\">' + ((esc(meta) + (line ? (meta ? ' ' : '') + line : '')) || NBSP) + '</div><div class=\"ps\">' + (stats || '–') + '</div></div>',\n      pts: '<div class=\"pp ' + cls + '\" data-pc=\"' + i + '\">' + (p.started ? '<b>' + APP.pts(p.a) + '</b>' : '<b class=\"dash\">–</b>') + '<small>' + APP.pts(projOf(p, g)) + '</small></div>'\n    };\n  };\n  const rows = (listA, listB, ta, tb) => {\n    let out = '';\n    for (let i = 0; i < Math.max(listA.length, listB.length); i++) {\n      const a = listA[i], b = listB[i], L = cells(a, 'L', ta), R = cells(b, 'R', tb);\n      const sk = (a && a.slot) || (b && b.slot) || 'BN';\n      out += '<div class=\"lr\">' + L.who + L.pts + '<div class=\"sl\">' + esc(sk === 'BN' ? 'BE' : APP.slot(sk)) + '</div>' + R.pts + R.who + '</div>';\n    }\n    return out;\n  };\n  // Shrinks any line that doesn't fit its column, then narrows its letters, so every player keeps exactly four lines\n  APP.fitLines = () => {\n    document.querySelectorAll('.lr .pl > div').forEach(el => {\n      el.style.fontSize = el.style.fontStretch = '';\n      if (!el.clientWidth || !over(el)) return;\n      let size = parseFloat(getComputedStyle(el).fontSize), stretch = 100;\n      const floor = size * 0.8;\n      while (over(el) && size > floor) { size -= 0.5; el.style.fontSize = size + 'px'; }\n      while (over(el) && stretch > 80) { stretch -= 5; el.style.fontStretch = stretch + '%'; }\n    });\n  };\n  window.addEventListener('resize', () => { clearTimeout(APP._fit); APP._fit = setTimeout(APP.fitLines, 150); });\n  APP.views.m = (aId, bId) => {\n    const b = APP.state.boot, games = b.games || [];\n    let g = games.filter(x => (x.a === aId && (!bId || x.b === bId)) || (x.b === aId && (!bId || x.a === bId)))[0];\n    if (!g) { if (!bId) return APP.views.teamview(aId); g = { a: aId, b: bId, kind: 'regular' }; }\n    const A = score(g.a), B = score(g.b), r = results(A, B), wk = b.week.shown;\n    APP.state.title = APP.team(g.a).name + ' vs ' + APP.team(g.b).name;\n    APP.PCARDS = [];\n    const head = (id, sc, res, cls) => '<div class=\"mh-side ' + cls + ' ' + res + '\"><div class=\"mh-top\">' + APP.logo(id) + '<div class=\"mh-score\">' + APP.pts(sc.actual) + '</div></div>' +\n      '<div class=\"tn\">' + esc(APP.team(id).name) + '</div><div class=\"mg\">' + (esc([APP.team(id).manager, record(id)].filter(Boolean).join(' ')) || NBSP) + '</div><div class=\"note\">' + esc(noteFor(sc, res)) + '</div></div>';\n    let html = APP.back('#home', 'This Week') + '<div class=\"card mh\" style=\"--mc:' + colorOf(g) + '\">' + (gameLabel(g) ? '<div class=\"mh-k\">' + esc(gameLabel(g)) + ' (Week ' + wk + ')</div>' : '') + '<div class=\"mh-grid\">' + head(g.a, A, r[0], 'L') + head(g.b, B, r[1], 'R') + '</div>';\n    if (APP.settings().display.winProb && (A.starters.length || B.starters.length)) {\n      const pa = V.shownPct(APP.winProb(A, B), r[2]), fa = pa > 50 ? ' class=\"fav\"' : '', fb = pa < 50 ? ' class=\"fav\"' : '';\n      html += '<div class=\"wp\"><b' + fa + '>' + pa + '%</b><div class=\"wpbar\" role=\"img\" aria-label=\"Win probability ' + pa + ' to ' + (100 - pa) + ' percent\"><i' + fa + ' style=\"width:' + pa + '%\"></i><i' + fb + ' style=\"width:' + (100 - pa) + '%\"></i></div><b' + fb + '>' + (100 - pa) + '%</b></div>' +\n        '<div class=\"wpl\">Win Probability</div>';\n    }\n    html += '</div>';\n    if (A.bestBall) html += '<div class=\"notice\" style=\"margin-top:12px\">Your bench counts this week. Players move between starter and bench by their projection, and at the end the best possible lineup counts.</div>';\n    const ta = APP.team(g.a).name, tb = APP.team(g.b).name;\n    if (!A.starters.length && !B.starters.length) html += '<div class=\"card empty\" style=\"margin-top:12px\"><p class=\"sub\">Player scores show up here after the next score update.</p></div>';\n    else html += '<div class=\"card lineup\">' + rows(A.starters, B.starters, ta, tb) + (A.bench.length || B.bench.length ? '<div class=\"lsec\">Bench' + (A.benchPts || B.benchPts ? ': ' + APP.pts(A.benchPts) + ' to ' + APP.pts(B.benchPts) : '') + '</div>' + rows(A.bench, B.bench, ta, tb) : '') + '</div>';\n    APP.onScreen(APP.fitLines);\n    APP.onScreen(APP.refreshCard);\n    return html;\n  };\n\n  // ---- Player card (click a player anywhere)\n  const photoUrl = (p) => {\n    const img = APP.isDef(p) ? (p.tm ? 'teamlogos/nfl/500/' + String(p.tm).toLowerCase() + '.png&w=152&h=152' : '') : Number(p.id) > 0 ? 'headshots/nfl/players/full/' + Number(p.id) + '.png&w=208&h=152' : '';\n    return img ? 'https://a.espncdn.com/combiner/i?img=/i/' + img : '';\n  };\n  const plain = (n) => { n = Math.round(U.num(n) * 100) / 100; return (n < 0 ? '−' : '') + Math.abs(n).toLocaleString('en-US', { maximumFractionDigits: 2 }); };\n  APP.findPlayer = (id) => {\n    const b = APP.state.boot;\n    for (const t of Object.keys(b.scores || {})) {\n      const sc = b.scores[t], hit = sc.starters.concat(sc.bench).filter(p => p && Number(p.id) === Number(id))[0];\n      if (hit) return Object.assign({ team: t, bench: sc.bench.indexOf(hit) > -1 }, hit);\n    }\n    const p = APP.player(id), owner = Object.keys(b.rosters || {}).filter(t => b.rosters[t].some(e => Number(e.id) === Number(id)))[0];\n    return Object.assign({ id: Number(id), team: owner || '' }, p);\n  };\n  const cardHtml = (p) => {\n    const b = APP.state.boot, s = APP.settings(), g = gameOf(p), def = APP.isDef(p), wk = b.week.shown || b.week.current || '';\n    const meta = [p.j ? '#' + p.j : '', APP.pos(p.pos), NFL[p.tm] || p.tm].filter(Boolean).join(', ');\n    const team = p.team ? APP.team(p.team).name + (p.bench ? ', Bench' : '') : (b.waivers || {})[p.id] ? 'On waivers until ' + U.when(b.waivers[p.id]) : 'Free agent';\n    const tiles = [['Week ' + wk, p.started ? APP.pts(p.a) : '–'], ['Projected', APP.pts(projOf(p, g))]];\n    const bye = ((b.nfl || {}).byes || {})[p.tm]; if (bye) tiles.push(['Bye Week', esc(bye)]);\n    const game = g === 'BYE' ? 'Bye Week' : APP.gameLine(g), stats = p.started ? APP.statLine(p.pos, p.sa) : '', photo = photoUrl(p);\n    const list = LH.scoring.breakdown(p.sa, s.scoring.items) || [];\n    const trs = list.map(r => '<tr><td>' + esc(LH.scoring.label(r[0])) + '</td><td class=\"num\">' + (r[1] ? plain(r[2] / r[1]) : '–') + '</td><td class=\"num\">' + plain(r[1]) + '</td>' +\n      '<td class=\"num' + (r[2] < 0 ? ' neg' : '') + '\">' + (r[2] < 0 ? '−' + APP.pts(-r[2]) : APP.pts(r[2])) + '</td></tr>').join('');\n    const details = trs ? '<table class=\"pc-tbl\"><thead><tr><th>Scoring Category</th><th class=\"num\">Points Per</th><th class=\"num\">#</th><th class=\"num\">Score</th></tr></thead><tbody>' + trs +\n      '</tbody><tfoot><tr><td>Total</td><td></td><td></td><td class=\"num\">' + APP.pts(p.a) + '</td></tr></tfoot></table>' : '<p class=\"sub\">' + (p.started ? 'No scoring plays yet' : g === 'BYE' ? 'On a bye this week' : 'Hasn’t played yet this week') + '</p>';\n    const my = APP.myTeam(), free = !p.team, onEspn = APP.onEspn();\n    const acts = !onEspn && my && wk ? (free ? '<div class=\"btns\"><button class=\"btn gold\" data-act=\"addPlayer\" data-id=\"' + p.id + '\">' + ((b.waivers || {})[p.id] ? 'Claim' : 'Add') + '</button></div>'\n      : p.team !== my ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#trades/new/' + esc(p.team) + '/' + p.id + '\">Propose a Trade</button></div>' : '') : '';\n    return '<div class=\"pc-bg\" data-pc-close></div><div class=\"pc\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"pc-name\" tabindex=\"-1\">' +\n      '<button type=\"button\" class=\"pc-x\" data-pc-close aria-label=\"Close\">' + APP.icon('close') + '</button>' +\n      '<div class=\"pc-hd\">' + (photo ? '<img src=\"' + esc(photo) + '\" alt=\"\" referrerpolicy=\"no-referrer\" onerror=\"this.remove()\">' : '') +\n      '<div class=\"pc-hi\"><div class=\"pc-n\" id=\"pc-name\">' + esc(def ? APP.short(p.n, 'DST') : p.n) + '</div><div class=\"pc-m\">' + esc(meta) + '</div><div class=\"pc-t\">' + esc(team) + '</div>' +\n      (p.inj ? '<span class=\"pc-inj\">' + esc(APP.injName(p.inj)) + '</span>' : '') + '</div></div>' +\n      '<div class=\"pc-tiles\">' + tiles.map(t => '<div class=\"pc-tile\" style=\"grid-column:span ' + (6 / tiles.length) + '\"><b>' + t[1] + '</b><small>' + t[0] + '</small></div>').join('') + '</div>' +\n      (game ? '<div class=\"pc-game\"><span class=\"k\">Week ' + esc(wk) + '</span>' + game + (stats ? '<div class=\"ps2\">' + stats + '</div>' : '') + '</div>' : '') + acts +\n      '<h3>Score Details</h3>' + details + '</div>';\n  };\n  let pcOpen = null;\n  APP.openCard = (id, from) => {\n    const p = APP.findPlayer(id);\n    pcOpen = { id: Number(id), from: from || null };\n    let el = document.getElementById('pcard');\n    if (!el) { el = document.createElement('div'); el.id = 'pcard'; document.body.appendChild(el); }\n    el.innerHTML = cardHtml(p);\n    document.body.style.overflow = 'hidden';\n    const box = el.querySelector('.pc'); if (box) box.focus({ preventScroll: true });\n  };\n  APP.closeCard = () => {\n    const el = document.getElementById('pcard'); if (!el || !el.innerHTML) return;\n    el.innerHTML = ''; document.body.style.overflow = '';\n    if (pcOpen && pcOpen.from && document.body.contains(pcOpen.from)) pcOpen.from.focus();\n    pcOpen = null;\n  };\n  // After new scores: the open card shows the same player's new numbers\n  APP.refreshCard = () => { if (pcOpen) { const el = document.getElementById('pcard'); if (el && el.innerHTML) el.innerHTML = cardHtml(APP.findPlayer(pcOpen.id)); } };\n  document.addEventListener('click', (e) => {\n    if (e.target.closest('[data-pc-close]')) { APP.closeCard(); return; }\n    const c = e.target.closest('[data-pc]');\n    if (c) { const x = APP.PCARDS[Number(c.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, c); }\n  });\n  document.addEventListener('keydown', (e) => {\n    if (e.key === 'Escape') APP.closeCard();\n    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[data-pc][role=\"button\"]')) { e.preventDefault(); const x = APP.PCARDS[Number(e.target.getAttribute('data-pc'))]; if (x) APP.openCard(x.id, e.target); }\n  });\n  APP.actions.card = (el) => APP.openCard(el.getAttribute('data-id'), el);\n\n  // ---- Another team: its lineup this week\n  APP.views.teamview = (id) => {\n    const b = APP.state.boot, sc = score(id), t = APP.team(id);\n    APP.state.title = t.name;\n    const row = (p) => {\n      if (!p || !p.id) return '<div class=\"item\"><span class=\"slot\">' + esc(APP.slot(p && p.slot)) + '</span><div><div class=\"tn faint\" style=\"font-weight:500\">Empty</div><div class=\"t2\">' + NBSP + '</div><div class=\"t3\">' + NBSP + '</div></div><div></div></div>';\n      const g = gameOf(p);\n      return '<div class=\"item tap\" data-act=\"card\" data-id=\"' + p.id + '\"><span class=\"slot\">' + esc(APP.slot(p.slot)) + '</span><div><div class=\"tn\">' + esc(p.n) + APP.injTag(p.inj) + '</div>' +\n        '<div class=\"t2\">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (g ? ' ' + APP.gameLine(g) : '') + '</div><div class=\"t3\">' + ((p.started ? APP.statLine(p.pos, p.sa) : '') || '–') + '</div></div>' +\n        '<div class=\"val\"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + APP.projLine(p) + '</small></div></div>';\n    };\n    const r = (b.standings || []).filter(x => x.id === id)[0];\n    return APP.back('#standings', 'Standings') + APP.head(APP.logo(id, 'md'), t.name, [t.manager, r ? record(id) + ', ' + APP.ordinal(r.rank) : ''].filter(Boolean).join(', ')) +\n      (b.week.shown ? '<div class=\"tiles\"><div class=\"tile\"><b>' + APP.pts(sc.actual) + '</b><small>Week ' + b.week.shown + ' Points</small></div><div class=\"tile\"><b>' + APP.pts(sc.proj) + '</b><small>Projected</small></div></div>' : '') +\n      APP.section('Starters') + '<div class=\"card list\">' + (sc.starters.map(row).join('') || '<div class=\"item two\"><div class=\"faint\">No lineup yet.</div><div></div></div>') + '</div>' +\n      (sc.bench.length ? APP.section('Bench') + '<div class=\"card list\">' + sc.bench.map(row).join('') + '</div>' : '') +\n      (APP.myTeam() && APP.myTeam() !== id && !APP.onEspn() ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#trades/new/' + esc(id) + '\">Propose a Trade</button><button class=\"btn\" data-go=\"#messages/dm/' + esc(id) + '\">Send a Message</button></div>' : APP.myTeam() && APP.myTeam() !== id ? '<div class=\"btns\"><button class=\"btn\" data-go=\"#messages/dm/' + esc(id) + '\">Send a Message</button></div>' : '');\n  };\n})();\n\n;\n/*\n * The app, part 4: My Team. The lineup (tap a player, then tap where he should go), \"Set my best lineup\", automatic\n * lineups, dropping a player, and your waiver claims in the order you want them.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;\n\n  const rosterRows = (team) => {\n    const b = APP.state.boot, sc = (b.scores || {})[team] || { starters: [], bench: [] };\n    const byId = {}; sc.starters.concat(sc.bench).forEach(p => { if (p && p.id) byId[p.id] = p; });\n    return (b.rosters[team] || []).map(e => Object.assign({ slot: e.slot }, APP.player(e.id), byId[e.id] || {}, { id: Number(e.id), slot: e.slot }));\n  };\n  const locked = (p) => {\n    const b = APP.state.boot, s = APP.settings(), g = ((b.nfl || {}).games || {})[p.tm];\n    if (s.lineup.lock === 'week') { const c = (b.week.cal || {})[b.week.current]; return !!c && Date.now() >= c.first; }\n    return !!g && Date.now() >= g.at && b.week.shown === b.week.current;\n  };\n  APP.lockedPlayer = locked;\n\n  APP.views.team = (pick) => {\n    const b = APP.state.boot, me = APP.state.me, s = APP.settings(), esc = U.esc;\n    if (pick) APP.save('team', pick);\n    const team = APP.myTeam();\n    if (!team) return APP.title('My Team') + '<div class=\"card empty\"><p><b>You don’t have a team in this league yet.</b></p><p class=\"sub\">Ask the commissioner to add you to one.</p></div>';\n    const mine = me.teams && me.teams.length ? me.teams : (me.role === 'commish' ? b.teams.map(t => t.id) : []);\n    const switcher = mine.length > 1 ? '<label class=\"field\" style=\"margin:14px 0 0;max-width:340px\"><span>Showing</span><select class=\"input\" data-change=\"pickTeam\">' + mine.map(id => '<option value=\"' + id + '\"' + (id === team ? ' selected' : '') + '>' + esc(APP.team(id).name) + '</option>').join('') + '</select></label>' : '';\n    const roster = rosterRows(team), sel = APP.state.moving;\n    const starters = LH.lineup.ordered(s, roster.reduce((o, p) => { if (LH.lineup.isStarter(p.slot)) o[p.id] = p.slot; return o; }, {}));\n    const byId = U.byKey(roster, 'id');\n    const bestBall = b.week.bestBall && b.week.shown === b.week.current, espn = APP.onEspn();\n    const row = (p, slotKey) => {\n      if (!p) return '<div class=\"item' + (sel ? ' tap target' : '') + '\"' + (sel ? ' data-act=\"moveTo\" data-slot=\"' + slotKey + '\"' : '') + '><span class=\"slot\">' + esc(APP.slot(slotKey)) + '</span><div><div class=\"tn faint\" style=\"font-weight:500\">' + (sel ? 'Tap to move here' : 'Empty') + '</div><div class=\"t2\">\\u00a0</div><div class=\"t3\">\\u00a0</div></div><div></div></div>';\n      const lk = locked(p), isSel = sel === p.id, g = APP.nflGame(p.tm);\n      const target = sel && sel !== p.id && !lk && byId[sel] && LH.lineup.fits(byId[sel].pos, p.slot) && LH.lineup.fits(p.pos, byId[sel].slot);\n      const stats = p.started ? APP.statLine(p.pos, p.sa) : '';\n      return '<div class=\"item tap' + (isSel ? ' sel' : target ? ' target' : '') + '\"' + (espn ? ' data-act=\"card\"' : ' data-act=\"' + (sel ? (isSel ? 'moveCancel' : 'moveTo') : 'moveStart') + '\"') + ' data-id=\"' + p.id + '\" data-slot=\"' + p.slot + '\">' +\n        '<span class=\"slot\">' + esc(APP.slot(slotKey || p.slot)) + '</span><div><div class=\"tn\">' + esc(p.n) + APP.injTag(p.inj) + (lk ? APP.icon('lock', 'lock') : '') + '</div>' +\n        '<div class=\"t2\">' + esc([APP.pos(p.pos), p.tm || 'FA'].join(', ')) + (g ? ' ' + APP.gameLine(g) : '') + '</div><div class=\"t3\">' + (stats || '–') + '</div></div>' +\n        '<div class=\"val\"><b>' + (p.started ? APP.pts(p.a) : '–') + '</b><small>' + APP.projLine(p) + '</small></div></div>';\n    };\n    const st = starters.map(x => row(x.id ? byId[x.id] : null, x.slot)).join('');\n    const bench = roster.filter(p => p.slot === 'BN').map(p => row(p, 'BN')).join('');\n    const irList = roster.filter(p => p.slot === 'IR');\n    const ir = irList.map(p => row(p, 'IR')).join('') + (s.roster.slots.IR > irList.length && sel ? row(null, 'IR') : '');\n    const auto = (me.auto || {})[team], claims = (me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank);\n    const sc = (b.scores || {})[team] || {}, prio = (b.order || []).indexOf(team) + 1, r = (b.standings || []).filter(x => x.id === team)[0];\n    const t = APP.team(team);\n    const info = [t.manager, r && r.w + r.l + r.t ? r.w + '-' + r.l + (r.t ? '-' + r.t : '') + ', ' + APP.ordinal(r.rank) : ''].filter(Boolean).join(', ');\n    return APP.head(APP.logo(team, 'md'), t.name, info) + switcher +\n      '<div class=\"tiles\">' + (b.week.shown ? '<div class=\"tile\"><b>' + APP.pts(sc.actual) + '</b><small>Week ' + b.week.shown + ' Points</small></div><div class=\"tile\"><b>' + APP.pts(sc.proj) + '</b><small>Projected</small></div>' : '') +\n      (b.faab ? '<div class=\"tile\"><b>' + U.money(b.faab[team]) + '</b><small>Bidding Budget Left</small></div>' : '<div class=\"tile\"><b>' + (prio || '–') + '</b><small>Waiver Priority</small></div>') + '</div>' +\n      (espn ? APP.espnNote('set your lineup') : bestBall ? '<div class=\"notice\">Your bench counts this week, so there’s no lineup to set: your best possible lineup is what counts.</div>' :\n        '<div class=\"notice\">' + (sel ? 'Now tap where <b>' + esc((byId[sel] || {}).n) + '</b> should go (or tap him again to cancel).' : 'To change your lineup, tap a player, then tap where he should go. A ' + APP.icon('lock', 'lock') + ' means his game has started.') + '</div>' +\n        '<div class=\"btns\"><button class=\"btn gold\" data-act=\"bestLineup\">Set My Best Lineup</button>' + (s.lineup.autoAllowed ? '<label class=\"check\" style=\"margin:0;align-items:center\"><input type=\"checkbox\" data-change=\"autoLineup\"' + (auto ? ' checked' : '') + '><span>Set my lineup automatically before every game</span></label>' : '') + '</div>') +\n      APP.section('Starters') + '<div class=\"card list\">' + st + '</div>' + APP.section('Bench') + '<div class=\"card list\">' + (bench || '<div class=\"item two\"><div class=\"faint\">Nobody on the bench.</div><div></div></div>') + (sel ? row(null, 'BN') : '') + '</div>' +\n      (s.roster.slots.IR ? APP.section('IR') + '<div class=\"card list\">' + (ir || '<div class=\"item two\"><div class=\"faint\">Nobody on IR.</div><div></div></div>') + '</div>' : '') +\n      (espn ? '' : '<div class=\"btns\" style=\"margin-top:12px\"><button class=\"btn\" data-go=\"#players\">Add a Player</button><button class=\"btn\" data-act=\"dropPick\">Drop a Player</button><button class=\"btn\" data-go=\"#trades\">Trades</button></div>') +\n      (claims.length ? APP.section('My Waiver Claims', 'Tried in this order') + '<div class=\"card list\">' + claims.map((c, i) => '<div class=\"item\"><span class=\"slot\">' + (i + 1) + '</span><div><div class=\"tn\">Add ' + esc(APP.player(c.add).n) + '</div><div class=\"t2\">' + (c.drop ? 'Drop ' + esc(APP.player(c.drop).n) : 'No drop') + (b.faab ? ', bid ' + U.money(c.bid) : '') + '</div></div>' +\n        '<div class=\"btns\" style=\"margin:0\">' + (i ? '<button class=\"iconbtn\" data-act=\"claimUp\" data-id=\"' + c.id + '\" aria-label=\"Move up\">' + APP.icon('up') + '</button>' : '') + '<button class=\"btn sm\" data-act=\"claimCancel\" data-id=\"' + c.id + '\">Cancel</button></div></div>').join('') + '</div>' : '');\n  };\n  APP.actions.pickTeam = (el) => { APP.save('team', el.value); APP.render(); };\n  APP.actions.moveStart = (el) => { const id = Number(el.getAttribute('data-id')); const p = rosterRows(APP.myTeam()).filter(x => x.id === id)[0]; if (p && locked(p)) { APP.toast(p.n + '’s game has started, so he stays put until next week.'); return; } APP.state.moving = id; APP.render(); };\n  APP.actions.moveCancel = () => { APP.state.moving = null; APP.render(); };\n  // Moves the picked player to a spot (swapping with whoever is there, if he fits the picked player's old spot)\n  APP.actions.moveTo = (el) => {\n    const team = APP.myTeam(), roster = rosterRows(team), s = APP.settings();\n    const mover = roster.filter(p => p.id === APP.state.moving)[0];\n    if (!mover) return APP.actions.moveCancel();\n    const toSlot = el.getAttribute('data-slot'), other = el.getAttribute('data-id') ? roster.filter(p => p.id === Number(el.getAttribute('data-id')))[0] : null;\n    if (!LH.lineup.fits(mover.pos, toSlot)) { APP.toast(mover.n + ' can’t play ' + APP.slot(toSlot) + '.'); return; }\n    if (other && locked(other)) { APP.toast(other.n + '’s game has started, so he stays put.'); return; }\n    if (other && !LH.lineup.fits(other.pos, mover.slot)) { APP.toast(other.n + ' can’t play ' + APP.slot(mover.slot) + ', so they can’t swap.'); return; }\n    const next = roster.map(p => ({ id: p.id, slot: p.id === mover.id ? toSlot : (other && p.id === other.id ? mover.slot : p.slot) }));\n    APP.state.moving = null;\n    APP.run(null, 'lineup', { team, roster: next }, 'Lineup saved.').catch(() => APP.render());\n  };\n  APP.actions.bestLineup = (el) => APP.run(el, 'bestLineup', { team: APP.myTeam() }, 'Your best lineup is set.');\n  APP.actions.autoLineup = (el) => APP.run(null, 'autoLineup', { team: APP.myTeam(), on: el.checked }, el.checked ? 'Your lineup will be set automatically before every game.' : 'Automatic lineups are off.');\n  APP.actions.claimCancel = (el) => APP.run(el, 'cancelClaim', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Claim canceled.');\n  APP.actions.claimUp = (el) => {\n    const team = APP.myTeam(), ids = (APP.state.me.claims || []).filter(c => c.team === team && c.status === 'pending').sort((x, y) => x.rank - y.rank).map(c => c.id);\n    const i = ids.indexOf(el.getAttribute('data-id')); if (i < 1) return;\n    ids.splice(i - 1, 0, ids.splice(i, 1)[0]);\n    APP.run(el, 'rankClaims', { team, ids }, 'Order saved.');\n  };\n  APP.actions.dropPick = () => {\n    const team = APP.myTeam(), roster = rosterRows(team).filter(p => !locked(p));\n    APP.dialog('Drop a Player', '<p class=\"muted\">He goes on waivers. Players whose game has started this week can’t be dropped until next week.</p><div class=\"card list\">' +\n      roster.map(p => '<button class=\"item two\" type=\"button\" data-act=\"dropOne\" data-id=\"' + p.id + '\"><div><div class=\"tn\">' + U.esc(p.n) + '</div><div class=\"t2\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</div></div>' + APP.icon('chev', 'go') + '</button>').join('') + '</div>');\n  };\n  APP.actions.dropOne = (el) => {\n    const id = Number(el.getAttribute('data-id')), p = APP.player(id);\n    APP.confirm('Drop ' + p.n + '?', p.n + ' will go on waivers, and another team can pick him up.', 'Drop Him', true)\n      .then(yes => { if (yes) APP.run(null, 'drop', { team: APP.myTeam(), drop: id }, p.n + ' was dropped.'); });\n  };\n})();\n\n;\n/*\n * The app, part 5: Players. Search by name or position, see who's available, and add a free agent or put in a\n * waiver claim (choosing who to drop when your roster is full, and a bid if the league uses bidding).\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;\n  const st = APP.state;\n\n  APP.views.players = () => {\n    const f = st.pf || (st.pf = { pos: '', q: '', show: 'available' }), esc = U.esc;\n    const list = st.plist;\n    if (!list && !st.ploading) APP.actions.playersLoad();\n    const chips = [['', 'All']].concat(S.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button class=\"chip\" type=\"button\" aria-pressed=\"' + (f.pos === c[0]) + '\" data-act=\"pfPos\" data-v=\"' + c[0] + '\">' + esc(c[1]) + '</button>').join('');\n    const rows = (list || []).map(p => {\n      const owner = p.status !== 'free' && p.status !== 'waivers' ? APP.team(p.status).name : '';\n      const status = APP.onEspn() ? '<span class=\"small muted\">' + esc(owner || (p.status === 'waivers' ? 'Waivers' : 'Free agent')) + '</span>' : p.status === 'free' ? '<button class=\"btn sm gold\" data-act=\"addStart\" data-id=\"' + p.id + '\">Add</button>' :\n        p.status === 'waivers' ? '<button class=\"btn sm\" data-act=\"addStart\" data-id=\"' + p.id + '\">Claim</button>' : '<span class=\"small muted\">' + esc(owner) + '</span>';\n      const g = p.game ? (p.game.home ? 'vs ' : '@') + p.game.opp + ' ' + U.when(p.game.at) : 'Bye';\n      return '<div class=\"item two\"><div class=\"tap\" data-act=\"pcard\" data-id=\"' + p.id + '\" style=\"cursor:pointer;min-width:0\"><div class=\"tn\">' + esc(p.n) + APP.injTag(p.inj) + '</div>' +\n        '<div class=\"t2\">' + esc(APP.pos(p.pos) + ', ' + p.tm + ' ' + g) + '</div><div class=\"t3\">Projected ' + APP.pts(p.proj) + ', ' + p.own + '% rostered' + (p.status === 'waivers' && p.until ? ', on waivers until ' + esc(U.when(p.until)) : '') + '</div></div>' + status + '</div>';\n    }).join('');\n    return APP.title('Players', APP.onEspn() ? '' : 'Add free agents now, and claim players on waivers') + (APP.onEspn() ? APP.espnNote('add and drop players') : '') +\n      '<form data-form=\"psearch\" class=\"search\"><input class=\"input\" name=\"q\" type=\"search\" placeholder=\"Search by name\" aria-label=\"Search by name\" value=\"' + esc(f.q) + '\" autocomplete=\"off\" enterkeyhint=\"search\"></form>' +\n      '<div class=\"chips\">' + chips + '</div><div class=\"segs\"><div class=\"seg\"><button type=\"button\" aria-pressed=\"' + (f.show === 'available') + '\" data-act=\"pfShow\" data-v=\"available\">Available</button><button type=\"button\" aria-pressed=\"' + (f.show === 'all') + '\" data-act=\"pfShow\" data-v=\"all\">Everyone</button></div></div>' +\n      (st.ploading ? '<div class=\"loading\"><span class=\"spin\"></span>Looking up players…</div>' : '<div class=\"card list\">' + (rows || '<div class=\"item two\"><div class=\"faint\">No players found.</div><div></div></div>') + '</div>');\n  };\n  APP.actions.playersLoad = () => {\n    st.ploading = true;\n    APP.api('players', st.pf).then(r => { st.plist = r.players; st.extraPlayers = Object.assign(st.extraPlayers || {}, U.byKey(r.players, 'id')); }).catch(e => APP.toast(e.message)).then(() => { st.ploading = false; if (APP.route().name === 'players') APP.render(); });\n  };\n  APP.actions.pfPos = (el) => { st.pf.pos = el.getAttribute('data-v'); st.plist = null; APP.render(); };\n  APP.actions.pfShow = (el) => { st.pf.show = el.getAttribute('data-v'); st.plist = null; APP.render(); };\n  APP.forms.psearch = (f) => { st.pf.q = f.q.value.trim(); st.plist = null; APP.render(); };\n  APP.actions.pcard = (el) => APP.actions.card(el);\n\n  // Adding a player: choose who to drop if the roster is full, a bid if the league bids, then confirm in plain words\n  APP.actions.addStart = (el) => {\n    const id = Number(el.getAttribute('data-id')), p = (st.plist || []).filter(x => x.id === id)[0] || APP.player(id), team = APP.myTeam(), b = APP.state.boot, s = APP.settings();\n    if (!team) return APP.toast('You need a team first.');\n    const roster = (b.rosters[team] || []).filter(e => e.slot !== 'IR');\n    const full = roster.length >= S.rosterSize(s);\n    const claim = p.status === 'waivers';\n    const dropList = roster.map(e => Object.assign({ id: Number(e.id) }, APP.player(e.id))).filter(x => !APP.lockedPlayer(x));\n    APP.dialog((claim ? 'Claim ' : 'Add ') + p.n,\n      '<form data-form=\"addGo\"><input type=\"hidden\" name=\"add\" value=\"' + id + '\"><input type=\"hidden\" name=\"claim\" value=\"' + (claim ? 1 : 0) + '\">' +\n      (claim ? '<p class=\"muted\">' + U.esc(p.n) + ' is on waivers until ' + U.esc(U.when(p.until, { date: true })) + '. If more than one team claims him, ' + ({ faab: 'the highest bid wins', rolling: 'the team highest in the waiver order gets him', reverse: 'the team highest in this week’s waiver order gets him' }[s.waivers.type]) + '.</p>' : '') +\n      '<label class=\"field\"><span>' + (full ? 'Who do you want to drop?' : 'Drop someone? (optional)') + '</span><select class=\"input\" name=\"drop\"' + (full ? ' required' : '') + '>' + (full ? '<option value=\"\">Pick a player</option>' : '<option value=\"\">Nobody</option>') +\n      dropList.map(x => '<option value=\"' + x.id + '\">' + U.esc(x.n + ' (' + APP.pos(x.pos) + ', ' + x.tm + ')') + '</option>').join('') + '</select>' + (full ? '<small>Your roster is full, so someone has to go.</small>' : '') + '</label>' +\n      (claim && b.faab ? '<label class=\"field\"><span>Your bid</span><input class=\"input\" name=\"bid\" type=\"number\" inputmode=\"numeric\" min=\"' + (s.waivers.zeroBids ? 0 : 1) + '\" max=\"' + b.faab[team] + '\" value=\"' + (s.waivers.zeroBids ? 0 : 1) + '\"><small>You have ' + U.money(b.faab[team]) + ' left.</small></label>' : '') +\n      '<button class=\"btn gold block\" type=\"submit\">' + (claim ? 'Put In My Claim' : 'Add ' + U.esc(p.n)) + '</button></form>');\n  };\n  APP.forms.addGo = (f) => {\n    const d = APP.formData(f), team = APP.myTeam(), btn = f.querySelector('button[type=submit]');\n    const body = { team, add: Number(d.add), drop: d.drop ? Number(d.drop) : null, bid: d.bid };\n    APP.run(btn, d.claim === '1' ? 'claim' : 'add', body, d.claim === '1' ? 'Claim saved. You’ll find out when waivers run.' : 'Added. He’s on your bench.')\n      .then(() => { APP.closeDialog(); st.plist = null; if (APP.route().name === 'players') APP.render(); }).catch(() => {});\n  };\n})();\n\n;\n/*\n * The app, part 6: Trades. Offers you've received and sent, making an offer (pick a team, then the players each side\n * gives), accepting or declining, and league votes when the league reviews trades.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP;\n  const names = (ids) => ids.map(id => APP.player(id).n).join(', ') || 'nothing';\n  const STATUS = { offered: 'Waiting for an answer', review: 'Accepted, waiting for review', waiting: 'Accepted, goes through when this week’s games are over', done: 'Done', rejected: 'Declined', cancelled: 'Canceled', vetoed: 'Vetoed', failed: 'Couldn’t go through' };\n\n  APP.views.trades = (mode, other) => {\n    if (APP.onEspn()) return APP.title('Trades') + APP.espnNote('trades happen');\n    if (mode === 'new') return APP.views.tradeNew(other);\n    const me = APP.state.me, team = APP.myTeam(), s = APP.settings();\n    if (!s.trades.allowed) return APP.title('Trades') + '<div class=\"card empty\"><p class=\"sub\">Trades are turned off in this league.</p></div>';\n    const list = (me.trades || []).slice().sort((a, b) => b.at - a.at);\n    const card = (t) => {\n      const mine = t.from === team, theirs = t.to === team;\n      const btns = t.status === 'offered' && theirs ? '<button class=\"btn gold\" data-act=\"tradeYes\" data-id=\"' + t.id + '\">Accept</button><button class=\"btn\" data-act=\"tradeNo\" data-id=\"' + t.id + '\">Decline</button>' :\n        t.status === 'offered' && mine ? '<button class=\"btn\" data-act=\"tradeCancel\" data-id=\"' + t.id + '\">Cancel My Offer</button>' :\n        t.status === 'review' && s.trades.review === 'vote' && !mine && !theirs ? '<button class=\"btn danger\" data-act=\"tradeVeto\" data-id=\"' + t.id + '\">Vote to Veto</button><button class=\"btn\" data-act=\"tradeOk\" data-id=\"' + t.id + '\">It’s Fair</button>' :\n        t.status === 'review' && APP.isCommish() && s.trades.review === 'commish' ? '<button class=\"btn gold\" data-act=\"tradeApprove\" data-id=\"' + t.id + '\">Approve</button><button class=\"btn danger\" data-act=\"tradeReject\" data-id=\"' + t.id + '\">Veto</button>' : '';\n      return '<div class=\"card form\"><div class=\"kind\">' + U.esc(STATUS[t.status] || t.status) + '</div>' +\n        '<p><b>' + U.esc(APP.team(t.from).name) + '</b> gives: ' + U.esc(names(t.give)) + '</p><p><b>' + U.esc(APP.team(t.to).name) + '</b> gives: ' + U.esc(names(t.get)) + '</p>' +\n        (t.dropFrom && t.dropFrom.length ? '<p class=\"muted\">' + U.esc(APP.team(t.from).name) + ' also drops ' + U.esc(names(t.dropFrom)) + '</p>' : '') + (t.note ? '<p class=\"muted\">“' + U.esc(t.note) + '”</p>' : '') +\n        (t.note2 ? '<p class=\"muted\">' + U.esc(t.note2) + '</p>' : '') + (btns ? '<div class=\"btns\">' + btns + '</div>' : '') + '</div>';\n    };\n    const how = { none: 'Accepted trades go through right away', commish: 'The commissioner approves accepted trades', vote: 'The league can veto accepted trades (' + s.trades.vetoVotes + ' votes)' }[s.trades.review];\n    return APP.title('Trades', how + (s.trades.deadlineWeek ? ' (deadline: week ' + s.trades.deadlineWeek + ')' : '')) +\n      '<div class=\"btns\" style=\"margin-top:0\"><button class=\"btn gold\" data-go=\"#trades/new\">Make an Offer</button></div>' + (list.length ? APP.section('Offers') + list.map(card).join('') : '<div class=\"card empty\"><p class=\"sub\">No trade offers right now.</p></div>');\n  };\n  APP.views.tradeNew = (other) => {\n    const b = APP.state.boot, team = APP.myTeam(), t = APP.state.tdraft || (APP.state.tdraft = { to: other || '', give: [], get: [], note: '' });\n    if (other && t.to !== other) Object.assign(t, { to: other, get: [] });\n    const others = b.teams.filter(x => x.id !== team);\n    const list = (tm, picked, act) => (b.rosters[tm] || []).map(e => { const p = APP.player(e.id); return '<label class=\"check\"><input type=\"checkbox\" data-change=\"' + act + '\" value=\"' + e.id + '\"' + (picked.indexOf(Number(e.id)) > -1 ? ' checked' : '') + '><span><b>' + U.esc(p.n) + '</b> <span class=\"muted small\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</span></span></label>'; }).join('');\n    return APP.back('#trades', 'Trades') + APP.title('Make an Offer') +\n      '<label class=\"field\"><span>Trade with</span><select class=\"input\" data-change=\"tradeTo\"><option value=\"\">Pick a team</option>' + others.map(x => '<option value=\"' + x.id + '\"' + (x.id === t.to ? ' selected' : '') + '>' + U.esc(x.name) + '</option>').join('') + '</select></label>' +\n      (t.to ? APP.section('You Give') + '<div class=\"card form\">' + list(team, t.give, 'tradeGive') + '</div>' + APP.section('You Get') + '<div class=\"card form\">' + list(t.to, t.get, 'tradeGet') + '</div>' +\n        '<label class=\"field\"><span>A note (optional)</span><input class=\"input\" data-change=\"tradeNote\" value=\"' + U.esc(t.note) + '\" maxlength=\"300\"></label>' +\n        '<p class=\"muted\">You give ' + U.esc(names(t.give)) + ' and get ' + U.esc(names(t.get)) + '.</p><button class=\"btn gold block\" data-act=\"tradeSend\"' + (t.give.length || t.get.length ? '' : ' disabled') + '>Send the Offer</button>' : '');\n  };\n  const tog = (arr, v, on) => { v = Number(v); const i = arr.indexOf(v); if (on && i < 0) arr.push(v); if (!on && i > -1) arr.splice(i, 1); };\n  APP.actions.tradeTo = (el) => { APP.state.tdraft = { to: el.value, give: (APP.state.tdraft || {}).give || [], get: [], note: '' }; APP.render(); };\n  APP.actions.tradeGive = (el) => { tog(APP.state.tdraft.give, el.value, el.checked); APP.render(); };\n  APP.actions.tradeGet = (el) => { tog(APP.state.tdraft.get, el.value, el.checked); APP.render(); };\n  APP.actions.tradeNote = (el) => { APP.state.tdraft.note = el.value; };\n  APP.actions.tradeSend = (el) => {\n    const t = APP.state.tdraft;\n    APP.run(el, 'trade', { from: APP.myTeam(), to: t.to, give: t.give, get: t.get, note: t.note }, 'Offer sent.').then(() => { APP.state.tdraft = null; APP.go('#trades'); }).catch(() => {});\n  };\n  const pickDrops = (t) => new Promise(resolve => {\n    // If accepting would put you over the roster limit, choose who to drop first\n    const b = APP.state.boot, s = APP.settings(), team = APP.myTeam();\n    const after = (b.rosters[team] || []).filter(e => e.slot !== 'IR').length - t.get.length + t.give.length;\n    const over = after - LH.settings.rosterSize(s);\n    if (over <= 0) return resolve([]);\n    const keep = (b.rosters[team] || []).filter(e => t.get.indexOf(Number(e.id)) < 0);\n    APP.dialog('Choose Who to Drop', '<p>This trade gives you ' + after + ' players, and the most is ' + LH.settings.rosterSize(s) + '. Pick ' + U.plural(over, 'player') + ' to drop.</p><form id=\"dropsF\">' +\n      keep.map(e => '<label class=\"check\"><input type=\"checkbox\" name=\"d\" value=\"' + e.id + '\"><span>' + U.esc(APP.player(e.id).n) + '</span></label>').join('') + '<button class=\"btn gold block\" type=\"submit\">Accept the Trade</button></form>');\n    document.getElementById('dropsF').onsubmit = (ev) => { ev.preventDefault(); const ids = [].slice.call(ev.target.querySelectorAll('input:checked')).map(x => Number(x.value)); if (ids.length < over) return APP.toast('Pick ' + over + '.'); APP.closeDialog(); resolve(ids); };\n  });\n  const find = (id) => (APP.state.me.trades || []).filter(t => t.id === id)[0];\n  APP.actions.tradeYes = (el) => { const t = find(el.getAttribute('data-id')); pickDrops(t).then(drops => APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: t.id, accept: true, dropTo: drops }, 'Trade accepted.')); };\n  APP.actions.tradeNo = (el) => APP.confirm('Decline This Offer?', 'The other team will be told you said no.', 'Decline').then(y => { if (y) APP.run(el, 'tradeRespond', { team: APP.myTeam(), id: el.getAttribute('data-id'), accept: false }, 'Declined.'); });\n  APP.actions.tradeCancel = (el) => APP.run(el, 'tradeCancel', { team: APP.myTeam(), id: el.getAttribute('data-id') }, 'Offer canceled.');\n  APP.actions.tradeVeto = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: true }, 'Your veto vote is in.');\n  APP.actions.tradeOk = (el) => APP.run(el, 'tradeVote', { team: APP.myTeam(), id: el.getAttribute('data-id'), veto: false }, 'Thanks for voting.');\n  APP.actions.tradeApprove = (el) => APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: true }, 'Approved.');\n  APP.actions.tradeReject = (el) => APP.confirm('Veto This Trade?', 'Both teams will be told.', 'Veto It', true).then(y => { if (y) APP.run(el, 'tradeReview', { id: el.getAttribute('data-id'), approve: false }, 'Vetoed.'); });\n})();\n\n;\n/*\n * The app, part 7: the league, in the league site's own look. Standings (overall and by division), Total Points with\n * every week's scores and the weekly high scores, the playoff bracket, Money, Activity, League History (with the\n * commissioner's editor), League Rules (with the full scoring table), and the More menu.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;\n  const chev = () => APP.icon('chev', 'chev');\n  const sub = (cur, more) => '<div class=\"segs\"><div class=\"seg\" role=\"group\" aria-label=\"Standings pages\">' + [['standings', 'Standings'], ['points', 'Points'], ['playoffs', 'Playoffs']]\n    .map(x => '<button type=\"button\" data-go=\"#' + x[0] + '\" aria-pressed=\"' + (cur === x[0]) + '\">' + x[1] + '</button>').join('') + '</div>' + (more || '') + '</div>';\n  const nameCell = (id) => '<div class=\"tw\">' + APP.logo(id, 'sm') + '<div><div class=\"tn\">' + esc(APP.team(id).name) + '</div>' + APP.mgr(id) + '</div></div>';\n  const finished = () => Object.keys(APP.state.boot.results || {}).map(Number).sort((a, b) => a - b);\n  const seasonTotal = (id) => U.sum(finished(), w => U.num(APP.state.boot.results[w][id]));\n\n  // ---- Standings\n  APP.views.standings = (mode) => {\n    const b = APP.state.boot, s = APP.settings(), rows = b.standings || [], divs = b.divisions || [];\n    mode = mode || 'overall';\n    const started = rows.some(r => r.w + r.l + r.t > 0);\n    let list = rows.slice();\n    if (mode !== 'overall') list = list.filter(r => APP.team(r.id).division === mode);\n    const ties = rows.some(r => r.t);\n    const divSeg = divs.length ? '<div class=\"seg\" role=\"group\" aria-label=\"Choose standings\">' + [['overall', 'Overall']].concat(divs.map(d => [d.id, d.name]))\n      .map(x => '<button type=\"button\" data-go=\"#standings/' + esc(x[0]) + '\" aria-pressed=\"' + (mode === x[0]) + '\">' + esc(x[1]) + '</button>').join('') + '</div>' : '';\n    let html = APP.title('Standings', 'The top ' + s.playoffs.teams + ' make the playoffs') + sub('standings', divSeg);\n    html += '<div class=\"card tbl-wrap\"><table class=\"tbl\"><thead><tr><th>#</th><th>Team</th><th class=\"num\">Record</th><th class=\"num\">Points</th></tr></thead><tbody>';\n    // The Playoff Line takes the place of the line between the last team in and the first team out\n    const cutAt = mode === 'overall' && started && list.length > s.playoffs.teams ? s.playoffs.teams : -1;\n    list.forEach((r, i) => {\n      if (i === cutAt) html += '<tr class=\"cutline\" aria-hidden=\"true\"><td colspan=\"4\"><div><span>Playoff Line</span></div></td></tr>';\n      html += '<tr class=\"tap' + (i === cutAt - 1 ? ' cut-above' : '') + '\" data-go=\"#teamview/' + esc(r.id) + '\"><td class=\"rk\">' + (mode === 'overall' ? r.rank : i + 1) + '</td><td class=\"tm\">' + nameCell(r.id) + '</td><td class=\"num big\">' + r.w + '-' + r.l + (ties ? '-' + r.t : '') + '</td><td class=\"num\">' + APP.pts(r.pf) + '</td></tr>';\n    });\n    html += '</tbody></table></div>';\n    const tb = { points: 'total points', h2h: 'head-to-head record, then total points', division: 'division record, then total points' }[s.schedule.tiebreak];\n    if (tb) html += '<p class=\"sub\" style=\"margin-top:10px\">Ties in the standings are broken by ' + tb + '.</p>';\n    return html;\n  };\n\n  // ---- Total Points\n  // Every team's score for each week: finished weeks, and this week so far\n  const weekly = () => {\n    const b = APP.state.boot, out = { max: 0, weeks: [] }, cur = b.week.shown && !(b.results || {})[b.week.shown] ? b.week.shown : 0;\n    finished().forEach(w => { const sc = b.results[w]; Object.keys(sc).forEach(k => { out.max = Math.max(out.max, U.num(sc[k])); }); out.weeks.push({ n: w, live: false, scores: sc }); });\n    if (cur) { const sc = {}; let any = false; Object.keys(b.scores || {}).forEach(id => { const a = U.num(b.scores[id].actual); if (a > 0) any = true; sc[id] = a; out.max = Math.max(out.max, a); }); if (any) out.weeks.push({ n: cur, live: true, scores: sc }); }\n    return out;\n  };\n  // Weekly high scores (ties split the prize)\n  const highs = () => finished().map(w => {\n    const sc = APP.state.boot.results[w], ids = Object.keys(sc); if (!ids.length) return null;\n    const top = Math.max.apply(null, ids.map(id => U.num(sc[id])));\n    return { n: w, score: top, teams: ids.filter(id => U.num(sc[id]) === top) };\n  }).filter(Boolean);\n  const weekList = (id, W, hi, extra) => {\n    const s = APP.settings(), fin = [];\n    let rows = '', po = false;\n    W.weeks.forEach(w => {\n      const v = w.scores[id]; if (v == null) return;\n      let rank = 1; Object.keys(w.scores).forEach(k => { if (U.num(w.scores[k]) > U.num(v)) rank++; });\n      if (!w.live) fin.push({ n: w.n, v: U.num(v) });\n      const high = !w.live && hi.some(h => h.n === w.n && h.teams.indexOf(id) > -1);\n      if (w.n > s.schedule.regularWeeks && !po) { po = true; rows += '<div class=\"wsec\">Playoffs</div>'; }\n      rows += '<div class=\"wkr' + (high ? ' hi' : '') + (w.live ? ' live' : '') + '\"><span class=\"wn\">Week ' + w.n + '</span><span class=\"wb\"><i style=\"width:' + (W.max > 0 ? Math.max(2, Math.round(U.num(v) / W.max * 100)) : 0) + '%\"></i></span>' +\n        '<b class=\"ws\">' + APP.pts(v) + '</b><span class=\"wr\">' + (w.live ? 'So Far' : APP.ordinal(rank)) + '</span></div>';\n    });\n    if (!rows) return '<div class=\"wkl\"><p class=\"sub\">No weekly scores yet.</p></div>';\n    const more = (extra || []).map(x => '<span>' + x[0] + ' <b>' + x[1] + '</b></span>').join('');\n    let sum = more ? '<div class=\"wkl-sum\">' + more + '</div>' : '';\n    if (fin.length > 1) {\n      let best = fin[0], low = fin[0], total = 0;\n      fin.forEach(x => { total += x.v; if (x.v > best.v) best = x; if (x.v < low.v) low = x; });\n      sum = '<div class=\"wkl-sum\">' + more + '<span>Average <b>' + APP.pts(U.round(total / fin.length, 2)) + '</b></span><span>Best <b>' + APP.pts(best.v) + '</b> (Week ' + best.n + ')</span><span>Lowest <b>' + APP.pts(low.v) + '</b> (Week ' + low.n + ')</span></div>';\n    }\n    return '<div class=\"wkl\">' + sum + rows + '</div>';\n  };\n  APP.views.points = () => {\n    const b = APP.state.boot, s = APP.settings(), W = weekly(), hi = highs(), open = APP.state.ptOpen || (APP.state.ptOpen = {});\n    const reg = s.schedule.regularWeeks;\n    const list = b.teams.map(t => {\n      const regular = U.sum(finished().filter(w => w <= reg), w => U.num(b.results[w][t.id])), playoffs = U.sum(finished().filter(w => w > reg), w => U.num(b.results[w][t.id]));\n      const live = W.weeks.filter(w => w.live)[0];\n      return { id: t.id, total: U.round(regular + playoffs, 2), regular, playoffs, running: live ? U.round(regular + playoffs + U.num(live.scores[t.id]), 2) : 0 };\n    }).sort((x, y) => y.total - x.total || y.running - x.running);\n    const top = list.length ? list[0].total : 0, paid = (s.money.enabled ? (s.money.payouts.points || []).filter(x => x > 0).length : 3) || 3;\n    let html = APP.title('Total Points', ['Every point from week 1 through the playoffs counts', 'Click team for weekly scores']) + sub('points') + '<div class=\"card race-list\">';\n    // the bars leave room for this week's points so far (the lighter part of each bar)\n    const scale = list.reduce((m, t) => Math.max(m, t.total, t.running), 0);\n    list.forEach((t, i) => {\n      const width = scale > 0 ? Math.max(2, Math.round(t.total / scale * 100)) : 0, more = t.running > t.total && scale > 0 ? Math.round((t.running - t.total) / scale * 100) : 0;\n      const row = '<div class=\"rk\">' + (i + 1) + '</div>' + APP.logo(t.id, 'sm') + '<div class=\"who\"><div class=\"tn\">' + esc(APP.team(t.id).name) + '</div>' + APP.mgr(t.id) + '</div>' +\n        '<div class=\"pr-t\"><div class=\"tot\">' + APP.pts(t.total) + '</div><div class=\"pb\">' + (i === 0 ? 'Leader' : '−' + APP.pts(top - t.total)) + '</div></div>' + chev() +\n        '<div class=\"bar\"><i style=\"width:' + width + '%\"></i>' + (more ? '<i class=\"lv\" style=\"width:' + more + '%\"></i>' : '') + '</div>';\n      const extra = (t.playoffs > 0 ? [['Regular Season', APP.pts(t.regular)], ['Playoffs', APP.pts(t.playoffs)]] : []).concat(t.running > t.total ? [['Including This Week', APP.pts(t.running)]] : []);\n      html += '<details class=\"pr-d\" data-act=\"ptToggle\" data-id=\"' + esc(t.id) + '\"' + (open[t.id] ? ' open' : '') + '><summary class=\"pr' + (i < paid && top > 0 ? ' paid' : '') + '\">' + row + '</summary>' + weekList(t.id, W, hi, extra) + '</details>';\n    });\n    html += '</div>';\n    if (s.money.enabled && s.money.weeklyPrize) {\n      html += APP.section('Weekly High Score', 'Each week’s top scorer wins ' + APP.money(s.money.weeklyPrize));\n      if (!hi.length) html += '<div class=\"card empty\"><p class=\"sub\">No weekly winners yet. Each week’s winner shows here once the week is final.</p></div>';\n      else {\n        html += '<div class=\"weeks\">' + hi.map(h => '<div class=\"card wk\"><div class=\"k\">Week ' + h.n + '</div>' + h.teams.map(id => '<div class=\"v\">' + esc(APP.team(id).name) + (h.teams.length > 1 ? ' <span class=\"sub\">(1/' + h.teams.length + ')</span>' : '') + '</div>').join('') + '<div class=\"s\">' + APP.pts(h.score) + '</div></div>').join('') + '</div>';\n        const tally = {};\n        hi.forEach(h => h.teams.forEach(id => { const t = tally[id] = tally[id] || { wins: 0, won: 0 }; t.wins += 1 / h.teams.length; t.won += s.money.weeklyPrize / h.teams.length; }));\n        html += '<div class=\"card\" style=\"margin-top:12px\"><table class=\"tbl\"><thead><tr><th>Team</th><th class=\"num\">Wins</th><th class=\"num\">Won</th></tr></thead><tbody>' +\n          Object.keys(tally).sort((x, y) => tally[y].wins - tally[x].wins || tally[y].won - tally[x].won).map(id => '<tr><td class=\"tm\">' + nameCell(id) + '</td><td class=\"num big\">' + U.round(tally[id].wins, 2) + '</td><td class=\"num\">' + APP.money(tally[id].won) + '</td></tr>').join('') + '</tbody></table></div>';\n      }\n    }\n    return html;\n  };\n  APP.actions.ptToggle = (el, e) => { if (e && e.target.closest('summary')) { const o = APP.state.ptOpen; const id = el.getAttribute('data-id'); setTimeout(() => { o[id] = el.open; }, 0); } };\n\n  // ---- Playoffs\n  APP.views.playoffs = () => {\n    const b = APP.state.boot, s = APP.settings(), br = b.bracket, wk = b.week.shown || 0;\n    let html = '';\n    if (!br) {\n      const rows = (b.standings || []).slice(0, s.playoffs.teams), pw = LH.settings.playoffWeeks(s);\n      return html + APP.title('Playoffs', 'If the season ended today (weeks ' + pw[0] + ' through ' + pw[pw.length - 1] + ')') + sub('playoffs') +\n        '<div class=\"card status-list\">' + rows.map((r, i) => '<div class=\"st alive\"><span class=\"sd\">' + (i + 1) + '</span>' + nameCell(r.id) + '<span class=\"tag\">' + r.w + '-' + r.l + (r.t ? '-' + r.t : '') + '</span></div>').join('') + '</div>';\n    }\n    const hl = APP.state.hlTeam || '', status = {};\n    const view = (x, g, r) => {\n      if (!x || x.tbd || !x.team) return { team: '', seed: x && x.seed, score: null, proj: null, done: false };\n      const live = r.weeks.indexOf(wk) > -1 && r.weeks.length === 1, sc = (b.scores || {})[x.team];\n      if (live && sc) return { team: x.team, seed: x.seed, score: sc.actual, proj: sc.proj, done: !!(sc.final || sc.done) };\n      return { team: x.team, seed: x.seed, score: x.score != null ? x.score : null, proj: null, done: !!g.winner };\n    };\n    const rounds = br.rounds.map((r, i) => {\n      const future = r.weeks[0] > wk && wk, games = r.games.slice().sort((x, y) => (x.kind === 'third') - (y.kind === 'third'));\n      const cell = (g) => {\n        if (g.bye) return '';\n        const A = view(g.a, g, r), B = view(g.b, g, r);\n        let w = g.winner;\n        if (!w && A.team && B.team && A.done && B.done && A.score != null) w = A.score > B.score ? 'a' : B.score > A.score ? 'b' : '';\n        if (w === 'a' || w === 'b') {\n          const Wt = w === 'a' ? A : B, Lt = w === 'a' ? B : A;\n          if (g.kind === 'final') { status[Wt.team] = { label: 'Champion' }; status[Lt.team] = { label: 'Runner-Up', out: true }; }\n          else if (g.kind === 'third') { status[Wt.team] = { label: 'Third Place', out: true }; status[Lt.team] = { label: 'Fourth Place', out: true }; }\n          else status[Lt.team] = { label: 'Lost in ' + r.name, out: true };\n        }\n        const row = (S, win, lose) => {\n          if (!S.team) return '<div class=\"bteam tbd\"><span class=\"sd\">' + esc(S.seed || '') + '</span><span class=\"nm\">TBD</span><span class=\"sc\"></span></div>';\n          const pj = !S.done && S.proj != null ? '<span class=\"pj\">Projected ' + APP.pts(S.proj) + '</span>' : '';\n          return '<div class=\"bteam' + (win ? ' win' : '') + (lose ? ' lose' : '') + (hl === S.team ? ' hl' : '') + '\"><span class=\"sd\">' + esc(S.seed || '') + '</span><span class=\"nm\">' + APP.logo(S.team, 'xs') + esc(APP.team(S.team).name) + pj + '</span><span class=\"sc\">' + (future || S.score == null ? '' : APP.pts(S.score)) + '</span></div>';\n        };\n        const inner = row(A, w === 'a', w === 'b') + row(B, w === 'b', w === 'a'), cls = 'card bgame' + (g.kind === 'final' && w ? ' champ' : '');\n        return !future && A.team && B.team && r.weeks.indexOf(wk) > -1 ? '<a class=\"' + cls + '\" href=\"#m/' + esc(A.team) + '/' + esc(B.team) + '\" aria-label=\"Matchup details for ' + esc(APP.team(A.team).name + ' vs ' + APP.team(B.team).name) + '\">' + inner + '</a>' : '<div class=\"' + cls + '\">' + inner + '</div>';\n      };\n      const main = games.filter(g => g.kind !== 'third'), third = games.filter(g => g.kind === 'third')[0];\n      return '<div class=\"round\"><div class=\"round-head\"><b>' + esc(r.name) + '</b><span>Week ' + r.weeks.join(' and ') + '</span></div><div class=\"games\">' + main.map(cell).join('') +\n        (third ? '<div class=\"glabel\">Third Place Game</div>' + cell(third) : '') + '</div></div>';\n    }).join('');\n    const seeds = LH.season.seeds(s, b.standings || []);\n    const list = seeds.map(x => { const st = status[x.team] || { label: 'Alive' }; return '<button type=\"button\" class=\"st ' + (st.out ? 'out' : 'alive') + (hl === x.team ? ' hl' : '') + '\" data-act=\"hlTeam\" data-id=\"' + esc(x.team) + '\"><span class=\"sd\">' + x.seed + '</span>' + nameCell(x.team) + '<span class=\"tag\">' + esc(st.label) + '</span></button>'; }).join('');\n    return html + APP.title('Playoffs', 'Click matchup for further details') + sub('playoffs') + '<div class=\"bracket' + (hl ? ' focus' : '') + '\">' + rounds + '</div>' +\n      (list ? APP.section('Playoff Teams', 'Click team to follow its path') + '<div class=\"card status-list\">' + list + '</div>' : '');\n  };\n  APP.actions.hlTeam = (el) => { const id = el.getAttribute('data-id'); APP.state.hlTeam = APP.state.hlTeam === id ? '' : id; APP.render(); };\n\n  // ---- Activity\n  APP.views.activity = () => {\n    const b = APP.state.boot;\n    const names = (ids) => (ids || []).map(id => APP.player(id).n).join(', ');\n    const items = (b.tx || []).filter(t => !t.undone).map(t => {\n      const what = t.type === 'trade' ? 'Got ' + names(t.adds) + ' from ' + APP.team(t.other).name + ' for ' + names(t.drops)\n        : [t.adds && t.adds.length ? 'Added ' + names(t.adds) : '', t.drops && t.drops.length ? (t.adds && t.adds.length ? 'dropped ' : 'Dropped ') + names(t.drops) : ''].filter(Boolean).join(' and ');\n      return '<div class=\"item\"><div>' + APP.logo(t.team, 'sm') + '</div><div><div class=\"tn\">' + esc(APP.team(t.team).name) + '</div><div class=\"t2\">' + esc(what || t.type) + (t.fee ? ', ' + APP.money(t.fee) + ' fee' : '') + '</div></div><div class=\"small muted right\">' + esc(U.when(t.at)) + '</div></div>';\n    }).join('');\n    return APP.title('Activity', 'Every pickup, drop, and trade') + '<div class=\"card list says\">' + (items || '<div class=\"item two\"><div class=\"faint\">Nothing yet.</div><div></div></div>') + '</div>';\n  };\n\n  // ---- Money\n  APP.views.money = () => {\n    const b = APP.state.boot, m = b.money, s = APP.settings();\n    if (!m) return APP.title('Money') + '<div class=\"card empty\"><p class=\"sub\">This league doesn’t track money in the app.</p></div>';\n    const paidIn = U.sum(m.teams, r => r.paid);\n    let html = APP.title('Money', 'Dues, fees, and winnings for every manager') +\n      '<div class=\"card pot split\"><div><div class=\"sub\">Total Pot</div><div class=\"big\">' + APP.money(m.pot) + '</div></div><div class=\"parts\"><div><span>Entry Fees</span><b>' + APP.money(m.entries) + '</b></div><div><span>Keeper Fees</span><b>' + APP.money(m.keeperFees) + '</b></div>' +\n      '<div><span>Transaction Fees</span><b>' + APP.money(m.fees) + '</b></div><div><span>Paid In So Far</span><b>' + APP.money(paidIn) + '</b></div></div></div>';\n    const line = (label, v) => '<div><span>' + esc(label) + '</span><b>' + APP.money(v, true) + '</b></div>';\n    html += APP.section('Balances', 'Click name for further details') + '<div class=\"card people\">' + m.teams.slice().sort((x, y) => (x.balance - y.balance) || APP.team(x.team).name.localeCompare(APP.team(y.team).name)).map(r => {\n      const cls = r.balance < 0 ? 'owes' : r.balance > 0 ? 'owed' : '', word = r.balance < 0 ? 'Owes' : r.balance > 0 ? 'Is Owed' : 'Even', t = APP.team(r.team);\n      return '<details class=\"person\"><summary><div class=\"tw\">' + APP.logo(r.team, 'sm') + '<div><div class=\"tn\">' + esc(t.manager || t.name) + '</div><div class=\"mg\">' + esc(t.manager ? t.name : '') + '</div></div></div>' +\n        '<div class=\"bal ' + cls + '\"><small>' + word + '</small> <b>' + (r.balance ? APP.money(Math.abs(r.balance)) : '$0') + '</b></div>' + chev() + '</summary>' +\n        '<div class=\"lines\">' + line('Entry Fee', -r.entry) + (r.keeper ? line('Keeper Fee', -r.keeper) : '') + line('Transaction Fees' + (r.moves ? ' (' + APP.plural(r.moves, 'move', 'moves') + ')' : ''), -(r.moveFees + r.tradeFees)) +\n        line('Paid In', r.paid) + line('Weekly High Scores', r.weekly) + line('Place Winnings', r.prizes) + '<div class=\"sum\"><span>Balance</span><span>' + APP.money(r.balance, true) + '</span></div></div></details>';\n    }).join('') + '</div>';\n    // Place winnings: what each place is worth (and who has it, once the season is over)\n    const pool = m.prizePool, br = b.bracket, label = s.league.champLabel || 'Championship';\n    const places = (pcts, who) => (pcts || []).map((p, i) => p ? '<div class=\"place\"><span class=\"p\">' + (i + 1) + '</span><span class=\"who' + (who[i] ? '' : ' tbd') + '\">' + esc(who[i] ? APP.team(who[i]).name : 'TBD') + '</span><span class=\"amt\">' + APP.money(pool * p / 100) + '</span></div>' : '').join('');\n    const champs = br && br.champion ? [br.champion, br.runnerUp, br.third] : [];\n    const pts = b.week.current == null ? b.teams.map(t => ({ id: t.id, v: seasonTotal(t.id) })).sort((x, y) => y.v - x.v).map(x => x.id) : [];\n    const cards = [[label, s.money.payouts.champion, champs], ['Total Points', s.money.payouts.points, pts]].filter(c => (c[1] || []).some(Boolean));\n    if (cards.length) html += APP.section('Place Winnings') + '<div class=\"payouts\">' + cards.map(c => '<div class=\"card\"><h3>' + esc(c[0]) + '</h3>' + places(c[1], c[2]) + '</div>').join('') + '</div>';\n    return html;\n  };\n\n  // ---- League History\n  APP.views.history = () => {\n    const b = APP.state.boot, s = APP.settings(), seasons = (b.history || []).slice().sort((x, y) => y.season - x.season), label = s.league.champLabel || 'Championship';\n    const earliest = seasons.length ? seasons[seasons.length - 1].season : '';\n    const about = [s.league.founded ? esc(s.league.name) + ' has been running since ' + s.league.founded + '.' : '',\n      earliest ? 'Stats here start in ' + earliest + (s.league.founded && s.league.founded < earliest ? ', the earliest season we still have records for.' : '.') : ''].filter(Boolean).join(' ');\n    let html = APP.title('League History') + (about ? '<p class=\"sub intro\">' + about + '</p>' : '');\n    if (APP.isCommish()) html += '<div class=\"btns\"><button class=\"btn gold\" data-act=\"histEdit\">Add a Season</button></div>';\n    if (!seasons.length) return html + '<div class=\"card empty\"><p><b>No seasons yet.</b></p><p class=\"sub\">Each season is added here when it’s over.</p></div>';\n    const titles = {};\n    seasons.forEach(x => {\n      const c = (x.champion || [])[0], p = (x.points || [])[0];\n      if (c && (c.manager || c.team)) (titles[c.manager || c.team] = titles[c.manager || c.team] || { sb: [], tp: [] }).sb.push(x.season);\n      if (p && (p.manager || p.team)) (titles[p.manager || p.team] = titles[p.manager || p.team] || { sb: [], tp: [] }).tp.push(x.season);\n    });\n    const board = Object.keys(titles).map(k => ({ name: k, sb: titles[k].sb, tp: titles[k].tp })).sort((x, y) => (y.sb.length - x.sb.length) || (y.tp.length - x.tp.length) || x.name.localeCompare(y.name));\n    // Titles: one line for each manager (championships, then total points titles), so nothing is stacked or uneven\n    const won = (list, gold) => list.length ? '<b' + (gold ? ' class=\"trophy\"' : '') + '>' + list.length + '</b> <span class=\"yrs\">(' + list.slice().sort().join(', ') + ')</span>' : '<span class=\"none\">–</span>';\n    html += APP.section('Titles Since ' + earliest, '', 'h3') + '<div class=\"card tbl-wrap\"><table class=\"tbl titles-tbl\"><thead><tr><th>Manager</th><th>' + esc(label + 's') + '</th><th>Total Points</th></tr></thead><tbody>' +\n      board.map(x => '<tr><td><div class=\"tn\">' + esc(x.name) + '</div></td><td>' + won(x.sb, true) + '</td><td>' + won(x.tp) + '</td></tr>').join('') + '</tbody></table></div>';\n    const li = (x) => '<li>' + esc(x.manager || x.team) + (x.points ? ' <span class=\"sub\">' + APP.pts(x.points) + '</span>' : '') + (x.manager && x.team ? '<span class=\"t\">' + esc(x.team) + '</span>' : '') + '</li>';\n    html += APP.section('Season by Season', '', 'h3') + '<div class=\"seasons\">' + seasons.map(x => '<div class=\"card season\"><div class=\"season-head\"><b>' + esc(x.season) + '</b><span class=\"sub\">' + (x.teams ? esc(x.teams) + ' Teams' : '') +\n      (APP.isCommish() ? ' <button class=\"link\" data-act=\"histEdit\" data-year=\"' + x.season + '\">Edit</button>' : '') + '</span></div>' +\n      '<div class=\"season-cols\"><div><h4>' + esc(label) + '</h4><ol>' + (x.champion || []).map(li).join('') + '</ol></div><div><h4>Total Points</h4><ol>' + (x.points || []).map(li).join('') + '</ol></div></div>' +\n      (x.note ? '<p class=\"sub\" style=\"margin:10px 0 0\">' + esc(x.note) + '</p>' : '') + '</div>').join('') + '</div>';\n    return html;\n  };\n  APP.actions.histEdit = (el) => {\n    const b = APP.state.boot, s = APP.settings(), year = Number(el.getAttribute('data-year')) || 0;\n    const h = (b.history || []).filter(x => Number(x.season) === year)[0] || { season: '', teams: b.teams.length, champion: [], points: [] };\n    const label = s.league.champLabel || 'Championship', place = ['1st', '2nd', '3rd'];\n    const rows = (key, withPts) => [0, 1, 2].map(i => { const x = (h[key] || [])[i] || {}; return '<div class=\"grid2\" style=\"grid-template-columns:' + (withPts ? '1fr 1fr 90px' : '1fr 1fr') + ';margin:0 0 8px\">' +\n      '<input class=\"input\" name=\"' + key + i + 't\" placeholder=\"' + place[i] + ': team\" value=\"' + esc(x.team || '') + '\" aria-label=\"' + place[i] + ' place team\"><input class=\"input\" name=\"' + key + i + 'm\" placeholder=\"Manager\" value=\"' + esc(x.manager || '') + '\" aria-label=\"' + place[i] + ' place manager\">' +\n      (withPts ? '<input class=\"input\" name=\"' + key + i + 'p\" inputmode=\"decimal\" placeholder=\"Points\" value=\"' + esc(x.points == null ? '' : x.points) + '\" aria-label=\"' + place[i] + ' place points\">' : '') + '</div>'; }).join('');\n    APP.dialog(year ? 'Edit ' + year : 'Add a Season', '<form data-form=\"histSave\"><input type=\"hidden\" name=\"old\" value=\"' + (year || '') + '\"><div class=\"grid2\"><label class=\"field\"><span>Season</span><input class=\"input\" name=\"season\" type=\"number\" min=\"1950\" max=\"2100\" required value=\"' + esc(h.season) + '\"></label>' +\n      '<label class=\"field\"><span>Teams</span><input class=\"input\" name=\"teams\" type=\"number\" min=\"2\" max=\"40\" value=\"' + esc(h.teams || '') + '\"></label></div>' +\n      '<div class=\"field\"><span>' + esc(label) + ' (1st, 2nd, 3rd)</span></div>' + rows('champion') + '<div class=\"field\"><span>Total Points (1st, 2nd, 3rd)</span></div>' + rows('points', true) +\n      '<label class=\"field\"><span>Note (optional)</span><input class=\"input\" name=\"note\" maxlength=\"300\" value=\"' + esc(h.note || '') + '\"></label>' +\n      '<div class=\"btns\"><button class=\"btn gold\" type=\"submit\">Save</button>' + (year ? '<button class=\"btn danger\" type=\"button\" data-act=\"histDelete\" data-year=\"' + year + '\">Remove This Season</button>' : '') + '</div></form>');\n  };\n  APP.forms.histSave = (f) => {\n    const d = APP.formData(f), pick = (key, withPts) => [0, 1, 2].map(i => ({ team: d[key + i + 't'], manager: d[key + i + 'm'], points: withPts ? d[key + i + 'p'] : null })).filter(x => x.team || x.manager);\n    const season = { season: d.season, teams: d.teams, champion: pick('champion'), points: pick('points', true), note: d.note };\n    const go = () => APP.run(f.querySelector('button[type=submit]'), 'historySave', { season }).then(() => APP.closeDialog()).catch(() => {});\n    if (d.old && Number(d.old) !== Number(d.season)) APP.api('historyDelete', { year: Number(d.old) }).then(go).catch(e => APP.toast(e.message)); else go();\n  };\n  APP.actions.histDelete = (el) => { const y = el.getAttribute('data-year'); APP.confirm('Remove ' + y + '?', 'The ' + y + ' season comes off League History.', 'Remove', true).then(yes => { if (yes) APP.run(null, 'historyDelete', { year: Number(y) }); }); };\n\n  // ---- League Rules: how the league works, written from its settings, and what every stat is worth\n  APP.views.rules = (part) => {\n    const b = APP.state.boot, s = APP.settings(), items = s.scoring.items || {};\n    const byGroup = {};\n    Object.keys(items).map(Number).sort((x, y) => x - y).forEach(id => { const name = (LH.scoring.STATS[id] || [])[1] || 'Other'; (byGroup[name] = byGroup[name] || []).push(id); });\n    const order = ['Passing', 'Rushing', 'Receiving', 'Kicking', 'Team Defense', 'Punting', 'Head Coach', 'Other'];\n    const val = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 4 });\n    // per-yard stats read better as \"1 point every 10 yards\"\n    const nice = (id, v) => (id === 3 || id === 24 || id === 42) && Math.abs(v) < 1 && v ? val(v) + ' (' + APP.plural(Math.round(1 / Math.abs(v)), 'yard', 'yards').replace(/^1 yard$/, 'each yard') + ' per point)' : val(v);\n    // ...and when a point takes a whole number of yards, they read like ESPN's own \"Every 25 Passing Yards\": \"Every 10 Rushing Yards, +1\"\n    const every = (id, v) => { const n = v ? 1 / Math.abs(v) : 0; return (id === 3 || id === 24 || id === 42) && n > 1 && Math.abs(n - Math.round(n)) < 1e-6 ? Math.round(n) : 0; };\n    const line = (id) => { const v = Number(items[id]), n = every(id, v); return '<tr><td>' + esc((n ? 'Every ' + n + ' ' : '') + LH.scoring.label(id)) + '</td><td class=\"num big\">' + (n ? val(v > 0 ? 1 : -1) : nice(id, v)) + '</td></tr>'; };\n    const tables = order.filter(g => byGroup[g]).map(g => APP.section(g, '', 'h3') + '<div class=\"card\"><table class=\"tbl\"><tbody>' + byGroup[g].map(line).join('') + '</tbody></table></div>').join('');\n    // the lineup in words, like \"QB, 2 RB, 2 WR/TE, FLEX, D/ST, and K\"\n    const spots = []; LH.settings.starterSlots(s).map(k => APP.slot(k)).forEach(k => { const last = spots[spots.length - 1]; if (last && last[0] === k) last[1]++; else spots.push([k, 1]); });\n    const roster = spots.map(x => (x[1] > 1 ? x[1] + ' ' : '') + x[0]);\n    const parts = {\n      rules: APP.section('How it Works') + '<div class=\"card rules-card\"><ul class=\"rules\">' + (b.rules || []).map(r => '<li>' + esc(r) + '</li>').join('') + '</ul></div>',\n      scoring: APP.section('Scoring', 'Points for each stat') + (tables || '<div class=\"card empty\"><p class=\"sub\">No scoring set yet.</p></div>'),\n      lineup: APP.section('Lineup') + '<div class=\"card rules-card\"><p style=\"margin:0\">' + esc(APP.and(roster)) + (s.roster.slots.BN ? ', plus ' + APP.plural(s.roster.slots.BN, 'bench spot', 'bench spots') : '') + (s.roster.slots.IR ? ' and ' + APP.plural(s.roster.slots.IR, 'IR spot', 'IR spots') : '') + '</p></div>'\n    };\n    part = parts[part] ? part : 'rules';\n    // a selector at the top, so nobody scrolls past one part to reach the next\n    return APP.title('League Rules') + '<div class=\"seg\" role=\"group\" aria-label=\"Choose a part\">' + [['rules', 'How it Works'], ['scoring', 'Scoring'], ['lineup', 'Lineup']]\n      .map(x => '<button type=\"button\" data-go=\"#rules/' + x[0] + '\" aria-pressed=\"' + (part === x[0]) + '\">' + x[1] + '</button>').join('') + '</div>' + parts[part];\n  };\n  APP.views.league = () => APP.views.rules();\n\n  // ---- More\n  APP.views.more = () => {\n    const b = APP.state.boot, s = APP.settings(), espn = APP.onEspn(), me = APP.state.me || {}, u = me.unread || {};\n    const n = (u.board || 0) + (u.dms || 0);\n    const items = [['#messages', 'Messages', n], espn ? null : ['#trades', 'Trades'], ['#draft', b.draft && b.draft.status === 'live' ? 'Draft (Live Now)' : 'Draft'],\n      s.keepers.max ? ['#keepers', 'Keepers'] : null, ['#activity', 'Activity'], b.money ? ['#money', 'Money'] : null, ['#history', 'League History'], ['#rules', 'League Rules'],\n      ['#settings', 'My Settings'], ['#install', 'Put the App on Your Phone'], APP.isCommish() ? ['#commish', 'Commissioner Tools'] : null].filter(Boolean);\n    return APP.title('More') + '<div class=\"card list\">' + items.map(i => '<a class=\"item two\" href=\"' + i[0] + '\"><div class=\"tn\">' + esc(i[1]) + (i[2] ? '<span class=\"dot\">' + i[2] + '</span>' : '') + '</div>' + APP.icon('chev', 'go') + '</a>').join('') + '</div>' +\n      '<p class=\"sub\" style=\"margin-top:12px\">Signed in as ' + esc(me.name || '') + '. <button class=\"link\" data-act=\"signOut\">Sign Out</button></p>';\n  };\n})();\n\n;\n/*\n * The app, part 9: the draft room. Who's on the clock with a countdown, the player list with search, your queue,\n * picks as they happen, the board, auctions (nominate and bid), and the commissioner's controls. While the draft is\n * live the screen checks for new picks every 2 seconds.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, DR = LH.draft;\n  const st = APP.state;\n  const load = () => APP.api('draft').then(r => { st.draft = r.draft; st.draftSkew = r.now ? r.now - Date.now() : 0; if (APP.route().name === 'draft') APP.render(); }).catch(e => APP.toast(e.message));\n  const loadPlayers = () => APP.api('draftPlayers').then(r => { st.dplayers = r.players; st.dranked = r.ranked; if (APP.route().name === 'draft') APP.render(); }).catch(() => {});\n  // Poll while the draft page is open and the draft is live; tick the clock every second\n  setInterval(() => {\n    if (APP.route().name !== 'draft' || document.hidden) return;\n    const d = st.draft;\n    if (d && (d.status === 'live')) { if (!st._dpoll || Date.now() - st._dpoll > 2000) { st._dpoll = Date.now(); load(); } }\n    const c = document.getElementById('dclock'); if (c && d) c.textContent = clock(d);\n  }, 1000);\n  const clock = (d) => {\n    const end = d.type === 'auction' ? (d.auction || {}).deadline : d.deadline;\n    if (!end) return d.status === 'live' ? 'No clock' : '';\n    const left = Math.max(0, Math.round((end - (Date.now() + (st.draftSkew || 0))) / 1000));\n    return Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');\n  };\n\n  APP.views.draft = (tab) => {\n    if (APP.onEspn()) return APP.title('Draft') + APP.espnNote('the draft happens');\n    if (st.draft === undefined) { load(); return APP.title('Draft') + '<div class=\"loading\"><span class=\"spin\"></span></div>'; }\n    if (!st.dplayers) loadPlayers();\n    const d = st.draft, s = APP.settings(), team = APP.myTeam(), commish = APP.isCommish();\n    if (!d) return APP.title('Draft') + '<div class=\"card form\">' + (s.draft.when ? 'The draft is ' + U.esc(U.when(s.draft.when, { date: true })) + '. ' : '') + 'The draft room opens once the commissioner sets it up.' + (commish ? '<div class=\"btns\"><button class=\"btn gold\" data-act=\"draftSetup\">Set Up the Draft</button></div>' : '') + '</div>';\n    const info = (id) => (st.dplayers || []).filter(p => p.id === Number(id))[0] || APP.player(id);\n    const over = d.status === 'done';\n    if (over && (!tab || tab === 'queue')) tab = 'picks';\n    const taken = DR.taken(d), cur = DR.current(d), mine = cur && cur.team === team;\n    const status = { setup: 'Ready to Start', live: 'Live', paused: 'Paused', done: 'Done' }[d.status];\n    let top = '<div class=\"card form\"><div class=\"kind\">' + status + ', ' + ({ snake: 'Snake', linear: 'Same Order Every Round', '3rr': 'Snake With a Third-Round Flip', auction: 'Auction' }[d.type]) + '</div>';\n    if (d.type === 'auction') {\n      const a = d.auction || {};\n      top += a.player ? '<div style=\"display:flex;justify-content:space-between;gap:10px;align-items:center\"><div><b class=\"big\">' + U.esc(info(a.player).n) + '</b><div class=\"muted\">High bid ' + U.money(a.bid) + ' by ' + U.esc(APP.team(a.bidder).name) + '</div></div><div class=\"clock\" id=\"dclock\">' + clock(d) + '</div></div>' +\n        (team && d.status === 'live' ? '<div class=\"btns\">' + [1, 5, 10].map(n => '<button class=\"btn\" data-act=\"dBid\" data-v=\"' + (a.bid + n) + '\">' + U.money(a.bid + n) + '</button>').join('') + '<button class=\"btn\" data-act=\"dBidAsk\">Other Amount</button></div><p class=\"muted small\">You can bid up to ' + U.money(DR.maxBid(d, team)) + '.</p>' : '') :\n        '<p>' + (d.status === 'live' ? U.esc(APP.team(DR.nominator(d)).name) + ' nominates next.' : '') + '</p>';\n    } else if (cur) {\n      top += '<div style=\"display:flex;justify-content:space-between;gap:10px;align-items:center\"><div>' + (mine ? '<b class=\"big\" style=\"color:var(--brand-text)\">You’re on the clock!</b>' : '<b class=\"big\">' + U.esc(APP.team(cur.team).name) + '</b><div class=\"muted\">is on the clock</div>') +\n        '<div class=\"muted\">Round ' + cur.round + ', pick ' + cur.slot + '</div></div>' + (d.status === 'live' ? '<div class=\"clock\" id=\"dclock\">' + clock(d) + '</div>' : '') + '</div>';\n    } else top += '<p>Every pick has been made. Rosters are set.</p>';\n    top += '</div>';\n    const ctl = commish && !over ? '<div class=\"btns\">' + (d.status === 'setup' || d.status === 'paused' ? '<button class=\"btn gold\" data-act=\"dCtl\" data-v=\"' + (d.status === 'setup' ? 'start' : 'resume') + '\">' + (d.status === 'setup' ? 'Start the Draft' : 'Resume') + '</button>' : '') +\n      (d.status === 'live' ? '<button class=\"btn\" data-act=\"dCtl\" data-v=\"pause\">Pause</button>' : '') + (d.picks.some(p => !p.keeper) ? '<button class=\"btn\" data-act=\"dCtl\" data-v=\"undo\">Undo the Last Pick</button>' : '') +\n      (d.status !== 'live' ? '<button class=\"btn\" data-act=\"draftSetup\">Change the Setup</button>' : '') + '</div>' : '';\n    const seg = '<div class=\"segs\"><div class=\"seg\">' + (over ? [['picks', 'Picks'], ['board', 'Board']] : [['', 'Players'], ['queue', 'My Queue'], ['picks', 'Picks'], ['board', 'Board']]).map(t => '<button data-go=\"#draft' + (t[0] ? '/' + t[0] : '') + '\" aria-pressed=\"' + ((tab || '') === t[0]) + '\">' + t[1] + '</button>').join('') + '</div></div>';\n    let body = '';\n    if (!tab) {\n      const f = st.dfilter || (st.dfilter = { q: '', pos: '' });\n      const list = (st.dplayers || []).filter(p => !taken[p.id] && (!f.pos || p.pos === f.pos) && (!f.q || p.n.toLowerCase().indexOf(f.q.toLowerCase()) > -1)).slice(0, 80);\n      const canPick = d.status === 'live' && (mine || (commish && s.draft.style === 'offline')) && d.type !== 'auction';\n      const canNom = d.status === 'live' && d.type === 'auction' && !d.auction.player && (DR.nominator(d) === team || commish);\n      body = '<form data-form=\"dsearch\" class=\"field\"><input class=\"input\" name=\"q\" placeholder=\"Search players\" value=\"' + U.esc(f.q) + '\"></form><div class=\"chips\">' + [['', 'All']].concat(LH.settings.POSITIONS.map(p => [p, APP.pos(p)])).map(c => '<button class=\"chip\" data-act=\"dPos\" data-v=\"' + c[0] + '\" aria-pressed=\"' + (f.pos === c[0]) + '\">' + U.esc(c[1]) + '</button>').join('') + '</div>' +\n        '<div class=\"rows\">' + list.map(p => '<div class=\"row\"><div class=\"grow\"><div class=\"name\">' + U.esc(p.n) + '</div><div class=\"sub\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.bye ? ', bye week ' + p.bye : '')) + '</div></div>' +\n          (canPick ? '<button class=\"btn sm gold\" data-act=\"dPick\" data-id=\"' + p.id + '\">Draft</button>' : canNom ? '<button class=\"btn sm gold\" data-act=\"dNom\" data-id=\"' + p.id + '\">Nominate</button>' : '') +\n          (team ? '<button class=\"btn sm\" data-act=\"dQueue\" data-id=\"' + p.id + '\">Queue</button>' : '') + '</div>').join('') + '</div>';\n    } else if (tab === 'queue') {\n      const q = (d.queues || {})[team] || [];\n      body = '<p class=\"sub\" style=\"margin:0 0 8px\">If your clock runs out, the app picks the first player here who’s still available.</p><div class=\"rows\">' + (q.filter(id => !taken[id]).map((id, i) => '<div class=\"row\"><b style=\"width:22px\">' + (i + 1) + '</b><div class=\"grow\"><div class=\"name\">' + U.esc(info(id).n) + '</div><div class=\"sub\">' + U.esc(APP.pos(info(id).pos) + ', ' + info(id).tm) + '</div></div><button class=\"btn sm\" data-act=\"dUnqueue\" data-id=\"' + id + '\">Remove</button></div>').join('') || '<div class=\"row muted\">Nobody in your queue yet. Tap Queue next to a player.</div>') + '</div>';\n    } else if (tab === 'picks') {\n      body = '<div class=\"rows\">' + d.picks.filter(p => p.player).slice().reverse().map(p => '<div class=\"row\"><span class=\"slot\">' + p.round + '.' + (p.n % d.order.length + 1) + '</span><div class=\"grow\"><div class=\"name\">' + U.esc(info(p.player).n) + (p.keeper ? ' <span class=\"tag info\">Keeper</span>' : '') + (p.auto ? ' <span class=\"tag info\">Auto</span>' : '') + '</div><div class=\"sub\">' + U.esc(APP.team(p.team).name) + (p.price ? ', ' + U.money(p.price) : '') + '</div></div></div>').join('') + '</div>';\n    } else if (tab === 'board') {\n      const cols = d.order.length;\n      let grid = '<div class=\"board\" style=\"grid-template-columns:repeat(' + cols + ',minmax(110px,1fr))\">' + d.order.map(t => '<div class=\"cell hd\">' + U.esc(APP.team(t).name) + '</div>').join('');\n      for (let r = 1; r <= d.rounds; r++) d.order.forEach(t => { const p = d.picks.filter(x => x.team === t && x.round === r)[0]; const now = cur && cur.team === t && cur.round === r; grid += '<div class=\"cell' + (now ? ' now' : '') + '\">' + (p && p.player ? '<b>' + U.esc(APP.short(info(p.player).n, info(p.player).pos)) + '</b><br><span class=\"muted\">' + U.esc(APP.pos(info(p.player).pos)) + '</span>' : '<span class=\"muted\">' + r + '</span>') + '</div>'; });\n      body = '<div class=\"scroll\">' + grid + '</div></div>';\n    }\n    return APP.title('Draft') + top + ctl + seg + body;\n  };\n  APP.forms.dsearch = (f) => { st.dfilter.q = f.q.value.trim(); APP.render(); };\n  APP.actions.dPos = (el) => { st.dfilter.pos = el.getAttribute('data-v'); APP.render(); };\n  const act = (a, body, ok) => APP.api(a, body).then(r => { if (r.draft) st.draft = r.draft; if (ok) APP.toast(ok); APP.render(); }).catch(e => APP.toast(e.message));\n  APP.actions.dPick = (el) => { const id = Number(el.getAttribute('data-id')), p = (st.dplayers || []).filter(x => x.id === id)[0], cur = DR.current(st.draft);\n    APP.confirm('Draft ' + p.n + '?', 'For ' + U.esc(APP.team(cur.team).name) + ', round ' + cur.round + '.', 'Draft Him').then(y => { if (y) act('draftPick', { team: cur.team, player: id, asCommish: cur.team !== APP.myTeam() }, 'Drafted ' + p.n + '.'); }); };\n  APP.actions.dQueue = (el) => { const team = APP.myTeam(), q = ((st.draft.queues || {})[team] || []).slice(); const id = Number(el.getAttribute('data-id')); if (q.indexOf(id) < 0) q.push(id); act('draftQueue', { team, ids: q }, 'Added to your queue.'); };\n  APP.actions.dUnqueue = (el) => { const team = APP.myTeam(); act('draftQueue', { team, ids: ((st.draft.queues || {})[team] || []).filter(x => x !== Number(el.getAttribute('data-id'))) }); };\n  APP.actions.dNom = (el) => { const id = Number(el.getAttribute('data-id')); const amt = prompt('Starting bid (dollars):', '1'); if (amt) act('draftNominate', { team: APP.myTeam(), player: id, bid: Number(amt), asCommish: DR.nominator(st.draft) !== APP.myTeam() }); };\n  APP.actions.dBid = (el) => act('draftBid', { team: APP.myTeam(), amount: Number(el.getAttribute('data-v')) });\n  APP.actions.dBidAsk = () => { const amt = prompt('Your bid (dollars):', String((st.draft.auction.bid || 0) + 1)); if (amt) act('draftBid', { team: APP.myTeam(), amount: Number(amt) }); };\n  APP.actions.dCtl = (el) => act('draftControl', { action: el.getAttribute('data-v') }, { start: 'The draft has started.', pause: 'Paused.', resume: 'Back on.', undo: 'The last pick was undone.' }[el.getAttribute('data-v')]);\n  // Setting up: the order (drag-free: move teams up), then start\n  APP.actions.draftSetup = () => {\n    const b = APP.state.boot, order = (st.draft && st.draft.order) || b.teams.map(t => t.id);\n    st.dorder = order.slice();\n    const draw = () => APP.dialog('Set Up the Draft', '<p class=\"muted\">The pick order for round 1. Use the arrows to move a team up. The draft type, clock, and keepers are in Commissioner Tools, Draft & Keepers.</p><div class=\"rows\">' +\n      st.dorder.map((t, i) => '<div class=\"row\"><b style=\"width:22px\">' + (i + 1) + '</b><div class=\"grow\">' + U.esc(APP.team(t).name) + '</div>' + (i ? '<button class=\"iconbtn\" data-act=\"dOrderUp\" data-i=\"' + i + '\" aria-label=\"Move up\">' + APP.icon('up') + '</button>' : '') + '</div>').join('') +\n      '</div><div class=\"btns\"><button class=\"btn\" data-act=\"dShuffle\">Shuffle</button><button class=\"btn gold\" data-act=\"dSave\">Save the Order</button></div>', { noFocus: true });\n    APP.actions.dOrderUp = (el) => { const i = Number(el.getAttribute('data-i')); st.dorder.splice(i - 1, 0, st.dorder.splice(i, 1)[0]); draw(); };\n    APP.actions.dShuffle = () => { st.dorder = U.shuffle(st.dorder); draw(); };\n    APP.actions.dSave = () => { APP.closeDialog(); act('draftSetup', { order: st.dorder }, 'The draft is set up.'); };\n    draw();\n  };\n})();\n\n;\n/*\n * The app, part 9: Messages. The league's message board (posts and replies, everyone in the league sees them) and\n * direct messages between teams. Each person picks in My Settings whether they hear about new ones on their phone\n * (or by email). Messages only ever come from the league to people who are signed in.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;\n  const st = APP.state;\n  const tabs = (cur) => '<div class=\"segs\"><div class=\"seg\" role=\"group\" aria-label=\"Messages\"><button type=\"button\" data-go=\"#messages\" aria-pressed=\"' + (cur === 'board') + '\">Message Board</button>' +\n    '<button type=\"button\" data-go=\"#messages/dm\" aria-pressed=\"' + (cur === 'dm') + '\">Direct Messages' + (((st.me || {}).unread || {}).dms ? '<span class=\"dot\">' + st.me.unread.dms + '</span>' : '') + '</button></div></div>';\n  const face = (team) => team && team !== 'c' ? APP.logo(team, 'sm') : '<span class=\"tl sm tlx\" aria-hidden=\"true\">C</span>';\n  const canDelete = (m) => m.by === (st.me || {}).id || APP.isCommish();\n  const del = (m) => canDelete(m) ? '<button class=\"link small\" data-act=\"msgDelete\" data-id=\"' + esc(m.id) + '\">Delete</button>' : '';\n  // Who wrote it: the same row as everywhere else (logo, the name over the team and when), with Delete at the right\n  const head = (m, isNew) => '<div class=\"post-h\">' + face(m.team) + '<div class=\"who\"><div class=\"tn\">' + esc(m.who.name) + (isNew ? ' <span class=\"unread\" aria-label=\"New\"></span>' : '') + '</div>' +\n    '<div class=\"mg\">' + esc([m.who.team === 'c' ? 'Commissioner' : m.who.team ? APP.team(m.who.team).name : '', APP.ago(m.at)].filter(Boolean).join(', ')) + '</div></div>' + del(m) + '</div>';\n  // links in messages are clickable; everything else is plain text\n  const text = (t) => esc(t).replace(/(https?:\\/\\/[^\\s<]+)/g, '<a href=\"$1\" target=\"_blank\" rel=\"noopener\">$1</a>');\n  const compose = (form, placeholder, extra) => '<form class=\"compose\" data-form=\"' + form + '\">' + (extra || '') + '<textarea class=\"input\" name=\"text\" rows=\"2\" maxlength=\"2000\" placeholder=\"' + esc(placeholder) + '\" aria-label=\"' + esc(placeholder) + '\" required></textarea>' +\n    '<button class=\"btn gold\" type=\"submit\">' + APP.icon('send') + 'Send</button></form>';\n  // While a messages page is open it checks for new ones every 20 seconds\n  const poll = () => { clearTimeout(st._msgPoll); st._msgPoll = setTimeout(() => { if (APP.route().name !== 'messages') return; if (document.hidden) poll(); else load(true); }, 20000); };\n  const load = (quiet) => {\n    const r = APP.route(), dm = r.args[0] === 'dm' && r.args[1];\n    st._msgAt = Date.now(); st._msgFor = location.hash;\n    const done = () => { poll(); if (APP.route().name === 'messages' && !(document.activeElement && document.activeElement.tagName === 'TEXTAREA' && document.activeElement.value)) APP.render(); };\n    if (dm) return APP.api('dm', { with: dm }).then(res => { (st.dms = st.dms || {})[dm] = res.msgs; if (st.me && st.me.unread && st.msgs) { const c = (st.msgs.convos || []).filter(x => x.with === dm)[0]; if (c) { st.me.unread.dms = Math.max(0, (st.me.unread.dms || 0) - c.unread); c.unread = 0; } } }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);\n    return APP.api('msgs', { read: r.args[0] !== 'dm' }).then(res => { st.msgs = res; if (st.me && st.me.unread && r.args[0] !== 'dm') st.me.unread.board = 0; }).catch(e => { if (!quiet) APP.toast(e.message); }).then(done);\n  };\n\n  APP.views.messages = (part, other) => {\n    if (st._msgFor !== location.hash || Date.now() - (st._msgAt || 0) > 15000) { st._msgFor = location.hash; st._msgAt = Date.now(); setTimeout(() => load(), 0); }\n    if (part === 'dm' && other) return APP.views.dmThread(other);\n    if (part === 'dm') return APP.views.dmList();\n    const m = st.msgs;\n    let html = APP.title('Messages') + tabs('board') +\n      '<div class=\"card\">' + compose('postBoard', 'Message the whole league') + '</div>';\n    if (!m) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading messages…</div>';\n    if (!m.board.length) return html + '<div class=\"card empty\" style=\"margin-top:12px\"><p><b>No posts yet.</b></p><p class=\"sub\">Be the first to say something.</p></div>';\n    const open = st.replyTo || '';\n    html += '<div class=\"card\" style=\"margin-top:12px\">' + m.board.map(p => {\n      const isNew = p.at > (m.boardRead || 0) && p.by !== st.me.id;\n      return '<div class=\"post\">' + head(p, isNew) + '<p class=\"txt\">' + text(p.text) + '</p>' +\n        ((p.replies || []).length ? '<div class=\"replies\">' + p.replies.map(x => '<div class=\"reply\">' + head(x) + '<p class=\"txt\">' + text(x.text) + '</p></div>').join('') + '</div>' : '') +\n        (open === p.id ? compose('postReply', 'Reply', '<input type=\"hidden\" name=\"reply\" value=\"' + esc(p.id) + '\">') : '<div class=\"post-r\"><button class=\"link small\" data-act=\"replyTo\" data-id=\"' + esc(p.id) + '\">Reply</button></div>') + '</div>';\n    }).join('') + '</div>';\n    return html;\n  };\n  APP.views.dmList = () => {\n    const m = st.msgs, mine = m && m.me, b = APP.state.boot;\n    let html = APP.title('Messages') + tabs('dm');\n    if (!m) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading messages…</div>';\n    if (!mine) return html + '<div class=\"card empty\"><p class=\"sub\">You need a team to send direct messages.</p></div>';\n    const others = b.teams.filter(t => t.id !== mine);\n    html += '<form class=\"card form\" data-form=\"dmNew\"><label class=\"field\" style=\"margin:0 0 10px\"><span>Message a team (only the two teams see it)</span><select class=\"input\" name=\"to\" required><option value=\"\">Pick a team</option>' +\n      others.map(t => '<option value=\"' + esc(t.id) + '\">' + esc(t.name + (t.manager ? ' (' + t.manager + ')' : '')) + '</option>').join('') + (mine !== 'c' ? '<option value=\"c\">The commissioner</option>' : '') + '</select></label><button class=\"btn gold\" type=\"submit\">Start a Message</button></form>';\n    if (!m.convos.length) return html + '<div class=\"card empty\"><p class=\"sub\">No direct messages yet.</p></div>';\n    return html + '<div class=\"card list\">' + m.convos.map(c => '<a class=\"item\" href=\"#messages/dm/' + esc(c.with) + '\">' + face(c.with) + '<div><div class=\"tn\">' + esc(c.with === 'c' ? 'Commissioner' : APP.team(c.with).name) + (c.unread ? '<span class=\"dot\">' + c.unread + '</span>' : '') + '</div>' +\n      '<div class=\"t2\">' + (c.last.mine ? 'You: ' : '') + esc(c.last.text) + '</div></div><div class=\"small muted right\">' + esc(APP.ago(c.last.at)) + '</div></a>').join('') + '</div>';\n  };\n  APP.views.dmThread = (other) => {\n    const list = (st.dms || {})[other], name = other === 'c' ? 'The Commissioner' : APP.team(other).name;\n    APP.state.title = name;\n    let html = APP.back('#messages/dm', 'Direct Messages') + APP.head(other !== 'c' ? APP.logo(other, 'md') : '<span class=\"tl md tlx\" aria-hidden=\"true\">C</span>', name, other !== 'c' ? APP.team(other).manager : '');\n    html += '<div class=\"card\">';\n    if (!list) html += '<div class=\"loading\" style=\"padding:20px 16px\"><span class=\"spin\"></span>Loading…</div>';\n    else if (!list.length) html += '<div class=\"empty\"><p class=\"sub\">No messages yet.</p></div>';\n    else html += '<div class=\"bubbles\">' + list.map(x => '<div class=\"bub' + (x.mine ? ' me' : '') + '\">' + text(x.text) + '<small>' + (x.mine ? '' : esc(x.who.name) + ', ') + esc(APP.ago(x.at)) + (x.mine ? ' <button class=\"link small\" style=\"color:inherit\" data-act=\"msgDelete\" data-id=\"' + esc(x.id) + '\">Delete</button>' : '') + '</small></div>').join('') + '</div>';\n    html += compose('postDm', 'Message', '<input type=\"hidden\" name=\"to\" value=\"' + esc(other) + '\">') + '</div>';\n    APP.onScreen(() => { const bs = document.querySelector('.bubbles'); if (bs && !st._dmScrolled) { st._dmScrolled = true; window.scrollTo(0, document.body.scrollHeight); } });\n    return html;\n  };\n  const send = (f, body) => {\n    const btn = f.querySelector('button[type=submit]');\n    body.text = f.text.value;\n    return APP.run(btn, 'post', body, false).then(() => { f.reset(); st.replyTo = ''; st._dmScrolled = false; return load(true); }).catch(() => {});\n  };\n  APP.forms.postBoard = (f) => send(f, {});\n  APP.forms.postReply = (f) => send(f, { reply: f.reply.value });\n  APP.forms.postDm = (f) => send(f, { to: f.to.value });\n  APP.forms.dmNew = (f) => { if (f.to.value) APP.go('#messages/dm/' + encodeURIComponent(f.to.value)); };\n  APP.actions.replyTo = (el) => { st.replyTo = el.getAttribute('data-id'); APP.render(); const t = document.querySelector('form[data-form=\"postReply\"] textarea'); if (t) t.focus(); };\n  APP.actions.msgDelete = (el) => APP.confirm('Delete This Message?', 'It’s removed for everyone.', 'Delete', true).then(yes => { if (yes) APP.api('msgDelete', { id: el.getAttribute('data-id') }).then(() => { APP.toast('Deleted.'); return load(true); }).catch(e => APP.toast(e.message)); });\n  // Ctrl or Command + Enter sends\n  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.matches && e.target.matches('.compose textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });\n})();\n\n;\n/*\n * The app, part 10: Keepers. This season's keepers (with each one's tag and fee, like the league site), what each of\n * your players would cost to keep next season, and picking your keeper once the season is over. The commissioner\n * sees everyone's picks, can set any team's, and closes picking before the draft.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, esc = U.esc;\n  const st = APP.state;\n  const load = () => APP.api('keepers').then(r => { st.keep = r; st.keepAt = Date.now(); }).catch(e => { st.keep = { error: e.message }; }).then(() => { if (APP.route().name === 'keepers') APP.render(); });\n  const tag = (p) => p.tag === 'UD' ? 'UD' : p.tag;\n  const feeText = (p) => APP.settings().money.enabled ? (p.fee ? APP.money(p.fee) : 'Free') : (p.round ? 'Round ' + p.round : 'Extra');\n  const tagHelp = (s) => 'K: kept this season (counts as round 1). R1 to R' + Math.max(5, (s.money.keeperFees || []).length) + ': the round he was drafted this season. UD: not drafted.';\n\n  APP.views.keepers = () => {\n    const s = APP.settings(), b = APP.state.boot, k = st.keep;\n    if (!k || Date.now() - (st.keepAt || 0) > 60000) { if (!st.keepLoading) { st.keepLoading = true; setTimeout(() => load().then(() => { st.keepLoading = false; }), 0); } }\n    let html = APP.title('Keepers', s.keepers.max ? (s.keepers.max === 1 ? 'Each team keeps 1 player' : 'Each team keeps up to ' + s.keepers.max + ' players') : 'This league doesn’t have keepers');\n    if (!k) return html + '<div class=\"loading\"><span class=\"spin\"></span>Loading keepers…</div>';\n    if (k.error) return html + '<div class=\"err\">' + esc(k.error) + '</div>';\n    // One row design for every list on this page: the name over a smaller line, and what it costs at the right\n    const fee = (p) => s.money.enabled ? (p.fee ? 'Fee <b>' + APP.money(p.fee) + '</b>' : '<b>Free</b>') : '<b>' + (p.round ? 'Round ' + p.round : 'No Pick') + '</b>';\n    const teamRow = (team, p) => '<div class=\"kr\">' + APP.logo(team, 'sm') + '<div class=\"who\"><div class=\"tn\">' + esc(APP.team(team).name) + '</div>' + (APP.mgr(team) || '<div class=\"mg\">\\u00a0</div>') + '</div>' +\n      '<div class=\"kr-v\"><div class=\"kp\">' + (p ? esc(APP.short(p.n, p.pos)) + ' (' + esc(tag(p)) + ')' : 'None') + '</div><div class=\"kf\">' + (p ? fee(p) : '\\u00a0') + '</div></div></div>';\n    const list = (rows) => '<div class=\"card klist\">' + rows + '</div>';\n    const teams = b.teams.slice().sort((x, y) => x.name.localeCompare(y.name));\n    // Next season: what each of my players would cost, and my pick once picking is open\n    const my = APP.myTeam(), mine = (k.mine || {})[my] || [], picked = ((k.picks || {})[my] || []).map(p => p.id);\n    html += APP.section(k.next + ' Keepers', k.open ? 'Pick yours (you can change it until picking closes)' : k.locked ? 'Picking is closed' : 'Picking opens when the ' + k.season + ' season ends');\n    if (!k.haveRounds) html += '<div class=\"notice\">This season’s draft rounds aren’t in the app yet, so every player shows as undrafted for now.</div>';\n    if (my && mine.length) {\n      html += list(mine.map(p => {\n        const blocked = s.keepers.noRepeat && p.keptBy === my, on = picked.indexOf(p.id) > -1;\n        return '<label class=\"kr np' + (k.open ? ' pick' : '') + (on ? ' on' : '') + '\"><div class=\"who\"><div class=\"tn\">' + esc(p.n) + ' (' + esc(tag(p)) + ')</div><div class=\"mg\">' + esc([APP.pos(p.pos), p.tm].filter(Boolean).join(', ')) + (blocked ? ', you kept him this season' : '') + '</div></div>' +\n          '<div class=\"kr-v\"><div class=\"kf\">' + fee(p) + '</div></div>' + (k.open ? '<input type=\"checkbox\" data-change=\"keepPick\" data-id=\"' + p.id + '\"' + (on ? ' checked' : '') + (blocked ? ' disabled' : '') + ' aria-label=\"Keep ' + esc(p.n) + '\">' : '') + '</label>';\n      }).join('')) + '<p class=\"sub\" style=\"margin:8px 0 0\">' + esc(tagHelp(s)) + '</p>';\n    } else if (my) html += '<div class=\"card empty\"><p class=\"sub\">Nobody on your roster right now.</p></div>';\n    if (!k.hidden && Object.keys(k.picks || {}).length) html += APP.section('Everyone’s ' + k.next + ' Keepers', '', 'h3') + list(teams.map(t => { const got = (k.picks || {})[t.id] || []; return got.length ? got.map(p => teamRow(t.id, p)).join('') : teamRow(t.id, null); }).join(''));\n    else if (k.hidden && k.open) html += '<p class=\"sub\" style=\"margin:8px 0 0\">Everyone’s keepers show here once picking closes.</p>';\n    if (APP.isCommish()) html += '<div class=\"btns\">' + (k.locked ? '<button class=\"btn\" data-act=\"keepLock\" data-v=\"0\">Open Keeper Picks Again</button>' : '<button class=\"btn\" data-act=\"keepLock\" data-v=\"1\">Close Keeper Picks</button>') + '<button class=\"btn\" data-act=\"keepSet\">Set a Team’s Keeper</button></div>';\n    // This season's keepers (from the draft)\n    if ((k.current || []).length || k.haveRounds) {\n      const byTeam = {}; (k.current || []).forEach(x => { (byTeam[x.team] = byTeam[x.team] || []).push(x.player); });\n      html += APP.section(k.season + ' Keepers', 'From this season’s draft') + list(teams.map(t => (byTeam[t.id] || [null]).map(p => teamRow(t.id, p)).join('')).join(''));\n    }\n    return html;\n  };\n  APP.actions.keepPick = (el) => {\n    const k = st.keep, my = APP.myTeam(), s = APP.settings(), id = Number(el.getAttribute('data-id'));\n    let list = ((k.picks || {})[my] || []).map(p => p.id).filter(x => x !== id);\n    if (el.checked) list.push(id);\n    if (list.length > s.keepers.max) { if (s.keepers.max === 1) list = [id]; else { el.checked = false; return APP.toast('You can keep ' + APP.plural(s.keepers.max, 'player', 'players') + ' at most.'); } }\n    APP.api('keeperPick', { team: my, players: list }).then(r => { APP.toast(r.message); return load(); }).catch(e => { APP.toast(e.message); load(); });\n  };\n  APP.actions.keepLock = (el) => APP.run(el, 'keeperLock', { locked: el.getAttribute('data-v') === '1' }).then(load).catch(() => {});\n  APP.actions.keepSet = () => {\n    const b = APP.state.boot, k = st.keep || {};\n    APP.dialog('Set a Team’s Keeper', '<form data-form=\"keepSet\"><label class=\"field\"><span>Team</span><select class=\"input\" name=\"team\" data-change=\"keepSetTeam\" required><option value=\"\">Pick a team</option>' + b.teams.map(t => '<option value=\"' + esc(t.id) + '\">' + esc(t.name) + '</option>').join('') + '</select></label><div id=\"keepSetList\"></div><button class=\"btn gold block\" type=\"submit\">Save</button></form>');\n  };\n  APP.actions.keepSetTeam = (el) => {\n    const k = st.keep || {}, list = (k.mine || {})[el.value] || [], picked = (((k.picks || {})[el.value]) || []).map(p => p.id);\n    document.getElementById('keepSetList').innerHTML = list.length ? '<div class=\"field\"><span>Keep</span></div>' + list.map(p => '<label class=\"check\"><input type=\"checkbox\" name=\"p' + p.id + '\" value=\"' + p.id + '\"' + (picked.indexOf(p.id) > -1 ? ' checked' : '') + '><span>' + esc(p.n + ' (' + tag(p) + ', ' + feeText(p) + ')') + '</span></label>').join('') : '<p class=\"muted\">Nobody on that roster.</p>';\n  };\n  APP.forms.keepSet = (f) => {\n    const team = f.team.value, players = Array.from(f.querySelectorAll('input[type=checkbox]:checked')).map(x => Number(x.value));\n    APP.api('keeperPick', { team, players }).then(r => { APP.toast(r.message); APP.closeDialog(); return load(); }).catch(e => APP.toast(e.message));\n  };\n})();\n\n;\n/*\n * The app, part 8: getting in and your settings. Signing in, joining with an invite link, forgotten passwords,\n * creating the league the first time, your own settings (name, password, team name and logo, light/dark, text size,\n * notifications) and how to put the app on your phone's home screen.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, B = LH.brand;\n  const field = (name, label, type, extra) => '<label class=\"field\"><span>' + label + '</span><input class=\"input\" name=\"' + name + '\" type=\"' + (type || 'text') + '\"' + (extra || '') + '></label>';\n\n  APP.views.connect = () => APP.title('Welcome') + '<p class=\"sub intro\">This app isn’t connected to a league yet. Open the link your commissioner sent you.</p>' +\n    ((APP.C.product || {}).docsUrl ? '<div class=\"card form\"><p><b>Starting a league?</b> It’s free and takes about 10 minutes with a Google account.</p><a class=\"btn gold\" href=\"' + U.esc(APP.C.product.docsUrl) + '\">How to Set it Up</a></div>' : '');\n  APP.views.login = () => {\n    if (APP.param('join')) return APP.views.join(APP.param('join'));\n    return APP.title('Sign In') + '<p class=\"sub intro\">Use the username and password you made. New here? Open the invite link from your commissioner.</p>' +\n      '<form data-form=\"login\" class=\"card form\">' + field('login', 'Username or email', 'text', ' autocomplete=\"username\" autocapitalize=\"none\" required') + field('password', 'Password', 'password', ' autocomplete=\"current-password\" required') +\n      '<label class=\"check\"><input type=\"checkbox\" name=\"keep\" value=\"1\" checked><span>Keep me signed in on this device<small>Turn this off on a shared or public computer.</small></span></label>' +\n      '<button class=\"btn gold block\" type=\"submit\">Sign In</button></form><p><a class=\"link\" href=\"#forgot\">Forgot your password?</a></p>';\n  };\n  APP.forms.login = (f) => { const btn = f.querySelector('button'), d = APP.formData(f); btn.disabled = true; APP.api('login', { login: d.login, password: d.password }).then(r => { APP.signedIn(r, !!d.keep); APP.refresh(); APP.go('#home'); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };\n  APP.views.join = (code) => {\n    code = code || APP.route().args[0] || APP.param('join');\n    if (!APP.state.joinTeam && !APP.state.joinAsked) { APP.state.joinAsked = true; APP.api('invitedTeam', { code }).then(r => { APP.state.joinTeam = r.team; APP.render(); }).catch(e => { APP.state.joinTeam = '!' + e.message; APP.render(); }); }\n    const t = APP.state.joinTeam || '';\n    if (t[0] === '!') return APP.title('Join the League') + '<div class=\"err\">' + U.esc(t.slice(1)) + '</div>';\n    return APP.title('Join the League') + '<p class=\"sub intro\">' + (t ? 'You’re taking over <b>' + U.esc(t) + '</b>. ' : '') + 'Make a login you’ll remember.</p><form data-form=\"join\" class=\"card form\"><input type=\"hidden\" name=\"code\" value=\"' + U.esc(code) + '\">' +\n      field('name', 'Your name', 'text', ' autocomplete=\"name\" required') + field('username', 'Pick a username', 'text', ' autocomplete=\"username\" autocapitalize=\"none\" required minlength=\"3\"') +\n      field('password', 'Pick a password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') +\n      '<label class=\"field\"><span>Email (optional)</span><input class=\"input\" name=\"email\" type=\"email\" autocomplete=\"email\"><small>Only used for a forgotten password and the emails you choose.</small></label>' +\n      '<button class=\"btn gold block\" type=\"submit\">Join</button></form>';\n  };\n  APP.forms.join = (f) => { const btn = f.querySelector('button'); btn.disabled = true; APP.api('join', APP.formData(f)).then(r => { APP.signedIn(r); APP.cleanUrl('#home'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };\n  APP.views.forgot = () => APP.state.resetFor ?\n    APP.title('Reset Your Password') + '<p class=\"sub intro\">Type the 6-digit code from the email and a new password.</p><form data-form=\"reset\" class=\"card form\"><input type=\"hidden\" name=\"login\" value=\"' + U.esc(APP.state.resetFor) + '\">' + field('code', 'Code', 'text', ' inputmode=\"numeric\" required') + field('password', 'New password', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold block\" type=\"submit\">Save and Sign In</button></form>' :\n    APP.title('Forgot Your Password?') + '<p class=\"sub intro\">If your account has an email address, we’ll send you a code. If not, your commissioner can give you a temporary password.</p><form data-form=\"forgot\" class=\"card form\">' + field('login', 'Username or email', 'text', ' autocapitalize=\"none\" required') + '<button class=\"btn gold block\" type=\"submit\">Send Me a Code</button></form><p><a class=\"link\" href=\"#login\">Back to Sign In</a></p>';\n  APP.forms.forgot = (f) => APP.api('forgot', APP.formData(f)).then(r => { APP.toast(r.message); if (/on its way/.test(r.message)) { APP.state.resetFor = f.login.value; APP.render(); } }).catch(e => APP.toast(e.message));\n  APP.forms.reset = (f) => APP.api('reset', APP.formData(f)).then(r => { APP.signedIn(r); APP.state.resetFor = null; APP.refresh(); APP.go('#home'); }).catch(e => APP.toast(e.message));\n  APP.views.mustChange = () => APP.title('Pick a New Password') + '<p class=\"sub intro\">You signed in with a temporary password. Pick one only you know.</p><form data-form=\"newpw\" class=\"card form\">' + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold block\" type=\"submit\">Save</button></form>';\n  APP.forms.newpw = (f) => APP.api('password', { password: f.password.value }).then(() => { APP.state.me.mustChange = false; APP.save('me', APP.state.me); APP.toast('Saved.'); APP.render(); }).catch(e => APP.toast(e.message));\n  APP.actions.signOut = () => { APP.api('logout').catch(() => {}); APP.signedOut(); APP.go('#login'); };\n\n  // ---- Creating the league (the link from the spreadsheet's League menu)\n  APP.views.setup = (code) => {\n    const P = (APP.C.product || {});\n    if (!APP.state.setupInfo) { APP.api('setupCheck', { code }).then(r => { APP.state.setupInfo = r; APP.render(); }).catch(e => { APP.state.setupInfo = { error: e.message }; APP.render(); }); return '<div class=\"loading\"><span class=\"spin\"></span>Checking the setup link…</div>'; }\n    const i = APP.state.setupInfo;\n    if (i.error) return APP.title('Set Up') + '<div class=\"err\">' + U.esc(i.error) + '</div>' + (/reach the league|isn.t connected/.test(i.error) ? APP.views.apiFix() : '');\n    if (i.ready) return APP.title('All Set') + '<p class=\"sub intro\">This league is already created.</p><a class=\"btn gold\" href=\"' + location.pathname + '#login\">Sign In</a>';\n    if (!i.codeOk) return APP.title('Set Up') + '<div class=\"err\">This setup link has expired. In the spreadsheet, click League, then Set Up, to make a new one.</div>';\n    return APP.title('Create Your League') + '<p class=\"sub intro\">Just the basics. Everything else (rules, scoring, teams, and managers) is in Commissioner Tools afterward.</p><form data-form=\"setup\" class=\"card form\"><input type=\"hidden\" name=\"code\" value=\"' + U.esc(code) + '\">' +\n      '<label class=\"field\"><span>League name</span><input class=\"input\" name=\"leagueName\" value=\"' + U.esc(((P.defaults || {})['league.name']) || '') + '\" required maxlength=\"40\"></label>' +\n      '<label class=\"field\"><span>Number of teams</span><input class=\"input\" name=\"teams\" type=\"number\" min=\"2\" max=\"20\" value=\"12\" required></label>' +\n      '<div class=\"field\"><span>Where does your league play?</span>' + [['standalone', 'Right here, in this app', 'The draft, lineups, pickups, waivers, and trades all happen in this app. Nobody needs an ESPN account.'], ['espn', 'On ESPN, with this app alongside', 'Keep playing on ESPN. This app copies your ESPN league and adds live scores, win chances, money, history, and more.']]\n        .map(o => '<label class=\"choice\"><input type=\"radio\" name=\"mode\" value=\"' + o[0] + '\" required' + ((((P.defaults || {})['league.mode']) || '') === o[0] ? ' checked' : '') + '>' + o[1] + '<small>' + o[2] + '</small></label>').join('') + '</div>' +\n      '<label class=\"field\"><span>Start from</span><select class=\"input\" name=\"preset\">' + (i.presets || []).map(p => '<option value=\"' + p.id + '\">' + U.esc(p.label) + '</option>').join('') + '</select><small>You can change every rule afterward.</small></label>' +\n      '<h3>You, the Commissioner</h3>' + field('name', 'Your name', 'text', ' required autocomplete=\"name\"') + field('username', 'Pick a username', 'text', ' required minlength=\"3\" autocapitalize=\"none\" autocomplete=\"username\"') +\n      field('password', 'Pick a password (at least 6 characters)', 'password', ' required minlength=\"6\" autocomplete=\"new-password\"') + field('email', 'Email (for password resets)', 'email', ' autocomplete=\"email\"') +\n      '<button class=\"btn gold block\" type=\"submit\">Create the League</button></form>';\n  };\n  // When the link's Google address doesn't answer: paste the web app address (the one that ends in /exec)\n  APP.views.apiFix = () => '<form data-form=\"apiFix\" class=\"card form\"><p><b>Let’s fix the league’s Google address.</b> In Apps Script, click <b>Deploy</b>, then <b>Manage deployments</b>, and copy the <b>Web app</b> URL (it ends in <b>/exec</b>). Make sure “Who has access” says <b>Anyone</b>.</p>' +\n    '<label class=\"field\"><span>Web app URL</span><input class=\"input\" name=\"api\" placeholder=\"https://script.google.com/macros/s/…/exec\" autocapitalize=\"none\" autocomplete=\"off\" required></label><button class=\"btn gold block\" type=\"submit\">Try Again</button></form>';\n  APP.forms.apiFix = (f) => {\n    const u = f.api.value.trim();\n    if (!/^https:\\/\\/script\\.google\\.com\\/.+\\/exec$/.test(u)) return APP.toast('That should start with https://script.google.com/ and end with /exec.');\n    if (APP.C.api) return APP.toast('This app already has its Google address built in. Tell whoever set it up.');\n    APP.save('api', u); APP.state.setupInfo = null; APP.state.err = ''; APP.render(); APP.refresh(true);\n  };\n  APP.forms.setup = (f) => {\n    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;\n    const d = APP.formData(f); d.appUrl = APP.homeUrl();\n    APP.api('setup', d).then(r => { APP.signedIn(r); APP.state.setupInfo = null; APP.cleanUrl(d.mode === 'espn' ? '#commish/espn' : '#commish'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; });\n  };\n\n  // ---- My settings\n  APP.views.settings = () => {\n    const me = APP.state.me, team = APP.myTeam(), b = APP.state.boot, s = APP.settings(), p = APP.prefs(), np = me.prefs || {};\n    const kinds = [['trades', 'Trade offers and results'], ['waivers', 'My waiver claim results'], ['lineup', 'A starter of mine is out or on a bye'], ['draft', 'My draft pick is up'], ['weekly', 'Weekly summary'], ['news', 'Announcements from the commissioner'], ['dms', 'Direct messages to my team'], ['board', 'Message board posts and replies'], ['league', 'Every move anyone makes']];\n    const dflt = { trades: [1, 1], waivers: [1, 1], lineup: [1, 1], draft: [0, 1], weekly: [1, 0], news: [1, 1], dms: [1, 1], board: [0, 1], league: [0, 0] };\n    const on = (ch, k) => { const v = (np[ch] || {})[k]; return v == null ? !!dflt[k][ch === 'email' ? 0 : 1] : !!v; };\n    const pushOn = !!(np.push && np.push.on);\n    const look = APP.section('Text Size and Look') + '<div class=\"card form\"><div class=\"field\"><span>Text size</span><div class=\"seg\">' + [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']].map(o => '<button type=\"button\" data-act=\"setSize\" data-v=\"' + o[0] + '\" aria-pressed=\"' + ((p.textSize || s.brand.textSize || 'normal') === o[0]) + '\">' + o[1] + '</button>').join('') + '</div><small>Changes the text size on this device only.</small></div>' +\n      '<div class=\"field\"><span>Light or dark</span><div class=\"seg\">' + [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(o => '<button type=\"button\" data-act=\"setTheme\" data-v=\"' + o[0] + '\" aria-pressed=\"' + ((p.theme || 'auto') === o[0]) + '\">' + o[1] + '</button>').join('') + '</div></div>' +\n      '<label class=\"check\" style=\"margin:4px 0 0\"><input type=\"checkbox\" data-change=\"setMotion\"' + (p.still ? ' checked' : '') + '><span>Keep Top Scores from moving on its own</span></label></div>';\n    return APP.title('My Settings', 'Signed in as ' + me.name) + look +\n      (team ? APP.section('My Team') + '<div class=\"card form\"><div style=\"display:flex;gap:14px;align-items:center;margin-bottom:12px\">' + APP.logo(team, 'lg') + '<button class=\"btn\" data-act=\"teamLogo\">Change Logo</button></div>' +\n        '<form data-form=\"teamName\"><label class=\"field\"><span>Team name</span><input class=\"input\" name=\"name\" value=\"' + U.esc(APP.team(team).name) + '\" maxlength=\"40\" required></label><button class=\"btn gold\" type=\"submit\">Save Name</button></form></div>' : '') +\n      APP.section('Notifications') + '<div class=\"card form\">' + (s.notify.email ? '<h3 style=\"margin-top:0\">Email Me About</h3>' + (me.email ? '' : '<p class=\"muted\">Add your email address below to get emails.</p>') + kinds.map(k => '<label class=\"check\"><input type=\"checkbox\" data-change=\"pref\" data-ch=\"email\" data-k=\"' + k[0] + '\"' + (on('email', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') : '<p class=\"muted\">This league doesn’t send emails right now.</p>') +\n      (s.notify.push ? '<h3>Phone Notifications</h3><label class=\"check\"><input type=\"checkbox\" data-change=\"pushOn\"' + (pushOn ? ' checked' : '') + '><span><b>Send notifications to my phone</b><br><span class=\"muted small\">Uses the free ntfy app. No account is needed.</span></span></label>' +\n        (pushOn ? APP.ntfySteps(np.push.topic, s) + kinds.map(k => '<label class=\"check\"><input type=\"checkbox\" data-change=\"pref\" data-ch=\"push\" data-k=\"' + k[0] + '\"' + (on('push', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '<button class=\"btn\" data-act=\"testPush\">Send a Test</button>' : '') : '') + '</div>' +\n      APP.section('Profile') + '<form data-form=\"profile\" class=\"card form\">' + '<label class=\"field\"><span>Name</span><input class=\"input\" name=\"name\" value=\"' + U.esc(me.name) + '\" required></label><label class=\"field\"><span>Username</span><input class=\"input\" name=\"username\" value=\"' + U.esc(me.username) + '\" required autocapitalize=\"none\"></label>' +\n      '<label class=\"field\"><span>Email</span><input class=\"input\" name=\"email\" type=\"email\" value=\"' + U.esc(me.email) + '\"><small>Used for a forgotten password and the emails you pick.</small></label><button class=\"btn gold\" type=\"submit\">Save</button></form>' +\n      APP.section('Password') + '<form data-form=\"pw\" class=\"card form\">' + field('old', 'Current password', 'password', ' autocomplete=\"current-password\" required') + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete=\"new-password\" required minlength=\"6\"') + '<button class=\"btn gold\" type=\"submit\">Change Password</button></form>' +\n      '<div class=\"btns\" style=\"margin-top:20px\"><a class=\"btn\" href=\"#install\">Put the App on Your Phone</a><button class=\"btn\" data-act=\"signOut\">Sign Out</button></div>';\n  };\n  // How to set up ntfy, with links that open the app on the phone\n  APP.ntfySteps = (topic, s) => {\n    const server = String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\\/+$/, ''), web = server + '/' + topic;\n    return '<div class=\"notice\"><b>Two steps:</b><ol style=\"margin:8px 0 0;padding-left:20px\"><li>Install the free <b>ntfy</b> app: <a href=\"https://apps.apple.com/app/ntfy/id1625396347\" target=\"_blank\" rel=\"noopener\">iPhone</a> or <a href=\"https://play.google.com/store/apps/details?id=io.heckel.ntfy\" target=\"_blank\" rel=\"noopener\">Android</a>.</li>' +\n      '<li>Open ntfy, tap <b>+</b>, and type this exactly (it’s private to you): <br><code style=\"font-size:1.05rem;user-select:all\">' + U.esc(topic) + '</code>' + (server !== 'https://ntfy.sh' ? '<br>Use the server ' + U.esc(server) : '') + '</li></ol><p class=\"small muted\">On a computer you can also open <a href=\"' + U.esc(web) + '\" target=\"_blank\" rel=\"noopener\">this page</a> to get notifications in the browser. Tapping a notification opens this app.</p></div>';\n  };\n  APP.actions.setTheme = (el) => APP.setPrefs({ theme: el.getAttribute('data-v') }) || APP.render();\n  APP.actions.setSize = (el) => APP.setPrefs({ textSize: el.getAttribute('data-v') }) || APP.render();\n  APP.actions.setMotion = (el) => APP.setPrefs({ still: el.checked }) || APP.render();\n  APP.actions.pref = (el) => { const pr = {}; pr[el.getAttribute('data-ch')] = {}; pr[el.getAttribute('data-ch')][el.getAttribute('data-k')] = el.checked; APP.api('prefs', { prefs: pr }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); }).catch(e => APP.toast(e.message)); };\n  APP.actions.pushOn = (el) => APP.api('prefs', { prefs: { push: { on: el.checked } } }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.render(); }).catch(e => APP.toast(e.message));\n  APP.actions.testPush = (el) => APP.run(el, 'testPush', {}, false).then(r => APP.toast(r.message)).catch(() => {});\n  APP.forms.profile = (f) => APP.api('profile', APP.formData(f)).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); APP.refresh(true); }).catch(e => APP.toast(e.message));\n  APP.forms.pw = (f) => APP.api('password', APP.formData(f)).then(() => { APP.toast('Password changed.'); f.reset(); }).catch(e => APP.toast(e.message));\n  APP.forms.teamName = (f) => APP.run(f.querySelector('button'), 'team', { team: APP.myTeam(), name: f.name.value }, 'Saved.');\n  APP.actions.teamLogo = () => APP.logoPicker(APP.team(APP.myTeam()).logo, APP.team(APP.myTeam()).name, (logo) => APP.run(null, 'team', { team: APP.myTeam(), logo }, 'Logo saved.'), APP.myTeam());\n\n  // ---- Picking a logo: letters, an emoji, one of the icons, a picture from the phone or computer, or a link to a picture.\n  // An uploaded picture becomes a small square icon the league keeps, so it shows the same on every device and site.\n  APP.logoPicker = (current, name, save, team) => {\n    const s = APP.settings(), lg = Object.assign({ type: 'initials', value: B.initials(name), color: s.brand.color }, current || {});\n    const draw = () => {\n      const prev = '<img class=\"tl lg\" id=\"lgPrev\" alt=\"\" src=\"' + U.esc(lg.type === 'upload' ? (lg.data || B.dataUrl(null, s.brand.color)) : B.dataUrl(lg, s.brand.color)) + '\">';\n      const colors = '<div class=\"chips\">' + B.COLORS.map(c => '<button class=\"chip\" style=\"background:' + c + ';border-color:' + c + ';width:40px\" aria-label=\"Color ' + c + '\" data-c=\"' + c + '\"' + (lg.color === c ? ' aria-pressed=\"true\"' : '') + '></button>').join('') + '</div>';\n      const tabs = '<div class=\"seg\" style=\"margin-bottom:10px\">' + [['initials', 'Letters'], ['emoji', 'Emoji'], ['preset', 'Icons']].concat(team ? [['upload', 'Upload']] : []).concat([['url', 'Link']]).map(t => '<button data-t=\"' + t[0] + '\" aria-pressed=\"' + (lg.type === t[0] || (lg.type === 'mark' && t[0] === 'preset')) + '\">' + t[1] + '</button>').join('') + '</div>';\n      let body = '';\n      if (lg.type === 'initials') body = '<label class=\"field\"><span>Letters (1 to 3)</span><input class=\"input\" id=\"lgText\" maxlength=\"3\" value=\"' + U.esc(lg.value) + '\"></label>' + colors;\n      if (lg.type === 'emoji') body = '<div class=\"chips\" style=\"flex-wrap:wrap\">' + B.EMOJI.map(e => '<button class=\"chip\" data-e=\"' + e + '\" aria-pressed=\"' + (lg.value === e) + '\" style=\"font-size:1.4rem\">' + e + '</button>').join('') + '</div>' + colors;\n      if (lg.type === 'preset' || lg.type === 'mark') body = '<div class=\"chips\" style=\"flex-wrap:wrap\">' + Object.keys(B.marks()).map(n => ['mark', n]).concat(B.ICON_NAMES.map(n => ['preset', n])).map(x => '<button class=\"chip\" data-i=\"' + x[1] + '\" data-k=\"' + x[0] + '\" aria-pressed=\"' + (lg.value === x[1]) + '\" style=\"padding:4px\"><img alt=\"' + x[1] + '\" width=\"40\" height=\"40\" src=\"' + U.esc(B.dataUrl({ type: x[0], value: x[1], color: lg.color || s.brand.color })) + '\"></button>').join('') + '</div>' + colors;\n      if (lg.type === 'upload') body = '<label class=\"field\"><span>Picture from your phone or computer</span><input class=\"input\" id=\"lgFile\" type=\"file\" accept=\"image/*\"><small>Square pictures look best. To get a team’s ESPN logo, open the team on ESPN, press and hold the logo, and save it to your photos first.</small></label>';\n      if (lg.type === 'url') body = '<label class=\"field\"><span>Link to a picture</span><input class=\"input\" id=\"lgUrl\" placeholder=\"https://\" value=\"' + U.esc(lg.value && /^https/.test(lg.value) ? lg.value : '') + '\"><small>Find a picture online, right-click (or press and hold) it, choose \"Copy image address\", and paste it here. Square pictures look best.</small></label>';\n      const d = APP.dialog('Pick a Logo', '<div style=\"display:flex;justify-content:center;margin:0 0 12px\">' + prev + '</div>' + tabs + body + '<button class=\"btn gold block\" id=\"lgSave\">Save</button>', { noFocus: true });\n      d.querySelectorAll('[data-t]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-t'); lg.value = lg.type === 'initials' ? B.initials(name) : lg.type === 'emoji' ? B.EMOJI[0] : lg.type === 'preset' ? 'trophy' : ''; lg.data = ''; draw(); }; });\n      d.querySelectorAll('[data-c]').forEach(x => { x.onclick = () => { lg.color = x.getAttribute('data-c'); draw(); }; });\n      d.querySelectorAll('[data-e]').forEach(x => { x.onclick = () => { lg.value = x.getAttribute('data-e'); draw(); }; });\n      d.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-k'); lg.value = x.getAttribute('data-i'); draw(); }; });\n      const t = d.querySelector('#lgText'); if (t) t.oninput = () => { lg.value = t.value.toUpperCase(); d.querySelector('#lgPrev').src = B.dataUrl(lg, s.brand.color); };\n      const u = d.querySelector('#lgUrl'); if (u) u.oninput = () => { lg.value = u.value.trim(); if (/^https:\\/\\//.test(lg.value)) d.querySelector('#lgPrev').src = lg.value; };\n      const f = d.querySelector('#lgFile'); if (f) f.onchange = () => { const file = f.files && f.files[0]; if (!file) return; APP.squareIcon(file).then(data => { lg.data = data; d.querySelector('#lgPrev').src = data; }).catch(e => APP.toast(e.message)); };\n      d.querySelector('#lgSave').onclick = () => {\n        if (lg.type === 'upload') {\n          if (!lg.data) return APP.toast('Pick a picture first.');\n          const btn = d.querySelector('#lgSave'); btn.disabled = true;\n          return APP.api('logoStore', { team, data: lg.data }).then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); }).catch(e => { btn.disabled = false; APP.toast(e.message); });\n        }\n        try { const clean = B.cleanImage(lg); APP.closeDialog(); save(clean); } catch (e) { APP.toast(e.message); }\n      };\n    };\n    draw();\n  };\n  // A picture file made into a 128 by 128 PNG (the whole picture fits, centered, on a clear square)\n  APP.squareIcon = (file) => new Promise((resolve, reject) => {\n    if (!/^image\\//.test(file.type || '')) return reject(new Error('That file isn’t a picture.'));\n    const url = URL.createObjectURL(file), img = new Image();\n    img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);\n      c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); URL.revokeObjectURL(url); resolve(c.toDataURL('image/png')); } catch (e) { reject(new Error('That picture couldn’t be used.')); } };\n    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened. Try a PNG or JPG.')); };\n    img.src = url;\n  });\n\n  // ---- Putting the app on the home screen\n  APP.views.install = () => {\n    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);\n    const iosSteps = APP.section('iPhone or iPad') + '<ol class=\"card form\" style=\"padding-left:34px\"><li>Open this page in <b>Safari</b> (the compass icon).</li><li>Tap the <b>Share</b> button (a square with an arrow pointing up) at the bottom of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b> in the top right corner.</li></ol>';\n    const andSteps = APP.section('Android') + '<ol class=\"card form\" style=\"padding-left:34px\"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>three dots</b> in the top right corner.</li><li>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</li><li>Tap <b>Add</b> or <b>Install</b>.</li></ol>';\n    return APP.title('Put the App on Your Phone') + '<p class=\"sub intro\">It takes about 10 seconds. Then the app opens from your home screen like any other app.</p>' +\n      (ios ? iosSteps + andSteps : android ? andSteps + iosSteps : iosSteps + andSteps) +\n      APP.section('Computer') + '<p class=\"card form\">Bookmark this page. In Chrome or Edge you can also click the install icon at the right end of the address bar.</p>';\n  };\n})();\n\n;\n/*\n * The app, part 10: the commissioner. Every league setting (drawn from the settings list, so new settings appear\n * here on their own), teams and divisions, managers (invite links, making logins, temporary passwords), fix-it tools\n * (moves for any team, lineups after the fact, undo, waivers now, re-score a week, the schedule), money payments,\n * a message to everyone, ESPN (import a league and the trial-run mirror), and how the league is running.\n */\n(function () {\n  const LH = window.LH, U = LH.util, APP = window.APP, S = LH.settings;\n  const st = APP.state;\n\n  APP.views.commish = (sec) => {\n    if (!APP.isCommish()) return APP.title('Commissioner Tools') + '<div class=\"card form\">Only the commissioner can see this.</div>';\n    const s = APP.settings();\n    if (sec && S.SECTIONS.some(x => x.id === sec)) return APP.views.commishSection(sec);\n    if (sec && APP.views['c_' + sec]) return APP.views['c_' + sec]();\n    const item = (go, title, sub) => '<a class=\"item two\" href=\"' + (go.charAt(0) === '#' ? go : '#commish/' + go) + '\"><div><div class=\"tn\">' + U.esc(title) + '</div><div class=\"t2\">' + U.esc(sub) + '</div></div>' + APP.icon('chev', 'go') + '</a>';\n    return APP.title('Commissioner Tools', 'Everything about how ' + s.league.name + ' works') +\n      APP.section('League Settings') + '<div class=\"card list says\">' + S.SECTIONS.map(x => item(x.id, x.title, x.help || '')).join('') + '</div>' +\n      APP.section('People and Teams') + '<div class=\"card list says\">' + item('share', 'Share the App', 'Your league’s link, and a short one') + item('teams', 'Teams & Divisions', 'Names, logos, and divisions') + item('managers', 'Managers', 'Invite links, logins, and passwords') + '</div>' +\n      APP.section('Tools') + '<div class=\"card list says\">' + item('moves', 'Fix a Roster or Lineup', 'Add, drop, change a lineup, or undo a move') + item('process', 'Waivers & Trades', 'Process claims now, or approve trades') +\n      item('games', 'Schedule & Scores', 'Make a new schedule, or re-score a week') + (s.money.enabled ? item('payments', 'Payments', 'Record who has paid') : '') + item('announce', 'Message Everyone', 'Sends to each person’s phone or email') +\n      item('#history', 'League History', 'Add or fix past seasons') + (s.keepers.max ? item('#keepers', 'Keepers', 'See picks, set a keeper, or close picking') : '') + item('season', 'Start the Next Season', 'Save this season and get ready for the draft') + '</div>' +\n      APP.section('Data') + '<div class=\"card list says\">' + item('espn', 'ESPN', 'Import a league, or copy one for a trial run') + item('status', 'App Status', 'Last update, emails left today, and version') + '</div>';\n  };\n\n  // ---- A settings section, drawn from the settings list\n  const input = (f, v, s) => {\n    const id = 'f_' + f.key.replace(/\\./g, '_');\n    const label = '<span>' + U.esc(f.label) + '</span>', help = f.help ? '<small>' + U.esc(f.help) + '</small>' : '';\n    switch (f.type) {\n      case 'text': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" value=\"' + U.esc(v) + '\"' + (f.max ? ' maxlength=\"' + f.max + '\"' : '') + '>' + help + '</label>';\n      case 'longtext': return '<label class=\"field\">' + label + '<textarea class=\"input\" name=\"' + f.key + '\">' + U.esc(v) + '</textarea>' + help + '</label>';\n      case 'number': case 'money': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" type=\"number\" inputmode=\"decimal\" step=\"' + (f.type === 'money' ? '0.01' : '1') + '\" value=\"' + U.esc(v) + '\"' + (f.min != null ? ' min=\"' + f.min + '\"' : '') + (f.max != null ? ' max=\"' + f.max + '\"' : '') + '>' + help + '</label>';\n      case 'toggle': return '<label class=\"check\"><input type=\"checkbox\" name=\"' + f.key + '\"' + (v ? ' checked' : '') + '><span><b>' + U.esc(f.label) + '</b>' + (f.help ? '<br><span class=\"muted small\">' + U.esc(f.help) + '</span>' : '') + '</span></label>';\n      case 'choice':\n        if (f.options.length > 4) return '<label class=\"field\">' + label + '<select class=\"input\" name=\"' + f.key + '\">' + f.options.map(o => '<option value=\"' + U.esc(o[0]) + '\"' + (String(o[0]) === String(v) ? ' selected' : '') + '>' + U.esc(o[1]) + '</option>').join('') + '</select>' + help + '</label>';\n        return '<div class=\"field\">' + label + f.options.map(o => '<label class=\"choice\"><input type=\"radio\" name=\"' + f.key + '\" value=\"' + U.esc(o[0]) + '\"' + (String(o[0]) === String(v) ? ' checked' : '') + '>' + U.esc(o[1]) + (o[2] ? '<small>' + U.esc(o[2]) + '</small>' : '') + '</label>').join('') + help + '</div>';\n      case 'color': return '<label class=\"field\">' + label + '<div style=\"display:flex;gap:10px;align-items:center\"><input type=\"color\" name=\"' + f.key + '\" value=\"' + U.esc(v) + '\" style=\"width:64px;height:50px;border:0;background:none\"><div class=\"chips\" style=\"margin:0\">' + LH.brand.COLORS.map(c => '<button type=\"button\" class=\"chip\" style=\"background:' + c + ';width:36px;border-color:' + c + '\" data-act=\"pickColor\" data-k=\"' + f.key + '\" data-c=\"' + c + '\" aria-label=\"' + c + '\"></button>').join('') + '</div></div>' + help + '</label>';\n      case 'image': return '<div class=\"field\">' + label + '<div style=\"display:flex;gap:12px;align-items:center\"><img class=\"tl lg\" alt=\"\" src=\"' + U.esc(LH.brand.dataUrl(v, s.brand.color)) + '\"><button type=\"button\" class=\"btn\" data-act=\"leagueLogo\">Change</button></div>' + help + '</div>';\n      case 'datetime': { const d = v ? new Date(v) : null, val = d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''; return '<label class=\"field\">' + label + '<input class=\"input\" type=\"datetime-local\" name=\"' + f.key + '\" value=\"' + val + '\">' + help + '</label>'; }\n      case 'slots': return '<div class=\"field\">' + label + '<div class=\"tiles\">' + S.SLOTS.map(sl => '<label class=\"tile\"><small>' + U.esc(S.slotLabel(s, sl.key)) + '</small><input class=\"input\" type=\"number\" min=\"0\" max=\"10\" name=\"' + f.key + '.' + sl.key + '\" value=\"' + (v[sl.key] || 0) + '\"></label>').join('') + '</div>' + help + '</div>';\n      case 'limits': return '<div class=\"field\">' + label + '<div class=\"tiles\">' + S.POSITIONS.map(p => '<label class=\"tile\"><small>' + U.esc(S.posLabel(s, p)) + '</small><input class=\"input\" type=\"number\" min=\"0\" max=\"20\" name=\"' + f.key + '.' + p + '\" value=\"' + (v[p] || 0) + '\"></label>').join('') + '</div>' + help + '</div>';\n      case 'fees': return '<label class=\"field\">' + label + '<input class=\"input\" name=\"' + f.key + '\" value=\"' + U.esc((v || []).join(', ')) + '\" placeholder=\"50, 40, 30, 20, 10\"><small>Dollar amounts separated by commas, round 1 first. ' + U.esc(f.help || '') + '</small></label>';\n      case 'payouts': return '<div class=\"field\">' + label + '<label class=\"field\"><small>' + U.esc((s.league.champLabel || 'Championship') + ': percent for each place, separated by commas, 1st place first.') + '</small><input class=\"input\" name=\"' + f.key + '.champion\" value=\"' + U.esc((v.champion || []).join(', ')) + '\"></label><label class=\"field\"><small>Total Points: percent for each place, the same way.</small><input class=\"input\" name=\"' + f.key + '.points\" value=\"' + U.esc((v.points || []).join(', ')) + '\"></label>' + help + '</div>';\n      case 'scoring': return '<div class=\"field\">' + label + '<button type=\"button\" class=\"btn\" data-act=\"scoringEdit\">Edit Points for Each Stat</button>' + help + '</div>';\n    }\n    return '';\n  };\n  APP.views.commishSection = (id) => {\n    const s = APP.settings(), sec = S.SECTIONS.filter(x => x.id === id)[0];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title(sec.title, sec.help) +\n      '<form data-form=\"settings\" class=\"card form\" data-sec=\"' + id + '\">' + sec.fields.filter(f => !f.advanced || st.showAdvanced).map(f => '<div data-when=\"' + U.esc(f.when || '') + '\"' + (S.visible(s, f) ? '' : ' class=\"hide\"') + '>' + input(f, U.deepGet(s, f.key), s) + '</div>').join('') +\n      '<button class=\"btn gold block\" type=\"submit\">Save</button></form>';\n  };\n  const readForm = (f, secId) => {\n    const sec = S.SECTIONS.filter(x => x.id === secId)[0], s = APP.settings(), changes = {};\n    sec.fields.forEach(fl => {\n      const el = f.elements[fl.key];\n      if (fl.type === 'toggle') changes[fl.key] = !!(el && el.checked);\n      else if (fl.type === 'choice') { const c = f.querySelector('[name=\"' + fl.key + '\"]:checked') || el; if (c) changes[fl.key] = c.value; }\n      else if (fl.type === 'slots') { const o = {}; S.SLOTS.forEach(sl => { o[sl.key] = Number(f.elements[fl.key + '.' + sl.key].value) || 0; }); changes[fl.key] = o; }\n      else if (fl.type === 'limits') { const o = {}; S.POSITIONS.forEach(p => { o[p] = Number(f.elements[fl.key + '.' + p].value) || 0; }); changes[fl.key] = o; }\n      else if (fl.type === 'fees') changes[fl.key] = String(el.value).split(/[,\\s]+/).filter(Boolean).map(Number);\n      else if (fl.type === 'payouts') changes[fl.key] = { champion: String(f.elements[fl.key + '.champion'].value).split(/[,\\s]+/).filter(Boolean).map(Number), points: String(f.elements[fl.key + '.points'].value).split(/[,\\s]+/).filter(Boolean).map(Number) };\n      else if (fl.type === 'datetime') changes[fl.key] = el.value ? new Date(el.value).getTime() : null;\n      else if (fl.type === 'image' || fl.type === 'scoring') return;\n      else if (el) changes[fl.key] = el.value;\n    });\n    return changes;\n  };\n  APP.forms.settings = (f) => APP.run(f.querySelector('button[type=submit]'), 'settings', { changes: readForm(f, f.getAttribute('data-sec')) }, 'Saved.');\n  // Show or hide fields as choices change (\"Hours to vote\" only when votes are on)\n  document.addEventListener('change', (e) => {\n    const f = e.target.closest('form[data-form=\"settings\"]'); if (!f) return;\n    const changes = readForm(f, f.getAttribute('data-sec')), s = U.clone(APP.settings());\n    Object.keys(changes).forEach(k => U.deepSet(s, k, changes[k]));\n    f.querySelectorAll('[data-when]').forEach(div => { const w = div.getAttribute('data-when'); div.classList.toggle('hide', !!w && !S.visible(s, { when: w })); });\n  });\n  APP.actions.pickColor = (el) => { const inp = document.querySelector('input[name=\"' + el.getAttribute('data-k') + '\"]'); if (inp) inp.value = el.getAttribute('data-c'); };\n  APP.actions.leagueLogo = () => APP.logoPicker(APP.settings().brand.logo, APP.settings().league.name, (logo) => APP.run(null, 'settings', { changes: { 'brand.logo': logo } }, 'Logo saved. It shows in the app, on the browser tab, and on the home screen.'));\n  APP.actions.scoringEdit = () => {\n    const s = APP.settings(), items = s.scoring.items, groups = U.groupBy(Object.keys(LH.scoring.STATS).map(k => ({ id: k, label: LH.scoring.STATS[k][0], group: LH.scoring.STATS[k][1] })), 'group');\n    APP.dialog('Points for Each Stat', '<p class=\"muted\">Leave a stat at 0 to ignore it. Negative numbers take points away.</p><form id=\"scF\">' + LH.scoring.GROUPS.filter(g => groups[g]).map(g => '<h3>' + g + '</h3>' + groups[g].map(x =>\n      '<label style=\"display:flex;gap:10px;align-items:center;margin:6px 0\"><span style=\"flex:1\">' + U.esc(x.label) + '</span><input class=\"input\" style=\"width:110px;min-height:42px\" type=\"number\" step=\"0.01\" name=\"' + x.id + '\" value=\"' + (items[x.id] || 0) + '\"></label>').join('')).join('') +\n      '<button class=\"btn gold block\" type=\"submit\">Save Scoring</button></form>', { noFocus: true });\n    document.getElementById('scF').onsubmit = (e) => { e.preventDefault(); const o = {}; [].forEach.call(e.target.elements, el => { if (el.name && Number(el.value)) o[el.name] = Number(el.value); }); APP.closeDialog(); APP.run(null, 'settings', { changes: { 'scoring.items': o } }, 'Scoring saved. New scores use it from now on.'); };\n  };\n\n  // ---- Share the app: the full link (with the league's Google address in it), a short TinyURL, and how to install\n  APP.views.c_share = () => {\n    const s = APP.settings(), full = APP.homeUrl(), short = s.data.shortUrl || '';\n    const box = (url, label) => '<div class=\"card form\"><h3 style=\"margin:0 0 8px\">' + label + '</h3><input class=\"input\" readonly value=\"' + U.esc(url) + '\" onclick=\"this.select()\"><div class=\"btns\"><button class=\"btn sm\" data-act=\"cCopy\" data-v=\"' + U.esc(url) + '\">Copy</button></div></div>';\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Share the App') + '<p class=\"sub intro\">Anyone with the link can see scores and standings. Making changes needs a login, so send each manager their invite link from Managers.</p>' +\n      box(full, 'Your League’s Link') + (short ? box(short, 'Short Link') : '') +\n      '<form data-form=\"cShort\" class=\"card form\"><h3 style=\"margin:0 0 4px\">' + (short ? 'Make a Different Short Link' : 'Make a Short Link') + '</h3><p class=\"muted small\" style=\"margin:0 0 8px\">Uses TinyURL, which is free and needs no account. Pick a name, or leave it blank for random letters.</p><label class=\"field\"><span>tinyurl.com/</span><input class=\"input\" name=\"alias\" placeholder=\"ourleague\" autocapitalize=\"none\" maxlength=\"30\"></label><button class=\"btn gold\" type=\"submit\">Make the Short Link</button></form>' +\n      '<p><a class=\"link\" href=\"#install\">How to Put the App on a Phone</a></p>';\n  };\n  APP.actions.cCopy = (el) => { const v = el.getAttribute('data-v'); (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => APP.toast('Copied.'), () => APP.toast('Press and hold the link to copy it.')); };\n  APP.forms.cShort = (f) => APP.run(f.querySelector('button'), 'shortLink', { alias: f.alias.value }, false).then(r => { APP.toast('Short link made: ' + r.url); return APP.refresh(true); }).catch(() => {});\n\n  // ---- Teams and divisions\n  APP.views.c_teams = () => {\n    const b = APP.state.boot, divs = b.divisions || [];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Teams & Divisions', 'Tap a logo to change it') + '<form data-form=\"teams\">' +\n      '<div class=\"card list te-list' + (divs.length ? ' has-div' : '') + '\"><div class=\"te te-h\"><span>Logo</span><span>Name</span><span>Short</span>' + (divs.length ? '<span>Division</span>' : '') + '</div>' +\n      b.teams.map(t => '<div class=\"te\"><button type=\"button\" class=\"te-logo\" data-act=\"cTeamLogo\" data-id=\"' + t.id + '\" aria-label=\"Change the logo for ' + U.esc(t.name) + '\">' + APP.logo(t.id, 'md') + '</button>' +\n        '<input class=\"input\" name=\"name_' + t.id + '\" value=\"' + U.esc(t.name) + '\" maxlength=\"40\" aria-label=\"Team name\">' +\n        '<input class=\"input\" name=\"abbrev_' + t.id + '\" value=\"' + U.esc(t.abbrev) + '\" maxlength=\"4\" aria-label=\"Short name, up to 4 letters\">' +\n        (divs.length ? '<select class=\"input\" name=\"div_' + t.id + '\" aria-label=\"Division\"><option value=\"\">None</option>' + divs.map(d => '<option value=\"' + d.id + '\"' + (t.division === d.id ? ' selected' : '') + '>' + U.esc(d.name) + '</option>').join('') + '</select>' : '') + '</div>').join('') + '</div>' +\n      APP.section('Divisions') + '<div class=\"card form\"><label class=\"field\" style=\"margin:0\"><span>Division names, separated by commas</span><input class=\"input\" name=\"divs\" value=\"' + U.esc(divs.map(d => d.name).join(', ')) + '\"><small>Leave it blank for no divisions.</small></label></div>' +\n      '<button class=\"btn gold block\" type=\"submit\" style=\"margin-top:12px\">Save</button></form>';\n  };\n  APP.forms.teams = (f) => {\n    const b = APP.state.boot, names = String(f.divs.value).split(',').map(x => x.trim()).filter(Boolean);\n    // a division keeps its id (and its teams) by its name, whatever the capitals or spaces at the ends; the Google side\n    // works out the rest (a renamed division keeps its place, a new one gets a new id)\n    const norm = (x) => String(x || '').trim().toLowerCase();\n    const divs = names.map(n => { const old = (b.divisions || []).filter(d => norm(d.name) === norm(n))[0]; return old ? { id: old.id, name: n } : { name: n }; });\n    const teams = b.teams.map(t => ({ id: t.id, name: f['name_' + t.id].value, abbrev: f['abbrev_' + t.id].value, division: f['div_' + t.id] ? f['div_' + t.id].value : t.division }));\n    APP.run(f.querySelector('button[type=submit]'), 'teams', { divisions: divs, teams }, 'Saved.');\n  };\n  APP.actions.cTeamLogo = (el) => { const id = el.getAttribute('data-id'); APP.logoPicker(APP.team(id).logo, APP.team(id).name, (logo) => APP.run(null, 'teams', { teams: [{ id, logo }] }, 'Logo saved.'), id); };\n\n  // ---- Managers\n  APP.views.c_managers = () => {\n    if (!st.users) { APP.api('users').then(r => { st.users = r; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers') + '<div class=\"loading\"><span class=\"spin\"></span>Loading managers…</div>'; }\n    const b = APP.state.boot, users = st.users.users;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Managers', 'Send each manager an invite link, or make a login for them') + '<div class=\"card list cmg-list\">' +\n      b.teams.map(t => { const us = users.filter(u => u.teams.indexOf(t.id) > -1);\n        return '<div class=\"cmg\"><div class=\"cmg-t\">' + APP.logo(t.id, 'sm') + '<b class=\"tn\">' + U.esc(t.name) + '</b><span class=\"cmg-b\"><button class=\"btn sm\" data-act=\"cInvite\" data-team=\"' + t.id + '\">Invite Link</button><button class=\"btn sm\" data-act=\"cAddUser\" data-team=\"' + t.id + '\">Make a Login</button></span></div>' +\n          (us.length ? us.map(u => '<div class=\"cmg-u\"><span class=\"tn\">' + U.esc(u.name) + ' <span class=\"muted\">(' + U.esc(u.username) + (u.role === 'commish' ? ', commissioner' : '') + ')</span></span><span class=\"cmg-b\"><button class=\"btn sm\" data-act=\"cTemp\" data-id=\"' + u.id + '\">Temporary Password</button>' + (u.role !== 'commish' ? '<button class=\"btn sm\" data-act=\"cRemove\" data-id=\"' + u.id + '\">Remove</button>' : '') + '</span></div>').join('') : '<div class=\"cmg-u muted\">No manager yet</div>') + '</div>'; }).join('') + '</div>';\n  };\n  APP.actions.cInvite = (el) => APP.api('invite', { team: el.getAttribute('data-team') }).then(r => {\n    const home = APP.homeUrl(), link = home + (home.indexOf('?') > -1 ? '&' : '?') + 'join=' + r.code;\n    APP.dialog('Invite Link', '<p>Send this to the manager of <b>' + U.esc(APP.team(el.getAttribute('data-team')).name) + '</b>. It works once, for 60 days.</p><input class=\"input\" readonly value=\"' + U.esc(link) + '\" onclick=\"this.select()\"><div class=\"btns\"><button class=\"btn gold\" id=\"cpy\">Copy the Link</button></div>');\n    document.getElementById('cpy').onclick = () => { navigator.clipboard.writeText(link).then(() => APP.toast('Copied.')); };\n  }).catch(e => APP.toast(e.message));\n  APP.actions.cAddUser = (el) => {\n    const team = el.getAttribute('data-team');\n    APP.dialog('Make a Login', '<form id=\"auF\"><p class=\"muted\">For ' + U.esc(APP.team(team).name) + '. You’ll get a temporary password to give them, and they pick their own when they first sign in.</p><label class=\"field\"><span>Their name</span><input class=\"input\" name=\"name\" required></label><label class=\"field\"><span>Username</span><input class=\"input\" name=\"username\" required minlength=\"3\" autocapitalize=\"none\"></label><label class=\"field\"><span>Email (optional)</span><input class=\"input\" name=\"email\" type=\"email\"></label><button class=\"btn gold block\" type=\"submit\">Make the Login</button></form>');\n    document.getElementById('auF').onsubmit = (e) => { e.preventDefault(); const d = APP.formData(e.target); d.team = team; APP.api('addUser', d).then(r => { st.users = null; APP.dialog('Login Made', '<p>Username: <b>' + U.esc(d.username) + '</b><br>Temporary password: <b style=\"font-size:1.3rem;user-select:all\">' + U.esc(r.password) + '</b></p><p class=\"muted\">Give these to ' + U.esc(d.name) + '. They’ll pick their own password when they sign in.</p>'); APP.render(); }).catch(er => APP.toast(er.message)); };\n  };\n  APP.actions.cTemp = (el) => APP.confirm('Give a Temporary Password?', 'Their current password stops working, and they’ll pick a new one when they sign in.', 'Yes').then(y => { if (y) APP.api('tempPassword', { uid: el.getAttribute('data-id') }).then(r => APP.dialog('Temporary Password', '<p>Give them this: <b style=\"font-size:1.4rem;user-select:all\">' + U.esc(r.password) + '</b></p>')).catch(e => APP.toast(e.message)); });\n  APP.actions.cRemove = (el) => APP.confirm('Remove This Manager?', 'They’ll be signed out and can’t sign in again. Their team stays.', 'Remove', true).then(y => { if (y) APP.api('userSet', { uid: el.getAttribute('data-id'), remove: true }).then(() => { st.users = null; APP.render(); }).catch(e => APP.toast(e.message)); });\n\n  // ---- Fix a roster or lineup\n  APP.views.c_moves = () => {\n    const b = APP.state.boot, team = st.cteam || b.teams[0].id, roster = b.rosters[team] || [];\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Fix a Roster or Lineup') + '<p class=\"sub intro\">These skip waivers, limits, and locks. Every change shows in Activity.</p>' +\n      '<label class=\"field\"><span>Team</span><select class=\"input\" data-change=\"cTeam\">' + b.teams.map(t => '<option value=\"' + t.id + '\"' + (t.id === team ? ' selected' : '') + '>' + U.esc(t.name) + '</option>').join('') + '</select></label>' +\n      APP.section('Roster') + '<div class=\"rows\">' + roster.map(e => { const p = APP.player(e.id); return '<div class=\"row\"><span class=\"slot\">' + U.esc(APP.slot(e.slot)) + '</span><div class=\"grow\"><div class=\"name\">' + U.esc(p.n) + '</div><div class=\"sub\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm) + '</div></div><select class=\"input\" style=\"width:auto;min-height:40px\" data-change=\"cSlot\" data-id=\"' + e.id + '\">' +\n        S.SLOTS.filter(sl => sl.bench || sl.ir || (APP.settings().roster.slots[sl.key] && LH.lineup.fits(p.pos, sl.key))).map(sl => '<option value=\"' + sl.key + '\"' + (sl.key === e.slot ? ' selected' : '') + '>' + U.esc(APP.slot(sl.key)) + '</option>').join('') + '</select><button class=\"btn sm\" data-act=\"cDrop\" data-id=\"' + e.id + '\">Drop</button></div>'; }).join('') + '</div>' +\n      '<form data-form=\"cAdd\" class=\"card form\"><label class=\"field\"><span>Add a player (type a name, then pick)</span><input class=\"input\" name=\"q\" placeholder=\"Player name\"></label><button class=\"btn\" type=\"submit\">Find</button></form>' +\n      APP.section('Undo a Move') + '<div class=\"rows\">' + (b.tx || []).filter(t => (t.type === 'add' || t.type === 'claim') && !t.undone).slice(0, 15).map(t => '<div class=\"row\"><div class=\"grow\"><div class=\"name\">' + U.esc(APP.team(t.team).name) + '</div><div class=\"sub\">Added ' + U.esc(t.adds.map(id => APP.player(id).n).join(', ')) + (t.drops.length ? ', dropped ' + U.esc(t.drops.map(id => APP.player(id).n).join(', ')) : '') + '</div></div><button class=\"btn sm\" data-act=\"cUndo\" data-id=\"' + t.id + '\">Undo</button></div>').join('') + '</div>';\n  };\n  APP.actions.cTeam = (el) => { st.cteam = el.value; APP.render(); };\n  APP.actions.cSlot = (el) => { const b = APP.state.boot, team = st.cteam || b.teams[0].id; const roster = b.rosters[team].map(e => ({ id: e.id, slot: Number(e.id) === Number(el.getAttribute('data-id')) ? el.value : e.slot })); APP.run(null, 'commishLineup', { team, roster, note: 'Commissioner changed the lineup' }, 'Lineup changed.'); };\n  APP.actions.cDrop = (el) => { const team = st.cteam || APP.state.boot.teams[0].id, id = Number(el.getAttribute('data-id')); APP.confirm('Drop ' + APP.player(id).n + '?', 'He’ll be a free agent right away.', 'Drop', true).then(y => { if (y) APP.run(null, 'commishMove', { team, adds: [], drops: [id] }, 'Dropped.'); }); };\n  APP.forms.cAdd = (f) => APP.api('players', { q: f.q.value, show: 'all', limit: 10 }).then(r => {\n    const team = st.cteam || APP.state.boot.teams[0].id;\n    APP.dialog('Add to ' + APP.team(team).name, '<div class=\"rows\">' + r.players.map(p => '<div class=\"row tap\" data-act=\"cAddOne\" data-id=\"' + p.id + '\"><div class=\"grow\"><div class=\"name\">' + U.esc(p.n) + '</div><div class=\"sub\">' + U.esc(APP.pos(p.pos) + ', ' + p.tm + (p.status !== 'free' && p.status !== 'waivers' ? ', on ' + APP.team(p.status).name : '')) + '</div></div></div>').join('') + '</div>');\n  }).catch(e => APP.toast(e.message));\n  APP.actions.cAddOne = (el) => { APP.closeDialog(); APP.run(null, 'commishMove', { team: st.cteam || APP.state.boot.teams[0].id, adds: [Number(el.getAttribute('data-id'))], drops: [] }, 'Added.'); };\n  APP.actions.cUndo = (el) => APP.run(el, 'undo', { id: el.getAttribute('data-id') }, 'Undone.');\n\n  APP.views.c_process = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Waivers & Trades') + '<div class=\"card form\"><p>Waivers run by themselves every day at ' + ((APP.settings().waivers.hour % 12) || 12) + (APP.settings().waivers.hour < 12 ? ' AM' : ' PM') + ' Eastern. You can run them now.</p><button class=\"btn gold\" data-act=\"cWaivers\">Process Waiver Claims Now</button></div>' +\n    '<p>Trades waiting for you are on the <a href=\"#trades\">Trades</a> page.</p>';\n  APP.actions.cWaivers = (el) => APP.run(el, 'waiversNow', {}, false).then(r => APP.toast(r.results ? U.plural(r.results, 'claim') + ' processed.' : 'No claims were due.')).catch(() => {});\n\n  APP.views.c_games = () => {\n    const b = APP.state.boot;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Schedule & Scores') + '<div class=\"card form\"><p>Make a new regular season schedule from the settings in Schedule & Playoffs. This replaces the current one.</p><button class=\"btn\" data-act=\"cSched\">Make a New Schedule</button></div>' +\n      '<div class=\"card form\"><p>Re-score a finished week, for example after ESPN corrects a stat.</p><form data-form=\"cRescore\" style=\"display:flex;gap:10px\"><input class=\"input\" name=\"week\" type=\"number\" min=\"1\" max=\"18\" value=\"' + Math.max(1, (b.week.current || 2) - 1) + '\" style=\"width:100px\"><button class=\"btn\" type=\"submit\">Re-Score</button></form></div>';\n  };\n  APP.actions.cSched = (el) => APP.confirm('Make a New Schedule?', 'This replaces the whole regular season schedule.', 'Make It', true).then(y => { if (y) APP.run(el, 'schedule', { make: true }, 'New schedule made.'); });\n  APP.forms.cRescore = (f) => APP.run(f.querySelector('button'), 'rescore', { week: Number(f.week.value) }, 'Week re-scored.');\n\n  APP.views.c_payments = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Payments') + '<form data-form=\"cPay\" class=\"card form\"><label class=\"field\"><span>Team</span><select class=\"input\" name=\"team\">' + APP.state.boot.teams.map(t => '<option value=\"' + t.id + '\">' + U.esc(t.name) + '</option>').join('') + '</select></label><label class=\"field\"><span>Amount paid (use a minus sign for money paid out to them)</span><input class=\"input\" name=\"amount\" type=\"number\" step=\"0.01\" required></label><label class=\"field\"><span>Note (optional)</span><input class=\"input\" name=\"note\"></label><button class=\"btn gold block\" type=\"submit\">Record It</button></form><p><a class=\"link\" href=\"#money\">See the Money Page</a></p>';\n  APP.forms.cPay = (f) => APP.run(f.querySelector('button'), 'payment', APP.formData(f), 'Recorded.').then(() => f.reset()).catch(() => {});\n  APP.views.c_announce = () => APP.back('#commish', 'Commissioner Tools') + APP.title('Message Everyone') + '<form data-form=\"cAnn\" class=\"card form\"><label class=\"field\"><span>Message</span><textarea class=\"input\" name=\"text\" required maxlength=\"1000\"></textarea><small>Goes by email or phone notification, whichever each person turned on.</small></label><button class=\"btn gold block\" type=\"submit\">Send</button></form>';\n  APP.forms.cAnn = (f) => APP.run(f.querySelector('button'), 'announce', { text: f.text.value }, 'Sent.').then(() => f.reset()).catch(() => {});\n\n  // ---- ESPN: import a league, and the trial-run mirror\n  APP.views.c_espn = () => {\n    const s = APP.settings();\n    if (!st.mlog) { APP.api('mirror', {}).then(r => { st.mlog = r.log; APP.render(); }).catch(() => { st.mlog = []; }); }\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('ESPN') + '<p class=\"sub intro\">Bring in a league from ESPN: its settings, exact scoring, teams, schedule, rosters, and results so far.</p>' +\n      '<form data-form=\"cEspn\" class=\"card form\"><label class=\"field\"><span>ESPN league number</span><input class=\"input\" name=\"leagueId\" inputmode=\"numeric\" value=\"' + U.esc(s.data.espnLeagueId) + '\"><small>In your ESPN league’s web address, the number after <b>leagueId=</b>.</small></label>' +\n      '<details><summary style=\"cursor:pointer;font-weight:750;margin:6px 0 12px\">For a Private League: Your ESPN Cookies</summary><p class=\"muted small\">On a computer, sign in to ESPN Fantasy in Chrome. Open the developer tools (View, then Developer, then Developer Tools), then click Application, Cookies, and fantasy.espn.com. Copy <b>espn_s2</b> and <b>SWID</b>, including the curly brackets. They’re kept private in the league’s Google account and never shown on the site.</p>' +\n      '<label class=\"field\"><span>espn_s2</span><input class=\"input\" name=\"s2\" autocomplete=\"off\"></label><label class=\"field\"><span>SWID</span><input class=\"input\" name=\"swid\" autocomplete=\"off\"></label></details>' +\n      '<button class=\"btn\" type=\"submit\">Save</button></form>' +\n      '<div class=\"card form\"><p>Importing replaces this app’s settings, teams, schedule, and rosters with the ESPN league’s.</p><button class=\"btn gold\" data-act=\"cImport\">Import from ESPN</button></div>' +\n      (APP.onEspn() ? APP.section('Copying ESPN') + '<div class=\"card form\"><p>Your league plays on ESPN, so this app copies it by itself: every 10 minutes from 3 hours before each kickoff until the game ends, and every hour otherwise.</p><button class=\"btn\" data-act=\"cMirrorNow\">Copy Now</button></div>' :\n      APP.section('Trial Run') + '<div class=\"card form\"><label class=\"check\"><input type=\"checkbox\" data-change=\"cMirror\"' + (s.data.mirror ? ' checked' : '') + '><span><b>Copy the ESPN league as it happens</b><br><span class=\"muted small\">Every 10 minutes from 3 hours before each kickoff until the game ends, and hourly otherwise. Roster moves and lineups are copied in, anything this app would have done differently is noted, and final scores are compared with ESPN’s.</span></span></label><button class=\"btn\" data-act=\"cMirrorNow\">Copy Now</button></div>') +\n      (st.mlog && st.mlog.length ? '<div class=\"rows\">' + st.mlog.slice(0, 80).map(l => '<div class=\"row\"><div class=\"grow\"><div class=\"name' + (/diff|blocked|differs/.test(l.kind) ? ' down' : '') + '\">' + U.esc(APP.team(l.team).name) + '</div><div class=\"sub\" style=\"white-space:normal\">' + U.esc(l.text) + '</div></div><span class=\"muted small\">' + U.esc(U.when(l.at)) + '</span></div>').join('') + '</div>' : '');\n  };\n  APP.forms.cEspn = (f) => { const d = APP.formData(f); const body = { leagueId: d.leagueId }; if (d.s2) body.s2 = d.s2; if (d.swid) body.swid = d.swid; APP.run(f.querySelector('button'), 'espn', body, 'Saved.'); };\n  APP.actions.cImport = (el) => APP.confirm('Import from ESPN?', 'This replaces the settings, teams, schedule, and rosters here with the ESPN league’s.', 'Import').then(y => { if (y) APP.run(el, 'espnImport', {}, false).then(r => APP.toast('Imported ' + APP.and(r.done) + '.')).catch(() => {}); });\n  APP.actions.cMirror = (el) => APP.run(null, 'mirror', { on: el.checked }, el.checked ? 'The trial run is on.' : 'The trial run is off.');\n  APP.actions.cMirrorNow = (el) => APP.run(el, 'mirror', { run: true }, false).then(r => { st.mlog = r.log; APP.render(); }).catch(() => {});\n\n  APP.views.c_season = () => {\n    const b = APP.state.boot, s = APP.settings(), over = b.week.current == null && Object.keys(b.results || {}).length > 0;\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('Start the ' + (s.league.season + 1) + ' Season', 'Do this once, after the ' + s.league.season + ' season ends and before the draft') +\n      '<div class=\"card form\"><ol class=\"cm-steps\"><li>The ' + s.league.season + ' season is saved. League History gets its champion and points winners, and everything is kept in the spreadsheet.</li>' +\n      '<li>Rosters empty out. Keepers that teams picked come back when you set up the draft.</li><li>The waiver order, trades, and moves start over, and a new schedule is made.</li>' +\n      '<li>The draft order comes from the ' + s.league.season + ' season (' + ({ reverseTotal: 'reverse of total points', reverseStandings: 'reverse of the standings', random: 'random', manual: 'set by you' }[s.draft.order] || s.draft.order) + ').</li></ol>' +\n      (over ? '' : '<p class=\"err\" style=\"margin-top:12px\">The ' + s.league.season + ' season isn’t over yet.</p>') +\n      '<div class=\"btns\"><button class=\"btn gold\" data-act=\"cNewSeason\"' + (over ? '' : ' disabled') + '>Start the ' + (s.league.season + 1) + ' Season</button></div></div>';\n  };\n  APP.actions.cNewSeason = (el) => {\n    const s = APP.settings();\n    APP.confirm('Start the ' + (s.league.season + 1) + ' Season?', 'Rosters empty out and a new season begins. The ' + s.league.season + ' season is saved first. This can’t be undone from the app.', 'Start It', true)\n      .then(yes => { if (yes) APP.run(el, 'newSeason', {}).then(() => APP.go('#draft')).catch(() => {}); });\n  };\n  APP.views.c_status = () => {\n    if (!st.cstatus) { APP.api('status').then(r => { st.cstatus = r.status; APP.render(); }).catch(e => APP.toast(e.message)); return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class=\"loading\"><span class=\"spin\"></span>Loading…</div>'; }\n    const x = st.cstatus, last = x.last || {};\n    return APP.back('#commish', 'Commissioner Tools') + APP.title('App Status') + '<div class=\"tiles\"><div class=\"tile\"><b>' + (last.at ? U.esc(U.when(last.at)) : 'Never') + '</b><small>Last automatic update</small></div><div class=\"tile\"><b>' + (last.secs != null ? last.secs + 's' : '–') + '</b><small>How long it took</small></div><div class=\"tile\"><b>' + (x.emailsLeftToday == null ? '–' : x.emailsLeftToday) + '</b><small>Emails left today</small></div></div>' +\n      '<div class=\"card form\"><p><b>Last update did:</b> ' + U.esc((last.done || []).join(', ') || 'nothing') + '</p><p><b>Automatic updates:</b> ' + (x.scheduled ? 'On, every 10 minutes' : 'Off. In the spreadsheet, click League, then Set Up.') + '</p><p><b>Version:</b> ' + U.esc(x.version) + '</p><p class=\"muted small\">Code last loaded from GitHub: ' + U.esc(x.codeFrom || 'not yet') + '</p></div>';\n  };\n})();\n\n</script>\n</body>\n</html>\n"; })(typeof globalThis !== 'undefined' ? globalThis : this);