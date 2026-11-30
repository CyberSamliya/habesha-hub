(function () {
  'use strict';
  // Family Hub: membership gate, family introductions, family board, Church teaching in
  // ten parts, and lesson uploads for admins.
  // Membership and progress are kept in this browser. Posts are sent to Habesha Hub by
  // email for review, then published in family-hub-data.js. Uploaded lessons live in the
  // "Habesha Hub" Supabase project (see supabase/family-hub-setup.sql).
  const D = window.FAMILY_HUB || { parts: [], introductions: [], announcements: [], contactEmail: 'info@habeshahubusa.com' };
  const UP = D.uploads || {};
  const KEY = 'hh-family-member', PKEY = 'hh-family-parts', SKEY = 'hh-family-admin';
  const $ = id => document.getElementById(id);
  // A password-reset email brings the admin back here with the reset token in the address.
  // Read it once, then remove it from the address bar so it is not bookmarked or shared.
  const recovery = (() => {
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('type') === 'recovery' && h.get('access_token')) return { token: h.get('access_token'), expires_at: Number(h.get('expires_at')) || 0 };
    if (h.get('error_description')) return { error: h.get('error_description') };
    return null;
  })();
  if (recovery) history.replaceState(null, '', location.pathname + location.search + '#admin');
  const store = {
    get(k, d, s) { try { const v = (s || localStorage).getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v, s) { try { (s || localStorage).setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked: session only */ } },
    del(k, s) { try { (s || localStorage).removeItem(k); } catch (e) { /* ignore */ } }
  };
  let member = store.get(KEY, null);
  let done = new Set(store.get(PKEY, []));
  let uploaded = [];
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const mail = (subject, body) => 'mailto:' + D.contactEmail + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  const paras = t => String(t || '').split(/\n\s*\n/).map(x => el('p', '', x.trim())).filter(x => x.textContent);
  const place = m => [m.city, m.state, m.country].filter(Boolean).join(', ');
  const who = () => member.name + ' (' + member.family + '), ' + place(member) + (member.parish ? '\nParish: ' + member.parish : '');

  // Location: every member's city and state or region must be a real place.
  // Places come from data/places/<country code>.json (GeoNames, built by tools/build-places.js).
  const LABEL = { US: 'State', CA: 'Province or territory', AU: 'State or territory', GB: 'Country or region', ET: 'Region', ER: 'Region', DE: 'State', MX: 'State', IN: 'State', BR: 'State', NG: 'State' };
  const norm = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'`.]/g, '').replace(/[-‐–]/g, ' ').replace(/\s+/g, ' ').trim();
  const placeCache = {};
  // Countries are grouped by the first letter of their code: data/places/U.json holds US, UY, ...
  const loadGroup = l => placeCache[l] || (placeCache[l] = fetch('data/places/' + encodeURIComponent(l) + '.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { delete placeCache[l]; throw e; }));
  const loadPlaces = cc => loadGroup(cc[0]).then(g => { if (!g[cc]) throw new Error('No places for ' + cc); return g[cc]; });
  const loadCountries = () => placeCache._list || (placeCache._list = fetch('data/places/countries.json').then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).catch(e => { delete placeCache._list; throw e; }));

  function showHub() {
    const joined = !!member;
    $('join').hidden = joined;
    $('hub').hidden = !joined;
    $('fhWelcome').hidden = !joined;
    if (!joined) return;
    $('fhWelcome').textContent = 'Welcome, ' + member.name + '. Selam to the ' + member.family + '!';
    renderMember();
  }

  // Join form: real countries, their states or regions, and the cities in each region.
  const where = { places: null, region: null };
  function whereMsg(t, isError) { const m = $('whereMsg'); m.textContent = t || ''; m.classList.toggle('fh-error', !!isError); }
  function updatePreview() {
    const c = $('jCountry'), country = c.value ? c.options[c.selectedIndex].text : '';
    const city = $('jCity').value.trim(), st = $('jState').value;
    const pv = $('wherePreview');
    pv.hidden = !(country && st && city); pv.textContent = 'You live in: ' + [city, st === 'Other areas' ? '' : st, country].filter(Boolean).join(', ');
    $('jWhere').checked = false;
  }
  function fillCities(keepCity) {
    const r = where.places && where.places.regions.find(([n]) => n === $('jState').value);
    where.region = r || null;
    const sel = $('jCity'); sel.textContent = '';
    const first = el('option', '', r ? 'Choose your city or town' : 'Choose your ' + $('stateLabel').textContent.toLowerCase() + ' first'); first.value = ''; sel.append(first);
    if (r) r[1].forEach(n => { const o = el('option', '', n); o.value = n; sel.append(o); });
    sel.disabled = !r;
    if (r && keepCity) { const m = r[1].find(c => norm(c) === norm(keepCity)); if (m) sel.value = m; }
    updatePreview();
  }
  async function chooseCountry(keep) {
    const cc = $('jCountry').value, st = $('jState');
    where.places = null; where.region = null;
    st.textContent = ''; st.append(el('option', '', cc ? 'Loading…' : 'Choose your country first')); st.options[0].value = ''; st.disabled = true;
    $('stateLabel').textContent = LABEL[cc] || 'State, province or region';
    whereMsg(''); fillCities();
    if (!cc) return;
    try { where.places = await loadPlaces(cc); }
    catch (e) { whereMsg('Could not load the list of places. Check your internet connection, then choose your country again.'); st.options[0].textContent = 'Could not load'; return; }
    if ($('jCountry').value !== cc) return;
    const regions = where.places.regions;
    st.textContent = ''; st.append(el('option', '', 'Choose your ' + (LABEL[cc] || 'state or region').toLowerCase())); st.options[0].value = '';
    regions.forEach(([n]) => { const o = el('option', '', n); o.value = n; st.append(o); });
    st.disabled = false;
    // A country with no regions (for example Singapore) needs no region choice.
    $('stateRow').hidden = regions.length === 1 && regions[0][0] === 'Other areas';
    if ($('stateRow').hidden) st.value = regions[0][0];
    else if (keep && keep.state) { const m = regions.find(([n]) => norm(n) === norm(keep.state)); if (m) st.value = m[0]; }
    fillCities(keep && keep.city);
  }
  // Returns [field, message] when the location is not a real place, else null.
  // On success the city is replaced by its official spelling.
  function locationProblem() {
    const country = $('jCountry').value, st = $('jState').value, typed = $('jCity').value.trim();
    if (!country) return ['country', 'Please choose your country from the list.'];
    if (!where.places) return ['country', 'The list of places for this country has not loaded yet. Please wait a moment or choose your country again.'];
    if (!st || !where.region) return ['state', 'Please choose your ' + $('stateLabel').textContent.toLowerCase() + ' from the list.'];
    if (!typed) return ['city', 'Please choose your city or town from the list.'];
    if (!where.region[1].includes(typed)) return ['city', 'Please choose your city or town from the list for ' + st + '.'];
    return null;
  }
  (async function setupWhere() {
    const sel = $('jCountry');
    sel.addEventListener('change', () => chooseCountry());
    $('jState').addEventListener('change', () => fillCities());
    $('jCity').addEventListener('change', updatePreview);
    // Members who joined before places were checked are asked to confirm a real location.
    const old = member && member.locVer !== 2 ? member : null;
    if (old) {
      for (const [id, k] of [['jName', 'name'], ['jFamily', 'family'], ['jParish', 'parish'], ['jEmail', 'email']]) $(id).value = old[k] || '';
      $('jAgree').checked = true;
      const n = $('joinUpdate'); n.hidden = false; n.textContent = 'Welcome back, ' + old.name + '. Please confirm where you live: choose your country, your state or region, and your city from the lists. Then press Join.';
      member = null;
    }
    let list;
    try { list = await loadCountries(); }
    catch (e) { whereMsg('Could not load the list of countries. Check your internet connection and reload the page.'); return; }
    const byCode = new Map(list), common = (D.commonCountries || []).filter(c => byCode.has(c));
    const group = (label, codes) => { const g = document.createElement('optgroup'); g.label = label; codes.forEach(cc => { const o = el('option', '', byCode.get(cc)); o.value = cc; g.append(o); }); sel.append(g); };
    group('Where most of our family lives', common);
    group('All countries', list.map(([cc]) => cc));
    if (old) {
      const cc = old.countryCode || (list.find(([, n]) => norm(n) === norm(old.country)) || [])[0] || (/^[A-Z]{2}$/.test(old.state || '') ? 'US' : '');
      if (cc) { sel.value = cc; await chooseCountry({ state: old.state && old.state.length === 2 && cc === 'US' ? '' : old.state, city: old.city }); }
    }
  })();

  $('joinForm').addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, v = n => f.elements[n].value.trim();
    const missing = [['name', 'Full name'], ['family', 'Family name'], ['country', 'Country'], ['state', $('stateLabel').textContent], ['city', 'City or town']].filter(([n]) => !v(n));
    const err = $('joinError');
    if (missing.length) { err.textContent = 'Please fill in: ' + missing.map(([, l]) => l).join(', ') + '.'; f.elements[missing[0][0]].focus(); return; }
    const bad = locationProblem();
    if (bad) { err.textContent = bad[1]; whereMsg(bad[1], true); $('wherePreview').hidden = true; $('jWhere').checked = false; f.elements[bad[0]].focus(); return; }
    whereMsg('');
    const cSel = $('jCountry'), countryCode = cSel.value, country = cSel.options[cSel.selectedIndex].text;
    const city = v('city'), st = v('state') === 'Other areas' ? '' : v('state');
    if (!f.elements.whereOk.checked) { err.textContent = 'Please check that your city, state or region, and country are correct, then tick the box.'; f.elements.whereOk.focus(); return; }
    if (v('email') && !f.elements.email.checkValidity()) { err.textContent = 'Please check your email address.'; f.elements.email.focus(); return; }
    if (!f.elements.agree.checked) { err.textContent = 'Please agree to the family guidelines to join.'; f.elements.agree.focus(); return; }
    err.textContent = '';
    $('joinUpdate').hidden = true;
    member = { name: v('name'), family: v('family'), city, state: st, country, countryCode, locVer: 2, parish: v('parish'), email: v('email'), joined: new Date().toISOString().slice(0, 10) };
    store.set(KEY, member);
    showHub();
    sendRequest();
    $('hub').querySelector('h2').focus({ preventScroll: true });
    if (recovery) openRecovery(); else $('intro').scrollIntoView();
  });

  function renderMember() {
    const dl = $('memberInfo'); dl.textContent = '';
    for (const [k, label] of [['name', 'Name'], ['family', 'Family'], ['city', 'City or town'], ['state', 'State or region'], ['country', 'Country'], ['parish', 'Parish'], ['email', 'Email'], ['joined', 'Joined']]) {
      if (!member[k]) continue; dl.append(el('dt', '', label), el('dd', '', member[k]));
    }
    dl.append(el('dt', '', 'Teaching'), el('dd', '', done.size + ' of ' + D.parts.length + ' parts complete'));
    $('memberSend').href = mail('Family Hub membership: ' + member.family, 'Please add me to the Habesha Hub Family Hub.\n\n' + who() + (member.email ? '\nEmail: ' + member.email : '') + '\nJoined: ' + member.joined);
    const sent = member.request === 'sent';
    $('memberStatus').textContent = sent ? 'Your membership request was sent on ' + (member.requested || member.joined) + '. The Family Hub owner will review it.'
      : member.request === 'sending' ? 'Sending your membership request…'
      : member.request === 'failed' ? 'Your membership request could not be sent. Please try again, or email it instead.'
      : 'Your membership request has not been sent yet.';
    $('memberSendRow').hidden = sent || member.request === 'sending';
  }
  // Sends this member's details to the Family Hub member list (always as "pending").
  async function sendRequest() {
    if (!member || member.request === 'sent' || member.request === 'sending') return;
    if (!connected) { member.request = 'failed'; renderMember(); return; }
    member.request = 'sending'; renderMember();
    const row = { name: member.name, family: member.family, city: member.city, state: member.state || '', country: member.country, country_code: member.countryCode, parish: member.parish || '', email: member.email || '' };
    try {
      await api('/rest/v1/family_members', { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
      member.request = 'sent'; member.requested = new Date().toISOString().slice(0, 10);
    } catch (e) { member.request = 'failed'; }
    store.set(KEY, member); renderMember();
  }
  $('memberRequest').addEventListener('click', () => { if (member && member.request !== 'sending') { member.request = ''; sendRequest(); } });
  $('leaveBtn').addEventListener('click', () => {
    if (!confirm('Leave the Family Hub on this device? Your teaching progress here will also be cleared.')) return;
    store.del(KEY); store.del(PKEY); member = null; done = new Set(); renderParts(); showHub(); $('jName').focus();
  });

  // Our families
  function renderIntros() {
    const box = $('introList'); box.textContent = '';
    if (!D.introductions.length) { box.append(el('p', 'fh-empty', 'No introductions are published yet. Be the first family to introduce yourselves below.')); return; }
    for (const x of D.introductions) {
      const c = el('article', 'fh-card fh-family');
      c.append(el('h3', '', x.family), el('p', 'fh-meta', place(x) + (x.parish ? ' · ' + x.parish : '')), ...paras(x.text));
      box.append(c);
    }
  }
  function prepare(formId, textId, errId, readyId, sendId, subject) {
    $(formId).addEventListener('submit', e => {
      e.preventDefault();
      const text = $(textId).value.trim();
      if (text.length < 10) { $(errId).textContent = 'Please write a little more (at least 10 characters).'; $(textId).focus(); return; }
      $(errId).textContent = '';
      const kind = formId === 'postForm' ? $('pType').value : 'Family introduction';
      $(sendId).href = mail(subject(kind), kind + '\n\n' + text + '\n\nFrom: ' + who());
      $(readyId).hidden = false; $(sendId).focus();
    });
  }
  prepare('introForm', 'iText', 'introError', 'introReady', 'introSend', () => 'Family Hub introduction: ' + member.family);
  prepare('postForm', 'pText', 'postError', 'postReady', 'postSend', kind => 'Family Hub board: ' + kind);

  // Family board
  function renderBoard() {
    const box = $('boardList'); box.textContent = '';
    const posts = D.announcements.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    if (!posts.length) { box.append(el('p', 'fh-empty', 'No posts yet.')); return; }
    for (const p of posts) {
      const c = el('article', 'fh-card fh-post');
      c.append(el('h3', '', p.title), el('p', 'fh-meta', (p.from || 'Habesha Hub') + (p.date ? ' · ' + p.date : '')), ...paras(p.text));
      box.append(c);
    }
  }

  // Church teaching, Part 1 to 10
  let current = 0;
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
    renderPart();
    if (member) renderMember();
  }
  const KIND = { pdf: 'PDF', audio: 'Audio', video: 'Video', image: 'Picture', document: 'Document', link: 'Link' };
  function material(m) {
    const li = el('li', 'fh-mat');
    const a = el('a', '', m.title); a.href = m.url; a.target = '_blank'; a.rel = 'noopener';
    li.append(el('span', 'fh-kind', KIND[m.kind] || 'File'), a);
    if (m.kind === 'audio' || m.kind === 'video') {
      const media = el(m.kind); media.controls = true; media.preload = 'none'; media.src = m.url; media.className = 'fh-media';
      li.append(media);
    }
    if (admin.isAdmin && m.id) {
      const del = el('button', 'btn fh-quiet fh-del', 'Remove'); del.type = 'button';
      del.setAttribute('aria-label', 'Remove ' + m.title);
      del.addEventListener('click', () => removeUpload(m));
      li.append(del);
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
      const h = el('h4', '', s.title + ' '); h.append(sam);
      sec.append(h, el('p', '', s.text)); a.append(sec);
    }
    const mats = (p.uploads || []).concat(uploaded.filter(u => u.part === p.part));
    const mh = el('h4', 'fh-mat-h', 'Lesson materials');
    a.append(mh);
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
    const nav = el('div', 'fh-lesson-nav');
    const prev = el('button', 'btn fh-quiet', '← Previous part'), next = el('button', 'btn fh-quiet', 'Next part →');
    prev.type = next.type = 'button'; prev.disabled = current === 0; next.disabled = current === D.parts.length - 1;
    prev.addEventListener('click', () => { current--; renderParts(); });
    next.addEventListener('click', () => { current++; renderParts(); });
    nav.append(prev, mark, next);
    a.append(nav);
  }

  // Lesson uploads (Supabase). All calls use the publishable key; uploads and deletes
  // also send the signed-in admin's access token, and the database rules check it.
  const admin = { session: store.get(SKEY, null, sessionStorage), isAdmin: false };
  const connected = !!(UP.url && UP.key);
  const api = (path, opt = {}) => fetch(UP.url + path, Object.assign({}, opt, {
    headers: Object.assign({ apikey: UP.key }, admin.session && opt.auth ? { Authorization: 'Bearer ' + admin.session.access_token } : {}, opt.headers || {})
  })).then(async r => {
    const body = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) throw new Error((body && (body.msg || body.message || body.error_description || body.error)) || ('Request failed (' + r.status + ')'));
    return body;
  });
  const status = t => { $('adminStatus').textContent = t; };

  async function loadUploads() {
    if (!connected) return;
    try { uploaded = await api('/rest/v1/lesson_uploads?select=id,part,title,kind,file_path,url,created_at&order=created_at.asc'); renderPart(); }
    catch (e) { uploaded = []; }
  }
  async function checkAdmin() {
    admin.isAdmin = false;
    if (admin.session) {
      if (admin.session.expires_at && admin.session.expires_at * 1000 < Date.now()) { signOut(); status('Your admin session expired. Please sign in again.'); return; }
      try {
        // Same rule as the database: a profile with role admin and status active.
        const rows = await api('/rest/v1/profiles?select=role,status&id=eq.' + encodeURIComponent(admin.session.user.id), { auth: true });
        admin.isAdmin = rows.length === 1 && rows[0].role === 'admin' && rows[0].status === 'active';
      } catch (e) { admin.isAdmin = false; }
    }
    if (recovery && !recovery.done && !recovery.error) return;
    $('adminLogin').hidden = !!admin.isAdmin;
    $('uploadForm').hidden = !admin.isAdmin;
    $('membersAdmin').hidden = !admin.isAdmin;
    if (admin.isAdmin) loadMembers();
    if (admin.session && !admin.isAdmin) status('You are signed in as ' + admin.session.user.email + ', but this account is not an admin. Ask Habesha Hub to make you an admin.');
    else if (admin.isAdmin) status('Signed in as ' + admin.session.user.email + '. Review members and upload lessons below.');
    else status('Only admins can review members and upload lessons.');
    renderPart();
  }
  function signOut() { admin.session = null; admin.isAdmin = false; store.del(SKEY, sessionStorage); $('membersAdmin').hidden = true; $('mList').textContent = ''; }

  // Admin: review membership requests.
  const STATUS_TEXT = { pending: 'waiting for approval', approved: 'approved', declined: 'declined' };
  async function loadMembers() {
    if (!admin.isAdmin) return;
    const f = $('mFilter').value, list = $('mList');
    $('mCount').textContent = 'Loading…';
    try {
      const rows = await api('/rest/v1/family_members?select=id,name,family,city,state,country,parish,email,status,created_at&status=eq.' + f + '&order=created_at.desc', { auth: true });
      list.textContent = '';
      $('mCount').textContent = rows.length + ' ' + (rows.length === 1 ? 'member' : 'members') + ' ' + STATUS_TEXT[f] + '.';
      for (const m of rows) {
        const li = el('li', 'fh-mrow');
        li.append(el('strong', '', m.name + ' (' + m.family + ')'), el('span', 'fh-meta', place(m) + (m.parish ? ' · ' + m.parish : '') + ' · requested ' + String(m.created_at).slice(0, 10)));
        if (m.email) { const a = el('a', '', m.email); a.href = 'mailto:' + m.email; li.append(a); }
        const acts = el('div', 'fh-mact');
        const btn = (label, cls, fn) => { const b = el('button', 'btn ' + cls, label); b.type = 'button'; b.setAttribute('aria-label', label + ' ' + m.name); b.addEventListener('click', fn); acts.append(b); };
        if (f !== 'approved') btn('Approve', 'primary', () => reviewMember(m, 'approved'));
        if (f === 'pending') btn('Decline', 'fh-quiet', () => reviewMember(m, 'declined'));
        if (f !== 'pending') btn('Remove', 'fh-quiet', () => removeMember(m));
        li.append(acts); list.append(li);
      }
    } catch (e) { $('mCount').textContent = 'Could not load members: ' + e.message; }
  }
  // Admin: add a member received by email, phone or in person (joins the pending list).
  (function setupAddMember() {
    const c = $('amCountry'), st = $('amState'), city = $('amCity'), msg = t => { $('amMsg').textContent = t; };
    let places = null;
    const reset = (sel, text) => { sel.textContent = ''; const o = el('option', '', text); o.value = ''; sel.append(o); sel.disabled = true; };
    const fillCity = () => {
      const r = places && places.regions.find(([n]) => n === st.value);
      reset(city, r ? 'Choose city or town' : 'Choose state or region first');
      if (r) { r[1].forEach(n => { const o = el('option', '', n); o.value = n; city.append(o); }); city.disabled = false; }
    };
    $('admin').addEventListener('toggle', async function once() {
      if (c.options.length > 1) return;
      try {
        const list = await loadCountries(), common = (D.commonCountries || []);
        const byCode = new Map(list);
        [...common.filter(cc => byCode.has(cc)), ...list.map(([cc]) => cc)].forEach(cc => { const o = el('option', '', byCode.get(cc)); o.value = cc; c.append(o); });
      } catch (e) { msg('Could not load the list of countries.'); }
    });
    c.addEventListener('change', async () => {
      places = null; reset(st, c.value ? 'Loading…' : 'Choose country first'); fillCity();
      if (!c.value) return;
      try { places = await loadPlaces(c.value); } catch (e) { msg('Could not load places for this country.'); return; }
      reset(st, 'Choose state or region');
      places.regions.forEach(([n]) => { const o = el('option', '', n); o.value = n; st.append(o); }); st.disabled = false;
      $('amStateRow').hidden = places.regions.length === 1 && places.regions[0][0] === 'Other areas';
      if ($('amStateRow').hidden) { st.value = places.regions[0][0]; fillCity(); }
    });
    st.addEventListener('change', fillCity);
    $('addMember').addEventListener('submit', async e => {
      e.preventDefault();
      const name = $('amName').value.trim(), family = $('amFamily').value.trim(), email = $('amEmail').value.trim();
      if (!name || !family) { msg('Please fill in the full name and family name.'); return; }
      const r = places && places.regions.find(([n]) => n === st.value);
      if (!c.value || !r || !r[1].includes(city.value)) { msg('Please choose the country, state or region, and city from the lists.'); return; }
      if (email && !$('amEmail').checkValidity()) { msg('Please check the email address.'); return; }
      try {
        await api('/rest/v1/family_members', { method: 'POST', auth: true, headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
          body: JSON.stringify({ name, family, city: city.value, state: st.value === 'Other areas' ? '' : st.value, country: c.options[c.selectedIndex].text, country_code: c.value, parish: $('amParish').value.trim(), email }) });
        msg('Added ' + name + '. Approve them in the list above.');
        ['amName', 'amFamily', 'amParish', 'amEmail'].forEach(id => { $(id).value = ''; });
        $('mFilter').value = 'pending'; loadMembers();
      } catch (err) { msg('Could not add ' + name + ': ' + err.message); }
    });
  })();
  async function reviewMember(m, st) {
    try {
      await api('/rest/v1/family_members?id=eq.' + m.id, { method: 'PATCH', auth: true, headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ status: st, reviewed_at: new Date().toISOString(), reviewed_by: admin.session.user.id }) });
      status((st === 'approved' ? 'Approved ' : 'Declined ') + m.name + '.'); loadMembers();
    } catch (e) { status('Could not update ' + m.name + ': ' + e.message); }
  }
  async function removeMember(m) {
    if (!confirm('Remove ' + m.name + ' from the member list? This cannot be undone.')) return;
    try { await api('/rest/v1/family_members?id=eq.' + m.id, { method: 'DELETE', auth: true }); status('Removed ' + m.name + '.'); loadMembers(); }
    catch (e) { status('Could not remove ' + m.name + ': ' + e.message); }
  }

  function setupAdmin() {
    const sel = $('uPart');
    D.parts.forEach(p => { const o = el('option', '', 'Part ' + p.part + ': ' + p.title); o.value = p.part; sel.append(o); });
    if (!connected) { status('Lesson uploads are being set up and will be available soon.'); return; }
    checkAdmin();
    $('mFilter').addEventListener('change', loadMembers);
    $('adminLogin').addEventListener('submit', async e => {
      e.preventDefault(); status('Signing in…');
      try {
        const s = await api('/auth/v1/token?grant_type=password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: $('aEmail').value.trim(), password: $('aPass').value }) });
        admin.session = { access_token: s.access_token, expires_at: s.expires_at, user: { id: s.user.id, email: s.user.email } };
        store.set(SKEY, admin.session, sessionStorage); $('aPass').value = '';
        await checkAdmin();
      } catch (err) { status('Sign in failed: ' + err.message); }
    });
    $('adminOut').addEventListener('click', () => { signOut(); checkAdmin(); $('aEmail').focus(); });
    $('forgotBtn').addEventListener('click', async () => {
      const email = $('aEmail').value.trim();
      if (!email || !$('aEmail').checkValidity()) { status('Type your admin email above, then press "Forgot password?" again.'); $('aEmail').focus(); return; }
      status('Sending a reset link…');
      try {
        const back = location.origin + location.pathname;
        await api('/auth/v1/recover?redirect_to=' + encodeURIComponent(back), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email }) });
        status('If ' + email + ' has an admin account, a password reset email is on its way. Open the link in it on this device.');
      } catch (err) { status('Could not send the reset email: ' + err.message); }
    });
    $('resetForm').addEventListener('submit', async e => {
      e.preventDefault();
      const pw = $('rPass').value, pw2 = $('rPass2').value;
      if (pw.length < 8) { status('Please use at least 8 characters.'); $('rPass').focus(); return; }
      if (pw !== pw2) { status('The two passwords do not match.'); $('rPass2').focus(); return; }
      status('Saving your new password…');
      try {
        const u = await api('/auth/v1/user', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + recovery.token }, body: JSON.stringify({ password: pw }) });
        admin.session = { access_token: recovery.token, expires_at: recovery.expires_at, user: { id: u.id, email: u.email } };
        store.set(SKEY, admin.session, sessionStorage);
        $('rPass').value = $('rPass2').value = ''; $('resetForm').hidden = true; recovery.done = true;
        await checkAdmin();
        status('Your new password is saved. ' + $('adminStatus').textContent);
      } catch (err) { status('Could not save the new password: ' + err.message + '. The reset link may have expired; press "Forgot password?" to get a new one.'); }
    });
    document.querySelectorAll('input[name="uWhat"]').forEach(r => r.addEventListener('change', () => {
      const link = document.querySelector('input[name="uWhat"]:checked').value === 'link';
      $('uLinkRow').hidden = !link; $('uFileRow').hidden = link;
    }));
    $('uploadForm').addEventListener('submit', async e => {
      e.preventDefault();
      const part = Number($('uPart').value), title = $('uTitle').value.trim();
      const isLink = document.querySelector('input[name="uWhat"]:checked').value === 'link';
      if (!title) { status('Please give the lesson a title.'); $('uTitle').focus(); return; }
      let row;
      try {
        if (isLink) {
          const url = $('uLink').value.trim();
          if (!/^https:\/\/\S+$/.test(url)) { status('Please enter a link that starts with https://'); $('uLink').focus(); return; }
          row = { part, title, kind: 'link', url };
        } else {
          const f = $('uFile').files[0];
          if (!f) { status('Please choose a file to upload.'); $('uFile').focus(); return; }
          if (f.size > 50 * 1024 * 1024) { status('That file is larger than 50 MB. Please upload a smaller file or share it as a link.'); return; }
          const t = f.type || '', kind = t === 'application/pdf' ? 'pdf' : t.startsWith('audio/') ? 'audio' : t.startsWith('video/') ? 'video' : t.startsWith('image/') ? 'image' : 'document';
          const safe = f.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(-80) || 'lesson';
          const path = 'part-' + part + '/' + Date.now() + '-' + safe;
          status('Uploading ' + f.name + '…');
          await api('/storage/v1/object/lessons/' + path, { method: 'POST', auth: true, headers: { 'Content-Type': t || 'application/octet-stream' }, body: f });
          row = { part, title, kind, file_path: path, url: UP.url + '/storage/v1/object/public/lessons/' + path };
        }
        await api('/rest/v1/lesson_uploads', { method: 'POST', auth: true, headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify(row) });
        $('uTitle').value = ''; $('uFile').value = ''; $('uLink').value = '';
        current = D.parts.findIndex(p => p.part === part);
        await loadUploads(); renderParts();
        status('Uploaded "' + title + '" to Part ' + part + '.');
      } catch (err) { status('Upload failed: ' + err.message); }
    });
  }
  function openRecovery() {
    if (!recovery || recovery.done) return;
    $('admin').open = true;
    if (recovery.error) { status('That reset link did not work (' + recovery.error + '). Press "Forgot password?" to get a new one.'); }
    else { $('adminLogin').hidden = true; $('uploadForm').hidden = true; $('resetForm').hidden = false; status('Welcome back. Choose your new password below.'); }
    $('admin').scrollIntoView(); (recovery.error ? $('aEmail') : $('rPass')).focus({ preventScroll: true });
  }
  async function removeUpload(m) {
    if (!confirm('Remove "' + m.title + '" from Part ' + m.part + '?')) return;
    try {
      if (m.file_path) await api('/storage/v1/object/lessons/' + m.file_path, { method: 'DELETE', auth: true });
      await api('/rest/v1/lesson_uploads?id=eq.' + m.id, { method: 'DELETE', auth: true });
      await loadUploads(); status('Removed "' + m.title + '".');
    } catch (err) { status('Could not remove: ' + err.message); }
  }

  // Start on the first part not yet complete.
  const firstOpen = D.parts.findIndex(p => !done.has(p.part));
  current = firstOpen < 0 ? 0 : firstOpen;
  document.querySelectorAll('#hub h2').forEach(h => { h.tabIndex = -1; });
  renderIntros(); renderBoard(); renderParts(); setupAdmin(); loadUploads(); showHub();
  // Members who joined before requests were sent to Habesha Hub send theirs automatically.
  if (member && !member.request) sendRequest();
  if (member && recovery) openRecovery();
  // A link such as family-hub.html#teaching opens that section once the hub is unlocked.
  if (member && !recovery && location.hash) { const t = document.getElementById(location.hash.slice(1)); if (t && $('hub').contains(t)) t.scrollIntoView(); }
})();
