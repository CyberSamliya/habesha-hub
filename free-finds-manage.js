// Free Finds management page. Shows and changes only what supabase/free-finds.sql allows the signed-in person to.
// Everything typed by visitors is written with textContent, never as HTML.
(function () {
  'use strict';
  const C = window.HHFreeFinds, DB = window.HH_FF_DB || {}, KEY = 'hh-fh-session'; // same login as the Family Hub
  const $ = s => document.querySelector(s);
  const el = (t, props, ...kids) => { const n = document.createElement(t); for (const [k, v] of Object.entries(props || {})) { if (k === 'on') for (const [e, f] of Object.entries(v)) n.addEventListener(e, f); else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v); } n.append(...kids.filter(k => k != null)); return n; };
  const say = t => { $('#mStatus').textContent = t; };
  const snake = s => s.replace(/[A-Z]/g, c => '_' + c.toLowerCase()), camel = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.replace(/_([a-z])/g, (m, c) => c.toUpperCase()), v]));
  let session = null, dash = null, offers = [], role = '';
  try { session = JSON.parse(localStorage.getItem(KEY)); } catch (e) { session = null; }

  // ---------------------------------------------------------------- login and requests
  async function raw(path, o = {}) {
    const r = await fetch(DB.url + path, { method: o.method || 'GET', headers: Object.assign({ apikey: DB.key }, o.token ? { Authorization: 'Bearer ' + o.token } : {}, o.body ? { 'Content-Type': 'application/json' } : {}, o.headers), body: o.body ? JSON.stringify(o.body) : undefined });
    const b = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) throw Object.assign(new Error((b && (b.message || b.msg || b.error_description)) || 'The request failed (' + r.status + ').'), { status: r.status });
    return b;
  }
  function keep(s) { session = { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600), user: s.user ? { id: s.user.id, email: s.user.email, meta: s.user.user_metadata || {} } : session && session.user }; try { localStorage.setItem(KEY, JSON.stringify(session)); } catch (e) { /* this visit only */ } }
  let renewing = null;
  async function token() {
    if (session.expires_at * 1000 - Date.now() > 60000) return session.access_token;
    renewing = renewing || raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh_token } }).then(keep).finally(() => { renewing = null; });
    await renewing; return session.access_token;
  }
  const api = async (path, o = {}) => raw('/rest/v1/' + path, Object.assign({}, o, { token: await token() }));
  const q = encodeURIComponent;
  const patch = async (table, key, id, body) => { const r = await api(`${table}?${key}=eq.${q(id)}`, { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }); if (!r.length) throw new Error('Nothing was changed. You may not have permission.'); return r[0]; };
  const add = (table, body, prefer) => api(table, { method: 'POST', body, headers: { Prefer: prefer || 'return=minimal' } });
  const run = (msg, fn) => async e => { const b = e && e.currentTarget; if (b) b.disabled = true; try { const r = await fn(); if (r === false) return; await refresh(); say(msg); await show(); } catch (x) { say(x.message); } finally { if (b) b.disabled = false; } };

  const btn = (t, fn, cls) => el('button', { type: 'button', className: cls || '', textContent: t, on: { click: fn } });
  const link = u => { const s = C.safeUrl(u); return s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer nofollow', textContent: u }) : el('span', { className: 'm-bad', textContent: u + ' (unsafe link)' }); };
  const dl = rows => el('dl', { className: 'ff-facts' }, ...rows.filter(r => r[1] != null && r[1] !== '').map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', {}, v instanceof Node ? v : String(v)))));
  const table = (heads, rows) => el('div', { className: 'm-scroll', tabIndex: 0, role: 'region', 'aria-label': 'Table' }, el('table', {}, el('thead', {}, el('tr', {}, ...heads.map(h => el('th', { scope: 'col', textContent: h })))), el('tbody', {}, ...rows.map(r => el('tr', {}, ...r.map(c => el('td', {}, c instanceof Node ? c : String(c ?? '')))))))); 
  const when = s => s ? new Date(s).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  function dialog(title, ...kids) { const d = el('dialog', { className: 'ff-dialog', 'aria-label': title }, el('h2', { textContent: title }), btn('Close', () => d.close(), 'ff-x'), ...kids); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); return d; }

  async function refresh() {
    dash = await api('rpc/ff_dashboard', { method: 'POST', body: { p_days: Number(sessionStorage.getItem('ffm-days')) || 30 } }); role = dash.role;
    offers = (await api('ff_offers?select=*&order=updated_at.desc&limit=2000')).map(camel);
    $('#nSub').textContent = dash.submissions || ''; $('#nPar').textContent = dash.partners || ''; $('#nRep').textContent = dash.reports || '';
  }

  // ---------------------------------------------------------------- offer editor
  const FIELDS = [['id', 'Short name for the link'], ['title', 'Title'], ['provider', 'Provider'], ['url', 'Official page'], ['termsUrl', 'Terms page'], ['category', 'Category', Object.entries(C.CATEGORIES).map(([k, v]) => [k, v.label])], ['classification', 'Label', Object.entries(C.CLASSES).map(([k, v]) => [k, v.label])], ['summary', 'Summary', 'area'], ['costNote', 'Cost note'], ['shippingFee', 'Shipping fee in dollars', 'num'], ['purchaseRequired', 'Purchase needed', 'tri'], ['subscriptionRequired', 'Subscription needed', 'tri'], ['cardRequired', 'Payment card needed', 'tri'], ['registrationRequired', 'Sign-up needed', 'tri'], ['eligibility', 'Who can get it', 'area'], ['scope', 'Reach', [['nationwide', 'Nationwide'], ['state', 'State'], ['local', 'Local']]], ['states', 'States, such as OH KY'], ['city', 'City'], ['metro', 'Metro area'], ['mode', 'How', [['', 'Not stated'], ['online', 'Online'], ['mail', 'By mail'], ['in-person', 'In person']]], ['endDate', 'Ends', 'date'], ['dataCollected', 'Information they ask for'], ['risk', 'Risk', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High: cannot be published']]], ['verifiedDate', 'Last checked', 'date'], ['evidence', 'What on the official page confirms it', 'area'], ['family', 'For families', 'bool'], ['recurring', 'Ongoing or repeating', 'bool'], ['sponsored', 'Sponsored (paid)', 'bool'], ['affiliate', 'Paid link (affiliate)', 'bool'], ['featured', 'Feature this offer', 'bool']];
  const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  async function edit(o, from) {
    const isNew = !o || !offers.some(x => x.id === o.id); o = Object.assign({ classification: 'free', scope: 'nationwide', risk: 'medium', category: 'samples', states: [], status: 'draft' }, o);
    const note = isNew ? {} : (await api('ff_offer_notes?offer_id=eq.' + q(o.id)))[0] || {}, history = isNew ? [] : await api('ff_verifications?order=checked_at.desc&limit=20&offer_id=eq.' + q(o.id));
    const f = el('form', { className: 'ff-form', noValidate: true });
    FIELDS.forEach(([k, label, type]) => {
      const id = 'e-' + k, v = o[k]; let i;
      if (type === 'bool') { f.append(el('label', { className: 'ff-check' }, el('input', { type: 'checkbox', name: k, checked: !!v }), el('span', { textContent: label }))); return; }
      if (type === 'tri') i = el('select', {}, ...[['', 'Not stated'], ['true', 'Yes'], ['false', 'No']].map(([a, b]) => el('option', { value: a, textContent: b })));
      else if (Array.isArray(type)) i = el('select', {}, ...type.map(([a, b]) => el('option', { value: a, textContent: b })));
      else i = type === 'area' ? el('textarea', { rows: 3 }) : el('input', { type: type === 'date' ? 'date' : 'text' });
      i.id = id; i.name = k; i.value = v == null ? '' : Array.isArray(v) ? v.join(' ') : String(v); if (k === 'id' && !isNew) i.readOnly = true;
      f.append(el('div', { className: 'ff-field' + (type === 'area' ? ' ff-wide' : '') }, el('label', { htmlFor: id }, el('span', { textContent: label })), i));
    });
    const notes = el('textarea', { id: 'e-notes', rows: 3, maxLength: 4000, value: note.notes || '' }), out = el('div', { className: 'ff-wide', role: 'status' });
    f.append(el('div', { className: 'ff-field ff-wide' }, el('label', { htmlFor: 'e-notes' }, el('span', { textContent: 'Internal notes (never public)' })), notes), out);
    const read = () => { const r = {}; FIELDS.forEach(([k, , t]) => { const i = f.elements[k], v = i.type === 'checkbox' ? i.checked : i.value.trim(); r[k] = t === 'bool' ? v : v === '' ? null : t === 'tri' ? v === 'true' : t === 'num' ? Number(v.replace('$', '')) : k === 'states' ? v.toUpperCase().split(/[\s,;]+/).filter(Boolean) : v; }); r.states = r.states || []; if (!r.id) f.elements.id.value = r.id = slug(r.title); return r; };
    const save = status => async e => {
      const r = read(), v = C.validate(r), s = C.screen(r), dup = C.duplicates(r, offers), list = [];
      if (isNew && offers.some(x => x.id === r.id)) v.errors.push('id: another offer already uses this short name.');
      const hard = v.errors.filter(x => status === 'published' || !/^(verifiedDate|risk)/.test(x)); hard.forEach(x => list.push(['m-bad', x])); s.flags.forEach(x => list.push(['m-warn', 'Look again: ' + x.reason])); dup.forEach(x => list.push(['m-warn', x.reason + ' as "' + x.title + '".'])); v.warnings.forEach(x => list.push(['m-warn', x]));
      out.replaceChildren(...list.map(([c, t]) => el('p', { className: c, textContent: t }))); if (hard.length) return;
      if (status === 'published' && (s.level === 'high' || dup.length) && f.dataset.ok !== JSON.stringify(r)) { f.dataset.ok = JSON.stringify(r); out.append(el('p', { className: 'm-bad', textContent: 'Read the warnings above. Press "Publish" again only if you have checked them.' })); return; }
      e.target.disabled = true;
      try {
        const row = Object.fromEntries(Object.entries(r).map(([k, x]) => [snake(k), x])); row.status = status || o.status; delete row.added_date;
        if (isNew) await add('ff_offers', row); else { delete row.id; await patch('ff_offers', 'id', o.id, row); }
        if (notes.value !== (note.notes || '')) await add('ff_offer_notes?on_conflict=offer_id', { offer_id: r.id, notes: notes.value }, 'resolution=merge-duplicates,return=minimal');
        if (status === 'published' || r.verifiedDate !== o.verifiedDate) await add('ff_verifications', { offer_id: r.id, result: 'confirmed', note: status === 'published' ? 'Published' : 'Date updated' });
        if (from) await patch('ff_submissions', 'id', from, { status: 'approved' });
        d.close(); await refresh(); say('Saved: ' + r.title); await show();
      } catch (x) { out.append(el('p', { className: 'm-bad', textContent: x.message })); e.target.disabled = false; }
    };
    const bar = el('div', { className: 'ff-wide ff-cta' }, btn('Save', save(isNew ? 'draft' : null), 'btn secondary'), btn('Publish', save('published'), 'btn primary')); f.append(bar); f.addEventListener('submit', e => e.preventDefault());
    const d = dialog(isNew ? 'New offer' : 'Edit offer', f, history.length ? el('section', {}, el('h3', { textContent: 'Verification history' }), ...history.map(h => el('p', { textContent: when(h.checked_at) + ': ' + h.result + (h.note ? '. ' + h.note : '') }))) : null);
  }
  const verify = (o, result) => run(result === 'confirmed' ? 'Checked today: ' + o.title : 'Archived: ' + o.title, async () => {
    if (result === 'confirmed') await patch('ff_offers', 'id', o.id, { verified_date: dash.today }); else await patch('ff_offers', 'id', o.id, { status: 'archived' });
    await add('ff_verifications', { offer_id: o.id, result });
  });

  // ---------------------------------------------------------------- views
  const VIEWS = {
    overview() {
      const t = dash.totals, n = [['Active offers', dash.active], ['Checked in the last 30 days', dash.verified_recent], ['Past their end date', dash.expired], ['Drafts and pending', dash.waiting], ['Submissions to review', dash.submissions], ['Partner requests', dash.partners], ['Approved partners', dash.partners_approved], ['Open issue reports', dash.reports], ['Offers reported as costly or suspicious', dash.flagged]];
      const c = [['Visits', t.visit], ['New visitors', t['new-visitor']], ['Returning visitors', t.returning], ['Offer pages opened', t.view], ['Clicks to providers', t.out], ['Shares', t.share], ['Saves', t.save], ['Clicks to other Habesha Hub pages', t['hub-link']]];
      const nums = r => el('dl', { className: 'm-nums' }, ...r.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v || 0 }))));
      const days = el('select', { id: 'days', on: { change: run('Updated.', () => { sessionStorage.setItem('ffm-days', days.value); }) } }, ...[7, 30, 90, 365].map(x => el('option', { value: x, textContent: 'Last ' + x + ' days' }))); days.value = sessionStorage.getItem('ffm-days') || 30;
      const name = id => (offers.find(o => o.id === id) || { title: id }).title, top = e => dash.top.filter(x => x.event === e).slice(0, 8).map(x => [name(x.item), x.n]);
      const due = offers.filter(o => o.status === 'published' && (C.lifecycle(o).recheckDue || C.lifecycle(o).endingSoon) && !C.lifecycle(o).expired);
      return [el('h2', { textContent: 'Overview' }), nums(n), el('h2', { textContent: 'Visits and clicks' }), el('div', { className: 'm-bar' }, el('label', { htmlFor: 'days', textContent: 'Period' }), days), nums(c), chart(dash.days.filter(x => x.event === 'visit'), Number(days.value)),
        el('p', { className: 'ff-hint', textContent: 'Counts are anonymous daily totals. "New" and "returning" depend on the browser remembering a visit, so they are estimates. Visitors who ask not to be tracked are not counted. Clicks are not completed claims.' }),
        el('div', { className: 'ff-two' }, el('section', {}, el('h3', { textContent: 'Most clicked' }), table(['Offer', 'Clicks'], top('out'))), el('section', {}, el('h3', { textContent: 'Most shared' }), table(['Offer', 'Shares'], top('share'))), el('section', {}, el('h3', { textContent: 'Where visits come from' }), table(['Source', 'Visits'], dash.sources.map(x => [x.source || 'not known', x.n]))), el('section', {}, el('h3', { textContent: 'Check these next' }), table(['Offer', 'Why'], due.slice(0, 12).map(o => [btn(o.title, () => edit(o), 'ff-link'), C.lifecycle(o).recheckDue ? 'Last checked ' + (C.fmtDate(o.verifiedDate) || 'never') : 'Ends ' + C.fmtDate(o.endDate)]))))];
    },
    offers() {
      const s = el('input', { type: 'search', id: 'oq', placeholder: 'Title or provider' }), st = el('select', { id: 'os' }, ...[['', 'All'], ['published', 'Published'], ['draft', 'Draft'], ['pending', 'Pending'], ['expired', 'Past end date'], ['recheck', 'Needs a check'], ['rejected', 'Rejected'], ['archived', 'Archived']].map(([a, b]) => el('option', { value: a, textContent: b }))), box = el('div');
      const draw = () => {
        const w = s.value.toLowerCase(), v = st.value, list = offers.filter(o => (!w || (o.title + ' ' + o.provider).toLowerCase().includes(w)) && (!v || (v === 'expired' ? C.lifecycle(o).expired : v === 'recheck' ? o.status === 'published' && C.lifecycle(o).recheckDue : o.status === v)));
        box.replaceChildren(el('p', { textContent: list.length + ' offers' }), table(['Offer', 'Label', 'Status', 'Last checked', 'Ends', 'Actions'], list.slice(0, 200).map(o => { const x = C.screen(o), dup = C.duplicates(o, offers); const acts = el('div', { className: 'm-acts' }, btn('Edit', () => edit(o)), o.status === 'published' ? btn('Checked today', verify(o, 'confirmed')) : null, o.status === 'published' ? btn('Archive', verify(o, 'ended')) : null, ['draft', 'pending'].includes(o.status) ? btn('Reject', run('Rejected.', () => patch('ff_offers', 'id', o.id, { status: 'rejected' }))) : null, btn(o.featured ? 'Stop featuring' : 'Feature', run('Updated.', () => patch('ff_offers', 'id', o.id, { featured: !o.featured }))), role === 'admin' && o.status !== 'published' ? btn('Delete', run('Deleted.', () => confirmIt('Delete "' + o.title + '" for good?').then(y => y ? api('ff_offers?id=eq.' + q(o.id), { method: 'DELETE' }) : false))) : null);
          return [el('div', {}, el('strong', { textContent: o.title }), el('br'), o.provider, el('br'), link(o.url), x.level !== 'none' && x.level !== 'low' ? el('p', { className: 'm-warn', textContent: x.flags.map(f => f.reason).join(' ') }) : null, dup.length ? el('p', { className: 'm-warn', textContent: 'Possible duplicate: ' + dup[0].title }) : null), (C.CLASSES[o.classification] || {}).label, o.status + (o.featured ? ', featured' : ''), C.fmtDate(o.verifiedDate), C.fmtDate(o.endDate), acts]; })));
      };
      s.addEventListener('input', draw); st.addEventListener('change', draw); draw();
      return [el('h2', { textContent: 'Offers' }), el('div', { className: 'm-bar' }, el('label', { htmlFor: 'oq', textContent: 'Search' }), s, el('label', { htmlFor: 'os', textContent: 'Status' }), st, btn('Add an offer', () => edit(null), 'btn primary')), box];
    },
    async submissions() {
      const rows = await api('ff_submissions?order=created_at.desc&limit=200');
      return [el('h2', { textContent: 'Submissions' }), rows.length ? null : el('p', { textContent: 'No submissions yet. They arrive from the "Submit a Free Offer" page.' }), ...rows.map(s => { const x = C.screen(Object.assign({}, s, { summary: s.description })), dup = C.duplicates(Object.assign({}, s, { id: '-' }), offers); return el('div', { className: 'm-item' }, el('h3', { textContent: s.title }), el('p', { textContent: s.status + ', ' + when(s.created_at) }), dl([['Provider', s.provider], ['Link', link(s.url)], ['Category', (C.CATEGORIES[s.category] || {}).label], ['What people get', s.description], ['Conditions', s.conditions], ['Where', s.place], ['Ends', s.end_date], ['Email', s.contact_email]]), ...x.flags.map(f => el('p', { className: f.level === 'high' ? 'm-bad' : 'm-warn', textContent: f.reason })), ...dup.map(d => el('p', { className: 'm-warn', textContent: 'Possible duplicate: ' + d.title })),
        el('div', { className: 'm-acts' }, btn('Turn into an offer', () => edit({ id: slug(s.title), title: s.title, provider: s.provider, url: s.url, category: s.category, summary: s.description.slice(0, 400), costNote: (s.conditions || '').slice(0, 200) || null, endDate: s.end_date }, s.id)), ...['reviewing', 'rejected', 'spam'].filter(v => v !== s.status).map(v => btn('Mark as ' + v, run('Updated.', () => patch('ff_submissions', 'id', s.id, { status: v })))))); })];
    },
    async partners() {
      const rows = await api('ff_partner_requests?order=created_at.desc&limit=200');
      return [el('h2', { textContent: 'Partner requests' }), rows.length ? null : el('p', { textContent: 'No partner requests yet. They arrive from the "Partner With Habesha Hub USA" page.' }), ...rows.map(p => { const n = el('textarea', { rows: 2, value: p.reviewer_notes, maxLength: 2000, 'aria-label': 'Notes about ' + p.company }); return el('div', { className: 'm-item' }, el('h3', { textContent: p.company }), el('p', { textContent: p.status + ', ' + when(p.created_at) }), dl([['Website', link(p.website)], ['Contact', [p.contact_name, p.contact_email, p.contact_phone].filter(Boolean).join(', ')], ['Partnership', p.partner_type], ['Promotion', p.promotion_type], ['Product or service', p.description], ['Quantity', p.quantity], ['Where', p.coverage], ['Who', p.eligibility], ['Dates', [p.starts, p.ends].filter(Boolean).join(' to ')], ['Shipping', p.shipping], ['Terms', p.terms], ['Materials', p.assets_url ? link(p.assets_url) : ''], ['May use materials', p.assets_permission ? 'Yes' : 'No']]), n, el('div', { className: 'm-acts' }, btn('Save notes', run('Notes saved.', () => patch('ff_partner_requests', 'id', p.id, { reviewer_notes: n.value }))), ...['contacted', 'approved', 'declined', 'spam'].filter(v => v !== p.status).map(v => btn('Mark as ' + v, run('Updated.', () => patch('ff_partner_requests', 'id', p.id, { status: v })))))); })];
    },
    async reports() {
      const rows = await api('ff_reports?order=created_at.desc&limit=300');
      return [el('h2', { textContent: 'Issue reports' }), rows.length ? table(['Offer', 'Problem', 'Details', 'When', 'Status', 'Actions'], rows.map(r => { const o = offers.find(x => x.id === r.offer_id); return [o ? btn(o.title, () => edit(o), 'ff-link') : r.offer_id, r.reason, r.details, when(r.created_at), r.status, el('div', { className: 'm-acts' }, ...['resolved', 'dismissed'].filter(v => v !== r.status).map(v => btn('Mark ' + v, run('Updated.', () => patch('ff_reports', 'id', r.id, { status: v })))))]; })) : el('p', { textContent: 'No reports. Visitors can report a problem from any offer.' })];
    },
    async sources() {
      const rows = await api('ff_sources?order=name'), f = el('form', { className: 'ff-form' });
      const i = (k, l, o) => { const n = o ? el('select', { id: 's-' + k, name: k }, ...o.map(v => el('option', { value: v, textContent: v }))) : el('input', { id: 's-' + k, name: k }); f.append(el('div', { className: 'ff-field' }, el('label', { htmlFor: 's-' + k }, el('span', { textContent: l })), n)); };
      i('name', 'Name'); i('website', 'Website'); i('kind', 'How we get offers', ['manual', 'rss', 'api', 'affiliate', 'newsletter', 'partner']); i('feed_url', 'Feed address'); i('permission', 'Why we may use it, with a link to the terms'); i('reliability', 'Reliability', ['unrated', 'high', 'medium', 'low', 'blocked']);
      f.append(el('div', { className: 'ff-wide' }, el('button', { type: 'submit', className: 'btn primary', textContent: 'Add source' }))); f.addEventListener('submit', e => { e.preventDefault(); const b = Object.fromEntries(new FormData(f)); if (!b.feed_url) delete b.feed_url; run('Source added.', () => add('ff_sources', b))(); });
      return [el('h2', { textContent: 'Sources' }), table(['Source', 'Type', 'Permission', 'Reliability', 'Last reviewed', 'Actions'], rows.map(s => { const r = el('select', { 'aria-label': 'Reliability of ' + s.name, on: { change: run('Updated.', () => patch('ff_sources', 'id', s.id, { reliability: r.value })) } }, ...['unrated', 'high', 'medium', 'low', 'blocked'].map(v => el('option', { value: v, textContent: v }))); r.value = s.reliability; return [el('div', {}, s.name, el('br'), link(s.website)), s.kind, s.permission, r, s.last_reviewed, el('div', { className: 'm-acts' }, btn('Reviewed today', run('Updated.', () => patch('ff_sources', 'id', s.id, { last_reviewed: dash.today }))))]; })), el('h3', { textContent: 'Add a source' }), f];
    },
    import() {
      const file = el('input', { type: 'file', id: 'csv', accept: '.csv,text/csv' }), out = el('div', { role: 'status' });
      file.addEventListener('change', async () => {
        const f = file.files[0]; if (!f) return; if (f.size > 2e6) { out.textContent = 'The file is larger than 2 MB.'; return; }
        preview(C.fromCSV(await f.text()));
      });
      const preview = r => {
        if (r.error) { out.replaceChildren(el('p', { className: 'm-bad', textContent: r.error })); return; }
        const good = r.items.filter(i => !i.errors.length), fresh = good.filter(i => !offers.some(o => o.id === i.offer.id));
        out.replaceChildren(el('p', { textContent: `${good.length} of ${r.items.length} rows pass the checks. ${fresh.length} are new. ${good.length - fresh.length} already exist and are skipped.` }), table(['Row', 'Offer', 'Problems', 'Notes'], r.items.map(i => [i.row, i.offer.title || i.offer.id, el('span', { className: 'm-bad', textContent: i.errors.join(' ') }), i.warnings.concat(C.duplicates(i.offer, offers).map(d => 'Possible duplicate of ' + d.title)).join(' ')])),
          fresh.length ? btn('Import ' + fresh.length + ' as drafts', run('Imported as drafts. Publish each one after you check it.', () => add('ff_offers', fresh.map(i => Object.assign(Object.fromEntries(C.COLUMNS.filter(k => k !== 'addedDate').map(k => [snake(k), i.offer[k] ?? (['family', 'recurring', 'sponsored', 'affiliate'].includes(k) ? false : k === 'risk' ? 'medium' : null)])), { status: 'draft' })))), 'btn primary') : null);
      };
      const save = (name, text) => { const u = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv' })), a = el('a', { href: u, download: name }); a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
      const exp = (n, t) => async () => { const rows = await api(t + '?order=created_at.desc&limit=5000'); if (!rows.length) { say('There is nothing to export yet.'); return; } save(n + '-' + dash.today + '.csv', C.toCSV(rows, Object.keys(rows[0]))); };
      return [el('h2', { textContent: 'Import offers' }), el('p', { textContent: 'Choose a CSV file with the same columns as the export. Every row is checked first, and rows come in as drafts, never published.' }), el('div', { className: 'm-bar' }, el('label', { htmlFor: 'csv', textContent: 'CSV file' }), file, btn('Load the offers built into the site', () => preview({ items: (window.HH_FREE_FINDS || []).map((o, i) => { const x = Object.assign({ states: [] }, o), v = C.validate(x); return { row: i + 1, offer: x, errors: v.errors, warnings: v.warnings }; }) }), 'btn secondary')), out,
        el('h2', { textContent: 'Export' }), el('div', { className: 'ff-cta' }, btn('Offers', () => save('free-finds-offers-' + dash.today + '.csv', C.toCSV(offers)), 'btn secondary'), btn('Submissions', exp('free-finds-submissions', 'ff_submissions'), 'btn secondary'), btn('Partner requests', exp('free-finds-partners', 'ff_partner_requests'), 'btn secondary')), el('p', { className: 'ff-hint', textContent: 'Partner and submission files contain contact details. Store them privately.' })];
    },
    async audit() { const rows = await api('ff_audit?order=at.desc&limit=300'); return [el('h2', { textContent: 'Audit log' }), el('p', { textContent: 'The last 300 changes. This log cannot be edited here.' }), table(['When', 'Who', 'What', 'Record', 'Changed'], rows.map(r => [when(r.at), r.actor === session.user?.id ? 'You' : r.actor ? r.actor.slice(0, 8) : 'System', r.action + ' ' + r.tbl.replace('ff_', ''), r.row_id, Object.entries(r.changed).map(([k, v]) => Array.isArray(v) ? k + ': ' + JSON.stringify(v[0]) + ' to ' + JSON.stringify(v[1]) : k).join('; ').slice(0, 400)]))]; }
  };
  function chart(rows, days) {
    if (!rows.length) return el('p', { textContent: 'No visits counted in this period yet.' });
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), W = 900, H = 170, max = Math.max(...rows.map(r => r.n)), map = new Map(rows.map(r => [r.day, r.n])), bw = W / days, end = Date.parse(dash.today + 'T00:00:00Z');
    s.setAttribute('viewBox', `0 0 ${W} ${H + 20}`); s.setAttribute('class', 'm-chart'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', `Visits per day. Highest day: ${max}.`);
    for (let i = 0; i < days; i++) { const d = new Date(end - (days - 1 - i) * 864e5).toISOString().slice(0, 10), n = map.get(d) || 0; if (!n) continue; const r = document.createElementNS(NS, 'rect'), h = n / max * (H - 16); r.setAttribute('x', i * bw + bw * .12); r.setAttribute('y', H - h); r.setAttribute('width', bw * .76); r.setAttribute('height', h); const t = document.createElementNS(NS, 'title'); t.textContent = C.fmtDate(d) + ': ' + n; r.append(t); s.append(r); }
    [[0, new Date(end - (days - 1) * 864e5).toISOString().slice(0, 10), 'start'], [W, dash.today, 'end']].forEach(([x, d, a]) => { const t = document.createElementNS(NS, 'text'); t.setAttribute('x', x); t.setAttribute('y', H + 15); t.setAttribute('text-anchor', a); t.textContent = C.fmtDate(d); s.append(t); });
    return s;
  }
  const confirmIt = text => new Promise(ok => { let a = false; const d = dialog('Please confirm', el('p', { textContent: text }), btn('Yes, delete', () => { a = true; d.close(); }, 'btn primary')); d.addEventListener('close', () => ok(a)); });
  async function show() {
    const k = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'overview';
    document.querySelectorAll('#mTabs a').forEach(a => a.getAttribute('href') === '#' + k ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    try { $('#mView').replaceChildren(...(await VIEWS[k]()).filter(Boolean)); } catch (e) { say(e.message); }
  }
  async function start() {
    if (!(DB.enabled && DB.url && DB.key)) { $('#mOff').hidden = false; say(''); return; }
    if (!session || !session.access_token) { $('#mLogin').hidden = false; $('#mApp').hidden = true; say(''); return; }
    try { await refresh(); $('#mLogin').hidden = true; $('#mApp').hidden = false; say(''); await show(); }
    catch (e) { $('#mLogin').hidden = false; $('#mApp').hidden = true; say(/staff only/.test(e.message) ? 'This account is not on the Free Finds staff list. Ask an admin to add it, or sign in with another account.' : e.status === 400 || e.status === 401 ? 'Please sign in again.' : e.message); }
  }
  $('#loginForm').addEventListener('submit', async e => { e.preventDefault(); say('Signing in…'); try { keep(await raw('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: $('#lEmail').value.trim(), password: $('#lPass').value } })); $('#lPass').value = ''; await start(); } catch (x) { say(x.message); } });
  $('#mOut').addEventListener('click', async () => { try { await raw('/auth/v1/logout?scope=local', { method: 'POST', token: await token() }); } catch (e) { /* already signed out */ } session = null; try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } location.hash = ''; start(); });
  addEventListener('hashchange', () => { if (!$('#mApp').hidden) show(); });
  start();
})();
