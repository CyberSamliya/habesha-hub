# Deployment and rollback procedures

Written 2026-12-03. On 2026-12-04 the owner asked for the branch `feature/health-wellness-center` to be merged
into `main`, which publishes My Health (section 3); the rollback steps in section 6 apply from then on. Later
that day section 1 was corrected: the site's 404 rules and security headers had never been in effect. No paid
service is needed for any step below.

## 1. How the site is deployed today

- The Netlify project `habesha-hub` serves https://habeshahubusa.com. **Netlify publishes the `main` branch to
  production automatically.** The production deploy of 2026-12-03 came from merging pull request #12 into
  `main`, so merging is the same as publishing.
- The pages are generated on a computer with `node build-pages.js` and committed; the automated checks reject
  a change whose generated pages are out of date. Netlify also runs a short build of its own, set in the
  Netlify dashboard rather than in the repository. A commit of 2026-11-16 (`5953b89`) recorded that this build
  publishes its own output: it rewrites the old GitHub Pages address in the top-level pages and does not apply
  the repository's `_redirects` and `_headers`. Every deploy reports the same 4 redirect rules and 1 header rule
  of its own (below).
- Because of that build, the copies of `_redirects` and `_headers` in the repository were never applied. Since
  2026-12-04 (pull request #15) the same rules live in `netlify.toml`, which Netlify reads at the start of every
  build: the 404 page for maintainer folders such as `/tools/*`, `/docs/health/*` and
  `/supabase/health-phase1.sql`, the move of old `/listing?id=` addresses to the place pages, and the security
  headers. `_redirects` and `_headers` now hold only a note. `tools/test-netlify-config.mjs` reads
  `netlify.toml` with Netlify's own parsers on every push.
- GitHub Actions runs "Validate website" (data checks, page build check, all test suites including My Health)
  and "Public data security" on every push and pull request. They only block a merge if branch protection on
  `main` requires them; turning that on is recommended ([PRODUCTION-READINESS.md](PRODUCTION-READINESS.md)).
- GitHub Pages publishes only the `docs/` folder's "Habesha Hub has moved" page. `docs/_config.yml` (new on
  this branch) keeps the planning documents in `docs/health/` from being published as web pages; they remain
  readable on GitHub because the repository is public.

**Found on 2026-12-04: the 404 rules and security headers were not in effect.** After the second release that
day, the owner opened `https://habeshahubusa.com/docs/health/README.md`, and the document showed instead of
the 404 page. Netlify's own records explain it:

- Every deploy checked, from 2026-11-03 to 2026-12-04 (the previews of pull requests #5 to #14 and the two
  production deploys of 2026-12-04), reported "4 redirect rules processed" and "1 header rule processed",
  whatever the repository's files held. One of them had no `_headers` file in the repository at all.
- The request logs showed `/docs/health/README.md` served with status 200 after the latest production deploy.
  All 33 requests for old `/listing?id=` addresses in the logs answered 200 instead of moving to the place
  page; the move written in `places.js`, which runs in the browser, is what took visitors there.
- Netlify's open-source parsers read the repository's `_redirects` (18 rules) and `_headers` (2 blocks)
  without errors, so the files themselves were not the problem. Their mixed line endings were harmless.

This affects the whole site, not only My Health. Maintainer files could be downloaded from the website: only
`/docs/health/README.md` appears in the logs, but `/tools/*`, `/workflows/*` and `/supabase/health-phase1.sql`
were most likely served too. None of them holds personal data, and all of them are public on GitHub anyway.
The security headers are probably missing on every page. That could not be checked directly, because requests
to the live site from the build environment were not permitted.

**Before relying on the fix,** open a pull request so that Netlify builds a preview (section 2, B), then check
that:

1. The preview's deploy summary reports more than 4 redirect rules and 1 header rule. The same counts appear on
   the pull request itself, as Netlify's "Redirect rules" and "Header rules" checks. If nothing overlaps, expect
   22 and 2: the 18 redirect rules and 1 header block in `netlify.toml`, plus the 4 and 1 that the dashboard
   build adds.
2. `/docs/health/README.md` on the preview shows the 404 page, and the browser's developer tools (Network tab)
   show `X-Frame-Options: DENY` among the response headers.

If the counts stay at 4 and 1, the build settings in the Netlify dashboard are needed to go further (Project
configuration, Build & deploy, Build settings: base directory, build command and publish directory; menu names
may differ slightly).

**Checked on 2026-12-04, on the preview of pull request #15:** Netlify reported 22 redirect rules and 2 header
rules, and the owner saw the 404 page at `/docs/health/README.md`. That page had lost its styles and menu at
nested addresses; this was fixed before the merge ([TEST-RESULTS.md](TEST-RESULTS.md), section 3). Pull
request #15 was merged and published at 17:53 the same day, and the production deploy also reported 22 redirect
rules and 2 header rules. The response headers themselves were not checked: Netlify's records do not include
them, and requests to the site from the build environment are not permitted. Check them in the browser's
developer tools (section 5).

## 2. Staging

There are three ways to try the staging version. None of them changes production. Use **made-up data only**:
anyone who has a preview link can open it.

### A. On your own computer (no accounts needed)

```bash
git fetch origin feature/health-wellness-center
git checkout feature/health-wellness-center
python3 -m http.server 8080          # or: npx serve -l 8080 .
```

Open http://localhost:8080/my-health.html. The page's own Content Security Policy (in the page) applies
here too, but the rules in `netlify.toml` do not, because those are Netlify features. The automated browser
test uses the same kind of local server.

### B. A Netlify Deploy Preview (best for trying it on phones)

Open a pull request from `feature/health-wellness-center` to `main`; a draft pull request is enough. If
Deploy Previews are on (Netlify's default for projects linked to GitHub; the setting could not be read from
here), Netlify posts a link like `https://deploy-preview-<number>--habesha-hub.netlify.app/my-health.html` on
the pull request. Opening a pull request does not merge or publish anything. Previews apply `netlify.toml`
like production, so a preview is where its rules can be confirmed before a merge (section 1). Each new push to
the branch updates the preview.

### C. A branch deploy

In Netlify: Project configuration, Build & deploy, Continuous deployment, Branches and deploy contexts, Branch
deploys, then add `feature/health-wellness-center` (menu names may differ slightly). The branch then gets its
own address, like `https://feature-health-wellness-center--habesha-hub.netlify.app/my-health.html`.

Until the owner decides on search listing, `my-health.html` carries `noindex,nofollow` and is not in
`sitemap.xml`, so search engines are asked not to list it. Each preview address is its own website to the browser, so entries saved there
never mix with entries on habeshahubusa.com.

## 3. Approval gates

| Gate | Who | What must be true before going on |
|---|---|---|
| G1. Staging review | Owner | The owner has used the staging version on a computer and a phone with made-up data and accepts it. |
| G2. Professional reviews | Owner arranges | Every "before launch" item in [PRODUCTION-READINESS.md](PRODUCTION-READINESS.md) is done or knowingly accepted in writing. |
| G3. Merge and publish | Owner | All checks pass on the pull request; the owner merges. Merging publishes to production. |
| G4. Database (account sync only) | Owner, as a separate decision | Applying `supabase/health-phase1.sql` anywhere is its own approval (section 7). The built version does not need it. |

## 4. Releasing to production (after G1 and G2)

1. Bring the branch up to date: `git fetch origin && git merge origin/main`. The shared header is in every
   page, so merges often touch generated pages: regenerate them with `node build-pages.js` instead of
   resolving page conflicts by hand.
2. Run every check in [ADMIN-GUIDE.md](ADMIN-GUIDE.md), section 3. All must pass.
3. Decide on search listing. For a public launch, remove `<meta name="robots" content="noindex,nofollow">`
   from `my-health.html` and add `"my-health.html"` to the list of fixed pages in `build-pages.js` (the list
   that starts with `"privacy.html"`), then rebuild. The page itself contains no personal data.
4. If `my-health.js`, `my-health.css` or any `health-*.js` file changed since a version that people may have
   loaded, change the `?v=` value on its tag in `my-health.html` (for example `20261203-mh1` to
   `20261215-mh2`) so browsers load the new file.
5. Open the pull request (the owner, or Claude when asked), wait for the checks and the Deploy Preview, and try
   the preview once more.
6. The owner merges. Netlify publishes within about a minute.
7. Do the checks in section 5 and record the release (section 8).

## 5. Checks after a release

On https://habeshahubusa.com, with made-up data:

- [ ] `/my-health.html` opens, and the **My Health** link appears in the menu of other pages.
- [ ] Save a made-up diary entry, reload, see it again, then **My data**, **Delete all My Health data**.
- [ ] A barcode lookup works (for example a common packaged food) and asks before saving.
- [ ] The browser console shows no Content Security Policy errors on `/my-health.html`.
- [ ] `/docs/health/README.md` and `/supabase/health-phase1.sql` show the 404 page, with the site's styles
      and menu.
- [ ] The response headers include `Strict-Transport-Security`, `X-Frame-Options: DENY` and
      `X-Content-Type-Options: nosniff`.
- [ ] Netlify's deploy summary reports more than 4 redirect rules and 1 header rule (section 1).

## 6. Rollback

### Fastest: publish the previous deploy (seconds)

In Netlify, open **Deploys**, choose the last good production deploy and select **Publish deploy**. Netlify
keeps earlier deploys, so nothing is rebuilt. If later pushes to `main` must not go live until a fix is ready,
also lock auto publishing on the Deploys page, and unlock it after the fix.

### Permanent: revert the merge

```bash
git checkout main && git pull
git checkout -b revert-my-health
git revert -m 1 <merge commit of the My Health pull request>
git push -u origin revert-my-health
```

Then open a pull request, let the checks pass, and merge. This removes the page and the menu link from every
page, because the regenerated pages are part of the same merge.

### Hide only the tab

1. Remove `['my-health.html', 'My Health']` from the menu list in `tools/build-shell.js` and in
   `site-shell.js`, then run `node build-pages.js`.
2. If the page itself must not be reachable (a safety or security problem), add the two blocks below to
   `netlify.toml`, next to the other 404 rules. `_redirects` would not work: this site ignores it (section 1).
   Also add `'/my-health.html'` to the `hiddenOnPurpose` list in `tools/test-netlify-config.mjs`, whose check
   otherwise rejects a 404 rule for a public page. Without a safety or security problem, leave the page
   reachable so people can still download their entries.

   ```toml
   [[redirects]]
     from = "/my-health.html"
     to = "/404.html"
     status = 404
     force = true

   [[redirects]]
     from = "/my-health"
     to = "/404.html"
     status = 404
     force = true
   ```

3. Run the checks, open a pull request and merge.

### What a rollback does not change

Entries already saved stay in each person's browser, untouched, and appear again when the page returns.
Backup files people downloaded stay with them. Because the built version sends no health data to any server,
there is nothing to clean up on a server.

## 7. Applying the database design (account sync only, after G4)

1. Choose a separate Supabase project for health data (recommended in [ARCHITECTURE.md](ARCHITECTURE.md),
   section 5) in a United States region, with as few members as possible, all with two-step sign-in.
2. Apply `supabase/health-phase1.sql` as a migration on a local Supabase stack or a database branch first,
   never by pasting it into the SQL editor of a project that holds real data.
3. Run `node tools/test-health-db.mjs`, then repeat the isolation checks on the staging project with two test
   accounts and synthetic data. Fix every warning in Supabase's security advisor.
4. Only then connect the page to it (account sync work, not built), with consent text approved by counsel.

Rolling back the database: before any real data exists, drop the `health` schema on that project. After
real data exists, never drop it; restore from a backup instead, and follow counsel's advice on notices.

## 8. Release record

Keep one line per release in the private log: date, merge commit, who approved G1 to G3, checks run and their
results, and any rollback with its reason.
