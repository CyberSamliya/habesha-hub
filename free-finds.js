// Habesha Free Finds, visitor pages: search and filters, saved offers, sharing, issue reports and the two forms.
// No account and no cookies. Saved offers stay in this browser. Counts are anonymous (see track()).
(function () {
  'use strict';
  const C = window.HHFreeFinds, DB = window.HH_FF_DB || {}, up = document.body.dataset.up || '', SITE = 'https://habeshahubusa.com/';
  const live = !!(DB.enabled && DB.url && DB.key);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (t, c, x) => { const n = document.createElement(t); if (c) n.className = c; if (x != null) n.textContent = x; return n; };
  const say = t => { const s = $('#ffStatus'); if (s) { s.textContent = ''; setTimeout(() => { s.textContent = t; }, 30); } };
  let offers = window.HH_FREE_FINDS || [];
  const built = new Set(offers.map(o => o.id)), byId = id => offers.find(o => o.id === id);

  // ---------------------------------------------------------------- database (only when switched on)
  async function call(path, body) {
    const r = await fetch(DB.url + '/rest/v1/' + path, { method: body ? 'POST' : 'GET', headers: Object.assign({ apikey: DB.key }, body ? { 'Content-Type': 'application/json' } : {}), body: body ? JSON.stringify(body) : undefined, keepalive: !!body && /track/.test(path) });
    if (!r.ok) { const e = await r.json().catch(() => null); throw new Error((e && e.message) || 'The request did not go through. Please try again.'); }
    return r.status === 204 ? null : r.json().catch(() => null);
  }
  const camel = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (m, c) => c.toUpperCase()), v]));

  // ---------------------------------------------------------------- anonymous daily counts
  // Sends only an event name, an offer id and a broad source such as "whatsapp". Off when the browser asks
  // sites not to track (Do Not Track or Global Privacy Control).
  const quiet = navigator.doNotTrack === '1' || navigator.globalPrivacyControl === true;
  const track = (event, item, source) => { if (live && !quiet) call('rpc/ff_track', { p_event: event, p_item: item || '', p_source: source || '' }).catch(() => {}); };
  function visitSource() {
    const via = new URLSearchParams(location.search).get('via'); if (/^(whatsapp|telegram|facebook|qr|copy|native|card|newsletter)$/.test(via || '')) return via;
    if (!document.referrer) return 'direct';
    let h = ''; try { h = new URL(document.referrer).hostname; } catch (e) { return 'direct'; }
    if (h === location.hostname) return 'hub';
    return /google|bing|duckduckgo|yahoo|ecosia/.test(h) ? 'search' : /facebook|fb\./.test(h) ? 'facebook' : /t\.me|telegram/.test(h) ? 'telegram' : /whatsapp/.test(h) ? 'whatsapp' : /instagram|tiktok|twitter|x\.com|reddit|youtube/.test(h) ? 'other-social' : 'other-site';
  }
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } } };
  if (live && !quiet && $('[data-ff-page]')) {
    const src = visitSource();
    if (src !== 'hub') { track('visit', '', src); track(store.get('hh-ff-been', 0) ? 'returning' : 'new-visitor', '', src); store.set('hh-ff-been', 1); }
    const id = document.body.dataset.offerPage; if (id) track('view', id);
  }

  // ---------------------------------------------------------------- saved offers
  const saved = () => { const a = store.get('hh-ff-saved', []); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; };
  function paintSaved(root = document) {
    const s = new Set(saved());
    $$('[data-offer]', root).forEach(c => { const b = $('[data-save]', c); if (!b) return; const on = s.has(c.dataset.offer); if (b.getAttribute('aria-pressed') !== String(on)) { b.setAttribute('aria-pressed', on); b.textContent = on ? 'Saved' : 'Save'; } });
  }

  // ---------------------------------------------------------------- sharing
  const link = (o, via) => SITE + (built.has(o.id) ? 'free-finds/' + o.id : 'free-finds?offer=' + o.id) + (via ? (built.has(o.id) ? '?' : '&') + 'via=' + via : '');
  const text = o => o.title + ' (' + C.CLASSES[C.classify(o)].label + ', ' + C.costLine(o) + ') from ' + o.provider + '. Found on Habesha Free Finds:';
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
  function dialog(id, title) {
    let d = $('#' + id); if (d) d.remove();
    d = el('dialog', 'ff-dialog'); d.id = id; d.setAttribute('aria-labelledby', id + 'H');
    const h = el('h2', '', title); h.id = id + 'H'; const x = el('button', 'ff-x', 'Close'); x.type = 'button'; x.addEventListener('click', () => d.close());
    d.append(h, x); d.addEventListener('close', () => d.remove()); d.addEventListener('click', e => { if (e.target === d) d.close(); });
    document.body.append(d); return d;
  }
  function share(o) {
    const d = dialog('ffShare', 'Share this offer'), t = el('p', '', o.title); t.lang = 'en'; d.append(t);
    const row = el('div', 'ff-sharegrid'), msg = el('p', 'ff-msg'); msg.setAttribute('role', 'status');
    const a = (name, via, href) => { const n = el('a', 'btn secondary', name); n.href = href; n.target = '_blank'; n.rel = 'noopener noreferrer'; n.addEventListener('click', () => track('share', o.id, via)); row.append(n); };
    const b = (name, fn) => { const n = el('button', 'btn secondary', name); n.type = 'button'; n.addEventListener('click', fn); row.append(n); };
    a('WhatsApp', 'whatsapp', 'https://wa.me/?text=' + encodeURIComponent(text(o) + ' ' + link(o, 'whatsapp')));
    a('Telegram', 'telegram', 'https://t.me/share/url?url=' + encodeURIComponent(link(o, 'telegram')) + '&text=' + encodeURIComponent(text(o)));
    a('Facebook', 'facebook', 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link(o, 'facebook')));
    b('Copy link', async () => { try { await navigator.clipboard.writeText(link(o, 'copy')); msg.textContent = 'Link copied.'; track('share', o.id, 'copy'); } catch (e) { msg.textContent = link(o, 'copy'); } });
    if (navigator.share) b('More apps', () => navigator.share({ title: o.title, text: text(o), url: link(o, 'native') }).then(() => track('share', o.id, 'native')).catch(() => {}));
    b('QR code', async () => { try { box.replaceChildren(await qr(o)); track('share', o.id, 'qr'); } catch (e) { msg.textContent = 'The QR code could not be made. Copy the link instead.'; } });
    b('Share picture', async () => { try { const c = await picture(o), n = el('a', 'btn primary', 'Download picture'); n.href = c.toDataURL('image/png'); n.download = 'habesha-free-finds-' + o.id + '.png'; c.setAttribute('role', 'img'); c.setAttribute('aria-label', o.title); box.replaceChildren(c, n); track('share', o.id, 'card'); } catch (e) { msg.textContent = 'The picture could not be made. Copy the link instead.'; } });
    const box = el('div', 'ff-sharebox'); d.append(row, msg, box); d.showModal();
  }
  async function modules(o, via) {
    if (!window.qrcode) await script(up + 'vendor/qrcode-generator-2.0.4.js');
    const q = window.qrcode(0, 'M'); q.addData(link(o, via)); q.make(); return q;
  }
  function drawQr(ctx, q, x, y, size) {
    const n = q.getModuleCount(), s = Math.floor(size / (n + 8)), off = Math.floor((size - s * n) / 2);
    ctx.fillStyle = '#fff'; ctx.fillRect(x, y, size, size); ctx.fillStyle = '#0e1a2b';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) ctx.fillRect(x + off + c * s, y + off + r * s, s, s);
  }
  async function qr(o) {
    const c = el('canvas'); c.width = c.height = 480; drawQr(c.getContext('2d'), await modules(o, 'qr'), 0, 0, 480);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR code for ' + o.title); return c;
  }
  async function picture(o) {
    const q = await modules(o, 'card'), c = el('canvas'); c.width = 1200; c.height = 630;
    const x = c.getContext('2d'), font = (w, s) => { x.font = w + ' ' + s + 'px "Plus Jakarta Sans", Arial, sans-serif'; };
    await document.fonts.ready;
    x.fillStyle = '#e9b949'; x.fillRect(0, 0, 1200, 630); x.fillStyle = '#0e1a2b'; x.fillRect(0, 530, 1200, 100);
    ['#0a5e42', '#e9b949', '#a83d2c'].forEach((k, i) => { x.fillStyle = k; x.fillRect(i * 400, 522, 400, 8); });
    x.fillStyle = '#0e1a2b'; font(800, 34); x.fillText(C.CLASSES[C.classify(o)].label + '  ' + C.costLine(o), 60, 90);
    font(800, 62); let y = 180, line = '', n = 0;
    const words = o.title.split(' '); words.forEach((w, i) => { if (n > 3) return; if (x.measureText(line + w).width > 760) { x.fillText(n === 3 ? line.trim() + '…' : line, 60, y); y += 74; line = ''; n++; } line += w + ' '; if (i === words.length - 1 && n < 4) x.fillText(line, 60, y); });
    font(600, 30); x.fillText('From ' + o.provider, 60, 490, 760); drawQr(x, q, 880, 120, 260);
    x.fillStyle = '#fff'; font(800, 34); x.fillText('Habesha Free Finds', 60, 592); font(600, 28); x.fillText('habeshahubusa.com/free-finds', 700, 592); return c;
  }

  // ---------------------------------------------------------------- issue reports
  const REASONS = [['expired', 'The offer has ended'], ['broken-link', 'The link does not work'], ['cost', 'It costs money or needs a card'], ['suspicious', 'It looks like a scam'], ['wrong-details', 'A detail is wrong'], ['other', 'Something else']];
  function report(o) {
    const d = dialog('ffReport', 'Report an issue'), f = el('form'), t = el('p', '', o.title); t.lang = 'en'; f.noValidate = true;
    const set = el('fieldset'); set.append(el('legend', '', 'What is wrong?'));
    REASONS.forEach(([v, l], i) => { const lab = el('label', 'ff-radio'), r = el('input'); r.type = 'radio'; r.name = 'reason'; r.value = v; if (!i) r.checked = true; lab.append(r, el('span', '', l)); set.append(lab); });
    const lab = el('label', 'ff-field'), ta = el('textarea'); ta.maxLength = 500; ta.rows = 3; lab.append(el('span', '', 'Details (optional). Do not include personal information.'), ta);
    const b = el('button', 'btn primary', live ? 'Send report' : 'Write report email'), msg = el('p', 'ff-msg'); b.type = 'submit'; msg.setAttribute('role', 'status');
    f.append(t, set, lab, b, msg); d.append(f); d.showModal();
    f.addEventListener('submit', async e => {
      e.preventDefault(); const reason = new FormData(f).get('reason');
      if (!live) { location.href = mail('Free Finds issue: ' + o.id, 'Offer: ' + o.title + '\nWhat is wrong: ' + REASONS.find(r => r[0] === reason)[1] + '\nDetails: ' + ta.value); msg.textContent = 'Your email app should open. The report is sent when you send that email.'; return; }
      b.disabled = true; try { await call('rpc/ff_report_issue', { p_offer: o.id, p_reason: reason, p_details: ta.value }); f.replaceChildren(el('p', '', 'Report sent. A person will check this offer. Thank you.')); } catch (x) { msg.textContent = x.message; b.disabled = false; }
    });
  }
  const mail = (s, b) => 'mailto:info@habeshahubusa.com?subject=' + encodeURIComponent(s) + '&body=' + encodeURIComponent(b);

  document.addEventListener('click', e => {
    const hub = e.target.closest('[data-hub]'); if (hub) { track('hub-link', hub.dataset.hub); return; }
    const card = e.target.closest('[data-offer]'); if (!card) return; const o = byId(card.dataset.offer); if (!o) return;
    if (e.target.closest('[data-out]')) track('out', o.id);
    else if (e.target.closest('[data-share]')) share(o);
    else if (e.target.closest('[data-report]')) report(o);
    else if (e.target.closest('[data-save]')) {
      const a = saved(), on = a.includes(o.id);
      if (!store.set('hh-ff-saved', on ? a.filter(x => x !== o.id) : a.concat(o.id))) { say('Your browser does not allow saving here. Bookmark the page instead.'); return; }
      if (!on) track('save', o.id); paintSaved(); say(on ? 'Removed from saved offers.' : 'Saved in this browser.'); if (form && form.elements.saved.checked) render();
    }
  });

  // ---------------------------------------------------------------- search and filters (main page)
  const form = $('#ffFilters'), PAGE = 10; let shown = PAGE, helpShown = 6;
  function read() {
    const d = new FormData(form), f = {}; for (const [k, v] of d) if (String(v).trim()) f[k] = String(v).trim();
    return f;
  }
  function render(focus) {
    const f = read(), now = C.today(), msg = $('#ffZipMsg');
    const badZip = f.zip && !C.zipInfo(f.zip); msg.hidden = !badZip; $('#ffZip').toggleAttribute('aria-invalid', !!badZip); if (badZip) delete f.zip;
    const s = new Set(saved());
    const pick = opt => C.filter(offers, Object.assign({}, f, opt), now).filter(o => !f.saved || s.has(o.id));
    const list = C.sort(pick({}), f.sort || (f.zip || f.state || f.city ? 'near' : ''), now), all = f.cost === 'all' ? list : pick({ cost: 'all' });
    const offer = list.filter(o => C.kindOf(o) === 'offer'), help = list.filter(o => C.kindOf(o) === 'help');
    const put = (id, items) => { const box = $(id); box.innerHTML = items.map(o => C.card(o, { up, page: built.has(o.id), saved: s.has(o.id), now })).join(''); }; // C.card escapes every value
    put('#ffOffers', offer.slice(0, shown)); put('#ffHelp', help.slice(0, helpShown));
    $('#ffCount').textContent = offer.length; $('#ffHelpCount').textContent = help.length;
    $('#ffMore').hidden = offer.length <= shown; $('#ffHelpMore').hidden = help.length <= helpShown; $('#ffNone').hidden = !!offer.length; $('#ffHelpNone').hidden = !!help.length;
    const hid = all.length - list.length; $('#ffHidden').hidden = !hid; $('#ffHiddenN').textContent = hid;
    const n = Object.keys(f).filter(k => !['q', 'sort'].includes(k)).length; $('#ffActive').textContent = n ? '(' + n + ')' : '';
    const u = new URLSearchParams(f); history.replaceState(null, '', location.pathname + (u.size ? '?' + u : '') + location.hash);
    if (focus) { say(offer.length + help.length + ' results'); const sec = !offer.length && help.length ? 'help' : 'results'; $('#' + sec).scrollIntoView({ block: 'start' }); $('#' + sec + 'H').focus({ preventScroll: true }); }
  }
  if (form) {
    const p = new URLSearchParams(location.search), quick = $('#ffQuick');
    p.forEach((v, k) => { const i = form.elements[k]; if (!i || i instanceof RadioNodeList) return; if (i.type === 'checkbox') i.checked = i.value === v; else if (i.tagName !== 'SELECT' || [...i.options].some(x => x.value === v)) i.value = v.slice(0, 80); });
    const one = p.get('offer');
    form.hidden = false; quick.hidden = false;
    let t; form.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { shown = PAGE; render(); }, 200); });
    form.addEventListener('submit', e => { e.preventDefault(); render(true); });
    form.addEventListener('reset', () => setTimeout(() => { shown = PAGE; render(); say('Filters cleared.'); }));
    quick.addEventListener('submit', e => { e.preventDefault(); form.elements.q.value = quick.elements.q.value; form.elements.zip.value = quick.elements.zip.value; render(true); });
    $('#ffMore').addEventListener('click', () => { const at = shown; shown += PAGE; render(); $$('#ffOffers .ff-card')[at]?.querySelector('a,button')?.focus(); });
    $('#ffHelpMore').addEventListener('click', () => { const at = helpShown; helpShown = 1e4; render(); $$('#ffHelp .ff-card')[at]?.querySelector('a,button')?.focus(); });
    if (matchMedia('(min-width:901px)').matches) $('details', form).open = true;
    $('#ffShowAll').addEventListener('click', () => { form.elements.cost.value = 'all'; render(true); });
    $$('[data-cat]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); form.reset(); setTimeout(() => { form.elements.category.value = a.dataset.cat; render(true); }, 5); }));
    render();
    if (live) call('ff_offers?select=*&order=verified_date.desc&limit=1000').then(rows => { if (Array.isArray(rows) && rows.length) { offers = rows.map(camel).filter(o => C.validate(o).ok); render(); } focusOne(); }).catch(focusOne); else focusOne();
    function focusOne() { const o = one && byId(one); if (o) { form.elements.cost.value = 'all'; form.elements.q.value = o.title; render(true); } }
  }
  // Pages built earlier may hold offers that have ended since then.
  $$('[data-static] [data-offer]').forEach(c => { const o = byId(c.dataset.offer); if (o && C.lifecycle(o).expired) { c.classList.add('ff-ended'); const p = el('p', 'ff-endmsg', 'This offer has ended.'); c.prepend(p); $('[data-out]', c)?.remove(); } });
  $$('[data-glance] li[data-end]').forEach(li => { if (li.dataset.end < C.today()) li.remove(); });
  paintSaved();

  // ---------------------------------------------------------------- "Submit a free offer" and "Partner with us"
  const send = $('form[data-send]');
  if (send) {
    const kind = send.dataset.send, msg = $('#ffFormMsg'), btn = $('button[type=submit]', send); if (!live) btn.textContent = 'Review and email';
    $('#ffMode').textContent = live ? 'This form goes to a private review list. Nothing is published automatically.' : 'This form prepares an email to Habesha Hub. Nothing is sent until you press send in your email app.';
    const bad = (i, m) => { const e = $('#' + i.id + 'E'); i.toggleAttribute('aria-invalid', !!m); e.hidden = !m; e.textContent = m || ''; };
    const check = i => {
      const v = i.value.trim(); let m = '';
      if (i.required && !v) m = 'Please fill this in.';
      else if (v && i.minLength > 0 && v.length < i.minLength) m = 'Please write a little more.';
      else if (v && i.type === 'url') m = C.safeUrl(/^[\w.-]+\.\w+/.test(v) && !/:\/\//.test(v) ? (i.value = 'https://' + v) : v).error || '';
      else if (v && i.type === 'email' && !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(v)) m = 'Enter a valid email address, for example name@example.com.';
      if (i.name === 'ends' && v && send.elements.starts.value && v < send.elements.starts.value) m = 'The campaign ends before it starts. Please check the dates.';
      bad(i, m); return !m;
    };
    const fields = () => $$('input:not([type=checkbox]):not([tabindex]),select,textarea', send);
    fields().forEach(i => i.addEventListener('change', () => check(i)));
    send.addEventListener('submit', async e => {
      e.preventDefault(); const wrong = fields().filter(i => !check(i)); if (wrong.length) { msg.textContent = 'Please check the marked fields.'; wrong[0].focus(); return; }
      const data = {}; $$('[name]', send).forEach(i => { data[i.name] = i.type === 'checkbox' ? String(i.checked) : i.value.trim(); });
      if (!live) {
        if (data.website2) return; const lines = $$('[name]', send).filter(i => i.name !== 'website2' && data[i.name]).map(i => ($('label[for=' + i.id + '] span', send)?.dataset.name || i.name) + ': ' + data[i.name]);
        location.href = mail(kind === 'partner' ? 'Partnership request: ' + data.company : 'Free offer: ' + data.title, lines.join('\n')); msg.textContent = 'Your email app should open with your answers. Press send there to finish. If nothing opened, write to info@habeshahubusa.com.'; return;
      }
      btn.disabled = true; msg.textContent = 'Sending…';
      try { await call('rpc/' + (kind === 'partner' ? 'ff_submit_partner' : 'ff_submit_offer'), { p: data }); const ok = el('div', 'notice'); ok.tabIndex = -1; ok.append(el('h2', '', 'We received it. Thank you.'), el('p', '', kind === 'partner' ? 'A person will read your request and reply by email. Sending it does not create an agreement.' : 'A person will check the official page before anything is published.')); send.replaceWith(ok); ok.focus(); } catch (x) { msg.textContent = x.message; btn.disabled = false; }
    });
  }
})();
