/**
 * @OnlyCurrentDoc
 * __PRODUCT_NAME__: the only file you paste into Google Apps Script. (The line above lets it open only this
 * spreadsheet, nothing else in your Google Drive.)
 *
 * It loads the rest of the app from GitHub and keeps it up to date by itself (it checks for a newer version about
 * every 10 minutes), so you never paste code again. A copy is kept in the spreadsheet in case GitHub is down.
 * Your league's data stays in this spreadsheet (hidden tabs that start with "_d_") and in this script's private
 * settings. Nothing here needs editing.
 */
const LH_SOURCE = {
  repo: '__REPO__',          // owner/name on GitHub
  ref: '__REF__',            // the branch the app comes from
  path: '__PATH__',          // the file
  needsToken: __NEEDS_TOKEN__ // a private repository needs a read-only GitHub token (League menu → Set up)
};
const LH_CHECK_MINUTES = 10;

function doGet(e) { return lhLoad_().api.doGet(e); }
function doPost(e) { return lhLoad_().api.doPost(e); }
// The 10-minute job (a second run within 2 minutes does nothing, so it can't be run over and over)
function lhTick() {
  const props = PropertiesService.getScriptProperties(), last = Number(props.getProperty('LH_TICK_AT') || 0);
  if (Date.now() - last < 2 * 60 * 1000) return;
  props.setProperty('LH_TICK_AT', String(Date.now()));
  lhLoad_().jobs.tick();
}
// The spreadsheet's window, or null when a function runs from the Apps Script editor (or from anywhere else)
function lhUi_() { try { return SpreadsheetApp.getUi(); } catch (e) { return null; } }
// The app's requests when it's opened from this script's own web address
function lhApi(body) { return JSON.stringify(lhLoad_().api.call(JSON.parse(body || '{}'))); }

function onOpen() {
  const ui = lhUi_(); if (!ui) return;
  ui.createMenu('League')
    .addItem('Set Up', 'lhSetup')
    .addItem('Get the App Link', 'lhLink')
    .addItem('Change the GitHub Key', 'lhKey')
    .addItem('Update Now', 'lhUpdateNow')
    .addItem('Status', 'lhStatus')
    .addToUi();
}

// ---- Loading the app's code
function lhLoad_() {
  if (globalThis.LH && globalThis.LH.api) return globalThis.LH;
  const code = lhCode_();
  new Function('globalThis', code)(globalThis);
  return globalThis.LH;
}
function lhCode_() {
  const cache = CacheService.getScriptCache(), props = PropertiesService.getScriptProperties();
  const n = Number(cache.get('LH_CODE_n'));
  if (n) {
    const parts = cache.getAll(Array.from({ length: n }, (_, i) => 'LH_CODE_' + i));
    let text = ''; for (let i = 0; i < n; i++) { if (parts['LH_CODE_' + i] == null) { text = ''; break; } text += parts['LH_CODE_' + i]; }
    if (text) return text;
  }
  let text = '', err = null;
  try { text = lhFetchCode_(); } catch (e) { err = e; console.log('Couldn’t get the app from GitHub: ' + e.message); }
  if (text) { lhSaveCopy_(text); props.setProperty('LH_CODE_AT', new Date().toISOString()); }
  else text = lhReadCopy_();
  if (!text) throw err || new Error('The app’s code couldn’t be loaded.');
  lhCachePut_(text);
  return text;
}
function lhFetchCode_() {
  const token = PropertiesService.getScriptProperties().getProperty('LH_GITHUB_TOKEN') || '';
  let url, headers = {};
  if (LH_SOURCE.needsToken || token) {
    url = 'https://api.github.com/repos/' + LH_SOURCE.repo + '/contents/' + LH_SOURCE.path + '?ref=' + encodeURIComponent(LH_SOURCE.ref);
    headers = { Accept: 'application/vnd.github.raw', 'X-GitHub-Api-Version': '2022-11-28' };
    if (token) headers.Authorization = 'Bearer ' + token;
  } else {
    url = 'https://raw.githubusercontent.com/' + LH_SOURCE.repo + '/' + LH_SOURCE.ref + '/' + LH_SOURCE.path;
  }
  if (LH_SOURCE.needsToken && !token) { const e = new Error('The GitHub key hasn’t been added yet.'); e.keyProblem = true; throw e; }
  const r = UrlFetchApp.fetch(url, { headers, muteHttpExceptions: true }), code = r.getResponseCode();
  if (code !== 200) {
    const e = new Error(code === 401 ? 'GitHub didn’t accept the key (GitHub answered 401). It may be mistyped or expired.' :
      (code === 403 || code === 404) && LH_SOURCE.needsToken ? 'GitHub says this key can’t read ' + LH_SOURCE.repo + ' (GitHub answered ' + code + '). The key needs that repository under "Repository access" and "Contents: Read-only" under permissions.' :
      'GitHub answered ' + code + '. Try again in a minute.');
    e.keyProblem = LH_SOURCE.needsToken && (code === 401 || code === 403 || code === 404);
    throw e;
  }
  const text = r.getContentText('UTF-8');
  if (text.indexOf('LH.api') < 0) throw new Error('That file isn’t the app.');
  return text;
}
function lhCachePut_(text) {
  const o = {}; let n = 0;
  for (let i = 0; i < text.length; i += 90000) o['LH_CODE_' + (n++)] = text.slice(i, i + 90000);
  o.LH_CODE_n = String(n);
  CacheService.getScriptCache().putAll(o, LH_CHECK_MINUTES * 60);
}
function lhSaveCopy_(text) {
  const ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('LH_SHEET_ID'));
  let sh = ss.getSheetByName('_code');
  if (!sh) { sh = ss.insertSheet('_code'); sh.hideSheet(); }
  const parts = []; for (let i = 0; i < text.length; i += 45000) parts.push([text.slice(i, i + 45000)]);
  sh.clearContents();
  sh.getRange(1, 1, parts.length, 1).setValues(parts);
}
function lhReadCopy_() {
  try {
    const ss = SpreadsheetApp.getActive() || SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('LH_SHEET_ID'));
    const sh = ss.getSheetByName('_code');
    if (!sh || !sh.getLastRow()) return '';
    return sh.getRange(1, 1, sh.getLastRow(), 1).getValues().map(r => String(r[0])).join('');
  } catch (e) { return ''; }
}

// ---- The League menu
function lhSetup() {
  const ui = lhUi_(), props = PropertiesService.getScriptProperties();
  // Run from the Apps Script editor (when the spreadsheet shows no League menu): Google asks for permission, the app
  // is loaded and the 10-minute job is scheduled. Then the rest happens back in the spreadsheet: League, then Set Up.
  if (!ui) {
    if (props.getProperty('LH_SHEET_ID')) { console.log('Already prepared. Go back to the spreadsheet, reload it, and click League, then Set Up.'); return; }
    const ss = SpreadsheetApp.getActive(); if (!ss) { console.log('Open Apps Script from the spreadsheet (Extensions, then Apps Script) and run this again.'); return; }
    props.setProperty('LH_SHEET_ID', ss.getId());
    try { lhCode_(); lhLoad_().jobs.install(); } catch (e) { console.log('The app couldn’t be loaded yet: ' + e.message); }
    console.log('Done. Go back to the spreadsheet tab, reload it, and click League, then Set Up, to finish.');
    return;
  }
  props.setProperty('LH_SHEET_ID', SpreadsheetApp.getActive().getId());
  if (!lhGetCode_(ui)) return;
  let LH;
  try { LH = lhLoad_(); } catch (e) { ui.alert('The app couldn’t be loaded: ' + e.message); return; }
  LH.jobs.install();
  const url = lhAskWebUrl_(ui);
  if (!url) return;
  if (LH.league.load()) { lhLink(); return; }
  const code = LH.setup.code();
  // The app opens from this script's own web address, or (for an edition with its own website) from there
  const app = LH.APP_PAGE ? '' : props.getProperty('LH_APP_URL') || (LH.PRODUCT && LH.PRODUCT.appUrl) || '';
  if (!LH.APP_PAGE && !app) { ui.alert('The app’s web address is missing. Add a Script Property named LH_APP_URL with it, then click League, then Set Up, again.'); return; }
  const link = LH.APP_PAGE ? url + '?setup=' + code : app + (app.indexOf('?') > -1 ? '&' : '?') + 'setup=' + code + '&api=' + encodeURIComponent(url);
  lhShow_('Almost done', '<p>Click this link to create your league (it works once, for 3 days):</p>' + lhLinkHtml_(link, 'Create the league'));
}
// A small window with links you can click or copy
function lhShow_(title, html) {
  const page = HtmlService.createHtmlOutput('<div style="font:15px Arial,Helvetica,sans-serif;line-height:1.5">' + html + '</div>').setWidth(560).setHeight(300);
  SpreadsheetApp.getUi().showModalDialog(page, title);
}
function lhLinkHtml_(url, label) {
  const u = String(url).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return '<p><a href="' + u + '" target="_blank" style="font-weight:bold;font-size:17px">' + label + '</a></p>' +
    '<textarea readonly onclick="this.select()" style="width:100%;height:58px;font:12px monospace">' + u + '</textarea>';
}
// Gets the newest code from GitHub, asking for the GitHub key until one works (or Cancel)
function lhGetCode_(ui) {
  const props = PropertiesService.getScriptProperties();
  for (let i = 0; i < 5; i++) {
    if (LH_SOURCE.needsToken && !props.getProperty('LH_GITHUB_TOKEN')) {
      const r = ui.prompt('GitHub key', 'Paste the read-only GitHub key (it starts with github_pat_). It lets this script read the app from your private GitHub repository.', ui.ButtonSet.OK_CANCEL);
      if (r.getSelectedButton() !== ui.Button.OK) return false;
      const key = r.getResponseText().replace(/\s/g, '');
      if (!key) continue;
      props.setProperty('LH_GITHUB_TOKEN', key);
    }
    try {
      const text = lhFetchCode_();
      lhSaveCopy_(text); lhCachePut_(text); props.setProperty('LH_CODE_AT', new Date().toISOString());
      return true;
    } catch (e) {
      if (e.keyProblem) { props.deleteProperty('LH_GITHUB_TOKEN'); ui.alert('That key didn’t work', e.message + '\n\nClick OK, then paste the key again.', ui.ButtonSet.OK); continue; }
      ui.alert('The app couldn’t be loaded', e.message, ui.ButtonSet.OK);
      return false;
    }
  }
  return false;
}
function lhKey() {
  const ui = lhUi_(); if (!ui) return;
  PropertiesService.getScriptProperties().deleteProperty('LH_GITHUB_TOKEN');
  if (lhGetCode_(ui)) ui.alert('The new GitHub key works.');
}
// The web app's address (the one that ends in /exec). Google sometimes reports its test address (/dev) instead,
// which the app can't use, so it's asked for once and saved.
function lhWebUrl_() {
  const saved = PropertiesService.getScriptProperties().getProperty('LH_WEB_URL');
  if (saved) return saved;
  let u = ''; try { u = ScriptApp.getService().getUrl() || ''; } catch (e) {}
  return /\/exec$/.test(u) ? u : '';
}
function lhAskWebUrl_(ui) {
  let url = lhWebUrl_();
  for (let i = 0; !url && i < 5; i++) {
    const r = ui.prompt('The web app address', 'In Apps Script, click Deploy, then Manage deployments, and copy the "Web app" URL (it ends in /exec). Paste it here.\n\nNo deployment yet? Click Deploy, then New deployment, then the gear, then Web app. Set "Execute as" to Me and "Who has access" to Anyone, then click Deploy.', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return '';
    const t = r.getResponseText().trim();
    if (/^https:\/\/script\.google\.com\/(a\/macros\/[^\/\s]+|macros)\/s\/[\w-]+\/exec$/.test(t)) { PropertiesService.getScriptProperties().setProperty('LH_WEB_URL', t); url = t; }
    else ui.alert('That isn’t the web app address. It starts with https://script.google.com/ and ends with /exec.');
  }
  return url;
}
function lhLink() {
  if (!lhUi_()) return;
  const props = PropertiesService.getScriptProperties();
  let app = props.getProperty('LH_APP_URL') || '', self = false;
  try { const L = lhLoad_(), league = L.league.load(); self = !!L.APP_PAGE; app = self ? lhWebUrl_() : (league && league.settings.data.appUrl) || app || (L.PRODUCT && L.PRODUCT.appUrl) || ''; } catch (e) {}
  if (self) {
    // A short link that's easy to type and share (TinyURL, free, no account), made once and kept
    let short = props.getProperty('LH_SHORT_URL') || '';
    if (!short && app) { try { const r = UrlFetchApp.fetch('https://tinyurl.com/api-create.php?url=' + encodeURIComponent(app), { muteHttpExceptions: true }), t = String(r.getContentText() || '').trim(); if (r.getResponseCode() === 200 && /^https:\/\/tinyurl\.com\/[\w-]+$/.test(t)) { short = t; props.setProperty('LH_SHORT_URL', t); } } catch (e) {} }
    lhShow_('Your league', '<p><b>Your league’s app</b> (send this to your managers)</p>' + lhLinkHtml_(app, 'Open the app') +
      (short ? '<p><b>Short link</b> (the same app)</p>' + lhLinkHtml_(short, short.replace('https://', '')) : '<p>For a short link, paste the link above at <a href="https://tinyurl.com" target="_blank">tinyurl.com</a>.</p>'));
    return;
  }
  lhShow_('Your league', '<p><b>The app</b></p>' + (app ? lhLinkHtml_(app, 'Open the app') : '<p>(not set yet)</p>') +
    '<p><b>The league’s Google address</b> (the app talks to this)</p>' + lhLinkHtml_(lhWebUrl_(), 'Google address'));
}
function lhUpdateNow() {
  const ui = lhUi_(); if (!ui) return;
  CacheService.getScriptCache().remove('LH_CODE_n');
  try { lhCode_(); ui.alert('Updated to the newest version.'); } catch (e) { ui.alert('Couldn’t update: ' + e.message); }
}
function lhStatus() {
  const ui = lhUi_(); if (!ui) return;
  try { ui.alert('Status', JSON.stringify(lhLoad_().jobs.status(), null, 2), ui.ButtonSet.OK); }
  catch (e) { ui.alert('Problem: ' + e.message); }
}

// Google works out which permissions to ask for by reading this file, and the app's code is loaded later, so every
// service the app uses is named here once. This function never runs.
function lhPermissions_() {
  SpreadsheetApp.getActive(); UrlFetchApp.fetch(''); MailApp.sendEmail('', '', ''); MailApp.getRemainingDailyQuota();
  ScriptApp.newTrigger(''); CacheService.getScriptCache(); LockService.getScriptLock(); PropertiesService.getScriptProperties();
  HtmlService.createHtmlOutput('');
}
