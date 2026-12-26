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
  color: '#2f81f7', logo: { type: 'mark', value: 'leaguehub' },
  // the logo: two playoff brackets that make an H, with a football as the crossbar (a new league's until it picks its own)
  marks: { leaguehub: { bg: ['#17305e', '#0a1428'], fit: 0.8, art: '<g fill="none" stroke-width="62"><path d="M44 97H138Q164 97 164 123V389Q164 415 138 415H44" stroke="#3b8bff"/><path d="M468 97H374Q348 97 348 123V389Q348 415 374 415H468" stroke="#8ec2ff"/></g><path d="M148 256A125.06 125.06 0 0 1 364 256A125.06 125.06 0 0 1 148 256Z" fill="#GAP" stroke="#GAP" stroke-width="30" stroke-linejoin="round"/><g transform="translate(256 256)" stroke-linejoin="round"><path d="M-100.56 0A119.95 119.95 0 0 1 100.56 0A119.95 119.95 0 0 1 -100.56 0Z" fill="#ffc53d" stroke="#ffc53d" stroke-width="14.88"/><path d="M-36.72 0H36.72M-26.44 -21.08V21.08M0 -21.08V21.08M26.44 -21.08V21.08" fill="none" stroke="#0d1830" stroke-width="11" stroke-linecap="round"/></g>' } },
  // a league that still had the first logo (a football on blue) gets this one
  oneTime: [{ key: 'LH_LOGO_1', was: { 'brand.logo': { type: 'preset', value: 'football', color: '#2f81f7' } }, set: { 'brand.logo': { type: 'mark', value: 'leaguehub' } } }],
  // what a shared link shows (the demo's and the website's; a league's own link is Google's, which can't have a picture)
  share: { title: 'League Hub', description: 'Run your fantasy football league: the draft, lineups, waivers, trades, live scores, and league money. Free, in your own Google account.',
    url: 'https://rcammerata.github.io/leaguehub/', image: 'https://rcammerata.github.io/leaguehub/images/social-preview.jpg', alt: 'League Hub: run your fantasy football league', width: 1280, height: 640 },
  defaults: { 'brand.color': '#2f81f7', 'brand.logo': { type: 'mark', value: 'leaguehub' } }
};
