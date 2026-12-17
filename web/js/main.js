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
