// The live demos' pictures: players' headshots and NFL teams' logos from ESPN, made small (WebP) and kept in one
// file the demos share (a demo page can't load ESPN's pictures itself).
//   node tools/live-pics.js <out pics.js> <players.json> [more players.json …]
// The players files are the ones tools/live-demos.js writes. Pictures already fetched are kept in a folder in the
// system's temp folder, so making the file again only fetches what's new.
const fs = require('fs'), path = require('path'), os = require('os'), { execFileSync } = require('child_process');
const [outFile, ...lists] = process.argv.slice(2);
if (!outFile || !lists.length) { console.log('node tools/live-pics.js <out pics.js> <players.json> [more …]'); process.exit(1); }
const cache = path.join(os.tmpdir(), 'lh-live-pics');
fs.mkdirSync(cache, { recursive: true });
const ids = [...new Set([].concat(...lists.map(f => JSON.parse(fs.readFileSync(f, 'utf8')))).map(Number).filter(id => id > 0))];
const TEAMS = ['ARI', 'ATL', 'BAL', 'BUF', 'CAR', 'CHI', 'CIN', 'CLE', 'DAL', 'DEN', 'DET', 'GB', 'HOU', 'IND', 'JAX', 'KC', 'LAC', 'LAR', 'LV', 'MIA', 'MIN', 'NE', 'NO', 'NYG', 'NYJ', 'PHI', 'PIT', 'SEA', 'SF', 'TB', 'TEN', 'WSH'];
const IMG = 'https://a.espncdn.com/combiner/i?img=';
// [file name, address]
const want = ids.map(id => ['h_' + id, IMG + '/i/headshots/nfl/players/full/' + id + '.png&w=160&h=116'])
  .concat(...TEAMS.map(t => [['l_' + t.toLowerCase(), IMG + '/i/teamlogos/nfl/500/' + t.toLowerCase() + '.png&w=80&h=80'], ['d_' + t.toLowerCase(), IMG + '/i/teamlogos/nfl/500-dark/' + t.toLowerCase() + '.png&w=80&h=80']]));
// fetch what isn't here yet, 16 at a time, then make each one a WebP
const todo = want.filter(w => !fs.existsSync(path.join(cache, w[0] + '.webp')) && !fs.existsSync(path.join(cache, w[0] + '.none')));
console.log(want.length + ' pictures, ' + todo.length + ' to fetch');
if (todo.length) {
  const listFile = path.join(cache, 'todo.txt');
  fs.writeFileSync(listFile, todo.map(w => w[0] + ' ' + w[1]).join('\n') + '\n');
  execFileSync('bash', ['-c', 'cd "$1" && xargs -P 16 -L 1 bash -c \'curl -sS -f -m 30 -o "$0.png" "$1" && convert "$0.png" -quality 72 "$0.webp" && rm -f "$0.png" || touch "$0.none"\' < todo.txt', '_', cache], { stdio: 'inherit', maxBuffer: 1e8 });
}
const pics = { h: {}, n: {} };
want.forEach(([name]) => {
  const f = path.join(cache, name + '.webp');
  if (!fs.existsSync(f)) return;
  const uri = 'data:image/webp;base64,' + fs.readFileSync(f).toString('base64');
  if (name[0] === 'h') pics.h[name.slice(2)] = uri; else pics.n[name] = uri;
});
fs.writeFileSync(outFile, '// Players\' and NFL teams\' pictures for the live demos (from ESPN, made ' + new Date().toISOString().slice(0, 10) + ')\nwindow.LH_PICS = ' + JSON.stringify(pics) + ';\n');
console.log('saved ' + Object.keys(pics.h).length + ' players and ' + Object.keys(pics.n).length + ' logos to ' + outFile + ' (' + Math.round(fs.statSync(outFile).size / 1024) + ' KB)');
