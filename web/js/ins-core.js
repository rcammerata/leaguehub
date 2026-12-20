// Insights: the pages themselves, the same in the app and on the league's own website. Each site gives its own team
// and player pictures and its own links (H, the host), and the numbers (I) from its own data. Also here: the way back
// (INS.trail) and, on a computer, the column of smaller cards beside each main page (INS.desk).
(function () {
  'use strict';
  const SK = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
const IC = {
  insights: '<path d="M4 19V5M4 19h16" ' + SK + '/><path d="M8 15l3.5-4 3 2.5L20 7" ' + SK + '/><circle cx="20" cy="7" r="1.4" fill="currentColor"/>',
  power: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" ' + SK + '/>',
  rosters: '<rect x="3.5" y="4" width="17" height="16" rx="2.5" ' + SK + '/><path d="M3.5 9.5h17M9.5 9.5V20" ' + SK + '/>',
  odds: '<rect x="4" y="4" width="16" height="16" rx="3.5" ' + SK + '/><circle cx="9" cy="9" r="1.3" fill="currentColor"/><circle cx="15" cy="15" r="1.3" fill="currentColor"/><circle cx="15" cy="9" r="1.3" fill="currentColor"/><circle cx="9" cy="15" r="1.3" fill="currentColor"/>',
  luck: '<path d="M12 12c-2.5-4.5-7-3.5-6.5-.5.4 2.7 4 2.6 6.5.5zm0 0c4.5-2.5 3.5-7 .5-6.5-2.7.4-2.6 4-.5 6.5zm0 0c2.5 4.5 7 3.5 6.5.5-.4-2.7-4-2.6-6.5-.5zm0 0c-4.5 2.5-3.5 7-.5 6.5 2.7-.4 2.6-4 .5-6.5z" ' + SK + '/><path d="M12.5 13.5c1 2.5 2.5 4.5 4.5 6" ' + SK + '/>',
  awards: '<circle cx="12" cy="9" r="5.5" ' + SK + '/><path d="M8.6 13.3L7 21l5-2.6 5 2.6-1.6-7.7" ' + SK + '/>',
  flame: '<path d="M12 21c-3.9 0-6.5-2.6-6.5-6 0-4.2 4.3-6.2 3.8-11 3.4 1.6 5 4.4 4.8 7.2 1-.6 1.7-1.7 2-3 1.6 1.7 2.4 4 2.4 6.3 0 3.6-2.6 6.5-6.5 6.5z" ' + SK + '/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9" ' + SK + '/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" ' + SK + '/>',
  hammer: '<path d="M14.5 5.5l4 4-2 2-4-4z" ' + SK + '/><path d="M12.5 7.5l-1.5-1.5 3-3 3.5 1.5M13.5 9.5L4.5 18.5a1.4 1.4 0 0 0 2 2l9-9" ' + SK + '/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14" ' + SK + '/><path d="M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z" ' + SK + '/>',
  target: '<circle cx="12" cy="12" r="8.5" ' + SK + '/><circle cx="12" cy="12" r="4.5" ' + SK + '/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
  bench: '<path d="M4 11h16M5.5 11V7.5h13V11M6 11v7M18 11v7M4 15h16" ' + SK + '/>',
  clover: '<path d="M12 12c-2.5-4.5-7-3.5-6.5-.5.4 2.7 4 2.6 6.5.5zm0 0c4.5-2.5 3.5-7 .5-6.5-2.7.4-2.6 4-.5 6.5zm0 0c2.5 4.5 7 3.5 6.5.5-.4-2.7-4-2.6-6.5-.5zm0 0c-4.5 2.5-3.5 7-.5 6.5 2.7-.4 2.6-4 .5-6.5z" ' + SK + '/>',
  cloud: '<path d="M7 17.5h10a4 4 0 0 0 .4-8 5.5 5.5 0 0 0-10.6 1.4A3.3 3.3 0 0 0 7 17.5z" ' + SK + '/><path d="M9 20.5l1-1.5M13 20.5l1-1.5" ' + SK + '/>',
  bolt: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" ' + SK + '/>',
  up: '<path d="M4 16l5.5-5.5 4 4L20 8" ' + SK + '/><path d="M15 8h5v5" ' + SK + '/>',
  down: '<path d="M4 8l5.5 5.5 4-4L20 16" ' + SK + '/><path d="M15 16h5v-5" ' + SK + '/>',
  cal: '<rect x="4" y="5" width="16" height="15" rx="2.5" ' + SK + '/><path d="M4 10h16M8.5 3v4M15.5 3v4" ' + SK + '/>',
  spots: '<rect x="4" y="4" width="7" height="7" rx="2" ' + SK + '/><rect x="13" y="4" width="7" height="7" rx="2" ' + SK + '/><rect x="4" y="13" width="7" height="7" rx="2" ' + SK + '/><rect x="13" y="13" width="7" height="7" rx="2" ' + SK + '/>',
  bars: '<path d="M5 20v-6M10 20V8M15 20v-9M20 20V4" ' + SK + '/>',
  facts: '<circle cx="12" cy="12" r="8.5" ' + SK + '/><path d="M12 11v5.5M12 7.6v.01" ' + SK + ' stroke-width="2.4"/>',
  pulse: '<path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" ' + SK + '/>',
  meter: '<path d="M4.5 16.5a8 8 0 1 1 15 0" ' + SK + '/><path d="M12 14.5l4-5" ' + SK + '/><circle cx="12" cy="15" r="1.4" fill="currentColor"/>',
  person: '<circle cx="12" cy="8" r="4" ' + SK + '/><path d="M4 21c1-4 4-6 8-6s7 2 8 6" ' + SK + '/>',
  back: '<path d="M15 6l-6 6 6 6" ' + SK + '/>',
  week: '<rect x="3" y="5" width="18" height="14" rx="2" ' + SK + '/><path d="M12 5v14M3 12h4M17 12h4" ' + SK + '/>',
  messages: '<path d="M4 5h16v11H8l-4 4z" ' + SK + '/>',
  activity: '<path d="M7 7h11M7 7l3-3M7 7l3 3M17 17H6M17 17l-3-3M17 17l-3 3" ' + SK + '/>',
  trades: '<path d="M4 8h13l-3-3M20 16H7l3 3" ' + SK + '/>',
  money: '<path d="M12 2.5v19" ' + SK + '/><path d="M16.5 6.5c0-1.9-2-3-4.5-3s-4.5 1.3-4.5 3.3c0 4.7 9 2.4 9 7.3 0 2-2 3.4-4.5 3.4s-4.7-1.2-4.7-3.2" ' + SK + '/>',
  draft: '<rect x="5" y="4" width="14" height="17" rx="2" ' + SK + '/><path d="M9 4V2.5h6V4M9 10h6M9 14h6M9 18h3" ' + SK + '/>',
  rules: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z" ' + SK + '/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7.5h6" ' + SK + '/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" ' + SK + '/><path d="M3.5 4v4h4M12 7.5V12l3 2" ' + SK + '/>',
  gear: '<path d="M10 5.2L10.5 2.7L13.5 2.7L14 5.2A7.1 7.1 0 0 1 15.4 5.8L17.5 4.4L19.6 6.5L18.2 8.6A7.1 7.1 0 0 1 18.8 10L21.3 10.5L21.3 13.5L18.8 14A7.1 7.1 0 0 1 18.2 15.4L19.6 17.5L17.5 19.6L15.4 18.2A7.1 7.1 0 0 1 14 18.8L13.5 21.3L10.5 21.3L10 18.8A7.1 7.1 0 0 1 8.6 18.2L6.5 19.6L4.4 17.5L5.8 15.4A7.1 7.1 0 0 1 5.2 14L2.7 13.5L2.7 10.5L5.2 10A7.1 7.1 0 0 1 5.8 8.6L4.4 6.5L6.5 4.4L8.6 5.8A7.1 7.1 0 0 1 10 5.2Z" ' + SK + '/><circle cx="12" cy="12" r="3" ' + SK + '/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5" ' + SK + '/><path d="M11 18.5h2" ' + SK + '/>',
  shield: '<path d="M12 3l7.5 3v5.5c0 4.5-3.2 8.2-7.5 9.5-4.3-1.3-7.5-5-7.5-9.5V6z" ' + SK + '/><path d="M9 12l2 2 4-4" ' + SK + '/>',
  keep: '<path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z" ' + SK + '/>',
  bracket: '<path d="M3 5h5v5H3M3 14h5v5H3M8 7.5h4v9H8M12 12h4M16 9.5h5v5h-5" ' + SK + '/>',
  question: '<path d="M4 5h16v11H8l-4 4z" ' + SK + '/><path d="M10 8.7a2 2 0 1 1 2.7 1.9c-.5.2-.7.6-.7 1.1M12 13.7v.01" ' + SK + '/>',
  wand: '<path d="M4 20L15 9M13 7l4 4" ' + SK + '/><path d="M18 3v3M16.5 4.5h3M20 11v2M19 12h2M11 2.5v2M10 3.5h2" ' + SK + '/>',
  inbox: '<path d="M4 13l2.5-8h11L20 13v6H4z" ' + SK + '/><path d="M4 13h4.5l1 2.5h5l1-2.5H20" ' + SK + '/>',
  order: '<path d="M9 6h11M9 12h11M9 18h11" ' + SK + '/><path d="M4.5 7.5V4.5L3.5 5.5M3.5 13.5c.3-1 2-1.3 2.2 0 .2 1-2.2 2-2.2 3h2.3" ' + SK + '/>',
  auto: '<path d="M20 12a8 8 0 1 1-2.34-5.66" ' + SK + '/><path d="M20 4v5h-5" ' + SK + '/>',
  info: '<circle cx="12" cy="12" r="9" ' + SK + '/><path d="M12 11v5M12 7.6v.01" ' + SK + ' stroke-width="2.4"/>',
  chev: '<path d="M9 6l6 6-6 6" ' + SK + ' stroke-width="2.2"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.8-4.3 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" ' + SK + '/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" ' + SK + '/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor"/>'
};
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const r1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const sgn = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x * 10) / 10).toFixed(1);
  const pct = (x) => x >= 100 ? '100%' : x >= 99.5 ? '>99%' : x > 0 && x < 1 ? '<1%' : x === 0 ? '0%' : (x >= 10 ? Math.round(x) : Math.round(x * 10) / 10) + '%';
  // a game's chance to win, before it's over: never 0% or 100% (under 1% and over 99% instead)
  const chance = (c) => c <= 0 ? '<1%' : c >= 100 ? '>99%' : c + '%';
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const svg = (n, cls) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (cls ? ' class="' + cls + '"' : '') + '>' + (IC[n] || '') + '</svg>';
  const chip = (n, c, cls) => '<span class="ic' + (cls ? ' ' + cls : '') + '" style="--c:' + c + '">' + svg(n) + '</span>';
  // a position's tag, in its color (the same as My Team's lineup spots); anything else (Bench, R.O.S.) is plain text
  const posKey = (t) => { t = String(t || '').trim().toUpperCase(); return /^QB/.test(t) ? 'QB' : /^RB/.test(t) ? 'RB' : /^WR/.test(t) ? 'WR' : /^TE/.test(t) ? 'TE' : /FLEX|^FLX|^OP|W\/R|R\/W/.test(t) ? 'FLEX' : /^K$/.test(t) ? 'K' : /^(DEF|D\/ST|DST)$/.test(t) ? 'DEF' : ''; };
  const ptag = (label) => { const k = posKey(label); return k ? '<span class="ptag p-' + k + '">' + esc(label) + '</span>' : esc(label); };
  const HUE = { gold: 'var(--gold)', teal: '#2bb3a0', blue: '#4f8ef7', violet: '#9b7cf2', coral: '#ef7b62', green: '#3fbf7f', slate: '#8a9bb0', pink: '#e86fa4' };
  const AC = { flame: HUE.coral, snow: HUE.blue, hammer: HUE.slate, scale: HUE.violet, target: HUE.green, bench: HUE.teal, clover: HUE.green, cloud: HUE.slate, up: HUE.coral, down: HUE.blue, bolt: HUE.gold };
  const kfmt = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n);
  // the tab the Insights page is on (kept across redraws)
  let TAB = 'power';
  const TABS = [['power', 'Power', 'power'], ['rosters', 'Rosters', 'rosters'], ['odds', 'Odds', 'odds'], ['luck', 'Luck', 'luck'], ['awards', 'Awards', 'awards'], ['trend', 'Trending', 'flame']];

  // ---- The way back. A page keeps the trail of pages that led to it, so its back link goes to the page you were just
  // on, and back again from there, all the way to where you started. A link that says where it's from ("#page|Label")
  // adds to the trail; a back link, or the browser's back button, steps back along it; a link that doesn't say (a side
  // trip, like a player card's Insights, whose back link reopens the card) leaves it as it is; going anywhere else (a
  // tab, a menu) starts over. Like the browser's own back button, it always goes to the page you were just on.
  const TR = { list: [], at: '', pending: null };
  const here = () => location.hash || '#';
  const trail = {
    forward: (to, from) => {
      const h = here(); if (!to || to === h) return;
      if (!from) { if (/^#(league\/)?pi\//.test(to)) TR.pending = { to, side: true }; else { TR.list = []; TR.at = ''; TR.pending = null; } return; }
      const i = from.indexOf('|'), f = { h: i > -1 ? from.slice(0, i) : from, l: i > -1 ? from.slice(i + 1) : '' };
      if (h !== TR.at) TR.list = [];
      const t = TR.list[TR.list.length - 1]; if (!t || t.h !== f.h) TR.list.push(f);
      if (TR.list.length > 60) TR.list.shift();
      TR.at = to; TR.pending = { to };
    },
    // a back link to the last page on the trail steps back along it
    backClick: (href) => { const t = TR.list[TR.list.length - 1]; if (here() === TR.at && t && t.h === href) { TR.list.pop(); TR.at = href; TR.pending = { to: href }; } },
    // once the page has changed: true when the browser's back button stepped back along the trail (the page's back link
    // is then fixed with patch)
    arrived: () => {
      const h = here(), p = TR.pending; TR.pending = null;
      if (h === TR.at || (p && p.to === h)) return false;
      const t = TR.list[TR.list.length - 1];
      if (t && t.h === h) { TR.list.pop(); TR.at = h; return true; }
      TR.list = []; TR.at = ''; return false;
    },
    // this page's way back along the trail, or null (the page's own back link stays)
    back: () => { const t = TR.list[TR.list.length - 1]; return here() === TR.at && t ? t : null; },
    // a page's back link, pointed along the trail
    patch: (root) => {
      const t = trail.back(), a = t && root && root.querySelector('a.back'); if (!a || a.getAttribute('href') === t.h) return;
      a.setAttribute('href', t.h); const tx = [].filter.call(a.childNodes, n => n.nodeType === 3 && n.nodeValue.trim()).pop();
      if (tx) tx.nodeValue = t.l; else a.appendChild(document.createTextNode(t.l));
    }
  };

  // I: the numbers; H: the site (H.app, H.logo(t, size), H.photo(id, def, tm), H.nfl(tm), H.go(route, from), H.back(href, label),
  // H.home [href, label], H.game(teamKey) a route to the team's game this week, H.trend() the Trending rows, H.dst the
  // league's name for a team defense, like DEF)
  const build = (I, H) => {
    const L = I.league, N = L.n, teams = I.teams, byId = {}; teams.forEach(t => { byId[String(t.id)] = t; });
    const PO = !!L.po, TPL = !!L.tp, CH = L.champ || 'Championship', statLast = L.weeks[L.weeks.length - 1], APP = !!H.app;
    const slotCols = I.slotCols, tKey = (t) => String(t.id), short = (t) => t.name, DST = H.dst || 'D/ST';
    const rec = (t) => t.w + '-' + t.l + (t.tie ? '-' + t.tie : '');
    const alive = (t) => !!(t.status && t.status.st === 'alive');
    // a rank's color: about the top 30% green, the bottom 30% red, the rest yellow (with 10 teams: 1 to 3, 4 to 7, 8 to 10)
    const heat = (rank) => { const g = Math.max(1, Math.round(N * 0.3)); return rank <= g ? 'h1' : rank > N - g ? 'h5' : 'h3'; };
    // (a rank's share of a bar: #1 fills it, and each place below takes a tenth off with 10 teams, a twelfth with 12)
    const fillOf = (rank) => Math.round((N - rank + 1) / N * 1000) / 10;
    // how far a team has moved in the power rankings since right after the draft (t.start), up or down
    const moved = (t) => t.start == null ? 0 : t.start - t.power;
    const move = (t) => { const d = moved(t); return d > 0 ? '<span class="mv up" title="Up ' + d + ' since the draft">' + svg('up') + d + '</span>' : d < 0 ? '<span class="mv dn" title="Down ' + (-d) + ' since the draft">' + svg('down') + (-d) + '</span>' : ''; };
    const sh = (icon, title, note) => '<div class="sh ins-sh"><h2>' + chip(icon, HUE.gold) + '<span>' + esc(title) + '</span></h2>' + (note ? '<p class="lede">' + esc(note) + '</p>' : '') + '</div>';
    const logo = (t, size) => H.logo(t, size);
    const go = (route, from) => H.go(route, from);
    const toTeam = (t, from) => go('#ti/' + encodeURIComponent(tKey(t)), from);
    const row = (t, cls, from) => '<button type="button" class="ins-row' + (cls ? ' ' + cls : '') + (H.me && tKey(t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(t)) + '"' + toTeam(t, from) + '>';
    const head = (cols) => '<div class="ins-row hd"><span></span><span></span><span class="ins-tn"></span>' + cols + '</div>';
    const headT = (cols) => '<div class="ins-row hd"><span class="ins-th">Team</span>' + cols + '</div>';
    // (the Insights page links back to itself as it is, tab and marked team included)
    const FROM = (/^#(league\/)?insights(\/|$)/.test(location.hash) ? location.hash : '#insights') + '|Insights';

    // ---- The Insights page: six tabs
    const byPower = teams.slice().sort((a, b) => a.power - b.power);
    const powerPanel = '<div class="card list ins-list">' + byPower.map(t => row(t, '', FROM) +
        '<span class="ins-rk ins-rkc"><b>' + t.power + '</b>' + move(t) + '</span>' + logo(t) +
        '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + r1(t.avg) + ' a week</small></span>' +
        '<span class="ins-chips">' + slotCols.map(c => '<i class="hm ' + heat(t.colRank[c.key]) + '" title="' + esc(c.label) + ': ' + ordinal(t.colRank[c.key]) + '">' + esc(c.label) + '</i>').join('') + '</span>' +
        '<span class="ins-meter"><span class="bar"><i style="width:' + t.cols.power + '%"></i></span><b>' + t.cols.power + '</b></span></button>').join('') + '</div>';
    // Rosters: R.O.S. is each team's best lineup by the players' values for the weeks left; Week # is this week's
    const rcols = [{ key: 'ros', label: 'R.O.S.' }, { key: 'now', label: 'Week ' + L.cur }].concat(slotCols, [{ key: 'bench', label: 'Bench' }]);
    const byRos = teams.slice().sort((a, b) => b.cols.ros - a.cols.ros || a.power - b.power);
    const rostersPanel = '<div class="card tbl-wrap ins-tw"><table class="tbl ins-tbl" style="--cols:' + rcols.length + '"><colgroup><col class="c-team">' + rcols.map(() => '<col>').join('') + '</colgroup><thead><tr><th class="stk">Team</th>' + rcols.map(c => '<th class="num">' + esc(c.label) + '</th>').join('') + '</tr></thead><tbody>' +
      byRos.map(t => '<tr class="tap' + (H.me && tKey(t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(t)) + '"' + toTeam(t, FROM) + '><td class="stk"><span class="tn">' + esc(short(t)) + '</span></td>' + rcols.map(c => '<td class="num"><span class="hm ' + heat(t.colRank[c.key]) + '">' + t.cols[c.key] + '</span></td>').join('') + '</tr>').join('') + '</tbody></table></div>';
    let oddsPanel;
    if (PO) {
      // the real bracket: the title game, and Total Points (a league that pays it) or reaching the final. (Total Points
      // is a title too: its odds look the same as the title game's, with a bar of its own on a computer)
      const colA = TPL ? 'Total Points' : 'Final', vA = (t) => TPL ? t.tp : t.fin;
      const byT = teams.slice().sort((a, b) => b.champ - a.champ || vA(b) - vA(a) || (a.seed || 99) - (b.seed || 99) || (a.tpRank || 0) - (b.tpRank || 0));
      const sub = (t) => TPL ? (alive(t) ? 'Seed ' + t.seed : 'Out') + ', ' + ordinal(t.tpRank) + ' in points' : rec(t) + ', ' + (alive(t) ? 'Seed ' + t.seed : 'Out');
      const meter = (v) => '<span class="ins-meter"><span class="bar"><i style="width:' + Math.min(100, v) + '%"></i></span><b>' + pct(v) + '</b></span>';
      // (a long one-word name for the title game, like Championship, gets a wider column on a phone)
      oddsPanel = '<div class="card list ins-list two nr' + (TPL ? ' dual' : '') + (!/\s/.test(CH) && CH.length > 10 ? ' wide' : '') + '">' + headT('<span class="ins-c' + (TPL ? ' ins-m' : '') + '">' + esc(colA) + '</span><span class="ins-c ins-m">' + esc(CH) + '</span>') +
        byT.map((t, i) => row(t, t.champ || vA(t) ? '' : 'out', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + esc(sub(t)) + '</small></span>' +
          (TPL ? meter(vA(t)) : '<span class="ins-c">' + pct(vA(t)) + '</span>') + meter(t.champ) + '</button>').join('') + '</div>';
    } else if (APP) {
      const byOdds = teams.slice().sort((a, b) => b.odds - a.odds || b.projW - a.projW);
      oddsPanel = '<div class="card list ins-list two nr">' + headT('<span class="ins-c">Wins</span><span class="ins-c ins-m">Playoffs</span>') +
        byOdds.map((t, i) => row(t, '', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + ordinal(t.stand) + ' place</small></span>' +
          '<span class="ins-c">' + r1(t.projW) + '</span><span class="ins-meter"><span class="bar"><i style="width:' + t.odds + '%"></i></span><b>' + pct(t.odds) + '</b></span></button>').join('') + '</div>';
    } else {
      const byT = teams.slice().sort((a, b) => b.champ - a.champ || b.odds - a.odds);
      oddsPanel = '<div class="card list ins-list two nr">' + headT('<span class="ins-c">Playoffs</span><span class="ins-c ins-m">' + esc(CH) + '</span>') +
        byT.map((t, i) => row(t, t.odds ? '' : 'out', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + ', ' + ordinal(t.stand) + ' place</small></span>' +
          '<span class="ins-c">' + pct(t.odds) + '</span><span class="ins-meter"><span class="bar"><i style="width:' + Math.min(100, t.champ) + '%"></i></span><b>' + pct(t.champ) + '</b></span></button>').join('') + '</div>';
    }
    const byLuck = teams.slice().sort((a, b) => b.luck - a.luck);
    const maxLuck = Math.max(...teams.map(t => Math.abs(t.luck)), 1);
    const winsOf = (t) => t.tie ? r1(t.w + t.tie / 2) : String(t.w);
    // (Luck centered over the bars; on a computer, the team's wins, then the wins its scores earned)
    const luckPanel = '<div class="card list ins-list lk nr">' + headT('<span class="ins-c ins-w">Wins</span><span class="ins-c">Expected Wins</span><span class="ins-luck"><span class="lk-h"><small>Luck</small></span><b></b></span>') +
      byLuck.map((t, i) => row(t, '', FROM) + logo(t) + '<span class="ins-tn"><b>' + esc(short(t)) + '</b><small>' + rec(t) + '<span class="ph-only">, ' + r1(t.ew) + ' expected wins</span></small></span>' +
        '<span class="ins-c ins-w">' + winsOf(t) + '</span><span class="ins-c">' + r1(t.ew) + '</span>' +
        '<span class="ins-luck"><span class="dv"><i class="' + (t.luck >= 0 ? 'pos' : 'neg') + '" style="width:' + (Math.abs(t.luck) / maxLuck * 50) + '%"></i></span><b class="' + (t.luck >= 0 ? 'pos' : 'neg') + '">' + sgn(t.luck) + '</b></span></button>').join('') + '</div>';
    // (each award: its number, what the number is in, and a line saying what it means: who they beat and when, or when)
    const awardsPanel = '<div class="ins-awards n' + I.awards.length + '">' + I.awards.map(a => { const t = teams.filter(x => x.name === a.name)[0];
        return '<button type="button" class="card ins-aw"' + (t ? toTeam(t, FROM) : '') + '><span class="aw-h">' + chip(a.k, AC[a.k] || HUE.gold) + '<span class="aw-t">' + esc(a.title) + '</span></span>' +
          '<span class="aw-n"><b>' + esc(a.name) + '</b></span><span class="aw-v">' + (a.pre ? '<small>' + esc(a.pre) + '</small>' : '') + '<b>' + esc(a.big) + '</b>' + (a.unit ? '<small>' + esc(a.unit) + '</small>' : '') + '</span>' +
          (a.otherName ? '<span class="aw-o">over ' + esc(a.otherName) + (a.sub ? ' in ' + esc(a.sub) : '') + '</span>' : a.sub ? '<span class="aw-o">' + esc(a.sub) + '</span>' : '') + '</button>'; }).join('') + '</div>';
    // (a Trending player opens their player card, which leads to their insights; without a card, straight to the insights)
    const trendTap = (x) => x.id ? (H.card ? H.card(x) : (!H.hasPlayer || H.hasPlayer(x.id) ? go('#pi/' + encodeURIComponent(x.id), FROM) : '')) : '';
    // Trending: the most-added players in Sleeper leagues today; a free agent says FA, and a player on a team says whose
    // (on a phone, the team's name on its own line under the player's position)
    const trendPanel = () => {
      const rows = H.trend ? H.trend() : [];
      if (!rows.length) return '<div class="card"><p class="faint" style="padding:14px">' + (H.trendBusy && H.trendBusy() ? 'Getting the trending players…' : 'Nothing trending right now.') + '</p></div>';
      return '<div class="card list ins-list tr">' + rows.map((x, i) => {
        const o = x.owner ? byId[x.owner] : null, pic = x.def ? H.nfl(x.team) : x.id ? H.photo(x.id) : '';
        const tap = trendTap(x), open = !!tap;
        return (open ? '<button type="button" class="ins-row tr"' + tap + '>' : '<div class="ins-row tr">') + '<span class="ins-rk"><b>' + (i + 1) + '</b></span>' + (pic ? '<img class="tr-ph' + (x.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="tr-ph none"></span>') +
          '<span class="ins-tn"><b>' + esc(x.def ? x.name.replace(/^.* /, '') + ' ' + DST : x.name) + (x.inj ? ' <i class="tr-inj">' + esc(x.inj === 'Questionable' ? 'Q' : x.inj === 'Out' ? 'O' : x.inj.charAt(0)) + '</i>' : '') + '</b>' +
          '<small>' + ptag(x.def ? DST : x.pos || '') + ' ' + esc(x.team || 'FA') + '</small>' + (o ? '<small class="tr-team ph-only">' + esc(o.name) + '</small>' : '') + '</span>' +
          '<span class="tr-n"><b>' + kfmt(x.count) + '</b><small>adds</small></span>' +
          (o ? '<span class="tr-s own"><span class="ph-hide">' + esc(o.name) + '</span><span class="ph-only">Owned</span></span>' : '<span class="tr-s fa">FA</span>') + (open ? '</button>' : '</div>'); }).join('') + '</div>';
    };
    const insightsPage = (tab, mark) => {
      if (tab && TABS.some(x => x[0] === tab)) TAB = tab;
      const panels = { power: powerPanel, rosters: rostersPanel, odds: oddsPanel, luck: luckPanel, awards: awardsPanel, trend: TAB === 'trend' ? trendPanel() : '' };
      return H.back(H.home[0], H.home[1]) + '<div class="ins" data-mark="' + esc(mark || '') + '"><div class="ph"><h1>Insights</h1></div>' +
        '<div class="ins-tabs" role="tablist">' + TABS.map(t => '<button type="button" role="tab" data-ins-tab="' + t[0] + '" aria-pressed="' + (t[0] === TAB) + '">' + svg(t[2]) + '<span>' + t[1] + '</span></button>').join('') + '</div>' +
        TABS.map(t => '<section class="ins-p" data-panel="' + t[0] + '"' + (t[0] === TAB ? '' : ' hidden') + '>' + (t[0] === 'trend' && TAB !== 'trend' ? '' : panels[t[0]]) + '</section>').join('') + '</div>';
    };
    // (the Trending tab is drawn when it's opened)
    const panel = (name) => name === 'trend' ? trendPanel() : '';

    // ---- A team's insights
    // a bar's number sits on the bar, or above its marker line when that line is just over the bar
    const lab = (bar, mark) => mark != null && mark > bar && mark - bar < 8 ? mark : bar;
    // (each bar is the week's score, green for a win and red for a loss, and its line the team's projection for that
    // week; without the wins and losses, green is above the league's median and red below)
    const weekBars = (t) => { const nums = (a) => (a || []).filter(v => v != null && isFinite(v)), mx = Math.max(...teams.map(x => Math.max(...nums(x.weeks), ...nums(x.proj)))) * 1.04;
      const wl = (t.wl || []).some(Boolean), pr = (i) => t.proj && t.proj[i] != null ? t.proj[i] : null;
      const cols = L.weeks.map((w, i) => ({ w, v: t.weeks[i], pr: pr(i), res: wl ? t.wl[i] : APP ? '' : (t.weeks[i] >= L.medians[i] ? 'W' : 'L') })), anyPr = cols.some(c => c.pr != null);
      // (with Total Points, the playoff weeks still to come too, so the chart runs to the last week; the playoffs sit in a band)
      if (PO && TPL) for (let w = statLast + 1; w <= L.lastWeek; w++) cols.push({ w, next: true });
      const n = cols.length, k = cols.findIndex(c => c.w > L.reg), m = k < 0 ? 0 : n - k;
      const band = PO && TPL && m ? '<span class="wk-po" style="left:calc((100% - ' + (n - 1) * 4 + 'px) / ' + n + ' * ' + k + ' + ' + (k * 4 - 2) + 'px);width:calc((100% - ' + (n - 1) * 4 + 'px) / ' + n + ' * ' + m + ' + ' + ((m - 1) * 4 + 2) + 'px)"></span>' : '';
      return '<div class="card ins-chart"><div class="wk-bars' + (n > 15 ? ' many' : '') + '">' + band + cols.map(c => c.next ? '<div class="wb wnext"><span class="wb-c"></span><span class="wb-x">' + c.w + '</span></div>'
        : '<div class="wb" title="Week ' + c.w + ': ' + r1(c.v) + (c.pr != null ? ', projected ' + r1(c.pr) : '') + '"><span class="wb-c"><i class="' + (c.res === 'W' ? 'w' : c.res === 'L' ? 'l' : 't') + '" style="height:' + (c.v / mx * 100) + '%"></i>' + (c.pr != null ? '<em style="bottom:' + (c.pr / mx * 100) + '%"></em>' : '') + '<span class="wb-v" style="bottom:' + lab(c.v / mx * 100, c.pr != null ? c.pr / mx * 100 : null) + '%">' + Math.round(c.v) + '</span></span><span class="wb-x">' + c.w + '</span></div>').join('') + '</div>' +
        '<div class="ins-key">' + (wl || APP ? '<span><i class="w"></i>Win</span><span><i class="l"></i>Loss</span>' : '<span><i class="w"></i>Above the median</span><span><i class="l"></i>Below</span>') + (anyPr ? '<span><em></em>Projected</span>' : '') + (band ? '<span><i class="ipo"></i>Playoffs</span>' : '') + '</div></div>'; };
    // (a count of weeks: a shared top score counts as a part of one)
    const count = (n) => String(Math.round((Number(n) || 0) * 100) / 100);
    const seedsSet = PO || teams.some(x => x.seed);
    const teamPage = (t) => {
      const k = tKey(t), best = t.weeks.indexOf(Math.max(...t.weeks)), worst = t.weeks.indexOf(Math.min(...t.weeks)), trend = t.last3 - t.avg;
      const me = '#ti/' + encodeURIComponent(k) + '|' + t.name;
      // At a Glance, in this order: the Power Rank (and how far it has moved since the draft), Weekly High Points (in a
      // league that pays them; otherwise Top Scores, the same count of weeks with the league's top score), the title
      // game's odds, and the Total Points odds (in a league that pays Total Points; otherwise the playoff seed: the
      // projected one, by the league's own seeding, until the bracket is set, then the real one). Every tile opens all
      // the teams ranked by its number (Power and the odds open those Insights tabs with this team marked).
      const d = moved(t), oddsTo = '#insights/odds/' + encodeURIComponent(k);
      const powerTile = ['power', 'Power Rank', ordinal(t.power), d > 0 ? '<em class="up">' + svg('up') + d + '</em>' : d < 0 ? '<em class="dn">' + svg('down') + (-d) + '</em>' : '', HUE.gold, '#insights/power/' + encodeURIComponent(k)];
      const highsTile = ['star', L.whp ? 'Weekly High Points' : 'Top Scores', count(t.hs), '', HUE.teal, '#rank/highs/' + encodeURIComponent(k)];
      const seedTile = seedsSet ? ['bracket', 'Seed', t.seed ? ordinal(t.seed) : 'Out', '', HUE.violet, '#rank/seed/' + encodeURIComponent(k)] : ['order', 'Projected Seed', t.pseed ? ordinal(t.pseed) : '–', '', HUE.violet, '#rank/pseed/' + encodeURIComponent(k)];
      const tiles = [powerTile, highsTile, ['odds', CH + ' Odds', pct(t.champ), '', HUE.green, oddsTo], TPL ? ['bars', 'Total Points Odds', pct(t.tp), '', HUE.blue, oddsTo] : seedTile];
      const spots = slotCols.concat([{ key: 'bench', label: 'Bench' }]).map(c => { const r = t.colRank[c.key];
        return '<button type="button" class="sp-row"' + go('#rank/spot-' + encodeURIComponent(c.key) + '/' + encodeURIComponent(k), me) + '><span class="sp-l">' + ptag(c.label) + '</span><span class="bar ' + heat(r) + '"><i style="width:' + fillOf(r) + '%"></i></span><span class="sp-r ' + heat(r) + '">' + ordinal(r) + '</span></button>'; }).join('');
      // this week's game opens its matchup; a later one opens that team's insights
      const gameTo = H.game ? H.game(k) : '';
      const nextRow = (w, o, line, right, cls, to) => '<button type="button" class="item ins-next"' + go(to, me) + '><span class="nx-w">Wk ' + w + '</span><span class="tw">' + logo(o) + '<span class="nx-t"><span class="tn">' + esc(o.name) + '</span><span class="t2">' + esc(line) + '</span></span></span><span class="nx-p ' + (cls || '') + '">' + right + '</span></button>';
      const chanceCls = (c) => c >= 55 ? 'up' : c <= 45 ? 'dn' : '';
      let left, hasGames = false;
      if (PO) {
        const g = APP ? (t.left[0] || null) : t.game, st = t.status || {};
        if (!g) {
          const what = st.st === 'out' ? 'Lost in the ' + st.round : st.st === 'alive' ? 'Bye this week' : 'Missed the playoffs';
          left = '<div class="item ins-next po-st"><span class="nx-w">' + svg('bracket') + '</span><span class="tw"><span class="nx-t"><span class="tn">' + esc(what) + '</span>' + (TPL ? '<span class="t2">Points still count toward Total Points</span>' : '') + '</span></span><span></span></div>';
        } else {
          hasGames = true;
          const o = byId[String(g.opp)] || teams.filter(x => x.name === g.opp)[0], lv = t.live || {}, on = !APP && lv.a + lv.oa > 0, done = on && lv.a === lv.p && lv.oa === lv.op;
          const line = g.round + ', ' + (APP ? rec(o) + ', ' + ordinal(o.power) + ' in power' : (on ? r1(lv.a) + ' to ' + r1(lv.oa) + (done ? ', Final' : ', Proj. ' + r1(lv.p) + ' to ' + r1(lv.op)) : 'Proj. ' + r1(lv.p) + ' to ' + r1(lv.op)));
          left = nextRow(g.w, o, line, done || g.done ? (g.chance >= 50 ? 'Won' : 'Lost') : chance(g.chance), chanceCls(g.chance), g.w === L.cur && gameTo ? gameTo : '#ti/' + encodeURIComponent(tKey(o)));
        }
      } else if (APP) {
        hasGames = t.left.length > 0;
        left = t.left.length ? t.left.map(g => { const o = byId[String(g.opp)]; return nextRow(g.w, o, rec(o) + ', ' + ordinal(o.power) + ' in power', chance(g.chance), chanceCls(g.chance), g.w === L.cur && gameTo ? gameTo : '#ti/' + encodeURIComponent(tKey(o))); }).join('')
          : '<div class="item two"><span class="faint">No regular season games left</span></div>';
      } else {
        const g = t.live || {}, o = teams.filter(x => x.name === g.opp)[0];
        const done = g.a === g.p && g.oa === g.op && g.a + g.oa > 0;
        left = o ? nextRow(L.cur, o, r1(g.a) + ' to ' + r1(g.oa) + (done ? ', Final' : ', Proj. ' + r1(g.p) + ' to ' + r1(g.op)), done ? (g.chance >= 50 ? 'Won' : 'Lost') : chance(g.chance), chanceCls(g.chance), gameTo || '#ti/' + encodeURIComponent(tKey(o))) : '';
      }
      // Quick Facts, in this order (Last 3 Weeks and Week to Week once three weeks are played)
      const facts = [
        ['up', 'Best Week', r1(t.weeks[best]), 'Week ' + L.weeks[best], HUE.green, '#rank/best/' + encodeURIComponent(k)], ['down', 'Worst Week', r1(t.weeks[worst]), 'Week ' + L.weeks[worst], HUE.coral, '#rank/worst/' + encodeURIComponent(k)]
      ].concat(L.weeks.length >= 3 ? [
        ['pulse', 'Last 3 Weeks', r1(t.last3), (trend >= 0 ? '+' : '−') + Math.abs(trend).toFixed(1) + ' vs. average', HUE.gold, '#rank/last3/' + encodeURIComponent(k)],
        ['meter', 'Week to Week', '±' + r1(t.sd), 'Typical swing', HUE.teal, '#rank/sd/' + encodeURIComponent(k)]] : [], [
        ['scale', 'Expected Wins', r1(t.ew), t.w + (t.w === 1 ? ' actual win' : ' actual wins'), HUE.violet, '#rank/xw/' + encodeURIComponent(k)],
        ['clover', 'Luck', sgn(t.luck), 'Wins vs. expected', HUE.violet, '#insights/luck/' + encodeURIComponent(k)]]);
      // the roster, last: every player by position, best first (points per game this season); each opens their insights
      const roster = (H.roster ? H.roster(k) : []).map(p => {
        const open = p.id && (!H.hasPlayer || H.hasPlayer(p.id)), pic = p.def ? H.nfl(p.tm) : p.id ? H.photo(p.id) : '';
        return (open ? '<button type="button" class="ins-row rs"' + go('#pi/' + encodeURIComponent(p.id), me) + '>' : '<div class="ins-row rs">') + '<span class="rs-pos">' + ptag(p.pos) + '</span>' +
          (pic ? '<img class="tr-ph' + (p.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="tr-ph none"></span>') +
          '<span class="ins-tn"><b>' + esc(p.name) + (p.inj ? ' <i class="tr-inj">' + esc(({ Questionable: 'Q', Out: 'O', Doubtful: 'D', 'Injured Reserve': 'IR', Suspended: 'SUSP' })[p.inj] || String(p.inj).slice(0, 4)) + '</i>' : '') + '</b><small>' + esc(p.tm || 'FA') + (p.where ? ', ' + esc(p.where) : '') + '</small></span>' +
          '<span class="tr-n"><b>' + (p.ppg != null ? r1(p.ppg) : '–') + '</b><small>a game</small></span>' + (open ? '</button>' : '</div>'); }).join('');
      return H.back('#insights', 'Insights') + '<div class="ins team-ins">' +
        '<div class="ti-hd">' + logo(t, 'lg') + '<div><h1>' + esc(t.name) + '</h1><p class="lede">' + rec(t) + ', ' + (PO && t.seed ? 'Seed ' + t.seed : ordinal(t.stand) + ' place') + (t.mgr ? ', ' + esc(t.mgr) : '') + '</p></div></div>' +
        '<div class="ti-grid"><div class="ti-a">' + sh('insights', 'At a Glance') +
        '<div class="ti-tiles">' + tiles.map(x => '<button type="button" class="tile ti-tile" style="--c:' + x[4] + '"' + go(x[5], me) + '>' + chip(x[0], x[4]) + '<b>' + x[2] + x[3] + '</b><small>' + esc(x[1]) + '</small></button>').join('') + '</div>' +
        sh('spots', 'Position Ranks') + '<div class="card ins-spots">' + spots + '</div>' +
        sh('facts', 'Quick Facts') + '<div class="ti-facts">' + facts.map(f => '<button type="button" class="tile ti-tile fact" style="--c:' + f[4] + '"' + go(f[5], me) + '>' + chip(f[0], f[4]) + '<b>' + f[2] + '</b><small>' + esc(f[1]) + '</small><span class="t3">' + esc(f[3]) + '</span></button>').join('') + '</div>' +
        '</div><div class="ti-b">' + sh('bars', 'Week by Week') + weekBars(t) +
        sh('cal', APP ? 'Still to Play' : 'This Week', APP && hasGames ? 'Chance to win each game' : '') + '<div class="card list">' + left + '</div>' +
        (roster ? sh('rosters', 'Roster', 'Points per game this season') + '<div class="card list ins-list rs-list">' + roster + '</div>' : '') +
        '</div></div></div>';
    };

    // ---- Rankings: all the teams by one number (each team page tile and Position Ranks row opens one)
    let RK = '';
    const rankPage = (icon, color, title, rows, show, lede, mark) => H.back('#insights', 'Insights') + '<div class="ins rank-pg">' +
      '<div class="rk-hd">' + chip(icon, color) + '<div><h1>' + esc(title) + '</h1><p class="lede">' + esc(lede || 'All ' + N + ' teams, through Week ' + statLast) + '</p></div></div>' +
      '<div class="card list ins-list rk">' + rows.map(x => '<button type="button" class="ins-row' + (mark && tKey(x.t) === mark ? ' me' : '') + (H.me && tKey(x.t) === H.me ? ' mine' : '') + '" data-team="' + esc(tKey(x.t)) + '"' + toTeam(x.t, RK + '|' + title) + '>' +
        '<span class="ins-rk"><b>' + x.rank + '</b></span>' + logo(x.t) + '<span class="ins-tn"><b>' + esc(short(x.t)) + '</b><small>' + rec(x.t) + '</small></span>' +
        '<span class="rk-v">' + show(x) + '</span></button>').join('') + '</div></div>';
    // highest first; teams with the same number share a place
    const ranked = (f) => { const s = teams.map(t => ({ t, n: f(t) })).sort((a, b) => b.n - a.n); return s.map(x => Object.assign({ rank: 1 + s.filter(y => y.n > x.n).length }, x)); };
    const val = (v, unit) => '<b>' + v + '</b>' + (unit ? '<small>' + esc(unit) + '</small>' : '');
    const rank = (metric, mark) => {
      RK = '#rank/' + encodeURIComponent(metric) + (mark ? '/' + encodeURIComponent(mark) : '');
      if (metric === 'eff') return rankPage('target', HUE.teal, 'Best Lineups', ranked(t => t.eff), x => val(x.n + '%'), '', mark);
      if (metric === 'highs') return rankPage('star', HUE.teal, L.whp ? 'Weekly High Points' : 'Top Scores', ranked(t => Number(t.hs) || 0), x => val(count(x.n), x.n === 1 ? 'week' : 'weeks'), 'Weeks with the league’s top score', mark);
      // (the seeds: the bracket's, or, before it's set, where each team would be seeded if the season ended today)
      if (metric === 'seed' || metric === 'pseed') { const real = metric === 'seed', sd = (t) => real ? t.seed : t.pseed;
        const rows = teams.slice().sort((a, b) => (sd(a) || 99) - (sd(b) || 99) || a.stand - b.stand).map(t => ({ t, n: sd(t), rank: sd(t) || '–' }));
        return rankPage(real ? 'bracket' : 'order', HUE.violet, real ? 'Playoff Seeds' : 'Projected Seeds', rows, x => val(x.n ? ordinal(x.n) : 'Out'), real ? '' : 'If the season ended today', mark); }
      if (metric === 'best') return rankPage('up', HUE.green, 'Best Week', ranked(t => Math.max(...t.weeks)), x => val(r1(x.n), 'Week ' + L.weeks[x.t.weeks.indexOf(x.n)]), '', mark);
      if (metric === 'worst') return rankPage('down', HUE.coral, 'Worst Week', ranked(t => Math.min(...t.weeks)), x => val(r1(x.n), 'Week ' + L.weeks[x.t.weeks.indexOf(x.n)]), '', mark);
      if (metric === 'last3') return rankPage('pulse', HUE.gold, 'Last 3 Weeks', ranked(t => t.last3), x => val(r1(x.n), 'a week'), '', mark);
      if (metric === 'xw') return rankPage('scale', HUE.violet, 'Expected Wins', ranked(t => t.ew), x => val(r1(x.n), x.t.w + (x.t.w === 1 ? ' actual win' : ' actual wins')), '', mark);
      if (metric === 'bench') return rankPage('bench', HUE.teal, 'Left on Bench', ranked(t => t.leftTot), x => val(r1(x.n), 'points'), '', mark);
      if (metric === 'sd') return rankPage('meter', HUE.teal, 'Week to Week', ranked(t => t.sd), x => val('±' + r1(x.n), 'typical swing'), '', mark);
      const c = slotCols.concat([{ key: 'bench', label: 'Bench' }]).filter(x => 'spot-' + x.key === metric)[0];
      if (c) { const rows = teams.slice().sort((a, b) => a.colRank[c.key] - b.colRank[c.key] || b.cols[c.key] - a.cols[c.key]).map(t => ({ t, n: t.cols[c.key], rank: t.colRank[c.key] }));
        return rankPage('spots', HUE.gold, c.label + ' Ranks', rows, x => '<span class="hm ' + heat(x.rank) + '">' + x.n + '</span>', 'All ' + N + ' teams', mark); }
      return '';
    };

    // ---- A player's insights
    const playerPage = (P) => {
      const g = P.weekly, mx = Math.max(1, ...g.map(x => Math.max(x.a || 0, x.p || 0))) * 1.08, trend = P.last3 - P.ppg, ptm = byId[String(P.team)] || teams.filter(x => x.name === P.team)[0];
      // (Best Week: the player's highest score this season)
      const hi = g.filter(x => x.a != null && !x.bye && !x.out).reduce((m, x) => Math.max(m, x.a), -Infinity);
      const tiles = [
        ['pulse', 'Per Game', r1(P.ppg), '', HUE.gold], ['up', 'Last 3 Weeks', r1(P.last3), trend >= 0 ? '<em class="up">' + svg('up') + '</em>' : '<em class="dn">' + svg('down') + '</em>', HUE.coral],
        ['flame', 'Boom Weeks', P.boom + '%', '', HUE.coral], ['snow', 'Bust Weeks', P.bust + '%', '', HUE.blue],
        ['target', 'Beat Projection', P.beat + '%', '', HUE.green], ['star', 'Best Week', isFinite(hi) ? r1(hi) : '–', '', HUE.violet]
      ];
      const bars = '<div class="card ins-chart"><div class="wk-bars pl">' + g.map(x => x.bye || x.out ? '<div class="wb bye"><span class="wb-c"><span class="wb-v" style="bottom:0">' + (x.bye ? 'Bye' : 'Out') + '</span></span><span class="wb-x">' + x.w + '</span></div>'
        : '<div class="wb" title="Week ' + x.w + ': ' + (x.a == null ? '–' : r1(x.a)) + ' (projected ' + (x.p == null ? '–' : r1(x.p)) + ')"><span class="wb-c"><i class="' + (x.a != null && x.p != null && x.a >= x.p ? 'w' : 'l') + '" style="height:' + ((x.a || 0) / mx * 100) + '%"></i>' + (x.p != null ? '<em class="pj" style="bottom:' + (x.p / mx * 100) + '%"></em>' : '') + '<span class="wb-v" style="bottom:' + lab((x.a || 0) / mx * 100, x.p != null ? x.p / mx * 100 : null) + '%">' + (x.a == null ? '–' : Math.round(x.a)) + '</span></span><span class="wb-x">' + x.w + '</span></div>').join('') + '</div>' +
        '<div class="ins-key"><span><i class="w"></i>Beat projection</span><span><i class="l"></i>Missed</span><span><em class="pj"></em>Projected</span></div></div>';
      const cv = Math.max(0, Math.min(100, P.cv / 80 * 100));
      // (the best free agent who can play this week; for a free agent, the best other one)
      const vs = APP ? (P.repl ? 'The best ' + (P.team ? '' : 'other ') + 'free agent ' + P.pos + ', ' + esc(P.repl) + ', scores ' + r1(P.replPpg) + ' a game.' : '') : 'The average starting ' + P.pos + ' in the league scores ' + r1(P.avgStarter) + ' a game.';
      // (a defense: its NFL team's logo for the picture, and the league's own name for defenses)
      const def = /DEF|DST|D\/ST/.test(P.pos || ''), photo = def ? (P.tm ? H.nfl(P.tm) : '') : H.photo(P.id), nfl = !def && P.tm ? H.nfl(P.tm) : '';
      const pname = def ? String(P.name || '').replace(/\s*D\/ST$/, '') + ' ' + DST : P.name;
      return (H.playerBack ? H.playerBack(P) : H.back('#insights', 'Insights')) + '<div class="ins pl-ins">' +
        '<div class="pl-hd">' + (photo ? '<img class="pl-ph' + (def ? ' def' : '') + '" alt="" src="' + esc(photo) + '">' : '') + '<div><h1>' + esc(pname) + (nfl ? '<img class="nfl" alt="" src="' + esc(nfl) + '">' : '') + '</h1><p class="lede">' + ptag(P.pos) + (P.posRank ? ' ' + ordinal(P.posRank) + ' in points per game' : '') + (ptm ? '<br>' + esc(ptm.name) : '') + '</p></div></div>' +
        '<div class="ti-grid"><div class="ti-a">' + sh('insights', 'At a Glance') +
        '<div class="ti-tiles six">' + tiles.map(x => '<div class="tile ti-tile" style="--c:' + x[4] + '">' + chip(x[0], x[4]) + '<b>' + x[2] + x[3] + '</b><small>' + esc(x[1]) + '</small></div>').join('') + '</div>' +
        sh('meter', 'Steady or Streaky') + '<div class="card ins-cv"><div class="cv-track"><i style="left:' + cv + '%"></i></div><div class="cv-l"><span>Steady</span><span>Streaky</span></div><p>Scores swing about ' + P.cv + '% from week to week.</p></div>' +
        sh('cal', 'Rest of Season') + '<div class="card ins-ros"><div class="ros-n"><b>' + r1(P.ros) + '</b><small>' + (APP && !PO ? 'projected points left in the regular season' : 'projected points left this season') + '</small></div>' +
        '<p class="ros-s">' + (P.proj ? 'Projected ' + r1(P.proj) + ' this week.' : '<span class="iw">Out</span> this week.') + ' ' + vs + '</p></div>' +
        '</div><div class="ti-b">' + sh('bars', 'Week by Week') + bars + '</div></div></div>';
    };
    return { insights: insightsPage, team: (k) => byId[String(k)] ? teamPage(byId[String(k)]) : '', rank, player: playerPage, panel, byId };
  };

  // the Insights tabs switch right on the page (the tab is kept for the next time the page is drawn)
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-ins-tab]');
    if (!b) return;
    const root = b.closest('.ins'), name = b.getAttribute('data-ins-tab');
    if (!root) return;
    TAB = name;
    root.querySelectorAll('[data-ins-tab]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    root.querySelectorAll('.ins-p').forEach(p => { p.hidden = p.getAttribute('data-panel') !== name; });
    const p = root.querySelector('.ins-p[data-panel="' + name + '"]');
    if (p && !p.innerHTML && window.INS.panelFor) p.innerHTML = window.INS.panelFor(name);
    if (window.INS.onTab) window.INS.onTab(root);
  });
  // ---- On a computer (1100 pixels wide or more): the page, with a column of smaller cards beside it, so what goes with
  // the page stays in view and there's less going back and forth. Each site picks the cards for each of its pages;
  // H.link(route, from) makes a card's links (the way back included), H.logo(t) a team's picture, and H.pages names the
  // pages a card's See All opens. A card: an icon and a title, a few rows, and a link to its own page.
  const desk = (() => {
    const mq = window.matchMedia ? window.matchMedia('(min-width:1100px)') : null;
    const n1 = (x) => (Number(x) || 0).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    // (o.head: a heading over the numbers at the right, the numbers centered under it)
    const card = (o) => '<section class="card dk-card' + (o.head ? ' dk-cv' : '') + '"' + (o.id ? ' data-dk="' + esc(o.id) + '"' : '') + '><div class="dk-h">' + chip(o.icon, o.color || HUE.gold) + '<h3>' + esc(o.title) + '</h3>' +
      (o.all ? '<a class="dk-all"' + o.all + '>' + esc(o.allLabel || 'See All') + '</a>' : '') + '</div>' + (o.note ? '<p class="dk-note">' + esc(o.note) + '</p>' : '') +
      (o.head ? '<div class="dk-hd"><span></span><span></span><span>' + esc(o.head) + '</span></div>' : '') +
      '<div class="dk-rows">' + (o.rows && o.rows.filter(Boolean).length ? o.rows.join('') : '<p class="dk-none">' + esc(o.none || 'Nothing yet') + '</p>') + '</div></section>';
    // a row: a rank, a picture, a name over a smaller line, and a number (over a smaller word) at the right
    const row = (o) => { const tag = o.link ? 'a' : 'div', rk = o.rank != null && o.rank !== '';
      return '<' + tag + ' class="dk-row' + (rk ? ' has-rk' : '') + (o.cls ? ' ' + o.cls : '') + '"' + (o.link || '') + '>' + (rk ? '<span class="dk-rk">' + esc(o.rank) + '</span>' : '') +
        '<span class="dk-pic">' + (o.pic || '') + '</span><span class="dk-tn"><b>' + esc(o.name) + '</b>' + (o.sub ? '<small>' + o.sub + '</small>' : '') + '</span>' +
        '<span class="dk-v">' + (o.val != null ? '<b>' + o.val + '</b>' : '') + (o.vsub ? '<small>' + esc(o.vsub) + '</small>' : '') + '</span></' + tag + '>'; };
    // the cards any site can show, from Insights' numbers (I)
    const cards = (I, H, from) => {
      const L = I.league, teams = I.teams, CH = L.champ || 'Championship', PO = !!L.po, TPL = !!L.tp;
      const link = (r) => H.link(r, from), toTeam = (t) => link('#ti/' + encodeURIComponent(String(t.id))), logo = (t) => H.logo(t);
      const rec = (t) => t.w + '-' + t.l + (t.tie ? '-' + t.tie : '');
      // (weeks with the league's top score: the site's own count, or worked out from the weekly scores)
      const highs = (t) => { if (t.hs != null) return t.hs; let c = 0; L.weeks.forEach((w, i) => { const mx = Math.max(...teams.map(x => x.weeks[i] || 0)); if (mx > 0 && t.weeks[i] === mx) c++; }); return c; };
      const move = (t) => { const d = t.start == null ? 0 : t.start - t.power; return d > 0 ? '<span class="mv up" title="Up ' + d + ' since the draft">' + svg('up') + d + '</span>' : d < 0 ? '<span class="mv dn" title="Down ' + (-d) + ' since the draft">' + svg('down') + (-d) + '</span>' : '<span class="mv">–</span>'; };
      return {
        points: (n) => { const s = teams.slice().sort((a, b) => b.tpTotal - a.tpTotal).slice(0, n || 5);
          return card({ id: 'points', icon: 'bars', color: HUE.blue, title: 'Total Points', all: link(H.pages.points), rows: s.map((t, i) => row({ link: toTeam(t), rank: i + 1, pic: logo(t), name: t.name, sub: i ? n1(s[0].tpTotal - t.tpTotal) + ' behind' : 'Leader', val: n1(t.tpTotal) })) }); },
        standings: (n) => { const s = teams.slice().sort((a, b) => a.stand - b.stand).slice(0, n || 8);
          return card({ id: 'standings', icon: 'order', color: HUE.violet, title: 'Standings', all: link(H.pages.standings), rows: s.map(t => row({ link: toTeam(t), rank: t.stand, pic: logo(t), name: t.name, sub: n1(t.pf) + ' points', val: rec(t) })) }); },
        power: (n) => { const s = teams.slice().sort((a, b) => a.power - b.power).slice(0, n || 5);
          return card({ id: 'power', icon: 'power', color: HUE.gold, title: 'Power Rankings', all: link(H.pages.power), rows: s.map(t => row({ link: toTeam(t), rank: t.power, pic: logo(t), name: t.name, sub: rec(t) + ', ' + r1(t.avg) + ' a week', val: move(t) })) }); },
        odds: (n) => {
          if (PO) { const s = teams.filter(t => t.status && t.status.st === 'alive').sort((a, b) => b.champ - a.champ || (a.seed || 99) - (b.seed || 99));
            return card({ id: 'odds', icon: 'odds', color: HUE.green, title: CH + ' Odds', all: link(H.pages.odds), none: 'No team left', rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: 'Seed ' + t.seed, val: pct(t.champ) })) }); }
          const s = teams.slice().sort((a, b) => b.odds - a.odds || b.projW - a.projW).slice(0, n || 8);
          return card({ id: 'odds', icon: 'odds', color: HUE.green, title: 'Playoff Odds', all: link(H.pages.odds), rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: rec(t), val: pct(t.odds) })) }); },
        tpOdds: (n) => { if (!TPL) return ''; const s = teams.slice().sort((a, b) => b.tp - a.tp || b.tpTotal - a.tpTotal).slice(0, n || 5);
          return card({ id: 'tpodds', icon: 'bars', color: HUE.blue, title: 'Total Points Odds', all: link(H.pages.odds), rows: s.map(t => row({ link: toTeam(t), pic: logo(t), name: t.name, sub: n1(t.tpTotal) + ' points', val: pct(t.tp) })) }); },
        highs: (n) => { const s = teams.map(t => ({ t, c: highs(t) })).filter(x => x.c > 0).sort((a, b) => b.c - a.c || b.t.tpTotal - a.t.tpTotal).slice(0, n || 5);
          return card({ id: 'highs', icon: 'star', color: HUE.teal, title: 'Weekly High Points', note: 'Weeks with the league’s top score', rows: s.map(x => row({ link: toTeam(x.t), pic: logo(x.t), name: x.t.name, sub: rec(x.t), val: String(x.c), vsub: x.c === 1 ? 'week' : 'weeks' })) }); },
        trend: (n) => { const rs = (H.trend ? H.trend() : []).slice(0, n || 5);
          return card({ id: 'trend', icon: 'flame', color: HUE.coral, title: 'Trending', all: link(H.pages.trend), none: 'Nothing trending right now', rows: rs.map((x, i) => {
            const open = x.id && (!H.hasPlayer || H.hasPlayer(x.id)), pic = x.def ? H.nfl(x.team) : x.id ? H.photo(x.id) : '';
            return row({ link: x.id && H.card ? H.card(x) : open ? link('#pi/' + encodeURIComponent(x.id)) : '', rank: i + 1, pic: pic ? '<img class="dk-ph' + (x.def ? ' def' : '') + '" alt="" src="' + esc(pic) + '">' : '<span class="dk-ph"></span>',
              name: x.def ? x.name.replace(/^.* /, '') + ' ' + (H.dst || 'D/ST') : x.name, sub: ptag(x.def ? H.dst || 'D/ST' : x.pos || '') + ' ' + esc(x.team || 'FA'), val: kfmt(x.count), vsub: 'adds' }); }) }); }
      };
    };
    // the column starts level with the page's first card (not its heading), and stays in view as the page scrolls only
    // when all of it fits in the window (under the header). (Something as wide as the page and the column together,
    // .dk-wide, comes before the column: it starts beside the first card under it.)
    const fit = (side) => {
      if (!side || !side.parentNode) return;
      const main = side.parentNode.querySelector('main'), view = main && (main.querySelector('[data-view]:not([hidden])') || main);
      const first = view ? [].find.call(view.querySelectorAll('.card, .tile, .tbl-wrap'), el => !el.closest('.dk-side') && !el.closest('.dk-wide') && el.getBoundingClientRect().height > 0) : null;
      const off = first ? Math.max(0, Math.round(first.getBoundingClientRect().top - main.getBoundingClientRect().top)) : 22;
      if (side.style.marginTop !== off + 'px') side.style.marginTop = off + 'px';
      side.classList.toggle('stick', side.offsetHeight + 88 <= window.innerHeight);
    };
    return { on: () => !!(mq && mq.matches), mq, card, row, n1, cards, fit };
  })();
  window.INS = { IC, svg, chip, ptag, HUE, esc, r1, sgn, pct, chance, ordinal, build, trail, desk, tab: () => TAB, setTab: (t) => { TAB = t; } };
})();
