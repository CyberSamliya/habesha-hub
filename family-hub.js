(function () {
  'use strict';
  // Family Hub: every member has their own login (Supabase Auth, "Habesha Hub" project).
  //  * A head of family accepts the responsibilities, creates an account and registers the
  //    family, which waits for approval by a hub admin.
  //  * Once approved, the head (or co-head) shares an invite link; relatives who open it
  //    create an account and join straight away.
  //  * Members see their own family, the other families' introductions, the family board
  //    and the Church teaching. Admins approve families and upload lessons.
  // The database rules (supabase/family-hub-phase1.sql) decide who can see and change what;
  // this page only shows the right screens. Teaching progress is kept in this browser.
  const D = window.FAMILY_HUB || { parts: [], introductions: [], announcements: [], contactEmail: 'info@habeshahubusa.com' };
  const UP = D.uploads || {};
  const SKEY = 'hh-fh-session', PKEY = 'hh-family-parts', IKEY = 'hh-fh-intent';
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: this visit only */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };
  const mail = (subject, body) => 'mailto:' + D.contactEmail + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  const paras = t => String(t || '').split(/\n\s*\n/).map(x => el('p', '', x.trim())).filter(x => x.textContent);
  const place = m => [m.city, m.state, m.country].filter(Boolean).join(', ');
  const famName = n => n ? n + ' family' : '';
  const REL = { spouse: 'Spouse', son: 'Son', daughter: 'Daughter', brother: 'Brother', sister: 'Sister', parent: 'Parent', grandparent: 'Grandparent',
    grandchild: 'Grandchild', cousin: 'Cousin', aunt: 'Aunt', uncle: 'Uncle', niece: 'Niece', nephew: 'Nephew', 'in-law': 'In-law', child: 'Child', other: 'Relative' };
  const connected = !!(UP.url && UP.key);
  const msgOf = e => String((e && e.message) || e || 'Something went wrong.');
  // Amharic for sentences with names or numbers in them (family-hub-i18n.js). Fixed phrases
  // are translated by the site's language switch, so they stay in English here.
  const amharic = () => { try { return localStorage.getItem('hh_lang') === 'am'; } catch (e) { return false; } };
  const t = (en, vars) => {
    let out = (amharic() && window.FH_AM && window.FH_AM[en]) || en;
    Object.entries(vars || {}).forEach(([k, v]) => { out = out.split('{' + k + '}').join(v); });
    return out;
  };
  const plural = (n, one, many, vars) => t(n === 1 ? one : many, Object.assign({ n }, vars || {}));

  // Larger text, remembered on this device.
  const TKEY = 'hh-fh-text';
  function textSize() {
    const big = !!store.get(TKEY, false), b = $('textSize');
    document.documentElement.classList.toggle('fh-big', big);
    b.setAttribute('aria-pressed', String(big)); b.textContent = big ? 'A− Normal text' : 'A+ Larger text';
  }
  $('textSize').addEventListener('click', () => { store.set(TKEY, !store.get(TKEY, false)); textSize(); window.dispatchEvent(new Event('resize')); });
  textSize();

  // ---------------------------------------------------------------- address bar
  // Links from emails bring a session (sign-up confirmation, password reset) or an error in
  // the "#" part. Read it once and remove it, so it is not bookmarked or shared.
  const params = new URLSearchParams(location.search);
  const fromEmail = (() => {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token')) return { type: h.get('type') || '', session: { access_token: h.get('access_token'), refresh_token: h.get('refresh_token') || '', expires_at: Number(h.get('expires_at')) || 0 } };
    if (h.get('error_description')) return { error: h.get('error_description').replace(/\+/g, ' ') };
    return null;
  })();
  let inviteCode = (params.get('invite') || '').trim().toUpperCase();
  if (fromEmail || params.has('invite') || params.has('start')) history.replaceState(null, '', location.pathname);

  // ---------------------------------------------------------------- Supabase calls
  let session = store.get(SKEY, null);
  function saveSession(s, user) {
    session = { access_token: s.access_token, refresh_token: s.refresh_token || (session && session.refresh_token) || '',
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: user || s.user || (session && session.user) || null };
    if (session.user) session.user = { id: session.user.id, email: session.user.email, meta: session.user.user_metadata || session.user.meta || {} };
    store.set(SKEY, session);
  }
  function dropSession() { session = null; store.del(SKEY); }
  async function raw(path, opt = {}) {
    const headers = Object.assign({ apikey: UP.key }, opt.token ? { Authorization: 'Bearer ' + opt.token } : {}, opt.body && typeof opt.body === 'string' ? { 'Content-Type': 'application/json' } : {}, opt.headers || {});
    const r = await fetch(UP.url + path, { method: opt.method || 'GET', headers, body: opt.body });
    const body = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) {
      const e = new Error((body && (body.msg || body.message || body.error_description || body.error)) || ('Request failed (' + r.status + ')'));
      e.status = r.status; e.code = body && (body.error_code || body.code); throw e;
    }
    return body;
  }
  let refreshing = null;
  async function token() {
    if (!session) return null;
    if (session.expires_at * 1000 - Date.now() > 60000) return session.access_token;
    if (!session.refresh_token) { dropSession(); return null; }
    refreshing = refreshing || raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }) })
      .then(s => { saveSession(s); return session.access_token; })
      .catch(() => { dropSession(); return null; })
      .finally(() => { refreshing = null; });
    return refreshing;
  }
  async function api(path, opt = {}) { return raw(path, Object.assign({}, opt, { token: await token() })); }
  const rpc = (fn, args) => api('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args || {}) });
  const back = (q) => location.origin + location.pathname + (q || '');

  // ---------------------------------------------------------------- places
  // Every location must be a real place: countries, regions and cities come from
  // data/places (GeoNames, built by tools/build-places.js).
  const LABEL = { US: 'State', CA: 'Province or territory', AU: 'State or territory', GB: 'Country or region', ET: 'Region', ER: 'Region', DE: 'State', MX: 'State', IN: 'State', BR: 'State', NG: 'State' };
  const placeCache = {};
  const loadJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const loadGroup = l => placeCache[l] || (placeCache[l] = loadJSON('data/places/' + encodeURIComponent(l) + '.json').catch(e => { delete placeCache[l]; throw e; }));
  const loadPlaces = cc => loadGroup(cc[0]).then(g => { if (!g[cc]) throw new Error('No places for ' + cc); return g[cc]; });
  const loadCountries = () => placeCache._list || (placeCache._list = loadJSON('data/places/countries.json').catch(e => { delete placeCache._list; throw e; }));
  function picker(p) {
    const c = $(p + 'Country'), st = $(p + 'State'), city = $(p + 'City'), row = $(p + 'StateRow'), label = $(p + 'StateLabel');
    let places = null, filled = false;
    const reset = (sel, text) => { sel.textContent = ''; const o = el('option', '', text); o.value = ''; sel.append(o); sel.disabled = true; };
    const fillCity = () => {
      const r = places && places.regions.find(([n]) => n === st.value);
      reset(city, r ? 'Choose your city or town' : 'Choose your ' + label.textContent.toLowerCase() + ' first');
      if (r) { r[1].forEach(n => { const o = el('option', '', n); o.value = n; city.append(o); }); city.disabled = false; }
    };
    async function fill() {
      if (filled) return; filled = true;
      try {
        const list = await loadCountries(), byCode = new Map(list), common = (D.commonCountries || []).filter(cc => byCode.has(cc));
        const group = (lbl, codes) => { const g = document.createElement('optgroup'); g.label = lbl; codes.forEach(cc => { const o = el('option', '', byCode.get(cc)); o.value = cc; g.append(o); }); c.append(g); };
        group('Where most of our family lives', common); group('All countries', list.map(([cc]) => cc));
      } catch (e) { filled = false; throw new Error('Could not load the list of countries. Check your internet connection and try again.'); }
    }
    c.addEventListener('change', async () => {
      const cc = c.value; places = null; label.textContent = LABEL[cc] || 'State, province or region';
      reset(st, cc ? 'Loading…' : 'Choose your country first'); fillCity();
      if (!cc) return;
      try { places = await loadPlaces(cc); } catch (e) { st.options[0].textContent = 'Could not load. Choose the country again.'; return; }
      if (c.value !== cc) return;
      reset(st, 'Choose your ' + label.textContent.toLowerCase());
      places.regions.forEach(([n]) => { const o = el('option', '', n); o.value = n; st.append(o); }); st.disabled = false;
      row.hidden = places.regions.length === 1 && places.regions[0][0] === 'Other areas';
      if (row.hidden) { st.value = places.regions[0][0]; }
      fillCity();
    });
    st.addEventListener('change', fillCity);
    return {
      fill,
      // Returns the chosen place, or throws a message saying what is missing.
      value() {
        if (!c.value) throw new Error('Please choose your country from the list.');
        if (!places) throw new Error('The list of places is still loading. Please wait a moment.');
        const r = places.regions.find(([n]) => n === st.value);
        if (!r) throw new Error('Please choose your ' + label.textContent.toLowerCase() + ' from the list.');
        if (!city.value || !r[1].includes(city.value)) throw new Error('Please choose your city or town from the list.');
        return { country: c.options[c.selectedIndex].text, country_code: c.value, state: st.value === 'Other areas' ? '' : st.value, city: city.value };
      },
      focus() { (!c.value ? c : !st.value ? st : city).focus(); }
    };
  }
  const famPlace = picker('f'), aboutPlace = picker('ab');

  // ---------------------------------------------------------------- screens
  const STEPS = ['stepRole', 'stepPreview', 'stepAccount', 'stepEmail', 'stepFamily', 'stepAbout', 'stepSignin', 'stepCode', 'stepReset', 'stepNoFamily'];
  let mode = '', me = null;
  function screen(name) {
    $('fhLoading').hidden = true;
    $('door').hidden = name !== 'door'; $('flow').hidden = name !== 'flow'; $('hub').hidden = name !== 'hub';
    document.body.classList.toggle('fh-in', name === 'hub');
  }
  function step(id, title, n, total) {
    screen('flow');
    STEPS.forEach(s => { $(s).hidden = s !== id; });
    $('flowH').textContent = title;
    $('flowSteps').textContent = n ? 'Step ' + n + ' of ' + total : '';
    $('flowFill').parentNode.hidden = !n; $('flowFill').style.width = n ? Math.round(n / total * 100) + '%' : '0';
    $('flowH').focus({ preventScroll: false });
  }
  function door() {
    mode = ''; screen('door');
    try { $('oldMember').hidden = !localStorage.getItem('hh-family-member'); } catch (e) { /* ignore */ }
  }
  document.addEventListener('click', e => {
    const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); start(go.dataset.go); return; }
    if (e.target.closest('[data-back]')) { e.preventDefault(); session ? boot() : door(); }
  });
  function start(m) {
    mode = m;
    if (m === 'signin') return step('stepSignin', 'Sign in', 0);
    if (m === 'start') {
      $('rAccept').checked = false;
      return step('stepRole', 'Become the Head of your Family', 1, 3);
    }
    if (m === 'invite') {
      $('invCodeRow').hidden = !!inviteCode; $('invInfo').hidden = true; $('invNext').hidden = true; $('invErr').textContent = '';
      $('invCode').value = inviteCode;
      step('stepPreview', 'Join your family', 1, 3);
      if (inviteCode) checkInvite();
    }
  }
  function account(title) {
    $('accErr').textContent = '';
    $('accHave').textContent = '';
    $('accHave').append('Already have an account? ');
    const a = el('a', '', 'Sign in instead'); a.href = '#'; a.addEventListener('click', e => { e.preventDefault(); step('stepSignin', 'Sign in', 0); }); $('accHave').append(a, '.');
    step('stepAccount', title, 2, 3); $('acName').focus();
  }

  // Start my family: 1 responsibilities, 2 account, 3 family.
  $('roleNext').addEventListener('click', () => {
    if (!$('rAccept').checked) { $('roleErr').textContent = 'Please tick the box to accept the responsibilities.'; $('rAccept').focus(); return; }
    $('roleErr').textContent = '';
    store.set(IKEY, { mode: 'start', accepted: true });
    if (session) familyStep(); else account('Your account');
  });
  function familyStep() {
    $('famErr').textContent = ''; $('dupWarn').hidden = true; $('dupOk').checked = false;
    step('stepFamily', 'Your family', 3, 3);
    famPlace.fill().catch(e => { $('famErr').textContent = msgOf(e); });
  }
  $('fName').addEventListener('input', () => { $('fNameShow').textContent = cleanName($('fName').value) || 'Ayele'; $('dupWarn').hidden = true; });
  const cleanName = n => String(n || '').trim().replace(/^the\s+/i, '').replace(/\s+family$/i, '').trim();
  $('stepFamily').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('famErr'), name = cleanName($('fName').value);
    if (name.length < 2) { err.textContent = 'Please enter your family name.'; $('fName').focus(); return; }
    let where;
    try { where = famPlace.value(); } catch (x) { err.textContent = msgOf(x); famPlace.focus(); return; }
    err.textContent = 'Registering your family…';
    try {
      if ($('dupWarn').hidden && await rpc('fh_family_name_taken', { p_family: name, p_city: where.city, p_country_code: where.country_code })) {
        $('dupWarn').hidden = false; err.textContent = ''; $('dupOk').focus(); return;
      }
      if (!$('dupWarn').hidden && !$('dupOk').checked) { err.textContent = 'Tick the box if this is a different family, or ask the other family\'s head for an invite.'; return; }
      const headName = (session.user && session.user.meta && session.user.meta.full_name) || $('acName').value.trim() || (session.user && session.user.email);
      await rpc('fh_register_family', { p_family: name, p_head_name: headName, p_country: where.country, p_country_code: where.country_code, p_state: where.state, p_city: where.city, p_parish: $('fParish').value.trim(), p_accept: true });
      store.del(IKEY); err.textContent = '';
      await boot();
    } catch (x) { err.textContent = msgOf(x); }
  });

  // Join with an invite: 1 preview, 2 account, 3 about you.
  async function checkInvite() {
    const code = ($('invCode').value || inviteCode).trim().toUpperCase(), err = $('invErr');
    if (!/^[A-Z]{1,8}-[A-Z2-9]{6}$/.test(code)) { err.textContent = 'Please enter the invite code exactly as you received it, for example AYELE-7K3P9Q.'; $('invCodeRow').hidden = false; $('invCode').focus(); return; }
    err.textContent = 'Checking your invite…';
    try {
      const p = await raw('/rest/v1/rpc/fh_invite_preview', { method: 'POST', body: JSON.stringify({ p_code: code }) });
      if (!p) { err.textContent = 'This invite link has expired or is not valid. Ask the head of your family for a new link.'; $('invCodeRow').hidden = false; inviteCode = ''; return; }
      inviteCode = code; err.textContent = '';
      const box = $('invInfo'); box.textContent = '';
      box.append(el('p', 'fh-invite-big', p.head + ' invited you to join the ' + famName(p.family)), el('p', 'fh-meta', place(p)));
      box.hidden = false; $('invNext').hidden = false; $('invCodeRow').hidden = true; $('invNext').focus();
    } catch (x) { err.textContent = 'Could not check the invite: ' + msgOf(x); }
  }
  $('invCheck').addEventListener('click', checkInvite);
  $('invCode').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); checkInvite(); } });
  $('invNext').addEventListener('click', () => {
    store.set(IKEY, { mode: 'invite', code: inviteCode });
    if (session) aboutStep(); else account('Create your account');
  });
  function aboutStep() {
    $('abErr').textContent = '';
    $('abName').value = $('abName').value || (session.user && session.user.meta && session.user.meta.full_name) || $('acName').value.trim();
    step('stepAbout', 'About you', 3, 3);
    aboutPlace.fill().catch(e => { $('abErr').textContent = msgOf(e); });
  }
  $('stepAbout').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('abErr'), name = $('abName').value.trim(), rel = $('abRel').value;
    if (name.length < 2) { err.textContent = 'Please enter your full name.'; $('abName').focus(); return; }
    if (!rel) { err.textContent = 'Please choose how you are related to the family.'; $('abRel').focus(); return; }
    let where;
    try { where = aboutPlace.value(); } catch (x) { err.textContent = msgOf(x); aboutPlace.focus(); return; }
    err.textContent = 'Joining…';
    try {
      await rpc('fh_join_family', { p_code: inviteCode, p_name: name, p_relationship: rel, p_country: where.country, p_country_code: where.country_code, p_state: where.state, p_city: where.city });
      store.del(IKEY); inviteCode = ''; err.textContent = '';
      await boot();
    } catch (x) { err.textContent = msgOf(x); }
  });

  // Account (both flows). If the project asks people to confirm their email, the
  // confirmation link brings them back here with their choice saved in their account.
  $('stepAccount').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('accErr'), name = $('acName').value.trim(), email = $('acEmail').value.trim(), pw = $('acPass').value;
    if (name.length < 2) { err.textContent = 'Please enter your full name.'; $('acName').focus(); return; }
    if (!email || !$('acEmail').checkValidity()) { err.textContent = 'Please enter a valid email address.'; $('acEmail').focus(); return; }
    if (pw.length < 8) { err.textContent = 'Please choose a password of at least 8 characters.'; $('acPass').focus(); return; }
    err.textContent = 'Creating your account…';
    const meta = mode === 'invite' ? { full_name: name, fh_intent: 'invite', fh_invite: inviteCode } : { full_name: name, fh_intent: 'start', fh_accepted: true };
    const redirect = back(mode === 'invite' ? '?invite=' + encodeURIComponent(inviteCode) : '?start=1');
    try {
      const r = await raw('/auth/v1/signup?redirect_to=' + encodeURIComponent(redirect), { method: 'POST', body: JSON.stringify({ email, password: pw, data: meta }) });
      $('acPass').value = '';
      if (r && r.access_token) { saveSession(r); err.textContent = ''; return mode === 'invite' ? aboutStep() : familyStep(); }
      const user = r && (r.user || r);
      if (user && Array.isArray(user.identities) && !user.identities.length) { err.textContent = 'An account with this email already exists. Please sign in instead, or use "Forgot password?".'; return; }
      err.textContent = ''; $('sentTo').textContent = email;
      step('stepEmail', 'Check your email', 2, 3);
    } catch (x) {
      err.textContent = /already registered|already exists/i.test(msgOf(x)) ? 'An account with this email already exists. Please sign in instead, or use "Forgot password?".'
        : /rate limit/i.test(msgOf(x)) ? 'Too many sign-up emails were sent in the last hour. Please try again a little later.' : msgOf(x);
    }
  });

  // Sign in, forgotten password, new password.
  $('stepSignin').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('siErr'), email = $('siEmail').value.trim();
    if (!email || !$('siPass').value) { err.textContent = 'Please enter your email and password.'; return; }
    err.textContent = 'Signing in…';
    try {
      const s = await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: JSON.stringify({ email, password: $('siPass').value }) });
      $('siPass').value = ''; saveSession(s); err.textContent = '';
      await boot();
    } catch (x) {
      if (/not confirmed/i.test(msgOf(x))) {
        err.textContent = 'Please confirm your email first: open the email we sent you and tap the link. ';
        const b = el('button', 'btn fh-quiet', 'Send it again'); b.type = 'button';
        b.addEventListener('click', async () => {
          try { await raw('/auth/v1/resend', { method: 'POST', body: JSON.stringify({ type: 'signup', email }) }); err.textContent = 'A new confirmation email is on its way to ' + email + '.'; }
          catch (y) { err.textContent = 'Could not send it: ' + msgOf(y); }
        });
        err.append(b);
      } else err.textContent = /invalid login/i.test(msgOf(x)) ? 'That email and password do not match. Try again, or use "Forgot password?".' : msgOf(x);
    }
  });
  $('forgotBtn').addEventListener('click', async () => {
    const err = $('siErr'), email = $('siEmail').value.trim();
    if (!email || !$('siEmail').checkValidity()) { err.textContent = 'Type your email above, then press "Forgot password?" again.'; $('siEmail').focus(); return; }
    err.textContent = 'Sending a reset link…';
    try {
      await raw('/auth/v1/recover?redirect_to=' + encodeURIComponent(back()), { method: 'POST', body: JSON.stringify({ email }) });
      err.textContent = 'If ' + email + ' has an account, a password reset email is on its way. Tap the link in it to choose a new password.';
    } catch (x) { err.textContent = 'Could not send the reset email: ' + msgOf(x); }
  });
  // Sign in with a code sent by email: easier than a password for many relatives. The same
  // email also has a sign-in link, which works through the "#" part like the other links.
  let codeEmail = '';
  const sendCode = email => raw('/auth/v1/otp?redirect_to=' + encodeURIComponent(back()), { method: 'POST', body: JSON.stringify({ email, create_user: false }) });
  const codeTrouble = x => /signups? not allowed|user not found|otp_disabled/i.test(msgOf(x) + ' ' + (x.code || '')) ? 'No account uses this email. Check the spelling, or ask the head of your family for an invite.'
    : (x.status === 429 || /rate limit|security purposes|seconds/i.test(msgOf(x))) ? 'Please wait a minute, then ask for a new code.' : msgOf(x);
  $('codeBtn').addEventListener('click', async () => {
    const err = $('siErr'), email = $('siEmail').value.trim();
    if (!email || !$('siEmail').checkValidity()) { err.textContent = 'Please type your email address first.'; $('siEmail').focus(); return; }
    err.textContent = 'Sending your code…';
    try {
      await sendCode(email);
      codeEmail = email; err.textContent = ''; $('codeErr').textContent = ''; $('codeIn').value = ''; $('codeTo').textContent = email;
      step('stepCode', 'Enter your code', 0); $('codeIn').focus();
    } catch (x) { err.textContent = codeTrouble(x); }
  });
  $('codeResend').addEventListener('click', async () => {
    $('codeErr').textContent = 'Sending your code…';
    try { await sendCode(codeEmail); $('codeErr').textContent = 'A new code is on its way.'; $('codeIn').value = ''; $('codeIn').focus(); }
    catch (x) { $('codeErr').textContent = codeTrouble(x); }
  });
  $('codeBack').addEventListener('click', () => { $('siEmail').value = codeEmail; step('stepSignin', 'Sign in', 0); });
  $('stepCode').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('codeErr'), code = $('codeIn').value.replace(/\D/g, '');
    if (code.length < 6) { err.textContent = 'Type the code from the email.'; $('codeIn').focus(); return; }
    err.textContent = 'Checking your code…';
    try {
      const s = await raw('/auth/v1/verify', { method: 'POST', body: JSON.stringify({ type: 'email', email: codeEmail, token: code }) });
      saveSession(s); err.textContent = ''; $('codeIn').value = '';
      await boot();
    } catch (x) { err.textContent = /expired|invalid|not found|otp/i.test(msgOf(x) + ' ' + (x.code || '')) ? 'That code did not work. Use the newest email, or ask for a new code.' : msgOf(x); }
  });
  $('stepReset').addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('rErr'), pw = $('rPass').value;
    if (pw.length < 8) { err.textContent = 'Please use at least 8 characters.'; $('rPass').focus(); return; }
    if (pw !== $('rPass2').value) { err.textContent = 'The two passwords do not match.'; $('rPass2').focus(); return; }
    err.textContent = 'Saving…';
    try {
      await api('/auth/v1/user', { method: 'PUT', body: JSON.stringify({ password: pw }) });
      $('rPass').value = $('rPass2').value = ''; err.textContent = '';
      await boot('Your new password is saved.');
    } catch (x) { err.textContent = 'Could not save the new password: ' + msgOf(x) + '. Use "Forgot password?" to get a new link.'; }
  });
  $('signOut').addEventListener('click', async () => {
    try { await api('/auth/v1/logout', { method: 'POST' }); } catch (e) { /* signed out here either way */ }
    dropSession(); me = null; door();
  });

  // ---------------------------------------------------------------- after sign-in
  async function boot(note) {
    if (!connected) { screen('door'); $('doorH').textContent = 'The Family Hub is being set up'; return; }
    if (!session || !(await token())) { dropSession(); return door(); }
    try { me = await rpc('fh_me'); }
    catch (e) { if (e.status === 401) { dropSession(); return door(); } screen('door'); $('oldMember').hidden = false; $('oldMember').textContent = 'Could not load your family: ' + msgOf(e) + ' Please reload the page.'; return; }
    if (me.family_id) { store.del(IKEY); return hub(note); }
    // Not in a family yet: carry on with what they started (also after confirming their
    // email on another device, from the choice saved in their account).
    const meta = (session.user && session.user.meta) || {}, intent = store.get(IKEY, null) || (meta.fh_intent ? { mode: meta.fh_intent, code: meta.fh_invite, accepted: meta.fh_accepted } : null);
    if (inviteCode || (intent && intent.mode === 'invite' && intent.code)) {
      inviteCode = inviteCode || intent.code; mode = 'invite';
      $('invCode').value = inviteCode; $('invCodeRow').hidden = true; $('invInfo').hidden = true; $('invNext').hidden = true;
      step('stepPreview', 'Join your family', 1, 3);
      return checkInvite();
    }
    if (intent && intent.mode === 'start') { mode = 'start'; return intent.accepted ? familyStep() : start('start'); }
    if (me.is_admin) return hub(note);
    mode = ''; step('stepNoFamily', 'Welcome' + (meta.full_name ? ', ' + meta.full_name.split(' ')[0] : ''), 0);
  }

  let fam = null, people = [];
  // ---------------------------------------------------------------- one section at a time
  // The signed-in hub shows one view at a time. Each view is a set of sections; the address
  // ends in #home, #family, #learn, #live, #community or #admin, so the back button works and
  // links to a section inside a view (for example #howto) open that view first.
  const VIEWS = { home: ['pendingBox', 'liveBanner', 'home'], family: ['myfamily', 'dashboard'], learn: ['teaching'], live: ['live'], community: ['intro', 'board'], admin: ['adminArea'] };
  const VIEW_OF = { howto: 'admin' };
  Object.keys(VIEWS).forEach(v => { VIEW_OF[v] = v; VIEWS[v].forEach(id => { VIEW_OF[id] = v; }); });
  let view = '';
  const allowed = v => v === 'home' || v === 'family' || (v === 'admin' ? !!(me && me.is_admin) : !!(me && (me.status === 'approved' || me.is_admin)));
  function showView(v, target, quiet) {
    if (!VIEWS[v] || !allowed(v)) v = 'home';
    const changed = v !== view; view = v;
    Object.entries(VIEWS).forEach(([k, ids]) => ids.forEach(id => $(id).classList.toggle('fh-off', k !== v)));
    document.querySelectorAll('#tabs [data-view]').forEach(a => { if (a.dataset.view === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const t = target && document.getElementById(target);
    if (t && !VIEWS[v].includes(target) && target !== v) { t.scrollIntoView({ block: 'start' }); requestAnimationFrame(() => t.scrollIntoView({ block: 'start' })); return; }
    if (!quiet) { window.scrollTo(0, 0); requestAnimationFrame(() => window.scrollTo(0, 0)); }
    if (changed && !quiet) {
      const h = v === 'home' ? $('homeH') : $(VIEWS[v].find(id => !$(id).hidden) || VIEWS[v][0]).querySelector('h2');
      if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    }
  }
  function route(quiet) {
    if ($('hub').hidden) return;
    const id = decodeURIComponent(location.hash.slice(1)), t = id && document.getElementById(id);
    // Any element inside a view (for example #inviteCard) opens the view that contains it.
    const owner = VIEW_OF[id] || (t && Object.keys(VIEWS).find(v => VIEWS[v].some(sid => $(sid).contains(t))));
    showView(owner || 'home', id, quiet);
  }
  // Moves to a view from code (for example "Edit" on a session opens the admin form).
  function go(v, target) { if (location.hash !== '#' + (target || v)) history.pushState(null, '', '#' + (target || v)); showView(v, target); }
  window.addEventListener('popstate', () => route());
  window.addEventListener('hashchange', () => { if (!/access_token=|error_description=/.test(location.hash)) route(); });
  // Links inside the hub change the section without the browser's own jump down the page.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || $('hub').hidden || e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const id = decodeURIComponent(a.getAttribute('href').slice(1)), t = id && document.getElementById(id);
    const v = VIEW_OF[id] || (t && Object.keys(VIEWS).find(k => VIEWS[k].some(sid => $(sid).contains(t))));
    if (!v) return;
    e.preventDefault(); go(v, id);
  });
  // The tab bar sits just below the site header, whose height changes with the screen width.
  const headerHeight = () => { const h = document.querySelector('.hh-header'); if (h) document.documentElement.style.setProperty('--fh-head', h.offsetHeight + 'px'); };
  headerHeight(); window.addEventListener('resize', headerHeight);

  function todo(text, href) { const li = el('li'), a = el('a', '', text); a.href = href; li.append(a); $('todo').append(li); }
  function renderHome() {
    if (!me) return;
    const approved = me.status === 'approved' || me.is_admin, leads = me.role === 'head' || me.role === 'co-head';
    $('todo').textContent = '';
    const waiting = families.filter(f => f.status === 'pending').length;
    if (me.is_admin && waiting) todo(plural(waiting, '{n} new family is waiting for your approval', '{n} new families are waiting for your approval'), '#admin');
    if (leads && me.status === 'approved' && people.length && !people.some(p => p.user_id && p.user_id !== me.user_id)) todo(t('Invite your relatives to the {family} family', { family: me.family }), '#inviteCard');
    if (leads && fam && !fam.intro) todo('Write a short introduction for your family', '#introForm');
    if (!me.family_id) todo('Start your family, or join with an invite', '#family');
    $('adminBadge').textContent = waiting; $('adminBadge').hidden = !waiting;
    $('adminBadge').setAttribute('aria-label', waiting + ' waiting');
    // My family
    if (me.family_id) {
      $('tfTitle').textContent = t('The {family} family', { family: me.family });
      const adults = people.filter(p => !p.is_child).length, kids = people.length - adults;
      $('tfMeta').textContent = people.length ? plural(adults, '{n} adult', '{n} adults') + (kids ? ', ' + plural(kids, '{n} child', '{n} children') : '') + (fam ? ' · ' + place(fam) : '') : '';
    } else { $('tfTitle').textContent = 'You are not in a family yet'; $('tfMeta').textContent = 'Start your family, or join with an invite.'; }
    if (!approved) return;
    // Church teaching: where to continue
    const next = D.parts.find(p => !done.has(p.part));
    $('tlTitle').textContent = !done.size ? t('Start Part 1: {title}', { title: D.parts[0].title }) : next ? t('Continue with Part {n}: {title}', { n: next.part, title: next.title }) : 'All ten parts complete';
    $('tlFill').style.width = Math.round(done.size / (D.parts.length || 1) * 100) + '%';
    $('tlMeta').textContent = t('{done} of {total} parts complete', { done: done.size, total: D.parts.length });
    $('tileLearn').onclick = () => { if (next) { current = D.parts.indexOf(next); renderParts(); } };
    // Community
    const posts = (D.announcements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    $('tcMeta').textContent = (dirCount ? plural(dirCount, '{n} family in the hub', '{n} families in the hub') : 'Families of the hub') + (posts[0] ? ' · ' + t('Latest: {title}', { title: posts[0].title }) : '');
    // Live lessons (the banner above shows the next one in detail)
    const now = Date.now(), up = sessions.filter(x => !x.cancelled && endOf(x) > now);
    $('tvMeta').textContent = up.length ? plural(up.length, '{n} session coming up', '{n} sessions coming up') : 'No sessions scheduled right now';
  }
  let dirCount = 0;
  $('manageBtn').addEventListener('click', () => {
    const on = $('manageBtn').getAttribute('aria-pressed') !== 'true';
    $('manageBtn').setAttribute('aria-pressed', String(on)); $('manageBtn').textContent = on ? 'Done' : 'Manage members';
    $('people').classList.toggle('fh-managing', on);
  });

  let welcomeNote = '';
  function welcome() {
    if (!me) return;
    $('fhWelcome').textContent = (welcomeNote ? welcomeNote + ' ' : '') + (me.family_id ? t('Selam, {name}! · The {family} family', { name: String(me.name || '').split(' ')[0], family: me.family }) : t('Selam. You are signed in as an admin.'));
  }
  // Re-draw the sentences with names and numbers when the language changes.
  document.addEventListener('click', e => { if (e.target.closest('[data-language-toggle]')) setTimeout(() => { welcome(); renderHome(); }, 0); });

  async function hub(note) {
    screen('hub');
    const approved = me.status === 'approved' || me.is_admin, leads = me.role === 'head' || me.role === 'co-head';
    $('fhWelcome').hidden = false;
    welcomeNote = note || '';
    welcome();
    document.querySelectorAll('#hub [data-approved]').forEach(n => { n.hidden = !approved; });
    document.querySelectorAll('#tabs [data-lead]').forEach(n => { n.hidden = !leads; });
    document.querySelectorAll('#hub [data-admin]').forEach(n => { n.hidden = !me.is_admin; });
    $('dashboard').hidden = !leads;
    $('pendingBox').hidden = !me.family_id || me.status === 'approved';
    $('pendingText').textContent = {
      pending: 'Thank you for registering the ' + famName(me.family) + '. Habesha Hub reviews every new family, usually within a few days. Sign in again later to check. Meanwhile you can write your family introduction under Family.',
      declined: 'Habesha Hub could not approve the ' + famName(me.family) + '. Please contact ' + D.contactEmail + ' if you think this is a mistake.',
      paused: 'The ' + famName(me.family) + ' is paused by Habesha Hub. Please contact ' + D.contactEmail + '.'
    }[me.status] || '';
    route(true);
    await renderFamily();
    if (leads) renderDashboard();
    if (approved) { renderIntros(); renderBoard(); renderParts(); loadUploads(); loadSessions(); }
    if (me.is_admin) loadFamilies();
    renderHome();
    view = ''; route(true);
  }

  async function renderFamily() {
    const list = $('people'); list.textContent = ''; $('myfMsg').textContent = '';
    if (!me.family_id) {
      $('myfMeta').textContent = 'You are not in a family yet.'; $('myfIntro').textContent = '';
      const li = el('li', 'fh-person'); li.append(el('span', '', 'Start your own family, or ask a relative for an invite link. '));
      const b1 = el('button', 'btn primary', 'Start my family'); b1.type = 'button'; b1.dataset.go = 'start';
      const b2 = el('button', 'btn fh-quiet', 'I have an invite'); b2.type = 'button'; b2.dataset.go = 'invite';
      li.append(b1, ' ', b2); list.append(li); $('leaveBtn').hidden = true; return;
    }
    try {
      [fam] = await api('/rest/v1/families?select=id,name,head_id,co_head_id,city,state,country,parish,intro,status&id=eq.' + me.family_id);
      people = await api('/rest/v1/family_people?select=id,user_id,name,relationship,is_child,city,state,country,joined_at&family_id=eq.' + me.family_id + '&order=is_child.asc,joined_at.asc');
    } catch (e) { $('myfMsg').textContent = 'Could not load your family: ' + msgOf(e); return; }
    $('myfH').textContent = 'The ' + famName(fam.name);
    $('myfMeta').textContent = place(fam) + (fam.parish ? ' · ' + fam.parish : '') + ' · ' + people.length + (people.length === 1 ? ' person' : ' people');
    $('myfIntro').textContent = fam.intro || '';
    const leads = me.role === 'head' || me.role === 'co-head';
    for (const p of people) {
      const li = el('li', 'fh-person');
      const isCo = !!p.user_id && p.user_id === fam.co_head_id;
      const role = p.is_child ? 'Child' : p.user_id === fam.head_id ? 'Head of family' : isCo ? 'Co-head' : REL[p.relationship] || 'Family member';
      li.append(el('strong', '', p.name + (p.user_id === me.user_id ? ' (you)' : '')), el('span', 'fh-tag', role));
      if (!p.is_child) li.append(el('span', 'fh-meta', place(p)));
      const removable = leads && p.user_id !== fam.head_id && (p.is_child || p.user_id !== me.user_id) && !(isCo && me.role !== 'head');
      if (removable) {
        const b = el('button', 'btn fh-quiet fh-del', 'Remove'); b.type = 'button'; b.setAttribute('aria-label', 'Remove ' + p.name + ' from the family');
        b.addEventListener('click', async () => {
          if (!confirm('Remove ' + p.name + ' from the ' + famName(fam.name) + '?' + (p.is_child ? '' : ' They can join again only with a new invite.'))) return;
          try { await rpc('fh_remove_person', { p_person_id: p.id }); $('myfMsg').textContent = 'Removed ' + p.name + '.'; await renderFamily(); renderDashboard(); }
          catch (e) { $('myfMsg').textContent = msgOf(e); }
        });
        li.append(b);
      }
      list.append(li);
    }
    $('leaveBtn').hidden = me.role === 'head';
    const canManage = !!list.querySelector('.fh-del');
    $('manageBtn').hidden = !canManage;
    if (!canManage) { $('manageBtn').setAttribute('aria-pressed', 'false'); $('manageBtn').textContent = 'Manage members'; list.classList.remove('fh-managing'); }
    else list.classList.toggle('fh-managing', $('manageBtn').getAttribute('aria-pressed') === 'true');
    renderHome();
  }
  $('leaveBtn').addEventListener('click', async () => {
    if (!confirm('Leave the ' + famName(me.family) + '? You will need a new invite to join again.')) return;
    try { await rpc('fh_leave_family'); await boot(); } catch (e) { $('myfMsg').textContent = msgOf(e); }
  });

  // ---------------------------------------------------------------- family dashboard
  let invite = null;
  async function renderDashboard() {
    $('dashCo').textContent = me.role === 'head' ? ' and your co-head' : ' and the head of family';
    $('iText').value = fam ? fam.intro : me.intro || ''; $('iParish').value = fam ? fam.parish : me.parish || '';
    $('headTools').hidden = me.role !== 'head';
    if (me.role === 'head') {
      const adults = people.filter(p => !p.is_child && p.user_id !== me.user_id);
      const fillSel = (sel, first, cur) => { sel.textContent = ''; const o = el('option', '', first); o.value = ''; sel.append(o);
        adults.forEach(p => { const x = el('option', '', p.name); x.value = p.id; if (p.user_id === cur) x.selected = true; sel.append(x); }); };
      fillSel($('coSel'), 'No co-head', fam && fam.co_head_id); fillSel($('hoSel'), 'Choose an adult member');
      $('hoSave').disabled = !adults.length;
    }
    const ok = me.status === 'approved';
    $('inviteLocked').hidden = ok; $('inviteBox').hidden = !ok || !invite;
    if (ok && !invite) await loadInvite(false);
  }
  async function loadInvite(renew) {
    $('invMsg').textContent = renew ? 'Making a new link…' : '';
    try {
      invite = await rpc('fh_get_invite', { p_renew: !!renew });
      const link = back('?invite=' + invite.code), text = 'Selam! Join the ' + famName(me.family) + ' on the Habesha Hub Family Hub: ' + link;
      $('invLink').textContent = link; $('invCodeShow').textContent = invite.code;
      $('invUntil').textContent = new Date(invite.expires_at).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
      $('shWa').href = 'https://wa.me/?text=' + encodeURIComponent(text);
      $('shTg').href = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('Selam! Join the ' + famName(me.family) + ' on the Habesha Hub Family Hub.');
      $('shSms').href = 'sms:?&body=' + encodeURIComponent(text);
      $('inviteBox').hidden = false;
      $('invMsg').textContent = renew ? 'Done. Share the new link; the old one no longer works.' : '';
    } catch (e) { $('invMsg').textContent = 'Could not load your invite link: ' + msgOf(e); }
  }
  $('invRenew').addEventListener('click', () => { if (confirm('Make a new invite link? The old link will stop working.')) loadInvite(true); });
  $('shCopy').addEventListener('click', async () => {
    const t = $('invLink').textContent;
    try { await navigator.clipboard.writeText(t); $('invMsg').textContent = 'Link copied. Paste it into a message to your relatives.'; }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('invLink')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); $('invMsg').textContent = 'Press Ctrl+C (or Copy) to copy the selected link.'; }
  });
  $('childForm').addEventListener('submit', async e => {
    e.preventDefault();
    const n = $('childName').value.trim().split(/\s+/)[0] || '';
    if (!n) { $('childMsg').textContent = 'Please type the child\'s first name.'; $('childName').focus(); return; }
    try { await rpc('fh_add_child', { p_name: n }); $('childName').value = ''; await renderFamily(); $('childMsg').textContent = 'Added ' + n + '.'; }
    catch (x) { $('childMsg').textContent = msgOf(x); }
  });
  $('introForm').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await rpc('fh_update_family', { p_intro: $('iText').value, p_parish: $('iParish').value });
      $('introMsg').textContent = 'Saved.'; await renderFamily(); if (me.status === 'approved') renderIntros();
    } catch (x) { $('introMsg').textContent = msgOf(x); }
  });
  $('coSave').addEventListener('click', async () => {
    const v = $('coSel').value;
    try { await rpc('fh_set_co_head', { p_person_id: v ? Number(v) : null }); $('setMsg').textContent = v ? 'Co-head saved.' : 'Co-head removed.'; await renderFamily(); }
    catch (x) { $('setMsg').textContent = msgOf(x); }
  });
  $('hoSave').addEventListener('click', async () => {
    const v = $('hoSel').value, who = $('hoSel').selectedOptions[0];
    if (!v) { $('setMsg').textContent = 'Choose who will be the new head of family.'; return; }
    if (!confirm('Hand the Head of Family role to ' + who.textContent + '? You will stay in the family as a member.')) return;
    try { await rpc('fh_transfer_head', { p_person_id: Number(v) }); await boot('You handed the Head of Family role to ' + who.textContent + '.'); }
    catch (x) { $('setMsg').textContent = msgOf(x); }
  });

  // ---------------------------------------------------------------- our families, board
  async function renderIntros() {
    const box = $('introList'); box.textContent = '';
    let rows = [];
    try { rows = await rpc('fh_family_directory'); } catch (e) { /* show the published ones */ }
    dirCount = rows.length; renderHome();
    const cards = rows.filter(f => f.intro).map(f => ({ family: famName(f.name), city: f.city, state: f.state, country: f.country, parish: f.parish, text: f.intro }))
      .concat(D.introductions || []);
    if (!cards.length) { box.append(el('p', 'fh-empty', 'No introductions yet. Heads of family write theirs under Family, in the Family dashboard.')); return; }
    for (const x of cards) {
      const c = el('article', 'fh-card fh-family');
      c.append(el('h3', '', x.family), el('p', 'fh-meta', place(x) + (x.parish ? ' · ' + x.parish : '')), ...paras(x.text));
      box.append(c);
    }
    if (rows.length) box.append(el('p', 'fh-note fh-count', rows.length + (rows.length === 1 ? ' family' : ' families') + ' in the hub.'));
  }
  function renderBoard() {
    const box = $('boardList'); box.textContent = '';
    const posts = (D.announcements || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!posts.length) { box.append(el('p', 'fh-empty', 'No posts yet.')); return; }
    for (const p of posts) {
      const c = el('article', 'fh-card fh-post');
      c.append(el('h3', '', p.title), el('p', 'fh-meta', (p.from || 'Habesha Hub') + (p.date ? ' · ' + p.date : '')), ...paras(p.text));
      box.append(c);
    }
  }
  $('postForm').addEventListener('submit', e => {
    e.preventDefault();
    const text = $('pText').value.trim();
    if (text.length < 10) { $('postError').textContent = 'Please write a little more (at least 10 characters).'; $('pText').focus(); return; }
    $('postError').textContent = '';
    const kind = $('pType').value, from = (me && me.name ? me.name + (me.family ? ' (' + famName(me.family) + ')' : '') : '') + (fam ? ', ' + place(fam) : '');
    $('postSend').href = mail('Family Hub board: ' + kind, kind + '\n\n' + text + '\n\nFrom: ' + from);
    $('postReady').hidden = false; $('postSend').focus();
  });

  // ---------------------------------------------------------------- Church teaching
  let done = new Set(store.get(PKEY, [])), current = 0, uploaded = [];
  function renderParts() {
    const box = $('parts'); box.textContent = '';
    D.parts.forEach((p, i) => {
      const b = el('button', 'fh-part' + (done.has(p.part) ? ' done' : '') + (i === current ? ' on' : ''));
      b.type = 'button'; b.setAttribute('role', 'listitem');
      b.append(el('span', 'fh-part-k', 'Part'), el('span', 'fh-part-n', String(p.part)));
      b.setAttribute('aria-label', 'Part ' + p.part + ': ' + p.title + (done.has(p.part) ? ', complete' : ''));
      if (i === current) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => { current = i; renderParts(); $('lesson').focus({ preventScroll: true }); });
      box.append(b);
    });
    const pct = D.parts.length ? Math.round(done.size / D.parts.length * 100) : 0;
    $('progressFill').style.width = pct + '%';
    $('progressText').textContent = done.size + ' of ' + D.parts.length + ' parts complete (' + pct + '%)' + (done.size === D.parts.length && done.size ? '. Congratulations, you finished all ten parts!' : '');
    renderPart(); renderHome();
  }
  const KIND = { pdf: 'PDF', audio: 'Audio', video: 'Video', image: 'Picture', document: 'Document', link: 'Link', recording: 'Recording' };
  function material(m) {
    const li = el('li', 'fh-mat');
    const a = el('a', '', m.title); a.href = m.url; a.target = '_blank'; a.rel = 'noopener';
    li.append(el('span', 'fh-kind', KIND[m.kind] || 'File'), a);
    if (m.kind === 'audio' || m.kind === 'video') { const media = el(m.kind); media.controls = true; media.preload = 'none'; media.src = m.url; media.className = 'fh-media'; li.append(media); }
    if (me && me.is_admin && m.id) {
      const del = el('button', 'btn fh-quiet fh-del', 'Remove'); del.type = 'button'; del.setAttribute('aria-label', 'Remove ' + m.title);
      del.addEventListener('click', () => removeUpload(m)); li.append(del);
    }
    return li;
  }
  function renderPart() {
    const p = D.parts[current], a = $('lesson'); a.textContent = ''; a.tabIndex = -1;
    if (!p) return;
    const am = el('p', 'fh-am', p.am); am.lang = 'am';
    a.append(el('p', 'eyebrow', 'Part ' + p.part + ' of ' + D.parts.length), el('h3', '', p.title), am, el('p', 'fh-intro', p.intro));
    for (const s of p.sections) {
      const sec = el('section', 'fh-section'), sam = el('span', 'fh-sam', s.am); sam.lang = 'am';
      const h = el('h4', '', s.title + ' '); h.append(sam); sec.append(h, el('p', '', s.text)); a.append(sec);
    }
    // Recordings of live sessions linked to this part appear with its materials.
    const recs = sessions.filter(x => x.part === p.part && x.recording_url && !x.cancelled).map(x => ({ title: 'Recording: ' + x.title, kind: 'recording', url: x.recording_url }));
    const mats = (p.uploads || []).concat(uploaded.filter(u => u.part === p.part), recs);
    a.append(el('h4', 'fh-mat-h', 'Lesson materials'));
    if (mats.length) { const ul = el('ul', 'fh-mats'); mats.forEach(m => ul.append(material(m))); a.append(ul); }
    else a.append(el('p', 'fh-empty', 'No uploaded materials for this part yet.'));
    const q = el('div', 'fh-reflect'); q.append(el('strong', '', 'Talk about it together'));
    const ol = el('ul'); p.reflect.forEach(r => ol.append(el('li', '', r))); q.append(ol); a.append(q);
    const complete = done.has(p.part);
    const mark = el('button', 'btn ' + (complete ? 'secondary' : 'primary'), complete ? 'Complete ✓ (undo)' : 'Mark part ' + p.part + ' complete');
    mark.type = 'button'; mark.setAttribute('aria-pressed', String(complete));
    mark.addEventListener('click', () => {
      complete ? done.delete(p.part) : done.add(p.part); store.set(PKEY, [...done]);
      if (!complete && current < D.parts.length - 1) current++;
      renderParts();
    });
    const nav = el('div', 'fh-lesson-nav'), prev = el('button', 'btn fh-quiet', '← Previous part'), next = el('button', 'btn fh-quiet', 'Next part →');
    prev.type = next.type = 'button'; prev.disabled = current === 0; next.disabled = current === D.parts.length - 1;
    prev.addEventListener('click', () => { current--; renderParts(); });
    next.addEventListener('click', () => { current++; renderParts(); });
    nav.append(prev, mark, next); a.append(nav);
  }
  async function loadUploads() {
    try { uploaded = await api('/rest/v1/lesson_uploads?select=id,part,title,kind,file_path,url,created_at&order=created_at.asc'); renderPart(); }
    catch (e) { uploaded = []; }
  }

  // ---------------------------------------------------------------- live lessons
  // Interactive classes (Google Meet) and live talks (YouTube Live) for all families.
  // Members of approved families see them in their own time zone; the join link appears 30
  // minutes before the start. Admins schedule, invite all families and add recordings.
  let sessions = [], blobs = [], reach = null;
  const JOIN_EARLY = 30 * 60000;
  const tzName = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { return ''; } })();
  const startOf = x => new Date(x.starts_at).getTime(), endOf = x => startOf(x) + x.duration_min * 60000;
  const whenText = t => new Date(t).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const lenText = m => m < 60 ? m + ' minutes' : m % 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : (m / 60) + (m === 60 ? ' hour' : ' hours');
  const KINDS = { class: 'Interactive class · Google Meet', broadcast: 'Live talk · YouTube Live' };
  const hubLink = () => location.origin + location.pathname + '#live';
  function untilText(t) {
    const ms = t - Date.now(), h = ms / 3600000;
    if (ms <= 0) return 'Happening now';
    if (h < 1) return 'Starts in ' + Math.max(1, Math.round(ms / 60000)) + ' minutes';
    if (h < 24) { const n = Math.round(h); return 'Starts in ' + n + (n === 1 ? ' hour' : ' hours'); }
    const d = Math.round(h / 24); return 'In ' + d + (d === 1 ? ' day' : ' days');
  }
  const stamp = t => new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  function calLinks(x) {
    const details = (x.teacher ? 'With ' + x.teacher + '. ' : '') + (x.description ? x.description + ' ' : '') + 'Join from the Family Hub: ' + hubLink();
    const g = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(x.title) + '&dates=' + stamp(startOf(x)) + '/' + stamp(endOf(x)) + '&details=' + encodeURIComponent(details);
    const esc = t => String(t).replace(/[\;,]/g, m => '\\' + m).replace(/\r?\n/g, '\\n');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Habesha Hub//Family Hub//EN', 'BEGIN:VEVENT', 'UID:fh-live-' + x.id + '@habeshahubusa.com',
      'DTSTAMP:' + stamp(Date.now()), 'DTSTART:' + stamp(startOf(x)), 'DTEND:' + stamp(endOf(x)), 'SUMMARY:' + esc(x.title), 'DESCRIPTION:' + esc(details), 'URL:' + hubLink(), 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const u = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); blobs.push(u);
    return { g, ics: u };
  }
  function partLink(x) {
    const p = x.part && D.parts.find(y => y.part === x.part); if (!p) return null;
    const line = el('p', 'fh-meta', 'Goes with '), b = el('button', 'fh-linkbtn', 'Church teaching Part ' + p.part + ': ' + p.title); b.type = 'button';
    b.addEventListener('click', () => { current = D.parts.indexOf(p); renderParts(); go('learn'); $('lesson').focus({ preventScroll: true }); });
    line.append(b); return line;
  }
  function sessionCard(x, past) {
    const now = Date.now(), open = now >= startOf(x) - JOIN_EARLY && now < endOf(x);
    const c = el('article', 'fh-card fh-session' + (x.cancelled ? ' is-cancelled' : '') + (open && !x.cancelled ? ' is-live' : ''));
    c.append(el('p', 'fh-kind-line', KINDS[x.kind] || ''), el('h3', '', x.title), el('p', 'fh-meta', whenText(startOf(x)) + ' · ' + lenText(x.duration_min) + (x.teacher ? ' · with ' + x.teacher : '')));
    if (x.cancelled) { c.append(el('p', 'fh-cancelled', 'This session is cancelled.')); return c; }
    if (!past) c.append(el('p', 'fh-until', now >= startOf(x) ? 'Happening now' : untilText(startOf(x))));
    if (x.description) c.append(...paras(x.description));
    const pl = partLink(x); if (pl) c.append(pl);
    const acts = el('div', 'fh-share');
    if (past) {
      if (x.recording_url) { const a = el('a', 'btn primary', 'Watch the recording'); a.href = x.recording_url; a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
      else acts.append(el('span', 'fh-note', 'No recording yet.'));
    } else {
      if (open) { const a = el('a', 'btn primary', x.kind === 'broadcast' ? 'Watch live' : 'Join the class'); a.href = x.join_url; a.target = '_blank'; a.rel = 'noopener'; acts.append(a); }
      else acts.append(el('span', 'fh-note fh-joinnote', 'The join button appears here 30 minutes before the start.'));
      const cal = calLinks(x);
      const g = el('a', 'btn fh-quiet', 'Add to Google Calendar'); g.href = cal.g; g.target = '_blank'; g.rel = 'noopener';
      const i = el('a', 'btn fh-quiet', 'Add to another calendar'); i.href = cal.ics; i.download = 'family-hub-live-session.ics';
      acts.append(g, i);
    }
    c.append(acts); return c;
  }
  function renderLive() {
    blobs.forEach(u => URL.revokeObjectURL(u)); blobs = [];
    $('liveTz').textContent = tzName || 'your time zone';
    const now = Date.now();
    const up = sessions.filter(x => endOf(x) > now).sort((a, b) => startOf(a) - startOf(b));
    const past = sessions.filter(x => endOf(x) <= now && !x.cancelled).sort((a, b) => startOf(b) - startOf(a)).slice(0, 20);
    const list = $('liveList'); list.textContent = '';
    if (!up.length) list.append(el('p', 'fh-empty', 'No live sessions are scheduled right now. New classes and talks will appear here.'));
    up.forEach(x => list.append(sessionCard(x, false)));
    const pl = $('livePast'); pl.textContent = '';
    if (!past.length) pl.append(el('p', 'fh-empty', 'No past sessions yet.'));
    past.forEach(x => pl.append(sessionCard(x, true)));
    const next = up.find(x => !x.cancelled && startOf(x) - now < 14 * 86400000);
    $('liveBanner').hidden = !next;
    if (next) {
      $('lbWhen').textContent = now >= startOf(next) ? 'Live now' : (now >= startOf(next) - JOIN_EARLY ? 'Starting soon · ' : 'Next live session · ') + untilText(startOf(next));
      $('lbTitle').textContent = next.title;
      $('lbMeta').textContent = whenText(startOf(next)) + ' · ' + KINDS[next.kind] + (next.teacher ? ' · with ' + next.teacher : '');
    }
    renderHome();
  }
  async function loadSessions() {
    $('liveMsg').textContent = '';
    try { sessions = await api('/rest/v1/live_sessions?select=*&order=starts_at.asc'); }
    catch (e) { sessions = []; $('liveMsg').textContent = 'Could not load live sessions: ' + msgOf(e); }
    renderLive(); renderPart();
    if (me && me.is_admin) await renderLiveAdmin();
  }
  // Keep "Starts in…" and the join button up to date while the page stays open.
  setInterval(() => { if (!$('hub').hidden && sessions.length) { renderLive(); if (me && me.is_admin) renderLiveAdmin(); } }, 60000);

  // Admin: schedule, invite all families, add recordings.
  const toLocalInput = iso => { const d = new Date(iso), z = n => String(n).padStart(2, '0'); return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); };
  function resetLiveForm() { $('liveForm').reset(); $('lId').value = ''; $('lSave').textContent = 'Schedule session'; $('lCancelEdit').hidden = true; $('lErr').textContent = ''; }
  function editSession(x) {
    resetLiveForm();
    $('lId').value = x.id; $('lTitle').value = x.title; $('lTeacher').value = x.teacher; $('lDesc').value = x.description; $('lUrl').value = x.join_url;
    document.querySelector('input[name="lKind"][value="' + x.kind + '"]').checked = true;
    $('lStart').value = toLocalInput(x.starts_at);
    if (![...$('lLen').options].some(o => o.value === String(x.duration_min))) { const o = el('option', '', lenText(x.duration_min)); o.value = x.duration_min; $('lLen').append(o); }
    $('lLen').value = String(x.duration_min); $('lPart').value = x.part ? String(x.part) : '';
    $('lSave').textContent = 'Save changes'; $('lCancelEdit').hidden = false;
    go('admin', 'liveAdmin'); $('liveForm').scrollIntoView(); $('lTitle').focus({ preventScroll: true });
  }
  const inviteText = x => 'Selam! You are invited to a live session on the Habesha Hub Family Hub:\n\n' + x.title + (x.teacher ? ', with ' + x.teacher : '') + '\n'
    + whenText(startOf(x)) + ' (' + lenText(x.duration_min) + ')\n\nSign in to see the time where you live, add it to your calendar and join:\n' + hubLink();
  async function emailAll(x) {
    const n = reach ? reach.people : null;
    if (!confirm('Email an invitation for "' + x.title + '" to ' + (n != null ? n + (n === 1 ? ' person' : ' people') + ' in every approved family' : 'every member of every approved family') + '?')) return;
    const say = t => { $('laMsg').textContent = t; };
    say('Sending invitations…');
    const send = force => api('/functions/v1/fh-invite-session', { method: 'POST', body: JSON.stringify({ session_id: x.id, force: !!force }) });
    try {
      let r;
      try { r = await send(false); }
      catch (e) {
        if (e.code !== 'recently_invited') throw e;
        if (!confirm('Everyone was emailed about this session a few minutes ago. Send it again?')) { say('Not sent again.'); return; }
        r = await send(true);
      }
      await loadSessions();
      say(r.sent ? 'Sent the invitation to ' + r.sent + (r.sent === 1 ? ' person' : ' people') + '.' + (r.failed ? ' ' + r.failed + ' could not be sent.' : '') : (r.message || 'There is no one to invite yet.'));
    } catch (e) {
      say(e.code === 'not_configured' ? 'Email invitations are not switched on yet: a Brevo API key must be added in Supabase (Edge Functions → Secrets, named BREVO_API_KEY). Use the WhatsApp message meanwhile.'
        : e.code === 'over_limit' ? msgOf(e) : 'Could not send the invitations: ' + msgOf(e));
    }
  }
  async function renderLiveAdmin() {
    if (!reach) { try { reach = await rpc('fh_admin_member_count'); } catch (e) { reach = null; } }
    $('laReach').textContent = reach ? 'Email invitations reach ' + reach.people + (reach.people === 1 ? ' person' : ' people') + ' in ' + reach.families + (reach.families === 1 ? ' approved family.' : ' approved families.') : '';
    const now = Date.now(), list = $('laList'); list.textContent = '';
    const up = sessions.filter(x => endOf(x) > now).sort((a, b) => startOf(a) - startOf(b));
    const recent = sessions.filter(x => endOf(x) <= now && now - endOf(x) < 60 * 86400000).sort((a, b) => startOf(b) - startOf(a));
    if (!up.length && !recent.length) { list.append(el('li', 'fh-empty', 'Nothing scheduled yet.')); return; }
    const say = t => { $('laMsg').textContent = t; };
    for (const x of up.concat(recent)) {
      const past = endOf(x) <= now, li = el('li', 'fh-mrow');
      li.append(el('strong', '', x.title + (x.cancelled ? ' · Cancelled' : past ? ' · Finished' : '')),
        el('span', 'fh-meta', whenText(startOf(x)) + ' · ' + KINDS[x.kind] + (x.teacher ? ' · ' + x.teacher : '')),
        el('span', 'fh-meta', x.invited_at ? 'Emailed to ' + x.invite_count + (x.invite_count === 1 ? ' person' : ' people') + ' (last on ' + new Date(x.invited_at).toLocaleDateString() + ')' : 'Not emailed yet'));
      const acts = el('div', 'fh-mact');
      const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.setAttribute('aria-label', label + ': ' + x.title); b.addEventListener('click', fn); acts.append(b); return b; };
      if (!past && !x.cancelled) {
        btn('Email all families', 'primary', () => emailAll(x));
        const wa = el('a', 'btn primary', 'Share on WhatsApp'); wa.href = 'https://wa.me/?text=' + encodeURIComponent(inviteText(x)); wa.target = '_blank'; wa.rel = 'noopener'; wa.setAttribute('aria-label', 'Share on WhatsApp: ' + x.title); acts.append(wa);
        btn('Copy invitation', 'fh-quiet', async () => {
          try { await navigator.clipboard.writeText(inviteText(x)); say('Invitation copied. Paste it into a WhatsApp or Telegram message to the heads of family.'); }
          catch (e) { say('Could not copy automatically. Here is the invitation:\n' + inviteText(x)); }
        });
        btn('Edit', 'fh-quiet', () => editSession(x));
        btn('Cancel session', 'fh-quiet', async () => {
          if (!confirm('Cancel "' + x.title + '"? Families will see it as cancelled. Let them know on WhatsApp too.')) return;
          try { await rpc('fh_admin_cancel_session', { p_id: x.id, p_cancel: true }); await loadSessions(); say('Cancelled "' + x.title + '".'); } catch (e) { say(msgOf(e)); }
        });
      }
      if (x.cancelled) {
        if (!past) btn('Restore', 'fh-quiet', async () => { try { await rpc('fh_admin_cancel_session', { p_id: x.id, p_cancel: false }); await loadSessions(); say('Restored "' + x.title + '".'); } catch (e) { say(msgOf(e)); } });
      }
      if (past && !x.cancelled) {
        const id = 'rec' + x.id, row = el('div', 'fh-inline'), lab = el('label', 'fh-sr', 'Recording link for ' + x.title), inp = el('input');
        lab.htmlFor = id; inp.id = id; inp.type = 'url'; inp.placeholder = 'Recording link (https://…)'; inp.value = x.recording_url || '';
        const save = el('button', 'btn primary', x.recording_url ? 'Update recording' : 'Add recording'); save.type = 'button';
        save.addEventListener('click', async () => {
          const v = inp.value.trim();
          if (v && !/^https:\/\/\S+$/.test(v)) { say('Paste the recording link. It must start with https://'); inp.focus(); return; }
          try { await rpc('fh_admin_set_recording', { p_id: x.id, p_url: v }); await loadSessions(); say(v ? 'Recording added to "' + x.title + '"' + (x.part ? ' and to teaching Part ' + x.part + '.' : '.') : 'Recording removed.'); }
          catch (e) { say(msgOf(e)); }
        });
        row.append(lab, inp, save); li.append(row);
      }
      if (past || x.cancelled) btn('Delete', 'fh-quiet', async () => {
        if (!confirm('Delete "' + x.title + '" for good?' + (x.recording_url ? ' Its recording link disappears too.' : ''))) return;
        try { await rpc('fh_admin_delete_session', { p_id: x.id }); await loadSessions(); say('Deleted "' + x.title + '".'); } catch (e) { say(msgOf(e)); }
      });
      li.append(acts); list.append(li);
    }
  }
  (function setupLiveAdmin() {
    D.parts.forEach(p => { const o = el('option', '', 'Part ' + p.part + ': ' + p.title); o.value = p.part; $('lPart').append(o); });
    $('lTz').textContent = tzName ? 'your time, ' + tzName.replace(/_/g, ' ') : 'your time';
    const err = t => { $('lErr').textContent = t; };
    $('liveForm').addEventListener('submit', async e => {
      e.preventDefault();
      const id = $('lId').value ? Number($('lId').value) : null, title = $('lTitle').value.trim(), kind = document.querySelector('input[name="lKind"]:checked').value;
      const url = $('lUrl').value.trim(), start = $('lStart').value ? new Date($('lStart').value) : null;
      if (title.length < 3) { err('Please give the session a title.'); $('lTitle').focus(); return; }
      if (!start || isNaN(start.getTime())) { err('Please choose the date and time.'); $('lStart').focus(); return; }
      if (!id && start.getTime() < Date.now() - 3600000) { err('That date and time has already passed.'); $('lStart').focus(); return; }
      if (!/^https:\/\/\S+$/.test(url)) { err('Paste the Google Meet or YouTube link. It must start with https://'); $('lUrl').focus(); return; }
      let host = ''; try { host = new URL(url).hostname; } catch (x) { /* checked above */ }
      const fits = kind === 'class' ? /(^|\.)(meet\.google\.com|zoom\.us)$/.test(host) : /(^|\.)(youtube\.com|youtu\.be)$/.test(host);
      if (!fits && !confirm(kind === 'class' ? 'This does not look like a Google Meet link. Use it anyway?' : 'This does not look like a YouTube link. Use it anyway?')) return;
      err('Saving…');
      try {
        await rpc('fh_admin_save_session', { p_id: id, p_title: title, p_kind: kind, p_teacher: $('lTeacher').value.trim(), p_description: $('lDesc').value.trim(),
          p_starts_at: start.toISOString(), p_duration_min: Number($('lLen').value), p_part: $('lPart').value ? Number($('lPart').value) : null, p_join_url: url });
        resetLiveForm();
        await loadSessions();
        $('laMsg').textContent = (id ? 'Saved changes to "' : 'Scheduled "') + title + '". Now invite the families: email them, or share on WhatsApp.';
      } catch (x) { err(msgOf(x)); }
    });
    $('lCancelEdit').addEventListener('click', resetLiveForm);
  })();

  // ---------------------------------------------------------------- admin
  let families = [];
  const STATUS = { pending: 'Waiting for approval', approved: 'Approved', paused: 'Paused', declined: 'Declined' };
  async function loadFamilies() {
    $('afCount').textContent = 'Loading…';
    try { families = await rpc('fh_admin_families'); } catch (e) { $('afCount').textContent = 'Could not load families: ' + msgOf(e); return; }
    const by = s => families.filter(f => f.status === s).length, countries = new Map();
    families.filter(f => f.status === 'approved').forEach(f => countries.set(f.country, (countries.get(f.country) || 0) + 1));
    $('famStats').textContent = families.length + (families.length === 1 ? ' family' : ' families') + ': ' + by('approved') + ' approved, ' + by('pending') + ' waiting, ' + by('paused') + ' paused, ' + by('declined') + ' declined. '
      + (countries.size ? 'Approved families live in ' + [...countries].sort((a, b) => b[1] - a[1]).map(([c, n]) => c + ' (' + n + ')').join(', ') + '.' : '');
    if (by('pending') && $('afFilter').value !== 'pending' && !$('afSearch').value) $('afFilter').value = 'pending';
    renderFamilies(); renderHome();
  }
  function renderFamilies() {
    const f = $('afFilter').value, q = $('afSearch').value.trim().toLowerCase(), list = $('afList'); list.textContent = '';
    const rows = families.filter(x => (f === 'all' || x.status === f) && (!q || [x.name, x.head_name, x.head_email, x.city, x.state, x.country].join(' ').toLowerCase().includes(q)));
    $('afCount').textContent = rows.length + (rows.length === 1 ? ' family' : ' families') + (f === 'all' ? '' : ': ' + STATUS[f].toLowerCase()) + '.';
    for (const x of rows) {
      const li = el('li', 'fh-mrow');
      li.append(el('strong', '', famName(x.name) + ' · ' + STATUS[x.status]),
        el('span', 'fh-meta', place(x) + (x.parish ? ' · ' + x.parish : '') + ' · ' + x.people + (Number(x.people) === 1 ? ' person' : ' people') + ' · registered ' + String(x.created_at).slice(0, 10)));
      const head = el('span', 'fh-meta', 'Head: ' + (x.head_name || '?') + ' ');
      if (x.head_email) { const a = el('a', '', x.head_email); a.href = 'mailto:' + x.head_email; head.append(a); }
      li.append(head);
      if (x.intro) li.append(el('p', 'fh-quote', x.intro));
      const acts = el('div', 'fh-mact');
      const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.setAttribute('aria-label', label + ' the ' + famName(x.name)); b.addEventListener('click', fn); acts.append(b); };
      const set = s => async () => {
        if (s !== 'approved' && !confirm(({ declined: 'Decline', paused: 'Pause' })[s] + ' the ' + famName(x.name) + '?' + (s === 'paused' ? ' Its members will lose access until you approve it again.' : ''))) return;
        try { await rpc('fh_admin_set_status', { p_family_id: x.id, p_status: s }); $('adminStatus').textContent = famName(x.name) + ': ' + STATUS[s].toLowerCase() + '.'; loadFamilies(); }
        catch (e) { $('adminStatus').textContent = msgOf(e); }
      };
      if (x.status !== 'approved') btn(x.status === 'pending' ? 'Approve' : 'Approve again', 'primary', set('approved'));
      if (x.status === 'pending') btn('Decline', 'fh-quiet', set('declined'));
      if (x.status === 'approved') btn('Pause', 'fh-quiet', set('paused'));
      btn('Change head', 'fh-quiet', () => changeHead(x, li));
      li.append(acts); list.append(li);
    }
  }
  async function changeHead(x, li) {
    let ppl;
    try { ppl = await api('/rest/v1/family_people?select=id,name,is_child,user_id&family_id=eq.' + x.id + '&is_child=eq.false&order=joined_at.asc'); }
    catch (e) { $('adminStatus').textContent = msgOf(e); return; }
    const box = el('div', 'fh-row'), sel = el('select'), id = 'ch' + x.id, lab = el('label', '', 'New head of the ' + famName(x.name));
    lab.htmlFor = id; sel.id = id;
    ppl.forEach(p => { const o = el('option', '', p.name); o.value = p.id; sel.append(o); });
    const ok = el('button', 'btn primary', 'Make head'); ok.type = 'button';
    ok.addEventListener('click', async () => {
      try { await rpc('fh_admin_replace_head', { p_family_id: x.id, p_person_id: Number(sel.value) }); $('adminStatus').textContent = sel.selectedOptions[0].textContent + ' is now head of the ' + famName(x.name) + '.'; loadFamilies(); }
      catch (e) { $('adminStatus').textContent = msgOf(e); }
    });
    box.append(lab, sel, ok); li.append(box); sel.focus();
  }
  $('afFilter').addEventListener('change', renderFamilies);
  $('afSearch').addEventListener('input', renderFamilies);
  $('mkAdmin').addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('mkEmail').value.trim();
    if (!email || !$('mkEmail').checkValidity()) { $('mkMsg').textContent = 'Please type their email address.'; return; }
    if (!confirm('Make ' + email + ' an admin? They will be able to approve families and upload lessons.')) return;
    try {
      const ok = await rpc('fh_admin_make_admin', { p_email: email });
      $('mkMsg').textContent = ok ? email + ' is now an admin.' : 'No account uses ' + email + ' yet. Ask them to sign up first, then try again.';
      if (ok) $('mkEmail').value = '';
    } catch (x) { $('mkMsg').textContent = msgOf(x); }
  });

  // Lesson uploads (admins). The database and storage rules check the admin's login.
  (function setupUploads() {
    D.parts.forEach(p => { const o = el('option', '', 'Part ' + p.part + ': ' + p.title); o.value = p.part; $('uPart').append(o); });
    document.querySelectorAll('input[name="uWhat"]').forEach(r => r.addEventListener('change', () => {
      const link = document.querySelector('input[name="uWhat"]:checked').value === 'link';
      $('uLinkRow').hidden = !link; $('uFileRow').hidden = link;
    }));
    const msg = t => { $('uMsg').textContent = t; };
    $('uploadForm').addEventListener('submit', async e => {
      e.preventDefault();
      const part = Number($('uPart').value), title = $('uTitle').value.trim(), isLink = document.querySelector('input[name="uWhat"]:checked').value === 'link';
      if (!title) { msg('Please give the lesson a title.'); $('uTitle').focus(); return; }
      let row;
      try {
        if (isLink) {
          const url = $('uLink').value.trim();
          if (!/^https:\/\/\S+$/.test(url)) { msg('Please enter a link that starts with https://'); $('uLink').focus(); return; }
          row = { part, title, kind: 'link', url };
        } else {
          const f = $('uFile').files[0];
          if (!f) { msg('Please choose a file to upload.'); $('uFile').focus(); return; }
          if (f.size > 50 * 1024 * 1024) { msg('That file is larger than 50 MB. Please upload a smaller file or share it as a link.'); return; }
          const t = f.type || '', kind = t === 'application/pdf' ? 'pdf' : t.startsWith('audio/') ? 'audio' : t.startsWith('video/') ? 'video' : t.startsWith('image/') ? 'image' : 'document';
          const safe = f.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'lesson';
          const path = 'part-' + part + '/' + Date.now() + '-' + safe;
          msg('Uploading ' + f.name + '…');
          await api('/storage/v1/object/lessons/' + path, { method: 'POST', headers: { 'Content-Type': t || 'application/octet-stream' }, body: f });
          row = { part, title, kind, file_path: path, url: UP.url + '/storage/v1/object/public/lessons/' + path };
        }
        await api('/rest/v1/lesson_uploads', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(row) });
        $('uTitle').value = ''; $('uFile').value = ''; $('uLink').value = '';
        current = D.parts.findIndex(p => p.part === part);
        await loadUploads(); renderParts();
        msg('Uploaded "' + title + '" to Part ' + part + '.');
      } catch (err) { msg('Upload failed: ' + msgOf(err)); }
    });
  })();
  async function removeUpload(m) {
    if (!confirm('Remove "' + m.title + '" from Part ' + m.part + '?')) return;
    try {
      if (m.file_path) await api('/storage/v1/object/lessons/' + m.file_path, { method: 'DELETE' });
      await api('/rest/v1/lesson_uploads?id=eq.' + m.id, { method: 'DELETE' });
      await loadUploads(); $('adminStatus').textContent = 'Removed "' + m.title + '".';
    } catch (err) { $('adminStatus').textContent = 'Could not remove: ' + msgOf(err); }
  }

  // ---------------------------------------------------------------- start
  const firstOpen = D.parts.findIndex(p => !done.has(p.part));
  current = firstOpen < 0 ? 0 : firstOpen;
  document.querySelectorAll('#hub h2').forEach(h => { h.tabIndex = -1; });
  // An email link opened in a tab that already shows this page only changes the "#" part.
  window.addEventListener('hashchange', () => { if (/access_token=|error_description=/.test(location.hash)) location.reload(); });
  (async function init() {
    if (fromEmail && fromEmail.error) { start('signin'); $('siErr').textContent = 'That email link did not work (' + fromEmail.error + '). If it was a confirmation link, sign in below; if it was a password reset, press "Forgot password?" for a new one.'; return; }
    if (fromEmail && fromEmail.session) {
      try { const user = await raw('/auth/v1/user', { token: fromEmail.session.access_token }); saveSession(fromEmail.session, user); }
      catch (e) { start('signin'); $('siErr').textContent = 'That email link has expired. Please sign in, or press "Forgot password?".'; return; }
      if (fromEmail.type === 'recovery') { mode = 'reset'; return step('stepReset', 'Choose a new password', 0); }
      return boot(fromEmail.type === 'signup' ? 'Your email is confirmed.' : '');
    }
    if (session) return boot();
    if (inviteCode) return start('invite');
    door();
  })();
})();
