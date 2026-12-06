# Snippet Box → Dopame OS migration plan

Status: Phase 2 implementation complete. The upstream React client is in the repo and
runs on Vite 5 with the Bun/SQLite backend. Core flows, restart persistence, build and
local install were verified. Nothing pushed.

## Sources

- Upstream: <https://github.com/pawelmalak/snippet-box>
- Version: v1.4, commit `f501941a22ead0fccd196d109098e9b065205d98` (2021-10-14), MIT
- Migration repo: <https://github.com/0x00-Migration/app-snippetbox-Pratricia>
- Claim issue: #252
- Event id: `snippetbox`

## Current repo state

- `acde.config.jsonc`: id `snippetbox`, label `Snippet Box`, icon `icon.svg`,
  `framework: "vite"`
- Upstream React client in `src/` and `public/`, with its original components,
  containers, Bootstrap/Zephyr SCSS, copy and interactions
- `vite.config.js` (plain JS, not TS, so Vite 5 does not write a
  `vite.config.ts.timestamp-*` file that would retrigger acdev's watcher)
- `server.ts`: Bun `fetch` handler + `bun:sqlite` backend, app-data storage
- `test/server.test.ts`: 4 Bun tests, 55 assertions, all passing
- `README.md`, `LICENSE`, and `MIGRATION_PLAN.md`
- `.gitignore` covers `node_modules/`, `.acde/`, `dist/`, `.data/` and SQLite files

acdev 1.2.3 is installed at `C:\Users\17038\.acdev`. Bun 1.4.5 must be put on PATH as
`C:\Users\17038\AppData\Roaming\npm\node_modules\bun\bin` for acdev to detect it in this
shell. `acdev check --platform windows` and `acdev build` pass on the current repo.

Remote sync blocker: `git pull --rebase` was tried twice and failed at the network layer
(`Connection was reset`, then `Failed to connect to github.com port 443 after 21128 ms`).
The README commit the user made on the remote is therefore not local yet. Do not push or
force anything until the remote can be fetched and the README reconciled.

## Upstream structure

- Server: Express 4, Sequelize 6 + `sqlite3` 5, Umzug migrations, TypeScript
- DB: `snippets`, `tags`, `snippets_tags`; `isPinned` integer; tags lower-cased and the
  language is added as a tag
- Client: Create React App 4, React 17, React Router 5, Bootstrap 5, highlight.js 11,
  `node-sass` 6
- Deployment: Docker/node:14; client build copied to `public/`; Express serves
  `public/index.html`; DB at relative `data/db.sqlite3`
- No upstream tests

## Target design

- App id `snippetbox`, label `Snippet Box`, Vite entry, `framework: "vite"`, custom icon
- Backend: `server.ts` exporting a WHATWG `fetch` handler. No TCP listener and no
  Express; acdev provides the private socket/same-origin plumbing. The handler is
  wrapped so every error becomes a JSON response, not an unhandled exception.
- Database: SQLite in the app data directory, not the package directory:
  `process.env.ACDE_APP_DATA` + `/snippet-box.sqlite3`, with a local `.data` fallback
  for direct tests. Prefer `bun:sqlite`; consider a `node:sqlite` fallback so the same
  backend runs on Node if Bun is unavailable.
- Schema: one `snippets` table with `tags` stored as a JSON array plus `is_pinned`,
  `created_at`, `updated_at`. This removes Sequelize/Umzug and the join-table
  compatibility risk while preserving the data model and all core behaviour.
- API:
  - `GET /api/health`
  - `GET /api/snippets`
  - `GET /api/snippets/:id`
  - `POST /api/snippets`
  - `PUT /api/snippets/:id`
  - `PATCH /api/snippets/:id/pin`
  - `DELETE /api/snippets/:id`
  - `GET /api/snippets/raw/:id`
  - `GET /api/snippets/statistics/count` (upstream-compatible tag counts)
  - `GET/POST /api/snippets/search` (upstream-compatible search)
- Frontend: keep the upstream React 17 components, containers, Bootstrap/Zephyr SCSS,
  copy and interactions. Replace only the build tool: CRA 4 -> Vite 5. This keeps the
  original visual design instead of writing a new UI.
- Replace `window.confirm()` with an in-page confirmation dialog because Dopame always
  returns `false`. No `window.open` exists upstream. No Service Worker is registered.
  No `alert()`, `prompt()`, WebRTC, or external CDN assets.
- README must state install, use, data location, differences from upstream, and known
  limitations.

## Frontend feasibility results

Tested in isolated copies of the upstream `client/`; the repo's own frontend has not
been replaced yet.

### Exact CRA 4.0.3 — does not build on this machine

- `npm ci --no-audit --no-fund` timed out after 600 s while npm 10 upgraded the 2021
  `lockfileVersion: 1`; it stopped at `old lockfile ... supplemental metadata must be
  fetched`. Registry metadata calls took 170-345 s each.
- `npm install --ignore-scripts --no-package-lock` completed (2319 packages).
- `npm run build` hits webpack 4 on Node 22:
  `Error: error:0308010C:digital envelope routines::unsupported`
  (`ERR_OSSL_EVP_UNSUPPORTED`).
- With `NODE_OPTIONS=--openssl-legacy-provider`, the next failure is:
  `Node Sass does not yet support your current environment: Windows 64-bit with
  Unsupported runtime (127)`.
- Replacing `node-sass` with `sass` plus the legacy OpenSSL flag builds the original UI,
  but requires wrapper/build-time hacks. `acdev build` via a wrapper succeeded in
  312.3 s, which is too slow for `acdev dev` reloads.

### CRA 5.0.1 — builds, but acdev's own CRA path fails

- With `sass`, `homepage: "."`, and two JSON-import fixes, `npm run build` succeeds.
- Two upstream files import JSON named exports, which webpack 5 rejects; the minimal
  fix is importing the JSON default:
  - `src/components/Navigation/Navbar.tsx`
  - `src/utils/findLanguage.ts`
- `acdev build` auto-detects CRA and passes `CI=true`; existing `react-hooks` warnings
  and Bootstrap SVG minimizer warnings then become build errors.

### Vite 5.4 — chosen

- Tested with `vite@5.4.21`, `@vitejs/plugin-react@4.7.0`, `sass@1.77.8`, React 17,
  Bootstrap 5.1.1 and all original components/styles.
- `vite build`: succeeds in 10.9 s. `acdev build`: succeeds in 13.4 s.
- `acdev dev --headless` loads the original interface. `acdev inspect` shows the
  original navbar (Home / Snippets / Editor) and empty state. No page console errors.
- `acdev network` shows the expected `/api/snippets` 404 because that test had no
  backend, plus Google Fonts loaded by Bootstrap's Zephyr theme. The Google Font import
  must be disabled before shipping to satisfy the no-external-CDN rule.
- Vite's build is fast enough for acdev's rebuild-on-save loop.

### Applied UI differences

- CRA 4 replaced by Vite 5; no visual redesign.
- `BrowserRouter` becomes `HashRouter` so deep links survive the app shell's static
  entry point; the address bar is not visible in Dopame.
- A page-internal modal replaces the native `window.confirm()` delete prompt.
- The Inter Google Font import is disabled; the existing system-font fallback is used,
  a small typography difference.
- Everything else (components, Bootstrap/Zephyr theme, copy, search syntax, Markdown
  docs, pinning interactions) stays from upstream.

## Commands

```sh
bun install
acdev check --platform windows
acdev build
acdev dev
acdev install
bun test
```

For this machine, prefix shell commands with:

```powershell
$env:Path = "C:\Users\17038\AppData\Roaming\npm\node_modules\bun\bin;C:\Users\17038\.acdev\current\bin;$env:Path"
```

## Biggest risks and mitigations

1. **Native SQLite / runtime** — `sqlite3` cannot load in Bun and Sequelize's dialect
   depends on it. Replace the whole data layer. Verify the built backend in the acdev
   runtime, not just with Bun directly. Keep a `node:sqlite` fallback if practical.
2. **Legacy frontend build** — CRA 4 + `node-sass` 6 cannot build on Node 22 here.
   Keep the original React UI and move only the build tool to Vite 5; do not redesign
   or rewrite the components.
3. **Delete is broken by design in Dopame** — upstream uses `window.confirm`, which is
   always false. Use a custom dialog.
4. **Persistence** — relative paths are wrong in a packaged app. Use `ACDE_APP_DATA`,
   create the directory, and test a full quit/reopen, including create, edit, pin and
   delete.
5. **Search/filter correctness** — canonicalise tags (trim, lower-case, dedupe, add
   language), make keyword search case-insensitive across title/description/code/tags,
   and make tag filtering exact.
6. **Bundle size** — highlight.js full build is large. Start with the full build for
   language coverage; switch to `lib/common` if startup or build size suffers.
7. **No unhandled backend errors** — validate all bodies, cap request size, return 4xx
   for bad input and 5xx JSON for unexpected failures, and log server-side only.
8. **First push** — public clone works, but push credentials were not verified and
   `gh` is not installed. The first push may require the user's GitHub authentication.

## Verification evidence

- `bun test`: 4 pass, 0 fail, 55 assertions.
- `acdev test --workers 1`: 1 e2e pass on the host (create, highlight, search, tag
  filter, pin, reload, edit, delete cancel/confirm, cleanup).
- `acdev test --vm --workers 1`: pending a fresh VM; a manually pushed/open app in the
  previous guest made the harness unable to provide a clean app fixture.
- `acdev check --platform windows`: OK.
- `acdev build`: OK, about 9 seconds; package includes `web/`, `backend/`, and icon.
- `acdev install`: installed into
  `%USERPROFILE%\.local\share\acde\packages\snippetbox`.
- Manual UI runs: two passages through create, keyword search, tag filter, pin, edit and
  delete. HashRouter navigation, syntax highlighting, custom delete dialog and tag
  counts all worked.
- Full quit/reopen: the pinned snippet, tags and code were still present; data DB at
  `%USERPROFILE%\.local\share\acde\apps\snippetbox\snippet-box.sqlite3`.
- Page console: empty. Network: only `http://acde.local/api/...` requests, no external
  hosts. Backend log: no unhandled exceptions.
- Screenshots captured in the verification session (outside the repo):
  `C:\Users\17038\AppData\Local\Temp\opencode\snippetbox-shots\home.png`,
  `library.png`, `detail.png`, `editor.png`.

## Remaining work

1. Merge the remote README commit once GitHub is reachable, resolving the local README
   intentionally (this migration README is the accurate one).
2. Commit locally with the user's Git identity; push only after GitHub authentication is
   confirmed.
3. Optional: include the verification screenshots in the repo/README if desired.
