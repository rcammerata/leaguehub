// League Hub: the free, public edition anyone can use for their own league. Each league's Google side loads its code
// from the public repository (no token needed) and serves the app itself from the league's own Google web address,
// so a commissioner needs only a Google account: no website, no hosting.
module.exports = {
  id: 'leaguehub', name: 'League Hub', shortName: 'League Hub',
  description: 'Run your fantasy football league: live scores, lineups, waivers, trades, the draft, and league money.',
  source: { repo: 'rcammerata/leaguehub', ref: 'main', path: 'dist/server.js', needsToken: false },
  selfHost: true,
  appUrl: process.env.LH_APP_URL || '',
  apiUrl: process.env.LH_API_URL || '',
  docsUrl: 'https://github.com/rcammerata/leaguehub/blob/main/docs/setup.md',
  iconUrl: 'https://raw.githubusercontent.com/rcammerata/leaguehub/main/docs/images/icon-192.png',
  // team logos to pick from (the Logos tab when picking a team's logo): logos.json and small/<id>.png there
  logoBase: 'https://rcammerata.github.io/leaguehub/logos/',
  color: '#2f81f7', logo: { type: 'preset', value: 'football', color: '#2f81f7' },
  defaults: { 'brand.color': '#2f81f7', 'brand.logo': { type: 'preset', value: 'football', color: '#2f81f7' } }
};
