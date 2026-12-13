// Team logos to pick from: sports emblems (shields, round badges, hexagons, stickers), each in its own colors, saved as
// see-through PNG pictures (256 by 256, and 128 by 128 in small/) with a list (logos.json) and the credits. They show in the logo picker's
// Logos tab, the demo league uses them, and anyone can download them from the League Hub repository.
//   node tools/logos.js [outDir]          (outDir: logos/, or docs/logos/, next to tools/)
// The pictures inside the emblems are from game-icons.net (CC BY 3.0); to make the logos again, first run
//   npm install --no-save @iconify-json/game-icons
const fs = require('fs'), path = require('path');
// (in the League Hub repository they live in docs/logos, where its website serves them)
const out = path.resolve(process.argv[2] || [path.join(__dirname, '..', 'logos'), path.join(__dirname, '..', 'docs', 'logos')].filter(d => fs.existsSync(d))[0] || path.join(__dirname, '..', 'logos'));
let ICONS;
try { ICONS = require('@iconify-json/game-icons/icons.json').icons; } catch (e) {
  try { ICONS = require(path.join(process.cwd(), 'node_modules/@iconify-json/game-icons/icons.json')).icons; } catch (e2) {
    console.error('First run: npm install --no-save @iconify-json/game-icons'); process.exit(1);
  }
}

// Colors: [main, second, the picture, outline]. The outline is dark and a light edge goes around everything, so each
// logo shows on a light page and a dark one.
const C = {
  navyGold: ['#14284b', '#c99a2e', '#f4ead2', '#0a1326'], maroon: ['#6e1f2c', '#e9d8b4', '#f4ead2', '#2a0c12'],
  forest: ['#1f4d36', '#c7b07a', '#f1ead5', '#0e2519'], blackOrange: ['#1b1d21', '#e8692a', '#ffffff', '#08090a'],
  royal: ['#1e48a0', '#b8c1c9', '#ffffff', '#0c1d44'], teal: ['#0e6a70', '#e2c595', '#f7f1e3', '#06302f'],
  crimson: ['#a01c30', '#3b444e', '#ffffff', '#3b0a12'], purple: ['#47297a', '#c4a24b', '#f6efd9', '#1c0f33'],
  powder: ['#6fa3d4', '#13294b', '#ffffff', '#0b1a33'], brown: ['#4e321f', '#e07431', '#f6e6cf', '#21150c'],
  kelly: ['#18763c', '#f2f2ea', '#ffffff', '#0a3219'], burnt: ['#bd5512', '#2f3438', '#fff6ea', '#3a1905'],
  redNavy: ['#c22d2d', '#1b2a4a', '#ffffff', '#101a30'], olive: ['#59662c', '#d9c799', '#f6f0dd', '#232912'],
  blackGold: ['#17171a', '#d9a93a', '#f5d98b', '#000000'], columbia: ['#86b8de', '#b2262d', '#ffffff', '#183552'],
  hunter: ['#22432f', '#df7a2f', '#f8eedd', '#0f1f15'], burgundy: ['#5c1a1d', '#e1b04a', '#f8e7bf', '#230809'],
  steel: ['#46566a', '#f0c134', '#ffffff', '#1a222c'], copper: ['#a35a2f', '#203a43', '#fbe9d7', '#2d1608'],
  slateLime: ['#36424e', '#a8c94a', '#ffffff', '#151b21'], denim: ['#2c4a7a', '#e6d3a3', '#fbf6e8', '#111e33'],
  silverBlack: ['#a9b2ba', '#1c1f23', '#1c1f23', '#121417'], goldBlack: ['#efb735', '#17171a', '#17171a', '#000000'],
  wolfGray: ['#5d6d80', '#0f1c2e', '#ffffff', '#0a121c'], navyOrange: ['#24313f', '#d86a2c', '#f39a4f', '#0e151d'],
  cardinal: ['#8c1d40', '#c9c9c9', '#ffffff', '#320a17'], navyRed: ['#1b2a4a', '#c22d2d', '#ffffff', '#0c1424'],
  dinoGreen: ['#2f8a3f', '#f0b23a', '#ffffff', '#0d2a14'], desert: ['#e6c48f', '#b5542c', '#2e6a3c', '#2a1a0e'],
  moss: ['#3b4a2a', '#e0c48a', '#fbf3df', '#161d0f'], ravenLight: ['#e9e2f2', '#4a2c7a', '#17141f', '#120d1c'],
  aqua: ['#008e97', '#f26a2e', '#ffffff', '#00393d'], dragonRed: ['#a3162b', '#26292e', '#ffffff', '#2a060c'],
  tigerOrange: ['#ef7a1e', '#17171a', '#ffffff', '#1a0d03'], leather: ['#efe6d4', '#6b3e1f', '#7a4626', '#2a170a'],
  sea: ['#0b2240', '#4f9a34', '#ffffff', '#050f1d']
};
const EDGE = '#ffffff';
const star = (cx, cy, r, fill) => { let p = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; p += (i ? 'L' : 'M') + (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1); } return '<path d="' + p + 'Z" fill="' + fill + '"/>'; };
const poly = (n, r, rot, cx, cy) => { let p = ''; for (let i = 0; i < n; i++) { const a = rot + i * 2 * Math.PI / n; p += (i ? 'L' : 'M') + (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1); } return p + 'Z'; };
// a picture from the set: size in this 512 square, moved by dx and dy, flipped to face left with flip
const icon = (name, o) => {
  const ic = ICONS[name]; if (!ic) throw new Error('No picture called ' + name);
  const body = ic.body.replace(/\s*fill="[^"]*"/g, ''), s = o.size / 512, x = 256 - o.size / 2 + (o.dx || 0), y = 256 - o.size / 2 + (o.dy || 0);
  const t = o.flip ? 'translate(' + (x + o.size) + ' ' + y + ') scale(' + -s + ' ' + s + ')' : 'translate(' + x + ' ' + y + ') scale(' + s + ')';
  const layer = (fill, stroke, w) => '<g transform="' + t + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '" stroke-width="' + (w / s).toFixed(1) + '" stroke-linejoin="round" stroke-linecap="round" paint-order="stroke"' : '') + '>' + body + '</g>';
  return { layer };
};
const SHIELD = 'M256 34C326 34 390 49 446 75C455 79 460 86 460 96V238C460 352 380 434 256 484C132 434 52 352 52 238V96C52 86 57 79 66 75C122 49 186 34 256 34Z';
const scaleAbout = (k, cx, cy) => 'translate(' + cx + ' ' + cy + ') scale(' + k + ') translate(' + -cx + ' ' + -cy + ')';
// The frames: each draws its back, then the picture on top
const FRAMES = {
  shield: (c, ic, o) => '<path d="' + SHIELD + '" fill="' + EDGE + '" stroke="' + EDGE + '" stroke-width="40" stroke-linejoin="round"/>' +
    '<path d="' + SHIELD + '" fill="' + c[3] + '" stroke="' + c[3] + '" stroke-width="18" stroke-linejoin="round"/><path d="' + SHIELD + '" fill="' + c[1] + '"/>' +
    '<path d="' + SHIELD + '" transform="' + scaleAbout(0.84, 256, 246) + '" fill="' + c[3] + '"/><path d="' + SHIELD + '" transform="' + scaleAbout(0.8, 256, 246) + '" fill="' + c[0] + '"/>' +
    (o.stripe ? '<path d="M226 76H286V440L256 456L226 440Z" fill="' + c[1] + '" opacity=".9"/>' : '') +
    ic.layer(c[2], c[3], 20),
  round: (c, ic, o) => '<circle cx="256" cy="256" r="244" fill="' + EDGE + '"/><circle cx="256" cy="256" r="230" fill="' + c[3] + '"/><circle cx="256" cy="256" r="218" fill="' + c[1] + '"/>' +
    '<circle cx="256" cy="256" r="196" fill="none" stroke="' + c[3] + '" stroke-width="5" stroke-dasharray="14 10" opacity=".55"/>' +
    '<circle cx="256" cy="256" r="172" fill="' + c[3] + '"/><circle cx="256" cy="256" r="162" fill="' + c[0] + '"/>' +
    star(52 + 3, 256, 17, c[3]) + star(512 - 55, 256, 17, c[3]) + ic.layer(c[2], c[3], 18),
  hex: (c, ic, o) => { const h = poly(6, 236, 0, 256, 256), hi = poly(6, 198, 0, 256, 256), hm = poly(6, 210, 0, 256, 256);
    return '<path d="' + h + '" fill="' + EDGE + '" stroke="' + EDGE + '" stroke-width="34" stroke-linejoin="round"/><path d="' + h + '" fill="' + c[1] + '" stroke="' + c[3] + '" stroke-width="16" stroke-linejoin="round"/>' +
      '<path d="' + hm + '" fill="' + c[3] + '" stroke="' + c[3] + '" stroke-width="6" stroke-linejoin="round"/><path d="' + hi + '" fill="' + c[0] + '" stroke="' + c[0] + '" stroke-width="10" stroke-linejoin="round"/>' + ic.layer(c[2], c[3], 18); },
  diamond: (c, ic, o) => { const d = poly(4, 238, -Math.PI / 2, 256, 256), di = poly(4, 188, -Math.PI / 2, 256, 256);
    return '<path d="' + d + '" fill="' + EDGE + '" stroke="' + EDGE + '" stroke-width="40" stroke-linejoin="round"/><path d="' + d + '" fill="' + c[1] + '" stroke="' + c[3] + '" stroke-width="18" stroke-linejoin="round"/>' +
      '<path d="' + di + '" fill="' + c[0] + '" stroke="' + c[3] + '" stroke-width="10" stroke-linejoin="round"/>' + ic.layer(c[2], c[3], 18); },
  split: (c, ic, o) => '<circle cx="256" cy="256" r="244" fill="' + EDGE + '"/><circle cx="256" cy="256" r="230" fill="' + c[3] + '"/>' +
    '<clipPath id="k"><circle cx="256" cy="256" r="216"/></clipPath><g clip-path="url(#k)"><rect width="512" height="512" fill="' + c[0] + '"/><path d="M0 512L512 0V512Z" fill="' + c[1] + '"/></g>' +
    ic.layer(c[2], c[3], 26),
  seal: (c, ic, o) => { let p = ''; for (let i = 0; i < 48; i++) { const a = -Math.PI / 2 + i * Math.PI / 24, r = i % 2 ? 222 : 240; p += (i ? 'L' : 'M') + (256 + r * Math.cos(a)).toFixed(1) + ' ' + (256 + r * Math.sin(a)).toFixed(1); }
    return '<path d="' + p + 'Z" fill="' + EDGE + '" stroke="' + EDGE + '" stroke-width="16" stroke-linejoin="round"/><path d="' + p + 'Z" fill="' + c[1] + '" stroke="' + c[3] + '" stroke-width="8" stroke-linejoin="round"/>' +
      '<circle cx="256" cy="256" r="190" fill="' + c[3] + '"/><circle cx="256" cy="256" r="180" fill="' + c[0] + '"/>' + ic.layer(c[2], c[3], 18); },
  sticker: (c, ic, o) => ic.layer(EDGE, EDGE, 62) + (o.shadow === false ? '' : '<g transform="translate(14 12)">' + ic.layer(c[1], c[3], 24) + '</g>') + ic.layer(c[0], c[3], 24)
};

// [id, name, picture, frame, colors, picture size, other choices]
const LOGOS = [
  ['wings', 'Wings', 'angel-wings', 'round', 'navyGold', 250, { dy: 4 }],
  ['turtle', 'Turtle', 'turtle', 'shield', 'forest', 250, { dy: 6 }],
  ['bolt', 'Lightning', 'power-lightning', 'sticker', 'goldBlack', 420, {}],
  ['bull', 'Bull', 'bull', 'hex', 'maroon', 270, { dy: 6 }],
  ['rocket', 'Rocket', 'rocket', 'diamond', 'powder', 210, {}],
  ['crystal', 'Crystal Ball', 'crystal-ball', 'seal', 'purple', 230, { dy: 2 }],
  ['flame', 'Flame', 'flame', 'split', 'crimson', 290, { dy: -4 }],
  ['crown', 'Crown', 'crown', 'shield', 'blackGold', 270, { dy: -6 }],
  ['owl', 'Owl', 'owl', 'hex', 'teal', 250, { dy: 4 }],
  ['wizard', 'Wizard Hat', 'pointy-hat', 'round', 'royal', 250, { dy: -6 }],
  ['sax', 'Saxophone', 'saxophone', 'round', 'columbia', 240, {}],
  ['factory', 'Factory', 'factory', 'shield', 'burnt', 250, { dy: 0 }],
  ['wolf', 'Wolf', 'wolf-head', 'sticker', 'wolfGray', 430, {}],
  ['eagle', 'Eagle', 'eagle-head', 'round', 'hunter', 270, { dx: -6, flip: false }],
  ['bear', 'Bear', 'bear-head', 'shield', 'brown', 270, { dx: 4 }],
  ['lion', 'Lion', 'lion', 'seal', 'burgundy', 250, {}],
  ['fox', 'Fox', 'fox-head', 'diamond', 'navyOrange', 230, {}],
  ['cobra', 'Cobra', 'cobra', 'hex', 'olive', 270, {}],
  ['gorilla', 'Gorilla', 'gorilla', 'sticker', 'slateLime', 420, {}],
  ['rhino', 'Rhino', 'rhinoceros-horn', 'split', 'steel', 300, {}],
  ['stallion', 'Stallion', 'horse-head', 'shield', 'cardinal', 270, { dx: 6 }],
  ['viking', 'Viking', 'viking-helmet', 'round', 'denim', 260, {}],
  ['pirate', 'Pirate', 'pirate-skull', 'shield', 'blackOrange', 250, {}],
  ['anchor', 'Anchor', 'anchor', 'round', 'navyRed', 240, {}],
  ['dino', 'Dinosaur', 'dinosaur-rex', 'sticker', 'dinoGreen', 420, {}],
  ['cactus', 'Cactus', 'cactus', 'diamond', 'desert', 230, {}],
  ['tornado', 'Tornado', 'tornado', 'hex', 'silverBlack', 270, {}],
  ['bison', 'Bison', 'bison', 'split', 'copper', 300, {}],
  ['stag', 'Stag', 'deer-head', 'shield', 'moss', 260, {}],
  ['raven', 'Raven', 'raven', 'seal', 'ravenLight', 240, {}],
  ['shark', 'Shark', 'shark-fin', 'round', 'aqua', 260, {}],
  ['dragon', 'Dragon', 'dragon-head', 'sticker', 'dragonRed', 420, {}],
  ['tiger', 'Tiger', 'tiger-head', 'hex', 'tigerOrange', 270, {}],
  ['spartan', 'Spartan', 'spartan-helmet', 'shield', 'redNavy', 250, {}],
  ['football', 'Football', 'american-football-ball', 'round', 'leather', 250, {}],
  ['helmet', 'Helmet', 'american-football-helmet', 'split', 'sea', 290, {}]
];
module.exports = { LOGOS };

if (require.main === module) (async () => {
  const { chromium } = require('playwright');
  fs.mkdirSync(out, { recursive: true });
  fs.mkdirSync(path.join(out, 'small'), { recursive: true });
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 256, height: 256 } });
  const list = [];
  for (const [id, name, pic, frame, colors, size, o] of LOGOS) {
    for (const [px, file] of [[256, path.join(out, id + '.png')], [128, path.join(out, 'small', id + '.png')]]) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="' + px + '" height="' + px + '">' + FRAMES[frame](C[colors], icon(pic, Object.assign({ size }, o)), o) + '</svg>';
      await page.setContent('<style>html,body{margin:0;background:transparent}svg{display:block}</style>' + svg);
      await page.locator('svg').screenshot({ path: file, omitBackground: true });
    }
    list.push({ id, name });
  }
  await browser.close();
  fs.writeFileSync(path.join(out, 'logos.json'), '[\n' + list.map(x => ' ' + JSON.stringify(x)).join(',\n') + '\n]\n');
  fs.writeFileSync(path.join(out, 'CREDITS.md'), '# Team logos\n\nFree to use for your team in League Hub or anywhere else. Each one is a 256 by 256 PNG with a see-through background (`small/` has the same logos at 128 by 128, the size the app keeps).\n\n' +
    'The pictures inside the emblems are from [game-icons.net](https://game-icons.net) by Lorc, Delapouite, Skoll, and the site\'s other artists, ' +
    'used under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The emblems, colors, and outlines were added for League Hub (`tools/logos.js`).\n');
  console.log(list.length + ' logos saved to ' + out);
})().catch(e => { console.error(e); process.exit(1); });
