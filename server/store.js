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
