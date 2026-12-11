# Spanreed operations runbook

How to deploy, check on, back up and recover the service. Commands run from `apps/server` unless noted.

## Environments

|             | Production                  | Staging                      |
| ----------- | --------------------------- | ---------------------------- |
| Worker      | `spanreed-server`           | `spanreed-server-staging`    |
| D1 database | `spanreed`                  | `spanreed-staging`           |
| R2 bucket   | `spanreed-snapshots`        | `spanreed-snapshots-staging` |
| Deploy      | `npm run deploy`            | `npm run deploy:staging`     |
| Migrations  | `npm run db:migrate:remote` | `npm run db:migrate:staging` |

Always deploy to staging first, sign in from the staging web app, write on two devices, then deploy production.

## First-time setup (per environment)

```sh
npx wrangler d1 create spanreed            # put the id in wrangler.jsonc
npx wrangler r2 bucket create spanreed-snapshots
npx wrangler r2 bucket lifecycle add spanreed-snapshots expire-old-history history/ --expire-days 180
npx wrangler secret put BETTER_AUTH_SECRET  # long random value; never reuse between environments
npx wrangler secret put RESEND_API_KEY      # email; without it emails are only logged
npx wrangler secret put TURNSTILE_SECRET_KEY  # optional bot check (pair with VITE_TURNSTILE_SITE_KEY)
npm run db:migrate:remote
```

Then set `BETTER_AUTH_URL`, `ALLOWED_ORIGINS` and `EMAIL_FROM` in `wrangler.jsonc`, and build the web app with `VITE_API_URL` (and `VITE_TURNSTILE_SITE_KEY` if used). Add `staging` variants with `--env staging`.

Rotating `BETTER_AUTH_SECRET` signs everyone out (writing is unaffected; it's on their devices and in the rooms).

## Health and monitoring

- **Uptime:** point an uptime monitor (Cloudflare Health Checks, UptimeRobot…) at `GET /api/health`. Expect `200 {"ok":true}`.
- **Logs and errors:** Workers Logs are on (`observability.enabled`). Search for `snapshot failed`, `internal_error` and 5xx responses in the Cloudflare dashboard. Error alerting (Sentry or similar) isn't wired up yet.
- **Snapshot storage (R2):** the bucket rule `expire-old-history` deletes snapshots older than 180 days (`npx wrangler r2 bucket lifecycle list spanreed-snapshots`). A daily cron (04:17 UTC, `src/storageGuard.ts`) totals the bucket into D1 `storage_usage`; at 9 GB rooms stop writing new snapshots and the log shows `snapshot storage over limit`. Writing and sync are unaffected. Check the latest total with `npx wrangler d1 execute spanreed --remote --command "select * from storage_usage"`. Also set a budget alert (Billing → Billable Usage, e.g. $1) so any paid usage emails you.
- **Limits in play:** 10 auth attempts/min per IP, 120 API requests/min per IP, 50 MB and 5,000 docs per project, 500 projects per account. Change them in `wrangler.jsonc` (rate limits), `packages/sync/src/room.ts` (`DEFAULT_LIMITS`) and `apps/server/src/app.ts` (`MAX_PROJECTS_PER_USER`). Refused edits stay on the writer's device and sync once a limit is raised.

## Where data lives, and how it's backed up

| Data                                  | Store                                  | Recovery                                                                  |
| ------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------- |
| Accounts, sessions, project ownership | D1                                     | D1 Time Travel: any minute in the last 30 days (7 on the free plan)       |
| Synced writing (edit logs)            | Durable Object SQLite, one per project | Durable Object point-in-time recovery (30 days)                           |
| Version history snapshots             | R2                                     | No automatic versioning; snapshots are themselves the backup of the rooms |
| The writer's own copy                 | Each device (IndexedDB)                | Every signed-in device holds a full copy of open projects                 |

Because the app is local-first, the most common "recovery" is simply a writer's own device re-syncing: rooms are rebuilt from whatever devices still hold.

### Restore drill (do this before launch, then every few months)

1. On **staging**, create an account, write a few chapters, note the time.
2. Delete a chapter for good and empty the trash; edit another chapter.
3. Restore D1 to the noted time: `npx wrangler d1 time-travel restore spanreed-staging --timestamp=<unix seconds> --env staging`.
4. Check a fresh device can sign in and that the project list is intact.
5. Use a chapter's Version history to bring back the earlier text from a server snapshot.
6. Write down how long each step took and anything surprising, here.

## Incidents

- **Sign-ins failing for everyone:** check `BETTER_AUTH_SECRET` is set and `BETTER_AUTH_URL` matches the Worker URL; check D1 status.
- **Sync stuck on "Syncing…":** check WebSocket upgrades in the logs (`/sync/...`), and `ALLOWED_ORIGINS` for the client's origin.
- **Bad deploy:** `npx wrangler rollback` restores the previous Worker version. Durable Object data isn't affected by rollbacks.
- **Account deletion requests by email:** delete via the app if the person can sign in; otherwise verify ownership of the address first, then remove the user in D1 (rooms are erased by the same purge code; see `apps/server/src/purge.ts`).

## Before public launch (still to do)

- Fill in and get legal review of `apps/client/public/privacy.html` and `terms.html`.
- Choose a real name (see PLAN.md) and domain; set `EMAIL_FROM` on that domain with SPF/DKIM.
- Error alerting (Sentry or similar), plus the uptime monitor above.
- Code signing for desktop installers (Windows certificate; Apple Developer account for macOS).
- Decide on `REQUIRE_EMAIL_VERIFICATION` and whether to enable Turnstile.
