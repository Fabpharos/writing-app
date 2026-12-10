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

Everything is saved on the device as you type, in the browser's IndexedDB (the desktop app uses its own built-in browser storage). Each project and each chapter/note is a separate Yjs document, ready for Phase 2 sync.
