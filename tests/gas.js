// A stand-in for Google Apps Script, so the server can run on this machine: a spreadsheet in memory, the cache,
// Script Properties, the lock, Utilities, MailApp and triggers. UrlFetchApp really goes out to the internet (with curl)
// unless a test gives its own `fetch`.
const crypto = require('crypto'), { execFileSync } = require('child_process');

function makeGas(opts) {
  opts = opts || {};
  const props = opts.props || {}, cache = opts.cache || {}, sheets = opts.sheets || {}, mail = [], triggers = [], logs = [];
  // a range: values, plus the formatting calls (kept on the sheet so a test can look: validations, number formats)
  const range = (sh, r, c, nr, nc) => {
    const o = {
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => ((sh.rows[r - 1 + i] || [])[c - 1 + j]) ?? '')),
      setValues: (vals) => { if (vals.length !== nr || vals.some(row => row.length !== nc)) throw new Error('The number of rows or columns in the data does not match the range.'); vals.forEach((row, i) => { sh.rows[r - 1 + i] = sh.rows[r - 1 + i] || []; row.forEach((v, j) => { sh.rows[r - 1 + i][c - 1 + j] = v; }); }); return o; },
      clearContent: () => { for (let i = 0; i < nr; i++) if (sh.rows[r - 1 + i]) for (let j = 0; j < nc; j++) sh.rows[r - 1 + i][c - 1 + j] = ''; return o; },
      getValue: () => ((sh.rows[r - 1] || [])[c - 1]) ?? '',
      setValue: (v) => { sh.rows[r - 1] = sh.rows[r - 1] || []; sh.rows[r - 1][c - 1] = v; return o; },
      setDataValidation: (rule) => { (sh.rules = sh.rules || []).push({ r, c, nr, nc, rule }); return o; },
      setNumberFormat: (f) => { (sh.formats = sh.formats || []).push({ r, c, nr, nc, f }); return o; }
    };
    ['setFontSize', 'setFontWeight', 'setFontColor', 'setFontStyle', 'setBackground', 'setWrap', 'merge', 'setHorizontalAlignment'].forEach(k => { o[k] = () => o; });
    return o;
  };
  const sheet = (name) => {
    const sh = sheets[name];
    return { getName: () => name, hideSheet: () => { sh.hidden = true; }, getLastRow: () => { let n = sh.rows.length; while (n && !(sh.rows[n - 1] || []).some(v => v !== '' && v != null)) n--; return n; },
      getRange: (r, c, nr, nc) => range(sh, r, c, nr || 1, nc || 1), clearContents: () => { sh.rows = []; }, clear: () => { sh.rows = []; sh.rules = []; sh.formats = []; },
      setName: (n) => { sheets[n] = sh; delete sheets[name]; name = n; }, setColumnWidth: () => {}, hideColumns: (c, n) => { sh.hiddenCols = [c, n]; }, setFrozenRows: (n) => { sh.frozen = n; },
      protect: () => { const pr = { setDescription() { return pr; }, setWarningOnly(w) { pr.warn = w; return pr; } }; (sh.protections = sh.protections || []).push(pr); return pr; },
      getProtections: () => sh.protections || [] };
  };
  const book = { getId: () => 'sheet-1', getUrl: () => 'https://docs.google.com/spreadsheets/d/sheet-1/edit', getSheetByName: (n) => sheets[n] ? sheet(n) : null, insertSheet: (n) => { sheets[n] = { rows: [] }; return sheet(n); }, deleteSheet: (sh) => { delete sheets[sh.getName()]; }, setActiveSheet: () => {} };
  const signed = (buf) => [...buf].map(b => (b > 127 ? b - 256 : b));
  const unsigned = (bytes) => Buffer.from(bytes.map(b => (b < 0 ? b + 256 : b)));
  const realFetch = (url, o) => {
    o = o || {};
    if (!url) throw new Error('Empty URL');
    if (o.binary) return binFetch(url, o);
    const args = ['-sS', '-m', '60', '-w', '\n%{http_code}', '-X', String(o.method || 'get').toUpperCase()];
    Object.entries(o.headers || {}).forEach(([k, v]) => args.push('-H', k + ': ' + v));
    if (o.contentType) args.push('-H', 'Content-Type: ' + o.contentType);
    if (o.payload != null) args.push('--data-binary', typeof o.payload === 'string' ? o.payload : JSON.stringify(o.payload));
    args.push(url);
    const raw = execFileSync('curl', args, { maxBuffer: 1e9 });
    const out = raw.toString(), i = out.lastIndexOf('\n'), tail = Buffer.byteLength(out.slice(i));
    const body = raw.slice(0, raw.length - tail);
    return { getResponseCode: () => Number(out.slice(i + 1)), getContentText: () => out.slice(0, i), getHeaders: () => ({}), getContent: () => signed(body), getBlob: () => ({ getContentType: () => '' }) };
  };
  const binFetch = realFetch;
  const g = {
    console: { log: (...a) => { logs.push(a.join(' ')); if (opts.verbose) console.log('[gas]', ...a); }, error: (...a) => logs.push('ERROR ' + a.join(' ')) },
    SpreadsheetApp: { getActive: () => book, openById: () => book, ProtectionType: { SHEET: 'SHEET' },
      // a data validation rule: what it allows, for a test to check
      newDataValidation: () => { const rule = {}; const b = { requireCheckbox: () => { rule.checkbox = true; return b; }, requireNumberBetween: (lo, hi) => { rule.between = [lo, hi]; return b; },
        requireValueInList: (list) => { rule.list = list.slice(); return b; }, setAllowInvalid: (x) => { rule.allowInvalid = x; return b; }, build: () => rule }; return b; },
      getUi: () => ({ alert: () => {}, prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => '' }), ButtonSet: {}, Button: { OK: 'OK' } }) },
    CacheService: { getScriptCache: () => ({
      get: k => (k in cache ? cache[k] : null), put: (k, v) => { if (String(v).length > 100000) throw new Error('Argument too large: value'); cache[k] = String(v); },
      getAll: ks => { const o = {}; ks.forEach(k => { if (k in cache) o[k] = cache[k]; }); return o; },
      putAll: o => { Object.keys(o).forEach(k => { if (String(o[k]).length > 100000) throw new Error('Argument too large: value'); cache[k] = String(o[k]); }); },
      remove: k => { delete cache[k]; }, removeAll: ks => ks.forEach(k => delete cache[k]) }) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { if (String(v).length > 9216) throw new Error('Property too large: ' + k); props[k] = String(v); },
      deleteProperty: k => { delete props[k]; }, getProperties: () => Object.assign({}, props), setProperties: o => Object.assign(props, o) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock: () => {}, releaseLock: () => {} }) },
    Utilities: {
      computeHmacSha256Signature: (value, key) => signed(crypto.createHmac('sha256', key).update(String(value), 'utf8').digest()),
      computeDigest: (alg, value) => signed(crypto.createHash('sha256').update(String(value), 'utf8').digest()),
      base64EncodeWebSafe: (bytes) => unsigned(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64Encode: (bytes) => (typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : unsigned(bytes)).toString('base64'),
      base64Decode: (text) => signed(Buffer.from(String(text), 'base64')),
      getUuid: () => crypto.randomUUID(), DigestAlgorithm: { SHA_256: 'sha256' }, sleep: () => {},
      formatDate: (d, tz, pat) => d.toISOString()
    },
    // (a test's own fetch gets the real one too, to pass requests on: the live demos record ESPN's answers that way)
    UrlFetchApp: { fetch: opts.fetch ? (url, o) => opts.fetch(url, o, realFetch) : realFetch },
    MailApp: { sendEmail: (m) => { mail.push(m); }, getRemainingDailyQuota: () => 100 },
    ScriptApp: { newTrigger: (fn) => ({ timeBased: () => ({ everyMinutes: (n) => ({ create: () => { triggers.push({ fn, n }); } }) }) }),
      getProjectTriggers: () => triggers.map(t => ({ getHandlerFunction: () => t.fn, t })), deleteTrigger: (x) => { triggers.splice(triggers.indexOf(x.t), 1); }, getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    HtmlService: { createHtmlOutput: (h) => ({ html: String(h || ''), setWidth() { return this; }, setHeight() { return this; }, setTitle() { return this; }, addMetaTag() { return this; }, setFaviconUrl() { return this; }, getContent() { return this.html; } }) },
    ContentService: { MimeType: { JSON: 'json', JAVASCRIPT: 'js', TEXT: 'text' }, createTextOutput: (t) => ({ text: t, setMimeType(m) { this.mime = m; return this; }, getContent() { return this.text; } }) },
    Date, Math, JSON, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, parseInt, parseFloat, encodeURIComponent, decodeURIComponent, Buffer
  };
  g.globalThis = g;
  g.__ = { props, cache, sheets, mail, triggers, logs };
  return g;
}
// Loads the built server code into a stand-in Google; returns the global with LH on it
function loadServer(code, opts) {
  const g = makeGas(opts);
  new Function('globalThis', 'with (globalThis) {\n' + code + '\n}')(g);
  return g;
}
module.exports = { makeGas, loadServer };
