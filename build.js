// Builds one edition of the app: node build.js [edition] [outDir] (the editions are the files in products/).
//   <out>/server.js     the code the Google side loads from GitHub (the engine + the server)
//   <out>/Loader.gs     the one file a commissioner pastes into Apps Script
//   <out>/web/          the website: index.html, app.js, app.css, sw.js, manifest and icons
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = __dirname;
const CORE = ['base', 'scoring', 'brand', 'settings', 'lineup', 'live', 'season', 'moves', 'draft', 'week', 'money', 'rulestext'];
const SERVER = ['store', 'auth', 'data', 'league', 'api', 'notify', 'jobs', 'drafting', 'espn', 'setup', 'extras', 'backup', 'insights'];
const CLIENT = ['main', 'ui', 'week', 'team', 'players', 'trades', 'league', 'draft', 'messages', 'keepers', 'account', 'commish', 'ins-core', 'ins-app'];
// The app's styles: its own, then the look on top (icons, position colors, depth), then the Insights pages
const appCss = () => ['web/app.css', 'web/ins.css', 'web/look.css'].map(read).join('\n');

const productId = process.argv[2] || fs.readdirSync(path.join(ROOT, 'products')).map(f => f.replace(/\.js$/, '')).filter(x => x !== 'leaguehub')[0] || 'leaguehub';
const product = require('./products/' + productId + '.js');
const out = path.resolve(process.argv[3] || path.join(ROOT, 'dist'));
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
let version = new Date().toISOString().slice(0, 16).replace('T', ' ');
try { version += ' ' + execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch (e) {}

// What a shared link shows (link previews read these; they don't run the page's code)
const attr = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const shareTags = (x) => !x ? '' : [['og:type', 'website'], ['og:site_name', product.name], ['og:title', x.title], ['og:description', x.description], ['og:url', x.url], ['og:image', x.image], ['og:image:width', x.width], ['og:image:height', x.height], ['og:image:alt', x.alt]]
  .map(m => '<meta property="' + m[0] + '" content="' + attr(m[1]) + '">').concat('<meta name="twitter:card" content="summary_large_image">').join('\n') + '\n';
const productInfo = { id: product.id, name: product.name, shortName: product.shortName, tabTitle: product.tabTitle || '', color: product.color, logo: product.logo, marks: product.marks || {}, defaults: product.defaults, appUrl: product.appUrl, docsUrl: product.docsUrl || '', history: product.history || [], publicTabs: product.publicTabs || null, espnTrial: !!product.espnTrial, txRule: product.txRule || null, feedback: !!product.feedback, iconUrl: product.iconUrl || '', logoBase: product.logoBase || '', oneTime: product.oneTime || [], selfHost: !!product.selfHost };
const CLIENT_FILES = CLIENT.filter(f => fs.existsSync(path.join(ROOT, 'web/js/' + f + '.js')));
// The app as one page (styles and code inside), for editions whose league's own Google web app serves it
const appScript = (config) => ['/* ' + product.name + ' app, built ' + version + ' */', 'window.LH_CONFIG = ' + JSON.stringify(config) + ';']
  .concat(CORE.map(f => read('core/' + f + '.js')), CLIENT_FILES.map(f => read('web/js/' + f + '.js'))).join('\n;\n');
const onePage = (config, extraHead) => read('web/index.html').replace(/__NAME__/g, product.tabTitle || product.name).replace(/__SHORT__/g, product.shortName).replace(/__DESC__/g, product.description)
  .replace(/__COLOR__/g, product.color).replace(/\s*<link rel="manifest"[^>]*>/, '').replace(/\s*<link rel="apple-touch-icon"[^>]*>/, '')
  .replace(/<link rel="icon"[^>]*>/, extraHead || '')
  .replace(/<link rel="stylesheet" href="app\.css[^"]*">/, () => '<style>\n' + appCss() + '\n</style>')
  .replace(/<script src="app\.js[^"]*"><\/script>/, () => '<script>window.LH_START={};</script>\n<script>\n' + appScript(config).replace(/<\/script/gi, '<\\/script') + '\n</script>');
const page = product.selfHost && CLIENT_FILES.length ? onePage({ api: '', product: productInfo, version, selfHost: true }) : '';
const server = ['/* ' + product.name + ' server, built ' + version + '. Made from core and server; edit those, not this. */']
  .concat(CORE.map(f => read('core/' + f + '.js')), SERVER.map(f => read('server/' + f + '.js')))
  .concat(['(function (root) { root.LH.PRODUCT = ' + JSON.stringify(productInfo) + '; root.LH.VERSION = ' + JSON.stringify(version) + ';' + (page ? ' root.LH.APP_PAGE = ' + JSON.stringify(page) + ';' : '') + ' })(typeof globalThis !== \'undefined\' ? globalThis : this);'])
  .join('\n;\n');
fs.mkdirSync(path.join(out, 'web'), { recursive: true });
fs.writeFileSync(path.join(out, 'server.js'), server);

const loader = read('server/Loader.gs').replace(/__PRODUCT_NAME__/g, product.name).replace('__REPO__', product.source.repo).replace('__REF__', product.source.ref)
  .replace('__PATH__', product.source.path).replace('__NEEDS_TOKEN__', String(!!product.source.needsToken));
fs.writeFileSync(path.join(out, 'Loader.gs'), loader);

// ---- The website
const have = CLIENT_FILES;
if (have.length) {
  const config = Object.assign({ api: product.apiUrl || '', product: productInfo, version }, process.env.LH_DEMO ? { demo: true, api: '' } : {});
  fs.writeFileSync(path.join(out, 'web/app.js'), appScript(config));
  fs.writeFileSync(path.join(out, 'web/app.css'), appCss());
  const html = read('web/index.html').replace(/__NAME__/g, product.tabTitle || product.name).replace(/__SHORT__/g, product.shortName).replace(/__DESC__/g, product.description)
    .replace(/__COLOR__/g, product.color).replace(/__VERSION__/g, encodeURIComponent(version))
    // (an edition can ask search engines not to list its app)
    .replace('<meta name="description"', (product.noindex ? '<meta name="robots" content="noindex">\n' : '') + '<meta name="description"')
    .replace('<meta name="theme-color"', () => shareTags(product.share) + '<meta name="theme-color"');
  fs.writeFileSync(path.join(out, 'web/index.html'), html);
  // (and Netlify tells them the same for every file, pictures included)
  if (product.noindex) fs.writeFileSync(path.join(out, 'web/_headers'), '/*\n  X-Robots-Tag: noindex\n');
  else fs.rmSync(path.join(out, 'web/_headers'), { force: true });
  fs.writeFileSync(path.join(out, 'web/sw.js'), read('web/sw.js').replace(/__VERSION__/g, version));
  fs.writeFileSync(path.join(out, 'web/manifest.webmanifest'), JSON.stringify({
    name: product.name, short_name: product.shortName, start_url: './', scope: './', display: 'standalone', background_color: '#161c23', theme_color: '#161c23',
    icons: [{ src: 'icon-192.png', sizes: '192x192', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png' }, { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }]
  }, null, 2));
  // (the picture a shared link shows: share/<edition>.jpg, for an edition with its own website)
  const share = path.join(ROOT, 'share', product.id + '.jpg');
  if (fs.existsSync(share)) fs.copyFileSync(share, path.join(out, 'web/og-image.jpg'));
  // Icons: the product's logo drawn by the same code the app uses, saved as SVG (PNGs are made by tools/icons.js)
  const g = { console, LH_CONFIG: { product: productInfo } }; g.globalThis = g;
  new Function('globalThis', ['base', 'brand'].map(f => read('core/' + f + '.js')).join('\n;\n'))(g);
  fs.writeFileSync(path.join(out, 'web/favicon.svg'), g.LH.brand.svg(product.logo, product.color, 64));
  try { execFileSync('node', [path.join(ROOT, 'tools/icons.js'), path.join(out, 'web')], { stdio: 'pipe', timeout: 60000 }); }
  catch (e) { console.log('(PNG icons not made: ' + String(e.stderr || e.message).trim().split('\n')[0] + ')'); }
  if (fs.existsSync(path.join(ROOT, 'web/_redirects'))) fs.copyFileSync(path.join(ROOT, 'web/_redirects'), path.join(out, 'web/_redirects'));
}
console.log('built ' + product.name + ' → ' + out + ' (server ' + Math.round(server.length / 1024) + ' KB' + (have.length ? ', app' : '') + ')');
