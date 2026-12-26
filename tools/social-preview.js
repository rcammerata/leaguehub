// The picture a shared link shows (GitHub's social preview, the website, the guides, and the demo): the logo, the name,
// and a play drawn up on the board. No app screens and no feature list, so it stays right through changes; it's only
// made again when the name or logo changes (then it's uploaded to GitHub by hand): node tools/social-preview.js <out.jpg> [edition]
const path = require('path'), { chromium } = require('playwright'), SC = require('./scene');
const P = require('../products/' + (process.argv[3] || 'leaguehub') + '.js'), out = path.resolve(process.argv[2] || 'social-preview.jpg');
// eleven on each side: O's with the ball, X's across from them, and four routes
const X = (x, y) => `<path d="M ${x - 17} ${y - 17} L ${x + 17} ${y + 17} M ${x + 17} ${y - 17} L ${x - 17} ${y + 17}" stroke="#ffc53d"/>`, O = (x, y) => `<circle cx="${x}" cy="${y}" r="19" stroke="#eaf2ff"/>`;
const route = (d, x, y, a) => `<path d="${d}" stroke="#8ec2ff"/><path d="M -20 -15 L 0 0 L -20 15" transform="translate(${x} ${y}) rotate(${a})" stroke="#8ec2ff"/>`;
const play = '<svg class="abs" style="inset:0" width="1280" height="640" viewBox="0 0 1280 640"><filter id="chalk"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="5"/></filter>' +
  '<g fill="none" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" filter="url(#chalk)" opacity=".92"><path d="M 690 470 H 1240" stroke="#fff" stroke-opacity=".35" stroke-dasharray="2 16"/>' +
  [812, 876, 940, 1004, 1068, 1132, 700, 1232].map(x => O(x, 502)).join('') + O(756, 536) + O(940, 572) + O(1016, 594) +
  [[844, 436], [908, 436], [972, 436], [1036, 436], [792, 356], [940, 348], [1088, 356], [698, 262], [1232, 236], [842, 128], [1040, 150]].map(p => X(p[0], p[1])).join('') +
  route('M 700 478 V 344 Q 700 314 724 298 L 820 232', 820, 232, -34) + route('M 1232 478 V 330 Q 1232 296 1200 296 H 1010', 1010, 296, 180) +
  route('M 1036 604 C 1130 612 1180 560 1180 440 V 104', 1180, 104, -90) + route('M 756 512 V 420 Q 756 396 740 380', 740, 380, -135) + '</g></svg>';
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 640 } }), words = P.name.split(' ');
  await p.setContent('<!doctype html><html><head><meta charset="utf-8">' + SC.FONT + '<style>' + SC.BASE + '</style></head><body>' +
    '<div class="abs" style="inset:0;background:radial-gradient(900px 640px at 74% 50%,#16386f,transparent 72%),linear-gradient(120deg,#091226,#0d2148)"></div><div class="abs" style="inset:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.028) 0 2px,transparent 2px 64px)"></div>' + play +
    '<div class="abs" style="left:76px;top:0;bottom:0;width:560px;display:flex;flex-direction:column;justify-content:center">' + SC.bare(P.marks[P.logo.value], 170, 'margin-left:-14px') +
    '<div class="wm" style="font-size:142px;margin-top:14px">' + words.join('<br>') + '</div><div style="font-size:33px;font-weight:650;color:#d6e5ff;margin-top:28px">Run your fantasy football league</div></div></body></html>', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: out, type: 'jpeg', quality: 92 });
  await b.close(); console.log('saved ' + out);
})().catch(e => { console.error(e); process.exit(1); });
