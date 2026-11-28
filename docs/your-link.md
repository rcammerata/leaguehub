# Your League's Link

Your league's app is your Google web app's address, so there's nothing to host

## The App's Address

When you published the script as a web app (step 2 of [Setup](setup.md)), Google gave it an address like:

`https://script.google.com/macros/s/AKfy…/exec`

That address **is** your league's app. Anyone who opens it sees your league (and can sign in to make changes). Find it any time in the spreadsheet: **League**, then **Get the App Link**. In the app it's under **More**, then **Commissioner Tools**, then **Share the App**.

## A Short Link

That address is long, so League Hub makes a short one for you:

- **In the spreadsheet**: **League**, then **Get the App Link** shows a short link (like `tinyurl.com/abc123`) next to the full one. It's made the first time you open that window, and it never changes.
- **With a name you pick**: in the app, **More**, then **Commissioner Tools**, then **Share the App**. Type a name (like `ourleague`) and tap **Make the Short Link** for `tinyurl.com/ourleague`.

Short links come from TinyURL, which is free and needs no account. They just send people to your league's address.

## What People See

- The first time someone (other than you) opens the app, Google may show a gray line at the top that says the app was made by a Google Apps Script user, not by Google. That's normal for every app like this. It can be closed.
- The app works in any web browser, on phones and computers. On a computer the pages are across the top; on a phone, at the bottom.

## On Phones

Everyone can put the link on their home screen so it opens like an app. See [Phones and Notifications](phones.md).

## Changing the Address

Google's address stays the same as long as you keep the same deployment. When you change the script, use **Deploy**, then **Manage deployments**, then the pencil, and pick **New version**, so the address doesn't change. (League Hub updates itself, so you shouldn't need to.)
