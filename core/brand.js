/*
 * League engine, part 4: logos and colors. A logo is one of:
 *   { type: 'preset', value: 'trophy' }              a built-in icon on the league's color
 *   { type: 'initials', value: 'NL', color: '#…' }   letters on a colored badge (the default for teams)
 *   { type: 'emoji', value: '🦅', color: '#…' }      an emoji on a colored badge
 *   { type: 'url', value: 'https://…' }              a link to a picture
 * The same description draws the logo in the app, the browser tab, the home-screen icon and notifications.
 */
(function (root) {
  const LH = root.LH, U = LH.util;
  const B = LH.brand = {};

  // Simple icons on a 64×64 grid (white on the badge color)
  B.ICONS = {
    trophy: '<path d="M20 12h24v8c0 9-5 15-12 16-7-1-12-7-12-16z"/><path d="M20 15h-7c0 8 3 12 9 13M44 15h7c0 8-3 12-9 13" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/><path d="M28 36h8v8h-8zM22 46h20v6H22z"/>',
    football: '<ellipse cx="32" cy="32" rx="22" ry="13" transform="rotate(-35 32 32)"/><path d="M24 40l16-16M27 31l3 3M30 28l3 3M33 25l3 3M36 34l-3-3" stroke="#BADGE" stroke-width="2.5" stroke-linecap="round"/>',
    helmet: '<path d="M12 36c0-14 10-23 23-23 10 0 17 6 17 15v6H38v9H20c-5 0-8-3-8-7z"/><path d="M38 34h16v4H44v8h-4" fill="none" stroke="#fff" stroke-width="3" stroke-linejoin="round"/><circle cx="30" cy="30" r="3" fill="#BADGE"/>',
    shield: '<path d="M32 8l20 7v14c0 13-8 22-20 27-12-5-20-14-20-27V15z"/>',
    star: '<path d="M32 8l7 15 16 2-12 11 3 16-14-8-14 8 3-16L9 25l16-2z"/>',
    crown: '<path d="M10 22l11 9 11-15 11 15 11-9-5 24H15z"/><path d="M15 50h34v5H15z"/>',
    bolt: '<path d="M36 6L14 36h14l-4 22 22-30H32z"/>',
    flame: '<path d="M32 6c3 10 14 14 14 28a14 14 0 01-28 0c0-7 4-11 7-14 0 5 2 8 5 9-2-8 0-16 2-23z"/>',
    goalpost: '<path d="M18 10v20h28V10M32 30v24" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>',
    target: '<circle cx="32" cy="32" r="22" fill="none" stroke="#fff" stroke-width="5"/><circle cx="32" cy="32" r="12" fill="none" stroke="#fff" stroke-width="5"/><circle cx="32" cy="32" r="4"/>',
    mountain: '<path d="M6 52l18-30 10 15 7-10 17 25z"/>',
    anchor: '<circle cx="32" cy="14" r="5" fill="none" stroke="#fff" stroke-width="4"/><path d="M32 19v34M22 28h20M12 38c2 9 10 15 20 15s18-6 20-15" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round"/>'
  };
  B.ICON_NAMES = Object.keys(B.ICONS);
  B.EMOJI = ['🦅', '🐻', '🦁', '🐺', '🐯', '🦈', '🐍', '🐝', '🦬', '🐴', '🐶', '🐱', '🔥', '⚡', '💀', '👑', '🍀', '🚀', '🍕', '🍺', '💰', '🎯', '🏆', '🏈'];
  B.COLORS = ['#ffb612', '#e4572e', '#c0392b', '#d81b60', '#8e44ad', '#5e35b1', '#1e88e5', '#00897b', '#2e7d32', '#7cb342', '#6d4c41', '#546e7a'];

  B.rgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffb612; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  B.hex = (rgb) => '#' + rgb.map(x => U.clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
  B.mix = (a, b, t) => { const x = B.rgb(a), y = B.rgb(b); return B.hex(x.map((v, i) => v + (y[i] - v) * t)); };
  B.luminance = (hex) => { const c = B.rgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  B.contrast = (a, b) => { const x = B.luminance(a), y = B.luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // Hue (0-360) and how colorful a color is (0-1)
  B.hsl = (hex) => {
    const [r, g, b] = B.rgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
    if (!d) return [0, 0, l];
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [(h * 60 + 360) % 360, d / (1 - Math.abs(2 * l - 1)), l];
  };
  // 'red' or 'green' when a league color could be mistaken for "down" or "up"
  B.kind = (hex) => {
    const [h, s] = B.hsl(hex);
    if (s < 0.3) return '';
    if (h < 22 || h >= 325) return 'red';
    if (h >= 75 && h < 180) return 'green';
    return '';
  };
  B.textOn = (bg) => B.contrast(bg, '#111111') >= B.contrast(bg, '#ffffff') ? '#111111' : '#ffffff';
  // A version of the color that reads well as text on a dark or light page
  B.readable = (color, pageBg) => {
    let c = color;
    for (let i = 0; i < 10 && B.contrast(c, pageBg) < 4.5; i++) c = B.mix(c, B.luminance(pageBg) < 0.5 ? '#ffffff' : '#000000', 0.15);
    return c;
  };

  B.initials = (name) => {
    const words = String(name || '').replace(/[^A-Za-z0-9 ]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return '?';
    return (words.length === 1 ? words[0].slice(0, 2) : words.slice(0, 3).map(w => /^\d+$/.test(w) ? w : w[0]).join('').slice(0, 3)).toUpperCase();
  };

  // Checks a logo someone picked; throws a plain message when it can't be used
  // An edition's own logos: a shape in one color on a 64 by 64 square, or a full-color one that brings its own
  // background: { bg: [top, bottom], fit, art }, the art drawn on 512 by 512 (#GAP in it is the background behind it)
  B.marks = () => Object.assign({}, ((root.LH_CONFIG || {}).product || {}).marks, (root.LH.PRODUCT || {}).marks);
  B.cleanImage = (v) => {
    if (!v || typeof v !== 'object') throw new Error('Pick a logo.');
    const color = v.color && /^#[0-9a-f]{6}$/i.test(v.color) ? v.color.toLowerCase() : undefined;
    if (v.type === 'preset') { if (!B.ICONS[v.value]) throw new Error('Pick one of the logos.'); return { type: 'preset', value: v.value, color }; }
    if (v.type === 'mark') { if (!B.marks()[v.value]) throw new Error('Pick one of the logos.'); return { type: 'mark', value: v.value, color }; }
    if (v.type === 'stored') return { type: 'stored', value: String(v.value || '').replace(/[^0-9]/g, '').slice(0, 16), color };
    if (v.type === 'initials') { const t = String(v.value || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase(); if (!t) throw new Error('Type 1 to 3 letters.'); return { type: 'initials', value: t, color }; }
    if (v.type === 'emoji') { const t = String(v.value || '').trim(); if (!t || t.length > 8) throw new Error('Pick an emoji.'); return { type: 'emoji', value: t, color }; }
    if (v.type === 'url') {
      const u = String(v.value || '').trim();
      if (!/^https:\/\/[^\s"'<>]+$/i.test(u) || u.length > 600) throw new Error('Paste a link that starts with https:// (right-click a picture online and choose "Copy image address").');
      return { type: 'url', value: u };
    }
    throw new Error('Pick a logo.');
  };

  // The logo as an SVG picture (not for 'url' logos, which are just the link)
  B.svg = (logo, fallbackColor, size) => {
    const lg = logo || { type: 'preset', value: 'trophy' };
    const bg = lg.color || fallbackColor || '#ffb612', fg = B.textOn(bg);
    const s = size || 64;
    let inner;
    const own = lg.type === 'mark' ? B.marks()[lg.value] : null;
    if (own && own.art) {
      // (the same two colors twice: once for the square, once lined up behind the art; every picture has its own names)
      const id = 'lm' + (B._n = (B._n || 0) + 1), k = 64 / 512 * (own.fit || 0.8), half = 32 / k;
      const stops = '<stop offset="0" stop-color="' + own.bg[0] + '"/><stop offset="1" stop-color="' + own.bg[1] + '"/>';
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + s + '" height="' + s + '"><defs><linearGradient id="' + id + 'a" x1="0" y1="0" x2="0" y2="1">' + stops +
        '</linearGradient><linearGradient id="' + id + 'b" gradientUnits="userSpaceOnUse" x1="256" x2="256" y1="' + U.round(256 - half, 2) + '" y2="' + U.round(256 + half, 2) + '">' + stops + '</linearGradient></defs>' +
        '<rect width="64" height="64" rx="14" fill="url(#' + id + 'a)"/><g transform="translate(32 32) scale(' + U.round(k, 5) + ') translate(-256 -256)">' + own.art.replace(/#GAP/g, 'url(#' + id + 'b)') + '</g></svg>';
    }
    if (lg.type === 'initials') {
      const t = U.esc(lg.value || '?'), fs = t.length >= 3 ? 22 : t.length === 2 ? 28 : 34;
      inner = '<text x="32" y="33" text-anchor="middle" dominant-baseline="central" font-family="Archivo,Arial,Helvetica,sans-serif" font-weight="800" font-size="' + fs + '" fill="' + fg + '">' + t + '</text>';
    } else if (lg.type === 'emoji') {
      inner = '<text x="32" y="35" text-anchor="middle" dominant-baseline="central" font-size="36">' + U.esc(lg.value) + '</text>';
    } else if (own) {
      inner = '<g fill="' + fg + '" stroke="none">' + own + '</g>';
    } else {
      inner = '<g fill="' + fg + '" stroke="none">' + (B.ICONS[lg.value] || B.ICONS.trophy).replace(/#fff/g, fg).replace(/#BADGE/g, bg) + '</g>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="' + s + '" height="' + s + '"><rect width="64" height="64" rx="14" fill="' + bg + '"/>' + inner + '</svg>';
  };
  B.dataUrl = (logo, fallbackColor) => logo && logo.type === 'url' ? logo.value : 'data:image/svg+xml,' + encodeURIComponent(B.svg(logo && logo.type === 'stored' ? null : logo, fallbackColor));
  B.teamLogo = (team, leagueColor) => team && team.logo ? team.logo : { type: 'initials', value: B.initials(team && team.name), color: leagueColor };
})(typeof globalThis !== 'undefined' ? globalThis : this);
