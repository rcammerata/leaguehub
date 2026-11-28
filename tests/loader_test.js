// The one file a commissioner pastes (Loader.gs), on a stand-in Google: it loads the app from GitHub with the token,
// keeps a copy in the spreadsheet, makes the setup link, and answers the app through doGet/doPost.
//   node tests/loader_test.js
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { execFileSync } = require('child_process');
const { makeGas } = require('./gas');
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-loader-'));
const PRODUCT = require('./product'), SRC = PRODUCT.info.source;
execFileSync('node', [path.join(__dirname, '..', 'build.js'), PRODUCT.id, out], { env: Object.assign({}, process.env, { LH_APP_URL: 'https://example-app.netlify.app/' }) });
const server = fs.readFileSync(path.join(out, 'server.js'), 'utf8'), loader = fs.readFileSync(path.join(out, 'Loader.gs'), 'utf8');
let githubCalls = 0, githubDown = false;
const g = makeGas({ fetch: (url, o) => {
  const want = SRC.needsToken ? 'https://api.github.com/repos/' + SRC.repo + '/contents/' + SRC.path + '?ref=' + encodeURIComponent(SRC.ref) : 'https://raw.githubusercontent.com/' + SRC.repo + '/' + SRC.ref + '/' + SRC.path;
  if (url === want) {
    githubCalls++;
    if (githubDown) return { getResponseCode: () => 503, getContentText: () => '' };
    if (SRC.needsToken && (o.headers || {}).Authorization !== 'Bearer github_pat_TEST') return { getResponseCode: () => 404, getContentText: () => '' };
    return { getResponseCode: () => 200, getContentText: () => server };
  }
  return makeGas().UrlFetchApp.fetch(url, o);
} });
const alerts = [], keys = [' github_pat_WRONG '];   // the first key pasted is wrong
const EXEC = 'https://script.google.com/macros/s/AKfycbTEST123/exec';
let prompts = 0, webPrompts = 0;
// Google reports the test address (/dev) here, like it sometimes does for real
g.ScriptApp.getService = () => ({ getUrl: () => 'https://script.google.com/macros/s/SCRIPTID/dev' });
g.SpreadsheetApp.getUi = () => ({ alert: (...a) => { alerts.push(a.filter(x => typeof x === 'string').join(' | ')); }, showModalDialog: (page, title) => { alerts.push(title + ' | ' + page.getContent().replace(/&amp;/g, '&')); }, prompt: (title) => { if (/web app address/.test(title)) { webPrompts++; return { getSelectedButton: () => 'OK', getResponseText: () => ' ' + EXEC + ' ' }; } const k = keys.length ? keys.shift() : ' github_pat_TEST '; prompts++; return { getSelectedButton: () => 'OK', getResponseText: () => k }; }, ButtonSet: {}, Button: { OK: 'OK' }, createMenu: () => ({ addItem() { return this; }, addToUi() {} }) });
// Apps Script's services are globals there, so they are here too (the loaded app looks them up by name)
['SpreadsheetApp', 'CacheService', 'PropertiesService', 'LockService', 'Utilities', 'UrlFetchApp', 'MailApp', 'ScriptApp', 'ContentService', 'HtmlService'].forEach(k => { global[k] = g[k]; });
const L = {};
new Function('globalThis', 'L', 'with (globalThis) {\n' + loader + '\nL.doGet = doGet; L.doPost = doPost; L.lhTick = lhTick; L.lhSetup = lhSetup; L.lhLink = lhLink; L.onOpen = onOpen; L.lhUpdateNow = lhUpdateNow; L.lhKey = lhKey; L.lhApi = lhApi; L.reset = () => { delete globalThis.LH; }; }')(global, L);
let failed = 0;
const check = (label, fn) => { try { fn(); console.log('ok  ' + label); } catch (e) { failed++; console.log('FAIL ' + label + '\n     ' + String(e.stack || e.message).split('\n').slice(0, 4).join('\n     ')); } };
const post = (body) => JSON.parse(L.doPost({ postData: { contents: JSON.stringify(body) } }).getContent());

check('the League menu is added', () => L.onOpen());
let link = '';
check('No League menu: running lhSetup in the Apps Script editor gets things ready, then the spreadsheet finishes', () => {
  const realUi = g.SpreadsheetApp.getUi;
  g.SpreadsheetApp.getUi = () => { throw new Error('Cannot call SpreadsheetApp.getUi() from this context.'); };
  const logs = []; const realLog = console.log; console.log = (...a) => logs.push(a.join(' '));
  try { L.lhSetup(); } finally { console.log = realLog; g.SpreadsheetApp.getUi = realUi; }
  assert.ok(g.__.props.LH_SHEET_ID, 'the spreadsheet is remembered');
  assert.match(logs.join('\n'), /Go back to the spreadsheet tab, reload it, and click League, then Set up/);
  if (!SRC.needsToken) assert.strictEqual(g.__.triggers.length, 1, 'the 10-minute job is scheduled');
});
check('the menu’s functions do nothing when called from outside the spreadsheet (like the app page)', () => {
  const realUi = g.SpreadsheetApp.getUi; g.SpreadsheetApp.getUi = () => { throw new Error('no ui'); };
  try { const before = JSON.stringify(g.__.props); L.lhKey(); L.lhLink(); L.lhUpdateNow(); assert.strictEqual(JSON.stringify(g.__.props), before); } finally { g.SpreadsheetApp.getUi = realUi; }
});
check('Set up: asks for the GitHub token, loads the app, schedules the job, and shows the setup link', () => {
  L.lhSetup();
  if (SRC.needsToken) {
    assert.strictEqual(g.__.props.LH_GITHUB_TOKEN, 'github_pat_TEST');
    assert.strictEqual(prompts, 2, 'a wrong key: it asks again');
    const said = alerts.join('\n');
    assert.match(said, /That key didn.t work[\s\S]*Contents: Read-only/); assert.ok(said.indexOf('can’t read ' + SRC.repo) > -1, said);
  }
  assert.ok(githubCalls >= 1);
  assert.strictEqual(g.__.triggers.length, 1); assert.strictEqual(g.__.triggers[0].fn, 'lhTick');
  assert.strictEqual(webPrompts, 1, 'Google gave the /dev address, so it asked for the /exec one');
  if (global.LH.APP_PAGE) {
    // the league's own web address is the app: the setup link is that address
    link = (alerts.join('\n').match(/https:\/\/script\.google\.com\/macros\/s\/AKfycbTEST123\/exec\?setup=\w+/) || [])[0];
    assert.ok(link, alerts.join('\n'));
  } else {
    link = (alerts.join('\n').match(/https:\/\/example-app\.netlify\.app\/\?setup=\w+&api=[^\s"<]+/) || [])[0];
    assert.ok(link, alerts.join('\n'));
    assert.ok(decodeURIComponent(link.split('api=')[1]) === EXEC, 'the link carries the /exec address: ' + link);
  }
  assert.ok(g.__.sheets._code && g.__.sheets._code.rows.length >= 4, 'a copy of the app is kept in the spreadsheet');
  assert.match(g.__.sheets['Start Here'].rows.map(r => r[0]).join(' '), /Almost done/);
});
check('the setup link creates the league through doPost', () => {
  const code = link.match(/setup=(\w+)/)[1];
  const r = post({ a: 'setup', code, name: 'Pat Commish', username: 'pat', password: 'secret123', teams: 12, appUrl: 'https://example-app.netlify.app/' });
  assert.ok(r.ok, r.error); assert.ok(r.token);
});
check('a visible Start Here tab says what the spreadsheet is and links the app', () => {
  const sh = g.__.sheets['Start Here']; assert.ok(sh, 'no Start Here tab');
  const text = sh.rows.map(r => r[0]).join('\n');
  assert.match(text, /runs your league/); assert.match(text, /example-app\.netlify\.app/);
});
check('doGet answers the app (and JSONP)', () => {
  const b = JSON.parse(L.doGet({ parameter: { a: 'boot' } }).getContent()); assert.ok(b.ok, b.error); assert.strictEqual(b.teams.length, 12);
  assert.match(L.doGet({ parameter: { a: 'ping', callback: 'cb' } }).getContent(), /^cb\(/);
});
check('the 10-minute job runs through the loader', () => L.lhTick());
check('GitHub down and the cache empty: the copy in the spreadsheet is used', () => {
  githubDown = true; L.reset(); delete g.__.cache.LH_CODE_n;
  const b = JSON.parse(L.doGet({ parameter: { a: 'boot' } }).getContent()); assert.ok(b.ok, b.error);
  githubDown = false;
});
check('"Get the app link" shows the app and the Google address', () => {
  alerts.length = 0; L.lhLink();
  // an edition whose Google web app serves the app itself: that address is the app
  if (global.LH.APP_PAGE) assert.match(alerts.join(''), /league’s app[\s\S]*macros\/s\/AKfycbTEST123\/exec/);
  else assert.match(alerts.join(''), /example-app\.netlify\.app[\s\S]*macros\/s\/AKfycbTEST123\/exec/);
});
check('the app’s requests through Google (google.script.run) get the same answers', () => {
  const b = JSON.parse(L.lhApi(JSON.stringify({ a: 'boot' }))); assert.ok(b.ok, b.error); assert.strictEqual(b.teams.length, 12);
  assert.match(JSON.parse(L.lhApi(JSON.stringify({ a: 'nope' }))).error, /Unknown request/);
});
check('the web address with nothing after it: the app page (editions that serve it) or the league snapshot', () => {
  const out = L.doGet({ parameter: { setup: 'abc', go: 'standings' } }).getContent();
  if (global.LH.APP_PAGE) { assert.match(out, /window\.LH_START=\{"setup":"abc","join":"","go":"standings"/); assert.match(out, /<script>/); }
  else assert.ok(JSON.parse(out).ok);
});
check('Change the GitHub key: asks for a new one and checks it', () => {
  if (!SRC.needsToken) return;
  alerts.length = 0; keys.push(' github_pat_TEST ');
  L.lhKey(); assert.match(alerts.join(''), /new GitHub key works/);
});
console.log(failed ? '\n' + failed + ' check(s) failed' : '\nall checks passed');
process.exit(failed ? 1 : 0);
