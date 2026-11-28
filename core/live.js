/*
 * League engine, part 6: live projections and win probability (checked against ESPN's own numbers).
 *   Offense:  live = points so far + (share of game left × projection)
 *   Defense:  live = (1 − share left) × points so far + share left × projection, plus a small mid-game bump
 *   Team:     the starters' live numbers added up, never below the points already scored (unless a defense is
 *             still playing, since a defense can lose points)
 *   Win %:    each team's final is a bell curve around its live projection that can't go below its floor; the spread
 *             starts wide before anyone plays and narrows to each position's own swing as the games are played.
 * A player row here is { pos, a (points so far), p (projection for the week), r (share of his game left, 0 to 1) }.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const V = LH.live = {};
  V.DST_BIAS = 0.25; V.TAPER = 0.12;
  V.WP_K = 1.15;
  V.SPREAD = { QB: 0.37, RB: 0.6, WR: 0.65, TE: 0.7, K: 0.5, DST: 0.85 };
  V.FLOOR = { QB: -4, RB: -2, WR: -2, TE: -2, K: -1 };

  const plateau = (x, a) => {
    a = U.clamp(a, 0, 0.5); x = U.clamp(x, 0, 1);
    if (a === 0) return x > 0 && x < 1 ? 1 : 0;
    if (x < a) return 0.5 * (1 - Math.cos(Math.PI * (x / a)));
    if (x > 1 - a) return 0.5 * (1 - Math.cos(Math.PI * ((1 - x) / a)));
    return 1;
  };
  const left = (p) => p.r == null ? 1 : U.clamp(U.num(p.r), 0, 1);

  V.player = (p) => {
    const A = U.num(p.a), P = U.num(p.p), r = left(p);
    if (p.pos !== 'DST') return A + r * P;
    let live = (1 - r) * A + r * P;
    if (p.started && r > 0 && r < 1) live += V.DST_BIAS * plateau(1 - r, V.TAPER);
    return live;
  };
  // { actual, proj } for a list of starters
  V.team = (starters) => {
    let actual = 0, proj = 0, defensePlaying = false;
    (starters || []).forEach(p => {
      actual += U.num(p.a); proj += V.player(p);
      if (p.pos === 'DST' && p.started && left(p) > 0) defensePlaying = true;
    });
    return { actual: U.round(actual, 2), proj: U.round(defensePlaying ? proj : Math.max(actual, proj), 2) };
  };

  const normCdf = (z) => {
    const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return z > 0 ? 1 - p : p;
  };
  V.normCdf = normCdf;
  const variance = (starters, w) => U.sum(starters, p => { const c = V.SPREAD[p.pos] || 0.65; return Math.pow((c + (V.WP_K - c) * w * w) * U.num(p.p), 2) * left(p); });
  const floor = (actual, starters) => (starters || []).reduce((f, p) => {
    if (!(left(p) > 0)) return f;
    const lose = p.pos === 'DST' ? null : V.FLOOR[p.pos];
    return lose == null ? -Infinity : f + lose;
  }, U.num(actual));

  // Chance team A beats team B. a and b are { actual, proj, final, starters: [player rows] }.
  V.winProb = (a, b) => {
    if (a.final && b.final) return a.actual > b.actual ? 1 : a.actual < b.actual ? 0 : 0.5;
    const all = U.num(a.proj) + U.num(b.proj);
    const leftPts = U.sum((a.starters || []).concat(b.starters || []), p => U.num(p.p) * left(p));
    const w = all > 0 ? U.clamp(leftPts / all, 0, 1) : 1;
    const A = { m: U.num(a.proj), s: Math.sqrt(variance(a.starters || [], w)), f: floor(a.actual, a.starters) };
    const B = { m: U.num(b.proj), s: Math.sqrt(variance(b.starters || [], w)), f: floor(b.actual, b.starters) };
    const sd = Math.sqrt(A.s * A.s + B.s * B.s), diff = A.m - B.m;
    if (sd < 0.01) return diff > 0 ? 1 : diff < 0 ? 0 : 0.5;
    const above = (t, x) => {
      if (t.s < 0.01) return t.m > x ? 1 : 0;
      if (x <= t.f) return 1;
      return (1 - normCdf((x - t.m) / t.s)) / Math.max(1e-12, 1 - normCdf((t.f - t.m) / t.s));
    };
    if ((A.f - A.m) / (A.s || 1) < -8 && (B.f - B.m) / (B.s || 1) < -8) return normCdf(diff / sd);
    if (B.s < 0.01) return above(A, B.m);
    if (A.s < 0.01) return 1 - above(B, A.m);
    const lo = Math.max(B.f, B.m - 8 * B.s), hi = B.m + 8 * B.s, n = 400, h = (hi - lo) / n;
    const zb = Math.max(1e-12, 1 - normCdf((lo - B.m) / B.s));
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const t = lo + i * h, z = (t - B.m) / B.s;
      sum += (i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * (Math.exp(-z * z / 2) / (2.5066283 * B.s * zb)) * above(A, t);
    }
    return U.clamp(sum * h / 3, 0, 1);
  };
  // The number shown: 1–99 until both teams are done
  V.shownPct = (prob, done) => { const p = Math.round(prob * 100); return done ? p : U.clamp(p, 1, 99); };
})(typeof globalThis !== 'undefined' ? globalThis : this);
