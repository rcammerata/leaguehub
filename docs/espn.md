# Leagues on ESPN

League Hub works with an ESPN league in two ways

| | **Move off ESPN** | **Keep playing on ESPN** |
| --- | --- | --- |
| Where the league plays | League Hub | ESPN |
| What League Hub does | Everything: the draft, lineups, pickups, waivers, trades, and scoring | Copies your ESPN league every few minutes and adds live scores, win chances, money, history, and more |
| What ESPN is used for | NFL stats only (nobody needs an ESPN account) | Your league itself |
| Who signs in to League Hub | Everyone, with invite links | Only you, the commissioner. Everyone else just opens the link |
| Setting (Commissioner Tools, League) | Where your league plays: **Right here** | Where your league plays: **On ESPN, with this app alongside** |

Either way, you can bring your ESPN league in: settings, scoring, teams, divisions, schedule, rosters, and the results so far.

## Bring In Your ESPN League

1. In the app: **More**, then **Commissioner Tools**, then **ESPN**.
2. **ESPN league number**: open your league on ESPN in a web browser and look at the address. The number after `leagueId=` is your league number.
3. **Private league?** Most are. You also need two codes from your ESPN login (see [below](#the-two-codes-for-a-private-league)). Paste them into **espn_s2** and **SWID**.
4. Click **Save**, then **Import from ESPN**.

The person who imports is linked to their own ESPN team. If your league moves off ESPN, everyone else gets their team when they join with their invite link. If it keeps playing on ESPN, nobody else signs in: share the league's link.

## The Two Codes for a Private League

ESPN keeps private leagues behind your login. These two codes (ESPN calls them cookies) let League Hub read your league as you. They're kept in your Google account's private script storage, and never shown on the site or sent anywhere but ESPN.

On a computer, in **Chrome**:

1. Go to [fantasy.espn.com](https://fantasy.espn.com) and sign in.
2. Press **F12** (on a Mac: **Cmd + Option + I**). A panel opens.
3. Click the **Application** tab (if you don't see it, click **»** to find it).
4. On the left, open **Cookies** and click **https://fantasy.espn.com**.
5. In the **Name** column find **espn_s2**. Click it and copy its **Value** (it's long). Paste it into League Hub's **espn_s2** box.
6. Do the same for **SWID**. It looks like `{1A2B3C4D-…}`; copy it with the curly brackets (League Hub adds them if you forget).

The codes last about a year. If League Hub says ESPN won't let it in, copy them again.

## Keep Playing on ESPN

With **On ESPN, with this app alongside**:

- League Hub copies your ESPN league by itself: every 10 minutes from 3 hours before each kickoff until that game ends, and every hour the rest of the week. **Copy now** (Commissioner Tools, ESPN) does it right away.
- Only you sign in. Share the league's link (League, then **Get the App Link**): anyone with it sees scores, win chances, standings, the playoffs, Past Weeks, Activity, keepers, money, and history, with no sign-in. **Commissioner Sign In** is at the bottom of the League page.
- Lineups, pickups, trades, keepers, the draft, and the message board stay in the ESPN app. League Hub doesn't make logins for managers, so there's one account and one message board: ESPN's.
- Pickups, drops, and trades made on ESPN show up in League Hub's **Activity**.
- Each finished week's scores are compared with ESPN's (Commissioner Tools, ESPN shows the comparison).

## Try It Before You Switch

Moving your league off ESPN next season? With **Right here** selected, turn on **Copy the ESPN league as it happens** (Commissioner Tools, ESPN). League Hub then copies every move and lineup from ESPN as if each manager made it in League Hub, notes anything its rules would have handled differently, and compares the weekly scores. Your league keeps playing on ESPN the whole time.

League Hub isn't affiliated with, endorsed by, or connected to ESPN. ESPN is a trademark of ESPN, Inc.
