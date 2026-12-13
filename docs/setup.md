# Set Up League Hub

About 10 minutes on a computer, with a free Google account. Nobody else needs an account of any kind: your league just opens a link.

League Hub runs in **your** Google account: a spreadsheet holds your league, and a small script inside it is the app. There's no website to host.

Want to look around first? Open the **[demo](https://rcammerata.github.io/leaguehub/demo/)** (a made-up league; nothing you change is saved).

## 1. Make the League's Spreadsheet

1. Open **[sheets.new](https://sheets.new)** (it makes a new Google Sheet). Click **Untitled spreadsheet** at the top left and type your league's name.
2. Click **Extensions**, then **Apps Script**. A new tab opens with a file called `Code.gs`.
3. Delete everything in `Code.gs`.
4. On **[the website](https://rcammerata.github.io/leaguehub/#setup)**, click **Copy Loader.gs**, and paste it into `Code.gs`. (Or open **[Loader.gs](../dist/Loader.gs)**, click the **Copy raw file** button, two overlapping squares at the top right of the file, and paste that.)
5. Click **Save** (the disk icon).

## 2. Publish It as a Web App

1. Click the blue **Deploy** button (top right), then **New deployment**.
2. Click the gear next to **Select type**, then **Web app**.
3. Set **Execute as** to **Me** and **Who has access** to **Anyone**.
4. Click **Deploy**, then **Authorize access**, and pick your Google account.
5. Google says **"Google hasn't verified this app"**. That's normal for a script you add yourself. Click **Advanced**, then **Go to (your project) (unsafe)**, then **Allow**. [What it can do](#what-it-can-do-in-your-google-account) is listed below.
6. Copy the **Web app** address (it ends in `/exec`). This is your league's app. Click **Done**.

## 3. Create the League

1. Go back to the spreadsheet's tab and **reload the page**. After a few seconds a **League** menu appears next to **Help**.
2. Click **League**, then **Set Up**. If Google asks for permission again, allow it. If it asks for the web app address, paste the one you copied (it ends in `/exec`).
3. A small window opens. Click **Create the league**.
4. Fill in the form:
   - Your league's name and number of teams
   - **Where does your league play?**
     - **Right here, in this app**: the draft, lineups, pickups, waivers, and trades all happen in League Hub.
     - **On ESPN, with this app alongside**: keep playing on ESPN; League Hub copies your ESPN league and adds live scores, win chances, money, history, and more. See [Leagues on ESPN](espn.md).
   - Your name, a username, and a password (and an email for password resets)
5. Click **Create the league**. You're the commissioner.

### No League Menu?

Google sometimes doesn't show a new script's menu until the script has run once. If you don't see **League** after reloading:

1. Go back to the **Apps Script** tab.
2. At the top, next to **Debug**, pick **lhSetup** in the list of functions.
3. Click **Run**. If Google asks for permission, allow it (see step 2.5 above).
4. When the log at the bottom says **Done**, go back to the spreadsheet tab, **reload it**, and click **League**, then **Set Up** to finish.

## 4. Invite Your League

Your league's app is the web app's address. In the spreadsheet, **League**, then **Get the App Link** shows it, along with a short link (like `tinyurl.com/abc123`) that's easier to send. See [Your League's Link](your-link.md).

In the app, tap **More**, then **Commissioner Tools**:

- **Managers**: send each manager their team's **Invite link** (they pick their own login), or tap **Make a login** to make one for them and give them the temporary password. (Keeping your league on ESPN? Skip this: only you sign in, and everyone else just opens the link.)
- **Share the App**: your league's link, and a button that makes a short one with a name you pick (like `tinyurl.com/ourleague`).
- Everyone can put the app on their phone's home screen: **More**, then **Put the App on Your Phone**. See [Phones and Notifications](phones.md).

## 5. Pick Your Rules

**More**, then **Commissioner Tools**, then any section under **League Settings**: rosters and lineups, scoring, schedule and playoffs, waivers, trades, the draft and keepers, money, and notifications. Every change takes effect right away. [Every setting](settings.md) is listed with what it does.

Past seasons go in **More**, then **League History** (**Add a Season**). Each new season is added there by itself when it's over.

## What it Can Do in Your Google Account

Google asks you to allow these when you set it up:

| Permission | Why |
| --- | --- |
| See and edit **this spreadsheet** | Your league is kept in hidden tabs. It can't open anything else in your Google Drive. |
| Connect to an external service | To read NFL stats and schedules from ESPN, to get League Hub's newest version from GitHub, to make a short link (TinyURL), and to send phone notifications (if people turn them on). |
| Send email as you | Password reset codes and the emails each person picks (weekly summary, trade offers, and so on). Google allows about 100 a day. You can turn emails off. |
| Run when you're not around | Every 10 minutes it checks for waivers to process, trades to settle, lineups to set, and the new week. |
| Display content in prompts and sidebars | The small windows the **League** menu opens, with your league's links. |

League Hub updates itself: about every 10 minutes it checks GitHub for a newer version. A copy is kept in the spreadsheet in case GitHub is down. To update right away, click **League**, then **Update Now**.

## If Something Goes Wrong

See [Troubleshooting](troubleshooting.md). The two most common:

- **No League menu**: see [No League Menu?](#no-league-menu) above.
- **"Publish this script as a web app first"**: do step 2, then use **League**, then **Set Up** again.
