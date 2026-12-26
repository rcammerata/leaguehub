// The README's main picture: five screens under the lights, with This Week, a matchup, and My Team in front (the picture a
// shared link shows is a different one that never changes: social-preview.js). screenshots.js makes it after the
// screens; on its own, from the phone-*.png already in a folder: node tools/main-image.js <folder> [edition]
// The screens look best from a Sunday afternoon, with games going on.
const fs = require('fs'), path = require('path'), SC = require('./scene');
const make = module.exports = async (browser, dir, P) => {
  const img = (f) => 'data:image/png;base64,' + fs.readFileSync(path.join(dir, 'phone-' + f + '.png')).toString('base64'), mark = P.marks[P.logo.value];
  const p = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2 });
  await p.setContent('<!doctype html><html><head><meta charset="utf-8">' + SC.FONT + '<style>' + SC.BASE + '</style></head><body>' + SC.night() +
    '<div class="abs" style="left:0;right:0;top:36px;display:flex;justify-content:center;align-items:center;gap:20px">' + SC.bare(mark, 84) + '<div class="wm" style="font-size:84px">' + P.name + '</div></div>' +
    '<div class="abs" style="left:0;right:0;top:134px;text-align:center;font-size:27px;font-weight:600;color:#cfe0fa">Your whole fantasy football league, in one app</div>' +
    '<div class="abs" style="inset:0;perspective:1500px">' + SC.phone(img('draft'), 224, 'left:14px;top:286px;transform:rotateY(24deg) rotate(-3deg)') + SC.phone(img('standings'), 224, 'right:14px;top:286px;transform:rotateY(-24deg) rotate(3deg)') +
    SC.phone(img('matchup'), 256, 'left:252px;top:232px;transform:rotateY(15deg) rotate(-1.5deg)') + SC.phone(img('team'), 256, 'right:252px;top:232px;transform:rotateY(-15deg) rotate(1.5deg)') + SC.phone(img('week'), 292, 'left:494px;top:196px') + '</div></body></html>', { waitUntil: 'networkidle' });
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(dir, 'main-image.jpg'), type: 'jpeg', quality: 88 });
  await p.close();
};
if (require.main === module) (async () => { const b = await require('playwright').chromium.launch(); await make(b, path.resolve(process.argv[2]), require('../products/' + (process.argv[3] || 'leaguehub') + '.js')); await b.close(); console.log('saved main-image.jpg'); })().catch(e => { console.error(e); process.exit(1); });
