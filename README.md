# Spanreed

A calm, minimal writing app for fiction and fanfic. Desktop app (Tauri) + web app (PWA), local-first, with automatic sync through a Cloudflare server.

> "Spanreed" is a working title. See [PLAN.md](PLAN.md) for the full development plan.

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
| `Ctrl+\`            | Show/hide sidebar                                           |
| `Ctrl+Shift+F`      | Focus mode (`Esc` to leave)                                 |
| `Ctrl+Alt+N`        | New chapter after the current one                           |
| `Ctrl+B` / `Ctrl+I` | Bold / italic                                               |
| `Ctrl+Enter`        | Insert a scene break                                        |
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
