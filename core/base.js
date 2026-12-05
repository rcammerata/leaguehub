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
