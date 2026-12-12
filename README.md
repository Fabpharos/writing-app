# Spanreed

A calm, minimal writing app for fiction and fanfic. Desktop app (Tauri) + web app (PWA), local-first, with automatic sync through a Cloudflare server.

> "Spanreed" is a working title.

## Layout

| Path             | What                                                        |
| ---------------- | ----------------------------------------------------------- |
| `apps/client`    | React + Vite UI, shared by web and desktop                  |
| `apps/desktop`   | Tauri 2 shell wrapping the client                           |
| `apps/server`    | Cloudflare Worker (Hono API) + `ProjectRoom` Durable Object |
| `packages/model` | Shared types and helpers (project schema, word count)       |

## Requirements

- Node 22+ (npm workspaces)
- Rust (stable) for the desktop app, plus the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) for your OS
- A Cloudflare account only when deploying the server (local dev needs none)

## Commands

Run from the repo root:

```sh
npm install            # install everything
npm run dev            # web app at http://localhost:5173
npm run dev:server     # API at http://localhost:8787 (try /api/health)
npm run dev:desktop    # desktop app (starts the web dev server itself)

npm test               # all unit tests
npm run lint
npm run typecheck
npm run format
npm run build          # production web build → apps/client/dist
npm run build:desktop  # desktop installers → apps/desktop/src-tauri/target
```

After changing `apps/server/wrangler.jsonc`, regenerate binding types with `npm run types -w @spanreed/server`.

## Keyboard

| Keys                | Action                                                      |
| ------------------- | ----------------------------------------------------------- |
| `Ctrl+K`            | Command palette (commands, jump to chapter, switch project) |
| `Ctrl+F` / `Ctrl+H` | Find / find and replace in the open chapter or note         |
| `Ctrl+Alt+D`        | Add the word at the cursor to your dictionary               |
| `Ctrl+\`            | Show/hide sidebar                                           |
| `Ctrl+Shift+F`      | Focus mode (`Esc` to leave)                                 |
| `Ctrl+Alt+N`        | New chapter after the current one                           |
| `Ctrl+B` / `Ctrl+I` | Bold / italic                                               |
| `Ctrl+Enter`        | Insert a scene break                                        |
| `Tab` / `Shift+Tab` | Indent / unindent (`Esc` then `Tab` leaves the text)        |
| `Alt+↑` / `Alt+↓`   | Move the focused chapter in the sidebar                     |

On a Mac, use `Cmd` instead of `Ctrl`.

## Where writing is stored

Everything is saved on the device as you type, in the browser's IndexedDB (the desktop app uses its own built-in browser storage). Each project and each chapter/note is a separate Yjs document.

Signing in is optional. When signed in, the app syncs through the server: the open project live (every chapter, even unopened ones), and every other project once per session in the background. Edits made offline on several devices merge when they reconnect.

## Running sync locally

First time only, from `apps/server`:

```sh
# A random secret for signing sessions (kept out of git)
node -e "console.log('BETTER_AUTH_SECRET=' + require('crypto').randomBytes(32).toString('base64url'))" > .dev.vars
npm run db:migrate     # creates the local D1 tables
```

Then run `npm run dev:server` and `npm run dev` from the root, and create an account in the app. To try two devices on one computer, open the app at both `http://localhost:5173` and `http://127.0.0.1:5173`: they're separate origins, so each has its own storage.

End-to-end test against the running server:

```sh
SPANREED_E2E_URL=http://localhost:8787 npx vitest run --project server e2e
```

### Deploying the server

1. `npx wrangler d1 create spanreed` and put the returned id in `apps/server/wrangler.jsonc`.
2. `npx wrangler secret put BETTER_AUTH_SECRET` (a fresh random value).
3. Set `BETTER_AUTH_URL` and `ALLOWED_ORIGINS` in `wrangler.jsonc` to the real URLs.
4. `npm run db:migrate:remote -w @spanreed/server`, then `npm run deploy:server`.
5. Build the client with `VITE_API_URL` set to the Worker's URL.

## Installing

**Web / phones.** The web app is installable and works offline once loaded (a service worker caches the whole app). Chrome and Edge offer "Install" in the address bar or the command palette; on iPhone and iPad use Share → Add to Home Screen, which also stops iOS from clearing the app's storage. New versions download in the background and a quiet "Reload" prompt switches over.

To try the installable build locally: `npx vite build --outDir dist-pwa` in `apps/client`, then `npm run preview -w @spanreed/client -- --outDir dist-pwa` and open http://localhost:4173. (The dev server doesn't run the service worker.)

**Desktop.** `npm run build:desktop` builds installers for the current OS into `apps/desktop/src-tauri/target/release/bundle`.

## Releasing desktop builds

Pushing a tag like `v0.2.0` runs `.github/workflows/release.yml`, which builds Windows, macOS and Linux installers and attaches them to a draft GitHub Release. Publishing the draft makes installed copies offer the update.

One-time setup:

1. Generate the updater signing key (keep the private key safe and out of the repo):
   ```sh
   npx tauri signer generate -w ~/.tauri/spanreed-updater.key
   ```
2. Put the printed **public** key in `apps/desktop/src-tauri/tauri.conf.json` → `plugins.updater.pubkey`.
3. `plugins.updater.endpoints` points at `Fabpharos/writing-app` releases; change it if the repository moves.
4. In the repository settings add secrets `TAURI_SIGNING_PRIVATE_KEY` (the private key file's contents) and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`, and a variable `SPANREED_API_URL` (the deployed server URL). Add that URL to the `connect-src` list in `tauri.conf.json` too.
5. Bump `version` in `tauri.conf.json` before tagging; the updater only offers higher versions.

Unsigned Windows installers show a SmartScreen warning, and macOS builds need an Apple Developer account to be notarised.

## History, trash and export

- **Version history** (chapter menu or `Ctrl+K` → Version history): every device keeps snapshots of each chapter when you start editing, every 10 minutes while writing, and when you leave it (kept: the latest 40, then one a day for a year, then one a month). Signed-in projects also get hourly snapshots on the server (R2). Restoring saves the current text to history first.
- **Trash**: deleted chapters and notes can be restored for 30 days, then they're deleted for good. "Delete forever" and "Empty trash" do it sooner.
- **Export** (project menu or `Ctrl+K` → Export): Word (.docx), Rich Text (.rtf), EPUB, a single web page, plain text, or Markdown files. Scene breaks typed as `___` or `---` are exported as typed; `***` uses each format's own break. "Everything" downloads a backup of every project as Markdown in one .zip.
- **Export one chapter** (chapter or note menu → Export…, or `Ctrl+K` → Export this chapter): just that chapter's text, with no story title or chapter heading, as Word, Rich Text, a web page, plain text, or Markdown (the text exactly as written, notes included).
- **Paragraphs** (Export, for Word and Rich Text): indented first lines, as in novels, or spaced apart with no indent, as in most stories online. The last choice is remembered on that device.
- **Copy for AO3** (chapter menu or `Ctrl+K`): copies the chapter as HTML for the HTML tab of AO3's chapter editor. In exports, every line is its own paragraph, matching how the editor shows it.
- **Copy as BBCode** (chapter menu, `Ctrl+K`, or Export → This chapter): copies the text for a phpBB-style forum post or message, with italics, bold, strikethrough, headings (`[size]`) and quotes as BBCode. Scene breaks are plain text and aren't centred, because forums don't all have a tag for that. BBCode you type yourself, like `[u]…[/u]`, is passed through.

Deploying the server now also needs the history bucket: `npx wrangler r2 bucket create spanreed-snapshots`.

## Writing tools

- **Story details** (project menu or `Ctrl+K`): pen name, summary, fandoms, rating, AO3 archive warnings, relationships, characters and tags. Used on export title pages (EPUB metadata included) and copyable as text for posting.
- **Daily goal and streak** (`Ctrl+K` → Writing goal and streak): words typed per day across all your devices, a goal, a streak, and the last 30 days. The status pill shows today's count.
- **Notes** (`Ctrl+Alt+M`, or the Note key on phones): writer's notes stored as Markdown comments (`<!-- like this -->`). They show as a small "note" marker, aren't counted, and never appear in exports.
- **Typewriter scrolling** and **Dim other paragraphs** (`Ctrl+K`): keep the current line centred; fade everything but the paragraph you're on.
- **Find and replace** (`Ctrl+F`, `Ctrl+H`, or `Ctrl+K`): searches the open chapter or note. Enter/Shift+Enter step through matches; in the replace box, Enter replaces one and Ctrl+Enter replaces all. Toggles for match case, whole words and regular expressions.
- **Picks up where you left off**: each chapter and note reopens with the cursor and scroll position you left it at, after switching chapters or restarting the app. Remembered per device (in browser storage), and it stays on the same words if text above it changes.
- **Dictionary** (`Ctrl+K` → Dictionary…, or `Ctrl+Alt+D` on a word): words spellcheck should skip, synced across devices. Starts with "Pokémon" and every Pokémon name; any word can be removed.
- **Mirror to folder** (desktop app; project menu or `Ctrl+K`): keeps a live Markdown copy of the story in a folder you choose. One-way: edits made in the folder aren't read back.

## Accounts and running the service

- Email confirmation and password reset emails go through Resend when `RESEND_API_KEY` is set; in local dev they're printed in the server log (click the link from there).
- Bot protection (Cloudflare Turnstile) on sign-up and reset is off unless `TURNSTILE_SECRET_KEY` (server) and `VITE_TURNSTILE_SITE_KEY` (web app) are set.
- Deleting an account (account menu) erases the user's synced rooms, history snapshots and account; writing on their devices stays.
- Limits, staging, backups and the restore drill: see [RUNBOOK.md](RUNBOOK.md). Draft legal pages: `apps/client/public/privacy.html` and `terms.html` (need filling in and review before launch).
