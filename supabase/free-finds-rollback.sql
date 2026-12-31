-- Removes everything supabase/free-finds.sql added. Deletes all Free Finds data: export offers, submissions and
-- partner requests from the management page first. No other part of the database is touched.
drop function if exists public.ff_submit_offer(jsonb), public.ff_submit_partner(jsonb), public.ff_report_issue(text, text, text), public.ff_track(text, text, text), public.ff_dashboard(int);
drop table if exists public.ff_audit, public.ff_daily, public.ff_reports, public.ff_partner_requests, public.ff_submissions, public.ff_verifications, public.ff_offer_notes, public.ff_offers, public.ff_sources, public.ff_staff cascade;
drop table if exists app_private.ff_rate, app_private.ff_salt;
drop function if exists app_private.ff_log(), app_private.ff_offer_guard(), app_private.ff_limit(text, int, int), app_private.ff_field(jsonb, text, text, int, int), app_private.ff_email(text, boolean), app_private.ff_url_ok(text), app_private.ff_role(), app_private.ff_today();
revoke usage on schema app_private from anon;
