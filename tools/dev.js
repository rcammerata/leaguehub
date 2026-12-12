// Runs an edition of the app on this machine for testing: the website and a stand-in for its Google side.
//   node tools/dev.js [edition] [port] [stateFile]
// The league's data is kept in stateFile (JSON) between runs. ESPN's public data is fetched for real.
const fs = require('fs'), path = require('path'), http = require('http'), os = require('os'), { execFileSync } = require('child_process');
const { loadServer } = require('../tests/gas');

function start(opts) {
  opts = opts || {};
  const product = opts.product || require('../tests/product').id, port = opts.port || 8787;
  const out = opts.out || fs.mkdtempSync(path.join(os.tmpdir(), 'lhdev-'));
  const api = 'http://127.0.0.1:' + port + '/api';
  execFileSync('node', [path.join(__dirname, '..', 'build.js'), product, out], { env: Object.assign({}, process.env, { LH_API_URL: api, LH_APP_URL: 'http://127.0.0.1:' + port + '/' }) });
  const saved = opts.stateFile && fs.existsSync(opts.stateFile) ? JSON.parse(fs.readFileSync(opts.stateFile, 'utf8')) : {};
  const g = loadServer(fs.readFileSync(path.join(out, 'server.js'), 'utf8'), Object.assign({ props: saved.props || {}, sheets: saved.sheets || {}, cache: {}, verbose: !!opts.verbose }, opts.gas || {}));
  if (opts.now) g.Date = fakeDate(opts.now);
  const persist = () => { if (opts.stateFile) fs.writeFileSync(opts.stateFile, JSON.stringify({ props: g.__.props, sheets: g.__.sheets })); };
  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/api') {
      const cors = { 'Access-Control-Allow-Origin': '*' };
      if (req.method === 'POST') {
        let body = ''; req.on('data', c => { body += c; });
        req.on('end', () => {
          const t0 = Date.now(), r = g.LH.api.doPost({ postData: { contents: body } }).getContent();
          if (opts.log) console.log('POST ' + (JSON.parse(body).a) + ' ' + (Date.now() - t0) + 'ms ' + r.slice(0, 120));
          persist(); res.writeHead(200, Object.assign({ 'Content-Type': 'application/json' }, cors)); res.end(r);
        });
        return;
      }
      const p = {}; u.searchParams.forEach((v, k) => { p[k] = v; });
      const out2 = g.LH.api.doGet({ parameter: p });
      res.writeHead(200, Object.assign({ 'Content-Type': out2.mime === 'js' ? 'text/javascript' : 'application/json' }, cors)); res.end(out2.getContent());
      return;
    }
    if (u.pathname === '/tick') { const r = g.LH.jobs.tick(); persist(); res.writeHead(200); res.end(String(r)); return; }
    let file = path.join(out, 'web', decodeURIComponent(u.pathname));
    if (file.endsWith('/')) file += 'index.html';
    if (!file.startsWith(path.join(out, 'web')) || !fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(fs.readFileSync(file));
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ server, g, LH: g.LH, out, url: 'http://127.0.0.1:' + port + '/', api, persist })));
}
// A clock that starts at a given moment and runs forward from there (to test a week day, or the draft)
function fakeDate(startMs) {
  const RealDate = Date, offset = startMs - RealDate.now();
  function D(...a) { if (!(this instanceof D)) return new RealDate(RealDate.now() + offset).toString(); return a.length ? new RealDate(...a) : new RealDate(RealDate.now() + offset); }
  D.now = () => RealDate.now() + offset; D.UTC = RealDate.UTC; D.parse = RealDate.parse; D.prototype = RealDate.prototype;
  Object.setPrototypeOf(D, RealDate);
  return D;
}
module.exports = { start, fakeDate };
if (require.main === module) {
  const [product, port, stateFile] = process.argv.slice(2);
  start({ product: product || require('../tests/product').id, port: Number(port) || 8787, stateFile: stateFile || path.join(os.tmpdir(), 'lhdev-' + (product || 'app') + '.json'), log: true }).then(s => {
    const league = s.LH.league.load();
    console.log('App: ' + s.url + (league ? '' : '?setup=' + s.LH.setup.code()));
    s.persist();
  });
}
