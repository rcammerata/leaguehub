# Troubleshooting

What to do when something doesn't look right

## Setting Up

| What you see | What to do |
| --- | --- |
| No **League** menu in the spreadsheet | Reload the page and wait 10 seconds. Still nothing: go to the Apps Script tab, pick **lhSetup** in the list at the top, click **Run**, then go back to the spreadsheet, reload it, and click **League**, then **Set Up**. See [No League Menu?](setup.md#no-league-menu) |
| "Google hasn't verified this app" | Normal for a script you add yourself. Click **Advanced**, then **Go to (your project)**, then **Allow**. |
| "Publish this script as a web app first" | Do [step 2 of Setup](setup.md#2-publish-it-as-a-web-app), then click **League**, then **Set Up** again. |
| It asks for "the web app address" | In Apps Script, click **Deploy**, then **Manage deployments**, and copy the **Web app** address (it ends in `/exec`). |
| "This setup link has expired" | Click **League**, then **Set Up** again for a new one (each works once, for 3 days). |
| "This league is already set up" | It worked already. Click **League**, then **Get the App Link**. |

## Using the App

| What you see | What to do |
| --- | --- |
| A gray line at the top about a Google Apps Script user | Normal for apps made with Google Apps Script. It can be closed. |
| "Couldn't reach the league" | Check your internet connection. If it keeps happening, the commissioner can check **League**, then **Status** in the spreadsheet. |
| "Please sign in again" | Sign in (sign-ins last 180 days with **Keep me signed in**), or tap **Forgot your password?** |
| Forgot a password | **Forgot your password?** emails a code (if the account has an email). Otherwise the commissioner can give a temporary password: Commissioner Tools, Managers, **Temporary password**. |
| A player can't move | Their game has started (the lock). Players move again next week. |
| Nobody can add, drop, or trade | It's the preseason (moves open once the draft is done), or the league's last game is over (they open after next season's draft). |
| Scores look behind | Tap the refresh button at the top. During games the app checks every minute. |
| A team logo shows letters | The picture's website doesn't allow it to be shown elsewhere. Pick another picture or one of the built-in logos. |

## ESPN

| What you see | What to do |
| --- | --- |
| "ESPN says this league is private" | Paste your two ESPN codes: see [Leagues on ESPN](espn.md#the-two-codes-for-a-private-league). |
| It worked, then stopped | The ESPN codes expire after about a year. Copy them again. |
| "Check the league number" | It's the number after `leagueId=` in your ESPN league's web address. |

## Still Stuck

In the spreadsheet, click **League**, then **Status**: it shows the last automatic update and any problem it hit. **Commissioner Tools**, then **How It's Running** in the app shows the same. You can also [open an issue on GitHub](https://github.com/rcammerata/leaguehub/issues) with a screenshot (leave out passwords and ESPN codes).
