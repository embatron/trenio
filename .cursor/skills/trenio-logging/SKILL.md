---
name: trenio-logging
description: >-
  Writes and reviews the Trenio.by operational journal (app_logs): auth, email,
  SMS, accounts, forms, maps, geo, API, system, messages, and browser AJAX
  errors, with redaction and no retention period. Use when adding server functions,
  catch blocks, mail, login, forms, the map, messages, error handling, or when
  the user mentions logging, logs, exceptions, or /logging.
---

# Journal

The operational table is `app_logs`. Trainer addition, catalog appearance, and trainer or club account actions are also copied into `trainer_journal`. Neither table is purged. The writer is `writeLog` / `logCaught` in `src/lib/log/logger.ts`. Full action list: [reference.md](reference.md). An account id is the UUID assigned at insert. Pass that id as `actorUserId`.

## Add a log

1. Pick a domain from `LOG_DOMAINS` in `src/lib/log/policy.ts`.
2. Use one dotted action (`auth.login`, `form.review`, `map.area`). The same action covers success and failure; `outcome` tells them apart.
3. Call `writeLog` for an expected result and `logCaught(domain, action, error)` for a thrown or swallowed error.
4. Pass `subject` (email, or `maskPhone`), `actorUserId`, and `target` (slug or conversation id). Put only safe fields in `context`.
5. Do not log the success of a 5-second poll.

A new `console.error` or `console.warn` in `src/` must sit in a file that imports `@/lib/log/`. `npm run logs:check` fails when that import is missing. Seed, Instagram sync, and `*.sync-conflict*` files are excluded.

## Commands

| Script | Purpose |
| --- | --- |
| `npm run logs:install` | `CREATE TABLE IF NOT EXISTS` for `app_logs` and `trainer_journal`. Not `db:push`. |
| `npm run logs:check` | Gap scan, then a probe row that must redact `password` and keep `email`. |
| `npm run logs:diagnose` | Grouped rows. Flags: `--hours --domain --level --email --user --action --target --request --q`. |
| `npm run logs:purge` | Does not delete journal rows. |

## Client

`installClientLogReporter` in the root listens for `error`, `unhandledrejection`, and same-origin `fetch` failures (status ≥ 500 or a network error). A fetch cancelled with `AbortError`, or one that fails after `pagehide`, is not a row: the page was leaving, and the server may already have answered. It posts `reportClientLogsFn`. The server drops any message that contains `password`, `token=`, `bearer`, or `otp`. Guests are allowed; the actor is set only from the session.

## Cabinet

`/admin/accounts/$id` and `/admin/trainers/$slug` merge these rows and `trainer_journal` into the «Логи» tab (`listActorJournal`). The tab does not show `stack` or `context`. `/diagnosis` reads `app_logs`.

## Trainer card text

A change to the card itself is a row in `trainer_revisions`, not a substitute for this journal. The journal line is `trainer.revision`: source and field keys, no bio and no phone. The diff is the staff «История» tab. Skill: `.cursor/skills/trenio-trainer-revisions/`.

A club card change is a row in `club_revisions`, capped at 200. The journal line is `club.revision`: field keys, no about text and no phone. Staff read the actions and the diff in «История» on `/admin/clubs/$slug`.

## After a schema or domain change

Update `docs/TECH_SPEC.md` §4.8 and this skill's [reference.md](reference.md). Do not add a foreign key from `actor_user_id` to `users`.
