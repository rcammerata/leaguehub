/*
 * Server, part 2: logins. Everyone picks their own username and password, can change it, and can reset a forgotten
 * one with a code sent by email (or the commissioner can give them a temporary one). Passwords are stored only as a
 * salted, repeated HMAC-SHA256 fingerprint; sign-ins are a random token kept for 180 days (also only as a fingerprint).
 *   users doc: { users: { uid: { name, username, email, role: 'manager'|'commish', teams: [ids], salt, hash, prefs } },
 *                invites: { code: { team, exp } }, resets: { codeHash: { uid, exp } } }
 *   sessions doc: { tokenHash: { uid, exp } }
 */
(function (root) {
  const LH = root.LH, U = LH.util, ST = LH.store;
  const A = LH.auth = {};
  const ROUNDS = 400, SESSION_DAYS = 180;
  const fail = (msg) => { throw new Error(msg); };

  const b64 = (bytes) => Utilities.base64EncodeWebSafe(bytes);
  A.hash = (password, salt) => {
    let h = String(password);
    for (let i = 0; i < ROUNDS; i++) h = b64(Utilities.computeHmacSha256Signature(h, salt + ':' + i));
    return h;
  };
  A.fingerprint = (text) => b64(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text)));
  A.random = () => (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  A.code = () => String(Math.floor(100000 + Math.random() * 900000));   // 6 digits, easy to type from an email

  A.doc = () => ST.get('users', { users: {}, invites: {}, resets: {} });
  A.cleanName = (u) => String(u || '').trim().toLowerCase();
  A.findByLogin = (doc, login) => {
    const l = A.cleanName(login);
    if (!l) return null;
    const ids = Object.keys(doc.users);
    for (let i = 0; i < ids.length; i++) { const u = doc.users[ids[i]]; if (A.cleanName(u.username) === l || (u.email && A.cleanName(u.email) === l)) return Object.assign({ id: ids[i] }, u); }
    return null;
  };
  A.checkPassword = (pw) => {
    pw = String(pw || '');
    if (pw.length < 6) fail('Passwords need at least 6 characters.');
    if (pw.length > 200) fail('That password is too long.');
    return pw;
  };
  A.checkUsername = (doc, username, uid) => {
    const u = String(username || '').trim();
    if (!/^[A-Za-z0-9._ -]{3,30}$/.test(u)) fail('Usernames are 3 to 30 letters or numbers (dots, dashes, and spaces are fine).');
    const other = A.findByLogin(doc, u);
    if (other && other.id !== uid) fail('Someone already has that username.');
    return u;
  };
  A.checkEmail = (email) => {
    const e = String(email || '').trim();
    if (e && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail('That email address doesn’t look right.');
    return e;
  };

  // A new account (the first one is the commissioner). Returns { uid }.
  A.create = (doc, fields) => {
    const uid = 'u' + Object.keys(doc.users).length + U.id('').slice(-4);
    const salt = A.random().slice(0, 16);
    doc.users[uid] = { name: String(fields.name || fields.username).trim().slice(0, 40), username: A.checkUsername(doc, fields.username), email: A.checkEmail(fields.email),
      role: fields.role || 'manager', teams: fields.teams || [], salt, hash: A.hash(A.checkPassword(fields.password), salt), created: Date.now(), prefs: fields.prefs || {} };
    return { uid };
  };
  A.setPassword = (doc, uid, pw) => { const u = doc.users[uid]; u.salt = A.random().slice(0, 16); u.hash = A.hash(A.checkPassword(pw), u.salt); u.pwAt = Date.now(); };

  // Too many wrong passwords in a row: wait 15 minutes
  const tries = (login) => { const c = CacheService.getScriptCache(), k = 'LH_TRY_' + A.fingerprint(A.cleanName(login)).slice(0, 20); return { n: Number(c.get(k)) || 0, bump: () => c.put(k, String((Number(c.get(k)) || 0) + 1), 900), clear: () => c.remove(k) }; };
  A.login = (login, password) => {
    const t = tries(login);
    if (t.n >= 10) fail('Too many tries. Wait 15 minutes, or use "Forgot password".');
    const doc = A.doc(), u = A.findByLogin(doc, login);
    if (!u || A.hash(String(password || ''), u.salt) !== u.hash) { t.bump(); fail('That username or password isn’t right.'); }
    t.clear();
    return A.startSession(u.id);
  };
  A.startSession = (uid) => {
    const token = A.random(), s = ST.get('sessions', {});
    const now = Date.now();
    Object.keys(s).forEach(k => { if (s[k].exp < now) delete s[k]; });
    s[A.fingerprint(token)] = { uid, exp: now + SESSION_DAYS * U.DAY, at: now };
    ST.put('sessions', s);
    return { token, uid };
  };
  A.endSession = (token) => { const s = ST.get('sessions', {}); delete s[A.fingerprint(token)]; ST.put('sessions', s); };
  // The signed-in user for a token, or null
  A.who = (token) => {
    if (!token) return null;
    const s = ST.get('sessions', {}), hit = s[A.fingerprint(token)];
    if (!hit || hit.exp < Date.now()) return null;
    const u = A.doc().users[hit.uid];
    return u ? Object.assign({ id: hit.uid }, u) : null;
  };
  A.signOutEverywhere = (uid) => { const s = ST.get('sessions', {}); Object.keys(s).forEach(k => { if (s[k].uid === uid) delete s[k]; }); ST.put('sessions', s); };

  // ---- Invites: the commissioner sends each manager a link to claim a team and make a login
  A.invite = (doc, team) => {
    Object.keys(doc.invites).forEach(c => { if (doc.invites[c].team === team) delete doc.invites[c]; });
    const code = A.random().slice(0, 10);
    doc.invites[code] = { team, exp: Date.now() + 60 * U.DAY };
    return code;
  };
  A.join = (doc, code, fields) => {
    const inv = doc.invites[code];
    if (!inv || inv.exp < Date.now()) fail('That invite link has expired. Ask the commissioner for a new one.');
    const { uid } = A.create(doc, Object.assign({}, fields, { role: 'manager', teams: [inv.team] }));
    delete doc.invites[code];
    return uid;
  };

  // ---- Forgot password: a 6-digit code by email, good for 30 minutes
  A.forgot = (doc, login) => {
    const u = A.findByLogin(doc, login);
    if (!u || !u.email) return null;    // the screen says the same thing either way
    const code = A.code();
    doc.resets[A.fingerprint(code + u.id)] = { uid: u.id, exp: Date.now() + 30 * U.MIN };
    return { user: u, code };
  };
  A.reset = (doc, login, code, password) => {
    const u = A.findByLogin(doc, login);
    const k = u && A.fingerprint(String(code || '').trim() + u.id), hit = k && doc.resets[k];
    if (!hit || hit.exp < Date.now()) fail('That code isn’t right or has expired. Ask for a new one.');
    A.setPassword(doc, u.id, password);
    delete doc.resets[k];
    return u.id;
  };
  // The commissioner can give someone a temporary password (shown once) when email isn't set up
  A.temporary = (doc, uid) => { const pw = 'go' + A.code(); A.setPassword(doc, uid, pw); doc.users[uid].mustChange = true; return pw; };

  // What the app may know about a user (never the password fingerprint)
  A.publicUser = (u) => u && { id: u.id, name: u.name, username: u.username, email: u.email || '', role: u.role, teams: u.teams || [], prefs: u.prefs || {}, mustChange: !!u.mustChange };
})(typeof globalThis !== 'undefined' ? globalThis : this);
