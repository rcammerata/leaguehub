// The live demos' stand-in for Google, in the browser: the league's spreadsheet, cache, and Script Properties in
// memory, the lock, Utilities (SHA-256, HMAC, base64, ids), and ESPN's answers recorded when the demo was built.
// Loaded before the server code; LH_GAS.install(saved) puts Google's services on the page (window.SpreadsheetApp, …)
// for the server code to find. Nothing leaves the page: a request that wasn't recorded fails like a lost connection.
(function () {
  'use strict';
  // ---- SHA-256 and HMAC-SHA256 (Google's answers are bytes from -128 to 127)
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d,
    0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  const sha256 = (bytes) => {
    const len = bytes.length, size = ((len + 9 + 63) >> 6) << 6, m = new Uint8Array(size);
    m.set(bytes); m[len] = 0x80;
    const dv = new DataView(m.buffer), bits = len * 8;
    dv.setUint32(size - 4, bits >>> 0); dv.setUint32(size - 8, Math.floor(bits / 4294967296));
    const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64);
    for (let i = 0; i < size; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = dv.getUint32(i + t * 4);
      for (let t = 16; t < 64; t++) {
        const a = w[t - 15], b = w[t - 2];
        w[t] = (w[t - 16] + (rotr(a, 7) ^ rotr(a, 18) ^ (a >>> 3)) + w[t - 7] + (rotr(b, 17) ^ rotr(b, 19) ^ (b >>> 10))) | 0;
      }
      let a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
      for (let t = 0; t < 64; t++) {
        const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[t] + w[t]) | 0;
        const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
        hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      h[0] += a; h[1] += b; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, h[i]);
    return out;
  };
  const utf8 = (s) => new TextEncoder().encode(String(s));
  const hmac = (key, msg) => {
    let k = utf8(key);
    if (k.length > 64) k = sha256(k);
    const pad = (x) => { const p = new Uint8Array(64); for (let i = 0; i < 64; i++) p[i] = (k[i] || 0) ^ x; return p; };
    const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
    return sha256(join(pad(0x5c), sha256(join(pad(0x36), utf8(msg)))));
  };
  const signed = (u8) => Array.prototype.map.call(u8, b => (b > 127 ? b - 256 : b));
  const unsigned = (arr) => Uint8Array.from(arr, b => (b < 0 ? b + 256 : b));
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (t) => { const s = atob(String(t).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/')); const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; };
  const uuid = () => {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    const r = new Uint8Array(16); (window.crypto || { getRandomValues: (a) => a.map(() => Math.floor(Math.random() * 256)) }).getRandomValues(r);
    r[6] = (r[6] & 0x0f) | 0x40; r[8] = (r[8] & 0x3f) | 0x80;
    const x = Array.from(r, b => (b + 256).toString(16).slice(1)).join('');
    return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20);
  };

  // ---- The spreadsheet (each sheet's rows in memory)
  const makeBook = (sheets) => {
    const range = (sh, r, c, nr, nc) => {
      const o = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (sh.rows[r - 1 + i] || [])[c - 1 + j]; return v == null ? '' : v; })),
        setValues: (vals) => {
          if (vals.length !== nr || vals.some(row => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.');
          vals.forEach((row, i) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((v, j) => { sh.rows[r - 1 + i][c - 1 + j] = v; }); });
          return o;
        },
        clearContent: () => { for (let i = 0; i < nr; i++) if (sh.rows[r - 1 + i]) for (let j = 0; j < nc; j++) sh.rows[r - 1 + i][c - 1 + j] = ''; return o; },
        getValue: () => { const v = (sh.rows[r - 1] || [])[c - 1]; return v == null ? '' : v; },
        setValue: (v) => { sh.rows[r - 1] = sh.rows[r - 1] || []; sh.rows[r - 1][c - 1] = v; return o; }
      };
      ['setDataValidation', 'setNumberFormat', 'setFontSize', 'setFontWeight', 'setFontColor', 'setFontStyle', 'setBackground', 'setWrap', 'merge', 'setHorizontalAlignment'].forEach(k => { o[k] = () => o; });
      return o;
    };
    const sheet = (name) => {
      const sh = sheets[name];
      return {
        getName: () => name, hideSheet: () => {}, getRange: (r, c, nr, nc) => range(sh, r, c, nr || 1, nc || 1),
        getLastRow: () => { let n = sh.rows.length; while (n && !(sh.rows[n - 1] || []).some(v => v !== '' && v != null)) n--; return n; },
        clearContents: () => { sh.rows = []; }, clear: () => { sh.rows = []; },
        setName: (n) => { sheets[n] = sh; delete sheets[name]; name = n; }, setColumnWidth: () => {}, hideColumns: () => {}, setFrozenRows: () => {},
        protect: () => { const pr = { setDescription() { return pr; }, setWarningOnly() { return pr; } }; return pr; }, getProtections: () => []
      };
    };
    return {
      getId: () => 'demo-sheet', getUrl: () => '', getSheetByName: (n) => (sheets[n] ? sheet(n) : null),
      insertSheet: (n) => { sheets[n] = { rows: [] }; return sheet(n); }, deleteSheet: (sh) => { delete sheets[sh.getName()]; }, setActiveSheet: () => {}
    };
  };

  // ---- ESPN, as recorded: exact requests, plus any player lookup answered from the players recorded for that week
  const KONA = /\/seasons\/(\d+)\/players\?view=kona_player_info&scoringPeriodId=(\d+)/;
  const makeFetch = (net) => (url, o) => {
    o = o || {};
    const filter = (o.headers || {})['X-Fantasy-Filter'] || '';
    const answer = (code, text) => ({ getResponseCode: () => code, getContentText: () => text, getHeaders: () => ({}), getAllHeaders: () => ({}), getContent: () => signed(utf8(text)), getBlob: () => ({ getContentType: () => 'application/json', getBytes: () => signed(utf8(text)) }) });
    const m = KONA.exec(url);
    if (m && filter) {
      const table = (net.kona || {})[m[1] + '/' + m[2]];
      if (!table) throw new Error('Address unavailable');
      let ids = [];
      try { ids = (JSON.parse(filter).filterIds || {}).value || []; } catch (e) {}
      return answer(200, JSON.stringify(ids.map(id => table[id]).filter(Boolean)));
    }
    const key = String(o.method || 'get').toLowerCase() + ' ' + url + (filter ? ' ' + filter : '');
    const hit = (net.exact || {})[key];
    if (hit) return answer(hit.c, hit.t);
    if (window.LH_LIVE_DEBUG) console.log('[demo] not recorded: ' + key.slice(0, 300));
    throw new Error('Address unavailable');
  };

  // Puts Google's services on the page, around a saved league ({ props, sheets, cache, net })
  const install = (saved) => {
    const props = saved.props || {}, cache = saved.cache || {}, sheets = saved.sheets || {}, book = makeBook(sheets);
    const triggers = [];
    const g = {
      SpreadsheetApp: { getActive: () => book, openById: () => book, ProtectionType: { SHEET: 'SHEET' },
        newDataValidation: () => { const b = { requireCheckbox: () => b, requireNumberBetween: () => b, requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; },
        getUi: () => ({ alert: () => {} }) },
      CacheService: { getScriptCache: () => ({
        get: k => (k in cache ? cache[k] : null), put: (k, v) => { cache[k] = String(v); },
        getAll: ks => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; },
        putAll: o => { Object.keys(o).forEach(k => { cache[k] = String(o[k]); }); },
        remove: k => { delete cache[k]; }, removeAll: ks => ks.forEach(k => { delete cache[k]; }) }) },
      PropertiesService: { getScriptProperties: () => ({
        getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = String(v); },
        deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props), setProperties: o => { Object.keys(o).forEach(k => { props[k] = String(o[k]); }); } }) },
      LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {}, hasLock: () => true }) },
      Utilities: {
        computeHmacSha256Signature: (value, key) => signed(hmac(key, value)),
        computeDigest: (alg, value) => signed(sha256(utf8(value))),
        base64EncodeWebSafe: (bytes) => b64(typeof bytes === 'string' ? utf8(bytes) : unsigned(bytes)).replace(/\+/g, '-').replace(/\//g, '_'),
        base64Encode: (bytes) => b64(typeof bytes === 'string' ? utf8(bytes) : unsigned(bytes)),
        base64Decode: (text) => signed(unb64(text)),
        getUuid: uuid, DigestAlgorithm: { SHA_256: 'sha256' }, sleep: () => {},
        formatDate: (d) => new Date(d).toISOString()
      },
      UrlFetchApp: { fetch: makeFetch(saved.net || {}) },
      MailApp: { sendEmail: () => {}, getRemainingDailyQuota: () => 100 },
      ScriptApp: { newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { triggers.push({ fn, n }); } }) }) }),
        getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t.fn, t })), deleteTrigger: (x) => { triggers.splice(triggers.indexOf(x.t), 1); },
        getService: () => ({ getUrl: () => '' }) },
      HtmlService: { createHtmlOutput: (h) => ({ html: String(h || ''), setWidth() { return this; }, setHeight() { return this; }, setTitle() { return this; }, addMetaTag() { return this; }, setFaviconUrl() { return this; }, getContent() { return this.html; } }) },
      ContentService: { MimeType: { JSON: 'json', JAVASCRIPT: 'js', TEXT: 'text' }, createTextOutput: (t) => ({ text: t, setMimeType(m) { this.mime = m; return this; }, getContent() { return this.text; } }) }
    };
    Object.keys(g).forEach(k => { window[k] = g[k]; });
    return { props, cache, sheets };
  };
  window.LH_GAS = { install, sha256, hmac, signed };
})();
