// The live demos, in the page (loaded after the app): the league's server answers the app right here, you can use
// the app as the commissioner, a manager, or nobody, and Start Over puts the league back the way the demo began.
// (Built by tools/live-demos.js, which saves the league in state.js as window.LH_LIVE.)
(function () {
  'use strict';
  const L = window.LH_LIVE, APP = window.APP, SRV = window.LH_SRV;
  if (!L || !APP || !SRV || !SRV.LH) return;
  const LH = SRV.LH, U = window.LH.util, esc = U.esc;
  const KEY = 'lh2_' + ((APP.C.product || {}).id || 'app') + '_' + L.key + '_';

  // Each visit starts over: nothing on this device from an earlier one (like a sign-in the league no longer has)
  const clear = () => [window.localStorage, window.sessionStorage].forEach(s => { try { Object.keys(s).filter(k => k.indexOf(KEY) === 0).forEach(k => s.removeItem(k)); } catch (e) {} });
  clear();
  window.LH_GAS.install(L.state);
  // (in a demo the other teams pick a few seconds into their turn)
  if (L.awayMs) { LH.draft.AWAY_MS = L.awayMs; window.LH.draft.AWAY_MS = L.awayMs; }

  // ---- The league's server, answering the app
  let mine = '';
  const run = (req) => {
    let out;
    try { out = JSON.parse(LH.api.doPost({ postData: { contents: JSON.stringify(req) } }).getContent()); }
    catch (e) { console.error(e); out = { ok: false, error: 'The demo had a problem: ' + (e && e.message || e) }; }
    if (L.quickDraft) others();
    return out;
  };
  // (a short wait, like a phone talking to Google)
  window.LH_ENGINE = { send: (req) => new Promise(res => setTimeout(() => res(run(req)), 40 + Math.round(Math.random() * 110))), run, LH };

  // During a live draft every other team picks on its own, a few seconds into its turn
  const others = () => {
    try {
      const d = LH.store.get('draft');
      if (!d || d.status !== 'live') return;
      const away = d.away || {}, need = d.order.filter(t => t !== mine && !away[t]);
      if (!need.length) return;
      LH.store.locked(() => {
        const d2 = LH.store.get('draft'), cur = LH.draft.current(d2);
        d2.away = d2.away || {};
        need.forEach(t => { d2.away[t] = true; });
        if (cur && need.indexOf(cur.team) > -1) d2.turnAt = Date.now();
        LH.drafting.save(d2);
      });
    } catch (e) { console.error(e); }
  };
  // ...and your own team is yours again when you sign in as its manager
  const backInDraft = () => {
    try {
      const d = LH.store.get('draft');
      if (!d || d.status !== 'live' || !mine || !(d.away || {})[mine]) return;
      LH.store.locked(() => { const d2 = LH.store.get('draft'); delete d2.away[mine]; const cur = LH.draft.current(d2); if (cur && cur.team === mine) d2.turnAt = Date.now(); LH.drafting.save(d2); });
    } catch (e) { console.error(e); }
  };

  // ---- Who's using the app
  const fresh = JSON.parse(JSON.stringify(Object.assign({}, APP.state, { boot: null, me: null, token: '', busy: false })));
  const roleOf = (id) => L.roles.filter(r => r.id === id)[0] || L.roles[0];
  let who = '';
  const signIn = (id) => {
    const r = roleOf(id);
    let ok = false;
    if (r.login) { const out = run({ a: 'login', login: r.login, password: r.password }); if (out.ok) { APP.signedIn(out); ok = true; } }
    if (!ok) APP.signedOut();
    who = r.id; mine = ok ? r.team || '' : '';
    if (L.quickDraft) { backInDraft(); others(); }
  };
  // (the demos page can open a demo as someone in particular: ?as=commish, manager, or visitor; a demo on a website is
  // always the commissioner's)
  const asked = L.fixed ? '' : (location.search.match(/[?&]as=([a-z]+)/) || [])[1];
  signIn(asked && L.roles.some(r => r.id === asked) ? asked : L.startAs || L.roles[0].id);

  APP.actions.demoAs = (el) => {
    const id = el.getAttribute('data-who');
    if (!id || id === who) return;
    if (APP.state.token) run({ a: 'logout', t: APP.state.token });
    // the app as if someone else had just opened it (the league keeps everything done so far)
    Object.keys(APP.state).forEach(k => { delete APP.state[k]; });
    Object.assign(APP.state, JSON.parse(JSON.stringify(fresh)));
    clear();
    signIn(id);
    if (location.hash && location.hash !== '#home') location.hash = '#home'; else APP.render();
    APP.refresh();
    window.scrollTo(0, 0);
  };
  APP.actions.demoReset = () => { clear(); location.reload(); };
  // (a demo on a website is just the app, with a small Demo tag next to the week; reloading starts it over)
  if (L.fixed) APP.demoTag = 'Demo';
  APP.demoBar = () => L.fixed ? '' :
    '<div class="banner demo"><p><span class="dm-who"><span class="dm-l">Viewing as</span><span class="seg dm-seg" role="group" aria-label="Viewing as">' +
    L.roles.map(r => '<button type="button" data-act="demoAs" data-who="' + esc(r.id) + '" aria-pressed="' + (r.id === who) + '">' + esc(r.label) + '</button>').join('') + '</span></span>' +
    '<span class="dm-r"><a href="' + esc(L.home || '../../index.html') + '">All Demos</a><button type="button" data-act="demoReset">Start Over</button></span></p></div>';
  const css = document.createElement('style');
  css.textContent = '.banner.demo p{gap:8px 14px;padding:8px 10px 8px 14px}.dm-who{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.dm-l{font-size:13px}' +
    '.banner .dm-seg{margin:0;padding:2px}.banner .dm-seg button{padding:6px 12px;color:var(--muted);font-weight:700;font-size:13px;border-radius:999px}' +
    '.banner .dm-seg button[aria-pressed="true"]{background:var(--gold);color:var(--on-gold)}.dm-r{display:flex;gap:16px;align-items:center;margin-left:auto}.dm-r a,.dm-r button{font-size:14px}' +
    '@media (max-width:420px){.dm-l{display:none}.banner .dm-seg button{padding:6px 9px}}';
  document.head.appendChild(css);

  // ---- What the app asks ESPN for itself, kept in the page: pictures (when the demos have their own copies; a demo on
  // a website shows ESPN's like the app does), a player's season so far, injury reports
  const PICS = window.LH_PICS;
  if (PICS) {
    APP.nflSrc = (tm) => { const k = String(tm || '').toLowerCase(); return PICS.n[(APP.isDark() ? 'd_' : 'l_') + k] || PICS.n['l_' + k] || ''; };
    APP.photoUrl = (p) => { if (!p) return ''; if (APP.isDef(p)) return p.tm ? APP.nflSrc(p.tm) : ''; return PICS.h[p.id] || ''; };
  }
  // (the set of team logos to pick from, next to the demos)
  if (L.logoBase && APP.C.product) APP.C.product.logoBase = L.logoBase;
  APP.seasonLine = (id) => {
    const st = (L.lines || {})[id], s = APP.settings();
    if (!st || !s) return Promise.resolve(null);
    const pts = window.LH.scoring.points(st, s.scoring, true), gp = Number(st[210]) || 0;
    return Promise.resolve({ sp: pts, sa: gp ? U.round(pts / gp, 2) : null });
  };
  APP.injuryReport = (id) => Promise.resolve((L.inj || {})[id] || null);
})();
