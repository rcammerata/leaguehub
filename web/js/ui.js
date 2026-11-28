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
    send: '<path d="M4 12l16-8-6 16-3-7z" ' + S + '/>'
  };
  APP.icon = (n, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + (I[n] || '') + '</svg>';
  APP.back = (href, label) => '<a class="back" href="' + href + '">' + APP.icon('back') + esc(label) + '</a>';

  // ---- Numbers, like the league site: "103.7", "1,181.3", "$250"
  APP.pts = (x) => (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 });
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
  APP.toast = (msg) => {
    document.querySelectorAll('.toast').forEach(t => t.remove());
    const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  };
  APP.dialog = (title, body, opts) => {
    APP.closeDialog();
    const d = document.createElement('div'); d.id = 'dlg';
    d.innerHTML = '<div class="dlg-bg" data-act="closeDialog"></div><div class="dlg" role="dialog" aria-modal="true" aria-label="' + esc(title) + '" tabindex="-1">' +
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
    return APP.api(a, body).then(r => { if (ok !== false) APP.toast(typeof ok === 'string' ? ok : (r.message || 'Done.')); return APP.refresh(true).then(() => r); })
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
    if (lg.type === 'stored') src = (APP.state.logos || {})[t.id] || '';
    else src = B.dataUrl(lg, s.brand.color);
    if (!src) return cls === 'xs' ? '' : initials;
    const fb = cls === 'xs' ? 'this.remove()' : 'var s=document.createElement(\'span\');s.className=\'' + c + ' tlx\';s.setAttribute(\'aria-hidden\',\'true\');s.textContent=this.getAttribute(\'data-i\');this.replaceWith(s)';
    return '<img class="' + c + '" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-i="' + esc(B.initials(t.name)) + '" onerror="' + fb + '">';
  };
  APP.mname = (n) => esc(n || '');
  APP.mgr = (team) => { const t = APP.team(team); return t.manager ? '<div class="mg">' + esc(t.manager) + '</div>' : ''; };
  APP.manager = APP.mgr;
  APP.teamCell = (team, cls) => '<div class="tw">' + APP.logo(team, cls || 'sm') + '<div><div class="tn">' + esc(APP.team(team).name) + '</div>' + APP.mgr(team) + '</div></div>';

  // ---- Players
  APP.player = (id) => (APP.state.boot.players || {})[id] || (APP.state.extraPlayers && APP.state.extraPlayers[id]) || { n: 'Player ' + id, pos: '', tm: '' };
  APP.pos = (pos) => LH.settings.posLabel(APP.settings(), pos);
  APP.slot = (key) => LH.settings.slotLabel(APP.settings(), key);
  APP.isDef = (p) => p && (p.pos === 'DST' || p.pos === 'DEF' || /D\/ST$/.test(String(p.n || '')));
  const INJ = { O: 'Out', D: 'Doubtful', Q: 'Questionable', IR: 'Injured Reserve', SSPD: 'Suspended', DTD: 'Day to Day' };
  APP.injTag = (inj) => inj ? '<span class="inj' + (inj === 'Q' || inj === 'DTD' ? ' q' : '') + '" title="' + esc(INJ[inj] || inj) + '">' + esc(inj) + '</span>' : '';
  APP.injName = (inj) => INJ[inj] || inj;
  APP.short = (n, pos) => { n = String(n || ''); if (pos === 'DST') return n.replace(/\s*D\/ST$/, ''); const p = n.split(' '); return p.length > 1 ? p[0].charAt(0) + '. ' + p.slice(1).join(' ') : n; };
  // The player's NFL game this week, like the league site: { o: '@JAX', t: 'Sun 1:00 PM', s: 'pre'|'in'|'post', d: 'Q3 4:12', sc: [17, 24] }, 'BYE', or null
  APP.nflGame = (tm) => {
    const b = APP.state.boot, games = (b.nfl || {}).games || {};
    if (!tm || tm === 'FA') return null;
    const g = games[tm];
    if (!g) return 'BYE';
    return { o: (g.home ? 'vs ' : '@') + g.opp, t: U.when(g.at), s: g.s, d: g.s === 'post' && !g.d ? 'Final' : g.d, sc: g.sc };
  };
  const units = (list, sep) => list.filter(Boolean).map(u => '<span class="nw">' + esc(u) + '</span>').join(sep);
  // "@JAX Sun 1:00 PM" before the game, "@JAX 17-24 Q3 4:12" during it, "@JAX 17-24 Final" after it
  APP.gameLine = (g) => {
    if (typeof g === 'string' && g !== 'BYE') g = APP.nflGame(g);
    if (!g || g === 'BYE') return g ? 'Bye' : '';
    if (g.s === 'pre') return units([g.o, g.t], ' ');
    const score = g.sc && (g.s === 'in' || /^Final/.test(g.d || '')) ? g.sc[0] + '-' + g.sc[1] : '';
    return units([g.o, score, g.d], ' ');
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
  APP.projLine = (p) => p.started ? (Number(p.r) > 0 ? 'Projected ' + APP.pts(LH.live.player(p)) : 'Final') : 'Projected ' + APP.pts(p.p || 0);
})();
