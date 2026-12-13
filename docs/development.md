# Development

For people who want to change League Hub or help with it. Using League Hub doesn't need any of this.

## The Project

```
core/        the league engine, shared by the app and the Google side: settings, scoring, lineups, live
             projections and win chances, the schedule and playoffs, waivers and trades, the draft, money, rules
server/      the Google side: saving the league in the spreadsheet, sign-ins, ESPN and NFL data, the app's
             requests, notifications, the 10-minute job, the draft room, ESPN imports, messages, history,
             keepers, and Loader.gs (the one file a commissioner pastes)
web/         the app: one page (index.html, app.css, and js/, joined into app.js)
products/    the edition: League Hub's name, look, starting settings, and where its code comes from
build.js     builds dist/ from the folders above
dist/        server.js (what every league's Google side loads, with the app inside) and Loader.gs (committed,
             so nobody needs to build anything)
tests/       tests, with a stand-in for Google's services
tools/       a local copy of a league to try changes, the made-up sample league, the demo, the live demos,
             screenshots, and the settings guide
docs/        the guides, the pictures, the demo, and the page GitHub Pages shows
```

## How a League Runs

- The commissioner pastes `dist/Loader.gs` into their spreadsheet's Apps Script. It loads `dist/server.js` from this repository (and checks for a newer one about every 10 minutes), keeping a copy in the spreadsheet.
- Their web app's address serves the app: `server.js` carries the whole page, and the page sends its requests through Google (`google.script.run`) to `lhApi` in the Loader.
- Each document the league keeps (settings, rosters, scores, users, messages, and so on) is JSON in a hidden tab of the spreadsheet.

## Build and Test

You need [Node.js](https://nodejs.org) 18 or newer, and [Playwright](https://playwright.dev) for the browser tests, the demo, and the screenshots.

```sh
npm install
npx playwright install chromium
node build.js leaguehub dist        # dist/server.js and dist/Loader.gs
npm test                            # the engine, the Google side, ESPN imports, the Loader (needs the internet)
npm run test:browser                # the app in a real browser, as a website and as the Google web app's page
npm run demo                        # docs/demo: the demo, from a made-up league with this week's real NFL games
npm run screenshots                 # docs/images: the pictures in the README and the guides
node tools/settings-doc.js docs/settings.md
```

Commit the rebuilt `dist/` with your change. Every league's Google side picks it up within about 10 minutes.

## Trying a Change

`npm run dev` runs a league on your computer: the app and a stand-in for its Google side, with real NFL data from ESPN. It prints a link that creates the league.

## The Demo

`docs/demo/` is the demo on the website: live demos (below) of the made-up Sunday Funday League mid-season, in the
playoffs, on draft day, and playing on ESPN, with a page to pick who you are and the time of year. Everything works
in the page and nothing is saved. `npm run demo` makes it again (the publish does too), and GitHub Pages serves it at
[rcammerata.github.io/leaguehub/demo](https://rcammerata.github.io/leaguehub/demo/).

## Team Logos

`docs/logos/` holds the team logos to pick from (the logo picker's Logos tab, `logoBase` in `products/leaguehub.js`):
each as a 256 by 256 PNG, the 128 by 128 one the app keeps in `small/`, and `logos.json` listing them. `tools/logos.js`
makes them (sports emblems built around pictures from game-icons.net, CC BY 3.0); the sample league uses them too.

## Live Demos

`node tools/live-demos.js <folder> leaguehub [ids] [--public]` makes demos where everything works: the app with its Google-side code
running inside the page, a made-up league at different times of year (mid-season, the playoffs, season over, the
offseason, the preseason, draft day, and a league that plays on ESPN, mid-season, in the playoffs, after its last game,
and in the offseason), and a
bar at the top to switch between the commissioner, a manager, and someone not signed in (`?as=commish`, `manager`, or
`visitor` on a demo's address opens it as that person). ESPN's answers are recorded when a demo is made, so a demo needs nothing else
and saves nothing (reloading it starts it over). With `--public` (for a website) the demos show ESPN's pictures the way
the app does, and the folder gets a page to pick a demo from. `node tests/live_test.js <folder>` clicks through every demo the
way a person would. `node tools/live-pics.js` adds player pictures and NFL logos for a private copy; they're ESPN's,
so keep them off public sites.
