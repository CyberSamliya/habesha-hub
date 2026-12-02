// Family Hub: email a live-session invitation to every member of every approved family.
//
// Called from the Family Hub admin area with the admin's own login:
//   POST /functions/v1/fh-invite-session   { "session_id": 12, "force": false }
// 1. Checks that the caller is a hub admin (public.fh_me with the caller's token).
// 2. Reads the session and the member list with the project's secret key
//    (public.fh_session_recipients can be called only with that key).
// 3. Sends one personal email per member through Brevo's API, from no-reply@habeshahubusa.com.
//    The email gives the time and links to the Family Hub; the join link itself stays on the
//    members-only page.
// Needs the Edge Function secret BREVO_API_KEY (Brevo > SMTP & API > API keys).

const SITE = 'https://habeshahubusa.com/family-hub.html#live';
const SENDER = { name: 'Habesha Hub Family Hub', email: 'no-reply@habeshahubusa.com' };
const DAILY_LIMIT = Number(Deno.env.get('BREVO_DAILY_LIMIT') || 300); // Brevo free plan
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const firstKey = (name: string) => { try { const v = JSON.parse(Deno.env.get(name) || '{}'); return v.default || Object.values(v)[0] || ''; } catch { return ''; } };
const esc = (s: string) => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return reply(405, { message: 'Use POST.' });

  const url = Deno.env.get('SUPABASE_URL')!;
  const publicKey = firstKey('SUPABASE_PUBLISHABLE_KEYS') || Deno.env.get('SUPABASE_ANON_KEY') || '';
  const secretKey = firstKey('SUPABASE_SECRET_KEYS');
  const legacyService = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const brevoKey = Deno.env.get('BREVO_API_KEY') || '';

  // 1. Only hub admins.
  const userAuth = req.headers.get('Authorization') || '';
  if (!/^Bearer\s+\S+/.test(userAuth)) return reply(401, { message: 'Please sign in as an admin.' });
  const meRes = await fetch(url + '/rest/v1/rpc/fh_me', { method: 'POST', headers: { apikey: publicKey, Authorization: userAuth, 'Content-Type': 'application/json' }, body: '{}' });
  const me = meRes.ok ? await meRes.json() : null;
  if (!me || me.is_admin !== true) return reply(403, { message: 'Only Family Hub admins can invite all families.' });

  let input: { session_id?: number; force?: boolean };
  try { input = await req.json(); } catch { return reply(400, { message: 'Send the session to invite to.' }); }
  const sid = Number(input.session_id);
  if (!Number.isInteger(sid) || sid < 1) return reply(400, { message: 'Send the session to invite to.' });
  if (!brevoKey) return reply(503, { code: 'not_configured', message: 'Email invitations are not switched on yet: the BREVO_API_KEY secret is missing in Supabase (Edge Functions > Secrets).' });

  // 2. Session and members, with the project's secret key.
  const admin = secretKey ? { apikey: secretKey } : { apikey: legacyService, Authorization: 'Bearer ' + legacyService };
  const sRes = await fetch(url + '/rest/v1/live_sessions?select=*&id=eq.' + sid, { headers: admin });
  const [s] = sRes.ok ? await sRes.json() : [];
  if (!s) return reply(404, { message: 'Session not found.' });
  if (s.cancelled) return reply(409, { message: 'This session is cancelled.' });
  if (new Date(s.starts_at).getTime() + s.duration_min * 60000 < Date.now()) return reply(409, { message: 'This session has already ended.' });
  if (s.invited_at && Date.now() - new Date(s.invited_at).getTime() < 10 * 60000 && !input.force) {
    return reply(409, { code: 'recently_invited', message: 'Everyone was invited to this session a few minutes ago.' });
  }
  const rRes = await fetch(url + '/rest/v1/rpc/fh_session_recipients', { method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' }, body: '{}' });
  if (!rRes.ok) return reply(500, { message: 'Could not read the member list.' });
  const people: { email: string; name: string }[] = await rRes.json();
  if (!people.length) return reply(200, { sent: 0, message: 'There are no members to invite yet.' });
  if (people.length > DAILY_LIMIT) {
    return reply(413, { code: 'over_limit', message: 'There are ' + people.length + ' members, more than the ' + DAILY_LIMIT + ' emails a day Brevo\'s free plan allows. Use the WhatsApp message instead, or upgrade Brevo.' });
  }

  // 3. The email.
  const start = new Date(s.starts_at);
  const fmt = (tz: string) => start.toLocaleString('en-US', { timeZone: tz, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  const times = [['US Eastern', fmt('America/New_York')], ['Ethiopia and Eritrea', fmt('Africa/Addis_Ababa')], ['Europe (Central)', fmt('Europe/Berlin')]];
  const kind = s.kind === 'broadcast' ? 'Live talk on YouTube' : 'Interactive class on Google Meet';
  const subject = 'Live session: ' + s.title + ' (' + start.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' }) + ')';
  const text = [
    'Selam,', '',
    'You are invited to a Family Hub live session:', '',
    s.title, kind + (s.teacher ? ', with ' + s.teacher : ''), s.duration_min + ' minutes', '',
    ...times.map(([l, t]) => l + ': ' + t), '',
    ...(s.description ? [s.description, ''] : []),
    'See the time where you live, add it to your calendar and join here (sign in first):', SITE, '',
    'Habesha Hub Family Hub'
  ].join('\n');
  const html = '<p>Selam,</p><p>You are invited to a Family Hub live session:</p>'
    + '<p><strong>' + esc(s.title) + '</strong><br>' + esc(kind) + (s.teacher ? ', with ' + esc(s.teacher) : '') + '<br>' + s.duration_min + ' minutes</p>'
    + '<p>' + times.map(([l, t]) => esc(l) + ': ' + esc(t)).join('<br>') + '</p>'
    + (s.description ? '<p>' + esc(s.description).replace(/\n/g, '<br>') + '</p>' : '')
    + '<p>See the time where you live, add it to your calendar and join on the Family Hub (sign in first):<br><a href="' + SITE + '">' + SITE + '</a></p>'
    + '<p>Habesha Hub Family Hub</p>';

  let sent = 0; const failed: string[] = [];
  for (let i = 0; i < people.length; i += 90) {
    const batch = people.slice(i, i + 90);
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: SENDER, subject, htmlContent: html, textContent: text, tags: ['family-hub-live-session'],
        messageVersions: batch.map(p => ({ to: [{ email: p.email, name: p.name || undefined }] }))
      })
    });
    if (res.ok) sent += batch.length;
    else failed.push((await res.text()).slice(0, 300));
  }
  if (sent) await fetch(url + '/rest/v1/rpc/fh_mark_session_invited', { method: 'POST', headers: { ...admin, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_id: sid, p_count: sent }) });
  if (!sent) return reply(502, { message: 'Brevo did not accept the emails: ' + (failed[0] || 'unknown error') });
  return reply(200, { sent, failed: people.length - sent });
});
