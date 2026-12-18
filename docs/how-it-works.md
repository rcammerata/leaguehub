# How it Works

The parts of League Hub, and the limits it stays inside

## The Parts

- **Your league's spreadsheet** holds one pasted file (`Loader.gs`). That file loads League Hub's code from this repository, keeps a copy in the sheet, and checks for a newer version about every 10 minutes. Your league's data lives in hidden tabs of that sheet, and private things (password fingerprints, sign-ins, ESPN codes) live in the script's private storage.
- **The app** is one web page (HTML, CSS, and JavaScript), and your league's Google web app serves it: the web app's address is your league's app. The page talks to the script through Google directly, so there's no other website and nothing to host.
- **Google talks to the outside world for you**: to ESPN (for NFL stats, schedules, and your ESPN league if you use one), to GitHub (for updates), to ntfy (for phone notifications people turn on), and to TinyURL (for the short link).

## What Happens Every 10 Minutes

A timer in your Google account runs League Hub every 10 minutes. Each time it starts the new week when the last game is over, processes waiver claims when they're due, settles trades, sets automatic lineups (every 30 minutes), sends lineup warnings (Thursday evening, Sunday morning, Monday evening), sends the weekly summary, runs the draft clock, keeps a copy of team logos that are pictures from other websites, adds the finished season to League History, and copies your ESPN league (if you use one) around game times. Once the league's last game is over, waiver claims and trades still waiting don't go through.

## Scores, Projections, and Win Chances

- **Points** are figured from ESPN's stat lines with your league's scoring table, so they match ESPN's to the hundredth for the same rules.
- **Live projections** blend each player's points so far with their ESPN projection for the part of their game that's left, using the NFL game clock. A green up arrow (or red down arrow) beside a projection means it's moved up (or down) from where it started the week: 3 or more points for a player, 10 or more for a team.
- **Win probability** treats each team's remaining points as uncertain, with a spread that narrows as games finish, and never shows 0% or 100% until both teams are done.
- **Insights** are worked out in your Google account from the league's own games. Players' pages and Trending are worked out ahead of time by the job that runs every 10 minutes (for a Trending player or defense no team in the league has had, their games this season are looked up from ESPN in one request) and kept in your spreadsheet (in hidden tabs), so a player's page opens right away instead of being worked out while you wait. The pages are worked out again within 10 minutes of a finished week and at most once an hour after roster changes; Trending every 3 hours. Each player is compared with the best free agent at their position who can play that week: not out, and projected to score or on a bye.

## Your Google Account's Limits

Google gives free accounts daily limits for scripts. League Hub stays far below them:

| Limit (free Gmail) | League Hub's typical use |
| --- | --- |
| 90 minutes of timed runs a day | About 5 to 15 minutes |
| 20,000 web requests a day | A few hundred |
| 100 emails a day | Depends on what people pick (about 1 per person for the weekly summary) |

## Privacy

- Everything stays in your Google account. There's no League Hub server, website, or account.
- Passwords are never stored, only a salted fingerprint. Sign-ins last 180 days (or until the browser closes, for people who turn off **Keep me signed in**).
- Anyone with your league's link can see scores, standings, rosters, and League History (like a public ESPN league). Changes need a login. The message board and direct messages are only for people signed in, and a direct message is only for the two teams. A league that keeps playing on ESPN has no logins but the commissioner's (and no message board: that stays on ESPN).
- ESPN codes stay in your Google account. They're only ever sent to ESPN, never to the app.

## Making Changes to League Hub

See [Development](development.md) for the code, the tests, the demo, and how a new version is built.
