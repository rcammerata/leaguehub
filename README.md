<a href="https://rcammerata.github.io/leaguehub/demo/"><img src="docs/images/social-preview.png" width="100%" alt="League Hub: run your fantasy football league, or add it to your ESPN league. The draft, lineups, waivers, trades, live scores, and money."></a>

**League Hub runs your whole fantasy football league:** the draft, lineups, waivers, trades, live scores, a message board, and league money, in an app your league opens on their phones. It's free, it runs in your own Google account, and there's no website to host and no code to write. Setup takes about 10 minutes.

Or keep playing on ESPN and add League Hub alongside for live win chances, money, history, and more.

**[The Website](https://rcammerata.github.io/leaguehub/)** | **[Try the Demo](https://rcammerata.github.io/leaguehub/demo/)** | **[Set It Up](https://rcammerata.github.io/leaguehub/#setup)** | [A Season, Start to Finish](docs/season.md) | [Every Setting](docs/settings.md) | [All Guides](#guides)

<p>
  <img src="docs/images/phone-week.png" width="240" alt="This Week: every matchup with live scores, projected points, and win chances">
  <img src="docs/images/phone-matchup.png" width="240" alt="A matchup: both lineups side by side">
  <img src="docs/images/phone-team.png" width="240" alt="My Team: tap a spot to change your lineup">
</p>

## Two Ways to Use It

| | **Run your league here** | **Keep playing on ESPN** |
| --- | --- | --- |
| Draft, lineups, pickups, waivers, trades | In League Hub | On ESPN |
| Live scores, win chances, standings, playoffs | Yes | Yes |
| Money, history, keepers, your own rules | Yes | Yes |
| Message board | Yes | On ESPN |
| Who signs in to League Hub | Everyone (with invite links) | Only the commissioner: everyone else just opens the link |
| Who needs an ESPN account | Nobody | Everyone (as now) |

Either way, one import brings your ESPN league in: settings, scoring, teams, schedule, rosters, results so far, the draft and keepers, and your past seasons for League History. See [Leagues on ESPN](docs/espn.md).

## What Your League Gets

- **Game day**: every matchup with live scores, projected points that follow the game clock, and win chances. Open a matchup to see both lineups side by side, or a player for their stats and injury news. Past weeks stay a tap away.
- **My Team**: tap a spot to change your lineup, set your best lineup in one tap, or let it set itself every week.
- **Players, waivers, and trades**: add free agents, put in waiver claims (with bids if your league uses them), and trade offers and counteroffers, with commissioner approval or league votes.
- **The draft**: snake or auction, live on everyone's phones with a pick clock and queues, or in person with a TV board for the room.
- **Keepers and the preseason**: managers pick their keepers, see what each one costs, and join the draft from the app when it's time.
- **Standings and playoffs**: divisions, tiebreakers, byes, a playoff bracket, and a total points race.
- **Insights**: power rankings, playoff and title odds, how each roster stacks up, luck, season awards, and a page for every team and player.
- **Messages**: a league message board and direct messages, with phone or email alerts for whoever wants them.
- **Money** (optional): entry fees, weekly prizes, payouts, and who has paid.
- **League History and League Rules**: every season's champion, and the rules written out from your settings.
- **Your rules and your look**: about 80 settings for scoring, lineups, waivers, the schedule, and the playoffs, plus your league's own colors and logos. [Every setting](docs/settings.md).
- **Commissioner tools**: fix a move, a lineup, or a score for any week, with every change shown to the league. See [Fixing Things](docs/season.md#fixing-things).
- **Easy to read**: light and dark mode, three text sizes, and plain words on any phone or computer.

## What You Need

- A Google account (a free Gmail account is fine). Only the commissioner needs one.
- About 10 minutes on a computer. After that, everything (rules, teams, managers, and the draft) is done in the app, on a phone or a computer.

## Set It Up

Every click is on **[the website](https://rcammerata.github.io/leaguehub/#setup)**, with a button that copies Loader.gs for you (and in **[the setup guide](docs/setup.md)**). In short:

1. Make a Google Sheet ([sheets.new](https://sheets.new)), open **Extensions**, then **Apps Script**, and paste [Loader.gs](dist/Loader.gs).
2. **Deploy** it as a web app (Execute as: Me, Who has access: Anyone).
3. Back in the sheet, reload the page, click **League**, then **Set Up**, and create your league.
4. That web app's address is your league's app. **League**, then **Get the App Link** shows it, with a short link to send your league.

## Guides

| Guide | What's in It |
| --- | --- |
| [Setup](docs/setup.md) | Every step, including Google's "unverified app" screen |
| [Your League's Link](docs/your-link.md) | The app's address, a short link, and putting it on phones |
| [A Season, Start to Finish](docs/season.md) | The draft, the season, the playoffs, and starting the next season |
| [Every Setting](docs/settings.md) | Every rule and option the commissioner can change |
| [Leagues on ESPN](docs/espn.md) | Bringing your ESPN league in, keeping play on ESPN, private league codes |
| [Phones and Notifications](docs/phones.md) | The home-screen app, email, and phone notifications |
| [Troubleshooting](docs/troubleshooting.md) | What to do when something doesn't look right |
| [How it Works](docs/how-it-works.md) | The parts, the 10-minute timer, scores and win chances, Google's limits, and privacy |
| [Development](docs/development.md) | The code, the tests, the demo, and how a version is built |

## Privacy

- League Hub runs in **your** Google account: there's no League Hub server and no League Hub account. Your league's data stays in your Google Sheet.
- Passwords are never stored, only a salted fingerprint. ESPN codes stay in the script's private storage and only ever go to ESPN.
- Anyone with your league's link can see scores, standings, and rosters. Making changes needs a login, and messages are only for people signed in. Manager names can be shortened or hidden.
- League Hub can only open the spreadsheet it's in, and it never sees your ESPN password.

## Good to Know

- NFL stats and schedules come from ESPN's public data, read the same way ESPN's own website does. ESPN doesn't document it or promise it won't change. If ESPN changes something, League Hub may need an update (it updates itself).
- Google limits what a free account's scripts can do each day. League Hub stays far below those limits (see [How it Works](docs/how-it-works.md)).
- League Hub isn't affiliated with, endorsed by, or connected to ESPN.

## License

[MIT](LICENSE). The team logos in [docs/logos](docs/logos) use pictures from [game-icons.net](https://game-icons.net) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) (see [their credits](docs/logos/CREDITS.md)).
