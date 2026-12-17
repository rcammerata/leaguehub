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
  // Activity, newest first, 30 a page (page 1 is the newest), with each player's name: every pickup, drop, and trade
  // (a trade counts once and comes with both teams' sides; an undone move stays, marked undone), and every change the
  // commissioner made (with the commissioner's note). Fees only when the league shows them. team: just that team's.
  API.activityPage = (page, per, team) => {
    const league = G.load(), st = G.state(), s = league.settings, uni = LH.data.universe(s.league.season).p, n = per || 30;
    const shows = (t) => (t.adds || []).length || (t.drops || []).length || t.type === 'fix' || t.type === 'commish';
    const mine = (t) => !team || t.team === team || (t.type === 'trade' && t.other === team) || (t.fix && (t.fix.teams || []).some(x => x[0] === team));
    const all = (st.tx || []).filter(t => shows(t) && mine(t)), byTrade = {}, byUndo = {};
    // (a trade's two sides go together, and so do the two sides of undoing one)
    all.forEach(t => {
      if (t.type === 'trade' && t.tradeId) (byTrade[t.tradeId] = byTrade[t.tradeId] || []).push(t);
      if (t.type === 'undo' && t.undoId) (byUndo[t.undoId] = byUndo[t.undoId] || []).push(t);
    });
    const group = (t) => t.type === 'trade' && t.tradeId ? byTrade[t.tradeId] : t.type === 'undo' && t.undoId ? byUndo[t.undoId] : null;
    const main = all.filter(t => { const g = group(t); return !g || g[0] === t; }).reverse();
    const pages = Math.max(1, Math.ceil(main.length / n)), pg = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages), list = [];
    main.slice((pg - 1) * n, pg * n).forEach(t => { const g = group(t); if (g) g.forEach(x => list.push(x)); else list.push(t); });
    const players = {}, fees = s.money.enabled && s.money.showFees ? LH.money.moveFees(s, st.tx || [], G.moneyOpts(league)) : new Map();
    // (an undone move comes with the commissioner's note from undoing it)
    const undoNote = {}; (st.tx || []).forEach(t => { if (t.type === 'undo' && t.undid) undoNote[t.undid] = t.note || ''; });
    const addP = (id) => { if (id && !players[id]) { const u = uni[id] || []; players[id] = { n: u[0] || 'Player ' + id, pos: u[1] || '', tm: u[2] || '' }; } };
    list.forEach(t => { (t.adds || []).concat(t.drops || []).forEach(addP); if (t.fix) { addP(t.fix.player); (t.fix.moves || []).forEach(m => addP(m[0])); } });
    return { ok: true, page: pg, pages, total: main.length, teams: league.teams.map(t => ({ id: t.id, name: t.name })), players,
      tx: list.map(t => ({ id: t.id, at: t.at, type: t.type, team: t.team, adds: t.adds || [], drops: t.drops || [], tradeId: t.tradeId || undefined, mirror: t.mirror || undefined,
        note: t.type === 'commish' || t.type === 'undo' || t.type === 'fix' ? t.note || '' : undefined, fee: t.type === 'fix' ? undefined : fees.get(t) || undefined,
        undone: t.undone || undefined, keep: t.undone ? !!t.keepCount : t.type === 'undo' ? !!t.keep : undefined, undoneAt: t.undoneAt || undefined, undoNote: t.undone ? undoNote[t.id] || '' : undefined, undoId: t.undoId || undefined, undid: t.undid || undefined,
        fix: t.fix || undefined, counted: t.type === 'commish' && (t.adds || []).length ? !!t.counts : undefined })) };
  };
  // A finished week that changed (a commissioner's fix): its kept copy for everyone goes, so the change shows
  API.weekChanged = (league, w) => { try { CacheService.getScriptCache().remove('LH_PW_' + league.settings.league.season + '_' + Number(w)); } catch (e) {} };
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
      if (p.a === 'activity') return json(API.activityPage(p.p), p.callback);
      // (Insights for the league's own website: the numbers, one player's page, and Trending)
      if (p.a === 'insights') return json(Object.assign({ ok: true }, LH.insights.forLeague()), p.callback);
      if (p.a === 'player') return json(Object.assign({ ok: true }, LH.insights.forPlayer(p.id)), p.callback);
      if (p.a === 'trending') return json(Object.assign({ ok: true }, LH.insights.trending()), p.callback);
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
  // Adds, drops, trades, and lineups are closed in the preseason and once the league's last game is over
  const open = (league, st, sd, clk) => { const why = G.closed(league, st, sd, clk); if (why) fail(why); };
  // ---- The commissioner's changes: each one goes in the log, so the league sees it in Activity with the note
  const noteOf = (req) => String(req.note || '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, 300);
  const teamOf = (league, id) => { const t = league.teams.filter(x => x.id === String(id || ''))[0]; if (!t) fail('Pick a team.'); return t.id; };
  const fixLog = (st, clk, u, team, fix, note) => { st.tx = st.tx || []; const t = { id: U.id('x'), at: clk.now, week: clk.current, by: u.id, type: 'fix', team: team || '', adds: [], drops: [], fee: 0, fix, note: note || '' }; st.tx.push(t); return t; };
  // a week of this season that's been played (a finished one, or this one)
  const playedWeek = (league, clk, w, sd) => {
    const s = league.settings, n = Number(w);
    const begun = n >= s.schedule.startWeek && n <= S.lastWeek(s) && (clk.current == null ? !!((sd.results || {})[n] || (sd.final || {})[n]) : n <= clk.current);
    if (!n || !begun) fail('Pick a week that’s been played.');
    return n;
  };
  // the clock as it is for a week (a finished one counts as over)
  const weekClock = (clk, w) => w === clk.current ? clk : Object.assign({}, clk, { current: Math.max(clk.current || w + 1, w + 1) });
  // a team's score for a week: the final one once the week is over, the live one before that
  const teamPts = (league, st, sd, clk, w, team) => {
    if ((sd.final || {})[w]) return U.num(((sd.results || {})[w] || {})[team]);
    if (G._rows) delete G._rows[w];
    return U.num((G.scores(league, st, weekClock(clk, w), w, sd)[team] || {}).actual);
  };
  // a finished week the commissioner changed: the teams it touched get their new final scores (the rest stay as they were)
  const rescoreTeams = (league, st, sd, clk, w, teams) => {
    if (!(sd.final || {})[w] || !teams.length) return;
    if (G._rows) delete G._rows[w];
    const sc = G.scores(league, st, weekClock(clk, w), w, sd);
    sd.results[w] = sd.results[w] || {}; sd.bench = sd.bench || {}; sd.bench[w] = sd.bench[w] || {};
    teams.forEach(t => { if (sc[t]) { sd.results[w][t] = sc[t].actual; sd.bench[w][t] = sc[t].benchPts; } });
    API.weekChanged(league, w);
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
    // Insights: the numbers behind its pages, one player's page, and Trending (for anyone who can see the league)
    insights: (req) => { if (API.closed(req)) me(req); return LH.insights.forLeague(); },
    player: (req) => { if (API.closed(req)) me(req); return LH.insights.forPlayer(req.id); },
    trending: (req) => { if (API.closed(req)) me(req); return LH.insights.trending(); },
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
      open(league, st, sd, clk);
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
      open(league, st, sd, clk);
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
      open(league, st, sd, clk);
      const ctx = G.ctx(league, st, clk, u.id), rows = G.rows(league, st, clk, clk.current);
      st.rosters[team] = L.autoSet(s, st.rosters[team], ctx.info, ctx.locked, id => { const r = G.row(league, clk, clk.current, id, rows); return r.bye ? null : r.p; });
      return {};
    }),

    // ---- Players, pickups and waivers
    activity: (req) => { if (API.isPrivate()) me(req); return API.activityPage(req.page, req.team ? 100 : 30, req.team ? String(req.team) : ''); },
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
    add: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); open(league, st, sd, clk); const tx = M.addFree(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, G.ctx(league, st, clk, u.id)); LH.notify.moveNews(league, tx); return { tx }; }),
    drop: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); open(league, st, sd, clk); return { tx: M.drop(st, league.settings, team, Number(req.drop), G.ctx(league, st, clk, u.id)) }; }),
    claim: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); open(league, st, sd, clk); return { claim: M.claim(st, league.settings, team, Number(req.add), req.drop ? Number(req.drop) : null, req.bid, G.ctx(league, st, clk, u.id)) }; }),
    cancelClaim: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.cancelClaim(st, team, req.id); return {}; }),
    editClaim: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); open(league, st, sd, clk); return { claim: M.editClaim(st, league.settings, team, req.id, req.drop, req.bid, G.ctx(league, st, clk, u.id)) }; }),
    // The kicker and defense bye-week swap
    byeSwap: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); open(league, st, sd, clk); return { swap: M.byeSwap(st, league.settings, team, String(req.pos || ''), Number(req.original), req.choices || [], !!req.best, G.ctx(league, st, clk, u.id)) }; }),
    cancelSwap: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); return { swap: M.cancelSwap(st, team, req.id) }; }),
    rankClaims: (req) => change((league, st) => { const u = me(req), team = myTeam(u, req.team, league); M.rankClaims(st, team, req.ids || []); return {}; }),

    // ---- Trades
    trade: (req) => change((league, st, sd, clk) => { const u = me(req), from = myTeam(u, req.from, league); open(league, st, sd, clk); const t = M.propose(st, league.settings, from, req.to, req.give, req.get, G.ctx(league, st, clk, u.id), { dropFrom: req.dropFrom, note: req.note }); LH.notify.tradeNews(league, t, 'offered'); return { trade: t }; }),
    tradeRespond: (req) => change((league, st, sd, clk) => { const u = me(req), team = myTeam(u, req.team, league); if (req.accept) open(league, st, sd, clk); const t = M.respond(st, league.settings, team, req.id, !!req.accept, G.ctx(league, st, clk, u.id), req.dropTo); LH.notify.tradeNews(league, t, t.status); return { trade: t }; }),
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
    settings: (req) => change((league, st, sd) => {
      commish(req);
      league.settings = S.apply(league.settings, req.changes || {});
      // a longer regular season gets matchups for its new weeks (the weeks already scheduled stay as they are; a
      // league on ESPN, or copying one, gets ESPN's)
      const sc = league.settings.schedule, copying = league.settings.league.mode === 'espn' || (league.settings.data.mirror && (LH.PRODUCT || {}).espnTrial);
      if (sd && sd.schedule && !copying) {
        let fresh = null;
        for (let w = sc.startWeek; w < sc.startWeek + sc.regularWeeks; w++) if (!(sd.schedule[w] || []).length) { fresh = fresh || LH.season.makeSchedule(league.settings, league.teams); sd.schedule[w] = fresh[w]; }
      }
      ST.put('league', league);
      return { settings: league.settings };
    }),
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
    commishMove: (req) => change((league, st, sd, clk) => { const u = commish(req); teamOf(league, req.team); return { tx: M.commishMove(st, league.settings, req.team, req.adds, req.drops, G.ctx(league, st, clk, u.id), noteOf(req), !!req.count) }; }),
    // A team's lineup, this week's or a finished week's (that week's score changes with it). Shows in Activity.
    commishLineup: (req) => change((league, st, sd, clk) => {
      const u = commish(req), s = league.settings, team = teamOf(league, req.team), ctx = G.ctx(league, st, clk, u.id);
      const w = req.week ? Number(req.week) : clk.current, past = !!req.week && w !== clk.current;
      const next = (req.roster || []).map(e => ({ id: Number(e.id), slot: String(e.slot) }));
      if (!past && (s.league.mode === 'espn' || s.data.mirror)) fail('This week’s lineups come from ESPN, so change it there. A finished week’s lineup can be changed here.');
      if (past) playedWeek(league, clk, w, sd);
      if (!w) fail('There’s no week going on, so pick a finished week.');
      if (S.bestBallWeek(s, w)) fail('Lineups set themselves that week (the best possible lineup counts), so there’s nothing to change.');
      const holder = past ? (sd.lineups || {})[w] : st.rosters;
      if (!holder || !holder[team]) fail('That week’s lineups weren’t kept, so only its final scores can be changed.');
      L.check(s, holder[team], next, ctx.info, () => false);
      const was = U.byKey(holder[team], 'id'), moves = next.filter(e => was[e.id] && was[e.id].slot !== e.slot).map(e => [e.id, was[e.id].slot, e.slot]);
      if (!moves.length) fail('Nothing changed.');
      const before = teamPts(league, st, sd, clk, w, team);
      holder[team] = next.map(e => Object.assign({}, was[e.id], { slot: e.slot }));
      rescoreTeams(league, st, sd, clk, w, [team]);
      fixLog(st, clk, u, team, { kind: 'lineup', week: w, moves, from: before, to: teamPts(league, st, sd, clk, w, team) }, noteOf(req));
      return {};
    }),
    // Undo a pickup, claim, drop, or trade (keep: it still counts toward the team's transactions)
    undo: (req) => change((league, st, sd, clk) => {
      const u = commish(req), s = league.settings;
      if (s.league.mode === 'espn' || s.data.mirror) fail('Your league’s moves come from ESPN, so undo this one on ESPN. To fix a team’s count here, change its transactions.');
      return { tx: M.undo(st, s, req.id, G.ctx(league, st, clk, u.id), { keep: !!req.keep, note: noteOf(req) }) };
    }),
    // Each team's transactions this season (pickups and claims, trades, and what they cost)
    txCounts: (req) => { commish(req); const league = G.load(), st = G.state() || {}; return { counts: LH.money.txCounts(league.settings, league.teams, st.tx || [], G.moneyOpts(league)) }; },
    // A team's transaction count, changed by the commissioner (the moves in Activity stay as they are)
    txCount: (req) => change((league, st, sd, clk) => {
      const u = commish(req), s = league.settings, team = teamOf(league, req.team), want = Number(req.count);
      const cnt = () => LH.money.txCounts(s, league.teams, st.tx || [], G.moneyOpts(league))[team], c = cnt(), now = c.moves + c.trades;
      if (req.count === '' || req.count == null || !isFinite(want) || want !== Math.round(want) || want < 0) fail('Type a whole number, 0 or more.');
      if (want < c.trades) fail('It can’t be less than ' + U.plural(c.trades, 'trade') + ' (trades count too).');
      if (want === now) fail('That’s already their count.');
      const t = fixLog(st, clk, u, team, { kind: 'count', delta: want - now, from: now, to: want }, noteOf(req));
      const after = cnt(); t.fix.fees = [c.fees, after.fees];
      return { count: after };
    }),
    // A team's score for a week: the commissioner's number (clear: back to its players' points)
    fixScore: (req) => change((league, st, sd, clk) => {
      const u = commish(req), team = teamOf(league, req.team), w = playedWeek(league, clk, req.week, sd);
      const res = (sd.results || {})[w], onlyFinals = !!(sd.final || {})[w] && !!res && !(sd.lineups || {})[w], had = ((sd.manual || {})[w] || {})[team] != null;
      const before = teamPts(league, st, sd, clk, w, team);
      if (req.clear) {
        if (onlyFinals) fail('Only the final scores were kept for that week, so type the score you want.');
        if (!had) fail('That score already comes from its players’ points.');
        delete sd.manual[w][team]; if (!Object.keys(sd.manual[w]).length) delete sd.manual[w];
      } else {
        const raw = Number(req.score), v = U.round(raw, 2);
        if (req.score === '' || req.score == null || typeof req.score === 'boolean' || !isFinite(raw) || Math.abs(raw) > 1000) fail('Type a score, like 104.5.');
        if (onlyFinals) res[team] = v; else { sd.manual = sd.manual || {}; (sd.manual[w] = sd.manual[w] || {})[team] = v; }
      }
      if (!onlyFinals) rescoreTeams(league, st, sd, clk, w, [team]); else API.weekChanged(league, w);
      const after = teamPts(league, st, sd, clk, w, team);
      if (!req.clear && after === before && (had || onlyFinals)) fail('That’s already the score.');
      fixLog(st, clk, u, team, { kind: 'score', week: w, from: before, to: after, back: !!req.clear || undefined }, noteOf(req));
      return {};
    }),
    // A player's stats (and so his points), or just his points, for a week; every team that had him that week gets its
    // new score (clear: back to ESPN's stats)
    fixStats: (req) => change((league, st, sd, clk) => {
      const u = commish(req), s = league.settings, w = playedWeek(league, clk, req.week, sd), pid = Number(req.player);
      const lineups = (sd.lineups || {})[w];
      if ((sd.final || {})[w] && !lineups) fail('Only the final scores were kept for that week. Change a team’s score instead.');
      const rosterOf = (t) => (lineups && lineups[t]) || (w === clk.current ? st.rosters[t] : null) || [];
      const where = league.teams.map(t => t.id).filter(t => rosterOf(t).some(e => Number(e.id) === pid));
      const rows = G.rows(league, st, clk, w), uni = D.universe(s.league.season).p[pid];
      if (!pid || (!rows[pid] && !uni)) fail('That player isn’t in this season’s list.');
      if (!where.length) fail('Nobody had that player in week ' + w + ', so their points don’t count for any team.');
      const wc = weekClock(clk, w), pts = () => G.row(league, wc, w, pid, G.withFixes(rows, sd, w));
      sd.fixStats = sd.fixStats || {};
      const had = (sd.fixStats[w] || {})[pid] || null, raw = (rows[pid] || {}).a || {}, oldStats = (had && had.a) || raw, before = pts().a;
      const teamsBefore = where.map(t => [t, teamPts(league, st, sd, clk, w, t)]);
      let newStats;
      if (req.clear) {
        if (!had) fail('Their stats are already ESPN’s.');
        delete sd.fixStats[w][pid]; newStats = raw;
      } else {
        // (the whole stat line comes back; without one, his stats stay as they are and only the points change)
        const src = req.stats && typeof req.stats === 'object' ? req.stats : oldStats;
        newStats = {};
        Object.keys(src).slice(0, 80).forEach(k => { const v = Number(src[k]); if (/^\d{1,4}$/.test(k) && isFinite(v) && v) newStats[k] = U.round(v, 2); });
        const rawPts = req.pts === '' || req.pts == null ? null : Number(req.pts), p = rawPts == null ? null : U.round(rawPts, 2);
        if (rawPts != null && (typeof req.pts === 'boolean' || !isFinite(rawPts) || Math.abs(rawPts) > 200)) fail('Type their points, like 12.5.');
        (sd.fixStats[w] = sd.fixStats[w] || {})[pid] = { a: newStats, pts: p, by: u.id, at: clk.now };
      }
      if (sd.fixStats[w] && !Object.keys(sd.fixStats[w]).length) delete sd.fixStats[w];
      const changes = U.uniq(Object.keys(oldStats).concat(Object.keys(newStats))).filter(k => U.num(oldStats[k]) !== U.num(newStats[k])).map(k => [Number(k), U.num(oldStats[k]), U.num(newStats[k])]);
      const after = pts().a;
      if (!req.clear && !changes.length && after === before) fail('Nothing changed.');
      rescoreTeams(league, st, sd, clk, w, where);
      const teams = teamsBefore.map(x => [x[0], x[1], teamPts(league, st, sd, clk, w, x[0])]);
      const starter = where.filter(t => LH.lineup.isStarter((rosterOf(t).filter(e => Number(e.id) === pid)[0] || {}).slot))[0];
      fixLog(st, clk, u, starter || where[0] || '', { kind: 'stats', week: w, player: pid, from: before, to: after, changes, teams, back: !!req.clear || undefined, pts: !req.clear && (sd.fixStats[w] || {})[pid] && sd.fixStats[w][pid].pts != null ? true : undefined }, noteOf(req));
      return {};
    }),
    // The waiver order, set by the commissioner
    waiverOrder: (req) => change((league, st, sd, clk) => {
      const u = commish(req), ids = league.teams.map(t => t.id), order = (req.order || []).map(String);
      if (order.length !== ids.length || ids.some(id => order.indexOf(id) < 0)) fail('The order needs every team once.');
      const from = (st.order || []).slice();
      if (from.join() === order.join()) fail('That’s already the order.');
      st.order = order;
      fixLog(st, clk, u, '', { kind: 'order', from, to: order }, noteOf(req));
      return {};
    }),
    // Teams' waiver budgets in a league that bids on waivers: { budgets: { team: amount } } (or one team: team, amount)
    faab: (req) => change((league, st, sd, clk) => {
      const u = commish(req);
      if (league.settings.waivers.type !== 'faab') fail('Your league doesn’t bid on waivers.');
      const list = req.budgets && typeof req.budgets === 'object' ? req.budgets : { [String(req.team || '')]: req.amount };
      st.faab = st.faab || {};
      const ch = Object.keys(list).map(id => {
        const team = teamOf(league, id), raw = list[id], n = Number(raw), v = U.round(n, 2);
        if (raw === '' || raw == null || typeof raw === 'boolean' || !isFinite(n) || n < 0 || n > 100000) fail('Type an amount, like 40.');
        return [team, U.num(st.faab[team]), v];
      }).filter(x => x[1] !== x[2]);
      if (!ch.length) fail('Nothing changed.');
      ch.forEach(x => { st.faab[x[0]] = x[2]; fixLog(st, clk, u, x[0], { kind: 'faab', from: x[1], to: x[2] }, noteOf(req)); });
      return {};
    }),
    tradeReview: (req) => change((league, st, sd, clk) => { const u = commish(req); const t = M.review(st, league.settings, req.id, !!req.approve, G.ctx(league, st, clk, u.id)); LH.notify.tradeNews(league, t, t.status); return { trade: t }; }),
    waiversNow: (req) => change((league, st, sd, clk) => { const u = commish(req); const res = M.processWaivers(st, league.settings, G.ctx(league, st, clk, u.id)); LH.notify.waiverNews(league, res); return { results: res.length }; }),
    schedule: (req) => change((league, st, sd) => {
      commish(req);
      if (req.make) sd.schedule = LH.season.makeSchedule(league.settings, league.teams, String(Date.now()));
      if (req.week && req.games) { const ids = league.teams.map(t => t.id); req.games.forEach(g => { if (ids.indexOf(g[0]) < 0 || ids.indexOf(g[1]) < 0 || g[0] === g[1]) fail('Each game needs two different teams.'); }); sd.schedule[req.week] = req.games; }
      return { schedule: sd.schedule };
    }),
    // A finished week scored again from the latest stats (after ESPN corrects one); scores that changed show in Activity
    rescore: (req) => change((league, st, sd, clk) => {
      const u = commish(req), w = playedWeek(league, clk, req.week, sd);
      if (!(sd.final || {})[w]) fail('Week ' + w + ' isn’t over yet: its scores keep up with the games by themselves.');
      if (!(sd.lineups || {})[w]) fail('Only the final scores were kept for that week, so it can’t be scored again. Change a team’s score instead.');
      const before = U.clone((sd.results || {})[w] || {}), res = G.finalize(league, st, sd, clk, w, false);
      const teams = league.teams.filter(t => U.num(before[t.id]) !== U.num(res[t.id])).map(t => [t.id, U.num(before[t.id]), U.num(res[t.id])]);
      API.weekChanged(league, w);
      if (teams.length) fixLog(st, clk, u, '', { kind: 'rescore', week: w, teams }, noteOf(req));
      return { results: res, changed: teams.length };
    }),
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
