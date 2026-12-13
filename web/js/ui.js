/*
 * The app, part 2: shared pieces, in the same look as the league site. Icons, dialogs, short messages, team logos,
 * manager names, player lines ("245 YDS, 2 TD"), game lines ("@JAX 17-24 Q3 4:12"), injury tags, and buttons that show
 * they're working.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP;
  const esc = U.esc;
  APP.esc = esc;

  const S = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const I = {
    week: '<rect x="3" y="5" width="18" height="14" rx="2" ' + S + '/><path d="M12 5v14M3 12h4M17 12h4" ' + S + '/>',
    team: '<circle cx="12" cy="8" r="4" ' + S + '/><path d="M4 21c1-4 4-6 8-6s7 2 8 6" ' + S + '/>',
    players: '<circle cx="10.5" cy="10.5" r="6.5" ' + S + '/><path d="M15.5 15.5L21 21" ' + S + '/>',
    standings: '<path d="M8 6h13M8 12h13M8 18h13" ' + S + '/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" ' + S + '/>',
    points: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2" ' + S + '/>',
    playoffs: '<path d="M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5" ' + S + '/>',
    money: '<path d="M12 2v20" ' + S + '/><path d="M17 6.5c0-1.9-2.2-3-5-3s-5 1.3-5 3.3c0 4.7 10 2.4 10 7.3 0 2-2.2 3.4-5 3.4s-5.2-1.2-5.2-3.2" ' + S + '/>',
    league: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z" ' + S + '/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3" ' + S + '/>',
    messages: '<path d="M4 5h16v11H8l-4 4z" ' + S + '/>',
    more: '<circle cx="5" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="19" cy="12" r="1.6" fill="currentColor"/>',
    draft: '<rect x="5" y="4" width="14" height="17" rx="2" ' + S + '/><path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3" ' + S + '/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66" ' + S + '/><path d="M20 4v5h-5" ' + S + '/>',
    close: '<path d="M6 6l12 12M18 6L6 18" ' + S + '/>',
    back: '<path d="M15 6l-6 6 6 6" ' + S + '/>',
    chev: '<path d="M9 6l6 6-6 6" ' + S + ' stroke-width="2.2"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3" ' + S + '/>',
    up: '<path d="M6 15l6-6 6 6" ' + S + ' stroke-width="2.4"/>',
    down: '<path d="M6 9l6 6 6-6" ' + S + ' stroke-width="2.4"/>',
    send: '<path d="M4 12l16-8-6 16-3-7z" ' + S + '/>',
    check: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M8 12.5l2.6 2.6L16 9.5" ' + S + '/>',
    info: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M12 11v5M12 7.6v.01" ' + S + ' stroke-width="2.4"/>',
    clear: '<circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M8.5 8.5l7 7M15.5 8.5l-7 7" fill="none" stroke="var(--panel)" stroke-width="2.2" stroke-linecap="round"/>',
    tv: '<rect x="3" y="5" width="18" height="12" rx="2" ' + S + '/><path d="M8 21h8M12 17v4" ' + S + '/>',
    // (This Week's tab when the season is over, and before the next one starts)
    flag: '<path d="M5 21V3.5" ' + S + '/><path d="M5 4h13l-3 4.5 3 4.5H5" ' + S + '/>',
    clock: '<circle cx="12" cy="12" r="9" ' + S + '/><path d="M12 7v5l3.5 2" ' + S + '/>'
  };
  APP.icon = (n, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + (I[n] || '') + '</svg>';
  APP.back = (href, label) => '<a class="back" href="' + href + '">' + APP.icon('back') + esc(label) + '</a>';

  // ---- Numbers, like the league site: "103.7", "1,181.3", "$250"
  // Points use the league's decimal places (1 unless it picked 2). Points scored are never rounded up; projections and
  // averages go to the nearest. A projection that has caught up with the points scored (his game is over) shows the
  // same number, so a finished 12.38 never reads "Proj. 12.4" beside "12.3".
  let decOf = null, dec = 1;
  APP.dec = () => { const b = APP.state.boot; if (b !== decOf) { decOf = b; dec = Number(U.deepGet(b, 'settings.scoring.decimals')) === 2 ? 2 : 1; } return dec; };
  APP.pts = (x) => U.pts(x, APP.dec());
  APP.projPts = (x, actual) => actual != null && Math.abs(U.num(x) - U.num(actual)) < 1e-6 ? APP.pts(actual) : U.pts(x, APP.dec(), true);
  // how far apart two scores are, from the numbers as shown
  APP.ptsGap = (a, b) => U.pts(U.floorTo(a, APP.dec()) - U.floorTo(b, APP.dec()), APP.dec(), true);
  APP.money = (x, signed) => {
    const n = Math.round((Number(x) || 0) * 100) / 100, a = Math.abs(n);
    const s = '$' + a.toLocaleString('en-US', { minimumFractionDigits: a % 1 ? 2 : 0, maximumFractionDigits: 2 });
    if (signed) return (n < 0 ? '−' : n > 0 ? '+' : '') + s;
    return (n < 0 ? '−' : '') + s;
  };
  APP.plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  APP.ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  APP.ago = (ms) => {
    if (!ms) return '';
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' hr ago';
    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };

  // ---- Messages and dialogs
  // A message that slides up from the bottom (above the tabs): wide enough to read, left-aligned, with an icon.
  // It stays longer when it says more; tapping it closes it.
  APP.toast = (msg, kind) => {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const text = String(msg || ''), bad = kind === 'error' || (!kind && /n’t|not |can’t|isn’t|wasn’t|couldn’t|only |already|too many|try again|stays put|until next week/i.test(text));
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' warn' : ''); t.setAttribute('role', bad ? 'alert' : 'status');
    t.innerHTML = APP.icon(bad ? 'info' : 'check', 'ti') + '<span>' + esc(text) + '</span>';
    t.addEventListener('click', () => t.remove());
    document.body.appendChild(t);
    setTimeout(() => t.remove(), Math.min(9000, 3200 + text.length * 45));
  };
  APP.dialog = (title, body, opts) => {
    APP.closeDialog();
    const d = document.createElement('div'); d.id = 'dlg';
    d.innerHTML = '<div class="dlg-bg" data-act="closeDialog"></div><div class="dlg' + (opts && opts.cls ? ' ' + opts.cls : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" tabindex="-1">' +
      '<button class="pc-x" type="button" data-act="closeDialog" aria-label="Close">' + APP.icon('close') + '</button><h2>' + esc(title) + '</h2>' + body + '</div>';
    document.body.appendChild(d); document.body.style.overflow = 'hidden';
    const f = d.querySelector('input:not([type=hidden]),select,textarea');
    if (f && !(opts && opts.noFocus)) setTimeout(() => f.focus(), 30); else d.querySelector('.dlg').focus({ preventScroll: true });
    return d.querySelector('.dlg');
  };
  APP.closeDialog = () => { const d = document.getElementById('dlg'); if (d) d.remove(); document.body.style.overflow = ''; };
  APP.actions.closeDialog = () => APP.closeDialog();
  // "Are you sure?" in plain words; resolves true or false
  APP.confirm = (title, text, yes, danger) => new Promise(resolve => {
    APP.dialog(title, '<p>' + text + '</p><div class="btns"><button class="btn ' + (danger ? 'danger' : 'gold') + '" id="dlgYes">' + esc(yes || 'Yes') + '</button><button class="btn" id="dlgNo">Cancel</button></div>', { noFocus: true });
    document.getElementById('dlgYes').onclick = () => { APP.closeDialog(); resolve(true); };
    document.getElementById('dlgNo').onclick = () => { APP.closeDialog(); resolve(false); };
  });
  // Runs a request with the button showing it's working; shows the result (or the plain error) and refreshes
  APP.run = (btn, a, body, ok) => {
    if (btn) { btn.disabled = true; btn.dataset.label = btn.innerHTML; btn.innerHTML = '<span class="spin"></span>'; }
    // (a save that worked: the form's changes are saved, so the page can show what the league has now)
    return APP.api(a, body).then(r => { if (btn && btn.form && APP.saved) APP.saved(btn.form); if (ok !== false) APP.toast(typeof ok === 'string' ? ok : (r.message || 'Done.')); return APP.refresh(true).then(() => r); })
      .catch(e => { APP.toast(e.message); throw e; })
      .finally(() => { if (btn && document.body.contains(btn)) { btn.disabled = false; btn.innerHTML = btn.dataset.label; } });
  };
  APP.formData = (f) => { const o = {}; new FormData(f).forEach((v, k) => { o[k] = v; }); return o; };

  // ---- Teams, managers and logos
  // A team's logo; without one (or if its picture doesn't load) its initials fill the same space, so names line up
  APP.logo = (team, cls) => {
    const b = APP.state.boot, s = b.settings, B = LH.brand, t = typeof team === 'string' ? APP.team(team) : (team || {});
    const c = 'tl' + (cls ? ' ' + cls : ''), lg = t.logo;
    const initials = '<span class="' + c + ' tlx" aria-hidden="true">' + esc(B.initials(t.name)) + '</span>';
    if (!lg) return cls === 'xs' ? '' : initials;
    let src = '';
    if (lg.type === 'stored') src = darkSrc(t.id, (APP.state.logos || {})[t.id] || '');
    else src = B.dataUrl(lg, s.brand.color);
    if (!src) return cls === 'xs' ? '' : initials;
    const fb = cls === 'xs' ? 'this.remove()' : 'var s=document.createElement(\'span\');s.className=\'' + c + ' tlx\';s.setAttribute(\'aria-hidden\',\'true\');s.textContent=this.getAttribute(\'data-i\');this.replaceWith(s)';
    return '<img class="' + c + '" src="' + esc(src) + '" alt="" loading="lazy" data-i="' + esc(B.initials(t.name)) + '"' + (lg.type === 'stored' ? ' data-lg="' + esc(t.id) + '"' : '') + ' onerror="' + fb + '">';
  };
  // ---- Logos on a plain white square: in dark mode the white square would stand out, so it comes out. The near-white
  // reached from the logo's edges turns clear, and the light pixels at the logo's own edge keep only the part that
  // isn't white. Only logos whose edges are nearly all white change, and only if what's left shows up on a dark page.
  // Kept on this device, so the right one shows at once.
  const DARK_KEY = 'lh_logos_dark_v1', sig = (src) => src.length + ':' + src.slice(-48), darkDone = {};
  let darkSaved = {};
  try { darkSaved = JSON.parse(localStorage.getItem(DARK_KEY) || '{}') || {}; } catch (e) { darkSaved = {}; }
  APP.isDark = () => { const t = document.documentElement.getAttribute('data-theme'); return t ? t === 'dark' : !(window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches); };
  const darkSrc = (id, src) => { if (!src || !APP.isDark()) return src; const d = darkDone[id] || darkSaved[id]; return d && d.sig === sig(src) && d.url ? d.url : src; };
  const unwhite = (src, cb) => {
    const img = new Image();
    img.onload = () => {
      let out = '';
      try {
        const N = 128, cv = document.createElement('canvas'); cv.width = cv.height = N;
        const cx = cv.getContext('2d');
        cx.drawImage(img, 0, 0, N, N);
        const im = cx.getImageData(0, 0, N, N), a = im.data;
        const light = (q, t) => a[q + 3] > 128 && a[q] >= t && a[q + 1] >= t && a[q + 2] >= t;
        const edge = [];
        for (let k = 0; k < N; k++) edge.push(k, (N - 1) * N + k, k * N, k * N + N - 1);
        if (edge.filter(e => light(e * 4, 236)).length / edge.length >= 0.7) {
          const bg = new Uint8Array(N * N), st = edge.slice();
          let cut = 0;
          while (st.length) {
            const p = st.pop(); if (bg[p] || !light(p * 4, 250)) continue;
            bg[p] = 1; cut++;
            const x = p % N, y = (p / N) | 0;
            if (x) st.push(p - 1); if (x < N - 1) st.push(p + 1); if (y) st.push(p - N); if (y < N - 1) st.push(p + N);
          }
          for (let p = 0; p < N * N; p++) {
            const q = p * 4, x = p % N, y = (p / N) | 0;
            if (bg[p]) { a[q + 3] = 0; continue; }
            if (!((x && bg[p - 1]) || (x < N - 1 && bg[p + 1]) || (y && bg[p - N]) || (y < N - 1 && bg[p + N])) || !light(q, 150)) continue;
            const al = Math.min(1, 1.6 * Math.max(255 - a[q], 255 - a[q + 1], 255 - a[q + 2]) / 255);
            for (let i = 0; i < 3; i++) a[q + i] = Math.max(0, Math.min(255, Math.round((a[q + i] - (1 - al) * 255) / Math.max(al, 0.01))));
            a[q + 3] = Math.round(a[q + 3] * al);
          }
          let vis = 0, tot = 0;
          for (let p = 0; p < N * N; p++) { const q = p * 4; if (a[q + 3] < 128) continue; tot++; if (0.2126 * a[q] + 0.7152 * a[q + 1] + 0.0722 * a[q + 2] > 70) vis++; }
          if (cut > N * N * 0.08 && tot && vis / tot > 0.3) { cx.putImageData(im, 0, 0); out = cv.toDataURL('image/png'); }
        }
      } catch (e) { out = ''; }
      cb(out);
    };
    img.onerror = () => cb('');
    img.src = src;
  };
  APP.fixLogos = () => Object.keys(APP.state.logos || {}).forEach(id => {
    const src = APP.state.logos[id], sg = src && sig(src);
    if (!src || (darkDone[id] && darkDone[id].sig === sg)) return;
    darkDone[id] = { sig: sg, url: '' };
    unwhite(src, url => {
      darkDone[id] = { sig: sg, url };
      try { const keep = {}; Object.keys(darkDone).forEach(k => { if (darkDone[k].url) keep[k] = darkDone[k]; }); localStorage.setItem(DARK_KEY, JSON.stringify(keep)); } catch (e) {}
      APP.swapLogos();
    });
  });
  // Every team logo on the page shows the right picture for light or dark mode
  APP.swapLogos = () => {
    document.querySelectorAll('img[data-lg]').forEach(im => {
      const id = im.getAttribute('data-lg'), u = darkSrc(id, (APP.state.logos || {})[id] || '');
      if (u && im.getAttribute('src') !== u) im.setAttribute('src', u);
    });
    document.querySelectorAll('img[data-nfl]').forEach(im => { const u = APP.nflSrc(im.getAttribute('data-nfl')); if (im.getAttribute('src') !== u) im.setAttribute('src', u); });
  };
  if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: light)'); if (mq.addEventListener) mq.addEventListener('change', () => APP.swapLogos()); }
  APP.mname = (n) => esc(n || '');
  APP.mgr = (team) => { const t = APP.team(team); return t.manager ? '<div class="mg">' + esc(t.manager) + '</div>' : ''; };
  APP.manager = APP.mgr;
  APP.teamCell = (team, cls) => '<div class="tw">' + APP.logo(team, cls || 'sm') + '<div><div class="tn">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div>';

  // ---- Players
  APP.player = (id) => (APP.state.boot.players || {})[id] || (APP.state.extraPlayers && APP.state.extraPlayers[id]) || ((APP.state.me || {}).players || {})[id] || { n: 'Player ' + id, pos: '', tm: '' };
  // The same, with its id (for pictures)
  APP.playerWithId = (id) => Object.assign({ id: Number(id) }, APP.player(id));
  APP.pos = (pos) => LH.settings.posLabel(APP.settings(), pos);
  APP.slot = (key) => LH.settings.slotLabel(APP.settings(), key);
  APP.isDef = (p) => p && (p.pos === 'DST' || p.pos === 'DEF' || /D\/ST$/.test(String(p.n || '')));
  const INJ = { O: 'Out', D: 'Doubtful', Q: 'Questionable', IR: 'Injured Reserve', SSPD: 'Suspended', DTD: 'Day to Day' };
  // Every injury tag is red (Q, D, O, IR, SSPD alike)
  APP.injTag = (inj) => inj ? '<span class="inj" title="' + esc(INJ[inj] || inj) + '">' + esc(inj === 'SSPD' ? 'SUSP' : inj) + '</span>' : '';
  // A player's picture in a round frame (his NFL team's logo for a defense); ESPN's pictures have no background
  // big: true for the player card's picture, 'xl' for the TV pick pop-up's
  APP.photoUrl = (p, big) => {
    if (!p) return '';
    const xl = big === 'xl';
    if (APP.isDef(p)) return p.tm ? APP.nflSrc(p.tm, xl ? 300 : big ? 152 : 80) : '';
    return Number(p.id) > 0 ? 'https://a.espncdn.com/combiner/i?img=/i/headshots/nfl/players/full/' + Number(p.id) + '.png&w=' + (xl ? 350 : big ? 208 : 110) + '&h=' + (xl ? 254 : big ? 152 : 80) : '';
  };
  APP.photo = (p, cls, big) => { const u = APP.photoUrl(p, big); return '<span class="phc' + (APP.isDef(p) ? ' def' : '') + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (u ? '<img src="' + esc(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>'; };
  // An NFL team's logo from ESPN's image server (ESPN's dark-page versions in dark mode, so the Giants and Jets show up)
  APP.nflSrc = (tm, px) => 'https://a.espncdn.com/combiner/i?img=/i/teamlogos/nfl/' + (APP.isDark() ? '500-dark' : '500') + '/' + String(tm).toLowerCase() + '.png&w=' + (px || 40) + '&h=' + (px || 40);
  // The small one after a player's name
  APP.nflLogo = (tm, cls) => { if (!tm || tm === 'FA') return ''; return '<img class="nfl' + (cls ? ' ' + cls : '') + '" src="' + esc(APP.nflSrc(tm)) + '" data-nfl="' + esc(tm) + '" alt="' + esc(tm) + '" title="' + esc(tm) + '" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">'; };
  APP.injName = (inj) => INJ[inj] || inj;
  APP.injShort = (inj) => inj === 'SSPD' ? 'SUSP' : inj;
  // A player's injury report from ESPN (status, injury, estimated return), read straight from ESPN by the browser
  const injAsk = {};
  APP.injuryReport = (id) => injAsk[id] || (injAsk[id] = fetch('https://site.api.espn.com/apis/common/v3/sports/football/nfl/athletes/' + Number(id))
    .then(r => r.ok ? r.json() : null).then(d => {
      const i = d && d.athlete && (d.athlete.injuries || [])[0], x = (i && i.details) || {};
      return i && i.status && i.status !== 'Active' ? { status: i.status, type: x.type && x.type !== 'Not Specified' ? x.type : '', back: x.returnDate || '' } : null;
    }).catch(() => null));
  // A player's season so far: ESPN's actual stats added up, in this league's scoring, and his average a game
  const seaAsk = {};
  APP.seasonLine = (id) => {
    if (seaAsk[id]) return seaAsk[id];
    const s = APP.settings(), yr = Number(s.league.season);
    const filter = { filterIds: { value: [Number(id)] }, filterStatsForSourceIds: { value: [0] }, filterStatsForSplitTypeIds: { value: [0] }, filterStatsForExternalIds: { value: [yr] } };
    return (seaAsk[id] = fetch('https://lm-api-reads.fantasy.espn.com/apis/v3/games/ffl/seasons/' + yr + '/players?view=kona_player_info', { headers: { 'X-Fantasy-Filter': JSON.stringify(filter) } })
      .then(r => r.ok ? r.json() : null).then(d => {
        const x = (d || [])[0], st = x && (x.stats || []).filter(z => Number(z.statSourceId) === 0 && Number(z.statSplitTypeId) === 0 && Number(z.seasonId) === yr)[0];
        if (!st || !st.stats) return null;
        // the season's stats added up (a defense's tiers as ESPN counts them: games in each tier)
        const pts = LH.scoring.points(st.stats, s.scoring, true), gp = Number(st.stats[210]) || 0;
        return { sp: pts, sa: gp ? U.round(pts / gp, 2) : null };
      }).catch(() => null));
  };
  APP.short = (n, pos) => { n = String(n || ''); if (pos === 'DST') return n.replace(/\s*D\/ST$/, ''); const p = n.split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : n; };
  // The player's NFL game this week, like the league site: { o: '@JAX', t: 'Sun 1:00 PM', s: 'pre'|'in'|'post', d: 'Q3 4:12', sc: [17, 24] }, 'BYE', or null
  APP.nflGame = (tm) => {
    const b = APP.state.boot, games = (b.nfl || {}).games || {};
    if (!tm || tm === 'FA') return null;
    const g = games[tm];
    // (no week on: the preseason, or after the season, there are no games, so nobody is "on a bye")
    if (!g) return b.week && b.week.shown ? 'BYE' : null;
    // (a game the NFL hasn't given a time yet: its day, then TBD)
    return { o: (g.home ? 'vs ' : '@') + g.opp, t: g.tbd ? U.when(g.at).replace(/,?\s*\d{1,2}:\d\d\s*[AP]M$/, '') + ' TBD' : U.when(g.at), s: g.s, d: g.s === 'post' && !g.d ? 'Final' : g.d, sc: g.sc };
  };
  const units = (list, sep) => list.filter(Boolean).map(u => '<span class="nw">' + esc(u) + '</span>').join(sep);
  // "Sun 1:00 PM @JAX" before the game, "17-24 Q3 4:12 @JAX" during it, "17-24 Final @JAX" after it (his team's
  // score first)
  APP.gameLine = (g) => {
    if (typeof g === 'string' && g !== 'BYE') g = APP.nflGame(g);
    if (!g || g === 'BYE') return g ? 'Bye' : '';
    if (g.s === 'pre') return units([g.t, g.o], ' ');
    const score = g.sc && (g.s === 'in' || /^Final/.test(g.d || '')) ? g.sc[0] + '-' + g.sc[1] : '';
    return units([score, g.d, g.o], ' ');
  };
  // The stat line once a player has played: QB "245 YDS, 2 TD, 1 INT"; RB/WR/TE "82 YDS, 1 TD"; K "3/3 FG, 2/2 XP"; DEF "245 YA, 2 SACK, 1 INT"
  APP.statLine = (pos, x) => {
    if (!x) return '';
    const v = (id) => Number(x[id]) || 0;
    const yds = (n, unit) => { n = Math.round(n * 10) / 10; return (n < 0 ? '−' + Math.abs(n) : n) + ' ' + (unit || 'YDS'); };
    const out = [];
    if (pos === 'DST') { if (x[127] != null) out.push(yds(v(127), 'YA')); if (v(99)) out.push(v(99) + ' SACK'); if (v(95)) out.push(v(95) + ' INT'); if (v(96)) out.push(v(96) + ' FR'); if (x[120] != null && v(120) === 0) out.push('0 PA'); }
    else if (pos === 'K') { if (v(84)) out.push(v(83) + '/' + v(84) + ' FG'); if (v(87)) out.push(v(86) + '/' + v(87) + ' XP'); }
    else if (pos === 'QB') { out.push(yds(v(3))); if (v(4)) out.push(v(4) + ' TD'); if (v(20)) out.push(v(20) + ' INT'); if (v(25)) out.push(v(25) + ' RUSH TD'); }
    else { out.push(yds(v(24) + v(42))); if (v(25) + v(43)) out.push((v(25) + v(43)) + ' TD'); }
    return units(out, ', ');
  };
  // Under a player's points: his projection before the game, the live projection during it, "Final" after it
  APP.projNum = (p) => p.started && Number(p.r) > 0 ? LH.live.player(p) : U.num(p.p);
  // Joins a line's pieces with commas, but never right after a period ("Sam T. 4-7, 9th", not "Sam T., 4-7, 9th")
  APP.joinLine = (parts) => parts.filter(Boolean).reduce((out, x, i) => out + (i ? (/\.$/.test(out) ? ' ' : ', ') : '') + x, '');
  APP.projLine = (p) => p.started ? (Number(p.r) > 0 ? 'Proj. ' + APP.projPts(LH.live.player(p), p.a) : 'Final') : 'Proj. ' + APP.projPts(p.p || 0);
})();
