# PJ-TKR — Project Tracker

A fast, zero-install, offline-first visual project tracker built with vanilla HTML, CSS, and modular ES JavaScript — with one-click read-only import of **MasterSys** `_SYSTEM/registry.json`, `L0–L3` launch milestone badges, and JSON/XML portability.

## Features
- **Custom visual boards & draggable cards:** Create/rename boards, drag cards across columns, set priority (`high` / `medium` / `low`), inline progress sliders (`0–100%`), target dates, venture tags, next-step notes, and launch milestones (`L0`–`L3`).
- **Live search, filtering & summary metrics:** Filter by text, priority, launch milestone, or venture with real-time portfolio counts and average progress.
- **Read-only MasterSys `registry.json` import:** Load your MasterSys `_SYSTEM/registry.json` in `merge` or `replace` mode (with optional `PARKED/` seeds) without touching any MasterSys files on disk.
- **Offline persistence & portability:** Auto-saves to `localStorage`, exports/imports canonical JSON (`pj-tkr/v1`), and remains compatible with legacy 2024 `projects.xml` files.
- **Zero CDN / zero build step:** Works offline from any static HTTP server or GitHub Pages, with light/dark theme toggle.

## Quick Start

Serve the folder locally with Python (or any static file server):

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Run Tests

Requires Node.js 18+ (zero external npm packages):

```bash
node --test tests/run_tests.mjs
```

## License

Apache-2.0 — see [LICENSE](./LICENSE).
