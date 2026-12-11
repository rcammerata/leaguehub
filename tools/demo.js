// The demo: the app with a made-up league ("Sunday Funday League") that runs entirely in the browser. Nothing is
// sent anywhere and nothing is saved. node tools/demo.js <outDir> [edition]
//   <outDir>/index.html, app.js, app.css, demo-data.js and icons (a static page, for GitHub Pages or any website)
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), os = require('os');
const sample = require('./sample');
const out = path.resolve(process.argv[2] || 'demo'), product = process.argv[3];
(async () => {
  const { s, LH, call, T } = await sample({ product, port: 8798 });
  // Everything the app asks for while someone looks around, answered once now and kept in the page
  const ans = {};
  ['boot', 'logos', 'msgs', 'keepers', 'draft', 'draftPlayers', 'users', 'status', 'trades'].forEach(a => { try { ans[a] = call(a, { t: T }); } catch (e) {} });
  ans.me = call('me', { t: T }); ans.me.me.unread = { board: 2, dms: 1 };
  ans.msgs.boardRead = 0;
  const dms = {}; (ans.msgs.convos || []).forEach(c => { dms[c.with] = call('dm', { t: T, with: c.with }).msgs; });
  // the Players page's lists: the best of everyone, the best available, and the best available at each spot, so
  // Available and All both have a full list to look through (the page sorts them by projection, like the real one)
  const players = [], seen = {};
  const keep = (list) => list.forEach(p => { if (!seen[p.id]) { seen[p.id] = 1; players.push(p); } });
  keep(call('players', { t: T, show: 'all', pos: '', q: '', limit: 80 }).players);
  keep(call('players', { t: T, show: '', pos: '', q: '', limit: 80 }).players);
  ['QB', 'RB', 'WR', 'TE', 'K', 'DST'].forEach(pos => keep(call('players', { t: T, show: '', pos, q: '', limit: 30 }).players));
  const data = { answers: ans, dms, players, at: Date.now() };
  s.server.close();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lh-demo-'));
  execFileSync('node', [path.join(__dirname, '..', 'build.js'), product || require('../tests/product').id, tmp], { env: Object.assign({}, process.env, { LH_DEMO: '1' }), stdio: 'inherit' });
  fs.mkdirSync(out, { recursive: true });
  ['app.js', 'app.css', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].forEach(f => { if (fs.existsSync(path.join(tmp, 'web', f))) fs.copyFileSync(path.join(tmp, 'web', f), path.join(out, f)); });
  fs.writeFileSync(path.join(out, 'demo-data.js'), '// The made-up league the demo shows (built ' + new Date().toISOString().slice(0, 10) + ')\nwindow.LH_DEMO = ' + JSON.stringify(data) + ';\n');
  let html = fs.readFileSync(path.join(tmp, 'web', 'index.html'), 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, '')
    .replace(/<title>[^<]*<\/title>/, '<title>League Hub Demo</title>').replace(/<script src="app\.js/, '<script src="demo-data.js"></script>\n<script src="app.js');
  // (search engines don't list the demo: it's for people who are sent its link)
  if (!/<meta name="robots"/.test(html)) html = html.replace('<meta name="description"', '<meta name="robots" content="noindex">\n<meta name="description"');
  fs.writeFileSync(path.join(out, 'index.html'), html);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('demo saved to ' + out);
})().catch(e => { console.error(e); process.exit(1); });
