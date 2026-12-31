# Free Finds: release and rollback

The live website has not been changed. **Done on December 31, 2026, with the owner's approval:** a copy of the database definitions was saved outside this repository, and step 3 was run. The access checks on the live database, loading the offers and switching on are still to do. Publishing (step 7) needs the owner's separate approval.

## Release

1. **Review** the pull request's Netlify preview on a phone and a computer. A fluent speaker reads the Amharic.
2. **Back up the database.** In Supabase, export the current schema and data, or confirm a recent backup exists.
3. **Add the tables:** run `supabase/free-finds.sql` once on the "Habesha Hub" project. It adds only names that start with `ff_`, and lets anonymous visitors use the `app_private` schema so the end-date rule can run. No existing table or policy is changed.
4. **Check** the staff list (`ff_staff`) and Supabase's security advisors. Expected: notices that anonymous visitors can call the four `ff_` visitor functions, which is intended.
5. **Load the offers:** sign in at `/free-finds-manage`, Import and export, "Load the offers built into the site". They arrive as drafts. Publish each after review.
6. **Switch on:** set `enabled: true` in `free-finds-config.js`, run `node build-pages.js` and the tests, and check the preview again. Send one test of each form and delete it.
7. **Merge** to `main`. Netlify deploys it to habeshahubusa.com. Check `/free-finds`, the directory, Family Hub, My Health, embassy pages and Add a listing.

Steps 2 to 6 can wait: the pages can go live first with the database off.

## Rollback

| Problem | Do this | Effect |
| --- | --- | --- |
| Forms, counts or offers from the database misbehave | `enabled: false`, deploy | Built-in offers and email forms return |
| The release itself is bad | Netlify, Deploys, choose the previous deploy, "Publish deploy"; then revert the merge on GitHub | The website is as it was before |
| The database part must go | Export the data, then run `supabase/free-finds-rollback.sql` | All Free Finds data is deleted, nothing else is touched |

Installing and then rolling back the SQL is part of the automated database tests.
