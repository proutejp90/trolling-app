# Accounts, privacy and learning from angler data

Cut from the full build spec on 2026-11-30.

Three things that belong together: a privacy page, a way for an angler to delete their account, and the rules for using anglers' logs to build a better catalog and better advice. The first two go in before anyone outside the owner is invited.

**Sign-in**

Two ways in, on both sign-in screens (Your log's "Sign in to log" and setup step 4): **Continue with Google**, then a thin "or" rule, then the email link form. Google's button is secondary, so the email button keeps the screen's one lume fill. Google's G keeps its own colours, as Google's sign-in rules ask; in Red light it takes the text colour. Google returns to the same address the email link would: `/log` from Your log, and `/?setup=…` from setup, so a setup made before sign-in rides along the same way. The Google client lives in its own Google Cloud project, "Waypoint", published to production with only the email and profile scopes, so no Google review is needed. Supabase keeps the secret; the app holds only the public project key.

When a sign-in fails, Supabase sends the angler back with the error in the address (`?error=…&error_code=…`, in the hash too). `SignInReturn` (`src/components/sign-in-return.tsx`, in the layout) takes it out of the address and says what happened in the app's own words under the top bar, with **Try again** (the log's sign-in screen) and **Close**: "Sign-in timed out" for a Google sign-in finished after Supabase stopped waiting, "That link has run out" for an email link, "Sign-in was cancelled", and "Couldn't sign you in" for the rest. The error's own description is never shown: it comes from the address bar. Inside another app's browser (Facebook, Messenger, Instagram and the like, `inAppBrowser` in `src/lib/sign-in.ts`) the Google button gives way to a line saying Google sign-in doesn't work there and to use the email link, which opens from the mail app in the phone's own browser.

Google also hands Supabase the angler's name and picture. They are never kept (owner, 5 December 2026): a database trigger takes `name`, `full_name`, `given_name`, `family_name`, `nickname`, `avatar_url` and `picture` out of `auth.users.raw_user_meta_data` and `auth.identities.identity_data` before each row is written, on first sign-in and every one after. The privacy page says so. Migration `20261228000000_strip_google_profile.sql`, test `tests/google-profile.db.test.ts`.

**Privacy page**

A short page at `/privacy`, in plain words, linked from the sign-in screen, My data and the footer. It carries a version and a date. The app records which version each angler saw at first sign-in.

Draft text for the owner to edit:

> **What we keep.** Your email address, so you can sign in. Your trolling log: trips, passes, catches, lures, depths, speeds, probe readings and notes. The recommendations you were given. Your rod setup.
>
> **What we do not keep.** Your GPS position. Your password, because there is none. (With Continue with Google, Google also sends your name and picture; they are thrown away before anything is stored.)
>
> **Who can see it.** Only you. The person who runs this app can reach the database to keep it working.
>
> **How we use it.** To give you better recommendations from your own results. If you say yes, to improve the lure catalog and the advice for everyone, in combined form that does not identify you. Never sold. Never given to lure makers or anyone else.
>
> **Your choices.** Export your log, change your sharing choices, or delete your account, all from My data.
>
> **How long.** Until you delete it.
>
> **Questions.** \[contact email\]

**Delete my account**

- My data gains two actions: Delete my log, which keeps the account, and Delete my account.
- Each asks the angler to type their email to confirm, and says plainly that it cannot be undone and that an export is available first.
- Delete my account removes the sign-in and every row tied to the angler: trips, passes, snapshots, probe readings, notes, recommendations, rod setup, favorites, their own photos, their shared catches and their recorded choices.
- The phone's saved answers and offline queue are cleared in the same step.
- It completes in one request and the angler sees a confirmation. Database backups age out on Supabase's schedule; the page says so.
- Combined figures built before the deletion are rebuilt that night without the angler's rows.

**Learning from angler data**

The aim is a catalog and an advice set that get better as anglers fish. Three uses:

| Use | What it does | What it reads |
| --- | --- | --- |
| Grow the catalog | When an angler logs a lure that is not in the catalog, it joins a review queue. The owner approves, corrects or merges it. Lures logged by more anglers rise to the top | Lure names, sizes and colors anglers type |
| Learn what works | Nightly, combine all sharing anglers' passes into hit rates by lure pattern and conditions | Passes with their conditions snapshots |
| Fill gaps in the info set | Measured depths for divers, copper and lead core from probe readings; speeds that produce in cold water; when each species shows at each port | Probe readings as numbers; passes by port and week |

The choice:

- At first sign-in the angler is asked once, with two plain buttons and nothing preselected: "Use my log, combined with others and without my name, to improve the lure catalog and advice for everyone. Yes or No."
- The answer is changeable at any time in My data. No stops future use, and that night's rebuild drops the angler's rows from every combined figure.
- This is separate from shared catch reports, which show recent catches by port to other anglers and keep their own opt-in.
- An angler's own log always improves their own recommendations. That needs no choice.

The guardrails:

- Combined figures live in tables with no angler ids. They are rebuilt from scratch each night from the logs of anglers who said yes, so a withdrawal or a deletion carries through without special handling.
- A figure is stored and used only when at least `min_anglers_stat` (5) anglers contributed to it, and no single angler supplied more than `max_angler_share` (40%) of its passes.
- Never read for this purpose: email addresses, note text, exact times of day, and anything that locates a boat more finely than its port and near, mid or offshore zone.
- Count passes with no fish as well as passes with fish. The figure is a hit rate. A lure that many people run is not thereby a lure that works.
- An angler's photo of a lure joins the catalog only when that angler says yes for that photo.
- Nothing is sold or passed to lure makers, retailers or anyone else. Changing that needs a new privacy page version and a new yes from each angler.

| Table | Holds | Key fields |
| --- | --- | --- |
| `angler_choices` | Each angler's answers | user\_id, improve\_app (yes, no), shared\_reports (yes, no), privacy\_version\_seen, answered\_at |
| `catalog_submissions` | A lure an angler logged that the catalog lacks | raw\_name, lure\_type, size\_text, color\_text, times\_logged, anglers, status (new, approved, merged, rejected), merged\_into |
| `catalog_stats` | A combined hit rate | pattern\_id, lure\_type, period, depth\_band, light, clarity, temp\_band, passes, hits, anglers, built\_at |
| `rule_audit` | Where combined results disagree with a rule | rule\_code, conditions, expected, observed, passes, anglers, built\_at |

How the combined figures are used:

- In the Color and Presentation stages they are a tie-breaker, with the same bounded weight as Personal results and shared reports. They never override a Science rule and never set depth.
- They show under the Reports tag with the source App anglers and the number of anglers behind them.
- `rule_audit` is for the owner only. It lists rules that the logs contradict, with the numbers, so the owner can decide whether to change a rule. No rule changes itself.
- Depths measured by probes become `dive_tables` rows with confidence measured and the source App anglers, once the group-size rule is met.
- The catalog review queue never adds a lure by itself. The owner approves every entry.

**Tests**

- A new angler cannot reach the log until they have answered the improve-the-app question, and neither button is preselected.
- An angler who answered No contributes to no row in `catalog_stats`, `rule_audit` or `catalog_submissions`.
- A figure with four contributing anglers is not stored. A fifth makes it appear.
- One angler supplying 60% of a figure's passes keeps it from being stored.
- Switching from Yes to No removes the angler's contribution at the next rebuild.
- Delete my account leaves no row with that user id in any table, and the sign-in link for that email creates a fresh, empty account.
- No combined table has a user id column.
- With combined figures present, a Science rule's depth result is unchanged.

**Before inviting anyone**

- The owner is not a lawyer and neither is the author of this section. Once other people's data is stored, have the privacy page reviewed, and ask about age limits for accounts and about state privacy laws.
- Connect a real email service, since Supabase's built-in sender allows only a few sign-in emails an hour.

**Open questions**

- [ ] Should the improve-the-app question be a plain Yes or No, as written, or switched on unless the angler turns it off?
- [ ] What contact email goes on the privacy page?
- [ ] Is five anglers the right minimum for a combined figure?
- [ ] Do you want invites only for now, or open sign-up?
