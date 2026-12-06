# Snippet Box for Dopame OS

Snippet Box is a self-hosted code snippet library. This package is a Dopame OS
migration of [pawelmalak/snippet-box](https://github.com/pawelmalak/snippet-box)
v1.4 (commit `f501941a22ead0fccd196d109098e9b065205d98`, MIT).

The upstream React 17 UI, Bootstrap/Zephyr theme, page layout, copy and interaction
model are kept. The CRA 4 build tool is replaced with Vite 5; the Express/Sequelize
backend is replaced with a Dopame-native Bun backend and SQLite.

## Install on Dopame OS (acceptance)

Install the app package built from this repository, then open **Snippet Box** from the app list. At runtime no `bun install`, `acdev build`, config edits or manual dependency steps are needed; the frontend build, backend and SQLite runtime are inside the package.

The source-build steps below are only for development and for reproducing the package.

## Requirements

- Dopame OS with `acdev` 1.2.3 or newer
- Bun 1.4 or newer (the package manager and app backend runtime)
- No external services or database server

## Build from source (development)

From this repository:

```sh
bun install
acdev install
```

`acdev install` builds the package and installs it into the Dopame package
directory. Open **Snippet Box** from the app list.

For development:

```sh
bun install
acdev dev
```

`acdev dev` performs a production build and reloads the page after source changes.
Do not open `index.html` directly with a browser: the app expects Dopame's
same-origin backend routing.

## Data

The database lives in the app's private data directory, not in the source tree:

- Linux/macOS: `~/.local/share/acde/apps/snippetbox/snippet-box.sqlite3`
- Windows: `%USERPROFILE%\.local\share\acde\apps\snippetbox\snippet-box.sqlite3`

The backend reads `ACDE_APP_DATA`; the filename is fixed. Data is kept when the app
quits and when the package is uninstalled by default. `acdev uninstall --data`
removes it. Back up or copy the `snippet-box.sqlite3` file while the app is closed.

The database has a single `snippets` table. Tags are stored as a JSON array; pinned
state and timestamps are ordinary columns. There are no server-side migration steps
to run.

## Using the app

### Create a snippet

Open **Editor**, fill in the title, description, language, tags and code, then click
**Create snippet**. The language is added as a lowercase tag automatically. Tags are
comma-separated. Code is rendered with highlight.js syntax colouring.

### Search and filter

On **Home**, type in the search box and press `Enter`; press `Esc` to clear.

- `tags:ui,react` filters by tags.
- `lang:typescript` filters by language.
- Other text matches title, description, language, code, docs and tags.

On **Snippets**, use the tag list to filter by one tag and **Clear filters** to reset.
The sidebar shows the number of snippets for each tag.

### Pin, edit and delete

The pin icon on a card toggles pinned state. Pinned snippets appear in the **Pinned
snippets** section on Home.

Open a snippet with **View** to see the highlighted code, tags, dates and Markdown
documentation. **Edit** updates it in place. **Delete** opens an in-page confirmation
dialog before deleting. **Copy code** copies the raw code; **Copy raw url** copies the
app-local raw endpoint URL.

## API

The backend preserves the upstream API shape (`{ "data": ... }`) and paths:

- `GET /api/health`
- `GET /api/snippets` (optional `q`, `tag`, `lang` query parameters)
- `GET /api/snippets/:id`
- `POST /api/snippets`
- `PUT /api/snippets/:id`
- `PATCH /api/snippets/:id/pin` with `{ "isPinned": true }`
- `DELETE /api/snippets/:id`
- `GET /api/snippets/raw/:id`
- `GET /api/snippets/statistics/count`
- `GET`/`POST /api/snippets/search`

The API accepts titles, language, code, description, docs, tags and pinned state.
Request bodies are capped at 2 MB and invalid input gets a JSON error response.

## Services and communication

- Bundled with the app: none beyond the Bun backend and static frontend.
- Installed on the machine: none.
- Backend: one Bun `fetch` handler using `bun:sqlite` in the app data directory; the page uses same-origin `/api`.

## AI tools used

Migration, code changes, tests and documentation were assisted by the OpenCode coding agent (DeepSeek V4.1 Flash). No unpublished upstream development documents were shared with external AI tools.

## Differences from upstream

- **Backend:** Express + Sequelize + native `sqlite3` + Umzug are replaced by one
  Bun `fetch` handler using `bun:sqlite`. The app no longer opens a TCP port; Dopame
  routes same-origin `/api` requests over its private socket.
- **Schema:** the upstream `tags` and `snippets_tags` join tables are replaced by a
  JSON `tags` column. The API still returns `tags` as an array, so the UI is unchanged.
- **Data location:** upstream used relative `data/db.sqlite3`; this app uses
  `ACDE_APP_DATA` so data survives package updates and app restarts.
- **Frontend build:** CRA 4.0.3 and `node-sass` 6 are replaced by Vite 5.4.21 and
  dart-sass. React 17, React Router 5, Bootstrap 5.1.1, Zephyr, highlight.js and all
  upstream components/styles are retained.
- **Routing:** `BrowserRouter` is replaced by `HashRouter`, so the URL contains `#/`.
  This keeps deep links working under Dopame's static app entry point.
- **Delete confirmation:** native `window.confirm()` is replaced by an in-page
  Bootstrap-styled dialog because Dopame always returns `false` from `confirm()`.
- **Fonts / external help:** the Google Fonts `@import` in the Zephyr theme is disabled;
  the system font stack is used. The external search-help link is replaced by inline
  syntax help. No CDN, font or script is fetched at runtime.
- **Build metadata:** the upstream Dockerfile and Node/Express entry point are not
  part of this package; installation is through acdev.

## Core feature verification steps

1. **Create with language, tags and highlighting**: open Editor, fill title, description, language, tags and code, click **Create snippet**; confirm the snippet appears and the code is syntax-highlighted.
2. **Search and tag filter**: search a keyword and confirm only matching snippets remain; filter by a tag and confirm only snippets with that tag remain.
3. **Pin on Home**: pin a snippet and confirm it appears under **Pinned snippets** on Home.
4. **Edit and delete**: open View, edit the title/description/code and save; delete once and cancel, confirm the snippet remains; delete again and confirm it is removed.
5. **Persistence**: reload the page and fully quit/reopen the app; confirm the snippet, tags and pinned state remain.

## Verification

- `bun test` — 4 backend tests, 55 assertions; CRUD, pin, search/tag filtering,
  validation, oversized bodies, and close/reopen persistence.
- `acdev test --workers 1` — one end-to-end test covering the visible UI flow:
  create with language/tags/highlighting, keyword search, tag filtering, pinning,
  reload persistence, edit, delete-cancel, delete-confirm, and cleanup.
  In a clean Dopame VM, run `acdev test --vm --workers 1` from the same checkout.
- `acdev check --platform windows` — passes.
- `acdev build` — passes; Vite build output is packaged into `.acde/`.
- Manual `acdev dev` run — the four core flows were exercised twice (create with
  language/tags/highlighting, tag filter + keyword search, pinned Home, edit/delete).
  The app was fully stopped and reopened; the pinned snippet, tags and code were still
  present.
- The page console was empty, the network log contained only `/api` requests, and the
  backend log had no unhandled exceptions during the verification run.

## Known issues / limitations

- The Bootstrap 5.1.1 SCSS emits Sass deprecation warnings during build. They are
  non-fatal and do not appear at runtime.
- The frontend is one main JS chunk of about 1.2 MB (about 420 KB gzip) because the
  upstream code has no route-level code splitting.
- **Copy raw url** copies an app-local URL (`http://acde.local/api/snippets/raw/:id`).
  It is reachable from inside this app's Dopame runtime only; it is not a public URL.
- There is no importer for an upstream `data/db.sqlite3` or for other Snippet Box
  exports. Existing data must be recreated or imported with your own tooling.
- The app is single-user and has no authentication, matching upstream.
- The Inter web font is not bundled, so typography falls back to the system UI font.
- The build expects network access the first time `bun install` runs; after that the
  packaged app runs without external services.

## Licence

MIT. See [LICENSE](./LICENSE). Upstream copyright (c) 2021 Paweł Malak.
