/*
 * The app, part 8: getting in and your settings. Signing in, joining with an invite link, forgotten passwords,
 * creating the league the first time, your own settings (name, password, team name and logo, light/dark, text size,
 * notifications) and how to put the app on your phone's home screen.
 */
(function () {
  const LH = window.LH, U = LH.util, APP = window.APP, B = LH.brand;
  const field = (name, label, type, extra) => '<label class="field"><span>' + label + '</span><input class="input" name="' + name + '" type="' + (type || 'text') + '"' + (extra || '') + '></label>';

  APP.views.connect = () => APP.title('Welcome') + '<p class="sub intro">This app isn’t connected to a league yet. Open the link your commissioner sent you.</p>' +
    ((APP.C.product || {}).docsUrl ? '<div class="card form"><p><b>Starting a league?</b> It’s free and takes about 10 minutes with a Google account.</p><a class="btn gold" href="' + U.esc(APP.C.product.docsUrl) + '">How to Set it Up</a></div>' : '');
  // (page: a members-only page someone tried to open; with the public page on, a way back to it)
  const FOR = { team: 'your team', claims: 'your claims', players: 'the players', trades: 'trades', messages: 'messages', settings: 'your settings', commish: 'Commissioner Tools', draft: 'the draft room', keepers: 'keepers', more: 'everything' };
  APP.views.login = (page) => {
    if (APP.param('join')) return APP.views.join(APP.param('join'));
    const pub = APP.publicOn && APP.publicOn(), b = APP.state.boot, espn = APP.onEspn && b && b.settings && APP.onEspn();
    // (a league on ESPN: only the commissioner signs in; everyone else just uses the link)
    return (pub ? APP.back('#home', b.league.name) : '') + APP.title(espn ? 'Commissioner Sign In' : 'Sign In') + '<p class="sub intro">' + (espn ? 'This league plays on ESPN, so everything is on this link with no sign-in needed. Only the commissioner signs in here.' :
      (FOR[page] ? 'Sign in to see ' + FOR[page] + '. ' : '') + 'Use the username and password you made. New here? Open the invite link from your commissioner.') + '</p>' +
      '<form data-form="login" class="card form">' + field('login', 'Username or email', 'text', ' autocomplete="username" autocapitalize="none" required') + field('password', 'Password', 'password', ' autocomplete="current-password" required') +
      '<label class="check"><input type="checkbox" name="keep" value="1" checked><span>Keep me signed in on this device<small>Turn this off on a shared or public computer.</small></span></label>' +
      '<button class="btn gold block" type="submit">Sign In</button></form><p><a class="link" href="#forgot">Forgot your password?</a></p>';
  };
  // signed in: back to the page they were trying to open (or This Week)
  APP.forms.login = (f) => { const btn = f.querySelector('button'), d = APP.formData(f); btn.disabled = true; APP.api('login', { login: d.login, password: d.password }).then(r => { APP.signedIn(r, !!d.keep); APP.refresh(); const to = APP.state.afterLogin; APP.state.afterLogin = ''; APP.go(to && to !== '#login' ? to : '#home'); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };
  APP.views.join = (code) => {
    code = code || APP.route().args[0] || APP.param('join');
    if (!APP.state.joinTeam && !APP.state.joinAsked) { APP.state.joinAsked = true; APP.api('invitedTeam', { code }).then(r => { APP.state.joinTeam = r.team; APP.render(); }).catch(e => { APP.state.joinTeam = '!' + e.message; APP.render(); }); }
    const t = APP.state.joinTeam || '';
    if (t[0] === '!') return APP.title('Join the League') + '<div class="err">' + U.esc(t.slice(1)) + '</div>';
    return APP.title('Join the League') + '<p class="sub intro">' + (t ? 'You’re taking over <b>' + U.esc(t) + '</b>. ' : '') + 'Make a login you’ll remember.</p><form data-form="join" class="card form"><input type="hidden" name="code" value="' + U.esc(code) + '">' +
      field('name', 'Your name', 'text', ' autocomplete="name" required') + field('username', 'Pick a username', 'text', ' autocomplete="username" autocapitalize="none" required minlength="3"') +
      field('password', 'Pick a password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') +
      '<label class="field"><span>Email (optional)</span><input class="input" name="email" type="email" autocomplete="email"><small>Only used for a forgotten password and the emails you choose.</small></label>' +
      '<button class="btn gold block" type="submit">Join</button></form>';
  };
  APP.forms.join = (f) => { const btn = f.querySelector('button'); btn.disabled = true; APP.api('join', APP.formData(f)).then(r => { APP.signedIn(r); APP.cleanUrl('#home'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; }); };
  APP.views.forgot = () => APP.state.resetFor ?
    APP.title('Reset Your Password') + '<p class="sub intro">Type the 6-digit code from the email and a new password.</p><form data-form="reset" class="card form"><input type="hidden" name="login" value="' + U.esc(APP.state.resetFor) + '">' + field('code', 'Code', 'text', ' inputmode="numeric" required') + field('password', 'New password', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold block" type="submit">Save and Sign In</button></form>' :
    APP.title('Forgot Your Password?') + '<p class="sub intro">If your account has an email address, we’ll send you a code. If not, your commissioner can give you a temporary password.</p><form data-form="forgot" class="card form">' + field('login', 'Username or email', 'text', ' autocapitalize="none" required') + '<button class="btn gold block" type="submit">Send Me a Code</button></form><p><a class="link" href="#login">Back to Sign In</a></p>';
  APP.forms.forgot = (f) => APP.api('forgot', APP.formData(f)).then(r => { APP.toast(r.message); if (/on its way/.test(r.message)) { APP.state.resetFor = f.login.value; APP.render(); } }).catch(e => APP.toast(e.message));
  APP.forms.reset = (f) => APP.api('reset', APP.formData(f)).then(r => { APP.signedIn(r); APP.state.resetFor = null; APP.refresh(); APP.go('#home'); }).catch(e => APP.toast(e.message));
  APP.views.mustChange = () => APP.title('Pick a New Password') + '<p class="sub intro">You signed in with a temporary password. Pick one only you know.</p><form data-form="newpw" class="card form">' + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold block" type="submit">Save</button></form>';
  APP.forms.newpw = (f) => APP.api('password', { password: f.password.value }).then(() => { APP.state.me.mustChange = false; APP.save('me', APP.state.me); APP.toast('Saved.'); APP.render(); }).catch(e => APP.toast(e.message));
  APP.actions.signOut = () => { APP.api('logout').catch(() => {}); APP.signedOut(); APP.go('#login'); };

  // ---- Creating the league (the link from the spreadsheet's League menu)
  APP.views.setup = (code) => {
    const P = (APP.C.product || {});
    if (!APP.state.setupInfo) { APP.api('setupCheck', { code }).then(r => { APP.state.setupInfo = r; APP.render(); }).catch(e => { APP.state.setupInfo = { error: e.message }; APP.render(); }); return '<div class="loading"><span class="spin"></span>Checking the setup link…</div>'; }
    const i = APP.state.setupInfo;
    if (i.error) return APP.title('Set Up') + '<div class="err">' + U.esc(i.error) + '</div>' + (/reach the league|isn.t connected/.test(i.error) ? APP.views.apiFix() : '');
    if (i.ready) return APP.title('All Set') + '<p class="sub intro">This league is already created.</p><a class="btn gold" href="' + location.pathname + '#login">Sign In</a>';
    if (!i.codeOk) return APP.title('Set Up') + '<div class="err">This setup link has expired. In the spreadsheet, click League, then Set Up, to make a new one.</div>';
    return APP.title('Create Your League') + '<p class="sub intro">Just the basics. Everything else (rules, scoring, teams, and managers) is in Commissioner Tools afterward. And if anything ever breaks, Backup Mode (in Commissioner Tools, and on the spreadsheet’s Backup Mode tab) lets you run the league from your Google Sheet.</p><form data-form="setup" class="card form"><input type="hidden" name="code" value="' + U.esc(code) + '">' +
      '<label class="field"><span>League name</span><input class="input" name="leagueName" value="' + U.esc(((P.defaults || {})['league.name']) || '') + '" required maxlength="40"></label>' +
      '<label class="field"><span>Number of teams</span><input class="input" name="teams" type="number" min="2" max="20" value="12" required></label>' +
      '<div class="field"><span>Where does your league play?</span>' + [['standalone', 'Right here, in this app', 'The draft, lineups, pickups, waivers, and trades all happen in this app. Nobody needs an ESPN account.'], ['espn', 'On ESPN, with this app alongside', 'Keep playing on ESPN. This app copies your ESPN league and adds live scores, win chances, money, history, and more.']]
        .map(o => '<label class="choice"><input type="radio" name="mode" value="' + o[0] + '" required' + ((((P.defaults || {})['league.mode']) || '') === o[0] ? ' checked' : '') + '>' + o[1] + '<small>' + o[2] + '</small></label>').join('') + '</div>' +
      '<label class="field"><span>Start from</span><select class="input" name="preset">' + (i.presets || []).map(p => '<option value="' + p.id + '">' + U.esc(p.label) + '</option>').join('') + '</select><small>You can change every rule afterward.</small></label>' +
      '<h3>You, the Commissioner</h3>' + field('name', 'Your name', 'text', ' required autocomplete="name"') + field('username', 'Pick a username', 'text', ' required minlength="3" autocapitalize="none" autocomplete="username"') +
      field('password', 'Pick a password (at least 6 characters)', 'password', ' required minlength="6" autocomplete="new-password"') + field('email', 'Email (for password resets)', 'email', ' autocomplete="email"') +
      '<button class="btn gold block" type="submit">Create the League</button></form>';
  };
  // When the link's Google address doesn't answer: paste the web app address (the one that ends in /exec)
  APP.views.apiFix = () => '<form data-form="apiFix" class="card form"><p><b>Let’s fix the league’s Google address.</b> In Apps Script, click <b>Deploy</b>, then <b>Manage deployments</b>, and copy the <b>Web app</b> URL (it ends in <b>/exec</b>). Make sure “Who has access” says <b>Anyone</b>.</p>' +
    '<label class="field"><span>Web app URL</span><input class="input" name="api" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="none" autocomplete="off" required></label><button class="btn gold block" type="submit">Try Again</button></form>';
  APP.forms.apiFix = (f) => {
    const u = f.api.value.trim();
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(u)) return APP.toast('That should start with https://script.google.com/ and end with /exec.');
    if (APP.C.api) return APP.toast('This app already has its Google address built in. Tell whoever set it up.');
    APP.save('api', u); APP.state.setupInfo = null; APP.state.err = ''; APP.render(); APP.refresh(true);
  };
  APP.forms.setup = (f) => {
    const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
    const d = APP.formData(f); d.appUrl = APP.homeUrl();
    APP.api('setup', d).then(r => { APP.signedIn(r); APP.state.setupInfo = null; APP.cleanUrl(d.mode === 'espn' ? '#commish/espn' : '#commish'); APP.refresh(); }).catch(e => { APP.toast(e.message); btn.disabled = false; });
  };

  // ---- My settings
  APP.views.settings = () => {
    const me = APP.state.me, team = APP.myTeam(), b = APP.state.boot, s = APP.settings(), p = APP.prefs(), np = me.prefs || {};
    const kinds = [['trades', 'Trade offers and results'], ['waivers', 'My waiver claim results'], ['lineup', 'A starter of mine is out or on a bye'], ['draft', 'My draft pick is up'], ['weekly', 'Weekly summary'], ['news', 'Announcements from the commissioner'], ['dms', 'Direct messages to my team'], ['board', 'Message board posts and replies'], ['league', 'Every move anyone makes']];
    const dflt = { trades: [1, 1], waivers: [1, 1], lineup: [1, 1], draft: [0, 1], weekly: [1, 0], news: [1, 1], dms: [1, 1], board: [0, 1], league: [0, 0] };
    const on = (ch, k) => { const v = (np[ch] || {})[k]; return v == null ? !!dflt[k][ch === 'email' ? 0 : 1] : !!v; };
    const pushOn = !!(np.push && np.push.on);
    const look = APP.section('Text Size and Look') + '<div class="card form"><div class="field"><span>Text size</span><div class="seg">' + [['normal', 'Normal'], ['large', 'Large'], ['larger', 'Larger']].map(o => '<button type="button" data-act="setSize" data-v="' + o[0] + '" aria-pressed="' + ((p.textSize || s.brand.textSize || 'normal') === o[0]) + '">' + o[1] + '</button>').join('') + '</div><small>Changes the text size on this device only.</small></div>' +
      '<div class="field"><span>Light or dark</span><div class="seg">' + [['auto', 'Automatic'], ['light', 'Light'], ['dark', 'Dark']].map(o => '<button type="button" data-act="setTheme" data-v="' + o[0] + '" aria-pressed="' + ((p.theme || 'auto') === o[0]) + '">' + o[1] + '</button>').join('') + '</div></div>' +
      '<label class="check" style="margin:4px 0 0"><input type="checkbox" data-change="setMotion"' + (p.still ? ' checked' : '') + '><span>Keep Top Scores from moving on its own</span></label></div>';
    return APP.title('My Settings', 'Signed in as ' + me.name) + look +
      (team ? APP.section('My Team') + '<div class="card form"><div style="display:flex;gap:14px;align-items:center;margin-bottom:12px">' + APP.logo(team, 'lg') + '<button class="btn" data-act="teamLogo">Change Logo</button></div>' +
        '<form data-form="teamName"><label class="field"><span>Team name</span><input class="input" name="name" value="' + U.esc(APP.team(team).name) + '" maxlength="40" required></label><button class="btn gold" type="submit">Save Name</button></form></div>' : '') +
      APP.section('Notifications') + '<div class="card form">' + (s.notify.email ? '<h3 style="margin-top:0">Email Me About</h3>' + (me.email ? '' : '<p class="muted">Add your email address below to get emails.</p>') + kinds.map(k => '<label class="check"><input type="checkbox" data-change="pref" data-ch="email" data-k="' + k[0] + '"' + (on('email', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') : '<p class="muted">This league doesn’t send emails right now.</p>') +
      (s.notify.push ? '<h3>Phone Notifications</h3><label class="check"><input type="checkbox" data-change="pushOn"' + (pushOn ? ' checked' : '') + '><span><b>Send notifications to my phone</b><br><span class="muted small">Uses the free ntfy app. No account is needed.</span></span></label>' +
        (pushOn ? APP.ntfySteps(np.push.topic, s) + kinds.map(k => '<label class="check"><input type="checkbox" data-change="pref" data-ch="push" data-k="' + k[0] + '"' + (on('push', k[0]) ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '<button class="btn" data-act="testPush">Send a Test</button>' : '') : '') + '</div>' +
      APP.section('Profile') + '<form data-form="profile" class="card form">' + '<label class="field"><span>Name</span><input class="input" name="name" value="' + U.esc(me.name) + '" required></label><label class="field"><span>Username</span><input class="input" name="username" value="' + U.esc(me.username) + '" required autocapitalize="none"></label>' +
      '<label class="field"><span>Email</span><input class="input" name="email" type="email" value="' + U.esc(me.email) + '"><small>Used for a forgotten password and the emails you pick.</small></label><button class="btn gold" type="submit">Save</button></form>' +
      APP.section('Password') + '<form data-form="pw" class="card form">' + field('old', 'Current password', 'password', ' autocomplete="current-password" required') + field('password', 'New password (at least 6 characters)', 'password', ' autocomplete="new-password" required minlength="6"') + '<button class="btn gold" type="submit">Change Password</button></form>' +
      '<div class="btns" style="margin-top:20px"><a class="btn" href="#install">Put the App on Your Phone</a><button class="btn" data-act="signOut">Sign Out</button></div>';
  };
  // How to set up ntfy, with links that open the app on the phone
  APP.ntfySteps = (topic, s) => {
    const server = String(s.notify.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, ''), web = server + '/' + topic;
    return '<div class="notice"><b>Two steps:</b><ol style="margin:8px 0 0;padding-left:20px"><li>Install the free <b>ntfy</b> app: <a href="https://apps.apple.com/app/ntfy/id1625396347" target="_blank" rel="noopener">iPhone</a> or <a href="https://play.google.com/store/apps/details?id=io.heckel.ntfy" target="_blank" rel="noopener">Android</a>.</li>' +
      '<li>Open ntfy, tap <b>+</b>, and type this exactly (it’s private to you): <br><code style="font-size:1.05rem;user-select:all">' + U.esc(topic) + '</code>' + (server !== 'https://ntfy.sh' ? '<br>Use the server ' + U.esc(server) : '') + '</li></ol><p class="small muted">On a computer you can also open <a href="' + U.esc(web) + '" target="_blank" rel="noopener">this page</a> to get notifications in the browser. Tapping a notification opens this app.</p></div>';
  };
  APP.actions.setTheme = (el) => APP.setPrefs({ theme: el.getAttribute('data-v') }) || APP.render();
  APP.actions.setSize = (el) => APP.setPrefs({ textSize: el.getAttribute('data-v') }) || APP.render();
  APP.actions.setMotion = (el) => APP.setPrefs({ still: el.checked }) || APP.render();
  APP.actions.pref = (el) => { const pr = {}; pr[el.getAttribute('data-ch')] = {}; pr[el.getAttribute('data-ch')][el.getAttribute('data-k')] = el.checked; APP.api('prefs', { prefs: pr }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); }).catch(e => APP.toast(e.message)); };
  APP.actions.pushOn = (el) => APP.api('prefs', { prefs: { push: { on: el.checked } } }).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.render(); }).catch(e => APP.toast(e.message));
  APP.actions.testPush = (el) => APP.run(el, 'testPush', {}, false).then(r => APP.toast(r.message)).catch(() => {});
  APP.forms.profile = (f) => APP.api('profile', APP.formData(f)).then(r => { APP.state.me = r.me; APP.save('me', r.me); APP.toast('Saved.'); APP.refresh(true); }).catch(e => APP.toast(e.message));
  APP.forms.pw = (f) => APP.api('password', APP.formData(f)).then(() => { APP.toast('Password changed.'); f.reset(); }).catch(e => APP.toast(e.message));
  APP.forms.teamName = (f) => APP.run(f.querySelector('button'), 'team', { team: APP.myTeam(), name: f.name.value }, 'Saved.');
  APP.actions.teamLogo = () => APP.logoPicker(APP.team(APP.myTeam()).logo, APP.team(APP.myTeam()).name, (logo) => APP.run(null, 'team', { team: APP.myTeam(), logo }, 'Logo saved.'), APP.myTeam());

  // ---- Picking a logo: a team logo from the edition's set (when it has one), letters, an emoji, one of the icons, a
  // picture from the phone or computer, or a link to a picture. A logo from the set or an uploaded picture becomes a
  // small square icon the league keeps, so it shows the same on every device and site.
  const logoBase = () => (APP.C.product || {}).logoBase || '';
  const logoList = () => APP.state.logoList ? Promise.resolve(APP.state.logoList)
    : fetch(logoBase() + 'logos.json').then(r => { if (!r.ok) throw new Error('no list'); return r.json(); }).then(l => (APP.state.logoList = l));
  const logoData = (id) => fetch(logoBase() + 'small/' + id + '.png').then(r => { if (!r.ok) throw new Error('no logo'); return r.blob(); })
    .then(b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(new Error('no logo')); f.readAsDataURL(b); }));
  APP.logoPicker = (current, name, save, team) => {
    const s = APP.settings(), gallery = !!(team && logoBase()), lg = Object.assign({ type: 'initials', value: B.initials(name), color: s.brand.color }, current || {});
    // (what the team has now, for the preview: the picture the league keeps, or its letters)
    const now = current && current.type === 'stored' ? (APP.state.logos || {})[team] || '' : B.dataUrl(current && current.type !== 'stored' ? current : { type: 'initials', value: B.initials(name), color: s.brand.color }, s.brand.color);
    // (a team with no logo yet, or a picture the league keeps, starts on the set's logos when there are some)
    if (gallery && (!current || current.type === 'stored')) lg.type = 'gallery';
    else if (lg.type === 'stored') lg.type = 'upload';
    lg.data = '';
    let listErr = false;
    const draw = () => {
      const prev = '<img class="tl lg" id="lgPrev" alt="" src="' + U.esc(lg.type === 'upload' || lg.type === 'gallery' ? (lg.data || now) : B.dataUrl(lg, s.brand.color)) + '">';
      const colors = '<div class="chips">' + B.COLORS.map(c => '<button class="chip" style="background:' + c + ';border-color:' + c + ';width:40px" aria-label="Color ' + c + '" data-c="' + c + '"' + (lg.color === c ? ' aria-pressed="true"' : '') + '></button>').join('') + '</div>';
      const tabs = '<div class="seg lg-tabs" style="margin-bottom:10px">' + (gallery ? [['gallery', 'Logos']] : []).concat([['initials', 'Letters'], ['emoji', 'Emoji'], ['preset', 'Icons']]).concat(team ? [['upload', 'Upload']] : []).concat([['url', 'Link']]).map(t => '<button data-t="' + t[0] + '" aria-pressed="' + (lg.type === t[0] || (lg.type === 'mark' && t[0] === 'preset')) + '">' + t[1] + '</button>').join('') + '</div>';
      let body = '';
      if (lg.type === 'gallery') {
        const list = APP.state.logoList;
        body = '<div class="lg-grid" id="lgGrid">' + (list ? list.map(x => '<button type="button" class="lg-pick" data-g="' + U.esc(x.id) + '" aria-pressed="' + (lg.pick === x.id) + '" aria-label="' + U.esc(x.name) + '" title="' + U.esc(x.name) + '"><img alt="" width="56" height="56" loading="lazy" src="' + U.esc(logoBase() + 'small/' + x.id + '.png') + '"></button>').join('')
          : '<p class="faint" style="grid-column:1/-1;margin:8px 0">' + (listErr ? 'The logos didn’t load. Check your connection, then try again.' : 'Loading the logos…') + '</p>') + '</div>' +
          '<p class="muted small lg-credit">Pictures in these logos are from game-icons.net (CC BY 3.0)</p>';
      }
      if (lg.type === 'initials') body = '<label class="field"><span>Letters (1 to 3)</span><input class="input" id="lgText" maxlength="3" value="' + U.esc(lg.value) + '"></label>' + colors;
      if (lg.type === 'emoji') body = '<div class="chips" style="flex-wrap:wrap">' + B.EMOJI.map(e => '<button class="chip" data-e="' + e + '" aria-pressed="' + (lg.value === e) + '" style="font-size:1.4rem">' + e + '</button>').join('') + '</div>' + colors;
      if (lg.type === 'preset' || lg.type === 'mark') body = '<div class="chips" style="flex-wrap:wrap">' + Object.keys(B.marks()).map(n => ['mark', n]).concat(B.ICON_NAMES.map(n => ['preset', n])).map(x => '<button class="chip" data-i="' + x[1] + '" data-k="' + x[0] + '" aria-pressed="' + (lg.value === x[1]) + '" style="padding:4px"><img alt="' + x[1] + '" width="40" height="40" src="' + U.esc(B.dataUrl({ type: x[0], value: x[1], color: lg.color || s.brand.color })) + '"></button>').join('') + '</div>' + colors;
      if (lg.type === 'upload') body = '<label class="field"><span>Picture from your phone or computer</span><input class="input" id="lgFile" type="file" accept="image/*"><small>Square pictures look best. To get a team’s ESPN logo, open the team on ESPN, press and hold the logo, and save it to your photos first.</small></label>';
      if (lg.type === 'url') body = '<label class="field"><span>Link to a picture</span><input class="input" id="lgUrl" placeholder="https://" value="' + U.esc(lg.value && /^https/.test(lg.value) ? lg.value : '') + '"><small>Find a picture online, right-click (or press and hold) it, choose "Copy image address", and paste it here. Square pictures look best.</small></label>';
      const d = APP.dialog('Pick a Logo', '<div style="display:flex;justify-content:center;margin:0 0 12px">' + prev + '</div>' + tabs + body + '<button class="btn gold block" id="lgSave">Save</button>', { noFocus: true });
      d.querySelectorAll('[data-t]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-t'); lg.value = lg.type === 'initials' ? B.initials(name) : lg.type === 'emoji' ? B.EMOJI[0] : lg.type === 'preset' ? 'trophy' : ''; lg.data = ''; lg.pick = ''; lg.loading = null; draw(); }; });
      // the set's logos: the list once, then each one picked is fetched as the small icon the league keeps
      if (lg.type === 'gallery' && !APP.state.logoList && !listErr) logoList().then(() => { if (lg.type === 'gallery' && document.getElementById('lgGrid')) draw(); }).catch(() => { listErr = true; if (lg.type === 'gallery' && document.getElementById('lgGrid')) draw(); });
      d.querySelectorAll('[data-g]').forEach(x => { x.onclick = () => {
        const id = x.getAttribute('data-g');
        lg.pick = id; lg.data = '';
        d.querySelectorAll('[data-g]').forEach(y => y.setAttribute('aria-pressed', String(y === x)));
        d.querySelector('#lgPrev').src = logoBase() + 'small/' + id + '.png';
        const p = lg.loading = logoData(id).then(data => { if (lg.pick === id) lg.data = data; return data; });
        p.catch(() => {});
      }; });
      d.querySelectorAll('[data-c]').forEach(x => { x.onclick = () => { lg.color = x.getAttribute('data-c'); draw(); }; });
      d.querySelectorAll('[data-e]').forEach(x => { x.onclick = () => { lg.value = x.getAttribute('data-e'); draw(); }; });
      d.querySelectorAll('[data-i]').forEach(x => { x.onclick = () => { lg.type = x.getAttribute('data-k'); lg.value = x.getAttribute('data-i'); draw(); }; });
      const t = d.querySelector('#lgText'); if (t) t.oninput = () => { lg.value = t.value.toUpperCase(); d.querySelector('#lgPrev').src = B.dataUrl(lg, s.brand.color); };
      const u = d.querySelector('#lgUrl'); if (u) u.oninput = () => { lg.value = u.value.trim(); if (/^https:\/\//.test(lg.value)) d.querySelector('#lgPrev').src = lg.value; };
      const f = d.querySelector('#lgFile'); if (f) f.onchange = () => { const file = f.files && f.files[0]; if (!file) return; APP.squareIcon(file).then(data => { lg.data = data; d.querySelector('#lgPrev').src = data; }).catch(e => APP.toast(e.message)); };
      d.querySelector('#lgSave').onclick = () => {
        if (lg.type === 'gallery') {
          if (!lg.pick) return APP.toast('Pick a logo first.');
          const btn = d.querySelector('#lgSave'); btn.disabled = true;
          return (lg.data ? Promise.resolve(lg.data) : lg.loading || logoData(lg.pick)).then(data => APP.api('logoStore', { team, data }))
            .then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); })
            .catch(e => { btn.disabled = false; APP.toast(e && e.message && e.message !== 'no logo' ? e.message : 'That logo didn’t load. Check your connection, then try again.'); });
        }
        if (lg.type === 'upload') {
          if (!lg.data) return APP.toast('Pick a picture first.');
          const btn = d.querySelector('#lgSave'); btn.disabled = true;
          return APP.api('logoStore', { team, data: lg.data }).then(() => { APP.closeDialog(); APP.toast('Logo saved.'); APP.refresh(true); }).catch(e => { btn.disabled = false; APP.toast(e.message); });
        }
        try { const clean = B.cleanImage(lg); APP.closeDialog(); save(clean); } catch (e) { APP.toast(e.message); }
      };
    };
    draw();
  };
  // A picture file made into a 128 by 128 PNG (the whole picture fits, centered, on a clear square)
  APP.squareIcon = (file) => new Promise((resolve, reject) => {
    if (!/^image\//.test(file.type || '')) return reject(new Error('That file isn’t a picture.'));
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { try { const n = 128, c = document.createElement('canvas'); c.width = c.height = n; const w = img.naturalWidth || n, h = img.naturalHeight || n, k = Math.min(n / w, n / h);
      c.getContext('2d').drawImage(img, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); URL.revokeObjectURL(url); resolve(c.toDataURL('image/png')); } catch (e) { reject(new Error('That picture couldn’t be used.')); } };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That picture couldn’t be opened. Try a PNG or JPG.')); };
    img.src = url;
  });

  // ---- Putting the app on the home screen
  APP.views.install = () => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
    const iosSteps = APP.section('iPhone or iPad') + '<ol class="card form" style="padding-left:34px"><li>Open this page in <b>Safari</b> (the compass icon).</li><li>Tap the <b>Share</b> button (a square with an arrow pointing up) at the bottom of the screen.</li><li>Scroll down and tap <b>Add to Home Screen</b>.</li><li>Make sure <b>Open as Web App</b> is turned on.</li><li>Tap <b>Add</b> in the top right corner.</li></ol>';
    const andSteps = APP.section('Android') + '<ol class="card form" style="padding-left:34px"><li>Open this page in <b>Chrome</b>.</li><li>Tap the <b>three dots</b> in the top right corner.</li><li>Tap <b>Add to Home screen</b> (or <b>Install app</b>).</li><li>Tap <b>Add</b> or <b>Install</b>.</li></ol>';
    // (named as the menu names it: Add the App to Your Phone on the public page, Put the App on Your Phone signed in)
    return APP.title(APP.visitor() ? 'Add the App to Your Phone' : 'Put the App on Your Phone') + '<p class="sub intro">It takes about 10 seconds. Then the app opens from your home screen like any other app.</p>' +
      (ios ? iosSteps + andSteps : android ? andSteps + iosSteps : iosSteps + andSteps) +
      APP.section('Computer') + '<p class="card form">Bookmark this page. In Chrome or Edge you can also click the install icon at the right end of the address bar.</p>';
  };
})();
