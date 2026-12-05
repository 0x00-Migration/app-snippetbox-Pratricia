# Snippet Box → Dopame OS

Star Hunter 2026 migration repository.

- Event ID: `snippetbox`
- Upstream: https://github.com/pawelmalak/snippet-box
- License: MIT
- Tier: C (10 points), difficulty 2/10

## Core features

- [ ] Create a snippet with language and tags; code is syntax-highlighted
- [ ] Filter by tag and search by keyword
- [ ] Pinned snippets appear on the home page
- [ ] Edit and delete snippets; changes persist after reopening

## Status

Phase 1: scaffold inspection and migration planning.

## Migration notes

- Stack: Express + Sequelize + SQLite, React frontend.
- `sqlite3` is a V8-interface native module and cannot load in Bun. Plan: replace it with `bun:sqlite` or `node:sqlite`, and handle the Sequelize dialect compatibility.
- Data must live in the Dopame app data directory.
- The app window has no address bar; external links need an in-app entry.
